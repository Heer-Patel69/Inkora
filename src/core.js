if(location.hash?.includes('access_token='))history.replaceState(null,'',location.pathname+location.search)
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)]
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const icon=(name,size=19)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+(icons[name]||[]).map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'/>').join('')+'</svg>'
const money=n=>'₹'+(n/100).toFixed(2).replace(/\.00$/,'')
const date=n=>new Date(n).toLocaleString(lang+'-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
const link=(url,label,cls='')=>`<a class="${cls}" href="${url}">${label}</a>`
const btn=(a,label,cls='outline',atts='')=>`<button type="button" data-act="${a}" class="${cls}" ${atts}>${label}</button>`
const field=(label,name,value='',attrs='required')=>`<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`
const select=(name,opts,val,attrs='')=>`<select name="${name}" aria-label="${name}" ${attrs}>${opts.map(x=>`<option value="${esc(x)}" ${x===val?'selected':''}>${esc(x)}</option>`).join('')}</select>`
const form=(id,body,submit)=>`<form class="stack" id="${id}">${body}<button class="dark">${submit}</button></form>`
const box=(title,body)=>`<section class="panel stack"><h2>${title}</h2>${body}</section>`
const status=(v,good=true)=>`<span class="badge ${good?'':'grey'}">${esc(v)}</span>`
const row=(l,r)=>`<div class="row"><span>${l}</span><strong>${r}</strong></div>`
const logoMark=(size=38)=>'<svg class="pfLogoMark" width="'+size+'" height="'+size+'" aria-hidden="true" viewBox="0 0 48 48" stroke="#10141b" stroke-width="2.7" stroke-linejoin="round"><path class="tileY" fill="#ffcf15" d="M3 31 24 20 45 31 24 43Z"/><path class="tileM" fill="#ff4394" d="M3 23 24 12 45 23 24 35Z"/><path class="tileC" fill="#00c7ef" d="M3 15 24 4 45 15 24 27Z"/></svg>'
const logo=link('/',logoMark(38)+'<span class="pfBrandMorph">PrintFlix</span>','logo')
const dialog=$('dialog'),main=$('main')
let data,path,shops,selected,sort='Nearest',filter='All shops',query='',geo,toastTimer,otp,afterLogin,groups=[],draftShop,tab='Overview',busy=false
const storeGet=k=>{if(!mayStore(k))return null;try{return typeof localStorage!=='undefined'?localStorage.getItem(k):null}catch{return null}}
const storeSet=(k,v)=>{if(!mayStore(k))return;try{if(typeof localStorage!=='undefined')localStorage.setItem(k,v)}catch{}}
const storeDel=k=>{try{if(typeof localStorage!=='undefined')localStorage.removeItem(k)}catch{}}
const savedShops=()=>{try{const a=JSON.parse(storeGet('inkSavedShops')||'[]');return Array.isArray(a)?a:[]}catch{return []}}
const savedPrintPref=()=>{try{return JSON.parse(storeGet('inkPrintPref')||'null')}catch{return null}}
const savePrintPref=g=>{if(!g)return;storeSet('inkPrintPref',JSON.stringify({mode:g.mode||'B&W',duplex:!!g.duplex,orientation:g.orientation||'Portrait',layout:g.layout||null}))}
const loadShopDraft=sid=>{
 try{
  const d=JSON.parse(storeGet('inkDraft_'+sid)||'null')
  if(!d||!d.updatedAt||Date.now()-d.updatedAt>25*60000){storeDel('inkDraft_'+sid);return null}
  return Array.isArray(d.groups)&&d.groups.some(g=>g.files?.length)?d:null
 }catch{return null}
}
const saveShopDraft=()=>{
 if(!selected||!groups.some(g=>g.files?.length))return
 storeSet('inkDraft_'+selected.id,JSON.stringify({
  updatedAt:Date.now(),pickupMinutes,instructions,
  groups:groups.map(g=>({uploadGroup:g.uploadGroup,name:g.name,mode:g.mode||'B&W',duplex:!!g.duplex,orientation:g.orientation||'Portrait',copies:g.copies||1,layout:g.layout||null,layoutAck:!!g.layoutAck,files:(g.files||[]).map(({id,name,pages,size,range,colors})=>({id,name,pages,size,range,colors,url:''}))}))
 }))
}
const shop=id=>shops.find(s=>s.id===id)
async function appFetch(url,options){
 try{return await pfCheckedFetch(url,options)}
 catch(e){
  if(e.name!=='TypeError')throw e
  const local=['localhost','127.0.0.1'].includes(location.hostname)
  throw Error(local?'Cannot reach PrintFlix on port '+location.port+'. Reopen '+(location.port==='4178'?'Start-PrintFlix-Agent.cmd':'Start-PrintFlix.cmd')+' and keep the server running.':'Cannot reach PrintFlix. Check your connection and try again.')
 }
}
async function api(action,body={},printGroup='default'){
 if(window.inkPreview){if(action==='state'){const copy=structuredClone(window.inkPreview);if(!location.pathname.startsWith('/merchant'))delete copy.shop;return copy}throw Error('Read-only preview. Use the local pilot for this action.')}
 const r=await appFetch('/api/'+action,{method:'POST',headers:{'X-InkOra':'1',...(action==='upload'?{'X-InkOra-Shop':selected.id,'X-PrintFlix-Group':printGroup}:{})},body:body instanceof File?body:JSON.stringify(body)})
 if(r.headers?.get&&!r.headers.get('content-type')?.includes('json'))throw Error('PrintFlix is reconnecting. Please retry in a moment.')
 const result=await r.json()
 if(result.error)throw Error(result.error)
 return result
}
function toast(msg){
 clearTimeout(toastTimer);$('#toast').textContent=msg;$('#toast').classList.add('show')
 toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4200)
}
function modal(title,html){
 dialog.innerHTML='<div class="row"><h2>'+title+'</h2>'+btn('close',icon('X'),'plain','aria-label="Close"')+'</div>'+html
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
 dialog.querySelector('input:not([type=hidden]),textarea,select')?.focus({preventScroll:true})
}
async function sync(){
 if(!data&&window.pfBoot){
  data={...window.pfBoot,cloud:true,loading:true,orders:[],shops:[],queue:[],tickets:[],reviews:[],integrations:{},checkoutEnabled:false}
  shops=data.shops
  if(location.hostname==='partner.printflix.in')data.loading=false
  else setTimeout(bootPublic,0)
  return
 }
 data=await api('state');shops=data.shops
}
const scrollPanels=['#dash','.dashboard aside','.recentScroll','.faqDesk>div','.recentBoard>.stack:first-child','.recentBoard>.stack:last-child']
function viewPosition(){
 return {y:window.scrollY||0,panels:scrollPanels.map(s=>$(s)?.scrollTop||0),faq:Array.from(document.querySelectorAll?.('.faqDesk details')||[],d=>d.open)}
}
let restoring=0,positionTimer
function savePosition(){
 if(restoring||typeof history==='undefined')return
 history.replaceState({...history.state,...viewPosition()},'',location.href)
}
function stopRestore(){clearTimeout(positionTimer);restoring=0}
function restorePosition(state={}){
 stopRestore()
 let tries=0
 function apply(){
  restoring=1
  if(!tries)document.querySelectorAll?.('.faqDesk details').forEach((d,i)=>{if(state?.faq?.[i])d.open=true})
  const y=state?.y||0
  window.scrollTo({top:y,behavior:'instant'})
  let pending=Math.abs((window.scrollY||0)-y)>1
  scrollPanels.forEach((s,i)=>{
   const el=$(s),top=state?.panels?.[i]
   if(top==null)return
   if(el)el.scrollTop=top
   if(Math.abs((el?.scrollTop||0)-top)>1)pending=true
  })
  if(++tries<3||(pending&&tries<26))positionTimer=setTimeout(apply,80)
  else restoring=0
 }
 apply()
}
for(const input of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener?.(input,stopRestore,{passive:true})
let scrollSave
window.addEventListener?.('scroll',()=>{
 if(restoring)return
 const here=location.href
 clearTimeout(scrollSave)
 scrollSave=setTimeout(()=>{if(location.href===here)savePosition()},100)
},true)
function go(url){
 if(location.hostname==='partner.printflix.in'&&url?.startsWith('/')&&!['/','/register','/partner','/partner/login','/login','/dashboard'].includes(url)){location.assign('https://printflix.in'+url);return}
 stopRestore();clearTimeout(scrollSave)
 if(dialog.open)dialog.close()
 pubMenuOpen=false;ownerMenuOpen=false
 if(!url)return
 if(url.startsWith('#')){document.getElementById(url.slice(1))?.scrollIntoView({block:'center',behavior:'smooth'});return}
 savePosition()
 const [rawPath,hashPart]=url.split('#')
 const cleanPath=rawPath||'/'
 if(cleanPath==='/'&&hashPart==='near'){if(path!=='/'&&path!=='/shops')history.pushState({y:0},'','/'),render();setTimeout(()=>$('#near')?.scrollIntoView({behavior:'smooth'}),20);return}
 if(cleanPath===location.pathname+location.search){render();if(hashPart)setTimeout(()=>document.getElementById(hashPart)?.scrollIntoView({block:'start',behavior:'smooth'}),30);return}
 history.pushState({y:0},'',url)
 render()
 if(typeof matchMedia==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
  main.animate?.([{opacity:.84,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:160,easing:'ease-out'})
 if(!hashPart&&document.activeElement===document.body){
  main.setAttribute?.('tabindex','-1')
  main.focus?.({preventScroll:true})
 }
 if(hashPart)setTimeout(()=>document.getElementById(hashPart)?.scrollIntoView({block:'start',behavior:'smooth'}),40)
 else window.scrollTo({top:0,behavior:'instant'})
}
if(typeof history!=='undefined')history.scrollRestoration='manual'
window.onpopstate=e=>{if(dialog.open){stopCamQr();dialog.close()}clearTimeout(scrollSave)
 if(e.state?.printStep&&location.pathname===path&&$('#documentCart')&&typeof documentDraft!=='undefined'&&documentDraft?.items.length){
  if(documentDraft.lock||documentDraft.started)return
  documentDraft.review=e.state.printStep==='review'
  drawDocuments()
  restorePosition(e.state)
  return
 }
 render();restorePosition(e.state)
}
function refreshShops(){
 const y=$('#near').getBoundingClientRect().top
 home()
 window.scrollBy({top:$('#near').getBoundingClientRect().top-y,behavior:'instant'})
}
function mayStore(k){return !data?.cloud||k==='pfCookieChoiceV1'||preferenceChoice()==='allow'}
function cookiePanel(){
 return '<section class="cookiePanel" role="region" aria-label="Cookie preferences"><div class="chooseLanguage" translate="no"><strong>Choose your language</strong>'+languageMenu().replace('id="language"','id="firstLanguage"')+'</div><p>Allow preferences to remember your language, saved shops and print settings on this device. Necessary cookies keep you signed in. '+link('/privacy','Privacy policy')+'</p><div class="actions">'+btn('cookies:deny','Necessary only','outline')+btn('cookies:allow','Allow preferences','dark')+'</div></section>'
}
function shell(){
 const curShopLink=selected?link('/s/'+selected.id,icon('Store',15)+' <span>'+tr('Shop')+'</span>','outline mobShopLink'):link('/#near',icon('Store',15)+' <span>'+tr('Shop')+'</span>','outline mobShopLink')
 const drawerLinks=`${link('/','Find shops',path==='/'||path==='/shops'?'on':'')}${data.cloud?link('/for-shops','For shops',path==='/for-shops'?'on':''):''}${link('/plans','Plans',path==='/plans'?'on':'')}${link('/partners','Partners',path==='/partners'?'on':'')}${link('/orders','My orders',path.startsWith('/orders')?'on':'')}${link('/help','Help',path==='/help'?'on':'')}`
 $('header').innerHTML=`<div class="wrap bar">${logo}<nav>${drawerLinks}</nav><div class="actions"><div class="wideLang">${languageMenu()}</div>${data.cloud?'':curShopLink}${link('/merchant',icon('Store')+' Shop owner','outline')}${btn('login',data.phone||data.shop?icon('CircleUserRound')+' Account':'Sign in','dark')}${btn('togglePubMenu',icon('Menu',18),'outline mobMenuBtn','aria-label="Menu" aria-expanded="'+pubMenuOpen+'"')}</div></div>`+(pubMenuOpen?`<button type="button" class="drawerBackdrop" data-act="togglePubMenu" aria-label="Close navigation"></button><aside id="pubDrawer" class="mobDrawer" aria-label="Mobile menu"><div class="drawerHead"><strong>PrintFlix</strong>${btn('togglePubMenu',icon('X',20),'plain drawerClose','aria-label="Close menu"')}</div><div class="drawerLinks">${drawerLinks}${languageMenu()}${link('/merchant',icon('Store',16)+' '+tr('Shop owner dashboard'),path==='/merchant'?'on':'')}${link('/partner',icon('Users',16)+' '+tr(data.cloud?'Apply as a partner':'Partner Portal'),path==='/partner'?'on':'')}${link('/download',icon('Download',16)+' '+tr('Download Agent'),path==='/download'?'on':'')}${link('/legal',icon('ShieldCheck',16)+' '+tr('Legal & privacy'),path==='/legal'?'on':'')}${data.cloud?btn('cookies:open',icon('Cookie',16)+' Cookie settings','plain drawerCookie'):''}</div></aside>`:'')
 $('footer').innerHTML=`<div class="wrap inkFooter">
  <div class="footerTop">
   <div class="footerBrandInfo">
    <div class="footerBrandTitle"><span class="cmykDots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><strong>PrintFlix</strong></div>
    <p>Online print queue, live Windows agent sync, and transparent GST billing built for local print shops across India.</p>
   </div>
   <div class="footerQuickActions">${link('/merchant',icon('Store',16)+' Shop owner','outline')}${link('/download',icon('Download',16)+' Download Agent','outline')}</div>
  </div>
  <div class="footerGrid">
   <div class="footerCol"><h4>Explore</h4>${link('/','Find shops')}${link('/orders','My orders')}${link('/plans','Plans & pricing')}${link('/help','How it works')}${link('/contact','Contact')}</div>
   <div class="footerCol"><h4>For Shops</h4>${data.cloud?link('/for-shops','Shop guide'):''}${link('/merchant','Shop owner dashboard')}${link('/download','Download Agent')}${link('/shop-agreement','Shop Agreement')}${link('/subscription-policy','Subscriptions')}</div>
   <div class="footerCol"><h4>Partners</h4>${link('/partners','Partner Program')}${link('/partner',data.cloud?'Apply as a partner':'Partner Portal')}${link('/partner-agreement','Partner Terms')}${link('/about','About')}</div>
   <div class="footerCol"><h4>Policies</h4>${link('/legal','All policies')}${link('/privacy','Privacy')}${link('/refund-policy','Refunds')}${link('/grievance','Grievance')}</div>
  </div>
  <div class="footerMeta"><small>${data.cloud?'PrintFlix · Pilot':'PrintFlix · Local demo'} · Customer checkout paused</small><small>0% walk-in fee · 4% online fee (pending approval)</small></div>
  <div class="footerWordmark" aria-hidden="true">PrintFlix</div>
 </div>`
 if(data.cloud){
  if(data.shop&&/^\/merchant(?:\/|$)/.test(path)){
   $('header').innerHTML='<div class="wrap ownerTop">'+logo+'<strong>'+esc(data.shop.name)+'</strong>'+languageMenu()+btn('push:menu',icon('Bell',18),'plain','aria-label="Shop notifications"')+btn('login',icon('CircleUserRound',20),'outline','aria-label="Account" title="Account"')+'</div>'
   $('footer').innerHTML=''
  }else $('footer').innerHTML=businessFooter()
  if(!['allow','deny'].includes(preferenceChoice())&&!$('.cookiePanel'))document.body?.insertAdjacentHTML('beforeend',cookiePanel())
 }
 main.id='mainContent';main.className='wrap'
}
function storefront(i){
 const [bg,c]=[['#d9f6ff','#00bfee'],['#ffe2f0','#ff529d'],['#fff3c4','#ffd224'],['#eae3ff','#ae9afd']][i%4]
 return `<svg class="shopicon" viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="15" fill="${bg}"/><g stroke="#16191d" stroke-linejoin="round" stroke-width="2" fill="white"><path d="M16 28H56V56H16Z"/><path d="M21 38H34V56H21ZM39 38H51V48H39Z" fill="${c}"/><path d="M12 28 18 16H54L60 28v2Q56 38 50 30Q45 38 41 30Q36 38 31 30Q27 38 22 30Q17 38 12 30Z" fill="${c}"/><path d="M22 30 26 16H33L31 30Q27 38 22 30ZM41 30 39 16H46L50 30Q45 38 41 30Z"/><path d="M12 56H60M30 45V49M12 28H60"/></g></svg>`
}
const newGroup=()=>({name:tr('Group')+' '+(groups.length+1),duplex:false,orientation:'Portrait',mode:'B&W',copies:1,files:[]})
function builder(s){
 if(!s)return missing()
 selected=s
 storeSet('inkLastShopId',s.id)
 const waParam=typeof URLSearchParams!=='undefined'&&typeof location!=='undefined'?new URLSearchParams(location.search||'').get('wa')||'':''
 if(draftShop!==s.id){markConsent=false;instructions='';pickupMinutes=0;step='options';couponText='';deal=null;tool='';waToken='';waLoadedToken='';groups=[];groups.push(newGroup());draftShop=s.id;if(typeof selectedMerch==='object')selectedMerch={}}
 if(typeof loadShopProducts==='function')loadShopProducts(s.id)
 if(waParam&&waLoadedToken!==waParam&&typeof fetch!=='undefined'){
  waLoadedToken=waParam
  fetch('/v1/shops/'+encodeURIComponent(s.id)+'/whatsapp-checkout?token='+encodeURIComponent(waParam))
   .then(r=>r.json()).then(res=>{
    if(waLoadedToken!==waParam||draftShop!==s.id)return
    if(res.error)return toast(res.error)
    waToken=waParam
    groups[0].files=(res.files||[]).map(f=>({...f,url:'',range:'',colors:'',image:false}))
    drawGroups();toast('WhatsApp files loaded · Online payment only')
   }).catch(()=>{})
 }
 main.innerHTML='<div class="shopShell">'+storeHeader(s)+(s.online||s.preview?'<div id="shopBody"></div>':closed(s))+mobileDock()+'</div>'
 if(s.online||s.preview)drawGroups()
}
function drawGroups(){
 const body=$('#shopBody')
 const dock=$('.shopShell .dock');if(dock)dock.hidden=groups.some(g=>g.files.length>0)
 if(!groups.some(g=>g.files.length)){
 markConsent=false;step='options';groups=[{...newGroup(),name:tr('Group')+' 1'}]
 body.className=''
 body.innerHTML=customerHome()+'<details class="panel"><summary>Estimate A4 printing costs</summary>'+counterEstimate(selected)+'</details>'
 return
 }
 saveShopDraft()
 if(!$('#groups'))body.innerHTML='<div class="editor"><div class="split"><div class="stack" id="groups"></div><aside class="panel stack" id="quote"></aside></div></div>'
 body.classList.toggle('reviewing',step==='summary')
 body.classList.toggle('pfCompact',compactPrint())
 if(compactPrint()){
  groups=groups.filter(g=>g.files.length)
  $('#groups').innerHTML=compactGroups()
  fillPrintThumbs()
  return quote()
 }
 if(step==='summary'){
 $('#groups').innerHTML=reviewDetails()
 return quote()
 }
 $('#groups').innerHTML=groups.map((g,i)=>`<section class="panel stack" data-group="${i}"><div class="row"><input class="groupname" aria-label="Group name" data-prop="name" maxlength="80" value="${esc(g.name)}">${groups.length>1?btn('del:'+i,icon('Trash2'),'plain','aria-label="Remove group"'):''}</div>
 <label class="drop">${icon('Upload',28)}<strong>Choose files or drop them here</strong>PDF, JPG, PNG · ${(g.files.reduce((n,f)=>n+f.size,0)/1e6).toFixed(2)} / 100 MB<input aria-label="Upload files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg" data-upload="${i}"></label>
 ${printOptions(g,i)}${layoutChoices(g,i)}
 ${g.files.map((f,j)=>`<div class="file stack" data-file="${j}"><div class="row"><strong>${esc(f.name)} · ${f.pages}p</strong><div class="actions">${['Eye','ArrowUp','ArrowDown','Trash2'].map((k,n)=>btn(k+':'+i+':'+j,icon(k,17),'plain','aria-label="'+['Preview','Move up','Move down','Remove file'][n]+'"')).join('')}</div></div>
 ${pageControls(f,g,i,j)}${data.layoutVersion?btn("proof:"+i+":"+j,icon("Eye")+" A4 preview"):""}</div>`).join('')}</section>`).join('')+btn('add',icon('Plus')+' Add print group')+(typeof merchSliderHtml==='function'?merchSliderHtml():'')
 quote()
}
function count(spec,n){
 if(!spec)return n
 return spec.split(',').reduce((a,r)=>{const [l,h]=r.split('-').map(Number);return a+(h||l)-l+1},0)
}
async function upload(i,files){
 if(!files.length)return
 const separate=i==='new'
 const g=separate?newGroup():groups[i]
 const entering=!groups.some(group=>group.files.length)||step==='summary'
 deal=null
 for(const f of files){
 if(g.files.reduce((a,v)=>a+v.size,0)+f.size>1e8)throw Error('Group exceeds 100 MB. Add another group.')
 toast(tr('Checking')+' '+f.name)
 g.uploadGroup??=crypto.randomUUID()
 const meta=await api('upload',f,g.uploadGroup)
 if(separate&&!groups.includes(g))groups.push(g)
 activePrintFile=meta.id
 step='options'
 g.files.push({...meta,name:f.name,url:URL.createObjectURL(f),size:f.size,range:'',colors:'',image:f.type.startsWith('image/')})
 printSources.set(g.files.at(-1),f)
 if($('#shopBody')&&selected?.id===draftShop)drawGroups()
 if(entering&&compactPrint())window.scrollTo(0,0)
 toast('File added')
 }
}
async function reserve(){
 if(!data.checkoutEnabled)return toast('Customer checkout is paused.')
 if(groups.some(g=>Object.keys(g.layout||{}).length)&&!data.layoutVersion)throw Error('Open the updated preview to save layout changes.')
 if(groups.some(g=>g.layout&&(g.layout.fit==='Fill'||Math.abs(g.layout.offsetX||0)>15||Math.abs(g.layout.offsetY||0)>15||Number(g.layout.scale||100)>100||['left','right','top','bottom'].some(k=>Number(g.layout[k]||0)>0))&&!g.layoutAck))throw Error('Confirm the Fill/crop edge warning before continuing.')
 if(!data.phone)return login(false,reserve)
 if(!data.experience&&(instructions||pickupMinutes||groups.some(g=>g.orientation==='Landscape')))throw Error('Open the updated PrintFlix preview to send new print options to the shop.')
 let o
 try{
  o=await api('reserve',{...requestBody(),...(waToken?{waToken,source:'WhatsApp'}:{source:path.startsWith('/s/')?'QR':'Web'}),request:crypto.randomUUID()})
 }catch(e){
  if(/unavailable|expired/i.test(e.message)&&selected?.id){storeDel('inkDraft_'+selected.id);groups=[newGroup()];step='options';drawGroups()}
  throw e
 }
 markConsent=false;if(selected?.id)storeDel('inkDraft_'+selected.id)
 groups.flatMap(g=>g.files).forEach(f=>URL.revokeObjectURL(f.url));draftShop=null;waToken='';waLoadedToken=''
 await sync();go('/orders/'+o.id)
}
function orderList(list,merchant=false){
 return list.length?list.map(o=>`<div class="order stack"><div class="row"><strong>#${esc(o.displayNumber?o.displayNumber+' · '+o.id:o.id)} · ${money(o.amount)}</strong><div class="actions">${o.source?status(o.source,o.source!=='WhatsApp'):''}${status(o.status)}</div></div><p>${esc(shop(o.shop).name)} · ${date(o.created)} · ${o.groups.reduce((a,g)=>a+g.pages,0)} ${tr("pages")}${(o.items||[]).length?' · '+(o.items.reduce((a,x)=>a+x.quantity,0))+' stationery':''}</p>
 ${merchant?orderNote(o)+o.groups.map(g=>row(esc(g.groupRef||g.name)+' · '+g.pages+' '+tr('pages')+' · '+tr(g.orientation||'Portrait')+layoutText(g)+' · '+tr(g.duplex?'Double-sided':'Single-sided')+' ('+g.colour+' '+tr('Colour')+')',g.done?'Finished':g.printer!=null?'Printer '+(g.printer+1):'')).join('')+(typeof orderBundlesAndPackingHtml==='function'?orderBundlesAndPackingHtml(o):'')+(o.status==='PendingReview'?`<small>Manual review expires ${date(o.reviewExpiresAt||o.expires)}</small><div class="actions">${btn('reviewOrder:'+o.id+':approve:'+(o.revision||1),'Approve for payment','dark')}${btn('reviewOrder:'+o.id+':reject:'+(o.revision||1),'Reject','outline')}</div>`:o.status==='Ready'?btn('pickup:'+o.id,'Verify pickup'):o.status==='Queued'?'<small>Start by '+date(o.paid+900000)+'</small><div class="actions">'+btn('next:'+o.id,'Print next')+btn('cancel:'+o.id,'Refund')+'</div>':''):'<div class="actions orderCardBtns">'+link('/orders/'+o.id,'View order '+icon('ChevronRight'),'outline')+link('/s/'+o.shop,icon('RefreshCw',14)+' '+tr('Print again'),'outline')+'</div>'}</div>`).join(''):'<p>No orders yet.</p>'
}
const tickets=(list,manage=false)=>list.map(t=>`<div class="order stack">${row(t.order?'#'+t.order:'Support',t.status)}<p>${esc(t.message)}</p>${t.reply?'<strong>'+esc(t.reply)+'</strong>':''}${manage?btn('reply:'+t.id,'Respond'):''}</div>`).join('')
function orders(id){
 if(!id)return main.innerHTML=myOrders()+mobileDock()
 main.classList.add('narrow')
 if(!data.phone)return main.innerHTML=box('My orders','<p>Sign in with your mobile number to see your print orders.</p>'+btn('customer','Sign in','dark'))
 const o=data.orders.find(x=>x.id===id)
 if(!o)return main.innerHTML=box('My orders',link('/orders','My orders','dark'))
 const s=shop(o.shop),canPay=o.status==='Reserved'||o.status==='Approved',pendingRev=o.status==='PendingReview',isPaidSubmitted=['Queued','Printing','Ready','Collected'].includes(o.status)
 const doneGrp=o.groups.filter(g=>g.done).length,grpProgress=o.groups.length>1?`${doneGrp} of ${o.groups.length} groups completed`:''
 const mLines=(o.items||[]).map(l=>row(esc(l.nameSnapshot)+' × '+l.quantity+' ('+tr(l.fulfillmentState)+')',money(l.lineTotalPaise))).join('')
 const partnerAfterCard=isPaidSubmitted?`<section class="panel stack partnerPostCard"><strong>Know a Xerox shop? Turn that connection into an opportunity.</strong><small>Refer a stationery or print shop near your college, help it get started, and earn commissions on eligible subscriptions under the program terms.</small><div class="actions"><a class="outline" href="/partners" target="_blank" rel="noopener noreferrer">Explore Partner Program →</a></div><small>Eligibility, verification and program terms apply.</small></section>`:''
 const details=`${printStages.includes(o.status)?'':timeline(o)}${grpProgress?`<small class="subtleNote">${esc(grpProgress)}${o.printsReadyAt&&o.status!=='Ready'?' · '+tr('Items being packed'):''}</small>`:''}${summaryCards(o)}${row(esc(s.name),status(o.status))}<p>${esc(s.address)} · ${esc(s.pin)}</p>
 ${o.groups.map(g=>row(esc(g.groupRef||g.name)+' · '+g.pages+' '+tr('pages')+' · '+g.colour+' '+tr('Colour')+' · '+g.copies+'×',money(g.amount))).join('')}
 ${mLines}
 ${o.status==='Collected'?(o.reviewed?status('Reviewed'):btn('rate:'+id,'Write a review')):''}
 ${adjustments(o)}<hr>${row('Total',money(o.amount))}<div class="actions">${o.paid?btn('receipt:'+id,icon('FileText')+' Order receipt'):''}${o.trackToken?btn('copyTrack:'+o.trackToken,'Copy tracking link','outline'):''}</div>
 `
 if(compactPrint())return compactOrder(o,s,details)
 main.innerHTML=link('/orders',icon('ChevronLeft')+' My orders','back')+printProgress(o.status)+box(canPay?'Review your order':tr('Order')+' #'+(o.displayNumber?o.displayNumber+' ('+o.id+')':o.id),`
 ${details}
 ${pendingRev?`<p>Waiting for shop owner approval (expires ${date(o.reviewExpiresAt||o.expires)}). You have not been charged yet.</p>`:canPay&&!data.checkoutEnabled?'<p>Checkout is paused. No payment has been taken.</p>':canPay?`<p>${tr("Reserved until")} ${date(o.expires)}</p><p>Pickup within 3 days of printing. Cancel before printing starts. Demo refunds have no fees.</p>${btn('pay:'+id,tr('Pay')+' '+money(o.amount)+' · '+tr('Demo'),'dark')}`:o.code?`<div class="code">Pickup code <strong>${o.code}</strong></div><p>${o.deadline?tr('Collect by')+' '+date(o.deadline):'Demo queue updates automatically. No physical prints will be made.'}</p>`:'<p>'+esc(o.reason||o.status)+'</p>'}
 ${canPay||pendingRev||o.status==='Queued'?btn('cancel:'+id,'Cancel order'):''}
 ${btn('ticket:'+id,'Get help with this order')}${tickets(data.tickets.filter(t=>t.order===id))}`)+partnerAfterCard
}
const tabs=['Overview','Orders','Printers','Offline analytics','Payments','Subscription','Settings','Support','Print queue','Printers & pricing','Business hours','Shop QR code','Coupons','Profit report','Device setup','KYC & payouts','Team','WhatsApp','Products']
const ownerOffsets=new Map()
let shopSubCache=null,ownerPaymentsCache=null,pubMenuOpen=false,ownerMenuOpen=false,qrDesignCache=null,qrDraft=null,qrPhotoDraft=null,waStatusCache=null,waToken='',waLoadedToken='',camStream=null,notifDrawerOpen=false,toastNotifs=[],lastNotifSeq=0,notifSSE=null,notifShopId=''
const notifChan=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('inkora_notif_sound'):null
function playNotifChime(){
 try{
  const AudioCtx=globalThis.AudioContext||globalThis.webkitAudioContext
  if(!AudioCtx)return
  const ctx=new AudioCtx(),nowT=ctx.currentTime
  ;[1046.5,1318.5].forEach((freq,k)=>{
   const osc=ctx.createOscillator(),gain=ctx.createGain()
   osc.type='sine';osc.frequency.value=freq
   gain.gain.setValueAtTime(0.001,nowT+k*0.11)
   gain.gain.exponentialRampToValueAtTime(0.08,nowT+k*0.11+0.02)
   gain.gain.exponentialRampToValueAtTime(0.0001,nowT+k*0.11+0.25)
   osc.connect(gain);gain.connect(ctx.destination);osc.start(nowT+k*0.11);osc.stop(nowT+k*0.11+0.26)
  })
 }catch{}
}
const notifList=()=>Array.isArray(data?.notifications)?data.notifications:(data?.notifications?.notifications||[])
function handleIncomingNotif(ev){
 if(!ev||!ev.eventId)return
 const seq=Number(ev.seq||0);if(seq>lastNotifSeq)lastNotifSeq=seq
 if(!data.notifications||typeof data.notifications!=='object')data.notifications=[]
 const arr=notifList()
 if(!arr.some(n=>n.eventId===ev.eventId)){
  arr.unshift(ev)
  if(!Array.isArray(data.notifications)&&Array.isArray(data.notifications.notifications))data.notifications.unreadCount=(data.notifications.unreadCount||0)+1
 }
 const labelMap={'order.payment_confirmed':'New paid order','order.review_required':'Manual approval needed','order.agent_offline':'Windows Agent offline','order.job_failed':'Print job attention needed','agent.status_changed':'Agent status changed'}
 const title=labelMap[ev.type]||ev.type||'Shop notification'
 const msg=(ev.payload?.orderRef?'#'+ev.payload.orderRef+' · ':'')+(ev.payload?.source||ev.payload?.pcName||'')
 if(!toastNotifs.some(x=>x.eventId===ev.eventId)){
  const maxC=typeof matchMedia!=='undefined'&&matchMedia('(max-width:767px)').matches?1:3
  toastNotifs=[{...ev,title,msg},...toastNotifs].slice(0,maxC)
 }
 if(data.shopSettings?.notificationSoundEnabled!==false){
  const dedupKey='inkNotifSnd_'+ev.eventId
  if(!storeGet(dedupKey)){
   storeSet(dedupKey,'1')
   notifChan?.postMessage?.({eventId:ev.eventId})
   playNotifChime()
  }
 }
 if(data.shopSettings?.notificationBrowserEnabled&&typeof Notification!=='undefined'&&Notification.permission==='granted'){
  try{new Notification('PrintFlix · '+title,{body:msg})}catch{}
 }
 renderNotifTray()
}
notifChan&&(notifChan.onmessage=({data:m})=>{if(m?.eventId)storeSet('inkNotifSnd_'+m.eventId,'1')})
function renderNotifTray(){
 let tray=$('#inkNotifTray')
 if(!tray&&typeof document!=='undefined'){tray=document.createElement('div');tray.id='inkNotifTray';tray.className='notifTray';document.body.append(tray)}
 if(!tray)return
 tray.innerHTML=toastNotifs.map(n=>`<div class="notifCard" role="status"><strong>${esc(n.title)}</strong><small>${esc(n.msg||date(n.createdAt||Date.now()))}</small><div class="actions">${n.payload?.orderRef?btn('dismissToastNotif:'+n.eventId+':view','View','dark'):''}${btn('dismissToastNotif:'+n.eventId,'Dismiss','outline')}</div></div>`).join('')
}
function startNotifStream(sid){
 if(window.inkPreview||typeof EventSource==='undefined'||!sid)return
 if(notifShopId===sid&&notifSSE)return
 notifSSE?.close?.();notifShopId=sid
 try{
  const es=new EventSource('/v1/shops/'+encodeURIComponent(sid)+'/notifications/stream?after='+lastNotifSeq)
  es.addEventListener('notification',e=>{try{handleIncomingNotif(JSON.parse(e.data))}catch{}})
  es.onerror=()=>{/* falls back silently to 15s cursor sync */}
  notifSSE=es
 }catch{}
}
function pushLayoutUndo(g){g.layoutHistory??=[];g.layoutHistory.push(JSON.parse(JSON.stringify(g.layout||{})));if(g.layoutHistory.length>15)g.layoutHistory.shift()}
// Use the same state snapshot for onboarding, KYC and payouts. A late tab
// refresh must never replace an owner's unsaved changes or new session.
let refreshingKyc=false
async function refreshOwnerKyc(){
 const dirty=()=>!!$('#ownerKycForm[data-dirty],#reqVerifiedWithdraw[data-dirty]')
 if(refreshingKyc||!data.shop||data.shopRole==='employee'||dirty())return
 const previous=data
 refreshingKyc=true
 try{
  const fresh=await api('state')
  if(data!==previous||path!=='/merchant'||tab!=='KYC & payouts'||dialog.open||busy||
     fresh.shop?.id!==previous.shop.id||dirty())return
  if(JSON.stringify(previous.kyc)!==JSON.stringify(fresh.kyc)){
   data=fresh;shops=fresh.shops;merchant()
  }
 }finally{refreshingKyc=false}
}
function loadShopTabData(t){
 if(window.inkPreview)return
 if(!data?.shop||typeof fetch==='undefined')return
 const id=encodeURIComponent(data.shop.id)
 if(t==='Subscription'&&data.shopRole!=='employee')fetch('/v1/shops/'+id+'/subscription').then(r=>r.json()).then(r=>{shopSubCache=r;if(tab==='Subscription')merchant()}).catch(()=>{})
 if(t==='KYC & payouts')refreshOwnerKyc().catch(e=>toast(e.message))
 if(t==='Payments'&&data.shopRole!=='employee')fetch('/v1/owner/payments?shopId='+id).then(r=>r.json()).then(r=>{ownerPaymentsCache=r;if(tab==='Payments')merchant()}).catch(()=>{})
 if(t==='Shop QR code')fetch('/v1/shops/'+id+'/qr-design').then(r=>r.json()).then(r=>{qrDesignCache=r;if(tab==='Shop QR code')merchant()}).catch(()=>{})
 if(t==='WhatsApp')fetch('/v1/shops/'+id+'/whatsapp').then(r=>r.json()).then(r=>{waStatusCache=r;if(tab==='WhatsApp')merchant()}).catch(()=>{})
}
function merchant(){
 if(typeof requestAnimationFrame==='undefined'||!data.shop)return renderMerchant()
 const previous=$('#dash'),menu=$('.dashboard aside'),y=menu?.scrollTop||0
 if(previous)ownerOffsets.set(previous.dataset.tab,previous.scrollTop)
 renderMerchant()
 const dash=$('#dash'),side=$('.dashboard aside')
 dash.dataset.tab=tab
 dash.scrollTop=ownerOffsets.get(tab)||0
 side.scrollTop=y
 if(previous?.dataset.tab===tab)return
 const active=side.querySelector('.dark')
 if(active&&active.offsetTop+active.offsetHeight>side.scrollTop+side.clientHeight)side.scrollTop=active.offsetTop+active.offsetHeight-side.clientHeight
 if(active&&active.offsetTop<side.scrollTop)side.scrollTop=active.offsetTop
}
function ownerNavigation(s){
 const tabIcons=['LayoutDashboard','ShoppingBag','Printer','ChartColumn','Wallet','CreditCard','Settings','CircleHelp','ClipboardList','SlidersHorizontal','Clock','QrCode','Ticket','ChartColumn','Monitor','ShieldCheck','User','Mail','Package','Package','Wallet','ShoppingBag','Store','ClipboardList','ChartColumn','Package']
 const ownerQuick=[[0,'Overview','LayoutDashboard'],[1,'Orders','ShoppingBag'],[8,'Queue','ClipboardList'],[2,'Printers','Printer']]
 const onOtherTab=!ownerQuick.some(([idx])=>tabs[idx]===tab)
 const ownerBottomNav=`<nav class="ownerBottomNav" aria-label="Shop counter navigation">${ownerQuick.map(([idx,label,ic])=>btn('tab:'+idx,icon(ic,19)+'<span>'+tr(label)+'</span>','ownerBarBtn'+(tab===tabs[idx]?' active':''))).join('')}${btn('toggleOwnerMenu',icon('Menu',19)+'<span>'+tr('Menu')+'</span>','ownerBarBtn ownerBarMenu'+(ownerMenuOpen||onOtherTab?' active':''),'aria-label="Menu" aria-expanded="'+ownerMenuOpen+'"')}</nav>`
 const ownerDrawerHtml=ownerMenuOpen?`<button type="button" class="drawerBackdrop" data-act="toggleOwnerMenu" aria-label="Close shop menu"></button><aside class="ownerDrawer" aria-label="Shop menu"><div class="drawerHead"><div><strong>${esc(s.name)}</strong><small>${esc(tr(tab))}</small></div>${btn('toggleOwnerMenu',icon('X',20),'plain drawerClose','aria-label="Close menu"')}</div><div class="ownerDrawerList">${data.cloud?btn('cookies:open',icon('Cookie',18)+' Cookie settings','plain'):''}${tabs.map((t,i)=>btn('tab:'+i,icon(tabIcons[i]||'CircleCheck',18)+'<span>'+tr(t)+'</span>',tab===t?'dark':'plain')).join('')}</div></aside>`:''
 return {tabIcons,ownerBottomNav,ownerDrawerHtml}
}
function renderMerchant(){
 const s=data.shop
 if(!s)return pitch()
 const isEmp=data.shopRole==='employee',lc=data.lifecycle||{}
 const {tabIcons,ownerBottomNav,ownerDrawerHtml}=ownerNavigation(s)
 const nArr=notifList()
 const notifDrawerHtml=notifDrawerOpen?`<button type="button" class="drawerBackdrop" data-act="toggleNotifDrawer" aria-label="Close notifications"></button><aside class="ownerDrawer" aria-label="Notifications"><div class="drawerHead"><div><strong>Notifications</strong><small>${nArr.filter(n=>!n.readAt).length} unread</small></div>${btn('toggleNotifDrawer',icon('X',20),'plain drawerClose','aria-label="Close"')}</div><div class="ownerDrawerList">${nArr.length?nArr.slice(0,25).map(n=>`<div class="order stack">${row(esc(n.type),status(n.readAt?'Read':'New',!n.readAt))}<small>${date(n.createdAt)} ${n.payload?.orderRef?'· #'+esc(n.payload.orderRef):''}</small>${!n.readAt?btn('markNotifRead:'+n.eventId,'Mark read','outline'):''}</div>`).join(''):'<p>No notifications yet.</p>'}</div></aside>`:''
 startNotifStream(s.id)
 main.innerHTML=`<div class="row title"><h1>${esc(s.name)}</h1><div class="actions"><span class="roleChip">${esc(tr(data.shopRole||'owner'))}</span>${status(data.checkoutEnabled?(shop(s.id).online?'Online':'Offline'):'Checkout paused',shop(s.id).online)}</div></div><div class="dashboard"><aside>${tabs.map((t,i)=>btn('tab:'+i,icon(tabIcons[i]||'CircleCheck')+t,tab===t?'dark':'plain')).join('')}</aside><div id="dash" class="stack"></div></div>${ownerBottomNav}${ownerDrawerHtml}${notifDrawerHtml}`
 const list=data.queue.filter(o=>o.shop===s.id),live=list.filter(o=>['Queued','Printing','Ready'].includes(o.status))
 const sum=a=>a.reduce((v,o)=>v+o.amount,0),sales=list.filter(o=>o.status!=='Refunded'&&o.status!=='Simulated'),today=o=>new Date(o.paid||o.time).toDateString()===new Date().toDateString()
 const dash=$('#dash')
 if(lc.inGrace)dash.innerHTML+=`<div class="saBanner"><strong>3-day grace period</strong> · Online orders are paused until renewed (${date(lc.graceEndsAt)}). Login and report exports remain active.${btn('tab:5','Renew plan','dark')}</div>`
 else if(lc.expired)dash.innerHTML+=`<div class="saBanner"><strong>Subscription expired (read-only history)</strong> · Login and exports remain available. Ordinary Windows printing is unaffected.${btn('tab:5','Renew plan','dark')}</div>`
 if(tab==='Overview'){
  const ratesDone=s.bw>0,planDone=!!(s.until&&s.until>Date.now()),agentDone=!!data.agent?.paired,doneCount=(ratesDone?1:0)+(planDone?1:0)+(agentDone?1:0)
  const dismissed=storeGet('inkOwnerChecklistDismiss_'+s.id)==='1'
  if(s.until&&s.until-Date.now()<604800000&&s.until>Date.now())dash.innerHTML+=box('Renewal reminder','Valid until '+date(s.until)+btn('tab:5','View plans'))
  if(doneCount<3&&!dismissed){
   const clRow=(ok,title,sub,cta)=>`<div class="checkStep ${ok?'checkDone':''}"><b>${ok?icon('Check',15):''}</b><div><strong>${esc(tr(title))}</strong><small>${esc(sub)}</small></div>${ok?'<span class="badge good">Done</span>':cta}</div>`
   dash.innerHTML+=`<section class="panel stack ownerChecklist"><div class="row"><div><span class="checkProgress">${doneCount} of 3 complete</span><h3>${planDone?'Counter setup':'Counter setup'}</h3></div>${btn('dismissChecklist','Dismiss','plain')}</div>
   ${clRow(ratesDone,'Set print rates & hours','Customers see A4 B&W and Colour rates before ordering.',btn('tab:9','Set rates','outline'))}
   ${clRow(planDone,'Review plans','Plan activation and billing are paused in this pilot.',btn('tab:5','Select plan','dark'))}
   ${clRow(agentDone,'Pair Windows Agent','Connect your counter PC to check printer health and test one page.',`<div class="actions">${btn('tab:14','Pair PC','outline')}${!data.agent?btn('connect','Connect demo','outline'):''}</div>`)}</section>`
  }
  if(data.agent){
  const a=data.agent,review=[...a.jobs,...(a.tests||[])].filter(j=>j.stage==='Review').length
  dash.innerHTML+=btn('tab:14',icon('Monitor',24)+'<span>PrintFlix Agent<small>'+tr(a.devices?.some(d=>d.local?.some(q=>q.ready))?'Printer ready for owner test':'Check printer setup')+'</small></span>'+status(review?review+' to review':a.online?'Connected':a.paused?'Paused':a.paired?'Offline':'Pair PC',a.online&&!review)+icon('ChevronRight'),'agentStrip')
  }
  dash.innerHTML+=workbench(s,live,sales,list,today,sum)
 }
 if(tab==='Orders')dash.innerHTML+=channelOrders(s,list)
 if(tab==='Print queue')dash.innerHTML+=agentPanel(true)+queuePanel(s,list)
 if(tab==='Printers & pricing')dash.innerHTML+=(isEmp?box('Printers & pricing','<p>Only the shop owner can edit pricing.</p>'):rates(s))
 if(tab==='Business hours')dash.innerHTML+=schedule(s)
 if(tab==='Shop QR code')dash.innerHTML+=shopQr(s)
 if(tab==='Coupons')dash.innerHTML+=coupons(s,list)
 if(tab==='Profit report')dash.innerHTML+=(isEmp&&!data.reportsView?box('Profit report','<p>Report access requires owner permission.</p>'):report(s,list))
 if(tab==='Device setup')dash.innerHTML+=agentPanel(false)+(!data.agent?deviceSetup():'')+setupPanel(s)
 if(tab==='KYC & payouts')dash.innerHTML+=payoutPanel(s,list)
 if(tab==='Team')dash.innerHTML+=teamPanel(s)
 if(tab==='Printers'){
  const normList=data.printersNormalized||s.printers
  dash.innerHTML+=box('Printer settings',form('printers',`<div class="capacity">${tr("Active printers")} <strong id="slotCount">${s.printers.filter(p=>p.active).length} / ${s.slots===null?"Unlimited":s.slots||2}</strong></div><small id="slotWarning" role="alert" hidden>Deactivate another printer or change your plan.</small><div id="devices" class="stack">${s.printers.map(device).join('')}</div>${btn('device','Add printer')}`,'Save printers'))+
  box('Capabilities, duplex hardware & post-job delay',`<p><small>Normalized settings sync across devices using optimistic version locking. Hardware duplex UNSUPPORTED printers cannot enable auto-duplex.</small></p>`+normList.map((p,idx)=>{
   const cap=p.capabilities||{},unsupDuplex=cap.autoDuplex==='UNSUPPORTED'
   return `<div class="order stack">${row(esc(p.name||'Printer '+(idx+1)),status('Duplex: '+(cap.autoDuplex||'UNKNOWN'),cap.autoDuplex==='SUPPORTED'))}<form class="stack" data-printer-settings="${idx}">
    <input type="hidden" name="index" value="${idx}"><input type="hidden" name="expectedVersion" value="${p.version||1}">
    <div class="two">${field('Post-job delay (0–60 sec)','postJobDelaySeconds',p.postJobDelaySeconds??10,'type="number" min="0" max="60" required')}${field('Speed (PPM)','speedPpm',p.speedPpm??20,'type="number" min="1" max="250"')}</div>
    <label class="check"><input type="checkbox" name="allowDuplex" ${p.allowDuplex!==false&&!unsupDuplex?'checked':''} ${unsupDuplex?'disabled':''}><span>Allow automatic double-sided printing ${unsupDuplex?'(UNSUPPORTED by hardware)':''}</span></label>
    <button type="submit" class="outline">Save Printer #${idx+1} Capabilities</button>
   </form></div>`
  }).join(''))
 }
 if(tab==='Offline analytics')dash.innerHTML+=analytics(s,sum)
 if(tab==='Payments'){
  const op=ownerPaymentsCache?.shopId===s.id?ownerPaymentsCache:null
  const grossP=op?op.totals.grossOnlinePaise:sum(list),feeP=op?op.totals.merchantFeePaise:Math.round(grossP*400/10000),refP=op?op.totals.refundedPaise:(sum(list)-sum(sales)),netP=op?op.totals.netMerchantPayablePaise:Math.max(0,grossP-feeP-refP)
  dash.innerHTML+=financeCards(s,list)+box('Online payments & 4% merchant fee ledger',
   row('Gross online sales',money(grossP))+
   row('4% online merchant fee (pending approval)',money(feeP))+
   row('Refunds processed',money(refP))+
   row('Estimated provider costs (2%+GST / 0.25%+GST)',op?money(op.totals.estimatedProviderGatewayCostPaise+op.totals.estimatedProviderRouteCostPaise):money(Math.round(grossP*0.0236)))+
   row('Net merchant payable (est.)',money(netP))+
   row('Offline walk-in platform fee','0% (Walk-ins belong 100% to shop)')+
   '<p><small>Gateway/Route costs are non-binding estimates reconciled from provider reports. Online collection stays disabled until Route KYC verification completes.</small></p>'+
   list.map(o=>row('#'+o.id+' · '+o.status,money(o.amount)+(o.merchantFeePaise?' (Fee '+money(o.merchantFeePaise)+')':''))).join('')
  )
 }
 if(tab==='Subscription'){
  if(isEmp){
   dash.innerHTML+=box('Subscription (owner only)','<p>Only the shop owner can purchase, upgrade, add extra devices, or view subscription invoices.</p>')
  }else{
   const ent=data.entitlements?.entitlements||{}
   const activeP=s.printers.filter(p=>p.active).length
   const pairedA=data.agent?.devices?.length||0
   const refStatus=s.referrer?row('Referred by partner',esc(s.referrer))+(s.billing?.length?'<small>Referral attribution locked after first paid subscription.</small>':''):(!s.billing?.length?form('bindReferral',field('Partner referral code (optional)','code','','maxlength="12" placeholder="ABCDE12345"'),'Apply referral code'):'<small>Referral window closed after first paid subscription.</small>')
   const addonBox=ent.unlimitedPrinters?'<p><small>Unlimited PCs, printers, and employees included — no extra device add-ons needed.</small></p>':form('ownerAddonForm',select('code',['extra_printer','extra_agent'],'extra_printer')+field('Quantity','quantity',1,'type="number" min="1" max="20" required')+select('applyMode',['now','next_renewal'],'now')+'<small>Prorated immediately for remaining cycle or scheduled for next renewal (will not activate early).</small>','Apply / Schedule add-on')
   const invRows=shopSubCache?.shopId===s.id?(shopSubCache.invoices||[]).map(v=>row(v.id+' · '+v.cycle,money(v.amount_paise)+' ('+v.status+')')).join(''):''
   const pendRows=shopSubCache?.shopId===s.id?[...(shopSubCache.pendingAddons||[]).map(a=>row('Scheduled '+a.code+' ×'+a.quantity,'Next renewal')),...(shopSubCache.pendingChanges||[]).map(c=>row('Scheduled change: '+c.target_plan_id,c.status))].join(''):''
   const subEnt=data.entitlements||{}
   const trialControls=subEnt.cycle==='trial'&&subEnt.mandateStatus!=='cancelled'?row('AutoPay mandate ('+(subEnt.trialSelectedCycle||'monthly')+')',status(subEnt.mandateStatus||'authorized_trial',true))+'<div class="actions">'+btn('cancelTrial','Cancel AutoPay before first debit','outline')+'</div>':''
   dash.innerHTML+=box('Subscription & entitlements',row('Current plan & status',esc(s.plan)+' · '+esc(lc.status||'Unactivated'))+(s.until?row('Valid / trial until',date(s.until)):'')+row('Active printers',activeP+' / '+(ent.effectiveMaxPrinters??'Unlimited'))+row('Paired Windows agents',pairedA+' / '+(ent.effectiveMaxAgents??'Unlimited'))+row('WhatsApp monthly quota',ent.waMonthlyQuota?ent.waMonthlyQuota+' msgs/mo':'0 (Excluded)')+trialControls+refStatus+pendRows+(invRows?'<h3>Invoices</h3>'+invRows:'')+s.billing.map(x=>row(date(x.time)+' ('+(x.cycle||'')+')',money(x.amount))).join(''))+box('Extra printer (₹149/mo) & agent (₹99/mo) add-ons',addonBox)+plans(true)
  }
 }
 if(tab==='Settings'){
  const ss=data.shopSettings||{automationMode:'AUTO',acceptingOrders:true,notificationSoundEnabled:true,notificationBrowserEnabled:false,version:1}
  const hasGeoPin=Number.isFinite(Number(s.lat))&&Number.isFinite(Number(s.lon))&&s.lat!==null&&s.lon!==null
  dash.innerHTML+=box('Shop details & map pin',form('settings',field('Shop name','name',s.name)+field('Address','address',s.address)+field('PIN code','pin',s.pin)+'<div class="two">'+field('Latitude (-85..85)','lat',s.lat??'','type="number" step="any" min="-85" max="85"')+field('Longitude (-180..180)','lon',s.lon??'','type="number" step="any" min="-180" max="180"')+'</div>'+field('Paste map URL or "lat, lon"','mapPaste','','placeholder="https://www.openstreetmap.org/?mlat=23.07&mlon=72.51"')+`<div class="actions">${btn('coords','Use current location','outline')}${btn('parseMapPin','Extract coordinates','outline')}${btn('clearPin','Clear pin','outline')}${hasGeoPin?`<a class="outline" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat=${Number(s.lat)}&amp;mlon=${Number(s.lon)}#map=17/${Number(s.lat)}/${Number(s.lon)}">Preview public location</a>`:''}</div><small id="pinCoordHint">Optional: coordinates are public when saved; clearing removes map pin while keeping address &amp; QR stable.</small>`+field('B&W per page (₹)','bw',s.bw/100,'type="number" step=".01" required')+field('Colour per page (₹)','color',s.color/100,'type="number" step=".01" required'),'Save changes'))+
  box('Order automation & notification alerts',form('shopSettingsForm',`<input type="hidden" name="expectedVersion" value="${ss.version||1}">
   <label>Order approval mode${select('automationMode',['AUTO','MANUAL'],ss.automationMode||'AUTO')}</label>
   <small>AUTO sends paid orders straight to queue. MANUAL holds orders as PendingReview for 10 min without charging until you approve.</small>
   <label class="check"><input type="checkbox" name="acceptingOrders" ${ss.acceptingOrders!==false?'checked':''}><span>Accepting online orders</span></label>
   <label class="check"><input type="checkbox" name="notificationSoundEnabled" ${ss.notificationSoundEnabled!==false?'checked':''}><span>Play Web Audio sound alert on new paid / review orders</span></label>
   <label class="check"><input type="checkbox" name="notificationBrowserEnabled" ${ss.notificationBrowserEnabled?'checked':''}><span>Show browser desktop notifications</span></label>
   <div class="actions">${btn('testNotifSound','Test sound','outline')}${btn('enableBrowserNotif','Enable browser notifications','outline')}</div>`,'Save automation settings'))+
  btn('tab:11','Shop QR code')
 }
 if(tab==='Support')dash.innerHTML+=box('Support',btn('ticket','Open a ticket')+tickets(data.tickets.filter(t=>t.shop===s.id),true))
 if(tab==='WhatsApp')dash.innerHTML+=whatsappPanel(s)
 if(tab==='Products'&&typeof productsPanel==='function')dash.innerHTML+=productsPanel(s)
}
function device(p){return printerCard(p)}
function missing(){main.innerHTML=box('Page unavailable',link('/','Back to shops','dark'))}
function render(){
 if(window.inkPreview&&data){if(location.pathname.startsWith('/merchant'))data.shop=window.inkPreview.shop;else delete data.shop}
 journeyCleanup?.();journeyCleanup=null;disposeMap()
 path=location.pathname
 if(data.cloud&&location.hostname==='partner.printflix.in'){
  $('header').innerHTML='<div class="wrap bar"><a href="https://printflix.in"><img src="/logo.svg" width="39" height="39" alt="PrintFlix"></a><strong>PrintFlix Partners</strong>'+link('/login','Sign in','outline')+link('/register','Apply','dark')+'</div>'
  $('footer').innerHTML=''
  hostedPage('partner',['/register','/partner'].includes(path)?'apply':'login')
  return
 }
 shell()
 const [_,route,id,subId]=path.split('/')
 if(data.cloud&&businessPage(route,id)){document.title='PrintFlix · '+(main.querySelector('h1')?.textContent||'Business');return}
 if(data.cloud&&hostedPage(route,id)){if(typeof requestAnimationFrame==='function')requestAnimationFrame(motionLayout);return}
 if(route!=='register'&&route!=='login')afterLogin=null
 if(!route||route==='shops')home()
 else if(route==='shop'||route==='s')builder(shop(id))
 else if(route==='orders')orders(id)
 else if(route==='track')trackView(id)
 else if(route==='register')main.innerHTML=access(true,true,true,false)
 else if(route==='login')main.innerHTML=access(id==='owner'||id==='register',id==='register',true,id==='employee')
 else if(route==='for-shops')main.innerHTML=forShopsShowcase()
 else if(route==='partners'){main.innerHTML=partnerPage()+mobileDock();setupJourney();setupGsapMotion?.()}
 else if(route==='partner')main.innerHTML=partnerPortal()
 else if(route==='plans')main.innerHTML=plans()+mobileDock()
 else if(route==='download')main.innerHTML=downloadAgentPage()
 else if(route==='merchant')merchant()
 else if(route==='admin')admin(id)
 else if(route==='help')main.innerHTML=helpPage()+mobileDock()
 else if(route==='legal')main.innerHTML=legalPage(id,subId||'')
 else if(DIRECT_LEGAL_ROUTES[route])main.innerHTML=legalPage(DIRECT_LEGAL_ROUTES[route].doc,id||DIRECT_LEGAL_ROUTES[route].sec||'1')
 else missing()
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(motionLayout)
 document.title='PrintFlix · '+tr(route==='merchant'&&data.shop?tab:main.querySelector('h1,h2')?.textContent||'Find shops')
}
async function action(a){
 const [key,i,j]=a.split(':')
 if(data.cloud){
  if(key==='trackMode')return switchOrderMode(i)
  if(key==='replayCounter')return animateShopDesk()
  if(key==='member')return membershipAction(i,j)
  if(key==='paper')return scanAction(i,j)
  if(key==='tour')return shopTour(i)
  if(key==='listing'){
   const listed=i==='show'
   await api('listing',{listed,version:Number(data.shop.version)})
   await sync();render()
   return toast(listed?'Shop listed':'QR and direct link only')
  }
  if(key==='cashSwitch'||key==='autoCash'){
   const enabled=i==='on'
   if(key==='cashSwitch')await api('cashSwitch',{enabled})
   else await api('counterPolicy',{mode:enabled?'auto':'manual',limit:data.report.policy.limit/100})
   await sync();render()
   return toast((key==='cashSwitch'?'Pay at Shop':'Auto-accept')+(enabled?' turned on':' turned off'))
  }
  if(key==='doc')return documentAction(i,j)
  if(key==='layout')return chooseLayout(i,j)
  if(key==='copyNumber'){await navigator.clipboard.writeText(i);return toast('Order number copied')}
  if(key==='contactReview'){await api('staffContactReview',{id:i,status:j});return staffScreen()}
  if(key==='staffReset'){staffGate();return api('staffEnd')}
  if(key==='review'){await api('staffReview',{id:i,status:j});return staffScreen()}
  if(key==='clearPin'){await api('savePin',{clear:true});await sync();return render()}
  if(key==='pinHere'){
   const f=$('#savePin')
   if(!navigator.geolocation)return toast('Please enter coordinates manually.')
   return navigator.geolocation.getCurrentPosition(({coords})=>{f.elements.lat.value=coords.latitude.toFixed(6);f.elements.lon.value=coords.longitude.toFixed(6);updateOwnerMapFromInputs?.()},()=>toast('Location unavailable. Enter coordinates manually.'),{timeout:12000,enableHighAccuracy:true})
  }
  if(key==='mailPreset'){
   const [,presetLabel,presetPath]=a.split(':'),f=$('#staffPreview')
   if(f&&presetLabel&&presetPath){f.elements.label.value=presetLabel;f.elements.url.value='https://printflix.in'+presetPath;f.dispatchEvent(new Event('input'));toast('Button preset updated')}
   return
  }
  if(key==='login'&&!data.shop)return go('/login/owner')
  if(key==='cookies'){
   if(i==='open'){if(pubMenuOpen){pubMenuOpen=false;shell()}if(ownerMenuOpen){ownerMenuOpen=false;render()}if(!$('.cookiePanel'))document.body.insertAdjacentHTML('beforeend',cookiePanel());return}
   if(!['allow','deny'].includes(i))return
   const selected=$('#firstLanguage')?.value
   const changed=selected&&selected!==lang
   if(changed){lang=selected;document.documentElement.lang=lang}
   storeSet('pfCookieChoiceV1',i)
   if(i==='deny'){
    for(const k of ['inkora-language','inkSavedShops','inkPrintPref','inkLastShopId','inkGuest'])storeDel(k)
    try{Object.keys(localStorage).filter(k=>/^ink(Draft_|NotifSnd_|OwnerChecklistDismiss_)/.test(k)).forEach(storeDel)}catch{}
   }else storeSet('inkora-language',lang)
   $('.cookiePanel')?.remove()
   if(changed)return render()
   if(path==='/'||path==='/shops')home()
   return
  }
  if(key==='toggleSaveShop'&&preferenceChoice()!=='allow'){toast('Allow preferences to save shops on this browser.');return action('cookies:open')}
  if(key==='toggleOwnerMenu'){
   const trigger=main.querySelector('.ownerBarMenu')
   if(!trigger||!data.shop)return
   ownerMenuOpen=!ownerMenuOpen
   trigger.setAttribute('aria-expanded',String(ownerMenuOpen))
   if(ownerMenuOpen){
    main.insertAdjacentHTML('beforeend',ownerNavigation(data.shop).ownerDrawerHtml)
    const drawer=main.querySelector('.ownerDrawer')
    drawer.querySelector('.drawerClose').focus()
    drawer.querySelector('.dark')?.scrollIntoView({block:'nearest'})
    drawer.onkeydown=e=>{
     if(e.key==='Escape'){e.preventDefault();trigger.click()}
     if(e.key==='Tab'){
      const buttons=drawer.querySelectorAll('button'),first=buttons[0],last=buttons[buttons.length-1]
      if(e.shiftKey&&e.target===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&e.target===last){e.preventDefault();first.focus()}
     }
    }
   }else{
    main.querySelectorAll('.ownerDrawer,.drawerBackdrop').forEach(el=>el.remove())
    trigger.focus({preventScroll:true})
   }
   return
  }
  if(key==='tab')return go('/merchant/'+cloudPaths[+i])
  if(key==='cloudPair'){
   const {code}=await api('pairAgent')
   return modal('Pair this PC','<p>In PrintFlix for Windows choose Pair shop and paste this code within five minutes. This code works once.</p><input id="cloudCode" readonly value="'+esc(code)+'" aria-label="Pairing code">'+btn('copyCloud','Copy code','dark'))
  }
  if(key==='copyCloud'){
   const el=$('#cloudCode');el.select()
   try{await navigator.clipboard.writeText(el.value);toast('Code copied')}catch{toast('Press Ctrl+C to copy')}
   return
  }
  if(key==='printerOn'||key==='printerOff'){
   const enabled=key==='printerOn'
   if(!confirm(enabled?'I verified this printer UUID. Allow approved jobs to use paper on this printer?':'Stop new assignments? Check the printer for existing jobs.'))return
   await api('printerEnrollment',{device:i,printer:j,enabled})
   await sync();return render()
  }
  if(key==='unpairPC'){
   if(!confirm('Disconnect this PC and stop new assignments? Check any jobs already printing.'))return
   await api('disconnectAgent',{id:i})
   try{
    for(const p of await api('printerEnrollment'))if(p.device===i&&p.enabled)
     await api('printerEnrollment',{device:i,printer:p.printer,enabled:false})
   }catch{toast('PC disconnected. Check printer approvals before taking new orders.')}
   return showPCs()
  }
  if(key==='removeProduct')return saveCounter({products:productList(data.counter).filter((_,n)=>n!==+i)})
 }
 if(key==='printFile'){activePrintFile=i;step='options';drawGroups();window.scrollTo(0,0);return}
 if(key==='priceInfo')return $('#quote').scrollIntoView({block:'start',behavior:'smooth'})
 if(key==='copyPickup'){
  const s=shop(data.orders.find(o=>o.id===i).shop)
  const value=j==='map'&&hasPoint(s)?'https://www.openstreetmap.org/?mlat='+Number(s.lat)+'&mlon='+Number(s.lon):[s.address,s.pin].filter(Boolean).join(', ')
  if(!navigator.clipboard)return modal('Pickup location','<p>'+esc(value)+'</p>')
  await navigator.clipboard.writeText(value);return toast(j==='map'?'Location copied':'Address copied')
 }
 if(await handleAdminAction(key,i,j))return
 if(await handlePartnerAction(key,i,j))return
 if(key==='legalSection'){legalActiveSection=i;legalDrawerOpen=false;return render()}
 if(key==='toggleLegalDrawer'){legalDrawerOpen=!legalDrawerOpen;return render()}
 if(key==='cancelTrial'&&data.shop){
  await v1Send('/v1/subscriptions/trial/cancel','POST',{reason:'Owner cancelled AutoPay before first debit'})
  shopSubCache=await fetch('/v1/shops/'+encodeURIComponent(data.shop.id)+'/subscription').then(r=>r.json()).catch(()=>null)
  await sync();merchant();toast('Trial AutoPay cancelled');return
 }
 if(key==='validateRefBtn'){
  const code=String($('#regPartnerCode')?.value||'').trim().toUpperCase()
  const boxEl=$('#refStatusNote')
  if(!code){if(boxEl)boxEl.innerHTML='<small>Enter a partner referral code to verify.</small>';return}
  try{
   const res=await v1Send('/v1/referrals/validate','POST',{code,bindShop:false})
   if(boxEl)boxEl.innerHTML=data.cloud?'<small class="inlineGreen">Valid referral · '+esc(res.code)+'</small>':`<small class="inlineGreen">Verified partner: ${esc(res.partnerName)} (${esc(res.partnerCity||'')}) · Code ${esc(res.code)}</small>`
  }catch(e){
   if(boxEl)boxEl.innerHTML=`<small style="color:#c81e1e">${esc(e.message)}</small>`
  }
  return
 }
 if(key==='commercialActivateBtn'&&data.shop){
  const res=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/commercial/activate','POST',{})
  await sync();merchant();toast('Commercial go-live activated');return
 }
 if(key==='quoteOwnerWithdrawBtn'&&data.shop){
  const rupees=Number($('#ownerWithdrawRupees')?.value||1)
  const q=await v1Send('/v1/owner/withdrawals/quote','POST',{amountPaise:Math.round(rupees*100)})
  const qBox=$('#ownerWithdrawQuote')
  if(qBox)qBox.innerHTML=`<div class="quoteBox">${row('Gross withdrawal',money(q.grossPaise))}${row('Provider transfer fee (est.)','−'+money(q.providerFeePaise))}${row('Applicable tax (18% on fee)','−'+money(q.taxPaise))}${row('PrintFlix fee','₹0 (0% fee, no min)')}${row('Expected bank credit',money(q.netPaise))}<small>${esc(q.estimatedSettlementNote)}</small></div>`
  return
 }
 if(key==='acceptLegalPolicy'){await v1Send('/v1/auth/consent','POST',{policyVersion:LEGAL_META.version,accepted:true});return toast('Policy acceptance recorded')}
 if(key==='proof')return openProof(groups[i],groups[i].files[j])
 if(key==='channel'){orderChannel=i;return merchant()}
 if(key==='agentCode'){
 const {code}=await api('pairAgent')
 lastPairCode={code,expires:Date.now()+300000}
 if(path==='/merchant'||path==='/download')render()
 return modal('Pair Windows agent','<p>Enter this single-use code within five minutes in the PrintFlix tray (<b>Pair shop</b>) or <b>PrintFlixSetup.exe</b>. Each PC gets its own device credential up to your plan cap.</p><div class="code"><strong>'+esc(code)+'</strong></div><div class="actions">'+btn('copyPairCode','Copy code','dark')+'<a class="outline" download="PrintFlixSetup.exe" href="/download/PrintFlixSetup.exe">Download PrintFlixSetup.exe</a></div>')
 }
 if(key==='removePC')return modal('Disconnect agent',box('Remove this PC?',btn('disconnectAgent:'+i,'Disconnect','dark')))
 if(key==='agentOff')return modal('Disconnect agent',box('Online orders will pause',btn('disconnectAgent','Disconnect and pause orders','dark')))
 if(key==='resolvePrint')return modal('Check the physical output','<p>Retry only if no pages printed. Confirm completion if the entire group is printed.</p><div class="actions">'+btn('resolveJob:'+i+':'+j+':retry','Retry group')+btn('resolveJob:'+i+':'+j+':done','Confirm complete','dark')+'</div>')
 if(key==='resolveJob'){
 await api('resolveAgent',{id:i,index:+j,choice:a.split(':')[3]});dialog.close();await sync();return merchant()
 }
 if(key==='togglePubMenu'){pubMenuOpen=!pubMenuOpen;return shell()}
 if(key==='toggleOwnerMenu'){ownerMenuOpen=!ownerMenuOpen;return merchant()}
 if(key==='queueSrc'){orderSource=i;return merchant()}
 if(key==='setLayoutProp'){const val=a.split(':')[3];pushLayoutUndo(groups[i]);groups[i].layout??={};groups[i].layout[j]=['nup','rotation','scale','margin','left','right','top','bottom','offsetX','offsetY','repeatCount','repeatPage','repeatFileIndex'].includes(j)?Number(val):val;groups[i].layoutAck=false;savePrintPref(groups[i]);return drawGroups()}
 if(key==='fillRepeatSide'){pushLayoutUndo(groups[i]);groups[i].layout??={};groups[i].layout.arrangement='REPEAT_PAGE';groups[i].layout.repeatCount=Math.max(1,Number(groups[i].layout.nup||1));groups[i].layoutAck=false;savePrintPref(groups[i]);return drawGroups()}
 if(key==='toggleAutomation'&&data.shop){
  const cur=data.shopSettings||{automationMode:'AUTO',version:1}
  const nextMode=cur.automationMode==='MANUAL'?'AUTO':'MANUAL'
  data.shopSettings=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/settings','PUT',{automationMode:nextMode,expectedVersion:cur.version})
  await sync();merchant();toast('Automatic printing '+(nextMode==='AUTO'?'On (AUTO)':'Off (MANUAL approval)'));return
 }
 if(key==='toggleAccepting'&&data.shop){
  const cur=data.shopSettings||{acceptingOrders:true,version:1}
  data.shopSettings=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/settings','PUT',{acceptingOrders:cur.acceptingOrders===false,expectedVersion:cur.version})
  await sync();merchant();toast(data.shopSettings.acceptingOrders?'Shop accepting online orders':'Online orders paused');return
 }
 if(key==='reviewOrder'){
  const [,,dec,rev]=a.split(':')
  await v1Send('/v1/orders/'+encodeURIComponent(i)+'/review','POST',{decision:dec==='reject'?'REJECT':'APPROVE',expectedRevision:Number(rev||1),reason:dec==='reject'?'Rejected by shop counter':''})
  await sync();merchant();toast(dec==='reject'?'Order rejected':'Order approved — awaiting customer payment');return
 }
 if(key==='toggleNotifDrawer'){notifDrawerOpen=!notifDrawerOpen;return merchant()}
 if(key==='markNotifRead'&&data.shop){
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/notifications/'+encodeURIComponent(i)+'/read','POST',{})
  const item=notifList().find(n=>n.eventId===i);if(item)item.readAt=Date.now()
  return merchant()
 }
 if(key==='dismissToastNotif'){
  const goView=a.split(':')[2]==='view'
  toastNotifs=toastNotifs.filter(n=>n.eventId!==i);renderNotifTray()
  if(goView&&data.shop){tab='Orders';merchant()}
  return
 }
 if(key==='testNotifSound'){playNotifChime();toast('Notification sound played');return}
 if(key==='enableBrowserNotif'){
  if(typeof Notification==='undefined')return toast('Browser notifications unavailable on this browser.')
  const p=await Notification.requestPermission()
  if(p==='granted'&&data.shop){await v1Send('/v1/notifications/subscriptions','POST',{shopId:data.shop.id,endpoint:location.origin+'/push/'+encodeURIComponent(data.shop.id),platform:'web'}).catch(()=>{});toast('Browser notifications enabled')}
  else toast('Permission: '+p)
  return
 }
 if(key==='merchAdd'){
  const prod=shopCatalogCache?.products?.find(p=>p.id===i);if(!prod||prod.availableQty<1)return toast(tr('Sold out'))
  selectedMerch[i]={product:prod,qty:1};deal=null
  if($('#merchSliderWrap'))$('#merchSliderWrap').outerHTML=merchSliderHtml()
  if($('#quote'))quote()
  toast('Added '+prod.name);return
 }
 if(key==='merchQty'){
  const prod=shopCatalogCache?.products?.find(p=>p.id===i)
  const cur=selectedMerch[i]?.qty||0,next=cur+Number(j)
  if(next<=0)delete selectedMerch[i]
  else if(prod)selectedMerch[i]={product:prod,qty:Math.min(prod.maxPerOrder||20,next)}
  deal=null
  if($('#merchSliderWrap'))$('#merchSliderWrap').outerHTML=merchSliderHtml()
  if($('#quote'))quote()
  return
 }
 if(key==='merchScroll'){const trk=$('.merchTrack');if(trk)trk.scrollBy({left:Number(i)*220,behavior:'smooth'});return}
 if(key==='prodFilter'){prodFilter=i;return merchant()}
 if(key==='toggleMerchSuggest'&&data.shop){
  const cur=data.shopProducts?.config?.suggestionsEnabled!==false
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/merchandise-settings','PATCH',{suggestionsEnabled:!cur})
  await sync();return merchant()
 }
 if(key==='toggleProdStatus'&&data.shop){
  const [,,st,rev]=a.split(':')
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/products/'+encodeURIComponent(i),'PATCH',{status:st,expectedRevision:Number(rev)})
  await sync();merchant();return toast('Updated product status')
 }
 if(key==='archiveProd'&&data.shop){
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/products/'+encodeURIComponent(i),'PATCH',{status:'Archived',expectedRevision:Number(j)})
  await sync();merchant();return toast('Product archived')
 }
 if(key==='moveProdRank'&&data.shop){
  const list=(data.shopProducts?.products||[]).filter(p=>p.status==='Published').map(p=>p.id)
  const idx=list.indexOf(i);if(idx>0){[list[idx-1],list[idx]]=[list[idx],list[idx-1]]}
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/products/order','PUT',{orderedIds:list})
  await sync();return merchant()
 }
 if(key==='stockAdj'&&data.shop){
  const [,,dStr,ver]=a.split(':'),delta=Number(dStr)>0?5:-1
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/products/'+encodeURIComponent(i)+'/stock-adjustments','POST',{delta,reason:delta>0?'Restock':'Counter sale',expectedVersion:Number(ver)})
  await sync();merchant();return toast('Stock adjusted')
 }
 if(key==='confirmBundle'){
  const [,,bid,ver]=a.split(':')
  await v1Send('/v1/shops/'+encodeURIComponent(i)+'/bundles/'+encodeURIComponent(bid)+'/confirm','POST',{expectedVersion:Number(ver)})
  await sync();merchant();return toast('Bundle marked sorted')
 }
 if(key==='assignBin'){
  const binId=typeof prompt==='function'?prompt('Enter pickup bin/shelf label (e.g. Shelf B2):','Bin 1'):'Bin 1'
  if(!binId)return
  await v1Send('/v1/shops/'+encodeURIComponent(i)+'/bundles/'+encodeURIComponent(j)+'/assign-bin','POST',{binId})
  await sync();merchant();return toast('Assigned bin '+binId)
 }
 if(key==='packLine'){
  const [,,oid,lid,act,ver]=a.split(':')
  const reason=act==='REPORT_SHORTAGE'&&typeof prompt==='function'?prompt('Reason for shortage:','Out of stock')||'Out of stock':''
  await v1Send('/v1/shops/'+encodeURIComponent(i)+'/orders/'+encodeURIComponent(oid)+'/items/'+encodeURIComponent(lid)+'/packing','PATCH',{action:act,reason,expectedVersion:Number(ver)})
  await sync();merchant();return toast('Packing status updated')
 }
 if(key==='scaleStep'){pushLayoutUndo(groups[i]);groups[i].layout??={};groups[i].layout.scale=Math.max(25,Math.min(200,Number(groups[i].layout.scale??100)+Number(j)));groups[i].layoutAck=false;savePrintPref(groups[i]);return drawGroups()}
 if(key==='previewPageStep'){groups[i].previewPage=Math.max(1,(Number(groups[i].previewPage||1)+Number(j)));return drawGroups()}
 if(key==='nudgeLayout'){const[,,dx,dy]=a.split(':');pushLayoutUndo(groups[i]);groups[i].layout??={};groups[i].layout.offsetX=Math.max(-100,Math.min(100,Number(groups[i].layout.offsetX||0)+Number(dx)));groups[i].layout.offsetY=Math.max(-100,Math.min(100,Number(groups[i].layout.offsetY||0)+Number(dy)));groups[i].layoutAck=false;return drawGroups()}
 if(key==='cropPreset'){const pct=Number(j)||0;pushLayoutUndo(groups[i]);groups[i].layout??={};for(const k of ['top','right','bottom','left'])groups[i].layout[k]=pct;groups[i].layoutAck=false;savePrintPref(groups[i]);return drawGroups()}
 if(key==='cropCycle'){pushLayoutUndo(groups[i]);groups[i].layout??={};const steps=[0,5,10,15,25],cur=Number(groups[i].layout[j]||0),idx=steps.indexOf(cur);groups[i].layout[j]=steps[(idx+1)%steps.length];groups[i].layoutAck=false;savePrintPref(groups[i]);return drawGroups()}
 if(key==='toggleSaveShop'){const sid=a.split(':')[1],list=savedShops(),on=list.includes(sid),next=on?list.filter(x=>x!==sid):[sid,...list].slice(0,12);storeSet('inkSavedShops',JSON.stringify(next));toast(on?'Removed from saved shops':'Shop saved for quick return');if(path==='/'||path==='/shops')return home();if(selected?.id===sid)return builder(selected);return render()}
 if(key==='applySavedPref'){const pref=savedPrintPref(),g=groups[i];if(g&&pref){pushLayoutUndo(g);g.mode=(pref.mode==='Colour'||pref.mode==='Custom')&&!selected.colour?'B&W':(pref.mode||'B&W');g.duplex=!!(pref.duplex&&selected.duplex);g.orientation=pref.orientation||'Portrait';if(pref.layout)g.layout={...pref.layout};g.layoutAck=false;toast('Applied your usual setup');return drawGroups()}return}
 if(key==='restoreDraft'){const sid=a.split(':')[1],d=loadShopDraft(sid);if(d&&selected?.id===sid){pickupMinutes=d.pickupMinutes??0;instructions=d.instructions||'';groups=d.groups;step='options';toast('Draft restored');return drawGroups()}return}
 if(key==='discardDraft'){const sid=a.split(':')[1];storeDel('inkDraft_'+sid);toast('Draft discarded');if(path==='/'||path==='/shops')return home();if(selected?.id===sid){groups=[newGroup()];return drawGroups()}return render()}
 if(key==='dismissChecklist'){if(data.shop?.id)storeSet('inkOwnerChecklistDismiss_'+data.shop.id,'1');return merchant()}
 if(key==='undoLayout'){const prev=groups[i].layoutHistory?.pop();if(prev){groups[i].layout=prev;groups[i].layoutAck=false}return drawGroups()}
 if(key==='applyLayoutAll'){const tpl=JSON.parse(JSON.stringify(groups[i].layout||{}));for(const gr of groups){pushLayoutUndo(gr);gr.layout=JSON.parse(JSON.stringify(tpl));gr.layoutAck=groups[i].layoutAck}toast('Applied layout to all groups');return drawGroups()}
 if(key==='resetLayout'){pushLayoutUndo(groups[i]);groups[i].layout={};groups[i].layoutAck=false;return drawGroups()}
 if(['amount','sideChoice','rotatePage','modeChoice','pages'].includes(key))return updateGroup(key,i,j,a.split(':')[3])
 if(key==='pickupTime'){pickupMinutes=Number(i);drawGroups();return}
 if(key==='bucket'){orderBucket=i;orders();return}
 if(key==='checkoutStep'){
 step=i;drawGroups()
 $('#shopBody').scrollIntoView({block:'start',behavior:'instant'})
 return
 }
 if(key==='stage')return seekStage(i)
 if(key==='applyNow')return $('#partnerApply')?.scrollIntoView({block:'center',behavior:'smooth'})
 if(key==='ticker'){
 const paused=$('.ribbon').classList.toggle('still'),control=$('[data-act=ticker]')
 control.innerHTML=icon(paused?'Play':'Pause',16)
 control.setAttribute('aria-label',paused?'Resume scrolling text':'Pause scrolling text')
 return
 }
 if(key==='access'&&i==='register')return login(true,afterLogin,true)
 if(key==='access'){if(dialog.open)return login(i==='owner',afterLogin,false,i==='employee');return go('/login/'+i)}
 if(key==='slide')return shiftReview(+i)
 if(key==='auto'){slideStop=!slideStop;$('#autoplay').innerHTML=icon(slideStop?'Play':'Pause');$('#autoplay').setAttribute('aria-label',slideStop?'Play':'Pause');return}
 if(key==='rate')return modal('Write a review',form('review','<input type="hidden" name="id" value="'+i+'"><label>Rating<select name="stars" required><option value="">Select stars</option>'+[5,4,3,2,1].map(n=>'<option value="'+n+'">'+n+' / 5</option>').join('')+'</select></label><label>Comment<textarea name="message" required minlength="5" maxlength="240"></textarea></label><small>Public with the shop name. Leave out personal details.</small>','Publish review'))
 if(key==='decision'){await api('partnerDecision',{id:i,status:j});await sync();return render()}
 if(key==='span'||key==='queueView'){if(key==='span')spanDays=Number(i);else queueFilter=i;merchant();return}
 if(key==='motion'){
 const stopped=$('.story').classList.toggle('paused'),button=$('[data-act=motion]')
 button.innerHTML=icon(stopped?'Play':'Pause',15);button.setAttribute('aria-label',stopped?'Play demo':'Pause demo');return
 }
 if(key==='studio')return studio(i)
 if(key==='browse'){dialog.close();$('#near').scrollIntoView();return}
 if(key==='pick'){dialog.close();go('/shop/'+i);if(selected.online&&shopPreference!=='files')studio(shopPreference);return}
 if(key==='applyCoupon')return applyPromo()
 if(key==='useSheet'){
 if(!composed)return
 const file=composed
 dialog.close();composed=null
 if(data.cloud)return addDocuments([file],0)
 if(groups.at(-1).files.length)groups.push(newGroup())
 const g=groups.at(-1);g.name=tr(toolsList.find(t=>t[0]===tool)[2]);g.mode=tool==='photos'&&selected.colour?'Colour':'B&W'
 await upload(groups.length-1,[file]);$('.file')?.scrollIntoView({block:'nearest'});return
 }
 if(key==='seeRewards')return $('#partnerRewards')?.scrollIntoView({block:'center',behavior:'smooth'})
 if(key==='sampleStep'){$('#orderExample').innerHTML=orderExampleBody(+i);return}
 if(key==='reportRange'&&['1','7','30'].includes(i)){
  const el=$('#pfReport')
  if(!el)return
  ledgerDays=Number(i);el.innerHTML=reportBody(el.dataset.view)
  el.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return
 }
 if(key==='exportReport'||key==='xlsxReport')return exportReport(i,key==='xlsxReport')
 if(key==='refreshState')return bootPublic()
 if(key==='push')return pushAction(i)
 if(key==='scan')return void startScanner().catch(e=>toast(e.message))
 if(key==='retryQr')return void startScanner(cameraFacing)
 if(key==='flipQr')return void startScanner(cameraFacing==='environment'?'user':'environment')
 if(key==='lightQr')return toggleQrLight(dialog.querySelector('[data-act="lightQr"]'))
 if(key==='findQr'){stopCamQr();dialog.close();return go('/#near')}
 if(key==='confirmSwitchShop'){groups.flatMap(g=>g.files).forEach(f=>URL.revokeObjectURL(f.url));dialog.close();draftShop=null;groups=[];return go(i)}
 if(key==='qrPresetLang'&&data.shop){
  const presets={en:['Scan to Print','Upload · Pay · Collect'],hi:['प्रिंट के लिए स्कैन करें','अपलोड · भुगतान · पिकअप'],gu:['પ્રિન્ટ માટે સ્કૅન કરો','અપલોડ · ચુકવણી · પિકઅપ']}
  const [ctaText,customSubtitle]=presets[i]||presets.en
  qrDraft={...(qrDraft||{shopId:data.shop.id}),shopId:data.shop.id,ctaText,customSubtitle}
  merchant();return
 }
 if(key==='resetQrDesign'&&data.shop){qrDraft=null;qrPhotoDraft='';qrDesignCache=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/qr-design','PUT',{templateKey:'cmyk',customHeading:data.shop.name,ctaText:'Scan to Print',customSubtitle:'Upload · Pay · Collect',palette:{accent:'#00bee8',bg:'#ffffff'},layout:{photoCropX:50,photoCropY:50},photoDataUrl:'',includeWhatsapp:false});await sync();merchant();toast('QR poster reset to defaults');return}
 if(key==='qrPhotoAlign'){qrDraft??={shopId:data.shop.id,palette:{...(qrDesignCache?.palette||{accent:'#00bee8',bg:'#ffffff'})},layout:{...(qrDesignCache?.layout||{photoCropX:50,photoCropY:50})}};qrDraft.layout={...(qrDraft.layout||{}),photoCropX:Number(i),photoCropY:Number(j)};return merchant()}
 if(key==='receipt')return receipt(data.orders.find(o=>o.id===i))
 if(key==='printReceipt')return window.print()
 if(key==='copyShop'){await navigator.clipboard.writeText(location.origin+'/shop/'+data.shop.id);toast('Link copied');return}
 if(key==='poster')return poster(i)
 if(key==='report'){reportDays=Number(i);return merchant()}
 if(key==='export'){
 const rows=reportRows(data.shop,data.queue.filter(o=>o.shop===data.shop.id))
 return download(new Blob(['UTC,Order,Status,Pages,Revenue (paise),Cost (paise)\n'+rows.map(r=>r.join(',')).join('\n')],{type:'text/csv'}),'PrintFlix-report.csv')
 }
 if(key==='toggleCoupon'){await api('toggleCoupon',{code:i});await sync();merchant();return}
 if(key==='addTier')return $('#tiers').insertAdjacentHTML('beforeend',tier())
 if(key==='view'){
  mapView=i==='1'
  for(const b of document.querySelectorAll('#near [data-act^="view:"]')){
   const active=b.dataset.act===a
   b.classList.toggle('activeView',active);b.setAttribute('aria-pressed',active)
  }
  return cards()
 }
 if(['focus','zoom','ownerMapZoom','fit','pin','retryMap'].includes(key))return positionMap(key,i)
 if(key==='plan')return choosePlan(i)
 if(key==='cycle')return switchPlanCycle(i)
 if(key==='slots'){extras=Math.max(1,extras+Number(i));$('#slots').textContent=extras;$('#cost').innerHTML=cost();return}
 if(key==='period'){period=+i;return merchant()}
 if(key==='clearPin'){const la=document.querySelector('[name=lat]'),lo=document.querySelector('[name=lon]');if(la)la.value='';if(lo)lo.value='';toast('Pin cleared — click Save changes to apply');return}
 if(key==='parseMapPin'){
  const raw=String(document.querySelector('[name=mapPaste]')?.value||'').trim()
  const m=raw.match(/mlat=([-+]?\d+(?:\.\d+)?).*?mlon=([-+]?\d+(?:\.\d+)?)/i)||raw.match(/@([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)/)||raw.match(/([-+]?\d{1,2}\.\d+)\s*[,\s]\s*([-+]?\d{1,3}\.\d+)/)
  if(!m)return toast('Paste a valid OpenStreetMap/Google URL or "lat, lon" pair.')
  const lat=Number(m[1]),lon=Number(m[2])
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)return toast('Coordinates out of valid range.')
  document.querySelector('[name=lat]').value=lat.toFixed(6);document.querySelector('[name=lon]').value=lon.toFixed(6)
  toast('Extracted '+lat.toFixed(5)+', '+lon.toFixed(5)+' — review & Save changes');return
 }
 if(key==='coords')return navigator.geolocation.getCurrentPosition(p=>{document.querySelector('[name=lat]').value=p.coords.latitude.toFixed(6);document.querySelector('[name=lon]').value=p.coords.longitude.toFixed(6);const h=$('#pinCoordHint');if(h)h.textContent='Location captured (~'+Math.round(p.coords.accuracy||0)+'m accuracy). Confirm pin at your shop & Save changes.'},()=>toast('Location unavailable. Enter coordinates manually.'))
 if(key==='login')return data.phone||data.shop?modal('Account','<div class="stack"><p>'+esc(data.phone||'')+' '+esc(data.shop?.owner||'')+'</p>'+(data.shop?btn('switch','My shop'):'')+(data.phone?btn('customer','Edit guest details'):'')+btn('logout','Sign out & forget','dark')+'</div>'):login()
 if(key==='switch'){dialog.close();return go('/merchant')}
 if(key==='customer')return login()
 if(key==='owner'||key==='register')return login(true,null,key==='register')
 if(key==='demo'){ownerOffsets.clear();tab='Overview';const login='campus@demo.local';const {code}=await api('otp',{login});await api('verify',{code});await sync();scrollTo(0,0);return render()}
 if(key==='geo'){
  const fail=()=>toast('Location unavailable. Enter your area or PIN code.')
  if(!navigator.geolocation)return fail()
  return navigator.geolocation.getCurrentPosition(p=>{
   if(!$('#near'))return
   geo=p.coords;query='';$('#search input').value='';cards();$('#near').scrollIntoView()
  },fail,{timeout:6000,maximumAge:120000})
 }
 if(key==='clear'){query='';geo=null;filter='All shops';return refreshShops()}
 if(key==='sort'||key==='filter')return modal(key==='sort'?'Sort by':'Show shops','<div class="stack">'+(key==='sort'?['Nearest','Shortest wait','Lowest B&W price']:['All shops','Online only','Colour']).map(x=>btn('set'+key+':'+x,x,x===(key==='sort'?sort:filter)?'dark':'outline')).join('')+'</div>')
 if(key.startsWith('set')){if(key==='setsort')sort=i;else filter=i;dialog.close();return refreshShops()}
 if(key==='add'){groups.push(newGroup());drawGroups();return $$('.drop').at(-1).scrollIntoView({block:'center'})}
 if(key==='del'){deal=null;for(const f of groups[i].files){await api('remove',f);URL.revokeObjectURL(f.url)}groups.splice(i,1);return drawGroups()}
 if(j!==undefined){
 const files=groups[i].files,f=files[j],k=+j+(key==='ArrowUp'?-1:1)
 if(key==='Eye')return modal('Preview',f.image?'<img class="preview" src="'+f.url+'">':'<iframe title="PDF preview" src="'+f.url+'"></iframe>')
 if(key==='Trash2'){deal=null;await api('remove',{id:f.id});URL.revokeObjectURL(f.url);files.splice(j,1)
 if(!files.length&&groups.length>1)groups.splice(i,1)
 if(!groups.some(g=>g.files.length))storeDel('inkDraft_'+selected.id)
 }
 else if(files[k])[files[j],files[k]]=[files[k],files[j]]
 return drawGroups()
 }
 if(key==='clearQrPhoto'&&data.shop){
 qrPhotoDraft='';qrDesignCache=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/qr-design','PUT',{photoDataUrl:''})
 await sync();merchant();toast('Shop photo removed');return
 }
 if(key==='dlQrPdf'&&data.shop){
 const res=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/qr-design/export','POST',{})
 const bin=atob(res.pdfBase64),arr=new Uint8Array(bin.length)
 for(let k=0;k<bin.length;k++)arr[k]=bin.charCodeAt(k)
 download(new Blob([arr],{type:'application/pdf'}),res.filename||'PrintFlix-'+data.shop.id+'-qr.pdf')
 toast('A4 PDF poster downloaded');return
 }
 if(key==='waDisconnect'&&data.shop){
 waStatusCache=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/whatsapp/disconnect','POST',{})
 await sync();merchant();toast('WhatsApp disconnected');return
 }
 if(key==='reserve')return data.checkoutEnabled?reserve():toast('Checkout is paused. No order was placed.')
 if(key==='tab'){const wasOpen=ownerMenuOpen;ownerMenuOpen=false;loadShopTabData(tabs[i]);if(tabs[i]===tab&&wasOpen)return merchant();return updateShopTab(tabs[i])}
 if(key==='device'){
 $('#devices').insertAdjacentHTML('beforeend',device({name:'',mode:'Both',role:'Both'}))
 const last=$$('#devices .device').at(-1)
 last.querySelector('[name=deviceName]').focus({preventScroll:true})
 last.scrollIntoView({block:'nearest'})
 return
 }

 if(key==='pause'&&data.shop.paused<=Date.now())return modal('Pause online orders','<div class="stack">'+[15,30,60,-1].map(n=>btn('stop:'+n,n===-1?'Until I resume':n+' '+tr('minutes'))).join('')+'</div>')
 if(key==='walk')return modal('Simulate a walk-in',form('walk',select('printer',data.shop.printers.map((p,k)=>k+1+' · '+p.name))+select('mode',['B&W','Colour'])+field('Pages','pages',1,'type="number" min="1" required'),'Start demo job'))
 if(['pickup','ticket','reply'].includes(key))return modal(key==='pickup'?'Collect order':'Support',form(key,'<input type="hidden" name="id" value="'+(i||'')+'">'+(key==='pickup'?field('Pickup code','code','','inputmode="numeric" pattern="[0-9]{4}" required'):field('Message',key==='ticket'?'message':'reply')),'Submit'))
 if(key==='cancel'||key==='ban')return modal('Confirm action',btn('confirm:'+i,key==='cancel'?'Confirm cancellation':'Confirm shop status change','dark','data-type="'+key+'"'))
 if(key==='pay'){if(!data.checkoutEnabled)return toast('Payments are disabled.');if(groups[0])savePrintPref(groups[0]);if(await startCheckout({id:i}))return}
 else if(key==='confirm')await api($('dialog [data-type]').dataset.type,{id:i,value:!data.directory?.find(s=>s.id===i)?.banned})
 else if(key==='pause'||key==='stop')await api('pause',{minutes:+i||0})
 else await api(key,{id:i})
 dialog.close();await sync()
 if(key==='connect'&&choice!=='Trial'){tab='Subscription';go('/merchant');return choosePlan(choice)}
 if(key==='logout'){if(data.cloud&&data.shop)await disablePush().catch(()=>{});stopCamQr();localStorage.removeItem('inkGuest');shopSubCache=null;ownerPaymentsCache=null;qrDesignCache=null;qrDraft=null;qrPhotoDraft=null;waStatusCache=null;waToken='';waLoadedToken='';pubMenuOpen=false;ownerMenuOpen=false;ownerOffsets.clear();orderBucket='All';orderSearch='';orderStatus='All';composed=null;tab='Overview';draftShop=null;groups.flatMap(g=>g.files).forEach(f=>URL.revokeObjectURL(f.url));groups=[];choice='Trial';extras=2;mapView=false;return go('/')}
 render()
}
async function submit(f){
 // Named controls such as <input name="id"> shadow HTMLFormElement.id.
 const key=f.dataset?.operation||f.getAttribute('id'),b=Object.fromEntries(new FormData(f))
 if(data.cloud&&['partnerStart','partnerVerify','partnerEnd','shopReferral'].includes(key))return partnerSubmit(key,b,f)
 if(data.cloud&&key==='contactEmail'){
  await api('contactEmail',b)
  f.reset()
  return toast('If eligible, check both inboxes to confirm your new sign-in email.')
 }
 if(data.cloud&&key==='routePrinter'){
  await api('routing',{device:b.device,printer:b.printer,mono:!!b.mono,colour:!!b.colour,duplex:!!b.duplex})
  f.reset()
  f.querySelector('button').blur()
  await showPCs()
  return toast('Printer settings saved')
 }
 if(data.cloud&&key==='counterStatus')return lookupOrder(b.number)
 if(data.cloud&&['counterPolicy','counterWalkin','counterSettings','counterRequest','counterTrack','counterAction','staffSetControl'].includes(key))return recoveryForm(key,b,f)
 if(data.cloud&&key==='businessContact')return submitBusiness(b,f)
 if(data.cloud&&['staffProduct','staffStart','staffVerify','staffPreview','staffSend','savePin','joinProgram','staffDraft'].includes(key))return cloudForm(key,b,f)
 if(data.cloud&&key==='margin'){
  const gross=b.bw*data.shop.bw+b.color*data.shop.color
  $('#marginResult').textContent='Job total '+money(gross)+' / Estimated margin '+money(gross-Math.round(b.cost*100));return
 }
 if(data.cloud&&key==='hours')return saveCounter({notice:b.notice,hours:days.map((_,i)=>({from:b['from'+i],to:b['to'+i],closed:!!b['off'+i]}))})
 if(data.cloud&&key==='addProduct')return saveCounter({products:[...productList(data.counter),{name:b.name,price:Math.round(Number(b.price)*100)}]})
 if(data.cloud&&key==='stock'){
  await api('stock',b);await sync();render();toast('Stock updated');return
 }
 if(key==='cloudSettings'){
  await api('cloudSettings',{...b,published:!!b.published})
  await sync();render();toast('Shop settings saved');return
 }
 if(await handleAdminSubmit(key,b,f))return
 if(await handlePartnerSubmit(key,b,f))return
 if(key==='planTrialForm'){
  const res=await v1Send('/v1/subscriptions/trial','POST',{planId:b.planId,cycle:b.cycle,mandateConsent:!!b.mandateConsent,mandateReference:'mand_ui_'+Date.now()})
  dialog.close();await sync();tab='Subscription';go('/merchant');toast('30-day free trial activated for '+res.planId)
  return
 }
 if(key==='shopRegisterForm'){
  const res=await v1Send('/v1/auth/shop/register','POST',{...b,termsAccepted:!!b.termsAccepted})
  if(res.verify&&data.cloud){go('/login/owner');const email=main.querySelector('[name=email]');if(email)email.value=b.email;main.querySelector('.accessForm').insertAdjacentHTML('afterbegin','<p class="saBanner">Confirm your email, then return to this tab and sign in to finish setting up your shop. If the email opens localhost, close that tab and sign in here.</p>');return}
  if(res.verify){go('/login/owner');return modal('Check your email','<p>Confirm your email using the Supabase link, then return here to sign in. Your shop will be private.</p>'+btn('close','Got it'))}
  try{await sync()}catch{throw Error('Shop registered. Reconnect and sign in with your email to open the dashboard.')}
  return finishOwnerAccess('Welcome '+res.shopName+'!')
 }
 if(key==='shopPasswordLogin'){
  try{await v1Send('/v1/auth/shop/login','POST',{email:b.email,password:b.password,skipReferral:b.skipReferral==='yes'})}
  catch(e){
   if(e.message.includes('without a referral')&&!f.querySelector('[name=skipReferral]'))f.insertAdjacentHTML('beforeend','<label class="check"><input type="checkbox" name="skipReferral" value="yes"> Finish without this referral</label>')
   throw e
  }
  await sync()
  return finishOwnerAccess('Signed in to '+(data.shop?.name||'dashboard'))
 }
 if(key==='reqVerifiedWithdraw'){
  const w=await v1Send('/v1/owner/withdrawals','POST',{amountPaise:Math.round(Number(b.rupees)*100),reason:b.reason})
  await sync();merchant();toast(w.status+': Net '+money(w.netPaise||w.amountPaise))
  return
 }
 if(key==='ownerKycForm'){
  const savedKyc=await v1Send('/v1/owner/kyc','POST',{entityType:b.entityType,legalName:b.legalName,businessName:b.businessName,pan:b.pan,bankAccount:b.bankAccount,ifsc:b.ifsc,upi:b.upi,idType:b.idType,idLast4:b.idLast4,panFileId:b.panFileId,idFrontFileId:b.idFrontFileId,idBackFileId:b.idBackFileId,selfieFileId:b.selfieFileId,consentAccepted:!!b.consentAccepted})
  await sync();merchant();toast('Merchant KYC profile saved ('+savedKyc.status+')');return
 }
 if(key==='ownerAddonForm'){
  const res=await v1Send('/v1/subscriptions/changes','POST',{action:'add_addon',code:b.code,quantity:+b.quantity,applyMode:b.applyMode})
  shopSubCache=await fetch('/v1/shops/'+encodeURIComponent(data.shop.id)+'/subscription').then(r=>r.json()).catch(()=>null)
  await sync();merchant()
  toast(res.status==='scheduled_next_renewal'?'Scheduled for next renewal':'Activated add-on ('+money(res.proratedPaise||0)+')')
  return
 }
 if(key==='qrDesignForm'){
  const payload={templateKey:b.templateKey,customHeading:b.customHeading,ctaText:b.ctaText,customSubtitle:b.customSubtitle,palette:{accent:b.accentColor||'#00bee8',bg:b.bgColor||'#ffffff'},layout:{photoCropX:Number(b.photoCropX??50),photoCropY:Number(b.photoCropY??50)},includeWhatsapp:!!b.includeWhatsapp}
  if(qrPhotoDraft!==null)payload.photoDataUrl=qrPhotoDraft
  qrDesignCache=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/qr-design','PUT',payload)
  qrPhotoDraft=null;qrDraft=null;await sync();merchant();toast('QR poster design saved & published');return
 }
 if(key==='connectWhatsappForm'){
  waStatusCache=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/whatsapp/connect','POST',{wabaId:b.wabaId,phoneNumberId:b.phoneNumberId,businessNumber:b.businessNumber})
  await sync();merchant();toast(waStatusCache.connected?'WhatsApp connected':'Onboarding verification pending');return
 }
 if(key==='shopSettingsForm'&&data.shop){
  data.shopSettings=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/settings','PUT',{automationMode:b.automationMode,acceptingOrders:!!b.acceptingOrders,notificationSoundEnabled:!!b.notificationSoundEnabled,notificationBrowserEnabled:!!b.notificationBrowserEnabled,expectedVersion:Number(b.expectedVersion||data.shopSettings?.version||1)})
  await sync();merchant();toast('Automation & notification settings saved');return
 }
 if(f?.dataset?.printerSettings!==undefined&&data.shop){
  const idx=Number(f.dataset.printerSettings)
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/printers/'+idx+'/settings','PATCH',{postJobDelaySeconds:Number(b.postJobDelaySeconds||0),speedPpm:Number(b.speedPpm||20),allowDuplex:!!b.allowDuplex,expectedVersion:Number(b.expectedVersion||1)})
  await sync();merchant();toast('Printer #'+(idx+1)+' capabilities saved');return
 }
 if(key==='createProductForm'&&data.shop){
  await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/products','POST',{
   name:b.name,category:b.category,unitLabel:b.unitLabel,description:b.description,
   pricePaise:Math.round(Number(b.priceRupees||0)*100),
   costPaise:b.costRupees?Math.round(Number(b.costRupees)*100):null,
   stock:Number(b.stock||0),imageAssetId:b.imageAssetId||'',publish:!!b.publish
  })
  prodMediaDraft=null;await sync();merchant();toast('Product saved');return
 }
 if(['review','partner'].includes(key)&&!data.reviews)throw Error('Restart the local PrintFlix server to enable this feature.')
 if(key==='partner'){await api(key,{...b,termsAccepted:!!b.termsAccepted});main.innerHTML=box('Application saved','<p>Saved locally for admin review. Once approved by Super Admin, sign in at the Partner Portal.</p><div class="actions">'+link('/partner','Open Partner Portal','dark')+link('/','Find shops','outline')+'</div>');scrollTo(0,0);return}
 ownerFields(key,b,f)
 if(key==='readiness'&&!data.layoutVersion)throw Error('Open the updated preview first.')
 if(key==='guest'){
 await api('guest',b)
 if(b.remember)storeSet('inkGuest',JSON.stringify({name:b.name,mobile:b.mobile}))
 else localStorage.removeItem('inkGuest')
 dialog.close();await sync()
 const next=afterLogin;afterLogin=null
 if(next){shell();return next()}
 return path.startsWith('/login')?go('/orders'):render()
 }
 if(key==='compose')return compose(f)
 if(key==='qrLink'){try{await openShopUrl(b.url)}catch(e){qrMessage(e.message)}return}
 if(key==='search'){query=b.q;cards();return $('#near').scrollIntoView({behavior:'smooth'})}
 if(key==='otp'){
 otp=b;const result=await api('otp',b)
 return modal('Verify your details',form('verify',(result.code?'<p>Demo code <strong>'+esc(result.code)+'</strong></p>':'<p>Enter the 6-digit OTP code sent to your verified email/mobile.</p>')+field('Six-digit code','code','','inputmode="numeric" pattern="[0-9]{6}" required'),'Verify'))
 }
 if(key==='verify'){await api(key,{...otp,...b});dialog.close();await sync();if(otp.login.includes('@')&&data.shop)return finishOwnerAccess();if(afterLogin){const next=afterLogin;afterLogin=null;shell();return next()}if(path.startsWith('/login'))return go(otp.login.includes('@')?'/merchant':'/orders');return render()}
 if(key==='settings'){b.bw=Math.round(b.bw*100);b.color=Math.round(b.color*100)}
 if(key==='renew'){b.extra=+b.extra;tab='Subscription'}
 if(key==='walk'){b.index=parseInt(b.printer)-1;b.pages=+b.pages;b.color=b.mode==='Colour'}
 if(key==='printers')b.list=$$('.device').map(d=>({name:d.querySelector('[name=deviceName]').value,mode:d.querySelector('[name=mode]').value,role:d.querySelector('[name=role]').value,active:d.querySelector('[type=checkbox]').checked}))
 const result=await api(key,b);if(key==='renew'&&result.checkoutUrl)return location.assign(safeCheckout(result.checkoutUrl));dialog.close();await sync();if(key==='renew')go('/merchant');else render();toast('Saved')
}
async function run(fn){
 if(busy)return
 busy=true
 try{await fn()}catch(e){if(dialog.open){dialog.querySelector('.error')?.remove();dialog.insertAdjacentHTML('beforeend','<p role="alert" class="error">'+esc(e.message)+'</p>')}else toast(e.message)}
 finally{busy=false}
}
document.onclick=e=>{
 const a=e.target.closest('a,button[data-act]')
 if(!a||a.pathname==='/recover'||/^(tel:|mailto:)/i.test(a.getAttribute?.('href')||'')||a.hasAttribute('download')||a.target==='_blank'||e.metaKey||e.ctrlKey)return
 if(a.tagName==='A'&&/^https?:/i.test(a.getAttribute?.('href')||'')&&a.origin!==location.origin)return
 e.preventDefault()
 if(a.tagName==='A'&&['#partnerRewards','#partnerApply'].includes(a.getAttribute('href')))return $(a.getAttribute('href'))?.scrollIntoView({block:'start',behavior:'smooth'})
 if(a.dataset.act==='close'){if(dialog.querySelector?.('#qrVideo'))stopCamQr();return dialog.close()}
 if(a.dataset.act==='removePrinter'){
 a.closest('.device').remove();printerLimit();return
 }
 if(a.dataset.act==='removeTier'){a.closest('.priceRow').remove();return}
 return run(async()=>{
  if(a.tagName==='A')return go(a.getAttribute('href'))
  if(!a.dataset.act.startsWith('saKycApprove:'))return action(a.dataset.act)
  a.disabled=true
  a.textContent='Approving...'
  try{await action(a.dataset.act)}
  finally{a.disabled=false;a.textContent=tr('Approve')}
 })
}
document.onsubmit=e=>{
 e.preventDefault()
 const f=e.target
 return run(async()=>{
  const popup=dialog.contains(f)
  const displayError=popup||f.dataset.operation||/^(counter|staff|partner|shopReferral|joinProgram|savePin|businessContact)/.test(f.id)||f.getAttribute('id')==='shopRegisterForm'
  f.querySelector('[role=alert]')?.remove()
  const button=e.submitter||f.querySelector('button[type=submit],button:not([type])')
  if(button)button.disabled=true
  f.setAttribute('aria-busy','true')
  try{
   await submit(f)
  }catch(error){
   if(!displayError||!f.isConnected||popup&&!dialog.open)throw error
   f.insertAdjacentHTML('beforeend','<p class="error" role="alert">'+esc(error.message)+'</p>')
   f.querySelector('[role=alert]').scrollIntoView({block:'nearest'})
  }finally{
   if(button)button.disabled=false
   f.removeAttribute('aria-busy')
  }
 })
}
document.oninput=({target:t})=>{
 if(['ownerKycForm','reqVerifiedWithdraw'].includes(t.form?.getAttribute('id')))t.form.dataset.dirty='true'
 if(t.dataset.qrlive&&data.shop){
  qrDraft??={shopId:data.shop.id,palette:{...(qrDesignCache?.palette||{accent:'#00bee8',bg:'#ffffff'})},layout:{...(qrDesignCache?.layout||{photoCropX:50,photoCropY:50})}}
  const k=t.dataset.qrlive
  if(k==='accent'||k==='bg')qrDraft.palette={...(qrDraft.palette||{}),[k]:t.value}
  else if(k==='photoCropX'||k==='photoCropY')qrDraft.layout={...(qrDraft.layout||{}),[k]:Number(t.value)}
  else if(k==='includeWhatsapp')qrDraft.includeWhatsapp=!!t.checked
  else qrDraft[k]=t.value
  const pf=$('.posterFrame');if(pf){
   pf.style.borderTopColor=qrDraft.palette?.accent||'#00bee8'
   pf.style.background=qrDraft.palette?.bg||'#ffffff'
   if(qrDraft.customHeading!=null){const h=pf.querySelector('h2');if(h)h.textContent=qrDraft.customHeading}
   if(qrDraft.ctaText!=null){const st=pf.querySelector('strong');if(st)st.textContent=qrDraft.ctaText}
   if(qrDraft.customSubtitle!=null){const p=pf.querySelector('p');if(p)p.textContent=qrDraft.customSubtitle}
   const im=pf.querySelector('img[alt="Shop photo"]');if(im)im.style.objectPosition=(qrDraft.layout?.photoCropX??50)+'% '+(qrDraft.layout?.photoCropY??50)+'%'
  }
  return
 }
 if(t.dataset.layout){
 const idx=t.closest('[data-group]').dataset.group,g=groups[idx]
 if(!t.dataset.edited){pushLayoutUndo(g);t.dataset.edited='1'}
 g.layout??={};g.layout[t.dataset.layout]=(t.type==='range'||t.type==='number'||t.dataset.layout==='repeatFileIndex')?Number(t.value):t.value
 g.layoutAck=false
 if(t.type==='range')t.parentElement.querySelector('output').textContent=t.value+t.dataset.unit
 const preview=t.closest('.layoutEdit')?.querySelector('.sheetPreviewBox')
 if(preview)preview.outerHTML=sheetSvgPreview(g,Number(idx))
 if(t.dataset.layout==='repeatCount'||t.dataset.layout==='repeatPage'||t.dataset.layout==='repeatFileIndex')quote()
 return
 }
 if(t.id==='orderNote'){instructions=t.value;return}
 if(t.id==='activations'||t.id==='renewals')return rewardTotal()
 if(t.id==='helpSearch'){
 const topics=$$('.helpTopics details')
 topics.forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(t.value.trim().toLowerCase()))
 $('#noMatch').hidden=topics.some(el=>!el.hidden)
 return
 }
 if(t.id==='promo'){
 couponText=t.value
 if(deal){deal=null;quote();$('#promo').focus()}
 return
 }
 if(t.id==='orderSearch'){orderSearch=t.value;$('#orderRows').innerHTML=filtered(data.queue.filter(o=>o.shop===data.shop.id));return}
 if(t.closest('#compose')){composed=null;$('#sheetPreview').innerHTML='';return}
 if(!t.dataset.prop)return
 const g=groups[t.closest('[data-group]').dataset.group],file=t.closest('[data-file]')
 ;(file?g.files[file.dataset.file]:g)[t.dataset.prop]=t.dataset.prop==='duplex'?t.value==='Double-sided':t.value;deal=null
 saveShopDraft()
 if(t.dataset.prop==='mode')drawGroups();else quote()
}
document.onchange=e=>{
 if(e.target.hasAttribute('data-documents'))return run(()=>addDocuments([...e.target.files],e.target.dataset.documents))
 if(e.target.dataset.layoutAck!==undefined){groups[e.target.dataset.layoutAck].layoutAck=e.target.checked;return}
 if(e.target.dataset.markConsent!==undefined){markConsent=!!e.target.checked;return}
 if(e.target.dataset.prodMedia&&e.target.files?.[0]&&data.shop){
  const f=e.target.files[0];if(f.size>2*1024*1024)return toast('Product image must be 2 MB or less.')
  const fr=new FileReader()
  fr.onload=async()=>{try{prodMediaDraft=await v1Send('/v1/shops/'+encodeURIComponent(data.shop.id)+'/product-media','POST',{mime:f.type,contentBase64:String(fr.result||'').split(',')[1]||''});const inp=$('[name=imageAssetId]');if(inp)inp.value=prodMediaDraft.imageAssetId;toast('Product photo uploaded')}catch(err){toast(err.message)}}
  fr.readAsDataURL(f);return
 }
 if(e.target.dataset.layout){delete e.target.dataset.edited;return drawGroups()}
 if(e.target.matches('#devices input[type=checkbox]')){
 const parent=e.target.closest('.device')
 parent.querySelector('.deviceIcon .badge').outerHTML=status(e.target.checked?tr('Active'):tr('Offline'),e.target.checked)
 return printerLimit()
 }
 if(e.target.dataset.kycDoc&&e.target.files?.[0]){
  const inp=e.target,file=inp.files[0],docType=inp.dataset.kycDoc,ownerType=inp.dataset.kycRole||'shop'
  if(file.size>5*1024*1024)return toast('KYC document must be 5 MB or less.')
  const fr=new FileReader()
  fr.onload=async()=>{
   try{
    const base64=String(fr.result||'').split(',')[1]||''
    const res=await v1Send('/v1/kyc/upload','POST',{ownerType,docType,mime:file.type||'image/png',contentBase64:base64})
    const formEl=inp.closest('form'),fieldMap={pan:'panFileId',id_front:'idFrontFileId',id_back:'idBackFileId',selfie:'selfieFileId'}
    const hidden=formEl?.querySelector(`input[name="${fieldMap[docType]}"]`)
    if(hidden)hidden.value=res.fileId
    const hint=inp.parentElement?.querySelector('small')
    if(hint)hint.textContent='Encrypted & saved ✓'
    toast('Uploaded '+docType+' securely')
   }catch(err){toast(err.message)}
  }
  fr.readAsDataURL(file)
  return
 }
 if(e.target.dataset.local){if(e.target.dataset.local==='qrPhoto'&&e.target.files[0]){const file=e.target.files[0];if(!/^image\/(png|jpeg|jpg)$/i.test(file.type)&&!/\.(png|jpe?g)$/i.test(file.name))return toast('Use PNG or JPG image (SVG disallowed).');const fr=new FileReader();fr.onload=()=>{qrPhotoDraft=fr.result;const img=$('.posterFrame img');if(img)img.src=qrPhotoDraft};fr.readAsDataURL(file)}return}if(e.target.id==='orderStatus'){orderStatus=e.target.value;merchant();return}if(e.target.id==='ownerTab'){tab=e.target.value;loadShopTabData(tab);merchant();return}if(e.target.closest?.('.paperScan')||e.target.id==='firstLanguage')return;if(e.target.id==='language'){lang=e.target.value;storeSet('inkora-language',lang);document.documentElement.lang=lang;render();return}if(e.target.type==='file')run(()=>upload(e.target.dataset.upload,[...e.target.files]))}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();const d=e.target.closest('.drop');if(d)run(()=>upload(d.querySelector('input').dataset.upload,[...e.dataTransfer.files]))}
let sheetDrag=null
document.onpointerdown=e=>{
 const svg=e.target.closest('[data-sheet-drag]')
 if(!svg)return
 const idx=Number(svg.dataset.sheetDrag),g=groups[idx];if(!g)return
 pushLayoutUndo(g);g.layout??={}
 sheetDrag={idx,x:e.clientX,y:e.clientY,ox:Number(g.layout.offsetX||0),oy:Number(g.layout.offsetY||0)}
 svg.setPointerCapture?.(e.pointerId)
}
document.onpointermove=e=>{
 if(!sheetDrag)return
 const g=groups[sheetDrag.idx];if(!g)return
 g.layout.offsetX=Math.max(-100,Math.min(100,Math.round(sheetDrag.ox+(e.clientX-sheetDrag.x)*1.5)))
 g.layout.offsetY=Math.max(-100,Math.min(100,Math.round(sheetDrag.oy+(e.clientY-sheetDrag.y)*1.5)))
 g.layoutAck=false
 const preview=document.querySelector('[data-group="'+sheetDrag.idx+'"] .sheetPreviewBox')
 if(preview)preview.outerHTML=sheetSvgPreview(g,sheetDrag.idx)
}
document.onpointercancel=document.onpointerup=()=>{if(sheetDrag){sheetDrag=null;drawGroups()}}
dialog.addEventListener?.('close',()=>{
 if(dialog.open)return
 stopCamQr()
 if(!dialog.open)dialog.innerHTML=''
})
setInterval(async()=>{
 if(data?.cloud||busy||dialog.open||document.hidden)return
 if(path==='/merchant'&&tab==='KYC & payouts')return refreshOwnerKyc().catch(()=>{})
 if(path==='/'||path==='/shops'){try{const old=JSON.stringify(shops);await sync();if($('#results')&&!dialog.open&&old!==JSON.stringify(shops))cards()}catch{};return}
 if(path?.startsWith('/orders')||path==='/merchant'&&['Orders','Overview','Print queue','Device setup'].includes(tab)&&!$('#orderSearch:focus')){
 try{const prior=JSON.stringify(data);await sync();if(!busy&&!dialog.open&&prior!==JSON.stringify(data))render()}catch{}
 }
},3000)
setInterval(async()=>{
 if(data?.cloud||document.hidden||!data?.shop||window.inkPreview)return
 try{
  const res=await fetch('/v1/shops/'+encodeURIComponent(data.shop.id)+'/notifications?after='+lastNotifSeq).then(r=>r.json())
  for(const ev of (res.notifications||res.events||[]))handleIncomingNotif(ev)
 }catch{}
},15000)
run(async()=>{await sync();render()})
