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
 public const string CurrentVersion = "0.4.3";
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
  var ep = string.IsNullOrWhiteSpace(baseEndpoint) ? "http://127.0.0.1:4178/" : baseEndpoint.TrimEnd('/') + "/";
  Uri baseUri;
  if (!Uri.TryCreate(ep, UriKind.Absolute, out baseUri) || !(baseUri.Scheme == "https" || (baseUri.Scheme == "http" && (baseUri.Host == "127.0.0.1" || baseUri.Host == "localhost")))) {
   return new UpdateCheckResult { currentVersion = CurrentVersion, error = "Update requires HTTPS or localhost endpoint." };
  }
  try {
   using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false }) { Timeout = TimeSpan.FromSeconds(15) }) {
    var json = await client.GetStringAsync(baseUri + "v1/agents/update-manifest").ConfigureAwait(false);
    var m = new JavaScriptSerializer().Deserialize<UpdateManifest>(json);
    if (m == null || m.setup == null || string.IsNullOrEmpty(m.setup.url) || string.IsNullOrEmpty(m.setup.sha256)) {
     return new UpdateCheckResult { currentVersion = CurrentVersion, error = "Invalid update manifest." };
    }
    var selfSha = SelfExeSha256();
    bool verDiff = !string.Equals(m.version, CurrentVersion, StringComparison.OrdinalIgnoreCase);
    bool binDiff = !string.IsNullOrEmpty(m.agentSha256) && !string.IsNullOrEmpty(selfSha) && !string.Equals(m.agentSha256, selfSha, StringComparison.OrdinalIgnoreCase);
    return new UpdateCheckResult {
     available = verDiff || binDiff,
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

 public static async Task<string> DownloadAndApplyAsync(UpdateCheckResult info) {
  if (info == null || !info.available || string.IsNullOrEmpty(info.setupUrl) || string.IsNullOrEmpty(info.setupSha256)) return "Already up to date.";
  Uri dlUri;
  if (!Uri.TryCreate(info.setupUrl, UriKind.Absolute, out dlUri) || !(dlUri.Scheme == "https" || (dlUri.Scheme == "http" && (dlUri.Host == "127.0.0.1" || dlUri.Host == "localhost")))) {
   throw new InvalidOperationException("Blocked insecure update URL.");
  }
  string tempExe = Path.Combine(Path.GetTempPath(), "PrintFlixSetup-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
  byte[] bytes;
  using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false }) { Timeout = TimeSpan.FromSeconds(60), MaxResponseContentBufferSize = 30000000 }) {
   bytes = await client.GetByteArrayAsync(dlUri).ConfigureAwait(false);
  }
  string actualSha = Sha256Hex(bytes);
  if (!string.Equals(actualSha, info.setupSha256, StringComparison.OrdinalIgnoreCase)) {
   throw new InvalidDataException("Update checksum mismatch! Expected " + info.setupSha256 + " got " + actualSha);
  }
  File.WriteAllBytes(tempExe, bytes);
  using (var verifyProc = Process.Start(new ProcessStartInfo(tempExe, "--verify") { UseShellExecute = false, CreateNoWindow = true })) {
   verifyProc.WaitForExit(15000);
   if (verifyProc.ExitCode != 0) {
    try { File.Delete(tempExe); } catch {}
    throw new InvalidDataException("Installer payload verification failed.");
   }
  }
  string sid = WindowsIdentity.GetCurrent().User.Value;
  string installDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "InkOraPilot");
  bool installed = File.Exists(Path.Combine(installDir, "InkOraAgent.exe"));
  string args = installed ? "--update " + sid : "";
  Process.Start(new ProcessStartInfo(tempExe, args) { UseShellExecute = true, Verb = installed ? "runas" : "" });
  return installed ? "Updating installed PrintFlix service to v" + info.latestVersion + "..." : "Launched PrintFlix Setup v" + info.latestVersion + ".";
 }
}
