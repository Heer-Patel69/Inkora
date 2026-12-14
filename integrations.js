// Kept separate from demo credentials and the simulated job scheduler.
const crypto=require('node:crypto')
const switches=Object.freeze({razorpay:false,kyc:false,payouts:false,whatsapp:false,ipp:false,autoPrint:false})
const disabled=()=>{throw Object.assign(Error('Disabled in the local preview'),{status:403})}
function signed(bytes,signature,secret){
 if(!secret||!signature||!/^[a-f0-9]{64}$/i.test(signature))return false
 return crypto.timingSafeEqual(crypto.createHmac('sha256',secret).update(bytes).digest(),Buffer.from(signature,'hex'))
}
function verifyCapture(raw,signature,secret,order){
 if(!signed(raw,signature,secret))return false
 const e=JSON.parse(raw),p=e.payload?.payment?.entity
 return e.event==='payment.captured'&&p?.status==='captured'&&p.currency==='INR'&&p.amount===order.amount&&!!order.providerId&&p.order_id===order.providerId&&!!p.id
}
async function razorpay(path,payload){
 if(!switches.razorpay)disabled()
 const {RAZORPAY_KEY_ID:id,RAZORPAY_KEY_SECRET:key}=process.env
 if(!id?.startsWith('rzp_test_')||!key)disabled()
 const res=await fetch('https://api.razorpay.com/'+path,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+key).toString('base64'),'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error('Razorpay sandbox request failed')
 return res.json()
}
function createOrder(o){
 if(!Number.isSafeInteger(o.amount)||o.amount<100||o.status!=='Reserved'||o.expires<Date.now())disabled()
 return razorpay('v1/orders',{amount:o.amount,currency:'INR',receipt:o.id})
}
function onboard(account){
 if(!switches.kyc)disabled()
 return razorpay('v2/accounts',{...account,type:'route'})
}
function transfer(paymentId,account,paise){
 if(!switches.payouts||!/^pay_[a-zA-Z0-9]+$/.test(paymentId)||!/^acc_[a-zA-Z0-9]+$/.test(account)||!Number.isSafeInteger(paise)||paise<=0)disabled()
 return razorpay('v1/payments/'+paymentId+'/transfers',{transfers:[{account,amount:paise,currency:'INR'}]})
}
// Only installed Windows printer queues. No subnet probes or customer-supplied target URLs.
function installedIPP(){
 if(!switches.ipp||process.platform!=='win32')disabled()
 const script="Get-Printer | Where-Object { $_.DriverName -match 'IPP' -or $_.PortName -match '^ipps?://' } | Select-Object Name,DriverName,PrinterStatus | ConvertTo-Json -Compress"
 return new Promise((resolve,reject)=>require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:8000},(e,out)=>{
 if(e)return reject(e)
 try{resolve([].concat(JSON.parse(out.trim()||'[]')))}catch(err){reject(err)}
 }))
}
function ticket(g){
 return {'media':'iso_a4_210x297mm','copies':g.copies,'sides':g.duplex?(g.orientation==='Landscape'?'two-sided-short-edge':'two-sided-long-edge'):'one-sided','print-color-mode':g.colour?'color':'monochrome'}
}
module.exports={switches,disabled,installedIPP,ticket,createOrder,verifyCapture,onboard,transfer,signed}
