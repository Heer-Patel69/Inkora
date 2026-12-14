let choice='Trial',extras=0,period=7,planCycle='monthly'
function catalogCards(){
 const current=data.shop
 const dbPlans=data.catalog?.plans
 if(!dbPlans||!dbPlans.length){
  return [
   ['Trial',0,'30-day trial','Test the full workflow before paying.','2 active printers','Starts when your first device connects.','Start free trial',null],
   ['Basic',99,'Basic','Run a single-printer shop at a fixed monthly price.','1 active printer','One printer handles both types of orders in turn. Choose Plus to run two at once.','Choose Basic',null],
   ['Plus',399,'Plus','Handle multiple jobs in parallel.','2 active printers','Keep one printer for colour and another for B&W. Three active printers cost ₹548 per month.','Choose Plus',null]
  ]
 }
 const trial=['Trial',0,tr('30-day trial'),tr('Test the full workflow before paying.'),'2 '+tr('active printers'),tr('Starts when your first device connects.'),'Start free trial',null]
 const mapped=dbPlans.map(p=>{
  const lName=p.name?.[lang]||p.name?.en||p.id
  const lDesc=p.description?.[lang]||p.description?.en||''
  const lNotes=(p.highlights?.[lang]?.length?p.highlights[lang]:p.highlights?.en)||[]
  const pr=p.prices.find(x=>x.cycle===planCycle)||p.prices[0]
  const priceRupees=pr?Math.round(pr.amountPaise/100):0
  const slotsText=p.entitlements?.unlimitedPrinters?'Unlimited printers & agents':`${p.entitlements?.maxPrinters||1} active printer${(p.entitlements?.maxPrinters||1)>1?'s':''} · ${p.entitlements?.maxAgents||1} agent${(p.entitlements?.maxAgents||1)>1?'s':''}`
  return [p.id,priceRupees,lName,lDesc,slotsText,lNotes.join(' · '),'Choose '+lName,pr]
 })
 return [trial,...mapped]
}
function plans(dashboard=false){
 const current=data.shop
 const cards=catalogCards()
 const cycleBar=data.catalog?.plans?.length?`<div class="saCycles">${[['monthly','Monthly'],['yearly','Annual'],['lifetime','Lifetime']].map(([c,lbl])=>btn('planCycle:'+c,lbl,planCycle===c?'dark':'outline')).join('')}</div>`:''
 return `<section class="plans">
 <div class="row"><h2>Choose your plan</h2><span class="muted">Per shop · ${esc(planCycle)}</span></div>${cycleBar}
 <div class="grid">${cards.map(([id,price,title,desc,slots,note,cta,pr],i)=>`<article class="tier ${i===2?'plus':''}"><div class="row"><h3>${esc(title)}</h3>${current?.until>Date.now()&&(id===current.plan||id.toLowerCase()===String(current.plan||'').toLowerCase())?status('Current plan'):icon('Printer',22)}</div><p>${esc(desc)}</p>
 <div class="price">₹${price}<small>${id==='Trial'?'/ 30 days':pr?.cycle==='day_pass'?'/ 24 hours':pr?.cycle==='yearly'?'/ year':pr?.cycle==='lifetime'?' lifetime':'/ month'}</small></div>
 <strong>${icon('Check',17)} ${esc(slots)}</strong><small class="planNote">${esc(note)}</small>${inclusions(Math.min(i,2))}
 ${btn('plan:'+id,current&&i===0?(current.until?'Trial used':'Connect device'):cta,i===2?'dark':'outline',current?.until&&i===0?'disabled':'')}</article>`).join('')}</div>
 <section class="calc"><div><h3>Monthly cost calculator</h3><p>How many printers run at the same time?</p></div>
 <div class="stepper">${btn('slots:-1',icon('Minus'),'','aria-label="Remove printer"')}<strong id="slots">${extras+2}</strong>${btn('slots:1',icon('Plus'),'','aria-label="Add printer"')}</div>
 <div id="cost" aria-live="polite">${cost()}</div></section>
 <h2>Included in every plan</h2>
 <div class="features">${[
 ['QrCode','Your own shop link and QR','Let customers open your shop directly and see your prices.'],
 ['Printer','A shared print queue','Keep walk-ins and online jobs organised without interrupting a running print.'],
 ['ChartColumn','Walk-in analytics','See page counts and estimated revenue. Walk-ins carry zero platform commission.'],
 ['Wallet','Payment records','Review online sales and refunds separately from your subscription.'],
 ['Lock','Private files','Files are deleted after successful printing. Only order records remain.'],
 ['Ticket','Pickup and support','Check pickup codes and answer order issues from your dashboard.']
 ].map(([i,h,p])=>`<div><b>${icon(i,22)}</b><div><h3>${h}</h3><p>${p}</p></div></div>`).join('')}</div>
 <p class="note">Online orders during trial incur only actual gateway charges. Paid transaction fees are pending confirmation. This demo does not collect money.</p>
 ${dashboard?'':`<h2>Frequently asked questions</h2>${[
 ['When does my trial begin?','Your 30 days start on the first device connection. Registration alone does not start the trial.'],
 ['Can I replace a printer?','Yes. Finish pending jobs first, then change the printer in Printers. Your plan limits simultaneous active printers.'],
 ['What happens if I renew early?','Remaining days carry over. The demo adds 30 days to your current expiry.'],
 ['What if my shop is busy?','Pause new orders for 15, 30 or 60 minutes, or until you resume. Paid work stays in the queue.']
 ].map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')}`}</section>`
}
function cost(){
 const n=extras+2
 return '<strong>'+(n===1?'Basic · ₹99':'Plus · ₹'+(399+149*extras))+'</strong><small>'+tr('/ month')+'</small>'
}
function pitch(){
 main.innerHTML=`<section class="intro row"><div><h1>Bring your print shop online.</h1><p>Accept files, manage your queue and track walk-ins in one place.</p><div class="actions">${btn('register','Register shop '+icon('ArrowRight'),'dark')}${btn('owner','Owner sign in')}${btn('demo','Explore demo shop','plain')}</div></div>
 <div class="sample"><strong>Order workflow</strong>${['Files uploaded','Payment confirmed','Printing','Ready for pickup'].map((x,i)=>'<div><b>0'+(i+1)+'</b>'+x+'</div>').join('')}</div></section>`+plans()
}
async function choosePlan(id){
 choice=id
 if(!data.shop)return login(true,()=>choosePlan(id),true)
 if(!data.shop.until){
 tab='Overview';go('/merchant')
 return modal('Connect your first printer','<p>Start your 30-day trial with a simulated Windows connection.</p>'+btn('connect','Connect demo device','dark'))
 }
 if(id==='Trial')return
 const dbPlan=data.catalog?.plans?.find(p=>p.id===id||p.legacyKey===id)
 if(dbPlan){
  const cyc=dbPlan.prices.find(x=>x.cycle===planCycle)?.cycle||dbPlan.prices[0].cycle
  const count=dbPlan.id==='magenta'?Math.max(0,extras):0
  const q=await v1Send('/v1/billing/quotes','POST',{shopId:data.shop.id,planId:dbPlan.id,cycle:cyc,extraPrinters:count})
  const slots=dbPlan.entitlements.unlimitedPrinters?'Unlimited':(dbPlan.entitlements.maxPrinters+count)
  return modal('Review plan',form('renew','<input type="hidden" name="quoteId" value="'+esc(q.id)+'"><input type="hidden" name="plan" value="'+esc(dbPlan.id)+'"><input type="hidden" name="extra" value="'+count+'">'+row('Plan',esc(dbPlan.name.en)+' ('+esc(cyc)+')')+row('Active printers',slots)+row('Total',money(q.amountPaise))+'<small>Server quote '+esc(q.id)+' · Demo renewal only. No money will be charged.</small>','Simulate renewal'))
 }
 const count=id==='Plus'?Math.max(0,extras):0
 modal('Review plan',form('renew','<input type="hidden" name="plan" value="'+id+'"><input type="hidden" name="extra" value="'+count+'">'+row('Plan',id)+row('Active printers',id==='Basic'?1:count+2)+row('Total',money(id==='Basic'?9900:39900+14900*count))+'<small>Demo renewal adds 30 days. No money will be charged.</small>','Simulate renewal'))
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

