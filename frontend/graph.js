import { $, money } from './common.js'

const viewport=$('.viewport'), root=$('#network')
const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
const positions=new Map()
let zoom=1, dx=0, dy=0, focus=false, heat=false, drag=null, last, buttons=new Map(),autoFit=true
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const paint=(x,total)=>x===0?'zero':x<=total*.01?'small':x<=total*.25?'medium':'large'
const selectedKey=()=>last?.selected

function transform(){
  viewport.classList.toggle('zoomed',!autoFit)
  root.style.transform=`translate(${dx}px,${dy}px) scale(${zoom})`
  $('#zoom').textContent=Math.round(zoom*100)+'%'
}
function magnify(factor,x=viewport.clientWidth/2,y=viewport.clientHeight/2){
  autoFit=false
  const next=clamp(zoom*factor,.35,2.8)
  dx=x-(x-dx)*next/zoom
  dy=y-(y-dy)*next/zoom
  zoom=next
  transform()
}
function centre(){
  zoom=1;dx=dy=0;autoFit=true
  transform()
}
export function resetMap(){
  positions.clear()
  focus=false
  centre()
}
function redraw(){if(last)drawGraph(last)}
$('#out').onclick=()=>magnify(1/1.2)
$('#in').onclick=()=>magnify(1.2)
$('#fit').onclick=()=>{resetMap();redraw()}
$('#focus').onclick=()=>{focus=!focus;positions.clear();centre();redraw()}
for(const id of ['heat','amounts'])$('#'+id).onclick=()=>{heat=id==='heat';redraw()}
viewport.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.shiftKey)return
  e.preventDefault()
  const rect=viewport.getBoundingClientRect()
  magnify(Math.exp(-clamp(e.deltaY||e.deltaX,-100,100)*.002),e.clientX-rect.left,e.clientY-rect.top)
},{passive:false})
viewport.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary)return
  const btn=e.target.closest('.vertex')
  if(e.pointerType==='touch'&&!btn&&autoFit&&!viewport.classList.contains('overflowing'))return
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,btn,moved:false,pan:[dx,dy]}
  if(btn)drag.point={...btn.point}
}
viewport.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id||!e.buttons)return
  const x=e.clientX-drag.x, y=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(x,y)<5)return
  if(!drag.moved){
    autoFit=false
    viewport.setPointerCapture(e.pointerId)
    viewport.classList.add('moving')
    drag.moved=true
  }
  if(drag.btn){
    const {point,btn}=drag
    btn.point={x:point.x+x/zoom,y:point.y+y/zoom}
    positions.set(btn.key,btn.point)
    place(btn)
    paths()
  }else{
    dx=drag.pan[0]+x;dy=drag.pan[1]+y
    transform()
  }
}
function endDrag(){drag=null;viewport.classList.remove('moving')}
viewport.onpointerup=viewport.onpointercancel=viewport.onlostpointercapture=endDrag
viewport.addEventListener('pointerleave',()=>{if(!drag?.moved)endDrag()})

function revealPoint(point){
  const x=point.x*zoom+dx, y=point.y*zoom+dy
  const width=viewport.clientWidth, height=viewport.clientHeight
  if(x<50||x>width-50)dx+=width/2-x
  if(y<50||y>height-50)dy+=height/2-y
}

function place(button){
  button.style.left=button.point.x+'px'
  button.style.top=button.point.y+'px'
}
let visible=[], vertical=false
function paths(){
  const parallel=new Map()
  svg.innerHTML=visible.map(({sender,recipient},i)=>{
    const {x,y}=buttons.get(sender).point, end=buttons.get(recipient).point
    const key=[sender,recipient].sort().join(':')
    const copy=parallel.get(key)||0
    parallel.set(key,copy+1)
    const bend=copy?(copy%2?1:-1)*Math.ceil(copy/2)*45:0
    const mx=(x+end.x)/2, my=(y+end.y)/2
    const side=vertical?Math.abs(y-end.y)<35:Math.abs(x-end.x)>=35
    const path=side?`M${x} ${y} C${mx} ${y+bend} ${mx} ${end.y+bend} ${end.x} ${end.y}`:
      `M${x} ${y} C${x+bend} ${my} ${end.x+bend} ${my} ${end.x} ${end.y}`
    const active=sender===selectedKey()||recipient===selectedKey()
    const hue=heat?buttons.get(recipient).dataset.tone:''
    // Position the direction mark on the curve, away from node labels.
    const angle=Math.atan2((side?2:1)*(end.y-y),(side?1:2)*(end.x-x))*180/Math.PI
    const arrow=`<path class="direction" transform="translate(${mx+(side?0:bend*.75)} ${my+(side?bend*.75:0)}) rotate(${angle})" d="M-4 -3.5 1 0 -4 3.5"/>`
    return `<path class="path ${active?'active':''}" data-tone="${hue}" d="${path}"/>`+arrow+
      `<path class="flow-dot" style="animation-delay:-${i%6*.35}s" d="${path}"/>`
  }).join('')
}

export function drawGraph(options){
  const {edges,selected,choose,nodes,dispute}=options
  last=options
  const width=viewport.clientWidth, height=viewport.clientHeight
  if(!width||!height)return
  const mobile=width<620
  if(mobile!==vertical){resetMap();vertical=mobile}
  const first=edges[0].sender
  const depth=new Map([[first,0]]), credits=new Map(), shown=new Set([selected])
  for(const tx of edges){
    if(!depth.has(tx.recipient))depth.set(tx.recipient,depth.get(tx.sender)+1)
    credits.set(tx.recipient,(credits.get(tx.recipient)||0)+tx.amount_paise)
    if(tx.sender===selected)shown.add(tx.recipient)
    if(tx.recipient===selected)shown.add(tx.sender)
  }
  visible=edges.filter(t=>!focus||t.sender===selected||t.recipient===selected)
  const groups=new Map()
  for(const [key,level] of depth){
    if(focus&&!shown.has(key))continue
    if(!groups.has(level))groups.set(level,[])
    groups.get(level).push(key)
  }
  const layers=[...groups.values()], breadth=Math.max(...layers.map(l=>l.length))
  const w=Math.max(width,mobile?breadth*102:layers.length*147)
  const h=Math.max(height,mobile?layers.length*116:breadth*125)
  if(autoFit){
    zoom=Math.max(.65,Math.min(1,width/w,height/h))
    dx=(width-w*zoom)/2
    dy=(height-h*zoom)/2
  }
  root.style.width=w+'px'
  root.style.height=h+'px'
  svg.setAttribute('width',w)
  svg.setAttribute('height',h)
  root.replaceChildren(svg)
  buttons=new Map()
  const accounts=new Map(nodes.map(n=>[n.id,n]))
  const denominator=Math.max(1,layers.length-1)
  layers.forEach((layer,i)=>layer.forEach((key,j)=>{
    const x=mobile?(j+.5)*w/layer.length:78+i*(w-156)/denominator
    const y=mobile?55+i*(h-110)/denominator:(j+.5)*h/layer.length
    const btn=document.createElement('button')
    const bound=accounts.get(key).retained.maximum_paise
    btn.dataset.tone=heat?paint(bound,dispute):''
    btn.className='vertex'+(key===selected?' selected':'')
    btn.type='button'
    btn.key=key
    btn.point=positions.get(key)||{x,y}
    place(btn)
    btn.setAttribute('aria-pressed',String(key===selected))
    const label=document.createElement('b')
    label.textContent=key
    const core=document.createElement('span')
    core.className='core'
    const value=document.createElement('small')
    value.textContent=heat?money(bound):credits.has(key)?money(credits.get(key)):'Source'
    btn.append(label,core,value)
    btn.title=key+' · '+(heat?'Maximum at close ':'')+value.textContent
    btn.onfocus=()=>{
      if(!btn.matches(':focus-visible'))return
      viewport.scrollLeft=viewport.scrollTop=0
      revealPoint(btn.point)
      transform()
    }
    btn.onclick=e=>choose(key,e.detail===0)
    buttons.set(key,btn)
    root.append(btn)
  }))
  paths()
  $('#focus').setAttribute('aria-pressed',String(focus))
  $('#focus-label').textContent=focus?'Expand':'Focus'
  $('#amounts').setAttribute('aria-pressed',String(!heat))
  $('#heat').setAttribute('aria-pressed',String(heat))
  $('#legend').hidden=!heat
  $('#map-label').textContent=heat?'Maximum disputed funds at ledger close':'Amounts received so far'
  const point=buttons.get(selected)?.point
  if(point&&(w*zoom>width+1||h*zoom>height+1||options.reveal)){
    revealPoint(point)
  }
  viewport.classList.toggle('overflowing',w*zoom>width+1||h*zoom>height+1)
  transform()
}
