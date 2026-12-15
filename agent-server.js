const crypto=require('node:crypto')
const {computeGroupManifest,composeGroupPdf,composeGroupPdfWithMeta,formatBundleRef}=require('./print-layout')
const hash=t=>crypto.createHash('sha256').update(String(t)).digest('hex')
const token=()=>crypto.randomBytes(32).toString('hex')
const assert=(v,msg='Agent access denied',status=403)=>{if(!v)throw Object.assign(Error(msg),{status})}
const online=w=>!!w&&Date.now()-w.seen<45000&&!w.paused
const devices=(state,id)=>Object.entries(state.workers||{}).filter(([k])=>k.split('|')[0]===id).map(([,w])=>w)
const worker=(state,id)=>{const all=devices(state,id);return all.find(online)||all[0]}
const issues=(state,id)=>Object.values(state.claims||{}).filter(c=>c.shop===id)
function status(state,s){
 const w=worker(state,s.id)
 return {devices:devices(state,s.id).map(d=>({device:d.device,kind:d.kind,seen:d.seen,count:d.count,pc:d.pc,version:d.version,online:online(d),local:d.local})),version:w?.version,device:w?.device,kind:w?.kind,lastSeen:w?.seen,paired:!!w,online:online(w),physical:!!w?.physical,paused:!!w?.paused,count:w?.count||0,
 jobs:issues(state,s.id).map(c=>({id:c.id,index:c.index,stage:c.stage,printer:c.printer,reason:c.reason}))}
}
function pair(state,id,secret,opts={}){
 state.workers??={}
 const shop=state.shops.find(s=>s.id===id)
 const existingEntry=opts.replaceDeviceId
  ? Object.entries(state.workers).find(([k,v])=>k.split('|')[0]===id&&v.device===opts.replaceDeviceId)
  : (opts.pcName?Object.entries(state.workers).find(([k,v])=>k.split('|')[0]===id&&v.pc&&v.pc===opts.pcName):null)
 if(existingEntry){
  const [eKey,ew]=existingEntry
  ew.key=hash(secret);ew.paused=true;ew.seen=0
  return {device:ew.device,replaced:true}
 }
 const device=token().slice(0,16)
 if(state.workers[id]?.demoOnly)delete state.workers[id]
 if(!(shop.agentCap===null||devices(state,id).length<(shop.agentCap||1))){
  throw Object.assign(Error('Device limit reached. Disconnect a PC first.'),{status:409,code:'DEVICE_LIMIT'})
 }
 if(shop.agentPaused){shop.paused=0;delete shop.agentPaused}
 state.workers[state.workers[id]?id+'|'+device:id]={key:hash(secret),device,pc:opts.pcName||null,seen:0,paused:true,count:0}
 return {device,replaced:false}
}
function extend(state,s,b,action,finish){
 assert(s)
 if(action==='resolveAgent'){
 const c=issues(state,s.id).find(c=>c.id===b.id&&c.index===b.index&&c.stage==='Review')
 assert(c&&['retry','done'].includes(b.choice))
 if(b.choice==='done')finish(c)
 else{
 const o=state.orders.find(o=>o.id===c.id),g=o.groups[c.index]
 delete s.printers[c.printer].job;delete g.printer;delete state.claims[c.key]
 o.status='Printing';o.next=true
 }
 return {}
 }
 assert(!issues(state,s.id).length&&!s.printers.some(p=>p.job),'Finish or review active jobs first.',409)
 if(action==='disconnectAgent'){
 assert(worker(state,s.id))
 for(const [k,v] of Object.entries(state.workers))if(k.split('|')[0]===s.id&&(!b.id||v.device===b.id))delete state.workers[k]
 delete state.pairCodes?.[s.id]
 if(!worker(state,s.id)){s.paused=Number.MAX_SAFE_INTEGER;s.agentPaused=true}
 return {}
 }
 const code=token().slice(0,12).toUpperCase()
 state.pairCodes??={}
 state.pairCodes[s.id]={digest:hash(code),expires:Date.now()+300000}
 return {code}
}
function expire(state){
 for(const c of Object.values(state.claims||{})){
 if(c.stage!=='Review'&&Date.now()>c.until){
 c.stage='Review';c.reason='Agent timeout. Check the printer before retrying.'
 }
 }
}
function auth(state,key){
 const entry=Object.entries(state.workers||{}).find(([,w])=>w.key===hash(key))
 if(!entry)throw Object.assign(Error('Agent token missing or revoked.'),{status:403,code:'TOKEN_REVOKED'})
 const shop=state.shops.find(s=>s.id===entry[0].split("|")[0])
 if(!shop)throw Object.assign(Error('Shop not found for agent.'),{status:403,code:'SHOP_NOT_FOUND'})
 if(shop.banned)throw Object.assign(Error('Shop account suspended.'),{status:403,code:'SHOP_SUSPENDED'})
 return [shop,entry[1]]
}
function access(state,key,ticket){
 const [s,w]=auth(state,key),c=state.claims?.[ticket]
 assert(c&&c.device===w.device&&c.shop===s.id&&c.stage!=='Review'&&c.until>Date.now())
 return c
}
function dispatch(state,key,b,action,finish,compatible){
 const now=Date.now()
 if(action==='pair'){
 const codeNorm=String(b.code||'').trim().toUpperCase()
 if(!codeNorm)throw Object.assign(Error('Pairing code required.'),{status:400,code:'PAIR_INVALID'})
 const matchEntry=Object.entries(state.pairCodes||{}).find(([,v])=>v.digest===hash(codeNorm))
 if(!matchEntry)throw Object.assign(Error('Invalid or already used pairing code.'),{status:403,code:'PAIR_USED'})
 const [id,pcMeta]=matchEntry
 if(pcMeta.expires<=now){delete state.pairCodes[id];throw Object.assign(Error('Pairing code expired (5 min limit). Generate a new code in Owner Dashboard.'),{status:403,code:'PAIR_EXPIRED'})}
 const pairedShop=state.shops.find(s=>s.id===id)
 if(issues(state,id).length||pairedShop.printers.some(p=>p.job)){
  throw Object.assign(Error('Finish active print jobs before pairing a new PC.'),{status:409,code:'ACTIVE_JOBS_BUSY'})
 }
 const secret=token();const pairRes=pair(state,id,secret,{replaceDeviceId:b.replaceDeviceId,pcName:b.pc||b.pcName});delete state.pairCodes[id];return {secret,shop:id,shopName:pairedShop.name,device:pairRes.device,replaced:pairRes.replaced}
 }
 const [s,w]=auth(state,key)
 if(action==='poll'){
 w.version=String(b.version||"legacy").slice(0,24);w.kind=b.kind==="Service"?"Service":"Tray";w.seen=now;w.paused=!!b.paused
 w.physical=b.physical===true&&process.env.INKORA_ALLOW_PRINT==='1'&&!w.demoOnly&&s.id===b.shop
 if(!!b.physical!==w.physical||w.physical&&!s.printers.some((p,i)=>p.active&&b.available?.includes(i)))w.paused=true
 const meta={shop:s.id,physical:w.physical,printers:s.printers.map(p=>p.name)}
 if(w.paused||s.until<=now||!!b.physical!==w.physical||b.busy)return meta
 state.claims??={}
 const jobs=state.orders.filter(o=>o.shop===s.id&&o.paid&&['Queued','Printing'].includes(o.status)&&(o.next||now-o.paid>=13000)).sort((a,b)=>Number(!!b.next)-Number(!!a.next)||a.paid-b.paid)
 for(const o of jobs){
 for(const [index,g] of o.groups.entries()){
 if(g.done||g.printer!=null)continue
 const manifest=Array.isArray(g.manifest?.sideColors)?g.manifest:computeGroupManifest(g)
 const printer=s.printers.findIndex((p,i)=>!p.job&&!(p.walkEnd>now)&&!(p.nextEligibleAt>now)&&compatible(p,g.colour,g)&&(!w.physical||b.available?.includes(i)))
 if(printer<0)continue
 const ticket=token()
 state.claims[ticket]={key:ticket,device:w.device,id:o.id,index,shop:s.id,printer,stage:'Preparing',until:now+120000,physical:w.physical}
 g.printer=printer;s.printers[printer].job=o.id;o.status='Printing'
 return {...meta,ticket,id:o.id,displayNumber:o.displayNumber||'',groupRef:g.groupRef||formatBundleRef(o.displayNumber,index,o.groups.length),printer,copies:manifest.driverCopies,duplex:!!g.duplex,landscape:g.orientation==='Landscape',colour:manifest.sideColors,layoutVersion:2,driverNup:1,smartMark:{enabled:!g.cleanPrint&&!!o.markConsent,groupRef:g.groupRef||''},counts:{sourcePages:manifest.sourcePages,placements:manifest.placements,printedSides:manifest.printedSides,plannedSheets:manifest.physicalSheetsPlanned}}
 }
 }
 return meta
 }
 const c=access(state,key,b.ticket)
 if(action==='start'){
 assert(c.stage==='Preparing'&&c.physical===!!b.physical)
 c.stage='Processing';c.until=now+120000
 }else if(action==='heartbeat'){w.seen=now;c.until=now+120000}
 else if(action==='fail'){c.stage='Review';c.reason=String(b.reason||'Check device').slice(0,160)}
 else if(action==='done'){
 assert(c.stage==='Processing')
 if(c.physical){c.stage='Review';c.reason='Spooler accepted the job. Confirm the physical output before releasing files.'}
 else {
  const shp=state.shops.find(x=>x.id===c.shop),prn=shp?.printers?.[c.printer]
  const delaySec=Number(prn?.postJobDelaySeconds??0)
  if(prn&&delaySec>0)prn.nextEligibleAt=now+delaySec*1000
  finish(c);w.count++
 }
 }else assert(false,'Unknown action',404)
 return {}
}
async function documentFor(state,key,ticket,read,db=null){
 const c=access(state,key,ticket)
 assert(c.stage==='Preparing')
 const o=state.orders.find(x=>x.id===c.id),g=o.groups[c.index]
 const sortRow=db?db.prepare('SELECT smartmark_enabled FROM shop_sorting_settings WHERE shop_id=?').get(o.shop):null
 const enabled=sortRow?!!sortRow.smartmark_enabled:true
 const groupRef=g.groupRef||formatBundleRef(o.displayNumber,c.index,o.groups.length)
 const res=await composeGroupPdfWithMeta(read,g,null,{enabled,consent:!!o.markConsent,groupRef})
 if(db){try{db.prepare('UPDATE order_bundles SET mark_status=?,mark_reason=? WHERE shop_id=? AND order_id=? AND group_index=?').run(res.markStatus,res.markReason||'',o.shop,o.id,c.index)}catch{}}
 return res.buffer
}
module.exports={devices,pair,online,worker,extend,dispatch,expire,status,access,auth,documentFor}
