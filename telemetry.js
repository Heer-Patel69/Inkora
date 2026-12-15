// Count each paid order once. The print journal records groups, never confirmed sheets.
function counters(db,state,id,t){
 const start=Math.floor((t+19800000)/86400000)*86400000-19800000
 function period(from){
 const paid=state.orders.filter(o=>o.shop===id&&o.paid>=from&&o.paid)
 const jobs=paid.flatMap(o=>o.groups.map(g=>({o,g})))
 const lines=db.prepare('SELECT COUNT(*) n,sum(pages) pages FROM offline_events WHERE shop_id=? AND observed_at>=?').get(id,from)
 let pending=0,printing=0,completed=0,failed=0,review=0,pages=0,sheets=0
 for(const {o,g} of jobs){
 const claim=Object.values(state.claims||{}).find(c=>c.id===o.id&&o.groups[c.index]===g)
 if(g.done)completed++
 else if(claim?.stage==='Review')review++
 else if(g.expired||['Failed','Refunded','Cancelled'].includes(o.status))failed++
 else if(claim||g.printer!=null)printing++
 else pending++
 pages+=g.pages
 const sides=g.files.reduce((n,f)=>n+Math.ceil(f.pages.length/(g.layout?.nup||1)),0)
 sheets+=Math.ceil(sides/(g.duplex?2:1))*g.copies
 }
 return {orders:paid.length,pending,printing,completed,failed,review,pages,sheets,confirmed:null,offline:lines.n,observed:lines.pages}
 }
 return {today:period(start),lifetime:period(0)}
}
module.exports={counters}
