let orderChannel='Online',proofUrl
function agentPanel(compact){
 const a=data.agent
 if(!a)return ''
 const label=a.online?'Connected':a.paused?'Paused':'Offline'
 const jobs=a.jobs.map(j=>'<div class="order stack">'+row('#'+esc(j.id)+' · '+esc(data.shop.printers[j.printer]?.name),status(j.stage,j.stage!=='Review'))+(j.stage==='Review'?'<p>'+esc(j.reason)+'</p>'+btn('resolvePrint:'+j.id+':'+j.index,'Check output'):'')+'</div>').join('')
 return box('InkOra Agent',row(icon('Monitor',21)+' Windows',status(a.paired?label:'Not paired',a.online))+
 (compact?'':'<a class="outline" download href="/download/InkOraSetup.exe">Download Windows setup · unsigned pilot</a>')+
 (a.devices||[]).map(d=>row(esc(d.kind||'PC')+' · '+esc(d.device),btn('removePC:'+d.device,'Disconnect','outline'))).join('')+
 (a.device?row(esc(a.kind||'Windows')+' · '+esc(a.device),esc(a.version||'Pending'))+row('Last seen',a.lastSeen?date(a.lastSeen):'Waiting')+row('Printer slots configured',data.shop.printers.length):'')+
 (a.paired?row(a.physical?'Windows print queue':'Demo · No paper used',a.count+' groups processed'):'<p>Open InkOraAgent.exe on your shop PC, then pair it using the tray menu.</p>')+jobs+
 (compact?btn('tab:14','Device setup'):'<div class="actions">'+btn('agentCode',a.paired?'Pair another PC':'Get pairing code','dark',a.jobs.length?'disabled':'')+(a.paired?btn('agentOff','Disconnect','outline',a.jobs.length?'disabled':''):'')+'</div>')+
 (a.paired?'<small>Only this agent can process the shop queue. New orders pause if the agent stops responding.</small>':''))
}
function layoutChoices(g,i){
 if(!data.layoutVersion)return ''
 const v=g.layout||{}
 const slider=(k,title,min,max,def,unit)=>'<label><span>'+tr(title)+'<output>'+esc(v[k]??def)+unit+'</output></span><input type="range" min="'+min+'" max="'+max+'" value="'+esc(v[k]??def)+'" data-layout="'+k+'" data-unit="'+unit+'"></label>'
 return `<details class="layoutEdit" ${g.layout?'open':''}><summary>${icon('SlidersHorizontal')} Fit, resize & crop</summary>
 <div class="two"><label>Page fit${select('Fit',['Fit','Fill','Actual size'],v.fit||'Fit','data-layout="fit"')}</label>
 <label>Clockwise rotation${select('Degrees',['0','90','180','270'],String(v.rotation||0),'data-layout="rotation"')}</label>
 ${slider('scale','Scale',25,200,100,'%')}${slider('margin','Margin',0,35,5,' mm')}
 ${['left','right','top','bottom'].map(k=>slider(k,'Crop '+k,0,45,0,'%')).join('')}</div>
 <small>Applies to this group. Fill and larger scales can trim content. Actual size uses one point per image pixel. Cropping hides content and does not redact it.</small>
 <div class="actions">${g.files.length?btn('proof:'+i+':0',icon('Eye')+' Preview first page','dark'):''}${btn('resetLayout:'+i,'Reset')}</div></details>`
}
function layoutText(g){
 const l=g.layout
 if(!l)return ''
 const crop=['left','right','top','bottom'].filter(k=>Number(l[k])).map(k=>k+' '+l[k]+'%').join(', ')
 return ' · '+esc(l.fit||'Fit')+' '+esc(l.scale??100)+'% · '+esc(l.margin??5)+' mm'+(+l.rotation?' · '+esc(l.rotation)+'°':'')+(crop?' · '+esc(crop):'')
}
async function openProof(g,f){
 const r=await fetch('/api/proof',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({id:f.id,range:f.range,orientation:g.orientation,layout:g.layout})})
 if(!r.ok)throw Error((await r.json()).error)
 if(proofUrl)URL.revokeObjectURL(proofUrl)
 proofUrl=URL.createObjectURL(await r.blob())
 modal('A4 layout preview','<p>First selected page · Original colours</p><iframe title="A4 preview" src="'+proofUrl+'#view=Fit"></iframe><a class="outline" download="InkOra-proof.pdf" href="'+proofUrl+'">Download proof</a>')
 dialog.addEventListener('close',()=>{URL.revokeObjectURL(proofUrl);proofUrl=null},{once:true})
}
function reviewDetails(){
 return box('Print options','<div class="row">'+status('A4')+btn('checkoutStep:options',icon('ChevronLeft')+' Edit settings','outline')+'</div>'+summaryCards({groups}))+box('Collection',orderPreferences())
}
function channelOrders(s,list){
 const offline=s.offline||[]
 const nav='<div class="toggle sources">'+['Online','Walk-in'].map((c,i)=>btn('channel:'+c,tr(c)+' · '+(i?offline:list).length,c===orderChannel?'activeView':'')).join('')+'</div>'
 return nav+(orderChannel==='Online'?orderExplorer(list):box('Walk-in orders',btn('walk',icon('Plus')+' Simulate walk-in','dark')+(offline.length?[...offline].sort((a,b)=>b.time-a.time).map(w=>'<div class="order stack">'+row(date(w.time),money(w.amount))+row(w.color?'Colour':'B&W',w.pages+' '+tr('pages'))+'</div>').join(''):'<p>No walk-in jobs recorded.</p>')))
}
function financeCards(s,list){
 const sum=rows=>rows.reduce((v,o)=>v+o.amount,0)
 return '<section class="finance">'+[['Online sales',sum(list.filter(o=>o.paid&&o.status!=='Refunded'))],['Walk-in estimate',sum(s.offline||[])],['Refunds',sum(list.filter(o=>o.status==='Refunded'))]].map(([k,n])=>'<article><small>'+tr(k)+'</small><strong>'+money(n)+'</strong></article>').join('')+'</section>'+btn('tab:15',icon('Wallet')+' KYC & payouts')
}
function payoutPanel(s,list){
 const flags=s.readiness||{}
 const items=[['business','Business details ready'],['identity','Identity proof ready'],['bank','Bank account proof ready']]
 return box('Merchant KYC',row('Razorpay Route',status('Off',false))+'<p>Prepare these items for onboarding. Tick only what you have ready. No identity or bank information is collected here.</p>'+form('readiness',items.map(([k,t])=>'<label class="check"><input type="checkbox" name="'+k+'" '+(flags[k]?'checked':'')+'>'+t+'</label>').join('')+'<small>Local checklist only. Verification has not started.</small>','Save checklist'))+
 box('Payouts',row('Bank transfers',status('Off',false))+row('Settled',money(0))+row('Pending payout',money(0))+'<p>No bank transfers. Walk-ins are accounted for at the counter. Demo payments never enter your payout balance.</p>'+btn('payout','Request payout','dark','disabled')+btn('tab:4','View payments'))
}
function deviceSetup(){
 return box('Printer connection','<div class="deviceIntro">'+(data.layoutVersion?'<img src="/printer.webp" alt="">':'')+'<div class="stack">'+row('Windows IPP detection',status('Off',false))+row('Automatic printing',status('Off',false))+'<p>Install your IPP printer in Windows. This preview only uses simulated printers. No print jobs are sent to your device.</p>'+btn('detect','Detect installed printers','outline','disabled')+'</div></div>')
}
