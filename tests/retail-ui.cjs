const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs')
;(async()=>{
 const edge=(await import('../pages-release.mjs')).default
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const shop={id:'campus',slug:'campus',name:'Campus stationery and photocopy centre · University library',address:'North campus, Library Road',pin:'382421',published:true,bw:200,color:1000,ordering:{payAtShop:true,eta:3,dispatch:true,maxPaise:50000,maxPages:100}}
 const {catalog}=require('../ops/plan-catalog.cjs')
 const state={cloud:true,walkSales:true,shops:[shop],shop,stock:[],counter:{},stockHistory:[],queue:[],orders:[],reviews:[],tickets:[],catalog,integrations:{},experience:true}
 const product={id:'p1',name:'Gel pen',unit:'piece',price:750,stock:2,available:true,state:'published',sku:'pen',revision:1}
 try{
 for(const width of [320,375,430,768,1024,1440]){
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:width===375?'reduce':'no-preference'})
  await page.addInitScript(()=>localStorage.setItem('pfCookieChoiceV1','deny'))
  await page.addInitScript(()=>{
   const stats=window.localPerf={cls:0,lcp:null,slowEvent:null}
   for(const type of ['layout-shift','largest-contentful-paint','event']){
    new PerformanceObserver(list=>{
     for(const e of list.getEntries()){
      if(type==='layout-shift'){if(!e.hadRecentInput)stats.cls+=e.value}
      else if(type==='event'){if(e.interactionId)stats.slowEvent=Math.max(stats.slowEvent||0,e.duration)}
      else stats.lcp=Math.round(e.startTime)
     }
    }).observe({type,buffered:true,durationThreshold:16})
   }
  })
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let releaseApp
  const delayed=new Promise(resolve=>{releaseApp=resolve})
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url()),p=url.pathname
   if(url.hostname!=='printflix.in')return r.abort()
   if(p==='/api/state')return r.fulfill({json:state})
   if(p==='/v1/public/shops/campus')return r.fulfill({json:shop})
   if(p==='/api/retail'){
    const {op,b}=r.request().postDataJSON()
    if(op==='checkout'){
     assert.equal(b.total,750)
     return r.fulfill({json:{status:'reserved',items:[{...product,qty:1}],code:'testcode',expires:'2026-12-26T12:00Z',total:750}})
    }
    return r.fulfill({json:{...shop,products:[product],orders:[],limit:50000,open:true,minutes:60}})
   }
   if(p.startsWith('/api/')||p.startsWith('/v1/'))return r.fulfill({json:{}})
   if(p.endsWith('/app.js'))await delayed
   const res=await edge.fetch(new Request(url),{PF_RETAIL:'yes',PRINTFLIX:{fetch:async()=>Response.json({shops:[]})}},{})
   return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
  })
  const check=async label=>{
   const result=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
   assert.ok(result[0]<=result[1],label+' '+result)
   if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/'+label+'-'+width+'.png',animations:'disabled'})
  }
  try{
   if(width===375||width===1440){
    await page.goto('https://printflix.in/',{waitUntil:'commit'})
    await page.locator('.initialHero').waitFor()
    await check('cold')
    assert.equal(await page.locator('.initialHero').count(),1)
    releaseApp()
    await page.locator('.networkHero:not(.initialHero)').waitFor()
    await check('home')
    assert.equal(await page.locator('header').count(),1)
    await page.reload()
    await page.locator('.networkHero:not(.initialHero)').waitFor()
   }else releaseApp()
   await page.goto('https://printflix.in/shop/campus/products')
   await page.locator('[data-retail="add:p1"]').click()
   await check('products')
   await page.locator('[data-retail="review"]').click()
   await page.locator('[data-retail="order"]').click()
   await page.getByText(/testcode/).waitFor()
   await page.goto('https://printflix.in/merchant/products')
   await page.locator('[data-retail="new"]').waitFor()
   assert.equal(await page.getByText('View store',{exact:true}).getAttribute('href'),'/shop/campus/products')
   assert.equal(await page.locator('#retail a[download]').getAttribute('href'),'/qr?shop=campus&products=1&format=png')
   await check('owner-products')
   await page.locator('[data-retail="edit:p1"]').click()
   assert.equal(await page.locator('#retail input[name=name]').inputValue(),'Gel pen')
   const menu=page.locator('.ownerBarMenu')
   if(await menu.isVisible()){
    await page.locator('#retail input[name=name]').fill('Edited')
    await menu.click()
    await page.locator('.ownerDrawer').waitFor()
    await check('drawer')
    await page.keyboard.press('Escape')
    await page.locator('.ownerDrawer').waitFor({state:'hidden'})
    assert.equal(await page.locator('#retail input[name=name]').inputValue(),'Edited')
   }
   await page.goto('https://printflix.in/merchant/offline')
   await page.locator('.walkDrawer summary').click()
   const sale=page.locator('#counterWalkin')
   await sale.locator('[name=pages]').fill('3')
   await sale.locator('[name=copies]').fill('2')
   await sale.locator('[name=sides]').selectOption('double')
   await sale.locator('[name=method]').selectOption('unpaid')
   assert.match(await sale.locator('output').textContent(),/6 sides · 4 sheets · ₹12/)
   await check('xerox')
   await page.goto('https://printflix.in/shop/campus')
   await page.locator('.pressStart').waitFor()
   await page.waitForTimeout(400)
   await check('upload')
   await page.keyboard.press('Tab')
   assert.ok(await page.locator(':focus-visible').count())
   const file={name:'sample.png',mimeType:'image/png',buffer:fs.readFileSync('public/icon-192.png')}
   await page.locator('[data-documents="0"]').setInputFiles(file)
   await page.locator('.pressPreview canvas').first().waitFor()
   await page.locator('[data-act="doc:add"]').click()
   await page.locator('[data-documents="1"]').setInputFiles(file)
   await page.locator('.pressPreview canvas').nth(1).waitFor()
   await check('preview')
   await page.locator('[data-act="layout:1:slots-2"]').click()
   await page.locator('[data-pgroup="1"] .layoutChecks [data-group-key=autoFit]').uncheck()
   await page.locator('[data-pgroup="1"] .layoutChecks [data-doc=mark]').check()
   assert.equal(await page.locator('.layoutChecks [data-doc=mark]:checked').count(),2)
   await check('layout')
   await page.locator('[data-act="doc:review"]').click()
   await page.locator('[data-doc=consent]').check()
   assert.equal(await page.locator('[data-act="doc:send"]').isEnabled(),true)
   await page.keyboard.press('Tab')
   assert.equal(await page.locator('[data-act="doc:send"]:focus-visible').count(),1)
   await page.waitForTimeout(240)
   const cta=await page.locator('[data-act="doc:send"]').evaluate(el=>{
    const bar=el.closest('.pfDocPay'),rect=el.getBoundingClientRect(),style=getComputedStyle(el)
    const lum=rgb=>rgb.match(/\d+/g).map(v=>v/255).reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0)
    const [dark,light]=[lum(style.color),lum(style.backgroundColor)].sort((a,b)=>a-b)
    return {ratio:(light+.05)/(dark+.05),target:Math.min(rect.width,rect.height),sticky:getComputedStyle(bar).position,
     visible:rect.top>=0&&rect.bottom<=innerHeight&&el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)),
     motion:getComputedStyle(bar).animationName}
   })
   console.log('F-E1',width,JSON.stringify(cta))
   assert.ok(cta.ratio>=4.5&&cta.target>=24&&cta.visible)
   assert.equal(cta.sticky,'sticky')
   if(width===375)assert.equal(cta.motion,'none')
   await check('cart')
   console.log(width,await page.evaluate(()=>window.localPerf))
   await page.goBack()
   await page.locator('.pressPreview canvas').nth(1).waitFor()
   await page.goForward()
   await page.locator('[data-doc=consent]').waitFor()
   assert.equal(await page.locator('[data-doc=consent]').isChecked(),false)
   assert.equal(await page.locator('[data-doc=mark]').isChecked(),true)
   assert.ok(await page.locator('[data-act="doc:send"]').isDisabled())
   await page.locator('[data-act="doc:edit"]').click()
   await page.locator('.pressPreview canvas').nth(1).waitFor()
   assert.equal(await page.locator('.pressPreview canvas').count(),2)
   assert.deepEqual(errors,[])
   console.log('Passed',width)
  }catch(err){console.log(width,errors,(await page.locator('main').innerText()).slice(0,165));throw err}
  await page.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.log(e.stack.slice(0,550));process.exitCode=1})
