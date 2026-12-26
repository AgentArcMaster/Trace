// Cross-complaint analysis runs locally over completed TRACE snapshots.
// A shared recipient is evidence of overlap. No joint flow of funds is inferred.
export const MAX_CASES=12
export const RAPID_MS=5*60*1000
const compare=(a,b)=>a<b?-1:a>b?1:0
const instant=tx=>Date.parse(tx.posted_at)
// Conservative millisecond identity also detects renamed copies and UTC offset changes.
const signature=tx=>[tx.sender,tx.recipient,instant(tx),tx.amount_paise].join(':')
const exposed=tx=>tx.exposure.maximum_paise>0
// Exact comparison even when the full payment approaches MAX_SAFE_INTEGER.
function similar(a,b){
  const first=BigInt(a.amount_paise),second=BigInt(b.amount_paise)
  return 4n*first<=5n*second&&5n*second<=6n*first
}

export function indexCases(records){
  if(!Array.isArray(records)||records.length<2||records.length>MAX_CASES)
    throw Error('Choose 2 to '+MAX_CASES+' different complaints.')
  const sources=new Set(),payments=new Set(),occurrences=new Map()
  const cases=records.map(({summary,analysis})=>{
    const ref=analysis.source_id
    const source=analysis.edges.find(tx=>tx.id===ref)
    if(!source||summary.source_id!==ref)throw Error('Missing or inconsistent source transfer.')
    if(sources.has(ref)||payments.has(signature(source)))
      throw Error('Repeated disputed payment or source ID ('+ref+'). Choose only one version of each complaint.')
    sources.add(ref)
    payments.add(signature(source))
    for(const tx of analysis.edges){
      const key=signature(tx)
      occurrences.set(key,(occurrences.get(key)||0)+1)
    }
    return {ref,title:summary.title,disputed_paise:analysis.disputed_paise,source}
  })
  cases.sort((a,b)=>instant(a.source)-instant(b.source)||compare(a.ref,b.ref))
  const bySource=new Map(records.map(r=>[r.analysis.source_id,r.analysis.edges]))
  const accounts=new Map()
  const unique=tx=>occurrences.get(signature(tx))===1
  for(const {ref,source} of cases){
    const edges=bySource.get(ref).filter(exposed)
    const recipients=new Set(edges.map(tx=>tx.recipient))
    // Do not link complainants by their own payments, including a refund.
    recipients.delete(source.sender)
    for(const account of recipients){
      const incoming=edges.filter(tx=>tx.recipient===account)
      const outgoing=edges.filter(tx=>tx.sender===account)
      let rapid=null
      for(const from of incoming){
        if(!unique(from))continue
        const to=outgoing.find(tx=>unique(tx)&&tx.recipient!==from.sender&&
          instant(tx)>instant(from)&&instant(tx)-instant(from)<=RAPID_MS&&similar(from,tx))
        if(to){
          rapid={received:from.id,sent:to.id,delay_ms:instant(to)-instant(from)}
          break
        }
      }
      const repeated=[...incoming,...outgoing].filter(tx=>!unique(tx)).map(tx=>tx.id)
      if(!accounts.has(account))accounts.set(account,[])
      accounts.get(account).push({ref,incoming,outgoing,rapid,repeated})
    }
  }
  const links=[]
  for(const [account,visits] of accounts){
    if(visits.length<2)continue
    const rapid_count=visits.filter(v=>v.rapid).length
    links.push({account,visits,rapid_count})
  }
  links.sort((a,b)=>b.rapid_count-a.rapid_count||b.visits.length-a.visits.length||compare(a.account,b.account))
  return {cases,links}
}

// A connector joins every pair of its visible complaints. Preserve parallel
// connectors so removing one never hides a surviving independent route.
function graph(refs,active,omit){
  const adj=new Map(refs.map(id=>[id,[]]))
  for(const {account,refs:members} of active){
    if(account===omit)continue
    for(const from of members)for(const to of members)
      if(from!==to)adj.get(from).push({account,to})
  }
  return adj
}
function components(adj){
  const seen=new Set(),groups=[],isolated=[]
  let pairs=0
  for(const start of adj.keys()){
    if(seen.has(start))continue
    seen.add(start)
    const group=[start]
    for(const key of group)for(const {to} of adj.get(key)){
      if(seen.has(to))continue
      seen.add(to)
      group.push(to)
    }
    if(group.length>1)groups.push(group)
    else isolated.push(start)
    pairs+=group.length*(group.length-1)/2
  }
  return {groups,isolated,pairs}
}

export function connect(index,{context=false,excluded=[]}={}){
  const refs=index.cases.map(row=>row.ref)
  const blocked=new Set(excluded)
  const active=[]
  for(const {account,visits} of index.links){
    if(blocked.has(account))continue
    const ids=visits.filter(v=>context||v.rapid).map(v=>v.ref)
    if(ids.length>1)active.push({account,refs:ids})
  }
  const result=components(graph(refs,active))
  // Only the sole connector for a pair can affect reachability. At most
  // 66 such candidates for twelve complaints, even with many shared payees.
  const witnesses=new Map()
  for(const {account,refs:ids} of active){
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
      const pair=ids[i]+':'+ids[j]
      witnesses.set(pair,witnesses.has(pair)?null:account)
    }
  }
  const check=new Set(witnesses.values())
  for(const link of active){
    link.pairs_lost=check.has(link.account)?
      result.pairs-components(graph(refs,active,link.account)).pairs:0
  }
  return {...result,active,context,excluded:[...blocked],refs}
}

// Breadth-first search returns one shortest sequence of shared accounts.
// Each hop is an association between complaints, never a payment direction.
export function pathBetween(result,from,to){
  const adj=graph(result.refs,result.active)
  if(!adj.has(from)||!adj.has(to))return []
  const paths=new Map([[from,[]]]),queue=[from]
  for(const ref of queue){
    if(ref===to)return paths.get(ref)
    for(const edge of adj.get(ref)){
      if(paths.has(edge.to))continue
      paths.set(edge.to,[...paths.get(ref),{from:ref,...edge}])
      queue.push(edge.to)
    }
  }
  return []
}

export function linkReport(index,result,from,to){
  return {
    version:'trace-links-v1',created_at:new Date().toISOString(),
    rapid_window_ms:RAPID_MS, ...index, ...result,
    selected_path:{from,to,hops:pathBetween(result,from,to)},
    caveats:[
      'Synthetic data only. Matches require stable account IDs across complaints.',
      'Links show shared recipients. A later debit cannot establish the origin of its funds or control of an account.',
      'Only active links determine groups. All overlaps, including excluded ones, are retained for audit.',
      'Each exposure range belongs to a separate investigation. Do not add ranges or infer a combined loss.'
    ]
  }
}
