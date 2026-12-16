const http=require('node:http')
const port=Number(process.env.PORT||4175)
const open=()=>require('node:child_process').spawn('explorer.exe',['http://localhost:'+port+'/'],{windowsHide:true}).unref()
const req=http.get({hostname:'127.0.0.1',port,path:'/',timeout:2500},res=>{
 let text=''
 res.on('data',buf=>text+=buf)
 res.on('end',()=>{
 if(res.statusCode===200&&text.includes('<title>PrintFlix')){console.log('PrintFlix is running. Opening the website.');open()}
 else {console.error('Another app is using port '+port);process.exitCode=1}
 })
})
req.on('timeout',()=>req.destroy(new Error('Local server timed out')))
req.on('error',e=>{
 if(e.code!=='ECONNREFUSED'){console.error(e.message);process.exitCode=1;return}
 const {server}=require('./server')
 server.once('listening',open)
})

