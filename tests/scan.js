const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const source=fs.readFileSync('src/scanner.js','utf8')
const context={URL,window:{},document:{},dialog:{querySelector(){},open:false},clearTimeout}
vm.runInNewContext(source,context)
test('QR accepts stable PrintFlix paths and local shop codes only',()=>{
 const origin='https://example.test'
 for(const s of ['campus','/s/campus','/shop/campus/',origin+'/s/campus'])assert.equal(context.shopCode(s,origin),'campus')
 for(const s of ['https://untrusted.test/s/campus','//untrusted.test/s/campus',origin+'/s/campus?wa=x',origin+'/s/%2f','javascript:alert(1)',origin+'/admin/shop'])assert.equal(context.shopCode(s,origin),null)
})
test('QR fallback decodes generated pixels locally',async()=>{
 const qr=require('qrcode'),sharp=require('sharp'),decode=require('../public/jsqr.js')
 const {data,info}=await sharp(await qr.toBuffer('https://example.test/s/campus')).ensureAlpha().raw().toBuffer({resolveWithObject:true})
 assert.equal(decode(new Uint8ClampedArray(data),info.width,info.height).data,'https://example.test/s/campus')
})
test('stream resolving after dialog dismissal stops immediately',async()=>{
 let stopped=false
 Object.assign(context,{camStream:null,cameraFacing:'environment',lang:'en',modal(){},btn(){},form(){},field(){},$:()=>({isConnected:false}),navigator:{mediaDevices:{async getUserMedia(){return {getTracks:()=>[{stop(){stopped=true}}]}}}}})
 context.window.isSecureContext=true
 context.dialog={classList:{add(){},remove(){}},querySelector:()=>({focus(){}}),open:false}
 await context.startScanner()
 assert.equal(stopped,true)
})
test('provider hooks cannot process unsigned events when secrets are absent',async()=>{
 assert.throws(()=>require('../admin-service').processWebhook(null,{},'{}',null,null),{status:503})
 assert.throws(()=>require('../partner-service').processPayoutWebhook(null,'{}',null,null),{status:503})
 await assert.rejects(require('../qr-wa-service').processWhatsappWebhook(null,{},'{}',null,null),{status:503})
})
