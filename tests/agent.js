const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const {PDFDocument}=require('pdf-lib')
process.env.PORT='4849'
process.env.INKORA_DATA=fs.mkdtempSync(path.join(os.tmpdir(),'ink-agent-test-'))
const {server,db}=require('../server')
const host='http://127.0.0.1:4849/'
let clock=Date.now()
Date.now=()=>clock
test.after(()=>{server.close();db.close()})
function client(){
 let cookie=''
 return async(action,b={},code=200)=>{
 const r=await fetch(host+'api/'+action,{method:'POST',headers:{cookie,'X-InkOra':'1','X-InkOra-Shop':'campus'},body:action==='upload'?b:JSON.stringify(b)})
 if(r.headers.has('set-cookie')) cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 const data=await r.json();assert.equal(r.status,code,action+' '+data.error);return data
 }
}
async function login(c,login){const {code}=await c('otp',{login});await c('verify',{code})}
async function agent(op,b={},secret='',status=200){
 const r=await fetch(host+'agent/'+op,{method:'POST',headers:{'X-InkOra':'agent',Authorization:'Bearer '+secret},body:JSON.stringify(b)})
 assert.equal(r.status,status,op);return r.json()
}
const owner=client(),buyer=client()
async function order(){
 const p=await PDFDocument.create();p.addPage().drawText('PrintFlix test');p.addPage().drawText('Page 2')
 const file=await buyer('upload',await p.save())
 const o=await buyer('reserve',{shop:'campus',request:file.id,groups:[{copies:2,mode:'Custom',files:[{id:file.id,colors:'2'}],layout:{left:5,rotation:90}}]})
 await buyer('pay',{id:o.id});await owner('next',{id:o.id})
 return o.id
}
test('Two PCs share a queue but cannot use each other’s tickets',async()=>{
 await login(owner,'campus@demo.local');await login(buyer,'9999912345')
 await owner('renew',{plan:'Magenta',extra:0})
 const a=await agent('pair',await owner('pairAgent'))
 const b=await agent('pair',await owner('pairAgent'))
 await agent('pair',await owner('pairAgent'),'',409)
 const pc=await agent('poll',{},a.secret)
 await agent('poll',{},b.secret)
 const id=await order(), job=await agent('poll',{},a.secret)
 assert.equal(job.id,id)
 await agent('start',job,b.secret,403)
 assert.equal((await agent('poll',{},b.secret)).ticket,undefined)
 await agent('start',job,a.secret);await agent('done',job,a.secret)
 const list=(await owner('state')).agent.devices
 assert.equal(list.length,2)
 await owner('disconnectAgent',{id:list[1].device})
 await agent('poll',{},b.secret,403)
 await agent('poll',{},a.secret)
 await owner('disconnectAgent')
})
test('Single-use pairing and native two-page demo job through Windows agent',{skip:process.platform!=='win32'},async()=>{
 await login(owner,'campus@demo.local');await login(buyer,'9999912345')
 await buyer('pairAgent',{},403)
 const code=await owner('pairAgent')
 const {secret}=await agent('pair',code)
 await agent('pair',code,'',403);await agent('poll',{},'invalid',403)
 await agent('poll',{},secret)
 const id=await order()
 await new Promise((resolve,reject)=>require('node:child_process').execFile(path.resolve('agent/InkOraAgent.exe'),['--test-job'],{timeout:30000,windowsHide:true,env:{...process.env,INKORA_TEST_DIR:process.env.INKORA_DATA,INKORA_TEST_TOKEN:secret}},(e,out,err)=>e?reject(Error(e.message+' '+err)):resolve()))
 assert.deepEqual(fs.readdirSync(path.join(process.env.INKORA_DATA,'render')),[])
 const result=await owner('state')
 assert.equal(result.queue.find(o=>o.id===id).status,'Ready')
 assert.equal(result.agent.count,1)
 assert.equal(db.prepare('SELECT count(*) n FROM files').get().n,0)
 assert.equal((await agent('poll',{},secret)).ticket,undefined)
})
test('A lost agent blocks duplicate claims and requires explicit review',async()=>{
 await login(owner,'campus@demo.local');await login(buyer,'9999912345')
 if((await owner('state')).agent.paired)await owner('disconnectAgent')
 const {secret}=await agent('pair',await owner('pairAgent'))
 await agent('poll',{},secret)
 const id=await order()
 const job=await agent('poll',{},secret)
 assert.equal(job.id,id);assert.deepEqual(job.colour,[false,true]);assert.equal(job.copies,2)
 assert.equal((await agent('poll',{},secret)).ticket,undefined)
 await agent('done',job,secret,403)
 await agent('start',job,secret)
 clock+=130000
 const result=await owner('state')
 assert.equal(result.agent.online,false)
 assert.equal(result.agent.jobs[0].stage,'Review')
 assert.equal(result.shops[0].online,false)
 await agent('done',job,secret,403)
 await owner('resolveAgent',{id,index:0,choice:'retry'})
 const second=await agent('poll',{},secret)
 assert.notEqual(second.ticket,job.ticket)
 await agent('start',second,secret);await agent('done',second,secret)
 await agent('done',second,secret,403)
 assert.equal((await owner('state')).queue.find(o=>o.id===id).status,'Ready')
})

test('Ready orders count copies once and only completed unlinked events add pages',()=>{
 const ownerService=require('../owner-service')
 const shop={id:'printer-test'}
 const state={orders:[{shop:shop.id,status:'Ready',created:clock,paid:clock,groups:[
  {pages:6,copies:2,duplex:true,manifest:{placements:6,physicalSheetsPlanned:4}},
  {pages:6,copies:2,layout:{nup:2},duplex:true}
 ]}]}
 const payload={events:[
  {eventId:'local-1',source:'offline',category:'job_completed',pages:5,physicalSheets:4},
  {eventId:'local-2',category:'job_failed',pages:12},
  {eventId:'local-3',category:'spool_started',pages:7},
  {eventId:'local-4',orderId:'order',category:'job_completed',pages:12}
 ]}
 for(let i=0;i<2;i++)ownerService.recordAgentTelemetryBatch(db,state,shop,payload)
 const {today,lifetime}=ownerService.getAgentCountersSnapshot(db,shop,state)
 for(const counts of [today,lifetime]){
  assert.equal(counts.totalPagesPrinted,17)
  assert.equal(counts.physicalSheets,10)
  assert.equal(counts.offlineObservedJobs,1)
  assert.equal(counts.onlineJobsCompleted,1)
 }
 state.orders[0].paid=clock-86400000
 state.orders[0].printsReadyAt=clock
 state.orders[0].status='Expired'
 assert.equal(ownerService.getAgentCountersSnapshot(db,shop,state).today.totalPagesPrinted,17)
})
