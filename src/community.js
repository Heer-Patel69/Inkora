let slideStop=false
function community(){
 const real=data.reviews||[]
 const cards=real.length?real:[
 {message:'I chose colour for the cover and kept the rest in black and white.',stars:5},
 {message:'I could compare the prices for my notes before choosing a shop.',stars:4},
 {message:'My friend picked up the printout using the four-digit code.',stars:5},
 {message:'The photo sheet preview helped me check the layout before ordering.',stars:4}]
 return `<section class="voices"><div class="row"><div><div class="eyebrow"><i></i> InkOra</div><h2>Customer reviews</h2></div><div class="actions">${btn('slide:-1',icon('ChevronLeft'),'outline','aria-label="Previous review"')}${btn('auto',icon(slideStop?'Play':'Pause'),'outline','id="autoplay" aria-label="Toggle autoplay"')}${btn('slide:1',icon('ChevronRight'),'outline','aria-label="Next review"')}</div></div>
 <p>${real.length?'Local demo orders · One review per pickup':'Sample reviews · Illustrations only, no customer ratings yet.'}</p>
 <div id="reviews">${cards.map(r=>`<article><small>${r.shop?esc(shop(r.shop)?.name):tr('Sample review')}</small><strong aria-label="${r.stars} out of 5">${'★'.repeat(r.stars)}${'☆'.repeat(5-r.stars)}</strong><p translate="no">“${esc(r.message)}”</p></article>`).join('')}</div>${link('/orders','Review a collected order '+icon('ArrowRight'),'outline')}</section>
 <section class="joinInk"><div><h2>Bring InkOra to your neighbourhood.</h2><p>Help local shops set their prices, display a QR code and handle their first order.</p>${link('/partners','Become a partner '+icon('ArrowRight'),'dark')}</div><img src="/press.svg" alt=""></section>`
}
function shiftReview(dir){
 const el=$('#reviews')
 if(!el||el.scrollWidth<=el.clientWidth)return
 const max=el.scrollWidth-el.clientWidth
 el.scrollTo({left:dir>0&&el.scrollLeft>=max-2?0:dir<0&&el.scrollLeft<2?max:el.scrollLeft+dir*(el.firstElementChild.offsetWidth+16),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
setInterval(()=>{
 const el=$('#reviews')
 if(el&&!slideStop&&!document.hidden&&!dialog.open&&!el.matches(':hover')&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&el.getBoundingClientRect().top<innerHeight&&el.getBoundingClientRect().bottom>0)shiftReview(1)
},5200)
function revealInk(){
 if(typeof IntersectionObserver==='undefined'||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const observer=new IntersectionObserver(items=>items.forEach(e=>{
 if(!e.isIntersecting)return
 observer.unobserve(e.target)
 e.target.animate([{opacity:0,transform:'translateY(24px)'},{opacity:1,transform:'translateY(0)'}],{duration:590,easing:'ease-out'})
 }))
 $$('.steps,.voices,.joinInk,.ownerBanner,.faqs').forEach(el=>observer.observe(el))
}
function partnerPage(){
 return `<section class="joinInk"><div><div class="eyebrow"><i></i> InkOra · Partner pilot</div><h1>Help local print shops go online.</h1><p>Your role is setup only. Help each new shop configure its rates, printer and QR code.</p></div><img src="/press.svg" alt=""></section>
 ${benefits()}${journey(true)}<div id="partnerApply" class="partnerApply">${box('Partner application',form('partner','<p>Local pilot only. Use test details. Rewards are simulated. No cash is paid in this demo.</p>'+field('Your name','name','','required minlength="2" maxlength="65"')+field('City','city','','required minlength="2" maxlength="70"')+field('Email address','email','','required type="email" maxlength="120"'),'Submit application'))}</div>`
}
function partnerInbox(){
 return box('Partner applications',(data.partners||[]).map(p=>'<div class="stack">'+row(esc(p.name)+' · '+esc(p.city),esc(p.status))+esc(p.email)+(p.code?row("Partner code",esc(p.code))+row("Demo rewards",money((p.ledger||[]).reduce((n,e)=>n+e.amount,0))):"")+(p.status==='Pending'?'<div class="actions">'+btn('decision:'+p.id+':Approved','Approve')+btn('decision:'+p.id+':Declined','Decline')+'</div>':'')+'</div>').join('')||'No applications yet.')
}
for(const row of ['Partners|ભાગીદાર|पार्टनर','Customer reviews|ગ્રાહકોના અભિપ્રાય|ग्राहकों की राय','Sample review|નમૂનો|उदाहरण','Become a partner|ભાગીદાર બનો|पार्टनर बनें','Partner application|ભાગીદારી અરજી|पार्टनर आवेदन','Write a review|અભિપ્રાય લખો|समीक्षा लिखें','Your name|તમારું નામ|आपका नाम','City|શહેર|शहर','Submit application|અરજી મોકલો|आवेदन भेजें','Bring InkOra to your neighbourhood.|તમારા વિસ્તારમાં InkOra લાવો.|अपने इलाके में InkOra लाएँ।','Review a collected order|મળેલા ઓર્ડરનો અભિપ્રાય આપો|मिले हुए ऑर्डर पर राय दें','Help local print shops go online.|સ્થાનિક દુકાનોને ઑનલાઇન લાવો.|स्थानीय प्रिंट दुकानों को ऑनलाइन लाएँ।']){
 const [k,...v]=row.split('|');dictionary.set(k,v)
}
