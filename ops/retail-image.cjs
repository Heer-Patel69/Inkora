const sharp=require('sharp')
module.exports=async input=>{
 const img=sharp(input,{limitInputPixels:12000000,failOn:'warning'})
 const meta=await img.metadata()
 if(!['jpeg','png','webp'].includes(meta.format)||(meta.pages||1)!==1)throw Error('Unsupported image')
 return img.rotate().resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer()
}
