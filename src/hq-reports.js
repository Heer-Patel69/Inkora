// Operations reports. All dates are calendar days in India. Amounts remain integer paise.
const Ctabs={Overview:'summary',Partners:'partners',Shops:'directory','Print operations':'orders','Finance & reports':'ledger',Activity:'audit','Website activity':'traffic'}
const Cday=(n=0)=>new Date(Date.now()+19800000-n*86400000).toISOString().slice(0,10)
let filters={from:Cday(6),to:Cday()},reportTimer
const Cpalette=['#007e99','#cd2169','#f7bf14','#213449','#588245','#8057ab','#728391']
function cGrid(head,rows){
 return '<div class="ctable" tabindex="0"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function cMatrix(record){
 const keys='view create edit delete approve reject export assign payments pricing refunds sensitive'.split(' ')
 return cGrid(['Module',...keys],'leads orders catalog finance support procurement delivery commissions'.split(' ').map(mod=>[mod,...keys.map(k=>{
  const right=mod+'.'+k
  return `<input type="checkbox" name="rights" aria-label="${right}" value="${right}" ${record.rights?.includes(right)?'checked':''}>`
 })]))
}
function cPanel(tab){
 const all=['partners','leads','support'].includes(tab),queue=tab==='orders'||tab==='summary'
 const ranges=[1,7,30,90].map(d=>`<button data-days="${d}">${d===1?'Today':d+'d'}</button>`).join('')
 return `<div class="flow cpanel" data-report="${tab}">
 <details class="cfold" ${matchMedia('(min-width:870px)').matches?'open':''}><summary>Filters · ${all?'Search directory':(filters.from||Cday(6))+' to '+(filters.to||Cday())}</summary><div class="cfilters">
 ${all?'':ranges+input('from','From',filters.from||Cday(6),'type="date"')+input('to','Through',filters.to||Cday(),'type="date"')}
 ${['traffic','audit','partners','leads','support'].includes(tab)?'':select('shop','Shop',[['','All shops'],...user.operations.shops.map(x=>[x.id,x.name])],filters.shop)}
 ${tab==='directory'?select('cohort','Shop group',[['','All dates'],['Registered','Registered in range'],['Currently published','Registered in range · published'],['Also received an order','Registered in range · published with order'],['With orders','With orders in range']],filters.cohort):''}
 ${queue||tab==='directory'&&filters.cohort==='With orders'?select('status','Order status',['','Pending','Accepted','Cash_confirmed','Ready','Collected','Expired','Cancelled'].map(x=>[x.toUpperCase(),x.replace('_',' ')||'All statuses']),filters.status)+select('channel','Channel',[['','All channels'],['QR','QR'],['WHATSAPP','WhatsApp'],['WALK_IN','Walk-in orders']],filters.channel):''}
 ${tab==='orders'?select('stage','Print stage',['','Uploaded','Priced','Approved','Print confirmed','Also collected','B&W','Colour','Review','Waiting','Queued','Leased','Submitting','Printed','Cancelled'].map(x=>[x,x||'Any stage']),filters.stage):''}
 ${tab==='summary'||tab==='traffic'?'':input('q','Search',filters.q,'type="search" maxlength="100" placeholder="Name, reference…"')}
 <button class="primary" data-apply>Apply</button><button data-clear>Reset</button></div></details>
 <div class="row"><small data-fresh role="status">Loading records…</small><button data-reload>Update now</button></div>
 <div class="flow" data-body></div></div>`
}
const cMetric=(label,v,note='',go='')=>`<${go?'button data-go="'+go+'"':'article'} class="cmetric"><span>${esc(label)}</span><strong>${esc(v??'—')}</strong><small>${esc(note)}</small></${go?'button':'article'}>`
function cTrend(days,key){
 if(!days.some(d=>d[key]!=null))return '<p>No readings for this period.</p>'
 const peak=Math.max(1,...days.map(d=>d[key]||0))
 const coords=days.map((d,i)=>[days.length===1?300:10+580*i/(days.length-1),130-114*(d[key]||0)/peak])
 const lines=coords.map(([x,y],i)=>days[i][key]==null?'':(i&&days[i-1][key]!=null?'L':'M')+x+' '+y).join(' ')
 return `<svg class="ctrend" role="img" aria-label="Daily ${key}, peak ${Math.max(...days.map(d=>d[key]||0))}. See daily table below." viewBox="0 0 600 145">
 <path d="M10 16H590M10 73H590M10 130H590" stroke="#dce6ee"/>
 <path d="${lines}" fill="none" stroke="#007e99" stroke-width="3"/>${coords.map(([x,y],i)=>days[i][key]==null?'':`<circle ${key==='requests'?'':'data-day="'+days[i].day+'"'} cx="${x}" cy="${y}" r="5" fill="#143047"><title>${days[i].day} · ${days[i][key]}</title></circle>`).join('')}</svg>
 <div class="row"><small>${days[0].day}</small><small>Peak ${Math.max(...days.map(d=>d[key]||0))}</small><small>${days.at(-1).day}</small></div>`
}
function cTraffic(days){
 const intro='<article><h2>Public page requests</h2><p>Counts document requests by route group. Repeat visits and bots can count. No personal identifiers, private routes or session tracking. Missing days have no measurement. Up to 92 days of history.</p>'
 if(!days.length)return intro+'<p>No counters in this period. Check the collection setting or widen the dates.</p></article>'
 const routes=['Home','Shop','City','Pricing','For shops','Other public']
 const series=[]
 for(let d=new Date(days[0].day);d<=new Date(days.at(-1).day);d.setUTCDate(d.getUTCDate()+1)){
  const day=d.toISOString().slice(0,10)
  series.push(days.find(x=>x.day===day)||{day})
 }
 return intro+cTrend(series,'requests')+cGrid(['Day · IST','Requests',...routes],days.map(d=>[d.day,d.requests,...routes.map(k=>d.routes[k]??0)]))+'</article><button data-go="Activity">Inspect signed-in activity</button>'
}
function cSummary(r){
 const days=r.days.slice(r.days.length/2),before=r.days.slice(0,days.length)
 const sum=(key,arr=days)=>arr.reduce((n,d)=>n+(d[key]??0),0)
 const card=(name,k,amount=false)=>{
  const val=v=>amount?money(v):v
  return cMetric(name,val(sum(k)),'Previous '+val(sum(k,before)),k==='orders'||k==='ready'||k==='collected'?'Print operations':'')
 }
 const n=sum('orders'),mix=Object.entries(r.mix||{}),top=r.top||[],s=r.shops,p=r.devices
 let pos=0
 const arcs=mix.map(([,v],i)=>{const start=pos;pos+=100*v/n;return Cpalette[i%Cpalette.length]+' '+start+'% '+pos+'%'}).join(',')
 const bars=(values,max,stage=true)=>values.map(([k,v,id])=>`<button class="cbar" ${id?'data-shop="'+esc(id)+'"':stage?'data-stage="'+esc(k)+'"':'data-go="Shops" data-cohort="'+esc(k)+'"'}><span>${esc(k)}</span><i><i style="width:${100*v/Math.max(max,1)}%"></i></i><b>${v}</b></button>`).join('')
 const peak=Math.max(1,...days.map(d=>(d.received||0)+(d.walkCash||0)+(d.upi||0)))
 const daily=days.map(d=>[`<button data-day="${d.day}">${d.day}</button>`,d.orders,d.requested??'—',d.sides??'—',d.collected,money(d.received||0),money(d.walkCash||0),money(d.upi||0)])
 return `<div class="ctiles">${card('Counter orders','orders')+card('Ready now','ready')+card('Collected','collected')+card('Shop GMV · accepted','booked',true)}</div>
 <div class="ctiles">${card('Counter cash','received',true)+card('Walk-in cash','walkCash',true)+card('Walk-in UPI','upi',true)+card('Needs print review','uncertain')}</div>
 <div class="ccharts"><article><div class="row"><h2>Daily volume</h2><select aria-label="Trend unit" id="cunit"><option value="orders">Orders</option><option value="sides">Confirmed sides</option></select></div><div id="cline">${cTrend(days,'orders')}</div>
 <small>Requested ${sum('requested')} sides · ${days.some(d=>d.sides!=null)?sum('sides')+' confirmed':'no confirmation readings'} · ${sum('walkSides')} walk-in sides reported separately</small></article>
 <article><h2>Order status</h2>${n?`<div class="cmix"><div class="cring" style="background:conic-gradient(${arcs})"><b>${n}</b></div><div>${mix.map(([k,v],i)=>`<button data-status="${esc(k)}"><i style="background:${Cpalette[i%Cpalette.length]}"></i>${esc(k.replaceAll('_',' '))} · ${v}</button>`).join('')}</div></div>`:'<p>No matching orders. Try a wider period or reset filters.</p>'}
 <small>${esc(Object.entries(r.channels||{}).map(([k,v])=>k+' '+v).join(' · '))}</small></article>
 <article><h2>Receipts by day</h2><div class="cstack">${days.map(d=>`<button data-receipts="${d.day}" aria-label="Receipts on ${d.day}" title="${d.day} · ${money((d.received||0)+(d.walkCash||0)+(d.upi||0))}">${['received','walkCash','upi'].map((k,i)=>`<i style="height:${100*(d[k]||0)/peak}%;background:${Cpalette[i]}"></i>`).join('')}</button>`).join('')}</div>
 <small>Blue • counter cash　 Pink • walk-in cash　 Gold • walk-in UPI</small></article>
 <article><h2>Top shops by orders</h2>${top.length?bars(top.map(t=>[t.shop,t.n,t.shop_id]),top[0].n):'<p>No shops with orders in this period.</p>'}</article>
 <article><h2>Uploaded orders</h2>${bars([['Uploaded',sum('uploads')],['Priced',sum('priced')],['Approved',sum('accepted')],['Print confirmed',sum('printed')],['Also collected',sum('picked')]],sum('uploads'))}<small>Approved excludes cancelled and expired requests. Print completion can be shop-confirmed.</small></article>
 <article><h2>New shops in range</h2>${r.cohort?bars([['Registered',r.cohort.registered],['Currently published',r.cohort.published],['Also received an order',r.cohort.ordered]],r.cohort.registered,false):'No cohort returned'}<small>Shop registration cohort · through selected end date. Order status filters do not apply.</small></article>
 <article><h2>Shop network · now</h2>${cGrid(['Registered','Approved','Published','Accepting'],[[s.registered,s.approved,s.published,s.accepting]])}
 <div class="row"><button data-go="Shops" data-cohort="With orders">${r.active} shops with orders in range</button><button data-go="Shop review">Review shops · ${s.pending??'—'} pending</button></div></article><article><h2>Requested sides</h2>${bars([['B&W',sum('mono')],['Colour',sum('colour')]],sum('requested'))}<small>Based on explicit colour splits only. Unclassified sides · ${sum('requested')-sum('mono')-sum('colour')}</small></article></div>
 <div class="ctiles">${cMetric('Agents reporting',p.agents,p.stale+' stale','Shops')+cMetric('Printers online',p.online,p.offline+' offline or stale','Shops')+cMetric('Unanswered cases',r.tickets,'Go to support','Support')+cMetric('Unverified vendors',r.vendors,'All distributors','Distributors')}</div>
 <article><h2>Daily records · IST</h2>${cGrid(['Date','Orders','Requested sides','Confirmed sides','Collected','Counter cash','Walk-in cash','Walk-in UPI'],daily.reverse())}</article>
 <article><h2>How to read these numbers</h2><p>Orders use creation date and current status. Accepted counter GMV uses quoted amounts excluding pending, cancelled and expired requests. Receipts use payment date. Walk-ins come from the sales book and ignore order status and channel. Comparison uses the preceding equal number of calendar days.</p>
 <p>Confirmed sides come from file progress, including partial output. Physical sheets and printer failures are not inferred from duplex settings or jobs under review. Online means an enabled printer reported Idle or Busy within 90 seconds with a fresh service heartbeat. Accepting also requires an eligible route.</p>
 <p>Anonymous document requests are separate from orders. Visitor sessions, trial conversion and subscription sales have no verified event feed. The funnel starts at recorded uploads.</p></article>`
}

const gridKeys={
 support:['topic','from','priority','status','assignee','due','updated'],
 leads:['shop','city','person','source','status','follow_up'],
 partners:['name','email','mobile','city','status','code','availability','referrals','published'],
 directory:['name','email','pin','review','published','accepting','online','referral'],
 orders:['code','shop','created_at','channel','status','phase','queue_name','queue_minutes','requested','confirmed','quoted','paid_at'],
 ledger:['created','shop','kind','amount','reference','purchase'],
 audit:['at','name','current_role','action','subject','status','reason','rows']
}
function cVal(k,v){
 if(v==null)return '—'
 if(typeof v==='boolean')return v?'Yes':'No'
 if(['amount','quoted'].includes(k))return money(v)
 if(/(_at|_seen|^updated|^created|^at$|_until)$/.test(k))return esc(date(v))
 return esc(v)
}
function cFields(obj){
 return '<dl>'+Object.entries(obj).map(([k,v])=>`<dt>${esc(k.replaceAll('_',' '))}</dt><dd>${cVal(k,v)}</dd>`).join('')+'</dl>'
}
function cOpen(title,body){
 const dialog=document.createElement('dialog')
 dialog.className='cdrawer'
 dialog.innerHTML=`<div class="row"><h2>${esc(title)}</h2><button aria-label="Close" data-close>Close ×</button></div><div class="flow">${body}</div>`
 document.body.append(dialog)
 dialog.addEventListener('close',()=>{if(dialog.contains(notice))document.body.append(notice);dialog.remove()})
 dialog.querySelector('[data-close]').onclick=()=>dialog.close()
 dialog.showModal()
 return dialog
}
async function cDrill(tab,id){
 const a=cOpen(tab==='shop'?'Shop details':tab==='partner'?'Partner details':'Order details','Loading…'),body=a.lastElementChild
 try{
  const r=await api('insights',{tab,id})
  if(!a.isConnected)return
  const history=cGrid(['Time · IST','Event'],(r.history||[]).map(h=>[date(h.at),esc(h.event||h.action)]))
  if(tab==='partner'){
   const p=r.partner
   body.innerHTML='<small>Source · Partner application · '+date(p.registered)+' IST · Marketing consent unknown</small>'+partner(p)+history
   body.querySelector('details').open=true
  }else if(tab==='shop'){
   const panels={
    Profile:cFields(r.shop)+'<small>Contact from the registered owner account. Marketing consent unknown.</small>',
    Devices:(r.devices||[]).map(d=>'<article>'+cFields(d)+'</article>').join('')||'No device paired.',
    Operations:`<div class="row"><button data-shop="${esc(id)}">Orders</button><button data-revenue="${esc(id)}">Sales</button></div>`+cFields({stock_movements:r.stock,open_cases:r.tickets,wholesale_requests:r.purchases}),
    Inventory:cGrid(['SKU','Recorded units'],(r.inventory||[]).map(i=>[esc(i.sku),i.balance]))+'<small>First 50 SKUs · recorded movements only.</small>',
    Sales:cFields(r.activity||{})+'<small>All recorded counter orders · amounts in paise</small>',
    Products:Array.isArray(r.products)&&r.products.length?cGrid(['Retail product','Price'],r.products.map(p=>[esc(p.name),money(p.price)])):'No shop product list recorded.',
    Settings:cGrid(['Setting','Global','Shop','Effective'],(r.switches||[]).map(i=>[esc(i.feature),cVal('',i.global),cVal('',i.override),cVal('',i.effective)]))+controls(id),
    History:form('shop_note',hidden('id',id)+input('note','Internal note · no customer or document details','','required minlength="3" maxlength="400"'),'Save internal note')+
     cGrid(['Time · IST','By','Action','Note or reason'],(r.history||[]).map(h=>[date(h.at),esc(h.author),esc(h.action),esc(h.note||h.reason)]))
   }
   body.innerHTML='<div class="row">'+Object.keys(panels).map(k=>'<button data-pane="'+k+'">'+k+'</button>').join('')+'</div><section></section>'
   for(const b of body.querySelectorAll('[data-pane]'))b.onclick=()=>{
    for(const t of body.querySelectorAll('[data-pane]'))t.setAttribute('aria-pressed',t===b)
    body.lastElementChild.innerHTML=panels[b.dataset.pane]
   }
   body.querySelector('[data-pane]').click()
  }else body.innerHTML=`<button data-detail="${esc(r.order.shop_id)}" data-kind="shop">Open shop</button>`+
   (r.order.phase==='review'?'<p>Check the printer and physical output with the shop before confirming. Do not resubmit this job.</p>':'')+
   cFields(r.order)+'<h3>Order events</h3>'+history
 }catch(e){body.textContent=e.message}
}
function cPostings(rows){
 if(!rows?.length)return '<p>No wholesale entries in this period. Try a wider date range.</p>'
 const fields=['receipts','refunds','costs']
 const peak=Math.max(1,...rows.map(d=>d.receipts+d.refunds+d.costs))
 return '<h3>Posted amounts · by transaction day</h3><div class="cstack">'+rows.map(d=>
  '<button data-go="Finance & reports" data-day="'+d.day+'" aria-label="Ledger for '+d.day+'">'+fields.map((key,i)=>'<i style="height:'+100*d[key]/peak+'%;background:'+Cpalette[i]+'"></i>').join('')+'</button>').join('')+
  '</div><small>Blue • receipts　 Pink • refunds　 Gold • costs. Bars show absolute amounts, excluding partner entries.</small>'+
  cGrid(['Date · IST','Receipts','Refunds','Costs'],rows.map(d=>['<button data-go="Finance & reports" data-day="'+d.day+'">'+d.day+'</button>',...fields.map(key=>money(d[key]))]))
}
function cMoney(r){
 const l=r.ledger||{},v=k=>l[k]||0
 const expenses=['Stock','Freight','Packing','Processing','Other'].reduce((a,k)=>a+v(k),0)
 const days=r.days.slice(r.days.length/2)
 const sum=k=>days.reduce((n,d)=>n+(d[k]||0),0)
 const posted=v('Receipt')-v('Refund')-expenses-v('Commission')+v('Reversal')
 const tabs={
  'Wholesale':`<div class="ctiles">${cMetric('Receipts',money(v('Receipt')),'Posted to ledger')+cMetric('Refunds',money(v('Refund')),'Wholesale only')+cMetric('Costs',money(expenses),'Recorded expenses')+cMetric('Recorded movement',money(posted),'Before tax reconciliation')}</div>`+
   cPostings(r.postings)+cGrid(['Expense','Recorded in period'],['Stock','Freight','Packing','Processing','Other'].map(k=>[k,money(v(k))]))+
   '<p>Movement deducts posted refunds, expense entries and net commission accrual. Quotes stay outside the ledger. Net margin is unknown until costs, returns and taxes are reconciled.</p>',
  'Shop sales':`<div class="ctiles">${cMetric('Accepted GMV',money(sum('booked')),'Counter quotes')+cMetric('Counter cash',money(sum('received')),'By payment date')+cMetric('Walk-in cash',money(sum('walkCash')),'Sales book')+cMetric('Walk-in UPI',money(sum('upi')),'Sales book')}</div>
   <p>These amounts belong to shops. Cash can be recorded in a later period than the order.</p><button data-go="Print operations">Inspect orders</button>`,
  'Subscriptions':'<p>No subscription invoice or trial ledger is connected. PrintFlix subscription revenue and trial conversion are unknown. A wholesale membership is not proof of payment.</p>',
  'Gateway':'<p>No verified settlement feed. Gateway receipts, payment fees, GST, refunds and unsettled balances are unavailable. Shop cash is recorded separately.</p>',
  'Partner liabilities':`<div class="ctiles">${cMetric('Commission',money(v('Commission')),'Posted in range')+cMetric('Reversals',money(v('Reversal')),'Posted in range')+cMetric('Payable now',money(r.liability),'All dates · full unpaid entries')+cMetric('Recorded payouts',money(v('Payout')),'Posted in range')}</div><p>Payable excludes holds, refunds and entries with a payout or reversal. Transfers remain paused.</p><button data-go="Commissions">Review commissions</button>`
 }
 return `<article><div class="row">${Object.keys(tabs).map((name,i)=>`<button aria-pressed="${!i}" data-book="${i}">${name}</button>`).join('')}</div>
 ${Object.values(tabs).map((html,i)=>`<section class="flow" data-bookpage="${i}" ${i?'hidden':''}>${html}</section>`).join('')}</article>`
}
function cRecords(tab,r,offset,chosen){
 const keys=gridKeys[tab],rows=r.rows
 const tools=`<div class="row"><b>${r.count} matching records</b>${tab==='support'?'':tab==='leads'?(can('leads.create')?'<button data-newlead>Add lead</button>':''):'<button data-pick>Select page</button><button data-xlsx>Export XLSX</button>'}<span data-count></span>
 <button data-page="${offset-25}" ${offset?'':'disabled'}>Previous</button><span>Page ${1+offset/25}</span><button data-page="${offset+25}" ${offset+25>=r.count?'disabled':''}>Next</button></div>`
 return `<article>${tools}${rows.length?cGrid(['Select',...keys.map(k=>k.replaceAll('_',' '))],rows.map(x=>[
  ['leads','support'].includes(tab)?'':`<input type="checkbox" aria-label="Select ${esc(x.code||x.name||x.id)}" data-id="${esc(x.id)}" ${chosen.has(x.id)?'checked':''}>`,
  ...keys.map((k,i)=>i?cVal(k,x[k]):`<button data-detail="${esc(x.id)}" data-kind="${tab==='partners'?'partner':tab==='directory'?'shop':tab==='orders'?'order':'entry'}">${cVal(k,x[k])}</button>`)
 ])):'<p>No matches. Clear the search or adjust the date range.</p>'}</article>`
}
function cInit(panel){
 const tab=panel.dataset.report,box=panel.querySelector('[data-body]'),note=panel.querySelector('[data-fresh]'),chosen=new Set()
 let offset=0,seq=0,data,used
 const update=()=>{const count=box.querySelector('[data-count]');if(count&&!['leads','support'].includes(tab))count.textContent=chosen.size?chosen.size+' selected · clear to export all':'All filtered'}
 async function load(){
  clearTimeout(reportTimer)
  const id=++seq
  const inputs=Array.from(panel.querySelectorAll('.cfilters [name]'))
  used=Object.fromEntries(inputs.map(el=>[el.name,el.value]))
  filters={from:filters.from||Cday(6),to:filters.to||Cday(),...used}
  if(!matchMedia('(min-width:870px)').matches)panel.querySelector('.cfold').open=false
  if(used.from)panel.querySelector('.cfold summary').textContent='Filters · '+used.from+' to '+used.to
  note.textContent='Refreshing…'
  box.inert=true
  try{
   const r=await api('insights',{tab,...used,offset})
   if(!panel.isConnected||seq!==id)return
   data=r
   if(tab==='traffic')box.innerHTML=cTraffic(r.days)
   else if(tab==='summary')box.innerHTML=cSummary(r)
   else{
    const finance=tab==='ledger'?cMoney(await api('insights',{...used,tab:'summary'})):''
    if(!panel.isConnected||seq!==id)return
    box.innerHTML=finance+cRecords(tab,r,offset,chosen)
   }
   note.textContent='As of '+date(r.asOf)+' IST · '+(tab==='ledger'?'Search filters ledger entries only':tab==='summary'||tab==='orders'?'Refreshes every 60s when idle':'Refresh on demand')
   update()
   if(tab==='orders'||tab==='summary'){
    const tick=()=>{if(!panel.isConnected)return
     if(document.hidden||chosen.size||(panel.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea'))||document.querySelector('dialog')||inputs.some(el=>el.value!==used[el.name]))reportTimer=setTimeout(tick,15000)
     else load()
    }
    reportTimer=setTimeout(tick,60000)
   }
  }catch(e){if(seq===id){note.textContent='Report unavailable. '+e.message;box.innerHTML='<button data-reload>Retry</button>'}}
  finally{if(seq===id)box.inert=false}
 }
 panel.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('.cfilters input'))panel.querySelector('[data-apply]').click()}
 panel.onchange=e=>{
  const t=e.target
  if(t.id==='cunit')panel.querySelector('#cline').innerHTML=cTrend(data.days.slice(data.days.length/2),t.value)
  if(t.dataset.id){if(t.checked)chosen.add(t.dataset.id);else chosen.delete(t.dataset.id);update()}
 }
 panel.onclick=async e=>{
  const b=e.target.closest('button')
  if(!b)return
  const a=b.dataset
  if(a.receipts){
   const d=data.days.find(row=>row.day===a.receipts)
   cOpen('Shop receipts · '+d.day,cGrid(['Payment source','Amount'],[['Counter cash',money(d.received||0)],['Walk-in cash',money(d.walkCash||0)],['Walk-in UPI',money(d.upi||0)]])+'<small>By payment date in India. Walk-ins ignore channel and status filters.</small>')
  }
  if(a.book){
   for(const t of box.querySelectorAll('[data-book]'))t.setAttribute('aria-pressed',t===b)
   for(const p of box.querySelectorAll('[data-bookpage]'))p.hidden=p.dataset.bookpage!==a.book
  }
  if('pick'in a){
   const inputs=[...box.querySelectorAll('[data-id]')],on=inputs.some(t=>!t.checked)
   for(const t of inputs)if(t.checked!==on)t.click()
  }
  if('apply'in a||'clear'in a||'reload'in a||a.days||a.page){
   if('clear'in a){filters={from:Cday(6),to:Cday()};show();return}
   if(a.days){panel.querySelector('[name=from]').value=Cday(Number(a.days)-1);panel.querySelector('[name=to]').value=Cday()}
   const changed=[...panel.querySelectorAll('.cfilters [name]')].some(el=>el.value!==used[el.name])
   if(changed||!a.page)chosen.clear()
   offset=changed?0:Number(a.page||0)
   load()
  }
  if('newlead'in a)cOpen('New lead',lead())
  if(a.kind==='entry'){
   const item=data.rows.find(x=>x.id===a.detail)
   if(tab==='support'){cOpen(item.topic+' · '+item.from,supportDesk(item));return}
   cOpen(tab==='leads'?'Lead details':'Entry details',tab==='leads'?lead(item):cFields(item))
  }
  if('xlsx'in a){
   if([...panel.querySelectorAll('.cfilters [name]')].some(el=>el.value!==used[el.name]))return tell('Apply your changed filters before exporting.')
   const n=chosen.size||data.count
   if(!n||n>1000)return tell('Select 1–1,000 records or narrow the filters.')
   const reason=(prompt('Export '+n+' '+tab+' records? Enter a business reason (5–160 characters). Shop emails stay masked.')||'').trim()
   if(reason.length<5||reason.length>160)return tell('Enter a reason of 5–160 characters.')
   b.disabled=true;b.textContent='Preparing…'
   try{
    const selection={...used,tab,reason,expected:n,ids:chosen.size?[...chosen]:undefined,confirmed:true}
    const {ticket}=await api('prepare',selection)
    if(!ticket||!panel.isConnected)return
    b.textContent='Downloading…'
    const res=await fetch('/api/hq',{method:'POST',headers:{'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify({op:'download',b:{...selection,ticket}})})
    if(!res.ok||!res.headers.get('Content-Type')?.includes('spreadsheetml'))throw Error('Export stopped')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await res.blob());a.download='PrintFlix-'+tab+'.xlsx';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),2000)
   }catch(err){tell('Export stopped. Check filters, sign in with fresh MFA and retry.')}
   finally{b.disabled=false;b.textContent='Export XLSX'}
  }
 }
 load()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button,[data-day]')
 if(!b||!user?.founder)return
 const a=b.dataset
 if(a.kind==='order'||a.kind==='shop'||a.kind==='partner'){b.closest('dialog')?.close();cDrill(a.kind,a.detail)}
 if(a.go||a.day||a.shop||a.status||a.revenue||a.stage){
  b.closest('dialog')?.close()
  filters.q=''
  if(a.day){filters.from=a.day;filters.to=a.day}
  if(a.shop||a.revenue)filters.shop=a.shop||a.revenue
  filters.stage=a.stage||'';filters.cohort=a.cohort||''
  if(a.status)filters.status=a.status
  if(a.go==='Print operations')filters.status=({'Ready now':'READY',Collected:'COLLECTED'})[b.firstElementChild?.textContent]||filters.status
  const target=a.go||(a.revenue?'Overview':'Print operations')
  const nav=[...main.querySelectorAll('nav button')].find(t=>t.dataset.tab===target)
  if(nav){nav.dataset.drill='';nav.click()}
 }
})

// Mount existing editor forms only inside a modal. Keep the original field names and submit handlers.
function cEditors(root){
 const groups=[...root.children].filter(t=>t.matches('details,.purchase'))
 if(!groups.length)return
 const items=groups.map(t=>{
  const summary=t.querySelector('summary')
  const title=summary.textContent
  t.remove()
  summary.remove()
  return {title,t,fields:title.split(' · ')}
 })
 const search=root.querySelector('#findPurchase')||document.createElement('input')
 if(!search.parentNode){
  search.type='search';search.placeholder='Search '+section.toLowerCase();search.setAttribute('aria-label',search.placeholder)
  root.append(search)
 }
 const table=document.createElement('article')
 root.append(table)
 let page=0
 function draw(){
  const hits=items.filter(i=>(i.title+' '+i.t.textContent+' '+[...i.t.querySelectorAll('input[type=email],input[type=tel],[name=phone]')].map(e=>e.value).join(' ')).toLowerCase().includes(search.value.toLowerCase().trim()))
  const slice=hits.slice(page,page+20)
  table.innerHTML=cGrid([section,'Details',''],slice.map(({fields},i)=>[esc(fields[0]),esc(fields.slice(1).join(' · ')),`<button data-open="${i}">Open</button>`]))+`<div class="row"><small>${hits.length} records</small><button data-prev ${page?'':'disabled'}>Previous</button><button data-next ${page+20<hits.length?'disabled':''}>Next</button></div>`
  table.querySelector('[data-prev]').onclick=()=>{page-=20;draw()}
  table.querySelector('[data-next]').onclick=()=>{page+=20;draw()}
  for(const btn of table.querySelectorAll('[data-open]'))btn.onclick=()=>{
   const item=slice[Number(btn.dataset.open)]
   const a=cOpen(item.title,'')
   const body=item.t.cloneNode(true)
   const d=body.matches('details')?body:body.querySelector('details')
   d.open=true
   a.lastElementChild.append(...d.childNodes)
  }
 }
 search.oninput=()=>{page=0;draw()}
 draw()
}


function cTemplates(){
 return '<div class="roleTabs"><div class="row">'+user.templates.map((r,i)=>'<button data-role="'+esc(r.label)+'" aria-pressed="'+(!i)+'">'+esc(r.label)+'</button>').join('')+'</div>'+
 user.templates.map((r,i)=>form('template',hidden('label',r.label)+rights(r),'Save '+esc(r.label)).replace('<form ',i?'<form hidden ':'<form ')).join('')+'</div>'
}

async function securityPanel(root){
 try{
  const {alerts,trend}=await api('overview')
  if(!root.isConnected)return
  const counts=new Map()
  for(const t of trend)if(['limited','denied','failed','challenge'].includes(t.outcome)){
   const key=t.day+' · '+t.route
   counts.set(key,(counts.get(key)||0)+t.total)
  }
  const max=Math.max(1,...counts.values())
  root.innerHTML='<h2>Security activity · 7 days</h2><p>Limited, challenged or unsuccessful requests · IST</p>'+
   ([...counts].map(([k,n])=>'<div class="row"><span>'+esc(k)+'</span><meter max="'+max+'" value="'+n+'"></meter><b>'+n+'</b></div>').join('')||'<p>No flagged requests recorded this week.</p>')+
   '<h2>Recent alerts</h2><p>Latest 50 events. Source labels group related networks.</p>'+
   (alerts.length?'<div class="actions"><button data-close-alert>Resolve selected</button> <button data-reopen-alert>Reopen selected</button></div>':'<p>No alerts to review.</p>')+
   alerts.map(a=>'<label class="row"><input type="checkbox" value="'+esc(a.id)+'"><b>'+esc(a.route)+' · '+esc(a.outcome)+'</b><span>'+esc(a.scope)+' · '+esc(a.severity)+' · '+(a.resolved?'Resolved':'Open')+'</span><small>'+date(a.at)+' · '+esc(a.source)+'</small></label>').join('')
  root.onclick=async e=>{
   const btn=e.target.closest('[data-close-alert],[data-reopen-alert]')
   if(!btn)return
   const ids=[...root.querySelectorAll('input:checked')].map(i=>i.value),resolved=btn.hasAttribute('data-close-alert')
   if(!ids.length)return tell('Select at least one alert.')
   const reason=prompt('Reason for review. Leave out personal details.')
   if(!reason||!confirm((resolved?'Resolve ':'Reopen ')+ids.length+' selected alerts?'))return
   btn.disabled=true
   try{
    const {results}=await api('alerts',{ids,reason,resolved,confirm:true})
    tell(results.filter(r=>r.changed).length+' changed out of '+results.length+'.')
    await securityPanel(root)
   }catch(err){tell(err.message)}finally{btn.disabled=false}
  }
 }catch(err){root.textContent=err.message}
}

async function retailReview(root,page=0){
 root.textContent='Loading listings…'
 try{
  const {rows}=await api('retail',{action:'review',page})
  if(!root.isConnected)return
  root.innerHTML='<p>Merchant listings · '+(page+1)+'</p>'+(!rows.length?'<p>No listings to review.</p>':
   cGrid(['Merchant','Product','Price','Status','Visibility'],rows.slice(0,25).map((x,i)=>[esc(x.merchant),esc(x.name)+' · '+esc(x.sku),money(x.price),esc(x.state),'<button data-visibility="'+i+'">'+(x.blocked?'Restore':'Hide')+'</button>'])))+
   (page?'<button data-shift="-1">Previous</button>':'')+(rows.length>25?'<button data-shift="1">Next</button>':'')
  root.onclick=async e=>{
   const btn=e.target.closest('button')
   if(!btn)return
   if(btn.dataset.shift)return retailReview(root,page+Number(btn.dataset.shift))
   const x=rows[btn.dataset.visibility]
   const reason=prompt((x.blocked?'Restore ':'Hide ')+x.name+'? Give a reason without personal data.')
   if(!reason)return
   btn.disabled=true
   try{
    await api('retail',{action:'moderate',id:x.id,revision:x.revision,blocked:!x.blocked,reason})
    await retailReview(root,page)
   }catch(err){tell(err.message)}finally{btn.disabled=false}
  }
 }catch(err){root.textContent=err.message}
}
