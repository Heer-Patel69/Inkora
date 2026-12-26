// Windows-only disposable PostgreSQL. Never use a connection URL or a running service.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process')
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{Client}=require('pg')
const candidate=process.argv[2],late=process.argv.includes('--late')
assert.ok(candidate,'Pass the path to the isolated Bundle A checkout')
const read=f=>fs.readFileSync(f,'utf8')
const bin=path.resolve(path.dirname(require.resolve('@embedded-postgres/windows-x64')),'../native/bin')
const settings={host:'127.0.0.1',port:56496,database:'postgres',user:'fixture',password:randomUUID(),connectionTimeoutMillis:4000}
const run=(cmd,...args)=>cp.execFileSync(path.join(bin,cmd+'.exe'),args,{windowsHide:true,stdio:'ignore',timeout:40000})
const one=async(c,sql,args)=>(await c.query(sql,args)).rows[0]
async function contest(a,b,first,second){
 await a.query('begin')
 try{
  const winner=await first()
  const other=second().catch(e=>e)
  const lock=await one(a,'select $1=any(pg_blocking_pids($2)) blocked from pg_sleep(0.2)',[a.processID,b.processID])
  await a.query('commit')
  const loser=await other
  assert.equal(lock.blocked,true,'second client did not wait for first')
  return [winner,loser]
 }finally{await a.query('rollback')}
}
async function retail(a,b){
 await require('./retail-race.cjs')(a,b)
 const {handle:slug,owner_id:owner}=await one(a,'select handle,owner_id from public.pf_shops')
 await a.query("select public.pf_move_stock('sku1',1,gen_random_uuid())")
 const {id,price,revision}=await one(a,"select id,price,revision from printflix.retail_products where sku='sku1'")
 const cart={slug,items:[{id,price,revision,qty:1}],total:price,request:randomUUID()}
 const rpc=async(c,op,data)=>(await one(c,"select public.pf_retail(repeat('f',64),$1,$2) result",[op,data])).result
 for(const c of [a,b])await c.query("set role anon;select set_config('request.jwt.claim.sub','',false)")
 const [receipt,error]=await contest(a,b,()=>rpc(a,'checkout',cart),()=>rpc(b,'checkout',{...cart,request:randomUUID()}))
 assert.equal(error.message,'Check stock')
 assert.deepEqual(await rpc(b,'checkout',cart),receipt)
 for(const c of [a,b])await c.query('reset role')
 const sale=await one(a,'select id,total cash from printflix.retail_orders')
 const other=randomUUID()
 await a.query("insert into auth.users(id,email) values ($1,'other@example.invalid')",[other])
 await a.query("insert into public.pf_shops(owner_id,name,address,pin) values($1,'Other fixture','Other road','382421')",[other])
 for(const c of [a,b]){
  await c.query('set role authenticated')
  await c.query("select set_config('request.jwt.claim.sub',$1,false)",[c===a?owner:other])
 }
 assert.deepEqual((await rpc(b,'manage',{})).orders,[])
 await assert.rejects(rpc(b,'collect',sale),{code:'P0002'})
 await assert.rejects(rpc(b,'cancel',sale),{code:'P0002'})
 await b.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
 const results=await contest(a,b,()=>rpc(a,'collect',sale),()=>rpc(b,'collect',sale))
 for(const result of results)assert.equal(result.orders[0].status,'collected')
 for(const c of [a,b])await c.query('reset role')
 console.log('F-D1 final unit, request replay, isolation and concurrent pickup passed')
}
async function quota(a,b){
 const fixture=read(path.join(candidate,'tests/bundle-a.sql'))
 const [start,rest]=fixture.split(' for j in 1..100 loop')
 assert.ok(rest)
 const prefix=start.replace(/^insert into printflix\.relay_trust.*$/m,'').replaceAll("repeat('c',64)","repeat('f',64)")
 // Reuse A's isolated setup, preserving B's session + TOTP checks with its synthetic identity.
 const security=read('tests/security.sql')
 const claims=security.slice(security.indexOf('create or replace function auth.jwt()'),security.indexOf('insert into public.pf_shops'))
 const sessions=security.slice(security.indexOf('create table auth.sessions'),security.indexOf('set local role anon;'))
 await a.query(prefix.replace(/create or replace function auth.jwt\(\)[\s\S]*?(?=insert into public.pf_shops)/,()=>claims+sessions)+' end $$;commit;')
 const sid='30000000-0000-0000-0000-000000000003',key=randomUUID()
 await a.query('select printflix.reserve_wa($1,gen_random_uuid()) from generate_series(1,99)',[sid])
 const reserve=(client,id)=>one(client,'select printflix.reserve_wa($1,$2) result',[sid,id])
 const [winner,loser]=await contest(a,b,()=>reserve(a,key),()=>reserve(b,randomUUID()))
 assert.equal(winner.result,'reserved')
 assert.equal(loser.result,'limit')
 assert.deepEqual(await reserve(b,key),winner)
 console.log('F-A1 trial, quota 100/101 and origin replay passed')
}
async function snapshot(a){
 const state=await one(a,`select
 (select count(*)::int from printflix.retail_orders where status='collected') picked,
 (select count(*)::int from printflix.activity where action='retail.collected' and details->>'cash_paise'='100') receipts,
 (select sum(units)::int from printflix.inventory_movements where sku='sku1') stock,
 (select count(*)::int from printflix.wa_orders where hold_until>now()) reserved,
 (select count(*)::int from printflix.orders) prints,
 has_table_privilege('anon','printflix.retail_orders','select') exposed`)
 assert.deepEqual(state,{picked:1,receipts:1,stock:0,reserved:100,prints:0,exposed:false})
}
async function seed(a,b){
 await a.query(`create role anon; create role authenticated; create role service_role;
 create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$`)
 const migrations='supabase/migrations',plan='202612260002_bundle_a.sql'
 const applyPlan=()=>a.query(read(path.join(candidate,migrations,plan)))
 const files=fs.readdirSync(migrations).filter(x=>x.endsWith('.sql'))
 assert.ok(!files.includes(plan))
 if(!late)files.push(plan)
 for(const file of files.sort()){
  if(file===plan)await applyPlan()
  else await a.query(read(path.join(migrations,file)))
 }
 console.log('Postgres',(await one(a,'show server_version')).server_version,files.length,'migrations',late?'release-first':'ordered')
 for(const test of ['security','retail','printer-availability'])await a.query(read('tests/'+test+'.sql'))
 await retail(a,b)
 if(late)await applyPlan()
 await quota(a,b)
 await snapshot(a)
}
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pf-qa-'))
 const dir=path.join(root,'db'),copy=path.join(root,'restore'),pw=path.join(root,'pw')
 fs.writeFileSync(pw,settings.password)
 try{run('initdb','-D',dir,'-U',settings.user,'--pwfile='+pw,'-A','scram-sha-256','--no-locale','-E','UTF8')}
 finally{fs.unlinkSync(pw)}
 for(const target of [dir,copy]){
  if(target===copy)fs.cpSync(dir,copy,{recursive:true,errorOnExist:true,force:false})
  run('pg_ctl','-D',target,'-l',path.join(root,'pg.log'),'-o','-p '+settings.port+' -h 127.0.0.1','-w','start')
  const a=new Client(settings),b=new Client(settings)
  try{
   await a.connect();await b.connect()
   if(target===dir)await seed(a,b)
   else await snapshot(a)
  }finally{
   await Promise.allSettled([a.end(),b.end()])
   run('pg_ctl','-D',target,'-m','fast','-w','stop')
  }
 }
 assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
 assert.match(path.basename(root),/^pf-qa-\w{6}$/)
 fs.rmSync(root,{recursive:true})
 console.log('F-DB1 offline copy restored, aggregate and ACL checks passed')
}
main().catch(e=>{console.error(e.message.slice(0,160),e.stack.split('\n').find(l=>l.includes('f-data.cjs:')));process.exitCode=1})
