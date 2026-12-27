// Counterpart of trace_api/network.py for the stateless hosted service.
import networkModel from '../shared/network-model.json' with {type:'json'}

const BURST_MS=600000, LOOP_MS=1800000, RAPID_MS=180000
const networkKinds=['relay','cycle','fan_out','fan_in']
function appendTo(map,key,value){
  if(!map.has(key))map.set(key,[])
  map.get(key).push(value)
}
function* structures(edges,ms){
  const outgoing=new Map(), incoming=new Map(), routes=new Map()
  for(const [j,e] of edges.entries()){
    const earlier=incoming.get(e.sender)||[]
    for(let p=earlier.length-1;p>=0;p--){
      const i=earlier[p]
      if(ms[j]-ms[i]>BURST_MS)break
      if(edges[i].sender!==e.recipient)appendTo(routes,edges[i].sender+':'+e.recipient,[i,j])
    }
    appendTo(outgoing,e.sender,j)
    appendTo(incoming,e.recipient,j)
  }
  for(const [kind,groups,field] of [['fan_out',outgoing,'recipient'],['fan_in',incoming,'sender']]){
    for(const group of groups.values()){
      let start=0
      while(start<group.length){
        let end=start+1
        while(end<group.length&&ms[group[end]]-ms[group[start]]<=BURST_MS)end++
        const ids=group.slice(start,end)
        if(new Set(ids.map(i=>edges[i][field])).size>=3){
          yield [kind,ids]
          start=end
        }else start++
      }
    }
  }
  for(const pairs of routes.values()){
    const active=new Map()
    let best=[]
    for(const [i,j] of pairs){
      const key=edges[i].recipient
      if(!active.has(key)||i>active.get(key)[0])active.set(key,[i,j])
      for(const [k,[first]] of active)if(ms[j]-ms[first]>BURST_MS)active.delete(k)
      if(active.size*2>best.length)best=Array.from(active.values()).flat().sort((a,b)=>a-b)
    }
    if(best.length>=4)yield ['relay',best]
  }
  for(const [j,close] of edges.entries()){
    const start=close.recipient,end=close.sender
    const reached=new Map([[start,[]]])
    for(let i=0;i<j;i++){
      const tx=edges[i]
      if(ms[j]-ms[i]>LOOP_MS||!reached.has(tx.sender)||reached.has(tx.recipient))continue
      if(tx.recipient===end&&tx.sender===start)continue
      reached.set(tx.recipient,[...reached.get(tx.sender),i])
      if(tx.recipient===end){
        yield ['cycle',[...reached.get(end),j]]
        break
      }
    }
  }
}

export function reviewNetwork(rows,edges){
  const ms=edges.map(t=>Date.parse(t.posted_at))
  const pair=t=>t.sender+':'+t.recipient
  const prior=new Set()
  for(const t of rows){
    if(Date.parse(t.posted_at)>=ms[0])break
    prior.add(pair(t))
  }
  function comparable(i,j){
    const a=edges[i],b=edges[j]
    if(a.recipient!==b.sender||ms[j]<=ms[i]||ms[j]-ms[i]>RAPID_MS)return false
    const left=BigInt(a.amount_paise),right=BigInt(b.amount_paise)
    return 4n*left<=5n*right&&5n*right<=6n*left
  }
  const patterns=[]
  for(const [kind,ids] of structures(edges,ms)){
    const chosen=ids.map(i=>edges[i]), amounts=chosen.map(e=>e.amount_paise)
    const duration=ms[ids.at(-1)]-ms[ids[0]]
    const support=new Set()
    let hits=[]
    if(kind==='fan_out'||kind==='fan_in'){
      const step=kind==='fan_out'?1:-1
      for(const i of ids){
        let match=false
        for(let j=i+step;j>=0&&j<edges.length;j+=step){
          if(!support.has(j)&&(step>0?comparable(i,j):comparable(j,i))){
            support.add(j)
            match=true
            break
          }
        }
        hits.push(match)
      }
    }else if(kind==='cycle'){
      hits=ids.slice(1).map((j,k)=>comparable(ids[k],j))
    }else{
      const first=chosen[0].sender, via=new Map()
      for(const i of ids)if(edges[i].sender===first)via.set(edges[i].recipient,i)
      hits=ids.filter(j=>edges[j].sender!==first).map(j=>comparable(via.get(edges[j].sender),j))
    }
    const features={
      speed:1-duration/(kind==='cycle'?LOOP_MS:BURST_MS),
      similarity:Math.min(...amounts)/Math.max(...amounts),
      rapid_share:hits.filter(Boolean).length/hits.length,
      repeat_share:chosen.filter(t=>prior.has(pair(t))).length/chosen.length
    }
    let terms=0
    for(const key of Object.keys(features)){
      features[key]=Math.round(features[key]*10000)/10000
      terms+=networkModel.weights[key]*features[key]
    }
    const score=Math.round(100/(1+Math.exp(-(networkModel.intercept+terms))))
    patterns.push({kind,score,priority:score>=networkModel.threshold?'review':'context',
      accounts:Array.from(new Set(chosen.flatMap(t=>[t.sender,t.recipient]))),
      transfer_ids:chosen.map(t=>t.id),
      supporting_ids:edges.filter((_,i)=>support.has(i)&&!ids.includes(i)).map(t=>t.id),
      duration_seconds:duration/1000,features})
  }
  patterns.sort((a,b)=>{
    const order=b.score-a.score||networkKinds.indexOf(a.kind)-networkKinds.indexOf(b.kind)
    if(order)return order
    const x=a.transfer_ids.join(':'), y=b.transfer_ids.join(':')
    return x<y?-1:x>y?1:0
  })
  return {model:networkModel.version,threshold:networkModel.threshold,patterns,
    weights:networkModel.weights,intercept:networkModel.intercept}
}
