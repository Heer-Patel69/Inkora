import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),sharp=require('sharp'),{PDFDocument}=require('pdf-lib')
import files from '../ops/print-files.cjs'
import pages from '../pages-release.mjs'
const jpeg=await sharp({create:{width:20,height:40,channels:3,background:'cyan'}}).jpeg().toBuffer()
const meta={slug:'sample',version:4,request:crypto.randomUUID(),tracking:crypto.randomUUID(),duplex:true,items:[{sizes:[jpeg.length],copies:2,colour:false},{sizes:[jpeg.length],copies:1,colour:true}]}
function input(){
 const m=Buffer.from(JSON.stringify(meta)),n=Buffer.alloc(4)
 n.writeUInt32BE(m.length)
 return Buffer.concat([n,m,jpeg,jpeg])
}
const directory=async()=>[{version:4,bw:200,color:1000,ordering:{payAtShop:true,maxPages:100,maxPaise:50000}}]
const result=await files.build(input(),directory)
assert.equal(result.args.p_mono,2)
assert.equal(result.args.p_colour,1)
assert.equal((await PDFDocument.load(result.pdf)).getPageCount(),5)
meta.items[1].copies=21
await assert.rejects(files.build(input(),directory))
meta.items[1].copies=1
const objects=new Map(),work=[]
const headers={},ctx={waitUntil:p=>work.push(p)}
const env={PRINT_DOCS:{put:(k,b)=>objects.set(k,b),get:k=>({body:objects.get(k)}),delete:k=>objects.delete(k)},PRINTFLIX:{fetch:async req=>{
 const path=new URL(req.url).pathname
 if(path.endsWith('documentOrder')){
  const reqData=[Buffer.from(await req.arrayBuffer())]
  reqData.headers={origin:'https://printflix.pages.dev','cf-connecting-ip':'test'}
  let response
  await files.prepare(reqData,{writeHead:(status,h)=>Object.assign(headers,h),end:body=>{response=new Response(body,{headers})}},directory,'test')
  return response
 }
 if(path.endsWith('documentCommit')){
  const ticket=(await req.json()).ticket
  assert.throws(()=>files.verify(ticket+'1','test'))
  const args=files.verify(ticket,'test')
  assert.ok([...objects.keys()][0].endsWith(args.p_object+'.pdf'))
  return Response.json({order:{id:'order-1'},stored:true})
 }
 return Response.json({},{headers:{'X-PF-Object':headers['X-PF-Object']}})
}}}
const post=path=>pages.fetch(new Request('https://printflix.pages.dev/api/'+path,{method:'POST',body:input()}),env,ctx)
const order=await post('documentOrder')
assert.equal(order.headers.get('X-PF-Object'),null)
assert.equal((await order.json()).id,'order-1')
assert.equal(objects.size,1)
const copy=await post('documentRead')
assert.equal((await PDFDocument.load(await copy.arrayBuffer())).getPageCount(),5)
await post('counterAction')
await Promise.all(work)
assert.equal(objects.size,0)
for(const p of ['pdf.min.mjs','pdf.worker.min.mjs']){
 const res=await pages.fetch(new Request('https://printflix.pages.dev/'+p),env)
 assert.match(res.headers.get('Content-Type'),/javascript/)
 assert.ok((await res.text()).length>400000)
}
function grouped(count,extras={}){
 const m=Buffer.from(JSON.stringify({...meta,...extras,items:Array.from({length:count},()=>({sizes:[jpeg.length],copies:1,colour:false}))}))
 const n=Buffer.alloc(4);n.writeUInt32BE(m.length)
 return Buffer.concat([n,m,...Array(count).fill(jpeg)])
}
const batch=await files.build(grouped(11,{orientation:'landscape',sourceBytes:100000000,duplex:false,margin:10}),directory)
assert.equal(batch.args.p_documents,11)
const first=(await PDFDocument.load(batch.pdf)).getPage(0)
assert.ok(first.getWidth()>first.getHeight())
for(const bad of [{sourceBytes:100000001},{paper:'A3'},{margin:-10},{scale:'fake'}])await assert.rejects(files.build(grouped(1,bad),directory))
// End-to-end Pages routing with mock device auth and DB. Untrusted clients cannot set shop or PC.
const actualFetch=globalThis.fetch
const relayEnv={PF_PUBLIC_KEY:'test',PF_RELAY:'a'.repeat(64),PRINTFLIX:{fetch:async req=>{assert.equal(new URL(req.url).pathname,'/v1/agents/heartbeat');return Response.json({device:'pairedPC',shop:'trustedShop'})}},PRINT_DOCS:{head:async()=>({customMetadata:{sha:'0'.repeat(64),pages:'1',orientation:'portrait'}})}}
const command=(op,auth=true,evidence={})=>pages.fetch(new Request('https://printflix.pages.dev/v1/agents/print/'+op,{method:'POST',headers:{'X-InkOra':'agent','Content-Length':'56',Authorization:auth?'Bearer '+'a'.repeat(76):''},body:JSON.stringify({identity:'printer',shop:'forged',device:'other',...evidence})}),relayEnv,ctx)
try{
 globalThis.fetch=async(url,init)=>{
  assert.equal(init.redirect,'manual')
  const args=JSON.parse(init.body)
  assert.equal(args.pc,'pairedPC');assert.equal(args.sid,'trustedShop')
  return Response.json(args.op==='claim'?{job:'abcdef1234',object:crypto.randomUUID(),ticket:crypto.randomUUID(),sides:1,colour:false,duplex:false}:null)
 }
 assert.equal((await command('claim',false)).status,403)
 assert.equal((await (await command('claim')).json()).physical,true)
 assert.equal((await command('start')).status,409)
 globalThis.fetch=async()=>Response.redirect('https://example.invalid/',307)
 assert.equal((await (await command('claim')).json()).physical,false)
 assert.equal((await command('start')).status,409)
}finally{globalThis.fetch=actualFetch}

// A bounded parallel batch still embeds its images in the original order.
const wide=await sharp({create:{width:64,height:32,channels:3,background:'red'}}).jpeg().toBuffer()
const sequence=Buffer.from(JSON.stringify({...meta,duplex:false,items:[{sizes:[wide.length,jpeg.length,wide.length],copies:1,colour:false}]}))
const prefix=Buffer.alloc(4);prefix.writeUInt32BE(sequence.length)
const inputs=Buffer.concat([prefix,sequence,wide,jpeg,wide])
const series=await PDFDocument.load((await files.build(inputs,directory)).pdf)
const {PDFName}=require('pdf-lib')
assert.deepEqual(series.getPages().map(page=>{
 const x=page.node.Resources().lookup(PDFName.of('XObject'))
 const image=x.lookup(x.keys()[0])
 assert.equal(image.dict.get(PDFName.of('ColorSpace')).toString(),'/DeviceGray')
 return image.dict.get(PDFName.of('Width')).asNumber()
}),[64,20,64])
await assert.rejects(files.build(inputs.subarray(0,-1),directory),/Expected JPEG/)
const reports=[]
try{
 globalThis.fetch=async(url,init)=>{assert.equal(init.redirect,'manual');reports.push(JSON.parse(init.body));return new Response(null,{status:204})}
 const relay={...relayEnv,PRINTFLIX:{fetch:async req=>new URL(req.url).pathname.endsWith('heartbeat')?Response.json({shop:'verified',device:'bound'}):Response.json({shopId:'verified',pcs:[['bound']]})}}
 for(const [name,details] of [['heartbeat',{kind:'Tray'}],['heartbeat',{kind:'Service'}],['shop-summary',{testProtocol:1,local:[{name:'private',identity:'b'.repeat(32),status:'Idle'}]}]]){
  const body=JSON.stringify({...details,device:'fake',shop:'other'})
  const response=await pages.fetch(new Request('https://printflix.pages.dev/v1/agents/'+name,{method:'POST',headers:{'Content-Length':String(body.length)},body}),relay,ctx)
  assert.equal(response.status,200)
  await response.json()
  await Promise.all(work)
 }
 assert.equal(reports.length,2)
 assert.equal(reports[0].readings,null)
 assert.equal(reports[1].sid,'verified')
 assert.equal(reports[1].pc,'bound')
 assert.deepEqual(reports[1].readings,{['b'.repeat(32)]:'Idle'})
}finally{globalThis.fetch=actualFetch}

// Read the actual PDF drawing operators, including duplex spacer pages.
const {inflateSync}=await import('node:zlib')
async function labels(count,overrides={}){
 const m=Buffer.from(JSON.stringify({...meta,margin:5,smartMark:true,group:2,items:[{copies:count,colour:true,sizes:[jpeg.length]}],...overrides}))
 const n=Buffer.alloc(4);n.writeUInt32BE(m.length)
 const output=await files.build(Buffer.concat([n,m,jpeg]),directory,async()=>'0001')
 const pdf=await PDFDocument.load(output.pdf)
 return pdf.getPages().map(p=>{
  const streams=p.node.Contents()
  if(!streams)return ''
  const op=inflateSync(streams.lookup(0).getContents()).toString()
  return Buffer.from(op.match(/<([0-9A-F]+)> Tj/)?.[1]||'','hex').toString()
 })
}
assert.deepEqual(await labels(1,{group:null}),['S - 0001'])
assert.deepEqual(await labels(3),['F - 0001  G02','','','','L - 0001  G02'])
for(const option of [{margin:0},{scale:'fill'},{smartMark:false}])assert.deepEqual(await labels(1,option),[''])

// Public status never carries private pickup, document or cancellation data.
let lookup
const testEnv={PF_RELAY:'synthetic',PRINTFLIX:{fetch:async req=>{
 lookup=await req.json()
 return Response.json({id:'private',pickup:'private',reference:'0001',state:'COUNTER_ACCEPTED',phase:'queued',quote:{totalPaise:200,automation:true}})
}}}
const track=(path,b)=>pages.fetch(new Request('https://printflix.in/api/'+path,{method:'POST',headers:{Origin:'https://printflix.in','X-InkOra':'1'},body:JSON.stringify(b)}),testEnv,{})
const issued=await (await track('orderNumber',{})).json()
assert.match(issued.number,/^\d{15}$/)
assert.match(issued.tracking,/^[a-f0-9-]{36}$/)
assert.notEqual((await (await track('orderNumber',issued)).json()).number,issued.number)
assert.equal((await track('orderStatus',{number:'0001'})).status,400)
const tracked=await track('orderStatus',{number:issued.number,cancel:'yes',present:'yes'})
assert.deepEqual(lookup,{tracking:issued.tracking})
assert.match(tracked.headers.get('Cache-Control'),/no-store/)
assert.deepEqual(await tracked.json(),{state:'COUNTER_ACCEPTED',phase:'queued',quote:{automation:true}})

const nativeFetch=globalThis.fetch
try{
 globalThis.fetch=async(url,init)=>{
  assert.match(String(url),/\/rpc\/pf_number_status$/)
  assert.deepEqual(JSON.parse(init.body),{num:1025,proof:'synthetic'})
  return Response.json({state:'COUNTER_ACCEPTED',phase:'queued',eta:3,reference:'private',quote:{automation:true,totalPaise:200}})
 }
 const short=await track('orderStatus',{number:'1025'})
 assert.match(short.headers.get('Cache-Control'),/no-store/)
 assert.deepEqual(await short.json(),{state:'COUNTER_ACCEPTED',phase:'queued',eta:3,quote:{automation:true}})
}finally{globalThis.fetch=nativeFetch}

const proof={ticket:crypto.randomUUID(),id:'ABCDEF1234',ippId:15,impressions:2,sheets:1}
const storedId=crypto.randomUUID()
let removed=[],reviewed=0
try{
 relayEnv.PRINT_DOCS.delete=async keys=>{removed.push(...keys)}
 globalThis.fetch=async(url,init)=>{
  const b=JSON.parse(init.body)
  assert.equal(b.sid,'trustedShop')
  assert.equal(b.pc,'pairedPC')
  if(url.endsWith('/pf_dispatch_cleanup'))return Response.json(b.removed.length?[]:[storedId])
  if(url.endsWith('/pf_complete_print')){
   assert.equal(b.ticket,proof.ticket)
   assert.equal(b.job_code,proof.id)
   assert.equal(b.ipp_id,proof.ippId)
   return Response.json(b.impressions===2?{ok:true}:null)
  }
  assert.equal(b.op,'review')
  reviewed++
  return Response.json({ok:true})
 }
 assert.equal((await command('review',true,proof)).status,200)
 await Promise.all(work)
 assert.equal(reviewed,0)
 assert.deepEqual(removed,['temporary/pay-at-shop/24h/v1/'+storedId+'.pdf','in-flight/pay-at-shop/v2/'+storedId+'.pdf'])
 await command('review',true,{...proof,impressions:1})
 await command('review',true,{ticket:proof.ticket})
 assert.equal(reviewed,2)
 assert.equal(removed.length,2)
}finally{globalThis.fetch=nativeFetch}
