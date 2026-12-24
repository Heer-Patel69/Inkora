// Run after build-edge with PGlite installed. Only the hosted auth and mail provider are simulated.
import {createRequire} from 'node:module'
import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import edge from '../pages-release.mjs'
const require=createRequire(import.meta.url),{PGlite}=require('@electric-sql/pglite')
const db=new PGlite(),base='https://printflix.in',proof='a'.repeat(64),owner='10000000-0000-0000-0000-000000000001',partner='10000000-0000-0000-0000-000000000002'
let metadata
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;")
 for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'))
 await db.exec(`insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'));insert into auth.users values('${owner}','shop@example.org',now()),('${partner}','ref@example.org',now());`)
 const rpc=async(name,b,role,id)=>{
  assert.match(name,/^pf_\w+$/)
  await db.exec(`reset role;set role ${role};select set_config('request.jwt.claim.sub','${id}',false)`)
  const args=Object.keys(b).map((k,i)=>{assert.match(k,/^[a-z_]+$/);return k+'=> $'+(i+1)})
  return (await db.query('select public.'+name+'('+args.join(',')+') result',Object.values(b))).rows[0].result
 }
 const fake=async(url,opt)=>{
  const b=JSON.parse(opt.body||'{}'),id=opt.headers.Authorization?owner:''
  if(url.includes('/rpc/'))return Response.json(await rpc(url.split('/').pop(),b,id?'authenticated':'anon',id))
  if(url.includes('/signup')){metadata=b.data;return Response.json({})}
  if(url.includes('/token?'))return Response.json({access_token:'fixture',user:{user_metadata:metadata}})
  if(url.includes('/pf_shops?'))return Response.json([])
  throw Error('Unexpected route')
 }
 const handle=vm.runInNewContext(fs.readFileSync('ops/hosted.cjs','utf8').split('http.createServer(')[0]+'\nhandle',{require:createRequire(require.resolve('../ops/hosted.cjs')),URL,AbortSignal,Buffer,fetch:fake,process:{env:{SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test'}}})
 globalThis.fetch=fake
 const env={PF_PUBLIC_KEY:'test',PF_RELAY:proof,PRINTFLIX:{fetch:async req=>{
  let answer
  const headers=Object.fromEntries(req.headers);delete headers.origin
  await handle({url:new URL(req.url).pathname,method:'POST',headers,async *[Symbol.asyncIterator](){yield Buffer.from(await req.text())}},{setHeader(){},writeHead(){},end(v){answer=JSON.parse(v)}})
  return Response.json(answer)
 }}}
 const post=async(p,b)=>await (await edge.fetch(new Request(base+p,{method:'POST',headers:{Origin:base,'X-InkOra':'1'},body:JSON.stringify(b)}),env,{})).json()
 await post('/api/joinProgram',{applicant:'Longname Test',email:'ref@example.org',place:'City',agreed:true,mobile:'1234567890',pin:'111111',occupation:'print',area:'Area',experience:'none',state:'Test',kind:'Individual'})
 await db.exec("reset role;update public.pf_partner_applications set status='Shortlisted'")
 const k=(await rpc('pf_partner_portal',{},'authenticated',partner)).code
 const partnerCode=' '+k.toLowerCase().replace('-','')+' '
 assert.deepEqual(await post('/v1/referrals/validate',{code:partnerCode}),{valid:true,code:k.replace('-','')})
 const creds={email:'shop@example.org',password:'localtest'}
 const sign=await post('/v1/auth/shop/register',{...creds,partnerCode,termsAccepted:true,shopName:'Referred Shop',address:'Test address',city:'Test',state:'Test',pin:'123456'})
 assert.ok(sign.verify)
 assert.equal((await post('/v1/auth/shop/login',creds)).shopName,'Referred Shop')
 const panel=await rpc('pf_partner_portal',{},'authenticated',partner)
 assert.equal(panel.referrals[0].name,'Referred Shop')
 console.log('Registration, verification, attribution and partner projection passed')
}finally{await db.close()}
