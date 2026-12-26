const primary='https://printflix.in', upstream='https://printflix.pages.dev'
const pages={
 '/':['Find a nearby print shop in India','Compare A4 black and white and colour printing rates, check opening hours and choose a local print shop. At participating shops, upload a PDF and pay at pickup.'],
 '/for-shops':['Print shop software for QR orders and automatic printing in India','Accept PDF orders by QR code, manage the print queue and collect payment at pickup. Connect a compatible Windows printer for approved automatic printing.'],
 '/plans':['Print shop plans and pricing','Compare the ₹29 Day Pass and four PrintFlix plans for your print shop. Check printer and PC limits, automatic printing and planned WhatsApp message allowances.'],
 '/partners':['Refer local print shops to PrintFlix','Introduce print shop owners to PrintFlix, help them set up their counter and apply for the partner programme. Applications are reviewed before approval.','Refer local print shops — Partner programme | PrintFlix'],
 '/download':['Download the PrintFlix Windows agent','Install the Windows agent on your shop PC, pair it from the owner dashboard and check your printer before accepting jobs.','Download the Windows print agent | PrintFlix'],
 '/help':['How to print a PDF and collect your order','Choose a shop or scan its QR code. Check the price and available print options, submit your PDF and keep your private tracking link. Collect your pages when the shop confirms they are ready.'],
 '/about':['About PrintFlix','PrintFlix builds tools for independent print shops in India. Customers can compare local rates and shop owners can manage print requests and pickup.','About PrintFlix — Tools for local print shops in India'],
 '/contact':['Contact PrintFlix support','Contact PrintFlix about shop setup, technical support, data deletion, grievances, supplier enquiries or distribution. Keep pickup codes and private documents out of enquiries.'],
 '/marketplace':['Wholesale stationery marketplace','PrintFlix is developing a wholesale supply service for printing paper, inks, toner and accessories. Ordering is not available yet.'],
 '/cookie-policy':['Cookie policy','Learn how PrintFlix uses cookies and local storage for sign-in, preferences and the order experience.']
}
for(const [key,value] of Object.entries(notices))pages['/'+key]=value
const aliases={'/shops':'/','/about/mission':'/about','/marketplace/paper':'/marketplace','/marketplace/ink':'/marketplace','/marketplace/supplies':'/marketplace'}

for(const [key,value] of Object.entries(noticeAliases))aliases['/'+key]='/'+value
const escHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const escXml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const validShop=id=>/^[a-z0-9-]{1,90}$/.test(id)&&!/^shop-[a-f0-9]{32}$/.test(id)
const formatInr=p=>'₹'+(Number(p)/100).toLocaleString('en-IN',{maximumFractionDigits:2})
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const DIR_CACHE_URL=primary+'/__edge-cache/directory-v1.json'
const SHOP_CACHE_PREFIX=primary+'/__edge-cache/shop-v1/'
const DIR_FRESH_MS=300000
const DIR_MAX_STALE_MS=7*86400000
const memDirCache=new WeakMap()
const memShopCache=new WeakMap()
const DISALLOW_PATHS=['/api/','/v1/','/admin','/merchant','/orders','/track','/login','/register','/partner$','/qr','/updates/','/download/']
const CRAWLER_AGENTS=['*','OAI-SearchBot','ChatGPT-User','PerplexityBot','Claude-SearchBot','Claude-User','Googlebot','Bingbot']

function cacheScope(env){
 return env?.PRINTFLIX||env
}
function edgeCache(){
 return typeof caches!=='undefined'&&caches?.default?caches.default:null
}
function realTimestamp(value){
 if(value==null||value==='')return ''
 const ms=typeof value==='number'?value:Date.parse(String(value))
 if(!Number.isFinite(ms)||ms<=0)return ''
 return new Date(ms).toISOString().replace(/\.\d{3}Z$/,'Z')
}
function shopRealTime(s){
 return realTimestamp(s?.updatedAt||s?.updated_at||s?.modifiedAt||s?.modified_at||s?.lastModified)
}
async function readDirCache(env){
 const scope=cacheScope(env)
 if(scope&&typeof scope==='object'){
  const hit=memDirCache.get(scope)
  if(hit)return hit
 }
 const cache=edgeCache()
 if(!cache)return null
 try{
  const res=await cache.match(new Request(DIR_CACHE_URL))
  if(!res?.ok)return null
  const data=await res.json()
  if(!Array.isArray(data?.shops)||!Number.isFinite(data?.fetchedAt))return null
  if(scope&&typeof scope==='object')memDirCache.set(scope,data)
  return data
 }catch{return null}
}
async function writeDirCache(env,ctx,shops){
 const entry={shops,fetchedAt:Date.now()}
 const scope=cacheScope(env)
 if(scope&&typeof scope==='object')memDirCache.set(scope,entry)
 const cache=edgeCache()
 if(!cache)return
 const put=cache.put(new Request(DIR_CACHE_URL),new Response(JSON.stringify(entry),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=604800'}})).catch(()=>{})
 if(ctx?.waitUntil)ctx.waitUntil(put)
 else await put
}
async function directoryCards(env){
 const r=await env.PRINTFLIX.fetch(new Request(upstream+'/api/state',{method:'POST',headers:{Origin:upstream,'X-InkOra':'1','Content-Type':'application/json'},body:'{}'}))
 if(!r.ok)throw Error('Directory unavailable')
 const json=await r.json()
 if(!Array.isArray(json?.shops))throw Error('Directory unavailable')
 return json.shops.filter(s=>validShop(s.id))
}
async function fetchWithTimeout(fn,ms){
 let timer
 try{return await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out')),ms)})])}
 finally{clearTimeout(timer)}
}
async function resolveDirectory(env,ctx,{timeoutMs=1800,staleTimeoutMs=450,allowStale=true,force=false}={}){
 const cached=await readDirCache(env)
 const age=cached?Date.now()-cached.fetchedAt:Infinity
 if(!force&&cached&&age<DIR_FRESH_MS)return {shops:cached.shops,cached:true,stale:false,degraded:false}
 const waitMs=force?timeoutMs:cached&&allowStale?staleTimeoutMs:timeoutMs
 try{
  const fresh=await fetchWithTimeout(()=>directoryCards(env),waitMs)
  await writeDirCache(env,ctx,fresh)
  return {shops:fresh,cached:false,stale:false,degraded:false}
 }catch{
  if(allowStale&&cached&&age<DIR_MAX_STALE_MS){
   if(ctx?.waitUntil){
    ctx.waitUntil((async()=>{
     try{
      const fresh=await fetchWithTimeout(()=>directoryCards(env),10000)
      await writeDirCache(env,null,fresh)
     }catch{}
    })())
   }
   return {shops:cached.shops,cached:true,stale:true,degraded:false}
  }
  return {shops:null,cached:false,stale:false,degraded:true}
 }
}
async function resolveShopDetail(env,ctx,slug,baseShop){
 const scope=cacheScope(env)
 const cache=edgeCache()
 const cacheReq=new Request(SHOP_CACHE_PREFIX+slug)
 let cached=scope&&typeof scope==='object'?memShopCache.get(scope)?.get(slug):null
 if(!cached&&cache){
  try{
   const res=await cache.match(cacheReq)
   if(res?.ok){
    const json=await res.json()
    if(json?.shop?.id===slug&&Number.isFinite(json?.fetchedAt))cached=json
   }
  }catch{}
 }
 if(cached&&Date.now()-cached.fetchedAt<DIR_FRESH_MS)return {...baseShop,...cached.shop}
 try{
  const detail=await fetchWithTimeout(async()=>{
   const r=await env.PRINTFLIX.fetch(new Request(upstream+'/v1/public/shops/'+slug,{headers:{Origin:upstream}}))
   if(!r.ok)throw Error('Shop detail unavailable')
   return await r.json()
  },cached?500:1500)
  if(detail&&detail.id===slug){
   const merged={...baseShop,...detail}
   const entry={shop:merged,fetchedAt:Date.now()}
   if(scope&&typeof scope==='object'){
    let map=memShopCache.get(scope)
    if(!map){map=new Map();memShopCache.set(scope,map)}
    map.set(slug,entry)
   }
   if(cache){
    const put=cache.put(cacheReq,new Response(JSON.stringify(entry),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=604800'}})).catch(()=>{})
    if(ctx?.waitUntil)ctx.waitUntil(put)
    else await put
   }
   return merged
  }
 }catch{}
 if(cached&&Date.now()-cached.fetchedAt<DIR_MAX_STALE_MS)return {...baseShop,...cached.shop}
 return baseShop
}
function robotsBody(){
 const rules=DISALLOW_PATHS.map(x=>'Disallow: '+x).join('\n')
 const groups=CRAWLER_AGENTS.map(ua=>'User-agent: '+ua+'\nAllow: /\n'+rules).join('\n\n')
 return groups+'\n\nSitemap: '+primary+'/sitemap.xml\n'
}
function liveCitySlugs(shops){
 return Object.keys(cityConfigs).filter(slug=>cityShops(slug,shops).length>0)
}
function searchFile(p,shops,{degraded=false}={}){
 if(p==='/robots.txt')return new Response(robotsBody(),{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public,max-age=3600'}})
 const list=Array.isArray(shops)?shops:[]
 const shopTimes=list.map(shopRealTime)
 const allShopsHaveTime=list.length>0&&shopTimes.every(Boolean)
 const entries=[]
 const seen=new Set()
 const staticSeo=[...Object.keys(pages),...Object.keys(guidePages),...Object.keys(comparePages)]
 for(const path of staticSeo){
  seen.add(path)
  let mod=''
  if(path!=='/')mod=pageLastMod[path]||''
  else if(allShopsHaveTime){
   const times=[pageLastMod['/for-shops'],...shopTimes].filter(Boolean).map(t=>Date.parse(t))
   if(times.length)mod=new Date(Math.max(...times)).toISOString().replace(/\.\d{3}Z$/,'Z')
  }
  entries.push('<url><loc>'+escXml(primary+path)+'</loc>'+(mod?'<lastmod>'+mod+'</lastmod>':'')+'</url>')
 }
 for(const slug of liveCitySlugs(list)){
  const path='/print-shops/'+slug
  if(seen.has(path))continue
  seen.add(path)
  const matching=cityShops(slug,list)
  const times=matching.map(shopRealTime)
  const mod=times.every(Boolean)?new Date(Math.max(Date.parse(pageLastMod[path]||0)||0,...times.map(t=>Date.parse(t)))).toISOString().replace(/\.\d{3}Z$/,'Z'):''
  entries.push('<url><loc>'+escXml(primary+path)+'</loc>'+(mod?'<lastmod>'+mod+'</lastmod>':'')+'</url>')
 }
 for(let i=0;i<list.length;i++){
  const s=list[i],path='/s/'+s.id
  if(seen.has(path))continue
  seen.add(path)
  const mod=shopTimes[i]
  entries.push('<url><loc>'+escXml(primary+path)+'</loc>'+(mod?'<lastmod>'+mod+'</lastmod>':'')+'</url>')
 }
 return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+entries.join('\n')+'\n</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':degraded?'public,max-age=30':'public,max-age=300'}})
}

const capLabel=(p,k)=>p.entitlements['unlimited'+k]?'Unlimited':String(p.entitlements['max'+k]??'Pending')
const planRate=(p,cycle)=>p.prices?.find(x=>x.visible!==false&&x.cycle===cycle)?.amountPaise
const isSeoOnlyPath=p=>p.startsWith('/print-shops/')||p==='/guides'||p.startsWith('/guides/')||p==='/compare'||p.startsWith('/compare/')
const hasShopGeo=s=>Number.isFinite(Number(s?.lat))&&Number.isFinite(Number(s?.lon))&&s?.lat!==null&&s?.lon!==null&&(Number(s.lat)!==0||Number(s.lon)!==0)
const hasShopHours=s=>Array.isArray(s?.hours)&&s.hours.length===7&&s.hours.every(h=>h&&typeof h.from==='string'&&typeof h.to==='string')

function renderHomeBody(shops){
 const cities=liveCitySlugs(shops)
 const cityHtml=cities.length?'<p>Browse by city: '+cities.map(c=>'<a href="/print-shops/'+c+'">Print shops in '+escHtml(cityConfigs[c].name)+'</a>').join(' · ')+'</p>':''
 if(!shops.length)return '<section aria-label="Nearby print shops"><h2>Local print shops</h2><p>Compare local print shops and A4 printing rates across India. Visit a shop page to view rates, hours, and Pay at Shop availability.</p>'+cityHtml+'</section>'
 return '<section aria-label="Nearby print shops"><h2>Nearby print shops ('+shops.length+')</h2>'+cityHtml+'<ul>'+shops.map(s=>{
  const col=s.colour===false?'Colour unavailable':formatInr(s.color)+'/side colour'
  const status=s.online?'Pay at Shop open':'View hours & rates'
  return '<li><a href="/s/'+escHtml(s.id)+'">'+escHtml(s.name)+'</a> — '+escHtml(s.address)+' · '+escHtml(s.pin)+' · A4 B&amp;W '+formatInr(s.bw)+'/side · '+col+' · '+status+'</li>'
 }).join('')+'</ul></section>'
}

function renderPlansBody(planCatalog){
 const all=planCatalog?.plans||[]
 const day=all.find(p=>p.id==='daypass')
 const list=all.filter(p=>p.id!=='daypass')
 const cat=planCatalog?.catalog||{extraPrinter:14900,extraAgent:9900}
 const subtitles={cyan:'Single counter',magenta:'Growing print shop',yellow:'Multi-counter centre',key:'High-volume centre'}
 const dayPrice=day?planRate(day,'day_pass'):cat.pass||2900
 const dayHtml=day?'<section aria-label="Day Pass"><h2>'+escHtml(day.name.en)+' · '+formatInr(dayPrice)+' (24 hours)</h2><p>'+escHtml(day.description.en)+'</p><ul>'+day.highlights.en.map(h=>'<li>'+escHtml(h)+'</li>').join('')+'</ul></section>':''
 const cards=list.map(p=>{
  const m=planRate(p,'monthly'),y=planRate(p,'yearly'),l=planRate(p,'lifetime'),saving=m&&y?12*m-y:0
  const wa=p.entitlements.waMonthlyQuota
  const waNote=wa?wa.toLocaleString('en-IN')+' authorized orders / month (planned, excluded on Lifetime)':'Not included (QR and web orders only)'
  return '<article><h2>'+escHtml(p.name.en)+' — '+escHtml(subtitles[p.id]||p.badge||'')+'</h2><p>'+escHtml(p.description.en)+'</p>'
   +'<dl><dt>Monthly</dt><dd>'+formatInr(m)+' / month</dd>'
   +'<dt>Yearly</dt><dd>'+formatInr(y)+' / year'+(saving>0?' (Save '+formatInr(saving)+')':'')+'</dd>'
   +'<dt>Lifetime</dt><dd>'+formatInr(l)+' one-time (terms pending · no recurring WhatsApp allowance)</dd>'
   +'<dt>Windows PCs</dt><dd>'+escHtml(capLabel(p,'Agents'))+'</dd>'
   +'<dt>Printers</dt><dd>'+escHtml(capLabel(p,'Printers'))+'</dd>'
   +'<dt>Staff accounts</dt><dd>'+escHtml(capLabel(p,'Employees'))+'</dd>'
   +'<dt>Pages &amp; orders</dt><dd>'+(p.entitlements.unlimitedPages?'Unlimited':'Pilot limits')+'</dd>'
   +'<dt>WhatsApp (planned)</dt><dd>'+escHtml(waNote)+'</dd></dl>'
   +'<h3>Included</h3><ul>'+p.highlights.en.map(h=>'<li>'+escHtml(h)+'</li>').join('')+'</ul>'
   +(p.excluded?.en?.length?'<h3>Not included</h3><ul>'+p.excluded.en.map(h=>'<li>'+escHtml(h)+'</li>').join('')+'</ul>':'')
   +'</article>'
 }).join('')
 return '<p><strong>Billing paused · Trial not started.</strong> Eligible shops can activate '+(planCatalog?.trialDays??30)+' days free on Key, without a card, UPI mandate or automatic debit. WhatsApp is coming soon. Print automation requires approved equipment.</p>'
  +dayHtml+'<section aria-label="Shop membership plans">'+cards+'</section>'
  +'<section aria-label="Add-ons and charges"><h2>Device add-ons &amp; transaction charges</h2><ul>'
  +'<li>Extra printer: '+formatInr(cat.extraPrinter)+' / month · Extra Windows PC: '+formatInr(cat.extraAgent)+' / month beyond the selected plan allowance.</li>'
  +'<li>Transaction charges: PrintFlix charges 0% platform commission on printing orders. Online payments may attract payment gateway processing fees and applicable taxes. These charges are not PrintFlix commission. Online payments and settlements are pending verification and approval.</li>'
  +'<li>Member benefits: Wholesale supplies and selected product discounts are planned. No discounts are included in these estimates.</li>'
  +'</ul></section>'
  +'<p><a href="/for-shops">Explore shop automation</a> · <a href="/register">Register your shop</a> · <a href="/subscription-policy">Subscription policy</a></p>'
}

function renderForShopsBody(planCatalog){
 const ownerFaq=[
  ['What is PrintFlix?','A print ordering and counter management platform for stationery stores, Xerox shops and print centres.'],
  ['How does automatic printing work?','An approved shop pairs a Windows PC. Accepted uploads go to an available enrolled printer with matching capabilities.'],
  ['Can I use my existing printer?','Tested on a paired HP Smart Tank 580–590 setup. Other models need a compatibility check for driver, A4 support and IPP readings.'],
  ['Do I need a Windows computer?','Yes for printer routing. The customer only needs a browser.'],
  ['How do I take QR orders?','Publish the shop, enable Pay at Shop and display your shop QR. A live eligible printer must be available.'],
  ['Can I connect WhatsApp?','The integration is in development. Existing business numbers will need eligibility checks and official account approval.'],
  ['Can customers pay at pickup?','Yes. Record cash separately after receiving it. Online checkout is paused.'],
  ['Do I need payout KYC?','Pay at Shop can be enabled without payout KYC. Online settlements would require verification and approval.'],
  ['Can I connect multiple printers?','Yes, where enrolled and supported. See each plan for computer and printer limits.'],
  ['What if a printer goes offline?','New orders pause without a compatible printer. Another eligible printer can claim waiting work. Submitted work with uncertain output needs review.'],
  ['What happens to customer files?','Uploaded print copies use temporary private storage. Cleanup starts after confirmed output or cancellation. Uncertain jobs can stay held for review.'],
  ['How much does it cost?','Monthly plan prices are listed on the Plans page. Subscription checkout is pending.'],
  ['Can I buy supplies?','Wholesale ordering and member discounts are planned.']
 ]
 const flow=[
  ['Scan the shop QR','A customer opens your shop link, checks your rates and picks a PDF or photo. No app install.'],
  ['Choose the print settings','Select A4, page range, copies, colour, orientation, margins and scaling. Both sides appears for compatible printers.'],
  ['Review the order','You can approve each job, auto-accept eligible uploads, or use a price threshold. Payment stays separate.'],
  ['Send it to the printer','After acceptance, the paired Windows Agent checks the file and a compatible printer. Approved setups can print without manual downloads.'],
  ['Hand over the pages','A matching completion report can mark the order ready. Check uncertain output before confirming. Record payment and verify pickup separately.']
 ]
 const compare=[
  ['Answer price calls','Rates on your QR page'],
  ['Find files in chats','Orders with print settings'],
  ['Download and set up','Route eligible jobs'],
  ['Call out names','Track status and pickup'],
  ['Write up daily sales','Record cash and walk-ins']
 ]
 const steps=[
  'Register your shop',
  'Add your address, hours and rates',
  'Install and pair the Windows Agent',
  'Check and approve compatible printers',
  'Publish your QR poster',
  'Enable Pay at Shop and take orders'
 ]
 const all=planCatalog?.plans||[],day=all.find(p=>p.id==='daypass'),list=all.filter(p=>p.id!=='daypass')
 const planSummary=[day?'Day Pass: '+formatInr(planRate(day,'day_pass'))+' (24 hours)':'',
  ...list.map(p=>p.name.en+': '+formatInr(planRate(p,'monthly'))+'/month')].filter(Boolean)
 return '<section><h2>How PrintFlix works at the counter</h2>'
  +'<p>Let customers check your rates and request prints from their phone. You decide which orders to accept and collect payment at the counter. Automatic printing requires a compatible Windows PC.</p>'
  +'<h3>By hand vs With PrintFlix</h3><ul>'+compare.map(([a,b])=>'<li>'+escHtml(a)+' → <strong>'+escHtml(b)+'</strong></li>').join('')+'</ul>'
  +'<h3>From a QR scan to pickup</h3><ol>'+flow.map(([t,d])=>'<li><strong>'+escHtml(t)+':</strong> '+escHtml(d)+'</li>').join('')+'</ol>'
  +'<p><strong>WhatsApp &amp; wholesale status:</strong> WhatsApp ordering is in development (business number approval and plan allowances apply). Online payment is pending. Wholesale supply ordering is planned.</p></section>'
  +'<section><h2>Counter dashboard &amp; setup previews</h2>'
  +'<figure><img src="/press.svg" alt="PrintFlix counter QR and printer workflow preview" width="550" height="370"><figcaption>Customer PDF upload, queue management, and counter pickup workflow</figcaption></figure>'
  +'<figure><img src="/printer.webp" alt="Compatible Windows printer connection preview"><figcaption>Connected Windows printer monitoring and IPP status readings</figcaption></figure>'
  +'<figure><video controls playsinline preload="metadata" muted aria-label="Windows setup walkthrough" src="/counter-setup.mp4"></video><figcaption>Windows Agent counter setup walkthrough (v'+escHtml(windowsInfo.version)+')</figcaption></figure>'
  +'<ul><li><strong>Orders &amp; printing:</strong> Manage QR and web print requests in one queue; walk-in sales are logged separately.</li>'
  +'<li><strong>Sales &amp; reports:</strong> Compare daily pages and sales, record cash and walk-in UPI, and download reports.</li>'
  +'<li><strong>Printer monitoring:</strong> View connected Counter PC and printer status (Busy, Idle, or Offline).</li>'
  +'<li><strong>Inventory &amp; shop profile:</strong> Record paper and toner stock manually; update A4 rates, hours, and your QR link.</li></ul></section>'
  +'<section><h2>System requirements</h2>'
  +'<p>Use a 64-bit Windows PC, an installed printer driver, a reachable IPP printer with A4 loaded and a stable internet connection. Keep the agent and tray running. Test each additional printer before enabling it.</p>'
  +'<p>Tested on a paired HP Smart Tank 580–590 setup. Other models need a compatibility check for driver, A4 support and IPP readings. If all compatible printers disconnect, new orders pause while the shop can still record walk-ins once online.</p></section>'
  +'<section><h2>Setup steps</h2><ol>'+steps.map(s=>'<li>'+escHtml(s)+'</li>').join('')+'</ol>'
  +'<p><a href="/download">Download Windows Agent</a> · <a href="/register">Register your shop</a> · <a href="/guides/print-shop-qr-ordering">QR ordering setup guide</a></p></section>'
  +'<section><h2>Plans preview</h2><ul>'+planSummary.map(s=>'<li>'+escHtml(s)+'</li>').join('')+'</ul><p><a href="/plans">Compare all plans</a></p></section>'
  +'<section><h2>Shop owner FAQ</h2>'+ownerFaq.map(([q,a])=>'<h3>'+escHtml(q)+'</h3><p>'+escHtml(a)+'</p>').join('')+'</section>'
}

function renderAboutBody(){
 return '<section><h2>Who we are</h2>'
  +'<p>Building the future of printing and stationery. We build tools for independent print shops across India, from managing the counter to sourcing supplies.</p>'
  +'<p>At a busy counter, one person might be checking a file, quoting a price and counting the last ream of paper. PrintFlix brings those everyday tasks into one place, so shop owners have more time for customers.</p>'
  +'<p><strong>Founder:</strong> '+escHtml(businessInfo.founder)+' — Heer founded PrintFlix to help local print shops manage daily operations and connect with suppliers.</p></section>'
  +'<section><h2>What we build &amp; our mission</h2><ul>'
  +'<li><strong>Printing automation:</strong> Publish your shop, set rates, share a QR code and monitor connected PCs. Track receipts and walk-ins. Document uploads, automatic printer routing and online settlements are in development. (<a href="/for-shops">Explore our platform</a>)</li>'
  +'<li><strong>Wholesale marketplace (coming soon):</strong> Building a supplier network for paper, ink, toner, stationery and accessories. Wholesale ordering is coming soon. (<a href="/marketplace">Explore marketplace</a>)</li>'
  +'<li><strong>Our mission:</strong> Automate everyday work, source supplies smarter, serve customers faster, and grow with technology.</li>'
  +'</ul></section>'
  +'<section><h2>Where we are &amp; contact</h2>'
  +'<address>'+escHtml(businessInfo.address)+'</address>'
  +'<p>Phone: <a href="tel:'+escHtml(businessInfo.tel)+'">'+escHtml(businessInfo.phone)+'</a> · Email: <a href="mailto:'+escHtml(businessInfo.email)+'">'+escHtml(businessInfo.email)+'</a> · Website: '+escHtml(businessInfo.domain)+' · India · INR (₹)</p>'
  +'<p><a href="/contact">Contact us</a> · <a href="/register">Become a merchant</a></p></section>'
}

function renderShopBody(shop){
 const ord=shop.ordering
 const why={printer_offline:'No printer is connected. Orders reopen when a printer comes online.',closed:'The shop has closed its counter.',hours:'The shop is outside its opening hours. Check the schedule before visiting.',opt_out:'This shop has not enabled Pay at Shop.',paused:'New requests are temporarily paused.'}
 const statusLine=ord?(ord.payAtShop?'Accepting Pay at Shop orders'+(Number.isInteger(ord.eta)&&ord.eta>=1?' · Estimated pickup: about '+ord.eta+' min after acceptance':''):'Orders paused: '+(why[ord.reason]||'This shop is not taking requests right now.')):'Check shop hours and pickup availability before visiting.'
 const bwRate=ord?.mono===false?'Unavailable':formatInr(shop.bw)+' per side'
 const colRate=(ord?.colour===false||shop.colour===false)?'Unavailable':formatInr(shop.color)+' per side'
 const hasGeo=hasShopGeo(shop)
 const mapUrl=hasGeo?'https://www.openstreetmap.org/?mlat='+Number(shop.lat)+'&mlon='+Number(shop.lon)+'#map=17/'+Number(shop.lat)+'/'+Number(shop.lon):shop.address?'https://www.openstreetmap.org/search?query='+encodeURIComponent(shop.address+' '+(shop.pin||'')):''
 const mapLabel=hasGeo?'Open directions on OpenStreetMap':'Find address on OpenStreetMap'
 const validHrs=hasShopHours(shop)
 const hoursHtml=validHrs?'<ul>'+shop.hours.map((h,i)=>'<li>'+days[i]+': '+(h.closed?'Closed':escHtml(h.from)+' – '+escHtml(h.to)+' IST')+'</li>').join('')+'</ul>':'<p>Hours have not been listed.</p>'
 const products=Array.isArray(shop.products)?shop.products.filter(p=>typeof p?.name==='string'&&Number.isSafeInteger(p.price)):[]
 const orderLimits=ord?.maxPages&&ord?.maxPaise?'Up to '+Number(ord.maxPages)+' printed sides and '+formatInr(ord.maxPaise)+' per order. Unpaid requests expire in '+(Number(ord.expiryMinutes)||60)+' minutes.':''
 return '<section><h2>Availability &amp; A4 rates</h2><p>'+escHtml(statusLine)+'</p>'
  +'<dl><dt>A4 Black &amp; white</dt><dd>'+escHtml(bwRate)+'</dd>'
  +'<dt>A4 Colour</dt><dd>'+escHtml(colRate)+'</dd>'
  +(ord?'<dt>Sides</dt><dd>'+(ord.duplex?'Both sides and one side':'One side only')+'</dd>':'')
  +'</dl>'+(orderLimits?'<p><small>'+escHtml(orderLimits)+'</small></p>':'')+'</section>'
  +'<section><h2>Address &amp; directions</h2><address>'+escHtml(shop.address)+' · '+escHtml(shop.pin)+'</address>'
  +(mapUrl?'<p><a target="_blank" rel="noopener noreferrer" href="'+escHtml(mapUrl)+'">'+mapLabel+'</a></p>':'')+'</section>'
  +'<section><h2>Opening hours (IST)</h2>'+(shop.notice?'<p>'+escHtml(shop.notice)+'</p>':'')+hoursHtml+'</section>'
  +(products.length?'<section><h2>At the counter</h2><ul>'+products.map(p=>'<li>'+escHtml(p.name)+' — '+formatInr(p.price)+'</li>').join('')+'</ul></section>':'')
  +'<section><h2>How to order</h2><ol>'
  +'<li>Choose PDF, JPG or PNG files on this page (up to 100 MB per group, 24 MB prepared print copy) or bring your file to the counter.</li>'
  +'<li>Select A4 print settings (pages, copies, black &amp; white or colour, layout) and review your estimated price.</li>'
  +'<li>Submit your order with <strong>Pay at Shop</strong>, keep your private tracking link, and pay at pickup when the shop confirms your prints are ready.</li>'
  +'</ol><p><a href="/orders">Track an existing order</a> · <a href="/">Compare other print shops</a></p></section>'
}

function renderRichCell(cell){
 if(typeof cell==='string')return escHtml(cell)
 return cell.map(part=>Array.isArray(part)?'<a target="_blank" rel="noopener noreferrer" href="'+escHtml(part[0])+'">'+escHtml(part[1])+'</a>':escHtml(part)).join('')+' <small>(Checked on '+SEO_CHECKED+')</small>'
}

function renderBlock(block){
 if(block.type==='p')return '<p>'+escHtml(block.text)+'</p>'
 if(block.type==='ul')return '<ul>'+block.items.map(i=>'<li>'+escHtml(i)+'</li>').join('')+'</ul>'
 if(block.type==='ol')return '<ol>'+block.items.map(i=>'<li>'+escHtml(i)+'</li>').join('')+'</ol>'
 if(block.type==='links')return '<p>'+block.items.map(([href,label])=>'<a href="'+escHtml(href)+'">'+escHtml(label)+'</a>').join(' · ')+'</p>'
 return ''
}

function renderGuideBody(guide){
 return '<p><small>For '+escHtml(guide.audience)+' · Updated '+SEO_UPDATED+' · By PrintFlix</small></p>'
  +guide.sections.map(([q,blocks])=>'<section><h2>'+escHtml(q)+'</h2>'+blocks.map(renderBlock).join('')+'</section>').join('')
}

function renderCompareBody(cmp){
 if(cmp.sections)return renderGuideBody(cmp)
 const table='<section><h2>How does '+escHtml(cmp.competitor)+' compare with PrintFlix?</h2>'
  +'<table><thead><tr><th>Feature</th><th>'+escHtml(cmp.competitor)+'</th><th>PrintFlix (verified live)</th></tr></thead><tbody>'
  +cmp.rows.map(([feature,compCell,pfCell])=>'<tr><th scope="row">'+escHtml(feature)+'</th><td>'+renderRichCell(compCell)+'</td><td>'+escHtml(pfCell)+'</td></tr>').join('')
  +'</tbody></table></section>'
 const stronger='<section><h2>Where is '+escHtml(cmp.competitor)+' stronger?</h2><ul>'+cmp.stronger.map(s=>'<li>'+escHtml(s)+'</li>').join('')+'</ul></section>'
 const liveTruth='<section><h2>What works live on PrintFlix today?</h2><ul>'
  +'<li>Browser ordering on /s/&lt;shop&gt; (PDF, JPG, PNG up to 100 MB/group, 24 MB prepared upload; 1/2/4/8-up A4 preview; no mobile app needed).</li>'
  +'<li>Pay at Shop counter pickup without payout KYC (online gateway checkout and settlements remain paused).</li>'
  +'<li>Signed Windows Agent (v'+escHtml(windowsInfo.version)+') with IPP printer checks and enrolled-printer dispatch.</li>'
  +'<li>Automated WhatsApp ordering is in development and wholesale paper ordering is coming soon — neither is live today.</li>'
  +'</ul></section>'
 const pick='<section><h2>Who should pick '+escHtml(cmp.competitor)+' vs PrintFlix?</h2>'
  +'<p><strong>Choose '+escHtml(cmp.competitor)+':</strong> '+escHtml(cmp.pickCompetitor)+'</p>'
  +'<p><strong>Choose PrintFlix:</strong> '+escHtml(cmp.pickPrintflix)+'</p></section>'
 const links='<section><h2>Related links</h2><p>'+cmp.links.map(([h,l])=>'<a href="'+escHtml(h)+'">'+escHtml(l)+'</a>').join(' · ')+'</p></section>'
 const notice='<p><small>Independent comparison: PrintFlix is not affiliated with, endorsed by, or sponsored by '+escHtml(cmp.competitor)+'. Competitor details verified on '+SEO_CHECKED+'.</small></p>'
 return '<p><small>Written for: '+escHtml(cmp.audience)+' · Updated '+SEO_UPDATED+' · By PrintFlix</small></p>'+table+stronger+liveTruth+pick+links+notice
}

function renderCityBody(slug,shops){
 const cfg=cityConfigs[slug],list=cityShops(slug,shops)
 return '<p><small>Updated '+SEO_UPDATED+' · By PrintFlix · '+list.length+' live '+(list.length===1?'shop':'shops')+' listed</small></p>'
  +'<section><h2>Which print shops in '+escHtml(cfg.name)+' are live on PrintFlix?</h2><ul>'
  +list.map(s=>'<li><a href="/s/'+escHtml(s.id)+'">'+escHtml(s.name)+'</a> — '+escHtml(s.address)+' · '+escHtml(s.pin)+' · A4 B&amp;W '+formatInr(s.bw)+'/side · '+(s.colour===false?'Colour unavailable':formatInr(s.color)+'/side colour')+' · '+(s.online?'Pay at Shop open':'View hours &amp; rates')+'</li>').join('')
  +'</ul></section>'
  +'<section><h2>What do A4 printouts cost in '+escHtml(cfg.name)+'?</h2><p>Each shop sets its own per-side black-and-white and colour rates. Check the individual shop page above for current A4 prices, opening hours, and duplex availability before ordering.</p></section>'
  +'<section><h2>How do you order and pick up prints in '+escHtml(cfg.name)+'?</h2><p>Open any shop link above, upload your PDF, JPG, or PNG in your phone browser, select pages and layout, and submit with Pay at Shop. Keep your private tracking link and pay at the counter when your prints are ready.</p>'
  +'<p><a href="/guides/print-from-phone">Print from your phone guide</a> · <a href="/guides/college-assignment-printing">College assignment printing</a> · <a href="/for-shops">List your '+escHtml(cfg.name)+' shop on PrintFlix</a> · <a href="/">All shops</a></p></section>'
}

function staticSiteChrome(html,intro){
 const header='<header><div class="wrap bar"><a class="logo" href="/"><svg class="pfLogoMark" width="38" height="38" aria-hidden="true" viewBox="0 0 48 48" stroke="#10141b" stroke-width="2.7" stroke-linejoin="round"><path fill="#ffcf15" d="M3 31 24 20 45 31 24 43Z"/><path fill="#ff4394" d="M3 23 24 12 45 23 24 35Z"/><path fill="#00c7ef" d="M3 15 24 4 45 15 24 27Z"/></svg><span class="pfBrandMorph">PrintFlix</span></a><nav><a href="/">Find shops</a><a href="/for-shops">For shops</a><a href="/plans">Plans</a><a href="/guides">Guides</a><a href="/compare">Compare</a><a href="/help">Help</a></nav><div class="actions"><a class="outline" href="/merchant">Shop owner</a><a class="dark" href="/register">Register shop</a></div></div></header>'
 const footer='<footer><div class="wrap inkFooter pfBusinessFooter"><div class="pfFootIdentity"><div class="pfIdentity"><strong>PrintFlix</strong><p>Founded by '+escHtml(businessInfo.founder)+'</p><address>'+escHtml(businessInfo.address)+'</address><p><a href="tel:'+escHtml(businessInfo.tel)+'">'+escHtml(businessInfo.phone)+'</a> · <a href="mailto:'+escHtml(businessInfo.email)+'">'+escHtml(businessInfo.email)+'</a></p></div></div><div class="footerMeta"><small>© '+new Date().getFullYear()+' PrintFlix. All rights reserved.</small><small><a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></small></div></div></footer>'
 return html
  .replace(/<script\b[^>]*\/(?:icons|jsqr|app)\.js"[^>]*><\/script>/g,'')
  .replace(/<header><\/header>/,()=>header)
  .replace(/<main id="mainContent"[^>]*>[\s\S]*?<\/main>/,()=>'<main id="mainContent" class="wrap" tabindex="-1">'+intro+'</main>')
  .replace(/<footer><\/footer>/,()=>footer)
}

function planOffersSchema(planCatalog){
 const all=planCatalog?.plans||[]
 return all.map(p=>{
  const isDay=p.id==='daypass'
  const paise=planRate(p,isDay?'day_pass':'monthly')
  if(!paise)return null
  return {'@type':'Offer',name:p.name.en,price:String(paise/100),priceCurrency:'INR',url:primary+'/plans',description:(isDay?'24-hour Day Pass':'Monthly list price per shop')+' (paid billing paused during pilot)'}
 }).filter(Boolean)
}

function buildCrumbs(path,heading,shop,shops){
 if(path==='/')return []
 const crumbs=[['Home',primary+'/']]
 if(shop){
  const liveCities=liveCitySlugs(shops)
  const matchedCity=liveCities.find(c=>cityConfigs[c].match(shop))
  if(matchedCity)crumbs.push([cityConfigs[matchedCity].name+' print shops',primary+'/print-shops/'+matchedCity])
  crumbs.push([shop.name,primary+'/s/'+shop.id])
  return crumbs
 }
 if(path.startsWith('/print-shops/')){
  const cfg=cityConfigs[path.slice('/print-shops/'.length)]
  if(cfg)crumbs.push([cfg.name+' print shops',primary+path])
  return crumbs
 }
 if(path.startsWith('/guides/')){
  crumbs.push(['Guides',primary+'/guides'],[heading,primary+path])
  return crumbs
 }
 if(path.startsWith('/compare/')){
  crumbs.push(['Compare',primary+'/compare'],[heading,primary+path])
  return crumbs
 }
 crumbs.push([heading,primary+path])
 return crumbs
}

function publicHtml(html,path,shops,prices=planCatalog){
 const list=Array.isArray(shops)?shops:[]
 const shop=list.find(s=>path==='/s/'+s.id)
 const citySlug=path.startsWith('/print-shops/')?path.slice('/print-shops/'.length):''
 const city=citySlug&&cityConfigs[citySlug]&&cityShops(citySlug,list).length>0?cityConfigs[citySlug]:null
 const guide=guidePages[path]
 const cmp=comparePages[path]
 const entry=shop
  ?[shop.name+' · A4 printing',shop.address+' · '+shop.pin+'. A4 black and white ₹'+Number(shop.bw)/100+' and colour ₹'+Number(shop.color)/100+' per side. Check shop hours and pickup availability before visiting.']
  :city?[city.h1||'Print shops in '+city.name,city.answer,city.title+' | PrintFlix']
  :guide?[guide.h1,guide.answer,guide.title+' | PrintFlix']
  :cmp?[cmp.h1,cmp.answer,cmp.title+' | PrintFlix']
  :pages[path]
 const [heading,answer,customTitle]=entry
 const title=customTitle||(heading.includes('PrintFlix')?heading:heading+' | PrintFlix')
 const desc=(city?.desc||guide?.desc||cmp?.desc||answer)
 const metaDesc=desc.length>165?desc.slice(0,158).replace(/\s+\S*$/,'')+'…':desc
 const url=primary+path
 const org={
  '@type':'Organization',
  '@id':primary+'/#org',
  name:'PrintFlix',
  alternateName:'PrintFlix India',
  url:primary+'/',
  logo:{
   '@type':'ImageObject',
   '@id':primary+'/#logo',
   url:primary+'/icon-512.png',
   contentUrl:primary+'/icon-512.png',
   width:512,
   height:512,
   caption:'PrintFlix'
  },
  contactPoint:{
   '@type':'ContactPoint',
   contactType:'customer support',
   telephone:'+91-9537442568',
   email:businessInfo.email,
   areaServed:'IN',
   availableLanguage:['English','Hindi','Gujarati']
  }
 }
 const pageType=path==='/contact'?'ContactPage':path==='/about'?'AboutPage':city?'CollectionPage':'WebPage'
 const pageNode={'@type':pageType,url,name:title,description:metaDesc,isPartOf:{'@id':primary+'/#site'}}
 if(guide||cmp){pageNode.author={'@id':primary+'/#org'};pageNode.dateModified=SEO_UPDATED}
 const graph=[org,{'@type':'WebSite','@id':primary+'/#site',url:primary+'/',name:'PrintFlix',publisher:{'@id':primary+'/#org'}},pageNode]
 const crumbs=buildCrumbs(path,heading,shop,list)
 if(crumbs.length){
  graph.push({
   '@type':'BreadcrumbList',
   itemListElement:crumbs.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))
  })
 }
 if(shop){
  const ord=shop.ordering
  const offers=[]
  if(ord?.mono!==false)offers.push({'@type':'Offer',price:String(Number(shop.bw)/100),priceCurrency:'INR',itemOffered:{'@type':'Service',name:'A4 Black & White Printing (per side)'}})
  if(ord?.colour!==false&&shop.colour!==false)offers.push({'@type':'Offer',price:String(Number(shop.color)/100),priceCurrency:'INR',itemOffered:{'@type':'Service',name:'A4 Colour Printing (per side)'}})
  const rates=[ord?.mono!==false?Number(shop.bw)/100:null,ord?.colour!==false&&shop.colour!==false?Number(shop.color)/100:null].filter(n=>n!=null)
  const biz={
   '@type':'LocalBusiness',
   '@id':url+'#shop',
   name:shop.name,
   url,
   address:{'@type':'PostalAddress',streetAddress:shop.address,postalCode:String(shop.pin),addressCountry:'IN'}
  }
  if(hasShopGeo(shop))biz.geo={'@type':'GeoCoordinates',latitude:Number(shop.lat),longitude:Number(shop.lon)}
  if(hasShopHours(shop)){
   const spec=shop.hours.map((h,i)=>h.closed?null:{'@type':'OpeningHoursSpecification',dayOfWeek:days[i],opens:h.from,closes:h.to}).filter(Boolean)
   if(spec.length)biz.openingHoursSpecification=spec
  }
  if(rates.length){
   const min=Math.min(...rates),max=Math.max(...rates)
   biz.priceRange=min===max?'₹'+min+' per A4 side':'₹'+min+'–₹'+max+' per A4 side'
  }
  if(offers.length)biz.makesOffer=offers
  graph.push(biz)
 }
 if(path==='/for-shops'||path==='/plans'){
  graph.push({
   '@type':'SoftwareApplication',
   name:'PrintFlix',
   applicationCategory:'BusinessApplication',
   operatingSystem:'Web, Windows',
   url,
   offers:planOffersSchema(prices)
  })
 }
 let detailHtml=''
 if(shop)detailHtml=renderShopBody(shop)
 else if(city)detailHtml=renderCityBody(citySlug,list)
 else if(guide)detailHtml=renderGuideBody(guide)
 else if(cmp)detailHtml=renderCompareBody(cmp)
 else if(path==='/')detailHtml=renderHomeBody(list)
 else if(path==='/plans')detailHtml=renderPlansBody(prices)
 else if(path==='/for-shops')detailHtml=renderForShopsBody(prices)
 else if(path==='/about')detailHtml=renderAboutBody()
 else if(path==='/help'){
  Object.assign(graph[2],{'@type':'FAQPage',mainEntity:hostedFaq.map(([name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))})
  detailHtml=hostedFaq.map(([q,a])=>'<h2>'+escHtml(q)+'</h2><p>'+escHtml(a)+'</p>').join('')
 }
 const crumbNav=crumbs.length?'<nav aria-label="Breadcrumb" class="pfBreadcrumb">'+crumbs.map(([label,href],i)=>i<crumbs.length-1?'<a href="'+escHtml(href.replace(primary,'')||'/')+'">'+escHtml(label)+'</a>':'<span>'+escHtml(label)+'</span>').join(' / ')+'</nav>':''
 const meta='<link rel="canonical" href="'+url+'"><link rel="icon" type="image/png" sizes="48x48" href="/icon-48.png"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><meta property="og:image" content="https://printflix.in/printflix-share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta property="og:type" content="website"><meta property="og:url" content="'+url+'"><meta property="og:title" content="'+escHtml(title)+'"><meta property="og:description" content="'+escHtml(metaDesc)+'"><script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')+'</script>'
 const navItems=[...Object.entries(pages).filter(([k])=>k!==path).map(([k,[label]])=>[k,label]),...liveCitySlugs(list).filter(c=>'/print-shops/'+c!==path).map(c=>['/print-shops/'+c,'Print shops in '+cityConfigs[c].name]),...Object.entries(guidePages).filter(([k])=>k!==path).map(([k,g])=>[k,g.h1]),...Object.entries(comparePages).filter(([k])=>k!==path).map(([k,c])=>[k,c.h1])]
 const links=navItems.map(([k,label])=>'<a href="'+k+'">'+escHtml(label)+'</a>')
 if(path==='/')for(const s of list)links.unshift('<a href="/s/'+s.id+'">'+escHtml(s.name+' · '+s.pin)+'</a>')
 const intro='<article class="searchIntro">'+crumbNav+'<h1>'+escHtml(heading)+'</h1><p>'+escHtml(answer)+'</p>'+detailHtml+'<nav aria-label="Explore PrintFlix">'+links.join('')+'</nav></article>'
 const updated=html.replace(/<title>.*?<\/title>/,()=>'<title>'+escHtml(title)+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+escHtml(metaDesc)+'">'+meta)
 if(path==='/'&&updated.includes('class="bootShop"')){
  const shell='<section class="hero networkHero initialHero" data-shell="bootShop"><div class="copy"><div class="eyebrow"><i></i> PrintFlix · Local print network</div><h1><em>Print from your phone.</em><br><span>Pick up nearby.</span></h1><p>Find a print shop, upload your file and see the price before you order.</p><div role="status">Loading print options… <a class="outline" href="/">Retry</a></div></div>'
  const brand='<div class="wrap bar"><a class="logo" href="/"><img alt="" width="36" height="36" src="/logo.svg">PrintFlix</a></div>'
  return updated.replace('<header></header>','<header>'+brand+'</header>').replace(/<div class="bootShop"[\s\S]*?<\/div><\/main>/,()=>shell+firstGraphic+'</section>'+intro.replace('<h1>','<h2>').replace('</h1>','</h2>')+'</main>')
 }
 return isSeoOnlyPath(path)?staticSiteChrome(updated,intro):updated.replace('</main>',()=>intro+'</main>')
}

function publicShopsJson(shops,{degraded=false}={}){
 const list=Array.isArray(shops)?shops:[]
 const why={printer_offline:'No printer is connected.',closed:'Counter closed.',hours:'Outside opening hours.',opt_out:'Pay at Shop not enabled.',paused:'Orders temporarily paused.'}
 const data=list.map(s=>{
  const ord=s.ordering
  const parts=String(s.address||'').split(',').map(x=>x.trim()).filter(Boolean)
  const area=parts.length>1?parts[parts.length-2]:parts[0]||''
  return {
   id:s.id,
   name:s.name,
   url:primary+'/s/'+s.id,
   area,
   address:s.address,
   pin:String(s.pin||''),
   ...(hasShopGeo(s)?{lat:Number(s.lat),lon:Number(s.lon)}:{}),
   rates:{
    bwPaise:Number(s.bw),
    colorPaise:Number(s.color),
    bwInr:Number(s.bw)/100,
    colorInr:Number(s.color)/100,
    currency:'INR',
    per:'side'
   },
   hours:hasShopHours(s)?s.hours.map((h,i)=>({day:days[i],from:h.from,to:h.to,closed:!!h.closed})):null,
   accepting:{
    payAtShop:ord?!!ord.payAtShop:!!s.online,
    status:ord?(ord.payAtShop?'Accepting Pay at Shop':why[ord.reason]||'Paused'):(s.online?'Accepting Pay at Shop':'Check shop page'),
    etaMinutes:Number.isInteger(ord?.eta)?ord.eta:null,
    mono:ord?ord.mono!==false:true,
    colour:ord?ord.colour!==false:s.colour!==false,
    duplex:ord?!!ord.duplex:false
   }
  }
 })
 return Response.json({
  schema:'printflix-public-shops-v1',
  source:primary,
  readOnly:true,
  degraded,
  count:data.length,
  shops:data
 },{
  headers:{
   'Cache-Control':degraded?'public, max-age=30':'public, max-age=60',
   'Access-Control-Allow-Origin':'*',
   'X-Content-Type-Options':'nosniff'
  }
 })
}

function llmsTxt(shops){
 const cities=liveCitySlugs(shops).map(c=>'- '+primary+'/print-shops/'+c+': Print shops in '+cityConfigs[c].name).join('\n')
 const text='# PrintFlix\n\nPrintFlix (https://printflix.in) helps customers find local print shops in India, inspect A4 rates and hours, upload PDF/JPG/PNG files in a browser, and pay at pickup at participating shops.\n\n'
  +'## Live Today\n- Public shop directory & shop pages (/s/<shop>) with Pay at Shop counter pickup\n- Signed Windows print agent (v'+windowsInfo.version+')\n- Read-only public shop feed: '+primary+'/shops.json\n\n'
  +'## Not Live Yet\n- Online payment checkout, automated WhatsApp ordering, and wholesale paper ordering are paused or in development.\n\n'
  +'## Key Public URLs\n- '+primary+'/\n- '+primary+'/for-shops\n- '+primary+'/plans\n- '+primary+'/about\n- '+primary+'/help\n'+(cities?cities+'\n':'')
  +'- '+primary+'/guides/print-from-phone\n- '+primary+'/guides/college-assignment-printing\n- '+primary+'/guides/print-shop-qr-ordering\n'
  +'- '+primary+'/compare/whatsapp-printing-vs-printflix\n'
 return new Response(text,{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=3600'}})
}

function notFoundResponse(path){
 const body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | PrintFlix</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/style.css"></head><body><main class="wrap"><article class="searchIntro"><h1>Page not found</h1><p>We could not find '+escHtml(path)+' on PrintFlix.</p><nav aria-label="Explore PrintFlix"><a href="/">Find nearby print shops</a><a href="/for-shops">PrintFlix for shops</a><a href="/plans">Plans &amp; pricing</a><a href="/guides">Printing guides</a><a href="/help">Help &amp; FAQ</a></nav></article></main></body></html>'
 return new Response(body,{status:404,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}})
}
