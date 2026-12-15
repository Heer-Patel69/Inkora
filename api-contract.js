'use strict'
const {randomUUID}=require('node:crypto')
const VERSION='inkora-v1.1'
const STATUS_CODES=Object.freeze({400:'VALIDATION_ERROR',401:'UNAUTHORIZED',402:'PAYMENT_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',405:'METHOD_NOT_ALLOWED',409:'CONFLICT',413:'PAYLOAD_TOO_LARGE',415:'UNSUPPORTED_MEDIA_TYPE',422:'VALIDATION_ERROR',429:'RATE_LIMITED',500:'INTERNAL_ERROR',502:'BAD_GATEWAY',503:'SERVICE_UNAVAILABLE',504:'GATEWAY_TIMEOUT'})
function requestId(value){
 return typeof value==='string'&&/^[A-Za-z0-9._-]{1,96}$/.test(value)?value:randomUUID()
}
function isV1(url){return typeof url==='string'&&/^\/v1(?:\/|\?|$)/.test(url)}
function wantsEnvelope(req){return isV1(req.url)&&req.headers['x-inkora-contract']===VERSION}
function envelope(data,status,id,clock=Date.now){
 const meta={requestId:id,contractVersion:VERSION,serverTime:new Date(clock()).toISOString()}
 if(status<400)return {data:data===undefined?null:data,meta}
 const input=data&&typeof data==='object'?data:{}
 const code=status<500&&typeof input.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(input.code)?input.code:STATUS_CODES[status]||'REQUEST_FAILED'
 const message=status>=500?'Unable to process request.':typeof input.error==='string'&&input.error?input.error:'Request failed.'
 return {error:{code,message,retryable:[429,502,503,504].includes(status)},meta}
}
module.exports={VERSION,requestId,isV1,wantsEnvelope,envelope}
