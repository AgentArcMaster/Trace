// Keep one chronological example per intermediary. This is a case-level
// screening rule, independent of the learned pattern scores.
export function rapidPairs(edges){
  const pairs=new Map()
  for(const [i,first] of edges.entries()){
    if(pairs.has(first.recipient))continue
    const start=Date.parse(first.posted_at)
    for(let j=i+1;j<edges.length;j++){
      const next=edges[j],ms=Date.parse(next.posted_at)-start
      if(ms>180000)break
      if(ms<=0||next.sender!==first.recipient)continue
      const a=BigInt(first.amount_paise),b=BigInt(next.amount_paise)
      if(4n*a<=5n*b&&5n*b<=6n*a){
        pairs.set(next.sender,{first,next,ms})
        break
      }
    }
  }
  return [...pairs.values()]
}
