import {$,all} from './common.js'
import {calculate} from './cases.js'
import {decisions,example,size,seed} from './validation-data.mjs'

const percent=x=>x==null?'—':(100*x).toFixed(1)+'%'
const format=n=>n.toLocaleString('en-IN')
const write=(selector,value)=>{$(selector).textContent=value}
function add(parent,tag,text,cls=''){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  if(cls)el.className=cls
  parent.append(el)
  return el
}
function bar(parent,n,total){
  const track=add(parent,'div',null,'track')
  track.setAttribute('aria-hidden','true')
  add(track,'span').style.setProperty('--value',100*n/total+'%')
}
function panel(parent,cls,title,n,total,description){
  const card=add(parent,'article',null,cls)
  const line=add(card,'p')
  add(line,'span',title)
  add(line,'span',n+' / '+total)
  bar(card,n,total)
  add(card,'p',description)
}

function render(data){
  if(data.cases!==size||data.seed!==seed)throw Error('Unexpected benchmark version')
  const {trace,rapid,merchants:m}=data
  const positive=trace.tp+trace.fn,negative=trace.tn+trace.fp
  write('#scope',format(data.cases)+' synthetic ledgers · '+format(data.postings)+' payments including history · '+positive+' coordinated cases · '+negative+' ordinary cases')
  write('#model',data.model+' / Threshold '+data.threshold+' / Seed '+data.seed)
  const check=data.splitCheck
  write('#diagnostic','In a separate check on '+check.cases+' split-forwarding cases, TRACE flagged '+check.withShop+' with the shop purchase present and '+check.withoutShop+' when only that sale was removed. This suggests the score is sensitive to unrelated payments. These reruns are excluded from the metrics.')
  const names={trace:'TRACE',rapid:'Rapid forwards',rules:'Any pattern'}
  const definitions={
    trace:`Flag a case if any network pattern scores ${data.threshold}/100 or higher. One case counts once, even if several patterns qualify.`,
    rapid:'Flag a case if two different accounts each forward 80–120% of a payment within three minutes.',
    rules:'Flag a case if the network search finds any relay, loop, rapid collection or rapid distribution. Ignore all model scores.'
  }
  for(const [key,name] of Object.entries(names)){
    const row=add($('#comparison-body'),'tr')
    add(row,'th',name).scope='row'
    for(const value of ['precision','recall','f1','fpr'])add(row,'td',percent(data[key][value]))
  }
  function choose(method){
    for(const button of all('[data-method]'))button.setAttribute('aria-pressed',String(button.dataset.method===method))
    write('#definition',definitions[method])
    write('#method-name',names[method])
    const {tp,tn,fp,fn,precision,recall,f1,fpr}=data[method]
    const scores=$('#scores'),outcomes=$('#outcomes')
    scores.replaceChildren()
    for(const [name,value,note] of [
      ['Precision',precision,'Among flags'],['Recall',recall,'Among coordinated cases'],
      ['F1 score',f1,'Precision and recall'],['False positive rate',fpr,'Among ordinary cases']
    ]){
      const card=add(scores,'article')
      add(card,'p',name)
      add(card,'strong',percent(value))
      add(card,'small',note)
    }
    outcomes.replaceChildren()
    panel(outcomes,'positive','Coordinated cases flagged',tp,positive,fn+' missed')
    panel(outcomes,'ordinary','Ordinary cases flagged',fp,negative,tn+' left out of the queue')
    write('#summary',`${tp+fp} ledgers enter the review queue. Across the same cases, TRACE produces ${rapid.fp-trace.fp} fewer false positives and misses ${trace.fn-rapid.fn} more coordinated cases than the rapid forwarding rule.`)
    $('#coordinated').replaceChildren()
    $('#ordinary').replaceChildren()
    for(const s of data.scenarios){
      const row=add($(s.positive?'#coordinated':'#ordinary'),'div',null,'family')
      add(row,'span',s.name)
      bar(row,s[method],s.cases)
      add(row,'span',s[method]+' / '+s.cases)
    }
    const weakest=data.scenarios.filter(s=>s.positive).sort((a,b)=>a[method]/a.cases-b[method]/b.cases)[0]
    write('#warning',weakest[method]===weakest.cases?'All coordinated cases were flagged. Check the ordinary cases for unnecessary reviews.':
      `Lowest recall · ${weakest.name} had ${weakest.cases-weakest[method]} missed cases out of ${weakest.cases}.`)
  }
  for(const button of all('[data-method]'))button.onclick=()=>choose(button.dataset.method)
  choose('trace')
  write('#sale',`Each ledger includes one legitimate shop payment with possible exposure to the dispute. These ${data.cases} shop controls are measured separately from the case labels.`)
  write('#shop-rules',m.rules)
  write('#shop-trace',m.trace)
  write('#shop-review',m.review)
  write('#merchant-note',`A shop can appear in a pattern without being responsible for it. The hosted behaviour check marked ${m.typical} shops typical and lacked enough data for ${m.insufficient_history+m.insufficient_peers}. The three counts above can overlap.`)

  const select=$('#choose')
  for(const row of data.examples)select.add(new Option(row.label+' · #'+row.id,String(row.id)))
  const current=()=>data.examples.find(r=>r.id===Number(select.value))
  const status=row=>row.score==null?'No pattern':`Top score ${row.score}/100 · ${row.trace?'Review':'Context only'}`
  select.onchange=()=>{
    const row=current()
    write('#expected',data.scenarios.find(s=>s.key===row.family).name+' · '+row.postings+' payments · '+status(row))
    write('#verified','')
  }
  select.onchange()
  $('#run').onclick=async()=>{
    const row=current()
    select.disabled=$('#run').disabled=true
    write('#verified','Recalculating the synthetic ledger…')
    try{
      const {ledger,shop}=example(row.id)
      const {analysis}=await calculate(ledger)
      const actual=decisions(analysis,shop)
      const matches=analysis.network.model===data.model&&analysis.network.threshold===data.threshold&&
        ['rules','trace','rapid','score','shopRules','shopTrace'].every(k=>row[k]===actual[k])
      write('#verified',(matches?'Network result verified. ':'Network result differs from the benchmark. ')+status(actual)+
        (actual.shopTrace?' · Shop included in review pattern.':' · Shop outside review patterns.'))
    }catch{write('#verified','Could not verify this ledger. Check the TRACE service and retry.')}
    finally{select.disabled=$('#run').disabled=false}
  }
  $('#download').onclick=()=>{
    const {id}=current()
    const url=URL.createObjectURL(new Blob([JSON.stringify(example(id).ledger,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.download='TRACE-synthetic-'+id+'.json'
    link.href=url
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),10000)
  }
  $('#loading').hidden=true
  $('#results').hidden=false
}

fetch('validation.json').then(r=>r.json()).then(render).catch(()=>{
  write('#loading','The benchmark could not be loaded. Reload to try again.')
})
