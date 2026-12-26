const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const edge=(await import('../pages-release.mjs')).default
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
for(const width of [390,1380]){
 const page=await browser.newPage({viewport:{width,height:840}})
 page.setDefaultTimeout(3400)
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async r=>{
  const url=new URL(r.request().url()),p=url.pathname
  if(!url.host.endsWith('.printflix.in'))return r.abort()
  if(p==='/api/hq'&&r.request().postDataJSON().op==='membership')return r.fulfill({json:{version:'A1',tiers:require('../ops/plan-catalog.cjs').snapshot,existingTrials:0,migrations:0}})
  if(p==='/api/hq'&&r.request().postDataJSON().op==='desk')return r.fulfill({json:{shops:[{name:'Sample shop',printers:[]}],cases:[{topic:'Plan',message:'Help'}],earnings:[{shop:'Sample',partner:'Tester',amount:200,state:'Pending'}]}})
  if(p==='/api/hq'&&r.request().postDataJSON().op==='trade')return r.fulfill({json:{vendors:[{id:'supplier',name:'Supplier One'}],products:[{id:'sample',title:'A4',price:1500}],orders:[{id:'example',shop:'Demo',quote:{items:[],total:1000,tax:100},payment:'Verified',delivery:'Delivered',state:'Completed',history:[],shipping:{},notes:[{note:'Question'}],costs:{estimate:200},ledger:[{kind:'Receipt',amount:1000},{kind:'Stock',amount:500},{kind:'Commission',amount:150}]}]}})
  if(p==='/api/hq')return r.fulfill({json:{founder:true,name:'Tester',operations:{shops:[],flags:[],products:[]},team:[{name:'Founder',founder:true,state:'active'}],templates:[{label:'Sales',rights:[]}],leads:[]}})
  if(p==='/api/partnerMe')return r.fulfill({json:{signedIn:false}})
  const response=await edge.fetch(new Request(url),{},{})
  return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
 })
 await page.goto('https://hq.printflix.in/login')
 for(const t of ['Overview','Subscriptions','Team & access','Shops','Shop review','Commissions','Catalog','Leads','Partners','Print operations','Wholesale orders','Distributors','Pricing & supply','Finance & reports','Support']){
  await page.getByRole('button',{name:t,exact:true}).click()
  assert.equal(await page.locator('h1').textContent(),t)
  if(t==='Subscriptions'){
   await page.getByText(/100 WhatsApp orders/).first().waitFor()
   assert.equal(await page.locator('input[name=reason]').count(),1)
   if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/a-hq-'+width+'.png'})
  }
  if(t==='Team & access')await page.getByText('Invite employee',{exact:true}).click()
  if(t==='Finance & reports')await page.locator('.tiles').getByText('₹2.50',{exact:true}).waitFor()
  if(['Shop review','Commissions','Support'].includes(t))await page.locator('summary').first().click()
  if(t==='Pricing & supply')await page.locator('summary').first().click()
  if(t==='Distributors')await page.getByText('New distributor',{exact:true}).click()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),t)
 }
 for(const path of ['/login','/register','/dashboard']){
  await page.goto('https://partner.printflix.in'+path)
  await page.locator(path==='/register'?'#joinProgram':'#partnerStart').waitFor({state:'attached'})
  console.log(width,path,await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('main')?.innerText.slice(0,40)]))
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 assert.deepEqual(errors,[]);await page.close()
}
}finally{await browser.close()}
})().catch(e=>{console.log(e.message.slice(0,280));process.exitCode=1})
