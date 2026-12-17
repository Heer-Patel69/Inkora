const fs=require('node:fs'),QR=require('qrcode'),sharp=require('sharp')
const {PDFDocument}=require('pdf-lib')
const art=(name,rect)=>fs.readFileSync('public/'+name+'.svg','utf8').replace('<svg ', '<svg '+rect+' ')
const logo=art('logo','x="72" y="72" width="64" height="64"')
const printer=art('press','x="662" y="90" width="458" height="309"')
const referral=art('referral','x="60" y="1400" width="235" height="202"')
const escape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\u0000-\u001f]/g,'')
function code(url,x,y,side){
 const {size,data}=QR.create(url,{errorCorrectionLevel:'M'}).modules
 const cells=size+8,unit=Math.floor(side/cells),pad=(side-unit*size)/2
 let path=''
 data.forEach((v,i)=>{if(v)path+='M'+(i%size)+' '+Math.floor(i/size)+'h1v1h-1z'})
 return `<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="18" fill="white"/><path transform="translate(${x+pad} ${y+pad}) scale(${unit})" d="${path}" fill="#0b121e"/>`
}
function svg(shop,site){
 const url=site+'/s/'+shop.id,short=url.replace(/^https?:\/\//,'')
 const name=shop.name.trim()
 const size=Math.min(69,Math.floor(1030/Math.max(1,[...name].length)))
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1190 1684" width="1190" height="1684" font-family="Arial,DejaVu Sans,sans-serif" fill="#101827">
 <rect width="1190" height="1684" fill="white"/>
 <rect x="42" y="42" width="1106" height="1600" rx="42" fill="#f3fbfd" stroke="#c6e4ec" stroke-width="2"/>
 <path fill="#def6fc" d="M42 84Q42 42 84 42H1106Q1148 42 1148 84V375Q648 502 42 381Z"/>
 ${logo}<text x="148" y="121" font-size="54" font-weight="bold" letter-spacing="-3">PrintFlix</text>
 ${printer}
 <text x="79" y="241" font-size="94" letter-spacing="-4" font-weight="bold">Scan to see</text>
 <text x="79" y="335" font-size="94" letter-spacing="-4" font-weight="bold">print prices.</text>
 <path d="M81 364Q313 340 568 368" fill="none" stroke="#fa4093" stroke-width="11" stroke-linecap="round"/>
 <text x="595" y="518" font-weight="bold" text-anchor="middle" font-size="${size}">${escape(name)}</text>
 <g fill="none" stroke-width="15" stroke-linecap="round">
 <path d="M339 571H261Q233 571 233 599V677" stroke="#00bada"/>
 <path d="M851 571H929Q957 571 957 599V677" stroke="#f94494"/>
 <path d="M233 1177V1255Q233 1283 261 1283H339" stroke="#ffc716"/>
 <path d="M957 1177V1255Q957 1283 929 1283H851" stroke="#101827"/>
 </g>
 ${code(url,245,577,700)}
 <text x="595" y="1333" text-anchor="middle" font-weight="bold" font-size="${Math.min(31,Math.floor(1430/short.length))}">${escape(short)}</text>
 <rect x="42" y="1370" width="1106" height="272" rx="40" fill="#101827"/>
 ${referral}
 <text x="302" y="1430" font-size="21" font-weight="bold" fill="#64eaff" letter-spacing="3">PRINTFLIX PARTNERS</text>
 <text x="300" y="1492" font-size="47" font-weight="bold" fill="#fff" letter-spacing="-1">Know a print shop?</text>
 <text x="302" y="1540" font-size="27" fill="#fff">See what one referral could earn you.</text>
 <text x="302" y="1591" font-size="26" font-weight="bold" fill="#ffdb39">printflix.pages.dev/partners</text>
 ${code(site+'/partners',910,1408,196)}
 </svg>`
}
async function poster(shop,site,format){
 const source=Buffer.from(svg(shop,site))
 if(format==='svg')return source
 const png=await sharp(source,{density:144}).png().toBuffer()
 if(format==='png')return png
 const doc=await PDFDocument.create()
 doc.setTitle(shop.name+' | PrintFlix counter QR')
 const page=doc.addPage([595.28,841.89])
 page.drawImage(await doc.embedPng(png),{x:0,y:0,width:595.28,height:841.89})
 return Buffer.from(await doc.save())
}
module.exports={poster}
