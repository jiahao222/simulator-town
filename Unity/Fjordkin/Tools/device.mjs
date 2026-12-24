import {explicitWeather} from '../../../UE5/Fjordkin/Bridge/utterance.mjs'
import {chatPacket,readPlans} from '../../../UE5/Fjordkin/Bridge/compact.mjs'
import {socialReport} from '../../../UE5/Fjordkin/Bridge/world.mjs'
import {gatePacket} from '../../../UE5/Fjordkin/Bridge/feasibility.mjs'
import {Interaction} from '../../../UE5/Fjordkin/Bridge/affordances.mjs'
const input=new Interaction()
import recorded from './hearth-plan.json'
import {Session} from '../../../UE5/Fjordkin/Bridge/session.mjs'
import {rules,limits} from '../../../UE5/Fjordkin/Bridge/rules.mjs'
import prompts from '../../../UE5/Fjordkin/Bridge/prompts.json'

// QuickJS has no filesystem, network or timers. Unity advances both clocks.
globalThis.structuredClone=value=>JSON.parse(JSON.stringify(value)) // JSON-only context snapshot
let session,model,outbound,inflight,serial=0,timeout
globalThis.AbortController=class {
  signal={aborted:false}
  abort(){this.signal.aborted=true;if(inflight?.signal===this.signal)finish(inflight.id)}
}
globalThis.setTimeout=(fn,ms)=>timeout={fn,at:Date.now()+ms}
globalThis.clearTimeout=t=>{if(t===timeout)timeout=null}
function ask(info,signal,usage){
 if(inflight)throw Error('busy')
 const body=JSON.stringify(chatPacket(model,info,prompts,limits))
 const id=++serial
 outbound={id,body}
 return new Promise((resolve,reject)=>inflight={id,resolve,reject,signal,usage,mode:info.mode,target:info.state.target})
}
function decision(model,req,signal,record){
 if(inflight)throw Error('decision')
 const id=++serial
 outbound={id,decision:true,body:JSON.stringify(gatePacket(model,req))}
 return new Promise((resolve,reject)=>inflight={id,resolve,reject,signal,decision:true,record,count:req.candidates.length})
}
function finish(id,text){
 if(!inflight||inflight.id!==id)return
 const job=inflight
 inflight=null
 try{
  if(!text||text.length>65536)throw Error('length')
  const response=JSON.parse(text)
  if(job.decision){
   const answer=response?.answers?.pick,key=answer?.choice
   if(response.error||typeof key!=='string'||!/^p[012]$/.test(key)||Number(key[1])>=job.count||answer.type&&answer.type!=='choice')throw Error('verdict')
   const p=['p0','p1','p2'].slice(0,job.count).map(k=>answer.probabilities?.[k])
   const n=x=>Number.isSafeInteger(x)&&x>=0?x:undefined
   const valid=p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(p.reduce((a,x)=>a+x,0)-1)<.002
   job.record?.({probabilities:valid?p:undefined,input:n(response.usage?.input_tokens),output:n(response.usage?.output_tokens)})
   job.resolve(Number(key[1]));return
  }
  const content=response.choices[0].message.content
  const u=response.usage||{}
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:0
  job.usage({input:count(u.prompt_tokens),output:count(u.completion_tokens),cached:Math.min(count(u.prompt_tokens),count(u.prompt_cache_hit_tokens??u.prompt_tokens_details?.cached_tokens))})
  if(typeof content!=='string'||content.length>3400)throw Error('content')
  job.resolve(readPlans(content,job.mode,job.target))
 }catch{job.reject(Error('invalid reply'))}
}
globalThis.fjord=message=>{
 const m=JSON.parse(message)
 if(!session){
  model=typeof m.model==='string'&&m.model.length<=128?m.model:''
  const realm=m.radius?{radius:m.radius,focus:0,...(m.devotion?{devotion:true}:{})}:null
  ask.supportsAnnals=ask.supportsLines=true
  ask.model=model
  ask.realmAuto=!!m.auto
  if(m.decisionModel){ask.judge=(req,signal,record)=>decision(m.decisionModel,req,signal,record);ask.onlyDecisions=!model}
  session=new Session(Number.isSafeInteger(m.seed)&&m.seed>0?m.seed:763,model||m.decisionModel?ask:null,!m.devotion,realm)
  if(m.aiPolicy)session.setFrequency(m.aiPolicy)
  if(m.decisionPolicy)session.setDecisionFrequency(m.decisionPolicy)
  if(realm&&m.wish)session.oracle(m.wish)
 }
 if(m.replyId)finish(m.replyId,m.reply)
 if(timeout&&Date.now()>timeout.at)timeout.fn()
 if(m.verb==='report')return JSON.stringify({seed:session.t.seed,realm:session.t.knowledge.realm,activities:session.t.knowledge.daily,deliveries:session.t.knowledge.deliveries,social:socialReport(session.t),assessments:session.gates,day:session.t.day,ai:session.budget(),consultations:session.consultations,decisions:session.decisions,lives:session.reflection.report(session.t),stories:session.stories(),annals:session.annals.report(),frontier:session.frontier(),habitat:session.t.knowledge.land,divinity:session.last?.hands?.divinity,planned:session.traces,artifacts:session.t.knowledge.artifacts||[],programs:session.t.knowledge.programLog||[],save:session.save()})
 const path=m.path?.map(p=>[Math.round(p.x),Math.round(p.y)])
 const user=m.verb==='import'&&m.reply?.length<=8000?JSON.parse(m.reply):null
 if(typeof user?.oracle==='string'&&!session.pending&&!session.thinking)explicitWeather(user.oracle)?session.transcript(user.oracle,session.selected,path):session.oracle(user.oracle)
 const command=m.verb==='ai-settings'||m.verb==='decision-settings'?{verb:m.verb,id:m.id||''}:user?(typeof user.oracle==='string'?{}:{verb:'plan',id:'invention',plan:user}):input.resolve(session,m,path,recorded.plan)
 const frame=session.step({seq:session.seq+1,dt:m.dt||0,...command})
 const {wheel,preview,effect,...view}=frame
 const context=input.describe(session,frame)
 Object.assign(view,context)
 const pts=effect?.path||preview?.path||[]
 if(pts.length)view.center={x:pts.reduce((a,p)=>a+p[0],0)/pts.length,y:pts.reduce((a,p)=>a+p[1],0)/pts.length}
 view.radius=rules.powers[effect?.kind||preview?.power||context.aim]?.radius||0
 view.kind=effect?.kind||''
 view.placing=preview?.power==='introduce'
 view.cost=preview?.price??-1
 view.steps=preview?.atoms?.length||0

 view.outbound=outbound
 view.timeout=rules.budget.timeoutSeconds
 outbound=null
 return JSON.stringify(view)
}
