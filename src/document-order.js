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
  const selected=pageList(item.range,item.pages).length
  if(!selected||!Number.isInteger(item.copies)||item.copies<1||item.copies>20)return null
  pages+=selected;sides+=selected*item.copies
  total+=selected*item.copies*(item.colour?shop.color:shop.bw)
 }
 return pages>100||sides>shop.ordering.maxPages||total>shop.ordering.maxPaise?null:{total,sides}
}
function releaseDraft(d){
 if(!d)return
 for(const i of d.items){i.pdf?.destroy();i.image?.close()}
 d.items=[]
}
let documentDraft
async function addDocuments(files){
 const d=documentDraft
 if(!d||d.lock||!files.length)return
 d.lock=true
 try{
  if(d.items.length+files.length>10||[...d.items,...files].reduce((n,f)=>n+f.size,0)>100000000)throw Error('Use up to 10 files and 100 MB in total.')
  for(const f of files){
   const item={name:f.name,size:f.size,copies:1,range:'',colour:false,page:1,pages:1}
   if(/\.pdf$/i.test(f.name)){
    const lib=await import('/pdf.min.mjs')
    lib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs'
    const task=lib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false,useWasm:false,stopAtErrors:true})
    try{item.pdf=await task.promise;item.pages=item.pdf.numPages}
    catch{await task.destroy();throw Error('Use a readable PDF without a password.')}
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
async function paintPage(item,number,canvas,size){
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
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
 }
}
function docPicker(){
 return '<label class="pfPick">'+icon('Upload',26)+'<b>Choose documents</b><small>PDF, JPG or PNG · 10 files · 100 MB total</small><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" aria-label="Choose documents" data-documents></label>'
}
function drawDocuments(){
 const root=$('#documentCart'),d=documentDraft
 if(!root||!d)return
 const shop=d.shop
 if(!d.items.length){root.innerHTML=docPicker();return}
 const card=(item,i)=>`<article data-item="${i}"><div class="row"><strong>${esc(item.name)}</strong>${btn('doc:remove:'+i,'Remove','plain')}</div>
 ${d.review?`<p>${pageList(item.range,item.pages).length} pages × ${item.copies} copies · ${item.colour?'Colour':'B&W'} · ${money(documentQuote([item],shop).total)}</p>`:
 `<div class="pfPaper"><canvas aria-label="Document preview"></canvas></div>
 <div class="row">${btn('doc:prev:'+i,'Previous','plain',item.page<=1?'disabled':'')}<small>Page ${item.page} of ${item.pages}</small>${btn('doc:next:'+i,'Next','plain',item.page>=item.pages?'disabled':'')}</div>
 <div class="two"><label>Print pages<input data-doc="range" maxlength="250" placeholder="All or 1-3, 5" value="${esc(item.range)}"></label><label>Copies<input type="number" data-doc="copies" min="1" max="20" value="${item.copies}"></label></div>
 <label>Print colour<select data-doc="colour"><option value="bw">Black & white · ${money(shop.bw)}</option><option value="colour" ${item.colour?'selected':''}>Colour · ${money(shop.color)}</option></select></label>`}</article>`
 root.innerHTML=`<div class="row"><h3>${d.review?'Checkout':'Print settings'} · A4</h3>${d.review?btn('doc:edit','Edit','outline'):''}</div>
 ${d.items.map(card).join('')}
 ${d.review?'<strong>'+esc(shop.name)+' · '+(d.duplex?'Double-sided requested':'Single-sided')+'</strong>':docPicker()+'<label class="check"><input type="checkbox" data-doc="duplex" '+(d.duplex?'checked':'')+'>Request double-sided printing · charged per printed side</label>'}
 <small>Up to 100 selected pages, ${shop.ordering.maxPages} printed sides and ${money(shop.ordering.maxPaise)}. Print copies are flattened to A4, up to 24 MB.</small>
 ${d.review?'<p>Only selected pages go to this shop. After acceptance the owner can download a copy for manual printing. Pay at the counter before printing. PrintFlix removes access on cancellation, expiry or confirmation of printing, within 24 hours at most. Shop downloads are separate.</p><label class="check"><input data-doc="consent" type="checkbox">I agree to share these pages with this shop.</label>':''}
 <div class="pfDocPay"><output aria-live="polite"></output>${btn(d.review?'doc:send':'doc:review',d.review?'Place order · Pay at Shop':'Add to cart','dark')}</div><div role="alert"></div>`
 root.querySelectorAll('canvas').forEach((el,i)=>{
  const item=d.items[i]
  paintPage(item,item.page,el,760).catch(()=>{if(el.isConnected)el.replaceWith('Preview failed. Check the file.')})
 })
 updateDocumentQuote()
}
function updateDocumentQuote(){
 const root=$('#documentCart'),d=documentDraft,q=documentQuote(d.items,d.shop)
 root.querySelector('output').textContent=q?q.sides+' sides · '+money(q.total):'Check page ranges, copies and shop limits'
 root.querySelector('.pfDocPay button').disabled=!q||!!(d.review&&!root.querySelector('[data-doc=consent]').checked)
}
document.addEventListener?.('input',({target:t})=>{
 const key=t.dataset.doc,d=documentDraft
 if(!d||!key||d.lock)return
 if(key==='duplex')d.duplex=t.checked
 else if(key!=='consent')d.items[t.closest('[data-item]').dataset.item][key]=key==='copies'?Number(t.value):key==='colour'?t.value==='colour':t.value
 updateDocumentQuote()
})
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
  if(!root.querySelector('[data-doc=consent]')?.checked||!documentQuote(d.items,d.shop))return
  d.lock=true;root.inert=true
  const out=root.querySelector('output')
  try{
   const meta={slug:d.shop.id,version:d.shop.version,duplex:d.duplex,request:d.request,tracking:d.tracking,items:[]}
   const body=[];let bytes=0
   for(const item of d.items){
    const sizes=[]
    meta.items.push({copies:item.copies,colour:item.colour,sizes})
    for(const page of pageList(item.range,item.pages)){
     out.textContent='Preparing page '+(body.length+1)+'…'
     const canvas=document.createElement('canvas')
     await paintPage(item,page,canvas,2250)
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93))
     canvas.width=canvas.height=1
     if(!blob||(bytes+=blob.size)>25000000)throw Error('Print copy too large. Split the order.')
     sizes.push(blob.size);body.push(blob)
    }
   }
   const header=new TextEncoder().encode(JSON.stringify(meta)),prefix=new ArrayBuffer(4)
   new DataView(prefix).setUint32(0,header.length)
   out.textContent='Sending to shop…'
   const res=await appFetch('/api/documentOrder',{method:'POST',headers:{'X-InkOra':'1'},body:new Blob([prefix,header,...body])})
   const result=await res.json()
   if(!res.ok||!result.id)throw Error(result.error||'Order could not be confirmed.')
   releaseDraft(d);documentDraft=null
   main.innerHTML='<div class="pfTracking">'+counterTracking(result,d.tracking)+'</div>';window.scrollTo(0,0)
  }catch(e){root.querySelector('[role=alert]').textContent=e.message+' If unsure, check My orders with code '+d.tracking+' before trying again.';updateDocumentQuote()}
  finally{root.inert=false;d.lock=false}
  return
 }
 if(key==='remove'){releaseDraft({items:d.items.splice(index,1)});if(!d.items.length)d.review=false}
 else if(key==='review')d.review=true
 else if(key==='edit')d.review=false
 else d.items[index].page+=key==='next'?1:-1
 drawDocuments()
}

function acceptanceSettings(){
 const p=data.report?.policy
 if(!p)return ''
 return box('Uploaded order approval',form('counterPolicy',
  '<label>How to accept requests<select name="mode">'+[['manual','Review every order'],['auto','Auto-accept'],['risk','Auto-accept up to a limit']].map(([id,title])=>'<option value="'+id+'" '+(p.mode===id?'selected':'')+'>'+title+'</option>').join('')+'</select></label>'+
  field('Auto-accept limit for risk mode (₹)','limit',p.limit/100,'type="number" min="1" max="2000" step=".01" required')+
  '<small>Applies to new uploads only. Check the file, collect payment and print manually. The current Windows agent only monitors printers.</small>','Save approval mode'))
}
