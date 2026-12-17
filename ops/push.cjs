// Payload-free Web Push. Endpoints are encrypted and bound to their shop.
const crypto=require('node:crypto')
const table='/rest/v1/pf_owner_push'
const b64=b=>Buffer.from(b).toString('base64url')
function keys(secret){
 const derive=label=>Buffer.from(crypto.hkdfSync('sha256',secret,'pf-push-v1',label,32))
 const ec=crypto.createECDH('prime256v1')
 ec.setPrivateKey(derive('vapid'))
 const raw=ec.getPublicKey()
 const key=crypto.createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:b64(raw.subarray(1,33)),y:b64(raw.subarray(33)),d:b64(ec.getPrivateKey())}})
 return {key,publicKey:b64(raw),storage:derive('storage')}
}
function destination(endpoint){
 if(typeof endpoint!=='string'||endpoint.length>2800)throw Error('Invalid subscription')
 const u=new URL(endpoint)
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)&&!u.hostname.endsWith('.notify.windows.com'))throw Error('Unsupported push service')
 return u
}
function seal(id,endpoint,k){
 const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',k.storage,iv)
 c.setAAD(Buffer.from(id))
 return b64(Buffer.concat([iv,c.update(endpoint),c.final(),c.getAuthTag()]))
}
function open(id,sealed,k){
 const b=Buffer.from(sealed,'base64url'),c=crypto.createDecipheriv('aes-256-gcm',k.storage,b.subarray(0,12))
 c.setAAD(Buffer.from(id));c.setAuthTag(b.subarray(-16))
 return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString()
}
async function sendPush(endpoint,k){
 const u=destination(endpoint)
 const jwt=b64(JSON.stringify({typ:'JWT',alg:'ES256'}))+'.'+b64(JSON.stringify({aud:u.origin,sub:'https://printflix.pages.dev/contact',exp:Math.floor(Date.now()/1000)+3600}))
 const sig=crypto.sign('sha256',Buffer.from(jwt),{key:k.key,dsaEncoding:'ieee-p1363'})
 return fetch(u,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{TTL:'300',Authorization:'vapid t='+jwt+'.'+b64(sig)+', k='+k.publicKey}})
}
function channel(secret,api,token,id){
 const k=keys(secret)
 const where=table+'?shop_id=eq.'+id
 const remove=device=>api(where+'&device=eq.'+device,{token,method:'DELETE'})
 async function manage(b){
  if(b.action==='key')return {publicKey:k.publicKey}
  const endpoint=destination(b.endpoint).href
  const device=crypto.createHash('sha256').update(endpoint).digest('hex')
  const rows=await api(where+'&select=device&limit=12',{token})
  const enabled=rows.some(x=>x.device===device)
  if(b.action==='status')return {enabled}
  if(b.action==='off'){await remove(device);return {enabled:false}}
  if(b.action==='on'){
   if(!enabled&&rows.length>=12)throw Error('Device limit')
   await api(table+'?on_conflict=shop_id,device',{token,method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:{shop_id:id,device,sealed:seal(id,endpoint,k)}})
   return {enabled:true}
  }
  throw Error('Invalid operation')
 }
 async function notify(){
  const rows=await api(where+'&select=device,sealed&limit=12',{token})
  await Promise.allSettled(rows.map(async row=>{
   const res=await sendPush(open(id,row.sealed,k),k)
   if([404,410].includes(res.status))await remove(row.device)
  }))
 }
 return {manage,notify}
}
module.exports={channel,keys,seal,open,sendPush,destination}
