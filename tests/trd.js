const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-trd-'))
process.env.PORT = '4840'
process.env.INKORA_ADMIN = 'trd-super-secret'

let clock = Date.now()
Date.now = () => clock

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4840'

function makeClient() {
  let cookie = ''
  return {
    async api(action = 'state', body = {}, expected = 200) {
      const r = await fetch(host + '/api/' + action, {
        method: 'POST',
        headers: { cookie, 'X-InkOra': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const data = await r.json()
      if (expected !== null) assert.equal(r.status, expected, `${action}: ${data?.error || r.status}`)
      return data
    },
    async v1(url, method = 'GET', bodyObj = null, expected = 200, extraHeaders = {}) {
      const opts = { method, headers: { cookie, 'X-InkOra': '1', ...extraHeaders } }
      if (bodyObj !== null) {
        opts.headers['Content-Type'] = 'application/json'
        opts.body = JSON.stringify(bodyObj)
      }
      const r = await fetch(host + url, opts)
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      const text = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || text}`)
      return { status: r.status, headers: r.headers, data }
    }
  }
}

async function agentCall(endpoint, secret, body = {}, expected = 200) {
  const headers = { 'x-inkora': 'agent', 'Content-Type': 'application/json' }
  if (secret) headers.Authorization = 'Bearer ' + secret
  const r = await fetch(host + endpoint, { method: 'POST', headers, body: JSON.stringify(body) })
  const data = await r.json()
  if (expected !== null) assert.equal(r.status, expected, `${endpoint}: ${data?.error || r.status}`)
  return data
}

test.after(() => {
  server.close()
  db.close()
})

test('TRD architecture, agent v1 endpoints, correlation IDs, fencing claims, offline batch, and observability metrics', async () => {
  const admin = makeClient()
  const owner = makeClient()
  const guest = makeClient()
  const stranger = makeClient()

  // 1. Update manifest & signature
  const { data: manifest } = await stranger.v1('/v1/agents/update-manifest')
  assert.equal(manifest.heartbeatIntervalSeconds, 60)
  assert.equal(manifest.staleThresholdSeconds, 90)
  assert.equal(manifest.minPollIntervalMs, 5000)
  assert.equal(manifest.idleRestartRequired, true)
  assert.equal(manifest.rollbackSupported, false)
  assert.ok(manifest.setup.sha256.length === 64)
  assert.equal(manifest.tray,undefined)
  assert.ok(manifest.signature.length === 64)

  // 2. Correlation IDs & structured error code on denied request
  const errRes = await stranger.v1('/v1/admin/metrics', 'GET', null, 403, { 'X-Correlation-Id': 'cor_trace_999' })
  assert.equal(errRes.headers.get('x-correlation-id'), 'cor_trace_999')
  assert.equal(errRes.data.correlationId, 'cor_trace_999')
  assert.equal(errRes.data.code, 'FORBIDDEN')

  // 3. Pair two PCs on Magenta shop (campus) + test allowlisted commands over /v1/agents/heartbeat
  await admin.api('admin', { secret: 'trd-super-secret' })
  const { code: oOtp } = await owner.api('otp', { login: 'campus@demo.local' })
  await owner.api('verify', { code: oOtp })
  await owner.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0 })

  const pCode1 = (await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})).data.code
  const ag1 = await agentCall('/v1/agents/pair', null, { code: pCode1 })
  assert.ok(ag1.secret)
  assert.equal(ag1.heartbeatIntervalSeconds, 60)

  const pCode2 = (await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})).data.code
  const ag2 = await agentCall('/v1/agents/pair', null, { code: pCode2 })
  assert.ok(ag2.secret)

  await agentCall('/v1/agents/shop-summary','bad',{},403)
  const snap=await agentCall('/v1/agents/shop-summary',ag1.secret,{pc:"Pilot",local:[{name:"Queue A",status:"Unknown"}]})
  assert.equal(snap.pcs.length,2);assert.equal(snap.shop,"Campus Prints");assert.ok(!JSON.stringify(snap).includes(ag1.secret))
  // Allowlisted command via /v1/admin/agents/:id/commands
  await admin.v1('/v1/admin/agents/campus/commands', 'POST', { command: 'rm -rf /', reason: 'Bad shell' }, 400)
  await admin.v1('/v1/admin/agents/campus/commands', 'POST', { command: 'refresh_printers', reason: 'Sync queues' })

  const hb1 = await agentCall('/v1/agents/heartbeat', ag1.secret, { version: '0.4.0', kind: 'Service', paused: false })
  assert.equal(hb1.ok, true)
  assert.equal(hb1.commands.some(c => c.command === 'refresh_printers'), true)
  await agentCall('/v1/agents/heartbeat', ag2.secret, { version: '0.4.0', kind: 'Tray', paused: false })

  // 4. Customer TRD flow: /v1/uploads/init (snake_case), /v1/uploads/complete, /v1/orders/quote, /v1/orders/checkout, /v1/orders/:id/status
  await guest.v1('/v1/guest-sessions', 'POST', { name: 'TRD Customer', mobile: '9876543211' })
  await guest.v1('/v1/uploads/init', 'POST', { shop_id: 'campus', group_id: 'grp1', size: 1000, mime: 'application/x-msdownload' }, 400)

  const pdf = await PDFDocument.create(); pdf.addPage()
  const pdfBytes = Buffer.from(await pdf.save())
  const { data: u1 } = await guest.v1('/v1/uploads/init', 'POST', { shop_id: 'campus', group_id: 'grp1', size: pdfBytes.length, mime: 'application/pdf' })
  const { data: comp1 } = await guest.v1('/v1/uploads/complete', 'POST', { uploadId: u1.uploadId, contentBase64: pdfBytes.toString('base64') })
  assert.equal(comp1.pages, 1)

  const { data: q1 } = await guest.v1('/v1/orders/quote', 'POST', {
    shop_id: 'campus',
    groups: [{ copies: 1, mode: 'B&W', files: [{ id: comp1.assetId, range: '1' }] }]
  })
  const { data: chk1 } = await guest.v1('/v1/orders/checkout', 'POST', {
    quoteId: q1.quoteId,
    idempotencyKey: 'trd_ord_1'
  })
  assert.equal(chk1.status, 'Queued')
  assert.ok(chk1.trackToken)

  // Scoped order status access checks
  await stranger.v1(`/v1/orders/${chk1.id}/status`, 'GET', null, 403)
  const { data: st } = await stranger.v1(`/v1/orders/${chk1.id}/status?token=${encodeURIComponent(chk1.trackToken)}`)
  assert.equal(st.status, 'Queued')

  // Advance past 13s pickup delay -> two agents race /v1/agents/jobs/claim
  clock += 15000
  await agentCall('/v1/agents/heartbeat', ag1.secret, { paused: false })
  await agentCall('/v1/agents/heartbeat', ag2.secret, { paused: false })

  const [c1, c2] = await Promise.all([
    agentCall('/v1/agents/jobs/claim', ag1.secret, { paused: false }),
    agentCall('/v1/agents/jobs/claim', ag2.secret, { paused: false })
  ])
  const winners = [c1, c2].filter(c => !!c.fencingToken)
  const losers = [c1, c2].filter(c => !c.fencingToken)
  assert.equal(winners.length, 1)
  assert.equal(losers.length, 1)
  const winSecret = c1.fencingToken ? ag1.secret : ag2.secret
  const winClaim = winners[0]

  // Spooling -> printing -> completed via /v1/agents/jobs/:id/events
  await agentCall(`/v1/agents/jobs/${winClaim.id}/events`, winSecret, { ticket: winClaim.fencingToken, stage: 'spooling', physical: false })
  await agentCall(`/v1/agents/jobs/${winClaim.id}/events`, winSecret, { ticket: winClaim.fencingToken, stage: 'printing', physical: false })
  await agentCall(`/v1/agents/jobs/${winClaim.id}/events`, winSecret, { ticket: winClaim.fencingToken, stage: 'completed', physical: false })

  const { data: stDone } = await stranger.v1(`/v1/orders/${chk1.id}/status?token=${encodeURIComponent(chk1.trackToken)}`)
  assert.equal(stDone.status, 'Ready')

  // 5. Uncertain physical / needs_confirmation locks job & never auto-reclaims
  const { data: u2 } = await guest.v1('/v1/uploads/init', 'POST', { shop_id: 'campus', group_id: 'grp2', size: pdfBytes.length, mime: 'application/pdf' })
  const { data: comp2 } = await guest.v1('/v1/uploads/complete', 'POST', { uploadId: u2.uploadId, contentBase64: pdfBytes.toString('base64') })
  const { data: q2 } = await guest.v1('/v1/orders/quote', 'POST', {
    shop_id: 'campus',
    groups: [{ copies: 1, mode: 'B&W', files: [{ id: comp2.assetId, range: '1' }] }]
  })
  const { data: chk2 } = await guest.v1('/v1/orders/checkout', 'POST', { quoteId: q2.quoteId, idempotencyKey: 'trd_ord_2' })
  clock += 15000
  const cl2 = await agentCall('/v1/agents/jobs/claim', ag1.secret, { paused: false })
  assert.ok(cl2.fencingToken)
  await agentCall(`/v1/agents/jobs/${chk2.id}/events`, ag1.secret, { ticket: cl2.fencingToken, stage: 'spooling', physical: false })
  await agentCall(`/v1/agents/jobs/${chk2.id}/events`, ag1.secret, { ticket: cl2.fencingToken, stage: 'needs_confirmation', reason: 'Uncertain paper output' })

  // Even after waiting, Review claim is never auto-claimed
  clock += 300000
  await agentCall('/v1/agents/heartbeat', ag2.secret, { paused: false })
  const reClaim = await agentCall('/v1/agents/jobs/claim', ag2.secret, { paused: false })
  assert.equal(reClaim.fencingToken, null)

  // 6. Agent offline batch ingestion with deduplication
  const batchRes = await agentCall('/v1/agents/offline-events/batch', ag1.secret, {
    events: [
      { eventId: 'batch_sp_1', pages: 12, copies: 1, color: false },
      { eventId: 'batch_sp_1', pages: 12, copies: 1, color: false }
    ]
  })
  assert.equal(batchRes.processed, 2)
  assert.equal(batchRes.results[0].deduplicated, false)
  assert.equal(batchRes.results[1].deduplicated, true)

  // 7. TRD observability metrics endpoint (/v1/admin/metrics)
  const { data: metrics } = await admin.v1('/v1/admin/metrics')
  assert.equal(metrics.agents.heartbeatExpectedSeconds, 60)
  assert.equal(metrics.agents.staleThresholdSeconds, 90)
  assert.equal(metrics.observability.unknownCount >= 1, true)
  assert.equal(metrics.observability.documentContentAccessibleToAdmin, false)
  assert.ok(metrics.observability.printingOutcomes.completed >= 1)
  assert.ok(metrics.observability.printingOutcomes.reviewUnknown >= 1)
})
