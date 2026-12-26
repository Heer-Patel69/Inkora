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
const publishedCatalog={version,plans,trialDays:30,integrationsAvailable:{whatsapp:false,billing:false},printCommissionBps:0}
const rates=(p,k)=>p.prices.find(x=>x.cycle===k)?.amountPaise
const catalog={pass:rates(plans.find(p=>p.id==='daypass'),'day_pass'),extraPrinter:14900,extraAgent:9900,
 plans:plans.filter(p=>monthly[p.id]).map(p=>({name:p.id==='key'?'Key':p.name.en,agents:p.entitlements.maxAgents||null,printers:p.entitlements.maxPrinters||null,Monthly:rates(p,'monthly'),Yearly:rates(p,'yearly')}))}
const snapshot=plans.filter(p=>monthly[p.id]).map(({id,prices,entitlements:e})=>({id,monthly:prices.find(x=>x.cycle==='monthly').amountPaise,yearly:prices.find(x=>x.cycle==='yearly').amountPaise,lifetime:prices.find(x=>x.cycle==='lifetime').amountPaise,orders:e.waMonthlyQuota,pcs:e.maxAgents||null,printers:e.maxPrinters||null,staff:e.maxEmployees||null,products:e.productCapacity,features:e.features}))
module.exports={catalog,publishedCatalog,snapshot}
