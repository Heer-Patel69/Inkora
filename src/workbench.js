let spanDays=7,queueFilter='All',motionWatch
function workbench(s,live,sales,list,today,sum){
 const now=new Date(),key=t=>new Date(t).toDateString()
 const series=Array.from({length:spanDays},(_,i)=>{
 const d=new Date(now);d.setDate(now.getDate()-spanDays+1+i)
 const match=t=>key(t)===key(d)
 return {label:d.toLocaleDateString(lang+'-IN',{day:'numeric',month:'short'}),a:sum(sales.filter(o=>match(o.paid))),b:sum(s.offline.filter(w=>match(w.time)))}
 })
 const peak=Math.max(1,...series.map(d=>d.a+d.b)),walk=s.offline.filter(today),ready=live.filter(o=>o.status==='Ready')
 const chart=series.map(d=>'<button type="button" aria-label="'+d.label+' '+money(d.a+d.b)+'" class="column"><span>'+d.label+' · '+money(d.a+d.b)+'</span><i style="height:'+d.b*100/peak+'%"></i><b style="height:'+d.a*100/peak+'%"></b></button>').join('')
 const selectedJobs=queueFilter==='All'?live:live.filter(o=>o.status===queueFilter)
 const pendingReviews=list.filter(o=>o.status==='PendingReview')
 const shopSet=data.shopSettings||{automationMode:'AUTO',acceptingOrders:true}
 const notifArr=Array.isArray(data.notifications)?data.notifications:(data.notifications?.notifications||[])
 const unreadCount=notifArr.filter(n=>!n.readAt).length
 const ov=data.overview||{},pap=ov.paper||{confirmedSheets:0,estimatedSheets:0,totalKnownSheets:0,unknownJobs:0}
 const isAuto=shopSet.automationMode!=='MANUAL'
 const reviewCards=pendingReviews.length?`<section class="panel stack reviewQueuePanel"><div class="row"><h3>Pending manual approval (${pendingReviews.length})</h3>${status('Manual',false)}</div>${pendingReviews.map(o=>`<div class="order stack">${row('#'+esc(o.id)+' · '+money(o.amount)+' ('+esc(o.source||'Web')+')',status('PendingReview',false))}<small>Expires ${date(o.reviewExpiresAt||o.expires)} · ${o.groups.reduce((n,g)=>n+(g.manifest?.printedSides||g.pages||0),0)} printed sides</small><div class="actions">${btn('reviewOrder:'+o.id+':approve:'+(o.revision||1),'Approve for payment','dark')}${btn('reviewOrder:'+o.id+':reject:'+(o.revision||1),'Reject','outline')}</div></div>`).join('')}</section>`:''
 return `<div class="row workHead"><h2>Today</h2><div class="actions">${btn('walk',icon('Plus')+' Walk-in','dark')}${btn('toggleAutomation',tr('Automatic printing')+': '+(isAuto?tr('On'):tr('Off')),isAuto?'outline':'dark')}${btn('toggleAccepting',shopSet.acceptingOrders!==false?tr('Accepting orders'):tr('Orders paused'),shopSet.acceptingOrders!==false?'outline':'dark')}${btn('pause',s.paused>Date.now()?'Resume orders':'Pause online orders')}${btn('toggleNotifDrawer',icon('Bell',17)+(unreadCount?`<span class="notifCount">${unreadCount}</span>`:''),'notifBell','aria-label="Notifications"')}</div></div>
 ${reviewCards}
 <section class="kpis">${[['ShoppingBag','Online orders',list.filter(today).length,1],['Wallet','Online sales',money(sum(sales.filter(today))),4],['FileText','Total known sheets',pap.totalKnownSheets||0,3],['Package','Ready for pickup',ready.length,8]].map(([ic,label,n,t])=>btn('tab:'+t,'<b>'+icon(ic,20)+'</b><span>'+tr(label)+'</span><strong>'+n+'</strong>'+icon('ChevronRight',16),'kpi')).join('')}</section>
 <div class="saKpis"><div class="saKpi"><small>Confirmed online sheets</small><strong>${pap.confirmedSheets||0}</strong></div><div class="saKpi"><small>Estimated walk-in sheets</small><strong>${pap.estimatedSheets||0}</strong></div><div class="saKpi"><small>Total known sheets printed</small><strong>${pap.totalKnownSheets||0}</strong></div><div class="saKpi"><small>Unknown-page jobs</small><strong>${pap.unknownJobs||0}</strong><span>Never counted as zero</span></div></div>
 <div class="analyticsGrid"><section class="panel stack"><div class="row"><h3>Sales activity</h3><div class="toggle">${[7,30].map(n=>btn('span:'+n,n+' '+tr('days'),spanDays===n?'activeView':'')).join('')}</div></div>
 <div class="legend"><span>Online sales</span><span>Estimated walk-in revenue</span></div>
 <div class="bars">${chart}${peak===1&&!series.some(x=>x.a+x.b)?'<small>No sales for this period</small>':''}</div><div class="row"><small>${series[0].label}</small><small>${series.at(-1).label}</small></div>
 ${row('Estimated total',money(series.reduce((n,d)=>n+d.a+d.b,0)))}</section>
 <section class="panel stack devices"><div class="row"><h3>Printers</h3>${btn('tab:2',icon('Settings'),'plain','aria-label="Printer settings"')}</div>
 ${s.printers.map(p=>'<div class="deviceRow">'+icon('Printer',23)+'<div><strong>'+esc(p.name)+'</strong><small>'+esc(tr(p.role==='Both'?'Online and walk-in':p.role))+' · '+esc(tr(p.mode==='Both'?'Colour and B&W':p.mode))+'</small></div>'+status(!p.active?'Offline':p.job?'Printing':p.walkEnd>Date.now()?'Walk-in':'Idle',p.active)+'</div>').join('')}
 ${btn('tab:11',icon('QrCode')+' Shop QR code','outline')}</section></div>
 <section class="panel stack"><div class="row workHead"><h3>Print queue</h3><div class="toggle">${['All','Queued','Printing','Ready'].map(t=>btn('queueView:'+t,tr(t),queueFilter===t?'activeView':'')).join('')}</div></div>
 ${selectedJobs.length?orderList(selectedJobs,true):'<div class="quiet">'+icon('Package',28)+'<strong>'+tr('No pending orders')+'</strong><p>'+tr('New online orders will appear here.')+'</p></div>'}</section>
 <div class="row">${btn('tab:5',tr(s.plan)+' · '+tr('Subscription'))}${btn('tab:18',tr('Stationery'))}${btn('tab:13','Profit report')}</div>`
}
function motionLayout(){
 if(typeof IntersectionObserver==='undefined')return
 motionWatch?.disconnect()
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 motionWatch=new IntersectionObserver(entries=>entries.forEach(({target:e,isIntersecting})=>{
 if(!isIntersecting)return
 motionWatch.unobserve(e)
 if(e.matches('h1,h2')&&e.children.length===0){
 const words=e.textContent.trim().split(/\s+/)
 e.setAttribute('aria-label',e.textContent)
 e.replaceChildren()
 words.forEach((w,i)=>{
 const part=document.createElement('span');part.textContent=w;part.className='inkWord'
 e.append(part,' ')
 part.animate([{transform:'translateY(75%) rotate(3deg)',opacity:0,filter:'blur(7px)'},{transform:'none',opacity:1,filter:'blur(0)'}],{duration:620,delay:i*64,fill:'backwards',easing:'cubic-bezier(.16,1,.3,1)'})
 })
 }else{
 const n=[...e.parentElement.children].indexOf(e)%3
 e.animate([{opacity:0,transform:'translateY(42px) scale(.965)'},{opacity:1,transform:'none'}],{duration:650,delay:n*75,fill:'backwards',easing:'cubic-bezier(.16,1,.3,1)'})
 }
 }),{threshold:.08})
 $$('main h2,.steps article,.features>div,.tier,.joinInk,.miniPlans,.service,.kpi,.analyticsGrid>section,.faqs details,.voices,.ownerBanner').forEach(el=>{if(!el.closest('.dashboard,.showroom,.orderHub,.policyHub,.pfTracking'))motionWatch.observe(el)})
}
if(typeof window.addEventListener==='function'){
 let frame=0
 window.addEventListener('scroll',()=>{
 if(frame)return
 frame=requestAnimationFrame(()=>{
 frame=0
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 for(const el of $$('.hero,.joinInk,.ownerBanner')){
 const r=el.getBoundingClientRect()
 if(r.bottom<0||r.top>innerHeight)continue
 const y=el.matches('.hero')?Math.min(60,scrollY*.14):Math.max(-48,Math.min(48,(innerHeight/2-r.top-r.height/2)*.15))
 el.style.setProperty('--drift',y+'px')
 }
 })
 },{passive:true})
 document.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const el=e.target.closest('.hero,.service,.kpi')
 if(!el)return
 const r=el.getBoundingClientRect()
 el.style.setProperty('--mx',(e.clientX-r.left)/r.width-.5)
 el.style.setProperty('--my',(e.clientY-r.top)/r.height-.5)
 })
}
for(const [k,...v] of [['Sales activity','વેચાણનો ગ્રાફ','बिक्री का ग्राफ'],['No sales for this period','આ સમયગાળામાં વેચાણ નથી','इस अवधि में बिक्री नहीं हुई']])dictionary.set(k,v)
