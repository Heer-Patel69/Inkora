'use strict'
const main=document.querySelector('main'),session=document.querySelector('#session'),notice=document.querySelector('#notice')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(v/100)
const date=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'
let user,desk,trade,section='',timeout,flash
function tell(text){
 clearTimeout(flash)
 ;(document.querySelector('dialog')||document.body).append(notice);notice.textContent=text
 flash=setTimeout(()=>notice.textContent='',6000)
}
async function api(op,b={}){
 const res=await pfCheckedFetch('/api/hq',{method:'POST',headers:{'Content-Type':'application/json','X-InkOra':'1'},body:JSON.stringify({op,b})})
 const result=await res.json().catch(()=>null)
 if(res.status===401||res.status===403&&(op==='view'||b.tab==='shell'))login()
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
 clearTimeout(timeout);clearTimeout(reportTimer);filters={};document.querySelector('dialog')?.close()
 desk=null;trade=null;user=null
 section=''
 session.innerHTML=''
 const qr=info.qr?.startsWith('data:image/svg+xml')?info.qr:'data:image/svg+xml,'+encodeURIComponent(info.qr||'')
 const message=step==='start'?'Use your invited work email.':step==='verify'?'If invited, enter the code from your email.':'Enter the six digits from your authenticator.'
 const setup=info.secret?`<p>Scan in your authenticator app or use this setup key.</p><img alt="Authenticator setup" width="185" src="${esc(qr)}"><code>${esc(info.secret)}</code>`:''
 const fields=step==='start'?input('email','Work email','','type="email" autocomplete="username" required'):hidden('email',info.email)+hidden('factor',info.factor)+setup+input('code','Verification code','','inputmode="numeric" autocomplete="one-time-code" required maxlength="10"')
 main.innerHTML=`<section class="login"><article><h1>Team sign in</h1><p>${message}</p>${form(step,fields,step==='start'?'Send code':'Verify')}${step==='start'?(pfRecoveryLinkEnabled?'<a href="/recover">Forgot password?</a>':''):'<button data-reset>Start over</button>'}</article></section>`
 main.querySelector('input:not([type=hidden])').focus()
}
function rights(record){return cMatrix(record)}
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
 return form('control',hidden('scope',scope)+select('feature','Setting',scope==='global'?['customer_orders','pay_at_shop','publishing','registration']:['customer_orders','pay_at_shop','fraud_suspended'])+select('enabled','Change to',[['false','Off'],['true','On']])+input('reason','Reason for change','','required minlength="5" maxlength="160"'),'Apply setting')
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
function offerEditor(r,change){
 if(!r.history)return ''
 const num='required type="number" min="0" max="999999999"'
 const history='<label>Version history<select id="revisionHistory">'+r.history.map(v=>'<option '+(r.version===v.version?'selected':'')+' value="'+esc(v.version)+'">'+esc(v.version)+' · '+(v.starts?date(v.starts):'Draft')+'</option>').join('')+'</select></label>'
 const features=[...new Set(r.availableFeatures||r.tiers.flatMap(t=>t.features))]
 const fields=input('trialDays','Key trial · days',r.trialDays??30,'required type="number" min="1" max="365"')+input('draft','New revision ID','','required pattern="[A-Za-z][A-Za-z0-9]{1,15}"')+input('pass','Day pass · paise',r.pass,num)+r.tiers.map(p=>{
  const id=p.id+'-'
  return '<fieldset><legend>'+esc(p.id)+'</legend>'+select(id+'position','Display position',[1,2,3,4].map(i=>[String(i),String(i)]),String(r.tiers.indexOf(p)+1))+(p.id==='key'?'<small>Visible for the Key trial</small>':check(id+'visible','Show offer','yes',p.visible!==false))+input(id+'name','Name',p.name||p.id[0].toUpperCase()+p.id.slice(1),'required maxlength="36"')+input(id+'description','Description',p.description||p.id+' plan','required maxlength="160"')+
   ['monthly','yearly','lifetime','rewardMonthly','rewardYearly','orders','pcs','printers','staff'].map((k,i)=>input(id+k,k+(i<5?' · paise':i===5?' · WhatsApp':' · blank = unlimited'),p[k]??'',i>5?num.replace('required',''):num)).join('')+
   '<small>First paid activation rewards · payouts paused. Retail limit 5.</small>'+
   features.map(k=>'<label><input type="checkbox" name="'+id+'features" value="'+esc(k)+'" '+(p.features.includes(k)?'checked':'')+'>'+esc(k.replaceAll('_',' '))+'</label>').join('')+'</fieldset>'
 }).join('')
 return history+'<details><summary>Create revision from '+esc(r.version)+'</summary>'+change('draft',fields,'Save as a new draft')+'</details>'
}
async function subscriptionReview(){
 const target=main.querySelector('#planRevision')
 if(!target)return
 const shop=main.querySelector('#planShop').value
 const selected=main.querySelector('#revisionHistory')?.value||''
 target.textContent='Checking the catalog…'
 try{
  const r=await api('membership',{action:'preview',version:shop?'':selected,shop})
  if(!target.isConnected||main.querySelector('#planShop').value!==shop)return
  const change=(action,fields,label)=>form('membership',hidden('action',action)+hidden('shop',shop)+hidden('version',r.version)+fields+
   input('reason','Reason','','required minlength="5" maxlength="180"')+input('confirm','Type '+r.version+' to confirm','','required'),label)
  target.innerHTML='<h2>Revision '+esc(r.version)+'</h2><p>Existing trials · '+r.existingTrials+' · Automatic migrations · '+r.migrations+'</p>'+
   r.tiers.map(p=>'<div class="row">'+esc(p.id[0].toUpperCase()+p.id.slice(1))+'<b>'+money(p.monthly)+'/mo · '+p.orders+' WhatsApp orders (planned)</b></div>').join('')+
   '<details><summary>Compare offers and referral rewards</summary>'+r.tiers.map(p=>'<article><h3>'+esc(p.name||p.id)+'</h3><p>'+esc(p.description)+'</p><strong>'+money(p.monthly)+' / month · '+money(p.yearly)+' / year · '+money(p.lifetime)+' lifetime</strong><p>'+[p.pcs??'Unlimited','PCs',p.printers??'Unlimited','printers',p.staff??'Unlimited','staff'].join(' ')+'</p><small>'+esc(p.features.join(' · '))+'</small><p>First monthly / yearly payment · '+money(p.rewardMonthly)+' / '+money(p.rewardYearly)+'</p></article>').join('')+'</details>'+
   '<p>'+(r.trialDays??30)+' days free with explicit activation. No auto-debit. 0% PrintFlix commission on new printing orders after the start date. Payments remain paused.</p>'+
   (!shop?offerEditor(r,change)+(r.starts?'Effective from '+date(r.starts):change('schedule',input('starts','Future start · IST','','required type="datetime-local"'),'Schedule for eligible shops')):
    !r.trial?(r.invited?'Eligible once this revision starts.':change('invite','','Allow one trial')):
    'Trial · '+esc(r.trial.tier)+' · '+date(r.trial.started)+' – '+date(r.trial.ends)+
    (r.trial.revoked?' · Revoked':Date.parse(r.trial.ends)<=Date.now()?' · Expired':'<p>Monthly message budget · '+(r.trial.budget_paise==null?'Unset':money(r.trial.budget_paise))+' · No automatic spend</p>'+(r.trial.override_until?'<p>Order limit '+r.trial.order_override+' until '+date(r.trial.override_until)+'</p>'+change('restore','','Restore plan limit'):'')+
    change('allowance',input('cap','Trial order limit · usage is retained','','type="number" min="0" max="1000000" required')+input('until','Override expires · IST','','type="datetime-local" required'),'Set order limit')+change('budget',input('paise','Budget in paise','','required type="number" min="0" max="2147483647"'),'Save budget')+change('extend',input('days','Extra days','','required type="number" min="1" max="30"'),'Extend')+change('revoke','','End trial')))
  const versions=target.querySelector('#revisionHistory');if(versions)versions.onchange=subscriptionReview
 }catch(e){target.textContent=e.message}
}
if(typeof ResizeObserver==='function')new ResizeObserver(([entry])=>{
 document.documentElement.style.setProperty('--bar',Math.ceil(entry.target.getBoundingClientRect().height)+'px')
}).observe(document.querySelector('body>header'))
function show(){
 const op=user.operations
 const tabs={}
 if(user.founder){
  for(const [name,key] of Object.entries(Ctabs))tabs[name]=()=>cPanel(key)
  if(pfRetailEnabled)tabs['Shop products']=()=>'<article id="retailReview"></article>'
  tabs.Security=()=>'<article id="securityPanel" aria-live="polite">Checking activity…</article>'
  tabs['Service controls']=()=>'<article><h2>Global settings</h2><p>Disabled global services take precedence over shop switches. Provider activation and dispatch cannot be changed here.</p>'+list(op.flags?.filter(f=>f.scope==='global'),f=>'<div class="row">'+esc(f.feature)+'<b>'+(f.enabled?'On':'Off')+'</b></div>')+detail('Change global settings',controls('global'))+'</article>'
  tabs.Subscriptions=()=>'<article><label>Scope<select id="planShop"><option value="">Catalog schedule</option>'+op.shops.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select></label><div class="flow" id="planRevision"></div></article>'
  tabs.Catalog=()=>'<label>Find wholesale products<input type="search" id="productFilter" placeholder="Product, pack or status"></label>'+detail('Add product',product())+'<div id="catalogList">'+list(op.products,i=>detail(i.title+' · '+i.unit+' · '+money(i.price)+(i.visible?' · Published':' · Hidden'),product(i)))+'</div>'
  tabs['Team & access']=()=>'<p>After creating an invitation, share https://hq.printflix.in/login with the employee. Only the invited email can sign in.</p>'+detail('Invite employee',employee())+detail('Role templates',cTemplates())+list(user.team,t=>detail(t.name+' · '+t.state,employee(t)))
 }
 if(can('leads.view'))tabs.Leads=()=>cPanel('leads')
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
 }
 if(can('support.view'))tabs.Support=()=>cPanel('support')
 if(!Object.keys(tabs).length)tabs.Access=()=>'<article>Ask the founder to assign dashboard access.</article>'
 if(!tabs[section])section=Object.keys(tabs)[0]
 session.innerHTML='<button data-menu>Menu</button><b>'+esc(user.name)+'</b><button data-reset>Sign out</button>'
 clearTimeout(reportTimer);document.querySelector('dialog')?.close()
 const oldMenu=main.querySelector("aside")
 main.innerHTML=`<div class="shell"><aside><nav>${['Overview','Subscriptions','Shops','Shop review','Print operations','Wholesale orders','Catalog','Shop products','Pricing & supply','Distributors','Finance & reports','Partners','Commissions','Leads','Support','Team & access','Service controls','Website activity','Security','Activity','Access'].filter(k=>tabs[k]).map(k=>`<button data-tab="${esc(k)}" class="${section===k?'selected':''}">${esc(k)}</button>`).join('')}</nav></aside><section class="flow"><div class="row"><h1>${esc(section)}</h1>${Ctabs[section]?'':'<button data-refresh>Refresh</button>'}</div>${tabs[section]()}</section></div>`
 const filter=main.querySelector('#productFilter')
 if(filter)filter.oninput=()=>main.querySelectorAll('#catalogList details').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(filter.value.trim().toLowerCase()))
 const panel=main.querySelector('.cpanel')
 const menu=main.querySelector('aside'),active=menu.querySelector('.selected')
 menu.scrollTop=oldMenu?.scrollTop||0;menu.scrollLeft=oldMenu?.scrollLeft||0
 if(active){
  const box=menu.getBoundingClientRect(),a=active.getBoundingClientRect()
  menu.scrollTop+=Math.min(0,a.top-box.top)+Math.max(0,a.bottom-box.bottom)
  menu.scrollLeft+=Math.min(0,a.left-box.left)+Math.max(0,a.right-box.right)
 }
 if(section==='Shop products')retailReview(main.querySelector('#retailReview'))
 if(section==='Security')securityPanel(main.querySelector('#securityPanel'))
 else if(panel)cInit(panel)
 else cEditors(main.querySelector('.flow'))
 if(section==='Subscriptions'){main.querySelector('#planShop').onchange=subscriptionReview;subscriptionReview()}
}
async function refresh(){
 user=await api('insights',{tab:'shell'})
 desk=null;trade=null
 show()
 await loadTrade()
}
const hqOffsets=new Map()
document.addEventListener('click',async e=>{
 const btn=e.target.closest('button')
 if(!btn)return
 if(btn.dataset.role){const area=btn.closest('.roleTabs');for(const t of area.querySelectorAll('[data-role]'))t.setAttribute('aria-pressed',t===btn);for(const f of area.querySelectorAll('form'))f.hidden=f.elements.label.value!==btn.dataset.role}
 try{
  if(btn.hasAttribute('data-reset')){await api('end');login()}
  if(btn.hasAttribute('data-refresh'))await refresh()
  if(btn.dataset.tab&&btn.dataset.tab!==section){
   hqOffsets.set(section,{top:window.scrollY,filters})
   const next=btn.dataset.tab,previous=hqOffsets.get(next)
   if(!btn.hasAttribute('data-drill'))filters=previous?.filters||{from:filters.from,to:filters.to}
   section=next;show();await loadTrade()
   if(section===next){
    const heading=main.querySelector('h1')
    heading.tabIndex=-1;heading.focus({preventScroll:true})
    if(previous)window.scrollTo({top:previous.top,behavior:'instant'})
    else heading.scrollIntoView({block:'start'})
   }
  }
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
 if(['control','disable','enable','revoke','renew','partner','product','permissions','template'].includes(op)&&!confirm('Apply '+(op==='control'?b.feature+' = '+b.enabled:'these changes')+' to '+(b.scope||f.closest('dialog')?.querySelector('h2')?.textContent||'this record')+'?'))return
 for(const key of ['rights','roles'])b[key]=d.getAll(key)
 for(const key of ['visible','enabled','suspended'])if(f.querySelector('input[name='+key+']'))b[key]=d.has(key)
 if(b.expires)b.expires+='Z'
 if(op==='membership'&&b.action==='draft'){
  b.tiers=['cyan','magenta','yellow','key'].map(id=>{
   const val=k=>d.get(id+'-'+k)
   const t={id,visible:id==='key'||d.has(id+'-visible'),name:val('name'),description:val('description'),features:d.getAll(id+'-features'),products:5}
   for(const k of ['monthly','yearly','lifetime','rewardMonthly','rewardYearly','orders','pcs','printers','staff'])t[k]=val(k)===''?null:Number(val(k))
   return t
  })
  const position=t=>Number(d.get(t.id+'-position'))
  if(new Set(b.tiers.map(position)).size!==4){alert('Choose a different display position for each plan.');return}
  b.tiers.sort((a,b)=>position(a)-position(b))
  for(const key of Object.keys(b))if(key.includes('-'))delete b[key]
 }
 if(op==='membership'&&!confirm('Confirm '+b.action+' for '+(b.shop||b.version)+'?'))return
 e.submitter.disabled=true
 try{
  const trading=op.startsWith('trade-')
  if(trading){
   if(!confirm(e.submitter.textContent+'?'))return
   prepareTrade(f,b)
   if(op==='trade-rule'){
    const file=f.elements.supplyPhoto.files[0]
    if(file){
     const response=await pfCheckedFetch('/api/supplyPhoto',{method:'POST',headers:{'X-InkOra':'1'},body:file})
     if(!response.ok)throw Error('Photo unavailable. Check access, file size and image format.')
     b.specs.photo=(await response.json()).asset
    }else if(b.existingPhoto)b.specs.photo=b.existingPhoto
    delete b.existingPhoto;delete b.supplyPhoto
   }
  }
  if(op.startsWith('desk-')&&!confirm(e.submitter.textContent+'?'))return
  const result=['triage','shop_note'].includes(op)?await api('insights',{...b,tab:op}):op==='control'?await api('insights',{...b,tab:'setting'}):op.startsWith('desk-')?await api('desk',{action:op.slice(5),fields:b}):trading?await api('trade',{action:op.slice(6),fields:b}):await api(op,b)
  if(op==='start')login('verify',b)
  else if(op==='verify')login('accept',result)
  else if(op==='accept'){user=result;show();timeout=setTimeout(login,900000);await loadTrade()}
  else if(op==='shop_note'){f.closest('dialog').close();cDrill('shop',b.id).then(()=>document.querySelector('dialog[open] [data-pane=History]')?.click())}
  else{tell('Saved');await refresh()}
 }catch(err){tell(err.message)}
 finally{e.submitter.disabled=false}
})
main.addEventListener('change',e=>{
 const input=e.target
 if(input.name!=='supplyPhoto')return
 const img=input.form.querySelector('img[alt="New product preview"]'),file=input.files[0]
 img.hidden=true;input.setCustomValidity('')
 if(!file)return
 if(file.size>2097152||!['image/jpeg','image/png','image/webp'].includes(file.type)){input.setCustomValidity('Use a JPEG, PNG or WebP up to 2 MB.');input.reportValidity();return}
 const reader=new FileReader()
 reader.onload=()=>{if(input.files[0]===file){img.src=reader.result;img.hidden=false}}
 reader.readAsDataURL(file)
})
function startHQ(){refresh().then(()=>timeout=setTimeout(login,900000)).catch(err=>{login();if(!err.message.includes('sign in again'))tell(err.message)})}
async function loadTrade(){
 if(['Shop review','Commissions'].includes(section)){
  const current=user,tab=section
  const result=await api('desk',{action:'view'})
  if(user!==current||section!==tab)return
  desk=result
  show();return
 }
 if(!['Wholesale orders','Distributors','Pricing & supply'].includes(section))return
 const owner=user
 const data=await api('trade',{action:'view'})
 if(user===owner&&['Wholesale orders','Distributors','Pricing & supply','Support'].includes(section)){trade=data;show()}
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
 const history=Array.isArray(item.priceHistory)?'<h4>Latest price and listing changes</h4>'+list(item.priceHistory,e=>'<div class="row"><small>'+date(e.at)+'</small><b>'+(e.previous==null?'':money(e.previous)+' → ')+money(e.price)+' · '+(e.published?'Published':'Hidden')+'</b></div>','No changes recorded since tracking began.') : ''
 return history+form('trade-rule',hidden('id',item.id)+input('sku','SKU',x.sku,'required')+select('vendor','Distributor',trade.vendors.map(v=>[v.id,v.name]),x.vendor)+fields(specFields,x.specs)+
 hidden('existingPhoto',x.specs?.photo||'')+'<label>Product photo · JPEG, PNG or WebP, up to 2 MB<input type="file" name="supplyPhoto" accept="image/png,image/jpeg,image/webp"></label><img alt="New product preview" width="128" hidden>'+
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
function wholesale(){
 return '<p>'+(trade.manual?'Record verified external payments only.':'Quote requests only. Payment and fulfilment are paused.')+'</p><div class="row"><input aria-label="Filter purchases" placeholder="Find by shop, order or status" id="findPurchase"></div>'+
 list(trade.orders,o=>{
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
 },'No wholesale requests yet.')
}
function financials(o){
 const sum=(...keys)=>(o.ledger||[]).reduce((n,e)=>keys.includes(e.kind)?n+e.amount:n,0)
 const receipts=sum('Receipt'),refunds=sum('Refund'),tax=o.payment==='Verified'?o.quote.tax:0,commission=sum('Commission')-sum('Reversal'),expenses=sum('Stock','Other','Packing','Processing','Freight')
 return {receipts,refunds,tax,expenses,commission,balance:receipts-refunds-tax-expenses-commission}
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
function supportDesk(c){
 const notes=(c.notes||[]).map(n=>'<article><b>'+esc(n.author)+' · '+esc(n.priority)+'</b><small>'+date(n.at)+' · Follow-up '+esc(n.due||'not set')+'</small><p>'+esc(n.note)+'</p></article>').join('')
 const triage=can('support.edit')&&!c.answer?form('triage',hidden('id',c.id)+select('priority','Priority',['Normal','High','Urgent'],c.priority)+input('due','Follow-up · IST',c.due,'type="date"')+'<label>Internal note<textarea name="note" required minlength="3" maxlength="400"></textarea></label><small>Keep documents, credentials and payment details out of notes.</small>','Save internal note'):''
 return '<small>'+esc(c.id)+' · '+date(c.created)+'</small>'+
  '<p>'+esc(c.message)+'</p>'+(c.answer?'<b>'+esc(c.answer)+'</b>':
   (user.founder?form('desk-assign',hidden('id',c.id)+select('assigned','Assign support',user.team.filter(t=>t.state==='active'&&(t.founder||t.rights.includes('support.view'))).map(t=>[t.id,t.name]),c.assigned),'Assign'):'')+
   (can('support.edit')?form('desk-answer',hidden('id',c.id)+'<label>Response<textarea name="answer" required minlength="2" maxlength="800"></textarea></label>','Send response'):''))+triage+notes
}
