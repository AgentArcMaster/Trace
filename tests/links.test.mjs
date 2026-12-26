import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {analyse} from '../hosted/analyse.mjs'
import {indexCases,connect,pathBetween,linkReport} from '../frontend/linkage.mjs'

const ledgers=JSON.parse(readFileSync(new URL('../frontend/complaints.json',import.meta.url)))
const sample=()=>ledgers.map(l=>analyse(structuredClone(l)))
const keys=['UPI-241','UPI-258','UPI-263','UPI-279','UPI-291']

test('an indirect path joins four cases and leaves the shop customer outside',()=>{
  const rows=sample()
  const index=indexCases(rows), graph=connect(index)
  assert.deepEqual(index,indexCases(rows.reverse()))
  assert.deepEqual(graph.groups,[keys.slice(0,4)])
  assert.deepEqual(graph.isolated,[keys[4]])
  assert.equal(graph.pairs,6)
  assert.deepEqual(graph.active.map(l=>[l.account,l.pairs_lost]),[['AX-17',5],['BZ-04',3]])
  assert.deepEqual(pathBetween(graph,keys[0],keys[3]),[
    {from:keys[0],account:'AX-17',to:keys[2]},
    {from:keys[2],account:'BZ-04',to:keys[3]}
  ])
  assert.deepEqual(pathBetween(graph,keys[4],keys[1]),[])
  assert.deepEqual(pathBetween(graph,keys[0],keys[0]),[])
  assert.equal(index.links[0].visits[0].rapid.delay_ms,44000)
})

test('a shared shop can be included as context and temporarily excluded',()=>{
  const index=indexCases(sample()),original=structuredClone(index)
  assert.equal(index.links[2].account,'MART-22')
  assert.equal(index.links[2].rapid_count,0)
  const all=connect(index,{context:true})
  assert.equal(all.pairs,10)
  assert.equal(pathBetween(all,keys[0],keys[4]).length,3)
  const hidden=connect(index,{context:true,excluded:['MART-22']})
  assert.deepEqual(hidden.isolated,[keys[4]])
  const reduced=connect(index,{excluded:['AX-17']})
  assert.equal(reduced.pairs,1)
  assert.deepEqual(reduced.groups,[keys.slice(2,4)])
  assert.deepEqual(index,original)
  assert.equal(connect(index).pairs,6)
})

test('renaming a duplicate source and changing its UTC offset cannot create a new complaint',()=>{
  const [record]=sample(), copy=structuredClone(record)
  copy.summary.id='other'
  assert.throws(()=>indexCases([record,copy]),/Repeated disputed/)
  copy.summary.source_id=copy.analysis.source_id=copy.analysis.edges[0].id='NEW'
  copy.analysis.edges[0].posted_at=new Date(copy.analysis.edges[0].posted_at).toISOString()
  assert.throws(()=>indexCases([record,copy]),/Repeated disputed/)
  assert.throws(()=>indexCases([record]),/2 to 12/)
  assert.throws(()=>indexCases(Array(13).fill(record)),/2 to 12/)
})

function payment(id,sender,recipient,ms,amount=100){
  return {id,sender,recipient,posted_at:new Date(ms).toISOString(),amount_paise:amount,
    exposure:{minimum_paise:0,maximum_paise:amount}}
}
function mock(ref,extra=[],account='BRIDGE'){
  const first=payment(ref,'PAYER',account,ref==='A'?0:1000)
  return {summary:{source_id:ref,title:ref},analysis:{source_id:ref,disputed_paise:100,edges:[first,...extra]}}
}
test('rapid windows, amounts, exposure, posting order and direct refunds are checked',()=>{
  const first=mock('A',[payment('a','BRIDGE','X',300000,80)])
  const link=(ms,amount=120,dest='Y',max=1)=>{
    const tx=payment('b','BRIDGE',dest,ms,amount)
    tx.exposure.maximum_paise=max
    return connect(indexCases([first,mock('B',[tx])])).pairs
  }
  assert.equal(link(301000),1)
  assert.equal(link(301001),0)
  assert.equal(link(900),0)
  assert.equal(link(1200,121),0)
  assert.equal(link(1200,79),0)
  assert.equal(link(1200,100,'PAYER'),0)
  assert.equal(link(1200,100,'Y',0),0)
})

test('renamed downstream postings reused in multiple traces count as context only',()=>{
  const tx=payment('a','BRIDGE','Z',10000)
  const index=indexCases([mock('A',[tx]),mock('B',[{...tx,id:'b'}])])
  assert.equal(connect(index).pairs,0)
  assert.equal(connect(index,{context:true}).pairs,1)
  assert.deepEqual(index.links[0].visits.map(v=>v.repeated),[['a'],['b']])
})

test('payer-only overlap, refunds to the origin, non-exposed rows and case changes cannot join cases',()=>{
  const zero=payment('z','BRIDGE','bridge',9999)
  zero.exposure.maximum_paise=0
  const index=indexCases([mock('A',[zero,payment('a','BRIDGE','PAYER',10000)]),
    mock('B',[payment('b','bridge','PAYER',11000)],'bridge')])
  assert.deepEqual(index.links,[])
  assert.equal(connect(index,{context:true}).pairs,0)
})

test('parallel routes and alternate paths survive removing a single connector',()=>{
  const index={cases:'ABCDE'.split('').map(ref=>({ref})),links:['AB','BC','CA','DE','DE'].map((s,i)=>({
    account:'H'+i,visits:s.split('').map(ref=>({ref,rapid:{}}))
  }))}
  const graph=connect(index)
  assert.equal(graph.pairs,4)
  assert.equal(graph.groups.length,2)
  assert.ok(graph.active.every(item=>item.pairs_lost===0))
  assert.equal(pathBetween(graph,'A','B').length,1)
  assert.equal(pathBetween(connect(index,{excluded:['H0']}),'A','B').length,2)
})

test('a third passive complaint stays outside a rapid pair even at the same account',()=>{
  const index=indexCases([mock('A',[payment('a','BRIDGE','Y',10000)]),
    mock('B',[payment('b','BRIDGE','X',11000)]),mock('C',[],'OTHER')])
  const rows=sample()
  rows[2].analysis.edges=rows[2].analysis.edges.filter(t=>t.sender!=='AX-17')
  const amended=indexCases(rows)
  assert.equal(connect(index).pairs,1)
  assert.equal(connect(amended).groups.length,2)
  assert.equal(connect(amended,{context:true}).groups.length,1)
})

test('report preserves exclusions, transfer evidence and the current path without case storage keys',()=>{
  const index=indexCases(sample())
  const result=connect(index,{context:true,excluded:['MART-22']})
  const report=JSON.parse(JSON.stringify(linkReport(index,result,keys[0],keys[3])))
  assert.equal(report.selected_path.hops.length,2)
  assert.deepEqual(report.excluded,['MART-22'])
  assert.equal(report.links[2].visits[0].incoming[0].amount_paise,12000)
  assert.ok(report.cases.every(c=>!('id' in c)))
  assert.equal(report.rapid_window_ms,300000)
})
