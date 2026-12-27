import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {analyse} from '../hosted/analyse.mjs'
import {families,example,metrics,decisions,seed,size} from '../frontend/validation-data.mjs'

export const output=new URL('../frontend/validation.json',import.meta.url)

export function evaluate(){
  const rows=[]
  const splitCheck={cases:0,withShop:0,withoutShop:0}
  let model,threshold
  for(let id=1;id<=size;id++){
    const {family,shop,ledger}=example(id)
    const {analysis}=analyse(ledger)
    ;({model,threshold}=analysis.network)
    const sale=analysis.edges.find(e=>e.recipient===shop)
    if(!sale?.exposure.maximum_paise)throw Error('Missing exposed shop in case '+id)
    const outcome=decisions(analysis,shop)
    rows.push({id,family:family.key,positive:family.positive,postings:ledger.transactions.length,...outcome})
    // Exploratory paired check. Keep the source credit, balances and prior
    // relationships intact. These copies never enter the confusion matrix.
    if(family.key==='split'){
      const transactions=ledger.transactions.filter(t=>t.id!==sale.id)
      const revised=analyse({...ledger,transactions}).analysis
      splitCheck.cases++
      if(outcome.trace)splitCheck.withShop++
      if(revised.network.patterns.some(p=>p.priority==='review'))splitCheck.withoutShop++
    }
  }
  const count=(data,key)=>data.filter(r=>r[key]).length
  const merchants={rules:count(rows,'shopRules'),trace:count(rows,'shopTrace')}
  for(const key of ['review','typical','insufficient_history','insufficient_peers']){
    merchants[key]=rows.filter(row=>row.behaviour===key).length
  }
  const scenarios=families.map(f=>{
    const cases=rows.filter(r=>r.family===f.key)
    return {...f,cases:cases.length,rules:count(cases,'rules'),rapid:count(cases,'rapid'),trace:count(cases,'trace')}
  })
  const examples=[]
  for(const [label,select] of [
    ['Coordinated case flagged',r=>r.positive&&r.trace],
    ['Ordinary case flagged',r=>!r.positive&&r.trace],
    ['Coordinated case missed',r=>r.positive&&!r.trace],
    ['Ordinary case filtered out',r=>!r.positive&&r.rules&&!r.trace],
    ['Shop in a review pattern',r=>r.shopTrace],
    ['Shop outside review patterns',r=>r.shopRules&&!r.shopTrace]
  ]){
    const row=rows.find(r=>select(r)&&!examples.some(e=>e.id===r.id))||rows.find(select)
    if(row)examples.push({label,...row})
  }
  const report={model,threshold,seed,cases:rows.length,
    postings:rows.reduce((total,r)=>total+r.postings,0),
    rules:metrics(rows,'rules'),rapid:metrics(rows,'rapid'),trace:metrics(rows,'trace'),merchants,scenarios,splitCheck,examples}
  return {rows,report}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const arg=process.argv[2]
  if(arg==='--case'){
    console.log(JSON.stringify(example(Number(process.argv[3])).ledger))
  }else{
    const {rows,report}=evaluate()
    if(arg==='--write')writeFileSync(output,JSON.stringify(report,null,2)+'\n')
    if(arg==='--csv'){
      console.log(Object.keys(rows[0]).join(','))
      for(const row of rows)console.log(Object.values(row).join(','))
    }else console.log(JSON.stringify(report,null,2))
  }
}
