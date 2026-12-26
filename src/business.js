// Public business identity and current service notices. Review drafts live separately.
const BUSINESS=Object.freeze({name:'PrintFlix',founder:'Heer Dipakkumar',domain:'printflix.in',address:'F-402, Vihaan Nirvana, On Surya Road, Sargasan, Gandhinagar, Gujarat – 382421, India',phone:'+91 9537442568',tel:'+919537442568',email:'printflix1036@gmail.com'})
const enquiries=['Merchant onboarding','Supplier','Distribution','Payment and refund','Technical support','Grievance','Data deletion','General']
const publicNotices={
 'cookie-policy':['Cookie policy','Necessary storage supports sign-in. Allow preferences to remember language, saved shops and print settings on this device.'],
 terms:['Terms & conditions','PrintFlix currently provides a pilot directory, shop management and Windows agent connection. Eligible shops can accept manual Pay at Shop requests. Online payments, paid subscriptions and wholesale sales are paused. Shop prices and availability are set by the shop. This page describes the current service; the full contractual terms are under review. PrintFlix charges 0% platform commission on printing orders. Online payments may attract payment gateway processing fees and applicable taxes. These charges are not PrintFlix commission.'],
 privacy:['Privacy policy','Shop registration uses email and password through Supabase Auth. Published shop names, rates, addresses and chosen map pins appear in the directory. Enquiries collect name, email, topic, message and consent for response and review. Counter requests record print preferences, prices and status. Owners can log walk-in amounts and payment methods. Cookie preferences control optional browser storage. Selected pages are converted to print copies in private Cloudflare R2. Shop access ends on confirmation, cancellation or expiry and within 24 hours. Cleanup retries and a 48-hour lifecycle rule cover remaining copies. Owners must delete any local downloads. We do not collect banking, UPI PIN, card or subscription mandate details on the hosted pilot. Hosting providers include Cloudflare, Render, Supabase and Brevo for email. Contact us to request access, correction or deletion.'],
 'refund-policy':['Refund & cancellation policy','Online payments are paused. Cancel an unpaid counter request using its private tracking code. Contact the shop about cash already paid. If you have an existing payment issue, contact support with the order and payment reference. When online payments are enabled, order-specific cancellation eligibility, failed or partial prints, duplicate charges, refund timelines and original-method refunds will be disclosed before checkout. PrintFlix charges 0% platform commission on printing orders. Online payments may attract payment gateway processing fees and applicable taxes. These charges are not PrintFlix commission.'],
 'shipping-policy':['Shipping & delivery policy','The hosted pilot does not currently sell or ship physical products. For Pay at Shop, upload selected pages or bring your file to the shop and collect the prints there. When available, the selected shop or supplier, pickup location, delivery charge, serviceable location and estimated fulfilment time will be shown before payment.'],
 'printing-policy':['Printing policy','Participating shops can accept print requests and use a paired Windows PC for automatic printing. Availability depends on the shop and connected printers. Pay at the counter. PrintFlix charges 0% platform commission on printing orders. Online payments may attract payment gateway processing fees and applicable taxes. These charges are not PrintFlix commission.'],
 'subscription-policy':['Subscription policy','One 30-day trial per eligible verified shop starts only on explicit activation. No card, UPI mandate, upfront payment or automatic debit at expiry. Renewal is manual and currently unavailable. Accepted jobs and historical records are preserved. See Plans for list prices. Taxes and future billing terms require approval.'],
 'merchant-agreement':['Merchant agreement','Shop owners may register, manage their listing, control published rates and pair compatible Windows PCs in the pilot. Shop owners are responsible for accurate listings. Payment processing, settlement and paid subscription obligations require a reviewed merchant agreement and explicit consent before activation.'],
 'settlement-policy':['Settlement policy','Automated vendor settlements, partner payouts and Cashfree Easy Split are pending approval and implementation. Before activation, merchants will be informed of verification requirements, settlement schedule, platform fees, taxes, adjustments and refund reconciliation. No weekly or instant settlement is guaranteed. PrintFlix charges 0% platform commission on printing orders. Online payments may attract payment gateway processing fees and applicable taxes. These charges are not PrintFlix commission.'],
 'partner-terms':['Partner terms','Partner applications are available subject to review. Commission examples are indicative of the planned programme. No paid conversion, payout or earning is guaranteed while financial features are paused. Distribution enquiries are welcome.'],
 grievance:['Grievance redressal','Submit an enquiry using the Grievance category or contact the business directly. Include the relevant reference and a concise description. Do not share passwords, OTPs, full bank details or customer documents. Complaints can be reviewed through the restricted administrative inbox. Statutory remedies remain available.'],
 'data-deletion':['Data deletion policy','Use the Data deletion category to request removal of your personal data. We may need to verify your identity. Data required for legitimate security, dispute or legal recordkeeping may need to be retained. After confirmation, cancellation or expiry, shop access to print copies ends. Cleanup retries cover any copies still awaiting removal.'],
 'acceptable-use':['Acceptable use','Use PrintFlix lawfully, respect copyright and privacy, provide accurate shop information and do not attempt unauthorized access, spam, interference or upload illegal material. Report security or abuse concerns through Contact Us.'],
 security:['Security','Hosted sign-in uses Supabase Auth over HTTPS. Database policies restrict shop access by tenant and administrative requests require verified staff access. Payment credentials must remain in backend secrets. Selected print pages are stored in private storage. Card payments and online checkout remain paused.'],
 'wholesale-policy':['Wholesale marketplace policy','The marketplace is coming soon. No wholesale payments, orders or shipping commitments are accepted. Before launch, each listing will disclose product price, applicable taxes, minimum order quantity, quantity, supplier, delivery charge, estimated delivery, returns, replacement and cancellation rules.']
}
const noticeAliases={'shipping-delivery':'shipping-policy','shop-agreement':'merchant-agreement','partner-agreement':'partner-terms','data-retention':'data-deletion','payment-policy':'settlement-policy'}
function businessIdentity(){
 return '<div class="pfIdentity"><strong>PrintFlix</strong><p>Founded by '+esc(BUSINESS.founder)+'</p><address>'+esc(BUSINESS.address)+'</address><p><a href="tel:'+BUSINESS.tel+'">'+BUSINESS.phone+'</a> · <a href="mailto:'+BUSINESS.email+'">'+BUSINESS.email+'</a></p><p>Website · '+BUSINESS.domain+' · India · INR (₹)</p></div>'
}
function businessFooter(){
 const sections=[
 ['Product',['/for-shops','Printing automation'],['/for-shops','QR ordering'],['/merchant','Shop management'],['/for-shops','Features'],['/plans','Pricing'],['/help','How it works']],
 ['Marketplace',['/marketplace','Wholesale marketplace'],['/marketplace/paper','Printing paper'],['/marketplace/ink','Ink & toner'],['/marketplace/supplies','Printing supplies'],['/contact/supplier','Become a supplier']],
 ['Business',['/register','Become a merchant'],['/partners','Partner programme'],['/contact/distribution','Distribution partners'],['/login/owner','Merchant login'],['/partner/login','Partner sign in']],
 ['Company',['/about','About us'],['/contact','Contact us'],['/about/mission','Our mission'],['/help','Help centre']],
 ['Legal',...Object.entries(publicNotices).map(([k,v])=>['/'+k,v[0]])]]
 return '<div class="wrap inkFooter pfBusinessFooter"><div class="pfFootIdentity">'+businessIdentity()+'<div class="actions">'+link('/register','Become a merchant','dark')+link('/contact','Get in touch','outline')+'</div></div><div class="pfFootGrid">'+sections.map(([title,...links])=>'<section><h4>'+title+'</h4>'+links.map(([url,label])=>link(url,label)).join('')+'</section>').join('')+'</div><div class="footerMeta"><small>© '+new Date().getFullYear()+' PrintFlix. All rights reserved.</small><small>Current pilot · Online payments and wholesale checkout paused</small></div><div class="footerWordmark" aria-hidden="true">PrintFlix</div></div>'
}
function businessPage(route,id){
 const k=noticeAliases[route]||route
 if(route==='about'){
  main.innerHTML=`<div class="pfAbout">
   <section class="pfCover">
    <div><span class="pfKicker"><i></i> About PrintFlix</span>
     <h1>Building the future of <em>printing</em> and stationery.</h1>
     <p>We build tools for independent print shops across India, from managing the counter to sourcing supplies.</p>
     <div class="actions">${link('/register','Become a merchant '+icon('ArrowRight',17),'dark')}${link('/contact/distribution','Become a distribution partner','outline')}</div>
    </div>
    <div class="pfArt"><img src="/press.svg" alt="PrintFlix printer with a colour print"></div>
   </section>
   <section class="pfWho"><div><span class="pfKicker"><i></i> Who we are</span><h2>Built for the local print shop.</h2></div><p>At a busy counter, one person might be checking a file, quoting a price and counting the last ream of paper. PrintFlix brings those everyday tasks into one place, so shop owners have more time for customers.</p></section>
   <div class="pfAboutCards">
    <article class="pfGsapItem"><div>${icon('Printer',27)}</div><h3>Printing automation</h3><p>Publish your shop, set rates, share a QR code and monitor connected PCs. Track receipts and walk-ins. Document uploads, automatic printer routing and online settlements are in development.</p>${link('/for-shops','Explore our platform '+icon('ArrowRight',17),'pfTextLink')}</article>
    <article class="pfGsapItem" data-stagger="1"><div>${icon('Package',27)}</div><h3>Wholesale marketplace</h3><p>We’re building a supplier network for paper, ink, toner, stationery and accessories. Shops will be able to compare bulk options. Wholesale ordering is coming soon.</p>${link('/marketplace','Explore marketplace '+icon('ArrowRight',17),'pfTextLink')}</article>
   </div>
   <section class="pfMission" id="mission">
    <h2>Our mission</h2><p>Make printing easier to run and supplies easier to source for independent shops across India.</p>
    <div>${[['Settings','Automate everyday work','Set rates once and share them with customers.'],['Package','Source supplies smarter','Compare bulk options as they become available.'],['Clock','Serve customers faster','Keep counter requests and pickups organised.'],['ChartNoAxesCombined','Grow with technology','Track inventory and recorded cash in one dashboard.']].map(([ic,h,d],i)=>'<article class="pfGsapItem" data-stagger="'+i+'">'+icon(ic,26)+'<h3>'+h+'</h3><p>'+d+'</p></article>').join('')}</div>
   </section>
   <section class="pfFounder">${logoMark(84)}<div><small>Our founder</small><h2>${esc(BUSINESS.founder)}</h2><p>Heer founded PrintFlix to help local print shops manage daily operations and connect with suppliers.</p></div>${link('/contact','Contact us '+icon('ArrowRight',17),'dark')}</section>
   </div>`
  setupGsapMotion()
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{motionLayout();if(id==='mission')$('#mission')?.scrollIntoView({block:'start'})})
  return true
 }
 if(route==='marketplace'){
  main.innerHTML='<section class="pfBizHero"><div><small>PRINTFLIX MARKETPLACE · COMING SOON</small><h1>Everything your print shop needs.</h1><p>We are developing bulk procurement for printing paper, inks, toner, supplies and accessories. Orders and payments are currently unavailable.</p><div class="actions">'+link('/contact/supplier','Become a supplier','dark')+link('/contact/distribution','Distribution enquiries','outline')+'</div></div><img src="/press.svg" alt="Printing supplies illustration"></section><section class="pfBizCards">'+[['paper','Printing paper','A4 and other sizes'],['ink','Ink & toner','Cartridges, toner powder and ink'],['supplies','Printing supplies','Consumables, stationery and accessories']].map(([i,h,d])=>'<article><h2>'+h+'</h2><p>'+d+'</p><small>Coming soon</small></article>').join('')+'</section><p>'+link('/wholesale-policy','Marketplace policy')+'</p>'
  main.insertAdjacentHTML('beforeend','<div id="liveCatalog"></div>')
  loadPublishedItems()
  return true
 }
 if(route==='contact'){
  const preset=({supplier:'Supplier',distribution:'Distribution',grievance:'Grievance',deletion:'Data deletion'})[id]||'General'
  const fields=field('Your name','name','','required maxlength="80" minlength="2" autocomplete="name"')+field('Email','email','','type="email" required maxlength="120" autocomplete="email"')+'<label>Enquiry type<select name="category">'+enquiries.map(t=>'<option '+(t===preset?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Message<textarea name="message" required minlength="10" maxlength="1500" rows="5" placeholder="Tell us how we can help. Do not include passwords, OTPs, bank details or private documents."></textarea></label><div class="pfTrap" aria-hidden="true"><label>Leave empty<input name="website" tabindex="-1" autocomplete="off"></label></div><label class="check"><input type="checkbox" name="consent" required value="yes"> I agree that PrintFlix may use these details to review and respond to my enquiry.</label><small>'+link('/privacy','Privacy policy')+'</small>'
  main.innerHTML='<section class="pfContact"><div><h1>Contact PrintFlix</h1><p>For merchants, suppliers, distribution partners and customer support.</p>'+businessIdentity()+'</div>'+box('Send an enquiry',data.cloud?form('businessContact',fields,'Submit enquiry'):'<p>Contact us using the email or phone shown.</p>')+'</section>'
  return true
 }
 if(publicNotices[k]){
  const [title,body]=publicNotices[k]
  main.innerHTML=policyRail(k)+policyDocument(k,title,body)+'</div>'
  const current=$('.policyHub [aria-current]')
  if(current?.parentElement){
   const nav=current.parentElement
   nav.scrollLeft=current.offsetLeft-nav.offsetLeft-12
   nav.parentElement.scrollTop=Math.max(0,current.offsetTop-72)
  }
  return true
 }
 return false
}
async function submitBusiness(b,f){
 await api('businessContact',b)
 if(f.isConnected)f.outerHTML='<p role="status" class="pfSuccess">Your enquiry has been received for review. Thank you for contacting PrintFlix.</p>'
}
function compliancePanel(v){
 const topics=['Business identity','Footer and contact details','Legal policy','Subscription plans and trial','Coupon and grace period','Refund settings','Payment feature switch','Merchant and customer consent']
 return box('Business & compliance settings','<p>Public identity and current pilot notices are versioned in source. Save proposed edits for review; this does not publish a policy, alter a mandate or enable payments.</p>'+businessIdentity()+form('staffDraft','<label>Draft topic<select name="subject">'+topics.map(t=>'<option>'+t+'</option>').join('')+'</select></label><label>Proposal<textarea name="body" rows="5" required maxlength="8000"></textarea></label>'+field('Proposed effective date','effective','','type="date"') ,'Save draft')+'<h3>Review history</h3>'+v.history.map(h=>'<details><summary>'+esc(h.kind)+' · '+esc(h.subject)+' · '+esc(h.created_at)+'</summary><p style="white-space:pre-wrap">'+esc(h.body)+'</p><small>'+esc(h.proposed_effective_date||'Effective date pending')+'</small></details>').join('')+'<h3>Payment switches</h3><p>Online checkout · Disabled<br>Easy Split · Not approved<br>Subscriptions · Disabled<br>Payouts · Not approved<br>Wholesale checkout · Disabled</p>')+
 box('Enquiries, grievances and deletion requests',v.requests.map(r=>'<article class="panel stack"><b>'+esc(r.category)+' · '+esc(r.status)+'</b><span>'+esc(r.name)+' · '+esc(r.email)+'</span><p style="white-space:pre-wrap">'+esc(r.message)+'</p><small>'+esc(r.created_at)+' · Consent '+esc(r.consent_version)+'</small><div class="actions">'+btn('contactReview:'+r.id+':In review','In review','outline')+btn('contactReview:'+r.id+':Closed','Close request','outline')+'</div></article>').join('')||'No requests yet.')
}
