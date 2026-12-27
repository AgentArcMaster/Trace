// Local snapshots use SQLite. The private Worker is stateless, so only its
// case summaries, trace results and receipt checks are saved in this browser.
export const hosted=document.documentElement.dataset.mode==='hosted'
const prefix='trace:v3:case:'
const key=id=>prefix+id

async function request(path,body,method='GET'){
  const options=body===undefined?{method}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }
  const response=await fetch('/api/v1/'+path,options)
  if(response.status===204)return
  if(!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Could not reach the TRACE analysis service. Reload the workspace.')
  const data=await response.json()
  if(!response.ok)throw Error(Array.isArray(data.detail)?
    data.detail.map(item=>item.msg).join(' · '):data.detail||'Analysis failed.')
  return data
}

function save(record){
  try{localStorage.setItem(key(record.summary.id),JSON.stringify(record))}
  catch{throw Error('Browser storage unavailable or full. Export existing cases before clearing space.')}
  return record
}

export const calculate=ledger=>request('analyse',ledger)
export async function create(ledger){
  if(hosted)return save(await calculate(ledger))
  return request('cases',ledger)
}
function validateID(id){
  if(!/^[a-f0-9]{32}$/.test(id))throw Error('Invalid saved case ID.')
}
export async function removeCase(id){
  validateID(id)
  if(hosted)localStorage.removeItem(key(id))
  else await request('cases/'+id,undefined,'DELETE')
}

export async function snapshot(id){
  validateID(id)
  if(!hosted)return request('cases/'+id)
  const row=localStorage.getItem(key(id))
  if(!row)throw Error('Case unavailable in this browser. Choose another case.')
  return JSON.parse(row)
}

export async function listCases(offset){
  if(!hosted)return request('cases?offset='+offset+'&limit=20')
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
    .map(k=>JSON.parse(localStorage.getItem(k)).summary)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(offset,offset+20)
}

export const demoPath=name=>['relay','payroll'].includes(name)?'demo?example='+name:'demo?late_credit='+(name==='late')

// Demo ledgers can be reconstructed. Never write a raw upload to storage.
export async function loadCase(id,when){
  const demoKey=timing=>'trace:demo:v4:'+(hosted?'host:':'local:')+timing
  if(id){
    const record=await snapshot(id)
    const source=['early','late','relay','payroll'].find(t=>sessionStorage.getItem(demoKey(t))===id)
    return {record,ledger:source?await request(demoPath(source)):null}
  }
  const ledger=await request(demoPath(when))
  const cached=sessionStorage.getItem(demoKey(when))
  if(cached){
    try{return {record:await snapshot(cached),ledger}}catch{sessionStorage.removeItem(demoKey(when))}
  }
  const record=await create(ledger)
  sessionStorage.setItem(demoKey(when),record.summary.id)
  return {record,ledger}
}

export async function attach(record,input) {
  if(!hosted)return request('cases/'+record.summary.id+'/evidence',input)
  const tx=record.analysis.edges.find(e=>e.id===input.transaction_id)
  const receipts=(await snapshot(record.summary.id)).evidence
  if(receipts.some(item=>item.receipt_id===input.receipt_id))throw Error('Receipt already recorded in this case.')
  const mismatches=[]
  if(input.merchant_id!==tx.recipient)mismatches.push('merchant_id')
  if(input.amount_paise!==tx.amount_paise)mismatches.push('amount_paise')
  if(Math.abs(Date.parse(input.paid_at)-Date.parse(tx.posted_at))>300000)mismatches.push('paid_at')
  const evidence={...input,checked_at:new Date().toISOString(),mismatches}
  save({...record,evidence:[...receipts,evidence]})
  record.evidence=receipts
  return evidence
}

export async function exportCases(ids){
  const cases=[]
  for(const id of ids)cases.push(await snapshot(id))
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(cases,null,2)],{type:'application/json'}))
  link.download='trace-saved-cases.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}

export function download(record,scenario) {
  const local=hosted||!!scenario
  const link=document.createElement('a')
  if(local){
    const report=scenario?{...record,simulation:scenario}:record
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  }else link.href='/api/v1/cases/'+record.summary.id+'/report'
  link.download='trace-'+(scenario?'what-if-':'')+record.summary.id+'.json'
  link.click()
  if(local)setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
