using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class UpdateSetupInfo {
 public string url, sha256;
}
class UpdateManifest {
 public string version, channel, agentSha256, signature;
 public UpdateSetupInfo setup;
}
class UpdateCheckResult {
 public bool available;
 public string currentVersion, latestVersion, setupUrl, setupSha256, error;
}

static class Updater {
 public const string CurrentVersion = "0.4.19";
 static readonly string userUpdateCfg = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "InkOraAgent", "autoupdate.txt");

 public static bool AutoUpdateEnabled {
  get {
   try { return !File.Exists(userUpdateCfg) || File.ReadAllText(userUpdateCfg).Trim() != "0"; } catch { return true; }
  }
  set {
   try {
    Directory.CreateDirectory(Path.GetDirectoryName(userUpdateCfg));
    File.WriteAllText(userUpdateCfg, value ? "1" : "0");
   } catch {}
  }
 }

 public static string Sha256Hex(byte[] bytes) {
  using (var sha = SHA256.Create()) {
   return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
  }
 }

 public static string SelfExeSha256() {
  try { return Sha256Hex(File.ReadAllBytes(Assembly.GetExecutingAssembly().Location)); } catch { return ""; }
 }

 public static async Task<UpdateCheckResult> CheckAsync(string baseEndpoint) {
  var baseUri=new Uri(Brand.Site);
  try {
   using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false }) { Timeout = TimeSpan.FromSeconds(60) }) {
    var json = await client.GetStringAsync(baseUri + "updates/windows.json").ConfigureAwait(false);
    var m = new JavaScriptSerializer().Deserialize<UpdateManifest>(json);
    if (m == null || m.setup == null || string.IsNullOrEmpty(m.setup.url) || string.IsNullOrEmpty(m.setup.sha256)) {
     return new UpdateCheckResult { currentVersion = CurrentVersion, error = "Invalid update manifest." };
    }
    Version latest;
    if(!Version.TryParse(m.version,out latest)||m.channel!="pilot"||m.setup.url!="/download/PrintFlixSetup.exe")throw new InvalidDataException("Invalid release.");
    using(var rsa=new RSACryptoServiceProvider()){
     rsa.PersistKeyInCsp=false;
     rsa.FromXmlString("<RSAKeyValue><Modulus>0GUNaMXz2QqBN/SnxaDWpcjFJ9J11lUM6eQDf4uwYnW9BQgY7N5MeZ/JXawzE2ChHXbX8rWDa6qxrg69LD0xTt1W8ba8TmuILnHEQQlmk2i2cqgOJpqgedzauVfVWMdALQt9hg38I7yMjf2+MQ039f/zsQ8YLjk4Kv3H1GGJYFFbamkdfH5sScEzjYHVY9n9vWaHH6R3xiO72CbIB5yOiYziBPPWDKl8/EHtxfN94e3/BYmOxGf9L9EGPHKOibi35t6a4S54d1Nuis19fPiTo6GG6Jx61gDWKpJH6Ow69GkA6E4qTDLwy3LC6z+8Wgg6rm/v3MZMZRDAim4LsZ6HksVFCa3UocYuM/hQEcUEnEbiH5GYCJp/yYkfY+vwUc12dT/4XxJZnSSf6qZXA3i5LF7RzyX3Lz3Ry4eTg/2RyUjKbrPo302eaz/kMHUNdDZvHLEHI6Lqi3uw64Q3A93BW8rSlddYIXCqjWCM6X5vGnM5AkZCfYXP4LedEspI9olZ</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>");
     var payload=System.Text.Encoding.UTF8.GetBytes(m.channel+"|"+m.version+"|"+m.setup.url+"|"+m.setup.sha256);
     if(!rsa.VerifyData(payload,"SHA256",Convert.FromBase64String(m.signature)))throw new InvalidDataException("Untrusted release.");
    }
    return new UpdateCheckResult {
     available = latest > new Version(CurrentVersion),
     currentVersion = CurrentVersion,
     latestVersion = m.version ?? CurrentVersion,
     setupUrl = new Uri(baseUri, m.setup.url).ToString(),
     setupSha256 = m.setup.sha256
    };
   }
  } catch (Exception ex) {
   return new UpdateCheckResult { currentVersion = CurrentVersion, error = ex.Message };
  }
 }

 public static bool PrintQueuesIdle(){
  try{
   foreach(var q in QueueInfo.Read())if(!q.Virtual&&(q.depth!="0"||q.status=="Busy"))return false;
   return true;
  }catch{return false;}
 }
 public static async Task<string> DownloadAndApplyAsync(UpdateCheckResult info) {
  if (info == null || !info.available || string.IsNullOrEmpty(info.setupUrl) || string.IsNullOrEmpty(info.setupSha256)) return "Already up to date.";
  Uri dlUri;
  if (!Uri.TryCreate(info.setupUrl, UriKind.Absolute, out dlUri) || !(dlUri.Scheme == "https" || (dlUri.Scheme == "http" && (dlUri.Host == "127.0.0.1" || dlUri.Host == "localhost")))) {
   throw new InvalidOperationException("Blocked insecure update URL.");
  }
  string tempExe = Path.Combine(Path.GetTempPath(), "PrintFlixSetup-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
  byte[] bytes;
  using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false }) { Timeout = TimeSpan.FromSeconds(120), MaxResponseContentBufferSize = 30000000 }) {
   bytes = await client.GetByteArrayAsync(dlUri).ConfigureAwait(false);
  }
  string actualSha = Sha256Hex(bytes);
  if (!string.Equals(actualSha, info.setupSha256, StringComparison.OrdinalIgnoreCase)) {
   throw new InvalidDataException("Update checksum mismatch! Expected " + info.setupSha256 + " got " + actualSha);
  }
  if(!PrintQueuesIdle())throw new InvalidOperationException("Printing is active. Update deferred.");
  using(var output=new FileStream(tempExe,FileMode.CreateNew,FileAccess.Write,FileShare.None))output.Write(bytes,0,bytes.Length);
  using (var verifyProc = Process.Start(new ProcessStartInfo(tempExe, "--verify") { UseShellExecute = false, CreateNoWindow = true })) {
   verifyProc.WaitForExit(15000);
   if (verifyProc.ExitCode != 0) {
    try { File.Delete(tempExe); } catch {}
    throw new InvalidDataException("Installer payload verification failed.");
   }
  }
  string installDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "InkOraPilot");
  bool installed = File.Exists(Path.Combine(installDir, "InkOraAgent.exe"));
  if(!installed){
   Process.Start(new ProcessStartInfo(tempExe){UseShellExecute=true});
   return "Launched PrintFlix Setup";
  }
  // Keep a non-elevated controller alive across replacement of the installed files.
  using(var setup=Process.Start(new ProcessStartInfo(tempExe,"--apply-update"){UseShellExecute=false,CreateNoWindow=true})){
   await Task.Run(()=>setup.WaitForExit()).ConfigureAwait(false);
   if(setup.ExitCode==1223)throw new OperationCanceledException("Update cancelled. PrintFlix will try again later.");
   if(setup.ExitCode!=0)throw new InvalidOperationException("Setup did not finish. The agent will retry.");
   return "Updated";
  }
 }
}
