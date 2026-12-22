import assert from 'node:assert/strict'
import worker from '../pages-release.mjs'
const base='https://printflix.in'
const env={PRINTFLIX:{fetch:async req=>{
 assert.equal(new URL(req.url).origin,'https://printflix.pages.dev')
 assert.equal(req.headers.get('origin'),'https://printflix.pages.dev')
 return Response.json({shops:[{id:'demo',name:'A <B> & $&',address:'Test',pin:'123456',bw:200,color:1000}]})
}}}
const get=(path,init)=>worker.fetch(new Request(base+path,init),env,{})
for(const host of [base,'https://www.printflix.in','https://printflix.pages.dev']){
 for(const method of ['GET','HEAD']){
  const res=await worker.fetch(new Request(host+'/LaNdEr/?old=parked',{method}),env)
  assert.equal(res.status,302)
  assert.equal(res.headers.get('location'),(host.endsWith('.dev')?host:base)+'/shops')
  assert.equal(res.headers.get('cache-control'),'no-store')
  const landing=await worker.fetch(new Request(res.headers.get('location')),env)
  assert.equal(landing.status,200)
  assert.match(await landing.text(),/rel="canonical" href="https:\/\/printflix\.in\/"/)
 }
}
assert.equal((await get('/lander',{method:'POST'})).status,405)
assert.equal((await worker.fetch(new Request('https://preview.invalid/lander'),env)).status,404)
const map=await (await get('/sitemap.xml')).text()
const urls=[...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
assert(urls.includes(base+'/s/demo')&&urls.length>20)
for(const url of urls){
 const r=await get(new URL(url).pathname)
 assert.equal(r.status,200)
 assert(!r.headers.has('X-Robots-Tag'))
 const html=await r.text()
 assert(html.includes('rel="canonical" href="'+url+'"')&&html.includes('<h1>')&&!html.includes('<B>'))
 const schema=JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1])
 if(url.endsWith('/help')){
  const faq=schema['@graph'].find(item=>item['@type']==='FAQPage')
  assert(faq.mainEntity.length>=5&&faq.mainEntity.every(q=>html.includes(q.name)&&html.includes(q.acceptedAnswer.text)))
 }
}
for(const p of ['/merchant','/admin','/orders','/login','/track/private']){
 assert(!urls.includes(base+p))
 assert.equal((await get(p)).headers.get('X-Robots-Tag'),'noindex')
}
assert.equal((await get('/s/nope')).status,404)
assert.equal((await get('/api/state',{method:'POST',headers:{Origin:'https://invalid.test'}})).status,403)
assert.equal((await get('/api/state',{method:'POST',headers:{Origin:base},body:'{}'})).status,200)
assert.equal((await worker.fetch(new Request('https://www.printflix.in/partners?x=1'),env)).headers.get('location'),base+'/partners?x=1')
console.log('Passed',urls.length,'URLs, schema, privacy, origin and redirect checks')

const quotes=await (await get('/printing-cost-calculator')).text()
assert(quotes.includes('₹20')&&quotes.includes('href="/s/demo"')&&!quotes.includes('<B>'))
assert.equal(new Set(urls).size,urls.length)
const shopPage=await (await get('/shop/demo?ref=scan')).text()
assert(shopPage.includes('rel="canonical" href="'+base+'/s/demo"'))
assert(shopPage.includes('₹2')&&shopPage.includes('₹10')&&!shopPage.includes('?ref=scan'))
const robots=await (await get('/robots.txt')).text()
for(const directive of ['User-agent: OAI-SearchBot','Disallow: /track','Disallow: /merchant','Sitemap: '+base+'/sitemap.xml'])assert(robots.includes(directive))
const denied=await worker.fetch(new Request(base+'/sitemap.xml'),{PRINTFLIX:{fetch:()=>new Response(null,{status:503})}})
assert.equal(denied.status,503)
const noPrivate=await worker.fetch(new Request(base+'/printing-cost-calculator',{headers:{Cookie:'private=fixture',Authorization:'Bearer fixture'}}),{PRINTFLIX:{fetch:req=>{
 assert(!req.headers.has('Authorization')&&!req.headers.has('Cookie'))
 return Response.json({shops:[{id:'not-valid!',bw:1,color:1,name:'private'}, {id:'ok',name:'</script><img src=x>',address:'<b>Street</b>',pin:'123456',bw:123,color:1000}]})
}}})
const safe=await noPrivate.text()
assert(!safe.includes('not-valid!')&&!safe.includes('<img src=x>')&&safe.includes('₹12.3'))
console.log('Passed public calculator, alias, privacy and sitemap failure checks')
