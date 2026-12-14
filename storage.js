// The files table contains encrypted bytes only. R2 sync uses a durable outbox.
function r2(env,sdk){
 const {R2_ACCOUNT_ID:id,R2_BUCKET:bucket,R2_ACCESS_KEY_ID:accessKeyId,R2_SECRET_ACCESS_KEY:secretAccessKey}=env
 if(!/^[a-f0-9]{32}$/i.test(id||'')||!bucket||!accessKeyId||!secretAccessKey)throw Error('Incomplete R2 configuration. See .env.example')
 sdk??=require('@aws-sdk/client-s3')
 const client=new sdk.S3Client({region:'auto',endpoint:'https://'+id+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},requestChecksumCalculation:'WHEN_REQUIRED',maxAttempts:3})
 const send=(command,input)=>client.send(new command({Bucket:bucket,...input}),{abortSignal:AbortSignal.timeout(120000)})
 return {identity:id+'/'+bucket,
 put:(Key,Body)=>send(sdk.PutObjectCommand,{Key,Body,ContentType:'application/octet-stream'}),
 get:async Key=>Buffer.from(await (await send(sdk.GetObjectCommand,{Key})).Body.transformToByteArray()),
 remove:Key=>send(sdk.DeleteObjectCommand,{Key})}
}
function storage(db,remote){
 db.exec("CREATE TABLE IF NOT EXISTS object_queue(id TEXT PRIMARY KEY, target TEXT, phase TEXT, retry INTEGER DEFAULT 0)")
 const key=id=>'inkora/prints/'+id+'.bin'
 const task=id=>db.prepare('SELECT * FROM object_queue WHERE id=?').get(id)
 const local=id=>db.prepare('SELECT data FROM files WHERE id=?').get(id)?.data
 const purge=id=>db.prepare('DELETE FROM files WHERE id=?').run(id)
 let running=false
 return {
 mode:remote?'r2':'local',
 put(id,data){
 db.prepare('INSERT INTO files VALUES(?,?)').run(id,data)
 if(remote)db.prepare("INSERT INTO object_queue(id,target,phase) VALUES(?,?,'upload')").run(id,remote.identity)
 },
 async get(id){
 const data=local(id)
 if(data)return Buffer.from(data)
 const row=task(id)
 if(!remote||row?.target!==remote.identity||row.phase!=='stored')throw Object.assign(Error('Storage unavailable. Check the R2 configuration.'),{status:503})
 return remote.get(key(id))
 },
 erase(id){
 purge(id)
 db.prepare("UPDATE object_queue SET phase='delete',retry=0 WHERE id=?").run(id)
 },
 async sync(){
 if(!remote||running)return
 running=true
 try{
 const jobs=db.prepare("SELECT * FROM object_queue WHERE target=? AND phase!='stored' AND retry<=? ORDER BY phase LIMIT 16").all(remote.identity,Date.now())
 for(const {id} of jobs){
 try{
 const job=task(id)
 if(job?.phase==='delete'){
 await remote.remove(key(id))
 db.prepare('DELETE FROM object_queue WHERE id=?').run(id)
 }else if(job?.phase==='upload'){
 const data=Buffer.from(local(id))
 await remote.put(key(id),data)
 if(task(id)?.phase!=='upload')continue
 db.exec('BEGIN IMMEDIATE')
 try{db.prepare("UPDATE object_queue SET phase='stored' WHERE id=?").run(id);purge(id);db.exec('COMMIT')}
 catch(e){db.exec('ROLLBACK');throw e}
 }
 }catch{db.prepare('UPDATE object_queue SET retry=? WHERE id=?').run(Date.now()+30000,id);console.warn('R2 sync pending. Retrying in 30 seconds.')}
 }
 }finally{running=false}
 }
 }
}
module.exports={storage,r2}
