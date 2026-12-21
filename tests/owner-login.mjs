import assert from 'node:assert/strict'
import vm from 'node:vm'
import edge from '../pages-release.mjs'

const upstream='https://printflix.pages.dev'
for(const origin of ['https://printflix.in',upstream]){
 const get=async path=>(await edge.fetch(new Request(origin+path),{})).text()
 const node={classList:{add(){},remove(){}},insertAdjacentHTML(){},querySelector(){return node}}
 const context=vm.createContext({
  URL,File,crypto,console,queueMicrotask,document:{querySelector:()=>node},location:{origin,pathname:'/'},
  setTimeout(fn,ms){if(ms===1000)queueMicrotask(fn)},clearTimeout(){},setInterval(){},clearInterval(){},
  FormData:class{constructor(){return [['email','test@example.invalid'],['password','fixture-only']]}},
  fetch(){throw Error('unexpected request')}
 })
 context.window=context
 const run=code=>vm.runInContext(code,context)
 run(await get('/icons.js'))
 run(await get('/app.js'))
 await new Promise(resolve=>setImmediate(resolve))
 const login=()=>Response.json({shopName:'Fixture'})
 const state=()=>Response.json({cloud:true,shop:{name:'Fixture'},shops:[]})
 async function attempt(responses,error){
  const calls=[]
  context.fetch=async (path,init)=>{
   calls.push(path)
   const req=new Request(origin+path,{...init,headers:{...init.headers,Origin:origin}})
   return edge.fetch(req,{PRINTFLIX:{fetch:async forwarded=>{
    assert.equal(forwarded.url,upstream+path)
    assert.equal(forwarded.headers.get('origin'),upstream)
    assert.equal(forwarded.headers.get('X-InkOra'),'1')
    assert.equal(await forwarded.text(),init.body)
    return responses[calls.length-1]
   }}})
  }
  run("data={cloud:true};finishOwnerAccess=msg=>msg")
  const result=run("submit({getAttribute:()=>'shopPasswordLogin'})")
  if(error)await assert.rejects(result,error)
  else assert.equal(await result,'Signed in to Fixture')
  assert.deepEqual(calls,['/v1/auth/shop/login',...responses.slice(1).map(()=>'/api/state')])
 }
 await attempt([login(),state()])
 await attempt([new Response('<html>gateway</html>',{status:502,headers:{'cf-ray':'1234567890abcd-BOM'}})],/HTTP 502.*1234567890abcd-BOM/)
 await attempt([new Response('',{headers:{'Content-Type':'application/json'}})],/could not confirm/)
 await attempt([new Response('Forbidden',{status:403,headers:{'cf-mitigated':'challenge'}})],/browser check/)
 await attempt([Response.json({error:'Check your email and password.'},{status:400})],/Check your email and password/)
 await attempt([Response.json({verify:true})],/Confirm your email/)
 await attempt([login(),new Response(null,{status:503}),state()])
 await attempt([login(),new Response(null,{status:503}),new Response(null,{status:504})],/HTTP 504/)
 await attempt([login(),new Response(null,{status:429})],/Too many attempts/)
 await attempt([login(),Response.json({cloud:true,shops:[]})],/session was not found/)
 await attempt([login(),new Response('{"shop":',{headers:{'Content-Type':'application/json'}})],/could not confirm/)
 const r=await edge.fetch(new Request(origin+'/v1/auth/shop/login',{method:'POST',headers:{Origin:'https://invalid.test'}}),{PRINTFLIX:{fetch:req=>new Response(null,{status:req.headers.get('Origin')===upstream?200:403})}})
 assert.equal(r.status,403)
 console.log('Passed owner login, response handling, state recovery and origin checks for',origin)
}
