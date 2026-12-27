import { $, all, icon } from './common.js'

const modules = [
  ['tracing', 'Fund tracing', 'Follow payments in posting order, even when funds split and rejoin.', 'graph'],
  ['bounds', 'Exposure ranges', 'See the least and most disputed money each account could hold.', 'ledger'],
  ['models', 'Behavioural AI', 'Compare an account’s activity with its peers and flag unusual patterns.', 'activity'],
  ['checks', 'Receipt checks', 'Compare the amount, recipient and time against a recorded transfer.', 'receipt']
]
const marks = [
  ['Fund tracing', '<path d="M2 18 12 8l6 6L30 2M2 25l10-10 6 6 12-12M4 30l8-8 6 6 12-12"/>'],
  ['Exposure ranges','<path d="M3 12 16 4l13 8-13 8L3 12Zm0 5 13 8 13-8M3 22l13 8 13-8"/>'],
  ['Anomaly detection', '<path d="M2 16h4m2-5v10m4-16v22m4-25v28m4-23v18m4-15v12m4-8v4"/>'],
  ['Receipt checks','<path d="M5 3h22v26l-5-4-6 4-6-4-5 4V3Z M10 11h12m-12 5h8"/>'],
  ['Case reports','<path d="m4 9 11-6v22L4 31ZM20 3l9 6-9 6ZM20 17l9-5v13l-9 5Z" fill="currentColor" stroke="none"/>'],
  ['Account graphs','<circle cx="11" cy="16" r="9"/><circle cx="21" cy="16" r="9"/><circle cx="16" cy="16" r="13"/>']
]
const art = {
 graph: `<path d="m50 80 69-40 70 40-69 40Z M50 80h139M119 40v80"/>
   ${[[50,80],[119,40],[189,80],[120,120],[119,80]].map(([x,y],i)=>`<g transform="translate(${x} ${y})">
   <path fill="#101014" d="m-19-2 19 10 19-10v-16L0-28l-19 10Z"/>
   <path class="${i===4?'glint':''}" d="m-19-16 19 10 19-10M0-6V8m-19-17 19 10 19-10"/></g>`).join('')}`,
 ledger: `${[0,1,2].map((v)=>`<g transform="translate(34,${93-v*25})"><path fill="#101014" d="m0 0 82-45 87 44v9L87 54 0 9Z"/><path d="m0 0 87 45 82-46M87 45v9"/><path class="glint" d="m9 10 32 16"/></g>`).join('')}
 <ellipse cx="120" cy="43" rx="30" ry="16"/><path class="glint" d="m106 49 24-13m-20 0 14 15"/>`,
 activity: `<path d="m39 106 59-32 105 53-61 33Z"/>
 <path d="M54 113V14l135 66v56L54 113Z" fill="#101014"/><path d="m54 14 8-5 135 66v58l-8 3M189 80l8-5M54 31l135 65"/>
 <path class="glint" d="m63 70 16 5 9-13 10 29 9-5 11 16 9-35 9 46 13-25 8 17 23 8"/>
 <path d="m63 26 5 2m4 2 5 2m4 2 5 2"/>`,
 receipt: `<path d="m63 100 67-36 68 35-67 37Z"/><path d="M72 105V7l88 44v95l-11-12-11 1-11-12-11 1-11-12-11 1-11-12Z" fill="#101014"/>
 <path d="m72 7 7-3 88 43v96l-7 3M160 51l7-4M84 33l60 30M84 47l51 25M84 61l60 30M84 75l26 13"/>
 <g transform="translate(154 108) rotate(-20)"><ellipse rx="26" ry="31" fill="#101014"/><path d="M-13-4 -5 9 13-8" class="glint"/></g>`
}
$('#features').innerHTML=modules.map(([id,title,desc,key])=>`<a href="workspace.html?panel=${key}" id="${id}" class="feature">
 <svg viewBox="0 0 240 200" class="art" aria-hidden="true" fill="none" stroke="#95959f" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">
 <path stroke="#484851" d="M9 124v6q0 5 9 10l88 47q14 7 28 0l88-47q9-5 9-10v-6"/>
 <path stroke="#666671" d="m18 113 88-47q14-7 28 0l88 47q18 10 0 20l-88 47q-14 7-28 0l-88-47q-18-10 0-20Z"/>
 <g transform="translate(0 14)">${art[key]}</g></svg><h3>${title}${icon('arrow')}</h3><p>${desc}</p></a>`).join('')
const band=marks.map(([name,path])=>`<span><svg viewBox="0 0 32 32" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none">${path}</svg>${name}</span>`).join('')
$('.roll').innerHTML=`<div>${band}</div><div>${band}</div>`

const menus=all('.dropdown button'), mobile=$('#mobile-toggle'), nav=$('.nav')
function collapse(keepMobile=false) {
  for(const trigger of menus) {
    trigger.setAttribute('aria-expanded','false')
    trigger.nextElementSibling.hidden=true
  }
  if(!keepMobile){
    mobile.setAttribute('aria-expanded','false')
    $('#links').classList.remove('open')
  }
}
for(const trigger of menus){
  trigger.onclick=()=>{
    const open=trigger.nextElementSibling.hidden
    collapse(true)
    trigger.setAttribute('aria-expanded',open)
    trigger.nextElementSibling.hidden=!open
  }
}
mobile.onclick=()=>{
  const open=!$('#links').classList.contains('open')
  collapse()
  $('#links').classList.toggle('open',open)
  mobile.setAttribute('aria-expanded',open)
}
document.addEventListener('click',e=>{if(!e.target.closest('header button'))collapse()})
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return
  const toggle=menus.find(btn=>btn.getAttribute('aria-expanded')==='true')
  if(toggle){collapse(true);toggle.focus()}
  else if($('#links').classList.contains('open')){collapse();mobile.focus()}
})
nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))collapse()})

const orb=$('#orb'), trail=$('#trail'), hero=$('.hero'), cinema=$('#cinema')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
let paused=motion.matches, before=scrollY, pending=false, target=0
const words=$('.lead').textContent.split(' ')
$('.lead').innerHTML=words.map(word=>`<span>${word}</span>`).join(' ')
const letters=all('.lead span'), titles=all('.titles>div')
const clip=x=>Math.max(0,Math.min(1,x))
function seek(){
  if (trail.readyState>=1 && !trail.seeking && Math.abs(trail.currentTime-target)>.028)
    trail.currentTime=Math.min(target,trail.duration-.05)
}
trail.addEventListener('seeked',seek)
trail.addEventListener('loadedmetadata',seek)
function playback(){
  const visible=hero.getBoundingClientRect().bottom>innerHeight*.3
  if (!paused && !cinema.open && !document.hidden && visible) {
    if(orb.paused)orb.play().catch(()=>{})
  } else orb.pause()
}
function render(){
  pending=false
  nav.classList.toggle('shaded',scrollY>24)
  if (Math.abs(scrollY-before)>3 || scrollY<90) {
    nav.classList.toggle('away',scrollY>before && scrollY>90 && !$('.open') && !$('.dropdown [aria-expanded=true]'))
    before=scrollY
  }
  const duration=hero.offsetHeight-$('.stage').offsetHeight
  const progress=!paused&&duration>0 ? clip(scrollY/duration):0
  const out=clip(progress*5.2)
  hero.style.setProperty('--out',out)
  hero.style.setProperty('--intro',1-out)
  hero.style.setProperty('--reel',paused?0:clip((progress-.07)*5))
  hero.style.setProperty('--scale',1+(paused?0:out*.45))
  $('.meta').inert=out>.94
  target=clip((progress-.13)/.86)*4.95
  if(!paused && progress>.03)seek()
  titles.forEach((el,i)=>{
    const pos=i===0 ? .39 : .825
    const x=(progress-pos)/.215
    el.style.opacity=clip((1-Math.abs(x))*3)
    el.style.transform=`translateY(${x*-70}px)`
  })
  const top=$('.lead').getBoundingClientRect().top
  const ratio=paused?1:clip((innerHeight*.96-top)/(innerHeight*.36))
  letters.forEach((span,i)=>span.style.color=i<words.length*ratio?'':'#515157')
  playback()
}
function update(){if(!pending){pending=true;requestAnimationFrame(render)}}
function setMotion(value) {
  paused=value
  $('#motion').innerHTML=icon(paused?'play':'pause')
  $('#motion').setAttribute('aria-label',paused?'Resume motion':'Pause motion')
  document.body.classList.toggle('paused', paused)
  update()
}
$('#motion').onclick=()=>setMotion(!paused)
motion.addEventListener('change',()=>setMotion(motion.matches))
document.addEventListener('visibilitychange',playback)
window.addEventListener('scroll',update,{passive:true})
window.addEventListener('resize',update)
setMotion(paused)
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting)entry.target.classList.add('in')
},{threshold:.06})
for(const el of all('.case,.feature,.light .split,details,.footer-inner')){
  el.classList.add('reveal')
  observer.observe(el)
}

for (const button of all('[data-credit]')) button.onclick=()=>{
  const late=button.dataset.credit==='late'
  all('[data-credit]').forEach(b=>b.setAttribute('aria-pressed',b===button))
  $('.diagram').classList.toggle('late',late)
  const text=late?['Outside trace','₹50,000','₹29,980','₹20,000','₹20']:['₹0 – ₹10,000','₹40,000 – ₹50,000','₹19,980 – ₹29,980','₹10,000 – ₹20,000','₹0 – ₹20']
  ;['store','route','a','b','tea'].forEach((key,i)=>$('#'+key+'-val').textContent=text[i])
  $('.caption').textContent=late?'The shop was paid before the disputed credit arrived. The ₹20 still reaches the tea stall.':'The account could have used its existing balance for the shop payment.'
  $('#inspect').href='workspace.html?demo='+button.dataset.credit
}

const screen=$('#screen'), range=$('#cinema input'), toggle=$('#reel-toggle')
let part=0
function reel(at,play=true){
  const scene=at<7?0:1
  if(scene!==part || !screen.getAttribute('src'))screen.src=scene?trail.src:orb.src
  part=scene
  screen.currentTime=Math.min(at,11.98)-(scene?7:0)
  if(play)screen.play().catch(()=>{})
}
function showTime(){
  const t=screen.currentTime+(part?7:0)
  range.value=t
  $('#clock').textContent='00:'+String(Math.floor(t)).padStart(2,'0')+' / 00:12'
  $('.film-title').textContent=t<3?'One disputed transfer.':t<7?'Seven connected accounts.':t<10?'One ₹20 payment.':'Follow the money.'
}
screen.ontimeupdate=showTime
screen.onended=()=>{if(!part)reel(7)}
screen.onplay=screen.onpause=()=>{
  toggle.innerHTML=icon(screen.paused?'play':'pause')
  toggle.setAttribute('aria-label',screen.paused?'Play reel':'Pause reel')
}
toggle.onclick=()=>screen.ended?reel(0):screen.paused?screen.play():screen.pause()
range.oninput=()=>reel(+range.value,!screen.paused)
$('#play').onclick=()=>{cinema.showModal();playback();reel(0)}
$('#expand').hidden=!document.fullscreenEnabled
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():cinema.requestFullscreen()
$('.close').onclick=()=>cinema.close()
cinema.onclose=()=>{screen.pause();if(document.fullscreenElement)document.exitFullscreen();playback()}
