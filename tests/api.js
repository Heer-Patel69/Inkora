const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {PDFDocument}=require('pdf-lib')
process.env.INKORA_DATA=fs.mkdtempSync(path.join(os.tmpdir(),'inkora-test-'))
process.env.PORT='4827'
process.env.INKORA_ADMIN='test-only'
let clock=Date.now()
Date.now=()=>clock
const {server,db}=require('../server')
const host='http://127.0.0.1:4827'
function client(){
 let cookie=''
 return async(action='state',obj={},status=200)=>{
 const r=await fetch(host+'/api/'+action,{method:'POST',headers:{cookie,'X-InkOra':'1','X-InkOra-Shop':'campus'},body:action==='upload'?obj:JSON.stringify(obj)})
 if(r.headers.has('set-cookie'))cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
 const body=await r.json();assert.equal(r.status,status,action+' '+body.error);return body
 }
}
const c=client(),m=client(),other=client()
async function login(api,login,fields={}){
 const {code}=await api('otp',{login});await api('verify',{code,...fields})
}
let file,order
test.after(()=>{server.close();db.close()})
test('static site, QR and shop discovery',async()=>{
 for(const url of ['/','/icons.js','/app.js','/style.css','/press.svg','/qr?shop=campus']){
 const r=await fetch(host+url);assert.equal(r.status,200,url);assert.ok((await r.text()).length>100)
 }
 assert.equal((await c()).shops.length,6)
})
test('validate files and tenant permissions',async()=>{
 await login(c,'9999900000');await login(m,'campus@demo.local')
 await c('upload',Buffer.from('not a pdf'),400)
 const pdf=await PDFDocument.create();pdf.addPage();pdf.addPage();file=await pdf.save()
 const f=await c('upload',file);assert.equal(f.pages,2)
 await other('remove',f,400);await other('pause',{minutes:15},403)
 await other('ban',{id:'pixel',value:true},403)
 await c('reserve',{shop:'campus',groups:[{copies:1,files:[{id:f.id,range:'1-3'}]}]},400)
 const args={shop:'campus',request:'a',pickupMinutes:60,instructions:'Staple please',groups:[{orientation:'Landscape',mode:'Custom',copies:2,files:[{id:f.id,colors:'1'}]}]}
 const both=await Promise.all([c('reserve',args),c('reserve',args)])
 assert.equal(both[0].id,both[1].id);order=both[0];assert.equal(order.amount,1900)
})
test('pause blocks payment and duplicate payment never creates another order',async()=>{
 const {id}=order
 await m('pause',{minutes:15});await c('pay',{id},400);await m('pause',{minutes:0})
 await other('pay',{id},403);await c('pay',{id});await c('pay',{id})
 const {queue}=await m();assert.equal(queue.length,1);assert.equal(queue[0].code,undefined)
 assert.equal(queue[0].instructions,'Staple please');assert.equal(queue[0].pickupMinutes,60);assert.equal(queue[0].groups[0].orientation,'Landscape')
 assert.equal((await other()).orders.length,0)
})
test('print, purge files, rate limit pickup and invalidate collected code',async()=>{
 const {id}=order
 clock+=14000;assert.equal((await c()).orders[0].status,'Printing')
 await c('cancel',{id},400);clock+=20000
 const o=(await c()).orders[0];assert.equal(o.status,'Ready')
 assert.equal(db.prepare('select count(*) as n from files').get().n,0)
 for(let k=0;k<5;k++)assert.ok((await m('pickup',{id,code:'0000'})).error)
 await m('pickup',{id,code:o.code},400);clock+=301000
 await m('pickup',{id,code:o.code});await m('pickup',{id,code:o.code},400)
 assert.equal((await c()).orders[0].code,undefined)
})
test('reservation expires without a charge and removes assets',async()=>{
 const f=await c('upload',file)
 const {id}=await c('reserve',{shop:'campus',request:'b',groups:[{copies:1,files:[f]}]})
 clock+=121000;await c('pay',{id},400)
 assert.equal(db.prepare('select count(*) as n from files').get().n,0)
})
test('merchant onboarding, first connect and renewal',async()=>{
 await login(other,'new@example.test',{name:'New',address:'Ahmedabad',pin:'380009'})
 assert.equal((await other()).shop.until,clock+30*86400000)
 await other('connect');await other('connect',{},400)
 const until=(await other()).shop.until
 await other('renew',{plan:'Basic',extra:0},400)
 await other('renew',{plan:'Plus',extra:1})
 assert.equal((await other()).shop.until,until+30*86400000)
})
test('walk-in idle window and late start',async()=>{
 await m('walk',{index:0,pages:2})
 const f=await c('upload',file)
 const {id}=await c('reserve',{shop:'campus',request:'c',groups:[{copies:1,mode:'Colour',files:[f]}]})
 await c('pay',{id});clock+=30000
 assert.equal((await c()).orders[0].status,'Queued')
 clock+=100000;assert.equal((await c()).orders[0].status,'Printing')
 clock+=10000;await c()
 const a=await c('upload',file)
 const r=await c('reserve',{shop:'campus',request:'d',groups:[{copies:1,files:[a]}]})
 await c('pay',{id:r.id});clock+=901000;assert.notEqual((await c()).orders[0].status,'Refunded')
})

test('volume, duplex, service fee and coupon totals come from the server',async()=>{
 const prices={bw:200,color:1000,fee:100,bwCost:50,colorCost:300,duplex:{bw:125,color:650},tiers:[{from:2,bw:150,color:800}]}
 await other('rates',prices)
 assert.equal((await c()).shops[0].bw,150)
 await m('rates',prices)
 await m('rates',{...prices,tiers:[prices.tiers[0],prices.tiers[0]]},400)
 const coupon={code:'INK10',type:'Percent',value:10,max:500,min:200,limit:1,per:1,expires:0}
 await m('coupon',coupon)
 await m('coupon',coupon,400)
 const first=await c('upload',file),second=await c('upload',file)
 const args={shop:'campus',request:'volume',coupon:'ink10',groups:[{copies:2,mode:'B&W',files:[first]},{copies:1,duplex:true,mode:'Colour',files:[second]}]}
 const estimate=await c('estimate',args)
 assert.deepEqual(estimate,{subtotal:1900,fee:100,coupon:'INK10',discount:190,amount:1810})
 const order=await c('reserve',args)
 assert.equal(order.amount,1810)
 assert.equal(order.groups[0].cost,undefined)
 const next=await c('upload',file)
 const attempt={...args,request:'other',groups:[{copies:1,mode:'B&W',files:[next]}]}
 await c('reserve',attempt,400)
 await c('cancel',{id:order.id})
 assert.equal((await c('estimate',attempt)).amount,370)
 await m('toggleCoupon',{code:'INK10'})
 await c('reserve',attempt,400)
 await c('remove',next)
})
test('weekly closure applies to checkout and no private costs leak to the public',async()=>{
 const hours=Array.from({length:7},()=>({from:'09:00',to:'20:00',closed:true}))
 await m('hours',{hours:[]},400)
 await m('hours',{hours,notice:'Local demo'})
 const shop=(await c()).shops[0]
 assert.equal(shop.online,false);assert.equal(shop.bwCost,undefined);assert.equal(shop.coupons,undefined)
 await c('reserve',{shop:'campus',request:'closed'},400)
 const {isOpen}=require('../commerce')
 hours[1].closed=false
 assert.equal(isOpen({hours},Date.parse('2026-12-14T03:30:00Z')),true)
 assert.equal(isOpen({hours},Date.parse('2026-12-14T14:30:00Z')),false)
})
test('reviews require pickup and partner contacts stay private',async()=>{
 const id=order.id
 await other('review',{id,stars:5,message:'test message'},403)
 await c('review',{id,stars:4,message:'test message'})
 await c('review',{id,stars:4,message:'test message'},400)
 const anon=client()
 const r=await anon()
 assert.equal(r.reviews.length,1)
 assert.equal(r.reviews[0].phone,undefined)
 await anon('partner',{name:'Test',city:'Gota',email:'demo@example.test'})
 assert.equal((await anon()).partners,undefined)
 await anon('partnerDecision',{},403)
 const admin=client()
 await admin('admin',{secret:'test-only'})
 const p=(await admin()).partners[0]
 await admin('partnerDecision',{id:p.id,status:'Approved'})
 const {status,code}= (await admin()).partners[0]
 assert.equal(status,'Approved');assert.match(code,/^[A-F0-9]{10}$/)
 const newShop=client()
 await login(newShop,'newstore@example.test',{name:'Example copy shop',pin:'380001',address:'Gota, Ahmedabad',partnerCode:code})
 await newShop('connect')
 await newShop('connect',{},400)
 await newShop('renew',{plan:'Plus',extra:0})
 await newShop('renew',{plan:'Plus',extra:1})
 const entries=(await admin()).partners[0].ledger
 assert.deepEqual(entries.map(e=>e.amount),[20000,5480])
 assert.equal((await anon()).shops.at(-1).referrer,undefined)
})
