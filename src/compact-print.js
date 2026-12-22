// Compact print flow shares the desktop draft, quote and order actions.
const compactPrint=()=>typeof matchMedia==='function'&&matchMedia('(max-width: 700px)').matches
let activePrintFile=''
const printThumbs=new WeakMap(),printSources=new WeakMap()
async function firstPageImage(file){
 if(file.image&&file.url)return file.url
 if(!printThumbs.has(file))printThumbs.set(file,(async()=>{
  // PDF.js 5.6.205, served locally with its worker and Apache license.
  const pdf=await import('/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs'
  const original=printSources.get(file)
  const response=original?new Response(original):await appFetch('/api/proof',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({id:file.id})})
  if(!response.ok)throw Error('Preview unavailable')
  const task=pdf.getDocument({data:await response.arrayBuffer(),isEvalSupported:false,useWasm:false})
  try{
   const doc=await task.promise,page=await doc.getPage(1)
   const raw=page.getViewport({scale:1}),viewport=page.getViewport({scale:660/Math.max(raw.width,raw.height)})
   const canvas=document.createElement('canvas')
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
   return canvas.toDataURL('image/jpeg',.88)
  }finally{await task.destroy()}
 })())
 return printThumbs.get(file)
}
function fillPrintThumbs(){
 const files=new Map(groups.flatMap(g=>g.files.map(f=>[f.id,f])))
 for(const node of $$('[data-print-thumb]')){
  const f=files.get(node.dataset.printThumb)
  if(!f)continue
  firstPageImage(f).then(url=>{
   if(!node.isConnected)return
   const img=new Image()
   img.alt='First page of '+f.name;img.src=url
   node.replaceChildren(img)
  }).catch(()=>{printThumbs.delete(f)})
 }
}
const printThumb=f=>`<span class="pfThumb" data-print-thumb="${esc(f.id)}">${icon('FileText',36)}<small>${f.pages} ${tr('pages')}</small></span>`
const compactHeader=(back,title,sub,action='')=>`<div class="pfTop">${back}<div><h2>${tr(title)}</h2><small>${esc(sub)}</small></div>${action}</div>`
function compactGroups(){
 const files=groups.flatMap((g,i)=>g.files.map((f,j)=>({g,i,f,j})))
 const pos=Math.max(0,files.findIndex(v=>v.f.id===activePrintFile))
 const {g,i,f,j}=files[pos]
 activePrintFile=f.id
 const picker=(caption,idx)=>`<label class="pfAdd">${icon('Plus',16)} ${caption}<input type="file" class="pfSr" data-upload="${idx}" multiple accept=".pdf,.png,.jpg,.jpeg"></label>`
 const jump=(offset,arrow)=>btn('printFile:'+files[(pos+offset+files.length)%files.length].f.id,icon(arrow),'plain','aria-label="'+(offset>0?'Next document':'Previous document')+'"')
 const back=btn('checkoutStep:options',icon('ChevronLeft'),'plain','aria-label="Edit documents"')
 if(step==='summary'){
  return compactHeader(back,'Checkout',selected.name+' · '+selected.address)+
   groups.map((group,index)=>`<section class="pfCard">${group.files.map((file,k)=>`<div class="pfItem">
    ${printThumb(file)}<div><strong>${esc(file.name)}</strong><small>A4 · ${tr(group.mode)} · ${count(file.range,file.pages)} ${tr('pages')} × ${group.copies}</small>
    <small>${tr(group.duplex?'Double-sided':'Single-sided')} · ${tr(group.orientation||'Portrait')}${layoutText(group)}</small></div>
    <div>${btn('printFile:'+file.id,tr('Edit'),'outline')}${btn('Trash2:'+index+':'+k,tr('Remove'),'plain')}</div></div>`).join('')}
    </section>`).join('')+picker('Add more items','new')+merchSliderHtml()+'<section class="pfCard">'+orderPreferences()+'</section>'
 }
 const rate=g.duplex&&selected.duplex||selected
 const range=f.selection||(f.range?'Range':'All')
 return compactHeader(link('/shops',icon('ChevronLeft')+'<span class="pfSr">Shops</span>','plain'),'Print documents',selected.name,picker('Add',i))+
 `<section data-group="${i}" class="pfSettings">
   <div class="pfPreview">
    ${files.length>1?jump(-1,'ChevronLeft'):''}
    ${btn(f.url?'Eye:'+i+':'+j:'proof:'+i+':'+j,printThumb(f),'pfSheet','aria-label="Preview document"')}
    ${files.length>1?jump(1,'ChevronRight'):''}
   </div>
   <div class="pfCaption"><b>${pos+1} / ${files.length}</b><strong>${esc(f.name)}</strong>${btn('Trash2:'+i+':'+j,icon('Trash2',17),'plain','aria-label="Remove file"')}</div>
   <section class="pfCard">
    <div class="row"><div><strong>Number of copies</strong><small>A4 · ${f.pages} ${tr('pages')}${g.files.length>1?' · Shared by '+g.files.length+' files':''}</small></div>
    <div class="qty">${btn('amount:'+i+':-1',icon('Minus',16),'','aria-label="Fewer copies"')}<input aria-label="Copies" type="number" inputmode="numeric" min="1" max="999" data-prop="copies" value="${esc(g.copies)}">${btn('amount:'+i+':1',icon('Plus',16),'','aria-label="More copies"')}</div></div>
    <div data-file="${j}">
     <div class="row">${btn('pages:'+i+':'+j+':'+(range==='All'?2:0),'<i>'+(range==='All'?icon('Check',14):'')+'</i>Print entire document','pfToggle','aria-pressed="'+(range==='All')+'"')}${btn('pages:'+i+':'+j+':2','Edit pages','plain')}</div>
     ${range!=='All'||g.mode==='Custom'?pageControls({...f,selection:range},g,i,j):''}
    </div>
    ${btn('sideChoice:'+i+':'+(g.duplex?0:1),'<i>'+(g.duplex?icon('Check',14):'')+'</i>'+tr('Double-sided')+(selected.duplex?'':' · Unavailable'),'pfToggle','aria-pressed="'+!!g.duplex+'" '+(selected.duplex?'':'disabled'))}
   </section>
   <section class="pfCard">
    <strong>Select print colour</strong><div class="choices">${['B&W','Colour','Custom'].map((m,k)=>pressOption('modeChoice:'+i+':'+k,m,g.mode===m,k===2?'By page':money(k?rate.color:rate.bw)+'/page','<i class="disc d'+k+'"></i>',k&&!selected.colour?'disabled':'')).join('')}</div>
    <strong>Orientation</strong><div class="choices">${['Portrait','Landscape'].map((v,k)=>pressOption('rotatePage:'+i+':'+k,v,g.orientation===v)).join('')}</div>
    ${savedPrintPref()?btn('applySavedPref:'+i,'Use saved settings','plain'):''}
   </section>
   ${layoutChoices(g,i)}
   <div class="pfCard"><label>Print group<input data-prop="name" maxlength="80" value="${esc(g.name)}"></label>
   ${g.files.length>1?'<div class="row">'+btn('ArrowUp:'+i+':'+j,'Move earlier','outline',j?'':'disabled')+btn('ArrowDown:'+i+':'+j,'Move later','outline',j+1<g.files.length?'':'disabled')+'</div>':''}
   ${picker('Add with separate settings','new')}</div>
 </section>`
}
function compactQuote({ok,grandTotal,review,isManual,totalPlacements,physicalSheets}){
 const q=$('#quote')
 q.querySelector('h2').textContent=review?'Bill details':'Price breakdown'
 q.querySelector('p').textContent=totalPlacements+' printed pages · '+physicalSheets+' sheets'
 const submit=q.querySelector(':scope > .dark')
 if(review&&!data.checkoutEnabled){submit.remove();const message=document.createElement('p');message.className='saBanner';message.textContent='Estimate only. Customer checkout is paused.';q.append(message);return}
 submit.textContent=review?(isManual?'Send for approval':'Reserve & pay'):'Add to cart'
 const bar=document.createElement('div')
 bar.className='pfBottom'
 bar.innerHTML='<div><small>'+(review?'Grand total':'Total price')+'</small><strong>'+(ok?money(grandTotal):'Check pages')+'</strong></div>'+(review?'':btn('priceInfo','Breakdown','plain'))
 bar.append(submit)
 q.append(bar)
}
function compactOrder(o,s,details){
 const pay=data.checkoutEnabled&&['Reserved','Approved'].includes(o.status),pending=o.status==='PendingReview'
 const heading={PendingReview:'Waiting for confirmation',Reserved:'Confirm your order',Approved:'Approved by shop',Queued:'In the print queue',Printing:'Printing your order',Ready:'Ready for pickup',Collected:'Order collected',ReviewExpired:'Review expired'}[o.status]||o.status
 const hint=pending?'The shop will review your order before payment.':pay?'Reserved until '+date(o.expires):o.status==='Ready'?'Collect by '+date(o.deadline):o.code?'Demo order · Your status updates automatically.':o.reason||''
 const phone=s.whatsapp?.waUrl?.match(/^https:\/\/wa\.me\/(\d{8,15})$/)?.[1]
 const address=[s.address,s.pin].filter(Boolean).join(', ')
 const locationLink=hasPoint(s)?externalMap(s):'<a class="maplink" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/search?query='+encodeURIComponent(address)+'">'+icon('Navigation',16)+' Find shop</a>'
 const expanded=$('.pfOrder details')?.open
 main.innerHTML='<div class="pfOrder">'+compactHeader(link('/orders',icon('ChevronLeft')+'<span class="pfSr">My orders</span>','plain'),'Order status',s.name,btn('ticket:'+o.id,icon('CircleHelp'),'plain','aria-label="Get help"'))+
 `${printProgress(o.status)||`<section class="pfStatus"><div class="cmykDots"><i></i><i></i><i></i><i></i></div><h2>${esc(heading)}</h2><p>${esc(hint)}</p></section>`}
 <section class="pfCard">
  <div class="row"><div><small>Order ID</small><strong>#${esc(o.displayNumber||o.id)}</strong></div><div><small>Total amount</small><strong>${money(o.amount)}</strong></div></div>
  <div class="pfPickup"><div><strong>${esc(s.name)}</strong>${locationLink}${phone?'<a class="outline" target="_blank" href="tel:+'+phone+'">'+icon('Phone',15)+' Call print shop</a>':btn('ticket:'+o.id,'Contact shop')}</div>
   ${o.code?'<div><img alt="Pickup QR" width="108" height="108" src="/pickup-qr/'+encodeURIComponent(o.id)+'"><small>Pickup code</small><b>'+esc(o.code)+'</b></div>':''}</div>
  <p>${esc(address)}</p>
  <div class="row">${btn('copyPickup:'+o.id,'Copy address')}${hasPoint(s)?btn('copyPickup:'+o.id+':map','Copy location'):''}</div>
 </section>
 ${pay?btn('pay:'+o.id,tr('Pay')+' '+money(o.amount)+' · Demo','dark'):''}
 ${pay||pending||o.status==='Queued'?btn('cancel:'+o.id,'Cancel order','outline'):''}
 <details class="pfCard" ${expanded?'open':''}><summary>View order details</summary>${details}</details>
 ${tickets(data.tickets.filter(t=>t.order===o.id))}</div>`
}
if(typeof matchMedia==='function')matchMedia('(max-width: 700px)').addEventListener?.('change',()=>{
 if($('#shopBody')&&groups.some(g=>g.files.length))drawGroups()
 else if(path?.startsWith('/orders/'))orders(path.split('/')[2])
})

const printStages=['Placed','Queued','Printing','Ready','Collected']
function printProgress(state){
 const n=printStages.indexOf(state)
 if(n<0)return ''
 const title=['Order placed','Your order is in the queue','Your order is printing','Ready for pickup','Order collected'][n]
 const hint=['The shop has received your order.','We’ll update this screen when printing starts.','Wait for the pickup confirmation before heading over.','Show your pickup code at the counter.','Thanks for printing with us.'][n]
 return `<section class="printProgress phase${n}" aria-live="polite"><div class="pfScene" aria-hidden="true">${stageDrawing(n)}</div><small>STEP 0${n+1} / 05</small>
 <h2>${title}</h2><p>${hint}</p><ol>${printStages.map((s,j)=>'<li '+(n===j?'aria-current="step"':'')+' class="'+(j<=n?'reached':'')+'"><i>'+(j<n?icon('Check',13):'')+'</i>'+s+'</li>').join('')}</ol></section>`
}
function orderExampleBody(n){
 return printProgress(printStages[n])+box('Sample order details',row('Document','Class notes.pdf')+row('Print settings','A4 · B&W · 1 copy')+row('Pages','8')+'<div class="actions">'+btn('sampleStep:'+Math.max(0,n-1),'Previous','outline',n===0?'disabled':'')+btn('sampleStep:'+((n+1)%5),n===4?'Replay':'Next stage','dark')+'</div>')
}

function stageDrawing(n){
 const page='<rect width="72" height="91" rx="5" fill="white"/><path stroke-width="5" d="M11 17h29"/><path stroke="#c1d4df" d="M11 29h49M11 36h36M11 79h37"/><path fill="#01c9ea" stroke="none" d="M11 69V45h50v24z"/><circle cx="50" cy="53" r="6" fill="#ffdb32" stroke="none"/><path d="M11 69l17-20 19 20" fill="#fa4489" stroke="none"/>'
 const sheet=(x,y,a=0)=>'<g transform="translate('+x+' '+y+') rotate('+a+' 36 45)">'+page+'</g>'
 const tick='<circle cx="153" cy="89" r="21" fill="#65edc6"/><path d="M143 89l7 7 14-15" stroke-width="5"/>'
 const art=[
  sheet(78,20,-8)+'<g class="pressStamp">'+tick+'</g>',
  sheet(49,23,-13)+sheet(84,17)+'<g class="pressShuffle">'+sheet(119,24,13)+'</g>',
  '<rect x="53" y="29" width="134" height="70" rx="10" fill="#17243a"/>'+sheet(84,7)+'<rect x="42" y="39" width="156" height="58" rx="13" fill="#fff"/><path d="M43 67h154v17q0 12-12 12H55q-12 0-12-12Z" fill="#b3f0fa"/><circle cx="179" cy="53" r="4" fill="#50deb4"/><path d="M58 53h20" stroke-width="5"/><rect x="71" y="74" width="98" height="13" rx="6" fill="#132339"/><g class="pressFeed"><path d="M80 81h80l7 39H73Z" fill="white"/><path stroke="#00bedf" stroke-width="12" d="M91 94h57"/><path stroke="#ff3787" stroke-width="12" d="M111 94h37"/><path stroke="#ffda20" stroke-width="12" d="M130 94h18"/><path d="M86 109h44m6 0h16"/></g><path d="M77 80h86" stroke-width="5"/>',
  '<path fill="#ffce36" d="M54 43h132v69H54z"/><g class="pressLift">'+sheet(83,14,-5)+'</g><path fill="#ffe483" d="M54 49l66 33 66-33v63H54z"/>'+tick,
  '<g class="pressStamp"><rect x="72" y="41" width="96" height="75" rx="9" fill="#ff77b2"/><path d="M99 51V33a21 21 0 0 1 42 0v18" stroke-width="5"/>'+tick+'</g>',
  '<path d="M70 80a23 23 0 0 1 0-46 39 39 0 0 1 74-3 25 25 0 1 1 18 49Z" fill="#b6f5ff"/><g class="pressLift">'+sheet(83,32)+'<circle cx="152" cy="63" r="22" fill="#ffdc38"/><path d="M152 74V51m-10 10 10-10 10 10" stroke-width="5"/></g>',
  sheet(74,17,-4)+'<g class="pressShuffle"><circle cx="151" cy="76" r="23" fill="#b6f5ff" fill-opacity=".8"/><path d="M168 94l17 17" stroke-width="9"/></g>'
 ]
 return '<svg class="pressArt" aria-hidden="true" viewBox="0 0 240 140" width="240" height="140" stroke="#132339" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><ellipse cx="120" cy="126" rx="77" ry="6" stroke="none" fill="#11263d22"/><path d="M24 48h12m-6-6v12m171 39h12m-6-6v12" stroke="#0086a6"/><circle cx="202" cy="23" r="6" fill="#ff528c"/>'+art[n]+'</svg>'
}
