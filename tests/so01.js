const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-pilot-so01-'))
process.env.PORT = '4836'
process.env.INKORA_ADMIN = 'so01-super-secret'

let clock = Date.now()
Date.now = () => clock

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4836'

function makeClient() {
  let cookie = ''
  return {
    async api(action = 'state', obj = {}, expected = 200, shopHeader = 'campus') {
      const r = await fetch(host + '/api/' + action, {
        method: 'POST',
        headers: { cookie, 'X-InkOra': '1', 'X-InkOra-Shop': shopHeader },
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

test.after(() => {
  server.close()
  db.close()
})

test('Desktop Agent downloads (unified installer only) and pairing', async () => {
  const setupRes = await fetch(host + '/download/PrintFlixSetup.exe')
  assert.equal(setupRes.status, 200)
  assert.match(setupRes.headers.get('content-disposition'), /PrintFlixSetup\.exe/)
  for(const alias of ['InkoraSetup.exe','InkOraSetup.exe']){
    const old=await fetch(host+'/download/'+alias)
    assert.equal(old.status,200)
    assert.match(old.headers.get('content-disposition'), /PrintFlixSetup\.exe/)
    await old.body.cancel()
  }
  const setupBuf = Buffer.from(await setupRes.arrayBuffer())
  assert.equal(setupBuf.subarray(0, 2).toString('ascii'), 'MZ')

  assert.deepEqual(setupBuf,require('fs').readFileSync('agent/PrintFlixSetup.exe'))
  for(const p of ['InkOraAgent.exe','InkOra-Windows-Agent.zip'])assert.equal((await fetch(host+'/download/'+p)).status,404)
  const dlPage = await (await fetch(host + '/download')).text()
  assert.equal(dlPage.includes('PrintFlix'), true)
})

test('SO-T01 through SO-T08 acceptance criteria', async () => {
  const owner = makeClient()
  const emp = makeClient()
  const cust = makeClient()

  await loginShop(owner, 'campus@demo.local')
  await owner.api('renew', { plan: 'Magenta', extra: 0 })

  // SO-T03: 2 agents on Magenta shop work, 3rd blocked by cap
  const c1 = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  const p1 = await (await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c1.code }) })).json()
  assert.ok(p1.secret)
  const c2 = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  const p2 = await (await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c2.code }) })).json()
  assert.ok(p2.secret)
  const c3 = await owner.v1('/v1/shops/campus/devices/pairing-code', 'POST', {})
  const p3Res = await fetch(host + '/agent/pair', { method: 'POST', headers: { 'x-inkora': 'agent', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c3.code }) })
  assert.equal(p3Res.status, 409)
  await fetch(host + '/agent/poll', { method: 'POST', headers: { 'x-inkora': 'agent', 'Authorization': 'Bearer ' + p1.secret, 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: false }) })
  const devInfo = await owner.v1('/v1/shops/campus/devices')
  assert.equal(devInfo.agentCap, 2)
  assert.equal(devInfo.devices.length, 2)

  // Test page requires explicit consent
  await owner.v1('/v1/shops/campus/printers/0/test-page', 'POST', { consent: false }, 400)
  const tp = await owner.v1('/v1/shops/campus/printers/0/test-page', 'POST', { consent: true })
  assert.equal(tp.status, 'SimulatedPass')

  // SO-T01 & SO-T02: Employee invite, restricted permissions, report view delegation & immediate revocation
  const inv = await owner.v1('/v1/shops/campus/employees/invite', 'POST', { name: 'Riya Counter', email: 'riya@campus.test', reportsView: false })
  await emp.api('acceptInvite', { token: inv.inviteToken })
  // Employee cannot change pricing, invite staff, refund, or withdraw
  await emp.v1('/v1/shops/campus/rates', 'PUT', { bw: 300, color: 900, fee: 0, bwCost: 0, colorCost: 0, tiers: [] }, 403)
  await emp.v1('/v1/shops/campus/employees/invite', 'POST', { name: 'X', email: 'x@test.in' }, 403)
  await emp.v1('/v1/shops/campus/withdrawals/request', 'POST', { amountPaise: 50000, reason: 'No' }, 403)
  await emp.v1('/v1/shops/campus/reports', 'GET', null, 403)

  const team = await owner.v1('/v1/shops/campus/team')
  const empId = team.members[0].id
  await owner.v1(`/v1/shops/campus/employees/${empId}/permissions`, 'POST', { reportsView: true })
  const rep = await emp.v1('/v1/shops/campus/reports')
  assert.equal(rep.redactedIdentifiers, true)
  await owner.v1(`/v1/shops/campus/employees/${empId}/permissions`, 'POST', { reportsView: false })
  await emp.v1('/v1/shops/campus/reports', 'GET', null, 403)

  // SO-T04: Offline event deduplication & manual Cash/UPI marking
  const ev1 = await emp.v1('/v1/shops/campus/offline-events', 'POST', { eventId: 'spool-100', pages: 10, copies: 1, color: false })
  assert.equal(ev1.deduplicated, false)
  const evDup = await emp.v1('/v1/shops/campus/offline-events', 'POST', { eventId: 'spool-100', pages: 10, copies: 1, color: false })
  assert.equal(evDup.deduplicated, true)
  const paidEv = await emp.v1(`/v1/shops/campus/offline-sales/${ev1.event.id}/mark-paid`, 'POST', { paymentMethod: 'UPI', reason: 'Counter QR' })
  assert.equal(paidEv.status, 'Paid')
  await emp.v1(`/v1/shops/campus/offline-sales/${ev1.event.id}/mark-paid`, 'POST', { paymentMethod: 'Cash' }, 409)

  // SO-T05: Old order retains price after rate change
  const pdf = await PDFDocument.create()
  pdf.addPage()
  const f = await cust.api('upload', await pdf.save(), 200, 'campus')
  const oldOrd = await cust.api('reserve', { shop: 'campus', name: 'Asha', mobile: '9876501234', request: 'so05', groups: [{ copies: 1, mode: 'B&W', files: [f] }] })
  assert.equal(oldOrd.amount, 150)
  await cust.api('pay', { id: oldOrd.id })
  await owner.v1('/v1/shops/campus/rates', 'PUT', { bw: 400, color: 1200, fee: 0, bwCost: 50, colorCost: 200, tiers: [] })
  const shopOrders = await owner.v1('/v1/shops/campus/orders')
  assert.equal(shopOrders.orders.find(o => o.id === oldOrd.id).amountPaise, 150)
  // Employee cannot refund discretionary
  await emp.v1('/v1/shops/campus/refunds/request', 'POST', { orderId: oldOrd.id, reason: 'Emp try' }, 403)

  // Immediate employee revoke
  await owner.v1(`/v1/shops/campus/employees/${empId}/revoke`, 'POST', { reason: 'Shift ended' })
  await emp.v1('/v1/shops/campus/overview', 'GET', null, 403)

  // SO-T08: Withdrawal when provider off/failed never shows Paid
  const wdr = await owner.v1('/v1/shops/campus/withdrawals/request', 'POST', { amountPaise: 50000, reason: 'Test payout' })
  assert.equal(wdr.paid, false)
  assert.equal(wdr.status, 'PendingProviderApproval')
  const wdrFail = await owner.v1('/v1/shops/campus/withdrawals/request', 'POST', { amountPaise: 50000, simulateProviderFailure: true, reason: 'Fail test' })
  assert.equal(wdrFail.paid, false)
  assert.equal(wdrFail.status, 'Failed')

  // SO-T06 & SO-T07: Expired shop owner still reads reports, customer checkout blocked
  const expShop = makeClient()
  await loginShop(expShop, 'exp@example.test', { name: 'Exp Print', address: 'Vastrapur', pin: '380015' })
  await expShop.v1('/v1/subscriptions/trial', 'POST', { planId: 'yellow', cycle: 'monthly', mandateConsent: true, mandateReference: 'mand_exp_1' })
  const expId = (await expShop.api('state')).shop.id
  clock += 35 * 86400000 // Past 30-day trial + 3-day grace
  const ovExp = await expShop.v1(`/v1/shops/${expId}/overview`)
  assert.equal(ovExp.lifecycle.expired, true)
  const repExp = await expShop.v1(`/v1/shops/${expId}/reports`)
  assert.equal(repExp.redactedIdentifiers, true)
  const pubState = await cust.api('state')
  assert.equal(pubState.shops.find(s => s.id === expId).online, false)
})
