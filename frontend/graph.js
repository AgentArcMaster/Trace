import { money } from './common.js'

// A node is placed in the next column on its first receipt. Later payments
// can cross columns or return to an existing node. Times stay in ledger order.
export function drawGraph(root, edges, selected, choose) {
  const mobile = root.parentElement.clientWidth < 620
  const rank = new Map([[edges[0].sender,0]])
  const layers=[[edges[0].sender]]
  const credits = new Map()
  for(const tx of edges) {
    if(!rank.has(tx.recipient)) {
      const level=rank.get(tx.sender)+1
      rank.set(tx.recipient,level)
      ;(layers[level]??=[]).push(tx.recipient)
    }
    credits.set(tx.recipient,(credits.get(tx.recipient)||0)+tx.amount_paise)
  }
  const depth=layers.length, breadth=Math.max(...layers.map(layer=>layer.length))
  const w=Math.max(root.parentElement.clientWidth,mobile?breadth*103:depth*158)
  const h=mobile?depth*135:Math.max(380,breadth*136)
  root.style.height=h+'px'
  root.style.width=w+'px'
  const points=new Map()
  layers.forEach((layer,i)=>layer.forEach((id,j)=>{
    const x=mobile?(j+.5)*w/layer.length:76+i*(w-152)/(depth-1)
    const y=mobile?65+i*(h-130)/(depth-1):(j+.5)*h/layer.length
    points.set(id,{x,y})
  }))
  const paths=edges.map(({sender,recipient},i)=>{
    const {x,y}=points.get(sender), end=points.get(recipient)
    const midX=(x+end.x)/2, midY=(y+end.y)/2
    // Bend return paths away from the original outgoing transfer.
    const bend=rank.get(recipient)<=rank.get(sender)?(i%2?1:-1)*56:0
    const path=mobile?`M${x} ${y} C${x+bend} ${midY} ${end.x+bend} ${midY} ${end.x} ${end.y}`:
      `M${x} ${y} C${midX} ${y+bend} ${midX} ${end.y+bend} ${end.x} ${end.y}`
    const active=sender===selected||recipient===selected
    return `<path class="path ${active?'active':''}" d="${path}"/>`+(active?`<path class="flow-dot" d="${path}"/>`:'')
  })
  root.innerHTML=`<svg width="${w}" height="${h}" aria-hidden="true">${paths.join('')}</svg>`
  for(const [id,pos] of points){
    const btn=document.createElement('button')
    btn.type='button'
    btn.className='vertex'+(id===selected?' selected':'')
    btn.style.left=pos.x+'px'
    btn.style.top=pos.y+'px'
    btn.setAttribute('aria-pressed',String(id===selected))
    const label=document.createElement('b')
    label.textContent=id
    const core=document.createElement('span')
    core.className='core'
    const value=document.createElement('small')
    value.textContent=credits.has(id)?money(credits.get(id)):'Source'
    btn.append(label,core,value)
    btn.title=id+' · '+value.textContent
    btn.onclick=e=>choose(id,e.detail===0)
    root.append(btn)
  }
}
