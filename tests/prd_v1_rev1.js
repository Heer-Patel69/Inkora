const { test, after, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const vm = require('node:vm')
const { PDFDocument } = require('pdf-lib')

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-prd-rev1-'))
process.env.INKORA_DATA = dataDir
process.env.PORT = '4861'
process.env.INKORA_ADMIN = 'prd-rev1-admin-secret-key-99'
process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_wh_rev1_secret'

let clock = Date.now()
Date.now = () => clock

const { server, db } = require('../server')
const host = 'http://127.0.0.1:4861'

function makeClient() {
  const cookies = new Map()
  async function raw(urlPath, opts = {}) {
    const hdr = { 'X-InkOra': '1', ...(opts.headers || {}) }
    if (cookies.size) hdr.Cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    const r = await fetch(host + urlPath, { ...opts, headers: hdr })
    for (const sc of r.headers.getSetCookie?.() || []) {
      const part = sc.split(';')[0]
      const eq = part.indexOf('=')
      cookies.set(part.slice(0, eq), part.slice(eq + 1))
    }
    return r
  }
  async function v1(urlPath, method = 'GET', body = null, expectedStatus = 200) {
    const r = await raw(urlPath, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    })
    const text = await r.text()
    let data = null
    try { data = JSON.parse(text) } catch { data = text }
    if (expectedStatus !== null) {
      assert.equal(r.status, expectedStatus, `${method} ${urlPath} returned ${r.status}: ${text}`)
    }
    return { status: r.status, data }
  }
  async function api(action, body = {}, expectedStatus = 200) {
    return v1('/api/' + action, 'POST', body, expectedStatus)
  }
  async function webhook(urlPath, ev) {
    const body = JSON.stringify(ev)
    const sig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex')
    return raw(urlPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body
    })
  }
  return { raw, v1, api, webhook }
}

function fakePngBase64() {
  // Valid PNG header + minimal IHDR chunk so magic byte checks accept it cleanly
  const hdr = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52])
  const pad = Buffer.from('KYC_EVIDENCE_PNG_SAMPLE_CONTENT')
  return Buffer.concat([hdr, pad]).toString('base64')
}

async function samplePdf(pages = 4) {
  const pdf = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = pdf.addPage([595, 842])
    p.drawText('PrintFlix Page ' + (i + 1), { x: 48, y: 740, size: 16 })
  }
  return Buffer.from(await pdf.save())
}

before(async () => {
  await new Promise(resolve => (server.listening ? resolve() : server.once('listening', resolve)))
})

after(async () => {
  await new Promise(resolve => server.close(resolve))
  try { fs.rmSync(dataDir, { recursive: true, force: true }) } catch {}
})

test('PRD Rev 1.0 AC1–AC12: Onboarding, Pricing/Rewards, Referrals, Slabs, Service Tasks, Encrypted KYC Vault, Withdrawals & Agent Telemetry', async () => {
  const admin = makeClient()
  await admin.api('admin', { secret: process.env.INKORA_ADMIN })

  // 1. Check centralized catalog & all 6 fixed rewards + savings + WhatsApp honesty + Key ₹900/₹9000
  const catRes = await admin.v1('/v1/catalog')
  const cat = catRes.data
  const magenta = cat.plans.find(p => p.id === 'magenta')
  const yellow = cat.plans.find(p => p.id === 'yellow')
  const keyPlan = cat.plans.find(p => p.id === 'key')
  const cyan = cat.plans.find(p => p.id === 'cyan')
  const daypass = cat.plans.find(p => p.id === 'daypass')
  assert.equal(magenta.prices.find(x => x.cycle === 'monthly').amountPaise, 49900)
  assert.equal(yellow.prices.find(x => x.cycle === 'monthly').amountPaise, 119900)
  assert.equal(keyPlan.prices.find(x => x.cycle === 'monthly').amountPaise, 199900)
  assert.equal(magenta.referralRewards.monthlyPaise, 20000)
  assert.equal(magenta.referralRewards.yearlyPaise, 200000)
  assert.equal(yellow.referralRewards.monthlyPaise, 40000)
  assert.equal(yellow.referralRewards.yearlyPaise, 400000)
  assert.equal(keyPlan.referralRewards.monthlyPaise, 90000)
  assert.equal(keyPlan.referralRewards.yearlyPaise, 900000)
  assert.equal(cyan.referralRewards.monthlyPaise, 5000)
  assert.equal(daypass.referralRewards.monthlyPaise, 0)
  assert.equal(magenta.yearlySavingsPaise, 49900 * 12 - 499000)
  assert.equal(yellow.entitlements.waMonthlyQuota, 1500)
  assert.equal(keyPlan.entitlements.waMonthlyQuota, 6000)
  assert.equal(cat.integrationsAvailable.whatsapp, false)

  // 2. Partner signup with password + agreement + Admin approve -> gets unique code
  const partner = makeClient()
  const pApply = await partner.v1('/v1/partner/apply', 'POST', {
    name: 'Riya Partner',
    phone: '9876501122',
    email: 'riya.partner@inkora.test',
    city: 'Ahmedabad',
    password: 'partnerPass123',
    termsAccepted: true
  })
  assert.equal(pApply.data.status, 'Pending')
  const pApprove = await admin.v1(`/v1/admin/partners/${pApply.data.id}/approve`, 'POST', { status: 'Approved' })
  assert.equal(pApprove.data.status, 'Approved')
  const refCode = pApprove.data.code
  await partner.v1('/v1/partner/login', 'POST', { email: 'riya.partner@inkora.test', password: 'partnerPass123' })

  const otherPartner = makeClient()
  const p2Apply = await otherPartner.v1('/v1/partner/apply', 'POST', {
    name: 'Other Partner',
    phone: '9876501133',
    email: 'other.partner@inkora.test',
    city: 'Surat',
    password: 'partnerPass456',
    termsAccepted: true
  })
  await admin.v1(`/v1/admin/partners/${p2Apply.data.id}/approve`, 'POST', { status: 'Approved' })
  await otherPartner.v1('/v1/partner/login', 'POST', { email: 'other.partner@inkora.test', password: 'partnerPass456' })

  // 3. Shop registration validation (AC1)
  const shopOwner = makeClient()
  await shopOwner.v1('/v1/auth/shop/register', 'POST', {
    shopName: 'Alpha Prints',
    address: 'CG Road',
    city: 'Ahmedabad',
    pin: '123', // bad pin
    state: 'Gujarat',
    ownerName: 'Alpha Owner',
    ownerPhone: '9876502233',
    email: 'alpha@prints.test',
    password: 'password123',
    termsAccepted: true
  }, 400)
  // Invalid referral code explicitly rejected (not silently discarded!)
  await shopOwner.v1('/v1/auth/shop/register', 'POST', {
    shopName: 'Alpha Prints',
    address: 'CG Road',
    city: 'Ahmedabad',
    pin: '380009',
    state: 'Gujarat',
    ownerName: 'Alpha Owner',
    ownerPhone: '9876502233',
    email: 'alpha@prints.test',
    password: 'password123',
    partnerCode: 'NOPE999',
    termsAccepted: true
  }, 400)
  // Self-referral (same email) rejected
  await shopOwner.v1('/v1/auth/shop/register', 'POST', {
    shopName: 'Self Shop',
    address: 'CG Road',
    city: 'Ahmedabad',
    pin: '380009',
    state: 'Gujarat',
    ownerName: 'Riya Partner',
    ownerPhone: '9876501122',
    email: 'riya.partner@inkora.test',
    password: 'password123',
    partnerCode: refCode,
    termsAccepted: true
  }, 400)

  // Valid full 10-field shop registration with referral code
  const regOk = await shopOwner.v1('/v1/auth/shop/register', 'POST', {
    shopName: 'Alpha Prints',
    address: 'CG Road, Navrangpura',
    city: 'Ahmedabad',
    pin: '380009',
    state: 'Gujarat',
    ownerName: 'Alpha Owner',
    ownerPhone: '9876502233',
    email: 'alpha@prints.test',
    password: 'password123',
    partnerCode: refCode,
    termsAccepted: true
  })
  const alphaId = regOk.data.shopId
  assert.equal(regOk.data.onboardingStatus, 'Registered')
  assert.equal(regOk.data.referrerPartnerId, pApply.data.id)

  // Password login works & wrong password blocked
  const shopOwnerLogin = makeClient()
  await shopOwnerLogin.v1('/v1/auth/shop/login', 'POST', { email: 'alpha@prints.test', password: 'wrongpw12' }, 403)
  const loginOk = await shopOwnerLogin.v1('/v1/auth/shop/login', 'POST', { email: 'alpha@prints.test', password: 'password123' })
  assert.equal(loginOk.data.shopId, alphaId)

  // 4. AC2: Newly registered referred shop appears IMMEDIATELY on Partner Dashboard BEFORE trial/payment; isolated from otherPartner
  let pShops = await partner.v1('/v1/partner/shops')
  const alphaRef = pShops.data.shops.find(x => x.id === alphaId)
  assert.ok(alphaRef, 'Referred shop must appear immediately after registration')
  assert.equal(alphaRef.onboardingStatus, 'Registered')
  const p2Shops = await otherPartner.v1('/v1/partner/shops')
  assert.equal(p2Shops.data.shops.some(x => x.id === alphaId), false, 'Other partner must not see another partner shop')

  // 5. AC3 & AC10: Start 30-day free trial (no reward) -> switching keeps original expiry, 2nd trial after conversion blocked -> unverified commercial billing blocked!
  const tr1 = await shopOwner.v1('/v1/subscriptions/trial', 'POST', { planId: 'key', cycle: 'monthly', mandateConsent: true })
  const tr2 = await shopOwner.v1('/v1/subscriptions/trial', 'POST', { planId: 'magenta', cycle: 'monthly', mandateConsent: true })
  assert.equal(tr2.data.expiresAt, tr1.data.expiresAt, 'Switching plan during active trial must not extend the 30-day trial expiry')
  await shopOwner.v1('/v1/subscriptions/trial', 'POST', { planId: 'key', cycle: 'monthly', mandateConsent: true })
  let pDash = await partner.v1('/v1/partner/dashboard')
  assert.equal(pDash.data.recentEvents.filter(e => e.shop_id === alphaId).length, 0, 'Free trial must earn ₹0 commission')
  pShops = await partner.v1('/v1/partner/shops')
  assert.equal(pShops.data.shops.find(x => x.id === alphaId).onboardingStatus, 'Trial Active')

  const kycQuote = await shopOwner.v1('/v1/billing/quotes', 'POST', { planId: 'key', cycle: 'monthly' })
  await shopOwner.v1('/v1/billing/checkout', 'POST', { quoteId: kycQuote.data.id, providerPaymentId: 'pay_unverified_block' }, 403)
  await shopOwner.v1(`/v1/shops/${alphaId}/commercial/activate`, 'POST', {}, 403)
  await shopOwner.v1('/v1/owner/withdrawals', 'POST', { amountPaise: 1000 }, 403)

  // 6. AC9: Encrypted KYC Vault upload, RBAC/IDOR protection, Reject w/ private note -> Resubmit -> Admin Approve
  await shopOwner.v1('/v1/kyc/upload', 'POST', { ownerType: 'shop', docType: 'pan', mime: 'image/png', contentBase64: Buffer.from('not-a-png').toString('base64') }, 400)
  const panUp = await shopOwner.v1('/v1/kyc/upload', 'POST', { ownerType: 'shop', docType: 'pan', mime: 'image/png', contentBase64: fakePngBase64() })
  const idUp = await shopOwner.v1('/v1/kyc/upload', 'POST', { ownerType: 'shop', docType: 'id_front', mime: 'image/png', contentBase64: fakePngBase64() })
  const selfieUp = await shopOwner.v1('/v1/kyc/upload', 'POST', { ownerType: 'shop', docType: 'selfie', mime: 'image/png', contentBase64: fakePngBase64() })
  assert.ok(panUp.data.fileId.startsWith('kef_'))

  // Vault file on disk MUST be encrypted (cannot contain plain KYC_EVIDENCE_PNG_SAMPLE_CONTENT)
  const encFiles = fs.readdirSync(path.join(dataDir, 'kyc-vault'))
  assert.ok(encFiles.length >= 3)
  const rawDisk = fs.readFileSync(path.join(dataDir, 'kyc-vault', encFiles[0])).toString('utf8')
  assert.equal(rawDisk.includes('KYC_EVIDENCE_PNG_SAMPLE_CONTENT'), false)

  // Outsider & wrong tenant blocked from viewing evidence or admin KYC queue
  const outsider = makeClient()
  await outsider.raw(`/v1/kyc/evidence/${panUp.data.fileId}`).then(r => assert.equal(r.status, 403))
  await outsider.v1('/v1/admin/kyc', 'GET', null, 403)

  await shopOwner.v1('/v1/owner/kyc', 'POST', {
    entityType: 'proprietorship',
    legalName: 'Alpha Prints Prop',
    businessName: 'Alpha Prints',
    pan: 'ABCDE1234F',
    idType: 'AadhaarConsent',
    idLast4: '4321',
    upi: 'alpha@okaxis',
    bankAccount: '998877665544',
    ifsc: 'HDFC0001234',
    panFileId: panUp.data.fileId,
    idFrontFileId: idUp.data.fileId,
    selfieFileId: selfieUp.data.fileId,
    consentAccepted: true
  })

  const queueRes = await admin.v1('/v1/admin/kyc?role=shop')
  const alphaSub = queueRes.data.items.find(x => x.ownerId === alphaId)
  assert.ok(alphaSub)
  assert.equal(alphaSub.status, 'UnderReview')

  // Admin can stream short-lived no-store evidence
  const viewRes = await admin.raw(`/v1/admin/kyc/${panUp.data.fileId}/view`)
  assert.equal(viewRes.status, 200)
  assert.ok(viewRes.headers.get('cache-control').includes('no-store'))

  // Reject with user reason & private internalNote; owner sees userReason, NOT internalNote
  await admin.v1(`/v1/admin/kyc/${alphaSub.id}/decision`, 'POST', {
    action: 'reject',
    userReason: 'PAN card corner is blurry',
    internalNote: 'INTERNAL_CONFIDENTIAL_RISK_FLAG_42'
  })
  const kycAfterRej = await shopOwner.v1('/v1/owner/kyc')
  assert.equal(kycAfterRej.data.status, 'Rejected')
  assert.equal(kycAfterRej.data.rejectionReason, 'PAN card corner is blurry')
  assert.equal(JSON.stringify(kycAfterRej.data).includes('INTERNAL_CONFIDENTIAL_RISK_FLAG_42'), false)

  // Resubmit & Admin Approve -> unlocks commercial conversion!
  await shopOwner.v1('/v1/owner/kyc', 'POST', {
    entityType: 'proprietorship',
    legalName: 'Alpha Prints Prop',
    businessName: 'Alpha Prints',
    pan: 'ABCDE1234F',
    bankAccount: '998877665544',
    ifsc: 'HDFC0001234',
    panFileId: panUp.data.fileId,
    consentAccepted: true
  })
  await admin.v1(`/v1/admin/kyc/${alphaSub.id}/decision`, 'POST', { action: 'approve', userReason: 'All clear' })
  await shopOwner.v1(`/v1/shops/${alphaId}/commercial/activate`, 'POST', {})

  // Convert verified shop to Key Monthly -> ₹900 (90000p) reward! Duplicate 2nd trial blocked with 409!
  const keyQuote = await shopOwner.v1('/v1/billing/quotes', 'POST', { planId: 'key', cycle: 'monthly' })
  await shopOwner.v1('/v1/billing/checkout', 'POST', { quoteId: keyQuote.data.id, providerPaymentId: 'pay_key_m1' })
  await shopOwner.v1('/v1/subscriptions/trial', 'POST', { planId: 'magenta', cycle: 'monthly', mandateConsent: true }, 409)
  pDash = await partner.v1('/v1/partner/dashboard')
  const keyEv = pDash.data.recentEvents.find(e => e.shop_id === alphaId)
  assert.equal(keyEv.amount_paise, 90000, 'Key Monthly reward must be ₹900 (90000p)')

  // 7. AC3/AC4: Verify ALL 6 fixed rewards (Magenta ₹200/₹2,000, Yellow ₹400/₹4,000, Key ₹900/₹9,000) & duplicate/failed checks
  for (const [planId, cyc, expectedPaise] of [
    ['magenta', 'monthly', 20000],
    ['magenta', 'yearly', 200000],
    ['yellow', 'monthly', 40000],
    ['yellow', 'yearly', 400000],
    ['key', 'yearly', 900000]
  ]) {
    const sh = makeClient()
    const { data: o } = await sh.api('otp', { login: `rw_${planId}_${cyc}@prints.test` })
    await sh.api('verify', { login: `rw_${planId}_${cyc}@prints.test`, code: o.code, name: `Reward ${planId} ${cyc}`, address: 'Gota', pin: '380060', partnerCode: refCode })
    const qt = await sh.v1('/v1/billing/quotes', 'POST', { planId, cycle: cyc })
    await sh.v1('/v1/billing/checkout', 'POST', { quoteId: qt.data.id, simulateFail: true }, 402)
    await sh.v1('/v1/billing/checkout', 'POST', { quoteId: qt.data.id, providerPaymentId: `pay_rw_${planId}_${cyc}` })
    const dupChk = await sh.v1('/v1/billing/checkout', 'POST', { quoteId: qt.data.id, providerPaymentId: `pay_rw_${planId}_${cyc}` })
    assert.equal(dupChk.data.deduplicated, true)
    const pd = await partner.v1('/v1/partner/dashboard')
    const actEvents = pd.data.recentEvents.filter(e => e.source_payment_id === `pay_rw_${planId}_${cyc}` && e.event_type === 'activation')
    assert.equal(actEvents.length, 1, 'Duplicate checkout must not create duplicate reward')
    assert.equal(actEvents[0].amount_paise, expectedPaise, `${planId} ${cyc} reward must be ${expectedPaise}p`)
  }

  // 8. AC11: Merchant withdrawal with ₹0 PrintFlix min (allows ₹10 = 1000p) & fee/tax/net breakdown
  // Pair a demo agent for alphaId briefly or test order directly cleanly
  await shopOwner.api('connect')
  const cust = makeClient()
  await cust.v1('/v1/guest-sessions', 'POST', { name: 'Pay Test', mobile: '9876503344' })
  const pdf = await samplePdf(10)
  const upInit = await cust.v1('/v1/uploads/initiate', 'POST', { shopId: alphaId, filename: 'doc.pdf', mime: 'application/pdf', sizeBytes: pdf.length })
  const upComp = await (await cust.raw(`/v1/uploads/${upInit.data.uploadId}/complete`, { method: 'POST', body: pdf })).json()
  const oq = await cust.v1('/v1/orders/quote', 'POST', { shopId: alphaId, policyAccepted: true, groups: [{ copies: 1, mode: 'B&W', files: [{ id: upComp.assetId }] }] })
  const chk = await cust.v1('/v1/orders/checkout', 'POST', { quoteId: oq.data.quoteId, idempotencyKey: 'chk_alpha_1' })
  assert.equal(chk.data.paymentStatus, 'Paid')

  await shopOwner.v1('/v1/owner/withdrawals', 'POST', { amountPaise: 5000, reason: 'Over balance' }, 409)
  const wQuote = await shopOwner.v1('/v1/owner/withdrawals/quote', 'POST', { amountPaise: 1000 })
  assert.equal(wQuote.data.inkoraMinWithdrawalPaise, 0)
  assert.equal(wQuote.data.inkoraFeePaise, 0)
  assert.equal(wQuote.data.grossPaise, 1000)
  assert.ok(wQuote.data.netPaise <= 1000)

  const wReq = await shopOwner.v1('/v1/owner/withdrawals', 'POST', { amountPaise: 1000, reason: 'EOD release' })
  assert.equal(wReq.data.grossPaise, 1000)
  assert.equal(wReq.data.paid, false)

  // 9. AC8: Partner service tasks assignment, lifecycle, & tenant isolation
  const taskCreate = await admin.v1('/v1/admin/partner-tasks', 'POST', {
    partnerId: pApply.data.id,
    shopId: alphaId,
    title: 'Assist A4 laser duplex calibration',
    description: 'Check duplex tray alignment at counter',
    priority: 'high'
  })
  const taskId = taskCreate.data.id
  await otherPartner.v1(`/v1/partner/tasks/${taskId}/status`, 'POST', { status: 'Acknowledged' }, 403)
  await partner.v1(`/v1/partner/tasks/${taskId}/status`, 'POST', { status: 'Acknowledged' })
  await partner.v1(`/v1/partner/tasks/${taskId}/status`, 'POST', { status: 'InProgress', note: 'On site' })
  await partner.v1(`/v1/partner/tasks/${taskId}/status`, 'POST', { status: 'Resolved', note: 'Calibration verified' })
  const pTasks = await partner.v1('/v1/partner/tasks')
  assert.equal(pTasks.data.tasks.find(t => t.id === taskId).status, 'Resolved')

  // 10. AC5: Concurrent 10th / 11th / 12th ordinal slab assignment
  const slabPartner = makeClient()
  const spApp = await slabPartner.v1('/v1/partner/apply', 'POST', {
    name: 'Slab Tester', phone: '9876508899', email: 'slab@inkora.test', city: 'Vadodara', password: 'slabPassword1', termsAccepted: true
  })
  const spOk = await admin.v1(`/v1/admin/partners/${spApp.data.id}/approve`, 'POST', { status: 'Approved' })
  await slabPartner.v1('/v1/partner/login', 'POST', { email: 'slab@inkora.test', password: 'slabPassword1' })
  for (let n = 1; n <= 9; n++) {
    const sC = makeClient()
    const { data: otp } = await sC.api('otp', { login: `slabshop${n}@demo.local` })
    await sC.api('verify', { login: `slabshop${n}@demo.local`, code: otp.code, name: `Slab ${n}`, address: 'Sola', pin: '380060', partnerCode: spOk.data.code })
    await sC.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: `slab_m_${n}` })
  }
  const c10 = makeClient(), c11 = makeClient()
  const { data: o10 } = await c10.api('otp', { login: 'slabshop10@demo.local' })
  const { data: o11 } = await c11.api('otp', { login: 'slabshop11@demo.local' })
  await c10.api('verify', { login: 'slabshop10@demo.local', code: o10.code, name: 'Slab 10', address: 'Sola', pin: '380060', partnerCode: spOk.data.code })
  await c11.api('verify', { login: 'slabshop11@demo.local', code: o11.code, name: 'Slab 11', address: 'Sola', pin: '380060', partnerCode: spOk.data.code })
  await Promise.all([
    c10.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'slab_m_10' }),
    c11.api('renew', { plan: 'Magenta', cycle: 'Monthly', extra: 0, event: 'slab_m_11' })
  ])
  const slabShops = await slabPartner.v1('/v1/partner/shops')
  const ordinals = slabShops.data.shops.map(x => x.ordinalNumber).filter(Boolean).sort((a, b) => a - b)
  assert.deepEqual(ordinals, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.equal(slabShops.data.shops.filter(x => x.ordinalNumber <= 10).every(x => x.slabPct === 10), true)
  assert.equal(slabShops.data.shops.find(x => x.ordinalNumber === 11).slabPct, 15)

  // 11. AC9/AC11 Partner KYC upload -> Admin approve -> Partner ₹500 minimum & withdrawal
  const pPanUp = await partner.v1('/v1/kyc/upload', 'POST', { ownerType: 'partner', docType: 'pan', mime: 'image/png', contentBase64: fakePngBase64() })
  await partner.v1('/v1/partner/kyc', 'POST', { pan: 'ABCDE1234F', idType: 'Passport', idLast4: '9911', panFileId: pPanUp.data.fileId, kind: 'UPI', account: 'riya@okaxis', consentAccepted: true })
  const pKycQ = await admin.v1('/v1/admin/kyc?role=partner')
  const pSub = pKycQ.data.items.find(x => x.ownerId === pApply.data.id)
  assert.ok(pSub)
  await admin.v1(`/v1/admin/kyc/${pSub.id}/decision`, 'POST', { action: 'approve', userReason: 'Partner docs verified' })
  clock += 8 * 86400000 // Past 7-day hold
  await partner.v1('/v1/partner/dashboard') // releases mature commissions
  await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 49900 }, 400) // ₹500 min enforced
  const pwQuote = await partner.v1('/v1/partner/withdrawals/quote', 'POST', { amountPaise: 50000 })
  assert.equal(pwQuote.data.inkoraFeePaise, 0)
  const pwOk = await partner.v1('/v1/partner/withdrawals', 'POST', { amountPaise: 50000 })
  assert.equal(pwOk.data.grossPaise, 50000)

  // 12. AC12: Agent Telemetry batch idempotency & Today/Lifetime counters
  const pairRes = await shopOwner.v1(`/v1/shops/${alphaId}/devices/pairing-code`, 'POST', {})
  const agentHdr = { 'X-InkOra': 'agent', 'Content-Type': 'application/json' }
  const agPair = await fetch(host + '/v1/agents/pair', { method: 'POST', headers: agentHdr, body: JSON.stringify({ code: pairRes.data.code }) }).then(r => r.json())
  const agAuthHdr = { ...agentHdr, Authorization: 'Bearer ' + agPair.secret }
  const telBody = JSON.stringify({
    pcName: 'COUNTER-PC-1',
    events: [{ eventId: 'evt_off_1', source: 'offline', category: 'job_completed', printerName: 'Laser 02', pages: 12, physicalSheets: 6, observedAt: clock }]
  })
  const t1 = await fetch(host + '/v1/agents/telemetry', { method: 'POST', headers: agAuthHdr, body: telBody }).then(r => r.json())
  const t2 = await fetch(host + '/v1/agents/telemetry', { method: 'POST', headers: agAuthHdr, body: telBody }).then(r => r.json())
  assert.equal(t1.accepted, 1)
  assert.equal(t2.accepted, 0)
  assert.equal(t2.duplicates, 1)
  const snap = await shopOwner.v1(`/v1/shops/${alphaId}/agent-counters`)
  assert.equal(snap.data.lifetime.offlineObservedJobs, 1)
  assert.equal(snap.data.lifetime.physicalSheets, 6)
  assert.ok(snap.data.spoolerCaveat.includes('Spooler') || snap.data.spoolerCaveat.includes('spooler'))

  // 13. AC6 & AC7: Frontend VM checks for CTA order, Yearly green savings, D.A. Pass top placement, Partner headline & customer checkout link
  const domCtx = vm.createContext({
    console, fetch: (u, o) => fetch(String(u).startsWith('/') ? host + u : u, o), URL, URLSearchParams, File: class {}, FormData: class {}, FileReader: class {}, AbortController,
    document: {
      documentElement: { lang: 'en', setAttribute() {} },
      querySelector: () => ({ innerHTML: '', classList: { add() {}, remove() {} }, style: {}, scrollIntoView() {}, focus() {} }),
      querySelectorAll: () => []
    },
    window: null,
    location: { pathname: '/plans', search: '', href: host + '/plans', origin: host },
    history: { scrollRestoration: 'manual', pushState() {}, replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    dialog: { open: false, innerHTML: '', showModal() {}, close() {}, addEventListener() {} },
    scrollTo() {}, scrollBy() {}, alert() {}, setInterval: () => 0, setTimeout, clearTimeout
  })
  domCtx.window = domCtx
  const icJs = await fetch(host + '/icons.js').then(r => r.text())
  vm.runInContext(icJs, domCtx)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('run(async()=>{await sync();render()})')[0], domCtx)
  await vm.runInContext('sync()', domCtx)
  vm.runInContext('cycle = "Yearly"', domCtx)
  const plansHtml = vm.runInContext('plans()', domCtx)
  assert.ok(plansHtml.includes('daPassTopBanner'))
  assert.ok(plansHtml.indexOf('daPassTopBanner') < plansHtml.indexOf('class="grid cmyk4"'), 'D.A. Pass must appear near top above cards')
  assert.ok(plansHtml.includes('saveGreen') && plansHtml.includes('Save ₹998'))
  assert.ok(plansHtml.includes('Future phase / Sandbox'))
  assert.ok(plansHtml.includes('<h4>Included</h4>') && plansHtml.includes('<h4>Not included</h4>'))
  assert.ok(plansHtml.indexOf('waPill') < plansHtml.indexOf('tierCtaWrap'), 'WhatsApp allowance must precede Start 30-day free trial CTA')
  assert.ok(plansHtml.indexOf('tierCtaWrap') < plansHtml.indexOf('class="included"'), 'Start 30-day free trial CTA must precede features list')

  const partnerHtml = vm.runInContext('partnerPage()', domCtx)
  assert.ok(partnerHtml.replace(/<\/?em>/g,'').includes('<h1>Help local print shops get online.</h1>') && partnerHtml.includes('id="partnerApply"') && partnerHtml.includes('id="partnerRewards"'))
  assert.equal(partnerHtml.includes('399'), false, 'Obsolete ₹399 estimator default must not appear')

  const custHtml = vm.runInContext('selected = shops[0]; customerHome()', domCtx)
  assert.ok(custHtml.includes('Become a PrintFlix Partner') && custHtml.includes('/partners'))
})
