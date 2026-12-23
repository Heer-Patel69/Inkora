const {test}=require('node:test'),assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs')
test('both collection methods use the authenticated owner and preserve leading zeroes',async()=>{
 const calls=[]
 const handle=vm.runInNewContext(fs.readFileSync('ops/hosted.cjs','utf8').split('http.createServer(')[0]+'\nhandle',{
  require:require('module').createRequire(require.resolve('../ops/hosted.cjs')),
  URL,AbortSignal,Buffer,process:{env:{SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test'}},
  fetch:async(url,options)=>{calls.push([url,options.headers.Authorization,JSON.parse(options.body)]);return Response.json({})}
 })
 const order='11111111-0000-0000-0000-000000000000'
 const run=(pickup,cookie='__Host-pf=owner')=>handle({url:'/api/counterAction',method:'POST',headers:{cookie,'x-inkora':'1'},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({action:'collect',pickup,order}))}},{setHeader(){},writeHead(){},end(){}})
 await assert.rejects(run('0001',''),{code:401})
 await run('0001'); await run('12345678')
 assert.equal(calls.length,2)
 assert.match(calls[0][0],/pf_collect_ticket$/)
 assert.deepEqual(calls[0].slice(1),['Bearer owner',{p_order:order,p_label:'0001'}])
 assert.equal(calls[1][1],'Bearer owner')
})
