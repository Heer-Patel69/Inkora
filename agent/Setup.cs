using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Security.AccessControl;
using System.Security.Principal;
using System.ServiceProcess;
using System.Windows.Forms;
class Setup {
 const string name="InkOraPilot";
 static string install=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"InkOraPilot");
 static string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"InkOraPilot");
 static void Run(string exe,string args){
 using(var p=Process.Start(new ProcessStartInfo(exe,args){UseShellExecute=false,CreateNoWindow=true})){
 p.WaitForExit();if(p.ExitCode!=0)throw new Exception("Operation stopped. Verify pairing or Windows permissions.");
 }}
 static void ArchiveFolders(){
 var suffix=".retained-"+Guid.NewGuid().ToString("N");
 if(Directory.Exists(install))Directory.Move(install,install+suffix);
 if(Directory.Exists(data))Directory.Move(data,data+suffix);
 }
 static void StopInstalledUi(){
 try{
  foreach(var proc in Process.GetProcessesByName("InkOraAgent")){
   try{
    // Session zero is the service. Let ServiceController stop it gracefully.
    if(proc.SessionId==0)continue;
    var mm=proc.MainModule;
    var fn=mm!=null&&mm.FileName!=null?mm.FileName:"";
    if(string.Equals(fn,Path.Combine(install,"InkOraAgent.exe"),StringComparison.OrdinalIgnoreCase)){proc.CloseMainWindow();if(!proc.WaitForExit(3000))proc.Kill();}
   }catch{}
  }
 }catch{}
}
static void Sc(string args){Run(Path.Combine(Environment.SystemDirectory,"sc.exe"),args);}
 static void Extract(string target){
 using(var archive=new ZipArchive(typeof(Setup).Assembly.GetManifestResourceStream("payload"))){
 foreach(var e in archive.Entries){
 string file=Path.GetFullPath(Path.Combine(target,e.FullName));
 if(!file.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
 if(e.Name=="")continue;
 Directory.CreateDirectory(Path.GetDirectoryName(file));e.ExtractToFile(file,false);
 }}}
 // Called by an installed tray after checking the signed pilot manifest and package.
 // Only the service installer needs administrator approval. Reopen the tray as the operator.
 static int ApplyUpdate(){
  using(var user=WindowsIdentity.GetCurrent()){
   if(new WindowsPrincipal(user).IsInRole(WindowsBuiltInRole.Administrator))return 2;
   var target=Path.Combine(install,"InkOraAgent.exe");
   if(!File.Exists(target))return 2;
   try{
    using(var update=Process.Start(new ProcessStartInfo(Application.ExecutablePath,"--update "+user.User.Value){UseShellExecute=true,Verb="runas"})){
     update.WaitForExit();
     if(update.ExitCode!=0)return update.ExitCode;
    }
   }catch(System.ComponentModel.Win32Exception ex){return ex.NativeErrorCode==1223?1223:1;}
   using(var service=new ServiceController(name))service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(40));
   Process.Start(new ProcessStartInfo(target,"--desktop --background"){UseShellExecute=false,WorkingDirectory=install,CreateNoWindow=true});
   return 0;
  }
 }
 [STAThread] static int Main(string[] args){
 try{
 if(args.Length==1&&args[0]=="--apply-update")return ApplyUpdate();
 if(args.Length==1&&args[0]=="--verify"){
 using(var a=new ZipArchive(typeof(Setup).Assembly.GetManifestResourceStream("payload"))){
 foreach(var e in a.Entries)using(var s=e.Open())s.CopyTo(Stream.Null);
 return a.GetEntry("InkOraAgent.exe")!=null&&a.GetEntry("pdfium.dll")!=null?0:1;}
 }
 Application.EnableVisualStyles();
 if(args.Length==0){Application.Run(new Wizard());return 0;}
 if(args.Length==2&&args[0]=="--capture"){var f=new Wizard();f.Shown+=(a,b)=>{using(var pic=new System.Drawing.Bitmap(f.Width,f.Height)){f.DrawToBitmap(pic,new System.Drawing.Rectangle(0,0,f.Width,f.Height));pic.Save(args[1]);}f.Close();};Application.Run(f);return 0;}
 if(args.Length!=2||!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)||!(args[0]=="--install"||args[0]=="--update"||args[0]=="--remove"))return 2;
 var isInstallOrUpdate=args[0]=="--install"||args[0]=="--update";
 var user=new SecurityIdentifier(args[1]);
 bool exists=false;
 foreach(var s in ServiceController.GetServices())if(s.ServiceName==name)exists=true;
 if(exists){
 StopInstalledUi();
 using(var s=new ServiceController(name)){if(s.Status!=ServiceControllerStatus.Stopped){s.Stop();s.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(45));}}
 if(isInstallOrUpdate){
 string backup=install+".backup-"+Guid.NewGuid().ToString("N");
 try{Directory.Move(install,backup);Directory.CreateDirectory(install);Extract(install);File.WriteAllText(Path.Combine(data,"operator.sid"),user.Value);Wizard.Links(true);Sc("config "+name+" DisplayName= \"PrintFlix Pilot Agent\"");Sc("start "+name);return 0;}
 catch{if(Directory.Exists(backup)){if(Directory.Exists(install))Directory.Move(install,install+".failed-"+Guid.NewGuid().ToString("N"));Directory.Move(backup,install);}Sc("start "+name);throw;}
 }
 Wizard.Links(false);
 Sc("delete "+name);
 File.Delete(Path.Combine(data,"device.dat"));
 foreach(var file in new[]{"InkOraAgent.exe","pdfium.dll"})File.Delete(Path.Combine(install,file));
 ArchiveFolders();
 MessageBox.Show("Service removed. Local history and license notices retained.");return 0;
 }
 if(args[0]=="--remove")return 2;
 if(Directory.Exists(data))throw new Exception("Archive the existing InkOraPilot data folder before reinstalling.");
 var acl=new DirectorySecurity();acl.SetAccessRuleProtection(true,false);
 foreach(var sid in new[]{WellKnownSidType.BuiltinAdministratorsSid,WellKnownSidType.LocalSystemSid,WellKnownSidType.LocalServiceSid}){
 acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid,null),sid==WellKnownSidType.LocalServiceSid?FileSystemRights.Modify:FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));}
 if(Directory.Exists(install))throw new Exception("Archive the existing InkOraPilot application folder first.");
 Directory.CreateDirectory(install);Extract(install);
 Directory.CreateDirectory(data,acl);
 var exe=Path.Combine(install,"InkOraAgent.exe");
 File.WriteAllText(Path.Combine(data,"operator.sid"),user.Value);
 Sc("create "+name+" binPath= \"\\\""+exe+"\\\" --service\" start= auto obj= \"NT AUTHORITY\\LocalService\" DisplayName= \"PrintFlix Pilot Agent\"");
 Sc("failure "+name+" reset= 86400 actions= restart/10000/restart/30000/restart/60000");
 Sc("start "+name);
 using(var s=new ServiceController(name))s.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(30));
 Wizard.Links(true);return 0;
 }catch(Exception e){if(args.Length>0&&args[0]=="--capture")return 7;MessageBox.Show(e.Message,"PrintFlix Setup");return 1;}
 }
}
