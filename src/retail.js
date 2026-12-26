// Separate from the print draft and wholesale quotes. A lost response can retry the same reservation.
async function retail(root,slug){
 let model,page=0,busy=false,receipt
 const owner=!slug,cart=new Map(),call=(op,b={})=>api('retail',{op,b:{slug,page,...b}})
 const price=money,when=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
 const button=(cmd,label,style='outline')=>'<button type="button" class="'+style+'" data-retail="'+cmd+'">'+label+'</button>'
 const lines=items=>items.map(i=>row(esc(i.name)+' × '+i.qty,price(i.qty*i.price))+(i.pickup?'<small>'+esc(i.pickup)+'</small>':'')).join('')
 const url=()=>'/shop/'+encodeURIComponent(model.slug)+'/products'
 function editor(p){
  const f=(title,key,limit,required=false)=>field(title,key,p?.[key]||'','maxlength="'+limit+'" '+(required?'required':''))
  const form=document.createElement('form')
  form.className='panel stack'
  form.innerHTML='<h2>'+(p?'Edit product':'New product')+'</h2><div class="retailFields">'+
   f('Product name','name',80,true)+(p?'<label>SKU<strong>'+esc(p.sku)+'</strong></label>':f('SKU · matches inventory','sku',60,true))+
   field('Price (₹)','price',p?(p.price/100).toFixed(2):'','type="number" min=".01" max="100000" step=".01" required')+
   field('Unit','unit',p?.unit||'piece','maxlength="20" required')+f('Category','category',48)+
   (p?link('/merchant/inventory','Adjust stock · '+p.stock,'outline'):field('Add to stock','add',0,'type="number" min="0" max="1000000" step="1" required'))+
   f('Description','description',500)+f('Pickup instructions','pickup',200)+'</div>'+
   '<label>Product photo · up to 2 MB<input type="file" name="photo" accept="image/jpeg,image/webp,image/png"></label>'+
   '<label class="check"><input type="checkbox" name="available" '+(p?.available===false?'':'checked')+'> Available for pickup</label>'+
   '<label>Listing<select name="state"><option value="draft">Draft · hidden</option><option value="published">Published</option><option value="archived">Archived</option></select></label>'+
   '<div class="actions"><button class="dark">Save product</button>'+button('back','Cancel')+'</div>'
  form.elements.state.value=p?.state||'draft'
  form.onsubmit=e=>{
   e.preventDefault();e.stopPropagation()
   perform(async()=>{
    const b=Object.fromEntries(new FormData(form)),pic=b.photo
    delete b.photo
    if(pic.size>2097152)throw Error('Choose a photo under 2 MB.')
    if(pic.size)b.photo=await new Promise((resolve,reject)=>{
     const r=new FileReader()
     r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Cannot read this photo.'));r.readAsDataURL(pic)
    })
    model=await call('save',{...b,id:p?.id,revision:p?.revision,price:Math.round(Number(b.price)*100),available:!!b.available})
    draw()
   })
  }
  root.replaceChildren(form)
  form.elements.namedItem('name').focus()
 }
 function summary(){
  const items=model.products.filter(p=>cart.get(p.id)).map(({id,price,revision,name,unit,pickup})=>({id,price,revision,name,unit,pickup,qty:cart.get(id)}))
  return {items,total:items.reduce((n,x)=>n+x.qty*x.price,0)}
 }
 function basket(review=false){
  const {items,total}=summary()
  const ok=model.open&&total>0&&total<=model.limit
  return '<div class="retailBasket panel stack"><h2>'+(review?'Confirm pickup':'Your basket')+'</h2>'+lines(items)+
   '<strong>Total · '+price(total)+'</strong>'+
   (!model.open?'<p>Orders are paused.</p>':total>model.limit?'<p>Order limit '+price(model.limit)+'</p>':review?'<p>Pay at '+esc(model.name)+' within '+model.minutes+' min. Show your reservation code at pickup.</p>':'')+
   '<div class="actions">'+(review?button('back','Edit basket'):'')+(ok?button(review?'order':'review',review?'Reserve · Pay at shop':'Review pickup','dark'):'')+'</div></div>'
 }
 function draw(){
  if(!root.isConnected)return
  const {name,products,orders}=model,live=products.filter(x=>x.state==='published').length
  const heading=owner?'<div class="panel stack"><div class="row"><strong>'+live+' / 5 published</strong>'+button('new','+ Product','dark')+'</div>'+
   (live>5?'<p>Legacy catalog over limit. Review before publishing more.</p>':'')+
   '<div class="actions">'+link(url(),'View store','outline')+button('share','Copy link')+link('/qr?shop='+encodeURIComponent(model.slug)+'&products=1&format=png','Store QR','outline').replace('<a ','<a download="store.png" ')+link('/merchant/inventory','Inventory','outline')+'</div></div>':
   '<div class="retailHead"><div><small>STATIONERY · PICKUP</small><h1>'+esc(name)+'</h1><p>'+esc(model.address)+'</p></div>'+link('/shop/'+model.slug,'Print files','outline')+'</div>'
  const tiles=products.map(x=>{
   const n=cart.get(x.id)||0,available=x.available&&x.stock>0
   return '<article class="retailTile">'+(x.photo?'<img loading="lazy" width="90" height="90" alt="" src="/api/retailImage?slug='+model.slug+'&id='+x.id+(owner?'&owner=1':'')+'&v='+x.revision+'">':'<div class="retailMark">'+icon('Package',28)+'</div>')+
    '<div><small>'+esc(x.category||x.unit)+'</small><h3>'+esc(x.name)+'</h3><strong>'+price(x.price)+' / '+esc(x.unit)+'</strong>'+
    (x.description?'<p>'+esc(x.description)+'</p>':'')+(x.pickup?'<p>'+esc(x.pickup)+'</p>':'')+
    '<small>'+(owner?esc(x.sku)+' · '+esc(x.state)+(x.blocked?' · Hidden by HQ':'')+' · ':'')+(available?x.stock+' left':'Unavailable')+'</small></div>'+
    '<div class="actions">'+(owner?button('edit:'+x.id,'Edit'):available&&model.open?
     (n?button('less:'+x.id,'−').replace('<button ','<button aria-label="Remove one" ')+'<b>'+n+'</b>':'')+(n<Math.min(x.stock,100)?button('add:'+x.id,n?'Add one':'Add','dark'):''):'')+'</div></article>'
  }).join('')
  const list=owner?box('Pickup orders',(orders.slice(0,20).map(o=>'<article class="stack">'+row('#'+o.id.slice(0,8)+' · '+esc(o.status),price(o.total))+
   '<small>'+when(o.created)+' IST</small>'+lines(o.items)+(o.status==='reserved'?'<div class="actions">'+button('pay:'+o.id,'Collect '+price(o.total),'dark')+button('cancel:'+o.id,'Release stock')+'</div>':'')+'</article>').join('')||'<p>No pickup orders here.</p>')+
   '<div class="actions">'+(page?button('prev','Previous'):'')+(orders.length>20?button('next','Next'):'')+'</div>'):''
  root.innerHTML=heading+(!owner&&!model.open?'<p>Pickup orders are paused.</p>':'')+
   '<div class="retailTiles">'+(tiles||'<p>No products listed yet.</p>')+'</div>'+list+(!owner&&cart.size?basket():'')+button('retry','Refresh')
 }
 async function refresh(){
  model=await call(owner?'manage':'catalog')
  for(const [key,n] of cart)if(!model.products.some(x=>x.id===key&&x.available&&x.stock>=n))cart.delete(key)
  draw()
 }
 async function perform(fn){
  if(busy)return
  busy=true
  root.querySelector('[role=status]')?.remove()
  const msg=document.createElement('p')
  msg.setAttribute('role','status');msg.textContent='Working…'
  root.prepend(msg);root.setAttribute('aria-busy','true')
  try{await fn();msg.remove()}
  catch(e){
   msg.textContent=e.message
   if(!root.querySelector('[data-retail=retry]')&&!root.querySelector('form'))msg.insertAdjacentHTML('beforeend',button('retry','Refresh'))
   msg.scrollIntoView({block:'nearest'})
  }finally{busy=false;root.removeAttribute('aria-busy')}
 }
 root.onclick=e=>{
  const btn=e.target.closest('[data-retail]')
  if(!btn)return
  const [action,id]=btn.dataset.retail.split(':')
  perform(async()=>{
   if(action==='retry')return refresh()
   if(action==='new'||action==='edit')return editor(model.products.find(x=>x.id===id))
   if(action==='share'){await navigator.clipboard.writeText(location.origin+url());return toast('Store link copied')}
   if(action==='next'||action==='prev'){page+=action==='next'?1:-1;return refresh()}
   if(action==='pay'||action==='cancel'){
    const cash=model.orders.find(x=>x.id===id).total
    if(!confirm(action==='pay'?'Confirm '+price(cash)+' received and goods handed over?':'Cancel this reservation and return the stock?'))return
    model=await call(action==='pay'?'collect':'cancel',{id,cash})
   }
   if(action==='add'||action==='less'){
    const n=(cart.get(id)||0)+(action==='add'?1:-1)
    if(n)cart.set(id,n);else cart.delete(id)
   }
   if(action==='review'){root.innerHTML=basket(true);root.querySelector('[data-retail=order]').focus();return}
   if(action==='order'){
    const {items,total}=summary()
    const selection=items.map(({id,price,qty,revision})=>({id,price,qty,revision}))
    const storage='pf-reserve-'+slug,prior=JSON.parse(sessionStorage.getItem(storage)||'null')
    const request=prior?.items===JSON.stringify(selection)?prior.request:crypto.randomUUID()
    sessionStorage.setItem(storage,JSON.stringify({items:JSON.stringify(selection),request}))
    receipt=await call('checkout',{items:selection,total,request})
    sessionStorage.removeItem(storage);cart.clear()
    root.innerHTML=box(esc(receipt.status)+' · #'+esc(receipt.code),lines(receipt.items)+row('Total',price(receipt.total))+
     (receipt.status==='reserved'?'<p>Collect at '+esc(model.name)+' by '+when(receipt.expires)+' IST. Save this code.</p>':'')+button('retry','Back to store'))
    return
   }
   draw()
   if(id)root.querySelector('[data-retail$=":'+id+'"]')?.focus({preventScroll:true})
  })
 }
 await perform(refresh)
}
