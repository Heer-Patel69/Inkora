$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$framework="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs=@("System.ServiceProcess","System.Runtime","System.Runtime.WindowsRuntime","System.Runtime.InteropServices.WindowsRuntime","System.Web.Extensions","System.Security","System.Drawing","System.Windows.Forms","Microsoft.VisualBasic","System.Net.Http","System.Threading.Tasks","System.IO") | ForEach-Object { "/reference:$framework\$_.dll" }
& "$framework\csc.exe" /nologo /codepage:65001 /target:winexe /win32manifest:InkOra.manifest /win32icon:InkOra.ico /reference:System.Management.dll /reference:System.Xml.Linq.dll /platform:x64 /optimize+ /nowarn:0649 /out:InkOraAgent.exe $refs Agent.cs Pdf.cs Service.cs Desktop.cs Bridge.cs PrinterMeters.cs Monitor.cs Updater.cs Brand.cs
if($LASTEXITCODE -ne 0){throw "Agent compile failed"}
Compress-Archive -Path InkOraAgent.exe,pdfium.dll,licenses -DestinationPath payload.zip -Force
& "$framework\csc.exe" /nologo /codepage:65001 /target:winexe /win32manifest:InkOra.manifest /win32icon:InkOra.ico /reference:System.Management.dll /reference:System.Xml.Linq.dll /platform:x64 /optimize+ /out:PrintFlixSetup.exe $refs /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /resource:payload.zip,payload Setup.cs Wizard.cs Brand.cs /reference:Microsoft.CSharp.dll
if($LASTEXITCODE -ne 0){throw "Setup compile failed"}
Remove-Item -LiteralPath payload.zip
exit $LASTEXITCODE
