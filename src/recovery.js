// The order snapshot determines whether a printer or a legacy counter workflow owns the job.
const counterStates={COUNTER_PENDING:'Waiting for shop approval',COUNTER_ACCEPTED:'Accepted — pay at the counter',COUNTER_CASH_CONFIRMED:'Cash received',COUNTER_READY:'Ready for pickup (shop confirmed)',COUNTER_COLLECTED:'Collected',COUNTER_EXPIRED:'Expired',COUNTER_CANCELLED:'Cancelled'}
const counterState=o=>(o.quote?.automation&&['COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED'].includes(o.state)?({held:'On hold · no printing',leased:'Assigned',submitting:'Printing · verify before retry',review:'Check physical output',queued:'Queued'})[o.phase]:null)||counterStates[o.state]||'Status unavailable'
const counterData=()=>Array.isArray(data.counterOrders)?data.counterOrders:[]
function cashControls(){
 const cfg=data.orderSettings,p=data.report?.policy
 if(!cfg||!p)return box('Cash order settings','Settings unavailable. '+btn('refreshState','Retry','outline'))
 const control=(key,label,on,note)=>'<div class="pfCashSetting"><div><b>'+label+'</b><small>'+note+'</small></div>'+
  btn(key+':'+(on?'off':'on'),(on?'ON':'OFF')+'<i></i>','pfCashSwitch','role="switch" aria-label="'+label+'" aria-checked="'+on+'"')+'</div>'
 return '<div class="counterSwitches">'+
  control('cashSwitch','Pay at Shop',cfg.enabled,cfg.reason==='printer_offline'?'Orders paused until a printer reconnects.':cfg.enabled&&!cfg.available?'Enabled. Check shop hours and availability.':'Allow customers to pay at pickup.')+
  control('autoCash','Auto-accept all uploads',p.mode==='auto',p.mode==='risk'?'Risk mode active. Auto-accept up to '+money(p.limit)+'.':p.mode==='auto'?'New uploads skip owner approval.':'Review each new upload before accepting.')+
  '<details><summary>Limits &amp; payment</summary><small>Cash is recorded only when you confirm payment. Changes apply to new orders.</small>'+
  (data.report.dispatch?'':link('/merchant/devices','Automatic printing is off · Check devices','outline'))+
  link('/merchant/pricing','Set an auto-accept amount limit','plain')+'</details></div>'
}
function counterSettings(){
 const o=data.orderSettings
 if(!o)return box('Counter ordering','Settings unavailable. '+btn('refreshState','Retry','outline'))
 return box('Pay at Shop', '<p>'+tr(o.available?'Counter requests are available.':'Counter requests are unavailable.')+' '+tr('Pay at Shop works without payout KYC.')+' '+tr(data.report?.dispatch?'Automatic routing enabled for enrolled printers. Check device status before opening.':'Automatic routing is off. No printer will start automatically.')+'</p>'+form('counterSettings','<label class="check"><input name="open" type="checkbox" '+(o.open?'checked':'')+'>Accept customers now (shop open)</label><label class="check"><input name="enabled" type="checkbox" '+(o.enabled?'checked':'')+'>Enable Pay at Shop requests</label>'+field('Maximum printed sides (pages × copies)','maxPages',o.maxPages,'type="number" min="1" max="500" required')+field('Maximum estimated order (₹)','maxValue',o.maxPaise/100,'type="number" min="1" max="2000" step="0.01" required')+field('Unpaid request expiry (minutes)','expiryMinutes',o.expiryMinutes,'type="number" min="15" max="1440" required')+'<small>Select approval mode in pricing. Record cash separately. Customers can upload a print copy or bring the document.</small>','Save ordering settings'))
}
function counterIntake(s,settings){
 if(!settings)return box('Ordering unavailable','Unable to check this shop. '+btn('refreshState','Retry','outline'))
 if(!settings.payAtShop){
  const why={printer_offline:'No printer is connected. Orders reopen when a printer comes online.',closed:'The shop has closed its counter.',hours:'The shop is outside its opening hours. Check the schedule before visiting.',opt_out:'This shop has not enabled Pay at Shop.',paused:'New requests are temporarily paused.'}
  return box('Orders unavailable',esc(why[settings.reason]||'This shop is not taking requests right now.')+btn('refreshState','Check again','outline'))
 }
 const req=crypto.randomUUID(),track=crypto.randomUUID()
 return '<div id="documentCart" class="stack"></div><details><summary>Bring a file instead</summary><p>Bring your file to the shop. Pay at the counter after the owner checks your document. This request does not upload a file.</p>'+form('counterRequest',`
  <input type="hidden" name="slug" value="${esc(s.id)}"><input type="hidden" name="version" value="${esc(s.version)}"><input type="hidden" name="request" value="${req}"><input type="hidden" name="tracking" value="${track}">
  <div class="two">${field('Document pages','pages',1,'type="number" min="1" max="'+Number(settings.maxPages)+'" required')}${field('Copies','copies',1,'type="number" min="1" max="20" required')}</div>
  <label>Print colour<select name="color"><option value="no" data-unit="${Number(s.bw)}">Black and white · ${money(s.bw)} / side</option><option value="yes" ${settings.colour===false?'disabled':''} data-unit="${Number(s.color)}">Colour · ${money(s.color)} / side</option></select></label>
  <div class="pfReceipt">${row('Payment','Pay at Shop')}<div class="row">Estimated total <output aria-live="polite" data-max="${Number(settings.maxPaise)}">${money(s.bw)}</output></div></div>
  <small>Up to ${Number(settings.maxPages)} printed sides and ${money(settings.maxPaise)}. Unpaid requests expire in ${Number(settings.expiryMinutes)} minutes.</small>`,'Place order · Pay at Shop')+'</details>'

}
function packTrack(token){
 return btoa(String.fromCharCode(...token.replaceAll('-','').match(/../g).map(v=>parseInt(v,16)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}
function unpackTrack(token){
 if(!/^[A-Za-z0-9_-]{22}$/.test(token))return token
 return Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')+'=='),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')
}
function sortingNote(o){
 if(!/^[0-9]{4}$/.test(o.reference))return ''
 const number=esc(o.reference)
 const group=o.sortGroup?'G'+esc(String(o.sortGroup).padStart(2,'0')):''
 const marks=o.marked?(o.quote.totalPages===1?'S - '+number:'F - '+number+' · L - '+number):''
 return group||marks?row('Sorting',[marks,group].filter(Boolean).join(' · ')):''
}
function pickupClock(minutes,pending=false){
 if(!Number.isInteger(minutes)||minutes<1)return ''
 return '<div class="pickupClock"><i aria-hidden="true"></i><div><small>Estimated pickup</small><strong>About '+minutes+' min</strong></div><span>'+(pending?'After acceptance':'In progress')+'</span></div>'
}
function fileTimedOut(o){
 return ['queued','waiting','leased'].includes(o.phase)&&Date.parse(o.quote?.fileUntil)<=Date.now()
}
function orderBanner(o){
 if(fileTimedOut(o))return '<h2>Print file expired</h2><p>Contact the shop before placing another order.</p>'
 const q=o.quote||{}
 const stage=(q.automation&&['COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED'].includes(o.state)&&({held:'On hold',queued:'Queued',leased:'Queued',submitting:'Printing',review:'Checking printer output'})[o.phase])||{COUNTER_PENDING:'Received',COUNTER_ACCEPTED:'Accepted',COUNTER_READY:'Ready',COUNTER_COLLECTED:'Collected',COUNTER_CASH_CONFIRMED:({leased:'Queued',submitting:'Printing',review:'Checking printer output'})[o.phase]||'Payment received'}[o.state]||counterState(o)
 const frame={Received:0,Accepted:0,Queued:1,Printing:2,Ready:3,Collected:4,'Checking printer output':6,'Payment received':0}[stage]
 const message={Received:'Waiting for the shop to accept your order.',Accepted:'The shop has accepted your request.',Queued:'Waiting for the printer to start.',Printing:'Keep this screen open for pickup updates.',Ready:'Show your private PIN at the counter.',Collected:'Your order has been collected.'}[stage]
 const banner=frame==null?'':'<div class="pressStage" aria-live="polite">'+stageDrawing(frame)+'<div><small>PAY AT SHOP</small><h2>'+stage+'</h2><p>'+(message||'Waiting for the shop to confirm your prints.')+'</p></div></div>'
 const waiting=[0,1,2,6].includes(frame)&&q.automation
 const timing=frame!==6&&pickupClock(o.eta,o.state==='COUNTER_PENDING')||'<div class="pickupClock"><i aria-hidden="true"></i><div><small>Estimated pickup</small><strong>'+(frame===6?'Verifying output':'Updating estimate')+'</strong></div><span>'+(o.lastEta?'Previous estimate · '+o.lastEta+' min':'Waiting for printer')+'</span></div>'
 const steps=frame!=null&&frame<5?'<ol class="trackRail" aria-label="Order progress">'+['Received','Queued','Printing','Ready','Collected'].map((name,i)=>'<li '+(frame===i?'aria-current="step"':'')+' class="'+(i<=frame?'done':'')+'">'+(frame===i?stage:name)+'</li>').join('')+'</ol>':''
 return (banner||'<h2>'+esc(stage)+'</h2>')+steps+(waiting?timing:'')
}
function formatNumber(number){return number.length===15?number.match(/.{5}/g).join(' '):esc(number)}
async function lookupOrder(value){
 const number=value.replace(/[ -]/g,''),el=$('#orderStatus')
 if(!/^(?:[1-9]\d{3,11}|\d{15})$/.test(number))throw Error('Enter the order number from your receipt.')
 el.innerHTML=''
 const order=await api('orderStatus',{number})
 if(!el.isConnected)return
 el.innerHTML='<strong>'+formatNumber(number)+'</strong>'+orderBanner(order)
 const refresh=async()=>{
  if(!el.isConnected||el.firstElementChild?.textContent!==formatNumber(number))return
  if(document.hidden)return setTimeout(refresh,12000)
  try{
   const next=await api('orderStatus',{number})
   if(!el.isConnected||el.firstElementChild?.textContent!==formatNumber(number))return
   el.querySelector('[data-retry]')?.remove()
   next.lastEta=next.eta||order.eta||order.lastEta
   const banner=orderBanner(next)
   if(next.eta!==order.eta||next.phase!==order.phase||next.state!==order.state){
    Object.assign(order,next)
    el.innerHTML='<strong>'+formatNumber(number)+'</strong>'+banner
   }
  }catch{if(!el.isConnected||el.firstElementChild?.textContent!==formatNumber(number))return;if(!el.querySelector('[data-retry]'))el.insertAdjacentHTML('beforeend','<p data-retry>Reconnecting… Last known status shown.</p>')}
  if(!['COUNTER_EXPIRED','COUNTER_CANCELLED','COUNTER_COLLECTED'].includes(order.state))setTimeout(refresh,12000)
 }
 setTimeout(refresh,12000)
}
function fileRetention(files,key){
 if(!files)return ''
 if(files.unavailable)return '<p role="alert">Could not confirm file removal. Refresh the private receipt to retry.</p>'
 const stamp=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
 if(files.removed)return '<p role="status">PrintFlix cloud files removed · '+esc(stamp(files.removed))+'</p>'
 const left=Date.parse(files.expires)-Date.now()
 return '<section class="stack"><small>File access ends '+esc(stamp(files.expires))+'</small>'+
 (files.pending?'<strong>Cloud removal pending. Check again shortly.</strong>':left<=0?'<strong>File access expired.</strong>':left<3600000?'<strong>Less than an hour of file access remains.</strong>':'')+
 (files.canDelete?form('counterTrack','<input type="hidden" name="tracking" value="'+esc(key)+'"><input type="hidden" name="erase" value="confirm">','Delete my files now'):
 left<=0?'<p>Check the output with the shop before uploading again. Do not repeat an uncertain print.</p>':'')+'</section>'
}
function counterTracking(o,key,store,number){
 number=o.number||number
 const q=o.quote||{},token=packTrack(key)
 const numbered=/^[0-9]{4}$/.test(o.reference)
 const ref=esc(o.reference||'PF-'+o.id.replaceAll('-','').slice(0,10).toUpperCase())
 return orderBanner(o)+box('Order details',
  (number?'<div class="pressNumber"><div><small>Order number</small><b>'+formatNumber(number)+'</b>'+link('/orders','printflix.in/orders')+'</div>'+btn('copyNumber:'+number,'Copy','outline')+'</div>':'')+
  fileRetention(o.files,key)+row(numbered?'Pickup code':'Shop reference','<b class="pfRef">'+ref+'</b>')+
  sortingNote(o)+
  (store?'<div class="pressLocation"><b>'+esc(store.name)+'</b><p>'+esc([store.address,store.pin].filter(Boolean).join(', '))+'</p>'+externalMap(store)+'</div>':'')+
  (q.documents&&typeof q.duplex==='boolean'?row('A4',q.duplex?'Double-sided':'Single-sided')+row('Print colour',q.color?'Colour':'Black & white'):'')+
  (numbered&&o.state==='COUNTER_READY'&&q.pickupRequired!==false?
   (o.pickup?'<section class="handoffPin"><div>Collection PIN<small>Show at pickup only</small></div><b>'+esc(o.pickup)+'</b></section>':'')+
   (Date.parse(o.presentUntil)>Date.now()?'<p>Authorised until '+esc(new Date(o.presentUntil).toLocaleTimeString())+' · show '+ref+' now.</p>':
    form('counterTrack','<input type="hidden" name="tracking" value="'+esc(key)+'"><input type="hidden" name="present" value="yes">','Allow 4-digit pickup for 2 minutes')):
   !numbered&&o.pickup?row('Pickup code','<strong>'+esc(o.pickup)+'</strong>'):'')+
  row(o.payment==='CASH_RECORDED'?'Paid':'Pay at shop',money(q.totalPaise))+
  '<details><summary>Print &amp; payment details</summary>'+row('Sides ordered',esc(q.totalPages))+row('Confirmed',o.confirmedSides==null?'Pending':esc(o.confirmedSides))+
  (o.cash_received_at?row('Paid',date(o.cash_received_at)):(['submitting','review'].includes(o.phase)||o.state==='COUNTER_READY'||!o.expires_at?'':row('Unpaid expiry',date(o.expires_at))))+'</details>'+
  (q.documents&&!q.automation&&['COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED'].includes(o.state)?'<p>Automatic printing is off for this order. Wait for the shop to confirm pickup.</p>':'')+
  (o.phase==='held'?'<p>The shop has put printing on hold. Contact the shop before placing another order.</p>':'')+
  (o.phase==='review'?'<p>The shop is checking the printed pages. Please keep this order and avoid placing it again.</p>':'')+
  (q.documents?'':'<p>Bring your file to the counter.</p>')+
  '<details><summary>Save private receipt</summary><p>For pickup or cancellation. Do not share.</p><a target="_blank" rel="noreferrer" href="/orders#receipt='+token+'">Open private receipt</a><code>'+token+'</code></details>'+
  link('/partners','Become a partner '+icon('ArrowRight',17),'pressPartner')+
  (!['submitting','review'].includes(o.phase)&&['COUNTER_PENDING','COUNTER_ACCEPTED'].includes(o.state)?form('counterTrack','<input type="hidden" name="tracking" value="'+esc(key)+'"><input type="hidden" name="cancel" value="yes">','Cancel unpaid request'):'')+
  (number?'':link('/orders','Track an order','outline')))
}
function showReceipts(groups,store){
 main.innerHTML='<div class="pfTracking stack"></div>'
 const root=main.firstElementChild
 for(const g of groups){
  const section=document.createElement('section')
  root.append(section)
  section.orderNumber=g.number
  const draw=()=>{section.innerHTML=counterTracking(g.order,g.tracking,store,g.number)+'<small role="status"></small>'}
  draw()
  const refresh=async()=>{
   if(!section.isConnected||['COUNTER_EXPIRED','COUNTER_CANCELLED','COUNTER_COLLECTED'].includes(g.order.state))return
   if(!document.hidden){
    try{
     const now=await api('counterTrack',{tracking:g.tracking})
     if(!section.isConnected)return
     now.lastEta=now.eta||g.order.eta||g.order.lastEta
     if(JSON.stringify(g.order)!==JSON.stringify(now)||now.presentUntil){
      const opened=Array.from(section.querySelectorAll('details'),d=>d.open)
      g.order=now;draw()
      section.querySelectorAll('details').forEach((d,i)=>{d.open=!!opened[i]})
     }
     section.querySelector('[role=status]').textContent='Updated '+new Date().toLocaleTimeString()
    }catch{section.querySelector('[role=status]').textContent='Reconnecting… Last known status shown.'}
   }
   setTimeout(refresh,['queued','leased','submitting'].includes(g.order.phase)?5000:15000)
  }
  setTimeout(refresh,5000)
 }
}
async function openPrivateReceipt(){
 const m=location.hash?.match(/^#receipt=([A-Za-z0-9_-]{22})$/)
 if(!m)return
 const tracking=unpackTrack(m[1]),view=main.firstElementChild
 try{
  const order=await api('counterTrack',{tracking})
  if(view?.isConnected)showReceipts([{tracking,order}])
 }catch{if(view?.isConnected)toast('Unable to open this private tracking link.')}
}
function counterOwnerOrders(activeOnly=false){
 if(!Array.isArray(data.counterOrders))return box('Counter requests','Order data unavailable. '+btn('refreshState','Retry','outline'))
 const orders=counterData().filter(o=>!activeOnly||!fileTimedOut(o)&&['COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED','COUNTER_READY'].includes(o.state))
 if(activeOnly)orders.sort((a,b)=>Number(a.number)-Number(b.number)||Date.parse(a.created_at)-Date.parse(b.created_at))
 return box(activeOnly?'Active counter queue':'Pay at Shop requests','<div class="ticketTools">'+(orders.length?ordersToolbar(activeOnly):'')+btn('refreshState',icon('RefreshCw',15)+' Refresh requests','outline')+'</div><small>Latest 100 requests · Payment and print status are separate.</small><div class="ticketGrid">'+(orders.map(o=>{
 const q=o.quote, action=(a,label,extras='')=>form('counterAction','<input type="hidden" name="order" value="'+esc(o.id)+'"><input type="hidden" name="action" value="'+a+'">'+extras,label)
 let actions=o.state==='COUNTER_PENDING'?action('accept','Accept request')+action('reject','Reject request'):o.state==='COUNTER_READY'&&o.payment!=='CASH_RECORDED'?action('cash','Record cash received',field('Cash received (₹)','amount',q.totalPaise/100,'type="number" step="0.01" required')):o.state==='COUNTER_ACCEPTED'&&q.automation&&o.phase==='review'?action('ready','Confirm prints ready','<label class="check"><input type="checkbox" required> I checked every printed page.</label>'):o.state==='COUNTER_ACCEPTED'?action('cash','Record cash received',field('Cash actually received (₹)','amount',q.totalPaise/100,'type="number" min="0" step="0.01" required')+'<p>Confirm the document and exact amount before recording cash. Reject if the estimate is wrong.</p>')+action('reject','Cancel unpaid request'):o.state==='COUNTER_CASH_CONFIRMED'&&(!q.automation||o.phase==='review')?action('ready','Confirm prints ready', '<label class="check"><input type="checkbox" required> I physically checked the prints are complete.</label>'):o.state==='COUNTER_READY'?action('collect','Confirm collected',q.pickupRequired?field(tr('Customer’s collection PIN'),'pickup','','inputmode="numeric" autocomplete="off" maxlength="8" pattern="[0-9]{4}([0-9]{4})?" aria-describedby="pickup-'+esc(o.id)+'" required')+'<small id="pickup-'+esc(o.id)+'">'+tr('Use the 8-digit PIN on their private receipt. 4 digits work only after they tap Allow at pickup.')+'</small>':''):''
 if(q.documents&&!q.automation&&['COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED'].includes(o.state))
  actions='<p role="note">This order cannot start the printer automatically. Confirming cash only records payment. Mark ready only after checking the printed pages.</p>'+actions
 if(q.automation&&o.phase==='held')actions='<p role="note">On hold. This order cannot be claimed by a printer. Payment is unchanged.</p>'
 if(fileTimedOut(o))actions='<p>File expired. Check with the customer before taking further action.</p>'
 else if(q.automation&&o.phase==='queued')actions='<p>Waiting for a compatible printer to request work. '+link('/merchant/printers','Check agent and printer','outline')+'</p>'+actions
 if(q.automation&&o.phase==='review'){
  const next=(o.confirmedSides||0)+1
  const partial=next<q.totalPages?'<details><summary>Only some pages printed</summary>'+action('partial','Save verified count',
   field('Total verified sides','sides',next,'type="number" step="1" min="'+next+'" max="'+(q.totalPages-1)+'" required')+
   '<label class="check"><input type="checkbox" name="checked" value="yes" required> I counted these sides on paper.</label>')+'</details>':''
  actions='<p>The agent reported an attempt. Check the Windows print queue and count the pages in the output tray. A partial job stays on hold. Do not send it again.</p>'+partial+actions
 }
 return '<article class="panel stack pfCounterRow" data-state="'+esc(o.state)+'" data-order="'+esc(o.id+' '+(o.number||'')+' '+(o.reference||'')+' '+(o.legacyReference||''))+'"><header><strong>'+(o.number?'#'+esc(o.number)+' · '+tr('Sort')+' ':'')+esc(o.reference||'PF-'+o.id.replaceAll('-','').slice(0,10).toUpperCase())+'</strong><b>'+money(q.totalPaise)+'</b></header><div class="ticketState"><span>'+esc(counterState(o))+'</span><span>'+tr(o.payment==='CASH_RECORDED'?'Cash recorded':'Not paid')+'</span></div><details class="ticketInfo"><summary>'+esc(date(o.created_at))+' · '+q.totalPages+' '+tr(q.totalPages===1?'side':'sides')+' · '+tr('Details')+'</summary><div class="ticketMeta">'+row('Created',date(o.created_at))+sortingNote(o)+(q.documents?row('Uploaded',q.documents+' '+tr(q.documents===1?'file':'files')+' · '+q.monoSides+' '+tr('B&W')+' · '+q.colourSides+' '+tr('colour')+' · '+tr(q.duplex?'Double-sided requested':'Single-sided'))+(q.automation?row('Printer',esc(o.phase||'Waiting for assignment'))+row('Verified sides',(o.confirmedSides??tr('Pending'))+' / '+q.totalPages):['COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED'].includes(o.state)?btn('doc:read:'+o.id,'Download print PDF','outline')+'<small>Copies included. Print once. Check duplex settings. Delete the local copy after printing. Access ends by '+date(q.fileUntil)+'.</small>':''):row('Preferences',q.totalPages+' sides · '+(q.color?'Colour':'B&W')+' · '+q.copies+' copies'))+ '</div></details>'+(actions?'<div class="ticketActions">'+actions+'</div>':'')+'</article>'
 }).join('')||(activeOnly?'<p>No active requests among the latest 100.</p>':'<p>No counter requests yet. Check Pay at Shop settings and share your QR.</p>'))+'</div>')
}
function counterSummary(){
 if(!Array.isArray(data.counterOrders))return box('Counter activity','Order data unavailable. '+btn('refreshState','Retry','outline'))
 const all=counterData(),paid=all.filter(o=>o.payment==='CASH_RECORDED'),unpaid=all.filter(o=>['COUNTER_PENDING','COUNTER_ACCEPTED'].includes(o.state))
 const total=list=>money(list.reduce((n,o)=>n+o.quote.totalPaise,0))
 const cards=[
  ['ShoppingBag','Requests',all.length,'orders',all.filter(o=>o.state==='COUNTER_PENDING').length+' pending approval'],
  ['Clock','Awaiting payment',unpaid.length,'queue',total(unpaid)+' outstanding'],
  ['Wallet','Recorded cash',total(paid),'payments',paid.length+' paid requests'],
  ['Package','Ready for pickup',all.filter(o=>o.state==='COUNTER_READY').length,'queue',all.filter(o=>o.state==='COUNTER_COLLECTED').length+' collected']
 ]
 const calendar=new Intl.DateTimeFormat('en-CA',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Kolkata'})
 const counts=new Map()
 for(const o of all){
  const time=Date.parse(o.created_at)
  if(!Number.isFinite(time))continue
  const key=calendar.format(time)
  counts.set(key,(counts.get(key)||0)+1)
 }
 const daily=Array.from({length:7},(_,i)=>{
  const day=new Date(Date.now()-(6-i)*86400000)
  const count=counts.get(calendar.format(day))||0
  return {day:day.toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}),value:count}
 })
 const peak=Math.max(1,...daily.map(d=>d.value))
 return `<section class="pfActivity">
 <div class="row"><h3>Counter activity</h3><small>Latest 100 requests</small></div>
 <div class="pfTotals">${cards.map(([ic,t,v,path,note])=>link('/merchant/'+path,
   '<span>'+icon(ic,19)+esc(t)+'</span><strong>'+esc(v)+'</strong><small>'+esc(note)+'</small>','pfTotal')).join('')}</div>
 </section>
 <section class="pfDeskGrid pfInsights">
  <div class="panel"><div class="row"><h3>Requests by day</h3><small>Last 7 days · IST</small></div>
   <div class="pfWeek">${daily.map(d=>'<div><b>'+d.value+'</b><i style="height:'+d.value*74/peak+'%"></i><small>'+d.day+'</small></div>').join('')}</div>
   ${all.length>=100?'<small>Only the latest 100 requests are included.</small>':''}
  </div>
  <div class="panel pfMix"><h3>Requested print sides</h3>${counterMix(all)}</div>
 </section>`

}
async function recoveryForm(key,b,f){
 if(key==='counterWalkin'&&f.querySelector('.saleLine'))saleTotals(f,b)
 if(key==='counterTrack'&&b.erase&&!confirm('Permanently delete the cloud print files? You cannot reprint them. Your receipt and pickup code will remain.'))return
 if(key==='counterTrack')b.tracking=unpackTrack(b.tracking.trim())
 const result=await api(key,b)
 if(!f.isConnected)return
 if(key==='counterTrack'&&(b.present||b.erase)&&f.closest('.pfTracking')){
  f.closest('.pfTracking > section').innerHTML=counterTracking(result,b.tracking,null,f.closest('.pfTracking > section').orderNumber)+'<small role="status"></small>';return
 }
 if(key==='counterTrack'&&b.cancel&&f.closest('.pfTracking')){f.closest('.pfTracking > section').innerHTML=counterTracking(result,b.tracking,null,f.closest('.pfTracking > section').orderNumber)+'<small role="status"></small>';return}
 if(key==='counterTrack'||key==='counterRequest'){showReceipts([{order:result,tracking:b.tracking,number:result.number}]);window.scrollTo({top:0});return}
 if(key==='staffSetControl'){toast('Control updated');return staffScreen()}
 await sync();render();toast('Counter updated')
}
async function staffControlPanel(el,controls){
 try{const x=controls||await api('staffControls');if(!el.isConnected)return
 const features=x.flags.filter(v=>v.scope==='global')
 const opts=(items)=>items.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('')
 el.innerHTML=box('Operational controls',features.map(v=>row(esc(v.feature.replaceAll('_',' ')),v.enabled?'Enabled':'Disabled')).join('')+form('staffSetControl','<label>Scope<select name="scope">'+opts([['global','All shops'],...x.shops.map(s=>[s.id,s.name])])+'</select></label><label>Feature<select name="feature">'+opts(features.map(v=>[v.feature,v.feature.replaceAll('_',' ')]))+'</select></label><label>Set<select name="enabled"><option value="no">Disable</option><option value="yes">Enable</option></select></label><small>Shop overrides cannot bypass a global restriction. Fraud suspension is a separate restriction. Unapproved financial and dispatch features cannot be enabled.</small>','Save control')+x.flags.filter(v=>v.scope!=='global').map(v=>row(esc(x.shops.find(s=>s.id===v.scope)?.name||v.scope)+' · '+esc(v.feature),v.enabled?'Enabled':'Disabled')).join(''))
 }catch{if(el.isConnected)el.textContent='Controls unavailable. Reload and sign in again.'}
}

function cashHistory(){
 if(!Array.isArray(data.counterOrders))return ''
 const cash=counterData().filter(o=>o.payment==='CASH_RECORDED')
 return box('Cash receipts · latest 100 requests',cash.map(o=>'<article>'+row(o.number?'#'+esc(o.number):esc(o.reference||o.id),money(o.quote.totalPaise))+'<small>'+esc(Number.isFinite(Date.parse(o.cash_received_at))?date(o.cash_received_at):tr('Payment time unavailable'))+'</small>'+(o.number||o.reference?'<details><summary>'+tr('Order ID')+'</summary><code>'+esc(o.id)+'</code></details>':'')+'</article>').join('')||'<p>No recorded cash in these requests.</p>')
}

function counterMix(orders){
 const valid=orders.filter(o=>!['COUNTER_CANCELLED','COUNTER_EXPIRED'].includes(o.state))
 const sides=colour=>valid.reduce((sum,o)=>sum+(o.quote.documents?o.quote[colour?'colourSides':'monoSides']:o.quote.color===colour&&Number.isSafeInteger(o.quote.totalPages)?o.quote.totalPages:0),0)
 const bw=sides(false),colour=sides(true),total=bw+colour
 if(!total)return '<p>Print preferences will appear here when requests arrive.</p>'+link('/merchant/orders','View requests '+icon('ArrowRight',16),'pfInline')
 return '<div class="pfRatio" aria-hidden="true"><i style="width:'+100*bw/total+'%"></i></div>'+row('Black and white',bw)+row('Colour',colour)+'<small>Excludes expired and cancelled requests. These are estimates.</small>'
}

document.addEventListener?.('input',e=>{
 const f=e.target.closest?.('#counterRequest')
 if(!f)return
 const output=f.querySelector('output'),pages=f.elements.pages,copies=f.elements.copies
 const total=Number(pages.value)*Number(copies.value)
 const paise=total*Number(f.elements.color.selectedOptions[0].dataset.unit)
 pages.setCustomValidity('')
 const exceeded=total>Number(pages.max)||paise>Number(output.dataset.max)
 if(exceeded)pages.setCustomValidity('Reduce pages or copies to fit the shop limit.')
 output.textContent=exceeded?'Above shop limit':pages.validity.valid&&copies.validity.valid?money(paise):'Check pages and copies'
})
