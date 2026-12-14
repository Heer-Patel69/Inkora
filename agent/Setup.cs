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
 static void Sc(string args){Run(Path.Combine(Environment.SystemDirectory,"sc.exe"),args);}
 static void Extract(string target){
 using(var archive=new ZipArchive(typeof(Setup).Assembly.GetManifestResourceStream("payload"))){
 foreach(var e in archive.Entries){
 string file=Path.GetFullPath(Path.Combine(target,e.FullName));
 if(!file.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
 if(e.Name=="")continue;
 Directory.CreateDirectory(Path.GetDirectoryName(file));e.ExtractToFile(file,false);
 }}}
 [STAThread] static int Main(string[] args){
 try{
 if(args.Length==1&&args[0]=="--verify"){
 using(var a=new ZipArchive(typeof(Setup).Assembly.GetManifestResourceStream("payload"))){
 foreach(var e in a.Entries)using(var s=e.Open())s.CopyTo(Stream.Null);
 return a.GetEntry("InkOraAgent.exe")!=null&&a.GetEntry("pdfium.dll")!=null?0:1;}
 }
 if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)){
 if(args.Length>0)return 2;
 if(MessageBox.Show("InkOra Windows x64 pilot\n\nInstall a background service with automatic startup and recovery, or remove it. Administrator approval is needed. Keep the local InkOra backend running. No physical prints in service mode.","InkOra Setup",MessageBoxButtons.OKCancel)!=DialogResult.OK)return 2;
 Process.Start(new ProcessStartInfo(Application.ExecutablePath,"--manage"){UseShellExecute=true,Verb="runas"});return 0;
 }
 bool exists=false;
 foreach(var s in ServiceController.GetServices())if(s.ServiceName==name)exists=true;
 if(exists){
 if(MessageBox.Show("Remove the InkOra pilot service? Finish jobs first. Revoke the device in the dashboard. Diagnostic history is retained.","InkOra",MessageBoxButtons.YesNo)!=DialogResult.Yes)return 2;
 using(var s=new ServiceController(name)){if(s.Status!=ServiceControllerStatus.Stopped){s.Stop();s.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(45));}}
 Sc("delete "+name);
 File.Delete(Path.Combine(data,"device.dat"));
 foreach(var file in new[]{"InkOraAgent.exe","pdfium.dll"})File.Delete(Path.Combine(install,file));
 ArchiveFolders();
 MessageBox.Show("Service removed. Local history and license notices retained.");return 0;
 }
 if(MessageBox.Show("Install InkOra as an automatic Local Service? Windows 10/11 x64 pilot. Use a shop pairing code from localhost:4178. No real printing.","InkOra",MessageBoxButtons.YesNo)!=DialogResult.Yes)return 2;
 if(Directory.Exists(data))throw new Exception("Archive the existing InkOraPilot data folder before reinstalling.");
 var acl=new DirectorySecurity();acl.SetAccessRuleProtection(true,false);
 foreach(var sid in new[]{WellKnownSidType.BuiltinAdministratorsSid,WellKnownSidType.LocalSystemSid,WellKnownSidType.LocalServiceSid}){
 acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid,null),sid==WellKnownSidType.LocalServiceSid?FileSystemRights.Modify:FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));}
 if(Directory.Exists(install))throw new Exception("Archive the existing InkOraPilot application folder first.");
 Directory.CreateDirectory(install);Extract(install);
 Directory.CreateDirectory(data,acl);
 var exe=Path.Combine(install,"InkOraAgent.exe");
 try{Run(exe,"--provision");}catch{ArchiveFolders();throw;}
 Sc("create "+name+" binPath= \"\\\""+exe+"\\\" --service\" start= auto obj= \"NT AUTHORITY\\LocalService\" DisplayName= \"InkOra Pilot Agent\"");
 Sc("failure "+name+" reset= 86400 actions= restart/10000/restart/30000/restart/60000");
 Sc("start "+name);
 using(var s=new ServiceController(name))s.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(30));
 MessageBox.Show("InkOra service started. Check the connection in Device setup.");return 0;
 }catch(Exception e){MessageBox.Show(e.Message,"InkOra Setup");return 1;}
 }
}
