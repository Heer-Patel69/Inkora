let cameraGeneration=0,readTimer,cameraFacing='environment',torchOn=false
function qrText(en,hi,gu){return lang==='hi'?hi:lang==='gu'?gu:en}
function stopCamQr(){
 cameraGeneration++
 clearTimeout(readTimer)
 camStream?.getTracks().forEach(t=>t.stop())
 camStream=null;torchOn=false
 const v=dialog.querySelector?.('#qrVideo')
 if(v){v.pause?.();v.srcObject=null}
 dialog.classList?.remove('qrScanner')
}
const printSites=['https://printflix.in','https://printflix.pages.dev','https://www.printflix.in']
function shopCode(raw,origin){
 raw=String(raw||'').trim()
 if(/^[a-z0-9-]{1,90}$/i.test(raw))return raw.toLowerCase()
 let u
 try{u=new URL(raw,origin)}catch{return null}
 if(u.origin!==origin&&!(printSites.includes(origin)&&printSites.includes(u.origin)))return null
 if(u.username||u.password||u.search||u.hash||!/^https?:$/.test(u.protocol))return null
 return /^\/(?:shop|s)\/([a-z0-9-]{1,90})\/?$/.exec(u.pathname)?.[1]||null
}
function qrMessage(message){
 const label=$('#qrStatus')
 if(label)label.textContent=message
}
async function startScanner(facing='environment'){
 stopCamQr()
 cameraFacing=facing
 const gen=cameraGeneration
 const t=qrText
 modal(t('Scan shop QR','दुकान का QR स्कैन करें','દુકાનનો QR સ્કેન કરો'),
 '<div class="stack"><div class="finder"><video id="qrVideo" playsinline autoplay muted></video><span></span></div>'+
 '<div role="status" id="qrStatus">'+t('Starting camera…','कैमरा चालू हो रहा है…','કૅમેરો શરૂ થઈ રહ્યો છે…')+'</div>'+
 '<div class="actions">'+btn('retryQr',t('Retry','फिर कोशिश करें','ફરી પ્રયાસ કરો'))+
 btn('flipQr',t('Switch camera','कैमरा बदलें','કૅમેરો બદલો'),'outline','hidden')+
 btn('lightQr',t('Torch','टॉर्च','ટોર્ચ'),'outline','hidden aria-pressed="false"')+'</div>'+
 '<details><summary>'+t('Enter a shop link or code','दुकान का लिंक या कोड डालें','દુકાનની લિંક અથવા કોડ નાખો')+'</summary>'+
 form('qrLink',field(t('Shop link or code','लिंक या कोड','લિંક અથવા કોડ'),'url'),t('Open shop','दुकान खोलें','દુકાન ખોલો'))+'</details>'+
 btn('findQr',t('Find shops','दुकानें खोजें','દુકાનો શોધો'),'plain')+'</div>')
 dialog.classList.add('qrScanner')
 dialog.querySelector('button').focus()
 const video=$('#qrVideo')
 const active=()=>gen===cameraGeneration&&dialog.open&&video.isConnected&&!document.hidden
 try{
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error()
 const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:1280}}})
 if(!active()){stream.getTracks().forEach(tr=>tr.stop());return}
 camStream=stream;video.muted=true;video.playsInline=true;video.srcObject=stream;await video.play()
 if(!active())return
 const track=stream.getVideoTracks()[0]
 track.onended=()=>{if(active()){qrMessage('Camera stopped. Tap Retry to resume.');video.hidden=true}}
 let caps={}
 try{caps=track.getCapabilities?.()||{}}catch{}
 dialog.querySelector('[data-act="lightQr"]').hidden=!caps.torch
 const list=await navigator.mediaDevices.enumerateDevices?.().catch(()=>[])||[]
 if(!active())return
 dialog.querySelector('[data-act="flipQr"]').hidden=list.filter(d=>d.kind==='videoinput').length<2
 qrMessage(t('Point your camera at the PrintFlix shop QR.','कैमरा दुकान के PrintFlix QR पर रखें।','કૅમેરો દુકાનના PrintFlix QR સામે રાખો.'))
 let native
 try{if(window.BarcodeDetector)native=new BarcodeDetector({formats:['qr_code']})}catch{}
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
 let lastBad='',retryAt=0
 async function read(){
 if(!active())return
 let raw
 if(video.readyState>=2){
 if(native)try{raw=(await native.detect(video))[0]?.rawValue}catch{native=null}
 if(!raw&&window.jsQR&&video.videoWidth){
 const scale=Math.min(1,850/Math.max(video.videoWidth,video.videoHeight))
 canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale)
 ctx.drawImage(video,0,0,canvas.width,canvas.height)
 const frame=ctx.getImageData(0,0,canvas.width,canvas.height)
 raw=window.jsQR(frame.data,frame.width,frame.height)?.data
 }
 }
 if(!active())return
 if(raw&&(raw!==lastBad||Date.now()>=retryAt)){
  try{
   if(raw===location.origin+'/partners'||(printSites.includes(location.origin)&&printSites.some(site=>raw===site+'/partners'))){stopCamQr();dialog.close();go('/partners');return}
   qrMessage('Opening shop…')
   await openShopUrl(raw,gen);return
  }catch(e){
   if(!active())return
   lastBad=raw;retryAt=Date.now()+4000;qrMessage(e.message+' Keep scanning or tap Retry.')
  }
 }
 readTimer=setTimeout(()=>read().catch(()=>{if(active()){stopCamQr();qrMessage(t('Retry scanning','फिर स्कैन करें','ફરી સ્કેન કરો'))}}),260)
 }
 await read()
 }catch(e){
 if(!active())return
 stopCamQr()
 qrMessage(e.name==='NotAllowedError'?t('Allow camera access in browser settings and retry.','ब्राउज़र में कैमरे की अनुमति दें और फिर कोशिश करें।','બ્રાઉઝરમાં કૅમેરાની મંજૂરી આપીને ફરી પ્રયાસ કરો.'):t('Camera unavailable. Retry or enter the shop code.','कैमरा उपलब्ध नहीं है। दुकान का कोड डालें।','કૅમેરો ઉપલબ્ધ નથી. દુકાનનો કોડ નાખો.'))
 }
}
async function toggleQrLight(button){
 const track=camStream?.getVideoTracks()[0]
 if(!track)return
 await track.applyConstraints({advanced:[{torch:!torchOn}]})
 torchOn=!torchOn;button.setAttribute('aria-pressed',String(torchOn))
}
window.addEventListener?.('pagehide',stopCamQr)
document.addEventListener?.('visibilitychange',()=>{
 if(dialog.open&&$('#qrVideo')){
  if(document.hidden){stopCamQr();qrMessage('Camera paused')}
  else startScanner(cameraFacing)
 }
})
