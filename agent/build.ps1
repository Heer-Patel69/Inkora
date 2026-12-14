$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$framework="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs=@("System.Runtime","System.Runtime.WindowsRuntime","System.Runtime.InteropServices.WindowsRuntime","System.Web.Extensions","System.Security","System.Drawing","System.Windows.Forms","Microsoft.VisualBasic","System.Net.Http","System.Threading.Tasks","System.IO") | ForEach-Object { "/reference:$framework\$_.dll" }
& "$framework\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /nowarn:0649 /out:InkOraAgent.exe $refs Agent.cs Pdf.cs
exit $LASTEXITCODE
