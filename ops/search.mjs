const upstream='https://printflix.pages.dev'
const {primary,pages,aliases,validShop,escHtml}=pfSearch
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
 const {heading,answer,title,desc,tags}=pfSearch.metadata(path,shop)
 const questions=path==='/help'?hostedFaq.map(([q,a])=>'<h2>'+escHtml(q)+'</h2><p>'+escHtml(a)+'</p>').join(''):''
 const links=Object.entries(pages).filter(([k])=>k!==path).map(([k,[label]])=>'<a href="'+k+'">'+escHtml(label)+'</a>')
 if(path==='/')for(const s of shops)links.unshift('<a href="/s/'+s.id+'">'+escHtml(s.name+' · '+s.pin)+'</a>')
 const article=path===pfSearch.costPath?pfSearch.calculator(shops):'<h1>'+escHtml(heading)+'</h1><p>'+escHtml(answer)+'</p>'+questions
 const body=shop?'<section data-public-shop="'+shop.id+'">'+article+'</section>':article
 const intro='<article class="wrap">'+body+'<nav aria-label="Explore PrintFlix">'+links.join(' · ')+'</nav></article>'
 return html.replace(/<title>.*?<\/title>/,()=>'<title>'+escHtml(title)+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+escHtml(desc)+'">'+tags).replace('</main>',()=>intro+'</main>')
}
