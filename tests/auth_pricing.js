const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-authprice-'))
process.env.PORT = '4839'
process.env.INKORA_ADMIN = 'authprice-super-secret'
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_authprice'

let clock = Date.now()
Date.now = () => clock
const DAY_MS = 86400000

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4839'

function makeClient() {
  let cookie = ''
  return {
    async api(action = 'state', body = {}, expected = 200, shopHeader = '') {
      const r = await fetch(host + '/api/' + action, {
        method: 'POST',
        headers: { cookie, 'X-InkOra': '1', ...(shopHeader ? { 'X-InkOra-Shop': shopHeader } : {}), 'Content-Type': 'application/json' },
        body: action === 'upload' ? body : JSON.stringify(body)
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const data = await r.json()
      if (expected !== null) assert.equal(r.status, expected, `${action}: ${data?.error || r.status}`)
      return data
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
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || text}`)
      return data
    },
    async signedWebhook(url, bodyObj) {
      const raw = JSON.stringify(bodyObj)
      const sig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex')
      const r = await fetch(host + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
        body: raw
      })
      return { status: r.status, data: await r.json() }
    }
  }
}

test.after(() => {
  server.close()
  db.close()
})

test('Login & Auth PRD acceptance suite (trial, consent, RBAC, session revoke, guest isolation)', async () => {
  const owner = makeClient()
  const emp = makeClient()
  const otherShop = makeClient()
  const admin = makeClient()
  const staff = makeClient()
  const guest1 = makeClient()
  const guest2 = makeClient()

  // Consent required when explicitly false
  const { code: oOtp } = await owner.api('otp', { login: 'owner1@auth.test' })
  await owner.api('verify', {
    login: 'owner1@auth.test',
    code: oOtp,
    name: 'Auth Print Shop',
    address: 'Vastrapur, Ahmedabad',
    pin: '380015',
    termsAccepted: false
  }, 400)

  // Valid shop registration -> auto 30-day trial + consent + QR without manual approval
  await owner.api('verify', {
    login: 'owner1@auth.test',
    code: oOtp,
    name: 'Auth Print Shop',
    address: 'Vastrapur, Ahmedabad',
    pin: '380015',
    termsAccepted: true
  })
  const oState = await owner.api('state')
  const shopId = oState.shop.id
  assert.equal(oState.shop.plan, 'Unactivated')
  assert.equal(oState.shop.until, 0)
  // Plan-selected 30-day free trial starts only after explicit plan + cycle + mandate consent
  const trialRes = await owner.v1('/v1/subscriptions/trial', 'POST', { planId: 'magenta', cycle: 'monthly', mandateConsent: true, mandateReference: 'mand_auth_1' })
  assert.equal(trialRes.planId, 'magenta')
  assert.ok(trialRes.expiresAt > clock)

  const me = await owner.v1('/v1/auth/me')
  assert.equal(me.shopActor.role, 'owner')
  assert.equal(me.consents.length >= 1, true)
  assert.equal('password' in me, false)

  // Other shop cross-tenant check
  const { code: o2Otp } = await otherShop.api('otp', { login: 'owner2@auth.test' })
  await otherShop.api('verify', {
    login: 'owner2@auth.test',
    code: o2Otp,
    name: 'Other Print Shop',
    address: 'Sola',
    pin: '380060',
    termsAccepted: true
  })
  await otherShop.v1(`/v1/shops/${shopId}/subscription`, 'GET', null, 403)
  await otherShop.v1('/v1/billing/checkout', 'POST', { shopId, quoteId: 'qt_fake' }, 403)

  // Employee invite & strict permissions
  const inv = await owner.v1(`/v1/shops/${shopId}/employees/invite`, 'POST', { name: 'Counter Emp', email: 'emp@auth.test', reportsView: false })
  await emp.api('acceptInvite', { token: inv.inviteToken })
  await emp.v1(`/v1/shops/${shopId}/rates`, 'PUT', { bw: 300, color: 900, fee: 0, bwCost: 0, colorCost: 0, tiers: [] }, 403)
  await emp.v1('/v1/billing/quotes', 'POST', { planId: 'cyan', cycle: 'monthly' }, 403)
  await emp.v1('/v1/billing/checkout', 'POST', { quoteId: 'qt_none' }, 403)
  await emp.v1('/v1/subscriptions/changes', 'POST', { action: 'add_addon', code: 'extra_printer' }, 403)
  await emp.v1(`/v1/shops/${shopId}/reports`, 'GET', null, 403)

  // Revoke employee immediately invalidates session
  const empId = (await owner.v1(`/v1/shops/${shopId}/team`)).members[0].id
  await owner.v1(`/v1/shops/${shopId}/employees/${empId}/revoke`, 'POST', { reason: 'End shift' })
  await emp.v1(`/v1/shops/${shopId}/overview`, 'GET', null, 403)

  // Admin staff session revocation test
  await admin.api('admin', { secret: 'authprice-super-secret' })
  const invitedStaff = await admin.v1('/v1/admin/team', 'POST', { name: 'Ops Agent', email: 'ops@inkora.test', role: 'Support', passcode: 'pass1234', reason: 'Shift ops' })
  await staff.api('staffLogin', { email: 'ops@inkora.test', passcode: 'pass1234' })
  assert.ok((await staff.v1('/v1/admin/orders')).items)
  await admin.v1(`/v1/admin/team/${invitedStaff.id}/revoke-sessions`, 'POST', { reason: 'Force re-auth' })
  await staff.v1('/v1/admin/orders', 'GET', null, 403)

  // Guest QR without OTP + cross-guest isolation by mobile number + forget
  await guest1.v1('/v1/guest-sessions', 'POST', { name: 'Guest One', mobile: '9898989898' })
  const pdf = await PDFDocument.create(); pdf.addPage()
  const up = await guest1.api('upload', await pdf.save(), 200, 'campus')
  const ord = await guest1.api('reserve', { shop: 'campus', name: 'Guest One', mobile: '9898989898', request: 'g1_ord', groups: [{ copies: 1, mode: 'B&W', files: [up] }] })
  assert.ok(ord.id)

  // Guest 2 using same mobile 9898989898 in separate session CANNOT see Guest 1's order
  await guest2.v1('/v1/guest-sessions', 'POST', { name: 'Guest Copy', mobile: '9898989898' })
  const g2State = await guest2.api('state')
  assert.equal(g2State.orders.some(o => o.id === ord.id), false)

  // Forget guest clears details & session
  await guest1.v1('/v1/guest-sessions', 'DELETE')
  const g1Me = await guest1.v1('/v1/auth/me')
  assert.equal(g1Me.guest, null)
})

test('Subscription & Pricing PRD acceptance suite (plans, quotes, webhooks, addons, downgrade, expiry)', async () => {
  const admin = makeClient()
  const shopC = makeClient()
  const partner = makeClient()

  await admin.api('admin', { secret: 'authprice-super-secret' })
  const plans = await shopC.v1('/v1/plans')
  assert.deepEqual(plans.plans.map(p => p.id), ['cyan', 'magenta', 'yellow', 'key', 'daypass'])
  assert.equal(plans.billingRules.dayPassCommissionPaise, 0)
  assert.equal(plans.billingRules.yellowExtraDeviceFeePaise, 0)
  assert.equal(plans.plans.some(p => p.prices.some(pr => pr.amountPaise === 29900)), false)

  // Partner for verifying ₹29 day pass gives ₹0 commission
  const pa = await partner.v1('/v1/partner/apply', 'POST', { name: 'Sub Partner', email: 'sp@auth.test', city: 'Surat', passcode: 'pass1234', termsAccepted: true })
  const appP = await admin.v1(`/v1/admin/partners/${pa.id}/approve`, 'POST', { status: 'Approved', reason: 'Verify sub' })
  await partner.v1('/v1/partner/login', 'POST', { email: 'sp@auth.test', passcode: 'pass1234' })

  const { code: sOtp } = await shopC.api('otp', { login: 'subshop@auth.test' })
  await shopC.api('verify', { login: 'subshop@auth.test', code: sOtp, name: 'Sub Test Print', address: 'Maninagar', pin: '380008', partnerCode: appP.code, termsAccepted: true })
  const shopId = (await shopC.api('state')).shop.id
  // Deactivate 2nd printer so Cyan (1 printer) is valid
  await shopC.api('printers', { list: [{ name: 'P1', mode: 'Both', role: 'Both', active: true }, { name: 'P2', mode: 'B&W', role: 'Both', active: false }] })

  // Failed checkout NEVER activates plan
  const qCyan = await shopC.v1('/v1/billing/quotes', 'POST', { planId: 'cyan', cycle: 'monthly' })
  await shopC.v1('/v1/billing/checkout', 'POST', { quoteId: qCyan.id, simulateFail: true }, 402)
  assert.equal((await shopC.v1(`/v1/shops/${shopId}/subscription`)).plan, 'Unactivated')

  // Provider off mode never fabricates success
  const provRes = await shopC.v1('/v1/billing/checkout', 'POST', { quoteId: qCyan.id, mode: 'provider' })
  assert.equal(provRes.paid, false)
  assert.equal(provRes.status, 'PendingProvider')

  // Real webhook capture on open quote activates once; duplicate webhook never extends twice
  const wh1 = await shopC.signedWebhook('/v1/webhooks/razorpay', { eventId: 'ev_cap_1', paymentId: 'pay_rzp_1', event: 'payment.captured', quoteId: qCyan.id })
  assert.equal(wh1.status, 200)
  assert.equal(wh1.data.paid, true)
  const expAfter1 = wh1.data.expiresAt

  const whDup = await shopC.signedWebhook('/v1/webhooks/razorpay', { eventId: 'ev_cap_2', paymentId: 'pay_rzp_1', event: 'payment.captured', quoteId: qCyan.id })
  assert.equal(whDup.status, 200)
  assert.equal(whDup.data.deduplicated, true)
  assert.equal((await shopC.v1(`/v1/shops/${shopId}/subscription`)).entitlements.expiresAt, expAfter1)

  // Post-expiry quote webhook goes to NeedsReconciliation without extending service
  const qLate = await shopC.v1('/v1/billing/quotes', 'POST', { planId: 'cyan', cycle: 'monthly' })
  clock += 20 * 60000 // quotes expire after 15 mins
  const whLate = await shopC.signedWebhook('/v1/webhooks/razorpay', { eventId: 'ev_late_1', paymentId: 'pay_late_1', event: 'payment.captured', quoteId: qLate.id })
  assert.equal(whLate.data.reconcileRequired, true)
  assert.equal((await shopC.v1(`/v1/shops/${shopId}/subscription`)).entitlements.expiresAt, expAfter1)

  // Publish new price via /v1/admin/plans/:id/versions + publish -> existing snapshot stays cyan_v1
  await admin.v1('/v1/admin/plans/cyan/versions', 'POST', {
    prices: [{ cycle: 'monthly', amountPaise: 14900, visible: true }],
    reason: 'New price v2'
  })
  await admin.v1('/v1/admin/plans/cyan/publish', 'POST', { reason: 'Go live v2' })
  const updatedPlans = await shopC.v1('/v1/plans')
  assert.equal(updatedPlans.plans.find(p => p.id === 'cyan').prices.find(pr => pr.cycle === 'monthly').amountPaise, 14900)
  assert.equal((await shopC.v1(`/v1/shops/${shopId}/subscription`)).entitlements.planVersionId, 'cyan_v1')

  // Add-ons: scheduled next_renewal does NOT activate early (2nd PC still blocked!)
  const sched = await shopC.v1('/v1/subscriptions/changes', 'POST', { action: 'add_addon', code: 'extra_agent', quantity: 1, applyMode: 'next_renewal' })
  assert.equal(sched.status, 'scheduled_next_renewal')
  assert.equal(sched.entitlements.entitlements.effectiveMaxAgents, 1)

  const pc1Code = await shopC.v1(`/v1/shops/${shopId}/devices/pairing-code`, 'POST', {})
  await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pc1Code.code }) })
  const pc2Code = await shopC.v1(`/v1/shops/${shopId}/devices/pairing-code`, 'POST', {})
  const pair2Early = await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pc2Code.code }) })
  assert.equal(pair2Early.status, 409)

  // Immediate prorated extra_agent updates agent authorization & invoice
  const imm = await shopC.v1('/v1/subscriptions/changes', 'POST', { action: 'add_addon', code: 'extra_agent', quantity: 1, applyMode: 'now' })
  assert.equal(imm.status, 'active')
  assert.ok(imm.proratedPaise > 0)
  assert.equal(imm.entitlements.entitlements.effectiveMaxAgents, 2)
  const pair2Now = await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pc2Code.code }) })
  assert.equal(pair2Now.status, 200)

  const subDetail = await shopC.v1(`/v1/shops/${shopId}/subscription`)
  assert.ok(subDetail.invoices.length >= 2)
  assert.equal(subDetail.pendingAddons.length, 1)

  // Downgrade device selection when active printers exceed Cyan cap (disconnect/turn on 2 printers first via Magenta)
  const qMag = await shopC.v1('/v1/billing/quotes', 'POST', { planId: 'magenta', cycle: 'monthly' })
  await shopC.v1('/v1/billing/checkout', 'POST', { quoteId: qMag.id, providerPaymentId: 'pay_mag_1' })
  await shopC.api('printers', { list: [{ name: 'P1', mode: 'Both', role: 'Both', active: true }, { name: 'P2', mode: 'B&W', role: 'Both', active: true }] })

  const downPrompt = await shopC.v1('/v1/subscriptions/changes', 'POST', { action: 'schedule_change', planId: 'cyan', applyMode: 'now' })
  assert.equal(downPrompt.ownerChoiceRequired, true)
  const downDone = await shopC.v1('/v1/subscriptions/changes', 'POST', { action: 'schedule_change', planId: 'cyan', applyMode: 'now', keepPrinterIndices: [0] })
  assert.equal(downDone.status, 'applied')
  assert.equal((await shopC.api('state')).shop.printers.filter(p => p.active).length, 1)

  // Yellow plan rejects extra add-ons
  const qYel = await shopC.v1('/v1/billing/quotes', 'POST', { planId: 'yellow', cycle: 'monthly' })
  await shopC.v1('/v1/billing/checkout', 'POST', { quoteId: qYel.id, providerPaymentId: 'pay_yel_1' })
  await shopC.v1('/v1/subscriptions/changes', 'POST', { action: 'add_addon', code: 'extra_printer', applyMode: 'now' }, 400)

  // ₹29 Day pass expires after 24h and produces zero partner commission
  const shopDp = makeClient()
  const { code: dpOtp } = await shopDp.api('otp', { login: 'dp@auth.test' })
  await shopDp.api('verify', { login: 'dp@auth.test', code: dpOtp, name: 'Day Pass Shop', address: 'Sola', pin: '380060', partnerCode: appP.code, termsAccepted: true })
  const dpId = (await shopDp.api('state')).shop.id
  const qDp = await shopDp.v1('/v1/billing/quotes', 'POST', { planId: 'daypass', cycle: 'day_pass' })
  const dpChk = await shopDp.v1('/v1/billing/checkout', 'POST', { quoteId: qDp.id, providerPaymentId: 'pay_dp_only' })
  assert.equal(dpChk.expiresAt, clock + DAY_MS)
  const pDash = await partner.v1('/v1/partner/dashboard')
  assert.equal(pDash.recentEvents.some(e => e.source_payment_id === 'pay_dp_only'), false)

  clock += DAY_MS + 5 * DAY_MS // past 24h + 3-day grace
  const expiredSub = await shopDp.v1(`/v1/shops/${dpId}/subscription`)
  assert.equal(expiredSub.entitlements.expired, true)
  assert.ok((await shopDp.v1(`/v1/shops/${dpId}/overview`)).lifecycle.expired)
})
