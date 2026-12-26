import {ShopLive} from '../ops/pilot-edge.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import vm from 'node:vm'
const map=new Map(),storage={get:k=>map.get(k),put:(k,v)=>typeof k==='string'?map.set(k,v):Object.entries(k).forEach(([a,b])=>map.set(a,b)),delete:k=>map.delete(k),transaction:f=>f(storage)}
const room=new ShopLive({storage}),prefix='123456789abc'
const call=async(path,b={},raw)=> (await room.devices({json:()=>({b,prefix,...(raw?{credential:createHash('sha256').update(raw).digest('hex')}:{tenant:'test'})})},path)).json()
const {code}=await call('/api/pairAgent')
const pair=()=>call('/v1/agents/pair',{},code.toLowerCase())
const {secret,device}=await pair()
assert.ok(secret)
assert.ok((await pair()).error)
await call('/v1/agents/heartbeat',{version:'0.4.6'},secret)
await call('/v1/agents/shop-summary',{local:[{name:'Test',impressions:17}]},secret)
assert.equal((await call('/api/deviceStatus')).devices[0].local[0].impressions,17)
assert.equal((await call('/v1/agents/jobs/claim',{},secret)).physical,false)
await call('/api/disconnectAgent',{id:device})
assert.ok((await call('/v1/agents/heartbeat',{},secret)).error)
const nodes={},get=k=>nodes[k]??={classList:{add(){},remove(){}},innerHTML:'',querySelector:get,querySelectorAll(){return []},insertAdjacentHTML(_,v){this.innerHTML+=v}}
const context=vm.createContext({crypto,btoa,atob,URL,File,document:{querySelector:get},location:{pathname:'/'},setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},console,fetch:async()=>({ok:true,json:async()=>({devices:[]})})})
context.window=context
const run=s=>vm.runInContext(s,context)
run('window.icons={}')
run(fs.readFileSync('public/app.js','utf8').replace('run(async()=>{await sync();render()})',''))
const hostedRates=(await import('../ops/plan-catalog.cjs')).default
context.planRates=hostedRates.catalog
run('data={catalog:planRates,cloud:true,stock:[],counter:{},stockHistory:[],orders:[],queue:[],tickets:[],reviews:[],integrations:{},shops:[{id:"test",slug:"test",name:"Test",address:"Address",pin:"123456",bw:100,color:500,published:true}]};shops=data.shops')
context.plansData=JSON.parse(JSON.stringify(hostedRates.publishedCatalog.plans))
run('data.publishedCatalog={plans:plansData}')
const {default:quotePlan}=await import('../ops/plan-quote.cjs')
const quote=(plan,cycle,extra)=>quotePlan({plans:context.plansData},run('data.catalog'),{plan,cycle,...extra})
assert.equal(quote('cyan','monthly',{base:1,checkoutEnabled:true}).total,9900)
assert.equal(quote('cyan','yearly',{printers:2}).total,99000+12*run('data.catalog.extraPrinter'))
assert.equal(quote('daypass','day_pass').durationHours,24)
assert.equal(quote('daypass','monthly'),null)
assert.equal(quote('key','lifetime').limits.waOrders,0)
assert.equal(quote('key','yearly').limits.waOrders,1400)
assert.equal(quote('yellow','monthly').limits.waOrders,750)
assert.equal(quote('yellow','monthly').whatsappAvailable,false)
assert.equal(quote('magenta','monthly',{printers:-1}),null)
assert.equal(quote('cyan','monthly').checkoutEnabled,false)
assert.equal(quote('magenta','monthly').limits.waOrders,100)
assert.equal(quote('magenta','monthly').total,39900)
assert.match(run("data.membership={state:'eligible',version:'A1'};data.publishedCatalog.version='A1';membershipDesk({name:'Test'},'')"),/member:activate:key/)
assert.doesNotMatch(run("membershipDesk({name:'Test'},'')"),/member:activate:magenta/)
assert.doesNotMatch(run("supplyDesk({})"),/member:activate/)
assert.match(run("data.membership={state:'expired',ends:'2027-01-02T10:10:00Z'};trialPanel()"),/No debit/)
run("delete data.membership")
assert.equal(run('printLayout({margin:0},true).margin'),10)
assert.equal(run('printLayout({margin:15},true).margin'),15)
assert.equal(run('printLayout({margin:0},false).margin'),0)
assert.equal(run('printFaces([{pages:6,range:"",group:{slots:2}}]).map(face=>face.map(e=>e.number).join(",")).join("|")'),"1,2|3,4|5,6")
assert.deepEqual(Array.from(run('planPolicyRows'),r=>r[1]),['₹99','₹399','₹999','₹1,599'])
assert.match(run('benefitIcon(false)'),/Excluded/)
assert.match(run('benefitIcon(true)'),/Included/)
assert.match(run('savingsResult({tier:"cyan",units:0,before:160,after:150,delivery:0,other:0,percent:0})'),/−₹99/)
assert.equal(run('validSheet(sheetBounds())'),true)
assert.equal(run('validSheet([[0,0],[1,1],[1,0],[0,1]])'),false,'reject crossed scan corners')
assert.equal(run('validSheet([[0,0],[0,0],[1,1],[0,1]])'),false,'reject collapsed paper')
assert.equal(run('planPrice({prices:[{visible:false,cycle:"monthly",amountPaise:999}]}, "monthly")'),undefined)
for(const pathname of ['/','/for-shops','/plans','/help','/partners','/register','/login/owner','/download','/s/test','/merchant','/merchant/qr','/merchant/inventory','/merchant/devices','/merchant/hours','/merchant/products',...run('cloudPaths').map(k=>'/merchant/'+k)]){
 context.location.pathname=pathname
 if(pathname==='/merchant')run('data.shop=shops[0]')
 run('main.innerHTML=""; render()')
 assert.ok(run('main.innerHTML.length')>100,pathname)
 if(pathname.startsWith('/merchant'))assert.ok(run('main.innerHTML').includes('tab:19'))
 if(pathname==='/merchant/wholesale')assert.match(run('main.innerHTML'),/supplyGallery/)
 if(pathname==='/merchant/subscription')assert.match(run('main.innerHTML'),/Billing history/)
 if(pathname==='/plans')assert.match(run('main.innerHTML'),/Full 4-Plan Comparison/)
 if(pathname==='/partners'){assert.match(run('main.innerHTML'),/Reward per referred shop/);assert.match(run('main.innerHTML'),/Estimate your rewards/)}
 if(pathname==='/merchant/qr')assert.match(run('main.innerHTML'),/Download A4 PDF/)
 console.log(pathname,'ok')
}

for(const pathname of ['/about','/contact','/marketplace','/terms','/privacy','/refund-policy','/shipping-policy','/printing-policy','/subscription-policy','/merchant-agreement','/settlement-policy','/partner-terms','/grievance','/data-deletion','/acceptable-use','/security','/wholesale-policy']){
 context.location.pathname=pathname
 run('main.innerHTML=""; render()')
 assert.match(run('main.innerHTML'),/<h1>/,pathname)
 assert.match(get('footer').innerHTML,/Heer Dipakkumar/)
 assert.match(get('footer').innerHTML,/printflix1036@gmail.com/)
 assert.doesNotMatch(get('footer').innerHTML,/href="\/admin"/)
 if(pathname==='/terms'||pathname==='/privacy'){
  assert.equal((run('main.innerHTML').match(/class="clause"/g)||[]).length,run('LEGAL_PAGES.find(d=>d.route===location.pathname).sections.length'))
  assert.match(run('main.innerHTML'),/Current pilot notice[\s\S]+Detailed draft for review/)
 }
 if(pathname==='/contact')assert.match(run('main.innerHTML'),/businessContact.*consent/s)
 if(pathname==='/marketplace')assert.match(run('main.innerHTML'),/Coming soon/i)
 console.log(pathname,'ok')
}
const values=new Map()
run('data.orderSettings={enabled:true,open:true,maxPages:100,maxPaise:50000,expiryMinutes:60,available:true};data.counterOrders=[]')
assert.match(run('counterSettings()'),/Enable Pay at Shop requests/)
assert.match(run('counterIntake({id:"test",version:1},{payAtShop:true,maxPages:100,maxPaise:50000,expiryMinutes:60})'),/Bring your file to the shop/)
assert.doesNotMatch(run('counterIntake({id:"test"},{payAtShop:false,open:true})'),/counterRequest/)
assert.match(run('counterOwnerOrders()'),/No counter requests yet/)
assert.match(run('counterTracking({id:"abc",state:"COUNTER_PENDING",payment:"AWAITING_CASH",quote:{totalPaise:200,totalPages:1},expires_at:"2026-12-19T00:00:00Z"},"test-code")'),/Cancel unpaid request/)
context.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k),removeItem:k=>values.delete(k)}
run("storeSet('inkSavedShops','blocked')")
assert.equal(values.size,0)
run("storeSet('pfCookieChoiceV1','allow'); storeSet('inkSavedShops','ok')")
assert.equal(values.get('inkSavedShops'),'ok')

assert.equal(run('new Set(cloudPaths).size'),26)
assert.match(run('data.counterOrders=null;counterSummary()'),/unavailable/)
assert.match(run('counterIntake({},null)'),/Retry/)
assert.match(run("data.counterOrders=[{state:'COUNTER_COLLECTED',id:'paid-order',payment:'CASH_RECORDED',quote:{totalPaise:450},cash_received_at:'2026-12-18T00:00:00Z'}];cashHistory()"),/paid-order/)
assert.doesNotMatch(run('counterOwnerOrders(true)'),/paid-order/)
assert.match(run('data.counterOrders[0].number=1002;delete data.counterOrders[0].cash_received_at;cashHistory()'),/#1002.*Payment time unavailable.*paid-order/)
assert.match(run('counterOwnerOrders(false)'),/paid-order/)

// UI regression checks on the hosted state contract. Never touch the production API.
const overview=run(`data.counterOrders=[
 {state:'COUNTER_READY',id:'ready-001',created_at:new Date().toISOString(),payment:'CASH_RECORDED',quote:{color:true,totalPages:9,totalPaise:9000}},
 {state:'COUNTER_PENDING',id:'open-002',created_at:new Date().toISOString(),payment:'AWAITING_CASH',quote:{color:false,totalPages:3,totalPaise:600}},
 {state:'COUNTER_EXPIRED',id:'expired',created_at:new Date().toISOString(),payment:'AWAITING_CASH',quote:{color:true,totalPages:25,totalPaise:25000}}
]; ownerSnapshot(data.shop,[],'')`)
for(const expected of ['₹90','₹6 outstanding','1 pending approval','ready-00','Black and white</span><strong>3','Colour</span><strong>9','pcList','counterSettings'])assert.ok(overview.includes(expected),expected)
assert.doesNotMatch(overview,/₹250 outstanding/)
assert.match(run('data.counterOrders=null;ownerSnapshot(data.shop,[],"")'),/Requests unavailable/)
assert.match(run('data.counterOrders=[];ownerSnapshot(data.shop,[],"")'),/No counter requests yet/)
const partners=run('partnerPage()')
for(const expected of ['partnerScene','stackTrack','rewardTotal','partnerApply','joinProgram','partnerRewards','Payouts are paused'])assert.ok(partners.includes(expected),expected)
assert.equal((partners.match(/class="flowSlide/g)||[]).length,3)
assert.match(run("businessPage('about');main.innerHTML"),/pfAbout.*press\.svg.*mission.*Heer Dipakkumar/s)

for(const [name,base] of [['Monthly',9900],['Yearly',99000],['Lifetime',198000]]){
 const html=run('cycle="'+name+'";plans()')
 assert.ok(html.includes('data-plan-amount="'+base+'"'))
 assert.equal((html.match(/<h4>Not included/g)||[]).length,4)
 assert.match(html,/Remote management/)
 assert.match(html,/Advanced|Priority/)
 const cards=html.split('<div class="grid cmyk4">')[1].split('</article>').slice(0,4)
 assert.equal(cards.length,4)
 if(name==='Lifetime'){
  assert.doesNotMatch(cards.join(''),/6,000|1,500/)
  assert.match(cards[3],/Recurring WhatsApp allowance/)
 }else assert.match(cards[3],/1,400 WhatsApp orders/)
}
const openShop=run("publicCounter({...data.shop,version:6,ordering:{payAtShop:true,maxPages:100,maxPaise:50000,expiryMinutes:60}})")
assert.match(openShop,/Place order · Pay at Shop/)
assert.match(openShop,/name="version" value="6"/)
assert.match(run("publicCounter({...data.shop,ordering:{payAtShop:false,reason:'hours'}})"),/outside its opening hours/)
run(`data.orderSettings={enabled:true,open:true,available:true,maxPages:100,maxPaise:50000,expiryMinutes:60}
data.report={daily:[{day:'2026-12-19',walk_cash:400},{day:'2026-12-20',requests:3,received:1200,paid:1,bw:6,walkins:1,walk_bw:4,walk_colour:1,walk_upi:1800}],active:{pending:2,paid:0,accepted:0,ready:1,due:800},walkins:[{created_at:'2026-12-20',method:'upi',amount_paise:1800,mono:4,colour:1}]}
data.counterOrders=[{state:'COUNTER_PENDING',id:'requested',created_at:'2026-12-20',quote:{totalPaise:800,copies:1,totalPages:4}}]`)
assert.equal(run('rangeTotals(data.report.daily).total'),3400)
assert.match(run("ledgerDays=1;reportBody('overview')"),/₹30</)
assert.match(run("reportBody('analytics')"),/₹18</)
assert.doesNotMatch(run("reportBody('analytics')"),/₹30</)
for(const section of run('cloudPaths')){
 context.location.pathname='/merchant/'+section
 const html=run('render();main.innerHTML')
 assert.ok(html.includes('data-section="'+section+'"'))
 assert.doesNotMatch(html,/NaN|Invalid Date/,section)
 for(const marker of ({analytics:['counterWalkin','Recent walk-ins'],payments:['Walk-in UPI','exportReport:payments'],orders:['pfOrderFilter','Accept request'],queue:['In the queue now'],overview:['₹8 unpaid estimate','10 B&amp;W · 1 colour','Requests by day','Requested print sides','Taking Pay at Shop orders'],profit:['Estimate earnings'],whatsapp:['wa.me'],coupons:['Test a discount'],kyc:['Payout approval'],team:['Device access']})[section]||[])assert.ok(html.includes(marker),section+' '+marker)
}
assert.equal(run('unpackTrack(packTrack("1cb56022-80cf-485c-9290-1cf4babbbcf0"))'),'1cb56022-80cf-485c-9290-1cf4babbbcf0')
assert.equal(run(`(()=>{const d=newCart({bw:200,color:1000,ordering:{maxPaise:50000,maxPages:100}})
 d.groups.push(newPrintGroup())
 d.items=d.groups.map((group,n)=>({group,pages:4,copies:2,range:'1,3',colour:!!n}))
 return cartQuote(d).total})()`),4800)

// A held production ticket must never offer a PDF, a second dispatch or a premature pickup.
const held=run(`data.counterOrders=[{id:'a11a0bc3-1234-5678-9876-123456789000',reference:'PF-A11A0BC312',state:'COUNTER_ACCEPTED',payment:'AWAITING_CASH',phase:'review',confirmedSides:1,created_at:new Date().toISOString(),quote:{automation:true,documents:1,totalPages:4,monoSides:4,colourSides:0,totalPaise:800}}];counterOwnerOrders(true)`)
assert.match(held,/Save verified count/)
assert.match(held,/1 \/ 4/)
assert.doesNotMatch(held,/Download print PDF|Confirm collected|Cancel unpaid/)
const receipt=run("counterTracking(data.counterOrders[0],crypto.randomUUID())")
assert.match(receipt,/PF-A11A0BC312/)
assert.doesNotMatch(receipt,/a11a0bc3-1234|Unpaid expiry|Cancel unpaid|Pickup code/)
assert.match(receipt,/Checking printer output/)
// Lost HTTP receipt: resolving the existing private order must skip the upload.
const calls=[]
context.fetch=async url=>{calls.push(url);return Response.json({id:'recovered'})}
get('[data-doc=consent]').checked=true
context.scrollTo=()=>{}
run(`documentDraft=newCart({bw:200,color:500,ordering:{maxPages:10,maxPaise:5000}})
documentDraft.groups[0].sent=true
documentDraft.items=[{group:documentDraft.groups[0],pages:1,copies:1,range:''}]
showReceipts=groups=>{window.recovered=groups[0].order.id}`)
await run("documentAction('send')")
assert.deepEqual(calls,['/api/counterTrack'])
assert.equal(context.recovered,'recovered')
const candidate={device:'a'.repeat(24),printer:'b'.repeat(32),enabled:false}
context.candidate=candidate
assert.doesNotMatch(run("enrollmentRows([],[candidate])"),/Approve printer/)
assert.match(run("enrollmentRows([{device:candidate.device,pc:'Verified PC',online:true}],[candidate])"),/Approve printer/)
assert.match(run("enrollmentRows([],[{...candidate,enabled:true}])"),/Disable routing/)
const cashUI=run("data.report={dispatch:false,policy:{mode:'manual',limit:5000}};data.orderSettings={enabled:true,available:true};cashControls()")
assert.match(cashUI,/cashSwitch:off[^>]+aria-checked="true"/)
assert.match(cashUI,/autoCash:on[^>]+aria-checked="false"/)
assert.match(run("data.report.policy.mode='risk';cashControls()"),/Risk mode active/)
assert.match(run("data.report.policy.mode='auto';cashControls()"),/autoCash:off[^>]+aria-checked="true"/)
assert.match(run("enrollmentRows([],[{...candidate,enabled:true}])"),/No recent request/)
assert.match(run("enrollmentRows([],[{...candidate,enabled:true,lastPoll:new Date().toISOString(),duplex:false,colour:true}])"),/Single-sided only.*recently requested work/)
assert.match(run("counterTracking({...data.counterOrders[0],phase:'held',state:'COUNTER_CASH_CONFIRMED'},crypto.randomUUID())"),/On hold/)
assert.match(run("counterState({...data.counterOrders[0],phase:'held'})"),/On hold/)
const changes=[]
context.capture=(op,b)=>changes.push([op,JSON.stringify(b)])
run("api=async (op,b)=>capture(op,b);sync=async()=>{};render=()=>{};toast=()=>{}")
await run("action('cashSwitch:off')")
await run("action('autoCash:on')")
await run("action('autoCash:off')")
assert.deepEqual(changes,[['cashSwitch','{"enabled":false}'],['counterPolicy','{"mode":"auto","limit":50}'],['counterPolicy','{"mode":"manual","limit":50}']])

// Upload progress is a transfer signal only. A lost receipt must stay ambiguous.
let xhr
context.XMLHttpRequest=class {
 constructor(){xhr=this;this.upload={}}
 open(method,url){assert.equal(method,'POST');assert.equal(url,'/api/documentOrder')}
 setRequestHeader(key,v){assert.equal(key,'X-InkOra');assert.equal(v,'1')}
 send(){}
}
context.progress={}
const sending=run("uploadGroupPages(null,progress)")
xhr.upload.onprogress({lengthComputable:true,loaded:1,total:4})
assert.match(context.progress.textContent,/25%/)
xhr.upload.onload()
assert.match(context.progress.textContent,/confirming/)
xhr.ontimeout()
await assert.rejects(sending,/Check your order/)
// Removing a group closes its documents. Only leaving the cart ends the shared worker.
const released=[]
context.releaseEvent=x=>released.push(x)
await run(`(async()=>{
 const cart={pdfWorker:{destroy:()=>releaseEvent("worker")},items:[{pdf:{destroy:()=>releaseEvent("first")}},{pdf:{destroy:()=>releaseEvent("last")}}]}
 releaseDraft({items:cart.items.splice(0,1)})
 await Promise.resolve()
 releaseDraft(cart)
})()`)
await new Promise(resolve=>setImmediate(resolve))
assert.deepEqual(released,['first','last','worker'])
const handoff=run("counterTracking({...data.counterOrders[0],state:'COUNTER_READY',reference:'0001',pickup:'00000001',marked:true,sortGroup:2,quote:{totalPages:1,totalPaise:200}},crypto.randomUUID())")
assert.match(handoff,/S - 0001 · G02/)
assert.match(handoff,/Allow 4-digit pickup for 2 minutes/)
assert.match(handoff,/Collection PIN.*00000001/)

const offlineQueue=run(`data.orderSettings={available:false,reason:'printer_offline'}
 data.report={active:{due:0,pending:0,accepted:0,paid:1,ready:0}}
 data.counterOrders=[{state:'COUNTER_CASH_CONFIRMED',phase:'queued',quote:{fileUntil:'2000-01-01'}}]
 counterBanner({published:true,slug:'demo'})+activeQueue()`)
assert.match(offlineQueue,/Printer offline/)
assert.match(offlineQueue,/0<\/strong>Paid · in progress/)
assert.match(offlineQueue,/1 paid with expired files/)
assert.match(offlineQueue,/class="queueSummary"/)
assert.equal((offlineQueue.match(/class="pfStage"/g)||[]).length,4)

assert.match(run('tourPreview(0)'),/demoBeam/)
assert.match(run('tourPreview(3)'),/demoSheet/)
assert.match(run('bankPanel()'),/Account holder name[\s\S]*Account number[\s\S]*IFSC code/)
assert.doesNotMatch(run('bankPanel()'),/<form| name="/)
run("data.report={daily:[{day:'2026-12-22',received:100,walk_cash:200,walk_upi:300}]}")
for(const [view,marker] of [['payments','receiptBreakdown'],['profit','incomePaper'],['reports','dailyLedger']]){
 const html=run('reportPanel("'+view+'")')
 assert.doesNotMatch(html,/queueSummary|pfActivity/)
 assert.match(html,/role="group" aria-label="Report period"/)
 if(view==='payments')assert.equal(html.match(/<article>/g).length,4)
 if(view==='reports')assert.match(html,/compactLedger[\s\S]*Total[\s\S]*2026-12-22/)
 assert.ok(html.includes(marker)&&html.includes('₹6'))
}
