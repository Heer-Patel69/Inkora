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
 ['Store','Meet a shop owner','Show how customers can upload files directly instead of sending documents in a chat.'],
 ['Settings','Set up the counter','Help the owner enter working hours, choose print rates and create a shop QR poster.'],
 ['Printer','Walk through a pickup','Run a sample order together. Check the quote, queue, pickup code and sales report.']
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
 <div class="flowTop"><div><div class="eyebrow"><i></i>${tr(isPartner?'Partners':'Shop owner')}</div><h2>${tr(isPartner?'Help a shop get started':'Open your online counter')}</h2></div>${isPartner?btn('applyNow','Partner application '+icon('ArrowRight'),'dark'):link('/merchant','Register shop '+icon('ArrowRight'),'dark')}</div>
 <div class="scrub">${steps.map((s,i)=>btn('stage:'+i,'<i></i>','','aria-label="'+tr(s[1])+'"')).join('')}</div>
 <div class="flowWindow">${steps.map(([ic,h,d],i)=>`<article class="flowSlide${i===0?' showing':''}"><div class="flowArt">${i===1&&data.layoutVersion?'<img class="machine" src="/printer.webp" alt="">':''}<div><small>PrintFlix &nbsp; / &nbsp; ${tr('Demo')}</small>${demos[i]}</div></div><div class="flowText"><small>0${i+1} &nbsp; / &nbsp; 03</small><h3>${tr(h)}</h3><p>${tr(d)}</p></div></article>`).join('')}</div></div></section>`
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
function benefits(){
 const rw=data.publishedCatalog?.commissionRule?.rewards||{magenta:{monthlyPaise:20000,yearlyPaise:200000},yellow:{monthlyPaise:40000,yearlyPaise:400000},key:{monthlyPaise:90000,yearlyPaise:900000},cyan:{monthlyPaise:5000,yearlyPaise:50000}}
 const t1=data.publishedCatalog?.commissionRule?.tier1Pct||10
 const t2=data.publishedCatalog?.commissionRule?.tier2Pct||15
 return `<div class="rewards">${[
 [`${money(rw.magenta?.monthlyPaise||20000)}–${money(rw.key?.monthlyPaise||90000)}`,'Monthly shop activation reward',`Earn Cyan ${money(rw.cyan?.monthlyPaise||5000)}, Magenta ${money(rw.magenta?.monthlyPaise||20000)}, Yellow ${money(rw.yellow?.monthlyPaise||40000)}, or Key ${money(rw.key?.monthlyPaise||90000)} on first verified paid monthly activation.`],
 [`${money(rw.magenta?.yearlyPaise||200000)}–${money(rw.key?.yearlyPaise||900000)}`,'Yearly shop activation reward',`Yearly verified conversion awards Cyan ${money(rw.cyan?.yearlyPaise||50000)}, Magenta ${money(rw.magenta?.yearlyPaise||200000)}, Yellow ${money(rw.yellow?.yearlyPaise||400000)}, or Key ${money(rw.key?.yearlyPaise||900000)}.`],
 [`${t1}% / ${t2}%`,'Deterministic ordinal shop slab',`Shops #1–10 earn ${t1}% and shops #11+ earn ${t2}% (first 10 stay ${t1}%, no retroactive uplift; commercial base subject to final release sign-off).`]
 ].map(([n,t,d])=>'<article><strong>'+n+'</strong><h3>'+tr(t)+'</h3><p>'+tr(d)+'</p></article>').join('')}</div>
 <section class="earnCalc"><div><h3>Estimate your rewards</h3><p>Example only based on ₹499 Magenta plan · Verified paid conversions required.</p></div>${field('New Magenta activations','activations',1,'id="activations" type="number" min="0" max="100000" step="1"')}${field('Renewal base estimate (₹)','renewals',499,'id="renewals" type="number" min="0" max="100000000" step=".01"')}<output id="rewardTotal" aria-live="polite">₹249.90</output></section>`
}
function rewardTotal(){
 const a=$('#activations'),r=$('#renewals')
 $('#rewardTotal').textContent=a.checkValidity()&&r.checkValidity()?money(Number(a.value)*20000+Math.round(Number(r.value)*10)):'—'
}

