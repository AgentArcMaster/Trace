import { $, all, money, range, time, icon } from './common.js'
import { drawGraph, resetMap } from './graph.js'
import { edit, compare, explain } from "./review.js"
import { create, removeCase, exportCases, listCases, loadCase, hosted, attach, download, demoPath, calculate } from './cases.js'
import { showPatterns } from './patterns.js'
import {mountIris} from './iris/ui.js'

const params=new URLSearchParams(location.search)
const when=['late','relay','payroll'].includes(params.get('demo'))?params.get('demo'):'early'
const networkDemo=['relay','payroll'].includes(when)
let id=params.get('case')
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
const panel=views.includes(params.get('panel'))?params.get('panel'):networkDemo?'patterns':'graph'
let patternIndex=0
let ledger,original,source,scenario
let record, edges, nodes, selected, timer, view
const node=id=>nodes.find(a=>a.id===id)
const status=a=>a.behaviour?statuses[a.behaviour.status]:'Source account'
const text=(selector,value)=>$(selector).textContent=value
const iris=mountIris(()=>({mode:'case',record,ledger,scenario,selected,calculate}),ref=>{
  stop()
  if(ref.type==='edit')return simulate(ref.id)
  if(ref.type==='explain')return explain(ledger,record,edges.find(e=>e.id===ref.id))
  if(ref.type==='pattern'){
    patternIndex=ref.id
    switchView('patterns')
  }else if(ref.type==='receipts'){
    switchView('receipt')
    const item=all('#history article').find(row=>row.dataset.receipt===ref.id)
    if(item){
      item.scrollIntoView({block:'center'})
      item.tabIndex=-1
      item.focus({preventScroll:true})
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)item.animate([{backgroundColor:'#405798'},{}],{duration:2000})
      return
    }
  }else if(ref.type==='tx'){
    switchView('ledger')
    const row=$('#ledger tbody').rows[edges.findIndex(e=>e.id===ref.id)]
    row.scrollIntoView({block:'center',inline:'nearest'})
    row.tabIndex=-1
    row.focus({preventScroll:true})
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)row.animate([{backgroundColor:'#405798'},{}],{duration:2000})
    return
  }else{
    progress.value=edges.length
    selected=ref.id
    resetMap()
    switchView(ref.type==='profile'?'activity':'graph')
    if(view==='graph')choose(selected)
  }
  $('#'+view).scrollIntoView({block:'nearest'})
})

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
  if(next==='patterns')showPatterns(record.analysis,patternIndex,{
    select:index=>{patternIndex=index},
    account:key=>{
      progress.value=edges.length
      selected=key
      resetMap()
      switchView('graph')
    },
    explain:edge=>explain(ledger,record,edge),
    edit:key=>simulate(key)
  })
  const url=new URL(location.href)
  url.searchParams.set('panel',next)
  history.replaceState(null,'',url)
}
function choose(key,keyboard=false){
  stop()
  selected=key
  renderGraph(true)
  if(keyboard)$('#network .selected').focus({preventScroll:true})
}
function renderGraph(reveal=false){
  const slice=edges.slice(0,+progress.value)
  const latest=slice.at(-1)
  text('#count',slice.length+' / '+edges.length)
  text('#asof',time(latest.posted_at)+' IST')
  $('#prev').disabled=slice.length===1
  $('#next').disabled=slice.length===edges.length
  $('#replay').disabled=edges.length<2
  drawGraph({edges:slice,selected,choose,nodes,dispute:record.summary.disputed_paise,reveal})
  const account=node(selected)
  text('.map-note .jump',selected+' ↓')
  const related=slice.filter(e=>e.sender===selected||e.recipient===selected)
  const info=$('#selected')
  info.scrollTop=0
  info.replaceChildren()
  function line(type,cls,value){
    const el=document.createElement(type)
    el.className=cls
    el.textContent=value
    info.append(el)
    return el
  }
  line('div','eyebrow','Account details')
  const back=line('a','jump','↑ Flow map')
  back.href='#graph'
  line('h2','',selected)
  line('div','eyebrow','Disputed funds at ledger close')
  line('div','stat',range(account.retained))
  for(const [label,value] of [['Closing balance',money(account.closing_balance_paise)],['Behaviour',status(account)]]){
    const row=line('div','pair','')
    row.innerHTML='<span></span><b></b>'
    row.firstChild.textContent=label
    row.lastChild.textContent=value
  }
  const b=account.behaviour
  if(b?.anomaly_percentile!=null)
    line('div','insight','More unusual than '+b.anomaly_percentile.toFixed(1)+'% of peers.')
  const evidence=record.evidence.filter(item=>related.some(e=>e.id===item.transaction_id))
  if(evidence.length){
    const problems=evidence.filter(item=>item.mismatches.length).length
    line('button','link',evidence.length+' receipt checks · '+problems+' mismatches').onclick=()=>switchView('receipt')
  }
  line('button','link','Inspect behaviour').onclick=()=>switchView('activity')
  const linked=(record.analysis.network?.patterns||[]).map((p,i)=>({p,i}))
    .filter(({p})=>p.accounts.includes(selected)&&p.transfer_ids.every(id=>slice.some(tx=>tx.id===id)))
  if(linked.length)line('button','link','Network patterns · '+linked.length).onclick=()=>{
    patternIndex=linked[0].i
    switchView('patterns')
  }
  line('hr','','')
  line('div','eyebrow','Connected transfers · '+related.length)
  for(const edge of [...related].reverse()){
    const incoming=edge.recipient===selected
    const peer=incoming?edge.sender:edge.recipient
    const btn=line('button','connection',(incoming?'From ':'To ')+peer)
    const amount=document.createElement('span')
    amount.textContent=money(edge.amount_paise)
    btn.append(amount)
    btn.onclick=()=>choose(peer)
    line('div','detail-info',time(edge.posted_at)+' IST · '+range(edge.exposure)+' disputed')
    const controls=line('div','transfer-actions','')
    function action(name,fn){
      const btn=document.createElement('button')
      btn.textContent=name;btn.onclick=fn;controls.append(btn)
    }
    action('Explain range',()=>{stop();explain(ledger,record,edge)})
    action('Edit',()=>simulate(edge.id))
    if(!scenario)action('Receipt',()=>openReceipt(edge))
  }
}
function advance(){
  selected=edges[+progress.value-1].recipient
  renderGraph(true)
  if(+progress.value===edges.length)stop()
}
$('#prev').onclick=()=>{stop();progress.stepDown();advance()}
$('#next').onclick=()=>{stop();progress.stepUp();advance()}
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
  const body=$('#ledger tbody')
  body.replaceChildren()
  for(const e of edges){
    const row=body.insertRow()
    for(const val of [time(e.posted_at),e.id,e.sender,e.recipient,money(e.amount_paise),range(e.exposure)])
      row.insertCell().textContent=val
    const cell=row.insertCell()
    function action(name,fn){
      const button=document.createElement('button')
      button.textContent=name
      button.className='link'
      button.onclick=fn
      cell.append(button)
    }
    action('Explain',()=>explain(ledger,record,e))
    action('What if?',()=>simulate(e.id))
    if(!scenario)action('Check receipt',()=>openReceipt(e))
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
    item.dataset.receipt=check.receipt_id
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
    iris(check)
    renderReceipts()
    $('#feedback').className=''
    text('#feedback','Saved '+check.receipt_id+'. '+$('#history p').textContent+'.')
    fields.receipt_id.value=''
  }catch(err){
    $('#feedback').className='failure'
    text('#feedback',err.message)
  }finally{submit.disabled=false}
}

let offset=0, listVersion=0
const checkedCases=()=>all('#saved input:checked')
function updateActions(){
  const count=checkedCases().length
  $('#batch-export').disabled=!count
  $('#delete-case').disabled=count!==1
}
function manage(open){
  $('#manage').setAttribute('aria-expanded',String(open))
  $('#case-actions').hidden=!open
  for(const box of all('#saved input')){
    box.hidden=!open
    box.checked=false
  }
  text('#case-message','')
  updateActions()
}
$('#manage').onclick=()=>manage($('#case-actions').hidden)
$('#saved').onchange=updateActions
async function manageSelected(remove){
  const boxes=checkedCases()
  if(!boxes.length||remove&&boxes.length!==1)return
  const first=boxes[0]
  const current=first.value===original?.summary.id
  if(remove&&!confirm('Delete “'+first.dataset.title+'” and all its receipt checks?'+
    (current&&scenario?' Your unsaved scenario will close.':'')+' This cannot be undone.'))return
  const actions=$('#case-actions')
  if(actions.inert)return
  actions.inert=true
  text('#case-message',remove?'Deleting case…':'Preparing export…')
  try{
    if(remove){
      await removeCase(first.value)
      if(current){
        location.replace('?library=1')
        return
      }
      offset=0
      $('#saved').replaceChildren()
      await list()
      text('#case-message','Case and receipt checks deleted.')
    }else{
      await exportCases(boxes.map(box=>box.value))
      text('#case-message','Exported '+boxes.length+' case snapshots with receipt checks.')
    }
  }catch(err){text('#case-message',err.message)}
  finally{actions.inert=false;updateActions()}
}
$('#batch-export').onclick=()=>manageSelected(false)
$('#delete-case').onclick=()=>manageSelected(true)
async function list(){
  $('#more').disabled=true
  const version=++listVersion
  try{
    const rows=await listCases(offset)
    if(version!==listVersion)return
    if(!rows.length && !offset)text('#saved','No saved investigations.')
    for(const s of rows){
      const link=document.createElement('a')
      link.href='?case='+encodeURIComponent(s.id)
      link.className='saved'
      link.textContent=s.title
      const sub=document.createElement('span')
      sub.textContent=money(s.disputed_paise)+' · '+s.transfers+' transfers · '+new Date(s.created_at).toLocaleString('en-IN')
      link.append(sub)
      const row=document.createElement('div'), box=document.createElement('input')
      row.className='case-row'
      box.type='checkbox'
      box.value=s.id
      box.dataset.title=s.title
      box.hidden=$('#case-actions').hidden
      box.setAttribute('aria-label','Select '+s.title+' · '+new Date(s.created_at).toLocaleString('en-IN'))
      row.append(box,link)
      $('#saved').append(row)
    }
    offset+=rows.length
    $('#more').hidden=rows.length<20
  }catch(err){if(version===listVersion)text('#saved',err.message)}
  finally{if(version===listVersion)$('#more').disabled=false}
}
const pickerNote=hosted?'Live hosted analysis · Synthetic ledgers only · Up to 10,000 transfers / 3 MB. Snapshots stay in this browser.':'Local analysis · Synthetic ledgers only. Snapshots are stored in SQLite.'
text('#sample-note',pickerNote)
$('#library').onclick=()=>{
  stop()
  manage(false)
  picker.showModal()
  offset=0;$('#saved').replaceChildren();list()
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
    if(file.size>(hosted?3000000:50000000))throw Error('Choose a JSON ledger under '+(hosted?3:50)+' MB.')
    const input=JSON.parse(await file.text())
    const data=await create(input)
    picker.close()
    saved(data,input)
    text('#import-message','')
  }catch(err){text('#import-message',err.message)}
  finally{e.target.value='';$('#upload').disabled=false}
}

function saved(data,input){
  input.transactions.sort((a,b)=>Date.parse(a.posted_at)-Date.parse(b.posted_at))
  $('#error').hidden=true
  id=data.summary.id
  history.replaceState(null,'','?case='+id)
  original=data
  source=input
  scenario=null
  present(data,input,'graph')
}
function simulate(key){
  stop()
  const returnView=view==='patterns'?'patterns':'graph'
  edit(ledger,record,(revised,result,change)=>{
    scenario={original_case:original.summary.id,edits:[...(scenario?.edits||[]),change]}
    present(result,revised,returnView,selected)
    compare(original,record)
  },key)
}
$('#simulate').onclick=()=>simulate()
$('#compare').onclick=()=>compare(original,record)
$('#export-input').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(ledger,null,2)],{type:'application/json'}))
  link.download='trace-scenario-ledger.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
$('#restore').onclick=()=>{
  scenario=null
  present(original,source,view==='patterns'?'patterns':'graph',selected)
}
$('#save-case').onclick=async()=>{
  const trigger=$('#save-case')
  const input={...ledger,title:('What-if · '+ledger.title).slice(0,100)}
  const current=scenario
  trigger.disabled=true
  try{
    const data=await create(input)
    if(current===scenario)saved(data,input)
  }catch(err){text('#save-error',err.message)}
  finally{trigger.disabled=false}
}

function present(data,input,initial,preferred){
  stop()
  resetMap()
  record=data;ledger=input
  ;({edges,nodes}=record.analysis)
  const {summary:s}=record
  patternIndex=0
  $('#compare-cases').href='connections.html?pick='+encodeURIComponent(original.summary.id)
  const flags=record.analysis.network?.patterns.filter(p=>p.priority==='review').length||0
  text('#pattern-count',flags?String(flags):'')
  $('#sample-download').href='/api/v1/'+demoPath(id?'early':when)
  text('h1',s.title)
  text('#summary',money(s.disputed_paise)+' disputed · '+s.accounts+' accounts · '+s.transfers+' transfers')
  text('#storage',scenario?'Save this scenario to attach evidence':hosted?'Saved in this browser':'Saved in the local case file')
  text('#context',(hosted?'Hosted analysis':'Local API')+' · Synthetic ledger · Human review required')
  $('#scenario').hidden=!!id||!!scenario||networkDemo
  $('#swap').hidden=!!id||!!scenario||!networkDemo
  $('#swap').href=when==='relay'?'?demo=payroll&panel=patterns':'?demo=relay&panel=patterns'
  text('#swap',when==='relay'?'Compare payroll ↗':'View relay demo ↗')
  $('#changes').hidden=!scenario
  text('#change-summary',scenario?.edits.map(item=>item.label).join(' / ')||'')
  text('#save-error','')
  for(const btn of all('[data-when]')){
    btn.setAttribute('aria-pressed',String(btn.dataset.when===when))
    btn.onclick=()=>{if(btn.dataset.when!==when)location.href='?demo='+btn.dataset.when+'&panel='+view}
  }
  for(const b of all('[data-view]'))b.onclick=()=>switchView(b.dataset.view)
  progress.max=edges.length
  progress.value=edges.length
  const flagged=nodes.find(n=>n.behaviour?.status==='review')?.id
  selected=node(preferred)?preferred:initial==='activity'&&flagged?flagged:edges.at(-1).recipient
  form.reset()
  fields.transaction_id.replaceChildren()
  for(const edge of edges){
    fields.transaction_id.add(new Option(edge.id+' · '+edge.recipient+' · '+money(edge.amount_paise),edge.id))
  }
  fields.transaction_id.value=edges.at(-1).id
  text('#feedback','')
  $('#fill').hidden=!!id
  for(const control of Array.from(form.elements))control.disabled=!!scenario
  $('#export').disabled=false
  $('#export').onclick=()=>download(record,scenario)
  $('#case').hidden=false
  renderTable()
  renderReceipts()
  switchView(initial)
  iris(record)
}
async function init(){
  if(!id&&params.get('library')==='1'){
    text('#error','Choose a saved case or import a ledger from Cases.')
    $('#error').hidden=false
    $('#library').click()
    return
  }
  if(id && !/^[a-f0-9]{32}$/.test(id))throw Error('Unknown case ID. Choose a case from the Cases menu.')
  ;({record:original,ledger:source}=await loadCase(id,when))
  present(original,source,panel,params.get('account'))
}
init().catch(err=>{
  $('#error').hidden=false
  text('#error',err.message)
}).finally(()=>$('#loading').hidden=true)
