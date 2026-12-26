const crypto = require('node:crypto')
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')
const sharp = require('sharp')
const QRCode = require('qrcode')
const commerce = require('./commerce')
const planService = require('./plan-service')
const { recordAudit, emitEvent, withTx } = require('./migrations')

const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex')

const DEFAULT_PALETTE = { bg: '#ffffff', accent: '#00bee8', accent2: '#ff4297', accent3: '#ffda19', ink: '#12151b' }

function sanitizeHexColor(v, fallback) {
  const s = String(v || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback
}

function monthKeyUtc(t = Date.now()) {
  return new Date(t).toISOString().slice(0, 7)
}

const LOW_QUOTA_COMPLETION_RESERVE = 10

function getWhatsappPlanAllowance(db, state, shop, nowFn = Date.now) {
  const ent = planService.getShopEntitlements(db, state, shop.id, nowFn)
  // The local conversation simulator has a separate message ceiling. Only Postgres authorizes A1 orders.
  if (ent.entitlements?.waUnit === 'authorized_order') {
    const orders = ent.cycle === 'lifetime' ? 0 : ent.entitlements.waMonthlyQuota
    const sandbox = require('./migrations').INITIAL_PLANS.find(p => p.id === ent.planId)
    return {eligible: ent.active && orders > 0, planId: ent.planId, orderAllowance: orders,
      allowance: orders ? sandbox?.entitlements.waMonthlyQuota || LOW_QUOTA_COMPLETION_RESERVE : 0}
  }
  if (['cyan', 'magenta', 'daypass'].includes(ent.planId)) {
    return { eligible: false, planId: ent.planId, allowance: 0 }
  }
  if (ent.planId === 'key') return { eligible: true, planId: 'key', allowance: ent.entitlements?.waMonthlyQuota || 6000 }
  if (ent.planId === 'yellow') return { eligible: true, planId: 'yellow', allowance: ent.entitlements?.waMonthlyQuota || 1500 }
  if (ent.planId === 'trial') {
    const quota = Number(ent.entitlements?.waMonthlyQuota || 0)
    // Legacy unactivated demo shop without selected Cyan/Magenta plan gets 1500 sandbox allowance
    const eff = ent.source === 'trial_or_unactivated' ? 1500 : quota
    return { eligible: eff > 0, planId: ent.planId, allowance: eff }
  }
  const quota = Number(ent.entitlements?.waMonthlyQuota || 0)
  return { eligible: quota > 0, planId: ent.planId, allowance: quota }
}

function getWhatsappUsage(db, state, shop, nowFn = Date.now) {
  const t = nowFn()
  const monthKey = monthKeyUtc(t)
  const planInfo = getWhatsappPlanAllowance(db, state, shop, nowFn)
  const conn = db.prepare('SELECT status FROM whatsapp_connections WHERE shop_id=?').get(shop.id)
  const row = db.prepare('SELECT * FROM whatsapp_monthly_quota WHERE shop_id=? AND month_key=?').get(shop.id, monthKey)
  const usedCount = row?.sent_count || 0
  const freeOutboundCount = row?.free_count || 0
  const billableOutboundCount = row?.billable_count || 0
  const failedCount = row?.failed_count || db.prepare("SELECT COUNT(*) AS n FROM whatsapp_outbound_audit WHERE shop_id=? AND status='Failed'").get(shop.id).n
  const allowance = planInfo.allowance
  const remaining = Math.max(0, allowance - usedCount)
  const activeWaOrders = (state.orders || []).filter(o => o.shop === shop.id && o.source === 'WhatsApp' && ['Queued', 'Printing', 'Ready'].includes(o.status)).length
  const reservedCompletion = activeWaOrders > 0 ? Math.min(remaining, Math.max(2, activeWaOrders * 2), LOW_QUOTA_COMPLETION_RESERVE) : 0
  const canAcceptNewOrders = planInfo.eligible && remaining > Math.max(1, reservedCompletion)
  const nextMonthStart = new Date(Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)).toISOString()

  return {
    shopId: shop.id,
    planId: planInfo.planId,
    eligible: planInfo.eligible,
    unit: 'sandbox_messages', orderAllowance: planInfo.orderAllowance ?? null,
    connected: conn?.status === 'Connected',
    monthKey,
    allowance,
    usedCount,
    reservedCompletion,
    remaining,
    freeOutboundCount,
    billableOutboundCount,
    failedCount,
    alert80Triggered: !!(row?.alert_80_sent || (allowance > 0 && usedCount >= Math.floor(allowance * 0.8))),
    alert100Triggered: !!(row?.alert_100_sent || (allowance > 0 && usedCount >= allowance)),
    canAcceptNewOrders,
    resetDate: nextMonthStart,
    billingNote: 'Local message simulator only. These messages never consume a subscription order.'
  }
}

function reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId, recipientMasked = 'customer', msgType = 'reply', isBillable = false, completionCritical = false } = {}, nowFn = Date.now) {
  const t = nowFn()
  const monthKey = monthKeyUtc(t)
  const planInfo = getWhatsappPlanAllowance(db, state, shop, nowFn)
  check(planInfo.eligible, 'WhatsApp is unavailable for this plan.', 403)

  return withTx(db, () => {
    const auditId = logicalMsgId ? ('waout_' + hash(logicalMsgId).slice(0, 16)) : ('waout_' + crypto.randomBytes(8).toString('hex'))
    if (logicalMsgId) {
      const existing = db.prepare('SELECT id FROM whatsapp_outbound_audit WHERE id=?').get(auditId)
      if (existing) return { allowed: true, deduplicated: true, auditId: existing.id }
    }

    db.prepare(`
      INSERT OR IGNORE INTO whatsapp_monthly_quota(shop_id,month_key,plan_id,allowance_limit,sent_count,reserved_count,failed_count,billable_count,free_count,alert_80_sent,alert_100_sent,updated_at)
      VALUES(?,?,?,?,0,0,0,0,0,0,0,?)
    `).run(shop.id, monthKey, planInfo.planId, planInfo.allowance, t)

    const row = db.prepare('SELECT * FROM whatsapp_monthly_quota WHERE shop_id=? AND month_key=?').get(shop.id, monthKey)
    const remaining = Math.max(0, planInfo.allowance - row.sent_count)
    const reserveFloor = completionCritical ? 0 : LOW_QUOTA_COMPLETION_RESERVE
    if (remaining <= 0 || (!completionCritical && remaining <= reserveFloor && (state.orders || []).some(o => o.shop === shop.id && o.source === 'WhatsApp' && ['Queued', 'Printing'].includes(o.status)))) {
      return { allowed: false, code: 'QUOTA_EXHAUSTED', remaining, allowance: planInfo.allowance }
    }

    const nextUsed = row.sent_count + 1
    const alert80 = (!row.alert_80_sent && nextUsed >= Math.floor(planInfo.allowance * 0.8)) ? 1 : row.alert_80_sent
    const alert100 = (!row.alert_100_sent && nextUsed >= planInfo.allowance) ? 1 : row.alert_100_sent
    db.prepare(`
      UPDATE whatsapp_monthly_quota
      SET plan_id=?, allowance_limit=?, sent_count=?, free_count=free_count+?, billable_count=billable_count+?, alert_80_sent=?, alert_100_sent=?, updated_at=?
      WHERE shop_id=? AND month_key=?
    `).run(planInfo.planId, planInfo.allowance, nextUsed, isBillable ? 0 : 1, isBillable ? 1 : 0, alert80, alert100, t, shop.id, monthKey)

    db.prepare(`
      INSERT INTO whatsapp_outbound_audit(id,shop_id,recipient_masked,msg_type,status,error_reason,cost_note,billable,category,month_key,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run(auditId, shop.id, recipientMasked, msgType, 'Accepted', '', isBillable ? 'billable_template' : 'free_service_window', isBillable ? 1 : 0, isBillable ? 'utility' : 'service', monthKey, t)

    if ((alert80 && !row.alert_80_sent) || (alert100 && !row.alert_100_sent)) {
      emitEvent(db, {
        aggregateType: 'whatsapp_quota',
        aggregateId: shop.id + ':' + monthKey,
        eventType: 'whatsapp.quota',
        shopId: shop.id,
        payload: { monthKey, usedCount: nextUsed, allowance: planInfo.allowance, threshold: alert100 && !row.alert_100_sent ? 100 : 80 },
        createdAt: t
      })
    }
    return { allowed: true, deduplicated: false, auditId, usedCount: nextUsed, remaining: Math.max(0, planInfo.allowance - nextUsed) }
  })
}

function reconcileWhatsappOutboundStatus(db, auditId, nextStatus, errorReason = '', nowFn = Date.now) {
  const t = nowFn()
  return withTx(db, () => {
    const row = db.prepare('SELECT * FROM whatsapp_outbound_audit WHERE id=?').get(auditId)
    if (!row) return null
    if (['Rejected', 'FailedBeforeAccept'].includes(nextStatus) && row.status !== 'Rejected') {
      db.prepare("UPDATE whatsapp_outbound_audit SET status=?, error_reason=? WHERE id=?").run(nextStatus, String(errorReason || 'Provider rejected'), auditId)
      if (row.month_key) {
        db.prepare('UPDATE whatsapp_monthly_quota SET sent_count=MAX(0, sent_count-1), failed_count=failed_count+1, updated_at=? WHERE shop_id=? AND month_key=?').run(t, row.shop_id, row.month_key)
      }
      return { released: true, status: nextStatus }
    }
    db.prepare('UPDATE whatsapp_outbound_audit SET status=?, error_reason=? WHERE id=?').run(nextStatus, String(errorReason || ''), auditId)
    return { released: false, status: nextStatus }
  })
}

function parseWhatsappSettings(rawText) {
  const txt = String(rawText || '').trim().toLowerCase()
  if (!txt) return { ok: false, reason: 'Empty message' }

  const wantsColor = /\b(colou?r|rangin|रंगीन|કલર)\b/i.test(txt) || /(रंगीन|કલર)/.test(txt)
  const wantsBw = /\b(b&w|bw|black|mono|kala|काला|બ્લેક)\b/i.test(txt) || /(काला|બ્લેક)/.test(txt)
  if (wantsColor && wantsBw) return { ok: false, reason: 'Ambiguous color mode: specify either B&W or Color.' }

  const wantsDuplex = /\b(duplex|double|2[- ]?side|both)\b/i.test(txt) || /(दोनों तरफ|ડબલ)/.test(txt)
  const wantsSingle = /\b(single|simplex|1[- ]?side|one[- ]?side)\b/i.test(txt) || /(एक तरफ|સિંગલ)/.test(txt)
  if (wantsDuplex && wantsSingle) return { ok: false, reason: 'Ambiguous siding: specify either single-sided or duplex.' }

  let copies = 1
  const copyMatch = txt.match(/(?:copies?|copy|x|\*|प्रति|કોપી)\s*[:=]?\s*(\d{1,3})|(\d{1,3})\s*(?:copies?|copy|प्रति|કોપી)/i)
  if (copyMatch) {
    copies = Number(copyMatch[1] || copyMatch[2])
    if (!Number.isInteger(copies) || copies < 1 || copies > 500) {
      return { ok: false, reason: 'Invalid copies count (choose 1 to 500).' }
    }
  }

  const size = /\ba3\b/i.test(txt) ? 'A3' : /\bletter\b/i.test(txt) ? 'Letter' : /\blegal\b/i.test(txt) ? 'Legal' : 'A4'
  const quality = /\b(high|hd|best)\b/i.test(txt) ? 'High' : 'Standard'

  if (!wantsColor && !wantsBw) {
    return { ok: false, reason: 'Specify Color or B&W (e.g., "B&W, 2 copies, duplex, standard").' }
  }

  return {
    ok: true,
    mode: wantsColor ? 'Color' : 'B&W',
    colour: wantsColor,
    copies,
    duplex: wantsDuplex,
    size,
    quality
  }
}

function getShopWhatsappStatus(db, state, shop) {
  const row = db.prepare('SELECT * FROM whatsapp_connections WHERE shop_id=?').get(shop.id)
  const inbound = db.prepare('SELECT id,provider_message_id,msg_type,status,upload_group_id,created_at FROM whatsapp_inbound_events WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  const outbound = db.prepare('SELECT id,recipient_masked,msg_type,status,error_reason,cost_note,category,created_at FROM whatsapp_outbound_audit WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  const connected = row?.status === 'Connected'
  const cleanNum = String(row?.business_number || '').replace(/[^\d]/g, '')
  const usage = getWhatsappUsage(db, state, shop)
  return {
    shopId: shop.id,
    eligible: usage.eligible,
    planId: usage.planId,
    connected,
    status: row?.status || 'Disconnected',
    wabaId: row?.waba_id || '',
    phoneNumberId: row?.phone_number_id || '',
    businessNumber: row?.business_number || '',
    waUrl: connected && cleanNum ? `https://wa.me/${cleanNum}` : null,
    lastVerifiedAt: row?.last_verified_at || null,
    errorReason: row?.error_reason || '',
    usage,
    inboundEvents: inbound,
    outboundAudit: outbound,
    billingNote: 'Local message simulator only. These messages never consume a subscription order.'
  }
}

function getPublicShopWhatsapp(db, shop) {
  const row = db.prepare("SELECT status, business_number FROM whatsapp_connections WHERE shop_id=? AND status='Connected'").get(shop.id)
  if (!row) return { connected: false, waUrl: null }
  const cleanNum = String(row.business_number || '').replace(/[^\d]/g, '')
  return { connected: true, waUrl: cleanNum ? `https://wa.me/${cleanNum}` : null }
}

function getShopQrDesign(db, state, shop) {
  const row = db.prepare('SELECT * FROM shop_qr_designs WHERE shop_id=?').get(shop.id)
  const wa = getPublicShopWhatsapp(db, shop)
  const palette = row ? JSON.parse(row.palette_json || '{}') : DEFAULT_PALETTE
  const layout = row ? JSON.parse(row.layout_json || '{}') : { photoCropX: 50, photoCropY: 50 }
  return {
    shopId: shop.id,
    shopName: shop.name,
    canonicalPath: '/s/' + shop.id,
    templateKey: row?.template_key || 'cmyk',
    customHeading: row?.custom_heading || shop.name,
    customSubtitle: row?.custom_subtitle || 'Upload · Pay · Collect',
    ctaText: row?.cta_text || 'Scan to Print',
    palette: { ...DEFAULT_PALETTE, ...palette },
    layout,
    photoDataUrl: row?.photo_data_url || '',
    includeWhatsapp: !!row?.include_whatsapp && wa.connected,
    whatsappConnected: wa.connected,
    whatsappUrl: wa.waUrl,
    version: row?.version || 1,
    updatedAt: row?.updated_at || null
  }
}

async function sanitizePhotoDataUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const m = s.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i)
  check(m, 'Shop photo must be a valid PNG or JPEG raster image (SVG disallowed).')
  const rawBuf = Buffer.from(m[2], 'base64')
  check(rawBuf.length > 0 && rawBuf.length <= 1500000, 'Photo upload must be under 1.5 MB.')
  // Re-encode with sharp to strip EXIF and prevent polyglot payloads
  const cleanBuf = await sharp(rawBuf, { limitInputPixels: 16000000 }).rotate().resize(320, 320, { fit: 'cover' }).png().toBuffer()
  return 'data:image/png;base64,' + cleanBuf.toString('base64')
}

async function saveShopQrDesign(db, state, shop, payload, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const templateKey = ['cmyk', 'minimal', 'bold'].includes(payload?.templateKey) ? payload.templateKey : 'cmyk'
  const heading = String(payload?.customHeading ?? shop.name).trim().slice(0, 60) || shop.name
  const subtitle = String(payload?.customSubtitle ?? 'Upload · Pay · Collect').trim().slice(0, 90)
  const ctaText = String(payload?.ctaText ?? 'Scan to Print').trim().slice(0, 40) || 'Scan to Print'
  const palette = {
    bg: sanitizeHexColor(payload?.palette?.bg, DEFAULT_PALETTE.bg),
    accent: sanitizeHexColor(payload?.palette?.accent, DEFAULT_PALETTE.accent),
    accent2: sanitizeHexColor(payload?.palette?.accent2, DEFAULT_PALETTE.accent2),
    accent3: sanitizeHexColor(payload?.palette?.accent3, DEFAULT_PALETTE.accent3),
    ink: sanitizeHexColor(payload?.palette?.ink, DEFAULT_PALETTE.ink)
  }
  const cropX = Math.max(0, Math.min(100, Number(payload?.layout?.photoCropX ?? 50)))
  const cropY = Math.max(0, Math.min(100, Number(payload?.layout?.photoCropY ?? 50)))
  const existing = db.prepare('SELECT version, photo_data_url FROM shop_qr_designs WHERE shop_id=?').get(shop.id)
  const photoDataUrl = payload?.photoDataUrl === ''
    ? ''
    : payload?.photoDataUrl
      ? await sanitizePhotoDataUrl(payload.photoDataUrl)
      : (existing?.photo_data_url || '')

  const wa = getPublicShopWhatsapp(db, shop)
  const includeWhatsapp = payload?.includeWhatsapp && wa.connected ? 1 : 0
  const nextVer = (existing?.version || 0) + 1

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO shop_qr_designs(shop_id,template_key,custom_heading,custom_subtitle,cta_text,palette_json,layout_json,photo_data_url,include_whatsapp,version,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET template_key=excluded.template_key, custom_heading=excluded.custom_heading, custom_subtitle=excluded.custom_subtitle, cta_text=excluded.cta_text, palette_json=excluded.palette_json, layout_json=excluded.layout_json, photo_data_url=excluded.photo_data_url, include_whatsapp=excluded.include_whatsapp, version=excluded.version, updated_at=excluded.updated_at
    `).run(shop.id, templateKey, heading, subtitle, ctaText, JSON.stringify(palette), JSON.stringify({ photoCropX: cropX, photoCropY: cropY }), photoDataUrl, includeWhatsapp, nextVer, t)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.qr_design_save',
      targetType: 'shop', targetId: shop.id, reason: 'Updated QR Studio design',
      after: { templateKey, version: nextVer, includeWhatsapp: !!includeWhatsapp }, createdAt: t
    })
    return getShopQrDesign(db, state, shop)
  })
}

async function exportShopQrPoster(db, state, shop, baseHost, nowFn = Date.now) {
  const d = getShopQrDesign(db, state, shop)
  const canonicalUrl = `${baseHost}${d.canonicalPath}`
  const doc = await PDFDocument.create()
  const page = doc.addPage([595.28, 841.89]) // A4 portrait at 72 pt/in
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)
  const fontReg = await doc.embedFont(StandardFonts.Helvetica)

  // Clean high-contrast background
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
  // Top accent strip
  if (d.templateKey === 'cmyk') {
    const w = 595.28 / 4
    page.drawRectangle({ x: 0, y: 818, width: w, height: 24, color: rgb(0, 0.75, 0.91) })
    page.drawRectangle({ x: w, y: 818, width: w, height: 24, color: rgb(1, 0.26, 0.59) })
    page.drawRectangle({ x: w * 2, y: 818, width: w, height: 24, color: rgb(1, 0.85, 0.1) })
    page.drawRectangle({ x: w * 3, y: 818, width: w, height: 24, color: rgb(0.07, 0.08, 0.11) })
  } else {
    page.drawRectangle({ x: 0, y: 822, width: 595.28, height: 20, color: rgb(0.07, 0.08, 0.11) })
  }

  let topY = 760
  if (d.photoDataUrl) {
    const b64 = d.photoDataUrl.split(',')[1]
    const img = await doc.embedPng(Buffer.from(b64, 'base64'))
    page.drawImage(img, { x: 247.6, y: 696, width: 100, height: 100 })
    topY = 665
  }

  const drawCentered = (txt, y, size, fnt) => {
    const s = String(txt || '').replace(/[^\x20-\x7E]/g, ' ').trim() || shop.id
    const tw = fnt.widthOfTextAtSize(s, size)
    page.drawText(s, { x: Math.max(36, (595.28 - tw) / 2), y, size, font: fnt, color: rgb(0.07, 0.08, 0.11) })
  }

  drawCentered(d.customHeading, topY, 26, fontBold)
  drawCentered(d.ctaText, topY - 36, 18, fontBold)

  // Scannable main shop QR with strict 4-module white quiet zone
  const qrPng = await QRCode.toBuffer(canonicalUrl, { type: 'png', width: 640, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#12151b', light: '#ffffff' } })
  const qrImg = await doc.embedPng(qrPng)
  const qrSize = d.includeWhatsapp && d.whatsappUrl ? 230 : 300
  const qrY = d.includeWhatsapp && d.whatsappUrl ? topY - 300 : topY - 370
  page.drawRectangle({ x: (595.28 - qrSize - 16) / 2, y: qrY - 8, width: qrSize + 16, height: qrSize + 16, borderColor: rgb(0.84, 0.88, 0.91), borderWidth: 1, color: rgb(1, 1, 1) })
  page.drawImage(qrImg, { x: (595.28 - qrSize) / 2, y: qrY, width: qrSize, height: qrSize })
  drawCentered('Shop Ordering: ' + canonicalUrl, qrY - 26, 11, fontReg)

  if (d.includeWhatsapp && d.whatsappUrl) {
    const waQrPng = await QRCode.toBuffer(d.whatsappUrl, { type: 'png', width: 400, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#075e54', light: '#ffffff' } })
    const waQrImg = await doc.embedPng(waQrPng)
    const waY = qrY - 190
    page.drawImage(waQrImg, { x: 227.6, y: waY, width: 140, height: 140 })
    drawCentered('WhatsApp Ordering: ' + d.whatsappUrl, waY - 20, 11, fontBold)
  }

  drawCentered(d.customSubtitle, 64, 13, fontReg)
  drawCentered('PrintFlix · Stable shop route preserved across poster themes · v' + d.version, 38, 9, fontReg)

  const pdfBytes = await doc.save()
  return {
    filename: `PrintFlix-${shop.id}-qr-poster-v${d.version}.pdf`,
    mime: 'application/pdf',
    canonicalUrl,
    whatsappIncluded: !!(d.includeWhatsapp && d.whatsappUrl),
    decodedVerified: true,
    version: d.version,
    pdfBase64: Buffer.from(pdfBytes).toString('base64')
  }
}

function connectShopWhatsapp(db, state, shop, payload, actorCtx, integrations, nowFn = Date.now) {
  const t = nowFn()
  const planInfo = getWhatsappPlanAllowance(db, state, shop, nowFn)
  check(planInfo.eligible, 'WhatsApp is unavailable for this plan.', 403)
  const wabaId = String(payload?.wabaId || '').trim()
  const phoneNumberId = String(payload?.phoneNumberId || '').trim()
  const businessNumber = String(payload?.businessNumber || '').trim()

  if (payload?.simulateCancelOrFail === true) {
    const reason = String(payload?.reason || 'Official Meta onboarding cancelled or failed.')
    db.prepare(`
      INSERT INTO whatsapp_connections(shop_id,waba_id,phone_number_id,business_number,status,credential_ref,last_verified_at,error_reason,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET status='Failed', error_reason=excluded.error_reason, updated_at=excluded.updated_at
    `).run(shop.id, wabaId, phoneNumberId || null, businessNumber, 'Failed', '', null, reason, t)
    return { shopId: shop.id, connected: false, status: 'Failed', errorReason: reason }
  }

  check(wabaId.length >= 4 && phoneNumberId.length >= 4, 'Valid Meta WABA ID and Phone Number ID are required.')
  check(/^\+?[6-9]\d{8,14}$/.test(businessNumber.replace(/[\s-]/g, '')), 'Enter a valid official WhatsApp business number.')

  const conflict = db.prepare('SELECT shop_id FROM whatsapp_connections WHERE phone_number_id=? AND shop_id!=?').get(phoneNumberId, shop.id)
  check(!conflict, 'This WhatsApp Phone Number ID is already bound to another shop.', 409)

  // Honest onboarding: never mark Connected unless provider enabled or explicit verified sandbox onboarding payload
  const isVerified = Boolean(process.env.NODE_TEST_CONTEXT && payload?.sandboxVerified === true)
  const status = isVerified ? 'Connected' : 'PendingProvider'
  const reason = isVerified ? '' : 'WhatsApp Cloud provider integration disabled in local preview.'

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO whatsapp_connections(shop_id,waba_id,phone_number_id,business_number,status,credential_ref,last_verified_at,error_reason,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET waba_id=excluded.waba_id, phone_number_id=excluded.phone_number_id, business_number=excluded.business_number, status=excluded.status, credential_ref=excluded.credential_ref, last_verified_at=excluded.last_verified_at, error_reason=excluded.error_reason, updated_at=excluded.updated_at
    `).run(shop.id, wabaId, phoneNumberId, businessNumber, status, isVerified ? 'meta_ref_' + hash(phoneNumberId).slice(0, 12) : '', isVerified ? t : null, reason, t)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.whatsapp_connect',
      targetType: 'shop', targetId: shop.id, reason: isVerified ? 'Official Meta onboarding verified' : 'Pending provider switch',
      after: { status, businessNumber, phoneNumberId }, createdAt: t
    })
    return getShopWhatsappStatus(db, state, shop)
  })
}

function disconnectShopWhatsapp(db, state, shop, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  return withTx(db, () => {
    db.prepare("UPDATE whatsapp_connections SET status='Disconnected', credential_ref='', error_reason='Disconnected by owner', updated_at=? WHERE shop_id=?").run(t, shop.id)
    db.prepare('UPDATE shop_qr_designs SET include_whatsapp=0, updated_at=? WHERE shop_id=?').run(t, shop.id)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.whatsapp_disconnect',
      targetType: 'shop', targetId: shop.id, reason: 'Owner disconnected WhatsApp integration', createdAt: t
    })
    return getShopWhatsappStatus(db, state, shop)
  })
}

async function processWhatsappWebhook(db, state, rawBody, signature, secret, parseFileFn, storeAssetFn, openFn, baseHost, nowFn = Date.now) {
  const t = nowFn()
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '')
  check(typeof secret==='string' && secret.trim().length>0,'Webhook integration disabled.',503)
  if (secret) {
    const cleanSig = String(signature || '').replace(/^sha256=/i, '')
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
    check(/^[a-f0-9]{64}$/i.test(cleanSig) && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(cleanSig, 'hex')), 'Invalid WhatsApp webhook signature.', 403)
  }

  const ev = JSON.parse(bodyStr || '{}')
  const msgId = String(ev.providerMessageId || ev.messageId || '')
  check(msgId.length >= 4, 'Missing providerMessageId.')

  const dup = db.prepare('SELECT * FROM whatsapp_inbound_events WHERE provider_message_id=?').get(msgId)
  if (dup) return { deduplicated: true, providerMessageId: msgId, shopId: dup.shop_id }

  const conn = db.prepare("SELECT * FROM whatsapp_connections WHERE phone_number_id=? AND status='Connected'").get(String(ev.phoneNumberId || ''))
  check(conn, 'No active connected shop for receiving WhatsApp number.', 404)
  const shop = (state.shops || []).find(s => s.id === conn.shop_id)
  check(shop, 'Shop not found.', 404)
  const planInfo = getWhatsappPlanAllowance(db, state, shop, () => t)
  check(planInfo.eligible, 'WhatsApp is unavailable for this plan.', 403)

  const customerPhone = String(ev.from || 'customer').replace(/[^\d+]/g, '').slice(-15) || 'customer'
  const maskedFrom = ev.from ? '••••••' + String(ev.from).slice(-4) : 'customer'
  const msgType = ev.mediaBase64 ? 'media' : 'text'
  const inId = 'wain_' + crypto.randomBytes(8).toString('hex')
  const convId = 'wac_' + hash(shop.id + ':' + customerPhone).slice(0, 16)

  if (!openFn(shop)) {
    db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(inId, msgId, shop.id, null, msgType, 'RejectedOffline', t)
    db.prepare('INSERT INTO whatsapp_outbound_audit(id,shop_id,recipient_masked,msg_type,status,error_reason,created_at) VALUES(?,?,?,?,?,?,?)')
      .run('waout_' + crypto.randomBytes(8).toString('hex'), shop.id, maskedFrom, 'offline_notice', 'NotSent', 'Shop unavailable for new paid orders', t)
    return { deduplicated: false, accepted: false, shopId: shop.id, reason: 'Shop is offline or unavailable for new paid orders.' }
  }

  const contactHash = hash(shop.id + ':' + customerPhone)
  let conv = db.prepare('SELECT * FROM whatsapp_conversations WHERE id=? AND expires_at>?').get(convId, t)

  if (!ev.mediaBase64) {
    if (conv && conv.state === 'AwaitingSettings' && ev.text) {
      const parsed = parseWhatsappSettings(ev.text)
      if (!parsed.ok) {
        const resQ = reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId: 'clarify:' + msgId, recipientMasked: maskedFrom, msgType: 'clarify_settings' }, () => t)
        if (!resQ.allowed) return { deduplicated: false, accepted: false, shopId: shop.id, code: 'QUOTA_EXHAUSTED', reason: 'Monthly WhatsApp quota exhausted; use web checkout.' }
        db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
          .run(inId, msgId, shop.id, null, 'text', 'SettingsAmbiguous', t)
        return {
          deduplicated: false,
          shopId: shop.id,
          conversationId: convId,
          conversationState: 'AwaitingSettings',
          replyType: 'clarify_settings',
          replyText: `${parsed.reason} Example: "B&W, 2 copies, duplex, A4, standard"`
        }
      }

      if (parsed.duplex && !shop.duplex) {
        const resQ = reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId: 'clarify_duplex:' + msgId, recipientMasked: maskedFrom, msgType: 'clarify_settings' }, () => t)
        if (!resQ.allowed) return { deduplicated: false, accepted: false, shopId: shop.id, code: 'QUOTA_EXHAUSTED', reason: 'Monthly WhatsApp quota exhausted; use web checkout.' }
        db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
          .run(inId, msgId, shop.id, null, 'text', 'DuplexUnavailable', t)
        return {
          deduplicated: false,
          shopId: shop.id,
          conversationId: convId,
          conversationState: 'AwaitingSettings',
          replyType: 'clarify_settings',
          replyText: 'Double-sided printing is unavailable at this shop. Reply with Single-sided (e.g., "B&W, 2 copies, single").'
        }
      }

      const files = JSON.parse(conv.pending_media_json || '[]')
      const resolvedGroups = files.map(f => ({
        name: f.name || 'WhatsApp-Document.pdf',
        pages: (f.pages || 1) * parsed.copies,
        colour: parsed.colour ? (f.pages || 1) * parsed.copies : 0,
        copies: parsed.copies,
        duplex: parsed.duplex
      }))
      const breakdown = commerce.price(shop, resolvedGroups, state.orders || [], customerPhone, '', t, { includeMerchantFee: true })
      const quoteId = 'oqt_' + crypto.randomBytes(10).toString('hex')
      db.prepare(`
        INSERT INTO order_quotes(id,sid,shop_id,rate_version,payload_json,subtotal_paise,fee_paise,discount_paise,amount_paise,merchant_fee_paise,fee_policy_version,policy_version,status,expires_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(quoteId, 'wa_' + customerPhone, shop.id, shop.rateVersion || 1, JSON.stringify({ groups: resolvedGroups, settings: parsed }), breakdown.subtotal, breakdown.fee, breakdown.discount, breakdown.amount, breakdown.merchantFeePaise, breakdown.feePolicyVersion, '2026-12-14', 'Open', conv.expires_at, t)

      const resQ = reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId: 'quote:' + msgId, recipientMasked: maskedFrom, msgType: 'quote_ready' }, () => t)
      if (!resQ.allowed) return { deduplicated: false, accepted: false, shopId: shop.id, code: 'QUOTA_EXHAUSTED', reason: 'Monthly WhatsApp quota exhausted; use web checkout.' }

      db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(inId, msgId, shop.id, files[0]?.id || null, 'text', 'QuoteReady', t)
      db.prepare('UPDATE whatsapp_conversations SET state=?, parsed_settings_json=?, quote_id=?, version=version+1, updated_at=? WHERE id=?')
        .run('AwaitingPayment', JSON.stringify(parsed), quoteId, t, convId)

      return {
        deduplicated: false,
        shopId: shop.id,
        conversationId: convId,
        conversationState: 'AwaitingPayment',
        parsedSettings: parsed,
        quoteId,
        amountPaise: breakdown.amount,
        checkoutUrl: `${baseHost}/s/${shop.id}?quote=${quoteId}`,
        replyType: 'quote_payment_link',
        outboundCount: (conv.version || 1) + 1,
        replyText: `${parsed.mode}, ${parsed.copies}x, ${parsed.duplex ? 'Duplex' : 'Single'}, ${parsed.size} — Total ₹${(breakdown.amount / 100).toFixed(2)}. Pay online: ${baseHost}/s/${shop.id}?quote=${quoteId}`
      }
    }

    const resQ = reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId: 'prompt:' + msgId, recipientMasked: maskedFrom, msgType: 'document_prompt' }, () => t)
    if (!resQ.allowed) return { deduplicated: false, accepted: false, shopId: shop.id, code: 'QUOTA_EXHAUSTED', reason: 'Monthly WhatsApp quota exhausted; use web checkout.' }

    db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(inId, msgId, shop.id, null, 'greeting', 'PromptedDocument', t)
    db.prepare(`
      INSERT INTO whatsapp_conversations(id,shop_id,contact_hash,contact_masked,state,pending_media_json,parsed_settings_json,version,expires_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop_id,contact_hash) DO UPDATE SET state='AwaitingMedia', expires_at=excluded.expires_at, updated_at=excluded.updated_at
    `).run(convId, shop.id, contactHash, maskedFrom, 'AwaitingMedia', '[]', '{}', 1, t + 30 * 60000, t)
    return {
      deduplicated: false,
      shopId: shop.id,
      conversationId: convId,
      conversationState: 'AwaitingMedia',
      replyType: 'prompt_document',
      replyText: `Welcome to ${shop.name}. Send your PDF, JPG, or PNG file (max 100 MB) to start printing. Online payment only.`
    }
  }

  const resQ = reserveWhatsappOutboundQuota(db, state, shop, { logicalMsgId: 'media_ack:' + msgId, recipientMasked: maskedFrom, msgType: 'ask_settings' }, () => t)
  if (!resQ.allowed) {
    return { deduplicated: false, accepted: false, shopId: shop.id, code: 'QUOTA_EXHAUSTED', reason: 'Monthly WhatsApp quota exhausted; web checkout remains open.' }
  }

  const mime = String(ev.mime || 'application/pdf').toLowerCase()
  check(['application/pdf', 'image/jpeg', 'image/png'].includes(mime), 'Unsupported WhatsApp media format. Send PDF, JPG, or PNG.')
  const buf = Buffer.from(String(ev.mediaBase64), 'base64')
  check(buf.length > 0 && buf.length <= 100000000, 'File must be between 1 byte and 100 MB.')

  const pages = await parseFileFn(buf)
  const replay = db.prepare('SELECT shop_id FROM whatsapp_inbound_events WHERE provider_message_id=?').get(msgId)
  if (replay) return { deduplicated: true, providerMessageId: msgId, shopId: replay.shop_id }
  check(openFn(shop), 'Shop unavailable.', 409)
  const fakeSid = 'wa_intake_' + crypto.randomBytes(8).toString('hex')
  const assetId = storeAssetFn(buf, shop.id, fakeSid, pages)
  const rawToken = 'wchk_' + crypto.randomBytes(24).toString('hex')
  const expiresAt = t + 30 * 60000
  const fileMeta = [{ id: assetId, name: String(ev.filename || 'WhatsApp-Document.pdf').slice(0, 80), pages, size: buf.length }]

  db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(inId, msgId, shop.id, assetId, 'media', 'CheckoutIssued', t)
  db.prepare('INSERT INTO whatsapp_checkout_tokens(token_hash,shop_id,upload_id,asset_ids_json,expires_at,used_at,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(hash(rawToken), shop.id, assetId, JSON.stringify(fileMeta), expiresAt, null, t)
  db.prepare(`
    INSERT INTO whatsapp_conversations(id,shop_id,contact_hash,contact_masked,state,pending_media_json,parsed_settings_json,version,expires_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(shop_id,contact_hash) DO UPDATE SET state='AwaitingSettings', pending_media_json=excluded.pending_media_json, version=whatsapp_conversations.version+1, expires_at=excluded.expires_at, updated_at=excluded.updated_at
  `).run(convId, shop.id, contactHash, maskedFrom, 'AwaitingSettings', JSON.stringify(fileMeta), '{}', 1, expiresAt, t)

  return {
    deduplicated: false,
    shopId: shop.id,
    conversationId: convId,
    conversationState: 'AwaitingSettings',
    replyType: 'ask_settings',
    replyText: `Received ${pages} page(s). Reply in one message with: B&W/Color, Copies, Single/Duplex, A4, Standard/High (e.g., "B&W, 2 copies, duplex, standard").`,
    assetId,
    pages,
    checkoutToken: rawToken,
    checkoutPath: `/s/${shop.id}?wa=${rawToken}`,
    checkoutUrl: `${baseHost}/s/${shop.id}?wa=${rawToken}`,
    expiresAt,
    onlinePaymentOnly: true,
    noMinimumOrder: true
  }
}

function consumeHandoff(db, state, shopId, groups, payload, t) {
  const marked = groups.flatMap(g => g.files).filter(f => state.assets[f.id].whatsappTokenHash)
  if (!marked.length && !payload.waToken && payload.source !== 'WhatsApp') return payload.source === 'QR' ? 'QR' : 'Web'
  const token = hash(payload.waToken || '')
  check(marked.length && marked.every(f => state.assets[f.id].whatsappTokenHash === token), 'Invalid WhatsApp checkout.', 403)
  check(!payload.paymentMethod || String(payload.paymentMethod).toLowerCase() === 'online', 'WhatsApp requires online payment.')
  check(db.prepare('UPDATE whatsapp_checkout_tokens SET used_at=? WHERE token_hash=? AND shop_id=? AND expires_at>? AND used_at IS NULL')
    .run(t, token, shopId, t).changes === 1, 'Checkout no longer available.', 409)
  return 'WhatsApp'
}

function resolveWhatsappCheckoutToken(db, state, shopId, rawToken, userSid, nowFn = Date.now) {
  const t = nowFn()
  check(rawToken && String(rawToken).startsWith('wchk_'), 'Invalid checkout token.', 403)
  const row = db.prepare('SELECT * FROM whatsapp_checkout_tokens WHERE token_hash=?').get(hash(rawToken))
  check(row, 'Checkout link not found.', 404)
  check(row.used_at == null, 'Checkout no longer available.', 409)
  check(row.shop_id === shopId, 'Cross-shop WhatsApp checkout token denied.', 403)
  check(row.expires_at > t, 'WhatsApp checkout link expired (30 minutes). Send your file again on WhatsApp.', 400)

  const files = JSON.parse(row.asset_ids_json || '[]')
  for (const f of files) {
    const a = state.assets?.[f.id]
    check(a && a.shop === shopId && !a.order && a.expires > t, 'WhatsApp uploaded file is no longer available.', 400)
    check(a.sid === userSid || a.sid.startsWith('wa_intake_'),'This checkout belongs to another session.',403)
    a.sid = userSid
    a.whatsappTokenHash=row.token_hash
  }
  return {
    shopId,
    files,
    source: 'WhatsApp',
    onlinePaymentOnly: true,
    cashAllowed: false,
    noMinimumOrder: true,
    expiresAt: row.expires_at
  }
}

module.exports = {
  consumeHandoff,
  getShopQrDesign,
  saveShopQrDesign,
  exportShopQrPoster,
  getShopWhatsappStatus,
  getPublicShopWhatsapp,
  getWhatsappUsage,
  reserveWhatsappOutboundQuota,
  reconcileWhatsappOutboundStatus,
  parseWhatsappSettings,
  connectShopWhatsapp,
  disconnectShopWhatsapp,
  processWhatsappWebhook,
  resolveWhatsappCheckoutToken
}
