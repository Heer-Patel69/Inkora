// Run after the Windows build. Never commit the private signing key.
const fs=require('node:fs'), crypto=require('node:crypto')
const source=fs.readFileSync('agent/Updater.cs','utf8')
const version=source.match(/CurrentVersion = "([0-9.]+)"/)[1]
const setup={url:'/download/PrintFlixSetup.exe',sha256:crypto.createHash('sha256').update(fs.readFileSync('agent/PrintFlixSetup.exe')).digest('hex')}
const key=fs.readFileSync(process.env.PRINTFLIX_RELEASE_KEY||'../PrintFlix-Backups/release-key.pem')
const modulus=crypto.createPublicKey(key).export({format:'jwk'}).n
if(!source.includes(Buffer.from(modulus,'base64url').toString('base64')))throw Error('Wrong release key')
const channel='pilot'
const signature=crypto.sign('sha256',Buffer.from([channel,version,setup.url,setup.sha256].join('|')),key).toString('base64')
fs.writeFileSync('ops/windows.json',JSON.stringify({version,channel,setup,signature},null,2)+'\n')
