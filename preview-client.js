if(location.pathname.endsWith('/')&&location.pathname!=='/')history.replaceState(null,'',location.pathname.slice(0,-1)+location.search+location.hash)
function previewNotice(e){
 e.preventDefault()
 e.stopImmediatePropagation()
 toast('Read-only preview. Use the local pilot for this action.')
}
document.addEventListener('submit',previewNotice,true)
document.addEventListener('drop',previewNotice,true)
document.addEventListener('click',e=>{
 if(e.target.closest('input[type=file],a[href^="/download/"],[data-act="login"],[data-act^="plan:"]'))previewNotice(e)
},true)
