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
 public long[] orderNumbers;
 public Dictionary<string,string> orderStages;
 public string shopId;
 public WindowsObservation[] windows;
 public AgentCounters counters;
 public bool paired,stale;
}
class QueueInfo {
 public string name,status,driver,port,capabilities,depth,progress="-",todayPages="Unavailable";
 public PrinterMeters meters=new PrinterMeters();
 public string Activity {get{
  if(Virtual)return "Virtual";
  if(Alert)return status;
  if(status=="Busy"||meters.health=="Busy")return "Busy";
  if(meters.health=="Check printer")return "Check printer";
  if(meters.health!="Idle")return status+" (queue only)";
  return depth=="0"?"Idle":"Queue unknown";
 }}
 public bool Alert{get{return !Virtual&&status!="Unknown"&&status!="Busy"&&status!="Idle";}}
 public bool Virtual{get{return System.Text.RegularExpressions.Regex.IsMatch(name+" "+driver,@"PDF|XPS|Fax|OneNote|Document Writer",System.Text.RegularExpressions.RegexOptions.IgnoreCase);}}
 public static QueueInfo[] Read(){
 var all=new List<QueueInfo>();
 try{using(var search=new ManagementObjectSearcher("SELECT Name,DriverName,PortName,WorkOffline,DetectedErrorState,PrinterStatus FROM Win32_Printer"))
 foreach(ManagementObject p in search.Get()){
 int e=Convert.ToInt32(p["DetectedErrorState"]),s=Convert.ToInt32(p["PrinterStatus"]);
 string state=e==4?"Paper out":e==8?"Paper jam":e==7?"Cover open":e==6?"Toner empty":e==5?"Low toner":e==9||s==7||Convert.ToBoolean(p["WorkOffline"])?"Offline":e==10?"Error":s==4?"Busy":s==3?"Idle":"Unknown";
 var q=new QueueInfo{name=(string)p["Name"],driver=(string)p["DriverName"],port=(string)p["PortName"],status=state,capabilities="Unknown",depth="?"};
 // Session zero has no user driver profile. For WSD the operator
 // validates the driver before each claim and again before submission.
 if(!q.Virtual&&(Environment.UserInteractive||!(q.port??"").StartsWith("WSD-",StringComparison.OrdinalIgnoreCase)))try{
 var ps=new System.Drawing.Printing.PrinterSettings{PrinterName=q.name};
 if(ps.IsValid)q.capabilities=(ps.SupportsColor?"Colour":"B&W")+(ps.CanDuplex?" / Duplex":" / Simplex")+(ps.PaperSizes.Cast<System.Drawing.Printing.PaperSize>().Any(x=>x.Kind==System.Drawing.Printing.PaperKind.A4)?" / A4":"");
 }catch{}
 all.Add(q);
 }
 }catch(ManagementException){}catch(UnauthorizedAccessException){}catch(System.Runtime.InteropServices.COMException){}
 // WMI may be restricted even though installed IPP queues are readable.
 if(all.Count==0){
  using(var root=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Print\Printers")){
   if(root!=null)foreach(var name in root.GetSubKeyNames()){
    using(var p=root.OpenSubKey(name)){
     if(p!=null)all.Add(new QueueInfo{name=name,driver=Convert.ToString(p.GetValue("Printer Driver")),port=Convert.ToString(p.GetValue("Port")),status="Unknown",depth="?",capabilities="Unknown"});
    }
   }
  }
 }
 try{using(var jobs=new ManagementObjectSearcher("SELECT Name,TotalPages,PagesPrinted FROM Win32_PrintJob")){
 var active=jobs.Get().Cast<ManagementObject>().Select(x=>new{name=Convert.ToString(x["Name"]),pages=Convert.ToInt64(x["PagesPrinted"]),total=Convert.ToInt64(x["TotalPages"])}).ToList();
 foreach(var q in all){
  var rows=active.Where(j=>j.name.StartsWith(q.name+",",StringComparison.OrdinalIgnoreCase)).ToList();
  q.depth=rows.Count.ToString();
  if(rows.Count==0)continue;
  if(!q.Alert)q.status="Busy";
  q.progress=rows.Sum(j=>j.pages)+" / "+(rows.All(j=>j.total>0)?rows.Sum(j=>j.total).ToString():"?");
 }
 }}catch(ManagementException){}catch(UnauthorizedAccessException){}catch(System.Runtime.InteropServices.COMException){}
 return all.ToArray();
 }
}
partial class InkAgent{
 // LocalService can read IPP but some WSD drivers expose paper sizes only
 // in the signed-in operator's session. Keep the lease and permit in the
 // service. The tray receives one render payload, never a cloud credential.
 const string DriverPipe="InkOraPilot.A4.v1";
 static PipeSecurity OperatorAccess(){
  var acl=new PipeSecurity();
  acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
  acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
  var sid=File.ReadAllText(Path.Combine(machineRoot,"operator.sid")).Trim();
  acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(sid),PipeAccessRights.ReadWrite,AccessControlType.Allow));
  return acl;
 }
 class DriverCaps { public bool colour,duplex; }
 static DriverCaps Capabilities(QueueInfo q){
  if(q==null||q.Virtual||q.status!="Idle"||q.depth!="0"||q.name.StartsWith(@"\\"))return null;
  var ps=new System.Drawing.Printing.PrinterSettings{PrinterName=q.name};
  if(!ps.IsValid||ps.PrintToFile||ps.PrinterName!=q.name||!ps.PaperSizes.Cast<System.Drawing.Printing.PaperSize>().Any(p=>p.Kind==System.Drawing.Printing.PaperKind.A4))return null;
  return new DriverCaps{colour=ps.SupportsColor,duplex=ps.CanDuplex};
 }
 static readonly Dictionary<string,DateTime> drivers=new Dictionary<string,DateTime>();
 static bool DriverAvailable(string id){
  lock(drivers){DateTime seen;return drivers.TryGetValue(id,out seen)&&DateTime.UtcNow<seen.AddSeconds(30);}
 }
 sealed class DriverSession:IDisposable {
  readonly NamedPipeServerStream pipe=new NamedPipeServerStream(DriverPipe,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,OperatorAccess());
  BinaryReader reader;
  BinaryWriter writer;
  System.Threading.Timer timeout;
  public DriverCaps Connect(QueueInfo q,PrinterMeters meter){
   var wait=pipe.BeginWaitForConnection(null,null);
   if(!wait.AsyncWaitHandle.WaitOne(2500))return null;
   pipe.EndWaitForConnection(wait);
   timeout=new System.Threading.Timer(_=>pipe.Dispose(),null,180000,-1);
   reader=new BinaryReader(pipe);writer=new BinaryWriter(pipe);
   writer.Write(q.name);writer.Write(q.port);writer.Write(meter.identity);
   writer.Write(Environment.GetEnvironmentVariable("PRINTFLIX_WSD_"+meter.identity));writer.Flush();
   if(!reader.ReadBoolean())return null;
   var caps=new DriverCaps{colour=reader.ReadBoolean(),duplex=reader.ReadBoolean()&&meter.duplex};
   lock(drivers)drivers[meter.identity]=DateTime.UtcNow;
   return caps;
  }
  public bool Ready(){writer.Write(true);writer.Flush();return reader.ReadBoolean();}
  public void NoJob(){writer.Write(false);writer.Flush();}
  public void Print(Job j,byte[] bytes){
   writer.Write(codec.Serialize(new{j.id,j.colour,j.duplex,j.landscape}));
   writer.Write(bytes.Length);writer.Write(bytes);writer.Flush();
   if(!reader.ReadBoolean())throw new IOException("Check output before retrying");
  }
  public void Dispose(){if(timeout!=null)timeout.Dispose();pipe.Dispose();}
 }
 internal static void StartPrintClient(){
  Task.Run(async delegate{
   while(!stopping){
    try{
     using(var p=new NamedPipeClientStream(".",DriverPipe,PipeDirection.InOut,PipeOptions.None,TokenImpersonationLevel.Identification)){
      p.Connect(2000);
      if(!p.GetAccessControl().GetOwner(typeof(SecurityIdentifier)).Equals(new SecurityIdentifier(WellKnownSidType.LocalServiceSid,null)))throw new UnauthorizedAccessException();
      HandleDriverRequest(p);
     }
    }catch(IOException){}catch(TimeoutException){}catch(Exception ex){System.Diagnostics.Trace.WriteLine(ex.GetType().Name);}
    await Task.Delay(750);
   }
  });
 }
 static void HandleDriverRequest(Stream p){
  var r=new BinaryReader(p);var w=new BinaryWriter(p);
  string name=r.ReadString(),port=r.ReadString(),id=r.ReadString(),addr=r.ReadString();
  Guid uuid;
  if(!port.StartsWith("WSD-",StringComparison.OrdinalIgnoreCase)||!Guid.TryParseExact(id,"N",out uuid)||id!=uuid.ToString("N"))return;
  Func<QueueInfo> queue=()=>QueueInfo.Read().FirstOrDefault(q=>q.name==name&&q.port==port);
  var caps=Capabilities(queue());
  if(caps!=null)Environment.SetEnvironmentVariable("PRINTFLIX_WSD_"+id,addr);
  w.Write(caps!=null);
  if(caps==null){w.Flush();return;}
  w.Write(caps.colour);w.Write(caps.duplex);w.Flush();
  if(!r.ReadBoolean())return;
  bool ready=Capabilities(queue())!=null;
  w.Write(ready);w.Flush();
  if(!ready)return;
  var job=codec.Deserialize<Job>(r.ReadString());
  int length=r.ReadInt32();
  if(length<5||length>150000000||job.colour==null||job.colour.Length>1000)throw new InvalidDataException();
  job.queue=name;job.identity=id;job.physical=true;job.copies=1;job.authorization="SHOP_PRINT_V2";
  var data=r.ReadBytes(length);
  try{
   if(data.Length!=length)throw new EndOfStreamException();
   ProcessPdf(job,data,true);
   w.Write(true);w.Flush();
  }finally{Array.Clear(data,0,data.Length);}
 }
 internal const string PipeName="InkOraPilot.Status.v1";
 static volatile Summary last=new Summary();
 static readonly JavaScriptSerializer codec=new JavaScriptSerializer();
 static string TestStatus(QueueInfo q,PrinterMeters m,bool checkDriver=true){
  if(q.Alert||q.status=="Busy")return q.status;
  if(m.observedUtc==DateTime.MinValue)return m.source=="Reading..."?"Reading IPP":m.probe;
  if(q.depth!="0")return "Queue unknown";
  if(DateTime.UtcNow>m.observedUtc.AddSeconds(25))return "IPP stale";
  if(m.health!="Idle")return m.health;
  if(String.IsNullOrEmpty(m.identity))return "Identity unknown";
  if(asService&&q.port.StartsWith("WSD-",StringComparison.OrdinalIgnoreCase)){
   if(!m.a4Ready)return "Load A4 paper";
   return !checkDriver||DriverAvailable(m.identity)?"Idle":"Open PrintFlix tray to verify A4";
  }
  if(!q.capabilities.Contains(" / A4"))return "A4 not reported";
  return "Idle";
 }
 static async Task SyncSummaryNow(){
 if(key=="")return;
 QueueInfo[] queues;try{queues=QueueInfo.Read();}catch{queues=new QueueInfo[0];}
 var local=queues.Where(q=>!q.Virtual&&!q.name.StartsWith(@"\\")&&!String.IsNullOrEmpty(q.port)).Take(40).Select(q=>{
  var m=q.port.StartsWith("WSD-",StringComparison.OrdinalIgnoreCase)?PrinterMeters.Fetch(q.name,q.port,false).GetAwaiter().GetResult():PrinterMeters.Read(q.name,q.port);
  string status=TestStatus(q,m);
  var copies=asService&&host==Brand.Site?m.CopyMeter(q.name,machineRoot).GetAwaiter().GetResult():null;
  return new{q.name,status,m.identity,m.ink,m.impressions,m.source,copies,ageMs=m.observedUtc==DateTime.MinValue?-1:(int)(DateTime.UtcNow-m.observedUtc).TotalMilliseconds,a4=q.capabilities.Contains(" / A4")};
 }).ToArray();
 var bytes=await Request("v1/agents/shop-summary",new{pc=Environment.MachineName,local,testProtocol=1,panel=1}).ConfigureAwait(false);
 var snap=codec.Deserialize<Summary>(Encoding.UTF8.GetString(bytes));
 snap.sync=DateTime.Now.ToString("g");snap.paired=true;snap.stale=false;snap.error=null;snap.reasonCode="";snap.endpoint=host;
 last=snap;
 }
 static void StartBridge(){
 Task.Run(async delegate{
 int backoff=10000;
 while(!stopping){
 try{
 if(key!=""&&new Uri(host).IsLoopback&&String.IsNullOrEmpty(Environment.GetEnvironmentVariable("INKORA_ENDPOINT"))){
  last.stale=true;last.error="Old local pairing paused. Enter a new code from printflix.in/merchant/devices to switch to the live shop.";
 }else if(key!=""&&!pairing){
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
 var previous=key;for(int elapsed=0;elapsed<backoff&&previous==key&&!stopping;elapsed+=500)await Task.Delay(500);
 }
 });
 Task.Run(delegate{
 var acl=OperatorAccess();
 while(!stopping)try{
 using(var p=new NamedPipeServerStream(PipeName,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl)){
 p.WaitForConnection();
 using(var timeout=new System.Threading.Timer(_=>p.Dispose(),null,95000,-1)){
 var input=new BinaryReader(p);var output=new BinaryWriter(p);
 var command=input.ReadString();
 string message=null;
 if(busy&&command!="status")message="Finish the active test first.";
 else if(command.StartsWith("endpoint:")){
  if(key!=""&&command.Substring(9).Trim().TrimEnd('/')!=host.TrimEnd('/'))message="Unpair this installation before changing servers.";
  else
  try{
   SaveEndpoint(command.Substring(9));
   if(key!="")SyncSummaryNow().GetAwaiter().GetResult();
   else last.endpoint=host;
  }catch(Exception ex){message=ex.Message;}
 }else if(command.StartsWith("pair:")&&System.Text.RegularExpressions.Regex.IsMatch(command,@"^pair:[A-Za-z0-9]{6,32}$")){
  try{
  pairing=true;
  var result=PairDevice(command.Substring(5)).GetAwaiter().GetResult();
  var encrypted=ProtectedData.Protect(Encoding.UTF8.GetBytes(result.secret),null,DataProtectionScope.LocalMachine);
  var file=Path.Combine(machineRoot,"device.dat");
  var tmp=file+"."+Guid.NewGuid().ToString("N");
  try{
   File.WriteAllBytes(tmp,encrypted);
   lock(credentialLock){
    if(File.Exists(file))File.Replace(tmp,file,null);else File.Move(tmp,file);
    SaveEndpoint(PairSite(command.Substring(5)));key=result.secret;
    last=new Summary{paired=true,shop=result.shop,endpoint=host};
   }
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
  }catch(AgentApiException aex){message=string.IsNullOrEmpty(aex.Message)?"Pairing rejected ("+aex.Code+")":aex.Message+" ("+aex.Code+")";}
  catch(Exception ex){message=NetworkIssue(ex);}
  finally{pairing=false;}
 }else if(command=="unpair"&&key!=""){
  key="";last=new Summary{paired=false,endpoint=host};
  try{File.Delete(Path.Combine(machineRoot,"device.dat"));}catch{}
 }else if(command!="status")message="Pairing unavailable. Enter a valid 6-32 char pairing code.";
 var state=last;state.monitor=monitorState;state.windows=recentWindows;state.endpoint=host;state.paired=key!="";output.Write(codec.Serialize(message==null?state:new Summary{error=message,endpoint=host,paired=key!=""}));output.Flush();p.WaitForPipeDrain();
 }
 }
 }catch{System.Threading.Thread.Sleep(250);}
 });
 }
}
