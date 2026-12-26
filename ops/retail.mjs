async function retailRoute(req,env){
 if(env.PF_RETAIL!=='yes'||env.PF_SECURITY!=='enforce')return fileError('Store unavailable.',404)
 const url=new URL(req.url),image=req.method==='GET'&&url.pathname==='/api/retailImage'
 let op,b
 if(image){
  op=url.searchParams.has('owner')?'image_owner':'image'
  b={slug:url.searchParams.get('slug'),id:url.searchParams.get('id')}
 }else{
  if(req.method!=='POST'||url.pathname!=='/api/retail')return fileError('Unavailable.',405)
  try{({op,b}=await boundedJSON(req,2900000))}catch{return fileError('Check your photo or order size.',413)}
  if(!['manage','save','cancel','collect','catalog','checkout'].includes(op)||!b||typeof b!=='object'||Array.isArray(b))return fileError('Invalid action.',400)
 }
 const owner=!['image','catalog','checkout'].includes(op)
 const token=owner?req.headers.get('cookie')?.match(/(?:^|; *)__Host-pf=([\w.-]+)/)?.[1]:undefined
 if(owner&&!token)return fileError('Sign in as the shop owner.',401)
 const call=(action,fields)=>portalCall(env)('rest/v1/rpc/pf_retail',{proof:env.PF_RELAY,op:action,b:fields},token)
 const photo=b.photo
 delete b.photo
 delete b.asset
 if(JSON.stringify(b).length>12000)return fileError('Too much information.',413)
 if(op==='save'&&photo){
  if(!env.RETAIL_IMAGES)return fileError('Photo storage unavailable.')
  if(typeof photo!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(photo))return fileError('Choose a JPEG, PNG or WebP.',400)
  const scope=await call('asset',{})
  if(!scope.ok)return fileError('Shop access required.',403)
  const {shop}=await scope.json()
  const clean=await env.PRINTFLIX.fetch(new Request(upstream+'/api/retailClean',{method:'POST',
   headers:{Origin:upstream,'X-InkOra':'1',Cookie:'__Host-pf='+token},body:Uint8Array.from(atob(photo.split(',')[1]),c=>c.charCodeAt(0))}))
  if(!clean.ok||clean.headers.get('Content-Type')!=='image/webp')return fileError('Choose a smaller, valid photo.',400)
  b.asset=crypto.randomUUID()
  await env.RETAIL_IMAGES.put('retail/'+shop+'/'+b.asset,await clean.arrayBuffer(),{httpMetadata:{contentType:'image/webp'}})
 }
 const r=await call(op,b)
 if(!r.ok){
  const why=(await r.json().catch(()=>null))?.message
  if(r.status===401||r.status===403)return fileError('Sign in to continue.',r.status)
  if(op==='catalog'||image)return fileError('Shop or photo unavailable.',r.status>=500?503:404)
  const safe=['Five listings already published','Refresh product','Refresh price','Check stock','Check availability','Check total or order limit','Confirm cash']
  return fileError(safe.includes(why)?why+'.':op==='save'?'Check the fields and use a unique SKU.':'Refresh the listing and check availability.',r.status>=500?503:409)
 }
 const result=await r.json()
 if(!image)return Response.json(result,{headers:internalHeaders})
 const file=await env.RETAIL_IMAGES?.get('retail/'+result.shop+'/'+result.asset)
 return file?new Response(file.body,{headers:{...internalHeaders,'Content-Type':'image/webp'}}):fileError('Photo unavailable.',404)
}
