import assert from 'node:assert/strict'
import fs from 'node:fs'
import worker from '../pages-release.mjs'
const base='https://printflix.in'
const hours=Array.from({length:7},(_,i)=>({from:'09:00',to:'20:00',closed:i===0}))
const env={PRINTFLIX:{fetch:async req=>{
 assert.equal(new URL(req.url).origin,'https://printflix.pages.dev')
 assert.equal(req.headers.get('origin')||req.url.includes('/v1/agents/')||!req.headers.has('origin'),req.url.includes('/v1/agents/')||!req.headers.has('origin')?true:'https://printflix.pages.dev')
 if(req.url.endsWith('/v1/public/shops/nope'))return new Response(null,{status:404})
 if(req.url.endsWith('/v1/public/shops/qr-only'))return Response.json({id:'qr-only'})
 if(req.url.endsWith('/v1/public/shops/demo'))return Response.json({id:'demo',name:'A <B> & $&',address:'Test',pin:'123456',bw:200,color:1000,lat:23.19,lon:72.60,hours,notice:'Counter pickup only',products:[{name:'Spiral Binding',price:3000}],ordering:{payAtShop:true,eta:5,colour:true,duplex:false,maxPages:100,maxPaise:50000,expiryMinutes:60}})
 if(req.url.endsWith('/v1/agents/heartbeat'))return Response.json({ok:true})
 if(req.url.endsWith('/icons.js'))return new Response('window.icons={}',{headers:{'Content-Type':'text/javascript'}})
 return Response.json({shops:[{id:'demo',name:'A <B> & $&',address:'Test',pin:'123456',bw:200,color:1000,lat:23.19,lon:72.60,online:true,colour:true}]})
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
 const title=html.match(/<title>(.*?)<\/title>/)[1]
 assert(!title.includes('PrintFlix | PrintFlix'),`Duplicated brand in title on ${url}: ${title}`)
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

// Static robots.txt and sitemap.xml must point to printflix.in, never pages.dev.
const staticRobots=fs.readFileSync('public/robots.txt','utf8')
const staticSitemap=fs.readFileSync('public/sitemap.xml','utf8')
assert(staticRobots.includes('Sitemap: https://printflix.in/sitemap.xml')&&!staticRobots.includes('pages.dev'))
assert(staticSitemap.includes('<loc>https://printflix.in/</loc>')&&!staticSitemap.includes('pages.dev'))

// Server-rendered content checks (/plans, /for-shops, /about, /s/<shop>).
const plansHtml=await (await get('/plans')).text()
for(const expected of ['Day Pass','₹29','Cyan','₹99','Magenta','₹499','Yellow','₹1,199','Key (Black)','₹1,999','1,500','6,000','₹149','₹99','Billing paused']){
 assert(plansHtml.includes(expected),'Missing on /plans: '+expected)
}
const forShopsHtml=await (await get('/for-shops')).text()
for(const expected of ['From a QR scan to pickup','64-bit Windows PC','HP Smart Tank 580','Setup steps','press.svg','printer.webp','counter-setup.mp4','Shop owner FAQ','What is PrintFlix?','Can I buy supplies?']){
 assert(forShopsHtml.includes(expected),'Missing on /for-shops: '+expected)
}
const aboutHtml=await (await get('/about')).text()
assert(!aboutHtml.includes('<title>About PrintFlix | PrintFlix</title>'))
for(const expected of ['Heer Dipakkumar','382421','printflix1036@gmail.com','+91 9537442568']){
 assert(aboutHtml.includes(expected),'Missing on /about: '+expected)
}
const shopHtml=await (await get('/s/demo')).text()
for(const expected of ['₹2 per side','₹10 per side','Monday: 09:00 – 20:00 IST','Sunday: Closed','Test · 123456','openstreetmap.org','Spiral Binding','Pay at Shop']){
 assert(shopHtml.includes(expected),'Missing on /s/demo: '+expected)
}
const webp=await get('/printer.webp',{headers:{'User-Agent':'Googlebot-Image/1.0'}})
assert.equal(webp.status,200)
assert.equal(webp.headers.get('content-type'),'image/webp')
assert.equal(webp.headers.get('x-robots-tag'),null)

// Sitemap lastmod must come only from real update times.
assert.match(map,/<loc>https:\/\/printflix\.in\/plans<\/loc><lastmod>\d{4}-\d{2}-\d{2}T/)
assert.match(map,/<loc>https:\/\/printflix\.in\/s\/demo<\/loc><\/url>/)
assert.match(map,/<loc>https:\/\/printflix\.in\/<\/loc><\/url>/)
const timedEnv={PRINTFLIX:{fetch:async()=>Response.json({shops:[{id:'timed-shop',name:'Timed Shop',address:'Area',pin:'382001',bw:200,color:1000,updatedAt:'2026-12-24T10:00:00Z'}]})}}
const timedMap=await (await worker.fetch(new Request(base+'/sitemap.xml'),timedEnv,{})).text()
assert.match(timedMap,/<loc>https:\/\/printflix\.in\/s\/timed-shop<\/loc><lastmod>2026-12-24T10:00:00Z<\/lastmod>/)
assert.match(timedMap,/<loc>https:\/\/printflix\.in\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}T/)

// Edge directory cache resilience + /sitemap.xml never returns 503.
const store=new Map()
globalThis.caches={default:{match:async req=>store.get(req.url)?.clone()||null,put:async(req,res)=>{store.set(req.url,res.clone())}}}
try{
 const coldFailEnv={PRINTFLIX:{fetch:async()=>new Response('',{status:503})}}
 const coldMapRes=await worker.fetch(new Request(base+'/sitemap.xml'),coldFailEnv,{})
 assert.equal(coldMapRes.status,200)
 const coldMapXml=await coldMapRes.text()
 assert(coldMapXml.includes('<loc>https://printflix.in/plans</loc>'))

 // Warm edge cache with working backend.
 const warmEnv={PRINTFLIX:{fetch:async req=>{
  if(req.url.endsWith('/v1/public/shops/cached-shop'))return Response.json({id:'cached-shop',name:'Cached Shop',address:'Navrangpura',pin:'380009',bw:150,color:800,hours})
  return Response.json({shops:[{id:'cached-shop',name:'Cached Shop',address:'Navrangpura',pin:'380009',bw:150,color:800,online:true,colour:true}]})
 }}}
 const warmHome=await (await worker.fetch(new Request(base+'/'),warmEnv,{})).text()
 assert(warmHome.includes('/s/cached-shop'))

 // Simulate failing/slow backend after cache is warm: homepage & sitemap still serve cached shops!
 const slowHome=await (await worker.fetch(new Request(base+'/'),coldFailEnv,{waitUntil(){}})).text()
 assert(slowHome.includes('/s/cached-shop'),'Homepage lost shop links on slow/failing backend')
 const slowMapRes=await worker.fetch(new Request(base+'/sitemap.xml'),coldFailEnv,{waitUntil(){}})
 assert.equal(slowMapRes.status,200)
 assert((await slowMapRes.text()).includes('https://printflix.in/s/cached-shop'))
}finally{delete globalThis.caches}

// pages.dev 301 redirects for public pages without breaking service binding or Windows agent.
for(const [from,to] of [
 ['https://printflix.pages.dev/','https://printflix.in/'],
 ['https://printflix.pages.dev/plans?x=1','https://printflix.in/plans?x=1'],
 ['https://printflix.pages.dev/for-shops/','https://printflix.in/for-shops'],
 ['https://printflix.pages.dev/s/demo','https://printflix.in/s/demo'],
 ['https://printflix.pages.dev/shop/demo','https://printflix.in/s/demo'],
 ['https://printflix.pages.dev/lander','https://printflix.in/'],
 ['https://printflix.pages.dev/sitemap.xml','https://printflix.in/sitemap.xml'],
 ['https://printflix.pages.dev/download','https://printflix.in/download']
]){
 const r=await worker.fetch(new Request(from),env,{})
 assert.equal(r.status,301,`Expected 301 for ${from}, got ${r.status}`)
 assert.equal(r.headers.get('location'),to)
}
for(const [url,init] of [
 ['https://printflix.pages.dev/updates/windows.json',undefined],
 ['https://printflix.pages.dev/download/PrintFlixSetup.exe',undefined],
 ['https://printflix.pages.dev/api/state',{method:'POST',headers:{Origin:'https://printflix.pages.dev'},body:'{}'}],
 ['https://printflix.pages.dev/v1/agents/heartbeat',{method:'POST',headers:{'X-InkOra':'agent',Authorization:'Bearer '+'a'.repeat(76)},body:'{}'}],
 ['https://printflix.pages.dev/v1/public/shops/demo',undefined],
 ['https://printflix.pages.dev/icons.js',undefined],
 ['https://printflix.pages.dev/robots.txt',undefined]
]){
 const r=await worker.fetch(new Request(url,init),env,{})
 assert.equal(r.status,200,`Expected 200 (no redirect) for ${url}, got ${r.status}`)
}

// A failed directory lookup must not prevent a QR visitor loading the app.
// Only verified public listings may be indexed.
const fallback=await worker.fetch(new Request(base+'/s/demo'),{PRINTFLIX:{fetch:async()=>new Response('',{status:503})}},{})
assert.equal(fallback.status,200)
assert.equal(fallback.headers.get('x-robots-tag'),'noindex')
assert.match(await fallback.text(),/bootShop/)

// P1: Structured data validation across page types.
{
 const parseGraph=html=>JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1])['@graph']
 const homeHtml=await (await get('/')).text()
 const homeGraph=parseGraph(homeHtml)
 const org=homeGraph.find(n=>n['@type']==='Organization')
 assert.equal(org.alternateName,'PrintFlix India')
 assert.equal(org.logo?.['@type'],'ImageObject')
 assert.equal(org.logo?.url,base+'/icon-512.png')
 assert.equal(org.logo?.width,512)
 assert.equal(org.logo?.height,512)
 assert(homeHtml.includes('href="/icon-48.png"')&&homeHtml.includes('href="/icon-192.png"'))
 assert.equal(org.contactPoint.email,'printflix1036@gmail.com')
 assert.equal(org.contactPoint.telephone,'+91-9537442568')
 assert.equal('sameAs' in org,false,'Organization must not emit unverified sameAs links')
 assert.equal(homeGraph.some(n=>n['@type']==='BreadcrumbList'),false)

 for(const innerPath of ['/plans','/for-shops','/about','/help','/s/demo','/guides/print-from-phone','/compare/whatsapp-printing-vs-printflix']){
  const innerHtml=await (await get(innerPath)).text()
  const crumbs=parseGraph(innerHtml).find(n=>n['@type']==='BreadcrumbList')
  assert(crumbs&&crumbs.itemListElement.length>=2,'Missing BreadcrumbList on '+innerPath)
  assert(innerHtml.includes('aria-label="Breadcrumb"'),'Missing visible breadcrumb nav on '+innerPath)
  for(const item of crumbs.itemListElement){
   const htmlName=item.name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
   assert(innerHtml.includes(htmlName)||innerHtml.includes(item.name),'Missing breadcrumb item text: '+item.name+' on '+innerPath)
  }
 }

 for(const appPath of ['/for-shops','/plans']){
  const g=parseGraph(await (await get(appPath)).text())
  const sw=g.find(n=>n['@type']==='SoftwareApplication')
  assert(sw&&Array.isArray(sw.offers)&&sw.offers.length===5,'Missing SoftwareApplication offers on '+appPath)
  assert.deepEqual(sw.offers.map(o=>o.price),['99','499','1199','1999','29'])
 }

 const shopGraph=parseGraph(shopHtml)
 const biz=shopGraph.find(n=>n['@type']==='LocalBusiness')
 assert(biz,'Missing LocalBusiness on /s/demo')
 assert.equal(biz.geo.latitude,23.19)
 assert.equal(biz.geo.longitude,72.6)
 assert.equal(biz.openingHoursSpecification.length,6)
 assert.equal(biz.openingHoursSpecification.some(d=>d.dayOfWeek==='Sunday'),false)
 assert.equal(biz.priceRange,'₹2–₹10 per A4 side')
 assert.equal(biz.makesOffer.length,2)
 assert.equal('telephone' in biz,false,'Shop LocalBusiness must not invent telephone')
}

// P1: City gating + Guides + Comparisons + pages.dev 301s.
{
 const gnrShop={id:'a2-statinary',name:'A2 sTATINARY',address:'f 402, Sargsan, Gujarat',pin:'382421',bw:200,color:1000,lat:23.194894,lon:72.605441,hours,online:true,colour:true,ordering:{payAtShop:true,eta:1,mono:true,colour:true,duplex:false}}
 const gnrEnv={PRINTFLIX:{fetch:async req=>req.url.endsWith('/v1/public/shops/a2-statinary')?Response.json(gnrShop):Response.json({shops:[gnrShop]})}}
 const gnrRes=await worker.fetch(new Request(base+'/print-shops/gandhinagar'),gnrEnv,{})
 assert.equal(gnrRes.status,200)
 const gnrHtml=await gnrRes.text()
 assert(gnrHtml.includes('/s/a2-statinary')&&gnrHtml.includes('<header>')&&gnrHtml.includes('<footer>')&&gnrHtml.includes('Updated 2026-12-25'))
 assert.equal(/\/(?:icons|jsqr|app)\.js/.test(gnrHtml),false)
 const amdMiss=await worker.fetch(new Request(base+'/print-shops/ahmedabad'),gnrEnv,{})
 assert.equal(amdMiss.status,404)
 assert.equal(amdMiss.headers.get('x-robots-tag'),'noindex')
 const gnrMap=await (await worker.fetch(new Request(base+'/sitemap.xml'),gnrEnv,{})).text()
 assert(gnrMap.includes(base+'/print-shops/gandhinagar')&&!gnrMap.includes(base+'/print-shops/ahmedabad'))

 const gnrRedirect=await worker.fetch(new Request('https://printflix.pages.dev/print-shops/gandhinagar'),gnrEnv,{})
 assert.equal(gnrRedirect.status,301)
 assert.equal(gnrRedirect.headers.get('location'),base+'/print-shops/gandhinagar')

 const amdShop={id:'nav-print',name:'Navrang Print',address:'Navrangpura, Ahmedabad',pin:'380009',bw:150,color:800,lat:23.03,lon:72.56,online:true,colour:true}
 const amdEnv={PRINTFLIX:{fetch:async req=>req.url.endsWith('/v1/public/shops/nav-print')?Response.json(amdShop):Response.json({shops:[amdShop]})}}
 assert.equal((await worker.fetch(new Request(base+'/print-shops/ahmedabad'),amdEnv,{})).status,200)
 assert.equal((await worker.fetch(new Request(base+'/print-shops/gandhinagar'),amdEnv,{})).status,404)
 assert((await (await worker.fetch(new Request(base+'/sitemap.xml'),amdEnv,{})).text()).includes(base+'/print-shops/ahmedabad'))

 const guidePaths=['/guides','/guides/print-from-phone','/guides/college-assignment-printing','/guides/print-shop-qr-ordering']
 const comparePaths=['/compare','/compare/whatsapp-printing-vs-printflix','/compare/print-asap-alternative','/compare/printanywhere-alternative','/compare/printcatalyst-alternative','/compare/qrtoprint-alternative','/compare/qr-se-print-alternative','/compare/printcafe-alternative']
 for(const p of [...guidePaths,...comparePaths]){
  assert(urls.includes(base+p),'Missing from sitemap: '+p)
  const h=await (await get(p)).text()
  assert(h.includes('<header>')&&h.includes('<footer>')&&h.includes('Updated 2026-12-25')&&h.includes('By PrintFlix'))
  assert.equal(/\/(?:icons|jsqr|app)\.js/.test(h),false,'SEO static page should not load app scripts: '+p)
  if(p.startsWith('/compare/')){
   assert(h.includes('not affiliated')&&h.includes('Where is'),'Missing comparison structure on '+p)
   if(p!=='/compare/whatsapp-printing-vs-printflix')assert(h.includes('Checked on 25 Dec 2026')&&h.includes('href="https://'),'Missing cited source on '+p)
  }
 }
 for(const p of ['/guides/print-from-phone','/compare/whatsapp-printing-vs-printflix']){
  const redir=await worker.fetch(new Request('https://printflix.pages.dev'+p),env,{})
  assert.equal(redir.status,301)
  assert.equal(redir.headers.get('location'),base+p)
 }
}

// P2: AI crawlers, /shops.json rate-limit/read-only, /llms.txt, real 404s.
{
 const dynRobots=await (await get('/robots.txt')).text()
 for(const rb of [dynRobots,staticRobots]){
  for(const ua of ['OAI-SearchBot','ChatGPT-User','PerplexityBot','Claude-SearchBot','Claude-User','Googlebot','Bingbot']){
   assert(rb.includes('User-agent: '+ua),'Missing UA '+ua)
  }
  const sections=rb.trim().split(/\n\s*\n(?=User-agent:)/)
  assert.equal(sections.length,8)
  for(const sec of sections)assert(sec.includes('Disallow: /api/')&&sec.includes('Disallow: /merchant'),'Each UA section must repeat private Disallow rules')
 }
 assert(staticSitemap.includes('<loc>https://printflix.in/guides/print-from-phone</loc>')&&staticSitemap.includes('<loc>https://printflix.in/compare/whatsapp-printing-vs-printflix</loc>'))

 const jsonRes=await get('/shops.json',{headers:{'CF-Connecting-IP':'198.51.100.1'}})
 assert.equal(jsonRes.status,200)
 const payload=await jsonRes.json()
 assert.equal(payload.schema,'printflix-public-shops-v1')
 assert.equal(payload.readOnly,true)
 assert.equal(payload.shops[0].rates.bwInr,2)
 assert.equal(payload.shops[0].hours.length,7)
 assert.equal(payload.shops[0].accepting.payAtShop,true)
 const rawJson=JSON.stringify(payload)
 for(const leak of ['mobile','telephone','email','secret','token'])assert.equal(rawJson.includes('"'+leak+'"'),false,'Unexpected field in /shops.json: '+leak)

 assert.equal((await get('/shops.json',{method:'POST'})).status,405)
 for(let i=0;i<60;i++)assert.equal((await get('/shops.json',{headers:{'CF-Connecting-IP':'198.51.100.42'}})).status,200)
 const limited=await get('/shops.json',{headers:{'CF-Connecting-IP':'198.51.100.42'}})
 assert.equal(limited.status,429)
 assert.equal(limited.headers.get('retry-after'),'60')
 assert.equal((await get('/shops.json',{headers:{'CF-Connecting-IP':'198.51.100.43'}})).status,200)

 const llms=await get('/llms.txt')
 assert.equal(llms.status,200)
 const llmsText=await llms.text()
 assert(llmsText.includes('/shops.json')&&llmsText.includes('Pay at Shop'))

 for(const bad of ['/does-not-exist-xyz','/guides/nonexistent','/compare/nonexistent']){
  const miss=await get(bad)
  assert.equal(miss.status,404,'Expected real 404 for '+bad)
  assert.equal(miss.headers.get('x-robots-tag'),'noindex')
 }
 for(const spa of ['/merchant/overview','/orders','/legal/privacy']){
  const okSpa=await get(spa)
  assert.equal(okSpa.status,200,'Known SPA route broken: '+spa)
  assert.equal(okSpa.headers.get('x-robots-tag'),'noindex')
 }
}

for(const [path,type] of [['favicon.ico','image/x-icon'],['manifest.webmanifest','application/manifest+json'],['logo.svg','image/svg+xml'],['printer.webp','image/webp'],...[48,96,180,192,512].map(n=>['icon-'+n+'.png','image/png'])]){
 const r=await worker.fetch(new Request(base+'/'+path,{headers:{'User-Agent':'Googlebot-Image/1.0'}}),{})
 assert.equal(r.status,200)
 assert.equal(r.headers.get('content-type'),type)
 assert.equal(r.headers.get('x-robots-tag'),null)
 const bytes=Buffer.from(await r.arrayBuffer())
 if(path==='printer.webp')assert.deepEqual(bytes,(await import('node:fs')).readFileSync('public/printer.webp'))
 if(path.endsWith('.png'))assert.equal(bytes.readUInt32BE(16),parseInt(path.slice(5)))
 if(path.endsWith('.ico'))assert.equal(bytes.readUInt16LE(2),1)
 if(path.endsWith('manifest'))assert.equal(JSON.parse(bytes.toString()).icons.length,2)
}
console.log('Passed',urls.length,'URLs, P0 SEO, edge cache, lastmod, pages.dev redirects, schema, privacy, origin checks')
