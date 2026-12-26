const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const edge=(await import('../pages-release.mjs')).default
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
for(const width of [320,375,430,768,1024,1440]){
 const page=await browser.newPage({viewport:{width,height:840}})
 page.setDefaultTimeout(3400)
 let signedIn=false,showAlert=false
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async r=>{
  const url=new URL(r.request().url()),p=url.pathname
  if(!url.host.endsWith('.printflix.in'))return r.abort()
  if(p==='/api/hq'){
   const op=r.request().postDataJSON().op
   if(op==='overview')return r.fulfill({json:showAlert?{
    alerts:[{id:'fixture',at:'2026-12-26T05:00:00Z',scope:'site',route:'login',outcome:'limited',source:'network-demo',severity:'high',resolved:false}],
    trend:[{day:'2026-12-26',route:'login',outcome:'limited',total:1}]
   }:{alerts:[],trend:[]}})
   if(op==='alerts'){showAlert=false;return r.fulfill({json:{results:[{id:'fixture',changed:true}]}})}
   if(op==='prepare')return r.fulfill({json:{ticket:'fixture'}})
   if(op==='download')return r.fulfill({contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:'fixture'})
  }
  if(p==='/api/hq'&&r.request().postDataJSON().op==='retail')return r.fulfill({json:{rows:[{id:'r1',name:'Pen',merchant:'Campus',sku:'Blue',price:1250,state:'published'}]}})
  if(p==='/api/hq'&&r.request().postDataJSON().op==='insights'){
   const b=r.request().postDataJSON().b,asOf=new Date().toISOString()
   if(b.tab==='shell')return r.fulfill({json:{founder:true,name:'Tester',operations:{shops:[],flags:[],products:[]},team:[{name:'Founder',founder:true,state:'active'}],templates:[{label:'Sales',rights:[]}],leads:[]}})
   if(b.tab==='summary')return r.fulfill({json:{asOf,days:[{day:'2026-12-25',orders:0},{day:'2026-12-26',orders:1,received:375,requested:4,sides:4,collected:0,ready:1,booked:375}],mix:{READY:1},top:[{shop:'Test counter',shop_id:'1',n:1}],shops:{registered:1,approved:1,published:1,accepting:1},active:1,devices:{online:1,offline:0,agents:1,stale:0},vendors:0,tickets:0,ledger:{Receipt:250},postings:[{day:'2026-12-26',receipts:250,refunds:0,costs:75}]}})
   if(b.tab==='shop')return r.fulfill({json:{shop:{id:'1',name:'Sample'},devices:[],switches:[]}})
   if(b.tab==='traffic')return r.fulfill({json:{asOf,days:[{day:'2026-12-25',requests:31,routes:{Shop:31}}]}})
   if(b.tab==='partner')return r.fulfill({json:{partner:{id:'1',name:'Partner',status:'Pending',email:'sample@example.org'}}})
   if(b.tab==='order')return r.fulfill({json:{order:{shop:'Test counter',code:'0042',phase:'review'}}})
   return r.fulfill({json:{asOf,count:1,rows:[{id:'1',name:'Sample',code:'0042',shop:'Test counter',quoted:375,status:'READY'}]}})
  }
  if(p==='/api/hq'&&r.request().postDataJSON().op==='membership')return r.fulfill({json:{version:'K1',history:[{version:'K1'}],pass:2900,tiers:require('../ops/plan-catalog.cjs').snapshot.map(p=>({...p,rewardMonthly:500,rewardYearly:1000})),existingTrials:0,migrations:0}})
  if(p==='/api/hq'&&r.request().postDataJSON().op==='desk')return r.fulfill({json:{shops:[{name:'Sample shop',printers:[]}],cases:[{topic:'Plan',message:'Help'}],earnings:[{shop:'Sample',partner:'Tester',amount:200,state:'Pending'}]}})
  if(p==='/api/hq'&&r.request().postDataJSON().op==='trade')return r.fulfill({json:{vendors:[{id:'supplier',name:'Supplier One'}],products:[{id:'sample',title:'A4',price:1500}],orders:[{id:'example',shop:'Demo',quote:{items:[],total:1000,tax:100},payment:'Verified',delivery:'Delivered',state:'Completed',history:[],shipping:{},notes:[{note:'Question'}],costs:{estimate:200},ledger:[{kind:'Receipt',amount:1000},{kind:'Stock',amount:500},{kind:'Commission',amount:150}]}]}})
  if(p==='/api/hq')return r.fulfill({json:{founder:true,name:'Tester',operations:{shops:[],flags:[],products:[]},team:[{name:'Founder',founder:true,state:'active'}],templates:[{label:'Sales',rights:[]}],leads:[]}})
  if(p==='/api/partnerMe')return r.fulfill({json:signedIn?{signedIn,status:'Shortlisted',code:'SHOP-12345',shops:2,referrals:[{name:'First shop',activated:true},{name:'Second shop',activated:false}]}:{signedIn}})
  if(p==='/api/partnerDesk')return r.fulfill({json:{name:'Sample',city:'Test',earnings:[{shop:'First shop',state:'Payable',date:'2026-12-25T21:00:00Z',amount:300}],cases:[]}})
  if(p==='/api/partnerSales')return r.fulfill({json:[]})
  if(p==='/api/recover')return r.fulfill({json:{requested:true}})
  const response=await edge.fetch(new Request(url),{PF_SECURITY:'enforce',PF_RECOVERY:'yes'},{})
  return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
 })
 await page.goto('https://hq.printflix.in/login')
 for(const t of ['Overview','Subscriptions','Team & access','Shops','Shop review','Commissions',...(process.env.PF_RETAIL==='yes'?['Shop products']:[]),'Catalog','Leads','Partners','Print operations','Wholesale orders','Distributors','Pricing & supply','Finance & reports','Support','Website activity','Activity','Security','Service controls']){
  await page.getByRole('button',{name:t,exact:true}).click()
  assert.equal(await page.locator('h1').textContent(),t)
  if(t==='Shop products'){
   await page.getByText('Pen · Blue').waitFor()
   await page.locator('[data-visibility]').waitFor()
  }
  if(t==='Subscriptions'){
   await page.getByText(/100 WhatsApp orders/).first().waitFor()
   assert.equal(await page.locator('#planRevision input[name=reason]').count(),2)
   assert.equal(await page.locator('input[name=magenta-monthly]').inputValue(),'39900')
   if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/a-hq-'+width+'.png'})
  }
  if(t==='Security'){
   await page.getByText('No alerts to review.').waitFor()
   assert.doesNotMatch(await page.locator('#notice').textContent(),/undefined|not defined|not a function/)
   showAlert=true
   await page.getByRole('button',{name:'Refresh',exact:true}).click()
   const alert=page.getByText('login · limited',{exact:true})
   await alert.waitFor()
   if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/security-'+width+'.png'})
   await page.locator('#securityPanel input').check()
   page.once('dialog',async d=>{page.once('dialog',ok=>ok.accept());await d.accept('Inspected activity')})
   await page.locator('[data-close-alert]').click()
   await page.getByText('No alerts to review.').waitFor()
  }
  if(t==='Overview'){
   await page.locator('.cring').waitFor()
   await page.locator('#cunit').selectOption('sides')
   if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/hq-'+width+'.png'})
   await page.locator('[data-receipts]').click()
   await page.locator('dialog').getByText('₹3.75').waitFor()
   await page.keyboard.press('Escape')
   await page.locator('[data-status]').click()
   await page.locator('[data-kind=order]').click()
   await page.locator('dialog').getByText(/Do not resubmit/).waitFor()
   await page.keyboard.press('Escape')
   await page.locator('nav [data-tab=Overview]').click()
  }
  if(t==='Website activity')await page.locator('td').getByText('31',{exact:true}).first().waitFor()
  if(t==='Finance & reports'){
   await page.locator('.ctiles').getByText('₹2.50',{exact:true}).first().waitFor()
   await page.locator('[data-bookpage="0"]').getByText('₹0.75',{exact:true}).waitFor()
   await page.locator('[data-book="2"]').click()
   await page.getByText(/No subscription invoice/).waitFor()
  }
  if(t==='Shops'||t==='Partners'){
   await page.locator('[data-detail]').first().click()
   if(t==='Shops'){
    await page.locator('dialog [data-pane=Settings]').click()
    await page.locator('dialog [name=reason]').waitFor()
   }else await page.locator('dialog [name=status]').waitFor()
   await page.keyboard.press('Escape')
  }
  if(t==='Support'){
   await page.locator('[data-detail]').first().click()
   await page.locator('dialog [name=note]').waitFor()
   await page.keyboard.press('Escape')
  }
  if(t==='Print operations'){
   await page.locator('[data-pick]').click()
   page.once('dialog',d=>d.accept('Routine reconciliation'))
   const download=page.waitForEvent('download',{timeout:4000})
   await page.locator('[data-xlsx]').click()
   assert.equal((await download).suggestedFilename(),'PrintFlix-orders.xlsx')
  }
  if(['Shop review','Commissions','Pricing & supply','Team & access','Distributors'].includes(t)){
   await page.locator('[data-open]').first().click()
   if(t==='Team & access')assert.equal(await page.locator('dialog [name=rights]').count(),96)
   assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=innerWidth),t)
   await page.keyboard.press('Escape')
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),t)
 }
 for(const path of ['/login','/register','/dashboard']){
  await page.goto('https://partner.printflix.in'+path)
  await page.locator(path==='/register'?'#joinProgram':'#partnerStart').waitFor({state:'attached'})
  console.log(width,path,await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('main')?.innerText.slice(0,40)]))
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 if(process.env.PF_RECOVERY==='yes'){
  await page.goto('https://partner.printflix.in/login')
  assert.equal(await page.getByText('Forgot password?').count(),0)
  assert.ok(await page.locator('.partnerWelcome img').evaluate(i=>i.complete&&i.naturalWidth>0))
  if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/partner-login-'+width+'.png'})
  await page.goto('https://partner.printflix.in/recover')
  await page.locator('input[name=email]').fill('test@example.org')
  if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/recovery-'+width+'.png'})
  await page.getByText('Email a reset link').click()
  await page.getByText(/If eligible/).waitFor()
 }
 signedIn=true
 await page.goto('https://partner.printflix.in/dashboard')
 await page.getByText('First paid plan rewards').click()
 assert.equal(await page.locator('.rewardTable tbody tr').count(),4)
 await page.locator('#linkedFilter').fill('Second')
 await page.locator('#partnerDesk').getByRole('cell',{name:'Payable'}).waitFor()
  assert.match(await page.locator('.commissionStrip').textContent(),/Payable.*3/)
 assert.equal(await page.locator('#linkedRows tbody tr:visible').count(),1)
 assert.ok(!(await page.locator('#partnerSession').textContent()).includes('Invalid Date'))
 await page.locator('#partnerDesk').getByText(/26 Dec 2026.*IST/).waitFor()
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.equal(await page.locator('#partnerStart').count(),0)
 if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/partner-'+width+'.png'})
 assert.deepEqual(errors,[]);await page.close()
}
}finally{await browser.close()}
})().catch(e=>{console.log(e.message.slice(0,280));process.exitCode=1})
