using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Http;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;

// Read only the locally installed printer's IPP endpoint. Never follow redirects,
// probe arbitrary hosts or infer physical impressions from spooler counts.
sealed class CopyReading {
 public int? monochrome,color,total;
}
sealed class UsageReport {
 public PrintUsage printUsage;
 public sealed class PrintUsage {public CopyReading copyImpressions,printOtherImpressions;}
}
sealed class PrinterMeters {
 // Anonymous, read-only meter on the same UUID-checked local HP. This must
 // never affect job completion, Windows TLS defaults, or print dispatch.
 public async Task<object> CopyMeter(string name,string root){
  if(endpoint==null||String.IsNullOrEmpty(identity)||!name.StartsWith("HP ",StringComparison.OrdinalIgnoreCase))return null;
  try{
   var target=new Uri(endpoint);
   var pin=Path.Combine(root,"usage-"+Guid.ParseExact(identity,"N").ToString("N")+".cer");
   var req=(HttpWebRequest)WebRequest.Create("https://"+target.Host+"/cdm/deviceUsage/v1/lifetimeCounters");
   req.Proxy=null;req.AllowAutoRedirect=false;req.UseDefaultCredentials=false;req.KeepAlive=false;
   req.ConnectionGroupName="usage-"+identity;
   req.ServerCertificateValidationCallback=(sender,cert,chain,errors)=>{
    if(cert==null)return false;
    // Local embedded web servers have self-signed device certificates.
    // Trust on first use is confined to this meter and this printer UUID.
    var der=cert.GetRawCertData();
    if(!File.Exists(pin)){
     using(var stream=new FileStream(pin,FileMode.CreateNew,FileAccess.Write))stream.Write(der,0,der.Length);
    }
    return File.ReadAllBytes(pin).SequenceEqual(der);
   };
   using(var timeout=new System.Threading.Timer(x=>req.Abort(),null,2200,-1))
   using(var response=(HttpWebResponse)await req.GetResponseAsync().ConfigureAwait(false)){
    if(response.StatusCode!=HttpStatusCode.OK||response.ContentLength>131072)return null;
    using(var stream=response.GetResponseStream())using(var sr=new StreamReader(stream)){
     var chars=new char[131073];int n=await sr.ReadBlockAsync(chars,0,chars.Length).ConfigureAwait(false);
     if(n==chars.Length)return null;
     var r=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<UsageReport>(new string(chars,0,n));
     if(r==null||r.printUsage==null)return null;
     var c=r.printUsage.copyImpressions;
     if(c==null||!(c.total>=0&&c.monochrome>=0&&c.color>=0)||c.total!=(long)c.monochrome+c.color)return null;
     // Other impressions include jobs outside this PC. Some HP models report
     // incomplete colour splits, so only the independent total is usable.
     var other=r.printUsage.printOtherImpressions;
     int? printTotal=other!=null&&other.total>=0?other.total:null;
     return new{mono=c.monochrome,colour=c.color,c.total,printTotal};
    }
   }
  }catch{return null;}
 }
 public DateTime observedUtc;
 public string identity,ink="Unknown",source="Unavailable",probe="IPP unavailable",health="Unknown";
 public int? impressions;
 string endpoint;
 public bool a4Ready,duplex;
 public string Total {get{return impressions.HasValue?impressions.Value.ToString():"Unknown";}}
 static readonly Dictionary<string,PrinterMeters> cache=new Dictionary<string,PrinterMeters>();
 static readonly HttpClient client=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false,UseDefaultCredentials=false}){Timeout=TimeSpan.FromSeconds(3),MaxResponseContentBufferSize=131072};
 public static PrinterMeters Read(string name,string port){
  string k=name+"|"+port;
  lock(cache){
   PrinterMeters v;
   if(cache.TryGetValue(k,out v)&&DateTime.UtcNow-v.observedUtc<TimeSpan.FromSeconds(15))return v;
   cache[k]=new PrinterMeters{source="Reading...",observedUtc=DateTime.UtcNow};
   Task.Run(async delegate{await Fetch(name,port,false);});
   return v??new PrinterMeters();
  }
 }
 static void WriteText(BinaryWriter w,string s){
  byte[] bytes=Encoding.UTF8.GetBytes(s);
  w.Write((byte)(bytes.Length>>8));w.Write((byte)bytes.Length);w.Write(bytes);
 }
 static byte[] Query(string uri,bool completed=false){
  using(var stream=new MemoryStream())using(var w=new BinaryWriter(stream)){
   w.Write(new byte[]{1,1,0,(byte)(completed?10:11),0,0,0,1,1});
   w.Write((byte)71);WriteText(w,"attributes-charset");WriteText(w,"utf-8");
   w.Write((byte)72);WriteText(w,"attributes-natural-language");WriteText(w,"en");
   w.Write((byte)69);WriteText(w,"printer-uri");WriteText(w,uri);
   if(completed){w.Write((byte)68);WriteText(w,"which-jobs");WriteText(w,"completed");}
   string key="requested-attributes";
   foreach(string name in completed?new[]{"job-id","job-name","job-state","job-state-reasons","job-impressions-completed","job-media-sheets-completed"}:new[]{"printer-uuid","printer-state","printer-state-reasons","printer-is-accepting-jobs","queued-job-count","printer-impressions-completed","marker-levels","marker-names","media-ready","sides-supported"}){
    w.Write((byte)68);WriteText(w,key);WriteText(w,name);key="";
   }
   w.Write((byte)3);return stream.ToArray();
  }
 }
 static byte[] Value(BinaryReader r){
  int n=r.ReadByte()*256+r.ReadByte();var v=r.ReadBytes(n);
  if(v.Length!=n)throw new InvalidDataException();return v;
 }
 static PrinterMeters Parse(byte[] bytes){
  var result=new PrinterMeters{source="IPP",probe="Incomplete IPP"};
  int state=0,jobs=-1;bool accepts=false,safe=true,reported=false;
  var levels=new List<int>();var names=new List<string>();
  using(var r=new BinaryReader(new MemoryStream(bytes))){
   var h=r.ReadBytes(8);
   if(h.Length!=8||h[2]!=0||h[3]>2||h[4]!=0||h[5]!=0||h[6]!=0||h[7]!=1)throw new InvalidDataException();
   string key="";bool printer=false;
   for(;;){
    int tag=r.ReadByte();if(tag==3)break;
    if(tag<16){printer=tag==4;key="";continue;}
    string name=Encoding.UTF8.GetString(Value(r));if(name!="")key=name;
    var value=Value(r);if(!printer)continue;
    var text=Encoding.UTF8.GetString(value);
    if(tag==68&&key=="media-ready"&&text=="iso_a4_210x297mm")result.a4Ready=true;
    if(tag==68&&key=="sides-supported"&&text=="two-sided-long-edge")result.duplex=true;
    if(key=="printer-uuid"&&tag==69&&text.StartsWith("urn:uuid:")){
     Guid id;if(Guid.TryParse(text.Substring(9),out id)&&id!=Guid.Empty)result.identity=id.ToString("N");
    }
    if(key=="printer-state-reasons"&&tag==68){reported=true;safe&=text=="none";}
    if(key=="printer-is-accepting-jobs"&&tag==34&&value.Length==1)accepts=value[0]==1;
    if(key=="marker-names"&&names.Count<16)names.Add(text);
    if(value.Length!=4)continue;
    int number=IPAddress.NetworkToHostOrder(BitConverter.ToInt32(value,0));
    if(tag==35&&key=="printer-state")state=number;
    if(tag!=33)continue;
    if(key=="queued-job-count")jobs=number;
    if(key=="printer-impressions-completed"&&number>=0)result.impressions=number;
    if(key=="marker-levels"&&levels.Count<16)levels.Add(number);
   }
  }
  result.health=state==3&&safe&&reported&&accepts&&jobs==0?"Idle":state==4?"Busy":"Check printer";
  if(levels.Count>0)result.ink=String.Join(", ",levels.Select((n,i)=>(i<names.Count?names[i]:"Supply")+" "+(n>=0&&n<=100?n+"%":"Unknown")));
  result.observedUtc=DateTime.UtcNow;return result;
 }
 // Require a terminal record from the same printer, not a Windows queue event.
 // IPP history can appear well after the Windows spooler goes idle.
 internal static int ProofWindow(int sides){return Math.Min(1800,300+Math.Min(1000,Math.Max(0,sides-1))*15);}
 internal static int CompletedId(byte[] bytes,string label,int pages,bool duplex){
  using(var r=new BinaryReader(new MemoryStream(bytes))){
   var h=r.ReadBytes(8);
   if(h.Length!=8||h[2]!=0||h[3]>2||h[4]!=0||h[5]!=0||h[6]!=0||h[7]!=1)return 0;
   int id=0,state=0,impressions=-1,sheets=-1,match=0;
   string key="",name="";
   bool job=false,safe=true,reported=false;
   for(;;){
    int tag=r.ReadByte();
    if(tag<16){
     if(job&&name==label){
      if(match!=0||id<=0||state!=9||!safe||!reported||impressions!=pages||sheets!=(duplex?(pages+1)/2:pages))return 0;
      match=id;
     }
     if(tag==3)return match;
     job=tag==2;id=state=0;impressions=sheets=-1;key=name="";safe=true;reported=false;continue;
    }
    string k=Encoding.UTF8.GetString(Value(r));if(k!="")key=k;
    byte[] value=Value(r);if(!job)continue;
    if(key=="job-name"){
     if(tag==66)name=Encoding.UTF8.GetString(value);
     // nameWithLanguage (0x36) prefixes the name with a language and two lengths.
     if(tag==54)using(var text=new BinaryReader(new MemoryStream(value))){
      Value(text);name=Encoding.UTF8.GetString(Value(text));if(text.BaseStream.Position!=value.Length)return 0;
     }
    }
    if(key=="job-state-reasons"&&tag==68){
     string reason=Encoding.UTF8.GetString(value);
     reported=true;safe&=reason=="none"||reason=="job-completed-successfully";
    }
    if(value.Length!=4)continue;
    int n=IPAddress.NetworkToHostOrder(BitConverter.ToInt32(value,0));
    if(key=="job-state"&&tag==35)state=n;
    if(tag!=33)continue;
    if(key=="job-id")id=n;
    if(key=="job-impressions-completed")impressions=n;
    if(key=="job-media-sheets-completed")sheets=n;
   }
  }
 }
 public async Task<int> Completed(string label,int pages,bool duplex){
  if(String.IsNullOrEmpty(endpoint)||String.IsNullOrEmpty(identity))return 0;
  try{
   using(var body=new ByteArrayContent(Query("ipp"+endpoint.Substring(4),true))){
    body.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue("application/ipp");
    using(var res=await client.PostAsync(endpoint,body).ConfigureAwait(false)){
     if(res.IsSuccessStatusCode)return CompletedId(await res.Content.ReadAsByteArrayAsync().ConfigureAwait(false),label,pages,duplex);
    }
   }
  }catch{}
  return 0;
 }
 public static async Task<PrinterMeters> Fetch(string name,string port,bool unused){
  var result=new PrinterMeters();
  try{
   string expected=null,addr=port??"";
   if(addr.StartsWith("WSD-",StringComparison.OrdinalIgnoreCase)){
    // The WSD port name is not a network address. Only use the local
    // operator's mapping for the UUID Windows associated with this queue.
    Guid portId,uuid;
    if(!Guid.TryParseExact(addr.Substring(4),"D",out portId))return result;
    var path=@"HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Print\Monitors\WSD Port\Ports\"+addr;
    if(!Guid.TryParse(Convert.ToString(Microsoft.Win32.Registry.GetValue(path,"Printer UUID",null)),out uuid)||uuid==Guid.Empty)return result;
    expected=uuid.ToString("N");
    addr=Environment.GetEnvironmentVariable("PRINTFLIX_WSD_"+expected);
    if(String.IsNullOrEmpty(addr))return result;
   }else addr=addr.Replace("IP_","").Replace("ipp://","").Replace("ipps://","");
   IPAddress ip;
   if(!IPAddress.TryParse(addr.Split('/')[0].Split(':')[0],out ip))return result;
   if(expected!=null&&addr!=ip.ToString())return result;
   var b=ip.GetAddressBytes();
   if(b.Length!=4||!(b[0]==10||(b[0]==192&&b[1]==168)||(b[0]==172&&b[1]>=16&&b[1]<=31)))return result;
   bool tls=port.StartsWith("ipps://",StringComparison.OrdinalIgnoreCase);
   string target=ip.ToString()+":631/ipp/print";
   using(var body=new ByteArrayContent(Query((tls?"ipps://":"ipp://")+target))){
    body.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue("application/ipp");
    using(var res=await client.PostAsync((tls?"https://":"http://")+target,body).ConfigureAwait(false)){
     var mime=res.Content.Headers.ContentType;
     // Some HP printers omit Content-Type. Still require a valid IPP
     // response and exact UUID match on every WSD probe, including pre-print.
     if(res.IsSuccessStatusCode&&(mime!=null?mime.MediaType=="application/ipp":expected!=null)){
      var reading=Parse(await res.Content.ReadAsByteArrayAsync().ConfigureAwait(false));
      if(expected==null||reading.identity==expected){result=reading;result.endpoint=(tls?"https://":"http://")+target;}
     }
    }
   }
  }catch(Exception){result=new PrinterMeters();}
  finally{lock(cache){cache[name+"|"+port]=result;}}
  return result;
 }
}
