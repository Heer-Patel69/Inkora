using System;
using System.Runtime.InteropServices;
using System.Drawing;
using System.Drawing.Imaging;
sealed class Pdf:IDisposable {
 const string lib="pdfium.dll";
 [DllImport(lib)]static extern void FPDF_InitLibrary();
 [DllImport(lib)]static extern IntPtr FPDF_LoadMemDocument(IntPtr data,int size,IntPtr password);
 [DllImport(lib)]static extern int FPDF_GetPageCount(IntPtr doc);
 [DllImport(lib)]static extern IntPtr FPDF_LoadPage(IntPtr doc,int i);
 [DllImport(lib)]static extern double FPDF_GetPageWidth(IntPtr p);
 [DllImport(lib)]static extern double FPDF_GetPageHeight(IntPtr p);
 [DllImport(lib)]static extern void FPDF_ClosePage(IntPtr p);
 [DllImport(lib)]static extern void FPDF_CloseDocument(IntPtr d);
 [DllImport(lib)]static extern IntPtr FPDFBitmap_CreateEx(int w,int h,int format,IntPtr pixels,int stride);
 [DllImport(lib)]static extern void FPDFBitmap_Destroy(IntPtr b);
 [DllImport(lib)]static extern void FPDFBitmap_FillRect(IntPtr b,int x,int y,int w,int h,uint color);
 [DllImport(lib)]static extern void FPDF_RenderPageBitmap(IntPtr b,IntPtr p,int x,int y,int w,int h,int r,int flags);
 GCHandle pin;
 IntPtr doc;
 public int PageCount;
 static Pdf(){FPDF_InitLibrary();}
 public Pdf(byte[] bytes){
 pin=GCHandle.Alloc(bytes,GCHandleType.Pinned);
 doc=FPDF_LoadMemDocument(pin.AddrOfPinnedObject(),bytes.Length,IntPtr.Zero);
 if(doc==IntPtr.Zero){pin.Free();throw new Exception("Cannot open PDF");}
 PageCount=FPDF_GetPageCount(doc);
 }
 public Bitmap Render(int i,bool colour,bool dry){
 var page=FPDF_LoadPage(doc,i);
 if(page==IntPtr.Zero)throw new Exception("Cannot render page");
 try{
 double scale=(dry?45:300)/72.0;
 int w=(int)Math.Round(FPDF_GetPageWidth(page)*scale),h=(int)Math.Round(FPDF_GetPageHeight(page)*scale);
 if(w<1||h<1||w>4200||h>4200)throw new Exception("Unsupported paper size");
 var bmp=new Bitmap(w,h,PixelFormat.Format32bppRgb);
 var data=bmp.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppRgb);
 try{
 var b=FPDFBitmap_CreateEx(w,h,3,data.Scan0,data.Stride);
 if(b==IntPtr.Zero)throw new Exception("Bitmap error");
 try{
 FPDFBitmap_FillRect(b,0,0,w,h,0xffffffff);
 FPDF_RenderPageBitmap(b,page,0,0,w,h,0,0x800|(colour?0:8));
 }finally{FPDFBitmap_Destroy(b);}
 }finally{bmp.UnlockBits(data);}
 return bmp;
 }finally{FPDF_ClosePage(page);}
 }
 public void Dispose(){FPDF_CloseDocument(doc);pin.Free();}
}
