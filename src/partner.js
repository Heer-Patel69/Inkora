function partnerQrSvg(code) {
  const txt = String(code || 'INKORA')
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
  const portalBanner = data.partner
    ? `<div class="saBanner"><strong>${tr('Signed in as Partner')}: ${esc(data.partner.partner.name)}</strong> · ${tr('Available')}: ${money(data.partner.wallet.availablePaise)} · ${link('/partner', tr('Open Partner Portal'), 'dark')}</div>`
    : `<div class="panel row"><div><strong>${tr('Already an InkOra partner?')}</strong><br><small>${tr('Track referrals, 7-day hold wallet, KYC status, and withdrawals.')}</small></div><div class="actions">${link('/partner', tr('Open Partner Portal'), 'outline')}</div></div>`

  return `<section class="joinInk"><div><div class="eyebrow"><i></i> InkOra · ${tr('Partner Program')}</div><h1>Help local print shops go online.</h1><p>Your role is setup only. Help each new shop configure its rates, printer and QR code.</p><div class="actions">${data.partner ? link('/partner', tr('Open Partner Portal'), 'dark') : btn('partnerSignInModal', tr('Partner Sign In'), 'dark')}<a class="outline" href="#partnerApply">${tr('Apply now')}</a></div></div><img src="/press.svg" alt=""></section>
  ${portalBanner}
  ${box(tr('Commission & payout rules'), `
   <div class="saKpis">
    <div class="saKpi"><small>${tr('First paid monthly activation')}</small><strong>Cyan ₹50 · Magenta ₹200 · Yellow ₹400 · Key (pending)</strong></div>
    <div class="saKpi"><small>${tr('Renewal rate (1–10 / 11+ active shops)')}</small><strong>10% / 15%</strong></div>
    <div class="saKpi"><small>${tr('Monthly → Yearly / Lifetime upgrade')}</small><strong>₹200 ${tr('bonus')} + 10%</strong></div>
    <div class="saKpi"><small>${tr('Hold & minimum withdrawal')}</small><strong>7 ${tr('days')} · ₹500</strong></div>
   </div>
   <p><small>${tr('₹29 Day pass earns ₹0 commission. Customer data, uploaded files, and shop printing revenue remain strictly private.')}</small></p>
  `)}
  ${benefits()}${journey(true)}
  <div id="partnerApply" class="partnerApply">${box('Partner application', form('partner',
    `<p>${tr('Apply to receive a referral code once Super Admin approves your account. Pending partners cannot generate active referrals.')}</p>` +
    field('Your name', 'name', '', 'required minlength="2" maxlength="65"') +
    field(tr('Mobile number (+91)'), 'phone', '', 'inputmode="numeric" pattern="[6-9][0-9]{9}" placeholder="10-digit mobile"') +
    field('Email address', 'email', '', 'required type="email" maxlength="120"') +
    field('City', 'city', '', 'required minlength="2" maxlength="70"') +
    field(tr('Campus / Organization (optional)'), 'college', '', 'maxlength="80"') +
    field(tr('Portal passcode (min 6 chars)'), 'passcode', '', 'type="password" required minlength="6" autocomplete="new-password"') +
    `<label class="check"><input type="checkbox" name="termsAccepted" value="true" checked required> ${tr('I agree to InkOra Partner Program rules (no self-referrals, 7-day hold, KYC required for payouts).')}</label>`,
    'Submit application'
  ))}</div>`
}

function partnerPortal() {
  if (!data.partner) {
    return `<section class="joinInk"><div><div class="eyebrow"><i></i> InkOra · ${tr('Partner Portal')}</div><h1>${tr('Partner Portal & Wallet')}</h1><p>${tr('Sign in to monitor your referred shops, 7-day hold commissions, KYC status, and withdrawal requests.')}</p></div><img src="/press.svg" alt=""></section>
    <div class="saSplit">
     ${box(tr('Partner Sign In'), form('partnerLogin',
       field('Email address', 'email', '', 'required type="email" autocomplete="email"') +
       field(tr('Passcode'), 'passcode', '', 'type="password" required minlength="6"'),
       tr('Sign in to Partner Portal')
     ))}
     ${box(tr('New to the Partner Program?'), `<p>${tr('Earn fixed activation rewards on first monthly plan and 10%–15% recurring commission on renewals.')}</p><div class="actions">${link('/partners#partnerApply', tr('Apply as a Partner'), 'dark')}</div>`)}
    </div>`
  }

  const d = data.partner
  const p = d.partner
  const w = d.wallet
  const t = d.tier
  const shopsList = d.shops || []
  const origin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : 'http://localhost:4178'
  const refUrl = p.code ? `${origin}/login/register?ref=${encodeURIComponent(p.code)}` : ''
  const pendingBanner = p.status !== 'Approved'
    ? `<div class="saBanner"><strong>${tr('Account status')}: ${esc(p.status)}</strong> · ${tr('Referrals cannot be activated until Super Admin approves your application.')} ${p.rejectionReason ? '(' + esc(p.rejectionReason) + ')' : ''}</div>`
    : ''
  const kycNotice = !data.integrations?.kyc
    ? `<small>${tr('Live KYC provider is disabled in local preview. Verification stays Pending until completed via provider webhook.')}</small>`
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
  ${box(tr('Referral code & tier progress'), `
   <div class="saSplit">
    <div class="stack">
     <div class="row">${partnerQrSvg(p.code || 'PENDING')}<div class="stack">
      <div><small>${tr('Referral code')}</small><br><strong style="font-size:1.3rem;letter-spacing:.08em">${esc(p.code || tr('Pending approval'))}</strong></div>
      ${p.code ? `<small>${esc(refUrl)}</small><div class="actions">${btn('copyRefCode:' + p.code, tr('Copy code'), 'outline')}${btn('copyRefLink:' + refUrl, tr('Copy invite link'), 'outline')}</div>` : ''}
     </div></div>
    </div>
    <div class="stack">
     ${row(tr('Active paying referred shops'), `${t.activePayingShops} · ${tr('Current renewal rate')}: ${t.currentRenewalRatePct}%`)}
     <progress max="${t.nextTierThreshold}" value="${Math.min(t.activePayingShops, t.nextTierThreshold)}"></progress>
     <small>${t.activePayingShops >= t.nextTierThreshold
       ? tr('15% partner renewal tier active (11+ active paying shops).')
       : `${t.nextTierThreshold - t.activePayingShops} ${tr('more active paying shops to unlock 15% renewal rate (currently 10%).')}`}</small>
     <small>${tr('Rule: Day pass ₹29 = ₹0 · Upgrade bonus ₹200 + 10% · Hold 7 days · Min withdrawal ₹500.')}</small>
    </div>
   </div>
  `)}
  ${box(`${tr('My referred shops')} (${shopsList.length})`, `
   <p><small>${tr('Referred shop business contact only. Customer personal data, uploaded files, and shop printing revenue remain strictly private.')}</small></p>
   <div class="saTableWrap"><table class="saTable"><thead><tr><th>${tr('Shop')}</th><th>${tr('Plan')}</th><th>${tr('Status')}</th><th>${tr('Renewal / Expiry')}</th><th>${tr('Business contact')}</th></tr></thead><tbody>
   ${shopsList.map(s => `<tr><td><strong>${esc(s.name)}</strong><br><small>${esc(s.address)} · ${esc(s.pin)}</small></td><td>${esc(s.plan)}</td><td>${status(s.status, s.status === 'Active')}</td><td>${s.renewalDate ? date(s.renewalDate) : '-'}</td><td><a href="mailto:${esc(s.businessContact)}">${esc(s.businessContact)}</a></td></tr>`).join('') || `<tr><td colspan="5">${tr('No referred shops bound yet.')}</td></tr>`}
   </tbody></table></div>
  `)}
  <div class="saSplit">
   ${box(tr('KYC & payout beneficiary'), `
    <p>${row(tr('KYC Status'), status(p.kycStatus, p.kycStatus === 'Verified'))}${row(tr('Payout mode'), esc(p.payoutMode))}</p>
    ${kycNotice}
    ${(d.beneficiaries || []).map(b => row(`${esc(b.kind)} · ${esc(b.masked_account)}`, status(b.verified ? tr('Verified') : tr('Pending verification'), !!b.verified))).join('')}
    ${form('partnerKyc',
      field(tr('PAN number (optional)'), 'pan', '', 'maxlength="10" placeholder="ABCDE1234F"') +
      select('kind', ['UPI', 'Bank'], 'UPI') +
      field(tr('UPI ID or Bank account number'), 'account', '', 'required minlength="4" placeholder="name@upi or account number"'),
      tr('Save KYC & beneficiary')
    )}
   `)}
   ${box(tr('Withdraw funds'), `
    <p>${row(tr('Minimum withdrawal'), money(t.minWithdrawPaise))}${row(tr('Available balance'), money(w.availablePaise))}</p>
    ${form('partnerWithdraw',
      field(tr('Amount in ₹ (min ₹500)'), 'rupees', Math.max(500, Math.floor(w.availablePaise / 100)), 'type="number" min="500" step="1" required') +
      ((d.beneficiaries || []).length ? select('beneficiaryId', d.beneficiaries.map(b => b.id), d.beneficiaries[0].id) : ''),
      tr('Request withdrawal')
    )}
    <h3>${tr('Withdrawal history')}</h3>
    <div class="saTableWrap"><table class="saTable"><thead><tr><th>ID</th><th>${tr('Amount')}</th><th>${tr('Status')}</th><th>${tr('Note')}</th></tr></thead><tbody>
    ${(d.payouts || []).map(pr => `<tr><td><small>${esc(pr.id)}</small></td><td>${money(pr.amount_paise)}</td><td>${status(pr.status, pr.status === 'Paid')}</td><td><small>${esc(pr.reason)}</small></td></tr>`).join('') || `<tr><td colspan="4">${tr('No withdrawal requests yet.')}</td></tr>`}
    </tbody></table></div>
   `)}
  </div>
  ${box(tr('Commission ledger events'), `
   <div class="saTableWrap"><table class="saTable"><thead><tr><th>${tr('Event')}</th><th>${tr('Shop')}</th><th>${tr('Rate snapshot')}</th><th>${tr('Amount')}</th><th>${tr('Status')}</th><th>${tr('Release / Hold')}</th></tr></thead><tbody>
   ${(d.recentEvents || []).map(ev => `<tr><td>${esc(ev.event_type)}</td><td>${esc(ev.shop_id)}</td><td>${ev.tier_bps_snapshot ? (ev.tier_bps_snapshot / 100) + '%' : tr('Fixed')}</td><td>${money(ev.amount_paise)}</td><td>${status(ev.status, ev.status === 'Available')}</td><td>${date(ev.release_at)}</td></tr>`).join('') || `<tr><td colspan="6">${tr('No commission events yet.')}</td></tr>`}
   </tbody></table></div>
  `)}`
}

async function handlePartnerAction(key, i) {
  if (key === 'partnerSignInModal') {
    modal(tr('Partner Sign In'), form('partnerLogin',
      field('Email address', 'email', '', 'required type="email"') +
      field(tr('Passcode'), 'passcode', '', 'type="password" required minlength="6"'),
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
    const out = await v1Send('/v1/partner/kyc', 'POST', b)
    await sync()
    render()
    toast(`${tr('Saved')} · KYC: ${out.kycStatus}`)
    return true
  }
  if (key === 'partnerWithdraw') {
    const out = await v1Send('/v1/partner/withdrawals', 'POST', {
      amountPaise: Math.round(Number(b.rupees) * 100),
      beneficiaryId: b.beneficiaryId || undefined
    })
    await sync()
    render()
    toast(`${tr('Requested')} · ${out.status}`)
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
