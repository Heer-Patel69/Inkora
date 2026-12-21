// Read-only verification with the public key pinned in the installed Windows agent.
const fs=require('node:fs'), crypto=require('node:crypto'), assert=require('node:assert/strict')
const source=fs.readFileSync('agent/Updater.cs','utf8')
const [,n,e]=source.match(/<Modulus>([^<]+)<\/Modulus><Exponent>([^<]+)<\/Exponent>/)
const url64=s=>Buffer.from(s,'base64').toString('base64url')
const key=crypto.createPublicKey({format:'jwk',key:{kty:'RSA',n:url64(n),e:url64(e)}})
function verify(manifest,bytes,expected){
 const {channel,version,setup,signature}=manifest
 assert.equal(channel,'pilot')
 assert.match(version,/^\d+\.\d+\.\d+$/)
 if(expected)assert.equal(version,expected)
 assert.equal(setup.url,'/download/PrintFlixSetup.exe')
 assert.equal(setup.sha256,crypto.createHash('sha256').update(bytes).digest('hex'))
 const payload=Buffer.from([channel,version,setup.url,setup.sha256].join('|'))
 assert(crypto.verify('sha256',payload,key,Buffer.from(signature,'base64')),'Untrusted Windows manifest')
}
if(require.main===module){
 const [m='ops/windows.json',exe='agent/PrintFlixSetup.exe',expected]=process.argv.slice(2)
 const manifest=JSON.parse(fs.readFileSync(m,'utf8')), bytes=fs.readFileSync(exe)
 verify(manifest,bytes,expected)
 assert.throws(()=>verify({...manifest,version:manifest.version==='1.2.3'?'1.2.4':'1.2.3'},bytes))
 assert.throws(()=>verify(manifest,bytes.subarray(1)))
 console.log('Verified pilot signature and package digest for',manifest.version)
}
module.exports=verify
