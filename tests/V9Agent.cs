using System;
using System.IO;
using System.Net;
using System.Text;

// Compile with agent/PrinterMeters.cs. Synthetic IPP response, no network or spooler.
class V9Agent {
 static void Bytes(BinaryWriter w, byte[] value) {
  w.Write(IPAddress.HostToNetworkOrder((short)value.Length));
  w.Write(value);
 }
 static void Attribute(BinaryWriter w, byte tag, string key, object value) {
  w.Write(tag);
  Bytes(w, Encoding.UTF8.GetBytes(key));
  Bytes(w, value is int ? BitConverter.GetBytes(IPAddress.HostToNetworkOrder((int)value)) : Encoding.UTF8.GetBytes((string)value));
 }
 static int Result(int state,int impressions,int sheets,string reason) {
  using(var stream=new MemoryStream()) using(var w=new BinaryWriter(stream)){
   w.Write(new byte[]{2,0,0,0,0,0,0,1,2});
   Attribute(w,66,"job-name","sample");
   Attribute(w,33,"job-id",25);
   Attribute(w,35,"job-state",state);
   Attribute(w,68,"job-state-reasons",reason);
   Attribute(w,33,"job-impressions-completed",impressions);
   Attribute(w,33,"job-media-sheets-completed",sheets);
   w.Write((byte)3);
   return PrinterMeters.CompletedId(stream.ToArray(),"sample",3,true);
  }
 }
 static void Main(){
  if(PrinterMeters.ProofWindow(1)<147 || Result(9,3,2,"none")!=25 || Result(5,3,2,"none")!=0 ||
     Result(9,3,0,"none")!=0 || Result(9,2,2,"none")!=0 || Result(9,3,2,"aborted-by-system")!=0)
   throw new Exception("Unexpected IPP evidence");
  Console.WriteLine("V9 synthetic IPP checks passed");
 }
}
