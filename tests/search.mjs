import assert from 'node:assert/strict'
import worker from '../pages-release.mjs'
const base='https://printflix.in'
const env={PRINTFLIX:{fetch:async req=>{
 assert.equal(new URL(req.url).origin,'https://printflix.pages.dev')
 assert.equal(req.headers.get('origin'),'https://printflix.pages.dev')
 if(req.url.endsWith('/v1/public/shops/nope'))return new Response(null,{status:404})
 if(req.url.endsWith('/v1/public/shops/qr-only'))return Response.json({id:'qr-only'})
 return Response.json({shops:[{id:'demo',name:'A <B> & $&',address:'Test',pin:'123456',bw:200,color:1000}]})
}}}
const get=(path,init)=>worker.fetch(new Request(base+path,init),env,{})
assert.equal((await get('/lander?old=parked')).headers.get('location'),base+'/')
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
const unlisted=await get('/s/qr-only')
assert.equal(unlisted.status,200)
assert.equal(unlisted.headers.get('x-robots-tag'),'noindex')
assert(!urls.includes(base+'/s/qr-only'))
const clip=await get('/counter-setup.mp4',{headers:{Range:'bytes=0-15'}})
assert.equal(clip.status,206)
assert.equal((await clip.arrayBuffer()).byteLength,16)
assert.equal((await get('/api/state',{method:'POST',headers:{Origin:'https://invalid.test'}})).status,403)
assert.equal((await get('/api/state',{method:'POST',headers:{Origin:base},body:'{}'})).status,200)
assert.equal((await worker.fetch(new Request('https://www.printflix.in/partners?x=1'),env)).headers.get('location'),base+'/partners?x=1')
console.log('Passed',urls.length,'URLs, schema, privacy, origin and redirect checks')

// A failed directory lookup must not prevent a QR visitor loading the app.
// Only verified public listings may be indexed.
const fallback=await worker.fetch(new Request(base+'/s/demo'),{PRINTFLIX:{fetch:async()=>new Response('',{status:503})}},{})
assert.equal(fallback.status,200)
assert.equal(fallback.headers.get('x-robots-tag'),'noindex')
assert.match(await fallback.text(),/bootShop/)

for(const [path,type] of [['favicon.ico','image/x-icon'],['manifest.webmanifest','application/manifest+json'],['logo.svg','image/svg+xml'],...[48,96,180,192,512].map(n=>['icon-'+n+'.png','image/png'])]){
 const r=await worker.fetch(new Request(base+'/'+path,{headers:{'User-Agent':'Googlebot-Image/1.0'}}),{})
 assert.equal(r.status,200)
 assert.equal(r.headers.get('content-type'),type)
 assert.equal(r.headers.get('x-robots-tag'),null)
 const bytes=Buffer.from(await r.arrayBuffer())
 if(path.endsWith('.png'))assert.equal(bytes.readUInt32BE(16),parseInt(path.slice(5)))
 if(path.endsWith('.ico'))assert.equal(bytes.readUInt16LE(2),1)
 if(path.endsWith('manifest'))assert.equal(JSON.parse(bytes.toString()).icons.length,2)
}
