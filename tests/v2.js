const test=require('node:test'), assert=require('node:assert/strict'), crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const secret=crypto.randomBytes(32).toString('hex')
Object.assign(process.env,{PORT:'4923',INKORA_V2:'1',INKORA_DATA:fs.mkdtempSync(path.join(os.tmpdir(),'ink-v2-')),INKORA_ADMIN:secret,INKORA_KYC_SECRET:secret,INKORA_CAPTURE_SECRET:secret})
let time=Date.now();Date.now=()=>time
const {server,db}=require('../server')
test.after(()=>{server.close();db.close()})
function client(){
 let cookie=''
 return async(p='state',b={},expected=200,headers={})=>{
 const r=await fetch('http://127.0.0.1:4923/'+(p.includes('/')?p:'api/'+p),{method:'POST',headers:{cookie,'X-InkOra':'1',...headers},body:Buffer.isBuffer(b)?b:JSON.stringify(b)})
 if(r.headers.has('set-cookie'))cookie=r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')
 const v=await r.json();assert.equal(r.status,expected,p+' '+JSON.stringify(v).slice(0,150));return v
 }
}
const admin=client(),buyer=client(),owner=client(),partner=client(),passcode=crypto.randomUUID(),policyVersion='v2.0-2026-12-15'
function webhook(name,obj,code=200){return client()('v1/webhooks/'+name,obj,code,{'x-inkora-signature':crypto.createHmac('sha256',secret).update(JSON.stringify(obj)).digest('hex')})}
test('Registration to trial, shop isolation, support, manual review, verified capture and independent uploads',async()=>{
 await admin('admin',{secret})
 const email='ref@example.test',phone='9876501234'
 const p=await partner('partner',{email,phone,city:'Ahmedabad',name:'Test Partner',passcode,termsAccepted:true,policyVersion,...await partner('otp',{login:email,phone})})
 const approved=await admin('partnerDecision',{id:p.id,status:'Approved'})
 await partner('partnerLogin',{email,passcode})
 const login='shop@example.test',number='9876501235'
 await owner('otp',{login,phone:number,partnerCode:'BAD'},400)
 const reg={login,phone:number,partnerCode:approved.code,ownerName:'Test Shopkeeper',name:'Test Press',address:'Test Street',city:'Ahmedabad',pin:'380001',region:'Gujarat',termsAccepted:true,policyVersion,password:passcode}
 const challenge=await owner('otp',reg)
 await owner('verify',{...reg,...challenge,termsAccepted:false},400)
 await owner('verify',{...reg,...challenge})
 const s=await owner(),shop=s.shop.id
 assert.equal(s.shop.until,0)
 const ref=(await partner()).partner.shops.find(x=>x.id===shop)
 assert.equal(ref.status,'KYC Pending')
 const choice={role:'owner',plan:'magenta',version:s.publishedCatalog.plans.find(x=>x.id==='magenta').versionId,cycle:'monthly'}
 await owner('activateTrial',choice,403)
 await owner('connect',{},403)
 await buyer('reviewQueue',{},403)
 const {reference}=await owner('kycSubmit',{role:'owner',consent:true})
 const decision={role:'owner',id:shop,reason:'Verified all checks',status:'Verified'}
 await admin('kycDecision',decision,409)
 await webhook('kyc',{reference,verified:true,checks:{pan:true,identity:true,selfie:true,bank:true,upi:true,email:true,mobile:true}})
 await admin('kycDecision',decision)
 await owner('activateTrial',choice)
 await owner('activateTrial',choice,409)
 assert.equal((await owner()).shop.until,time+30*86400000)
 const task=await admin('assignTask',{partner:p.id,shop,issue:'Paper feed'})
 await buyer('taskUpdate',{id:task.id,status:'Acknowledged',note:'On it'},403)
 for(const status of ['Acknowledged','In progress','Resolved'])await partner('taskUpdate',{id:task.id,status,note:'Service visit'})
 await owner('printers',{list:[{name:'Test',mode:'Both',active:true,role:'Both'}]})
 await owner('connect')
 await buyer('guest',{name:'Test guest',mobile:'9999900000'})
 const pdf=await require('pdf-lib').PDFDocument.create();pdf.addPage()
 const file=Buffer.from(await pdf.save()),hdr={'X-InkOra-Shop':shop}
 const info={size:file.length,sha:crypto.createHash('sha256').update(file).digest('hex'),pages:1,shop}
 await buyer('upload',file,403,hdr)
 const groups=[]
 for(let i=0;i<3;i++)groups.push({copies:1,mode:'B&W',files:[await buyer('declare',info)]})
 const order=await buyer('reserve',{groups,shop})
 const upload=(i,status)=>buyer('upload',file,status,{...hdr,'X-InkOra-Grant':groups[i].files[0].id})
 await upload(0,403)
 const payment={orderId:order.id,shopId:shop,amountPaise:order.amount,currency:'INR',captured:true,paymentId:'test-payment'}
 await webhook('print-capture',{...payment,amountPaise:1},409)
 await webhook('print-capture',payment)
 assert.equal((await webhook('print-capture',payment)).duplicate,true)
 await upload(1,200);await upload(0,200);await upload(0,403)
 assert.deepEqual((await buyer()).orders[0].groups.map(g=>g.waiting),[false,false,true])
 time+=3600001;await buyer()
 await upload(2,403)
 await owner('mode',{auto:false})
 const f=await buyer('upload',file,200,hdr)
 const manual=await buyer('reserve',{shop,groups:[{copies:1,mode:'B&W',files:[f]}]})
 assert.equal(manual.status,'PendingReview')
 await webhook('print-capture',{...payment,orderId:manual.id,amountPaise:manual.amount,paymentId:'manual-capture'},409)
 await owner('manualReview',{id:manual.id,decision:'approve'})
 await webhook('print-capture',{...payment,orderId:manual.id,amountPaise:manual.amount,paymentId:'manual-capture'})
 const state=JSON.parse(db.prepare('SELECT body FROM state').get().body)
 const metrics=require('../telemetry').counters(db,state,shop,time)
 assert.equal(metrics.lifetime.orders,2)
 assert.equal(metrics.lifetime.confirmed,null)
 assert.equal(metrics.lifetime.pages,4)
 const cash=require('../settlement')
 process.env.INKORA_PROVIDER_FEE_PAISE='1'
 process.env.INKORA_PROVIDER_TAX_BPS='0'
 cash.entry(db,shop,'settlement_verified','credit',100,'settlement-test',time)
 assert.equal(cash.balance(db,shop,time),0)
 time+=86400000
 const q=await owner('withdrawQuote',{role:'owner',amountPaise:50})
 assert.equal(q.net,49)
 const body={quoteId:q.id,amountPaise:50}
 const first=await owner('v1/shops/'+shop+'/withdrawals/request',body)
 assert.equal((await owner('v1/shops/'+shop+'/withdrawals/request',body)).id,first.id)
 assert.equal(cash.balance(db,shop,time),50)
 const outcome={shopId:shop,requestId:first.id,status:'Failed',amountPaise:50,currency:'INR'}
 cash.reconcile(db,outcome,time)
 assert.equal(cash.reconcile(db,outcome,time).duplicate,true)
 assert.equal(cash.balance(db,shop,time),100)
})
test('Fixed conversion credit is idempotent and shop 11 does not change shop 10',()=>{
 const state={partners:[{id:'qaPartner',name:'Test',city:'Test',email:'qa@example.test',status:'Approved'}],shops:[]}
 const service=require('../partner-service')
 const version=require('../plan-service').getLatestPublishedVersion(db,'key').id
 for(let i=1;i<=11;i++){
  const shop={id:'qa'+i,referrer:'qaPartner',billing:[]}
  state.shops.push(shop)
  db.prepare("INSERT INTO activation VALUES(?,?,'yearly',?,?)").run(shop.id,version,time-31*86400000,time-10)
  const args={sourcePaymentId:'cap'+i,version,planId:'key',cycle:'yearly',amountPaise:1999000,isFirstPaid:true,verifiedCapture:true}
  const credit=service.recordSubscriptionCommission(db,state,shop,args)
  assert.equal(credit[0].amountPaise,900000)
  assert.deepEqual(service.recordSubscriptionCommission(db,state,shop,args),[])
 }
 assert.deepEqual(db.prepare("SELECT rate FROM referral_rank WHERE partner='qaPartner' AND ordinal>=10 ORDER BY ordinal").all().map(x=>x.rate),[1000,1500])
})
test('Published catalog and all six rewards',async()=>{
 const plans=(await admin()).publishedCatalog.plans
 for(const [id,m,y,r,a] of [['magenta',499,4990,200,0],['yellow',1199,11990,400,1500],['key',1999,19990,900,6000]]){
 const p=plans.find(p=>p.id===id)
 assert.equal(p.prices.find(x=>x.cycle==='monthly').amountPaise,m*100)
 assert.equal(p.prices.find(x=>x.cycle==='yearly').amountPaise,y*100)
 assert.deepEqual(p.commercial,{monthly:r*100,yearly:r*1000,messages:a})
 }
})
