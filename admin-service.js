const crypto = require('node:crypto')
const { recordAudit, recordConsent, withTx } = require('./migrations')
const planService = require('./plan-service')
const partnerService = require('./partner-service')

const DAY_MS = 86400000
const IST_OFFSET_MS = 19800000

const ROLES = {
  'Super Admin': [
    'overview:read', 'shops:read', 'shops:write', 'plans:read', 'plans:write',
    'orders:read', 'orders:write', 'devices:read', 'devices:write', 'printers:read',
    'finance:read', 'finance:write', 'partners:read', 'partners:write',
    'kyc:read', 'kyc:write',
    'support:read', 'support:write', 'infra:read', 'team:read', 'team:write',
    'settings:read', 'settings:write', 'audit:read', 'export:read', 'coupons:write'
  ],
  Sales: ['overview:read', 'shops:read', 'partners:read', 'audit:read'],
  Support: ['overview:read', 'shops:read', 'orders:read', 'orders:write', 'support:read', 'support:write', 'kyc:read', 'audit:read'],
  Technical: ['overview:read', 'shops:read', 'devices:read', 'devices:write', 'printers:read', 'infra:read', 'audit:read'],
  Finance: ['overview:read', 'shops:read', 'orders:read', 'finance:read', 'finance:write', 'partners:read', 'kyc:read', 'audit:read', 'export:read'],
  Marketing: ['overview:read', 'shops:read', 'plans:read', 'coupons:write', 'audit:read'],
  Analyst: ['overview:read', 'shops:read', 'orders:read', 'finance:read', 'partners:read', 'infra:read', 'kyc:read', 'audit:read', 'export:read']
}

const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hashText = v => crypto.createHash('sha256').update(String(v)).digest('hex')

function maskPhone(phone) {
  const s = String(phone || '').trim()
  if (!s) return ''
  if (s.length <= 4) return '••••'
  return '••••••' + s.slice(-4)
}

function maskEmail(email) {
  const s = String(email || '').trim()
  const at = s.indexOf('@')
  if (at <= 0) return s ? '***' : ''
  return s[0] + '***' + s.slice(at)
}

function redactObject(obj) {
  if (!obj || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) return obj.map(redactObject)
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (['buf', 'data', 'bytes', 'fileBytes', 'rawDocument', 'secret', 'access_hash', 'code', 'key'].includes(k)) {
      out[k] = '[REDACTED]'
    } else if (k === 'phone') {
      out[k] = maskPhone(v)
    } else if (k === 'email' || k === 'owner') {
      out[k] = String(v).includes('@') ? maskEmail(v) : maskPhone(v)
    } else if (v && typeof v === 'object') {
      out[k] = redactObject(v)
    } else {
      out[k] = v
    }
  }
  return out
}

function formatIST(ms) {
  if (!ms) return ''
  const d = new Date(Number(ms) + IST_OFFSET_MS)
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' IST'
}

function resolveAdminContext(db, user, req) {
  if (!user) return null
  const reqId = String(req?.headers?.['x-request-id'] || crypto.randomBytes(6).toString('hex'))
  if (user.admin) {
    return {
      actor: 'super_admin',
      name: 'Founder / Super Admin',
      role: 'Super Admin',
      permissions: ROLES['Super Admin'],
      mfaVerified: true,
      requestId: reqId
    }
  }
  if (user.staffSessionId) {
    const row = db.prepare(`
      SELECT s.id AS session_id, s.reauth_at, m.id AS staff_id, m.email, m.name, m.role, m.permissions_json, m.mfa_enabled, m.status
      FROM staff_sessions s
      JOIN staff_members m ON m.id = s.staff_id
      WHERE s.id=? AND s.revoked_at IS NULL AND m.status='active' AND m.revoked_at IS NULL
    `).get(user.staffSessionId)
    if (row) {
      return {
        actor: row.email,
        staffId: row.staff_id,
        name: row.name,
        role: row.role,
        permissions: JSON.parse(row.permissions_json || '[]'),
        mfaVerified: !!row.mfa_enabled,
        reauthAt: row.reauth_at,
        requestId: reqId
      }
    }
  }
  return null
}

function requireAdmin(ctx, permission) {
  check(ctx, 'Admin authentication required.', 403)
  if (permission) {
    check(ctx.permissions.includes(permission), `Permission "${permission}" denied for role ${ctx.role}.`, 403)
  }
  return ctx
}

function staffLogin(db, user, payload) {
  const email = String(payload?.email || '').trim().toLowerCase()
  const passcode = String(payload?.passcode || '')
  check(email && passcode, 'Email and staff passcode required.')
  const member = db.prepare("SELECT * FROM staff_members WHERE email=? AND status='active' AND revoked_at IS NULL").get(email)
  check(member && member.access_hash === hashText(passcode), 'Invalid staff credentials.', 403)
  const sid = 'stf_' + crypto.randomBytes(12).toString('hex')
  const t = Date.now()
  db.prepare('INSERT INTO staff_sessions(id,staff_id,role,created_at,reauth_at) VALUES(?,?,?,?,?)').run(sid, member.id, member.role, t, t)
  user.staffSessionId = sid
  recordAudit(db, {
    actor: member.email, actorRole: member.role, action: 'team.staff_login',
    targetType: 'staff', targetId: member.id, reason: 'Staff console sign-in', createdAt: t
  })
  return { staffId: member.id, name: member.name, role: member.role, permissions: JSON.parse(member.permissions_json || '[]') }
}

function parseRange(query) {
  const t = Date.now()
  let from = query.get('from') ? Number(query.get('from')) : t - 30 * DAY_MS
  let to = query.get('to') ? Number(query.get('to')) : t + 60000
  if (Number.isNaN(from) && query.get('from')) from = Date.parse(query.get('from'))
  if (Number.isNaN(to) && query.get('to')) to = Date.parse(query.get('to'))
  check(Number.isFinite(from) && Number.isFinite(to) && from <= to, 'Invalid date filter range.')
  return { from, to }
}

function syncShopBillingToLedger(db, state) {
  const ins = db.prepare(`
    INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `)
  for (const s of state.shops || []) {
    for (const [idx, b] of (s.billing || []).entries()) {
      const ref = `shop_billing:${s.id}:${b.time}:${idx}`
      ins.run('ldg_' + hashText(ref).slice(0, 16), 'subscription_income', 'credit', s.id, null, s.referrer || null, b.amount, 'INR', 'demo_billing', ref, `Shop ${s.plan} subscription`, b.time)
    }
  }
  for (const o of state.orders || []) {
    if (o.paid) {
      const ref = `order_paid:${o.id}`
      ins.run('ldg_' + hashText(ref).slice(0, 16), 'shop_gmv', 'credit', o.shop, o.id, null, o.amount, 'INR', 'demo_checkout', ref, 'Customer print order (belongs to shop)', o.paid)
    }
    if (o.status === 'Refunded') {
      const ref = `order_refund:${o.id}`
      ins.run('ldg_' + hashText(ref).slice(0, 16), 'refund', 'debit', o.shop, o.id, null, o.amount, 'INR', 'demo_refund', ref, o.reason || 'Order refunded', o.paid || o.created)
    }
  }
}

function paginate(items, query) {
  const page = Math.max(1, parseInt(query.get('page') || '1', 10) || 1)
  const pageSize = Math.min(100, Math.max(1, parseInt(query.get('pageSize') || '25', 10) || 25))
  const total = items.length
  const slice = items.slice((page - 1) * pageSize, page * pageSize)
  return { items: slice, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}

function getOverview(db, state, query, integrations, nowFn = Date.now) {
  const t = nowFn()
  const { from, to } = parseRange(query)
  syncShopBillingToLedger(db, state)

  const shops = state.shops || []
  const shopCounts = { total: shops.length, activePaid: 0, trial: 0, expired: 0, suspended: 0, unactivated: 0 }
  for (const s of shops) {
    if (s.banned) shopCounts.suspended++
    else if (!s.until) shopCounts.unactivated++
    else if (s.until <= t) shopCounts.expired++
    else if (s.plan === 'Trial') shopCounts.trial++
    else shopCounts.activePaid++
  }

  const ordersInWindow = (state.orders || []).filter(o => o.created >= from && o.created <= to)
  const paidOrders = ordersInWindow.filter(o => o.paid)
  const unverifiedCustomerIdentifiers = new Set(ordersInWindow.map(o => o.phone).filter(Boolean)).size

  let onlinePages = 0, onlineColor = 0, onlineBw = 0
  for (const o of paidOrders) {
    for (const g of o.groups || []) {
      onlinePages += g.pages || 0
      onlineColor += g.colour || 0
      onlineBw += Math.max(0, (g.pages || 0) - (g.colour || 0))
    }
  }

  let offlinePages = 0, offlineColor = 0, offlineBw = 0, offlineUnknown = 0, offlineEstimatePaise = 0
  for (const s of shops) {
    for (const w of s.offline || []) {
      if (w.time < from || w.time > to) continue
      const pg = Number(w.pages || 0)
      offlinePages += pg
      offlineEstimatePaise += Number(w.amount || 0)
      if (w.color === true) offlineColor += pg
      else if (w.color === false) offlineBw += pg
      else offlineUnknown += pg
    }
  }

  const ledgerRows = db.prepare('SELECT kind, SUM(amount_paise) AS total FROM ledger_entries WHERE created_at>=? AND created_at<=? GROUP BY kind').all(from, to)
  const ledgerMap = Object.fromEntries(ledgerRows.map(r => [r.kind, r.total || 0]))
  const shopGmvPaise = ledgerMap.shop_gmv || 0
  const refundsPaise = ledgerMap.refund || 0
  const inkoraSubscriptionPaise = ledgerMap.subscription_income || 0
  const estimatedGatewayFeePaise = Math.round(shopGmvPaise * 0.02)

  const workers = state.workers || {}
  const agentCounts = { paired: Object.keys(workers).length, online: 0, paused: 0, staleOffline: 0 }
  for (const w of Object.values(workers)) {
    if (t - w.seen >= 30000) agentCounts.staleOffline++
    else if (w.paused) agentCounts.paused++
    else agentCounts.online++
  }

  const printerCounts = { total: 0, active: 0, unknown: 0 }
  for (const s of shops) {
    for (const p of s.printers || []) {
      printerCounts.total++
      if (p.active) printerCounts.active++
      if (!p.mode) printerCounts.unknown++
    }
  }

  const failedOrReviewJobs = Object.values(state.claims || {}).filter(c => c.stage === 'Review').length
  const fileStats = db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(data)),0) AS bytes FROM files').get()
  const openTickets = (state.tickets || []).filter(tk => tk.status === 'Open').length
  const pendingKycCount = db.prepare("SELECT COUNT(*) AS c FROM kyc_submissions WHERE status IN ('Pending','UnderReview','Submitted')").get()?.c || 0
  const openPartnerTasksCount = db.prepare("SELECT COUNT(*) AS c FROM partner_service_tasks WHERE status IN ('Assigned','Acknowledged','InProgress','Escalated')").get()?.c || 0

  const degradedReasons = []
  if (!integrations.switches.razorpay) degradedReasons.push('Payment provider live sync off (local demo ledger)')
  if (!integrations.switches.kyc) degradedReasons.push('KYC verification off')
  if (query.get('simulateProviderError') === '1') degradedReasons.push('Simulated provider API timeout')

  return {
    window: { from, to, fromIST: formatIST(from), toIST: formatIST(to), timezone: 'Asia/Kolkata' },
    lastUpdatedUtc: t,
    lastUpdatedIst: formatIST(t),
    confidence: degradedReasons.length ? 'Degraded / Local Demo' : 'Exact',
    degradedReasons,
    shops: shopCounts,
    customers: {
      unverifiedIdentifiers: unverifiedCustomerIdentifiers,
      note: 'Unverified guest mobile identifiers only, not deduplicated unique people.'
    },
    pagesAndOrders: {
      onlineOrders: paidOrders.length,
      onlinePages,
      onlineColor,
      onlineBw,
      offlinePages,
      offlineColor,
      offlineBw,
      offlineUnknown,
      note: 'Unknown offline colour status is preserved as unknown rather than assumed.'
    },
    finance: {
      shopGmvPaise,
      inkoraSubscriptionPaise,
      refundsPaise,
      estimatedGatewayFeePaise,
      offlineEstimatePaise,
      note: 'Shop GMV belongs to shops; PrintFlix print commission is ₹0. Gateway fee is an unverified 2% baseline estimate.'
    },
    operations: {
      agents: agentCounts,
      printers: printerCounts,
      failedOrReviewJobs,
      storageFiles: fileStats.count,
      storageBytes: fileStats.bytes,
      openTickets,
      pendingKycCount,
      openPartnerTasksCount
    }
  }
}

function listShops(db, state, query, nowFn = Date.now) {
  const t = nowFn()
  const q = String(query.get('q') || '').trim().toLowerCase()
  const statusFilter = query.get('status') || ''
  const planFilter = (query.get('plan') || '').toLowerCase()

  const rows = (state.shops || []).map(s => {
    const ent = planService.getShopEntitlements(db, state, s.id, nowFn)
    const status = s.banned ? 'Suspended' : !s.until ? 'Unactivated' : s.until <= t ? 'Expired' : s.plan === 'Trial' ? 'Trial' : 'Active'
    const workerEntries = Object.entries(state.workers || {}).filter(([k]) => k.split('|')[0] === s.id).map(([, w]) => w)
    const shopOrders = (state.orders || []).filter(o => o.shop === s.id && o.paid)
    return {
      id: s.id,
      name: s.name,
      address: s.address,
      pin: s.pin,
      maskedContact: maskEmail(s.owner),
      plan: s.plan,
      planId: ent.planId,
      status,
      until: s.until,
      untilIst: formatIST(s.until),
      kycState: s.readiness?.bank && s.readiness?.identity && s.readiness?.business ? 'Checklist ready (provider off)' : 'Not started',
      activePrinters: (s.printers || []).filter(p => p.active).length,
      totalPrinters: (s.printers || []).length,
      printerLimit: ent.entitlements.effectiveMaxPrinters,
      agentPaired: workerEntries.length > 0,
      agentOnline: workerEntries.some(w => t - w.seen < 30000 && !w.paused),
      orderCount: shopOrders.length,
      gmvPaise: shopOrders.reduce((a, o) => a + (o.status !== 'Refunded' ? o.amount : 0), 0),
      referrer: s.referrer || null
    }
  }).filter(s => {
    if (q && !s.id.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q) && !s.address.toLowerCase().includes(q)) return false
    if (statusFilter && s.status !== statusFilter) return false
    if (planFilter && s.plan.toLowerCase() !== planFilter && s.planId !== planFilter) return false
    return true
  })

  return paginate(rows, query)
}

function getShopDetail(db, state, shopId, nowFn = Date.now) {
  const s = (state.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const entitlements = planService.getShopEntitlements(db, state, shopId, nowFn)
  const activeOrders = (state.orders || []).filter(o => o.shop === shopId && ['Reserved', 'Queued', 'Printing', 'Review'].includes(o.status)).length
  const recentOrders = (state.orders || []).filter(o => o.shop === shopId).slice(-20).reverse().map(o => ({
    id: o.id, status: o.status, amount: o.amount, created: o.created, createdIst: formatIST(o.created),
    pages: (o.groups || []).reduce((n, g) => n + g.pages, 0)
  }))
  const audits = db.prepare('SELECT * FROM audit_events WHERE target_id=? ORDER BY created_at DESC LIMIT 25').all(shopId).map(a => ({
    ...a, before_json: a.before_json ? redactObject(JSON.parse(a.before_json)) : null,
    after_json: a.after_json ? redactObject(JSON.parse(a.after_json)) : null
  }))
  const changeRequests = db.prepare('SELECT * FROM subscription_change_requests WHERE shop_id=? ORDER BY created_at DESC LIMIT 20').all(shopId)
  return {
    shop: {
      id: s.id, name: s.name, address: s.address, pin: s.pin,
      maskedOwner: maskEmail(s.owner), plan: s.plan, until: s.until, untilIst: formatIST(s.until),
      banned: !!s.banned, paused: s.paused, printers: s.printers, billing: s.billing || [],
      readiness: s.readiness || {}
    },
    entitlements,
    impactPreview: { activeOrQueuedOrders: activeOrders, dataPreservedOnExpiryOrSuspend: true },
    recentOrders,
    changeRequests,
    audits
  }
}

function setShopSuspension(db, state, shopId, suspend, payload, ctx, nowFn = Date.now) {
  const s = (state.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Suspension or reinstatement requires an audit reason.')
  const before = { banned: !!s.banned }
  s.banned = !!suspend
  const activeOrders = (state.orders || []).filter(o => o.shop === shopId && ['Queued', 'Printing'].includes(o.status)).length
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role,
    action: suspend ? 'shop.suspend' : 'shop.reinstate',
    targetType: 'shop', targetId: shopId,
    reason, requestId: ctx.requestId, before, after: { banned: s.banned }, createdAt: nowFn()
  })
  return { shopId, banned: s.banned, affectedActiveOrders: activeOrders }
}

function listOrders(db, state, query) {
  const q = String(query.get('q') || '').trim().toLowerCase()
  const statusFilter = query.get('status') || ''
  const claims = Object.values(state.claims || {})
  const refunds = new Map(db.prepare('SELECT order_id, status, reason, created_at FROM refunds').all().map(r => [r.order_id, r]))

  const rows = (state.orders || []).slice().reverse().map(o => {
    const orderClaims = claims.filter(c => c.id === o.id)
    const ref = refunds.get(o.id)
    return {
      id: o.id,
      shopId: o.shop,
      maskedCustomer: maskPhone(o.phone),
      status: o.status,
      amountPaise: o.amount,
      subtotalPaise: o.subtotal,
      feePaise: o.fee || 0,
      discountPaise: o.discount || 0,
      created: o.created,
      createdIst: formatIST(o.created),
      paid: o.paid || null,
      paidIst: formatIST(o.paid),
      refundStatus: ref?.status || (o.status === 'Refunded' ? 'Refunded' : null),
      reason: ref?.reason || o.reason || '',
      groups: (o.groups || []).map((g, idx) => ({
        index: idx,
        name: g.name,
        pages: g.pages,
        colour: g.colour,
        copies: g.copies,
        duplex: !!g.duplex,
        orientation: g.orientation,
        done: !!g.done,
        printer: g.printer ?? null
      })),
      attempts: orderClaims.map(c => ({ index: c.index, stage: c.stage, printer: c.printer, reason: c.reason || '', until: c.until })),
      documentBytesAccessible: false
    }
  }).filter(o => {
    if (q && !o.id.toLowerCase().includes(q) && !o.shopId.toLowerCase().includes(q)) return false
    if (statusFilter && o.status !== statusFilter) return false
    return true
  })

  return paginate(rows, query)
}

function retryOrderGroup(db, state, orderId, payload, ctx, nowFn = Date.now) {
  const o = (state.orders || []).find(x => x.id === orderId)
  check(o, 'Order not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Retry requires a reason.')
  const index = Number(payload?.groupIndex ?? 0)
  const g = o.groups?.[index]
  check(g, 'Print group not found.', 404)
  check(!g.done, 'Group already marked finished.')

  const claim = Object.values(state.claims || {}).find(c => c.id === o.id && c.index === index)
  if (claim && claim.stage === 'Review') {
    check(payload.ownerConfirmed === true, 'Uncertain physical output requires owner confirmation before retry.', 409)
  }
  const s = (state.shops || []).find(x => x.id === o.shop)
  if (claim) {
    if (s?.printers?.[claim.printer]) delete s.printers[claim.printer].job
    delete state.claims[claim.key]
  }
  delete g.printer
  o.status = 'Queued'
  o.next = true

  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'order.retry_group',
    targetType: 'order', targetId: o.id, reason, requestId: ctx.requestId,
    before: { groupIndex: index, claimStage: claim?.stage || null }, after: { status: o.status, next: true }, createdAt: nowFn()
  })
  return { orderId: o.id, groupIndex: index, status: o.status }
}

function sumUniqueRefunds(db, orderId) {
  const byId = new Map()
  for (const r of db.prepare('SELECT id, amount_paise FROM order_refunds WHERE order_id=?').all(orderId)) byId.set(r.id, r.amount_paise)
  for (const r of db.prepare('SELECT id, amount_paise FROM refunds WHERE order_id=?').all(orderId)) if (!byId.has(r.id)) byId.set(r.id, r.amount_paise)
  return [...byId.values()].reduce((a, b) => a + b, 0)
}

function refundOrder(db, state, orderId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const o = (state.orders || []).find(x => x.id === orderId)
  check(o, 'Order not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Refund requires an explicit reason.')
  check(o.paid, 'Unpaid orders cannot be refunded.')

  if (payload?.idempotencyKey) {
    const dup = db.prepare('SELECT * FROM order_refunds WHERE idempotency_key=?').get(String(payload.idempotencyKey))
    if (dup) {
      return {
        deduplicated: true,
        refundId: dup.id,
        orderId: o.id,
        amountPaise: dup.amount_paise,
        feeDeductionPaise: dup.fee_deduction_paise,
        providerStatus: dup.provider_status,
        status: o.status
      }
    }
  }

  const refundedSoFar = sumUniqueRefunds(db, o.id)
  const remaining = Math.max(0, o.amount - refundedSoFar)
  check(o.status !== 'Refunded' && remaining > 0, 'Order is already refunded.', 409)

  const amountPaise = payload?.amountPaise !== undefined ? Number(payload.amountPaise) : remaining
  check(Number.isSafeInteger(amountPaise) && amountPaise >= 100 && amountPaise <= remaining, 'Refund amount cannot exceed captured amount less previous refunds.')

  const kind = ['eligible_auto', 'owner_discretionary', 'partial_quality', 'fault_full'].includes(payload?.kind) ? payload.kind : 'fault_full'
  const refId = 'ref_' + crypto.randomBytes(8).toString('hex')
  const idemKey = String(payload?.idempotencyKey || refId)
  const providerStatus = payload?.providerStatus || 'ProcessingLocal'
  const newTotalRefunded = refundedSoFar + amountPaise
  const nextOrderStatus = newTotalRefunded >= o.amount ? 'Refunded' : 'PartiallyRefunded'
  const before = { status: o.status, amount: o.amount, refundedSoFar }

  return withTx(db, () => {
    db.prepare(`
      INSERT INTO order_refunds(id,order_id,shop_id,amount_paise,fee_deduction_paise,kind,provider_status,idempotency_key,reason,actor,actor_role,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(refId, o.id, o.shop, amountPaise, 0, kind, providerStatus, idemKey, reason, ctx.actor, ctx.role || 'admin', t, t)
    db.prepare('INSERT OR IGNORE INTO refunds(id,order_id,shop_id,amount_paise,kind,reason,status,actor,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(refId, o.id, o.shop, amountPaise, kind, reason, 'Recorded', ctx.actor, t)
    db.prepare(`
      INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('ldg_' + refId, 'refund', 'debit', o.shop, o.id, null, amountPaise, 'INR', 'admin_refund', `order_refund:${o.id}:${refId}`, reason, t)
    o.refundedPaise = newTotalRefunded
    o.status = nextOrderStatus
    o.reason = reason
    if (nextOrderStatus === 'Refunded') delete o.code
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'order.refund',
      targetType: 'order', targetId: o.id, reason, requestId: ctx.requestId,
      before, after: { status: nextOrderStatus, refundId: refId, kind, amountPaise, feeDeductionPaise: 0 }, createdAt: t
    })
    return {
      deduplicated: false,
      refundId: refId,
      orderId: o.id,
      amountPaise,
      remainingRefundablePaise: Math.max(0, o.amount - newTotalRefunded),
      feeDeductionPaise: 0,
      providerStatus,
      status: nextOrderStatus
    }
  })
}

function listDevices(db, state, nowFn = Date.now) {
  const t = nowFn()
  const cmds = db.prepare('SELECT * FROM device_commands ORDER BY created_at DESC LIMIT 100').all()
  const devices = (state.shops || []).map(s => {
    const entries = Object.entries(state.workers || {}).filter(([k]) => k.split('|')[0] === s.id).map(([, w]) => w)
    const w = entries.find(x => t - x.seen < 30000 && !x.paused) || entries[0]
    const claims = Object.values(state.claims || {}).filter(c => c.shop === s.id)
    const stale = !w || (t - w.seen >= 30000)
    const health = !w ? 'Unpaired' : stale ? 'Offline (stale)' : w.paused ? 'Paused' : claims.some(c => c.stage === 'Review') ? 'Needs review' : 'Healthy'
    return {
      shopId: s.id,
      shopName: s.name,
      paired: entries.length > 0,
      pairedCount: entries.length,
      stale,
      health,
      lastHeartbeat: w?.seen || null,
      lastHeartbeatIst: formatIST(w?.seen),
      version: w?.version || (w ? 'PrintFlix Agent 1' : 'Unknown'),
      capabilities: { physical: !!w?.physical, demoOnly: !!w?.demoOnly },
      queuedJobs: (state.orders || []).filter(o => o.shop === s.id && ['Queued', 'Printing'].includes(o.status)).length,
      reviewClaims: claims.filter(c => c.stage === 'Review').length,
      commands: cmds.filter(c => c.shop_id === s.id).slice(0, 10)
    }
  })
  return { devices, allowlistedCommands: ['restart_agent', 'check_update', 'refresh_printers'], remoteExecutionEnabled: false }
}

function sendDeviceCommand(db, state, shopId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const s = (state.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const cmd = String(payload?.command || '')
  const allowed = ['restart_agent', 'check_update', 'refresh_printers']
  check(allowed.includes(cmd), 'Command not in allowlist.')
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Device command requires an explicit reason.')
  const entries = Object.entries(state.workers || {}).filter(([k]) => k.split('|')[0] === shopId)
  const w = entries[0]?.[1]
  const id = 'cmd_' + crypto.randomBytes(8).toString('hex')
  const status = w ? 'PendingAck' : 'RejectedOffline'
  const resultText = w
    ? 'Queued awaiting device acknowledgement (remote execution disabled in local preview).'
    : 'Device not paired; cannot mark command successful.'
  db.prepare('INSERT INTO device_commands(id,shop_id,command,payload_json,status,reason,actor,actor_role,ack_at,result_text,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, shopId, cmd, JSON.stringify(payload.args || {}), status, reason, ctx.actor, ctx.role, null, resultText, t)
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'device.command',
    targetType: 'device', targetId: shopId, reason, requestId: ctx.requestId,
    before: { paired: !!w }, after: { commandId: id, command: cmd, status }, createdAt: t
  })
  return { id, shopId, command: cmd, status, resultText }
}

function listPrinters(state) {
  const items = []
  for (const s of state.shops || []) {
    for (const [idx, p] of (s.printers || []).entries()) {
      items.push({
        shopId: s.id,
        shopName: s.name,
        slotIndex: idx,
        queueIdentity: p.name,
        physicalDevice: p.physicalName || 'Unmapped / Unknown',
        mode: p.mode || 'Unknown',
        role: p.role || 'Unknown',
        active: !!p.active,
        status: p.job ? 'Printing' : p.walkEnd > Date.now() ? 'Walk-in' : p.active ? 'Idle' : 'Inactive / Unknown'
      })
    }
  }
  return { printers: items }
}

function listFinance(db, state, query, integrations) {
  syncShopBillingToLedger(db, state)
  const { from, to } = parseRange(query)
  const ledger = db.prepare('SELECT * FROM ledger_entries WHERE created_at>=? AND created_at<=? ORDER BY created_at DESC LIMIT 200').all(from, to)
  const settlements = db.prepare('SELECT * FROM settlements ORDER BY created_at DESC LIMIT 100').all()
  const payoutRequests = db.prepare('SELECT pr.*, p.name AS partner_name, p.email AS partner_email FROM payout_requests pr LEFT JOIN partners p ON p.id=pr.partner_id ORDER BY pr.created_at DESC LIMIT 100').all()
  const refunds = db.prepare('SELECT * FROM refunds ORDER BY created_at DESC LIMIT 100').all()
  const orderRefunds = db.prepare('SELECT * FROM order_refunds ORDER BY created_at DESC LIMIT 100').all()
  const reconciliations = db.prepare('SELECT * FROM provider_reconciliations ORDER BY created_at DESC LIMIT 20').all()
  const totals = { shopGmvPaise: 0, inkoraSubscriptionPaise: 0, refundsPaise: 0, payoutApprovedPaise: 0 }
  for (const e of ledger) {
    if (e.kind === 'shop_gmv') totals.shopGmvPaise += e.amount_paise
    if (e.kind === 'subscription_income') totals.inkoraSubscriptionPaise += e.amount_paise
    if (e.kind === 'refund') totals.refundsPaise += e.amount_paise
    if (e.kind === 'payout') totals.payoutApprovedPaise += e.amount_paise
  }
  return {
    window: { from, to, fromIST: formatIST(from), toIST: formatIST(to) },
    totals,
    separation: {
      shopPrintCollectionsNote: 'Printing fees belong to shop; PrintFlix transaction commission is ₹0.',
      gatewayBaselineNote: '2% + applicable GST baseline only; Route & payout fees pending verified agreement.',
      voluntaryFeeDeductionEnabled: false,
      sixPercentPenaltyApproved: false
    },
    providerSwitches: { razorpay: integrations.switches.razorpay, payouts: integrations.switches.payouts },
    ledger,
    settlements,
    payoutRequests,
    refunds,
    orderRefunds,
    reconciliations
  }
}

function runDailyReconciliation(db, state, payload, ctx, nowFn = Date.now) {
  syncShopBillingToLedger(db, state)
  const t = nowFn()
  const runDateUtc = new Date(t).toISOString().slice(0, 10)
  const ledgerCap = db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s FROM ledger_entries WHERE direction='credit'").get().s
  const ledgerRef = db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s FROM ledger_entries WHERE kind='refund'").get().s
  const paidPayouts = db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s FROM payout_requests WHERE status='Paid'").get().s
  const pendingPayReconcile = db.prepare("SELECT id, shop_id, amount_paise, reason FROM payments WHERE status='NeedsReconciliation'").all()
  const unknownPayouts = db.prepare("SELECT id, partner_id, amount_paise FROM payout_requests WHERE status='UnknownPendingReconcile'").all()

  const reportedCap = payload?.providerCapturedPaise !== undefined ? Number(payload.providerCapturedPaise) : ledgerCap
  const reportedRef = payload?.providerRefundedPaise !== undefined ? Number(payload.providerRefundedPaise) : ledgerRef
  check(Number.isFinite(reportedCap) && Number.isFinite(reportedRef), 'Invalid provider totals.')

  const diffCap = reportedCap - ledgerCap
  const diffRef = reportedRef - ledgerRef
  const discrepancyPaise = Math.abs(diffCap) + Math.abs(diffRef)
  const items = [
    ...(diffCap !== 0 ? [{ type: 'capture_mismatch', deltaPaise: diffCap }] : []),
    ...(diffRef !== 0 ? [{ type: 'refund_mismatch', deltaPaise: diffRef }] : []),
    ...pendingPayReconcile.map(p => ({ type: 'late_quote_capture', id: p.id, shopId: p.shop_id, amountPaise: p.amount_paise })),
    ...unknownPayouts.map(p => ({ type: 'unknown_payout_reconcile', id: p.id, partnerId: p.partner_id, amountPaise: p.amount_paise }))
  ]
  const status = items.length ? 'AlertDiscrepancy' : 'Balanced'
  const recId = 'rec_' + crypto.randomBytes(8).toString('hex')
  db.prepare(`
    INSERT INTO provider_reconciliations(id,run_date_utc,source,captured_paise,refunded_paise,payout_paise,discrepancy_paise,discrepancies_json,status,actor,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)
  `).run(recId, runDateUtc, String(payload?.source || 'daily_batch'), ledgerCap, ledgerRef, paidPayouts, discrepancyPaise, JSON.stringify(items), status, ctx.actor, t)
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'finance.daily_reconciliation',
    targetType: 'reconciliation', targetId: recId, reason: String(payload?.reason || 'Daily settlement check'),
    requestId: ctx.requestId, after: { status, discrepancyPaise, alertCount: items.length }, createdAt: t
  })
  return { id: recId, runDateUtc, status, capturedPaise: ledgerCap, refundedPaise: ledgerRef, payoutPaise: paidPayouts, discrepancyPaise, alerts: items }
}

function approvePayout(db, payoutId, payload, ctx, integrations, nowFn = Date.now) {
  const partnerOut = partnerService.approvePartnerPayout(db, payoutId, payload, ctx, integrations, nowFn)
  if (partnerOut) return partnerOut
  const t = nowFn()
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Payout approval requires an explicit reason.')
  const s = db.prepare('SELECT * FROM settlements WHERE id=?').get(payoutId)
  check(s, 'Settlement/payout record not found.', 404)
  check(s.status === 'Pending', 'Payout already processed.', 409)
  check(s.hold_until <= t, '7-day commission hold period has not completed yet.', 409)
  check(s.amount_paise >= 50000, 'Minimum ₹500 (50000 paise) withdrawal threshold not met.')

  const nextStatus = integrations.switches.payouts ? 'Approved' : 'ApprovedPendingProvider'
  return withTx(db, () => {
    db.prepare('UPDATE settlements SET status=?, approved_by=?, reason=?, updated_at=? WHERE id=?')
      .run(nextStatus, ctx.actor, reason, t, payoutId)
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'finance.approve_payout',
      targetType: 'settlement', targetId: payoutId, reason, requestId: ctx.requestId,
      before: { status: s.status }, after: { status: nextStatus, providerEnabled: integrations.switches.payouts }, createdAt: t
    })
    return { id: payoutId, status: nextStatus }
  })
}

function processWebhook(db, state, rawBody, signature, secret, nowFn = Date.now) {
  const t = nowFn()
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '')
  check(typeof secret==='string' && secret.trim().length>0,'Webhook integration disabled.',503)
  if (secret) {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
    check(signature && /^[a-f0-9]{64}$/i.test(signature) && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex')), 'Invalid webhook signature.', 403)
  }
  const ev = JSON.parse(bodyStr || '{}')
  const eventId = String(ev.eventId || ev.id || '')
  check(eventId.length >= 4, 'Missing webhook eventId.')

  const dup = db.prepare('SELECT * FROM webhook_events WHERE event_id=?').get(eventId)
  if (dup) return { deduplicated: true, eventId }

  return withTx(db, () => {
    db.prepare('INSERT INTO webhook_events(event_id,provider,event_type,payload_hash,status,processed_at) VALUES(?,?,?,?,?,?)')
      .run(eventId, 'razorpay', String(ev.event || 'unknown'), hashText(bodyStr), 'processed', t)

    if (ev.event === 'payment.captured' && ev.amountPaise > 0) {
      db.prepare(`
        INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      `).run('ldg_' + hashText(eventId).slice(0, 16), ev.kind || 'shop_gmv', 'credit', ev.shopId || null, ev.orderId || null, null, Number(ev.amountPaise), 'INR', 'razorpay_webhook', eventId, 'Webhook capture', t)
    }
    return { deduplicated: false, eventId }
  })
}

function listPartners(db, state, nowFn = Date.now) {
  partnerService.syncLegacyPartners(db, state)
  const t = nowFn()
  const dbPartners = new Map(db.prepare('SELECT * FROM partners').all().map(r => [r.id, r]))
  const allPayouts = db.prepare('SELECT * FROM payout_requests ORDER BY created_at DESC').all()
  const partners = (state.partners || []).map(p => {
    const dbRow = dbPartners.get(p.id)
    const wallet = partnerService.computePartnerWallet(db, p.id, nowFn)
    const referredShops = (state.shops || []).filter(s => s.referrer === p.id)
    const activePayingCount = referredShops.filter(s => s.until > t && !s.banned && (s.billing || []).length > 0).length
    const ratePct = activePayingCount >= 11 ? 15 : 10
    const ledgerTotal = (p.ledger || []).reduce((a, e) => a + e.amount, 0)
    const payoutRequests = allPayouts.filter(r => r.partner_id === p.id)
    return {
      id: p.id,
      name: p.name,
      city: p.city,
      maskedEmail: maskEmail(p.email),
      status: p.status,
      code: p.code || null,
      kycStatus: dbRow?.kyc_status || 'Pending',
      tierRatePct: ratePct,
      activePayingShops: activePayingCount,
      referredShops: referredShops.map(s => ({ id: s.id, name: s.name, plan: s.plan, maskedContact: maskEmail(s.owner) })),
      ledgerTotalPaise: ledgerTotal,
      wallet: {
        pendingPaise: wallet.pendingPaise,
        availablePaise: wallet.availablePaise,
        reservedPaise: wallet.reservedPaise,
        paidPaise: wallet.paidPaise,
        reversedPaise: wallet.reversedPaise,
        negativeAdjustmentPaise: wallet.negativeAdjustmentPaise
      },
      payoutRequests,
      payoutMode: (dbRow?.payout_mode || 'manual') === 'auto'
        ? 'Automatic (UPI / Route, 7-day hold, min ₹500)'
        : 'Manual (hold 7 days, min ₹500)'
    }
  })
  const tasks = db.prepare('SELECT * FROM partner_service_tasks ORDER BY created_at DESC LIMIT 100').all().map(tRow => {
    const sh = (state.shops || []).find(s => s.id === tRow.shop_id)
    const pt = (state.partners || []).find(p => p.id === tRow.partner_id)
    return {
      ...tRow,
      shopName: sh?.name || tRow.shop_id,
      partnerName: pt?.name || tRow.partner_id
    }
  })
  return {
    partners,
    tasks,
    pendingPayouts: allPayouts.filter(r => ['PendingApproval', 'PendingProvider', 'UnknownPendingReconcile'].includes(r.status))
  }
}

function listKycQueue(db, state, query) {
  const roleFilter = String(query?.get?.('role') || 'all').toLowerCase()
  const statusFilter = String(query?.get?.('status') || 'all')
  const from = query?.get?.('from') ? Number(query.get('from')) : 0
  const to = query?.get?.('to') ? Number(query.get('to')) : Number.MAX_SAFE_INTEGER

  const rows = db.prepare('SELECT * FROM kyc_submissions ORDER BY updated_at DESC').all()
  const shopMap = new Map((state.shops || []).map(s => [s.id, s]))
  const partnerMap = new Map((state.partners || []).map(p => [p.id, p]))
  const accMap = new Map(db.prepare('SELECT * FROM shop_accounts').all().map(a => [a.shop_id, a]))
  const eventsBySub = new Map()
  for (const ev of db.prepare('SELECT * FROM kyc_review_events ORDER BY created_at DESC').all()) {
    if (!eventsBySub.has(ev.submission_id)) eventsBySub.set(ev.submission_id, [])
    eventsBySub.get(ev.submission_id).push(ev)
  }

  const items = rows.map(r => {
    const isShop = r.owner_type === 'shop'
    const sh = isShop ? shopMap.get(r.owner_id) : null
    const pt = !isShop ? partnerMap.get(r.owner_id) : null
    const acc = isShop ? accMap.get(r.owner_id) : null
    return {
      id: r.id,
      ownerType: r.owner_type,
      ownerId: r.owner_id,
      displayName: r.business_name || sh?.name || pt?.name || r.legal_name || r.owner_id,
      legalName: r.legal_name,
      maskedContact: isShop ? maskEmail(sh?.owner || acc?.email || '') : maskEmail(pt?.email || ''),
      maskedPhone: maskPhone(isShop ? (acc?.owner_phone || sh?.phone || '') : (pt?.phone || '')),
      status: r.status,
      providerStatus: r.provider_status,
      idType: r.id_type,
      idLast4: r.id_last4,
      panMasked: r.pan_masked,
      bankMasked: r.bank_masked,
      ifsc: r.ifsc,
      upiMasked: r.upi_masked,
      evidence: {
        panFileId: r.pan_file_id || null,
        idFrontFileId: r.id_front_file_id || null,
        idBackFileId: r.id_back_file_id || null,
        selfieFileId: r.selfie_file_id || null
      },
      mobileVerified: !!r.mobile_verified,
      emailVerified: !!r.email_verified,
      rejectionReason: r.rejection_reason,
      internalNotes: r.internal_notes,
      reviewer: r.reviewer,
      reviewedAt: r.reviewed_at,
      revision: r.revision,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      events: eventsBySub.get(r.id) || []
    }
  }).filter(item => {
    if (roleFilter !== 'all' && item.ownerType !== roleFilter) return false
    if (statusFilter !== 'all' && item.status !== statusFilter) return false
    if (item.updatedAt < from || item.updatedAt > to) return false
    return true
  })

  return {
    items,
    counts: {
      total: rows.length,
      pending: rows.filter(x => ['Pending', 'Submitted', 'UnderReview'].includes(x.status)).length,
      verified: rows.filter(x => x.status === 'Verified').length,
      rejected: rows.filter(x => ['Rejected', 'NeedsAction'].includes(x.status)).length
    }
  }
}

function reviewKycSubmission(db, state, submissionId, payload, ctx, integrations, nowFn = Date.now) {
  const t = nowFn()
  const sub = db.prepare('SELECT * FROM kyc_submissions WHERE id=?').get(submissionId)
  check(sub, 'KYC submission not found.', 404)
  const action = String(payload?.action || '').toLowerCase()
  check(['approve', 'reject', 'resubmit', 'under_review'].includes(action), 'Invalid KYC review action.')
  const userReason = String(payload?.userReason || payload?.reason || '').trim()
  const internalNote = String(payload?.internalNote || '').trim()
  if (['reject', 'resubmit'].includes(action)) {
    check(userReason.length >= 4, 'User-facing rejection or resubmission reason is required.')
  }

  const nextStatus = action === 'approve'
    ? 'Verified'
    : action === 'reject'
      ? 'Rejected'
      : action === 'resubmit'
        ? 'NeedsAction'
        : 'UnderReview'

  const providerPending = !!(integrations?.switches?.kyc) && action === 'approve' && payload?.providerVerified !== true
  const providerStatus = action === 'approve'
    ? (providerPending ? 'provider_verification_pending' : 'verified')
    : nextStatus.toLowerCase()

  return withTx(db, () => {
    db.prepare(`
      UPDATE kyc_submissions
      SET status=?, rejection_reason=?, internal_notes=?, provider_status=?, reviewer=?, reviewed_at=?, updated_at=?
      WHERE id=?
    `).run(
      nextStatus,
      ['reject', 'resubmit'].includes(action) ? userReason : '',
      internalNote || sub.internal_notes,
      providerStatus,
      ctx.actor,
      t,
      t,
      sub.id
    )

    if (sub.owner_type === 'shop') {
      const mRow = db.prepare('SELECT * FROM merchant_kyc_profiles WHERE shop_id=?').get(sub.owner_id)
      const settlementReady = action === 'approve' && !providerPending ? 1 : 0
      const onlineReady = action === 'approve' && !providerPending ? 1 : 0
      const reqActs = action === 'approve'
        ? (providerPending ? ['activate_route_product'] : [])
        : [action === 'reject' ? 'kyc_rejected' : 'resubmit_documents']
      if (mRow) {
        db.prepare(`
          UPDATE merchant_kyc_profiles
          SET status=?, settlement_ready=?, online_payments_ready=?, required_actions_json=?, last_checked_at=?, updated_at=?
          WHERE shop_id=?
        `).run(nextStatus, settlementReady, onlineReady, JSON.stringify(reqActs), t, t, sub.owner_id)
      }
      const sh = (state.shops || []).find(s => s.id === sub.owner_id)
      if (sh) sh.kycVerified = action === 'approve'
    } else {
      db.prepare('UPDATE partners SET kyc_status=?, updated_at=? WHERE id=?').run(nextStatus, t, sub.owner_id)
      db.prepare('UPDATE partner_kyc_refs SET status=?, verified_at=? WHERE partner_id=?')
        .run(nextStatus, action === 'approve' ? t : null, sub.owner_id)
      if (action === 'approve') {
        db.prepare('UPDATE payout_beneficiaries SET verified=1 WHERE partner_id=?').run(sub.owner_id)
      } else if (['reject', 'resubmit'].includes(action)) {
        db.prepare('UPDATE payout_beneficiaries SET verified=0 WHERE partner_id=?').run(sub.owner_id)
      }
    }

    db.prepare(`
      INSERT INTO kyc_review_events(id,submission_id,actor,actor_role,action,user_reason,internal_note,created_at)
      VALUES(?,?,?,?,?,?,?,?)
    `).run('kre_' + crypto.randomBytes(8).toString('hex'), sub.id, ctx.actor, ctx.role, action, userReason, internalNote, t)

    recordAudit(db, {
      actor: ctx.actor,
      actorRole: ctx.role,
      action: `kyc.${action}`,
      targetType: 'kyc_submission',
      targetId: sub.id,
      reason: userReason || internalNote || `Admin marked KYC ${nextStatus}`,
      requestId: ctx.requestId,
      before: { status: sub.status },
      after: { status: nextStatus, providerStatus, ownerType: sub.owner_type, ownerId: sub.owner_id },
      createdAt: t
    })

    return {
      id: sub.id,
      ownerType: sub.owner_type,
      ownerId: sub.owner_id,
      status: nextStatus,
      providerStatus,
      rejectionReason: ['reject', 'resubmit'].includes(action) ? userReason : ''
    }
  })
}

function decidePartner(db, state, partnerId, payload, ctx, nowFn = Date.now) {
  return partnerService.partnerDecision(db, state, partnerId, payload, ctx, nowFn)
}

function changePartnerReferral(db, state, shopId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  partnerService.syncLegacyPartners(db, state)
  const s = (state.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Referral correction requires an audit reason.')
  const newPartnerId = payload?.partnerId || null
  if (newPartnerId) {
    const p = (state.partners || []).find(x => x.id === newPartnerId && x.status === 'Approved')
    check(p, 'Target partner must be approved.')
    check(p.email.toLowerCase() !== String(s.owner || '').toLowerCase(), 'Cannot assign shop owner as own referrer.')
  }
  const before = { referrer: s.referrer || null }
  return withTx(db, () => {
    s.referrer = newPartnerId
    if (newPartnerId) {
      db.prepare(`
        INSERT INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at)
        VALUES(?,?,1,?,'admin_dispute_override',?)
        ON CONFLICT(shop_id) DO UPDATE SET partner_id=excluded.partner_id, locked=1, locked_at=COALESCE(locked_at,?), source='admin_dispute_override'
      `).run(shopId, newPartnerId, t, t, t)
    } else {
      db.prepare('DELETE FROM shop_referrals WHERE shop_id=?').run(shopId)
    }
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'partner.referral_override',
      targetType: 'shop', targetId: shopId, reason, requestId: ctx.requestId,
      before, after: { referrer: s.referrer }, createdAt: t
    })
    return { shopId, referrer: s.referrer }
  })
}

function listSupport(db, state) {
  const metaMap = new Map(db.prepare('SELECT * FROM support_tickets').all().map(r => [r.id, r]))
  const tickets = (state.tickets || []).map(t => {
    const meta = metaMap.get(t.id)
    return {
      id: t.id,
      shopId: t.shop,
      orderId: t.order || null,
      maskedCustomer: t.phone ? maskPhone(t.phone) : null,
      message: t.message,
      reply: t.reply || '',
      status: meta?.status || t.status,
      category: meta?.category || 'General',
      priority: meta?.priority || 'Normal',
      ownerStaff: meta?.owner_staff || null,
      slaAt: meta?.sla_at || null,
      escalated: !!meta?.escalated,
      notes: meta ? JSON.parse(meta.notes_json || '[]') : []
    }
  })
  return { tickets }
}

function updateSupportTicket(db, state, ticketId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const ticket = (state.tickets || []).find(x => x.id === ticketId)
  check(ticket, 'Ticket not found.', 404)
  const existing = db.prepare('SELECT * FROM support_tickets WHERE id=?').get(ticketId)
  const notes = existing ? JSON.parse(existing.notes_json || '[]') : []
  if (payload.note) notes.push({ by: ctx.actor, text: String(payload.note).slice(0, 400), time: t })
  const status = ['Open', 'Answered', 'Resolved', 'Escalated'].includes(payload.status) ? payload.status : (existing?.status || ticket.status)
  const category = String(payload.category || existing?.category || 'General').slice(0, 40)
  const priority = ['Low', 'Normal', 'High', 'Urgent'].includes(payload.priority) ? payload.priority : (existing?.priority || 'Normal')
  const escalated = payload.escalated !== undefined ? !!payload.escalated : !!existing?.escalated
  if (payload.reply) ticket.reply = String(payload.reply).slice(0, 1000)
  ticket.status = status

  db.prepare(`
    INSERT OR REPLACE INTO support_tickets(id,shop_id,order_id,category,priority,owner_staff,sla_at,escalated,notes_json,status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    ticketId, ticket.shop, ticket.order || null, category, priority,
    payload.ownerStaff || existing?.owner_staff || ctx.actor,
    existing?.sla_at || t + DAY_MS, escalated ? 1 : 0, JSON.stringify(notes),
    status, existing?.created_at || t, t
  )
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'support.update_ticket',
    targetType: 'ticket', targetId: ticketId, reason: payload.reason || 'Ticket updated',
    requestId: ctx.requestId, before: existing || null, after: { status, priority, escalated }, createdAt: t
  })
  return { id: ticketId, status, category, priority, escalated }
}

function getInfraHealth(db, state, objects, integrations, nowFn = Date.now) {
  const t = nowFn()
  const queueBacklog = db.prepare('SELECT COUNT(*) AS n FROM object_queue').get().n
  const fileCount = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)),0) AS bytes FROM files').get()
  const webhooks = db.prepare('SELECT COUNT(*) AS n, MAX(processed_at) AS last FROM webhook_events').get()
  const workers = Object.values(state.workers || {})
  const orders = state.orders || []
  const attempts = db.prepare('SELECT stage, COUNT(*) AS n FROM print_attempts GROUP BY stage').all()
  const attemptCounts = Object.fromEntries(attempts.map(a => [a.stage, a.n]))
  const payDiscrepancies = db.prepare("SELECT COUNT(*) AS n FROM payments WHERE status='NeedsReconciliation'").get().n
  const payoutFailures = db.prepare("SELECT COUNT(*) AS n FROM payout_requests WHERE status='Failed'").get().n +
    db.prepare("SELECT COUNT(*) AS n FROM withdrawal_requests WHERE status='Failed'").get().n
  const maxAgeMs = workers.length ? Math.max(...workers.map(w => Math.max(0, t - (w.seen || t)))) : 0
  return {
    checkedAtUtc: t,
    checkedAtIst: formatIST(t),
    source: 'Local SQLite + process metrics',
    api: { status: 'Healthy', nodeVersion: process.versions.node },
    database: { driver: 'node:sqlite', tables: db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n },
    storage: { mode: objects.mode, filesStored: fileCount.n, totalBytes: fileCount.bytes, r2QueueBacklog: queueBacklog },
    webhooks: { processedCount: webhooks.n, lastProcessedAt: webhooks.last || null },
    agents: {
      totalPaired: workers.length,
      healthy: workers.filter(w => t - w.seen < 30000 && !w.paused).length,
      stale: workers.filter(w => t - w.seen >= 30000).length,
      heartbeatExpectedSeconds: 60,
      staleThresholdSeconds: 90,
      heartbeatMaxAgeMs: maxAgeMs
    },
    observability: {
      queueDepth: orders.filter(o => ['Queued', 'Printing'].includes(o.status)).length,
      unknownCount: Object.values(state.claims || {}).filter(c => c.stage === 'Review').length,
      printingOutcomes: {
        completed: orders.filter(o => ['Ready', 'Collected'].includes(o.status)).length,
        reviewUnknown: attemptCounts.needs_confirmation || 0,
        claimed: attemptCounts.claimed || 0,
        printing: attemptCounts.printing || 0
      },
      paymentReconciliationDiscrepancies: payDiscrepancies,
      payoutFailures,
      documentContentAccessibleToAdmin: false
    },
    integrations: integrations.switches
  }
}

function listTeam(db) {
  const members = db.prepare('SELECT id,email,name,role,permissions_json,mfa_enabled,status,created_at,revoked_at FROM staff_members ORDER BY created_at DESC').all().map(m => ({
    ...m,
    email: maskEmail(m.email),
    permissions: JSON.parse(m.permissions_json || '[]')
  }))
  const sessions = db.prepare('SELECT id,staff_id,role,created_at,revoked_at FROM staff_sessions WHERE revoked_at IS NULL ORDER BY created_at DESC').all()
  return { members, sessions, availableRoles: Object.keys(ROLES) }
}

function inviteStaff(db, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const email = String(payload?.email || '').trim().toLowerCase()
  const name = String(payload?.name || '').trim()
  const role = String(payload?.role || '')
  const passcode = String(payload?.passcode || crypto.randomBytes(6).toString('hex'))
  check(/^[^ @]+@[^ @]+[.][^ @]+$/.test(email) && name.length >= 2, 'Valid email and name required.')
  check(Object.hasOwn(ROLES, role), 'Invalid role.')
  check(!db.prepare('SELECT 1 FROM staff_members WHERE email=?').get(email), 'Staff email already exists.')
  const id = 'stf_m_' + crypto.randomBytes(6).toString('hex')
  db.prepare('INSERT INTO staff_members(id,email,name,role,permissions_json,access_hash,mfa_enabled,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, email, name, role, JSON.stringify(ROLES[role]), hashText(passcode), payload.mfaEnabled ? 1 : 0, 'active', t)
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'team.invite',
    targetType: 'staff', targetId: id, reason: payload.reason || `Invited ${role}`,
    requestId: ctx.requestId, before: null, after: { role, email: maskEmail(email) }, createdAt: t
  })
  return { id, role, email: maskEmail(email) }
}

function revokeStaff(db, staffId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const m = db.prepare('SELECT * FROM staff_members WHERE id=?').get(staffId)
  check(m, 'Staff member not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Revoking staff requires an audit reason.')
  return withTx(db, () => {
    db.prepare("UPDATE staff_members SET status='revoked', revoked_at=? WHERE id=?").run(t, staffId)
    db.prepare('UPDATE staff_sessions SET revoked_at=? WHERE staff_id=? AND revoked_at IS NULL').run(t, staffId)
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'team.revoke',
      targetType: 'staff', targetId: staffId, reason, requestId: ctx.requestId,
      before: { status: m.status }, after: { status: 'revoked' }, createdAt: t
    })
    return { id: staffId, status: 'revoked' }
  })
}

function revokeStaffSessions(db, staffId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const m = db.prepare('SELECT * FROM staff_members WHERE id=?').get(staffId)
  check(m, 'Staff member not found.', 404)
  const reason = String(payload?.reason || 'Session revocation').trim()
  const info = db.prepare('UPDATE staff_sessions SET revoked_at=? WHERE staff_id=? AND revoked_at IS NULL').run(t, staffId)
  recordAudit(db, {
    actor: ctx.actor, actorRole: ctx.role, action: 'team.revoke_sessions',
    targetType: 'staff', targetId: staffId, reason, requestId: ctx.requestId,
    before: { activeSessionsRevoked: Number(info.changes || 0) }, after: { revokedAt: t }, createdAt: t
  })
  return { staffId, revokedCount: Number(info.changes || 0) }
}

function listAudit(db, query) {
  const q = String(query.get('q') || '').trim().toLowerCase()
  const rows = db.prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 300').all().map(r => ({
    id: r.id,
    actor: String(r.actor).includes('@') ? maskEmail(r.actor) : r.actor,
    actorRole: r.actor_role,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    reason: r.reason,
    requestId: r.request_id,
    before: r.before_json ? redactObject(JSON.parse(r.before_json)) : null,
    after: r.after_json ? redactObject(JSON.parse(r.after_json)) : null,
    createdAt: r.created_at,
    createdIst: formatIST(r.created_at)
  })).filter(r => !q || r.action.toLowerCase().includes(q) || r.targetId.toLowerCase().includes(q) || r.reason.toLowerCase().includes(q))
  return paginate(rows, query)
}

function exportAuditCsv(db, query) {
  const rows = listAudit(db, query).items
  const escCsv = v => '"' + String(v ?? '').replaceAll('"', '""') + '"'
  const header = 'ID,UTC,IST,Actor,Role,Action,TargetType,TargetID,Reason,RequestID\n'
  return header + rows.map(r => [r.id, r.createdAt, r.createdIst, r.actor, r.actorRole, r.action, r.targetType, r.targetId, r.reason, r.requestId].map(escCsv).join(',')).join('\n')
}

function getSettings(db) {
  const versions = db.prepare('SELECT * FROM platform_settings ORDER BY version_number DESC').all().map(r => ({
    ...r,
    data: JSON.parse(r.data_json)
  }))
  return { current: versions.find(v => v.status === 'published') || versions[0], versions }
}

function publishSettings(db, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Settings publish requires an audit reason.')
  const current = db.prepare("SELECT * FROM platform_settings WHERE status='published' ORDER BY version_number DESC LIMIT 1").get()
  const nextVer = (db.prepare('SELECT COALESCE(MAX(version_number),0) AS m FROM platform_settings').get().m || 0) + 1
  const prevData = current ? JSON.parse(current.data_json) : {}
  const nextData = { ...prevData, ...(payload.data || {}) }
  const id = 'settings_v' + nextVer
  return withTx(db, () => {
    db.prepare("UPDATE platform_settings SET status='superseded' WHERE status='published'").run()
    db.prepare("INSERT INTO platform_settings(id,version_number,status,data_json,reason,published_by,published_at,created_at) VALUES(?,?,?,?,?,?,?,?)")
      .run(id, nextVer, 'published', JSON.stringify(nextData), reason, ctx.actor, t, t)
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'settings.publish',
      targetType: 'settings', targetId: id, reason, requestId: ctx.requestId,
      before: prevData, after: nextData, createdAt: t
    })
    return getSettings(db)
  })
}

module.exports = {
  ROLES,
  maskPhone,
  maskEmail,
  redactObject,
  resolveAdminContext,
  requireAdmin,
  staffLogin,
  getOverview,
  listShops,
  getShopDetail,
  setShopSuspension,
  listOrders,
  retryOrderGroup,
  refundOrder,
  listDevices,
  sendDeviceCommand,
  listPrinters,
  listFinance,
  runDailyReconciliation,
  approvePayout,
  processWebhook,
  listPartners,
  listKycQueue,
  reviewKycSubmission,
  assignPartnerTask: partnerService.assignPartnerTask,
  decidePartner,
  changePartnerReferral,
  listSupport,
  updateSupportTicket,
  getInfraHealth,
  listTeam,
  inviteStaff,
  revokeStaff,
  revokeStaffSessions,
  listAudit,
  exportAuditCsv,
  getSettings,
  publishSettings
}
