let cycle='Monthly',choice='Trial',extras=2,period=7
function catalogEditor(){
 const c=data.catalog
 return box('Subscription prices · INR',form('publishCatalog','<input type="hidden" name="version" value="'+c.version+'">'+c.plans.map(p=>'<h3>'+p.name+'</h3>'+['Monthly','Yearly','Lifetime'].map(k=>'<label>'+k+'<input type="number" required min="1" name="'+p.name+k+'" value="'+p[k]/100+'"></label>').join('')).join('')+'<label>Reason<input name="reason" required minlength="4"></label>','Publish prices'))
}
const CMYK_CSS={cyan:'cmykCyan',magenta:'cmykMagenta',yellow:'cmykYellow',key:'cmykKey'}
function plans(dashboard=false){
 const pub=data.publishedCatalog
 const cList=pub?.plans?.length?pub.plans.filter(p=>p.id!=='daypass'):null
 const dp=pub?.plans?.find(p=>p.id==='daypass')
 const cycleKey=cycle.toLowerCase()
 const rules=data.publishedPlans?.billingRules||{merchantOnlineFeeBps:400,merchantOfflineFeeBps:0,customerFeePaise:0}
 const feeBadge='0% offline · 4% online fee (pending approval)'

  const renderEntitlementCheck=(ok,label)=>`<div class="featRow ${ok?'ok':'no'}">${icon(ok?'Check':'X',16)}<span class="featLabel">${esc(tr(label))}</span></div>`

 const waAvailable=!!(pub?.integrationsAvailable?.whatsapp??data.integrations?.whatsapp)
 const waAvailTag=waAvailable?'<span class="waAvailTag live">Meta Cloud Live</span>':'<span class="waAvailTag future">Future phase / Sandbox — pending Meta setup</span>'

 const cards=cList
  ? cList.map((p,i)=>{
   const pr=p.prices.find(x=>x.cycle===cycleKey)
   const monthlyPr=p.prices.find(x=>x.cycle==='monthly')
   const yearlyPr=p.prices.find(x=>x.cycle==='yearly')
   const name=p.name[lang]||p.name.en
   const desc=cycle==='Lifetime'&&['key','yellow'].includes(p.id)?(p.id==='key'?'For campus rush hours and priority support':'For high-volume shops with multiple counters'):p.description[lang]||p.description.en
   const e=p.entitlements||{}
   const waQuota=cycle==='Lifetime'?0:Number(e.waMonthlyQuota||0)
   const waEstOrders=waQuota?Math.round(waQuota/3).toLocaleString('en-IN'):0
   const capText=e.unlimitedPrinters?'Unlimited PCs · Unlimited printers · Unlimited staff':`${e.maxAgents} PC · ${e.maxPrinters} printer${e.maxPrinters===1?'':'s'} · ${e.maxEmployees||1} employee${(e.maxEmployees||1)===1?'':'s'}`
   const bullets=p.highlights?.[lang]||p.highlights?.en||[]
   const excluded=p.excluded?.[lang]||p.excluded?.en||[]
   const isLife=cycle==='Lifetime'
   const kept=(items,en)=>items.filter((_,index)=>!isLife||!/whatsapp/i.test(en?.[index]||''))
   const yes=kept(bullets,p.highlights?.en)
   const no=kept(excluded,p.excluded?.en)
   if(isLife)no.push('Recurring WhatsApp allowance and messaging services')
   no.push('Additional shop locations')
   const isSupported=!!pr&&!isLife
   const monthlyTotal=monthlyPr?monthlyPr.amountPaise:0
   const yearlySavings=p.yearlySavingsPaise??(monthlyTotal&&yearlyPr?Math.max(0,monthlyTotal*12-yearlyPr.amountPaise):0)
   const savingsNote=cycle==='Yearly'&&pr&&yearlySavings>0
    ? `<div class="saveNote saveGreen"><strong>Save ${money(yearlySavings)}/yr</strong> (${money(Math.round(pr.amountPaise/12))}/mo eff. · billed ${money(pr.amountPaise)}/yr vs 12×${money(monthlyTotal)})</div>`
    : isLife&&pr&&monthlyTotal
     ? `<div class="saveNote">One-time software license (${money(pr.amountPaise)}) · Recurring WhatsApp &amp; final scope pending approval</div>`
     : yearlySavings>0&&cycle==='Monthly'
      ? `<div class="saveNote">Per shop · Yearly option: ${money(yearlyPr.amountPaise)}/yr (<strong class="inlineGreen">Save ${money(yearlySavings)}</strong>)</div>`
      : '<div class="saveNote">Per registered shop location · Cancel any time before first debit</div>'
   const trialChargeDate=date(Date.now()+30*86400000)
   const ctaLabel=data.cloud?'Billing paused':isLife?'Terms & add-ons pending':(!pr?'Cycle unavailable':'Start 30-day free trial')
   const ctaAttr=data.cloud||!isSupported?'disabled':''
   return `<article class="tier ${CMYK_CSS[p.id]||''}">
   <div class="tierHead"><div class="row"><h3>${esc(name)}</h3>${p.badge&&!isLife?status(p.badge,true):''}</div>
   <div class="price" aria-label="${pr?money(pr.amountPaise)+' '+tr(cycle):'Unavailable'}"><span data-plan-amount="${pr?.amountPaise??''}">${pr?money(pr.amountPaise):'Unavailable'}</span><small>${pr?' / '+tr(cycle):''}</small></div>
   ${savingsNote}
   <div class="tierCap"><strong>${esc(capText)}</strong><p>${esc(desc)}</p></div></div>
   <div class="waPill">
    <div class="row"><strong>WhatsApp allowance:</strong>${waQuota?waAvailTag:'<span class="waAvailTag excluded">Not included</span>'}</div>
    ${waQuota
      ? `<div><b>${waQuota.toLocaleString('en-IN')} outgoing messages / month</b> (resets monthly)</div><small>Sent by shop account (~${waEstOrders} est. orders at 3 alerts/order — illustrative capacity, not guaranteed order volume).</small>`
      : isLife?'<div>No recurring message allowance with a one-time licence.</div>':'<div><b>0 outgoing messages / month</b></div><small>Upgrade to Yellow or Key for WhatsApp alerts once Meta integration is active.</small>'}
   </div>
   <div class="tierCtaWrap">${btn('plan:'+p.name.en,ctaLabel,'outline tierCta',ctaAttr)}<small class="tierSubNote">${data.cloud?'Plan preview only':`Next debit ${trialChargeDate}: ${pr?money(pr.amountPaise):'—'} · Verified KYC required before commercial activation`}</small></div>
   <div class="included"><h4>${tr('Included')}</h4>${yes.map(k=>renderEntitlementCheck(true,k)).join('')}<h4>${tr('Not included')}</h4>${no.map(k=>renderEntitlementCheck(false,k)).join('')}</div>
   </article>`
  }).join('')
  : data.catalog.plans.map((p,i)=>{
   const priceVal=p[cycle]
   const monthlyVal=p.Monthly||0
   const yearlySavings=p.yearlySavingsPaise??(monthlyVal&&p.Yearly?Math.max(0,monthlyVal*12-p.Yearly):0)
   const isLife=cycle==='Lifetime'
   const ctaAttr=!priceVal||isLife?'disabled':''
   const waQuota=p.waMonthlyQuota??(p.name==='Key'?6000:p.name==='Yellow'?1500:0)
   return `<article class="tier ${CMYK_CSS[p.name.toLowerCase()]||''}"><div class="tierHead"><h3>${esc(p.name)}</h3>
   <div class="price">${priceVal?money(priceVal):'Unavailable'}<small>${priceVal?' / '+tr(cycle):''}</small></div>
   ${cycle==='Yearly'&&yearlySavings>0?`<div class="saveNote saveGreen"><strong>Save ${money(yearlySavings)}/yr</strong></div>`:'<div class="saveNote">Per shop location</div>'}
   <div class="tierCap"><strong>${p.agents===null?'Unlimited PCs, printers and employees':p.agents+' PC · '+p.printers+' printer'+(p.printers===1?'':'s')}</strong></div></div>
   <div class="waPill"><strong>WhatsApp:</strong> ${waQuota?waQuota.toLocaleString('en-IN')+' outgoing msgs/mo (monthly reset)': '0 msgs (Excluded)'} ${waQuota?waAvailTag:''}</div>
   <div class="tierCtaWrap">${btn('plan:'+p.name,isLife?'Terms pending':'Start 30-day free trial','outline tierCta',ctaAttr)}</div>
   <div class="included">${renderEntitlementCheck(true,'Online ordering & pickup PINs')}${renderEntitlementCheck(waQuota>0,'WhatsApp alerts')}</div></article>`
  }).join('')

 const dpPrice=dp?.prices?.[0]?.amountPaise||data.catalog.pass
 const matrixGroups=buildComparisonMatrix(cList)
 return `<section class="plans">
 <div class="row"><h2>Choose your plan</h2><div class="toggle">${['Monthly','Yearly','Lifetime'].map(c=>btn('cycle:'+c,tr(c),cycle===c?'activeView':'','aria-pressed="'+(cycle===c)+'"')).join('')}</div></div>
 <p class="pfTerms" aria-live="polite">${cycle==='Lifetime'?'One-time software licence · Proposed terms · Recurring WhatsApp services excluded':cycle==='Yearly'?'Pay for 10 months and get 12 · Billed yearly · Message limits reset monthly':'Monthly billing · Compare capacity and features for one shop'}</p>
 <p>30-day trial planned for Monthly and Yearly with mandate consent · One location per subscription · Online merchant fee 4% (pending approval) · Walk-ins 0% · ${data.cloud?'Plan preview only. Eligible shops can print automatically. Billing and WhatsApp are pending.':'Catalog v'+(pub?.plans?.[0]?.versionNumber||data.catalog.version)}</p>
 <div class="panel row daPassTopBanner"><div><strong>${esc(dp?.name?.[lang]||dp?.name?.en||'D.A. Pass (Day Pass)')} · ${money(dpPrice)}</strong><br><small>${esc(dp?.description?.[lang]||dp?.description?.en||'24-hour single-location D.A. Pass · Unlimited walk-in & web queue for 24h · 0 WhatsApp alerts · ₹0 partner commission.')}</small></div>${dashboard?btn('plan:DayPass','Get D.A. Pass ('+money(dpPrice)+')','outline'):link('/register',data.cloud?'Register shop':'Start 30-day free trial','outline')}</div>
 <div class="grid cmyk4">${cards}</div>
 <p>Extra printer ${money(data.catalog.extraPrinter)}/month · Extra PC ${money(data.catalog.extraAgent)}/month (Cyan &amp; Magenta only; Yellow &amp; Key include unlimited devices at one location).</p>
 <section class="calc"><div><h3>Monthly cost calculator</h3><p>How many active printers run at the same time?</p></div>
 <div class="stepper">${btn('slots:-1',icon('Minus'),'','aria-label="Remove printer"')}<strong id="slots">${extras}</strong>${btn('slots:1',icon('Plus'),'','aria-label="Add printer"')}</div>
 <div id="cost" aria-live="polite">${cost()}</div></section>
 ${matrixGroups}
 <h2>${data.cloud?'Planned features and protections':'Plan features and protections'}</h2>
 <div class="features">${[
 ['QrCode','Your own shop link and QR','Stable shop URL /s/{slug} and branded A4 posters in EN/HI/GU.'],
 ['Printer','Unified print queue','Walk-in counter jobs and paid Web/QR/WhatsApp jobs in one synchronized queue.'],
 ['ChartColumn','Zero offline commission','Walk-in prints carry 0% platform commission; track Cash & UPI separately.'],
 ['Wallet','Merchant settlement & 4% online fee','4% merchant fee on online print subtotal (pending release approval); gateway fees reconciled clearly.'],
 ['Lock','Private files & short retention','Print documents stay AES-GCM encrypted and delete automatically upon verified print.'],
 ['Ticket','Pickup PINs & support','4-digit pickup codes, order issues tracking, and itemized GST-ready receipts.']
 ].map(([i,h,p])=>`<div><b>${icon(i,22)}</b><div><h3>${h}</h3><p>${p}</p></div></div>`).join('')}</div>
 <p class="note">Software subscription fee applies after selected 30-day trial + mandate consent. Customer pilot fee is ₹0. Online merchant fee 4% is pending final release approval; walk-ins carry ₹0 PrintFlix fee.</p>
 ${dashboard?'':`<section class="faqs"><h2>Frequently asked questions</h2><div class="faqList">${[
 ['When does my 30-day free trial start?','Your 30-day trial starts after you pick a specific CMYK plan and billing cycle (Monthly or Yearly) and authorize your AutoPay mandate — registration alone never starts billing or trial.'],
 ['How are WhatsApp messages counted on Yellow & Key?','On monthly and yearly plans, Yellow includes 1,500 and Key includes 6,000 accepted outgoing messages per calendar month (resets monthly even on annual billing). Cyan and Magenta do not include WhatsApp ordering.'],
 ['What happens to my printers or history if trial/plan expires?','Active paid jobs drain safely, order history and exports remain available for 3 days in grace + read-only history, and ordinary Windows printing outside PrintFlix never stops.'],
 ['Is the Lifetime license enabled now?','Lifetime one-time software pricing is published as a proposed schedule (20x monthly, excluding recurring WhatsApp quotas) and remains disabled pending final terms approval.']
 ].map(([q,a])=>'<details><summary>'+tr(q)+'</summary><p>'+tr(a)+'</p></details>').join('')}</div></section>`}</section>`
}
function buildComparisonMatrix(cList){
 if(!cList||!cList.length)return ''
 const has=flag=>p=>(p.entitlements.features||[]).includes(flag)
 const quota=p=>cycle==='Lifetime'?0:Number(p.entitlements.waMonthlyQuota||0)
 const groups=[
  ['Licence',[cycle+' price per location',p=>{const q=p.prices.find(x=>x.cycle===cycle.toLowerCase());return q?money(q.amountPaise):'Unavailable'},'30-day trial with mandate',()=>cycle!=='Lifetime']],
  ['Printing',['PCs and printers',(p)=>p.entitlements.unlimitedPrinters?'Unlimited':`${p.entitlements.maxAgents} PC / ${p.entitlements.maxPrinters} printer${p.entitlements.maxPrinters===1?'':'s'}`,'Unlimited print pages & orders',()=>true,'Web & QR ordering queue',()=>true]],
  ['Management',['Staff accounts',(p)=>p.entitlements.unlimitedEmployees?'Unlimited':`${p.entitlements.maxEmployees||1}`,'Smart multi-printer routing',(p)=>(p.entitlements.features||[]).includes('smart_multi_printer')]],
  ['Tools',['Remote management',has('remote_management'),'Multiple devices',has('multi_device'),'Web push notifications',has('push_notifications'),'Team access controls',has('team_staff'),'Automated printing',has('automation'),'Coupons & pricing tiers',has('coupons_tiers')]],
  ['Analytics',['Offline analytics & payment ledger',has('walkin_tracking'),'Reports',p=>has('analytics_reports')(p)?(p.id==='cyan'?'Basic':'Advanced'):false,'WhatsApp analytics',p=>quota(p)>0&&has('whatsapp_analytics')(p)]],
  ['WhatsApp',['Direct WhatsApp chat-to-print',(p)=>quota(p)>0,'Included monthly outgoing messages',(p)=>quota(p)?quota(p).toLocaleString('en-IN')+'/mo':'0 (Excluded)']],
  ['Support',['Standard support',()=>true,'Priority support & exam rush controls',(p)=>(p.entitlements.features||[]).includes('priority_support')]],
  ['Billing',['Online print merchant fee (pending)',()=>'4%','Offline walk-in platform fee',()=>'0%']]
 ]
 return `<details open class="panel"><summary><strong>Full 4-Plan Comparison Table</strong> (Printing · Management · Analytics · WhatsApp · Support · Billing)</summary><div class="saTableWrap" tabindex="0" role="region" aria-label="Compare all plans, scroll horizontally"><table class="saTable"><thead><tr><th>Category / Capability</th>${cList.map(p=>'<th>'+esc(p.name[lang]||p.name.en)+'</th>').join('')}</tr></thead><tbody>
 ${groups.map(([cat,spec])=>{
  let rows=''
  for(let k=0;k<spec.length;k+=2){
   const label=spec[k],fn=spec[k+1]
   rows+=`<tr><td><strong>${esc(cat)}</strong> · ${esc(label)}</td>${cList.map(p=>{const v=fn(p);return `<td>${v===true?icon('Check',15)+' Included':v===false?icon('X',15)+' Excluded':esc(v)}</td>`}).join('')}</tr>`
  }
  return rows
 }).join('')}
 </tbody></table></div></details>`
}
function cost(){
 const n=extras,c=data.catalog
 const list=(c?.plans||[]).filter(p=>p.Monthly>0)
 if(!list.length)return '<strong>—</strong>'
 let best=null,bestAmt=Infinity
 for(const p of list){
  const addOnPrinters=p.printers===null?0:Math.max(0,n-p.printers)
  const addOnAgents=p.agents===null?0:Math.max(0,1-p.agents)
  const total=p.Monthly+addOnPrinters*(c.extraPrinter||14900)+addOnAgents*(c.extraAgent||9900)
  if(total<bestAmt){bestAmt=total;best=p}
 }
 return '<strong>'+esc(best.name)+' · '+money(bestAmt)+'</strong><small>'+tr('/ month')+'</small>'
}
function pitch(){
 main.innerHTML=`<section class="intro row"><div><h1>Bring your print shop online.</h1><p>Accept files, manage your queue and track walk-ins in one place.</p><div class="actions">${btn('register','Register shop '+icon('ArrowRight'),'dark')}${btn('owner','Owner sign in')}${btn('demo','Explore demo shop','plain')}</div></div>
 <div class="sample"><strong>Order workflow</strong>${['Files uploaded','Payment confirmed','Printing','Ready for pickup'].map((x,i)=>'<div><b>0'+(i+1)+'</b>'+x+'</div>').join('')}</div></section>`+plans()
}
async function choosePlan(id){
 choice=id
 if(!data.shop)return login(true,()=>choosePlan(id),true)
 if(id==='Trial')return
 if(!data.checkoutEnabled)return modal('Plan preview','<p>Subscriptions and AutoPay are paused. You can still pair a PC in Device setup for an owner test.</p>'+btn('close','Close'))
 if(id==='DayPass'){
  const q=await v1Send('/v1/billing/quotes','POST',{planId:'daypass',cycle:'day_pass'})
  return modal('Review Day Pass',form('renew','<input type="hidden" name="quoteId" value="'+esc(q.id)+'"><input type="hidden" name="event" value="'+esc(crypto.randomUUID())+'">'+row('Plan','Day Pass · 24 hours')+row('Total',money(q.amountPaise))+'<small>Local simulation only. No money charged. ₹0 partner commission.</small>','Simulate activation'))
 }
 const pub=data.publishedCatalog?.plans?.find(x=>x.id===id.toLowerCase())
 if(cycle==='Lifetime'||!pub)return
 const selectedCycleKey=cycle.toLowerCase()
 const pr=pub.prices.find(x=>x.cycle===selectedCycleKey)
 if(!pr)return toast('Selected billing cycle is unavailable for this plan.')
 if((!data.shop.until||!data.shop.trialConsumed)&&!data.shop.billing?.length){
  return modal('Start 30-day free trial · '+esc(pub.name.en),form('planTrialForm',
   `<input type="hidden" name="planId" value="${esc(pub.id)}"><input type="hidden" name="cycle" value="${esc(selectedCycleKey)}">`+
   row('Selected plan',esc(pub.name.en)+' · '+esc(cycle))+
   row('During 30-day trial','₹0 subscription fee · Single shop location')+
   row('First scheduled charge ('+date(Date.now()+30*86400000)+')',money(pr.amountPaise))+
   row('WhatsApp monthly quota',pub.entitlements?.waMonthlyQuota?pub.entitlements.waMonthlyQuota+' msgs/mo':'Excluded (0)')+
   '<label class="check"><input type="checkbox" name="mandateConsent" value="true" required><span>I authorize the '+esc(cycle)+' AutoPay mandate ('+money(pr.amountPaise)+' after 30-day free trial) unless cancelled before charge.</span></label>',
   'Confirm & Start 30-Day Free Trial'
  ))
 }
 const count=cycle==='Monthly'&&!pub.entitlements?.unlimitedPrinters&&pub.id==='magenta'?Math.max(0,extras-(pub.entitlements?.maxPrinters||4)):0
 const q=await v1Send('/v1/billing/quotes','POST',{planId:pub.id,cycle:selectedCycleKey,extraPrinters:count})
 return modal('Review plan',form('renew','<input type="hidden" name="quoteId" value="'+esc(q.id)+'"><input type="hidden" name="event" value="'+esc(crypto.randomUUID())+'">'+row('Plan',id+' · '+cycle)+row('Extra printers',count)+row('Total',money(q.amountPaise))+'<small>Local simulation only. No charge.</small>','Simulate renewal'))
}
function dashboardOverview(s,live,sales,list,today,sum){
 const walk=s.offline.filter(today)
 return `<div class="row dashhead"><h2>Today</h2>${btn('pause',s.paused>Date.now()?'Resume orders':'Pause online orders')}</div>
 <div class="metrics">${[['ShoppingBag','Online orders',list.filter(today).length],['Wallet','Online sales',money(sum(sales.filter(today)))],['FileText','Walk-in pages',walk.reduce((n,w)=>n+w.pages,0)],['ChartColumn','Estimated walk-in revenue',money(sum(walk))]].map(([i,l,v])=>'<section>'+icon(i,22)+'<span>'+l+'</span><strong>'+v+'</strong></section>').join('')}</div>
 <div class="dashgrid">${box('Current orders',live.length?orderList(live,true):'<div class="empty">'+icon('Package',36)+'<h3>No pending orders</h3><p>New online orders will appear here.</p>'+btn('tab:1','All orders')+'</div>')}
 <div class="stack">${box('Active printers',s.printers.filter(p=>p.active).map(p=>row(esc(p.name),status(p.job?'Printing':p.walkEnd>Date.now()?'Walk-in':'Idle'))).join('')+btn('tab:2','Printer settings'))}
 ${box('Subscription',row(s.plan,s.until?date(s.until):tr('Not activated'))+btn('tab:5','View plans'))}</div></div>`
}
function analytics(s,sum){
 const walk=s.offline.filter(w=>w.time>Date.now()-period*86400000)
 const pages=walk.reduce((n,w)=>n+w.pages,0),colour=walk.filter(w=>w.color).reduce((n,w)=>n+w.pages,0)
 return box('Walk-in prints','<div class="actions">'+[1,7,30].map(n=>btn('period:'+n,n+' '+tr(n===1?'day':'days'),period===n?'dark':'outline')).join('')+'</div>'+row('Estimated revenue',money(sum(walk)))+row('Platform fees','₹0')+row('B&W',pages-colour)+row('Colour',colour)+'<progress max="'+(pages||1)+'" value="'+colour+'"></progress>'+btn('walk','Simulate walk-in job','dark')+walk.map(w=>row(date(w.time)+' · '+w.pages+' '+tr(w.color?'Colour':'B&W'),money(w.amount))).join(''))
}

function switchPlanCycle(next){
 if(cycle===next||!['Monthly','Yearly','Lifetime'].includes(next))return
 const amounts=()=>$$('.plans [data-plan-amount]')
 const from=amounts().map(el=>Number(el.dataset.planAmount))
 cycle=next
 // Keep the page and its scroll position intact while the visible amounts change.
 const current=$('.plans')
 if(current&&location.pathname==='/plans')current.outerHTML=data.cloud?shopPlans():plans()
 else render()
 $('.plans [aria-pressed=true]')?.focus({preventScroll:true})
 if(typeof requestAnimationFrame!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 amounts().forEach((el,index)=>{
  if(!from[index]||!el.dataset.planAmount)return
  const prev=money(from[index]),now=el.textContent
  if(prev===now)return
  let same=0
  while(same<now.length-1&&prev[same]===now[same])same++
  const tail=document.createElement('span')
  tail.style.display='inline-block'
  tail.textContent=now.slice(same)
  el.replaceChildren(now.slice(0,same),tail)
  tail.animate?.([{opacity:.25,transform:'translateY(-.25em)'},{opacity:1,transform:'none'}],{duration:320,easing:'ease-out'})
 })
 $$('.plans .pfTerms,.plans .price small,.plans .saveNote,.plans .tierCap,.plans .waPill,.plans .included').forEach(el=>{
  el.animate?.([{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:410,easing:'ease-out'})
 })
}
