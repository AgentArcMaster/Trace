// One process per test batch, called by the Python reference test.
import {readFileSync} from 'node:fs'
import {buildFlow} from '../frontend/flow.mjs'
import {analyse} from '../hosted/analyse.mjs'

const ledgers=JSON.parse(readFileSync(0,'utf8'))
const results=ledgers.map(ledger=>{
  const {analysis}=analyse(ledger)
  const graph=buildFlow(ledger)
  const histories=analysis.edges.map(edge=>graph.explain(edge.id))
  return {analysis,histories}
})
console.log(JSON.stringify(results))
