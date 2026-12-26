const hqOrigin='https://hq.printflix.in',partnerOrigin='https://partner.printflix.in'
const internalHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"}
function portalAsset(key,type){
 const body=new Response(Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0))).body.pipeThrough(new DecompressionStream('gzip'))
 return new Response(body,{headers:{...internalHeaders,'Content-Type':type+'; charset=utf-8'}})
}
function portalCall(env){
 return (path,body,token,method='POST')=>fetch('https://jubnhtoicvrstekwvuyx.supabase.co/'+path,{
  method,redirect:'manual',headers:{apikey:env.PF_PUBLIC_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:method==='GET'?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
}
async function hqRoute(request,env,path,ctx){
 const out=(obj,status=200,token)=>Response.json(obj,{status,headers:{...internalHeaders,...(token===undefined?{}:{'Set-Cookie':'__Host-pfHQ='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(token?900:0)})}})
 if(request.method==='GET'){
  if(path==='/logo.svg')return portalAsset(path,'image/svg+xml')
  if(path==='/hq.js')return portalAsset(path,'text/javascript')
  if(path==='/hq.css')return portalAsset(path,'text/css')
  if(['/','/login','/dashboard'].includes(path))return portalAsset('/hq.html','text/html')
  if(path==='/robots.txt')return new Response('User-agent: *\nDisallow: /',{headers:internalHeaders})
  return out({error:'Unavailable'},404)
 }
 if(path==='/api/supplyPhoto'&&request.method==='POST'&&env.PF_SECURITY==='enforce'&&env.PF_SUPPLY_PHOTOS==='yes'&&env.RETAIL_IMAGES){
  const token=request.headers.get('cookie')?.match(/(?:^|; *)__Host-pfHQ=([\w.-]+)/)?.[1]
  if(!token||request.headers.get('Origin')!==hqOrigin||request.headers.get('X-InkOra')!=='1')return out({error:'Verify access.'},403)
  const n=Number(request.headers.get('Content-Length'))
  if(!(n>0&&n<=2097152))return out({error:'Choose a photo under 2 MB.'},413)
  const gate=await portalCall(env)('rest/v1/rpc/pf_trade',{proof:env.PF_RELAY,op:'view',b:{}},token)
  if(!gate.ok||!Array.isArray((await gate.json()).products))return out({error:'Founder required.'},403)
  const clean=await env.PRINTFLIX.fetch(new Request(upstream+'/api/supplyClean',{method:'POST',
   headers:{Origin:upstream,'X-InkOra':'1',Cookie:'__Host-pf='+token},body:await request.arrayBuffer()}))
  if(!clean.ok||clean.headers.get('Content-Type')!=='image/webp')return out({error:'Check the image format.'},400)
  const asset=crypto.randomUUID()
  await env.RETAIL_IMAGES.put('wholesale/'+asset,await clean.arrayBuffer(),{httpMetadata:{contentType:'image/webp'}})
  return out({asset})
 }
 if(request.method!=='POST'||path!=='/api/hq'||request.headers.get('Origin')!==hqOrigin||request.headers.get('X-InkOra')!=='1'||Number(request.headers.get('Content-Length'))>48000)return out({error:'Access denied.'},403)
 const {op,b={}}=await request.json(),call=portalCall(env),proof=env.PF_RELAY
 if(!['prepare','download'].includes(op)&&JSON.stringify(b).length>16000)return out({error:'Invalid request.'},400)
 const token=request.headers.get('cookie')?.match(/(?:^|; *)__Host-pfHQ=([\w.-]+)/)?.[1]
 const email=String(b.email||'').trim().toLowerCase()
 const denied=()=>out({error:'Please sign in again.'},401,'')
 if(!proof||!env.PF_PUBLIC_KEY)return out({error:'HQ configuration unavailable.'},503)
 if(op==='end'){
  if(token)await call('auth/v1/logout?scope=local',{},token).catch(()=>{})
  return out({},200,'')
 }
 if(op==='start'||op==='verify'){
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>150)return out({error:'Check your work email.'},400)
  const ok=await call('rest/v1/rpc/pf_team_allowed',{contact:email,proof})
  if(!ok.ok)return out({error:'Team directory unavailable.'},503)
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email))),x=>x.toString(16).padStart(2,'0')).join('')
  const eligible=(await ok.json())===true||hash===founderDigest
  if(op==='start'){
   if(eligible){
    const work=call('auth/v1/otp',{email,create_user:true}).catch(()=>{})
    if(ctx?.waitUntil)ctx.waitUntil(work);else await work
   }
   return out({sent:true})
  }
  if(!eligible||!/^\d{6,10}$/.test(b.code))return denied()
  const r=await call('auth/v1/verify',{email,token:b.code,type:'email'})
  if(!r.ok)return denied()
  const auth=await r.json(),factor=auth.user?.factors?.find(v=>v.factor_type==='totp'&&v.status==='verified')
  if(factor)return out({factor:factor.id},200,auth.access_token)
  const enroll=await call('auth/v1/factors',{factor_type:'totp',issuer:'PrintFlix HQ'},auth.access_token)
  if(!enroll.ok)return out({error:'Authenticator setup failed. Contact the founder.'},409)
  const setup=await enroll.json()
  return out({factor:setup.id,qr:setup.totp.qr_code,secret:setup.totp.secret},200,auth.access_token)
 }
 if(!token)return denied()
 const team=(action,details,session=token)=>call('rest/v1/rpc/pf_team',{proof,op:action,b:details},session)
 if(op==='accept'){
  if(!/^[a-f0-9-]{36}$/.test(b.factor)||!/^\d{6}$/.test(b.code))return out({error:'Check the six digits.'},400)
  const path='auth/v1/factors/'+b.factor
  const challenge=await call(path+'/challenge',{},token)
  if(!challenge.ok)return denied()
  const r=await call(path+'/verify',{challenge_id:(await challenge.json()).id,code:b.code},token)
  if(!r.ok)return out({error:'Invalid authenticator code. Try the next one.'},400)
  const session=(await r.json()).access_token
  if(!session)return denied()
  const res=await team('accept',{},session)
  if(!res.ok)return denied()
  const identity=await res.json()
  // The legacy accept RPC also returns the directory. Fetch scoped grids separately.
  if(identity.founder){
   const shell=await call('rest/v1/rpc/pf_insights',{proof,b:{tab:'shell'}},session)
   return shell.ok?out(await shell.json(),200,session):denied()
  }
  return out(identity,200,session)
 }
 if(op==='retail'){
  if(env.PF_RETAIL!=='yes'||env.PF_SECURITY!=='enforce'||!['review','moderate'].includes(b.action))return out({error:'Store review unavailable.'},403)
  const r=await call('rest/v1/rpc/pf_retail',{proof,op:b.action,b},token)
  return r.ok?out(await r.json()):out({error:'Refresh and verify founder access.'},403)
 }
 if(['prepare','download','overview','alerts'].includes(op)){
  if(env.PF_SECURITY!=='enforce')return out({error:'Security service awaiting activation.'},503)
  const res=await call('rest/v1/rpc/pf_security_admin',{proof,op,b},token)
  if(!res.ok)return out({error:'Verify your session, selection and reason.'},403)
  const data=await res.json()
  if(op!=='download')return out(data)
  if(data.expired||data.failed)return out({error:'Refresh the selection and try again.'},data.expired?410:409)
  return securedWorkbook(b.tab,data.rows)
 }
 if(op==='insights'&&b.export!=null)return out({error:'Prepare an export first.'},403)
 if(op==='control')return out({error:'Use the audited settings form.'},400)
 const response=op==='membership'?await call('rest/v1/rpc/pf_plan_admin',{proof,b},token):op==='insights'?await call('rest/v1/rpc/pf_insights',{proof,b},token):op==='desk'?await call('rest/v1/rpc/pf_desk',{portal:'hq',proof,op:b.action,b:b.fields||{}},token):op==='trade'?await call('rest/v1/rpc/pf_trade',{proof,op:b.action,b:b.fields||{}},token):await team(op,b)
 if(!response.ok){
  if(response.status===401)return denied()
  if(response.status===403)return out({error:'Access restricted. Check your invitation, role or session.'},403)
  return out({error:response.status===409?'This record already exists.':'Could not save. Check the fields and try again.'},response.status>=500?503:400)
 }
 return out(await response.json())
}
async function storeRoute(request,env,partner,desk=false){
 const output=(body,status=200)=>Response.json(body,{status,headers:internalHeaders})
 if(request.headers.get('Origin')!==upstream||request.headers.get('X-InkOra')!=='1'||Number(request.headers.get('Content-Length'))>32000)return output({error:'Invalid request.'},400)
 const token=request.headers.get('Cookie')?.match(partner?/(?:^|; *)__Host-pfPartner=([\w.-]+)/:/(?:^|; *)__Host-pf=([\w.-]+)/)?.[1]
 if(!token)return output({error:'Please sign in again.'},401)
 const {op,b}=await request.json()
 const proof=env.PF_RELAY
 const response=desk?await portalCall(env)('rest/v1/rpc/pf_desk',{portal:partner?'partner':'owner',proof,op,b},token):await portalCall(env)('rest/v1/rpc/'+(partner?'pf_partner_sales':'pf_store'),partner?{proof}:{proof,op,b},token)
 if(response.ok)return output(await response.json())
 const reason=(await response.json().catch(()=>null))?.message
 const allowed=['Check delivery address','Check quantity and delivery PIN','Needs price review','Quote changed','Invalid cart']
 return output({error:response.status===401?'Sign in again.':allowed.includes(reason)?reason+'. Review your cart.':'Store unavailable. Please refresh and try again.'},response.status>=500?503:400)
}
