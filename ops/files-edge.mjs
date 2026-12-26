// Private temporary objects only. Client requests cannot choose object keys.
const filePath=id=>'temporary/pay-at-shop/24h/v1/'+id+'.pdf'
const holdPath=id=>'in-flight/pay-at-shop/v2/'+id+'.pdf'
const fileError=(error,status=503)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}})
async function cleanFile(bucket,key){
 for(let n=0;n<3;n++){
  try{await bucket.delete(key);return}catch{await new Promise(resolve=>setTimeout(resolve,150*2**n))}
 }
 console.error('Temporary document cleanup deferred to lifecycle')
}
async function receiptFiles(env,receipt,erase){
 const rpc=async(op,removed=[])=>{
  const result=await printRpc(env,'pf_file_retention',{op,receipt,removed})
  if(!result.ok)throw Error('Retention unavailable')
  return result.json()
 }
 if(erase){
  const pending=await rpc(erase==='terminal'?'terminal':'erase')
  if(pending?.object){
   await env.PRINT_DOCS.delete([filePath(pending.object),holdPath(pending.object)])
   await rpc('ack',[pending.object])
  }
 }
 return rpc('status')
}
async function documentRoute(request,env,ctx,path){
 const bucket=env.PRINT_DOCS
 if(path==='/api/documentCommit')return fileError('Unavailable',404)
 if(!bucket&&path.startsWith('/api/document'))return fileError('Document storage unavailable')
 if(path==='/api/documentOrder'&&Number(request.headers.get('Content-Length'))>25165824)return fileError('Upload exceeds 24 MB.',413)
 const tracking=path==='/api/counterTrack'&&env.PF_RETENTION==='yes'?await boundedJSON(request,1024).catch(()=>null):null
 const r=await env.PRINTFLIX.fetch(request)
 if(!r.ok)return r
 const object=r.headers.get('X-PF-Object')
 if(tracking?.tracking&&bucket){
  const order=await r.json()
  if(order.documentMode==='UPLOADED'){
   try{order.files=await receiptFiles(env,tracking.tracking,object?'terminal':tracking.erase==='confirm')}
   catch{
    // Preserve existing terminal cleanup if the new retention RPC is offline.
    if(object&&/^[0-9a-f-]{36}$/.test(object))ctx.waitUntil(Promise.all([cleanFile(bucket,filePath(object)),cleanFile(bucket,holdPath(object))]))
    order.files={unavailable:true}
   }
  }
  return Response.json(order,{headers:{'Cache-Control':'private, no-store'}})
 }
 if(!object||!/^[0-9a-f-]{36}$/.test(object)){
  return path.startsWith('/api/document')?fileError('Document unavailable.',404):r
 }
 const key=filePath(object)
 if(path==='/api/documentOrder'){
  const ticket=r.headers.get('X-PF-Ticket')
  if(!ticket||!r.body)return fileError('Missing document')
  // R2 must durably accept the full PDF before an order becomes visible.
  try{
   const pdf=await r.arrayBuffer()
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pdf)),x=>x.toString(16).padStart(2,'0')).join('')
   if(env.PF_RETENTION==='yes'){
    const staged=await printRpc(env,'pf_file_retention',{op:'stage',removed:[object]})
    if(!staged.ok)throw Error('Unable to schedule cleanup')
   }
   await bucket.put(key,pdf,{httpMetadata:{contentType:'application/pdf'},customMetadata:{sha,pages:r.headers.get('X-PF-Pages')||'',orientation:r.headers.get('X-PF-Orientation')||'portrait'}})
  }catch{return fileError('Storage busy. Retry this order.')}
  const url=new URL(request.url)
  const result=await env.PRINTFLIX.fetch(new Request(url.origin+'/api/documentCommit',{method:'POST',headers:{Origin:url.origin,'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify({ticket})}))
  if(!result.ok){
   if(result.status>=400&&result.status<500)ctx.waitUntil(cleanFile(bucket,key))
   return result
  }
  const {order,stored}=await result.json()
  if(!stored)ctx.waitUntil(cleanFile(bucket,key))
  return Response.json(order,{headers:{'Cache-Control':'no-store'}})
 }
 if(path==='/api/documentRead'){
  const file=await bucket.get(key)
  if(!file||file.uploaded&&Date.now()-file.uploaded.getTime()>=86400000)return fileError('Print file is no longer available.',410)
  return new Response(file.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="PrintFlix.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }
 ctx.waitUntil(Promise.all([cleanFile(bucket,key),cleanFile(bucket,holdPath(object))]))
 const response=new Response(r.body,r)
 response.headers.delete('X-PF-Object')
 return response
}

// Protocol 2 is separate from legacy fixture and monitor clients.
// Derive both tenant and device from the live, revocable Worker session every time.
async function reconcileCloud(env,shop,device,identity){
 const rpc=removed=>fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_dispatch_cleanup',{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify({sid:shop,pc:device,printer:identity,proof:env.PF_RELAY,removed})})
 const r=await rpc([])
 if(!r.ok)return
 const ids=await r.json()
 if(!Array.isArray(ids)||!ids.length||ids.length>5||ids.some(id=>!/^[a-f0-9-]{36}$/.test(id)))return
 await env.PRINT_DOCS.delete(ids.flatMap(id=>[filePath(id),holdPath(id)]))
 await rpc(ids)
}
const cleanupByShop=new Map()
async function agentPrint(request,env,op,ctx){
 if(request.method!=='POST'||request.headers.has('Origin')||request.headers.get('X-InkOra')!=='agent'||!/^Bearer [0-9a-f]{76}$/.test(request.headers.get('Authorization')||''))return fileError('Unauthorized',403)
 if(!env.PF_RELAY||!env.PF_PUBLIC_KEY||!env.PRINT_DOCS)return Response.json({physical:false})
 if(!(Number(request.headers.get('Content-Length'))>0&&Number(request.headers.get('Content-Length'))<=4096))return fileError('Bad input',400)
 const b=await request.json().catch(()=>null)
 if(!b||!['claim','document','start','review'].includes(op)||typeof b.identity!=='string'||!b.identity||b.identity.length>256)return fileError('Bad request',400)
 const session=await env.PRINTFLIX.fetch(new Request('https://printflix.pages.dev/v1/agents/heartbeat',{method:'POST',headers:{'X-InkOra':'agent',Authorization:request.headers.get('Authorization')},body:'{}'}))
 if(!session.ok)return fileError('Pair this PC again',403)
 const {shop,device}=await session.json()
 if(!shop||!device)return fileError('Missing device',403)
 if(op==='claim'&&Date.now()>(cleanupByShop.get(shop)||0)){
  for(const [id,until] of cleanupByShop)if(until<=Date.now())cleanupByShop.delete(id)
  cleanupByShop.set(shop,Date.now()+60000)
  ctx.waitUntil(reconcileCloud(env,shop,device,b.identity).catch(()=>console.error('Printer cleanup deferred')))
 }
 const relay=async op=>fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_dispatch',{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify({sid:shop,pc:device,printer:b.identity,proof:env.PF_RELAY,op,ticket:op==='claim'?null:b.ticket,colour:b.colour===true,duplex:b.duplex===true})})
 // Preserve an in-flight copy outside the draft lifecycle before consuming
 // the one-shot start. An uncertain start must not be retried.
 if(op==='start'){
  const lease=await relay('document')
  if(!lease.ok)return fileError('Inactive lease',409)
  const active=await lease.json()
  if(!active?.object)return fileError('Inactive lease',409)
  const pdf=await env.PRINT_DOCS.get(filePath(active.object))
  if(!pdf||pdf.uploaded&&Date.now()-pdf.uploaded.getTime()>=86400000)return fileError('Document missing',410)
  await env.PRINT_DOCS.put(holdPath(active.object),pdf.body,{customMetadata:pdf.customMetadata})
 }
 if(op==='review'&&Number.isInteger(b.ippId)&&b.ippId>0&&/^[A-F0-9]{10}$/.test(b.id)&&Number.isInteger(b.impressions)&&Number.isInteger(b.sheets)){
  const result=await printRpc(env,'pf_complete_print',{sid:shop,pc:device,printer:b.identity,ticket:b.ticket,job_code:b.id,ipp_id:b.ippId,impressions:b.impressions,sheets:b.sheets})
  if(result.ok&&(await result.json())?.ok===true){
   ctx.waitUntil(reconcileCloud(env,shop,device,b.identity).catch(()=>console.error('Printer cleanup deferred')))
   return Response.json({ok:true})
  }
  if(result.status>=500)return fileError('Completion pending',503)
 }
 const rpc=await relay(op)
 if(!rpc.ok)return op==='claim'&&rpc.status<500?Response.json({physical:false}):fileError('Dispatch unavailable',409)
 const job=await rpc.json()
 if(!job)return op==='claim'?Response.json({physical:false}):fileError('Inactive lease',409)
 if(op==='start'||op==='review')return job.ok===true?Response.json({ok:true}):fileError('Rejected attempt',409)
 const key=filePath(job.object)
 const file=op==='claim'?await env.PRINT_DOCS.head(key):await env.PRINT_DOCS.get(key)
 if(!file||file.uploaded&&Date.now()-file.uploaded.getTime()>=86400000)return fileError('Document missing',410)
 const {sha,pages,orientation}=file.customMetadata||{}
 if(!/^[a-f0-9]{64}$/.test(sha)||!Number.isInteger(+pages)||+pages<job.sides||+pages>2*job.sides)return fileError('Invalid print manifest',409)
 if(op==='document')return new Response(file.body,{headers:{'Content-Type':'application/pdf','X-InkOra-SHA256':sha,'Cache-Control':'private,no-store'}})
 return Response.json({authorization:'SHOP_PRINT_V2',id:job.job.replaceAll('-','').slice(0,10).toUpperCase(),ticket:job.ticket,physical:true,identity:b.identity,copies:1,duplex:job.duplex,landscape:orientation==='landscape',colour:Array(+pages).fill(job.colour)},{headers:{'Cache-Control':'no-store'}})
}

// The existing Worker authenticates the paired PC. Sample only service
// heartbeats and queue health, never credentials, file data or printer names.
const seenReports=new Map()
async function observeService(request,env,ctx,path){
 const summary=path==='/v1/agents/shop-summary'
 const size=Number(request.headers.get('Content-Length'))
 if(!env.PF_RELAY||!env.PF_PUBLIC_KEY||!(size>0&&size<=65536))return env.PRINTFLIX.fetch(request)
 const copy=request.clone()
 const response=await env.PRINTFLIX.fetch(request)
 if(!response.ok)return response
 const receipt=response.clone()
 const panel=summary?copy.clone():null
 ctx.waitUntil((async()=>{
  const b=await copy.json()
  if(summary?b?.testProtocol!==1||!Array.isArray(b.local):b?.kind!=='Service')return
  const session=await receipt.json()
  const sid=summary?session.shopId:session.shop
  const pc=summary?session.pcs?.[0]?.[0]:session.device
  if(!sid||!pc)return
  const key=sid+'/'+pc+'/'+path,now=Date.now()
  if(seenReports.get(key)>now)return
  for(const [k,until] of seenReports)if(until<=now)seenReports.delete(k)
  seenReports.set(key,now+5000)
  const readings=summary?Object.fromEntries(b.local.slice(0,40)
   .filter(q=>/^[a-f0-9]{32}$/.test(q?.identity)&&typeof q.status==='string')
   .map(q=>[q.identity,q.status.slice(0,32)])):null
  const r=await fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/pf_service_status',{
   method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({sid,pc,proof:env.PF_RELAY,readings})})
  if(!r.ok)console.error('Service status unavailable',r.status)
 })().catch(()=>console.error('Service status deferred')))
 // The upstream pairing determines the shop and PC, never client-supplied IDs.
 if(panel)try{
  const payload=await panel.json()
  if(payload.panel===1&&Array.isArray(payload.local)){
   const session=await response.clone().json(),pc=session.pcs?.[0]?.[0]
   const devices=payload.local.slice(0,40).filter(q=>/^[a-f0-9]{32}$/.test(q?.identity)).map(q=>({
    identity:q.identity,name:String(q.name||'Printer').slice(0,110),copies:q.copies||undefined
   }))
   const notices=env.PF_ORDER_NOTICES==='yes'
   const result=await printRpc(env,notices?'pf_agent_notices':'pf_agent_panel',{sid:session.shopId,pc,devices},AbortSignal.timeout(3000))
   if(result.ok){
    const payload=await result.json()
    const numbers=notices?payload?.orderNumbers:payload
    if(Array.isArray(numbers))return Response.json({...session,orderNumbers:numbers,orderStages:notices?payload.orderStages:undefined},{headers:{'Cache-Control':'no-store'}})
   }
  }
 }catch{ /* A meter outage must not interrupt printing. */ }
 return response
}

// Only the issuer can return a private credential, and callers cannot choose
// the number it issues. Public lookups get a status projection only.
function printRpc(env,name,values,signal){
 return fetch('https://jubnhtoicvrstekwvuyx.supabase.co/rest/v1/rpc/'+name,{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json'},signal,body:JSON.stringify({...values,proof:env.PF_RELAY})})
}
async function orderStatusRoute(request,env,path){
 if(!env.PF_RELAY)return fileError('Tracking temporarily unavailable.')
 if(request.headers.get('X-InkOra')!=='1'||Number(request.headers.get('Content-Length'))>128)return fileError('Invalid request.',400)
 const issue=path==='/api/orderNumber'
 const number=issue?crypto.getRandomValues(new Uint8Array(6)).reduce((v,b)=>v*256+b,0).toString().padStart(15,'0'):(await request.json().catch(()=>null))?.number
 if(!issue&&typeof number==='string'&&/^[1-9]\d{3,11}$/.test(number)&&Number(number)>1000){
  const result=await printRpc(env,'pf_number_status',{num:Number(number)})
  if(!result.ok)return fileError('Please try again shortly.',503)
  const status=await result.json()
  if(!status)return fileError('Order not found. Check the number.',404)
  const {state,phase,eta,quote}=status
  return Response.json({state,phase,eta,quote:{automation:!!quote?.automation}},{headers:{'Cache-Control':'private, no-store'}})
 }
 if(typeof number!=='string'||!/^\d{15}$/.test(number))return fileError('Check your order number.',400)
 const enc=new TextEncoder()
 const secret=await crypto.subtle.importKey('raw',enc.encode(env.PF_RELAY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const tag=await crypto.subtle.sign('HMAC',secret,enc.encode('printflix/order-status/v1/'+number))
 const hex=Array.from(new Uint8Array(tag,0,16),v=>v.toString(16).padStart(2,'0')).join('')
 const tracking=hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')
 const headers={'Cache-Control':'private, no-store'}
 if(issue)return Response.json({number,tracking},{headers})
 const reply=await env.PRINTFLIX.fetch(new Request(upstream+'/api/counterTrack',{method:'POST',headers:{Origin:upstream,'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify({tracking})}))
 if(!reply.ok)return reply.status===404?fileError('Order not found. Check the number.',404):fileError('Please try again shortly.')
 const {state,phase,quote}=await reply.json()
 return Response.json({state,phase,quote:{automation:!!quote?.automation}},{headers})
}

async function partnerRoute(request,env,p,ctx){
 if(request.headers.get('Origin')!==upstream||request.headers.get('X-InkOra')!=='1'||Number(request.headers.get('Content-Length'))>1024)return fileError('Invalid request.',400)
 const b=await request.json().catch(()=>null)
 if(!b||typeof b!=='object')return fileError('Invalid request.',400)
 const shop=p==='/api/shopReferral'
 const token=request.headers.get('cookie')?.match(shop?/(?:^|; *)__Host-pf=([\w.-]+)/:/(?:^|; *)__Host-pfPartner=([\w.-]+)/)?.[1]
 const send=(data,key)=>Response.json(data,{headers:{'Cache-Control':'private, no-store',...(key===undefined?{}:{'Set-Cookie':'__Host-pfPartner='+key+'; HttpOnly; Secure; Path=/; SameSite=Strict; Max-Age='+(key?900:0)})}})
 const call=(endpoint,body,jwt)=>fetch('https://jubnhtoicvrstekwvuyx.supabase.co/'+endpoint,{method:'POST',redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
 if(p==='/api/partnerEnd'){
  if(token)await call('auth/v1/logout?scope=local',{},token).catch(()=>{})
  return send({},'')
 }
 let access=token
 if(p==='/api/partnerStart'||p==='/api/partnerVerify'){
  const email=String(b.email||'').trim().toLowerCase()
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>120)return fileError('Check your email address.',400)
  const allowed=await printRpc(env,'pf_partner_can_login',{contact:email},AbortSignal.timeout(8000))
  if(!allowed.ok)return fileError('Partner access is temporarily unavailable.')
  const eligible=await allowed.json()
  if(p==='/api/partnerStart'){
   if(eligible===true){
    const work=call('auth/v1/otp',{email,create_user:true}).catch(()=>{})
    if(ctx?.waitUntil)ctx.waitUntil(work);else await work
   }
   return send({sent:true})
  }
  if(eligible!==true||!/^\d{6,10}$/.test(b.code))return fileError('Check the code or request a new one.',400)
  const result=await call('auth/v1/verify',{email,token:b.code,type:'email'})
  if(!result.ok)return fileError('Check the code or request a new one.',400)
  access=(await result.json()).access_token
 }
 if(!access)return send({signedIn:false})
 const code=String(b.code??'').trim().toUpperCase().replace(/^([A-Z]{1,8})([0-9]{5})$/,(_,a,b)=>a+'-'+b)
 if(shop&&b.code!==undefined&&!/^[A-Z]{1,8}-[0-9]{5}$/.test(code))return fileError('Use a partner code like JIYA12345.',400)
 const response=await call('rest/v1/rpc/'+(shop?'pf_shop_referral':'pf_partner_portal'),shop&&code?{p_code:code}:{},access)
 if(!response.ok)return fileError(response.status===401?'Sign in again to continue.':'Account details are unavailable. Please retry.',response.status)
 const result=await response.json()
 if(result.code)result.code=result.code.replace('-','')
 return send({...result,signedIn:true},access===token?undefined:access)
}

async function checkReferral(request,env){
 if(request.headers.get('Origin')!==upstream||request.headers.get('X-InkOra')!=='1'||Number(request.headers.get('Content-Length'))>512)return fileError('Invalid request.',400)
 const data=await request.clone().json().catch(()=>null)
 const code=String(data?.code||'').trim().toUpperCase()
 if(!/^[A-Z]{1,8}-?\d{5}$/.test(code))return fileError('Code not found.',400)
 const ip=request.headers.get('CF-Connecting-IP')||'unknown'
 const key=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.PF_RELAY+'|referral|'+ip))
 const client_key=[...new Uint8Array(key)].map(c=>c.toString(16).padStart(2,'0')).join('')
 const r=await printRpc(env,'pf_referral_check',{k:code,client_key},AbortSignal.timeout(6000))
 if(!r.ok)return fileError('Code check temporarily unavailable.')
 const result=await r.json()
 if(!result?.valid)return fileError(result?.error||'Code check temporarily unavailable.',result?.limited?429:400)
 return Response.json({valid:true,code:code.replace('-','')},{headers:{'Cache-Control':'no-store'}})
}
