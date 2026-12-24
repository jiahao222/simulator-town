import {pronounce,explicitWeather} from './utterance.mjs'
import {Annals} from './annals.mjs'
import {Speech} from './speech.mjs'
import {Reflection} from './reflection.mjs'
import {events,categoryOf,pivotal,topicEvent,researchEvent} from './event-types.mjs'
import {Opportunities,shortlist,stillFits} from './autonomy.mjs'
import {parseFrequency,categoryFor,allowed,controlsDeepSeek,samples} from './frequency.mjs'
import {correction,roleScope} from './compact.mjs'
import {wildlifeView,frontierReport,stories,hazardKey,frequencyDraw,availableForNpc,campPoint,canLift,previewHand,handView,campActor,handControl,previewStory,TOPICS,costs,Tribe,createStudy,issueAction,directedTask,inspectGrace,parseInvocation,npcId,buildSave} from './world.mjs'
import {rules,context,convert,preview,planTrace} from './rules.mjs'
import {wheel} from './wheel.mjs'
import {evidence,verdicts,estimate,meter,researchKey} from './feasibility.mjs'
import {motionCues,laborPose,workStores,inquiryView,presentPursuit} from './world.mjs'
import {readFileSync} from 'node:fs'

const oath=JSON.parse(readFileSync(new URL('./waterOath.json',import.meta.url)))
const verbs={water:'制器并取两次水',forage:'采集野莓',fuel:'拾取枯枝',assemble:'组装采果梳'}
const spells=['降雨','营建','召集','雷击']
const S=5200
function locate(p){return {x:(p.y-.43)*S,y:(p.x+.15)*S}}
function present(t,p){
 const q=p.errand,step=q?.steps[q.index]
 const drawing=q?.goal==='water'&&step?.op==='skill'&&!q.returnTo
 const cargo=q?.cargo
 const pouring=q?.goal==='program'&&q.steps[q.index-1]?.to==='spring'&&step?.op==='skill'
 const vessel=q?.sink==='cistern'&&q?.cargo||q?.freight?.key==='water'||drawing||cargo==='tool'||(cargo==='invent'&&q?.idea?.target==='water')
 const prop=vessel?'bucket':p.carry?'bundle':''
 const active=!!(p.graceUntil>t.time)
 const clip=q?.returnTo?(prop?'Carry':'Walk'):(drawing||pouring)?'Draw':p.walk?(prop?'Carry':'Walk'):step?.op==='skill'?'Work':
       active&&p.graceUntil-t.time>10?'Bless':p.job===2&&!q?'Work':'Idle'
 const rounds=t.knowledge?.realm?.rounds
 const local={...(rounds?motionCues(t,p):{}),...(rounds&&!(active&&p.graceUntil-t.time>10)?laborPose(t,p):{}),...presentPursuit(t,p),...campActor(t,p)}
 return {id:npcId(p),name:t.nameOf(p.i),atom:q?.returnTo?'move':step?.op||'',...locate(p),model:p.life?.sex==='f'?'Eira':'Finn',
         task:q?.returnTo?'回到工位':t.profile(p.i).action,clip,prop,active,filled:!!q?.water||q?.cargo==='spring',phase:drawing||pouring?q.progress:0,
         ...(drawing||pouring?{look:locate(t.field.stores.water)}:{}),skill:step?.op==='skill'?step.skill:-1,material:q?.cargo??'',...local}
}
export class Session {
 constructor(seed=763,generate=null,sandbox=false,realm=null){
  this.gateCache=new Map();this.gates=[];this.gatePending=null;this.researchSeen=new Set();this.lastObservation=-1
  this.traces=[];this.calls={generated:0,judged:0,input:0,output:0,cached:0,decisionInput:0,unmeteredDecision:0,unmeteredGeneration:0};this.consultations=[];this.checkedDay=1
  this.reflection=new Reflection()
  this.speech=new Speech()
  this.previewLines=new WeakMap()
  this.adapter=generate;this.fast=parseFrequency('medium',true);this.decisions=[];this.byDecision={};this.generatedEvents={};this.feed=new Opportunities()
  this.generate=generate?.onlyDecisions?null:generate;this.deepseek=controlsDeepSeek(this.generate);this.frequency=parseFrequency('medium');this.byCategory={};this.used=0;this.thinking=null
  this.t=new Tribe(seed,'origins');this.s=createStudy(seed,'origins')
  const primal=realm?.devotion||realm?.primal
  const opening=[{goal:'settle',source:'world',...(sandbox?{sandbox:true}:{}),...(realm?{realm:{rounds:true,...realm,...(primal?{primal:true}:{})}}:{})}]
  if(!primal)opening.push({goal:'story',source:'settlement',topic:'custom',plan:oath})
  for(const c of opening){
   const r=issueAction(this.t,this.s,c)
   if(!r.ok)throw new Error(r.msg)
  }
  this.annals=new Annals(this.t)
  this.held='';this.holdAge=0;this.feedback='';this.effect=null
  this.selected='';this.pending=null;this.acc=0;this.speed=1;this.paused=false
  this.message='指向族人后按扳机选择';this.seq=0;this.last=null;this.mic=null
 }
 prepare(what,id=this.selected){
  const t=this.t,p=t.people.find(v=>npcId(v)===id)
  this.pending=null
  if(what==='grace'){
   const r=inspectGrace(t,id)
   this.message=r.msg
   if(r.ok)this.pending=r.cmd
  }else if(Object.hasOwn(verbs,what)){
   const r=directedTask(t,id,what,what==='water')
   this.message=r.ok?p&&t.nameOf(p.i)+' · '+verbs[what]:r.msg
   if(r.ok)this.pending=r.cmd
  }else if(Number.isInteger(what)&&spells[what]){
   if(!t.canCast(what)){this.message='当前无法施展'+spells[what];return}
   this.message=spells[what]+' · '+(t.knowledge.sandbox?'':costs[what]+' 神力 · ')+(what===1?'营建加快，木耗减半':what===2?'召来 '+t.summoned+' 位新居民':'确认施展');this.pending={cast:what}
  }else this.message='没有识别到可执行的指引'
 }
 oracle(line){
  const text=line.trim().replace(/^(?:神谕|神諭)[：:，、 ]*/,'')
  const cmd={goal:'oracle',source:'player',text}
  this.perform(cmd)
  if(this.feedback==='done'){this.checkedDay=0;this.lastObservation=-1;this.researchSeen.clear()}
 }
 transcript(line,id,path){
  const t=this.t,p=t.people.find(v=>npcId(v)===id)
  // Spoken shortcuts use the same preview and confirmation as the wheel.
  const cue=line.replace(/[，。！,!\s]/g,'').replace(/^(?:请)?(?:施展|使用|发动)?/,'')
  if(t.knowledge.realm&&explicitWeather(cue))return pronounce(this,cue,path)
  if(/^(?:在石泉)?(?:降雨|下雨|甘霖)$/.test(cue))return this.propose('rain',[campPoint(t.field.stores.water)])
  if(/^(?:雷击|掌雷)(?:那棵树|杉树)?$/.test(cue)){
   const {x,y}=handView(t).tree
   return this.propose('bolt',[[x,y]])
  }
  if(t.knowledge.realm&&/^(神谕|神諭|你们|希望大家|我要你们|跨海|渡海|过河|造船)/.test(cue))return this.oracle(line)
  const topic=({个人心愿:'person',营地商议:'camp',试制工具:'invention',准备供品:'faith',新约定:'custom',环境变化:'event',听听大家的想法:'auto'})[cue]
  if(typeof topic==='string'){void this.inspire(topic);return}
  if(cue==='点火'||cue==='庇护')return this.power(cue==='点火'?'kindle':'ward')
  if(cue==='营建'||cue==='召集')return this.prepare(cue==='营建'?1:2)
  if(cue==='丰收'||cue==='顺风'){
   const focus=cue==='丰收'?t.field.nodes.find(n=>n.id==='berries'):p
   if(!focus)return this.reject('请先选中一位族人')
   return this.propose(cue==='丰收'?'bloom':'gale',[campPoint(focus)])
  }
  const a=parseInvocation(line,t,new Set(p?[p.i]:[]),id)
  if(a?.cast!=null)this.prepare(a.cast)
  else if(a?.target)this.prepare('grace',a.target)
  else{
   const text=line.replace(/[，。！,!\s]/g,'')
   const task=text.match(/^(?:请|让他|让她|派他|指引他|派她|命令他|去)*(取两次水|取水|打水|取水两次|采集野莓|采野莓|捡枯枝|拾取枯枝|组装采果梳)$/)?.[1]
   this.prepare(!task?'':task.includes('水')?'water':task.includes('莓')?'forage':task.includes('枯枝')?'fuel':'assemble',id)
  }
 }
 beginHand(id){
  if(this.mic||this.thinking||this.pending||this.held){this.reject('请先取消当前动作');return}
  if(!canLift(this.t,id)){this.reject('目标已离开');return}
  const r=issueAction(this.t,this.s,handControl('lift',id))
  if(!r.ok)return this.reject(r.msg)
  this.held=id;this.holdAge=0;this.message=r.msg
  this.feedback='lift'
 }
 reject(reason){this.message=reason;this.feedback='reject'}
 perform(cmd){
  const trace=cmd.goal==='story'?planTrace(this.t,cmd):null
  const r=issueAction(this.t,this.s,cmd)
  if(!r.ok){this.reject(r.msg);return}
  if(trace){
   this.speech.stage(this.t,cmd,this.previewLines.get(cmd))
   this.traces.push({day:this.t.day,...trace})
   if(this.traces.length>32)this.traces.shift()
  }
  this.message=r.msg;this.feedback='done'
  if(cmd.goal==='hand')this.effect={kind:cmd.target==='spring'?'pour':cmd.kind==='downpour'?'rain':cmd.kind==='introduce'?'bloom':cmd.kind,path:cmd.path}
  if(cmd.goal==='grace'){
   const pulse=this.t.knowledge.grace
   this.effect={kind:'grace',path:[campPoint(pulse)]}
  }
 }
 putBack(){
  if(this.held)issueAction(this.t,this.s,handControl('release',this.held))
  this.held=''
 }
 releaseHand(id,path){
  if(!this.held||id!==this.held){this.putBack();this.reject('抓取已取消');return}
  const r=previewHand(this.t,'drop',id,path)
  if(!r.ok){this.putBack();this.reject(r.msg);return}
  this.perform(r.cmd)
  if(this.feedback==='done')this.held='';else this.putBack()
 }
 power(kind){
  if(this.pending)return this.reject('请先确认或撤销')
  if(kind==='craft'||kind==='summon')return this.prepare(kind==='craft'?1:2)
  if(!['kindle','ward'].includes(kind))return this.reject('请选择有效的威能')
  const {x,y}=handView(this.t).hearth
  this.propose(kind,[[x,y]])
 }
 propose(kind,path,target=''){
  if(this.pending){this.reject('请先确认或撤销');return}
  const r=previewHand(this.t,kind,target,path)
  if(!r.ok){this.reject(r.msg);return}
  this.pending=r.cmd;this.message=r.msg;this.holdAge=0;this.feedback='ready'
 }
 confirm(){
  const c=this.pending;this.pending=null
  if(!c){this.prepare('grace');return}
  if(c.goal==='hand'||c.goal==='grace')return this.perform(c)
  if(c.goal==='story'){
   const key=this.gatePending;this.gatePending=null
   if(key&&key!==JSON.stringify(evidence(this.t,c)?.state))return this.reject('情况变化，暂缓试作')
   return this.perform(c)
  }
  if(c.gift!=null){
   if(!this.t.pending||this.t.pending!==c.source){this.reject('祭品已变更');return}
   this.t.answer(c.gift);this.s.record(this.t,'offer',{accept:c.gift});this.feedback='done'
   this.message=this.t.logs[0].msg;return
  }
  if(c.cast!=null){
   const ok=this.t.miracle(c.cast)
   if(ok)this.s.record(this.t,'miracle',{id:c.cast})
   this.feedback=ok?'done':'reject'
   if(ok){const {x,y}=handView(this.t).hearth;this.effect={kind:'grace',path:[[x,y]]}}
   this.message=ok?spells[c.cast]+'已施展':'当前神力或条件不足'
  }else{
   const r=issueAction(this.t,this.s,c)
   this.message=r.msg|| (r.ok?'已发出指引':'原有条件已改变')
  }
 }
 setDecisionFrequency(value){
  const next=parseFrequency(value,true)
  if(!next)return false
  this.fast=next
  const job=this.thinking
  if(job?.stage==='decision'&&job.event!=null&&next.levels[job.event]==='0'){
   job.abort()
   if(job===this.background)this.background=null
   this.thinking=null
  }
  return true
 }
 willJudge(index,serial,urgent=false){
  return !!this.adapter?.judge&&samples(this.fast,index,frequencyDraw(this.t.seed,serial,9030+index),true,urgent)
 }
 async localChoice(e,item){
  const t=this.t,controller=new AbortController()
  controller.stage='decision';controller.event=e.index
  this.background=this.thinking=controller
  const entry={day:t.day,event:events[e.index],index:e.index,actor:npcId(item.actor),choices:item.request.candidates,result:'pending'}
  this.decisions.push(entry)
  if(this.decisions.length>128)this.decisions.shift()
  const timer=setTimeout(()=>controller.abort(),4500)
  try{
   const i=await this.adapter.judge(item.request,controller.signal,this.trackDecision(entry,e.index))
   if(this.thinking!==controller||controller.signal.aborted||t.day>entry.day+1||this.speed!==1){entry.result='expired';return}
   if(!Number.isInteger(i)||i<0||i>=item.choices.length)throw Error('invalid index')
   const choice=item.choices[i]
   entry.pick=i
   if(!choice.cmd){entry.result='continue';return}
   if(!stillFits(t,item,choice)){entry.result='changed';return}
   const r=issueAction(t,this.s,choice.cmd)
   entry.result=r.ok?'started':'changed'
  }catch{entry.result=controller.signal.aborted?'expired':'offline'}
  finally{
   clearTimeout(timer)
   if(this.thinking===controller)this.thinking=null
   if(this.background===controller)this.background=null
  }
 }
 considerDecisions(){
  if(!this.adapter?.judge||!this.fast.mask)return
  for(const e of this.feed.queue){
   if(e.checked)continue
   e.checked=true
   if(!this.willJudge(e.index,e.serial,pivotal.has(e.index)))continue
   const item=shortlist(this.t,e)
   if(item)return this.localChoice(e,item)
  }
 }
 setFrequency(value){
  const next=parseFrequency(value)
  if(!next)return false
  this.frequency=next
  // Never tear down an in-flight feasibility check or a manual command.
  if(this.background&&this.background===this.thinking&&this.background.stage==='generation'&&!this.canAsk(this.background.category,this.background.event)){
   this.background.abort();this.thinking=null;this.background=null
  }
  return true
 }
 canAsk(category,index){
  return !this.deepseek||(index==null?allowed(this.frequency,category):this.frequency.levels[index]!=='0')
 }
 // A new construction phase or settlement expansion justifies one look.
 // Retries and changing material availability use the existing research key.
 consultBuilding(){
  const t=this.t
  const site=t.projects?.find(q=>q&&!q.completed)
  const expansion=t.society?.expansion
  if(!site&&!expansion)return
  const key=site?'site:'+site.id+':'+site.phase:'home:'+t.society.houses
  if(key===this.lastSite)return
  this.lastSite=key
  const line=site?'工程'+(site.bp?.name||'营建')+'，已安放'+site.placed+'件，已运木材'+site.delivered+'，共需'+site.totalWood:'正在合力扩建住处，已投入木材'+expansion.wood
  return this.inspire('camp',true,null,line,null,'construction',8)
 }
 frontier(){return frontierReport(this.t)}
 stories(){return this.speech.report(stories(this.t))}
 consultSpeech(){
  const t=this.t
  while(this.speech.queue.length){
   const e=this.speech.queue.shift(),b=e.beat
   const category=categoryOf(e.index)
   if(!this.canAsk(category,e.index)||t.day-b.day>1)continue
   if(this.frequency.mode==='medium'&&!samples(this.frequency,e.index,frequencyDraw(t.seed,b.seq,7634+e.index)))continue
   if(this.frequency.mode==='low'&&e.index>1)continue
   const person=t.people.find(x=>npcId(x)===b.actors[0])
   if(!person)continue
   const exchange=this.speech.exchange(t,e,person)
   if(!exchange)continue
   this.inspire('person',true,person,'',null,category,e.index,b.seq,false,{e,exchange})
   if(this.thinking)return
  }
 }
 consultRoutine(){
  const t=this.t
  for(const e of this.feed.queue){
   if(e.requested||!e.extra)continue
   if(this.frequency.mode==='medium'&&e.act&&!e.act.group)continue
   const category=categoryOf(e.index),tech=[9,10,11].includes(e.index)
   const p=e.actor?t.people.find(x=>npcId(x)===e.actor):null
   if(e.actor&&(!p||p.carry||p.i===t.sanctum.smith||!availableForNpc(p,t.time)))continue
   e.requested=true
   if(this.frequency.mode==='low'&&e.act&&!e.act.study)continue
   if(this.frequency.mode==='medium'&&!samples(this.frequency,e.index,frequencyDraw(t.seed,e.serial,8680+e.index)))continue
   if(!this.canAsk(category,e.index))continue
   const individual=e.insight||!!(p&&category==='personal'&&e.act?.group&&!e.act.peer&&!e.act.study&&!e.act.response)
   const event=tech?'camp':p?'person':'camp'
   this.inspire(event,true,p,e.reason,null,category,e.index,e.serial,individual,null,e.rating)
   if(this.thinking)return
  }
 }
 budget(){
  return {...this.calls,...this.frequency,decisionMode:this.fast.mode,decisionMask:this.fast.mask,decisionLevels:this.fast.levels,decisionEnabled:!!this.adapter?.judge,decisionByEvent:{...this.byDecision},generationByEvent:{...this.generatedEvents},deepseek:this.deepseek,byCategory:{...this.byCategory},referenceCny:this.calls.generated>this.calls.unmeteredGeneration?estimate(this.calls):null,billing:meter(this.calls),used:this.used,enabled:!!this.generate,auto:!!(this.generate?.auto||this.t.knowledge?.realm&&this.generate?.realmAuto)}
 }
 recordProblem(request,raw,reason){
  if(!this.t.knowledge.realm||!Array.isArray(raw)||raw.length>3)return false
  for(const item of raw){
   const plan=convert(request.topic,item)
   if(!plan)continue
   const trial=preview(this.t,request,plan)
   const [op,b]=plan.steps[0]
   if(!reason&&!trial.gap)continue
   const cmd={goal:'investigate',source:'local',name:plan.name,reason:reason||'原料不足',
    skill:op==='derive'?b.skill[0]:2,gap:trial.gap||null}
   const r=issueAction(this.t,this.s,cmd)
   if(r.ok){this.message=r.msg;return true}
  }
  return false
 }
 choices(request,raw){
  if(!Array.isArray(raw)||raw.length>3)return []
  const valid=[],seen=new Set()
  for(const item of raw){
   const plan=convert(request.topic,item)
   if(!plan)continue
   const trial=preview(this.t,request,plan)
   if(!trial.ok)continue
   const key=JSON.stringify(plan.steps)
   if(!seen.has(key)){seen.add(key);valid.push(trial.cmd)}
  }
  return valid
 }
 offer(c){
  if(!c)return this.reject('没有符合当前条件的方案')
  const check=previewStory(this.t,c)
  if(!check.ok)return this.reject(check.msg)
  if(this.gatePending&&this.gateCommand!==JSON.stringify(check.cmd))this.gatePending=null
  this.pending=check.cmd
  const labels={prefer:'倾向',concept:'观察',compose:'组合',pursue:'活动',derive:'制物',apply:'使用',remake:'再制',learn:'学艺',join:'组装',collect:'采集',make:'制器',fetch:'取水',store:'入库',withdraw:'领回',bind:'立约',vow:'备礼',event:'变故'}
  const steps=c.plan.steps.map(([op])=>labels[op]).join('→')
  this.message=c.plan.name+' · '+steps+' · '+c.plan.why
  this.feedback='ready'
 }
 proposePlan(topic,plan){
  if(this.pending)return this.reject('请先确认或撤销')
  const {request,error}=context(this.t,this.selected,topic)
  if(error)return this.reject(error)
  const choice=this.choices(request,[plan])[0]
  if(!choice&&this.recordProblem(request,[plan])){this.message='材料不足，族人会寻找替代方案';return}
  this.offer(choice)
 }
 trackDecision(entry,index=10){
  const kind=events[index]
  this.byDecision[kind]=(this.byDecision[kind]||0)+1
  this.used++;this.calls.judged++;this.calls.unmeteredDecision++
  let read=false
  return stats=>{
   if(read||!Number.isSafeInteger(stats?.input)||stats.input<0)return
   read=true
   this.calls.decisionInput+=stats.input
   this.calls.unmeteredDecision--
   entry.model=stats
  }
 }
 async assess(c,controller,event){
  const req=evidence(this.t,c)
  if(!req)return {ok:true}
  event??=this.t.knowledge.directive?researchEvent(this.t):c.plan.steps[0][0]==='compose'?18:9
  if(!this.willJudge(event,this.s.steps||this.t.day,true))return {ok:true}
  controller.stage='decision';controller.event=event
  const key=JSON.stringify(req.state)
  const entry={day:this.t.day,evidence:req.state,source:'local',verdict:'通过本地前置条件'}
  this.gates.push(entry);if(this.gates.length>24)this.gates.shift()
  let index=this.gateCache.get(key)
  if(index!=null)entry.source='cache'
  else if(this.adapter?.judge){
   const receive=this.trackDecision(entry,event)
   try{
    const signal=typeof AbortSignal!=='undefined'&&AbortSignal.any?AbortSignal.any([controller.signal,AbortSignal.timeout(4500)]):controller.signal
    index=await this.adapter.judge(req,signal,receive)
    if(!Number.isInteger(index)||!verdicts[index])throw Error('invalid')
    entry.source='decision'
    this.gateCache.set(key,index)
    if(this.gateCache.size>32)this.gateCache.delete(this.gateCache.keys().next().value)
   }catch{entry.source='offline';index=null}
  }
  if(index!=null)entry.verdict=verdicts[index]
  if(index>0)return {ok:false,msg:entry.verdict}
  return {ok:true,key:index===0?key:null}
 }
 // A lesson or a visiting party is a new decision for one real person.
 // Sample once per change, without walking every resident every frame.
 consultMemory(){
  const t=this.t,k=t.knowledge,lab=k.lab
  if(this.memoryCheck===k.nextChoice)return
  this.memoryCheck=k.nextChoice
  const eligible=p=>p.clan===t.society.player&&!p.carry&&p.i!==t.sanctum.smith&&availableForNpc(p,t.time)
  // Consult once for a fresh proposal, never per reply or per animation frame.
  const offer=k.social?.lastProposal
  if(this.canAsk('negotiation',0)&&offer&&this.offered!==offer&&t.day-offer.day<=1){
   const person=t.people.find(p=>npcId(p)===offer.to)
   const row=person?.social?.dialogues?.find(x=>x.peer===offer.from&&x.phase==='pending'&&x.op==='propose'&&x.at===offer.at)
   if(!row)this.offered=offer
   else if(eligible(person)&&t.people.some(p=>npcId(p)===offer.from&&eligible(p))){
    this.offered=offer
    return this.inspire('person',true,person,'有人提议'+offer.tag,row,'negotiation',0)
   }
  }
  if(!lab||!this.canAsk('knowledge'))return
  const latest=lab.history?.find(x=>x.op==='imprint')
  const visit=lab.visit
  if(this.canAsk('knowledge',23)&&visit&&this.visitSeen!==visit.day&&t.day<visit.until){
   const people=t.people.filter(p=>eligible(p)&&p.know?.length)
   if(people.length){
    this.visitSeen=visit.day
    const p=people[((t.seed>>>0)+t.day)%people.length]
    return this.inspire('person',true,p,'邻族来访',null,'knowledge',23)
   }
  }
  if(!this.canAsk('knowledge',22)||!latest||this.learnSeen===latest||t.day-latest.day>2)return
  const p=t.people.find(a=>npcId(a)===latest.who)
  if(!p||!eligible(p)||!p.know?.some(m=>m.id===latest.key&&m.until>t.day))return
  this.learnSeen=latest
  return this.inspire('person',true,p,'刚刚'+latest.how+'，有了新心得',null,'knowledge',22)
 }
 async inspire(id='',automatic=false,person=null,trigger='',dialogue=null,channel='',specified=null,ordinal=null,individual=false,voice=null,rating=null){
  if(!this.generate){this.message='未设置模型地址，族人照常行动';return}
  if(this.thinking||this.held||this.mic||this.pending){this.message='请先确认或取消当前指引';return}
  if(this.speed>1){this.message='加速中，暂用本地判断';return}
  const t=this.t,day=t.day
  const risk=automatic&&id==='auto'&&this.deepseek?hazardKey(t):''
  if(automatic&&id==='auto'&&!risk)this.lastRisk=''
  const permits=topic=>{
   if(!automatic||!this.deepseek)return true
   // A standing research wish already has its own change detector. Never
   // route a routine shortage into a second research call on the same facts.
   if(id==='auto'&&topic==='camp'&&t.knowledge.directive)return false
   const kind=channel||categoryFor(topic,!!t.knowledge.directive)
   const slot=specified??topicEvent(t,topic,topic==='camp'&&t.knowledge.directive?'research':null)
   if(!this.canAsk(kind,slot)||kind==='major'&&risk&&this.lastRisk===risk)return false
   if(this.frequency.mode!=='medium'||id!=='auto'||!t.knowledge.realm)return true
   // Reproducible per-opportunity sample without consuming simulation RNG.
   const lanes={camp:1,personal:2,customs:3,faith:4}
   return !lanes[kind]||frequencyDraw(t.seed,t.day,1830+lanes[kind])<.5
  }
  if(id&&id!=='auto'&&!permits(id))return
  const {info,request,error}=voice?.annual??context(t,person?npcId(person):this.selected,id,automatic,permits,person,true)
  if(error){if(!automatic)this.reject(error);return}
  const event=specified??topicEvent(t,info.topic,info.mode)
  const category=channel||categoryOf(event)
  if(automatic&&!this.canAsk(category,event))return
  if(automatic&&this.deepseek&&this.frequency.mode==='custom'&&!samples(this.frequency,event,frequencyDraw(t.seed,ordinal??Math.round(t.time*30),8680+event)))return
  // Only extra reflections after a solo activity enter the talent draw.
  // A spokesperson or a model's personal writing style never makes a
  // group event a personal one. The world keeps all its usual triggers.
  const bonus=individual&&automatic&&this.deepseek&&person&&category==='personal'&&info.topic==='person'
    ?this.reflection.draw(t,person,event,ordinal,this.frequency.mode,rating):null
  if(bonus&&!bonus.chosen)return
  if(specified!=null&&[9,10,11].includes(event)&&info.topic==='camp')info.mode='research'
  if(category==='major'&&risk)this.lastRisk=risk
  if(trigger){
   info.state.trigger=trigger
   while(info.state.items?.length&&JSON.stringify(info.state).length>rules.budget.snapshotChars)info.state.items.pop()
   if(JSON.stringify(info.state).length>rules.budget.snapshotChars)delete info.state.trigger
  }
  if(info.state.research&&info.state.role&&this.gates.at(-1)?.evidence?.actor===info.state.role.id&&request.topic!=='person')info.state.research.last=this.gates.at(-1).verdict
  if(info.state.research&&JSON.stringify(info.state).length>rules.budget.snapshotChars)delete info.state.research.last
  if(voice&&!voice.annual){
   const {role,stage}=info.state
   info.mode='speech'
   info.state={role,stage,exchange:voice.exchange}
  }
  if(info.state.role)info.scope=roleScope(info.state)
  const {topic,actor}=request
  const witness=info.state.role&&t.people.find(p=>npcId(p)===info.state.role.id)
  const controller=this.thinking=new AbortController()
  controller.stage='generation';controller.category=category;controller.event=event
  if(automatic)this.background=controller
  const timer=setTimeout(()=>controller.abort(),rules.budget.timeoutSeconds*1000)
  const fresh=()=>this.thinking===controller&&!controller.signal.aborted&&this.speed===1&&t.day-day<=2&&(!actor||t.people.includes(actor))&&(!witness||t.people.includes(witness))&&(!dialogue||person.social?.dialogues?.includes(dialogue))
  if(!voice)this.message=TOPICS[topic]+' · 正在商议'
  this.used++;this.calls.generated++;this.calls.unmeteredGeneration++
  this.byCategory[category]=(this.byCategory[category]||0)+1
  const label=events[event]
  this.generatedEvents[label]=(this.generatedEvents[label]||0)+1
  const entry={day,topic,automatic,category,...(bonus?{personalBonus:bonus.chance}:{}),event:label,frequency:this.deepseek?this.frequency.mode:undefined,mode:info.mode,actor:info.state.role?.id??(actor?npcId(actor):undefined),trigger:trigger||undefined,count:0,passed:0,decision:'none'}
  this.consultations.push(entry)
  if(this.consultations.length>128)this.consultations.shift()
  try{
   const receive=slot=>u=>{
     if(entry[slot]||!u||!Number.isSafeInteger(u.input)||!Number.isSafeInteger(u.output)||u.input<0||u.output<0||!u.input&&!u.output)return
     this.calls.unmeteredGeneration--
     entry[slot]={input:u.input,output:u.output,cached:Math.min(u.input,Math.max(0,Number.isSafeInteger(u.cached)?u.cached:0))}
     for(const k of ['input','output','cached'])this.calls[k]+=entry[slot][k]
   }
   let raw=await this.generate(info,controller.signal,receive('usage'))
   if(!fresh())return
   const line=raw?.line
   if(voice?.annual){
    entry.year=voice.annual.row.year
    entry.result=this.annals.finish(voice.annual,raw?.annal)?'recorded':'local'
    return
   }
   if(voice){
    entry.story=voice.e.thread;entry.beat=voice.e.beat.seq
    entry.line=this.speech.record(t,voice.e,line)
    entry.result=entry.line?'spoken':'abstained'
    return
   }
   if(line)entry.draft=line
   if(raw?.feeling)entry.feeling=this.reflection.remember(t,witness,raw.feeling,label)
   const repair=correction(info,raw)
   if(repair){
    this.used++;this.calls.generated++;this.calls.unmeteredGeneration++
    this.byCategory[category]++;this.generatedEvents[label]++
    entry.corrected=repair.fields
    const numbers=await this.generate(repair.info,controller.signal,receive('repairUsage'))
    if(!fresh())return
    raw=repair.apply(numbers)
   }
   controller.stage='decision'
   const choices=this.choices(request,raw)
   if(!choices.length&&this.recordProblem(request,raw)){
    entry.result='missing';return
   }
   entry.count=Array.isArray(raw)?raw.length:0;entry.passed=choices.length
   let index=0
   if(choices.length>1&&!this.generate.feasibilityOnly&&this.willJudge(event,this.calls.generated,true)&&!choices.some(c=>evidence(t,c))){
    const receive=this.trackDecision(entry,event)
    try{
     const signal=typeof AbortSignal!=='undefined'&&AbortSignal.any?AbortSignal.any([controller.signal,AbortSignal.timeout(4500)]):controller.signal
     const pick=await this.adapter.judge({...info,candidates:choices.map(c=>c.plan)},signal,receive)
     if(!Number.isInteger(pick)||!choices[pick])throw Error('invalid choice')
     index=pick;entry.decision='p'+pick
    }catch{entry.decision='fallback'}
   }
   if(!fresh())return
   const chosen=choices[index]
   if(chosen){
    if(info.mode==='research')entry.hypothesis={title:chosen.plan.name,reason:chosen.plan.why,from:info.state.research?.experience||[],verified:false}
    const decision=await this.assess(chosen,controller,event)
    if(!fresh())return
    if(!decision.ok){
     entry.result='deferred'
     this.recordProblem(request,[chosen.plan],decision.msg===verdicts[1]?'暂缓试验':'另寻办法')
     if(automatic&&t.knowledge.directive&&decision.msg===verdicts[1]){
      // Gather evidence without building, rolling or consuming ingredients.
      const b=chosen.plan.steps[0][1]
      const input=Array.isArray(b?.inputs)?b.inputs[0]?.[0]:null
      const test=info.state.items?.find(row=>row[1].includes(input))?.[4]?.[0]?.[0]
      const probe={goal:'story',source:'settlement',topic:'camp',plan:{name:'查验材料',why:'试作条件尚不清楚',
       steps:[['compose',[['observe','天气'],...(test?[['inspect',input,test]]:[['compare','记忆']]),['remember','self','缺少试验依据']]]]}}
      if(!t.knowledge.social?.saved?.查验材料&&previewStory(t,probe).ok)this.perform(probe)
     }
     this.message=decision.msg;return
    }
    if(decision.key&&decision.key!==JSON.stringify(evidence(t,chosen)?.state)){
     entry.result='changed';this.message='情况变化，暂缓试作';return
    }
    if(automatic&&t.knowledge.realm){
     if(line&&raw.length===1)this.previewLines.set(chosen,line)
     this.perform(chosen)
     entry.result=this.feedback==='done'?'started':'declined'
     return
    }
    this.gatePending=decision.key;this.gateCommand=JSON.stringify(chosen)
   }
   if(!chosen&&automatic&&t.knowledge.realm){entry.result='abstained';return}
   this.offer(chosen)
   if(this.pending&&line&&raw.length===1)this.previewLines.set(this.pending,line)
   entry.result=this.pending?'preview':'declined'
  }catch{
   entry.result='failed'
   if(fresh())this.message='本轮未取得有效提议，族人照常生活'
  }finally{
   clearTimeout(timer)
   if(!fresh()){entry.result='expired';if(this.thinking===controller)this.message='超时或情况变化，提议已作废'}
   if(this.thinking===controller)this.thinking=null
   if(this.background===controller)this.background=null
  }
 }
 control(verb,id,record,path,plan){
  if(verb==='decision-settings'){
   this.feedback=this.setDecisionFrequency(id)?'done':'reject'
   return
  }
  if(verb==='ai-settings'){
   this.feedback=this.setFrequency(id)?'done':'reject'
   return
  }
  if(this.background&&this.thinking===this.background){
   this.background.abort();this.thinking=null;this.background=null
  }
  if(verb==='cancel'){
   if(this.held){this.putBack();this.message='已放回原位';return}
   this.thinking?.abort();this.thinking=null
   if(this.mic)this.mic.abort()
   this.mic=null
   if(!this.pending)this.selected=''
   this.pending=null;this.message='已取消'
  }else if(verb==='release')this.mic?.stop()
  else if(verb==='pause')this.paused=!this.paused
  else if(verb==='speed'){
   this.speed=this.speed===1?5:1
   if(this.speed>1&&this.thinking){this.thinking.abort();this.thinking=null;this.message='加速中，停止商议'}
  }
  else if(this.mic||this.thinking)return
  else if(verb==='drop')this.releaseHand(id,path)
  else if(this.held)return
  else if(verb==='grab')this.beginHand(id)
  else if(verb==='introduce')this.propose('introduce',path,id)
  else if(verb==='utterance')void this.transcript(id,this.selected,path)
  else if(verb==='power')this.power(id)
  else if(verb==='plan')this.proposePlan(id,plan)
  else if(['rain','bolt','ring','bloom','gale'].includes(verb))this.propose(verb,path)
  else if(this.pending?.goal==='hand'&&verb!=='ok')return
  else if(verb==='accept'||verb==='return'){
   if(!this.t.pending){this.reject('火塘前还没有供品');return}
   this.pending={gift:verb==='accept',source:this.t.pending}
   const g=this.t.pending
   this.message=verb==='accept'?'收下粮 '+g.food+'、柴 '+g.wood+' · 神力 +'+Math.min(g.gain,this.t.cap+g.inc-this.t.power)+' · 上限 +'+g.inc:'将祭品分还各家'
  }
  else if(verb==='idea')void this.inspire(id)
  else if(verb==='select'){
   if(!this.t.people.some(p=>npcId(p)===id))return
   this.selected=id;this.pending=null;this.message='A 预览赐福    X 取水    Y 捡枝'
  }else if(verb==='ok')this.confirm()
  else if(verb==='voice'&&record){
   const target=this.selected
   this.pending=null;this.message='聆听中 · 松开说话键结束'
   const mic=this.mic=record()
   mic.result.then(text=>{
    if(this.mic!==mic)return
    this.mic=null
    if(/^(听听他的想法|围火商议|听听她的想法)[。！]?$/.test(text))void this.inspire()
    else this.transcript(text,target,path)
   }).catch(e=>{if(this.mic===mic){this.mic=null;this.message=e.message}})
  }else if(verb==='grace'||Object.hasOwn(verbs,verb))this.prepare(verb)
 }
 step({seq,dt,verb='',id='',path,plan},record){
  if(seq===this.seq&&this.last)return this.last
  if(seq!==this.seq+1||!Number.isSafeInteger(seq)||!Number.isFinite(dt)||dt<0||typeof verb!=='string'||typeof id!=='string')throw Error('invalid step')
  this.effect=null;this.feedback=''
  if(verb)this.control(verb,id,record,path,plan)
  if(this.held||this.pending?.goal==='hand'){
   this.holdAge+=Math.min(dt,.3)
   if(this.holdAge>35){this.putBack();this.pending=null;this.reject('操作超时，已撤销')}
  }
  const frozen=this.paused||this.pending?.goal==='hand'
  if(!frozen)this.acc+=Math.min(.3,dt)*this.speed*.21
  while(this.acc+1e-9>=1/30){this.t.tick(1/30);this.s.step(this.t);this.acc-=1/30}
  const k=this.t.knowledge,wish=k?.directive
  const room=!frozen&&this.speed===1&&!verb&&dt>0&&!this.held&&!this.mic&&!this.pending&&!this.thinking
  const automatic=this.adapter?.auto||k.realm&&this.adapter?.realmAuto
  if(k.realm)this.annals.observe(this.generate,automatic&&this.deepseek&&this.generate?.supportsAnnals&&this.speed===1&&this.canAsk('camp',15))
  if(this.speed!==1||!this.canAsk('camp',15))this.annals.pending=null
  if(k.realm)this.speech.observe(this.t,automatic&&this.deepseek&&this.generate?.supportsLines&&this.speed===1)
  if(room&&automatic&&k.realm)this.feed.observe(this.t)
  const available=room&&this.generate
  const study=wish||k.inquiry?.ambient&&this.deepseek&&automatic&&k.inquiry
  if(available&&study&&this.canAsk('construction',researchEvent(this.t))&&!k.inquiry?.done&&!k.inquiry?.waiting&&this.lastObservation!==k.nextChoice&&!this.t.errands?.active.length&&(!k.lab?.retry||k.lab.retry.gap)&&!k.sailing){
   this.lastObservation=k.nextChoice
   const key=researchKey(this.t)
   if(!this.researchSeen.has(key)){
    this.researchSeen.add(key)
    if(this.researchSeen.size>64)this.researchSeen.delete(this.researchSeen.values().next().value)
    void this.inspire('camp',true,null,wish?'':'族人共同注意到一个问题',null,'construction',researchEvent(this.t))
   }
  }
  if(available&&!this.thinking&&(this.generate.auto||k.realm&&this.generate.realmAuto)){
   if(k.realm)this.consultMemory()
   if(!this.thinking&&k.realm&&this.deepseek&&this.canAsk('construction',8)&&!wish)this.consultBuilding()
   if(!this.thinking&&(!wish||this.deepseek)&&this.checkedDay<this.t.day){
    this.checkedDay=this.t.day;void this.inspire('auto',true)
   }
   if(!this.thinking&&k.realm&&this.annals.pending){
    const annual=this.annals.pending
    this.annals.pending=null
    void this.inspire('camp',true,null,'',null,'camp',15,annual.row.year,false,{annual})
   }
   if(!this.thinking&&this.deepseek&&k.realm)this.consultSpeech()
   if(!this.thinking&&this.deepseek&&k.realm)this.consultRoutine()
  }
  if(room&&automatic&&!this.thinking&&k.realm)this.considerDecisions()
  const t=this.t,people=t.people.map(p=>({...present(t,p),...this.reflection.view(t,p),speech:this.speech.view(t,npcId(p))})),hands=handView(t),ai=this.budget()
  if(this.selected&&!people.some(p=>p.id===this.selected)){
   this.selected='';this.pending=null;this.message='该族人已离开'
  }
  this.seq=seq
  return this.last={seq,annal:this.annals.view(),research:inquiryView(t),day:t.day,power:Math.floor(t.power),speed:frozen?0:this.speed,
   ...(t.knowledge?.realm?.rounds?{stores:workStores(t),wildlife:wildlifeView(t)}:{}),
   ai,preview:planTrace(t,this.pending),hands,wheel:wheel(t,hands,ai),held:this.held,feedback:this.feedback,effect:this.effect,
   aiming:this.pending?.goal==='hand',busy:!!(this.mic||this.thinking),
   water:Math.floor(t.field.water),pending:!!this.pending,selected:this.selected,
   message:this.message||'',log:t.logs?.[0]?.msg||'',people,
   spring:locate(t.field.stores.water),reeds:locate(t.field.stores.reed)}
 }
 save(){this.putBack();return buildSave(this.t,this.s)}
}

