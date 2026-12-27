import {analyse} from './analyse.mjs'

// The build injects only the browser assets and the synthetic sample.
const files=/*FILES*/{}
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
function serve(key,request){
  if(!Object.hasOwn(files,key))return new Response('Not found',{status:404})
  const [type,encoded]=files[key]
  const all=atob(encoded)
  const headers={'Content-Type':type,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy':'no-referrer',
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
// Per Worker instance. Enforce deployment-wide quotas at the ingress as well.
const maxBytes=3_000_000
let active=0, tokens=60, updated=Date.now()
function admit(){
  const now=Date.now()
  tokens=Math.min(60,tokens+Math.max(0,now-updated)/1000)
  updated=now
  if(tokens<1||active>=4)return false
  tokens--
  return true
}

async function readLedger(request){
  const tooLarge=()=>json({detail:'Use a ledger under 3 MB.'},413)
  if(Number(request.headers.get('content-length'))>maxBytes)return tooLarge()
  if(!request.body)return json({detail:'Missing ledger.'},400)
  const reader=request.body.getReader()
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let size=0,raw='',expired=false
  const timer=setTimeout(()=>{
    expired=true
    reader.cancel().catch(()=>{})
  },15000)
  try{
    while(true){
      const {done,value}=await reader.read()
      if(expired)return json({detail:'Upload timed out.'},408)
      if(done)break
      size+=value.byteLength
      if(size>maxBytes)return tooLarge()
      raw+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(raw+decoder.decode())
  }catch{
    return json({detail:'Invalid UTF-8 JSON ledger.'},422)
  }finally{
    clearTimeout(timer)
    reader.cancel().catch(()=>{})
    reader.releaseLock()
  }
}

async function analyseRequest(request){
  const type=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if(type!=='application/json')return json({detail:'Use a JSON ledger.'},415)
  if(!admit())return json({detail:'Analysis busy. Try again shortly.'},429)
  active++
  try{
    const ledger=await readLedger(request)
    if(ledger instanceof Response)return ledger
    const deadline=Date.now()+5000
    return json(analyse(ledger,()=>{
      if(Date.now()>=deadline)throw new Error('Analysis timed out.')
    }))
  }catch(error){
    if(error.message==='Analysis timed out.')return json({detail:error.message},503)
    return json({detail:error instanceof TypeError?'Invalid ledger.':error.message},422)
  }finally{active--}
}

// Optional private demo gate. Keep credentials in runtime secrets only.
async function authorised(request,password){
  if(password===undefined)return true
  if(typeof password!=='string'||!password)return false
  const auth=request.headers.get('authorization')||''
  if(!auth.startsWith('Basic ')||auth.length>2048)return false
  const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
  const expected=await digest('Basic '+btoa(String.fromCharCode(...new TextEncoder().encode('trace:'+password))))
  const actual=await digest(auth)
  return expected.reduce((diff,byte,i)=>diff|(byte^actual[i]),0)===0
}

export default {
  async fetch(request,env={}) {
    if(!await authorised(request,env.TRACE_PASSWORD))return new Response(null,{
      status:401,headers:{'WWW-Authenticate':'Basic realm="TRACE"','Cache-Control':'no-store'}
    })
    const {pathname,searchParams}=new URL(request.url)
    if(pathname==='/api/v1/analyse'&&request.method==='POST'){
      if(request.headers.get('sec-fetch-site')==='cross-site')return json({detail:'Use the TRACE workspace.'},403)
      return analyseRequest(request)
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
