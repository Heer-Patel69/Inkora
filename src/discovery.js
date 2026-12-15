let mapView=false,focusShop='',viewport,resizeMap
const hasPoint=s=>Number.isFinite(s?.lat)&&Number.isFinite(s?.lon)
const externalMap=s=>hasPoint(s)?'<a class="maplink" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat='+s.lat+'&amp;mlon='+s.lon+'#map=17/'+s.lat+'/'+s.lon+'">'+icon('Navigation',15)+' OpenStreetMap</a>':''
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
  cards.push(link('/s/'+s.id,'<span class="retTag">'+(isFav?'★ Saved':'Last visited')+'</span><strong>'+esc(s.name)+'</strong><small>'+(s.online?'Online · ~'+s.wait+' min':'Offline')+(pref?' · '+(pref.mode||'B&W')+' · '+(pref.layout?.nup||1)+'-up':'')+'</small>','retCard'))
 }
 if(!cards.length)return ''
 return `<section class="retentionBar"><div class="row"><h3>${tr('Pick up where you left off')}</h3></div><div class="retChips">${cards.join('')}</div></section>`
}
function home(){
 main.innerHTML=`<section class="hero"><div class="copy"><div class="eyebrow"><i></i> InkOra · <span>${tr('Local print network')}</span></div><h1><em>${tr('Send your files')}</em><br><span>${tr('before you reach the shop.')}<svg viewBox="0 0 210 15" preserveAspectRatio="none"><path fill="#00bbdf" d="M1 10Q65 -6 204 6Q216 9 205 12Q109 6 6 15Z"/></svg></span></h1>
 <p>Choose a nearby print shop, set your print options and collect your order when it is ready.</p>
 <form id="search">${icon('MapPin',22)}<input type="search" name="q" aria-label="Area, shop or PIN code" placeholder="Enter area, shop or PIN code" value="${esc(query)}"><button class="dark">${tr('Find a print shop')} ${icon('ArrowRight')}</button></form>
 <div class="quick">${btn('geo',icon('LocateFixed',17)+' Use my current location','loc')}${welcome()}</div></div>${printStory()}</section>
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
 <div class="identity">${storefront(shops.indexOf(s))}<div><h3 translate="no">${esc(s.name)}</h3><div class="muted">${icon('MapPin',15)}${esc(tr(s.address.split(',')[0]))}${d!=null?' · '+Number(d.toFixed(1))+' km':''}</div></div>${mapView&&hasPoint(s)?btn('focus:'+s.id,icon('LocateFixed'),'plain','aria-label="Show on map"'):''}</div>
 <div class="row">${status(s.online?'Online':'Offline',s.online)}<span class="muted">${icon('Clock',16)}${s.online?'~'+s.wait+' '+tr('min wait'):'Unavailable'}</span></div>
 <div class="rates"><div><i></i>B&W <strong>${money(s.bw)}</strong>/page</div><div><i class="cmy"></i>Colour <strong>${s.colour?money(s.color):'—'}</strong>${s.colour?'/page':''}</div></div>
 <div class="cardfoot">${link('/shop/'+s.id,(s.online?'Print here':'View shop')+icon('ArrowRight',18),'shopbtn')}${btn('toggleSaveShop:'+s.id,isSaved?'★':'☆','outline saveShopBtn'+(isSaved?' saved':''),'aria-label="Save shop" aria-pressed="'+(isSaved?'true':'false')+'"')}${mapView?externalMap(s):''}</div></article>`
}
function cards(){
 resizeMap?.disconnect()
 const favSet=new Set(savedShops())
 const list=shops.filter(s=>(s.name+' '+s.address+' '+s.pin+' '+s.address.split(',').flatMap(x=>dictionary.get(x.trim())||[]).join(' ')).toLowerCase().includes(query.trim().toLowerCase())&&(filter==='All shops'||s.online&&(filter!=='Colour'||s.colour))).sort((a,b)=>b.online-a.online||(favSet.has(b.id)-favSet.has(a.id))||(sort==='Nearest'?(distance(a)??1e5)-(distance(b)??1e5):sort==='Shortest wait'?a.wait-b.wait:a.bw-b.bw))
 const points=list.filter(hasPoint)
 if(!points.some(s=>s.id===focusShop))focusShop=points[0]?.id
 const map=mapView&&points.length
 $('#results').innerHTML=`<div class="context">${icon('MapPin',16)} ${esc(query.trim()||(geo?tr('Current location'):tr('Ahmedabad, Gujarat')))} <b>·</b> ${list.length} ${tr('shops')} <small>Demo</small>${query||geo?btn('clear','Clear','plain'):''}</div>
 ${mapView&&!map&&list.length?'<p>Map coordinates unavailable for these shops.</p>':''}
 <div class="${map?'maplayout':''}">${map?'<div id="atlas" aria-label="Shop locations"><div id="tiles"></div><div id="pins"></div><div class="controls">'+btn('zoom:1','+','','aria-label="Zoom in"')+btn('zoom:-1','−','','aria-label="Zoom out"')+btn('fit',icon('LocateFixed'),'','aria-label="Fit shops"')+'</div><div id="mapinfo"></div><div id="mapnotice" hidden>Map tiles unavailable. Open a shop in OpenStreetMap.</div><a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></div>':''}
 <div class="grid">${list.map(shopCard).join('')}</div></div>${list.length?'':box('No matching shops',`<p>${query.trim()?'No shops match “'+esc(query.trim())+'”.':'No shops match this filter.'}${filter!=='All shops'?' Active filter: <strong>'+esc(tr(filter))+'</strong>.':''}</p>${btn('clear','Show all shops','dark')}`)}`
 if(map)mountMap(points)
}
function projected(s,z){
 const scale=256*2**z,lat=Math.max(-85,Math.min(85,s.lat))*Math.PI/180
 return [(s.lon+180)/360*scale,(1-Math.asinh(Math.tan(lat))/Math.PI)/2*scale]
}
function mountMap(points){
 const el=$('#atlas')
 let drag
 function fit(){
 let z=16,x,y
 do{
 const coords=points.map(p=>projected(p,z))
 x=coords.map(c=>c[0]);y=coords.map(c=>c[1])
 if(Math.max(...x)-Math.min(...x)<el.clientWidth-130&&Math.max(...y)-Math.min(...y)<el.clientHeight-210)break
 }while(--z>1)
 viewport={points,z,x:(Math.max(...x)+Math.min(...x))/2,y:(Math.max(...y)+Math.min(...y))/2+25,fit}
 paintMap()
 }
 el.onpointerdown=e=>{
 if(e.target.closest('button,a,#mapinfo'))return
 drag=[e.clientX,e.clientY,viewport.x,viewport.y]
 el.setPointerCapture(e.pointerId)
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
 fit()
 resizeMap=new ResizeObserver(()=>{if(el.isConnected)paintMap()})
 resizeMap.observe(el)
}
function paintMap(){
 const {x,y,z,points}=viewport,el=$('#atlas'),tiles=$('#tiles')
 if(!el)return
 const l=x-el.clientWidth/2,t=y-el.clientHeight/2
 const keep=new Set()
 for(let i=Math.floor(l/256);i<(l+el.clientWidth)/256;i++)for(let j=Math.floor(t/256);j<(t+el.clientHeight)/256;j++){
 if(i<0||j<0||Math.max(i,j)>=2**z)continue
 const key='tile-'+z+'-'+i+'-'+j
 let img=document.getElementById(key)
 if(!img){
 img=new Image(256,256);img.alt='';img.id=key;img.draggable=false
 img.onerror=()=>{img.hidden=true;if(img.isConnected)$('#mapnotice').hidden=false}
 img.onload=()=>{if(img.isConnected)$('#mapnotice').hidden=true}
 img.src='https://tile.openstreetmap.org/'+z+'/'+i+'/'+j+'.png'
 tiles.append(img)
 }
 img.style.left=Math.round(i*256-l)+'px';img.style.top=Math.round(j*256-t)+'px';keep.add(img)
 }
 for(const img of [...tiles.children])if(!keep.has(img))img.remove()
 $('#pins').innerHTML=points.map(s=>{
 const [px,py]=projected(s,z)
 const compact=points.some(other=>{const [ox,oy]=projected(other,z);return other!==s&&Math.abs(ox-px)<77&&Math.abs(oy-py)<36})
 return btn('pin:'+s.id,(compact?String(points.indexOf(s)+1):icon('Store',15)+(s.online?money(s.bw):tr('Offline'))),'pin '+(compact?'compact ':'')+(focusShop===s.id?'picked':''),'style="left:'+(px-l)+'px;top:'+(py-t)+'px" aria-label="'+esc(s.name)+'"')
 }).join('')
 const s=shop(focusShop)
 $('#mapinfo').innerHTML='<div><strong translate="no">'+esc(s.name)+' · '+money(s.bw)+'</strong><br>'+externalMap(s)+'</div>'+link('/shop/'+s.id,s.online?'Print here':'View shop','dark')
}
function positionMap(key,i){
 if(key==='fit')return viewport.fit()
 if(key==='zoom'){
 const z=Math.min(18,Math.max(2,viewport.z+Number(i)))
 viewport.x*=2**(z-viewport.z);viewport.y*=2**(z-viewport.z);viewport.z=z
 }else{
 focusShop=i
 const s=shop(i)
 ;[viewport.x,viewport.y]=projected(s,viewport.z)
 $$('.maplayout .card').forEach(card=>card.classList.toggle('chosen',card.querySelector('.shopbtn').getAttribute('href')==='/shop/'+i))
 if(key==='pin')$('.chosen')?.scrollIntoView({block:'nearest'})
 else $('#atlas').scrollIntoView({block:'nearest'})
 }
 paintMap()
}

