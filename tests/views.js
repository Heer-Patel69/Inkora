const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const path=require('node:path'),os=require('node:os')
process.env.PORT=4832
process.env.INKORA_DATA=fs.mkdtempSync(path.join(os.tmpdir(),'inkora-view-'))
const {server,db}=require('../server')
test.after(()=>{server.close();db.close()})
test('render public views and each dashboard tab against local API',async()=>{
 const nodes={},get=k=>nodes[k]??={classList:{add(){},remove(){}},innerHTML:'',querySelector(){},insertAdjacentHTML(_,v){this.innerHTML+=v}}
 const context=vm.createContext({URL,File,document:{querySelector:get},location:{pathname:'/'},setInterval(){},setTimeout(){},clearTimeout(){},console,
 fetch:(p,options)=>fetch('http://127.0.0.1:4832'+p,options)})
 const run=code=>vm.runInContext(code,context)
 context.window=context
 run(await (await context.fetch('/icons.js')).text())
 run(fs.readFileSync('public/app.js','utf8').split('run(async()=>{await sync();render()})')[0])
 await run('sync()')
 for(const url of ['/','/plans','/login','/login/owner','/login/register','/help','/orders','/merchant','/shop/campus','/shop/hub','/admin']){
 context.location.pathname=url;run('render()')
 assert.ok(get('main').innerHTML.length>60,url)
 assert.match(context.document.title, /^PrintFlix/,url)
 assert.doesNotMatch(get('main').innerHTML.replace(/<[^>]*>/g,''),/\binkora\b/i,url)
 if(url==='/plans'){
  assert.match(get('header').innerHTML,/PrintFlix/)
  assert.match(get('footer').innerHTML,/class="footerWordmark"[^>]*>PrintFlix</)
  assert.doesNotMatch(get('footer').innerHTML,/inkora/i)
 }
 }
 assert.ok(get('#results').innerHTML.includes('Campus Prints'))
 assert.equal(run("extras=5; cost().includes('648')"),true)
 assert.equal(run("extras=6; cost().includes('797')"),true)
 assert.equal(run("extras=1; cost().includes('99')"),true)
 assert.equal(run("lang='hi';tr('Find shops') !=='Find shops'"),true)
 assert.equal(run("lang='gu';tr('Subscription') !=='Subscription'"),true)
 assert.equal(run("lang='en';projected({lat:0,lon:0},1).join()"),'256,256')
 assert.equal(run("timeline({status:'Ready'}).includes('aria-current')"),true)
 assert.throws(()=>run("safeCheckout('https://example.org/checkout')"))
 assert.ok(run("safeCheckout('https://rzp.io/test')").endsWith('/test'))

 run("query='nonexistent';cards()")
 assert.match(get('#results').innerHTML,/No matching/)
 run("data.shop={...shops[0],printers:[],billing:[],offline:[],until:Date.now()+800000000,owner:'test'}")
 for(let i=0;i<16;i++){
 run('tab=tabs['+i+'];merchant()')
 assert.ok(get('#dash').innerHTML.length>100)
 }
})





