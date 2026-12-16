const crypto = require('node:crypto')
const commerce = require('./commerce')
const { withTx, recordAudit, emitEvent } = require('./migrations')
const { layoutHash, computeGroupManifest } = require('./print-layout')
const ownerService = require('./owner-service')
const catalogService = require('./catalog-service')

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

  const activeBytes = db.prepare(
    "SELECT COALESCE(SUM(size_bytes),0) AS s FROM upload_sessions WHERE sid=? AND shop_id=? AND status IN ('Initiated','Completed') AND expires_at>?"
  ).get(sid, s.id, t).s
  check(activeBytes + sizeBytes <= 100000000, 'Session upload group limit (100 MB) exceeded. Remove existing uploads or split your order.', 413)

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

  emitEvent(db, {
    aggregateType: 'document',
    aggregateId: assetId,
    eventType: 'document.validated',
    shopId: s.id,
    payload: { uploadId, assetId, pages, sizeBytes: buf.length, sha256: digest },
    createdAt: t
  })

  return { uploadId, assetId, pages, sizeBytes: buf.length, sha256: digest, expiresAt: t + 30 * 60000 }
}

function createOrderQuote(db, state, user, sid, payload, quoteFn, openFn, nowFn = Date.now) {
  const t = nowFn()
  const shopId = String(payload?.shopId || payload?.shop_id || payload?.shop || '')
  const m = (state.shops || []).find(x => x.id === shopId)
  check(m && openFn(m), 'Shop unavailable. Choose another shop.')
  check(payload?.policyAccepted !== false, 'Confirm pickup and temporary file policies before continuing.')

  const groups = quoteFn(m, payload.groups, sid)
  const merch = catalogService.validateAndPriceMerchandiseItems(db, m.id, payload.items || [])
  const breakdown = commerce.price(m, groups, state.orders, user.phone || 'guest', payload.coupon, t, { includeMerchantFee: true, merchandiseSubtotalPaise: merch.merchandiseSubtotalPaise })
  const quoteId = 'oqt_' + crypto.randomBytes(10).toString('hex')
  const expiresAt = t + 10 * 60000
  const rateVersion = m.rateVersion || 1
  const snapshot = {
    shopId: m.id,
    rateVersion,
    catalogRevision: merch.catalogRevision,
    markConsent: !!(payload?.markConsent || payload?.smartMarkConsent),
    pickupMinutes: payload.pickupMinutes ?? 0,
    instructions: String(payload.instructions ?? '').trim().slice(0, 200),
    groups: groups.map(({ cost, ...g }) => g),
    items: merch.items
  }
  check([0, 30, 60, 120].includes(snapshot.pickupMinutes), 'Invalid pickup preference.')

  const lHash = layoutHash(groups)
  let sourcePages = 0, placements = 0, printedSides = 0, physicalSheets = 0, colorSides = 0, bwSides = 0
  for (const g of groups) {
    const m = g.manifest || computeGroupManifest(g)
    sourcePages += m.sourcePages
    placements += m.placements
    printedSides += m.printedSides
    physicalSheets += m.physicalSheetsPlanned
    colorSides += m.colorSides
    bwSides += m.bwSides
  }
  const logicalPages = placements || groups.reduce((n, g) => n + g.pages, 0)

  db.prepare(`
    INSERT INTO order_quotes(id,sid,shop_id,rate_version,payload_json,subtotal_paise,fee_paise,discount_paise,amount_paise,merchant_fee_paise,fee_policy_version,policy_version,status,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(quoteId, sid, m.id, rateVersion, JSON.stringify(snapshot), breakdown.subtotal, breakdown.fee, breakdown.discount, breakdown.amount, breakdown.merchantFeePaise, breakdown.feePolicyVersion, '2026-12-14', 'Open', expiresAt, t)

  return {
    quoteId,
    shopId: m.id,
    rateVersion,
    ...breakdown,
    sourcePages,
    placements,
    logicalPages,
    printedSides,
    physicalSheets,
    colorSides,
    bwSides,
    items: merch.items,
    catalogRevision: merch.catalogRevision,
    billingUnit: m.billingUnit || 'LOGICAL_PLACEMENT',
    layoutVersion: 2,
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
  const merch = catalogService.validateAndPriceMerchandiseItems(db, m.id, snap.items || [])
  const breakdown = commerce.price(m, groups, state.orders, user.phone, payload.coupon || '', t, { includeMerchantFee: true, merchandiseSubtotalPaise: merch.merchandiseSubtotalPaise })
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

  const setRow = db.prepare('SELECT automation_mode FROM shop_settings WHERE shop_id=?').get(m.id)
  const modeSnapshot = setRow?.automation_mode === 'MANUAL' || m.automationMode === 'MANUAL' ? 'MANUAL' : 'AUTO'
  const initialStatus = modeSnapshot === 'MANUAL' ? 'PendingReview' : 'Reserved'

  const displayNumber = ownerService.allocateDisplayNumber(db, m.id, () => t)
  const markConsent = payload?.markConsent !== undefined ? !!payload.markConsent : !!snap.markConsent
  const order = {
    id: orderId,
    displayNumber,
    markConsent,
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
    modeSnapshot,
    groups,
    items: merch.items,
    pickupMinutes: snap.pickupMinutes,
    instructions: snap.instructions,
    ...breakdown,
    created: t,
    expires: t + (modeSnapshot === 'MANUAL' ? 10 * 60000 : 120000),
    reviewExpiresAt: modeSnapshot === 'MANUAL' ? t + 10 * 60000 : null,
    revision: 1,
    status: initialStatus
  }
  const merchLines = catalogService.reserveItemsForOrder(db, m.id, orderId, String(payload?.idempotencyKey || orderId), merch.items, order.expires, () => t)
  order.items = merchLines
  ownerService.createOrderBundles(db, order, () => t)
  state.orders.push(order)
  emitEvent(db, {
    aggregateType: 'order',
    aggregateId: orderId,
    eventType: modeSnapshot === 'MANUAL' ? 'order.review_required' : 'order.created',
    shopId: m.id,
    version: 1,
    payload: { orderId, source, modeSnapshot, amountPaise: breakdown.amount, merchantFeePaise: breakdown.merchantFeePaise, merchantPayablePaise: breakdown.merchantPayablePaise },
    createdAt: t
  })
  if (modeSnapshot === 'MANUAL') {
    const totals = groups.reduce((acc, g) => {
      const mInf = g.manifest || computeGroupManifest(g)
      acc.sourcePages += mInf.sourcePages
      acc.printedSides += mInf.printedSides
      acc.plannedSheets += mInf.physicalSheetsPlanned
      acc.bwSides += mInf.bwSides
      acc.colorSides += mInf.colorSides
      return acc
    }, { sourcePages: 0, printedSides: 0, plannedSheets: 0, bwSides: 0, colorSides: 0 })
    ownerService.emitShopNotification(db, m.id, {
      eventId: `notif_rev_${orderId}`,
      type: 'order.review_required',
      aggregateId: orderId,
      payload: {
        orderRef: orderId,
        source,
        paymentState: 'NOT_PAID',
        groupState: 'PENDING_REVIEW',
        ...totals,
        amountPaise: breakdown.amount,
        reviewExpiresAt: order.reviewExpiresAt
      },
      nowFn: () => t
    })
  }
  db.prepare("UPDATE order_quotes SET status='Used' WHERE id=?").run(q.id)
  if (payload?.waToken) {
    db.prepare('UPDATE whatsapp_checkout_tokens SET used_at=? WHERE token_hash=? AND shop_id=?')
      .run(t, hash(payload.waToken), m.id)
  }
  db.prepare('INSERT INTO policy_acceptances(id,sid,order_id,policy_version,accepted_at) VALUES(?,?,?,?,?)')
    .run('pol_' + crypto.randomBytes(8).toString('hex'), sid, orderId, q.policy_version, t)

  return {
    id: order.id,
    displayNumber: order.displayNumber,
    source: order.source,
    layoutHash: order.layoutHash,
    trackToken,
    status: order.status,
    amount: order.amount,
    printSubtotal: order.printSubtotal ?? order.subtotal,
    merchandiseSubtotal: order.merchandiseSubtotal || 0,
    items: order.items || [],
    expires: order.expires,
    groups: groups.map(({ cost, ...g }) => g)
  }
}

function recordOrderPayment(db, state, user, sid, orderId, payload, openFn, compatibleFn, integrations, nowFn = Date.now) {
  if (typeof integrations === 'function') { nowFn = integrations; integrations = null }
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === orderId)
  check(o && o.sid === sid && user.phone, 'Customer order not found.', 403)
  const isProd = String(process.env.INKORA_ENV || '').toLowerCase() === 'production'
  check(!(isProd && !integrations?.switches?.razorpay), 'Online checkout requires verified Razorpay payment in production.', 503)
  if (integrations?.switches?.razorpay) {
    const kyc = db.prepare('SELECT online_payments_ready, settlement_ready, status FROM merchant_kyc_profiles WHERE shop_id=?').get(o.shop)
    check(kyc && kyc.online_payments_ready === 1, 'Merchant KYC & Route activation required before accepting online payments.', 403)
  }

  const idemKey = String(payload?.idempotencyKey || `pay:${o.id}`)
  const existingAttempt = db.prepare('SELECT * FROM payment_attempts WHERE idempotency_key=?').get(idemKey)
  if (existingAttempt) {
    return {
      id: o.id,
      status: o.status,
      fulfillmentStatus: o.status,
      trackToken: o.trackToken,
      paymentStatus: existingAttempt.status === 'Captured' ? 'Paid' : existingAttempt.status,
      revision: o.revision || 1,
      deduplicated: true,
      errorReason: existingAttempt.error_reason || null
    }
  }
  if (o.paid) {
    return { id: o.id, status: o.status, fulfillmentStatus: o.status, trackToken: o.trackToken, paymentStatus: 'Paid', revision: o.revision || 1, deduplicated: true }
  }

  check(['Reserved', 'Approved'].includes(o.status) && o.expires > t, o.status === 'PendingReview' ? 'Waiting for shop owner review approval before payment.' : 'Reservation expired. Upload again.')
  if (o.source === 'WhatsApp') check(payload?.paymentMethod !== 'Cash', 'WhatsApp orders require online payment only; cash payment is not allowed.')
  if (payload?.testCapture === true) check(isProd === false, 'Test capture is strictly forbidden in production.', 403)
  const m = (state.shops || []).find(x => x.id === o.shop)
  check(m && openFn(m) && o.groups.every(g => m.printers.some(p => compatibleFn(p, g.colour) && !(p.walkEnd > t + 13 * 60000))), 'Shop unavailable. No payment taken.')

  const attemptId = 'pay_' + crypto.randomBytes(8).toString('hex')
  const merchantFeePaise = o.merchantFeePaise ?? Math.round((o.subtotal || o.amount) * 400 / 10000)
  const merchantPayablePaise = o.merchantPayablePaise ?? Math.max(0, o.amount - merchantFeePaise)
  const providerFeeEstPaise = Math.round(o.amount * 0.02 * 1.18)
  const routeEstPaise = Math.round(merchantPayablePaise * 0.0025 * 1.18)

  if (payload?.simulateFailure === true) {
    check(!isProd, 'Simulated failure path disabled in production.', 403)
    db.prepare('INSERT INTO payment_attempts(id,order_id,idempotency_key,provider,amount_paise,merchant_fee_paise,merchant_payable_paise,gateway_est_paise,route_est_paise,status,error_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(attemptId, o.id, idemKey, 'demo_gateway', o.amount, merchantFeePaise, merchantPayablePaise, providerFeeEstPaise, routeEstPaise, 'Failed', 'Simulated gateway failure; no charge captured.', t, t)
    return {
      id: o.id,
      status: o.status,
      fulfillmentStatus: o.status,
      trackToken: o.trackToken,
      paymentStatus: 'Failed',
      revision: o.revision || 1,
      errorReason: 'Simulated gateway failure; retry safely without duplicate charge.'
    }
  }

  return withTx(db, () => {
    o.paid = t
    o.status = 'Queued'
    o.revision = (o.revision || 1) + 1
    o.code = String(crypto.randomInt(1000, 10000))
    catalogService.confirmPaidAllocation(db, o.shop, o.id, () => t)
    if (db.prepare('SELECT COUNT(*) AS c FROM order_charge_lines WHERE order_id=?').get(o.id).c === 0) {
      db.prepare('INSERT INTO order_charge_lines(id,order_id,kind,label,amount_paise,refunded_paise,created_at) VALUES(?,?,?,?,?,?,?)')
        .run('chg_' + o.id + '_prt', o.id, 'print', 'Print service', o.printSubtotal ?? o.subtotal ?? o.amount, 0, t)
      if ((o.merchandiseSubtotal || 0) > 0) {
        db.prepare('INSERT INTO order_charge_lines(id,order_id,kind,label,amount_paise,refunded_paise,created_at) VALUES(?,?,?,?,?,?,?)')
          .run('chg_' + o.id + '_mrc', o.id, 'merchandise', 'Stationery items', o.merchandiseSubtotal, 0, t)
      }
    }
    o.trackToken ||= 'trk_' + crypto.randomBytes(24).toString('hex')
    o.merchantFeePaise = merchantFeePaise
    o.merchantPayablePaise = merchantPayablePaise

    db.prepare('INSERT INTO payment_attempts(id,order_id,idempotency_key,provider,amount_paise,merchant_fee_paise,merchant_payable_paise,gateway_est_paise,route_est_paise,status,error_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(attemptId, o.id, idemKey, integrations?.switches?.razorpay ? 'razorpay' : 'demo_gateway', o.amount, merchantFeePaise, merchantPayablePaise, providerFeeEstPaise, routeEstPaise, 'Captured', null, t, t)

    db.prepare(`
      INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('ldg_' + attemptId + '_gross', 'order_capture', 'credit', o.shop, o.id, null, merchantPayablePaise, 'INR', 'checkout', `order_payable:${o.id}`, 'Net merchant payable after 4% pending online fee', t)
    if (merchantFeePaise > 0) {
      db.prepare(`
        INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      `).run('ldg_' + attemptId + '_fee', 'platform_fee', 'credit', o.shop, o.id, null, merchantFeePaise, 'INR', 'checkout', `platform_fee:${o.id}`, 'PrintFlix 4% online merchant fee (pending approval)', t)
    }

    emitEvent(db, {
      aggregateType: 'payment',
      aggregateId: o.id,
      eventType: 'payment.captured',
      shopId: o.shop,
      version: o.revision,
      payload: { orderId: o.id, attemptId, amountPaise: o.amount, merchantFeePaise, merchantPayablePaise },
      createdAt: t
    })
    emitEvent(db, {
      aggregateType: 'order',
      aggregateId: o.id,
      eventType: 'order.queued',
      shopId: o.shop,
      version: o.revision,
      payload: { orderId: o.id, status: 'Queued' },
      createdAt: t
    })
    const nTotals = (o.groups || []).reduce((acc, g) => {
      const mInf = g.manifest || computeGroupManifest(g)
      acc.sourcePages += mInf.sourcePages
      acc.printedSides += mInf.printedSides
      acc.plannedSheets += mInf.physicalSheetsPlanned
      acc.bwSides += mInf.bwSides
      acc.colorSides += mInf.colorSides
      acc.copies += g.copies || 1
      acc.duplex = acc.duplex || !!g.duplex
      return acc
    }, { sourcePages: 0, printedSides: 0, plannedSheets: 0, bwSides: 0, colorSides: 0, copies: 0, duplex: false })
    ownerService.emitShopNotification(db, o.shop, {
      eventId: `notif_pay_${o.id}`,
      type: 'order.payment_confirmed',
      aggregateId: o.id,
      payload: {
        orderRef: o.id,
        source: o.source || 'Web',
        paymentState: payload?.testCapture ? 'CAPTURED_TEST' : 'CAPTURED',
        groupState: 'QUEUED',
        ...nTotals,
        merchandiseCount: (o.items || []).reduce((n, l) => n + Number(l.quantity || 0), 0),
        merchandiseSubtotalPaise: o.merchandiseSubtotal || 0,
        displayNumber: o.displayNumber || '',
        amountPaise: o.amount,
        test: !!payload?.testCapture
      },
      nowFn: () => t
    })

    return {
      id: o.id,
      status: o.status,
      fulfillmentStatus: o.status,
      paymentStatus: payload?.testCapture ? 'CAPTURED_TEST' : 'Paid',
      test: !!payload?.testCapture,
      revision: o.revision,
      code: o.code,
      trackToken: o.trackToken,
      merchantFeePaise,
      merchantPayablePaise,
      deduplicated: false
    }
  })
}

function getOrderByTrackToken(db, state, token) {
  check(typeof token === 'string' && token.length >= 20, 'Invalid tracking token.', 403)
  const o = (state.orders || []).find(x => x.trackToken === token)
  check(o, 'Order tracking token not found or expired.', 404)
  const s = (state.shops || []).find(x => x.id === o.shop)
  const issues = db.prepare('SELECT id,kind,description,status,created_at FROM order_issues WHERE order_id=? ORDER BY created_at DESC').all(o.id)
  const attempts = db.prepare('SELECT id,status,error_reason,created_at FROM payment_attempts WHERE order_id=? ORDER BY created_at DESC').all(o.id)
  const refunds = db.prepare('SELECT id,amount_paise,provider_status FROM order_refunds WHERE order_id=?').all(o.id)
  const refundedSum = refunds.reduce((s, r) => s + (r.amount_paise || 0), 0)
  const paymentStatus = o.status === 'Refunded' || refundedSum >= o.amount
    ? 'Refunded'
    : refundedSum > 0 || o.status === 'PartiallyRefunded'
      ? 'PartiallyRefunded'
      : o.paid || attempts.some(a => a.status === 'Captured')
        ? 'Paid'
        : attempts[0]?.status === 'Failed'
          ? 'Failed'
          : 'Pending'
  return {
    id: o.id,
    shopId: o.shop,
    shopName: s?.name || o.shop,
    shopAddress: s?.address || '',
    shopPin: s?.pin || '',
    status: o.status,
    fulfillmentStatus: o.status,
    paymentStatus,
    revision: o.revision || 1,
    reason: o.reason || '',
    amount: o.amount,
    subtotal: o.subtotal,
    fee: o.fee || 0,
    discount: o.discount || 0,
    merchantFeePaise: o.merchantFeePaise || 0,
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

function reviewManualOrder(db, state, shop, orderId, payload, actorCtx, cancelFn, nowFn = Date.now) {
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === orderId && x.shop === shop.id)
  check(o, 'Order not found for this shop.', 404)
  check(o.status === 'PendingReview', 'Order is not awaiting manual review.', 409)
  if (payload?.expectedRevision !== undefined) {
    check(Number(payload.expectedRevision) === (o.revision || 1), 'Order changed in another session. Reload order details.', 409)
  }
  const decision = String(payload?.decision || payload?.action || '').toLowerCase()
  check(['approve', 'reject'].includes(decision), 'Decision must be approve or reject.')
  if (o.reviewExpiresAt && o.reviewExpiresAt <= t) {
    cancelFn(o, 'Manual review expired (10 minutes)')
    throw err('Manual review window expired; customer was not charged.', 409)
  }

  return withTx(db, () => {
    if (decision === 'reject') {
      const reason = String(payload?.reason || 'Declined by shop owner').trim().slice(0, 200)
      cancelFn(o, reason)
      o.status = 'Rejected'
      o.revision = (o.revision || 1) + 1
      recordAudit(db, {
        actor: actorCtx.actor, actorRole: actorCtx.role, action: 'order.manual_reject',
        targetType: 'order', targetId: o.id, reason, after: { status: 'Rejected', revision: o.revision }, createdAt: t
      })
      ownerService.emitShopNotification(db, shop.id, {
        eventId: `notif_rej_${o.id}_${o.revision}`,
        type: 'order.rejected',
        aggregateId: o.id,
        payload: { orderRef: o.id, status: 'Rejected', reason },
        nowFn: () => t
      })
      return { id: o.id, status: 'Rejected', revision: o.revision }
    }

    o.status = 'Approved'
    o.revision = (o.revision || 1) + 1
    o.expires = Math.max(o.expires || 0, t + 15 * 60000)
    o.approvedAt = t
    o.approvedBy = actorCtx.actor
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'order.manual_approve',
      targetType: 'order', targetId: o.id, reason: payload?.reason || 'Manual review approved for customer checkout',
      after: { status: 'Approved', revision: o.revision, checkoutExpiresAt: o.expires }, createdAt: t
    })
    ownerService.emitShopNotification(db, shop.id, {
      eventId: `notif_app_${o.id}_${o.revision}`,
      type: 'order.approved',
      aggregateId: o.id,
      payload: { orderRef: o.id, status: 'Approved', paymentState: 'AWAITING_PAYMENT', amountPaise: o.amount },
      nowFn: () => t
    })
    return { id: o.id, status: 'Approved', revision: o.revision, checkoutExpiresAt: o.expires }
  })
}

function dispatchOrderGroup(db, state, shop, orderId, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === orderId && x.shop === shop.id)
  check(o, 'Order not found.', 404)
  check(o.paid && ['Queued', 'Printing'].includes(o.status), 'Only paid queued or printing orders can be prioritized.')
  o.next = true
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'order.dispatch_priority',
    targetType: 'order', targetId: o.id, reason: 'Owner prioritized next scheduler slot (FIFO & cooldown preserved)',
    after: { status: o.status, next: true }, createdAt: t
  })
  return { id: o.id, status: o.status, prioritized: true }
}

module.exports = {
  getPublicShop,
  createOrUpdateGuestSession,
  forgetGuestSession,
  initiateUpload,
  completeUpload,
  createOrderQuote,
  createOrderFromQuote,
  reviewManualOrder,
  dispatchOrderGroup,
  recordOrderPayment,
  getOrderByTrackToken,
  cancelByTrackToken,
  reportIssueByTrackToken
}
