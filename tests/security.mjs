// Run after build-edge. All network requests end at synthetic providers.
import assert from 'node:assert/strict'
import edge from '../pages-release.mjs'
import pilot from '../ops/pilot-edge.mjs'
const site='https://printflix.in',hq='https://hq.printflix.in',partner='https://partner.printflix.in'
const env={PF_SECURITY:'enforce',PF_RELAY:'c'.repeat(64),PF_PUBLIC_KEY:'fixture',PF_RECOVERY:'yes',TURNSTILE_SITEKEY:'fixture',TURNSTILE_SECRET:'fixture'}
const work=[],events=[],attempts=[],unexpected=[],consumed=new Set()
const ctx={waitUntil:p=>work.push(p)}
let contacts=0,policy={},eligible=true,active=true,captcha={},mail,exchanges=0,changes=0,scope,step
const realFetch=globalThis.fetch
globalThis.fetch=async(url,options)=>{
 const path=new URL(url).pathname
 const reply=(data,status=200)=>Response.json(data,{status})
 if(path.endsWith('/siteverify')){
  const token=options.body.get('response')
  if(consumed.has(token))return reply({success:false})
  consumed.add(token)
  return reply({success:true,hostname:'printflix.in',challenge_ts:new Date().toISOString(),action:'recovery',...captcha})
 }
 const b=JSON.parse(options.body)
 if(path.endsWith('/pf_guard')){
  if(b.b.outcome)events.push(b.b)
  else attempts.push(b.b)
  return reply(b.b.outcome?{}:policy)
 }
 if(path.endsWith('/recover')){
  mail={url,b}
  return reply({},eligible?200:422)
 }
 if(path.endsWith('/token')){
  exchanges++
  const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b.code_verifier))).toString('base64url')
  if(consumed.has(b.auth_code)||digest!==mail.b.code_challenge)return reply({},400)
  consumed.add(b.auth_code)
  return reply({access_token:'synthetic'})
 }
 if(path.endsWith('/pf_session_ok')){step=b.step_up;return reply(active)}
 if(path.endsWith('/pf_contact_allowed'))return reply(eligible)
 if(path.endsWith('/user')&&b.email){
  if(options.method==='PUT'&&b.code_challenge_method==='s256'&&new URL(url).searchParams.get('redirect_to')===site+'/confirm-contact')contacts++
  return reply({})
 }
 if(path.endsWith('/user')&&options.method==='PUT'){changes++;return reply({})}
 if(path.endsWith('/logout')){scope=new URL(url).searchParams.get('scope');return reply({})}
 if(path.endsWith('/pf_security_admin'))return reply({rows:[{id:'001',name:'=1+1',mobile:'******9900',secret:'never-export-this'}]})
 unexpected.push(path)
 throw Error('Unexpected request')
}
const post=(host,path,obj={},cookie='',extra={})=>edge.fetch(new Request(host+path,{method:'POST',body:JSON.stringify(obj),headers:{Origin:host,'CF-Connecting-IP':'192.0.2.2','X-InkOra':'1',Cookie:cookie,...extra}}),env,ctx)
env.PRINT_DOCS={}
assert.equal((await post(site,'/api/documentOrder',{},'',{'Content-Length':'25165825'})).status,413)
const req={email:'Test@Example.org',redirect_to:'https://other.invalid'}
const pwd={password:'test password 12',again:'test password 12'}
const change=(cookie,host=site)=>post(host,'/api/changePassword',pwd,cookie)
const getKey=r=>r.headers.getSetCookie().find(v=>v.startsWith('__Host-pfResetKey=')).split(';')[0]
assert.equal((await edge.fetch(new Request(site+'/recover'),{},ctx)).status,503)
assert.equal((await post('https://printflix.pages.dev','/api/recover',req)).status,403)
assert.equal((await post(site,'/api/recover',req,'',{Origin:hq})).status,403)
assert.equal((await post(site,'/api/staffStart',req)).status,404)
assert.equal((await pilot.fetch(new Request(site+'/'),{PF_BINDING_ONLY:'yes',PF_BINDING_KEY:'test',ORIGIN_KEY:'test'},ctx)).status,403)
for(const host of [site,hq,partner]){
 const page=await edge.fetch(new Request(host+'/recover'),env,ctx)
 assert.match(await page.text(),/Registered email/)
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 const r=await post(host,'/api/recover',req)
 assert.equal(r.status,200)
 assert.equal(new URL(mail.url).searchParams.get('redirect_to'),host+'/recover')
 assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/)
}
eligible=false
const absent=await post(site,'/api/recover',req)
eligible=true
const present=await post(site,'/api/recover',{email:'test@example.org'},'',{'CF-Connecting-IP':'198.51.100.3'})
assert.equal(await absent.text(),await present.text())
assert.equal(attempts.at(-1).keys.at(-1).key,attempts.at(-2).keys.at(-1).key)
assert.notEqual(attempts.at(-1).network,attempts.at(-2).network)
const key=getKey(present),code=crypto.randomUUID()
const callback=await edge.fetch(new Request(site+'/recover?code='+code,{headers:{Cookie:key}}),env,ctx)
assert.equal(callback.status,303)
assert.equal(callback.headers.get('Location'),'/recover')
const cookie=key+'; '+callback.headers.getSetCookie()[0].split(';')[0]
assert.equal((await change('')).status,400)
assert.equal((await change(cookie,hq)).status,400)
const now=Date.now
Date.now=()=>now()+601000
assert.equal((await change(cookie)).status,400)
Date.now=now
assert.equal(exchanges,0)
active=false
assert.equal((await change(cookie.replace(code,crypto.randomUUID()))).status,400)
assert.equal(scope,'local')
assert.equal(changes,0)
active=true
assert.deepEqual(await (await change(cookie)).json(),{changed:true,revoked:true})
assert.equal(scope,'global')
assert.equal((await change(cookie)).status,400)
assert.equal(changes,1)
policy={challenge:true}
const challenged=t=>post(site,'/api/recover',req,'',{'X-PF-Challenge':t})
for(const invalid of [{action:'login'},{hostname:'other.invalid'},{challenge_ts:new Date(0).toISOString()}]){
 captcha=invalid
 assert.equal((await challenged(crypto.randomUUID())).status,403)
}
captcha={}
assert.equal((await challenged('once')).status,200)
assert.equal((await challenged('once')).status,403)
policy={retry:31}
assert.equal((await challenged('over')).headers.get('Retry-After'),'31')
policy={}
const job={op:'download',b:{tab:'partners',ticket:crypto.randomUUID()}}
const download=()=>post(hq,'/api/hq',job,'__Host-pfHQ=fixture')
active=false
assert.equal((await download()).status,401)
active=true
const x=await download()
assert.equal(step,true)
assert.match(x.headers.get('Content-Type'),/spreadsheetml/)
const data=Buffer.from(await x.arrayBuffer()).toString()
assert.match(data,/001/)
assert.match(data,/=1\+1/)
assert.doesNotMatch(data,/<f>|never-export-this/)
const contact=()=>post(site,'/api/contactEmail',{email:'different@example.org',confirm:'yes'},'__Host-pf=fixture')
assert.equal((await contact()).status,404)
env.PF_CONTACT_EMAIL='yes'
assert.equal((await contact()).status,200)
await Promise.all(work)
assert.equal(contacts,1)
eligible=false
assert.equal((await contact()).status,200)
await Promise.all(work)
assert.equal(contacts,1)
assert.ok(events.some(e=>e.outcome==='delivered'))
assert.doesNotMatch(JSON.stringify([events,attempts]),/example\.org|192\.0\.2|test password|synthetic|__Host/i)
assert.deepEqual(unexpected,[])
globalThis.fetch=realFetch
console.log('Identity, challenges, revocation and export boundary passed')
