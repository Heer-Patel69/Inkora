const primary='https://printflix.in', upstream='https://printflix.pages.dev'
const pages={
 '/':['Find a nearby print shop in India','Compare A4 black and white and colour printing rates, check opening hours and choose a local print shop. At participating shops, upload a PDF and pay at pickup.'],
 '/for-shops':['Print shop software for QR orders and automatic printing in India','Accept PDF orders by QR code, manage the print queue and collect payment at pickup. Connect a compatible Windows printer for approved automatic printing.'],
 '/plans':['Print shop plans and pricing','Compare the ₹29 Day Pass and four PrintFlix plans for your print shop. Check printer and PC limits, automatic printing and planned WhatsApp message allowances.'],
 '/partners':['Refer local print shops to PrintFlix','Introduce print shop owners to PrintFlix, help them set up their counter and apply for the partner programme. Applications are reviewed before approval.'],
 '/download':['Download the PrintFlix Windows agent','Install the Windows agent on your shop PC, pair it from the owner dashboard and check your printer before accepting jobs.'],
 '/help':['How to print a PDF and collect your order','Choose a shop or scan its QR code. Check the price and available print options, submit your PDF and keep your private tracking link. Collect your pages when the shop confirms they are ready.'],
 '/about':['About PrintFlix','PrintFlix builds tools for independent print shops in India. Customers can compare local rates and shop owners can manage print requests and pickup.'],
 '/contact':['Contact PrintFlix support','Contact PrintFlix about shop setup, technical support, data deletion, grievances, supplier enquiries or distribution. Keep pickup codes and private documents out of enquiries.'],
 '/marketplace':['Wholesale stationery marketplace','PrintFlix is developing a wholesale supply service for printing paper, inks, toner and accessories. Ordering is not available yet.'],
 '/cookie-policy':['Cookie policy','Learn how PrintFlix uses cookies and local storage for sign-in, preferences and the order experience.']
}
for(const [key,value] of Object.entries(notices))pages['/'+key]=value
const aliases={'/shops':'/','/about/mission':'/about','/marketplace/paper':'/marketplace','/marketplace/ink':'/marketplace','/marketplace/supplies':'/marketplace'}

for(const [key,value] of Object.entries(noticeAliases))aliases['/'+key]='/'+value
const escHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const validShop=id=>/^[a-z0-9-]{1,90}$/.test(id)&&!/^shop-[a-f0-9]{32}$/.test(id)
async function directoryCards(env){
 const r=await env.PRINTFLIX.fetch(new Request(upstream+'/api/state',{method:'POST',headers:{Origin:upstream,'X-InkOra':'1','Content-Type':'application/json'},body:'{}'}))
 if(!r.ok)throw Error('Directory unavailable')
 return (await r.json()).shops.filter(s=>validShop(s.id))
}
function searchFile(p,shops){
 if(p==='/robots.txt'){
  const rules=['/api/','/v1/','/admin','/merchant','/orders','/track','/login','/register','/partner$','/qr','/updates/','/download/'].map(x=>'Disallow: '+x).join('\n')
  return new Response('User-agent: *\nUser-agent: OAI-SearchBot\nAllow: /\n'+rules+'\n\nSitemap: '+primary+'/sitemap.xml\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}})
 }
 const paths=new Set([...Object.keys(pages),...shops.map(s=>'/s/'+s.id)])
 return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...paths].map(path=>'<url><loc>'+primary+path+'</loc></url>').join('\n')+'\n</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public,max-age=300'}})
}
function publicHtml(html,path,shops){
 const shop=shops.find(s=>path==='/s/'+s.id)
 const [heading,answer]=shop?[shop.name+' · A4 printing',shop.address+' · '+shop.pin+'. A4 black and white ₹'+Number(shop.bw)/100+' and colour ₹'+Number(shop.color)/100+' per side. Check shop hours and pickup availability before visiting.']:pages[path]
 const title=heading+' | PrintFlix',desc=answer.length>165?answer.slice(0,158).replace(/\s+\S*$/,'')+'…':answer
 const url=primary+path
 const graph=[{'@type':'Organization','@id':primary+'/#org',name:'PrintFlix',url:primary+'/',logo:primary+'/logo.svg'},
 {'@type':'WebSite','@id':primary+'/#site',url:primary+'/',name:'PrintFlix',publisher:{'@id':primary+'/#org'}},
 {'@type':path==='/contact'?'ContactPage':path==='/about'?'AboutPage':'WebPage',url,name:title,description:desc,isPartOf:{'@id':primary+'/#site'}}]
 if(shop)graph.push({'@type':'LocalBusiness',name:shop.name,url,address:{'@type':'PostalAddress',streetAddress:shop.address,postalCode:String(shop.pin),addressCountry:'IN'}})
 let questions=''
 if(path==='/help'){
  Object.assign(graph[2],{'@type':'FAQPage',mainEntity:hostedFaq.map(([name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))})
  questions=hostedFaq.map(([q,a])=>'<h2>'+escHtml(q)+'</h2><p>'+escHtml(a)+'</p>').join('')
 }
 const meta='<link rel="canonical" href="'+url+'"><meta property="og:image" content="https://printflix.in/printflix-share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta property="og:type" content="website"><meta property="og:url" content="'+url+'"><meta property="og:title" content="'+escHtml(title)+'"><meta property="og:description" content="'+escHtml(desc)+'"><script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')+'</script>'
 const links=Object.entries(pages).filter(([k])=>k!==path).map(([k,[label]])=>'<a href="'+k+'">'+escHtml(label)+'</a>')
 if(path==='/')for(const s of shops)links.unshift('<a href="/s/'+s.id+'">'+escHtml(s.name+' · '+s.pin)+'</a>')
 const intro='<article class="searchIntro"><h1>'+escHtml(heading)+'</h1><p>'+escHtml(answer)+'</p>'+questions+'<nav aria-label="Explore PrintFlix">'+links.join('')+'</nav></article>'
 return html.replace(/<title>.*?<\/title>/,()=>'<title>'+escHtml(title)+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+escHtml(desc)+'">'+meta).replace('</main>',()=>intro+'</main>')
}
