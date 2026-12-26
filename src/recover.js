const form=document.querySelector('form'),statusText=document.querySelector('[role=status]')
form.onsubmit=async event=>{
 event.preventDefault()
 const values=Object.fromEntries(new FormData(form)),finish='password' in values
 if(finish&&values.password!==values.again){statusText.textContent='Passwords must match.';return}
 form.querySelector('button').disabled=true
 try{
  const r=await pfCheckedFetch(finish?'/api/changePassword':'/api/recover',{method:'POST',headers:{'Content-Type':'application/json','X-InkOra':'1'},body:JSON.stringify(values)})
  const data=await r.json()
  if(!r.ok){
   statusText.textContent=data.error||'Please try again.'
   if(finish&&r.status===400){form.reset();form.hidden=true;const a=document.createElement('a');a.href='/recover';a.textContent='Request another link · ';form.after(a)}
   return
  }
  form.reset();form.hidden=true
  statusText.textContent=!finish?'If eligible, you’ll receive a link by email. Check your spam folder too.':data.revoked?'Password updated. Sign in again.':'Password changed. Session sign-out could not be confirmed. Contact support.'
 }catch{statusText.textContent='Please check your connection and try again.'}
 finally{form.querySelector('button').disabled=false}
}
