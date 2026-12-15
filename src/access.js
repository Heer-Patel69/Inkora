for(const line of `Test the full workflow before paying.|ચૂકવણી પહેલાં આખી પ્રક્રિયા અજમાવો.|भुगतान से पहले पूरी प्रक्रिया आज़माएँ।
Run a single-printer shop at a fixed monthly price.|એક પ્રિન્ટર માટે નક્કી માસિક ભાવ.|एक प्रिंटर वाली दुकान के लिए तय मासिक खर्च।
Handle multiple jobs in parallel.|એક સાથે અનેક કામ સંભાળો.|एक साथ कई काम सँभालें।
No platform commission during trial|ટ્રાયલમાં પ્લેટફોર્મ કમિશન નહીં|ट्रायल में प्लेटफ़ॉर्म कमीशन नहीं
One queue for online and walk-in jobs|ઑનલાઇન અને દુકાન માટે એક કતાર|ऑनलाइन और दुकान की एक कतार
Add extra printers for ₹149 each per month|વધારાના પ્રિન્ટર દીઠ ₹149 માસિક|हर अतिरिक्त प्रिंटर ₹149 प्रति माह
No extra printer slots|વધારાના પ્રિન્ટર સ્લોટ નથી|अतिरिक्त प्रिंटर स्लॉट नहीं
Unlimited printer replacements|અમર્યાદિત પ્રિન્ટર બદલી|प्रिंटर बदलने पर कोई सीमा नहीं
Shop link, QR code and A4 posters|દુકાનની લિંક, QR અને A4 પોસ્ટર|दुकान का लिंक, QR और A4 पोस्टर
Online orders and pickup codes|ઑનલાઇન ઓર્ડર અને પિકઅપ કોડ|ऑनलाइन ऑर्डर और पिकअप कोड
Bulk rates, duplex pricing and coupons|જથ્થાના ભાવ, બંને બાજુના દર અને કૂપન|थोक भाव, दोनों तरफ़ की दरें और कूपन
Walk-in tracking with zero commission|દુકાનના ઓર્ડર પર શૂન્ય કમિશન|दुकान के ऑर्डर पर शून्य कमीशन
Profit estimates and CSV exports|નફાનો અંદાજ અને CSV નિકાસ|लाभ का अनुमान और CSV रिपोर्ट
Refund records and order support|રિફંડ નોંધ અને ઓર્ડર માટે મદદ|रिफ़ंड रिकॉर्ड और ऑर्डर सहायता
Included features|મળતી સુવિધાઓ|शामिल सुविधाएँ
Only gateway charges apply to online orders.|ઑનલાઇન ઓર્ડર પર ફક્ત ગેટવે ચાર્જ.|ऑनलाइन ऑर्डर पर सिर्फ़ गेटवे शुल्क।
Online transaction charges are separate. Final rate pending.|ઑનલાઇન ચાર્જ અલગ છે. દર નક્કી થવાનો બાકી છે.|ऑनलाइन शुल्क अलग है। दर तय होनी बाकी है।
Keep one printer for colour and another for B&W. Three active printers cost ₹548 per month.|કલર અને સાદી પ્રિન્ટ માટે અલગ પ્રિન્ટર રાખો. ત્રણનો માસિક ખર્ચ ₹548.|रंगीन और सादे प्रिंट के लिए अलग प्रिंटर रखें। तीन का मासिक खर्च ₹548।
One printer handles both types of orders in turn. Choose Plus to run two at once.|એક પ્રિન્ટર બંને પ્રકારના ઓર્ડર વારાફરતી કરે છે. બે માટે Plus પસંદ કરો.|एक प्रिंटर बारी-बारी से दोनों तरह के ऑर्डर करता है। दो के लिए Plus चुनें।
Your prints, in one place.|તમારી પ્રિન્ટ એક જગ્યાએ.|आपके प्रिंट एक जगह।
Your shop, at a glance.|તમારી દુકાન એક નજરે.|आपकी दुकान एक नज़र में।
Manage orders, prices and pickup from one dashboard.|ઓર્ડર, ભાવ અને પિકઅપ એક જગ્યાએ સંભાળો.|ऑर्डर, भाव और पिकअप एक जगह सँभालें।
Track orders, check pickup codes and view receipts.|ઓર્ડર, પિકઅપ કોડ અને રસીદ જુઓ.|ऑर्डर, पिकअप कोड और रसीद देखें।
Customer|ગ્રાહક|ग्राहक
Switch account type|ખાતાનો પ્રકાર બદલો|खाते का प्रकार बदलें`.split('\n')){const [k,...v]=line.split('|');dictionary.set(k,v)}
function inclusions(i){
 const items=['Shop link, QR code and A4 posters','Online orders and pickup codes','Bulk rates, duplex pricing and coupons','Walk-in tracking with zero commission','Profit estimates and CSV exports','Refund records and order support','Unlimited printer replacements']
 items.unshift(['No platform commission during trial','One queue for online and walk-in jobs','Add extra printers for ₹149 each per month'][i])
 return '<div class="included"><b>'+tr('Included features')+'</b>'+items.map(t=>'<div>'+icon('Check',16)+'<span>'+tr(t)+'</span></div>').join('')+(i<2?'<div class="excluded">'+icon('Minus',16)+tr('No extra printer slots')+'</div>':'')+'</div><small class="charge">'+tr(i?'Online transaction charges are separate. Final rate pending.':'Only gateway charges apply to online orders.')+'</small>'
}
function access(merchant,reg,allowSwitch,emp=false){
 const remembered=typeof localStorage==='undefined'?{}:JSON.parse(localStorage.getItem('inkGuest')||'{}')
 const title=emp?'Employee invite sign in':merchant?(reg?'Register your shop':'Shop owner sign in'):'Sign in to InkOra'
 const refPreset=typeof URLSearchParams!=='undefined'&&typeof location!=='undefined'?new URLSearchParams(location.search||'').get('ref')||'':''
 const inputs=data.v2&&merchant?field('Email','login','','type="email" required')+field('Password','password','','type="password" minlength="10" required')+(reg?field('Shop business name','name')+field('Address','address')+field('City or town','city')+field('PIN code','pin','','required pattern="[1-9][0-9]{5}"')+field('State','region')+field('Owner full name','ownerName')+field('Mobile','phone')+field('Partner code (optional)','partnerCode',refPreset,'maxlength="40"')+'<label class="check"><input type="checkbox" required name="termsAccepted">I accept the <a href="/terms" target="_blank">Terms</a> and Merchant Agreement</label>':''):merchant?field('Email address','login','','required type="email" autocomplete="email" placeholder="shop@example.com"')+(reg?field('Shop name','name')+field('Partner code (optional)','partnerCode',refPreset,'maxlength="10"')+field('Address with city','address')+field('PIN code','pin','','required pattern="[0-9]{6}"')+'<label class="check"><input type="checkbox" name="termsAccepted" value="true" checked required><span>I agree to InkOra <a href="/terms" target="_blank">Terms</a>, <a href="/shop-agreement" target="_blank">Merchant Agreement</a> &amp; <a href="/privacy" target="_blank">Privacy</a></span></label>':''):field('Mobile number (+91)','login','','required inputmode="numeric" autocomplete="tel-national" pattern="[6-9][0-9]{9}" placeholder="10-digit mobile number"')
 return `<div class="access"><section><div class="brandMini"><img src="/logo.svg" alt="">InkOra</div><h2>${tr(merchant||emp?'Your shop, at a glance.':'Your prints, in one place.')}</h2><img class="art" src="/press.svg" alt=""><p>${tr(merchant||emp?'Manage orders, prices and pickup from one dashboard.':'Track orders, check pickup codes and view receipts.')}</p></section><div class="accessForm stack">
 ${allowSwitch?'<div class="toggle">'+btn('access:customer','Customer',merchant||emp?'':'activeView')+btn('access:owner','Shop owner',merchant||emp?'activeView':'')+'</div>':''}
 <h2>${tr(title)}</h2>${emp?form('acceptInvite',field('Single-use invite token','token','','required')+'<small>Ask your shop owner under Team for an employee invite token.</small>','Accept invite'):!merchant?form('guest',field('Your name','name',data.guestName||remembered.name,'required minlength="2" maxlength="70" autocomplete="name"')+field('Mobile number (+91)','mobile',data.phone||remembered.mobile,'required pattern="[6-9][0-9]{9}" inputmode="numeric"')+'<small>For pickup only. Unverified mobile is never used as an identity credential or cross-order lookup. <a href="/privacy" target="_blank">Privacy</a> &amp; <a href="/terms" target="_blank">Terms</a></small><label class="check"><input type="checkbox" name="remember">Remember on this browser</label>','Continue')+(remembered.name||remembered.mobile||data.phone?btn('forgetGuest','Forget saved details','plain'):''):form('otp',inputs+'<small>Local demo only. Use test details. Commercial activation requires KYC. <a href="/terms" target="_blank">Terms &amp; privacy</a></small>','Get demo code '+icon('ArrowRight'))}
 ${merchant||emp?'<div class="actions">'+btn(reg?'access:owner':'access:register',reg?'Owner sign in':'Register shop','plain')+btn('access:employee','Employee login','plain')+link('/partners','Partner login','plain')+'</div>':''}</div></div>`
}
function login(merchant=false,next,reg=false,emp=false){
 afterLogin=next
 modal('',access(merchant,reg,!next,emp))
}

