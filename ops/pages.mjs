export default {async fetch(request,env){
 const url=new URL(request.url)
 if(url.hostname!=='printflix.pages.dev')return new Response('Preview disabled',{status:404})
 return env.PRINTFLIX.fetch(request)
}}