import { $, money, range } from './common.js'
import { rapidPairs } from './rapid.mjs'

const kinds={
  relay:{title:'Coordinated relays',path:'M4 12Q7 12 12 4Q17 12 20 12Q17 12 12 20Q7 12 4 12M4 12H20',note:'Check whether a payment processor or settlement agreement explains the shared destination.'},
  cycle:{title:'Circular transfers',path:'M5 8a8 8 0 1 1-1 6m1-11v5h5',note:'Check for a refund, reversal or treasury transfer. A return path alone cannot prove the same funds came back.'},
  fan_out:{title:'Rapid distribution',path:'M3 12H20M3 12C12 12 11 4 20 4M3 12C12 12 11 20 20 20',note:'Look for scheduled payroll, refunds or another legitimate batch payment.'},
  fan_in:{title:'Rapid collection',path:'M4 12H21M4 4C13 4 12 12 21 12M4 20C13 20 12 12 21 12',note:'Look for a merchant settlement, group collection or shared bill.'}
}
function add(parent,tag,cls,value=''){
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=value
  parent.append(el)
  return el
}
function duration(seconds){
  if(seconds<60)return +seconds.toFixed(3)+'s'
  return Math.floor(seconds/60)+'m '+Math.floor(seconds%60)+'s'
}
function summary(p,rows){
  const from=rows[0].sender, to=rows.at(-1).recipient
  const count=p.accounts.length
  switch(p.kind){
    case 'relay':return (count-2)+' intermediaries received payments from '+from+' and then paid '+to+'.'
    case 'cycle':return 'A chain through '+count+' accounts returned to '+from+' in posting order.'
    case 'fan_in':return (count-1)+' different accounts paid '+to+' within a ten-minute window.'
    case 'fan_out':return from+' paid '+(count-1)+' different accounts within a ten-minute window.'
  }
}
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'})

// Draw the observed edges only. The labels are real buttons linked to the full trace.
function plot(p,rows,open,width){
  const root=$('#pattern-route')
  root.replaceChildren()
  const cycle=p.kind==='cycle', relay=p.kind==='relay'
  const first=rows[0].sender, last=rows.at(-1).recipient
  const group=p.accounts.filter(id=>cycle||(p.kind==='fan_out'?id!==first:p.kind==='fan_in'?id!==last:id!==first&&id!==last))
  const height=cycle?Math.max(270,group.length*42):Math.max(270,group.length*84)
  root.style.width=width+'px'
  root.style.height=height+'px'
  const coords=new Map()
  if(!cycle){
    if(p.kind!=='fan_in')coords.set(first,[50,height/2])
    if(p.kind!=='fan_out')coords.set(last,[width-50,height/2])
  }
  group.forEach((id,i)=>{
    if(cycle){
      const theta=i*2*Math.PI/group.length-Math.PI/2
      coords.set(id,[width/2+(width/2-67)*Math.cos(theta),height/2+(height/2-53)*Math.sin(theta)])
    }else{
      const x=relay?width/2:p.kind==='fan_out'?width-50:50
      coords.set(id,[x,(i+.5)*height/group.length])
    }
  })
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox',`0 0 ${width} ${height}`)
  svg.setAttribute('aria-hidden','true')
  root.append(svg)
  const draw=new Set()
  for(const {sender,recipient} of rows){
    if(draw.has(sender+':'+recipient))continue
    draw.add(sender+':'+recipient)
    const [x,y]=coords.get(sender), [u,v]=coords.get(recipient)
    const midX=(x+u)/2, midY=(y+v)/2
    const d=cycle?`M${x} ${y}L${u} ${v}`:`M${x} ${y}C${midX} ${y} ${midX} ${v} ${u} ${v}`
    const angle=Math.atan2(v-y,(u-x)*(cycle?1:.5))*180/Math.PI
    svg.insertAdjacentHTML('beforeend',`<path class="wire" d="${d}"/><path class="pulse" d="${d}"/><path class="tip" transform="translate(${midX} ${midY}) rotate(${angle})" d="M-5 -4L5 0-5 4Z"/>`)
  }
  for(const [key,[x,y]] of coords){
    const btn=add(root,'button','endpoint')
    btn.style.left=x+'px';btn.style.top=y+'px'
    btn.title='Inspect '+key
    const ring=add(btn,'span','ring')
    ring.setAttribute('aria-hidden','true')
    add(btn,'span','tag',key)
    btn.onclick=()=>open(key)
  }
}

let resize
function fitRoute(p,rows,open){
  const frame=$('#route-frame'), cycle=p.kind==='cycle'
  let previousWidth
  function fit(){
    if(!frame.clientWidth)return
    // Shorten connecting lines on phones so account buttons stay readable.
    const available=Math.min(cycle?390:424,Math.floor(frame.clientWidth/.84))
    const width=Math.max(292,available,cycle?p.accounts.length*50:0)
    if(width!==previousWidth)plot(p,rows,open,width)
    previousWidth=width
    $('#pattern-route').style.zoom=Math.max(.8,Math.min(1.2,frame.clientWidth/width))
  }
  resize?.disconnect()
  fit()
  resize=new ResizeObserver(fit)
  resize.observe(frame)
}

function detail(network,p,edges,callbacks){
  const byID=new Map(edges.map(t=>[t.id,t]))
  const rows=p.transfer_ids.map(id=>byID.get(id))
  $('#pattern-heading').textContent=kinds[p.kind].title
  $('#span-time').textContent=duration(p.duration_seconds)+' · '+rows.length+' transfers'
  $('#observed').textContent=summary(p,rows)
  $('#priority').textContent=p.priority==='review'?'Review':'Context'
  $('#priority').className='priority-'+p.priority
  $('#rank-score').textContent=p.score
  add($('#rank-score'),'small','',' / 100')
  const factors=$('#rank-factors')
  factors.replaceChildren()
  const metrics=[
    ['Speed within window','speed'],['Amount similarity','similarity'],
    ['Quick forwarding','rapid_share'],['Prior links','repeat_share']
  ]
  for(const [label,key] of metrics){
    const value=p.features[key]*100
    const row=add(factors,'div','factor')
    add(row,'span','',label)
    add(row,'strong','',+value.toFixed(1)+'%')
    const scale=add(row,'div','measure')
    add(scale,'i','').style.width=value+'%'
  }
  const terms=$('#score-terms')
  terms.hidden=network.intercept==null||!network.weights
  if(!terms.hidden){
    const effects=metrics.map(([label,key])=>{
      const effect=p.features[key]*network.weights[key]
      return label+' '+(effect>0?'+':'')+effect.toFixed(2)
    })
    terms.textContent='Starting value '+network.intercept.toFixed(2)+'. '+effects.join(' · ')+
      '. TRACE adds these values before converting the total to a score from 0 to 100.'
  }
  $('#alternative').textContent=kinds[p.kind].note
  $('#rank-note').textContent='Logistic regression trained on 3,200 synthetic examples. Scores of '+network.threshold+' or more enter review. Scores rank patterns for review and cannot tell you how likely fraud is.'
  $('#view-flow').onclick=()=>callbacks.account(p.kind==='fan_in'?rows.at(-1).recipient:rows[0].sender)
  fitRoute(p,rows,callbacks.account)
  const body=$('#pattern-transfers')
  body.replaceChildren()
  const supporting=new Set(p.supporting_ids)
  const involved=new Set([...p.transfer_ids,...supporting])
  $('#evidence-info').textContent=rows.length+' in pattern'+(supporting.size?' · '+supporting.size+' supporting':'')
  for(const edge of edges.filter(t=>involved.has(t.id))){
    const tr=body.insertRow()
    const tx=tr.insertCell()
    tx.textContent=clock.format(new Date(edge.posted_at))
    tx.title=edge.posted_at
    const name=tr.insertCell()
    name.textContent=edge.id
    if(supporting.has(edge.id))add(name,'small','support','Supporting')
    tr.insertCell().textContent=edge.sender+' → '+edge.recipient
    tr.insertCell().textContent=money(edge.amount_paise)
    tr.insertCell().textContent=range(edge.exposure)
    const actions=tr.insertCell()
    add(actions,'button','link','Explain').onclick=()=>callbacks.explain(edge)
    add(actions,'button','link','What if?').onclick=()=>callbacks.edit(edge.id)
  }
}

export function showPatterns(analysis,index,callbacks){
  const {network,edges}=analysis
  const items=network?.patterns||[], empty=!items.length
  const panel=$('#rapid-review'), pairs=rapidPairs(edges)
  panel.hidden=pairs.length<2
  panel.open=false
  $('#rapid-pairs').replaceChildren()
  if(!panel.hidden){
    $('#rapid-review summary').textContent='Additional review · Rapid forwarding by '+pairs.length+' accounts'
    for(const {first,next,ms} of pairs){
      const line=add($('#rapid-pairs'),'p','')
      add(line,'button','link',next.sender).onclick=()=>callbacks.account(next.sender)
      line.append(' · ')
      add(line,'button','link',first.id+' in '+money(first.amount_paise)).onclick=()=>callbacks.explain(first)
      line.append(' → ')
      add(line,'button','link',next.id+' out '+money(next.amount_paise)).onclick=()=>callbacks.explain(next)
      line.append(' · '+duration(ms/1000))
    }
  }
  $('.review-grid').hidden=$('#trail-table').hidden=empty
  $('#no-patterns').hidden=!empty
  resize?.disconnect()
  if(empty){
    $('#no-patterns').textContent=network?'No matching patterns in this trace. Other forms of fraud may still be present.':'This saved case predates network analysis. Import the original synthetic ledger to rescan it.'
    return
  }
  const list=$('#pattern-list')
  list.replaceChildren()
  $('#queue-total').textContent=items.filter(p=>p.priority==='review').length+' for review'
  function select(i){
    callbacks.select(i)
    Array.from(list.children).forEach((el,n)=>el.setAttribute('aria-pressed',String(i===n)))
    detail(network,items[i],edges,callbacks)
  }
  items.forEach((p,i)=>{
    const btn=add(list,'button','pattern-card')
    const glyph=add(btn,'span','glyph')
    glyph.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${kinds[p.kind].path}"/></svg>`
    const title=add(btn,'span','pattern-name',kinds[p.kind].title)
    add(title,'small','',p.accounts.length+' accounts · '+duration(p.duration_seconds))
    add(btn,'span','pattern-value priority-'+p.priority,p.score)
    btn.onclick=()=>select(i)
  })
  select(index<items.length?index:0)
}
