let mapView=false,focusShop='',viewport,resizeMap,mapGen=0

const hasPoint=s=>Number.isFinite(Number(s?.lat))&&Number.isFinite(Number(s?.lon))&&s?.lat!==null&&s?.lon!==null&&(Number(s.lat)!==0||Number(s.lon)!==0)
const externalMap=s=>hasPoint(s)?'<a class="maplink" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat='+Number(s.lat)+'&amp;mlon='+Number(s.lon)+'#map=17/'+Number(s.lat)+'/'+Number(s.lon)+'">'+icon('Navigation',15)+' '+tr('Open directions')+'</a>':s?.address?'<a class="maplink" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/search?query='+encodeURIComponent(s.address+' '+(s.pin||''))+'">Find address on OpenStreetMap</a>':''
function disposeMap(){mapGen++;resizeMap?.disconnect?.();resizeMap=null}
function retentionBar(){
 const favIds=savedShops(),lastId=storeGet('inkLastShopId'),pref=savedPrintPref()
 const ready=(data.orders||[]).find(o=>o.status==='Ready'||o.status==='Printing'||o.status==='Queued')
 const cards=[]
 if(ready)cards.push(link('/orders/'+ready.id,'<span class="retTag ready">'+(ready.status==='Ready'?'Ready pickup':'Active job')+'</span><strong>'+esc(shop(ready.shop)?.name||'Order #'+ready.id)+'</strong><small>'+(ready.code?'Code '+esc(ready.code)+' · ':'')+'Tap to view</small>','retCard'))
 for(const s of shops){
  const d=loadShopDraft(s.id);if(!d)continue
  const fc=d.groups.reduce((n,g)=>n+(g.files?.length||0),0)
  cards.push(link('/s/'+s.id,'<span class="retTag ready">Resume draft</span><strong>'+esc(s.name)+'</strong><small>'+fc+' '+(fc===1?'file':'files')+' · '+(d.groups[0]?.mode||'B&W')+' · '+(d.groups[0]?.layout?.nup||1)+'-up</small>','retCard'))
  if(cards.length>=3)break
 }
 const seen=new Set()
 for(const sid of [...favIds,lastId].filter(Boolean)){
  if(seen.has(sid)||cards.length>=3)continue;seen.add(sid)
  const s=shops.find(x=>x.id===sid);if(!s)continue
  const isFav=favIds.includes(sid)
  cards.push(link('/s/'+s.id,'<span class="retTag">'+(isFav?'★ Saved':'Last visited')+'</span><strong>'+esc(s.name)+'</strong><small>'+(data.cloud?shopOrderLabel(s):s.online?'Online · ~'+s.wait+' min':'Offline')+(pref?' · '+(pref.mode||'B&W')+' · '+(pref.layout?.nup||1)+'-up':'')+'</small>','retCard'))
 }
 if(!cards.length)return ''
 return `<section class="retentionBar"><div class="row"><h3>${tr('Pick up where you left off')}</h3></div><div class="retChips">${cards.join('')}</div></section>`
}
function home(){
 main.innerHTML=`<section class="hero networkHero"><div class="copy"><div class="eyebrow"><i></i> PrintFlix · <span>${tr('Local print network')}</span></div><h1><em>${data.cloud?tr('Print from your phone.'):tr('Send your files')}</em><br><span>${data.cloud?tr('Pick up nearby.'):tr('before you reach the shop.')}<svg viewBox="0 0 210 15" preserveAspectRatio="none"><path fill="#00bbdf" d="M1 10Q65 -6 204 6Q216 9 205 12Q109 6 6 15Z"/></svg></span></h1>
 <p>${data.cloud?tr('Find a print shop, upload your file and see the price before you order.'):'Choose a nearby print shop, set your print options and collect your order when it is ready.'}</p>
 <form id="search">${icon('MapPin',22)}<input type="search" name="q" aria-label="Area, shop or PIN code" placeholder="Enter area, shop or PIN code" value="${esc(query)}"><button class="dark">${tr('Find a print shop')} ${icon('ArrowRight')}</button></form>
 <div class="quick">${btn('geo',icon('LocateFixed',17)+' Use my current location','loc')}${welcome()}</div></div>${data.cloud?pocketPrint():printStory()}</section>
 ${ribbon()}${retentionBar()}${services()}<section id="near"><div class="row heading"><h2>Nearby print shops</h2><div class="actions"><div class="toggle">${['List','Map'].map((label,i)=>btn('view:'+i,icon(i?'MapPin':'LayoutDashboard',17)+label,i===+mapView?'activeView':'','aria-pressed="'+(i===+mapView)+'"')).join('')}</div>${btn('filter',icon('SlidersHorizontal',17)+' '+(filter==='All shops'?'Filters':filter),'outline')}${btn('sort',icon('ArrowUpDown',17)+sort+icon('ChevronDown',15),'outline')}</div></div>
 <div id="results"></div></section>
 ${inkSentence()}${journey()}${stepsPath()}${community()}${homeBottom()}${mobileDock()}`
 cards()
 setupJourney()

 $('#search input').oninput=e=>{query=e.target.value;cards()}
}
function distance(s){
 if(!geo)return s.km
 if(!hasPoint(s))return null
 const rad=Math.PI/180
 return 12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((geo.latitude-s.lat)*rad/2)**2+Math.cos(geo.latitude*rad)*Math.cos(s.lat*rad)*Math.sin((geo.longitude-s.lon)*rad/2)**2)))
}
function shopCard(s){
 const d=distance(s),isSaved=savedShops().includes(s.id)
 return `<article class="card ${mapView&&s.id===focusShop?'chosen':''}">
 <div class="identity">${storefront(shops.indexOf(s))}<div><h3 translate="no">${esc(s.name)}</h3><div class="muted">${icon('MapPin',15)}${esc(tr(s.address.split(',')[0]))}${geo&&d!=null?' · ~'+Number(d.toFixed(1))+' km (approx.)':!hasPoint(s)?' · <small>Location pin not set</small>':''}</div></div>${mapView&&hasPoint(s)?btn('focus:'+s.id,icon('LocateFixed'),'plain','aria-label="Show on map"'):''}</div>
 <div class="row">${status(s.preview?'Preview only':data.cloud?shopOrderLabel(s):s.online?'Online':'Offline',s.online)}<span class="muted">${icon('Clock',16)}${data.cloud?(s.online?(s.ordering?.eta?'~'+s.ordering.eta+' min':'Pay at Shop'):'View hours'):s.online?'~'+s.wait+' '+tr('min wait'):'Unavailable'}</span></div>
 <div class="rates"><div><i></i>B&W <strong>${money(s.bw)}</strong>/page</div><div><i class="cmy"></i>Colour <strong>${s.colour?money(s.color):'—'}</strong>${s.colour?'/page':''}</div></div>
 <div class="cardfoot">${link('/shop/'+s.id,(s.online?(data.cloud?'Order prints':'Print here'):'View shop')+icon('ArrowRight',18),'shopbtn')}${btn('toggleSaveShop:'+s.id,isSaved?'★':'☆','outline saveShopBtn'+(isSaved?' saved':''),'aria-label="Save shop" aria-pressed="'+(isSaved?'true':'false')+'"')}${mapView?externalMap(s):''}</div></article>`
}
function cards(){
 if(data.loading||data.loadFailed){$('#results').innerHTML=data.loading?brandLoading('Loading nearby shops…'):btn('refreshState','Retry loading shops');return}
 resizeMap?.disconnect?.()
 const favSet=new Set(savedShops())
 const list=shops.filter(s=>(s.name+' '+s.address+' '+s.pin+' '+s.address.split(',').flatMap(x=>dictionary.get(x.trim())||[]).join(' ')).toLowerCase().includes(query.trim().toLowerCase())&&(filter==='All shops'||s.online&&(filter!=='Colour'||s.colour))).sort((a,b)=>b.online-a.online||(favSet.has(b.id)-favSet.has(a.id))||(sort==='Nearest'?(distance(a)??1e5)-(distance(b)??1e5):sort==='Shortest wait'?a.wait-b.wait:a.bw-b.bw))
 const points=list.filter(hasPoint)
 if(!points.some(s=>s.id===focusShop))focusShop=points[0]?.id||''
 const map=mapView
 const mapCenterPoints=points.length?points:[{id:'default-center',name:'Ahmedabad, Gujarat',lat:23.0225,lon:72.5714,bw:0,online:false,fallback:true}]
 const nextKey=mapCenterPoints.map(p=>p.id+':'+p.lat+':'+p.lon).join('|')
 const keepVp=!!(viewport&&viewport.pointsKey===nextKey&&$('#atlas'))
 $('#results').innerHTML=`<div class="context">${icon('MapPin',16)} ${esc(query.trim()||(geo?tr('Current location'):tr('Ahmedabad, Gujarat')))} <b>·</b> ${list.length} ${tr('shops')} <small>${data.cloud?'Pilot':'Demo'}</small>${query||geo?btn('clear','Clear','plain'):''}</div>
 ${mapView&&!points.length&&list.length?'<p class="mapFallbackNote">No shop pins placed yet. Browse OpenStreetMap below or select a shop to view its address.</p>':''}
 <div class="${map?'maplayout':''}">${map?'<div id="atlas" aria-label="Shop locations"><div id="tiles"></div><div id="pins"></div><div class="controls">'+btn('zoom:1','+','','aria-label="Zoom in"')+btn('zoom:-1','−','','aria-label="Zoom out"')+btn('fit',icon('LocateFixed'),'','aria-label="Fit shops"')+'</div><div id="mapinfo"></div><div id="mapnotice" hidden><span>'+tr('Map unavailable. Browse shops by address.')+'</span> '+btn('retryMap',tr('Retry map'),'outline')+'</div><a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div>':''}
 <div class="grid">${list.map(shopCard).join('')}</div></div>${list.length?'':box('No matching shops',`<p>${query.trim()?'No shops match “'+esc(query.trim())+'”.':'No shops match this filter.'}${filter!=='All shops'?' Active filter: <strong>'+esc(tr(filter))+'</strong>.':''}</p>${btn('clear','Show all shops','dark')}`)}`
 if(map)mountMap(mapCenterPoints,keepVp,nextKey)
}
function projected(s,z){
 const scale=256*2**z,lat=Math.max(-85,Math.min(85,Number(s.lat)))*Math.PI/180
 return [(Number(s.lon)+180)/360*scale,(1-Math.asinh(Math.tan(lat))/Math.PI)/2*scale]
}
function mapTile(key,i,j,z,x,y,tiles,notify){
 let img=document.getElementById(key)
 if(!img){
  img=new Image(256,256);img.alt='';img.id=key;img.draggable=false
  img.referrerPolicy='strict-origin-when-cross-origin'
  img.decoding='async'
  if(i===Math.floor(x/256)&&j===Math.floor(y/256))img.fetchPriority='high'
  img.dataset.state='loading'
  const finish=state=>{
   if(!img.isConnected)return
   img.dataset.state=state;img.hidden=state==='failed'
   notify()
  }
  const deadline=setTimeout(()=>finish('slow'),4000)
  img.onerror=()=>{clearTimeout(deadline);finish('failed')}
  img.onload=()=>{clearTimeout(deadline);finish('loaded')}
  tiles.append(img)
  img.src='https://tile.openstreetmap.org/'+z+'/'+i+'/'+j+'.png'
 }
 return img
}
function updateMapNotice(){
 const el=$('#mapnotice');if(!el)return
 const states=[...$('#tiles').children].map(img=>img.dataset.state)
 el.hidden=!states.some(st=>st==='failed'||st==='slow')
 if(el.hidden)return
 el.querySelector('span').textContent=tr(states.includes('loaded')?'Map partially unavailable':'Map unavailable. Browse shops by address.')
}
function mountMap(points,keepVp=false,pointsKey=''){
 const el=$('#atlas');if(!el)return
 const gen=++mapGen
 let drag
 function fit(){
  const ew=(el.clientWidth||640),eh=Math.max(280,el.clientHeight||420)
  let z=points.length===1?15:16,x,y
  do{
   const coords=points.map(p=>projected(p,z))
   x=coords.map(c=>c[0]);y=coords.map(c=>c[1])
   if(points.length===1||(Math.max(...x)-Math.min(...x)<ew-130&&Math.max(...y)-Math.min(...y)<eh-180))break
  }while(--z>2)
  viewport={points,pointsKey,z,x:(Math.max(...x)+Math.min(...x))/2,y:(Math.max(...y)+Math.min(...y))/2+20,fit}
  paintMap()
 }
 el.onpointerdown=e=>{
  if(e.target.closest('button,a,#mapinfo'))return
  drag=[e.clientX,e.clientY,viewport.x,viewport.y]
  el.setPointerCapture?.(e.pointerId)
 }
 el.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
  $('#tiles').style.transform=$('#pins').style.transform='translate('+dx+'px,'+dy+'px)'
 }
 el.onpointercancel=el.onpointerup=e=>{
  if(!drag)return
  viewport.x=drag[2]-e.clientX+drag[0];viewport.y=drag[3]-e.clientY+drag[1];drag=null
  $('#tiles').style.transform=$('#pins').style.transform=''
  paintMap()
 }
 if(keepVp&&viewport){viewport.points=points;viewport.fit=fit;paintMap()}
 else fit()
 if(typeof ResizeObserver!=='undefined'){
  resizeMap=new ResizeObserver(()=>{if(el.isConnected&&gen===mapGen)paintMap()})
  resizeMap.observe(el)
 }
}
function paintMap(){
 if(!viewport)return
 const {x,y,z,points}=viewport,el=$('#atlas'),tiles=$('#tiles')
 if(!el||!tiles)return
 const ew=(el.clientWidth||640),eh=Math.max(280,el.clientHeight||420)
 const l=x-ew/2,t=y-eh/2
 const keep=new Set()
 for(let i=Math.floor(l/256);i<(l+ew)/256;i++)for(let j=Math.floor(t/256);j<(t+eh)/256;j++){
  if(i<0||j<0||Math.max(i,j)>=2**z)continue
  const key='tile-'+z+'-'+i+'-'+j
  const img=mapTile(key,i,j,z,x,y,tiles,updateMapNotice)
  img.style.left=Math.round(i*256-l)+'px';img.style.top=Math.round(j*256-t)+'px';keep.add(img)
 }
 for(const img of [...tiles.children])if(!keep.has(img))img.remove()
 updateMapNotice()
 $('#pins').innerHTML=points.filter(s=>!s.fallback).map(s=>{
  const [px,py]=projected(s,z)
  const compact=points.filter(p=>!p.fallback).some(other=>{const [ox,oy]=projected(other,z);return other!==s&&Math.abs(ox-px)<77&&Math.abs(oy-py)<36})
  return btn('pin:'+s.id,(compact?String(points.indexOf(s)+1):icon('Store',15)+(s.online?money(s.bw):data.cloud?shopOrderLabel(s):tr('Offline'))),'pin '+(compact?'compact ':'')+(focusShop===s.id?'picked':''),'style="left:'+(px-l)+'px;top:'+(py-t)+'px" aria-label="'+esc(s.name)+'"')
 }).join('')
 const realPoints=points.filter(s=>!s.fallback)
 const s=shop(focusShop)||realPoints[0]
 if(s)$('#mapinfo').innerHTML='<div><strong translate="no">'+esc(s.name)+' · '+money(s.bw)+'</strong><br>'+externalMap(s)+'</div>'+link('/shop/'+s.id,s.online?(data.cloud?'Order prints':'Print here'):'View shop','dark')
 else $('#mapinfo').innerHTML='<div><strong>OpenStreetMap</strong><br><small>'+tr('Drag or zoom to explore')+'</small></div>'
}
function unproject(px,py,z){
 const scale=256*2**z,lon=(px/scale)*360-180,n=Math.PI-2*Math.PI*(py/scale),lat=180/Math.PI*Math.atan(0.5*(Math.exp(n)-Math.exp(-n)))
 return [Math.max(-85,Math.min(85,lat)),Math.max(-180,Math.min(180,lon))]
}
let ownerMapVp=null
function updateOwnerMapFromInputs(){
 const f=$('#savePin'),el=$('#ownerAtlas')
 if(!f||!el||!ownerMapVp)return
 const lat=Number(f.elements.lat?.value),lon=Number(f.elements.lon?.value)
 if(Number.isFinite(lat)&&Number.isFinite(lon)&&(lat!==0||lon!==0)){
  ownerMapVp.pinLat=lat;ownerMapVp.pinLon=lon
  const [px,py]=projected({lat,lon},ownerMapVp.z)
  ownerMapVp.x=px;ownerMapVp.y=py
 }
 paintOwnerMap()
}
function ownerMapNotice(){
 const el=$('#ownerMapNotice')
 if(el)el.hidden=!$('#ownerTiles').querySelector('[data-state="failed"],[data-state="slow"]')
}
function paintOwnerMap(){
 const el=$('#ownerAtlas'),tiles=$('#ownerTiles'),pins=$('#ownerPins')
 if(!el||!tiles||!ownerMapVp||typeof Image==='undefined'||typeof document?.getElementById!=='function')return
 const {x,y,z,pinLat,pinLon}=ownerMapVp
 const ew=Math.max(280,el.clientWidth||520),eh=Math.max(220,el.clientHeight||260)
 const l=x-ew/2,t=y-eh/2,keep=new Set()
 for(let i=Math.floor(l/256);i<(l+ew)/256;i++)for(let j=Math.floor(t/256);j<(t+eh)/256;j++){
  if(i<0||j<0||Math.max(i,j)>=2**z)continue
  const key='otile-'+z+'-'+i+'-'+j
  const img=mapTile(key,i,j,z,x,y,tiles,ownerMapNotice)
  img.style.left=Math.round(i*256-l)+'px';img.style.top=Math.round(j*256-t)+'px';keep.add(img)
 }
 for(const img of [...tiles.children])if(!keep.has(img))img.remove()
 ownerMapNotice()
 if(Number.isFinite(pinLat)&&Number.isFinite(pinLon)){
  const [px,py]=projected({lat:pinLat,lon:pinLon},z)
  pins.innerHTML='<span class="pin picked ownerPinDot" style="left:'+(px-l)+'px;top:'+(py-t)+'px">'+icon('MapPin',15)+' Shop pin</span>'
  const lnk=$('#ownerOsmLink');if(lnk)lnk.href='https://www.openstreetmap.org/?mlat='+pinLat.toFixed(6)+'&mlon='+pinLon.toFixed(6)+'#map=17/'+pinLat.toFixed(6)+'/'+pinLon.toFixed(6)
 }else pins.innerHTML=''
}
function mountOwnerMapPicker(s){
 const el=$('#ownerAtlas'),f=$('#savePin')
 if(!el||!f||typeof Image==='undefined')return
 const has=hasPoint(s)
 const initLat=has?Number(s.lat):23.0225,initLon=has?Number(s.lon):72.5714,z=has?16:12
 const [x,y]=projected({lat:initLat,lon:initLon},z)
 ownerMapVp={x,y,z,pinLat:has?initLat:null,pinLon:has?initLon:null}
 paintOwnerMap()
 let drag=null,moved=false
 el.onpointerdown=e=>{
  if(e.target.closest('button,a'))return
  drag=[e.clientX,e.clientY,ownerMapVp.x,ownerMapVp.y];moved=false
  el.setPointerCapture?.(e.pointerId)
 }
 el.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
  if(Math.abs(dx)>4||Math.abs(dy)>4)moved=true
  $('#ownerTiles').style.transform=$('#ownerPins').style.transform='translate('+dx+'px,'+dy+'px)'
 }
 el.onpointercancel=el.onpointerup=e=>{
  if(!drag)return
  const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
  ownerMapVp.x=drag[2]-dx;ownerMapVp.y=drag[3]-dy;drag=null
  $('#ownerTiles').style.transform=$('#ownerPins').style.transform=''
  if(!moved){
   const r=el.getBoundingClientRect(),ew=Math.max(280,el.clientWidth||520),eh=Math.max(220,el.clientHeight||260)
   const px=ownerMapVp.x-ew/2+(e.clientX-r.left),py=ownerMapVp.y-eh/2+(e.clientY-r.top)
   const [lat,lon]=unproject(px,py,ownerMapVp.z)
   ownerMapVp.pinLat=lat;ownerMapVp.pinLon=lon
   if(f.elements.lat)f.elements.lat.value=lat.toFixed(6)
   if(f.elements.lon)f.elements.lon.value=lon.toFixed(6)
   toast('Pinned on OpenStreetMap — click Save map pin')
  }
  paintOwnerMap()
 }
 f.elements?.lat?.addEventListener?.('change',updateOwnerMapFromInputs)
 f.elements?.lon?.addEventListener?.('change',updateOwnerMapFromInputs)
}
function positionMap(key,i){
 if(key==='retryMap'){
  const owner=!!$('#ownerAtlas'),tiles=$(owner?'#ownerTiles':'#tiles')
  for(const img of [...tiles.children])if(img.dataset.state!=='loaded')img.remove()
  return owner?paintOwnerMap():paintMap()
 }
 if(!viewport&&key!=='ownerMapZoom')return
 if(key==='fit')return viewport.fit()
 if(key==='zoom'||key==='ownerMapZoom'){
  const vp=key==='ownerMapZoom'?ownerMapVp:viewport;if(!vp)return
  const z=Math.min(18,Math.max(2,vp.z+Number(i)))
  vp.x*=2**(z-vp.z);vp.y*=2**(z-vp.z);vp.z=z
  if(key==='ownerMapZoom')return paintOwnerMap()
 }else{
  focusShop=i
  const s=shop(i)
  ;[viewport.x,viewport.y]=projected(s,viewport.z)
  $$('.maplayout .card').forEach(card=>card.classList.toggle('chosen',card.querySelector('.shopbtn')?.getAttribute('href')==='/shop/'+i))
  if(key==='pin')$('.chosen')?.scrollIntoView({block:'nearest'})
  else $('#atlas')?.scrollIntoView({block:'nearest'})
 }
 paintMap()
}

function shopOrderLabel(s){
 if(s.ordering?.reason==='printer_offline')return 'Printer offline'
 if(s.ordering?.payAtShop)return 'Taking orders'
 if(['hours','closed'].includes(s.ordering?.reason))return 'Closed'
 return s.ordering?'Orders paused':'Checking availability'
}

function pocketPrint(){
 return `<figure class="pocketPrint" aria-label="A PDF goes from your phone to a printer for local pickup">
 <svg viewBox="0 0 560 366" fill="none" stroke="#131f32" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
 <defs><pattern id="pfHalftone" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.5" stroke="none" fill="#203955" opacity=".16"/></pattern>
 <clipPath id="pfExit"><path d="M225 234H471V352H225z"/></clipPath></defs>
 <ellipse cx="284" cy="179" rx="245" ry="166" fill="url(#pfHalftone)" stroke="none"/>
 <ellipse cx="288" cy="325" rx="249" ry="12" fill="#162642" opacity=".12" stroke="none"/>
 <path d="M95 98Q214 -25 329 98" stroke-width="4" stroke-dasharray="4 10" stroke="#007e96" class="sendPath"/>
 <g transform="translate(23 105) rotate(-9 73 105)"><rect x="3" y="6" width="141" height="221" rx="23" fill="#152231"/><rect width="140" height="221" rx="23" fill="white"/>
 <path d="M52 14h35"/><rect x="13" y="30" width="114" height="128" fill="#b8f0ff" stroke="none" rx="12"/>
 <path d="M43 53h40l14 15v63H43z" fill="white" stroke-width="3"/><path d="M83 53v15h14M54 80h28" stroke-width="3"/>
 <rect x="28" y="89" width="60" height="28" rx="6" fill="#d70b67" stroke="none"/>
 <text x="58" y="109" text-anchor="middle" font-size="17" font-weight="800" fill="white" stroke="none">PDF</text>
 <rect x="13" y="167" width="114" height="40" rx="10" fill="#03c6e6" stroke="none"/>
 <text x="70" y="193" text-anchor="middle" font-weight="800" font-size="18" fill="#111f31" stroke="none">Print ↗</text></g>
 <path d="M239 158l12-63h195l14 63" fill="#293b53"/><path d="M274 132V40h141v92" fill="white"/>
 <path d="M293 64h74M293 79h98" stroke="#b5ced8"/>
 <path d="M195 164l38-48q6-8 16-8h202q11 0 17 8l35 48" fill="#ffda36"/>
 <rect x="190" y="154" width="318" height="124" rx="22" fill="#fff"/>
 <path d="M192 199h314"/><circle cx="473" cy="178" r="8" fill="#2bd4aa" stroke-width="3"/>
 <path d="M214 177h24" stroke="#00bfdf" stroke-width="9"/><path d="M247 177h24" stroke="#ff4192" stroke-width="9"/><path d="M280 177h24" stroke="#ffd000" stroke-width="9"/>
 <rect x="224" y="220" width="249" height="46" rx="9" fill="#172538"/>
 <g clip-path="url(#pfExit)"><g class="printedPage">
 <path d="M259 234h176l17 91H239Z" fill="white" stroke-width="4"/>
 <path d="M272 254h75M269 268h65" stroke="#53647b"/><path d="M264 301l34-22 31 22 58-46 43 46" fill="#00c5e6" stroke="none"/>
 <circle cx="408" cy="261" r="11" stroke="none" fill="#ff4192"/><path d="M344 301l41-29 45 29" fill="#ffce00" stroke="none"/></g></g>
 <g class="readyTick"><circle cx="485" cy="95" r="39" fill="#00dba5"/><path d="M468 94l12 13 23-25" stroke-width="8"/></g>
 <path d="M36 51v28M22 65h28M529 271v24M517 283h24" stroke="#d31e73"/></svg></figure>`
}
