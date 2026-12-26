// Compile with the agent sources but select VerifyJournal as the only entry point.
// No service, printer queue, transport or real application directory is opened.
using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

partial class InkAgent {
 static partial class Journal {
  [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)]
  static extern int sqlite3_close(IntPtr connection);
  internal static void CloseFixture(){
   if(sqlite3_close(db)!=0)throw new Exception("Test journal failed to close");
   db=IntPtr.Zero;
  }
  internal static void CheckFixture(Job item){
   if(Read("select count(*) from jobs where state='review'").Single()!="2")
    throw new Exception("Interrupted jobs did not go to review");
   if(Read("select count(*) from pf_review where device='"+Scope("other")+"'").Single()!="0")
    throw new Exception("Wrong device");
   var row=Read("select body from pf_review where device='"+Scope("synthetic")+"'").Single();
   var evidence=Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(row),null,DataProtectionScope.CurrentUser));
   if(!evidence.Contains(item.ticket)||evidence.Contains(item.queue)||evidence.Contains(item.secret))
    throw new Exception("Unexpected protected evidence");
   try{Mark(item,"preparing");throw new Exception("Replayed attempt");}catch(IOException){}
  }
 }
 internal static void TestJournal(string dir){
  string render=Directory.CreateDirectory(Path.Combine(dir,"render")).FullName;
  string draft=Path.Combine(render,Guid.NewGuid().ToString("N")+".pftmp");
  string unrelated=Path.Combine(render,"other.pftmp");
  var item=new Job{ticket="attempt-one",id="ABCDEF0123",identity="fixture",secret="private-credential",queue="not-for-logs"};
  Journal.Open(dir);
  try{
   Journal.Mark(item,"preparing");
   Journal.Mark(item,"submitting");
   Journal.Pending(item,"synthetic");
   Journal.Pending(item,"synthetic");
   Journal.Mark(new Job{ticket="attempt-two",id="ABCDEF0124"},"preparing");
   File.WriteAllText(draft,"synthetic interrupted render");
   File.WriteAllText(unrelated,"leave intact");
  }finally{Journal.CloseFixture();}
  Journal.Open(dir);
  try{
   if(File.Exists(draft)||!File.Exists(unrelated))throw new Exception("Unsafe orphan cleanup");
   Journal.CheckFixture(item);
  }finally{Journal.CloseFixture();}
 }
}
static class VerifyJournal {
 static void Main(){
  string folder=Path.GetFullPath(Path.Combine(Path.GetTempPath(),"pf-qa-"+Guid.NewGuid().ToString("N")));
  if(!folder.StartsWith(Path.GetFullPath(Path.GetTempPath()),StringComparison.OrdinalIgnoreCase)||Directory.Exists(folder))
   throw new IOException("Use an empty private fixture");
  Directory.CreateDirectory(folder);
  try{InkAgent.TestJournal(folder);Console.WriteLine("Journal recovery and scoped render cleanup passed");}
  finally{Directory.Delete(folder,true);}
 }
}
