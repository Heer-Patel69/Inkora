const upstream='https://printflix-pilot.onrender.com'
export default {
 async fetch(request,env,ctx){
  const source=new URL(request.url)
  if(!['GET','POST','HEAD'].includes(request.method))return new Response('Method not supported',{status:405})
  if(request.headers.has('Origin')&&request.headers.get('Origin')!==source.origin)return new Response('Origin denied',{status:403})
  const url=new URL(upstream)
  url.pathname=source.pathname
  url.search=source.search
  const isStatic=request.method==='GET'&&['/app.js','/style.css','/icons.js','/logo.svg','/press.svg','/printer.webp','/jsqr.js'].includes(url.pathname)
  const headers=new Headers(request.headers)
  headers.delete('Host')
  headers.delete('X-PrintFlix-Origin')
  if(isStatic){headers.delete('Cookie');headers.delete('Authorization')}
  if(headers.has('Origin'))headers.set('Origin',upstream)
  if(request.method==='POST'&&!request.headers.has('Origin'))return new Response('Browser origin required',{status:403})
  const key=new Request(source.origin+source.pathname)
  if(isStatic){const hit=await caches.default.match(key);if(hit)return hit}
  try{
   const response=await fetch(url,{method:request.method,headers,body:request.body,redirect:'manual'})
   const result=new Response(response.body,response)
   if(isStatic&&response.status===200&&!response.headers.has('Set-Cookie')){
    result.headers.set('Cache-Control','public, max-age=120')
    ctx.waitUntil(caches.default.put(key,result.clone()))
   }else result.headers.set('Cache-Control','private, no-store')
   return result
  }catch{return Response.json({error:'Service unavailable. Retry shortly.'},{status:503})}
 }
}
