async function changeContact(req,env,ctx,b,call,session){
 if(req.method!=='POST'||!session)return fileError('Sign in as a shop owner.',401)
 const email=String(b.email||'').trim().toLowerCase()
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>120||b.confirm!=='yes')return fileError('Check your new address and confirm.',400)
 const check=await call('rest/v1/rpc/pf_session_ok',{proof:env.PF_RELAY,realm:'contact'},session)
 if(!check.ok||await check.json()!==true)return fileError('Sign in again within five minutes. Shared staff and partner accounts need support.',403)
 const task=(async()=>{
  const allowed=await call('rest/v1/rpc/pf_contact_allowed',{proof:env.PF_RELAY,target:email},session)
  if(!allowed.ok||await allowed.json()!==true)return
  // Confirmation changes the address in Auth. Do not exchange the returned code for a session.
  const challenge=b64url(crypto.getRandomValues(new Uint8Array(32)))
  const r=await call('auth/v1/user?redirect_to='+encodeURIComponent(primary+'/confirm-contact'),{email,code_challenge:challenge,code_challenge_method:'s256'},session,'PUT')
  if(!r.ok)console.warn('Contact confirmation unavailable')
 })().catch(()=>console.warn('Contact service unavailable'))
 if(ctx?.waitUntil)ctx.waitUntil(task);else await task
 return Response.json({requested:true},{headers:internalHeaders})
}
const recoveryCookie=(key,value,age=600)=>'__Host-pfReset'+key+'='+value+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age
function recoveryPage(req,url,realm){
 if(url.pathname==='/recover.js')return portalAsset('/recover.js','text/javascript')
 if(url.pathname!=='/recover')return fileError('Unavailable.',405)
 const code=url.searchParams.get('code'),headers=new Headers(internalHeaders)
 if(url.search){
  const valid=/^[\w-]{20,180}$/.test(code||'')&&req.headers.get('Cookie')?.includes('__Host-pfResetKey=')
  headers.set('Location','/recover')
  headers.append('Set-Cookie',recoveryCookie('Code',valid?code:'invalid'))
  return new Response(null,{status:303,headers})
 }
 const finish=/(?:^|; *)__Host-pfResetCode=/.test(req.headers.get('Cookie')||'')
 const home=realm==='site'?'/login/owner':'/login'
 const label={site:'Shop owner',partner:'Partner',hq:'HQ team'}[realm]
 const fields=finish?'<label>New password<input required type="password" autocomplete="new-password" name="password" minlength="12" maxlength="128"></label><label>Confirm password<input required type="password" autocomplete="new-password" name="again" minlength="12" maxlength="128"></label>':
 '<label>Registered email<input required type="email" autocomplete="email" name="email" maxlength="150"></label>'
 headers.set('Content-Type','text/html; charset=utf-8')
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Account recovery · PrintFlix</title>
 <style>body{font:16px/1.55 system-ui;color:#101d2d;background:#f3f7fa;margin:0;padding:5vh 16px}main{max-width:400px;margin:auto;background:white;padding:clamp(18px,5vw,34px);border:1px solid #d5dee8;border-radius:22px;box-shadow:0 4px #00bee8,0 8px #ff398b,0 12px #ffcf16}img{height:34px;vertical-align:middle}h1{font-size:26px;line-height:1.2}p{color:#405269}label{font-weight:600}input,button{display:block;box-sizing:border-box;width:100%;border:1px solid #adbbc9;border-radius:10px;font:inherit;padding:12px;margin:6px 0 16px}button{background:#111b29;color:white;font-weight:650;cursor:pointer}a{color:#00687e}button:disabled{opacity:.6}</style>
 <main><img src="/logo.svg" alt=""> <b>PrintFlix · ${label}</b><h1>${finish?'Set a new password':'Forgot your password?'}</h1>
 <p>${finish?'Use 12–128 characters. After the change, sign in again on each device.':'Open the link in this browser within 10 minutes.'}</p>
 ${realm==='site'?'':'<p>This changes your shared account password. '+(realm==='hq'?'You still need your email code and authenticator.':'You still sign in with an email code.')+'</p>'}
 <form method="post">${fields}<button>${finish?'Save new password':'Email a reset link'}</button></form>
 <p role="status"></p><a href="${home}">Return to sign in</a></main><script src="/recover.js"></script></html>`,{headers})
}
async function recoverAccount(req,env,ctx,realm,b,call){
 const path=new URL(req.url).pathname
 if(req.method!=='POST')return fileError('Unavailable.',405)
 const headers=new Headers(internalHeaders),cookie=req.headers.get('Cookie')||''
 const key=await crypto.subtle.importKey('raw',bytesOf(env.PF_RELAY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
 const payload=(v,t)=>bytesOf('pf-reset-v1/'+realm+'/'+v+'/'+t)
 if(path==='/api/recover'){
  const email=String(b.email||'').trim().toLowerCase()
  const verifier=b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge=b64url(await crypto.subtle.digest('SHA-256',bytesOf(verifier)))
  const redirect={site:primary,hq:hqOrigin,partner:partnerOrigin}[realm]+'/recover'
  if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)&&email.length<=150){
   const task=call('auth/v1/recover?redirect_to='+encodeURIComponent(redirect),{email,code_challenge:challenge,code_challenge_method:'s256'}).then(r=>{if(!r.ok)console.warn('Recovery delivery request declined')}).catch(()=>console.warn('Recovery service unavailable'))
   if(ctx?.waitUntil)ctx.waitUntil(task);else await task
  }
  const issued=Date.now()
  const signature=b64url(await crypto.subtle.sign('HMAC',key,payload(verifier,issued)))
  headers.append('Set-Cookie',recoveryCookie('Key',[verifier,issued,signature].join('.')))
  headers.append('Set-Cookie',recoveryCookie('Code','',0))
  return Response.json({requested:true},{headers})
 }
 if(path!=='/api/changePassword')return fileError('Unavailable.',405)
 const [,verifier,issued,signature]=cookie.match(/(?:^|; *)__Host-pfResetKey=([\w-]{64})\.(\d{13})\.([\w-]{43})(?:;|$)/)||[]
 const code=cookie.match(/(?:^|; *)__Host-pfResetCode=([\w-]{20,180})(?:;|$)/)?.[1]
 if(typeof b.password!=='string'||b.password.length<12||b.password.length>128||b.password!==b.again)return fileError('Use matching passwords of 12–128 characters.',400)
 for(const suffix of ['Key','Code'])headers.append('Set-Cookie',recoveryCookie(suffix,'',0))
 const denied=()=>Response.json({error:'This link cannot be used. Request a new link in this browser.'},{status:400,headers})
 const age=Date.now()-Number(issued)
 if(!verifier||!code||age<0||age>600000)return denied()
 const mac=Uint8Array.from(atob(signature.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
 if(!await crypto.subtle.verify('HMAC',key,mac,payload(verifier,issued)))return denied()
 const exchange=await call('auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:verifier})
 if(!exchange.ok)return denied()
 const auth=await exchange.json(),token=auth.access_token
 if(!token)return denied()
 let changed=false,revoked=false
 try{
  const allowed=await call('rest/v1/rpc/pf_session_ok',{proof:env.PF_RELAY,realm:realm==='site'?'owner':realm,step_up:false},token)
  if(!allowed.ok||await allowed.json()!==true)return denied()
  const update=await call('auth/v1/user',{password:b.password},token,'PUT')
  if(!update.ok)return denied()
  changed=true
 }finally{
  revoked=await call('auth/v1/logout?scope='+(changed?'global':'local'),{},token).then(x=>x.ok).catch(()=>false)
 }
 const name={site:'pf',hq:'pfHQ',partner:'pfPartner'}[realm]
 headers.append('Set-Cookie','__Host-'+name+'=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
 return Response.json({changed,revoked},{headers})
}
