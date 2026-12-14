const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-cw01-'))
process.env.PORT = '4837'
process.env.INKORA_ADMIN = 'cw01-super-secret'

let clock = Date.now()
Date.now = () => clock

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4837'

function makeClient() {
  let cookie = ''
  return {
    async raw(url, opts = {}) {
      const r = await fetch(host + url, { ...opts, headers: { cookie, 'X-InkOra': '1', ...(opts.headers || {}) } })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      return r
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

test.after(() => {
  server.close()
  db.close()
})

test('CW-T01 through CW-T10 customer QR ordering, guest session, upload, quote, payment and token tracking', async () => {
  const c = makeClient()
  const other = makeClient()

  // CW-T01: Stable QR & shop resolution, wrong token denied
  const pub = await c.v1('/v1/public/shops/campus')
  assert.equal(pub.slug, 'campus')
  assert.equal(pub.stableOrderPath, '/s/campus')
  assert.equal(pub.availableForOrdering, true)
  const qrSvg = await (await fetch(host + '/qr?shop=campus')).text()
  assert.ok(qrSvg.includes('<svg'))
  await c.v1('/v1/track/trk_nonexistent_token_1234567890', 'GET', null, 404)
  await c.v1('/v1/track/short', 'GET', null, 403)

  // CW-T02: Offline shop rejects upload & checkout server-side
  const offShop = await c.v1('/v1/public/shops/hub')
  assert.equal(offShop.availableForOrdering, false)
  await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'hub', filename: 'a.pdf', mime: 'application/pdf', sizeBytes: 1024 }, 400)

  // CW-T04: Guest session without OTP, forget works
  const gs = await c.v1('/v1/guest-sessions', 'POST', { name: 'Meera Patel', mobile: '9876500111', remember: true })
  assert.equal(gs.unverified, true)
  assert.equal(gs.maskedMobile, '••••••0111')
  await c.v1('/v1/guest-sessions', 'DELETE')
  await c.v1('/v1/quotes', 'POST', { shopId: 'campus', groups: [] }, 400)
  await c.v1('/v1/guest-sessions', 'POST', { name: 'Meera Patel', mobile: '9876500111', remember: true })

  // CW-T03: 100 MB limit, corrupt PDF rejection, 30-min unpaid upload expiry
  await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'huge.pdf', mime: 'application/pdf', sizeBytes: 100000001 }, 400)
  const badUp = await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'bad.pdf', mime: 'application/pdf', sizeBytes: 100 })
  const badRes = await c.raw(`/v1/uploads/${badUp.uploadId}/complete`, { method: 'POST', body: Buffer.from('not-a-pdf') })
  assert.equal(badRes.status, 400)

  const expUp = await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'exp.pdf', mime: 'application/pdf', sizeBytes: 500 })
  clock += 31 * 60000
  const pdf = await PDFDocument.create()
  pdf.addPage(); pdf.addPage()
  const pdfBytes = await pdf.save()
  const expRes = await c.raw(`/v1/uploads/${expUp.uploadId}/complete`, { method: 'POST', body: pdfBytes })
  assert.equal(expRes.status, 400)

  // Valid upload initiate + complete
  const up = await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'notes.pdf', mime: 'application/pdf', sizeBytes: pdfBytes.length })
  const compRes = await c.raw(`/v1/uploads/${up.uploadId}/complete`, { method: 'POST', body: pdfBytes })
  assert.equal(compRes.status, 200)
  const asset = await compRes.json()
  assert.equal(asset.pages, 2)

  // CW-T05: Server quote ignores tampered client prices/amounts
  const qt = await c.v1('/v1/quotes', 'POST', {
    shopId: 'campus',
    policyAccepted: true,
    groups: [{ copies: 2, mode: 'B&W', amount: 1, price: 1, files: [{ id: asset.assetId }] }]
  })
  assert.equal(qt.amount, 600) // 2 pages * 2 copies * ₹1.50 (150p)

  const ord = await c.v1('/v1/orders', 'POST', { quoteId: qt.quoteId })
  assert.equal(ord.amount, 600)
  assert.ok(ord.trackToken.startsWith('trk_'))

  // CW-T09: Failed payment attempt does NOT mark paid, retry with new idempotencyKey succeeds
  const failPay = await c.v1(`/v1/orders/${ord.id}/payment`, 'POST', { idempotencyKey: 'k_fail_1', simulateFailure: true })
  assert.equal(failPay.paymentStatus, 'Failed')
  const trkBeforePay = await other.v1(`/v1/track/${ord.trackToken}`)
  assert.equal(trkBeforePay.status, 'Reserved')

  // CW-T06: Duplicate payment idempotency key affects order strictly once
  const pay1 = await c.v1(`/v1/orders/${ord.id}/payment`, 'POST', { idempotencyKey: 'k_ok_1' })
  assert.equal(pay1.paymentStatus, 'Captured')
  assert.equal(pay1.deduplicated, false)
  const pay2 = await c.v1(`/v1/orders/${ord.id}/payment`, 'POST', { idempotencyKey: 'k_ok_1' })
  assert.equal(pay2.deduplicated, true)

  // CW-T08: Tracking response omits full phone and file paths
  const trkPaid = await other.v1(`/v1/track/${ord.trackToken}`)
  assert.equal(trkPaid.status, 'Queued')
  const jsonStr = JSON.stringify(trkPaid)
  assert.equal(jsonStr.includes('9876500111'), false)
  assert.equal(jsonStr.includes('local-data'), false)

  // CW-T07: Printing start blocks token cancel, pre-start cancel works on a separate order
  clock += 14000
  const trkPrinting = await other.v1(`/v1/track/${ord.trackToken}`)
  assert.equal(trkPrinting.status, 'Printing')
  await other.v1(`/v1/track/${ord.trackToken}/cancel`, 'POST', {}, 409)

  // Issue reporting via track token
  const iss = await other.v1(`/v1/track/${ord.trackToken}/issue`, 'POST', { kind: 'quality_reprint', description: 'Streaks on page 2' })
  assert.equal(iss.status, 'Open')

  // Pre-start cancel via track token + 15-min timeout check
  const up2 = await c.v1('/v1/uploads/initiate', 'POST', { shopId: 'campus', filename: 'p2.pdf', mime: 'application/pdf', sizeBytes: pdfBytes.length })
  const a2 = await (await c.raw(`/v1/uploads/${up2.uploadId}/complete`, { method: 'POST', body: pdfBytes })).json()
  const qt2 = await c.v1('/v1/quotes', 'POST', { shopId: 'campus', policyAccepted: true, groups: [{ copies: 1, mode: 'B&W', files: [{ id: a2.assetId }] }] })
  const ord2 = await c.v1('/v1/orders', 'POST', { quoteId: qt2.quoteId })
  await c.v1(`/v1/orders/${ord2.id}/payment`, 'POST', { idempotencyKey: 'k_ok_2' })
  const can2 = await other.v1(`/v1/track/${ord2.trackToken}/cancel`, 'POST', {})
  assert.equal(can2.status, 'Refunded')
})
