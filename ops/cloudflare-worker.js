// Pages advanced mode serves the built frontend and forwards same-origin API traffic.
const api = /^\/(?:api|v1|agent|pickup-qr|download)\/|^\/(?:icons\.js|agent-version|qr)$/
const unavailable = () => Response.json({error:'PrintFlix staging API is unavailable.'},
  {status:503,headers:{'Cache-Control':'no-store','Retry-After':'30'}})

export default {
  async fetch(request,env) {
    const url=new URL(request.url)
    if(env.ASSETS && !api.test(url.pathname) && ['GET','HEAD'].includes(request.method)){
      return env.ASSETS.fetch(request)
    }
    if(!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(env.RENDER_ORIGIN) ||
       !env.PRINTFLIX_ORIGIN_SECRET || env.PRINTFLIX_ORIGIN_SECRET.length<32 ||
       url.origin!==env.ORIGIN_PUBLIC_URL)return unavailable()
    const origin=request.headers.get('Origin')
    if(origin && origin!==url.origin)return new Response('Origin denied',{status:403})
    const target=new URL(env.RENDER_ORIGIN)
    target.pathname=url.pathname
    target.search=url.search
    const upstream=new Request(target,request)
    upstream.headers.delete('Host')
    upstream.headers.set('X-PrintFlix-Origin',env.PRINTFLIX_ORIGIN_SECRET)
    upstream.headers.set('X-Forwarded-Proto','https')
    try{
      const result=await fetch(upstream,{redirect:'manual'})
      const response=new Response(result.body,result)
      response.headers.set('Cache-Control','private, no-store')
      return response
    }catch{return unavailable()}
  }
}
