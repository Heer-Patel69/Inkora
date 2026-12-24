import assert from 'node:assert/strict'
import edge from '../pages-release.mjs'
const origin='https://printflix.in'
const env={PF_PUBLIC_KEY:'test',PF_RELAY:'test'}
const post=(name,body={},cookie='',from=origin)=>edge.fetch(new Request(origin+'/api/'+name,{method:'POST',headers:{'X-InkOra':'1',Origin:from,Cookie:cookie},body:JSON.stringify(body)}),env,{})
const endpoints=[]
globalThis.fetch=async(url,options)=>{
 assert.equal(options.redirect,'manual')
 if(url.endsWith('/pf_catalog'))return Response.json([{title:'A4',unit:'ream',price:2350}])
 endpoints.push(url.split('/').pop())
 if(url.endsWith('/pf_partner_can_login'))return Response.json(true)
 if(url.endsWith('/otp'))return Response.json({})
 if(url.endsWith('/verify'))return Response.json({access_token:'partner.session.test'})
 if(url.endsWith('/pf_partner_portal')){
  assert.equal(options.headers.Authorization,'Bearer partner.session.test')
  return Response.json({status:'Shortlisted',code:'TEST-12345',shops:0})
 }
 if(url.endsWith('/pf_shop_referral')){
  assert.equal(options.headers.Authorization,'Bearer owner.session.test')
  assert.equal(JSON.parse(options.body).p_code,'TEST-12345')
  return Response.json({code:'TEST-12345'})
 }
 throw Error('Unexpected endpoint')
}
assert.equal((await post('partnerMe',{},'','https://example.org')).status,403)
const email='test@example.invalid'
assert.equal((await post('partnerStart',{email})).status,200)
const verification=await post('partnerVerify',{email,code:'123456'})
assert.equal(verification.status,200)
const cookie=verification.headers.get('set-cookie')
assert.match(cookie,/HttpOnly; Secure; Path=\/; SameSite=Strict/)
assert.equal((await verification.json()).code,'TEST12345')
assert.equal((await (await post('shopReferral',{},cookie)).json()).signedIn,false)
assert.equal((await (await post('shopReferral',{code:'test12345'},'__Host-pf=owner.session.test')).json()).code,'TEST12345')
assert.deepEqual(endpoints,['pf_partner_can_login','otp','pf_partner_can_login','verify','pf_partner_portal','pf_shop_referral'])
console.log('Partner and shop session isolation passed')

assert.deepEqual(await (await edge.fetch(new Request(origin+'/api/catalog'),env,{})).json(),[{title:'A4',unit:'ream',price:2350}])
