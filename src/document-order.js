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
// Each array is one billable face of an A4 sheet, in reading order.
function printFaces(items,repeatBack=true){
 const pages=[],slots=items[0]?.group?.slots||1
 for(const item of items){
  if(item.mode==='range'&&!item.range.trim())return []
  const selected=pageList(item.range,item.pages)
  if(!selected.length||pages.length+selected.length>100)return []
  for(const number of selected)pages.push({item,number})
 }
 if(pages.length===1)pages.push(...Array(slots-1).fill(pages[0]))
 const faces=[]
 for(let i=0;i<pages.length;i+=slots)faces.push(pages.slice(i,i+slots))
 const g=items[0]?.group
 if(repeatBack&&g?.duplex&&g.repeatBack&&faces.length===1)faces.push(faces[0])
 return faces
}
function documentQuote(items,shop){
 const count=printFaces(items).length
 if(!count)return null
 const {copies,colour,group}=items[0]
 if(!Number.isInteger(copies)||copies<1||copies>20)return null
 const sides=count*copies,total=sides*(colour?shop.color:shop.bw)
 const sheets=(group?.duplex?Math.ceil(count/2):count)*copies
 return sides>shop.ordering.maxPages||total>shop.ordering.maxPaise?null:{total,sides,sheets}
}
function releaseDraft(d){
 if(!d)return
 const tasks=d.items.map(i=>{i.image?.close();return i.pdf?.destroy()})
 if(d.loadingPdf)tasks.push(d.loadingPdf.destroy())
 const worker=d.pdfWorker
 d.items=[];d.pdfWorker=null;d.loadingPdf=null
 // Removing one item must not terminate the other groups' parser.
 Promise.allSettled(tasks).then(()=>worker?.destroy())
}
let documentDraft
function newPrintGroup(shop){
 return {request:crypto.randomUUID(),tracking:crypto.randomUUID(),colour:shop?.ordering?.mono===false,copies:1,duplex:false,orientation:'portrait',margin:5,scale:'fit',align:'middle',slots:1,face:0}
}
function newCart(shop){return {shop,items:[],groups:[newPrintGroup(shop)]}}
function groupFiles(d,g){return d.items.filter(i=>i.group===g)}
function printerIssue(d){
 const p=d.shop.ordering
 if(p.payAtShop===false)return p.reason==='printer_offline'?'Printer offline':'Orders paused'
 for(const g of d.groups){
  if(!g.colour&&p.mono===false)return 'B&W unavailable'
  if(!g.colour&&g.duplex&&p.monoDuplex===false)return 'B&W needs one side'
  if(g.colour&&p.colour===false)return 'Colour unavailable'
  if(g.duplex&&p.duplex===false)return 'Choose one side'
  if(g.colour&&g.duplex&&p.colourDuplex===false)return 'Colour needs one side'
 }
 return ''
}
function cartQuote(d){
 if(printerIssue(d))return null
 let total=0,sides=0,sheets=0
 for(const g of d.groups){
  const files=groupFiles(d,g)
  const q=documentQuote(files,d.shop)
  if(!files.length||!q)return null
  total+=q.total;sides+=q.sides;sheets+=q.sheets
 }
 return {total,sides,sheets}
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
   const item={group,name:f.name,size:f.size,copies:group.copies,range:'',colour:group.colour,page:1,pages:1}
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
   group.repeatBack=false;d.items.push(item)
  }
 }catch(e){toast(e.message)}
 finally{d.lock=false;d.review=false;if(d===documentDraft)drawDocuments()}
}
// Reserve space before the server adds its existing first/last order marks.
function printLayout(g,mark){
 return mark?{...g,margin:Math.max(10,g.margin)}:g
}
async function paintFace(face,g,paper,size,stamp=''){
 const landscape=g.orientation==='landscape',unit=size/297
 const inset=g.margin*unit,preview=size===760
 const w=(landscape?297:210)*unit-2*inset,h=(landscape?210:297)*unit-2*inset
 paper.width=Math.round(w+(preview?2*inset:0));paper.height=Math.round(h+(preview?2*inset:0))
 const pen=paper.getContext('2d',{alpha:false})
 pen.fillStyle='white';pen.fillRect(0,0,paper.width,paper.height)
 if(preview)pen.translate(inset,inset)
 if(!g.colour)pen.filter='grayscale(1)'
 const usable=h
 const slots=g.slots,cols=slots===1?1:slots===4?2:landscape?slots===8?4:2:slots===8?2:1
 const rows=slots/cols,gap=3*unit
 const cw=(w-(cols-1)*gap)/cols,ch=(usable-(rows-1)*gap)/rows
 let source,last
 for(const [index,entry] of face.entries()){
  if(preview&&!paper.isConnected)return
  if(entry!==last){
   last=entry
   if(entry.item.pdf){
    const page=await entry.item.pdf.getPage(entry.number)
    const raw=page.getViewport({scale:1})
    const viewport=page.getViewport({scale:Math.max(cw,ch)/Math.max(raw.width,raw.height)})
    source=document.createElement('canvas')
    source.width=Math.ceil(viewport.width);source.height=Math.ceil(viewport.height)
    try{await page.render({canvasContext:source.getContext('2d'),viewport,background:'white'}).promise}
    finally{page.cleanup()}
   }else source=entry.item.image
  }
  // Rotate inside the cell, never across its clipping boundary.
  const turn=g.autoFit!==false&&(landscape||slots>1)&&(cw-ch)*(source.width-source.height)<0
  const sw=turn?source.height:source.width,sh=turn?source.width:source.height
  const ratio=(g.scale==='fill'?Math.max:Math.min)(cw/sw,ch/sh)*(g.scale==='small'?.8:1)
  const dw=sw*ratio,dh=sh*ratio
  pen.save()
  pen.translate(index%cols*(cw+gap),Math.floor(index/cols)*(ch+gap))
  pen.beginPath();pen.rect(0,0,cw,ch);pen.clip()
  pen.translate((cw-dw)/2,g.align==='top'?0:g.align==='bottom'?ch-dh:(ch-dh)/2)
  if(turn){pen.translate(dw,0);pen.rotate(Math.PI/2)}
  pen.drawImage(source,0,0,turn?dh:dw,turn?dw:dh)
  pen.restore()
 }
 if(stamp){
  pen.fillStyle='#929292';pen.font=(2.1*unit)+'px Arial';pen.textAlign='right'
  pen.fillText(stamp,w,h+inset/2+unit)
 }
}
function docPicker(index=0,first=false){
 const input='<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" aria-label="Choose documents" data-documents="'+index+'">'
 if(!first)return '<label class="pfPick pressAdd">'+icon('Upload',18)+' Add files'+input+'</label>'
 return '<label class="pfPick pressStart"><span><small>A4 · PAY AT SHOP</small><strong>Upload &amp; print</strong><span>PDF, JPG or PNG</span><b>'+icon('Upload',18)+' Choose files</b></span>'+counterPressArt()+input+'</label>'+
 '<div class="pressTools">'+[...toolsList.slice(1),['resume','FileText','Resume maker','Create one A4 page']].map(([id,ic,title,note])=>btn('studio:'+id,icon(ic,24)+'<b>'+tr(title)+'</b><small>'+tr(note)+'</small>','pressTool')).join('')+'</div>'
}
function pressLayouts(g,n,files){
 const repeated=files.length===1&&pageList(files[0].range,files[0].pages).length===1
 const buttons=(key,values)=>'<div class="pressChoices">'+values.map(([v,label])=>btn('layout:'+n+':'+key+'-'+v,label,'outline','aria-pressed="'+((key==='margin'?printLayout(g,documentDraft?.mark).margin:g[key])===v)+'"')).join('')+'</div>'
 return '<div class="pressLayouts"><b>'+(repeated?'Copies of this page per side':'Pages per side')+'</b>'+
 buttons('slots',[1,2,4,8].map(k=>[k,'<i class="tiles slots'+k+' '+g.orientation+'">'+'<i></i>'.repeat(k)+'</i>'+k]))+
 '<details class="layoutDrawer" '+(g.drawer?'open':'')+'><summary>'+icon('SlidersHorizontal',18)+'<span>Adjust page layout<small>'+({top:'Top',middle:'Centred',bottom:'Bottom'}[g.align])+' · '+({fit:'Fit page',fill:'Crop to fill',small:'80%'}[g.scale])+' · '+printLayout(g,documentDraft?.mark).margin+' mm</small></span></summary><div class="sheetOptions"><b>Position</b>'+
 buttons('align',[['top','Top'],['middle','Centre'],['bottom','Bottom']])+
 '<b>Scale</b>'+buttons('scale',[['fit','Fit all'],['fill','Fill & crop'],['small','80%']])+
 '<b>Margins</b>'+buttons('margin',(documentDraft?.mark?[10,15]:[0,5,10,15]).map(v=>[v,v+' mm']))+
 '</div></details><fieldset class="layoutChecks"><legend>Print layout options</legend>'+
 (g.slots>1||g.orientation==='landscape'?'<label class="check"><input data-group-key="autoFit" type="checkbox" '+(g.autoFit!==false?'checked':'')+'>Rotate to fit each slot · this group</label>':'')+
 '<label class="check sortCheck"><input type="checkbox" data-doc="mark" '+(documentDraft?.mark?'checked':'')+'>Add small sorting marks · all groups</label>'+
 (documentDraft?.mark?'<small>First and last side · all sets</small>':'')+'</fieldset></div>'
}
function pressOptions(g,n,shop,files){
 const unavailable=(key,value)=>{
  const p=shop.ordering
  if(key==='colour')return value?p.colour===false:p.mono===false
  return value===true&&(p[key]===false||key==='duplex'&&(g.colour?p.colourDuplex:p.monoDuplex)===false)
 }
 const pick=(label,key,options)=>'<fieldset><legend>'+label+'</legend>'+options.map(([value,title,info])=>'<label><input type="radio" name="'+key+n+'" value="'+value+'" data-group-key="'+key+'" '+(g[key]===value?'checked ':'')+(unavailable(key,value)?'disabled':'')+'><span><b>'+title+'</b><small>'+(unavailable(key,value)?'Unavailable':info)+'</small></span></label>').join('')+'</fieldset>'
 const step=(act,title,symbol,off)=>btn('doc:'+act+':'+n,symbol,'plain','aria-label="'+title+'" '+(off?'disabled':''))
 return '<div class="pressOptions"><div class="pressCopies"><b>Print sets</b>'+step('less','One fewer copy','−',g.copies<=1)+'<input aria-label="Copies" data-group-key="copies" type="number" min="1" max="20" value="'+g.copies+'">'+step('more','One more copy','+',g.copies>=20)+'</div>'+
 pick('Print colour','colour',[[false,'<i></i>Black & white',money(shop.bw)+' / side'],[true,'<i class="colour"></i>Colour',money(shop.color)+' / side']])+
 pick('Sides','duplex',[[false,'One side',''],[true,'Both sides','']])+
 (g.duplex&&printFaces(files,false).length===1?'<label class="pressRepeat"><input type="checkbox" data-group-key="repeatBack" '+(g.repeatBack?'checked':'')+'>Repeat on the back</label>':'')+
 pick('Orientation','orientation',[['portrait','Portrait',''],['landscape','Landscape','']])+
 '</div>'
}
function pressReview(files,g,q){
 const count=files.length+' file'+(files.length===1?'':'s')
 return '<div class="pressBill"><strong>'+count+' · '+q.sheets+' A4 '+(q.sheets===1?'sheet':'sheets')+'</strong><b>'+money(q.total)+'</b></div>'+
 '<p>'+q.sides+(q.sides===1?' side':' sides')+' × '+money(q.total/q.sides)+' · '+[g.colour?'Colour':'B&W',g.duplex&&q.sides>q.copies?(g.repeatBack?'Repeat on back':'Both sides'):'One side',g.orientation,g.slots+' per side',g.copies+' set'+(g.copies===1?'':'s · collated')].join(' · ')+'</p>'+
 '<details><summary>Files &amp; settings</summary>'+files.map(i=>'<p>'+esc(i.name)+(i.range?' · '+esc(i.range):'')+'</p>').join('')+
 '<small>'+[g.orientation,printLayout(g,documentDraft?.mark).margin+' mm',g.scale,g.align].join(' · ')+'</small></details>'
}
function openPageGallery(item,index){
 const draft=documentDraft,limit=100-groupFiles(draft,item.group).filter(x=>x!==item).reduce((n,x)=>n+pageList(x.range,x.pages).length,0)
 const initial=item.mode==='range'&&!item.range.trim()?[]:pageList(item.range,item.pages)
 const chosen=new Set(initial.length>limit?[]:initial)
 let start=0,task
 modal(tr('Choose PDF pages'),'<div class="pagePicker"><div class="row"><small></small><button type="button" class="plain" data-pick="clear">Clear</button></div><div class="pageTiles"></div><div class="pageFooter"><button type="button" class="outline" data-pick="prev" aria-label="Previous pages">‹</button><span></span><button type="button" class="outline" data-pick="next" aria-label="Next pages">›</button><button type="button" class="dark" data-pick="apply">Apply</button></div><small role="status"></small></div>')
 const root=dialog.querySelector('.pagePicker'),grid=root.querySelector('.pageTiles')
 const live=()=>root.isConnected&&dialog.open&&draft===documentDraft&&draft.items[index]===item
 const control=k=>root.querySelector('[data-pick="'+k+'"]')
 const sync=()=>{
  for(const tile of grid.children)tile.setAttribute('aria-pressed',String(chosen.has(+tile.dataset.page)))
  root.querySelector('small').textContent=chosen.size+' / '+Math.max(0,limit)+' '+tr('pages selected')
  control('apply').disabled=!chosen.size||chosen.size>limit
  root.querySelector('[role=status]').textContent=chosen.size>=limit?tr('Page limit reached. Remove a page to select another.'):''
 }
 async function show(){
  task?.cancel()
  const end=Math.min(start+12,item.pages)
  grid.innerHTML=Array.from({length:end-start},(_,i)=>'<button type="button" data-page="'+(start+i+1)+'"><canvas aria-hidden="true"></canvas><b>'+(start+i+1)+'</b></button>').join('')
  root.querySelector('.pageFooter span').textContent=(start+1)+'–'+end+' / '+item.pages
  control('prev').disabled=!start;control('next').disabled=end===item.pages
  sync()
  for(const tile of [...grid.children]){
   if(!live()||!tile.isConnected)return
   try{
    const page=await item.pdf.getPage(+tile.dataset.page)
    if(!live()||!tile.isConnected)return
    const raw=page.getViewport({scale:1}),viewport=page.getViewport({scale:240/Math.max(raw.width,raw.height)})
    const canvas=tile.querySelector('canvas')
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
    task=page.render({canvasContext:canvas.getContext('2d'),viewport,background:'white'})
    try{await task.promise}finally{page.cleanup()}
   }catch{if(tile.isConnected)tile.querySelector('canvas')?.replaceWith(tr('Preview unavailable'))}
  }
 }
 dialog.addEventListener('close',()=>{task?.cancel();grid.replaceChildren();root.remove()},{once:true})
 root.onclick=e=>{
  const b=e.target.closest('button')
  if(!b||!live())return
  const key=b.dataset.pick,num=+b.dataset.page
  if(key==='prev'||key==='next'){start+=key==='next'?12:-12;return show()}
  if(key==='apply'&&chosen.size&&chosen.size<=limit){
   item.mode=chosen.size===item.pages?'all':'range'
   item.range=item.mode==='all'?'':[...chosen].sort((a,b)=>a-b).join(',')
   item.group.face=0;item.group.repeatBack=false
   dialog.close();drawDocuments()
   return
  }
  if(key==='clear')chosen.clear()
  else if(num&&chosen.has(num))chosen.delete(num)
  else if(num&&chosen.size<limit)chosen.add(num)
  sync()
 }
 show()
}
function fileControls(item,i){
 const select=item.pdf&&item.pages>1
 return '<article data-item="'+i+'"><div class="pressFile"><span title="'+esc(item.name)+'">'+esc(item.name)+'</span>'+btn('doc:remove:'+i,icon('X',17),'plain','aria-label="Remove '+esc(item.name)+'"')+'</div>'+
 (select?btn('doc:gallery:'+i,icon('Images',17)+tr('Choose PDF pages')+' · '+item.pages,'outline galleryOpen')+'<div class="pressRange">'+['all','current','range'].map((m,k)=>btn('doc:'+m+':'+i,['All '+item.pages,'One page','Range'][k],'outline','aria-pressed="'+((item.mode||'all')===m)+'"')).join('')+'</div>'+
 (item.mode==='range'?'<input aria-label="Page range" data-doc="range" maxlength="500" placeholder="1-3, 5" value="'+esc(item.range)+'">':item.mode==='current'?'<div class="row">'+btn('doc:prev:'+i,'Previous','plain',item.page<=1?'disabled':'')+'<small>'+item.page+' / '+item.pages+'</small>'+btn('doc:next:'+i,'Next','plain',item.page>=item.pages?'disabled':'')+'</div>':''):'')+'</article>'
}
function facePreview(g,n,files){
 const faces=printFaces(files)
 g.face=Math.min(g.face,Math.max(0,faces.length-1))
 if(!faces.length)return '<small>Check your page selection (up to 100 pages).</small>'
 const side=g.duplex?'Sheet '+(Math.floor(g.face/2)+1)+(g.face%2?' · Back':' · Front'):'Side '+(g.face+1)+' of '+faces.length
 return '<div class="pfPaper"><canvas aria-label="A4 preview"></canvas></div>'+
 (faces.length>1?'<div class="row">'+btn('doc:backFace:'+n,icon('ChevronLeft'),'plain','aria-label="Previous side" '+(g.face?'':'disabled'))+'<b>'+side+'</b>'+btn('doc:nextFace:'+n,icon('ChevronRight'),'plain','aria-label="Next side" '+(g.face===faces.length-1?'disabled':''))+'</div>':'')
}
function sideStamp(g,number,count,mark){
 return mark&&(number===1||number===count)?(count===1?'SINGLE':number===1?'FIRST':'LAST')+'  /  '+number+' of '+count+'  /  '+g.request.slice(0,6).toUpperCase():''
}
function renderFace(root,g,n,files){
 const el=root.querySelector('[data-pgroup="'+n+'"] .pressPreview')
 if(!el)return
 el.innerHTML=facePreview(g,n,files)
 const canvas=el.querySelector('canvas')
 if(canvas){
  const faces=printFaces(files),mark=documentDraft?.mark
  paintFace(faces[g.face],printLayout(g,mark),canvas,760,sideStamp(g,g.face+1,faces.length,mark)).catch(()=>{if(canvas.isConnected)canvas.replaceWith('Preview failed. Check the file.')})
 }
}
function drawDocuments(){
 const root=$('#documentCart'),d=documentDraft
 if(!root||!d)return
 if(!d.groups.length)d.groups.push(newPrintGroup(d.shop))
 if(d.review&&!cartQuote(d)&&!d.started)d.review=false
 if(!d.review)d.share=false
 if(root.dataset)root.dataset.step=d.review?'review':d.items.length?'preview':'upload'
 if(!d.items.length&&d.groups.length===1){root.innerHTML=docPicker(0,true);animatePress(root);return}
 root.innerHTML=(d.review?'<div class="row"><h2>Order summary <small>· '+d.groups.length+' group'+(d.groups.length===1?'':'s')+'</small></h2>'+(!d.started?btn('doc:edit','Edit','outline'):'')+'</div>':'<h2>Print options</h2>')+d.groups.map((g,n)=>{
  const files=groupFiles(d,g),q=documentQuote(files,d.shop)
  if(g.order)return counterTracking(g.order,g.tracking,d.shop,g.number)
  const label=d.groups.length>1?'<div class="row"><b>Group '+(n+1)+'</b>'+(!d.review?btn('doc:drop:'+n,'Remove group','plain'):'')+'</div>':''
  const list=files.map(i=>fileControls(i,d.items.indexOf(i))).join('')
  return '<section class="pfGroup stack" data-pgroup="'+n+'">'+label+
   (d.review?pressReview(files,g,q):!files.length?docPicker(n):
    '<div class="pressGrid"><div class="stack"><div class="pressPreview"></div>'+
    (files.length>1?'<details class="pressFiles" '+((g.filesOpen??files.some(x=>x.pdf))?'open':'')+'><summary>'+files.length+' files · Manage pages</summary>'+list+'</details>':list)+pressLayouts(g,n,files)+
    docPicker(n)+'</div>'+pressOptions(g,n,d.shop,files)+'</div>')+'</section>'
 }).join('')+(d.review?
  (d.groups.length>1?'<small>Each group gets a separate pickup code.</small>':'')+
  (d.shop.ordering.dispatch?'':'<small>The shop will print your order manually.</small>')+
  '<label class="check"><input data-doc="mark" type="checkbox" '+(d.mark?'checked':'')+'>Add small sorting marks</label><div class="payMethod"><b>Payment method</b><span>Pay at shop</span></div><label class="check"><input data-doc="consent" type="checkbox" '+(d.share?'checked':'')+'>Share selected pages with this shop</label><small>All groups · Confirm again after edits.</small>':
  btn('doc:add','+ Add print group','outline')+'<details><summary>File &amp; order limits</summary><small>100 MB per group · 100 pages · '+d.shop.ordering.maxPages+' sides · '+money(d.shop.ordering.maxPaise)+' · 24 MB prepared</small></details>')+
 '<div class="pfDocPay"><output aria-live="polite"></output>'+btn(d.review?'doc:send':'doc:review',d.review?'Order · Pay at shop':'Review cart','dark')+'</div><div role="alert"></div>'
 if(!d.review)d.groups.forEach((g,n)=>renderFace(root,g,n,groupFiles(d,g)))
 updateDocumentQuote()
}
function updateDocumentQuote(){
 const root=$('#documentCart'),d=documentDraft,q=cartQuote(d)
 const clock=$('#shopEta')
 if(clock&&d.shop.ordering.eta){
  const seconds=d.groups.reduce((sum,g)=>sum+(documentQuote(groupFiles(d,g),d.shop)?.sides||0)*(g.colour?15:8),0)
  clock.innerHTML=pickupClock(d.shop.ordering.eta+Math.floor(seconds/60),true)
 }
 root.querySelector('output').textContent=printerIssue(d)||(q?q.sheets+(q.sheets===1?' sheet · ':' sheets · ')+money(q.total):d.items.length?'Check groups, ranges and limits':'Add your documents')
 root.querySelector('.pfDocPay button').disabled=!q||!!(d.review&&!root.querySelector('[data-doc=consent]').checked)
}
document.addEventListener?.('input',({target:t})=>{
 const d=documentDraft,key=t.dataset.doc,k=t.dataset.groupKey
 if(!d||(!key&&!k)||d.lock)return
 if(k){
  const g=d.groups[t.closest('[data-pgroup]').dataset.pgroup]
  g[k]=['autoFit','repeatBack'].includes(k)?t.checked:k==='copies'?Number(t.value):['colour','duplex'].includes(k)?t.value==='true':t.value
  if(k==='duplex'&&!g.duplex)g.repeatBack=false
  if(k==='repeatBack')g.face=g.repeatBack?1:0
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
 }else if(key==='mark'){d.mark=t.checked;drawDocuments();return}
 else if(key==='consent')d.share=t.checked
 else{
  const i=d.items[t.closest('[data-item]').dataset.item]
  i.range=t.value;i.group.face=0;i.group.repeatBack=false
  renderFace($('#documentCart'),i.group,d.groups.indexOf(i.group),groupFiles(d,i.group))
 }
 updateDocumentQuote()
})
function chooseLayout(n,option){
 const d=documentDraft,g=d.groups[n]
 if(d.lock||d.review)return
 const [key,value]=option.split('-')
 g[key]=['slots','margin'].includes(key)?Number(value):value
 g.face=0
 if(key==='slots')g.repeatBack=false
 drawDocuments()
}
document.addEventListener?.('toggle',({target})=>{
 const section=target.closest?.('[data-pgroup]')
 if(!section||!documentDraft||!target.isConnected)return
 const g=documentDraft.groups[section.dataset.pgroup]
 if(target.matches('.layoutDrawer'))g.drawer=target.open
 if(target.matches('.pressFiles'))g.filesOpen=target.open
},true)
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
   const layout=printLayout(g,d.mark)
   // The JPEG already includes any crop. The server accepts sorting marks only with a safe inset and fit metadata.
   const meta={smartMark:d.mark===true,group:d.groups.length>1?d.groups.indexOf(g)+1:null,slug:d.shop.id,version:d.shop.version,paper:'A4',margin:layout.margin,orientation:g.orientation,scale:d.mark?'fit':g.scale,sourceBytes:files.reduce((n,i)=>n+i.size,0),duplex:g.duplex,request:g.request,tracking:g.tracking,items:[]}
   const faces=printFaces(files),count=faces.length
   const body=[];let bytes=0,number=0,pending
   // One encoder and one rendering canvas at most, preserving page order.
   async function finishPage(){
    if(!pending)return
    const {encoded,sizes}=pending
    const blob=await encoded
    if(!blob||(bytes+=blob.size)>25000000)throw Error('Print copy too large. Split the order.')
    sizes.push(blob.size);body.push(blob)
   }
   // Send the combined sequence as one item so the server only inserts a
   // duplex separator between sets, never between two photos on one sheet.
   const sizes=[]
   meta.items.push({copies:g.copies,colour:g.colour,sizes})
   for(const face of faces){
    out.textContent='Preparing side '+(++number)+' / '+count
    const canvas=document.createElement('canvas')
    // The PDF service adds the actual sorting code once in the reserved margin.
    await paintFace(face,layout,canvas,2250)
    await finishPage()
    pending={sizes,encoded:new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93))}
    canvas.width=canvas.height=1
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
   showReceipts(d.groups,d.shop);window.scrollTo({top:0,behavior:'instant'})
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
 if(key==='add')d.groups.push(newPrintGroup(d.shop))
 else if(key==='drop'){
  const [g]=d.groups.splice(index,1)
  releaseDraft({items:groupFiles(d,g)});d.items=d.items.filter(i=>i.group!==g)
 }
 else if(key==='remove'){d.items[index].group.repeatBack=false;releaseDraft({items:d.items.splice(index,1)});if(!d.items.length)d.review=false}
 else if(key==='review'){
  if(!d.review&&cartQuote(d)){
   savePosition()
   history.replaceState({...history.state,printStep:'preview'},'',location.href)
   history.pushState({printStep:'review',y:0},'',location.href)
   d.review=true
  }
 }else if(key==='edit'){
  if(history.state?.printStep==='review')return history.back()
  d.review=false
 }
 else if(key==='more'||key==='less'){
  const input=root.querySelector('[data-pgroup="'+index+'"] [data-group-key="copies"]')
  input.value=Math.min(20,Math.max(1,Math.trunc(Number(input.value))+(key==='more'?1:-1)))
  return input.dispatchEvent(new Event('input',{bubbles:true}))
 }else if(key==='backFace'||key==='nextFace'){
  const g=d.groups[index]
  g.face+=key==='nextFace'?1:-1
  return renderFace(root,g,Number(index),groupFiles(d,g))
 }else{
  const item=d.items[index]
  if(!item)return
  if(key==='gallery'&&item.pdf)return openPageGallery(item,Number(index))
  item.group.face=0;item.group.repeatBack=false
  if(['all','range','current'].includes(key)){
   if(key==='all'||(key==='range'&&item.mode!=='range'))item.range=''
   item.mode=key
  }else item.page+=key==='next'?1:-1
  if(item.mode==='current')item.range=String(item.page)
 }
 drawDocuments()
 if(key==='review'||key==='edit'){
  const title=root.querySelector('h2')
  if(title){title.tabIndex=-1;title.focus({preventScroll:true});(d.review?title.parentElement:title).scrollIntoView({block:'start'})}
 }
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
