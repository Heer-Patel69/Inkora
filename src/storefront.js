function dayOffer(){
 return (data.publishedCatalog||window.pfBoot?.publishedCatalog)?.plans?.find(p=>p.id==='daypass')
}
function dayStrip(p){
 const price=p&&planPrice(p,'day_pass')
 return price?`<section class="dayStrip"><div>${icon('Clock',24)}<b>Day Pass</b><strong>${money(price)}</strong><span>24 hours</span></div><p>Print and manage orders for one day. No recurring WhatsApp allowance.</p>${btn('member:plan:daypass','Review pass '+icon('ArrowRight',16),'outline')}</section>`:''
}
function messageAllowance(p,life){
 const quota=!life&&p.entitlements.features.includes('whatsapp_ordering')&&p.entitlements.waMonthlyQuota
 return `<b>${icon('MessageCircle',16)} WhatsApp</b><strong>${quota?quota.toLocaleString('en-IN')+' '+tr('WhatsApp orders / month'):'Not included'}</strong><small>${quota?tr('Planned')+' · '+tr(p.entitlements.features.includes('whatsapp_analytics')?'With usage analytics':'Without usage analytics'):life?'No allowance on lifetime':'QR and web orders only'}</small>`
}
function policyRail(k){
 return `<div class="policyHub"><aside aria-label="Policies"><h2>${icon('BookOpen',20)} Policy centre</h2><nav>${Object.entries(publicNotices).map(([path,[name]])=>`<a href="/${path}" ${path===k?'aria-current="page"':''}>${esc((lang!=='en'&&LEGAL_PAGES.find(d=>(noticeAliases[d.slug]||d.slug)===path)?.title[lang])||tr(name))}${icon('ChevronRight',16)}</a>`).join('')}</nav></aside>`
}
function switchOrderMode(mode){
 const receipt=mode==='receipt'
 for(const name of ['counterStatus','counterTrack'])$('#'+name).hidden=(name==='counterTrack')!==receipt
 for(const b of $$('.lookupModes button'))b.setAttribute('aria-pressed',String(b.dataset.act==='trackMode:'+mode))
 $('#orderStatus').hidden=receipt
 $(receipt?'#counterTrack input':'#counterStatus input').focus()
}
function orderHub(){
 const lookup=form('counterStatus',field('Order number','number','','required inputmode="numeric" maxlength="19" placeholder="e.g. 1025"')+'<small>Find this number on your PrintFlix receipt.</small>','Track order '+icon('ArrowRight',18))
 const receipt=form('counterTrack',field('Private receipt code','tracking','','required maxlength="36" autocomplete="off" placeholder="Paste your private code"')+'<small>Keep this code private. It opens your pickup details.</small>','Open receipt '+icon('Lock',16)).replace('<form ','<form hidden ')
 return `<div class="orderHub"><section class="lookupCover"><div><span class="pfKicker"><i></i>My orders</span><h1>Track your <em>prints.</em></h1><p>Check whether your order is in the queue, printing or ready to collect.</p></div>
 <div class="lookupCard"><div class="lookupModes">${btn('trackMode:number','Order number','plain','aria-pressed="true"')}${btn('trackMode:receipt','Private receipt','plain','aria-pressed="false"')}</div>${lookup}${receipt}</div></section>
 <div id="orderStatus" aria-live="polite"></div>
 <section class="pickupGuide"><span class="pfKicker"><i></i>Pickup guide · Example only</span><h2>What happens after you order?</h2>
 <div id="orderExample">${orderExampleBody(0)}</div></section>
 <div class="orderFoot">${link('/',icon('MapPin',21)+' Find another print shop','outline')}${link('/help',icon('CircleHelp',19)+' Get order help','outline')}</div></div>`
}
function counterArtwork(){
 return `<figure class="counterArt">
 <svg viewBox="0 0 604 424" fill="none" role="img" aria-label="A PDF travels from the customer’s phone to a shop printer for pickup" stroke="#122137" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
 <ellipse cx="327" cy="365" rx="236" ry="24" fill="#16203b" opacity=".1" stroke="none"/>
 <circle cx="326" cy="211" r="194" fill="white" opacity=".52" stroke="none"/>
 <path class="wire" d="M109 173V97Q109 62 143 62H255" stroke="#087e98" stroke-dasharray="3 12"/>
 <g transform="translate(130 35)"><g class="jobSlip">
 <rect width="85" height="53" rx="12" fill="#ff4a93"/><path d="M-23 18h12m-20 16h20"/>
 <text x="42" y="35" text-anchor="middle" font-size="24" font-weight="900" stroke="none" fill="#111d34">PDF</text></g></g>
 <g transform="translate(160 110)">
 <path d="M43 45V15Q43 0 58 0H298Q313 0 313 15V45" fill="#374866"/>
 <g class="feedTop"><path d="M89 40V-69H267V40Z" fill="white"/>
 <path stroke="#94aec2" stroke-width="8" d="M114-43h127m-127 18h83m-83 18h103"/></g>
 <path fill="#85def0" d="M0 84 34 37Q39 30 51 30H310Q322 30 330 41L363 84"/>
 <rect y="76" width="365" height="135" rx="23" fill="#09bfdf"/>
 <path d="M0 105q0-29 25-29H340q25 0 25 27v33H0Z" fill="white"/>
 <path d="M30 107h58" stroke-width="9"/>
 <g stroke="none"><circle cx="253" cy="107" r="7" fill="#00bbdf"/><circle cx="271" cy="107" r="7" fill="#ff4f96"/><circle cx="289" cy="107" r="7" fill="#ffcc21"/></g>
 <circle cx="330" cy="107" r="10" fill="#59efb4" stroke-width="4"/>
 <rect x="57" y="155" width="254" height="55" rx="8" fill="#203450"/>
 <path d="M73 183h223l30 68H44Z" fill="#536481"/>
 <g class="feedOut"><path d="M91 181h187l19 105H71Z" fill="white"/>
 <path d="M103 203h80m-83 16h109" stroke-width="7"/>
 <path d="M99 248h47" stroke="#00bfe2" stroke-width="22"/><path d="M146 248h45" stroke="#ff4391" stroke-width="22"/><path d="M192 248h47" stroke="#ffd420" stroke-width="22"/>
 </g><path d="M81 181H288"/>
 </g>
 <g transform="rotate(-10 106 246)">
 <rect x="36" y="137" width="143" height="234" rx="23" fill="#122137"/>
 <rect x="39" y="134" width="132" height="226" rx="20" fill="white"/>
 <path d="M86 149h38" stroke-width="7"/>
 <g transform="translate(72 172)" stroke-width="6"><path d="M0 0h21v21H0zM43 0h21v21H43zM0 43h21v21H0zM0 32h32V0m0 43v21m11-32h21v12H44v19h8m12-8v9"/></g>
 <path class="scanBeam" d="M61 195h89" stroke="#f6217a" stroke-width="5"/>
 <text x="105" y="271" text-anchor="middle" font-size="15" font-weight="800" stroke="none" fill="#142139">A4 · 2 copies</text>
 <rect x="55" y="287" width="100" height="46" rx="12" fill="#ffdc39" stroke-width="3"/>
 <text x="105" y="317" text-anchor="middle" font-size="19" font-weight="800" stroke="none" fill="#122137">Send</text></g>
 <g transform="translate(391 80)"><g class="pickupTag">
 <rect width="197" height="58" rx="29" fill="#ffdd41"/>
 <circle cx="30" cy="29" r="16" fill="white" stroke-width="3"/><path d="m22 29 6 6 10-12" stroke-width="4"/>
 <text x="55" y="36" font-size="17" font-weight="800" fill="#142137" stroke="none">Pickup ready</text></g></g>
 <path d="M547 167q0 18-17 18 17 0 17 18 0-18 17-18-17 0-17-18ZM51 85q0 13-12 13 12 0 12 14 0-14 13-14-13 0-13-13Z" fill="white"/>
 </svg><figcaption>Scan · Send · Print · Collect ${btn('replayCounter',icon('RotateCw',16)+' Replay','plain')}</figcaption></figure>`
}
function observeChat(){
 const chat=$('.chatPreview')
 if(!chat||!window.IntersectionObserver||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 const messages=chat.querySelectorAll('span:not(.labelInk)')
 const watcher=new IntersectionObserver(entries=>{
  for(const entry of entries){
   entry.target.classList.toggle('sent',entry.isIntersecting||entry.boundingClientRect.top<0)
  }
 },{rootMargin:'0px 0px -16% 0px'})
 chat.classList.add('chatScroll')
 messages.forEach(m=>watcher.observe(m))
 journeyCleanup=()=>watcher.disconnect()
}
async function animateShopDesk(){
 if(!document.createElement)return
 const el=$('.counterArt')
 if(!el?.isConnected||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 const gsap=await motionEngine()
 if(!gsap||!el.isConnected)return
 el.playback?.revert()
 const part=sel=>el.querySelector(sel)
 el.playback=gsap.timeline({defaults:{ease:'power2.inOut'}})
 .fromTo(part('.scanBeam'),{y:-19},{y:36,duration:.45,repeat:1,yoyo:true})
 .fromTo(part('.jobSlip'),{x:-40,y:18,scale:.72,opacity:0},{x:0,y:0,scale:1,opacity:1,duration:.4},.65)
 .to(part('.wire'),{strokeDashoffset:-105,duration:1},.65)
 .to(part('.jobSlip'),{x:44,opacity:0,duration:.4},1.25)
 .to(part('.feedTop'),{y:80,duration:.95},1.55)
 .fromTo(part('.feedOut'),{scaleY:.01,svgOrigin:'180 181'},{scaleY:1,duration:1},1.8)
 .fromTo(part('.pickupTag'),{transformOrigin:'50% 50%',scale:.6,opacity:0},{opacity:1,scale:1,duration:.46,ease:'back.out(1.6)'},2.8)
 .to(part('.feedTop'),{y:0,duration:.5},3.1)
 .to(part('.jobSlip'),{x:0,opacity:1,duration:.46},3.2)
}
