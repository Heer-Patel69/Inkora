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
 return `<section class="printProgress phase${n}" aria-live="polite"><div class="printMotion">${icon(['ClipboardCheck','Clock','Printer','PackageCheck','CheckCheck'][n],36)}</div>
 <h2>${title}</h2><p>${hint}</p><ol>${printStages.map((s,j)=>'<li '+(n===j?'aria-current="step"':'')+' class="'+(j<=n?'reached':'')+'"><i>'+(j<n?icon('Check',13):'')+'</i>'+s+'</li>').join('')}</ol></section>`
}
function orderExampleBody(n){
 return printProgress(printStages[n])+box('Sample order details',row('Document','Class notes.pdf')+row('Print settings','A4 · B&W · 1 copy')+row('Pages','8')+'<div class="actions">'+btn('sampleStep:'+Math.max(0,n-1),'Previous','outline',n===0?'disabled':'')+btn('sampleStep:'+((n+1)%5),n===4?'Replay':'Next stage','dark')+'</div>')
}
