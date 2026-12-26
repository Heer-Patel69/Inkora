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
  var alerts=new NewOrderAlerts();
  var time=DateTime.UtcNow;
  long order;
  var orders=new long[]{55};
  var stages=new System.Collections.Generic.Dictionary<string,string>{{"55","Accepted"}};
  if(alerts.Next("a",orders,stages,null,false,time,out order)!=null)throw new Exception("Initial replay");
  if(alerts.Next("a",new long[]{55,56},stages,null,false,time,out order)!="New order #56"||
   NewOrderAlerts.Link(order)!="merchant/orders?number=56")throw new Exception("Wrong order");
  var next=new System.Collections.Generic.Dictionary<string,string>{{"55","Printing"}};
  if(alerts.Next("a",orders,next,null,false,time,out order)!=null)throw new Exception("Throttle");
  if(alerts.Next("a",orders,next,null,false,time.AddSeconds(9),out order)!="Printing #55")throw new Exception("Dropped update");
  if(alerts.Next("a",orders,next,null,false,time.AddSeconds(18),out order)!=null)throw new Exception("Duplicate");
  if(alerts.Next("a",null,null,"Connection offline",false,time.AddSeconds(18),out order)!="Connection offline"||
     alerts.Next("a",null,null,"Connection offline",false,time.AddSeconds(29),out order)!=null)throw new Exception("Offline");
  if(alerts.Next("a",orders,stages,null,false,time.AddSeconds(32),out order)!=null||
     alerts.Next("a",orders,next,null,true,time.AddSeconds(39),out order)!=null||
     alerts.Next("a",orders,next,null,false,time.AddSeconds(51),out order)!=null)throw new Exception("Mute or stale replay");
  var summary=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Summary>("{\"orderNumbers\":[55],\"orderStages\":{\"55\":\"Ready\"}}");
  if(alerts.Next("a",summary.orderNumbers,summary.orderStages,null,false,time.AddSeconds(60),out order)!="Ready #55")throw new Exception("Ready");
  if(alerts.Next("a",orders,new System.Collections.Generic.Dictionary<string,string>{{"55","file.pdf"}},null,false,time.AddSeconds(71),out order)!=null)throw new Exception("Untrusted message");
  Console.WriteLine("Order alerts passed");
  if(args.Length==2){
   var m=PrinterMeters.Fetch("HP Smart Tank",args[0],false).GetAwaiter().GetResult();
   var result=m.CopyMeter("HP Smart Tank",args[1]).GetAwaiter().GetResult();
   if(result==null)throw new Exception("Cannot read meter");
   Console.WriteLine(result);
  }
 }
}
