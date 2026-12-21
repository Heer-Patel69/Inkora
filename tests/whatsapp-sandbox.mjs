// Runs locally with synthetic fixtures, no provider or production requests.
import {createHash,createHmac,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {createRequire} from 'node:module'
import os from 'node:os'
import path from 'node:path'
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pf-wa-'))
const require=createRequire(import.meta.url)
await fs.copyFile(require.resolve('pdf-lib/dist/pdf-lib.esm.min.js'),path.join(dir,'pdf.mjs'))
await fs.copyFile(new URL('../ops/whatsapp.mjs',import.meta.url),path.join(dir,'whatsapp.mjs'))
const {default:worker}=await import(path.join(dir,'whatsapp.mjs'))
const {PDFDocument}=await import(path.join(dir,'pdf.mjs'))
const doc=await PDFDocument.create();doc.addPage();doc.addPage()
const data=await doc.save()
const digest=d=>createHash('sha256').update(d).digest('hex')
const secret=randomBytes(32).toString('hex'),seen=new Map(),messages=[],pending=[]
const env={WA_VERIFY_HASH:digest('challenge'),WHATSAPP_APP_SECRET:secret,WA_TEST_MODE:'sandbox',WA_TEST_WABA_ID:'1000001',WA_TEST_PHONE_ID:'2000001',WA_TEST_RECIPIENT:'3000001',WA_TEST_TOKEN:'test',WA_TEST_SHOP:'fixture',TEST_RECEIPTS:{put(k,v,params){assert.equal(params.onlyIf.get('If-None-Match'),'*');if(seen.has(k))return null;seen.set(k,v);return {}}}}
const endpoint='https://example.invalid/v1/webhooks/whatsapp'
const req=(url,opt,e=env)=>worker.fetch(new Request(url,opt),e,{waitUntil:p=>pending.push(p)})
const challenge=endpoint+'?hub.mode=subscribe&hub.challenge=00123&hub.verify_token='
assert.equal(await (await req(challenge+'challenge')).text(),'00123')
assert.equal((await req(challenge+'bad')).status,403)
let media='https://lookaside.fbsbx.com/file',rate=200,fetches=0
const old=global.fetch
global.fetch=async(url,o)=>{
 fetches++;assert.equal(o.redirect,'manual')
 if(url==='https://printflix.pages.dev/v1/public/shops/fixture')return Response.json({id:'fixture',name:'Fixture',bw:rate,color:1000,ordering:{payAtShop:true,maxPages:100,maxPaise:50000}})
 assert.equal(o.headers.Authorization,'Bearer test')
 if(url==='https://graph.facebook.com/v27.0/4000001?phone_number_id=2000001')return Response.json({id:'4000001',url:media,mime_type:'application/pdf',sha256:digest(data),file_size:data.length})
 if(url==='https://lookaside.fbsbx.com/file')return new Response(data)
 assert.equal(url,'https://graph.facebook.com/v27.0/2000001/messages')
 messages.push(JSON.parse(o.body));return Response.json({messages:[{id:'ok'}]})
}
const base={id:'a',timestamp:String(Math.floor(Date.now()/1000)),from:env.WA_TEST_RECIPIENT,type:'document',document:{id:'4000001',mime_type:'application/pdf',sha256:digest(data)}}
async function send(m,e=env,waba=env.WA_TEST_WABA_ID,phone=env.WA_TEST_PHONE_ID,bad=false){
 const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{metadata:{phone_number_id:phone},messages:[m]}}]}]})
 const sig=createHmac('sha256',bad?'other':secret).update(body).digest('hex')
 const res=await req(endpoint,{method:'POST',headers:{'Content-Length':String(body.length),'X-Hub-Signature-256':'sha256='+sig},body},e)
 await Promise.all(pending)
 return res.status
}
try{
 assert.equal(await send(base,{...env,WHATSAPP_APP_SECRET:''}),503)
 assert.equal(await send(base,env,undefined,undefined,true),403)
 await send(base,env,'999999');await send(base,env,undefined,'999999');await send({...base,from:'888888'});await send({...base,timestamp:'1'});await send(base,{...env,WA_TEST_MODE:'off'})
 assert.equal(fetches,0)
 await Promise.all([send(base),send(base)])
 assert.equal(messages.length,1)
 assert.match(messages[0].interactive.body.text,/2 pages/)
 const choose=(id,n,i=0)=>send({...base,id,type:'interactive',interactive:{button_reply:messages[n].interactive.action.buttons[i].reply}})
 await choose('b',0)
 assert.match(messages[1].interactive.body.text,/₹4\.00/)
 await choose('c',1);await choose('d',1)
 assert.equal(messages.length,3)
 assert.match(messages[2].text.body,/No order/)
 await choose('e',0,1)
 assert.match(messages[3].interactive.body.text,/₹20\.00/)
 await send({...base,id:'f'})
 await choose('g',4);rate=300;await choose('h',5)
 assert.match(messages[6].text.body,/rate changed/)
 media='https://example.invalid/'
 await send({...base,id:'i'})
 assert.match(messages[7].text.body,/Could not verify/)
 assert.ok(messages.every(x=>x.to===env.WA_TEST_RECIPIENT))
 assert.ok([...seen.keys()].every(x=>/^wa-test\/receipts\/[a-f0-9]{64}$/.test(x)))
 console.log('PASS challenge, raw signature, missing secret, scoped sender, replay, PDF, BW, colour, no orders, changed rates and blocked media host')
}finally{global.fetch=old;await fs.rm(dir,{recursive:true,force:true})}
