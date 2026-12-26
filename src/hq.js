'use strict'
const main=document.querySelector('main'),session=document.querySelector('#session'),notice=document.querySelector('#notice')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(v/100)
const date=v=>v?new Date(v).toLocaleString('en-IN'):'—'
let user,desk,trade,section='',timeout,flash
function tell(text){
 clearTimeout(flash)
 notice.textContent=text
 flash=setTimeout(()=>notice.textContent='',6000)
}
async function api(op,b={}){
 const res=await fetch('/api/hq',{method:'POST',headers:{'Content-Type':'application/json','X-InkOra':'1'},body:JSON.stringify({op,b})})
 const result=await res.json().catch(()=>null)
 if(res.status===401||res.status===403&&op==='view')login()
 if(!res.ok||!result)throw Error(result?.error||'HQ unavailable. Try again.')
 return result
}
const input=(key,label,value='',attr='')=>`<label>${esc(label)}<input name="${key}" value="${esc(value)}" ${attr}></label>`
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${esc(value)}">`
const check=(key,text,value,on)=>`<label class="check"><input type="checkbox" name="${key}" value="${esc(value)}" ${on?'checked':''}>${esc(text)}</label>`
const select=(key,label,items,v)=>`<label>${label}<select name="${key}">${items.map(item=>{const [id,title]=Array.isArray(item)?item:[item,item];return `<option value="${esc(id)}" ${id===v?'selected':''}>${esc(title)}</option>`}).join('')}</select></label>`
const form=(op,body,label='Save')=>`<form data-op="${op}">${body}<button type="submit">${esc(label)}</button></form>`
const list=(items,render,empty='No records yet.')=>items?.length?items.map(render).join(''):`<article>${esc(empty)}</article>`
const detail=(name,body)=>`<details><summary>${esc(name)}</summary>${body}</details>`
const can=right=>user.founder||user.rights.includes(right)
function login(step='start',info={}){
 clearTimeout(timeout)
 desk=null;trade=null;user=null
 section=''
 session.innerHTML=''
 const qr=info.qr?.startsWith('data:image/svg+xml')?info.qr:'data:image/svg+xml,'+encodeURIComponent(info.qr||'')
 const message=step==='start'?'Use your invited work email.':step==='verify'?'If invited, enter the code from your email.':'Enter the six digits from your authenticator.'
 const setup=info.secret?`<p>Scan in your authenticator app or use this setup key.</p><img alt="Authenticator setup" width="185" src="${esc(qr)}"><code>${esc(info.secret)}</code>`:''
 const fields=step==='start'?input('email','Work email','','type="email" autocomplete="username" required'):hidden('email',info.email)+hidden('factor',info.factor)+setup+input('code','Verification code','','inputmode="numeric" autocomplete="one-time-code" required maxlength="10"')
 main.innerHTML=`<section class="login"><article><h1>Team sign in</h1><p>${message}</p>${form(step,fields,step==='start'?'Send code':'Verify')}${step==='start'?'':'<button data-reset>Start over</button>'}</article></section>`
 main.querySelector('input:not([type=hidden])').focus()
}
function rights(record){
 return ['leads','orders','catalog','finance','support','procurement','delivery','commissions'].map(module=>detail(module.toUpperCase(),'<div class="rules">'+
 'view create edit delete approve reject export assign payments pricing refunds sensitive'.split(' ').map(key=>check('rights',key,module+'.'+key,record.rights?.includes(module+'.'+key))).join('')+'</div>')).join('')
}
function employee(t={}){
 if(t.founder)return '<article>Founder · Full access</article>'
 return form(t.id?'permissions':'invite',hidden('id',t.id)+(t.id?`<p>${esc(t.email)} · Last login ${date(t.last_login)}</p>`:input('name','Full name','','required minlength="2"')+input('email','Work email','','required type="email"')+input('mobile','Mobile','','type="tel"'))+
 '<div class="grid">'+input('designation','Designation',t.designation)+input('department','Department',t.department)+input('area','Service area',t.area)+'</div><b>Roles</b><div class="rules">'+user.templates.map(r=>check('roles',r.label,r.label,t.roles?.includes(r.label))).join('')+
 '</div><button type="button" data-template>Use selected role permissions</button><small>Review the individual permissions below. Unavailable modules remain locked.</small>'+rights(t),t.id?'Save permissions':'Create 7-day invitation')+
 (t.id?'<hr><div class="row">'+[t.state==='disabled'?(t.last_login?'enable':'renew'):'disable',t.last_login?'revoke':'renew'].filter((v,i,a)=>a.indexOf(v)===i).map(op=>form(op,hidden('id',t.id),{enable:'Enable',disable:'Disable',revoke:'Revoke sessions',renew:'Renew invitation'}[op])).join('')+'</div>':'')
}
function lead(l={}){
 if(!can(l.id?'leads.edit':'leads.create'))return '<p>'+[l.person,l.phone,l.city,l.address,l.source,l.interest,l.notes].map(esc).join(' · ')+'</p>'
 return form('lead',hidden('id',l.id)+'<div class="grid">'+input('shop','Shop name',l.shop,'required minlength="2"')+
 ['person','phone','city','address','source','interest','notes'].map(k=>input(k,k[0].toUpperCase()+k.slice(1),l[k])).join('')+input('follow_up','Follow-up',l.follow_up,'type="date"')+
 select('status','Progress',['New','Contacted','Interested','Demo scheduled','Demo completed','Registered','Activated','Converted','Not interested'],l.status)+
 (user.founder?select('assigned','Assigned to',user.team.map(t=>[t.id,t.name]),l.assigned||user.id):'')+'</div>')
}
function controls(scope){
 return form('control',hidden('scope',scope)+select('feature','Setting',scope==='global'?['customer_orders','pay_at_shop','publishing','registration']:['customer_orders','pay_at_shop','fraud_suspended'])+select('enabled','Change to',[['false','Off'],['true','On']]),'Apply setting')
}
function product(i={}){
 return form('product',hidden('id',i.id)+input('title','Product',i.title,'required maxlength="80"')+input('unit','Pack',i.unit,'required maxlength="36"')+input('price','Price in paise',i.price,'type="number" required min="1" max="100000000"')+check('visible','Publish publicly','yes',i.visible))
}
function partner(a){
 const linked=user.operations.shops.filter(s=>a.code&&s.partner===a.code)
 return detail([a.name,a.city,a.status,a.suspended?'Suspended':a.code].filter(Boolean).join(' · '),`<article><p>${esc(a.email)}</p>${Object.entries(a.profile||{}).map(([k,v])=>esc(k)+' · '+esc(v)).join('<br>')}<b>Linked shops · ${linked.length}</b>${linked.map(s=>esc(s.name)).join(', ')}</article>`+
 form('partner',hidden('id',a.id)+select('status','Application',['Pending','Shortlisted','Declined'],a.status)+check('suspended','Suspend access','yes',a.suspended)+
 (a.code?check('enabled','Allow new referrals','yes',a.enabled)+input('expires','Expires at (UTC)',a.expires?new Date(a.expires).toISOString().slice(0,16):'','type="datetime-local"'):''))
 )
}
async function subscriptionReview(){
 const target=main.querySelector('#planRevision')
 if(!target)return
 const shop=main.querySelector('#planShop').value
 target.textContent='Checking the catalog…'
 try{
  const r=await api('membership',{action:'preview',version:'A1',shop})
  if(!target.isConnected||main.querySelector('#planShop').value!==shop)return
  const change=(action,fields,label)=>form('membership',hidden('action',action)+hidden('shop',shop)+hidden('version',r.version)+fields+
   input('reason','Reason','','required minlength="5" maxlength="180"')+input('confirm','Type '+r.version+' to confirm','','required'),label)
  target.innerHTML='<h2>Revision '+esc(r.version)+'</h2><p>Existing trials · '+r.existingTrials+' · Automatic migrations · '+r.migrations+'</p>'+
   r.tiers.map(p=>'<div class="row">'+esc(p.id[0].toUpperCase()+p.id.slice(1))+'<b>'+money(p.monthly)+'/mo · '+p.orders+' WhatsApp orders (planned)</b></div>').join('')+
   '<p>30 days free with explicit activation. No auto-debit. 0% PrintFlix commission on new printing orders after the start date. Payments remain paused.</p>'+
   (!shop?(r.starts?'Effective from '+date(r.starts):change('schedule',input('starts','Future start · IST','','required type="datetime-local"'),'Schedule for eligible shops')):
    !r.trial?(r.invited?'Eligible once this revision starts.':change('invite','','Allow one trial')):
    'Trial · '+esc(r.trial.tier)+' · '+date(r.trial.started)+' – '+date(r.trial.ends)+
    (r.trial.revoked?' · Revoked':Date.parse(r.trial.ends)<=Date.now()?' · Expired':'<p>Monthly message budget · '+(r.trial.budget_paise==null?'Unset':money(r.trial.budget_paise))+' · No automatic spend</p>'+change('budget',input('paise','Budget in paise','','required type="number" min="0" max="2147483647"'),'Save budget')+change('extend',input('days','Extra days','','required type="number" min="1" max="30"'),'Extend')+change('revoke','','End trial')))
 }catch(e){target.textContent=e.message}
}
function show(){
 const op=user.operations,shops=op?.shops||[],apps=user.applications||[]
 const stats=[['Shops',shops.length],['Online printers',shops.reduce((n,s)=>n+s.online,0)],['Referred shops',shops.filter(s=>s.partner).length],['Print orders',shops.reduce((n,s)=>n+s.orders,0)]]
 const tabs={}
 if(user.founder){
  tabs.Subscriptions=()=>'<article><label>Scope<select id="planShop"><option value="">Catalog schedule</option>'+shops.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select></label><div class="flow" id="planRevision"></div></article>'
  tabs.Overview=()=>'<div class="tiles">'+stats.map(([k,v])=>`<article>${k}<b>${v}</b></article>`).join('')+'</div><article><h2>Service controls</h2>'+list(op.flags?.filter(f=>f.scope==='global'),f=>'<div class="row">'+esc(f.feature)+'<b>'+(f.enabled?'On':'Off')+'</b></div>')+detail('Change global settings',controls('global'))+'</article>'
  tabs.Shops=()=>list(shops,s=>detail(s.name+' · '+s.orders+' orders · '+(s.available?'Open':'Paused'),`<article><p>${esc(s.slug)} · ${s.published?'Published':'Draft'} · ${s.listed?'Listed':'QR only'}</p><b>${s.online} online printers · ${s.sides} printed sides · ${s.collected} collected</b><p>Counter ${money(s.cash)} · Walk-ins ${money(s.walkCash)} · ${s.walkPages} sides</p><p>Partner ${esc(s.partner||'—')} · Suspended ${s.suspended?'Yes':'No'}</p>${controls(s.id)}</article>`))
  tabs.Partners=()=>list(apps,partner,'No partner applications yet.')
  tabs.Catalog=()=>detail('Add product',product())+list(op.products,i=>detail(i.title+' · '+money(i.price)+(i.visible?' · Published':' · Hidden'),product(i)))
  tabs['Team & access']=()=>'<p>After creating an invitation, share https://hq.printflix.in/login with the employee. Only the invited email can sign in.</p>'+detail('Invite employee',employee())+detail('Role templates',user.templates.map(r=>detail(r.label,form('template',hidden('label',r.label)+rights(r)))).join(''))+list(user.team,t=>detail(t.name+' · '+t.state,employee(t)))
  tabs.Activity=()=>list(user.activity,a=>`<article class="row"><b>${esc(a.action)}</b><span>${esc(a.name||'System')} · ${date(a.at)}</span><small>${esc(a.subject)}</small></article>`)
 }
 if(can('leads.view'))tabs.Leads=()=>(can('leads.create')?detail('Add lead',lead()):'')+list(user.leads,l=>detail([l.shop,l.status,l.follow_up].filter(Boolean).join(' · '),lead(l)),'No leads assigned yet.')
 if(can('orders.view')||user.founder){
  tabs['Wholesale orders']=()=>trade?wholesale():'<p class="loading">Loading orders…</p>'
  if(user.founder){
   tabs.Distributors=()=>trade?detail('New distributor',vendorForm({}))+list(trade.vendors,v=>detail(v.name,vendorForm(v))):'<p class="loading">Loading distributors…</p>'
   tabs['Pricing & supply']=()=>trade?list(trade.products,v=>detail(v.title+' · '+money(v.price),ruleForm(v)),'Add your first product in Catalog.'):'<p class="loading">Loading prices…</p>'
  }
 }
 if(user.founder){
  tabs['Shop review']=()=>desk?reviewShops():'<p class="loading">Loading profiles…</p>'
  tabs.Commissions=()=>desk?reviewEarnings():'<p class="loading">Loading earnings…</p>'
  tabs['Print operations']=()=>shopStats(shops)
  tabs['Finance & reports']=()=>trade?tradeReport(trade.orders):'<p class="loading">Loading reports…</p>'
 }
 if(can('support.view'))tabs.Support=()=>desk?supportDesk()+(trade?'<h2>Wholesale requests</h2>'+wholesale(true):''):'<p class="loading">Loading requests…</p>'
 if(!Object.keys(tabs).length)tabs.Access=()=>'<article>Ask the founder to assign dashboard access.</article>'
 if(!tabs[section])section=Object.keys(tabs)[0]
 session.innerHTML='<button data-menu>Menu</button><b>'+esc(user.name)+'</b><button data-reset>Sign out</button>'
 main.innerHTML=`<div class="shell"><aside><nav>${['Overview','Subscriptions','Shops','Shop review','Print operations','Wholesale orders','Catalog','Pricing & supply','Distributors','Finance & reports','Partners','Commissions','Leads','Support','Team & access','Activity','Access'].filter(k=>tabs[k]).map(k=>`<button data-tab="${esc(k)}" class="${section===k?'selected':''}">${esc(k)}</button>`).join('')}</nav></aside><section class="flow"><div class="row"><h1>${esc(section)}</h1><button data-refresh>Refresh</button></div>${tabs[section]()}</section></div>`
 if(section==='Subscriptions'){main.querySelector('#planShop').onchange=subscriptionReview;subscriptionReview()}
}
async function refresh(){
 user=await api('view')
 desk=null;trade=null
 show()
 await loadTrade()
}
document.addEventListener('click',async e=>{
 const btn=e.target.closest('button')
 if(!btn)return
 try{
  if(btn.hasAttribute('data-reset')){await api('end');login()}
  if(btn.hasAttribute('data-refresh'))await refresh()
  if(btn.hasAttribute('data-export')&&user.founder)exportTrade()
  if(btn.dataset.tab){section=btn.dataset.tab;show();window.scrollTo(0,0);await loadTrade()}
  if(btn.hasAttribute('data-menu'))main.querySelector('.shell').classList.toggle('slim')
  if(btn.hasAttribute('data-template')){
   const roles=new FormData(btn.form).getAll('roles')
   const rights=user.templates.filter(r=>roles.includes(r.label)).flatMap(r=>r.rights)
   btn.form.querySelectorAll('[name=rights]').forEach(el=>el.checked=rights.includes(el.value))
  }
 }catch(err){tell(err.message)}
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const f=e.target,op=f.dataset.op,d=new FormData(f),b=Object.fromEntries(d)
 if(['control','disable','enable','revoke','renew','partner','product','permissions','template'].includes(op)&&!confirm('Apply these changes to '+(b.scope||f.closest('details')?.querySelector('summary')?.textContent||'this record')+'?'))return
 for(const key of ['rights','roles'])b[key]=d.getAll(key)
 for(const key of ['visible','enabled','suspended'])if(f.querySelector('input[name='+key+']'))b[key]=d.has(key)
 if(b.expires)b.expires+='Z'
 if(op==='membership'&&!confirm('Confirm '+b.action+' for '+(b.shop||b.version)+'?'))return
 e.submitter.disabled=true
 try{
  const trading=op.startsWith('trade-')
  if(trading){
   if(!confirm(e.submitter.textContent+'?'))return
   prepareTrade(f,b)
  }
  if(op.startsWith('desk-')&&!confirm(e.submitter.textContent+'?'))return
  const result=op.startsWith('desk-')?await api('desk',{action:op.slice(5),fields:b}):trading?await api('trade',{action:op.slice(6),fields:b}):await api(op,b)
  if(op==='start')login('verify',b)
  else if(op==='verify')login('accept',result)
  else if(op==='accept'){user=result;show();timeout=setTimeout(login,900000);await loadTrade()}
  else{tell('Saved');await refresh()}
 }catch(err){tell(err.message)}
 finally{e.submitter.disabled=false}
})
refresh().then(()=>timeout=setTimeout(login,900000)).catch(err=>{login();if(!err.message.includes('sign in again'))tell(err.message)})
async function loadTrade(){
 if(['Shop review','Commissions','Support'].includes(section)){
  const current=user,tab=section
  const result=await api('desk',{action:'view'})
  if(user!==current||section!==tab)return
  desk=result
  if(section!=='Support'||!can('orders.view')){show();return}
 }
 if(!['Wholesale orders','Distributors','Pricing & supply','Finance & reports','Support'].includes(section))return
 const owner=user
 const data=await api('trade',{action:'view'})
 if(user===owner&&['Wholesale orders','Distributors','Pricing & supply','Finance & reports','Support'].includes(section)){trade=data;show()}
}
function fields(labels,record={}){
 return '<div class="grid">'+Object.entries(labels).map(([k,v])=>input(k,v,record[k],'maxlength="250"')).join('')+'</div>'
}
const vendorFields={company:'Company',contact:'Contact',mobile:'Mobile',email:'Email',gstin:'GSTIN',address:'Address',locations:'Cities and PINs',brands:'Brands',products:'Products',rates:'Rates and quantity breaks',moq:'Minimum order',terms:'Delivery and charges',payment:'Payment terms',lead:'Lead time',notes:'Internal notes'}
const specFields={brand:'Brand',category:'Category',variant:'Variant',size:'Size',gsm:'GSM',sheets:'Sheets per ream',pack:'Units per box',weight:'Weight',dimensions:'Dimensions',hsn:'HSN',description:'Description',returns:'Return terms',eta:'Estimated delivery'}
function vendorForm(v){
 return form('trade-vendor',hidden('id',v.id)+input('name','Distributor name',v.name,'required minlength="2"')+fields(vendorFields,v.details)+check('verified','Verified','yes',v.verified)+check('active','Active','yes',v.active),'Save distributor')
}
function ruleForm(item){
 if(!trade.vendors.length)return '<p>Add a distributor first.</p>'
 const x=item.rule||{}
 const amounts={moq:'Minimum units',purchase:'Cost per unit',floor_price:'Lowest unit price',margin:'Minimum margin per unit',packing:'Packing per unit',processing:'Processing per unit',freight:'Supplier freight per line',delivery:'Delivery charged per line',tax:'Tax in basis points',reward:'Referral commission per unit'}
 return form('trade-rule',hidden('id',item.id)+input('sku','SKU',x.sku,'required')+select('vendor','Distributor',trade.vendors.map(v=>[v.id,v.name]),x.vendor)+fields(specFields,x.specs)+
 input('pins','Delivery PINs separated by commas',x.pins?.join(', '),'required')+
 '<p>Amounts in paise. Enter 0 for costs that do not apply. The lowest eligible price wins. Discounts do not stack.</p><div class="grid">'+Object.entries(amounts).map(([k,v])=>input(k,v,x[k],'required type="number" min="0"')).join('')+'</div>'+
 detail('Plan, quantity and promotional prices',Array.from({length:(x.prices||[]).length+1},(_,i)=>{
 const t=x.prices?.[i]||{}
 return '<fieldset class="tier"><legend>Price '+(i+1)+'</legend><div class="grid">'+input('tierPrice','Unit paise or blank to remove',t.price,'type="number" min="1"')+select('tierPlan','Plan',[['','Any'],'cyan','magenta','yellow','key'],t.plan)+input('tierPin','Area PIN',t.pin)+input('tierMin','Minimum',t.min,'type="number" min="1"')+input('tierStart','Start',t.start,'type="date"')+input('tierUntil','Through',t.until,'type="date"')+'</div></fieldset>'
 }).join(''))+check('available','Offer for procurement when published and supplier verified','yes',x.available),'Save supply settings')
}
function prepareTrade(f,b){
 const values=labels=>Object.fromEntries(Object.keys(labels).map(k=>[k,b[k]]))
 if(f.dataset.op==='trade-vendor')Object.assign(b,{details:values(vendorFields),verified:f.verified.checked,active:f.active.checked})
 if(f.dataset.op==='trade-rule'){
  const prices=[]
  for(const tier of f.querySelectorAll('.tier')){
   const t={}
   for(const el of tier.querySelectorAll('[name]'))if(el.value)t[el.name.slice(4).toLowerCase()]=el.value
   if(t.price)prices.push(t)
  }
  Object.assign(b,{specs:values(specFields),prices,pins:b.pins.split(',').map(p=>p.trim()),available:f.available.checked})
 }
}
function wholesale(support=false){
 return '<p>'+(trade.manual?'Record verified external payments only.':'Quote requests only. Payment and fulfilment are paused.')+'</p><div class="row"><input aria-label="Filter purchases" placeholder="Find by shop, order or status" id="findPurchase"></div>'+
 list(trade.orders.filter(o=>!support||o.notes?.length),o=>{
 const action=(op,label,body='')=>form('trade-'+op,hidden('id',o.id)+body,label)
 const ref=input('reference','Unique external reference','','required minlength="4"')
 const amount=input('amount','Amount in paise','','required type="number" min="1"')
 let tools=''
 if(user.founder)tools+=action('assign','Assign',select('assigned','Responsible teammate',user.team.filter(t=>t.state==='active').map(t=>[t.id,t.name]),o.assigned))
 if(can('orders.reject')&&['Requested','Confirmed'].includes(o.state)&&o.payment==='Pending')tools+=action('cancel','Cancel request')
 if(trade.manual&&o.state==='Requested'&&can('orders.approve'))tools+=action('confirm','Accept quote')
 if(o.state==='Confirmed'&&trade.manual&&o.payment==='Pending'&&can('finance.payments'))tools+=action('receipt','Record verified receipt',amount+ref)
 if(o.state==='Confirmed'&&o.payment==='Verified'){
  if(o.procurement==='Pending'&&can('procurement.create'))tools+=action('po','Create purchase orders')
  if(o.procurement==='Ordered'&&can('procurement.approve'))tools+=action('procured','Confirm suppliers')+action('unavailable','Supplier unavailable')
  const next={Pending:['Ready'],Ready:['Dispatched'],Dispatched:['Partial','Failed','Delivered'],Partial:['Delivered'],Failed:['Dispatched']}[o.delivery]
  if(o.procurement==='Confirmed'&&next&&can('delivery.edit'))tools+=action('deliver','Update delivery',select('stage','Next stage',next)+(next.includes('Dispatched')?input('courier','Carrier','','required')+input('tracking','Tracking number')+input('eta','Expected date','','type="date"'):''))
  if(o.delivery==='Delivered'&&can('orders.approve'))tools+=action('complete','Complete order')
 }
 if(o.refund==='Requested'&&user.founder)tools+=action('approve_return','Approve refund request')
 if(trade.manual&&o.refund==='Approved'&&can('finance.refunds'))tools+=action('refund','Record verified refund',ref)
 if(o.payment!=='Pending'&&o.costs&&can('finance.create'))tools+=action('expense','Record expense',select('kind','Expense',['Stock','Freight','Packing','Processing','Other'])+amount+ref)
 if(can('support.edit'))tools+=action('reply','Reply to buyer',input('reply','Visible to shop','','required maxlength="400"'))
 const net=financials(o).balance
 return '<div class="purchase">'+detail([o.shop,o.state,o.delivery,o.payment,money(o.quote.total)].join(' · '),`<div class="flow"><b>${esc(o.id)} · ${date(o.created)}</b><p>${Object.values(o.shipping).filter(Boolean).map(esc).join(' · ')}</p>
 <p>Procurement ${esc(o.procurement)} · Refund ${esc(o.refund)}</p>${o.quote.items.map(i=>esc(i.title)+' × '+i.qty+' · '+money(i.price)).join('<br>')}
 ${(o.notes||[]).map(n=>'<p>'+date(n.at)+' · '+esc(n.note)+'</p>').join('')}
 ${o.costs?detail('Finance and purchase orders','Expected contribution '+money(o.costs.estimate)+' · Recorded balance after costs and tax '+money(net)+'<p>Only includes entered expenses.</p>'+(o.ledger||[]).map(l=>'<p>'+esc(l.kind)+' · '+money(l.amount)+' · '+esc(l.reference)+'</p>').join('')+(o.pos||[]).map(po=>detail('PO '+po.id,esc(trade.vendors?.find(v=>v.id===po.vendor)?.name||po.vendor)+'<br>'+po.items.map(i=>esc(i.sku)+' × '+i.qty+' · '+money(i.purchase)).join('<br>'))).join('')):''}
 <div class="grid">${tools}</div>${o.history.map(e=>date(e.at)+' · '+esc(e.event)).join('<br>')}</div>` )+'</div>'
 },support?'No buyer support messages yet.':'No wholesale requests yet.')
}
document.addEventListener('input',e=>{
 if(e.target.id==='findPurchase')for(const el of main.querySelectorAll('.purchase'))el.hidden=!el.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())
})
function shopStats(shops){
 const totals=shops.reduce((a,s)=>[a[0]+s.sides,a[1]+s.walkPages,a[2]+s.collected,a[3]+Number(s.available)],[0,0,0,0])
 return '<div class="tiles">'+['Print sides','Walk-in sides','Collected orders','Accepting orders'].map((name,i)=>'<article>'+name+'<b>'+totals[i]+'</b></article>').join('')+'</div><p>Reported totals by shop. Walk-ins include entries in the shop’s sales book.</p>'+
 list(shops,s=>`<article><div class="row"><b>${esc(s.name)}</b><span>${s.online} online printers · ${s.available?'Accepting orders':'Paused'}</span></div><div class="bar"><meter max="${Math.max(s.orders,1)}" value="${s.collected}" aria-label="Collected orders"></meter> ${s.collected} of ${s.orders} collected</div><small>${s.sides} print sides · ${s.walkPages} walk-in sides · Shop receipts ${money(s.cash+s.walkCash)}</small></article>`)
}
function financials(o){
 const sum=(...keys)=>(o.ledger||[]).reduce((n,e)=>keys.includes(e.kind)?n+e.amount:n,0)
 const receipts=sum('Receipt'),refunds=sum('Refund'),tax=o.payment==='Verified'?o.quote.tax:0,commission=sum('Commission')-sum('Reversal'),expenses=sum('Stock','Other','Packing','Processing','Freight')
 return {receipts,refunds,tax,expenses,commission,balance:receipts-refunds-tax-expenses-commission}
}
function tradeReport(orders){
 const rows=orders.map(financials)
 const total=k=>money(rows.reduce((a,r)=>a+r[k],0))
 return '<div class="tiles">'+['receipts','refunds','expenses','balance'].map(k=>'<article>'+k[0].toUpperCase()+k.slice(1)+'<b>'+total(k)+'</b></article>').join('')+
 '</div><article><h2>Wholesale only</h2><div class="row"><span>Accrued commission</span><b>'+total('commission')+'</b></div><div class="row"><span>Tax on verified orders</span><b>'+total('tax')+'</b></div><p>Balance deducts recorded costs, refunds, tax and commission. It can overstate profit until every supplier and delivery cost is recorded.</p>'+(orders.length?'<button data-export>Download ledger CSV</button>':'')+'</article>'+
 list(orders,(o,i)=>detail(o.shop+' · '+o.state+' · '+money(rows[i].balance),Object.entries(rows[i]).map(([key,value])=>'<div class="row">'+esc(key)+'<b>'+money(value)+'</b></div>').join('')+'<p>Expected contribution '+money(o.costs.estimate)+'</p>'),'No wholesale activity to report.')
}
function exportTrade(){
 const rows=trade.orders.flatMap(o=>(o.ledger||[]).map(e=>[o.id,e.id,e.created,e.kind,e.amount].join(',')))
 const file=new Blob([['order_id,entry_id,created,category,amount_paise',...rows].join('\r\n')],{type:'text/csv'})
 const a=document.createElement('a')
 a.download='printflix-wholesale-ledger.csv';a.href=URL.createObjectURL(file);a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function reviewShops(){
 return list(desk.shops,s=>detail(s.name+' · '+(s.review?.decision||'Pending')+' · '+(s.published?'Published':'Private'),
  `<article><p>${esc(s.owner)} · Joined ${date(s.joined)} · ${esc(s.source||'Direct or unknown')}</p>
   <p>${esc(s.address)} · ${esc(s.pin)}</p>
   ${s.published?'<a href="https://printflix.in/s/'+encodeURIComponent(s.slug)+'" target="_blank" rel="noopener">Open shop page</a>':''}
   <b>Wholesale benefits · ${s.membership?esc(s.membership.plan)+' until '+date(s.membership.until):'No verified plan'}</b>
   ${s.printers.map(d=>'<p>'+(d.enabled?'Approved':'Disabled')+' · '+esc(d.status||'No reading')+' · '+date(d.lastSeen)+'</p>').join('')}
   ${form('desk-review',hidden('id',s.id)+hidden('version',s.version)+
    select('assigned','Assigned employee',[['','Unassigned'],...user.team.filter(t=>t.state==='active').map(t=>[t.id,t.name])],s.review?.assigned)+
    select('decision','Review',['Pending','Approved','Declined'],s.review?.decision)+
    select('publication','Public shop page',['Keep current',s.published?'Unpublish':'Publish'])+
    input('reason','Review notes',s.review?.reason,'required minlength="3" maxlength="300"')+
    '<small>Review alone does not change visibility. Publishing requires approval. Suspension is under Shops.</small>','Save shop review')}
   </article>`))
}
function reviewEarnings(){
 return '<p>Verified wholesale orders only. Marking an amount payable does not send money. Payouts are paused.</p>'+
 list(desk.earnings,e=>{
  const next={Pending:['Eligible','Rejected'],Eligible:['Approved','Rejected'],Approved:['Payable','Rejected']}[e.state]
  return detail([e.partner,e.shop,money(e.amount),e.state].join(' · '),date(e.date)+
   (next?form('desk-earning',hidden('id',e.id)+select('state','Decision',next)+input('reason','Reason','','required minlength="3" maxlength="300"'),'Record decision'):''))
 },'No qualifying wholesale purchases yet.')
}
function supportDesk(){
 return list(desk.cases,c=>detail([c.topic,c.from,c.answer?'Answered':'Open',date(c.updated)].join(' · '),
  '<p>'+esc(c.message)+'</p>'+(c.answer?'<b>'+esc(c.answer)+'</b>':
   (user.founder?form('desk-assign',hidden('id',c.id)+select('assigned','Assign support',user.team.filter(t=>t.state==='active'&&(t.founder||t.rights.includes('support.view'))).map(t=>[t.id,t.name]),c.assigned),'Assign'):'')+
   (can('support.edit')?form('desk-answer',hidden('id',c.id)+'<label>Response<textarea name="answer" required minlength="2" maxlength="800"></textarea></label>','Send response'):''))), 'No support requests yet.')
}
