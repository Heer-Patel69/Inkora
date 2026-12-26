const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
async function digest(value){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))))}
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const invalid=()=>reply({error:'Invalid or expired pairing credentials.',code:'PAIR_INVALID'},403)
async function deviceRoute(req,env,path){
 if(req.method!=='POST')return invalid()
 const native=path.startsWith('/v1/agents/')
 if(native?(req.headers.has('Origin')||req.headers.get('X-InkOra')!=='agent'):(req.headers.get('X-InkOra')!=='1'||req.headers.get('Origin')!==new URL(req.url).origin))return invalid()
 if(+req.headers.get('Content-Length')>65536)return reply({error:'Payload too large'},413)
 let b
 try{b=await req.json()}catch{return invalid()}
 if(!b||typeof b!=='object')return invalid()
 let tenant,prefix,credential
 if(native){
  const pair=path.endsWith('/pair')
  const raw=pair?String(b.code||'').toLowerCase():String(req.headers.get('Authorization')||'').replace(/^Bearer /,'')
  if(!(pair?/^[a-f0-9]{32}$/:/^[a-f0-9]{76}$/).test(raw))return invalid()
  prefix=raw.slice(0,12)
  credential=await digest(raw)
 }else{
  const auth=await fetch(upstream+'/api/tenant',{headers:{'X-PrintFlix-Origin':env.ORIGIN_KEY,Cookie:req.headers.get('Cookie')||''},redirect:'manual'})
  if(!auth.ok)return reply({error:'Sign in as the shop owner.'},403)
  tenant=(await auth.json()).tenant
  if(!tenant)return invalid()
  prefix=(await digest(tenant)).slice(0,12)
 }
 return env.SHOPS.get(env.SHOPS.idFromName('shop:'+prefix)).fetch('https://internal'+path,{method:'POST',body:JSON.stringify({tenant,prefix,credential,b})})
}
export class ShopLive {
 constructor(ctx){this.ctx=ctx}
 async devices(request,path){
  const {tenant,prefix,credential,b}=await request.json()
  const storage=this.ctx.storage
  const owner=await storage.get('tenant')
  if(tenant&&owner&&owner!==tenant)return invalid()
  if(path==='/api/pairAgent'&&tenant){
   const code=prefix+random(10)
   await storage.put({tenant,pair:{hash:await digest(code),expires:Date.now()+300000}})
   return reply({code:code.toUpperCase()})
  }
  if(!owner)return tenant?reply({devices:[]}):invalid()
  if(path==='/v1/agents/pair'){
   const secret=prefix+random(32),device=random(12),hash=await digest(secret)
   const accepted=await storage.transaction(async tx=>{
    const grant=await tx.get('pair')
    if(!grant||grant.hash!==credential||grant.expires<=Date.now())return false
    const registry=await tx.get('devices')||[]
    if(registry.length>=8)return false
    await tx.put('devices',[...registry,{hash,device,pc:String(b.pc||'Windows').slice(0,64)}])
    await tx.delete('pair');return true
   })
   if(!accepted)return invalid()
   return reply({device,secret,shop:owner,shopName:'PrintFlix',replaced:false})
  }
  const devices=await storage.get('devices')||[]
  this.live??=new Map()
  if(path==='/api/deviceStatus'&&tenant){
   return reply({devices:devices.map(({hash,...d})=>{
    const info=this.live.get(hash),online=!!info&&Date.now()-info.seen<120000
    return {...d,seen:info?.seen,version:info?.version,online,local:online&&Date.now()-info.observed<45000?info.local:[]}
   })})
  }
  if(path==='/api/disconnectAgent'&&tenant){
   const item=devices.find(d=>d.device===b.id)
   if(!item)return invalid()
   await storage.put('devices',devices.filter(d=>d!==item))
   this.live.delete(item.hash)
   return reply({ok:true})
  }
  const d=devices.find(d=>d.hash===credential)
  if(!d)return reply({error:'Re-pair this device',code:'TOKEN_REVOKED'},403)
  const info=this.live.get(credential)||{}
  info.seen=Date.now()
  if(b.version)info.version=String(b.version).slice(0,24)
  this.live.set(credential,info)
  if(path==='/v1/agents/shop-summary'){
   info.observed=Date.now()
   info.local=(Array.isArray(b.local)?b.local:[]).filter(Boolean).slice(0,30).map(q=>({
    name:String(q.name||'Printer').slice(0,110),status:String(q.status||'Unknown').slice(0,48),
    impressions:Number.isSafeInteger(q.impressions)&&q.impressions>=0?q.impressions:null,ink:String(q.ink||'Not reported').slice(0,100)
   }))
   return reply({shop:'PrintFlix',shopId:owner,paired:true,printers:info.local.map(q=>[q.name,'Monitor only',q.status]),pcs:[[d.device,d.pc,'This PC','Online',new Date().toISOString(),info.version||'-',String(info.local.length)]],jobs:[],faults:[]})
  }
  if(path==='/v1/agents/heartbeat'||path==='/v1/agents/jobs/claim')return reply({ok:true,shop:owner,device:d.device,physical:false,printers:[],commands:[],heartbeatIntervalSeconds:60})
  return reply({error:'Cloud dispatch and offline imports paused.'},409)
 }
 async fetch(request){
  const path=new URL(request.url).pathname
  if(path.startsWith('/api/')||path.startsWith('/v1/'))return this.devices(request,path)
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
async function room(env,tenant){return env.SHOPS.get(env.SHOPS.idFromName('shop:'+(await digest(tenant)).slice(0,12)))}
const upstream='https://printflix-pilot.onrender.com'
export default {
 async scheduled(event,env){
  if(env.PF_RETENTION!=='yes')return
  if(!env.PF_RELAY||!env.PRINT_DOCS||!env.PF_PUBLIC_KEY)throw Error('Check document cleanup bindings')
  const rpc=async(op,removed=[])=>{
   const r=await fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_file_retention',{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify({op,proof:env.PF_RELAY,removed})})
   if(!r.ok)throw Error('Document cleanup unavailable')
   return r.json()
  }
  for(let batch=0;batch<10;batch++){
   const ids=await rpc('due')
   if(!Array.isArray(ids)||ids.length>50||ids.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('Unexpected cleanup records')
   if(!ids.length)return
   await env.PRINT_DOCS.delete(ids.flatMap(id=>['temporary/pay-at-shop/24h/v1/'+id+'.pdf','in-flight/pay-at-shop/v2/'+id+'.pdf']))
   await rpc('ack',ids)
   if(ids.length<50)return
  }
  console.warn('Print cleanup backlog exceeds one sweep')
 },
 async fetch(request,env,ctx){
  const source=new URL(request.url)
  if(env.PF_BINDING_ONLY==='yes'&&(!env.ORIGIN_KEY||!env.PF_BINDING_KEY))return new Response('Service unavailable',{status:503})
  if(env.PF_BINDING_ONLY==='yes'&&request.headers.get('X-PF-Binding')!==env.PF_BINDING_KEY)return new Response(null,{status:403})
  if(!['GET','POST','HEAD'].includes(request.method))return new Response('Method not supported',{status:405})
  if(request.headers.has('Origin')&&request.headers.get('Origin')!==source.origin)return new Response('Origin denied',{status:403})
  if(source.pathname==='/v1/agents/update-manifest'&&request.method==='GET')source.pathname='/updates/windows.json'
  if(['/api/deviceStatus','/api/pairAgent','/api/disconnectAgent'].includes(source.pathname)||source.pathname.startsWith('/v1/agents/'))return deviceRoute(request,env,source.pathname)
  const url=new URL(upstream)
  url.pathname=source.pathname
  url.search=source.search
  const isStatic=request.method==='GET'&&['/app.js','/style.css','/icons.js','/logo.svg','/press.svg','/printer.webp','/jsqr.js'].includes(url.pathname)
  const headers=new Headers(request.headers)
  headers.delete('Host')
  headers.delete('X-PF-Binding')
  headers.set('X-PrintFlix-Origin',env.ORIGIN_KEY)
  if(source.pathname==='/live'){
   if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket'||request.headers.get('Origin')!==source.origin)return new Response(null,{status:403})
   const auth=await fetch(upstream+'/api/tenant',{headers:{'X-PrintFlix-Origin':env.ORIGIN_KEY,Cookie:request.headers.get('Cookie')||''},redirect:'manual'})
   if(!auth.ok||!auth.headers.get('content-type')?.includes('application/json'))return new Response(null,{status:403})
   const {tenant}=await auth.json()
   if(!tenant)return new Response(null,{status:403})
   return (await room(env,tenant)).fetch('https://internal/socket',{headers:{Upgrade:'websocket'}})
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
   if(response.ok&&tenant)ctx.waitUntil((await room(env,tenant)).fetch('https://internal/update',{method:'POST'}))
   if(isStatic&&response.status===200&&!response.headers.has('Set-Cookie')){
    result.headers.set('Cache-Control','public, max-age=120')
    ctx.waitUntil(caches.default.put(key,result.clone()))
   }else result.headers.set('Cache-Control','private, no-store')
   return result
  }catch{return Response.json({error:'Service unavailable. Retry shortly.'},{status:503})}
 }
}
