let orderChannel='Online',proofUrl
function printTestHistory(a,isOwner){
 return (a.tests||[]).slice().reverse().map(t=>{
  const review=t.stage==='Review'&&isOwner
  return '<div class="order stack">'+row('Test '+esc(t.id),status(t.stage,t.stage==='Confirmed'))+
    '<strong>'+esc(t.queue)+'</strong><small>'+date(t.created)+' &middot; A4 &middot; '+(t.mark?'SmartMark S-'+esc(t.id):'Clean print')+'</small>'+
    '<p>'+esc(t.reason)+'</p>'+(review?btn('testReview:'+t.id,'Check paper output','dark'):'')+'</div>'
 }).join('')
}
function testQueue(d,q,i,canTest){
 const detail=(!d.testProtocol?'Update this PC to agent __WINDOWS_RELEASE__':!d.online?'PC offline':q.ready?'Ready for a test':q.status==='Idle'?'Refresh printer status':q.status)
 return '<div class="order stack">'+row(esc(q.name),status(detail,q.ready))+
  '<small>'+esc(q.source||'Unverified')+' &middot; Device impressions &middot; '+esc(q.impressions??'Not reported')+'<br>Ink or toner &middot; '+esc(q.ink||'Not reported')+'</small>'+
  (canTest&&q.ready?btn('testPage:'+d.device+':'+i,'Print a test page','dark'):'')+'</div>'
}
function agentPanel(compact){
 const a=data.agent
 if(!a)return ''
 const label=a.online?'Connected':a.paused?'Paused':'Offline'
 const cap=data.entitlements?.entitlements?.effectiveMaxAgents
 const capLabel=cap===null?'Unlimited':(cap??1)
 const isOwner=data.shopRole!=='employee'
 const jobs=a.jobs.map(j=>'<div class="order stack">'+row('#'+esc(j.id)+' · '+esc(data.shop.printers[j.printer]?.name),status(j.stage,j.stage!=='Review'))+(j.stage==='Review'?'<p>'+esc(j.reason)+'</p>'+btn('resolvePrint:'+j.id+':'+j.index,'Check output'):'')+'</div>').join('')
 const dlBar=`<div class="actions"><a class="outline" download="PrintFlixSetup.exe" href="/download/PrintFlixSetup.exe">${icon('Download',16)} Windows Setup</a>${link('/download','Install guide','outline')}</div>`
 const codeBanner=lastPairCode&&lastPairCode.expires>Date.now()?`<div class="order stack"><div class="code"><strong>${esc(lastPairCode.code)}</strong></div><small>Single-use pairing code (5 min) · ${btn('copyPairCode','Copy code')}</small></div>`:''
 const pcList=(a.devices||[]).map(d=>{
  const sid=String(d.device||'').slice(0,8)
  const localP=d.local||[]
  return `<div class="pcCard"><div class="row"><div><strong>${esc(d.pc||d.kind||'Shop PC')}</strong><small class="pcMeta">${sid?esc(sid)+' · ':''}v${esc(d.version||'—')} · ${(d.local?.length??0)} printers</small></div><div class="actions">${status(d.online?'Online':'Offline',d.online)}${isOwner?btn('removePC:'+d.device,'Remove','outline'):''}</div></div>${localP.length?`<div class="pcQueues">${localP.map((q,i)=>testQueue(d,q,i,!compact&&isOwner&&a.testEnabled&&data.ownerAuthenticated)).join('')}</div>`:''}</div>`
 }).join('')
 const ac=data.agentCounters
 const cntBox=ac?`<div class="saKpis" style="margin:10px 0">
  <div class="saKpi"><small>Today / Lifetime Orders</small><strong>${ac.today.ordersReceived} / ${ac.lifetime.ordersReceived}</strong><span>Online: ${ac.today.completedJobs} done · ${ac.today.failedJobs} fail</span></div>
  <div class="saKpi"><small>Pending / Printing Now</small><strong>${ac.today.pendingJobs} pending · ${ac.today.printingJobs} printing</strong><span>Sync: ${ac.lastTelemetrySyncAt?date(ac.lastTelemetrySyncAt):'Standby'}</span></div>
  <div class="saKpi"><small>Estimated sides (today / lifetime)</small><strong>${ac.today.totalPagesPrinted}p / ${ac.lifetime.totalPagesPrinted}p</strong><span>Offline observed: ${ac.lifetime.offlineObservedJobs} jobs</span></div>
  <div class="saKpi"><small>Estimated sheets (duplex &amp; N-up)</small><strong>${ac.today.physicalSheets} / ${ac.lifetime.physicalSheets}</strong><span>${esc(ac.spoolerCaveat)}</span></div>
 </div>`:''
 return box('PrintFlix Agent',row(icon('Monitor',20)+' Windows ('+(a.devices||[]).length+' / '+capLabel+' PCs)',status(a.paired?label:'Not paired',a.online))+
 dlBar+
 (!compact?'<div class="saBanner"><strong>Physical printer test</strong><p>'+(!a.testEnabled?'Local testing is disabled.':!data.ownerAuthenticated?'Sign out and sign back in with your shop password to authorize a test.':'Use an idle A4 printer with a verified IPP identity. If status is unknown, check Wi-Fi, Windows printer settings and IPP. Customer printing is paused.')+'</p></div>':'')+
 printTestHistory(a,isOwner)+pcList+
 cntBox+
 (a.device?row('Last heartbeat',a.lastSeen?date(a.lastSeen):'Waiting')+row('Configured printers',data.shop.printers.length):'')+
 (a.paired?row('Customer checkout','Paused'):'<p>Install PrintFlixSetup.exe on your counter PC, then enter the pairing code.</p>')+codeBanner+jobs+
 (compact?btn('tab:14','Device setup'):'<div class="actions">'+(isOwner?btn('agentCode',a.paired?'Generate pairing code':'Get pairing code','dark',a.jobs.length?'disabled':''):'')+(isOwner&&a.paired&&!(a.devices||[]).length?btn('agentOff','Disconnect','outline',a.jobs.length?'disabled':''):'')+'</div>')+
 (a.paired?'<small class="subtleNote">To re-pair this PC or link another counter PC, generate a pairing code and enter it in the PrintFlix Agent desktop window (Overview or Settings).</small>':''))
}
function sheetSvgPreview(g,i){
 const l=g.layout||{},fit=l.fit||'Fit',scale=Number(l.scale??100),rot=Number(l.rotation||0),align=l.align||'center',nup=Number(l.nup||1),order=l.nupOrder||'side_by_side',margin=Number(l.margin??5),ox=Number(l.offsetX||0),oy=Number(l.offsetY||0)
 const arr=l.arrangement==='REPEAT_PAGE'?'REPEAT_PAGE':'ORDER'
 const ct=Number(l.top||0),cr=Number(l.right||0),cb=Number(l.bottom||0),cl=Number(l.left||0)
 const land=g.orientation==='Landscape',vw=land?144:102,vh=land?102:144,pad=Math.max(2,margin*0.42)
 const totalSourcePages=(g.files||[]).reduce((a,f)=>a+count(f.range,f.pages),0)||1
 const repFileIdx=Math.min(Math.max(0,Number(l.repeatFileIndex||0)),Math.max(0,(g.files||[]).length-1))
 const repFile=(g.files||[])[repFileIdx]
 const repPageNum=Math.max(1,Math.min(repFile?.pages||1,Number(l.repeatPage||1)))
 const placements=arr==='REPEAT_PAGE'?Math.max(1,Math.min(9999,Number(l.repeatCount||1))):totalSourcePages
 const totalSides=Math.max(1,Math.ceil(placements/nup))
 const curSide=Math.max(1,Math.min(totalSides,Number(g.previewPage||1)))
 const totalSheets=(g.duplex?Math.ceil(totalSides/2):totalSides)*(g.copies||1)
 const clipWarn=fit==='Fill'||scale>100||[cl,cr,ct,cb].some(n=>n>0)||Math.abs(ox)>15||Math.abs(oy)>15
 let cols=1,rows=1
 if(nup===2){if(order==='stacked'){rows=2}else{cols=2}}
 else if(nup===4){cols=2;rows=2}
 else if(nup===8){if(land){cols=4;rows=2}else{cols=2;rows=4}}
 const cellW=(vw-(cols+1)*pad)/cols,cellH=(vh-(rows+1)*pad)/rows,slots=[]
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)slots.push([pad+c*(cellW+pad),pad+r*(cellH+pad),cellW,cellH])
 const rects=slots.map(([sx,sy,sw,sh],idx)=>{
  const slotOrdinal=(curSide-1)*nup+idx+1
  if(slotOrdinal>placements)return ""
  const displayPg=arr==='REPEAT_PAGE'?repPageNum:slotOrdinal
  const pw=Math.max(6,sw*(fit==='Actual size'?0.65:fit==='Fill'?1.15:0.85)*(scale/100))
  const ph=Math.max(6,sh*(fit==='Actual size'?0.65:fit==='Fill'?1.15:0.85)*(scale/100))
  const drawW=Math.min(sw,pw),drawH=Math.min(sh,ph)
  const dx=(align.includes('l')&&align!=='center'?sx:align.includes('r')&&align!=='center'?sx+sw-drawW:sx+(sw-drawW)/2)+ox*sw/200
  const dy=(align.startsWith('t')||align==='top'?sy:align.startsWith('b')||align==='bottom'?sy+sh-drawH:sy+(sh-drawH)/2)+oy*sh/200
  const fs=nup>=8?7:nup>=4?8.5:10
  return `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="none" stroke="${margin?'#00bee8':'#b8c7d4'}" stroke-width="1" stroke-dasharray="2.5 2"/>`+
   (clipWarn?`<rect x="${Math.max(sx,dx-1)}" y="${Math.max(sy,dy-1)}" width="${Math.min(sw,drawW+2)}" height="${Math.min(sh,drawH+2)}" fill="#ff47961e"/>`:'')+
   `<rect x="${Math.max(sx,Math.min(sx+sw-drawW,dx))}" y="${Math.max(sy,Math.min(sy+sh-drawH,dy))}" width="${drawW}" height="${drawH}" rx="2" fill="#e6f9ff" stroke="#008fae" stroke-width="1.2"/><text x="${sx+sw/2}" y="${sy+sh/2+fs*.35}" text-anchor="middle" font-size="${fs}" fill="#054859">P${displayPg}</text>`
 }).join('')
 const cropZones=(ct?`<rect x="0" y="0" width="${vw}" height="${Math.min(vh*.45,vh*ct/100)}" fill="#ff429733"/>`:'')+
  (cb?`<rect x="0" y="${vh-Math.min(vh*.45,vh*cb/100)}" width="${vw}" height="${Math.min(vh*.45,vh*cb/100)}" fill="#ff429733"/>`:'')+
  (cl?`<rect x="0" y="0" width="${Math.min(vw*.45,vw*cl/100)}" height="${vh}" fill="#ff429733"/>`:'')+
  (cr?`<rect x="${vw-Math.min(vw*.45,vw*cr/100)}" y="0" width="${Math.min(vw*.45,vw*cr/100)}" height="${vh}" fill="#ff429733"/>`:'')
 return `<div class="sheetPreviewBox"><svg data-sheet-drag="${i}" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" style="touch-action:none;cursor:move;flex:none" aria-label="Sheet layout preview">${`<rect width="${vw}" height="${vh}" rx="4" fill="#fff" stroke="#16191d" stroke-width="1.5"/>`+rects+cropZones}</svg><div class="sheetMeta"><strong>Page ${Math.min(placements,(curSide-1)*nup+1)} of ${placements}</strong><small>Side ${curSide} of ${totalSides} · ${tr(g.orientation||'Portrait')} · ${esc(fit)} · ${scale}% · ${rot}° · ${nup}-up · ${totalSheets} sheet${totalSheets===1?'':'s'}</small><div class="miniNudge">${btn('previewPageStep:'+i+':-1','◀','outline',curSide<=1?'disabled aria-label="Prev side"':'aria-label="Prev side"')}${btn('previewPageStep:'+i+':1','▶','outline',curSide>=totalSides?'disabled aria-label="Next side"':'aria-label="Next side"')}${btn('nudgeLayout:'+i+':-10:0','←','outline','aria-label="Nudge left"')}${btn('nudgeLayout:'+i+':0:-10','↑','outline','aria-label="Nudge up"')}${btn('nudgeLayout:'+i+':0:10','↓','outline','aria-label="Nudge down"')}${btn('nudgeLayout:'+i+':10:0','→','outline','aria-label="Nudge right"')}</div><small class="dragHint">Repeat puts one page N× on sheets · Copies (${g.copies}×) duplicates complete sheets</small></div></div>`
}
function layoutChoices(g,i){
 if(!data.layoutVersion)return ''
 const v=g.layout||{},fit=v.fit||'Fit',scale=Number(v.scale??100),align=v.align||'center',nup=Number(v.nup||1),order=v.nupOrder||'side_by_side',rot=Number(v.rotation||0),margin=Number(v.margin??5)
 const arr=v.arrangement==='REPEAT_PAGE'?'REPEAT_PAGE':'ORDER'
 const repFileIdx=Math.min(Math.max(0,Number(v.repeatFileIndex||0)),Math.max(0,(g.files||[]).length-1))
 const repFile=(g.files||[])[repFileIdx]
 const maxRepPg=Math.max(1,Number(repFile?.pages||1)),repPg=Math.max(1,Math.min(maxRepPg,Number(v.repeatPage||1)))
 const repCount=Math.max(1,Math.min(9999,Number(v.repeatCount||nup)))
 const ct=Number(v.top||0),cr=Number(v.right||0),cb=Number(v.bottom||0),cl=Number(v.left||0)
 const needsAck=fit==='Fill'||scale>100||[ct,cr,cb,cl].some(n=>n>0)||Math.abs(Number(v.offsetX||0))>15||Math.abs(Number(v.offsetY||0))>15
 const cropMax=Math.max(ct,cr,cb,cl)
 const alignDot=(pos,sym,lbl)=>btn('setLayoutProp:'+i+':align:'+pos,sym,'padBtn'+(align===pos?' active':''),'aria-label="Align '+lbl+'"')
 const arrangeBlock=`<div class="visCard" style="margin-top:8px"><small>${tr('Arrange pages')}</small><div class="segBar miniPair2">${btn('setLayoutProp:'+i+':arrangement:ORDER',tr('Different pages in order'),arr==='ORDER'?'dark':'outline')}${btn('setLayoutProp:'+i+':arrangement:REPEAT_PAGE',tr('Repeat the same page'),arr==='REPEAT_PAGE'?'dark':'outline')}</div>${arr==='REPEAT_PAGE'?`<div class="arrangeRow">${(g.files||[]).length>1?`<label>Source file<select data-layout="repeatFileIndex">${g.files.map((fl,fi)=>`<option value="${fi}" ${fi===repFileIdx?'selected':''}>${esc(fl.name)}</option>`).join('')}</select></label>`:''}<label>Page #<input type="number" min="1" max="${maxRepPg}" value="${repPg}" data-layout="repeatPage"></label><label>${tr('How many of this page?')}<input type="number" min="1" max="9999" value="${repCount}" data-layout="repeatCount"></label>${btn('fillRepeatSide:'+i,'Fill 1 side ('+nup+'×)','outline')}</div>`:''}</div>`
 return `<details class="layoutEdit" ${g.layout?'open':''}><summary>${icon('SlidersHorizontal')} ${tr('Fit, resize & crop')}</summary>
 ${sheetSvgPreview(g,i)}
 <div class="visLayoutGrid">
  <div class="visCard"><small>Fit &amp; zoom</small><div class="segBar fitSeg">${['Fit','Fill','Actual size'].map(f=>btn('setLayoutProp:'+i+':fit:'+f,'<i class="vCue v'+f.split(' ')[0]+'"></i><span>'+(f==='Actual size'?'1:1':tr(f))+'</span>',fit===f?'dark':'outline')).join('')}</div><div class="segBar miniPair">${btn('scaleStep:'+i+':-10','−10%','outline')}<strong class="zoomVal">${scale}%</strong>${btn('scaleStep:'+i+':10','+10%','outline')}</div></div>
  <div class="visCard"><small>Pages per sheet (N-up)</small><div class="segBar nupSeg">${[1,2,4,8].map(n=>btn('setLayoutProp:'+i+':nup:'+n,'<i class="vCue vN'+n+'"></i><span>'+n+'</span>',nup===n?'dark':'outline','aria-label="'+n+'-up"')).join('')}</div>${nup===2?`<div class="segBar miniPair2">${btn('setLayoutProp:'+i+':nupOrder:side_by_side',tr('Side-by-side'),order==='side_by_side'?'dark':'outline')}${btn('setLayoutProp:'+i+':nupOrder:stacked',tr('Stacked'),order==='stacked'?'dark':'outline')}</div>`:`<div class="segBar rotSeg">${[0,90,180,270].map(r=>btn('setLayoutProp:'+i+':rotation:'+r,r+'°',rot===r?'dark':'outline')).join('')}</div>`}</div>
 </div>
 ${arrangeBlock}
 ${nup===8?`<div class="readWarn">8-up packs 8 small tiles onto each A4 side. Check fine print in <b>Preview A4</b> before payment.</div>`:''}
 ${nup===2?`<div class="visCard" style="margin-top:8px"><small>Rotate</small><div class="segBar rotSeg">${[0,90,180,270].map(r=>btn('setLayoutProp:'+i+':rotation:'+r,r+'°',rot===r?'dark':'outline')).join('')}</div></div>`:''}
 <div class="visLayoutGrid" style="margin-top:8px">
  <div class="visCard"><small>Position (${esc(align)})</small><div class="posPad">${alignDot('tl','↖','top left')}${alignDot('top','↑','top')}${alignDot('tr','↗','top right')}${alignDot('left','←','left')}${alignDot('center','●','center')}${alignDot('right','→','right')}${alignDot('bl','↙','bottom left')}${alignDot('bottom','↓','bottom')}${alignDot('br','↘','bottom right')}</div></div>
  <div class="visCard"><small>Margin cue (${margin} mm)</small><div class="segBar marSeg">${[[0,'0mm'],[5,'5mm'],[12,'12mm']].map(([mm,lbl])=>btn('setLayoutProp:'+i+':margin:'+mm,'<i class="vCue vM'+mm+'"></i><span>'+lbl+'</span>',margin===mm?'dark':'outline')).join('')}</div><small style="margin-top:6px">Edge crop (tap edge)</small><div class="segBar cropPresets">${[[0,'0%'],[5,'5%'],[12,'12%']].map(([pct,lbl])=>btn('cropPreset:'+i+':'+pct,lbl,(ct===pct&&cr===pct&&cb===pct&&cl===pct)?'dark':'outline')).join('')}</div><div class="cropEdges">${[['top','↑',ct],['right','→',cr],['bottom','↓',cb],['left','←',cl]].map(([side,arr,val])=>btn('cropCycle:'+i+':'+side,arr+' '+(val?val+'%':'0%'),val?'cropOn':'outline','aria-label="Crop '+side+'"')).join('')}</div></div>
 </div>
 ${needsAck?`<div class="saBanner"><label class="check"><input type="checkbox" ${g.layoutAck?'checked':''} data-layout-ack="${i}"><span>Confirm: Fill, zoom &gt;100%, pan, or edge crop (${cropMax}% max) may trim edge content.</span></label></div>`:''}
 <div class="actions layoutFoot">${g.files.length?btn('proof:'+i+':0',icon('Eye')+' Preview A4','dark'):''}${btn('undoLayout:'+i,'Undo','outline',g.layoutHistory?.length?'':'disabled')}${groups.length>1?btn('applyLayoutAll:'+i,'Apply all','outline'):''}${btn('resetLayout:'+i,'Reset','outline')}</div></details>`
}
function whatsappPanel(s){
 if(!data.checkoutEnabled)return box('WhatsApp Business Cloud API',status('Not connected',false)+'<p>WhatsApp ordering and outgoing messages are paused. No Meta credentials are needed during this pilot.</p>'+btn('tab:11','Shop QR code'))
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
 const r=await fetch('/api/proof',{method:'POST',headers:{'X-InkOra':'1'},body:JSON.stringify({id:f.id,range:f.range,orientation:g.orientation,duplex:!!g.duplex,copies:g.copies||1,layout:g.layout,files:g.files.map(x=>({id:x.id,range:x.range,colors:x.colors}))})})
 if(!r.ok)throw Error((await r.json()).error)
 if(proofUrl)URL.revokeObjectURL(proofUrl)
 proofUrl=URL.createObjectURL(await r.blob())
 modal('A4 layout preview','<p>First selected sheet · Original colours</p><iframe title="A4 preview" src="'+proofUrl+'#view=Fit"></iframe><a class="outline" download="PrintFlix-proof.pdf" href="'+proofUrl+'">Download proof</a>')
 dialog.addEventListener('close',()=>{URL.revokeObjectURL(proofUrl);proofUrl=null},{once:true})
}
function reviewDetails(){
 return box('Print options','<div class="row">'+status('A4')+btn('checkoutStep:options',icon('ChevronLeft')+' Edit settings','outline')+'</div>'+summaryCards({groups}))+(typeof merchSliderHtml==='function'?merchSliderHtml():'')+box('Collection',orderPreferences())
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
 const isOwner=data.shopRole!=='employee',k=data.kyc||data.overview?.kyc||null
 const kStatus=k?.status||'NotStarted'
 const ws=data.withdrawalSummary||{pendingSettlementPaise:0,availablePaise:0,reservedPaise:0,completedPaise:0,failedPaise:0,withdrawals:data.withdrawals||[]}
 const wList=ws.withdrawals||data.withdrawals||[]
 return box('Merchant KYC & Commercial Activation',
  `<div class="saKpis">
   <div class="saKpi"><small>Onboarding &amp; KYC state (rev ${k?.revision||1})</small><strong>${esc(data.onboardingStatus||'Registered')} · ${esc(kycLabel(kStatus))}</strong><span>Email: ${k?.emailVerified!==false?'Verified':'Pending'} · Mobile: ${k?.mobileVerified?'Verified':'Pending'}</span></div>
   <div class="saKpi"><small>Online payments collection</small><strong>${k?.onlinePaymentsReady?'Enabled':'Disabled (KYC/Route pending)'}</strong><span>${kStatus==='Verified'?'Admin KYC verified':'Requires Verified KYC'}</span></div>
   <div class="saKpi"><small>Settlement payout capability</small><strong>${k?.settlementReady?'Active':'Suspended / Pending'}</strong></div>
  </div>
  ${k?.rejectionReason?`<div class="saBanner"><strong>KYC ${esc(kStatus)}:</strong> ${esc(k.rejectionReason)}</div>`:''}
  ${k?.maskedPan||k?.maskedBankAccount||k?.upiMasked?row('Masked KYC details on file',`${esc(k.maskedPan||'—')} · ${esc(k.maskedBankAccount||'—')} (${esc(k.ifsc||'—')}) ${k.upiMasked?'· UPI '+esc(k.upiMasked):''} · ID ${esc(k.idType||'')} ••${esc(k.idLast4||'')}`):''}
  ${k?.providerAccountId?row('Linked Route account ID',esc(k.providerAccountId)):''}
  ${(k?.requiredActions||[]).length?`<div class="saBanner"><strong>Required actions:</strong> ${k.requiredActions.map(esc).join(', ')}</div>`:''}
  ${isOwner&&kStatus==='Verified'&&!s.commercialActive?`<div class="actions">${btn('commercialActivateBtn','Activate commercial go-live','dark')}</div>`:''}
  ${isOwner?(kStatus==='Verified'?'<details class="kycEdit"><summary>Update verified KYC details</summary><p>Submitting changes sends your details for another review.</p>':'')+form('ownerKycForm',
   '<input type="hidden" name="panFileId" value="'+esc(k?.panFileId||'')+'">'+
   '<input type="hidden" name="idFrontFileId" value="'+esc(k?.idFrontFileId||'')+'">'+
   '<input type="hidden" name="idBackFileId" value="'+esc(k?.idBackFileId||'')+'">'+
   '<input type="hidden" name="selfieFileId" value="'+esc(k?.selfieFileId||'')+'">'+
   select('entityType',['proprietorship','individual','partnership','company','llp'],k?.entityType||'proprietorship')+
   field('Legal business / proprietor name','legalName',k?.legalName||s.name,'required minlength="2"')+
   field('Display business name','businessName',k?.businessName||s.name,'required minlength="2"')+
   field('Business PAN','pan','','maxlength="10" placeholder="ABCDE1234F"')+
   select('idType',['AadhaarConsent','Passport','DrivingLicense','VoterID'],k?.idType||'AadhaarConsent')+
   field('ID last 4 digits (never enter full Aadhaar)','idLast4',k?.idLast4||'','maxlength="4" pattern="[0-9]{4}" inputmode="numeric" placeholder="1234"')+
   `<div class="kycDropRow">
    <label class="kycFileField"><span>PAN Card (PNG/JPG/PDF)</span><input type="file" data-kyc-role="shop" data-kyc-doc="pan" accept=".png,.jpg,.jpeg,.pdf"><small>${k?.panFileId?'Uploaded ✓':'Encrypted vault'}</small></label>
    <label class="kycFileField"><span>ID Front (Consent / Alt ID)</span><input type="file" data-kyc-role="shop" data-kyc-doc="id_front" accept=".png,.jpg,.jpeg,.pdf"><small>${k?.idFrontFileId?'Uploaded ✓':'Encrypted vault'}</small></label>
    <label class="kycFileField"><span>ID Back</span><input type="file" data-kyc-role="shop" data-kyc-doc="id_back" accept=".png,.jpg,.jpeg,.pdf"><small>${k?.idBackFileId?'Uploaded ✓':'Encrypted vault'}</small></label>
    <label class="kycFileField"><span>Owner Selfie Photo</span><input type="file" data-kyc-role="shop" data-kyc-doc="selfie" accept=".png,.jpg,.jpeg"><small>${k?.selfieFileId?'Uploaded ✓':'Encrypted vault'}</small></label>
   </div>`+
   field('UPI ID (optional / instant payout)','upi','','placeholder="shop@upi"')+
   field('Bank account number (changing suspends settlement pending re-check)','bankAccount','','minlength="6" maxlength="24" placeholder="1234567890"')+
   field('IFSC code','ifsc',k?.ifsc||'','maxlength="11" placeholder="HDFC0001234"')+
   '<label class="check"><input type="checkbox" name="consentAccepted" value="true" checked required><span>I authorize PrintFlix encrypted KYC verification &amp; provider onboarding (raw Aadhaar is never stored unmasked).</span></label>',
   'Save & Submit KYC Profile'
  )+(kStatus==='Verified'?'</details>':''):'<p>Only the verified shop owner can edit KYC or payout bank details.</p>'}`)+
 box('Withdrawals & Settlement Balance (₹0 PrintFlix minimum)',
  `<div class="saKpis">
   <div class="saKpi"><small>Pending settlement (T+1 / Unverified)</small><strong>${money(ws.pendingSettlementPaise||0)}</strong></div>
   <div class="saKpi"><small>Available to withdraw</small><strong>${money(ws.availablePaise||0)}</strong></div>
   <div class="saKpi"><small>Reserved / Processing</small><strong>${money(ws.reservedPaise||0)}</strong></div>
   <div class="saKpi"><small>Completed / Failed</small><strong>${money(ws.completedPaise||0)} / ${money(ws.failedPaise||0)}</strong></div>
  </div>`+
  row('Online merchant fee (pending approval)','4% of online print subtotal')+row('PrintFlix withdrawal minimum','₹0 (No PrintFlix minimum balance lock)')+row('PrintFlix withdrawal fee','₹0 (Provider processing fee & GST shown upfront before submit)')+
  '<p><small>Verified KYC is required before requesting withdrawals. Request time is immediate; bank credit settles as per provider IMPS/NEFT schedule.</small></p>'+
  (isOwner?form('reqVerifiedWithdraw',
   field('Withdrawal amount (₹ · no PrintFlix min)','rupees',Math.max(1,Math.floor((ws.availablePaise||10000)/100)),'id="ownerWithdrawRupees" type="number" min="1" step="1" required')+
   field('Note / reason','reason','Counter settlement','required')+
   `<div class="actions">${btn('quoteOwnerWithdrawBtn','Preview fee, tax & net credit','outline')}</div><div id="ownerWithdrawQuote"></div>`,
   'Request Verified Withdrawal'):'')+
  wList.map(w=>row(date(w.created_at)+' · '+money(w.amount_paise)+(w.net_paise?' (Net '+money(w.net_paise)+')':''),status(w.status,['Paid','Completed'].includes(w.status)))).join('')+
  btn('tab:4','View payments'))
}
function deviceSetup(){
 return box('Printer connection','<div class="deviceIntro">'+(data.layoutVersion?'<img src="/printer.webp" alt="">':'')+'<div class="stack">'+row('Windows IPP detection',status('Off',false))+row('Automatic printing',status('Off',false))+'<p>Install your IPP printer in Windows. This preview only uses simulated printers. No print jobs are sent to your device.</p>'+btn('detect','Detect installed printers','outline','disabled')+'</div></div>')
}
