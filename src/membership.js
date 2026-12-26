const memberCap=(p,k)=>p.entitlements['unlimited'+k]?'Unlimited':p.entitlements['max'+k]??'Pending'
const currentMember=()=>data.membership?.state==='trialing'?planList().find(p=>p.id===data.membership.tier):planList().find(p=>p.id===String(data.shop?.plan||'').toLowerCase()||p.name.en===data.shop?.plan)
const benefitIcon=v=>typeof v!=='boolean'?esc(String(v)):`<i class="${v?'memberYes':'memberNo'}" role="img" aria-label="${v?'Included':'Excluded'}">${v?'✓':'✕'}</i>`
function benefitGroups(life){
 const has=k=>p=>p.entitlements.features.includes(k)
 const cap=k=>p=>memberCap(p,k)
 const wa=p=>!life&&has('whatsapp_ordering')(p)
 return [
 ['Printing and automation',[
 ['Unlimited pages',p=>p.entitlements.unlimitedPages,'Printing volume per shop',1],
 ['Automatic printing',has('automation'),'Requires an approved printer and a paired Windows PC',1],
 ['Printer routing',has('smart_multi_printer'),'Route orders to compatible printers',1],
 ['Printers',cap('Printers'),'Included printer allowance'],['Windows PCs',cap('Agents'),'Agent installations per shop']]],
 ['QR and website orders',[['QR and web queue',has('online_queue'),'Customers use your QR or shop link',1],['Unlimited orders',p=>p.entitlements.unlimitedOrders,'No plan quota on QR and website orders'],['Order tracking',has('online_queue'),'Customers can check order status']]],
 ['WhatsApp · Planned',[['WhatsApp ordering (planned)',wa,'Coming soon. One authorized order counts once, regardless of files or messages'],['Orders per month',p=>wa(p)?p.entitlements.waMonthlyQuota:0,'QR and web orders stay separate. No automatic overage charges.'],['WhatsApp analytics',p=>wa(p)&&has('whatsapp_analytics')(p),'Usage reports once available']]],
 ['Payments and payouts',[['Pay at Shop',has('online_queue'),'Eligible shops can take cash at the counter'],['Online settlements',()=> 'Planned','Separate verification and fees may apply']]],
 ['Business management',[['Walk-in tracking',has('walkin_tracking'),'Manual counter sales'],['Remote management',has('remote_management'),'Manage your shop from another device',1]]],
 ['Inventory',[['Stock register',()=> 'Live','Manual shop stock entries'],['Product capacity',p=>p.entitlements.productCapacity??5,'Listings subject to storefront availability'],['Business hours and QR',()=> 'Live','Publish your hours, pricing and QR code'],['Coupons',()=> 'Planned','Redemption unavailable during pilot'],['Account security and support',()=> 'Live','Sign-in and support requests']]],
 ['Reports',[['Sales reports',has('analytics_reports'),'Business analytics and sales reporting',1]]],
 ['Staff and permissions',[['Staff accounts',cap('Employees'),'Included accounts. Invitations are paused'],['Team roles (planned)',has('team_staff'),'Role controls depend on rollout',1]]],
 ['Wholesale supplies',[['Supplier catalogue',()=> 'Planned','No live wholesale purchasing yet']]],
 ['Discounts',[['Shop coupons',has('coupons_tiers'),'Customer discounts subject to availability'],['Member rates',()=> 'Pending','Eligibility and quantity limits depend on supplier agreements']]],
 ['Security and support',[['Private documents',()=>true,'Protected access and automatic file cleanup after confirmation or expiry'],['Priority support',has('priority_support'),'Priority handling when available',1]]]]
}
function compareBenefits(list,groups){
 return `<section class="ownerSection memberCompare"><div class="compareTop"><h2>Full ${list.length}-Plan Comparison</h2><label><input type="checkbox" role="switch" data-differences><span>Show only differences</span></label></div>
 <div class="compareScroll" tabindex="0" role="region" aria-label="Plan features"><table><thead><tr><th>Per shop</th>${list.map(p=>'<th>'+esc(planName(p))+(currentMember()?.id===p.id?' · Current':'')+'</th>').join('')}</tr></thead>
 ${groups.map(([name,rows])=>`<tbody><tr><th colspan="${list.length+1}"><button type="button" data-benefits aria-expanded="true">${name}</button></th></tr>${rows.map(([label,get,hint])=>{
 const values=list.map(get)
 return `<tr class="${new Set(values).size===1?'commonFeature':'differentFeature'}"><th scope="row"><details><summary title="${esc(tr(hint))}">${label}</summary><small>${hint}</small></details></th>${values.map(v=>'<td>'+benefitIcon(v)+'</td>').join('')}</tr>`
 }).join('')}</tbody>`).join('')}</table></div></section>`
}
const memberInput=(txt,key,v)=>`<label>${txt}<input name="${key}" type="number" required min="0" max="1000000" step="${key==='units'||key==='orders'||key==='perOrder'?1:0.01}" value="${v}"></label>`
function savingsTool(){
 const list=planList().filter(p=>planPrice(p,'monthly'))
 if(!list.length)return ''
 return `<section class="ownerSection benefitCalc" data-benefit-tool="paper"><div><span class="labelInk">Illustration · Wholesale coming soon</span><h2>Your membership can help reduce your monthly supply costs.</h2>
 <p>Compare plans using your own estimate. Supplier rates, minimum orders, GST, delivery and discount limits are pending.</p>
 <div class="benefitInputs"><label>Plan<select name="tier">${list.map(p=>`<option value="${esc(p.id)}">${esc(planName(p))}</option>`).join('')}</select></label>
 ${memberInput('Reams per month','units',40)}${memberInput('Current ₹ / ream','before',160)}${memberInput('Member ₹ / ream','after',160)}
 ${memberInput('Delivery ₹ / month','delivery',0)}${memberInput('Other eligible spend ₹','other',0)}${memberInput('Expected discount %','percent',0).replace('max="1000000"','max="100"')}</div></div>
 <output aria-live="polite">${savingsResult({tier:list[0].id,units:40,before:160,after:160,delivery:0,other:0,percent:0})}</output></section>`
}
function savingsResult({tier,units,before,after,delivery,other,percent}){
 const extra=Math.round(other*percent),list=planList().filter(p=>planPrice(p,'monthly'))
 const estimates=list.map(p=>{
  const delta=Math.round(before*100)-Math.round(100*after)
  const gross=delta*units+extra,fee=planPrice(p,'monthly'),cost=fee+Math.round(delivery*100)
  return {p,fee,gross,net:gross-cost,min:extra>=cost?0:delta>0?Math.ceil((cost-extra)/delta):'Not reached'}
 })
 const a=estimates.find(x=>x.p.id===tier)
 if(!a)return 'Plan unavailable'
 const cash=n=>(n<0?'−':'')+money(Math.abs(n))
 const peak=Math.max(1,...estimates.map(x=>Math.abs(x.net)))
 return `<h3>Estimated net per month</h3><strong>${cash(a.net)}</strong>${row('Product savings',cash(a.gross))+row('Monthly membership',cash(a.fee))+row('12 months at this rate',cash(a.net*12))+row('Break-even reams',a.min)}
 ${estimates.map(({p,net},i)=>`<div class="savingBar ink${i}">${esc(planName(p))}<i style="width:${Math.abs(net)*100/peak}%"></i><b>${cash(net)}</b></div>`).join('')}
 <small>Monthly plan, before taxes. Negative amounts mean added cost. All plans use the same estimated ream price. No guaranteed savings.</small>`
}
function messageTool(){
 return `<section class="ownerSection benefitCalc" data-benefit-tool="messages"><div><span class="labelInk">WhatsApp · Coming soon</span><h2>One order can use several messages.</h2><p>Document → settings → price → payment choice → confirmation → pickup alert</p>
 <div class="benefitInputs">${memberInput('Orders / month','orders',100)}${memberInput('Outgoing messages / order','perOrder',5)}</div></div><output aria-live="polite">${messageResult(100,5)}</output></section>`
}
function messageResult(orders,messages){
 const count=orders*messages
 return `<h3>${count.toLocaleString('en-IN')} ${tr('outgoing messages')}</h3>${planList().map(p=>{
 const quota=cycle==='Lifetime'?0:p.entitlements.waMonthlyQuota
 return row(esc(planName(p)),quota?Math.abs(quota-orders)+' orders '+tr(orders>quota?'over':'left'):'Excluded')
 }).join('')}<small>Estimated message volume only. The allowance counts authorized orders. Web and QR orders stay separate.</small>`
}
document.addEventListener?.('input',({target:t})=>{
 const el=t.closest?.('[data-benefit-tool]')
 if(!el)return
 const out=el.querySelector('output'),fields=[...el.querySelectorAll('input,select')]
 if(fields.some(f=>!f.validity.valid)){out.textContent='Enter valid amounts and quantities.';return}
 const values=Object.fromEntries(fields.map(f=>[f.name,f.name==='tier'?f.value:Number(f.value)]))
 out.innerHTML=el.dataset.benefitTool==='paper'?savingsResult(values):messageResult(values.orders,values.perOrder)
})
document.addEventListener?.('click',({target})=>{
 const toggle=target.closest?.('[data-benefits]')
 if(toggle)toggle.setAttribute('aria-expanded',String(toggle.closest('tbody').classList.toggle('folded')===false))
})

const supplyTypes=[
 ['Paper','Files','A4 copier paper','75 GSM · 500 sheets per ream','A3 printing paper','For posters and drawings'],
 ['Ink & toner','Droplet','CMYK ink set','Check your printer model','Black toner','Match the cartridge number'],
 ['Binding','BookOpen','Spiral coils','Choose the spine size','Report covers','A4 · Clear or opaque'],
 ['Lamination','Layers','Lamination pouches','A4 · 125 micron','ID pouches','For cards and badges'],
 ['Stationery','Pencil','Writing supplies','Pens and pencils','Desk supplies','Clips, staples and folders'],
 ['Bags','ShoppingBag','Cloth bags','Reusable carry bags','Paper bags','Document packaging'],
 ['Accessories','Printer','Printer accessories','Feed rollers and cables','Other supplies','Counter essentials']]
function supplyGallery(i){
 const [category,symbol,...items]=supplyTypes[i]
 return [0,2].map(k=>`<article><div>${icon(symbol,34)}</div><small>${category}</small><h3>${items[k]}</h3><p>${items[k+1]}</p><footer><b>Price pending</b>${link('/contact','Enquire','dark')}</footer></article>`).join('')+
 `<article><div>${icon('BadgePercent',34)}</div><small>Membership</small><h3>Member discounts</h3><p>Eligible items and limits pending</p><footer><b>Coming soon</b>${link('/plans','Compare plans','dark')}</footer></article>`
}
function supplyDesk(s){
 return `<section class="deskBanner"><div><small>Wholesale preview · PIN ${esc(s.pin||'unavailable')}</small><h2>Wholesale Printing &amp; Stationery Supplies</h2><p>Explore sample categories. Supplier rates, GST, delivery and checkout are pending.</p></div>${link('/merchant/inventory','Check stock','dark')}</section>
 <div class="supplyFilters">${supplyTypes.map(([name],i)=>btn('member:supply:'+i,name,'outline','aria-pressed="'+(i===0)+'"')).join('')}</div>
 <div id="supplyGallery" aria-live="polite">${supplyGallery(0)}</div>
 <section class="panel"><h3>Membership savings</h3><p>Purchase totals, fees, discounts and monthly savings will appear after verified purchases. No live offers yet.</p></section>${savingsTool()}`
}
function trialLimit(key,plan){
 const m=data.membership,k={Agents:'pcs',Printers:'printers',Employees:'staff'}[key]
 if(m?.state==='trialing'&&m.limits&&k in m.limits)return m.limits[k]??'Unlimited'
 return plan?memberCap(plan,key):null
}
function showDeviceLimits(devices,printers){
 const plan=currentMember()
 $('#deviceLimits').innerHTML=[['Connected PCs',devices.filter(x=>x.online).length,'Agents'],['Enabled printers',Array.isArray(printers)?printers.filter(p=>p.enabled).length:null,'Printers']].map(([label,used,key])=>{
 const limit=trialLimit(key,plan)
 const known=Number.isFinite(limit)&&limit>0&&used!=null
 return `<div data-used="${used??''}" data-limit="${key}"><b>${label}</b><strong>${used??'Unknown'}${limit!=null?' / '+limit:''}</strong>${known?`<progress value="${used}" max="${limit}"></progress><small>${used>=limit?'Allowance reached':(limit-used)+' remaining'}</small>`:''}</div>`
 }).join('')
}
function trialPanel(){
 const m=data.membership
 if(!m)return '<p role="status">Membership status unavailable. Refresh to check before activating.</p>'
 const ist=d=>new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
 if(m.state==='pilot')return box('Pilot access','No trial active. '+link('/contact','Ask about eligibility','outline'))
 if(m.state==='eligible')return box('Start '+(m.trialDays??30)+' days free','<p>One trial per verified shop. Key access for this location. No payment method, mandate or auto-renewal.</p>'+
  (m.version===data.publishedCatalog?.version?'<div class="actions">'+planList().filter(p=>p.id==='key').map(p=>btn('member:activate:'+p.id,esc(planName(p))+' · '+money(planPrice(p,'monthly'))+'/mo list price','outline')).join('')+'</div>':'Refresh to load the approved price version.'))
 if(m.state!=='trialing')return box('Trial '+esc(m.state),'<p>Ended '+ist(m.revoked||m.ends)+'. No debit. Records and accepted jobs are preserved. Paid renewal is unavailable.</p>'+link('/contact','Contact support','outline'))
 return box(esc(m.tier)+' · '+m.remaining+' days left',row('Trial ends',ist(m.ends))+row('Automatic debit','Off')+
  (Date.parse(m.overrideUntil)>Date.now()?row('Custom limit until',ist(m.overrideUntil)):'')+'<progress class="orderUsage" aria-label="WhatsApp orders used" max="'+(m.limits?.orders||1)+'" value="'+m.used+'"></progress>'+
  row('WhatsApp orders · planned',m.used+' of '+(m.limits?.orders??'—')+' used · '+m.reserved+' held · '+m.available+' left')+
  row('Period ends',ist(m.reset))+row('Message budget',m.budgetPaise==null?'Not set':money(m.budgetPaise))+row('Verified Meta costs',m.chargesPaise==null?'Awaiting a verified bill':money(m.chargesPaise))+(m.threshold?'<strong role="status">'+m.threshold+'% used. QR and web remain available.</strong>':'')+
  (m.remaining<=7?'<p role="status">Your trial ends soon. No automatic charge. Contact support for renewal options.</p>':''))
}
function membershipDesk(s,pc){
 const plan=currentMember(),snapshot=data.membership?.state==='trialing'?data.membership.limits:null
 return trialPanel()+`<section class="deskBanner ink${planInk(plan)}"><div><small>${tr('My subscription')} · ${esc(s.name)}</small><h2>${esc(snapshot?.name||(plan?planName(plan):s.plan||'Pilot access'))}</h2><p>${snapshot?.monthly?'Trial list price '+money(snapshot.monthly)+' · ':plan&&planPrice(plan,'monthly')?'Monthly list price '+money(planPrice(plan,'monthly'))+' · ':''}Paid billing paused</p></div>${btn('member:choose','Change plan','dark')}</section>
 <section class="panel partnerEntry"><div><h3>Partner code</h3><small>Link the partner who introduced your shop. This is separate from coupons.</small></div><div id="shopReferralBox" aria-live="polite">Checking code…</div></section>
 <div class="memberPanels"><section class="panel"><h3>Billing</h3>${row('Cycle and renewal','Not scheduled')+row('Next payment','None scheduled')+row('Payment method','Not linked')+row('AutoPay','Inactive')}<div class="actions">${btn('member:billing','Manage billing')}${btn('member:coupon','Apply coupon')}</div></section>
 <section class="panel"><h3>Plan benefits</h3>${row('Printing pages',plan?.entitlements.unlimitedPages?'Unlimited':'Pilot limits')+row('QR and web orders',plan?.entitlements.unlimitedOrders?'Unlimited':'Pilot limits')+row('Staff accounts',trialLimit('Employees',plan)??'Invites paused')+row('WhatsApp usage','Coming soon')}<div class="actions">${link('/plans','Compare benefits','outline')}${link('/merchant/wholesale','Member savings','outline')}</div></section></div>
 <section class="panel stack"><h3>Usage and limits</h3><div id="deviceLimits" class="memberPanels"></div><details><summary>Device usage</summary>${pc}</details></section>
 <section class="panel"><h3>Billing history</h3><p>No paid subscription schedule. Invoice downloads, payment retries and refunds are unavailable in the pilot.</p>${btn('member:cancel','Cancel subscription','outline')}</section>`
}
async function membershipAction(type,id){
 if(type==='activate'){
  const m=data.membership,plan=planList().find(p=>p.id===id)
  if(!plan||m?.state!=='eligible'||m.version!==data.publishedCatalog?.version)return
  if(!confirm('Start your one-time '+(data.membership?.trialDays??30)+'-day '+plan.name.en+' trial? No card, payment or automatic debit.'))return
  data.membership=await api('activateTrial',{plan:id,cycle:'monthly',version:m.version,confirm:true})
  return render()
 }
 if(type==='supply'){
  $('#supplyGallery').innerHTML=supplyGallery(+id)
  for(const b of $$('.supplyFilters button'))b.setAttribute('aria-pressed',String(b.dataset.act==='member:supply:'+id))
  return
 }
 if(type==='choose')return modal('Change plan','<div class="stack">'+planList().map(p=>btn('member:plan:'+p.id,esc(planName(p))+' · '+money(planPrice(p,'monthly'))+'/mo')).join('')+'</div>')
 if(type==='coupon')return modal('Apply coupon','<p>No launch or referral offers are active. Coupon verification and discounts will be available with billing.</p><label>Coupon code<input disabled placeholder="No active offers"></label>')
 if(type==='cancel')return modal('Cancel subscription','<p>No paid subscription to cancel. Pilot access, pending orders and shop records stay unchanged. Contact support for account closure or outstanding payments.</p>'+link('/contact','Contact support','dark'))
 if(type==='billing')return modal('Manage billing','<p>No scheduled renewal, payment method or recurring charge. Billing changes and invoice exports are paused.</p>'+link('/subscription-policy','Subscription terms','outline'))
 const p=id==='daypass'?dayOffer():planList().find(x=>x.id===id)
 if(!p)return
 const pass=id==='daypass',period=pass?'Day Pass':location.pathname==='/plans'?cycle:'Monthly',old=currentMember()
 const selected=pass?'day_pass':period.toLowerCase()
 const rate=planPrice(p,selected)
 const changes=benefitGroups(period==='Lifetime').flatMap(x=>x[1]).filter(([,get])=>!old||get(old)!==get(p))
 const exceeds=[...document.querySelectorAll('#deviceLimits [data-limit]')].some(el=>Number(el.dataset.used)>memberCap(p,el.dataset.limit))
 modal(tr('Review')+' '+esc(planName(p)),`<div class="quoteReview ink${planList().findIndex(item=>item.id===p.id)}"><div class="reviewPrice"><div><small>${tr(period)} · ${tr('List price')}</small><strong>${rate?money(rate):tr('Pending')}</strong></div><b>Billing paused</b></div><div class="reviewBody"><div id="planCheck" role="status">Checking the published price…</div>${row('Current access',esc(old?planName(old):data.shop?.plan||'No active membership'))+row('Taxes and gateway fees','Pending')+row('Discount','None')+row('Due today','₹0 · Preview only')}
 ${!pass&&exceeds?'<b>Your device usage exceeds this allowance. No devices will be removed.</b>':''}
 ${pass?'<p>24 hours of queue and printing access. Device limits pending. No recurring WhatsApp allowance or trial.</p>':`<details><summary>${old?'Changes from '+esc(planName(old)):'Included benefits and limits'}</summary>${changes.map(([label,get])=>row(label,(old?benefitIcon(get(old))+' → ':'')+benefitIcon(get(p)))).join('')||'No change'}</details>
 <details><summary>Billing and verification</summary><p>${period==='Lifetime'?'No recurring allowance or trial.':'Eligible shops can explicitly start '+(data.publishedCatalog?.trialDays??30)+' days of Key free. No card, UPI mandate or automatic debit. Renewal is manual.'} Proration, verification charges and taxes are pending. No change takes effect here.</p>`}
 <small>KYC is separate from membership and eligible Pay at Shop orders. Online settlements may require verification.</small>${pass?'':'</details>'}</div>
 <div class="actions">${btn('member:coupon','Coupon')}${link('/subscription-policy','Terms','outline')}${data.shop?link('/contact','Ask about this plan','dark'):link('/register','Register shop','dark')}</div></div>`)
 const check=$('#planCheck')
 if(!check)return
 const count=name=>pass?1:Number(document.querySelector('.quoteTool [name="'+name+'"]')?.value??1)
 const printers=count('shopPrinters'),computers=count('shopPCs')
 try{
  const quote=await api('planQuote',{plan:id,cycle:selected,printers,computers})
  if(quote.plan!==id||quote.cycle!==selected||quote.base!==rate||quote.checkoutEnabled!==false)throw Error()
  check.textContent=pass?tr('Confirmed for 24 hours')+' · '+money(quote.total):printers+' '+tr(printers===1?'printer':'printers')+' · '+computers+' PC'+(computers===1?'':'s')+' · '+money(quote.total)+(quote.extraMonthly?' · '+money(quote.extraMonthly)+'/mo for extra devices '+(selected==='lifetime'?'billed separately':'included in total'):'')+' · '+(quote.limits.waOrders?quote.limits.waOrders.toLocaleString('en-IN')+' '+tr('planned WhatsApp orders/month'):tr('No WhatsApp allowance'))
 }catch{check.textContent='Could not confirm this estimate. Check device counts and reopen the plan.'}
}
