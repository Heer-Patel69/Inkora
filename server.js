const {layout,layoutHash,computeGroupManifest,composeGroupPdf,composeA4}=require('./print-layout')
const integrations=require('./integrations')
const apiContract=require('./api-contract')
const agent=require('./agent-server')
const commerce=require('./commerce')
const {runMigrations,recordAudit,recordConsent,emitEvent,listDomainEvents}=require('./migrations')
const planService=require('./plan-service')
const adminService=require('./admin-service')
const ownerService=require('./owner-service')
const customerService=require('./customer-service')
const partnerService=require('./partner-service')
const qrWaService=require('./qr-wa-service')
const catalogService=require('./catalog-service')
const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {storage,r2}=require('./storage')
if(!process.env.NODE_TEST_CONTEXT&&fs.existsSync('.env'))process.loadEnvFile('.env')
const driver=process.env.NODE_TEST_CONTEXT?'local':process.env.INKORA_STORAGE||'local'
const envMode=()=>String(process.env.INKORA_ENV||(process.env.NODE_ENV==='production'?'production':'development')).toLowerCase()
if(envMode()==='production'){
 const adm=String(process.env.INKORA_ADMIN||'')
 if(adm.length<16||['test-only','dev-only','admin'].includes(adm))throw Error('Production mode requires strong INKORA_ADMIN (>=16 chars).')
 if(!process.env.INKORA_PUBLIC_ORIGIN)throw Error('Production mode requires INKORA_PUBLIC_ORIGIN.')
}
const {PDFDocument}=require('pdf-lib'), sharp=require('sharp'), lucide=require('lucide')
const port=Number(process.env.PORT||4175), dir=process.env.INKORA_DATA||'./local-data'
fs.mkdirSync(dir,{recursive:true})
const db=new DatabaseSync(dir+'/inkora.db')
db.exec('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, data BLOB)')
runMigrations(db,()=>Date.now())
const keyFile=dir+'/local.key'
if(!fs.existsSync(keyFile)&&db.prepare('SELECT 1 FROM state').get())throw Error('Restore the matching local.key before starting PrintFlix.')
const objects=storage(db,driver==='r2'?r2(process.env):null)
const syncTimer=setInterval(()=>objects.sync().catch(()=>console.warn('Storage sync interrupted')),2000)
syncTimer.unref()
if(!fs.existsSync(keyFile))fs.writeFileSync(keyFile,crypto.randomBytes(32),{mode:0o600})
const key=fs.readFileSync(keyFile)
const day=86400000, minute=60000, uid=()=>crypto.randomBytes(16).toString('hex'), now=Date.now
function legalDisclosures(db){
 const s=adminService.getSettings(db).current?.data||{}
 return {
  legalEntity:process.env.INKORA_LEGAL_ENTITY||s.legalEntity||'PrintFlix Legal Entity (pending verified business registration)',
  registeredAddress:process.env.INKORA_REGISTERED_ADDRESS||s.registeredAddress||'Registered business address pending verification (India)',
  branchAddresses:process.env.INKORA_BRANCH_ADDRESSES||s.branchAddresses||'No branch locations verified yet',
  businessId:process.env.INKORA_BUSINESS_ID||s.businessId||'Business / GSTIN registration pending verification',
  domain:process.env.INKORA_DOMAIN||s.domain||'',
  supportEmail:process.env.INKORA_SUPPORT_EMAIL||s.supportEmail||'',
  supportPhone:process.env.INKORA_SUPPORT_PHONE||s.supportPhone||'',
  supportHours:process.env.INKORA_SUPPORT_HOURS||s.supportHours||'Pending confirmation (IST)',
  supportContact:s.supportContact||'Support portal (verified contact pending publication)',
  grievanceName:process.env.INKORA_GRIEVANCE_NAME||s.grievanceName||'',
  grievanceEmail:process.env.INKORA_GRIEVANCE_EMAIL||s.grievanceEmail||'',
  grievancePhone:process.env.INKORA_GRIEVANCE_PHONE||s.grievancePhone||'',
  grievanceOfficer:s.grievanceOfficer||'Appointed Grievance Officer (details pending publication)',
  privacyEmail:process.env.INKORA_PRIVACY_EMAIL||s.privacyEmail||'',
  gatewayBaseline:s.gatewayBaselineNote||'2% + applicable GST (unverified baseline estimate)',
  platformPrintCommission:'0% offline fee; 4% online merchant fee (pending release approval); 0% customer fee',
  merchantOnlineFeeBps:400,
  merchantOnlineFeePendingApproval:true,
  voluntaryRefundFeeDeductionEnabled:false,
  sixPercentPenaltyApproved:false
 }
}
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
state.catalog??={version:2,extraPrinter:14900,extraAgent:9900,pass:2900,plans:[
 {name:'Cyan',agents:1,printers:1,Monthly:9900,Yearly:99000,Lifetime:198000,bonus:5000,yearlyBonus:50000},
 {name:'Magenta',agents:2,printers:4,Monthly:49900,Yearly:499000,Lifetime:998000,bonus:20000,yearlyBonus:200000},
 {name:'Yellow',agents:null,printers:null,Monthly:119900,Yearly:1199000,Lifetime:2398000,bonus:40000,yearlyBonus:400000},
 {name:'Key',agents:null,printers:null,Monthly:199900,Yearly:1999000,Lifetime:3998000,bonus:90000,yearlyBonus:900000}
]}
if(!state.catalog?.plans?.some(p=>p.name==='Key')||state.catalog.plans.find(p=>p.name==='Magenta')?.Monthly===39900||state.catalog.plans.find(p=>p.name==='Key')?.bonus!==90000){
 planService.syncLegacyCatalog(db,state)
}
planService.syncLegacyCatalog(db,state)
let saved
function save(){
 const json=JSON.stringify(state)
 if(json!==saved){db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)').run(json);saved=json}
}
const check=(ok,msg='Access denied',code=400)=>{if(!ok)throw Object.assign(new Error(msg),{status:code})}
const getShop=id=>state.shops.find(s=>s.id===id)
const compatible=(p,c,g=null)=>p.active&&p.role!=='Walk-in'&&(!c||p.mode==='Both')&&(!g?.duplex||(p.allowDuplex!==false&&p.capabilities?.autoDuplex!=='UNSUPPORTED'))&&(!g?.layout?.nup||!Array.isArray(p.allowedNup)||p.allowedNup.includes(Number(g.layout.nup)))
const open=s=>{
 const row=db.prepare('SELECT accepting_orders FROM shop_settings WHERE shop_id=?').get(s.id)
 return (!row||row.accepting_orders!==0)&&s.acceptingOrders!==false&&(!s.needsDevice||!!agent.worker(state,s.id))&&(!agent.worker(state,s.id)||agent.online(agent.worker(state,s.id)))&&commerce.isOpen(s,now())&&!s.banned&&s.until>now()&&s.paused<=now()&&s.printers.some(p=>compatible(p,false))
}
const publicShop=({id,name,address,pin,km,bw,color,wait,lat,lon,...rest})=>{
 const s=getShop(id)
 const setRow=db.prepare('SELECT automation_mode FROM shop_settings WHERE shop_id=?').get(id)
 return {...commerce.shopOptions(s),id,name,address,pin,km,bw,color,lat,lon,wait:Math.max(1,wait||1)+Math.ceil(load(id)/minute),online:open(s),colour:s.printers.some(p=>compatible(p,true)),automationMode:setRow?.automation_mode||s?.automationMode||'AUTO',whatsapp:qrWaService.getPublicShopWhatsapp(db,s)}
}
const active=o=>['Reserved','Queued','Printing','Review'].includes(o.status)
const load=id=>state.orders.filter(o=>o.shop===id&&active(o)).reduce((n,o)=>n+o.groups.filter(g=>!g.done).reduce((m,g)=>m+g.pages*4000,0),0)
function erase(o){
 for(const g of o.groups)for(const f of g.files){
 objects.erase(f.id);delete state.assets[f.id]}
}
function cancel(o,reason,kind='eligible_auto'){
 const wasPaid=!!o.paid&&o.status!=='Refunded'
 o.status=o.status==='Reserved'?'Released':'Refunded';o.reason=reason;delete o.code;erase(o)
 try{catalogService.releaseOrderStock(db,o.shop,o.id,reason,now)}catch{}
 if(wasPaid&&db.isOpen){
  const t=now(),refId='ref_'+crypto.randomBytes(8).toString('hex')
  db.prepare('INSERT OR IGNORE INTO order_refunds(id,order_id,shop_id,amount_paise,fee_deduction_paise,kind,provider_status,idempotency_key,reason,actor,actor_role,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
   .run(refId,o.id,o.shop,o.amount,0,kind,'ProcessingLocal','auto_cancel:'+o.id,reason,'system','system',t,t)
  db.prepare('INSERT OR IGNORE INTO refunds(id,order_id,shop_id,amount_paise,kind,reason,status,actor,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(refId,o.id,o.shop,o.amount,kind,reason,'Recorded','system',t)
  db.prepare('INSERT OR IGNORE INTO ledger_entries(id,kind,direction,shop_id,order_id,partner_id,amount_paise,currency,source,external_ref,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
   .run('ldg_'+refId,'refund','debit',o.shop,o.id,null,o.amount,'INR','auto_refund','auto_cancel:'+o.id,reason,t)
  o.refundedPaise=o.amount
 }
}
function markOrderReadyIfEligible(o,t=now()){
 if(o.groups.every(g=>g.done)){
  o.printsReadyAt??=t
  if(catalogService.areOrderItemsReady(db,o.shop,o.id)){
   o.status='Ready';o.deadline=t+3*day
  }
 }
}
function finishClaim(c){
 const o=state.orders.find(o=>o.id===c.id),g=o.groups[c.index],p=getShop(c.shop).printers[c.printer]
 check(!g.done&&p.job===o.id)
 g.done=true;delete p.job;delete state.claims[c.key]
 erase({groups:[g]})
 markOrderReadyIfEligible(o,now())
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
 for(const [id,a] of Object.entries(state.assets))if(!a.order&&a.expires<=t){
 objects.erase(id);delete state.assets[id]}
 for(const o of state.orders){
 if(o.status==='Reserved'&&o.expires<=t)cancel(o,'Reservation expired')
 if(o.status==='PendingReview'&&o.reviewExpiresAt&&o.reviewExpiresAt<=t){cancel(o,'Manual review expired (10 minutes)');o.status='ReviewExpired'}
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
 const delaySec=Number(p.postJobDelaySeconds??0)
 if(delaySec>0){
  p.nextEligibleAt=t+delaySec*1000
  try{db.prepare('UPDATE printer_settings SET next_eligible_at=? WHERE shop_id=? AND printer_index=?').run(p.nextEligibleAt,s.id,i)}catch{}
 }
 markOrderReadyIfEligible(order,t)
 }
 if(p.walkEnd>t||!p.active||p.nextEligibleAt>t)continue
 const pending=jobs.filter(o=>o.groups.some(g=>g.printer==null&&compatible(p,g.colour,g)))
 const o=pending.find(o=>t-o.paid>=13*minute)||pending.find(o=>o.next)||pending[0]
 if(!o||t-o.paid<13000&&!o.next)continue
 if(p.walkEnd+2*minute>t&&t-o.paid<13*minute&&!o.next)continue
 const g=o.groups.find(g=>g.printer==null&&compatible(p,g.colour,g))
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
const tickTimer=setInterval(()=>transact(tick),2000)
tickTimer.unref()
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
 const normalizedPrns=ownerService.getNormalizedPrinters(db,s)
 return groups.map((g,i)=>{
 const copies=+g.copies
 check(Number.isInteger(copies)&&copies>0&&copies<=999,'Choose 1 to 999 copies.')
 check(Array.isArray(g.files)&&g.files.length,'Add a file to each group.')
 let size=0
 const files=g.files.map(f=>{
 const a=state.assets[f.id]
 check(a&&a.sid===sid&&a.shop===s.id&&!a.order&&!seen.has(f.id),'File unavailable. Please upload again.')
 seen.add(f.id);size+=a.size;check(size<=100000000,'Maximum 100 MB per group.')
 const selected=range(f.range,a.pages),colors=g.mode==='Colour'?selected:g.mode==='Custom'&&f.colors?range(f.colors,a.pages):[]
 const allowed=new Set(selected);check(colors.every(n=>allowed.has(n)),'Colour pages must be within the print range.')
 return {id:f.id,pages:selected,colors}
 })
 const spec=layout(g.layout||{})
 const orientation=g.orientation==='Landscape'?'Landscape':'Portrait'
 const duplex=!!g.duplex
 const manifest=computeGroupManifest({layout:spec,orientation,duplex,copies,files})
 const colorPlacements=manifest.placementsPerCopy.filter(p=>p.color).length*copies
 const totalPlacements=manifest.placements
 const groupCandidate={colour:colorPlacements,duplex,layout:spec}
 check(normalizedPrns.some(p=>compatible(p,colorPlacements,groupCandidate)),duplex?'No active printer supports double-sided output on this shop.':'No compatible printer. Choose another shop.',duplex?422:400)
 return {layout:spec,layoutVersion:2,manifest:{sourcePages:manifest.sourcePages,placements:manifest.placements,printedSides:manifest.printedSides,physicalSheetsPlanned:manifest.physicalSheetsPlanned,colorSides:manifest.colorSides,bwSides:manifest.bwSides,arrangement:manifest.arrangement,repeatCount:manifest.repeatCount,repeatFileIndex:manifest.repeatFileIndex,repeatPage:manifest.repeatPage,driverCopies:manifest.driverCopies,driverNup:1,materializeCopies:manifest.materializeCopies,sideColors:manifest.sideColors,billingUnit:'LOGICAL_PLACEMENT'},orientation,duplex,name:String(g.name||'Group '+(i+1)).slice(0,80),files,copies,pages:totalPlacements,colour:colorPlacements,amount:((totalPlacements-colorPlacements)*s.bw+colorPlacements*s.color)}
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
 p.ledger.push({shop:s.id,kind,amount,time:now(),availableAt:now()+7*day})
}
function hashOtpCode(salt,code){
 return crypto.createHmac('sha256',String(salt)).update(String(code)).digest('hex')
}
function hashPassword(password){
 const salt=crypto.randomBytes(16).toString('hex')
 const derived=crypto.scryptSync(String(password),salt,32).toString('hex')
 return `scrypt:${salt}:${derived}`
}
function verifyPassword(password,stored){
 const parts=String(stored||'').split(':')
 if(parts[0]!=='scrypt'||parts.length!==3)return false
 const derived=crypto.scryptSync(String(password),parts[1],32)
 const target=Buffer.from(parts[2],'hex')
 return derived.length===target.length&&crypto.timingSafeEqual(derived,target)
}
function normalizeIndianPhone(raw){
 const digits=String(raw||'').replace(/\D/g,'')
 return digits.length===12&&digits.startsWith('91')?digits.slice(2):digits
}
function computeShopOnboardingStatus(shopObj){
 if(!shopObj)return 'Registered'
 if(shopObj.banned)return 'Suspended'
 const t=now()
 const kyc=ownerService.getMerchantKyc(db,shopObj)
 if(shopObj.until&&shopObj.until>t){
  const hasPaid=(shopObj.billing||[]).some(b=>Number(b.amount||0)>0)
  return hasPaid?'Paid Active':'Trial Active'
 }
 if(shopObj.until&&shopObj.until<=t&&shopObj.plan!=='Unactivated')return 'Expired'
 if(kyc.status==='Verified')return 'KYC Verified'
 if(['UnderReview','Submitted'].includes(kyc.status))return 'KYC Under Review'
 if(['Rejected','NeedsAction'].includes(kyc.status))return 'KYC Action Required'
 if(kyc.status==='Pending'||kyc.status==='NotStarted')return 'KYC Pending'
 return 'Registered'
}
function kycGateCheck(shopObj,{requireProviderRoute=true,action='commercial activation'}={}){
 if(!shopObj)return
 const hasAccount=!!db.prepare('SELECT 1 FROM shop_accounts WHERE shop_id=?').get(shopObj.id)
 const strict=hasAccount||integrations.switches.kyc||process.env.INKORA_ENFORCE_LIVE_KYC==='1'
 if(!strict)return
 const kyc=ownerService.getMerchantKyc(db,shopObj)
 if(kyc.status!=='Verified'){
  throw Object.assign(Error(`Verified KYC is required before ${action}. Current KYC status: ${kyc.status}.`),{status:403,code:'KYC_REQUIRED'})
 }
 if(integrations.switches.kyc&&requireProviderRoute&&!kyc.onlinePaymentsReady){
  throw Object.assign(Error(`Payment provider KYC & Route verification is still pending for ${action}. Admin approval alone cannot enable live collections.`),{status:403,code:'PROVIDER_KYC_REQUIRED'})
 }
}
function handle(path,b,user,sid,buf,pages,rotateFn){
 const shopActor=ownerService.resolveShopActor(db,state,user),s=shopActor?.shop
 const adminCtx=adminService.resolveAdminContext(db,user),admin=!!adminCtx
 const partnerCtx=partnerService.resolvePartnerContext(db,state,user)
 const o=state.orders.find(x=>x.id===b.id)
 const own=o&&user.phone&&o.sid===sid
 const owner=o&&s&&o.shop===s.id
 const audit=action=>state.audit.unshift({action,time:now(),id:b.id||s?.id||'',by:admin?adminCtx.actor:s?shopActor.actor:'customer'})
 const clean=({code,phone,sid,attempts,locked,...item})=>item
 if(['pairAgent','disconnectAgent','resolveAgent'].includes(path)){
  if(path==='pairAgent'&&s){
   ownerService.requireOwner(shopActor)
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
  const canKyc=adminCtx&&adminCtx.permissions.includes('kyc:read')
  const shopAcc=s?db.prepare('SELECT shop_id,email,owner_name,owner_phone,city,state_name,email_verified,mobile_verified,terms_version,terms_accepted_at FROM shop_accounts WHERE shop_id=?').get(s.id):null
  const pubCat=planService.getPublishedCatalog(db,integrations)
  return {catalog:state.catalog,publishedCatalog:pubCat,legalDisclosures:legalDisclosures(db),catalogFlags:catalogService.getCatalogFlags(),shopProducts:s?catalogService.listOwnerProducts(db,s.id):undefined,sortingSettings:s?ownerService.getSortingSettings(db,s.id):undefined,agent:s?agent.status(state,s):undefined,agentCounters:s?ownerService.getAgentCountersSnapshot(db,s,state,now):undefined,shopSettings:s?ownerService.getShopSettings(db,s):undefined,printersNormalized:s?ownerService.getNormalizedPrinters(db,s):undefined,notifications:s?ownerService.listShopNotifications(db,s.id,0,30):undefined,overview:s?ownerService.getShopOverview(db,state,s,new URLSearchParams(),now):undefined,layoutVersion:2,integrations:integrations.switches,experience:true,reviews:state.reviews||[],partners:canPartners?state.partners||[]:undefined,adminPartners:canPartners?adminService.listPartners(db,state,now).partners:undefined,adminPartnerTasks:canPartners?adminService.listPartners(db,state,now).tasks:undefined,adminKycQueue:canKyc?adminService.listKycQueue(db,state,new URLSearchParams()):undefined,partner:partnerCtx?partnerService.getPartnerDashboard(db,state,partnerCtx,now):undefined,shops:state.shops.map(publicShop),phone:user.phone,guestName:user.guestName,shop:s,shopAccount:shopAcc,onboardingStatus:s?computeShopOnboardingStatus(s):undefined,kyc:s?ownerService.getMerchantKyc(db,s):undefined,shopRole:shopActor?.role||null,reportsView:!!shopActor?.reportsView,lifecycle:s?ownerService.shopLifecycle(s,now):undefined,entitlements:s?planService.getShopEntitlements(db,state,s.id,now):undefined,offlineEvents:s?ownerService.listOfflineEvents(db,s):undefined,withdrawals:s&&shopActor.role==='owner'?ownerService.listWithdrawals(db,s):undefined,withdrawalSummary:s&&shopActor.role==='owner'?ownerService.getMerchantWithdrawalSummary(db,state,s,integrations,now):undefined,team:s&&shopActor.role==='owner'?ownerService.listShopTeam(db,s):undefined,admin,adminProfile:adminCtx?{role:adminCtx.role,name:adminCtx.name,permissions:adminCtx.permissions}:undefined,
 orders:state.orders.filter(o=>user.phone&&o.sid===sid&&!['Released'].includes(o.status)).map(o=>({...clean(o),displayNumber:o.displayNumber||'',bundles:ownerService.listOrderBundles(db,o.shop,o.id),items:catalogService.listOrderMerchandiseLines(db,o.shop,o.id),groups:o.groups.map(({cost,...g})=>g),code:o.code})).reverse(),
 queue:state.orders.filter(o=>(adminCtx?.permissions.includes('orders:read')||s&&o.shop===s.id)&&!['Released','Reserved'].includes(o.status)).map(o=>({...clean(o),displayNumber:o.displayNumber||'',bundles:ownerService.listOrderBundles(db,o.shop,o.id),items:catalogService.listOrderMerchandiseLines(db,o.shop,o.id)})).reverse(),
 tickets:state.tickets.filter(x=>adminCtx?.permissions.includes('support:read')||s&&x.shop===s.id||user.phone&&x.sid===sid).map(({phone,sid,...t})=>t),
 directory:canShops?state.shops:undefined,audit:canAudit?state.audit.slice(0,100):undefined}
 }
 if(path==='partner'){
 return partnerService.applyPartnerApplication(db,state,b,now)
 }
 if(path==='partnerLogin'){
 const out=partnerService.partnerLogin(db,state,user,b,now)
 if(rotateFn)rotateFn()
 return out
 }
 if(path==='partnerLogout'){
 return partnerService.partnerLogout(db,user,now)
 }
 if(path==='partnerDecision'){
 adminService.requireAdmin(adminCtx,'partners:write')
 const out=partnerService.partnerDecision(db,state,b.id,b,adminCtx,now)
 audit('Partner '+b.status)
 return out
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
 if(path==='guest'||path==='reserve'&&!user.phone&&b.mobile){
 check(typeof b.name==='string'&&b.name.trim().length>=2&&b.name.length<=70&&/^[6-9]\d{9}$/.test(String(b.mobile)),'Enter a name and valid mobile number.')
 user.phone=String(b.mobile);user.guestName=b.name.trim()
 if(path==='guest')return {}
 }
 if(path==='otp'){
 const login=String(b.login).trim().toLowerCase()
 check(/^[6-9]\d{9}$/.test(login)||/^[\w.+-]+@[\w.-]+\.\w+$/.test(login),'Enter a valid Indian mobile number or email.')
 const prev=db.prepare('SELECT * FROM otp_challenges WHERE sid=?').get(sid)
 if((envMode()==='production'||b.enforceCooldown===true)&&prev&&prev.cooldown_until>now()){
  throw Object.assign(Error('Please wait 30 seconds before requesting another OTP.'),{status:429,code:'OTP_COOLDOWN'})
 }
 const code=String(crypto.randomInt(100000,1000000))
 const salt=crypto.randomBytes(8).toString('hex')
 const digest=hashOtpCode(salt,code)
 const packedHash=salt+':'+digest
 db.prepare('INSERT OR REPLACE INTO otp_challenges(sid,login_norm,code_hash,attempts,expires_at,cooldown_until,created_at) VALUES(?,?,?,?,?,?,?)')
  .run(sid,login,packedHash,0,now()+300000,now()+30000,now())
 challenges.set(sid,{login,codeHash:digest,salt,attempts:0,maxAttempts:5,until:now()+300000})
 if(envMode()==='production')return {ok:true,sent:true,delivery:'out_of_band'}
 return {code,sent:true}
 }
 if(path==='verify'){
 const c=challenges.get(sid)
 const row=db.prepare('SELECT * FROM otp_challenges WHERE sid=?').get(sid)
 check(c&&row&&c.until>now()&&(row.attempts||0)<5,'Incorrect or expired OTP code.',403)
 const candidate=hashOtpCode(c.salt,String(b.code||''))
 if(candidate.length!==c.codeHash.length||!crypto.timingSafeEqual(Buffer.from(candidate,'hex'),Buffer.from(c.codeHash,'hex'))){
  const nextAtt=(row.attempts||0)+1
  const locked=nextAtt>=5
  c.attempts=nextAtt
  db.prepare('UPDATE otp_challenges SET attempts=? WHERE sid=?').run(nextAtt,sid)
  if(locked)challenges.delete(sid)
  return {__httpError:locked?'Too many incorrect OTP attempts. Request a new code.':'Incorrect or expired OTP code.',__status:locked?429:403,__code:locked?'OTP_LOCKED':'OTP_INVALID'}
 }
 if(c.login.includes('@')){
 let m=state.shops.find(x=>x.owner===c.login)
 if(!m){
 check(b.name&&b.address&&/^\d{6}$/.test(b.pin),'Enter your shop name, address and PIN.')
 check(b.termsAccepted!==false,'Accept Terms & Privacy to register.')
 const slug=String(b.name).toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,32)+'-'+uid().slice(0,4)
 m=shop(slug,String(b.name).slice(0,60),String(b.address).slice(0,100),b.pin,null,200,1000,null,null,null,c.login)
 m.plan='Unactivated';m.until=0;m.trialConsumed=false
 const ref=String(b.partnerCode||'').trim().toUpperCase()
 if(ref){
 partnerService.syncLegacyPartners(db,state)
 const partner=state.partners?.find(p=>p.code===ref&&p.status==='Approved')
 check(partner&&partner.email.toLowerCase()!==c.login.toLowerCase(),'Enter an approved partner code from another account.')
 m.referrer=partner.id
 db.prepare('INSERT OR IGNORE INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at) VALUES(?,?,0,NULL,?,?)').run(m.id,partner.id,'registration',now())
 }
 m.needsDevice=true;state.shops.push(m)
 recordConsent(db,{role:'owner',actor:c.login,shopId:m.id,policyVersion:b.policyVersion||'v2.0-2026-12-15',createdAt:now()})
 if(b.selectedPlanId&&b.selectedCycle&&b.mandateConsent===true){
  planService.startPlanSelectedTrial(db,state,m,{planId:b.selectedPlanId,cycle:b.selectedCycle,mandateConsent:true,mandateReference:b.mandateReference},{actor:c.login,role:'owner'},integrations,now)
 }
 }
 user.shop=m.id;delete user.employeeId
 }else{
 user.phone=c.login
 if(b.termsAccepted)recordConsent(db,{role:'customer',actor:'guest:'+sid,policyVersion:'v2.0-2026-12-15',createdAt:now()})
 }
 db.prepare('DELETE FROM otp_challenges WHERE sid=?').run(sid)
 challenges.delete(sid)
 if(rotateFn)rotateFn()
 return {}
 }
 if(path==='acceptInvite'){
 const empRes=ownerService.acceptEmployeeInvite(db,state,user,b,now)
 recordConsent(db,{role:'employee',actor:empRes.memberId,shopId:empRes.shopId,policyVersion:'v2.0-2026-12-15',createdAt:now()})
 return empRes
 }
 if(path==='logout'){
  if(user.staffSessionId)db.prepare('UPDATE staff_sessions SET revoked_at=? WHERE id=?').run(now(),user.staffSessionId)
  if(user.partnerSessionId)db.prepare('UPDATE partner_sessions SET revoked_at=? WHERE id=?').run(now(),user.partnerSessionId)
  delete state.sessions[sid];return {}
 }
 if(path==='admin'){
 check(process.env.INKORA_ADMIN&&b.secret===process.env.INKORA_ADMIN,'Invalid admin key.',403);user.admin=true;if(rotateFn)rotateFn();return {}
 }
 if(path==='staffLogin'){const out=adminService.staffLogin(db,user,b);if(rotateFn)rotateFn();return out}
 if(path==='publishCatalog'){
 adminService.requireAdmin(adminCtx,'plans:write')
 check(+b.version===state.catalog.version&&String(b.reason||'').trim().length>=4,'Check version and reason')
 const draft=structuredClone(state.catalog)
 for(const p of draft.plans)for(const k of ['Monthly','Yearly','Lifetime']){
 const price=Number(b[p.name+k])
 check(Number.isSafeInteger(price)&&price>0&&price<1000000,'Enter whole INR prices')
 p[k]=price*100
 }
 state.catalogHistory??=[];state.catalogHistory.push({snapshot:state.catalog,time:now(),reason:String(b.reason).slice(0,140)})
 draft.version++;state.catalog=draft;audit('Publish catalog '+draft.version)
 for(const p of draft.plans){
  const pid=p.name.toLowerCase()
  planService.saveDraft(db,pid,{prices:[{cycle:'monthly',amountPaise:p.Monthly,visible:true},{cycle:'yearly',amountPaise:p.Yearly,visible:true},{cycle:'lifetime',amountPaise:p.Lifetime,visible:true}],reason:b.reason},adminCtx)
  planService.publishPlan(db,state,pid,{reason:b.reason},adminCtx)
 }
 return {}
 }
 if(path==='ban'){
 adminService.requireAdmin(adminCtx,'shops:write')
 const target=getShop(b.id);check(target,'Shop not found.',404)
 const before={banned:!!target.banned}
 target.banned=!!b.value;audit(b.value?'Suspend':'Restore')
 recordAudit(db,{actor:adminCtx.actor,actorRole:adminCtx.role,action:b.value?'shop.suspend':'shop.reinstate',targetType:'shop',targetId:target.id,reason:b.reason||(b.value?'Suspended by admin':'Reinstated by admin'),before,after:{banned:target.banned},createdAt:now()})
 return {}
 }
 if(path==='upload'){
 const target=getShop(b.shop);check(target&&open(target),'Select an online shop.')
 const id=uid(),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
 const data=Buffer.concat([iv,cipher.update(buf),cipher.final(),cipher.getAuthTag()])
 objects.put(id,data)
 state.assets[id]={sid,shop:b.shop,size:buf.length,pages,expires:now()+30*minute}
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
 const merch=catalogService.validateAndPriceMerchandiseItems(db,m.id,b.items||[])
 const breakdown=commerce.price(m,groups,state.orders,user.phone,b.coupon,now(),{merchandiseSubtotalPaise:merch.merchandiseSubtotalPaise})
 if(path==='estimate')return merch.items.length?{...breakdown,items:merch.items}:breakdown
 let delay=load(m.id)+m.wait*minute
 for(const g of groups){
 const normalizedPrns=ownerService.getNormalizedPrinters(db,m)
 const free=Math.min(...normalizedPrns.filter(p=>compatible(p,g.colour,g)).map(p=>Math.max(0,(p.walkEnd||0)+2*minute-now())))
 check(delay+free<15*minute,'Queue is full. Please choose another shop.')
 delay+=g.pages*4000
 }
 const id=uid().slice(0,10).toUpperCase()
 for(const g of groups)for(const f of g.files)state.assets[f.id].order=id
 const pickupMinutes=b.pickupMinutes??0,instructions=String(b.instructions??'').trim()
 check([0,30,60,120].includes(pickupMinutes)&&instructions.length<=200,'Check the pickup time and instructions.')
 const waFiles=groups.flatMap(g=>g.files).filter(f=>state.assets[f.id].whatsappTokenHash)
 if(waFiles.length||b.waToken){
 const token=crypto.createHash('sha256').update(String(b.waToken||'')).digest('hex')
 check(waFiles.length&&waFiles.every(f=>state.assets[f.id].whatsappTokenHash===token),'Invalid WhatsApp checkout.',403)
 check(!b.paymentMethod||String(b.paymentMethod).toLowerCase()==='online','WhatsApp requires online payment.')
 check(db.prepare('UPDATE whatsapp_checkout_tokens SET used_at=? WHERE token_hash=? AND shop_id=? AND expires_at>? AND used_at IS NULL').run(now(),token,m.id,now()).changes===1,'Checkout no longer available.',409)
 }
 const src=b.waToken?'WhatsApp':b.source==='QR'?'QR':'Web',lHash=layoutHash(groups)
 check(!(src==='WhatsApp'&&String(b.paymentMethod||'').toLowerCase()==='cash'),'WhatsApp print orders require online payment only (Cash is disabled).')
 const setRow=db.prepare('SELECT automation_mode FROM shop_settings WHERE shop_id=?').get(m.id)
 const modeSnapshot=setRow?.automation_mode==='MANUAL'||m.automationMode==='MANUAL'?'MANUAL':'AUTO'
 const isManual=modeSnapshot==='MANUAL'
 const displayNumber=ownerService.allocateDisplayNumber(db,m.id,now)
 const markConsent=!!(b.markConsent||b.smartMarkConsent)
 const order={id,displayNumber,markConsent,sid,source:src,layoutHash:lHash,trackToken:'trk_'+crypto.randomBytes(24).toString('hex'),phone:user.phone,guestName:user.guestName,contact:user.phone?'••••••'+user.phone.slice(-4):'',request:b.request,shop:m.id,rateVersion:m.rateVersion||1,modeSnapshot,revision:1,groups,items:merch.items,pickupMinutes,instructions,...breakdown,created:now(),expires:now()+(isManual?10*minute:120000),reviewExpiresAt:isManual?now()+10*minute:null,status:isManual?'PendingReview':'Reserved'}
 order.items=catalogService.reserveItemsForOrder(db,m.id,id,String(b.idempotencyKey||id),merch.items,order.expires,now)
 ownerService.createOrderBundles(db,order,now)
 state.orders.push(order)
 if(isManual){
  ownerService.emitShopNotification(db,m.id,{eventId:'notif_rev_'+id,type:'order.review_required',aggregateId:id,payload:{orderRef:id,displayNumber,source:src,paymentState:'NOT_CHARGED',groupState:'PENDING_REVIEW',merchandiseCount:(order.items||[]).reduce((n,l)=>n+Number(l.quantity||0),0),merchandiseSubtotalPaise:order.merchandiseSubtotal||0,amountPaise:breakdown.amount},nowFn:now})
 }
 return {...clean(order),displayNumber,source:src,layoutHash:lHash,trackToken:order.trackToken,modeSnapshot,revision:1,items:order.items,groups:groups.map(({cost,...g})=>g)}
 }
 if(path==='pay'){
 check(own,'Customer only',403)
 if(o.paid)return {...clean(o),groups:o.groups.map(({cost,...g})=>g)}
 check(o.status!=='PendingReview','Order is awaiting shop owner approval before payment.',409)
 if(o.status==='Reserved'||o.status==='Approved'){
  check(!o.expires||o.expires>now(),'Reservation expired. Upload again.')
 }
 check(['Reserved','Approved'].includes(o.status),'Order cannot be paid in current state.')
 const m=getShop(o.shop)
 kycGateCheck(m,{requireProviderRoute:true,action:'accepting online print payments'})
 check(open(m)&&o.groups.every(g=>m.printers.some(p=>compatible(p,g.colour,g)&&!(p.walkEnd>now()+13*minute))),'Shop unavailable. No payment taken.')
 o.paid=now();o.status='Queued';o.code=String(crypto.randomInt(1000,10000));audit('Demo payment')
 catalogService.confirmPaidAllocation(db,o.shop,o.id,now)
 ownerService.emitShopNotification(db,o.shop,{eventId:'notif_pay_'+o.id,type:'order.payment_confirmed',aggregateId:o.id,payload:{orderRef:o.id,displayNumber:o.displayNumber||'',source:o.source||'Web',paymentState:'CAPTURED_TEST',groupState:'QUEUED',merchandiseCount:(o.items||[]).reduce((n,l)=>n+Number(l.quantity||0),0),merchandiseSubtotalPaise:o.merchandiseSubtotal||0,amountPaise:o.amount,test:true},nowFn:now})
 return {...clean(o),groups:o.groups.map(({cost,...g})=>g)}
 }
 if(path==='cancel'){
 check((own||owner||admin)&&['Reserved','PendingReview','Approved','Queued'].includes(o.status),'Cannot cancel after printing starts.')
 if(!own&&!admin&&o.paid)ownerService.requireOwner(shopActor)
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
 delete o.code;o.status='Collected';audit('Pickup')
 catalogService.collectOrderMerchandise(db,o.shop,o.id,now)
 return {}
 }
 if(path==='ticket'){
 check((own||s)&&String(b.message||'').trim(),'Enter a message.')
 state.tickets.unshift({id:uid(),shop:own?o.shop:s.id,sid:own?sid:null,phone:own?user.phone:null,order:own?o.id:null,message:String(b.message).slice(0,1000),status:'Open'});return {}
 }
 if(path==='reply'){
 const t=state.tickets.find(t=>t.id===b.id)
 check(t&&(admin||s?.id===t.shop)&&b.reply)
 t.reply=String(b.reply).slice(0,1000);t.status=admin?'Resolved':'Answered';audit('Support response');return {}
 }
 check(s,'Sign in as a shop owner.',403)
 if(path==='rates')ownerService.requireOwner(shopActor)
 if(commerce.modify(s,path,b)){if(path==='rates')ownerService.recordRateVersion(db,s,shopActor,now);audit(path);return {}}
 if(path==='readiness'){
 ownerService.requireOwner(shopActor)
 s.readiness={business:!!b.business,identity:!!b.identity,bank:!!b.bank}
 audit('Merchant checklist');return {}
 }
 if(path==='connect'){
 ownerService.requireOwner(shopActor)
 check((!s.until||s.needsDevice)&&!state.devices[user.device],'Trial already activated for this browser or shop.')
 state.devices[user.device]=s.id;s.wait=1;s.needsDevice=false

 }else if(path==='pause'){
 check([0,15,30,60,-1].includes(b.minutes));s.paused=b.minutes===-1?Number.MAX_SAFE_INTEGER:b.minutes?now()+b.minutes*minute:0
 }else if(path==='settings'){
 ownerService.requireOwner(shopActor)
 check(b.name&&b.address&&/^\d{6}$/.test(b.pin)&&[b.bw,b.color].every(x=>Number.isInteger(x)&&x>0&&x<100000),'Enter valid shop details and rates.')
 if(b.lat!==undefined||b.lon!==undefined){
 if((b.lat===''||b.lat===null)&&(b.lon===''||b.lon===null)){s.lat=null;s.lon=null}
 else{
 const lat=Number(b.lat),lon=Number(b.lon)
 check(b.lat!==''&&b.lon!==''&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85&&Math.abs(lon)<=180&&(lat!==0||lon!==0),'Enter a valid latitude (-85..85) and longitude (-180..180).')
 s.lat=lat;s.lon=lon
 }
 }
 Object.assign(s,{name:String(b.name).slice(0,60),address:String(b.address).slice(0,100),pin:b.pin,bw:b.bw,color:b.color})
 }else if(path==='printers'){
 ownerService.requireOwner(shopActor)
 check(!state.orders.some(o=>o.shop===s.id&&active(o))&&!s.printers.some(p=>p.walkEnd>now()),'Finish pending jobs before changing printers.')
 check(Array.isArray(b.list)&&b.list.every(p=>p.name&&['Both','B&W'].includes(p.mode)&&['Online','Walk-in','Both'].includes(p.role)))
 const nextActive=b.list.filter(p=>p.active).length
 check(s.slots===null||nextActive<=(s.slots||2),'Your plan has fewer active slots.')
 planService.enforcePrinterLimit(db,state,s,nextActive,now)
 s.printers=b.list.map((p,idx)=>{
  const prev=s.printers?.[idx]||{}
  return {...prev,name:String(p.name).slice(0,50),role:p.role,mode:p.mode,active:!!p.active}
 })
 try{
  for(const [idx,pr] of s.printers.entries()){
   db.prepare('UPDATE printer_settings SET display_name=?,role=?,allow_color=?,enabled=?,updated_at=? WHERE shop_id=? AND printer_index=?')
    .run(pr.name,pr.role,pr.mode==='Both'?1:0,pr.active?1:0,now(),s.id,idx)
  }
 }catch{}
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
 ownerService.requireOwner(shopActor)
 if(b.quoteId){
  if(b.event&&s.billing.some(x=>x.event===b.event))return {}
  const chk=planService.checkoutSubscriptionQuote(db,state,s,b,shopActor,integrations,partnerService,agent,now)
  if(chk.status==='Failed'||chk.status==='PendingProvider')check(false,chk.reason||'Payment not confirmed.',402)
 }else{
  const name=({Basic:'Cyan',Plus:'Magenta'})[b.plan]||b.plan,p=state.catalog.plans.find(x=>x.name===name)
  const cycle=b.cycle||'Monthly'
  check(p&&['Monthly','Yearly'].includes(cycle)&&Number.isSafeInteger(b.extra)&&b.extra>=0&&b.extra<100000,'Invalid subscription')
  check(!b.version||+b.version===state.catalog.version,'Refresh the price quote.',409)
  if(b.event&&s.billing.some(x=>x.event===b.event))return {}
  check(!b.extra||cycle==='Monthly'&&p.printers!==null,'No extra printers on this plan')
  const slots=p.printers===null?null:p.printers+b.extra
  check(slots===null||s.printers.filter(p=>p.active).length<=slots,'Deactivate extra printers first.')
  check(p.agents===null||agent.devices(state,s.id).length<=p.agents,'Disconnect extra PCs before switching.')
  const isFirstPaid=!s.billing.length
  const prevCycle=String(s.billing.at(-1)?.cycle||'').toLowerCase()
  const cycleLower=cycle.toLowerCase()
  const isUpgradeFromMonthly=!isFirstPaid&&prevCycle==='monthly'&&['yearly','lifetime'].includes(cycleLower)
  s.slots=slots;s.agentCap=p.agents;s.plan=name;s.until=Math.max(now(),s.until||0)+(cycle==='Monthly'?30:365)*day
  const amount=p[cycle]+state.catalog.extraPrinter*b.extra
  const payEvent=b.event||uid()
  s.billing.push({time:now(),amount,cycle,event:payEvent,snapshot:{...p,version:state.catalog.version,extra:b.extra}})
  const pid=planService.resolveShopPlanId(db,name),ver=pid?planService.getLatestPublishedVersion(db,pid):null
  if(ver)planService.createSubscriptionSnapshot(db,{shopId:s.id,planId:pid,planVersionId:ver.id,cycle:cycleLower,amountPaise:amount,extraPrinters:b.extra,extraAgents:0,entitlements:ver.entitlements,startsAt:now(),expiresAt:s.until,providerRef:'demo_renew'})
  partnerService.recordSubscriptionCommission(db,state,s,{sourcePaymentId:payEvent,planId:pid||name.toLowerCase(),cycle:cycleLower,amountPaise:amount,isFirstPaid,isUpgradeFromMonthly,nowFn:now})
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
 const correlationId=apiContract.requestId(req.headers['x-correlation-id']||req.headers['x-request-id'])
 res.setHeader('X-Correlation-Id',correlationId)
 const versioned=apiContract.isV1(req.url),wrapped=apiContract.wantsEnvelope(req)
 if(versioned){res.setHeader('X-Inkora-Contract',apiContract.VERSION);res.setHeader('Vary','X-Inkora-Contract')}
 const send=(data,type='application/json')=>{res.setHeader('Content-Type',type);res.end(type==='application/json'?JSON.stringify(wrapped?apiContract.envelope(data,res.statusCode,correlationId):data):data)}
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' https://rsms.me; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob: mediastream:; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 const syncAgentTelemetry=(op,reqBody,out,shopSecret)=>{
  if(!shopSecret)return
  const entry=Object.entries(state.workers||{}).find(([,w])=>w.key===crypto.createHash('sha256').update(String(shopSecret)).digest('hex'))
  if(!entry)return
  const [wKey,w]=entry, shopId=wKey.split('|')[0], t=now()
  db.prepare(`
   INSERT INTO heartbeats_latest(agent_id,shop_id,version,kind,paused,physical,last_seen,updated_at)
   VALUES(?,?,?,?,?,?,?,?)
   ON CONFLICT(agent_id) DO UPDATE SET version=excluded.version, kind=excluded.kind, paused=excluded.paused, physical=excluded.physical, last_seen=excluded.last_seen, updated_at=excluded.updated_at
  `).run(w.device,shopId,w.version||'0.4.0',w.kind||'Tray',w.paused?1:0,w.physical?1:0,w.seen||t,t)
  if(out?.ticket){
   db.prepare(`
    INSERT OR IGNORE INTO print_attempts(id,order_id,shop_id,group_index,agent_device,fencing_token,stage,physical,printer_index,reason,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
   `).run('att_'+crypto.randomBytes(8).toString('hex'),out.id,shopId,state.claims[out.ticket]?.index??0,w.device,out.ticket,'claimed',out.physical?1:0,out.printer??0,'',t,t)
  }else if(reqBody?.ticket&&['start','done','fail','heartbeat'].includes(op)){
   const claim=state.claims?.[reqBody.ticket]
   const stage=op==='start'?'printing':op==='fail'?'needs_confirmation':op==='done'?(claim?'needs_confirmation':'completed'):null
   if(stage)db.prepare('UPDATE print_attempts SET stage=?, reason=?, updated_at=? WHERE fencing_token=?').run(stage,String(reqBody.reason||claim?.reason||''),t,reqBody.ticket)
  }
 }
 try{
 const host=req.headers.host
 const pubOrigin=process.env.INKORA_PUBLIC_ORIGIN||''
 const pubHost=(()=>{try{return pubOrigin?new URL(pubOrigin).host:''}catch{return ''}})()
 const lanOrigins=String(process.env.INKORA_LAN_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)
 const lanHosts=lanOrigins.map(u=>{try{return new URL(u).host}catch{return ''}}).filter(Boolean)
 const allowedHosts=['127.0.0.1:'+port,'localhost:'+port,pubHost,...lanHosts].filter(Boolean)
 check(allowedHosts.includes(host),'Invalid host header',403)
 const isHttps=Boolean(req.headers['x-forwarded-proto']==='https'||pubOrigin.startsWith('https://'))
 res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
 if(isHttps||envMode()==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains')
 const baseOrigin=(isHttps?'https':'http')+'://'+host
 const allowedOrigins=[baseOrigin,'http://'+host,'https://'+host,pubOrigin,...lanOrigins].filter(Boolean)
 const cookieFlags='; Path=/; HttpOnly; SameSite=Strict'+(isHttps&&envMode()==='production'?'; Secure':'')
 const url=new URL(req.url,baseOrigin), path=url.pathname
 if(['/download/PrintFlixSetup.exe','/download/InkoraSetup.exe','/download/InkOraSetup.exe'].includes(path)){
 res.setHeader('Content-Disposition','attachment; filename="PrintFlixSetup.exe"')
 return send(fs.readFileSync('agent/PrintFlixSetup.exe'),'application/octet-stream')
 }
 if(path.startsWith('/download/')){res.statusCode=404;return send({error:'Use PrintFlixSetup.exe'})}
 if(path==='/agent-version')return send('InkOra Agent 1','text/plain')
 if(path==='/icons.js')return send('window.icons='+JSON.stringify(icons),'text/javascript')
 if(path==='/updates/windows.json'&&req.method==='GET')return send(require('./ops/windows.json'))
 if(path==='/v1/agents/update-manifest'&&req.method==='GET'){
  const sha=p=>fs.existsSync(p)?crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'):''
  const payload={
   version:require('./ops/windows.json').version,
   channel:'pilot',
   heartbeatIntervalSeconds:60,
   staleThresholdSeconds:90,
   minPollIntervalMs:5000,
   idleRestartRequired:true,
   rollbackSupported:false,
   agentSha256:sha('agent/InkOraAgent.exe'),
   setup:{url:'/download/PrintFlixSetup.exe',sha256:sha('agent/PrintFlixSetup.exe')},
   generatedAt:now()
  }
  const secret=process.env.INKORA_ADMIN||'inkora-manifest-dev'
  const signature=crypto.createHmac('sha256',secret).update(JSON.stringify(payload)).digest('hex')
  return send({...payload,signature})
 }
 if(path.startsWith('/v1/agents/')||path.startsWith('/v1/devices/')){
  check(['POST','GET'].includes(req.method)&&!req.headers.origin&&req.headers['x-inkora']==='agent','Agent only',403)
  const chunks=[];let size=0
  if(req.method==='POST'){
   for await(const chunk of req){size+=chunk.length;check(size<=65536,'Too large',413);chunks.push(chunk)}
  }
  const b=req.method==='POST'?JSON.parse(Buffer.concat(chunks).toString()||'{}'):Object.fromEntries(url.searchParams.entries())
  const secret=req.headers.authorization?.replace(/^Bearer /,''),sub=path.startsWith('/v1/agents/')?path.slice(11):path.slice(12)
  transact(tick)
  if(sub==='pair'){
   check(req.method==='POST','POST required',405)
   const tries=(attempts.get('pair-local')||[]).filter(t=>t>now()-minute)
   check(tries.length<12,'Wait one minute before retrying.',429);attempts.set('pair-local',[...tries,now()])
   const out=transact(()=>agent.dispatch(state,secret,b,'pair',finishClaim,compatible))
   return send({...out,heartbeatIntervalSeconds:60,pollIntervalMs:5000,correlationId})
  }

  if(sub==='shop-summary'){
   const [s,w]=agent.auth(state,secret)
   w.seen=now()
   if(typeof b.pc==='string')w.pc=b.pc.slice(0,64)
   if(Array.isArray(b.local))w.local=b.local.slice(0,40).map(x=>({name:String(x.name).slice(0,100),status:String(x.status).slice(0,50)}))
   syncAgentTelemetry('shop-summary',b,{},secret)
   const pcs=agent.devices(state,s.id).map(d=>[d.device,d.pc||'Unknown',d.device===w.device?'This PC':'Remote',agent.online(d)?'Online':'Offline',d.seen?new Date(d.seen).toISOString():'Never',d.version||'Unknown',String(d.local?.length??'?')])
   const printers=s.printers.map(p=>[p.name,p.active?'Enabled':'Disabled',p.job?'Busy':'Unknown'])
   const jobs=state.orders.filter(o=>o.shop===s.id&&o.paid).flatMap(o=>o.groups.map((g,i)=>[o.id,o.source||'Online',g.done?'Completed':o.status,String(g.pages??'?'),String(g.copies),new Date(o.paid).toISOString(),o.status==='Refunded'?'Refunded':'Paid',s.printers[g.printer]?.name||'Unassigned',String(g.colour??'?')]))
   for(const e of db.prepare('SELECT * FROM offline_events WHERE shop_id=? ORDER BY observed_at DESC LIMIT 500').all(s.id))jobs.push([e.id,'Offline',e.status,String(e.pages),String(e.copies),new Date(e.observed_at).toISOString(),e.status==='Detected'?'Unrecorded':'Manual',e.printer_id||'Unknown',e.color===1?String(e.pages):e.color===0?'0':'?'])
   const faults=agent.status(state,s).jobs.filter(j=>j.stage==='Review').map(j=>[j.id,s.printers[j.printer]?.name||'Unknown','Check output before retry','Unknown'])
   for(const d of agent.devices(state,s.id))if(agent.online(d))for(const p of d.local||[])if(/offline|error|jam|paper out|fault/i.test(p.status))faults.push([d.pc,p.name,p.status,'Unknown'])
   const counters=ownerService.getAgentCountersSnapshot(db,s,state,now)
   return send({ok:true,shopId:s.id,shop:s.name,cap:s.agentCap===null?'Unlimited':String(s.agentCap||1),pcs,printers,jobs:jobs.sort((a,b)=>b[5].localeCompare(a[5])).slice(0,500),faults,counters})
  }
  if(sub==='telemetry'){
   const [s,w]=agent.auth(state,secret)
   if(req.method==='GET')return send({...ownerService.getAgentCountersSnapshot(db,s,state,now),correlationId})
   check(req.method==='POST','POST or GET required',405)
   const out=transact(()=>ownerService.recordAgentTelemetryBatch(db,state,s,{...b,pcName:b.pcName||b.pc||w.pc},now))
   return send({ok:true,...out,correlationId})
  }
  if(sub==='heartbeat'){
   const [s,w]=agent.auth?agent.auth(state,secret):(() => {throw Object.assign(Error('Agent auth unavailable'),{status:500})})()
   w.seen=now()
   if(b.version)w.version=String(b.version).slice(0,24)
   if(b.kind)w.kind=b.kind==='Service'?'Service':'Tray'
   if(b.paused!==undefined)w.paused=!!b.paused
   let out={}
   if(b.ticket)out=transact(()=>agent.dispatch(state,secret,b,'heartbeat',finishClaim,compatible))
   else save()
   syncAgentTelemetry('heartbeat',b,out,secret)
   const pendingCmds=db.prepare("SELECT id,command,payload_json,created_at FROM device_commands WHERE shop_id=? AND status='PendingAck' ORDER BY created_at ASC LIMIT 5").all(s.id)
   return send({ok:true,shop:s.id,device:w.device,serverTimeUtc:now(),heartbeatIntervalSeconds:60,commands:pendingCmds,correlationId})
  }
  if(sub==='jobs/claim'){
   const [s]=agent.auth(state,secret)
   if(db.prepare('SELECT 1 FROM shop_accounts WHERE shop_id=?').get(s.id)&&(s.billing||[]).length>0){
    kycGateCheck(s,{requireProviderRoute:false,action:'claiming paid commercial print jobs'})
   }
   const out=transact(()=>agent.dispatch(state,secret,b,'poll',finishClaim,compatible))
   syncAgentTelemetry('poll',b,out,secret)
   return send({...out,fencingToken:out.ticket||null,correlationId})
  }
  let mJob
  if((mJob=sub.match(/^jobs\/([^/]+)\/events$/))){
   const stageMap={spooling:'start',printing:'start',completed:'done',needs_confirmation:'fail',failed:'fail'}
   const op=stageMap[b.stage]||b.stage
   check(['start','done','fail','heartbeat'].includes(op),'Invalid job event stage.')
   const claim=agent.access(state,secret,b.ticket)
   check(claim.id===mJob[1],'Job mismatch',403)
   if(op==='start'&&state.claims?.[b.ticket]?.stage==='Processing'){
    syncAgentTelemetry('start',b,{},secret)
    return send({ok:true,stage:'Processing',correlationId})
   }
   const out=transact(()=>agent.dispatch(state,secret,b,op,finishClaim,compatible))
   syncAgentTelemetry(op,b,out,secret)
   return send({ok:true,jobId:mJob[1],stage:b.stage,correlationId})
  }
  if(sub==='offline-events/batch'){
   const [s,w]=agent.auth(state,secret)
   const events=Array.isArray(b.events)?b.events:[]
   check(events.length<=100,'Maximum 100 events per batch.')
   const results=transact(()=>events.map(ev=>ownerService.ingestOfflineEvent(db,s,{...ev,deviceId:w.device},now)))
   return send({ok:true,shopId:s.id,processed:results.length,results,accepted:results.filter(x=>!x.deduplicated).map(x=>x.event.event_id),duplicate:results.filter(x=>x.deduplicated).map(x=>x.event.event_id),rejected:[],correlationId})
  }
  check(false,'Unknown agent endpoint',404)
 }
 if(path.startsWith('/agent/')){
 check(req.method==='POST'&&!req.headers.origin&&req.headers['x-inkora']==='agent','Agent only',403)
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;check(size<=16384);chunks.push(chunk)}
 const b=JSON.parse(Buffer.concat(chunks).toString()||'{}'),secret=req.headers.authorization?.replace(/^Bearer /,''),op=path.slice(7)
 transact(tick)
 if(op==='pair'){
 const tries=(attempts.get('pair-local')||[]).filter(t=>t>now()-minute)
 check(tries.length<12,'Wait one minute before retrying.',429);attempts.set('pair-local',[...tries,now()])
 }
 if(op==='document'){
 const pdf=await agent.documentFor(state,secret,b.ticket,readPrint,db)
 agent.access(state,secret,b.ticket)
 res.setHeader('X-InkOra-SHA256',crypto.createHash('sha256').update(pdf).digest('hex'))
 return send(pdf,'application/pdf')
 }
 const out=transact(()=>agent.dispatch(state,secret,b,op,finishClaim,compatible))
 if(op!=='pair')syncAgentTelemetry(op,b,out,secret)
 return send(out)
 }
 if(path==='/qr'){
 const id=url.searchParams.get('shop');const m=getShop(id);check(m);
 if(url.searchParams.get('wa')==='1'){
  const wa=qrWaService.getPublicShopWhatsapp(db,m)
  check(wa.connected&&wa.waUrl,'WhatsApp not connected for this shop.')
  return send(await qr(wa.waUrl),'image/svg+xml')
 }
 return send(await qr(baseOrigin+'/s/'+id),'image/svg+xml')
 }
 if(path.startsWith('/api/')){
 check(req.method==='POST'&&req.headers['x-inkora']==='1'&&(!req.headers.origin||allowedOrigins.includes(req.headers.origin)),'Invalid request',403)
 const cookie=name=>req.headers.cookie?.match(new RegExp('(?:^|; *)'+name+'_'+port+'=([a-f0-9]{32})(?:;|$)'))?.[1]
 let sid=cookie('inkora')
 if(!Object.hasOwn(state.sessions,sid)){
 sid=uid();const device=cookie('device')||uid()
 state.sessions[sid]={device}
 res.setHeader('Set-Cookie',['inkora_'+port+'='+sid+cookieFlags,'device_'+port+'='+device+'; Max-Age=31536000'+cookieFlags])
 }
 const rotateSession=()=>{
  const oldSid=sid, nextSid=uid(), prev=state.sessions[oldSid], dev=cookie('device')||prev?.device||uid()
  if(prev){state.sessions[nextSid]=prev;delete state.sessions[oldSid]}
  for(const a of Object.values(state.assets||{}))if(a.sid===oldSid)a.sid=nextSid
  for(const ord of (state.orders||[]))if(ord.sid===oldSid)ord.sid=nextSid
  db.prepare('UPDATE upload_sessions SET sid=? WHERE sid=?').run(nextSid,oldSid)
  db.prepare('UPDATE order_quotes SET sid=? WHERE sid=?').run(nextSid,oldSid)
  db.prepare('UPDATE guest_sessions SET sid=? WHERE sid=?').run(nextSid,oldSid)
  sid=nextSid
  res.setHeader('Set-Cookie',['inkora_'+port+'='+nextSid+cookieFlags,'device_'+port+'='+dev+'; Max-Age=31536000'+cookieFlags])
  return nextSid
 }
 const action=path.slice(5),upload=action==='upload',chunks=[]
 if(upload){const target=getShop(req.headers['x-inkora-shop']);check(target&&open(target),'Select an online shop.')}
 let n=0
 for await(const c of req){n+=c.length;check(n<=(upload?1e8:5e6),'File or request too large.',413);chunks.push(c)}
 const buf=Buffer.concat(chunks),b=upload?{shop:req.headers['x-inkora-shop']}:JSON.parse(buf.toString()||'{}')
 if(upload){
  const curBytes=Object.values(state.assets||{}).filter(a=>a.sid===sid&&!a.order&&a.expires>now()).reduce((s,a)=>s+(a.size||0),0)
  check(curBytes+buf.length<=1e8,'Session upload group limit (100 MB) exceeded.',413)
 }
 const pages=upload?await parseFile(buf):null
 if(['otp','verify','admin','staffLogin','acceptInvite','partnerLogin'].includes(action)){
 const tries=(attempts.get(sid)||[]).filter(t=>t>now()-minute);check(tries.length<20,'Please wait a minute.',429);tries.push(now());attempts.set(sid,tries)
 }
 transact(tick)
 if(['razorpay','kyc','payout','autoPrint','webhook'].includes(action))integrations.disabled()
 if(action==='installedIPP'){
 check(state.sessions[sid]?.shop,'Owner only',403)
 return send(await integrations.installedIPP())
 }
 if(action==='proof'){
 const spec=layout(b.layout)
 const reqFiles=Array.isArray(b.files)&&b.files.length?b.files:[{id:b.id,range:b.range||''}]
 for(const f of reqFiles){
  const a=state.assets[f.id]
  check(a&&a.sid===sid&&!a.order&&a.expires>now(),'Draft expired or unavailable.',403)
 }
 const filesMeta=reqFiles.map(f=>{const a=state.assets[f.id];return {id:f.id,pages:range(f.range,a.pages),colors:[]}})
 const groupObj={orientation:b.orientation==='Landscape'?'Landscape':'Portrait',duplex:!!b.duplex,copies:1,layout:spec,files:filesMeta}
 const manifest=computeGroupManifest(groupObj)
 const fullFirstSideRefs=manifest.placementsPerCopy.slice(0,spec.nup||1)
 const compactedFiles=fullFirstSideRefs.reduce((acc,r)=>{const last=acc.at(-1);if(last&&last.id===r.fileId)last.pages.push(r.page);else acc.push({id:r.fileId,pages:[r.page],colors:[]});return acc},[])
 const proofDoc=await composeGroupPdf(id=>readPrint(id),{...groupObj,layout:{...spec,arrangement:'ORDER'},files:compactedFiles})
 for(const f of reqFiles)check(state.assets[f.id]&&!state.assets[f.id].order,'File unavailable.',403)
 return send(proofDoc,'application/pdf')
 }
 const apiResult=transact(()=>handle(action,b,state.sessions[sid],sid,buf,pages,rotateSession))
 if(apiResult&&apiResult.__httpError)throw Object.assign(Error(apiResult.__httpError),{status:apiResult.__status||403,code:apiResult.__code||'FORBIDDEN'})
 return send(apiResult)
 }
 if(path.startsWith('/v1/')||(req.method==='POST'&&(path.startsWith('/admin/')||path.startsWith('/track/')))||(req.method==='GET'&&path.startsWith('/track/')&&(req.headers['x-inkora']==='1'||!req.headers.accept?.includes('text/html')))){
  const cookie=name=>req.headers.cookie?.match(new RegExp('(?:^|; *)'+name+'_'+port+'=([a-f0-9]{32})(?:;|$)'))?.[1]
  let sid=cookie('inkora')
  if(!Object.hasOwn(state.sessions,sid)){
   sid=uid();const device=cookie('device')||uid()
   state.sessions[sid]={device}
   res.setHeader('Set-Cookie',['inkora_'+port+'='+sid+cookieFlags,'device_'+port+'='+device+'; Max-Age=31536000'+cookieFlags])
  }
  const rotateV1Session=()=>{
   const oldSid=sid, nextSid=uid(), prev=state.sessions[oldSid], dev=cookie('device')||prev?.device||uid()
   if(prev){state.sessions[nextSid]=prev;delete state.sessions[oldSid]}
   for(const a of Object.values(state.assets||{}))if(a.sid===oldSid)a.sid=nextSid
   for(const ord of (state.orders||[]))if(ord.sid===oldSid)ord.sid=nextSid
   db.prepare('UPDATE upload_sessions SET sid=? WHERE sid=?').run(nextSid,oldSid)
   db.prepare('UPDATE order_quotes SET sid=? WHERE sid=?').run(nextSid,oldSid)
   db.prepare('UPDATE guest_sessions SET sid=? WHERE sid=?').run(nextSid,oldSid)
   sid=nextSid
   save()
   res.setHeader('Set-Cookie',['inkora_'+port+'='+nextSid+cookieFlags,'device_'+port+'='+dev+'; Max-Age=31536000'+cookieFlags])
   return nextSid
  }
  const user=state.sessions[sid]
  const isMut=['POST','PATCH','PUT','DELETE'].includes(req.method)
  if(path==='/v1/webhooks/razorpay'&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e6,'Too large',413);chunks.push(c)}
   const raw=Buffer.concat(chunks)
   return send(transact(()=>{
    const out=adminService.processWebhook(db,state,raw,req.headers['x-razorpay-signature'],process.env.RAZORPAY_WEBHOOK_SECRET,now)
    if(!out.deduplicated){
     const ev=JSON.parse(raw.toString('utf8')||'{}')
     if(ev.sourcePaymentId&&['subscription.refunded','refund.processed','chargeback.created'].includes(ev.event)){
      partnerService.reverseCommissionForPayment(db,state,ev.sourcePaymentId,ev.reason||ev.event,now)
     }
     if(ev.refundId&&['refund.processed','refund.failed'].includes(ev.event)){
      const nextSt=ev.event==='refund.processed'?'Completed':'Failed'
      db.prepare('UPDATE order_refunds SET provider_status=?, updated_at=? WHERE id=?').run(nextSt,now(),ev.refundId)
     }
     const subRes=planService.reconcileWebhookPayment(db,state,ev,partnerService,agent,now)
     if(subRes)return {...out,...subRes}
    }
    return out
   }))
  }
  if(path==='/v1/webhooks/payouts'&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e6,'Too large',413);chunks.push(c)}
   const raw=Buffer.concat(chunks)
   return send(transact(()=>partnerService.processPayoutWebhook(db,raw,req.headers['x-razorpay-signature'],process.env.RAZORPAY_WEBHOOK_SECRET,now)))
  }
  if(path==='/v1/webhooks/kyc'&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e6,'Too large',413);chunks.push(c)}
   const raw=Buffer.concat(chunks)
   return send(transact(()=>ownerService.applyKycWebhookUpdate(db,raw,req.headers['x-razorpay-signature'],process.env.RAZORPAY_WEBHOOK_SECRET,now)))
  }
  if(path==='/v1/webhooks/whatsapp'&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e8,'Too large',413);chunks.push(c)}
   const raw=Buffer.concat(chunks)
   const storeAsset=(bytes,shopId,sessId,pgCount)=>{
    const aid=uid(),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
    const enc=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
    objects.put(aid,enc)
    state.assets[aid]={sid:sessId,shop:shopId,size:bytes.length,pages:pgCount,expires:now()+30*minute}
    return aid
   }
   const out=await qrWaService.processWhatsappWebhook(db,state,raw,req.headers['x-hub-signature-256'],process.env.WHATSAPP_APP_SECRET,parseFile,storeAsset,open,baseOrigin,now)
   save()
   return send(out)
  }
  if(isMut)check(req.headers['x-inkora']==='1'&&(!req.headers.origin||allowedOrigins.includes(req.headers.origin)),'Invalid request',403)
  let m
  if((m=path.match(/^\/v1\/uploads\/([^/]+)\/complete$/))&&req.method==='POST'){
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=1e8,'File too large.',413);chunks.push(c)}
   const buf=Buffer.concat(chunks)
   transact(tick)
   const storeAsset=(bytes,shopId,sessId,pgCount)=>{
    const aid=uid(),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
    const enc=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
    objects.put(aid,enc)
    state.assets[aid]={sid:sessId,shop:shopId,size:bytes.length,pages:pgCount,expires:now()+30*minute}
    return aid
   }
   return send(await customerService.completeUpload(db,state,sid,m[1],buf,parseFile,storeAsset,open,now).then(r=>transact(()=>r)))
  }
  let b={}
  if(isMut){
   const maxReqBytes=path==='/v1/kyc/upload'?8e6:/\/product-media$/.test(path)?4e6:1e6
   const chunks=[];let n=0
   for await(const c of req){n+=c.length;check(n<=maxReqBytes,'Request too large.',413);chunks.push(c)}
   b=JSON.parse(Buffer.concat(chunks).toString()||'{}')
  }
  // Appendix E & F: Public Shop Info, Products Slider & Media
  if((m=path.match(/^\/v1\/public\/shops\/([^/]+)$/))&&req.method==='GET'){
   transact(tick)
   return send(customerService.getPublicShop(state,m[1],publicShop,open))
  }
  if((m=path.match(/^\/v1\/public\/shops\/([^/]+)\/products$/))&&req.method==='GET'){
   const shp=getShop(decodeURIComponent(m[1]))
   check(shp,'Shop not found.',404)
   return send(catalogService.listPublicShopProducts(db,shp))
  }
  if((m=path.match(/^\/v1\/product-media\/([^/]+)$/))&&req.method==='GET'){
   const med=catalogService.readProductMedia(db,decodeURIComponent(m[1]))
   res.setHeader('Cache-Control','public, max-age=3600')
   return send(med.bytes,med.mime)
  }
  if(path==='/v1/guest-sessions'&&req.method==='POST'){
   return send(transact(()=>customerService.createOrUpdateGuestSession(db,user,sid,b,now)))
  }
  if(path==='/v1/guest-sessions'&&req.method==='DELETE'){
   return send(transact(()=>customerService.forgetGuestSession(db,user,sid,now)))
  }
  if((path==='/v1/uploads/initiate'||path==='/v1/uploads/init')&&req.method==='POST'){
   transact(tick)
   return send(customerService.initiateUpload(db,state,sid,b,open,now))
  }
  if(path==='/v1/uploads/complete'&&req.method==='POST'){
   check(b.uploadId&&b.contentBase64,'uploadId and contentBase64 required.')
   const buf=Buffer.from(String(b.contentBase64),'base64')
   transact(tick)
   const storeAsset=(bytes,shopId,sessId,pgCount)=>{
    const aid=uid(),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
    const enc=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
    objects.put(aid,enc)
    state.assets[aid]={sid:sessId,shop:shopId,size:bytes.length,pages:pgCount,expires:now()+30*minute}
    return aid
   }
   return send(await customerService.completeUpload(db,state,sid,b.uploadId,buf,parseFile,storeAsset,open,now).then(r=>transact(()=>r)))
  }
  if((path==='/v1/quotes'||path==='/v1/orders/quote')&&req.method==='POST'){
   transact(tick)
   return send(customerService.createOrderQuote(db,state,user,sid,b,quote,open,now))
  }
  if(path==='/v1/orders'&&req.method==='POST'){
   return send(transact(()=>{tick();return customerService.createOrderFromQuote(db,state,user,sid,b,quote,open,compatible,load,now)}))
  }
  if(path==='/v1/orders/checkout'&&req.method==='POST'){
   return send(transact(()=>{
    tick()
    const ord=customerService.createOrderFromQuote(db,state,user,sid,b,quote,open,compatible,load,now)
    kycGateCheck(getShop(ord.shop),{requireProviderRoute:true,action:'accepting online print payments'})
    const pay=customerService.recordOrderPayment(db,state,user,sid,ord.id,b,open,compatible,integrations,now)
    return {...ord,...pay,correlationId}
   }))
  }
  if((m=path.match(/^\/v1\/orders\/([^/]+)\/payment$/))&&req.method==='POST'){
   return send(transact(()=>{
    tick()
    const ordObj=state.orders.find(x=>x.id===m[1])
    if(ordObj)kycGateCheck(getShop(ordObj.shop),{requireProviderRoute:true,action:'accepting online print payments'})
    return customerService.recordOrderPayment(db,state,user,sid,m[1],b,open,compatible,integrations,now)
   }))
  }
  if((m=path.match(/^\/v1\/orders\/([^/]+)\/status$/))&&req.method==='GET'){
   transact(tick)
   const tokenParam=req.headers['x-track-token']||url.searchParams.get('token')
   if(tokenParam)return send(customerService.getOrderByTrackToken(db,state,String(tokenParam)))
   const ord=state.orders.find(x=>x.id===m[1])
   check(ord&&user.phone&&ord.sid===sid,'Scoped token or matching guest session required.',403)
   return send(customerService.getOrderByTrackToken(db,state,ord.trackToken))
  }
  if((m=path.match(/^\/(?:v1\/)?track\/([^/]+)$/))&&req.method==='GET'){
   const tries=(attempts.get('trk:'+sid)||[]).filter(t=>t>now()-minute);check(tries.length<40,'Please wait a minute.',429);tries.push(now());attempts.set('trk:'+sid,tries)
   transact(tick)
   return send(customerService.getOrderByTrackToken(db,state,m[1]))
  }
  if((m=path.match(/^\/(?:v1\/)?track\/([^/]+)\/cancel$/))&&req.method==='POST'){
   return send(transact(()=>{tick();return customerService.cancelByTrackToken(state,m[1],cancel)}))
  }
  if((m=path.match(/^\/(?:v1\/)?track\/([^/]+)\/issue$/))&&req.method==='POST'){
   return send(transact(()=>{tick();return customerService.reportIssueByTrackToken(db,state,m[1],b,now)}))
  }
  if(path==='/v1/catalog'&&req.method==='GET')return send(planService.getPublishedCatalog(db,integrations))
  if(path==='/v1/plans'&&req.method==='GET')return send(planService.getPublishedPlans(db))
  if(path==='/v1/auth/shop/register'&&req.method==='POST'){
   const tries=(attempts.get('sreg:'+sid)||[]).filter(t=>t>now()-minute)
   check(tries.length<12,'Too many registration attempts. Please wait a minute.',429)
   attempts.set('sreg:'+sid,[...tries,now()])
   return send(transact(()=>{
    const shopName=String(b.shopName||b.name||'').trim()
    const address=String(b.address||'').trim()
    const city=String(b.city||'').trim()
    const pin=String(b.pin||'').trim()
    const stateName=String(b.state||b.stateName||'').trim()
    const ownerName=String(b.ownerName||'').trim()
    const ownerPhone=normalizeIndianPhone(b.ownerPhone||b.phone||'')
    const email=String(b.email||'').trim().toLowerCase()
    const password=String(b.password||'')
    const partnerCode=String(b.partnerCode||'').trim().toUpperCase()
    const termsVersion=String(b.policyVersion||'v2.0-2026-12-15')

    check(shopName.length>=2&&shopName.length<=60,'Enter your shop business name (2–60 characters).')
    check(address.length>=3&&address.length<=120,'Enter your complete shop address.')
    check(city.length>=2&&city.length<=60,'Enter your city or town.')
    check(/^\d{6}$/.test(pin),'Enter a valid 6-digit PIN code.')
    check(stateName.length>=2&&stateName.length<=60,'Enter your state.')
    check(ownerName.length>=2&&ownerName.length<=65,'Enter the owner full name.')
    check(/^[6-9]\d{9}$/.test(ownerPhone),'Enter a valid 10-digit Indian mobile number.')
    check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)&&email.length<=120,'Enter a valid email address.')
    check(password.length>=8&&password.length<=128,'Choose a password with at least 8 characters.')
    check(b.termsAccepted===true,'Accept the Terms & Conditions and Privacy Policy to register.')
    check(!state.shops.some(x=>String(x.owner||'').toLowerCase()===email)&&!db.prepare('SELECT 1 FROM shop_accounts WHERE email=?').get(email),'An account with this email already exists. Please sign in instead.',409)

    let refPartner=null
    if(partnerCode){
     partnerService.syncLegacyPartners(db,state)
     refPartner=state.partners?.find(p=>p.code===partnerCode&&p.status==='Approved')
     check(refPartner,'Invalid or unapproved partner referral code.',400)
     const refPhone=normalizeIndianPhone(refPartner.phone||'')
     check(refPartner.email.toLowerCase()!==email&&(!refPhone||refPhone!==ownerPhone),'Self-referral is not allowed.',400)
    }

    const slug=shopName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,32)+'-'+uid().slice(0,4)
    const mShop=shop(slug,shopName,`${address}, ${city}, ${stateName}`.slice(0,100),pin,null,200,1000,null,null,null,email)
    mShop.city=city
    mShop.state=stateName
    mShop.ownerName=ownerName
    mShop.phone=ownerPhone
    mShop.plan='Unactivated'
    mShop.until=0
    mShop.trialConsumed=false
    mShop.needsDevice=true
    mShop.onboardingStatus='Registered'
    if(refPartner)mShop.referrer=refPartner.id
    state.shops.push(mShop)

    const tNow=now()
    const pwHash=hashPassword(password)
    const emailVerified=b.emailVerified===false?0:1
    const mobileVerified=b.mobileVerified===false?0:1
    db.prepare(`
     INSERT INTO shop_accounts(shop_id,email,owner_name,owner_phone,city,state_name,password_hash,email_verified,mobile_verified,terms_version,terms_accepted_at,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(mShop.id,email,ownerName,ownerPhone,city,stateName,pwHash,emailVerified,mobileVerified,termsVersion,tNow,tNow,tNow)

    if(refPartner){
     db.prepare('INSERT OR IGNORE INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at) VALUES(?,?,0,NULL,?,?)')
      .run(mShop.id,refPartner.id,'registration',tNow)
    }
    recordConsent(db,{role:'owner',actor:email,shopId:mShop.id,policyVersion:termsVersion,accepted:true,createdAt:tNow})
    recordAudit(db,{actor:email,actorRole:'owner',action:'shop.register',targetType:'shop',targetId:mShop.id,reason:'New shop account registered',after:{shopId:mShop.id,city,pin,referrer:refPartner?.id||null,termsVersion},createdAt:tNow})

    user.shop=mShop.id
    delete user.employeeId
    rotateV1Session()

    return {
     shopId:mShop.id,
     shopName:mShop.name,
     email,
     ownerName,
     onboardingStatus:'Registered',
     kycStatus:'NotStarted',
     referrerPartnerId:refPartner?.id||null,
     termsVersion,
     termsAcceptedAt:tNow
    }
   }))
  }
  if(path==='/v1/auth/shop/login'&&req.method==='POST'){
   const tries=(attempts.get('slogin:'+sid)||[]).filter(t=>t>now()-minute)
   check(tries.length<20,'Too many login attempts. Please wait a minute.',429)
   attempts.set('slogin:'+sid,[...tries,now()])
   const email=String(b.email||b.login||'').trim().toLowerCase()
   const password=String(b.password||'')
   check(email&&password,'Email and password are required.')
   const acc=db.prepare('SELECT * FROM shop_accounts WHERE email=?').get(email)
   check(acc&&verifyPassword(password,acc.password_hash),'Invalid email or password.',403)
   const mShop=getShop(acc.shop_id)
   check(mShop,'Shop record not found.',404)
   user.shop=mShop.id
   delete user.employeeId
   rotateV1Session()
   return send({
    authenticated:true,
    shopId:mShop.id,
    shopName:mShop.name,
    onboardingStatus:computeShopOnboardingStatus(mShop),
    kycStatus:ownerService.getMerchantKyc(db,mShop).status
   })
  }
  if(path==='/v1/legal'||(m=path.match(/^\/v1\/legal\/([^/]+)$/))&&req.method==='GET'){
   const legalDocs=['terms','privacy','refund-policy','shipping-delivery','payment-policy','acceptable-use','shop-agreement','subscription-policy','partner-agreement','data-retention','grievance','cookie-policy']
   const aliasMap={'refunds':'refund-policy','fulfilment':'shipping-delivery','subscription':'subscription-policy','commission-payout':'partner-agreement','shop-guide':'shop-agreement','faqs':'terms','about':'grievance','contact':'grievance'}
   const meta={
    version:'v2.0-2026-12-15',
    effectiveDate:'2026-12-15',
    languages:['en','hi','gu'],
    draftNotice:'Draft Legal & Payment Compliance Pack v2.0 pending legal counsel, business registration and translation review.',
    disclosures:legalDisclosures(db),
    pages:legalDocs
   }
   if(m){
    const resolvedSlug=aliasMap[m[1]]||m[1]
    check(legalDocs.includes(resolvedSlug),'Legal document page not found.',404)
    return send({...meta,slug:resolvedSlug})
   }
   return send(meta)
  }
  if(path==='/v1/auth/me'&&req.method==='GET'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   const pCtx=partnerService.resolvePartnerContext(db,state,user)
   const actorKeys=[user.phone?'guest:'+sid:null,sActor?.actor,pCtx?.email,ctx?.actor].filter(Boolean)
   const consents=actorKeys.length?db.prepare('SELECT id,role,shop_id,policy_version,accepted,created_at FROM consent_records WHERE actor=? ORDER BY created_at DESC LIMIT 10').all(actorKeys[0]):[]
   return send({
    guest:user.phone?{authenticated:false,remembered:true,name:user.guestName||'',maskedMobile:ownerService.maskPhone(user.phone)}:null,
    shopActor:sActor?{shopId:sActor.shop.id,shopName:sActor.shop.name,role:sActor.role,reportsView:!!sActor.reportsView}:null,
    partner:pCtx?{id:pCtx.id,name:pCtx.name,status:pCtx.status,code:pCtx.code,kycStatus:pCtx.kyc_status}:null,
    admin:ctx?{actor:ctx.actor,role:ctx.role,permissions:ctx.permissions,mfaVerified:!!ctx.mfaVerified}:null,
    consents
   })
  }
  if(path==='/v1/auth/consent'&&req.method==='POST'){
   const sActor=ownerService.resolveShopActor(db,state,user)
   const pCtx=partnerService.resolvePartnerContext(db,state,user)
   const role=b.role||(sActor?sActor.role:pCtx?'partner':'customer')
   const actor=b.actor||(sActor?sActor.actor:pCtx?pCtx.email:'guest:'+sid)
   const id=recordConsent(db,{role,actor,shopId:b.shopId||sActor?.shop.id||null,policyVersion:b.policyVersion||'v2.0-2026-12-15',accepted:b.accepted!==false,createdAt:now()})
   return send({id,accepted:b.accepted!==false})
  }
  if(path==='/v1/auth/logout'&&req.method==='POST'){
   return send(transact(()=>{
    if(user.staffSessionId)db.prepare('UPDATE staff_sessions SET revoked_at=? WHERE id=?').run(now(),user.staffSessionId)
    if(user.partnerSessionId)db.prepare('UPDATE partner_sessions SET revoked_at=? WHERE id=?').run(now(),user.partnerSessionId)
    delete state.sessions[sid]
    return {loggedOut:true}
   }))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/entitlements$/))&&req.method==='GET'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   check(sActor?.shop.id===m[1]||ctx?.permissions.includes('shops:read'),'Access denied',403)
   return send(planService.getShopEntitlements(db,state,m[1],now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/subscription$/))&&req.method==='GET'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   check(sActor?.shop.id===m[1]||ctx?.permissions.includes('shops:read'),'Access denied',403)
   return send(planService.getShopSubscriptionDetail(db,state,m[1],agent,now))
  }
  if(path==='/v1/billing/quotes'&&req.method==='POST'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   const targetShop=b.shopId||sActor?.shop.id
   check(targetShop&&(sActor?.shop.id===targetShop&&sActor.role==='owner'||ctx?.permissions.includes('plans:write')),'Shop owner or Super Admin required',403)
   return send(planService.createBillingQuote(db,state,targetShop,b,now))
  }
  if(path==='/v1/billing/checkout'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   if(!b.simulateFail){
    kycGateCheck(sActor.shop,{requireProviderRoute:false,action:'paid commercial subscription activation'})
   }
   if(b.simulateFail===true){
    try{transact(()=>planService.checkoutSubscriptionQuote(db,state,sActor.shop,b,sActor,integrations,partnerService,agent,now))}catch(e){
     const payId='pay_'+crypto.randomBytes(8).toString('hex')
     const qAmt=b.quoteId?(db.prepare('SELECT amount_paise FROM billing_quotes WHERE id=?').get(b.quoteId)?.amount_paise||0):0
     db.prepare('INSERT INTO payments(id,shop_id,quote_id,provider,provider_payment_id,amount_paise,currency,status,reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(payId,sActor.shop.id,b.quoteId||null,'sandbox',null,qAmt,'INR','Failed','Simulated failed payment',now(),now())
     res.statusCode=e.status||402
     return send({error:e.message,paid:false,status:'Failed'})
    }
   }
   return send(transact(()=>planService.checkoutSubscriptionQuote(db,state,sActor.shop,b,sActor,integrations,partnerService,agent,now)))
  }
  if(path==='/v1/events'&&req.method==='GET'){
   const ctx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   check(sActor||ctx,'Authenticated shop or admin session required.',403)
   const since=Number(url.searchParams.get('since')||0)
   const reqShopId=url.searchParams.get('shopId')
   const shopScope=ctx?reqShopId:sActor.shop.id
   return send({events:listDomainEvents(db,{shopId:shopScope,since,limit:Number(url.searchParams.get('limit')||50)})})
  }
  if(path==='/v1/subscriptions/trial'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(transact(()=>planService.startPlanSelectedTrial(db,state,sActor.shop,b,sActor,integrations,now)))
  }
  if(path==='/v1/subscriptions/trial/cancel'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(transact(()=>planService.cancelSubscriptionTrial(db,state,sActor.shop,b,sActor,now)))
  }
  if(path==='/v1/kyc/upload'&&req.method==='POST'){
   const tries=(attempts.get('kycup:'+sid)||[]).filter(t=>t>now()-minute*60)
   check(tries.length<30,'Too many KYC uploads. Try again later.',429)
   attempts.set('kycup:'+sid,[...tries,now()])
   const sActor=ownerService.resolveShopActor(db,state,user)
   const pCtx=partnerService.resolvePartnerContext(db,state,user)
   const targetRole=b.ownerType==='partner'?'partner':sActor?.role==='owner'?'shop':pCtx?'partner':null
   check(targetRole,'Authenticated Shop Owner or Partner session required for KYC upload.',403)
   if(targetRole==='shop'){
    check(sActor&&sActor.role==='owner','Only shop owners can upload shop KYC documents.',403)
   }else{
    check(pCtx,'Partner session required.',403)
   }
   const ownerId=targetRole==='shop'?sActor.shop.id:pCtx.id
   const upRes=transact(()=>ownerService.storeKycEvidenceFile(db,dir,key,{ownerType:targetRole,ownerId,docType:b.docType,mime:b.mime,base64:b.contentBase64},now))
   recordAudit(db,{actor:targetRole==='shop'?sActor.actor:pCtx.email,actorRole:targetRole,action:'kyc.evidence_upload',targetType:'kyc_file',targetId:upRes.fileId,reason:`Uploaded ${upRes.docType}`,after:{docType:upRes.docType,mime:upRes.mime,sizeBytes:upRes.sizeBytes},createdAt:now()})
   return send(upRes)
  }
  if((m=path.match(/^\/v1\/(?:kyc\/evidence|admin\/kyc)\/([^/]+)\/view$/))&&req.method==='GET'||(m=path.match(/^\/v1\/kyc\/evidence\/([^/]+)$/))&&req.method==='GET'){
   const aCtx=adminService.resolveAdminContext(db,user,req)
   const sActor=ownerService.resolveShopActor(db,state,user)
   const pCtx=partnerService.resolvePartnerContext(db,state,user)
   const fileMeta=db.prepare('SELECT id,owner_type,owner_id FROM kyc_evidence_files WHERE id=?').get(m[1])
   check(fileMeta,'KYC evidence not found.',404)
   const isAllowedAdmin=!!(aCtx&&aCtx.permissions.includes('kyc:read'))
   const isOwningShop=!!(fileMeta.owner_type==='shop'&&sActor&&sActor.role==='owner'&&sActor.shop.id===fileMeta.owner_id)
   const isOwningPartner=!!(fileMeta.owner_type==='partner'&&pCtx&&pCtx.id===fileMeta.owner_id)
   check(isAllowedAdmin||isOwningShop||isOwningPartner,'Unauthorized KYC document access.',403)
   const dec=ownerService.readKycEvidenceDecrypted(db,dir,key,m[1])
   recordAudit(db,{actor:isAllowedAdmin?aCtx.actor:isOwningShop?sActor.actor:pCtx.email,actorRole:isAllowedAdmin?aCtx.role:fileMeta.owner_type,action:'kyc.evidence_viewed',targetType:'kyc_file',targetId:dec.id,reason:'Authorized short-lived inspection',createdAt:now()})
   res.setHeader('Cache-Control','no-store, private, max-age=0')
   return send(dec.buffer,dec.mime)
  }
  if(path==='/v1/owner/kyc'&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,url.searchParams.get('shopId')||null)
   ownerService.requireOwner(sActor)
   return send(ownerService.getMerchantKyc(db,sActor.shop))
  }
  if(path==='/v1/owner/kyc'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(await ownerService.submitMerchantKyc(db,state,sActor.shop,b,sActor,integrations,now).then(r=>transact(()=>r)))
  }
  if(path==='/v1/owner/withdrawals'&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,url.searchParams.get('shopId')||null)
   ownerService.requireOwner(sActor)
   return send(ownerService.getMerchantWithdrawalSummary(db,state,sActor.shop,integrations,now))
  }
  if(path==='/v1/owner/withdrawals/quote'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(ownerService.quoteMerchantWithdrawal(db,state,sActor.shop,b.amountPaise,integrations,now))
  }
  if(path==='/v1/owner/withdrawals'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(transact(()=>ownerService.requestVerifiedOwnerWithdrawal(db,state,sActor.shop,b,sActor,integrations,now)))
  }
  if(path==='/v1/owner/payments'&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,url.searchParams.get('shopId')||null)
   ownerService.requireOwner(sActor)
   return send(ownerService.getOwnerPaymentsLedger(db,state,sActor.shop,url.searchParams,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/commercial\/activate$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   kycGateCheck(sActor.shop,{requireProviderRoute:true,action:'commercial go-live'})
   return send(transact(()=>{
    sActor.shop.commercialActive=true
    recordAudit(db,{actor:sActor.actor,actorRole:sActor.role,action:'shop.commercial_activate',targetType:'shop',targetId:sActor.shop.id,reason:'Verified KYC shop activated commercial mode',after:{commercialActive:true},createdAt:now()})
    return {shopId:sActor.shop.id,commercialActive:true,onboardingStatus:computeShopOnboardingStatus(sActor.shop)}
   }))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/agent-counters$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getAgentCountersSnapshot(db,sActor.shop,state,now))
  }
  if(path==='/v1/subscriptions/changes'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   ownerService.requireOwner(sActor)
   return send(transact(()=>planService.submitOwnerSubscriptionChange(db,state,sActor.shop,b,sActor,agent,integrations,now)))
  }
  // Partner Program & Wallet v1 routes
  if(path==='/v1/referrals/validate'&&req.method==='POST'){
   return send(b.bindShop?transact(()=>partnerService.validateAndBindReferral(db,state,user,b,now)):partnerService.validateAndBindReferral(db,state,user,b,now))
  }
  if(path==='/v1/partner/apply'&&req.method==='POST'){
   const payload={...b,passcode:b.passcode||b.password||''}
   return send(transact(()=>partnerService.applyPartnerApplication(db,state,payload,now)))
  }
  if(path==='/v1/partner/login'&&req.method==='POST'){
   const tries=(attempts.get('plogin:'+sid)||[]).filter(t=>t>now()-minute);check(tries.length<20,'Please wait a minute.',429);tries.push(now());attempts.set('plogin:'+sid,tries)
   const out=transact(()=>partnerService.partnerLogin(db,state,user,{...b,passcode:b.passcode||b.password||''},now))
   rotateV1Session()
   return send(out)
  }
  if(path==='/v1/partner/logout'&&req.method==='POST'){
   return send(transact(()=>partnerService.partnerLogout(db,user,now)))
  }
  if(path==='/v1/partner/dashboard'&&req.method==='GET'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(transact(()=>partnerService.getPartnerDashboard(db,state,pCtx,now)))
  }
  if(path==='/v1/partner/wallet'&&req.method==='GET'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(transact(()=>partnerService.getPartnerWalletSummary(db,pCtx.id,now)))
  }
  if(path==='/v1/partner/shops'&&req.method==='GET'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send({shops:partnerService.getPartnerShops(db,state,pCtx)})
  }
  if(path==='/v1/partner/tasks'&&req.method==='GET'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send({tasks:partnerService.listPartnerTasks(db,state,pCtx)})
  }
  if((m=path.match(/^\/v1\/partner\/tasks\/([^/]+)\/status$/))&&req.method==='POST'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(transact(()=>partnerService.updatePartnerTaskStatus(db,state,pCtx,m[1],b,now)))
  }
  if(path==='/v1/partner/kyc'&&req.method==='POST'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(transact(()=>partnerService.submitPartnerKycAndBeneficiary(db,pCtx,b,integrations,now)))
  }
  if(path==='/v1/partner/withdrawals/quote'&&req.method==='POST'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(partnerService.quotePartnerWithdrawal(db,state,pCtx,b.amountPaise,now))
  }
  if(path==='/v1/partner/withdrawals'&&req.method==='POST'){
   const pCtx=partnerService.requirePartner(db,state,user)
   return send(transact(()=>partnerService.requestPartnerWithdrawal(db,state,pCtx,b,integrations,now)))
  }
  // Appendix B & E: SmartMark Sorting, Bundles, Stationery Catalog & Packing Routes
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/sorting-settings$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getSortingSettings(db,sActor.shop.id))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/sorting-settings$/))&&['PUT','PATCH'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.updateSortingSettings(db,sActor.shop.id,b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/orders\/([^/]+)\/bundles$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send({bundles:ownerService.listOrderBundles(db,sActor.shop.id,m[2])})
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/bundles\/([^/]+)\/confirm$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.confirmBundleSorted(db,sActor.shop.id,m[2],sActor,b,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/bundles\/([^/]+)\/assign-bin$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.assignBundleBin(db,sActor.shop.id,m[2],sActor,b.binId,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/products$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(catalogService.listOwnerProducts(db,sActor.shop.id))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/products$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(catalogService.createProduct(db,sActor.shop.id,sActor,b,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/products\/order$/))&&req.method==='PUT'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(catalogService.reorderProducts(db,sActor.shop.id,sActor,b.orderedIds,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/products\/([^/]+)$/))&&['PATCH','PUT'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(catalogService.updateProduct(db,sActor.shop.id,m[2],sActor,b,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/products\/([^/]+)\/stock-adjustments$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(catalogService.adjustProductStock(db,sActor.shop.id,m[2],sActor,b,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/product-media$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   check(b.contentBase64,'contentBase64 required.')
   const buf=Buffer.from(String(b.contentBase64),'base64')
   return send(await catalogService.saveProductMedia(db,sActor.shop.id,buf,b.mime,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/merchandise-settings$/))&&['PATCH','PUT'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(transact(()=>catalogService.setShopSuggestionsEnabled(db,sActor.shop.id,!!b.suggestionsEnabled,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/orders\/([^/]+)\/items\/([^/]+)\/packing$/))&&['PATCH','POST'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>{
    const out=catalogService.packOrderLine(db,sActor.shop.id,m[2],m[3],sActor,b,now)
    const ord=state.orders.find(x=>x.id===m[2]&&x.shop===sActor.shop.id)
    if(ord)markOrderReadyIfEligible(ord,now())
    return out
   }))
  }
  // SO-01 Shop Owner Dashboard v1 routes
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/overview$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getShopOverview(db,state,sActor.shop,url.searchParams,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/orders$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getShopOrders(db,state,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/devices$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getShopDevices(db,state,sActor.shop,agent,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/devices\/pairing-code$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   planService.enforceFeature(db,state,sActor.shop,'online_queue',now)
   return send(transact(()=>agent.extend(state,sActor.shop,b,'pairAgent',finishClaim)))
  }
  if((m=path.match(/^\/v1\/orders\/([^/]+)\/review$/))&&req.method==='POST'){
   const ordObj=state.orders.find(x=>x.id===m[1])
   check(ordObj,'Order not found.',404)
   const sActor=ownerService.requireShopActor(db,state,user,ordObj.shop)
   check(sActor.role==='owner'||sActor.reportsView,'Shop owner or delegated operator required.',403)
   return send(transact(()=>customerService.reviewManualOrder(db,state,sActor.shop,m[1],b,sActor,cancel,now)))
  }
  if((m=path.match(/^\/v1\/orders\/([^/]+)\/dispatch$/))&&req.method==='POST'){
   const ordObj=state.orders.find(x=>x.id===m[1])
   check(ordObj,'Order not found.',404)
   const sActor=ownerService.requireShopActor(db,state,user,ordObj.shop)
   return send(transact(()=>customerService.dispatchOrderGroup(db,state,sActor.shop,m[1],sActor,now)))
  }
  if((m=path.match(/^\/v1\/orders\/([^/]+)\/test-capture$/))&&req.method==='POST'){
   check(envMode()!=='production','Test payment capture is forbidden in production.',403)
   return send(transact(()=>{
    tick()
    const ordObj=state.orders.find(x=>x.id===m[1])
    if(ordObj)kycGateCheck(getShop(ordObj.shop),{requireProviderRoute:false,action:'local test order payment'})
    return customerService.recordOrderPayment(db,state,user,sid,m[1],{...b,testCapture:true},open,compatible,integrations,now)
   }))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/settings$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getShopSettings(db,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/settings$/))&&['PUT','PATCH'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.updateShopSettings(db,state,sActor.shop,b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/printers$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   const base=ownerService.getShopPrinters(db,sActor.shop)
   return send({...base,normalizedPrinters:ownerService.getNormalizedPrinters(db,sActor.shop)})
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/printers\/(\d+)\/settings$/))&&['PATCH','PUT'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.updatePrinterSettings(db,state,sActor.shop,m[2],b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/notifications$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.listShopNotifications(db,sActor.shop.id,Number(url.searchParams.get('after')||0),Number(url.searchParams.get('limit')||50)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/notifications\/stream$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   res.statusCode=200
   res.setHeader('Content-Type','text/event-stream; charset=utf-8')
   res.setHeader('Cache-Control','no-store, no-transform')
   res.setHeader('Connection','keep-alive')
   const snap=ownerService.listShopNotifications(db,sActor.shop.id,Number(url.searchParams.get('after')||0),20)
   res.write(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`)
   const unsub=ownerService.subscribeShopNotifications(sActor.shop.id,ev=>{
    try{res.write(`id: ${ev.seq}\nevent: notification\ndata: ${JSON.stringify(ev)}\n\n`)}catch{}
   })
   const ka=setInterval(()=>{try{res.write(': ping\n\n')}catch{}},15000)
   req.on('close',()=>{clearInterval(ka);unsub()})
   return
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/notifications\/([^/]+)\/read$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.markShopNotificationRead(db,sActor.shop.id,m[2],sActor,now))
  }
  if(path==='/v1/notifications/subscriptions'&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   return send(ownerService.savePushSubscription(db,sActor.shop.id,sActor,b,now))
  }
  if(path==='/v1/notifications/subscriptions'&&req.method==='DELETE'){
   const sActor=ownerService.requireShopActor(db,state,user,b.shopId||null)
   return send(ownerService.deletePushSubscription(db,sActor.shop.id,b.endpoint,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/printers\/(\d+)\/test-page$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.runPrinterTestPage(db,sActor.shop,m[2],b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/reports$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.getShopReports(db,state,sActor.shop,sActor,url.searchParams,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/rates$/))&&['PUT','POST'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(transact(()=>{check(commerce.modify(sActor.shop,'rates',b));return ownerService.recordRateVersion(db,sActor.shop,sActor,now)}))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/offline-events$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.ingestOfflineEvent(db,sActor.shop,b,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/offline-sales\/([^/]+)\/mark-paid$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.markOfflineSalePaid(db,sActor.shop,m[2],b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/team$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(ownerService.listShopTeam(db,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/employees\/invite$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.inviteEmployee(db,sActor.shop,b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/employees\/([^/]+)\/permissions$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.setEmployeePermissions(db,sActor.shop,m[2],b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/employees\/([^/]+)\/revoke$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.revokeEmployee(db,sActor.shop,m[2],b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/refunds$/))&&req.method==='GET'){
   transact(tick)
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(ownerService.listShopRefunds(db,state,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/refunds\/request$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.requestDiscretionaryRefund(db,state,sActor.shop,b,sActor,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/withdrawals\/request$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(transact(()=>ownerService.requestWithdrawal(db,state,sActor.shop,b,sActor,integrations,now)))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/qr-design$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(qrWaService.getShopQrDesign(db,state,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/qr-design$/))&&['PUT','POST'].includes(req.method)){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(await qrWaService.saveShopQrDesign(db,state,sActor.shop,b,sActor,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/qr-design\/export$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(await qrWaService.exportShopQrPoster(db,state,sActor.shop,baseOrigin,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/whatsapp\/quota$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(qrWaService.getWhatsappUsage(db,state,sActor.shop,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/whatsapp$/))&&req.method==='GET'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   return send(qrWaService.getShopWhatsappStatus(db,state,sActor.shop))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/whatsapp\/connect$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(qrWaService.connectShopWhatsapp(db,state,sActor.shop,b,sActor,integrations,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/whatsapp\/disconnect$/))&&req.method==='POST'){
   const sActor=ownerService.requireShopActor(db,state,user,m[1])
   ownerService.requireOwner(sActor)
   return send(qrWaService.disconnectShopWhatsapp(db,state,sActor.shop,sActor,now))
  }
  if((m=path.match(/^\/v1\/shops\/([^/]+)\/whatsapp-checkout$/))&&req.method==='GET'){
   transact(tick)
   return send(transact(()=>qrWaService.resolveWhatsappCheckoutToken(db,state,m[1],url.searchParams.get('token'),sid,now)))
  }
  // SA-01 Super Admin v1 routes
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
  if((m=path.match(/^\/(?:v1\/)?admin\/(?:devices|agents)\/([^/]+)\/commands$/))&&req.method==='POST'){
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
  if(path==='/v1/admin/finance/reconcile'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'finance:write')
   return send(transact(()=>adminService.runDailyReconciliation(db,state,b,ctx,now)))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/payouts\/([^/]+)\/approve$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'finance:write')
   return send(transact(()=>adminService.approvePayout(db,m[1],b,ctx,integrations,now)))
  }
  if(path==='/v1/admin/partners'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'partners:read')
   return send(adminService.listPartners(db,state,now))
  }
  if(path==='/v1/admin/partner-tasks'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'partners:write')
   return send(transact(()=>adminService.assignPartnerTask(db,state,b,ctx,now)))
  }
  if(path==='/v1/admin/kyc'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'kyc:read')
   return send(adminService.listKycQueue(db,state,url.searchParams))
  }
  if((m=path.match(/^\/v1\/admin\/kyc\/([^/]+)\/decision$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'kyc:write')
   return send(transact(()=>adminService.reviewKycSubmission(db,state,m[1],b,ctx,integrations,now)))
  }
  if((m=path.match(/^\/(?:v1\/)?admin\/partners\/([^/]+)\/approve$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'partners:write')
   return send(transact(()=>adminService.decidePartner(db,state,m[1],{...b,status:b.status||'Approved'},ctx,now)))
  }
  if((m=path.match(/^\/v1\/admin\/partners\/([^/]+)\/referral$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'partners:write')
   return send(transact(()=>adminService.changePartnerReferral(db,state,m[1],b,ctx,now)))
  }
  if(path==='/v1/admin/commissions/reverse'&&req.method==='POST'){
   adminService.requireAdmin(ctx,'finance:write')
   const reason=String(b.reason||'').trim()
   check(b.sourcePaymentId&&reason.length>=3,'sourcePaymentId and reversal reason required.')
   return send(transact(()=>{
    const reversedIds=partnerService.reverseCommissionForPayment(db,state,b.sourcePaymentId,reason,now)
    recordAudit(db,{actor:ctx.actor,actorRole:ctx.role,action:'finance.reverse_commission',targetType:'commission',targetId:String(b.sourcePaymentId),reason,requestId:ctx.requestId,after:{reversedIds},createdAt:now()})
    return {reversedIds}
   }))
  }
  if(path==='/v1/admin/support'&&req.method==='GET'){
   adminService.requireAdmin(ctx,'support:read')
   return send(adminService.listSupport(db,state))
  }
  if((m=path.match(/^\/v1\/admin\/support\/([^/]+)$/))&&req.method==='PATCH'){
   adminService.requireAdmin(ctx,'support:write')
   return send(transact(()=>adminService.updateSupportTicket(db,state,m[1],b,ctx,now)))
  }
  if((path==='/v1/admin/infra'||path==='/v1/admin/metrics')&&req.method==='GET'){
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
  if((m=path.match(/^\/v1\/admin\/team\/([^/]+)\/revoke-sessions$/))&&req.method==='POST'){
   adminService.requireAdmin(ctx,'team:write')
   return send(adminService.revokeStaffSessions(db,m[1],b,ctx,now))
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
  if((m=path.match(/^\/v1\/admin\/plans\/([^/]+)\/(?:draft|versions)$/))&&['PATCH','POST'].includes(req.method)){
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
 const types={'/jsqr.js':'text/javascript','/jsqr-license.txt':'text/plain','/printer.webp':'image/webp','/app.js':'text/javascript','/style.css':'text/css','/logo.svg':'image/svg+xml','/press.svg':'image/svg+xml'}
 const file=Object.hasOwn(types,path)?path:'/index.html'
 send(fs.readFileSync('public'+file),types[file]||'text/html; charset=utf-8')
 }catch(e){
  const codeMap={400:'VALIDATION_ERROR',401:'UNAUTHORIZED',402:'PAYMENT_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',413:'PAYLOAD_TOO_LARGE',429:'RATE_LIMITED'}
  res.statusCode=e.status||500
  if(res.statusCode===429)res.setHeader('Retry-After','60')
  if(!e.status)console.error(e.message)
  send({
   error:e.status?e.message:'Unable to process request.',
   code:e.code||codeMap[res.statusCode]||'INTERNAL_ERROR',
   correlationId,
   ...(res.statusCode===429?{retryAfterSeconds:60}:{})
  })
 }
})
server.on('close',()=>{clearInterval(syncTimer);clearInterval(tickTimer)})
server.listen(port,'127.0.0.1',()=>{
 console.log('Print file storage: '+objects.mode)
 const url='http://localhost:'+port
 console.log('PrintFlix '+url)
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
