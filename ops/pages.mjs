// ops/build-edge.cjs packages only public files. Private requests use the existing binding.
export default {async fetch(request,env,ctx){
 const url=new URL(request.url),p=url.pathname,partner=url.origin===partnerOrigin
 if(url.origin===hqOrigin)return hqRoute(request,env,p).catch(()=>new Response('HQ temporarily unavailable',{headers:internalHeaders,status:503}))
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
 if((url.origin===primary||url.hostname==='www.printflix.in')&&['/lander','/lander/'].includes(url.pathname))return Response.redirect(primary+'/',301)
 if(url.hostname==='www.printflix.in')return Response.redirect(primary+url.pathname+url.search,308)
 if(url.origin===primary||partner){
  const origin=request.headers.get('Origin')
  if(origin&&origin!==url.origin)return new Response('Origin denied',{status:403})
  // The bound service accepts the original Pages origin only.
  request=new Request(upstream+url.pathname+url.search,request)
  if(origin)request.headers.set('Origin',upstream)
 }else if(url.origin!==upstream)return new Response('Preview disabled',{status:404})
 if(partner&&['/api/joinProgram','/api/referral-qr'].includes(p)){request.headers.delete('Cookie');request.headers.delete('Authorization');return env.PRINTFLIX.fetch(request)}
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
 if(p==='/api/catalog'&&request.method==='GET'){
  const result=await fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_catalog',{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(8500)}).catch(()=>null)
  return result?.ok?Response.json(await result.json(),{headers:{'Cache-Control':'no-store'}}):Response.json([],{status:503})
 }
 if(request.method==='POST'&&['/api/partnerStart','/api/partnerVerify','/api/partnerMe','/api/partnerEnd','/api/shopReferral'].includes(p))return partnerRoute(request,env,p).catch(()=>fileError('Please try again in a moment.'))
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
  if(p.endsWith('/')&&p!=='/'&&Object.hasOwn(pages,p.slice(0,-1)))return Response.redirect(url.origin+p.slice(0,-1)+url.search,301)
  const shopPath=p.match(/^\/(s|shop)\/([a-z0-9-]{1,90})\/?$/)
  let path=Object.hasOwn(aliases,p)?aliases[p]:p
  let shops=[]
  const detail=shopPath&&validShop(shopPath[2])
  if(!partner&&(p==='/sitemap.xml'||detail||p==='/')){
   let timer
   try{shops=await Promise.race([directoryCards(env),new Promise((_,reject)=>{timer=setTimeout(reject,detail?2000:p==='/'?350:15000)})])}
   catch{if(detail)shops=null
    else if(p!=='/')return new Response('Directory unavailable',{status:503,headers:{'Retry-After':'60'}})}
   finally{clearTimeout(timer)}
   if(p==='/sitemap.xml')return searchFile(p,shops)
   if(detail&&shops){
    if(!shops.some(s=>s.id===shopPath[2])){
     const direct=await env.PRINTFLIX.fetch(new Request(upstream+'/v1/public/shops/'+shopPath[2],{headers:{Origin:upstream}}))
     if(!direct.ok)return new Response('Shop unavailable',{status:direct.status,headers:{'X-Robots-Tag':'noindex'}})
     shops=null // QR-only. Serve the app shell without indexing or structured data.
    }else path='/s/'+shopPath[2]
   }
  }
  const html=partner&&p==='/dashboard'||p==='/'||/^\/(marketplace|security|data-deletion|partner-terms|for-shops|shops|plans|partners?|merchant|help|admin|orders|track|register|login|s|shop|download|legal|contact|acceptable-use|shipping-delivery|data-retention|grievance|privacy|terms|about|[a-z-]+-policy|[a-z-]+-agreement)(\/[^.]*)?$/.test(p)
  const key=html?'/index.html':p
  if(!/^\/(shop|s)\/shop-[a-f0-9]{32}\/?$/.test(p)&&Object.hasOwn(assets,key)){
   const content={'mp4':'video/mp4','xml':'application/xml','txt':'text/plain','json':'application/json','html':'text/html','mjs':'text/javascript','js':'text/javascript','webmanifest':'application/manifest+json','ico':'image/x-icon','png':'image/png','svg':'image/svg+xml','css':'text/css'}[key.split('.').pop()]
   const headers={'Content-Type':content+'; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' https://rsms.me; connect-src 'self' wss://printflix.in wss://printflix.pages.dev; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
   if(/^\/(?:icon-\d+\.png|printflix-share\.png|favicon\.ico|logo\.svg|manifest\.webmanifest)$/.test(key)){
    headers['Content-Type']=content
    headers['Cache-Control']='public, max-age=86400'
    delete headers['X-Robots-Tag']
   }
   const bytes=Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0))
   const pageTitles={'/about':'About PrintFlix','/contact':'Contact PrintFlix','/marketplace':'Wholesale marketplace','/for-shops':'Printing automation for shops','/plans':'PrintFlix plans and pricing','/partners':'Partner programme','/terms':'Terms and conditions','/privacy':'Privacy policy','/refund-policy':'Refund and cancellation','/shipping-policy':'Shipping and delivery','/printing-policy':'Printing policy','/subscription-policy':'Subscription policy','/merchant-agreement':'Merchant agreement','/settlement-policy':'Settlement policy','/partner-terms':'Partner terms','/grievance':'Grievance redressal','/data-deletion':'Data deletion','/acceptable-use':'Acceptable use','/security':'Security','/wholesale-policy':'Wholesale marketplace policy'}
   let body=request.method==='HEAD'?null:new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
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
   if(!partner&&html&&(Object.hasOwn(pages,path)||(detail&&shops))){
    if(body)body=publicHtml(await new Response(body).text(),path,shops)
    delete headers['X-Robots-Tag']
   }
   return new Response(body,{headers})
  }
 }
 return partner?new Response(null,{status:404}):env.PRINTFLIX.fetch(request)
}}
