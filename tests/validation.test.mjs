import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {evaluate,output} from './benchmark.mjs'
import {families,example,metrics,rapidRule,size,perFamily} from '../frontend/validation-data.mjs'

test('all frozen benchmark results reproduce from the hosted engine',()=>{
  const {rows,report}=evaluate()
  assert.deepEqual(report,JSON.parse(readFileSync(output)))
  assert.equal(rows.length,size)
  assert.equal(new Set(rows.map(r=>r.id)).size,size)
  for(const scenario of report.scenarios)assert.equal(scenario.cases,perFamily)
  for(const key of ['trace','rapid','rules']){
    const m=report[key]
    assert.equal(m.tp+m.fp+m.tn+m.fn,size)
    assert.equal(m.tp+m.fn,perFamily*families.filter(f=>f.positive).length)
    assert.equal(m.tp,report.scenarios.filter(f=>f.positive).reduce((n,f)=>n+f[key],0))
    assert.equal(m.fp,report.scenarios.filter(f=>!f.positive).reduce((n,f)=>n+f[key],0))
  }
  for(const row of rows){
    assert.equal(row.trace,row.score!==null&&row.score>=report.threshold)
    if(row.shopTrace)assert.ok(row.shopRules&&row.trace)
  }
  const m=report.merchants
  assert.equal(m.typical+m.review+m.insufficient_history+m.insufficient_peers,size)
})

test('precision, recall, F1 and false positive rate have different denominators',()=>{
  const rows=[[1,1],[1,1],[1,0],[1,0],[0,1],[0,0],[0,0],[0,0],[0,0]]
  const result=metrics(rows.map(([positive,flag])=>({positive,flag})),'flag')
  assert.deepEqual(result,{tp:2,fn:2,fp:1,tn:4,precision:2/3,recall:1/2,f1:4/7,fpr:1/5})
  assert.deepEqual(metrics([],'flag'),{tp:0,fn:0,fp:0,tn:0,precision:null,recall:null,f1:null,fpr:null})
})

test('the simple rule uses two distinct forwarders, inclusive times and exact amounts',()=>{
  const tx=(sender,recipient,amount_paise,t)=>({sender,recipient,amount_paise,posted_at:new Date(t).toISOString()})
  const a=[tx('origin','A',100,0),tx('A','B',80,180000)]
  assert.equal(rapidRule([...a,tx('B','C',96,360000)]),true)
  assert.equal(rapidRule([...a,tx('B','C',97,360000)]),false)
  assert.equal(rapidRule([...a,tx('B','C',96,360001)]),false)
  assert.equal(rapidRule([...a,tx('B','C',96,180000)]),false)
  assert.equal(rapidRule([...a,tx('X','A',100,180001),tx('A','Y',100,180002)]),false)
})

test('replay IDs are bounded and labels stay outside the submitted ledger',()=>{
  for(const id of [-1,0,1.1,size+1,NaN])assert.throws(()=>example(id),RangeError)
  const {ledger}=example(2)
  assert.deepEqual(ledger,example(2).ledger)
  assert.deepEqual(Object.keys(ledger).sort(),['disputed_paise','opening_balances_paise','source_id','title','transactions'])
  assert.equal(ledger.title,'Synthetic ledger 2')
})
