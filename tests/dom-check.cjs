const {JSDOM}=require('jsdom'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto')
const assert=require('assert/strict')
Object.assign(process.env,{INKORA_DATA:fs.mkdtempSync(path.join(os.tmpdir(),'ink-dom-')),PORT:'4936',INKORA_V2:'1',INKORA_ADMIN:crypto.randomUUID()})
const {db,server}=require('../server')
const host='http://127.0.0.1:4936'
;(async()=>{
 const html=await (await fetch(host)).text()
 const scripts=await Promise.all(['icons','app'].map(async n=>(await fetch(host+'/'+n+'.js')).text()))
 const errors=[]
 for(const lang of ['en','hi','gu']){
 const dom=new JSDOM(html,{runScripts:'outside-only',url:host}),w=dom.window
 try{
 let cookie=''
 w.fetch=async(p,o={})=>{const r=await fetch(host+p,{...o,headers:{...o.headers,cookie}});if(r.headers.has('set-cookie'))cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');return r}
 w.localStorage.setItem('inkora-language',lang)
 w.scrollTo=()=>{}
 w.structuredClone=structuredClone
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
 w.HTMLDialogElement.prototype.close=function(){this.open=false}
 w.eval(scripts[0]);w.eval(scripts[1].split('run(async()=>{await sync();render()})')[0]+';window.qa={sync,go,api,action,merchant,render,admin,submit,tab:n=>{tab=tabs[n];merchant()}}')
 const a=w.qa;await a.sync()
 const routes=['/','/plans','/partners','/partner','/merchant','/login','/login/owner','/login/register','/orders','/s/campus','/download','/help','/admin','/terms','/privacy','/refund-policy','/shipping-delivery','/payment-policy','/subscription-policy','/partner-agreement','/shop-agreement','/acceptable-use','/cookie-policy','/grievance','/about','/contact']
 for(const r of routes){
 try{a.go(r);const m=w.document.querySelector('main');assert.ok(m.textContent.trim().length>5&&!m.textContent.includes('undefined'),m.textContent.slice(0,80))
 if(r==='/plans'){await a.action('cycle:Yearly');assert.equal(m.querySelectorAll('.v2tier').length,4);assert.match(m.textContent,/19990|19,990/)}
 if(r==='/login/register')for(const n of ['phone','region','city','password','ownerName','termsAccepted'])assert.ok(m.querySelector('[name='+n+']'),n)
 }catch(e){errors.push([lang,r,e.message.slice(0,100)])}
 }
 const login='owner'+lang+'@example.test',phone='982200000'+['en','hi','gu'].indexOf(lang)
 await a.api('verify',{login,phone,...await a.api('otp',{login,phone}),ownerName:'QA owner',region:'Gujarat',city:'Ahmedabad',name:'QA shop',address:'Campus road',pin:'380001',termsAccepted:true,policyVersion:'v2.0-2026-12-15',password:crypto.randomUUID()})
 await a.sync();a.go('/merchant')
 for(let i=0;i<18;i++)try{a.tab(i);assert.ok(w.document.querySelector('#dash').textContent.trim().length>30)}catch(e){errors.push([lang,i,e.message])}
 await a.api('admin',{secret:process.env.INKORA_ADMIN});await a.sync()
 for(const section of ['overview','shops','orders','plans','partners','finance','printers','devices','support','audit']){try{a.go('/admin/'+section);await new Promise(r=>setTimeout(r,45));assert.ok(w.document.querySelector('main').textContent.length>50)}catch(e){errors.push([lang,section,e.message])}}
 console.log(lang,routes.length,'routes, 18 owner tabs, 10 admin sections')
 }finally{dom.window.close()}
 }
 console.log(errors.slice(0,12));assert.equal(errors.length,0)
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();db.close()})
