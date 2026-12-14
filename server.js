const {layout,composeA4}=require('./print-layout')
const integrations=require('./integrations')
const agent=require('./agent-server')
const commerce=require('./commerce')
const {runMigrations,recordAudit}=require('./migrations')
const planService=require('./plan-service')
const adminService=require('./admin-service')
const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {storage,r2}=require('./storage')
if(!process.env.NODE_TEST_CONTEXT&&fs.existsSync('.env'))process.loadEnvFile('.env')
const driver=process.env.NODE_TEST_CONTEXT?'local':process.env.INKORA_STORAGE||'local'
if(!['local','r2'].includes(driver))throw Error('Invalid INKORA_STORAGE')
const {PDFDocument}=require('pdf-lib'), sharp=require('sharp'), lucide=require('lucide')
const port=Number(process.env.PORT||4175), dir=process.env.INKORA_DATA||'./local-data'
fs.mkdirSync(dir,{recursive:true})
const db=new DatabaseSync(dir+'/inkora.db')
db.exec('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, data BLOB)')
runMigrations(db,()=>Date.now())
const keyFile=dir+'/local.key'
if(!fs.existsSync(keyFile)&&db.prepare('SELECT 1 FROM state').get())throw Error('Restore the matching local.key before starting InkOra.')
const objects=storage(db,driver==='r2'?r2(process.env):null)
const syncTimer=setInterval(()=>objects.sync().catch(()=>console.warn('Storage sync interrupted')),2000)
syncTimer.unref()
if(!fs.existsSync(keyFile))fs.writeFileSync(keyFile,crypto.randomBytes(32),{mode:0o600})
const key=fs.readFileSync(keyFile)
const day=86400000, minute=60000, uid=()=>crypto.randomBytes(16).toString('hex'), now=Date.now
const shop=(id,name,address,pin,km,bw,color,wait,lat,lon,owner=id+'@demo.local')=>({
 id,name,address,pin,km,bw,color,wait,lat,lon,owner,plan:'Trial',until:wait===null?0:now()+30*day,
 paused:0,banned:false,printers:[{name:'Ink tank 01',mode:'Both',role:'Both',active:true},{name:'Laser 02',mode:'B&W',role:'Both',active:true}],offline:[],billing:[]})
let state=JSON.parse(db.prepare('SELECT body FROM state').get()?.body||'null')||{
 shops:[shop('campus','Campus Prints','Gota, Ahmedabad','382481',0.5,150,800,3,23.09,72.54),
 shop('pixel','Pixel Print Studio','Sola, Ahmedabad','380060',1.2,200,1000,5,23.08,72.525),
 shop('quick','Quick Xerox','Chandlodia, Ahmedabad','382481',1.8,100,700,8,23.091,72.554),
 shop('paper','Paper & Ink','Memnagar, Ahmedabad','380052',3.4,200,900,4,23.052,72.532),
 shop('city','City Stationery','Naranpura, Ahmedabad','380013',4.1,150,600,6,23.058,72.554),
 shop('hub','Print Hub','Navrangpura, Ahmedabad','380009',5,200,800,null,23.036,72.561)],
 orders:[],assets:{},tickets:[],audit:[],sessions:{},devices:{}}
let saved
function save(){
 const json=JSON.stringify(state)
 if(json!==saved){db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)').run(json);saved=json}
}
const check=(ok,msg='Access denied',code=400)=>{if(!ok)throw Object.assign(new Error(msg),{status:code})}
const getShop=id=>state.shops.find(s=>s.id===id)
const compatible=(p,c)=>p.active&&p.role!=='Walk-in'&&(!c||p.mode==='Both')
const open=s=>(!agent.worker(state,s.id)||agent.online(agent.worker(state,s.id)))&&commerce.isOpen(s,now())&&!s.banned&&s.until>now()&&s.paused<=now()&&s.printers.some(p=>compatible(p,false))
const publicShop=({id,name,address,pin,km,bw,color,wait,lat,lon,...rest})=>{
 const s=getShop(id)
 return {...commerce.shopOptions(s),id,name,address,pin,km,bw,color,lat,lon,wait:Math.max(1,wait||1)+Math.ceil(load(id)/minute),online:open(s),colour:s.printers.some(p=>compatible(p,true))}
}
const active=o=>['Reserved','Queued','Printing','Review'].includes(o.status)
const load=id=>state.orders.filter(o=>o.shop===id&&active(o)).reduce((n,o)=>n+o.groups.filter(g=>!g.done).reduce((m,g)=>m+g.pages*4000,0),0)
function erase(o){
 for(const g of o.groups)for(const f of g.files){
 objects.erase(f.id);delete state.assets[f.id]}
}
function cancel(o,reason){
 o.status=o.status==='Reserved'?'Released':'Refunded';o.reason=reason;delete o.code;erase(o)
}
function finishClaim(c){
 const o=state.orders.find(o=>o.id===c.id),g=o.groups[c.index],p=getShop(c.shop).printers[c.printer]
 check(!g.done&&p.job===o.id)
 g.done=true;delete p.job;delete state.claims[c.key]
 erase({groups:[g]})
 if(o.groups.every(g=>g.done)){o.status='Ready';o.deadline=now()+3*day}
}
async function readPrint(id){
 const encrypted=await objects.get(id)
 const decipher=crypto.createDecipheriv('aes-256-gcm',key,encrypted.subarray(0,12))
 decipher.setAuthTag(encrypted.subarray(-16))
 return Buffer.concat([decipher.update(encrypted.subarray(12,-16)),decipher.final()])
}
function tick(){
 agent.expire(state)
 const t=now()
 for(const [id,a] of Object.entries(state.assets))if(!a.order&&a.expires<t){
 objects.erase(id);delete state.assets[id]}
 for(const o of state.orders){
 if(o.status==='Reserved'&&o.expires<=t)cancel(o,'Reservation expired')
 if(o.status==='Ready'&&o.deadline<=t){o.status='Expired';delete o.code}
 if(o.status==='Queued'&&t-o.paid>=15*minute)cancel(o,'Start deadline missed')
 }
 for(const s of state.shops){
 if(agent.worker(state,s.id))continue
 const jobs=state.orders.filter(o=>o.shop===s.id&&['Queued','Printing'].includes(o.status)).sort((a,b)=>a.paid-b.paid)
 for(const [i,p] of s.printers.entries()){
 if(p.job){
 const order=jobs.find(o=>o.id===p.job)
 if(!order||p.end>t)continue
 const g=order.groups.find(g=>g.printer===i&&!g.done)
 g.done=true;delete p.job;erase({groups:[g]})
 if(order.groups.every(g=>g.done)){order.status='Ready';order.deadline=t+3*day}
 }
 if(p.walkEnd>t||!p.active)continue
 const pending=jobs.filter(o=>o.groups.some(g=>g.printer==null&&compatible(p,g.colour)))
 const o=pending.find(o=>t-o.paid>=13*minute)||pending.find(o=>o.next)||pending[0]
 if(!o||t-o.paid<13000&&!o.next)continue
 if(p.walkEnd+2*minute>t&&t-o.paid<13*minute&&!o.next)continue
 const g=o.groups.find(g=>g.printer==null&&compatible(p,g.colour))
 g.printer=i;p.job=o.id;p.end=t+Math.max(6000,g.pages*4000);o.status='Printing'
 }
 }
}
function transact(fn){
 db.exec('BEGIN IMMEDIATE')
 try{const result=fn();save();db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');saved=null;state=JSON.parse(db.prepare('SELECT body FROM state').get().body);throw e}
}
save()
setInterval(()=>transact(tick),2000).unref()
function range(spec,n){
 if(!spec)return Array.from({length:n},(_,i)=>i+1)
 const pages=new Set()
 for(const part of String(spec).split(',')){
 const m=part.trim().match(/^(\d+)(?:-(\d+))?$/)
 check(m&&+m[1]>0&&+(m[2]||m[1])<=n&&+(m[2]||m[1])>=+m[1],'Check your page range (for example 1,3-5).')
 for(let i=+m[1];i<=+(m[2]||m[1]);i++){check(!pages.has(i),'Remove repeated page numbers.');pages.add(i)}
 }
 return [...pages]
}
function quote(s,groups,sid){
 const seen=new Set()
 check(Array.isArray(groups)&&groups.length,'Add a print group.')
 return groups.map((g,i)=>{
 const copies=+g.copies
 check(Number.isInteger(copies)&&copies>0&&copies<=999,'Choose 1 to 999 copies.')
 check(Array.isArray(g.files)&&g.files.length,'Add a file to each group.')
 let size=0, pages=0, colour=0
 const files=g.files.map(f=>{
 const a=state.assets[f.id]
 check(a&&a.sid===sid&&!a.order&&!seen.has(f.id),'File unavailable. Please upload again.')
 seen.add(f.id);size+=a.size;check(size<=100000000,'Maximum 100 MB per group.')
 const selected=range(f.range,a.pages),colors=g.mode==='Colour'?selected:g.mode==='Custom'&&f.colors?range(f.colors,a.pages):[]
 const allowed=new Set(selected);check(colors.every(n=>allowed.has(n)),'Colour pages must be within the print range.')
 pages+=selected.length;colour+=colors.length
 return {id:f.id,pages:selected,colors}
 })
 check(s.printers.some(p=>compatible(p,colour)),'No compatible printer. Choose another shop.')
 return {layout:layout(g.layout),orientation:g.orientation==='Landscape'?'Landscape':'Portrait',duplex:!!g.duplex,name:String(g.name||'Group '+(i+1)).slice(0,80),files,copies,pages:pages*copies,colour:colour*copies,amount:((pages-colour)*s.bw+colour*s.color)*copies}
 })
}
async function parseFile(buf){
 check(buf.length&&buf.length<=1e8,'Use a non-empty file up to 100 MB.')
 try{
 if(buf.subarray(0,5).toString()==='%PDF-'){
 check(buf.subarray(-2048).includes('%%EOF'))
 const pdf=await PDFDocument.load(buf,{throwOnInvalidObject:true})
 const pages=pdf.getPages()
 check(pages.length&&pages.every(p=>p.getWidth()>0&&p.getHeight()>0))
 return pages.length
 }
 const img=sharp(buf,{limitInputPixels:40000000,failOn:'warning'})
 check(['jpeg','png'].includes((await img.metadata()).format))
 await img.stats();return 1
 }catch{check(false,'Use an unlocked, readable PDF, JPG or PNG. Try exporting the file again.')}
}
const challenges=new Map(), attempts=new Map()
function creditPartner(s,kind,amount){
 const p=state.partners?.find(p=>p.id===s.referrer&&p.status==='Approved')
 if(!p)return
 p.ledger??=[]
 if(kind==='Activation'&&p.ledger.some(entry=>entry.kind===kind&&entry.shop===s.id))return
 p.ledger.push({shop:s.id,kind,amount,time:now()})
}
function handle(path,b,user,sid,buf,pages){
 const s=getShop(user.shop),adminCtx=adminService.resolveAdminContext(db,user),admin=!!adminCtx
 const o=state.orders.find(x=>x.id===b.id)
 const own=o&&user.phone&&o.phone===user.phone
 const owner=o&&s&&o.shop===s.id
 const audit=action=>state.audit.unshift({action,time:now(),id:b.id||s?.id||'',by:admin?adminCtx.actor:s?.id||'customer'})
 const clean=({code,phone,sid,attempts,locked,...item})=>item
 if(['pairAgent','disconnectAgent','resolveAgent'].includes(path)){
  if(path==='pairAgent'&&s){
   planService.enforceFeature(db,state,s,'online_queue',now)
   const ent=planService.getShopEntitlements(db,state,s.id,now)
   if(ent.entitlements.effectiveMaxAgents===0)check(false,'Your plan does not allow pairing Windows agents.',403)
  }
  return agent.extend(state,s,b,path,finishClaim)
 }
 if(path==='state'){
  const canPartners=adminCtx&&adminCtx.permissions.includes('partners:read')
  const canShops=adminCtx&&adminCtx.permissions.includes('shops:read')
  const canAudit=adminCtx&&adminCtx.permissions.includes('audit:read')
  return {agent:s?agent.status(state,s):undefined,layoutVersion:1,integrations:integrations.switches,experience:true,reviews:state.reviews||[],catalog:planService.getPublishedCatalog(db),entitlements:s?planService.getShopEntitlements(db,state,s.id,now):undefined,partners:canPartners?state.partners||[]:undefined,shops:state.shops.map(publicShop),phone:user.phone,shop:s,admin,adminProfile:adminCtx?{role:adminCtx.role,name:adminCtx.name,permissions:adminCtx.permissions}:undefined,
 orders:state.orders.filter(o=>user.phone&&o.phone===user.phone&&!['Released'].includes(o.status)).map(o=>({...clean(o),groups:o.groups.map(({cost,...g})=>g),code:o.code})).reverse(),
 queue:state.orders.filter(o=>(adminCtx?.permissions.includes('orders:read')||s&&o.shop===s.id)&&!['Released','Reserved'].includes(o.status)).map(clean).reverse(),
 tickets:state.tickets.filter(x=>adminCtx?.permissions.includes('support:read')||s&&x.shop===s.id||user.phone&&x.phone===user.phone).map(({phone,...t})=>t),
 directory:canShops?state.shops:undefined,audit:canAudit?state.audit.slice(0,100):undefined}
 }
 if(path==='partner'){
 const name=String(b.name||'').trim(),city=String(b.city||'').trim(),email=String(b.email||'').trim().toLowerCase()
 check(name.length>=2&&name.length<=65&&city.length>=2&&city.length<=70&&email.length<=120&&/^[^ @]+@[^ @]+[.][^ @]+$/.test(email),'Enter a name, city and valid email.')
 state.partners??=[]
 if(!state.partners.some(p=>p.email===email))state.partners.unshift({name,city,email,time:now(),id:uid(),status:'Pending'})
 return {}
 }
 if(path==='partnerDecision'){
 adminService.requireAdmin(adminCtx,'partners:write')
 const p=state.partners?.find(p=>p.id===b.id)
 check(p&&['Approved','Declined'].includes(b.status))
 const before={status:p.status,code:p.code||null}
 if(b.status==='Approved'&&!p.code)p.code=uid().slice(0,10).toUpperCase()
 p.status=b.status;audit('Partner '+b.status)
 recordAudit(db,{actor:adminCtx.actor,actorRole:adminCtx.role,action:'partner.'+b.status.toLowerCase(),targetType:'partner',targetId:p.id,reason:b.reason||'Partner decision',before,after:{status:p.status,code:p.code||null},createdAt:now()})
 return {}
 }
 if(path==='review'){
 check(own&&o.status==='Collected','Collect your order first.',403)
 const stars=Number(b.stars),message=String(b.message||'').trim()
 check(!o.reviewed&&Number.isInteger(stars)&&stars>=1&&stars<=5&&message.length>=5&&message.length<=240,'Check rating and comment or existing review.')
 o.reviewed=true
 state.reviews??=[]
 state.reviews.unshift({stars,message,shop:o.shop,time:now()})
 return {}
 }
 if(path==='otp'){
 const login=String(b.login).trim().toLowerCase()
 check(/^[6-9]\d{9}$/.test(login)||/^[\w.+-]+@[\w.-]+\.\w+$/.test(login),'Enter a valid Indian mobile number or email.')
 const code=String(crypto.randomInt(100000,1000000))
 challenges.set(sid,{login,code,until:now()+300000});return {code}
 }
 if(path==='verify'){
 const c=challenges.get(sid)
 check(c&&c.code===b.code&&c.until>now(),'Incorrect or expired demo code.')
 if(c.login.includes('@')){
 let m=state.shops.find(x=>x.owner===c.login)
 if(!m){
 check(b.name&&b.address&&/^\d{6}$/.test(b.pin),'Enter your shop name, address and PIN.')
 const slug=String(b.name).toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,32)+'-'+uid().slice(0,4)
 m=shop(slug,String(b.name).slice(0,60),String(b.address).slice(0,100),b.pin,null,200,1000,null,null,null,c.login)
 const ref=String(b.partnerCode||'').trim().toUpperCase()
 if(ref){
 const partner=state.partners?.find(p=>p.code===ref&&p.status==='Approved')
 check(partner&&partner.email.toLowerCase()!==c.login.toLowerCase(),'Enter an approved partner code from another account.')
 m.referrer=partner.id
 }
 state.shops.push(m)
 }
 user.shop=m.id
 }else user.phone=c.login
 challenges.delete(sid);return {}
 }
 if(path==='logout'){delete state.sessions[sid];return {}}
 if(path==='admin'){
 check(process.env.INKORA_ADMIN&&b.secret===process.env.INKORA_ADMIN,'Invalid admin key.',403);user.admin=true;return {}
 }
 if(path==='staffLogin')return adminService.staffLogin(db,user,b)
 if(path==='ban'){
 adminService.requireAdmin(adminCtx,'shops:write')
 const target=getShop(b.id);check(target,'Shop not found.',404)
 const before={banned:!!target.banned}
 target.banned=!!b.value;audit(b.value?'Suspend':'Restore')
 recordAudit(db,{actor:adminCtx.actor,actorRole:adminCtx.role,action:b.value?'shop.suspend':'shop.reinstate',targetType:'shop',targetId:target.id,reason:b.reason||(b.value?'Suspended by admin':'Reinstated by admin'),before,after:{banned:target.banned},createdAt:now()})
 return {}
 }
 if(path==='upload'){
 const id=uid(),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
 const data=Buffer.concat([iv,cipher.update(buf),cipher.final(),cipher.getAuthTag()])
 objects.put(id,data)
 state.assets[id]={sid,size:buf.length,pages,expires:now()+3600000}
 return {id,pages}
 }
 if(path==='remove'){
 const a=state.assets[b.id];check(a&&a.sid===sid&&!a.order)
 erase({groups:[{files:[b]}]});return {}
 }
 if(path==='reserve'||path==='estimate'){
 check(user.phone,'Sign in first.',401)
 const m=getShop(b.shop);check(m&&open(m),'Shop unavailable. Choose another shop.')
 const existing=b.request&&state.orders.find(x=>x.sid===sid&&x.request===b.request&&x.status==='Reserved')
 if(existing)return clean(existing)
 const groups=quote(m,b.groups,sid)
 const breakdown=commerce.price(m,groups,state.orders,user.phone,b.coupon,now())
 if(path==='estimate')return breakdown
 let delay=load(m.id)+m.wait*minute
 for(const g of groups){
 const free=Math.min(...m.printers.filter(p=>compatible(p,g.colour)).map(p=>Math.max(0,(p.walkEnd||0)+2*minute-now())))
 check(delay+free<15*minute,'Queue is full. Please choose another shop.')
 delay+=g.pages*4000
 }
 const id=uid().slice(0,10).toUpperCase()
 for(const g of groups)for(const f of g.files)state.assets[f.id].order=id
 const pickupMinutes=b.pickupMinutes??0,instructions=String(b.instructions??'').trim()
 check([0,30,60,120].includes(pickupMinutes)&&instructions.length<=200,'Check the pickup time and instructions.')
 const order={id,sid,phone:user.phone,request:b.request,shop:m.id,groups,pickupMinutes,instructions,...breakdown,created:now(),expires:now()+120000,status:'Reserved'}
 state.orders.push(order);return {...clean(order),groups:groups.map(({cost,...g})=>g)}
 }
 if(path==='pay'){
 check(own,'Customer only',403)
 if(o.paid)return {...clean(o),groups:o.groups.map(({cost,...g})=>g)}
 check(o.status==='Reserved'&&o.expires>now(),'Reservation expired. Upload again.')
 const m=getShop(o.shop)
 check(open(m)&&o.groups.every(g=>m.printers.some(p=>compatible(p,g.colour)&&!(p.walkEnd>now()+13*minute))),'Shop unavailable. No payment taken.')
 o.paid=now();o.status='Queued';o.code=String(crypto.randomInt(1000,10000));audit('Demo payment');return {...clean(o),groups:o.groups.map(({cost,...g})=>g)}
 }
 if(path==='cancel'){
 check((own||owner||admin)&&['Reserved','Queued'].includes(o.status),'Cannot cancel after printing starts.')
 cancel(o,'Cancelled before printing');audit('Cancel');return {}
 }
 if(path==='pickup'){
 check(owner&&o.status==='Ready'&&o.deadline>now(),'Order is not ready for pickup.')
 check(!(o.locked>now()),'Try again in 5 minutes.')
 if(o.code!==b.code){
 o.attempts=(o.attempts||0)+1
 if(o.attempts%5===0)o.locked=now()+300000
 return {error:'Incorrect pickup code.'}
 }
 delete o.code;o.status='Collected';audit('Pickup');return {}
 }
 if(path==='ticket'){
 check((own||s)&&String(b.message||'').trim(),'Enter a message.')
 state.tickets.unshift({id:uid(),shop:own?o.shop:s.id,phone:own?user.phone:null,order:own?o.id:null,message:String(b.message).slice(0,1000),status:'Open'});return {}
 }
 if(path==='reply'){
 const t=state.tickets.find(t=>t.id===b.id)
 check(t&&(admin||s?.id===t.shop)&&b.reply)
 t.reply=String(b.reply).slice(0,1000);t.status=admin?'Resolved':'Answered';audit('Support response');return {}
 }
 check(s,'Sign in as a shop owner.',403)
 if(commerce.modify(s,path,b)){audit(path);return {}}
 if(path==='readiness'){
 s.readiness={business:!!b.business,identity:!!b.identity,bank:!!b.bank}
 audit('Merchant checklist');return {}
 }
 if(path==='connect'){
 check(!s.until&&!state.devices[user.device],'Trial already activated for this browser or shop.')
 state.devices[user.device]=s.id;s.until=now()+30*day;s.wait=1
 creditPartner(s,'Activation',20000)
 }else if(path==='pause'){
 check([0,15,30,60,-1].includes(b.minutes));s.paused=b.minutes===-1?Number.MAX_SAFE_INTEGER:b.minutes?now()+b.minutes*minute:0
 }else if(path==='settings'){
 check(b.name&&b.address&&/^\d{6}$/.test(b.pin)&&[b.bw,b.color].every(x=>Number.isInteger(x)&&x>0&&x<100000),'Enter valid shop details and rates.')
 if(b.lat!==undefined||b.lon!==undefined){
 if(b.lat===''&&b.lon===''){s.lat=null;s.lon=null}
 else{
 check(b.lat!==''&&b.lon!==''&&Math.abs(+b.lat)<=85&&Math.abs(+b.lon)<=180,'Enter a valid latitude and longitude.')
 s.lat=+b.lat;s.lon=+b.lon
 }
 }
 Object.assign(s,{name:String(b.name).slice(0,60),address:String(b.address).slice(0,100),pin:b.pin,bw:b.bw,color:b.color})
 }else if(path==='printers'){
 check(!state.orders.some(o=>o.shop===s.id&&active(o))&&!s.printers.some(p=>p.walkEnd>now()),'Finish pending jobs before changing printers.')
 check(Array.isArray(b.list)&&b.list.every(p=>p.name&&['Both','B&W'].includes(p.mode)&&['Online','Walk-in','Both'].includes(p.role)))
 const nextActive=b.list.filter(p=>p.active).length
 check(nextActive<=(s.slots||2),'Your plan has fewer active slots.')
 planService.enforcePrinterLimit(db,state,s,nextActive,now)
 s.printers=b.list.map(p=>({name:String(p.name).slice(0,50),role:p.role,mode:p.mode,active:!!p.active}))
 }else if(path==='walk'){
 const p=s.printers[b.index]
 check(p?.active&&p.role!=='Online'&&!p.job&&!(p.walkEnd>now())&&(!b.color||p.mode==='Both'),'Printer busy or incompatible.')
 check(Number.isInteger(b.pages)&&b.pages>0&&b.pages<10000,'Invalid page count.')
 check(!state.orders.some(o=>o.shop===s.id&&o.status==='Queued'&&(o.next||now()-o.paid>=13*minute)),'Online job has priority.')
 p.walkEnd=now()+b.pages*4000
 s.offline.unshift({time:now(),cost:b.pages*((b.color?s.colorCost:s.bwCost)||0),pages:b.pages,color:!!b.color,amount:b.pages*(b.color?s.color:s.bw)})
 }else if(path==='next'){
 check(owner&&o.status==='Queued');o.next=true
 }else if(path==='renew'){
 check(s.until,'Connect your first device before renewing.')
 if(b.quoteId){
  const q=planService.validateQuoteForCheckout(db,b.quoteId,s.id,now)
  const ver=planService.getLatestPublishedVersion(db,q.plan_id)
  const slots=ver.entitlements.unlimitedPrinters?999:ver.entitlements.maxPrinters+q.extra_printers
  check(s.printers.filter(p=>p.active).length<=slots,'Deactivate extra printers first.')
  const duration=q.cycle==='day_pass'?day:q.cycle==='yearly'?365*day:q.cycle==='lifetime'?36500*day:30*day
  s.slots=slots;s.plan=ver.name.en;s.until=q.cycle==='lifetime'?now()+duration:Math.max(now(),s.until)+duration
  s.billing.push({time:now(),amount:q.amount_paise})
  db.prepare("UPDATE billing_quotes SET status='used' WHERE id=?").run(q.id)
  planService.createSubscriptionSnapshot(db,{shopId:s.id,planId:q.plan_id,planVersionId:q.plan_version_id,cycle:q.cycle,amountPaise:q.amount_paise,extraPrinters:q.extra_printers,extraAgents:q.extra_agents,entitlements:ver.entitlements,startsAt:now(),expiresAt:s.until,providerRef:'demo_quote:'+q.id})
  if(q.cycle!=='day_pass')creditPartner(s,'Renewal',Math.round(q.amount_paise/10))
 }else{
  check(['Basic','Plus','Cyan','Magenta','Yellow','cyan','magenta','yellow'].includes(b.plan)&&Number.isSafeInteger(b.extra)&&b.extra>=0&&b.extra<100000)
  const pid=planService.resolveShopPlanId(db,b.plan)||'cyan'
  const ver=planService.getLatestPublishedVersion(db,pid)
  const baseSlots=pid==='cyan'?1:pid==='magenta'?2:ver.entitlements.unlimitedPrinters?999:ver.entitlements.maxPrinters
  const slots=ver.entitlements.unlimitedPrinters?999:pid==='cyan'?1:baseSlots+b.extra
  check(s.printers.filter(p=>p.active).length<=slots,'Deactivate extra printers first.')
  const basePrice=ver.prices.find(p=>p.cycle==='monthly')?.amountPaise||9900
  const totalPaise=pid==='cyan'?basePrice:ver.entitlements.unlimitedPrinters?basePrice:basePrice+14900*b.extra
  s.slots=slots;s.plan=['Basic','Plus'].includes(b.plan)?b.plan:ver.name.en;s.until=Math.max(now(),s.until)+30*day
  s.billing.push({time:now(),amount:totalPaise})
  planService.createSubscriptionSnapshot(db,{shopId:s.id,planId:pid,planVersionId:ver.id,cycle:'monthly',amountPaise:totalPaise,extraPrinters:pid==='cyan'?0:b.extra,extraAgents:0,entitlements:{...ver.entitlements,maxPrinters:ver.entitlements.unlimitedPrinters?0:baseSlots},startsAt:now(),expiresAt:s.until,providerRef:'demo_renew'})
  creditPartner(s,'Renewal',Math.round(totalPaise/10))
 }
 }else check(false,'Unknown action',404)
 audit(path);return {}
}

const icons=Object.fromEntries('Store MapPin Search Navigation SlidersHorizontal ArrowUpDown ArrowRight ChevronDown ChevronRight ChevronLeft Clock Printer FileText Upload X Plus Minus Check ShoppingBag User CircleHelp ShieldCheck Trash2 ArrowUp ArrowDown QrCode Download Menu LayoutDashboard Wallet ChartColumn Settings Ticket CreditCard LogOut CircleCheck LocateFixed ScanLine CircleUserRound Phone Mail Lock RefreshCw Eye Package ClipboardList Ban Monitor Pause Play Filter'.split(' ').map(name=>[name,lucide[name]]))
async function qr(url){
 try{return await require('qrcode').toString(url,{type:'svg'})}
 catch{
 const path=require('node:path')
 const py=path.resolve(process.execPath,'../../../python/python.exe')
 return require('node:child_process').execFileSync(py,['-c',`import sys
from reportlab.graphics.barcode.qrencoder import QRCode
q=QRCode(None,1)
q.addData(sys.argv[1])
q.make()
print('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 %d %d">'%((len(q.modules)+8,)*2))
for y,row in enumerate(q.modules):
 for x,p in enumerate(row):
  if p: print('<rect x="%d" y="%d" width="1" height="1"/>'%(x,y))
print('</svg>')`,url])
 }
}
const server=http.createServer(async(req,res)=>{
 const send=(data,type='application/json')=>{res.setHeader('Content-Type',type);res.end(type==='application/json'?JSON.stringify(data):data)}
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' https://rsms.me; img-src 'self' blob: https://tile.openstreetmap.org; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 try{
 const host=req.headers.host
 check(['127.0.0.1:'+port,'localhost:'+port].includes(host),'Local preview only',403)
 const url=new URL(req.url,'http://'+host), path=url.pathname
 if(path==='/agent-version')return send('InkOra Agent 1','text/plain')
 if(path==='/icons.js')return send('window.icons='+JSON.stringify(icons),'text/javascript')
 if(path.startsWith('/agent/')){
 check(req.method==='POST'&&!req.headers.origin&&req.headers['x-inkora']==='agent','Agent only',403)
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;check(size<=16384);chunks.push(chunk)}
 const b=JSON.parse(Buffer.concat(chunks).toString()||'{}'),secret=req.headers.authorization?.replace(/^Bearer /,''),op=path.slice(7)
 transact(tick)
 if(op==='document'){
 const pdf=await agent.documentFor(state,secret,b.ticket,readPrint)
 agent.access(state,secret,b.ticket)
 return send(pdf,'application/pdf')
 }
 return send(transact(()=>agent.dispatch(state,secret,b,op,finishClaim,compatible)))
 }
 if(path==='/qr'){
 const id=url.searchParams.get('shop');check(getShop(id));return send(await qr('http://'+host+'/shop/'+id),'image/svg+xml')
 }
 if(path.startsWith('/api/')){
 check(req.method==='POST'&&req.headers['x-inkora']==='1'&&(!req.headers.origin||req.headers.origin==='http://'+host),'Invalid request',403)
 const cookie=name=>req.headers.cookie?.match(new RegExp('(?:^|; *)'+name+'_'+port+'=([a-f0-9]{32})(?:;|$)'))?.[1]
 let sid=cookie('inkora')
 if(!Object.hasOwn(state.sessions,sid)){
 sid=uid();const device=cookie('device')||uid()
 state.sessions[sid]={device}
 res.setHeader('Set-Cookie',['inkora_'+port+'='+sid+'; Path=/; HttpOnly; SameSite=Strict','device_'+port+'='+device+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict'])
 }
 const action=path.slice(5),upload=action==='upload',chunks=[]
 let n=0
 for await(const c of req){n+=c.length;check(n<=(upload?1e8:5e6),'File or request too large.',413);chunks.push(c)}
 const buf=Buffer.concat(chunks),b=upload?{}:JSON.parse(buf.toString()||'{}')
 const pages=upload?await parseFile(buf):null
 if(['otp','verify','admin','staffLogin'].includes(action)){
 const tries=(attempts.get(sid)||[]).filter(t=>t>now()-minute);check(tries.length<20,'Please wait a minute.',429);tries.push(now());attempts.set(sid,tries)
 }
 transact(tick)
 if(['razorpay','kyc','payout','autoPrint','webhook'].includes(action))integrations.disabled()
 if(action==='installedIPP'){
 check(state.sessions[sid]?.shop,'Owner only',403)
 return send(await integrations.installedIPP())
 }
 if(action==='proof'){
 const a=state.assets[b.id]
 check(a&&a.sid===sid&&!a.order&&a.expires>now(),'Draft expired or unavailable.',403)
 const page=range(b.range,a.pages)[0],spec=layout(b.layout)
 const source=await readPrint(b.id)
 const proof=await composeA4(source,[page],spec,b.orientation==='Landscape')
 check(state.assets[b.id]===a&&!a.order,'File unavailable.',403)
 return send(proof,'application/pdf')
 }
 return send(transact(()=>handle(action,b,state.sessions[sid],sid,buf,pages)))
 }
 if(path.startsWith('/v1/')||(req.method==='POST'&&path.startsWith('/admin/'))){
  const cookie=name=>req.headers.cookie?.match(new RegExp('(?:^|; *)'+name+'_'+port+'=([a-f0-9]{32})(?:;|$)'))?.[1]
  let sid=cookie('inkora')
  if(!Object.hasOwn(state.sessions,sid)){
   sid=uid();const device=cookie('device')||uid()
   state.sessions[sid]={device}
   res.setHeader('Set-Cookie',['inkora_'+port+'='+sid+'; Path=/; HttpOnly; SameSite=Strict','device_'+port+'='+device+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict'])
  }
  const user=state.sessions[sid]
  const isMut=['POST','PATCH','PUT','DELETE'].includes(req.method)
  if(path==='/v1/webhooks/razorpay'&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e6,'Too large',413);chunks.push(c)}
   const raw=Buffer.concat(chunks)
   return send(transact(()=>adminService.processWebhook(db,state,raw,req.headers['x-razorpay-signature'],process.env.RAZORPAY_WEBHOOK_SECRET,now)))
  }
  if(isMut)check(req.headers['x-inkora']==='1'&&(!req.headers.origin||req.headers.origin==='http://'+host),'Invalid request',403)
  let b={}
  if(isMut){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e6,'Request too large.',413);chunks.push(c)}
   b=JSON.parse(Buffer.concat(chunks).toString()||'{}')
  }
  if(path==='/v1/catalog'&&req.method==='GET')return send(planService.getPublishedCatalog(db))
  let m
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/entitlements$/))&&req.method==='GET'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   check(user.shop===m[1]||ctx?.permissions.includes('shops:read'),'Access denied',403)
   return send(planService.getShopEntitlements(db,state,m[1],now))
  }
  if(path==='/v1/billing/quotes'&&req.method==='POST'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const targetShop=b.shopId||user.shop
   check(targetShop&&(user.shop===targetShop||ctx?.permissions.includes('plans:write')),'Shop owner or Super Admin required',403)
   return send(planService.createBillingQuote(db,state,targetShop,b,now))
  }
  const ctx=adminService.resolveAdminContext(db,user,req)
  if(path.startsWith('/v1/admin/')||path.startsWith('/admin/'))transact(tick)
  if(path==='/v1/admin/overview'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'overview:read')
   return send(adminService.getOverview(db,state,url.searchParams,integrations,now))
  }
  if(path==='/v1/admin/shops'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'shops:read')
   return send(adminService.listShops(db,state,url.searchParams,now))
  }
  if((m=path.match(/^\/v1\/admin\/shops\/([^/]+)$/))&&req.method==='GET'){
   adminService.requireAdmin(ctx,'shops:read')
   return send(adminService.getShopDetail(db,state,m[1],now))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/shops\/([^/]+)\/(suspend|reinstate)$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'shops:write')
   return send(transact(()=>adminService.setShopSuspension(db,state,m[1],m[2]==='suspend',b,ctx,now)))
  }
  if((m=path.match(/^\/v1\/admin\/shops\/([^/]+)\/subscription-changes$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(transact(()=>planService.applyShopSubscriptionChange(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/orders'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'orders:read')
   return send(adminService.listOrders(db,state,url.searchParams))
  }
  if((m=path.match(/^\/v1\/admin\/orders\/([^/]+)\/retry$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'orders:write')
   return send(transact(()=>adminService.retryOrderGroup(db,state,m[1],b,ctx,now)))
  }
  if((m=path.match(/^\/v1\/admin\/orders\/([^/]+)\/refund$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'finance:write')
   return send(transact(()=>adminService.refundOrder(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/devices'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'devices:read')
   return send(adminService.listDevices(db,state,now))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/devices\/([^/]+)\/commands$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'devices:write')
   return send(transact(()=>adminService.sendDeviceCommand(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/printers'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'printers:read')
   return send(adminService.listPrinters(state))
  }
  if(path==='/v1/admin/finance'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'finance:read')
   return send(adminService.listFinance(db,state,url.searchParams,integrations))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/payouts\/([^/]+)\/approve$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'finance:write')
   return send(transact(()=>adminService.approvePayout(db,m[1],b,ctx,integrations,now)))
  }
  if(path==='/v1/admin/partners'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'partners:read')
   return send(adminService.listPartners(db,state))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/partners\/([^/]+)\/approve$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'partners:write')
   return send(transact(()=>adminService.decidePartner(db,state,m[1],{...b,status:b.status||'Approved'},ctx,now)))
  }
  if((m=path.match(/^\/v1\/admin\/partners\/([^/]+)\/referral$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'partners:write')
   return send(transact(()=>adminService.changePartnerReferral(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/support'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'support:read')
   return send(adminService.listSupport(db,state))
  }
  if((m=path.match(/^\/v1\/admin\/support\/([^/]+)$/))&&req.method==='PATCH'){
   adminService.requireAdmin(ctx,'support:write')
   return send(transact(()=>adminService.updateSupportTicket(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/infra'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'infra:read')
   return send(adminService.getInfraHealth(db,state,objects,integrations,now))
  }
  if(path==='/v1/admin/team'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'team:read')
   return send(adminService.listTeam(db))
  }
  if(path==='/v1/admin/team'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'team:write')
   return send(adminService.inviteStaff(db,b,ctx,now))
  }
  if((m=path.match(/^\/v1\/admin\/team\/([^/]+)\/revoke$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'team:write')
   return send(adminService.revokeStaff(db,m[1],b,ctx,now))
  }
  if(path==='/v1/admin/settings'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'settings:read')
   return send(adminService.getSettings(db))
  }
  if(path==='/v1/admin/settings'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'settings:write')
   return send(adminService.publishSettings(db,b,ctx,now))
  }
  if(path==='/v1/admin/audit'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'audit:read')
   return send(adminService.listAudit(db,url.searchParams))
  }
  if(path==='/v1/admin/audit.csv'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'export:read')
   return send(adminService.exportAuditCsv(db,url.searchParams),'text/csv')
  }
  if(path==='/v1/admin/plans'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'plans:read')
   return send(planService.getAdminPlans(db,state))
  }
  if(path==='/v1/admin/plans'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(planService.createPlan(db,b,ctx))
  }
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/draft$/))&&req.method==='PATCH'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(planService.saveDraft(db,m[1],b,ctx))
  }
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/preview$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:read')
   return send(planService.previewPlan(db,state,m[1],b))
  }
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/publish$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(planService.publishPlan(db,state,m[1],b,ctx))
  }
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/duplicate$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(planService.duplicatePlan(db,m[1],b,ctx))
  }
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/(archive|restore)$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'plans:write')
   return send(planService.setPlanArchiveState(db,m[1],m[2]==='archive',b,ctx))
  }
  check(false,'Unknown v1 endpoint',404)
 }
 const types={'/printer.webp':'image/webp','/app.js':'text/javascript','/style.css':'text/css','/logo.svg':'image/svg+xml','/press.svg':'image/svg+xml'}
 const file=Object.hasOwn(types,path)?path:'/index.html'
 send(fs.readFileSync('public'+file),types[file]||'text/html; charset=utf-8')
 }catch(e){res.statusCode=e.status||500;if(!e.status)console.error(e.message);send({error:e.status?e.message:'Unable to process request.'})}
})
server.on('close',()=>clearInterval(syncTimer))
server.listen(port,'127.0.0.1',()=>{
 console.log('Print file storage: '+objects.mode)
 const url='http://localhost:'+port
 console.log('InkOra '+url)
 if(process.argv.includes('--open')&&process.platform==='win32'){
 require('node:child_process').spawn('explorer.exe',[url],{windowsHide:true}).unref()
 }
})

function demoAgent(secret){
 const w=agent.worker(state,'campus')
 if(w&&!w.demoOnly)return null
 if(w&&w.key===crypto.createHash('sha256').update(secret).digest('hex'))return secret
 transact(()=>{agent.pair(state,'campus',secret);state.workers.campus.demoOnly=true})
 return secret
}
module.exports={server,db,demoAgent}
