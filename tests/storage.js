const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {storage,r2}=require('../storage')
const {layout,composeA4}=require('../print-layout')
const {PDFDocument}=require('pdf-lib')
const integrations=require('../integrations')
function fixture(){
 const db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE files(id TEXT PRIMARY KEY,data BLOB)')
 const map=new Map()
 const remote={identity:'test',get:k=>map.get(k),put:(k,v)=>map.set(k,v),remove:k=>map.delete(k)}
 return {db,remote,map}
}
test('R2 mock stores encrypted bytes and deletes after restart',async()=>{
 const {db,remote,map}=fixture(),store=storage(db,remote)
 const bytes=Buffer.from('ciphertext')
 store.put('a',bytes);assert.deepEqual(await store.get('a'),bytes);await store.sync()
 assert.equal(db.prepare('SELECT * FROM files').get(),undefined)
 assert.deepEqual(await storage(db,remote).get('a'),bytes)
 store.erase('a');await storage(db,remote).sync();assert.equal(map.size,0)
 db.close()
})
test('removal during a pending R2 upload wins',async()=>{
 const {db,remote,map}=fixture(),store=storage(db,remote)
 store.put('a',Buffer.from('ciphertext'))
 const pending=store.sync();store.erase('a');await pending;await store.sync()
 assert.equal(map.size,0);assert.throws(()=>r2({}));db.close()
})
test('A4 landscape proof with quarter turn and crop',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage().drawText('PrintFlix')
 const out=await PDFDocument.load(await composeA4(await pdf.save(),[1],{rotation:90,scale:80,left:15,top:5},true))
 assert.equal(out.getPageCount(),1);assert.ok(out.getPage(0).getWidth()>840)
 assert.throws(()=>layout({rotation:53}));assert.throws(()=>layout({scale:201}))
})
test('external integrations remain off',()=>{
 assert.ok(Object.values(integrations.switches).every(x=>!x))
 assert.throws(()=>integrations.installedIPP());assert.throws(()=>integrations.onboard({}))
})
