'use strict'
// Interactive retries only. Never retry a print, payment or provider callback.
const pfRecoveryLinkEnabled=false
const pfRetailEnabled=false
const pfContactEnabled=false
async function pfCheckedFetch(url,opts){
 const result=await fetch(url,opts)
 if(result.status!==403||result.headers?.get('X-PF-Verify')!=='1')return result
 const {sitekey,action}=await result.clone().json()
 if(!sitekey)return result
 const panel=document.createElement('dialog')
 panel.setAttribute('aria-label','Security check')
 panel.innerHTML='<h2>One quick check</h2><div></div><button type="button">Cancel</button>'
 document.body.append(panel);panel.showModal()
 let widget
 try{
  const token=await new Promise(resolve=>{
   const finish=value=>{clearTimeout(timer);resolve(value)}
   const timer=setTimeout(()=>finish(null),90000)
   panel.oncancel=()=>finish(null)
   panel.querySelector('button').onclick=()=>finish(null)
   const render=()=>{
    if(!panel.isConnected)return
    try{
     widget=window.turnstile.render(panel.querySelector('div'),{sitekey,action,size:'flexible',callback:finish,'error-callback':()=>finish(null),'expired-callback':()=>finish(null)})
    }catch{finish(null)}
   }
   if(window.turnstile)return render()
   const script=document.createElement('script')
   script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
   script.onload=render;script.onerror=()=>finish(null);document.head.append(script)
  })
  if(!token)return result
  const headers=new Headers(opts.headers)
  headers.set('X-PF-Challenge',token)
  return fetch(url,{...opts,headers})
 }finally{
  if(widget!=null)window.turnstile.remove(widget)
  panel.remove()
 }
}
