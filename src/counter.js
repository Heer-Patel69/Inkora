const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const amountField=(label,key,value=0,min=0)=>field(label,key,value/100,'type="number" required min="'+min+'" step=".01" max="1000"')
const checkBox=(name,label,on)=>'<label class="check"><input type="checkbox" name="'+name+'" '+(on?'checked':'')+'>'+label+'</label>'
function schedule(s){
 return box('Business hours',form('hours','<p>India time · Orders already paid stay in the queue.</p>'+days.map((d,i)=>{
 const h=s.hours?.[i]||{from:'00:00',to:'23:59'}
 return '<div class="hours"><strong>'+tr(d)+'</strong>'+field('Opens','from'+i,h.from,'type="time" required')+field('Closes','to'+i,h.to,'type="time" required')+checkBox('off'+i,'Closed',h.closed)+'</div>'
 }).join('')+field('Customer notice','notice',s.notice,'maxlength="150" placeholder="Pickup instructions or holiday dates"'),'Save hours'))
}
function tier(t={}){
 return '<div class="priceRow">'+field('From pages','start',t.from||'','type="number" min="2" required')+amountField('B&W ₹','mono',t.bw,0.01)+amountField('Colour ₹','col',t.color,0.01)+btn('removeTier',icon('Trash2'),'plain','aria-label="Remove tier"')+'</div>'
}
function rates(s){
 return box('Printers & pricing',form('rates','<h3>A4 · Price per printed side</h3><div class="two">'+amountField('B&W ₹','bw',s.bw,.01)+amountField('Colour ₹','color',s.color,.01)+'</div>'+checkBox('duplex','Offer double-sided printing',s.duplex)+
 '<div class="two">'+amountField('Double-sided B&W ₹','db',s.duplex?.bw||s.bw,.01)+amountField('Double-sided colour ₹','dc',s.duplex?.color||s.color,.01)+'</div><hr><h3>Volume pricing</h3><p>Single-sided rates follow the highest matching threshold. Page counts include all groups before copies.</p><div class="stack" id="tiers">'+(s.tiers||[]).map(tier).join('')+'</div>'+btn('addTier',icon('Plus')+' Add rate')+amountField('Service fee per order ₹','fee',s.fee)+'<hr><h3>Estimated cost per side</h3><p>Private to your shop. Used for future profit estimates.</p><div class="two">'+amountField('B&W cost ₹','bwCost',s.bwCost)+amountField('Colour cost ₹','colorCost',s.colorCost)+'</div>','Save prices'))
}
function coupons(s,list){
 return box('Coupons',form('coupon','<div class="two">'+field('Coupon code','code','','required pattern="[a-zA-Z0-9_\\-]{3,24}" placeholder="CAMPUS10"')+'<label>Discount type'+select('type',['Percent','Fixed'],'Percent')+'</label>'+field('Discount (% or ₹)','value',10,'type="number" min=".01" step=".01" required')+amountField('Minimum order ₹','min')+amountField('Discount cap ₹','max')+field('Expiry date','expires','','type="date"')+field('Total uses','limit',0,'type="number" min="0" required')+field('Uses per customer','per',1,'type="number" min="0" required')+'</div><small>Zero means no cap or usage limit. Expiry is end of day in India. Service fees are excluded.</small>','Create coupon'))+box('Your codes',(s.coupons||[]).map(c=>row('<b>'+esc(c.code)+'</b> · '+(c.type==='Percent'?c.value+'%':money(c.value))+' · '+list.filter(o=>o.coupon===c.code&&o.status!=='Refunded').length+' '+tr('uses'),btn('toggleCoupon:'+c.code,c.enabled?'Disable':'Enable'))).join('')||'<p>No coupons yet.</p>')
}
function ownerFields(key,b,f){
 const paise=k=>Math.round(Number(b[k])*100)
 if(key==='rates'){
 b.duplex=b.duplex?{bw:paise('db'),color:paise('dc')}:null
 for(const k of ['bw','color','fee','bwCost','colorCost'])b[k]=paise(k)
 b.tiers=$$('#tiers .priceRow').map(el=>({from:+el.querySelector('[name=start]').value,bw:Math.round(el.querySelector('[name=mono]').value*100),color:Math.round(el.querySelector('[name=col]').value*100)}))
 }
 if(key==='hours')b.hours=days.map((_,i)=>({from:b['from'+i],to:b['to'+i],closed:!!b['off'+i]}))
 if(key==='coupon'){
 b.value=b.type==='Fixed'?paise('value'):+b.value
 b.limit=+b.limit;b.per=+b.per;b.min=paise('min');b.max=paise('max')
 b.expires=b.expires?Date.parse(b.expires+'T23:59:59+05:30'):0
 }
}
let orderSearch='',orderStatus='All',orderSource='All',reportDays=30
function orderExplorer(list){
 const offlineHtml=[...(data.offlineEvents||[]).map(ev=>`<div class="order stack">${row(date(ev.observed_at)+' · '+ev.pages+'p',status('Observed offline'))}<small>${esc(ev.status)} · ${money(ev.paid_paise??ev.proposed_paise)} (manual / observed, not online gateway)</small></div>`),...(data.shop?.offline||[]).map(w=>`<div class="order stack">${row(date(w.time)+' · '+w.pages+'p',status('Observed offline'))}<small>${money(w.amount)} · Walk-in counter job</small></div>`)].join('')||'<p>No offline activity recorded.</p>'
 const bySrc=orderSource==='All'?list:list.filter(o=>(o.source||'Web')===orderSource)
 return box('All orders','<div class="toggle" style="margin-bottom:10px">'+['All','Web','QR','WhatsApp','Offline'].map(sc=>btn('queueSrc:'+sc,tr(sc),orderSource===sc?'activeView':'')).join('')+'</div><div class="two"><input type="search" id="orderSearch" aria-label="Search order ID" placeholder="Search order ID" value="'+esc(orderSearch)+'">'+select('Status',['All','PendingReview','Approved','Queued','Printing','Ready','Collected','Expired','ReviewExpired','Rejected','Refunded','PartiallyRefunded'],orderStatus,'id="orderStatus"')+'</div><div class="stack" id="orderRows">'+(orderSource==='Offline'?offlineHtml:filtered(bySrc))+'</div>')
}
function filtered(list){
 return orderList(list.filter(o=>o.id.includes(orderSearch.trim().toUpperCase())&&(orderStatus==='All'||o.status===orderStatus)),true)
}
function queuePanel(s,list){
 const active=list.filter(o=>['Printing','Queued'].includes(o.status)).sort((a,b)=>a.paid-b.paid)
 const shown=orderSource==='All'?active:orderSource==='Offline'?[]:active.filter(o=>(o.source||'Web')===orderSource)
 const nowMs=Date.now()
 return box('Print queue','<div class="toggle" style="margin-bottom:10px">'+['All','Web','QR','WhatsApp','Offline'].map(sc=>btn('queueSrc:'+sc,tr(sc),orderSource===sc?'activeView':'')).join('')+'</div><div class="two">'+s.printers.map(p=>{
  const coolSec=p.nextEligibleAt>nowMs?Math.ceil((p.nextEligibleAt-nowMs)/1000):0
  return '<div class="order stack">'+row(esc(p.name),status(p.job?'Printing':p.walkEnd>nowMs?'Walk-in':coolSec?'Cooldown '+coolSec+'s':p.active?'Idle':'Offline',p.active))+'<small>'+esc(tr(p.mode==='Both'?'Colour and B&W':p.mode))+' · '+esc(tr(p.role==='Both'?'Online and walk-in':p.role))+(p.job?' · #'+esc(p.job):'')+(p.postJobDelaySeconds?' · '+p.postJobDelaySeconds+'s delay':'')+'</small></div>'
 }).join('')+'</div><p>Running jobs finish first. Online jobs waiting 13 minutes get the next eligible slot.</p>'+btn('walk','Simulate walk-in job')+(orderSource==='Offline'?'<p>Observed walk-in activity only. Only online paid orders enter automated printing.</p>':orderList(shown,true)))
}
function reportRows(s,list){
 const start=Date.now()-reportDays*86400000
 return [...list.filter(o=>o.paid>=start).map(o=>[new Date(o.paid).toISOString(),o.id,o.status,o.groups.reduce((a,g)=>a+g.pages,0),o.status==='Refunded'?0:o.amount,o.status==='Refunded'?0:o.groups.reduce((a,g)=>a+(g.cost||0),0)]),...s.offline.filter(w=>w.time>=start).map(w=>[new Date(w.time).toISOString(),'Walk-in','Estimated',w.pages,w.amount,w.cost||0])].sort((a,b)=>b[0].localeCompare(a[0]))
}
function report(s,list){
 const all=reportRows(s,list)
 const sum=(a,i)=>a.reduce((n,w)=>n+w[i],0),online=sum(all.filter(a=>a[1]!=='Walk-in'),4),offline=sum(all,4)-online,cost=sum(all,5)
 const pap=data.overview?.paper||{confirmedSheets:0,estimatedSheets:0,totalKnownSheets:0,unknownJobs:0}
 return box('Profit report & sheet ledger','<div class="actions">'+[1,7,30,90].map(n=>btn('report:'+n,n+' '+tr(n===1?'day':'days'),reportDays===n?'dark':'outline')).join('')+'</div>'+row('Online sales',money(online))+row('Estimated walk-in revenue',money(offline))+row('Estimated print costs',money(cost))+row('Estimated gross profit',money(online+offline-cost))+'<hr>'+row('Confirmed online sheets',pap.confirmedSheets)+row('Estimated walk-in sheets',pap.estimatedSheets)+row('Total known sheets printed',pap.totalKnownSheets)+row('Unknown-page jobs (not counted as 0)',pap.unknownJobs)+'<small>Uses the page costs saved at order time. Excludes rent, fees, payroll and subscription. Walk-in and unknown telemetry are never fabricated as zero sheets.</small>'+btn('export',icon('Download')+' Download CSV','dark'))+box('Recent activity',all.slice(0,30).map(w=>row(esc(w[1])+' · '+date(Date.parse(w[0])),money(w[4]))).join('')||'<p>No orders yet.</p>')
}
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function shopQr(s){
 const base=qrDesignCache?.shopId===s.id?qrDesignCache:{templateKey:'cmyk',customHeading:s.name,customSubtitle:'Upload · Pay · Collect',ctaText:'Scan to Print',palette:{accent:'#00bee8',bg:'#ffffff'},layout:{photoCropX:50,photoCropY:50},photoDataUrl:'',includeWhatsapp:false,whatsappConnected:!!s.whatsapp?.connected,version:0}
 const d=qrDraft&&qrDraft.shopId===s.id?{...base,...qrDraft,palette:{...base.palette,...(qrDraft.palette||{})},layout:{...base.layout,...(qrDraft.layout||{})}}:base
 const isOwner=data.shopRole!=='employee',cx=d.layout?.photoCropX??50,cy=d.layout?.photoCropY??50
 return box('QR Studio · Branded poster & stable QR',`<div class="qrLayout">
  <div class="poster posterFrame" style="background:${esc(d.palette?.bg||'#ffffff')};border-top-color:${esc(d.palette?.accent||'#00bee8')}">
   ${d.photoDataUrl?`<img src="${esc(d.photoDataUrl)}" alt="Shop photo" style="width:78px;height:78px;object-fit:cover;object-position:${cx}% ${cy}%;border-radius:16px;margin:0 auto 10px;display:block">`:'<img src="/logo.svg" width="44" alt="">'}
   <h2 translate="no">${esc(d.customHeading||s.name)}</h2>
   <div style="background:#fff;padding:12px;border-radius:12px;display:inline-block"><img alt="Shop QR" class="qr" src="/qr?shop=${s.id}"></div>
   <strong>${esc(d.ctaText||'Scan to Print')}</strong>
   <p>${esc(d.customSubtitle||'Upload · Pay · Collect')}</p>
   ${d.includeWhatsapp&&d.whatsappConnected?`<div style="margin-top:8px"><div style="background:#fff;padding:8px;border-radius:10px;display:inline-block"><img alt="WhatsApp Ordering QR" width="110" height="110" src="/qr?shop=${esc(s.id)}&wa=1"></div><br><small>WhatsApp Ordering QR</small></div>`:''}
   <small>Route locked: /s/${esc(s.id)} (${d.version?'v'+d.version:'unsaved draft'}) · Unsaved preview does not alter public QR · Canonical origin</small>
   <small style="display:block;margin-top:6px;padding-top:6px;border-top:1px dashed #d7dfe7">Know a print shop? Earn by referring it. · ${link('/partners','Become a partner','plain')}</small>
  </div>
  <div class="stack">
   <h3>Customize &amp; publish poster</h3>
   <div class="actions">${btn('qrPresetLang:en','EN','outline')}${btn('qrPresetLang:hi','हिन्दी','outline')}${btn('qrPresetLang:gu','ગુજરાતી','outline')}</div>
   <input readonly aria-label="Shop link" value="${esc((globalThis.location?.origin||'')+'/s/'+s.id)}">
   ${isOwner?form('qrDesignForm',
    select('templateKey',['cmyk','minimal','bold'],d.templateKey||'cmyk','data-qrlive="templateKey"')+
    field('Poster heading','customHeading',d.customHeading||s.name,'maxlength="60" required data-qrlive="customHeading"')+
    field('Call to action','ctaText',d.ctaText||'Scan to Print','maxlength="40" required data-qrlive="ctaText"')+
    field('Subtitle / hours / phone note','customSubtitle',d.customSubtitle||'Upload · Pay · Collect','maxlength="90" data-qrlive="customSubtitle"')+
    `<div class="two"><label>Accent color<input type="color" name="accentColor" value="${esc(d.palette?.accent||'#00bee8')}" data-qrlive="accent"></label><label>Background tint<input type="color" name="bgColor" value="${esc(d.palette?.bg||'#ffffff')}" data-qrlive="bg"></label></div>`+
    `<input type="hidden" name="photoCropX" value="${cx}"><input type="hidden" name="photoCropY" value="${cy}">`+
    `<div class="visCard"><small>Photo focus (${cx}% · ${cy}%)</small><div class="segBar cropPresets">${[[50,15,'Top'],[50,50,'Center'],[15,50,'Left'],[85,50,'Right'],[50,85,'Bottom']].map(([px,py,lbl])=>btn('qrPhotoAlign:'+px+':'+py,lbl,(cx===px&&cy===py)?'dark':'outline')).join('')}</div></div>`+
    '<label>Shop photo / logo (PNG or JPG)<input type="file" accept=".png,.jpg,.jpeg" data-local="qrPhoto"></label>'+
    `<label class="check"><input type="checkbox" name="includeWhatsapp" value="true" ${d.includeWhatsapp?'checked':''} ${d.whatsappConnected?'':'disabled'} data-qrlive="includeWhatsapp"><span>Include WhatsApp QR ${d.whatsappConnected?'':'(connect WhatsApp first)'}</span></label>`,
    'Save & publish QR design'
   ):'<p>Only the shop owner can edit the QR poster design.</p>'}
   <div class="qrActions">${btn('copyShop',icon('ClipboardList')+' Copy /s/ link')}${btn('poster:qr',icon('Download')+' QR PNG')}${btn('poster:a4',icon('Download')+' A4 PNG')}${btn('poster:landscape','Landscape PNG')}${btn('dlQrPdf',icon('FileText')+' A4 PDF Poster','dark')}${isOwner?btn('resetQrDesign','Reset','outline'):''}${isOwner&&d.photoDataUrl?btn('clearQrPhoto','Remove photo','outline'):''}${link('/s/'+s.id,'Open storefront','outline')}</div>
  </div>
 </div>`)
}
async function poster(type){
 const shop=data.shop,canvas=document.createElement('canvas'),wide=type==='landscape',qrOnly=type==='qr'
 const W=canvas.width=qrOnly?1200:wide?3508:2480,H=canvas.height=qrOnly?1200:wide?2480:3508
 const ctx=canvas.getContext('2d'),img=new Image()
 const svg=await (await fetch('/qr?shop='+shop.id)).text()
 const url=URL.createObjectURL(new Blob([svg.replace(/<svg\b[^>]*>/,tag=>tag.replace(/\s(?:width|height)="[^"]*"/g,'').replace('<svg ','<svg width="1800" height="1800" '))],{type:'image/svg+xml'}))
 try{
 img.src=url;await img.decode();ctx.fillStyle='white';ctx.fillRect(0,0,W,H)
 if(qrOnly)ctx.drawImage(img,0,0,W,H)
 else{
 const text=(v,y,size)=>{ctx.fillStyle='#12151b';ctx.textAlign='center';ctx.font='bold '+size+'px Segoe UI, sans-serif';ctx.fillText(v,W/2,y,W*.9)}
 ;['#00bee8','#ff4297','#ffda19','#12151b'].forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(i*W/4,0,W/4,80)})
 text(shop.name,H*.148,155);text(tr('Scan to print'),H*.24,150)
 const n=Math.round(H*.53)
 ctx.drawImage(img,(W-n)/2,H*.265,n,n)
 text(tr('Upload · Pay · Collect'),H*.86,92);text('PrintFlix  ·  '+location.host+'/shop/'+shop.id,H*.94,56)
 }
 canvas.toBlob(blob=>download(blob,'PrintFlix-'+shop.id+'-'+type+'.png'))
 }finally{URL.revokeObjectURL(url)}
}
function setupPanel(s){
 return box('Device setup',row('Shop details',status('Ready'))+row('Subscription',status(s.until>Date.now()?'Active':'Not activated',s.until>Date.now()))+row('Active printers',s.printers.filter(p=>p.active).length)+'<p>Simulation only. Connect the demo device to try the queue. A Windows agent is needed for physical printing.</p>'+(!s.until?btn('connect','Connect demo device','dark'):'')+btn('tab:2','Printer settings')+btn('tab:9','Printers & pricing')+btn('tab:11','Shop QR code'))
}

