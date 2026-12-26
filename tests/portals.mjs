import assert from 'node:assert/strict'
import edge from '../pages-release.mjs'
const hq='https://hq.printflix.in',partners='https://partner.printflix.in',main='https://printflix.in'
const env={PF_RELAY:'x'.repeat(64),PF_PUBLIC_KEY:'test'}
const get=(url,more={})=>edge.fetch(new Request(url),{...env,...more},{})
const post=(op,b={},cookie='',origin=hq)=>edge.fetch(new Request(hq+'/api/hq',{method:'POST',headers:{Origin:origin,Cookie:cookie,'X-InkOra':'1'},body:JSON.stringify({op,b})}),env,{})
for(const path of ['/','/login','/dashboard','/hq.js','/hq.css','/logo.svg']){
 const response=await get(hq+path)
 assert.equal(response.status,200)
 assert.match(response.headers.get('X-Robots-Tag'),/noindex/)
 assert.ok((await response.text()).length>100)
}
for(const site of [main,partners])assert.equal((await get(site+'/hq.js')).status,404)
for(const path of ['/','/login','/register','/dashboard'])assert.equal((await get(partners+path)).headers.get('X-Robots-Tag'),'noindex')
for(const path of ['/admin','/admin/login','/admin/extra'])assert.equal((await get(main+path,{HQ_CUTOVER:'yes'})).headers.get('location'),main+'/')
assert.equal((await get(hq+'/register')).status,404)
assert.equal((await get(partners+'/api/staffStart')).status,404)
assert.equal((await post('view',{},'__Host-pfPartner=other; __Host-pf=owner')).status,401)
assert.equal((await post('view',{},'__Host-pfHQ=abc',main)).status,403)
let sent=0
const counters=[]
globalThis.fetch=async(url,o)=>{assert.ok(url.endsWith('/pf_page_count'));counters.push(JSON.parse(o.body));return new Response(null,{status:204})}
for(const headers of [{},{DNT:'1'},{'Sec-GPC':'1'},{'Sec-Fetch-Dest':'image'}]){
 const pending=[]
 const result=await edge.fetch(new Request(main+'/plans?secret=private',{headers:{'Sec-Fetch-Dest':'document',...headers}}),{...env,PF_PAGE_COUNTS:'yes'},{waitUntil:p=>pending.push(p)})
 assert.equal(result.status,200)
 await Promise.all(pending)
}
assert.deepEqual(counters,[{proof:env.PF_RELAY,category:'Pricing'}])
const factor='10000000-0000-0000-0000-000000000001',email='invited@example.org'
globalThis.fetch=async(url,o)=>{
 const data=JSON.parse(o.body)
 if(url.endsWith('pf_team_allowed'))return Response.json(data.contact===email)
 if(url.endsWith('/otp')){sent++;return Response.json({})}
 if(url.endsWith('/factors'))return Response.json({id:factor,totp:{qr_code:'data:image/svg+xml,x',secret:'fixture'}})
 if(url.endsWith('/challenge'))return Response.json({id:'c'})
 if(url.endsWith('/verify'))return Response.json({access_token:data.challenge_id?'second':'first',user:{}})
 if(url.endsWith('/pf_insights')){
  assert.equal(o.headers.Authorization,'Bearer second')
  assert.equal(data.proof,env.PF_RELAY)
  assert.equal(data.b.tab,'summary')
  return Response.json({days:[]})
 }
 assert.ok(url.endsWith('/pf_team'))
 assert.equal(data.proof,env.PF_RELAY)
 return o.headers.Authorization==='Bearer second'?Response.json({founder:false}):Response.json({},{status:403})
}
await post('start',{email:'other@example.org'})
assert.equal(sent,0)
await post('start',{email})
assert.equal(sent,1)
const verify=await post('verify',{email,code:'123456'})
assert.equal((await verify.json()).factor,factor)
const cookie=verify.headers.get('set-cookie')
assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/)
assert.equal((await post('view',{},cookie)).status,403)
const result=await post('accept',{factor,code:'123456'},cookie)
assert.deepEqual(await result.json(),{founder:false})
assert.ok(result.headers.get('set-cookie').startsWith('__Host-pfHQ=second;'))
assert.equal((await post('insights',{tab:'summary'},'__Host-pfHQ=second')).status,200)
assert.equal((await post('insights',{tab:'summary'},'__Host-pfPartner=second')).status,401)
console.log('Portal separation, MFA and cutover checks passed')
const store=(site,name,cookie,origin=site)=>edge.fetch(new Request(site+'/api/'+name,{method:'POST',headers:{Origin:origin,Cookie:cookie,'X-InkOra':'1'},body:'{"op":"view"}'}),env,{})
assert.equal((await store(main,'store','__Host-pfPartner=affiliate')).status,401)
assert.equal((await store(partners,'store','__Host-pf=owner')).status,404)
assert.equal((await store(main,'store','__Host-pf=owner',partners)).status,403)
globalThis.fetch=async(url,o)=>{
 const owner=url.endsWith('pf_store')
 assert.equal(o.headers.Authorization,owner?'Bearer owner':'Bearer affiliate')
 assert.equal(JSON.parse(o.body).proof,env.PF_RELAY)
 return Response.json(owner?{orders:[]}:[])
}
assert.deepEqual(await (await store(main,'store','__Host-pf=owner')).json(),{orders:[]})
assert.deepEqual(await (await store(partners,'partnerSales','__Host-pfPartner=affiliate')).json(),[])
globalThis.fetch=async(url,o)=>{
 const {portal}=JSON.parse(o.body)
 assert.equal(portal,'partner')
 return Response.json({cases:[]})
}
assert.equal((await store(partners,'ownerDesk','__Host-pf=owner')).status,404)
assert.equal((await store(main,'partnerDesk','__Host-pf=owner')).status,401)
assert.deepEqual(await (await store(partners,'partnerDesk','__Host-pfPartner=affiliate')).json(),{cases:[]})
