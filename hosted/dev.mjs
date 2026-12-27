// HTTP adapter for the hosted project's dev script. Serve the same module as production.
import './build.mjs'
import {createServer} from 'node:http'
import {statSync} from 'node:fs'
const flag=process.argv.indexOf('--port')
const port=Number(flag>=0?process.argv[flag+1]:process.env.PORT||4173)
let worker,version
createServer(async (req,res)=>{
  try{
    const stamp=statSync('dist/server/index.js').mtimeMs
    if(stamp!==version){
      worker=(await import('../dist/server/index.js?v='+stamp)).default
      version=stamp
    }
    const args={method:req.method,headers:req.headers}
    if(!['GET','HEAD'].includes(req.method))Object.assign(args,{body:req,duplex:'half'})
    const r=await worker.fetch(new Request('http://localhost'+req.url,args),{TRACE_PASSWORD:process.env.TRACE_PASSWORD})
    res.writeHead(r.status,Object.fromEntries(r.headers))
    res.end(Buffer.from(await r.arrayBuffer()))
  }catch(e){console.error(e.message);res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('TRACE development server on port '+port))
