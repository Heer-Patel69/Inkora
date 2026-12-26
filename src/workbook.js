// Single-sheet OOXML with stored ZIP entries. All text is literal, including leading =, + and @.
function pfWorkbook(records) {
 if(!records.length || records.length>1000)throw Error('Select between 1 and 1,000 rows.')
 const keys=Object.keys(records[0])
 const xml=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const cell=v=>typeof v==='number'&&Number.isSafeInteger(v)?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t xml:space="preserve">'+xml(v??'')+'</t></is></c>'
 const row=values=>'<row>'+values.map(cell).join('')+'</row>'
 const ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships'
 const link=(kind,target)=>'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+kind+'" Target="'+target+'"/></Relationships>'
 const files={
  '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':link('officeDocument','xl/workbook.xml'),
  'xl/workbook.xml':'<workbook xmlns="'+ns+'spreadsheetml/2006/main" xmlns:r="'+rel+'"><sheets><sheet name="PrintFlix" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
  'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ns+'spreadsheetml/2006/main"><cols><col min="1" max="'+keys.length+'" width="23" customWidth="1"/></cols><sheetData>'+row(keys)+records.map(r=>row(keys.map(k=>r[k]))).join('')+'</sheetData></worksheet>'
 }
 const enc=new TextEncoder(),parts=[],index=[]
 let pos=0
 const u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)]
 for(const [name,body] of Object.entries(files)){
  const path=enc.encode(name),bytes=enc.encode(body)
  let crc=-1
  for(const b of bytes){
   crc^=b
   for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  const fields=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(bytes.length),...u32(bytes.length),...u16(path.length),0,0]
  const head=Uint8Array.from([80,75,3,4,...fields,...path])
  index.push(Uint8Array.from([80,75,1,2,20,0,...fields,...Array(10).fill(0),...u32(pos),...path]))
  parts.push(head,bytes)
  pos+=head.length+bytes.length
 }
 const end=Uint8Array.from([80,75,5,6,0,0,0,0,...u16(index.length),...u16(index.length),...u32(index.reduce((n,a)=>n+a.length,0)),...u32(pos),0,0])
 return new Blob([...parts,...index,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function pfSaveWorkbook(title,rows){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(pfWorkbook(rows))
 a.download='PrintFlix-'+title+'.xlsx'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
