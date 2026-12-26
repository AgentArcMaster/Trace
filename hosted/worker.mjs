import {analyse} from './analyse.mjs'

// The build injects only the browser assets and the synthetic sample.
const files=/*FILES*/{}
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
function serve(key,request){
  if(!Object.hasOwn(files,key))return new Response('Not found',{status:404})
  const [type,encoded]=files[key]
  const all=atob(encoded)
  const headers={'Content-Type':type,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff',
    'Cache-Control':key.startsWith('/media/')?'private, max-age=86400':'no-cache'}
  const range=request.headers.get('Range')?.match(/^bytes=(\d+)-(\d*)$/)
  const start=range?+range[1]:0
  const end=range&&range[2]?Math.min(+range[2],all.length-1):all.length-1
  if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+all.length}})
  if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+all.length
  const bytes=new Uint8Array(end-start+1)
  for(let i=0;i<bytes.length;i++)bytes[i]=all.charCodeAt(start+i)
  return new Response(request.method==='HEAD'?null:bytes,{status:range?206:200,headers})
}
export default {
  async fetch(request) {
    const {pathname,searchParams}=new URL(request.url)
    if(pathname==='/api/v1/analyse'&&request.method==='POST'){
      if(!request.headers.get('content-type')?.startsWith('application/json'))return json({detail:'Use a JSON ledger.'},415)
      if(Number(request.headers.get('content-length'))>3000000)return json({detail:'Use a ledger under 3 MB.'},413)
      try{
        const raw=await request.text()
        if(raw.length>3000000)return json({detail:'Use a ledger under 3 MB.'},413)
        return json(analyse(JSON.parse(raw)))
      }catch(error){
        return json({detail:error instanceof SyntaxError?'Invalid JSON ledger.':error.message},422)
      }
    }
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405})
    if(pathname==='/api/v1/demo'){
      const example=searchParams.get('example')??'tea'
      if(example==='relay'||example==='payroll')return serve('/'+example+'.json',request)
      if(example!=='tea')return json({detail:'Unknown example.'},422)
      const sample=await serve('/sample.json',new Request(request.url)).json()
      if(searchParams.get('late_credit')==='true'){
        sample.transactions.find(t=>t.id===sample.source_id).posted_at='2026-01-20T10:03:00+05:30'
        sample.title+=' · later credit'
      }
      return json(sample)
    }
    return serve(pathname==='/'?'/index.html':pathname==='/workspace'?'/workspace.html':pathname,request)
  }
}
