// Closed local transport. Exercise the built HQ and the SQL RPC with a synthetic authenticated role.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {PGlite}=require('@electric-sql/pglite'),{chromium}=require('playwright-core')
const db=new PGlite(),env={PF_PUBLIC_KEY:'fixture',PF_RELAY:'c'.repeat(64)}
let browser,fail=false,summary
async function run(){
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;")
 for(const name of fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'))
 if(process.argv.includes('--sql')){
  for(const name of fs.readdirSync('tests').filter(n=>n.endsWith('.sql')).sort()){
   await db.exec(fs.readFileSync('tests/'+name,'utf8'))
   console.log(name,'passed')
  }
  console.warn('F-P02 records observed queue behavior. Short-first acceptance is still open.')
 }
 const seed=fs.readFileSync('tests/bundle-c.sql','utf8').split('set local role anon;')
 assert.equal(seed.length,2)
 await db.exec(seed[0])
 await db.exec("set local timezone='Asia/Kolkata'")
 await db.exec("update printflix.counter_requests set cash_received_at=null where order_id=(select order_id from printflix.counter_requests limit 1);update printflix.orders set state='COUNTER_COLLECTED' where id=(select order_id from printflix.counter_requests where cash_received_at is not null limit 1)")
 const [control]=(await db.query(`select current_date::text as day,count(*)::int as orders,
  count(*) filter(where state='COUNTER_COLLECTED')::int as collected,
  sum((quote->>'totalPages')::int)::int as requested,sum((quote->>'totalPaise')::int)::int as booked,
  sum((quote->>'totalPaise')::int) filter(where cash_received_at::date=current_date)::int as received
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id where o.created_at::date=current_date`)).rows
 assert.deepEqual({...control,day:null},{day:null,orders:27,collected:1,requested:108,booked:10125,received:9750})
 await db.exec("set local role authenticated;set local \"request.jwt.claim.sub\"='30000000-0000-0000-0000-000000000001';set local \"test.aal\"='aal2';select public.pf_team(repeat('c',64),'accept');")
 globalThis.fetch=async(url,opt)=>{
  assert.equal(new URL(url).pathname,'/rest/v1/rpc/pf_insights')
  if(fail)return Response.json({message:'fixture outage'},{status:503})
  const {proof,b}=JSON.parse(opt.body)
  const [{payload}]=(await db.query('select public.pf_insights($1,$2::jsonb) as payload',[proof,JSON.stringify(b)])).rows
  return Response.json(payload)
 }
 const edge=(await import('../pages-release.mjs')).default
 browser=await chromium.launch({channel:'msedge',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:940},serviceWorkers:'block'})
 page.setDefaultTimeout(5000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url())
  if(url.origin!=='https://hq.printflix.in')return r.abort()
  const post=req.method()==='POST'
  const res=await edge.fetch(new Request(url,post?{method:'POST',headers:{...req.headers(),cookie:'__Host-pfHQ=fixture'},body:req.postData()}:{}),env,{})
  if(post&&res.ok&&req.postDataJSON().b?.tab==='summary')summary=await res.clone().json()
  return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
 })
 await page.goto('https://hq.printflix.in/login')
 await page.locator('.cring b').waitFor()
 await page.locator('[data-days="1"]').focus()
 await page.keyboard.press('Enter')
 await page.locator('[data-receipts]:only-child').waitFor()
 const today=summary.days.at(-1)
 for(const key of Object.keys(control))assert.equal(today[key],control[key],key)
 assert.equal(today.upi,200)
 assert.equal(today.sides??null,null)
 assert.equal(await page.locator('.cring b').innerText(),'27')
 assert.deepEqual((await page.locator('.cmetric strong').allInnerTexts()).slice(0,8),['27','26','1','₹101.25','₹97.50','₹0.00','₹2.00','0'])
 await page.getByText(/Requested 108 sides.*no confirmation readings/).first().waitFor()
 if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/f-hq.png'})
 await page.locator('[data-receipts]').click()
 assert.match(await page.locator('dialog').innerText(),/₹97\.50/)
 await page.keyboard.press('Escape')
 await page.locator('dialog').waitFor({state:'hidden'})
 for(const key of ['from','to'])await page.locator('.cfilters [name='+key+']').fill('2026-01-01')
 await page.locator('[data-apply]').click()
 await page.getByText(/No matching orders/).waitFor()
 assert.equal(await page.locator('.cring').count(),0)
 fail=true
 await page.locator('[data-apply]').click()
 const retry=page.getByRole('button',{name:'Retry',exact:true})
 await retry.waitFor()
 assert.equal(await page.locator('.ctiles').count(),0)
 fail=false
 await retry.click()
 await page.getByText(/No matching orders/).waitFor()
 await page.locator('[data-days="1"]').click()
 await page.locator('.cring b').waitFor()
 await page.setViewportSize({width:375,height:812})
 await page.locator('.cfold summary').click()
 await page.evaluate(()=>window.scrollTo(0,0))
 if(process.env.PF_CAPTURE)await page.screenshot({path:process.env.PF_CAPTURE+'/f-hq-mobile.png'})
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.evaluate(()=>window.scrollTo(0,550))
 await page.waitForFunction(()=>scrollY>400)
 await page.waitForFunction(()=>Math.abs(document.querySelector('.shell>aside').getBoundingClientRect().top-document.querySelector('body>header').getBoundingClientRect().bottom)<2,null,{timeout:2500}).catch(()=>console.log('Sticky geometry pending'))
 const pinned=await page.locator('.shell>aside').evaluate(el=>{
  const box=el.getBoundingClientRect()
  const bar=document.querySelector('body>header').getBoundingClientRect()
  return bar.top===0&&Math.abs(box.top-bar.bottom)<2&&box.bottom<=innerHeight&&el.contains(document.elementFromPoint(box.left+20,box.top+20))
 })
 if(!pinned)console.log(await page.evaluate(()=>[...document.querySelectorAll('body>header,.shell>aside')].map(el=>[el.getBoundingClientRect().top,el.getBoundingClientRect().bottom,getComputedStyle(el).position,getComputedStyle(el).top])))
 assert.ok(pinned,'HQ navigation must remain reachable after scrolling')
 console.log('F-E3 PASS sticky HQ module navigation, brand header visible',await page.locator('body>header').evaluate(el=>el.getBoundingClientRect().bottom>0))
 assert.deepEqual(errors,[])
 await db.exec('rollback')
 console.log('F-C1 PASS DB / Pages / browser, IST filter, receipts, empty, outage, retry')
}
run().catch(e=>{console.error(e.message.slice(0,350),e.stack?.split('\n').find(s=>s.includes('f-hq.cjs')));process.exitCode=1})
 .finally(async()=>{await browser?.close();await db.close()})
