const crypto = require('node:crypto')
const { recordAudit, emitEvent, withTx } = require('./migrations')

const DAY_MS = 86400000
const err = (msg, status = 400) => Object.assign(new Error(msg), { status })
const check = (ok, msg, status = 400) => { if (!ok) throw err(msg, status) }
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex')

function getActiveRule(db) {
  const r = db.prepare('SELECT * FROM commission_rule_versions ORDER BY version DESC LIMIT 1').get() || {}
  return {
    version: r.version ?? 1,
    activation_cyan_paise: r.activation_cyan_paise ?? 5000,
    activation_magenta_paise: r.activation_magenta_paise ?? 20000,
    activation_yellow_paise: r.activation_yellow_paise ?? 40000,
    activation_key_paise: r.activation_key_paise ?? 90000,
    yearly_cyan_paise: r.yearly_cyan_paise ?? 50000,
    yearly_magenta_paise: r.yearly_magenta_paise ?? 200000,
    yearly_yellow_paise: r.yearly_yellow_paise ?? 400000,
    yearly_key_paise: r.yearly_key_paise ?? 900000,
    tier1_bps: r.tier1_bps ?? 1000,
    tier2_bps: r.tier2_bps ?? 1500,
    tier2_min_shops: r.tier2_min_shops ?? 11,
    hold_days: r.hold_days ?? 7,
    min_withdraw_paise: r.min_withdraw_paise ?? 50000,
    upgrade_bonus_paise: r.upgrade_bonus_paise ?? 20000,
    pct_base_approved: Number(r.pct_base_approved || 0)
  }
}

function appendPartnerLedger(db, { partnerId, bucket, entryType, deltaPaise, sourceId = null, payoutRequestId = null, shopId = null, ruleVersion = 1, note = '', createdAt }) {
  const id = 'ple_' + crypto.randomBytes(8).toString('hex')
  db.prepare(`
    INSERT OR IGNORE INTO partner_ledger_entries(id,partner_id,shop_id,commission_policy_version,source_payment_id,entry_type,bucket,amount_paise,release_at,withdrawal_id,note,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(id, partnerId, shopId, ruleVersion, sourceId, entryType, bucket, Number(deltaPaise), null, payoutRequestId, String(note || '').slice(0, 240), createdAt)
  return id
}

function syncLegacyPartners(db, state) {
  for (const p of state.partners || []) {
    const existing = db.prepare('SELECT id FROM partners WHERE id=?').get(p.id)
    if (!existing) {
      db.prepare(`
        INSERT OR IGNORE INTO partners(id,name,phone,email,city,college,status,code,kyc_status,payout_mode,access_hash,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(p.id, p.name, p.phone || '', p.email, p.city, p.college || '', p.status || 'Pending', p.code || null, p.kycStatus || 'Pending', 'manual', '', p.time || Date.now(), p.time || Date.now())
      if (p.code) {
        db.prepare('INSERT OR IGNORE INTO referral_codes(code,partner_id,active,created_at) VALUES(?,?,1,?)').run(p.code, p.id, p.time || Date.now())
      }
    }
  }
  for (const s of state.shops || []) {
    if (s.referrer) {
      db.prepare('INSERT OR IGNORE INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at) VALUES(?,?,?,?,?,?)')
        .run(s.id, s.referrer, s.billing?.length ? 1 : 0, s.billing?.length ? (s.billing[0].time || Date.now()) : null, 'legacy', Date.now())
    }
  }
  const sqlRefs = db.prepare('SELECT shop_id, partner_id, locked FROM shop_referrals').all()
  const refMap = new Map(sqlRefs.map(r => [r.shop_id, r]))
  for (const s of state.shops || []) {
    const r = refMap.get(s.id)
    if (r && (!s.referrer || r.locked)) s.referrer = r.partner_id
  }
}

function assignOrdinalSlab(db, partnerId, shopId, rule, t) {
  const existing = db.prepare('SELECT * FROM partner_shop_slabs WHERE partner_id=? AND shop_id=?').get(partnerId, shopId)
  if (existing) return existing
  const maxRow = db.prepare('SELECT COALESCE(MAX(ordinal_number), 0) AS mx FROM partner_shop_slabs WHERE partner_id=?').get(partnerId)
  const ordinal = Number(maxRow?.mx || 0) + 1
  const slabBps = ordinal >= rule.tier2_min_shops ? rule.tier2_bps : rule.tier1_bps
  const id = 'psl_' + crypto.randomBytes(8).toString('hex')
  db.prepare(`
    INSERT INTO partner_shop_slabs(id,partner_id,shop_id,ordinal_number,slab_bps,base_approved,assigned_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(id, partnerId, shopId, ordinal, slabBps, rule.pct_base_approved ? 1 : 0, t)
  db.prepare('UPDATE shop_referrals SET ordinal_number=?, slab_bps=?, reconciled_at=? WHERE shop_id=?')
    .run(ordinal, slabBps, t, shopId)
  return { id, partner_id: partnerId, shop_id: shopId, ordinal_number: ordinal, slab_bps: slabBps, base_approved: rule.pct_base_approved ? 1 : 0 }
}

function applyPartnerApplication(db, state, payload, nowFn = Date.now) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  const name = String(payload?.name || '').trim()
  const city = String(payload?.city || '').trim()
  const email = String(payload?.email || '').trim().toLowerCase()
  const phone = String(payload?.phone || '').trim()
  const college = String(payload?.college || '').trim().slice(0, 80)
  const passcode = String(payload?.passcode || '')
  check(name.length >= 2 && name.length <= 65, 'Enter your full name (2–65 characters).')
  check(city.length >= 2 && city.length <= 70, 'Enter your city.')
  check(/^[^ @]+@[^ @]+[.][^ @]+$/.test(email) && email.length <= 120, 'Enter a valid email address.')
  if (phone) check(/^[6-9]\d{9}$/.test(phone), 'Enter a valid 10-digit Indian mobile number.')
  check(payload?.termsAccepted !== false, 'Accept the partner terms before applying.')
  if (passcode) check(passcode.length >= 6, 'Partner passcode must be at least 6 characters.')

  let existing = (state.partners || []).find(p => p.email.toLowerCase() === email)
  if (existing && existing.status !== 'Declined') {
    if (passcode) db.prepare('UPDATE partners SET access_hash=?, updated_at=? WHERE id=?').run(hash(passcode), t, existing.id)
    return { id: existing.id, status: existing.status, duplicate: true }
  }

  const id = existing ? existing.id : crypto.randomBytes(16).toString('hex')
  const accessHash = passcode ? hash(passcode) : ''
  return withTx(db, () => {
    state.partners ??= []
    if (existing) {
      Object.assign(existing, { name, city, phone, college, status: 'Pending', time: t })
      db.prepare('UPDATE partners SET name=?,phone=?,city=?,college=?,status=?,rejection_reason=?,access_hash=COALESCE(NULLIF(?,\'\'),access_hash),updated_at=? WHERE id=?')
        .run(name, phone, city, college, 'Pending', '', accessHash, t, id)
    } else {
      state.partners.unshift({ id, name, city, email, phone, college, time: t, status: 'Pending' })
      db.prepare(`
        INSERT INTO partners(id,name,phone,email,city,college,status,rejection_reason,code,kyc_status,payout_mode,access_hash,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(id, name, phone, email, city, college, 'Pending', '', null, 'Pending', 'manual', accessHash, t, t)
    }
    db.prepare(`
      INSERT INTO partner_applications(id,partner_id,name,phone,email,city,college,terms_accepted,status,reason,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run('pap_' + crypto.randomBytes(8).toString('hex'), id, name, phone, email, city, college, 1, 'Pending', '', t)
    return { id, status: 'Pending' }
  })
}

function partnerDecision(db, state, partnerId, payload, ctx, nowFn = Date.now) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  const p = (state.partners || []).find(x => x.id === partnerId)
  check(p, 'Partner not found.', 404)
  const status = payload?.status || 'Approved'
  check(['Approved', 'Declined', 'Suspended'].includes(status), 'Invalid partner decision.')

  if (status === 'Approved') {
    check(String(p.name || '').trim().length >= 2, 'Incomplete application: missing partner name.')
    check(String(p.email || '').trim().includes('@'), 'Incomplete application: missing partner email.')
    check(String(p.city || '').trim().length >= 2, 'Incomplete application: missing partner city.')
    if (p.status === 'Approved' && p.code) {
      return { id: p.id, status: 'Approved', code: p.code, deduplicated: true, approvedAt: p.approvedAt || t, approvedBy: p.approvedBy || ctx.actor }
    }
  } else {
    check(String(payload?.reason || '').trim().length >= 3, `${status} requires an explicit audit reason.`)
  }

  const reason = status === 'Approved'
    ? (String(payload?.reason || '').trim() || 'partner_application_approved')
    : String(payload?.reason || '').trim()
  const before = { status: p.status, code: p.code || null }

  return withTx(db, () => {
    if (status === 'Approved' && !p.code) {
      p.code = crypto.randomBytes(5).toString('hex').toUpperCase()
    }
    p.status = status
    p.rejectionReason = status === 'Declined' ? reason : ''
    if (status === 'Approved') {
      p.approvedAt = t
      p.approvedBy = ctx.actor
    }
    db.prepare('UPDATE partners SET status=?, code=?, rejection_reason=?, approved_at=COALESCE(?,approved_at), approved_by=COALESCE(?,approved_by), updated_at=? WHERE id=?')
      .run(status, p.code || null, p.rejectionReason, status === 'Approved' ? t : null, status === 'Approved' ? ctx.actor : null, t, p.id)
    if (p.code) {
      db.prepare('INSERT OR REPLACE INTO referral_codes(code,partner_id,active,created_at) VALUES(?,?,?,?)')
        .run(p.code, p.id, status === 'Approved' ? 1 : 0, t)
    }
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'partner.' + status.toLowerCase(),
      targetType: 'partner', targetId: p.id, reason, requestId: ctx.requestId,
      before, after: { status, code: p.code || null, approvedBy: status === 'Approved' ? ctx.actor : undefined }, createdAt: t
    })
    return { id: p.id, status, code: p.code || null, deduplicated: false, approvedAt: p.approvedAt || null, approvedBy: p.approvedBy || null }
  })
}

function partnerLogin(db, state, user, payload, nowFn = Date.now) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  const email = String(payload?.email || '').trim().toLowerCase()
  const passcode = String(payload?.passcode || '')
  check(email && passcode, 'Email and passcode required.')
  const p = db.prepare('SELECT * FROM partners WHERE email=?').get(email)
  check(p && p.access_hash && p.access_hash === hash(passcode), 'Invalid partner credentials.', 403)
  check(p.status !== 'Suspended', 'Partner account is suspended.', 403)
  const sid = 'ps_' + crypto.randomBytes(12).toString('hex')
  db.prepare('INSERT INTO partner_sessions(id,partner_id,created_at) VALUES(?,?,?)').run(sid, p.id, t)
  user.partnerSessionId = sid
  return { partnerId: p.id, status: p.status, code: p.code }
}

function partnerLogout(db, user, nowFn = Date.now) {
  if (user?.partnerSessionId) {
    db.prepare('UPDATE partner_sessions SET revoked_at=? WHERE id=?').run(nowFn(), user.partnerSessionId)
    delete user.partnerSessionId
  }
  return { ok: true }
}

function resolvePartnerContext(db, state, user) {
  if (!user?.partnerSessionId) return null
  syncLegacyPartners(db, state)
  const row = db.prepare(`
    SELECT s.id AS sid, p.*
    FROM partner_sessions s
    JOIN partners p ON p.id = s.partner_id
    WHERE s.id=? AND s.revoked_at IS NULL
  `).get(user.partnerSessionId)
  return row || null
}

function requirePartner(db, state, user) {
  const ctx = resolvePartnerContext(db, state, user)
  check(ctx, 'Sign in to your partner account.', 403)
  return ctx
}

function validateAndBindReferral(db, state, user, payload, nowFn = Date.now) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  const code = String(payload?.code || '').trim().toUpperCase()
  check(code, 'Enter a referral code.')
  const p = db.prepare('SELECT * FROM partners WHERE code=?').get(code)
  check(p && p.status === 'Approved', 'Referral code is invalid or pending approval.', 400)

  if (payload?.bindShop) {
    const shop = (state.shops || []).find(s => s.id === user?.shop)
    check(shop, 'Sign in as shop owner to apply a referral code.', 403)
    check(p.email.toLowerCase() !== shop.owner.toLowerCase(), 'Self-referral is not permitted.', 400)
    const refRow = db.prepare('SELECT * FROM shop_referrals WHERE shop_id=?').get(shop.id)
    check(!refRow || !refRow.locked, 'Referral attribution is locked after first paid subscription.', 409)
    shop.referrer = p.id
    db.prepare(`
      INSERT INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at)
      VALUES(?,?,?,?,?,?)
      ON CONFLICT(shop_id) DO UPDATE SET partner_id=excluded.partner_id, source='checkout_bind'
    `).run(shop.id, p.id, 0, null, 'checkout_bind', t)
  }
  return { valid: true, partnerId: p.id, partnerName: p.name, code: p.code }
}

function releaseMatureCommissions(db, nowFn = Date.now) {
  const t = nowFn()
  const mature = db.prepare("SELECT * FROM commission_events WHERE status='Pending' AND release_at<=?").all(t)
  if (!mature.length) return 0
  return withTx(db, () => {
    let released = 0
    for (const c of mature) {
      db.prepare("UPDATE commission_events SET status='Available' WHERE id=? AND status='Pending'").run(c.id)
      appendPartnerLedger(db, { partnerId: c.partner_id, bucket: 'held', entryType: 'release_hold_debit', deltaPaise: -c.amount_paise, sourceId: c.id, shopId: c.shop_id, ruleVersion: c.rule_version, note: 'Hold matured after hold window', createdAt: t })
      appendPartnerLedger(db, { partnerId: c.partner_id, bucket: 'available', entryType: 'release_hold_credit', deltaPaise: c.amount_paise, sourceId: c.id, shopId: c.shop_id, ruleVersion: c.rule_version, note: 'Unlocked available balance', createdAt: t })
      released++
    }
    return released
  })
}

function computePartnerWallet(db, partnerId, nowFn = Date.now) {
  releaseMatureCommissions(db, nowFn)
  const events = db.prepare('SELECT * FROM commission_events WHERE partner_id=? ORDER BY created_at DESC').all(partnerId)
  const entries = db.prepare('SELECT * FROM wallet_entries WHERE partner_id=? ORDER BY created_at DESC').all(partnerId)

  let pendingPaise = 0
  let grossAvailableCredit = 0
  let reversedPaise = 0
  for (const e of events) {
    if (e.status === 'Pending') pendingPaise += e.amount_paise
    else if (e.status === 'Available') grossAvailableCredit += e.amount_paise
    else if (e.status === 'Reversed') reversedPaise += e.amount_paise
  }

  let reservedPaise = 0
  let paidPaise = 0
  for (const w of entries) {
    if (w.kind === 'payout_reserve') reservedPaise += w.amount_paise
    else if (w.kind === 'payout_release') reservedPaise -= w.amount_paise
    else if (w.kind === 'payout_paid') paidPaise += w.amount_paise
  }
  reservedPaise = Math.max(0, reservedPaise)
  const availablePaise = Math.max(0, grossAvailableCredit - reservedPaise - paidPaise)

  const ledgerEntries = db.prepare('SELECT * FROM partner_ledger_entries WHERE partner_id=? ORDER BY created_at DESC LIMIT 100').all(partnerId)

  return {
    pendingPaise,
    availablePaise,
    reservedPaise,
    paidPaise,
    reversedPaise,
    negativeAdjustmentPaise: Math.max(0, reservedPaise + paidPaise - grossAvailableCredit),
    events,
    entries,
    ledgerEntries
  }
}

function getPartnerWalletSummary(db, partnerId, nowFn = Date.now) {
  const w = computePartnerWallet(db, partnerId, nowFn)
  return {
    partnerId,
    availablePaise: w.availablePaise,
    pendingPaise: w.pendingPaise,
    reservedPaise: w.reservedPaise,
    paidPaise: w.paidPaise,
    reversedPaise: w.reversedPaise,
    negativeAdjustmentPaise: w.negativeAdjustmentPaise,
    withdrawable: w.negativeAdjustmentPaise === 0,
    ledgerEntries: w.ledgerEntries
  }
}

function countActivePayingReferredShops(db, state, partnerId, nowFn = Date.now) {
  const t = nowFn()
  return (state.shops || []).filter(s => s.referrer === partnerId && !s.banned && s.until > t && (s.billing || []).length > 0).length
}

function recordSubscriptionCommission(db, state, shop, { sourcePaymentId, planId, cycle, amountPaise, isFirstPaid, isUpgradeFromMonthly, nowFn = Date.now }) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  if (!shop.referrer) return null
  const partner = (state.partners || []).find(p => p.id === shop.referrer && p.status === 'Approved')
  if (!partner) return null
  if (cycle === 'trial' || cycle === 'day_pass' || planId === 'daypass' || amountPaise <= 0) return null // Free trial & ₹29 day pass yield zero commission

  const rule = getActiveRule(db)
  const activeCount = countActivePayingReferredShops(db, state, partner.id, nowFn)
  const tierBps = activeCount >= rule.tier2_min_shops ? rule.tier2_bps : rule.tier1_bps
  const holdUntil = t + rule.hold_days * DAY_MS

  return withTx(db, () => {
    // Lock referral after first successful paid subscription
    db.prepare(`
      INSERT INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at)
      VALUES(?,?,1,?,'paid_lock',?)
      ON CONFLICT(shop_id) DO UPDATE SET locked=1, locked_at=COALESCE(locked_at, ?)
    `).run(shop.id, partner.id, t, t, t)
    const slabRec = assignOrdinalSlab(db, partner.id, shop.id, rule, t)

    const created = []
    const addEvent = (eventType, commPaise, bps) => {
      if (commPaise <= 0) return
      const dup = db.prepare('SELECT 1 FROM commission_events WHERE source_payment_id=? AND event_type=?').get(sourcePaymentId, eventType)
      if (dup) return
      const eid = 'com_' + crypto.randomBytes(8).toString('hex')
      db.prepare(`
        INSERT INTO commission_events(id,partner_id,shop_id,source_payment_id,event_type,rule_version,tier_bps_snapshot,amount_paise,status,release_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)
      `).run(eid, partner.id, shop.id, sourcePaymentId, eventType, rule.version, bps, commPaise, 'Pending', holdUntil, t)
      db.prepare(`
        INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)
      `).run('wlt_' + crypto.randomBytes(8).toString('hex'), partner.id, 'commission_credit', 'credit', commPaise, eid, null, `${eventType} for ${shop.id}`, t)
      appendPartnerLedger(db, { partnerId: partner.id, bucket: 'held', entryType: eventType, deltaPaise: commPaise, sourceId: eid, shopId: shop.id, ruleVersion: rule.version, note: `${eventType} for ${shop.id}`, createdAt: t })
      emitEvent(db, { aggregateType: 'partner_ledger', aggregateId: eid, eventType: 'partner.commission', shopId: shop.id, payload: { partnerId: partner.id, eventType, amountPaise: commPaise, status: 'Pending' }, createdAt: t })

      partner.ledger ??= []
      partner.ledger.push({
        shop: shop.id,
        kind: eventType === 'activation' ? 'Activation' : eventType === 'upgrade_bonus' ? 'UpgradeBonus' : 'Renewal',
        amount: commPaise,
        time: t,
        availableAt: holdUntil
      })
      created.push({ id: eid, eventType, amountPaise: commPaise, tierBps: bps })
    }

    if (isFirstPaid && cycle === 'monthly') {
      const actAmt = planId === 'cyan'
        ? rule.activation_cyan_paise
        : planId === 'yellow'
          ? rule.activation_yellow_paise
          : planId === 'key'
            ? rule.activation_key_paise
            : rule.activation_magenta_paise
      addEvent('activation', actAmt, 0)
    } else if (isFirstPaid && cycle === 'yearly') {
      const yAmt = planId === 'cyan'
        ? rule.yearly_cyan_paise
        : planId === 'yellow'
          ? rule.yearly_yellow_paise
          : planId === 'key'
            ? rule.yearly_key_paise
            : rule.yearly_magenta_paise
      addEvent('activation', yAmt, 0)
    } else if (isUpgradeFromMonthly && ['yearly', 'lifetime'].includes(cycle)) {
      const alreadyBonused = db.prepare("SELECT 1 FROM commission_events WHERE shop_id=? AND event_type='upgrade_bonus' AND status!='Reversed'").get(shop.id)
      if (!alreadyBonused) addEvent('upgrade_bonus', rule.upgrade_bonus_paise, 0)
      addEvent('upgrade_commission', Math.round(amountPaise * rule.tier1_bps / 10000), rule.tier1_bps)
    } else if (!isFirstPaid) {
      addEvent('renewal', Math.round(amountPaise * tierBps / 10000), tierBps)
    }
    return created.map(c => ({ ...c, ordinalNumber: slabRec.ordinal_number, ordinalSlabBps: slabRec.slab_bps }))
  })
}

function reverseCommissionForPayment(db, state, sourcePaymentId, reason, nowFn = Date.now) {
  const t = nowFn()
  const events = db.prepare("SELECT * FROM commission_events WHERE source_payment_id=? AND status!='Reversed'").all(sourcePaymentId)
  if (!events.length) return []
  return withTx(db, () => {
    const out = []
    for (const ev of events) {
      const wasAvailable = ev.status === 'Available'
      db.prepare("UPDATE commission_events SET status='Reversed' WHERE id=?").run(ev.id)
      if (wasAvailable) {
        db.prepare(`
          INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at)
          VALUES(?,?,?,?,?,?,?,?,?)
        `).run('wlt_' + crypto.randomBytes(8).toString('hex'), ev.partner_id, 'commission_reversal_debit', 'debit', ev.amount_paise, ev.id, null, `Reversed: ${reason}`, t)
        appendPartnerLedger(db, { partnerId: ev.partner_id, bucket: 'available', entryType: 'reversal_debit', deltaPaise: -ev.amount_paise, sourceId: ev.id, shopId: ev.shop_id, ruleVersion: ev.rule_version, note: `Reversed: ${reason}`, createdAt: t })
      } else {
        appendPartnerLedger(db, { partnerId: ev.partner_id, bucket: 'held', entryType: 'reversal_hold_cancel', deltaPaise: -ev.amount_paise, sourceId: ev.id, shopId: ev.shop_id, ruleVersion: ev.rule_version, note: `Reversed while held: ${reason}`, createdAt: t })
      }
      appendPartnerLedger(db, { partnerId: ev.partner_id, bucket: 'reversed', entryType: 'reversed', deltaPaise: ev.amount_paise, sourceId: ev.id, shopId: ev.shop_id, ruleVersion: ev.rule_version, note: `Reversed: ${reason}`, createdAt: t })
      const p = (state.partners || []).find(x => x.id === ev.partner_id)
      if (p) {
        p.ledger ??= []
        p.ledger.push({ shop: ev.shop_id, kind: 'Reversal', amount: -ev.amount_paise, time: t })
      }
      out.push(ev.id)
    }
    return out
  })
}

function getPartnerDashboard(db, state, partner, nowFn = Date.now) {
  syncLegacyPartners(db, state)
  const wallet = computePartnerWallet(db, partner.id, nowFn)
  const rule = getActiveRule(db)
  const activeShops = countActivePayingReferredShops(db, state, partner.id, nowFn)
  const currentRatePct = activeShops >= rule.tier2_min_shops ? rule.tier2_bps / 100 : rule.tier1_bps / 100
  const beneficiaries = db.prepare('SELECT id,kind,masked_account,verified,created_at FROM payout_beneficiaries WHERE partner_id=? ORDER BY created_at DESC').all(partner.id)
  const payouts = db.prepare('SELECT id,amount_paise,gross_paise,fee_paise,tax_paise,net_paise,mode,status,reason,created_at,updated_at,settled_at FROM payout_requests WHERE partner_id=? ORDER BY created_at DESC LIMIT 25').all(partner.id)
  const kycRefs = db.prepare('SELECT id,provider,status,masked_pan,verified_at,created_at FROM partner_kyc_refs WHERE partner_id=? ORDER BY created_at DESC LIMIT 5').all(partner.id)
  const kycSub = db.prepare("SELECT id,status,id_type,id_last4,pan_masked,upi_masked,bank_masked,ifsc,pan_file_id,id_front_file_id,id_back_file_id,selfie_file_id,rejection_reason,revision,updated_at FROM kyc_submissions WHERE owner_type='partner' AND owner_id=?").get(partner.id)
  const shops = getPartnerShops(db, state, partner)
  const tasks = listPartnerTasks(db, state, partner)

  return {
    partner: {
      id: partner.id,
      name: partner.name,
      city: partner.city,
      email: partner.email,
      status: partner.status,
      rejectionReason: partner.rejection_reason || '',
      code: partner.code,
      kycStatus: kycSub?.status || partner.kyc_status,
      payoutMode: partner.payout_mode
    },
    tier: {
      activePayingShops: activeShops,
      currentRenewalRatePct: currentRatePct,
      nextTierThreshold: rule.tier2_min_shops,
      nextTierRatePct: rule.tier2_bps / 100,
      holdDays: rule.hold_days,
      minWithdrawPaise: rule.min_withdraw_paise,
      pctBaseApproved: !!rule.pct_base_approved,
      rewardSchedule: {
        magenta: { monthlyPaise: rule.activation_magenta_paise, yearlyPaise: rule.yearly_magenta_paise },
        yellow: { monthlyPaise: rule.activation_yellow_paise, yearlyPaise: rule.yearly_yellow_paise },
        key: { monthlyPaise: rule.activation_key_paise, yearlyPaise: rule.yearly_key_paise },
        cyan: { monthlyPaise: rule.activation_cyan_paise, yearlyPaise: rule.yearly_cyan_paise }
      }
    },
    wallet: {
      pendingPaise: wallet.pendingPaise,
      availablePaise: wallet.availablePaise,
      reservedPaise: wallet.reservedPaise,
      paidPaise: wallet.paidPaise,
      reversedPaise: wallet.reversedPaise,
      negativeAdjustmentPaise: wallet.negativeAdjustmentPaise
    },
    shopsSummary: {
      total: shops.length,
      active: shops.filter(s => s.status === 'Active').length,
      trial: shops.filter(s => s.status === 'Trial').length,
      expired: shops.filter(s => s.status === 'Expired').length,
      registered: shops.filter(s => s.onboardingStatus === 'Registered' || s.onboardingStatus === 'KYC Pending').length
    },
    shops,
    tasks,
    recentEvents: wallet.events.slice(0, 30),
    beneficiaries,
    kycRefs,
    kycSubmission: kycSub || null,
    payouts
  }
}

function getPartnerShops(db, state, partner) {
  syncLegacyPartners(db, state)
  const t = Date.now()
  const sqlRefIds = new Set(db.prepare('SELECT shop_id FROM shop_referrals WHERE partner_id=?').all(partner.id).map(r => r.shop_id))
  const slabs = new Map(db.prepare('SELECT shop_id, ordinal_number, slab_bps FROM partner_shop_slabs WHERE partner_id=?').all(partner.id).map(x => [x.shop_id, x]))
  const kycRows = new Map(db.prepare('SELECT shop_id, status FROM merchant_kyc_profiles').all().map(x => [x.shop_id, x.status]))
  const kycSubRows = new Map(db.prepare("SELECT owner_id, status FROM kyc_submissions WHERE owner_type='shop'").all().map(x => [x.owner_id, x.status]))

  return (state.shops || []).filter(s => s.referrer === partner.id || sqlRefIds.has(s.id)).map(s => {
    const hasPaid = (s.billing || []).some(b => Number(b.amount || 0) > 0)
    const status = s.banned ? 'Suspended' : !s.until ? 'Unactivated' : s.until <= t ? 'Expired' : !hasPaid ? 'Trial' : 'Active'
    const hasKycRow = kycSubRows.has(s.id) || kycRows.has(s.id)
    const kStatus = kycSubRows.get(s.id) || kycRows.get(s.id) || 'NotStarted'
    const onboardingStatus = s.banned
      ? 'Suspended'
      : status === 'Active' && hasPaid
        ? 'Paid Active'
        : status === 'Trial'
          ? 'Trial Active'
          : status === 'Expired'
            ? (hasPaid ? 'Expired' : 'Trial Expired')
            : kStatus === 'Verified'
              ? 'KYC Verified'
              : hasKycRow
                ? 'KYC Pending'
                : 'Registered'
    const slab = slabs.get(s.id)
    return {
      id: s.id,
      name: s.name,
      address: s.address,
      pin: s.pin,
      businessContact: s.owner,
      plan: s.plan,
      status,
      onboardingStatus,
      kycStatus: kStatus,
      ordinalNumber: slab?.ordinal_number || null,
      slabPct: slab ? slab.slab_bps / 100 : null,
      renewalDate: s.until || null,
      notice: 'Referred shop business contact only. Customer personal data, files, and printing revenue are strictly private.'
    }
  })
}

function listPartnerTasks(db, state, partner) {
  const rows = db.prepare('SELECT * FROM partner_service_tasks WHERE partner_id=? ORDER BY created_at DESC LIMIT 100').all(partner.id)
  const shopMap = new Map((state.shops || []).map(s => [s.id, s]))
  return rows.map(r => {
    const sh = shopMap.get(r.shop_id)
    return {
      id: r.id,
      shopId: r.shop_id,
      shopName: sh?.name || r.shop_id,
      shopAddress: sh?.address || '',
      shopContact: sh?.owner || '',
      title: r.title,
      description: r.description,
      priority: r.priority,
      status: r.status,
      resolutionNote: r.resolution_note,
      escalationReason: r.escalation_reason,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      resolvedAt: r.resolved_at
    }
  })
}

function assignPartnerTask(db, state, payload, adminCtx, nowFn = Date.now) {
  const t = nowFn()
  syncLegacyPartners(db, state)
  const partnerId = String(payload?.partnerId || '').trim()
  const shopId = String(payload?.shopId || '').trim()
  const title = String(payload?.title || '').trim()
  const description = String(payload?.description || '').trim()
  const priority = ['low', 'normal', 'high', 'urgent'].includes(payload?.priority) ? payload.priority : 'normal'
  check(partnerId && shopId && title.length >= 3, 'partnerId, shopId, and task title are required.')
  const p = db.prepare("SELECT * FROM partners WHERE id=? AND status='Approved'").get(partnerId)
  check(p, 'Approved partner not found.', 404)
  const sh = (state.shops || []).find(s => s.id === shopId)
  check(sh, 'Shop not found.', 404)
  const id = 'tsk_' + crypto.randomBytes(8).toString('hex')
  return withTx(db, () => {
    db.prepare(`
      INSERT INTO partner_service_tasks(id,partner_id,shop_id,title,description,priority,status,resolution_note,escalation_reason,assigned_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,'Assigned','','',?,?,?)
    `).run(id, partnerId, shopId, title.slice(0, 120), description.slice(0, 600), priority, adminCtx.actor, t, t)
    db.prepare('INSERT INTO partner_task_events(id,task_id,actor,actor_role,from_status,to_status,note,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('tke_' + crypto.randomBytes(8).toString('hex'), id, adminCtx.actor, adminCtx.role, '', 'Assigned', title, t)
    recordAudit(db, {
      actor: adminCtx.actor, actorRole: adminCtx.role, action: 'partner.task_assign',
      targetType: 'partner_task', targetId: id, reason: title, requestId: adminCtx.requestId,
      after: { partnerId, shopId, status: 'Assigned' }, createdAt: t
    })
    return { id, partnerId, shopId, title, status: 'Assigned' }
  })
}

function updatePartnerTaskStatus(db, state, partner, taskId, payload, nowFn = Date.now) {
  const t = nowFn()
  const task = db.prepare('SELECT * FROM partner_service_tasks WHERE id=?').get(taskId)
  check(task, 'Task not found.', 404)
  check(task.partner_id === partner.id, 'Access denied to another partner task.', 403)
  const nextStatus = String(payload?.status || '')
  check(['Acknowledged', 'InProgress', 'Resolved', 'Escalated'].includes(nextStatus), 'Invalid task status.')
  const note = String(payload?.note || '').trim()
  if (nextStatus === 'Resolved') check(note.length >= 4, 'Resolution note (min 4 chars) is required.')
  if (nextStatus === 'Escalated') check(note.length >= 4, 'Escalation reason (min 4 chars) is required.')
  return withTx(db, () => {
    db.prepare(`
      UPDATE partner_service_tasks
      SET status=?,
          resolution_note=CASE WHEN ?='Resolved' THEN ? ELSE resolution_note END,
          escalation_reason=CASE WHEN ?='Escalated' THEN ? ELSE escalation_reason END,
          resolved_at=CASE WHEN ?='Resolved' THEN ? ELSE resolved_at END,
          updated_at=?
      WHERE id=?
    `).run(nextStatus, nextStatus, note, nextStatus, note, nextStatus, t, t, task.id)
    db.prepare('INSERT INTO partner_task_events(id,task_id,actor,actor_role,from_status,to_status,note,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('tke_' + crypto.randomBytes(8).toString('hex'), task.id, partner.email, 'partner', task.status, nextStatus, note, t)
    recordAudit(db, {
      actor: partner.email, actorRole: 'partner', action: 'partner.task_update',
      targetType: 'partner_task', targetId: task.id, reason: note || nextStatus,
      before: { status: task.status }, after: { status: nextStatus }, createdAt: t
    })
    return { id: task.id, status: nextStatus, note }
  })
}

function quotePartnerWithdrawal(db, state, partner, amountPaise, nowFn = Date.now) {
  const rule = getActiveRule(db)
  const wallet = computePartnerWallet(db, partner.id, nowFn)
  const amt = Number(amountPaise || 0)
  check(Number.isSafeInteger(amt) && amt >= rule.min_withdraw_paise, `Minimum withdrawal is ₹${rule.min_withdraw_paise / 100}.`)
  const gatewayFeePaise = Math.min(500, Math.round(amt * 0.005)) // illustrative provider bank transfer estimate
  const taxPaise = 0 // TDS exempt unless statutory threshold applies
  const netPaise = Math.max(0, amt - gatewayFeePaise - taxPaise)
  return {
    grossPaise: amt,
    providerFeePaise: gatewayFeePaise,
    taxPaise,
    inkoraFeePaise: 0,
    netPaise,
    minWithdrawPaise: rule.min_withdraw_paise,
    availablePaise: wallet.availablePaise,
    note: 'PrintFlix adds ₹0 withdrawal fee. Provider IMPS/NEFT processing charges & applicable statutory tax apply before bank credit.'
  }
}

function submitPartnerKycAndBeneficiary(db, partner, payload, integrations, nowFn = Date.now) {
  const t = nowFn()
  const pan = String(payload?.pan || '').trim().toUpperCase()
  const accountRaw = String(payload?.bankAccount || payload?.account || payload?.upi || '').trim()
  const kind = ['UPI', 'Bank'].includes(payload?.kind) ? payload.kind : (accountRaw.includes('@') ? 'UPI' : 'Bank')
  const ifsc = String(payload?.ifsc || '').trim().toUpperCase()
  const upiRaw = String(payload?.upi || (kind === 'UPI' ? accountRaw : '')).trim()
  check(accountRaw.length >= 4, 'Enter UPI ID or bank account number.')
  if (pan) check(/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan), 'Enter a valid 10-character PAN number.')
  if (kind === 'Bank' && ifsc) check(/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc), 'Enter a valid 11-character IFSC code.')
  if (kind === 'UPI') check(accountRaw.includes('@'), 'Enter a valid UPI ID (example@bank).')

  const idType = ['AadhaarConsent', 'Passport', 'DrivingLicense', 'VoterID'].includes(payload?.idType) ? payload.idType : 'AadhaarConsent'
  const idLast4 = String(payload?.idLast4 || '').replace(/\D/g, '').slice(-4)
  if (payload?.idLast4) check(/^\d{4}$/.test(idLast4), 'Enter only the last 4 digits of your ID number.')

  const panFileId = String(payload?.panFileId || '').trim()
  const idFrontFileId = String(payload?.idFrontFileId || '').trim()
  const idBackFileId = String(payload?.idBackFileId || '').trim()
  const selfieFileId = String(payload?.selfieFileId || '').trim()
  const hasFullEvidence = !!(panFileId || idFrontFileId || selfieFileId)
  if (hasFullEvidence && idType === 'AadhaarConsent') {
    check(payload?.consentAccepted === true, 'Explicit Aadhaar masking/consent confirmation is required.')
  }

  const maskedPan = pan ? pan.slice(0, 2) + '******' + pan.slice(-2) : ''
  const maskedAcc = kind === 'UPI' ? accountRaw[0] + '***' + accountRaw.slice(accountRaw.indexOf('@')) : '••••' + accountRaw.slice(-4)
  const maskedUpi = upiRaw && upiRaw.includes('@') ? upiRaw[0] + '***' + upiRaw.slice(upiRaw.indexOf('@')) : ''
  // Never fabricate verified KYC when provider KYC switch is off!
  const kycStatus = integrations?.switches?.kyc ? 'Submitted' : hasFullEvidence ? 'UnderReview' : 'Pending'
  const kycId = 'kyc_' + crypto.randomBytes(8).toString('hex')
  const benId = 'ben_' + crypto.randomBytes(8).toString('hex')
  const existingSub = db.prepare("SELECT id, revision FROM kyc_submissions WHERE owner_type='partner' AND owner_id=?").get(partner.id)
  const subId = existingSub?.id || ('kycs_' + crypto.randomBytes(8).toString('hex'))
  const revision = Number(existingSub?.revision || 0) + (existingSub ? 1 : 0)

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
        pan_file_id=CASE WHEN excluded.pan_file_id<>'' THEN excluded.pan_file_id ELSE kyc_submissions.pan_file_id END,
        id_front_file_id=CASE WHEN excluded.id_front_file_id<>'' THEN excluded.id_front_file_id ELSE kyc_submissions.id_front_file_id END,
        id_back_file_id=CASE WHEN excluded.id_back_file_id<>'' THEN excluded.id_back_file_id ELSE kyc_submissions.id_back_file_id END,
        selfie_file_id=CASE WHEN excluded.selfie_file_id<>'' THEN excluded.selfie_file_id ELSE kyc_submissions.selfie_file_id END,
        consent_accepted=excluded.consent_accepted,
        rejection_reason='',
        provider_status=excluded.provider_status,
        revision=?,
        updated_at=excluded.updated_at
    `).run(
      subId, 'partner', partner.id, kycStatus, idType, idLast4, maskedPan, kind === 'Bank' ? maskedAcc : '', ifsc, maskedUpi,
      partner.name || '', partner.college || partner.city || '', panFileId, idFrontFileId, idBackFileId, selfieFileId,
      payload?.consentAccepted ? 1 : 0, partner.phone ? 1 : 0, 1, '', '', integrations?.switches?.kyc ? 'submitted' : 'manual_queue',
      '', null, revision, t, t,
      revision
    )

    db.prepare('INSERT INTO partner_kyc_refs(id,partner_id,provider,ref_id,status,masked_pan,verified_at,created_at,submission_id) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(kycId, partner.id, 'razorpay_route', kycId, kycStatus, maskedPan, null, t, subId)
    db.prepare('INSERT INTO payout_beneficiaries(id,partner_id,kind,masked_account,provider_ref,verified,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(benId, partner.id, kind, maskedAcc, '', 0, t)
    db.prepare('UPDATE partners SET kyc_status=?, updated_at=? WHERE id=?').run(kycStatus, t, partner.id)
    recordAudit(db, {
      actor: partner.email, actorRole: 'partner', action: 'partner.kyc_submit',
      targetType: 'kyc_submission', targetId: subId, reason: hasFullEvidence ? 'Partner uploaded KYC documents' : 'Partner submitted payout details',
      after: { kycStatus, idType, hasPan: !!maskedPan, kind }, createdAt: t
    })
    return { kycId, submissionId: subId, beneficiaryId: benId, kycStatus, maskedAccount: maskedAcc, maskedPan, idType, idLast4, verified: false }
  })
}

function requestPartnerWithdrawal(db, state, partner, payload, integrations, nowFn = Date.now) {
  const t = nowFn()
  const rule = getActiveRule(db)
  check(partner.status === 'Approved', 'Only approved partners can withdraw.', 403)
  check(partner.kyc_status === 'Verified', 'Verified KYC is required before requesting a payout.', 403)

  const ben = payload?.beneficiaryId
    ? db.prepare('SELECT * FROM payout_beneficiaries WHERE id=? AND partner_id=?').get(payload.beneficiaryId, partner.id)
    : db.prepare('SELECT * FROM payout_beneficiaries WHERE partner_id=? AND verified=1 ORDER BY created_at DESC LIMIT 1').get(partner.id)
  check(ben && ben.verified === 1, 'Verified payout beneficiary is required.', 403)

  const amountPaise = Number(payload?.amountPaise)
  const quote = quotePartnerWithdrawal(db, state, partner, amountPaise, nowFn)

  return withTx(db, () => {
    const wallet = computePartnerWallet(db, partner.id, nowFn)
    check(wallet.negativeAdjustmentPaise === 0, 'Account has a pending negative adjustment under finance review. Withdrawals temporarily paused.', 409)
    check(wallet.availablePaise >= amountPaise, 'Insufficient available balance after pending hold and reservations.', 409)

    const idemKey = payload?.idempotencyKey ? String(payload.idempotencyKey).trim() : null
    if (idemKey) {
      const existingByIdem = db.prepare('SELECT id, amount_paise, gross_paise, fee_paise, tax_paise, net_paise, status, mode FROM payout_requests WHERE partner_id=? AND reason LIKE ?').get(partner.id, `%[${idemKey}]%`)
      if (existingByIdem) {
        return {
          id: existingByIdem.id,
          amountPaise: existingByIdem.amount_paise,
          grossPaise: existingByIdem.gross_paise || existingByIdem.amount_paise,
          providerFeePaise: existingByIdem.fee_paise || 0,
          taxPaise: existingByIdem.tax_paise || 0,
          inkoraFeePaise: 0,
          netPaise: existingByIdem.net_paise || existingByIdem.amount_paise,
          status: existingByIdem.status,
          mode: existingByIdem.mode,
          paid: false,
          deduplicated: true
        }
      }
    }

    const reqId = 'pout_' + crypto.randomBytes(8).toString('hex')
    const mode = partner.payout_mode === 'auto' ? 'auto' : 'manual'
    const status = mode === 'auto' && integrations.switches.payouts ? 'Processing' : mode === 'auto' ? 'PendingProvider' : 'PendingApproval'
    const reasonText = idemKey ? `Partner withdrawal request [${idemKey}]` : 'Partner withdrawal request'

    db.prepare(`
      INSERT INTO payout_requests(id,partner_id,beneficiary_id,amount_paise,gross_paise,fee_paise,tax_paise,net_paise,mode,status,reason,approved_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(reqId, partner.id, ben.id, amountPaise, quote.grossPaise, quote.providerFeePaise, quote.taxPaise, quote.netPaise, mode, status, reasonText, null, t, t)
    db.prepare('INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run('wlt_' + crypto.randomBytes(8).toString('hex'), partner.id, 'payout_reserve', 'debit', amountPaise, null, reqId, `Reserved for payout ${reqId}`, t)
    appendPartnerLedger(db, { partnerId: partner.id, bucket: 'available', entryType: 'payout_reserve_debit', deltaPaise: -amountPaise, payoutRequestId: reqId, note: `Reserved for payout ${reqId}`, createdAt: t })
    appendPartnerLedger(db, { partnerId: partner.id, bucket: 'reserved', entryType: 'payout_reserve_credit', deltaPaise: amountPaise, payoutRequestId: reqId, note: `Reserved for payout ${reqId}`, createdAt: t })
    emitEvent(db, { aggregateType: 'payout', aggregateId: reqId, eventType: 'payout.changed', payload: { partnerId: partner.id, payoutId: reqId, amountPaise, status }, createdAt: t })
    recordAudit(db, {
      actor: partner.email, actorRole: 'partner', action: 'partner.withdrawal_request',
      targetType: 'payout_request', targetId: reqId, reason: `Withdrawal ${mode}`,
      before: { availablePaise: wallet.availablePaise }, after: { amountPaise, netPaise: quote.netPaise, status }, createdAt: t
    })
    return {
      id: reqId,
      amountPaise,
      grossPaise: quote.grossPaise,
      providerFeePaise: quote.providerFeePaise,
      taxPaise: quote.taxPaise,
      inkoraFeePaise: 0,
      netPaise: quote.netPaise,
      status,
      mode,
      paid: false
    }
  })
}

function approvePartnerPayout(db, payoutId, payload, ctx, integrations, nowFn = Date.now) {
  const t = nowFn()
  const reason = String(payload?.reason || '').trim()
  check(reason.length >= 3, 'Payout decision requires an explicit audit reason.')

  const pr = db.prepare('SELECT * FROM payout_requests WHERE id=?').get(payoutId)
  if (!pr) return null
  check(['PendingApproval', 'PendingProvider', 'UnknownPendingReconcile'].includes(pr.status), 'Payout request is not pending.', 409)

  if (payload?.status === 'Rejected' || payload?.action === 'reject') {
    return withTx(db, () => {
      db.prepare("UPDATE payout_requests SET status='Rejected', approved_by=?, reason=?, updated_at=? WHERE id=?")
        .run(ctx.actor, reason, t, pr.id)
      db.prepare('INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run('wlt_' + crypto.randomBytes(8).toString('hex'), pr.partner_id, 'payout_release', 'credit', pr.amount_paise, null, pr.id, `Released reservation on rejected payout ${pr.id}`, t)
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'reserved', entryType: 'payout_reject_release_debit', deltaPaise: -pr.amount_paise, payoutRequestId: pr.id, note: reason, createdAt: t })
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'available', entryType: 'payout_reject_release_credit', deltaPaise: pr.amount_paise, payoutRequestId: pr.id, note: reason, createdAt: t })
      emitEvent(db, { aggregateType: 'payout', aggregateId: pr.id, eventType: 'payout.changed', payload: { partnerId: pr.partner_id, payoutId: pr.id, status: 'Rejected' }, createdAt: t })
      recordAudit(db, {
        actor: ctx.actor, actorRole: ctx.role, action: 'finance.reject_partner_payout',
        targetType: 'payout_request', targetId: pr.id, reason, requestId: ctx.requestId,
        before: { status: pr.status }, after: { status: 'Rejected' }, createdAt: t
      })
      return { id: pr.id, status: 'Rejected', paid: false }
    })
  }

  const idemKey = String(payload?.idempotencyKey || `approve:${pr.id}`)
  const existingAtt = db.prepare('SELECT * FROM payout_attempts WHERE idempotency_key=?').get(idemKey)
  if (existingAtt) return { id: pr.id, status: pr.status, deduplicated: true }

  const nextStatus = payload?.simulateTimeout ? 'UnknownPendingReconcile' : integrations.switches.payouts ? 'Processing' : 'ApprovedPendingProvider'
  return withTx(db, () => {
    db.prepare('UPDATE payout_requests SET status=?, approved_by=?, reason=?, updated_at=? WHERE id=?')
      .run(nextStatus, ctx.actor, reason, t, pr.id)
    db.prepare('INSERT INTO payout_attempts(id,payout_request_id,idempotency_key,provider_ref,status,error_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('patt_' + crypto.randomBytes(8).toString('hex'), pr.id, idemKey, null, nextStatus, payload?.simulateTimeout ? 'Provider timeout; awaiting reconciliation' : '', t, t)
    recordAudit(db, {
      actor: ctx.actor, actorRole: ctx.role, action: 'finance.approve_partner_payout',
      targetType: 'payout_request', targetId: pr.id, reason, requestId: ctx.requestId,
      before: { status: pr.status }, after: { status: nextStatus }, createdAt: t
    })
    return { id: pr.id, status: nextStatus, paid: false }
  })
}

function processPayoutWebhook(db, rawBody, signature, secret, nowFn = Date.now) {
  const t = nowFn()
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '')
  check(typeof secret==='string' && secret.trim().length>0,'Webhook integration disabled.',503)
  if (secret) {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
    check(signature && /^[a-f0-9]{64}$/i.test(signature) && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex')), 'Invalid payout webhook signature.', 403)
  }
  const ev = JSON.parse(bodyStr || '{}')
  const eventId = String(ev.eventId || ev.id || '')
  check(eventId.length >= 4, 'Missing webhook eventId.')

  const dup = db.prepare('SELECT 1 FROM webhook_events WHERE event_id=?').get(eventId)
  if (dup) return { deduplicated: true, eventId }

  if (ev.status === 'kyc_verified' || ev.event === 'kyc.verified') {
    check(ev.partnerId, 'partnerId required for KYC webhook.')
    return withTx(db, () => {
      db.prepare('INSERT INTO webhook_events(event_id,provider,event_type,payload_hash,status,processed_at) VALUES(?,?,?,?,?,?)')
        .run(eventId, 'razorpay_route', 'kyc.verified', hash(bodyStr), 'processed', t)
      db.prepare("UPDATE partners SET kyc_status='Verified', updated_at=? WHERE id=?").run(t, ev.partnerId)
      db.prepare("UPDATE partner_kyc_refs SET status='Verified', verified_at=? WHERE partner_id=?").run(t, ev.partnerId)
      db.prepare("UPDATE kyc_submissions SET status='Verified', provider_status='verified', updated_at=? WHERE owner_type='partner' AND owner_id=?").run(t, ev.partnerId)
      if (ev.beneficiaryId) {
        db.prepare('UPDATE payout_beneficiaries SET verified=1 WHERE id=? AND partner_id=?').run(ev.beneficiaryId, ev.partnerId)
      } else {
        db.prepare('UPDATE payout_beneficiaries SET verified=1 WHERE partner_id=?').run(ev.partnerId)
      }
      return { deduplicated: false, partnerId: ev.partnerId, kycStatus: 'Verified' }
    })
  }

  const pr = db.prepare('SELECT * FROM payout_requests WHERE id=?').get(ev.payoutId)
  check(pr, 'Payout request not found.', 404)

  return withTx(db, () => {
    db.prepare('INSERT INTO webhook_events(event_id,provider,event_type,payload_hash,status,processed_at) VALUES(?,?,?,?,?,?)')
      .run(eventId, 'razorpay_payouts', String(ev.status || 'unknown'), hash(bodyStr), 'processed', t)

    if (ev.status === 'paid' && !['Paid', 'Failed'].includes(pr.status)) {
      db.prepare("UPDATE payout_requests SET status='Paid', settled_at=?, updated_at=? WHERE id=?").run(t, t, pr.id)
      db.prepare('INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run('wlt_' + crypto.randomBytes(8).toString('hex'), pr.partner_id, 'payout_release', 'credit', pr.amount_paise, null, pr.id, `Release reserve for settled payout ${pr.id}`, t)
      db.prepare('INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run('wlt_' + crypto.randomBytes(8).toString('hex'), pr.partner_id, 'payout_paid', 'debit', pr.amount_paise, null, pr.id, `Settled payout ${pr.id}`, t)
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'reserved', entryType: 'payout_settled_debit', deltaPaise: -pr.amount_paise, payoutRequestId: pr.id, note: `Settled ${pr.id}`, createdAt: t })
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'paid', entryType: 'payout_settled_credit', deltaPaise: pr.amount_paise, payoutRequestId: pr.id, note: `Settled ${pr.id}`, createdAt: t })
      emitEvent(db, { aggregateType: 'payout', aggregateId: pr.id, eventType: 'payout.changed', payload: { partnerId: pr.partner_id, payoutId: pr.id, status: 'Paid' }, createdAt: t })
    } else if (ev.status === 'failed' && !['Paid', 'Failed'].includes(pr.status)) {
      db.prepare("UPDATE payout_requests SET status='Failed', reason=?, updated_at=? WHERE id=?").run(String(ev.reason || 'Provider payout failed'), t, pr.id)
      db.prepare('INSERT INTO wallet_entries(id,partner_id,kind,direction,amount_paise,commission_event_id,payout_request_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run('wlt_' + crypto.randomBytes(8).toString('hex'), pr.partner_id, 'payout_release', 'credit', pr.amount_paise, null, pr.id, `Released reservation after failed payout ${pr.id}`, t)
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'reserved', entryType: 'payout_fail_release_debit', deltaPaise: -pr.amount_paise, payoutRequestId: pr.id, note: String(ev.reason || 'Failed'), createdAt: t })
      appendPartnerLedger(db, { partnerId: pr.partner_id, bucket: 'available', entryType: 'payout_fail_release_credit', deltaPaise: pr.amount_paise, payoutRequestId: pr.id, note: String(ev.reason || 'Failed'), createdAt: t })
      emitEvent(db, { aggregateType: 'payout', aggregateId: pr.id, eventType: 'payout.changed', payload: { partnerId: pr.partner_id, payoutId: pr.id, status: 'Failed' }, createdAt: t })
    }
    return { deduplicated: false, payoutId: pr.id, status: db.prepare('SELECT status FROM payout_requests WHERE id=?').get(pr.id).status }
  })
}

module.exports = {
  getActiveRule,
  syncLegacyPartners,
  applyPartnerApplication,
  partnerDecision,
  partnerLogin,
  partnerLogout,
  resolvePartnerContext,
  requirePartner,
  validateAndBindReferral,
  releaseMatureCommissions,
  computePartnerWallet,
  getPartnerWalletSummary,
  recordSubscriptionCommission,
  reverseCommissionForPayment,
  getPartnerDashboard,
  getPartnerShops,
  listPartnerTasks,
  assignPartnerTask,
  updatePartnerTaskStatus,
  quotePartnerWithdrawal,
  submitPartnerKycAndBeneficiary,
  requestPartnerWithdrawal,
  approvePartnerPayout,
  processPayoutWebhook
}
