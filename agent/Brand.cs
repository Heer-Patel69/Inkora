using System.Reflection;
using System.Drawing;
using System.Windows.Forms;
[assembly:AssemblyVersion("0.4.10.0")]
[assembly:AssemblyFileVersion("0.4.10.0")]
[assembly:AssemblyProduct("PrintFlix")]
class Brand{
 public const string Site="https://printflix.pages.dev/";
 public static Icon Logo=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
 public static Color Ink=Color.FromArgb(16,20,27), Cyan=Color.FromArgb(0,199,239);
 public static Button Button(string label){return new Button{Text=label,AutoSize=true,Height=38,MinimumSize=new Size(100,38),BackColor=Cyan,ForeColor=Ink,FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,Margin=new Padding(4)};}
}
