using System;
using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Text;
using System.Linq;
using System.Management;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class CounterBucket{
 public int ordersReceived,pendingJobs,printingJobs,completedJobs,failedJobs,totalPagesPrinted,physicalSheets,onlineJobsCompleted,offlineObservedJobs;
}
class AgentCounters{
 public CounterBucket today,lifetime;
 public string spoolerCaveat,scopeCaveat;
}
class Summary{
 public string shop,cap,error,sync,monitor,endpoint,reasonCode;
 public string[][] printers,pcs,jobs,faults;
 public AgentCounters counters;
 public bool paired,stale;
}
class QueueInfo {
 public string name,status,driver,port,capabilities,depth;
 public bool Virtual{get{return System.Text.RegularExpressions.Regex.IsMatch(name+" "+driver,@"PDF|XPS|Fax|OneNote|Document Writer",System.Text.RegularExpressions.RegexOptions.IgnoreCase);}}
 public static QueueInfo[] Read(){
 var all=new List<QueueInfo>();
 using(var search=new ManagementObjectSearcher("SELECT Name,DriverName,PortName,WorkOffline,DetectedErrorState,PrinterStatus FROM Win32_Printer"))
 foreach(ManagementObject p in search.Get()){
 int e=Convert.ToInt32(p["DetectedErrorState"]),s=Convert.ToInt32(p["PrinterStatus"]);
 string state=e==4?"Paper out":e==8?"Paper jam":e==7?"Cover open":e==6?"Toner empty":e==5?"Low toner":e==9||s==7||Convert.ToBoolean(p["WorkOffline"])?"Offline":s==4?"Busy":e==10?"Error":"Unknown";
 var q=new QueueInfo{name=(string)p["Name"],driver=(string)p["DriverName"],port=(string)p["PortName"],status=state,capabilities="Unknown",depth="?"};
 try{
 var ps=new System.Drawing.Printing.PrinterSettings{PrinterName=q.name};
 if(ps.IsValid)q.capabilities=(ps.SupportsColor?"Colour":"B&W")+(ps.CanDuplex?" / Duplex":" / Simplex")+(ps.PaperSizes.Cast<System.Drawing.Printing.PaperSize>().Any(x=>x.Kind==System.Drawing.Printing.PaperKind.A4)?" / A4":"");
 }catch{}
 all.Add(q);
 }
 using(var jobs=new ManagementObjectSearcher("SELECT Name FROM Win32_PrintJob")){
 var names=jobs.Get().Cast<ManagementObject>().Select(x=>Convert.ToString(x["Name"])).ToList();
 foreach(var q in all)q.depth=names.Count(n=>n.StartsWith(q.name+",",StringComparison.OrdinalIgnoreCase)).ToString();
 }
 return all.ToArray();
 }
}
partial class InkAgent{
 internal const string PipeName="InkOraPilot.Status.v1";
 static volatile Summary last=new Summary();
 static readonly JavaScriptSerializer codec=new JavaScriptSerializer();
 static async Task SyncSummaryNow(){
 if(key=="")return;
 QueueInfo[] queues;try{queues=QueueInfo.Read();}catch{queues=new QueueInfo[0];}
 var local=queues.Where(q=>!q.Virtual).Select(q=>new{q.name,q.status}).ToArray();
 var bytes=await Request("v1/agents/shop-summary",new{pc=Environment.MachineName,local}).ConfigureAwait(false);
 var snap=codec.Deserialize<Summary>(Encoding.UTF8.GetString(bytes));
 snap.sync=DateTime.Now.ToString("g");snap.paired=true;snap.stale=false;snap.error=null;snap.reasonCode="";snap.endpoint=host;
 last=snap;
 }
 static void StartBridge(){
 Task.Run(async delegate{
 int backoff=10000;
 while(!stopping){
 try{
 if(key!=""){
 await SyncSummaryNow();
 backoff=10000;
 }
 }catch(AgentApiException aex){
 last.stale=true;last.endpoint=host;last.reasonCode=aex.Code;
 if(aex.StatusCode==401||aex.Code=="TOKEN_REVOKED"){
  key="";last.paired=false;last.error="Device disconnected or token revoked. Enter a fresh pairing code from Device setup.";
  try{File.Delete(Path.Combine(machineRoot,"device.dat"));}catch{}
 }else{
  last.error="Sync error ("+(string.IsNullOrEmpty(aex.Code)?("HTTP "+aex.StatusCode):aex.Code)+"): "+aex.Message;
 }
 backoff=Math.Min(30000,backoff*2);
 }catch{
 last.stale=true;last.endpoint=host;last.reasonCode="BACKEND_UNREACHABLE";
 last.error="Sync unavailable: backend unreachable at "+host;
 backoff=Math.Min(30000,backoff*2);
 }
 await Task.Delay(backoff+new Random().Next(250,900));
 }
 });
 Task.Run(delegate{
 var acl=new PipeSecurity();
 acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
 acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
 var sid=File.ReadAllText(Path.Combine(machineRoot,"operator.sid")).Trim();
 acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(sid),PipeAccessRights.ReadWrite,AccessControlType.Allow));
 while(!stopping)try{
 using(var p=new NamedPipeServerStream(PipeName,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl)){
 p.WaitForConnection();
 using(var timeout=new System.Threading.Timer(_=>p.Dispose(),null,15000,-1)){
 var input=new BinaryReader(p);var output=new BinaryWriter(p);
 var command=input.ReadString();
 string message=null;
 if(command.StartsWith("endpoint:")){
  try{
   SaveEndpoint(command.Substring(9));
   if(key!="")SyncSummaryNow().GetAwaiter().GetResult();
   else last.endpoint=host;
  }catch(Exception ex){message=ex.Message;}
 }else if(command.StartsWith("pair:")&&System.Text.RegularExpressions.Regex.IsMatch(command,@"^pair:[A-Za-z0-9]{6,32}$")){
  try{
  var result=Call("v1/agents/pair",new{code=command.Substring(5),pc=Environment.MachineName}).GetAwaiter().GetResult();
  var encrypted=ProtectedData.Protect(Encoding.UTF8.GetBytes(result.secret),null,DataProtectionScope.LocalMachine);
  File.WriteAllBytes(Path.Combine(machineRoot,"device.dat"),encrypted);
  key=result.secret;last=new Summary{paired=true,shop=result.shop,endpoint=host};
  try{SyncSummaryNow().GetAwaiter().GetResult();}catch{}
  }catch(AgentApiException aex){message=string.IsNullOrEmpty(aex.Message)?"Pairing rejected ("+aex.Code+")":aex.Message+" ("+aex.Code+")";}
  catch{message="Backend unreachable at "+host+". Check server and retry.";}
 }else if(command=="unpair"&&key!=""){
  key="";last=new Summary{paired=false,endpoint=host};
  try{File.Delete(Path.Combine(machineRoot,"device.dat"));}catch{}
 }else if(command!="status")message="Pairing unavailable. Enter a valid 6-32 char pairing code.";
 var state=last;state.monitor=monitorState;state.endpoint=host;state.paired=key!="";output.Write(codec.Serialize(message==null?state:new Summary{error=message,endpoint=host,paired=key!=""}));output.Flush();p.WaitForPipeDrain();
 }
 }
 }catch{System.Threading.Thread.Sleep(250);}
 });
 }
}
