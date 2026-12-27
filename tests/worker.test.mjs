import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {analyse} from '../hosted/analyse.mjs'
import {example,decisions} from '../frontend/validation-data.mjs'

const moduleSource=readFileSync(new URL('../dist/server/index.js',import.meta.url))
const worker=(await import('data:text/javascript;base64,'+moduleSource.toString('base64'))).default
const call=(path,body,headers={})=>worker.fetch(new Request('https://trace.example'+path,{
  method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
  headers:{'content-type':'application/json',...headers}
}))
const sample=async()=>await (await call('/api/v1/demo')).json()

test('benchmark assets and all six example replays work with the built service',async()=>{
  assert.match(await (await call('/')).text(),/href="validation.html"/)
  for(const asset of ['validation.html','validation.js','validation-data.mjs','validation.css']){
    assert.equal((await call('/'+asset)).status,200)
  }
  const report=await (await call('/validation.json')).json()
  assert.equal(report.examples.length,6)
  for(const row of report.examples){
    const {ledger,shop}=example(row.id)
    const {analysis}=await (await call('/api/v1/analyse',ledger)).json()
    for(const [k,v] of Object.entries(decisions(analysis,shop)))assert.equal(v,row[k])
  }
})

test('built module serves the client and seekable assets',async()=>{
  assert.match(await (await call('/')).text(),/Open workspace/)
  assert.match(await (await call('/')).text(),/connections.html\?iris=1/)
  for(const asset of ['ui.js','answer.mjs','plan.mjs','report.mjs','iris.css']){
    const response=await call('/iris/'+asset)
    assert.equal(response.status,200)
    assert.match(response.headers.get('content-type'),asset.endsWith('.css')?/css/:/javascript/)
  }
  assert.match(await (await call('/workspace.html')).text(),/data-mode="hosted"/)
  for(const asset of ['workspace.js','review.js','flow.mjs','investigate.css','graph.js']){
    assert.equal((await call('/'+asset)).status,200)
  }
  const video=await call('/media/network.mp4',null,{range:'bytes=100-199'})
  assert.equal(video.status,206)
  assert.equal((await video.arrayBuffer()).byteLength,100)
  assert.equal((await call('/media/early.json')).status,404)
})

test('packaged comparison runs against fresh Worker snapshots',async()=>{
  const page=await (await call('/connections.html')).text()
  assert.match(page,/data-mode="hosted"/)
  for(const asset of ['connections.js','connections.css','link-view.js']){
    assert.equal((await call('/'+asset)).status,200)
  }
  const source=await (await call('/linkage.mjs')).text()
  const {indexCases,connect}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
  const ledgers=await (await call('/complaints.json')).json()
  const records=[]
  for(const ledger of ledgers){
    const response=await call('/api/v1/analyse',ledger)
    assert.equal(response.status,200)
    records.push(await response.json())
  }
  const links=indexCases(records)
  assert.deepEqual(connect(links).isolated,['UPI-291'])
  assert.equal(connect(links,{context:true}).pairs,10)
})

test('fresh posting and dispute edits change bounds independently',async()=>{
  const ledger=await sample()
  assert.equal(ledger.title,'The ₹20 payment')
  const edge=async id=>{
    const result=await call('/api/v1/analyse',ledger)
    assert.equal(result.status,200)
    const data=await result.json()
    return data.analysis.edges.find(t=>t.id===id)
  }
  assert.equal((await edge('CHAI')).exposure.minimum_paise,0)
  ledger.transactions.find(t=>t.id==='DISPUTE').posted_at='2026-01-20T10:03+05:30'
  assert.equal(await edge('SALE'),undefined)
  assert.equal((await edge('CHAI')).exposure.minimum_paise,2000)
  ledger.transactions.find(t=>t.id==='CHAI').amount_paise=1450
  assert.equal((await edge('CHAI')).exposure.minimum_paise,1450)
  ledger.disputed_paise=2500000
  assert.equal((await edge('CHAI')).exposure.minimum_paise,0)
})

test('hosted isolation trees separate ROUTE and TEA in the demo and abstain for sparse accounts',async()=>{
  const nodes=analyse(await sample()).analysis.nodes
  const status=id=>nodes.find(n=>n.id===id).behaviour.status
  assert.equal(status('ROUTE'),'review')
  assert.equal(status('TEA'),'typical')
  assert.equal(status('HUB'),'insufficient_history')
  assert.deepEqual(nodes,analyse(await sample()).analysis.nodes)
})

test('malformed and impossible histories are rejected',async()=>{
  for(const change of [{amount_paise:-1},{amount_paise:2001},{id:'DISPUTE'},
    {posted_at:'2026-01-20T10:06:00+05:30'},{posted_at:'2026-02-30T10:07:00+05:30'},
    {posted_at:'2026-01-20T10:07:00'},{recipient:'ROUTE'},{sender:'UNKNOWN'}]){
    const input=await sample()
    Object.assign(input.transactions.at(-1),change)
    assert.equal((await call('/api/v1/analyse',input)).status,422)
  }
})

test('network evidence, payroll control and timing changes run inside the Worker',async()=>{
  const analyseDemo=async input=>{
    const result=await call('/api/v1/analyse',input)
    assert.equal(result.status,200)
    return (await result.json()).analysis.network
  }
  const source=await (await call('/api/v1/demo?example=relay')).json()
  const report=await analyseDemo(source)
  assert.equal(report.model,'trace-network-v1')
  assert.deepEqual(report.patterns.map(p=>p.kind),['relay','cycle','fan_out','fan_in'])
  assert.deepEqual(report.patterns[1].transfer_ids,['LEG_1','LEG_2','RETURN'])
  source.transactions.at(-1).posted_at='2026-01-20T10:37:27+05:30'
  const changed=await analyseDemo(source)
  assert.ok(!changed.patterns.some(p=>p.kind==='cycle'))
  const control=await analyseDemo(await (await call('/api/v1/demo?example=payroll')).json())
  assert.equal(control.patterns[0].priority,'context')
  assert.equal(control.patterns[0].features.repeat_share,1)
  assert.equal((await call('/api/v1/demo?example=invalid')).status,422)
})
