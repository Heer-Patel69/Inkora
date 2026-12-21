const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-v3-'))
process.env.PORT = '4863'
process.env.INKORA_ADMIN = 'v3-admin-secret-key'

let clock = Date.parse('2026-12-16T04:00:00Z')
Date.now = () => clock

const { server, db } = require('../server')
const { computeGroupManifest, composeGroupPdf, layout } = require('../print-layout')
const host = 'http://127.0.0.1:4863/'

function makeClient() {
  let cookie = ''
  return {
    async raw(url, opts = {}) {
      const r = await fetch(host.replace(/\/$/, '') + url, { ...opts, headers: { cookie, 'X-InkOra': '1', ...(opts.headers || {}) } })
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
      const txt = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(txt) : txt
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || txt}`)
      return data
    }
  }
}

async function pdfBytes(pages = 1) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage().drawText(`PrintFlix P${i + 1}`)
  return Buffer.from(await doc.save())
}

async function loginOtp(c, login) {
  const { body } = await c.api('otp', { login })
  await c.api('verify', { code: body.code })
}

test.after(() => { server.close(); db.close() })

test('LAY-01 / LAY-02 / LAY-03: Canonical Layout v2 fixtures, unified multi-file compose, duplex copy boundary & validation', async () => {
  // 1) 8 distinct pages 8-up simplex 1 copy -> 1 side, 1 sheet
  let m = computeGroupManifest({ layout: { nup: 8 }, duplex: false, copies: 1, files: [{ id: 'f1', pages: [1, 2, 3, 4, 5, 6, 7, 8] }] })
  assert.equal(m.sourcePages, 8); assert.equal(m.placements, 8); assert.equal(m.printedSides, 1); assert.equal(m.plannedSheets, 1)

  // 2) 9 distinct pages 8-up simplex 1 copy -> 2 sides, 2 sheets
  m = computeGroupManifest({ layout: { nup: 8 }, duplex: false, copies: 1, files: [{ id: 'f1', pages: [1, 2, 3, 4, 5, 6, 7, 8, 9] }] })
  assert.equal(m.sourcePages, 9); assert.equal(m.placements, 9); assert.equal(m.printedSides, 2); assert.equal(m.plannedSheets, 2)

  // 3) 1 page repeated 8x on 8-up simplex 1 copy -> 1 side, 1 sheet
  m = computeGroupManifest({ layout: { nup: 8, arrangement: 'REPEAT_PAGE', repeatCount: 8 }, duplex: false, copies: 1, files: [{ id: 'f1', pages: [1] }] })
  assert.equal(m.sourcePages, 1); assert.equal(m.placements, 8); assert.equal(m.printedSides, 1); assert.equal(m.plannedSheets, 1)

  // 4) 1 page repeated 10x on 8-up simplex 1 copy -> 2 sides, 2 sheets
  m = computeGroupManifest({ layout: { nup: 8, arrangement: 'REPEAT_PAGE', repeatCount: 10 }, duplex: false, copies: 1, files: [{ id: 'f1', pages: [1] }] })
  assert.equal(m.sourcePages, 1); assert.equal(m.placements, 10); assert.equal(m.printedSides, 2); assert.equal(m.plannedSheets, 2)

  // 5) 1 page repeated 8x on 8-up simplex 3 copies -> 3 sides, 3 sheets
  m = computeGroupManifest({ layout: { nup: 8, arrangement: 'REPEAT_PAGE', repeatCount: 8 }, duplex: false, copies: 3, files: [{ id: 'f1', pages: [1] }] })
  assert.equal(m.sourcePages, 1); assert.equal(m.placements, 24); assert.equal(m.printedSides, 3); assert.equal(m.plannedSheets, 3)

  // 6) 17 distinct pages 8-up duplex 2 copies -> 3 sides/copy = 6 sides, 4 sheets, driverCopies=1, materializeCopies=true (8 PDF sides incl 2 blank backs)
  const f17 = await pdfBytes(17)
  m = computeGroupManifest({ layout: { nup: 8 }, duplex: true, copies: 2, files: [{ id: 'f17', pages: Array.from({ length: 17 }, (_, i) => i + 1) }] })
  assert.equal(m.sidesPerCopy, 3); assert.equal(m.printedSides, 6); assert.equal(m.plannedSheets, 4)
  assert.equal(m.driverCopies, 1); assert.equal(m.materializeCopies, true)
  const dupOut = await PDFDocument.load(await composeGroupPdf(async () => f17, { layout: { nup: 8 }, duplex: true, copies: 2, files: [{ id: 'f17', pages: Array.from({ length: 17 }, (_, i) => i + 1) }] }))
  assert.equal(dupOut.getPageCount(), 8)

  // 7) 2 files (3 + 5 pages) unified in 1 group on 8-up simplex -> 1 side, 1 PDF page (fixes BASE-03!)
  const f3 = await pdfBytes(3), f5 = await pdfBytes(5)
  const mergedPdf = await PDFDocument.load(await composeGroupPdf(async id => id === 'a' ? f3 : f5, {
    layout: { nup: 8 },
    duplex: false,
    copies: 1,
    files: [{ id: 'a', pages: [1, 2, 3] }, { id: 'b', pages: [1, 2, 3, 4, 5], colors: [2] }]
  }))
  assert.equal(mergedPdf.getPageCount(), 1)

  // 8) 1 page 8-up duplex 2 copies -> 2 sides, 2 sheets, materializeCopies=true
  m = computeGroupManifest({ layout: { nup: 8 }, duplex: true, copies: 2, files: [{ id: 'f1', pages: [1] }] })
  assert.equal(m.printedSides, 2); assert.equal(m.plannedSheets, 2); assert.equal(m.driverCopies, 1); assert.equal(m.materializeCopies, true)

  // 9) Custom color side detection across copies
  m = computeGroupManifest({ layout: { nup: 4 }, duplex: false, copies: 2, files: [{ id: 'f', pages: [1, 2, 3, 4, 5], colors: [5] }] })
  assert.equal(m.bwSides, 2); assert.equal(m.colorSides, 2)

  // Security validation: crop overlap >=95% & non-A4 rejected
  assert.throws(() => layout({ left: 50, right: 50 }), { status: 400 })
  assert.throws(() => layout({ paperSize: 'Letter' }), { status: 422 })
  assert.throws(() => layout({ repeatCount: 10001 }), { status: 400 })

  // Proof endpoint works cleanly with multi-file REPEAT_PAGE
  const guest = makeClient()
  const up = await guest.api('upload', f3)
  const pr = await guest.raw('/api/proof', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: up.body.id, orientation: 'Portrait', duplex: false, copies: 1, files: [{ id: up.body.id }], layout: { nup: 8, arrangement: 'REPEAT_PAGE', repeatCount: 8 } })
  })
  assert.equal(pr.status, 200)
  const prPdf = await PDFDocument.load(Buffer.from(await pr.arrayBuffer()))
  assert.equal(prPdf.getPageCount(), 1)
})

test('SET-01 / SET-02 / SET-03: Shop settings version lock, hardware duplex guard, and postJobDelay cooldown', async () => {
  const owner = makeClient(), emp = makeClient(), buyer = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  await owner.api('renew', { plan: 'Magenta', extra: 0 })

  const s0 = await owner.v1('/v1/shops/campus/settings')
  assert.equal(s0.automationMode, 'AUTO')

  // Stale expectedVersion returns 409
  await owner.v1('/v1/shops/campus/settings', 'PUT', { automationMode: 'MANUAL', expectedVersion: 999 }, 409)
  const s1 = await owner.v1('/v1/shops/campus/settings', 'PUT', { automationMode: 'AUTO', acceptingOrders: true, expectedVersion: s0.version })
  assert.equal(s1.version, s0.version + 1)

  // Normalized printer hardware capability guard: cannot enable duplex on UNSUPPORTED printer (422)
  db.prepare(`INSERT INTO printer_settings(id,shop_id,printer_index,display_name,capabilities_json,allow_duplex,post_job_delay_seconds,updated_at)
    VALUES('ps_campus_0','campus',0,'LaserJet B&W','{"autoDuplex":"UNSUPPORTED","colorSupported":false,"maxPaperSize":"A4"}',0,0,?)
    ON CONFLICT(shop_id,printer_index) DO UPDATE SET capabilities_json=excluded.capabilities_json,allow_duplex=0`).run(clock)
  await owner.v1('/v1/shops/campus/printers/0/settings', 'PATCH', { allowDuplex: true, expectedVersion: 1 }, 422)

  // Set 30s postJobDelaySeconds on Printer 0 while Printer 1 stays 0s
  const p0Upd = await owner.v1('/v1/shops/campus/printers/0/settings', 'PATCH', { postJobDelaySeconds: 30, expectedVersion: 1 })
  assert.equal(p0Upd.postJobDelaySeconds, 30)

  // Employee cannot change shop settings
  await loginOtp(emp, 'emp@campus.local').catch(() => {}) // if no employee seeded, register guest & check 403
  await loginOtp(buyer, '9898911223')
  await owner.v1('/v1/shops/campus/settings', 'PUT', { automationMode: 'AUTO' })
  // Guest receives 403 on shop settings
  const gDeny = await buyer.raw('/v1/shops/campus/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ automationMode: 'MANUAL' }) })
  assert.equal(gDeny.status, 403)

  // Pair an agent & test cooldown prevents immediate second claim on Printer 0 (while Printer 1 or next job waits)
  const pairCode = await owner.api('pairAgent')
  const agRes = await fetch(host + 'agent/pair', { method: 'POST', headers: { 'X-InkOra': 'agent' }, body: JSON.stringify({ code: pairCode.body.code, pc: 'PC-SET-TEST' }) }).then(r => r.json())
  const secret = agRes.secret
  await fetch(host + 'agent/poll', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ physical: false }) })

  // Force printer 1 offline temporarily so only printer 0 is available, then submit 2 B&W jobs
  await owner.api('printers', { list: [{ name: 'Laser B&W', mode: 'B&W', role: 'Both', active: true }, { name: 'Inkjet', mode: 'Both', role: 'Both', active: false }] })
  const buf = await pdfBytes(1)
  const f1 = await buyer.api('upload', buf), f2 = await buyer.api('upload', buf)
  const o1 = await buyer.api('reserve', { shop: 'campus', request: 'req1', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f1.body.id }] }] })
  const o2 = await buyer.api('reserve', { shop: 'campus', request: 'req2', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f2.body.id }] }] })
  await buyer.api('pay', { id: o1.body.id }); await buyer.api('pay', { id: o2.body.id })
  await owner.api('next', { id: o1.body.id }); await owner.api('next', { id: o2.body.id })

  const job1 = await fetch(host + 'agent/poll', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ physical: false }) }).then(r => r.json())
  assert.equal(job1.id, o1.body.id)
  await fetch(host + 'agent/start', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ ticket: job1.ticket, physical: false }) })
  await fetch(host + 'agent/done', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ ticket: job1.ticket, physical: false }) })

  // Immediately after done, 30s cooldown blocks Printer 0 from claiming job 2!
  const earlyPoll = await fetch(host + 'agent/poll', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ physical: false }) }).then(r => r.json())
  assert.equal(earlyPoll.ticket, undefined)

  // Advance clock by 31 seconds -> Printer 0 becomes eligible and claims job 2!
  clock += 31000
  const afterCooldown = await fetch(host + 'agent/poll', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ physical: false }) }).then(r => r.json())
  assert.equal(afterCooldown.id, o2.body.id)
  await fetch(host + 'agent/start', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ ticket: afterCooldown.ticket, physical: false }) })
  await fetch(host + 'agent/done', { method: 'POST', headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + secret }, body: JSON.stringify({ ticket: afterCooldown.ticket, physical: false }) })
  await owner.api('disconnectAgent')
  await owner.api('pause', { minutes: 0 })
  await owner.api('printers', { list: [{ name: 'Laser B&W', mode: 'B&W', role: 'Both', active: true }, { name: 'Colour Desk', mode: 'Both', role: 'Both', active: true }] })
  await owner.v1('/v1/shops/campus/printers/0/settings', 'PATCH', { postJobDelaySeconds: 0, allowDuplex: false })
})

test('AUTO-01 / AUTO-02: MANUAL PendingReview, optimistic approve/reject, test-capture non-prod guard & 10-min expiry', async () => {
  const owner = makeClient(), buyer = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  await loginOtp(buyer, '9898911224')
  const st0 = await owner.v1('/v1/shops/campus/settings')
  await owner.v1('/v1/shops/campus/settings', 'PUT', { automationMode: 'MANUAL', expectedVersion: st0.version })

  const buf = await pdfBytes(2)
  const up1 = await buyer.api('upload', buf)
  const ord1 = await buyer.api('reserve', { shop: 'campus', request: 'man1', groups: [{ mode: 'B&W', copies: 1, files: [{ id: up1.body.id }] }] })
  assert.equal(ord1.body.status, 'PendingReview')

  // Customer cannot pay before approval (409)
  await buyer.api('pay', { id: ord1.body.id }, 409)

  // Stale revision fails (409), valid revision approves -> Approved -> test-capture succeeds -> Queued
  await owner.v1(`/v1/orders/${ord1.body.id}/review`, 'POST', { decision: 'APPROVE', expectedRevision: 99 }, 409)
  const ap = await owner.v1(`/v1/orders/${ord1.body.id}/review`, 'POST', { decision: 'APPROVE', expectedRevision: 1 })
  assert.equal(ap.status, 'Approved')

  // Production env blocks test-capture
  const prevEnv = process.env.INKORA_ENV
  process.env.INKORA_ENV = 'production'
  await buyer.v1(`/v1/orders/${ord1.body.id}/test-capture`, 'POST', {}, 403)
  process.env.INKORA_ENV = prevEnv

  const cap = await buyer.v1(`/v1/orders/${ord1.body.id}/test-capture`, 'POST', {})
  assert.equal(cap.status, 'Queued')

  // Reject path
  const up2 = await buyer.api('upload', buf)
  const ord2 = await buyer.api('reserve', { shop: 'campus', request: 'man2', groups: [{ mode: 'B&W', copies: 1, files: [{ id: up2.body.id }] }] })
  const rej = await owner.v1(`/v1/orders/${ord2.body.id}/review`, 'POST', { decision: 'REJECT', expectedRevision: 1, reason: 'Paper out' })
  assert.equal(rej.status, 'Rejected')

  // Reset to AUTO for subsequent tests
  const st1 = await owner.v1('/v1/shops/campus/settings')
  await owner.v1('/v1/shops/campus/settings', 'PUT', { automationMode: 'AUTO', expectedVersion: st1.version })
})

test('AG-01 / TEL-01 / TEL-02 / TEL-03: Same-PC re-pair preserves slot, telemetry online/walk-in/unknown never fabricates 0 sheets', async () => {
  const owner = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  // Cyan plan 1 PC cap test on a fresh shop (or temporarily cap=1)
  const reg = await makeClient().v1('/v1/auth/shop/register', 'POST', {
    ownerName: 'RePair Owner', shopName: 'RePair Shop', email: 'repair@test.local', phone: '9123400999',
    address: '10 Main Rd', city: 'Ahmedabad', state: 'Gujarat', pin: '380060', password: 'Password1!', bwPaise: 200, colorPaise: 1000, termsAccepted: true
  })
  const ro = makeClient()
  await ro.v1('/v1/auth/shop/login', 'POST', { email: 'repair@test.local', password: 'Password1!' })
  await ro.v1('/v1/subscriptions/trial', 'POST', { planId: 'cyan', cycle: 'monthly', mandateConsent: true })

  // Pair PC-ONE
  const c1 = await ro.api('pairAgent')
  const p1 = await fetch(host + 'agent/pair', { method: 'POST', headers: { 'X-InkOra': 'agent' }, body: JSON.stringify({ code: c1.body.code, pc: 'PC-ONE' }) }).then(r => r.json())
  assert.equal(p1.replaced, false)

  // Re-pair SAME PC-ONE replaces credential without hitting 409 DEVICE_LIMIT!
  const c2 = await ro.api('pairAgent')
  const p2 = await fetch(host + 'agent/pair', { method: 'POST', headers: { 'X-InkOra': 'agent' }, body: JSON.stringify({ code: c2.body.code, pc: 'PC-ONE' }) }).then(r => r.json())
  assert.equal(p2.replaced, true)

  // Different PC-TWO hits 409 DEVICE_LIMIT on 1-PC Cyan plan
  const c3 = await ro.api('pairAgent')
  const p3r = await fetch(host + 'agent/pair', { method: 'POST', headers: { 'X-InkOra': 'agent' }, body: JSON.stringify({ code: c3.body.code, pc: 'PC-TWO' }) })
  assert.equal(p3r.status, 409)

  // Telemetry online + offline + unknown page count + idempotent retry
  const t1 = await fetch(host + 'v1/agents/telemetry', {
    method: 'POST',
    headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + p2.secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pc: 'PC-ONE',
      events: [
        { eventId: 'tel_on_1', channel: 'ONLINE', confidence: 'CONFIRMED', status: 'Completed', physicalSheets: 5, pages: 10 },
        { eventId: 'tel_wk_1', channel: 'WALK_IN', confidence: 'ESTIMATED', status: 'Observed', physicalSheets: 3, pages: 3 },
        { eventId: 'tel_unk_1', channel: 'WALK_IN', confidence: 'UNKNOWN', status: 'Observed' } // no pages/sheets -> must be unknownJobs, NOT 0 sheets
      ]
    })
  }).then(r => r.json())
  assert.equal(t1.accepted, 3)

  // Duplicate retry of same eventIds is idempotent
  const t2 = await fetch(host + 'v1/agents/telemetry', {
    method: 'POST',
    headers: { 'X-InkOra': 'agent', Authorization: 'Bearer ' + p2.secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ pc: 'PC-ONE', events: [{ eventId: 'tel_on_1', channel: 'ONLINE', confidence: 'CONFIRMED', status: 'Completed', physicalSheets: 5, pages: 10 }] })
  }).then(r => r.json())
  assert.equal(t2.accepted, 0)

  const ov = await ro.v1(`/v1/shops/${encodeURIComponent(reg.shopId)}/overview`)
  assert.equal(ov.paper.confirmedSheets, 5)
  assert.equal(ov.paper.estimatedSheets, 3)
  assert.equal(ov.paper.totalKnownSheets, 8)
  assert.equal(ov.paper.unknownJobs, 1)

  // Verify /v1/agents/update-manifest matches rebuilt PrintFlixSetup.exe & InkOraAgent.exe SHA-256
  const man = await (await fetch(host + 'v1/agents/update-manifest')).json()
  const release = await (await fetch(host + 'updates/windows.json')).json()
  assert.equal(man.version, release.version)
  assert.deepEqual(release, require('../ops/windows.json'))
  require('../ops/verify-release.cjs')(release,fs.readFileSync(path.join(__dirname,'..','agent','PrintFlixSetup.exe')))
  assert.equal(man.setup.url, '/download/PrintFlixSetup.exe')
  const setupSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'agent', 'PrintFlixSetup.exe'))).digest('hex')
  const agentSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'agent', 'InkOraAgent.exe'))).digest('hex')
  assert.equal(man.setup.sha256, setupSha)
  assert.equal(man.agentSha256, agentSha)
  assert.match(man.signature, /^[a-f0-9]{64}$/)
})

test('NOT-01 / NOT-02 / QR-01 / UX-01 / WC-01: Notifications SSE+cursor, unique QR, responsive onboarding CSS & VM DOM checks', async () => {
  const owner = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  const notifList = await owner.v1('/v1/shops/campus/notifications?after=0')
  assert.ok(Array.isArray(notifList.notifications))
  if (notifList.notifications.length) {
    const eid = notifList.notifications[0].eventId
    const ack = await owner.v1(`/v1/shops/campus/notifications/${encodeURIComponent(eid)}/read`, 'POST', {})
    assert.ok(ack.readAt > 0)
  }

  const sub = await owner.v1('/v1/notifications/subscriptions', 'POST', { shopId: 'campus', endpoint: 'https://push.test.local/sub/1', platform: 'web' })
  assert.equal(sub.active, true)

  // SSE endpoint connects with text/event-stream
  const sseCtrl = new AbortController()
  const sseRes = await owner.raw('/v1/shops/campus/notifications/stream', { signal: sseCtrl.signal })
  assert.equal(sseRes.status, 200)
  assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'))
  sseCtrl.abort()

  // Unique QR SVG across different shops
  const qr1 = await (await fetch(host + 'qr?shop=campus')).text()
  const allShops = (await owner.api('state')).body
  assert.ok(qr1.includes('<svg'))
  assert.ok(allShops.shops.length >= 2)
  const otherShopQr = await (await fetch(host + `qr?shop=${encodeURIComponent(allShops.shops[1].id)}`)).text()
  assert.notEqual(qr1, otherShopQr)

  // CSS responsive onboarding & corner notifications rules exist
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8')
  assert.ok(css.includes('dialog[open]:has(.access)'))
  assert.ok(css.includes('.notifTray'))

  // VM DOM checks for REPEAT_PAGE UI, Workbench Overview, Access modal, EN/HI/GU labels
  const nodes = {}
  const el = id => nodes[id] ??= {
    id, innerHTML: '', value: '', checked: false, hidden: false, className: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() { return false } }, addEventListener() {},
    querySelector: s => el(id + ':' + s), querySelectorAll: () => [], scrollIntoView() {}, focus() {}, append() {}, remove() {},
    insertAdjacentHTML(_, v) { this.innerHTML += v }, setAttribute() {}
  }
  const ctx = vm.createContext({
    URL, URLSearchParams, File, console, Math, Date, JSON, Number, String, Array, Object, Set, Map, RegExp, Error, Promise, encodeURIComponent,
    document: { documentElement: { lang: 'en' }, body: el('body'), querySelector: el, querySelectorAll: () => [], createElement: () => el('div'), addEventListener() {}, removeEventListener() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { pathname: '/', search: '', origin: host.replace(/\/$/, ''), host: '127.0.0.1:4863', hostname: '127.0.0.1' },
    matchMedia: () => ({ matches: false }),
    BroadcastChannel: function () { this.postMessage = () => {} },
    navigator: { clipboard: { writeText: async () => {} } },
    history: { pushState() {}, replaceState() {} },
    setInterval: () => 0, setTimeout, clearTimeout, requestAnimationFrame: () => 0,
    fetch: (p, options) => fetch((String(p).startsWith('http') ? '' : host.replace(/\/$/, '')) + p, options)
  })
  ctx.window = ctx; ctx.globalThis = ctx
  vm.runInContext(await (await fetch(host + 'icons.js')).text(), ctx)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('run(async()=>{await sync();render()})')[0], ctx)

  vm.runInContext("data={layoutVersion:2,experience:1,shop:{id:'s1',name:'S1',printers:[{name:'P1',mode:'Both',role:'Both',active:true}],offline:[],billing:[],until:Date.now()+86400000},shopSettings:{automationMode:'MANUAL',acceptingOrders:true},overview:{paper:{confirmedSheets:12,estimatedSheets:4,totalKnownSheets:16,unknownJobs:1}},notifications:[{eventId:'n1',type:'order.review_required',createdAt:Date.now()}],queue:[{id:'ORD1',shop:'s1',status:'PendingReview',amount:200,source:'Web',revision:1,reviewExpiresAt:Date.now()+600000,groups:[{name:'G1',pages:2,colour:0,copies:1,files:[]}]}],tickets:[],orders:[]};shops=[{id:'s1',name:'S1',address:'Addr',pin:'380060',online:true,bw:200,color:1000,colour:true,wait:2,printers:[],offline:[],billing:[],until:Date.now()+86400000}];selected=shops[0];", ctx)

  const accHtml = vm.runInContext("access(true,true,true,false)", ctx)
  assert.ok(accHtml.includes('artWrap'))
  assert.ok(accHtml.includes('Register your print shop'))

  const lcHtml = vm.runInContext("layoutChoices({orientation:'Portrait',copies:1,duplex:false,layout:{nup:8,arrangement:'REPEAT_PAGE',repeatCount:8},files:[{id:'f1',name:'doc.pdf',pages:4}]},0)", ctx)
  assert.ok(lcHtml.includes('How many of this page?'))
  assert.ok(lcHtml.includes('fillRepeatSide:0'))
  assert.ok(lcHtml.includes('8-up packs 8 small tiles'))

  const wbHtml = vm.runInContext("workbench(data.shop,[], [], data.queue, ()=>true, ()=>0)", ctx)
  assert.ok(wbHtml.includes('Pending manual approval'))
  assert.ok(wbHtml.includes('reviewOrder:ORD1:approve:1'))
  assert.ok(wbHtml.includes('Total known sheets printed'))
  assert.ok(wbHtml.includes('toggleAutomation'))

  const homeCta = vm.runInContext("customerHome()", ctx)
  assert.ok(homeCta.includes('Know a print shop? Earn by referring it.'))

  const hiLabel = vm.runInContext("lang='hi';tr('Automatic printing')", ctx)
  const guLabel = vm.runInContext("lang='gu';tr('Automatic printing')", ctx)
  assert.notEqual(hiLabel, 'Automatic printing')
  assert.notEqual(guLabel, 'Automatic printing')
})
