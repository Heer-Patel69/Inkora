const fs=require('node:fs')
const release=require('./ops/windows.json')
const read=name=>fs.readFileSync('src/'+name+'.js','utf8').replaceAll('__WINDOWS_RELEASE__',release.version)
const app='const hostedFaq='+JSON.stringify(require('./src/hosted-faq.json'))+';\n'+['languages','details','discovery','plans','counter','studio','products','translations','motion','access','community','workbench','journey','customer','journey-i18n','production','admin','partner','legal','scanner','compact-print','business','core'].map(read).join('\n')
fs.writeFileSync('public/app.js',app+'\n'+read('hosted')+'\n'+read('recovery')+'\n'+read('merchant-data')+'\n'+read('document-order'))

fs.writeFileSync('public/style.css',(fs.readFileSync('src/base.css','utf8')+'\n'+fs.readFileSync('src/layout.css','utf8')+'\n'+fs.readFileSync('src/counter.css','utf8')+'\n'+fs.readFileSync('src/motion.css','utf8')+'\n'+fs.readFileSync('src/journey.css','utf8')+'\n'+fs.readFileSync('src/customer.css','utf8')+'\n'+fs.readFileSync('src/dashboard.css','utf8')+'\n'+fs.readFileSync('src/production.css','utf8')+'\n'+fs.readFileSync('src/admin.css','utf8')+'\n'+fs.readFileSync('src/compact-print.css','utf8')+'\n'+fs.readFileSync('src/business.css','utf8')+'\n'+fs.readFileSync('src/theme.css','utf8')+'\n'+fs.readFileSync('src/press.css','utf8')).replace(/\r\n/g,'\n'))
