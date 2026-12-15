const heldFiles=new Map()
let trialPick='magenta',trialCycle='monthly',applicant
function planCards(plans){
 return plans.map(p=>{
 const value=k=>p.prices.find(x=>x.cycle===k)?.amountPaise
 const price=value(cycle.toLowerCase()),saving=cycle==='Yearly'&&price?12*value('monthly')-price:0
 const n=p.commercial?.messages||0,e=p.entitlements
 const cap=e.unlimitedPrinters?'Unlimited printers and PCs':e.maxAgents+' PC · '+e.maxPrinters+' printers'
 const lines=[cap,'Unlimited pages and orders',...(p.highlights?.[lang]||p.highlights?.en||[])]
 return `<article class="tier v2tier"><h3>${esc(p.name[lang]||p.name.en)}</h3><div class="price">${price?money(price):'Unavailable'}<small>${tr(cycle)}</small></div>
 <strong class="v2saving">${saving>0?'Save '+money(saving)+' per year':''}</strong>
 <div class="waLimit"><b>WhatsApp · Future release</b><p>${n?n.toLocaleString('en-IN')+' outgoing messages / month. About '+Math.floor(n/3)+' orders at 3 messages per order.':'✕ Outgoing messages not included.'}</p></div>
 ${btn('selectTrial:'+p.id,'Start 30-Day Free Trial','dark',price?'':'disabled')}
 <div class="included">${lines.map(v=>'<div>✓ '+esc(v)+'</div>').join('')}${(p.excluded?.[lang]||p.excluded?.en||[]).map(v=>'<div class="notIncluded">✕ Not included · '+esc(v)+'</div>').join('')}</div></article>`
 }).join('')
}
function rewards(){
 return box('Subscription referral rewards','<div class="rewardGrid">'+data.publishedCatalog.plans.filter(p=>p.commercial?.monthly).map(p=>'<article><strong>'+esc(p.name.en)+'</strong>'+row('Monthly',money(p.commercial.monthly))+row('Yearly',money(p.commercial.yearly))+'</article>').join('')+'</div><p>Only the first verified paid conversion after trial qualifies. No trial or day pass reward. Rewards are held for 7 days. Verified KYC and ₹500 available balance are required to withdraw.</p><p>The first ten eligible shops keep 10%. Later shops receive 15%. Percentage payments, early conversions and renewals are on hold until the calculation rules are approved.</p><p>Help shops register, set up printers and learn the software. Respond to assigned issues, visit when needed and escalate unresolved problems. Visits are included in commission.</p>')
}
function application(role){
 const k=role==='owner'?data.ownerKyc:data.partnerKyc
 if(!k)return ''
 return box('Identity verification · '+esc(k.status),(k.reason?'<p>'+esc(k.reason)+'</p>':'')+
 '<p>Verification covers PAN, photo, identity using an approved ID, bank account and UPI. Do not send documents in support messages. Commercial access stays locked until verification.</p>'+
 (['Pending','Rejected'].includes(k.status)?form('kycSubmit','<input type="hidden" name="role" value="'+role+'"><label class="check"><input type="checkbox" name="consent" required> I consent to verification by an approved provider.</label>','Request verification'):k.status==='Under Review'?'<small>Provider connection pending. No documents collected here.</small>':''))
}
function ownerStart(s){
 if(!data.v2||data.shopRole!=='owner')return ''
 const plans=data.publishedCatalog.plans.filter(p=>p.id!=='daypass')
 return application('owner')+(!s.until?box('Choose your trial',form('activateTrial',select('plan',plans.map(p=>p.id),trialPick)+select('cycle',['monthly','yearly'],trialCycle)+'<small>Activation requires verified KYC. No automatic charge.</small>','Activate 30-day trial')):'')+
 box('Order approval',row(s.auto===false?'Manual review before payment':'Automatic · payment before upload',btn('mode',s.auto===false?'Use automatic':'Use manual review')))
}
function serviceTasks(){
 return box('Local support tasks',(data.serviceTasks||[]).map(t=>{const next=({Assigned:['Acknowledged'],Acknowledged:['In progress','Escalated'],'In progress':['Resolved','Escalated']})[t.status]
 return row(esc(t.shop),esc(t.status))+'<p>'+esc(t.issue)+' · '+esc(t.note)+'</p>'+(next?form('taskUpdate','<input type="hidden" name="id" value="'+esc(t.id)+'">'+select('status',next,next[0])+field('Progress or resolution','note'),'Save update'):'')
 }).join('')||'No assignments yet.')
}
function adminOps(){
 return box('Verification and service',btn('queueKyc','Review KYC requests')+form('assignTask',field('Approved partner ID','partner')+field('Shop ID','shop')+field('Issue · omit customer details','issue'),'Assign service task'))
}
async function reviewQueue(){
 const rows=await api('reviewQueue')
 modal('KYC review',field('Filter by role, date, ID or status','kycSearch','','id="kycSearch"')+rows.map(k=>'<article data-review>'+row(esc(k.role),esc(k.status))+'<p>'+esc(k.subject)+' · '+date(k.updated)+' · '+(k.provider_at?'Provider verified':'Awaiting provider')+'</p>'+(k.status==='Under Review'?form('kycDecision','<input type="hidden" name="id" value="'+esc(k.subject)+'"><input type="hidden" name="role" value="'+k.role+'">'+select('status',k.provider_at?['Verified','Rejected']:['Rejected'],'Rejected')+field('Decision reason · visible on rejection','reason'),'Save decision'):'')+'</article>').join(''))
 $('#kycSearch').oninput=e=>$$('[data-review]').forEach(x=>x.hidden=!x.innerText.toLowerCase().includes(e.target.value.toLowerCase()))
}
async function declareFile(file){
 const bytes=await file.arrayBuffer()
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 let pages=1
 if(new TextDecoder().decode(bytes.slice(0,5))==='%PDF-'){
 if(!window.PDFLib)await new Promise((ok,fail)=>{const el=document.createElement('script');el.src='/pdf-lib.js';el.onload=ok;el.onerror=fail;document.head.append(el)})
 pages=(await window.PDFLib.PDFDocument.load(bytes)).getPageCount()
 }else{const bitmap=await createImageBitmap(file);bitmap.close()}
 const meta=await api('declare',{shop:selected.id,size:file.size,pages,sha})
 heldFiles.set(meta.id,file)
 return meta
}
async function sendHeld(id){
 const o=data.orders.find(x=>x.id===id)
 for(const g of o.groups.filter(x=>x.waiting))for(const f of g.files){
 const file=heldFiles.get(f.id);if(!file||!f.pending)continue
 const r=await fetch('/api/upload',{method:'POST',headers:{'X-InkOra':'1','X-InkOra-Shop':o.shop,'X-InkOra-Grant':f.id},body:file})
 if(!r.ok)throw Error((await r.json()).error)
 heldFiles.delete(f.id)
 }
 await sync();render()
}
function uploadNotice(o){
 if(!o.uploadUntil||!o.groups.some(g=>g.waiting))return ''
 return '<p>Upload by '+date(o.uploadUntil)+'. Re-select original files if you refreshed.</p>'+o.groups.filter(g=>g.waiting).map(g=>g.files.filter(f=>f.pending&&!heldFiles.has(f.id)).map(f=>'<label>'+esc(g.name)+'<input type="file" data-retry="'+esc(f.id)+'"></label>').join('')).join('')+btn('sendHeld:'+o.id,'Upload remaining files','dark')
}
