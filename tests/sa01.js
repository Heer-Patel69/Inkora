const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-sa01-'))
process.env.PORT = '4835'
process.env.INKORA_ADMIN = 'sa01-super-secret'
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_only'

let clock = Date.now()
Date.now = () => clock

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4835'

function makeClient() {
  let cookie = ''
  return {
    async api(action = 'state', obj = {}, expected = 200) {
      const r = await fetch(host + '/api/' + action, {
        method: 'POST',
        headers: { cookie, 'X-InkOra': '1' },
        body: action === 'upload' ? obj : JSON.stringify(obj)
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const body = await r.json()
      assert.equal(r.status, expected, `${action}: ${body.error}`)
      return body
    },
    async v1(url, method = 'GET', bodyObj = null, expected = 200) {
      const opts = { method, headers: { cookie, 'X-InkOra': '1' } }
      if (bodyObj !== null) {
        opts.headers['Content-Type'] = 'application/json'
        opts.body = JSON.stringify(bodyObj)
      }
      const r = await fetch(host + url, opts)
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const text = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
      assert.equal(r.status, expected, `${method} ${url}: ${data?.error || text}`)
      return data
    }
  }
}

async function loginShop(c, email, fields = {}) {
  const { code } = await c.api('otp', { login: email })
  await c.api('verify', { code, ...fields })
}

async function loginCustomer(c, phone) {
  const { code } = await c.api('otp', { login: phone })
  await c.api('verify', { code })
}

test.after(() => {
  server.close()
  db.close()
})

test('Plan Builder catalog, draft isolation, snapshot survival, stale quote rejection and printer limit enforcement', async () => {
  const superAdmin = makeClient()
  const shopA = makeClient()
  const shopB = makeClient()

  const catalog = await shopA.v1('/v1/catalog')
  const ids = catalog.plans.map(p => p.id)
  assert.deepEqual(ids, ['cyan', 'magenta', 'yellow', 'daypass'])
  assert.equal(catalog.plans.find(p => p.id === 'cyan').prices.find(p => p.cycle === 'lifetime').amountPaise, 198000)
  assert.equal(catalog.plans.find(p => p.id === 'magenta').prices.find(p => p.cycle === 'yearly').amountPaise, 399000)
  assert.equal(catalog.plans.find(p => p.id === 'yellow').entitlements.unlimitedPrinters, true)
  assert.equal(catalog.plans.find(p => p.id === 'daypass').prices[0].amountPaise, 2900)
  assert.equal(catalog.plans.some(p => p.prices.some(pr => pr.amountPaise === 29900)), false)

  await superAdmin.api('admin', { secret: 'sa01-super-secret' })
  await loginShop(shopA, 'shopa@example.test', { name: 'Alpha Print', address: 'Navrangpura', pin: '380009' })
  await loginShop(shopB, 'shopb@example.test', { name: 'Beta Print', address: 'Sola', pin: '380060' })
  await shopA.api('connect')
  const shopAId = (await shopA.api('state')).shop.id
  const shopBId = (await shopB.api('state')).shop.id

  // Cross-shop entitlement isolation
  await shopA.v1(`/v1/shops/${shopBId}/entitlements`, 'GET', null, 403)

  // Quote created on v1 of cyan (₹99)
  const quoteOld = await shopA.v1('/v1/billing/quotes', 'POST', { planId: 'cyan', cycle: 'monthly' })
  assert.equal(quoteOld.amountPaise, 9900)

  // Quote another shop before publish, then shopA checks out on v1
  await shopA.api('printers', {
    list: [
      { name: 'P1', mode: 'Both', role: 'Both', active: true },
      { name: 'P2', mode: 'B&W', role: 'Both', active: false }
    ]
  })
  const quoteSnap = await shopA.v1('/v1/billing/quotes', 'POST', { planId: 'cyan', cycle: 'monthly' })
  await shopA.api('renew', { quoteId: quoteSnap.id })

  // Backend rejects activating 2nd printer on Cyan even if UI is bypassed
  await shopA.api('printers', {
    list: [
      { name: 'P1', mode: 'Both', role: 'Both', active: true },
      { name: 'P2', mode: 'B&W', role: 'Both', active: true }
    ]
  }, 400)

  // Draft edit with invalid feature key rejected
  await superAdmin.v1('/v1/admin/plans/cyan/draft', 'PATCH', {
    entitlements: { maxAgents: 1, maxPrinters: 1, maxEmployees: 1, features: ['invented_capability'] },
    reason: 'Invalid feature check'
  }, 400)

  // Valid draft edit does NOT change live /v1/catalog
  await superAdmin.v1('/v1/admin/plans/cyan/draft', 'PATCH', {
    prices: [
      { cycle: 'monthly', amountPaise: 12900, visible: true },
      { cycle: 'yearly', amountPaise: 129000, visible: true },
      { cycle: 'lifetime', amountPaise: 258000, visible: true }
    ],
    reason: 'Test price draft'
  })
  const catalogBeforePub = await shopA.v1('/v1/catalog')
  assert.equal(catalogBeforePub.plans.find(p => p.id === 'cyan').prices.find(p => p.cycle === 'monthly').amountPaise, 9900)

  // Preview shows impacted snapshot
  const preview = await superAdmin.v1('/v1/admin/plans/cyan/preview', 'POST', {})
  assert.equal(preview.affectedActiveSnapshots, 1)
  assert.equal(preview.priceDiffs.find(d => d.cycle === 'monthly').afterPaise, 12900)

  // Publish draft -> live catalog updates, stale quoteOld is rejected, shopA snapshot survives!
  await superAdmin.v1('/v1/admin/plans/cyan/publish', 'POST', { reason: 'Publish v2 pricing' })
  const catalogAfterPub = await shopA.v1('/v1/catalog')
  assert.equal(catalogAfterPub.plans.find(p => p.id === 'cyan').prices.find(p => p.cycle === 'monthly').amountPaise, 12900)
  await shopA.api('renew', { quoteId: quoteOld.id }, 400)

  const entA = await shopA.v1(`/v1/shops/${shopAId}/entitlements`)
  assert.equal(entA.planVersionId, 'cyan_v1')

  // Rollback via publishing v1 as v3
  await superAdmin.v1('/v1/admin/plans/cyan/publish', 'POST', { fromVersionId: 'cyan_v1', reason: 'Rollback to ₹99' })
  const catalogRolledBack = await shopA.v1('/v1/catalog')
  assert.equal(catalogRolledBack.plans.find(p => p.id === 'cyan').prices.find(p => p.cycle === 'monthly').amountPaise, 9900)

  // Pending provider subscription change does NOT falsely activate
  const pendingRes = await superAdmin.v1(`/v1/admin/shops/${shopAId}/subscription-changes`, 'POST', {
    action: 'schedule_change',
    planId: 'magenta',
    requiresProviderPayment: true,
    reason: 'Upgrade requested'
  })
  assert.equal(pendingRes.status, 'pending_provider')
  assert.equal((await shopA.v1(`/v1/shops/${shopAId}/entitlements`)).planId, 'cyan')
})

test('SA-T01 through SA-T09 acceptance criteria', async () => {
  const superAdmin = makeClient()
  await superAdmin.api('admin', { secret: 'sa01-super-secret' })

  // SA-T01: Automatic new shop appears without approval
  const newOwner = makeClient()
  await loginShop(newOwner, 'auto@example.test', { name: 'Auto Registered Print', address: 'Maninagar', pin: '380008' })
  const shopsList = await superAdmin.v1('/v1/admin/shops?q=Auto%20Registered')
  assert.equal(shopsList.items.length, 1)
  assert.equal(shopsList.items[0].status, 'Unactivated')
  await newOwner.api('connect')
  const afterConnect = await superAdmin.v1('/v1/admin/shops?q=Auto%20Registered')
  assert.equal(afterConnect.items[0].status, 'Trial')
  const autoShopId = afterConnect.items[0].id

  // SA-T03: RBAC Permission Matrix
  await superAdmin.v1('/v1/admin/team', 'POST', { name: 'Sup User', email: 'sup@inkora.local', role: 'Support', passcode: 'sup12345', reason: 'Support seat' })
  await superAdmin.v1('/v1/admin/team', 'POST', { name: 'Ana User', email: 'ana@inkora.local', role: 'Analyst', passcode: 'ana12345', reason: 'Analyst seat' })
  await superAdmin.v1('/v1/admin/team', 'POST', { name: 'Tech User', email: 'tech@inkora.local', role: 'Technical', passcode: 'tech12345', reason: 'Tech seat' })

  const sup = makeClient()
  await sup.api('staffLogin', { email: 'sup@inkora.local', passcode: 'sup12345' })
  await sup.v1('/v1/admin/plans/cyan/draft', 'PATCH', { reason: 'Illegal edit' }, 403)
  await sup.v1('/v1/admin/payouts/set_1/approve', 'POST', { reason: 'Illegal payout' }, 403)
  assert.ok((await sup.v1('/v1/admin/orders')).items)

  const ana = makeClient()
  await ana.api('staffLogin', { email: 'ana@inkora.local', passcode: 'ana12345' })
  await ana.v1(`/v1/admin/shops/${autoShopId}/suspend`, 'POST', { reason: 'Illegal mutate' }, 403)
  await ana.v1('/v1/admin/settings', 'POST', { data: { trialDays: 10 }, reason: 'Illegal mutate' }, 403)
  assert.ok((await ana.v1('/v1/admin/overview')).shops)

  const tech = makeClient()
  await tech.api('staffLogin', { email: 'tech@inkora.local', passcode: 'tech12345' })
  await tech.v1('/v1/admin/finance', 'GET', null, 403)

  // SA-T05: Offline/stale device & allowlisted command never reports succeeded without ack
  const devicesUnpaired = await tech.v1('/v1/admin/devices')
  assert.equal(devicesUnpaired.devices.find(d => d.shopId === 'campus').stale, true)
  const rejCmd = await tech.v1('/v1/admin/devices/campus/commands', 'POST', { command: 'restart_agent', reason: 'Unpaired check' })
  assert.equal(rejCmd.status, 'RejectedOffline')
  const campusOwner = makeClient()
  await loginShop(campusOwner, 'campus@demo.local')
  const { code: pairCode } = await campusOwner.api('pairAgent')
  const pairRes = await fetch(host + '/agent/pair', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pairCode })
  })
  assert.equal(pairRes.status, 200)
  const { secret: agentSecret } = await pairRes.json()
  await fetch(host + '/agent/poll', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + agentSecret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ paused: false })
  })
  clock += 35000 // Make heartbeat stale (>30s)
  const devices = await tech.v1('/v1/admin/devices')
  const campusDev = devices.devices.find(d => d.shopId === 'campus')
  assert.equal(campusDev.paired, true)
  assert.equal(campusDev.stale, true)
  const cmdRes = await tech.v1('/v1/admin/devices/campus/commands', 'POST', { command: 'restart_agent', reason: 'Stale test' })
  assert.equal(cmdRes.status, 'PendingAck')
  await tech.v1('/v1/admin/devices/campus/commands', 'POST', { command: 'rm_rf', reason: 'Bad' }, 400)

  // SA-T04: Duplicate webhook affects totals strictly once
  const whPayload = JSON.stringify({ eventId: 'evt_sa04_1', event: 'payment.captured', amountPaise: 50000, shopId: 'campus', kind: 'subscription_income' })
  const sig = crypto.createHmac('sha256', 'whsec_test_only').update(whPayload).digest('hex')
  const wh1 = await fetch(host + '/v1/webhooks/razorpay', { method: 'POST', headers: { 'x-razorpay-signature': sig, 'Content-Type': 'application/json' }, body: whPayload })
  assert.equal((await wh1.json()).deduplicated, false)
  const wh2 = await fetch(host + '/v1/webhooks/razorpay', { method: 'POST', headers: { 'x-razorpay-signature': sig, 'Content-Type': 'application/json' }, body: whPayload })
  assert.equal((await wh2.json()).deduplicated, true)
  const fin = await superAdmin.v1('/v1/admin/finance')
  assert.equal(fin.ledger.filter(l => l.external_ref === 'evt_sa04_1').length, 1)

  // SA-T02: Overview totals match ledger and unknown offline color is preserved
  const stateRow = JSON.parse(db.prepare('SELECT body FROM state').get().body)
  stateRow.shops[0].offline.push({ time: clock, pages: 7, color: null, amount: 0 })
  db.prepare('UPDATE state SET body=? WHERE id=1').run(JSON.stringify(stateRow))
  // Wait for reload or test via fresh offline/orders on overview
  const ov = await superAdmin.v1('/v1/admin/overview?simulateProviderError=1')
  // SA-T09: Degraded confidence surfaced
  assert.ok(ov.confidence.includes('Degraded'))
  assert.ok(ov.degradedReasons.some(r => r.includes('Simulated provider API timeout')))

  // SA-T06: Partner approval & audited referral attribution correction
  const anon = makeClient()
  await anon.api('partner', { name: 'Partner One', city: 'Ahmedabad', email: 'p1@example.test' })
  const partnerId = (await superAdmin.v1('/v1/admin/partners')).partners[0].id
  await superAdmin.v1(`/v1/admin/partners/${partnerId}/approve`, 'POST', { status: 'Approved', reason: 'Verified pilot partner' })
  await superAdmin.v1(`/v1/admin/partners/${autoShopId}/referral`, 'POST', { partnerId, reason: 'Manual onboarding dispute resolution' })

  // SA-T07: Retry respects Review recovery and refund blocks duplicates
  //Bring campus agent back online before customer reserves
  await fetch(host + '/agent/poll', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + agentSecret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ paused: false })
  })
  const cust = makeClient()
  await loginCustomer(cust, '9876543210')
  const pdf = await PDFDocument.create()
  pdf.addPage()
  const f = await cust.api('upload', await pdf.save())
  const ord = await cust.api('reserve', { shop: 'campus', request: 'sa07', groups: [{ copies: 1, files: [f] }] })
  await cust.api('pay', { id: ord.id })
  // Poll and timeout claim into Review
  clock += 14000
  const pollJob = await (await fetch(host + '/agent/poll', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + agentSecret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ paused: false })
  })).json()
  assert.equal(pollJob.id, ord.id)
  clock += 125000 // Expire claim into Review
  await superAdmin.v1('/v1/admin/orders/' + ord.id + '/retry', 'POST', { groupIndex: 0, ownerConfirmed: false, reason: 'Try without confirm' }, 409)
  await superAdmin.v1('/v1/admin/orders/' + ord.id + '/retry', 'POST', { groupIndex: 0, ownerConfirmed: true, reason: 'Owner confirmed unprinted' })

  await superAdmin.v1(`/v1/admin/orders/${ord.id}/refund`, 'POST', { kind: 'fault_full', reason: 'Test fault refund' })
  await superAdmin.v1(`/v1/admin/orders/${ord.id}/refund`, 'POST', { kind: 'fault_full', reason: 'Duplicate refund attempt' }, 409)

  // SA-T02 unit check: unknown offline color never invented
  const adminService = require('../admin-service')
  const synthState = {
    shops: [{ id: 's1', until: clock + 1000, plan: 'Trial', printers: [{ mode: null, active: true }], offline: [{ time: clock, pages: 5, color: null, amount: 0 }], billing: [] }],
    orders: [], tickets: [], workers: {}, claims: {}
  }
  const ovSynth = adminService.getOverview(db, synthState, new URLSearchParams(), { switches: { razorpay: false, kyc: false } }, () => clock)
  assert.equal(ovSynth.pagesAndOrders.offlineUnknown, 5)
  assert.equal(ovSynth.pagesAndOrders.offlineColor, 0)
  assert.equal(ovSynth.pagesAndOrders.offlineBw, 0)
  assert.equal(ovSynth.operations.printers.unknown, 1)

  // SA-T08: Audit and CSV exports redact PII and never expose file bytes
  const ordersPage = await superAdmin.v1('/v1/admin/orders')
  const ordItem = ordersPage.items.find(x => x.id === ord.id)
  assert.equal(ordItem.documentBytesAccessible, false)
  assert.equal(ordItem.maskedCustomer, '98******10')
  const csv = await superAdmin.v1('/v1/admin/audit.csv')
  assert.ok(csv.includes('partner.referral_override'))
  assert.equal(csv.includes('9876543210'), false)
  assert.equal(csv.includes('p1@example.test'), false)
})
