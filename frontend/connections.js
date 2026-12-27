import {$,all,money} from './common.js'
import {hosted,listCases,calculate,snapshot} from './cases.js'
import {MAX_CASES,indexCases,connect,pathBetween,linkReport} from './linkage.mjs'
import {draw,inspect,element} from './link-view.js'
import {mountIris} from './iris/ui.js'

const params=new URLSearchParams(location.search)
const picker=$('#picker'),notice=$('#notice'), compare=$('#compare')
const from=$('#from'),to=$('#to')
const perPage=6
let batch,index,result,choice,context=false,excluded=new Set(),page=0
let demo=false,offset=0,revision=0,busy=false
const checked=()=>all('.choice input:checked')
const caseByRef=ref=>index.cases.find(c=>c.ref===ref)
const iris=mountIris(()=>({mode:'links',index,result,choice,from:from.value,to:to.value}),ref=>{
  if(ref.type==='preview'){
    context=ref.context
    excluded=new Set(ref.excluded)
    refresh()
    $('#map').scrollIntoView({block:'start'})
    return
  }
  pick(ref.type,ref.id,false)
  const section=all('#evidence .visit').find(el=>el.dataset.visit===ref.visit&&ref.visit)
  if(section)section.querySelector('details').open=true
  const target=section||$('#detail')
  target.scrollIntoView({block:'nearest'})
  $('#detail').focus({preventScroll:true})
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)target.animate([{backgroundColor:'#354a8a'},{}],{duration:750})
})

function pick(type,id,scroll=true){
  choice={type,id}
  if(type==='hub'){
    const position=filtered().findIndex(link=>link.account===id)
    if(position===-1)$('#find').value=''
    page=Math.max(0,Math.floor(filtered().findIndex(link=>link.account===id)/perPage))
  }
  renderMap()
  renderDetail()
  if(scroll&&matchMedia('(max-width:940px)').matches){
    $('#detail').focus({preventScroll:true})
    $('#detail').scrollIntoView({block:'start'})
  }
}

function renderDetail(){
  inspect({index,result,batch,choice,caseByRef,pick,exclude:account=>{
    if(excluded.has(account))excluded.delete(account)
    else excluded.add(account)
    refresh()
    $('#exclude')?.focus({preventScroll:true})
  },include:()=>{context=true;refresh()}})
}
function filtered(){
  const query=$('#find').value.trim().toUpperCase()
  return query?index.links.filter(l=>l.account.toUpperCase().includes(query)):index.links
}
function renderMap(){
  const links=filtered(), first=page*perPage
  $('#pager').hidden=index.links.length<=perPage
  $('#prev').disabled=page===0
  $('#next').disabled=first+perPage>=links.length
  $('#page').textContent=links.length?(first+1)+'–'+Math.min(first+perPage,links.length)+' / '+links.length:'No matches'
  draw({cases:index.cases,links:links.slice(first,first+perPage),choice,result,pick})
}
$('#find').oninput=()=>{page=0;renderMap()}
$('#prev').onclick=()=>{page--;renderMap()}
$('#next').onclick=()=>{page++;renderMap()}
$('#back').onclick=()=>$('#map').scrollIntoView({block:'start'})

function route(){
  const start=from.value,end=to.value
  const path=pathBetween(result,start,end),box=$('#path')
  box.replaceChildren()
  function step(type,id){
    if(box.childElementCount)element(box,'i')
    const btn=element(box,'button',type,id)
    btn.onclick=()=>{
      pick(type,id,false)
      $('#detail').scrollIntoView({block:'nearest'})
    }
  }
  if(path.length){
    step('case',start)
    for(const hop of path){
      step('hub',hop.account)
      step('case',hop.to)
    }
  }else box.textContent='No link under the current rule.'
  $('#path-note').textContent=path.length?
    (path.length===1?'Direct overlap. ':'Indirect overlap through '+(path.length-1)+' other complaint'+(path.length===2?'':'s')+'. ')+
    'Select a step to inspect it. Lines represent shared accounts. For payment directions, open Transfer evidence.':
    (excluded.size?'Restore excluded accounts to check for other paths.':!context?'Try All overlaps to include shared recipients without rapid onward payments.':'Check whether the account IDs match across ledgers.')
}
for(const [left,right] of [[from,to],[to,from]])left.onchange=()=>{
  if(left.value===right.value)right.value=result.refs.find(ref=>ref!==left.value)
  route()
}

function refresh(){
  result=connect(index,{context,excluded})
  const n=result.refs.length,linked=n-result.isolated.length
  const groupCount=result.groups.length
  $('#status').textContent=(demo?'Synthetic demo':'Synthetic cases')+' · '+linked+' of '+n+' complaints linked · '+
    groupCount+' group'+(groupCount===1?'':'s')
  const groups=$('#groups div')
  groups.replaceChildren()
  result.groups.forEach((refs,i)=>element(groups,'p','','Group '+(i+1)+' · '+refs.join(', ')))
  if(result.isolated.length)element(groups,'p','','Unlinked · '+result.isolated.join(', '))
  $('#rapid').setAttribute('aria-pressed',String(!context))
  $('#all').setAttribute('aria-pressed',String(context))
  $('#reset').hidden=!excluded.size
  $('#reset').textContent='Restore excluded ('+excluded.size+')'
  renderMap()
  renderDetail()
  route()
  iris(result)
}
$('#rapid').onclick=()=>{context=false;refresh()}
$('#all').onclick=()=>{context=true;refresh()}
$('#reset').onclick=()=>{excluded.clear();refresh()}

function present(rows,isDemo){
  const next=indexCases(rows.map(row=>row.record))
  index=next
  batch=new Map(rows.map(row=>[row.record.analysis.source_id,row]))
  demo=isDemo
  context=false
  excluded.clear()
  $('#find').value=''
  $('#groups').open=false
  page=0
  $('#results').hidden=false
  $('#export').disabled=false
  $('#error').hidden=true
  $('#demo').hidden=demo
  choice=index.links.length?{type:'hub',id:index.links[0].account}:{type:'case',id:index.cases[0].ref}
  for(const select of [from,to]){
    select.replaceChildren()
    for(const {ref,title} of index.cases)select.add(new Option(ref+' · '+title,ref))
  }
  // Start with a distant pair from the largest connected group.
  const initial=connect(index)
  const group=initial.groups.slice().sort((a,b)=>b.length-a.length)[0]||initial.refs
  from.value=group[0]
  to.value=group.at(-1)
  refresh()
  if(picker.open)picker.close()
  const saved=rows.map(r=>r.id).filter(Boolean)
  const query=saved.length===rows.length?'?cases='+saved.join(','):''
  history.replaceState(null,'',location.pathname+(isDemo&&params.get('iris')==='1'?'?iris=1':query))
}

function downloadJSON(data,filename){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('#export').onclick=()=>downloadJSON(linkReport(index,result,from.value,to.value),'trace-complaint-links.json')

let sampleLedgers
async function samples(){
  if(!sampleLedgers){
    const response=await fetch('complaints.json')
    if(!response.ok)throw Error('Could not load demo ledgers.')
    sampleLedgers=await response.json()
  }
  return sampleLedgers
}
$('#example').onclick=async()=>{
  try{downloadJSON(await samples(),'trace-complaints.json')}
  catch(err){notice.textContent=err.message}
}

function updateCount(){
  const n=checked().length
  compare.textContent='Compare ('+n+')'
  compare.disabled=busy||n<2||n>MAX_CASES
  if(n>MAX_CASES)notice.textContent='Select up to '+MAX_CASES+' complaints.'
}
function option(root,summary,value,selected){
  const label=element(root,'label','choice')
  const input=element(label,'input')
  input.type='checkbox'
  input.checked=selected
  input.entry=value
  input.onchange=()=>{notice.textContent='';updateCount()}
  const line=element(label,'span','',summary.title)
  element(line,'small','',summary.source_id+' · '+money(summary.disputed_paise)+(value.id?' · Saved':' · Imported'))
}
async function list(preselect=[]){
  const token=revision
  $('#more').disabled=true
  try{
    const rows=await listCases(offset)
    if(token!==revision)return
    const root=$('#library')
    const existing=new Set(all('#library input').map(input=>input.entry.id))
    if(!rows.length&&!root.children.length)root.textContent='No saved cases yet.'
    for(const row of rows){
      if(!existing.has(row.id))option(root,row,{id:row.id},preselect.includes(row.id))
    }
    offset+=rows.length
    $('#more').hidden=rows.length<20
  }catch(err){notice.textContent=err.message}
  finally{$('#more').disabled=false;updateCount()}
}
async function openPicker(preselect=[]){
  if(busy)return
  revision++
  offset=0
  notice.textContent=''
  for(const id of ['library','uploads'])$('#'+id).replaceChildren()
  $('#more').hidden=true
  picker.showModal()
  updateCount()
  if(!demo&&batch){
    for(const entry of batch.values()){
      option(entry.id?$('#library'):$('#uploads'),entry.record.summary,entry,true)
    }
    updateCount()
  }else if(preselect.length){
    try{
      for(const id of preselect){
        const current=await snapshot(id)
        option($('#library'),current.summary,{id},true)
      }
    }catch(err){notice.textContent=err.message}
  }
  await list(preselect)
}
$('#more').onclick=()=>list()
$('#choose').onclick=()=>openPicker()
$('#close').onclick=()=>picker.close()
$('#import').onclick=()=>$('#files').click()
$('#storage').textContent=(hosted?'The hosted service analyses each imported ledger. Saved cases stay in this browser.':'The local API analyses each imported ledger. Saved cases come from SQLite.')+' Links are computed in this browser. Imports are temporary until saved.'
$('#files').onchange=async event=>{
  const files=[...event.target.files]
  event.target.value=''
  if(!files.length)return
  try{
    if(files.reduce((s,f)=>s+f.size,0)>12000000)throw Error('Choose up to 12 MB per import.')
    const ledgers=[]
    for(const file of files){
      const raw=JSON.parse(await file.text())
      for(const ledger of Array.isArray(raw)?raw:[raw]){
        if(!ledger?.transactions||!ledger.source_id||typeof ledger.title!=='string'||!Number.isSafeInteger(ledger.disputed_paise))
          throw Error('Select TRACE ledger JSON files or an array of ledgers. See Sample JSON.')
        ledgers.push(ledger)
      }
    }
    if(!ledgers.length||ledgers.length+$('#uploads').children.length>MAX_CASES)
      throw Error('Choose up to '+MAX_CASES+' ledgers. Reopen the picker to clear new imports.')
    for(const ledger of ledgers)option($('#uploads'),ledger,{ledger},true)
    notice.textContent=''
    updateCount()
  }catch(err){notice.textContent=err instanceof SyntaxError?'Could not parse JSON. Check the selected files.':err.message}
}
function lock(value){
  busy=value
  for(const id of ['choose','demo','sample','import','close'])$('#'+id).disabled=value
  all('.choice input').forEach(box=>box.disabled=value)
  updateCount()
}
picker.oncancel=event=>{if(busy)event.preventDefault()}
async function run(entries,isDemo=false){
  if(busy)return
  lock(true)
  const feedback=picker.open?notice:$('#busy')
  $('#error').hidden=true
  feedback.hidden=false
  try{
    if(isDemo)entries=(await samples()).map(ledger=>({ledger}))
    if(entries.length<2||entries.length>MAX_CASES)throw Error('Choose 2–12 cases.')
    const rows=[]
    for(let offset=0;offset<entries.length;offset+=3){
      feedback.textContent='Checking '+entries.length+' complaints · '+offset+' complete'
      const group=await Promise.all(entries.slice(offset,offset+3).map(async({ledger,id})=>{
        const record=id?await snapshot(id):await calculate(ledger)
        return {id,ledger,record}
      }))
      rows.push(...group)
    }
    feedback.textContent=''
    present(rows,isDemo)
  }catch(err){
    feedback.textContent=''
    const message=picker.open?notice:$('#error')
    message.hidden=false
    message.textContent=err.message
    if(!index)$('#status').textContent='Select synthetic complaints to compare.'
    if(!picker.open)$('#demo').hidden=false
  }finally{lock(false)}
}
compare.onclick=()=>run(checked().map(box=>box.entry))
$('#demo').onclick=$('#sample').onclick=()=>run([],true)
if(params.has('pick')){
  $('#status').textContent='Choose at least two synthetic complaints.'
  $('#demo').hidden=false
  const id=params.get('pick')
  openPicker(id==='1'?[]:[id])
}else if(params.has('cases')){
  run(params.get('cases').split(',').map(id=>({id})))
}else run([],true)
