const {test}=require('node:test'),assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto')

test('staff product prices and opt-in list selection stay bound to the authenticated preview',async()=>{
 const email='staff@example.invalid', calls=[], env={BREVO_API_KEY:'fixture',PRINTFLIX_BREVO_LIST_SHOPS:'25'}
 const fixture={exports:{},require,process:{env},AbortSignal,fetch:async(url,opt)=>{
  calls.push([url,JSON.parse(opt.body)])
  return Response.json({id:4})
 }}
 const code=fs.readFileSync('ops/staff.cjs','utf8').replace(/[a-f0-9]{64}/,crypto.createHash('sha256').update(email).digest('hex'))
 vm.runInNewContext(code,fixture)
 const req={headers:{origin:'https://printflix.in'}},res={setHeader(_,v){req.headers.cookie=v.split(';')[0]}}
 const api=async(path,o)=>{
  if(path.endsWith('/verify'))return {access_token:'fixture'}
  if(path.endsWith('/user'))return {email,email_confirmed_at:'today'}
  if(path.endsWith('/pf_staff_product'))calls.push([path,o.body])
  return true
 }
 const run=(key,b={})=>fixture.exports.staff({p:'/api/staff'+key,b,api,req,res,secret:'test',fail:(n,m)=>{throw Error(n+' '+m)},send:x=>x})
 await assert.rejects(run('Product'),/401/)
 await run('Start',{email});await run('Verify',{code:'123456'})
 await run('Product',{title:'A4',unit:'ream',price:'23.50',visible:'yes'})
 assert.equal(calls[0][1].paise,2350)
 const sample={subject:'Rates',message:'Test',label:'Rates',url:'https://printflix.in/plans'}
 const first=await run('Preview',{...sample,audience:'Partners'})
 assert.equal(first.enabled,false)
 const second=await run('Preview',{...sample,audience:'Shops'})
 await assert.rejects(run('Send',{confirm:'yes',ref:first.ref}),/400/)
 await run('Send',{confirm:'yes',ref:second.ref})
 assert.deepEqual(calls[1][1].recipients.listIds,[25])
 assert.equal(calls.length,3)
})
