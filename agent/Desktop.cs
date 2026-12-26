using System;
using System.Windows.Forms;
using System.IO;
using System.IO.Pipes;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Threading;
using System.Collections.Generic;

class Desktop:Form{
 static readonly string[] nav={"Overview","Printers","Connected PCs","Jobs & history","Errors & recovery","Settings & support"};
 int page;
 Summary state=new Summary();
 QueueInfo[] local=new QueueInfo[0];
 bool running,alive;
 string issue="";
 bool muted;
 long alertOrder;
 UpdateCheckResult updateInfo=null;
 DateTime retryAfter=DateTime.MinValue;
 bool updateChecking=false,autoUpdateStarted=false;
 NotifyIcon tray;
 Label title=new Label(),note=new Label(),foot=new Label();
 FlowLayoutPanel actions=new FlowLayoutPanel(),side=new FlowLayoutPanel();
 DataGridView grid=new DataGridView();
 TextBox code=new TextBox{Width=285,MaxLength=64},filter=new TextBox{Width=180};
 ComboBox period=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=145};
 bool wide=false,windowsView=false;
 readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=8000};
 readonly System.Windows.Forms.Timer updateTimer=new System.Windows.Forms.Timer{Interval=180000};
 void Add(FlowLayoutPanel parent,string label,Action click){
 var b=Brand.Button(label);b.UseMnemonic=false;b.Click+=(s,e)=>click();
 if(parent==side){b.Width=185;b.AutoSize=false;b.BackColor=Color.FromArgb(34,41,53);b.ForeColor=Color.White;b.FlatAppearance.BorderSize=0;b.TextAlign=ContentAlignment.MiddleLeft;}
 parent.Controls.Add(b);
 }
 [System.Runtime.InteropServices.DllImport("kernel32.dll")]
 static extern uint SetThreadExecutionState(uint flags);
 readonly string awakePath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"InkOraAgent","awake-ac.txt");
 bool keepAwake;
 void ApplyPower(){
 // UI thread owns the request. Allow screen lock, lid close and manual sleep.
 bool request=keepAwake&&SystemInformation.PowerStatus.PowerLineStatus==PowerLineStatus.Online;
 if(SetThreadExecutionState(request?0x80000001u:0x80000000u)==0)issue="Windows could not change the sleep request.";
 }
 void SetPower(){
 try{
 Directory.CreateDirectory(Path.GetDirectoryName(awakePath));
 if(keepAwake)File.Delete(awakePath);else File.WriteAllText(awakePath,"1");
 keepAwake=!keepAwake;ApplyPower();Go(5);
 }catch(Exception){MessageBox.Show("Could not save sleep preference.","PrintFlix");}
 }
 protected override void WndProc(ref Message m){
 base.WndProc(ref m);
 if(m.Msg!=0x218||!IsHandleCreated||IsDisposed)return;
 int mode=m.WParam.ToInt32();
 if(mode==10||mode==18||mode==7||mode==6)ApplyPower();
 if(mode==18||mode==7||mode==6){
 timer.Stop();timer.Start();
 BeginInvoke(new Action(async delegate{await RefreshData();}));
 }
 }
 void Open(){Show();WindowState=FormWindowState.Normal;Activate();}
 void Web(){Process.Start(Brand.Site+"merchant/devices");}
 Desktop(){
 Text="PrintFlix  •  Print manager";Icon=Brand.Logo;Font=new Font("Segoe UI",10);BackColor=Color.White;
 AutoScaleMode=AutoScaleMode.Dpi;Size=new Size(1100,680);MinimumSize=new Size(800,520);StartPosition=FormStartPosition.CenterScreen;
 side.Dock=DockStyle.Left;side.Width=217;side.BackColor=Brand.Ink;side.Padding=new Padding(10,22,0,0);side.FlowDirection=FlowDirection.TopDown;side.WrapContents=false;side.AutoScroll=true;
 var brand=new Label{Text="      PrintFlix",Image=Brand.Logo.ToBitmap(),ImageAlign=ContentAlignment.MiddleLeft,TextAlign=ContentAlignment.MiddleLeft,Font=new Font("Segoe UI",20,FontStyle.Bold),ForeColor=Color.White,Size=new Size(185,78)};
 brand.Paint+=(s,e)=>{
  if(SystemInformation.HighContrast)return;
  var strip=new Rectangle(0,brand.Height-5,brand.Width,5);
  using(var brush=new System.Drawing.Drawing2D.LinearGradientBrush(strip,Brand.Cyan,Brand.Ink,0f)){
   brush.InterpolationColors=new System.Drawing.Drawing2D.ColorBlend{Colors=new[]{Brand.Cyan,Color.DeepPink,Color.Gold,Brand.Ink},Positions=new[]{0f,.38f,.73f,1f}};
   e.Graphics.FillRectangle(brush,strip);
  }
 };
 side.Controls.Add(brand);
 for(int i=0;i<nav.Length;i++){int j=i;Add(side,nav[i],()=>Go(j));}
 Add(side,"Open web dashboard  ↗",Web);
 var body=new Panel{Dock=DockStyle.Fill,Padding=new Padding(22,12,22,10)};
 title.Dock=DockStyle.Top;title.Height=66;title.Font=new Font(Font.FontFamily,21,FontStyle.Bold);title.TextAlign=ContentAlignment.MiddleLeft;
 note.Dock=DockStyle.Top;note.Height=65;note.Padding=new Padding(10);note.TextAlign=ContentAlignment.MiddleLeft;
 actions.Dock=DockStyle.Top;actions.Height=86;actions.Padding=new Padding(0,8,0,0);actions.AutoScroll=true;
 foot.Dock=DockStyle.Bottom;foot.Height=50;foot.TextAlign=ContentAlignment.MiddleLeft;
 grid.Dock=DockStyle.Fill;grid.BackgroundColor=Color.White;grid.BorderStyle=BorderStyle.None;grid.AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.AllCells;grid.ReadOnly=true;grid.RowHeadersVisible=false;grid.AllowUserToAddRows=false;grid.AllowUserToDeleteRows=false;grid.SelectionMode=DataGridViewSelectionMode.FullRowSelect;grid.MultiSelect=false;grid.RowTemplate.Height=40;grid.EnableHeadersVisualStyles=false;grid.ColumnHeadersDefaultCellStyle.BackColor=Brand.Ink;grid.ColumnHeadersDefaultCellStyle.ForeColor=Color.White;grid.ColumnHeadersHeight=40;grid.DefaultCellStyle.SelectionBackColor=Color.LightCyan;grid.DefaultCellStyle.SelectionForeColor=Brand.Ink;grid.AlternatingRowsDefaultCellStyle.BackColor=Color.WhiteSmoke;
 body.Controls.AddRange(new Control[]{grid,actions,note,title,foot});Controls.Add(body);Controls.Add(side);
 period.Items.AddRange(new object[]{"Today","Yesterday","Last 7 days","Last 30 days","All available"});period.SelectedIndex=0;period.Text="Today";period.SelectedIndexChanged+=(s,e)=>Draw();filter.TextChanged+=(s,e)=>Draw();
 var menu=new ContextMenuStrip();menu.Items.Add("Open PrintFlix",null,(s,e)=>Open());menu.Items.Add("Shop dashboard",null,(s,e)=>Web());menu.Items.Add("Diagnostics",null,(s,e)=>{Open();Go(5);});menu.Items.Add("Exit desktop only",null,(s,e)=>{tray.Visible=false;Application.Exit();});
 tray=new NotifyIcon{Icon=Icon,Visible=true,Text="PrintFlix",ContextMenuStrip=menu};tray.DoubleClick+=(s,e)=>Open();
 string mutePath=Path.Combine(Path.GetDirectoryName(awakePath),"mute-alerts.txt");
 muted=File.Exists(mutePath);
 var notifications=new ToolStripMenuItem("Show notifications"){Checked=!muted};
 notifications.Click+=(s,e)=>{
  try{
   Directory.CreateDirectory(Path.GetDirectoryName(mutePath));
   if(muted)File.Delete(mutePath);else File.WriteAllText(mutePath,"1");
   muted=!muted;notifications.Checked=!muted;
  }catch{MessageBox.Show("Could not save notification settings.");}
 };
 menu.Items.Insert(1,notifications);
 tray.BalloonTipClicked+=(s,e)=>{
  try{Process.Start(Brand.Site+NewOrderAlerts.Link(alertOrder));}catch{Open();}
 };
 FormClosing+=(s,e)=>{if(e.CloseReason==CloseReason.UserClosing){e.Cancel=true;Hide();}};
 FormClosed+=(s,e)=>{SetThreadExecutionState(0x80000000u);tray.Dispose();};timer.Tick+=async(s,e)=>await RefreshData();updateTimer.Tick+=async(s,e)=>await CheckUpdatesAsync(false);Shown+=async(s,e)=>{keepAwake=File.Exists(awakePath);ApplyPower();updateTimer.Start();await RefreshData();timer.Start();await CheckUpdatesAsync(false);};Go(0);
 }
 async Task CheckUpdatesAsync(bool manual){
  if(updateChecking||(!manual&&(!Updater.AutoUpdateEnabled||DateTime.UtcNow<retryAfter)))return;
  updateChecking=true;
  try{
   var res=await Updater.CheckAsync(state.endpoint);
   updateInfo=res;
   if(res.available&&!autoUpdateStarted&&(manual||Updater.AutoUpdateEnabled)){
    bool isIdle=await Task.Run(()=>Updater.PrintQueuesIdle())&&!running&&(state.counters==null||state.counters.today==null||state.counters.today.printingJobs==0);
    if(isIdle&&(manual||!string.IsNullOrEmpty(res.latestVersion))){
     autoUpdateStarted=true;
     await Updater.DownloadAndApplyAsync(res);
     // A successful install closes this process. A cancelled prompt leaves the tray connected.
     autoUpdateStarted=false;return;
    }
   }
   if(manual&&res.available&&!autoUpdateStarted)MessageBox.Show("Printing is active. Updates resume when idle.","PrintFlix");
   else if(manual&&res.error!=null)MessageBox.Show("Update check failed: "+res.error,"PrintFlix");
   else if(manual&&!res.available)MessageBox.Show("Latest published update installed (v"+Updater.CurrentVersion+"). Printer enrollment and shop approval are separate settings.","PrintFlix");
  }catch(Exception ex){
   autoUpdateStarted=false;
   retryAfter=DateTime.UtcNow.AddMinutes(ex is OperationCanceledException?60:10);
   if(manual)MessageBox.Show("Auto-update error: "+ex.Message,"PrintFlix");
  }finally{updateChecking=false;Draw();}
 }
 // The operator explicitly chooses a local queue. Never invoke the Windows
 // print preview, silently fall back to a default device or retry a submission.
 readonly ComboBox testQueue=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=300,AccessibleName="A4 test printer"};
 void LoadTestQueues(){
  var selected=testQueue.SelectedItem as string;
  testQueue.Items.Clear();
  foreach(var q in QueueInfo.Read().Where(x=>!x.Virtual&&!x.name.StartsWith(@"\\")&&!String.IsNullOrEmpty(x.port)&&!x.port.StartsWith("FILE:",StringComparison.OrdinalIgnoreCase)))
   testQueue.Items.Add(q.name);
  if(selected!=null&&testQueue.Items.Contains(selected))testQueue.SelectedItem=selected;
  else if(testQueue.Items.Count==1)testQueue.SelectedIndex=0;
 }
 void TestLocalPage(){
  try{
   var name=testQueue.SelectedItem as string;
   if(String.IsNullOrEmpty(name)){MessageBox.Show("Choose a local physical printer first. Reopen Printers after adding a device.","PrintFlix");return;}
   var queue=QueueInfo.Read().FirstOrDefault(x=>x.name==name&&!x.Virtual);
   if(queue==null||queue.Alert||queue.status=="Busy"||queue.depth!="0"||String.IsNullOrEmpty(queue.port)||queue.port.StartsWith("FILE:",StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("Check paper, printer status and pending jobs before testing.");
   using(var doc=new PrintDocument()){
    doc.DocumentName="PrintFlix - one page diagnostic";
    doc.PrintController=new StandardPrintController();
    var settings=doc.PrinterSettings;
    settings.PrinterName=name;
    if(!settings.IsValid||settings.PrintToFile||settings.PrinterName!=name)throw new InvalidOperationException("Printer unavailable.");
    var a4=settings.PaperSizes.Cast<PaperSize>().FirstOrDefault(x=>x.Kind==PaperKind.A4);
    if(a4==null)throw new InvalidOperationException("The driver does not report A4 paper.");
    settings.Copies=1;
    if(settings.CanDuplex)settings.Duplex=Duplex.Simplex;
    doc.DefaultPageSettings.PaperSize=a4;
    doc.DefaultPageSettings.Landscape=false;
    doc.DefaultPageSettings.Color=false;
    doc.PrintPage+=(s,e)=>{
     using(var face=new Font("Segoe UI",16)){
      e.Graphics.DrawString("PrintFlix  |  Printer test",face,Brushes.Black,65,75);
      e.Graphics.DrawString("One page   /   "+DateTime.Now.ToString("g"),face,Brushes.Black,65,120);
     }
     e.Graphics.DrawLine(Pens.Black,65,170,550,170);
     e.HasMorePages=false;
    };
    doc.Print();
    MessageBox.Show("Sent to the Windows queue. Check the paper output at the printer.","PrintFlix");
   }
  }catch(Exception ex){MessageBox.Show("Check the Windows queue before retrying. "+ex.Message,"PrintFlix");}
 }
 void Go(int n){
 page=n;title.Text=nav[n];actions.Controls.Clear();
 timer.Interval=n==1||n==0||n==3?2000:8000;
 for(int i=0;i<nav.Length;i++){side.Controls[i+1].BackColor=i==n?Brand.Cyan:Color.FromArgb(34,41,53);side.Controls[i+1].ForeColor=i==n?Brand.Ink:Color.White;}
 if(n==0||n==2||n==5){
  actions.Controls.Add(new Label{Text="Enter pairing code:",AutoSize=true,Margin=new Padding(0,9,6,0),ForeColor=Brand.Ink});
  actions.Controls.Add(code);
  Add(actions,state.paired?"Switch / Re-pair shop":"Pair shop",async()=>{var v=code.Text.Trim();if(!System.Text.RegularExpressions.Regex.IsMatch(v,"^[A-Fa-f0-9]{32}$")){MessageBox.Show("Paste all 32 characters from PrintFlix > Device setup > Pair a Windows PC.","PrintFlix");return;}if(state.paired&&MessageBox.Show("Replace this PC pairing with the new shop?","PrintFlix",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;await RefreshData("pair:"+v);});
  if(state.paired&&(n==0||n==2))Add(actions,"Disconnect shop",async()=>await RefreshData("unpair"));
 }
 if(n==1){LoadTestQueues();actions.Controls.Add(testQueue);Add(actions,"Print 1 A4 test page",TestLocalPage);Add(actions,wide?"Local queues":"Shop printers",()=>{wide=!wide;Go(1);});if(!wide){

  Add(actions,"Enable history",()=>{
   if(MessageBox.Show("Enable the Windows PrintService Operational log for future page estimates? Windows may retain document names and usernames locally. PrintFlix sends only job counts, times and printer identifiers.","Windows print history",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
   try{Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"wevtutil.exe"),"sl Microsoft-Windows-PrintService/Operational /e:true"){UseShellExecute=true,Verb="runas",WindowStyle=ProcessWindowStyle.Hidden});}
   catch{MessageBox.Show("Print history was not enabled. Check Windows permissions.");}
  });
 }Add(actions,"Routing",Web);}
 if(n==0&&state.paired||n==3&&!windowsView)actions.Controls.Add(period);
 if(n==3){
  Add(actions,windowsView?"Shop jobs":"Windows history",()=>{windowsView=!windowsView;Go(3);});
  if(!windowsView)actions.Controls.Add(filter);
  else actions.Controls.Add(new Label{AutoSize=true,Text="Today (IST)  /  Spooler estimates only. Standalone copies may be missing.",Margin=new Padding(8,12,0,0)});
 }
 if(n==4||n==5)Add(actions,"Owner controls",Web);
 if(n==5){
  actions.Controls.Add(new Label{AutoSize=true,Text="Live server: printflix.in",Margin=new Padding(4,10,6,0)});
  Add(actions,keepAwake?"Keep awake on AC: On":"Keep awake on AC: Off",SetPower);
  Add(actions,"Check & update",async()=>await CheckUpdatesAsync(true));
  Add(actions,Updater.AutoUpdateEnabled?"Auto-update: On":"Auto-update: Off",()=>{Updater.AutoUpdateEnabled=!Updater.AutoUpdateEnabled;Go(5);});
  if(state.paired)Add(actions,"Disconnect PC",async()=>await RefreshData("unpair"));
  Add(actions,"Support",()=>Process.Start(Brand.Site+"help"));
 }
 Add(actions,"Refresh",async()=>await RefreshData());Draw();
 }
 async Task RefreshData(string command="status"){
 if(running&&command!="status"){for(int i=0;i<100&&running;i++)await Task.Delay(100);if(running){MessageBox.Show("Still reading Windows printers. Retry pairing in a moment.");return;}}
 if(running)return;running=true;bool prior=state.paired;issue="";
 try{
 var next=await Task.Run(()=>{using(var p=new NamedPipeClientStream(".",InkAgent.PipeName,PipeDirection.InOut,PipeOptions.None,TokenImpersonationLevel.Identification)){
 p.Connect(1600);
 if(!p.GetAccessControl().GetOwner(typeof(SecurityIdentifier)).Equals(new SecurityIdentifier(WellKnownSidType.LocalServiceSid,null)))throw new UnauthorizedAccessException();
 var w=new BinaryWriter(p);w.Write(command);w.Flush();return new JavaScriptSerializer().Deserialize<Summary>(new BinaryReader(p).ReadString());}});
 state=next;alive=true;
 }catch{alive=false;issue="Service unavailable. Start or repair PrintFlix on this PC.";}
 try{local=await Task.Run(async delegate{
  var rows=QueueInfo.Read();
  InkAgent.TodayByQueue(rows,state.windows);
  await Task.WhenAll(rows.Where(v=>!v.Virtual&&!v.name.StartsWith(@"\\")).Select(async q=>{
   q.meters=await PrinterMeters.Fetch(q.name,q.port,false);
  }));
  return rows;
 });}catch{issue+=" Printer discovery failed. Check Print Spooler.";}
 running=false;if(command.StartsWith("pair:")&&state.error==null)code.Clear();if(prior!=state.paired){code.Clear();Go(state.paired&&command!="status"?1:0);}else Draw();
 }
 void Table(string columns,IEnumerable<string[]> rows){
 string prev=grid.CurrentRow==null?"":Convert.ToString(grid.CurrentRow.Cells[0].Value);grid.Columns.Clear();foreach(var c in columns.Split('|'))grid.Columns.Add(c,c);
 if(columns.StartsWith("Shop overview")||columns.StartsWith("Diagnostics"))grid.Columns[1].AutoSizeMode=DataGridViewAutoSizeColumnMode.Fill;
 foreach(var r in rows){int i=grid.Rows.Add(r);if(r[0]==prev)grid.CurrentCell=grid.Rows[i].Cells[0];}
 if(grid.Rows.Count==0)grid.Rows.Add("No records available");
 }
 readonly NewOrderAlerts orderAlerts=new NewOrderAlerts();
 void NotifyOrders(bool warn){
  string issueType=!alive||state.stale?"Connection offline":warn?"Check printer or service":null;
  long number;
  string text=orderAlerts.Next(state.shopId,state.paired&&alive&&!state.stale&&state.error==null?state.orderNumbers:null,
   state.orderStages,issueType,muted,DateTime.UtcNow,out number);
  if(text==null)return;
  alertOrder=number;
  try{tray.ShowBalloonTip(6000,"PrintFlix · "+text,number>0?"Open orders in your shop dashboard.":"Open PrintFlix to check the connection.",ToolTipIcon.None);}
  catch(InvalidOperationException){/* Windows is closing the tray. */}
 }
 void Draw(){
 var empty=new string[0][];var problems=(state.faults??empty).Concat(local.Where(q=>q.Alert).Select(q=>new[]{Environment.MachineName,q.name,q.status,"Check printer"})).ToArray();
 string message=issue!=""?issue:state.error??(!state.paired?"Enter the connection code from Device setup.":problems.Length>0?problems.Length+" alerts • "+problems[0][1]+" • "+problems[0][2]:state.shop+"   /   "+Environment.MachineName+"   •   Keep the tray open for approved jobs");
 bool warn=issue!=""||state.error!=null||problems.Length>0;
 note.BackColor=warn?Color.MistyRose:Color.LightCyan;note.Text=message;
 NotifyOrders(warn);
 tray.Text="PrintFlix • "+(warn?"Check service or printers":state.paired?"Connected":"Pairing required");
 foot.Text="Service "+(alive?"connected":"offline")+"    •    Backend "+(!alive||state.stale?"stale":state.sync==null?"waiting":"connected")+"    •    Last sync "+(state.sync??"—")+"    •    v"+Updater.CurrentVersion+(updateInfo!=null&&updateInfo.available?" (v"+updateInfo.latestVersion+" ready)":"");
 var pcs=state.pcs??empty;var printers=state.printers??empty;
 var today=DateTime.UtcNow.AddMinutes(330).Date;
 var jobs=(state.jobs??empty).Where(r=>{DateTime dt;if(!DateTime.TryParse(r[5],out dt))return period.SelectedIndex==4;int days=(today-dt.ToUniversalTime().AddMinutes(330).Date).Days;return period.SelectedIndex==4||(period.SelectedIndex<2?days==period.SelectedIndex:days>=0&&days<(period.SelectedIndex==2?7:30));}).ToArray();
 var tCnt=state.counters!=null&&state.counters.today!=null?state.counters.today:null;
 var lCnt=state.counters!=null&&state.counters.lifetime!=null?state.counters.lifetime:null;
 Func<int,int,string> fmtTL=(td,lt)=>td+" today / "+lt+" lifetime";
 if(page==0)Table("Shop overview   /   IST|Observed value",new[]{
  new[]{"Shop & workstation",(state.shop??"Waiting for pairing")+" ("+Environment.MachineName+")"},
  new[]{"Connection & last sync",(!alive||state.stale?"Offline / Stale":"Online")+" • "+(state.sync??"—")},
  new[]{"Connected PCs",state.pcs==null?"Unknown":pcs.Count(r=>r[3]=="Online")+" online / "+pcs.Length+" registered"},
  new[]{"Local Windows queues (excl. \\\\network)",local.Length.ToString()},
  new[]{"Printer activity",String.Join("  •  ",local.Where(q=>!q.Virtual).Select(q=>q.name+" / "+q.Activity))},
  new[]{"Windows log today (IST)",InkAgent.TodayWindows.Length+" events / "+InkAgent.TodayWindows.Sum(x=>(long)x.pages)+" reported pages • includes PrintFlix jobs"},
  new[]{"Total orders received (Today / Lifetime)",tCnt!=null&&lCnt!=null?fmtTL(tCnt.ordersReceived,lCnt.ordersReceived):(state.jobs==null?"Unknown":jobs.Select(r=>r[0]).Distinct().Count().ToString())},
  new[]{"Pending print jobs (Queued)",tCnt!=null?tCnt.pendingJobs.ToString():(state.jobs==null?"Unknown":jobs.Count(r=>r[2]=="Queued").ToString())},
  new[]{"Printing in progress",tCnt!=null?tCnt.printingJobs.ToString():(state.jobs==null?"Unknown":jobs.Count(r=>r[2]=="Printing").ToString())},
  new[]{"Completed jobs (Today / Lifetime)",tCnt!=null&&lCnt!=null?fmtTL(tCnt.completedJobs,lCnt.completedJobs):"Unknown"},
  new[]{"Failed / Review jobs (Today / Lifetime)",tCnt!=null&&lCnt!=null?fmtTL(tCnt.failedJobs,lCnt.failedJobs):problems.Length.ToString()},
  new[]{"Total pages printed (Today / Lifetime)",tCnt!=null&&lCnt!=null?(tCnt.totalPagesPrinted+"p today / "+lCnt.totalPagesPrinted+"p lifetime"):(state.jobs==null?"Unknown":jobs.Where(r=>r[2]=="Completed"&&r[3]!="?").Sum(r=>(long)Convert.ToInt32(r[3])).ToString())},
  new[]{"Physical sheets • duplex & N-up (Today / Life)",tCnt!=null&&lCnt!=null?(tCnt.physicalSheets+" today / "+lCnt.physicalSheets+" lifetime"):"Unknown"},
  new[]{"Online vs locally observed offline jobs",tCnt!=null&&lCnt!=null?("Online "+tCnt.onlineJobsCompleted+" today ("+lCnt.onlineJobsCompleted+" life) • Offline "+tCnt.offlineObservedJobs+" today ("+lCnt.offlineObservedJobs+" life)"):"Unknown"},
  new[]{"Windows print history",state.monitor??"Waiting for service"},
  new[]{"Printer readings","See Printers for Windows estimates, device impressions and supply levels."},
  new[]{"Physical output notice","Spooler acceptance != proof of physical print completion • verify at printer"},
  new[]{"Counter scope & dedup","Shop-wide online + local workstation offline (shared \\\\ printers excluded)"}
 });
 if(page==1){if(wide)Table("Registered printer|Routing|State",printers);else Table("Windows queue|Activity|Jobs|Spool pages|Logged today (IST)|Device impressions|Ink / toner|Device health|Reading|Capabilities|Driver|Port",local.Select(q=>new[]{q.name,q.Activity,q.depth,q.progress,q.Virtual?"-":q.todayPages,q.Virtual?"-":q.meters.Total,q.Virtual?"-":q.meters.ink,q.Virtual?"-":q.meters.health,q.Virtual?"-":q.meters.source,q.capabilities,q.driver,q.port}));}
 if(page==2)Table("Device|PC|Location|Status|Last seen UTC|Version|Printers",pcs);
 if(page==3&&windowsView)Table("Time (IST)|Windows queue|Reported pages|Source",InkAgent.TodayWindows.Select(x=>new[]{DateTimeOffset.FromUnixTimeMilliseconds(x.observedAt).ToOffset(TimeSpan.FromMinutes(330)).ToString("HH:mm:ss"),x.printerId,x.pages.ToString(),"Windows 307"}));
 else if(page==3)Table("Reference|Source|Status|Pages|Copies|UTC|Payment|Printer|Colour pages",jobs.Where(r=>String.Join(" ",r).IndexOf(filter.Text,StringComparison.OrdinalIgnoreCase)>=0));
 if(page==4)Table("Job or PC|Printer|Action or alert|Output",problems);
 if(page==5)Table("Diagnostics|Details",new[]{new[]{"Computer",Environment.MachineName},new[]{"Plan PC slots",state.cap??"Unknown"},new[]{"Offline history",state.monitor??"Unknown"},new[]{"Updates","v"+Updater.CurrentVersion+" • "+(Updater.AutoUpdateEnabled?"Auto-update On (signed releases)":"Manual update only")+(updateInfo!=null&&updateInfo.available?" • v"+updateInfo.latestVersion+" available":"")},new[]{"Routing and disconnect","Open owner controls"},new[]{"Hardware status","Windows driver • unknown until reported"}});
 }
 public static int Run(string[] args){
 Application.EnableVisualStyles();
 bool first;using(var guard=new Mutex(true,@"Local\InkOraDesktop041",out first)){
 if(!first){var h=FindWindow(null,"PrintFlix  •  Print manager");ShowWindow(h,9);SetForegroundWindow(h);return 0;}
 var d=new Desktop();
 if(args.Length==0||args[0]=="--desktop")InkAgent.StartPrintClient();
 if(args.Length==2&&args[0]=="--capture"){d.Shown+=(s,e)=>{for(int i=0;i<nav.Length;i++){d.Go(i);d.Refresh();using(var b=new Bitmap(d.Width,d.Height)){d.DrawToBitmap(b,new Rectangle(0,0,d.Width,d.Height));b.Save(Path.Combine(args[1],"screen"+i+".png"));}}Application.Exit();};}
 if(args.Length==2&&args[0]=="--desktop"&&args[1]=="--background"){d.WindowState=FormWindowState.Minimized;d.Shown+=(s,e)=>d.Hide();}
 Application.Run(d);return 0;}
 }
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr FindWindow(string c,string t);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool ShowWindow(IntPtr h,int n);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);
}

sealed class NewOrderAlerts{
 string shop;
 long seen=-1;
 Dictionary<string,string> prior;
 readonly Dictionary<long,string> pending=new Dictionary<long,string>();
 string warning;
 bool warnPending;
 DateTime next;
 public static string Link(long id){
  return id<0?"merchant/devices":id==0?"merchant/orders":"merchant/orders?number="+id.ToString(System.Globalization.CultureInfo.InvariantCulture);
 }
 public string Next(string id,long[] numbers,Dictionary<string,string> stages,string issue,bool muted,DateTime now,out long order){
  order=-1;
  if(issue!=warning){warnPending=issue!=null;warning=issue;}
  if(shop!=id||numbers==null){
   prior=null;pending.Clear();seen=-1;
  }
  if(numbers!=null&&!String.IsNullOrEmpty(id)){
   foreach(long n in Changes(id,numbers))if(n>0)pending[n]="New order";
   if(stages!=null){
    foreach(var item in stages){
     long n;
     string old;
     if(!long.TryParse(item.Key,out n)||n<=0)continue;
     if(item.Value!="Ready"&&item.Value!="Check print"&&item.Value!="Printing"&&item.Value!="Accepted")continue;
     if(pending.ContainsKey(n)||(prior!=null&&prior.TryGetValue(item.Key,out old)&&old!=item.Value))
      pending[n]=item.Value;
    }
   }
   prior=stages;
  }
  if(muted){warnPending=false;pending.Clear();return null;}
  if(now<next||(!warnPending&&pending.Count==0))return null;
  next=now.AddSeconds(8);
  if(warnPending){warnPending=false;return warning;}
  order=pending.Count==1?pending.Keys.First():0;
  string label=order==0?pending.Count+" order updates":pending[order]+" #"+order;
  pending.Clear();
  return label;
 }
 public long[] Changes(string id,long[] numbers){
  if(String.IsNullOrEmpty(id)||numbers==null)return new long[0];
  long latest=numbers.DefaultIfEmpty(0L).Max();
  if(id!=shop||seen<0){shop=id;seen=latest;return new long[0];}
  var added=numbers.Where(n=>n>seen).Distinct().OrderBy(n=>n).ToArray();
  seen=Math.Max(seen,latest);return added;
 }
}
