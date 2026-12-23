using System;
using System.Linq;
class VerifyCounter{
 static void Main(string[] args){
  System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
  var a=new NewOrderAlerts();
  if(a.Changes("one",new long[]{20,21}).Length!=0||
    !a.Changes("one",new long[]{23,22,21,23}).SequenceEqual(new long[]{22,23})||
    a.Changes("one",new long[]{23}).Length!=0||a.Changes("two",new long[]{35}).Length!=0)
    throw new Exception("Order alert replay");
  Console.WriteLine("Order alerts passed");
  if(args.Length==2){
   var m=PrinterMeters.Fetch("HP Smart Tank",args[0],false).GetAwaiter().GetResult();
   var result=m.CopyMeter("HP Smart Tank",args[1]).GetAwaiter().GetResult();
   if(result==null)throw new Exception("Cannot read meter");
   Console.WriteLine(result);
  }
 }
}
