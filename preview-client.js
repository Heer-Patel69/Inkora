if(location.pathname.endsWith('/')&&location.pathname!=='/')history.replaceState(null,'',location.pathname.slice(0,-1)+location.search+location.hash)
function previewNotice(e){
 e.preventDefault()
 e.stopImmediatePropagation()
 toast('Read-only preview. Use the local pilot for this action.')
}
document.addEventListener('submit',e=>{if(e.target.id!=='qrLink')previewNotice(e)},true)
document.addEventListener('drop',previewNotice,true)
document.addEventListener('click',e=>{
 if(e.target.closest('[data-act="login"]')){e.stopImmediatePropagation();go('/login');return}
 if(e.target.closest('input[type=file],a[href^="/download/"],[data-act^="plan:"]'))previewNotice(e)
},true)
