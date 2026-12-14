const {PDFDocument,degrees,pushGraphicsState,popGraphicsState,rectangle,clip,endPath}=require('pdf-lib')
const sharp=require('sharp')
function layout(raw={}){
 const out={}
 for(const [k,min,max,d] of [['scale',25,200,100],['margin',0,35,5],['left',0,45,0],['top',0,45,0],['right',0,45,0],['bottom',0,45,0],['rotation',0,270,0]]){
 const n=Number(raw?.[k]??d)
 if(!Number.isInteger(n)||n<min||n>max||k==='rotation'&&n%90)throw Object.assign(Error('Invalid layout setting: '+k),{status:400})
 out[k]=n
 }
 out.fit=raw?.fit??'Fit'
 if(!['Fit','Fill','Actual size'].includes(out.fit))throw Object.assign(Error('Invalid fit mode'),{status:400})
 return out
}
// One copy per file. Spooling and copy counts belong to the device agent.
async function composeA4(buffer,pages,options,landscape=false){
 buffer=Buffer.from(buffer)
 const spec=layout(options),doc=await PDFDocument.create(),mm=72/25.4
 const [W,H]=(landscape?[297,210]:[210,297]).map(v=>v*mm)
 const m=spec.margin*mm
 const pdf=buffer.subarray(0,5).toString()==='%PDF-'?await PDFDocument.load(buffer,{updateMetadata:false}):null
 const photo=pdf?null:await doc.embedPng(await sharp(buffer,{limitInputPixels:40000000}).rotate().png().toBuffer())
 for(const index of pages){
 const sheet=doc.addPage([W,H]),src=pdf?.getPage(index-1)
 if(src&&!src.node.Contents())continue
 const box=src?.getCropBox()
 const image=src?await doc.embedPage(src,{left:box.x,bottom:box.y,right:box.x+box.width,top:box.y+box.height}):photo
 const angle=(spec.rotation+(src?.getRotation().angle||0)+360)%360
 const w=image.width,h=image.height,cw=w*(1-(spec.left+spec.right)/100),ch=h*(1-(spec.top+spec.bottom)/100)
 const [aw,ah]=angle%180?[ch,cw]:[cw,ch]
 const rx=(W-2*m)/aw,ry=(H-2*m)/ah
 const factor=(spec.fit==='Fit'?Math.min(rx,ry):spec.fit==='Fill'?Math.max(rx,ry):1)*spec.scale/100
 const x=(spec.left*w/100+cw/2)*factor,y=(spec.bottom*h/100+ch/2)*factor
 const t=angle*Math.PI/180,fw=Math.min(aw*factor,W-2*m),fh=Math.min(ah*factor,H-2*m)
 sheet.pushOperators(pushGraphicsState(),rectangle((W-fw)/2,(H-fh)/2,fw,fh),clip(),endPath())
 const opts={x:W/2-x*Math.cos(t)-y*Math.sin(t),y:H/2+x*Math.sin(t)-y*Math.cos(t),width:w*factor,height:h*factor,rotate:degrees(-angle)}
 if(src)sheet.drawPage(image,opts);else sheet.drawImage(image,opts)
 sheet.pushOperators(popGraphicsState())
 }
 return Buffer.from(await doc.save())
}
module.exports={layout,composeA4}
