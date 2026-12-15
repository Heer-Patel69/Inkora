let shopCatalogCache=null,selectedMerch={},prodMediaDraft=null,prodFilter='All',markConsent=false
function loadShopProducts(slug){
 if(window.inkPreview||typeof fetch==='undefined'||!slug)return
 if(shopCatalogCache?.shopId===slug&&(shopCatalogCache.loading||Date.now()-shopCatalogCache.ts<30000))return
 shopCatalogCache={shopId:slug,loading:true,products:shopCatalogCache?.shopId===slug?shopCatalogCache.products:[],suggestionsEnabled:true,ts:Date.now()}
 fetch('/v1/public/shops/'+encodeURIComponent(slug)+'/products')
  .then(r=>r.ok?r.json():{products:[],suggestionsEnabled:false})
  .then(res=>{
   shopCatalogCache={shopId:slug,loading:false,products:res.products||[],suggestionsEnabled:!!res.suggestionsEnabled,ts:Date.now()}
   if(selected?.id===slug&&$('#merchSliderWrap'))$('#merchSliderWrap').outerHTML=merchSliderHtml()
  })
  .catch(()=>{shopCatalogCache={shopId:slug,loading:false,products:[],suggestionsEnabled:false,ts:Date.now()}})
}
function selectedMerchList(){
 return Object.entries(selectedMerch).filter(([,v])=>v&&v.qty>0).map(([productId,v])=>({productId,qty:v.qty,...v.product}))
}
function merchRequestItems(){
 return selectedMerchList().map(x=>({productId:x.productId,quantity:x.qty}))
}
function merchSubtotal(){
 return selectedMerchList().reduce((s,x)=>s+x.pricePaise*x.qty,0)
}
function merchSliderHtml(){
 if(!selected||!shopCatalogCache||shopCatalogCache.shopId!==selected.id||!shopCatalogCache.suggestionsEnabled||!shopCatalogCache.products?.length)return '<div id="merchSliderWrap"></div>'
 if(data.catalogFlags&&(!data.catalogFlags.catalogEnabled||!data.catalogFlags.recommendationsEnabled))return '<div id="merchSliderWrap"></div>'
 return `<section id="merchSliderWrap" class="merchSlider" aria-label="Stationery add-ons">
  <div class="row"><div><strong>${tr('Need anything with your prints?')}</strong><small>${tr('Pick up stationery with your order.')}</small></div>
   <div class="actions">${btn('merchScroll:-1','◀','outline','aria-label="Previous items"')}${btn('merchScroll:1','▶','outline','aria-label="Next items"')}</div></div>
  <div class="merchTrack">${shopCatalogCache.products.slice(0,5).map(p=>{
   const cur=selectedMerch[p.id]?.qty||0,sold=p.availableQty<=0
   return `<article class="merchCard">
    ${p.imageUrl?`<img src="${esc(p.imageUrl)}" alt="${esc(p.name)}">`:`<div class="merchPlaceholder">${icon('Package',24)}</div>`}
    <div class="merchBody"><strong>${esc(p.name)}</strong><small>${esc(p.unitLabel||'per piece')}${p.description?' · '+esc(p.description):''}</small>
    <div class="row"><b>${money(p.pricePaise)}</b>${sold?status(tr('Sold out'),false):cur?`<div class="qty">${btn('merchQty:'+p.id+':-1',icon('Minus',14),'','aria-label="Decrease"')}<span>${cur}</span>${btn('merchQty:'+p.id+':1',icon('Plus',14),'',cur>=p.maxPerOrder?'disabled aria-label="Increase"':'aria-label="Increase"')}</div>`:btn('merchAdd:'+p.id,tr('Add'),'dark')}</div></div>
   </article>`
  }).join('')}</div></section>`
}
function productsPanel(s){
 const cat=data.shopProducts||{config:{suggestionsEnabled:true,catalogRevision:1},publishedCount:0,maxPublished:5,products:[]}
 const isOwner=data.shopRole!=='employee'
 const filtered=(cat.products||[]).filter(p=>prodFilter==='All'||(prodFilter==='SoldOut'?p.stock?.available<=0:p.status===prodFilter))
 const suggestOn=cat.config?.suggestionsEnabled!==false
 return box('Stationery & add-ons',`<div class="row"><div><small>Suggest stationery alongside print orders at pickup. Up to ${cat.maxPublished||5} live SKUs.</small><br><strong>${cat.publishedCount||0} of ${cat.maxPublished||5} live</strong></div>
  ${isOwner?btn('toggleMerchSuggest',tr('Suggestions')+': '+(suggestOn?tr('On'):tr('Off')),suggestOn?'dark':'outline'):''}</div>
  <div class="toggle" style="margin:10px 0">${['All','Published','Draft','SoldOut','Archived'].map(f=>btn('prodFilter:'+f,f==='SoldOut'?'Sold out':f,prodFilter===f?'activeView':'')).join('')}</div>
  ${isOwner?`<details class="panel"><summary>${icon('Plus',16)} Add product (${cat.publishedCount||0}/${cat.maxPublished||5} published)</summary>${form('createProductForm',
   `<input type="hidden" name="imageAssetId" value="${esc(prodMediaDraft?.imageAssetId||'')}">`+
   field('Product name (2–80 chars)','name','','required minlength="2" maxlength="80" placeholder="e.g. A4 Clear Button Folder"')+
   `<div class="two">${select('category',['folder_file','pen_pencil','notebook','stationery_accessory','other'],'folder_file')}${field('Unit / pack','unitLabel','per piece','maxlength="32" required')}</div>`+
   field('Description (plain text, max 300 chars)','description','','maxlength="300" placeholder="Pack details, material or size"')+
   `<div class="two">${field('Selling price (₹)','priceRupees','','type="number" step="0.01" min="0.01" max="10000" required')}${field('Initial stock (0–9999)','stock','10','type="number" min="0" max="9999" required')}</div>`+
   `<div class="two">${field('Private cost ₹ (optional)','costRupees','','type="number" step="0.01" min="0" max="10000"')}<label>Product photo (JPG/PNG/WebP ≤2MB)<input type="file" accept=".jpg,.jpeg,.png,.webp" data-prod-media="1"></label></div>`+
   `<label class="check"><input type="checkbox" name="publish" value="true" checked><span>Publish immediately</span></label>`,
   'Save product'
  )}</details>`:''}
  <div class="stack">${filtered.length?filtered.map((p,idx)=>`<article class="order stack">
   <div class="row"><div class="actions">${p.imageUrl?`<img src="${esc(p.imageUrl)}" width="44" height="44" style="border-radius:8px;object-fit:cover" alt="">`:''}<div><strong>${esc(p.name)}</strong><small>${esc(p.unitLabel)} · ${money(p.pricePaise)}${p.costPaise!=null?' · Cost '+money(p.costPaise):''}</small></div></div>${status(p.stock?.available<=0?'Sold out':p.status,p.status==='Published'&&p.stock?.available>0)}</div>
   <div class="saKpis"><div class="saKpi"><small>Available</small><strong>${p.stock?.available??0}</strong></div><div class="saKpi"><small>On hand</small><strong>${p.stock?.onHand??0}</strong></div><div class="saKpi"><small>Reserved / Paid</small><strong>${p.stock?.reserved??0} / ${p.stock?.allocated??0}</strong></div></div>
   ${p.stock?.lowStock?`<small class="readWarn">Low stock (${p.stock.available} left)</small>`:''}
   ${isOwner?`<div class="actions">${btn('stockAdj:'+p.id+':1:'+p.stock?.version,'+5 Restock','outline')}${btn('stockAdj:'+p.id+':-1:'+p.stock?.version,'−1 Counter sale','outline')}${p.status!=='Archived'?btn('toggleProdStatus:'+p.id+':'+(p.status==='Published'?'Draft':'Published')+':'+p.productRevision,p.status==='Published'?'Unpublish':'Publish','outline'):''}${idx>0?btn('moveProdRank:'+p.id+':-1','Up','outline'):''}${p.status!=='Archived'?btn('archiveProd:'+p.id+':'+p.productRevision,'Archive','outline'):''}</div>`:''}
  </article>`).join(''):'<p>No stationery products yet.</p>'}</div>`)
}
function orderBundlesAndPackingHtml(o){
 const bs=o.bundles||[],its=o.items||[],sId=o.shop||data.shop?.id||''
 if(!bs.length&&!its.length)return ''
 const bHtml=bs.map(b=>`<div class="bundleRow"><div class="row"><strong>#${esc(b.groupRef)}</strong>${status(b.sortStatus,b.sortStatus==='SORTED')}</div><small>SmartMark: ${esc(b.markStatus)}${b.markReason?' ('+esc(b.markReason)+')':''} · ${b.expectedSides} sides / ${b.expectedSheets} sheets${b.binId?' · Bin '+esc(b.binId):''}</small>${b.sortStatus!=='SORTED'?`<div class="actions">${btn('confirmBundle:'+esc(sId)+':'+esc(b.bundleId)+':'+b.version,tr('Confirm sorted'),'outline')}${btn('assignBin:'+esc(sId)+':'+esc(b.bundleId),'Assign bin','outline')}</div>`:''}</div>`).join('')
 const iHtml=its.map(l=>`<div class="bundleRow"><div class="row"><strong>${esc(l.nameSnapshot)} × ${l.quantity}</strong>${status(l.fulfillmentState,l.fulfillmentState==='PACKED')}</div><small>${money(l.lineTotalPaise)}${l.shortageReason?' · Shortage: '+esc(l.shortageReason):''}</small>${!['COLLECTED','CANCELLED'].includes(l.fulfillmentState)?`<div class="actions">${l.fulfillmentState!=='PACKED'?btn('packLine:'+esc(sId)+':'+esc(o.id)+':'+esc(l.id)+':PACK:'+l.version,'Mark packed','dark'):btn('packLine:'+esc(sId)+':'+esc(o.id)+':'+esc(l.id)+':UNDO_PACK:'+l.version,'Undo packed','outline')}${l.fulfillmentState!=='SHORTAGE'?btn('packLine:'+esc(sId)+':'+esc(o.id)+':'+esc(l.id)+':REPORT_SHORTAGE:'+l.version,'Report shortage','outline'):''}</div>`:''}</div>`).join('')
 return `${bs.length?`<div class="stack"><small><b>SmartMark &amp; physical bundles</b></small>${bHtml}</div>`:''}${its.length?`<div class="stack"><small><b>Items to pack (stationery)</b></small>${iHtml}</div>`:''}`
}
