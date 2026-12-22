// Local previews. No files, tracking credentials or document names in browser storage.
function pageList(spec,n){
 if(!spec.trim())return Array.from({length:n},(_,i)=>i+1)
 const list=new Set()
 for(const chunk of spec.split(',')){
  const m=chunk.trim().match(/^(\d+)(?:-(\d+))?$/)
  if(!m)return []
  const start=+m[1],end=Number(m[2]||start)
  if(start<1||end<start||end>n)return []
  for(let i=start;i<=end;i++)list.add(i)
 }
 return [...list]
}
function documentQuote(items,shop){
 let total=0,sides=0,pages=0
 for(const item of items){
  if(item.mode==='range'&&!item.range.trim())return null
  const selected=pageList(item.range,item.pages).length
  if(!selected||!Number.isInteger(item.copies)||item.copies<1||item.copies>20)return null
  pages+=selected;sides+=selected*item.copies
  total+=selected*item.copies*(item.colour?shop.color:shop.bw)
 }
 return pages>100||sides>shop.ordering.maxPages||total>shop.ordering.maxPaise?null:{total,sides}
}
function releaseDraft(d){
 if(!d)return
 d.preview?.disconnect()
 const tasks=d.items.map(i=>{i.image?.close();return i.pdf?.destroy()})
 if(d.loadingPdf)tasks.push(d.loadingPdf.destroy())
 const worker=d.pdfWorker
 d.items=[];d.pdfWorker=null;d.loadingPdf=null
 // Removing one item must not terminate the other groups' parser.
 Promise.allSettled(tasks).then(()=>worker?.destroy())
}
let documentDraft
function newPrintGroup(){
 return {request:crypto.randomUUID(),tracking:crypto.randomUUID(),colour:false,copies:1,duplex:false,orientation:'portrait',margin:5,scale:'fit'}
}
function newCart(shop){return {shop,items:[],groups:[newPrintGroup()]}}
function groupFiles(d,g){return d.items.filter(i=>i.group===g)}
function cartQuote(d){
 let total=0,sides=0
 for(const g of d.groups){
  const files=groupFiles(d,g)
  const q=documentQuote(files,d.shop)
  if(!files.length||!q)return null
  total+=q.total;sides+=q.sides
 }
 return {total,sides}
}
async function addDocuments(files,index){
 const d=documentDraft
 if(!d||d.lock||!files.length)return
 d.lock=true
 try{
  const group=d.groups[Number(index||0)]
  if(!group||group.order)return
  if([...groupFiles(d,group),...files].reduce((n,f)=>n+f.size,0)>100000000)throw Error('Each group holds up to 100 MB. Add another group.')
  // Let a cold service start while the customer previews the first file.
  // No file data, identifiers or repeat probes are sent here.
  if(!d.probed){d.probed=true;appFetch('/readyz',{cache:'no-store',credentials:'omit'}).catch(()=>{})}
  const picker=$('#documentCart .pressStart')
  if(picker)picker.innerHTML=stageDrawing(5)+'<strong role="status">Preparing preview…</strong>'
  for(const f of files){
   const item={group,crop:0,name:f.name,size:f.size,copies:group.copies,range:'',colour:group.colour,page:1,pages:1}
   if(/\.pdf$/i.test(f.name)){
    const lib=await import('/pdf.min.mjs')
    lib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs'
    const bytes=await f.arrayBuffer()
    if(d!==documentDraft)return
    // Reuse one parser for the cart. Each input still has its own document.
    d.pdfWorker??=new lib.PDFWorker()
    const task=d.loadingPdf=lib.getDocument({worker:d.pdfWorker,data:bytes,isEvalSupported:false,useWasm:false,stopAtErrors:true})
    try{item.pdf=await task.promise;item.pages=item.pdf.numPages}
    catch{if(d!==documentDraft)return;await task.destroy();throw Error('Use a readable PDF without a password.')}
    finally{d.loadingPdf=null}
    if(item.pages>2000){await item.pdf.destroy();throw Error('Please split files larger than 2,000 pages.')}
   }else if(/\.(png|jpe?g)$/i.test(f.name)&&/^image\/(jpeg|png)$/.test(f.type)){
    item.image=await createImageBitmap(f)
   }else throw Error('Choose a PDF, JPG or PNG.')
   if(d!==documentDraft){releaseDraft({items:[item]});return}
   d.items.push(item)
  }
 }catch(e){toast(e.message)}
 finally{d.lock=false;d.review=false;if(d===documentDraft)drawDocuments()}
}
async function paintPage(item,number,paper,size){
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d',{alpha:false})
 if(item.pdf){
  const page=await item.pdf.getPage(number)
  const raw=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:size/Math.max(raw.width,raw.height)})
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
  await page.render({canvasContext:ctx,viewport,background:'white'}).promise
  page.cleanup()
 }else{
  const img=item.image,s=Math.min(1,size/Math.max(img.width,img.height))
  canvas.width=Math.max(1,Math.round(s*img.width));canvas.height=Math.max(1,Math.round(s*img.height))
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);const cut=item.crop/100
  canvas.width=Math.max(1,Math.round(canvas.width*(1-2*cut)));canvas.height=Math.max(1,Math.round(canvas.height*(1-2*cut)))
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(img,img.width*cut,img.height*cut,img.width*(1-2*cut),img.height*(1-2*cut),0,0,canvas.width,canvas.height)
 }
 const g=item.group,land=g.orientation==='landscape',unit=size/297
 const w=(land?297:210)-2*g.margin,h=(land?210:297)-2*g.margin
 paper.width=Math.round(w*unit);paper.height=Math.round(h*unit)
 const pen=paper.getContext('2d',{alpha:false})
 pen.fillStyle='white';pen.fillRect(0,0,paper.width,paper.height)
 const pos=item.position||'fit',pair=pos==='pair',half=['top','middle','bottom'].includes(pos)
 const width=pair?(paper.width-4*unit)/2:paper.width,height=half?(paper.height-4*unit)/2:paper.height
 const scale=pos==='fit'?g.scale:pos==='full'?'fill':'fit'
 const ratio=(scale==='fill'?Math.max:Math.min)(width/canvas.width,height/canvas.height)*(scale==='small'?.8:1)
 const dw=canvas.width*ratio,dh=canvas.height*ratio
 if(!g.colour)pen.filter='grayscale(1)'
 const y=pos==='top'?0:pos==='bottom'?paper.height-dh:(paper.height-dh)/2
 pen.drawImage(canvas,(width-dw)/2,y,dw,dh)
 if(pair)pen.drawImage(canvas,paper.width-(width+dw)/2,y,dw,dh)
 if(size===760&&g.margin){
  // The backend adds the physical margin to the PDF. Preview that same inset here.
  canvas.width=paper.width;canvas.height=paper.height
  ctx.drawImage(paper,0,0)
  const inset=Math.round(g.margin*unit)
  paper.width+=2*inset;paper.height+=2*inset
  pen.fillStyle='white';pen.fillRect(0,0,paper.width,paper.height)
  pen.drawImage(canvas,inset,inset)
 }
 canvas.width=canvas.height=1
}
function docPicker(index=0,first=false){
 const input='<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" aria-label="Choose documents" data-documents="'+index+'">'
 if(!first)return '<label class="pfPick pressAdd">'+icon('Upload',18)+' Add files'+input+'</label>'
 return '<label class="pfPick pressStart"><span><small>A4 · PAY AT SHOP</small><strong>Upload &amp; print</strong><span>PDF, JPG or PNG</span><b>'+icon('Upload',18)+' Choose files</b></span>'+stageDrawing(2)+input+'</label>'+
 '<div class="pressTools">'+[...toolsList.slice(1),['resume','FileText','Resume maker','Create one A4 page']].map(([id,ic,title,note])=>btn('studio:'+id,icon(ic,24)+'<b>'+tr(title)+'</b><small>'+tr(note)+'</small>','pressTool')).join('')+'</div>'
}
const photoPositions={fit:'Default',top:'Top',middle:'Centre',bottom:'Bottom',pair:'Two across',full:'Fill & trim'}
function pressOptions(g,n,shop){
 const pick=(label,key,options)=>'<fieldset><legend>'+label+'</legend>'+options.map(([value,title,info])=>'<label><input type="radio" name="'+key+n+'" value="'+value+'" data-group-key="'+key+'" '+(g[key]===value?'checked':'')+'><span><b>'+title+'</b><small>'+info+'</small></span></label>').join('')+'</fieldset>'
 const step=(act,title,symbol,off)=>btn('doc:'+act+':'+n,symbol,'plain','aria-label="'+title+'" '+(off?'disabled':''))
 return '<div class="pressOptions"><div class="pressCopies"><b>Copies</b>'+step('less','One fewer copy','−',g.copies<=1)+'<input aria-label="Copies" data-group-key="copies" type="number" min="1" max="20" value="'+g.copies+'">'+step('more','One more copy','+',g.copies>=20)+'</div>'+
 pick('Print colour','colour',[[false,'<i></i>Black & white',money(shop.bw)+' / side'],[true,'<i class="colour"></i>Colour',money(shop.color)+' / side']])+
 pick('Sides','duplex',[[false,'Single-sided','Front only'],[true,'Double-sided','Front & back']])+
 pick('Orientation','orientation',[['portrait','Portrait','210 × 297 mm'],['landscape','Landscape','297 × 210 mm']])+'</div>'
}
function pressReview(files,g,q,shop){
 const rate=g.colour?shop.color:shop.bw
 return '<div class="pressSummary">'+[g.copies+(g.copies===1?' copy':' copies'),g.colour?'Colour':'B&W',g.duplex?'Double-sided':'Single-sided',g.orientation,g.margin+' mm margins',({fit:'Fit page',fill:'Fill & trim',small:'80% of fit'})[g.scale]+' (default)'].map(t=>'<span>'+t+'</span>').join('')+'</div>'+
 files.map(item=>{
  const count=pageList(item.range,item.pages).length*g.copies
  const layout=item.pdf?'Pages '+esc(item.range||'1–'+item.pages):photoPositions[item.position||'fit']+' · '+item.crop+'% crop'
  return '<div class="row"><div><strong>'+esc(item.name)+'</strong><small>'+layout+' · '+count+' × '+money(rate)+'</small></div><b>'+money(count*rate)+'</b></div>'
 }).join('')+row(q.sides+' printed '+(q.sides===1?'side':'sides'),money(q.total))
}
function drawDocuments(){
 const root=$('#documentCart'),d=documentDraft
 if(!root||!d)return
 if(!d.groups.length)d.groups.push(newPrintGroup())
 if(d.review&&!cartQuote(d)&&!d.started)d.review=false
 const choice=(title,key,g,opts)=>'<label>'+title+'<select data-group-key="'+key+'">'+Object.entries(opts).map(([v,l])=>'<option value="'+v+'" '+(String(g[key])===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 d.preview?.disconnect()
 const card=(item,i)=>`<article data-item="${i}"><div class="row"><strong>${esc(item.name)}</strong>${btn('doc:remove:'+i,'Remove','plain')}</div>
 <div class="pfPaper"><canvas aria-label="Print preview"></canvas></div>
 ${item.pages>1?`<div class="row">${btn('doc:prev:'+i,'Previous','plain',item.page<=1?'disabled':'')}<small>${item.page} / ${item.pages}</small>${btn('doc:next:'+i,'Next','plain',item.page>=item.pages?'disabled':'')}</div>`:''}
 ${item.pdf?'<div class="pressRange">'+['all','current','range'].map((m,k)=>btn('doc:'+m+':'+i,['All pages','Current','Range'][k],'outline','aria-pressed="'+((item.mode||'all')===m)+'"')).join('')+'</div>'+(item.mode==='range'?'<label>Print pages<input data-doc="range" maxlength="250" placeholder="1-3, 5" value="'+esc(item.range)+'"></label>':''):btn('doc:position:'+i,'Photo layout · '+photoPositions[item.position||'fit'],'outline')+'<label>Crop from each edge · '+item.crop+'%<input type="range" min="0" max="40" step="1" data-doc="crop" value="'+item.crop+'"></label>'}</article>`
 if(!d.items.length&&d.groups.length===1){root.innerHTML=docPicker(0,true);return}
 root.innerHTML=(d.review?'<h2>Order summary</h2>':'<h2>Print options</h2>')+d.groups.map((g,n)=>{
  const files=groupFiles(d,g),q=documentQuote(files,d.shop)
  if(g.order)return counterTracking(g.order,g.tracking)
  return `<section class="pfGroup stack" data-pgroup="${n}"><div class="row"><h3>Group ${n+1} · A4</h3><small>${(files.reduce((a,i)=>a+i.size,0)/1e6).toFixed(1)} / 100 MB</small></div>`+
   (d.review?pressReview(files,g,q,d.shop):
   '<div class="pressGrid"><div class="stack">'+files.map(i=>card(i,d.items.indexOf(i))).join('')+docPicker(n)+'</div>'+
   (files.length?'<div>'+pressOptions(g,n,d.shop)+'<div class="two">'+
   choice('Margins','margin',g,{0:'None',5:'5 mm',10:'10 mm',15:'15 mm'})+
   choice('Default scale','scale',g,{fit:'Fit page',fill:'Fill & trim',small:'80% of fit'})+'</div></div>':'')+'</div>'+
   (d.groups.length>1?btn('doc:drop:'+n,'Remove group','plain'):''))+'</section>'
 }).join('')+(d.review?'<p>Each group gets a separate order and pickup code. Pay at the shop. '+(d.shop.ordering.dispatch?'Approved orders queue for an enrolled printer. Wait for Ready before pickup.':'Automatic printing is off at this shop. The shop must handle your print copy.')+'</p><label class="check"><input data-doc="mark" type="checkbox" '+(d.mark?'checked':'')+'>Add small sorting labels in the margin · S single, F first, L last, G group. Skipped on fill or zero margins.</label><label class="check"><input data-doc="consent"  type="checkbox">Share selected pages with this shop</label>':btn('doc:add','+ Add print group','outline'))+
 '<small>Per group · up to 100 selected pages, '+d.shop.ordering.maxPages+' printed sides and '+money(d.shop.ordering.maxPaise)+'. Prepared PDF input up to 24 MB.</small>'+
 (d.review&&!d.started?btn('doc:edit','Edit groups','outline'):'')+
 '<div class="pfDocPay"><output aria-live="polite"></output>'+btn(d.review?'doc:send':'doc:review',d.review?'Place order · Pay at Shop':'Review cart','dark')+'</div><div role="alert"></div>'
 const renderPreview=el=>{
  if(!el.isConnected)return
  const item=d.items[el.closest('[data-item]').dataset.item]
  paintPage(item,item.page,el,760).catch(()=>{if(el.isConnected)el.replaceWith('Preview failed. Check the file.')})
 }
 const previews=root.querySelectorAll('canvas')
 if(previews.length>1&&typeof IntersectionObserver!=='undefined'){
  d.preview=new IntersectionObserver((entries,observer)=>{
   for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);renderPreview(entry.target)}
  },{rootMargin:'200px'})
  for(const el of previews)d.preview.observe(el)
 }else for(const el of previews)renderPreview(el)
 updateDocumentQuote()
}
function updateDocumentQuote(){
 const root=$('#documentCart'),d=documentDraft,q=cartQuote(d)
 root.querySelector('output').textContent=q?q.sides+(q.sides===1?' side · ':' sides · ')+money(q.total):d.items.length?'Check groups, ranges and limits':'Add your documents'
 root.querySelector('.pfDocPay button').disabled=!q||!!(d.review&&!root.querySelector('[data-doc=consent]').checked)
}
document.addEventListener?.('input',({target:t})=>{
 const d=documentDraft,key=t.dataset.doc,k=t.dataset.groupKey
 if(!d||(!key&&!k)||d.lock)return
 if(k){
  const g=d.groups[t.closest('[data-pgroup]').dataset.pgroup]
  g[k]=['copies','margin'].includes(k)?Number(t.value):['colour','duplex'].includes(k)?t.value==='true':t.value
  if(k==='copies'){
   const buttons=t.parentElement.querySelectorAll('button')
   buttons[0].disabled=g.copies<=1;buttons[1].disabled=g.copies>=20
  }
  for(const i of groupFiles(d,g)){i.copies=g.copies;i.colour=g.colour}
  if(k!=='copies'){
   drawDocuments()
   $('#documentCart').querySelector('[data-pgroup="'+d.groups.indexOf(g)+'"] [data-group-key="'+k+'"]'+(t.type==='radio'?'[value="'+t.value+'"]':'')).focus({preventScroll:true})
   return
  }
 }else if(key==='mark'){d.mark=t.checked}
 else if(key!=='consent'){
  const i=d.items[t.closest('[data-item]').dataset.item]
  i[key]=key==='crop'?Number(t.value):t.value
 }
 updateDocumentQuote()
})
document.addEventListener?.('change',e=>{if(e.target.dataset.doc==='crop')drawDocuments()})
function uploadGroupPages(body,out){
 const url='/api/documentOrder'
 if(typeof XMLHttpRequest==='undefined')return appFetch(url,{method:'POST',headers:{'X-InkOra':'1'},body})
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest()
  xhr.open('POST',url)
  xhr.setRequestHeader('X-InkOra','1')
  xhr.timeout=240000
  xhr.upload.onprogress=e=>{
   if(e.lengthComputable)out.textContent='Uploading '+(e.total/1e6).toFixed(1)+' MB · '+Math.floor(100*e.loaded/e.total)+'%'
  }
  xhr.upload.onload=()=>{out.textContent='Preparing your print copy and confirming the order…'}
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(Error('Connection interrupted. Check your order before retrying.'))
  xhr.onload=()=>resolve({ok:xhr.status>=200&&xhr.status<300,status:xhr.status,json:async()=>{
   try{return JSON.parse(xhr.responseText)}catch{throw Error('Order response lost. Check your order before retrying.')}
  }})
  xhr.send(body)
 })
}
async function documentAction(key,index){
 if(key==='read'){
  const r=await appFetch('/api/documentRead',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({order:index})})
  if(!r.ok||r.headers.get('content-type')!=='application/pdf')throw Error('File unavailable. Refresh orders.')
  const link=document.createElement('a');link.href=URL.createObjectURL(await r.blob());link.download='PrintFlix-'+index+'.pdf';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);return
 }
 const d=documentDraft,root=$('#documentCart')
 if(!root||!d||d.lock)return
 if(key==='send'){
  if(!root.querySelector('[data-doc=consent]')?.checked||!cartQuote(d))return
  d.lock=true;root.inert=true
  root.querySelector('.pfDocPay').innerHTML=stageDrawing(5)+'<output aria-live="polite"></output>'
  const out=root.querySelector('output')
  out.textContent='Preparing your order…'
  try{
   d.started=true
   for(const g of d.groups){
   if(g.order)continue
   // An interrupted response can hide a committed order. Look it up by its
   // private token before rendering again, including after shop rates change.
   if(g.sent){
    const existing=await appFetch('/api/counterTrack',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({tracking:g.tracking})})
    if(existing.ok){
     const prior=await existing.json()
     if(!prior.id)throw Error('Could not verify your order. Retry shortly.')
     g.order=prior
     continue
    }
    if(existing.status!==404)throw Error('Could not verify your order. Retry shortly.')
   }
   const files=groupFiles(d,g)
   const meta={smartMark:d.mark===true,group:d.groups.length>1?d.groups.indexOf(g)+1:null,slug:d.shop.id,version:d.shop.version,paper:'A4',margin:g.margin,orientation:g.orientation,scale:g.scale,sourceBytes:files.reduce((n,i)=>n+i.size,0),duplex:g.duplex,request:g.request,tracking:g.tracking,items:[]}
   const count=files.reduce((n,i)=>n+pageList(i.range,i.pages).length,0)
   const body=[];let bytes=0,number=0,pending
   // One encoder and one rendering canvas at most, preserving page order.
   async function finishPage(){
    if(!pending)return
    const {encoded,sizes}=pending
    const blob=await encoded
    if(!blob||(bytes+=blob.size)>25000000)throw Error('Print copy too large. Split the order.')
    sizes.push(blob.size);body.push(blob)
   }
   for(const item of files){
    const sizes=[]
    meta.items.push({copies:item.copies,colour:item.colour,sizes})
    for(const page of pageList(item.range,item.pages)){
     out.textContent='Preparing page '+(++number)+' / '+count
     const canvas=document.createElement('canvas')
     await paintPage(item,page,canvas,2250)
     await finishPage()
     pending={sizes,encoded:new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93))}
     canvas.width=canvas.height=1
    }
   }
   await finishPage()
   const header=new TextEncoder().encode(JSON.stringify(meta)),prefix=new ArrayBuffer(4)
   new DataView(prefix).setUint32(0,header.length)
   out.textContent='Sending to shop…'
   g.sent=true;d.sent=true
   const res=await uploadGroupPages(new Blob([prefix,header,...body]),out)
   const result=await res.json()
   if(res.status>=400&&res.status<500){g.sent=false;d.sent=false}
   if(!res.ok||!result.id)throw Error(result.error||'Order could not be confirmed.')
   g.order=result
   }
   releaseDraft(d);documentDraft=null
   showReceipts(d.groups,d.shop);window.scrollTo(0,0)
  }catch(e){
   if(d!==documentDraft)return
   d.started=d.groups.some(g=>g.order)||d.sent
   drawDocuments()
   const alert=root.querySelector('[role=alert]')
   alert.textContent=e.message+' Submitted groups are skipped on retry.'
   for(const [n,g] of d.groups.entries())if(g.sent&&!g.order){
    const a=document.createElement('a')
    a.href='/orders#receipt='+packTrack(g.tracking);a.target='_blank';a.rel='noreferrer'
    a.textContent=' Check group '+(n+1)+' privately'
    alert.append(a)
   }
  }
  finally{root.inert=false;d.lock=false}
  return
 }
 if(key==='add')d.groups.push(newPrintGroup())
 else if(key==='drop'){
  const [g]=d.groups.splice(index,1)
  releaseDraft({items:groupFiles(d,g)});d.items=d.items.filter(i=>i.group!==g)
 }
 else if(key==='remove'){releaseDraft({items:d.items.splice(index,1)});if(!d.items.length)d.review=false}
 else if(key==='review')d.review=true
 else if(key==='edit')d.review=false
 else if(key==='more'||key==='less'){
  const input=root.querySelector('[data-pgroup="'+index+'"] [data-group-key="copies"]')
  input.value=Math.min(20,Math.max(1,Math.trunc(Number(input.value))+(key==='more'?1:-1)))
  return input.dispatchEvent(new Event('input',{bubbles:true}))
 }else{
  const item=d.items[index]
  if(!item)return
  if(key==='position')return modal('Where on the page?', '<p>Two across repeats the photo on one side. Fill & trim crops the edges. Default uses group scaling.</p><div class="pressPositions">'+Object.entries(photoPositions).map(([id,title])=>btn('doc:'+id+':'+index,'<i class="'+id+'"></i>'+title,'outline','aria-pressed="'+((item.position||'fit')===id)+'"')).join('')+'</div>')
  if(Object.hasOwn(photoPositions,key)){item.position=key;dialog.close()}
  else if(['all','range','current'].includes(key)){
   if(key==='all'||(key==='range'&&item.mode!=='range'))item.range=''
   item.mode=key
  }else item.page+=key==='next'?1:-1
  if(item.mode==='current')item.range=String(item.page)
 }
 drawDocuments()
 if(key==='range')root.querySelector('[data-item="'+index+'"] [data-doc="range"]').focus()
 if(key==='review'||key==='edit')root.scrollIntoView({block:'start'})
 if(key==='add')root.querySelector('.pfGroup:last-of-type')?.scrollIntoView({block:'center'})
}

function acceptanceSettings(){
 const p=data.report?.policy
 if(!p)return ''
 return box('Uploaded order approval',form('counterPolicy',
  '<label>How to accept requests<select name="mode">'+[['manual','Review every order'],['auto','Auto-accept'],['risk','Auto-accept up to a limit']].map(([id,title])=>'<option value="'+id+'" '+(p.mode===id?'selected':'')+'>'+title+'</option>').join('')+'</select></label>'+
  field('Auto-accept limit for risk mode (₹)','limit',p.limit/100,'type="number" min="1" max="2000" step=".01" required')+
  '<small>Applies to new uploads only. Approval and payment are separate. Only enrolled printers can receive automatic jobs.</small>','Save approval mode'))
}
