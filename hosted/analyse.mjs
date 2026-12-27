import {buildFlow} from '../frontend/flow.mjs'
import {reviewNetwork} from './network.mjs'

const names=['rapid_outflow_share','outflow_share','largest_payer_share','payees_per_receipt']
const validID=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id)
const money=n=>Number.isSafeInteger(n)&&n>=0
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const check=(ok,message)=>{if(!ok)throw Error(message)}
function instant(text){
  const parts=typeof text==='string'&&/^(\d{4})-(\d\d)-(\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(text)
  const ms=Date.parse(text)
  check(parts&&Number.isFinite(ms)&&+parts[1]>0&&+parts[3]<=new Date(Date.UTC(+parts[1],+parts[2],0)).getUTCDate(),
    'Use valid ISO timestamps with an offset and at most millisecond precision.')
  return ms
}
export function validate(ledger) {
  check(exact(ledger,['title','source_id','disputed_paise','opening_balances_paise','transactions']),'Expected a TRACE ledger. Download Sample JSON for the format.')
  const {title,source_id,disputed_paise,opening_balances_paise:initial,transactions:rows}=ledger
  check(typeof title==='string' && title.trim() && title.length<=100,'Choose a title with 1 to 100 characters.')
  check(validID(source_id)&&money(disputed_paise)&&disputed_paise>0&&disputed_paise<=2000000000,'Check the source ID and disputed amount (1 paise to ₹2 crore).')
  check(initial&&typeof initial==='object'&&!Array.isArray(initial),'Provide opening balances.')
  const balances=new Map(Object.entries(initial))
  check(balances.size>=2&&balances.size<=2000,'Use 2 to 2,000 accounts on the hosted service.')
  for(const [key,n] of balances)check(validID(key)&&money(n),'Invalid account ID or opening balance.')
  check(Array.isArray(rows)&&rows.length&&rows.length<=10000,'Use 1 to 10,000 transfers on the hosted service.')
  const ids=new Set(), times=new Map()
  for(const row of rows){
    check(exact(row,['id','sender','recipient','amount_paise','posted_at']),'Unexpected transfer format.')
    const {sender,recipient,id,amount_paise:n,posted_at}=row
    check(validID(id)&&!ids.has(id),'Use unique IDs of up to 48 letters, digits, underscores or hyphens.')
    check(sender!==recipient&&balances.has(sender)&&balances.has(recipient),'Unknown account or self-transfer at '+id)
    check(money(n)&&n>0,'Enter a positive integer amount in paise for '+id)
    if(id===source_id)check(n>=disputed_paise,'Dispute exceeds the source payment.')
    ids.add(id)
    times.set(id,instant(posted_at))
  }
  check(ids.has(source_id),'Source transfer not found.')
  rows.sort((a,b)=>times.get(a.id)-times.get(b.id))
  const latest=new Map()
  for(const {id,sender,recipient,amount_paise:n} of rows){
    for(const key of [sender,recipient]){
      check(latest.get(key)!==times.get(id),'Ambiguous posting order at '+id+'. Change the time by at least a second.')
      latest.set(key,times.get(id))
    }
    check(balances.get(sender)>=n,'Insufficient funds at '+id+'. Check the transfer amount or posting order.')
    check(money(balances.get(recipient)+n),'Balance exceeds supported precision at '+id)
    balances.set(recipient,balances.get(recipient)+n)
    balances.set(sender,balances.get(sender)-n)
  }
}

// Seeded isolation trees. Shorter average leaf paths mean easier isolation.
// Ranking by path length is equivalent to ranking by the normalised score
// because all samples in a forest have the same size.
function isolationPaths(reference,candidates,checkTime){
  let seed=42
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const size=Math.min(256,reference.length), depth=Math.ceil(Math.log2(size))
  const correction=n=>n<2?0:n===2?1:2*(Math.log(n-1)+0.5772156649)-2*(n-1)/n
  function grow(rows,d){
    if(d>=depth||rows.length<2)return d+correction(rows.length)
    let fields=[0,1,2,3]
    while(fields.length){
      const f=fields.splice(Math.floor(random()*fields.length),1)[0]
      const values=rows.map(row=>row[f]), min=Math.min(...values), max=Math.max(...values)
      if(min===max)continue
      const threshold=min+(max-min)*random(), left=[], right=[]
      for(const row of rows)(row[f]<=threshold?left:right).push(row)
      if(left.length&&right.length)return {f,threshold,left:grow(left,d+1),right:grow(right,d+1)}
    }
    return d+correction(rows.length)
  }
  const population=reference.concat(candidates), lengths=new Float64Array(population.length)
  for(let k=0;k<100;k++){
    checkTime()
    const sample=reference.slice()
    for(let i=0;i<size;i++){
      const j=i+Math.floor(random()*(sample.length-i))
      const row=sample[i]; sample[i]=sample[j]; sample[j]=row
    }
    const tree=grow(sample.slice(0,size),0)
    population.forEach((row,i)=>{
      let node=tree
      while(typeof node!=='number')node=row[node.f]<=node.threshold?node.left:node.right
      lengths[i]+=node
    })
  }
  return lengths
}

function profile(rows,source,nodes,edges,checkTime){
  const recipients=new Set(edges.map(e=>e.recipient))
  const histories=new Map()
  function history(key){
    if(!histories.has(key))histories.set(key,{in:0,out:0,n:0,fast:0,payers:new Map(),payees:new Set(),queue:[],head:0})
    return histories.get(key)
  }
  const cutoff=Date.parse(source.posted_at)
  for(const {sender,recipient,posted_at,amount_paise:amount} of rows){
    const ms=Date.parse(posted_at)
    if(ms<cutoff||recipients.has(sender)){
      const h=history(sender)
      h.out+=amount
      h.payees.add(recipient)
      let debit=amount
      while(h.head<h.queue.length&&debit){
        const item=h.queue[h.head]
        if(ms-item.ms>300000){h.head++;continue}
        const n=Math.min(debit,item.left)
        h.fast+=n;item.left-=n;debit-=n
        if(!item.left)h.head++
      }
    }
    if(ms<cutoff||recipients.has(recipient)){
      const h=history(recipient)
      h.n++;h.in+=amount
      h.payers.set(sender,(h.payers.get(sender)||0)+amount)
      h.queue.push({ms,left:amount})
    }
  }
  const vector=h=>[h.fast/h.in,Math.min(1,h.out/h.in),Math.max(...h.payers.values())/h.in,h.payees.size/h.n]
  const reference=Array.from(histories.keys()).sort()
    .filter(key=>key!==source.sender&&!recipients.has(key)&&history(key).n>=5)
    .map(key=>vector(history(key)))
  const peers=reference.length, candidates=[]
  for(const node of nodes){
    node.behaviour=null
    if(!recipients.has(node.id))continue
    const h=history(node.id)
    node.behaviour={receipts:h.n,anomaly_percentile:null,comparisons:[],
      status:h.n<5?'insufficient_history':'insufficient_peers'}
    if(h.n>=5&&peers>=32)candidates.push(node)
  }
  if(!candidates.length)return peers
  const vectors=candidates.map(node=>vector(history(node.id)))
  const scores=isolationPaths(reference,vectors,checkTime)
  const medians=names.map((_,i)=>{
    const col=reference.map(row=>row[i]).sort((a,b)=>a-b)
    return (col[Math.floor((peers-1)/2)]+col[Math.floor(peers/2)])/2
  })
  candidates.forEach(({behaviour:b},i)=>{
    const rank=scores.slice(0,peers).filter(x=>x>scores[peers+i]).length*100/peers
    b.status=rank>=95?'review':'typical'
    b.anomaly_percentile=+rank.toFixed(3)
    b.comparisons=names.map((feature,j)=>({feature,observed:+vectors[i][j].toFixed(5),peer_median:+medians[j].toFixed(5)}))
  })
  return peers
}

export function analyse(ledger,checkTime=()=>{}){
  validate(ledger)
  const {source_id,disputed_paise,transactions:rows,title}=ledger
  checkTime()
  const {edges,nodes}=buildFlow(ledger,checkTime).analyse()
  const peers=profile(rows,edges[0],nodes,edges,checkTime)
  checkTime()
  const network=reviewNetwork(rows,edges)
  checkTime()
  return {
    summary:{id:crypto.randomUUID().replaceAll('-',''),created_at:new Date().toISOString(),
      title,source_id,disputed_paise,accounts:nodes.length,transfers:edges.length},
    analysis:{source_id,disputed_paise,as_of:rows.at(-1).posted_at,peers,nodes,edges,network,caveats:[
      'Network scores rank patterns using synthetic training data. They do not measure fraud probability.',
      'Bounds assume a complete ledger and a single dispute. Never add marginal maxima.',
      'The hosted isolation forest uses its own seeded trees. Scores are exploratory and may differ from scikit-learn.',
      'Receipt matches indicate consistency only. All decisions require human review.'
    ]},evidence:[]
  }
}
