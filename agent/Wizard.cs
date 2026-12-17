using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Diagnostics;
using System.Security.Principal;
using System.Threading.Tasks;
using System.ServiceProcess;
using System.Linq;
class Wizard:Form{
 int step=0;
 Label heading=new Label(),details=new Label();
 Button next=Brand.Button("Continue"),remove=Brand.Button("Uninstall");
 ProgressBar bar=new ProgressBar();
 bool has=File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"InkOraPilot","InkOraAgent.exe"));
 public Wizard(){
 Text="PrintFlix Setup";Icon=Brand.Logo;Font=new Font("Segoe UI",11);ClientSize=new Size(610,405);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;BackColor=Color.White;AutoScaleMode=AutoScaleMode.Dpi;
 var banner=new Label{Text="        PrintFlix     /     Windows  x64",Image=Brand.Logo.ToBitmap(),ImageAlign=ContentAlignment.MiddleLeft,BackColor=Brand.Ink,ForeColor=Color.White,Padding=new Padding(24,0,0,0),Dock=DockStyle.Top,Height=78,TextAlign=ContentAlignment.MiddleLeft};
 heading.SetBounds(30,100,550,54);heading.Font=new Font(Font.FontFamily,21,FontStyle.Bold);heading.Text=has?"Update or repair PrintFlix":"Welcome to PrintFlix";
 details.SetBounds(34,170,545,118);details.Text="Install the desktop window, tray and background print service together. Keep the local backend running on port 4175 (or set the endpoint under Settings) for pairing and jobs.\n\nUnsigned pilot 0.4.6   •   Owner-authorized A4 tests only.";
 bar.SetBounds(34,296,540,6);next.Location=new Point(446,332);remove.Location=new Point(34,332);remove.Visible=has;
 Controls.AddRange(new Control[]{banner,heading,details,bar,next,remove});AcceptButton=next;next.Click+=async(s,e)=>await Advance(false);remove.Click+=async(s,e)=>await Advance(true);FormClosing+=(s,e)=>{if(!next.Enabled)e.Cancel=true;};
 }
 async Task Advance(bool uninstall){
 if(step==0&&!uninstall){heading.Text="Before installation";details.Text="Windows 10/11 x64 with .NET Framework 4.8. Administrator approval installs a Local Service with automatic startup and recovery. The tray opens at sign-in. Only the installing user can access local status. Pairing syncs queue names and page counts from available print logs.\n\nFinish active jobs and exit any older PrintFlix tray first.";step=1;next.Text="Install";bar.Value=35;return;}
 if(step==2){Process.Start(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"InkOraPilot","InkOraAgent.exe"),"--desktop");Close();return;}
 if(uninstall&&MessageBox.Show("Remove service and shortcuts? Local history will be retained. Revoke the PC in Device setup.","PrintFlix",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
 next.Enabled=remove.Enabled=false;bar.Style=ProgressBarStyle.Marquee;heading.Text=uninstall?"Removing PrintFlix":"Installing PrintFlix";
 try{
 var info=new ProcessStartInfo(Application.ExecutablePath,(uninstall?"--remove ":"--install ")+WindowsIdentity.GetCurrent().User.Value){UseShellExecute=true,Verb="runas"};
 using(var child=Process.Start(info)){await Task.Run(()=>child.WaitForExit());if(child.ExitCode!=0)throw new Exception("Setup stopped. Review the Windows message, then retry.");}
 if(uninstall){next.Enabled=true;Close();return;}
 heading.Text="PrintFlix is installed";details.Text="Launch the desktop window. Use a fresh connection code from the owner dashboard if this PC is not paired yet.";next.Text="Launch";step=2;remove.Visible=false;
 }catch(Exception e){heading.Text="Setup incomplete";details.Text=e.Message;}finally{bar.Style=ProgressBarStyle.Blocks;bar.Value=step==2?100:0;next.Enabled=remove.Enabled=true;}
 }
 public static void Links(bool create){
 foreach(var dir in new[]{Environment.SpecialFolder.CommonDesktopDirectory,Environment.SpecialFolder.CommonPrograms,Environment.SpecialFolder.CommonStartup}){
 var file=Path.Combine(Environment.GetFolderPath(dir),"PrintFlix.lnk");
 var legacy=Path.Combine(Environment.GetFolderPath(dir),"InkOra.lnk");
 var target=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"InkOraPilot","InkOraAgent.exe");
 dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
 if(create){
  dynamic shortcut=shell.CreateShortcut(file);
  shortcut.TargetPath=target;shortcut.Arguments="--desktop";shortcut.IconLocation=target+",0";shortcut.Save();
 }
 foreach(var old in create?new[]{legacy}:new[]{legacy,file}){
  if(File.Exists(old)&&String.Equals((string)shell.CreateShortcut(old).TargetPath,target,StringComparison.OrdinalIgnoreCase))File.Delete(old);
 }
 }
 }
}
