import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import demo from '../api/v1/demo.js'
import engine from '../api/v1/analyse.js'

const url='https://trace-forensics.vercel.app/api/v1/'
const calculate=ledger=>engine.fetch(new Request(url+'analyse',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(ledger)
}))

test('Vercel publishes only browser files and switches both workspaces to stateless analysis',()=>{
  const cwd=new URL('../',import.meta.url)
  execFileSync(process.execPath,['hosted/vercel-build.mjs'],{cwd})
  const web=new URL('dist/web/',cwd)
  for(const file of ['index.html','workspace.html','validation.html','connections.html']){
    const html=readFileSync(new URL(file,web),'utf8')
    if(['workspace.html','connections.html'].includes(file)){
      assert.match(html,/data-mode="hosted"/)
      assert.match(html,/data-iris/)
    }
    for(const [,asset] of html.matchAll(/(?:src|href)="([a-zA-Z][^"?#:]*\.(?:html|js|css|ttf|svg|webp|mp4))"/g))
      assert.ok(existsSync(new URL(asset,web)),asset)
  }
  for(const file of ['backend','hosted','media/early.json','api','package.json']){
    assert.equal(existsSync(new URL(file,web)),false)
  }
})

test('Vercel serves all sample ledgers and does not mutate a later request',async()=>{
  for(const query of ['?late_credit=true','','?example=relay','?example=payroll']){
    const sample=await demo.fetch(new Request(url+'demo'+query))
    assert.equal(sample.status,200)
    const result=await calculate(await sample.json())
    assert.equal(result.status,200)
    const {analysis}=await result.json()
    if(!query.includes('example')){
      const chai=analysis.edges.find(e=>e.id==='CHAI')
      assert.equal(chai.exposure.minimum_paise,query?2000:0)
    }else{
      assert.equal(analysis.network.patterns.some(p=>p.priority==='review'),query.endsWith('relay'))
    }
  }
  assert.equal((await demo.fetch(new Request(url+'demo?example=invalid'))).status,422)
  assert.equal((await engine.fetch(new Request(url+'analyse'))).status,405)
  assert.equal((await calculate({})).status,422)
})
