// Run from the repository root with node audit/check.cjs. Exit 2 indicates open PRD requirements.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm')
const {PDFDocument}=require('pdf-lib')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inkora-audit-'))
Object.assign(process.env,{PORT:'4858',INKORA_DATA:dir,NODE_TEST_CONTEXT:'audit',INKORA_ADMIN:'audit-only',INKORA_ALLOW_PRINT:'0'})
let time=Date.now()
Date.now=()=>time
const {server,db}=require('../server')
const results=[]
function check(id,ok,finding){results.push({id,status:ok?'PASS':'GAP',finding})}
async function audit(){
 if(!server.listening)await new Promise(resolve=>server.once('listening',resolve))
 const base='http://127.0.0.1:'+server.address().port
 function client(){
 let cookie=''
 return async(action='state',b={},agentKey)=>{
 const a=agentKey!==undefined
 const r=await fetch(base+(a?'/agent/':'/api/')+action,{method:'POST',headers:{'X-InkOra-Shop':'campus','X-InkOra':a?'agent':'1',cookie,...(a?{Authorization:'Bearer '+agentKey}:{})},body:action==='upload'?b:JSON.stringify(b)})
 if(!a&&r.headers.has('set-cookie'))cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
 return {http:r.status,...await r.json()}
 }
 }
 const buyer=client(),owner=client(),other=client(),agent=client(),newOwner=client()
 async function login(c,login,fields={}){
 const {code}=await c('otp',{login})
 const r=await c('verify',{code,...fields})
 if(r.http!==200)throw Error('Test login setup failed')
 }
 const nodes={},get=k=>nodes[k]??={classList:{add(){},remove(){},toggle(){}},innerHTML:'',querySelector(){},insertAdjacentHTML(_,v){this.innerHTML+=v}}
 const ctx=vm.createContext({URL,File,document:{querySelector:get},location:{pathname:'/'},setInterval(){},setTimeout(){},clearTimeout(){},console,fetch:(p,o)=>fetch(base+p,o)})
 ctx.window=ctx
 const run=s=>vm.runInContext(s,ctx)
 run(await (await fetch(base+'/icons.js')).text())
 run(fs.readFileSync('public/app.js','utf8').split('run(async()=>{await sync();render()})')[0])
 await run('sync()')
 const render=url=>{ctx.location.pathname=url;run('render()');return get('main').innerHTML}
 let views=0
 for(const l of ['en','hi','gu']){
 run("lang='"+l+"'")
 for(const url of ['/','/plans','/partners','/help','/legal','/login','/login/owner','/login/register','/shop/campus','/orders','/merchant','/admin']){
 if(render(url).length>60&&!get('main').innerHTML.includes('undefined'))views++
 }}
 check('F01',views===36,views+'/36 route-language combinations emitted nonempty markup without undefined. VM only.')
 run("lang='en'")
 check('F02',render('/s/campus').includes('Campus Prints'),'Stable /s/campus alias resolves to Campus Prints')
 const plans=render('/plans')
 check('F03',['Cyan','Magenta','Yellow','Key','Lifetime'].every(x=>plans.includes(x)),'Plan cards include all four CMYK names and lifetime option')
 check('F04',!render('/shop/hub').includes('data-upload='),'Offline shop hides upload UI')
 render('/shop/campus')
 run("groups[0].files=[{name:'demo.pdf',size:456,pages:3,range:'',colors:''}];drawGroups();updateGroup('amount',0,'1');updateGroup('rotatePage',0,'1');updateGroup('modeChoice',0,'1');step='summary';drawGroups()")
 check('F05',get('#quote').innerHTML.includes('₹48')&&get('#groups').innerHTML.includes('Landscape'),'Three colour pages x two copies at ₹8, landscape summary')
 check('F06',run("['hi','gu'].every(l=>{lang=l;return ['Map printers','Print summary','Get pairing code','Fit, resize & crop'].every(k=>tr(k)!==k)})"),'Sampled agent and layout labels translated into Hindi and Gujarati')
 const pdf=await PDFDocument.create();pdf.addPage().drawText('Synthetic QA')
 const bytes=await pdf.save()
 const file=await buyer('upload',bytes)
 if(!file.id)throw Error('Fixture upload failed')
 const order={shop:'campus',request:'audit-1',groups:[{copies:1,mode:'B&W',files:[{id:file.id}]}]}
 const guest=await buyer('reserve',{...order,name:'Demo Guest',mobile:'9888800001'})
 check('B01',guest.http===200,'Guest reservation without OTP returned '+guest.http)
 await login(buyer,'9888800001');await login(owner,'campus@demo.local')
 const o=await buyer('reserve',order)
 if(!o.id)throw Error('Fixture reservation failed')
 check('B02',(await buyer('pay',{id:o.id})).http===200,'Local demo payment fixture entered the queue')
 const q=(await owner()).queue[0]
 check('B03',q&&!q.phone&&!q.code&&!q.sid,'Owner queue omits full phone, pickup code and session ID')
 check('B04',(await other('admin',{secret:'invalid-test-key'})).http===403,'Invalid admin key denied')
 await login(newOwner,'audit@example.test',{name:'QA Shop',pin:'380001',address:'Test city'})
 check('B05',(await newOwner()).shop.until===0,'Registration alone leaves shop Unactivated until plan-selected trial + mandate')
 const code=await owner('pairAgent')
 const key=(await agent('pair',code,'')).secret
 if(!key)throw Error('Fixture pairing failed')
 check('A01',(await agent('pair',code,'')).http===403,'Pair code cannot be reused')
 await agent('poll',{},key)
 await owner('next',{id:o.id})
 const jobs=await Promise.all([agent('poll',{},key),agent('poll',{},key)])
 const job=jobs.find(j=>j.ticket)
 check('A02',jobs.filter(j=>j.ticket).length===1,'Concurrent polls on one credential claim exactly one group')
 if(!job)throw Error('Claim fixture failed')
 check('A03',(await agent('done',job,key)).http===403,'Completion before processing is rejected')
 const draft=await buyer('upload',bytes)
 if(!draft.id)throw Error('Second upload fixture failed')
 const device=await agent('pair',await newOwner('pairAgent'),'')
 if(!device.secret)throw Error('Second pairing fixture failed')
 check('A07',(await agent('heartbeat',{ticket:job.ticket},device.secret)).http===403,'Other shop cannot renew an existing claim')
 time+=130000
 const offline=await owner()
 check('A04',!offline.agent.online&&offline.agent.jobs[0]?.stage==='Review','Lost lease goes to review and device becomes stale')
 check('A05',!(await agent('poll',{},key)).ticket,'Reconnection never automatically reprints an uncertain group')
 time+=46000
 const stale=await buyer('upload',bytes)
 check('B06',stale.http>=400,'Campus upload rejected when agent stale. HTTP '+stale.http)
 time+=1800001;await buyer()
 const assets=JSON.parse(db.prepare('SELECT body FROM state').get().body).assets
 check('B07',!!draft.id&&!assets[draft.id],'Unpaid draft removed after 30 minutes')
 check('B08',!!assets[file.id],'Document retained for unresolved paid group')
 const expired=await newOwner('pairAgent')
 time+=300001
 check('A06',!!expired.code&&(await agent('pair',expired,'')).http===403,'Pair code expires after five minutes')
 await newOwner('disconnectAgent')
 check('A08',(await agent('poll',{},device.secret)).http===403,'Revocation prevents further polling')
}
audit().then(()=>{
 console.log(JSON.stringify(results))
 if(results.some(x=>x.status==='GAP'))process.exitCode=2
}).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();db.close();fs.rmSync(dir,{recursive:true,force:true})})


