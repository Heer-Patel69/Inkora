const crypto = require('node:crypto')
const commerce = require('./commerce')
const { withTx, recordAudit } = require('./migrations')
const { layoutHash } = require('./print-layout')

const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex')

function getPublicShop(state, slug, publicShopFn, openFn) {
  const s = (state.shops || []).find(x => x.id === slug)
  check(s && !s.banned, 'Shop not found.', 404)
  const pub = publicShopFn(s)
  return {
    ...pub,
    slug: s.id,
    stableQrUrl: '/qr?shop=' + encodeURIComponent(s.id),
    stableOrderPath: '/s/' + s.id,
    rateVersion: s.rateVersion || 1,
    policies: {
      version: '2026-12-14',
      maxGroupMb: 100,
      unpaidUploadExpiryMinutes: 30,
      noStartTimeoutMinutes: 15,
      pickupWindowDays: 3,
      voluntaryCancelBeforeStart: 'Full eligible refund (fee deduction pending review)',
      noDiscretionaryCancelAfterStart: true
    },
    availableForOrdering: openFn(s)
  }
}

function createOrUpdateGuestSession(db, user, sid, payload, nowFn = Date.now) {
  const t = nowFn()
  const name = String(payload?.name || '').trim()
  const mobile = String(payload?.mobile || '').trim()
  check(name.length >= 2 && name.length <= 70, 'Enter a guest name (2–70 characters).')
  check(/^[6-9]\d{9}$/.test(mobile), 'Enter a valid 10-digit Indian mobile number.')
  const id = 'gs_' + crypto.randomBytes(10).toString('hex')
  const expiresAt = t + 30 * 86400000
  user.phone = mobile
  user.guestName = name
  user.guestSessionId = id
  db.prepare(`
    INSERT INTO guest_sessions(id,sid,display_name,mobile_unverified,consent_at,forgotten_at,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(id, sid, name, mobile, t, null, expiresAt, t)
  return {
    guestSessionId: id,
    name,
    maskedMobile: '••••••' + mobile.slice(-4),
    unverified: true,
    remembered: !!payload.remember,
    expiresAt
  }
}

function forgetGuestSession(db, user, sid, nowFn = Date.now) {
  const t = nowFn()
  db.prepare('UPDATE guest_sessions SET forgotten_at=? WHERE sid=? AND forgotten_at IS NULL').run(t, sid)
  delete user.phone
  delete user.guestName
  delete user.guestSessionId
  return { forgotten: true }
}

function initiateUpload(db, state, sid, payload, openFn, nowFn = Date.now) {
  const t = nowFn()
  const shopId = String(payload?.shopId || payload?.shop_id || payload?.shop || '')
  const s = (state.shops || []).find(x => x.id === shopId)
  check(s && openFn(s), 'Shop is currently offline or unavailable for uploads.', 400)
  const filename = String(payload?.filename || payload?.group_id || 'document.pdf').slice(0, 120)
  const mime = String(payload?.mime || 'application/pdf').toLowerCase()
  const sizeBytes = Number(payload?.sizeBytes ?? payload?.size ?? 0)
  check(['application/pdf', 'image/jpeg', 'image/png'].includes(mime), 'Unsupported format. Use PDF, JPG or PNG.')
  check(Number.isSafeInteger(sizeBytes) && sizeBytes > 0 && sizeBytes <= 100000000, 'File must be between 1 byte and 100 MB.')

  const uploadId = 'upl_' + crypto.randomBytes(10).toString('hex')
  const expiresAt = t + 30 * 60000
  db.prepare(`
    INSERT INTO upload_sessions(id,sid,shop_id,asset_id,filename,mime,size_bytes,sha256,pages,status,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(uploadId, sid, s.id, null, filename, mime, sizeBytes, null, null, 'Initiated', expiresAt, t)

  return {
    uploadId,
    shopId: s.id,
    uploadUrl: `/v1/uploads/${uploadId}/complete`,
    maxGroupBytes: 100000000,
    expiresAt
  }
}

async function completeUpload(db, state, sid, uploadId, buf, parseFileFn, storeFn, openFn, nowFn = Date.now) {
  const t = nowFn()
  const row = db.prepare('SELECT * FROM upload_sessions WHERE id=? AND sid=?').get(uploadId, sid)
  check(row, 'Upload session not found.', 404)
  check(row.status === 'Initiated', 'Upload session already completed.', 409)
  check(row.expires_at > t, 'Upload session expired (30 minutes). Start a new upload.', 400)
  const s = (state.shops || []).find(x => x.id === row.shop_id)
  check(s && openFn(s), 'Shop went offline; upload rejected.', 400)
  check(buf && buf.length > 0 && buf.length <= 100000000, 'File must be 1 byte to 100 MB.')

  const pages = await parseFileFn(buf)
  const digest = hash(buf)
  const assetId = storeFn(buf, s.id, sid, pages)
  db.prepare(`
    UPDATE upload_sessions SET asset_id=?, size_bytes=?, sha256=?, pages=?, status='Completed'
    WHERE id=?
  `).run(assetId, buf.length, digest, pages, uploadId)

  return { uploadId, assetId, pages, sizeBytes: buf.length, sha256: digest, expiresAt: t + 30 * 60000 }
}

function createOrderQuote(db, state, user, sid, payload, quoteFn, openFn, nowFn = Date.now) {
  const t = nowFn()
  const shopId = String(payload?.shopId || payload?.shop_id || payload?.shop || '')
  const m = (state.shops || []).find(x => x.id === shopId)
  check(m && openFn(m), 'Shop unavailable. Choose another shop.')
  check(payload?.policyAccepted !== false, 'Confirm pickup and temporary file policies before continuing.')

  const groups = quoteFn(m, payload.groups, sid)
  const breakdown = commerce.price(m, groups, state.orders, user.phone || 'guest', payload.coupon, t)
  const quoteId = 'oqt_' + crypto.randomBytes(10).toString('hex')
  const expiresAt = t + 10 * 60000
  const rateVersion = m.rateVersion || 1
  const snapshot = {
    shopId: m.id,
    rateVersion,
    pickupMinutes: payload.pickupMinutes ?? 0,
    instructions: String(payload.instructions ?? '').trim().slice(0, 200),
    groups: groups.map(({ cost, ...g }) => g)
  }
  check([0, 30, 60, 120].includes(snapshot.pickupMinutes), 'Invalid pickup preference.')

  const lHash = layoutHash(groups)
  const logicalPages = groups.reduce((n, g) => n + g.pages, 0)
  const physicalSheets = groups.reduce((n, g) => {
    const nup = Number(g.layout?.nup || 1)
    const perCopyPages = Math.round(g.pages / (g.copies || 1))
    const sides = Math.ceil(perCopyPages / nup)
    const sheetsPerCopy = g.duplex ? Math.ceil(sides / 2) : sides
    return n + sheetsPerCopy * (g.copies || 1)
  }, 0)

  db.prepare(`
    INSERT INTO order_quotes(id,sid,shop_id,rate_version,payload_json,subtotal_paise,fee_paise,discount_paise,amount_paise,policy_version,status,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(quoteId, sid, m.id, rateVersion, JSON.stringify(snapshot), breakdown.subtotal, breakdown.fee, breakdown.discount, breakdown.amount, '2026-12-14', 'Open', expiresAt, t)

  return {
    quoteId,
    shopId: m.id,
    rateVersion,
    ...breakdown,
    logicalPages,
    physicalSheets,
    layoutHash: lHash,
    currency: 'INR',
    policyVersion: '2026-12-14',
    expiresAt
  }
}

function createOrderFromQuote(db, state, user, sid, payload, quoteFn, openFn, compatibleFn, loadFn, nowFn = Date.now) {
  const t = nowFn()
  check(user.phone, 'Enter guest name and mobile first.', 401)
  const q = db.prepare('SELECT * FROM order_quotes WHERE id=? AND sid=?').get(payload?.quoteId, sid)
  check(q, 'Quote not found.', 404)
  check(q.status === 'Open', 'Quote already used.', 409)
  check(q.expires_at > t, 'Quote expired. Refresh summary.')

  const m = (state.shops || []).find(x => x.id === q.shop_id)
  check(m && openFn(m), 'Shop unavailable. Choose another shop.')
  check((m.rateVersion || 1) === q.rate_version, 'Shop pricing updated; refresh quote before checkout.', 409)

  const snap = JSON.parse(q.payload_json)
  // Re-validate assets & groups from server quote engine (never trust client tampered price/size)
  const groups = quoteFn(m, snap.groups, sid)
  const breakdown = commerce.price(m, groups, state.orders, user.phone, payload.coupon || '', t)
  check(breakdown.amount === q.amount_paise, 'Quote total changed; refresh summary.', 409)

  let delay = loadFn(m.id) + (m.wait || 1) * 60000
  for (const g of groups) {
    const free = Math.min(...m.printers.filter(p => compatibleFn(p, g.colour)).map(p => Math.max(0, (p.walkEnd || 0) + 2 * 60000 - t)))
    check(delay + free < 15 * 60000, 'Queue is full. Please choose another shop.')
    delay += g.pages * 4000
  }

  const orderId = crypto.randomBytes(5).toString('hex').toUpperCase()
  const trackToken = 'trk_' + crypto.randomBytes(24).toString('hex')
  const source = payload?.source === 'WhatsApp' || payload?.waToken ? 'WhatsApp' : payload?.source === 'QR' ? 'QR' : 'Web'
  check(!(source === 'WhatsApp' && String(payload?.paymentMethod || '').toLowerCase() === 'cash'), 'WhatsApp print orders require online payment only (Cash is disabled).')
  const lHash = layoutHash(groups)
  for (const g of groups) for (const f of g.files) state.assets[f.id].order = orderId

  const order = {
    id: orderId,
    sid,
    source,
    layoutHash: lHash,
    trackToken,
    phone: user.phone,
    guestName: user.guestName,
    contact: '••••••' + user.phone.slice(-4),
    request: payload.request || q.id,
    shop: m.id,
    rateVersion: q.rate_version,
    groups,
    pickupMinutes: snap.pickupMinutes,
    instructions: snap.instructions,
    ...breakdown,
    created: t,
    expires: t + 120000,
    status: 'Reserved'
  }
  state.orders.push(order)
  db.prepare("UPDATE order_quotes SET status='Used' WHERE id=?").run(q.id)
  if (payload?.waToken) {
    db.prepare('UPDATE whatsapp_checkout_tokens SET used_at=? WHERE token_hash=? AND shop_id=?')
      .run(t, hash(payload.waToken), m.id)
  }
  db.prepare('INSERT INTO policy_acceptances(id,sid,order_id,policy_version,accepted_at) VALUES(?,?,?,?,?)')
    .run('pol_' + crypto.randomBytes(8).toString('hex'), sid, orderId, q.policy_version, t)

  return {
    id: order.id,
    source: order.source,
    layoutHash: order.layoutHash,
    trackToken,
    status: order.status,
    amount: order.amount,
    expires: order.expires,
    groups: groups.map(({ cost, ...g }) => g)
  }
}

function recordOrderPayment(db, state, user, sid, orderId, payload, openFn, compatibleFn, nowFn = Date.now) {
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === orderId)
  check(o && o.sid === sid && user.phone, 'Customer order not found.', 403)

  const idemKey = String(payload?.idempotencyKey || `pay:${o.id}`)
  const existingAttempt = db.prepare('SELECT * FROM payment_attempts WHERE idempotency_key=?').get(idemKey)
  if (existingAttempt) {
    return {
      id: o.id,
      status: o.status,
      trackToken: o.trackToken,
      paymentStatus: existingAttempt.status,
      deduplicated: true,
      errorReason: existingAttempt.error_reason || null
    }
  }
  if (o.paid) {
    return { id: o.id, status: o.status, trackToken: o.trackToken, paymentStatus: 'Captured', deduplicated: true }
  }

  check(o.status === 'Reserved' && o.expires > t, 'Reservation expired. Upload again.')
  if (o.source === 'WhatsApp') check(payload?.paymentMethod !== 'Cash', 'WhatsApp orders require online payment only; cash payment is not allowed.')
  const m = (state.shops || []).find(x => x.id === o.shop)
  check(m && openFn(m) && o.groups.every(g => m.printers.some(p => compatibleFn(p, g.colour) && !(p.walkEnd > t + 13 * 60000))), 'Shop unavailable. No payment taken.')

  const attemptId = 'pay_' + crypto.randomBytes(8).toString('hex')
  if (payload?.simulateFailure === true) {
    db.prepare('INSERT INTO payment_attempts(id,order_id,idempotency_key,provider,amount_paise,status,error_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(attemptId, o.id, idemKey, 'demo_gateway', o.amount, 'Failed', 'Simulated gateway failure; no charge captured.', t, t)
    return {
      id: o.id,
      status: o.status,
      trackToken: o.trackToken,
      paymentStatus: 'Failed',
      errorReason: 'Simulated gateway failure; retry safely without duplicate charge.'
    }
  }

  o.paid = t
  o.status = 'Queued'
  o.code = String(crypto.randomInt(1000, 10000))
  o.trackToken ||= 'trk_' + crypto.randomBytes(24).toString('hex')

  db.prepare('INSERT INTO payment_attempts(id,order_id,idempotency_key,provider,amount_paise,status,error_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(attemptId, o.id, idemKey, 'demo_gateway', o.amount, 'Captured', null, t, t)

  return {
    id: o.id,
    status: o.status,
    code: o.code,
    trackToken: o.trackToken,
    paymentStatus: 'Captured',
    deduplicated: false
  }
}

function getOrderByTrackToken(db, state, token) {
  check(typeof token === 'string' && token.length >= 20, 'Invalid tracking token.', 403)
  const o = (state.orders || []).find(x => x.trackToken === token)
  check(o, 'Order tracking token not found or expired.', 404)
  const s = (state.shops || []).find(x => x.id === o.shop)
  const issues = db.prepare('SELECT id,kind,description,status,created_at FROM order_issues WHERE order_id=? ORDER BY created_at DESC').all(o.id)
  const attempts = db.prepare('SELECT id,status,error_reason,created_at FROM payment_attempts WHERE order_id=? ORDER BY created_at DESC').all(o.id)
  return {
    id: o.id,
    shopId: o.shop,
    shopName: s?.name || o.shop,
    shopAddress: s?.address || '',
    shopPin: s?.pin || '',
    status: o.status,
    reason: o.reason || '',
    amount: o.amount,
    subtotal: o.subtotal,
    fee: o.fee || 0,
    discount: o.discount || 0,
    rateVersion: o.rateVersion || 1,
    created: o.created,
    paid: o.paid || null,
    expires: o.expires,
    deadline: o.deadline || null,
    code: o.code || null,
    pickupMinutes: o.pickupMinutes || 0,
    instructions: o.instructions || '',
    groups: (o.groups || []).map(({ cost, files, ...g }) => ({
      ...g,
      fileCount: (files || []).length
    })),
    issues,
    paymentAttempts: attempts
  }
}

function cancelByTrackToken(state, token, cancelFn) {
  check(typeof token === 'string' && token.length >= 20, 'Invalid tracking token.', 403)
  const o = (state.orders || []).find(x => x.trackToken === token)
  check(o, 'Order not found.', 404)
  // Cannot cancel after printing starts (also protects 15-min timeout race!)
  check(['Reserved', 'Queued'].includes(o.status), 'Cannot cancel after printing starts.', 409)
  cancelFn(o, 'Cancelled before printing')
  return { id: o.id, status: o.status }
}

function reportIssueByTrackToken(db, state, token, payload, nowFn = Date.now) {
  const t = nowFn()
  check(typeof token === 'string' && token.length >= 20, 'Invalid tracking token.', 403)
  const o = (state.orders || []).find(x => x.trackToken === token)
  check(o, 'Order not found.', 404)
  const kind = ['quality_reprint', 'partial_failure', 'pickup_help', 'refund_inquiry'].includes(payload?.kind) ? payload.kind : 'quality_reprint'
  const description = String(payload?.description || payload?.message || '').trim()
  check(description.length >= 4 && description.length <= 1000, 'Describe the print issue (4–1000 characters).')
  const id = 'iss_' + crypto.randomBytes(8).toString('hex')
  db.prepare('INSERT INTO order_issues(id,order_id,shop_id,kind,description,status,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(id, o.id, o.shop, kind, description, 'Open', t)
  state.tickets.unshift({
    id,
    shop: o.shop,
    sid: o.sid,
    phone: o.phone,
    order: o.id,
    message: `[${kind}] ${description}`,
    status: 'Open'
  })
  recordAudit(db, {
    actor: 'guest_token', actorRole: 'guest', action: 'order.issue_reported',
    targetType: 'order', targetId: o.id, reason: kind, before: null, after: { issueId: id }, createdAt: t
  })
  return { id, orderId: o.id, kind, status: 'Open' }
}

module.exports = {
  getPublicShop,
  createOrUpdateGuestSession,
  forgetGuestSession,
  initiateUpload,
  completeUpload,
  createOrderQuote,
  createOrderFromQuote,
  recordOrderPayment,
  getOrderByTrackToken,
  cancelByTrackToken,
  reportIssueByTrackToken
}
