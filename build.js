const fs=require('node:fs')
const release=require('./ops/windows.json')
const read=name=>fs.readFileSync('src/'+name+'.js','utf8').replaceAll('__WINDOWS_RELEASE__',release.version).replaceAll('__SETUP_HASH__',release.setup.sha256)
const policyRows=require('./ops/plan-catalog.cjs').snapshot.map(p=>[
 p.id==='key'?'Key (Black)':p.id[0].toUpperCase()+p.id.slice(1),
 ...[p.monthly,p.yearly,p.lifetime].map(n=>'₹'+(n/100).toLocaleString('en-IN')),
 p.pcs?[p.pcs,p.printers,p.staff].join(' / '):'Unlimited',
 p.orders?p.orders.toLocaleString('en-IN')+' orders':'0 (Excluded)'
])
const app='const planPolicyRows='+JSON.stringify(policyRows)+';\nconst hostedFaq='+JSON.stringify(require('./src/hosted-faq.json'))+';\n'+['verification','retail','languages','details','discovery','plans','counter','studio','scan-pages','showroom','membership','storefront','products','translations','shop-i18n','motion','access','community','workbench','journey','customer','journey-i18n','production','admin','partner','legal','scanner','compact-print','business','core'].map(read).join('\n')
fs.writeFileSync('public/app.js',app+'\n'+read('hosted')+'\n'+read('recovery')+'\n'+read('workbook')+'\n'+read('merchant-data')+'\n'+read('document-order'))

fs.writeFileSync('public/style.css',(fs.readFileSync('src/base.css','utf8')+'\n'+fs.readFileSync('src/layout.css','utf8')+'\n'+fs.readFileSync('src/counter.css','utf8')+'\n'+fs.readFileSync('src/motion.css','utf8')+'\n'+fs.readFileSync('src/journey.css','utf8')+'\n'+fs.readFileSync('src/customer.css','utf8')+'\n'+fs.readFileSync('src/dashboard.css','utf8')+'\n'+fs.readFileSync('src/production.css','utf8')+'\n'+fs.readFileSync('src/admin.css','utf8')+'\n'+fs.readFileSync('src/compact-print.css','utf8')+'\n'+fs.readFileSync('src/business.css','utf8')+'\n'+fs.readFileSync('src/theme.css','utf8')+'\n'+fs.readFileSync('src/press.css','utf8')+'\n'+fs.readFileSync('src/showroom.css','utf8')+'\n'+fs.readFileSync('src/membership.css','utf8')+'\n'+fs.readFileSync('src/storefront.css','utf8')+'\n'+fs.readFileSync('src/experience.css','utf8')+'\n'+fs.readFileSync('src/retail.css','utf8')).replace(/\r\n/g,'\n'))
