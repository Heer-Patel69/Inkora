const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{crc32}=require('node:zlib')
const build=vm.runInNewContext(fs.readFileSync('src/workbook.js','utf8')+';pfWorkbook',{Blob,TextEncoder})
;(async()=>{
 const blob=build([{phone:'+910000000000',order:'0042',label:'=1+2 & <tag>',paise:375}])
 const bytes=Buffer.from(await blob.arrayBuffer())
 let at=0,xml,entries=0
 while(bytes.readUInt32LE(at)===0x04034b50){
  const len=bytes.readUInt32LE(at+18),p=at+30+bytes.readUInt16LE(at+26)
  const body=bytes.subarray(p,p+len)
  assert.equal(crc32(body),bytes.readUInt32LE(at+14))
  if(bytes.toString('utf8',at+30,p).endsWith('sheet1.xml'))xml=body.toString()
  at=p+len;entries++
 }
 assert.equal(entries,5)
 assert.equal(bytes.readUInt32LE(at),0x02014b50)
 assert.equal(bytes.readUInt32LE(bytes.length-6),at)
 for(const v of ['+910000000000','0042','=1+2 &amp; &lt;tag&gt;','<v>375</v>'])assert.ok(xml.includes(v))
 assert.ok(!xml.includes('<f>'))
 if(process.argv[2])fs.writeFileSync(process.argv[2],bytes)
 console.log('Workbook checks passed')
})()

const ownerReport=fs.readFileSync('src/merchant-data.js','utf8')
const daily=Array.from({length:14},(_,i)=>({day:'2026-12-'+(10+i),received:i<7?100:375,walk_cash:200,walk_upi:55,requests:1,paid:1,walkins:2}))
const screen={document:{},data:{report:{daily}},tr:String,esc:String,money:String,icon:()=>'',btn:()=>'',row:(k,v)=>k+' '+v,box:(k,v)=>k+' '+v,pfSaveWorkbook:(name,rows)=>({name,rows})}
vm.runInNewContext(ownerReport,screen)
const report=screen.reportBody('reports')
assert.match(report,/Total received 4410/)
assert.match(report,/Previous 7 days 2485/)
const shop=screen.exportReport('reports',true),offline=screen.exportReport('analytics',true)
assert.equal(shop.rows.length,7)
assert.equal(shop.rows.reduce((n,d)=>n+d.received_paise+d.walk_cash_paise+d.walk_upi_paise,0),4410)
assert.equal(offline.rows[0].received_paise,undefined)
assert.equal(offline.rows[0].walk_cash_paise,200)
