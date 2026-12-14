const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {spawn}=require('node:child_process')
const dir=path.resolve(__dirname,'agent-data')
const url='http://localhost:4178'
const executable=path.resolve(__dirname,'agent/InkOraAgent.exe')
const tokenFile=path.join(dir,'demo.key')
const paired=path.join(process.env.LOCALAPPDATA||dir,'InkOraAgent','pair.dat')
function launch(){
 const env={...process.env}
 for(const name of Object.keys(env))if(/^(R2_|RAZORPAY_|SUPABASE_|INKORA_ADMIN|INKORA_DEMO_TOKEN)/i.test(name))delete env[name]
 if(!fs.existsSync(paired)&&fs.existsSync(tokenFile))env.INKORA_DEMO_TOKEN=fs.readFileSync(tokenFile,'utf8')
 const installed=fs.existsSync(path.join(process.env.ProgramFiles,"InkOraPilot","InkOraAgent.exe"))
 const agent=spawn(executable,installed?[]:["--legacy-tray"],{env,windowsHide:true,stdio:'ignore',detached:true})
 agent.on('error',e=>console.error('Agent did not start:',e.message))
 agent.unref()
 if(!process.argv.includes('--background'))spawn('explorer.exe',[url+'/merchant'],{windowsHide:true}).unref()
}
async function start(){
 process.chdir(__dirname)
 process.env.PORT='4178'
 process.env.INKORA_DATA=dir
 const running=await fetch(url+'/agent-version',{signal:AbortSignal.timeout(2500)}).catch(e=>{
 if(e.cause?.code!=='ECONNREFUSED'&&!e.cause?.errors?.every(x=>x.code==='ECONNREFUSED'))throw e
 })
 if(running){
 if((await running.text())!=='InkOra Agent 1')throw Error('Port 4178 is already in use.')
 launch();return
 }
 const {server,demoAgent}=require('./server')
 server.once('listening',()=>{
 if(!fs.existsSync(paired)&&!fs.existsSync(path.join(process.env.ProgramFiles,"InkOraPilot","InkOraAgent.exe"))){
 const secret=fs.existsSync(tokenFile)?fs.readFileSync(tokenFile,'utf8'):crypto.randomBytes(32).toString('hex')
 if(demoAgent(secret))fs.writeFileSync(tokenFile,secret,{mode:0o600})
 }
 launch()
 })
}
start().catch(e=>{console.error(e.message);process.exitCode=1})
