import { $, all, money, range, time, icon } from './common.js'
import { drawGraph } from './graph.js'
import { api, loadCase, preview, attach, download } from './cases.js'

const params=new URLSearchParams(location.search)
const when=params.get('demo')==='late'?'late':'early'
const id=params.get('case')
const progress=$('#progress'), network=$('#network'), picker=$('#picker')
const form=$('#evidence'), fields=form.elements
const features={
  rapid_outflow_share:'Forwarded within 5 min',
  outflow_share:'Outflow share',
  largest_payer_share:'Largest payer share',
  payees_per_receipt:'Payees per receipt'
}
const statuses={review:'Review',typical:'Typical',insufficient_history:'Limited history',insufficient_peers:'Too few peers'}
const labels={merchant_id:'recipient',amount_paise:'amount',paid_at:'payment time'}
const views=all('[data-view]').map(b=>b.dataset.view)
const panel=views.includes(params.get('panel'))?params.get('panel'):'graph'
let record, edges, nodes, selected, timer, view
const node=id=>nodes.find(a=>a.id===id)
const status=a=>a.behaviour?statuses[a.behaviour.status]:'Source account'
const text=(selector,value)=>$(selector).textContent=value

function stop(){
  clearInterval(timer)
  timer=null
  $('#replay').innerHTML=icon('play')+' Replay'
}
function switchView(next){
  stop()
  view=next
  all('[data-view]').forEach(b=>{
    if(b.dataset.view===next)b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  })
  all('.panel').forEach(p=>p.hidden=p.id!==next)
  if(next==='graph')renderGraph()
  if(next==='activity')renderProfiles()
  const url=new URL(location.href)
  url.searchParams.set('panel',next)
  history.replaceState(null,'',url)
}
function choose(key,keyboard=false){
  stop()
  selected=key
  renderGraph()
  if(keyboard)$('#network .selected').focus({preventScroll:true})
}
function renderGraph(){
  const slice=edges.slice(0,+progress.value)
  const latest=slice.at(-1)
  text('#count',slice.length+' / '+edges.length)
  text('#asof',time(latest.posted_at)+' IST · Amounts received')
  drawGraph(network,slice,selected,choose)
  const account=node(selected)
  const related=slice.filter(e=>e.sender===selected||e.recipient===selected)
  const info=$('#selected')
  info.replaceChildren()
  function line(type,cls,value){
    const el=document.createElement(type)
    el.className=cls
    el.textContent=value
    info.append(el)
    return el
  }
  line('div','eyebrow','Selected account')
  line('h2','',selected)
  line('div','eyebrow','Disputed funds at ledger close')
  line('div','stat',range(account.retained))
  for(const [label,value] of [['Closing balance',money(account.closing_balance_paise)],['Behaviour',status(account)]]){
    const row=line('div','pair','')
    row.innerHTML='<span></span><b></b>'
    row.firstChild.textContent=label
    row.lastChild.textContent=value
  }
  line('button','link','Inspect behaviour').onclick=()=>switchView('activity')
  line('hr','','')
  line('div','eyebrow','Connected transfers · '+related.length)
  for(const edge of related){
    const incoming=edge.recipient===selected
    const btn=line('button','connection','')
    const peer=incoming?edge.sender:edge.recipient
    btn.textContent=(incoming?'From ':'To ')+peer
    const amount=document.createElement('span')
    amount.textContent=money(edge.amount_paise)
    btn.append(amount)
    btn.onclick=()=>choose(peer)
  }
  const received=related.filter(e=>e.recipient===selected)
  if(received.length)line('button','link','Check a receipt').onclick=()=>openReceipt(received.at(-1))
}
function advance(){
  selected=edges[+progress.value-1].recipient
  renderGraph()
  if(+progress.value===edges.length)stop()
}
progress.oninput=()=>{stop();advance()}
$('#replay').onclick=()=>{
  if(timer)return stop()
  if(+progress.value===edges.length){progress.value=1;advance()}
  if(edges.length===1)return
  $('#replay').innerHTML=icon('pause')+' Pause'
  timer=setInterval(()=>{progress.stepUp();advance()},1200)
}
const resize=new ResizeObserver(()=>{if(view==='graph')renderGraph()})
resize.observe($('.viewport'))

function renderTable(){
  $('tbody').replaceChildren()
  for(const e of edges){
    const row=$('tbody').insertRow()
    for(const val of [time(e.posted_at),e.id,e.sender,e.recipient,money(e.amount_paise),range(e.exposure)])
      row.insertCell().textContent=val
    const button=document.createElement('button')
    button.textContent='Check receipt'
    button.className='link'
    button.onclick=()=>openReceipt(e)
    row.insertCell().append(button)
  }
}
function renderProfiles(){
  text('#peer-count',record.analysis.peers+' eligible peers · Isolation Forest')
  $('#profiles').replaceChildren()
  for(const a of nodes){
    const b=document.createElement('button')
    b.setAttribute('aria-pressed',String(selected===a.id))
    b.textContent=a.id
    const sub=document.createElement('span')
    sub.textContent=status(a)
    b.append(sub)
    b.onclick=()=>{
      selected=a.id
      all('#profiles button').forEach(el=>el.setAttribute('aria-pressed',String(el===b)))
      progress.value=edges.length
      comparison()
    }
    $('#profiles').append(b)
  }
  comparison()
}
function comparison(){
  const a=node(selected), b=a.behaviour
  const detail=$('#comparison')
  detail.innerHTML='<h3></h3><p></p>'
  detail.firstChild.textContent=a.id+' · '+status(a)
  if(b?.anomaly_percentile==null){
    detail.lastChild.textContent=!b?'The source sender received no traced payment.':
      b.status==='insufficient_peers'?'At least 32 eligible peers are needed for comparison.':
      'This account has '+b.receipts+' incoming payment'+(b.receipts===1?'':'s')+'. At least five are needed for comparison.'
    return
  }
  detail.lastChild.textContent='The account scored as more unusual than '+b.anomaly_percentile.toFixed(1)+'% of peers. Its history contains '+b.receipts+' incoming payments.'
  const table=document.createElement('div')
  table.className='comparisons'
  table.innerHTML='<div class="pair"><span>Measure</span><span>Account</span><span>Median</span></div>'
  for(const c of b.comparisons){
    const format=n=>c.feature==='payees_per_receipt'?n.toFixed(2):(n*100).toFixed(1)+'%'
    const row=document.createElement('div')
    row.className='pair'
    for(const item of [features[c.feature],format(c.observed),format(c.peer_median)]){
      const cell=document.createElement('b')
      cell.textContent=item
      row.append(cell)
    }
    table.append(row)
  }
  detail.append(table)
}
function openReceipt(edge){
  form.reset()
  fields.transaction_id.value=edge.id
  text('#feedback','')
  switchView('receipt')
}
function renderReceipts(){
  $('#history').replaceChildren()
  for(const check of [...record.evidence].reverse()){
    const item=document.createElement('article')
    item.textContent=check.receipt_id+' · '+check.transaction_id+' · '+money(check.amount_paise)
    const result=document.createElement('p')
    result.textContent=check.mismatches.length?'Check '+check.mismatches.map(v=>labels[v]).join(', '):'All three fields match'
    item.append(result)
    $('#history').append(item)
  }
  if(!record.evidence.length)text('#history','No receipts checked yet.')
}
$('#fill').onclick=()=>{
  const tx=edges.find(t=>t.id===fields.transaction_id.value)
  fields.receipt_id.value='SAMPLE-'+(record.evidence.length+1)
  fields.merchant_id.value=tx.recipient
  fields.amount.value=(tx.amount_paise/100).toFixed(2)
  fields.paid_at.value=new Date(Date.parse(tx.posted_at)+330*60000).toISOString().slice(0,19)
  text('#feedback','Sample fields copied from this synthetic transfer. Edit any field to test a mismatch.')
}
fields.transaction_id.onchange=()=>openReceipt(edges.find(t=>t.id===fields.transaction_id.value))
form.onsubmit=async e=>{
  e.preventDefault()
  const submit=$('#evidence [type=submit]')
  submit.disabled=true
  try{
    const check=await attach(record,{
      transaction_id:fields.transaction_id.value,receipt_id:fields.receipt_id.value,
      merchant_id:fields.merchant_id.value,amount_paise:Math.round(fields.amount.valueAsNumber*100),
      paid_at:fields.paid_at.value+'+05:30'
    })
    record.evidence.push(check)
    renderReceipts()
    $('#feedback').className=''
    text('#feedback','Saved '+check.receipt_id+'. '+$('#history p').textContent+'.')
    fields.receipt_id.value=''
  }catch(err){
    $('#feedback').className='failure'
    text('#feedback',err.message)
  }finally{submit.disabled=false}
}

let offset=0
async function list(){
  $('#more').disabled=true
  try{
    const rows=await api('?offset='+offset+'&limit=20')
    if(!rows.length && !offset)text('#saved','No saved investigations.')
    for(const s of rows){
      const link=document.createElement('a')
      link.href='?case='+encodeURIComponent(s.id)
      link.className='saved'
      link.textContent=s.title
      const sub=document.createElement('span')
      sub.textContent=money(s.disputed_paise)+' · '+s.transfers+' transfers · '+new Date(s.created_at).toLocaleString('en-IN')
      link.append(sub)
      $('#saved').append(link)
    }
    offset+=rows.length
    $('#more').hidden=rows.length<20
  }catch(err){text('#saved',err.message)}
  finally{$('#more').disabled=false}
}
$('#server-tools').hidden=preview
$('#sample-note').hidden=!preview
$('#library').onclick=()=>{
  stop()
  picker.showModal()
  if(!preview){offset=0;$('#saved').replaceChildren();list()}
}
$('#more').onclick=list
$('#dismiss').onclick=()=>picker.close()
$('#upload').onclick=()=>$('#file').click()
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  $('#upload').disabled=true
  try{
    text('#import-message','Analysing ledger…')
    if(file.size>50000000)throw Error('Choose a JSON ledger under 50 MB.')
    const data=await api('',JSON.parse(await file.text()))
    location.href='?case='+encodeURIComponent(data.summary.id)
  } catch(err){text('#import-message',err.message)}
  finally{e.target.value='';$('#upload').disabled=false}
}

async function init(){
  if(id && !/^[a-f0-9]{32}$/.test(id))throw Error('Unknown case ID. Choose a case from the Cases menu.')
  record=await loadCase(id,when)
  ;({edges,nodes}=record.analysis)
  const {summary:s}=record
  text('h1',s.title)
  text('#summary',money(s.disputed_paise)+' disputed · '+s.accounts+' accounts · '+s.transfers+' transfers')
  text('#storage',preview?'Saved in this browser':'Saved in the local case file')
  text('#context',preview?'Synthetic preview · Two saved analyses · Receipt checks stay in this browser':'Synthetic ledger · Local API · Human review required')
  $('#scenario').hidden=!!id
  for(const btn of all('[data-when]')){
    btn.setAttribute('aria-pressed',String(btn.dataset.when===when))
    btn.onclick=()=>{if(btn.dataset.when!==when)location.href='?demo='+btn.dataset.when+'&panel='+view}
  }
  for(const b of all('[data-view]'))b.onclick=()=>switchView(b.dataset.view)
  progress.max=edges.length
  progress.value=edges.length
  selected=panel==='activity'?(nodes.find(n=>n.behaviour?.status==='review')?.id||edges.at(-1).recipient):edges.at(-1).recipient
  for(const edge of edges){
    fields.transaction_id.add(new Option(edge.id+' · '+edge.recipient+' · '+money(edge.amount_paise),edge.id))
  }
  fields.transaction_id.value=edges.at(-1).id
  $('#fill').hidden=!!id
  $('#export').disabled=false
  $('#export').onclick=()=>download(record)
  $('#case').hidden=false
  renderTable()
  renderReceipts()
  switchView(panel)
}
init().catch(err=>{
  $('#error').hidden=false
  text('#error',err.message)
}).finally(()=>$('#loading').hidden=true)
