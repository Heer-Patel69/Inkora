function printStory(){
 const scenes=[
 ['Upload','Upload files','Notes.pdf','4 × A4','FileText','Order preview'],
 ['Payment','Payment received','₹6.00','B&W · A4','Check','Paid'],
 ['Printing','Printing','4 '+tr('pages'),'A4 · B&W','Printer','Printing'],
 ['Pickup','Ready for pickup','6 8 2 4','Pickup code','Package','Ready']
 ]
 return `<section class="story" aria-label="PrintFlix demo">
 <div class="stage">
 <div class="jobBoard"><div class="storyBar"><img src="/logo.svg" alt=""> PrintFlix <small>● ${tr('Demo')}</small></div>
 <strong>${tr('Print queue')}</strong>
 <div class="miniJob">${icon('FileText',18)}<div>Notes.pdf<br><small>A4 · 4 ${tr('pages')}</small></div><b>${scenes.map((x,i)=>'<span style="--n:'+i+'">'+tr(x[5])+'</span>').join('')}</b></div>
 <div class="toy"><div class="sheet"><i></i><i></i><i></i></div><div class="machine"><i></i><b></b></div><div class="output"></div></div></div>
 <div class="phoneDemo"><div class="notch"></div><div class="brandMini"><img src="/logo.svg" alt="">PrintFlix</div>
 ${scenes.map(([step,title,value,note,ic],i)=>`<div class="scene" style="--n:${i}"><b>${icon(ic,26)}</b><strong>${tr(title)}</strong><div>${value}</div><small>${tr(note)}</small></div>`).join('')}
 <div class="lineDemo"></div></div>
 <div class="popDemo">${scenes.map((x,i)=>`<span style="--n:${i}">${icon(x[4],18)}${tr(x[1])}</span>`).join('')}</div>
 </div><div class="storySteps">${scenes.map((x,i)=>'<span style="--n:'+i+'">'+tr(x[0])+'</span>').join('')}${btn('motion',icon('Pause',15),'plain','aria-label="Pause demo"')}</div></section>`
}
for(const [k,...v] of [['Upload','અપલોડ','अपलोड'],['Upload files','ફાઇલ અપલોડ કરો','फ़ाइल अपलोड करें'],['Payment received','ચુકવણી મળી','भुगतान मिला'],['Order preview','પૂર્વદર્શન','पूर्वावलोकन'],['Paid','ચૂકવ્યું','भुगतान हुआ']])dictionary.set(k,v)

