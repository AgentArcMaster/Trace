import {rapidPairs} from '../rapid.mjs'
import {pathBetween} from '../linkage.mjs'
import {cash,bounds,movement,kinds} from './answer.mjs'

// Selectable vector PDF using the standard PDF Latin fonts. Evidence identifiers
// use TRACE's ASCII contract. Never interpolate input as a PDF instruction.
function latin(value){
  return String(value).replaceAll('₹','INR ').replaceAll('→','->').replace(/[–—]/g,'-')
    .replaceAll('·','/').replace(/[^\x20-\x7E]/g,'?')
}
const quote=s=>latin(s).replace(/([\\()])/g,'\\$1')
function wrap(value,limit){
  const lines=[]
  let line=''
  for(let word of latin(value).split(/\s+/)){
    if(line&&line.length+word.length+1>limit){lines.push(line);line=''}
    while(word.length>limit){lines.push(word.slice(0,limit));word=word.slice(limit)}
    line+=(line?' ':'')+word
  }
  if(line)lines.push(line)
  return lines
}
const ink='0.06 0.09 0.18',blue='0.17 0.29 0.72',muted='0.28 0.33 0.43'
const rect=(x,y,w,h,color)=>color+' rg '+[x,y,w,h].join(' ')+' re f\n'
const text=(x,y,s,size=10,font='F1',color=ink)=>`BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${quote(s)}) Tj ET\n`
function encode(pages){
  const objs=['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(6+i*2)+' 0 R').join(' ')+'] >>',
    ...['Helvetica','Helvetica-Bold','Courier'].map(font=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+font+' >>')]
  pages.forEach((body,i)=>{
    body+=rect(42,56,511,.7,'.78 .81 .9')+text(42,36,'TRACE    /    SYNTHETIC DATA    /    HUMAN REVIEW REQUIRED',8,'F2',muted)+text(498,36,(i+1)+' / '+pages.length,9,'F3',blue)
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents '+(7+i*2)+' 0 R >>',
      '<< /Length '+body.length+' >>\nstream\n'+body+'endstream')
  })
  let raw='%PDF-1.4\n',xref='0000000000 65535 f \n'
  objs.forEach((obj,i)=>{
    xref+=String(raw.length).padStart(10,'0')+' 00000 n \n'
    raw+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  })
  const pos=raw.length
  raw+='xref\n0 '+(objs.length+1)+'\n'+xref+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n'
  return new TextEncoder().encode(raw)
}

export function report(ctx,now=new Date()){
  const multi=ctx.mode==='links',pages=[]
  const heading=multi?'Linked complaints':ctx.scenario?'What-if investigation':'Payment investigation'
  let content='',y
  function page(){
    if(content)pages.push(content)
    content=rect(0,734,595,108,ink)+rect(42,782,4,32,'.5 .65 1')+
      text(56,804,'TRACE     /     IRIS',10,'F2','.68 .77 1')+text(55,767,heading,23,'F2','1 1 1')+
      text(392,804,now.toISOString().slice(0,19).replace('T',' ')+' UTC',9,'F3','.8 .85 1')+
      text(393,768,'INVESTIGATION BRIEF',9,'F2','.8 .85 1')
    y=707
  }
  function space(h){if(y-h<62)page()}
  function section(label){
    space(95)
    content+=rect(42,y-10,511,25,'.92 .94 1')+text(51,y-2,label,11,'F2',blue)
    y-=30
  }
  function paragraph(s){
    for(const line of wrap(s,83)){space(16);content+=text(48,y,line,10,'F1',ink);y-=15}
    y-=6
  }
  function item(label,body){
    const head=wrap(label,76),rows=wrap(body,86)
    space((head.length+rows.length)*13+13)
    for(const title of head){content+=text(48,y,title,10,'F2');y-=13}
    for(const line of rows){content+=text(48,y,line,9.3,'F3',muted);y-=13}
    y-=10
  }
  function payment(tx,prefix=''){
    item(prefix+tx.id+'  /  '+movement(tx),tx.posted_at+'   /   Disputed share '+bounds(tx.exposure))
  }
  page()
  section('Scope and findings')
  if(multi){
    const {index,result,from,to}=ctx
    paragraph((result.refs.length-result.isolated.length)+' of '+result.refs.length+' complaints linked under '+(result.context?'All overlaps':'Rapid onward')+'. Connected pairs '+result.pairs+'.')
    if(result.excluded.length)paragraph('Excluded accounts  /  '+result.excluded.join(', '))
    result.groups.forEach((group,i)=>paragraph('Group '+(i+1)+'  /  '+group.join(', ')))
    if(result.isolated.length)paragraph('Unlinked  /  '+result.isolated.join(', '))
    const hops=pathBetween(result,from,to)
    paragraph('Selected path  /  '+(hops.length?[from,...hops.flatMap(h=>[h.account,h.to])].join(' - '):from+' and '+to+' have no active link.'))
    section('Review priorities')
    const top=[...result.active].sort((a,b)=>b.pairs_lost-a.pairs_lost)[0]
    if(top)paragraph('Check '+top.account+' first. Excluding it disconnects '+top.pairs_lost+' of '+result.pairs+' linked pairs. Verify the settlement purpose before attributing common control.')
    else paragraph('Check whether account IDs are consistent and whether statement windows are complete.')
    paragraph('Rapid onward requires distinct payments within five minutes for 80-120% of the incoming value in two or more complaints. A common merchant can link unrelated reports.')
    section('Source payments')
    for(const c of index.cases)payment(c.source)
    section('Shared account evidence')
    if(!index.links.length)paragraph('No shared recipient in these traces.')
    for(const link of index.links){
      const active=result.active.find(l=>l.account===link.account)
      item(link.account+'   /   '+(active?'Active':result.excluded.includes(link.account)?'Excluded':'Context only'),
        'Complaints '+link.visits.length+'   /   Rapid onward '+link.rapid_count)
      for(const v of link.visits){
        const label=v.ref+' / '+link.account+' / '
        if(v.rapid)paragraph(label+v.rapid.received+' to '+v.rapid.sent+' in '+v.rapid.delay_ms/1000+' seconds.')
        for(const tx of [...v.incoming,...v.outgoing].sort((a,b)=>Date.parse(a.posted_at)-Date.parse(b.posted_at)))payment(tx,label)
      }
    }
  }else{
    const {analysis:a,evidence}=ctx.record
    paragraph('Source '+a.source_id+'   /   '+cash(a.disputed_paise)+' disputed   /   '+a.nodes.length+' accounts   /   '+a.edges.length+' transfers.')
    paragraph('Ledger through '+a.as_of+(ctx.scenario?'   /   Simulated ledger. Original case unchanged.':''))
    const findings=a.network?.patterns||[],priority=findings.find(f=>f.priority==='review')
    const mismatch=evidence.find(e=>e.mismatches.length)
    section('Review priorities')
    paragraph(mismatch?'Resolve receipt '+mismatch.receipt_id+' against transfer '+mismatch.transaction_id+'.':
      priority?'Inspect '+priority.transfer_ids[0]+' and the other payments in '+kinds[priority.kind]+'. Check for legitimate settlement instructions.':
      'Confirm the original dispute and verify receipts with the recipient. Missing flags cannot rule out fraud.')
    section('Network patterns')
    if(!findings.length)paragraph(a.network?'No matching patterns.':'Network review unavailable in this snapshot.')
    for(const f of findings)item(kinds[f.kind]+'   /   '+f.score+'/100   /   '+f.priority+'   /   '+f.duration_seconds+'s',f.transfer_ids.join(', '))
    const pairs=rapidPairs(a.edges)
    if(pairs.length>=2){
      section('Additional review - rapid forwarding')
      paragraph('Separate screening rule. Comparable payments within three minutes may reflect ordinary settlements. Check the business purpose.')
      for(const {first,next,ms} of pairs)item(next.sender+' / '+first.id+' to '+next.id,ms/1000+' seconds')
    }
    section('Closing disputed balances')
    for(const n of a.nodes)item(n.id+'   /   '+bounds(n.retained),'Peer review  /  '+(n.behaviour?.status||'unavailable')+(n.behaviour?.anomaly_percentile!=null?'   /   Percentile '+n.behaviour.anomaly_percentile.toFixed(1):''))
    section('Transfer evidence')
    for(const e of a.edges)payment(e)
    section('Receipt checks')
    if(!evidence.length)paragraph('No receipt checks recorded.')
    for(const e of evidence)item(e.receipt_id+'   /   '+e.transaction_id+'   /   '+cash(e.amount_paise),e.mismatches.length?'Review '+e.mismatches.join(', '):'Fields agree. Authenticity remains unverified.')
  }
  section('Interpretation')
  paragraph('Results are for human review of synthetic ledgers. Scores prioritize patterns. Links and timestamps cannot prove who controls an account, the actual source of funds or criminal intent. Never sum exposure bounds across transactions or complaints.')
  pages.push(content)
  return encode(pages)
}
