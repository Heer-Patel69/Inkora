// All monetary values use integer paise. Opening times use India Standard Time.
function valid(condition,message='Invalid settings'){
 if(!condition)throw Object.assign(new Error(message),{status:400})
}
function isOpen(s,time){
 if(!s.hours)return true
 const local=new Date(time+19800000)
 const h=s.hours[local.getUTCDay()],hm=local.toISOString().slice(11,16)
 return !!h&&!h.closed&&hm>=h.from&&hm<h.to
}
function shopOptions(s){
 return {hours:s.hours,tiers:s.tiers||[],fee:s.fee||0,duplex:s.duplex,notice:s.notice||''}
}
function modify(s,path,b){
 if(path==='hours'){
 const clock=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)
 valid(Array.isArray(b.hours)&&b.hours.length===7&&b.hours.every(h=>h&&clock(h.from)&&clock(h.to)&&(h.closed||h.from<h.to)),'Use valid hours, with closing time after opening.')
 s.hours=b.hours.map(({from,to,closed})=>({from,to,closed:!!closed}))
 s.notice=String(b.notice||'').trim().slice(0,150)
 }else if(path==='rates'){
 valid([b.bw,b.color].every(n=>Number.isSafeInteger(n)&&n>0&&n<=100000))
 valid([b.fee,b.bwCost,b.colorCost].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000))
 const tier=t=>t&&[t.bw,t.color].every(n=>Number.isSafeInteger(n)&&n>0&&n<=100000)
 valid(!b.duplex||tier(b.duplex),'Set both double-sided rates.')
 valid(Array.isArray(b.tiers)&&b.tiers.every(t=>tier(t)&&Number.isInteger(t.from)&&t.from>1&&t.from<=1000000)&&new Set(b.tiers.map(t=>t.from)).size===b.tiers.length,'Each volume threshold must be unique and greater than one.')
 s.tiers=b.tiers.map(({from,bw,color})=>({from,bw,color})).sort((a,b)=>b.from-a.from)
 s.duplex=b.duplex?{bw:b.duplex.bw,color:b.duplex.color}:null
 for(const k of ['bw','color','fee','bwCost','colorCost'])s[k]=b[k]
 }else if(path==='coupon'){
 const code=String(b.code||'').trim().toUpperCase()
 valid(/^[A-Z0-9_-]{3,24}$/.test(code),'Use a 3–24 character coupon code.')
 s.coupons??=[]
 valid(!s.coupons.some(c=>c.code===code),'Code already exists.')
 valid(['Percent','Fixed'].includes(b.type)&&b.value>0&&(b.type!=='Percent'||b.value<=100))
 valid([b.value,b.min,b.max,b.limit,b.per].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000))
 valid(!b.expires||Number.isSafeInteger(b.expires)&&b.expires>Date.now(),'Expiry must be in the future.')
 const {type,value,min,max,limit,per,expires}=b
 s.coupons.push({code,type,value,min,max,limit,per,expires,enabled:true})
 }else if(path==='toggleCoupon'){
 const coupon=s.coupons?.find(c=>c.code===b.code)
 valid(coupon,'Unknown coupon.')
 coupon.enabled=!coupon.enabled
 }else return false
 return true
}
function gatewayIllustration(amountPaise){
 valid(Number.isSafeInteger(amountPaise)&&amountPaise>0&&amountPaise<=1e10,'Invalid illustration amount.')
 const fee=Math.round(amountPaise*2/100),gst=Math.round(fee*18/100)
 return {fee,gst,net:amountPaise-fee-gst}
}
function price(s,groups,orders,phone,input,time,options={}){
 const count=groups.reduce((n,g)=>n+g.pages/g.copies,0)
 const tier=s.tiers?.find(t=>t.from<=count)
 for(const g of groups){
 valid(!g.duplex||s.duplex,'Double-sided printing unavailable.')
 const r=g.duplex?s.duplex:tier||s
 g.amount=(g.pages-g.colour)*r.bw+g.colour*r.color
 g.cost=(g.pages-g.colour)*(s.bwCost||0)+g.colour*(s.colorCost||0)
 }
 const printSubtotal=groups.reduce((n,g)=>n+g.amount,0),merchandiseSubtotal=Number(options?.merchandiseSubtotalPaise||0),fee=s.fee||0
 const subtotal=printSubtotal+merchandiseSubtotal
 const coupon=String(input||'').trim().toUpperCase()
 let discount=0
 if(coupon){
 const c=s.coupons?.find(c=>c.code===coupon&&c.enabled)
 valid(c&&(!c.expires||c.expires>time),'Coupon is invalid or expired.')
 valid(c.min<=printSubtotal,'Order below coupon minimum.')
 const used=orders.filter(o=>o.shop===s.id&&o.coupon===coupon&&!['Refunded','Released'].includes(o.status)&&(o.status!=='Reserved'||o.expires>time))
 valid((!c.limit||used.length<c.limit)&&(!c.per||used.filter(o=>o.phone===phone).length<c.per),'Coupon usage limit reached.')
 discount=Math.min(printSubtotal,c.max||printSubtotal,c.type==='Percent'?Math.round(printSubtotal*c.value/100):c.value)
 }
 const amount=subtotal+fee-discount
 valid(amount>=1&&Number.isSafeInteger(amount),'Discount must leave a positive payable amount.')
 const merchantFeeBps=0,merchantFeePaise=0,merchantPayablePaise=amount
 return {subtotal,...(merchandiseSubtotal>0?{printSubtotal,merchandiseSubtotal}:{}),fee,coupon,discount,amount,...(options?.includeMerchantFee?{merchantFeeBps,merchantFeePaise,merchantPayablePaise,feePolicyVersion:'A1',merchantFeePendingApproval:false}:{})}
}
module.exports={isOpen,shopOptions,modify,price,gatewayIllustration}

