// Compare two local PF_CAPTURE directories. A difference is a review signal, never a release approval.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp'),assert=require('node:assert/strict')
const dirs=process.argv.slice(2)
async function run(){
 assert.equal(dirs.length,2,'Pass baseline and candidate screenshot directories')
 assert.notEqual(...dirs.map(p=>fs.realpathSync(p)))
 const groups={}
 for(const label of ['upload','preview','cart','owner-products','products','recovery','partner','drawer','hq','security']){
  for(const width of [320,375,430,768,1024,1440]){
   if(label==='drawer'&&width>768)continue
   const name=label+'-'+width+'.png'
   const [a,b]=await Promise.all(dirs.map(dir=>sharp(path.join(dir,name)).removeAlpha().raw().toBuffer({resolveWithObject:true})))
   assert.deepEqual(a.info,b.info,name)
   assert.equal(a.info.width,width)
   assert.equal(a.info.channels,3)
   let diff=0
   for(let i=0;i<a.data.length;i+=3){
    for(let j=i;j<i+3;j++)if(Math.abs(a.data[j]-b.data[j])>16){diff++;break}
   }
   const percent=diff*100/(width*a.info.height)
   groups[label]=Math.max(groups[label]||0,percent)
   if(percent>2)console.log('Inspect',name,percent.toFixed(3)+'%')
  }
 }
 console.log('F-E2 max % changed by view',Object.entries(groups).map(([k,v])=>k+' '+v.toFixed(3)).join(', '))
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
