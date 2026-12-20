// Accept only flattened page images. Never forward customer-supplied PDF code.
const sharp=require('sharp'),{PDFDocument}=require('pdf-lib'),crypto=require('node:crypto')
const limit=24*1024*1024,traffic=new Map()
let running=0
const fail=(message,code=400)=>{throw Object.assign(new Error(message),{code})}
const mac=(payload,key)=>crypto.createHmac('sha256',key).update('print-document-v1:'+payload).digest('hex')
async function build(bytes,directory){
 const len=bytes.readUInt32BE(0)
 if(!len||len>12000)fail('Invalid page list.')
 const m=JSON.parse(bytes.subarray(4,len+4).toString())
 let offset=4+len
 const valid=id=>typeof id==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
 if(!valid(m.request)||!valid(m.tracking)||typeof m.slug!=='string'||!/^[a-z0-9-]{1,90}$/.test(m.slug)||!Array.isArray(m.items)||!m.items.length||m.items.length>10||typeof m.duplex!=='boolean')fail('Invalid order details.')
 const [shop]=await directory(m.slug)
 const opt=shop?.ordering
 if(!opt?.payAtShop||shop.version!==m.version)fail('Rates or hours changed. Reopen the shop.',409)
 let mono=0,colour=0,images=0
 for(const i of m.items){
  if(!Number.isInteger(i.copies)||i.copies<1||i.copies>20||typeof i.colour!=='boolean'||!Array.isArray(i.sizes)||!i.sizes.length||i.sizes.some(x=>!Number.isInteger(x)||x<4||x>limit))fail('Invalid print settings.')
  images+=i.sizes.length
  if(i.colour)colour+=i.copies*i.sizes.length
  else mono+=i.copies*i.sizes.length
 }
 if(images>100||mono+colour>opt.maxPages||mono*shop.bw+colour*shop.color>opt.maxPaise)fail('Order exceeds the shop limits.')
 const doc=await PDFDocument.create(),size=[595.28,841.89]
 for(const item of m.items){
  const pages=[]
  for(const n of item.sizes){
   const input=bytes.subarray(offset,offset+n);offset+=n
   if(input.length!==n||input[0]!==255||input[1]!==216)fail('Expected JPEG page.')
   const image=sharp(input,{limitInputPixels:5500000,failOn:'warning'})
   if(!item.colour)image.greyscale()
   pages.push(await doc.embedJpg(await image.jpeg({quality:93}).toBuffer()))
  }
  for(let j=0;j<item.copies;j++){
   if(m.duplex&&doc.getPageCount()%2)doc.addPage(size)
   for(const image of pages){
    const {width,height}=image.scaleToFit(size[0],size[1])
    doc.addPage(size).drawImage(image,{x:(size[0]-width)/2,y:(size[1]-height)/2,width,height})
   }
  }
 }
 if(offset!==bytes.length)fail('Page list mismatch.')
 const pdf=Buffer.from(await doc.save())
 const args={p_slug:m.slug,p_request:m.request,p_tracking:m.tracking,p_version:m.version,p_mono:mono,p_colour:colour,p_duplex:m.duplex,p_documents:m.items.length,p_digest:crypto.createHash('sha256').update(bytes).digest('hex'),p_object:crypto.randomUUID()}
 return {pdf,args}
}
async function prepare(req,res,directory,key){
 if(!key||!req.headers.origin)fail('Unavailable',403)
 const ip=req.headers['cf-connecting-ip']||req.socket.remoteAddress,now=Date.now()
 for(const [id,v] of traffic)if(v.until<now)traffic.delete(id)
 const v=traffic.get(ip)||{until:now+60000,count:0}
 traffic.set(ip,v)
 if(++v.count>8||running>=2)fail('Busy. Try again shortly.',429)
 running++
 try{
  let n=0,chunks=[]
  for await(const b of req){n+=b.length;if(n>limit)fail('Reduce selected pages to fit 24 MB.',413);chunks.push(b)}
  const {pdf,args}=await build(Buffer.concat(chunks),directory)
  const payload=Buffer.from(JSON.stringify({args,until:Date.now()+120000})).toString('base64url')
  res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':pdf.length,'X-PF-Object':args.p_object,'X-PF-Ticket':payload+'.'+mac(payload,key)})
  res.end(pdf)
 }catch(e){if(Number.isInteger(e.code))throw e;fail('Unable to process the selected pages. Try a smaller file.')}
 finally{running--}
}
function verify(ticket,key){
 const [payload,sig]=String(ticket).split('.')
 if(!key||!/^[a-f0-9]{64}$/.test(sig)||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(mac(payload,key))))fail('Invalid upload.',403)
 const {args,until}=JSON.parse(Buffer.from(payload,'base64url'))
 if(until<Date.now())fail('Upload expired.')
 return args
}
module.exports={prepare,verify,build}
