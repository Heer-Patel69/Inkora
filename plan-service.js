const crypto = require('node:crypto')
const { recordAudit, withTx } = require('./migrations')

const VALID_CYCLES = ['monthly', 'yearly', 'lifetime', 'day_pass']
const DAY_MS = 86400000

const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }

function parseJson(str, fallback) {
  try { return str ? JSON.parse(str) : fallback } catch { return fallback }
}

function hydrateVersion(db, v) {
  if (!v) return null
  const prices = db.prepare('SELECT id,cycle,amount_paise,visible,effective_at FROM plan_prices WHERE plan_version_id=? ORDER BY cycle').all(v.id)
  const ent = db.prepare('SELECT * FROM plan_entitlements WHERE plan_version_id=?').get(v.id)
  return {
    id: v.id,
    planId: v.plan_id,
    versionNumber: v.version_number,
    status: v.status,
    badge: v.badge,
    name: parseJson(v.name_json, { en: v.plan_id }),
    description: parseJson(v.description_json, { en: '' }),
    highlights: parseJson(v.highlights_json, { en: [] }),
    excluded: parseJson(v.excluded_json, { en: [] }),
    trialDays: v.trial_days,
    graceDays: v.grace_days,
    effectiveAt: v.effective_at,
    publishedAt: v.published_at,
    publishedBy: v.published_by,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
    prices: prices.map(p => ({
      id: p.id,
      cycle: p.cycle,
      amountPaise: p.amount_paise,
      visible: !!p.visible,
      effectiveAt: p.effective_at
    })),
    entitlements: ent ? {
      maxAgents: ent.max_agents,
      maxPrinters: ent.max_printers,
      maxEmployees: ent.max_employees,
      unlimitedAgents: !!ent.unlimited_agents,
      unlimitedPrinters: !!ent.unlimited_printers,
      unlimitedEmployees: !!ent.unlimited_employees,
      unlimitedPages: !!ent.unlimited_pages,
      unlimitedOrders: !!ent.unlimited_orders,
      deviceCapPending: !!ent.device_cap_pending,
      features: parseJson(ent.features_json, [])
    } : null
  }
}

function getLatestPublishedVersion(db, planId) {
  const row = db.prepare(
    "SELECT * FROM plan_versions WHERE plan_id=? AND status='published' ORDER BY version_number DESC LIMIT 1"
  ).get(planId)
  return hydrateVersion(db, row)
}

function getPublishedCatalog(db) {
  const plans = db.prepare("SELECT * FROM plans WHERE status='active' ORDER BY display_order ASC, created_at ASC").all()
  const items = []
  for (const p of plans) {
    const v = getLatestPublishedVersion(db, p.id)
    if (!v) continue
    items.push({
      id: p.id,
      slug: p.slug,
      legacyKey: p.legacy_key,
      displayOrder: p.display_order,
      versionId: v.id,
      versionNumber: v.versionNumber,
      badge: v.badge,
      name: v.name,
      description: v.description,
      highlights: v.highlights,
      excluded: v.excluded,
      trialDays: v.trialDays,
      graceDays: v.graceDays,
      effectiveAt: v.effectiveAt,
      publishedAt: v.publishedAt,
      prices: v.prices.filter(pr => pr.visible),
      entitlements: v.entitlements
    })
  }
  const addons = db.prepare("SELECT * FROM addon_versions WHERE status='published' ORDER BY code ASC").all().map(a => ({
    id: a.id,
    code: a.code,
    name: a.name,
    cycle: a.cycle,
    amountPaise: a.amount_paise,
    exemptPlans: parseJson(a.exempt_plans_json, []),
    effectiveAt: a.effective_at
  }))
  const features = db.prepare('SELECT key,label,description,category FROM feature_registry ORDER BY category,key').all()
  return { plans: items, addons, features }
}

function syncLegacyCatalog(db, state) {
  const pub = getPublishedCatalog(db)
  const bonuses = { cyan: 5000, magenta: 20000, yellow: 40000 }
  const cmy = ['cyan', 'magenta', 'yellow'].map(id => {
    const p = pub.plans.find(x => x.id === id)
    if (!p) return null
    const price = cyc => p.prices.find(x => x.cycle === cyc)?.amountPaise ?? 0
    return {
      name: p.name.en,
      agents: p.entitlements.unlimitedAgents ? null : p.entitlements.maxAgents,
      printers: p.entitlements.unlimitedPrinters ? null : p.entitlements.maxPrinters,
      Monthly: price('monthly'),
      Yearly: price('yearly'),
      Lifetime: price('lifetime'),
      bonus: bonuses[id] || 5000
    }
  }).filter(Boolean)
  const printerAddon = pub.addons.find(a => a.code === 'extra_printer')?.amountPaise ?? 14900
  const agentAddon = pub.addons.find(a => a.code === 'extra_agent')?.amountPaise ?? 9900
  const passPlan = pub.plans.find(x => x.id === 'daypass')?.prices.find(x => x.cycle === 'day_pass')?.amountPaise ?? 2900
  const nextVer = Math.max(state?.catalog?.version || 1, ...pub.plans.map(p => p.versionNumber || 1))
  if (state) {
    state.catalog = {
      version: nextVer,
      extraPrinter: printerAddon,
      extraAgent: agentAddon,
      pass: passPlan,
      plans: cmy
    }
  }
  return state?.catalog
}

function getAdminPlans(db, state) {
  const plans = db.prepare('SELECT * FROM plans ORDER BY display_order ASC, created_at ASC').all()
  const features = db.prepare('SELECT key,label,description,category FROM feature_registry ORDER BY category,key').all()
  const addons = db.prepare('SELECT * FROM addon_versions ORDER BY created_at DESC').all().map(a => ({
    id: a.id,
    code: a.code,
    name: a.name,
    cycle: a.cycle,
    amountPaise: a.amount_paise,
    exemptPlans: parseJson(a.exempt_plans_json, []),
    status: a.status,
    effectiveAt: a.effective_at
  }))
  const snapshots = db.prepare("SELECT plan_id, plan_version_id, COUNT(*) AS n FROM subscription_entitlement_snapshots WHERE status='active' GROUP BY plan_id, plan_version_id").all()
  const out = plans.map(p => {
    const versions = db.prepare('SELECT * FROM plan_versions WHERE plan_id=? ORDER BY version_number DESC').all(p.id).map(v => hydrateVersion(db, v))
    const activeCount = snapshots.filter(s => s.plan_id === p.id).reduce((acc, s) => acc + s.n, 0)
    const legacyCount = (state?.shops || []).filter(s => s.plan && (s.plan.toLowerCase() === p.id || s.plan === p.legacy_key)).length
    return {
      id: p.id,
      slug: p.slug,
      legacyKey: p.legacy_key,
      displayOrder: p.display_order,
      status: p.status,
      activeSubscribers: activeCount || legacyCount,
      versions
    }
  })
  return { plans: out, features, addons }
}

function validateFeatureKeys(db, features) {
  check(Array.isArray(features), 'Features must be an array.')
  const valid = new Set(db.prepare('SELECT key FROM feature_registry').all().map(r => r.key))
  for (const k of features) check(valid.has(k), `Unknown feature key "${k}". Arbitrary display text cannot grant capabilities.`)
  return [...new Set(features)]
}

function validatePrices(prices, nowMs) {
  check(Array.isArray(prices) && prices.length > 0, 'Provide at least one billing price.')
  const seen = new Set()
  return prices.map(pr => {
    check(pr && VALID_CYCLES.includes(pr.cycle), 'Invalid billing cycle: ' + pr?.cycle)
    check(!seen.has(pr.cycle), 'Duplicate billing cycle: ' + pr.cycle)
    seen.add(pr.cycle)
    const amt = Number(pr.amountPaise)
    check(Number.isSafeInteger(amt) && amt >= 0 && amt <= 100000000, 'Price must be an integer in paise.')
    return {
      cycle: pr.cycle,
      amountPaise: amt,
      visible: pr.visible !== false,
      effectiveAt: Number.isSafeInteger(pr.effectiveAt) ? pr.effectiveAt : nowMs
    }
  })
}

function validateEntitlements(db, ent, existingCommitted) {
  check(ent && typeof ent === 'object', 'Entitlements are required.')
  const unlimitedAgents = !!ent.unlimitedAgents
  const unlimitedPrinters = !!ent.unlimitedPrinters
  const unlimitedEmployees = !!ent.unlimitedEmployees
  const maxAgents = unlimitedAgents ? 0 : Number(ent.maxAgents ?? 1)
  const maxPrinters = unlimitedPrinters ? 0 : Number(ent.maxPrinters ?? 1)
  const maxEmployees = unlimitedEmployees ? 0 : Number(ent.maxEmployees ?? 1)
  check(Number.isInteger(maxAgents) && maxAgents >= 0 && maxAgents <= 1000, 'Invalid maxAgents.')
  check(Number.isInteger(maxPrinters) && maxPrinters >= 0 && maxPrinters <= 1000, 'Invalid maxPrinters.')
  check(Number.isInteger(maxEmployees) && maxEmployees >= 0 && maxEmployees <= 1000, 'Invalid maxEmployees.')
  const unlimitedPages = ent.unlimitedPages !== false
  const unlimitedOrders = ent.unlimitedOrders !== false
  if (existingCommitted) {
    check(unlimitedPages && unlimitedOrders, 'Unlimited pages and orders must be preserved in committed plans.')
  }
  const features = validateFeatureKeys(db, ent.features || [])
  return {
    maxAgents,
    maxPrinters,
    maxEmployees,
    unlimitedAgents,
    unlimitedPrinters,
    unlimitedEmployees,
    unlimitedPages,
    unlimitedOrders,
    deviceCapPending: !!ent.deviceCapPending,
    features
  }
}

function normalizeLocalized(obj, fallback) {
  if (!obj || typeof obj !== 'object') return { en: String(fallback || ''), hi: '', gu: '' }
  return {
    en: String(obj.en ?? fallback ?? '').trim().slice(0, 300),
    hi: String(obj.hi ?? '').trim().slice(0, 300),
    gu: String(obj.gu ?? '').trim().slice(0, 300)
  }
}

function normalizeHighlights(obj) {
  const clean = arr => Array.isArray(arr) ? arr.map(x => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 12) : []
  return {
    en: clean(obj?.en),
    hi: clean(obj?.hi),
    gu: clean(obj?.gu)
  }
}

function writeVersionData(db, versionId, payload, nowMs, existingCommitted) {
  const prices = validatePrices(payload.prices, nowMs)
  const ent = validateEntitlements(db, payload.entitlements, existingCommitted)
  const name = normalizeLocalized(payload.name, payload.planId)
  check(name.en.length >= 2, 'English plan name is required.')
  const description = normalizeLocalized(payload.description, '')
  const highlights = normalizeHighlights(payload.highlights)
  const excluded = normalizeHighlights(payload.excluded)
  const badge = String(payload.badge || '').trim().slice(0, 32)
  const trialDays = Number.isInteger(payload.trialDays) && payload.trialDays >= 0 && payload.trialDays <= 365 ? payload.trialDays : 30
  const graceDays = Number.isInteger(payload.graceDays) && payload.graceDays >= 0 && payload.graceDays <= 90 ? payload.graceDays : 3
  const effectiveAt = Number.isSafeInteger(payload.effectiveAt) ? payload.effectiveAt : nowMs

  db.prepare(`
    UPDATE plan_versions
    SET badge=?, name_json=?, description_json=?, highlights_json=?, excluded_json=?,
        trial_days=?, grace_days=?, effective_at=?, updated_at=?
    WHERE id=?
  `).run(
    badge, JSON.stringify(name), JSON.stringify(description), JSON.stringify(highlights),
    JSON.stringify(excluded), trialDays, graceDays, effectiveAt, nowMs, versionId
  )
  db.prepare('DELETE FROM plan_prices WHERE plan_version_id=?').run(versionId)
  const insPrice = db.prepare('INSERT INTO plan_prices(id,plan_version_id,cycle,amount_paise,visible,effective_at) VALUES(?,?,?,?,?,?)')
  for (const pr of prices) {
    insPrice.run(versionId + '_' + pr.cycle, versionId, pr.cycle, pr.amountPaise, pr.visible ? 1 : 0, pr.effectiveAt)
  }
  db.prepare(`
    INSERT OR REPLACE INTO plan_entitlements(
      plan_version_id,max_agents,max_printers,max_employees,
      unlimited_agents,unlimited_printers,unlimited_employees,
      unlimited_pages,unlimited_orders,device_cap_pending,features_json
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    versionId, ent.maxAgents, ent.maxPrinters, ent.maxEmployees,
    ent.unlimitedAgents ? 1 : 0, ent.unlimitedPrinters ? 1 : 0, ent.unlimitedEmployees ? 1 : 0,
    ent.unlimitedPages ? 1 : 0, ent.unlimitedOrders ? 1 : 0, ent.deviceCapPending ? 1 : 0,
    JSON.stringify(ent.features)
  )
}

function createPlan(db, payload, actorCtx) {
  const t = Date.now()
  const slug = String(payload.slug || payload.name?.en || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 32)
  check(slug.length >= 2, 'Enter a valid plan slug.')
  check(!db.prepare('SELECT 1 FROM plans WHERE id=? OR slug=?').get(slug, slug), 'Plan slug already exists.')
  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order),0) AS m FROM plans').get().m
  const displayOrder = Number.isInteger(payload.displayOrder) ? payload.displayOrder : maxOrder + 1
  const versionId = slug + '_v1'
  return withTx(db, () => {
    db.prepare('INSERT INTO plans(id,slug,legacy_key,display_order,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
      .run(slug, slug, payload.legacyKey ? String(payload.legacyKey).slice(0, 24) : null, displayOrder, 'active', t, t)
    db.prepare('INSERT INTO plan_versions(id,plan_id,version_number,status,badge,name_json,description_json,highlights_json,excluded_json,trial_days,grace_days,effective_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(versionId, slug, 1, 'draft', '', '{}', '{}', '{}', '{}', 30, 3, t, t, t)
    writeVersionData(db, versionId, { ...payload, planId: slug }, t, false)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role,
      action: 'plan.create_draft', targetType: 'plan', targetId: slug,
      reason: payload.reason || 'Created plan draft', requestId: actorCtx.requestId,
      before: null, after: hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=?').get(versionId)), createdAt: t
    })
    return hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=?').get(versionId))
  })
}

function saveDraft(db, planId, payload, actorCtx) {
  const t = Date.now()
  const plan = db.prepare('SELECT * FROM plans WHERE id=?').get(planId)
  check(plan, 'Unknown plan.', 404)
  let draftRow = db.prepare("SELECT * FROM plan_versions WHERE plan_id=? AND status='draft' ORDER BY version_number DESC LIMIT 1").get(planId)
  const latestPub = getLatestPublishedVersion(db, planId)
  const before = draftRow ? hydrateVersion(db, draftRow) : latestPub

  return withTx(db, () => {
    if (Number.isInteger(payload.displayOrder)) {
      db.prepare('UPDATE plans SET display_order=?, updated_at=? WHERE id=?').run(payload.displayOrder, t, planId)
    }
    if (!draftRow) {
      const nextNum = db.prepare('SELECT COALESCE(MAX(version_number),0) AS m FROM plan_versions WHERE plan_id=?').get(planId).m + 1
      const vid = `${planId}_v${nextNum}`
      db.prepare('INSERT INTO plan_versions(id,plan_id,version_number,status,badge,name_json,description_json,highlights_json,excluded_json,trial_days,grace_days,effective_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(vid, planId, nextNum, 'draft', latestPub?.badge || '', '{}', '{}', '{}', '{}', 30, 3, t, t, t)
      draftRow = db.prepare('SELECT * FROM plan_versions WHERE id=?').get(vid)
    }
    const base = before || {}
    const merged = {
      planId,
      badge: payload.badge ?? base.badge,
      name: payload.name ?? base.name,
      description: payload.description ?? base.description,
      highlights: payload.highlights ?? base.highlights,
      excluded: payload.excluded ?? base.excluded,
      trialDays: payload.trialDays ?? base.trialDays,
      graceDays: payload.graceDays ?? base.graceDays,
      effectiveAt: payload.effectiveAt ?? t,
      prices: payload.prices ?? base.prices,
      entitlements: payload.entitlements ?? base.entitlements
    }
    writeVersionData(db, draftRow.id, merged, t, !!latestPub)
    const after = hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=?').get(draftRow.id))
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role,
      action: 'plan.save_draft', targetType: 'plan', targetId: planId,
      reason: payload.reason || 'Updated plan draft', requestId: actorCtx.requestId,
      before, after, createdAt: t
    })
    return after
  })
}

function previewPlan(db, state, planId, payload = {}) {
  const plan = db.prepare('SELECT * FROM plans WHERE id=?').get(planId)
  check(plan, 'Unknown plan.', 404)
  const target = payload.versionId
    ? hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=? AND plan_id=?').get(payload.versionId, planId))
    : hydrateVersion(db, db.prepare("SELECT * FROM plan_versions WHERE plan_id=? AND status='draft' ORDER BY version_number DESC LIMIT 1").get(planId))
  check(target, 'No draft version to preview.')
  const live = getLatestPublishedVersion(db, planId)
  const activeSnapshots = db.prepare("SELECT * FROM subscription_entitlement_snapshots WHERE plan_id=? AND status='active'").all(planId)
  const legacyShops = (state?.shops || []).filter(s => s.plan && (s.plan.toLowerCase() === planId || s.plan === plan.legacy_key))
  const impactedDeviceShops = []
  if (target.entitlements && !target.entitlements.unlimitedPrinters) {
    for (const s of state?.shops || []) {
      const onPlan = activeSnapshots.some(sn => sn.shop_id === s.id) || (s.plan && (s.plan.toLowerCase() === planId || s.plan === plan.legacy_key))
      if (!onPlan) continue
      const activePrinters = (s.printers || []).filter(p => p.active).length
      if (activePrinters > target.entitlements.maxPrinters) {
        impactedDeviceShops.push({ shopId: s.id, name: s.name, activePrinters, newLimit: target.entitlements.maxPrinters })
      }
    }
  }
  const priceDiffs = []
  const livePriceMap = new Map((live?.prices || []).map(p => [p.cycle, p.amountPaise]))
  for (const pr of target.prices) {
    const oldAmt = livePriceMap.get(pr.cycle)
    if (oldAmt !== pr.amountPaise) {
      priceDiffs.push({ cycle: pr.cycle, beforePaise: oldAmt ?? null, afterPaise: pr.amountPaise })
    }
  }
  return {
    planId,
    draftVersion: target.versionNumber,
    liveVersion: live?.versionNumber || null,
    affectedActiveSnapshots: activeSnapshots.length,
    affectedLegacyShops: legacyShops.length,
    impactedDeviceShops,
    priceDiffs,
    entitlementChanges: {
      before: live?.entitlements || null,
      after: target.entitlements
    },
    customerProtection: [
      'New purchases use published prices immediately after effective timestamp.',
      'Existing prepaid and lifetime entitlement snapshots remain intact.',
      'Recurring renewals require notice and mandate/provider checks before price increase.'
    ]
  }
}

function publishPlan(db, state, planId, payload, actorCtx) {
  const t = Date.now()
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Publishing requires an explicit audit reason.')
  const plan = db.prepare('SELECT * FROM plans WHERE id=?').get(planId)
  check(plan, 'Unknown plan.', 404)
  return withTx(db, () => {
    let targetRow
    if (payload?.fromVersionId) {
      const src = hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=? AND plan_id=?').get(payload.fromVersionId, planId))
      check(src, 'Source version not found.', 404)
      const nextNum = db.prepare('SELECT COALESCE(MAX(version_number),0) AS m FROM plan_versions WHERE plan_id=?').get(planId).m + 1
      const vid = `${planId}_v${nextNum}`
      db.prepare('INSERT INTO plan_versions(id,plan_id,version_number,status,badge,name_json,description_json,highlights_json,excluded_json,trial_days,grace_days,effective_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(vid, planId, nextNum, 'draft', src.badge, '{}', '{}', '{}', '{}', src.trialDays, src.graceDays, t, t, t)
      writeVersionData(db, vid, { ...src, planId, effectiveAt: payload.effectiveAt || t }, t, true)
      targetRow = db.prepare('SELECT * FROM plan_versions WHERE id=?').get(vid)
    } else {
      targetRow = db.prepare("SELECT * FROM plan_versions WHERE plan_id=? AND status='draft' ORDER BY version_number DESC LIMIT 1").get(planId)
    }
    check(targetRow, 'No draft version available to publish.')
    const before = getLatestPublishedVersion(db, planId)
    const effectiveAt = Number.isSafeInteger(payload?.effectiveAt) ? payload.effectiveAt : t

    db.prepare("UPDATE plan_versions SET status='superseded', updated_at=? WHERE plan_id=? AND status='published'").run(t, planId)
    db.prepare("UPDATE plan_versions SET status='published', effective_at=?, published_at=?, published_by=?, updated_at=? WHERE id=?")
      .run(effectiveAt, t, actorCtx.actor, t, targetRow.id)
    db.prepare("UPDATE plans SET status='active', updated_at=? WHERE id=?").run(t, planId)
    const after = hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE id=?').get(targetRow.id))
    syncLegacyCatalog(db, state)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role,
      action: payload?.fromVersionId ? 'plan.rollback_publish' : 'plan.publish',
      targetType: 'plan', targetId: planId,
      reason, requestId: actorCtx.requestId,
      before, after, createdAt: t
    })
    return { published: after, impact: previewPlan(db, state, planId, { versionId: after.id }) }
  })
}

function duplicatePlan(db, planId, payload, actorCtx) {
  const srcPlan = db.prepare('SELECT * FROM plans WHERE id=?').get(planId)
  check(srcPlan, 'Plan not found.', 404)
  const srcVer = getLatestPublishedVersion(db, planId) || hydrateVersion(db, db.prepare('SELECT * FROM plan_versions WHERE plan_id=? ORDER BY version_number DESC LIMIT 1').get(planId))
  check(srcVer, 'Plan has no version to copy.')
  const newSlug = String(payload?.slug || `${planId}-copy-${crypto.randomBytes(2).toString('hex')}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 32)
  return createPlan(db, {
    slug: newSlug,
    badge: srcVer.badge,
    name: payload?.name || { en: srcVer.name.en + ' Copy', hi: srcVer.name.hi, gu: srcVer.name.gu },
    description: srcVer.description,
    highlights: srcVer.highlights,
    excluded: srcVer.excluded,
    trialDays: srcVer.trialDays,
    graceDays: srcVer.graceDays,
    prices: srcVer.prices,
    entitlements: srcVer.entitlements,
    reason: payload?.reason || `Duplicated from ${planId}`
  }, actorCtx)
}

function setPlanArchiveState(db, planId, archive, payload, actorCtx) {
  const t = Date.now()
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Audit reason required.')
  const plan = db.prepare('SELECT * FROM plans WHERE id=?').get(planId)
  check(plan, 'Plan not found.', 404)
  const nextStatus = archive ? 'archived' : 'active'
  const before = { status: plan.status }
  return withTx(db, () => {
    db.prepare('UPDATE plans SET status=?, updated_at=? WHERE id=?').run(nextStatus, t, planId)
    recordAudit(db, {
      actor: actorCtx.actor, actorRole: actorCtx.role,
      action: archive ? 'plan.archive' : 'plan.restore',
      targetType: 'plan', targetId: planId,
      reason, requestId: actorCtx.requestId,
      before, after: { status: nextStatus }, createdAt: t
    })
    return { id: planId, status: nextStatus }
  })
}

function resolveShopPlanId(db, shopPlanName) {
  if (!shopPlanName) return null
  const low = String(shopPlanName).toLowerCase()
  const row = db.prepare('SELECT id FROM plans WHERE lower(id)=? OR lower(legacy_key)=?').get(low, low)
  return row?.id || null
}

function getShopEntitlements(db, state, shopId, nowFn = Date.now) {
  const s = (state?.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const t = nowFn()
  const graceEnd = s.until ? s.until + 3 * DAY_MS : 0
  const inGrace = !!s.until && s.until <= t && t <= graceEnd
  const expired = !!s.until && t > graceEnd

  const snap = db.prepare("SELECT * FROM subscription_entitlement_snapshots WHERE shop_id=? AND status='active' ORDER BY created_at DESC LIMIT 1").get(shopId)
  if (snap) {
    const ent = parseJson(snap.entitlements_json, {})
    const activeWindow = snap.expires_at === 0 || snap.expires_at > t
    return {
      shopId,
      source: 'snapshot',
      snapshotId: snap.id,
      planId: snap.plan_id,
      planVersionId: snap.plan_version_id,
      cycle: snap.cycle,
      active: activeWindow && !s.banned,
      inGrace: !activeWindow && t <= snap.expires_at + 3 * DAY_MS,
      expired: !activeWindow && t > snap.expires_at + 3 * DAY_MS,
      graceUntil: snap.expires_at ? snap.expires_at + 3 * DAY_MS : 0,
      expiresAt: snap.expires_at,
      extraPrinters: snap.extra_printers,
      extraAgents: snap.extra_agents,
      entitlements: {
        ...ent,
        effectiveMaxPrinters: ent.unlimitedPrinters ? null : (ent.maxPrinters || 0) + (snap.extra_printers || 0),
        effectiveMaxAgents: ent.unlimitedAgents ? null : (ent.maxAgents || 0) + (snap.extra_agents || 0)
      }
    }
  }
  if (s.plan === 'Trial' || !s.until) {
    const maxPrinters = s.slots === null ? null : (s.slots || 2)
    return {
      shopId,
      source: 'trial_or_unactivated',
      planId: 'trial',
      planVersionId: null,
      cycle: 'trial',
      active: !!s.until && s.until > t && !s.banned,
      inGrace,
      expired,
      graceUntil: graceEnd,
      expiresAt: s.until || 0,
      extraPrinters: 0,
      extraAgents: 0,
      entitlements: {
        maxAgents: s.agentCap ?? 1,
        maxPrinters: maxPrinters ?? 0,
        maxEmployees: 2,
        unlimitedAgents: s.agentCap === null,
        unlimitedPrinters: s.slots === null,
        unlimitedEmployees: false,
        unlimitedPages: true,
        unlimitedOrders: true,
        deviceCapPending: true,
        features: ['online_queue', 'walkin_tracking', 'coupons_tiers', 'analytics_reports'],
        effectiveMaxPrinters: maxPrinters,
        effectiveMaxAgents: s.agentCap === null ? null : (s.agentCap ?? 1)
      }
    }
  }
  const pid = resolveShopPlanId(db, s.plan)
  const pub = pid ? getLatestPublishedVersion(db, pid) : null
  const ent = pub?.entitlements || {
    maxAgents: s.agentCap ?? 1,
    maxPrinters: s.slots || 1,
    maxEmployees: 1,
    unlimitedAgents: s.agentCap === null,
    unlimitedPrinters: s.slots === null,
    unlimitedEmployees: false,
    unlimitedPages: true,
    unlimitedOrders: true,
    features: ['online_queue', 'walkin_tracking']
  }
  const extraPrinters = !ent.unlimitedPrinters && s.slots ? Math.max(0, s.slots - ent.maxPrinters) : 0
  return {
    shopId,
    source: pub ? 'published_fallback' : 'legacy_fallback',
    planId: pid || s.plan,
    planVersionId: pub?.id || null,
    cycle: 'monthly',
    active: s.until > t && !s.banned,
    inGrace,
    expired,
    graceUntil: graceEnd,
    expiresAt: s.until,
    extraPrinters,
    extraAgents: 0,
    entitlements: {
      ...ent,
      effectiveMaxPrinters: ent.unlimitedPrinters ? null : Math.max(ent.maxPrinters, s.slots || ent.maxPrinters),
      effectiveMaxAgents: ent.unlimitedAgents ? null : (s.agentCap ?? ent.maxAgents)
    }
  }
}

function createBillingQuote(db, state, shopId, payload, nowFn = Date.now) {
  const t = nowFn()
  const s = (state?.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const pid = resolveShopPlanId(db, payload.planId || payload.plan)
  const planRow = pid ? db.prepare("SELECT * FROM plans WHERE id=? AND status='active'").get(pid) : null
  check(planRow, 'Selected plan is unavailable.')
  const ver = getLatestPublishedVersion(db, pid)
  check(ver, 'Selected plan has no published version.')
  const cycle = String(payload.cycle || 'monthly').toLowerCase()
  const priceRow = ver.prices.find(p => p.cycle === cycle && p.visible)
  check(priceRow, `Billing cycle "${cycle}" is unavailable for this plan.`)

  const extraPrinters = Number(payload.extraPrinters ?? payload.extra ?? 0)
  const extraAgents = Number(payload.extraAgents ?? 0)
  check(Number.isSafeInteger(extraPrinters) && extraPrinters >= 0 && extraPrinters < 1000, 'Invalid extra printer count.')
  check(Number.isSafeInteger(extraAgents) && extraAgents >= 0 && extraAgents < 1000, 'Invalid extra agent count.')

  const printerAddon = db.prepare("SELECT * FROM addon_versions WHERE code='extra_printer' AND status='published' ORDER BY created_at DESC LIMIT 1").get()
  const agentAddon = db.prepare("SELECT * FROM addon_versions WHERE code='extra_agent' AND status='published' ORDER BY created_at DESC LIMIT 1").get()
  const printerExempt = printerAddon ? parseJson(printerAddon.exempt_plans_json, []).includes(pid) : true
  const agentExempt = agentAddon ? parseJson(agentAddon.exempt_plans_json, []).includes(pid) : true

  if (ver.entitlements?.unlimitedPrinters) check(extraPrinters === 0, 'Unlimited plans do not support extra printer add-ons.')
  if (ver.entitlements?.unlimitedAgents) check(extraAgents === 0, 'Unlimited plans do not support extra agent add-ons.')

  const printerCharge = printerExempt ? 0 : (printerAddon?.amount_paise || 0) * extraPrinters
  const agentCharge = agentExempt ? 0 : (agentAddon?.amount_paise || 0) * extraAgents
  const amountPaise = priceRow.amountPaise + printerCharge + agentCharge
  const quoteId = 'qt_' + crypto.randomBytes(10).toString('hex')
  const expiresAt = t + 15 * 60000

  db.prepare(`
    INSERT INTO billing_quotes(id,shop_id,plan_id,plan_version_id,cycle,extra_printers,extra_agents,amount_paise,currency,status,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(quoteId, shopId, pid, ver.id, cycle, extraPrinters, extraAgents, amountPaise, 'INR', 'open', expiresAt, t)

  return {
    id: quoteId,
    shopId,
    planId: pid,
    planVersionId: ver.id,
    versionNumber: ver.versionNumber,
    cycle,
    extraPrinters,
    extraAgents,
    amountPaise,
    currency: 'INR',
    expiresAt
  }
}

function validateQuoteForCheckout(db, quoteId, shopId, nowFn = Date.now) {
  const t = nowFn()
  const q = db.prepare('SELECT * FROM billing_quotes WHERE id=? AND shop_id=?').get(quoteId, shopId)
  check(q, 'Quote not found.', 404)
  check(q.status === 'open', 'Quote has already been used.')
  check(q.expires_at > t, 'Quote expired. Request a fresh quote.')
  const latest = getLatestPublishedVersion(db, q.plan_id)
  check(latest && latest.id === q.plan_version_id, 'Stale quote: plan pricing or entitlements changed. Refresh checkout.')
  return q
}

function createSubscriptionSnapshot(db, { shopId, planId, planVersionId, cycle, amountPaise, extraPrinters = 0, extraAgents = 0, entitlements, startsAt, expiresAt, providerRef = null }) {
  const id = 'snap_' + crypto.randomBytes(10).toString('hex')
  db.prepare("UPDATE subscription_entitlement_snapshots SET status='superseded' WHERE shop_id=? AND status='active'").run(shopId)
  db.prepare(`
    INSERT INTO subscription_entitlement_snapshots(
      id,shop_id,plan_id,plan_version_id,cycle,amount_paise,
      extra_printers,extra_agents,entitlements_json,status,starts_at,expires_at,provider_ref,created_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    id, shopId, planId, planVersionId, cycle, amountPaise,
    extraPrinters, extraAgents, JSON.stringify(entitlements), 'active',
    startsAt, expiresAt, providerRef, startsAt
  )
  return id
}

function applyShopSubscriptionChange(db, state, shopId, payload, actorCtx, nowFn = Date.now) {
  const t = nowFn()
  const s = (state?.shops || []).find(x => x.id === shopId)
  check(s, 'Shop not found.', 404)
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Subscription change requires an audit reason.')
  const action = String(payload?.action || '')
  const allowed = ['extend_trial', 'grant_complimentary', 'schedule_change', 'suspend_access', 'restore_access']
  check(allowed.includes(action), 'Unsupported subscription change action.')

  const before = {
    plan: s.plan,
    until: s.until,
    slots: s.slots === null ? null : (s.slots || 2),
    banned: !!s.banned,
    entitlements: getShopEntitlements(db, state, shopId, nowFn)
  }

  const reqId = 'scr_' + crypto.randomBytes(8).toString('hex')
  let status = 'applied'
  let targetPlanId = payload.planId || before.entitlements.planId
  let targetVer = targetPlanId && targetPlanId !== 'trial' ? getLatestPublishedVersion(db, targetPlanId) : null
  let impact = { activePrinters: (s.printers || []).filter(p => p.active).length, deviceLimitWarning: false, providerRequired: false }

  if (action === 'schedule_change') {
    check(targetVer, 'Target plan must have a published version.')
    const extraPrinters = Number(payload.extraPrinters || 0)
    const extraAgents = Number(payload.extraAgents || 0)
    check(Number.isInteger(extraPrinters) && extraPrinters >= 0 && extraPrinters <= 100, 'Invalid extra printers.')
    check(Number.isInteger(extraAgents) && extraAgents >= 0 && extraAgents <= 100, 'Invalid extra agents.')
    const newLimit = targetVer.entitlements.unlimitedPrinters ? null : targetVer.entitlements.maxPrinters + extraPrinters
    const activePrinters = (s.printers || []).filter(p => p.active).length
    impact.newPrinterLimit = newLimit
    impact.deviceLimitWarning = newLimit !== null && activePrinters > newLimit
    impact.ownerChoiceRequired = impact.deviceLimitWarning

    if (payload.requiresProviderPayment !== false) {
      status = 'pending_provider'
      impact.providerRequired = true
      impact.note = 'Awaiting verified payment provider confirmation; active subscription unchanged.'
      db.prepare(`
        INSERT INTO subscription_change_requests(id,shop_id,action,target_plan_id,target_version_id,cycle,extra_printers,extra_agents,status,reason,impact_json,actor,actor_role,created_at,applied_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(reqId, shopId, action, targetPlanId, targetVer.id, payload.cycle || 'monthly', extraPrinters, extraAgents, status, reason, JSON.stringify(impact), actorCtx.actor, actorCtx.role, t, null)
      recordAudit(db, {
        actor: actorCtx.actor, actorRole: actorCtx.role,
        action: 'subscription.change_pending_provider', targetType: 'shop', targetId: shopId,
        reason, requestId: actorCtx.requestId, before, after: { requestId: reqId, status, impact }, createdAt: t
      })
      return { requestId: reqId, status, impact }
    }
  }

  if (action === 'extend_trial') {
    const days = Number(payload.days || 7)
    check(Number.isInteger(days) && days >= 1 && days <= 90, 'Extend trial by 1 to 90 days.')
    s.until = Math.max(t, s.until || 0) + days * DAY_MS
    if (!s.plan) s.plan = 'Trial'
    impact.addedDays = days
  } else if (action === 'grant_complimentary') {
    check(targetVer, 'Target plan must have a published version.')
    const days = Number(payload.days || 30)
    check(Number.isInteger(days) && days >= 1 && days <= 365, 'Complimentary duration must be 1 to 365 days.')
    const cycle = payload.cycle || 'monthly'
    const newUntil = Math.max(t, s.until || 0) + days * DAY_MS
    s.plan = targetVer.name.en
    s.until = newUntil
    s.slots = targetVer.entitlements.unlimitedPrinters ? null : targetVer.entitlements.maxPrinters
    s.agentCap = targetVer.entitlements.unlimitedAgents ? null : targetVer.entitlements.maxAgents
    createSubscriptionSnapshot(db, {
      shopId,
      planId: targetVer.planId,
      planVersionId: targetVer.id,
      cycle,
      amountPaise: 0,
      extraPrinters: 0,
      extraAgents: 0,
      entitlements: targetVer.entitlements,
      startsAt: t,
      expiresAt: newUntil,
      providerRef: 'complimentary_admin'
    })
    impact.addedDays = days
    impact.grantedPlan = targetVer.planId
  } else if (action === 'suspend_access') {
    s.banned = true
  } else if (action === 'restore_access') {
    s.banned = false
  }

  db.prepare(`
    INSERT INTO subscription_change_requests(id,shop_id,action,target_plan_id,target_version_id,cycle,extra_printers,extra_agents,status,reason,impact_json,actor,actor_role,created_at,applied_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(reqId, shopId, action, targetPlanId || null, targetVer?.id || null, payload.cycle || null, 0, 0, status, reason, JSON.stringify(impact), actorCtx.actor, actorCtx.role, t, t)

  const after = {
    plan: s.plan,
    until: s.until,
    slots: s.slots,
    banned: !!s.banned,
    entitlements: getShopEntitlements(db, state, shopId, nowFn)
  }
  recordAudit(db, {
    actor: actorCtx.actor, actorRole: actorCtx.role,
    action: 'subscription.' + action, targetType: 'shop', targetId: shopId,
    reason, requestId: actorCtx.requestId, before, after, createdAt: t
  })
  return { requestId: reqId, status, impact, entitlements: after.entitlements }
}

function enforcePrinterLimit(db, state, shop, nextActiveCount, nowFn = Date.now) {
  const info = getShopEntitlements(db, state, shop.id, nowFn)
  const cap = info.entitlements.effectiveMaxPrinters
  if (cap !== null && nextActiveCount > cap) {
    throw err(`Your plan limits active printers to ${cap}.`, 403)
  }
}

function enforceFeature(db, state, shop, featureKey, nowFn = Date.now) {
  const info = getShopEntitlements(db, state, shop.id, nowFn)
  const list = info.entitlements.features || []
  if (!list.includes(featureKey)) {
    throw err(`Feature "${featureKey}" is not included in your current plan.`, 403)
  }
}

module.exports = {
  getPublishedCatalog,
  syncLegacyCatalog,
  getAdminPlans,
  getLatestPublishedVersion,
  createPlan,
  saveDraft,
  previewPlan,
  publishPlan,
  duplicatePlan,
  setPlanArchiveState,
  resolveShopPlanId,
  getShopEntitlements,
  createBillingQuote,
  validateQuoteForCheckout,
  createSubscriptionSnapshot,
  applyShopSubscriptionChange,
  enforcePrinterLimit,
  enforceFeature
}
