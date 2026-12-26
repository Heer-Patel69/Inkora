import edge from '../pages-release.mjs'
import clean from '../ops/retail-image.cjs'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const sharp=createRequire(import.meta.url)('sharp')
await assert.rejects(clean(Buffer.from('<svg/>')))
await assert.rejects(clean(Buffer.from('not a photo')))
const png=await sharp({create:{width:1500,height:800,channels:3,background:'green'}}).png().withMetadata().toBuffer()
const meta=await sharp(await clean(png)).metadata()
assert.equal(meta.format,'webp')
assert.equal(meta.width,1200)
assert.equal(meta.exif,undefined)
const origin='https://printflix.in',url=origin+'/api/retail',headers={'X-InkOra':'1','Origin':origin,'CF-Connecting-IP':'192.0.2.1'}
const env={PF_PUBLIC_KEY:'fixture',PF_RELAY:'f'.repeat(64),PF_RETAIL:'yes',PF_SECURITY:'enforce'}
const post=(op,b,cookie='')=>edge.fetch(new Request(url,{method:'POST',body:JSON.stringify({op,b}),headers:{...headers,Cookie:cookie}}),env,{})
const real=globalThis.fetch
let stored,submitted
env.RETAIL_IMAGES={put:(key,body)=>{stored={key,body}},get:key=>key===stored.key?stored:null}
env.PRINTFLIX={fetch:async request=>new Response(await clean(Buffer.from(await request.arrayBuffer())),{headers:{'Content-Type':'image/webp'}})}
globalThis.fetch=async(path,options)=>{
 const {op,b}=JSON.parse(options.body)
 if(path.endsWith('pf_guard'))return Response.json({})
 if(path.endsWith('pf_session_ok'))return Response.json(true)
 assert.ok(path.endsWith('pf_retail'))
 if(op==='asset')return Response.json({shop:'fixture'})
 if(op==='image')return Response.json({shop:'fixture',asset:submitted.asset})
 submitted=b
 return Response.json({products:[]})
}
try{
 assert.equal((await post('save',{})).status,401)
 assert.equal((await post('moderate',{})).status,400)
 assert.equal((await post('save',{asset:'other',photo:'data:image/png;base64,'+png.toString('base64')},'__Host-pf=fixture')).status,200)
 assert.notEqual(submitted.asset,'other')
 assert.equal(stored.key,'retail/fixture/'+submitted.asset)
 assert.equal((await edge.fetch(new Request(url+'Image?id=x&slug=s',{headers}),env,{})).headers.get('Content-Type'),'image/webp')
 assert.equal((await post('catalog',{slug:'test'})).status,200)
 assert.equal((await edge.fetch(new Request(origin+'/shop/test/products'),env,{})).status,200)
 env.PF_RETAIL='no'
 assert.equal((await post('checkout',{})).status,404)
}finally{globalThis.fetch=real}
console.log('Retail scope and image checks passed')
