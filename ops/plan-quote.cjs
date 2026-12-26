// Read-only hosted quote. No prices, feature flags or grants come from the browser.
module.exports=function planQuote(published,rates,request){
 const plan=published.plans.find(p=>p.id===request?.plan)
 const cycle=request?.cycle
 const price=plan?.prices.find(p=>p.cycle===cycle&&p.visible!==false)
 if(!price||!['monthly','yearly','lifetime','day_pass'].includes(cycle))return null
 const {printers=1,computers=1}=request
 if(![printers,computers].every(n=>Number.isInteger(n)&&n>0&&n<=500))return null
 const e=plan.entitlements,pass=cycle==='day_pass',recurring=cycle==='monthly'||cycle==='yearly'
 if(pass&&(printers>1||computers>1))return null
 const extraPrinters=e.unlimitedPrinters?0:Math.max(0,printers-e.maxPrinters)
 const extraComputers=e.unlimitedAgents?0:Math.max(0,computers-e.maxAgents)
 const extraMonthly=extraPrinters*rates.extraPrinter+extraComputers*rates.extraAgent
 const waOrders=recurring&&e.features.includes('whatsapp_ordering')?e.waMonthlyQuota:0
 const features=e.features.filter(f=>!f.startsWith('whatsapp_')||waOrders>0)
 return {version:published.version,printCommissionBps:0,autoDebit:false,plan:plan.id,cycle,base:price.amountPaise,extraMonthly,
  total:price.amountPaise+(recurring?extraMonthly*(cycle==='yearly'?12:1):0),
  durationHours:pass?24:null,trialDays:recurring?published.trialDays:0,trialTier:recurring?published.trialTier||plan.id:null,
  limits:{printers:e.deviceCapPending?'pending':e.unlimitedPrinters?null:e.maxPrinters,computers:e.deviceCapPending?'pending':e.unlimitedAgents?null:e.maxAgents,staff:e.deviceCapPending?'pending':e.unlimitedEmployees?null:e.maxEmployees,
   unlimitedOrders:e.unlimitedOrders,unlimitedPages:e.unlimitedPages,products:e.productCapacity,waOrders},
  features,whatsappAvailable:waOrders>0&&published.integrationsAvailable?.whatsapp===true,
  checkoutEnabled:false,dueToday:0}
}
