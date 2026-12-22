# Use the built agent's PDFium renderer and GDI, never a Windows print queue.
param([string]$Sample)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$path=(Resolve-Path "$PSScriptRoot/../agent").Path
$env:Path="$path;$env:Path"
$a=[Reflection.Assembly]::LoadFrom("$path/InkOraAgent.exe")
$type=$a.GetType('InkAgent')
$draw=$type.GetMethod('DrawFace',[Reflection.BindingFlags]'NonPublic,Static')
$dest=New-Object Drawing.Bitmap 800,1140
$dest.SetResolution(100,100)
$g=[Drawing.Graphics]::FromImage($dest)
$area=New-Object Drawing.RectangleF 13,15,800,1140
try {
 foreach($landscape in $false,$true){
  $src=if($landscape){New-Object Drawing.Bitmap 297,210}else{New-Object Drawing.Bitmap 210,297}
  $pen=[Drawing.Graphics]::FromImage($src)
  $pen.Clear([Drawing.Color]::Blue)
  $pen.Dispose()
  $g.Clear([Drawing.Color]::White)
  $draw.Invoke($null,@($g.psobject.BaseObject,$area.psobject.BaseObject,$src.psobject.BaseObject))
  $src.Dispose()
  foreach($x in 20,780){foreach($y in 22,1118){
   if($dest.GetPixel($x,$y).R -gt 10){throw "Incomplete coverage at $x $y"}
  }}
 }
 'Portrait and landscape coverage passed'
 if($Sample){
  $bytes=[IO.File]::ReadAllBytes((Resolve-Path $Sample).Path)
  $pdf=[Activator]::CreateInstance($a.GetType('Pdf'),(,$bytes))
  try{
   if($pdf.PageCount -ne 6){throw 'Expected two 3-side sets'}
   for($i=0;$i -lt 6;$i++){
    $g.Clear([Drawing.Color]::White)
    $src=$pdf.Render($i,$true,$false)
    $draw.Invoke($null,@($g.psobject.BaseObject,$area.psobject.BaseObject,$src.psobject.BaseObject))
    $src.Dispose()
    # 6 portrait swatches with increasing red values, 2 per landscape face.
    $left=$dest.GetPixel(200,940).R
    $right=$dest.GetPixel(200,385).R
    if([math]::Abs($left-85*($i%3)) -gt 12 -or [math]::Abs($right-85*($i%3)-42) -gt 12){throw "Unexpected set order $i $left $right"}
    "Side $i verified $left $right"
   }
  }finally{$pdf.Dispose()}
 }
}finally{$g.Dispose();$dest.Dispose()}
