const crypto=require('node:crypto')
const {withTx,recordAudit}=require('./migrations')
const plan=require('./plan-service')
const fail=(ok,message,status=400)=>{if(!ok)throw Object.assign(Error(message),{status})}
const day=86400000
const enabled=process.env.INKORA_V2==='1'
const policy='v2.0-2026-12-15'
const text=(v,min=2,max=100)=>{fail(typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max,'Check required details');return v.trim()}
const mobile=v=>{const n=String(v??'').replace(/[ ()-]/g,'').replace(/^\+91/,'');fail(/^[6-9]\d{9}$/.test(n),'Enter an Indian mobile number');return n}
function password(raw,salt=crypto.randomBytes(16).toString('hex')){
 text(raw,10,128)
 return salt+':'+crypto.scryptSync(raw,salt,64).toString('hex')
}
function matches(raw,stored){
 if(!stored||typeof raw!=='string'||raw.length<10||raw.length>128)return false
 const a=Buffer.from(password(raw,stored.split(':')[0])),b=Buffer.from(stored)
 return a.length===b.length&&crypto.timingSafeEqual(a,b)
}
function init(db,state){
 db.exec(`
 CREATE TABLE IF NOT EXISTS enrollment(role TEXT,subject TEXT,email TEXT,mobile TEXT,pass TEXT,full_name TEXT,city TEXT,region TEXT,agreement TEXT,accepted_at INTEGER,ref TEXT,PRIMARY KEY(role,subject),UNIQUE(role,email),UNIQUE(role,mobile));
 CREATE TABLE IF NOT EXISTS verification(role TEXT,subject TEXT,status TEXT DEFAULT 'Pending',reference TEXT UNIQUE,provider_at INTEGER,reviewer TEXT,reason TEXT,updated INTEGER,consent_at INTEGER,PRIMARY KEY(role,subject));
 CREATE TABLE IF NOT EXISTS activation(shop TEXT PRIMARY KEY,version TEXT,cycle TEXT,start INTEGER,expiry INTEGER);
 CREATE TABLE IF NOT EXISTS commercial_terms(version TEXT PRIMARY KEY,monthly INTEGER,yearly INTEGER,messages INTEGER);
 CREATE TABLE IF NOT EXISTS referral_rank(shop TEXT PRIMARY KEY,partner TEXT,ordinal INTEGER,rate INTEGER,payment TEXT UNIQUE,UNIQUE(partner,ordinal));
 CREATE TABLE IF NOT EXISTS partner_tasks(id TEXT PRIMARY KEY,partner TEXT,shop TEXT,issue TEXT,status TEXT,note TEXT,updated INTEGER);
 CREATE TABLE IF NOT EXISTS delivery_events(id TEXT PRIMARY KEY,kind TEXT,subject TEXT,created INTEGER);
 `)
 if(!enabled){fail(!db.prepare("SELECT 1 FROM delivery_events WHERE id='catalog-v2'").get(),'Start this database in v2 mode');return}
 withTx(db,()=>{
 if(!db.prepare("SELECT 1 FROM delivery_events WHERE id='catalog-v2'").get()){
 const actor={actor:'catalog-migration',role:'system',requestId:'v2'}
 for(const [id,m,y,bonus,messages] of [['cyan',99,990,0,0],['magenta',499,4990,200,0],['yellow',1199,11990,400,1500],['key',1999,19990,900,6000]]){
 const base=plan.getLatestPublishedVersion(db,id)
 fail(!db.prepare("SELECT 1 FROM plan_versions WHERE plan_id=? AND status='draft'").get(id),'Resolve existing plan draft first')
 fail(!base||base.versionNumber===1,'Review existing custom plan version before migrating')
 const prices=[{cycle:'monthly',amountPaise:m*100,visible:true},{cycle:'yearly',amountPaise:y*100,visible:true}]
 const payload={prices,reason:'December 15 CMYK catalog',commercial:{monthly:bonus*100,yearly:bonus*1000,messages}}
 if(base)plan.saveDraft(db,id,payload,actor)
 else plan.createPlan(db,{...payload,slug:id,name:{en:'Key',hi:'की',gu:'કી'},description:{en:'Unlimited devices at one location'},entitlements:plan.getLatestPublishedVersion(db,'yellow').entitlements},actor)
 plan.publishPlan(db,state,id,{reason:payload.reason},actor)
 }
 db.prepare("INSERT INTO delivery_events VALUES('catalog-v2','migration','pricing',?)").run(Date.now())
 }
 for(const s of state.shops){
 const bound=db.prepare('SELECT partner_id FROM shop_referrals WHERE shop_id=?').get(s.id)
 if(bound&&!s.referrer)s.referrer=bound.partner_id
 if(!bound&&s.referrer&&db.prepare('SELECT 1 FROM partners WHERE id=?').get(s.referrer))db.prepare("INSERT INTO shop_referrals(shop_id,partner_id,locked,locked_at,source,created_at) VALUES(?,?,1,?,'legacy_evidence',?)").run(s.id,s.referrer,Date.now(),Date.now())
 }
 plan.syncLegacyCatalog(db,state)
 })
}
function terms(db,id){
 return db.prepare('SELECT monthly,yearly,messages FROM commercial_terms WHERE version=?').get(id)
}
function saveTerms(db,id,v){
 if(!v)return
 fail([v.monthly,v.yearly,v.messages].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000),'Invalid rewards or allowance')
 db.prepare('INSERT OR REPLACE INTO commercial_terms VALUES(?,?,?,?)').run(id,v.monthly,v.yearly,v.messages)
}
function profile(db,role,id){return db.prepare('SELECT * FROM enrollment WHERE role=? AND subject=?').get(role,id)}
function status(db,role,id){return db.prepare('SELECT role,subject,status,reason,updated,provider_at FROM verification WHERE role=? AND subject=?').get(role,id)}
function verified(db,role,id){
 const k=status(db,role,id)
 return k?.status==='Verified'&&!!k.provider_at
}
function gate(db,role,id){if(enabled)fail(verified(db,role,id),'Verified KYC required',403)}
function referral(db,code,email,phone){
 if(!code)return null
 const p=db.prepare("SELECT * FROM partners WHERE code=? AND status='Approved'").get(text(code,2,40).toUpperCase())
 fail(p&&p.email.toLowerCase()!==email&&(!p.phone||p.phone!==phone),'Invalid or self referral')
 return p
}
function register(db,role,id,b,t){
 const email=text(b.email||b.login).toLowerCase(),phone=mobile(b.phone)
 fail(/^[^ @]+@[^ @]+[.][^ @]+$/.test(email)&&b.termsAccepted===true&&b.policyVersion===policy,'Accept the current agreement')
 const ref=referral(db,b.partnerCode,email,phone)
 fail(!db.prepare('SELECT 1 FROM enrollment WHERE role=? AND (email=? OR mobile=?)').get(role,email,phone),'Account already registered',409)
 db.prepare('INSERT INTO enrollment VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(role,id,email,phone,password(b.password||b.passcode),text(b.ownerName||b.name),text(b.city),role==='owner'?text(b.region):null,policy,t,ref?.id||null)
 db.prepare('INSERT INTO verification(role,subject,updated) VALUES(?,?,?)').run(role,id,t)
 return ref
}
function tasks(db,partner){
 return db.prepare('SELECT * FROM partner_tasks WHERE partner=? ORDER BY updated DESC').all(partner)
}
function audit(db,actor,action,id,reason,t){
 recordAudit(db,{actor:actor.actor,actorRole:actor.role,action,targetType:'onboarding',targetId:id,reason,createdAt:t})
}
function operate(db,state,path,b,owner,partner,admin,t){
 const role=b.role==='partner'?'partner':'owner',subject=role==='owner'?owner?.id:partner?.id
 const reviewer=admin?.role==='super_admin'||admin?.role==='Super Admin'||admin?.permissions?.includes('kyc:review')
 if(path==='kycSubmit'){
 fail(subject&&b.consent===true,'Consent and authenticated account required',403)
 const k=status(db,role,subject)
 fail(k&&['Pending','Rejected'].includes(k.status),'Application already submitted',409)
 const ref=crypto.randomUUID()
 db.prepare("UPDATE verification SET reference=?,status='Under Review',reason=NULL,provider_at=NULL,updated=?,consent_at=? WHERE role=? AND subject=?").run(ref,t,t,role,subject)
 audit(db,{actor:subject,role},'kyc.submit',subject,'Hosted identity and payout verification requested',t)
 return {reference:ref}
 }
 if(path==='kycDecision'){
 fail(reviewer,'KYC reviewer required',403)
 const k=status(db,role,b.id)
 fail(k?.status==='Under Review','Application no longer pending',409)
 const reason=text(b.reason,4,180)
 fail(['Verified','Rejected'].includes(b.status),'Choose a decision')
 if(b.status==='Verified')fail(k.provider_at,'Independent provider verification required',409)
 db.prepare('UPDATE verification SET status=?,reason=?,reviewer=?,updated=? WHERE role=? AND subject=?').run(b.status,b.status==='Rejected'?reason:null,admin.actor,t,role,b.id)
 if(role==='partner')db.prepare('UPDATE partners SET kyc_status=? WHERE id=?').run(b.status,b.id)
 audit(db,admin,'kyc.'+b.status,b.id,reason,t)
 return {}
 }
 if(path==='activateTrial'){
 fail(owner&&!owner.banned,'Shop owner required',403);gate(db,'owner',owner.id)
 fail(!owner.until&&!db.prepare('SELECT 1 FROM activation WHERE shop=?').get(owner.id),'Trial already used',409)
 const p=plan.getLatestPublishedVersion(db,b.plan)
 fail(p&&p.id===b.version&&['monthly','yearly'].includes(b.cycle)&&p.prices.some(x=>x.visible&&x.cycle===b.cycle),'Refresh the plan selection',409)
 owner.until=t+30*day;owner.trialVersion=p.id;owner.trialPlan=b.plan;owner.plan='Trial';owner.needsDevice=true
 owner.agentCap=p.entitlements.unlimitedAgents?null:p.entitlements.maxAgents
 owner.slots=p.entitlements.unlimitedPrinters?null:p.entitlements.maxPrinters
 db.prepare('INSERT INTO activation VALUES(?,?,?,?,?)').run(owner.id,p.id,b.cycle,t,owner.until)
 audit(db,{actor:owner.id,role},'trial.start',owner.id,p.id,t)
 return {}
 }
 if(path==='assignTask'){
 fail(admin?.permissions.includes('partners:write'),'Partner manager required',403)
 fail(state.shops.some(s=>s.id===b.shop)&&db.prepare("SELECT 1 FROM partners WHERE id=? AND status='Approved'").get(b.partner),'Invalid shop or partner')
 const id=crypto.randomUUID()
 db.prepare("INSERT INTO partner_tasks VALUES(?,?,?,?,'Assigned','',?)").run(id,b.partner,b.shop,text(b.issue,4,300),t)
 audit(db,admin,'task.assign',id,b.partner,t);return {id}
 }
 if(path==='taskUpdate'){
 fail(partner?.status==='Approved','Partner required',403)
 const task=db.prepare('SELECT * FROM partner_tasks WHERE partner=? AND id=?').get(partner.id,b.id)
 fail(task,'Not assigned',403)
 fail(({Assigned:['Acknowledged'],Acknowledged:['In progress','Escalated'],'In progress':['Resolved','Escalated']})[task.status]?.includes(b.status),'Invalid transition',409)
 db.prepare('UPDATE partner_tasks SET status=?,note=?,updated=? WHERE id=?').run(b.status,text(b.note,2,300),t,b.id)
 audit(db,{actor:partner.id,role:'partner'},'task.update',b.id,b.status,t)
 return {}
 }
 if(path==='reviewQueue'){
 fail(reviewer,'KYC reviewer required',403)
 return db.prepare('SELECT role,subject,status,updated,provider_at FROM verification ORDER BY updated DESC').all()
 }
 fail(false,'Unknown action',404)
}
module.exports={enabled,init,terms,saveTerms,profile,register,verified,gate,status,referral,mobile,matches,tasks,operate}


function signed(raw,signature,key){
 fail(key&&key.length>=32,'Provider disconnected',503)
 const h=crypto.createHmac('sha256',key).update(raw).digest()
 fail(/^[0-9a-f]{64}$/.test(signature||'')&&crypto.timingSafeEqual(h,Buffer.from(signature,'hex')),'Signature required',403)
 return JSON.parse(raw.toString())
}
function attest(db,raw,sig,t){
 const e=signed(raw,sig,process.env.INKORA_KYC_SECRET)
 fail(e.verified===true&&['pan','identity','selfie','bank','upi','email','mobile'].every(k=>e.checks?.[k]===true),'Incomplete verification',409)
 const row=db.prepare("SELECT * FROM verification WHERE reference=? AND status='Under Review'").get(e.reference)
 fail(row&&row.consent_at,'Unknown application',404)
 db.prepare('UPDATE verification SET provider_at=? WHERE reference=? AND provider_at IS NULL').run(t,e.reference)
 return {received:true}
}
module.exports.signed=signed
module.exports.attest=attest
