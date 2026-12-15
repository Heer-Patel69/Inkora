const fs=require('node:fs')
const read=name=>fs.readFileSync('src/'+name+'.js','utf8')
const app=['languages','details','discovery','plans','counter','studio','translations','motion','access','community','workbench','journey','customer','journey-i18n','production','admin','partner','legal','scanner','onboarding','core'].map(read).join('\n')
fs.writeFileSync('public/app.js',app)

fs.writeFileSync('public/style.css',(fs.readFileSync('src/base.css','utf8')+'\n'+fs.readFileSync('src/layout.css','utf8')+'\n'+fs.readFileSync('src/counter.css','utf8')+'\n'+fs.readFileSync('src/motion.css','utf8')+'\n'+fs.readFileSync('src/journey.css','utf8')+'\n'+fs.readFileSync('src/customer.css','utf8')+'\n'+fs.readFileSync('src/dashboard.css','utf8')+'\n'+fs.readFileSync('src/production.css','utf8')+'\n'+fs.readFileSync('src/admin.css','utf8')).replace(/\r\n/g,'\n'))
