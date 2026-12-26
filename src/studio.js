let couponText='',deal=null,tool='',shopPreference=''
const toolsList=[['files','FileText','Documents','PDF, JPG, PNG'],['camera','ScanLine','Scan a document','Camera · Multi-page PDF'],['id','CreditCard','ID card','Front and back on A4'],['photos','LayoutDashboard','Photo sheet','2–12 photos on A4']]
function services(s){
 return '<div class="serviceRow">'+toolsList.map(([id,ic,label,note])=>btn('studio:'+id,'<b>'+icon(ic,24)+'</b><span><strong>'+tr(label)+'</strong><small>'+tr(note)+'</small></span>',tool===id?'service selected':'service')).join('')+'</div>'
}
function welcome(){
 return '<div class="homeActions">'+btn('scan',icon('QrCode')+' '+tr('Scan shop QR'),'plain')+link('/orders',icon('Package')+' '+tr('Track order'),'plain')+'</div>'
}
function homeBottom(){
 const pubList=data.publishedCatalog?.plans?.filter(p=>p.id!=='daypass')
 const miniList=pubList?.length
  ? pubList.map(p=>{
     const m=p.prices.find(x=>x.cycle==='monthly')?.amountPaise||0
     const e=p.entitlements||{}
     const note=e.unlimitedPrinters?(e.waMonthlyQuota?'Unlimited · '+e.waMonthlyQuota.toLocaleString('en-IN')+' WA / month':'Unlimited printers'):(e.maxPrinters+' '+(e.maxPrinters===1?'printer':'printers'))
     return {id:p.id,name:p.name[lang]||p.name.en,monthly:m,note}
    })
  : data.catalog.plans.map(p=>({id:p.name.toLowerCase(),name:p.name,monthly:p.Monthly,note:p.printers===null?'Unlimited printers':(p.printers+' '+(p.printers===1?'printer':'printers'))}))
 return `<section class="ownerBanner"><div><strong>PrintFlix FOR SHOPS</strong><h2>Give your counter an online queue.</h2><p>Set rates, share a shop QR and manage pickup from one dashboard.</p><div class="actions">${link('/merchant','Register shop '+icon('ArrowRight'),'dark')}${link('/plans','Compare plans','outline')}</div></div>
 <div class="miniPlans">${miniList.map(p=>link('/plans','<strong>'+esc(p.name)+'</strong><b>'+money(p.monthly)+'</b><small>'+esc(p.note)+'</small>','miniCard mini_'+esc(p.id))).join('')}</div></section>
 <section class="faqs"><h2>Frequently asked questions</h2><div class="faqList">${[
 ['Which files can I print?','Upload PDF, JPG or PNG. Each print group can contain up to 100 MB.'],
 ['Can I print selected pages?','Enter a range like 1,3-5. Use Custom to print only selected pages in colour.'],
 ['How do I collect my prints?','Track your order and share the pickup code at the counter.'],
 ['What if the shop is closed?','Choose an online shop or check its opening hours. Your files never move between shops automatically.'],
 ['How long are files kept?','Files are deleted after successful printing. Only order records remain.']
 ].map(([q,a])=>'<details><summary>'+tr(q)+'</summary><p>'+tr(a)+'</p></details>').join('')}</div></section>`
}
function locationDetails(s){
 if(!s.hours&&!s.notice)return ''
 return '<div class="shopNotes">'+(s.notice?'<p translate="no">'+esc(s.notice)+'</p>':'')+(s.hours?'<details><summary>'+tr('Business hours')+' · IST</summary>'+s.hours.map((h,i)=>row(tr(days[i]),h.closed?tr('Closed'):esc(h.from)+' – '+esc(h.to))).join('')+'</details>':'')+'</div>'
}
function closed(s){
 return box('This shop is offline','<p>Choose an online shop or check its opening hours. Your files never move between shops automatically.</p><div class="grid">'+shops.filter(x=>x.online&&x.id!==s.id).sort((x,y)=>(distance(x)??Infinity)-(distance(y)??Infinity)).slice(0,3).map(shopCard).join('')+'</div>'+link('/','Find another shop','dark'))
}
function requestBody(){
 return {shop:selected.id,coupon:couponText,pickupMinutes,instructions,markConsent:typeof markConsent!=='undefined'?!!markConsent:false,items:typeof merchRequestItems==='function'?merchRequestItems():[],groups:groups.map(g=>({...g,files:g.files.map(({id,range,colors})=>({id,range,colors}))}))}
}
function computeClientManifest(g){
 const l=g.layout||{},arr=l.arrangement==='REPEAT_PAGE'?'REPEAT_PAGE':'ORDER',nup=Math.max(1,Number(l.nup||1)),copies=Math.max(1,Math.min(999,Number(g.copies||1)))
 const files=g.files||[]
 const sourcePages=files.reduce((a,f)=>a+count(f.range,f.pages),0)
 let placementsPerCopy=0,colorPerCopy=0
 if(arr==='REPEAT_PAGE'&&files.length){
  const fIdx=Math.min(Math.max(0,Number(l.repeatFileIndex||0)),files.length-1),rf=files[fIdx]
  const selCount=count(rf.range,rf.pages)
  const repPg=Math.max(1,Math.min(rf.pages||1,Number(l.repeatPage||1)))
  const repN=Math.max(1,Math.min(9999,Number(l.repeatCount||1)))
  placementsPerCopy=selCount>0?repN:0
  const isCol=g.mode==='Colour'||(g.mode==='Custom'&&rf.colors&&String(rf.colors).split(',').some(part=>{
   const [lo,hi]=part.trim().split('-').map(Number);return lo&&repPg>=lo&&repPg<=(hi||lo)
  }))
  colorPerCopy=isCol?placementsPerCopy:0
 }else{
  placementsPerCopy=sourcePages
  colorPerCopy=files.reduce((a,f)=>{
   const p=count(f.range,f.pages),c=g.mode==='Colour'?p:g.mode==='Custom'&&f.colors?count(f.colors,f.pages):0
   return a+c
  },0)
 }
 const sidesPerCopy=placementsPerCopy>0?Math.ceil(placementsPerCopy/nup):0
 const sheetsPerCopy=g.duplex?Math.ceil(sidesPerCopy/2):sidesPerCopy
 return {
  arrangement:arr,sourcePages,placementsPerCopy,placements:placementsPerCopy*copies,
  colorPlacements:colorPerCopy*copies,sidesPerCopy,printedSides:sidesPerCopy*copies,
  physicalSheets:sheetsPerCopy*copies,nup,copies
 }
}
function quote(){
 const countAll=groups.flatMap(g=>g.files).reduce((n,f)=>n+count(f.range,f.pages),0)
 const tier=selected.tiers?.find(t=>t.from<=countAll)
 let total=0,ok=true,bulk=false,totalSource=0,totalPlacements=0,totalSides=0,physicalSheets=0
 const rows=groups.map(g=>{
  const r=g.duplex?selected.duplex:tier||selected
  if(!g.duplex&&tier)bulk=true
  const mf=computeClientManifest(g)
  totalSource+=mf.sourcePages;totalPlacements+=mf.placements;totalSides+=mf.printedSides;physicalSheets+=mf.physicalSheets
  const sum=(mf.placements-mf.colorPlacements)*r.bw+mf.colorPlacements*r.color
  total+=sum;ok&&=!!g.files.length&&sum>0
  return row(esc(g.name)+(g.duplex?' · '+tr('Double-sided'):'')+(mf.arrangement==='REPEAT_PAGE'?' · '+tr('Repeat')+' ×'+mf.placements:''),Number.isFinite(sum)&&sum>=0?money(sum):tr('Check pages'))
 }).join('')
 const fee=selected.fee||0
 const discount=deal?.subtotal===total?deal.discount:0
 const mItems=typeof selectedMerchList==='function'?selectedMerchList():[]
 const mTotal=mItems.reduce((a,x)=>a+x.pricePaise*x.qty,0)
 const mRows=mItems.map(x=>row(esc(x.name)+' × '+x.qty,money(x.pricePaise*x.qty))).join('')
 const review=step==='summary'
 const isManual=selected.automationMode==='MANUAL'
 const payBtnLabel=review?(isManual?'Send for shop approval':'Reserve & pay'):'Proceed to pickup'
 const grandTotal=ok?total+mTotal+fee-discount:mTotal
 $('#quote').innerHTML=`<h2>Print summary</h2><p>A4 · ${money(selected.bw)} ${tr('B&W')} · ${money(selected.color)} ${tr('Colour')}${tr('/page')} · ${totalSource} src → ${totalPlacements} ${tr('placements')} → ${totalSides} ${tr('sides')} · <b>${physicalSheets}</b> sheet${physicalSheets===1?'':'s'}</p>
 ${isManual?`<div class="saBanner"><strong>Manual approval shop</strong> · Submit for counter review before payment (no charge now).</div>`:''}
 ${selected.tiers?.length?'<details><summary>'+tr('Volume pricing')+'</summary>'+selected.tiers.map(t=>row(t.from+'+ '+tr('pages'),money(t.bw)+' / '+money(t.color))).join('')+'</details>':''}
 ${bulk?status('Bulk rate applied'):''}${rows}${mRows}${fee?row('Service fee',money(fee)):''}
 ${review?`<label class="check"><input type="checkbox" ${typeof markConsent!=='undefined'&&markConsent?'checked':''} data-mark-consent="1"><span>SmartMark: add a small 7pt order reference (e.g. F-0001-A · 0 extra sheets; leave unchecked for ${tr('Clean print (no order mark)')})</span></label>${waToken?'<div class="saBanner good"><strong>WhatsApp checkout loaded</strong> · Online payment only (no minimum order).</div>':'<div class="couponBox"><input id="promo" aria-label="Coupon code" placeholder="Coupon code" maxlength="24" value="'+esc(couponText)+'">'+btn('applyCoupon',discount?'Remove':'Apply','outline',ok?'':'disabled')+'</div>'}<div class="offLine"><span>Razorpay</span>${status('Off',false)}</div><small>Seller: <b>${esc(selected.name)}</b> (${esc(selected.pin)}) · PrintFlix fee ₹0 · Gateway baseline 2% + GST pending verification. By continuing you agree to ${link('/terms','Terms')}, ${link('/refund-policy','Refunds')}, ${link('/shipping-delivery','Fulfilment')}, ${link('/payment-policy','Payments')}, &amp; ${link('/privacy','Privacy')} (v2.0-2026-12-15).</small>`:''}
 ${discount?row('Discount','−'+money(discount)):''}<hr>${row('Estimated total',money(ok?grandTotal:0))}${btn(review?'reserve':'checkoutStep:summary',tr(payBtnLabel)+(ok?' · '+money(grandTotal):'')+' '+icon('ArrowRight'),'dark',ok?'':'disabled')}${review&&!isManual?`<div class="partnerPassiveLink"><a href="/partners" target="_blank" rel="noopener noreferrer">${tr('Refer a shop. Earn rewards. Explore the Partner Program.')}</a></div>`:''}${data.phone?btn('forgetGuest','Forget saved guest details','plain'):''}<small>Preview only. Use sample files. Customer checkout is paused. Unsubmitted files expire in 30 minutes.</small>`
 if(review&&!data.checkoutEnabled&&!compactPrint()){const submit=$('#quote').querySelector(':scope > .dark');if(submit)submit.remove()}
 if(compactPrint())compactQuote({ok,grandTotal,review,isManual,totalPlacements,physicalSheets})
}
async function applyPromo(){
 if(deal){deal=null;couponText='';quote();return}
 if(!couponText.trim())throw Error('Enter a coupon code.')
 if(!data.phone)return login(false,applyPromo)
 deal=await api('estimate',requestBody());quote()
}
const resumeFields=['Profile','Experience','Education','Skills']
function resumeForm(){
 const body=field('Full name','person','','required maxlength="65"')+field('Contact details','contact','','required maxlength="90"')+
  resumeFields.map(title=>'<label>'+title+'<textarea rows="3" name="'+title+'" maxlength="700"></textarea></label>').join('')
 return form('compose',body+'<small>One A4 page. Only the finished page is shared when you submit your order.</small><div id="sheetPreview"></div>','Preview A4')
}
function resumePage(f){
 const canvas=document.createElement('canvas')
 canvas.width=1591;canvas.height=2250
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,1591,2250)
 ctx.fillStyle='#0085a0';ctx.fillRect(110,117,95,12)
 let y=225
 function paragraph(value,font,line,color){
  ctx.font=font+' "Segoe UI", sans-serif';ctx.fillStyle=color
  const draw=lineText=>{
   if(y>2130||ctx.measureText(lineText).width>1370)throw Error('Shorten the text or break long lines to fit one page.')
   ctx.fillText(lineText,110,y);y+=line
  }
  for(const part of value.trim().split('\n')){
   let text=''
   for(const word of part.split(/\s+/)){
    const next=text?text+' '+word:word
    if(text&&ctx.measureText(next).width>1370){draw(text);text=word}
    else text=next
   }
   draw(text)
  }
 }
 paragraph(f.elements.person.value,'700 74px',88,'#132338')
 paragraph(f.elements.contact.value,'36px',51,'#384958')
 for(const title of resumeFields){
  const value=f.elements[title].value.trim()
  if(!value)continue
  y+=55;paragraph(title,'700 44px',66,'#00697a')
  paragraph(value,'36px',51,'#182537')
 }
 return canvas
}
function studio(id){
 if(data.cloud&&id==='camera')return startPaperScan()
 if(!path.startsWith('/shop/')&&!path.startsWith('/s/')){
 shopPreference=id
 modal('Choose a shop','<div class="stack">'+shops.filter(x=>x.online).map(s=>btn('pick:'+s.id,esc(s.name)+' · '+money(s.bw)+tr('/page'))).join('')+btn('browse','All shops','dark')+'</div>')
 return
 }
 tool=id;composed=null
 if(data.cloud&&id==='resume')return modal('Resume maker',resumeForm())
 if(id==='files'){document.querySelector('[data-upload="0"]').click();return}
 const img=(label,k,attrs='')=>'<label>'+tr(label)+'<input type="file" accept="image/png,image/jpeg" data-local="1" name="'+k+'" required '+attrs+'></label>'
 const body=id==='id'?img('Front','front')+img('Back','back'):id==='camera'?img('Camera or image','front','capture="environment"'):img('Choose photos','front','multiple')+'<label>'+tr('Photos per sheet')+select('slots',['2','4','6','8','10','12'],'4')+'</label>'
 modal(tr(toolsList.find(t=>t[0]===id)[2]),form('compose',body+'<small>'+(data.cloud?'Prepared on this device. Check the preview before adding it to your order.':'Use sample images only. Review the sheet before uploading.')+'</small><div id="sheetPreview"></div>','Preview A4'))
}
let composed
async function photoPage(f){
 const files=Array.from(f.elements.front.files)
 if(tool==='id')files.push(f.elements.back.files[0])
 const n=tool==='photos'?Number(f.elements.slots.value):files.length
 if(!files.length||files.length>n||files.reduce((v,x)=>v+x.size,0)>1e8)throw Error('Select fewer photos or increase the layout size.')
 const canvas=document.createElement('canvas')
 canvas.width=2480;canvas.height=3508
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,2480,3508)
 const cols=n<=2?1:n>=9?3:2,rows=Math.ceil(n/cols),cw=2280/cols,ch=3308/rows
 for(let i=0;i<n;i++){
 const file=files[i%files.length]
 if(!/^image\/(jpeg|png)$/.test(file.type))throw Error('Use JPG or PNG.')
 const bmp=await createImageBitmap(file)
 const scale=Math.min((tool==='id'?1011:cw-36)/bmp.width,(tool==='id'?638:ch-36)/bmp.height)
 const w=bmp.width*scale,h=bmp.height*scale
 const x=100+(i%cols+.5)*cw-w/2,y=tool==='id'?500+850*i:100+(Math.floor(i/cols)+.5)*ch-h/2
 ctx.drawImage(bmp,x,y,w,h);bmp.close()
 }
 return canvas
}
async function compose(f){
 const canvas=tool==='resume'?resumePage(f):await photoPage(f)
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95))
 if(!blob||!f.isConnected||!dialog.open)return
 composed=new File([blob],tool+'-A4.jpg',{type:'image/jpeg'})
 const el=$('#sheetPreview');el.replaceChildren(canvas);el.insertAdjacentHTML('beforeend',btn('useSheet','Add to order','dark'))
 el.scrollIntoView({block:'nearest'})
}
async function openShopUrl(value,gen){
 const id=shopCode(value,location.origin)
 if(!id)throw Error(qrText('Invalid PrintFlix shop QR.','दुकान का QR अमान्य है।','દુકાનનો QR અમાન્ય છે.'))
 const legacy=/^shop-[a-f0-9]{32}$/.test(id)
 const resolved=window.inkPreview?shop(id):data.cloud&&shop(id)||await v1Get('/v1/public/shops/'+encodeURIComponent(id)).catch(()=>null)
 if(gen!==undefined&&(gen!==cameraGeneration||!dialog.open))return
 if(!resolved||(!legacy&&resolved.id!==id)||!/^[a-z0-9-]{1,90}$/.test(resolved.id)||resolved.banned)throw Error(qrText('Shop unavailable. Check your link or connection.','दुकान उपलब्ध नहीं है। लिंक या इंटरनेट जाँचें।','દુકાન ઉપલબ્ધ નથી. લિંક અથવા ઇન્ટરનેટ તપાસો.'))
 const targetPath='/s/'+resolved.id
 shops=shops.filter(x=>x.id!==resolved.id).concat(resolved);data.shops=shops
 stopCamQr()
 if(selected&&id!==selected.id&&groups.some(g=>g.files.length)){
  const nextShop=shop(id)?.name||id
  return modal('Switch shops?',`<p>You have unsaved print files at <b>${esc(selected.name)}</b>. Switching to <b>${esc(nextShop)}</b> will discard that draft.</p><div class="actions">${btn('close','Keep current draft','outline')}${btn('confirmSwitchShop:'+targetPath,'Switch shop & discard draft','dark')}</div>`)
 }
 dialog.close();go(targetPath)
}
function receipt(o){
 modal('Order receipt','<div class="stack receipt"><h3>PrintFlix · '+esc(shop(o.shop).name)+'</h3>'+row('#'+o.id,date(o.paid))+o.groups.map(g=>row(esc(g.name)+' · '+g.pages+' '+tr('pages'),money(g.amount))).join('')+adjustments(o)+row('Total',money(o.amount))+row('Order status',tr(o.status))+'<small>Demo receipt · No money collected</small>'+btn('printReceipt',icon('Printer')+' Print / Save PDF','dark')+'<a class="receiptPartner" href="https://printflix.in/partners" target="_blank" rel="noopener"><img src="/press.svg" width="88" height="60" alt=""><span><strong>Refer a shop. Earn rewards.</strong><br>See rewards for a first verified plan payment. Pilot payouts are paused.<br><b>printflix.in/partners</b></span></a></div>')
}
function adjustments(o){return (o.fee?row('Service fee',money(o.fee)):'')+(o.discount?row('Discount · '+esc(o.coupon),'−'+money(o.discount)):'')}
