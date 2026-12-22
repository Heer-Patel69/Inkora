let pickupMinutes=0,instructions='',orderBucket='All',step='options'
function mobileDock(){
 return '<div class="dock">'+btn('scan',icon('QrCode',20)+' <span>'+tr('Scan QR')+'</span>','dark scanFab','aria-label="'+tr('Scan shop QR')+'"')+'</div>'
}
function storeHeader(s){
 const isSaved=savedShops().includes(s.id)
 const waBadge=s.whatsapp?.connected&&s.whatsapp?.waUrl?`<a class="badge waBadge" target="_blank" rel="noopener" href="${esc(s.whatsapp.waUrl)}">WhatsApp</a>`:''
 return `<div class="shophero"><div>${link('/',icon('ChevronLeft',16)+' '+tr('All shops'),'shopReturn')}<h1 translate="no">${esc(s.name)}</h1><p>${esc(s.address)} · ${esc(s.pin)}</p></div><div class="actions">${status(s.preview?'Preview only':data.cloud?shopOrderLabel(s):s.online?'Online':'Offline',s.online)}${waBadge}${btn('toggleSaveShop:'+s.id,isSaved?'★ '+tr('Saved'):'☆ '+tr('Save'),'outline'+(isSaved?' savedBtn':''),'aria-pressed="'+(isSaved?'true':'false')+'"')}${btn('scan',icon('QrCode',15)+' '+tr('Scan QR'),'outline')}${externalMap(s)}</div></div>${locationDetails(s)}`
}
function customerHome(){
 const d=selected?loadShopDraft(selected.id):null
 const fCount=d?d.groups.reduce((n,g)=>n+(g.files?.length||0),0):0
 const draftCard=d?`<section class="draftResumeCard"><div><span class="retTag ready">${tr('Unfinished draft')}</span><strong>${fCount} ${fCount===1?'file':'files'} waiting (${esc(d.groups[0]?.mode||'B&W')} · ${(d.groups[0]?.layout?.nup||1)}-up)</strong><small>${tr('Saved locally — unsubmitted uploads remain active up to 30 minutes.')}</small></div><div class="actions">${btn('restoreDraft:'+selected.id,tr('Resume print'),'dark')}${btn('discardDraft:'+selected.id,tr('Discard'),'outline')}</div></section>`:''
 return `${selected?.preview?'<div class="saBanner"><strong>Estimate only</strong> &middot; Customer orders are paused. Use a sample file to preview settings.</div>':''}${draftCard}<section class="toolsGrid"><label class="drop leadingUpload"><span><strong>${selected?.preview?'Preview a file':'Upload & print'}</strong><small>PDF · JPG · PNG</small><b>${icon('Upload',18)} ${tr('Choose files')}</b></span><img src="/press.svg" alt=""><input type="file" data-upload="0" multiple accept=".pdf,.png,.jpg,.jpeg" aria-label="Upload files"></label>
 ${toolsList.slice(1).map(([id,ic,label,note])=>btn('studio:'+id,icon(ic,27)+'<span><strong>'+tr(label)+'</strong><small>'+tr(note)+'</small></span>','toolTile')).join('')}</section>
 ${typeof merchSliderHtml==='function'?merchSliderHtml():''}
 <div class="row recent"><h2>Recent orders</h2>${link('/orders',tr('My orders')+' →')}</div>
 ${link('/orders',icon('FileText',26)+'<div><strong>'+tr('Track order')+'</strong><small>'+tr('Track orders, check pickup codes and view receipts.')+'</small></div>'+icon('ChevronRight'),'trackLink')}
 <div class="panel row partnerCtaBanner"><div><strong>Know a print shop? Earn by referring it.</strong><br><small>Refer eligible shops, help them get started and earn according to the partner program terms without delaying your print order.</small></div>${link('/partners','Become a PrintFlix Partner','outline')}</div>
 <small class="disclaimer">Preview only. Use sample files. Customer checkout is paused. Unsubmitted files expire in 30 minutes.</small>`
}
function pressOption(key,label,active,sub='',img='',atts=''){
 return btn(key,img+'<strong>'+tr(label)+'</strong>'+(sub?'<small>'+sub+'</small>':''),'optionCard'+(active?' marked':''),'aria-pressed="'+active+'" '+atts)
}
function printOptions(g,i){
 const rate=g.duplex&&selected.duplex||selected,pref=savedPrintPref()
 return `<div class="printChoices">
 ${pref?btn('applySavedPref:'+i,icon('RefreshCw',14)+' '+tr('Use usual')+': '+esc(pref.mode||'B&W')+' · '+(pref.layout?.nup||1)+'-up'+(pref.duplex?' · '+tr('Duplex'):''),'outline usualPrefBtn'):''}
 <div class="pickRow"><div><h3>Paper</h3><div class="paperA4">A4 <small>210 × 297 mm</small></div></div>
 <div><h3>Copies</h3><div class="qty">${btn('amount:'+i+':-1',icon('Minus'),'','aria-label="Fewer copies"')}<input aria-label="Copies" type="number" value="${g.copies}" min="1" max="999" data-prop="copies">${btn('amount:'+i+':1',icon('Plus'),'','aria-label="More copies"')}</div></div></div>
 <h3>Print mode</h3><div class="choices">${['B&W','Colour','Custom'].map((m,k)=>{const dis=!selected.colour&&k>0;return pressOption('modeChoice:'+i+':'+k,m,m===g.mode,dis?tr('B&W printers only'):k===2?tr('Colour pages'):money(k?rate.color:rate.bw)+tr('/page'),'<i class="disc d'+k+'"></i>',dis?'disabled title="'+esc(tr('B&W printers only'))+'"':'')})}</div>
 <div class="pickRow"><div><h3>Sides</h3><div class="choices">${pressOption('sideChoice:'+i+':0','Single-sided',!g.duplex,'',icon('FileText'))}${pressOption('sideChoice:'+i+':1','Double-sided',!!g.duplex,selected.duplex?'':tr('Not offered by shop'),icon('ClipboardList'),selected.duplex?'':'disabled title="'+esc(tr('Not offered by shop'))+'"')}</div></div>
 <div><h3>Orientation</h3><div class="choices">${['Portrait','Landscape'].map((v,k)=>pressOption('rotatePage:'+i+':'+k,v,(g.orientation||'Portrait')===v,'','<i class="pageSymbol p'+k+'"></i>')).join('')}</div></div></div>
 </div>`
}
function pageControls(f,g,i,j){
 const choice=f.selection||'All'
 return '<div class="rangePick">'+['All','One page','Range'].map((v,k)=>btn('pages:'+i+':'+j+':'+k,tr(v),choice===v?'chosenRange':'')).join('')+'</div>'+
 (choice!=='All'?field('Print pages','range',f.range,choice==='One page'?'type="number" min="1" max="'+f.pages+'" data-prop="range"':'data-prop="range" placeholder="1,3-5"'):'')+
 (g.mode==='Custom'?field('Colour pages','colors',f.colors,'data-prop="colors" placeholder="None or 2,4"'):'')
}
function updateGroup(key,i,j,k){
 const g=groups[i]
 deal=null
 if(key==='amount')g.copies=Math.max(1,Math.min(999,(Number(g.copies)||1)+Number(j)))
 if(key==='modeChoice')g.mode=['B&W','Colour','Custom'][j]
 if(key==='sideChoice')g.duplex=j==='1'
 if(key==='rotatePage')g.orientation=['Portrait','Landscape'][j]
 if(key==='pages'){
 const f=g.files[j]
 f.selection=['All','One page','Range'][k]
 f.range=k==='1'?'1':'';f.colors=''
 }
 savePrintPref(g)
 drawGroups()
}
function orderPreferences(){
 return `<div class="preference"><h3>Pickup time</h3><div class="choices">${[0,30,60,120].map(n=>pressOption('pickupTime:'+n,n?'+'+n+' min':'ASAP',pickupMinutes===n)).join('')}</div>
 <label>Instructions for the shop<textarea id="orderNote" maxlength="200" rows="2" placeholder="Optional">${esc(instructions)}</textarea></label><small>Pickup time is a preference, not a guaranteed completion time.</small></div>`
}
function orderNote(o){
 return (o.pickupMinutes?row('Pickup time',date((o.paid||o.created)+o.pickupMinutes*60000)):'')+(o.instructions?'<p translate="no">'+esc(o.instructions)+'</p>':'')
}
function summaryCards(o){
 return o.groups.map(g=>{
 const mode=g.mode||(g.colour===g.pages?'Colour':g.colour?'Custom':'B&W')
 const pg=g.pages||g.files.reduce((s,f)=>s+count(f.range,f.pages)*g.copies,0)
 const fileInfo=g.files?.filter(f=>f.name).map(f=>'<small>'+esc(f.name)+' · '+esc(f.range||tr('All'))+(g.mode==='Custom'&&f.colors?' · '+tr('Colour')+' '+esc(f.colors):'')+'</small>').join('')||''
 const mfText=g.manifest?` · ${g.manifest.printedSides} ${tr('sides')} · ${g.manifest.physicalSheetsPlanned} ${tr('sheets')}${g.manifest.arrangement==='REPEAT_PAGE'?' (Repeat)':''}`:''
 return '<div class="printReview"><strong>'+esc(g.name)+' · A4</strong><span>'+tr(mode)+' · '+pg+' '+tr('pages')+mfText+'</span><span>'+tr(g.orientation||'Portrait')+layoutText(g)+' · '+tr(g.duplex?'Double-sided':'Single-sided')+'</span><span>'+tr('Copies')+' × '+g.copies+'</span>'+fileInfo+'</div>'
 }).join('')+orderNote(o)
}
function myOrders(){
 const orders=data.orders||[],pending=orders.filter(o=>['Reserved','PendingReview','Approved','Queued','Printing','Ready'].includes(o.status))
 const ready=orders.filter(o=>o.status==='Ready'),list=orderBucket==='Ready'?ready:orderBucket==='Active'?pending:orders
 const lead=ready[0]||pending[0]||orders[0]
 return `<div class="orderHub"><div class="pageTitle"><div class="eyebrow"><i></i> PrintFlix</div><h1>My orders</h1><p>Track orders, check pickup codes and view receipts.</p></div>
 <div class="orderBento"><div class="leadOrder"><div>${lead?status(lead.status):icon('Package',32)}
 <h2>${lead?esc(shop(lead.shop).name):tr(data.phone?'No orders yet.':'Sign in to PrintFlix')}</h2>
 ${lead?'<p>#'+lead.id+' · '+money(lead.amount)+'</p>'+link('/orders/'+lead.id,tr('View order')+' →','dark'):data.phone?link('/',tr('Find shops'),'dark'):btn('customer','Sign in','dark')}</div><img src="/press.svg" alt=""></div>
 ${data.phone?[['Active',pending.length],['Ready',ready.length]].map(([label,n])=>btn('bucket:'+label,icon(label==='Ready'?'Package':'Clock',26)+'<strong>'+n+'</strong>'+tr(label),'orderStat')).join(''):link('/',icon('MapPin',26)+tr('Find shops'),'orderStat')+link('/help',icon('CircleHelp',26)+tr('Help'),'orderStat')}</div>
 ${data.phone?'<div class="row orderTop"><h2>Order history</h2><div class="toggle">'+['All','Active','Ready'].map(t=>btn('bucket:'+t,tr(t),orderBucket===t?'activeView':'')).join('')+'</div></div><div class="orderHistory">'+orderList(list)+'</div>':''}</div>`
}
function helpPage(){
 const faq=data.cloud?hostedFaq:[
 ['Which files can I print?','Upload PDF, JPG or PNG. Each print group can contain up to 100 MB.'],
 ['Can I print selected pages?','Enter a range like 1,3-5. Use Custom to print only selected pages in colour.'],
 ['How do I collect my prints?','After demo payment, check My orders. Share the four-digit code only with the person collecting your prints.'],
 ['What if the shop is closed?','Choose an online shop or check its opening hours. Your files never move between shops automatically.'],
 ['Pickup, cancellation & privacy','Cancel before printing begins. Missed starts after 15 minutes trigger a demo refund. Collect within three days. No refund for uncollected prints. Report quality issues from your order to request a reprint.'],
 ['How long are files kept?','Files are deleted after successful printing. Only order records remain.'],
 ['When does my trial begin?','Your 30 days start at registration.']]
 return `<section class="supportHub"><div class="pageTitle"><div class="eyebrow"><i></i> PrintFlix</div><h1>How can we help?</h1>${data.cloud?link('/printing-cost-calculator','Estimate A4 printing costs before uploading','pfEstimateLink'):''}<input type="search" id="helpSearch" aria-label="Search help" placeholder="Search help"></div>
 <div class="supportLinks">${[['ShoppingBag','My orders & support','/orders'],['Store','Shop owner','/merchant'],['CreditCard','Plans','/plans']].map(([ic,t,url])=>link(url,icon(ic,26)+'<strong>'+tr(t)+'</strong>'+icon('ChevronRight'),'supportTile')).join('')}</div>
 <div class="helpTopics"><h2>Frequently asked questions</h2><div>${faq.map(([q,a])=>'<details><summary>'+tr(q)+'</summary><p>'+tr(a)+'</p></details>').join('')}<p id="noMatch" hidden>No matching questions</p></div></div></section>`
}
function printerCard(p){
 return `<article class="device stack"><div class="row"><div class="deviceIcon">${icon('Printer',25)}${status(!p.active?'Offline':p.job?'Printing':p.walkEnd>Date.now()?'Walk-in':'Idle',p.active)}</div><label class="switchDevice"><input type="checkbox" ${p.active?'checked':''}><span></span>${tr('Active')}</label></div>
 ${field('Printer name','deviceName',p.name,'required maxlength="50"')}
 <div class="two"><label>Print mode${select('mode',['Both','B&W'],p.mode).replace('>Both<','>'+tr('Colour and B&W')+'<')}</label><label>Order source${select('role',['Both','Walk-in','Online'],p.role).replace('>Both<','>'+tr('Online and walk-in')+'<')}</label></div>
 <div class="row"><small>${tr('Each group stays on one printer.')}</small>${!p.name?btn('removePrinter',icon('Trash2',17)+' '+tr('Remove'),'plain'):''}</div></article>`
}
function printerLimit(){
 const count=$$('#devices input[type=checkbox]:checked').length,max=data.shop.slots===null?Infinity:data.shop.slots||2
 $('#slotCount').textContent=count+' / '+max
 $('#printers button:not([type])').disabled=count>max
 $('#slotWarning').hidden=count<=max
}
function updateShopTab(next){
 if(next===tab)return
 tab=next
 merchant()
}


function counterEstimate(s){
 return ` <section><small>A4 PRINTING · PER PAGE</small><h2>Estimate your print cost</h2>
 <div class="pfRates"><label>Black &amp; white <strong>${money(s.bw)}</strong><input type="number" min="0" max="9999" value="1" data-rate="${Number(s.bw)}"></label>
 <label>Colour <strong>${money(s.color)}</strong><input type="number" min="0" max="9999" value="0" data-rate="${Number(s.color)}"></label></div>
 <div class="row">Estimated total <output aria-live="polite">${money(s.bw)}</output></div>
 <p>Enter page counts for single-sided prints. Confirm the final cost at the counter.</p></section>`
}
