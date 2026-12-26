// The privately hosted preview replays two snapshots exported by the Python engine.
// With FastAPI, every investigation and receipt is processed on the server.
export const preview=document.documentElement.dataset.mode==='preview'
const key=id=>'trace:receipts:'+id

export async function api(path,body) {
  const options=body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }
  const res=await fetch('/api/v1/cases'+path,options)
  if(!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Start the TRACE API to load this case.')
  const data=await res.json()
  if(!res.ok)throw Error(Array.isArray(data.detail)?
    data.detail.map(item=>item.msg).join(' · '):data.detail||'Request failed')
  return data
}

export async function loadCase(id,when){
  if(preview){
    const response=await fetch('media/'+when+'.json')
    if(!response.ok)throw Error('The sample could not be loaded.')
    const record=await response.json()
    record.evidence=JSON.parse(localStorage.getItem(key(record.summary.id))||'[]')
    return record
  }
  if(id)return api('/'+encodeURIComponent(id))
  const cacheKey='trace:demo:'+when
  const cached=sessionStorage.getItem(cacheKey)
  if(cached){
    try{return await api('/'+cached)}catch{sessionStorage.removeItem(cacheKey)}
  }
  const data=await api('/demo?late_credit='+(when==='late'),{})
  sessionStorage.setItem(cacheKey,data.summary.id)
  return data
}

export async function attach(record,input) {
  if(!preview)return api('/'+record.summary.id+'/evidence',input)
  const tx=record.analysis.edges.find(e=>e.id===input.transaction_id)
  const receipts=JSON.parse(localStorage.getItem(key(record.summary.id))||'[]')
  if(receipts.some(item=>item.receipt_id===input.receipt_id))throw Error('Receipt already recorded in this case.')
  const mismatches=[]
  if(input.merchant_id!==tx.recipient)mismatches.push('merchant_id')
  if(input.amount_paise!==tx.amount_paise)mismatches.push('amount_paise')
  if(Math.abs(Date.parse(input.paid_at)-Date.parse(tx.posted_at))>300000)mismatches.push('paid_at')
  const evidence={...input,checked_at:new Date().toISOString(),mismatches}
  localStorage.setItem(key(record.summary.id),JSON.stringify([...receipts,evidence]))
  record.evidence=receipts
  return evidence
}

export async function download(record) {
  const blob=preview?new Blob([JSON.stringify(record,null,2)],{type:'application/json'}):null
  const link=document.createElement('a')
  link.href=preview?URL.createObjectURL(blob):'/api/v1/cases/'+record.summary.id+'/report'
  link.download='trace-'+record.summary.id+'.json'
  link.click()
  if(preview)setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
