import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import worker from '../pages-release.mjs'
import pilot from '../ops/pilot-edge.mjs'
import base from '../ops/plan-catalog.cjs'
import quote from '../ops/plan-quote.cjs'
const site='https://printflix.in'
const env={PF_OFFERS:'yes',PF_SECURITY:'enforce',PF_STRICT_REPORT:'yes',TURNSTILE_SITEKEY:'fixture',PF_PUBLIC_KEY:'fixture',PRINTFLIX:{fetch:async()=>Response.json({shops:[]})}}
const get=path=>worker.fetch(new Request(site+path),env,{})
const tiers=structuredClone(base.snapshot).map(t=>({...t,rewardMonthly:123,rewardYearly:456}))
const offered={version:'K2',tiers,pass:2900}
const id='00000000-0000-0000-0000-000000000123',log=[]
globalThis.fetch=async(url,opts)=>{
 const p=new URL(url).pathname
 if(p.endsWith('/pf_offers'))return Response.json(offered)
 if(p.endsWith('/pf_file_retention')){
  const {op,removed}=JSON.parse(opts.body)
  log.push(op)
  if(op==='due')return Response.json([id])
  if(op==='ack'){assert.deepEqual(removed,[id]);return Response.json({})}
 }
 throw Error('Outside fixture')
}
const home=await get('/'),csp=home.headers.get('content-security-policy'),html=await home.text()
assert.ok(html.includes('initialHero')&&html.includes('searchIntro')&&html.includes('Retry'))
assert.equal(html.match(/<h1>/g).length,1)
assert.ok(csp.includes('https://challenges.cloudflare.com')&&!csp.includes('cloudflareinsights')&&!csp.includes('unsafe-eval'))
assert.ok(home.headers.get('content-security-policy-report-only'))
const asset=html.match(/"(\/static\/[a-f0-9]+\/icons\.js)"/)[1]
for(const monthly of [39900,40000,39900]){
 tiers[1].monthly=monthly
 const icons=await get(asset),window={}
 assert.equal(icons.status,200)
 assert.match(icons.headers.get('cache-control'),/no-store/)
 runInNewContext(await icons.text(),{window})
 const {catalog,publishedCatalog}=window.pfBoot
 assert.equal(quote(publishedCatalog,catalog,{plan:'magenta',cycle:'monthly'}).total,monthly)
 assert.equal(publishedCatalog.commissionRule.rewards.magenta.monthlyPaise,123)
 const seo=await (await get('/plans')).text()
 assert.ok(seo.includes('"price":"'+monthly/100+'"'))
}
assert.equal(base.snapshot[1].monthly,39900)
tiers[0].visible=false
offered.trialDays=28
const changed=base.applyOffers({catalog:base.catalog,publishedCatalog:base.publishedCatalog},offered)
assert.equal(quote(changed.publishedCatalog,changed.catalog,{plan:'cyan',cycle:'monthly'}),null)
assert.equal(quote(changed.publishedCatalog,changed.catalog,{plan:'key',cycle:'monthly'}).trialDays,28)
assert.ok((await (await get('/plans')).text()).includes('28 days free on Key'))
const mock=globalThis.fetch
globalThis.fetch=async()=>Response.json({}, {status:503})
assert.equal((await get('/plans')).status,503)
const fallback=await (await get('/icons.js')).text()
assert.ok(fallback.length>100&&fallback.includes('unavailable:true')&&!fallback.includes('monthlyPaise'))
globalThis.fetch=mock
const sweep={PF_PUBLIC_KEY:'x',PF_RELAY:'fixture',PF_RETENTION:'yes',PRINT_DOCS:{delete:async keys=>{
 assert.equal(keys.length,2)
 assert.ok(keys[0].startsWith('temporary/')&&keys[1].startsWith('in-flight/'))
 log.push('remove')
}}}
await pilot.scheduled({},sweep)
assert.deepEqual(log,['due','remove','ack'])
log.length=0
sweep.PRINT_DOCS.delete=async()=>{throw Error('outage')}
await assert.rejects(pilot.scheduled({},sweep))
assert.deepEqual(log,['due'])
let visible=false, erased=false
globalThis.fetch=async(url,opts)=>{
 const b=JSON.parse(opts.body)
 if(url.endsWith('/pf_catalog_photo'))return Response.json(visible)
 assert.ok(url.endsWith('/pf_file_retention'))
 if(b.op==='terminal')return Response.json(erased?{}:{object:id})
 if(b.op==='ack'){assert.deepEqual(b.removed,[id]);erased=true;return Response.json({})}
 assert.equal(b.op,'status')
 return Response.json({removed:erased})
}
const routes={PF_RETENTION:'yes',PF_RELAY:'fixture',PF_PUBLIC_KEY:'fixture',PF_SUPPLY_PHOTOS:'yes',
 RETAIL_IMAGES:{get:async key=>{assert.equal(key,'wholesale/'+id);return {body:'fixture'}}},
 PRINTFLIX:{fetch:async()=>Response.json({state:'COUNTER_READY',documentMode:'UPLOADED'},{headers:{'X-PF-Object':id}})},
 PRINT_DOCS:{delete:async keys=>{assert.equal(erased,false);assert.equal(keys.length,2)}}
}
for(visible of [false,true,false]){
 const res=await worker.fetch(new Request(site+'/api/supplyPhoto?id='+id),routes,{})
 assert.equal(res.status,visible?200:404)
}
for(let i=0;i<2;i++){
 const req=new Request(site+'/api/counterTrack',{method:'POST',headers:{Origin:site,'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify({tracking:id,erase:'confirm'})})
 const response=await worker.fetch(req,routes,{})
 assert.equal(response.status,200)
 assert.equal(response.headers.has('X-PF-Object'),false)
 assert.equal((await response.json()).files.removed,true)
}
console.log('V9 local edge shell, CSP, versioned quote, SEO, rewards, expiry and failed cleanup passed')
