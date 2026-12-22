function brandLoading(message){
 return '<div class="brandWait" role="status">'+logoMark(68)+'<strong>PrintFlix</strong><small>'+esc(message)+'</small></div>'
}
async function moveBrand(target){
 if(!document.createElement||!target.querySelector?.('.brandWait')||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 const engine=await motionEngine()
 const mark=target.querySelector('.brandWait .pfLogoMark')
 if(!engine||!target.isConnected||!mark)return
 const motion=engine.timeline({repeat:-1,repeatDelay:.25,onRepeat(){if(!mark.isConnected)motion.kill()}})
 motion.fromTo(mark.querySelectorAll('path'),{y:i=>[9,0,-9][i],scale:.7,transformOrigin:'50% 50%'},{y:0,scale:1,duration:.54,stagger:.11,ease:'back.out(2)'})
  .to(mark,{rotation:360,scale:.85,duration:.75,ease:'power3.inOut'}).to(mark,{scale:1,duration:.22})
}
function counterHeading(s){
 const saved=savedShops().includes(s.id)
 return `<section class="shophero shopStamp"><div class="stampName">
 ${link('/',icon('ChevronLeft',20)+'<span>All shops</span><b class="pfSr">Back to shops</b>','stampBack')}
 <div><h1 translate="no">${esc(s.name)}</h1><p>${esc(s.address)} · ${esc(s.pin)}</p></div></div>
 <div class="actions">${status(shopOrderLabel(s),!!s.ordering?.payAtShop)}
 ${btn('toggleSaveShop:'+s.id,icon('Star',16)+'<span>'+(saved?'Saved':'Save')+'</span>','outline'+(saved?' savedBtn':''),'aria-label="Save shop" aria-pressed="'+saved+'"')}
 ${btn('scan',icon('QrCode',16)+'<span>Scan QR</span>','outline','aria-label="Scan shop QR"')}
 ${externalMap(s).replace('Open directions','Directions')}</div></section>`
}
// An original counter vignette. The file, job ticket and output sheet are linked in reading order.
function counterRoute(){
 const steps=[['QrCode','Shop QR','Scan'],['FileText','Notes.pdf','A4 · 2 copies'],['Monitor','Dashboard','Order #1025'],['Printer','Windows Agent','Printing']]
 return '<div class="counterRoute" aria-label="Example print workflow">'+steps.map(([symbol,title,detail],i)=>
  '<div style="--step:'+i+'">'+icon(symbol,22)+'<b>'+title+'</b><small>'+detail+'</small></div>').join('')+'</div>'
}
function shopScene(owner=false){
 return `<figure class="shopScene" aria-label="Example of a customer sending a PDF to a local shop and collecting the printed pages">
 ${owner?counterRoute():''}
 <svg viewBox="0 0 600 412" aria-hidden="true" fill="none" stroke="#102337" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
 <ellipse cx="332" cy="371" rx="245" ry="17" fill="#142339" opacity=".09" stroke="none"/>
 <circle cx="345" cy="208" r="185" stroke="none" fill="#d4f6fc"/>
 <path d="M109 366h465M83 366h9M585 366h6"/>
 <rect x="155" y="93" width="395" height="273" rx="7" fill="#fff7dd"/>
 <rect x="175" y="134" width="353" height="183" fill="#fff"/>
 <path d="M180 193h345M181 238h345" stroke="#e1e8eb" stroke-width="5"/>
 <g stroke-width="2.3">${['#ffe376','#ff8bb9','#34cce6','#e2edf5','#ffdc59'].map((f,i)=>'<rect x="'+(186+i*14)+'" y="'+(150+i%2*9)+'" width="13" height="'+(41-i%2*9)+'" rx="2" fill="'+f+'"/>').join('')}
 <path d="M451 156h63v35h-63z" fill="#c0eff5"/><path d="M451 168h63M481 157v10"/><path d="M470 176h20" stroke="#fff" stroke-width="7"/></g>
 <rect x="177" y="42" width="353" height="61" rx="11" fill="#14263c"/>
 <g transform="translate(253 50) scale(.82)" stroke="white" stroke-width="2"><path fill="#ffd222" d="M4 32 24 22 44 32 24 43Z"/><path fill="#ff4698" d="M4 24 24 14 44 24 24 35Z"/><path fill="#00c7ed" d="M4 16 24 6 44 16 24 27Z"/></g>
 <text x="301" y="79" font-size="31" font-weight="800" fill="white" stroke="none" letter-spacing="-1.4">PrintFlix</text>
 ${Array.from({length:8},(_,i)=>'<path fill="'+['#16c7e7','#fff','#ff559c','#fff','#ffdd58','#fff','#13c6e8','#fff'][i]+'" d="M'+(165+i*47)+' 98h47l'+((i-3)*2)+' 28v6a24.5 21 0 0 1-49 0v-6Z"/>').join('')}
 <g fill="#c4794f"><path d="M321 224v-21h34v24l25 12-46 31-32-31Z"/><path d="M313 182q0-26 28-23t24 31q9-3 8 7t-10 9q-7 20-24 15-23-7-26-39Z"/></g>
 <path fill="#112438" d="M312 190q-17-21 3-30 20-18 39-4 20 3 13 35l-8 3-6-19q-21 8-35 4l-1 13Z"/>
 <path d="M325 192v3m17-4v3m-13 12q7 5 13-1" stroke-width="3"/>
 <path fill="#06c4de" d="M285 281q-5-48 32-55 18 22 38-1 26 4 39 35l-19 21Z"/>
 <path d="m319 231 10 11 9-7 9 7 10-13M338 243v26"/>
 <path fill="#bd734f" d="m365 250 24-8 33 19-13 16-41-10Z"/>
 <rect x="146" y="270" width="412" height="22" rx="5" fill="#ffe07a"/>
 <path d="M159 292h387v74H159z" fill="#f5b94c"/><path stroke="#cb892e" d="M171 304h360M171 350h360"/>
 <rect x="215" y="208" width="112" height="66" rx="8" fill="#14263c"/>
 <rect x="224" y="216" width="94" height="49" rx="3" fill="#fff" stroke="none"/>
 <path stroke="#00b9db" stroke-width="6" d="M234 228h52M234 241h40M234 253h64"/>
 <circle cx="305" cy="227" r="5" fill="#10b981" stroke="none"/>
 <path fill="#fff" d="m396 242 31-28 35 19-30 29Z"/><path stroke="#da3883" d="m414 239 15-14m-9 21 18-15"/>
 <path fill="#9a533b" d="M478 228q-11-8-13-22-11-1-8-10t8-4q-2-22 18-24 28 0 29 24l-6 45-31 5Z"/>
 <path fill="#152439" d="M463 193q-7-15 3-24 25-23 45 6 29-7 26 12t-20 12q-13 30-37 18l1-17-8-14Z"/>
 <path fill="#ff5598" d="M468 229q46-24 56 30l12 77-73 1-3-57-20-10 10-21Z"/>
 <path fill="#a65d41" d="m446 254-21 3q-12-13-16-2l11 17 28 2Z"/>
 <path fill="#223c57" d="m460 322 76 1-5 43h-32l-4-24-5 24h-34Z"/>
 <g transform="translate(306 284)"><path fill="#fff" d="M18 0v-37h73V0"/><path stroke="#aac0d0" d="M30-26h48M30-17h39"/>
 <rect x="-4" y="-7" width="119" height="59" rx="13" fill="#fff"/><path fill="#20364f" d="M9 29h94v23H9z"/>
 <circle cx="96" cy="10" r="4" fill="#00c6ed"/><path stroke="#ff4698" d="M72 10h9"/>
 <g class="shopOutput"><path d="M22 38h70l-7 42H12z" fill="#fff"/><path d="M32 50h45" stroke="#12badc" stroke-width="5"/><path d="M30 61h31" stroke="#ff5096" stroke-width="5"/><path d="M28 71h44" stroke="#ffd224" stroke-width="5"/></g></g>
 <g transform="rotate(-8 94 240)"><rect x="21" y="108" width="139" height="225" rx="25" fill="#102337"/>
 <rect x="28" y="115" width="125" height="210" rx="20" fill="#fff"/>
 <path stroke-width="7" d="M75 125h31"/>
 <path d="M46 182v-23h15m59 0h15v23m-89 28v22h15m59 0h15v22" stroke="#00bde5"/>
 <rect x="65" y="152" width="49" height="66" rx="6" fill="#d6f7fb"/>
 <path d="M76 166h27m-27 10h18"/><rect x="72" y="191" width="52" height="22" rx="4" fill="#ff448a" stroke="none"/>
 <g stroke="none" font-size="15" font-weight="800" text-anchor="middle"><text x="98" y="207" fill="white">PDF</text><text x="91" y="253" fill="#152339">A4 · 2 copies</text>
 <rect x="38" y="269" width="104" height="37" rx="12" fill="#04c2e2"/><text x="90" y="293" fill="#132438">Send file</text></g></g>
 <path class="fileTrail" stroke="#0786a7" stroke-dasharray="5 9" stroke-width="5" d="M110 107Q130 30 208 49M163 259q34 6 45-12M272 277q-6 48 25 47"/>
 <g class="shopDone" transform="translate(400 5)"><rect width="187" height="46" rx="23" fill="#fff"/><circle cx="24" cy="23" r="13" fill="#067d60" stroke="none"/><path d="m18 23 5 5 8-10" stroke="#fff"/><text x="45" y="30" stroke="none" fill="#102337" font-size="17" font-weight="800">Pickup ready</text></g>
 </svg>${owner?'':'<figcaption><span>01 Upload</span><span>02 Print</span><span>03 Collect</span></figcaption>'}</figure>`
}

const tourSteps=[
 ['Scan the shop QR','A customer opens your shop link, checks your rates and picks a PDF or photo. No app install.','QrCode','Campus Prints','A4 · B&W ₹2 / side'],
 ['Choose the print settings','Select A4, page range, copies, colour, orientation, margins and scaling. Both sides appears for compatible printers.','FileText','Notes.pdf','Pages 1–4 · 2 sets · B&W'],
 ['Review the order','You can approve each job, auto-accept eligible uploads, or use a price threshold. Payment stays separate.','ClipboardList','Order #1025','8 sides · ₹16 at pickup'],
 ['Send it to the printer','After acceptance, the paired Windows Agent checks the file and a compatible printer. Approved setups can print without manual downloads.','Printer','Printer 01','Windows Agent · Printing'],
 ['Hand over the pages','A matching completion report can mark the order ready. Check uncertain output before confirming. Record payment and verify pickup separately.','PackageCheck','Ready for pickup','Order #1025 · Collect at counter']
]
function tourPreview(i){
 const [title,description,ic,job,info]=tourSteps[i]
 return `<div class="tourFrame"><small>DEMO · 0${i+1} / 05</small><div class="demoTicket">${icon(ic,45)}<b>${job}</b><span>${info}</span><div class="tourMeter"><i style="width:${(i+1)*20}%"></i></div></div></div>
 <div><h3>${title}</h3><p>${description}</p>${paperTourBtn((i+1)%5,i===4?'Replay demo':'Next step')}</div>`
}
function paperTourBtn(i,label){return btn('tour:'+i,label+icon('ArrowRight',17),'dark')}
function shopTour(i){
 const el=$('#tourPreview')
 if(!el||!tourSteps[i])return
 el.innerHTML=tourPreview(Number(i))
 $$('.tourTabs button').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===Number(i))))
}
const planList=()=>(data.publishedCatalog||window.pfBoot?.publishedCatalog)?.plans?.filter(p=>p.id!=='daypass')||[]
function planPrice(p,period){return p.prices.find(x=>x.visible!==false&&x.cycle===period)?.amountPaise}
const planName=p=>p.name[lang]||p.name.en
function shopExamples(){
 return `<section class="ownerSection" id="business"><span class="labelInk">Owner dashboard · Demo data</span><h2>Your entire print business, in one place.</h2>
 <div class="ownerBento"><article><h3>Orders &amp; printing</h3><p>Short jobs get priority. Waiting time also counts, so longer files move up.</p>
 <div class="demoQueue">${[['QR · #1025','8 sides','Printer 01','Printing','Unpaid'],['Web · #1026','24 sides','Next available','Queued','Unpaid'],['QR · #1024','2 sides','Printer 02','Ready','Cash recorded']].map(r=>'<div>'+r.map(v=>'<span>'+v+'</span>').join('')+'</div>').join('')}</div>
 <small>Walk-in sales are logged separately. WhatsApp ordering is planned.</small></article>
 <article><h3>Sales &amp; reports</h3><strong>₹1,240</strong><div class="miniChart" aria-hidden="true">${[25,47,36,60,52,83,72].map(n=>'<i style="height:'+n+'%"></i>').join('')}</div><p>Compare daily pages and sales. Record cash and walk-in UPI, then download a report.</p></article>
 <article><h3>Printer monitoring</h3>${row('Counter PC','Connected')}${row('Printer 01','Busy')}${row('Printer 02','Idle')}<p>Readings depend on the device and driver.</p></article>
 <article><h3>Inventory</h3>${row('A4 paper','6 reams')}${row('Black toner','2 units')}<p>Record deliveries and usage by hand.</p></article>
 <article><h3>Shop profile</h3>${row('A4 · B&W','₹2')}${row('A4 · Colour','₹10')}<p>Update rates, hours and your QR link. Staff roles depend on plan and rollout.</p></article></div></section>`
}
function ownerGuide(){
 const faq=[
 ['What is PrintFlix?','A print ordering and counter management platform for stationery stores, Xerox shops and print centres.'],
 ['How does automatic printing work?','An approved shop pairs a Windows PC. Accepted uploads go to an available enrolled printer with matching capabilities.'],
 ['Can I use my existing printer?','Tested on a paired HP Smart Tank 580–590 setup. Other models need a compatibility check for driver, A4 support and IPP readings.'],
 ['Do I need a Windows computer?','Yes for printer routing. The customer only needs a browser.'],
 ['How do I take QR orders?','Publish the shop, enable Pay at Shop and display your shop QR. A live eligible printer must be available.'],
 ['Can I connect WhatsApp?','The integration is in development. Existing business numbers will need eligibility checks and official account approval.'],
 ['Can customers pay at pickup?','Yes. Record cash separately after receiving it. Online checkout is paused.'],
 ['Do I need payout KYC?','Pay at Shop can be enabled without payout KYC. Online settlements would require verification and approval.'],
 ['Can I connect multiple printers?','Yes, where enrolled and supported. See each plan for computer and printer limits.'],
 ['What if a printer goes offline?','New orders pause without a compatible printer. Another eligible printer can claim waiting work. Submitted work with uncertain output needs review.'],
 ['What happens to customer files?','Uploaded print copies use temporary private storage. Cleanup starts after confirmed output or cancellation. Uncertain jobs can stay held for review.'],
 ['How much does it cost?','Monthly plan prices are listed above. Subscription checkout is pending.'],
 ['Can I buy supplies?','Wholesale ordering and member discounts are planned.']
 ]
 return `<div class="showroom">
 <section class="ownerLead"><div><span class="labelInk">Built for print &amp; stationery shops</span>
 <h1>Your customers order.<br><em>Your printers do the work.</em></h1>
 <p>Take print orders by QR, review the settings and send approved files straight to a connected printer. Keep serving the next customer.</p>
 <div class="actions">${link('/register','Register your shop '+icon('ArrowRight'),'dark')}${link('#how','See how it works','outline')}</div>
 <small>${planList().length?'From '+money(planPrice(planList()[0],'monthly'))+' per month':'Plan preview'} · Windows PC and compatible printer required</small></div>${shopScene(true)}</section>
 <section class="ownerSection compareDesk"><div><span class="labelInk">At the counter</span><h2>Less back and forth for every file.</h2><p>Customers can check rates and choose their settings before they reach your shop.</p></div>
 <div class="pairCompare"><b>By hand</b><b>With PrintFlix</b>${[['Answer price calls','Rates on your QR page'],['Find files in chats','Orders with print settings'],['Download and set up','Route eligible jobs'],['Call out names','Track status and pickup'],['Write up daily sales','Record cash and walk-ins']].map(([a,b])=>'<span>'+a+'</span><strong>'+icon('Check',16)+b+'</strong>').join('')}</div></section>
 <section class="ownerSection" id="how"><span class="labelInk">Interactive walkthrough</span><h2>One QR code. Your own digital print counter.</h2>
 <div class="tourTabs">${['Shop QR','Options','Queue','Print','Pickup'].map((v,i)=>btn('tour:'+i,'0'+(i+1)+' '+v,'plain','aria-pressed="'+(i===0)+'"')).join('')}</div>
 <div class="tourBox" id="tourPreview" aria-live="polite">${tourPreview(0)}</div></section>
 <section class="ownerSection automationDesk"><div><span class="labelInk">Windows Agent</span><h2>Every order. One organized queue.</h2><p>Accept a file yourself or set an auto-accept rule. Physical printing needs separate printer approval and a connected PC.</p>${link('#compatibility','Explore printing automation '+icon('ArrowRight'),'dark')}</div><div class="demoPoster">${logoMark(36)}<b>Scan to print</b>${icon('QrCode',88)}<small>Demo poster · Shop QR</small></div>
 <div class="chatPreview"><span class="labelInk">WhatsApp · In development</span><h3>Your shop’s WhatsApp. A smarter print counter.</h3>
 ${['Hi, I want to print a PDF.','Please upload your document.','Notes.pdf · 4 pages','B&W or colour? Copies, pages and sides?','B&W · 2 copies · All · One side','₹16 · Pay at shop','Received · #1025 in the print queue','Ready for pickup'].map((m,i)=>'<span style="--step:'+i+'">'+m+'</span>').join('')}
 <small>Illustrative chat. Business number approval and plan allowances apply. Online payment is pending.</small></div></section>
 ${shopExamples()}
 <section class="ownerSection supplyDesk"><div><span class="labelInk">Wholesale marketplace · Planned</span><h2>Run your shop smarter. Source your supplies better.</h2><p>Compare supplier offers, plan bulk purchases and reorder essentials. Selected member discounts are under consideration.</p><strong>Supplier → PrintFlix → Your shop</strong></div><div class="supplyArt"><b>70 GSM<br>A4</b><b>75 GSM<br>A4</b><b>INK</b><small>Toner · Cartridges · Accessories · Stationery</small></div></section>
 <section class="ownerSection gainDesk"><div><h2>Less manual work. More room to grow.</h2><ul>${['Skip repeat file downloads','See digital orders in one queue','Keep serving walk-ins while printing','Match pages to pickup codes','Review daily sales','Plan future supply orders'].map((x,i)=>'<li><b>0'+(i+1)+'</b>'+x+'</li>').join('')}</ul></div>
 <div class="timeTool"><h3>How much time could you save?</h3><div class="two">${['Orders per day','Working days / month','Manual minutes / order','Automated minutes / order'].map((v,i)=>field(v,'minutes'+i,[20,26,3,1][i],'type="number" required min="0" step="'+(i<2?'1':'0.1')+'" max="'+[10000,31,1440,1440][i]+'"')).join('')}</div><output aria-live="polite">40 min / day · 17.3 hours / month</output><small>Estimated from your inputs. Actual handling time varies.</small></div></section>
 <section class="ownerSection setupDesk" id="compatibility"><div><span class="labelInk">Compatibility guide</span><h2>Connect your existing setup.</h2><p>Use a 64-bit Windows PC, an installed printer driver, a reachable IPP printer with A4 loaded and a stable internet connection. Keep the agent and tray running. Test each additional printer before enabling it.</p><p>If all compatible printers disconnect, new orders pause. The shop can still record walk-ins once online.</p>${link('/download','Download Windows Agent '+icon('Download'),'dark')}</div>
 <ol>${['Register your shop','Add your address, hours and rates','Install and pair the Windows Agent','Check and approve compatible printers','Publish your QR poster','Enable Pay at Shop and take orders'].map(v=>'<li>'+v+'</li>').join('')}</ol></section>
 <section class="ownerSection"><span class="labelInk">Monthly pricing · Preview</span><h2>A plan for every kind of print shop.</h2><div class="miniPlans">${planList().map((p,i)=>link('/plans','<span>'+esc(planName(p))+'</span><b>'+money(planPrice(p,'monthly'))+'</b> / month','ink'+i)).join('')}</div>${link('/plans','Compare all plans '+icon('ArrowRight'),'dark')}</section>
 <section class="ownerSection faqDesk"><h2>Shop owner FAQ</h2><div>${faq.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')}</div></section>
 <section class="ownerLead endDesk"><div><h2>Make your print shop ready for what’s next.</h2><p>Connect your printers and give customers a simpler way to print.</p><div class="actions">${link('/register','Register your shop','dark')}${link('/contact','Talk to PrintFlix','outline')}</div></div><div class="pressMark" aria-hidden="true">${logoMark(140)}</div></section></div>`
}

function shopPlans(){
 const list=planList(),period=cycle.toLowerCase(),life=period==='lifetime'
 const day=data.publishedCatalog?.plans?.find(p=>p.id==='daypass')
 const caps=(p,k)=>p.entitlements['unlimited'+k]?'Unlimited':p.entitlements['max'+k]
 const feature=(p,f)=>p.entitlements.features.includes(f)
 const messages=p=>life||!p.entitlements.waMonthlyQuota?'Excluded':p.entitlements.waMonthlyQuota.toLocaleString('en-IN')+' / month'
 const names=['Single counter','Growing print shop','Multi-counter centre','High-volume centre']
 const rates=list.map(p=>planPrice(p,period))
 const fee=data.publishedPlans?.billingRules
 const compare=[['Windows computers',p=>caps(p,'Agents')],['Printers',p=>caps(p,'Printers')],['Staff accounts',p=>caps(p,'Employees')],['QR and web queue',p=>feature(p,'online_queue')],['Walk-in tracking',p=>feature(p,'walkin_tracking')],['Analytics and reports',p=>feature(p,'analytics_reports')],['Remote management',p=>feature(p,'remote_management')],['Automatic printing',p=>feature(p,'automation')],['Multi-printer routing',p=>feature(p,'smart_multi_printer')],['Staff roles',p=>feature(p,'team_staff')],['Push notifications',p=>feature(p,'push_notifications')],['WhatsApp messages (planned)',messages],['WhatsApp analytics',p=>!life&&feature(p,'whatsapp_analytics')],['Priority support',p=>feature(p,'priority_support')]]
 const display=v=>typeof v==='boolean'?v?'<b class="yesPlan">Included</b>':'—':esc(v)
 return `<div class="plans showroom planShop">
 <div class="planIntro"><span class="labelInk">Simple pricing for print businesses</span><h1>The right plan for the way you print.</h1>
 <p>Compare the cost for one shop, from a single printer to a busy print centre.</p>
 <div class="billSwitch">${['Monthly','Yearly','Lifetime'].map(c=>btn('cycle:'+c,tr(c),'plain','aria-pressed="'+(cycle===c)+'"')).join('')}</div>
 <small aria-live="polite">${life?'Proposed one-time licence · No recurring WhatsApp allowance':period==='yearly'?'Full yearly price · Savings compared with 12 monthly payments':'Monthly prices per shop'} · Billing is not active</small></div>
 <div class="planRow">${list.map((p,i)=>{
 const price=rates[i],base=planPrice(p,'monthly'),saving=12*base-price
 return `<article class="ink${i}"><h2>${esc(planName(p))}</h2><p>${names[i]}</p>
 <strong data-plan-amount="${price||''}">${price?money(price):'Unavailable'}</strong>
 <small>${life?'One time · Terms pending':period==='monthly'?'Per month':saving>0?'Per year · Save '+money(saving):'Per year'}</small>
 <dl>${[['PCs','Agents'],['Printers','Printers'],['Staff','Employees']].map(([l,k])=>'<div><dt>'+l+'</dt><dd>'+caps(p,k)+'</dd></div>').join('')}</dl>
 <span>${feature(p,'automation')?'Automation included':'QR queue & walk-ins'}</span>
 <span>WhatsApp preview · ${messages(p)}</span>${link('/register','Register shop '+icon('ArrowRight',16),'dark')}</article>`
 }).join('')}</div>
 <p class="pricingNote">Catalogue preview. Physical printing needs separate shop approval. WhatsApp, team access and other integrations depend on rollout. Registration does not start a paid subscription.</p>
 <section class="quoteTool"><div><h2>Price your setup</h2><p>Extra printer ${money(data.catalog.extraPrinter)} / month · Extra PC ${money(data.catalog.extraAgent)} / month on Cyan and Magenta.</p><small>Yellow and Key include unlimited devices at one location. Add-ons are priced monthly, separate from a lifetime licence.</small></div>
 <div><div class="two">${field('Printers','shopPrinters',1,'min="1" max="500" type="number" required')}${field('Windows PCs','shopPCs',1,'min="1" max="500" type="number" required')}</div><output aria-live="polite">${setupPrice(1,1)}</output></div></section>
 <section class="ownerSection"><h2>Full 4-Plan Comparison</h2><div class="compareScroll" tabindex="0" role="region" aria-label="Plan features"><table><thead><tr><th>Per location</th>${list.map(p=>'<th>'+esc(planName(p))+'</th>').join('')}</tr></thead><tbody>
 ${compare.map(([label,get])=>'<tr><th scope="row">'+label+'</th>'+list.map(p=>'<td>'+display(get(p))+'</td>').join('')+'</tr>').join('')}</tbody></table></div></section>
 <section class="ownerSection planTerms">
 <article><h3>Trial and Day Pass</h3><p>A 30-day trial is planned for monthly and annual plans with mandate consent. ${day?'Day Pass preview · '+money(planPrice(day,'day_pass'))+'. Device limits pending.':''}</p></article>
 <article><h3>Transaction charges</h3><p>${(fee?.merchantOfflineFeeBps??0)/100}% walk-in commission. Proposed online merchant fee ${(fee?.merchantOnlineFeeBps??400)/100}%. Online payments and settlements are pending verification and approval.</p></article>
 <article><h3>Member benefits</h3><p>Wholesale supplies and selected product discounts are planned. No discounts are included in these estimates.</p></article></section>
 <div class="actions">${link('/for-shops','Explore shop automation','outline')}${link('/contact','Talk to PrintFlix','dark')}</div></div>`
}
function setupPrice(printers,pcs){
 const period=cycle.toLowerCase()
 const choices=planList().map(p=>{
  const e=p.entitlements,base=planPrice(p,period)
  const extra=(e.unlimitedPrinters?0:Math.max(0,printers-e.maxPrinters))*data.catalog.extraPrinter+
   (e.unlimitedAgents?0:Math.max(0,pcs-e.maxAgents))*data.catalog.extraAgent
  return {name:planName(p),base,extra,total:base+extra*(period==='yearly'?12:1)}
 }).filter(p=>p.base)
 if(period==='lifetime')return choices.map(p=>esc(p.name)+' · '+money(p.base)+(p.extra?' + '+money(p.extra)+'/mo':'')).join('<br>')
 const best=choices.sort((a,b)=>a.total-b.total)[0]
 if(!best)return 'Pricing unavailable'
 return esc(best.name)+' · '+money(best.total)+(period==='yearly'?' / year':' / month')+'<small>Lowest estimated device cost · '+money(best.base)+' base + '+money(best.total-best.base)+' add-ons</small>'
}
document.addEventListener?.('input',event=>{
 const panel=event.target.closest?.('.timeTool,.quoteTool')
 if(!panel)return
 const fields=Array.from(panel.querySelectorAll('input')),out=panel.querySelector('output')
 if(fields.some(f=>!f.validity.valid)){out.textContent='Check the values above.';return}
 const [a,b,m,n]=fields.map(f=>Number(f.value))
 if(fields.length===2){out.innerHTML=setupPrice(a,b);return}
 const minutes=a*(m-n)
 out.textContent=Number(minutes.toFixed(1))+' min / day · '+(minutes*b/60).toFixed(1)+' hours / month'
})
