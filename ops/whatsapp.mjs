const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
import {PDFDocument} from './pdf.mjs'
async function digest(value){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))))}
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
async function whatsapp(req,env,url,ctx){
 const deny=()=>reply({error:'Invalid verification'},403)
 if(req.method==='GET'){
  const query=url.searchParams,challenge=query.get('hub.challenge')
  if(!env.WA_VERIFY_HASH||query.get('hub.mode')!=='subscribe'||!challenge||challenge.length>256||
     await digest(query.get('hub.verify_token')||'')!==env.WA_VERIFY_HASH)return deny()
  return new Response(challenge,{headers:{'Content-Type':'text/plain','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
 }
 if(req.method!=='POST')return reply({error:'POST required'},405)
 const signature=req.headers.get('X-Hub-Signature-256')||''
 if(!/^sha256=[a-f0-9]{64}$/.test(signature))return deny()
 if(!env.WHATSAPP_APP_SECRET)return reply({error:'Receiver unavailable'},503)
 const length=Number(req.headers.get('Content-Length'))
 if(!length||length>1048576)return reply({error:'Invalid payload size'},413)
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength!==length)return deny()
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.WHATSAPP_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const sig=Uint8Array.from(signature.slice(7).match(/../g),s=>parseInt(s,16))
 if(!await crypto.subtle.verify('HMAC',key,sig,bytes))return deny()
 let event
 try{event=JSON.parse(new TextDecoder().decode(bytes))}catch{return reply({error:'Invalid JSON'},400)}
 if(event?.object!=='whatsapp_business_account'||!Array.isArray(event.entry))return reply({error:'Invalid event'},400)
 let messages=0,statuses=0
 const batch=[]
 for(const e of event.entry){
  for(const c of Array.isArray(e?.changes)?e.changes:[]){
   if(c?.field!=='messages')continue
   if(Array.isArray(c.value?.messages))messages+=c.value.messages.length
   if(enabled(env)&&e.id===env.WA_TEST_WABA_ID&&c.value?.metadata?.phone_number_id===env.WA_TEST_PHONE_ID&&Array.isArray(c.value.messages)){
    for(const m of c.value.messages)if(eligible(m,env))batch.push(m)
   }
   if(Array.isArray(c.value?.statuses))statuses+=c.value.statuses.length
  }
 }
 // Do not expose chat content, phone numbers, tokens or filenames.
 if(batch.length>10)return reply({error:'Test event too large'},413)
 if(batch.length)ctx.waitUntil(processBatch(batch,env))
 console.log('Verified WhatsApp event',{messages,statuses})
 return reply({received:true})
}
export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url)
  if(url.pathname==='/healthz'&&req.method==='GET')return reply({mode:'test',webhookConfigured:Boolean(env.WA_VERIFY_HASH&&env.WHATSAPP_APP_SECRET),testRepliesConfigured:enabled(env),orders:false,printing:false,payments:false})
  if(url.pathname!=='/v1/webhooks/whatsapp')return new Response(null,{status:404})
  return whatsapp(req,env,url,ctx)
 }
}

// Test number only. This module has no production order credentials or dispatch path.
const numeric=v=>typeof v==='string'&&/^\d{5,24}$/.test(v)
const enabled=e=>Boolean(e.WA_TEST_MODE==='sandbox'&&numeric(e.WA_TEST_WABA_ID)&&
 numeric(e.WA_TEST_PHONE_ID)&&numeric(e.WA_TEST_RECIPIENT)&&e.WA_TEST_TOKEN&&
 e.WHATSAPP_APP_SECRET&&e.WA_VERIFY_HASH&&e.TEST_RECEIPTS&&/^[a-z0-9-]{1,90}$/.test(e.WA_TEST_SHOP||''))
function eligible(m,e){
 const age=Date.now()/1000-Number(m?.timestamp)
 return m?.from===e.WA_TEST_RECIPIENT&&typeof m.id==='string'&&m.id.length>0&&m.id.length<=512&&
  age>=-60&&age<900&&(m.type==='document'||m.type==='interactive'||m.type==='text'&&m.text?.body?.trim()==='PF TEST')
}
const graph='https://graph.facebook.com/v27.0/'
async function call(url,e,body){
 const headers={Authorization:'Bearer '+e.WA_TEST_TOKEN}
 if(body)headers['Content-Type']='application/json'
 const res=await fetch(url,{method:body?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(6000),headers,body:body?JSON.stringify(body):undefined})
 if(!res.ok)throw Error('provider')
 return res
}
async function countPages(d,e){
 if(!numeric(d?.id)||d.mime_type!=='application/pdf')throw Error('type')
 const info=await (await call(graph+d.id+'?phone_number_id='+e.WA_TEST_PHONE_ID,e)).json()
 const url=new URL(info.url),limit=2*1024*1024
 if(url.origin!=='https://lookaside.fbsbx.com'||url.username||url.password||info.mime_type!=='application/pdf'||
  info.id!==d.id||!Number.isInteger(info.file_size)||info.file_size<5||info.file_size>limit)throw Error('media')
 const media=await call(url.href,e)
 const data=new Uint8Array(info.file_size)
 let offset=0
 for await(const chunk of media.body){
  if(offset+chunk.length>data.length)throw Error('size')
  data.set(chunk,offset);offset+=chunk.length
 }
 if(offset!==data.length||new TextDecoder().decode(data.subarray(0,5))!=='%PDF-')throw Error('pdf')
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
 const b64=btoa(String.fromCharCode(...hash))
 if(![hex(hash),b64].includes(d.sha256)||![hex(hash),b64].includes(info.sha256))throw Error('digest')
 const pdf=await PDFDocument.load(data,{updateMetadata:false,throwOnInvalidObject:true})
 const n=pdf.getPageCount()
 if(!Number.isSafeInteger(n)||n<1||n>100)throw Error('pages')
 return n
}
const textBody=body=>({type:'text',text:{body}})
async function seal(e,s){
 const enc=new TextEncoder()
 const k=await crypto.subtle.importKey('raw',enc.encode(e.WHATSAPP_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return hex(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(['pf-test-v1',e.WA_TEST_WABA_ID,e.WA_TEST_PHONE_ID,e.WA_TEST_RECIPIENT,e.WA_TEST_SHOP,s].join('|')))))
}
async function buttons(e,body,prefix,choices){
 return {type:'interactive',interactive:{type:'button',body:{text:body},action:{buttons:await Promise.all(choices.map(async ([k,title])=>{
  const v=prefix+'.'+k
  return {type:'reply',reply:{title,id:v+'.'+await seal(e,v)}}
 }))}}}
}
async function answer(m,e){
 if(m.type==='text')return textBody('PrintFlix test only. Send a non-sensitive PDF up to 2 MiB. This test does not print, charge or create orders.')
 if(m.type==='document'){
  let n
  try{n=await countPages(m.document,e)}catch{return textBody('Could not verify the test PDF. Use an unlocked, non-sensitive PDF up to 2 MiB and 100 pages.')}
  const ref=(await seal(e,m.id)).slice(0,16)
  return buttons(e,'PrintFlix test only. '+n+' pages, A4, 1 copy, single-sided. Select a colour mode.',[ref,Date.now()+600000,n].join('.'),[['bw','B&W'],['colour','Colour']])
 }
 const id=m.interactive?.button_reply?.id
 if(typeof id!=='string'||id.length>180)return
 const parts=id.split('.')
 if(parts.length!==5&&(parts.length!==7||parts[5]!=='cash'))return
 const [ref,expiry,n,mode,amount,tag]=parts
 const v=id.slice(0,id.lastIndexOf('.'))
 if(!/^[a-f0-9]{16}$/.test(ref)||await seal(e,v)!==id.split('.').at(-1)||!['bw','colour'].includes(mode))return
 if(+expiry<Date.now())return textBody('Test quote expired. Please resend the sample PDF.')
 const r=await fetch('https://printflix.pages.dev/v1/public/shops/'+e.WA_TEST_SHOP,{redirect:'manual',signal:AbortSignal.timeout(6000)})
 if(!r.ok)throw Error('shop')
 const shop=await r.json(),rate=mode==='bw'?shop.bw:shop.color
 const total=rate*Number(n)
 if(shop.id!==e.WA_TEST_SHOP||!shop.ordering?.payAtShop||!Number.isSafeInteger(rate)||rate<=0||
 !(+n<=shop.ordering.maxPages&&total<=shop.ordering.maxPaise))return textBody('Pay at Shop is unavailable for this test quote.')
 if(tag){
  if(String(total)!==amount)return textBody('The rate changed. Resend the test PDF to get a new quote.')
  // One confirmation per document even if the same button is clicked twice.
  if(!await reserve(e,'confirm-'+ref))return
  return textBody('Test complete. Pay at Shop selected. No order, charge or print was created.')
 }
 return buttons(e,'Test quote for '+shop.name+'\n'+n+' pages, '+mode+' · ₹'+(total/100).toFixed(2)+'\nNo charge or print.',v+'.'+total,[['cash','Pay at Shop']])
}
async function reserve(e,id){
 const key='wa-test/receipts/'+await seal(e,id)
 return Boolean(await e.TEST_RECEIPTS.put(key,'1',{onlyIf:new Headers({'If-None-Match':'*'})}))
}
async function processBatch(batch,e){
 for(const m of batch){
  try{
   if(!await reserve(e,'in-'+m.id))continue
   const result=await answer(m,e)
   if(!result)continue
   const res=await call(graph+e.WA_TEST_PHONE_ID+'/messages',e,{messaging_product:'whatsapp',to:e.WA_TEST_RECIPIENT,...result})
   if(!(await res.json()).messages?.[0]?.id)throw Error('unconfirmed')
   console.log('Test response accepted')
  }catch{console.warn('Test event requires review. No automatic resend.')}
 }
}
