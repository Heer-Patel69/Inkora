// Derive every public icon from the same CMYK mark.
const fs=require('node:fs'),sharp=require('sharp')
async function build(){
 const logo=fs.readFileSync('public/logo.svg')
 const sizes=[16,32,48,96,180,192,512]
 const png=await Promise.all(sizes.map(size=>sharp(logo,{density:1100}).resize(size,size).png().toBuffer()))
 const head=Buffer.alloc(6+3*16)
 head.writeUInt16LE(1,2)
 head.writeUInt16LE(3,4)
 let offset=head.length
 for(let i=0;i<3;i++){
  const pos=6+i*16
  head[pos]=head[pos+1]=sizes[i]
  head.writeUInt16LE(1,pos+4)
  head.writeUInt16LE(32,pos+6)
  head.writeUInt32LE(png[i].length,pos+8)
  head.writeUInt32LE(offset,pos+12)
  offset+=png[i].length
 }
 fs.writeFileSync('public/favicon.ico',Buffer.concat([head,...png.slice(0,3)]))
 for(let i=2;i<sizes.length;i++)fs.writeFileSync('public/icon-'+sizes[i]+'.png',png[i])
 const card=Buffer.from('<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#c1f7ff"/><stop offset=".55" stop-color="#ffe3ef"/><stop offset="1" stop-color="#fff1ab"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/><text x="388" y="353" font-family="Arial" font-size="157" font-weight="bold" letter-spacing="-9" fill="#111923">PrintFlix</text><text x="600" y="466" text-anchor="middle" font-family="Arial" font-size="44" fill="#18283c">Print from your phone. Pick up nearby.</text></svg>')
 await sharp(card).composite([{input:png[5],left:165,top:201}]).png().toFile('public/printflix-share.png')
}
build().catch(e=>{console.error(e);process.exitCode=1})
