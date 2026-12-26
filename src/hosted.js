let liveOwner,liveSocket,liveTimer
function watchOwner(id){
 if(liveOwner===id)return
 liveOwner=id
 clearTimeout(liveTimer)
 liveSocket?.close()
 if(!id||typeof WebSocket==='undefined')return
 const refresh=async()=>{
  if(liveOwner!==id||document.hidden||busy||dialog.open)return
  const dirty=Array.from(main.querySelectorAll('input')).some(i=>i.type==='checkbox'?i.checked!==i.defaultChecked:i.value!==i.defaultValue)
  if(dirty)return toast('Shop changed in another tab. Reload to see the latest values.')
  const latest=await api('state')
  if(liveOwner!==id||busy||dialog.open)return
  const prior=viewPosition();data=latest;shops=data.shops;render();restorePosition(prior)
 }
 const connect=()=>{
  if(liveOwner!==id)return
  const socket=new WebSocket('wss://'+location.host+'/live')
  liveSocket=socket
  socket.onmessage=event=>{if(event.data==='refresh')refresh().catch(()=>toast('Refresh unavailable'))}
  socket.onclose=()=>{
   if(liveOwner!==id||liveSocket!==socket)return
   liveTimer=setTimeout(async()=>{
    try{await refresh()}catch{}
    if(liveOwner===id)connect()
   },60000+Math.random()*30000)
  }
 }
 connect()
}
// The hosted pilot exposes only operations backed by the hosted API.
function hostedPage(route,id){
 if(route==='shop'&&pfRetailEnabled&&/^\/shop\/[a-z0-9-]{1,90}\/products\/?$/.test(location.pathname)){
  watchOwner(undefined)
  if(documentDraft&&documentDraft.shop.id!==id){releaseDraft(documentDraft);documentDraft=null}
  main.innerHTML='<section class="shopShell" id="retail" aria-live="polite"></section>'
  retail($('#retail'),id)
  return true
 }
 if(documentDraft&&(!['shop','s'].includes(route)||documentDraft.shop.id!==id)){releaseDraft(documentDraft);documentDraft=null}
 const s=data.shop
 if((data.loading||data.loadFailed)&&route==='merchant'&&!s&&!shop(id)){
  main.innerHTML=box(data.loading?'Connecting to your shop…':'Could not load the shop',data.loading?'<div class="pressLoading"><i></i>Checking printer and rates…</div>':btn('refreshState','Try again'))
  return true
 }
 watchOwner(route==='merchant'?s?.id:undefined)

 clearInterval(pcTimer)
 if(location.hostname==='printflix.printflix-inkora.workers.dev'){location.replace('https://printflix.in'+location.pathname+location.search+location.hash);return true}
 if(route==='admin'){staffScreen();return true}
 if(route==='partner'&&id==='login'){partnerSignIn();return true}
 if(route==='partner'){
  main.innerHTML='<div class="pfPartnerForm"><section class="pfStory pfGsapItem" data-stagger="0"><div><img class="pfMegaphone" src="/referral.svg" alt=""><span class="pfKicker"><i></i>Partner Program</span><h1>Introduce a local shop</h1><p>PrintFlix routes customer files to a local shop’s printer. Help owners set up their QR, prices and printer. Approved partners can refer shops for eligible plans and wholesale purchases. A referral alone earns no commission. Payouts are paused.</p><div class="actions">'+link('/partner/login','Partner sign in','dark')+link('/partners','See rewards by plan','outline')+'</div></div>'+box('Apply as a partner',form('joinProgram',partnerFields()+field('Your name','applicant','','required minlength="2" maxlength="65"')+field('City','place','','required minlength="2" maxlength="65"')+field('Email','email','','required type="email" maxlength="120"')+'<label class="check"><input type="checkbox" required name="agreed"> I agree to the '+link('/partner-terms','partner terms')+' and '+link('/privacy','privacy policy')+'</label>','Submit application'))+'</section>'+partnerHeroBenefitsVisual()+'</div>'
  document.title='PrintFlix · Partner application';setupGsapMotion?.();return true
 }
 if(data.publishedCatalog?.unavailable&&['plans','partners','for-shops'].includes(route)){
  main.innerHTML=box('Plan information unavailable','Please refresh to check current offers.');return true
 }
 if(route==='plans'){
  document.title='Print shop plans and pricing · PrintFlix'
  main.innerHTML=shopPlans()
  showcaseMotion($('.planShop'))
  return true
 }
 if(route==='for-shops'){
  document.title='Print shop software for QR orders and automatic printing · PrintFlix'
  main.innerHTML=ownerGuide()
  observeChat()
  animateShopDesk()
  showcaseMotion($('.ownerShow'))
  return true
 }
 if(route==='register'||route==='login'&&id==='register'){

  main.innerHTML=shopRegistration((typeof URLSearchParams==='undefined'?'':new URLSearchParams(location.search||'').get('ref')||'').trim().slice(0,64))
  main.querySelectorAll('.signupExtras,[name="ownerName"],[name="ownerPhone"]').forEach(el=>(el.closest('label')||el).remove())
  main.querySelector('[name="termsAccepted"]').checked=false
  main.querySelector('#signupTitle').insertAdjacentHTML('afterend','<p>Your shop stays private until you publish your rates. Registration never starts billing. Eligible shops can activate a free 30-day trial under Subscription. No card or automatic debit.</p>'+link('/plans','Compare plans','outline'))
 }else if(route==='login'||route==='merchant'&&!s){
  if(route==='merchant'&&id)afterLogin=()=>go('/merchant/'+encodeURIComponent(id))
  main.innerHTML=access(true,false,false)
  main.querySelectorAll('.accessForm details,.accessForm small,.accessForm .actions').forEach(el=>el.remove())
  main.querySelector('.accessForm').insertAdjacentHTML('beforeend',(pfRecoveryLinkEnabled?'<a href="/recover">Forgot password?</a>':'')+link('/register','Register a new shop','outline'))

 }else if(route==='download')main.innerHTML=downloadPC()+partnerInvite()
 else if(route==='merchant'){
  if(!tabs.includes('Inventory'))tabs.push('Inventory')
  if(!tabs.includes('Sales'))tabs.push('Sales','Online orders','Pay at Shop','Offline sales','Reports','Wholesale Store')
  tab=tabs[cloudPaths.indexOf(id)]||tabs[0]
  const {tabIcons,ownerBottomNav,ownerDrawerHtml}=ownerNavigation(s)
  const groups=[['Business overview',['overview','sales','orders','online','cash','offline','queue']],['Printing operations',['printers','pricing','devices','analytics']],['Finance',['payments','reports','profit','subscription','kyc']],['Shop management',['products','inventory','wholesale','hours','qr','coupons','whatsapp']],['Administration',['team','settings','support']]]
  const links=groups.map(([label,paths])=>'<small>'+label+'</small>'+paths.map(path=>{const i=cloudPaths.indexOf(path),t=tabs[i];return btn('tab:'+i,icon(tabIcons[i])+tr(t),tab===t?'dark':'plain',tab===t?'aria-current="page"':'')}).join('')).join('')
  const products=productList(data.counter)
  const url='/s/'+s.slug,code='/qr?shop='+s.slug
  const settings=box('A4 rates', '<p>'+esc(s.address)+' &middot; '+esc(s.pin)+'</p>'+form('cloudSettings',
   '<input type="hidden" name="version" value="'+s.version+'">'+field('Black and white per page (INR)','bw',s.bw/100,'type="number" min="0.01" step="0.01" max="1000" required')+
   field('Colour per page (INR)','color',s.color/100,'type="number" min="0.01" step="0.01" max="1000" required')+
   '<label class="check"><input name="published" type="checkbox" '+(s.published?'checked':'')+'>Publish the shop page. Choose public or QR only in Overview.</label>','Save shop settings'))
  const qr=box('Shop QR code',s.published?'<img width="216" height="216" src="'+code+'" alt="Your shop QR code"><small style="overflow-wrap:anywhere">https://printflix.in'+url+'</small><div class="actions">'+link(url,'Open shop','outline')+'<a class="dark" download="PrintFlix.svg" href="'+code+'">SVG</a><a class="dark" download="PrintFlix.png" href="'+code+'&amp;format=png">PNG</a></div>':'<p>Publish your shop to activate its permanent QR link.</p>'+link('/merchant/pricing','Set rates and publish','dark'))
  let content
  switch(id){
  case 'qr':content=s.published?'<div class="posterStudio"><img class="posterProof" src="'+code+'&amp;poster=1" alt="Printable counter poster for '+esc(s.name)+' with shop and partner QR codes">'+box('Shop QR poster','<p>Display this A4 poster at the counter. The large code opens your shop. The smaller code explains partner rewards.</p><a class="dark" download href="'+code+'&amp;poster=1&amp;format=pdf">Download A4 PDF</a><a class="outline" download href="'+code+'&amp;poster=1&amp;format=png">Download poster PNG</a>'+link(url,'Open shop page','outline')+'<small>Need just the shop code?</small><div class="actions"><a class="outline" download="PrintFlix.svg" href="'+code+'">SVG</a><a class="outline" download="PrintFlix.png" href="'+code+'&amp;format=png">PNG</a></div>')+'</div>':qr;break
  case 'pricing':content=settings;break
  case 'hours':content=schedule({...s,hours:validHours(s.hours)});break
  case 'inventory':content=shopTools(id,s,products)+box('Stock at the counter',
   (data.stock.length?data.stock.map(item=>row(esc(item.sku),esc(item.units))).join(''):'<p>Add the paper or supplies currently on hand.</p>')+
   form('stock','<input type="hidden" name="event" value="'+crypto.randomUUID()+'">'+field('Item','item','','maxlength="60" required placeholder="A4 paper"')+field('Units added (+) or used (-)','delta','','type="number" min="-1000000" max="1000000" step="1" required')+'<small>Manual counts only. No automatic purchases.</small>','Record change'))+box('Recent movements',data.stockHistory.map(x=>row(esc(x.sku)+' / '+date(x.created_at),esc(x.units))).join('')||'No changes yet.');break
  case 'products':if(pfRetailEnabled){content='<section id="retail" aria-live="polite"></section>';break}content=shopTools(id,s,products)+box('Products',products.map((p,i)=>row(esc(p.name),money(p.price)+' '+btn('removeProduct:'+i,'Remove','plain'))).join('')+form('addProduct',field('Product name','name','','maxlength="60" required')+field('Price (INR)','price','','type="number" min="0.01" step="0.01" required'),'Add product'));break
  case 'devices':case 'printers':content=(id==='devices'?deviceGuide():'<div class="printerGrid">')+box(id==='devices'?'Connect Windows':'Printer readings','<p>'+(id==='devices'?'Install the agent, generate a pairing code and enter it on your shop PC.':'Readings come from Windows. Unsupported counters stay blank. Pairing alone does not enable automatic dispatch.')+'</p><div class="stack" id="pcList">Checking connection...</div>'+btn('cloudPair','Pair a Windows PC','dark'))+(id==='devices'?downloadPC():box('A4 prices',row('Black & white',money(s.bw))+row('Colour',money(s.color))+link('/merchant/pricing','Edit rates','outline')+link('/merchant/devices','Download and set up agent','outline'))+'</div>');break
  case 'settings':content=mapSettings(s)+(pfContactEnabled?box('Change owner email',
   '<p>Sign in again first. Verify both addresses to change your login. For shared partner or HQ accounts, contact support.</p>'+
   form('contactEmail',field('New email','email','','type="email" maxlength="120" required')+'<label class="check"><input type="checkbox" name="confirm" value="yes" required>I have access to both inboxes.</label>','Request verification')):'')+box('Notifications',btn('push:menu','Manage push notifications','outline'))+box('Shop profile',row('Name',esc(s.name))+row('Address',esc(s.address))+row('PIN',esc(s.pin))+link('/merchant/hours','Change opening hours','outline')+btn('cookies:open','Cookie settings','outline'))+settings;break
  case 'analytics':content=reportPanel('analytics')+'<div class="pfDeskGrid counterBoard">'+walkinForm()+'<div class="stack">'+deviceSummary('Printer counters')+walkinHistory()+'</div></div>';break
  case 'profit':content=reportPanel('profit')+box('Profit report','<p>Estimate the margin on one A4 job using your listed rates.</p>'+form('margin',field('Black and white pages','bw',0,'type="number" min="0" required')+field('Colour pages','color',0,'type="number" min="0" required')+field('Total job cost (INR)','cost',0,'type="number" step="0.01" min="0" required')+'<output id="marginResult"></output>','Calculate margin'));break
  case 'coupons':content=couponPreview(s);break
  case 'sales':content=reportPanel('sales')+receiptHistory();break
  case 'online':content=box('Online payments','Gateway checkout is paused. Orders submitted online with Pay at Shop are listed below.')+counterOwnerOrders();break
  case 'offline':content='<div id="pcList">Reading printer meters…</div>'+walkinForm()+walkinHistory()+reportPanel('analytics');break
  case 'cash':content=cashControls()+counterOwnerOrders()+cashHistory();break
  case 'reports':content=reportPanel('reports');break
  case 'wholesale':content='<div id="supplyShop" class="stack">Loading wholesale store…</div><details><summary>Explore categories and savings</summary>'+supplyDesk(s)+'</details>';break
  case 'orders':content=activeQueue()+cashControls()+counterOwnerOrders()+walkinHistory();break
  case 'queue':content=activeQueue()+counterOwnerOrders(true)+box('Automatic print queue',!data.report?'Dispatch status unavailable.':data.report.dispatch?'Enabled for approved uploads on enrolled printers. An assigned printer must confirm its identity before printing.':'Dispatch is off. Check printer enrollment and shop settings.');break
  case 'payments':content=reportPanel('payments')+bankPanel()+receiptHistory();break
  case 'team':case 'kyc':case 'whatsapp':case 'subscription':case 'support':content=shopTools(id,s,products);break
  default:content=ownerSnapshot(s,products,qr)
  }
  if (id==='settings'||id==='pricing')content=counterSettings()+acceptanceSettings()+content
  const section=cloudPaths.includes(id)?id:'overview'
  if(section==='qr'&&s.published&&s.listed===true){
   const shopUrl='https://printflix.in/s/'+encodeURIComponent(s.slug)
   const snippet='<a href="'+shopUrl+'">Order prints at '+esc(s.name)+'</a>'
   content+=box('Link to your shop','<p>Use your shop link on your website or business profile.</p><label>Shop link<input readonly value="'+esc(shopUrl)+'"></label><details><summary>HTML for your website</summary><textarea readonly rows="3">'+esc(snippet)+'</textarea></details>')
  }
  if(section==='support')content='<div id="supportDesk" class="panel stack">Loading your requests…</div>'+content
  if(['settings','hours','pricing','qr','orders','queue'].includes(section))content=counterBanner(s)+content
  const pageTitle='<div class="pfDeskTitle"><h2>'+icon(tabIcons[cloudPaths.indexOf(section)],22)+esc(tr(tab))+'</h2>'+(!(section==='products'&&pfRetailEnabled)&&!['orders','queue','cash','online'].includes(section)?btn('refreshState',icon('RefreshCw',16)+' Refresh','outline'):'')+'</div>'
  const scroll=$('.dashboard aside')?.scrollTop||0
  main.innerHTML='<div class="dashboard pfDesk"><aside aria-label="Shop sections"><div class="shopRail"><strong>'+esc(s.name)+'</strong><small>PIN '+esc(s.pin||'—')+'</small></div>'+links+'</aside><div id="dash" class="stack" data-section="'+section+'">'+pageTitle+content+'</div></div>'+ownerBottomNav+ownerDrawerHtml
  if(section==='products'&&pfRetailEnabled)retail($('#retail'))
  if(section==='support')caseDesk($('#supportDesk'),'ownerDesk')
  if(section==='wholesale')supplyShop(s)
  if(section==='subscription')loadReferral()
  watchInbox(section,s)
  const side=$('.dashboard aside')
  if(side){side.scrollTop=scroll;const active=side.querySelector('.dark');if(active?.getBoundingClientRect){const delta=active.getBoundingClientRect().top-side.getBoundingClientRect().top;if(delta<0||delta+active.offsetHeight>side.clientHeight)side.scrollTop+=delta-side.clientHeight/2}}
  if(section==='orders'&&location.search){
   const id=new URLSearchParams(location.search).get('number'),input=$('.pfOrderFilter input')
   if(id&&input){input.value=id;applyOrderFilter({target:input});input.scrollIntoView({block:'center'})}
  }
  if(!id||['overview','offline','analytics','printers','devices','team','subscription'].includes(id)){showPCs();pcTimer=setInterval(showPCs,15000);}
  if(id==='settings')mountOwnerMapPicker?.(s)
 }else if(route==='s'||route==='shop'){
  main.innerHTML='<div id="publicShop" aria-busy="true"><div class="shopWait" role="status"><span>Checking printer and rates…</span><i></i><i></i></div></div>'
  const target=main.querySelector('#publicShop')
  if(target)v1Get('/v1/public/shops/'+encodeURIComponent(id)).then(x=>{
   if(!target.isConnected)return
   document.title='PrintFlix · '+x.name
   target.innerHTML=publicCounter(x)+partnerInvite()
   target.setAttribute?.('aria-busy','false')
   watchShop(target,x,id)
   if(scanTransfer?.shop===id&&!x.ordering?.payAtShop)recoverScan()
   if(x.ordering?.payAtShop){
    documentDraft??=newCart(x)
    documentDraft.shop=x
    drawDocuments()
    if(scanTransfer?.shop===id)receiveScan(id)
   }
  }).catch(()=>{target.setAttribute?.('aria-busy','false');if(target.isConnected&&scanTransfer?.shop===id)recoverScan();if(target.isConnected)target.innerHTML=box('Shop unavailable','<p>Check the link or refresh to try again.</p>'+btn('refreshState','Retry','outline')+link('/','All shops','dark'))})
 }else if((route==='orders'||route==='track')&&!id){
  main.innerHTML=orderHub()
  openPrivateReceipt()
 }else if(['track','orders'].includes(route))main.innerHTML=box(({admin:'Administration',partner:'Partner portal',orders:'My orders',track:'Order tracking'})[route],'<p>Access is paused during the pilot.</p>'+link('/help','Help','outline'))
 else return false
 document.title='PrintFlix · '+(main.querySelector('h1,h2')?.textContent||'Shop directory')
 return true
}

const cloudPaths='overview orders printers analytics payments subscription settings support queue pricing hours qr coupons profit devices kyc team whatsapp products inventory sales online cash offline reports wholesale'.split(' ')
let pcTimer
const productList=x=>Array.isArray(x.products)?x.products.filter(p=>typeof p?.name==='string'&&Number.isSafeInteger(p.price)):[]
const validHours=x=>Array.isArray(x)&&x.length===7&&x.every(h=>h&&[h.from,h.to].every(t=>typeof t==='string'&&/^[0-9]{2}:[0-9]{2}$/.test(t)))?x:[]
function downloadPC(){
 return box('PrintFlix for Windows · v__WINDOWS_RELEASE__','<details class="trustGuide"><summary>Windows download warning &amp; privacy</summary><p>Use printflix.in only. If Edge says this file is uncommon, check the source, version and SHA-256 below. Only for a verified match, open the download menu and select Keep. Stop if flagged unsafe or the hash differs.</p><code>__SETUP_HASH__</code><p>The agent reads printer identity, status, page counters and job information. It processes approved print files on this PC. Windows and printer queues can hold copies. No payment is recorded by reading the meter.</p></details><p>Already installed? Keep PrintFlix running in the tray. It checks for signed updates at startup and periodically while open. Approve the Windows prompt when the printer is idle. Under Settings &amp; support, turn on Keep awake on AC to prevent idle sleep while plugged in. Manual sleep and lid close still pause printing.</p><p>For a new PC, install the agent and enter your pairing code in Pair shop.</p><a href="/download/PrintFlixSetup.exe" class="dark" download>Download Windows installer</a>'+(location.pathname==='/download'?link('/merchant/devices','Device setup','outline'):''))
}
function enrollmentRows(devices,printers){
 if(!Array.isArray(printers))return '<p>Printer approval status unavailable.</p>'
 if(!printers.length)return '<p>No eligible printer reported. Use the dispatch-enabled Windows service with an idle A4 IPP printer.</p>'
 return box('Printer approval','<p>Match the printer UUID on the shop network before enabling it. This permits real paper output when dispatch is active.</p>'+printers.map(p=>{
  const pc=devices.find(d=>d.device===p.device)
  const recent=p.lastPoll&&Date.now()-Date.parse(p.lastPoll)<90000
  const capabilities=p.colour==null||p.duplex==null?'':row('Last reported options',(p.colour?'Colour + B&W':'B&W only')+' · '+(p.duplex?'Duplex supported':'Single-sided only'))
  const service=p.serviceSeen&&Date.now()-Date.parse(p.serviceSeen)<90000
  const fresh=p.summarySeen&&Date.now()-Date.parse(p.summarySeen)<90000
  const routing=p.enabled?row('Windows service',service?'Recently connected':p.serviceSeen?'Last contact '+date(p.serviceSeen):'Awaiting heartbeat')+
   row('Printer check',fresh?esc(p.reportedStatus||'Unknown'):'Waiting for a fresh reading')+
   row('Last idle request',p.lastPoll?date(p.lastPoll):'None recorded')+
   (recent?'<small>Agent recently requested work. Check each order for its print result.</small>':'<small>No recent request for work. Check the Windows service, paper, queue and IPP connection. A busy printer waits until idle.</small>'):''
  const button=p.enabled?btn('printerOff:'+p.device+':'+p.printer,'Disable routing','outline'):
    pc?.online?btn('printerOn:'+p.device+':'+p.printer,'Approve printer','dark'):'Awaiting connected PC'
  return '<details class="printerFold" '+(p.enabled?'open':'')+'><summary>'+esc(p.name||pc?.pc||'Disconnected PC')+' · '+(p.enabled?'Approved':'Disabled')+'</summary><div class="stack printerRoute">'+(p.name?'<small>'+esc(pc?.pc||'Disconnected PC')+'</small>':'')+
   '<code style="overflow-wrap:anywhere">'+esc(p.printer)+'</code>'+capabilities+printerRoute(p)+routing+button+'</div></details>'
 }).join(''))
}
function receiptHistory(){
 return '<div class="pfDeskGrid receiptHistory">'+cashHistory()+walkinHistory()+'</div>'
}
function deviceSummary(title){
 return `<section class="panel stack pfMonitor">
  <div class="row"><h3>${tr(title)}</h3>${link('/merchant/printers',tr('Printers')+icon('ChevronRight',15),'pfInline')}</div>
  <div class="stack" id="pcList" tabindex="0" aria-label="${tr(title)}" aria-live="polite">Checking connection…</div>
  ${link('/merchant/devices',icon('Monitor',17)+' '+tr('Device setup'),'outline')}
 </section>`
}
async function showPCs(){
 const el=$('#pcList')
 if(!el||document.hidden)return
 try{
  const [{devices},printers]=await Promise.all([api('deviceStatus'),api('printerEnrollment').catch(()=>null)])
  if(!el.isConnected||el.querySelector('form:focus-within')||[...el.querySelectorAll('form input[type="checkbox"]')].some(i=>i.checked!==i.defaultChecked))return
  if($('#deviceLimits'))showDeviceLimits(devices,printers)
  const meters=copyMeters(printers)
  if($('#dash')?.dataset.section==='offline'){el.innerHTML=meters;return}
  // Keep enrolment, disconnect and routing controls on the device management pages.
  if(el.closest('.pfMonitor')){
   const top=el.scrollTop
   const pcs=devices.map(d=>'<div class="pcBrief">'+row(esc(d.pc),status(tr(d.online?'Connected':'Offline'),d.online))+
    (d.online?d.local.map(q=>row(esc(q.name),esc(q.status))).join(''):'')+'</div>').join('')
   el.innerHTML=(pcs||'<small>'+tr('No PCs paired yet')+'</small>')+meters
   el.scrollTop=top
   return
  }
  const top=el.scrollTop,folds=new Map([...el.querySelectorAll('.printerFold')].map(v=>[v.querySelector('summary').textContent,v.open]))
  el.innerHTML=meters+(devices.length?row('PCs online',devices.filter(d=>d.online).length+' / '+devices.length)+row('Reported printers',devices.reduce((n,d)=>n+d.local.length,0)):'')+(devices.map(d=>box(esc(d.pc),row(d.version?'v'+esc(d.version):'Windows',status(d.online?'Connected':'Offline',d.online))+
   (/^0\.4\.[0-9]$/.test(d.version)?'<p>This version monitors printers only. Auto-update checks for a published release. Customer printing needs a newer agent and an approved printer.</p>':'')+
   (d.seen?'Last contact '+date(d.seen):'Waiting for heartbeat')+
   (d.local.map(q=>row(esc(q.name),esc(q.status))+row('Impressions',q.impressions??'Unavailable — driver or printer did not report')+row('Ink',esc(q.ink||'Not reported'))+(/trustfailure/i.test(q.ink+' '+q.status)?'<small>IPP certificate trust failed. Check the printer host, certificate validity and trusted issuer; secure transport remains enforced.</small>':'')).join('')||'<small>'+(d.online?'No fresh printer readings':'Printer readings stale while PC is offline')+'</small>')+btn('unpairPC:'+d.device,'Disconnect','outline'))).join('')||'<div class="pfNoDevice">'+icon('Monitor',24)+'<span>No PCs paired yet</span></div>')
  el.insertAdjacentHTML('beforeend',enrollmentRows(devices,printers))
  for(const v of el.querySelectorAll('.printerFold'))v.open=folds.get(v.querySelector('summary').textContent)??v.open
  el.scrollTop=top
 }catch{el.textContent='Connection check failed. Retrying...'}
}
async function saveCounter(patch){
 await api('counter',{...patch,version:data.counter.version||0})
 await sync();render();toast('Shop updated')
}

function partnerInvite(){
 return '<section class="partnerInvite"><img width="150" height="127" src="/referral.svg" alt=""><div><small>PRINTFLIX PARTNERS</small><h2>Refer a shop. ₹50 on Cyan.</h2><p>For the first verified Cyan monthly payment. Pilot payouts are paused.</p></div>'+link('/partners','See rewards '+icon('ArrowRight',17),'outline')+'</section>'
}

async function bootPublic(){
 const initial=data
 try{
  const latest=await api('state')
  if(data!==initial)return
  data=latest;shops=data.shops
 }catch{
  if(data!==initial)return
  data.loading=false;data.loadFailed=true
  if(data.shop){toast('Refresh failed. Showing the last loaded data.');return}
 }
 if(['/','/shops'].includes(location.pathname)){
  if(!dialog.open&&!pubMenuOpen)shell()
  if($('#results'))cards()
 }else if(/^\/merchant(\/|$)/.test(location.pathname))render()
 else if(!pubMenuOpen&&!dialog.open)shell()
}

function supportsPush(){
 return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
}
async function disablePush(){
 if(!supportsPush())return
 const reg=await navigator.serviceWorker.getRegistration()
 const sub=await reg?.pushManager.getSubscription()
 if(sub){
  try{await api('ownerPush',{action:'off',endpoint:sub.endpoint})}
  finally{await sub.unsubscribe()}
 }
}
async function pushAction(mode){
 if(!data.shop)return
 if(!supportsPush())return modal('Shop notifications','<p>Open PrintFlix in a browser with Web Push support. On iPhone, add it to your Home Screen first.</p>')
 if(mode==='off'){await disablePush();dialog.close();return toast('Notifications off on this device')}
 if(mode==='on'&&await Notification.requestPermission()!=='granted')return toast('Allow notifications in your browser settings to use alerts.')
 const reg=await navigator.serviceWorker.register('/push-sw.js',{scope:'/'})
 await navigator.serviceWorker.ready
 let sub=await reg.pushManager.getSubscription()
 if(mode==='on'){
  const {publicKey}=await api('ownerPush',{action:'key'})
  const key=Uint8Array.from(atob(publicKey.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
  await api('ownerPush',{action:'on',endpoint:sub.endpoint})
  dialog.close();return toast('Shop alerts enabled')
 }
 const on=sub&&(await api('ownerPush',{action:'status',endpoint:sub.endpoint})).enabled
 return modal('Shop notifications','<p>Get a device alert when stock, prices, products or business hours change. Order alerts will be available when checkout opens.</p>'+btn('push:'+(on?'off':'on'),on?'Turn off on this device':'Enable on this device','dark'))
}

function mapSettings(s){
 const coord='type="number" step="any" required'
 const osmHref=hasPoint(s)?'https://www.openstreetmap.org/?mlat='+Number(s.lat)+'&amp;mlon='+Number(s.lon)+'#map=17/'+Number(s.lat)+'/'+Number(s.lon):'https://www.openstreetmap.org/'
 return box('Shop map pin','<p>Click on OpenStreetMap to drop your shop pin, or use your phone GPS at the counter. Published shops show this exact pin to customers.</p><div id="ownerMapNotice" role="status" hidden>Map is slow. Use GPS or enter coordinates. '+btn('retryMap','Retry map','outline')+'</div><div id="ownerAtlas" class="ownerAtlas" aria-label="Pick shop location on OpenStreetMap"><div id="ownerTiles"></div><div id="ownerPins"></div><div class="controls">'+btn('ownerMapZoom:1','+','','aria-label="Zoom in"')+btn('ownerMapZoom:-1','−','','aria-label="Zoom out"')+'</div><a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></div>'+form('savePin','<div class="actions">'+btn('pinHere',icon('LocateFixed',16)+' Use current location','outline')+'<a id="ownerOsmLink" class="maplink" target="_blank" rel="noopener noreferrer" href="'+osmHref+'">'+icon('Navigation',15)+' Preview on OpenStreetMap</a></div><div class="two">'+field('Latitude','lat',s.lat??'',coord+' min="-85" max="85"')+field('Longitude','lon',s.lon??'',coord+' min="-180" max="180"')+'</div>','Save map pin')+(hasPoint(s)?btn('clearPin','Remove pin','plain'):''))
}
let staffExpiry
function staffGate(code=false,email=""){
 if(location.pathname.split('/')[1]!=='admin')return
 main.innerHTML='<div class="pfGate">'+box('Admin sign in',code?form('staffVerify','<p>Enter your emailed code here within five minutes. Check Spam if needed.</p>'+field('One-time code','code','','type="password" inputmode="numeric" maxlength="10" autocomplete="one-time-code" required'),'Verify')+form('staffStart','<input type="hidden" name="email" value="'+esc(email)+'"><small>Use the latest code in this tab.</small>','Resend code')+btn('staffReset','Start again','plain'):form('staffStart',field('Administrator email','email','','type="email" required'),'Send sign-in code'))+'</div>'
 if(code){const resend=$('#staffStart button');resend.disabled=true;resend.textContent='Resend available in 1 min';setTimeout(()=>{resend.disabled=false;resend.textContent='Resend code'},60000)}
}
async function staffScreen(){
 clearTimeout(staffExpiry)
 main.innerHTML='<progress aria-label="Checking access"></progress>'
 const marker=main.firstChild
 try{
  const x=await api('staffView')
  if(main.firstChild!==marker)return
  staffExpiry=setTimeout(()=>staffGate(),Math.max(0,x.until-Date.now()))
  const controls=await api('staffControls')
  if(main.firstChild!==marker)return
  const review=box('Partner applications',x.applications.map(v=>'<article class="panel stack"><strong>'+esc(v.name)+' · '+esc(v.city)+'</strong><span>'+esc(v.email)+' · '+esc(v.status)+'</span><div class="actions">'+btn('review:'+v.id+':Shortlisted','Shortlist','dark')+btn('review:'+v.id+':Declined','Decline','outline')+'</div></article>').join('')||'No applications yet.')
  const audience='<label>Recipients<select name="audience">'+(x.audiences||[{label:'All',enabled:x.sending}]).map(o=>'<option value="'+esc(o.label)+'">'+esc(o.label)+(o.enabled?' · opted in':' · preview only')+'</option>').join('')+'</select></label>'
  const mail=box('Bulk email',form('staffPreview',audience+field('Subject','subject','','required maxlength="100"')+'<label>Message<textarea name="message" required maxlength="2500" placeholder="Short, clear announcement for PrintFlix shops or partners"></textarea></label><div class="pfPresetRow"><small>Quick button preset:</small>'+btn('mailPreset:View plans:/plans','View plans','outline')+btn('mailPreset:For print shops:/for-shops','For shops','outline')+btn('mailPreset:Apply as partner:/partners','Partners','outline')+btn('mailPreset:Find shops:/','Find shops','outline')+'</div><div class="two">'+field('Button text','label','View plans','required maxlength="40"')+field('PrintFlix link','url','https://printflix.in/plans','required')+'</div>','Preview email')+'<div id="mailProof" class="pfMailProof"></div>'+(x.sending?'<div id="mailConfirm"></div>':'<p>Drafts only. Sending requires a connected Brevo key and an opted-in PrintFlix list.</p>'))
  opsBoard(controls,review,compliancePanel(x),mail)
 }catch{if(main.firstChild===marker)staffGate()}
}
async function cloudForm(key,b,f){
 if(key==='staffVerify')f.reset()
 const result=await api(key,b)
 if(!f.isConnected)return
 if(key==='staffDraft'){toast('Draft saved');return staffScreen()}
 if(key==='staffStart')return staffGate(true,b.email)
 if(key==='staffProduct'){toast('Product saved');return staffScreen()}
 if(key==='staffVerify')return staffScreen()
 if(key==='staffPreview'){
  $('#mailProof').innerHTML=result.html.replace('href="{{ unsubscribe }}"','aria-disabled="true"')
  if($('#mailConfirm'))$('#mailConfirm').innerHTML=result.enabled?form('staffSend','<input type="hidden" name="ref" value="'+esc(result.ref)+'"><label class="check"><input type="checkbox" name="confirm" value="yes" required>Send this preview to '+esc(result.audience)+' · opted-in recipients</label>','Send campaign'):'Preview only. This audience is not connected.'
  return
 }
 if(key==='staffSend'){f.remove();return toast('Campaign submitted to Brevo')}
 if(key==='savePin'){await sync();render();return toast('Map updated')}
 if(key==='joinProgram')main.innerHTML=box('Application received','<p>Thanks for applying. Your details are with PrintFlix for review.</p>'+link('/partner/login','Verify email and view status','dark'))
}

function watchShop(target,shop,id){
 async function refresh(){
  if(!target.isConnected||!target.querySelector('.pressShop'))return
  if(!document.hidden&&!documentDraft?.lock)try{
   const next=await v1Get('/v1/public/shops/'+encodeURIComponent(id))
   if(!target.isConnected||!target.querySelector('.pressShop')||documentDraft?.lock)return
   const p=next.ordering,old=shop.ordering
   if(p&&JSON.stringify(old)!==JSON.stringify(p)){
    shop.ordering=p
    if(!documentDraft?.items.length&&!target.querySelector('details[open]')){
     target.innerHTML=publicCounter(shop)+partnerInvite()
     if(p.payAtShop){
      documentDraft??=newCart(shop)
      documentDraft.shop=shop
      drawDocuments()
     }
    }else{
     const badge=target.querySelector('.shophero .badge')
     if(badge)badge.outerHTML=status(shopOrderLabel(shop),p.payAtShop)
     target.querySelector('#shopEta').innerHTML=p.payAtShop?pickupClock(p.eta,true):'<p>Orders paused. Your files are still here.</p>'
     const bring=target.querySelector('#counterRequest')
     if(bring){
      bring.querySelector('button.dark').disabled=!p.payAtShop
      bring.querySelector('option[value=yes]').disabled=p.colour===false
     }
     if(documentDraft?.items.length){
      if(['colour','duplex','colourDuplex'].some(k=>p[k]!==old?.[k]))drawDocuments()
      else updateDocumentQuote()
     }
    }
   }
  }catch{} // Admission is checked again in the order transaction.
  if(target.isConnected)setTimeout(refresh,12000)
 }
 setTimeout(refresh,12000)
}
function publicCounter(s){
 const items=productList(s),hours=validHours(s.hours)
 return `<div class="shopShell pressShop">${counterHeading(s)}
 <div class="pfCounter pfPublicOrder">
 <section><div id="shopEta">${pickupClock(s.ordering?.eta,true)}</div>${counterIntake(s,s.ordering)}${link('/orders',icon('FileText',22)+'<span><b>Track an order</b><small>Enter your order number</small></span>'+icon('ArrowRight',18),'pressTrack')}</section>
 <div class="stack pressInfo">${box('A4 rates per side',row('Black & white',money(s.bw))+row('Colour',money(s.color))+
 '<details><summary>Estimate price</summary>'+counterEstimate(s)+'<small>This calculator is separate from your order.</small></details>')}
 ${box('Visit the shop',locationDetails({notice:s.notice,hours:hours.length?hours:null})+(hours.length?'':'<p>Hours have not been listed.</p>')+externalMap(s))}
 ${pfRetailEnabled?link('/shop/'+s.id+'/products','Shop stationery →','outline'):items.length?box('At the counter',items.map(p=>row(esc(p.name),money(p.price))).join('')):''}</div></div></div>`

}
document.addEventListener?.('input',e=>{
 if(!e.target.matches?.('.pfRates input'))return
 const area=e.target.closest('section'),fields=[...area.querySelectorAll('[data-rate]')]
 area.querySelector('output').textContent=fields.every(f=>f.validity.valid)?money(fields.reduce((sum,f)=>sum+Number(f.value)*Number(f.dataset.rate),0)):'Use whole pages, 0–9999'
})
function ownerSnapshot(s,products,qr){
 const cfg=data.orderSettings
 const available=cfg?status(cfg.available?'Accepting requests':'Not taking requests',cfg.available):status('Settings unavailable',false)
 const shortcuts=[['pricing','SlidersHorizontal','A4 rates',money(s.bw)+' / '+money(s.color)],['inventory','Package','Inventory',Array.isArray(data.stock)?data.stock.length+' items':'Unavailable'],['products','ShoppingBag','Products',products.length+' listed'],['hours','Clock','Hours','Edit schedule'],['profit','ChartColumn','Profit','Estimate margin'],['analytics','Store','Walk-ins','Record a sale']]
 const recent=counterData().slice(0,24)
 const requests=Array.isArray(data.counterOrders)?recent.map(o=>link('/merchant/orders?number='+encodeURIComponent(o.number||o.id),
  '<span><b>#'+esc(o.number||o.reference||o.id.slice(0,8))+'</b><small>'+esc(date(o.created_at))+'</small></span><span>'+esc(counterState(o))+'</span><strong>'+money(o.quote.totalPaise)+'</strong>'+icon('ChevronRight',16),'pfRecentItem')).join('')||
  '<div class="pfEmpty">'+icon('ShoppingBag',24)+'<strong>No counter requests yet</strong><p>'+(cfg?.available?'Share your shop QR to receive requests.':'Check your opening hours and Pay at Shop settings.')+'</p></div>':'<p>Requests unavailable. Refresh to retry.</p>'
 return counterBanner(s)+activeQueue()+reportPanel('overview')+link('/merchant/wholesale','Wholesale Store →','outline')+`
 <div class="pfDeskGrid recentBoard counterBoard">
  <div class="stack">
  <section class="panel stack pfRequests">
   <div class="row"><h3>Recent requests</h3>${link('/merchant/orders','All orders '+icon('ArrowRight',15),'pfInline')}</div>
   <div class="recentScroll" tabindex="0" aria-label="${tr('Recent requests')}">${requests}</div>
   <div class="row">${available}${link('/merchant/queue','View queue '+icon('ChevronRight',15),'pfInline')}</div>
  </section>
   <section class="pfTools">${shortcuts.map(([path,ic,t,v])=>link('/merchant/'+path,icon(ic,20)+'<span><b>'+esc(t)+'</b><small>'+esc(v)+'</small></span>','pfShortcut')).join('')}</section>
   ${counterSettings()}
  </div>
  <div class="stack">${deviceSummary('Connected PCs')}<div class="pfQrHome">${qr}</div></div>
 </div>`
}

function printerRoute(p){
 if(!p.enabled||p.allowMono==null||p.colour==null)return ''
 const option=(key,label,checked,cap)=>'<label class="check"><input type="checkbox" name="'+key+'" '+(checked&&cap?'checked ':'')+(cap?'':'disabled ')+'>'+tr(label)+'</label>'
 return form('routePrinter','<input type="hidden" name="device" value="'+esc(p.device)+'"><input type="hidden" name="printer" value="'+esc(p.printer)+'"><div class="routeChoices">'+option('mono','B&W',p.allowMono,true)+option('colour','Colour',p.allowColour,p.colour)+option('duplex','Duplex',p.allowDuplex,p.duplex)+'</div><small>New assignments only. Disable routing to stop all jobs on this printer.</small>','Save routing')
}
function copyMeters(printers){
 const seen=new Set()
 const items=(printers||[]).filter(p=>p.meter).sort((a,b)=>Date.parse(b.meterSeen)-Date.parse(a.meterSeen)).map(p=>{
  if(seen.has(p.printer))return ''
  seen.add(p.printer)
  const m=p.meter
  return '<div class="copyReadout deviceTotals"><b>'+esc(p.name||'Printer')+'</b><div><strong>'+m.total+' '+tr('Xerox sides')+'</strong><small>'+m.mono+' '+tr('B&W')+' · '+m.colour+' '+tr('Colour')+'</small></div><div><strong>'+(Number.isInteger(m.printTotal)?m.printTotal:'—')+' print sides</strong><small>Includes PrintFlix and other print jobs</small></div><small>'+tr('Lifetime')+' · '+date(p.meterSeen)+'</small></div>'
 }).join('')
 return '<section class="copyStrip"><b>'+tr('Printer counters')+'</b>'+items+'<small>'+tr(items?'Copy button totals are separate from sales.':'No copy meter reported. A printer can show Idle after a copy.')+'</small>'+(location.pathname==='/merchant/offline'?'':link('/merchant/offline','Offline sales','pfInline'))+'</section>'
}
function deviceGuide(){
 return '<section class="setupGuide"><div><h3>'+tr('Set up your counter')+'</h3><ol>'+[
  'Connect the Windows PC and printer to the same network. Load A4 paper.',
  'Download PrintFlix here. Check the version and installer hash before opening.',
  'Select Pair a Windows PC below. Enter the code in Pair shop within 5 minutes.',
  'Check the printer UUID, approve the matching printer, then save routing.',
  'Open pricing, set rates and hours, publish, then enable Pay at Shop.',
  'Check Orders for new requests. Record payment and confirm pickup after handoff.'
 ].map(t=>'<li>'+tr(t)+'</li>').join('')+'</ol>'+link('/merchant/pricing','Printers & pricing','outline')+'</div><video controls playsinline preload="metadata" muted aria-label="Windows setup walkthrough" src="/counter-setup.mp4"></video></section>'
}

async function partnerSignIn(){
 document.title='PrintFlix · Partner sign in'
 main.innerHTML='<div class="pfGate partnerAccess">'+box('Partner workspace','<div id="partnerSession" class="stack">Checking your session…</div>')+'</div>'
 const root=$('#partnerSession')
 const result=await api('partnerMe').catch(()=>null)
 if(!root?.isConnected)return
 if(result?.signedIn)return partnerDetails(root,result)
 root.innerHTML='<div class="partnerWelcome"><strong>Grow your print network</strong><img width="360" height="240" alt="" src="/referral.svg"></div><div class="stack"><p>Sign in with your application email to find your referral code and linked shops.</p>'+form('partnerStart',field('Application email','email','','type="email" autocomplete="email" maxlength="120" required'),'Send sign-in code')+link('/partner','Apply as a partner','outline')+link('/contact','No access to your email? Contact support','plain')+'</div>'
}
function partnerDetails(root,result){
 document.title='PrintFlix · Partner workspace'
 const code=result.status==='Suspended'?null:result.code
 root.innerHTML='<div class="row"><strong>'+esc(result.status)+'</strong>'+form('partnerEnd','','Sign out')+'</div>'+
  (code?'<div class="partnerColumns"><section class="stack"><div class="refCode"><small>Your partner code</small><h2>'+esc(code.replaceAll('-',''))+'</h2><button class="dark" id="copyPartner">Copy code</button><b>'+Number(result.shops)+' shops linked</b></div><p>Owners can also link your code under Subscription → Partner code.</p>'+referredShopList(result)+'<details><summary>First paid plan rewards</summary><p>Free trials and day passes do not qualify. Paid subscriptions are paused.</p>'+partnerRewards()+'</details>'+'</section></div>':'<p>'+(result.status==='Suspended'?'Referrals are suspended. Contact partner support for a review.':'Codes become available once your application is shortlisted.')+'</p>')
 if(root.insertAdjacentHTML&&result.status!=='Suspended'){
  const columns=root.querySelector('.partnerColumns')||root
  columns.insertAdjacentHTML('beforeend','<section class="stack" id="partnerDesk"></section>')
  caseDesk(root.querySelector('#partnerDesk'),'partnerDesk')
 }
 if(code&&root.querySelector?.('#partnerSales')){
  const search=root.querySelector('#linkedFilter')
  if(search)search.oninput=()=>{
   let n=0
   for(const tr of root.querySelectorAll('#linkedRows tbody tr')){
    tr.hidden=!tr.textContent.toLowerCase().includes(search.value.trim().toLowerCase())
    if(!tr.hidden)n++
   }
   root.querySelector('#linkedCount').textContent=n+' matching shops'
  }
  const el=root.querySelector('#partnerSales')
  api('partnerSales').then(sales=>{
   el.innerHTML='<h3>Wholesale referrals</h3>'+row('Net commission before review',money(sales.reduce((sum,x)=>sum+x.commission,0)))+partnerTable(['Shop','Requested','Status','Accrued'],sales.map(x=>[x.shop,partnerDate(x.date),x.state,money(x.commission)]),'No linked wholesale requests yet.')
  }).catch(()=>el.textContent='Commission details unavailable.')
 }
 if(code)$('#copyPartner').onclick=async e=>{
  const b=e.currentTarget
  try{await navigator.clipboard.writeText(result.code.replaceAll('-',''));b.textContent='Copied'}catch{b.textContent='Select the code above'}
 }
}
async function loadReferral(){
 const root=$('#shopReferralBox')
 if(!root)return
 const res=await api('shopReferral').catch(()=>null)
 if(!root.isConnected)return
 root.innerHTML=!res?.signedIn?'<small>Could not load your partner. Refresh or sign in again.</small>':res.code?'<strong>Linked · '+esc(res.code.replace('-',''))+'</strong>':form('shopReferral',field('Partner code','code','','required placeholder="JIYA12345" maxlength="14" autocapitalize="characters"')+'<label class="check"><input type="checkbox" required> I understand this link is permanent.</label>','Link partner')
}
async function partnerSubmit(key,b,f){
 const result=await api(key,b)
 if(!f.isConnected)return
 if(key==='shopReferral'){
  if(!result.code)throw Error('Sign in again to link your shop.')
  $('#shopReferralBox').innerHTML='<strong>Linked · '+esc(result.code.replaceAll('-',''))+'</strong>'
  return
 }
 if(key==='partnerEnd')return partnerSignIn()
 const root=$('#partnerSession')
 if(key==='partnerStart'){
  root.innerHTML='<p>If this email matches an application, check your inbox for the code.</p>'+form('partnerVerify','<input type="hidden" name="email" value="'+esc(b.email)+'">'+field('One-time code','code','','required inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="10"'),'Verify code')+form('partnerStart','<input type="hidden" name="email" value="'+esc(b.email)+'">','Resend code')+link('/partner/login','Change email','plain')
  const button=root.querySelector('#partnerStart button'),until=Date.now()+60000
  const tick=()=>{
   if(!button?.isConnected)return
   const left=Math.ceil((until-Date.now())/1000)
   button.disabled=left>0
   button.textContent=left>0?'Resend in '+left+' s':'Resend code'
   if(left>0)setTimeout(tick,1000)
  }
  tick()
 }else partnerDetails(root,result)
}

let opsTab=0
function opsBoard(x,review,compliance,mail){
 const shops=x.shops||[],sum=(a,k)=>a.reduce((n,v)=>n+Number(v[k]||0),0),money=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2})
 const tiles=[['Shops',shops.length,shops.filter(s=>s.published).length+' published'],['Printers online',sum(shops,'online'),'Latest device reports'],['Verified sides',sum(shops,'sides'),sum(shops,'orders')+' web orders'],['Recorded sales',money(sum(shops,'cash')+sum(shops,'walkCash')),sum(shops,'walkPages')+' walk-in sides']]
 const peak=Math.max(1,...shops.map(s=>s.sides+s.walkPages))
 const bars=shops.map(s=>'<article class="opsShop"><header><div><strong>'+esc(s.name)+'</strong><small>'+esc(s.partner||'Direct')+' · '+(s.published?(s.listed?'Public':'QR only'):'Unpublished')+' · '+s.online+(s.online===1?' printer online':' printers online')+'</small></div><b>'+money(s.cash+s.walkCash)+'</b></header><div class="opsBar"><i style="width:'+s.sides/peak*100+'%"></i><i style="width:'+s.walkPages/peak*100+'%"></i></div><small>'+s.sides+' verified web sides · '+s.walkPages+' walk-in sides · '+s.orders+' orders · '+s.collected+' collected</small><details><summary>Subscription access · '+(s.suspended?'Suspended':s.access?'On':'Off')+'</summary><p>Pilot access controls new orders only. Existing orders and billing stay unchanged. Network restrictions still apply.</p>'+form('staffSetControl','<input type="hidden" name="scope" value="'+esc(s.id)+'"><input type="hidden" name="feature" value="customer_orders"><input type="hidden" name="enabled" value="'+(s.access?'no':'yes')+'"><label class="check"><input type="checkbox" required> Confirm change for '+esc(s.name)+'</label>',s.access?'Pause new orders':'Allow new orders').replace('id="staffSetControl"','data-operation="staffSetControl"')+'</details></article>').join('')
 const partners=(x.partners||[]).map(p=>{
  const a=shops.filter(s=>p.code&&s.partner===p.code)
  return '<details class="panel"><summary>'+esc(p.name)+' · '+esc(p.code||p.status)+' · '+a.length+' shops</summary>'+row('Web orders',sum(a,'orders'))+row('Verified sides',sum(a,'sides'))+row('Walk-in sides',sum(a,'walkPages'))+row('Recorded sales',money(sum(a,'cash')+sum(a,'walkCash')))+a.map(s=>row(esc(s.name),s.sides+' verified sides')).join('')+'</details>'
 }).join('')
 const product=(i={})=>form('staffProduct','<input type="hidden" name="id" value="'+esc(i.id||'')+'">'+field('Product','title',i.title,'required minlength="2" maxlength="80"')+'<div class="two">'+field('Pack or unit','unit',i.unit,'required maxlength="36" placeholder="500 sheets"')+field('Price (₹)','price',i.price?i.price/100:'','required type="number" step=".01" min=".01" max="1000000"')+'</div><label>Visibility<select name="visible"><option value="no">Hidden</option><option value="yes" '+(i.visible?'selected':'')+'>Public listing</option></select></label>',i.id?'Save product':'Add product').replace('id="staffProduct"','data-operation="staffProduct"')
 const tabs=[['Shops','<div class="row"><h2>Shop activity</h2><input id="opsFind" type="search" aria-label="Filter shops" placeholder="Shop or partner code"></div><small>All time · Cyan shows verified web sides. Pink shows walk-in sides.</small><div class="opsGrid">'+(bars||'No shops available.')+'</div>'],['Partners',partners+review],['Wholesale',box('List a product',product())+(x.products||[]).map(i=>'<details class="panel"><summary>'+esc(i.title)+' · '+money(i.price)+' / '+esc(i.unit)+' · '+(i.visible?'Public':'Hidden')+'</summary>'+product(i)+'</details>').join('')],['Bulk email',mail+'<div class="panel"><button class="outline" id="opsDelivery">Refresh campaign delivery</button><div role="status" id="opsReport"></div></div>'],['Requests & policy',compliance],['Controls','<div id="staffControls"></div>']]
 main.innerHTML='<div class="opsBoard stack"><div class="row"><h1>Operations</h1>'+btn('staffReset','Sign out','outline')+'</div><div class="opsTiles">'+tiles.map(([t,n,d])=>'<article>'+t+'<strong>'+n+'</strong><small>'+d+'</small></article>').join('')+'</div><div class="actions opsNav" role="group" aria-label="Admin sections">'+tabs.map(([t],i)=>'<button data-ops="'+i+'">'+t+'</button>').join('')+'</div>'+tabs.map(([,body],i)=>'<section data-pane="'+i+'">'+body+'</section>').join('')+'</div>'
 const select=i=>{
  opsTab=i
  main.querySelectorAll('[data-ops]').forEach(el=>{const on=Number(el.dataset.ops)===i;el.className=on?'dark':'outline';el.setAttribute('aria-pressed',String(on))})
  main.querySelectorAll('[data-pane]').forEach(el=>el.hidden=Number(el.dataset.pane)!==i)
 }
 main.querySelectorAll('[data-ops]').forEach(el=>el.onclick=()=>select(Number(el.dataset.ops)))
 select(opsTab)
 staffControlPanel($('#staffControls'),x)
 $('#opsFind').oninput=e=>main.querySelectorAll('.opsShop').forEach(el=>el.hidden=!el.querySelector('header').textContent.toLowerCase().includes(e.target.value.trim().toLowerCase()))
 $('#staffPreview').oninput=()=>{if($('#mailConfirm'))$('#mailConfirm').replaceChildren();$('#mailProof').replaceChildren()}
 $('#opsDelivery').onclick=async()=>{
  const panel=$('#opsReport')
  panel.textContent='Checking delivery…'
  try{const {campaigns}=await api('staffDelivery');panel.innerHTML=campaigns.map(v=>row(esc(v.subject),esc(v.status)+' · '+(v.delivered??'—')+' delivered / '+(v.sent??'—')+' sent')).join('')||'No recent PrintFlix campaigns.'}catch(err){panel.textContent=err.message}
 }
}
function supplyPhoto(id){
 return /^[a-f0-9-]{36}$/.test(id)?'<img alt="" loading="lazy" width="128" height="128" src="/api/supplyPhoto?id='+id+'">':''
}
async function loadPublishedItems(){
 const el=$('#liveCatalog')
 if(!el||!data.cloud)return
 try{
  const r=await fetch('/api/catalog')
  if(!r.ok)return
  const items=await r.json()
  if(items.length)el.innerHTML=box('Wholesale price list',items.map(i=>supplyPhoto(i.photo)+row(esc(i.title)+' · '+esc(i.unit),'₹'+(i.price/100).toLocaleString('en-IN'))).join('')+'<small>Price preview only. Ordering is paused.</small>')
 }catch{}
}

function partnerFields(){
 return '<div class="two">'+field('Mobile number','mobile','','required type="tel" inputmode="numeric" pattern="[0-9]{10}" maxlength="10"')+
 field('PIN code','pin','','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6"')+
 field('State','state','','required maxlength="60"')+field('Preferred area','area','','required maxlength="100"')+
 field('Occupation','occupation','','required maxlength="100"')+'<label>Account type<select name="kind"><option>Individual</option><option>Business</option></select></label></div>'+
 field('Relevant experience','experience','','required maxlength="120"')+field('Website or social profile (optional)','website','','maxlength="150"')
}
function partnerDate(value){
 if(!value||!Number.isFinite(Date.parse(value)))return '—'
 return new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})+' IST'
}
function partnerTable(headers,rows,empty){
 if(!rows.length)return '<small>'+esc(empty)+'</small>'
 return '<div class="refTable" tabindex="0"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function referredShopList(result){
 const code=encodeURIComponent(result.code.replaceAll('-','')),url='https://printflix.in/register?ref='+code
 const shops=result.referrals||[]
 return '<section class="stack"><h3>Share your referral</h3>'+(result.notice?'<p>'+esc(result.notice)+'</p>':
 '<input aria-label="Referral link" readonly value="'+esc(url)+'"><div class="actions"><a class="outline" href="/api/referral-qr?code='+code+'" download>Download QR</a><a class="dark" rel="noopener noreferrer" href="https://wa.me/?text='+encodeURIComponent('Register your print shop on PrintFlix '+url)+'">Share via WhatsApp</a></div>')+
 '<h3>Your shops</h3>'+row('Published',shops.filter(s=>s.activated).length+' of '+shops.length)+
 row('Paid plan conversions','Unavailable while billing is paused')+'<label>Find a referred shop<input type="search" id="linkedFilter" placeholder="Shop or status"></label><div id="linkedRows">'+partnerTable(['Shop','Registered','Listing','Trial'],shops.map(s=>[s.name,partnerDate(s.registered),s.activated?'Published':'Registered',s.trial??'Unknown']),'Shops appear here after registration.')+'</div><small id="linkedCount" aria-live="polite"></small>'+
 '<div id="partnerSales"></div><small>Commission requires a qualifying event. Payouts are paused.</small>'+link('/contact','Partner support','outline')+'</section>'
}
async function supplyShop(s,section='Store'){
 const root=$('#supplyShop')
 if(!root)return
 const call=(op,b={})=>api('store',{op,b})
 let state
 try{state=await call('view')}catch(err){
  root.innerHTML='<p role="alert">'+esc(err.message)+'</p><div id="liveCatalog"></div>'
  loadPublishedItems();return
 }
 if(!root.isConnected)return
 const {items,orders}=state,cart=new Map(),address={address:state.address,pin:state.pin},request=crypto.randomUUID()
 const action=(text,key,id='',style='outline')=>`<button type="button" class="${style}" data-store="${key}" data-id="${esc(id)}">${esc(text)}</button>`
 const panel=(name,html)=>'<section class="panel stack"><h3>'+esc(name)+'</h3>'+html+'</section>'
 const unit=(v)=>'<b>'+money(v.price)+' / '+esc(v.unit)+'</b>'
 const qty=(item,value)=>`<label>Quantity<input type="number" min="${item.moq}" max="9999" value="${value}" data-qty="${item.id}"></label>`
 const preview=o=>o.items.map(i=>row(esc(i.title)+' × '+i.qty,money(i.qty*i.price))).join('')+row('Items',money(o.subtotal))+row('Savings included',money(o.saving))+row('Delivery',money(o.delivery))+row('Tax',money(o.tax))+row('Total',money(o.total))
 const product=i=>`<article class="panel stack" data-category="${esc(i.specs.category||'Other')}">${supplyPhoto(i.specs.photo)}<small>${esc(i.specs.category)} · ${esc(i.sku)}</small><h3>${esc(i.title)}</h3>${unit(i)}
 <p>${esc([i.specs.brand,i.specs.variant,i.specs.gsm&&i.specs.gsm+' GSM',i.specs.size].filter(Boolean).join(' · '))}</p>
 <small>Procurement on request · Min ${i.moq} · ${i.pins.includes(state.pin)?'Delivers to shop PIN':'Check another PIN at checkout'}</small>
 <details><summary>Product and prices</summary>${Object.entries(i.specs).filter(([k,v])=>k!=='photo'&&v).map(([k,v])=>row(esc(k),esc(v))).join('')}
 ${i.prices.map(t=>row(esc([t.plan,t.min&&'Min '+t.min,t.pin,t.start,t.until&&'Until '+t.until].filter(Boolean).join(' · ')||'Offer'),money(t.price))).join('')}
 ${row('Delivery per line',money(i.delivery))}<small>Tax ${i.tax/100}% · Best eligible price at review</small></details>
 ${qty(i,cart.get(i.id)||i.moq)}<div class="actions">${action('Add to cart','add',i.id)}${action('Review now','buy',i.id,'dark')}</div></article>`
 const purchases=o=>panel(o.quote.items.map(i=>i.title).join(', '),row(esc(o.state)+' · '+date(o.created),money(o.quote.total))+
 row('Supplier',esc(o.procurement))+row('Delivery',esc(o.delivery))+row('Payment',esc(o.payment))+
 (o.refund!=='None'?row('Refund',esc(o.refund)):'')+
 '<p>'+Object.values(o.tracking).filter(Boolean).map(esc).join(' · ')+'</p><details><summary>Order and tracking</summary><small>'+esc(o.id)+'</small>'+preview(o.quote)+'<p>'+esc(o.shipping.address)+' · '+esc(o.shipping.pin)+'</p>'+o.history.map(e=>row(esc(e.event),date(e.at))).join('')+'</details>'+
 '<div class="actions">'+(o.state==='Requested'?action('Cancel request','cancel',o.id):'')+
 (o.state==='Completed'&&o.refund==='None'?action('Request return','return',o.id):'')+action('Contact support','support',o.id)+'</div>')
 function checkout(){
  if(!cart.size)return panel('Your cart','<p>Add a product to get started.</p>')
  return panel('Your cart',[...cart].map(([id,n])=>{
   const i=items.find(i=>i.id===id)
   return '<div class="basketLine"><div><b>'+esc(i.title)+'</b><small>'+unit(i)+'</small></div>'+qty(i,n)+action('Remove','remove',id)+'</div>'
  }).join(''))+panel('Delivery and billing',Object.entries({address:'Delivery address',pin:'PIN code',billing:'Billing name and address',gstin:'GSTIN if applicable',instructions:'Delivery notes'}).map(([key,v])=>`<label>${v}<input data-address="${key}" maxlength="${({pin:6,gstin:15,billing:200})[key]||300}" value="${esc(address[key])}"></label>`).join('')+action('Calculate total','quote','','dark')+'<div id="quoteReview" aria-live="polite"></div>')
 }
 let offer=null
 function draw(){
  const tabs=['Store','Cart','My purchases','Track delivery','Invoices','My savings']
  const completed=orders.filter(o=>o.state==='Completed'&&o.payment==='Verified')
  let body=''
  if(section==='Store')body=items.length?'<label>Search supplies<input type="search" id="supplySearch" placeholder="Paper, ink, brand or SKU"></label><label>Category<select id="supplyCategory"><option value="">All categories</option>'+[...new Set(items.map(i=>i.specs.category||'Other'))].map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><div class="supplyItems">'+items.map(product).join('')+'</div>':'<div id="liveCatalog"></div><p>There are no supplies available to order yet.</p>'
  if(section==='Cart')body=checkout()
  if(section==='My purchases'||section==='Track delivery'){
   const shown=section==='My purchases'?orders:orders.filter(o=>o.state==='Confirmed')
   body=shown.map(purchases).join('')||panel(section,'No matching purchases yet.')
  }
  if(section==='Invoices')body=panel(section,'<p>Tax invoices are not issued automatically. Contact support for a verified copy.</p>'+completed.map(o=>row(date(o.created),money(o.quote.total))+action('Request invoice','invoice',o.id)).join(''))
  if(section==='My savings')body=panel('Verified purchases',row('Total saved',money(completed.reduce((n,o)=>n+o.quote.saving,0)))+completed.map(o=>row(date(o.created),money(o.quote.saving))).join(''))
  root.innerHTML='<div class="actions">'+tabs.map(t=>action(t+(t==='Cart'?' ('+cart.size+')':''),'tab',t,t===section?'dark':'outline')).join('')+'</div><small>'+(state.manual?'Payment verified separately by PrintFlix.':'Requests only · Payments and dispatch paused')+' · '+esc(state.plan||'Standard pricing')+'</small><p role="status"></p>'+body
  if(section==='Store'&&!items.length)loadPublishedItems()
 }
 function message(text){root.querySelector('[role=status]').textContent=text}
 root.oninput=e=>{
  const el=e.target
  if(el.id==='supplySearch'||el.id==='supplyCategory'){
   const category=root.querySelector('#supplyCategory').value,q=root.querySelector('#supplySearch').value.trim().toLowerCase()
   const cards=[...root.querySelectorAll('.supplyItems article')]
   cards.forEach(card=>card.hidden=!!((category&&card.dataset.category!==category)||!card.textContent.toLowerCase().includes(q)))
   message(cards.every(card=>card.hidden)?'No supplies match these filters.':'')
   return
  }
  if(el.dataset.address)address[el.dataset.address]=el.value
  if(el.dataset.qty&&section==='Cart')cart.set(el.dataset.qty,el.valueAsNumber)
  offer=null
  root.querySelector('#quoteReview')?.replaceChildren()
 }
 root.onclick=async e=>{
  const button=e.target.closest('[data-store]')
  if(!button)return
  const {store:op,id}=button.dataset
  if(op==='tab'){section=id;draw();return}
  if(op==='remove'){cart.delete(id);draw();return}
  if(op==='add'||op==='buy'){
   const field=button.closest('article').querySelector('input')
   if(!field.reportValidity()||!Number.isInteger(field.valueAsNumber))return
   cart.set(id,field.valueAsNumber)
   if(op==='buy'){section='Cart';draw()}else{root.querySelector('[data-id=Cart]').textContent='Cart ('+cart.size+')';button.textContent='Added'}
   return
  }
  button.disabled=true
  try{
   if(['cancel','return','support','invoice'].includes(op)){
    const note=op==='invoice'?'Please provide my purchase invoice.':op==='support'?prompt('How can we help?'):''
    if(op==='support'&&!note)return
    if(!note&&!confirm(button.textContent+'?'))return
    await call(op==='invoice'?'support':op,{id,note})
    return supplyShop(s,'My purchases')
   }
   for(const field of root.querySelectorAll('input[data-qty]'))if(!field.reportValidity()||!Number.isInteger(field.valueAsNumber))return
   const details={...address,request,lines:[...cart].map(([id,qty])=>({id,qty}))}
   if(op==='quote'){
    const next=await call('quote',details)
    if(!button.isConnected||JSON.stringify(details)!==JSON.stringify({...address,request,lines:[...cart].map(([id,qty])=>({id,qty}))}))return
    offer=next
    const el=root.querySelector('#quoteReview')
    el.innerHTML=panel('Review request',preview(offer)+'<p>Supplier confirmation required. No charge today.</p>'+action('Send request','request','','dark'))
    el.scrollIntoView({block:'nearest'})
   }else if(op==='request'&&offer){
    await call('request',{...details,quote:offer})
    return supplyShop(s,'My purchases')
   }
  }catch(err){message(err.message);root.querySelector('[role=status]')?.scrollIntoView({block:'nearest'})}
  finally{button.disabled=false}
 }
 draw()
}
function commissionSummary(entries){
 if(!Array.isArray(entries))return '<p>Commission totals unavailable</p>'
 const totals=new Map()
 for(const e of entries)totals.set(e.state,(totals.get(e.state)||0)+e.amount)
 return '<div class="commissionStrip">'+[...totals].map(([state,total])=>'<div>'+esc(state)+'<b>'+money(total)+'</b></div>').join('')+'</div>'
}
async function caseDesk(el,endpoint){
 if(!el)return
 try{
  const result=await api(endpoint,{op:'view'})
  if(!el.isConnected)return
  const partner=endpoint==='partnerDesk'
  el.innerHTML=(partner?'<details><summary>My profile</summary>'+row('Name',esc(result.name))+row('City',esc(result.city))+Object.entries(result.profile||{}).map(([k,v])=>row(esc(k),esc(v))).join('')+link('/partner-terms','Partner terms','outline')+'</details>'+
   '<h3>Commission review</h3>'+commissionSummary(result.earnings)+partnerTable(['Shop','Recorded','Review','Amount'],(result.earnings||[]).map(e=>[e.shop,partnerDate(e.date),e.state,money(e.amount)]),'No commission to review yet.')+'<small>Payouts are paused. Approval does not transfer funds.</small>':'')+
  '<h3>Support requests</h3>'+result.cases.map(c=>'<details><summary>'+esc(c.topic)+' · '+date(c.updated)+' · '+(c.answer?'Answered':'Open')+'</summary><p>'+esc(c.message)+'</p><strong>'+esc(c.answer||'Awaiting response')+'</strong></details>').join('')+
  '<label>Topic</label>'+
  select('topic',['Print','Plan','Partner','Wholesale','Delivery','Payment','Return'],partner?'Partner':'Print')+
  '<label>Message<textarea minlength="3" maxlength="800" required></textarea></label><small>Do not share PINs, customer files or payment credentials.</small><button type="button" class="dark">Request help</button><p role="status"></p>'
  el.querySelector('button').onclick=async e=>{
   const area=el.querySelector('textarea'),button=e.currentTarget
   if(!area.reportValidity())return
   button.disabled=true
   try{
    await api(endpoint,{op:'case',b:{topic:el.querySelector('select').value,message:area.value}})
    await caseDesk(el,endpoint)
   }catch(err){el.querySelector('[role=status]').textContent=err.message}
   finally{button.disabled=false}
  }
 }catch{el.textContent='Support history is unavailable. Please try again later.'}
}
