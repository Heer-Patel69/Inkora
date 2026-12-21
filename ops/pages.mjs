// ops/build-edge.cjs packages only public files. Private requests use the existing binding.
export default {async fetch(request,env,ctx){
 const url=new URL(request.url)
 if(url.hostname!=='printflix.pages.dev')return new Response('Preview disabled',{status:404})
 const p=url.pathname
 if(request.method==='POST'&&(p==='/v1/agents/heartbeat'||p==='/v1/agents/shop-summary'))return observeService(request,env,ctx,p)
 if(p.startsWith('/v1/agents/print/'))return agentPrint(request,env,p.slice('/v1/agents/print/'.length),ctx)
 if(request.method==='POST'&&['/api/documentOrder','/api/documentRead','/api/documentCommit','/api/counterAction','/api/counterTrack'].includes(p))return documentRoute(request,env,ctx,p)
 if(['GET','HEAD'].includes(request.method)){
  const html=p==='/'||/^\/(marketplace|security|data-deletion|partner-terms|for-shops|shops|plans|partners?|merchant|help|admin|orders|track|register|login|s|shop|download|legal|contact|acceptable-use|shipping-delivery|data-retention|grievance|privacy|terms|about|[a-z-]+-policy|[a-z-]+-agreement)(\/[^.]*)?$/.test(p)
  const key=html?'/index.html':p
  if(!/^\/(shop|s)\/shop-[a-f0-9]{32}\/?$/.test(p)&&Object.hasOwn(assets,key)){
   const content={'xml':'application/xml','txt':'text/plain','json':'application/json','html':'text/html','mjs':'text/javascript','js':'text/javascript','svg':'image/svg+xml','css':'text/css'}[key.split('.').pop()]
   const headers={'Content-Type':content+'; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' https://rsms.me; connect-src 'self' wss://printflix.pages.dev; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
   const bytes=Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0))
   const pageTitles={'/about':'About PrintFlix','/contact':'Contact PrintFlix','/marketplace':'Wholesale marketplace','/for-shops':'Printing automation for shops','/plans':'PrintFlix plans and pricing','/partners':'Partner programme','/terms':'Terms and conditions','/privacy':'Privacy policy','/refund-policy':'Refund and cancellation','/shipping-policy':'Shipping and delivery','/printing-policy':'Printing policy','/subscription-policy':'Subscription policy','/merchant-agreement':'Merchant agreement','/settlement-policy':'Settlement policy','/partner-terms':'Partner terms','/grievance':'Grievance redressal','/data-deletion':'Data deletion','/acceptable-use':'Acceptable use','/security':'Security','/wholesale-policy':'Wholesale marketplace policy'}
   let body=request.method==='HEAD'?null:new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
   if(body&&html&&pageTitles[p]){
    body=(await new Response(body).text()).replace(/<title>[^<]*<\/title>/,'<title>'+pageTitles[p]+' | PrintFlix</title>').replace(/<meta name="description" content="[^"]*">/,'<meta name="description" content="'+pageTitles[p]+' — current PrintFlix pilot information for India.">')
   }
   if(pageTitles[p]||p==='/')delete headers['X-Robots-Tag']
   return new Response(body,{headers})
  }
 }
 return env.PRINTFLIX.fetch(request)
}}
