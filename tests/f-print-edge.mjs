// No live bindings. Execute the actual bundled fragment with a closed fixture transport.
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const object='00000000-0000-0000-0000-000000000123'
const draft='temporary/pay-at-shop/24h/v1/'+object+'.pdf',hold='in-flight/pay-at-shop/v2/'+object+'.pdf'
const source=readFileSync(new URL('../ops/files-edge.mjs',import.meta.url),'utf8')
function fixture(){
 const events=[],tasks=[],rows=new Map(),cleanup=[]
 const env={PF_RELAY:'fixture',PF_PUBLIC_KEY:'fixture',PRINT_DOCS:{
  put:async(k,body,metadata)=>{events.push('store');rows.set(k,{body,...metadata})},
  get:async k=>rows.get(k),
  delete:async keys=>{for(const k of [keys].flat()){events.push('delete');rows.delete(k)}}
 },PRINTFLIX:{fetch:async req=>{
  switch(new URL(req.url).pathname){
   case '/api/documentOrder':return new Response('synthetic',{headers:{'X-PF-Object':object,'X-PF-Pages':'2','X-PF-Ticket':'fixture'}})
   case '/api/documentCommit':events.push('commit');return new Response('{}',{status:env.commitStatus||503})
   case '/v1/agents/heartbeat':return Response.json({shop:'fixture',device:'local'})
   default:throw Error('Unexpected route')
  }
 }}}
 const fetch=async(url,options)=>{
  const b=JSON.parse(options.body)
  if(b.op==='stage'){
   assert.deepEqual(b.removed,[object]);events.push('stage');return Response.json({})
  }
  assert.equal(b.sid,'fixture')
  assert.equal(b.pc,'local')
  switch(url.split('/').at(-1)){
   case 'pf_dispatch_cleanup':
    if(b.removed.length)events.push('receipt')
    return Response.json(cleanup)
   case 'pf_dispatch':
    events.push(b.op)
    if(b.op==='document')return Response.json({object,sides:2})
    if(b.op==='start'||b.op==='review')return Response.json({ok:true})
    throw Error('Unexpected state')
   case 'pf_complete_print':events.push('proof');return Response.json({ok:true})
   default:throw Error('Unexpected RPC')
  }
 }
 const {agentPrint,documentRoute,reconcileCloud}=runInNewContext(source+'\n;({agentPrint,documentRoute,reconcileCloud})',
  {fetch,Request,Response,URL,crypto,setTimeout})
 const ctx={waitUntil:task=>tasks.push(task)}
 const request=(path,b={})=>{
  const body=JSON.stringify({identity:'printer',ticket:'fixture',...b})
  return new Request('https://fixture.invalid'+path,{method:'POST',body,headers:{Authorization:'Bearer '+'a'.repeat(76),'X-InkOra':'agent','Content-Length':String(body.length)}})
 }
 return {env,events,rows,cleanup,drain:()=>Promise.all(tasks),
  upload:()=>documentRoute(request('/api/documentOrder'),env,ctx,'/api/documentOrder'),
  dispatch:(op,b)=>agentPrint(request('/v1/agents/print/'+op,b),env,op,ctx),
  sweep:()=>reconcileCloud(env,'fixture','local','printer')}
}
test('Schedule orphan cleanup before storing temporary data',async()=>{
 const f=fixture();f.env.PF_RETENTION='yes'
 await f.upload();assert.deepEqual(f.events,['stage','store','commit'])
})
test('Commit uncertainty retains the draft, definite refusal releases it',async()=>{
 for(const commitStatus of [503,409]){
  const f=fixture()
  f.env.commitStatus=commitStatus
  assert.equal((await f.upload()).status,commitStatus)
  await f.drain()
  assert.deepEqual(f.events.slice(0,2),['store','commit'])
  assert.equal(f.rows.has(draft),commitStatus===503)
 }
})
test('Spool review keeps both objects until eligible evidence and cleanup receipt',async()=>{
 const f=fixture()
 await f.upload()
 const response=await f.dispatch('document')
 assert.equal(response.status,200)
 assert.match(response.headers.get('Cache-Control'),/private,no-store/)
 assert.equal((await f.dispatch('start')).status,200)
 assert.deepEqual(f.events.slice(-3),['document','store','start'])
 await f.dispatch('review')
 await f.sweep()
 assert.equal(f.events.includes('proof'),false)
 assert.deepEqual([...f.rows.keys()],[draft,hold])
 f.cleanup.push(object)
 await f.dispatch('review',{id:'ABCDEF0123',ippId:7,sheets:1,impressions:2})
 await f.drain()
 assert.deepEqual(f.events.slice(-4),['proof','delete','delete','receipt'])
 assert.equal(f.rows.size,0)
})
test('Failed object removal never creates a removal receipt',async()=>{
 const f=fixture()
 f.cleanup.push(object)
 f.env.PRINT_DOCS.delete=async()=>{throw Error('fixture storage outage')}
 await assert.rejects(f.sweep(),/storage outage/)
 assert.equal(f.events.includes('receipt'),false)
})
