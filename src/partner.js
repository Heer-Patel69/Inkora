function partnerQrSvg(code) {
  const txt = String(code || 'PrintFlix')
  let cells = ''
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const ch = txt.charCodeAt((y * 7 + x) % txt.length)
      const border = (x < 2 && y < 2) || (x > 4 && y < 2) || (x < 2 && y > 4)
      const on = border || ((ch + x * 3 + y * 5) % 2 === 0)
      if (on) cells += `<rect x="${8 + x * 8}" y="${8 + y * 8}" width="7" height="7" rx="1" fill="#16191d"/>`
    }
  }
  return `<svg width="72" height="72" viewBox="0 0 72 72" aria-label="Referral QR for ${esc(txt)}" style="background:#fff;border:1px solid #d7dde5;border-radius:10px;flex-shrink:0">${cells}</svg>`
}

function partnerPage() {
  const rw = data.publishedCatalog?.commissionRule?.rewards || {
    cyan: { monthlyPaise: 5000, yearlyPaise: 50000 },
    magenta: { monthlyPaise: 20000, yearlyPaise: 200000 },
    yellow: { monthlyPaise: 40000, yearlyPaise: 400000 },
    key: { monthlyPaise: 90000, yearlyPaise: 900000 }
  }
  const cr = data.publishedCatalog?.commissionRule || { tier1Pct: 10, tier2Pct: 15, pctBaseApproved: false }
  if(data.cloud){
   const rows=['Cyan','Magenta','Yellow','Key'].map(n=>{
    const r=rw[n.toLowerCase()]
    return '<tr><th scope="row">'+n+'</th><td>'+money(r.monthlyPaise)+'</td><td>'+money(r.yearlyPaise)+'</td></tr>'
   }).join('')
   return '<section class="joinInk"><div><div class="eyebrow"><i></i> PrintFlix Partner Program</div><h1>Help local shops get started.</h1><p>Earn a one-time reward when a shop you refer makes its first verified subscription payment. Applications and payouts are paused during the pilot.</p>'+link('/plans','Compare shop plans','dark')+'</div><img src="/press.svg" alt=""></section>'+
   box('Your first-payment reward','<p>Read one column per shop. The billing cycle determines the reward.</p><table class="rewardTable"><thead><tr><th>Plan</th><th>Monthly plan</th><th>Yearly plan</th></tr></thead><tbody>'+rows+'</tbody></table><p>For example, two monthly Magenta signups and one yearly Cyan signup earn '+money(2*rw.magenta.monthlyPaise+rw.cyan.yearlyPaise)+' after payment verification. Free trials and day passes earn no reward.</p>')+
   '<div class="split">'+box('When you can withdraw','<p>Complete partner KYC. Verified rewards have a seven-day hold and a minimum withdrawal of &#8377;500. PrintFlix charges no withdrawal fee. Provider fees and taxes may apply.</p>')+
   box('Your role','<p>Help shops install the agent, set up printers and learn the dashboard. Handle assigned support requests and visits. Visits have no extra payout. Customer files and shop revenue stay private.</p>')+'</div>'+
   box('Proposed percentage commission','<p>The proposed rate is 10% for shops 1 to 10 and 15% from shop 11 onwards. The first ten keep their original rate. The calculation basis is pending approval, so these percentages are excluded from the reward estimate.</p>')
  }
  const portalBanner = data.partner
    ? `<div class="saBanner"><strong>${tr('Signed in as Partner')}: ${esc(data.partner.partner.name)}</strong> · ${tr('Available')}: ${money(data.partner.wallet.availablePaise)} · ${link('/partner', tr('Open Partner Portal'), 'dark')}</div>`
    : `<div class="panel row"><div><strong>${tr('Already a PrintFlix partner?')}</strong><br><small>${tr('Track referrals, 7-day hold wallet, KYC status, service tasks, and withdrawals.')}</small></div><div class="actions">${link('/partner', tr('Open Partner Portal'), 'outline')}</div></div>`

  return `<section class="joinInk"><div><div class="eyebrow"><i></i> PrintFlix · ${tr('Partner Program')}</div><h1>Become a PrintFlix Partner — Refer Shops. Earn Rewards. Provide Local Support.</h1><p>Refer nearby print shops, guide setup and software onboarding, and attend assigned local service requests under transparent commission rules.</p><div class="actions">${data.partner ? link('/partner', tr('Open Partner Portal'), 'dark') : btn('partnerSignInModal', tr('Partner Sign In'), 'dark')}<a class="outline" href="#partnerApply">${tr('Apply now')}</a></div></div><img src="/press.svg" alt=""></section>
  ${portalBanner}
  ${box(tr('Commission & payout rules'), `
   <div class="saKpis">
    <div class="saKpi"><small>${tr('First verified paid monthly conversion')}</small><strong>Magenta ${money(rw.magenta?.monthlyPaise || 20000)} · Yellow ${money(rw.yellow?.monthlyPaise || 40000)} · Key ${money(rw.key?.monthlyPaise || 90000)}</strong><span>Cyan ${money(rw.cyan?.monthlyPaise || 5000)} · Free trial &amp; ₹29 D.A. Pass = ₹0</span></div>
    <div class="saKpi"><small>${tr('First verified paid yearly conversion')}</small><strong>Magenta ${money(rw.magenta?.yearlyPaise || 200000)} · Yellow ${money(rw.yellow?.yearlyPaise || 400000)} · Key ${money(rw.key?.yearlyPaise || 900000)}</strong><span>Cyan ${money(rw.cyan?.yearlyPaise || 50000)} · Credited only after server payment verification</span></div>
    <div class="saKpi"><small>${tr('Progressive ordinal shop slab')}</small><strong>1–10 shops: ${cr.tier1Pct || 10}% · 11+: ${cr.tier2Pct || 15}%</strong><span>First 10 shops stay at ${cr.tier1Pct || 10}% (no retroactive uplift). ${cr.pctBaseApproved ? 'Commercial base active.' : 'Commercial base subject to final release confirmation.'}</span></div>
    <div class="saKpi"><small>${tr('KYC, hold & minimum withdrawal')}</small><strong>Verified KYC · 7 ${tr('days')} · ₹500 min</strong><span>PrintFlix adds ₹0 withdrawal fee. Provider transfer fee &amp; tax apply transparently before confirmation.</span></div>
   </div>
   <div class="order stack">
    <strong>Partner support duties &amp; scope (included in commission)</strong>
    <p><small>Partners onboard referred shops, assist counter &amp; printer setup, explain the PrintFlix dashboard, attend assigned service tasks, visit shops when necessary, and troubleshoot or escalate unresolved issues to PrintFlix support. These service duties are covered within your partner commission — no separate visit payout applies. Do not promise unagreed fixed response-time SLAs. Customer print files and shop printing revenue remain strictly private.</small></p>
   </div>
  `)}
  ${benefits()}${journey(true)}
  <div id="partnerApply" class="partnerApply">${box('Partner application', form('partner',
    `<p>${tr('Review the commission rules, duties, KYC requirement, and ₹500 minimum withdrawal above before signing up. Pending partners require Super Admin approval before activating referrals.')}</p>` +
    field('Your full name', 'name', '', 'required minlength="2" maxlength="65"') +
    field(tr('Mobile number (+91)'), 'phone', '', 'required inputmode="numeric" pattern="[6-9][0-9]{9}" placeholder="10-digit mobile"') +
    field('Email address', 'email', '', 'required type="email" maxlength="120"') +
    field('City', 'city', '', 'required minlength="2" maxlength="70"') +
    field(tr('Campus / Organization (optional)'), 'college', '', 'maxlength="80"') +
    field(tr('Inviter / Partner code (optional)'), 'referralCode', '', 'maxlength="12"') +
    field(tr('Password (min 6 chars)'), 'password', '', 'type="password" required minlength="6" autocomplete="new-password"') +
    `<label class="check"><input type="checkbox" name="termsAccepted" value="true" checked required> <span>I accept the versioned <a href="/partner-agreement" target="_blank">PrintFlix Partner Program Agreement (v2.0)</a>, including local support duties covered inside commission, KYC before payout, 7-day hold, ₹500 min withdrawal, and zero self-referral policy.</span></label>`,
    'Submit partner application'
  ))}</div>`
}

function partnerPortal() {
  if (!data.partner) {
    return `<section class="joinInk"><div><div class="eyebrow"><i></i> PrintFlix · ${tr('Partner Portal')}</div><h1>${tr('Partner Portal & Wallet')}</h1><p>${tr('Sign in to monitor your referred shops, 10%/15% slab progress, service tasks, KYC status, and withdrawal requests.')}</p></div><img src="/press.svg" alt=""></section>
    <div class="saSplit">
     ${box(tr('Partner Sign In'), form('partnerLogin',
       field('Email address', 'email', '', 'required type="email" autocomplete="email"') +
       field(tr('Password / Passcode'), 'passcode', '', 'type="password" required minlength="6"'),
       tr('Sign in to Partner Portal')
     ))}
     ${box(tr('New to the Partner Program?'), `<p>${tr('Earn fixed monthly & yearly rewards on verified paid shop conversions plus deterministic 10%/15% progressive slabs.')}</p><div class="actions">${link('/partners#partnerApply', tr('Apply as a Partner'), 'dark')}</div>`)}
    </div>`
  }

  const d = data.partner
  const p = d.partner
  const w = d.wallet
  const t = d.tier
  const sub = d.kycSubmission || {}
  const shopsList = d.shops || []
  const tasksList = d.tasks || []
  const origin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : 'http://localhost:4178'
  const refUrl = p.code ? `${origin}/register?ref=${encodeURIComponent(p.code)}` : ''
  const pendingBanner = p.status !== 'Approved'
    ? `<div class="saBanner"><strong>${tr('Account status')}: ${esc(p.status)}</strong> · ${tr('Referrals cannot be activated until Super Admin approves your application.')} ${p.rejectionReason ? '(' + esc(p.rejectionReason) + ')' : ''}</div>`
    : ''
  const kycNotice = p.kycStatus === 'Rejected' || p.kycStatus === 'NeedsAction'
    ? `<div class="saBanner"><strong>KYC ${esc(p.kycStatus)}:</strong> ${esc(sub.rejection_reason || 'Please re-upload clear KYC documents and resubmit.')}</div>`
    : !data.integrations?.kyc
      ? `<small>${tr('Uploaded KYC evidence is stored encrypted for Admin & provider review before withdrawal activation.')}</small>`
      : ''

  return `<section class="panel row">
    <div><div class="eyebrow"><i></i> ${tr('Partner Portal')}</div><h1>${esc(p.name)}</h1><small>${esc(p.city)} · ${esc(p.email)}</small></div>
    <div class="actions">${status(p.status, p.status === 'Approved')}${status('KYC: ' + p.kycStatus, p.kycStatus === 'Verified')}${btn('partnerLogout', tr('Sign out'), 'outline')}</div>
  </section>
  ${pendingBanner}
  ${w.negativeAdjustmentPaise>0?`<div class="saBanner"><strong>Withdrawals paused:</strong> Pending negative post-payout adjustment of ${money(w.negativeAdjustmentPaise)} under finance review.</div>`:''}
  <div class="saKpis">
   <div class="saKpi"><small>${tr('Pending (7-day hold)')}</small><strong>${money(w.pendingPaise)}</strong></div>
   <div class="saKpi"><small>${tr('Available to withdraw')}</small><strong>${money(w.availablePaise)}</strong></div>
   <div class="saKpi"><small>${tr('Reserved / Processing')}</small><strong>${money(w.reservedPaise)}</strong></div>
   <div class="saKpi"><small>${tr('Paid out')} · ${tr('Reversed')}: ${money(w.reversedPaise)}</small><strong>${money(w.paidPaise)}</strong></div>
  </div>
  ${box(tr('Referral code & deterministic slab progress'), `
   <div class="saSplit">
    <div class="stack">
     <div class="row">${partnerQrSvg(p.code || 'PENDING')}<div class="stack">
      <div><small>${tr('Referral code')}</small><br><strong style="font-size:1.3rem;letter-spacing:.08em">${esc(p.code || tr('Pending approval'))}</strong></div>
      ${p.code ? `<small>${esc(refUrl)}</small><div class="actions">${btn('copyRefCode:' + p.code, tr('Copy code'), 'outline')}${btn('copyRefLink:' + refUrl, tr('Copy invite link'), 'outline')}</div>` : ''}
     </div></div>
    </div>
    <div class="stack">
     ${row(tr('Active paying referred shops'), `${t.activePayingShops} · ${tr('Next ordinal rate')}: ${t.currentRenewalRatePct}%`)}
     <progress max="${t.nextTierThreshold}" value="${Math.min(t.activePayingShops, t.nextTierThreshold)}"></progress>
     <small>${t.activePayingShops >= t.nextTierThreshold
       ? tr('Ordinal slab #11+ earns 15%; first 10 shops permanently retain 10% (no retroactive uplift).')
       : `${t.nextTierThreshold - t.activePayingShops} ${tr('more shops to unlock 15% on #11+ (shops #1–10 remain at 10%).')}`}</small>
     ${!d.pctBaseApproved ? '<small class="subtleNote">Commercial percentage calculation base requires final finance sign-off prior to live recurring accrual.</small>' : ''}
    </div>
   </div>
  `)}
  ${box(`${tr('My referred shops')} (${shopsList.length})`, `
   <p><small>${tr('Registered shops appear immediately with current onboarding & KYC status. Customer print documents and shop print revenue remain strictly private.')}</small></p>
   <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>${tr('Shop')}</th><th>${tr('Onboarding & Plan')}</th><th>${tr('Slab')}</th><th>${tr('Renewal / Expiry')}</th><th>${tr('Business contact')}</th></tr></thead><tbody>
   ${shopsList.map(s => `<tr><td data-label="Shop"><strong>${esc(s.name)}</strong><br><small>${esc(s.address)} · ${esc(s.pin)}</small></td><td data-label="Status">${status(s.onboardingStatus || s.status, s.status === 'Active')} <small>${esc(s.plan)} · KYC: ${esc(s.kycStatus || 'Pending')}</small></td><td data-label="Slab">${s.ordinalNumber ? `#${s.ordinalNumber} · <b>${s.slabPct || 10}%</b>` : 'On conversion (10%/15%)'}</td><td data-label="Renewal">${s.renewalDate ? date(s.renewalDate) : '-'}</td><td data-label="Contact"><a href="mailto:${esc(s.businessContact)}">${esc(s.businessContact)}</a></td></tr>`).join('') || `<tr><td colspan="5">${tr('No referred shops bound yet.')}</td></tr>`}
   </tbody></table></div>
  `)}
  ${box(`${tr('Assigned local service tasks')} (${tasksList.length})`, `
   <p><small>${tr('Assigned shop support tasks only. Customer files and print receipts are never shared.')}</small></p>
   <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Task &amp; Issue</th><th>Shop</th><th>Status</th><th>Action</th></tr></thead><tbody>
   ${tasksList.map(tk => `<tr><td data-label="Task"><strong>${esc(tk.title)}</strong> <small>(${esc(tk.priority)})</small><br><small>${esc(tk.description)}</small>${tk.resolutionNote ? '<br><small>Resolution: ' + esc(tk.resolutionNote) + '</small>' : ''}${tk.escalationReason ? '<br><small>Escalated: ' + esc(tk.escalationReason) + '</small>' : ''}</td>
   <td data-label="Shop"><strong>${esc(tk.shopName)}</strong><br><small>${esc(tk.shopAddress)}</small></td>
   <td data-label="Status">${status(tk.status, tk.status === 'Resolved')}</td>
   <td data-label="Action" class="actions">
    ${tk.status === 'Assigned' ? btn('partnerTaskStatus:' + tk.id + ':Acknowledged', 'Acknowledge', 'outline') : ''}
    ${['Assigned', 'Acknowledged'].includes(tk.status) ? btn('partnerTaskStatus:' + tk.id + ':InProgress', 'In Progress', 'outline') : ''}
    ${!['Resolved'].includes(tk.status) ? btn('partnerTaskModal:' + tk.id + ':Resolved', 'Resolve', 'dark') + btn('partnerTaskModal:' + tk.id + ':Escalated', 'Escalate', 'outline') : ''}
   </td></tr>`).join('') || `<tr><td colspan="4">${tr('No service tasks assigned yet.')}</td></tr>`}
   </tbody></table></div>
  `)}
  <div class="saSplit">
   ${box(tr('KYC & payout beneficiary'), `
    <p>${row(tr('KYC Status'), status(p.kycStatus, p.kycStatus === 'Verified'))}${row(tr('Mobile / Email'), (p.phone ? 'Phone on file' : 'Add phone in application') + ' · Email verified')}</p>
    ${kycNotice}
    ${sub.pan_masked || sub.bank_masked || sub.upi_masked ? row('Saved masked details', `${esc(sub.pan_masked || '—')} · ${esc(sub.upi_masked || sub.bank_masked || '—')} (${esc(sub.id_type || 'ID')} ••${esc(sub.id_last4 || '')})`) : ''}
    ${(d.beneficiaries || []).map(b => row(`${esc(b.kind)} · ${esc(b.masked_account)}`, status(b.verified ? tr('Verified') : tr('Pending verification'), !!b.verified))).join('')}
    ${form('partnerKyc',
      '<input type="hidden" name="panFileId" value="' + esc(sub.pan_file_id || '') + '">' +
      '<input type="hidden" name="idFrontFileId" value="' + esc(sub.id_front_file_id || '') + '">' +
      '<input type="hidden" name="idBackFileId" value="' + esc(sub.id_back_file_id || '') + '">' +
      '<input type="hidden" name="selfieFileId" value="' + esc(sub.selfie_file_id || '') + '">' +
      field(tr('PAN number'), 'pan', '', 'maxlength="10" placeholder="ABCDE1234F"') +
      select('idType', ['AadhaarConsent', 'Passport', 'DrivingLicense', 'VoterID'], sub.id_type || 'AadhaarConsent') +
      field(tr('ID last 4 digits only (never enter full Aadhaar)'), 'idLast4', sub.id_last4 || '', 'maxlength="4" pattern="[0-9]{4}" inputmode="numeric" placeholder="1234"') +
      '<div class="kycDropRow">' +
        '<label class="kycFileField"><span>PAN Card (PNG/JPG/PDF)</span><input type="file" data-kyc-role="partner" data-kyc-doc="pan" accept=".png,.jpg,.jpeg,.pdf"><small>' + (sub.pan_file_id ? 'Uploaded ✓' : 'Encrypted upload') + '</small></label>' +
        '<label class="kycFileField"><span>ID Front (masked/alt)</span><input type="file" data-kyc-role="partner" data-kyc-doc="id_front" accept=".png,.jpg,.jpeg,.pdf"><small>' + (sub.id_front_file_id ? 'Uploaded ✓' : 'Encrypted upload') + '</small></label>' +
        '<label class="kycFileField"><span>ID Back</span><input type="file" data-kyc-role="partner" data-kyc-doc="id_back" accept=".png,.jpg,.jpeg,.pdf"><small>' + (sub.id_back_file_id ? 'Uploaded ✓' : 'Optional/back') + '</small></label>' +
        '<label class="kycFileField"><span>Live Selfie Photo</span><input type="file" data-kyc-role="partner" data-kyc-doc="selfie" accept=".png,.jpg,.jpeg"><small>' + (sub.selfie_file_id ? 'Uploaded ✓' : 'Encrypted upload') + '</small></label>' +
      '</div>' +
      select('kind', ['UPI', 'Bank'], 'UPI') +
      field(tr('UPI ID or Bank account number'), 'account', '', 'required minlength="4" placeholder="name@upi or account number"') +
      field(tr('IFSC (if Bank)'), 'ifsc', sub.ifsc || '', 'maxlength="11" placeholder="HDFC0001234"') +
      '<label class="check"><input type="checkbox" name="consentAccepted" value="true" checked><span>I consent to masked Aadhaar / alternate ID &amp; PAN verification. Raw ID images are encrypted and never logged publicly.</span></label>',
      tr('Save & Submit KYC')
    )}
   `)}
   ${box(tr('Withdraw funds'), `
    <p>${row(tr('Minimum withdrawal'), money(t.minWithdrawPaise))}${row(tr('Available balance'), money(w.availablePaise))}</p>
    ${form('partnerWithdraw',
      field(tr('Amount in ₹ (min ₹500)'), 'rupees', Math.max(500, Math.floor(w.availablePaise / 100)), 'id="partnerWithdrawRupees" type="number" min="500" step="1" required') +
      ((d.beneficiaries || []).length ? select('beneficiaryId', d.beneficiaries.map(b => b.id), d.beneficiaries[0].id) : '') +
      `<div class="actions">${btn('quotePartnerWithdrawBtn', 'Preview fee, tax & net bank credit', 'outline')}</div><div id="partnerWithdrawQuote"></div>`,
      tr('Request withdrawal')
    )}
    <h3>${tr('Withdrawal history')}</h3>
    <div class="saTableWrap"><table class="saTable"><thead><tr><th>ID</th><th>${tr('Gross / Net')}</th><th>${tr('Status')}</th><th>${tr('Note')}</th></tr></thead><tbody>
    ${(d.payouts || []).map(pr => `<tr><td><small>${esc(pr.id)}</small></td><td>${money(pr.amount_paise)}${pr.net_paise ? `<br><small>Net ${money(pr.net_paise)}</small>` : ''}</td><td>${status(pr.status, pr.status === 'Paid')}</td><td><small>${esc(pr.reason)}</small></td></tr>`).join('') || `<tr><td colspan="4">${tr('No withdrawal requests yet.')}</td></tr>`}
    </tbody></table></div>
   `)}
  </div>
  ${box(tr('Commission ledger events'), `
   <div class="saTableWrap"><table class="saTable"><thead><tr><th>${tr('Event')}</th><th>${tr('Shop')}</th><th>${tr('Rate snapshot')}</th><th>${tr('Amount')}</th><th>${tr('Status')}</th><th>${tr('Release / Hold')}</th></tr></thead><tbody>
   ${(d.recentEvents || []).map(ev => `<tr><td>${esc(ev.event_type)}</td><td>${esc(ev.shop_id)}</td><td>${ev.tier_bps_snapshot ? (ev.tier_bps_snapshot / 100) + '%' : tr('Fixed')}</td><td>${money(ev.amount_paise)}</td><td>${status(ev.status, ev.status === 'Available')}</td><td>${date(ev.release_at)}</td></tr>`).join('') || `<tr><td colspan="6">${tr('No commission events yet.')}</td></tr>`}
   </tbody></table></div>
  `)}`
}

async function handlePartnerAction(key, i, j) {
  if (key === 'partnerSignInModal') {
    modal(tr('Partner Sign In'), form('partnerLogin',
      field('Email address', 'email', '', 'required type="email"') +
      field(tr('Password / Passcode'), 'passcode', '', 'type="password" required minlength="6"'),
      tr('Sign in to Partner Portal')
    ))
    return true
  }
  if (key === 'partnerLogout') {
    await api('partnerLogout')
    await sync()
    render()
    toast(tr('Signed out'))
    return true
  }
  if (key === 'copyRefCode' || key === 'copyRefLink') {
    if (typeof navigator !== 'undefined' && navigator.clipboard) await navigator.clipboard.writeText(i).catch(() => {})
    toast(tr('Copied to clipboard'))
    return true
  }
  if (key === 'partnerTaskStatus') {
    await v1Send('/v1/partner/tasks/' + encodeURIComponent(i) + '/status', 'POST', { status: j })
    await sync()
    render()
    toast('Task updated to ' + j)
    return true
  }
  if (key === 'partnerTaskModal') {
    modal(j === 'Resolved' ? 'Resolve service task' : 'Escalate service task', form('partnerTaskUpdateForm',
      '<input type="hidden" name="id" value="' + esc(i) + '"><input type="hidden" name="status" value="' + esc(j) + '">' +
      field(j === 'Resolved' ? 'Resolution note (required)' : 'Escalation reason (required)', 'note', '', 'required minlength="4"'),
      'Save ' + esc(j)
    ))
    return true
  }
  if (key === 'quotePartnerWithdrawBtn') {
    const rupees = Number($('#partnerWithdrawRupees')?.value || 500)
    const q = await v1Send('/v1/partner/withdrawals/quote', 'POST', { amountPaise: Math.round(rupees * 100) })
    const boxEl = $('#partnerWithdrawQuote')
    if (boxEl) {
      boxEl.innerHTML = `<div class="quoteBox">${row('Gross withdrawal', money(q.grossPaise))}${row('Provider fee (est.)', '−' + money(q.providerFeePaise))}${row('Applicable tax', '−' + money(q.taxPaise))}${row('PrintFlix fee', '₹0')}${row('Expected bank credit', money(q.netPaise))}<small>${esc(q.note)}</small></div>`
    }
    return true
  }
  return false
}

async function handlePartnerSubmit(key, b) {
  if (key === 'partnerLogin') {
    await api('partnerLogin', b)
    dialog.close()
    await sync()
    go('/partner')
    toast(tr('Welcome back'))
    return true
  }
  if (key === 'partnerKyc') {
    const out = await v1Send('/v1/partner/kyc', 'POST', { ...b, consentAccepted: !!b.consentAccepted })
    await sync()
    render()
    toast(`${tr('Saved')} · KYC: ${out.kycStatus}`)
    return true
  }
  if (key === 'partnerTaskUpdateForm') {
    await v1Send('/v1/partner/tasks/' + encodeURIComponent(b.id) + '/status', 'POST', { status: b.status, note: b.note })
    dialog.close()
    await sync()
    render()
    toast('Service task updated')
    return true
  }
  if (key === 'partnerWithdraw') {
    const out = await v1Send('/v1/partner/withdrawals', 'POST', {
      amountPaise: Math.round(Number(b.rupees) * 100),
      beneficiaryId: b.beneficiaryId || undefined
    })
    await sync()
    render()
    toast(`${tr('Requested')} · Net ${money(out.netPaise || out.amountPaise)} · ${out.status}`)
    return true
  }
  if (key === 'bindReferral') {
    const out = await v1Send('/v1/referrals/validate', 'POST', { code: b.code, bindShop: true })
    await sync()
    render()
    toast(`${tr('Linked to partner')}: ${out.partnerName}`)
    return true
  }
  if (key === 'saPayoutDecisionForm') {
    await v1Send('/v1/admin/payouts/' + encodeURIComponent(b.id) + '/approve', 'POST', { status: b.status, reason: b.reason })
    dialog.close()
    await saRefresh(true)
    toast(tr('Payout updated'))
    return true
  }
  if (key === 'saReverseComm') {
    const out = await v1Send('/v1/admin/commissions/reverse', 'POST', { sourcePaymentId: b.sourcePaymentId, reason: b.reason })
    await saRefresh(true)
    toast(`Reversed ${out.reversedIds.length} event(s)`)
    return true
  }
  return false
}

for (const row of [
  'Partner Program|પાર્ટનર પ્રોગ્રામ|पार्टनर प्रोग्राम',
  'Partner Portal|પાર્ટનર પોર્ટલ|पार्टनर पोर्टल',
  'Partner Portal & Wallet|પાર્ટનર પોર્ટલ અને વોલેટ|पार्टनर पोर्टल और वॉलेट',
  'Open Partner Portal|પાર્ટનર પોર્ટલ ખોલો|पार्टनर पोर्टल खोलें',
  'Partner Sign In|પાર્ટનર સાઇન ઇન|पार्टनर साइन इन',
  'Pending (7-day hold)|બાકી (7-દિવસ હોલ્ડ)|बाकी (7-दिन होल्ड)',
  'Available to withdraw|ઉપાડવા માટે ઉપલબ્ધ|निकासी के लिए उपलब्ध',
  'Commission & payout rules|કમિશન અને ચૂકવણીના નિયમો|कमीशन और भुगतान नियम',
  'My referred shops|મારી રેફરલ દુકાનો|मेरी रेफ़रल दुकानें',
  'KYC & payout beneficiary|KYC અને બેંક/UPI વિગતો|KYC और भुगतान खाता',
  'Withdraw funds|રકમ ઉપાડો|राशि निकालें',
  'Withdrawal history|ઉપાડનો ઇતિહાસ|निकासी इतिहास',
  'Commission ledger events|કમિશન ખાતાવહી|कमीशन लेजर'
]) {
  const [k, ...v] = row.split('|')
  dictionary.set(k, v)
}
