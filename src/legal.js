const LEGAL_META = {
  version: 'v1-2026-12-14',
  effectiveDate: '2026-12-14',
  status: {
    en: 'Draft · Pending legal counsel & localization consistency review (no claim of final legal compliance as-is).',
    hi: 'प्रारूप (ड्राफ़्ट) · कानूनी और अनुवाद समीक्षा लंबित (वर्तमान रूप में अंतिम अनुपालन का दावा नहीं)।',
    gu: 'ડ્રાફ્ટ · કાનૂની અને ભાષાંતર સમીક્ષા બાકી (હાલના સ્વરૂપમાં અંતિમ પાલનનો દાવો નથી).'
  }
}

const LEGAL_PAGES = [
  {
    slug: 'terms',
    title: { en: 'Terms of Service', hi: 'सेवा की शर्तें', gu: 'સેવાની શરતો' },
    body: {
      en: [
        'InkOra connects guest customers with independent print shops. Each shop location is responsible for printing fulfilment and local seller disclosures.',
        'Platform transaction commission on customer print orders is ₹0. Gateway fees (baseline 2% + GST discussed, unverified) and route/payout charges are governed by verified provider contracts.',
        'By registering a shop, participating as a partner, or placing an order, you acknowledge policy version v1-2026-12-14.'
      ],
      hi: [
        'InkOra ग्राहकों को स्वतंत्र प्रिंट दुकानों से जोड़ता है। प्रत्येक दुकान प्रिंटिंग पूर्ति और स्थानीय विक्रेता विवरण के लिए उत्तरदायी है।',
        'ग्राहक प्रिंट ऑर्डर पर प्लेटफ़ॉर्म कमीशन ₹0 है। पेमेंट गेटवे शुल्क (2% + GST आधारभूत चर्चा, अपुष्ट) सत्यापित अनुबंध के अधीन हैं।',
        'दुकान पंजीकरण, पार्टनर आवेदन या ऑर्डर करने पर नीति संस्करण v1-2026-12-14 का रिकॉर्ड दर्ज होता है।'
      ],
      gu: [
        'InkOra ગ્રાહકોને સ્વતંત્ર પ્રિન્ટ દુકાનો સાથે જોડે છે. દરેક દુકાન પ્રિન્ટિંગ પૂર્તિ અને વિક્રેતા વિગતો માટે જવાબદાર છે.',
        'ગ્રાહક પ્રિન્ટ ઓર્ડર પર પ્લેટફોર્મ કમિશન ₹0 છે. પેમેન્ટ ગેટવે ચાર્જ (2% + GST અંદાજ, અપુષ્ટ) ચકાસાયેલા કરારને આધીન છે.',
        'દુકાન નોંધણી, પાર્ટનર અરજી કે ઓર્ડર કરવાથી નીતિ આવૃત્તિ v1-2026-12-14 નો સ્વીકાર નોંધાય છે.'
      ]
    }
  },
  {
    slug: 'privacy',
    title: { en: 'Privacy Policy', hi: 'गोपनीयता नीति', gu: 'ગોપનીયતા નીતિ' },
    body: {
      en: [
        'Customers order via shop QR with display name and mobile number without mandatory OTP; customer phone numbers are unverified, never act as identity credentials, and appear masked to shops.',
        'Uploaded files are temporary, encrypted at rest, and deleted upon completion, expiry (30 min unpaid draft), or cancellation. Admins do not inspect document content.',
        'Partners see referred shop business contact details and subscription expiry/status only—never customer personal data, uploaded files, bank data, or shop print revenue.'
      ],
      hi: [
        'ग्राहक बिना अनिवार्य OTP के नाम और मोबाइल नंबर से QR ऑर्डर कर सकते हैं; मोबाइल नंबर अपुष्ट रहता है, पहचान प्रमाण नहीं है, और दुकान को छिपे हुए (मास्क्ड) रूप में दिखता है।',
        'अपलोड की गई फ़ाइलें अस्थायी और एन्क्रिप्टेड होती हैं तथा प्रिंट पूर्ण, रद्द या 30 मिनट में अप्रयुक्त रहने पर हटा दी जाती हैं। एडमिन दस्तावेज़ सामग्री नहीं देख सकते।',
        'पार्टनर को केवल रेफ़र की गई दुकान का व्यावसायिक संपर्क और सब्सक्रिप्शन स्थिति दिखती है—ग्राहक डेटा, फ़ाइलें या प्रिंट आय कभी नहीं।'
      ],
      gu: [
        'ગ્રાહકો ફરજિયાત OTP વિના નામ અને મોબાઇલ દ્વારા QR ઓર્ડર કરી શકે છે; મોબાઇલ નંબર ચકાસ્યા વિનાનો છે, ઓળખ દસ્તાવેજ નથી અને દુકાનને માસ્ક્ડ સ્વરૂપમાં દેખાય છે.',
        'અપલોડ કરેલી ફાઇલો હંગામી અને એન્ક્રિપ્ટેડ હોય છે અને પ્રિન્ટ પૂર્ણ, રદ કે 30 મિનિટમાં ન વપરાય તો દૂર કરાય છે. એડમિન ફાઇલની સામગ્રી જોઈ શકતા નથી.',
        'પાર્ટનરને ફક્ત રેફર કરેલી દુકાનનો વ્યવસાયિક સંપર્ક અને પ્લાન સ્થિતિ જ દેખાય છે—ગ્રાહક માહિતી, ફાઇલો કે પ્રિન્ટ આવક ક્યારેય નહીં.'
      ]
    }
  },
  {
    slug: 'refunds',
    title: { en: 'Cancellation & Refund Policy', hi: 'रद्दीकरण और रिफ़ंड नीति', gu: 'રદ્દ અને રિફંડ નીતિ' },
    body: {
      en: [
        'Customers may cancel eligible orders before physical printing begins. Discretionary cancellation is closed once physical printing starts.',
        '15-minute no-start timeout triggers an automatic eligible full refund. Partial failures receive reprint or partial refund capped at captured minus prior refunds; quality disputes allow free reprint.',
        'Voluntary cancellation fee deductions and any proposed 6% penalty are NOT approved or active.'
      ],
      hi: [
        'भौतिक प्रिंटिंग शुरू होने से पहले ग्राहक ऑर्डर रद्द कर सकते हैं। प्रिंट शुरू होने के बाद स्वैच्छिक रद्दीकरण उपलब्ध नहीं है।',
        '15 मिनट तक प्रिंट शुरू न होने पर स्वतः पूर्ण पात्र रिफ़ंड मिलता है। आंशिक विफलता पर रीप्रिंट या शेष कैप्चर्ड राशि तक आंशिक रिफ़ंड मिलता है।',
        'स्वैच्छिक रद्दीकरण पर शुल्क कटौती और प्रस्तावित 6% पेनल्टी अनुमोदित या सक्रिय नहीं है।'
      ],
      gu: [
        'પ્રત્યક્ષ પ્રિન્ટિંગ શરૂ થાય તે પહેલાં ગ્રાહક ઓર્ડર રદ કરી શકે છે. પ્રિન્ટ શરૂ થયા પછી સ્વૈચ્છિક રદ માન્ય નથી.',
        '15 મિનિટમાં પ્રિન્ટ શરૂ ન થાય તો આપમેળે સંપૂર્ણ પાત્ર રિફંડ મળે છે. આંશિક ખામી પર રીપ્રિન્ટ અથવા અગાઉના રિફંડ બાદ કરેલી મર્યાદામાં આંશિક રિફંડ મળે છે.',
        'સ્વૈચ્છિક રદ પર ચાર્જ કપાત કે સૂચિત 6% દંડ મંજૂર કે સક્રિય નથી.'
      ]
    }
  },
  {
    slug: 'fulfilment',
    title: { en: 'Printing & Fulfilment Policy', hi: 'प्रिंटिंग और पूर्ति नीति', gu: 'પ્રિન્ટિંગ અને પૂર્તિ નીતિ' },
    body: {
      en: [
        'Pickups use the 4-digit pickup code within 3 days of completion; uncollected prints carry no refund.',
        'Maximum 100 MB per print group. Windows Agent never auto-reprints a job with uncertain physical spool output without confirmation.',
        'Ordinary Windows printing on the shop computer is never blocked by InkOra.'
      ],
      hi: [
        'प्रिंट पूर्ण होने के 3 दिनों के भीतर 4-अंकीय पिकअप कोड से ऑर्डर लेना होगा; न लिए गए प्रिंट पर रिफ़ंड नहीं है।',
        'प्रति प्रिंट समूह अधिकतम 100 MB सीमा है। अनिश्चित भौतिक आउटपुट वाले जॉब का विंडोज़ एजेंट स्वतः रीप्रिंट नहीं करता।',
        'दुकान कंप्यूटर की सामान्य विंडोज़ प्रिंटिंग InkOra द्वारा कभी अवरुद्ध नहीं की जाती।'
      ],
      gu: [
        'પ્રિન્ટ પૂર્ણ થયાના 3 દિવસમાં 4-અંકના પિકઅપ કોડથી ઓર્ડર મેળવવો રહેશે; ન લીધેલા પ્રિન્ટ પર રિફંડ નથી.',
        'દરેક પ્રિન્ટ જૂથ માટે મહત્તમ 100 MB મર્યાદા છે. અનિશ્ચિત ભૌતિક આઉટપુટ પર વિન્ડોઝ એજન્ટ આપમેળે રીપ્રિન્ટ કરતો નથી.',
        'દુકાનના કમ્પ્યુટરની સામાન્ય વિન્ડોઝ પ્રિન્ટિંગ InkOra દ્વારા ક્યારેય બંધ થતી નથી.'
      ]
    }
  },
  {
    slug: 'shop-agreement',
    title: { en: 'Print Shop Agreement', hi: 'प्रिंट दुकान अनुबंध', gu: 'પ્રિન્ટ દુકાન કરાર' },
    body: {
      en: [
        'Shop registration grants an automatic 30-day free trial for one location. Payment readiness / Route linked accounts require separate KYC approval.',
        'Print revenue belongs to the shop minus applicable payment provider/Route charges; Inkora takes ₹0 print transaction fee.',
        'Shop owners set B&W/colour rates and control employee permissions (employees cannot change pricing or initiate discretionary refunds/withdrawals).'
      ],
      hi: [
        'पंजीकरण पर एक दुकान स्थान के लिए स्वतः 30 दिन का निःशुल्क ट्रायल मिलता है। पेमेंट लिंकिंग के लिए अलग KYC अनुमोदन आवश्यक है।',
        'प्रिंटिंग की आय लागू गेटवे शुल्क घटाकर दुकान की है; InkOra प्रिंट लेनदेन पर ₹0 शुल्क लेता है।',
        'दुकान मालिक दरें तय करता है और कर्मचारियों की अनुमति नियंत्रित करता है।'
      ],
      gu: [
        'નોંધણી પર એક દુકાન માટે આપમેળે 30 દિવસની મફત ટ્રાયલ મળે છે. પેમેન્ટ લિંકિંગ માટે અલગ KYC મંજૂરી જરૂરી છે.',
        'પ્રિન્ટિંગ આવક લાગુ ગેટવે ચાર્જ બાદ કરતાં દુકાનની છે; InkOra પ્રિન્ટ વ્યવહાર પર ₹0 કમિશન લે છે.',
        'દુકાન માલિક ભાવ નક્કી કરે છે અને કર્મચારીની પરવાનગી નિયંત્રિત કરે છે.'
      ]
    }
  },
  {
    slug: 'subscription',
    title: { en: 'Subscription & Renewal Terms', hi: 'सदस्यता और नवीनीकरण शर्तें', gu: 'સબ્સ્ક્રિપ્શન અને રિન્યુઅલ શરતો' },
    body: {
      en: [
        'Seed catalog: Cyan ₹99/mo (₹990/yr, ₹1,980 lifetime, 1 PC / 1 printer), Magenta ₹399/mo (₹3,990/yr, ₹7,980 lifetime, 2 PCs / 4 printers), Yellow ₹999/mo (₹9,990/yr, ₹19,980 lifetime, unlimited), plus ₹29 1-day pass. No ₹299 plan.',
        'Extra printer ₹149/mo and extra PC ₹99/mo (not needed on Yellow) can apply immediately prorated or at next renewal. 3-day grace follows expiry while login and historical exports remain available.',
        'Lifetime scope, tax/GST invoicing, and renewal notice mandates remain TBD before production activation.'
      ],
      hi: [
        'प्लान: Cyan ₹99/माह (1 PC/1 प्रिंटर), Magenta ₹399/माह (2 PC/4 प्रिंटर), Yellow ₹999/माह (असीमित), तथा ₹29 एक-दिन पास। ₹299 प्लान मौजूद नहीं है।',
        'अतिरिक्त प्रिंटर ₹149/माह व अतिरिक्त PC ₹99/माह। समाप्ति के बाद 3-दिन ग्रेस अवधि तथा इतिहास/लॉगिन उपलब्ध रहते हैं।',
        'लाइफ़टाइम अनुबंध सीमा और GST चालान नियम उत्पादन से पहले समीक्षाधीन (TBD) हैं।'
      ],
      gu: [
        'પ્લાન: Cyan ₹99/માસ (1 PC/1 પ્રિન્ટર), Magenta ₹399/માસ (2 PC/4 પ્રિન્ટર), Yellow ₹999/માસ (અમર્યાદિત), અને ₹29 એક-દિવસ પાસ. ₹299 પ્લાન નથી.',
        'વધારાનું પ્રિન્ટર ₹149/માસ અને વધારાનો PC ₹99/માસ. સમાપ્તિ પછી 3-દિવસ ગ્રેસ અને હિસ્ટરી એક્સેસ ઉપલબ્ધ રહે છે.',
        'લાઇફટાઇમ શરતો અને GST બિલિંગ નિયમો પ્રોડક્શન પહેલાં નક્કી થવાના બાકી (TBD) છે.'
      ]
    }
  },
  {
    slug: 'partner-agreement',
    title: { en: 'Partner Program Agreement', hi: 'पार्टनर प्रोग्राम अनुबंध', gu: 'પાર્ટનર પ્રોગ્રામ કરાર' },
    body: {
      en: [
        'Partners apply and require manual admin approval before active referral codes are issued. Self-referrals are blocked.',
        'Referral attribution locks per shop after its first paid subscription unless an audited Super Admin override resolves a dispute.'
      ],
      hi: [
        'पार्टनर आवेदन को एडमिन अनुमोदन के बाद ही सक्रिय रेफ़रल कोड मिलता है। स्वयं-रेफ़रल प्रतिबंधित है।',
        'प्रथम सशुल्क सदस्यता के बाद दुकान रेफ़रल लॉक हो जाता है; विवाद में केवल ऑडिटेड सुपर एडमिन सुधार संभव है।'
      ],
      gu: [
        'પાર્ટનર અરજીને એડમિન મંજૂરી પછી જ સક્રિય રેફરલ કોડ મળે છે. સ્વ-રેફરલ પ્રતિબંધિત છે.',
        'પ્રથમ પેઇડ પ્લાન પછી દુકાન રેફરલ લોક થાય છે; વિવાદમાં માત્ર ઓડિટેડ સુપર એડમિન ફેરફાર શક્ય છે.'
      ]
    }
  },
  {
    slug: 'commission-payout',
    title: { en: 'Commission & Payout Policy', hi: 'कमीशन और भुगतान नीति', gu: 'કમિશન અને ચૂકવણી નીતિ' },
    body: {
      en: [
        'First monthly activation: Cyan ₹50, Magenta ₹200, Yellow ₹400. ₹29 Day pass commission is ₹0. Monthly→Yearly/Lifetime upgrade pays one-time ₹200 bonus + 10% commission.',
        'Renewals earn 10% (1–10 active paying shops) or 15% (11+ active paying shops), dynamically adjusting up or down. Refunds reverse corresponding commission entries.',
        '7-day hold applies before withdrawal; minimum payout ₹500; verified KYC & payout beneficiary are mandatory before settlement.'
      ],
      hi: [
        'पहला मासिक सक्रियण: Cyan ₹50, Magenta ₹200, Yellow ₹400। ₹29 डे पास पर ₹0। अपग्रेड बोनस ₹200 + 10%।',
        'नवीनीकरण कमीशन: 1–10 सक्रिय दुकानों पर 10%, 11+ पर 15%। रिफ़ंड होने पर कमीशन रिवर्स होता है।',
        'निकासी के लिए 7-दिन होल्ड, न्यूनतम ₹500 तथा सत्यापित KYC अनिवार्य है।'
      ],
      gu: [
        'પ્રથમ માસિક સક્રિયકરણ: Cyan ₹50, Magenta ₹200, Yellow ₹400. ₹29 ડે પાસ પર ₹0. અપગ્રેડ બોનસ ₹200 + 10%.',
        'રિન્યુઅલ કમિશન: 1–10 સક્રિય દુકાનો પર 10%, 11+ પર 15%. રિફંડ પર કમિશન રિવર્સ થાય છે.',
        'ઉપાડ માટે 7-દિવસ હોલ્ડ, ઓછામાં ઓછા ₹500 અને ચકાસાયેલ KYC ફરજિયાત છે.'
      ]
    }
  },
  {
    slug: 'data-retention',
    title: { en: 'Data Retention & Erasure Schedule', hi: 'डेटा प्रतिधारण और विलोपन अनुसूची', gu: 'ડેટા જાળવણી અને ડિલીટ સમયપત્રક' },
    body: {
      en: [
        'Unpaid draft uploads expire and delete after 30 minutes. Paid print files delete automatically upon print completion or cancellation while preserving unresolved Review files safely.',
        'Technical logs are retained up to a proposed 30-day schedule; financial/invoice and audit records follow statutory legal review before final retention enforcement.'
      ],
      hi: [
        'अप्रयुक्त ड्राफ़्ट फ़ाइलें 30 मिनट बाद हट जाती हैं। सशुल्क प्रिंट फ़ाइलें प्रिंट पूर्ण या रद्द होने पर हटती हैं (अनिश्चित रिव्यू फ़ाइलें सुरक्षित रखी जाती हैं)।',
        'तकनीकी लॉग 30 दिन प्रस्तावित हैं; वित्तीय व ऑडिट रिकॉर्ड कानूनी समीक्षा के अधीन हैं।'
      ],
      gu: [
        'ન વપરાયેલી ડ્રાફ્ટ ફાઇલો 30 મિનિટ પછી દૂર થાય છે. પેઇડ પ્રિન્ટ ફાઇલો પૂર્ણ કે રદ થયે ડિલીટ થાય છે (રિવ્યુ ફાઇલો સુરક્ષિત રહે છે).',
        'ટેકનિકલ લોગ 30 દિવસ માટે સૂચિત છે; નાણાકીય અને ઓડિટ રેકોર્ડ કાનૂની સમીક્ષા હેઠળ છે.'
      ]
    }
  },
  {
    slug: 'shop-guide',
    title: { en: 'Shop Registration Guide', hi: 'दुकान पंजीकरण मार्गदर्शिका', gu: 'દુકાન નોંધણી માર્ગદર્શિકા' },
    body: {
      en: [
        'Sign up on /login/register using email, shop name, address, PIN, optional partner code, and terms acceptance—30-day free trial activates automatically with a stable /s/{slug} QR page.',
        'Download the Windows Agent from /download, generate a 5-minute pairing code in Merchant -> Device setup, map your printer(s), and run a test print before accepting paid orders.'
      ],
      hi: [
        '/login/register पर ईमेल, दुकान का नाम, पता, पिन और सहमति दर्ज करें—30 दिन का ट्रायल व /s/{slug} QR पेज स्वतः बन जाएगा।',
        '/download से विंडोज़ एजेंट इंस्टॉल करें, मर्चेंट डैशबोर्ड से पेयरिंग कोड डालें और प्रिंटर मैप करें।'
      ],
      gu: [
        '/login/register પર ઇમેઇલ, દુકાનનું નામ, સરનામું, PIN અને સંમતિ આપો—30 દિવસની ટ્રાયલ અને /s/{slug} QR પેજ આપમેળે બનશે.',
        '/download પરથી વિન્ડોઝ એજન્ટ ઇન્સ્ટોલ કરો, મર્ચન્ટ ડેશબોર્ડમાંથી પેરિંગ કોડ દાખલ કરો અને પ્રિન્ટર મેપ કરો.'
      ]
    }
  },
  {
    slug: 'faqs',
    title: { en: 'Legal & Compliance FAQs', hi: 'सामान्य कानूनी प्रश्न', gu: 'સામાન્ય કાનૂની પ્રશ્નો' },
    body: {
      en: [
        'Does InkOra charge commission on print sales? No—0% commission on customer print orders.',
        'Is customer OTP required? No—guest name and unverified mobile are used only for browser-session pickup tracking.',
        'Are voluntary refund deductions or a 6% penalty active? No—neither is approved or active.'
      ],
      hi: [
        'क्या InkOra प्रिंट बिक्री पर कमीशन लेता है? नहीं—0% कमीशन।',
        'क्या ग्राहक के लिए OTP अनिवार्य है? नहीं—केवल पिकअप ट्रैकिंग के लिए अपुष्ट मोबाइल लिया जाता है।',
        'क्या 6% रिफ़ंड पेनल्टी सक्रिय है? नहीं—यह अनुमोदित नहीं है।'
      ],
      gu: [
        'શું InkOra પ્રિન્ટ વેચાણ પર કમિશન લે છે? ના—0% કમિશન.',
        'શું ગ્રાહક માટે OTP ફરજિયાત છે? ના—માત્ર પિકઅપ ટ્રેકિંગ માટે જ મોબાઇલ લેવાય છે.',
        'શું 6% રિફંડ દંડ સક્રિય છે? ના—તે મંજૂર કે સક્રિય નથી.'
      ]
    }
  },
  {
    slug: 'grievance',
    title: { en: 'Contact & Grievance Redressal', hi: 'संपर्क और शिकायत निवारण', gu: 'સંપર્ક અને ફરિયાદ નિવારણ' },
    body: {
      en: [
        'Legal Entity: TBD (pending release gate). Registered Business Address: TBD (never fabricated prior to registration).',
        'Grievance Officer & Support Contact: TBD (pending release gate). For order issues during pilot operation, use My orders -> Report quality issue or shop support ticket.',
        'Escalations can also be logged via shop order dispute tokens; all refund and admin actions are recorded in the immutable audit log.'
      ],
      hi: [
        'विधिक इकाई (Legal Entity): TBD (रिलीज़ गेट लंबित)। पंजीकृत पता: TBD।',
        'शिकायत अधिकारी और सहायता संपर्क: TBD। ऑर्डर समस्या के लिए My orders में रिपोर्ट विकल्प या सपोर्ट टिकट का उपयोग करें।',
        'सभी रिफ़ंड और एडमिन कार्रवाइयाँ अपरिवर्तनीय ऑडिट लॉग में दर्ज की जाती हैं।'
      ],
      gu: [
        'કાનૂની એકમ (Legal Entity): TBD (રિલીઝ ગેટ બાકી). નોંધાયેલ સરનામું: TBD.',
        'ફરિયાદ અધિકારી અને સપોર્ટ સંપર્ક: TBD. ઓર્ડરની સમસ્યા માટે My orders માં રિપોર્ટ વિકલ્પ અથવા સપોર્ટ ટિકિટ વાપરો.',
        'તમામ રિફંડ અને એડમિન પગલાં અફર ઓડિટ લોગમાં નોંધાય છે.'
      ]
    }
  }
]

function legalPage(slug = '') {
  const L = ['en', 'hi', 'gu'].includes(lang) ? lang : 'en'
  const nav = `<div class="actions" style="flex-wrap:wrap">${LEGAL_PAGES.map(p => link('/legal/' + p.slug, p.title[L], slug === p.slug ? 'dark' : 'outline')).join('')}</div>`
  const cur = LEGAL_PAGES.find(p => p.slug === slug) || LEGAL_PAGES[0]
  const cards = !slug
    ? `<div class="stack">${LEGAL_PAGES.map(p => box(p.title[L], p.body[L].map(x => `<p>${esc(x)}</p>`).join('') + link('/legal/' + p.slug, tr('Open dedicated page') + ' →', 'outline'))).join('')}</div>`
    : box(cur.title[L], cur.body[L].map(x => `<p>${esc(x)}</p>`).join(''))

  return `<section class="panel stack">
    <div class="eyebrow"><i></i> InkOra · Legal &amp; Policy Center</div>
    <h1>${esc(slug ? cur.title[L] : ({ en: 'Policies, Agreements & Disclosures', hi: 'नीतियाँ, अनुबंध और प्रकटीकरण', gu: 'નીતિઓ, કરારો અને જાહેરાતો' })[L])}</h1>
    <p><small>Version: <strong>${LEGAL_META.version}</strong> · Effective: <strong>${LEGAL_META.effectiveDate}</strong></small><br><small>${esc(LEGAL_META.status[L])}</small></p>
    <p><small>Legal Entity: <b>TBD (pending release gate)</b> · Address: <b>TBD (never fabricated)</b> · Support &amp; Grievance Contact: <b>TBD (pending release gate)</b></small></p>
    ${nav}
    <div class="actions">${btn('acceptLegalPolicy:' + (slug || 'all'), ({ en: 'Record policy acceptance (' + LEGAL_META.version + ')', hi: 'नीति स्वीकृति दर्ज करें (' + LEGAL_META.version + ')', gu: 'નીતિ સ્વીકાર નોંધો (' + LEGAL_META.version + ')' })[L], 'dark')}</div>
  </section>
  ${cards}`
}
