using System;
using System.IO;
using System.ServiceProcess;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Text;
using System.Security.Cryptography;
using System.Windows.Forms;

partial class InkAgent {
 static readonly string machineRoot=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"InkOraPilot");
 static bool asService;
 static int ServiceMain(){
 asService=true;
 ServiceBase.Run(new Background());
 return 0;
 }
 sealed class Background:ServiceBase {
 Task worker;
 public Background(){ServiceName="InkOraPilot";CanStop=true;CanShutdown=true;CanHandlePowerEvent=true;}
 protected override void OnStart(string[] args){
 stopping=false;
 var credential=Path.Combine(machineRoot,"device.dat");
 if(File.Exists(credential))key=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(credential),null,DataProtectionScope.LocalMachine));
 if(System.Text.RegularExpressions.Regex.IsMatch(key,"^[a-f0-9]{76}$"))host=Brand.Site;
 if(key==""&&new Uri(host).IsLoopback&&String.IsNullOrEmpty(Environment.GetEnvironmentVariable("INKORA_ENDPOINT")))host=Brand.Site;
 simulation=true;
 worker=Task.Run(async ()=>{Journal.Open(machineRoot);StartBridge();await Task.WhenAll(Loop(),Journal.Observe());});
 worker.ContinueWith(t=>Environment.Exit(1),TaskContinuationOptions.OnlyOnFaulted);
 }
 protected override bool OnPowerEvent(PowerBroadcastStatus mode){
 if(mode==PowerBroadcastStatus.ResumeAutomatic||mode==PowerBroadcastStatus.ResumeSuspend||mode==PowerBroadcastStatus.ResumeCritical){
 lock(drivers)drivers.Clear();
 try{wakeSignal.Release();}catch(SemaphoreFullException){}
 }
 return true;
 }
 protected override void OnStop(){stopping=true;RequestAdditionalTime(30000);worker.Wait(25000);}
 protected override void OnShutdown(){stopping=true;worker.Wait(10000);}
 }
 static int Provision(){
 var code=Microsoft.VisualBasic.Interaction.InputBox("Enter a fresh five-minute code from Device setup. Only owner-authorized test pages use paper.","PrintFlix service pairing","",-1,-1);
 if(String.IsNullOrWhiteSpace(code))return 2;
 try{
 var response=PairDevice(code).GetAwaiter().GetResult();
 SaveEndpoint(PairSite(code));
 File.WriteAllBytes(Path.Combine(machineRoot,"device.dat"),ProtectedData.Protect(Encoding.UTF8.GetBytes(response.secret),null,DataProtectionScope.LocalMachine));
 return 0;
 }catch{MessageBox.Show("Pairing failed. Check the internet connection and generate a new code.");return 1;}
 }
 static partial class Journal {
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)]
 static extern int sqlite3_open16(string file,out IntPtr db);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl,ExactSpelling=true)]
 static extern int sqlite3_exec(IntPtr db,byte[] sql,IntPtr cb,IntPtr arg,IntPtr err);
 static IntPtr db;
 internal static string Folder;
 static void Sql(string sql){
 if(sqlite3_exec(db,Encoding.UTF8.GetBytes(sql+"\0"),IntPtr.Zero,IntPtr.Zero,IntPtr.Zero)!=0)throw new IOException("Journal write failed");
 }
 public static void Open(string folder){
 Folder=folder;
 var render=Path.Combine(folder,"render");
 if(Directory.Exists(render)&&(File.GetAttributes(render)&FileAttributes.ReparsePoint)==0){
  foreach(var temp in Directory.EnumerateFiles(render,"*.pftmp")){
   Guid id;
   if(!Guid.TryParseExact(Path.GetFileNameWithoutExtension(temp),"N",out id))continue;
   try{File.Delete(temp);}catch(IOException){}catch(UnauthorizedAccessException){}
  }
 }
 if(sqlite3_open16(Path.Combine(folder,"queue.db"),out db)!=0)throw new IOException("Cannot open job journal");
 Sql("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS pf_review(attempt TEXT PRIMARY KEY,device TEXT,body TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS jobs(attempt TEXT PRIMARY KEY,job TEXT,state TEXT,updated INTEGER);UPDATE jobs SET state='review' WHERE state IN ('preparing','submitting');DELETE FROM jobs WHERE state='done' AND updated<strftime('%s','now')-2592000;");
 }
 // Persist only protected attempt data. A recovery can report uncertainty,
 // never submit a job or recover a document from disk.
 static string Scope(string key){
  using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-","");
 }
 public static void Pending(Job j,string key){
  if(db==IntPtr.Zero)throw new IOException("Journal unavailable");
  var raw=Encoding.UTF8.GetBytes(new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{j.ticket,j.identity,j.id,j.ippId,j.impressions,j.sheets}));
  var cipher=ProtectedData.Protect(raw,null,DataProtectionScope.CurrentUser);
  Array.Clear(raw,0,raw.Length);
  Sql("INSERT OR REPLACE INTO pf_review VALUES('"+Scope(j.ticket)+"','"+Scope(key)+"','"+Convert.ToBase64String(cipher)+"',strftime('%s','now'))");
 }
 public static async Task Reconcile(string paired){
  if(db==IntPtr.Zero||host!=Brand.Site||paired=="")return;
  foreach(var record in Read("SELECT body FROM pf_review WHERE device='"+Scope(paired)+"' ORDER BY created LIMIT 8")){
   if(host!=Brand.Site||key!=paired||stopping)return;
   try{
    var bytes=ProtectedData.Unprotect(Convert.FromBase64String(record),null,DataProtectionScope.CurrentUser);
    var j=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Job>(Encoding.UTF8.GetString(bytes));
    Array.Clear(bytes,0,bytes.Length);
    var response=await Request("v1/agents/print/review",new{ticket=j.ticket,identity=j.identity,j.id,j.ippId,j.impressions,j.sheets});
    if(Encoding.UTF8.GetString(response)=="{\"ok\":true}")Sql("DELETE FROM pf_review WHERE attempt='"+Scope(j.ticket)+"'");
   }catch(Exception){Status("Print outcome awaiting reconciliation");}
  }
 }
 public static void Mark(Job j,string stage){
 if(db==IntPtr.Zero)return;
 if(!System.Text.RegularExpressions.Regex.IsMatch(j.id,"^[A-Z0-9]{10}$"))throw new InvalidDataException();
 string id;
 using(var sha=SHA256.Create())id=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(j.ticket))).Replace("-","");
 Sql((stage=="preparing"?"INSERT":"INSERT OR REPLACE")+" INTO jobs VALUES('"+id+"','"+j.id+"','"+stage+"',strftime('%s','now'));");
 }
 }
}
