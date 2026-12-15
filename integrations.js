// Kept separate from demo credentials and the simulated job scheduler.
const crypto=require('node:crypto')
const envMode=()=>String(process.env.INKORA_ENV||process.env.NODE_ENV||'development').toLowerCase()
const switches=Object.freeze({razorpay:false,kyc:false,payouts:false,whatsapp:false,ipp:false,autoPrint:false})
const disabled=(msg='Disabled in the local preview')=>{throw Object.assign(Error(msg),{status:403,code:'INTEGRATION_DISABLED'})}
function signed(bytes,signature,secret){
 if(!secret||!signature||!/^[a-f0-9]{64}$/i.test(signature))return false
 return crypto.timingSafeEqual(crypto.createHmac('sha256',secret).update(bytes).digest(),Buffer.from(signature,'hex'))
}
function verifyCapture(raw,signature,secret,order){
 if(!signed(raw,signature,secret))return false
 const e=JSON.parse(raw),p=e.payload?.payment?.entity
 return e.event==='payment.captured'&&p?.status==='captured'&&p.currency==='INR'&&p.amount===order.amount&&!!order.providerId&&p.order_id===order.providerId&&!!p.id
}
function checkRazorpayCredentials(){
 const {RAZORPAY_KEY_ID:id,RAZORPAY_KEY_SECRET:key}=process.env
 if(!id||!key)disabled('Razorpay API credentials missing.')
 if(envMode()==='production'){
  if(!id.startsWith('rzp_live_'))disabled('Production mode requires live Razorpay key.')
 }else{
  if(!id.startsWith('rzp_test_'))disabled('Non-production mode requires rzp_test_ key.')
 }
 return {id,key}
}
async function razorpay(path,payload,{method='POST',headers:extraHeaders={}}={}){
 if(!switches.razorpay)disabled()
 const {id,key}=checkRazorpayCredentials()
 const reqOpts={method,headers:{Authorization:'Basic '+Buffer.from(id+':'+key).toString('base64'),'Content-Type':'application/json',...extraHeaders},signal:AbortSignal.timeout(10000)}
 if(method!=='GET'&&payload!==undefined)reqOpts.body=JSON.stringify(payload)
 const res=await fetch('https://api.razorpay.com/'+path,reqOpts)
 if(!res.ok)throw Object.assign(Error('Razorpay API request failed'),{status:res.status===400||res.status===422?422:502})
 return res.json()
}
function createOrder(o){
 if(!Number.isSafeInteger(o.amount)||o.amount<100||o.status!=='Reserved'||o.expires<Date.now())disabled('Order ineligible for online payment.')
 return razorpay('v1/orders',{amount:o.amount,currency:'INR',receipt:o.id})
}
function fetchOrder(providerOrderId){
 if(!/^order_[a-zA-Z0-9]+$/.test(String(providerOrderId||'')))disabled('Invalid Razorpay order ID.')
 return razorpay('v1/orders/'+providerOrderId,undefined,{method:'GET'})
}
function fetchPayment(providerPaymentId){
 if(!/^pay_[a-zA-Z0-9]+$/.test(String(providerPaymentId||'')))disabled('Invalid Razorpay payment ID.')
 return razorpay('v1/payments/'+providerPaymentId,undefined,{method:'GET'})
}
function createSubscription(payload){
 if(!switches.razorpay)disabled()
 return razorpay('v1/subscriptions',payload)
}
function fetchSubscription(subId){
 if(!switches.razorpay||!/^sub_[a-zA-Z0-9]+$/.test(String(subId||'')))disabled()
 return razorpay('v1/subscriptions/'+subId,undefined,{method:'GET'})
}
function createRefund(paymentId,amountPaise,idempotencyKey){
 if(!switches.razorpay||!/^pay_[a-zA-Z0-9]+$/.test(String(paymentId||''))||!Number.isSafeInteger(amountPaise)||amountPaise<100)disabled('Refund provider unavailable.')
 const headers=idempotencyKey?{'X-Razorpay-Idempotency':String(idempotencyKey)}:{}
 return razorpay('v1/payments/'+paymentId+'/refund',{amount:amountPaise},{headers})
}
function onboard(account){
 if(!switches.kyc)disabled()
 return razorpay('v2/accounts',{...account,type:'route'})
}
function fetchLinkedAccount(accountId){
 if(!switches.kyc||!/^acc_[a-zA-Z0-9]+$/.test(String(accountId||'')))disabled()
 return razorpay('v2/accounts/'+accountId,undefined,{method:'GET'})
}
function transfer(paymentId,account,paise){
 if(!switches.payouts||!/^pay_[a-zA-Z0-9]+$/.test(paymentId)||!/^acc_[a-zA-Z0-9]+$/.test(account)||!Number.isSafeInteger(paise)||paise<=0)disabled()
 return razorpay('v1/payments/'+paymentId+'/transfers',{transfers:[{account,amount:paise,currency:'INR'}]})
}
async function createRazorpayXPayout(payload,idempotencyKey){
 if(!switches.payouts)disabled('RazorpayX payouts disabled.')
 const {id,key}=checkRazorpayCredentials()
 const headers={Authorization:'Basic '+Buffer.from(id+':'+key).toString('base64'),'Content-Type':'application/json'}
 if(idempotencyKey)headers['X-Payout-Idempotency']=String(idempotencyKey)
 const res=await fetch('https://api.razorpay.com/v1/payouts',{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Object.assign(Error('RazorpayX payout request failed'),{status:res.status===400||res.status===422?422:502})
 return res.json()
}
function reconcileDailyLedger(db){
 const capturedPayments=db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s, COUNT(*) AS c FROM payment_attempts WHERE status='Captured'").get()
 const refunds=db.prepare('SELECT COALESCE(SUM(amount_paise),0) AS s, COUNT(*) AS c FROM order_refunds').get()
 const ledgerCredits=db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s FROM ledger_entries WHERE direction='credit'").get()
 const ledgerDebits=db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS s FROM ledger_entries WHERE direction='debit'").get()
 return {
  capturedCount:capturedPayments.c,
  capturedPaise:capturedPayments.s,
  refundCount:refunds.c,
  refundPaise:refunds.s,
  ledgerCreditPaise:ledgerCredits.s,
  ledgerDebitPaise:ledgerDebits.s,
  netLedgerPaise:ledgerCredits.s-ledgerDebits.s,
  reconciledAt:new Date().toISOString()
 }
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
module.exports={switches,disabled,installedIPP,ticket,createOrder,fetchOrder,fetchPayment,createSubscription,fetchSubscription,createRefund,verifyCapture,onboard,fetchLinkedAccount,transfer,createRazorpayXPayout,reconcileDailyLedger,signed,envMode}
