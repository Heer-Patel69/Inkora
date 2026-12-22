// Local-only document scanner. Keep full-resolution data out of persistent storage.
let paperSession,scanTransfer
const paperAction=(key,label,cls='outline')=>btn('paper:'+key,label,cls)
function stopPaper(s){
 if(!s)return
 s.stream?.getTracks().forEach(t=>t.stop())
 s.stream=null
}
function disposePaper(s){
 if(!s)return
 stopPaper(s)
 for(const p of s.pages)URL.revokeObjectURL(p.url)
 s.pages=[];s.photo=s.paint=s.filter=s.pdf=null
 if(s===paperSession)paperSession=null
}
function startPaperScan(){
 disposePaper(paperSession)
 paperSession={pages:[],facing:'environment'}
 modal('Scan documents','<div class="paperScan"></div>')
 const s=paperSession
 dialog.addEventListener('close',()=>disposePaper(s),{once:true})
 return paperCamera(s)
}
function scanView(s,html){
 const el=dialog.querySelector('.paperScan')
 if(!el||s!==paperSession||!dialog.open)return
 el.innerHTML=html+'<small role="alert"></small>'
 dialog.scrollTop=0
 return el
}
function paperMessage(message){
 const output=dialog.querySelector('.paperScan [role=alert]')
 if(output)output.textContent=message
}
async function paperCamera(s){
 stopPaper(s)
 const attempt=s.attempt=(s.attempt||0)+1
 const root=scanView(s,'<div class="lens"><video autoplay muted playsinline></video><div></div></div><div class="paperBar">'+
  paperAction('shutter',icon('Camera',20)+' Capture','dark')+paperAction('flip','Flip camera')+
  '<label class="outline">Use photo<input data-local="paper" type="file" accept="image/png,image/jpeg" hidden></label></div>'+
  (s.pages.length?paperAction('review','Review '+s.pages.length+' pages'):'')+'<small>Fit the whole page in view. Scans stay on this device until you order.</small>')
 if(!root)return
 const video=root.querySelector('video')
 const shutter=root.querySelector('button')
 shutter.disabled=true
 root.querySelector('input').onchange=async e=>{
  if(!e.target.files.length)return
  try{
   const photo=await createImageBitmap(e.target.files[0])
   try{if(e.target.isConnected&&s===paperSession&&attempt===s.attempt&&dialog.open)paperCapture(s,photo,photo.width,photo.height)}finally{photo.close()}
  }catch{paperMessage('Choose a readable JPG or PNG.')}
 }
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:s.facing},width:{ideal:1920},height:{ideal:1440}}})
  if(!video.isConnected||s!==paperSession||attempt!==s.attempt||!dialog.open){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream
  video.srcObject=stream
  await video.play()
  shutter.disabled=false
 }catch{
  if(!video.isConnected||attempt!==s.attempt||s!==paperSession)return
  stopPaper(s)
  root.querySelector('.lens').outerHTML='<p>Allow camera access to scan, or choose an existing photo.</p>'
  shutter.dataset.act='paper:camera';shutter.textContent='Retry camera';shutter.disabled=false
 }
}
function sheetCanvas(w,h){
 const c=document.createElement('canvas')
 c.width=Math.round(w);c.height=Math.round(h)
 return c
}
function sheetBounds(){
 return [[.04,.04],[.96,.04],[.96,.96],[.04,.96]]
}
function validSheet(pts){
 return pts.every(([x,y],i)=>{
  const [u,v]=pts[(i+1)%4],[a,b]=pts[(i+2)%4]
  return (u-x)*(b-y)-(v-y)*(a-x)>.008
 })
}
// Contrast against the background, using the four extreme paper corners.
function findPaper(photo){
 const w=240,h=Math.max(32,Math.min(380,Math.round(w*photo.height/photo.width)))
 const c=sheetCanvas(w,h),ctx=c.getContext('2d')
 ctx.drawImage(photo,0,0,w,h)
 const rgba=ctx.getImageData(0,0,w,h).data
 const light=i=>(rgba[i]+2*rgba[i+1]+rgba[i+2])/4
 const border=[]
 for(let x=0;x<w;x++)border.push(light(x*4),light(((h-1)*w+x)*4))
 for(let y=0;y<h;y++)border.push(light(y*w*4),light(((y+1)*w-1)*4))
 border.sort((a,b)=>a-b)
 const threshold=Math.max(115,border[border.length>>1]+28)
 const scores=[-3,-3,-3,-3],points=sheetBounds()
 let count=0
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
  const i=(w*y+x)*4
  if(light(i)<threshold||light(i+4)<threshold||light(i-4)<threshold||light(i-w*4)<threshold||light(i+w*4)<threshold)continue
  count++
  const u=x/w,v=y/h
  ;[-u-v,u-v,u+v,v-u].forEach((val,k)=>{
   if(val>scores[k]){scores[k]=val;points[k]=[u,v]}
  })
 }
 return count>w*h*.13&&validSheet(points)?points:sheetBounds()
}
function paperCapture(s,source,width,height){
 if(!width||!height)return
 const scale=Math.min(1,2000/Math.max(width,height))
 const c=sheetCanvas(width*scale,height*scale)
 c.getContext('2d').drawImage(source,0,0,c.width,c.height)
 stopPaper(s)
 s.photo=c;s.corners=findPaper(c)
 const el=scanView(s,'<p>Drag the four corners to the paper edges.</p><div class="edgeFrame"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon/></svg></div><div class="paperBar">'+paperAction('retake','Retake')+paperAction('edges','Auto edges')+paperAction('full','Full image')+paperAction('add','Keep page','dark')+'</div>')
 const frame=el.querySelector('.edgeFrame')
 frame.style.width='min(100%,'+(c.width/c.height*47)+'dvh)'
 frame.prepend(c)
 const handles=['Top left','Top right','Bottom right','Bottom left'].map((label,k)=>{
  const h=document.createElement('button')
  h.type='button';h.setAttribute('aria-label',label+' corner')
  frame.append(h)
  function move(x,y){
   const limit=t=>Math.min(1,Math.max(0,t))
   const trial=s.corners.slice()
   trial[k]=[limit(x),limit(y)]
   if(validSheet(trial)){s.corners=trial;s.paint()}
  }
  h.onpointerdown=e=>h.setPointerCapture(e.pointerId)
  h.onpointermove=e=>{
   if(!h.hasPointerCapture(e.pointerId))return
   const r=c.getBoundingClientRect()
   move((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
  }
  h.onkeydown=e=>{
   const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
   if(!dir)return
   e.preventDefault();move(s.corners[k][0]+dir[0]*.005,s.corners[k][1]+dir[1]*.005)
  }
  return h
 })
 s.paint=()=>{
  frame.querySelector('polygon').setAttribute('points',s.corners.map(([x,y])=>[x*100,y*100].join(',')).join(' '))
  handles.forEach((h,i)=>{h.style.left=s.corners[i][0]*100+'%';h.style.top=s.corners[i][1]*100+'%'})
 }
 s.paint()
}
// Inverse projective transform from a unit square to the selected page.
function flattenPaper(photo,corners){
 const w=photo.width,h=photo.height
 const [a,b,c,d]=corners.map(([x,y])=>[x*(w-1),y*(h-1)])
 const len=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
 const W=Math.max(2,Math.round(Math.max(len(a,b),len(c,d)))),H=Math.max(2,Math.round(Math.max(len(a,d),len(b,c))))
 const u=b[0]-c[0],v=d[0]-c[0],j=b[1]-c[1],k=d[1]-c[1],det=u*k-v*j
 const dx=a[0]-b[0]+c[0]-d[0],dy=a[1]-b[1]+c[1]-d[1]
 const g=(dx*k-v*dy)/det,f=(u*dy-dx*j)/det
 const source=photo.getContext('2d').getImageData(0,0,w,h)
 const out=sheetCanvas(W,H),ctx=out.getContext('2d'),dest=ctx.createImageData(W,H)
 const src=new Uint32Array(source.data.buffer),dst=new Uint32Array(dest.data.buffer)
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const r=x/(W-1),t=y/(H-1),z=1+g*r+f*t
  const px=Math.round((a[0]*(1-r-t)+b[0]*(1+g)*r+d[0]*(1+f)*t)/z)
  const py=Math.round((a[1]*(1-r-t)+b[1]*(1+g)*r+d[1]*(1+f)*t)/z)
  dst[y*W+x]=src[py*w+px]
 }
 ctx.putImageData(dest,0,0)
 return out
}
function paperReview(s){
 stopPaper(s)
 scanView(s,'<div class="scanPages">'+s.pages.map((p,i)=>'<figure><img src="'+p.url+'" alt="Page '+(i+1)+'"><figcaption>Page '+(i+1)+paperAction('remove:'+i,'Remove','plain')+'</figcaption></figure>').join('')+'</div><div class="paperBar">'+
 (s.pages.length<50?paperAction('camera','+ Scan next page'):'')+paperAction('save','Save PDF')+paperAction('print','Print','dark')+'</div>')
}
async function scannedPdf(s){
 if(s.pdf)return s.pdf
 const {PDFDocument}=await import('/scan-pdf.mjs')
 const pdf=await PDFDocument.create()
 for(const page of s.pages){
  const image=await pdf.embedJpg(await page.blob.arrayBuffer())
  const target=pdf.addPage([595.28,841.89])
  const {width,height}=image.scaleToFit(595.28,841.89)
  target.drawImage(image,{width,height,x:(595.28-width)/2,y:(841.89-height)/2})
 }
 return s.pdf=new File([await pdf.save()],'PrintFlix-scan.pdf',{type:'application/pdf'})
}
function paperShops(s){
 const el=scanView(s,'<h3>Choose a print shop</h3><input type="search" aria-label="Search print shops" placeholder="Shop, area or PIN"><div class="paperBar">'+paperAction('locate','Use my location')+paperAction('review','Back to pages')+'</div><div class="paperList"></div>')
 const search=el.querySelector('input')
 s.filter=()=>{
  const q=search.value.trim().toLowerCase()
  const list=shops.filter(x=>x.ordering?.payAtShop&&[x.name,x.address,x.pin].join(' ').toLowerCase().includes(q))
  list.sort((a,b)=>(distance(a)??Infinity)-(distance(b)??Infinity))
  s.results=list
  el.querySelector('.paperList').innerHTML=list.map((x,i)=>paperAction('shop:'+i,'<b>'+esc(x.name)+'</b><small>'+esc(x.address)+' · '+money(x.bw)+' B&W'+(distance(x)!=null?' · '+distance(x).toFixed(1)+' km':'')+'</small>')).join('')||'<p>No matching shops taking orders. Try another area or save the PDF.</p>'
 }
 search.oninput=s.filter;s.filter()
 api('state').then(latest=>{if(el.isConnected&&s===paperSession){shops=latest.shops;s.filter()}}).catch(()=>{if(el.isConnected)paperMessage('Could not refresh shops. Please retry.')})
}
function recoverScan(){
 const transfer=scanTransfer
 scanTransfer=null
 if(!transfer)return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(transfer.file);a.download=transfer.file.name
 modal('Shop unavailable','<p>Your scan is still here. Save the PDF to try another shop.</p><div class="paperScan"></div>')
 a.textContent='Save PDF';a.className='dark';dialog.querySelector('.paperScan').append(a)
 dialog.addEventListener('close',()=>URL.revokeObjectURL(a.href),{once:true})
}
async function receiveScan(id){
 const transfer=scanTransfer
 await addDocuments([transfer.file],0)
 if(scanTransfer!==transfer)return
 if(documentDraft?.shop.id===id&&documentDraft.items.length)scanTransfer=null
 else recoverScan()
}
async function scanAction(which,index){
 const s=paperSession
 if(!s||s.lock)return
 if(which==='shutter'){
  const v=dialog.querySelector('video')
  return paperCapture(s,v,v.videoWidth,v.videoHeight)
 }
 if(which==='flip')s.facing=s.facing==='environment'?'user':'environment'
 if(['camera','flip','retake'].includes(which)){s.photo=s.paint=null;return paperCamera(s)}
 if(which==='edges'||which==='full'){s.corners=which==='edges'?findPaper(s.photo):[[0,0],[1,0],[1,1],[0,1]];return s.paint()}
 if(which==='review')return paperReview(s)
 if(which==='remove'){
  URL.revokeObjectURL(s.pages.splice(+index,1)[0].url);s.pdf=null
  return s.pages.length?paperReview(s):paperCamera(s)
 }
 if(which==='locate'){
  if(!navigator.geolocation)return paperMessage('Search by area or PIN instead.')
  return navigator.geolocation.getCurrentPosition(p=>{if(paperSession===s&&s.filter){geo=p.coords;s.filter()}},()=>{if(s===paperSession)paperMessage('Location is unavailable. Search by area or PIN.')},{timeout:7000,maximumAge:120000})
 }
 if(which==='shop'){
  const shop=s.results[index]
  if(!shop)return
  if(documentDraft?.items.length&&documentDraft.shop.id!==shop.id)return paperMessage('Finish your current print cart before switching shops. You can save this PDF first.')
  if(documentDraft?.shop.id===shop.id){
   if(documentDraft.started||documentDraft.lock)return paperMessage('Finish your current order first.')
   const count=documentDraft.items.length
   await addDocuments([s.pdf],0)
   if(documentDraft.items.length>count)dialog.close()
   else paperMessage('Could not add the PDF. Save it and try again.')
   return
  }
  scanTransfer={shop:shop.id,file:s.pdf}
  go('/s/'+encodeURIComponent(shop.id))
  return
 }
 s.lock=true
 const panel=dialog.querySelector('.paperScan')
 panel.inert=true
 try{
  if(which==='add'){
   const output=flattenPaper(s.photo,s.corners)
   const blob=await new Promise(resolve=>output.toBlob(resolve,'image/jpeg',.92))
   if(!blob||s!==paperSession)return
   if(s.pages.reduce((n,p)=>n+p.blob.size,blob.size)>95000000)return paperMessage('Save these pages before adding more.')
   s.pages.push({blob,url:URL.createObjectURL(blob)})
   s.photo=s.paint=s.pdf=null
   return paperReview(s)
  }
  const file=await scannedPdf(s)
  if(s!==paperSession)return
  if(which==='print')return paperShops(s)
  if(which==='save'){
   const a=document.createElement('a')
   a.href=URL.createObjectURL(file);a.download=file.name
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }
 }catch{paperMessage('Could not prepare this page. Please retry.')}
 finally{s.lock=false;panel.inert=false}
}
if(typeof window.addEventListener==='function')window.addEventListener('pagehide',()=>{disposePaper(paperSession);scanTransfer=null})
