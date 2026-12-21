const fs=require('node:fs'),crypto=require('node:crypto')
const source=fs.readFileSync('agent/Updater.cs','utf8')
const version=source.match(/CurrentVersion = "([0-9.]+)"/)[1]
const [,modulus,exponent]=source.match(/<Modulus>([^<]+)<\/Modulus><Exponent>([^<]+)<\/Exponent>/)
const expected=crypto.createPublicKey({format:'jwk',key:{kty:'RSA',n:Buffer.from(modulus,'base64').toString('base64url'),e:Buffer.from(exponent,'base64').toString('base64url')}})
if(!process.env.PRINTFLIX_SIGNING_PEM)throw Error('Missing protected signing key')
const setup={url:'/download/PrintFlixSetup.exe',sha256:crypto.createHash('sha256').update(fs.readFileSync('release/PrintFlixSetup.exe')).digest('hex')}
const channel='pilot',payload=Buffer.from([channel,version,setup.url,setup.sha256].join('|'))
const signature=crypto.sign('sha256',payload,{key:process.env.PRINTFLIX_SIGNING_PEM,padding:crypto.constants.RSA_PKCS1_PADDING})
if(!crypto.verify('sha256',payload,expected,signature))throw Error('Signer mismatch')
fs.writeFileSync('release/windows.json',JSON.stringify({version,setup,channel,signature:signature.toString('base64')},null,2))
