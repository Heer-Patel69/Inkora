import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import vm from 'node:vm'
import push from '../ops/push.cjs'
import edge from '../pages-release.mjs'
const read=async (path,origin='https://printflix.in')=>{
 const r=await edge.fetch(new Request(origin+path),{PRINTFLIX:{fetch:()=>new Response('origin')}})
 return r.text()
}
for(const path of ['/','/plans','/partners','/orders','/merchant/devices','/help','/register'])assert.match(await read(path),/bootShop/)
for(const path of ['/api/state','/download/PrintFlixSetup.exe','/s/shop-'+'a'.repeat(32),'/live','/v1/public/shops/test'])assert.equal(await read(path,'https://printflix.pages.dev'),'origin')
const nodes={},get=k=>nodes[k]??={innerHTML:'',classList:{add(){},remove(){}},insertAdjacentHTML(_,v){this.innerHTML+=v},querySelector:get}
const timers=[]
const ctx=vm.createContext({console,crypto,URL,File,document:{querySelector:get},location:{pathname:'/'},setTimeout:fn=>timers.push(fn),clearTimeout(){},setInterval(){},clearInterval(){},queueMicrotask,fetch:()=>new Promise(()=>{})})
ctx.window=ctx
const run=s=>vm.runInContext(s,ctx)
run(await read('/icons.js'))
run(await read('/app.js'))
await new Promise(r=>setImmediate(r))
assert.match(get('main').innerHTML,/Print from your phone/)
assert.match(get('#results').innerHTML,/Loading nearby/)
run('pubMenuOpen=true;shell()')
assert.match(get('header').innerHTML,/Cookie settings/)
assert.doesNotMatch(get('footer').innerHTML,/Cookie settings/)
const owner=run("ownerMenuOpen=true;ownerNavigation({name:'PrintFlix'})")
assert.equal(owner.ownerBottomNav.match(/<svg/g).length,5)
assert.match(owner.ownerDrawerHtml,/drawerClose.*ownerDrawerList/)
for(const ic of ['LayoutDashboard','ShoppingBag','ClipboardList','Printer','Menu','Bell'])assert.match(run("icon('"+ic+"')"),/<(rect|path|line)/)
for(const p of ['Placed','Queued','Printing','Ready','Collected'])assert.match(run("printProgress('"+p+"')"),/aria-current="step"/)
assert.equal(run("printProgress('Cancelled')"),'')
assert.equal(new Set([0,1,2].map(i=>run('partnerScene('+i+')'))).size,3)
const key=push.keys(crypto.randomBytes(32)),ep='https://fcm.googleapis.com/test',sealed=push.seal('shop',ep,key)
assert.equal(push.open('shop',sealed,key),ep)
assert.throws(()=>push.open('other',sealed,key))
assert.throws(()=>push.destination('https://fake.example/test'))
const fetchOrig=global.fetch
global.fetch=async(url,opts)=>{
 const [head,body,sig]=opts.headers.Authorization.slice(8).split(',')[0].split('.')
 assert.ok(crypto.verify('sha256',Buffer.from(head+'.'+body),{key:crypto.createPublicKey(key.key),dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url')))
 assert.equal(JSON.parse(Buffer.from(body,'base64url')).aud,url.origin)
 return new Response(null,{status:201})
}
await push.sendPush(ep,key)
global.fetch=fetchOrig
const scanner=fs.readFileSync('src/scanner.js','utf8')
let active=0,stops=0,tasks=[],count=0
const track={stop(){stops++}},video={isConnected:true,play:async()=>{},readyState:2}
const scan={URL,lang:'en',window:{isSecureContext:true,BarcodeDetector:true},BarcodeDetector:class{detect(){return [{rawValue:'bad'}]}},location:{origin:'https://printflix.pages.dev'},clearTimeout(){},setTimeout:fn=>tasks.push(fn),document:{createElement:()=>({getContext(){}})},dialog:{open:true,querySelector:()=>({focus(){}}),classList:{add(){},remove(){}}},navigator:{mediaDevices:{getUserMedia:async()=>{active++;return {getTracks:()=>[track],getVideoTracks:()=>[track]}}}},camStream:null,modal(){},field(){},form(){},btn(){},$:()=>video,openShopUrl:async()=>{count++;throw Error('invalid')}}
vm.runInNewContext(scanner,scan)
assert.equal(scan.shopCode('https://printflix.pages.dev/s/demo','https://printflix.in'),'demo')
assert.equal(scan.shopCode('https://printflix.in/s/demo','https://printflix.pages.dev'),'demo')
assert.equal(scan.shopCode('https://printflix.in.invalid/s/demo','https://printflix.in'),null)
for(let i=0;i<3;i++){
 await scan.startScanner()
 assert.equal(stops,i)
 assert.ok(tasks.length)
 scan.stopCamQr()
}
assert.equal(active,3);assert.equal(stops,3);assert.equal(count,3)

assert.equal(new Set([0,1,2,3,4].map(n=>run('stageDrawing('+n+')'))).size,5)
assert.match(run('forShopsShowcase()'),/pfHeroFlowSvg[\s\S]*pfBenefits[\s\S]*Future updates/)
assert.match(run("publicCounter({id:'demo',name:'Test',address:'Shop',pin:'123456',bw:200,color:1000})"),/data-rate="200"[\s\S]*data-rate="1000"/)
assert.match(run("data.stock=[];ownerSnapshot({bw:200,color:1000},[])"),/merchant\/devices/)

// Hosted counter and order animations must work without the demo cart.
const start=run('docPicker(0,true)')
for(const tool of ['camera','id','photos','resume'])assert(start.includes('studio:'+tool))
assert.match(start,/data-documents="0"/)
assert.match(run('stageDrawing(5)'),/pressLift/)
assert.match(run('stageDrawing(6)'),/pressShuffle/)
assert.equal(run("documentQuote([{copies:1,pages:3,mode:'range',range:''}],{bw:200,ordering:{maxPages:100,maxPaise:10000}})"),null)
assert.equal(run("documentQuote([{copies:2,pages:3,mode:'range',range:'1,3',colour:true}],{color:1000,ordering:{maxPages:100,maxPaise:10000}}).total"),4000)
run("viewport=null;ownerMapVp={z:12,x:1,y:1};positionMap('ownerMapZoom',1)")
assert.equal(run('ownerMapVp.z'),13)

for(const slots of [1,2,4,8]){
 const quote=run(`(()=>{
 const group={slots:${slots},duplex:true}
 const file={group,range:'',pages:1,copies:2,colour:false}
 const shop={bw:200,ordering:{maxPages:100,maxPaise:10000}}
 const files=Array(5).fill(file)
 const multiple=documentQuote(files,shop)
 const repeated=printFaces([file])[0].length
 group.repeatBack=true
 return [multiple.sides,multiple.sheets,multiple.total,repeated,documentQuote([file],shop).sides]
 })()`)
 const sides=Math.ceil(5/slots)
 assert.deepEqual([...quote],[2*sides,2*Math.ceil(sides/2),400*sides,slots,4])
}
assert.match(run('pressLayouts(newPrintGroup(),0,[{range:"",pages:1}])'),/slots-1.*slots-2.*slots-4.*slots-8/)
