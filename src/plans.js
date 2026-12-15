let cycle='Monthly',choice='Trial',extras=2,period=7
function catalogEditor(){
 const c=data.catalog
 return box('Subscription prices · INR',form('publishCatalog','<input type="hidden" name="version" value="'+c.version+'">'+c.plans.map(p=>'<h3>'+p.name+'</h3>'+['Monthly','Yearly','Lifetime'].map(k=>'<label>'+k+'<input type="number" required min="1" name="'+p.name+k+'" value="'+p[k]/100+'"></label>').join('')).join('')+'<label>Reason<input name="reason" required minlength="4"></label>','Publish prices'))
}
function yearlySavings(prices){
 const monthly=prices.find(x=>x.cycle==='monthly'),yearly=prices.find(x=>x.cycle==='yearly')
 if(!monthly||!yearly)return ''
 const saving=12*monthly.amountPaise-yearly.amountPaise
 return saving>0?`<p class="yearly-savings" style="color:#15803d;font-weight:700;font-size:1rem">Billed ${money(yearly.amountPaise)} yearly · Save ${money(saving)}</p>`:''
}
function plans(dashboard=false){
 const pub=data.publishedCatalog
 const cList=pub?.plans?.length?pub.plans.filter(p=>p.id!=='daypass'):null
 const dp=pub?.plans?.find(p=>p.id==='daypass')
 const cycleKey=cycle.toLowerCase()
 const cards=cList
  ? cList.map((p,i)=>{
   const pr=p.prices.find(x=>x.cycle===cycleKey)||p.prices[0]
   const name=p.name[lang]||p.name.en
   const desc=p.description[lang]||p.description.en
   const e=p.entitlements
   const capText=e.unlimitedPrinters?'Unlimited PCs, printers and employees':`${e.maxAgents} PC · ${e.maxPrinters} printer${e.maxPrinters===1?'':'s'}`
   const bullets=p.highlights?.[lang]||p.highlights?.en||['Shop link, QR code and A4 posters','Online orders and pickup codes','Profit estimates and CSV exports']
   return `<article class="tier ${p.id==='magenta'||i===1?'plus':''}"><h3>${esc(name)}</h3>
   <div class="price">${pr?money(pr.amountPaise):'₹0'}<small>${tr(cycle)}</small></div>
   ${cycleKey==='yearly'?yearlySavings(p.prices):''}
   <strong>${esc(capText)}</strong>
   <p>${esc(desc)}</p>
   <div class="included">${bullets.map(k=>'<div>'+icon('Check',16)+esc(tr(k))+'</div>').join('')}</div>
   ${cycle==='Lifetime'?'<small>Terms &amp; add-on scope pending final release gate.</small>':''}
   ${btn('plan:'+p.name.en,cycle==='Lifetime'?'Terms pending':'Choose '+p.name.en,p.id==='magenta'||i===1?'dark':'outline',cycle==='Lifetime'?'disabled':'')}</article>`
  }).join('')
  : data.catalog.plans.map((p,i)=>`<article class="tier ${i===1?'plus':''}"><h3>${p.name}</h3>
   <div class="price">${money(p[cycle])}<small>${tr(cycle)}</small></div>
   ${cycleKey==='yearly'?yearlySavings([{cycle:'monthly',amountPaise:p.Monthly},{cycle:'yearly',amountPaise:p.Yearly}]):''}
   <strong>${p.agents===null?'Unlimited PCs, printers and employees':p.agents+' PC · '+p.printers+' printer'+(p.printers===1?'':'s')}</strong>
   <p>${['For a single counter','For a shared shop with multiple counters','For high-volume printing at one location'][i]}</p>
   <div class="included">${['Shop link, QR code and A4 posters','Online orders and pickup codes','Bulk rates, duplex pricing and coupons','Profit estimates and CSV exports'].map(k=>'<div>'+icon('Check',16)+tr(k)+'</div>').join('')}</div>
   ${btn('plan:'+p.name,cycle==='Lifetime'?'Terms pending':'Choose '+p.name,i===1?'dark':'outline',cycle==='Lifetime'?'disabled':'')}</article>`).join('')

 const dpPrice=dp?.prices?.[0]?.amountPaise||data.catalog.pass
 return `<section class="plans">
 <div class="row"><h2>Choose your plan</h2><div class="toggle">${['Monthly','Yearly','Lifetime'].map(c=>btn('cycle:'+c,tr(c),cycle===c?'activeView':'')).join('')}</div></div>
 <p>30-day trial on registration · One location · Unlimited paid pages and orders · Catalog v${pub?.catalogVersion||data.catalog.version}</p>
 <div class="panel row"><div><strong>${esc(dp?.name?.[lang]||dp?.name?.en||'Day Pass')} · ${money(dpPrice)}</strong><br><small>${esc(dp?.description?.[lang]||dp?.description?.en||'24-hour full features · Device cap pending final decision · ₹0 partner commission.')}</small></div>${dashboard?btn('plan:DayPass','Try Day Pass ('+money(dpPrice)+')','outline'):link('/login/register','Start 30-day free trial','outline')}</div>
 <div class="grid">${cards}</div>
 <p>Extra printer ${money(data.catalog.extraPrinter)}/month. Extra PC ${money(data.catalog.extraAgent)}/month. No add-ons needed on Yellow.</p>
 <section class="calc"><div><h3>Monthly cost calculator</h3><p>How many printers run at the same time?</p></div>
 <div class="stepper">${btn('slots:-1',icon('Minus'),'','aria-label="Remove printer"')}<strong id="slots">${extras}</strong>${btn('slots:1',icon('Plus'),'','aria-label="Add printer"')}</div>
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
 ['When does my trial begin?','Your 30 days start at registration.'],
 ['Can I replace a printer?','Yes. Finish pending jobs first, then change the printer in Printers. Your plan limits simultaneous active printers.'],
 ['What happens if I renew early?','Remaining days carry over. The demo adds 30 days to your current expiry.'],
 ['What if my shop is busy?','Pause new orders for 15, 30 or 60 minutes, or until you resume. Paid work stays in the queue.']
 ].map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')}`}</section>`
}
function cost(){
 const n=extras,c=data.catalog,p=c.plans[n===1?0:1],amount=p.Monthly+Math.max(0,n-p.printers)*c.extraPrinter
 const best=amount<c.plans[2].Monthly?p:c.plans[2]
 return '<strong>'+best.name+' · '+money(Math.min(amount,c.plans[2].Monthly))+'</strong><small>'+tr('/ month')+'</small>'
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
 if(id==='DayPass'){
  const q=await v1Send('/v1/billing/quotes','POST',{planId:'daypass',cycle:'day_pass'})
  return modal('Review Day Pass',form('renew','<input type="hidden" name="quoteId" value="'+esc(q.id)+'"><input type="hidden" name="event" value="'+esc(crypto.randomUUID())+'">'+row('Plan','Day Pass · 24 hours')+row('Total',money(q.amountPaise))+'<small>Local simulation only. No money charged. ₹0 partner commission.</small>','Simulate activation'))
 }
 const p=data.catalog.plans.find(x=>x.name===id)
 if(!p||cycle==='Lifetime')return
 const count=cycle==='Monthly'&&p.printers!=null&&id==='Magenta'?Math.max(0,extras-p.printers):0
 const pub=data.publishedCatalog?.plans?.find(x=>x.id===id.toLowerCase())
 if(pub){
  const q=await v1Send('/v1/billing/quotes','POST',{planId:pub.id,cycle:cycle.toLowerCase(),extraPrinters:count})
  return modal('Review plan',form('renew','<input type="hidden" name="quoteId" value="'+esc(q.id)+'"><input type="hidden" name="event" value="'+esc(crypto.randomUUID())+'">'+row('Plan',id+' · '+cycle)+row('Extra printers',count)+row('Total',money(q.amountPaise))+'<small>Local simulation only. No charge.</small>','Simulate renewal'))
 }
 const fields={plan:id,extra:count,cycle,version:data.catalog.version,event:crypto.randomUUID()}
 modal('Review plan',form('renew',Object.entries(fields).map(([k,v])=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">').join('')+row('Plan',id+' · '+cycle)+row('Active printers',p.printers===null?'Unlimited':p.printers+count)+row('Total',money(p[cycle]+count*data.catalog.extraPrinter))+'<small>Local simulation only. No charge.</small>','Simulate renewal'))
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

