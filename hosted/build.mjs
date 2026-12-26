// Bundle the existing vanilla client and calculation service into one Worker
// module, including seekable video responses. No third-party runtime imports.
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,copyFileSync} from 'node:fs'
import {extname} from 'node:path'
const read=path=>readFileSync(path,'utf8')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript',
  '.css':'text/css','.mp4':'video/mp4','.webp':'image/webp','.ttf':'font/ttf',
  '.json':'application/json','.txt':'text/plain','.svg':'image/svg+xml'}
const files={}
for(const file of readdirSync('frontend',{recursive:true})){
  const type=types[extname(file)]
  if(!type||['media/early.json','media/late.json'].includes(file))continue
  const key='/'+file.replaceAll('\\','/')
  const data=file==='workspace.html'?Buffer.from(read('frontend/'+file).replace('data-mode="api"','data-mode="hosted"')):readFileSync('frontend/'+file)
  files[key]=[type,data.toString('base64')]
}
files['/sample.json']=[types['.json'],readFileSync('hosted/sample.json').toString('base64')]
for(const demo of ['relay','payroll'])files['/'+demo+'.json']=[types['.json'],readFileSync('shared/'+demo+'.json').toString('base64')]
const code='const networkModel='+read('shared/network-model.json')+'\n'+
  ['frontend/flow.mjs','hosted/network.mjs','hosted/analyse.mjs','hosted/worker.mjs']
  .map(file=>read(file).replace(/^import .*$/gm,'')).join('\n')
  .replace('/*FILES*/{}',()=>JSON.stringify(files))
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',code)
if(existsSync('.openai/hosting.json')){
  mkdirSync('dist/.openai',{recursive:true})
  copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
}
