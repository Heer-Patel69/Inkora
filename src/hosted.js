let liveOwner,liveSocket,liveTimer
function watchOwner(id){
 if(liveOwner===id)return
 liveOwner=id
 clearTimeout(liveTimer)
 liveSocket?.close()
 if(!id||typeof WebSocket==='undefined')return
 const refresh=async()=>{
  if(liveOwner!==id||document.hidden||busy||dialog.open)return
  const dirty=Array.from(main.querySelectorAll('input')).some(i=>i.type==='checkbox'?i.checked!==i.defaultChecked:i.value!==i.defaultValue)
  if(dirty)return toast('Shop changed in another tab. Reload to see the latest values.')
  const latest=await api('state')
  if(liveOwner!==id||busy||dialog.open)return
  data=latest;shops=data.shops;render()
 }
 const connect=()=>{
  if(liveOwner!==id)return
  const socket=new WebSocket('wss://'+location.host+'/live')
  liveSocket=socket
  socket.onmessage=event=>{if(event.data==='refresh')refresh().catch(()=>toast('Refresh unavailable'))}
  socket.onclose=()=>{
   if(liveOwner!==id||liveSocket!==socket)return
   liveTimer=setTimeout(async()=>{
    try{await refresh()}catch{}
    if(liveOwner===id)connect()
   },60000+Math.random()*30000)
  }
 }
 connect()
}
// The hosted pilot exposes only operations backed by the hosted API.
function hostedPage(route,id){
 const s=data.shop
 watchOwner(route==='merchant'?s?.id:undefined)
 $('header').innerHTML='<div class="wrap bar">'+logo+'<div class="actions">'+languageMenu()+
  (s?link('/merchant','My shop','outline')+btn('logout','Sign out','dark'):link('/login/owner','Sign in','outline')+link('/register','Register shop','dark'))+'</div></div>'
 $('footer').innerHTML='<div class="wrap inkFooter"><div class="footerMeta"><small>PrintFlix &middot; Pilot</small><div class="actions">'+link('/terms','Terms')+link('/privacy','Privacy')+link('/shop-agreement','Shop agreement')+'</div></div></div>'
 if(DIRECT_LEGAL_ROUTES[route]||route==='legal')return false
 if(!route||route==='shops'){
  main.innerHTML='<section class="hero"><div class="copy"><div class="eyebrow"><i></i> PrintFlix pilot</div><h1>Find your local <em>print shop.</em></h1><p>Compare A4 prices and open a shop page. Online orders and payments are paused during setup.</p><form id="search">'+icon('MapPin',22)+'<input type="search" name="q" aria-label="Search shops" placeholder="Shop, area or PIN" value="'+esc(query)+'"><button class="dark">Find shops</button></form></div>'+printStory()+'</section><section id="near"><h2>Print shops</h2><div id="results"></div></section><section class="ownerBanner"><div><h2>Run a print shop?</h2><p>Set your rates and get a QR code for your counter.</p>'+link(s?'/merchant':'/register',s?'Open dashboard':'Register shop','dark')+'</div></section>'
  const show=()=>{
   const rows=shops.filter(x=>[x.name,x.pin,x.address].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
   $('#results').innerHTML=rows.length?'<div class="grid">'+rows.map(shopCard).join('')+'</div>':'<p>'+(query?'No matching shops. Try another PIN or area.':'No shops have published their rates yet.')+'</p>'
  }
  const input=$('#search input')
  input.oninput=()=>{query=input.value;show()}
  $('#search').onsubmit=e=>{e.preventDefault();e.stopPropagation();show();$('#near').scrollIntoView()}
  show()
 }else if(route==='register'||route==='login'&&id==='register'){
  main.innerHTML=shopRegistration('')
  main.querySelectorAll('.signupExtras,.signupReferral,[name="ownerName"],[name="ownerPhone"]').forEach(el=>(el.closest('.signupGrid')||el).remove())
  main.querySelector('[name="termsAccepted"]').checked=false
  main.querySelector('#signupTitle').insertAdjacentHTML('afterend','<p>Your shop stays private until you publish your rates.</p>')
 }else if(route==='login'||route==='merchant'&&!s){
  main.innerHTML=access(true,false,false)
  main.querySelectorAll('.accessForm details,.accessForm small,.accessForm .actions').forEach(el=>el.remove())
  main.querySelector('.accessForm').insertAdjacentHTML('beforeend',link('/register','Register a new shop','outline'))
 }else if(route==='merchant'){
  const url='/s/'+s.slug,code='/qr?shop='+s.slug
  main.innerHTML='<div class="row title"><h1>'+esc(s.name)+'</h1>'+status(s.published?'Published':'Private',s.published)+'</div><div class="split">'+
   box('A4 rates', '<p>'+esc(s.address)+' &middot; '+esc(s.pin)+'</p>'+form('cloudSettings',
   '<input type="hidden" name="version" value="'+s.version+'">'+field('Black and white per page (INR)','bw',s.bw/100,'type="number" min="0.01" step="0.01" max="1000" required')+
   field('Colour per page (INR)','color',s.color/100,'type="number" min="0.01" step="0.01" max="1000" required')+
   '<label class="check"><input name="published" type="checkbox" '+(s.published?'checked':'')+'>Publish my shop name, address and rates on the public directory.</label>','Save shop settings'))+
   box('Shop QR code',s.published?'<img width="212" height="212" src="'+code+'" alt="Your shop QR code">'+link(url,'Open shop page','outline')+'<a class="dark" download="shop-qr.svg" href="'+code+'">Download QR</a>':'<p>Publish your shop to activate its permanent QR link.</p>')+'</div><p class="saBanner">Customer printing is paused. No files, payments or KYC documents are collected here.</p>'
  main.innerHTML+=box('Stock at the counter',
   (data.stock.length?data.stock.map(item=>row(esc(item.sku),esc(item.units))).join(''):'<p>Add the paper or supplies currently on hand.</p>')+
   form('stock','<input type="hidden" name="event" value="'+crypto.randomUUID()+'">'+field('Item','item','','maxlength="60" required placeholder="A4 paper"')+field('Units added (+) or used (-)','delta','','type="number" min="-1000000" max="1000000" step="1" required')+'<small>Manual counts only. No automatic purchases.</small>','Record change'))
 }else if(route==='s'||route==='shop'){
  const shopInfo=shop(id)
  main.innerHTML=shopInfo?box(esc(shopInfo.name),'<p>'+esc(shopInfo.address)+' &middot; '+esc(shopInfo.pin)+'</p>'+row('A4 black and white',money(shopInfo.bw))+row('A4 colour',money(shopInfo.color))+'<p>Online printing is paused. Pickup time is unavailable.</p>'+link('/','All shops','outline')):box('Shop unavailable','<p>This link is invalid or the shop is private.</p>'+link('/','All shops','dark'))
 }else main.innerHTML=box('Unavailable during the pilot',link('/','Find a shop','dark'))
 document.title='PrintFlix · '+(main.querySelector('h1,h2')?.textContent||'Shop directory')
 return true
}
