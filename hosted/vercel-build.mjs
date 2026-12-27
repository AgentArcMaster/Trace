// Only the browser assets are public. Vercel builds the two API functions separately.
import {cpSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,basename} from 'node:path'
const out='dist/web'
rmSync(out,{recursive:true,force:true})
cpSync('frontend',out,{recursive:true,filter:path=>!['early.json','late.json'].includes(basename(path))})
for(const file of readdirSync(out).filter(file=>file.endsWith('.html'))){
  const path=join(out,file)
  writeFileSync(path,readFileSync(path,'utf8').replace('data-mode="api"','data-mode="hosted"'))
}
console.log('TRACE static client built in '+out)
