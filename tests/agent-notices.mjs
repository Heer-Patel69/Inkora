import edge from '../pages-release.mjs'
import assert from 'node:assert/strict'

const session={shopId:'paired',pcs:[['counter']]}
const env={PF_RELAY:'a'.repeat(64),PF_PUBLIC_KEY:'fixture',PRINTFLIX:{fetch:()=>Response.json(session)}}
const body=JSON.stringify({panel:1,local:[],testProtocol:1,shopId:'wrong',pc:'wrong'})
const headers={'Content-Length':String(body.length),'Content-Type':'application/json','X-InkOra':'1'}
const run=async()=>{
 const req=new Request('https://printflix.in/v1/agents/shop-summary',{method:'POST',body,headers})
 const response=await edge.fetch(req,env,{waitUntil:()=>{}})
 return response.json()
}
const original=globalThis.fetch,calls=[]
try{
 globalThis.fetch=async(url,opt)=>{
  if(url.endsWith('pf_service_status'))return Response.json({})
  calls.push([url.split('/').at(-1),JSON.parse(opt.body)])
  return Response.json(env.PF_ORDER_NOTICES==='yes'?{orderNumbers:[12],orderStages:{12:'Ready'}}:[12])
 }
 assert.deepEqual(await run(),{...session,orderNumbers:[12]})
 env.PF_ORDER_NOTICES='yes'
 assert.deepEqual(await run(),{...session,orderNumbers:[12],orderStages:{12:'Ready'}})
 assert.deepEqual(calls.map(([op])=>op),['pf_agent_panel','pf_agent_notices'])
 for(const [,data] of calls){assert.equal(data.pc,'counter');assert.equal(data.sid,'paired')}
 globalThis.fetch=async()=>new Response(null,{status:503})
 assert.deepEqual(await run(),session)
}finally{globalThis.fetch=original}
