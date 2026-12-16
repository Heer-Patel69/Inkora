'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {VERSION,requestId,isV1,wantsEnvelope,envelope}=require('../api-contract')
const clock=()=>0
const req=(url,version)=>({url,headers:{'x-inkora-contract':version}})
test('only explicitly opted-in v1 clients use the envelope',()=>{
 assert.equal(wantsEnvelope(req('/v1/catalog',VERSION)),true)
 for(const url of ['/api/state','/v10/catalog','/','/download/PrintFlixSetup.exe'])assert.equal(wantsEnvelope(req(url,VERSION)),false)
 assert.equal(wantsEnvelope(req('/v1/catalog')),false)
 assert.equal(wantsEnvelope(req('/v1/catalog','unknown')),false)
 assert.equal(isV1('/v1?x=1'),true)
})
test('request IDs are bounded and header safe',()=>{
 assert.equal(requestId('qa-123.abc'),'qa-123.abc')
 for(const invalid of ['bad\r\nheader','x'.repeat(97),['a'],undefined])assert.match(requestId(invalid),/^[a-f0-9-]{36}$/)
})
test('successful response preserves data without implying completed work',()=>{
 assert.deepEqual(envelope({status:'Pending'},202,'r1',clock),{data:{status:'Pending'},meta:{requestId:'r1',contractVersion:VERSION,serverTime:'1970-01-01T00:00:00.000Z'}})
 assert.equal(envelope(undefined,200,'r1',clock).data,null)
})
test('failed responses cannot masquerade as success',()=>{
 const e=envelope({error:'Stale quote',code:'QUOTE_EXPIRED',paid:false},409,'r1',clock)
 assert.deepEqual(e.error,{code:'QUOTE_EXPIRED',message:'Stale quote',retryable:false})
 assert.equal(Object.hasOwn(e,'data'),false)
 assert.equal(envelope({error:'wait'},429,'r1',clock).error.retryable,true)
 assert.equal(envelope({error:'secret database detail',code:'PRIVATE_DETAIL'},500,'r1',clock).error.message,'Unable to process request.')
 assert.equal(envelope({error:'secret database detail',code:'PRIVATE_DETAIL'},500,'r1',clock).error.code,'INTERNAL_ERROR')
})
