// Hosted pilot. No local database, simulation endpoints or provider credentials.
const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto')
const qr=require('qrcode'),lucide=require('lucide')
const offers=require('./plan-catalog.cjs')
const db=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY
if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(db)||!key)throw Error('Configure Supabase')
const release=require('./windows.json')
const site='https://printflix.in'
const origins=[process.env.RENDER_EXTERNAL_URL,site,'https://printflix.pages.dev'].filter(Boolean)
const icons=JSON.stringify(Object.fromEntries(Object.entries(lucide).filter(([,v])=>Array.isArray(v))))
const assets={'/favicon.ico':'image/x-icon','/manifest.webmanifest':'application/manifest+json','/printflix-share.png':'image/png',...Object.fromEntries([48,96,180,192,512].map(n=>['/icon-'+n+'.png','image/png'])),'/counter-setup.mp4':'video/mp4','/app.js':'text/javascript','/style.css':'text/css','/referral.svg':'image/svg+xml','/press.svg':'image/svg+xml','/logo.svg':'image/svg+xml','/printer.webp':'image/webp','/jsqr.js':'text/javascript','/jsqr-license.txt':'text/plain'}
const fail=(code,message)=>{throw Object.assign(Error(message),{code})}
async function api(route,{token,method='GET',body,headers={}}={}){
 const res=await fetch(db+route,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(11000)})
 if(res.status===204||res.status===201&&headers.Prefer?.includes('return=minimal'))return null
 const data=await res.json()
 if(res.status===429)fail(429,'Too many attempts. Please wait before trying again.')
 if(!res.ok){
  if(route.endsWith('grant_type=password'))fail(400,'Check your email and password.')
  if(res.status===403)fail(403,'Access denied. Check your shop account and permissions.')
  if(res.status===401)fail(401,'Session expired. Sign in again.')
  if(route.includes('/auth/'))fail(400,data.error_code==='email_not_confirmed'?'Confirm your email first.':data.error_code==='invalid_credentials'?'Check your email and password.':'Account unavailable. Check your details or sign in.')
  if(res.status===409)fail(409,'Shop already registered. Sign in to continue.')
  if(data.code==='P0001'&&route.includes('/rpc/pf_')){
   if(data.message==='No compatible printer online. Try again when the printer is connected.')fail(409,data.message)
   const messages=new Map([['Check pickup code','Check the private backup PIN with the customer.'],['Pickup not authorized','Check the 4 digits. Ask the customer to authorise pickup on their private receipt, then retry within 2 minutes.'],['Label changed','Another order took that number. Retry to assign a new number.'],['Shop rollout required','This shop has not been approved for physical dispatch yet.'],['Check physical count','The order changed. Check the printed sides and refresh.'],['Counter busy','The shop has too many requests right now. Please try later.'],['Counter request exceeds limit','Reduce the page count or copies to meet this shop’s limits.'],['Ordering unavailable or rates changed','The shop’s rates or availability changed. Refresh before placing the order.'],['Request expired','This request has expired. Refresh your orders.'],['Action not allowed','The order changed or the amount is incorrect. Check the order before continuing.']])
   fail(409,messages.get(data.message)||'Operation unavailable. Check limits, status or current rates and try again.')
  }
  fail(503,'Database unavailable. Please try again.')
 }
 return data
}
const shops='/rest/v1/pf_shops',auth='/auth/v1/'
const directory=async(slug=null)=>(await api('/rest/v1/rpc/pf_shop_cards',{method:'POST',body:{p_slug:slug}}))
 .map(s=>({...s,online:s.ordering?.payAtShop===true,colour:s.ordering?.colour!==false,wait:s.ordering?.eta??null,km:null}))
// Keep the owner's configured switches separate from live admission.
function liveSettings(settings,ordering){
 if(!settings)return null
 return {...settings,available:settings.available&&ordering?.payAtShop===true,reason:ordering?.reason||'unavailable',eta:ordering?.eta??null}
}
const clean=(val,min,max)=>{if(typeof val!=='string'||val.trim().length<min||val.trim().length>max)fail(400,'Check the required fields.');return val.trim()}
function profile(b){
 const pin=clean(b.pin,6,6)
 if(!/^\d{6}$/.test(pin))fail(400,'Check your PIN code.')
 return {name:clean(b.shopName,2,60),address:[clean(b.address,3,120),clean(b.city,2,60),clean(b.state,2,60)].join(', '),pin}
}
async function handle(req,res){
 const url=new URL(req.url,'http://localhost'),p=url.pathname
 const send=(v,type='application/json',code=200)=>{res.writeHead(code,{'Content-Type':type});res.end(type==='application/json'?JSON.stringify(v):v)}
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('X-Robots-Tag','noindex')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' https://rsms.me; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 const origin=origins.includes(req.headers.origin)?req.headers.origin:origins[0]
 const secret=process.env.PRINTFLIX_ORIGIN_SECRET
 if(!secret&&process.env.RENDER==='true'&&p!=='/healthz')fail(503,'Service unavailable.')
 if(secret&&p!=='/healthz'){
  const candidate=Buffer.from(req.headers['x-printflix-origin']||'')
  const expected=Buffer.from(secret)
  if(candidate.length!==expected.length||!crypto.timingSafeEqual(candidate,expected))fail(403,'Use the PrintFlix site.')
 }
 const token=req.headers.cookie?.match(/(?:^|; *)__Host-pf=([a-zA-Z0-9._-]+)/)?.[1]
 if(p==='/api/tenant'&&req.method==='GET'){
  if(!token||!secret)fail(401,'Sign in required.')
  const [s]=await api(shops+'?select=id&limit=1',{token})
  if(!s)fail(403,'Owner required.')
  return send({tenant:s.id})
 }
 if(['GET','HEAD'].includes(req.method)){
  if(p==='/healthz')return send({ok:true})
  if(p==='/readyz'){await directory('probe');return send({database:'connected',checkout:false})}
  if(p==='/push-sw.js')return send(fs.readFileSync('public/push-sw.js'),'text/javascript')
  if(p==='/api/referral-qr'){
   const k=String(url.searchParams.get('code')||'')
   if(!/^[A-Z]{1,8}[0-9]{5}$/.test(k))fail(400,'Invalid code')
   res.setHeader('Content-Disposition','attachment; filename="PrintFlix-referral.png"')
   return send(await qr.toBuffer(site+'/register?ref='+k,{width:760,margin:4}),'image/png')
  }
  if(p==='/icons.js')return send('window.icons='+icons,'text/javascript')
  if(p==='/updates/windows.json'||p==='/v1/agents/update-manifest')return send(release)
  const old=p.match(/^\/(?:shop|s)\/(shop-[a-f0-9]{32})\/?$/)
  if(old){
   const [entry]=await directory(old[1])
   if(entry){res.writeHead(302,{Location:'/s/'+entry.id});return res.end()}
  }
  if(p==='/download/PrintFlixSetup.exe'){
   res.setHeader('Content-Disposition','attachment; filename="PrintFlixSetup.exe"')
   return send(fs.readFileSync('agent/PrintFlixSetup.exe'),'application/octet-stream')
  }
  if(Object.hasOwn(assets,p))return send(fs.readFileSync('public'+p),assets[p])
  if(p==='/qr'){
   const slug=url.searchParams.get('shop')
   const [entry]=slug&&/^[a-z0-9-]{1,90}$/.test(slug)?await directory(slug):[]
   if(!entry)fail(404,'Shop not published.')
   const target=url.searchParams.get('products')==='1'?site+'/shop/'+entry.id+'/products':site+'/s/'+entry.id
   if(url.searchParams.get('poster')==='1'){
    const format=url.searchParams.get('format')||'svg'
    if(!['svg','png','pdf'].includes(format))fail(400,'Unsupported poster format.')
    const file=await require('./poster.cjs').poster(entry,site,format)
    if(format!=='svg')res.setHeader('Content-Disposition','attachment; filename="PrintFlix-'+entry.id+'.'+format+'"')
    return send(file,{svg:'image/svg+xml',png:'image/png',pdf:'application/pdf'}[format])
   }
   if(url.searchParams.get('format')==='png')return send(await qr.toBuffer(target,{width:1024,margin:4}),'image/png')
   return send(await qr.toString(target,{type:'svg',margin:4}),'image/svg+xml')
  }
  if(p.startsWith('/v1/public/shops/')){
   const slug=p.slice('/v1/public/shops/'.length)
   const [item]=await directory(slug)
   if(!item)fail(404,'Shop unavailable.')
   const [counter]=await api('/rest/v1/rpc/pf_counter',{method:'POST',body:{p_slug:slug}})
   const ordering=item.ordering
   return send({...item,...counter,version:item.version,stableOrderPath:'/s/'+item.id,ordering,availableForOrdering:!!ordering?.payAtShop})
  }
  if(/^\/(api|v1|agent|download|pickup-qr)\//.test(p))fail(404,'Not available during pilot.')
  return send(fs.readFileSync('public/index.html'),'text/html; charset=utf-8')
 }
 if(req.method!=='POST'||req.headers['x-inkora']!=='1'||(req.headers.origin&&!origins.includes(req.headers.origin)))fail(403,'Request denied.')
 if(p==='/api/retailClean'||p==='/api/supplyClean'){
  if(!token||!secret)fail(403,'Owner required.')
  if(p==='/api/supplyClean'){
   if(await api('/rest/v1/rpc/pf_staff_verified',{method:'POST',body:{},token})!==true)fail(403,'Staff verification required.')
  }else{
   const [shop]=await api(shops+'?select=id&limit=1',{token})
   if(!shop)fail(403,'Owner required.')
  }
  const bytes=[]
  let size=0
  for await(const part of req){if((size+=part.length)>2097152)fail(413,'Photo too large.');bytes.push(part)}
  try{return send(await require('./retail-image.cjs')(Buffer.concat(bytes)),'image/webp')}
  catch{fail(400,'Invalid photo.')}
 }
 if(p==='/api/documentOrder')return require('./print-files.cjs').prepare(req,res,directory,secret,p_slug=>api('/rest/v1/rpc/pf_next_label',{method:'POST',body:{p_slug}}))
 let n=0,chunks=[]
 for await(const c of req){n+=c.length;if(n>10000)fail(413,'Request too large.');chunks.push(c)}
 let b
 try{b=JSON.parse(Buffer.concat(chunks))}catch{fail(400,'Invalid request.')}

 const rpc=(name,body={},authToken)=>api('/rest/v1/rpc/'+name,{method:'POST',body,token:authToken})
 let {catalog,publishedCatalog}=offers
 if(process.env.PF_OFFERS==='yes'&&['/api/state','/api/planQuote','/api/activateTrial'].includes(p)){
  try{({catalog,publishedCatalog}=offers.applyOffers({catalog,publishedCatalog},await rpc('pf_offers')))}
  catch{
   if(p!=='/api/state')fail(503,'Catalog unavailable. Retry shortly.')
   catalog={plans:[]};publishedCatalog={plans:[],unavailable:true}
  }
 }
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
 if(p==='/api/activateTrial'){
  if(!token)fail(401,'Sign in as the shop owner.')
  if(b.confirm!==true||b.version!==publishedCatalog.version)fail(400,'Confirm this plan version.')
  return send(await rpc('pf_membership',{action:'activate',plan:b.plan,term:b.cycle,revision:b.version},token))
 }
 if(p==='/api/planQuote'){
  const quote=require('./plan-quote.cjs')(publishedCatalog,catalog,b)
  if(!quote)fail(400,'Select a published plan, billing cycle and valid device counts.')
  return send(quote)
 }
 if(p==='/api/listing'){
  if(!token)fail(401,'Sign in first.')
  if(typeof b.listed!=='boolean'||!Number.isSafeInteger(b.version))fail(400,'Refresh shop details.')
  const rows=await api(shops+'?published=eq.true&version=eq.'+b.version+'&select=listed',{method:'PATCH',token,headers:{Prefer:'return=representation'},body:{listed:b.listed}})
  if(rows.length!==1)fail(409,'Shop changed. Refresh before editing visibility.')
  return send(rows[0])
 }
 if(p==='/api/routing'){
  if(!token)fail(401,'Sign in first.')
  if(!/^[0-9a-f]{24}$/.test(b.device)||!/^[0-9a-f]{32}$/.test(b.printer)||![b.mono,b.colour,b.duplex].every(v=>typeof v==='boolean')||!(b.mono||b.colour))fail(400,'Select B&W or colour, or disable routing.')
  await rpc('pf_routing',{p_device:b.device,p_printer:b.printer,p_mono:b.mono,p_colour:b.colour,p_duplex:b.duplex},token)
  return send({ok:true})
 }
 if(p==='/api/printerEnrollment'){
  if(!token)fail(401,'Sign in first.')
  const params={}
  if(b.enabled!==undefined){
   if(typeof b.enabled!=='boolean'||!/^[0-9a-f]{24}$/.test(b.device)||!/^[0-9a-f]{32}$/.test(b.printer))fail(400,'Invalid printer.')
   Object.assign(params,{p_device:b.device,p_printer:b.printer,p_enabled:b.enabled})
  }
  return send(await rpc('pf_printer_enrollment',params,token))
 }
 if(p==='/api/documentCommit'){
  const args=require('./print-files.cjs').verify(b.ticket,secret)
  return send(await rpc('p_label' in args?'pf_sorted_document':'pf_create_document_request',args))
 }
 if(p==='/api/documentRead'){
  if(!token||!uuid(b.order))fail(403,'Owner required.')
  const object=await rpc('pf_counter_file',{p_order:b.order,p_cleanup:false},token)
  if(!object)fail(403,'Document unavailable or expired.')
  res.setHeader('X-PF-Object',object)
  return send({})
 }
 async function afterOrder(order,tracking){
  if(order?.documentMode==='UPLOADED'&&['COUNTER_READY','COUNTER_COLLECTED','COUNTER_CANCELLED','COUNTER_EXPIRED'].includes(order.state)){
   const object=await rpc('pf_counter_file',{p_order:order.id,p_cleanup:true,p_tracking:tracking||null},tracking?undefined:token).catch(()=>null)
   if(object)res.setHeader('X-PF-Object',object)
  }
  return send(order)
 }
 if(p==='/api/counterInbox'){
  if(!token)fail(401,'Sign in first.')
  const [own,counterOrders,report,orderSettings]=await Promise.all([
   api(shops+'?select=id,handle&limit=1',{token}),rpc('pf_owner_counter_requests',{},token),
   rpc('pf_owner_report',{},token),rpc('pf_my_order_settings',{},token)])
  if(!own.length)fail(403,'Owner account required.')
  const ordering=await rpc('pf_order_availability',{p_slug:own[0].handle}).catch(()=>null)
  return send({tenant:own[0].id,counterOrders,report,orderSettings:liveSettings(orderSettings,ordering)})
 }
 if(p==='/api/counterWalkin'){
  if(!token)fail(401,'Sign in first.')
  if(b.adjust){
   if(process.env.PF_WALKIN!=='yes'||!uuid(b.event)||!['void','cash','upi'].includes(b.adjust)||b.confirm!=='yes')fail(400,'Confirm the adjustment.')
   return send(await rpc('pf_walk_adjust',{evt:b.event,op:b.adjust,reason:b.reason},token))
  }
  if(b.lines){
   if(process.env.PF_WALKIN!=='yes'||!uuid(b.event)||!Array.isArray(b.lines)||b.confirm!=='yes')fail(400,'Check receipt and confirmation.')
   return send(await rpc('pf_walk_sale',{evt:b.event,b:{lines:b.lines,method:b.method,discount:b.discount,reason:b.reason,confirm:b.confirm}},token))
  }
  const mono=Number(b.mono),colour=Number(b.colour),amount=Math.round(Number(b.amount)*100)
  if(!uuid(b.event)||![mono,colour].every(n=>Number.isInteger(n)&&n>=0&&n<=100000)||mono+colour<1||
   !/^\d{1,7}(\.\d{1,2})?$/.test(String(b.amount))||amount<1||amount>100000000||
   !['cash','upi'].includes(b.method)||b.confirm!=='yes')fail(400,'Check the print counts, amount and receipt confirmation.')
  return send(await rpc('pf_log_walkin',{p_event:b.event,p_mono:mono,p_colour:colour,p_amount:amount,p_method:b.method},token))
 }
 if(p==='/api/counterRequest'){
  if(!['yes','no'].includes(b.color)||!uuid(b.request)||!uuid(b.tracking)||typeof b.slug!=='string'||!Number.isSafeInteger(Number(b.pages))||!Number.isSafeInteger(Number(b.copies))||!Number.isSafeInteger(Number(b.version)))fail(400,'Check your print preferences.')
  return send(await rpc('pf_create_counter_request',{p_slug:b.slug,p_request:b.request,p_tracking:b.tracking,p_pages:Number(b.pages),p_copies:Number(b.copies),p_color:b.color==='yes',p_version:Number(b.version)}))
 }
 if(p==='/api/counterTrack'){
  if(!uuid(b.tracking))fail(400,'Check the tracking code.')
  const order=b.present==='yes'?await rpc('pf_present_ticket',{p_tracking:b.tracking}):await rpc('pf_track_counter',{p_tracking:b.tracking,p_cancel:b.cancel==='yes'})
  if(!order)fail(404,'Request not found.');return afterOrder(order,b.tracking)
 }
 if(p==='/api/cashSwitch'){
  if(!token)fail(401,'Sign in first.')
  if(typeof b.enabled!=='boolean')fail(400,'Choose ON or OFF.')
  return send({enabled:await rpc('pf_cash_switch',{p_enabled:b.enabled},token)})
 }
 if(p==='/api/counterPolicy'){
  const limit=Math.round(Number(b.limit)*100)
  if(!token||!['auto','risk','manual'].includes(b.mode)||!Number.isSafeInteger(limit)||limit<100||limit>200000)fail(400,'Check the acceptance settings.')
  return send(await rpc('pf_accept_policy',{p_mode:b.mode,p_limit:limit},token))
 }
 if(p==='/api/counterSettings'){
  if(!token)fail(401,'Sign in first.')
  return send(await rpc('pf_save_order_settings',{p_enabled:b.enabled==='on',p_open:b.open==='on',p_pages:Number(b.maxPages),p_paise:Math.round(Number(b.maxValue)*100),p_minutes:Number(b.expiryMinutes)},token))
 }
 if(p==='/api/counterAction'){
  if(!token)fail(401,'Sign in first.')
  if(b.action==='partial'){
   if(!uuid(b.order)||!/^([1-9][0-9]{0,2})$/.test(String(b.sides))||b.checked!=='yes')fail(400,'Confirm how many sides you physically checked.')
   return send(await rpc('pf_confirm_partial',{p_order:b.order,p_sides:Number(b.sides)},token))
  }
  if(b.action==='cash'&&!/^\d{1,4}(\.\d{1,2})?$/.test(String(b.amount)))fail(400,'Enter the exact cash amount.')
  if(!uuid(b.order)||!['accept','reject','cash','ready','collect'].includes(b.action))fail(400,'Invalid action.')
  if(b.action==='collect'&&/^[0-9]{4}$/.test(b.pickup))return afterOrder(await rpc('pf_collect_ticket',{p_order:b.order,p_label:b.pickup},token))
  return afterOrder(await rpc('pf_owner_counter_action',{p_order:b.order,p_action:b.action,p_verified_paise:b.action==='cash'?Math.round(Number(b.amount)*100):b.action==='collect'&&/^\d{8}$/.test(b.pickup)?Number(b.pickup):null},token))
 }

 if(p==='/api/businessContact'){
  if(!secret||!req.headers.origin||b.website||b.consent!=='yes')fail(400,'Check your enquiry and consent.')
  const email=clean(b.email,5,120).toLowerCase(),category=clean(b.category,2,40)
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['Merchant onboarding','Supplier','Distribution','Payment and refund','Technical support','Grievance','Data deletion','General'].includes(category))fail(400,'Check your email and enquiry type.')
  const accepted=await api('/rest/v1/rpc/pf_submit_contact',{method:'POST',body:{person:clean(b.name,2,80),address:email,topic:category,detail:clean(b.message,10,1500),consent:true}})
  if(!accepted)fail(429,'Too many enquiries. Please try later or contact us by phone.')
  return send({})
 }
 if(p.startsWith('/api/staff'))return require('./staff.cjs').staff({p,api,b,fail,req,res,send,secret})
 if(p==='/api/joinProgram'){
  if(!b.agreed)fail(400,'Please review the partner terms.')
  const details=b.mobile?{mobile:b.mobile,pin:b.pin,state:b.state,occupation:b.occupation,area:b.area,experience:b.experience,kind:b.kind,website:b.website||''}:null
  await api('/rest/v1/rpc/'+(details?'pf_apply_partner_details':'pf_apply_partner'),{method:'POST',body:{...(details?{details}:{}),applicant:clean(b.applicant,2,65),place:clean(b.place,2,65),contact:clean(b.email,5,120),agreed:true}})
  return send({})
 }
 if(p==='/api/savePin'){
  if(!token)fail(401,'Sign in first.')
  const latitude=Number(b.lat),longitude=Number(b.lon)
  if(!b.clear&&(!String(b.lat??'').trim()||!String(b.lon??'').trim()||!(Math.abs(latitude)<=85&&Math.abs(longitude)<=180&&(latitude||longitude))))fail(400,'Check the map coordinates.')
  await api('/rest/v1/rpc/pf_save_pin',{token,method:'POST',body:b.clear?{latitude:null,longitude:null}:{latitude,longitude}})
  return send({})
 }
 const setCookie=(value,age)=>res.setHeader('Set-Cookie','__Host-pf='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
 if(p==='/api/logout'){
  setCookie('',0)
  if(token)await api(auth+'logout?scope=local',{token,method:'POST'}).catch(()=>{})
  return send({})
 }
 if(p==='/api/state'){
  const [list,own]=await Promise.all([directory(),token?api(shops+'?select=id,slug,handle,name,address,pin,bw,color,published,listed,paused,version&limit=1',{token}).catch(e=>{if(e.code!==401)throw e;setCookie('',0);return []}):[]])
  const [stock,history,counters]=own.length?await Promise.all([
   api('/rest/v1/rpc/pf_stock',{token,method:'POST',body:{}}),
   api('/rest/v1/rpc/pf_recent_stock',{token,method:'POST',body:{}}),
   api('/rest/v1/pf_counter_info?select=hours,notice,products,version&limit=1',{token})]):[[],[],[]]
  const s=own[0],counter=counters[0]||{}
  const pin=s?(await api('/rest/v1/rpc/pf_my_pin',{method:'POST',token,body:{}}))[0]:null
  const shop=s?{...s,...pin,id:s.handle,slug:s.handle,tenant:s.id,hours:counter.hours||[],notice:counter.notice||'',printers:[],billing:[],offline:[],coupons:[],plan:'Pilot'}:undefined
  const [orderSettings,counterOrders,report,membership]=s?await Promise.all([
   rpc('pf_my_order_settings',{},token).catch(()=>null),
   rpc('pf_owner_counter_requests',{},token).catch(()=>null),
   rpc('pf_owner_report',{},token).catch(()=>null),
   rpc('pf_membership',{},token).catch(()=>null)
  ]):[null,[],null]
  return send({cloud:true,walkSales:process.env.PF_WALKIN==='yes',membership,shop,shopRole:s?'owner':null,stock,stockHistory:history,counter,shops:list,orders:[],counterOrders,orderSettings:liveSettings(orderSettings,s?.published?(list.find(item=>item.id===s.handle)?.ordering||await rpc('pf_order_availability',{p_slug:s.handle})):null),report,tickets:[],queue:[],reviews:[],catalog,publishedCatalog,checkoutEnabled:false,integrations:{},experience:true})
 }
 const push=id=>require('./push.cjs').channel(secret,api,token,id)
 const changedShop=id=>{
  res.setHeader('X-PrintFlix-Changed',id)
  if(secret)push(id).notify().catch(()=>console.warn('Push delivery unavailable'))
 }
 if(p==='/api/ownerPush'){
  if(!secret||!token)fail(401,'Sign in first.')
  const [s]=await api(shops+'?select=id&limit=1',{token})
  if(!s)fail(403,'Shop required.')
  try{return send(await push(s.id).manage(b))}
  catch{fail(400,'Unable to update notifications. Check browser permissions and try again.')}
 }
 if(p==='/api/counter'){
  if(!token)fail(401,'Sign in first.')
  const [s]=await api(shops+'?select=id&limit=1',{token})
  if(!s)fail(403,'Shop required.')
  const patch={}
  if(b.hours){
   if(!Array.isArray(b.hours)||b.hours.length!==7)fail(400,'Enter all seven days.')
   const valid=/^([01][0-9]|2[0-3]):[0-5][0-9]$/
   patch.hours=b.hours.map(h=>{
    if(!valid.test(h.from)||!valid.test(h.to))fail(400,'Check opening times.')
    return {from:h.from,to:h.to,closed:!!h.closed}
   })
   patch.notice=String(b.notice||'').slice(0,150)
  }else{
   if(!Array.isArray(b.products)||b.products.length>100)fail(400,'Check product list.')
   patch.products=b.products.map(x=>{
    if(!Number.isSafeInteger(x.price)||x.price<=0||x.price>10000000)fail(400,'Invalid product price.')
    return {name:clean(x.name,1,60),price:x.price}
   })
  }
  const v=Number(b.version||0)
  if(!Number.isSafeInteger(v)||v<0)fail(400,'Invalid version.')
  const rows=await api('/rest/v1/pf_counter_info'+(v?'?shop_id=eq.'+s.id+'&version=eq.'+v:''),{token,method:v?'PATCH':'POST',body:v?patch:{shop_id:s.id,...patch},headers:{Prefer:'return=representation'}})
  if(rows.length!==1)fail(409,'Shop changed. Refresh before saving.')
  changedShop(s.id)
  return send({ok:true})
 }
 if(p==='/v1/auth/shop/register'||p==='/v1/auth/shop/login'){
  const signup=p.endsWith('register'),email=clean(b.email,5,120).toLowerCase(),password=b.password
  if(typeof password!=='string'||password.length<8||password.length>128)fail(400,'Use a password of 8 to 128 characters.')
  if(signup&&b.termsAccepted!==true)fail(400,'Accept the shop terms first.')
  const initial=signup?profile(b):null
  if(signup&&String(b.partnerCode||'').trim()){
   const code=String(b.partnerCode).trim().toUpperCase()
   if(!/^[A-Z]{1,8}-?[0-9]{5}$/.test(code))fail(400,'Code not found.')
   initial.partnerCode=code
  }
  const out=await api(auth+(signup?'signup':'token?grant_type=password'),{method:'POST',body:{email,password,...(signup?{data:{shop:initial}}:{})}})
  if(!out.access_token)return send({verify:true})
  const session=out.access_token
  let [s]=await api(shops+'?select=name&limit=1',{token:session})
  if(!s){
   const details=initial||out.user?.user_metadata?.shop
   if(!details)fail(409,'Complete registration first.')
   const {name,address,pin}=details
   if(details.partnerCode&&(signup||!b.skipReferral)){
    const result=await api('/rest/v1/rpc/pf_register_referred',{token:session,method:'POST',body:{shop_name:name,street:address,postal:pin,k:details.partnerCode}})
    if(result.error)fail(409,result.error+' '+(signup?'':'Sign in without a referral to continue.'))
    s=result
   }else [s]=await api(shops,{token:session,method:'POST',body:{name,address,pin},headers:{Prefer:'return=representation'}})
  }
  setCookie(session,Math.min(3600,out.expires_in||3600))
  return send({shopName:s.name})
 }
 if(p==='/api/stock'){
  if(!token)fail(401,'Please sign in.')
  const delta=Number(b.delta)
  if(!Number.isSafeInteger(delta)||!delta||Math.abs(delta)>1000000||!/^[a-f0-9-]{36}$/.test(b.event))fail(400,'Check the quantity.')
  try{
   const changed=await api('/rest/v1/rpc/pf_move_stock',{token,method:'POST',body:{item:clean(b.item,1,60),delta,event:b.event}})
   const [s]=await api(shops+'?select=id&limit=1',{token})
   if(s&&changed)changedShop(s.id)
   return send({changed})
  }catch(e){if(e.code===409)fail(409,'Not enough stock. Check the balance.');throw e}
 }
 if(p==='/api/cloudSettings'){
  if(!token)fail(401,'Please sign in.')
  const rate=x=>{const n=Math.round(Number(x)*100);if(!Number.isSafeInteger(n)||n<1||n>100000)fail(400,'Enter a valid rate.');return n}
  if(!Number.isSafeInteger(+b.version))fail(400,'Missing version.')
  const user=await api(auth+'user',{token})
  const rows=await api(shops+'?owner_id=eq.'+encodeURIComponent(user.id)+'&version=eq.'+Number(b.version),{method:'PATCH',token,headers:{Prefer:'return=representation'},body:{bw:rate(b.bw),color:rate(b.color),published:b.published===true}})
  if(rows.length!==1)fail(409,'Shop changed. Reload before saving.')
  changedShop(rows[0].id)
  return send({ok:true})
 }
 fail(403,'Unavailable during the pilot. No payment or order was created.')
}
http.createServer((req,res)=>handle(req,res).catch(e=>{
 const known=Number.isInteger(e.code)&&e.code>=400&&e.code<600
 res.writeHead(known?e.code:503,{'Content-Type':'application/json','Cache-Control':'no-store'})
 res.end(JSON.stringify({error:known?e.message:'Service temporarily unavailable. Please retry.'}))
})).listen(Number(process.env.PORT||5000),'0.0.0.0',()=>{
 if(!process.env.RENDER)return
 // One bounded end-to-end readiness check on deployment. No user records or uploads.
 setTimeout(async()=>{
  try{
   const results=[]
   const started=Date.now()
   const home=await fetch(site+'/',{signal:AbortSignal.timeout(12000)})
   const html=await home.text()
   results.push('edgeHome='+(home.ok&&html.includes('bootShop'))+'-'+(Date.now()-started)+'ms')
   const staticChecks=await Promise.all([['/icons.js','window.pfBoot'],['/style.css','.printProgress'],['/push-sw.js','showNotification'],['/orders','bootShop']].map(async ([path,needle])=>{
    const res=await fetch(site+path,{signal:AbortSignal.timeout(10000)})
    return res.ok&&(await res.text()).includes(needle)
   }))
   results.push('mobileAssets='+staticChecks.every(Boolean))
   for(const route of ['/readyz','/register','/plans','/merchant','/api/state','/app.js']){
    const r=await fetch(site+route,{signal:AbortSignal.timeout(10000),...(route==='/api/state'?{method:'POST',headers:{Origin:site,'X-InkOra':'1'},body:'{}'}:{})})
    const body=await r.text()
    const ok=r.ok&&body.includes(({'/readyz':'"database":"connected"','/register':'<title>PrintFlix','/plans':'<title>Print shop plans','/merchant':'<title>PrintFlix','/api/state':'"cloud":true','/app.js':'function showPCs'})[route])
    results.push(route+'='+r.status+'-'+(ok&&(route!=='/app.js'||body.includes('function partnerInvite'))))
   }
   const setup=await fetch(site+'/download/PrintFlixSetup.exe',{signal:AbortSignal.timeout(20000)})
   results.push('installer='+(crypto.createHash('sha256').update(Buffer.from(await setup.arrayBuffer())).digest('hex')===release.setup.sha256))
   const denied=await fetch(site+'/v1/agents/pair',{method:'POST',headers:{'X-InkOra':'agent'},body:'{}'})
   results.push('invalidPairRejected='+(denied.status===403))
   const m=await (await fetch(site+'/updates/windows.json')).json()
   results.push('manifest='+(m.signature===release.signature))
   const [published]=await directory()
   if(published){
    const q=await fetch(site+'/qr?shop='+published.id+'&poster=1')
    const pdf=await fetch(site+'/qr?shop='+published.id+'&poster=1&format=pdf')
    const pdfBytes=Buffer.from(await pdf.arrayBuffer())
    results.push('posterPDF='+(pdf.ok&&pdfBytes.subarray(0,4).toString()==='%PDF')+'-'+pdfBytes.length)
    results.push('qr='+(q.ok&&q.headers.get('content-type').startsWith('image/svg')))
   }
   console.log('Pilot smoke',results.join(' '))
  }catch(e){console.warn('Pilot smoke incomplete',e.name)}
 },25000).unref()
})
