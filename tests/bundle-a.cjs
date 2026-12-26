const assert=require('node:assert/strict')
const fs=require('node:fs')
const {snapshot,publishedCatalog,catalog}=require('../ops/plan-catalog.cjs')
const quote=require('../ops/plan-quote.cjs')
const commerce=require('../commerce')
const {INITIAL_PLANS}=require('../migrations')
const seed=fs.readFileSync(require.resolve('../supabase/migrations/202612260002_bundle_a.sql'),'utf8').split('$tiers$')[1]
assert.deepEqual(JSON.parse(seed),snapshot)
const expected={cyan:[9900,0],magenta:[39900,100],yellow:[99900,750],key:[159900,1400]}
assert.equal(snapshot.length,4)
for(const plan of snapshot){
 const historical=INITIAL_PLANS.find(p=>p.id===plan.id)
 assert.deepEqual([plan.monthly,plan.orders],expected[plan.id])
 for(const cycle of ['monthly','yearly','lifetime']){
  const q=quote(publishedCatalog,catalog,{plan:plan.id,cycle,total:1,checkoutEnabled:true})
  assert.equal(q.total,plan[cycle])
  assert.equal(q.version,'A1')
  assert.equal(q.limits.waOrders,cycle==='lifetime'?0:plan.orders)
  assert.equal(q.trialDays,cycle==='lifetime'?0:30)
  assert.equal(q.autoDebit||q.whatsappAvailable||q.checkoutEnabled,false)
  assert.equal(q.dueToday,0)
  if(cycle!=='monthly')assert.equal(q.total,historical.prices.find(p=>p.cycle===cycle).amountPaise)
 }
}
assert.equal(INITIAL_PLANS.find(p=>p.id==='magenta').prices.find(p=>p.cycle==='monthly').amountPaise,49900)
const q=commerce.price({bw:10000,color:10000},[{pages:1,copies:1,colour:0}],[],'','',Date.now(),{includeMerchantFee:true})
assert.deepEqual([q.amount,q.merchantFeePaise,q.merchantPayablePaise],[10000,0,10000])
assert.deepEqual(commerce.gatewayIllustration(q.amount),{fee:200,gst:36,net:9764})
assert.deepEqual(commerce.gatewayIllustration(125),{fee:3,gst:1,net:121})
assert.throws(()=>commerce.gatewayIllustration(12.5))
console.log('Bundle A catalog, trial quotes and paise arithmetic passed')
