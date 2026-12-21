// Real loopback HTTP, synthetic JPEG frames. No external destinations or persistence.
const {randomUUID}=require('node:crypto'),http=require('node:http'),assert=require('node:assert/strict')
const sharp=require('sharp'),pdf=require('../ops/print-files.cjs')
const directory=()=>[{ordering:{payAtShop:true,maxPages:100,maxPaise:50000},version:1,bw:200,color:1000}]
async function body(count,target){
 const jpeg=await sharp({create:{width:1400,height:1900,channels:3,background:'white'}}).jpeg().toBuffer()
 const m={slug:'test',request:randomUUID(),tracking:randomUUID(),version:1,sourceBytes:100000000,duplex:false,items:[{copies:1,colour:false,sizes:Array(count).fill(jpeg.length)}]}
 const meta=()=>Buffer.from(JSON.stringify(m))
 if(target){
  m.items[0].sizes.fill(500000)
  const total=target-4-meta().length
  const size=Math.floor(total/count)
  m.items[0].sizes.fill(size);m.items[0].sizes[0]+=total-count*size
 }
 const b=Buffer.alloc(4);b.writeUInt32BE(meta().length)
 return Buffer.concat([b,meta(),...m.items[0].sizes.map(size=>{
  const parts=[jpeg.subarray(0,2)]
  // JPEG comment segments pad bytes independently of decoder pixel cost.
  for(let n=size-jpeg.length;n>0;){
   const k=Math.min(n,60000),a=Buffer.alloc(k,32);a.writeUInt16BE(0xfffe);a.writeUInt16BE(k-2,2);parts.push(a);n-=k
  }
  return Buffer.concat([...parts,jpeg.subarray(2)])
 })])
}
const server=http.createServer((req,res)=>pdf.prepare(req,res,directory,'fixture').catch(e=>{res.writeHead(e.code||500);res.end()}))
async function run(){
 await queuedAbort()
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 for(const [count,target,n] of [[48,24*1024*1024,1],[4,0,100],[1,0,9]]){
  const data=await body(count,target)
  if(target)assert.equal(data.length,target)
  const statuses={},times=[]
  await Promise.all(Array.from({length:n},async(_,i)=>{
   const start=performance.now()
   const res=await fetch('http://127.0.0.1:'+server.address().port,{method:'POST',headers:{origin:'test','cf-connecting-ip':n===9?'shared':n+'-'+i},body:data})
   await res.arrayBuffer()
   if(res.ok)assert.equal(+res.headers.get('X-PF-Pages'),count)
   times.push(Math.round(performance.now()-start))
   statuses[res.status]=(statuses[res.status]||0)+1
  }))
  times.sort((a,b)=>a-b)
  console.log({count,bytes:data.length,n,statuses,ms:[.5,.95,.99].map(k=>times[Math.ceil(k*n)-1])})
  assert.equal(statuses[200],n===9?8:n)
 }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())

async function queuedAbort(){
 const {EventEmitter}=require('node:events')
 let finish
 const blocked=new Promise(resolve=>{finish=resolve})
 const request=i=>Object.assign(new EventEmitter(),{headers:{origin:'test','cf-connecting-ip':'waiting'+i},async *[Symbol.asyncIterator](){await blocked;yield Buffer.alloc(4)}})
 const check=req=>pdf.prepare(req,{},directory,'fixture')
 const pending=[0,1].map(i=>assert.rejects(check(request(i)),e=>e.code===400))
 const aborted=request(2)
 const rejected=check(aborted)
 aborted.emit('aborted')
 try{await assert.rejects(rejected,e=>e.code===429)}
 finally{finish();await Promise.all(pending)}
}
