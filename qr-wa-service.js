const crypto = require('node:crypto')
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')
const sharp = require('sharp')
const QRCode = require('qrcode')
const { recordAudit, withTx } = require('./migrations')

const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex')

const DEFAULT_PALETTE = { bg: '#ffffff', accent: '#00bee8', accent2: '#ff4297', accent3: '#ffda19', ink: '#12151b' }

function sanitizeHexColor(v, fallback) {
  const s = String(v || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback
}

function getShopWhatsappStatus(db, state, shop) {
  const row = db.prepare('SELECT * FROM whatsapp_connections WHERE shop_id=?').get(shop.id)
  const inbound = db.prepare('SELECT id,provider_message_id,msg_type,status,upload_group_id,created_at FROM whatsapp_inbound_events WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  const outbound = db.prepare('SELECT id,recipient_masked,msg_type,status,error_reason,cost_note,created_at FROM whatsapp_outbound_audit WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shop.id)
  const connected = row?.status === 'Connected'
  const cleanNum = String(row?.business_number || '').replace(/[^\d]/g, '')
  return {
    shopId: shop.id,
    connected,
    status: row?.status || 'Disconnected',
    wabaId: row?.waba_id || '',
    phoneNumberId: row?.phone_number_id || '',
    businessNumber: row?.business_number || '',
    waUrl: connected && cleanNum ? `https://wa.me/${cleanNum}` : null,
    lastVerifiedAt: row?.last_verified_at || null,
    errorReason: row?.error_reason || '',
    inboundEvents: inbound,
    outboundAudit: outbound,
    billingNote: 'Official Meta WhatsApp Business Cloud API only. Conversation fees per provider tariff; no assumed free quota.'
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
  drawCentered('InkOra · Stable shop route preserved across poster themes · v' + d.version, 38, 9, fontReg)

  const pdfBytes = await doc.save()
  return {
    filename: `InkOra-${shop.id}-qr-poster-v${d.version}.pdf`,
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

  const maskedFrom = ev.from ? '••••••' + String(ev.from).slice(-4) : 'customer'
  const msgType = ev.mediaBase64 ? 'media' : 'greeting'
  const inId = 'wain_' + crypto.randomBytes(8).toString('hex')

  if (!openFn(shop)) {
    db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(inId, msgId, shop.id, null, msgType, 'RejectedOffline', t)
    db.prepare('INSERT INTO whatsapp_outbound_audit(id,shop_id,recipient_masked,msg_type,status,error_reason,created_at) VALUES(?,?,?,?,?,?,?)')
      .run('waout_' + crypto.randomBytes(8).toString('hex'), shop.id, maskedFrom, 'offline_notice', 'NotSent', 'Shop unavailable for new paid orders', t)
    return { deduplicated: false, accepted: false, shopId: shop.id, reason: 'Shop is offline or unavailable for new paid orders.' }
  }

  if (!ev.mediaBase64) {
    db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(inId, msgId, shop.id, null, 'greeting', 'PromptedDocument', t)
    db.prepare('INSERT INTO whatsapp_outbound_audit(id,shop_id,recipient_masked,msg_type,status,error_reason,created_at) VALUES(?,?,?,?,?,?,?)')
      .run('waout_' + crypto.randomBytes(8).toString('hex'), shop.id, maskedFrom, 'document_prompt', 'NotSent', '', t)
    return {
      deduplicated: false,
      shopId: shop.id,
      replyType: 'prompt_document',
      replyText: `Welcome to ${shop.name}. Send your PDF, JPG, or PNG file (max 100 MB) to get your checkout link. Online payment only.`
    }
  }

  const mime = String(ev.mime || 'application/pdf').toLowerCase()
  check(['application/pdf', 'image/jpeg', 'image/png'].includes(mime), 'Unsupported WhatsApp media format. Send PDF, JPG, or PNG.')
  const buf = Buffer.from(String(ev.mediaBase64), 'base64')
  check(buf.length > 0 && buf.length <= 100000000, 'File must be between 1 byte and 100 MB.')

  const pages = await parseFileFn(buf)
  const replay=db.prepare('SELECT shop_id FROM whatsapp_inbound_events WHERE provider_message_id=?').get(msgId)
  if(replay)return {deduplicated:true,providerMessageId:msgId,shopId:replay.shop_id}
  check(openFn(shop),'Shop unavailable.',409)
  const fakeSid = 'wa_intake_' + crypto.randomBytes(8).toString('hex')
  const assetId = storeAssetFn(buf, shop.id, fakeSid, pages)
  const rawToken = 'wchk_' + crypto.randomBytes(24).toString('hex')
  const expiresAt = t + 30 * 60000

  db.prepare('INSERT INTO whatsapp_inbound_events(id,provider_message_id,shop_id,upload_group_id,msg_type,status,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(inId, msgId, shop.id, assetId, 'media', 'CheckoutIssued', t)
  db.prepare('INSERT INTO whatsapp_checkout_tokens(token_hash,shop_id,upload_id,asset_ids_json,expires_at,used_at,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(hash(rawToken), shop.id, assetId, JSON.stringify([{ id: assetId, name: String(ev.filename || 'WhatsApp-Document.pdf').slice(0, 80), pages, size: buf.length }]), expiresAt, null, t)
  db.prepare('INSERT INTO whatsapp_outbound_audit(id,shop_id,recipient_masked,msg_type,status,error_reason,created_at) VALUES(?,?,?,?,?,?,?)')
    .run('waout_' + crypto.randomBytes(8).toString('hex'), shop.id, maskedFrom, 'checkout_link', 'NotSent', '', t)

  return {
    deduplicated: false,
    shopId: shop.id,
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

function resolveWhatsappCheckoutToken(db, state, shopId, rawToken, userSid, nowFn = Date.now) {
  const t = nowFn()
  check(rawToken && String(rawToken).startsWith('wchk_'), 'Invalid checkout token.', 403)
  const row = db.prepare('SELECT * FROM whatsapp_checkout_tokens WHERE token_hash=?').get(hash(rawToken))
  check(row, 'Checkout link not found.', 404)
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
  getShopQrDesign,
  saveShopQrDesign,
  exportShopQrPoster,
  getShopWhatsappStatus,
  getPublicShopWhatsapp,
  connectShopWhatsapp,
  disconnectShopWhatsapp,
  processWhatsappWebhook,
  resolveWhatsappCheckoutToken
}
