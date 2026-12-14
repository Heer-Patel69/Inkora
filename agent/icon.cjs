const sharp=require('sharp'),fs=require('fs')
;(async()=>{
const sizes=[16,24,32,48,64,128,256],header=Buffer.alloc(6+16*sizes.length),parts=[header]
header[2]=1;header[4]=sizes.length
let pos=header.length
for(const [i,n] of sizes.entries()){
 const data=await sharp('../public/logo.svg',{density:600}).resize(n,n).png().toBuffer()
 const a=6+i*16;header[a]=header[a+1]=n%256;header[a+4]=1;header[a+6]=32
 header.writeUInt32LE(data.length,a+8);header.writeUInt32LE(pos,a+12);parts.push(data);pos+=data.length
}
fs.writeFileSync('InkOra.ico',Buffer.concat(parts))
})()
