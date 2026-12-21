let saSection='overview',saCache=null,saKey='',saSelectedShop='',saSelectedPlan='cyan',saDrawerOpen=false,saApproveBusy=''
let saFilters={q:'',status:'',plan:'',days:30,from:'',to:'',simErr:false}
let lastPairCode=null

const SA_NAV=[
 ['overview','Overview','LayoutDashboard','overview:read'],
 ['shops','Shops','Store','shops:read'],
 ['kyc','KYC Queue','ShieldCheck','kyc:read'],
 ['plans','Plan Builder','CreditCard','plans:read'],
 ['orders','Orders','ShoppingBag','orders:read'],
 ['devices','Devices','Monitor','devices:read'],
 ['printers','Printers','Printer','printers:read'],
 ['finance','Finance','Wallet','finance:read'],
 ['partners','Partners','User','partners:read'],
 ['support','Support','Ticket','support:read'],
 ['infra','Infra health','ChartColumn','infra:read'],
 ['team','Team & RBAC','ShieldCheck','team:read'],
 ['settings','Settings','Settings','settings:read'],
 ['audit','Audit log','ClipboardList','audit:read']
]

function saHasPerm(perm){
 const perms=data?.adminProfile?.permissions
 if(!perms)return !!data?.admin
 return !perm||perms.includes(perm)
}

async function v1Get(url){
 const r=await fetch(url,{headers:{'X-InkOra':'1'}})
 const res=await r.json()
 if(!r.ok||res.error)throw Error(res.error||'Request failed ('+r.status+')')
 return res
}

async function v1Send(url,method,body){
 if(window.inkPreview)throw Error('Read-only preview. Use the local pilot for this action.')
 const r=await appFetch(url,{method,headers:{'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})
 if(url==='/v1/auth/shop/login')return readAccountResponse(r)
 const res=await r.json()
 if(!r.ok||res.error)throw Error(res.error||'Request failed ('+r.status+')')
 return res
}

function saLoadKey(sec){
 const f=saFilters
 return sec+'|'+(f.kycRole||'')+'|'+(f.kycStatus||'')+'|'+f.q+'|'+f.status+'|'+f.plan+'|'+f.days+'|'+f.from+'|'+f.to+'|'+f.simErr+'|'+saSelectedShop+'|'+saSelectedPlan
}

function saEndpoint(sec){
 const f=saFilters
 if(sec==='overview'){
  const to=f.to?Date.parse(f.to):Date.now()+60000
  const from=f.from?Date.parse(f.from):(Date.now()-f.days*86400000)
  return '/v1/admin/overview?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to)+(f.simErr?'&simulateProviderError=1':'')
 }
 if(sec==='shops')return '/v1/admin/shops?q='+encodeURIComponent(f.q)+'&status='+encodeURIComponent(f.status)+'&plan='+encodeURIComponent(f.plan)
 if(sec==='kyc')return '/v1/admin/kyc?role='+encodeURIComponent(f.kycRole||'all')+'&status='+encodeURIComponent(f.kycStatus||'all')
 if(sec==='orders')return '/v1/admin/orders?q='+encodeURIComponent(f.q)+'&status='+encodeURIComponent(f.status)
 if(sec==='plans')return '/v1/admin/plans'
 if(sec==='devices')return '/v1/admin/devices'
 if(sec==='printers')return '/v1/admin/printers'
 if(sec==='finance')return '/v1/admin/finance'
 if(sec==='partners')return '/v1/admin/partners'
 if(sec==='support')return '/v1/admin/support'
 if(sec==='infra')return '/v1/admin/infra'
 if(sec==='team')return '/v1/admin/team'
 if(sec==='settings')return '/v1/admin/settings'
 if(sec==='audit')return '/v1/admin/audit?q='+encodeURIComponent(f.q)
 return '/v1/admin/overview'
}

let saRequest=0
async function saRefresh(force=false){
 const k=saLoadKey(saSection)
 if(!force&&saKey===k&&saCache)return
 const request=++saRequest
 saKey=k;saCache=null
 try{
  const payload=await v1Get(saEndpoint(saSection))
  let detail=null
  if(saSection==='shops'&&saSelectedShop)detail=await v1Get('/v1/admin/shops/'+encodeURIComponent(saSelectedShop)).catch(()=>null)
  if(request!==saRequest||k!==saLoadKey(saSection))return
  saCache={ok:true,payload,detail}
 }catch(e){
  if(request!==saRequest||k!==saLoadKey(saSection))return
  saCache={ok:false,error:e.message}
 }
 if(data.admin&&location.pathname.startsWith('/admin'))adminRender()
}

function admin(section){
 saDrawerOpen=false
 saSection=SA_NAV.some(x=>x[0]===section)?section:'overview'
 if(!data.admin){
  saRequest++;saKey='';saCache=null
  main.classList.add('narrow')
  main.innerHTML=box('Admin access',
   form('admin',field('Local administrator key','secret','','type="password" required autocomplete="off"'),'Sign in')+
   '<p><small>The pilot key is stored in the <code>.env</code> file. Run <code>Copy-Admin-Key.cmd</code> to copy it.</small></p>'+
   '<details><summary>'+tr('Staff team sign in')+'</summary>'+
   form('staffLogin',field('Staff email','email','','type="email" required')+field('Passcode','passcode','','type="password" required'),'Staff sign in')+
   '</details>'
  )
  return
 }
 adminRender()
 saRefresh()
}

function adminRender(){
 main.classList.remove('narrow')
 const role=data.adminProfile?.role||'Super Admin'
 const navHtml=SA_NAV.filter(([,,,perm])=>saHasPerm(perm)).map(([id,label,ic])=>
  `<a href="/admin/${id==='overview'?'':id}" class="${saSection===id?'on':''}">${icon(ic,17)} ${tr(label)}</a>`
 ).join('')
 let body='<section class="panel"><p>Loading '+esc(saSection)+'…</p></section>'
 if(saCache&&saKey===saLoadKey(saSection)){
  if(!saCache.ok){
   body=`<div class="saBanner"><strong>Degraded / Access Notice:</strong> <span>${esc(saCache.error)}</span>${btn('saReload','Retry')}</div>`
  }else{
   body=renderSaSection(saSection,saCache.payload,saCache.detail)
  }
 }
 main.innerHTML=`<div class="row title"><div><h1>PrintFlix Super Admin</h1><small>Role: ${esc(role)} · No ordinary document content access</small></div><div class="actions">${btn('saToggleDrawer',icon('Menu',16)+' Sections','outline saDrawerToggle','aria-expanded="'+saDrawerOpen+'"')}${btn('saReload',icon('RefreshCw',16)+' Refresh')}${btn('logout','Sign out','outline')}</div></div>
 <div class="saMobPrio">${['overview','kyc','partners','orders','plans','finance'].map(id=>link('/admin/'+(id==='overview'?'':id),id==='kyc'?'KYC':id[0].toUpperCase()+id.slice(1),saSection===id?'dark':'outline')).join('')}</div>
 <div class="saShell ${saDrawerOpen?'open':''}"><aside class="saNav ${saDrawerOpen?'open':''}">${navHtml}</aside><div class="saMain">${body}</div></div>`
}

function renderSaSection(sec,p,detail){
 if(sec==='overview')return saOverviewHtml(p)
 if(sec==='shops')return saShopsHtml(p,detail)
 if(sec==='kyc')return saKycHtml(p)
 if(sec==='plans')return saPlansHtml(p)
 if(sec==='orders')return saOrdersHtml(p)
 if(sec==='devices')return saDevicesHtml(p)
 if(sec==='printers')return saPrintersHtml(p)
 if(sec==='finance')return saFinanceHtml(p)
 if(sec==='partners')return saPartnersHtml(p)
 if(sec==='support')return saSupportHtml(p)
 if(sec==='infra')return saInfraHtml(p)
 if(sec==='team')return saTeamHtml(p)
 if(sec==='settings')return saSettingsHtml(p)
 if(sec==='audit')return saAuditHtml(p)
 return ''
}

 function saOverviewHtml(p){
 const deg=p.degradedReasons||[]
 return `<div class="saBanner ${deg.length?'':'good'}"><div><strong>${esc(p.confidence)}</strong> · Updated ${esc(p.lastUpdatedIst)} (${esc(p.window.timezone)})${deg.length?'<br><small>'+deg.map(esc).join(' · ')+'</small>':''}</div>
 <div class="actions">${[1,7,30].map(d=>btn('saDays:'+d,d+'d',saFilters.days===d?'dark':'outline')).join('')}${btn('saSimErr',saFilters.simErr?'Clear simulated error':'Simulate provider error')}</div></div>
 <div class="saKpis">
  <div class="saKpi"><small>Shops (Total ${p.shops.total})</small><strong>${p.shops.activePaid} paid · ${p.shops.trial} trial</strong><span>${p.shops.unactivated} unactivated · ${p.shops.expired} expired · ${p.shops.suspended} suspended</span></div>
  <div class="saKpi"><small>Guest customer identifiers</small><strong>${p.customers.unverifiedIdentifiers}</strong><span>Unverified phone IDs (not unique people)</span></div>
  <div class="saKpi"><small>Online orders & pages</small><strong>${p.pagesAndOrders.onlineOrders} orders · ${p.pagesAndOrders.onlinePages}p</strong><span>Colour ${p.pagesAndOrders.onlineColor}p · B&amp;W ${p.pagesAndOrders.onlineBw}p</span></div>
  <div class="saKpi"><small>Walk-in pages (estimate)</small><strong>${p.pagesAndOrders.offlinePages}p</strong><span>Colour ${p.pagesAndOrders.offlineColor}p · B&amp;W ${p.pagesAndOrders.offlineBw}p · Unknown ${p.pagesAndOrders.offlineUnknown}p</span></div>
  <div class="saKpi"><small>Shop GMV (belongs to shops)</small><strong>${money(p.finance.shopGmvPaise)}</strong><span>Est. gateway baseline ${money(p.finance.estimatedGatewayFeePaise)} · Refunds ${money(p.finance.refundsPaise)}</span></div>
  <div class="saKpi"><small>PrintFlix subscription income</small><strong>${money(p.finance.inkoraSubscriptionPaise)}</strong><span>Zero print commission · Walk-in est. ${money(p.finance.offlineEstimatePaise)}</span></div>
  <div class="saKpi"><small>KYC Queue &amp; Partner Tasks</small><strong>${p.operations.pendingKycCount??0} KYC pending · ${p.operations.openPartnerTasksCount??0} tasks</strong><span>${link('/admin/kyc','Open KYC Queue','plain')}</span></div>
  <div class="saKpi"><small>Agents & printers</small><strong>${p.operations.agents.online}/${p.operations.agents.paired} agents online</strong><span>Stale ${p.operations.agents.staleOffline} · Review jobs ${p.operations.failedOrReviewJobs} · Printers ${p.operations.printers.active}/${p.operations.printers.total}</span></div>
  <div class="saKpi"><small>Storage & support</small><strong>${p.operations.openTickets} open tickets</strong><span>${p.operations.storageFiles} encrypted blobs (${(p.operations.storageBytes/1024).toFixed(1)} KB)</span></div>
 </div>`
}

function kycLabel(status){
 return ({Verified:'Approved',NeedsAction:'Needs action',UnderReview:'Under review',NotStarted:'Not started'})[status]||status
}

async function saveKycDecision(id,action,userReason='',internalNote=''){
 const expected={approve:'Verified',resubmit:'NeedsAction',reject:'Rejected'}[action]
 if(!expected)throw Error('Choose a valid KYC decision.')
 const decision=await v1Send('/v1/admin/kyc/'+encodeURIComponent(id)+'/decision','POST',{action,userReason,internalNote})
 if(decision.id!==id||decision.status!==expected)throw Error('Unexpected KYC result. Refresh the queue to confirm the status.')
 if(dialog.open)dialog.close()
 // A failed refresh should not prompt a second submission of a saved decision.
 saCache=null
 const refreshed=await Promise.allSettled([sync(),saRefresh(true)])
 const label=action==='approve'?'KYC approved':action==='reject'?'KYC rejected':'Resubmission requested'
 const stale=refreshed.some(r=>r.status==='rejected')||!saCache?.ok
 toast(label+(stale?'. Refresh to load the latest status.':''))
}

function saKycHtml(p){
 const c=p.counts||{total:0,pending:0,verified:0,rejected:0}
 const filters=`<div class="saFilters">
  <label>Role<select id="saKycRole"><option value="all" ${saFilters.kycRole==='all'||!saFilters.kycRole?'selected':''}>All</option><option value="shop" ${saFilters.kycRole==='shop'?'selected':''}>Shop Owners</option><option value="partner" ${saFilters.kycRole==='partner'?'selected':''}>Partners</option></select></label>
  <label>Status<select id="saKycStatus"><option value="all" ${saFilters.kycStatus==='all'||!saFilters.kycStatus?'selected':''}>All</option>${['Pending','Submitted','UnderReview','Verified','Rejected','NeedsAction'].map(x=>`<option value="${x}" ${saFilters.kycStatus===x?'selected':''}>${kycLabel(x)}</option>`).join('')}</select></label>
  ${btn('saApplyKycFilter','Filter','dark')}
 </div>`
 const viewLink=(fid,lbl)=>fid?`<a class="outline" href="/v1/admin/kyc/${esc(fid)}/view" target="_blank" rel="noopener">${esc(lbl)}</a>`:''
 return box(`KYC verification queue (${c.total})`,
  `<div class="actions" style="margin-bottom:10px">${status('Pending/Review: '+c.pending,c.pending===0)}${status('Approved: '+c.verified,true)}${status('Rejected/Resubmit: '+c.rejected,false)}</div>
  <p><small>Authorized KYC review access is logged. Raw Aadhaar &amp; PAN remain masked; evidence opens via short-lived no-store view. Approve saves your decision immediately. Payment provider verification is separate.</small></p>
  ${filters}
  <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Applicant</th><th>Role &amp; Verification</th><th>Masked PAN / ID / Payout</th><th>Evidence</th><th>Status</th><th>Decision</th></tr></thead><tbody>
  ${(p.items||[]).map(k=>`<tr><td data-label="Applicant"><strong>${esc(k.displayName)}</strong><br><small>${esc(k.ownerId)} · ${esc(k.maskedContact)}</small></td>
  <td data-label="Role">${esc(k.ownerType)} · rev ${k.revision}<br><small>Mobile: ${k.mobileVerified?'✓':'—'} · Email: ${k.emailVerified?'✓':'—'}</small></td>
  <td data-label="Details"><small>PAN: ${esc(k.panMasked||'—')} · ${esc(k.idType)} ••${esc(k.idLast4||'—')}</small><br><small>${esc(k.bankMasked||k.upiMasked||'—')} (${esc(k.ifsc||'-')})</small></td>
  <td data-label="Evidence"><div class="kycActions">${viewLink(k.evidence?.panFileId,'PAN')}${viewLink(k.evidence?.idFrontFileId,'ID Front')}${viewLink(k.evidence?.idBackFileId,'ID Back')}${viewLink(k.evidence?.selfieFileId,'Selfie')||'<small>Metadata only</small>'}</div></td>
  <td data-label="Status"><span class="saTag ${k.status==='Verified'?'ok':['Rejected','NeedsAction'].includes(k.status)?'bad':'warn'}">${esc(kycLabel(k.status))}</span><br><small>Provider: ${esc(k.providerStatus)}</small>${k.rejectionReason?'<br><small>Reason: '+esc(k.rejectionReason)+'</small>':''}</td>
  <td data-label="Decision"><div class="kycActions">${saHasPerm('kyc:write')?
   (k.status==='Verified'?'':btn('saKycApprove:'+esc(k.id),'Approve','dark'))+
   btn('saKycModal:'+esc(k.id)+':resubmit','Request changes','outline')+btn('saKycModal:'+esc(k.id)+':reject','Reject','outline'):''}</div></td></tr>`).join('')||'<tr><td colspan="6">No KYC submissions yet.</td></tr>'}</tbody></table></div>`
 )
}

function saShopsHtml(p,detail){
 const filters=`<div class="saFilters"><label>Search<input id="saQ" value="${esc(saFilters.q)}" placeholder="Shop ID, name, area"></label>
 <label>Status<select id="saStatus"><option value="">All</option>${['Active','Trial','Unactivated','Expired','Suspended'].map(x=>`<option ${saFilters.status===x?'selected':''}>${x}</option>`).join('')}</select></label>
 ${btn('saApplyFilter','Filter','dark')}</div>`
 const table=`<div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Shop</th><th>Status</th><th>Plan</th><th>Devices</th><th>GMV</th><th>Contact</th><th></th></tr></thead><tbody>
 ${p.items.map(s=>`<tr><td data-label="Shop"><strong>${esc(s.name)}</strong><br><small>${esc(s.id)} · ${esc(s.pin)}</small></td>
 <td data-label="Status"><span class="saTag ${s.status==='Suspended'?'bad':s.status==='Active'?'ok':'warn'}">${esc(s.status)}</span></td>
 <td data-label="Plan">${esc(s.plan)}<br><small>${esc(s.untilIst||'Not activated')}</small></td>
 <td data-label="Devices">${s.activePrinters}/${s.printerLimit??'∞'} printers<br><small>${s.agentOnline?'Agent online':s.agentPaired?'Agent stale/paused':'No agent'}</small></td>
 <td data-label="GMV">${money(s.gmvPaise)}<br><small>${s.orderCount} orders</small></td>
 <td data-label="Contact"><small>${esc(s.maskedContact)}</small></td>
 <td data-label="Manage">${btn('saPickShop:'+s.id,'Manage')}</td></tr>`).join('')||'<tr><td colspan="7">No shops found.</td></tr>'}</tbody></table></div>`
 let detailHtml=''
 if(detail){
  const s=detail.shop,e=detail.entitlements
  detailHtml=box('Shop control: '+esc(s.name),`
  <div class="saSplit">
   <div class="stack">${row('Shop ID',esc(s.id))}${row('Plan / Source',esc(s.plan)+' ('+esc(e.source)+')')}${row('Printer limit',e.entitlements.unlimitedPrinters?'Unlimited':e.entitlements.effectiveMaxPrinters)}${row('Active/queued orders',detail.impactPreview.activeOrQueuedOrders)}${row('Data retention','Preserved on suspend/expiry')}
   ${saHasPerm('shops:write')?form('saShopBan','<input type="hidden" name="id" value="'+esc(s.id)+'"><input type="hidden" name="op" value="'+(s.banned?'reinstate':'suspend')+'">'+field('Audit reason','reason','','required minlength="3" placeholder="Policy or billing reason"'),s.banned?'Reinstate shop':'Suspend shop'):''}
   </div>
   ${saHasPerm('plans:write')?`<div class="stack"><h3>Subscription adjustment</h3>
   ${form('saShopSub','<input type="hidden" name="id" value="'+esc(s.id)+'">'+select('action',['extend_trial','grant_complimentary','schedule_change'], 'extend_trial')+field('Plan ID (for complimentary/schedule)','planId','cyan','')+field('Days (trial / complimentary)','days','7','type="number" min="1" max="365"')+field('Audit reason','reason','','required minlength="3"'),'Apply subscription change')}</div>`:''}
  </div>`)
 }
 return box('Shops ('+p.total+')',filters+table)+detailHtml
}

function saPlansHtml(p){
 const selected=p.plans.find(x=>x.id===saSelectedPlan)||p.plans[0]
 const list=p.plans.map(pl=>{
  const pub=pl.versions.find(v=>v.status==='published')
  const draft=pl.versions.find(v=>v.status==='draft')
  const v=pub||draft||pl.versions[0]
  return `<div class="order stack"><div class="row"><strong>${esc(v?.name?.en||pl.id)} (${esc(pl.id)})</strong><span class="saTag ${pl.status==='archived'?'bad':'ok'}">${esc(pl.status)} · ${pl.activeSubscribers} shops</span></div>
  <small>Live v${pub?.versionNumber||'-'} ${draft?'· Draft v'+draft.versionNumber:''}</small>
  <div class="actions">${btn('saPickPlan:'+pl.id,'Edit / Inspect',pl.id===selected?.id?'dark':'outline')}${saHasPerm('plans:write')?btn('saDupPlan:'+pl.id,'Duplicate'):''}${saHasPerm('plans:write')?btn('saArchPlan:'+pl.id+':'+(pl.status==='archived'?'restore':'archive'),pl.status==='archived'?'Restore':'Archive'):''}</div></div>`
 }).join('')

 const latestPub=selected?.versions.find(v=>v.status==='published')
 const draftVer=selected?.versions.find(v=>v.status==='draft')||latestPub||selected?.versions[0]
 const priceMap=Object.fromEntries((draftVer?.prices||[]).map(pr=>[pr.cycle,pr.amountPaise]))
 const ent=draftVer?.entitlements||{}
 const featSet=new Set(ent.features||[])

 const editor=selected&&draftVer?`<div class="stack">
  <h3>Editing ${esc(selected.id)} (${draftVer.status==='draft'?'Draft v'+draftVer.versionNumber:'From Live v'+draftVer.versionNumber})</h3>
  ${form('saSaveDraft','<input type="hidden" name="planId" value="'+esc(selected.id)+'">'+
  '<div class="saSplit">'+field('Name (EN)','nameEn',draftVer.name?.en||'')+field('Name (HI)','nameHi',draftVer.name?.hi||'','')+field('Name (GU)','nameGu',draftVer.name?.gu||'','')+field('Badge','badge',draftVer.badge||'','')+'</div>'+
  field('Description (EN)','descEn',draftVer.description?.en||'')+
  '<div class="saSplit">'+field('Monthly (paise)','pMonthly',priceMap.monthly??'','')+field('Yearly (paise)','pYearly',priceMap.yearly??'','')+field('Lifetime (paise)','pLifetime',priceMap.lifetime??'','')+field('Day Pass (paise)','pDay',priceMap.day_pass??'','')+'</div>'+
  '<div class="saSplit">'+field('Max agents','maxAgents',ent.maxAgents??1,'type="number" min="0"')+field('Max printers','maxPrinters',ent.maxPrinters??1,'type="number" min="0"')+field('Max employees','maxEmployees',ent.maxEmployees??1,'type="number" min="0"')+'</div>'+
  '<div class="saChecks"><label><input type="checkbox" name="unlimitedAgents" '+(ent.unlimitedAgents?'checked':'')+'>Unlimited agents</label><label><input type="checkbox" name="unlimitedPrinters" '+(ent.unlimitedPrinters?'checked':'')+'>Unlimited printers</label><label><input type="checkbox" name="unlimitedEmployees" '+(ent.unlimitedEmployees?'checked':'')+'>Unlimited employees</label></div>'+
  '<strong>Implemented feature registry</strong><div class="saChecks">'+p.features.map(f=>`<label><input type="checkbox" name="feat_${esc(f.key)}" ${featSet.has(f.key)?'checked':''}>${esc(f.label)}</label>`).join('')+'</div>'+
  field('Draft change reason','reason','Admin catalog update','required'),
  'Save draft')}
  <div class="actions">${btn('saPreviewPlan:'+selected.id,'Preview impact','outline')}${saHasPerm('plans:write')&&selected.versions.some(v=>v.status==='draft')?btn('saPublishPlan:'+selected.id,'Publish draft live','dark'):''}</div>
  <div id="saPlanPreview"></div>
  <h4>Version history</h4>
  ${selected.versions.map(v=>row('v'+v.versionNumber+' · '+v.status+' ('+v.prices.map(x=>x.cycle+':'+money(x.amountPaise)).join(', ')+')',v.status!=='published'&&saHasPerm('plans:write')?btn('saRollback:'+selected.id+':'+v.id,'Publish as rollback'):status('Current',v.status==='published'))).join('')}
 </div>`:''

 const addonsHtml=p.addons.map(a=>row(esc(a.name)+' ('+esc(a.code)+')',money(a.amountPaise)+'/'+a.cycle+' · exempt: '+esc(a.exemptPlans.join(',')))).join('')
 return box('Plan Builder (database-driven)',`<div class="actions">${saHasPerm('plans:write')?btn('saNewPlan','Create new plan','dark'):''}</div><div class="saSplit"><div class="stack">${list}<h4>Add-on pricing</h4>${addonsHtml}</div><div>${editor}</div></div>`)
}

function saOrdersHtml(p){
 return box('Orders & job timelines ('+p.total+')',`<p>Customer file bytes are never accessible in Super Admin.</p><div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Order</th><th>Shop</th><th>Customer</th><th>Status</th><th>Amount</th><th>Groups & attempts</th><th>Actions</th></tr></thead><tbody>
 ${p.items.map(o=>`<tr><td data-label="Order"><strong>#${esc(o.id)}</strong><br><small>${esc(o.createdIst)}</small></td><td data-label="Shop">${esc(o.shopId)}</td><td data-label="Customer">${esc(o.maskedCustomer)}</td>
 <td data-label="Status"><span class="saTag ${o.status==='Refunded'?'bad':o.status==='Ready'||o.status==='Collected'?'ok':'warn'}">${esc(o.status)}</span></td>
 <td data-label="Amount">${money(o.amountPaise)}</td>
 <td data-label="Groups">${o.groups.map(g=>esc(g.name)+' ('+g.pages+'p)').join(', ')}${o.attempts.length?'<br><small>'+o.attempts.map(a=>esc(a.stage)+': '+esc(a.reason)).join('; ')+'</small>':''}</td>
 <td data-label="Actions" class="actions">${saHasPerm('orders:write')&&o.groups.some(g=>!g.done)?btn('saRetryOrder:'+o.id,'Retry'):''}${saHasPerm('finance:write')&&o.paid&&o.status!=='Refunded'?btn('saRefundOrder:'+o.id,'Refund'):''}</td></tr>`).join('')||'<tr><td colspan="7">No orders yet.</td></tr>'}</tbody></table></div>`)
}

function saDevicesHtml(p){
 return box('Windows Agents & remote commands',`<p>Offline/unpaired devices are shown stale. Commands remain <strong>PendingAck</strong> until device acknowledges; remote execution is disabled in local preview.</p>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Shop</th><th>Health</th><th>Heartbeat (IST)</th><th>Mode</th><th>Queue</th><th>Commands</th></tr></thead><tbody>
 ${p.devices.map(d=>`<tr><td data-label="Shop"><strong>${esc(d.shopName)}</strong><br><small>${esc(d.shopId)} (${d.pairedCount||0} PC)</small></td>
 <td data-label="Health"><span class="saTag ${d.stale?'bad':d.health==='Healthy'?'ok':'warn'}">${esc(d.health)}</span></td>
 <td data-label="Heartbeat">${esc(d.lastHeartbeatIst||'Never')}</td>
 <td data-label="Mode">${d.capabilities.physical?'Physical':'Demo'}</td>
 <td data-label="Queue">${d.queuedJobs} queued · ${d.reviewClaims} review</td>
 <td data-label="Commands">${saHasPerm('devices:write')?btn('saCmd:'+d.shopId,'Send allowlisted command'):''}<br><small>${d.commands.slice(0,2).map(c=>esc(c.command)+':'+esc(c.status)).join(' | ')}</small></td></tr>`).join('')}</tbody ></table></div>`)
}

function saPrintersHtml(p){
 return box('Printers (queue vs physical identity)',`<div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Shop</th><th>Queue identity</th><th>Physical device</th><th>Mode</th><th>Role</th><th>Status</th></tr></thead><tbody>
 ${p.printers.map(pr=>`<tr><td data-label="Shop">${esc(pr.shopName)}</td><td data-label="Queue ID">${esc(pr.queueIdentity)}</td><td data-label="Device">${esc(pr.physicalDevice)}</td><td data-label="Mode">${esc(pr.mode)}</td><td data-label="Role">${esc(pr.role)}</td><td data-label="Status"><span class="saTag">${esc(pr.status)}</span></td></tr>`).join('')}</tbody></table></div>`)
}

function saFinanceHtml(p){
 const sep=p.separation||{}
 return box('Finance, reconciliation & immutable ledger',`
 <p><small>${esc(sep.shopPrintCollectionsNote||'Printing fees belong 100% to shop.')} · ${esc(sep.gatewayBaselineNote||'')} · Voluntary fee deduction: ${sep.voluntaryFeeDeductionEnabled?'On':'Off'} · 6% penalty: ${sep.sixPercentPenaltyApproved?'On':'Not approved'}</small></p>
 <div class="saKpis">
  <div class="saKpi"><small>Shop GMV (belongs to shops)</small><strong>${money(p.totals.shopGmvPaise)}</strong></div>
  <div class="saKpi"><small>PrintFlix subscription income</small><strong>${money(p.totals.inkoraSubscriptionPaise)}</strong></div>
  <div class="saKpi"><small>Refunds (orders/partial)</small><strong>${money(p.totals.refundsPaise)}</strong></div>
  <div class="saKpi"><small>Provider switches</small><strong>${p.providerSwitches.razorpay?'Live/Test':'Off'} / ${p.providerSwitches.payouts?'Payouts On':'Payouts Off'}</strong></div>
 </div>
 ${saHasPerm('finance:write')?`<h3>Run daily settlement reconciliation</h3>${form('saReconcileForm',field('Audit note','reason','Daily provider check','required minlength="3"'),'Run reconciliation')}`:''}
 <h3>Recent reconciliations (${(p.reconciliations||[]).length})</h3>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Date (UTC)</th><th>Captured</th><th>Refunded</th><th>Payouts</th><th>Discrepancy</th><th>Status</th></tr></thead><tbody>
 ${(p.reconciliations||[]).slice(0,10).map(r=>`<tr><td data-label="Date (UTC)">${esc(r.run_date_utc)}</td><td data-label="Captured">${money(r.captured_paise)}</td><td data-label="Refunded">${money(r.refunded_paise)}</td><td data-label="Payouts">${money(r.payout_paise)}</td><td data-label="Discrepancy">${money(r.discrepancy_paise)}</td><td data-label="Status">${esc(r.status)}</td></tr>`).join('')||'<tr><td colspan="6">No reconciliations run yet.</td></tr>'}</tbody></table></div>
 <h3>Order refunds &amp; partial adjustments (${(p.orderRefunds||[]).length})</h3>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Refund ID</th><th>Order</th><th>Kind</th><th>Amount</th><th>Fee Deduct</th><th>Provider Status</th></tr></thead><tbody>
 ${(p.orderRefunds||[]).slice(0,20).map(r=>`<tr><td data-label="Refund ID"><small>${esc(r.id)}</small></td><td data-label="Order">${esc(r.order_id)}</td><td data-label="Kind">${esc(r.kind)}</td><td data-label="Amount">${money(r.amount_paise)}</td><td data-label="Fee Deduct">${money(r.fee_deduction_paise)}</td><td data-label="Provider Status">${esc(r.provider_status)}</td></tr>`).join('')||'<tr><td colspan="6">No order refunds yet.</td></tr>'}</tbody></table></div>
 <h3>Partner payout requests (${(p.payoutRequests||[]).length})</h3>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>ID</th><th>Partner</th><th>Amount</th><th>Mode</th><th>Status</th><th>Action</th></tr></thead><tbody>
 ${(p.payoutRequests||[]).slice(0,25).map(pr=>`<tr><td data-label="ID"><small>${esc(pr.id)}</small></td><td data-label="Partner">${esc(pr.partner_name||pr.partner_id)}</td><td data-label="Amount">${money(pr.amount_paise)}</td><td data-label="Mode">${esc(pr.mode)}</td><td data-label="Status">${esc(pr.status)}</td><td data-label="Action" class="actions">${saHasPerm('finance:write')&&['PendingApproval','PendingProvider','UnknownPendingReconcile'].includes(pr.status)?btn('saPayoutDecision:'+pr.id+':Approved','Approve')+btn('saPayoutDecision:'+pr.id+':Rejected','Reject'):''}</td></tr>`).join('')||'<tr><td colspan="6">No partner payout requests yet.</td></tr>'}</tbody></table></div>
 <h3>Immutable ledger (latest ${p.ledger.length})</h3>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Kind</th><th>Direction</th><th>Shop</th><th>Order</th><th>Amount</th><th>Source</th><th>Note</th></tr></thead><tbody>
 ${p.ledger.slice(0,30).map(l=>`<tr><td data-label="Kind">${esc(l.kind)}</td><td data-label="Direction">${esc(l.direction)}</td><td data-label="Shop">${esc(l.shop_id||'-')}</td><td data-label="Order">${esc(l.order_id||'-')}</td><td data-label="Amount">${money(l.amount_paise)}</td><td data-label="Source">${esc(l.source)}</td><td data-label="Note">${esc(l.note)}</td></tr>`).join('')||'<tr><td colspan="7">No ledger entries yet.</td></tr>'}</tbody></table></div>`)
}

function saPartnersHtml(p){
 const counts={Pending:0,Approved:0,Declined:0,Suspended:0}
 for(const pt of p.partners)if(counts[pt.status]!==undefined)counts[pt.status]++
 return box('Partners & referral attribution',`<div class="actions" style="margin-bottom:10px">${status('Pending: '+counts.Pending,counts.Pending===0)}${status('Approved: '+counts.Approved,true)}${status('Declined: '+counts.Declined,false)}</div>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Partner</th><th>KYC & Mode</th><th>Status & Code</th><th>Tier & Shops</th><th>Wallet (Pending / Avail / Paid)</th><th>Actions</th></tr></thead><tbody>
 ${p.partners.map(pt=>`<tr><td data-label="Partner"><strong>${esc(pt.name)}</strong><br><small>${esc(pt.city)} · ${esc(pt.maskedEmail)}</small></td>
 <td data-label="KYC & Mode"><small>KYC: ${esc(pt.kycStatus)}</small><br><small>${esc(pt.payoutMode)}</small></td>
 <td data-label="Status & Code">${esc(pt.status)} ${pt.code?'· <b>'+esc(pt.code)+'</b>':''}</td>
 <td data-label="Tier & Shops">${pt.tierRatePct}% · ${pt.activePayingShops} active / ${pt.referredShops.length} total</td>
 <td data-label="Wallet">${money(pt.wallet?.pendingPaise||0)} / ${money(pt.wallet?.availablePaise||0)} / ${money(pt.wallet?.paidPaise||0)}</td>
 <td data-label="Actions" class="actions">${saHasPerm('partners:write')&&pt.status==='Pending'?btn('saApproveQuick:'+pt.id,saApproveBusy===pt.id?'Approving…':'Approve','dark',saApproveBusy===pt.id?'disabled':''):''}${saHasPerm('partners:write')&&pt.status==='Pending'?btn('saPartner:'+pt.id+':Declined','Decline'):''}${saHasPerm('partners:write')&&pt.status==='Approved'?btn('saPartner:'+pt.id+':Suspended','Suspend'):''}</td></tr>`).join('')||'<tr><td colspan="6">No partner applications yet.</td></tr>'}</tbody></table></div>`+
 `<h3>Pending payout requests (${(p.pendingPayouts||[]).length})</h3><div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Request ID</th><th>Partner</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>
 ${(p.pendingPayouts||[]).map(pr=>`<tr><td data-label="ID"><small>${esc(pr.id)}</small></td><td data-label="Partner"><small>${esc(pr.partner_id)}</small></td><td data-label="Amount">${money(pr.amount_paise)}</td><td data-label="Status">${esc(pr.status)}</td><td data-label="Actions" class="actions">${saHasPerm('finance:write')?btn('saPayoutDecision:'+pr.id+':Approved','Approve')+btn('saPayoutDecision:'+pr.id+':Rejected','Reject'):''}</td></tr>`).join('')||'<tr><td colspan="5">No pending partner payout requests.</td></tr>'}</tbody></table></div>`+
 `<h3>Assigned partner service tasks (${(p.tasks||[]).length})</h3><div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Task</th><th>Partner</th><th>Shop</th><th>Status</th><th>Notes</th></tr></thead><tbody>
 ${(p.tasks||[]).map(tk=>`<tr><td data-label="Task"><strong>${esc(tk.title)}</strong> <small>(${esc(tk.priority)})</small></td><td data-label="Partner">${esc(tk.partnerName)}</td><td data-label="Shop">${esc(tk.shopName)}</td><td data-label="Status">${esc(tk.status)}</td><td data-label="Notes"><small>${esc(tk.resolution_note||tk.escalation_reason||tk.description)}</small></td></tr>`).join('')||'<tr><td colspan="5">No service tasks assigned yet.</td></tr>'}</tbody></table></div>`+
 (saHasPerm('partners:write')?`<h3>Assign partner service task</h3>${form('saAssignTaskForm',field('Approved Partner ID','partnerId','','required')+field('Shop ID','shopId','','required')+select('priority',['normal','high','urgent','low'],'normal')+field('Task title','title','','required minlength="3" placeholder="e.g. Assist printer setup"')+field('Issue description (no customer files)','description','','placeholder="Counter guidance / troubleshooting scope"'),'Assign task')}`:'')+
 (saHasPerm('partners:write')?`<h3>Audited referral override</h3>${form('saRefFix',field('Shop ID','shopId','','required')+field('Approved Partner ID (blank to clear)','partnerId','','')+field('Dispute / audit reason','reason','','required minlength="3"'),'Update attribution')}`:'')+
 (saHasPerm('finance:write')?`<h3>Reverse commission on refunded payment</h3>${form('saReverseComm',field('Source payment event ID','sourcePaymentId','','required')+field('Refund / chargeback reason','reason','','required minlength="3"'),'Reverse commission')}`:''))
}

function saSupportHtml(p){
 return box('Support tickets',p.tickets.map(t=>`<div class="order stack">${row('#'+esc(t.orderId||t.id)+' · '+esc(t.shopId)+' · '+esc(t.category)+' ('+esc(t.priority)+')',esc(t.status))}<p>${esc(t.message)}</p>${t.reply?'<strong>'+esc(t.reply)+'</strong>':''}${saHasPerm('support:write')?btn('saTicketEdit:'+t.id,'Update / Escalate'):''}</div>`).join('')||'No tickets.')
}

function saInfraHtml(p){
 const ob=p.observability||{}
 return box('Infrastructure health & TRD observability',`<p>Checked ${esc(p.checkedAtIst)} · Source: ${esc(p.source)}</p>
 <div class="saSplit">
  <div class="stack">${row('API',esc(p.api.status)+' · Node '+esc(p.api.nodeVersion))}${row('Database',esc(p.database.driver)+' · '+p.database.tables+' tables')}${row('Storage mode',esc(p.storage.mode))}${row('Encrypted blobs',p.storage.filesStored+' ('+p.storage.totalBytes+' bytes)')}${row('Queue depth / Unknown review',(ob.queueDepth??0)+' queued · '+(ob.unknownCount??0)+' unknown')}</div>
  <div class="stack">${row('R2 queue backlog',p.storage.r2QueueBacklog)}${row('Webhooks processed',p.webhooks.processedCount)}${row('Agents healthy / stale',p.agents.healthy+' / '+p.agents.stale)}${row('Payment discrepancies / Payout fails',(ob.paymentReconciliationDiscrepancies??0)+' / '+(ob.payoutFailures??0))}${row('External switches',Object.entries(p.integrations).map(([k,v])=>k+':'+(v?'on':'off')).join(', '))}</div>
 </div>`)
}

function saTeamHtml(p){
  return box('Admin team & RBAC',`<h3>Staff members (${p.sessions.length} active sessions)</h3><div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>MFA</th><th>Status</th><th></th></tr></thead><tbody>
 ${p.members.map(m=>`<tr><td data-label="Name">${esc(m.name)}</td><td data-label="Email">${esc(m.email)}</td><td data-label="Role">${esc(m.role)}</td><td data-label="MFA">${m.mfa_enabled?'Enabled':'Off (pending prod)'}</td><td data-label="Status">${esc(m.status)}</td><td data-label="Actions" class="actions">${saHasPerm('team:write')&&m.status==='active'?btn('saRevokeSessions:'+m.id,'Kill sessions')+btn('saRevokeStaff:'+m.id,'Revoke'):''}</td></tr>`).join('')||'<tr><td colspan="6">No additional staff members invited yet.</td></tr>'}</tbody></table></div>`+
 (saHasPerm('team:write')?`<h3>Invite staff member</h3>${form('saInviteStaff',field('Name','name','','required')+field('Email','email','','type="email" required')+select('role',p.availableRoles,'Support')+field('Initial passcode','passcode','','type="password" required minlength="6"')+field('Audit reason','reason','Team onboarding','required'),'Invite member')}`:''))
}

function saSettingsHtml(p){
 const cur=p.current
 return box('Versioned platform settings',`<div class="saCode">${esc(JSON.stringify(cur.data,null,2))}</div>
 ${saHasPerm('settings:write')?form('saSaveSettings',field('Trial days','trialDays',cur.data.trialDays,'type="number" min="1" max="365"')+field('Grace days','graceDays',cur.data.graceDays,'type="number" min="0" max="60"')+field('Partner hold days','partnerHoldDays',cur.data.partnerHoldDays,'type="number" min="0" max="90"')+field('Support contact','supportContact',cur.data.supportContact,'required')+field('Audit reason','reason','','required minlength="3"'),'Publish settings version'):''}
 <h4>History</h4>${p.versions.map(v=>row('v'+v.version_number+' · '+v.status,esc(v.reason))).join('')}`)
}

function saAuditHtml(p){
 return box('Redacted audit log ('+p.total+')',`<div class="actions">${saHasPerm('export:read')?'<a class="outline" href="/v1/admin/audit.csv" download="PrintFlix-audit-redacted.csv">Export redacted CSV</a>':''}</div>
 <div class="saTableWrap"><table class="saTable saMobCards"><thead><tr><th>IST</th><th>Actor (Role)</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead><tbody>
 ${p.items.map(a=>`<tr><td data-label="IST"><small>${esc(a.createdIst)}</small></td><td data-label="Actor">${esc(a.actor)}<br><small>${esc(a.actorRole)}</small></td><td data-label="Action">${esc(a.action)}</td><td data-label="Target">${esc(a.targetType)}:${esc(a.targetId)}</td><td data-label="Reason">${esc(a.reason)}</td></tr>`).join('')||'<tr><td colspan="5">No audit events yet.</td></tr>'}</tbody></table></div>`)
}

function downloadAgentPage(){
 const s=data.shop
 const a=data.agent
 const isOwner=s&&data.shopRole!=='employee'
 return `<section class="panel stack">
  <div class="eyebrow"><i></i> PrintFlix · Windows Agent (__WINDOWS_RELEASE__ pilot)</div>
  <h1>Download PrintFlix Desktop Agent</h1>
  <p>Connect your Windows 10/11 x64 shop PC to test physical output. Works as a background Windows Service with a desktop window and tray.</p>
  <div class="dlCards">
   <article class="order stack">
    <strong>Windows desktop + service + tray · unsigned test build</strong>
    <p>Installs the PrintFlix background service with automatic startup, crash recovery, SQLite WAL queue, and DPAPI credential storage. Requires Administrator approval.</p>
    <a class="dark" download="PrintFlixSetup.exe" href="/download/PrintFlixSetup.exe">${icon('Download',18)} Download PrintFlixSetup.exe</a>
   </article>

  </div>
  <div class="order stack">
   <h3>Pairing instructions</h3>
   <p>1. Keep the PrintFlix server running on this computer at <code>${esc(location.origin)}</code>. Check Settings &amp; support in the agent and use this same endpoint.</p>
   <p>2. ${s?(isOwner?btn('agentCode','Generate 5-minute pairing code','dark'):'Sign in as the shop owner to generate a pairing code.'):link('/merchant','Open Shop owner → Device setup','dark')}</p>
   <p>3. Run <b>PrintFlixSetup.exe</b> and enter the single-use code within 5 minutes.</p>
   ${lastPairCode&&lastPairCode.expires>Date.now()?`<div class="code"><strong>${esc(lastPairCode.code)}</strong></div><small>Valid for 5 minutes · ${btn('copyPairCode','Copy code')}</small>`:''}
   ${a?`<p>Current connected PCs: <b>${(a.devices||[]).length}</b></p>`:''}
  </div>
  <small>Note: Builds are unsigned local pilots. Open Device setup, select your Windows queue and authorize one test page. Customer printing is paused.</small>
 </section>`
}

function trackView(token){
 main.classList.add('narrow')
 if(!token){main.innerHTML=box('Track order','<p>Open the signed tracking link from your order confirmation.</p>'+link('/orders','My orders','dark'));return}
 main.innerHTML=box('Track order','<p>Loading live status…</p>')
 v1Get('/v1/track/'+encodeURIComponent(token)).then(o=>{
  if(!location.pathname.startsWith('/track/'))return
  main.innerHTML=link('/orders',icon('ChevronLeft')+' My orders','back')+box(tr('Order')+' #'+esc(o.id),`
   ${timeline(o)}${row(esc(o.shopName),status(o.status))}<p>${esc(o.shopAddress)} · ${esc(o.shopPin)}</p>
   ${o.groups.map(g=>row(esc(g.name)+' · '+g.pages+' '+tr('pages')+' · '+g.copies+'×',money(g.amount))).join('')}
   <hr>${row('Total',money(o.amount))}
   ${o.code?`<div class="code">Pickup code <strong>${esc(o.code)}</strong></div>`:''}
   ${['Reserved','Queued'].includes(o.status)?btn('trackCancel:'+token,'Cancel before printing'):''}
   <h3>Report print or quality issue</h3>
   ${form('trackIssue','<input type="hidden" name="token" value="'+esc(token)+'">'+select('kind',['quality_reprint','partial_failure','pickup_help','refund_inquiry'],'quality_reprint')+field('Details','description','','required minlength="4" maxlength="1000"'),'Submit issue')}
   ${o.issues?.length?'<h4>Reported issues</h4>'+o.issues.map(x=>row(esc(x.kind)+' · '+esc(x.status),esc(x.description))).join(''):''}
  `)
 }).catch(e=>{if(location.pathname.startsWith('/track/'))main.innerHTML=box('Track order','<p>'+esc(e.message)+'</p>'+link('/','Find shops','dark'))})
}

function teamPanel(s){
 const t=data.team||{members:[],invites:[]}
 if(data.shopRole==='employee')return box('Team','<p>Only the shop owner can manage team invitations and permissions.</p>')
 return box('Shop team & permissions',`<p>Invite employees with restricted shop access. Only the owner can change pricing, refunds, or payouts.</p>
 <h3>Active employees</h3>
 ${t.members.map(m=>`<div class="order stack">${row(esc(m.name)+' · '+esc(m.email),status(m.status,m.status==='active'))}
  <div class="actions">
   ${btn('empReport:'+m.id+':'+(m.reportsView?'0':'1'),m.reportsView?'Revoke report view':'Grant report view')}
   ${m.status==='active'?btn('empRevoke:'+m.id,'Revoke employee'):''}
  </div></div>`).join('')||'<p>No employees added yet.</p>'}
 <h3>Invite employee</h3>
 ${form('inviteEmp',field('Employee name','name','','required minlength="2"')+field('Employee email','email','','type="email" required')+'<label class="check"><input type="checkbox" name="reportsView">Allow view-only access to Profit reports</label>','Send invite')}
 `)+(t.invites.length?box('Recent invites',t.invites.map(i=>row(esc(i.name)+' ('+esc(i.email)+')',i.used_at?'Accepted':'Pending')).join('')):'')
}

async function handleAdminAction(key,i,j){
 if(key==='copyPairCode'&&lastPairCode){await navigator.clipboard?.writeText(lastPairCode.code);toast('Pairing code copied');return true}
 if(key==='copyTrack'){await navigator.clipboard?.writeText(location.origin+'/track/'+i);toast('Tracking link copied');return true}
 if(key==='forgetGuest'){if(typeof localStorage!=='undefined')localStorage.removeItem('inkGuest');await fetch('/v1/guest-sessions',{method:'DELETE',headers:{'X-InkOra':'1'}});await sync();if(dialog.open)dialog.close();render();toast('Saved guest details cleared');return true}
 if(key==='trackCancel'){await v1Send('/v1/track/'+encodeURIComponent(i)+'/cancel','POST',{});trackView(i);toast('Cancelled');return true}
 if(key==='empReport'){await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/employees/'+encodeURIComponent(i)+'/permissions','POST',{reportsView:j==='1'});await sync();merchant();toast('Updated');return true}
 if(key==='empRevoke'){await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/employees/'+encodeURIComponent(i)+'/revoke','POST',{reason:'Revoked in dashboard'});await sync();merchant();toast('Employee revoked');return true}
 if(key==='markOffCash'||key==='markOffUpi'){await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/offline-sales/'+encodeURIComponent(i)+'/mark-paid','POST',{paymentMethod:key==='markOffCash'?'Cash':'UPI'});await sync();merchant();toast('Marked paid');return true}
 if(key==='testPage'){
  const d=data.agent.devices.find(d=>d.device===i),q=d?.local?.[Number(j)]
  if(!q?.ready)throw Error('Refresh Device setup and select an idle printer.')
  const slots=data.shop.printers.map((p,n)=>p.active?'<option value="'+n+'">'+esc(p.name)+'</option>':'').join('')
  if(!slots)throw Error('Enable a printer in Printers & pricing first.')
  const allow=data.sortingSettings?.smartMarkEnabled
  modal('Print one A4 test page',form('runTestPage',
   '<input type="hidden" name="request" value="'+crypto.randomUUID()+'"><input type="hidden" name="device" value="'+esc(i)+'"><input type="hidden" name="queue" value="'+esc(q.name)+'"><input type="hidden" name="identity" value="'+esc(q.identity)+'">'+
   '<label>Shop printer for this test<select name="idx">'+slots+'</select></label>'+row('Windows queue',esc(q.name))+
   '<p>One black and white sheet. This test uses a sample page and does not create a sale.</p>'+
   (allow?'<label class="check"><input type="checkbox" name="markConsent">Add SmartMark in the bottom right. Leave unchecked for a clean page.</label>':'<small>SmartMark is off in sorting settings.</small>')+
   '<label class="check"><input type="checkbox" name="consent" required>I authorize this printer to use paper and ink now.</label>','Print 1 test page'))
  return true
 }
 if(key==='testReview'){
  const t=data.agent.tests.find(t=>t.id===i)
  modal('Check the printed page',form('reviewTestPage',
    '<input type="hidden" name="testId" value="'+esc(i)+'"><p>'+esc(t.queue)+' &middot; '+(t.mark?'Look for S-'+esc(i)+' at the bottom right.':'Check the clean page.')+'</p>'+
    '<label>Result<select name="result" required><option value="">Select the result</option>'+(t.started?'<option value="printed">Printed correctly</option>':'')+'<option value="no_output">No paper printed</option><option value="problem">Page or mark incorrect</option></select></label>'+
    '<label class="check"><input type="checkbox" required name="checked">I checked the printer and the Windows queue is clear.</label>','Save result'))
  return true
 }
 if(key==='saReload'){await saRefresh(true);return true}
 if(key==='saDays'){saFilters.days=Number(i);await saRefresh(true);return true}
 if(key==='saSimErr'){saFilters.simErr=!saFilters.simErr;await saRefresh(true);return true}
 if(key==='saApplyFilter'){saFilters.q=$('#saQ')?.value||'';saFilters.status=$('#saStatus')?.value||'';await saRefresh(true);return true}
 if(key==='saApplyKycFilter'){saFilters.kycRole=$('#saKycRole')?.value||'all';saFilters.kycStatus=$('#saKycStatus')?.value||'all';await saRefresh(true);return true}
 if(key==='saKycApprove'){
  await saveKycDecision(i,'approve')
  return true
 }
 if(key==='saKycModal'){
  if(!['reject','resubmit'].includes(j))throw Error('Choose a valid KYC decision.')
  const title=j==='reject'?'Reject KYC':'Request KYC changes'
  modal(title,form('saKycReviewForm',
   '<input type="hidden" name="id" value="'+esc(i)+'"><input type="hidden" name="action" value="'+esc(j)+'">'+
   field('Reason shown to the applicant','userReason','','required minlength="4"')+
   field('Private note for reviewers (optional)','internalNote','',''),title
  ))
  return true
 }
 if(key==='saPickShop'){saSelectedShop=i;await saRefresh(true);return true}
 if(key==='saPickPlan'){saSelectedPlan=i;adminRender();return true}
 if(key==='saNewPlan'){
  modal('Create plan draft',form('saCreatePlan',field('Slug','slug','','required pattern="[a-z0-9-]{2,32}"')+field('English name','nameEn','','required')+field('Monthly (paise)','pMonthly','19900','type="number" min="0"')+field('Max printers','maxPrinters','2','type="number" min="0"')+field('Max agents','maxAgents','1','type="number" min="0"')+field('Reason','reason','New catalog tier','required'),'Create draft'))
  return true
 }
 if(key==='saPreviewPlan'){
  const prev=await v1Send('/v1/admin/plans/'+encodeURIComponent(i)+'/preview','POST',{})
  $('#saPlanPreview').innerHTML='<div class="saCode">'+esc(JSON.stringify(prev,null,2))+'</div>'
  return true
 }
 if(key==='saPublishPlan'){
  modal('Publish plan version',form('saPubPlan','<input type="hidden" name="id" value="'+esc(i)+'">'+field('Publish reason','reason','','required minlength="3"'),'Publish live'))
  return true
 }
 if(key==='saRollback'){
  modal('Publish rollback version',form('saPubPlan','<input type="hidden" name="id" value="'+esc(i)+'"><input type="hidden" name="fromVersionId" value="'+esc(j)+'">'+field('Rollback reason','reason','','required minlength="3"'),'Publish rollback'))
  return true
 }
 if(key==='saDupPlan'){await v1Send('/v1/admin/plans/'+encodeURIComponent(i)+'/duplicate','POST',{reason:'Admin duplicate'});toast('Plan duplicated');await saRefresh(true);return true}
 if(key==='saArchPlan'){await v1Send('/v1/admin/plans/'+encodeURIComponent(i)+'/'+j,'POST',{reason:'Admin status change'});toast('Updated');await saRefresh(true);return true}
 if(key==='saRetryOrder'){
  modal('Retry print group',form('saRetryForm','<input type="hidden" name="id" value="'+esc(i)+'">'+field('Group index','groupIndex','0','type="number" min="0" required')+'<label class="check"><input type="checkbox" name="ownerConfirmed">Owner confirmed physical output is unprinted</label>'+field('Audit reason','reason','','required minlength="3"'),'Retry group'))
  return true
 }
 if(key==='saRefundOrder'){
  modal('Record order refund',form('saRefundForm','<input type="hidden" name="id" value="'+esc(i)+'">'+select('kind',['fault_full','eligible_auto','owner_discretionary'],'fault_full')+field('Refund reason','reason','','required minlength="3"'),'Record refund'))
  return true
 }
 if(key==='saCmd'){
  modal('Queue allowlisted device command',form('saCmdForm','<input type="hidden" name="id" value="'+esc(i)+'">'+select('command',['restart_agent','check_update','refresh_printers'],'check_update')+field('Audit reason','reason','','required minlength="3"'),'Queue command'))
  return true
 }
 if(key==='saToggleDrawer'){saDrawerOpen=!saDrawerOpen;adminRender();return true}
 if(key==='saApproveQuick'){
  saApproveBusy=i;adminRender()
  try{
   const res=await v1Send('/v1/admin/partners/'+encodeURIComponent(i)+'/approve','POST',{status:'Approved'})
   toast('Approved · Code '+esc(res.code||''))
   await saRefresh(true)
  }finally{saApproveBusy='';adminRender()}
  return true
 }
 if(key==='saPartner'){
  modal('Partner decision',form('saPartnerForm','<input type="hidden" name="id" value="'+esc(i)+'"><input type="hidden" name="status" value="'+esc(j)+'">'+field('Audit reason','reason','','required minlength="3"'),'Confirm '+esc(j)))
  return true
 }
 if(key==='saPayoutDecision'){
  modal('Partner payout '+esc(j),form('saPayoutDecisionForm','<input type="hidden" name="id" value="'+esc(i)+'"><input type="hidden" name="status" value="'+esc(j)+'">'+field('Audit reason','reason','','required minlength="3"'),'Confirm '+esc(j)))
  return true
 }
 if(key==='saTicketEdit'){
  modal('Update support ticket',form('saTicketForm','<input type="hidden" name="id" value="'+esc(i)+'">'+select('status',['Open','Answered','Resolved','Escalated'],'Answered')+select('priority',['Low','Normal','High','Urgent'],'Normal')+field('Category','category','General')+field('Reply to shop/customer','reply','','')+field('Internal note','note','',''),'Save ticket'))
  return true
 }
 if(key==='saRevokeStaff'){
  modal('Revoke staff access',form('saRevokeForm','<input type="hidden" name="id" value="'+esc(i)+'">'+field('Audit reason','reason','','required minlength="3"'),'Revoke access'))
  return true
 }
 if(key==='saRevokeSessions'){
  await v1Send('/v1/admin/team/'+encodeURIComponent(i)+'/revoke-sessions','POST',{reason:'Admin session reset'})
  await saRefresh(true);toast('Active sessions revoked')
  return true
 }
 return false
}

async function handleAdminSubmit(key,b,f){
 if(key==='trackIssue'){await v1Send('/v1/track/'+encodeURIComponent(b.token)+'/issue','POST',{kind:b.kind,description:b.description});trackView(b.token);toast('Issue submitted');return true}
 if(key==='staffLogin'){await api('staffLogin',b);dialog.close();await sync();render();toast('Signed in');return true}
 if(key==='acceptInvite'){await api('acceptInvite',b);dialog.close();await sync();go('/merchant');toast('Joined shop team');return true}
 if(key==='inviteEmp'){const res=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/employees/invite','POST',{name:b.name,email:b.email,reportsView:!!b.reportsView});await sync();merchant();modal('Employee invite token','<p>Share this single-use invite token with <b>'+esc(res.email)+'</b> to sign in under Owner → Employee login:</p><div class="code"><strong>'+esc(res.inviteToken)+'</strong></div>');return true}
 if(key==='addOfflineEvent'){await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/offline-events','POST',{eventId:'manual-'+Date.now(),pages:+b.pages,copies:+b.copies,color:b.mode==='Colour'?true:b.mode==='B&W'?false:null});await sync();merchant();toast('Offline print recorded');return true}
 if(key==='reqWithdraw'){const w=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/withdrawals/request','POST',{amountPaise:Math.round(Number(b.rupees)*100),reason:b.reason});await sync();merchant();toast(w.status+': '+w.note);return true}
 if(key==='runTestPage'||key==='reviewTestPage'){
  const base='/v1/shops/'+encodeURIComponent(data.shop.id)
  const res=key==='runTestPage'
   ?await v1Send(base+'/printers/'+encodeURIComponent(b.idx)+'/test-page','POST',{authorization:'TEST_PRINT',consent:!!b.consent,request:b.request,markConsent:!!b.markConsent,device:b.device,queue:b.queue,identity:b.identity})
   :await v1Send(base+'/printer-tests/'+encodeURIComponent(b.testId)+'/resolve','POST',{checked:!!b.checked,result:b.result})
  dialog.close();await sync();merchant();toast('Test '+res.id+' · '+res.status);return true
 }
 if(key==='saShopBan'){await v1Send('/v1/admin/shops/'+encodeURIComponent(b.id)+'/'+b.op,'POST',{reason:b.reason});await sync();await saRefresh(true);toast('Shop updated');return true}
 if(key==='saShopSub'){await v1Send('/v1/admin/shops/'+encodeURIComponent(b.id)+'/subscription-changes','POST',{action:b.action,planId:b.planId,days:+b.days,reason:b.reason,requiresProviderPayment:b.action==='schedule_change'});await sync();await saRefresh(true);toast('Subscription updated');return true}
 if(key==='saCreatePlan'){await v1Send('/v1/admin/plans','POST',{slug:b.slug,name:{en:b.nameEn},prices:[{cycle:'monthly',amountPaise:+b.pMonthly,visible:true}],entitlements:{maxPrinters:+b.maxPrinters,maxAgents:+b.maxAgents,maxEmployees:1,unlimitedPages:true,unlimitedOrders:true,features:['online_queue','walkin_tracking']},reason:b.reason});dialog.close();saSelectedPlan=b.slug;await saRefresh(true);toast('Draft created');return true}
 if(key==='saSaveDraft'){
  const prices=[]
  if(b.pMonthly!=='')prices.push({cycle:'monthly',amountPaise:+b.pMonthly,visible:true})
  if(b.pYearly!=='')prices.push({cycle:'yearly',amountPaise:+b.pYearly,visible:true})
  if(b.pLifetime!=='')prices.push({cycle:'lifetime',amountPaise:+b.pLifetime,visible:true})
  if(b.pDay!=='')prices.push({cycle:'day_pass',amountPaise:+b.pDay,visible:true})
  const features=[...f.querySelectorAll('input[type=checkbox][name^="feat_"]:checked')].map(el=>el.name.slice(5))
  await v1Send('/v1/admin/plans/'+encodeURIComponent(b.planId)+'/draft','PATCH',{
   badge:b.badge,name:{en:b.nameEn,hi:b.nameHi,gu:b.nameGu},description:{en:b.descEn},prices,
   entitlements:{maxAgents:+b.maxAgents,maxPrinters:+b.maxPrinters,maxEmployees:+b.maxEmployees,unlimitedAgents:!!b.unlimitedAgents,unlimitedPrinters:!!b.unlimitedPrinters,unlimitedEmployees:!!b.unlimitedEmployees,unlimitedPages:true,unlimitedOrders:true,features},
   reason:b.reason
  })
  await saRefresh(true);toast('Draft saved');return true
 }
 if(key==='saPubPlan'){await v1Send('/v1/admin/plans/'+encodeURIComponent(b.id)+'/publish','POST',{reason:b.reason,fromVersionId:b.fromVersionId||undefined});dialog.close();await sync();await saRefresh(true);toast('Published');return true}
 if(key==='saRetryForm'){await v1Send('/v1/admin/orders/'+encodeURIComponent(b.id)+'/retry','POST',{groupIndex:+b.groupIndex,ownerConfirmed:!!b.ownerConfirmed,reason:b.reason});dialog.close();await saRefresh(true);toast('Retry queued');return true}
 if(key==='saRefundForm'){await v1Send('/v1/admin/orders/'+encodeURIComponent(b.id)+'/refund','POST',{kind:b.kind,reason:b.reason});dialog.close();await saRefresh(true);toast('Refund recorded');return true}
 if(key==='saCmdForm'){await v1Send('/v1/admin/devices/'+encodeURIComponent(b.id)+'/commands','POST',{command:b.command,reason:b.reason});dialog.close();await saRefresh(true);toast('Command queued');return true}
 if(key==='saPartnerForm'){await v1Send('/v1/admin/partners/'+encodeURIComponent(b.id)+'/approve','POST',{status:b.status,reason:b.reason});dialog.close();await sync();await saRefresh(true);toast('Updated');return true}
 if(key==='saAssignTaskForm'){await v1Send('/v1/admin/partner-tasks','POST',{partnerId:b.partnerId,shopId:b.shopId,priority:b.priority,title:b.title,description:b.description});await sync();await saRefresh(true);toast('Service task assigned');return true}
 if(key==='saKycReviewForm'){await saveKycDecision(b.id,b.action,b.userReason,b.internalNote);return true}
 if(key==='saRefFix'){await v1Send('/v1/admin/partners/'+encodeURIComponent(b.shopId)+'/referral','POST',{partnerId:b.partnerId||null,reason:b.reason});await sync();await saRefresh(true);toast('Referral updated');return true}
 if(key==='saTicketForm'){await v1Send('/v1/admin/support/'+encodeURIComponent(b.id),'PATCH',{status:b.status,priority:b.priority,category:b.category,reply:b.reply,note:b.note,reason:'Support update'});dialog.close();await saRefresh(true);toast('Ticket saved');return true}
 if(key==='saInviteStaff'){await v1Send('/v1/admin/team','POST',{name:b.name,email:b.email,role:b.role,passcode:b.passcode,reason:b.reason});await saRefresh(true);toast('Staff invited');return true}
 if(key==='saRevokeForm'){await v1Send('/v1/admin/team/'+encodeURIComponent(b.id)+'/revoke','POST',{reason:b.reason});dialog.close();await saRefresh(true);toast('Revoked');return true}
 if(key==='saSaveSettings'){await v1Send('/v1/admin/settings','POST',{data:{trialDays:+b.trialDays,graceDays:+b.graceDays,partnerHoldDays:+b.partnerHoldDays,supportContact:b.supportContact},reason:b.reason});await saRefresh(true);toast('Settings published');return true}
 if(key==='saReconcileForm'){const res=await v1Send('/v1/admin/finance/reconcile','POST',{reason:b.reason});await saRefresh(true);toast('Reconciliation: '+res.status);return true}
 return false
}
for(const row of ['Download Agent|એજન્ટ ડાઉનલોડ કરો|एजेंट डाउनलोड करें','Team|ટીમ|टीम','Staff team sign in|સ્ટાફ સાઇન ઇન|स्टाफ साइन इन','Forget saved details|સાચવેલી વિગતો ભૂંસો|सहेजे गए विवरण हटाएँ','Copy tracking link|ટ્રેકિંગ લિંક કૉપિ કરો|ट्रैकिंग लिंक कॉपी करें']){
 const [k,...v]=row.split('|');dictionary.set(k,v)
}
