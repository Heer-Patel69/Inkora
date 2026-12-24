'use strict'
const main=document.querySelector('main'),session=document.querySelector('#session'),notice=document.querySelector('#notice')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(v/100)
const date=v=>v?new Date(v).toLocaleString('en-IN'):'—'
let user,section='',timeout,flash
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
 user=null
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
function show(){
 const op=user.operations,shops=op?.shops||[],apps=user.applications||[]
 const stats=[['Shops',shops.length],['Online printers',shops.reduce((n,s)=>n+s.online,0)],['Referred shops',shops.filter(s=>s.partner).length],['Print orders',shops.reduce((n,s)=>n+s.orders,0)]]
 const tabs={}
 if(user.founder){
  tabs.Overview=()=>'<div class="tiles">'+stats.map(([k,v])=>`<article>${k}<b>${v}</b></article>`).join('')+'</div><article><h2>Service controls</h2>'+list(op.flags?.filter(f=>f.scope==='global'),f=>'<div class="row">'+esc(f.feature)+'<b>'+(f.enabled?'On':'Off')+'</b></div>')+detail('Change global settings',controls('global'))+'</article>'
  tabs.Shops=()=>list(shops,s=>detail(s.name+' · '+s.orders+' orders · '+(s.available?'Open':'Paused'),`<article><p>${esc(s.slug)} · ${s.published?'Published':'Draft'} · ${s.listed?'Listed':'QR only'}</p><b>${s.online} online printers · ${s.sides} printed sides · ${s.collected} collected</b><p>Counter ${money(s.cash)} · Walk-ins ${money(s.walkCash)} · ${s.walkPages} sides</p><p>Partner ${esc(s.partner||'—')} · Suspended ${s.suspended?'Yes':'No'}</p>${controls(s.id)}</article>`))
  tabs.Partners=()=>list(apps,partner,'No partner applications yet.')
  tabs.Catalog=()=>detail('Add product',product())+list(op.products,i=>detail(i.title+' · '+money(i.price)+(i.visible?' · Published':' · Hidden'),product(i)))
  tabs['Team & access']=()=>'<p>After creating an invitation, share https://hq.printflix.in/login with the employee. Only the invited email can sign in.</p>'+detail('Invite employee',employee())+detail('Role templates',user.templates.map(r=>detail(r.label,form('template',hidden('label',r.label)+rights(r)))).join(''))+list(user.team,t=>detail(t.name+' · '+t.state,employee(t)))
  tabs.Activity=()=>list(user.activity,a=>`<article class="row"><b>${esc(a.action)}</b><span>${esc(a.name||'System')} · ${date(a.at)}</span><small>${esc(a.subject)}</small></article>`)
 }
 if(can('leads.view'))tabs.Leads=()=>(can('leads.create')?detail('Add lead',lead()):'')+list(user.leads,l=>detail([l.shop,l.status,l.follow_up].filter(Boolean).join(' · '),lead(l)),'No leads assigned yet.')
 if(!Object.keys(tabs).length)tabs.Access=()=>'<article>Ask the founder to assign dashboard access.</article>'
 if(!tabs[section])section=Object.keys(tabs)[0]
 session.innerHTML='<button data-menu>Menu</button><b>'+esc(user.name)+'</b><button data-reset>Sign out</button>'
 main.innerHTML=`<div class="shell"><aside><nav>${Object.keys(tabs).map(k=>`<button data-tab="${esc(k)}" class="${section===k?'selected':''}">${esc(k)}</button>`).join('')}</nav></aside><section class="flow"><div class="row"><h1>${esc(section)}</h1><button data-refresh>Refresh</button></div>${tabs[section]()}</section></div>`
}
async function refresh(){
 user=await api('view')
 show()
}
document.addEventListener('click',async e=>{
 const btn=e.target.closest('button')
 if(!btn)return
 try{
  if(btn.hasAttribute('data-reset')){await api('end');login()}
  if(btn.hasAttribute('data-refresh'))await refresh()
  if(btn.dataset.tab){section=btn.dataset.tab;show();window.scrollTo(0,0)}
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
 e.submitter.disabled=true
 try{
  const result=await api(op,b)
  if(op==='start')login('verify',b)
  else if(op==='verify')login('accept',result)
  else if(op==='accept'){user=result;show();timeout=setTimeout(login,900000)}
  else{tell('Saved');await refresh()}
 }catch(err){tell(err.message)}
 finally{e.submitter.disabled=false}
})
refresh().then(()=>timeout=setTimeout(login,900000)).catch(err=>{login();if(!err.message.includes('sign in again'))tell(err.message)})
