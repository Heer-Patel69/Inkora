const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-partner-'))
process.env.PORT = '4838'
process.env.INKORA_ADMIN = 'partner-super-secret'

let clock = Date.now()
Date.now = () => clock

process.env.RAZORPAY_WEBHOOK_SECRET='test-only-partner-webhook'
const { server, db } = require('../server')
const host = 'http://127.0.0.1:4838'

function makeClient() {
  let cookie = ''
  return {
    cookie: () => cookie,
    async api(action, body = {}, expected = 200) {
      const r = await fetch(host + '/api/' + action, {
        method: 'POST',
        headers: { cookie, 'X-InkOra': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const data = await r.json()
      if (expected !== null) assert.equal(r.status, expected, `${action}: ${data?.error || r.status}`)
      return { status: r.status, data }
    },
    async v1(url, method = 'GET', bodyObj = null, expected = 200) {
      const opts = { method, headers: { cookie, 'X-InkOra': '1' } }
      if (bodyObj !== null) {
        opts.headers['Content-Type'] = 'application/json'
        opts.body = JSON.stringify(bodyObj)
        if(url.startsWith('/v1/webhooks/'))opts.headers['x-razorpay-signature']=require('node:crypto').createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET).update(opts.body).digest('hex')
      }
      const r = await fetch(host + url, opts)
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const text = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || text}`)
      return expected === null ? { status: r.status, data } : data
    }
  }
}

async function registerAndPayMonthly(c, email, shopName, plan, eventId, partnerCode = '') {
  const { data: otp } = await c.api('otp', { login: email })
  await c.api('verify', {
    login: email,
    code: otp.code,
    name: shopName,
    address: 'Navrangpura, Ahmedabad',
    pin: '380009',
    ...(partnerCode ? { partnerCode } : {})
  })
  if (plan === 'Cyan') {
    await c.api('printers', { list: [{ name: 'Ink tank 01', mode: 'Both', role: 'Both', active: true }] })
  }
  await c.api('renew', { plan, cycle: 'Monthly', extra: 0, event: eventId })
  return (await c.api('state')).data.shop.id
}

test.after(() => {
  server.close()
  db.close()
})

test('Partner Program PRD acceptance tests (tiering, holds, KYC, withdrawals, lock, isolation, webhooks)', async () => {
  const partner = makeClient()
  const partner2 = makeClient()
  const admin = makeClient()
  const outsider = makeClient()

  // 1. Apply as partner; pending partner blocked from referral activation
  const applyRes = await partner.v1('/v1/partner/apply', 'POST', {
    name: 'Aarav Campus Partner',
    phone: '9876543210',
    email: 'partner1@demo.local',
    city: 'Ahmedabad',
    college: 'LDCE',
    passcode: 'pass1234',
    termsAccepted: true
  })
  assert.equal(applyRes.status, 'Pending')

  // Duplicate public applications must not overwrite existing credentials.
  await outsider.v1('/v1/partner/apply', 'POST', {
    name: 'Aarav Campus Partner', email: 'partner1@demo.local',
    city: 'Ahmedabad', passcode: 'changedPass123', termsAccepted: true
  }, 409)
  await outsider.v1('/v1/partner/login', 'POST', {
    email: 'partner1@demo.local', passcode: 'changedPass123'
  }, 403)

  await partner.v1('/v1/partner/login', 'POST', { email: 'partner1@demo.local', passcode: 'pass1234' })
  const pendingDash = await partner.v1('/v1/partner/dashboard')
  assert.equal(pendingDash.partner.status, 'Pending')
  assert.equal(pendingDash.partner.code, null)
  assert.equal(pendingDash.partner.kycStatus, 'Pending')

  // Invalid/unknown code rejected
  await partner.v1('/v1/referrals/validate', 'POST', { code: 'NOTREAL1' }, 400)

  // Super Admin approves partner -> issues referral code
  await admin.api('admin', { secret: 'partner-super-secret' })
  const adminPartners = await admin.v1('/v1/admin/partners')
  const pRecord = adminPartners.partners.find(p => p.name === 'Aarav Campus Partner')
  assert.ok(pRecord)
  const approved = await admin.v1(`/v1/admin/partners/${pRecord.id}/approve`, 'POST', { status: 'Approved', reason: 'Verified campus rep' })
  assert.equal(approved.status, 'Approved')
  assert.ok(approved.code && approved.code.length >= 8)

  // Approve partner2 for dispute/lock testing
  await partner2.v1('/v1/partner/apply', 'POST', {
    name: 'Second Partner',
    email: 'partner2@demo.local',
    city: 'Surat',
    passcode: 'pass1234',
    termsAccepted: true
  })
  const p2List = (await admin.v1('/v1/admin/partners')).partners.find(p => p.name === 'Second Partner')
  const p2Approved = await admin.v1(`/v1/admin/partners/${p2List.id}/approve`, 'POST', { status: 'Approved', reason: 'Backup partner' })

  // 2. Self-referral rejected
  const selfShop = makeClient()
  const { data: otpSelf } = await selfShop.api('otp', { login: 'partner1@demo.local' })
  await selfShop.api('verify', {
    login: 'partner1@demo.local',
    code: otpSelf.code,
    name: 'Self Shop',
    address: 'Gota, Ahmedabad',
    pin: '382481',
    partnerCode: approved.code
  }, 400)

  // 3. Onboard 10 active paying shops (Cyan Monthly -> 5000p activation each)
  const shopIds = []
  for (let i = 1; i <= 10; i++) {
    const sc = makeClient()
    const sid = await registerAndPayMonthly(sc, `refshop${i}@demo.local`, `Ref Shop ${i}`, 'Cyan', `act_${i}`, approved.code)
    shopIds.push(sid)
  }

  let dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.tier.activePayingShops, 10)
  assert.equal(dash.tier.currentRenewalRatePct, 10)
  assert.equal(dash.wallet.pendingPaise, 50000)

  // 4. Bind shop #11 via /v1/referrals/validate before first paid sub; pay Magenta Monthly (39900p -> ₹200 = 20000p)
  const s11 = makeClient()
  const { data: otp11 } = await s11.api('otp', { login: 'refshop11@demo.local' })
  await s11.api('verify', { login: 'refshop11@demo.local', code: otp11.code, name: 'Ref Shop 11', address: 'Sola', pin: '380060' })
  await s11.v1('/v1/referrals/validate', 'POST', { code: approved.code, bindShop: true })
  await s11.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'act_11' })
  const s11Id = (await s11.api('state')).data.shop.id

  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.tier.activePayingShops, 11)
  assert.equal(dash.tier.currentRenewalRatePct, 15)

  // Shop #11 renews Magenta Monthly (39900p) at 15% = 5985p
  await s11.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'ren_11_a' })
  await s11.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'ren_11_a' })

  dash = await partner.v1('/v1/partner/dashboard')
  const ren11a = dash.recentEvents.find(e => e.source_payment_id === 'ren_11_a')
  assert.equal(ren11a.amount_paise, 5985)
  assert.equal(ren11a.tier_bps_snapshot, 1500)
  assert.equal(dash.recentEvents.filter(e => e.source_payment_id === 'ren_11_a').length, 1)

  // Drop active paying shops from 11 to 10 -> tier dynamically drops back to 10%!
  await admin.v1(`/v1/admin/shops/${shopIds[9]}/suspend`, 'POST', { reason: 'Churn test' })
  await s11.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'ren_11_b' })
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.tier.activePayingShops, 10)
  assert.equal(dash.tier.currentRenewalRatePct, 10)
  const ren11b = dash.recentEvents.find(e => e.source_payment_id === 'ren_11_b')
  assert.equal(ren11b.amount_paise, 3990)
  assert.equal(ren11b.tier_bps_snapshot, 1000)
  assert.equal(dash.recentEvents.find(e => e.source_payment_id === 'ren_11_a').tier_bps_snapshot, 1500)

  // 5. ₹29 Day Pass = ₹0 commission; Monthly -> Yearly upgrade = ₹200 bonus + 10%
  const s12 = makeClient()
  const { data: otp12 } = await s12.api('otp', { login: 'refshop12@demo.local' })
  await s12.api('verify', { login: 'refshop12@demo.local', code: otp12.code, name: 'Ref Shop 12', address: 'Sola', pin: '380060', partnerCode: approved.code })
  const dayQuote = await s12.v1('/v1/billing/quotes', 'POST', { planId: 'daypass', cycle: 'day_pass' })
  await s12.api('renew', { quoteId: dayQuote.id, event: 'dp_12' })
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.recentEvents.some(e => e.source_payment_id === 'dp_12'), false)

  await s11.api('renew', { plan: 'Magenta', cycle: 'Yearly', extra: 0, event: 'upg_11_y1' })
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.recentEvents.find(e => e.source_payment_id === 'upg_11_y1' && e.event_type === 'upgrade_bonus').amount_paise, 20000)
  assert.equal(dash.recentEvents.find(e => e.source_payment_id === 'upg_11_y1' && e.event_type === 'upgrade_commission').amount_paise, 39900)

  // 6. Refund webhook reverses ren_11_b commission cleanly
  await outsider.v1('/v1/webhooks/razorpay', 'POST', {
    eventId: 'wh_sub_ref_11b',
    event: 'subscription.refunded',
    sourcePaymentId: 'ren_11_b',
    reason: 'Chargeback'
  })
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.recentEvents.find(e => e.source_payment_id === 'ren_11_b').status, 'Reversed')
  assert.equal(dash.wallet.reversedPaise, 3990)

  // 7. Referral locked after first paid sub; Super Admin override creates audit record
  await s11.v1('/v1/referrals/validate', 'POST', { code: p2Approved.code, bindShop: true }, 409)
  const overrideRes = await admin.v1(`/v1/admin/partners/${s11Id}/referral`, 'POST', {
    partnerId: pRecord.id,
    reason: 'Verified original signup ticket'
  })
  assert.equal(overrideRes.referrer, pRecord.id)

  // 8. Tenant isolation & privacy check
  await outsider.v1('/v1/partner/dashboard', 'GET', null, 403)
  await outsider.v1('/v1/partner/shops', 'GET', null, 403)
  const pShops = await partner.v1('/v1/partner/shops')
  assert.ok(pShops.shops.length >= 11)
  const sampleShop = pShops.shops[0]
  assert.ok(sampleShop.businessContact.includes('@'))
  assert.ok(sampleShop.notice.includes('Customer personal data'))
  assert.equal('orders' in sampleShop, false)
  assert.equal('printGmv' in sampleShop, false)

  // 9. 7-day hold & KYC gate: never fabricate Verified when switches.kyc is false
  const kycRes = await partner.v1('/v1/partner/kyc', 'POST', { pan: 'ABCDE1234F', kind: 'UPI', account: 'aarav@upi' })
  assert.equal(kycRes.kycStatus, 'Pending')
  assert.equal(kycRes.verified, false)

  await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 50000 }, 403)

  await outsider.v1('/v1/webhooks/payouts', 'POST', {
    eventId: 'wh_kyc_p1',
    status: 'kyc_verified',
    partnerId: pRecord.id,
    beneficiaryId: kycRes.beneficiaryId
  })

  // Still inside 7-day hold -> 409 Insufficient available balance
  await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 50000 }, 409)

  // Advance clock past 7-day hold
  clock += 7 * 86400000 + 1000
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.wallet.pendingPaise, 0)
  const avail = dash.wallet.availablePaise
  assert.ok(avail >= 100000, `Expected matured balance >= ₹1000, got ${avail}`)

  // Minimum ₹500 check
  await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 49900 }, 400)

  // Concurrent withdrawals exceeding balance via Promise.all cannot overspend
  const halfPlusOne = Math.floor(avail / 2) + 5000
  const [w1, w2] = await Promise.all([
    partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: halfPlusOne }, null),
    partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: halfPlusOne }, null)
  ])
  const okOnes = [w1, w2].filter(r => r.status === 200)
  const failOnes = [w1, w2].filter(r => r.status === 409)
  assert.equal(okOnes.length, 1, 'Exactly one concurrent withdrawal should succeed')
  assert.equal(failOnes.length, 1, 'Second concurrent withdrawal must fail with 409')

  const payoutReqId = okOnes[0].data.id
  assert.equal(okOnes[0].data.paid, false)

  // Admin approves with simulated provider timeout -> UnknownPendingReconcile (never Paid)
  const toutRes = await admin.v1(`/v1/admin/payouts/${payoutReqId}/approve`, 'POST', {
    reason: 'Batch payout',
    simulateTimeout: true
  })
  assert.equal(toutRes.status, 'UnknownPendingReconcile')
  assert.equal(toutRes.paid, false)

  // Failure webhook releases reservation once; replay deduplicates cleanly
  const failWh = await outsider.v1('/v1/webhooks/payouts', 'POST', {
    eventId: 'wh_pout_fail_1',
    payoutId: payoutReqId,
    status: 'failed',
    reason: 'NPCI timeout'
  })
  assert.equal(failWh.status, 'Failed')
  const failWhDup = await outsider.v1('/v1/webhooks/payouts', 'POST', {
    eventId: 'wh_pout_fail_1',
    payoutId: payoutReqId,
    status: 'failed'
  })
  assert.equal(failWhDup.deduplicated, true)

  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.wallet.availablePaise, avail)
  assert.equal(dash.wallet.reservedPaise, 0)

  // Valid ₹500 withdrawal -> Admin approves -> Paid webhook settles to Paid
  const wOk = await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 50000 })
  const appRes = await admin.v1(`/v1/admin/payouts/${wOk.id}/approve`, 'POST', { reason: 'Verified withdrawal' })
  assert.equal(appRes.status, 'ApprovedPendingProvider')
  const paidWh = await outsider.v1('/v1/webhooks/payouts', 'POST', {
    eventId: 'wh_pout_paid_1',
    payoutId: wOk.id,
    status: 'paid'
  })
  assert.equal(paidWh.status, 'Paid')

  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.wallet.paidPaise, 50000)
  assert.equal(dash.wallet.availablePaise, avail - 50000)

  // Admin reversal of an already matured/available event debits wallet immutably
  const beforeRevAvail = dash.wallet.availablePaise
  await admin.v1('/v1/admin/commissions/reverse', 'POST', {
    sourcePaymentId: 'ren_11_a',
    reason: 'Post-settlement chargeback'
  })
  dash = await partner.v1('/v1/partner/dashboard')
  assert.equal(dash.wallet.availablePaise, beforeRevAvail - 5985)
})

test('Partner portal & public /partners UI render in VM across EN/HI/GU', async () => {
  const code = fs.readFileSync('public/app.js', 'utf8').split('run(async()=>{await sync();render()})')[0]
  const iconsCode = await (await fetch(host + '/icons.js')).text()
  const state = await (await fetch(host + '/api/state', { method: 'POST', body: '{}' })).json()
  state.partner = {
    partner: { id: 'p1', name: 'Demo Partner', city: 'Ahmedabad', email: 'p@demo.local', status: 'Approved', code: 'DEMO1234', kycStatus: 'Pending', payoutMode: 'manual' },
    tier: { activePayingShops: 4, currentRenewalRatePct: 10, nextTierThreshold: 11, nextTierRatePct: 15, holdDays: 7, minWithdrawPaise: 50000 },
    wallet: { pendingPaise: 20000, availablePaise: 50000, reservedPaise: 0, paidPaise: 0, reversedPaise: 0, negativeAdjustmentPaise: 0 },
    shops: [{ id: 'campus', name: 'Campus Prints', address: 'Gota', pin: '382481', businessContact: 'campus@demo.local', plan: 'Magenta', status: 'Active', renewalDate: Date.now() + 86400000 }],
    recentEvents: [{ event_type: 'activation', shop_id: 'campus', tier_bps_snapshot: 0, amount_paise: 20000, status: 'Pending', release_at: Date.now() + 86400000 }],
    beneficiaries: [],
    payouts: []
  }

  for (const route of ['/partners', '/partner']) {
    for (const lng of ['en', 'hi', 'gu']) {
      const nodes = {}
      const get = k => nodes[k] ??= { classList: { add() {}, remove() {} }, innerHTML: '', textContent: '', querySelector: () => null, insertAdjacentHTML(_, v) { this.innerHTML += v } }
      const ctx = {
        lang: lng,
        fetch: async () => ({ json: async () => state }),
        location: { pathname: route, search: '', href: 'http://127.0.0.1' + route, origin: 'http://127.0.0.1' },
        history: { replaceState() {}, pushState() {}, scrollRestoration: 'manual' },
        document: { querySelector: q => q === 'dialog' ? { open: false } : get(q), querySelectorAll: () => [], title: '' },
        navigator: {},
        innerHeight: 900,
        scrollY: 0,
        matchMedia: () => ({ matches: true }),
        scrollTo() {},
        setInterval() {},
        setTimeout() {},
        clearTimeout() {},
        URLSearchParams,
        Date, Math, Object, Array, Number, String, JSON, Error, RegExp, Map, Set
      }
      ctx.window = ctx
      vm.createContext(ctx)
      vm.runInContext(iconsCode + '\n' + code + `;data=${JSON.stringify(state)};shops=data.shops;render()`, ctx)
      assert.ok(get('main').innerHTML.length > 200, `${route} (${lng}) rendered empty`)
      assert.equal(get('main').innerHTML.includes('undefined'), false, `${route} (${lng}) contains undefined`)
    }
  }
})
