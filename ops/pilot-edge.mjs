export class ShopLive {
 constructor(ctx){this.ctx=ctx}
 async fetch(request){
  const sockets=this.ctx.getWebSockets()
  if(request.method==='POST'){
   for(const ws of sockets){
    try{
     if(ws.deserializeAttachment().expires<=Date.now())ws.close(1000,'Session ended')
     else ws.send('refresh')
    }catch{}
   }
   return new Response(null,{status:204})
  }
  if(sockets.length>=24)return new Response(null,{status:429})
  const pair=new WebSocketPair()
  this.ctx.acceptWebSocket(pair[1])
  pair[1].serializeAttachment({expires:Date.now()+600000})
  return new Response(null,{status:101,webSocket:pair[0]})
 }
 webSocketMessage(ws){ws.close(1008,'Receive only')}
 webSocketClose(ws,code){ws.close(code===1000?1000:1001)}
 webSocketError(ws){ws.close(1011)}
}
function room(env,tenant){return env.SHOPS.get(env.SHOPS.idFromName('shop:'+tenant))}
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
  headers.set('X-PrintFlix-Origin',env.ORIGIN_KEY)
  if(source.pathname==='/live'){
   if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket'||request.headers.get('Origin')!==source.origin)return new Response(null,{status:403})
   const auth=await fetch(upstream+'/api/tenant',{headers:{'X-PrintFlix-Origin':env.ORIGIN_KEY,Cookie:request.headers.get('Cookie')||''},redirect:'manual'})
   if(!auth.ok||!auth.headers.get('content-type')?.includes('application/json'))return new Response(null,{status:403})
   const {tenant}=await auth.json()
   if(!tenant)return new Response(null,{status:403})
   return room(env,tenant).fetch('https://internal/socket',{headers:{Upgrade:'websocket'}})
  }
  if(source.pathname==='/api/tenant')return new Response(null,{status:404})
  if(isStatic){headers.delete('Cookie');headers.delete('Authorization')}
  if(headers.has('Origin'))headers.set('Origin',upstream)
  if(request.method==='POST'&&!request.headers.has('Origin'))return new Response('Browser origin required',{status:403})
  const key=new Request(source.origin+source.pathname)
  if(isStatic){const hit=await caches.default.match(key);if(hit)return hit}
  try{
   const response=await fetch(url,{method:request.method,headers,body:request.body,redirect:'manual'})
   const result=new Response(response.body,response)
   const tenant=result.headers.get('X-PrintFlix-Changed')
   result.headers.delete('X-PrintFlix-Changed')
   if(response.ok&&tenant)ctx.waitUntil(room(env,tenant).fetch('https://internal/update',{method:'POST'}))
   if(isStatic&&response.status===200&&!response.headers.has('Set-Cookie')){
    result.headers.set('Cache-Control','public, max-age=120')
    ctx.waitUntil(caches.default.put(key,result.clone()))
   }else result.headers.set('Cache-Control','private, no-store')
   return result
  }catch{return Response.json({error:'Service unavailable. Retry shortly.'},{status:503})}
 }
}
