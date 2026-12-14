const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { recordAudit, withTx } = require('./migrations')
const planService = require('./plan-service')

const DAY_MS = 86400000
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
    'InkOra Windows Agent (Portable Tray Pilot)\r\n' +
    '1. Extract this folder and run InkOraAgent.exe.\r\n' +
    '2. Keep the local InkOra server running at http://localhost:4178.\r\n' +
    '3. Right-click the InkOra tray icon -> Pair shop -> enter your 5-minute code from Shop owner -> Device setup.\r\n'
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

  return {
    shopId: shop.id,
    lifecycle: shopLifecycle(shop, nowFn),
    entitlements: planService.getShopEntitlements(db, state, shop.id, nowFn),
    online: {
      orders: paid.length,
      logicalPages,
      sheets,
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
      paidCashPaise: offlinePaidCash,
      paidUpiPaise: offlinePaidUpi,
      estimatedUnconfirmedPaise: offlineLegacyEst,
      note: 'Detected offline printing is not treated as paid until manually confirmed; offline UPI is manually reported, not gateway verified.'
    },
    estimatesLabeled: true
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
      setupUrl: '/download/InkOraSetup.exe',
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
    if (nextOrderStatus === 'Refunded') delete o.code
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

function requestWithdrawal(db, state, shop, payload, actorCtx, integrations, nowFn = Date.now) {
  requireOwner(actorCtx)
  const t = nowFn()
  const amountPaise = Number(payload?.amountPaise)
  check(Number.isSafeInteger(amountPaise) && amountPaise >= 100, 'Enter withdrawal amount in paise.')
  const reason = String(payload?.reason || 'Owner withdrawal request').trim()
  const id = 'wdr_' + crypto.randomBytes(8).toString('hex')
  const failedOrOff = !integrations.switches.payouts || payload?.simulateProviderFailure === true
  const status = payload?.simulateProviderFailure ? 'Failed' : !integrations.switches.payouts ? 'PendingProviderApproval' : 'Submitted'

  db.prepare('INSERT INTO withdrawal_requests(id,shop_id,amount_paise,status,provider_ref,reason,actor,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, shop.id, amountPaise, status, failedOrOff ? null : 'route_pending', reason, actorCtx.actor, t, t)
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role, action: 'shop.withdrawal_request',
    targetType: 'withdrawal', targetId: id, reason, before: null, after: { amountPaise, status }, createdAt: t
  })
  return {
    id,
    shopId: shop.id,
    amountPaise,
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
  requestWithdrawal,
  listWithdrawals
}
