// Pass two independent clients of a fresh, isolated PostgreSQL test database with migrations loaded.
const assert=require('node:assert/strict')
module.exports=async(a,b)=>{
 const init=require('node:fs').readFileSync('tests/retail.sql','utf8').split(' for i in 1..5')[0]
 await a.query(init+' end $$;commit;')
 const owner=(await a.query('select owner_id from public.pf_shops')).rows[0].owner_id
 for(const client of [a,b]){
  await client.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
  await client.query("set statement_timeout='8s'")
 }
 const save=(c,i)=>c.query("select public.pf_retail(repeat('f',64),'save',$1)",[{sku:'sku'+i,name:'Test',state:'published',unit:'bag',price:100,available:true}])
 for(let i=1;i<=4;i++)await save(a,i)
 await a.query('begin')
 try{
  await save(a,5)
  const contender=assert.rejects(save(b,6),/Five listings already published/)
  await a.query('select pg_sleep(0.15)')
  const lock=await a.query('select wait_event_type from pg_stat_activity where pid=$1',[b.processID])
  await a.query('commit')
  await contender
  assert.equal(lock.rows[0].wait_event_type,'Lock')
  assert.equal((await a.query("select count(*)::int n from printflix.retail_products where state='published'")).rows[0].n,5)
 }finally{await a.query('rollback')}
 console.log('Concurrent publish passed')
}
