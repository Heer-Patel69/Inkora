const fs=require('node:fs'),{gzipSync}=require('node:zlib'),icons=require('lucide')
const app=fs.readFileSync('public/app.js','utf8')
const release=require('./windows.json')
require('./verify-release.cjs')(release,fs.readFileSync('agent/PrintFlixSetup.exe'))
if(!app.includes('PrintFlix for Windows · v'+release.version+"'"))throw Error('Rebuild the web app for the signed Windows release')
const catalog=fs.readFileSync('ops/hosted.cjs','utf8').split('const catalog=')[1].split('const db=')[0].trim()
const boot='window.pfBoot={catalog:'+catalog+',publishedCatalog:{plans:'+JSON.stringify(require('../migrations').INITIAL_PLANS)+'}};'
const svg=Object.fromEntries(Object.entries(icons).filter(([k,v])=>Array.isArray(v)&&app.includes("'"+k+"'")))
const contents={'/gsap.min.js':fs.readFileSync(require.resolve('gsap/dist/gsap.min.js')),'/updates/windows.json':fs.readFileSync('ops/windows.json','utf8'),'/icons.js':'window.icons='+JSON.stringify(svg)+';'+boot}
contents['/v1/agents/update-manifest']=contents['/updates/windows.json']
for(const ext of ['html','css','js'])contents['/hq.'+ext]=fs.readFileSync('src/hq.'+ext,'utf8')
contents['/counter-setup.mp4']=fs.readFileSync('public/counter-setup.mp4')
for(const name of ['index.html','app.js','style.css','jsqr.js','logo.svg','press.svg','referral.svg','push-sw.js']){
 contents['/'+name]=fs.readFileSync('public/'+name,'utf8')
}
for(const name of ['favicon.ico','icon-48.png','icon-96.png','icon-180.png','icon-192.png','icon-512.png','printflix-share.png'])contents['/'+name]=fs.readFileSync('public/'+name)
contents['/manifest.webmanifest']=JSON.stringify({name:'PrintFlix',short_name:'PrintFlix',start_url:'/',display:'standalone',theme_color:'#111923',background_color:'#ffffff',icons:[192,512].map(n=>({src:'/icon-'+n+'.png',type:'image/png',sizes:n+'x'+n}))})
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
const notices=fs.readFileSync('src/business.js','utf8').split('const publicNotices=')[1].split('function businessIdentity')[0]
const search='const hostedFaq='+JSON.stringify(require('../src/hosted-faq.json'))+';\nconst notices='+notices+'\n'+fs.readFileSync('ops/search.mjs','utf8')
const portals="const founderDigest="+JSON.stringify(fs.readFileSync('ops/staff.cjs','utf8').match(/==='([0-9a-f]{64})'/)[1])+";\n"+fs.readFileSync('ops/portals.mjs','utf8')
fs.writeFileSync('pages-release.mjs','const assets='+JSON.stringify(packed)+';\n'+Object.entries(aliasesByPath).map(([name,path])=>"assets['"+name+"']=assets['"+path+"'];").join('\n')+'\n'+fs.readFileSync('ops/files-edge.mjs','utf8')+'\n'+search+'\n'+portals+'\n'+fs.readFileSync('ops/pages.mjs','utf8'))

// Publish the signed installer and its manifest atomically, independent of the API host.
if(process.argv[2]){
 const path=require('node:path'),dest=path.resolve(process.argv[2])
 fs.mkdirSync(dest,{recursive:true})
 if(fs.readdirSync(dest,{withFileTypes:true}).some(f=>!f.isFile()||!['_worker.js','PrintFlixSetup.exe'].includes(f.name)))throw Error('Use a clean directory for Pages')
 fs.copyFileSync('agent/PrintFlixSetup.exe',path.join(dest,'PrintFlixSetup.exe'))
 fs.copyFileSync('pages-release.mjs',path.join(dest,'_worker.js'))
}
