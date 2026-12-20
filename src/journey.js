const clamp01=x=>Math.max(0,Math.min(1,x))
function ribbon(){
 const messages=['No WhatsApp','No email','No hassle','No USB drive','No app download','Print nearby.']
 const group='<div>'+messages.map((x,i)=>'<span>'+tr(x)+'</span><i></i>').join('')+'</div>'
 return '<section class="ribbon"><div class="feather"><div class="ticker">'+group+group+'</div></div>'+btn('ticker',icon('Pause',16),'plain','aria-label="Pause scrolling text"')+'</section>'
}
function inkSentence(){
 const sentence=tr('From your phone to the print counter, PrintFlix keeps your files, payment and pickup code in one place.')
 const words=sentence.split(' ')
 return '<section class="inkCopy" translate="no"><p>'+words.map((w,i)=>'<span>'+esc(w)+'</span>'+([Math.floor(words.length/3),Math.floor(words.length*.72)].includes(i)?' <b aria-hidden="true">'+icon(i<words.length/2?'FileText':'Check',32)+'</b>':'')).join(' ')+'</p></section>'
}
function journey(isPartner=false){
 const steps=isPartner?[
 ['Store','Meet a shop owner','Ask the owner how they take orders. Show how a shop link lets customers check rates and opening hours.'],
 ['Settings','Set up the counter','Help the owner enter working hours, choose print rates and create a shop QR poster.'],
 ['Printer','Walk through a pickup','Show the owner how to review a counter request, record cash and confirm pickup after checking the prints.']
 ]:[
 ['Store','Create your shop','Add your address, opening hours and rates. Customers can now compare your prices.'],
 ['Printer','Connect a printer','Choose which printer takes online orders. Set colour options and check the queue.'],
 ['QrCode','Share your shop QR','Put the poster at your counter. Run a test order and confirm the four-digit pickup code.']
 ]
 const demos=[
 '<div class="mockShop">'+storefront(0)+'<div><strong>Campus Prints</strong><small>Gota · Ahmedabad</small></div></div>'+row('B&W','₹1.50')+row('Colour','₹8'),
 '<div class="mockShop">'+icon('Printer',38)+'<div><strong>Ink tank 01</strong><small>A4 · '+tr('Colour')+'</small></div></div>'+row('Print queue','01')+'<div class="feed"><div></div></div>',
 '<div class="mockShop">'+icon('QrCode',44)+'<div><strong>'+tr('Scan to print')+'</strong><small>Campus Prints</small></div></div>'+row('Pickup code','6 8 2 4')+status('Ready for pickup')]
 return `<section class="stackTrack"><div class="storyPin">
 <div class="flowTop"><div><div class="eyebrow"><i></i>${tr(isPartner?'Partners':'Shop owner')}</div><h2>${tr(isPartner?'Help a shop get started':'Open your online counter')}</h2></div>${isPartner?btn(data.cloud?'seeRewards':'applyNow',(data.cloud?'See rewards ':'Partner application ')+icon('ArrowRight'),'dark'):link('/merchant','Register shop '+icon('ArrowRight'),'dark')}</div>
 <div class="scrub">${steps.map((s,i)=>btn('stage:'+i,'<i></i>','','aria-label="'+tr(s[1])+'"')).join('')}</div>
 <div class="flowWindow">${steps.map(([ic,h,d],i)=>`<article class="flowSlide${i===0?' showing':''}"><div class="flowArt">${isPartner?partnerScene(i):`${i===1&&data.layoutVersion?'<img class="machine" src="/printer.webp" alt="">':''}<div><small>PrintFlix &nbsp; / &nbsp; ${tr('Demo')}</small>${demos[i]}</div>`}</div><div class="flowText"><small>0${i+1} &nbsp; / &nbsp; 03</small><h3>${tr(h)}</h3><p>${tr(d)}</p></div></article>`).join('')}</div></div></section>`
}
function stepsPath(){
 const steps=[
 ['MapPin','Choose a shop','Compare prices, distance and estimated wait.'],
 ['Upload','Upload your files','Choose a PDF, JPG or PNG. Group files that need the same settings.'],
 ['Wallet','Check the total','Choose your pages, colour and copies. Review the total before paying.'],
 ['Package','Pick up your prints','Track your order and share the pickup code at the counter.']]
 const d='M 8 12.5 C 8 32 92 18 92 37.5 S 8 43 8 62.5 S 92 68 92 87.5'
 return `<section class="guide"><div class="eyebrow"><i></i>${tr('How it works')}</div><h2>${tr('From upload to pickup')}</h2><div class="inkPath">
 <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="inkStroke" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="#00bde9"/><stop offset=".5" stop-color="#f72b88"/><stop offset="1" stop-color="#f2bd03"/></linearGradient><clipPath id="inkReveal"><rect width="100" height="100"/></clipPath></defs>
 <path d="${d}" vector-effect="non-scaling-stroke" fill="none" stroke="#e1e7ed" stroke-width="2"/><g clip-path="url(#inkReveal)" fill="none" stroke="url(#inkStroke)"><path d="${d}" transform="translate(0 .33)" vector-effect="non-scaling-stroke" stroke-width="10" opacity=".08"/><path d="${d}" vector-effect="non-scaling-stroke" stroke-width="3"/></g></svg>
 ${steps.map(([ic,title,desc],i)=>`<article><b>${icon(ic,23)}</b><div><small>0${i+1}</small><h3>${tr(title)}</h3><p>${tr(desc)}</p></div></article>`).join('')}</div></section>`
}
function setupJourney(){
 if(typeof requestAnimationFrame!=='function')return
 const pin=$('.stackTrack'),sentence=$('.inkCopy p'),rail=$('.inkPath')
 const words=$$('.inkCopy p span'),slides=$$('.flowSlide'),bars=$$('.scrub i'),items=$$('.inkPath article')
 const cut=$('#inkReveal rect')
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 let frame=0
 const paint=()=>{
 frame=0
 const h=innerHeight
 const isStatic=reduce.matches||h<=580
 if(isStatic)slides.forEach(s=>s.removeAttribute('aria-hidden'))
 if(reduce.matches){cut?.setAttribute('height','100');return}
 if(sentence){
 const r=sentence.getBoundingClientRect(),progress=clamp01((h*.82-r.top)/(h*.61+r.height))
 words.forEach((w,i)=>{w.style.setProperty('--read',clamp01(progress*words.length-i))})
 }
 if(pin&&!isStatic){
 const r=pin.getBoundingClientRect(),progress=clamp01(-r.top/Math.max(1,r.height-h))*3
 slides.forEach((slide,i)=>{
 const current=Math.min(2,Math.floor(progress))
 if(slide.classList.contains('showing')!==(i===current)){
 slide.classList.toggle('showing',i===current)
 }
 if(slide.getAttribute('aria-hidden')!==String(i!==current))slide.setAttribute('aria-hidden',String(i!==current))
 bars[i].style.transform='scaleX('+clamp01(progress-i)+')'
 })
 }
 if(rail){
 const r=rail.getBoundingClientRect(),progress=clamp01(((h*.71-r.top)/r.height-.125)/.75)
 cut.setAttribute('height',12.5+progress*75)
 items.forEach((item,i)=>{
 const p=clamp01((h*.91-item.getBoundingClientRect().top)/(h*.29))
 item.style.setProperty('--arrive',p)
 item.classList.toggle('reached',progress>=i/3-.02)
 })
 }
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint)}
 journeyCleanup?.()
 window.addEventListener('scroll',schedule,{passive:true})
 window.addEventListener('resize',schedule)
 reduce.addEventListener('change',schedule)
 journeyCleanup=()=>{window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);reduce.removeEventListener('change',schedule);cancelAnimationFrame(frame)}
 schedule()
}
let journeyCleanup
function seekStage(i){
 const pin=$('.stackTrack')
 const top=scrollY+pin.getBoundingClientRect().top+(pin.offsetHeight-innerHeight)*(Number(i)+.36)/3
 window.scrollTo({top,behavior:'smooth'})
}
function benefits(compact=false){
 const rw=data.publishedCatalog?.commissionRule?.rewards||{magenta:{monthlyPaise:20000,yearlyPaise:200000},yellow:{monthlyPaise:40000,yearlyPaise:400000},key:{monthlyPaise:90000,yearlyPaise:900000},cyan:{monthlyPaise:5000,yearlyPaise:50000}}
 const t1=data.publishedCatalog?.commissionRule?.tier1Pct||10
 const t2=data.publishedCatalog?.commissionRule?.tier2Pct||15
 const ranges=`<div class="rewards">${[
 [`${money(rw.cyan?.monthlyPaise||5000)}–${money(rw.key?.monthlyPaise||90000)}`,'Monthly shop activation reward',`Earn Cyan ${money(rw.cyan?.monthlyPaise||5000)}, Magenta ${money(rw.magenta?.monthlyPaise||20000)}, Yellow ${money(rw.yellow?.monthlyPaise||40000)}, or Key ${money(rw.key?.monthlyPaise||90000)} on first verified paid monthly activation.`],
 [`${money(rw.cyan?.yearlyPaise||50000)}–${money(rw.key?.yearlyPaise||900000)}`,'Yearly shop activation reward',`Yearly verified conversion awards Cyan ${money(rw.cyan?.yearlyPaise||50000)}, Magenta ${money(rw.magenta?.yearlyPaise||200000)}, Yellow ${money(rw.yellow?.yearlyPaise||400000)}, or Key ${money(rw.key?.yearlyPaise||900000)}.`],
 [`${t1}% / ${t2}%`,'Proposed commission rates',`Shops #1–10 earn ${t1}% and shops #11+ earn ${t2}% (first 10 stay ${t1}%, no retroactive uplift; commercial base subject to final release sign-off).`]
 ].map(([n,t,d])=>'<article><strong>'+n+'</strong><h3>'+tr(t)+'</h3><p>'+tr(d)+'</p></article>').join('')}</div>`
 return (compact?'':ranges)+`<section class="earnCalc"><div><h3>Estimate your rewards</h3><p>Example only based on ₹499 Magenta plan · Verified paid conversions required.</p></div>${field('New Magenta activations','activations',1,'id="activations" type="number" min="0" max="100000" step="1"')}${field('Renewal base estimate (₹)','renewals',499,'id="renewals" type="number" min="0" max="100000000" step=".01"')}<output id="rewardTotal" aria-live="polite">₹249.90</output></section>`
}
function rewardTotal(){
 const a=$('#activations'),r=$('#renewals')
 $('#rewardTotal').textContent=a.checkValidity()&&r.checkValidity()?money(Number(a.value)*20000+Math.round(Number(r.value)*10)):'—'
}


function setupGsapMotion(){
 if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return
 const els=$$('.pfGsapItem')
 if(!els.length)return
 const reduce=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches
 if(reduce||typeof IntersectionObserver==='undefined'){
  els.forEach(el=>el.classList.add('in'))
  return
 }
 const io=new IntersectionObserver(entries=>{
  for(const en of entries){
   if(!en.isIntersecting)continue
   const el=en.target
   el.style.transitionDelay=(Number(el.dataset.stagger||0)*95)+'ms'
   el.classList.add('in')
   io.unobserve(el)
  }
 },{threshold:0.12,rootMargin:'0px 0px -24px 0px'})
 els.forEach(el=>io.observe(el))
}
function forShopsHeroSvg(){
 return `<svg class="pfHeroFlowSvg" viewBox="0 0 460 320" aria-hidden="true">
  <defs><linearGradient id="pfFlowGrad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#00c4ec"/><stop offset="50%" stop-color="#ff4394"/><stop offset="100%" stop-color="#ffcf15"/></linearGradient></defs>
  <rect x="20" y="34" width="112" height="202" rx="22" fill="#10141b"/>
  <rect x="28" y="46" width="96" height="178" rx="15" fill="#ffffff"/>
  <rect x="40" y="64" width="72" height="44" rx="10" fill="#dff9ff" stroke="#00a6cc" stroke-width="2"/>
  <path d="M56 80h40M56 92h26" stroke="#07566f" stroke-width="4" stroke-linecap="round"/>
  <rect x="40" y="120" width="72" height="28" rx="8" fill="#ffe4f0"/>
  <rect x="40" y="158" width="72" height="28" rx="8" fill="#fff3be"/>
  <circle cx="76" cy="202" r="10" fill="#00c4ec"/>
  <path class="pfInkDash" d="M138 135 C 185 135, 190 94, 232 94" fill="none" stroke="url(#pfFlowGrad)" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 8"/>
  <path class="pfInkDash" d="M276 168 L 276 202" fill="none" stroke="#00c4ec" stroke-width="5" stroke-linecap="round" stroke-dasharray="8 7"/>
  <g class="pfFloatSlow">
   <rect x="220" y="42" width="198" height="126" rx="18" fill="#ffffff" stroke="#10141b" stroke-width="3"/>
   <rect x="236" y="58" width="84" height="18" rx="9" fill="#d9f8ff"/>
   <circle cx="394" cy="67" r="7" fill="#0cb16b"/>
   <rect x="236" y="90" width="166" height="28" rx="9" fill="#f3f7fa" stroke="#d5e1ea" stroke-width="1.5"/>
   <path d="M248 104h68" stroke="#10141b" stroke-width="4" stroke-linecap="round"/>
   <rect x="342" y="97" width="48" height="14" rx="7" fill="#ff4394"/>
   <rect x="236" y="126" width="166" height="28" rx="9" fill="#f3f7fa" stroke="#d5e1ea" stroke-width="1.5"/>
   <path d="M248 140h54" stroke="#10141b" stroke-width="4" stroke-linecap="round"/>
   <rect x="342" y="133" width="48" height="14" rx="7" fill="#ffcf15"/>
  </g>
  <g class="pfPrinterAnim">
   <rect x="228" y="198" width="178" height="82" rx="16" fill="#00c4ec" stroke="#10141b" stroke-width="3"/>
   <rect x="252" y="182" width="130" height="22" rx="5" fill="#ffffff" stroke="#10141b" stroke-width="3"/>
   <circle cx="252" cy="220" r="6" fill="#ffcf15" stroke="#10141b" stroke-width="2"/>
   <circle cx="270" cy="220" r="6" fill="#ff4394" stroke="#10141b" stroke-width="2"/>
   <g class="pfPrintedSheet"><rect x="260" y="248" width="114" height="54" rx="5" fill="#ffffff" stroke="#10141b" stroke-width="3"/>
   <path d="M276 266h82M276 279h56" stroke="#8092a3" stroke-width="3.5" stroke-linecap="round"/>
   <rect x="334" y="284" width="32" height="12" rx="4" fill="#10141b"/></g>
  </g>
 </svg>`
}
function shopAutoCardVisual(idx){
 const cards=[
  `<svg viewBox="0 0 260 150" aria-hidden="true"><rect x="18" y="24" width="96" height="96" rx="16" fill="#fff0f6" stroke="#ff4394" stroke-width="2.5"/><path d="M36 52h60M36 72h42M36 92h54" stroke="#d4558d" stroke-width="4" stroke-linecap="round"/><path d="M40 44l52 52M92 44L40 96" stroke="#c9185b" stroke-width="3.5" stroke-linecap="round" opacity=".55"/><path class="pfInkDash" d="M120 72h26" stroke="#10141b" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="5 5"/><rect x="150" y="20" width="92" height="110" rx="16" fill="#ffffff" stroke="#10141b" stroke-width="2.5"/><rect x="164" y="36" width="64" height="18" rx="6" fill="#00c4ec"/><rect x="164" y="64" width="64" height="18" rx="6" fill="#ffcf15"/><rect x="164" y="92" width="44" height="18" rx="6" fill="#e6f9f0" stroke="#0cb16b" stroke-width="1.8"/></svg>`,
  `<svg viewBox="0 0 260 150" aria-hidden="true"><rect x="26" y="22" width="124" height="84" rx="12" fill="#10141b"/><rect x="34" y="30" width="108" height="68" rx="7" fill="#ffffff"/><circle cx="126" cy="44" r="6" fill="#0cb16b"/><path d="M46 48h58M46 64h44M46 80h70" stroke="#009ec2" stroke-width="4" stroke-linecap="round"/><rect x="16" y="106" width="144" height="14" rx="7" fill="#d3dde6" stroke="#10141b" stroke-width="2"/><path class="pfInkDash" d="M156 64h26" stroke="#00c4ec" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 5"/><rect x="184" y="54" width="58" height="58" rx="12" fill="#00c4ec" stroke="#10141b" stroke-width="2.5"/><rect x="195" y="36" width="36" height="20" rx="4" fill="#fff" stroke="#10141b" stroke-width="2.5"/><rect class="pfPrintedSheet" x="196" y="98" width="34" height="32" rx="4" fill="#fff" stroke="#10141b" stroke-width="2.5"/></svg>`,
  `<svg viewBox="0 0 260 150" aria-hidden="true"><rect x="28" y="24" width="204" height="102" rx="18" fill="#ffffff" stroke="#10141b" stroke-width="2.5"/><circle cx="64" cy="60" r="14" fill="#00c4ec"/><circle cx="130" cy="60" r="14" fill="#ff4394"/><circle cx="196" cy="60" r="14" fill="#ffcf15"/><path d="M78 60h38M144 60h38" stroke="#10141b" stroke-width="3" stroke-dasharray="4 4"/><rect x="52" y="92" width="156" height="20" rx="10" fill="#f0f5f8"/><rect x="150" y="95" width="54" height="14" rx="7" fill="#10141b"/></svg>`,
  `<svg viewBox="0 0 260 150" aria-hidden="true"><rect x="28" y="20" width="88" height="110" rx="12" fill="#ffffff" stroke="#10141b" stroke-width="2.5"/><rect x="38" y="30" width="68" height="12" rx="6" fill="#00c4ec"/><rect x="46" y="52" width="52" height="52" rx="6" fill="#10141b"/><rect x="54" y="60" width="14" height="14" fill="#fff"/><rect x="76" y="60" width="14" height="14" fill="#fff"/><rect x="54" y="82" width="14" height="14" fill="#fff"/><rect x="136" y="34" width="96" height="96" rx="16" fill="#fff8d6" stroke="#e4b200" stroke-width="2.5"/><rect x="150" y="90" width="68" height="16" rx="5" fill="#fff" stroke="#10141b" stroke-width="2"/><rect x="150" y="72" width="68" height="16" rx="5" fill="#fff" stroke="#10141b" stroke-width="2"/><rect x="150" y="54" width="68" height="16" rx="5" fill="#00c4ec" stroke="#10141b" stroke-width="2"/></svg>`
 ]
 return cards[idx%cards.length]
}
function forShopsShowcase(){
 const benefits=[
  [3,'Answer fewer price calls','Display one QR. Customers see your latest A4 rates and hours, even after you change them.'],
  [2,'Know who’s next','Review page counts, accept requests and mark a print ready. Customers can follow their own order.'],
  [0,'Close the day faster','Record walk-in cash and UPI alongside QR receipts. Check totals and download a daily breakdown.'],
  [1,'Check the counter from home','See stock on hand, connected PCs and the readings your printer supports.']
 ]
 const roadmap=[
  ['Upload','File uploads & routing','Customers send a document before visiting. A connected PC routes the job to a compatible printer.'],
  ['MessageCircle','WhatsApp updates','Send pickup alerts from your shop account so customers know when to leave home.'],
  ['Wallet','Online payments','Let customers pay before printing and track approved payouts from your dashboard.'],
  ['Package','Wholesale supplies','Compare bulk prices for paper and supplies. Member discounts are planned on selected products.']
 ]
 return `<div class="pfForShops">
 <section class="pfCover"><div><span class="pfKicker"><i></i>PrintFlix for shops</span>
 <h1>Fewer calls.<br>More time to <em>print.</em></h1>
 <p>Let customers check your rates and request prints from their phone. You decide which orders to accept and collect payment at the counter.</p>
 <div class="actions">${link('/register',tr('Register your shop')+icon('ArrowRight',18),'dark')}${link('/login/owner',tr('Sign in'),'outline')}</div>
 <small>Start with your phone. A Windows PC is optional for monitoring.</small>
 </div><div class="pfArt">${forShopsHeroSvg()}</div></section>
 <section class="pfBenefits"><span class="pfKicker"><i></i>Available today</span><h2>One busy counter, four fewer things to juggle.</h2>
 <div class="pfBenefitGrid">${benefits.map(([art,h,p],i)=>`<article class="pfGsapItem" data-stagger="${i}"><div>${shopAutoCardVisual(art)}</div><h3>${tr(h)}</h3><p>${tr(p)}</p></article>`).join('')}</div></section>
 <section class="pfManual"><div><span class="pfKicker"><i></i>How it works</span><h2>From a scan to a pickup</h2><p>Customers upload selected pages or bring a file. Review the request and print at your counter.</p>${link('/download','Download Windows agent','outline')}</div>
 <div class="pfSteps">${[['Set up once','Add your rates and opening hours. Publish your shop, enable Pay at Shop and display the QR poster.'],['Review each request','The customer chooses pages, copies and colour. Check the estimate in Orders and accept or decline.'],['Print and hand over','Check the file, record cash received, print and mark the order ready. Confirm collection at handover.']].map(([t,p],i)=>`<article><b>0${i+1}</b><div><h3>${t}</h3><p>${p}</p></div></article>`).join('')}</div></section>
 <section class="pfBenefits pfRoadmap"><span class="pfKicker"><i></i>Future updates</span><h2>What’s planned for your shop</h2>
 <p>These features are in development. Availability, approvals and dates are still open.</p>
 <div class="pfBenefitGrid">${roadmap.map(([ic,h,p],i)=>`<article class="pfGsapItem" data-stagger="${i}"><div>${icon(ic,28)}</div><h3>${h}</h3><p>${p}</p></article>`).join('')}</div></section>
 <div class="actions">${link('/register','Register your shop','dark')}${link('/plans','Compare plans','outline')}${link('/contact','Talk to us','outline')}</div>
 </div>`
}
function partnerHeroBenefitsVisual(){
 const steps=[
  ['01','Introduce PrintFlix','Show local shop owners how files, prices and QR work visually.'],
  ['02','Pair PC & Print Poster','Help configure A4 rates, open hours and hang their permanent QR.'],
  ['03','Track Verified Rewards','Transparent monthly/yearly slabs plus progressive commissions.']
 ]
 return `<section class="pfPartnerSteps">${steps.map(([num,title,desc],i)=>`<article class="pfPartnerStepCard pfGsapItem" data-stagger="${i}"><div class="pfStepArt">${partnerScene(i)}</div><span class="pfChip">${num}</span><h3>${tr(title)}</h3><p>${tr(desc)}</p></article>`).join('')}</section>`
}
function partnerScene(i){
 const scenes=[
 `<rect x="79" y="58" width="242" height="164" rx="6" fill="#fff"/><rect x="95" y="96" width="210" height="100" fill="#c7f5ff"/><path d="M107 150l41-41m-20 45 22-22" stroke="#fff" stroke-width="8"/>
 ${Array.from({length:6},(_,j)=>'<path transform="translate('+(59+47*j)+' 0)" d="M'+(19-8*j)+' 33h39L47 75a23.5 21 0 0 1-47 0Z" fill="'+['#ff4b96','#fff','#00c4ef','#fff','#ffce26','#fff'][j]+'"/>').join('')}
 <path d="M47 249v-43q0-40 47-48l50 3q32 4 41 41l-5 47Z" fill="#02c5ed"/><path d="M354 249v-43q0-40-47-48l-50 3q-32 4-41 41l5 47Z" fill="#fc5298"/>
 <path d="M92 146v27q20 20 37-1v-29" fill="#cf8263"/><path d="M307 146v27q-18 20-37-1v-29" fill="#ffc291"/>
 <path d="M76 116q1-44 43-37 30 4 29 39l8 14-9 4q-1 32-33 23l-20-11" fill="#d89169"/>
 <path d="M93 143q-36-12-23-52 7-20 36-20 32-17 46 13 4 19-44 15l-4 25q-22-17-11 19" fill="#192238"/>
 <path d="M325 117q0-44-40-38-30 4-29 39l-8 14 9 4q1 32 33 23l20-11" fill="#ffc291"/>
 <path d="M307 143q35-9 25-49-4-30-34-24-38-22-50 10-4 25 43 18l6 26q22-17 10 19" fill="#182239"/>
 <path d="M132 117v4m138-4v4m-134 20q2 6 9 4m121-4q-2 6-9 4"/>
 <path d="M96 210l34 23 53-34 19-2 9 22-66 39q-16 8-30 1l-36-19" fill="#00c7e9"/>
 <path d="M304 210l-34 23-53-34-19-2-9 22 66 39q16 8 30 1l36-19" fill="#ff529b"/>
 <path d="M168 207l29-15 23 7 16 20-26 16-23-10-5 5Z" fill="#d89169"/>
 <path d="M233 208l-21-16-18 2-15 14q2 12 18 2l9-3 17 17 15-10" fill="#ffc291"/>
 <path d="M180 96h40q15 0 15 14v16q0 14-16 14h-23l-15 11v-11q-15 0-15-15v-15q0-14 14-14Z" fill="#ffdb37"/><path d="M184 117h1m15 0h1m15 0h1" stroke-width="6"/>`,
 `<rect x="76" y="49" width="252" height="160" rx="15" fill="#fff"/><path d="M76 80h252M153 209l-9 28h117l-12-28" fill="#c1d8e7"/><circle cx="96" cy="64" r="5" fill="#ff438c"/><circle cx="114" cy="64" r="5" fill="#ffd624"/><circle cx="132" cy="64" r="5" fill="#00c8ed"/>
 <path d="M98 108h104m-104 30h104m-104 30h104"/><circle cx="130" cy="108" r="10" fill="#00caed"/><circle cx="178" cy="138" r="10" fill="#ff4e9d"/><circle cx="150" cy="168" r="10" fill="#ffdc38"/>
 <g transform="translate(220 88) rotate(8 65 80)"><rect width="128" height="168" rx="17" fill="#192037"/><rect x="7" y="7" width="114" height="154" rx="11" fill="#fff"/><circle cx="64" cy="74" r="37" fill="#00c8ef"/><path d="M44 74l14 14 27-32" fill="none" stroke-width="8"/><path d="M40 130h50m-36 14h22"/></g>
 <g transform="translate(44 157) rotate(-10)"><rect width="119" height="76" rx="12" fill="#ffdc37"/><path d="M0 21h119M15 57h40"/><circle cx="96" cy="48" r="11" fill="#ff448e"/></g>`,
 `<path d="M80 246l18-135h202l20 135z" fill="#ff4991"/><path d="M157 121V79q1-65 44-65t44 65v42" fill="none" stroke-width="10"/>
 <g transform="translate(115 59) rotate(-12) scale(1.4)"><rect width="80" height="94" rx="5" fill="white"/><path d="M13 18h54M13 30h31M13 76h54"/><path d="M14 62V46h10v16m10 0V37h10v25m10 0V50h10v12" fill="#00caeb"/></g><g transform="translate(214 39) rotate(12) scale(1.25)"><rect width="80" height="94" rx="5" fill="white"/><path d="M13 18h54M13 30h31M13 76h54"/></g>
 <path d="M98 111l102 61 100-61 19 136H80Z" fill="#00c6e9"/><path d="M80 247l97-76q23-19 46 0l96 76" fill="#8ee7f6"/>
 <g transform="rotate(8 296 178)"><rect x="253" y="112" width="91" height="148" rx="15" fill="white"/><path d="M286 125h25m-25 118h25"/><circle cx="299" cy="180" r="32" fill="#ffda28"/><path d="M281 179l13 13 22-28" stroke-width="7" fill="none"/></g>`
 ]
 return '<svg class="partnerScene" viewBox="0 0 400 300" aria-hidden="true"><ellipse cx="202" cy="265" rx="158" ry="13" fill="#101526" opacity=".13"/><g stroke="#121927" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none">'+scenes[i]+'<path fill="#fff" d="M40 90q0 18 17 19-17 0-17 20 0-19-17-20 17-1 17-19ZM359 49q0 15 15 16-15 1-15 17 0-16-15-17 15-1 15-16Z"/></g></svg>'
}
