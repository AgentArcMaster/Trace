import {answer} from './answer.mjs'
import {words,language,devicePlan,deviceStatus} from './plan.mjs'
import {report} from './report.mjs'

const logo='<svg viewBox="0 0 44 44" aria-hidden="true" fill="none"><circle cx="22" cy="22" r="19" stroke="#788aff"/><circle cx="22" cy="22" r="14" stroke="#a6caff" stroke-width="6" stroke-dasharray="1.5 2"/><circle cx="22" cy="22" r="9" stroke="#658aff" stroke-width="2.5"/><circle cx="18" cy="17" r="2.7" fill="white"/></svg>'
const glyph=d=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
const doc=glyph('M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h5')
const graph=glyph('M6 7l12 4M6 17l12-4M6 7v10M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0')
const scan=glyph('M3 9V4h5M16 4h5v5M3 15v5h5M21 15v5h-5M3 12h18')
const sliders=glyph('M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0')
function add(root,tag,name,value){
  const el=document.createElement(tag)
  el.className=name||''
  if(value!=null)el.textContent=value
  root.append(el)
  return el
}

// A deterministic radial fibre field. Stop drawing when the panel is closed.
function paint(canvas,time){
  const g=canvas.getContext('2d')
  g.clearRect(0,0,480,480)
  g.save()
  g.translate(240,240)
  const grad=g.createRadialGradient(0,0,48,0,0,234)
  for(const [p,c] of [[0,'#111738'],[.18,'#5b9fff'],[.3,'#2956da'],[.57,'#0f2262'],[.66,'#3863cd'],[.7,'#1b39845c'],[1,'#12184700']])grad.addColorStop(p,c)
  g.fillStyle=grad;g.fillRect(-240,-240,480,480)
  const inner=68+5*Math.sin(time*.0015)
  g.globalCompositeOperation='lighter'
  for(let i=0;i<460;i++){
    const a=i*2.39996+time*.000028
    const f=Math.sin(i*37.76)*.5+.5
    const u=inner+f*14,r=140+f*30+6*Math.sin(a*9+time*.001)
    g.strokeStyle=i%5?'rgba(72,122,243,.30)':'rgba(133,224,255,.77)'
    g.lineWidth=.6+f*1.7
    g.beginPath()
    g.moveTo(Math.cos(a)*u,Math.sin(a)*u)
    g.quadraticCurveTo(Math.cos(a+.16*f)*117,Math.sin(a+.16*f)*117,Math.cos(a)*r,Math.sin(a)*r)
    g.stroke()
  }
  g.strokeStyle='#6995ff';g.lineWidth=2;g.beginPath();g.arc(0,0,inner,0,Math.PI*2);g.stroke()
  g.setLineDash([1,9]);g.lineWidth=3;g.beginPath();g.arc(0,0,187,0,Math.PI*2);g.stroke()
  g.globalCompositeOperation='source-over'
  g.fillStyle='#060a16';g.beginPath();g.arc(0,0,inner-2,0,Math.PI*2);g.fill()
  g.fillStyle='#e2efffe0';g.beginPath();g.arc(-31,-31,8,0,Math.PI*2);g.fill()
  g.restore()
}

export function mountIris(getContext,navigate){
  const host=document.querySelector('[data-iris]')
  const dom=host.attachShadow({mode:'open'})
  dom.innerHTML=`<link rel="stylesheet" href="iris/iris.css">
    <button id="launch" hidden aria-label="Ask IRIS" title="Ask IRIS" aria-haspopup="dialog">${logo}<span><span class="prefix">Ask </span>IRIS</span></button>
    <dialog aria-label="Ask IRIS">
      <header>${logo}<div class="crop"><div class="name">IRIS</div><div id="scope"></div></div>
        <button class="icon" id="config" aria-label="IRIS settings" aria-expanded="false">${sliders}</button>
        <button class="icon" id="close" aria-label="Close IRIS">${glyph('M6 6l12 12M6 18 18 6')}</button>
      </header>
      <section id="settings" hidden>
        <label>Response language<select id="lang"><option value="auto">Automatic</option><option value="en">English</option><option value="hi">हिन्दी</option><option value="bn">বাংলা</option></select></label>
        <label>Question analysis<select id="mode"><option value="local">Local search</option><option value="device" disabled>Device AI</option></select></label>
        <div id="options-note"></div>
        <button id="reset">Clear conversation</button>
      </section>
      <main>
        <div id="intro"><canvas id="orb" width="480" height="480" aria-hidden="true"></canvas>
          <h1></h1><p></p><div id="prompts"></div>
        </div>
        <div id="thread" role="log" aria-live="polite"></div>
        <div class="waiting" role="status" hidden>${logo}<span></span></div>
      </main>
      <form><div id="composer">
        <textarea aria-label="Ask about this investigation" maxlength="500" rows="2" required></textarea>
        <footer><button type="button" id="engine">${sliders}<span></span></button>
          <button type="button" id="pdf" title="Download English investigation PDF">${doc} PDF</button>
          <button id="ask" type="submit">Ask</button></footer>
        </div><div id="limit"></div></form>
    </dialog>`
  const $=q=>dom.querySelector(q)
  const dialog=$('dialog'),input=$('textarea'),thread=$('#thread'),mode=$('#mode'),lang=$('#lang')
  const local='Local search',device='Device AI'
  const labels={local,device}
  let prior={},token=0,busy=false,controller,lastScope,frame,deviceState='unavailable'
  const translate=()=>words(lang.value==='auto'?'en':lang.value)
  function options(){
    $('#engine span').textContent=labels[mode.value]
    const note=mode.value==='device'?'English questions use the browser’s language model. Other languages use local search. '+(deviceState==='downloadable'?'Your first question starts a large model download.':''):
      'Local search matches your question against English, Hindi and Bengali examples. '+(deviceState==='unavailable'?'Device AI is unavailable here.':'')
    $('#options-note').textContent=note+' Questions stay in this browser. TRACE sends ledger changes to the analysis service for recalculation.'
  }
  async function available(){
    deviceState=await deviceStatus()
    const d=mode.querySelector('[value="device"]')
    d.disabled=!['available','downloadable','downloading'].includes(deviceState)
    d.textContent=d.disabled?'Device AI · unavailable':deviceState==='downloadable'?'Device AI · download':device
    if(deviceState==='available'&&!thread.childElementCount&&mode.value==='local')mode.value='device'
    options()
  }
  function animate(ms=0){
    if(!dialog.open||$('#intro').hidden)return
    paint($('#orb'),ms)
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)frame=requestAnimationFrame(animate)
  }
  function settings(visible){
    $('#settings').hidden=!visible
    $('#config').setAttribute('aria-expanded',String(visible))
    if(!visible)input.focus()
  }
  function welcome(){
    const c=getContext(),t=translate(),multi=c.mode==='links'
    $('#scope').textContent=multi?c.result.refs.length+' '+t('complaints','शिकायतें','অভিযোগ')+' · '+(c.result.context?'All overlaps':'Rapid onward'):(c.scenario?'What-if · ':'')+c.record.summary.title
    $('h1').textContent=t('What should we look into?','आप क्या जाँचना चाहते हैं?','কী খতিয়ে দেখব?')
    $('#intro p').textContent=t('Ask in English, हिन्दी or বাংলা. Open a citation to check the evidence.','इस जाँच के बारे में पूछें। साक्ष्य देखने के लिए संदर्भ चुनें।','এই তদন্ত সম্পর্কে প্রশ্ন করুন। প্রমাণ দেখতে সূত্র বেছে নিন।')
    input.placeholder=t('Ask IRIS about this investigation…','इस जाँच के बारे में पूछें…','এই তদন্ত নিয়ে প্রশ্ন করুন…')
    $('#limit').textContent=t('Synthetic data only. Verify findings before acting.','केवल कृत्रिम डेटा। परिणामों की पुष्टि करें।','শুধু কৃত্রিম তথ্য। ফলাফল যাচাই করুন।')
    $('#ask').textContent=t('Ask','पूछें','প্রশ্ন')
    const id=multi?c.result.active[0]?.account||c.index.links[0]?.account:c.selected
    const examples=multi?[
      t('Which complaints are connected?','कितनी शिकायतें जुड़ी हैं?','কতটি অভিযোগ যুক্ত?'),
      t('What connects ','कैसे जुड़े ','কীভাবে যুক্ত ')+c.from+' & '+c.to+'?',
      id?t('What if we exclude ','अगर हटा दें ','বাদ দিলে কী হবে ')+id+'?':t('Find shared accounts','साझा खाते','একই প্রাপক')
    ]:[
      t('Summarise this case','मामले का सारांश','সারাংশ দেখাও'),
      t('Show evidence for ','खाते का विवरण ','প্রমাণ দেখাও ')+id,
      t('Show the network patterns','संदिग्ध पैटर्न','সন্দেহজনক প্যাটার্ন')
    ]
    examples.push(t('What should I check first?','पहले क्या जाँचें?','আগে কী দেখব?'))
    const prompts=$('#prompts')
    prompts.replaceChildren()
    examples.forEach((q,i)=>{
      const btn=add(prompts,'button')
      btn.innerHTML=[graph,doc,scan,sliders][i]
      add(btn,'span','',q)
      btn.onclick=()=>ask(q)
    })
  }
  function download(){
    const data=report(getContext())
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([data],{type:'application/pdf'}))
    a.download='TRACE-IRIS-'+(getContext().mode==='links'?'complaints':'case')+'.pdf'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  }
  function response(r,used,t){
    const box=add(thread,'article','agent'),by=add(box,'div','author')
    box.lang=language(box.previousElementSibling.textContent,lang.value)
    by.innerHTML=logo+'IRIS'
    add(by,'small','',used)
    if(r.title)add(box,'h2','',r.title)
    for(const line of r.lines)add(box,'p','',line)
    const sources=add(box,'div','sources')
    let more
    r.refs.forEach((ref,i)=>{
      if(i===3){
        more=add(sources,'details')
        add(more,'summary','',t('More evidence','और साक्ष्य','আরও প্রমাণ')+' ('+(r.refs.length-3)+')')
      }
      const button=add(more||sources,'button','source')
      button.dataset.kind=ref.type
      button.innerHTML=['case','hub','account','pattern'].includes(ref.type)?graph:doc
      const info=add(button,'span','',ref.label)
      if(ref.detail)add(info,'small','',ref.detail)
      button.onclick=()=>{
        if(ref.type==='pdf'){download();return}
        dialog.close()
        navigate(ref)
      }
    })
    const suggestions=add(box,'div','suggestions')
    const followUps=[]
    if(r.id&&getContext().mode==='links'&&getContext().result.active.some(l=>l.account===r.id)&&r.tool!=='simulate')
      followUps.push(t('What if we exclude ','अगर हटा दें ','বাদ দিলে কী হবে ')+r.id+'?')
    if(r.tool!=='next')followUps.push(t('What should I check first?','पहले क्या जाँचें?','আগে কী দেখব?'))
    if(r.tool!=='summary')followUps.push(t('Summarise the investigation','सारांश दिखाएँ','সারাংশ দেখাও'))
    for(const q of followUps.slice(0,2))add(suggestions,'button','',q).onclick=()=>ask(q)
    $('main').scrollTop=Math.max(0,box.offsetTop-$('main').offsetTop-76)
  }
  function lock(on){
    busy=on
    dialog.toggleAttribute('data-busy',on)
    $('.waiting').hidden=!on
    $('#ask').disabled=on
    input.readOnly=on
    lang.disabled=mode.disabled=on
  }
  async function ask(q){
    q=q.trim()
    if(!q||busy)return
    const c=getContext(),id=++token,t=words(language(q,lang.value))
    controller=new AbortController()
    settings(false)
    lock(true)
    input.value=''
    $('#intro').hidden=true
    add(thread,'div','user',q)
    $('.waiting span').textContent=t('Checking the evidence…','साक्ष्य जाँच रही हूँ…','প্রমাণ যাচাই করছি…')
    $('main').scrollTop=$('main').scrollHeight
    let modelTool,used=local
    const signal=controller.signal
    try{
      if(mode.value==='device'&&language(q)==='en'){
        try{
          modelTool=await devicePlan(q,signal,n=>$('.waiting span').textContent='Device AI · '+n+'%')
          used=labels[mode.value]
        }catch{used=local+' · '+t('model unavailable','मॉडल उपलब्ध नहीं','মডেল অনুপলব্ধ')}
      }
      if(id!==token)return
      const r=await answer(q,c,{prior,lang:lang.value,modelTool})
      if(id!==token)return
      prior={id:r.id}
      response(r,used,t)
    }catch(error){
      if(id===token)response({lines:[t('I could not verify that calculation.','गणना सत्यापित नहीं हुई।','হিসাব যাচাই করা যায়নি।'),error.message],refs:[]},used,t)
    }finally{
      if(id===token){lock(false);input.focus({preventScroll:true})}
    }
  }
  function reset(){
    token++;controller?.abort()
    lock(false);prior={};thread.replaceChildren()
    $('#intro').hidden=false
    input.value=''
    if(dialog.open){welcome();cancelAnimationFrame(frame);animate()}
  }
  function open(){
    if(dialog.open)return
    welcome();settings(false)
    dialog.showModal()
    host.toggleAttribute('data-open',true)
    if(!matchMedia('(pointer:coarse)').matches)input.focus({preventScroll:true})
    animate()
  }
  $('#reset').onclick=()=>{reset();settings(false)}
  $('#pdf').onclick=download
  $('#config').onclick=$('#engine').onclick=()=>settings($('#settings').hidden)
  $('#launch').onclick=open
  $('#close').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    host.removeAttribute('data-open')
    cancelAnimationFrame(frame)
    if(busy){token++;controller.abort();lock(false);add(thread,'p','',translate()('Stopped','रुका','বন্ধ'))}
  }
  dialog.onclick=e=>{if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)dialog.close()}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask(input.value)}}
  $('form').onsubmit=e=>{e.preventDefault();ask(input.value)}
  mode.onchange=options
  lang.onchange=welcome
  options()
  let started=false
  return function sync(scope){
    if(lastScope!==scope){lastScope=scope;reset()}
    $('#launch').hidden=false
    if(!started){
      started=true
      available()
      if(new URLSearchParams(location.search).get('iris')==='1')open()
    }
  }
}
