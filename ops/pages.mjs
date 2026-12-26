// ops/build-edge.cjs packages only public files. Private requests use the existing binding.
const shopsJsonRate=new Map()
function checkShopsRate(request){
 const ip=request.headers.get('CF-Connecting-IP')||'anon'
 const now=Date.now()
 if(shopsJsonRate.size>1000){
  for(const [k,v] of shopsJsonRate)if(v.resetAt<=now)shopsJsonRate.delete(k)
 }
 const cur=shopsJsonRate.get(ip)
 if(!cur||cur.resetAt<=now){
  const next={count:1,resetAt:now+60000}
  shopsJsonRate.set(ip,next)
  return {limited:false,remaining:59}
 }
 if(cur.count>=60)return {limited:true,remaining:0}
 cur.count++
 return {limited:false,remaining:Math.max(0,60-cur.count)}
}
export default {fetch:(request,env,ctx)=>secureFetch(request,env,ctx,pageRoute)}
async function pageRoute(request,env,ctx){
 const url=new URL(request.url),p=url.pathname,partner=url.origin===partnerOrigin
 if(url.origin===hqOrigin)return hqRoute(request,env,p,ctx).catch(()=>new Response('HQ temporarily unavailable',{headers:internalHeaders,status:503}))
 if(p.startsWith('/hq.')||p==='/api/hq')return new Response(null,{status:404})
 if(env.HQ_CUTOVER==='yes'){
  if(/^\/admin(?:\/|$)/i.test(p))return Response.redirect(primary+'/',302)
  if(/^\/(api\/staff|v1\/admin)/i.test(p))return new Response(null,{status:404})
 }
 if(partner){
  if(p==='/robots.txt')return new Response('User-agent: *\nDisallow: /',{headers:internalHeaders})
  if(request.method==='POST'){
   if(!['/api/partnerStart','/api/partnerVerify','/api/partnerMe','/api/partnerEnd','/api/partnerSales','/api/partnerDesk','/api/joinProgram'].includes(p))return new Response(null,{status:404})
  }else if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405})
  else if(!['/','/dashboard','/login','/register','/partner','/partner/login','/api/referral-qr'].includes(p)&&!Object.hasOwn(assets,p)){
   return p.startsWith('/api/')||p.startsWith('/v1/')?new Response(null,{status:404}):Response.redirect(primary+p+url.search,302)
  }
 }
 if((url.origin===primary||url.hostname==='www.printflix.in'||url.origin===upstream)&&['/lander','/lander/'].includes(url.pathname))return Response.redirect(primary+'/',301)
 if(url.hostname==='www.printflix.in')return Response.redirect(primary+url.pathname+url.search,308)
 if(url.origin===upstream&&['GET','HEAD'].includes(request.method)){
  const clean=p.length>1&&p.endsWith('/')?p.slice(0,-1):p
  const isShopSlug=/^\/(?:s|shop)\/([a-z0-9-]{1,90})$/.test(clean)&&!/^\/(?:s|shop)\/shop-[a-f0-9]{32}$/.test(clean)
  const isCitySlug=clean.startsWith('/print-shops/')&&Object.hasOwn(cityConfigs,clean.slice('/print-shops/'.length))
  if(clean==='/'||clean==='/sitemap.xml'||Object.hasOwn(pages,clean)||Object.hasOwn(aliases,clean)||Object.hasOwn(guidePages,clean)||Object.hasOwn(comparePages,clean)||isCitySlug||isShopSlug){
   const target=Object.hasOwn(aliases,clean)?aliases[clean]:isShopSlug?clean.replace(/^\/shop\//,'/s/'):clean
   return Response.redirect(primary+target+url.search,301)
  }
 }
 if(p==='/shops.json'&&!['GET','HEAD'].includes(request.method)){
  return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers:{'Allow':'GET, HEAD','Content-Type':'application/json','Cache-Control':'no-store'}})
 }
 if(url.origin===primary||partner){
  const origin=request.headers.get('Origin')
  if(origin&&origin!==url.origin)return new Response('Origin denied',{status:403})
  // The bound service accepts the original Pages origin only.
  request=new Request(upstream+url.pathname+url.search,request)
  if(origin)request.headers.set('Origin',upstream)
 }else if(url.origin!==upstream)return new Response('Preview disabled',{status:404})
 if(partner&&['/api/joinProgram','/api/referral-qr'].includes(p)){request.headers.delete('Cookie');request.headers.delete('Authorization');return env.PRINTFLIX.fetch(request)}
 if(p==='/api/retailClean')return fileError('Unavailable.',404)
 if(!partner&&(p==='/api/retail'||p==='/api/retailImage'))return retailRoute(request,env)
 if(!partner&&p==='/dashboard')return Response.redirect(primary+'/merchant/overview',302)
 if(p==='/v1/referrals/validate'&&request.method==='POST')return checkReferral(request,env).catch(()=>fileError('Code check temporarily unavailable.'))
 if(p==='/v1/auth/shop/register'&&request.method==='POST'){
  if(Number(request.headers.get('Content-Length'))>10000)return fileError('Request too large.',413)
  const b=await request.clone().json().catch(()=>null)
  if(String(b?.partnerCode||'').trim()){
   const headers=new Headers(request.headers)
   headers.delete('Content-Length')
   const checked=await checkReferral(new Request(upstream+p,{method:'POST',headers,body:JSON.stringify({code:b.partnerCode})}),env).catch(()=>fileError('Code check temporarily unavailable.'))
   if(!checked.ok)return checked
  }
 }
 if(request.method==='POST'&&['/api/ownerDesk','/api/partnerDesk'].includes(p))return storeRoute(request,env,p==='/api/partnerDesk',true).catch(()=>fileError('Support temporarily unavailable.'))
 if(request.method==='POST'&&(p==='/api/store'||p==='/api/partnerSales'))return storeRoute(request,env,p==='/api/partnerSales').catch(()=>fileError('Store unavailable.'))
 if(p==='/api/supplyPhoto'&&request.method==='GET'){
  const id=url.searchParams.get('id')
  if(env.PF_SUPPLY_PHOTOS!=='yes'||!env.RETAIL_IMAGES||!/^[a-f0-9-]{36}$/.test(id))return fileError('Unavailable',404)
  const published=await portalCall(env)('rest/v1/rpc/pf_catalog_photo',{asset:id})
  if(!published.ok||await published.json()!==true)return fileError('Unavailable',404)
  const image=await env.RETAIL_IMAGES.get('wholesale/'+id)
  return image?new Response(image.body,{headers:{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}):fileError('Unavailable',404)
 }
 if(p==='/api/catalog'&&request.method==='GET'){
  const result=await fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_catalog',{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(8500)}).catch(()=>null)
  return result?.ok?Response.json(await result.json(),{headers:{'Cache-Control':'no-store'}}):Response.json([],{status:503})
 }
 if(request.method==='POST'&&['/api/partnerStart','/api/partnerVerify','/api/partnerMe','/api/partnerEnd','/api/shopReferral'].includes(p))return partnerRoute(request,env,p,ctx).catch(()=>fileError('Please try again in a moment.'))
 if(['GET','HEAD'].includes(request.method)&&p==='/download/PrintFlixSetup.exe'&&env.ASSETS){
  const file=await env.ASSETS.fetch(new Request(url.origin+'/PrintFlixSetup.exe',{method:request.method}))
  if(!file.ok)return env.PRINTFLIX.fetch(request)
  const headers=new Headers(file.headers)
  headers.set('Content-Disposition','attachment; filename="PrintFlixSetup.exe"')
  headers.set('Content-Type','application/octet-stream')
  headers.set('Cache-Control','no-store')
  return new Response(file.body,{headers})
 }
 if(request.method==='POST'&&(p==='/api/orderNumber'||p==='/api/orderStatus'))return orderStatusRoute(request,env,p)
 if(request.method==='POST'&&(p==='/v1/agents/heartbeat'||p==='/v1/agents/shop-summary'))return observeService(request,env,ctx,p)
 if(p.startsWith('/v1/agents/print/'))return agentPrint(request,env,p.slice('/v1/agents/print/'.length),ctx)
 if(request.method==='POST'&&['/api/documentOrder','/api/documentRead','/api/documentCommit','/api/counterAction','/api/counterTrack'].includes(p))return documentRoute(request,env,ctx,p)
 if(['GET','HEAD'].includes(request.method)){
  if(p==='/robots.txt')return searchFile(p,[])
  if(!partner&&p==='/shops.json'){
   const rl=checkShopsRate(request)
   if(rl.limited)return Response.json({error:'Rate limit exceeded. Retry in a minute.'},{status:429,headers:{'Retry-After':'60','Cache-Control':'no-store','X-RateLimit-Limit':'60','X-RateLimit-Remaining':'0'}})
   const dir=await resolveDirectory(env,ctx,{timeoutMs:2000,staleTimeoutMs:450,allowStale:true})
   const list=dir.shops||[]
   const enriched=await Promise.all(list.slice(0,50).map(s=>resolveShopDetail(env,ctx,s.id,s)))
   const res=publicShopsJson(enriched,{degraded:dir.degraded})
   res.headers.set('X-RateLimit-Limit','60')
   res.headers.set('X-RateLimit-Remaining',String(rl.remaining))
   return res
  }
  if(!partner&&p==='/llms.txt'){
   const dir=await resolveDirectory(env,ctx,{timeoutMs:1000,staleTimeoutMs:350,allowStale:true})
   return llmsTxt(dir.shops||[])
  }
  if(p.endsWith('/')&&p!=='/'&&(Object.hasOwn(pages,p.slice(0,-1))||Object.hasOwn(guidePages,p.slice(0,-1))||Object.hasOwn(comparePages,p.slice(0,-1))||(p.startsWith('/print-shops/')&&Object.hasOwn(cityConfigs,p.slice('/print-shops/'.length,-1)))))return Response.redirect(url.origin+p.slice(0,-1)+url.search,301)
  const shopPath=p.match(/^\/(s|shop)\/([a-z0-9-]{1,90})\/?$/)
  let path=Object.hasOwn(aliases,p)?aliases[p]:p
  let shops=[]
  const detail=shopPath&&validShop(shopPath[2])
  const cityReq=p.startsWith('/print-shops/')?p.slice('/print-shops/'.length):''
  const isCityReq=Boolean(cityReq&&!cityReq.includes('/'))
  if(!partner&&(p==='/sitemap.xml'||detail||p==='/'||isCityReq)){
   const dir=await resolveDirectory(env,ctx,{
    timeoutMs:detail?2000:p==='/'||isCityReq?1500:5000,
    staleTimeoutMs:detail?1200:p==='/'||isCityReq?450:1500,
    allowStale:true
   })
   shops=dir.shops
   if(p==='/sitemap.xml')return searchFile(p,shops||[],{degraded:dir.degraded})
   if(isCityReq){
    if(!Object.hasOwn(cityConfigs,cityReq)||!cityShops(cityReq,shops||[]).length)return notFoundResponse(p)
    shops=shops||[]
   }else if(detail&&shops){
    let match=shops.find(s=>s.id===shopPath[2])
    if(!match&&dir.cached){
     const freshDir=await resolveDirectory(env,ctx,{timeoutMs:1500,allowStale:false,force:true})
     if(freshDir.shops){shops=freshDir.shops;match=shops.find(s=>s.id===shopPath[2])}
    }
    if(!match){
     const direct=await env.PRINTFLIX.fetch(new Request(upstream+'/v1/public/shops/'+shopPath[2],{headers:{Origin:upstream}})).catch(()=>null)
     if(direct&&!direct.ok)return new Response('Shop unavailable',{status:direct.status,headers:{'X-Robots-Tag':'noindex'}})
     shops=null // QR-only or backend unavailable. Serve the app shell without indexing or structured data.
    }else{
     path='/s/'+shopPath[2]
     const full=await resolveShopDetail(env,ctx,shopPath[2],match)
     if(full)shops=shops.map(s=>s.id===shopPath[2]?full:s)
    }
   }else if(!detail)shops=shops||[]
  }
  const publicSeo=!partner&&(Object.hasOwn(pages,path)||Object.hasOwn(guidePages,path)||Object.hasOwn(comparePages,path)||(isCityReq&&Object.hasOwn(cityConfigs,cityReq)&&cityShops(cityReq,shops||[]).length>0))
  const appRoute=env.PF_RETAIL==='yes'&&/^\/shop\/[a-z0-9-]{1,90}\/products\/?$/.test(p)||partner&&(p==='/'||p==='/dashboard')||/^\/(merchant|orders|track|admin|legal)(\/[^.]*)?$/.test(p)||['/register','/login','/login/owner','/login/register','/login/employee','/partner','/partner/login','/partner/apply','/partner/desk','/contact/supplier','/contact/distribution','/contact/grievance','/contact/deletion'].includes(p)||Boolean(detail)
  const html=publicSeo||appRoute
  const key=html?'/index.html':p
  const passthrough=/^\/(?:api|v1|agent|pickup-qr|download|updates)\//.test(p)||['/icons.js','/agent-version','/qr','/healthz','/readyz','/live'].includes(p)||/^\/(?:shop|s)\/shop-[a-f0-9]{32}\/?$/.test(p)
  if(!passthrough&&!Object.hasOwn(assets,key))return partner?new Response(null,{status:404}):notFoundResponse(p)
  if(!/^\/(shop|s)\/shop-[a-f0-9]{32}\/?$/.test(p)&&Object.hasOwn(assets,key)){
   const content={'mp4':'video/mp4','webp':'image/webp','xml':'application/xml','txt':'text/plain','json':'application/json','html':'text/html','mjs':'text/javascript','js':'text/javascript','webmanifest':'application/manifest+json','ico':'image/x-icon','png':'image/png','svg':'image/svg+xml','css':'text/css'}[key.split('.').pop()]
   const headers={'Content-Type':content+'; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate, no-transform','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' https://rsms.me; connect-src 'self' wss://printflix.in wss://printflix.pages.dev; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
   if(/^\/(?:icon-\d+\.png|printflix-share\.png|favicon\.ico|logo\.svg|press\.svg|printer\.webp|referral\.svg|manifest\.webmanifest)$/.test(key)){
    headers['Content-Type']=content
    headers['Cache-Control']='public, max-age=86400'
    delete headers['X-Robots-Tag']
   }
   const bytes=Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0))
   let body=request.method==='HEAD'?null:new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
   let prices=planCatalog
   if(body&&env.PF_OFFERS==='yes'&&(key.endsWith('/icons.js')||(html&&['/plans','/for-shops','/partners'].includes(path)))){
    headers['Cache-Control']='private, no-store, no-transform'
    try{
     const response=await portalCall(env)('rest/v1/rpc/pf_offers',{})
     if(!response.ok)throw Error()
     const boot=applyOffers(baseBoot,await response.json())
     prices={trialDays:boot.publishedCatalog.trialDays,catalog:boot.catalog,plans:boot.publishedCatalog.plans}
     if(key.endsWith('/icons.js'))body=(await new Response(body).text()).split('window.pfBoot=')[0]+'window.pfBoot='+JSON.stringify(boot)+';'
    }catch{
     if(!key.endsWith('/icons.js'))return new Response('Catalog unavailable. Retry shortly.',{status:503,headers:{'Cache-Control':'no-store'}})
     body=(await new Response(body).text()).split('window.pfBoot=')[0]+'window.pfBoot={catalog:{plans:[]},publishedCatalog:{plans:[],unavailable:true}};'
    }
   }
   if(key==='/counter-setup.mp4'){
    const video=await new Response(new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    headers['Accept-Ranges']='bytes'
    headers['Cache-Control']='public,max-age=3600'
    const parts=/^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range')||'')
    const start=parts?Number(parts[1]):0,end=parts?.[2]?Math.min(Number(parts[2]),video.byteLength-1):video.byteLength-1
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+video.byteLength}})
    if(parts)headers['Content-Range']='bytes '+start+'-'+end+'/'+video.byteLength
    headers['Content-Length']=String(end-start+1)
    return new Response(request.method==='HEAD'?null:video.slice(start,end+1),{status:parts?206:200,headers})
   }
   if(!partner&&html&&(publicSeo||(detail&&shops))){
    if(body)body=publicHtml(await new Response(body).text(),path,shops,prices)
    delete headers['X-Robots-Tag']
    if(env.PF_PAGE_COUNTS==='yes'&&url.origin===primary&&request.method==='GET'&&env.PF_RELAY&&env.PF_PUBLIC_KEY&&ctx?.waitUntil&&
       request.headers.get('Sec-Fetch-Dest')==='document'&&request.headers.get('Sec-GPC')!=='1'&&request.headers.get('DNT')!=='1'&&!request.headers.has('Sec-Purpose')){
     const category=detail?'Shop':isCityReq?'City':p==='/'?'Home':p==='/plans'?'Pricing':p==='/for-shops'?'For shops':'Other public'
     ctx.waitUntil(portalCall(env)('rest/v1/rpc/pf_page_count',{proof:env.PF_RELAY,category}).then(r=>{if(!r.ok)console.warn('Page counter unavailable')}).catch(()=>console.warn('Page counter unavailable')))
    }
   }
   return new Response(body,{headers})
  }
 }
 return partner?new Response(null,{status:404}):env.PRINTFLIX.fetch(request)
}
