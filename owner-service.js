const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { recordAudit, emitEvent, withTx } = require('./migrations')
const planService = require('./plan-service')

const { computeGroupManifest, formatBundleRef } = require('./print-layout')
const DAY_MS = 86400000
const shopNotificationListeners = new Map()
const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex')

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return (c ^ 0xffffffff) >>> 0
}

function buildStoreZip(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name.replaceAll('\\', '/'), 'utf8')
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0, 6)
    lh.writeUInt16LE(0, 8)
    lh.writeUInt16LE(0, 10)
    lh.writeUInt16LE(0, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(data.length, 18)
    lh.writeUInt32LE(data.length, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)
    localParts.push(lh, nameBuf, data)

    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0, 8)
    ch.writeUInt16LE(0, 10)
    ch.writeUInt16LE(0, 12)
    ch.writeUInt16LE(0, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(data.length, 20)
    ch.writeUInt32LE(data.length, 24)
    ch.writeUInt16LE(nameBuf.length, 28)
    ch.writeUInt16LE(0, 30)
    ch.writeUInt16LE(0, 32)
    ch.writeUInt16LE(0, 34)
    ch.writeUInt16LE(0, 36)
    ch.writeUInt32LE(0, 38)
    ch.writeUInt32LE(offset, 42)
    centralParts.push(ch, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, cd, eocd])
}

let cachedAgentZip = null
function getPortableAgentZip(rootDir = __dirname) {
  if (cachedAgentZip) return cachedAgentZip
  const agentDir = path.join(rootDir, 'agent')
  const files = []
  for (const name of ['InkOraAgent.exe', 'pdfium.dll']) {
    const p = path.join(agentDir, name)
    if (fs.existsSync(p)) files.push({ name, data: fs.readFileSync(p) })
  }
  const licRoot = path.join(agentDir, 'licenses')
  if (fs.existsSync(licRoot)) {
    const walk = dir => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name)
        if (ent.isDirectory()) walk(full)
        else files.push({ name: path.relative(agentDir, full), data: fs.readFileSync(full) })
      }
    }
    walk(licRoot)
  }
  const readme = Buffer.from(
    'PrintFlix Windows Agent (Portable Tray Pilot)\r\n' +
    '1. Extract this folder and run InkOraAgent.exe.\r\n' +
    '2. Keep the local PrintFlix server running at http://localhost:4178.\r\n' +
    '3. Right-click the PrintFlix tray icon -> Pair shop -> enter your 5-minute code from Shop owner -> Device setup.\r\n'
  )
  files.push({ name: 'README-AGENT.txt', data: readme })
  cachedAgentZip = buildStoreZip(files)
  return cachedAgentZip
}

function maskPhone(phone) {
  const s = String(phone || '')
  return s ? '••••••' + s.slice(-4) : ''
}

function resolveShopActor(db, state, user) {
  if (!user?.shop) return null
  const shop = (state.shops || []).find(s => s.id === user.shop)
  if (!shop) return null
  if (user.employeeId) {
    const m = db.prepare("SELECT * FROM shop_memberships WHERE id=? AND shop_id=? AND status='active' AND revoked_at IS NULL").get(user.employeeId, shop.id)
    if (!m) return null
    return { shop, role: 'employee', memberId: m.id, actor: m.email, name: m.name, reportsView: !!m.reports_view }
  }
  return { shop, role: 'owner', memberId: null, actor: shop.owner, name: shop.name, reportsView: true }
}

function requireShopActor(db, state, user, targetShopId = null) {
  const ctx = resolveShopActor(db, state, user)
  check(ctx, 'Sign in as a shop owner or active employee.', 403)
  if (targetShopId) check(ctx.shop.id === targetShopId, 'Cross-shop access denied.', 403)
  return ctx
}

function requireOwner(ctx) {
  check(ctx && ctx.role === 'owner', 'Owner permission required.', 403)
  return ctx
}

function shopLifecycle(shop, nowFn = Date.now) {
  const t = nowFn()
  if (!shop.until) return { status: 'Unactivated', inGrace: false, expired: false, graceEndsAt: 0, serviceAllowed: false }
  const graceEndsAt = shop.until + 3 * DAY_MS
  if (shop.until > t) return { status: shop.plan === 'Trial' ? 'Trial' : 'Active', inGrace: false, expired: false, graceEndsAt, serviceAllowed: !shop.banned }
  if (t <= graceEndsAt) return { status: 'Grace', inGrace: true, expired: false, graceEndsAt, graceRemainingMs: graceEndsAt - t, serviceAllowed: false }
  return { status: 'Expired', inGrace: false, expired: true, graceEndsAt, serviceAllowed: false }
}

function recordRateVersion(db, shop, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const cur = db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM shop_rate_versions WHERE shop_id=?').get(shop.id).v + 1
  const snapshot = {
    bw: shop.bw,
    color: shop.color,
    fee: shop.fee || 0,
    bwCost: shop.bwCost || 0,
    colorCost: shop.colorCost || 0,
    duplex: shop.duplex || null,
    tiers: shop.tiers || []
  }
  db.prepare('INSERT INTO shop_rate_versions(id,shop_id,version,rates_json,actor,created_at) VALUES(?,?,?,?,?,?)')
    .run('rate_' + crypto.randomBytes(8).toString('hex'), shop.id, cur, JSON.stringify(snapshot), actorCtx.actor, t)
  shop.rateVersion = cur
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.rates_update',
    targetType: 'shop', targetId: shop.id, reason: 'Owner updated rate schedule v' + cur,
    before: null, after: { version: cur, ...snapshot }, createdAt: t
  })
  return { version: cur, rates: snapshot }
}

function getShopOverview(db, state, shop, query, nowFn = Date.now) {
  const t = nowFn()
  const from = query?.get('from') ? Number(query.get('from')) : t - 30 * DAY_MS
  const to = query?.get('to') ? Number(query.get('to')) : t + 60000
  const orders = (state.orders || []).filter(o => o.shop === shop.id && o.created >= from && o.created <= to)
  const paid = orders.filter(o => o.paid)
  const refunded = paid.filter(o => o.status === 'Refunded')
  const netOnline = paid.filter(o => o.status !== 'Refunded')

  let logicalPages = 0, sheets = 0, bwPages = 0, colorPages = 0, estCostPaise = 0
  for (const o of netOnline) {
    for (const g of o.groups || []) {
      logicalPages += g.pages || 0
      sheets += g.duplex ? Math.ceil((g.pages || 0) / 2) : (g.pages || 0)
      colorPages += g.colour || 0
      bwPages += Math.max(0, (g.pages || 0) - (g.colour || 0))
      estCostPaise += g.cost || 0
    }
  }

  const offlineRows = db.prepare('SELECT * FROM offline_events WHERE shop_id=? AND observed_at>=? AND observed_at<=? ORDER BY observed_at DESC').all(shop.id, from, to)
  const legacyOffline = (shop.offline || []).filter(w => w.time >= from && w.time <= to)
  const offlinePaidCash = offlineRows.filter(r => r.status === 'Paid' && r.payment_method === 'Cash').reduce((a, r) => a + (r.paid_paise || 0), 0)
  const offlinePaidUpi = offlineRows.filter(r => r.status === 'Paid' && r.payment_method === 'UPI').reduce((a, r) => a + (r.paid_paise || 0), 0)
  const offlineLegacyEst = legacyOffline.reduce((a, w) => a + (w.amount || 0), 0)

  const grossOnlinePaise = paid.reduce((a, o) => a + o.amount, 0)
  const refundsPaise = refunded.reduce((a, o) => a + o.amount, 0)
  const netOnlinePaise = grossOnlinePaise - refundsPaise
  const estGatewayFeePaise = Math.round(netOnlinePaise * 0.02)
  const telEventsWindow = db.prepare('SELECT * FROM agent_telemetry_events WHERE shop_id=? AND observed_at>=? AND observed_at<=?').all(shop.id, from, to)
  const paperStats = aggregateCanonicalPaper(netOnline, offlineRows, legacyOffline, telEventsWindow)

  return {
    shopId: shop.id,
    lifecycle: shopLifecycle(shop, nowFn),
    entitlements: planService.getShopEntitlements(db, state, shop.id, nowFn),
    settings: getShopSettings(db, shop),
    paper: paperStats,
    online: {
      orders: paid.length,
      logicalPages,
      sheets: paperStats.online.confirmedSheets + paperStats.online.estimatedSheets,
      bwPages,
      colorPages,
      grossReceiptsPaise: grossOnlinePaise,
      refundsPaise,
      estimatedGatewayFeePaise: estGatewayFeePaise,
      netSettlementBeforePayoutPaise: netOnlinePaise,
      estimatedCostPaise: estCostPaise,
      estimatedProfitPaise: netOnlinePaise - estCostPaise
    },
    offline: {
      detectedEvents: offlineRows.length + legacyOffline.length,
      confirmedSheets: paperStats.offline.confirmedSheets,
      estimatedSheets: paperStats.offline.estimatedSheets,
      unknownJobs: paperStats.offline.unknownJobs,
      paidCashPaise: offlinePaidCash,
      paidUpiPaise: offlinePaidUpi,
      estimatedUnconfirmedPaise: offlineLegacyEst,
      note: 'Detected offline printing is not treated as paid until manually confirmed; offline UPI is manually reported, not gateway verified.'
    },
    kyc: getMerchantKyc(db, shop),
    estimatesLabeled: true
  }
}

const KYC_STATES = ['NotStarted', 'Submitted', 'UnderReview', 'NeedsAction', 'Verified', 'Rejected', 'Suspended']

function maskPan(pan) {
  const clean = String(pan || '').trim().toUpperCase()
  if (!clean) return ''
  return clean.slice(0, 2) + '******' + clean.slice(-2)
}

function maskBankAccount(acc) {
  const clean = String(acc || '').trim()
  if (!clean) return ''
  if (clean.includes('@')) return clean[0] + '***' + clean.slice(clean.indexOf('@'))
  return '••••' + clean.slice(-4)
}

const KYC_MIME_SIGS = {
  'image/png': buf => buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
  'image/jpeg': buf => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  'application/pdf': buf => buf.length >= 4 && buf.slice(0, 4).toString('ascii') === '%PDF'
}

function deriveVaultKey(secret) {
  return crypto.createHash('sha256').update(String(secret || 'inkora-dev-kyc-vault-key')).digest()
}

function storeKycEvidenceFile(db, dataDir, vaultSecret, payload, nowFn = Date.now) {
  const t = nowFn()
  const ownerType = payload?.ownerType === 'partner' ? 'partner' : 'shop'
  const ownerId = String(payload?.ownerId || '').trim()
  const docType = ['pan', 'id_front', 'id_back', 'selfie'].includes(payload?.docType) ? payload.docType : ''
  const mime = String(payload?.mime || '').toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(payload?.mime || '').toLowerCase()
  check(ownerId.length >= 2, 'Owner identifier is required for KYC evidence upload.')
  check(docType, 'docType must be pan, id_front, id_back, or selfie.')
  check(Object.hasOwn(KYC_MIME_SIGS, mime), 'Only PNG, JPG, and PDF KYC files are accepted.')
  const raw = Buffer.isBuffer(payload?.buffer) ? payload.buffer : Buffer.from(String(payload?.base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64')
  check(raw.length > 0 && raw.length <= 5 * 1024 * 1024, 'KYC file must be between 1 byte and 5 MB.')
  check(KYC_MIME_SIGS[mime](raw), 'File bytes do not match declared PNG/JPG/PDF type.')

  const fileId = 'kef_' + crypto.randomBytes(10).toString('hex')
  const sha = crypto.createHash('sha256').update(raw).digest('hex')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveVaultKey(vaultSecret), iv)
  const enc = Buffer.concat([cipher.update(raw), cipher.final()])
  const tag = cipher.getAuthTag()
  const vaultDir = path.join(dataDir, 'kyc-vault')
  fs.mkdirSync(vaultDir, { recursive: true })
  const vaultKey = `${fileId}.enc`
  fs.writeFileSync(path.join(vaultDir, vaultKey), Buffer.concat([iv, tag, enc]))

  db.prepare(`
    INSERT INTO kyc_evidence_files(id,owner_type,owner_id,doc_type,mime,size_bytes,sha256,vault_key,masked_summary,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
  `).run(fileId, ownerType, ownerId, docType, mime, raw.length, sha, vaultKey, `${docType} (${mime}, ${Math.ceil(raw.length / 1024)} KB)`, t)

  return { fileId, ownerType, ownerId, docType, mime, sizeBytes: raw.length, sha256: sha }
}

function readKycEvidenceDecrypted(db, dataDir, vaultSecret, fileId) {
  const row = db.prepare('SELECT * FROM kyc_evidence_files WHERE id=?').get(String(fileId || ''))
  if (!row) return null
  const fp = path.join(dataDir, 'kyc-vault', path.basename(row.vault_key))
  check(fs.existsSync(fp), 'Encrypted KYC evidence file not found on disk.', 404)
  const packed = fs.readFileSync(fp)
  const iv = packed.subarray(0, 12)
  const tag = packed.subarray(12, 28)
  const enc = packed.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveVaultKey(vaultSecret), iv)
  decipher.setAuthTag(tag)
  const plain = Buffer.concat([decipher.update(enc), decipher.final()])
  check(crypto.createHash('sha256').update(plain).digest('hex') === row.sha256, 'KYC evidence integrity mismatch.', 500)
  return { id: row.id, ownerType: row.owner_type, ownerId: row.owner_id, docType: row.doc_type, mime: row.mime, sizeBytes: row.size_bytes, buffer: plain }
}

function getMerchantKyc(db, shop) {
  const row = db.prepare('SELECT * FROM merchant_kyc_profiles WHERE shop_id=?').get(shop.id)
  const sub = db.prepare("SELECT * FROM kyc_submissions WHERE owner_type='shop' AND owner_id=?").get(shop.id)
  const acc = db.prepare('SELECT email_verified, mobile_verified FROM shop_accounts WHERE shop_id=?').get(shop.id)
  if (!row && !sub) {
    return {
      shopId: shop.id,
      entityType: 'proprietorship',
      legalName: shop.name,
      businessName: shop.name,
      maskedPan: '',
      maskedBankAccount: '',
      ifsc: '',
      upiMasked: '',
      idType: 'AadhaarConsent',
      idLast4: '',
      panFileId: '',
      idFrontFileId: '',
      idBackFileId: '',
      selfieFileId: '',
      mobileVerified: !!acc?.mobile_verified,
      emailVerified: acc ? !!acc.email_verified : true,
      rejectionReason: '',
      providerAccountId: null,
      status: 'NotStarted',
      providerKycStatus: 'not_started',
      routeProductActive: false,
      settlementReady: false,
      onlinePaymentsReady: false,
      requiredActions: ['submit_business_details', 'submit_bank_account', 'provider_verification'],
      lastCheckedAt: null,
      revision: 1
    }
  }
  const reqActs = (() => { try { return JSON.parse(row?.required_actions_json || '[]') } catch { return [] } })()
  const status = row?.status || sub?.status || 'NotStarted'
  const routeProductActive = !!(row?.online_payments_ready) || (status === 'Verified' && !reqActs.includes('activate_route_product'))
  return {
    shopId: shop.id,
    submissionId: sub?.id || null,
    entityType: row?.entity_type || 'proprietorship',
    legalName: row?.legal_name || sub?.legal_name || shop.name,
    businessName: row?.contact_name || sub?.business_name || shop.name,
    maskedPan: row?.pan_masked || sub?.pan_masked || '',
    maskedBankAccount: row?.bank_masked || sub?.bank_masked || '',
    ifsc: row?.ifsc_masked || sub?.ifsc || '',
    upiMasked: sub?.upi_masked || '',
    idType: sub?.id_type || 'AadhaarConsent',
    idLast4: sub?.id_last4 || '',
    panFileId: sub?.pan_file_id || '',
    idFrontFileId: sub?.id_front_file_id || '',
    idBackFileId: sub?.id_back_file_id || '',
    selfieFileId: sub?.selfie_file_id || '',
    mobileVerified: !!(sub?.mobile_verified || acc?.mobile_verified),
    emailVerified: acc ? !!acc.email_verified : !!(sub ? sub.email_verified : true),
    rejectionReason: sub?.rejection_reason || '',
    providerAccountId: row?.provider_account_id || null,
    status,
    providerKycStatus: String(sub?.provider_status || status || 'not_started').toLowerCase(),
    routeProductActive,
    settlementReady: !!(row?.settlement_ready),
    onlinePaymentsReady: !!(row?.online_payments_ready),
    requiredActions: reqActs,
    lastCheckedAt: row?.last_checked_at || null,
    revision: Number(row?.revision || sub?.revision || 1),
    updatedAt: row?.updated_at || sub?.updated_at
  }
}

async function submitMerchantKyc(db, state, shop, payload, actorCtx, integrations, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const entityType = ['individual', 'proprietorship', 'partnership', 'company', 'llp'].includes(String(payload?.entityType || '').toLowerCase())
    ? String(payload.entityType).toLowerCase()
    : 'proprietorship'
  const legalName = String(payload?.legalName || shop.name).trim().slice(0, 120)
  const businessName = String(payload?.businessName || shop.name).trim().slice(0, 120)
  check(legalName.length >= 2 && businessName.length >= 2, 'Legal name and business name are required.')
  check(payload?.consentAccepted !== false, 'Explicit KYC onboarding consent is required.')

  const pan = String(payload?.pan || '').trim().toUpperCase()
  const bankAcc = String(payload?.bankAccount || payload?.account || '').trim()
  const ifsc = String(payload?.ifsc || '').trim().toUpperCase()
  const upiRaw = String(payload?.upi || '').trim()
  const idType = ['AadhaarConsent', 'Passport', 'DrivingLicense', 'VoterID'].includes(payload?.idType) ? payload.idType : 'AadhaarConsent'
  const idLast4 = String(payload?.idLast4 || '').replace(/\D/g, '').slice(-4)
  if (pan) check(/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan), 'Enter a valid 10-character PAN number.')
  if (bankAcc) check(bankAcc.length >= 6 && bankAcc.length <= 24, 'Enter a valid bank account number.')
  if (ifsc) check(/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc), 'Enter a valid 11-character IFSC code.')
  if (upiRaw) check(upiRaw.includes('@'), 'Enter a valid UPI ID (example@bank).')
  if (payload?.idLast4) check(/^\d{4}$/.test(idLast4), 'Enter only the last 4 digits of your ID number.')

  const panFileId = String(payload?.panFileId || '').trim()
  const idFrontFileId = String(payload?.idFrontFileId || '').trim()
  const idBackFileId = String(payload?.idBackFileId || '').trim()
  const selfieFileId = String(payload?.selfieFileId || '').trim()
  const hasFiles = !!(panFileId || idFrontFileId || selfieFileId)

  const existing = db.prepare('SELECT * FROM merchant_kyc_profiles WHERE shop_id=?').get(shop.id)
  const existingSub = db.prepare("SELECT * FROM kyc_submissions WHERE owner_type='shop' AND owner_id=?").get(shop.id)
  const acc = db.prepare('SELECT email_verified, mobile_verified FROM shop_accounts WHERE shop_id=?').get(shop.id)
  const newMaskedPan = pan ? maskPan(pan) : (existing?.pan_masked || '')
  const newMaskedAcc = bankAcc ? maskBankAccount(bankAcc) : (existing?.bank_masked || '')
  const newIfsc = ifsc || existing?.ifsc_masked || ''
  const newMaskedUpi = upiRaw ? maskBankAccount(upiRaw) : (existingSub?.upi_masked || '')
  const bankChanged = !!(existing && ((bankAcc && newMaskedAcc !== existing.bank_masked) || (ifsc && newIfsc !== existing.ifsc_masked)))

  const requiredActions = []
  if (!newMaskedPan) requiredActions.push('provide_pan')
  if ((!newMaskedAcc || !newIfsc) && !newMaskedUpi) requiredActions.push('provide_bank_ifsc')

  let providerAccountId = existing?.provider_account_id || ''
  let nextStatus = requiredActions.length > 0 ? 'NeedsAction' : (hasFiles ? 'UnderReview' : 'Submitted')
  if (integrations?.switches?.kyc && requiredActions.length === 0) {
    if (!providerAccountId && typeof integrations?.onboard === 'function') {
      const acc = await integrations.onboard({ email: shop.owner, legal_business_name: legalName, business_type: entityType })
      providerAccountId = acc?.id || ('acc_' + hash(shop.id + ':route').slice(0, 14))
    } else if (!providerAccountId) {
      providerAccountId = 'acc_' + hash(shop.id + ':route').slice(0, 14)
    }
    nextStatus = 'UnderReview'
  } else if (!integrations?.switches?.kyc && requiredActions.length === 0) {
    requiredActions.push('provider_activation_pending')
  }

  const nextRevision = (existing?.revision || 0) + 1
  const subId = existingSub?.id || ('kycs_' + crypto.randomBytes(8).toString('hex'))
  return withTx(db, () => {
    db.prepare(`
      INSERT INTO kyc_submissions(
        id,owner_type,owner_id,status,id_type,id_last4,pan_masked,bank_masked,ifsc,upi_masked,
        legal_name,business_name,pan_file_id,id_front_file_id,id_back_file_id,selfie_file_id,
        consent_accepted,mobile_verified,email_verified,rejection_reason,internal_notes,provider_status,
        reviewer,reviewed_at,revision,created_at,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(owner_type, owner_id) DO UPDATE SET
        status=excluded.status,
        id_type=excluded.id_type,
        id_last4=CASE WHEN excluded.id_last4<>'' THEN excluded.id_last4 ELSE kyc_submissions.id_last4 END,
        pan_masked=CASE WHEN excluded.pan_masked<>'' THEN excluded.pan_masked ELSE kyc_submissions.pan_masked END,
        bank_masked=CASE WHEN excluded.bank_masked<>'' THEN excluded.bank_masked ELSE kyc_submissions.bank_masked END,
        ifsc=CASE WHEN excluded.ifsc<>'' THEN excluded.ifsc ELSE kyc_submissions.ifsc END,
        upi_masked=CASE WHEN excluded.upi_masked<>'' THEN excluded.upi_masked ELSE kyc_submissions.upi_masked END,
        legal_name=excluded.legal_name,
        business_name=excluded.business_name,
        pan_file_id=CASE WHEN excluded.pan_file_id<>'' THEN excluded.pan_file_id ELSE kyc_submissions.pan_file_id END,
        id_front_file_id=CASE WHEN excluded.id_front_file_id<>'' THEN excluded.id_front_file_id ELSE kyc_submissions.id_front_file_id END,
        id_back_file_id=CASE WHEN excluded.id_back_file_id<>'' THEN excluded.id_back_file_id ELSE kyc_submissions.id_back_file_id END,
        selfie_file_id=CASE WHEN excluded.selfie_file_id<>'' THEN excluded.selfie_file_id ELSE kyc_submissions.selfie_file_id END,
        consent_accepted=excluded.consent_accepted,
        rejection_reason='',
        provider_status=excluded.provider_status,
        revision=excluded.revision,
        updated_at=excluded.updated_at
    `).run(
      subId, 'shop', shop.id, nextStatus, idType, idLast4, newMaskedPan, newMaskedAcc, newIfsc, newMaskedUpi,
      legalName, businessName, panFileId, idFrontFileId, idBackFileId, selfieFileId,
      payload?.consentAccepted ? 1 : 0, acc?.mobile_verified ? 1 : (payload?.mobileVerified ? 1 : 0), acc ? acc.email_verified : 1, '', '',
      integrations?.switches?.kyc ? 'submitted' : 'manual_queue', '', null, nextRevision, t, t
    )

    db.prepare(`
      INSERT INTO merchant_kyc_profiles(
        shop_id,entity_type,legal_name,contact_name,pan_masked,gstin_masked,bank_masked,ifsc_masked,
        beneficiary_name,provider_account_id,status,required_actions_json,settlement_ready,
        online_payments_ready,last_checked_at,revision,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET
        entity_type=excluded.entity_type,
        legal_name=excluded.legal_name,
        contact_name=excluded.contact_name,
        pan_masked=excluded.pan_masked,
        bank_masked=excluded.bank_masked,
        ifsc_masked=excluded.ifsc_masked,
        beneficiary_name=excluded.beneficiary_name,
        provider_account_id=CASE WHEN merchant_kyc_profiles.provider_account_id='' THEN excluded.provider_account_id ELSE merchant_kyc_profiles.provider_account_id END,
        status=excluded.status,
        settlement_ready=CASE WHEN ? THEN 0 ELSE merchant_kyc_profiles.settlement_ready END,
        online_payments_ready=CASE WHEN ? THEN 0 ELSE merchant_kyc_profiles.online_payments_ready END,
        required_actions_json=excluded.required_actions_json,
        last_checked_at=excluded.last_checked_at,
        revision=excluded.revision,
        updated_at=excluded.updated_at
    `).run(
      shop.id, entityType, legalName, businessName, newMaskedPan, '', newMaskedAcc, newIfsc,
      legalName, providerAccountId, nextStatus, JSON.stringify(requiredActions), 0, 0, t, nextRevision, t,
      bankChanged ? 1 : 0, bankChanged ? 1 : 0
    )

    emitEvent(db, {
      aggregateType: 'kyc',
      aggregateId: shop.id,
      eventType: 'kyc.changed',
      shopId: shop.id,
      version: nextRevision,
      payload: { status: nextStatus, bankChanged, onlinePaymentsReady: false, settlementReady: false },
      createdAt: t
    })
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role,
      action: bankChanged ? 'shop.kyc_bank_update' : 'shop.kyc_submit',
      targetType: 'shop', targetId: shop.id,
      reason: bankChanged ? 'Updated payout bank details (settlement suspended pending re-verification)' : 'Submitted merchant KYC profile',
      requestId: actorCtx?.requestId,
      before: existing ? { status: existing.status, maskedBankAccount: existing.bank_masked } : null,
      after: { status: nextStatus, maskedBankAccount: newMaskedAcc, bankChanged, revision: nextRevision },
      createdAt: t
    })
    return getMerchantKyc(db, shop)
  })
}

function applyKycWebhookUpdate(db, rawBody, signature, secret, nowFn = Date.now) {
  const t = nowFn()
  check(typeof secret === 'string' && secret.trim().length > 0, 'KYC webhook integration disabled.', 503)
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const cleanSig = String(signature || '').replace(/^sha256=/i, '')
  check(/^[a-f0-9]{64}$/i.test(cleanSig) && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(cleanSig, 'hex')), 'Invalid KYC webhook signature.', 403)
  const ev = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '{}'))
  const eventId = String(ev.eventId || ev.id || '')
  check(eventId.length >= 4, 'Missing webhook eventId.')
  const dup = db.prepare('SELECT 1 FROM webhook_events WHERE event_id=?').get(eventId)
  if (dup) return { deduplicated: true, eventId }

  const row = ev.providerAccountId
    ? db.prepare('SELECT * FROM merchant_kyc_profiles WHERE provider_account_id=?').get(String(ev.providerAccountId))
    : db.prepare('SELECT * FROM merchant_kyc_profiles WHERE shop_id=?').get(String(ev.shopId || ''))
  check(row, 'Merchant KYC profile not found.', 404)

  const nextStatus = KYC_STATES.includes(ev.status) ? ev.status : row.status
  const reqActs = Array.isArray(ev.requiredActions) ? [...ev.requiredActions] : []
  const routeProductActive = ev.routeProductActive === true
  if (nextStatus === 'Verified' && !routeProductActive && !reqActs.includes('activate_route_product')) {
    reqActs.push('activate_route_product')
  }
  const onlineReady = nextStatus === 'Verified' && routeProductActive ? 1 : 0
  const settlementReady = nextStatus === 'Verified' && routeProductActive && ev.settlementReady !== false ? 1 : 0
  const nextRevision = (row.revision || 1) + 1
  if (ev.lastCheckedAt && row.last_checked_at && Number(ev.lastCheckedAt) < row.last_checked_at) {
    db.prepare('INSERT INTO webhook_events(event_id,provider,event_type,payload_hash,status,processed_at) VALUES(?,?,?,?,?,?)')
      .run(eventId, 'razorpay_route', String(ev.status || 'kyc.stale'), hash(rawBody), 'ignored_stale', t)
    return { deduplicated: false, staleIgnored: true, shopId: row.shop_id, status: row.status }
  }

  return withTx(db, () => {
    db.prepare('INSERT INTO webhook_events(event_id,provider,event_type,payload_hash,status,processed_at) VALUES(?,?,?,?,?,?)')
      .run(eventId, 'razorpay_route', String(ev.status || 'kyc.update'), hash(rawBody), 'processed', t)
    db.prepare(`
      UPDATE merchant_kyc_profiles
      SET status=?, settlement_ready=?, online_payments_ready=?,
          required_actions_json=?, last_checked_at=?, revision=?, updated_at=?
      WHERE shop_id=?
    `).run(
      nextStatus,
      settlementReady,
      onlineReady,
      JSON.stringify(reqActs),
      t,
      nextRevision,
      t,
      row.shop_id
    )
    db.prepare("UPDATE kyc_submissions SET status=?, provider_status=?, updated_at=? WHERE owner_type='shop' AND owner_id=?")
      .run(nextStatus, nextStatus === 'Verified' ? 'verified' : String(nextStatus).toLowerCase(), t, row.shop_id)
    emitEvent(db, {
      aggregateType: 'kyc',
      aggregateId: row.shop_id,
      eventType: 'kyc.changed',
      shopId: row.shop_id,
      version: nextRevision,
      payload: { status: nextStatus, onlinePaymentsReady: !!onlineReady, settlementReady: !!settlementReady },
      createdAt: t
    })
    return getMerchantKyc(db, { id: row.shop_id, name: row.contact_name || row.legal_name })
  })
}

function getOwnerPaymentsLedger(db, state, shop, query, nowFn = Date.now) {
  const kyc = getMerchantKyc(db, shop)
  const orders = (state.orders || []).filter(o => o.shop === shop.id && o.paid)
  const attempts = db.prepare(`
    SELECT pa.*, oq.merchant_fee_paise AS q_fee
    FROM payment_attempts pa
    LEFT JOIN order_quotes oq ON oq.id = pa.order_id
    WHERE pa.order_id IN (${orders.length ? orders.map(() => '?').join(',') : "''"})
    ORDER BY pa.created_at DESC
  `).all(...(orders.length ? orders.map(o => o.id) : []))
  const refunds = listShopRefunds(db, state, shop).refunds
  const ledger = db.prepare('SELECT * FROM ledger_entries WHERE shop_id=? ORDER BY created_at DESC LIMIT 100').all(shop.id)
  const offline = db.prepare('SELECT * FROM offline_events WHERE shop_id=? ORDER BY observed_at DESC LIMIT 50').all(shop.id)

  const grossOnlinePaise = orders.reduce((s, o) => s + (o.amount || 0), 0)
  const totalMerchantFeePaise = orders.reduce((s, o) => s + (o.merchantFeePaise ?? Math.round((o.subtotal || o.amount || 0) * 400 / 10000)), 0)
  const totalRefundedPaise = refunds.reduce((s, r) => s + (r.amount_paise || 0), 0)
  const estNetPayablePaise = Math.max(0, grossOnlinePaise - totalMerchantFeePaise - totalRefundedPaise)
  const estGatewayCostPaise = Math.round(grossOnlinePaise * 0.02 * 1.18)
  const estRouteCostPaise = Math.round(estNetPayablePaise * 0.0025 * 1.18)

  return {
    shopId: shop.id,
    kyc,
    feePolicy: {
      merchantOnlineFeeBps: 400,
      merchantOnlineFeePendingApproval: true,
      merchantOfflineFeeBps: 0,
      customerFeePaise: 0,
      providerCostEstimateNote: 'Estimated gateway (~2%+18% GST) & Route (~0.25%+18% GST) deducted/reconciled from provider statements; estimates are not invoice proof.'
    },
    totals: {
      grossOnlinePaise,
      merchantFeePaise: totalMerchantFeePaise,
      refundedPaise: totalRefundedPaise,
      netMerchantPayablePaise: estNetPayablePaise,
      estimatedProviderGatewayCostPaise: estGatewayCostPaise,
      estimatedProviderRouteCostPaise: estRouteCostPaise
    },
    attempts,
    refunds,
    ledger,
    offlineEventsCount: offline.length
  }
}

function getShopOrders(db, state, shop) {
  const claims = Object.values(state.claims || {}).filter(c => c.shop === shop.id)
  const orders = (state.orders || []).filter(o => o.shop === shop.id && !['Released', 'Reserved'].includes(o.status)).slice().reverse().map(o => ({
    id: o.id,
    source: o.source || 'Web',
    layoutHash: o.layoutHash || null,
    status: o.status,
    customerName: o.guestName || 'Guest customer',
    maskedContact: o.contact || maskPhone(o.phone),
    amountPaise: o.amount,
    rateVersion: o.rateVersion || 1,
    created: o.created,
    paid: o.paid || null,
    pickupMinutes: o.pickupMinutes || 0,
    instructions: o.instructions || '',
    groups: (o.groups || []).map((g, idx) => ({
      index: idx,
      name: g.name,
      pages: g.pages,
      colour: g.colour,
      copies: g.copies,
      duplex: !!g.duplex,
      done: !!g.done,
      printer: g.printer ?? null
    })),
    recovery: claims.filter(c => c.id === o.id).map(c => ({
      index: c.index,
      stage: c.stage,
      reason: c.reason || '',
      confirmedPages: 0,
      unknownPages: o.groups?.[c.index]?.pages || 0
    }))
  }))
  return { orders }
}

function getShopDevices(db, state, shop, agentHelper, nowFn = Date.now) {
  const st = agentHelper.status(state, shop)
  const ent = planService.getShopEntitlements(db, state, shop.id, nowFn)
  const pairInfo = state.pairCodes?.[shop.id]
  return {
    ...st,
    agentCap: ent.entitlements.effectiveMaxAgents,
    activePairingCodeExpiresAt: pairInfo && pairInfo.expires > nowFn() ? pairInfo.expires : null,
    downloads: {
      pageUrl: '/download',
      setupUrl: '/download/PrintFlixSetup.exe',
      portableZipUrl: '/download/InkOra-Windows-Agent.zip',
      trayExeUrl: '/download/InkOraAgent.exe'
    }
  }
}

function getShopPrinters(db, shop) {
  const tests = db.prepare('SELECT * FROM printer_test_events WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  return {
    printers: (shop.printers || []).map((p, idx) => ({
      index: idx,
      queueIdentity: p.name,
      physicalDevice: p.physicalName || 'Simulated / Local mapping',
      mode: p.mode,
      role: p.role,
      active: !!p.active,
      status: p.job ? 'Printing' : p.walkEnd > Date.now() ? 'Walk-in' : p.active ? 'Idle' : 'Disabled'
    })),
    testEvents: tests
  }
}

function runPrinterTestPage(db, shop, printerIndex, payload, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const idx = Number(printerIndex)
  const p = shop.printers?.[idx]
  check(p, 'Printer not found.', 404)
  check(payload?.consent === true, 'Explicit setup consent is required before sending a test page.')
  const physicalAllowed = process.env.INKORA_ALLOW_PRINT === '1'
  const id = 'tst_' + crypto.randomBytes(8).toString('hex')
  const mode = physicalAllowed ? 'PhysicalSpooler' : 'SimulatedDemo'
  const status = physicalAllowed ? 'SpoolerSubmitted' : 'SimulatedPass'
  const message = physicalAllowed
    ? 'Test page submitted to Windows spooler. Confirm physical output at the printer.'
    : 'Test page simulated in demo mode (no physical ink/paper used).'

  db.prepare('INSERT INTO printer_test_events(id,shop_id,printer_index,printer_name,consent,mode,status,message,actor,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id, shop.id, idx, p.name, 1, mode, status, message, actorCtx.actor, t)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'printer.test_page',
    targetType: 'printer', targetId: `${shop.id}:${idx}`, reason: 'Setup test page with consent',
    before: null, after: { mode, status }, createdAt: t
  })
  return { id, printerIndex: idx, printerName: p.name, mode, status, message }
}

function getShopReports(db, state, shop, actorCtx, query, nowFn = Date.now) {
  check(actorCtx.role === 'owner' || actorCtx.reportsView, 'Report access is restricted to the shop owner or delegated viewer.', 403)
  const ov = getShopOverview(db, state, shop, query, nowFn)
  const orders = getShopOrders(db, state, shop).orders
  return { overview: ov, orders, redactedIdentifiers: true }
}

function ingestOfflineEvent(db, shop, payload, nowFn = Date.now) {
  const t = nowFn()
  const eventId = String(payload?.eventId || '').trim()
  check(eventId.length >= 2 && eventId.length <= 80, 'Valid eventId required.')
  const pages = Number(payload?.pages)
  const copies = Number(payload?.copies || 1)
  check(Number.isInteger(pages) && pages > 0 && pages < 50000, 'Invalid page count.')
  check(Number.isInteger(copies) && copies > 0 && copies <= 999, 'Invalid copy count.')
  const existing = db.prepare('SELECT * FROM offline_events WHERE shop_id=? AND event_id=?').get(shop.id, eventId)
  if (existing) return { deduplicated: true, event: existing }

  const colorVal = payload?.color === true ? 1 : payload?.color === false ? 0 : null
  const rate = colorVal === 1 ? shop.color : shop.bw
  const proposedPaise = pages * copies * rate
  const confidence = colorVal === null ? 'Unknown' : 'Estimated'
  const id = 'off_' + crypto.randomBytes(8).toString('hex')

  db.prepare(`
    INSERT INTO offline_events(id,shop_id,event_id,device_id,printer_id,pages,copies,color,confidence,proposed_paise,status,observed_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(id, shop.id, eventId, payload.deviceId || null, payload.printerId || null, pages, copies, colorVal, confidence, proposedPaise, 'Detected', payload.observedAt || t, t)

  return { deduplicated: false, event: db.prepare('SELECT * FROM offline_events WHERE id=?').get(id) }
}

function markOfflineSalePaid(db, shop, idOrEventId, payload, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const row = db.prepare('SELECT * FROM offline_events WHERE shop_id=? AND (id=? OR event_id=?)').get(shop.id, idOrEventId, idOrEventId)
  check(row, 'Offline print event not found.', 404)
  check(row.status !== 'Paid', 'Offline event is already marked paid.', 409)
  const method = payload?.paymentMethod
  check(['Cash', 'UPI'].includes(method), 'Choose Cash or UPI.')
  const paidPaise = Number(payload?.paidPaise ?? row.proposed_paise)
  const pages = Number(payload?.pages ?? row.pages)
  check(Number.isSafeInteger(paidPaise) && paidPaise >= 0, 'Invalid paid amount.')
  check(Number.isInteger(pages) && pages > 0, 'Invalid page count.')

  return withTx(db, () => {
    db.prepare('UPDATE offline_events SET pages=?, paid_paise=?, payment_method=?, status=?, actor=?, marked_paid_at=? WHERE id=?')
      .run(pages, paidPaise, method, 'Paid', actorCtx.actor, t, row.id)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'offline_sale.mark_paid',
      targetType: 'offline_event', targetId: row.id, reason: payload.reason || `Confirmed ${method} receipt`,
      before: { pages: row.pages, proposedPaise: row.proposed_paise, status: row.status },
      after: { pages, paidPaise, paymentMethod: method, status: 'Paid', gatewayVerified: false }, createdAt: t
    })
    return db.prepare('SELECT * FROM offline_events WHERE id=?').get(row.id)
  })
}

function listShopTeam(db, shop) {
  const members = db.prepare('SELECT id,email,name,role,reports_view,status,created_at,revoked_at FROM shop_memberships WHERE shop_id=? ORDER BY created_at DESC').all(shop.id).map(m => ({
    ...m, reportsView: !!m.reports_view
  }))
  const invites = db.prepare('SELECT email,name,role,reports_view,expires_at,used_at,created_at FROM employee_invites WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  return { members, invites }
}

function inviteEmployee(db, shop, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const email = String(payload?.email || '').trim().toLowerCase()
  const name = String(payload?.name || '').trim()
  check(/^[^ @]+@[^ @]+[.][^ @]+$/.test(email) && name.length >= 2, 'Enter a valid employee name and email.')
  check(email !== shop.owner.toLowerCase(), 'Cannot invite shop owner email as employee.')
  const rawToken = crypto.randomBytes(12).toString('hex')
  const reportsView = payload?.reportsView ? 1 : 0
  db.prepare('INSERT INTO employee_invites(token_hash,shop_id,email,name,role,reports_view,expires_at,used_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(hash(rawToken), shop.id, email, name, 'employee', reportsView, t + 7 * DAY_MS, null, t)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.employee_invite',
    targetType: 'shop', targetId: shop.id, reason: 'Invited shop employee',
    before: null, after: { email, reportsView: !!reportsView }, createdAt: t
  })
  return { inviteToken: rawToken, email, name, reportsView: !!reportsView, expiresAt: t + 7 * DAY_MS }
}

function acceptEmployeeInvite(db, state, user, payload, nowFn = Date.now) {
  const t = nowFn()
  const token = String(payload?.token || '').trim()
  check(token, 'Invite token required.')
  const inv = db.prepare('SELECT * FROM employee_invites WHERE token_hash=?').get(hash(token))
  check(inv && !inv.used_at && inv.expires_at > t, 'Invalid or expired invite link.', 403)
  const shop = (state.shops || []).find(s => s.id === inv.shop_id)
  check(shop, 'Shop not found.', 404)

  return withTx(db, () => {
    const memberId = 'emp_' + crypto.randomBytes(8).toString('hex')
    db.prepare(`
      INSERT INTO shop_memberships(id,shop_id,email,name,role,reports_view,status,created_at)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id,email) DO UPDATE SET name=excluded.name, reports_view=excluded.reports_view, status='active', revoked_at=NULL
    `).run(memberId, inv.shop_id, inv.email, inv.name, 'employee', inv.reports_view, 'active', t)
    db.prepare('UPDATE employee_invites SET used_at=? WHERE token_hash=?').run(t, inv.token_hash)
    const activeMember = db.prepare('SELECT * FROM shop_memberships WHERE shop_id=? AND email=?').get(inv.shop_id, inv.email)
    user.shop = inv.shop_id
    user.employeeId = activeMember.id
    return { shopId: inv.shop_id, memberId: activeMember.id, role: 'employee', reportsView: !!activeMember.reports_view }
  })
}

function setEmployeePermissions(db, shop, memberId, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const m = db.prepare('SELECT * FROM shop_memberships WHERE id=? AND shop_id=?').get(memberId, shop.id)
  check(m, 'Employee not found.', 404)
  const rv = payload?.reportsView ? 1 : 0
  db.prepare('UPDATE shop_memberships SET reports_view=? WHERE id=?').run(rv, memberId)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.employee_permissions',
    targetType: 'shop_membership', targetId: memberId, reason: rv ? 'Granted reports view' : 'Revoked reports view',
    before: { reportsView: !!m.reports_view }, after: { reportsView: !!rv }, createdAt: t
  })
  return { memberId, reportsView: !!rv }
}

function revokeEmployee(db, shop, memberId, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const m = db.prepare('SELECT * FROM shop_memberships WHERE id=? AND shop_id=?').get(memberId, shop.id)
  check(m, 'Employee not found.', 404)
  db.prepare("UPDATE shop_memberships SET status='revoked', revoked_at=? WHERE id=?").run(t, memberId)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.employee_revoke',
    targetType: 'shop_membership', targetId: memberId, reason: payload?.reason || 'Revoked by owner',
    before: { status: m.status }, after: { status: 'revoked' }, createdAt: t
  })
  return { memberId, status: 'revoked' }
}

function requestDiscretionaryRefund(db, state, shop, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === payload?.orderId && x.shop === shop.id)
  check(o && o.paid, 'Paid order not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Discretionary refund requires a reason.')

  if (payload?.idempotencyKey) {
    const dup = db.prepare('SELECT * FROM order_refunds WHERE idempotency_key=?').get(String(payload.idempotencyKey))
    if (dup) {
      return { deduplicated: true, refundId: dup.id, orderId: o.id, amountPaise: dup.amount_paise, feeDeductionPaise: 0, providerStatus: dup.provider_status, status: o.status }
    }
  }

  const byId = new Map()
  for (const r of db.prepare('SELECT id, amount_paise FROM order_refunds WHERE order_id=?').all(o.id)) byId.set(r.id, r.amount_paise)
  for (const r of db.prepare('SELECT id, amount_paise FROM refunds WHERE order_id=?').all(o.id)) if (!byId.has(r.id)) byId.set(r.id, r.amount_paise)
  const refundedSoFar = [...byId.values()].reduce((a, b) => a + b, 0)
  const remaining = Math.max(0, o.amount - refundedSoFar)
  check(o.status !== 'Refunded' && remaining > 0, 'Order already refunded.', 409)

  const amountPaise = payload?.amountPaise !== undefined ? Number(payload.amountPaise) : remaining
  check(Number.isSafeInteger(amountPaise) && amountPaise >= 100 && amountPaise <= remaining, 'Refund amount cannot exceed captured amount less previous refunds.')
  const kind = ['eligible_auto', 'owner_discretionary', 'partial_quality'].includes(payload?.kind) ? payload.kind : 'owner_discretionary'
  const refId = 'ref_' + crypto.randomBytes(8).toString('hex')
  const idemKey = String(payload?.idempotencyKey || refId)
  const nextTotal = refundedSoFar + amountPaise
  const nextOrderStatus = nextTotal >= o.amount ? 'Refunded' : 'PartiallyRefunded'

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO order_refunds(id,order_id,shop_id,amount_paise,fee_deduction_paise,kind,provider_status,idempotency_key,reason,actor,actor_role,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(refId, o.id, shop.id, amountPaise, 0, kind, 'ProcessingLocal', idemKey, reason, actorCtx.actor, actorCtx.role, t, t)
    db.prepare('INSERT OR IGNORE INTO refunds(id,order_id,shop_id,amount_paise,kind,reason,status,actor,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(refId, o.id, shop.id, amountPaise, kind, reason, 'Recorded', actorCtx.actor, t)
    db.prepare(`
      INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('ldg_' + refId, 'refund', 'debit', shop.id, o.id, null, amountPaise, 'INR', 'owner_refund', `order_refund:${o.id}:${refId}`, reason, t)
    o.refundedPaise = nextTotal
    o.status = nextOrderStatus
    o.reason = reason
    o.revision = (o.revision || 1) + 1
    if (nextOrderStatus === 'Refunded') delete o.code
    emitEvent(db, {
      aggregateType: 'payment',
      aggregateId: o.id,
      eventType: 'payment.refunded',
      shopId: shop.id,
      version: o.revision,
      payload: { refundId: refId, orderId: o.id, amountPaise, status: nextOrderStatus },
      createdAt: t
    })
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.' + kind,
      targetType: 'order', targetId: o.id, reason, before: { refundedSoFar }, after: { refundId: refId, amountPaise, status: nextOrderStatus, feeDeductionPaise: 0 }, createdAt: t
    })
    return {
      deduplicated: false,
      refundId: refId,
      orderId: o.id,
      amountPaise,
      remainingRefundablePaise: Math.max(0, o.amount - nextTotal),
      feeDeductionPaise: 0,
      providerStatus: 'ProcessingLocal',
      status: nextOrderStatus
    }
  })
}

function listShopRefunds(db, state, shop) {
  const rows = db.prepare('SELECT id,order_id,shop_id,amount_paise,fee_deduction_paise,kind,provider_status,reason,created_at FROM order_refunds WHERE shop_id=? ORDER BY created_at DESC LIMIT 100').all(shop.id)
  const legacy = db.prepare('SELECT id,order_id,shop_id,amount_paise,kind,status,reason,created_at FROM refunds WHERE shop_id=? ORDER BY created_at DESC LIMIT 100').all(shop.id)
  const seen = new Set(rows.map(r => r.id))
  const combined = [...rows, ...legacy.filter(r => !seen.has(r.id)).map(r => ({ ...r, fee_deduction_paise: 0, provider_status: r.status }))]
  return { shopId: shop.id, refunds: combined, readOnly: true }
}

function getMerchantWithdrawalSummary(db, state, shop, integrations, nowFn = Date.now) {
  const t = nowFn()
  const kyc = getMerchantKyc(db, shop)
  const orders = (state.orders || []).filter(o => o.shop === shop.id && o.paid)
  const refunds = listShopRefunds(db, state, shop).refunds
  const totalRefundedPaise = refunds.reduce((s, r) => s + (r.amount_paise || 0), 0)
  const hasShopSettlement = !!db.prepare("SELECT 1 FROM settlements WHERE shop_id=? AND status='Settled' LIMIT 1").get(shop.id)

  let grossOnlinePaise = 0
  let totalMerchantFeePaise = 0
  let settledNetPaise = 0
  let pendingSettlementPaise = 0

  for (const o of orders) {
    if (o.status === 'Refunded') {
      grossOnlinePaise += o.amount || 0
      continue
    }
    const fee = o.merchantFeePaise ?? Math.round((o.subtotal || o.amount || 0) * 400 / 10000)
    const net = Math.max(0, (o.amount || 0) - fee)
    grossOnlinePaise += o.amount || 0
    totalMerchantFeePaise += fee
    const isSettledOrder = kyc.status === 'Verified' && (
      integrations?.switches?.razorpay
        ? (o.settlementStatus === 'Settled' || hasShopSettlement || (o.paid && (t - o.paid >= DAY_MS)))
        : (o.settlementStatus !== 'PendingSettlement')
    )
    if (isSettledOrder) settledNetPaise += net
    else pendingSettlementPaise += net
  }

  // Account for any net refunds against settled first, then pending
  const afterRefundSettled = Math.max(0, settledNetPaise - totalRefundedPaise)
  const overflowRefund = Math.max(0, totalRefundedPaise - settledNetPaise)
  pendingSettlementPaise = Math.max(0, pendingSettlementPaise - overflowRefund)

  const rows = db.prepare('SELECT * FROM withdrawal_requests WHERE shop_id=? ORDER BY created_at DESC LIMIT 50').all(shop.id)
  const reservedPaise = rows.filter(r => ['Submitted', 'Processing', 'PendingProviderApproval'].includes(r.status)).reduce((s, r) => s + (r.amount_paise || 0), 0)
  const completedPaise = rows.filter(r => ['Paid', 'Completed'].includes(r.status)).reduce((s, r) => s + (r.amount_paise || 0), 0)
  const failedPaise = rows.filter(r => r.status === 'Failed').reduce((s, r) => s + (r.amount_paise || 0), 0)
  const availablePaise = Math.max(0, afterRefundSettled - reservedPaise - completedPaise)

  return {
    shopId: shop.id,
    kycStatus: kyc.status,
    grossOnlinePaise,
    merchantFeePaise: totalMerchantFeePaise,
    refundedPaise: totalRefundedPaise,
    pendingSettlementPaise,
    availablePaise,
    reservedPaise,
    completedPaise,
    failedPaise,
    inkoraMinWithdrawalPaise: 0,
    operationalMinPaise: 100,
    withdrawals: rows
  }
}

function quoteMerchantWithdrawal(db, state, shop, amountPaise, integrations, nowFn = Date.now) {
  const amt = Number(amountPaise || 0)
  check(Number.isSafeInteger(amt) && amt >= 100, 'Enter withdrawal amount of at least ₹1 (100 paise). PrintFlix sets no minimum balance lock.')
  const providerFeePaise = Math.min(500, Math.round(amt * 0.0025))
  const taxPaise = Math.round(providerFeePaise * 0.18)
  const inkoraFeePaise = 0
  const netPaise = Math.max(0, amt - providerFeePaise - taxPaise)
  const summary = getMerchantWithdrawalSummary(db, state, shop, integrations, nowFn)
  return {
    grossPaise: amt,
    providerFeePaise,
    taxPaise,
    inkoraFeePaise,
    netPaise,
    inkoraMinWithdrawalPaise: 0,
    availablePaise: summary.availablePaise,
    pendingSettlementPaise: summary.pendingSettlementPaise,
    requestedAt: nowFn(),
    estimatedSettlementNote: 'Requested immediately; bank credit settles as per provider payout rail (typically T+1 business day).',
    summary
  }
}

function requestVerifiedOwnerWithdrawal(db, state, shop, payload, actorCtx, integrations, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const kyc = getMerchantKyc(db, shop)
  check(kyc.status === 'Verified', 'Verified KYC is required before requesting a withdrawal.', 403)
  const amountPaise = Number(payload?.amountPaise)
  const quote = quoteMerchantWithdrawal(db, state, shop, amountPaise, integrations, nowFn)
  check(quote.availablePaise >= amountPaise, 'Insufficient settled balance available for withdrawal.', 409)

  const reason = String(payload?.reason || 'Owner verified withdrawal request').trim()
  const id = 'wdr_' + crypto.randomBytes(8).toString('hex')
  const failedOrOff = !integrations?.switches?.payouts || payload?.simulateProviderFailure === true
  const status = payload?.simulateProviderFailure ? 'Failed' : !integrations?.switches?.payouts ? 'PendingProviderApproval' : 'Processing'

  db.prepare(`
    INSERT INTO withdrawal_requests(id,shop_id,amount_paise,gross_paise,fee_paise,tax_paise,net_paise,status,provider_ref,reason,actor,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(id, shop.id, amountPaise, quote.grossPaise, quote.providerFeePaise, quote.taxPaise, quote.netPaise, status, failedOrOff ? null : 'route_pending', reason, actorCtx.actor, t, t)

  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.owner_withdrawal_request',
    targetType: 'withdrawal', targetId: id, reason,
    before: { availablePaise: quote.availablePaise },
    after: { amountPaise, grossPaise: quote.grossPaise, providerFeePaise: quote.providerFeePaise, taxPaise: quote.taxPaise, netPaise: quote.netPaise, status },
    createdAt: t
  })

  return {
    id,
    shopId: shop.id,
    amountPaise,
    grossPaise: quote.grossPaise,
    providerFeePaise: quote.providerFeePaise,
    taxPaise: quote.taxPaise,
    inkoraFeePaise: 0,
    netPaise: quote.netPaise,
    status,
    paid: false,
    note: failedOrOff ? 'Provider payouts disabled or simulated failure; bank credit is not marked Completed.' : 'Submitted to payout provider; awaiting bank settlement.',
    summary: getMerchantWithdrawalSummary(db, state, shop, integrations, nowFn)
  }
}

function requestWithdrawal(db, state, shop, payload, actorCtx, integrations, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const amountPaise = Number(payload?.amountPaise)
  check(Number.isSafeInteger(amountPaise) && amountPaise >= 100, 'Enter withdrawal amount in paise.')
  const providerFeePaise = Math.min(500, Math.round(amountPaise * 0.0025))
  const taxPaise = Math.round(providerFeePaise * 0.18)
  const netPaise = Math.max(0, amountPaise - providerFeePaise - taxPaise)
  const reason = String(payload?.reason || 'Owner withdrawal request').trim()
  const id = 'wdr_' + crypto.randomBytes(8).toString('hex')
  const failedOrOff = !integrations.switches.payouts || payload?.simulateProviderFailure === true
  const status = payload?.simulateProviderFailure ? 'Failed' : !integrations.switches.payouts ? 'PendingProviderApproval' : 'Submitted'

  db.prepare(`
    INSERT INTO withdrawal_requests(id,shop_id,amount_paise,gross_paise,fee_paise,tax_paise,net_paise,status,provider_ref,reason,actor,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(id, shop.id, amountPaise, amountPaise, providerFeePaise, taxPaise, netPaise, status, failedOrOff ? null : 'route_pending', reason, actorCtx.actor, t, t)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.withdrawal_request',
    targetType: 'withdrawal', targetId: id, reason, before: null, after: { amountPaise, netPaise, status }, createdAt: t
  })
  return {
    id,
    shopId: shop.id,
    amountPaise,
    grossPaise: amountPaise,
    providerFeePaise,
    taxPaise,
    inkoraFeePaise: 0,
    netPaise,
    status,
    paid: false,
    note: failedOrOff ? 'Provider payouts are disabled or failed; balance is not marked paid.' : 'Submitted to provider; awaiting settlement confirmation.'
  }
}

function listWithdrawals(db, shop) {
  return db.prepare('SELECT * FROM withdrawal_requests WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
}

function listOfflineEvents(db, shop) {
  return db.prepare('SELECT * FROM offline_events WHERE shop_id=? ORDER BY observed_at DESC LIMIT 50').all(shop.id)
}

function getAgentCountersSnapshot(db, shop, state, nowFn = Date.now) {
  const t = nowFn()
  const istStartUtc = Math.floor((t + 19800000) / DAY_MS) * DAY_MS - 19800000
  const completed = o => !!o.printsReadyAt || ['Ready', 'Printed', 'Collected'].includes(o.status)
  const shopOrders = (state.orders || []).filter(o => o.shop === shop.id && (o.paid || completed(o) || ['Queued', 'Printing', 'Failed'].includes(o.status)))
  const telEvents = db.prepare('SELECT * FROM agent_telemetry_events WHERE shop_id=?').all(shop.id)

  const agg = (ordList, telList) => {
    const ordersReceived = ordList.length
    const pendingJobs = ordList.filter(o => o.status === 'Queued').length
    const printingJobs = ordList.filter(o => o.status === 'Printing').length
    const onlineCompleted = ordList.filter(completed).length
    const onlineFailed = ordList.filter(o => o.status === 'Failed').length
    let onlinePages = 0, onlineSheets = 0
    for (const o of ordList.filter(completed)) {
      for (const g of o.groups || []) {
        const copies = g.copies || 1
        const pg = g.manifest?.placements ?? g.pages ?? 0
        const nup = Math.max(1, Number(g.layout?.nup || g.nup || 1))
        const sides = Math.ceil(pg / copies / nup)
        const sh = g.manifest?.physicalSheetsPlanned ?? (copies * (g.duplex ? Math.ceil(sides / 2) : sides))
        onlinePages += pg
        onlineSheets += sh
      }
    }
    const telCompleted = telList.filter(e => e.category === 'job_completed').length
    const telFailed = telList.filter(e => e.category === 'job_failed').length
    const telOfflineCompleted = telList.filter(e => e.source === 'offline' && e.category === 'job_completed').length
    const telPages = telList.reduce((s, e) => s + (e.pages || 0), 0)
    const telSheets = telList.reduce((s, e) => s + (e.physical_sheets || e.pages || 0), 0)
    // Deduplicate order telemetry events so online orders aren't double-counted if both server & telemetry record them
    const extra = telList.filter(e => e.category === 'job_completed' && !e.order_id)
    const telExtraCompleted = extra.length
    const telExtraPages = extra.reduce((s, e) => s + (e.pages || 0), 0)
    const telExtraSheets = extra.reduce((s, e) => s + (e.physical_sheets || e.pages || 0), 0)

    return {
      ordersReceived,
      pendingJobs,
      printingJobs,
      completedJobs: onlineCompleted + telExtraCompleted,
      failedJobs: onlineFailed + telFailed,
      totalPagesPrinted: onlinePages + telExtraPages,
      physicalSheets: onlineSheets + telExtraSheets,
      onlineJobsCompleted: onlineCompleted,
      offlineObservedJobs: telOfflineCompleted,
      telemetryEventsCount: telList.length,
      telemetryPages: telPages,
      telemetrySheets: telSheets
    }
  }

  const todayOrders = shopOrders.filter(o => (o.printsReadyAt || o.paid || o.created || 0) >= istStartUtc)
  const todayTel = telEvents.filter(e => (e.observed_at || e.created_at || 0) >= istStartUtc)
  const stored = db.prepare('SELECT * FROM agent_counters WHERE shop_id=?').get(shop.id)

  return {
    shopId: shop.id,
    today: agg(todayOrders, todayTel),
    lifetime: agg(shopOrders, telEvents),
    lastTelemetrySyncAt: stored?.last_sync_at || null,
    spoolerCaveat: 'Windows spooler acceptance confirms job submission to the OS queue, not verified physical paper output.',
    scopeCaveat: 'Online orders and locally observed offline workstation jobs are tracked separately and deduplicated by eventId.'
  }
}

function recordAgentTelemetryBatch(db, state, shop, payload, nowFn = Date.now) {
  const t = nowFn()
  const events = Array.isArray(payload?.events) ? payload.events : (payload?.eventId ? [payload] : [])
  let accepted = 0, duplicates = 0
  const pcName = String(payload?.pc || payload?.pcName || '').slice(0, 80)

  withTx(db, () => {
    for (const ev of events.slice(0, 200)) {
      const eventId = String(ev?.eventId || '').trim()
      if (!eventId || eventId.length > 100) continue
      const exists = db.prepare('SELECT 1 FROM agent_telemetry_events WHERE event_id=?').get(eventId)
      if (exists) {
        duplicates++
        continue
      }
      const source = ev?.source === 'offline' ? 'offline' : 'online'
      const category = ['job_completed', 'job_failed', 'spool_started', 'queue_snapshot'].includes(ev?.category) ? ev.category : 'job_completed'
      const pages = Math.max(0, Math.min(50000, Number(ev?.pages || 0)))
      const sheets = Math.max(0, Math.min(50000, Number(ev?.physicalSheets ?? ev?.sheets ?? pages)))
      const confidence = ['CONFIRMED', 'ESTIMATED', 'UNKNOWN'].includes(ev?.confidence) ? ev.confidence : (sheets > 0 ? 'ESTIMATED' : 'UNKNOWN')
      const channel = ev?.channel || (source === 'offline' ? 'WALK_IN' : 'ONLINE_INKORA')
      const sourceEpoch = String(ev?.sourceEpoch || '').slice(0, 60)
      const revision = Math.max(1, Number(ev?.revision || 1))
      const bwSides = Math.max(0, Number(ev?.bwSides || 0))
      const colorSides = Math.max(0, Number(ev?.colorSides || 0))
      db.prepare(`
        INSERT INTO agent_telemetry_events(event_id,shop_id,pc_name,source,category,printer_name,order_id,pages,physical_sheets,status,observed_at,created_at,source_epoch,confidence,revision,channel,bw_sides,color_sides)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        eventId, shop.id, String(ev?.pcName || pcName), source, category,
        String(ev?.printerName || '').slice(0, 120),
        String(ev?.orderId || '').slice(0, 80),
        pages, sheets, String(ev?.status || '').slice(0, 40),
        Number(ev?.observedAt || t), t, sourceEpoch, confidence, revision, channel, bwSides, colorSides
      )
      accepted++
    }

    const snap = getAgentCountersSnapshot(db, shop, state, nowFn)
    db.prepare(`
      INSERT INTO agent_counters(shop_id,orders_received,pending_jobs,printing_jobs,completed_jobs,failed_jobs,total_pages_printed,physical_sheets_printed,offline_observed_pages,last_sync_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET
        orders_received=excluded.orders_received,
        pending_jobs=excluded.pending_jobs,
        printing_jobs=excluded.printing_jobs,
        completed_jobs=excluded.completed_jobs,
        failed_jobs=excluded.failed_jobs,
        total_pages_printed=excluded.total_pages_printed,
        physical_sheets_printed=excluded.physical_sheets_printed,
        offline_observed_pages=excluded.offline_observed_pages,
        last_sync_at=excluded.last_sync_at,
        updated_at=excluded.updated_at
    `).run(
      shop.id,
      snap.lifetime.ordersReceived,
      snap.lifetime.pendingJobs,
      snap.lifetime.printingJobs,
      snap.lifetime.completedJobs,
      snap.lifetime.failedJobs,
      snap.lifetime.totalPagesPrinted,
      snap.lifetime.physicalSheets,
      snap.lifetime.offlineObservedJobs,
      t, t
    )
  })

  return {
    accepted,
    duplicates,
    counters: getAgentCountersSnapshot(db, shop, state, nowFn)
  }
}

function aggregateCanonicalPaper(orders, offlineRows, legacyOffline, telEvents) {
  let onConfirmed = 0, onEstimated = 0, onUnknown = 0
  for (const o of orders || []) {
    const doneOrCompleted = ['Printed', 'Collected', 'Ready'].includes(o.status)
    if (!doneOrCompleted && o.status !== 'Failed' && o.status !== 'Review') continue
    if (o.status === 'Failed') { onUnknown++; continue }
    for (const g of o.groups || []) {
      const m = g.manifest || computeGroupManifest({ ...g, files: (g.files || []).map(f => ({ ...f, pages: Array.isArray(f.pages) ? f.pages : [1] })) })
      const sh = m.physicalSheetsPlanned || 0
      if (o.ownerConfirmedPhysical || g.confirmedPhysical) onConfirmed += sh
      else onEstimated += sh
    }
  }
  for (const ev of telEvents || []) {
    if (ev.order_id || ev.source !== 'online') continue
    const sh = Number(ev.physical_sheets ?? ev.pages ?? 0)
    if (sh <= 0) onUnknown++
    else if (ev.confidence === 'CONFIRMED') onConfirmed += sh
    else onEstimated += sh
  }
  const telByOffId = new Map()
  for (const ev of telEvents || []) {
    if (ev.order_id || ev.source !== 'offline') continue
    if (!telByOffId.has(ev.event_id)) telByOffId.set(ev.event_id, ev)
  }
  let offConfirmed = 0, offEstimated = 0, offUnknown = 0
  const seenEventIds = new Set()
  for (const r of offlineRows || []) {
    if (r.event_id) seenEventIds.add(r.event_id)
    const tot = (Number(r.pages) || 0) * (Number(r.copies) || 1)
    if (tot <= 0) { offUnknown++; continue }
    if (r.status === 'Paid') offConfirmed += tot
    else offEstimated += tot
  }
  for (const [eid, ev] of telByOffId.entries()) {
    const baseEid = eid.startsWith('tel_') ? eid.slice(4) : eid
    if (seenEventIds.has(baseEid) || seenEventIds.has(eid)) continue
    const sh = Number(ev.physical_sheets ?? ev.pages ?? 0)
    if (sh <= 0) offUnknown++
    else if (ev.confidence === 'CONFIRMED') offConfirmed += sh
    else offEstimated += sh
  }
  for (const w of legacyOffline || []) {
    const sh = Number(w.pages || 0)
    if (sh > 0) offEstimated += sh
    else offUnknown++
  }
  return {
    online: { confirmedSheets: onConfirmed, estimatedSheets: onEstimated, unknownJobs: onUnknown },
    offline: { confirmedSheets: offConfirmed, estimatedSheets: offEstimated, unknownJobs: offUnknown },
    confirmedSheets: onConfirmed + offConfirmed,
    estimatedSheets: onEstimated + offEstimated,
    totalKnownSheets: onConfirmed + onEstimated + offConfirmed + offEstimated,
    includesEstimates: (onEstimated + offEstimated) > 0,
    unknownJobs: onUnknown + offUnknown
  }
}

function getShopSettings(db, shop) {
  const row = db.prepare('SELECT * FROM shop_settings WHERE shop_id=?').get(shop.id)
  if (!row) {
    return {
      shopId: shop.id,
      version: 1,
      automationMode: shop.automationMode === 'MANUAL' ? 'MANUAL' : 'AUTO',
      acceptingOrders: shop.acceptingOrders !== false,
      hours: shop.hours || null,
      notice: shop.notice || '',
      printDefaults: { paperSize: 'A4', orientation: 'Portrait', mode: 'B&W', duplex: false, nup: 1, copies: 1 },
      notificationPrefs: { soundEnabled: true, desktopPush: true, orderAlerts: true, faultAlerts: true },
      updatedAt: null
    }
  }
  let printDefaults = {}, notificationPrefs = {}, hours = shop.hours || null
  try { printDefaults = JSON.parse(row.print_defaults_json || '{}') } catch {}
  try { notificationPrefs = JSON.parse(row.notification_prefs_json || '{}') } catch {}
  try { if (row.hours_json) hours = JSON.parse(row.hours_json) } catch {}
  return {
    shopId: shop.id,
    version: row.version || 1,
    automationMode: row.automation_mode === 'MANUAL' ? 'MANUAL' : 'AUTO',
    acceptingOrders: row.accepting_orders !== 0,
    hours,
    notice: shop.notice || '',
    printDefaults: { paperSize: 'A4', orientation: 'Portrait', mode: 'B&W', duplex: false, nup: 1, copies: 1, ...printDefaults },
    notificationPrefs: { soundEnabled: true, desktopPush: true, orderAlerts: true, faultAlerts: true, ...notificationPrefs },
    updatedAt: row.updated_at || null
  }
}

function updateShopSettings(db, state, shop, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const cur = getShopSettings(db, shop)
  if (payload?.expectedVersion !== undefined) {
    check(Number(payload.expectedVersion) === cur.version, 'Settings modified in another tab/device. Reload latest settings.', 409)
  }
  const automationMode = payload?.automationMode !== undefined
    ? (['AUTO', 'MANUAL'].includes(String(payload.automationMode).toUpperCase()) ? String(payload.automationMode).toUpperCase() : check(false, 'automationMode must be AUTO or MANUAL.'))
    : cur.automationMode
  const acceptingOrders = payload?.acceptingOrders !== undefined ? !!payload.acceptingOrders : cur.acceptingOrders
  const printDefaults = { ...cur.printDefaults, ...(payload?.printDefaults || {}) }
  const notificationPrefs = { ...cur.notificationPrefs, ...(payload?.notificationPrefs || {}) }
  const hoursJson = payload?.hours ? JSON.stringify(payload.hours) : (cur.hours ? JSON.stringify(cur.hours) : '')
  const nextVer = cur.version + 1

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO shop_settings(shop_id,version,automation_mode,accepting_orders,hours_json,print_defaults_json,notification_prefs_json,updated_by,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET
        version=excluded.version,
        automation_mode=excluded.automation_mode,
        accepting_orders=excluded.accepting_orders,
        hours_json=excluded.hours_json,
        print_defaults_json=excluded.print_defaults_json,
        notification_prefs_json=excluded.notification_prefs_json,
        updated_by=excluded.updated_by,
        updated_at=excluded.updated_at
    `).run(shop.id, nextVer, automationMode, acceptingOrders ? 1 : 0, hoursJson, JSON.stringify(printDefaults), JSON.stringify(notificationPrefs), actorCtx.actor, t)

    shop.automationMode = automationMode
    shop.acceptingOrders = acceptingOrders
    if (payload?.notice !== undefined) shop.notice = String(payload.notice).slice(0, 150)
    if (payload?.hours) shop.hours = payload.hours

    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.settings_update',
      targetType: 'shop', targetId: shop.id, reason: payload?.reason || `Updated shop settings (v${nextVer})`,
      before: { automationMode: cur.automationMode, acceptingOrders: cur.acceptingOrders, version: cur.version },
      after: { automationMode, acceptingOrders, version: nextVer }, createdAt: t
    })
    emitShopNotification(db, shop.id, {
      eventId: `evt_set_${shop.id}_${nextVer}`,
      type: 'settings.updated',
      aggregateId: shop.id,
      payload: { version: nextVer, automationMode, acceptingOrders },
      nowFn: () => t
    })
    return getShopSettings(db, shop)
  })
}

function getNormalizedPrinters(db, shop) {
  const rows = db.prepare('SELECT * FROM printer_settings WHERE shop_id=?').all(shop.id)
  const map = new Map(rows.map(r => [r.printer_index, r]))
  return (shop.printers || []).map((p, idx) => {
    const r = map.get(idx)
    let caps = p.capabilities || {}
    try { if (r?.capabilities_json) caps = JSON.parse(r.capabilities_json) } catch {}
    let paperSizes = ['A4']
    try { if (r?.paper_sizes_json) paperSizes = JSON.parse(r.paper_sizes_json) } catch {}
    let allowedNup = [1, 2, 4, 8]
    try { if (r?.allowed_nup_json) allowedNup = JSON.parse(r.allowed_nup_json) } catch {}
    const allowDuplex = r ? !!r.allow_duplex : (p.allowDuplex !== undefined ? !!p.allowDuplex : !!shop.duplex)
    return {
      printerId: r?.id || `${shop.id}_prn_${idx}`,
      index: idx,
      version: r?.version || p.version || 1,
      displayName: r?.display_name || p.name,
      queueIdentity: p.name,
      physicalDevice: p.physicalName || 'Unmapped / Local',
      enabled: r ? !!r.enabled : !!p.active,
      active: r ? !!r.enabled : !!p.active,
      role: r?.role || p.role || 'Both',
      mode: r ? (r.allow_color ? 'Both' : 'B&W') : (p.mode || 'Both'),
      allowColor: r ? !!r.allow_color : p.mode === 'Both',
      allowDuplex,
      paperSizes,
      defaultPaper: r?.default_paper || 'A4',
      allowedNup,
      setupSeconds: Number(r?.setup_seconds ?? p.setupSeconds ?? 5),
      postJobDelaySeconds: Number(r?.post_job_delay_seconds ?? p.postJobDelaySeconds ?? 10),
      bwSidesPerMinute: Number(r?.bw_sides_per_min ?? p.bwSidesPerMinute ?? 12),
      colorSidesPerMinute: Number(r?.color_sides_per_min ?? p.colorSidesPerMinute ?? 6),
      capabilities: { color: p.mode === 'Both' ? 'SUPPORTED' : 'UNSUPPORTED', autoDuplex: caps.autoDuplex || (shop.duplex ? 'UNKNOWN' : 'UNSUPPORTED'), paperSizes, ...caps },
      nextEligibleAt: Math.max(Number(r?.next_eligible_at || 0), Number(p.nextEligibleAt || 0)),
      status: p.job ? 'Printing' : p.walkEnd > Date.now() ? 'Walk-in' : (r ? r.enabled : p.active) ? 'Idle' : 'Disabled'
    }
  })
}

function updatePrinterSettings(db, state, shop, printerIndex, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const idx = Number(printerIndex)
  const p = shop.printers?.[idx]
  check(p && Number.isInteger(idx), 'Printer not found.', 404)
  const list = getNormalizedPrinters(db, shop)
  const cur = list[idx]
  if (payload?.expectedVersion !== undefined) {
    check(Number(payload.expectedVersion) === cur.version, 'Printer settings modified elsewhere. Reload latest.', 409)
  }

  const displayName = String(payload?.displayName || cur.displayName).trim().slice(0, 60)
  check(displayName.length >= 2, 'Printer display name is required.')
  const enabled = payload?.enabled !== undefined ? !!payload.enabled : cur.enabled
  const role = ['Both', 'Online', 'Walk-in'].includes(payload?.role) ? payload.role : cur.role
  const allowColor = payload?.allowColor !== undefined ? !!payload.allowColor : cur.allowColor
  const allowDuplex = payload?.allowDuplex !== undefined ? !!payload.allowDuplex : cur.allowDuplex
  if (allowDuplex && payload?.capabilities?.autoDuplex === 'UNSUPPORTED') {
    throw Object.assign(Error('Hardware capabilities report auto-duplex is unsupported on this device.'), { status: 422 })
  }
  if (allowDuplex && cur.capabilities?.autoDuplex === 'UNSUPPORTED' && payload?.allowDuplex === true && !payload?.forceDuplexCapabilityOverride) {
    throw Object.assign(Error('Printer hardware reports duplex unsupported; enable/verify driver duplex capability before turning on duplex.'), { status: 422 })
  }
  const setupSeconds = Number(payload?.setupSeconds ?? cur.setupSeconds)
  const rawDelay = payload?.postJobDelaySeconds
  const postJobDelaySeconds = Number(rawDelay ?? cur.postJobDelaySeconds)
  const bwSidesPerMin = Number(payload?.bwSidesPerMinute ?? cur.bwSidesPerMinute)
  const colorSidesPerMin = Number(payload?.colorSidesPerMinute ?? cur.colorSidesPerMinute)
  check(Number.isInteger(setupSeconds) && setupSeconds >= 0 && setupSeconds <= 120, 'setupSeconds must be 0–120.')
  if (rawDelay !== undefined) {
    check(Number.isInteger(postJobDelaySeconds) && postJobDelaySeconds >= 0 && postJobDelaySeconds <= 60, 'postJobDelaySeconds must be 0–60.')
  } else {
    check(Number.isInteger(postJobDelaySeconds) && postJobDelaySeconds >= 0 && postJobDelaySeconds <= 120, 'postJobDelaySeconds invalid.')
  }
  check(Number.isInteger(bwSidesPerMin) && bwSidesPerMin >= 1 && bwSidesPerMin <= 500, 'bwSidesPerMinute must be 1–500.')
  check(Number.isInteger(colorSidesPerMin) && colorSidesPerMin >= 1 && colorSidesPerMin <= 500, 'colorSidesPerMinute must be 1–500.')

  const allowedNup = Array.isArray(payload?.allowedNup) ? payload.allowedNup.map(Number).filter(n => [1, 2, 4, 8].includes(n)) : cur.allowedNup
  check(allowedNup.length > 0, 'Select at least one allowed N-up mode (1, 2, 4, 8).')

  const nextVer = cur.version + 1
  const rowId = cur.printerId

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO printer_settings(
        id,shop_id,printer_index,display_name,enabled,role,allow_color,allow_duplex,
        paper_sizes_json,default_paper,allowed_nup_json,setup_seconds,post_job_delay_seconds,
        bw_sides_per_min,color_sides_per_min,capabilities_json,next_eligible_at,version,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id, printer_index) DO UPDATE SET
        display_name=excluded.display_name,
        enabled=excluded.enabled,
        role=excluded.role,
        allow_color=excluded.allow_color,
        allow_duplex=excluded.allow_duplex,
        allowed_nup_json=excluded.allowed_nup_json,
        setup_seconds=excluded.setup_seconds,
        post_job_delay_seconds=excluded.post_job_delay_seconds,
        bw_sides_per_min=excluded.bw_sides_per_min,
        color_sides_per_min=excluded.color_sides_per_min,
        version=excluded.version,
        updated_at=excluded.updated_at
    `).run(
      rowId, shop.id, idx, displayName, enabled ? 1 : 0, role, allowColor ? 1 : 0, allowDuplex ? 1 : 0,
      JSON.stringify(cur.paperSizes), cur.defaultPaper, JSON.stringify(allowedNup),
      setupSeconds, postJobDelaySeconds, bwSidesPerMin, colorSidesPerMin,
      JSON.stringify(cur.capabilities), cur.nextEligibleAt || 0, nextVer, t
    )

    p.name = displayName
    p.active = enabled
    p.role = role
    p.mode = allowColor ? 'Both' : 'B&W'
    p.allowDuplex = allowDuplex
    p.setupSeconds = setupSeconds
    p.postJobDelaySeconds = postJobDelaySeconds
    p.bwSidesPerMinute = bwSidesPerMin
    p.colorSidesPerMinute = colorSidesPerMin
    p.version = nextVer

    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'printer.settings_update',
      targetType: 'printer', targetId: `${shop.id}:${idx}`, reason: payload?.reason || `Updated printer ${idx} settings (v${nextVer})`,
      before: { enabled: cur.enabled, allowDuplex: cur.allowDuplex, postJobDelaySeconds: cur.postJobDelaySeconds, version: cur.version },
      after: { enabled, allowDuplex, postJobDelaySeconds, version: nextVer }, createdAt: t
    })
    return getNormalizedPrinters(db, shop)[idx]
  })
}

function emitShopNotification(db, shopId, { eventId, type, aggregateId = '', payload = {}, nowFn = Date.now }) {
  const t = nowFn()
  const eid = String(eventId || ('notif_' + crypto.randomBytes(8).toString('hex')))
  const existing = db.prepare('SELECT * FROM shop_notifications WHERE event_id=?').get(eid)
  if (existing) return existing
  const seq = Number(db.prepare('SELECT COALESCE(MAX(seq),0) AS mx FROM shop_notifications WHERE shop_id=?').get(shopId)?.mx || 0) + 1
  db.prepare(`
    INSERT OR IGNORE INTO shop_notifications(event_id,shop_id,seq,type,aggregate_id,payload_json,created_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(eid, shopId, seq, String(type || 'order.updated'), String(aggregateId), JSON.stringify(payload), t)
  const record = { eventId: eid, shopId, seq, type, aggregateId, payload, readAt: null, createdAt: t }
  const set = shopNotificationListeners.get(shopId)
  if (set) {
    for (const fn of set) {
      try { fn(record) } catch {}
    }
  }
  return record
}

function subscribeShopNotifications(shopId, fn) {
  if (!shopNotificationListeners.has(shopId)) shopNotificationListeners.set(shopId, new Set())
  shopNotificationListeners.get(shopId).add(fn)
  return () => shopNotificationListeners.get(shopId)?.delete(fn)
}

function listShopNotifications(db, shopId, afterSeq = 0, limit = 50) {
  const rows = db.prepare('SELECT * FROM shop_notifications WHERE shop_id=? AND seq>? ORDER BY seq DESC LIMIT ?').all(shopId, Number(afterSeq || 0), Math.min(100, Math.max(1, Number(limit || 50))))
  const unreadCount = Number(db.prepare('SELECT COUNT(*) AS c FROM shop_notifications WHERE shop_id=? AND read_at IS NULL').get(shopId)?.c || 0)
  const latestSeq = Number(db.prepare('SELECT COALESCE(MAX(seq),0) AS mx FROM shop_notifications WHERE shop_id=?').get(shopId)?.mx || 0)
  return {
    shopId,
    unreadCount,
    latestSeq,
    notifications: rows.map(r => ({
      eventId: r.event_id,
      shopId: r.shop_id,
      seq: r.seq,
      type: r.type,
      aggregateId: r.aggregate_id,
      payload: (() => { try { return JSON.parse(r.payload_json || '{}') } catch { return {} } })(),
      readAt: r.read_at || null,
      readBy: r.read_by || '',
      createdAt: r.created_at
    }))
  }
}

function markShopNotificationRead(db, shopId, eventId, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  db.prepare('UPDATE shop_notifications SET read_at=COALESCE(read_at,?), read_by=? WHERE shop_id=? AND event_id=?')
    .run(t, actorCtx.actor, shopId, eventId)
  return { ok: true, eventId, readAt: t }
}

function savePushSubscription(db, shopId, actorCtx, payload, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const endpoint = String(payload?.endpoint || '').trim()
  check(endpoint.startsWith('https://') || endpoint.startsWith('http://localhost') || endpoint.startsWith('http://127.0.0.1'), 'Push endpoint must use HTTPS.')
  const id = 'psub_' + crypto.createHash('sha256').update(`${shopId}:${endpoint}`).digest('hex').slice(0, 16)
  db.prepare(`
    INSERT INTO push_subscriptions(id,shop_id,actor,endpoint,keys_json,user_agent,active,created_at,revoked_at)
    VALUES(?,?,?,?,?,?,1,?,NULL)
    ON CONFLICT(id) DO UPDATE SET active=1, keys_json=excluded.keys_json, revoked_at=NULL
  `).run(id, shopId, actorCtx.actor, endpoint, JSON.stringify(payload?.keys || {}), String(payload?.userAgent || '').slice(0, 120), t)
  return { id, active: true }
}

function deletePushSubscription(db, shopId, endpoint, nowFn = Date.now) {
  db.prepare('UPDATE push_subscriptions SET active=0, revoked_at=? WHERE shop_id=? AND endpoint=?').run(nowFn(), shopId, String(endpoint || ''))
  return { ok: true }
}

function allocateDisplayNumber(db, shopId, nowFn = Date.now) {
  const t = nowFn()
  return withTx(db, () => {
    const row = db.prepare('SELECT next_number FROM shop_display_sequences WHERE shop_id=?').get(shopId)
    const seq = row ? Number(row.next_number) : 1
    db.prepare(`
      INSERT INTO shop_display_sequences(shop_id,next_number,updated_at) VALUES(?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET next_number=?, updated_at=?
    `).run(shopId, seq + 1, t, seq + 1, t)
    return String(seq).padStart(4, '0')
  })
}

function getSortingSettings(db, shopId) {
  const r = db.prepare('SELECT * FROM shop_sorting_settings WHERE shop_id=?').get(shopId)
  return {
    shopId,
    smartMarkEnabled: r ? !!r.smartmark_enabled : true,
    styleVersion: r ? Number(r.smartmark_style_version || 1) : 1,
    sortConfirmRequired: r ? !!r.sort_confirm_required : false,
    bins: (() => { try { return JSON.parse(r?.bins_json || '[]') } catch { return [] } })(),
    version: r ? Number(r.version || 1) : 1,
    extraIdentificationSheetsAllowed: false
  }
}

function updateSortingSettings(db, shopId, payload, actorCtx, nowFn = Date.now) {
  requireOwner(actorCtx)
  check(!payload?.coverSheet && !payload?.identificationSheet && payload?.mode !== 'identification_sheet', 'Identification cover sheets are removed; zero extra paper is permitted.', 400)
  const cur = getSortingSettings(db, shopId)
  if (payload?.expectedVersion !== undefined) {
    check(Number(payload.expectedVersion) === cur.version, 'Sorting settings modified elsewhere. Reload.', 409)
  }
  const enabled = payload?.smartMarkEnabled !== undefined ? !!payload.smartMarkEnabled : cur.smartMarkEnabled
  const confirmReq = payload?.sortConfirmRequired !== undefined ? !!payload.sortConfirmRequired : cur.sortConfirmRequired
  const bins = Array.isArray(payload?.bins) ? payload.bins.map(b => String(b).trim().slice(0, 24)).filter(Boolean).slice(0, 50) : cur.bins
  const nextVer = cur.version + 1
  const t = nowFn()
  db.prepare(`
    INSERT INTO shop_sorting_settings(shop_id,smartmark_enabled,smartmark_style_version,sort_confirm_required,bins_json,updated_at,version)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(shop_id) DO UPDATE SET
      smartmark_enabled=excluded.smartmark_enabled,
      sort_confirm_required=excluded.sort_confirm_required,
      bins_json=excluded.bins_json,
      updated_at=excluded.updated_at,
      version=excluded.version
  `).run(shopId, enabled ? 1 : 0, 1, confirmReq ? 1 : 0, JSON.stringify(bins), t, nextVer)
  recordAudit(db, { role: actorCtx.role, actor: actorCtx.actor, action: 'sorting_settings_update', targetType: 'shop', targetId: shopId, shopId, detail: { enabled, confirmReq, version: nextVer }, createdAt: t })
  return getSortingSettings(db, shopId)
}

function createOrderBundles(db, order, nowFn = Date.now) {
  if (!db || !order || !Array.isArray(order.groups)) return []
  const t = nowFn()
  const total = order.groups.length
  const dn = order.displayNumber || allocateDisplayNumber(db, order.shop, nowFn)
  order.displayNumber = dn
  const sortCfg = getSortingSettings(db, order.shop)
  const consent = !!order.markConsent
  const ins = db.prepare(`
    INSERT OR IGNORE INTO order_bundles(bundle_id,shop_id,order_id,group_index,group_ref,attempt_no,printer_index,expected_sides,expected_sheets,mark_status,mark_reason,sort_status,bin_id,version,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `)
  const created = []
  for (const [idx, g] of order.groups.entries()) {
    const groupRef = formatBundleRef(dn, idx, total)
    g.groupRef = groupRef
    const mf = g.manifest || computeGroupManifest({ ...g, files: (g.files || []).map(f => ({ ...f, pages: Array.isArray(f.pages) ? f.pages : [1] })) })
    const bid = `bnd_${order.id}_${idx}`
    const mStatus = (!sortCfg.smartMarkEnabled) ? 'SKIPPED_POLICY' : (g.cleanPrint || !consent) ? 'SKIPPED_CLEAN' : 'PENDING_RENDER'
    ins.run(bid, order.shop, order.id, idx, groupRef, 1, g.printer ?? null, mf.printedSides || 0, mf.physicalSheetsPlanned || 0, mStatus, '', 'AWAITING_SORT', '', 1, t)
    created.push({ bundleId: bid, groupRef, groupIndex: idx, expectedSides: mf.printedSides, expectedSheets: mf.physicalSheetsPlanned, markStatus: mStatus })
  }
  return created
}

function listOrderBundles(db, shopId, orderId) {
  return db.prepare('SELECT * FROM order_bundles WHERE shop_id=? AND order_id=? ORDER BY group_index ASC').all(shopId, orderId).map(r => ({
    bundleId: r.bundle_id,
    shopId: r.shop_id,
    orderId: r.order_id,
    groupIndex: r.group_index,
    groupRef: r.group_ref,
    attemptNo: r.attempt_no,
    printerIndex: r.printer_index,
    expectedSides: r.expected_sides,
    expectedSheets: r.expected_sheets,
    observedSides: r.observed_sides,
    observedSheets: r.observed_sheets,
    markStatus: r.mark_status,
    markReason: r.mark_reason,
    sortStatus: r.sort_status,
    binId: r.bin_id,
    version: r.version,
    confirmedBy: r.confirmed_by,
    confirmedAt: r.confirmed_at
  }))
}

function confirmBundleSorted(db, shopId, bundleId, actorCtx, payload, nowFn = Date.now) {
  const row = db.prepare('SELECT * FROM order_bundles WHERE bundle_id=? AND shop_id=?').get(bundleId, shopId)
  check(row, 'Bundle not found.', 404)
  if (payload?.expectedVersion !== undefined) {
    check(Number(payload.expectedVersion) === Number(row.version), 'Bundle state modified elsewhere. Refresh.', 409)
  }
  const t = nowFn()
  const obsSides = payload?.observedSides !== undefined ? Number(payload.observedSides) : (row.observed_sides ?? row.expected_sides)
  const obsSheets = payload?.observedSheets !== undefined ? Number(payload.observed_sheets ?? row.expected_sheets) : (row.observed_sheets ?? row.expected_sheets)
  const nextVer = Number(row.version) + 1
  db.prepare(`
    UPDATE order_bundles SET sort_status='SORTED', observed_sides=?, observed_sheets=?, confirmed_by=?, confirmed_at=?, version=?
    WHERE bundle_id=? AND shop_id=?
  `).run(obsSides, obsSheets, actorCtx.actor, t, nextVer, bundleId, shopId)
  recordAudit(db, { role: actorCtx.role, actor: actorCtx.actor, action: 'bundle_confirm_sorted', targetType: 'order_bundle', targetId: bundleId, shopId, detail: { groupRef: row.group_ref, obsSides, obsSheets }, createdAt: t })
  return listOrderBundles(db, shopId, row.order_id).find(b => b.bundleId === bundleId)
}

function assignBundleBin(db, shopId, bundleId, actorCtx, binId, nowFn = Date.now) {
  const row = db.prepare('SELECT * FROM order_bundles WHERE bundle_id=? AND shop_id=?').get(bundleId, shopId)
  check(row, 'Bundle not found.', 404)
  const cleanBin = String(binId || '').trim().slice(0, 24)
  check(cleanBin.length >= 1, 'Bin label is required.')
  const nextVer = Number(row.version) + 1
  const t = nowFn()
  db.prepare('UPDATE order_bundles SET bin_id=?, version=? WHERE bundle_id=? AND shop_id=?').run(cleanBin, nextVer, bundleId, shopId)
  recordAudit(db, { role: actorCtx.role, actor: actorCtx.actor, action: 'bundle_assign_bin', targetType: 'order_bundle', targetId: bundleId, shopId, detail: { groupRef: row.group_ref, binId: cleanBin }, createdAt: t })
  return listOrderBundles(db, shopId, row.order_id).find(b => b.bundleId === bundleId)
}

module.exports = {
  getPortableAgentZip,
  resolveShopActor,
  requireShopActor,
  requireOwner,
  shopLifecycle,
  recordRateVersion,
  getShopOverview,
  getShopOrders,
  getShopDevices,
  getShopPrinters,
  runPrinterTestPage,
  getShopReports,
  storeKycEvidenceFile,
  readKycEvidenceDecrypted,
  getMerchantKyc,
  submitMerchantKyc,
  applyKycWebhookUpdate,
  getOwnerPaymentsLedger,
  ingestOfflineEvent,
  markOfflineSalePaid,
  listOfflineEvents,
  listShopTeam,
  inviteEmployee,
  acceptEmployeeInvite,
  setEmployeePermissions,
  revokeEmployee,
  requestDiscretionaryRefund,
  listShopRefunds,
  getMerchantWithdrawalSummary,
  quoteMerchantWithdrawal,
  requestVerifiedOwnerWithdrawal,
  requestWithdrawal,
  listWithdrawals,
  getAgentCountersSnapshot,
  recordAgentTelemetryBatch,
  aggregateCanonicalPaper,
  getShopSettings,
  updateShopSettings,
  getNormalizedPrinters,
  updatePrinterSettings,
  emitShopNotification,
  subscribeShopNotifications,
  listShopNotifications,
  markShopNotificationRead,
  savePushSubscription,
  deletePushSubscription,
  allocateDisplayNumber,
  getSortingSettings,
  updateSortingSettings,
  createOrderBundles,
  listOrderBundles,
  confirmBundleSorted,
  assignBundleBin
}
