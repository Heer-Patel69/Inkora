// ops/build-edge.cjs packages only public files. Private requests use the existing binding.
export default {async fetch(request,env){
 const url=new URL(request.url)
 if(url.hostname!=='printflix.pages.dev')return new Response('Preview disabled',{status:404})
 const p=url.pathname
 if(['GET','HEAD'].includes(request.method)){
  const html=p==='/'||/^\/(shops|plans|partners?|merchant|help|admin|orders|track|register|login|s|shop|download|legal|contact|privacy|terms|about|[a-z-]+-policy|[a-z-]+-agreement)(\/[^.]*)?$/.test(p)
  const key=html?'/index.html':p
  if(!/^\/(shop|s)\/shop-[a-f0-9]{32}\/?$/.test(p)&&Object.hasOwn(assets,key)){
   const content={'json':'application/json','html':'text/html','js':'text/javascript','svg':'image/svg+xml','css':'text/css'}[key.split('.').pop()]
   const headers={'Content-Type':content+'; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' https://rsms.me; connect-src 'self' wss://printflix.pages.dev; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
   const bytes=Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0))
   const body=request.method==='HEAD'?null:new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
   return new Response(body,{headers})
  }
 }
 return env.PRINTFLIX.fetch(request)
}}
