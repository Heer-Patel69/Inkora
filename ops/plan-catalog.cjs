// Immutable hosted revision. The legacy seed and historical subscriber snapshots stay intact.
const {INITIAL_PLANS}=require('../migrations')
const version='A1'
const monthly={cyan:[9900,0],magenta:[39900,100],yellow:[99900,750],key:[159900,1400]}
const plans=structuredClone(INITIAL_PLANS)
for(const p of plans){
 const e=p.entitlements
 e.productCapacity=5
 if(!monthly[p.id])continue
 const [amount,orders]=monthly[p.id]
 p.prices.find(x=>x.cycle==='monthly').amountPaise=amount
 e.waMonthlyQuota=orders
 e.waUnit='authorized_order'
 if(!orders)continue
 if(!e.features.includes('whatsapp_ordering'))e.features.push('whatsapp_ordering')
 p.badge=orders.toLocaleString('en-IN')+' WhatsApp orders · planned'
 p.description={en:{magenta:'Growing counters with automatic printing',yellow:'Multi-counter printing and sales reporting',key:'High-volume printing and priority support'}[p.id]}
 p.highlights={en:[...p.highlights.en.filter(s=>!/WhatsApp|msgs|messages/i.test(s)),p.badge+' per month']}
 p.excluded={en:p.excluded.en.filter(s=>!/WhatsApp|msgs|messages/i.test(s))}
}
const publishedCatalog={version,plans,commissionRule:{rewards:{
    cyan: { monthlyPaise: 5000, yearlyPaise: 50000 },
    magenta: { monthlyPaise: 20000, yearlyPaise: 200000 },
    yellow: { monthlyPaise: 40000, yearlyPaise: 400000 },
    key: { monthlyPaise: 90000, yearlyPaise: 900000 }
  },tier1Pct:10,tier2Pct:15,pctBaseApproved:false},trialDays:30,integrationsAvailable:{whatsapp:false,billing:false},printCommissionBps:0}
const rates=(p,k)=>p.prices.find(x=>x.cycle===k)?.amountPaise
const catalog={pass:rates(plans.find(p=>p.id==='daypass'),'day_pass'),extraPrinter:14900,extraAgent:9900,
 plans:plans.filter(p=>monthly[p.id]).map(p=>({name:p.id==='key'?'Key':p.name.en,agents:p.entitlements.maxAgents||null,printers:p.entitlements.maxPrinters||null,Monthly:rates(p,'monthly'),Yearly:rates(p,'yearly')}))}
const snapshot=plans.filter(p=>monthly[p.id]).map(({id,prices,entitlements:e})=>({id,monthly:prices.find(x=>x.cycle==='monthly').amountPaise,yearly:prices.find(x=>x.cycle==='yearly').amountPaise,lifetime:prices.find(x=>x.cycle==='lifetime').amountPaise,orders:e.waMonthlyQuota,pcs:e.maxAgents||null,printers:e.maxPrinters||null,staff:e.maxEmployees||null,products:e.productCapacity,features:e.features}))

function applyOffers(base,revision){
 if(!revision?.version||revision.tiers?.length!==4)throw Error('No published catalog')
 const {catalog,publishedCatalog:pub}=structuredClone(base)
 pub.version=revision.version
 pub.trialDays=revision.trialDays??pub.trialDays
 pub.trialTier='key'
 const visible=revision.tiers.filter(t=>t.visible!==false)
 if(!visible.some(t=>t.id==='key'))throw Error('Missing trial offer')
 catalog.pass=revision.pass
 pub.plans.find(p=>p.id==='daypass').prices.find(x=>x.cycle==='day_pass').amountPaise=revision.pass
 const recurring=visible.map(t=>{
  const p=pub.plans.find(x=>x.id===t.id),e=p.entitlements
  for(const price of p.prices)if(['monthly','yearly','lifetime'].includes(price.cycle))price.amountPaise=t[price.cycle]
  for(const [key,field] of Object.entries({Agents:'pcs',Printers:'printers',Employees:'staff'})){
   e['max'+key]=t[field];e['unlimited'+key]=t[field]===null
  }
  e.features=t.features;e.waMonthlyQuota=t.orders;e.productCapacity=t.products
  if(t.name)p.name={en:t.name}
  if(t.description)p.description={en:t.description}
  p.highlights.en=t.features.filter(f=>!f.startsWith('whatsapp_')).map(f=>f.replaceAll('_',' '))
  p.excluded.en=[]
  p.badge=t.orders?t.orders.toLocaleString('en-IN')+' WhatsApp orders · planned':'QR and web orders'
  if(t.orders)p.highlights.en.push(p.badge+' per month')
  pub.commissionRule.rewards[t.id]={monthlyPaise:t.rewardMonthly,yearlyPaise:t.rewardYearly}
  return p
 })
 catalog.plans=visible.map((t,i)=>({name:recurring[i].name.en,agents:t.pcs,printers:t.printers,Monthly:t.monthly,Yearly:t.yearly}))
 pub.plans=[...recurring,pub.plans.find(p=>p.id==='daypass')]
 return {catalog,publishedCatalog:pub}
}
module.exports={catalog,publishedCatalog,snapshot,applyOffers}
