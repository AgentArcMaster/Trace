// A separate ledger generator for evaluation. No training data, model weights,
// scores, or user records enter the construction of a scenario or its label.
export const families=[
  {key:'pool',name:'Pooled relays',positive:true},
  {key:'split',name:'Split forwarding',positive:true},
  {key:'loop',name:'Circular routing',positive:true},
  {key:'payroll',name:'Recurring payroll',positive:false},
  {key:'settle',name:'Merchant settlements',positive:false},
  {key:'vendor',name:'Supplier payouts',positive:false},
  {key:'refund',name:'Reimbursement loops',positive:false},
  {key:'retail',name:'Everyday purchases',positive:false}
]
export const seed=27062026
export const perFamily=50
export const size=families.length*perFamily

function sampler(id){
  let state=(seed+Math.imul(id,0x9e3779b9))>>>0
  return (a,b)=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0
    return a+Math.floor(state/4294967296*(b-a+1))
  }
}

// IDs are one-based. Every block of eight contains one of each family.
export function example(id){
  if(!Number.isInteger(id)||id<1||id>size)throw RangeError('Unknown validation case')
  const family=families[(id-1)%families.length],rand=sampler(id)
  const kind=family.key
  const rows=[],prior=[],legs=[]
  const accounts=new Set()
  const stamp=Date.UTC(2026,0,1)+id*86400000
  function post(sender,recipient,amount_paise,ms){
    accounts.add(sender)
    accounts.add(recipient)
    rows.push({sender,recipient,amount_paise,posted_at:new Date(stamp+ms).toISOString()})
  }
  // One in five tagged shops starts with 1–3 receipts. A prior relationship
  // and the current sale can still bring the count up to five.
  const shop='STORE_40'
  const sparse=Math.floor((id-1)/families.length)%5===0
  for(let j=0;j<=40;j++){
    const store='STORE_'+j, n=store===shop&&sparse?rand(1,3):rand(6,14)
    let total=0
    for(let k=0;k<n;k++){
      const amount=rand(20,950)*100
      total+=amount
      post('CUSTOMER_'+rand(1,120),store,amount,-(j+2)*3600000+k*90000)
    }
    const payees=rand(1,3)
    for(let k=0;k<payees;k++){
      post(store,'VENDOR_'+rand(1,12),Math.floor(total*rand(35,95)/(100*payees)),
        -(j+2)*3600000+n*90000+rand(0,650)*1000+k)
    }
  }
  // Millisecond tie-breaks keep the order at shared accounts unambiguous.
  const leg=(a,b,value,seconds,repeat)=>{
    legs.push([a,b,value,seconds*1000+legs.length+1])
    if(rand(1,100)<=repeat)prior.push([a,b,Math.floor(value*rand(55,110)/100)])
  }
  const sale=rand(20,850)*100
  leg('HUB',shop,sale,rand(3,570),25)
  let funded=sale
  const unit=rand(2000,22000)*100
  if(kind==='loop'||kind==='refund'){
    const loop=kind==='loop',length=rand(3,5)
    const delay=loop?rand(8,200):rand(45,700)
    const repeated=loop?rand(0,30):rand(15,95)
    let current=unit,at=0
    funded+=current
    for(let i=0;i<length;i++){
      at+=rand(5,delay)
      leg(i?'A'+i:'HUB',i+1===length?'HUB':'A'+(i+1),current,at,repeated)
      current=Math.floor(current*rand(loop?83:65,100)/100)
    }
  }else{
    // Each row specifies the width, spacing, prior relationship rate,
    // minimum relative amount and chance of a second payment in percent.
    const [width,spacing,repeat,min,forward]={
      pool:[rand(2,5),rand(12,140),rand(0,35),75,100],
      split:[rand(3,6),rand(8,105),rand(0,25),54,rand(64,100)],
      payroll:[rand(3,6),rand(3,45),rand(60,100),70,15],
      settle:[rand(2,5),rand(7,120),rand(20,100),70,100],
      vendor:[rand(3,6),rand(35,240),rand(10,85),20,30],
      retail:[rand(1,3),rand(90,850),rand(0,60),12,0]
    }[kind]
    let at=0
    for(let i=1;i<=width;i++){
      const value=Math.floor(unit*rand(min,100)/100)
      at+=rand(3,spacing)
      funded+=value
      leg('HUB','A'+i,value,at,repeat)
      if(rand(1,100)<=forward){
        const pool=kind==='settle'||kind==='pool'
        const fast=pool||kind==='split'
        const amount=Math.floor(value*rand(fast?75:10,100)/100)
        leg('A'+i,pool?'POOL':'OUT'+i,amount,at+rand(8,fast?235:520),repeat)
      }
    }
  }
  prior.forEach(([a,b,n],i)=>post(a,b,n,-86400000*4+i*60000))
  post('SOURCE','HUB',funded,0)
  for(const leg of legs)post(...leg)
  rows.sort((a,b)=>a.posted_at<b.posted_at?-1:a.posted_at>b.posted_at?1:0)
  let source_id
  rows.forEach((tx,i)=>{
    tx.id='T'+(i+1)
    if(tx.sender==='SOURCE')source_id=tx.id
  })
  // Fund only the minimum opening balances needed to keep every prefix
  // solvent, plus a random pre-existing balance at the first recipient.
  const opening=Object.fromEntries([...accounts].map(a=>[a,0]))
  const balances={...opening}
  for(const {sender:a,recipient:b,amount_paise:n} of rows){
    balances[a]-=n
    balances[b]+=n
    opening[a]=Math.max(opening[a],-balances[a])
  }
  opening.HUB+=rand(0,unit)
  const ledger={title:'Synthetic ledger '+id,source_id,disputed_paise:funded,
    opening_balances_paise:opening,transactions:rows}
  return {family,shop,ledger}
}

export function metrics(rows,field){
  let tp=0,tn=0,fp=0,fn=0
  for(const row of rows){
    if(row.positive)row[field]?tp++:fn++
    else row[field]?fp++:tn++
  }
  const ratio=(n,d)=>d?n/d:null
  return {tp,tn,fp,fn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),
    f1:ratio(2*tp,2*tp+fp+fn),fpr:ratio(fp,fp+tn)}
}

// Second baseline. Look only at traced payments, before scoring or
// grouping. Two different accounts must each forward a comparable amount.
export function rapidRule(edges){
  const seen=new Set()
  for(const [i,first] of edges.entries()){
    for(let j=i+1;j<edges.length;j++){
      const next=edges[j],ms=Date.parse(next.posted_at)-Date.parse(first.posted_at)
      if(ms>180000)break
      if(ms<=0||next.sender!==first.recipient)continue
      const a=BigInt(first.amount_paise),b=BigInt(next.amount_paise)
      if(4n*a<=5n*b&&5n*b<=6n*a)seen.add(next.sender)
      if(seen.size>=2)return true
    }
  }
  return false
}

export function decisions(analysis,shop){
  const patterns=analysis.network.patterns
  const reviewed=patterns.filter(p=>p.priority==='review')
  const involvesShop=p=>p.accounts.includes(shop)
  const merchant=analysis.nodes.find(n=>n.id===shop)
  if(!merchant?.behaviour)throw Error('Missing merchant control')
  return {
    rules:patterns.length>0,rapid:rapidRule(analysis.edges),trace:reviewed.length>0,score:patterns[0]?.score??null,
    shopRules:patterns.some(involvesShop),shopTrace:reviewed.some(involvesShop),
    behaviour:merchant.behaviour.status
  }
}
