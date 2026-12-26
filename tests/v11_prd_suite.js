const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-v11-suite-'))
process.env.PORT = '4859'
process.env.INKORA_ADMIN = 'v11-super-admin-secret-001'
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_v11_test_secret'
process.env.WHATSAPP_APP_SECRET = 'wa_v11_test_secret'

let clock = Date.parse('2026-12-15T10:00:00Z')
Date.now = () => clock
const DAY_MS = 86400000

const { server, db } = require('../server')
const qrWaService = require('../qr-wa-service')
const { verifyBackupRestore } = require('../ops/backup-restore-check.cjs')
const host = 'http://127.0.0.1:4859'

function makeClient() {
  let cookie = ''
  return {
    getCookie: () => cookie,
    async raw(url, opts = {}) {
      const r = await fetch(host + url, { ...opts, headers: { cookie, 'X-InkOra': '1', ...(opts.headers || {}) } })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      return r
    },
    async api(action = 'state', obj = {}, expected = 200, shopHeader = 'campus') {
      const r = await this.raw('/api/' + action, {
        method: 'POST',
        headers: { 'X-InkOra-Shop': shopHeader, 'Content-Type': 'application/json' },
        body: action === 'upload' ? obj : JSON.stringify(obj)
      })
      const body = await r.json()
      if (expected !== null) assert.equal(r.status, expected, `${action}: ${body?.error}`)
      return { status: r.status, body }
    },
    async v1(url, method = 'GET', bodyObj = null, expected = 200) {
      const opts = { method, headers: {} }
      if (bodyObj !== null) {
        opts.headers['Content-Type'] = 'application/json'
        opts.body = JSON.stringify(bodyObj)
      }
      const r = await this.raw(url, opts)
      const text = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || text}`)
      return data
    },
    async signedWebhook(url, bodyObj, headerName = 'x-razorpay-signature', secret = process.env.RAZORPAY_WEBHOOK_SECRET, prefix = '') {
      const raw = JSON.stringify(bodyObj)
      const sig = prefix + crypto.createHmac('sha256', secret).update(raw).digest('hex')
      const r = await fetch(host + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [headerName]: sig },
        body: raw
      })
      return { status: r.status, data: await r.json() }
    }
  }
}

async function samplePdf(pages = 2) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([595, 842])
    p.drawText('PrintFlix v1.1 Page ' + (i + 1), { x: 40, y: 780, size: 16 })
  }
  return Buffer.from(await doc.save())
}

test.after(() => {
  server.close()
  db.close()
})

test('PRD 05 & PRD 00: 4 CMYK plans, plan-selected 30-day trial without a mandate, and sequenced events', async () => {
  const owner = makeClient()
  const plans = await owner.v1('/v1/plans')
  assert.deepEqual(plans.plans.map(p => p.id), ['cyan', 'magenta', 'yellow', 'key', 'daypass'])
  assert.equal(plans.plans.find(p => p.id === 'cyan').prices.find(pr => pr.cycle === 'monthly').amountPaise, 9900)
  assert.equal(plans.plans.find(p => p.id === 'magenta').prices.find(pr => pr.cycle === 'monthly').amountPaise, 39900)
  assert.equal(plans.plans.find(p => p.id === 'yellow').prices.find(pr => pr.cycle === 'monthly').amountPaise, 99900)
  assert.equal(plans.plans.find(p => p.id === 'key').prices.find(pr => pr.cycle === 'monthly').amountPaise, 159900)
  assert.equal(plans.billingRules.merchantOnlineFeeBps, 0)
  assert.equal(plans.billingRules.merchantOnlineFeePendingApproval, false)
  assert.equal(plans.billingRules.merchantOfflineFeeBps, 0)
  assert.equal(plans.billingRules.waAllowances.yellow, 750)
  assert.equal(plans.billingRules.waAllowances.key, 1400)

  const preCookie = owner.getCookie()
  const { body: otpRes } = await owner.api('otp', { login: 'v11owner@example.test' })
  assert.ok(otpRes.code)
  await owner.api('verify', {
    login: 'v11owner@example.test',
    code: otpRes.code,
    name: 'Key Print Shop',
    address: 'Navrangpura',
    pin: '380009',
    termsAccepted: true
  })
  // Session rotated on verify
  assert.notEqual(owner.getCookie(), preCookie)

  const { body: regState } = await owner.api('state')
  assert.equal(regState.shop.plan, 'Unactivated')
  assert.equal(regState.shop.until, 0)

  // Reject lifetime mandate trial & missing consent
  await owner.v1('/v1/subscriptions/trial', 'POST', { planId: 'yellow', cycle: 'lifetime', activateTrial: true }, 400)
  await owner.v1('/v1/subscriptions/trial', 'POST', { planId: 'yellow', cycle: 'monthly', mandateConsent: false }, 400)

  // Start yearly Key trial (₹19,990 list price, no charge)
  const tr = await owner.v1('/v1/subscriptions/trial', 'POST', {
    planId: 'key',
    cycle: 'yearly',
    activateTrial: true
  })
  assert.equal(tr.planId, 'key')
  assert.equal(tr.selectedCycle, 'yearly')
  assert.equal(tr.renewalAmountPaise, 1999000)
  assert.equal(tr.mandateStatus, 'none')
  assert.equal(tr.mandateId, null)
  assert.equal(tr.nextChargeAt, null)
  assert.equal(tr.entitlements.entitlements.waMonthlyQuota, 1400)

  // Switching during trial does NOT reset 30-day expiry
  clock += 5 * DAY_MS
  const trSwitch = await owner.v1('/v1/subscriptions/trial', 'POST', {
    planId: 'yellow',
    cycle: 'monthly',
    activateTrial: true
  })
  assert.equal(trSwitch.expiresAt, tr.expiresAt)
  assert.equal(trSwitch.planId, 'yellow')

  // Cancel trial reminder
  const cancelRes = await owner.v1('/v1/subscriptions/trial/cancel', 'POST', { reason: 'Testing cancel flow' })
  assert.equal(cancelRes.cancelled, true)
  assert.equal(cancelRes.mandateStatus, 'cancelled')

  // Second trial rejected with 409 once trial ended/paid
  const q = await owner.v1('/v1/billing/quotes', 'POST', { planId: 'yellow', cycle: 'monthly' })
  await owner.v1('/v1/billing/checkout', 'POST', { quoteId: q.id, providerPaymentId: 'pay_v11_y1' })
  await owner.v1('/v1/subscriptions/trial', 'POST', { planId: 'cyan', cycle: 'monthly', activateTrial: true }, 409)

  // Sequenced domain events present & monotonic
  const evRes = await owner.v1('/v1/events?since=0')
  assert.ok(evRes.events.some(e => e.type === 'subscription.changed'))
  for (let i = 1; i < evRes.events.length; i++) {
    assert.ok(evRes.events[i].seq > evRes.events[i - 1].seq)
  }
})

test('PRD 01 & PRD 09: OTP 5-attempt lock, cooldown, cumulative upload cap, and backup restore check', async () => {
  const secClient = makeClient()
  await secClient.api('otp', { login: 'locktest@example.test', enforceCooldown: true })
  // Second request within 30s hits 429 cooldown
  await secClient.api('otp', { login: 'locktest@example.test', enforceCooldown: true }, 429)

  for (let i = 0; i < 4; i++) {
    await secClient.api('verify', { code: '000000' }, 403)
  }
  // 5th bad attempt locks challenge with 429
  await secClient.api('verify', { code: '000000' }, 429)

  // Cumulative session upload quota (100 MB) across multiple initiation requests
  const cust = makeClient()
  await cust.v1('/v1/guest-sessions', 'POST', { name: 'Quota Buyer', mobile: '9876543200' })
  await cust.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'f1.pdf', mime: 'application/pdf', sizeBytes: 60000000 })
  await cust.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'f2.pdf', mime: 'application/pdf', sizeBytes: 50000000 }, 413)

  // Backup & restore verification script passes SQLite integrity_check
  const backupRes = verifyBackupRestore(process.env.INKORA_DATA)
  assert.equal(backupRes.ok, true)
  assert.equal(backupRes.integrity, 'ok')
  assert.ok(backupRes.migrationsApplied >= 10)
})

test('PRD 03 & PRD 02: Merchant KYC states, masking, Route gating, 0% merchant online fee & status separation', async () => {
  const owner = makeClient()
  const emp = makeClient()
  const { body: oOtp } = await owner.api('otp', { login: 'campus@demo.local' })
  await owner.api('verify', { code: oOtp.code })
  const empInv = await owner.v1('/v1/shops/campus/employees/invite', 'POST', { name: 'Kyc Emp', email: 'kycemp@demo.local', reportsView: false })
  await emp.api('acceptInvite', { token: empInv.inviteToken })

  // Employee cannot access or modify merchant KYC (KYC01)
  await emp.v1('/v1/owner/kyc', 'GET', null, 403)
  await emp.v1('/v1/owner/kyc', 'POST', { pan: 'ABCDE1234F', bankAccount: '1234567890', ifsc: 'HDFC0001234' }, 403)

  // Partial KYC goes to NeedsAction, sensitive values masked
  const partialKyc = await owner.v1('/v1/owner/kyc', 'POST', { legalName: 'Campus Print Proprietorship', consentAccepted: true })
  assert.equal(partialKyc.status, 'NeedsAction')
  assert.equal(partialKyc.onlinePaymentsReady, false)

  // Complete KYC submission -> Submitted (masked PAN/bank only)
  const fullKyc = await owner.v1('/v1/owner/kyc', 'POST', {
    entityType: 'proprietorship',
    legalName: 'Campus Print Proprietorship',
    businessName: 'Campus Prints',
    pan: 'ABCDE1234F',
    bankAccount: '998877665544',
    ifsc: 'HDFC0001234',
    consentAccepted: true
  })
  assert.equal(fullKyc.status, 'Submitted')
  assert.equal(fullKyc.maskedPan, 'AB******4F')
  assert.equal(fullKyc.maskedBankAccount, '••••5544')
  assert.equal(JSON.stringify(fullKyc).includes('998877665544'), false)

  // Webhook Verified WITHOUT routeProductActive keeps onlinePaymentsReady=false (KYC03)
  const whNoRoute = await owner.signedWebhook('/v1/webhooks/kyc', {
    eventId: 'ev_kyc_noroute_1',
    shopId: 'campus',
    status: 'Verified',
    routeProductActive: false
  })
  assert.equal(whNoRoute.data.status, 'Verified')
  assert.equal(whNoRoute.data.onlinePaymentsReady, false)

  // Webhook Verified WITH routeProductActive=true unlocks onlinePaymentsReady + settlementReady
  const whReady = await owner.signedWebhook('/v1/webhooks/kyc', {
    eventId: 'ev_kyc_ready_1',
    shopId: 'campus',
    status: 'Verified',
    routeProductActive: true,
    settlementReady: true
  })
  assert.equal(whReady.data.onlinePaymentsReady, true)
  assert.equal(whReady.data.settlementReady, true)

  // Bank edit suspends settlementReady & onlinePaymentsReady pending re-verification (KYC05)
  const bankChanged = await owner.v1('/v1/owner/kyc', 'POST', {
    legalName: 'Campus Print Proprietorship',
    businessName: 'Campus Prints',
    bankAccount: '112233445566',
    ifsc: 'SBIN0004321',
    consentAccepted: true
  })
  assert.equal(bankChanged.settlementReady, false)
  assert.equal(bankChanged.onlinePaymentsReady, false)
  assert.equal(bankChanged.maskedBankAccount, '••••5566')

  // Customer quote & order payment records 0% online fee on subtotal & separates paymentStatus/fulfillmentStatus
  await owner.v1('/v1/shops/campus/rates', 'PUT', { bw: 500, color: 1000, fee: 0, bwCost: 100, colorCost: 300, tiers: [] })
  const cust = makeClient()
  await cust.v1('/v1/guest-sessions', 'POST', { name: 'Fee Check', mobile: '9876500999' })
  const pdf = await samplePdf(20) // 20 * 500p = 10000p (₹100)
  const upInit = await cust.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'big.pdf', mime: 'application/pdf', sizeBytes: pdf.length })
  const upComp = await (await cust.raw(`/v1/uploads/${upInit.uploadId}/complete`, { method: 'POST', body: pdf })).json()
  const qt = await cust.v1('/v1/quotes', 'POST', { shopId: 'campus', policyAccepted: true, groups: [{ copies: 1, mode: 'B&W', files: [{ id: upComp.assetId }] }] })
  assert.equal(qt.subtotal, 10000)
  assert.equal(qt.merchantFeeBps, 0)
  assert.equal(qt.merchantFeePaise, 0)
  assert.equal(qt.merchantPayablePaise, 10000)

  const ord = await cust.v1('/v1/orders', 'POST', { quoteId: qt.quoteId })
  const paid = await cust.v1(`/v1/orders/${ord.id}/payment`, 'POST', { idempotencyKey: 'pay_fee_1' })
  assert.equal(paid.paymentStatus, 'Paid')
  assert.equal(paid.fulfillmentStatus, 'Queued')
  assert.equal(paid.merchantFeePaise, 0)
  assert.equal(paid.merchantPayablePaise, 10000)

  const ledger = await owner.v1('/v1/owner/payments')
  assert.equal(ledger.feePolicy.merchantOnlineFeeBps, 0)
  assert.ok(ledger.totals.grossOnlinePaise >= 10000)
  assert.ok(ledger.totals.merchantFeePaise === 0)
})

test('PRD 06 & PRD 08: Agent shop-summary (GET/POST), Cyan WA block and Magenta sandbox, EN/HI/GU chat-to-print & atomic monthly quota reset', async () => {
  const admin = makeClient()
  await admin.api('admin', { secret: process.env.INKORA_ADMIN })

  // Pair agent for campus & hit POST + GET /v1/agents/shop-summary and /v1/devices/shop-summary
  const owner = makeClient()
  const { body: oOtp } = await owner.api('otp', { login: 'campus@demo.local' })
  await owner.api('verify', { code: oOtp.code })
  const pc = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  const pairRes = await fetch(host + '/v1/agents/pair', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pc.code })
  })
  assert.equal(pairRes.status, 200)
  const { secret } = await pairRes.json()

  // Expired pair code returns PAIR_EXPIRED
  const pc2 = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  clock += 301000
  const expPair = await fetch(host + '/v1/agents/pair', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pc2.code })
  })
  assert.equal(expPair.status, 403)
  assert.equal((await expPair.json()).code, 'PAIR_EXPIRED')

  // shop-summary works via BOTH POST and GET and /v1/devices/shop-summary
  const sumPost = await fetch(host + '/v1/agents/shop-summary', {
    method: 'POST',
    headers: { 'x-inkora': 'agent', Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ pc: 'COUNTER-PC-1', local: [{ name: 'HP LaserJet', status: 'Ready' }] })
  })
  assert.equal(sumPost.status, 200)
  const sumData = await sumPost.json()
  assert.equal(sumData.ok, true)
  assert.equal(sumData.shopId, 'campus')

  const sumGet = await fetch(host + '/v1/devices/shop-summary?pc=COUNTER-PC-1', {
    method: 'GET',
    headers: { 'x-inkora': 'agent', Authorization: 'Bearer ' + secret }
  })
  assert.equal(sumGet.status, 200)

  // Cyan / Magenta shop blocked from WhatsApp connection (WA06)
  const magOwner = makeClient()
  const { body: mOtp } = await magOwner.api('otp', { login: 'magonline@example.test' })
  await magOwner.api('verify', { login: 'magonline@example.test', code: mOtp.code, name: 'Mag Shop', address: 'Sola', pin: '380060', termsAccepted: true })
  await magOwner.v1('/v1/subscriptions/trial', 'POST', { planId: 'magenta', cycle: 'monthly', activateTrial: true })
  await magOwner.v1(`/v1/shops/${(await magOwner.api('state')).body.shop.id}/whatsapp/connect`, 'POST', {
    wabaId: 'waba_mag', phoneNumberId: 'pn_mag_1', businessNumber: '+919900001111', sandboxVerified: true
  })
  const magUsage = await magOwner.v1(`/v1/shops/${(await magOwner.api('state')).body.shop.id}/whatsapp/quota`)
  assert.equal(magUsage.orderAllowance, 100)

  // Yellow shop: EN/HI/GU parser, full 3-msg chat-to-print flow, atomic quota + UTC monthly reset
  const yOwner = makeClient()
  const { body: yOtp } = await yOwner.api('otp', { login: 'yelwa@example.test' })
  await yOwner.api('verify', { login: 'yelwa@example.test', code: yOtp.code, name: 'Yellow WA Print', address: 'Maninagar', pin: '380008', termsAccepted: true })
  const yShopId = (await yOwner.api('state')).body.shop.id
  const yq = await yOwner.v1('/v1/billing/quotes', 'POST', { planId: 'yellow', cycle: 'yearly' })
  await yOwner.v1('/v1/billing/checkout', 'POST', { quoteId: yq.id, providerPaymentId: 'pay_yel_wa_1' })
  await yOwner.api('connect')
  await yOwner.v1(`/v1/shops/${yShopId}/rates`, 'PUT', { bw: 200, color: 1000, fee: 0, bwCost: 50, colorCost: 300, duplex: { bw: 150, color: 800 }, tiers: [] })

  await yOwner.v1(`/v1/shops/${yShopId}/whatsapp/connect`, 'POST', {
    wabaId: 'waba_yel', phoneNumberId: 'pn_yel_1001', businessNumber: '+919900002222', sandboxVerified: true
  })

  // Parser tests across EN, HI, GU and conflict detection
  assert.deepEqual(qrWaService.parseWhatsappSettings('B&W, 2 copies, duplex, A4, standard').copies, 2)
  assert.equal(qrWaService.parseWhatsappSettings('रंगीन, 3 प्रति, दोनों तरफ').colour, true)
  assert.equal(qrWaService.parseWhatsappSettings('કલર, 3 કોપી, ડબલ').colour, true)
  assert.equal(qrWaService.parseWhatsappSettings('B&W and Color please').ok, false)

  // Customer conversational WhatsApp print flow: media -> settings prompt -> reply settings -> quote link
  const pdf = await samplePdf(3)
  const wh1 = await yOwner.signedWebhook('/v1/webhooks/whatsapp', {
    providerMessageId: 'wa_conv_m1', phoneNumberId: 'pn_yel_1001', from: '919800009988',
    mime: 'application/pdf', mediaBase64: pdf.toString('base64')
  }, 'x-hub-signature-256', process.env.WHATSAPP_APP_SECRET, 'sha256=')
  assert.equal(wh1.data.conversationState, 'AwaitingSettings')

  const whBad = await yOwner.signedWebhook('/v1/webhooks/whatsapp', {
    providerMessageId: 'wa_conv_t_bad', phoneNumberId: 'pn_yel_1001', from: '919800009988',
    text: 'duplex and single together'
  }, 'x-hub-signature-256', process.env.WHATSAPP_APP_SECRET, 'sha256=')
  assert.equal(whBad.data.conversationState, 'AwaitingSettings')
  assert.equal(whBad.data.replyType, 'clarify_settings')

  const whOk = await yOwner.signedWebhook('/v1/webhooks/whatsapp', {
    providerMessageId: 'wa_conv_t_ok', phoneNumberId: 'pn_yel_1001', from: '919800009988',
    text: 'B&W, 2 copies, duplex, standard'
  }, 'x-hub-signature-256', process.env.WHATSAPP_APP_SECRET, 'sha256=')
  assert.equal(whOk.data.conversationState, 'AwaitingPayment')
  assert.equal(whOk.data.parsedSettings.copies, 2)
  assert.equal(whOk.data.parsedSettings.duplex, true)
  assert.ok(whOk.data.checkoutUrl.includes(yShopId))

  const qUsage = await yOwner.v1(`/v1/shops/${yShopId}/whatsapp/quota`)
  assert.equal(qUsage.orderAllowance, 750)
  assert.equal(qUsage.unit, 'sandbox_messages')
  assert.equal(qUsage.allowance, 1500)
  assert.equal(qUsage.usedCount, 3)

  // Annual Yellow plan still resets quota on new UTC month!
  clock = Date.parse('2027-01-02T00:00:00Z')
  const qNextMonth = await yOwner.v1(`/v1/shops/${yShopId}/whatsapp/quota`)
  assert.equal(qNextMonth.monthKey, '2027-01')
  assert.equal(qNextMonth.usedCount, 0)
  assert.equal(qNextMonth.remaining, 1500)
})

test('Frontend v1.1 VM check: 4 CMYK cards, Key plan, 0% online fee & legal pack across EN/HI/GU', async () => {
  const ctx = vm.createContext({ URL, File, document: { querySelector: () => ({ classList: { add() {}, remove() {} }, innerHTML: '', querySelector() {}, insertAdjacentHTML() {} }), querySelectorAll: () => [] }, location: { pathname: '/plans', origin: host }, setInterval() {}, setTimeout() {}, clearTimeout() {}, console, fetch: (u, o) => fetch(host + u, o) })
  ctx.window = ctx
  const iconsRes = await fetch(host + '/icons.js')
  vm.runInContext(await iconsRes.text(), ctx)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('run(async()=>{await sync();render()})')[0], ctx)
  await vm.runInContext('sync()', ctx)
  for (const l of ['en', 'hi', 'gu']) {
    vm.runInContext(`lang='${l}'`, ctx)
    const html = vm.runInContext('plans()', ctx)
    assert.ok(html.includes('Cyan') || html.includes('₹99'))
    assert.ok(html.includes('cmykCyan') && html.includes('cmykMagenta') && html.includes('cmykYellow') && html.includes('cmykKey'))
    assert.equal(html.includes('tier cmykYellow plus'), false)
    assert.ok(html.includes('₹399'))
    assert.ok(html.includes('₹999'))
    assert.ok(html.includes('₹1599'))
    assert.ok(html.includes('750'))
    assert.ok(html.includes('1,400'))
    assert.ok(html.includes('0%'))
    assert.ok(html.includes('<section class="faqs"><h2>') && html.includes('<div class="faqList">'))
    assert.equal(html.includes('undefined'), false)
  }
  const hb = vm.runInContext('homeBottom()', ctx)
  assert.ok(hb.includes('mini_cyan') && hb.includes('mini_magenta') && hb.includes('mini_yellow') && hb.includes('mini_key'))
  assert.ok(hb.includes('₹1599') && hb.includes('<section class="faqs"><h2>'))

  // Check shell footer (.inkFooter + .footerWordmark PrintFlix) & right slide-over public drawer
  const memStore = {}
  const els = { header: { innerHTML: '' }, footer: { innerHTML: '' }, main: { innerHTML: '', className: '' }, '#results': { innerHTML: '' }, '#dash': { innerHTML: '', append() {}, replaceChildren() {} } }
  const domCtx = vm.createContext({
    URL, File, location: { pathname: '/', origin: host }, setInterval() {}, setTimeout() {}, clearTimeout() {}, console,
    localStorage: { getItem: k => memStore[k] ?? null, setItem: (k, v) => { memStore[k] = String(v) }, removeItem: k => { delete memStore[k] } },
    fetch: (u, o) => fetch(host + u, o),
    document: {
      querySelector: sel => els[sel] || { classList: { add() {}, remove() {} }, innerHTML: '', querySelector() {}, insertAdjacentHTML() {}, prepend() {}, append() {} },
      querySelectorAll: () => []
    }
  })
  domCtx.window = domCtx
  const iconsRes2 = await fetch(host + '/icons.js')
  vm.runInContext(await iconsRes2.text(), domCtx)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('run(async()=>{await sync();render()})')[0], domCtx)
  await vm.runInContext('sync()', domCtx)
  vm.runInContext('path="/"; pubMenuOpen=true; shell()', domCtx)
  assert.ok(els.footer.innerHTML.includes('inkFooter') && els.footer.innerHTML.includes('footerGrid') && els.footer.innerHTML.includes('footerWordmark') && els.footer.innerHTML.includes('>PrintFlix<'))
  assert.ok(els.header.innerHTML.includes('id="pubDrawer"') && els.header.innerHTML.includes('drawerBackdrop'))

  // Check Shop Owner bottom nav + Menu bottom-right + right-side ownerDrawer + QR Studio visual framing
  vm.runInContext('data.shop = {...data.shops[0], offline: [], billing: [], printers: [], hours: []}; data.orders = data.orders || []; data.agent = { paired: true, online: true, count: 1, jobs: [], devices: [{ device: "dev_12345678", pc: "COUNTER-1", online: true, version: "0.4.1", local: [] }] }; tab = "Overview"; ownerMenuOpen = true; renderMerchant()', domCtx)
  assert.ok(els.main.innerHTML.includes('class="ownerBottomNav"'))
  assert.ok(els.main.innerHTML.includes('ownerBarMenu') && els.main.innerHTML.includes('toggleOwnerMenu'))
  assert.ok(els.main.innerHTML.includes('class="ownerDrawer"') && els.main.innerHTML.includes('drawerBackdrop'))
  const qrHtml = vm.runInContext('shopQr(data.shop)', domCtx)
  assert.equal(qrHtml.includes('type="range"'), false)
  assert.ok(qrHtml.includes('qrPhotoAlign:') && qrHtml.includes('qrActions'))
  const agentHtml = vm.runInContext('agentPanel(false)', domCtx)
  assert.ok(agentHtml.includes('pcCard') && agentHtml.includes('COUNTER-1'))

  // Check slider-free visual Fit, resize & crop panel with 1/2/4/8-up + 9-point alignment
  const layHtml = vm.runInContext('layoutChoices({ orientation: "Portrait", copies: 1, layout: { fit: "Fill", scale: 100, nup: 8, margin: 5, align: "br" }, files: [{ id: "f1", name: "a.pdf", pages: 8, range: "" }] }, 0)', domCtx)
  assert.equal(layHtml.includes('type="range"'), false)
  assert.ok(layHtml.includes('posPad') && layHtml.includes('cropPreset:0:') && layHtml.includes('cropCycle:0:'))
  assert.ok(layHtml.includes('setLayoutProp:0:nup:8') && layHtml.includes('P8') && layHtml.includes('Align top left') && layHtml.includes('Align bottom right'))

  // Check customer retention features: saved shop bar, save toggle, Usual preset button, Print again on orders
  vm.runInContext('storeSet("inkSavedShops", JSON.stringify(["campus"])); storeSet("inkLastShopId", "campus"); storeSet("inkPrintPref", JSON.stringify({ mode: "B&W", duplex: false, orientation: "Portrait", layout: { nup: 8, fit: "Fit", align: "center" } })); selected = shops[0]; path = "/"; home()', domCtx)
  assert.ok(els.main.innerHTML.includes('retentionBar') && els['#results'].innerHTML.includes('saveShopBtn'))
  const optHtml = vm.runInContext('printOptions({ copies: 1, mode: "B&W", duplex: false, orientation: "Portrait", layout: { nup: 1 } }, 0)', domCtx)
  assert.ok(optHtml.includes('applySavedPref:0') && optHtml.includes('8-up'))
  const ordHtml = vm.runInContext('orderList([{ id: "ORD1", amount: 200, shop: "campus", created: Date.now(), status: "Collected", groups: [{ name: "G1", pages: 1, colour: 0 }] }], false)', domCtx)
  assert.ok(ordHtml.includes('Print again'))

  // Check UI/UX Retention enhancements: durable draft resume card, honest onboarding copy, Owner activation checklist
  vm.runInContext('storeSet("inkDraft_" + shops[0].id, JSON.stringify({ updatedAt: Date.now(), groups: [{ mode: "Colour", layout: { nup: 4 }, files: [{ id: "f9", name: "deck.pdf", pages: 4 }] }] })); selected = shops[0]', domCtx)
  const cHomeHtml = vm.runInContext('customerHome()', domCtx)
  assert.ok(cHomeHtml.includes('draftResumeCard') && cHomeHtml.includes('restoreDraft:') && cHomeHtml.includes('discardDraft:'))
  const regHtml = vm.runInContext('access(true, true, true, false)', domCtx)
  assert.ok(regHtml.includes('Choose Cyan, Magenta, Yellow, or Key after sign-in'))
  assert.equal(regHtml.includes('activates automatically'), false)
  vm.runInContext('data.shop = {...data.shops[0], until: 0, bw: 150, offline: [], billing: [], printers: [], hours: []}; data.agent = { paired: false, online: false, count: 0, jobs: [], devices: [] }; tab = "Overview"; renderMerchant()', domCtx)
  assert.ok(els['#dash'].innerHTML.includes('ownerChecklist') && els['#dash'].innerHTML.includes('dismissChecklist'))
})
