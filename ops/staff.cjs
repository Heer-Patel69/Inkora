const crypto=require('node:crypto')
const digest=v=>crypto.createHash('sha256').update(v).digest('hex')
const allowed=v=>typeof v==='string'&&digest(v.trim().toLowerCase())==='67a2e07bccdd9d770b028fd783fd0dc4d6efcc1dcea538fffeed54867b1c0f2d'
const sessions=new Map()
let nextMail=0
const escapeHtml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function campaign(b,fail){
 const {subject,message,label,url}=b
 if(![subject,message,label,url].every(v=>typeof v==='string'&&v.trim())||subject.length>100||/[\r\n]/.test(subject)||message.length>2500||label.length>40||!/^https:\/\/printflix\.(?:in|pages\.dev)\/[a-z0-9/-]*$/i.test(url))fail(400,'Check your message and use a PrintFlix page URL.')
 return '<div style="font:16px/1.6 Arial;color:#10141b;max-width:560px;padding:28px;margin:auto;border-top:8px solid #00c7ef"><strong style="font-size:26px">Print<span style="color:#ce166b">Flix</span></strong><h2>'+escapeHtml(subject)+'</h2><p>'+escapeHtml(message).replaceAll('\n','<br>')+'</p><a style="display:inline-block;color:white;background:#10141b;padding:12px 20px;border-radius:12px" href="'+url+'">'+escapeHtml(label)+'</a><p>PrintFlix · <a href="{{ unsubscribe }}">Unsubscribe</a></p></div>'
}
exports.staff=async({p,b,api,req,res,fail,send,secret})=>{
 if(!secret||!req.headers.origin)fail(403,'Request denied.')
 const now=Date.now(),name='__Host-pfstaff'
 for(const [k,v] of sessions)if(v.until<=now)sessions.delete(k)
 const id=digest(req.headers.cookie?.match(/(?:^|;\s*)__Host-pfstaff=([a-f0-9]{64})(?:;|$)/)?.[1]||'')
 const current=sessions.get(id)
 function issue(data,seconds){
  const value=crypto.randomBytes(32).toString('hex')
  sessions.delete(id)
  if(seconds)sessions.set(digest(value),{...data,until:Date.now()+seconds*1000})
  res.setHeader('Set-Cookie',name+'='+(seconds?value:'')+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds)
 }
 const post=(path,body={},token)=>api(path,{method:'POST',body,token})
 const verify=async token=>{
  if(!token)fail(401,'Sign in required.')
  const user=await api('/auth/v1/user',{token})
  if(!user.email_confirmed_at||!allowed(user.email)||await post('/rest/v1/rpc/pf_staff_verified',{},token)!==true)fail(403,'Verification required.')
 }
 if(p==='/api/staffStart'){
  if(allowed(b.email)){
   if(now<nextMail)fail(429,'Please wait a minute before requesting another code.')
   nextMail=now+60000
   const email=b.email.trim().toLowerCase()
   await post('/auth/v1/otp',{email,create_user:true})
   for(const [k,v] of sessions)if(v.email)sessions.delete(k)
   issue({email,tries:0},300)
  }
  return send({})
 }
 if(p==='/api/staffEnd'){
  issue({},0)
  if(current?.token)await post('/auth/v1/logout?scope=local',{},current.token).catch(()=>{})
  return send({})
 }
 if(p==='/api/staffVerify'){
  if(!current?.email||current.tries>=5||current.busy||!/^\d{6,10}$/.test(b.code))fail(401,'Request a new code in this browser.')
  current.busy=true
  current.tries++
  try{
   const result=await post('/auth/v1/verify',{email:current.email,token:b.code,type:'email'})
   await verify(result.access_token)
   if(current!==sessions.get(id)||Date.now()>=current.until)fail(401,'Expired.')
   issue({token:result.access_token},890)
   return send({})
  }catch{fail(401,'Code invalid or expired.')}finally{current.busy=false}
 }
 const token=current?.token
 await verify(token)
 const lists=['All','Shops','Partners','Delivery','Wholesale'].map(label=>({label,list:Number(process.env['PRINTFLIX_BREVO_LIST'+(label==='All'?'':'_'+label.toUpperCase())])})).map(x=>({...x,enabled:!!process.env.BREVO_API_KEY&&Number.isSafeInteger(x.list)&&x.list>0}))
 if(p==='/api/staffProduct'){
  if(!['yes','no'].includes(b.visible)||!/^\d{1,7}(?:\.\d{1,2})?$/.test(b.price)||!b.title?.trim()||!b.unit?.trim())fail(400,'Check the name, unit and price.')
  await post('/rest/v1/rpc/pf_staff_product',{item:b.id||null,title_text:b.title,pack:b.unit,paise:Math.round(Number(b.price)*100),show_item:b.visible==='yes'},token)
  return send({saved:true})
 }
 if(p==='/api/staffDelivery'){
  if(!process.env.BREVO_API_KEY)fail(503,'Campaign reporting is not connected.')
  const r=await fetch('https://api.brevo.com/v3/emailCampaigns?limit=30&sort=desc&statistics=globalStats',{headers:{'api-key':process.env.BREVO_API_KEY},signal:AbortSignal.timeout(10000)})
  if(!r.ok)fail(502,'Campaign reporting unavailable.')
  return send({campaigns:(await r.json()).campaigns?.filter(c=>c.name?.startsWith('PrintFlix ')).map(c=>({subject:c.subject,status:c.status,sent:c.statistics?.globalStats?.sent,delivered:c.statistics?.globalStats?.delivered}))||[]})
 }
 if(p==='/api/staffControls')return send(await post('/rest/v1/rpc/pf_staff_controls',{},token))
 if(p==='/api/staffSetControl')return send(await post('/rest/v1/rpc/pf_staff_set_control',{p_scope:b.scope,p_feature:b.feature,p_enabled:b.enabled==='yes'},token))
 const table='/rest/v1/pf_partner_applications'
 if(p==='/api/staffDraft'){
  if(typeof b.subject!=='string'||!b.subject.trim()||b.subject.length>160||typeof b.body!=='string'||!b.body.trim()||b.body.length>8000||b.effective&&!/^\d{4}-\d{2}-\d{2}$/.test(b.effective))fail(400,'Check draft fields.')
  await post('/rest/v1/rpc/pf_compliance_draft',{subject_name:b.subject,content:b.body,effective:b.effective||null},token)
  return send({})
 }
 if(p==='/api/staffContactReview'){
  if(!/^[0-9a-f-]{36}$/.test(b.id)||!['In review','Closed','New'].includes(b.status))fail(400,'Check request.')
  if(!await post('/rest/v1/rpc/pf_review_contact',{request_id:b.id,next_status:b.status},token))fail(404,'Request unavailable.')
  return send({})
 }
 if(p==='/api/staffView')return send({requests:await api('/rest/v1/pf_contact_requests?select=id,name,email,category,message,status,consent_version,created_at&order=created_at.desc&limit=100',{token}),history:await api('/rest/v1/pf_compliance_history?select=kind,subject,body,proposed_effective_date,created_at&order=created_at.desc&limit=100',{token}),applications:await api(table+'?select=id,name,email,city,created_at,status&order=created_at.desc&limit=100',{token}),until:current.until,sending:lists.some(x=>x.enabled),audiences:lists.map(({label,enabled})=>({label,enabled}))})
 if(p==='/api/staffReview'&&/^[0-9a-f-]{36}$/.test(b.id)&&['Shortlisted','Declined'].includes(b.status)){
  const rows=await api(table+'?id=eq.'+b.id+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},token,body:{status:b.status}})
  if(!rows.length)fail(404,'Application unavailable.')
  return send({})
 }
 if(p==='/api/staffPreview'){
  const html=campaign(b,fail)
  const audience=lists.find(x=>x.label===(b.audience||'All'))
  if(!audience)fail(400,'Unknown audience.')
  current.draft={html,subject:b.subject,...audience,ref:crypto.randomUUID()}
  return send({html,audience:audience.label,ref:current.draft.ref,enabled:audience.enabled})
 }
 if(p==='/api/staffSend'&&current.draft&&b.confirm==='yes'){
  const {list,ref,label}=current.draft,key=process.env.BREVO_API_KEY
  if(b.ref!==ref||!lists.some(x=>x.label===label&&x.enabled&&x.list===list))fail(400,'Preview the selected audience again.')
  if(!key||!(Number.isSafeInteger(list)&&list>0))fail(503,'Connect an opted-in PrintFlix list first.')
  const {subject,html}=current.draft
  delete current.draft
  const call=async(path,body)=>{
   const r=await fetch('https://api.brevo.com/v3/emailCampaigns'+path,{method:'POST',headers:{'api-key':key,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
   if(!r.ok)fail(502,'Check the campaign status in Brevo before retrying.')
   return r
  }
  const {id}=await (await call('',{name:'PrintFlix '+now,sender:{name:'PrintFlix',email:'printflix1036@gmail.com'},subject,htmlContent:html,recipients:{listIds:[list]}})).json()
  if(!Number.isSafeInteger(id))fail(502,'Check Brevo campaigns.')
  await call('/'+id+'/sendNow',{})
  return send({id})
 }
 fail(404,'Unavailable.')
}
