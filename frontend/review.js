import { $, all, money, range, time } from './common.js'
import { buildFlow } from './flow.mjs'
import { calculate } from './cases.js'

const form=$('#experiment'), model=$('#model'), fields=form.elements
const details=$('#explanation')
const asIST=stamp=>new Date(Date.parse(stamp)+330*60000).toISOString().slice(0,-1)
const bounds=n=>n?range(n):'Outside trace'
const entry=(key,value)=>{ $(key).textContent=value }
for(const b of all('[data-close]'))b.onclick=()=>b.closest('dialog').close()
function show(title,reason,note){
  entry('#reason-title',title)
  entry('#reason',reason)
  entry('#qualifier',note)
  $('#detail').replaceChildren()
  details.showModal()
}
function table(columns,rows){
  const box=document.createElement('div'), grid=document.createElement('table')
  box.className='table-wrap'
  const header=grid.createTHead().insertRow()
  for(const title of columns){
    const th=document.createElement('th')
    th.textContent=title
    header.append(th)
  }
  const body=grid.createTBody()
  for(const {cells,highlight} of rows){
    const row=body.insertRow()
    if(highlight)row.className='marked'
    for(const value of cells)row.insertCell().textContent=value
  }
  box.append(grid)
  $('#detail').append(box)
}

export function explain(ledger,record,edge){
  if(!ledger)return missing()
  const payment=record.analysis.edges
  const rows=buildFlow(ledger).explain(edge.id)
  const target=rows.find(row=>row.id===edge.id)
  if(target.low!==edge.exposure.minimum_paise||target.high!==edge.exposure.maximum_paise){
    show('Calculation mismatch','The reconstructed history does not match this case.','Reimport the original synthetic ledger before continuing.')
    return
  }
  const title=edge.sender+' → '+edge.recipient+' · '+money(edge.amount_paise)
  const reason=target.low===target.high?
    'Every valid allocation assigns '+money(target.low)+' of disputed funds to this transfer. Other payments may still have different explanations.':
    'The ledger allows both '+money(target.low)+' and '+money(target.high)+' of disputed funds in this payment. Each column follows one possible allocation of the original '+money(record.summary.disputed_paise)+'.'
  show(title,reason,'Read down one column at a time. Amounts show disputed funds passing through each transfer. Adding rows counts the same money repeatedly. Neither example identifies the actual history or proves intent.')
  table(['Time · IST','Transfer','Low example','High example'],rows.map((row,i)=>({
    highlight:edge.id===row.id,
    cells:[time(payment[i].posted_at),payment[i].sender+' → '+payment[i].recipient,money(row.low),money(row.high)]
  })))
}

export function compare(original,record){
  const before=original.analysis, after=record.analysis
  const changes=(a,b,key)=>{
    const ids=new Set([...a,...b].map(x=>x.id))
    return Array.from(ids,id=>{
      const low=bounds(a.find(x=>x.id===id)?.[key]), high=bounds(b.find(x=>x.id===id)?.[key])
      return {cells:[id,low,high],highlight:low!==high}
    })
  }
  const payments=changes(before.edges,after.edges,'exposure')
  const accounts=changes(before.nodes,after.nodes,'retained')
  const n=payments.filter(r=>r.highlight).length
  show('Original vs what-if',n+' of '+payments.length+' transfer ranges changed. Compare the network patterns, transfer ranges and disputed balances below.',
    'Outside trace means the disputed credit could not have reached that payment or account in time. Download the edited ledger to rerun it later. Your original case and receipts are unchanged.')
  if(before.network&&after.network){
    const labels={relay:'Coordinated relays',cycle:'Circular transfers',fan_in:'Collection',fan_out:'Distribution'}
    const describe=patterns=>patterns.map(p=>p.score+' / 100').join(', ')||'None'
    const rows=[]
    for(const [kind,title] of Object.entries(labels)){
      const original=before.network.patterns.filter(p=>p.kind===kind)
      const revised=after.network.patterns.filter(p=>p.kind===kind)
      if(original.length||revised.length)rows.push({cells:[title,describe(original),describe(revised)],
        highlight:JSON.stringify(original)!==JSON.stringify(revised)})
    }
    if(rows.length)table(['Network scores','Original','What-if'],rows)
  }
  table(['Transfer','Original','What-if'],payments)
  table(['Account at close','Original','What-if'],accounts)
}

function missing(){
  show('Original ledger needed','A saved snapshot omits unrelated transaction history. Reimport the original synthetic ledger to recalculate or explain it.','Use Cases → Import ledger.')
  const button=document.createElement('button')
  button.className='pill';button.textContent='Import ledger'
  button.onclick=()=>{details.close();$('#library').click();$('#upload').click()}
  $('#detail').append(button)
}
const paise=input=>{
  const n=Math.round(input.valueAsNumber*100)
  if(!Number.isSafeInteger(n)||n<1)throw Error('Enter a positive amount in rupees and paise.')
  return n
}
export function edit(ledger,record,apply,defaultID){
  if(!ledger)return missing()
  const {transactions,source_id}=ledger
  const txById=new Map(transactions.map(tx=>[tx.id,tx]))
  const linked=new Set(record.analysis.nodes.map(n=>n.id))
  const ids=new Set(record.analysis.edges.map(e=>e.id))
  for(const tx of transactions)if(linked.has(tx.sender)||linked.has(tx.recipient))ids.add(tx.id)
  fields.transfer.replaceChildren()
  for(const key of ids){
    const tx=txById.get(key)
    fields.transfer.add(new Option(tx.id+' · '+tx.sender+' → '+tx.recipient+' · '+money(tx.amount_paise),key))
  }
  fields.transfer.value=defaultID||source_id
  fields.dispute.value=(ledger.disputed_paise/100).toFixed(2)
  const source=txById.get(source_id)
  const shift=$('#shift')
  const delay=$('#delay')
  delay.hidden=source_id!=='CREDIT'||!ids.has('RETURN')||!ids.has('LEG_2')
  delay.onclick=()=>{
    fields.transfer.value='RETURN'
    sync()
    fields.at.value=asIST(new Date(Date.parse(txById.get('RETURN').posted_at)+35*60000).toISOString())
  }
  shift.hidden=source_id!=='DISPUTE'||!txById.has('CHAI')||!txById.has('SALE')
  const later=time(source.posted_at)!=='10:03'
  shift.textContent='Move credit to '+(later?'10:03':'10:01')
  const error=value=>entry('#experiment-error',value)
  function sync(){
    const tx=txById.get(fields.transfer.value)
    fields.rupees.value=(tx.amount_paise/100).toFixed(2)
    fields.at.value=asIST(tx.posted_at)
    error('')
  }
  fields.transfer.onchange=sync
  shift.onclick=()=>{
    fields.transfer.value=source_id
    sync()
    fields.at.value=asIST(source.posted_at).slice(0,11)+(later?'10:03':'10:01')
  }
  $('#partial').onclick=()=>fields.dispute.value=(Math.max(1,Math.floor(ledger.disputed_paise/2))/100).toFixed(2)
  sync()
  model.showModal()
  const submit=form.onsubmit=async e=>{
    e.preventDefault()
    const run=$('#run')
    try{
      error('')
      const from=txById.get(fields.transfer.value)
      const posted_at=fields.at.value+'+05:30', amount_paise=paise(fields.rupees), disputed_paise=paise(fields.dispute)
      const timeChanged=Date.parse(posted_at)!==Date.parse(from.posted_at)
      const edits=[]
      if(timeChanged)edits.push(from.id+' · '+fields.at.value.replace('T',' ')+' IST')
      if(amount_paise!==from.amount_paise)edits.push(from.id+' · '+money(amount_paise))
      if(disputed_paise!==ledger.disputed_paise)edits.push('Dispute · '+money(disputed_paise))
      if(!edits.length)throw Error('Change the payment time, amount or disputed amount first.')
      const to={...from,posted_at:timeChanged?posted_at:from.posted_at,amount_paise}
      const modified=transactions.map(tx=>tx===from?to:tx).sort((a,b)=>Date.parse(a.posted_at)-Date.parse(b.posted_at))
      const revised={...ledger,transactions:modified,disputed_paise}
      run.disabled=true;run.textContent='Calculating…'
      const result=await calculate(revised)
      if(!model.open||form.onsubmit!==submit)return
      model.close()
      apply(revised,result,{transfer:from.id,before:from,after:to,disputed_paise,label:edits.join(' · ')})
    }catch(err){error(err.message)}
    finally{run.disabled=false;run.textContent='Recalculate'}
  }
}
