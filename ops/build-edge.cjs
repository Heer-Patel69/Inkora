const fs=require('node:fs'),{execFileSync}=require('node:child_process'),{gzipSync}=require('node:zlib'),icons=require('lucide')
const app=fs.readFileSync('public/app.js','utf8')
const release=require('./windows.json')
require('./verify-release.cjs')(release,fs.readFileSync('agent/PrintFlixSetup.exe'))
if(!app.includes('PrintFlix for Windows · v'+release.version+"'"))throw Error('Rebuild the web app for the signed Windows release')
const {catalog:rates,publishedCatalog}=require('./plan-catalog.cjs')
const catalog=JSON.stringify(rates),initialPlans=publishedCatalog.plans
const boot='window.pfBoot='+JSON.stringify({catalog:rates,publishedCatalog})+';'
const svg=Object.fromEntries(Object.entries(icons).filter(([k,v])=>Array.isArray(v)&&app.includes("'"+k+"'")))
const contents={'/gsap.min.js':fs.readFileSync(require.resolve('gsap/dist/gsap.min.js')),'/updates/windows.json':fs.readFileSync('ops/windows.json','utf8'),'/icons.js':'window.icons='+JSON.stringify(svg)+';'+boot}
contents['/v1/agents/update-manifest']=contents['/updates/windows.json']
for(const ext of ['html','css','js'])contents['/hq.'+ext]=fs.readFileSync('src/hq.'+ext,'utf8')
const verification=fs.readFileSync('src/verification.js','utf8')+'\n'
contents['/recover.js']=verification+fs.readFileSync('src/recover.js','utf8')
contents['/hq.js']=verification+contents['/hq.js']
contents['/hq.js']+='\n'+fs.readFileSync('src/hq-reports.js','utf8')+'\nstartHQ()'
contents['/counter-setup.mp4']=fs.readFileSync('public/counter-setup.mp4')
for(const name of ['index.html','app.js','style.css','jsqr.js','logo.svg','press.svg','printer.webp','referral.svg','push-sw.js']){
 contents['/'+name]=fs.readFileSync('public/'+name,name==='printer.webp'?null:'utf8')
}
if(process.env.PF_RETAIL==='yes'){
 for(const path of ['/app.js','/hq.js'])contents[path]=contents[path].replace('const pfRetailEnabled=false','const pfRetailEnabled=true')
}
if(process.env.PF_CONTACT_EMAIL==='yes')contents['/app.js']=contents['/app.js'].replace('const pfContactEnabled=false','const pfContactEnabled=true')
if(process.env.PF_RECOVERY==='yes'){
 for(const path of ['/app.js','/hq.js'])contents[path]=contents[path].replace('const pfRecoveryLinkEnabled=false','const pfRecoveryLinkEnabled=true')
}
for(const name of ['favicon.ico','icon-48.png','icon-96.png','icon-180.png','icon-192.png','icon-512.png','printflix-share.png'])contents['/'+name]=fs.readFileSync('public/'+name)
contents['/manifest.webmanifest']=fs.readFileSync('public/manifest.webmanifest','utf8')
// Install the pinned browser renderer with npm install --prefix ops/pdf-preview --omit=optional --ignore-scripts
const pdfRoot=require('node:path').dirname(require.resolve('pdfjs-dist/package.json',{paths:[__dirname+'/pdf-preview']}))
for(const name of ['pdf.min.mjs','pdf.worker.min.mjs'])contents['/'+name]=fs.readFileSync(pdfRoot+'/build/'+name)
contents['/pdfjs-license.txt']=fs.readFileSync(pdfRoot+'/LICENSE')
contents['/scan-pdf.mjs']=fs.readFileSync(require.resolve('pdf-lib/dist/pdf-lib.esm.min.js'))
contents['/scan-pdf-license.txt']=fs.readFileSync(require('node:path').join(require('node:path').dirname(require.resolve('pdf-lib/package.json')),'LICENSE.md'))
// A custom domain may cache script and stylesheet paths across deployments.
// Give the HTML content-specific URLs while retaining old paths for open tabs.
const aliasesByPath={}
for(const path of ['/app.js','/icons.js','/style.css']){
 const hash=require('node:crypto').createHash('sha256').update(contents[path]).digest('hex').slice(0,16)
 const name='/static/'+hash+path
 contents['/index.html']=contents['/index.html'].replace('"'+path+'"','"'+name+'"')
 aliasesByPath[name]=path
}
const packed=Object.fromEntries(Object.entries(contents).map(([k,v])=>[k,gzipSync(v,{level:9}).toString('base64')]))
const businessSrc=fs.readFileSync('src/business.js','utf8')
const businessIdentitySrc=businessSrc.split('const BUSINESS=Object.freeze(')[1].split(')\n')[0].split(')\r\n')[0]
const notices=businessSrc.split('const publicNotices=')[1].split('function businessIdentity')[0]
function realModTime(files){
 let latest=0
 for(const file of files){
  if(!fs.existsSync(file))continue
  let ms=0
  try{
   const dirty=execFileSync('git',['status','--porcelain','--',file],{encoding:'utf8'}).trim()
   if(!dirty){
    const iso=execFileSync('git',['log','-1','--format=%cI','--',file],{encoding:'utf8'}).trim()
    if(iso)ms=Date.parse(iso)
   }
  }catch{}
  if(!ms||Number.isNaN(ms))ms=fs.statSync(file).mtimeMs
  if(ms>latest)latest=ms
 }
 return latest?new Date(latest).toISOString().replace(/\.\d{3}Z$/,'Z'):''
}
const noticeKeys=Object.keys(new Function('const publicNotices='+notices+'\nreturn publicNotices')())
const pageLastMod={
 '/for-shops':realModTime(['src/showroom.js','src/hosted.js','ops/search.mjs']),
 '/plans':realModTime(['migrations.js','ops/hosted.cjs','src/showroom.js','src/membership.js','src/storefront.js','ops/search.mjs']),
 '/partners':realModTime(['src/partner.js','src/hosted.js']),
 '/download':realModTime(['ops/windows.json','src/hosted.js']),
 '/help':realModTime(['src/hosted-faq.json']),
 '/about':realModTime(['src/business.js','ops/search.mjs']),
 '/contact':realModTime(['src/business.js']),
 '/marketplace':realModTime(['src/business.js']),
 '/cookie-policy':realModTime(['src/business.js'])
}
const noticeTime=realModTime(['src/business.js','src/legal.js'])
for(const key of noticeKeys)if(key!=='cookie-policy')pageLastMod['/'+key]=noticeTime
const seoPagesSrc=fs.readFileSync('ops/seo-pages.mjs','utf8')
const seoMod=realModTime(['ops/seo-pages.mjs'])
for(const path of ['/guides','/guides/print-from-phone','/guides/college-assignment-printing','/guides/print-shop-qr-ordering','/compare','/compare/whatsapp-printing-vs-printflix','/compare/print-asap-alternative','/compare/printanywhere-alternative','/compare/printcatalyst-alternative','/compare/qrtoprint-alternative','/compare/qr-se-print-alternative','/compare/printcafe-alternative','/print-shops/gandhinagar','/print-shops/ahmedabad'])pageLastMod[path]=seoMod
const search='const hostedFaq='+JSON.stringify(require('../src/hosted-faq.json'))+';\n'+
 'const businessInfo='+businessIdentitySrc+';\n'+
 'const windowsInfo='+JSON.stringify({version:release.version,sha256:release.setup.sha256})+';\n'+
 require('./plan-catalog.cjs').applyOffers.toString()+';const baseBoot='+JSON.stringify({catalog:rates,publishedCatalog})+';const planCatalog={catalog:'+catalog+',plans:'+JSON.stringify(initialPlans)+'};\n'+
 'const pageLastMod='+JSON.stringify(pageLastMod)+';\n'+
 'const notices='+notices+'\n'+seoPagesSrc+'\n'+fs.readFileSync('ops/search.mjs','utf8')
const hero=fs.readFileSync('src/discovery.js','utf8').match(/<figure class="pocketPrint"[\s\S]*?<\/figure>/)[0]
const guards=['ops/security.mjs','ops/recovery.mjs','ops/retail.mjs','src/workbook.js'].map(k=>fs.readFileSync(k,'utf8')).join('\n')
const portals="const founderDigest="+JSON.stringify(fs.readFileSync('ops/staff.cjs','utf8').match(/==='([0-9a-f]{64})'/)[1])+";\n"+fs.readFileSync('ops/portals.mjs','utf8')
fs.writeFileSync('pages-release.mjs','const assets='+JSON.stringify(packed)+';\n'+Object.entries(aliasesByPath).map(([name,path])=>"assets['"+name+"']=assets['"+path+"'];").join('\n')+'\n'+fs.readFileSync('ops/files-edge.mjs','utf8')+'\nconst firstGraphic='+JSON.stringify(hero)+';\n'+search+'\n'+portals+'\n'+guards+'\n'+fs.readFileSync('ops/pages.mjs','utf8'))

// Publish the signed installer and its manifest atomically, independent of the API host.
if(process.argv[2]){
 const path=require('node:path'),dest=path.resolve(process.argv[2])
 fs.mkdirSync(dest,{recursive:true})
 if(fs.readdirSync(dest,{withFileTypes:true}).some(f=>!f.isFile()||!['_worker.js','PrintFlixSetup.exe'].includes(f.name)))throw Error('Use a clean directory for Pages')
 fs.copyFileSync('agent/PrintFlixSetup.exe',path.join(dest,'PrintFlixSetup.exe'))
 fs.copyFileSync('pages-release.mjs',path.join(dest,'_worker.js'))
}
