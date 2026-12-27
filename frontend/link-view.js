import {$,money,range} from './common.js'
import {create} from './cases.js'

export function element(root,tag,cls='',text=''){
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text)el.textContent=text
  root.append(el)
  return el
}
const doc='<svg class="doc" viewBox="0 0 20 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M3 2H12L17 7V22H3ZM12 2V7H17M6 12H14M6 16H12"/></svg>'
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const elapsed=ms=>ms<60000?ms/1000+'s':Math.floor(ms/60000)+'m '+ms%60000/1000+'s'
const action=(parent,label,fn)=>{
  const el=element(parent,'button','text',label)
  el.onclick=fn
  return el
}
let observer
export function draw({cases,links,choice,result,pick}){
  const left=$('#cases'),right=$('#hubs'),canvas=$('#canvas'),svg=$('#wires')
  observer?.disconnect()
  const focused=document.activeElement
  const focusId=focused?.dataset?.node
  left.replaceChildren()
  right.replaceChildren()
  function node(parent,type,id,name,sub,off,lit){
    const btn=element(parent,'button','node'+(off?' off':'')+(lit?' lit':''))
    btn.title=name+' · '+sub
    btn.dataset.node=type+':'+id
    btn.setAttribute('aria-pressed',String(choice.type===type&&choice.id===id))
    if(type==='case')btn.innerHTML=doc
    else element(btn,'span','orbit')
    const label=element(btn,'span','label')
    element(label,'span','',name)
    element(label,'small','',sub)
    btn.onclick=()=>pick(type,id)
    if(focusId===btn.dataset.node)btn.focus({preventScroll:true})
    return btn
  }
  const enabled=new Map(result.active.map(link=>[link.account,link.refs]))
  const current=choice.type==='hub'?enabled.get(choice.id):null
  const labels=new Map(cases.map(c=>[c.ref,node(left,'case',c.ref,c.title,c.ref+' · '+money(c.disputed_paise),
    result.isolated.includes(c.ref),current?.includes(c.ref))]))
  const paths=[]
  for(const link of links){
    const {account,visits}=link,refs=enabled.get(account)
    const sub=result.excluded.includes(account)?'Excluded':refs?refs.length+' linked':'Context only'
    const button=node(right,'hub',account,account,sub,!refs,false)
    for(const {ref} of visits){
      const active=refs?.includes(ref)
      const highlight=active&&(choice.type==='hub'?account===choice.id:choice.id===ref)
      paths.push({start:labels.get(ref),end:button,active,highlight})
    }
  }
  if(!links.length)element(right,'p','','No matching accounts')
  function layout(){
    const rect=canvas.getBoundingClientRect()
    svg.replaceChildren()
    for(const [i,{start,end,active,highlight}] of paths.entries()){
      const a=start.getBoundingClientRect(),b=end.getBoundingClientRect()
      const x=a.right-rect.left,y=a.top+a.height/2-rect.top
      const u=b.left-rect.left,v=b.top+b.height/2-rect.top,mid=(u+x)/2
      const d=`M${x} ${y}C${mid} ${y} ${mid} ${v} ${u} ${v}`
      function wire(cls){
        const line=document.createElementNS('http://www.w3.org/2000/svg','path')
        line.setAttribute('d',d)
        line.setAttribute('class',cls)
        svg.append(line)
        return line
      }
      wire(highlight?'bright':active?'active':'soft')
      if(highlight){
        const dot=wire('spark')
        dot.setAttribute('pathLength','120')
        dot.style.animationDelay=(-i*1.23)+'s'
      }
    }
  }
  observer=new ResizeObserver(layout)
  observer.observe(canvas)
  observer.observe(left)
  observer.observe(right)
  layout()
}

function openCase(root,entry,account){
  const url=id=>'workspace.html?case='+encodeURIComponent(id)+(account?'&account='+encodeURIComponent(account):'')
  function link(){
    const a=element(root,'a','text','Open case ↗')
    a.href=url(entry.id)
    a.target='_blank'
    a.rel='noopener'
  }
  if(entry.id)return link()
  const button=action(root,'Save to workspace',async()=>{
    if(entry.pending)return
    button.disabled=true
    try{
      entry.pending=true
      entry.id=(await create(entry.ledger)).summary.id
      button.remove()
      link()
    }catch(err){
      element(root,'p','',err.message)
      button.disabled=false
    }finally{entry.pending=false}
  })
}
function transferDetails(parent,tx,repeated=false){
  const row=element(parent,'div','tx',tx.sender+' → '+tx.recipient+' · '+money(tx.amount_paise))
  element(row,'small','',tx.id+' · '+date.format(new Date(tx.posted_at))+' IST')
  element(row,'small','',range(tx.exposure)+' disputed'+(repeated?' · Also in another trace':''))
}
function visitCard(root,v,entry,account,showLink){
  const card=element(root,'article','visit')
  card.dataset.visit=v.ref
  const row=element(card,'div','e-row')
  element(row,'h3','',v.ref+' · '+entry.record.summary.title)
  element(row,'small','',v.rapid?'Rapid onward':'Context only')
  const line=element(card,'div','transfer')
  if(v.rapid){
    const incoming=v.incoming.find(t=>t.id===v.rapid.received)
    const outgoing=v.outgoing.find(t=>t.id===v.rapid.sent)
    element(line,'span','',money(incoming.amount_paise)+' in')
    element(line,'small','','→ '+elapsed(v.rapid.delay_ms)+' →')
    element(line,'span','',money(outgoing.amount_paise)+' out')
  }else{
    element(line,'span','',money(v.incoming[0].amount_paise)+' in')
    element(line,'small','','No qualifying onward pair')
  }
  const details=element(card,'details')
  element(details,'summary','','Transfer evidence ('+(v.incoming.length+v.outgoing.length)+')')
  const txs=[...v.incoming,...v.outgoing].sort((a,b)=>Date.parse(a.posted_at)-Date.parse(b.posted_at))
  for(const tx of txs)transferDetails(details,tx,v.repeated.includes(tx.id))
  if(showLink)openCase(details,entry,account)
}

export function inspect({index,result,batch,choice,caseByRef,pick,exclude,include}){
  const root=$('#evidence')
  root.replaceChildren()
  $('#detail').scrollTop=0
  const row=element(root,'div','e-row')
  if(choice.type==='case'){
    const c=caseByRef(choice.id)
    element(row,'div','eyebrow',c.ref)
    openCase(row,batch.get(c.ref))
    element(root,'h2','',c.title)
    element(root,'p','',money(c.disputed_paise)+' disputed · '+(result.isolated.includes(c.ref)?'Unlinked':'Linked'))
    transferDetails(root,c.source)
    const related=index.links.filter(l=>l.visits.some(v=>v.ref===c.ref))
    if(!related.length)element(root,'p','','No shared recipient in these traces. Check whether the account identifiers are consistent across ledgers.')
    for(const link of related){
      const box=element(root,'article','visit')
      const account=link.account
      const active=result.active.find(l=>l.account===account&&l.refs.includes(c.ref))
      const head=element(box,'div','e-row')
      action(head,account+' ↗',()=>pick('hub',account))
      element(head,'small','',active?'Active link':result.excluded.includes(account)?'Excluded':'Context only')
      const others=link.visits.filter(v=>v.ref!==c.ref).map(v=>v.ref)
      element(box,'p','','Also appears in '+others.join(', ')+'.')
    }
    return
  }
  const link=index.links.find(l=>l.account===choice.id)
  const {account,visits,rapid_count}=link
  const active=result.active.find(l=>l.account===account)
  const off=result.excluded.includes(account)
  element(row,'div','eyebrow','Shared account')
  element(row,'span',active?'badge':'badge muted',active?'Active':off?'Excluded':'Context only')
  const head=element(root,'div','e-row')
  element(head,'h2','',account)
  const button=action(head,off?'Restore':'Exclude',()=>exclude(account))
  button.id='exclude'
  element(root,'p','',visits.length+' complaints · '+rapid_count+' with rapid onward payments')
  if(active){
    const n=active.pairs_lost
    const message=n?'Excluding '+account+' disconnects '+n+' of '+result.pairs+' linked complaint pair'+(result.pairs===1?'':'s')+'.':
      'Every connected complaint pair has another route without this account.'
    element(root,'p','impact',message)
  }else if(off)element(root,'p','impact','This account is excluded from the map calculation. The original cases are unchanged.')
  else{
    element(root,'p','impact','A shared recipient could be an ordinary merchant. Fewer than two complaints show a qualifying onward payment.')
    action(root,'Include all overlaps',include)
  }
  for(const v of visits)visitCard(root,v,batch.get(v.ref),account,true)
}
