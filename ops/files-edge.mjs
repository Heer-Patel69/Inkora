// Private temporary objects only. Client requests cannot choose object keys.
const filePath=id=>'temporary/pay-at-shop/24h/v1/'+id+'.pdf'
const fileError=(error,status=503)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}})
async function cleanFile(bucket,key){
 for(let n=0;n<3;n++){
  try{await bucket.delete(key);return}catch{await new Promise(resolve=>setTimeout(resolve,150*2**n))}
 }
 console.error('Temporary document cleanup deferred to lifecycle')
}
async function documentRoute(request,env,ctx,path){
 const bucket=env.PRINT_DOCS
 if(path==='/api/documentCommit')return fileError('Unavailable',404)
 if(!bucket&&path.startsWith('/api/document'))return fileError('Document storage unavailable')
 if(path==='/api/documentOrder'&&Number(request.headers.get('Content-Length'))>25165824)return fileError('Upload exceeds 24 MB.',413)
 const r=await env.PRINTFLIX.fetch(request)
 if(!r.ok)return r
 const object=r.headers.get('X-PF-Object')
 if(!object||!/^[0-9a-f-]{36}$/.test(object)){
  return path.startsWith('/api/document')?fileError('Document unavailable.',404):r
 }
 const key=filePath(object)
 if(path==='/api/documentOrder'){
  const ticket=r.headers.get('X-PF-Ticket')
  if(!ticket||!r.body)return fileError('Missing document')
  // R2 must durably accept the full PDF before an order becomes visible.
  try{await bucket.put(key,await r.arrayBuffer(),{httpMetadata:{contentType:'application/pdf'}})}catch{return fileError('Storage busy. Retry this order.')}
  const url=new URL(request.url)
  const result=await env.PRINTFLIX.fetch(new Request(url.origin+'/api/documentCommit',{method:'POST',headers:{Origin:url.origin,'X-InkOra':'1','Content-Type':'application/json'},body:JSON.stringify({ticket})}))
  if(!result.ok){
   if(result.status>=400&&result.status<500)ctx.waitUntil(cleanFile(bucket,key))
   return result
  }
  const {order,stored}=await result.json()
  if(!stored)ctx.waitUntil(cleanFile(bucket,key))
  return Response.json(order,{headers:{'Cache-Control':'no-store'}})
 }
 if(path==='/api/documentRead'){
  const file=await bucket.get(key)
  if(!file)return fileError('Print file is no longer available.',410)
  return new Response(file.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="PrintFlix.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }
 ctx.waitUntil(cleanFile(bucket,key))
 const response=new Response(r.body,r)
 response.headers.delete('X-PF-Object')
 return response
}
