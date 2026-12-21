using System;
using System.Diagnostics.Eventing.Reader;
using System.Runtime.InteropServices;
using System.Linq;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

// A Windows 307 event is a spooler estimate. Windows can replace the
// document name with "Print Document", so it cannot prove a walk-in sale.
class WindowsObservation{
 public string eventId,printerId;
 public long observedAt;
 public int pages;
}
partial class InkAgent{
 static volatile WindowsObservation[] recentWindows=new WindowsObservation[0];
 internal static WindowsObservation[] TodayWindows=new WindowsObservation[0];
 static string ObservationId(long record,long timestamp){
  using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Environment.MachineName+"|"+record+"|"+timestamp))).Replace("-","");
 }
 static string monitorState="Waiting for pairing";
 // Read locally even before pairing. Do not backfill the shop ledger.
 internal static void TodayByQueue(QueueInfo[] queues,WindowsObservation[] pending){
  const string channel="Microsoft-Windows-PrintService/Operational";
  var midnight=DateTime.UtcNow.AddMinutes(330).Date.AddMinutes(-330);
  long start=new DateTimeOffset(midnight).ToUnixTimeMilliseconds();
  var rows=new Dictionary<string,WindowsObservation>();
  foreach(var row in TodayWindows.Concat(pending??new WindowsObservation[0]))
   if(row.observedAt>=start&&queues.Any(q=>q.name==row.printerId&&!q.Virtual))rows[row.eventId]=row;
  try{
   using(var config=new EventLogConfiguration(channel)){if(!config.IsEnabled)throw new InvalidOperationException();}
   var query="*[System[(EventID=307) and TimeCreated[@SystemTime >= '"+midnight.ToString("yyyy-MM-ddTHH:mm:ss.fffZ",System.Globalization.CultureInfo.InvariantCulture)+"']]]";
   using(var log=new EventLogReader(new EventLogQuery(channel,PathType.LogName,query))){
    for(;;)using(var ev=log.ReadEvent()){
     if(ev==null)break;
     var p=ev.Properties;
     int pages;
     if(p.Count<8||!Int32.TryParse(Convert.ToString(p[7].Value),out pages)||pages<=0)continue;
     string printer=Convert.ToString(p[4].Value);
     if(!ev.TimeCreated.HasValue||!ev.RecordId.HasValue||!queues.Any(q=>q.name==printer&&!q.Virtual))continue;
     var time=new DateTimeOffset(ev.TimeCreated.Value).ToUnixTimeMilliseconds();
     string id=ObservationId(ev.RecordId.Value,time);
     rows[id]=new WindowsObservation{eventId=id,observedAt=time,printerId=printer,pages=pages};
    }
   }
  }catch(EventLogException){}catch(InvalidOperationException){}catch(UnauthorizedAccessException){}catch(System.Security.SecurityException){}
  TodayWindows=rows.Values.OrderByDescending(v=>v.observedAt).ToArray();
  foreach(var q in queues.Where(q=>!q.Virtual)){
   var pages=TodayWindows.Where(v=>v.printerId==q.name).Sum(v=>(long)v.pages);
   q.todayPages=pages>0?pages.ToString():"No events";
  }
 }
 static partial class Journal{
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
 delegate int ReadRow(IntPtr ctx,int count,IntPtr values,IntPtr columns);
 [DllImport("winsqlite3.dll",EntryPoint="sqlite3_exec",CallingConvention=CallingConvention.Cdecl,ExactSpelling=true)]
 static extern int Query(IntPtr db,byte[] sql,ReadRow cb,IntPtr ctx,IntPtr error);
 static List<string> Read(string sql){
 var rows=new List<string>();
 if(Query(db,Encoding.UTF8.GetBytes(sql+"\0"),(c,n,v,k)=>{rows.Add(Marshal.PtrToStringAnsi(Marshal.ReadIntPtr(v)));return 0;},IntPtr.Zero,IntPtr.Zero)!=0)throw new InvalidOperationException();
 return rows;
 }
 public static async Task Observe(){
 const string channel="Microsoft-Windows-PrintService/Operational";
 Sql("CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,body TEXT);CREATE TABLE IF NOT EXISTS cursor307(last INTEGER);");
 while(!stopping){
 if(key!=""){
 try{
 using(var config=new EventLogConfiguration(channel)){
 if(!config.IsEnabled)throw new InvalidOperationException("Print history disabled");
 }
 var cursor=Read("SELECT last FROM cursor307").FirstOrDefault();
 if(cursor==null){
 using(var log=new EventLogReader(new EventLogQuery(channel,PathType.LogName,"*"){ReverseDirection=true}))
 using(var e=log.ReadEvent()){cursor=(e==null?0:e.RecordId.Value).ToString();Sql("INSERT INTO cursor307 VALUES("+cursor+")");}
 }
 var printers=QueueInfo.Read();
 using(var log=new EventLogReader(new EventLogQuery(channel,PathType.LogName,"*[System[(EventID=307) and (EventRecordID > "+cursor+")]]"))){
 for(int i=0;i<80;i++)using(var ev=log.ReadEvent()){
 if(ev==null)break;
 var p=ev.Properties;
 if(p.Count>=8&&ev.TimeCreated.HasValue){
 var q=printers.FirstOrDefault(x=>x.name==Convert.ToString(p[4].Value));
 int pages;
 if(q!=null&&!q.Virtual&&!q.name.StartsWith(@"\\")&&!Convert.ToString(p[1].Value).StartsWith("InkOra ",StringComparison.OrdinalIgnoreCase)&&!Convert.ToString(p[1].Value).StartsWith("PrintFlix ",StringComparison.OrdinalIgnoreCase)&&Int32.TryParse(Convert.ToString(p[7].Value),out pages)&&pages>0&&pages<50000){
 long timestamp=new DateTimeOffset(ev.TimeCreated.Value).ToUnixTimeMilliseconds();
 string id=ObservationId(ev.RecordId.Value,timestamp);
 var body=new JavaScriptSerializer().Serialize(new{eventId=id,printerId=q.name,observedAt=timestamp,pages,source="spooler307"});
 Sql("INSERT OR IGNORE INTO outbox VALUES('"+id+"','"+Convert.ToBase64String(Encoding.UTF8.GetBytes(body))+"')");
 }}
 Sql("UPDATE cursor307 SET last="+ev.RecordId.Value);
 }}
 monitorState="PrintService events • spooler estimates";
 }catch{monitorState="History off or inaccessible. See Printers > Enable history.";}
 if(host==Brand.Site){
  // The pilot explicitly rejects offline imports. Preserve the local
  // outbox and never turn ambiguous spooler rows into online payments.
  try{
   var decoder=new JavaScriptSerializer();
   recentWindows=Read("SELECT body FROM outbox ORDER BY rowid DESC LIMIT 200")
    .Select(v=>decoder.Deserialize<WindowsObservation>(Encoding.UTF8.GetString(Convert.FromBase64String(v)))).ToArray();
   monitorState+=" • Local history only";
  }catch{monitorState+=" • Local history unavailable";}
  await Task.Delay(5000);
  continue;
 }
 try{
 var rows=Read("SELECT body FROM outbox LIMIT 25");
 if(rows.Count>0){
 var codec=new JavaScriptSerializer();
 var events=rows.Select(b=>codec.DeserializeObject(Encoding.UTF8.GetString(Convert.FromBase64String(b)))).ToArray();
 var result=codec.Deserialize<Ack>(Encoding.UTF8.GetString(await Request("v1/agents/offline-events/batch",new{events})));
 // Only clear the outbox after both idempotent writes have succeeded.
  var telEvents=events.OfType<Dictionary<string,object>>().Select(ev=>new{
   eventId="tel_"+Convert.ToString(ev["eventId"]),
   pcName=Environment.MachineName,
   source="offline",
   channel="WALK_IN",
   confidence="ESTIMATED",
   sourceEpoch=Environment.MachineName+":spooler307",
   category="job_completed",
   printerName=ev.ContainsKey("printerId")?Convert.ToString(ev["printerId"]):"",
   pages=ev.ContainsKey("pages")?Convert.ToInt32(ev["pages"]):0,
   physicalSheets=ev.ContainsKey("pages")?Convert.ToInt32(ev["pages"]):0,
   status="Observed",
   observedAt=ev.ContainsKey("observedAt")?Convert.ToInt64(ev["observedAt"]):0
  }).ToArray();
  await Request("v1/agents/telemetry",new{pc=Environment.MachineName,events=telEvents});
 var doneIds=(result!=null&&result.accepted!=null?result.accepted:new string[0]).Concat(result!=null&&result.duplicate!=null?result.duplicate:new string[0]);
 foreach(string id in doneIds)if(System.Text.RegularExpressions.Regex.IsMatch(id,"^[A-Fa-f0-9]{64}$"))Sql("DELETE FROM outbox WHERE id='"+id.ToUpperInvariant()+"'");
 }
 monitorState+=" • Pending "+Read("SELECT count(*) FROM outbox")[0];
 }catch{monitorState+=" • Pending sync";}
 }
 await Task.Delay(15000);
 }
 }
 class Ack{public string[] accepted,duplicate;}
 }
}
