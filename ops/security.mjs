// These are staging ceilings per minute. Database checks require the existing private relay.
const ceilings={
 login:[12,120,480,2500],register:[5,60,240,600],recovery:[4,40,200,500],code:[5,100,400,1200],
 confirm:[15,150,600,2500],pair:[15,120,600,1800],agent:[600,3000,10000,50000],
 upload:[80,400,2000,5000],commit:[60,300,1200,5000],status:[180,900,4000,20000],
 catalog:[150,800,5000,20000],export:[10,100,400,500],hq:[120,600,1800,6000],
 contact:[8,80,360,800],webhook:[200,1000,6000,20000],download:[100,500,2000,6000],write:[150,800,3000,15000]
}
function securityRoute(p,op){
 if(p==='/api/hq')return ({start:'code',verify:'confirm',accept:'confirm',prepare:'export',download:'export'})[op]||'hq'
 if(p.startsWith('/v1/agents/'))return p.endsWith('/pair')?'pair':'agent'
 if(p.startsWith('/v1/webhooks/'))return 'webhook'
 return ({'/api/recover':'recovery','/api/changePassword':'recovery','/api/partnerStart':'code','/api/partnerVerify':'confirm',
 '/api/staffStart':'code','/api/staffVerify':'confirm','/v1/auth/shop/register':'register','/v1/auth/shop/login':'login',
 '/api/documentOrder':'upload','/api/documentRead':'download','/api/counterAction':'commit','/api/counterRequest':'commit','/api/pairAgent':'pair',
 '/api/contactEmail':'contact','/api/businessContact':'contact','/api/joinProgram':'contact','/api/orderStatus':'status','/api/orderNumber':'status','/api/counterTrack':'status',
 '/api/retail':'commit','/api/retailImage':'catalog','/api/catalog':'catalog','/shops.json':'catalog'})[p]||'write'
}
const b64url=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const bytesOf=s=>new TextEncoder().encode(s)
async function boundedJSON(req,max){
 if(!req.body||Number(req.headers.get('Content-Length'))>max)throw Error('size')
 const reader=req.clone().body.getReader(),parts=[]
 let n=0
 for(;;){
  const {done,value}=await reader.read()
  if(done)break
  if((n+=value.length)>max){reader.cancel().catch(()=>{});throw Error('size')}
  parts.push(value)
 }
 const parsed=JSON.parse(await new Blob(parts).text())
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('object')
 return parsed
}
function networkOf(ip){
 if(!ip.includes(':'))return ip.split('.').slice(0,3).join('.')
 const [a,b='']=ip.split('::')
 const left=a?a.split(':'):[]
 const tail=b?b.split(':'):[]
 return [...left,...Array(Math.max(0,8-left.length-tail.length)).fill('0'),...tail].slice(0,4).map(x=>parseInt(x,16).toString(16)).join(':')
}
async function challengeOK(env,request,action,host){
 const token=request.headers.get('X-PF-Challenge')
 if(!env.TURNSTILE_SECRET||!token||token.length>2048)return false
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',
  body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:request.headers.get('CF-Connecting-IP')}),signal:AbortSignal.timeout(5000)})
 if(!r.ok)return false
 const d=await r.json(),age=Date.now()-Date.parse(d.challenge_ts)
 return d.success===true&&d.hostname===host&&d.action===action&&age>=-5000&&age<=300000
}
async function protectedRoute(req,env,ctx,next){
 const url=new URL(req.url),p=url.pathname,origin=url.origin,enabled=env.PF_SECURITY==='enforce'
 const recovery=['/recover','/recover.js','/api/recover','/api/changePassword'].includes(p)
 if(![primary,hqOrigin,partnerOrigin].includes(origin)){
  if(recovery||enabled&&origin===upstream&&(/^\/(api|v1)\//.test(p)||req.method==='POST'))return fileError('Use PrintFlix.',403)
  return next(req,env,ctx)
 }
 const realm=origin===hqOrigin?'hq':origin===partnerOrigin?'partner':'site'
 const contact=p==='/api/contactEmail'||p==='/confirm-contact'
 if(contact&&(!enabled||realm!=='site'||env.PF_CONTACT_EMAIL!=='yes'))return fileError('Unavailable.',404)
 if(contact&&p==='/confirm-contact'){
  if(url.search)return new Response(null,{status:303,headers:{...internalHeaders,Location:'/confirm-contact'}})
  return new Response('<!doctype html><title>PrintFlix · Email change</title><h1>Check both inboxes</h1><p>Confirm both emails before signing in with the new address. If a link expired, request another change.</p><a href="/login/owner">Sign in</a>',{headers:{...internalHeaders,'Content-Type':'text/html; charset=utf-8'}})
 }
 if(recovery&&(!enabled||env.PF_RECOVERY!=='yes'))return fileError('Account recovery is not enabled yet.',503)
 if(recovery&&req.method==='GET')return recoveryPage(req,url,realm)
 if(enabled&&/^\/(?:api\/staff|v1\/admin)/i.test(p))return fileError('Use PrintFlix HQ.',404)
 if(!enabled||!(/^\/(api|v1)\//.test(p)||p==='/shops.json'||p==='/live'))return next(req,env,ctx)
 const ip=req.headers.get('CF-Connecting-IP'),proof=env.PF_RELAY
 if(!ip||!proof||!env.PF_PUBLIC_KEY)return fileError('Security check unavailable.',503)
 let body={},route=securityRoute(p)
 const machine=route==='agent'||p.startsWith('/v1/agents/')||route==='webhook'
 if(req.method==='POST'&&!machine){
  if(req.headers.get('Origin')!==origin||req.headers.get('X-InkOra')!=='1')return fileError('Request denied.',403)
  if(p==='/api/hq'||['login','register','recovery','code','confirm','contact'].includes(route)){
   try{body=await boundedJSON(req,p==='/api/hq'?48000:12000)}catch{return fileError('Invalid request.',400)}
   route=securityRoute(p,body.op)
  }
 }
 if(!Object.hasOwn(ceilings,route))return fileError('Unavailable.',400)
 const args=p==='/api/hq'?body.b||{}:body
 const cookie=req.headers.get('Cookie')||'',session=cookie.match(realm==='hq'?/(?:^|; *)__Host-pfHQ=([\w.-]+)/:realm==='partner'||p.startsWith('/api/partner')?/(?:^|; *)__Host-pfPartner=([\w.-]+)/:/(?:^|; *)__Host-pf=([\w.-]+)/)?.[1]
 const account=String(args.email||'').trim().toLowerCase().slice(0,254)
 const key=await crypto.subtle.importKey('raw',bytesOf(proof),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytesOf('pf-guard-v1/'+text))),v=>v.toString(16).padStart(2,'0')).join('')
 const [per,host,prefix,global]=env.PF_LIMITS?.[route]||ceilings[route]
 const network=await hash('net/'+networkOf(ip))
 const keys=[{key:await hash('ip/'+ip),limit:host},{key:network,limit:prefix},{key:await hash('total'),limit:global}]
 const who=account&&['login','register','code','confirm','recovery','contact'].includes(route)?'mail/'+account:machine?req.headers.get('Authorization'):session
 if(who)keys.push({key:await hash('actor/'+who),limit:per,soft:who.startsWith('mail/')})
 const trace=crypto.randomUUID(),call=portalCall(env)
 const action=p==='/api/hq'?String(body.op):p.split('/').at(-1)
 const audit=['listing','routing','printerEnrollment','cashSwitch','counterPolicy','counterSettings','cloudSettings','logout','partnerEnd','end','store','stock','invite','alerts','download','prepare','contactEmail','changePassword','counterAction','counterRequest','documentOrder'].includes(action)?action:route
 const log=(outcome,token)=>call('rest/v1/rpc/pf_guard',{proof,b:{route,trace,realm,network,outcome,audit,keys:outcome?undefined:keys}},token)
 const record=async (outcome,actor=session)=>{
  const r=await log(outcome,actor).catch(()=>null)
  if(!r?.ok&&actor)await log(outcome).catch(()=>{})
 }
 const gate=await log()
 if(!gate.ok)return fileError('Security check unavailable.',503)
 const {retry,challenge}=await gate.json()
 if(retry)return Response.json({error:'Too many requests. Retry shortly.'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':String(retry)}})
 if(challenge&&['login','register','recovery','code','confirm','contact'].includes(route)&&!await challengeOK(env,req,route,url.hostname)){
  await record('challenge')
  return Response.json({error:'Verification required.',sitekey:env.TURNSTILE_SITEKEY,action:route},{status:403,headers:{'X-PF-Verify':'1','Cache-Control':'no-store'}})
 }
 const readOnly=(body.op==='trade'||body.op==='desk')&&args.action==='view'
 const sensitive=realm==='hq'&&!readOnly&&!['start','verify','accept','end'].includes(body.op)&&!(body.op==='insights'&&['shell','summary','directory','traffic','orders','audit','partners','ledger','leads','support'].includes(args.tab)&&!args.export)&&body.op!=='overview'
 if(!machine&&session&&!['code','confirm','login','register','recovery'].includes(route)&&!['/api/partnerEnd','/api/logout'].includes(p)&&body.op!=='end'){
  const r=await call('rest/v1/rpc/pf_session_ok',{proof,realm:realm==='hq'?'hq':'active',step_up:sensitive},session)
  if(!r.ok||await r.json()!==true){
   if(r.status>=500)return fileError('Session check unavailable.',503)
   await record('denied')
   if(p!=='/api/state')return fileError('Please sign in again and verify your identity.',401)
   const clean=new Headers(req.headers)
   clean.delete('Cookie')
   req=new Request(req,{headers:clean})
  }
 }
 let response
 try{
  if(contact)response=await changeContact(req,env,ctx,body,call,session)
  else if(recovery)response=await recoverAccount(req,env,ctx,realm,body,call)
  else response=await next(req,env,ctx)
 }catch{response=fileError('Service temporarily unavailable.',503)}
 if(!response.ok||audit!==route||contact||['code','confirm','register','login','recovery','export','download','commit','pair','upload','webhook'].includes(route)||sensitive){
  const outcome=response.ok?route==='code'||contact||p==='/api/recover'?'requested':route==='export'&&body.op==='download'?'delivered':'success':response.status===410?'expired':'failed'
  const issued=response.headers.get('Set-Cookie')?.match(/__Host-pf(?:HQ|Partner)?=([\w.-]+)/)?.[1]
  const job=record(outcome,issued||session)
  if(ctx?.waitUntil)ctx.waitUntil(job);else await job
 }
 return response
}
async function secureFetch(req,env,ctx,next){
 if(env.PF_BINDING_ONLY==='yes'){
  if(!env.PF_BINDING_KEY)return fileError('Service unavailable.',503)
  const binding=env.PRINTFLIX
  env={...env,PRINTFLIX:{fetch(request,options){
   const internal=new Request(request,options)
   internal.headers.set('X-PF-Binding',env.PF_BINDING_KEY)
   return binding.fetch(internal)
  }}}
 }
 const res=await protectedRoute(req,env,ctx,next).catch(()=>fileError('Service temporarily unavailable.',503))
 if(res.status===101)return res
 const h=new Headers(res.headers)
 h.set('Strict-Transport-Security','max-age=31536000')
 h.set('X-Frame-Options','DENY')
 h.set('X-Content-Type-Options','nosniff')
 if(h.has('Content-Security-Policy')&&h.get('Content-Type')?.includes('text/html')){
  const challenge=env.PF_SECURITY==='enforce'&&env.TURNSTILE_SITEKEY
  const analytics=env.PF_ANALYTICS==='yes'&&new URL(req.url).origin==='https://printflix.in'
  const script="script-src 'self'"+(challenge?' https://challenges.cloudflare.com':'')+(analytics?' https://static.cloudflareinsights.com/beacon.min.js/':'')
  if(challenge||analytics)h.set('Content-Security-Policy',h.get('Content-Security-Policy')+'; '+script+(challenge?'; frame-src https://challenges.cloudflare.com':''))
  if(env.PF_STRICT_REPORT==='yes')h.set('Content-Security-Policy-Report-Only',script+"; style-src 'self'; object-src 'none'; base-uri 'none'")
 }
 return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h})
}

function securedWorkbook(tab,rows){
 const columns={
  orders:'id code shop created_at channel status phase queue_minutes requested confirmed quoted paid_at',
  partners:'id name city email mobile status code application_consent marketing_consent created_at',
  directory:'id name pin published email review accepting online created_at',
  ledger:'id shop kind amount purchase created',
  audit:'id at action current_role status rows'
 }[tab]
 if(!columns||!Array.isArray(rows)||!rows.length||rows.length>1000)return fileError('Refresh selection.',409)
 const format=(key,v)=>{
  if(['amount','quoted'].includes(key))return [key+'_paise',v]
  if(['at','created','paid_at','created_at'].includes(key))return [key+'_IST',v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'']
  if(['pin','code','mobile','purchase','id'].includes(key)&&v!=null)v=String(v)
  return [key,v]
 }
 const data=rows.map(row=>Object.fromEntries(columns.split(' ').map(k=>format(k,row[k]))))
 return new Response(pfWorkbook(data),{headers:{...internalHeaders,'Content-Disposition':'attachment; filename="PrintFlix-'+tab+'.xlsx"','Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}})
}
