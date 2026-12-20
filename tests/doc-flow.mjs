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
