// Standalone test. Compile together with agent/PrinterMeters.cs and System.Net.Http.
using System;
using System.IO;
using System.Text;

static class PrinterCompletion {
 const string Label="PrintFlix ABCDEF0123";
 static void Field(BinaryWriter w,byte tag,string key,byte[] value){
  w.Write(tag);w.Write((byte)0);w.Write((byte)key.Length);w.Write(Encoding.ASCII.GetBytes(key));
  w.Write((byte)0);w.Write((byte)value.Length);w.Write(value);
 }
 static byte[] Packet(int state,string reason,bool localized,int copies){
  using(var stream=new MemoryStream())using(var w=new BinaryWriter(stream)){
   w.Write(new byte[]{1,1,0,0,0,0,0,1,1});
   for(int i=0;i<copies;i++){
    w.Write((byte)2);
    Field(w,33,"job-id",new byte[]{0,0,0,7});
    Field(w,35,"job-state",new byte[]{0,0,0,(byte)state});
    Field(w,68,"job-state-reasons",Encoding.ASCII.GetBytes(reason));
    Field(w,(byte)(localized?54:66),"job-name",Encoding.ASCII.GetBytes((localized?"\0\u0005en-us\0\u0014":"")+Label));
    Field(w,33,"job-impressions-completed",new byte[]{0,0,0,2});
    Field(w,33,"job-media-sheets-completed",new byte[]{0,0,0,1});
   }
   w.Write((byte)3);return stream.ToArray();
  }
 }
 static void Main(){
  if(PrinterMeters.ProofWindow(1)<300||PrinterMeters.ProofWindow(50)<=300||PrinterMeters.ProofWindow(1000)>1800)throw new Exception("Proof deadline");
  foreach(bool local in new[]{true,false}){
   byte[] good=Packet(9,"none",local,1);
   if(PrinterMeters.CompletedId(good,Label,2,true)!=7||
      PrinterMeters.CompletedId(good,Label,1,true)!=0||
      PrinterMeters.CompletedId(good,Label,2,false)!=0||
      PrinterMeters.CompletedId(good,"other",2,true)!=0||
      PrinterMeters.CompletedId(Packet(7,"none",local,1),Label,2,true)!=0||
      PrinterMeters.CompletedId(Packet(9,"job-completed-with-errors",local,1),Label,2,true)!=0||
      PrinterMeters.CompletedId(Packet(9,"none",local,2),Label,2,true)!=0)
    throw new Exception("Unexpected IPP completion");
  }
  Console.WriteLine("Printer completion checks passed");
 }
}
