import {connect,pathBetween} from '../linkage.mjs'
import {parse,language,words} from './plan.mjs'

// Use integer paise even when a batch sum is larger than Number.MAX_SAFE_INTEGER.
const rupees=new Intl.NumberFormat('en-IN')
export function cash(n){
  const value=BigInt(n),fraction=value%100n
  return '₹'+rupees.format(value/100n)+(fraction?'.'+String(fraction).padStart(2,'0'):'')
}
export function bounds(b){
  return cash(b.minimum_paise)+(b.maximum_paise===b.minimum_paise?'':' – '+cash(b.maximum_paise))
}
export const when=iso=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(iso))+' IST'
export const kinds={cycle:'Circular transfers',relay:'Coordinated relays',fan_in:'Rapid collection',fan_out:'Rapid distribution'}
export const movement=e=>e.sender+' → '+e.recipient+' · '+cash(e.amount_paise)
const txRef=e=>({type:'tx',id:e.id,label:e.id,detail:movement(e)+' · '+when(e.posted_at)})
const chip=(type,id,detail='',label=id)=>({type,id,label,detail})
const unsupported=t=>t('I can only use evidence in this view. Ask about an account, the next review step or a specific transfer.','मैं इसी स्क्रीन के साक्ष्य देख सकती हूँ। किसी खाते, लेनदेन या अगले कदम के बारे में पूछें।','আমি কেবল এই দৃশ্যের প্রমাণ ব্যবহার করতে পারি। কোনো অ্যাকাউন্ট, লেনদেন বা পরবর্তী পদক্ষেপ সম্পর্কে জিজ্ঞাসা করুন।')

export async function answer(question,ctx,{prior={},lang='auto',modelTool}={}){
  const q=question.trim().slice(0,500)
  const t=words(language(q,lang)),plan=parse(q,ctx,prior,modelTool)
  const out={tool:plan.tool,title:'',lines:[],refs:[],id:null}
  if(plan.tool==='guard'){
    out.lines.push(t('These records cannot identify an owner or prove intent or guilt. I can show the payments and checks behind a review flag.','इन रिकॉर्ड से मालिक, इरादा या दोष तय नहीं किया जा सकता। मैं संबंधित भुगतान और जाँच दिखा सकती हूँ।','এই তথ্য থেকে মালিকানা, উদ্দেশ্য বা অপরাধ প্রমাণ করা যায় না। আমি সংশ্লিষ্ট লেনদেন ও যাচাই দেখাতে পারি।'))
  }else if(plan.tool==='unknown'){
    out.lines.push(t('I cannot find this ID in the current view. Check the spelling and the selected cases.','इस दृश्य में यह आईडी नहीं मिली। वर्तनी और चुने हुए मामले जाँचें।','এই আইডি এখানে নেই। বানান এবং নির্বাচিত অভিযোগ দেখুন।')+' '+plan.unknown)
  }else if(plan.tool==='report'){
    out.lines.push(t('Download a PDF of the current findings, evidence and review limits.','वर्तमान निष्कर्ष और साक्ष्य की PDF डाउनलोड करें।','বর্তমান ফলাফল ও প্রমাণের PDF ডাউনলোড করুন।'))
    out.refs.push(chip('pdf','PDF',t('Investigation report · English','जाँच रिपोर्ट · अंग्रेज़ी','তদন্ত প্রতিবেদন · ইংরেজি')))
  }else if(plan.tool==='help'){
    out.lines.push(unsupported(t))
  }else if(ctx.mode==='links')links(q,ctx,plan,out,t)
  else await single(q,ctx,plan,out,t)
  return out
}

function links(q,{index,result,from,to},p,out,t){
  const {lines,refs}=out
  const find=id=>index.links.find(l=>l.account===id)
  const visible=id=>result.active.find(l=>l.account===id)
  const pairCount=r=>r.refs.length-r.isolated.length
  const refCase=id=>chip('case',id,index.cases.find(c=>c.ref===id)?.title)
  if(p.tool==='total'){
    const linked=/\b(linked|connected)\b|जुड़|যুক্ত/i.test(q)
    const cases=index.cases.filter(c=>!linked||!result.isolated.includes(c.ref))
    out.title=cash(cases.reduce((sum,c)=>sum+BigInt(c.disputed_paise),0n))+' · '+t('reported disputed','विवादित राशि','বিতর্কিত অঙ্ক')
    lines.push(t(`Sum of ${cases.length} distinct source disputes. This does not establish net loss or recoverable funds.`,`${cases.length} अलग विवादों का योग। यह वास्तविक नुकसान या वसूली की राशि नहीं है।`,`${cases.length}টি পৃথক অভিযোগের যোগফল। প্রকৃত ক্ষতি বা আদায়যোগ্য অঙ্ক এর থেকে জানা যায় না।`))
    for(const c of cases)refs.push(chip('case',c.ref,cash(c.disputed_paise)+' · '+c.title))
    return
  }
  function cite(link,filter){
    for(const visit of link.visits.filter(v=>!filter||filter.includes(v.ref))){
      const pair=visit.rapid
      const tx=pair?visit.incoming.find(e=>e.id===pair.received):visit.incoming[0]
      const debit=pair&&visit.outgoing.find(e=>e.id===pair.sent)
      const label=visit.ref+' · '+tx.id+(debit?' / '+debit.id:'')
      const detail=movement(tx)+(debit?' · '+pair.delay_ms/1000+'s · '+movement(debit):'')
      refs.push({...chip('hub',link.account,detail,label),visit:visit.ref})
    }
  }
  function hub(link){
    const id=link.account,active=visible(id)
    out.id=id
    out.title=id
    lines.push(t(`This account received traced payments in ${link.visits.length} complaints. A similar amount moved onward within five minutes in ${link.rapid_count} of them.`,
      `इस खाते को ${link.visits.length} शिकायतों में भुगतान मिला। ${link.rapid_count} में पाँच मिनट के अंदर मिलती-जुलती रकम आगे भेजी गई।`,
      `এই অ্যাকাউন্টে ${link.visits.length}টি অভিযোগের টাকা এসেছে। ${link.rapid_count}টিতে পাঁচ মিনিটের মধ্যে কাছাকাছি অঙ্কের টাকা পাঠানো হয়েছে।`))
    if(active)lines.push(t(`Removing it disconnects ${active.pairs_lost} of ${result.pairs} linked complaint pairs.`,`इसे हटाने से ${result.pairs} में से ${active.pairs_lost} जोड़ टूटते हैं।`,`এটি বাদ দিলে ${result.pairs}টি জোড়ার মধ্যে ${active.pairs_lost}টির যোগসূত্র ভাঙে।`))
    else lines.push(result.excluded.includes(id)?t('Currently excluded.','अभी बाहर है।','এখন বাদ আছে।'):t('This is a contextual overlap under the current rule.','यह केवल संदर्भ के लिए है।','এটি কেবল প্রাসঙ্গিক মিল।'))
    if(link.rapid_count<2)lines.push(t('A shared merchant could explain this overlap. Check receipts and settlement records.','साझा दुकानदार एक वजह हो सकता है। रसीद और निपटान रिकॉर्ड देखें।','একই দোকানে কেনাকাটা এর কারণ হতে পারে। রসিদ এবং নিষ্পত্তির নথি দেখুন।'))
    if(/amount|how much|money|कितन|रकम|টাকা|কত/i.test(q)){
      lines.push(t('Incoming payments by complaint. A payment may appear in multiple traces.','शिकायत के अनुसार प्राप्त भुगतान। एक भुगतान कई बार दिख सकता है।','অভিযোগ অনুযায়ী জমা। একই লেনদেন একাধিকবার দেখা যেতে পারে।'))
      for(const v of link.visits)lines.push(v.ref+' · '+cash(v.incoming.reduce((sum,tx)=>sum+BigInt(tx.amount_paise),0n)))
    }
    refs.push(chip('hub',id,t('Inspect shared account','साझा खाता देखें','অ্যাকাউন্ট দেখুন')))
    cite(link)
  }
  if(p.tool==='simulate'){
    const all=/all overlaps|include (?:all |the )?(?:shop|merchant|other|context)|सभी|সব/.test(q.toLowerCase())
    const rapid=/rapid (?:only|onward)/i.test(q)
    const restore=/restore|bring back|include|वापस|ফিরিয়ে/i.test(q)
    const remove=/exclude|without|drop|remove|ignore|हटा|निकाल|বাদ|সরিয়ে/i.test(q)
    const id=p.id
    if(!(all||rapid)&&(!find(id)||!(remove||restore)||!(p.explicit||p.follow||/\b(selected|this) account\b/i.test(q)))){
      lines.push(t('Specify one shared account to exclude, or ask to include all overlaps.','हटाने के लिए एक साझा खाता बताएं या सभी मिलान शामिल करें।','বাদ দেওয়ার জন্য একটি অ্যাকাউন্ট উল্লেখ করুন বা সব মিল দেখুন।'))
      return
    }
    const excluded=new Set(result.excluded)
    if(!all&&!rapid){
      if(p.ids.length>1){lines.push(t('Choose one account at a time.','एक बार में एक खाता चुनें।','একবারে একটি অ্যাকাউন্ট বাছুন।'));return}
      if(restore)excluded.delete(id)
      else excluded.add(id)
      out.id=id
    }
    const test=connect(index,{context:all||(!rapid&&result.context),excluded})
    out.title=t('Preview only','केवल पूर्वावलोकन','শুধু পূর্বরূপ')+' · '+(all?'All overlaps':rapid?'Rapid onward':(restore?'+ ':'− ')+id)
    lines.push(t(`Linked complaints change from ${pairCount(result)} to ${pairCount(test)} of ${result.refs.length}. Connected pairs change from ${result.pairs} to ${test.pairs}.`,
      `${result.refs.length} में जुड़ी शिकायतें ${pairCount(result)} से ${pairCount(test)} और जुड़े जोड़े ${result.pairs} से ${test.pairs} होते हैं।`,
      `${result.refs.length}টির মধ্যে যুক্ত অভিযোগ ${pairCount(result)} থেকে ${pairCount(test)} এবং যুক্ত জোড়া ${result.pairs} থেকে ${test.pairs} হয়।`))
    lines.push(t('Unlinked','अलग','বিচ্ছিন্ন')+' · '+(test.isolated.join(', ')||'—'))
    refs.push({...chip('preview','view',t('Apply to map','मानचित्र पर लागू करें','ম্যাপে প্রয়োগ করুন'),t('Preview','पूर्वावलोकन','পূর্বরূপ')),context:test.context,excluded:test.excluded})
    if(out.id)cite(find(out.id))
    else for(const l of test.active.slice(0,6))refs.push(chip('hub',l.account,l.refs.join(', ')))
    return
  }
  if(p.tool==='path'){
    const [a,b]=p.refs.length?[...p.refs]:[from,to]
    if(!a||!b||a===b||p.refs.length>2){
      lines.push(t('Give two different complaint IDs.','दो अलग शिकायत आईडी बताएं।','দুটি আলাদা অভিযোগের আইডি দিন।'));return
    }
    const hops=pathBetween(result,a,b)
    out.title=a+'  /  '+b
    if(!hops.length){
      lines.push(t('No path under the active filters. Check exclusions and the overlap rule.','मौजूदा फ़िल्टर में कोई संबंध नहीं मिला।','বর্তমান ফিল্টারে কোনো যোগসূত্র নেই।'))
      refs.push(refCase(a),refCase(b))
    }else{
      lines.push([a,...hops.flatMap(h=>[h.account,h.to])].join(' — '))
      lines.push(t('The shared accounts connect the complaints. This does not show the direction of money movement.','साझा खाते शिकायतों को जोड़ते हैं। भुगतान की दिशा अलग से जाँचें।','একই অ্যাকাউন্ট অভিযোগগুলোকে যুক্ত করে। টাকার গতিপথ আলাদাভাবে দেখুন।'))
      for(const h of hops)cite(find(h.account),[h.from,h.to])
    }
    return
  }
  if(p.tool==='inspect'&&find(p.id)){hub(find(p.id));return}
  if(p.tool==='inspect'&&result.refs.includes(p.id)){
    const c=index.cases.find(c=>c.ref===p.id)
    out.id=c.ref;out.title=c.ref+' · '+c.title
    lines.push(t('Disputed','विवादित','বিতর্কিত')+' · '+cash(c.disputed_paise))
    const ids=result.active.filter(l=>l.refs.includes(c.ref)).map(l=>l.account)
    lines.push(t('Active shared accounts','सक्रिय साझा खाते','সক্রিয় যৌথ অ্যাকাউন্ট')+' · '+(ids.join(', ')||'—'))
    refs.push(refCase(c.ref))
    for(const id of ids)cite(find(id),[c.ref])
    return
  }
  if(p.tool==='inspect'){
    for(const link of index.links){
      for(const v of link.visits){
        if(p.refs.length&&!p.refs.includes(v.ref))continue
        const payment=[...v.incoming,...v.outgoing].find(tx=>tx.id===p.id)
        if(!payment)continue
        lines.push(v.ref+' · '+movement(payment)+' · '+when(payment.posted_at))
        lines.push(t('Disputed share','विवादित हिस्सा','বিতর্কিত অংশ')+' · '+bounds(payment.exposure))
        refs.push({...chip('hub',link.account,payment.id,v.ref+' · '+link.account),visit:v.ref})
      }
    }
    out.id=p.id
    out.title=p.id
    if(!refs.length)lines.push(unsupported(t))
    return
  }
  if(p.tool==='receipts'){
    lines.push(t('Open each complaint to verify receipts. The link calculation does not authenticate documents.','रसीदें जाँचने के लिए अलग मामला खोलें।','রসিদ দেখতে প্রতিটি অভিযোগ খুলুন।'))
    refs.push(...result.refs.map(refCase));return
  }
  if(p.tool==='next'&&!result.active.length){
    lines.push(t('No active connection. Check the account IDs, exclusions and statement periods before widening the rule.','कोई सक्रिय संबंध नहीं है। खाता आईडी, फ़िल्टर और समय सीमा जाँचें।','কোনো সক্রিয় যোগসূত্র নেই। আইডি, ফিল্টার ও সময়সীমা দেখুন।'))
    refs.push(...result.refs.map(refCase))
    return
  }
  if(p.tool==='next'){
    const top=[...result.active].sort((a,b)=>b.pairs_lost-a.pairs_lost)[0]
    hub(find(top.account))
    lines.unshift(t('Review this connection first by the number of pairs it connects. Verify whether a settlement agreement explains the payments.','जुड़े जोड़ों के आधार पर पहले यह खाता जाँचें। निपटान समझौता देखें।','সংযুক্ত জোড়ার সংখ্যার ভিত্তিতে আগে এই অ্যাকাউন্টটি দেখুন। নিষ্পত্তির চুক্তি যাচাই করুন।'))
    return
  }
  const n=pairCount(result),total=result.refs.length,g=result.groups.length
  out.title=t(`${n} of ${total} complaints linked`,`${total} में से ${n} शिकायतें जुड़ी हैं`,`${total}টির মধ্যে ${n}টি অভিযোগ যুক্ত`)
  lines.push((result.context?t('All overlaps','सभी मिलान','সব মিল'):t('Rapid onward','तेज़ हस्तांतरण','দ্রুত স্থানান্তর'))+' · '+t(`${g} group${g===1?'':'s'} and ${result.pairs} connected pair${result.pairs===1?'':'s'}.`,`${g} समूह और ${result.pairs} जुड़े जोड़े।`,`${g}টি দল ও ${result.pairs}টি যুক্ত জোড়া।`))
  for(const l of result.active.slice(0,8)){
    lines.push(l.account+' · '+l.refs.join(', '))
    refs.push(chip('hub',l.account,l.refs.join(', ')))
  }
  if(result.active.length>8)lines.push(t('Showing the first eight links.','पहले आठ संबंध दिखाए गए हैं।','প্রথম আটটি মিল দেখানো হয়েছে।'))
  if(result.isolated.length){
    lines.push(t('Unlinked','अलग','বিচ্ছিন্ন')+' · '+result.isolated.join(', '))
    refs.push(...result.isolated.map(refCase))
  }
  const other=index.links.filter(l=>!visible(l.account)&&!result.excluded.includes(l.account))
  if(other.length){
    lines.push(t('Context only','केवल संदर्भ','শুধু প্রসঙ্গ')+' · '+other.slice(0,5).map(l=>l.account).join(', '))
    for(const l of other.slice(0,5))refs.push(chip('hub',l.account,t('Check the recipient','प्राप्तकर्ता देखें','প্রাপক দেখুন')))
  }
}
async function single(q,ctx,p,out,t){
  const {record,ledger,calculate}=ctx
  const {analysis:a,evidence}=record
  const {nodes,edges,network}=a
  const {lines,refs}=out
  const node=nodes.find(n=>n.id===p.id)
  const tx=edges.find(e=>e.id===p.id)
  const findings=network?.patterns||[]
  const review=findings.filter(item=>item.priority==='review')
  const disputed=t('Disputed share','विवादित हिस्सा','বিতর্কিত অংশ')
  const title=t('Review score','समीक्षा अंक','পর্যালোচনার স্কোর')
  const note=t('Scores rank patterns for human review. They cannot establish fraud.','अंक जाँच का क्रम बताते हैं। धोखाधड़ी साबित नहीं होती।','স্কোর পর্যালোচনার অগ্রাধিকার দেখায়। জালিয়াতি প্রমাণ করে না।')
  const includePattern=item=>{
    const name=kinds[item.kind]
    const label=name+' · '+item.score+'/100'
    lines.push(label+' · '+item.duration_seconds+'s · '+item.accounts.join(', '))
    refs.push(chip('pattern',findings.indexOf(item),item.transfer_ids.join(', '),label))
  }
  if(p.tool==='receipts'){
    const list=p.explicit?evidence.filter(r=>r.receipt_id===p.id||r.transaction_id===p.id||r.merchant_id===p.id):evidence
    out.title=t('Receipt checks','रसीद जाँच','রসিদ যাচাই')
    if(!list.length)lines.push(t('No matching receipt checks are recorded.','कोई संबंधित रसीद जाँच नहीं मिली।','কোনো প্রাসঙ্গিক রসিদ যাচাই পাওয়া যায়নি।'))
    for(const e of list.slice(0,10)){
      lines.push(e.receipt_id+' · '+e.transaction_id+' · '+(e.mismatches.length?e.mismatches.join(', '):t('All fields match','सभी फ़ील्ड मेल खाते हैं','সব তথ্য মেলে')))
      refs.push(chip('receipts',e.receipt_id,e.transaction_id+' · '+cash(e.amount_paise)))
    }
    if(list.length>10)lines.push(t('Showing the first ten checks.','पहली दस जाँच दिखा रहे हैं।','প্রথম দশটি যাচাই দেখানো হয়েছে।'))
    lines.push(t('A match only checks consistency. Verify authenticity separately.','मिलान केवल संगति दर्शाता है। प्रामाणिकता अलग से जाँचें।','মিল কেবল তথ্যের সামঞ্জস্য দেখায়। সত্যতা আলাদাভাবে যাচাই করুন।'))
    if(!list.length)refs.push(chip('receipts',null,t('Review receipts','रसीद देखें','রসিদ দেখুন'),t('Receipts','रसीदें','রসিদ')))
    return
  }
  if(p.tool==='simulate'){
    if(!ledger){
      lines.push(t('This snapshot has no source ledger. Import the original synthetic ledger to recalculate.','मूल लेजर फिर से आयात करें।','আবার হিসাব করতে মূল লেজার আমদানি করুন।'));return
    }
    const copy=structuredClone(ledger)
    const target=tx||(/return/i.test(q)&&edges.find(e=>e.id==='RETURN'))||edges[0]
    const event=copy.transactions.find(x=>x.id===target.id)
    const clock=q.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)
    const delay=q.match(/(?<![\d.-])(\d{1,4})\s*(?:minutes?|mins?\b|मिनट|মিনিট)/i)
    if(/halve|half|आधा|অর্ধেক/i.test(q)&&/dispute|amount|विवाद|অঙ্ক|টাকা/i.test(q)){
      copy.disputed_paise=Math.floor(copy.disputed_paise/2)
      if(!copy.disputed_paise){lines.push(t('A dispute must be at least one paise.','राशि कम से कम एक पैसा हो।','কমপক্ষে এক পয়সা প্রয়োজন।'));return}
      out.title=cash(a.disputed_paise)+' → '+cash(copy.disputed_paise)
    }else if((clock||delay)&&!p.ids.some(id=>!edges.some(e=>e.id===id))&&p.ids.length<=1&&
      (tx||/\b(credit|source|disputed payment)\b|क्रेडिट|ক্রেডিট/i.test(q))){
      const before=Date.parse(event.posted_at)
      if(clock){
        const day=new Date(before+19800000).toISOString().slice(0,10)
        event.posted_at=day+'T'+clock[1].padStart(2,'0')+':'+clock[2]+':00+05:30'
      }else event.posted_at=new Date(before+Number(delay[1])*60000*(/earlier|before/i.test(q)?-1:1)).toISOString()
      out.title=event.id+' · '+when(event.posted_at)
    }else{
      lines.push(t('Specify a transfer ID and a new 24-hour IST time, delay it by minutes, or ask to halve the dispute.','लेनदेन आईडी और नया समय (IST), मिनट की देरी या आधी विवादित राशि बताएं।','লেনদেনের আইডি ও নতুন সময় (IST), মিনিটে বিলম্ব বা অর্ধেক বিতর্কিত অঙ্ক দিন।'))
      return
    }
    const revised=await calculate(copy)
    const after=revised.analysis
    lines.push(t('Preview only. The original ledger stays unchanged.','केवल पूर्वावलोकन। मूल लेजर नहीं बदला।','শুধু পূর্বরূপ। মূল লেজার অপরিবর্তিত।'))
    const changes=[]
    const value=e=>e?bounds(e.exposure):t('outside trace','दायरे से बाहर','ট্রেসের বাইরে')
    for(const id of new Set([...edges,...after.edges].map(e=>e.id))){
      const old=edges.find(e=>e.id===id),current=after.edges.find(e=>e.id===id)
      if(value(old)===value(current))continue
      changes.push(id+' · '+value(old)+' → '+value(current))
      if(old&&refs.length<6)refs.push(txRef(old))
    }
    lines.push(t('Transfer ranges changed','बदली हुई सीमाएँ','পরিবর্তিত সীমা')+' · '+changes.length,...changes.slice(0,8))
    for(const key of Object.keys(kinds)){
      const count=x=>x.network?.patterns.filter(f=>f.kind===key).length||0
      if(count(a)!==count(after))lines.push(kinds[key]+' · '+count(a)+' → '+count(after))
    }
    if(!refs.length)refs.push(txRef(target))
    refs.push(chip('edit',target.id,t('Try another scenario','अन्य स्थिति आज़माएं','অন্য পরিস্থিতি দেখুন'),t('What if?','अगर ऐसा हो?','যদি এমন হয়?')))
    return
  }
  if(p.tool==='patterns'){
    if(!network){lines.push(t('This saved case predates network analysis.','यह मामला नेटवर्क जाँच से पहले का है।','এই কেসটি নেটওয়ার্ক বিশ্লেষণের আগের।'));return}
    const key=/circular|cycle|loop/i.test(q)?'cycle':/relay/i.test(q)?'relay':null
    const selected=key?findings.filter(item=>item.kind===key):findings
    out.title=title+' · '+selected.length+' '+t(selected.length===1?'pattern':'patterns','पैटर्न','প্যাটার্ন')
    for(const item of selected.slice(0,6))includePattern(item)
    if(selected.length){
      const f=selected[0].features
      lines.push(t('Top result','शीर्ष परिणाम','প্রথম ফলাফল')+' · '+t('quick forwarding','तेज़ हस्तांतरण','দ্রুত স্থানান্তর')+' '+Math.round(100*f.rapid_share)+'% · '+t('prior links','पुराने संबंध','পুরনো যোগসূত্র')+' '+Math.round(100*f.repeat_share)+'%')
    }else refs.push(txRef(edges[0]))
    lines.push(note)
    return
  }
  if(p.tool==='next'){
    const bad=evidence.find(e=>e.mismatches.length)
    if(bad){
      lines.push(t('Resolve this receipt discrepancy first.','पहले रसीद की विसंगति जाँचें।','আগে রসিদের অমিল দেখুন।')+' '+bad.receipt_id+' · '+bad.mismatches.join(', '))
      refs.push(chip('receipts',bad.receipt_id,bad.transaction_id))
    }else if(review.length){
      includePattern(review[0])
      lines.push(t('Start with the highest review score. Compare the posting sequence with settlement records, refunds or invoices.', 'पहले सबसे अधिक अंक वाले पैटर्न के भुगतान क्रम को रसीदों और निपटान से मिलाएँ।','সর্বোচ্চ স্কোরের লেনদেনগুলো রসিদ ও নিষ্পত্তির রেকর্ডের সঙ্গে মিলিয়ে দেখুন।'),note)
    }else{
      const n=nodes.filter(x=>x.behaviour?.status==='review').sort((a,b)=>b.behaviour.anomaly_percentile-a.behaviour.anomaly_percentile)[0]
      if(n){
        lines.push(n.id+' · '+t('Check the unusual activity against its peer group and verify the purpose of its outgoing payments.','इसकी गतिविधि की तुलना करें और भुगतान का कारण जाँचें।','সমকক্ষদের সঙ্গে তুলনা ও লেনদেনের কারণ যাচাই করুন।'))
        refs.push(chip('profile',n.id,t('Behaviour','व्यवहार','আচরণ')))
      }else{
        lines.push(t('Check the source transfer and ask for supporting receipts. A lack of flags cannot rule out fraud.','मूल भुगतान और रसीदें जाँचें।','মূল লেনদেন ও রসিদ যাচাই করুন।'))
        refs.push(txRef(edges[0]))
      }
    }
    return
  }
  if(p.ids.length===2&&p.ids.every(id=>nodes.some(n=>n.id===id))){
    const direct=edges.filter(e=>p.ids.includes(e.sender)&&p.ids.includes(e.recipient))
    out.title=p.ids.join(' / ')
    lines.push(t('Direct transfers','सीधे भुगतान','সরাসরি লেনদেন')+' · '+direct.length)
    for(const e of direct.slice(0,8)){lines.push(e.id+' · '+movement(e)+' · '+disputed+' '+bounds(e.exposure));refs.push(txRef(e))}
    if(!direct.length)refs.push(...p.ids.map(id=>chip('account',id)))
    return
  }
  if(p.tool==='inspect'&&tx&&(!node||/transfer|payment|transaction/i.test(q))){
    out.id=tx.id;out.title=tx.id+' · '+movement(tx)
    lines.push(when(tx.posted_at),disputed+' · '+bounds(tx.exposure))
    if(tx.exposure.minimum_paise!==tx.exposure.maximum_paise)lines.push(t('Mixed balances allow multiple allocations. The exact share is unknown.','मिश्रित शेष के कारण सटीक हिस्सा अज्ञात है।','মিশ্র ব্যালেন্সের কারণে সঠিক অঙ্ক অজানা।'))
    refs.push(txRef(tx),chip('account',tx.recipient,t('Show recipient','प्राप्तकर्ता देखें','প্রাপক দেখুন')))
    if(ledger)refs.push(chip('explain',tx.id,t('See feasible allocations','संभव आवंटन देखें','সম্ভাব্য বণ্টন দেখুন'),t('Explain range','सीमा समझें','সীমা বুঝুন')))
    return
  }
  if(p.tool==='inspect'&&node){
    out.id=node.id;out.title=node.id
    const incoming=edges.filter(e=>e.recipient===node.id),sent=edges.filter(e=>e.sender===node.id)
    lines.push(t(`Transfers in · ${incoming.length}   /   Transfers out · ${sent.length}`,`${incoming.length} भुगतान आए और ${sent.length} गए।`,`${incoming.length}টি জমা ও ${sent.length}টি বহির্গামী লেনদেন।`))
    lines.push(t('Disputed balance at close','अंत में विवादित शेष','শেষে বিতর্কিত ব্যালেন্স')+' · '+bounds(node.retained))
    for(const tx of [...incoming,...sent].slice(0,5))lines.push(tx.id+' · '+movement(tx)+' · '+disputed+' '+bounds(tx.exposure))
    const b=node.behaviour
    if(b?.status==='typical')lines.push(t('Activity looks typical for this peer group.','गतिविधि समान खातों के अनुरूप है।','সমকক্ষদের তুলনায় গতিবিধি স্বাভাবিক।'))
    if(b?.status==='review')lines.push(t('Flagged for behavioural review. Verify the payment purpose.','गतिविधि की जाँच करें। भुगतान का कारण सत्यापित करें।','আচরণ পর্যালোচনা করুন। পেমেন্টের কারণ যাচাই করুন।'))
    if(b?.anomaly_percentile!=null)lines.push(t('More unusual than this share of peers','इतने प्रतिशत खातों से अधिक असामान्य','এই শতাংশ সমকক্ষের চেয়ে বেশি অস্বাভাবিক')+' · '+b.anomaly_percentile.toFixed(1)+'%')
    else lines.push(t('No reliable peer comparison is available.','तुलना के लिए पर्याप्त जानकारी नहीं है।','তুলনার জন্য পর্যাপ্ত তথ্য নেই।'))
    refs.push(chip('account',node.id,t('Show on map','मानचित्र पर देखें','ম্যাপে দেখুন')))
    for(const item of findings.filter(f=>f.accounts.includes(node.id)).slice(0,2))includePattern(item)
    refs.push(...[...incoming,...sent].slice(0,5).map(txRef))
    return
  }
  if(p.tool==='path'){lines.push(t('Use Linked complaints for paths between reports.','जुड़ी शिकायतों में रास्ते देखें।','সংযুক্ত অভিযোগে পথ দেখুন।'));return}
  out.title=cash(a.disputed_paise)+' · '+t('disputed','विवादित','বিতর্কিত')
  lines.push(movement(edges[0])+' · '+when(edges[0].posted_at))
  lines.push(t(`${edges.length} transfers touch ${nodes.length} accounts.`,`${edges.length} लेनदेन, ${nodes.length} खाते।`,`${edges.length}টি লেনদেন, ${nodes.length}টি অ্যাকাউন্ট।`))
  refs.push(txRef(edges[0]))
  const top=[...nodes].sort((a,b)=>b.retained.maximum_paise-a.retained.maximum_paise)[0]
  lines.push(t('Largest possible disputed balance at close','सबसे बड़ा संभावित विवादित शेष','শেষে সর্বাধিক সম্ভাব্য বিতর্কিত অঙ্ক')+' · '+top.id+' · '+bounds(top.retained))
  refs.push(chip('account',top.id,t('Inspect balance','शेष देखें','ব্যালেন্স দেখুন')))
  if(review.length)includePattern(review[0])
  lines.push(t('Do not add the upper bounds. Each describes a separate possibility.','ऊपरी सीमाएँ न जोड़ें। प्रत्येक एक अलग संभावना है।','সর্বোচ্চ সীমাগুলি যোগ করবেন না। প্রতিটি আলাদা সম্ভাবনা।'))
}
