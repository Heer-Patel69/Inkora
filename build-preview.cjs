// Export only a newly seeded demo database, never the operator's local data.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'inkora-preview-'))
Object.assign(process.env,{INKORA_DATA:temp,PORT:'4876',NODE_TEST_CONTEXT:'preview'})
const {server,db}=require('./server')
server.once('listening',async()=>{
 try{
 const base='http://127.0.0.1:4876'
 let cookie=''
 async function api(action,body={}){
 const r=await fetch(base+'/api/'+action,{method:'POST',headers:{cookie,'X-InkOra':'1'},body:JSON.stringify(body)})
 if(!r.ok)throw Error(action)
 if(r.headers.has('set-cookie'))cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 return r.json()
 }
 const demo=await api('state')
 const login='campus@demo.local'
 await api('verify',{login,code:(await api('otp',{login})).code})
 const owner=await api('state')
 for(const k of ['shop','agent','shopRole','entitlements'])demo[k]=owner[k]
 if(!demo.shop||demo.admin||demo.orders.length||demo.queue.length)throw Error('Unexpected fixture')
 fs.mkdirSync('preview',{recursive:true})
 for(const file of ['jsqr.js','jsqr-license.txt','logo.svg','press.svg','printer.webp','style.css','app.js'])fs.copyFileSync('public/'+file,'preview/'+file)
 fs.copyFileSync('agent/PrintFlixSetup.exe','preview/PrintFlixSetup.exe')
 fs.writeFileSync('preview/app.js',fs.readFileSync('public/app.js','utf8').replaceAll('/download/PrintFlixSetup.exe','/PrintFlixSetup.exe'))
 fs.writeFileSync('preview/icons.js',await (await fetch(base+'/icons.js')).text())
 fs.writeFileSync('preview/demo.js','window.inkPreview='+JSON.stringify(demo)+'\n'+fs.readFileSync('preview-client.js','utf8'))
 const html=fs.readFileSync('public/index.html','utf8').replace('<script src="/app.js"','<script src="/demo.js" defer></script><script src="/app.js"').replace('<body>','<body><div style="background:#101827;color:white;text-align:center;padding:9px;font:500 14px system-ui">PrintFlix demo · Sample shops only · Uploads, payments and printing are off &nbsp; <a style="color:#74eaff;text-decoration:underline" href="/PrintFlixSetup.exe" download>Windows setup · unsigned pilot</a></div>')
 const legacyLegal = ['commission-payout','faqs','fulfilment','refunds','shop-guide','subscription'].map(slug=>'legal/'+slug)
 for(const route of [...legacyLegal,'','shops','plans','partners','help','legal','terms','privacy','refund-policy','shipping-delivery','payment-policy','acceptable-use','shop-agreement','subscription-policy','partner-agreement','data-retention','about','contact','grievance','cookie-policy','orders','merchant','login','login/owner','login/register','partner','login/employee','download',...Array.from(fs.readFileSync('src/legal.js','utf8').matchAll(/slug:\s*'([^']+)'/g),m=>'legal/'+m[1]),...demo.shops.flatMap(s=>['s/'+s.id,'shop/'+s.id])]){
 fs.mkdirSync('preview/'+route,{recursive:true})
 fs.writeFileSync('preview/'+route+'/index.html',html)
 }
 }finally{server.close();db.close();fs.rmSync(temp,{recursive:true,force:true})}
})
