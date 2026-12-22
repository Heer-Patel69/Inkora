function preferenceChoice(){
 try{return globalThis.localStorage?.getItem('pfCookieChoiceV1')}catch{return null}
}
let lang='en'
if(preferenceChoice()==='allow')try{lang=localStorage.getItem('inkora-language')||'en'}catch{}
if(!['en','gu','hi'].includes(lang))lang='en'
const dictionary=new Map(`Find shops|દુકાનો શોધો|दुकानें खोजें
My orders|મારા ઓર્ડર|मेरे ऑर्डर
Plans|પ્લાન|प्लान
Help|મદદ|मदद
Shop owner|દુકાનદાર|दुकानदार
Sign in|લૉગ ઇન|लॉग इन
Account|ખાતું|खाता
Sign out|લૉગ આઉટ|लॉग आउट
Print nearby.|નજીકમાં પ્રિન્ટ કરો.|पास में प्रिंट करें।
Skip the|લાઇનથી|लाइन से
queue.|બચો.|बचें।
Upload your files, pay online and collect your prints at a nearby shop.|ફાઇલો અપલોડ કરો, ઑનલાઇન ચૂકવો અને નજીકની દુકાનેથી પ્રિન્ટ મેળવો.|फ़ाइलें अपलोड करें, ऑनलाइन भुगतान करें और नज़दीकी दुकान से प्रिंट लें।
Enter area, shop or PIN code|વિસ્તાર, દુકાન કે પિન કોડ લખો|इलाका, दुकान या पिन कोड लिखें
Area, shop or PIN code|વિસ્તાર, દુકાન કે પિન કોડ|इलाका, दुकान या पिन कोड
Use my current location|મારું હાલનું સ્થાન વાપરો|मेरी मौजूदा लोकेशन इस्तेमाल करें
Nearby print shops|નજીકની પ્રિન્ટ દુકાનો|नज़दीकी प्रिंट की दुकानें
List|યાદી|सूची
Map|નકશો|नक्शा
Filters|ફિલ્ટર|फ़िल्टर
Nearest|સૌથી નજીક|सबसे पास
Sort by|ક્રમ પસંદ કરો|क्रम चुनें
Shortest wait|સૌથી ઓછી રાહ|सबसे कम इंतज़ार
Lowest B&W price|સૌથી સસ્તી સાદી પ્રિન્ટ|सबसे सस्ती ब्लैक एंड व्हाइट
Show shops|દુકાનો બતાવો|दुकानें दिखाएँ
All shops|બધી દુકાનો|सभी दुकानें
Online only|ફક્ત ઑનલાઇન|सिर्फ़ ऑनलाइन
Clear|સાફ કરો|हटाएँ
shops|દુકાનો|दुकानें
Demo|ડેમો|डेमो
Current location|હાલનું સ્થાન|मौजूदा जगह
Ahmedabad, Gujarat|અમદાવાદ, ગુજરાત|अहमदाबाद, गुजरात
Ahmedabad|અમદાવાદ|अहमदाबाद
Gota|ગોતા|गोता
Sola|સોલા|सोला
Chandlodia|ચાંદલોડિયા|चांदलोडिया
Naranpura|નારણપુરા|नारणपुरा
Navrangpura|નવરંગપુરા|नवरंगपुरा
Memnagar|મેમનગર|मेमनगर
Online|ઑનલાઇન|ऑनलाइन
Offline|ઑફલાઇન|ऑफ़लाइन
Unavailable|ઉપલબ્ધ નથી|उपलब्ध नहीं
min wait|મિનિટની રાહ|मिनट इंतज़ार
B&W|બ્લેક એન્ડ વ્હાઇટ|ब्लैक एंड व्हाइट
Colour|કલર|रंगीन
/page|/પાનું|/पेज
Print here|અહીં પ્રિન્ટ કરો|यहाँ प्रिंट करें
View shop|દુકાન જુઓ|दुकान देखें
No matching shops|કોઈ દુકાન મળી નથી|कोई दुकान नहीं मिली
Try a different area or PIN code.|બીજો વિસ્તાર કે પિન કોડ અજમાવો.|दूसरा इलाका या पिन कोड आज़माएँ।
Show all shops|બધી દુકાનો બતાવો|सभी दुकानें दिखाएँ
Map tiles unavailable. Open a shop in OpenStreetMap.|નકશો ઉપલબ્ધ નથી. OpenStreetMap માં દુકાન જુઓ.|नक्शा उपलब्ध नहीं है। दुकान को OpenStreetMap में खोलें।
Map coordinates unavailable for these shops.|આ દુકાનોનું સ્થાન ઉપલબ્ધ નથી.|इन दुकानों की लोकेशन उपलब्ध नहीं है।
How it works|કેવી રીતે કામ કરે છે|कैसे काम करता है
Choose a shop|દુકાન પસંદ કરો|दुकान चुनें
Compare prices, distance and estimated wait.|ભાવ, અંતર અને અંદાજિત સમયની સરખામણી કરો.|कीमत, दूरी और अनुमानित इंतज़ार की तुलना करें।
Upload and customise|ફાઇલ અને સેટિંગ્સ પસંદ કરો|फ़ाइल और सेटिंग चुनें
Choose your pages, colour and copies. Review the total before paying.|પાનાં, રંગ અને નકલો પસંદ કરો. ચૂકવણી પહેલાં કુલ રકમ જુઓ.|पेज, रंग और कॉपी चुनें। भुगतान से पहले कुल राशि देखें।
Pick up your prints|પ્રિન્ટ લઈ જાઓ|प्रिंट ले जाएँ
Track your order and share the pickup code at the counter.|ઓર્ડર ટ્રૅક કરો અને કાઉન્ટર પર પિકઅપ કોડ બતાવો.|ऑर्डर ट्रैक करें और काउंटर पर पिकअप कोड दिखाएँ।
Own a print shop?|તમારી પ્રિન્ટ દુકાન છે?|क्या आपकी प्रिंट की दुकान है?
Take online orders and track walk-ins with zero walk-in commission.|ઑનલાઇન ઓર્ડર લો. દુકાનના સીધા ઓર્ડર પર શૂન્ય કમિશન.|ऑनलाइन ऑर्डर लें। दुकान पर आए ग्राहकों के ऑर्डर पर शून्य कमीशन।
Compare plans|પ્લાન સરખાવો|प्लान की तुलना करें
Terms & privacy|શરતો અને ગોપનીયતા|शर्तें और गोपनीयता
Admin|એડમિન|एडमिन
PrintFlix · Local demo · Sample shops and simulated payments|PrintFlix · સ્થાનિક ડેમો · નમૂનાની દુકાનો અને ચુકવણી|PrintFlix · लोकल डेमो · नमूना दुकानें और भुगतान
Choose files or drop them here|ફાઇલો પસંદ કરો અથવા અહીં મૂકો|फ़ाइलें चुनें या यहाँ छोड़ें
Print mode|પ્રિન્ટનો પ્રકાર|प्रिंट का प्रकार
Custom|પાનાં પ્રમાણે|पेज के अनुसार
Copies|નકલો|कॉपी
Paper|કાગળ|कागज़
Print pages|પ્રિન્ટ કરવાનાં પાનાં|प्रिंट के पेज
Colour pages|રંગીન પાનાં|रंगीन पेज
All or 1,3-5|બધાં અથવા 1,3-5|सभी या 1,3-5
None or 2,4|કોઈ નહીં અથવા 2,4|कोई नहीं या 2,4
Add print group|પ્રિન્ટ ગ્રુપ ઉમેરો|प्रिंट ग्रुप जोड़ें
Print summary|પ્રિન્ટની વિગતો|प्रिंट का विवरण
Estimated total|અંદાજિત કુલ|अनुमानित कुल
Review order|ઓર્ડર તપાસો|ऑर्डर जाँचें
Demo printing only. Use test files. Unsubmitted uploads expire in 1 hour. Files are deleted after simulated printing.|ડેમો માટે ફક્ત ટેસ્ટ ફાઇલો વાપરો. અધૂરી ફાઇલો એક કલાકમાં અને બાકીની ડેમો પ્રિન્ટ પછી કાઢી નાખવામાં આવે છે.|डेमो में सिर्फ़ टेस्ट फ़ाइलें डालें। अधूरे अपलोड एक घंटे में और बाकी फ़ाइलें डेमो प्रिंट के बाद हटती हैं।
This shop is offline|આ દુકાન ઑફલાઇન છે|यह दुकान ऑफ़लाइन है
Find another shop|બીજી દુકાન શોધો|दूसरी दुकान खोजें
Sign in to PrintFlix|PrintFlix માં લૉગ ઇન કરો|PrintFlix में लॉग इन करें
Sign in with your mobile number to see your print orders.|ઓર્ડર જોવા મોબાઇલ નંબરથી લૉગ ઇન કરો.|ऑर्डर देखने के लिए मोबाइल नंबर से लॉग इन करें।
Mobile number (+91)|મોબાઇલ નંબર (+91)|मोबाइल नंबर (+91)
10-digit mobile number|10 અંકનો મોબાઇલ નંબર|10 अंकों का मोबाइल नंबर
Local demo only. Use test details. The verification code appears here.|સ્થાનિક ડેમો માટે ટેસ્ટ વિગતો વાપરો. કોડ અહીં દેખાશે.|लोकल डेमो में टेस्ट जानकारी डालें। कोड यहीं दिखेगा।
Get demo code|ડેમો કોડ મેળવો|डेमो कोड पाएँ
Verify your details|વિગતો ચકાસો|जानकारी जाँचें
Demo code|ડેમો કોડ|डेमो कोड
Six-digit code|છ અંકનો કોડ|छह अंकों का कोड
Verify|ચકાસો|जाँचें
Preview|પૂર્વદર્શન|पूर्वावलोकन
Review your order|તમારો ઓર્ડર તપાસો|अपना ऑर्डर जाँचें
Total|કુલ|कुल
Pickup code|પિકઅપ કોડ|पिकअप कोड
Cancel order|ઓર્ડર રદ કરો|ऑर्डर रद्द करें
Get help with this order|આ ઓર્ડર માટે મદદ મેળવો|इस ऑर्डर के लिए मदद लें
View order|ઓર્ડર જુઓ|ऑर्डर देखें
No orders yet.|હજી કોઈ ઓર્ડર નથી.|अभी कोई ऑर्डर नहीं है।
Reserved|અનામત|आरक्षित
Queued|કતારમાં|कतार में
Printing|પ્રિન્ટ ચાલુ છે|प्रिंट हो रहा है
Ready|તૈયાર|तैयार
Collected|મળી ગયું|ले लिया
Expired|સમય પૂરો|समय समाप्त
Refunded|રિફંડ થયું|रिफ़ंड हुआ
Bring your print shop online.|તમારી પ્રિન્ટ દુકાન ઑનલાઇન લાવો.|अपनी प्रिंट की दुकान ऑनलाइन लाएँ।
Accept files, manage your queue and track walk-ins in one place.|એક જ જગ્યાએ ફાઇલો સ્વીકારો, કતાર સંભાળો અને દુકાનના ઓર્ડર જુઓ.|एक जगह फ़ाइलें लें, कतार सँभालें और दुकान के ऑर्डर देखें।
Register shop|દુકાન નોંધાવો|दुकान रजिस्टर करें
Owner sign in|માલિક લૉગ ઇન|मालिक लॉग इन
Explore demo shop|ડેમો દુકાન જુઓ|डेमो दुकान देखें
Order workflow|ઓર્ડર પ્રક્રિયા|ऑर्डर की प्रक्रिया
Files uploaded|ફાઇલો અપલોડ થઈ|फ़ाइलें अपलोड हुईं
Payment confirmed|ચુકવણી થઈ|भुगतान हुआ
Ready for pickup|પિકઅપ માટે તૈયાર|पिकअप के लिए तैयार
Choose your plan|તમારો પ્લાન પસંદ કરો|अपना प्लान चुनें
Per shop · Monthly|દુકાન દીઠ · માસિક|प्रति दुकान · मासिक
30-day trial|30 દિવસની ટ્રાયલ|30 दिन का ट्रायल
Try online orders with two printers.|બે પ્રિન્ટર સાથે ઑનલાઇન ઓર્ડર અજમાવો.|दो प्रिंटर के साथ ऑनलाइन ऑर्डर आज़माएँ।
2 active printers|2 સક્રિય પ્રિન્ટર|2 सक्रिय प्रिंटर
1 active printer|1 સક્રિય પ્રિન્ટર|1 सक्रिय प्रिंटर
Starts when your first device connects.|પહેલું ઉપકરણ જોડાતાં શરૂ થાય છે.|पहला डिवाइस जुड़ने पर शुरू होता है।
For a counter with one shared printer.|એક પ્રિન્ટરવાળી દુકાન માટે.|एक प्रिंटर वाली दुकान के लिए।
Replace your printer at no extra cost.|વધારાના ખર્ચ વિના પ્રિન્ટર બદલો.|बिना अतिरिक्त खर्च प्रिंटर बदलें।
For busy shops running several printers.|ઘણાં પ્રિન્ટર ધરાવતી વ્યસ્ત દુકાનો માટે.|कई प्रिंटर वाली व्यस्त दुकानों के लिए।
Add printers for ₹149 each per month.|વધારાના પ્રિન્ટર દીઠ દર મહિને ₹149.|हर अतिरिक्त प्रिंटर के लिए ₹149 प्रति माह।
Start free trial|મફત ટ્રાયલ શરૂ કરો|मुफ़्त ट्रायल शुरू करें
Choose Basic|Basic પસંદ કરો|Basic चुनें
Choose Plus|Plus પસંદ કરો|Plus चुनें
/ month|/ મહિનો|/ महीना
/ 30 days|/ 30 દિવસ|/ 30 दिन
Monthly cost calculator|માસિક ખર્ચ ગણો|मासिक खर्च की गणना
How many printers run at the same time?|એક સાથે કેટલાં પ્રિન્ટર ચાલે છે?|एक साथ कितने प्रिंटर चलते हैं?
Included in every plan|દરેક પ્લાનમાં સામેલ|हर प्लान में शामिल
Your own shop link and QR|દુકાનની પોતાની લિંક અને QR|दुकान का अपना लिंक और QR
Let customers open your shop directly and see your prices.|ગ્રાહકો તમારી દુકાન સીધી ખોલી ભાવ જોઈ શકે છે.|ग्राहक सीधे आपकी दुकान खोलकर भाव देख सकते हैं।
A shared print queue|એક જ પ્રિન્ટ કતાર|एक प्रिंट कतार
Keep walk-ins and online jobs organised without interrupting a running print.|ચાલતી પ્રિન્ટ રોક્યા વિના દુકાન અને ઑનલાઇન ઓર્ડર સંભાળો.|चलता प्रिंट रोके बिना दुकान और ऑनलाइन ऑर्डर सँभालें।
Walk-in analytics|દુકાનના ઓર્ડરનું વિશ્લેષણ|दुकान के ऑर्डर का विश्लेषण
See page counts and estimated revenue. Walk-ins carry zero platform commission.|પાનાં અને અંદાજિત આવક જુઓ. દુકાનના ઓર્ડર પર શૂન્ય કમિશન.|पेज और अनुमानित कमाई देखें। दुकान के ऑर्डर पर शून्य कमीशन।
Payment records|ચુકવણીની નોંધ|भुगतान का रिकॉर्ड
Review online sales and refunds separately from your subscription.|સબ્સ્ક્રિપ્શનથી અલગ ઑનલાઇન વેચાણ અને રિફંડ જુઓ.|सब्सक्रिप्शन से अलग ऑनलाइन बिक्री और रिफ़ंड देखें।
Private files|ખાનગી ફાઇલો|निजी फ़ाइलें
Files are deleted after successful printing. Only order records remain.|સફળ પ્રિન્ટ પછી ફાઇલો કાઢી નાખવામાં આવે છે. ફક્ત ઓર્ડરની નોંધ રહે છે.|सफल प्रिंट के बाद फ़ाइलें हट जाती हैं। सिर्फ़ ऑर्डर का रिकॉर्ड रहता है।
Pickup and support|પિકઅપ અને મદદ|पिकअप और सहायता
Check pickup codes and answer order issues from your dashboard.|ડૅશબોર્ડ પરથી પિકઅપ કોડ તપાસો અને પ્રશ્નોના જવાબ આપો.|डैशबोर्ड से पिकअप कोड जाँचें और सवालों के जवाब दें।
Online orders during trial incur only actual gateway charges. Paid transaction fees are pending confirmation. This demo does not collect money.|ટ્રાયલમાં ફક્ત વાસ્તવિક ગેટવે ખર્ચ લાગશે. પેઇડ પ્લાનની ફી નક્કી થવાની બાકી છે. ડેમોમાં પૈસા લેવાતા નથી.|ट्रायल में सिर्फ़ असली गेटवे खर्च लगेगा। पेड प्लान की लेनदेन फीस तय होनी बाकी है। डेमो में पैसे नहीं लिए जाते।
Frequently asked questions|વારંવાર પૂછાતા પ્રશ્નો|अक्सर पूछे जाने वाले सवाल
When does my trial begin?|ટ્રાયલ ક્યારે શરૂ થશે?|ट्रायल कब शुरू होगा?
Your 30 days start on the first device connection. Registration alone does not start the trial.|પ્રથમ ઉપકરણ જોડાય ત્યારે 30 દિવસ શરૂ થાય છે. ફક્ત નોંધણીથી નહીં.|पहला डिवाइस जुड़ने पर 30 दिन शुरू होते हैं। केवल रजिस्ट्रेशन से नहीं।
Can I replace a printer?|પ્રિન્ટર બદલી શકાય?|क्या प्रिंटर बदल सकते हैं?
Yes. Finish pending jobs first, then change the printer in Printers. Your plan limits simultaneous active printers.|હા. બાકી કામ પૂરું કરી પ્રિન્ટર વિભાગમાં પ્રિન્ટર બદલો. એક સાથે સક્રિય પ્રિન્ટરની મર્યાદા પ્લાન પ્રમાણે છે.|हाँ। बाकी काम पूरा करके प्रिंटर अनुभाग में प्रिंटर बदलें। एक साथ सक्रिय प्रिंटर की सीमा प्लान के अनुसार है।
What happens if I renew early?|વહેલું રિન્યૂ કરું તો શું થાય?|पहले रिन्यू करने पर क्या होगा?
Remaining days carry over. The demo adds 30 days to your current expiry.|બાકી દિવસો જળવાય છે. ડેમોમાં હાલની તારીખથી આગળ 30 દિવસ ઉમેરાય છે.|बाकी दिन जुड़े रहते हैं। डेमो मौजूदा समाप्ति तारीख में 30 दिन जोड़ता है।
What if my shop is busy?|દુકાનમાં ભીડ હોય તો?|दुकान पर भीड़ हो तो?
Pause new orders for 15, 30 or 60 minutes, or until you resume. Paid work stays in the queue.|નવા ઓર્ડર 15, 30 કે 60 મિનિટ અથવા ફરી શરૂ કરો ત્યાં સુધી રોકો. ચૂકવેલા ઓર્ડર કતારમાં રહેશે.|नए ऑर्डर 15, 30 या 60 मिनट या दोबारा शुरू करने तक रोकें। भुगतान वाले ऑर्डर कतार में रहेंगे।
Overview|ઝાંખી|सारांश
Orders|ઓર્ડર|ऑर्डर
Printers|પ્રિન્ટર|प्रिंटर
Offline analytics|ઑફલાઇન આંકડા|ऑफ़लाइन आँकड़े
Payments|ચુકવણી|भुगतान
Subscription|સબ્સ્ક્રિપ્શન|सब्सक्रिप्शन
Settings|સેટિંગ્સ|सेटिंग
Support|મદદ|सहायता
Shop demo · Simulated devices and payments|દુકાન ડેમો · નમૂનાનાં ઉપકરણો અને ચુકવણી|दुकान डेमो · नकली डिवाइस और भुगतान
Today|આજે|आज
Online orders|ઑનલાઇન ઓર્ડર|ऑनलाइन ऑर्डर
Online sales|ઑનલાઇન વેચાણ|ऑनलाइन बिक्री
Walk-in pages|દુકાનના પાનાં|दुकान के पेज
Estimated walk-in revenue|દુકાનની અંદાજિત આવક|दुकान की अनुमानित कमाई
Active printers|સક્રિય પ્રિન્ટર|सक्रिय प्रिंटर
Current orders|ચાલુ ઓર્ડર|मौजूदा ऑर्डर
Pause online orders|ઑનલાઇન ઓર્ડર રોકો|ऑनलाइन ऑर्डर रोकें
Resume orders|ઓર્ડર ફરી શરૂ કરો|ऑर्डर फिर शुरू करें
No pending orders|કોઈ બાકી ઓર્ડર નથી|कोई ऑर्डर बाकी नहीं
New online orders will appear here.|નવા ઑનલાઇન ઓર્ડર અહીં દેખાશે.|नए ऑनलाइन ऑर्डर यहाँ दिखेंगे।
All orders|બધા ઓર્ડર|सभी ऑर्डर
Printer settings|પ્રિન્ટર સેટિંગ્સ|प्रिंटर सेटिंग
View plans|પ્લાન જુઓ|प्लान देखें
Idle|ખાલી|खाली
Walk-in|દુકાન|दुकान
Both|બંને|दोनों
Printer name|પ્રિન્ટરનું નામ|प्रिंटर का नाम
Active|સક્રિય|सक्रिय
Add printer|પ્રિન્ટર ઉમેરો|प्रिंटर जोड़ें
Save printers|પ્રિન્ટર સાચવો|प्रिंटर सहेजें
Walk-in prints|દુકાનની પ્રિન્ટ|दुकान के प्रिंट
Estimated revenue|અંદાજિત આવક|अनुमानित कमाई
Platform fees|પ્લેટફોર્મ ફી|प्लेटफ़ॉर्म शुल्क
Simulate walk-in job|દુકાનનો ડેમો ઓર્ડર|दुकान का डेमो ऑर्डर
day|દિવસ|दिन
days|દિવસ|दिन
Demo payments|ડેમો ચુકવણી|डेमो भुगतान
Gross sales|કુલ વેચાણ|कुल बिक्री
Refunds|રિફંડ|रिफ़ंड
Net before charges|ચાર્જ પહેલાંની રકમ|शुल्क से पहले की राशि
Gateway fees and payouts are not connected.|ગેટવે અને ચુકવણી જોડાયેલાં નથી.|गेटवे और भुगतान जुड़े नहीं हैं।
Shop details|દુકાનની વિગતો|दुकान की जानकारी
Shop name|દુકાનનું નામ|दुकान का नाम
Address|સરનામું|पता
PIN code|પિન કોડ|पिन कोड
B&W per page (₹)|સાદું પાનું (₹)|सादा पेज (₹)
Colour per page (₹)|રંગીન પાનું (₹)|रंगीन पेज (₹)
Save changes|ફેરફાર સાચવો|बदलाव सहेजें
Shop QR|દુકાનનો QR|दुकान का QR
Open local storefront|સ્થાનિક દુકાન ખોલો|लोकल दुकान खोलें
This link works on this computer only.|આ લિંક ફક્ત આ કમ્પ્યુટર પર ચાલે છે.|यह लिंक केवल इस कंप्यूटर पर चलता है।
Open a ticket|ટિકિટ ખોલો|टिकट खोलें
Message|સંદેશ|संदेश
Submit|મોકલો|भेजें
Shop owner sign in|દુકાનદાર લૉગ ઇન|दुकानदार लॉग इन
Register your shop|દુકાન નોંધાવો|दुकान रजिस्टर करें
Email address|ઈમેલ સરનામું|ईमेल पता
Address with city|શહેર સાથે સરનામું|शहर सहित पता
Connect your first printer|પહેલું પ્રિન્ટર જોડો|पहला प्रिंटर जोड़ें
Connect demo device|ડેમો ઉપકરણ જોડો|डेमो डिवाइस जोड़ें
Start your 30-day trial with a simulated Windows connection.|ડેમો Windows કનેક્શનથી 30 દિવસની ટ્રાયલ શરૂ કરો.|डेमो Windows कनेक्शन से 30 दिन का ट्रायल शुरू करें।
Current plan|હાલનો પ્લાન|मौजूदा प्लान
Trial used|ટ્રાયલ વપરાઈ|ट्रायल पूरा
Review plan|પ્લાન તપાસો|प्लान जाँचें
Plan|પ્લાન|प्लान
Simulate renewal|ડેમો રિન્યૂ કરો|डेमो रिन्यू करें
Demo renewal adds 30 days. No money will be charged.|ડેમોમાં 30 દિવસ ઉમેરાશે. પૈસા નહીં લેવાય.|डेमो में 30 दिन जुड़ेंगे। पैसे नहीं लगेंगे।
How printing works|પ્રિન્ટ કેવી રીતે થાય છે|प्रिंट कैसे होता है
My orders & support|મારા ઓર્ડર અને મદદ|मेरे ऑर्डर और सहायता
Pickup, cancellation & privacy|પિકઅપ, રદ અને ગોપનીયતા|पिकअप, रद्द करना और गोपनीयता
Scan documents|દસ્તાવેજ સ્કૅન કરો|दस्तावेज़ स्कैन करें
Scan a document|દસ્તાવેજ સ્કૅન કરો|दस्तावेज़ स्कैन करें
Camera · Multi-page PDF|કૅમેરા · બહુ-પૃષ્ઠ PDF|कैमरा · मल्टी-पेज PDF
Capture|ફોટો લો|फ़ोटो लें
Flip camera|કૅમેરા બદલો|कैमरा बदलें
Use photo|ફોટો પસંદ કરો|फ़ोटो चुनें
Auto edges|આપમેળે કિનારીઓ|अपने आप किनारे चुनें
Full image|આખો ફોટો|पूरी फ़ोटो
Keep page|પૃષ્ઠ રાખો|पेज रखें
Retake|ફરી લો|फिर से लें
Drag the four corners to the paper edges.|ચારેય ખૂણા કાગળની ધાર સુધી ખેંચો.|चारों कोनों को कागज़ के किनारों तक खींचें।
+ Scan next page|+ આગળનું પૃષ્ઠ સ્કૅન કરો|+ अगला पेज स्कैन करें
Save PDF|PDF સાચવો|PDF सेव करें
Choose a print shop|પ્રિન્ટની દુકાન પસંદ કરો|प्रिंट की दुकान चुनें
Use my location|મારું સ્થાન વાપરો|मेरी लोकेशन इस्तेमाल करें
Back to pages|પૃષ્ઠો પર પાછા જાઓ|पेज पर वापस जाएँ
Checking printer and rates…|પ્રિન્ટર અને દર તપાસી રહ્યા છીએ…|प्रिंटर और दाम देख रहे हैं…
Your customers order.|તમારા ગ્રાહકો ઓર્ડર આપે.|आपके ग्राहक ऑर्डर दें।
Your printers do the work.|તમારા પ્રિન્ટર કામ કરે.|आपके प्रिंटर काम करें।
See how it works|કેવી રીતે કામ કરે છે|कैसे काम करता है
Register your shop|તમારી દુકાન નોંધાવો|अपनी दुकान रजिस्टर करें
The right plan for the way you print.|તમારી પ્રિન્ટ માટે યોગ્ય પ્લાન.|अपनी प्रिंटिंग के लिए सही प्लान चुनें।
Close|બંધ કરો|बंद करें
Saved|સાચવ્યું|सहेजा गया`.split('\n').map(line=>{const [k,...v]=line.split('|');return [k,v]}))
function tr(key){
 return lang==='en'?key:dictionary.get(key)?.[lang==='gu'?0:1]||key
}
function localize(node){
 if(lang==='en'||node.nodeType!==1||node.closest('[translate=no],svg,script,style'))return
 for(const attr of ['aria-label','placeholder'])if(node.hasAttribute(attr))node.setAttribute(attr,tr(node.getAttribute(attr)))
 for(const child of node.childNodes){
 if(child.nodeType===1)localize(child)
 if(child.nodeType===3){
 const key=child.nodeValue.trim()
 if(key&&dictionary.has(key))child.nodeValue=child.nodeValue.replace(key,tr(key))
 }
 }
}
function languageMenu(){
 return '<select id="language" aria-label="Language" translate="no">'+Object.entries({en:'English',gu:'ગુજરાતી',hi:'हिन्दी'}).map(([k,v])=>'<option value="'+k+'" '+(k===lang?'selected':'')+'>'+v+'</option>').join('')+'</select>'
}
if(typeof MutationObserver!=='undefined'){
 document.documentElement.lang=lang
 new MutationObserver(records=>{
 if(lang==='en')return
 for(const r of records)for(const n of r.addedNodes)if(n.isConnected)localize(n.nodeType===3?r.target:n)
 }).observe(document.body,{childList:true,subtree:true})
}

