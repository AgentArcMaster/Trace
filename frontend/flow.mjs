// Time-expanded payment graph. Every change of state moves value forward in time.
// All capacities, flow values and balances use integer paise.
const inlet=0, outlet=1
function residualNetwork(size, arcs) {
  const adj=Array.from({length:size},()=>[])
  const edges=arcs.map(([u,v,capacity])=>{
    const f={to:v,left:capacity}, r={to:u,left:0}
    f.back=r
    r.back=f
    adj[u].push(f)
    adj[v].push(r)
    return f
  })

  // Dinic blocking flows, including reverse arcs so earlier choices can be undone.
  function send(start,end,limit) {
    let sent=0
    const level=new Int32Array(size), next=new Int32Array(size)
    function advance(u,n) {
      if(u===end)return n
      for(;next[u]<adj[u].length;next[u]++){
        const e=adj[u][next[u]]
        if(!e.left || level[e.to]!==level[u]+1)continue
        const flow=advance(e.to,Math.min(n,e.left))
        if(flow){
          e.left-=flow
          e.back.left+=flow
          return flow
        }
      }
      return 0
    }
    while(sent<limit){
      level.fill(-1)
      level[start]=0
      const queue=[start]
      for(const u of queue){
        for(const e of adj[u])if(e.left && level[e.to]===-1){
          level[e.to]=level[u]+1
          queue.push(e.to)
        }
      }
      if(level[end]===-1)break
      next.fill(0)
      let delta
      while(sent<limit && (delta=advance(start,limit-sent)))sent+=delta
    }
    return sent
  }
  return {edges,send}
}

export function buildFlow(ledger,checkTime=()=>{}) {
  const amount=ledger.disputed_paise
  const balances=new Map(Object.entries(ledger.opening_balances_paise))
  const arcs=[], last=new Map(), payments=new Map(), terminal=new Map(), seen=new Set()
  let size=2
  function arc(u,v,c){
    arcs.push([u,v,Math.min(amount,c)])
    return arcs.length-1
  }
  function state(account,carry){
    const id=size++
    if(last.has(account)&&carry)arc(last.get(account),id,carry)
    last.set(account,id)
    return id
  }
  for(const tx of ledger.transactions){
    const {sender,recipient,amount_paise:value}=tx
    const previous=balances.get(recipient)
    balances.set(sender,balances.get(sender)-value)
    balances.set(recipient,previous+value)
    if(tx.id===ledger.source_id){
      payments.set(tx,arc(inlet,state(recipient,0),amount))
      seen.add(sender)
      seen.add(recipient)
    }else if(last.has(sender)){
      if(payments.size>=250)throw Error('More than 250 connected transfers. Shorten the complete window.')
      payments.set(tx,arc(last.get(sender),state(recipient,previous),value))
      seen.add(recipient)
      if(balances.get(sender))state(sender,balances.get(sender))
      else last.delete(sender)
    }
  }
  for(const [key,u] of last)terminal.set(key,arc(u,outlet,balances.get(key)))
  const base=residualNetwork(size,arcs)
  if(base.send(inlet,outlet,amount)!==amount)throw Error('The ledger cannot explain the dispute.')
  const initial=base.edges.map(e=>e.back.left)

  // The difference between complete allocations is a circulation. Increasing
  // u→v requires a residual return path v→u, decreasing it requires u→v.
  // Exclude both directions of the chosen arc from that return path.
  function extreme(i,high,full=false) {
    const [u,v,cap]=arcs[i], available=high?cap-initial[i]:initial[i]
    if(!available)return full?initial:initial[i]
    const {edges,send}=residualNetwork(size,arcs)
    edges.forEach((e,j)=>{e.left-=initial[j];e.back.left=initial[j]})
    edges[i].left=edges[i].back.left=0
    const value=initial[i]+(high?send(v,u,available):-send(u,v,available))
    if(!full)return value
    return edges.map((e,j)=>j===i?value:e.back.left)
  }
  function bounds(i){
    checkTime()
    if(i===undefined)return {minimum_paise:0,maximum_paise:0}
    return {minimum_paise:extreme(i,false),maximum_paise:extreme(i,true)}
  }
  return {
    analyse(){
      return {
        edges:Array.from(payments,([tx,i])=>({...tx,exposure:bounds(i)})),
        nodes:Array.from(seen,id=>({id,closing_balance_paise:balances.get(id),retained:bounds(terminal.get(id))}))
      }
    },
    explain(transaction){
      const index=Array.from(payments).find(([tx])=>tx.id===transaction)?.[1]
      if(index===undefined)throw Error('Transfer outside this trace.')
      const low=extreme(index,false,true), high=extreme(index,true,true)
      return Array.from(payments,([tx,i])=>({id:tx.id,low:low[i],high:high[i]}))
    }
  }
}
