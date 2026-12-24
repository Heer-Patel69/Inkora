using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Drawing.Printing;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Net.Http;
using System.Net.Http.Headers;
 class Job {
 public string ticket,id,shop,secret,error,code,authorization,queue,identity;
 public bool duplex,landscape,physical;
 public int printer,copies,ippId,impressions,sheets;
 public bool[] colour;
 public string[] printers;
}
class AgentApiException:Exception {
 public int StatusCode;
 public string Code;
 public AgentApiException(int status,string code,string msg):base(msg){StatusCode=status;Code=code??"";}
}
partial class InkAgent:ApplicationContext {
 static readonly string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"InkOraAgent");
 static string vault=Path.Combine(root,"pair.dat");
 static readonly object credentialLock=new object();
 static string host=LoadEndpoint();
 static string LoadEndpoint(){
  try{
   var env=Environment.GetEnvironmentVariable("INKORA_ENDPOINT");
   var candidates=new[]{
    env,
    File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"InkOraPilot","endpoint.txt"))?File.ReadAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"InkOraPilot","endpoint.txt")):null,
    File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"InkOraAgent","endpoint.txt"))?File.ReadAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"InkOraAgent","endpoint.txt")):null
   };
   foreach(var c in candidates){
    if(string.IsNullOrWhiteSpace(c))continue;
    Uri u;
    if(Uri.TryCreate(c.Trim(),UriKind.Absolute,out u)&&(u.Scheme=="https"||(u.Scheme=="http"&&(u.Host=="127.0.0.1"||u.Host=="localhost")))){
     if(u.AbsoluteUri=="https://printflix.pages.dev/")return Brand.Site;
     return u.ToString().TrimEnd('/')+"/";
    }
   }
  }catch{}
  // Keep the original demo server for already paired installations.
  bool legacy=Environment.GetCommandLineArgs().Contains("--legacy-tray")||File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"InkOraPilot","device.dat"))||File.Exists(vault);
  return legacy?"http://127.0.0.1:4178/":Brand.Site;
 }
 static void SaveEndpoint(string raw){
  Uri u;
  if(!Uri.TryCreate((raw??"").Trim(),UriKind.Absolute,out u)||!(u.Scheme=="https"||(u.Scheme=="http"&&(u.Host=="127.0.0.1"||u.Host=="localhost"))))throw new ArgumentException("Endpoint must use HTTPS (or http://localhost / http://127.0.0.1 for local preview).");
  var normalized=u.ToString().TrimEnd('/')+"/";
  try{Directory.CreateDirectory(machineRoot);File.WriteAllText(Path.Combine(machineRoot,"endpoint.txt"),normalized);}catch{}
  try{Directory.CreateDirectory(root);File.WriteAllText(Path.Combine(root,"endpoint.txt"),normalized);}catch{}
  host=normalized;
 }
 static HttpClient http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseProxy=false}){Timeout=TimeSpan.FromSeconds(85),MaxResponseContentBufferSize=160000000};
 static string key="";
 static bool simulation=true;
 static volatile bool paused=false,busy=false,stopping=false;
 static NotifyIcon icon;
 static ToolStripMenuItem info,pairButton;
 static int total=0;
 static string[] mappings=new string[0];
 static string mapShop="";
 static Job connected;
 static bool pairing;
 static void MapPrinters(){
 var shop=connected;
 if(shop==null||shop.printers==null){MessageBox.Show("Connect a shop first.");return;}
 using(var form=new Form{Text="PrintFlix | Printer mapping",StartPosition=FormStartPosition.CenterScreen,ClientSize=new Size(520,420),Font=new Font("Segoe UI",10),BackColor=Color.White}){
 var list=new FlowLayoutPanel{Left=18,Top=62,Width=484,Height=276,AutoScroll=true,FlowDirection=FlowDirection.TopDown,WrapContents=false};
 form.Controls.Add(new Label{Text="Windows printers  /  "+shop.shop,Left=22,Top=18,AutoSize=true,Font=new Font("Segoe UI",14,FontStyle.Bold)});
 form.Controls.Add(list);
 string[] names=PrinterSettings.InstalledPrinters.Cast<string>().ToArray();
 var boxes=shop.printers.Select((p,i)=>{
 list.Controls.Add(new Label{Text=(i+1)+"    "+p,AutoSize=true,Margin=new Padding(4,10,4,5)});
 var box=new ComboBox{Width=440,DropDownStyle=ComboBoxStyle.DropDownList};
 box.Items.Add("Unassigned");box.Items.AddRange(names);box.SelectedIndex=0;
 if(shop.shop==mapShop&&i<mappings.Length&&names.Contains(mappings[i]))box.SelectedItem=mappings[i];
 list.Controls.Add(box);return box;}).ToArray();
 var save=new Button{Text="Save for next launch",Left=292,Top=355,Width=200,Height=43,BackColor=Color.FromArgb(118,228,255),FlatStyle=FlatStyle.Flat};
 save.Click+=(s,e)=>{
 var entries=boxes.Select(b=>b.SelectedIndex==0?"":b.Text).ToArray();
 if(entries.All(String.IsNullOrEmpty)){MessageBox.Show("Choose at least one printer.");return;}
 File.WriteAllLines(Path.Combine(root,"printers.txt"),new[]{shop.shop}.Concat(entries));
 MessageBox.Show("Legacy settings saved. Use Device setup on the owner dashboard to authorize a test page.");form.Close();
 };
 form.Controls.Add(save);form.ShowDialog();
 }
 }
 static void Status(string msg){
 Console.WriteLine(msg);
 if(icon==null||stopping)return;
 info.Text=msg;
 icon.Text="PrintFlix | "+msg.Substring(0,Math.Min(48,msg.Length));
 }
 static async Task<byte[]> Request(string op,object body,string pairingSite=null){
 string target,authKey;lock(credentialLock){target=pairingSite??host;authKey=pairingSite==null?key:"";}
 using(var req=new HttpRequestMessage(HttpMethod.Post,target+(op.StartsWith("v1/")?op:"agent/"+op))){
 req.Headers.Add("X-InkOra","agent");req.Headers.UserAgent.ParseAdd("PrintFlix/"+Updater.CurrentVersion);
 if(authKey!="")req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",authKey);
 req.Content=new StringContent(new JavaScriptSerializer().Serialize(body),Encoding.UTF8,"application/json");
 using(var res=await http.SendAsync(req).ConfigureAwait(false)){
 if(pairingSite==null&&authKey!=key)throw new OperationCanceledException("Pairing changed");
 var payload=await res.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
 if(!res.IsSuccessStatusCode){
  string code="",msg="HTTP "+(int)res.StatusCode;
  try{var errObj=new JavaScriptSerializer().Deserialize<Job>(Encoding.UTF8.GetString(payload));if(errObj!=null){code=errObj.code??"";if(!string.IsNullOrEmpty(errObj.error))msg=errObj.error;}}catch{}
  throw new AgentApiException((int)res.StatusCode,code,msg);
 }
 if(op=="document"||op=="v1/agents/print/document"){
 if(payload.Length<5||Encoding.ASCII.GetString(payload,0,5)!="%PDF-"||res.Content.Headers.ContentType.MediaType!="application/pdf")throw new InvalidDataException();
 using(var sha=SHA256.Create()){
 var digest=BitConverter.ToString(sha.ComputeHash(payload)).Replace("-","").ToLowerInvariant();
 if(!res.Headers.Contains("X-InkOra-SHA256")||res.Headers.GetValues("X-InkOra-SHA256").First()!=digest)throw new InvalidDataException("Checksum mismatch");
 }}
 return payload;
 }}
 }
 static string NetworkIssue(Exception ex){
  var reason=ex.GetBaseException();
  if(reason is System.Security.Authentication.AuthenticationException)return "HTTPS handshake failed. Check Windows date and certificates.";
  if(reason is System.Net.Sockets.SocketException)return "Network error: "+((System.Net.Sockets.SocketException)reason).SocketErrorCode;
  if(reason is System.Net.WebException)return "Network error: "+((System.Net.WebException)reason).Status;
  if(reason is OperationCanceledException)return "Connection timed out. Retry with a fresh code.";
  if(reason is UnauthorizedAccessException||reason is CryptographicException)return "Windows could not protect or save the pairing. Repair the service.";
  if(reason is InvalidDataException)return "Unexpected server response. Check your network or try again.";
  if(reason is IOException)return "I/O failure. Check the network and service storage.";
  return "Pairing failed ("+reason.GetType().Name+"). Try again with a fresh code.";
 }
 static string PairSite(string code){
  return System.Text.RegularExpressions.Regex.IsMatch(code.Trim(),@"^[A-Fa-f0-9]{32}$")?Brand.Site:host;
 }
 static async Task<Job> PairDevice(string code){
  code=code.Trim();
  var bytes=await Request("v1/agents/pair",new{code,pc=Environment.MachineName,version=Updater.CurrentVersion},PairSite(code)).ConfigureAwait(false);
  if(bytes.Length==0||bytes[0]!=123)throw new InvalidDataException("Unexpected response from pairing service");
  var job=new JavaScriptSerializer().Deserialize<Job>(Encoding.UTF8.GetString(bytes));
  if(job==null||String.IsNullOrEmpty(job.secret))throw new InvalidDataException("Missing device credential");
  return job;
 }
 static async Task<Job> Call(string op,object body){
 var bytes=await Request(op,body).ConfigureAwait(false);
 return new JavaScriptSerializer().Deserialize<Job>(Encoding.UTF8.GetString(bytes));
 }
 static void ProcessPdf(Job j,byte[] pdf,bool fromService=false){
 using(var doc=new Pdf(pdf)){
 if(doc.PageCount!=j.colour.Length||doc.PageCount<1||j.copies<1||j.copies>999)throw new Exception("Invalid print settings");
 if(!j.physical){
 for(int n=0;n<doc.PageCount;n++)using(var page=doc.Render(n,j.colour[n],true)){}
 return;
 }
 bool customer=(fromService||(asService&&host==Brand.Site))&&j.authorization=="SHOP_PRINT_V2"&&j.copies==1&&doc.PageCount<=1000;
 if(!customer&&(!asService||j.authorization!="TEST_PRINT"||j.copies!=1||j.duplex||j.landscape||doc.PageCount!=1||j.colour[0]))throw new InvalidDataException("Only one authorized A4 test is allowed");
 var q=QueueInfo.Read().FirstOrDefault(x=>x.name==j.queue&&!x.Virtual&&!x.name.StartsWith(@"\\"));
 if(q==null||String.IsNullOrEmpty(j.identity))throw new InvalidDataException("Printer unavailable");
 var reading=PrinterMeters.Fetch(q.name,q.port,false).GetAwaiter().GetResult();
 if(fromService&&(!reading.a4Ready||q.status!="Idle"||(j.duplex&&!reading.duplex)))throw new InvalidDataException("WSD printer changed");
 if(reading.identity!=j.identity||TestStatus(q,reading)!="Idle")throw new InvalidDataException("Printer identity or readiness changed");
 using(var print=new PrintDocument()){
 var settings=print.PrinterSettings;
 settings.PrinterName=q.name;
 if(!settings.IsValid||settings.PrintToFile||settings.PrinterName.IndexOf("PDF",StringComparison.OrdinalIgnoreCase)>=0||settings.PrinterName.IndexOf("XPS",StringComparison.OrdinalIgnoreCase)>=0)throw new Exception("Choose a physical printer");
 if(j.duplex&&!settings.CanDuplex||j.colour.Any(c=>c)&&!settings.SupportsColor||j.copies>settings.MaximumCopies)throw new Exception("Unsupported printer options");
 settings.Copies=(short)j.copies;settings.Collate=true;
 if(settings.CanDuplex)settings.Duplex=j.duplex?(j.landscape?Duplex.Horizontal:Duplex.Vertical):Duplex.Simplex;
 print.PrintController=new StandardPrintController();print.DocumentName="PrintFlix "+j.id;
 var paper=settings.PaperSizes.Cast<PaperSize>().FirstOrDefault(p=>p.Kind==PaperKind.A4);
 if(paper==null)throw new InvalidDataException("A4 not supported");
 print.DefaultPageSettings.PaperSize=paper;
 // PDF faces already have their final orientation and set order. Keep the
 // driver in portrait coordinates and rotate the raster exactly once.
 print.DefaultPageSettings.Landscape=false;
 print.OriginAtMargins=false;
 print.DefaultPageSettings.Margins=new Margins(0,0,0,0);
 print.DefaultPageSettings.Color=j.colour.Any(c=>c);
 int i=0;
 print.PrintPage+=(sender,e)=>{
 using(var bmp=doc.Render(i,j.colour[i],false)){
 DrawFace(e.Graphics,e.PageSettings.PrintableArea,bmp);
 }
 e.HasMorePages=++i<doc.PageCount;
 };
 print.Print();
 if(i!=doc.PageCount)throw new Exception("Incomplete spool");
 }
 }
 }
 internal static void DrawFace(Graphics graphics,RectangleF area,Bitmap bmp){
 if(bmp.Width>bmp.Height)bmp.RotateFlip(RotateFlipType.Rotate270FlipNone);
 var target=PageTarget(area,bmp.Width,bmp.Height);
 // PrintDocument's origin is the printable corner. Use explicit hundredths
 // of an inch instead of assuming the printer's raster DPI or hard margins.
 graphics.PageUnit=GraphicsUnit.Inch;
 graphics.PageScale=.01f;
 graphics.DrawImage(bmp,target,new RectangleF(0,0,bmp.Width,bmp.Height),GraphicsUnit.Pixel);
 }
 internal static RectangleF PageTarget(RectangleF area,int width,int height){
 if(area.Width<=0||area.Height<=0||width<=0||height<=0)throw new InvalidDataException("No printable area");
 float scale=Math.Min(area.Width/width,area.Height/height);
 float w=width*scale,h=height*scale;
 return new RectangleF((area.Width-w)/2,(area.Height-h)/2,w,h);
 }
 // Keep only the active render copy. Windows closes the delete-on-close handle even on process exit.
 static void RenderTemporary(Job j,byte[] bytes,DriverSession driver=null){
  if(String.IsNullOrEmpty(Journal.Folder))throw new IOException("Private job folder unavailable");
  string folder=Path.Combine(Journal.Folder,"render");
  Directory.CreateDirectory(folder);
  if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)throw new IOException("Unsafe job folder");
  string path=Path.Combine(folder,Guid.NewGuid().ToString("N")+".pftmp");
  byte[] restored=null;
  try{
   using(var handle=new FileStream(path,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,FileOptions.DeleteOnClose)){
    byte[] secret=Guid.NewGuid().ToByteArray();
    byte[] protectedBytes=ProtectedData.Protect(bytes,secret,DataProtectionScope.CurrentUser);
    handle.Write(protectedBytes,0,protectedBytes.Length);handle.Flush(true);
    Array.Clear(bytes,0,bytes.Length);
    handle.Position=0;
    int offset=0;
    while(offset<protectedBytes.Length){
     int count=handle.Read(protectedBytes,offset,protectedBytes.Length-offset);
     if(count==0)throw new EndOfStreamException();
     offset+=count;
    }
    restored=ProtectedData.Unprotect(protectedBytes,secret,DataProtectionScope.CurrentUser);
    Array.Clear(protectedBytes,0,protectedBytes.Length);
    if(!asService&&Environment.GetEnvironmentVariable("INKORA_TEST_DIR")!=null)Console.WriteLine("Encrypted render created");
    if(driver==null)ProcessPdf(j,restored);
    else driver.Print(j,restored);
   }
  }finally{
   Array.Clear(bytes,0,bytes.Length);
   if(restored!=null)Array.Clear(restored,0,restored.Length);
   if(File.Exists(path))throw new IOException("Temporary file cleanup pending");
   if(!asService&&Environment.GetEnvironmentVariable("INKORA_TEST_DIR")!=null)Console.WriteLine("Render copy removed");
  }
 }
 static async Task Work(Job j){
 if(j.physical&&(!asService||j.authorization!="TEST_PRINT"||!new Uri(host).IsLoopback))throw new InvalidDataException("Physical tests require a local service");
 var refId=new {ticket=j.ticket,physical=j.physical,j.authorization,j.identity};
 using(var timer=new System.Threading.Timer(async _=>{try{await Request("heartbeat",refId);}catch{}},null,15000,15000)){
 try{
 Journal.Mark(j,"preparing");
 byte[] bytes=null;
 for(int n=0;n<3;n++){
 try{bytes=await Request("document",refId);break;}
 catch(HttpRequestException){if(n==2)throw;}
 await Task.Delay(1000*(1<<n));
 }
 Journal.Mark(j,"submitting");
 await Request("start",refId);
 await Task.Run(()=>RenderTemporary(j,bytes));
 await Request("done",refId);
 Journal.Mark(j,j.physical?"review":"done");
 total++;
 }catch(Exception e){
 try{Request("fail",new {ticket=j.ticket,reason="Check output before retrying. "+e.GetType().Name}).GetAwaiter().GetResult();}catch{}
 throw;
 }}
 }
 // Service only. The relay authenticates every operation against the live pairing.
 static async Task<bool> CloudPrint(){
  if(!asService||host!=Brand.Site||Environment.GetEnvironmentVariable("PRINTFLIX_DISPATCH")!="1"||key==""||paused||pairing||stopping)return false;
  await Journal.Reconcile(key);
  foreach(var q in QueueInfo.Read().Where(x=>!x.Virtual&&!x.name.StartsWith(@"\\")&&x.depth=="0"&&x.status=="Idle")){
   if(stopping||paused||pairing)return false;
   var meter=await PrinterMeters.Fetch(q.name,q.port,false);
   if(TestStatus(q,meter,false)!="Idle")continue;
   bool wsd=q.port.StartsWith("WSD-",StringComparison.OrdinalIgnoreCase);
   using(var driver=wsd?new DriverSession():null){
   var caps=wsd?driver.Connect(q,meter):Capabilities(q);
   if(caps==null||stopping||paused||pairing)continue;
   var j=await Call("v1/agents/print/claim",new{identity=meter.identity,colour=caps.colour,duplex=caps.duplex});
   if(j==null||!j.physical){if(driver!=null)driver.NoJob();continue;}
   Guid lease;
   if(!Guid.TryParse(j.ticket,out lease)||j.identity!=meter.identity||j.authorization!="SHOP_PRINT_V2"||
     j.copies!=1||j.colour==null||j.colour.Length<1||j.colour.Length>1000||
     (j.duplex&&!caps.duplex)||(j.colour.Any(x=>x)&&!caps.colour))throw new InvalidDataException("Invalid lease");
   j.queue=q.name;
   var attempt=new{ticket=j.ticket,identity=j.identity};
   busy=true;
   byte[] pdf=null;
   try{
    Journal.Mark(j,"preparing");
    pdf=await Request("v1/agents/print/document",attempt);
    if(stopping||paused||pairing||host!=Brand.Site)return false;
    // Validate the prepared file and device again before consuming the one-shot permit.
    // A failure here leaves a renewable lease and no spool submission.
    using(var preview=new Pdf(pdf)){
     if(preview.PageCount!=j.colour.Length)throw new InvalidDataException("Manifest mismatch");
    }
    var current=QueueInfo.Read().FirstOrDefault(x=>x.name==j.queue&&x.port==q.port&&!x.Virtual);
    if(current==null)return false;
    var live=await PrinterMeters.Fetch(current.name,current.port,false);
    if(live.identity!=j.identity||TestStatus(current,live,false)!="Idle"||current.status!="Idle"||paused||pairing||stopping)return false;
    if(driver!=null&&!driver.Ready())return false;
    Journal.Mark(j,"submitting");
    Journal.Pending(j,key);
    // A lost start acknowledgement is deliberately never retried.
    var permit=await Request("v1/agents/print/start",attempt);
    if(Encoding.UTF8.GetString(permit)!="{\"ok\":true}"||paused||pairing||stopping||host!=Brand.Site)throw new InvalidDataException("Check attempt");
    try{await Task.Run(()=>RenderTemporary(j,pdf,driver));}
    finally{
     Journal.Mark(j,"review");
    }
    // A lost acknowledgement can only replay proof, never the print.
    var elapsed=System.Diagnostics.Stopwatch.StartNew();
    var paired=key;
    int pulse=0;
    while(!stopping&&!pairing&&paired==key&&elapsed.Elapsed.TotalSeconds<PrinterMeters.ProofWindow(j.colour.Length)){
     await Task.Delay(elapsed.Elapsed.TotalSeconds<30?2000:5000);
     if(stopping||pairing||paired!=key||host!=Brand.Site)break;
     if(elapsed.Elapsed.TotalSeconds>=pulse){
      pulse=(int)elapsed.Elapsed.TotalSeconds+20;
      try{await Request("v1/agents/heartbeat",new{paused,physical=true,version=Updater.CurrentVersion,kind="Service"});}
      catch(AgentApiException ex){if(ex.StatusCode==401||ex.Code=="TOKEN_REVOKED")break;}
      catch{ /* A transient network loss does not invalidate local job evidence. */ }
     }
     var device=await PrinterMeters.Fetch(current.name,current.port,false);
     if(String.IsNullOrEmpty(device.identity))continue;
     if(device.identity!=j.identity)break;
     int result=await device.Completed("PrintFlix "+j.id,j.colour.Length,j.duplex);
     if(result>0){
      var verified=await PrinterMeters.Fetch(current.name,current.port,false);
      if(String.IsNullOrEmpty(verified.identity))continue;
      if(verified.identity!=j.identity||paired!=key||stopping||pairing)break;
      j.ippId=result;j.impressions=j.colour.Length;j.sheets=j.duplex?(j.impressions+1)/2:j.impressions;
      Journal.Pending(j,paired);
      break;
     }
     // Idle is neither failure nor proof. Only a matching completed IPP job may mark Ready.
    }
    // Legacy Framework csc cannot await in finally. On failure the durable
    // report is reconciled at the start of the next poll, never reprinted.
    await Journal.Reconcile(key);
    return true;
   }finally{if(pdf!=null)Array.Clear(pdf,0,pdf.Length);busy=false;}
   }
  }
  return false;
 }
 // Consume wake notifications in the existing loop. Never start a second dispatcher.
 static readonly SemaphoreSlim wakeSignal=new SemaphoreSlim(0,1);
 static async Task Loop(){
 int wait=2000;
 while(!stopping){
 try{
 if(asService&&String.IsNullOrEmpty(Environment.GetEnvironmentVariable("INKORA_ENDPOINT"))&&new Uri(host).IsLoopback){await Task.Delay(3000);continue;}
 if(key==""){Status("Pair a shop from Device setup");await Task.Delay(2000);continue;}
 var available=Enumerable.Range(0,mappings.Length).Where(i=>!String.IsNullOrWhiteSpace(mappings[i])).ToArray();
 if(pairing){await Task.Delay(500);continue;}
 if(key!=""){try{await Request("v1/agents/heartbeat",new{paused,physical=!simulation,version=Updater.CurrentVersion,kind=asService?"Service":"Tray"});}catch(AgentApiException aex){if(aex.StatusCode==401||aex.Code=="TOKEN_REVOKED"){key="";Status("Device unpaired or revoked");}}catch{}}
 if(await CloudPrint()){await Task.Delay(2000);continue;}
 var j=await Call("v1/agents/jobs/claim",new {paused,physical=false,testProtocol=asService&&new Uri(host).IsLoopback?1:0,available,shop=mapShop,version=Updater.CurrentVersion,kind=asService?"Service":"Tray"});
 connected=j;
 wait=4500+new Random().Next(1001);
 if(j.ticket!=null){
 busy=true;if(pairButton!=null)pairButton.Enabled=false;
 Status((j.physical?"Printing owner test ":"Rendering fixture ")+j.id);
 try{await Work(j);}finally{busy=false;if(pairButton!=null)pairButton.Enabled=true;}
 wait=150;
 }else Status(paused?"Paused":j.physical==simulation?"Mode mismatch - check setup":j.shop+" | "+(asService?"Owner tests only":"Demo")+" | "+total+" processed");
 }catch(AgentApiException aex){Status(aex.Code=="TOKEN_REVOKED"?"Device unpaired — re-pair":"Error: "+aex.Message);wait=Math.Min(30000,wait*2);}
 catch{Status("Server unreachable ("+host+")");wait=Math.Min(30000,wait*2);}
 if(await wakeSignal.WaitAsync(wait))wait=2000;
 }
 }
 static async void Pair(object sender,EventArgs args){
 if(busy||pairing)return;
 pairing=true;
 var code=Microsoft.VisualBasic.Interaction.InputBox("Enter the 5-minute code from Device setup","Pair PrintFlix Agent","",-1,-1);
 if(String.IsNullOrWhiteSpace(code)||busy){pairing=false;return;}
 try{
 var result=await PairDevice(code);
 SaveEndpoint(PairSite(code));
 File.WriteAllBytes(vault,ProtectedData.Protect(Encoding.UTF8.GetBytes(result.secret),null,DataProtectionScope.CurrentUser));
 key=result.secret;simulation=true;connected=null;Status("Paired with "+result.shop);
 }catch{MessageBox.Show("Could not pair. Check the code and internet connection.");}
 finally{pairing=false;}
 }
 InkAgent(){
 Directory.CreateDirectory(root);Journal.Open(root);
 key=Environment.GetEnvironmentVariable("INKORA_DEMO_TOKEN")??"";
 if(key==""&&File.Exists(vault))try{key=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(vault),null,DataProtectionScope.CurrentUser));}catch{}
 var file=Path.Combine(root,"printers.txt");
 if(File.Exists(file)&&Environment.GetEnvironmentVariable("INKORA_DEMO_TOKEN")==null){
 var lines=File.ReadAllLines(file);
 if(lines.Length>1){
 mapShop=lines[0];mappings=lines.Skip(1).ToArray();
 // Physical output requires an authenticated, one-shot service ticket.
 }
 }
 var menu=new ContextMenuStrip();
 info=new ToolStripMenuItem("Starting PrintFlix"){Enabled=false};menu.Items.Add(info);
 menu.Items.Add("Open dashboard",null,(s,e)=>System.Diagnostics.Process.Start(Brand.Site+"merchant"));
 pairButton=new ToolStripMenuItem("Pair shop",null,Pair);menu.Items.Add(pairButton);
 var pause=new ToolStripMenuItem("Pause");pause.Click+=(s,e)=>{paused=!paused;pause.Text=paused?"Resume":"Pause";};menu.Items.Add(pause);
 menu.Items.Add("Installed printers",null,(s,e)=>MessageBox.Show(String.Join(Environment.NewLine,PrinterSettings.InstalledPrinters.Cast<string>()),"Windows printers"));
 menu.Items.Add("Map printers",null,(s,e)=>MapPrinters());
 menu.Items.Add("Exit",null,(s,e)=>{if(busy){MessageBox.Show("Wait until the current group finishes.");return;}stopping=true;icon.Visible=false;icon.Dispose();ExitThread();});
 icon=new NotifyIcon{Icon=SystemIcons.Application,Visible=true,Text="PrintFlix Agent",ContextMenuStrip=menu};
 icon.DoubleClick+=(s,e)=>System.Diagnostics.Process.Start(Brand.Site+"merchant");
 var t=new System.Windows.Forms.Timer{Interval=200};t.Tick+=async(s,e)=>{t.Stop();await Loop();};t.Start();
 }
 [STAThread] static int Main(string[] args){
 // Legacy csc defaults can negotiate only obsolete TLS on older installations.
 System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
 System.Net.ServicePointManager.Expect100Continue=false;
 if(args.Length==1&&args[0]=="--service")return ServiceMain();
 if(args.Length==1&&args[0]=="--provision")return Provision();
 if(args.Length==1&&args[0]=="--test-job"){
 if(Environment.GetEnvironmentVariable("INKORA_TEST_DIR")!=null)Journal.Open(Environment.GetEnvironmentVariable("INKORA_TEST_DIR"));
 host="http://127.0.0.1:4849/";
 key=Environment.GetEnvironmentVariable("INKORA_TEST_TOKEN");
 if(String.IsNullOrEmpty(key))return 4;
 try{
 var job=Call("poll",new {physical=false}).GetAwaiter().GetResult();
 if(job.ticket==null)return 5;
 Work(job).GetAwaiter().GetResult();return 0;
 }catch(Exception e){Console.Error.WriteLine(e.ToString());return 6;}
 }
 if(args.Length==2&&args[0]=="--self-test"){
 try{ProcessPdf(new Job{copies=1,colour=new bool[]{false,true}},File.ReadAllBytes(args[1]));return 0;}
 catch(Exception e){File.WriteAllText(args[1]+".error",e.ToString());return 1;}
 }
 if(args.Length>0&&args[0]=="--legacy-tray"&&File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"InkOraPilot","InkOraAgent.exe")))return 2;
 if(args.Length==0||args[0]=="--desktop"||args[0]=="--capture")return Desktop.Run(args);
 bool first;
 using(var guard=new Mutex(true,@"Local\InkOraAgent4178",out first)){
 if(!first)return 2;
 Application.EnableVisualStyles();Application.Run(new InkAgent());
 }
 return 0;
 }
}
