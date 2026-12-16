const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const vm = require('node:vm')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-legalpay-'))
process.env.PORT = '4841'
process.env.INKORA_ADMIN = 'legalpay-super-secret'
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_legalpay'

let clock = Date.now()
Date.now = () => clock
const MINUTE = 60000

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4841'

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
    async signedWebhook(url, bodyObj, customSig = null) {
      const raw = JSON.stringify(bodyObj)
      const sig = customSig ?? crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex')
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

test('Payment, partial refund, timeout refund, reconciliation & webhook controls', async () => {
  const admin = makeClient()
  const owner = makeClient()
  const emp = makeClient()
  const cust = makeClient()

  // Wrong webhook signature rejected
  const badSig = await cust.signedWebhook('/v1/webhooks/razorpay', { eventId: 'bad_sig_1', event: 'payment.captured' }, '0'.repeat(64))
  assert.equal(badSig.status, 403)

  // Replay webhook deduplicates cleanly
  const okWh1 = await cust.signedWebhook('/v1/webhooks/razorpay', { eventId: 'ev_lp_1', event: 'payment.captured', amountPaise: 5000, shopId: 'campus' })
  assert.equal(okWh1.status, 200)
  assert.equal(okWh1.data.deduplicated, false)
  const okWh2 = await cust.signedWebhook('/v1/webhooks/razorpay', { eventId: 'ev_lp_1', event: 'payment.captured', amountPaise: 5000, shopId: 'campus' })
  assert.equal(okWh2.status, 200)
  assert.equal(okWh2.data.deduplicated, true)

  // Owner + Employee setup on campus
  await admin.api('admin', { secret: 'legalpay-super-secret' })
  const { code: oOtp } = await owner.api('otp', { login: 'campus@demo.local' })
  await owner.api('verify', { code: oOtp })
  const inv = await owner.v1('/v1/shops/campus/employees/invite', 'POST', { name: 'ReadOnly Emp', email: 'ro@campus.test', reportsView: false })
  await emp.api('acceptInvite', { token: inv.inviteToken })

  // Pair agent on campus so queue doesn't auto-complete inside 15-min timeout test
  const pairC = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  const pRes = await (await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pairC.code }) })).json()
  await fetch(host + '/agent/poll', { method: 'POST', headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + pRes.secret, 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: false }) })

  // 15-minute no-start timeout records eligible_auto refund with 0 fee deduction
  const pdf4 = await PDFDocument.create()
  for (let i = 0; i < 4; i++) pdf4.addPage()
  const pdfBytes = await pdf4.save()

  const f1 = await cust.api('upload', pdfBytes, 200, 'campus')
  const ordTimeout = await cust.api('reserve', { shop: 'campus', name: 'Aarti', mobile: '9876511111', request: 'lp_timeout', groups: [{ copies: 1, mode: 'Colour', files: [f1] }] })
  assert.equal(ordTimeout.amount, 3200)
  await cust.api('pay', { id: ordTimeout.id })

  clock += 16 * MINUTE
  const empRefundsAfterTimeout = await emp.v1('/v1/shops/campus/refunds')
  assert.equal(empRefundsAfterTimeout.readOnly, true)
  const autoRow = empRefundsAfterTimeout.refunds.find(r => r.order_id === ordTimeout.id)
  assert.ok(autoRow)
  assert.equal(autoRow.kind, 'eligible_auto')
  assert.equal(autoRow.amount_paise, 3200)
  assert.equal(autoRow.fee_deduction_paise, 0)

  // Refresh agent lease so campus stays online for next order
  await fetch(host + '/agent/poll', { method: 'POST', headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + pRes.secret, 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: false }) })

  // Partial refunds & cap enforcement + employee read-only vs mutate block
  const f2 = await cust.api('upload', pdfBytes, 200, 'campus')
  const ordPartial = await cust.api('reserve', { shop: 'campus', name: 'Aarti', mobile: '9876511111', request: 'lp_partial', groups: [{ copies: 1, mode: 'Colour', files: [f2] }] })
  await cust.api('pay', { id: ordPartial.id })

  // Employee cannot initiate refund
  await emp.v1('/v1/shops/campus/refunds/request', 'POST', { orderId: ordPartial.id, amountPaise: 500, reason: 'Unauthorized' }, 403)

  // First partial refund by owner (1000p of 3200p)
  const r1 = await owner.v1('/v1/shops/campus/refunds/request', 'POST', {
    orderId: ordPartial.id,
    amountPaise: 1000,
    kind: 'partial_quality',
    idempotencyKey: 'partial_key_1',
    reason: 'Blurred page 2'
  })
  assert.equal(r1.status, 'PartiallyRefunded')
  assert.equal(r1.feeDeductionPaise, 0)
  assert.equal(r1.remainingRefundablePaise, 2200)
  assert.equal(r1.providerStatus, 'ProcessingLocal')

  // Replay idempotencyKey deduplicates
  const r1Dup = await owner.v1('/v1/shops/campus/refunds/request', 'POST', {
    orderId: ordPartial.id,
    amountPaise: 1000,
    kind: 'partial_quality',
    idempotencyKey: 'partial_key_1',
    reason: 'Blurred page 2'
  })
  assert.equal(r1Dup.deduplicated, true)

  // Exceeding captured minus prior refunds rejected
  await admin.v1(`/v1/admin/orders/${ordPartial.id}/refund`, 'POST', { amountPaise: 2300, kind: 'partial_quality', reason: 'Over cap' }, 400)

  // Remaining 2200p settles to Refunded
  const r2 = await admin.v1(`/v1/admin/orders/${ordPartial.id}/refund`, 'POST', { amountPaise: 2200, kind: 'partial_quality', reason: 'Final partial quality adjustment' })
  assert.equal(r2.status, 'Refunded')
  assert.equal(r2.remainingRefundablePaise, 0)

  // Provider webhook completes refund processing status
  await cust.signedWebhook('/v1/webhooks/razorpay', { eventId: 'wh_ref_done_1', event: 'refund.processed', refundId: r1.refundId })
  const empRefundsFinal = await emp.v1('/v1/shops/campus/refunds')
  assert.equal(empRefundsFinal.refunds.find(r => r.id === r1.refundId).provider_status, 'Completed')

  // Finance separation & Daily reconciliation
  const fin = await admin.v1('/v1/admin/finance')
  assert.equal(fin.separation.voluntaryFeeDeductionEnabled, false)
  assert.equal(fin.separation.sixPercentPenaltyApproved, false)
  assert.ok(fin.orderRefunds.length >= 3)

  const recOk = await admin.v1('/v1/admin/finance/reconcile', 'POST', { reason: 'Nightly clean batch' })
  assert.equal(recOk.discrepancyPaise, 0)

  const recMismatch = await admin.v1('/v1/admin/finance/reconcile', 'POST', {
    reason: 'Detect gateway diff',
    providerCapturedPaise: recOk.capturedPaise + 5000
  })
  assert.equal(recMismatch.status, 'AlertDiscrepancy')
  assert.equal(recMismatch.discrepancyPaise, 5000)
})

test('Legal center API, 12 v2.0 policies across EN/HI/GU, section-wise sidebar & token hygiene', async () => {
  const c = makeClient()
  const meta = await c.v1('/v1/legal')
  assert.equal(meta.version, 'v2.0-2026-12-15')
  assert.equal(meta.effectiveDate, '2026-12-15')
  assert.ok(meta.disclosures.legalEntity.includes('pending'))
  assert.equal(meta.pages.length, 12)
  assert.equal(meta.disclosures.sixPercentPenaltyApproved, false)
  assert.equal(meta.disclosures.voluntaryRefundFeeDeductionEnabled, false)

  // Aliases also resolve cleanly
  const aliasRes = await c.v1('/v1/legal/refunds')
  assert.equal(aliasRes.slug, 'refund-policy')

  const recConsent = await c.v1('/v1/auth/consent', 'POST', { policyVersion: 'v2.0-2026-12-15', accepted: true })
  assert.equal(recConsent.accepted, true)

  const code = fs.readFileSync('public/app.js', 'utf8').split('run(async()=>{await sync();render()})')[0]
  const iconsCode = await (await fetch(host + '/icons.js')).text()
  const state = await (await fetch(host + '/api/state', { method: 'POST', body: '{}' })).json()

  // Section-wise sidebar verification on /terms: clicking section 1 renders ONLY section 1; clicking section 2 renders ONLY section 2
  const mkVm = (lng, route) => {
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
    return { ctx, get }
  }

  const { ctx: termsVm, get: termsNodes } = mkVm('en', '/terms')
  let html1 = termsNodes('main').innerHTML
  assert.ok(html1.includes('legalSidebar'))
  assert.ok(html1.includes('Contracting party and scope'))
  assert.ok(html1.includes('PrintFlix is the trading name of'))
  assert.equal(html1.includes('data-section="2"'), false) // ONLY section 1 open!
  assert.equal(/\{\{[A-Z0-9_]+\}\}/.test(html1), false) // Zero unresolved {{TOKEN}} placeholders!

  // Click section 2 in sidebar -> ONLY section 2 opens, section 1 card closes!
  vm.runInContext("legalActiveSection='2';render()", termsVm)
  let html2 = termsNodes('main').innerHTML
  assert.ok(html2.includes('data-section="2"'))
  assert.ok(html2.includes('PrintFlix provides a technology service for locating participating print shops'))
  assert.equal(html2.includes('data-section="1"'), false)

  // Click Show All -> all 26 sections visible
  vm.runInContext("legalActiveSection='all';render()", termsVm)
  let htmlAll = termsNodes('main').innerHTML
  assert.ok(htmlAll.includes('data-section="1"'))
  assert.ok(htmlAll.includes('data-section="26"'))

  // Direct /about (section 1) and /contact (section 2) work cleanly without login
  const { get: aboutNodes } = mkVm('en', '/about')
  assert.ok(aboutNodes('main').innerHTML.includes('data-section="1"'))
  assert.equal(aboutNodes('main').innerHTML.includes('data-section="2"'), false)
  const { get: contactNodes } = mkVm('en', '/contact')
  assert.ok(contactNodes('main').innerHTML.includes('data-section="2"'))
  assert.equal(contactNodes('main').innerHTML.includes('data-section="1"'), false)

  // Verify every /legal/<slug> and direct public route renders in EN, HI, GU inside VM without undefined or raw tokens
  const routes = ['', '/terms', '/privacy', '/refund-policy', '/shipping-delivery', '/payment-policy', '/acceptable-use', '/shop-agreement', '/subscription-policy', '/partner-agreement', '/data-retention', '/about', '/contact', '/grievance', '/cookie-policy', ...meta.pages.map(s => '/legal/' + s)]
  for (const r of routes) {
    const route = r || '/legal'
    for (const lng of ['en', 'hi', 'gu']) {
      const { get } = mkVm(lng, route)
      const html = get('main').innerHTML
      assert.ok(html.length > 300, `${route} (${lng}) empty`)
      assert.equal(html.includes('undefined'), false, `${route} (${lng}) contains undefined`)
      assert.equal(/\{\{[A-Z0-9_]+\}\}/.test(html), false, `${route} (${lng}) contains raw token`)
      assert.ok(html.includes('v2.0-2026-12-15'), `${route} (${lng}) missing policy version`)
      // Ensure internal PRD docs 13 & 14 are NOT rendered publicly
      assert.equal(html.includes('Razorpay Activation PRD'), false, `${route} leaks internal File 13`)
    }
  }
})
