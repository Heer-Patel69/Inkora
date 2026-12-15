const {randomUUID}=require('node:crypto')
const {withTx}=require('./migrations')
const check=(ok,message,status=409)=>{if(!ok)throw Object.assign(Error(message),{status})}
function init(db){
 db.exec("CREATE TABLE IF NOT EXISTS withdrawal_quotes(id TEXT PRIMARY KEY,role TEXT,subject TEXT,gross INTEGER,fee INTEGER,tax INTEGER,expires INTEGER,request_id TEXT UNIQUE)")
}
function balance(db,id,t){
 const cutoff=Math.floor((t+19800000)/86400000)*86400000-19800000
 return db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_paise ELSE -amount_paise END),0) n FROM ledger_entries WHERE shop_id=? AND (kind IN ('cashout_reserve','cashout_release','refund') OR (kind='settlement_verified' AND created_at<?))").get(id,cutoff).n
}
function quote(db,role,subject,gross,t){
 require('./onboarding').gate(db,role,subject)
 check(Number.isSafeInteger(gross)&&gross>0&&(role==='owner'||gross>=50000),'Check withdrawal amount',400)
 const fee=Number(process.env.INKORA_PROVIDER_FEE_PAISE),taxRate=Number(process.env.INKORA_PROVIDER_TAX_BPS)
 check([fee,taxRate].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=10000),'Provider quote unavailable',503)
 const tax=Math.round(fee*taxRate/10000)
 check(gross>fee+tax,'Provider deductions exceed credit')
 const available=role==='owner'?balance(db,subject,t):require('./partner-service').computePartnerWallet(db,subject,()=>t).availablePaise
 check(available>=gross,'Insufficient settled balance')
 const id=randomUUID()
 db.prepare('INSERT INTO withdrawal_quotes VALUES(?,?,?,?,?,?,?,NULL)').run(id,role,subject,gross,fee,tax,t+300000)
 return {id,gross,fee,tax,net:gross-fee-tax}
}
function reserve(db,role,id,b,t,fn){
 return withTx(db,()=>{
 require('./onboarding').gate(db,role,id)
 const q=db.prepare('SELECT * FROM withdrawal_quotes WHERE id=? AND role=? AND subject=?').get(b.quoteId||'',role,id)
 check(q&&q.gross===b.amountPaise,'Review withdrawal quote')
 if(q.request_id)return {id:q.request_id,duplicate:true}
 check(q.expires>t,'Quote expired')
 if(role==='owner')check(balance(db,id,t)>=q.gross,'Insufficient settled balance')
 const out=fn()
 db.prepare('UPDATE withdrawal_quotes SET request_id=? WHERE id=?').run(out.id,q.id)
 if(role==='owner')entry(db,id,'cashout_reserve','debit',q.gross,out.id,t)
 return out
 })
}
function entry(db,id,kind,direction,amount,ref,t){
 db.prepare("INSERT INTO ledger_entries(id,kind,direction,shop_id,amount_paise,currency,source,external_ref,note,created_at) VALUES(?,?,?,?,?,'INR','provider',?,'',?)").run(kind+':'+ref,kind,direction,id,amount,kind+":"+ref,t)
}
function reconcile(db,e,t){
 const row=db.prepare('SELECT * FROM withdrawal_requests WHERE id=? AND shop_id=?').get(e.requestId,e.shopId)
 check(row&&row.amount_paise===e.amountPaise&&e.currency==='INR'&&['Completed','Failed'].includes(e.status),'Invalid provider outcome')
 if(['Completed','Failed'].includes(row.status)){check(row.status===e.status,'Conflicting payout outcome');return {duplicate:true}}
 if(e.status==='Failed')entry(db,row.shop_id,'cashout_release','credit',row.amount_paise,row.id,t)
 db.prepare('UPDATE withdrawal_requests SET status=?,updated_at=? WHERE id=?').run(e.status,t,row.id)
 return {status:e.status}
}
module.exports={balance,init,quote,reserve,reconcile,entry}
