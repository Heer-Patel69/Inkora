const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict')
const {chromium}=require('playwright-core')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ink-e2e-'))
Object.assign(process.env,{INKORA_V2:'1',INKORA_DATA:temp,PORT:'4937',INKORA_ADMIN:require('crypto').randomUUID()})
const {server,db}=require('../server')
let browser
;(async()=>{
 browser=await chromium.launch({channel:'msedge',headless:true})
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4937/')?r.continue():r.abort())
 const go=async url=>{await p.goto('http://127.0.0.1:4937'+url);await p.waitForSelector('main > *',{timeout:4500});await p.waitForTimeout(100)}
 const routes=['/','/plans','/partners','/partner','/merchant','/login','/login/owner','/login/register','/orders','/s/campus','/download','/help','/admin','/terms','/privacy','/refund-policy','/shipping-delivery','/payment-policy','/subscription-policy','/partner-agreement','/shop-agreement','/acceptable-use','/cookie-policy','/grievance','/about','/contact']
 for(const width of [360,1280]){
 await p.setViewportSize({width,height:850})
 for(const url of routes){
 try{await go(url);let result=await p.evaluate(()=>[document.querySelector('main').innerText.length,document.documentElement.scrollWidth-innerWidth]);if(result[0]<10||result[1]>2)errors.push([width,url,result])
 if(url==='/plans'){await p.locator('[data-act="cycle:Yearly"]').first().click({timeout:1800});await p.waitForTimeout(100);assert.equal(await p.locator('.v2saving').count(),4)}
 }catch(e){errors.push([url,e.message.slice(0,130)])}
 }
 console.log(width,routes.length,'views')
 }
 console.log('issues',JSON.stringify(errors));assert.equal(errors.length,0)
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await browser?.close();server.close();db.close()})
