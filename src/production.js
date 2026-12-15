let orderChannel='Online',proofUrl
function agentPanel(compact){
 const a=data.agent
 if(!a)return ''
 const label=a.online?'Connected':a.paused?'Paused':'Offline'
 const cap=data.entitlements?.entitlements?.effectiveMaxAgents
 const capLabel=cap===null?'Unlimited':(cap??1)
 const isOwner=data.shopRole!=='employee'
 const jobs=a.jobs.map(j=>'<div class="order stack">'+row('#'+esc(j.id)+' · '+esc(data.shop.printers[j.printer]?.name),status(j.stage,j.stage!=='Review'))+(j.stage==='Review'?'<p>'+esc(j.reason)+'</p>'+btn('resolvePrint:'+j.id+':'+j.index,'Check output'):'')+'</div>').join('')
 const dlBar=`<div class="actions"><a class="outline" download="InkoraSetup.exe" href="/download/InkoraSetup.exe">${icon('Download',16)} Windows setup · unsigned pilot</a>${link('/download','Install guide','plain')}</div>`
 const codeBanner=lastPairCode&&lastPairCode.expires>Date.now()?`<div class="order stack"><div class="code"><strong>${esc(lastPairCode.code)}</strong></div><small>Single-use pairing code (5 min expiry) · ${btn('copyPairCode','Copy code')}</small></div>`:''
 return box('InkOra Agent',row(icon('Monitor',21)+' Windows ('+(a.devices||[]).length+' / '+capLabel+' PCs)',status(a.paired?label:'Not paired',a.online))+
 dlBar+
 (a.devices||[]).map(d=>row(esc(d.pc||d.kind||'PC')+' · '+esc(d.device)+' · '+(d.online?'Online':'Offline')+' · '+esc(d.version||'—')+' · '+(d.local?.length??'?')+' printers'+(d.online?(d.local||[]).filter(q=>!['Busy','Unknown'].includes(q.status)).map(q=>status(esc(q.name)+' · '+esc(q.status),false)).join(''):''),isOwner?btn('removePC:'+d.device,'Disconnect','outline'):status('Connected'))).join('')+
 (a.device?row(esc(a.kind||'Windows')+' · '+esc(a.device),esc(a.version||'Pending'))+row('Last seen',a.lastSeen?date(a.lastSeen):'Waiting')+row('Printer slots configured',data.shop.printers.length):'')+
 (a.paired?row(a.physical?'Windows print queue':'Demo · No paper used',a.count+' groups processed'):'<p>Download and open InkoraSetup.exe on your shop PC, then enter a pairing code.</p>')+codeBanner+jobs+
 (compact?btn('tab:14','Device setup'):'<div class="actions">'+(isOwner?btn('agentCode',a.paired?'Pair another PC':'Get pairing code','dark',a.jobs.length?'disabled':''):'')+(isOwner&&a.paired?btn('agentOff','Disconnect','outline',a.jobs.length?'disabled':''):'')+(data.shop.printers?.length?btn('testPage:0','Test page (consent)','outline'):'')+'</div>')+
 (a.paired?'<small>Only paired agents within your plan cap can process the shop queue. New orders pause if all agents go offline.</small>':''))
}
function sheetSvgPreview(g,i){
 const l=g.layout||{},fit=l.fit||'Fit',scale=Number(l.scale??100),rot=Number(l.rotation||0),align=l.align||'center',nup=Number(l.nup||1),order=l.nupOrder||'side_by_side',margin=Number(l.margin??5),ox=Number(l.offsetX||0),oy=Number(l.offsetY||0)
 const land=g.orientation==='Landscape',vw=land?150:110,vh=land?110:150,pad=Math.max(4,margin*0.4)
 const totalPages=g.files.reduce((a,f)=>a+count(f.range,f.pages),0)||1,pg=Math.max(1,Math.min(totalPages,Number(g.previewPage||1)))
 const clipWarn=fit==='Fill'||scale>100||['left','right','top','bottom'].some(k=>Number(l[k]||0)>0)||Math.abs(ox)>15||Math.abs(oy)>15
 const slots=nup===1?[[pad,pad,vw-2*pad,vh-2*pad]]:nup===2?(order==='stacked'?[[pad,pad,vw-2*pad,(vh-3*pad)/2],[pad,vh/2+pad/2,vw-2*pad,(vh-3*pad)/2]]:[[pad,pad,(vw-3*pad)/2,vh-2*pad],[vw/2+pad/2,pad,(vw-3*pad)/2,vh-2*pad]]):[[pad,pad,(vw-3*pad)/2,(vh-3*pad)/2],[vw/2+pad/2,pad,(vw-3*pad)/2,(vh-3*pad)/2],[pad,vh/2+pad/2,(vw-3*pad)/2,(vh-3*pad)/2],[vw/2+pad/2,vh/2+pad/2,(vw-3*pad)/2,(vh-3*pad)/2]]
 const rects=slots.map(([sx,sy,sw,sh],idx)=>{
  const pageNum=pg+idx
  if(pageNum>totalPages)return ""
  const pw=Math.min(sw,Math.max(10,sw*(fit==='Actual size'?0.65:fit==='Fill'?1.15:0.85)*(scale/100)))
  const ph=Math.min(sh,Math.max(10,sh*(fit==='Actual size'?0.65:fit==='Fill'?1.15:0.85)*(scale/100)))
  const dx=(['left','tl','bl'].includes(align)?sx:['right','tr','br'].includes(align)?sx+sw-pw:sx+(sw-pw)/2)+ox*sw/200
  const dy=(align.startsWith('t')||align==='top'?sy:align.startsWith('b')||align==='bottom'?sy+sh-ph:sy+(sh-ph)/2)+oy*sh/200
  return `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="none" stroke="#9cb5c9" stroke-dasharray="2 2"/>`+
   (clipWarn?`<rect x="${Math.max(0,dx-2)}" y="${Math.max(0,dy-2)}" width="${Math.min(vw,pw+4)}" height="${Math.min(vh,ph+4)}" fill="#ff479622"/>`:'')+
   `<rect x="${dx}" y="${dy}" width="${pw}" height="${ph}" rx="2" fill="#e6f9ff" stroke="#008fae" stroke-width="1.4"/><text x="${dx+pw/2}" y="${dy+ph/2+4}" text-anchor="middle" font-size="10" fill="#054859">P${pageNum}</text>`
 }).join('')
 return `<div class="sheetPreviewBox"><svg data-sheet-drag="${i}" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" style="touch-action:none;cursor:move" aria-label="Sheet layout preview">${`<rect width="${vw}" height="${vh}" rx="4" fill="#fff" stroke="#16191d" stroke-width="1.5"/>`+rects}</svg><div><strong>Page ${pg} of ${totalPages}</strong> · <small>${tr(g.orientation||'Portrait')} · ${esc(fit)} · ${scale}% · ${rot}° · ${nup}-up (${esc(align)})</small><div class="actions" style="margin:6px 0">${btn('previewPageStep:'+i+':-1','◀ Pg','outline',pg<=1?'disabled':'')}${btn('previewPageStep:'+i+':1','Pg ▶','outline',pg>=totalPages?'disabled':'')}${btn('nudgeLayout:'+i+':-10:0','←','outline','aria-label="Nudge left"')}${btn('nudgeLayout:'+i+':0:-10','↑','outline','aria-label="Nudge up"')}${btn('nudgeLayout:'+i+':0:10','↓','outline','aria-label="Nudge down"')}${btn('nudgeLayout:'+i+':10:0','→','outline','aria-label="Nudge right"')}</div><small>${tr('Copies')} (${g.copies}×) repeats each sheet; N-up packs distinct pages per sheet.</small></div></div>`
}
function layoutChoices(g,i){
 if(!data.layoutVersion)return ''
 const v=g.layout||{},fit=v.fit||'Fit',scale=Number(v.scale??100),align=v.align||'center',nup=Number(v.nup||1),order=v.nupOrder||'side_by_side',rot=Number(v.rotation||0)
 const needsAck=fit==='Fill'||scale>100||['left','right','top','bottom'].some(k=>Number(v[k]||0)>0)||Math.abs(Number(v.offsetX||0))>15||Math.abs(Number(v.offsetY||0))>15
 const slider=(k,title,min,max,def,unit)=>'<label><span>'+tr(title)+'<output>'+esc(v[k]??def)+unit+'</output></span><input type="range" min="'+min+'" max="'+max+'" value="'+esc(v[k]??def)+'" data-layout="'+k+'" data-unit="'+unit+'"></label>'
 return `<details class="layoutEdit" ${g.layout?'open':''}><summary>${icon('SlidersHorizontal')} ${tr('Fit, resize & crop')}</summary>
 ${sheetSvgPreview(g,i)}
 <div class="tileGroup"><small>Fit &amp; zoom (${scale}% · drag preview or use arrows to position)</small><div class="actions">${['Fit','Fill','Actual size'].map(f=>btn('setLayoutProp:'+i+':fit:'+f,tr(f),fit===f?'dark':'outline')).join('')}${btn('scaleStep:'+i+':-10','−10%','outline')}${btn('scaleStep:'+i+':10','+10%','outline')}</div></div>
 <div class="tileGroup"><small>Pages per sheet (N-up)</small><div class="actions">${[1,2,4].map(n=>btn('setLayoutProp:'+i+':nup:'+n,n+'-up',nup===n?'dark':'outline')).join('')}${nup===2?btn('setLayoutProp:'+i+':nupOrder:side_by_side',tr('Side-by-side'),order==='side_by_side'?'dark':'outline')+btn('setLayoutProp:'+i+':nupOrder:stacked',tr('Stacked'),order==='stacked'?'dark':'outline'):''}</div></div>
 <div class="tileGroup"><small>Align &amp; rotate</small><div class="actions">${['top','center','bottom','left','right'].map(a=>btn('setLayoutProp:'+i+':align:'+a,a,align===a?'dark':'outline')).join('')}${[0,90,180,270].map(r=>btn('setLayoutProp:'+i+':rotation:'+r,r+'°',rot===r?'dark':'outline')).join('')}</div></div>
 <div class="two">${slider('margin','Margin',0,35,5,' mm')}${['left','right','top','bottom'].map(k=>slider(k,'Crop '+k,0,45,0,'%')).join('')}</div>
 ${needsAck?`<div class="saBanner"><label class="check"><input type="checkbox" ${g.layoutAck?'checked':''} data-layout-ack="${i}"><span>Confirm: Fill, scale &gt;100%, pan, or crop may trim edge content.</span></label></div>`:''}
 <div class="actions">${g.files.length?btn('proof:'+i+':0',icon('Eye')+' Preview actual sheet','dark'):''}${btn('undoLayout:'+i,'Undo','outline',g.layoutHistory?.length?'':'disabled')}${groups.length>1?btn('applyLayoutAll:'+i,'Apply to all groups','outline'):''}${btn('resetLayout:'+i,'Reset')}</div></details>`
}
function whatsappPanel(s){
 const wa=waStatusCache?.shopId===s.id?waStatusCache:null,isOwner=data.shopRole!=='employee'
 const lastSync=wa?.inboundEvents?.[0]?.created_at
 return box('WhatsApp Business Cloud API',`<p><small>Official Meta WhatsApp Business Platform onboarding only. Print orders arriving via WhatsApp share this shop's single print queue and require verified online payment only (zero cash, no assumed free message quota).</small></p>
 ${row('Connection status',status(wa?.status||(s.whatsapp?.connected?'Connected':'Disconnected'),!!(wa?.connected||s.whatsapp?.connected)))}
 ${lastSync?row('Last webhook sync',date(lastSync)):''}
 ${(wa?.waUrl||s.whatsapp?.waUrl)?row('Public WhatsApp link',`<a href="${esc(wa?.waUrl||s.whatsapp.waUrl)}" target="_blank">${esc(wa?.waUrl||s.whatsapp.waUrl)}</a>`)+`<div class="row"><span>WhatsApp QR</span><img alt="WhatsApp QR" width="96" height="96" src="/qr?shop=${esc(s.id)}&wa=1"></div>`:''}
 ${wa?.errorReason?`<div class="saBanner"><strong>Provider notice:</strong> ${esc(wa.errorReason)}</div>`:''}
 ${isOwner?form('connectWhatsappForm',field('Meta WABA ID','wabaId',wa?.wabaId||'','required minlength="4"')+field('Phone Number ID','phoneNumberId',wa?.phoneNumberId||'','required minlength="4"')+field('Business WhatsApp Number','businessNumber',wa?.businessNumber||'','required placeholder="+919876543210"'),wa?.connected?'Reconnect / Update':'Connect WhatsApp'):'<p>Only the shop owner can configure WhatsApp onboarding.</p>'}
 ${isOwner&&wa?.connected?`<div class="actions">${btn('waDisconnect','Disconnect WhatsApp','outline')}</div>`:''}
 ${wa?`<h3>Recent WhatsApp inbound &amp; outbound diagnostics</h3><p><small>${esc(wa.billingNote||'')}</small></p><div class="saTableWrap"><table class="saTable"><thead><tr><th>Direction</th><th>Type</th><th>Status</th><th>Detail / Cost note</th></tr></thead><tbody>
 ${(wa.inboundEvents||[]).slice(0,5).map(e=>`<tr><td>Inbound</td><td>${esc(e.msg_type)}</td><td>${esc(e.status)}</td><td><small>${esc(e.provider_message_id)}</small></td></tr>`).join('')}
 ${(wa.outboundAudit||[]).slice(0,5).map(e=>`<tr><td>Outbound</td><td>${esc(e.msg_type)}</td><td>${esc(e.status)}</td><td><small>${esc(e.error_reason||e.cost_note)}</small></td></tr>`).join('')||(!wa.inboundEvents?.length?'<tr><td colspan="4">No WhatsApp events yet.</td></tr>':'')}
 </tbody></table></div>`:''}`)
}
function layoutText(g){
 const l=g.layout
 if(!l)return ''
 const crop=['left','right','top','bottom'].filter(k=>Number(l[k])).map(k=>k+' '+l[k]+'%').join(', ')
 return ' · '+esc(l.fit||'Fit')+' '+esc(l.scale??100)+'% · '+esc(l.nup||1)+'-up · '+esc(l.align||'center')+' · '+esc(l.margin??5)+' mm'+(+l.rotation?' · '+esc(l.rotation)+'°':'')+(crop?' · '+esc(crop):'')
}
async function openProof(g,f){
 const r=await fetch('/api/proof',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({id:f.id,range:f.range,orientation:g.orientation,layout:g.layout})})
 if(!r.ok)throw Error((await r.json()).error)
 if(proofUrl)URL.revokeObjectURL(proofUrl)
 proofUrl=URL.createObjectURL(await r.blob())
 modal('A4 layout preview','<p>First selected sheet · Original colours</p><iframe title="A4 preview" src="'+proofUrl+'#view=Fit"></iframe><a class="outline" download="InkOra-proof.pdf" href="'+proofUrl+'">Download proof</a>')
 dialog.addEventListener('close',()=>{URL.revokeObjectURL(proofUrl);proofUrl=null},{once:true})
}
function reviewDetails(){
 return box('Print options','<div class="row">'+status('A4')+btn('checkoutStep:options',icon('ChevronLeft')+' Edit settings','outline')+'</div>'+summaryCards({groups}))+box('Collection',orderPreferences())
}
function channelOrders(s,list){
 const offline=s.offline||[],events=data.offlineEvents||[]
 const nav='<div class="toggle sources">'+['Online','Walk-in'].map((c,i)=>btn('channel:'+c,tr(c)+' · '+(i?offline.length+events.length:list.length),c===orderChannel?'activeView':'')).join('')+'</div>'
 const eventsHtml=events.map(ev=>`<div class="order stack">${row(date(ev.observed_at)+' · '+ev.pages+'p ('+ev.confidence+')',status(ev.status,ev.status==='Paid'))}${row('Proposed / Paid',money(ev.paid_paise??ev.proposed_paise)+(ev.payment_method?' · '+esc(ev.payment_method)+' (manual, unverified)':''))}${ev.status!=='Paid'?'<div class="actions">'+btn('markOffCash:'+ev.id,'Confirm Cash')+btn('markOffUpi:'+ev.id,'Confirm UPI')+'</div>':''}</div>`).join('')
 return nav+(orderChannel==='Online'?orderExplorer(list):box('Walk-in & offline sales',`<p>Detected offline activity is not marked paid until confirmed at the counter. Offline UPI is manually reported, not gateway verified.</p><div class="actions">${btn('walk',icon('Plus')+' Simulate walk-in','dark')}</div>${form('addOfflineEvent','<div class="two">'+field('Pages','pages','4','type="number" min="1" required')+field('Copies','copies','1','type="number" min="1" required')+select('mode',['B&W','Colour','Unknown'],'B&W')+'</div>','Log detected offline print')}${eventsHtml}${offline.length?[...offline].sort((a,b)=>b.time-a.time).map(w=>'<div class="order stack">'+row(date(w.time),money(w.amount))+row(w.color?'Colour':'B&W',w.pages+' '+tr('pages'))+'</div>').join(''):(!eventsHtml?'<p>No walk-in jobs recorded.</p>':'')}`))
}
function financeCards(s,list){
 const sum=rows=>rows.reduce((v,o)=>v+o.amount,0)
 return '<section class="finance">'+[['Online sales',sum(list.filter(o=>o.paid&&o.status!=='Refunded'))],['Walk-in estimate',sum(s.offline||[])],['Refunds',sum(list.filter(o=>o.status==='Refunded'))]].map(([k,n])=>'<article><small>'+tr(k)+'</small><strong>'+money(n)+'</strong></article>').join('')+'</section>'+btn('tab:15',icon('Wallet')+' KYC & payouts')
}
function payoutPanel(s,list){
 const isOwner=data.shopRole!=='employee',k=ownerKycCache?.shopId===s.id?ownerKycCache:(data.overview?.kyc||null)
 const kStatus=k?.status||'NotStarted'
 const wList=data.withdrawals||[]
 return box('Merchant KYC & Razorpay Route Onboarding',
  `<div class="saKpis">
   <div class="saKpi"><small>Verification state (rev ${k?.revision||1})</small><strong>${esc(kStatus)}</strong></div>
   <div class="saKpi"><small>Online payments collection</small><strong>${k?.onlinePaymentsReady?'Enabled':'Disabled (KYC/Route pending)'}</strong></div>
   <div class="saKpi"><small>Settlement payout capability</small><strong>${k?.settlementReady?'Active':'Suspended / Pending'}</strong></div>
  </div>
  ${k?.maskedPan||k?.maskedBankAccount?row('Masked tax & bank on file',`${esc(k.maskedPan||'—')} · ${esc(k.maskedBankAccount||'—')} (${esc(k.ifsc||'—')})`):''}
  ${k?.providerAccountId?row('Linked Route account ID',esc(k.providerAccountId)):''}
  ${(k?.requiredActions||[]).length?`<div class="saBanner"><strong>Required actions:</strong> ${k.requiredActions.map(esc).join(', ')}</div>`:''}
  ${isOwner?form('ownerKycForm',
   select('entityType',['proprietorship','individual','partnership','company','llp'],k?.entityType||'proprietorship')+
   field('Legal business / proprietor name','legalName',k?.legalName||s.name,'required minlength="2"')+
   field('Display business name','businessName',k?.businessName||s.name,'required minlength="2"')+
   field('Business PAN (optional at draft)','pan','','maxlength="10" placeholder="ABCDE1234F"')+
   field('Bank account number (changing suspends settlement pending re-check)','bankAccount','','minlength="6" maxlength="24" placeholder="1234567890"')+
   field('IFSC code','ifsc',k?.ifsc||'','maxlength="11" placeholder="HDFC0001234"')+
   '<label class="check"><input type="checkbox" name="consentAccepted" value="true" checked required><span>I authorize InkOra to submit merchant details for provider Route onboarding and bank verification.</span></label>',
   'Save / Submit KYC Profile'
  ):'<p>Only the verified shop owner can edit KYC or payout bank details.</p>'}`)+
 box('Settlements & fee schedule',row('Online merchant fee (pending approval)','4% of online print subtotal')+row('Offline walk-in platform fee','0% (Walk-ins belong 100% to shop)')+row('Gateway & Route provider fees','Reconciled separately (est. 2%+GST / 0.25%+GST)')+'<p>Updating bank details suspends settlements until re-verified by the payment provider.</p>'+
 (isOwner?form('reqWithdraw',field('Withdrawal amount (₹)','rupees','100','type="number" min="1" step="1" required')+field('Note / reason','reason','Counter settlement','required'),'Request settlement release'):'')+
 wList.map(w=>row(date(w.created_at)+' · '+money(w.amount_paise),status(w.status,w.status==='Completed'))).join('')+
 btn('tab:4','View payments'))
}
function deviceSetup(){
 return box('Printer connection','<div class="deviceIntro">'+(data.layoutVersion?'<img src="/printer.webp" alt="">':'')+'<div class="stack">'+row('Windows IPP detection',status('Off',false))+row('Automatic printing',status('Off',false))+'<p>Install your IPP printer in Windows. This preview only uses simulated printers. No print jobs are sent to your device.</p>'+btn('detect','Detect installed printers','outline','disabled')+'</div></div>')
}
