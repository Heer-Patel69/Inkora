// The hosted ledger uses IST calendar days. Estimates, receipts and completed sides
// have different event dates and must never be counted as the same measurement.
let ledgerDays=7
function rangeTotals(days){
 const sum=k=>days.reduce((v,d)=>v+(d[k]||0),0)
 const qr=sum('received'),cash=sum('walk_cash'),upi=sum('walk_upi')
 const walkBW=sum('walk_bw'),walkColour=sum('walk_colour')
 return {qr,cash,upi,total:qr+cash+upi,walkBW,walkColour,bw:sum('bw')+walkBW,colour:sum('colour')+walkColour,
  requests:sum('requests'),paid:sum('paid'),lost:sum('lost'),collected:sum('collected'),walkins:sum('walkins')}
}
function reportCards(cards){
 return '<div class="pfTotals">'+cards.map(([label,value,note,path,ic])=>link('/merchant/'+path,
  '<span>'+icon(ic,18)+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small>','pfTotal')).join('')+'</div>'
}
function counterBanner(s){
 const c=data.orderSettings,r=data.report
 const note=!s.published?'Publish your shop to receive orders':!c?'Check your connection':c.reason==='printer_offline'?'Printer offline · Orders paused':c.available?'Taking Pay at Shop orders':!c.open?'Counter closed':!c.enabled?'Pay at Shop is off':r?.withinHours===false?'Outside opening hours':r?.cashAllowed===false?'Ordering paused by platform':'Orders temporarily unavailable'
 const open=s.published&&c?.available
 return `<div class="pfStatusBar"><div>${icon('Store',23)}<span><b>${note}</b><small>${s.published?s.listed===false?'QR and direct link only':'Public listing':'Private listing'} · ${c?.maxPages?c.maxPages+' sides per order · '+money(c.maxPaise)+' limit':'Check order limits'}</small></span></div>
 <div class="actions">${s.published&&tab==='Overview'?btn('listing:'+(s.listed===false?'show':'hide'),icon(s.listed===false?'Eye':'EyeOff',15)+(s.listed===false?' List publicly':' QR only'),'outline','title="Keep the shop open by link and QR. Anyone with the link can visit."'):''} ${s.published?link('/s/'+encodeURIComponent(s.slug),'Open shop '+icon('ArrowUpRight',16),'outline'):''}
 ${link('/merchant/offline','Record walk-in','outline')}
 ${c?.reason==='printer_offline'?link('/merchant/printers','Check printers','dark'):open?link('/merchant/qr','Share QR','dark'):link(r?.withinHours===false?'/merchant/hours':'/merchant/pricing','Review settings','dark')}</div></div>`
}
function activeQueue(){
 const a=data.report?.active
 if(!a)return ''
 const expired=counterData().filter(o=>o.state==='COUNTER_CASH_CONFIRMED'&&fileTimedOut(o)).length
 const estimate=data.orderSettings?.eta
 return `<section class="queueSummary"><div class="queueHeading"><h3>In the queue now</h3>
 ${expired?link('/merchant/orders',icon('Clock',15)+expired+' paid with expired files · Review history','pfInline queueWarning'):''}
 ${link('/merchant/queue',money(a.due)+' unpaid estimate '+icon('ChevronRight',15),'pfInline')}</div>
 <div class="pfPipeline">${[['Review',a.pending],['Accepted',a.accepted],['Paid · in progress',Math.max(0,a.paid-expired)],['Ready for pickup',a.ready]].map(([name,v])=>link('/merchant/queue','<strong>'+v+'</strong>'+tr(name),'pfStage')).join('')}
 ${pickupClock(estimate,true)}</div></section>`
}
function periodSelector(){
 return '<div class="pfSwitch" role="group" aria-label="'+tr('Report period')+'">'+[1,7,30].map(n=>btn('reportRange:'+n,tr(n===1?'Today':n+' days'),'plain','aria-pressed="'+(ledgerDays===n)+'"')).join('')+'</div>'
}
function reportBody(view){
 const days=data.report.daily.slice(-ledgerDays), t=rangeTotals(days),walk=view==='analytics'
 const bw=walk?t.walkBW:t.bw,col=walk?t.walkColour:t.colour
 const value=d=>(walk?0:(d.received||0))+(d.walk_cash||0)+(d.walk_upi||0)
 const peak=Math.max(1,...days.map(value))
 if(['payments','profit','reports'].includes(view)){
  const title={payments:'Payment breakdown',profit:'Earnings estimate',reports:'Daily report'}[view]
  const toolbar=`<div class="reportHead"><div><h3>${tr(title)}</h3><small>${days[0].day} – ${days.at(-1).day} · IST</small></div>${periodSelector()}${btn('exportReport:'+view,icon('Download',15)+' CSV','outline')+btn('xlsxReport:'+view,'XLSX','outline')}</div>`
  if(view==='profit')return toolbar+`<div class="pfDeskGrid"><div class="incomePaper"><small>Recorded receipts</small><strong>${money(t.total)}</strong>${row('QR cash',money(t.qr))+row('Walk-in sales',money(t.cash+t.upi))}</div>${marginPeriod(t)}</div>`
  if(view==='payments')return toolbar+`<div class="receiptBreakdown">${[['QR cash',t.qr,'QrCode'],['Walk-in cash',t.cash,'Wallet'],['Walk-in UPI',t.upi,'Smartphone'],['Total received',t.total,'IndianRupee']].map(([label,v,ic],index)=>`<article><h4>${icon(ic,17)}${tr(label)}</h4><strong>${money(v)}</strong>${index===3?'<div class="receiptMix" aria-hidden="true">'+[t.qr,t.cash,t.upi].map(value=>'<i style="flex-grow:'+value+'"></i>').join('')+'</div>':'<span aria-hidden="true"><i style="width:'+100*v/Math.max(1,t.total)+'%"></i></span>'}</article>`).join('')}</div><small>Cash and walk-in receipts are collected directly by the shop.</small>`
  const headers=['Date','QR requests','Walk-ins','B&W sides','Colour sides','Collected','Receipts'].map(tr)
  const line=(date,a)=>[date,a.requests,a.walkins,a.bw,a.colour,a.collected,money(a.total)]
  const rows=days.slice().reverse().map(d=>line(d.day,rangeTotals([d])))
  const totals=line(tr('Total'),t)
  const cells=(values,tag)=>'<tr>'+values.map(v=>'<'+tag+'>'+esc(v)+'</'+tag+'>').join('')+'</tr>'
  const compact=values=>'<details><summary><b>'+esc(values[0])+'</b><strong>'+esc(values.at(-1))+'</strong></summary>'+
   values.slice(1,-1).map((v,i)=>row(headers[i+1],v)).join('')+'</details>'
  const prev=data.report.daily.slice(-2*ledgerDays,-ledgerDays)
  const compare=prev.length===ledgerDays?row('Previous '+ledgerDays+' days',money(rangeTotals(prev).total)):'<small>Previous period unavailable.</small>'
  return toolbar+box('Receipt reconciliation',row('Cash · counter and walk-ins',money(t.qr+t.cash))+row('UPI · walk-ins',money(t.upi))+row('Total received',money(t.total))+compare+'<small>Recorded collections only. Online settlements, discounts and gateway fees are unavailable.</small>')+`<div class="dailyLedger" tabindex="0"><table><thead>${cells(headers,'th')}</thead>
  <tbody>${rows.map(r=>cells(r,'td')).join('')}</tbody><tfoot>${cells(totals,'th')}</tfoot></table>
  <div class="compactLedger"><div><b>${headers[0]}</b><b>${headers.at(-1)}</b></div>${compact(totals)+rows.map(compact).join('')}</div></div><small>Receipts use payment dates. Sides count completed walk-ins and QR orders marked ready.</small>`
 }
 const cards=walk?[
  ['Walk-ins',t.walkins,'Completed jobs','analytics','ShoppingBag'],['Cash',money(t.cash),'Walk-ins','payments','Wallet'],
  ['UPI',money(t.upi),'Walk-ins','payments','Smartphone'],['Printed sides',bw+col,bw+' B&W · '+col+' colour','analytics','Printer']
 ]:[
  ['Sales recorded',money(t.total),money(t.qr)+' QR cash','payments','Wallet'],
  ['QR requests',t.requests,t.collected+' collected · '+t.lost+' cancelled or expired','orders','ShoppingBag'],
  ['Walk-ins',t.walkins,money(t.cash+t.upi)+' cash + UPI','analytics','Store'],
  ['Printed sides',bw+col,bw+' B&W · '+col+' colour','profit','Printer']
 ]
 return `<div class="row"><h3>${walk?'Walk-in activity':'Counter activity'}</h3>
 ${periodSelector()}</div>
 ${reportCards(cards)}
 <div class="pfDeskGrid"><section class="panel stack"><div class="row"><h3>${walk?'Walk-in sales':'Sales by day'}</h3>${btn('exportReport:'+view,icon('Download',15)+' CSV','outline')+btn('xlsxReport:'+view,'XLSX','outline')}</div>
 <small>${days[0].day} – ${days.at(-1).day} · IST</small>
 <div class="pfChart" ${days.some(value)?'':'hidden'}>${days.map(d=>`<div title="${d.day} · ${money(value(d))}"><i style="height:${100*value(d)/peak}%"></i></div>`).join('')}</div>
 ${!days.some(value)?'<small>No receipts recorded in this period.</small>':''}
 <details><summary>Daily breakdown</summary>${days.slice().reverse().map(d=>row(d.day,money(value(d)))).join('')}</details>
 </section><section class="panel stack"><h3>Receipts</h3>
 ${walk?'':row('QR cash · '+t.paid+' paid',money(t.qr))}${row('Walk-in cash',money(t.cash))}${row('Walk-in UPI',money(t.upi))}
 ${row('Total received',money(walk?t.cash+t.upi:t.total))}
 <small>Receipts use payment dates. Sides count completed walk-ins${walk?'':' and QR orders marked ready'}. Printer meters are separate.</small></section></div>
 ${view==='overview'?requestTrends(days):''}`
}
function requestTrends(days){
 const peak=Math.max(1,...days.map(d=>d.requests||0))
 const bars=days.map(d=>`<div title="${d.day} · ${d.requests||0} requests"><i style="height:${100*(d.requests||0)/peak}%"></i></div>`).join('')
 const names=days.map(d=>d.day.slice(5).split('-').reverse().join('/'))
 return `<div class="pfDeskGrid"><section class="panel stack"><div class="row"><h3>Requests by day</h3><small>${names[0]} – ${names.at(-1)} · IST</small></div>
 ${days.some(d=>d.requests)?'<div class="pfChart">'+bars+'</div><details><summary>Daily request counts</summary>'+days.map(d=>row(d.day,d.requests||0)).join('')+'</details>':'<p>No QR requests for this period.</p>'+link('/merchant/qr','Open shop QR','outline')}
 </section><section class="panel stack pfMix"><h3>Requested print sides</h3><small>Latest 100 requests · all dates</small>${Array.isArray(data.counterOrders)?counterMix(counterData()):'Requests unavailable'}</section></div>`
}
function reportPanel(view){
 return data.report?.daily?.length?'<section id="pfReport" class="stack" data-view="'+view+'">'+reportBody(view)+'</section>':
  '<div class="row">Daily totals unavailable. '+btn('refreshState','Retry','outline')+'</div>'+(view==='analytics'?'':counterSummary())
}
function exportReport(view,excel=false){
 const fields=['day','walkins','walk_bw','walk_colour','walk_cash','walk_upi']
 if(view!=='analytics')fields.push('requests','collected','lost','paid','received','bw','colour')
 const days=data.report.daily.slice(-ledgerDays)
 if(excel)return pfSaveWorkbook(view+'-'+ledgerDays+'d',days.map(d=>Object.fromEntries(fields.map(k=>[['received','walk_cash','walk_upi'].includes(k)?k+'_paise':k,d[k]]))))
 const rows=days.map(d=>fields.map(k=>d[k]).join(','))
 const csv=[fields.map(k=>['received','walk_cash','walk_upi'].includes(k)?k+'_paise':k).join(','),...rows].join('\r\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
 a.download='PrintFlix-'+view+'-'+ledgerDays+'d.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function walkinForm(){
 const count='type="number" min="0" max="100000" step="1" required'
 return '<details class="panel walkDrawer"><summary>'+icon('Plus',18)+' Record a walk-in</summary>'+form('counterWalkin','<input type="hidden" name="event" value="'+crypto.randomUUID()+'">'+
  '<div class="two">'+field('B&W sides','mono',0,count)+field('Colour sides','colour',0,count)+'</div>'+
  field('Total received (₹)','amount','','type="number" min="0.01" step="0.01" max="1000000" required')+
  '<label>Received by<select name="method"><option value="cash">Cash</option><option value="upi">UPI</option></select></label>'+
  '<label class="check"><input type="checkbox" name="confirm" value="yes" required>I received payment for this completed walk-in. It is separate from QR orders.</label>','Save walk-in')+'</details>'
}
function walkinHistory(){
 const list=data.report?.walkins
 return box('Recent walk-ins',!list?'Records unavailable. '+btn('refreshState','Retry','outline'):!list.length?'<p>No walk-ins recorded yet.</p>':list.map(w=>'<article>'+row(esc(date(w.created_at)),money(w.amount_paise))+'<small>'+w.mono+' B&W · '+w.colour+' colour · '+esc(w.method.toUpperCase())+'</small></article>').join('')+'<small>Latest 100 entries, all dates.</small>'||'')
}
function marginPeriod(t){
 return box('Estimate earnings for this period',`<div class="pfCalc" data-receipts="${t.total}">${field('Costs incurred in this period (₹)','expenses','','type="number" min="0" step="0.01" required')}<output aria-live="polite">Enter paper, ink and other costs.</output></div><small>Recorded receipts minus costs. Payments and print completion can fall on different dates.</small>`)
}
function couponPreview(s){
 return box('Test a discount',`<div class="pfCalc" data-unit="${Number(s.bw)}" data-colour="${Number(s.color)}"><div class="two">${field('B&W sides','mono',10,'type="number" min="0" max="10000" required')}${field('Colour sides','colour',0,'type="number" min="0" max="10000" required')}</div>
 ${field('Discount (%)','discount',0,'type="number" min="0" max="100" step="0.01" required')}<output aria-live="polite">Listed price ${money(10*s.bw)}</output></div><small>Preview only. Publishing coupons and applying discounts to orders are unavailable.</small>`)
}
document.addEventListener?.('input',e=>{
 const area=e.target.closest?.('.pfCalc')
 if(!area)return
 const out=area.querySelector('output')
 if(area.querySelector('input:invalid')){out.textContent='Check your values';return}
 const num=k=>Number(area.querySelector('[name="'+k+'"]').value)
 if(area.dataset.receipts!==undefined){out.textContent=tr('Estimated earnings')+' '+money(Number(area.dataset.receipts)-Math.round(num('expenses')*100));return}
 const price=num('mono')*area.dataset.unit+num('colour')*area.dataset.colour
 const discount=Math.round(price*num('discount')/100)
 out.textContent=money(price)+' − '+money(discount)+' = '+money(price-discount)
})
function ordersToolbar(active){
 const states=Object.entries(counterStates).slice(0,active?4:undefined)
 return `<div class="pfOrderFilter"><label>Order ID<input type="search" placeholder="Search by ID"></label><label>Status<select><option value="">All statuses</option>${states.map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')}</select></label><small aria-live="polite"></small></div>`
}
function applyOrderFilter(e){
 const area=e.target.closest?.('.pfOrderFilter')
 if(!area)return
 const q=area.querySelector('input').value.trim().toLowerCase(),state=area.querySelector('select').value
 let count=0
 area.closest('section').querySelectorAll('.pfCounterRow').forEach(el=>{
  el.hidden=!!((state&&el.dataset.state!==state)||!el.dataset.order.toLowerCase().includes(q))
  if(!el.hidden)count++
 })
 area.querySelector('small').textContent=count+' '+tr('matching orders')
}
document.addEventListener?.('input',applyOrderFilter)
document.addEventListener?.('change',applyOrderFilter)
function shopTools(section,s,products){
 const pc='<div id="pcList" class="stack" aria-live="polite">Checking connection…</div>'
 switch(section){
 case 'subscription':return membershipDesk(s,pc)
 case 'team':return box('Account access',row(esc(s.name),esc(data.shopRole||'Owner'))+row('Shop created',data.report?.created?date(data.report.created):'Unavailable')+row('Staff invitations','Paused')+link('/merchant/settings','Manage shop settings','outline'))+box('Device access',pc+link('/merchant/devices','Pair a PC','outline'))
 case 'kyc':{
  const k=data.report?.kyc
  return box('Verification status',row('Shop',esc(s.name))+row('KYC',data.report?esc(k?.status||'No record'):'Unavailable')+(k?.verified?row('Verified',date(k.verified)):'')+row('Payout approval',data.report?(k?.payoutEnabled?'Approved':'Inactive'):'Unavailable')+row('Pay at Shop',data.orderSettings?.available?'Taking requests':'Check settings')+'<p>You can accept counter requests without KYC. Identity uploads and bank transfers are paused.</p>'+link('/merchant/payments','View receipts','dark')+link('/settlement-policy','Payout policy','outline'))+bankPanel()
 }
 case 'whatsapp':{
  const message=s.name+' · A4 B&W '+money(s.bw)+', colour '+money(s.color)+' per side. Check our hours and order availability at https://printflix.in/s/'+s.slug
  return box('Share your shop',row('Automatic messages',data.report?.whatsapp?'Check connection':'Off')+(s.published?'<blockquote>'+esc(message)+'</blockquote><a class="dark" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text='+encodeURIComponent(message)+'">Share via WhatsApp</a>':link('/merchant/pricing','Publish to share your shop','outline'))+'<small>Sharing opens WhatsApp. You choose the recipient and send the message.</small>'+link('/merchant/qr','Get a QR poster','outline'))
 }
 case 'support':return box('Shop support',row('Shop reference',esc(s.slug))+row('Listing',s.published?'Published':'Private')+link('/contact','Contact support','dark')+link('/help','Help centre','outline')+link('/merchant/devices','Check PC connection','outline')+link('/download','Download Windows setup','outline'))
 case 'products':case 'inventory':{
  const stock=data.stock||[],prices=products.map(p=>p.price)
  const empty=stock.filter(x=>x.units<=0)
  return (empty.length?box('Restock needed',empty.map(x=>row(esc(x.sku),'Out of stock')).join('')+'<small>Based on recorded stock. Check physical units before reordering.</small>'):'')+reportCards([['Stock items',stock.length,'Tracked supplies','inventory','Package'],['Out of stock',stock.filter(x=>x.units<=0).length,'At zero or below','inventory','Layers'],['Products',products.length,'On your price list','products','ShoppingBag'],['Lowest price',prices.length?money(Math.min(...prices)):'—','Products only','products','Tag']])
 }
 }
 return ''
}
// A public request may arrive without a paired PC or a live socket.
let inboxTimer
function watchInbox(section,s){
 clearInterval(inboxTimer)
 if(!['overview','orders','queue','sales','cash','online','reports','offline','payments','profit'].includes(section))return
 const dash=$('#dash')
 let checking=false
 const timer=inboxTimer=setInterval(async()=>{
  if(!dash.isConnected){clearInterval(timer);return}
  if(document.hidden||busy||dialog.open||checking)return
  checking=true
  try{
   const latest=await api('counterInbox')
   if(!dash.isConnected||busy||dialog.open||latest.tenant!==s.tenant)return
   if(JSON.stringify(latest.counterOrders)===JSON.stringify(data.counterOrders)&&JSON.stringify(latest.report)===JSON.stringify(data.report)&&JSON.stringify(latest.orderSettings)===JSON.stringify(data.orderSettings))return
   if(dash.querySelector('input:focus,select:focus,textarea:focus')||Array.from(dash.querySelectorAll('input,select')).some(i=>i.tagName==='SELECT'?i.selectedIndex>0:i.type==='checkbox'?i.checked!==i.defaultChecked:i.value!==i.defaultValue)){
    if(!dash.querySelector('.pfUpdate'))dash.querySelector('.pfDeskTitle').insertAdjacentHTML('afterend',btn('refreshState','New activity · Refresh when finished editing','dark pfUpdate'))
    return
   }
   const y=dash.scrollTop
   Object.assign(data,latest);render();$('#dash').scrollTop=y
  }catch{if(dash.isConnected&&!dash.querySelector('.pfUpdate'))dash.querySelector('.pfDeskTitle').insertAdjacentHTML('afterend',btn('refreshState','Live update failed · Retry','outline pfUpdate'))}
  finally{checking=false}
 },['orders','queue','cash'].includes(section)?10000:30000)
}

function bankPanel(){
 return `<section class="panel stack bankPanel"><h3>${icon('Landmark',21)} Payout account</h3>
 <p>Bank transfers are paused. Check the format on this device only. Nothing is saved, sent or verified with a bank.</p>
 <details><summary>Check bank details</summary><div class="bankFields">
 <label>Account holder name<input autocomplete="off" maxlength="100" required pattern=".*\\S.*"></label>
 <label>Bank name<input autocomplete="off" maxlength="100" required pattern=".*\\S.*"></label>
 <label>Account number<input type="password" autocomplete="new-password" inputmode="numeric" required maxlength="24" pattern="[0-9]+"></label>
 <label>IFSC code<input autocomplete="off" required maxlength="11" pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" placeholder="ABCD0123456"></label></div>
 <div class="actions"><button type="button" data-bank="check" class="dark">Check format</button><button type="button" data-bank="clear" class="outline">Clear</button><output role="status"></output></div></details></section>`
}
document.addEventListener?.('click',e=>{
 const control=e.target.closest?.('[data-bank]')
 if(!control)return
 const panel=control.closest('.bankPanel'),inputs=Array.from(panel.querySelectorAll('input')),output=panel.querySelector('output')
 output.textContent=''
 if(control.dataset.bank==='clear')inputs.forEach(i=>i.value='')
 else if(inputs.every(i=>i.reportValidity()))output.textContent=tr('Format checked locally. Account not verified.')
})
document.addEventListener?.('input',e=>{
 const panel=e.target.closest?.('.bankPanel')
 if(panel)panel.querySelector('output').textContent=''
})
