const pfSearch=(()=>{
const primary='https://printflix.in'
const pages={
 '/':['Find a print shop near you for A4 and PDF printing','Search by area or PIN code, compare black and white and colour rates, upload your PDF and pay at pickup at participating print shops in India.'],
 '/printing-cost-calculator':['A4 printing cost calculator for India','Estimate the cost of black and white and colour A4 prints using each shop’s listed rates. Enter pages and copies to compare totals in rupees before uploading.'],
 '/for-shops':['Print shop software for QR orders and automatic printing','Accept QR orders, set Pay at Shop approval rules and send approved jobs to an enrolled Windows printer. Track sales and pickup from the shop dashboard.'],
 '/plans':['Print shop software plans and pricing','Compare planned PrintFlix plans by monthly price, printer limits and connected Windows computers. Check current availability before choosing a plan.'],
 '/partners':['Refer local print shops to PrintFlix','Introduce print shop owners to PrintFlix, help them set up their counter and apply for the partner programme. Applications are reviewed before approval.'],
 '/download':['Download the PrintFlix Windows agent','Install the Windows agent on your shop PC, pair it from the owner dashboard and check your printer before accepting jobs.'],
 '/help':['How to print a PDF from your phone and collect it','Scan the shop QR code, choose pages and copies, check the price and track your prints. Learn when to pay and what to show at pickup.'],
 '/about':['About PrintFlix','PrintFlix builds tools for independent print shops in India. Customers can compare local rates and shop owners can manage print requests and pickup.'],
 '/contact':['Contact PrintFlix support','Contact PrintFlix about shop setup, technical support, data deletion, grievances, supplier enquiries or distribution. Keep pickup codes and private documents out of enquiries.'],
 '/marketplace':['Wholesale stationery marketplace','PrintFlix is developing a wholesale supply service for printing paper, inks, toner and accessories. Ordering is not available yet.'],
 '/cookie-policy':['Cookie policy','Learn how PrintFlix uses cookies and local storage for sign-in, preferences and the order experience.']
}
for(const [key,value] of Object.entries(publicNotices))pages['/'+key]=value
const aliases={'/shops':'/','/about/mission':'/about','/marketplace/paper':'/marketplace','/marketplace/ink':'/marketplace','/marketplace/supplies':'/marketplace'}

for(const [key,value] of Object.entries(noticeAliases))aliases['/'+key]='/'+value
const escHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const validShop=id=>typeof id==='string'&&/^[a-z0-9-]{1,90}$/.test(id)&&!/^shop-[a-f0-9]{32}$/.test(id)
const costPath='/printing-cost-calculator'
const rated=s=>validShop(s.id)&&[s.bw,s.color].every(v=>Number.isSafeInteger(v)&&v>0)
const rupees=v=>'₹'+(v/100).toLocaleString('en-IN',{maximumFractionDigits:2})
const short=(v,n)=>v.length<=n?v:v.slice(0,n-1).replace(/\s+\S*$/,'')+'…'
function metadata(path,shop){
 let [heading,answer]=pages[path]||[]
 let place
 if(shop){
  const parts=String(shop.address).split(',').map(x=>x.trim()).filter(Boolean)
  place=parts.length>=3?parts.at(-2):String(shop.pin)
  heading=shop.name+' · A4 printing in '+place
  answer=shop.address+' · '+shop.pin+'. '+(rated(shop)?'A4 black and white '+rupees(shop.bw)+', colour '+rupees(shop.color)+' per printed side. ':'')+'Check hours and print options before pickup.'
 }
 if(!heading)return null
 const title=short(heading,69)+' | PrintFlix',desc=short(answer,160),url=primary+path
 const page={'@type':path==='/contact'?'ContactPage':path==='/about'?'AboutPage':'WebPage','@id':url+'#page',url,name:title,description:desc,isPartOf:{'@id':primary+'/#site'}}
 const graph=[{'@type':'Organization','@id':primary+'/#org',name:'PrintFlix',url:primary+'/',logo:primary+'/logo.svg'},
  {'@type':'WebSite','@id':primary+'/#site',url:primary+'/',name:'PrintFlix',publisher:{'@id':primary+'/#org'}},page]
 if(path!=='/'){
  page.breadcrumb={'@id':url+'#trail'}
  graph.push({'@type':'BreadcrumbList',...page.breadcrumb,itemListElement:[
   {'@type':'ListItem',position:1,name:'PrintFlix',item:primary+'/'},
   {'@type':'ListItem',position:2,name:shop?shop.name:heading,item:url}
  ]})
 }
 if(shop){
  page.mainEntity={'@id':url+'#shop'}
  const address={'@type':'PostalAddress',streetAddress:shop.address,postalCode:String(shop.pin),addressCountry:'IN'}
  if(place!==String(shop.pin))address.addressLocality=place
  graph.push({'@type':'LocalBusiness',...page.mainEntity,name:shop.name,url,address})
 }
 if(path==='/help')Object.assign(page,{'@type':'FAQPage',mainEntity:hostedFaq.map(([name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))})
 const json=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')
 const tags='<link data-pf-meta rel="canonical" href="'+url+'">'+[['og:type','website'],['og:site_name','PrintFlix'],['og:url',url],['og:title',title],['og:description',desc]].map(([key,value])=>'<meta data-pf-meta property="'+key+'" content="'+escHtml(value)+'">').join('')+'<script data-pf-meta type="application/ld+json">'+json+'</script>'
 return {heading,answer,title,desc,tags}
}
// The rendered app and first HTTP response use the same public data. Do not
// carry a shop title, canonical or structured data into a private route.
function refresh(path,shop){
 if(!document.head?.querySelectorAll)return
 const key=shop&&validShop(shop.id)?'/s/'+shop.id:aliases[path]||path
 if(!shop&&/^\/(s|shop)\//.test(path)&&document.head.querySelector('link[rel=canonical]')?.href===primary+path.replace(/^\/shop\//,'/s/').replace(/\/$/,'')){
  document.title=document.head.querySelector('[property="og:title"]')?.content||document.title
  return
 }
 const meta=Object.hasOwn(pages,key)||shop&&validShop(shop.id)?metadata(key,shop):null
 for(const node of document.head.querySelectorAll('[data-pf-meta]'))node.remove()
 const description=document.head.querySelector('meta[name="description"]')
 if(description)description.content=meta?.desc||''
 if(meta){document.title=meta.title;document.head.insertAdjacentHTML('beforeend',meta.tags)}
}
function estimates(list,bw,colour,copies){
 if(![bw,colour,copies].every(Number.isInteger)||bw<0||colour<0||bw+colour<1||bw>10000||colour>10000||copies<1||copies>20)return '<p>Enter at least one page and 1 to 20 copies. Use whole numbers.</p>'
 const available=list.filter(rated)
 if(!available.length)return '<p>No published rates are available right now. Check the shop directory before ordering.</p>'
 const sides=(bw+colour)*copies
 return available.map(s=>{
  const total=(s.bw*bw+s.color*colour)*copies
  const limits=s.ordering||{}
  const note=bw+colour>100||sides>limits.maxPages||total>limits.maxPaise?'Above the limit for one group.':limits.payAtShop?'Check the final price at the shop page.':'Check availability before ordering.'
  return '<article><div><h3><a href="/s/'+s.id+'">'+escHtml(s.name)+'</a></h3><p>'+escHtml(s.address)+' · '+escHtml(s.pin)+'</p><p>Black &amp; white '+rupees(s.bw)+' · Colour '+rupees(s.color)+' per side</p></div><div><strong>'+rupees(total)+'</strong><small>'+sides+' printed '+(sides===1?'side':'s')+' · '+note+'</small></div></article>'
 }).join('')
}
function calculator(list){
 return '<section class="pfCost"><a href="/#near">← Find a print shop</a><h1>'+pages[costPath][0]+'</h1><p>Enter the number of pages of each type in one copy. See estimated totals at shops with published prices. No file upload is needed.</p>'+
 '<div class="pfNumbers">'+[['Black & white pages',10,0,10000],['Colour pages',0,0,10000],['Copies',1,1,20]].map(([label,value,min,max])=>'<label>'+label+'<input type="number" inputmode="numeric" step="1" min="'+min+'" max="'+max+'" value="'+value+'"></label>').join('')+'</div>'+
 '<h2>Estimated printing cost</h2><div id="pfTotals" aria-live="polite">'+estimates(list,10,0,1)+'</div>'+
 '<h2>How is the price calculated?</h2><p>Multiply the black and white pages by the shop’s black and white rate. Add the colour pages at the colour rate, then multiply the total by the number of copies.</p><p>Double-sided printing uses both sides of a sheet. A 10-page PDF printed double-sided uses 5 sheets and is billed for 10 printed sides. An estimate does not reserve a printer or create an order.</p><a href="/help">How to upload a PDF and collect your prints →</a></section>'
}
function updateTotals(list){
 const el=document.querySelector('.pfNumbers')
 if(!el)return
 const fields=[...el.querySelectorAll('input')]
 document.querySelector('#pfTotals').innerHTML=estimates(list,...fields.map(f=>f.valueAsNumber))
}
return {primary,pages,aliases,validShop,escHtml,metadata,refresh,calculator,estimates,updateTotals,costPath}
})()
