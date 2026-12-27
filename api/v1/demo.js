import tea from '../../hosted/sample.json' with {type:'json'}
import relay from '../../shared/relay.json' with {type:'json'}
import payroll from '../../shared/payroll.json' with {type:'json'}

export default {
  fetch(request){
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    const query=new URL(request.url).searchParams
    const name=query.get('example')??'tea'
    if(!['tea','relay','payroll'].includes(name))return Response.json({detail:'Unknown example.'},{status:422})
    const ledger=structuredClone({tea,relay,payroll}[name])
    if(name==='tea'&&query.get('late_credit')==='true'){
      ledger.transactions.find(tx=>tx.id===ledger.source_id).posted_at='2026-01-20T10:03:00+05:30'
      ledger.title+=' · later credit'
    }
    return new Response(request.method==='HEAD'?null:JSON.stringify(ledger),{headers:{
      'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'
    }})
  }
}
