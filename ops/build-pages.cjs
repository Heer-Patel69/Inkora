const fs=require('node:fs')
const path=require('node:path')
const output=path.resolve(__dirname,'../pages-dist')
const files=['app.js','index.html','style.css','logo.svg','press.svg','printer.webp',
  'jsqr.js','jsqr-license.txt','pdf.min.mjs','pdf.worker.min.mjs','pdfjs-license.txt']
fs.mkdirSync(output,{recursive:true})
const allowed=new Set([...files,'_worker.js','_headers'])
for(const item of fs.readdirSync(output,{withFileTypes:true})){
  if(!allowed.has(item.name)||!item.isFile())throw Error('Unexpected file in Pages output. Use a clean build directory.')
}
for(const file of files)fs.copyFileSync(path.resolve(__dirname,'../public',file),path.join(output,file))
fs.copyFileSync(path.join(__dirname,'cloudflare-worker.js'),path.join(output,'_worker.js'))
fs.writeFileSync(path.join(output,'_headers'),[
  '/*','  X-Content-Type-Options: nosniff','  X-Frame-Options: DENY',
  '  Referrer-Policy: strict-origin-when-cross-origin','  X-Robots-Tag: noindex, nofollow',
  "  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' https://rsms.me; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob: mediastream:; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",''
].join('\n'))
