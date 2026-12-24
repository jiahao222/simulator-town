import {yearBoundary} from './yearbook.js'
import {initLand} from './subsistence.js'
import {advancePrimitive} from './routine.js'
import {apprenticeship,practiced,recordWork} from './experience.js'
import {openInquiry,setback} from './inquiry.js'
// The model can propose goals, shapes or a finite disturbance. Movement,
// skill, material consumption and actual outcomes are resolved here.
import {normalizePlan,TOPICS,notePlan,eventPlausible,grounded} from './ideas.js'
import {partRecipe,finishRig,rigFor,rigSpeed,normalizeAssembly,exampleTool} from './assembly.js'
import {stockRoute,loadStock,unloadStock,checkLaw,adopt,repeal,releaseStock,signal,toolEvent,deliveryEvent,shared} from './customs.js'
import {normalizeHand,commitHand} from './handWorld.js'
import {normalizeGrace,bestow} from './grace.js'
import {inspectRite} from './sanctum.js'
import {evaluateDesign} from './affordance.js'
import {seedCamp,briefFor,localDesign,currentNeed,recordDesign,normalizeInvention,recipeFor,bestTool,getTool,rememberUse,targetNames} from './discovery.js'
import {normalizeEvent,beginEvent,localEvent,describeEvent} from './worldEvent.js'
import {availableForNpc,npcId} from './npcIntent.js'
import {matchesPickup,inventory,programOp,compileProgram,changeStock,finishProgram} from './atoms.js'
import {isSocial} from './social/library.js'
import {realmOptions,socialPlan} from './pursuits.js'
import {clearNav,safeSpawn,safeDelivery,stepResident,springApproach} from './navigation.js'

export const SKILLS=['采集','拾枝','手作','祭仪']
export const GOALS={
 basket:{name:'编织桦皮篮',product:'桦皮篮',input:{wood:2},prepare:{wood:'剥取桦皮'},make:[2,12,5.8],benefit:'采野莓每趟多带 1 份'},
 pouch:{name:'缝制鹿皮挎包',product:'鹿皮挎包',input:{wood:1,hide:1},prepare:{wood:'削制木扣'},make:[2,20,7.2],benefit:'采集草药每趟多带 1 份'},
 forage:{name:'采莓备粮',input:{berries:2},stock:'food',benefit:'带回的野莓补充口粮'},
 fuel:{name:'拾枝备柴',input:{wood:2},stock:'wood',benefit:'带回的枯枝补充木材'}
}
export const SOURCES={local:'自主',player:'指引',person:'个人心愿',settlement:'聚落议案'}
export const actionSite=(t,id)=>t.field.stores[id]??t.field.nodes.find(n=>n.id===id)
const has=(t,id)=>!!t.errands?.items.some(i=>i.goal===id)
export const extraLoad=(t,id)=>Math.max(bestTool(t,id)?.capacity||0,Number(id==='berries'&&has(t,'basket')||id==='herbs'&&has(t,'pouch')))
const fail=msg=>({ok:false,msg})
export function normalizeAction(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||!Object.hasOwn(c,'goal')||!Object.hasOwn(c,'source'))return null
 const {goal,source,actor}=c
 if(goal==='hand')return normalizeHand(c)
 if(goal==='grace')return normalizeGrace(c)
 if(goal==='repeal')return source==='player'&&Object.keys(c).length===3&&Number.isSafeInteger(c.id)&&c.id>0?{goal,source,id:c.id}:null
 if(goal==='release')return source==='player'&&Object.keys(c).length===2?{goal,source}:null
 if(goal==='investigate'&&source==='local'&&Object.keys(c).length===6&&['原料不足','暂缓试验','另寻办法','技能不足'].includes(c.reason)&&typeof c.name==='string'&&/^[\u3400-\u9fff]{2,12}$/.test(c.name)&&
   Number.isInteger(c.skill)&&c.skill>=0&&c.skill<=3&&(c.gap===null||Array.isArray(c.gap)&&c.gap.length===4&&[c.gap[0],c.gap[2]].every(x=>typeof x==='string'&&/^[\u3400-\u9fff]{1,14}$/.test(x))&&
   [c.gap[1],c.gap[3]].every(x=>Number.isInteger(x)&&x>=0&&x<=12)&&c.gap[1]>c.gap[3]))return {goal,source,name:c.name,reason:c.reason,skill:c.skill,gap:c.gap}
 if(goal==='oracle'&&source==='player'&&Object.keys(c).length===3&&typeof c.text==='string'&&/^[\u3400-\u9fff，。、！？]{2,64}$/.test(c.text))return {goal,source,text:c.text}
 if(goal==='settle'&&source==='world'&&realmOptions(c.realm)&&Object.keys(c).length===3)return {goal,source,realm:realmOptions(c.realm)}
 if(goal==='settle'&&source==='world'&&c.sandbox===true&&realmOptions(c.realm)&&Object.keys(c).length===4)return {goal,source,sandbox:true,realm:realmOptions(c.realm)}
 if(goal==='settle')return source!=='world'?null:Object.keys(c).length===2?{goal,source}:
   Object.keys(c).length===3&&c.sandbox===true?{goal,source,sandbox:true}:null
 if(goal==='event'){
  const event=normalizeEvent(c.event)
  return event&&['model','local'].includes(source)&&Object.keys(c).length===3?{goal,source,event}:null
 }
 if(typeof goal!=='string'||(!Object.hasOwn(GOALS,goal)&&goal!=='invent'&&goal!=='water'&&goal!=='story'&&goal!=='gather'&&goal!=='learn'&&goal!=='join'&&goal!=='transfer')||
    typeof source!=='string'||!Object.hasOwn(SOURCES,source))return null
 if(source==='person'&&actor===undefined||source==='settlement'&&actor!==undefined)return null
 if(actor!==undefined&&(typeof actor!=='string'||!/^[ACP][0-9]{1,10}$/.test(actor)))return null
 const n=Object.keys(c).length-(actor===undefined?2:3)
 const base=actor===undefined?{goal,source}:{goal,source,actor}
 if(goal==='story'){
  const plan=normalizePlan(c.topic,c.plan)
  if(!plan||n!==2||['event','faith'].includes(c.topic)&&actor!==undefined)return null
  return {...base,topic:c.topic,plan}
 }
 if(goal==='transfer')return n===3&&['camp','store'].includes(c.from)&&['food','water','wood'].includes(c.key)&&Number.isInteger(c.count)&&c.count>=1&&c.count<=3?
  {...base,from:c.from,key:c.key,count:c.count}:null
 if(goal==='join'){
  const part=normalizeAssembly(c.name,c.parts)
  return n===2&&part?{...base,name:part[1],parts:part[2]}:null
 }
 if(goal==='learn')return n===1&&Number.isInteger(c.skill)&&c.skill>=0&&c.skill<3?{...base,skill:c.skill}:null
 if(goal==='gather')return n===2&&['berries','wood','herbs'].includes(c.site)&&Number.isInteger(c.count)&&c.count>=1&&c.count<=3?
  {...base,site:c.site,count:c.count}:null
 if(n!==(goal==='invent'?4:0))return null
 if(goal!=='invent')return base
 const idea=normalizeInvention(c)
 return idea?{...base,...idea}:null
}

// Every work step declares which skill is being used. The same operation is
// read when assigning the job, charging work time and awarding practice.
export function compileGoal(t,goal,g=GOALS[goal]){
 if(goal==='transfer')return [
  {op:'move',to:g.from,label:g.from==='camp'?'走向火塘':'走向储藏处'},
  {op:'skill',skill:0,min:0,seconds:.65*g.count,label:'分装'+g.goods},
  {op:'load',from:g.from,key:g.key,count:g.count,label:'拿起'+g.goods},
  {op:'move',to:g.from==='camp'?'store':'camp',label:g.from==='camp'?'送往储藏处':'带回火塘'},
  {op:'deliver',label:g.name}]
 if(goal==='water')return [
  {op:'move',to:'camp',label:'回营取器'},{op:'equip',label:'带上盛水器'},
  {op:'move',to:'water',label:'前往石泉'},
  {op:'skill',skill:0,min:0,seconds:1.5,label:'俯身汲水'},{op:'fill',label:'灌满水'},
  {op:'move',to:'camp',label:'负水回营'},{op:'deliver',label:'交付清水'}]
 const steps=[]
 for(const [id,base] of Object.entries(g.input)){
  const n=actionSite(t,id),count=g.exact?base:g.stock&&t.knowledge?Math.max(base,Math.min(n.stock,base+extraLoad(t,id))):base+(g.stock?extraLoad(t,id):0)
  steps.push({op:'move',to:id,label:'前往'+n.name},
   {op:'skill',skill:n.job,min:0,seconds:n.seconds??1.9,label:g.prepare?.[id]??n.verb},
   {op:'take',site:id,count,label:'装好'+n.goods+' × '+count})
 }
 if(g.make){
  const [skill,min,seconds]=g.make
  steps.push({op:'move',to:'work',label:'运料到工位'},
   {op:'skill',skill,min,seconds,label:g.name},
   {op:'make',label:'收好'+g.product})
 }
 steps.push({op:'move',to:'camp',label:'背回营地'},{op:'deliver',label:'交付营地'})
 return steps
}
export function workRate(p,j){
 return .7+.01*p.skills[j]+(p.preferred===j?.1:0)
}
function planLesson(t,cmd){
 const j=cmd.skill
 if(t.errands?.active.length>=3||t.errands?.active.some(q=>q.goal==='learn'))return fail('有人正在跟师')
 const pool=t.people.filter(p=>availableForNpc(p,t.time)&&p.clan===t.society.player&&!p.carry&&p.i!==t.sanctum.smith)
 const mentor=pool.filter(p=>p.job===j).sort((a,b)=>b.skills[j]-a.skills[j])[0]
 if(!mentor)return fail('没人示范这门手艺')
 const p=pool.filter(p=>(!cmd.actor||npcId(p)===cmd.actor)&&p.skills[j]+6<=mentor.skills[j])
  .sort((a,b)=>a.skills[j]-b.skills[j])[0]
 if(!p)return fail('没有合适的师徒')
 const teacher=t.nameOf(mentor.i).split(' · ')[0],name='跟'+teacher+'学'+SKILLS[j]
 const steps=[{op:'move',to:'mentor',label:'去找'+teacher},
  {op:'skill',skill:j,min:0,seconds:3.5,label:name},{op:'deliver',label:'记下窍门'}]
 return {ok:true,cmd,p,steps,skill:j,g:{name,teacher:npcId(mentor)}}
}
export function planAction(t,c){
 c=normalizeAction(c)
 if(!c||!t.society||!t.field)return fail('当前没有可执行的林野任务')
 if(c.goal==='learn'&&t.knowledge)return planLesson(t,c)
 let transfer
 if(c.goal==='transfer'){
  const reason=stockRoute(t,c.from,c.key,c.count)
  if(reason)return fail(reason)
  const goods=({wood:'木材',food:'口粮',water:'清水'})[c.key]
  transfer={from:c.from,key:c.key,count:c.count,goods,name:(c.from==='camp'?'储藏':'领回')+goods+' × '+c.count}
 }
 const g=transfer??GOALS[c.goal]??(t.knowledge&&c.goal==='join'?partRecipe(c.name,c.parts):t.knowledge&&c.goal==='gather'?
  {name:actionSite(t,c.site).verb,input:{[c.site]:c.count},stock:({berries:'food',wood:'wood',herbs:'herb'})[c.site],exact:true}:
  t.knowledge&&c.goal==='invent'?recipeFor(c.design):t.knowledge&&c.goal==='water'?{name:'取水'}:null)
 if(!g)return fail('这项任务需要新的营地')
 const live=t.errands?.active||[]
 const tool=bestTool(t,g.stock?Object.keys(g.input)[0]:c.goal)
 if(c.goal==='gather'&&c.count>actionSite(t,c.site).load+extraLoad(t,c.site))return fail('一趟带不下')
 if(c.goal==='water'&&(!tool||t.field.water<=0))return fail(!tool?'需要空闲的防漏容器':'石泉暂时干涸')
 if(g.make&&has(t,c.goal))return fail('营地已配备'+g.product)
 if(live.length>=3)return fail('已有三人外出劳作')
 if(live.some(q=>q.goal===c.goal))return fail(g.name+'正在进行')
 const steps=compileGoal(t,c.goal,g),uses=steps.filter(s=>s.op==='skill')
 for(const s of steps)if(s.op==='take'){
  const n=actionSite(t,s.site)
  // Do not offer the same stock to two plans. Recheck at pickup, since
  // weather and independent foragers can still deplete a patch.
  let reserved=0
  for(const q of live)for(let i=q.index;i<q.steps.length;i++){
   const a=q.steps[i]
   if(a.op==='take'&&a.site===s.site)reserved+=a.count
  }
  if(n.stock-reserved<s.count)return fail(n.name+'还缺 '+(s.count+reserved-n.stock)+' 份'+n.goods)
 }
 const start=actionSite(t,steps[0].to)??{x:-.147,y:.42}
 let best=Infinity,p=null,free=0
 for(const who of t.people){
  if(c.actor!==undefined&&npcId(who)!==c.actor)continue
  if(!availableForNpc(who,t.time)||who.clan!==t.society.player||who.carry||who.i===t.sanctum.smith)continue
  free++
  if(!uses.every(s=>who.skills[s.skill]>=s.min))continue
  // Estimated seconds of travel + work. Ties keep the stable population order.
  let score=Math.hypot(who.x-start.x,who.y-start.y)/.16
  for(const s of uses)score+=s.seconds/workRate(who,s.skill)
  if(score<best){p=who;best=score}
 }
 const gate=uses[uses.length-1]
 if(!p)return fail(!free?'暂时没有空闲人手':'需要'+SKILLS[gate.skill]+'达到 '+gate.min+' 级')
 if(practiced(t,p,g,c.design||g.design))gate.seconds*=.9
 return {ok:true,p,cmd:c,steps,skill:gate.skill,g,tool}
}
function nextStep(t,p){
 const q=p.errand,s=q.steps[++q.index]
 q.elapsed=0;q.progress=0
 q.job=s.skill??q.steps[q.index+1]?.skill??q.job
 p.walk=s.op==='move'
 p.carry=!!q.cargo&&p.walk
 if(p.walk){
  const n=actionSite(t,s.to)
  q.dest=s.at??(s.to==='water'||s.to==='herbs'?springApproach(p):n?[n.x,n.y]:s.to==='store'?safeSpawn(-.066,.284,p.i):s.to==='work'?safeSpawn(...t.jobSites[2],p.i):safeDelivery(p,.115))
 }
 p.delivery=p.carry?q.dest:null
 clearNav(p)
}
function segment(story,i,actor){
 const [op,key,n]=story.plan.steps[i]
 const who=actor?{actor,source:story.source==='settlement'?'local':story.source}:{source:story.source}
 if(op==='make')return {...who,goal:'invent',target:key,design:n,origin:story.source==='player'&&story.topic!=='invention'?'local':'model',cause:story.source==='player'?'player':'need'}
 if(op==='store'||op==='withdraw')return {...who,goal:'transfer',from:op==='store'?'camp':'store',key,count:n}
 if(op==='join')return {...who,goal:'join',name:key,parts:n}
 if(op==='learn')return {...who,goal:'learn',skill:key}
 if(op==='fetch')return {...who,goal:'water'}
 return {...who,goal:'gather',site:key,count:n}
}
function handover(t,cmd,previous){
 const next=t.people.find(p=>npcId(p)!==previous&&availableForNpc(p,t.time)&&!p.carry&&p.clan===t.society.player&&p.i!==t.sanctum.smith)
 if(!next)return false
 cmd.actor=npcId(next)
 return true
}
function storyStep(t,story,i,actor,outcomes=[]){
 const cmd=segment(story,i,actor)
 const r=story.plan.steps[i][0]==='fetch'&&story.plan.steps[i][1]==='other'&&!handover(t,cmd,actor)?
  fail('没有人能接手水器'):startAction(t,cmd)
 if(!r.ok){
  notePlan(t,story,actor,'cancel',r.msg)
  return r
 }
 const q=r.p.errand
 q.story=story;q.part=i;q.outcomes=outcomes
 q.source=story.source
 q.title=story.plan.name+' · '+(i+1)+'/'+story.plan.steps.length
 return r
}

// Simulate stock reservations and tool capabilities across the whole plan
// before showing it to a judge. Recheck each step when the worker reaches it.
export function previewStory(t,raw){
 const c=normalizeAction(raw)
 if(!c||c.goal!=='story'||!t.knowledge)return fail('方案格式无效')
 const {topic,plan}=c,first=plan.steps[0],execution=[]
 if(!grounded(t,plan))return fail('说法与记录不符')
 if(isSocial(first[0]))return socialPlan(t,c)
 if(programOp(first[0]))return compileProgram(t,c)
 if(topic==='event')return eventPlausible(t,first[1],plan.why)?{ok:true,cmd:c,execution:first[1].effects.map(e=>({...e,days:first[1].days}))}:fail('当地条件不符')
 if(topic==='faith'){
  if(t.wild||t.pending||t.sanctum.vow!=='auto'||!inspectRite(t,{op:'vow',key:first[1]}).ok)return fail('当前不能更改献礼')
  return {ok:true,cmd:c,execution:[{op:'vow',key:first[1]}]}
 }
 const rule=first[0]==='bind'
 if(rule){
  const reason=checkLaw(t,first)
  if(reason)return fail(reason)
  execution.push({op:'bind',name:first[1],clauses:first[2]})
 }
 let actor=c.actor,p=null,tool=bestTool(t,'water'),water=t.field.water
 const left={}
 for(const node of [...t.field.nodes,t.field.stores.hide,t.field.stores.reed])left[node.id]=node.stock
 for(const q of t.errands?.active||[])for(const step of q.steps.slice(q.index))if(step.op==='take')left[step.site]-=step.count
 for(let i=rule?1:0;i<plan.steps.length;i++){
  const cmd=segment(c,i,actor)
  if(cmd.goal==='water'){
   if(plan.steps[i][1]==='other'){
    if(!handover(t,cmd,actor))return fail('没有人能接手水器')
    actor=cmd.actor
   }
   if(!tool||water<=0)return fail('缺少可携带的防漏器具或泉水')
   water-=tool.capacity
   if(p){execution.push(...compileGoal(t,'water').map(s=>({...s,actor,part:i})));continue}
  }
  const r=planAction(t,cmd)
  if(!r.ok)return r
  if(!p){p=r.p;actor=npcId(p)}
  execution.push(...r.steps.map(s=>({...s,actor,part:i})))
  for(const step of r.steps)if(step.op==='take'&&(left[step.site]-=step.count)<0)return fail('途中原料不足')
  if(cmd.goal==='invent'){
   const made=evaluateDesign(cmd.design)
   if(made.targets.includes('water'))tool=made
  }
 }
 return {ok:true,cmd:c,p,execution}
}
function enactStory(t,c){
 const trial=previewStory(t,c)
 if(!trial.ok)return trial
 const {cmd}=trial,{topic,plan}=cmd
 let p=null
 if(isSocial(plan.steps[0][0])){
  const result=socialPlan(t,cmd,true)
  if(!result.ok)return result
  p=result.p||null
 }else if(programOp(plan.steps[0][0])){
  const {design,use,part,sink,skill,steps}=trial
  if(design&&t.knowledge.lab?.retry?.gap)delete t.knowledge.lab.retry
  p=trial.p
  const ledger=t.errands??={active:[],items:[],history:[],finished:0}
  if(cmd.source==='player')t.beforeNpcOrder?.([p])
  delete p.npcIntent
  const q=p.errand={goal:'program',story:cmd,part:0,outcomes:[],source:cmd.source,actor:npcId(p),
    started:t.time,name:t.nameOf(p.i),title:plan.name,design,device:use?part.id:null,toolId:use?part.legacy:null,
    sink:sink?.id,treatment:trial.treatment,payload:use?.[3],steps,skill,job:skill,index:-1,pack:{},cargo:null,dest:null}
  ledger.active.push(q)
  nextStep(t,p)
 }else if(topic==='event'||topic==='faith'){
  const data=plan.steps[0][1]
  const ok=topic==='event'?beginEvent(t,data,'model'):t.rite({op:'vow',key:data}).ok
  if(!ok)return fail('情况已经变化')
  notePlan(t,cmd,null,'done',plan.name)
 }else{
  const rule=plan.steps[0][0]==='bind'
  if(rule)adopt(t,plan.steps[0],cmd.source)
  if(!rule||plan.steps.length>1){
   const result=storyStep(t,cmd,rule?1:0,cmd.actor)
   if(!result.ok)return result
   p=result.p
  }else notePlan(t,cmd,null,'done','立约 · '+plan.steps[0][1])
 }
 const msg=plan.name+' · '+plan.why
 t.log((p?t.nameOf(p.i):TOPICS[topic])+' · '+msg)
 return {ok:true,cmd,p,msg}
}
export function startAction(t,raw){
 if(raw?.goal==='investigate'){
  const cmd=normalizeAction(raw)
  return cmd?setback(t,cmd):fail('研究问题无效')
 }
 if(raw?.goal==='oracle'){
  const cmd=normalizeAction(raw)
  if(!cmd||!t.knowledge?.realm)return fail('未能听清神谕')
  const free=!t.knowledge.realm.devotion&&!t.knowledge.directive&&t.time===0
  if(!free&&t.power<1)return fail('传达神谕需要一点神力')
  if(!free){t.power--;t.sanctum.spent++}
  openInquiry(t,cmd.text)
  return {ok:true,cmd,msg:'族人听见了神谕 · '+cmd.text}
 }
 if(raw?.goal==='hand')return commitHand(t,raw)
 if(['grace','repeal','release'].includes(raw?.goal)){
  const cmd=normalizeAction(raw)
  if(!cmd||!t.knowledge)return fail('当前世界无法执行')
  if(cmd.goal==='grace')return bestow(t,cmd)
  const r=cmd.goal==='repeal'?repeal(t,cmd.id):releaseStock(t)
  return r.ok?{...r,cmd}:r
 }
 if(raw?.goal==='story')return enactStory(t,raw)
 if(raw?.goal==='settle'||raw?.goal==='event'){
  const cmd=normalizeAction(raw)
  if(cmd?.goal==='settle'&&seedCamp(t)){
    if(cmd.sandbox)t.knowledge.sandbox=true
    if(cmd.realm){t.knowledge.realm=cmd.realm;initLand(t);yearBoundary(t,t.day)}
    return {ok:true,cmd,msg:t.knowledge.env.label}
  }
  if(cmd?.event&&beginEvent(t,cmd.event,cmd.source))
   return {ok:true,cmd,msg:cmd.event.name+' · '+describeEvent(cmd.event)}
  return fail('当前无法发起这场变故')
 }
 const plan=planAction(t,raw)
 if(!plan.ok)return plan
 const {cmd,p,steps,skill,g,tool}=plan
 const ledger=t.errands??={active:[],items:[],history:[],finished:0}
 if(cmd.source==='player')t.beforeNpcOrder?.([p])
 delete p.npcIntent
 const q=p.errand={goal:cmd.goal,source:cmd.source,actor:npcId(p),name:t.nameOf(p.i),started:t.time,
  steps,skill,job:skill,index:-1,pack:{},cargo:null,dest:null}
 if(cmd.goal==='invent'){
  q.idea=normalizeInvention(cmd)
  q.recipe=g
 }
 if(['gather','learn','join','transfer'].includes(cmd.goal))q.recipe=g
 if(g.stock){
  const site=Object.keys(g.input)[0],rig=rigFor(t,site)
  if(rig){q.rig=rig;q.site=site}
 }
 if(tool)q.toolId=tool.id
 q.title=g.name
 ledger.active.push(q)
 if(cmd.goal!=='water')toolEvent(t,q,'borrow',q.actor)
 nextStep(t,p)
 const msg=q.name+' · '+SKILLS[skill]+' '+Math.floor(p.skills[skill])+' · '+q.title
 t.log(SOURCES[q.source]+' · '+msg)
 return {ok:true,msg,cmd,p}
}
export function issueAction(t,study,raw){
 const result=startAction(t,raw)
 if(result.ok)study?.record(t,'action',result.cmd)
 return result
}
// Explicit experiments can use the next regular model slot. Only the
// validated result enters the event log. Offline play never waits for Pi.
export function directedTask(t,actor,goal,twice=false){
 if(!t.knowledge||!actor)return fail('请先指向或单选一位族人')
 const steps=[]
 if(goal==='water'){
  if(!bestTool(t,'water')){
   const brief=briefFor(t,'water','player')
   if(!brief)return fail('缺少制作水器的材料')
   steps.push(['make','water',localDesign(t,brief)])
  }
  steps.push(['fetch'])
  if(twice)steps.push(['fetch'])
 }else if(goal==='forage'||goal==='fuel')steps.push(['collect',goal==='fuel'?'wood':'berries',2])
 else if(goal==='assemble')steps.push(exampleTool,['collect','berries',1])
 else return fail('请指定取水、采野莓、捡枯枝或组装采果梳')
 const name=goal==='water'?twice?'取两次水':steps.length>1?'制器取水':'去取水':goal==='assemble'?'组装采果梳':GOALS[goal].name
 return previewStory(t,{goal:'story',topic:'camp',source:'player',actor,plan:{name,why:'听从守护神的指引。',steps}})
}
export function issueNeed(t,study,goal){
 if(!t.knowledge)return fail('请从新的营地开始')
 if(goal==='assemble')return issueAction(t,study,{goal:'story',topic:'camp',source:'player',plan:{
  name:'采果梳试作',why:'把木齿和苇束系在一根枝上，去坡上试手。',steps:[exampleTool,['collect','berries',1]]}})
 if(goal==='custom')return t.queueIdea?.({kind:'custom'})??fail('请在常速世界推演中商议新约')
 if(goal==='commons'){
  const steps=[shared]
  if(!bestTool(t,'water')){
   const brief=briefFor(t,'water','player')
   if(!brief)return fail('还缺制器材料')
   steps.push(['make','water',localDesign(t,brief)],['fetch','other'])
  }else steps.push(['fetch'])
  steps.push(['fetch'])
  return issueAction(t,study,{goal:'story',source:'player',topic:'custom',plan:{
   name:'泉边共用之约',why:'谁借了水器谁还，守约久了大家才安心。',steps}})
 }
 if(goal==='faith')return t.queueIdea?.({kind:'faith'})??fail('需要开启世界推演并完成结族')
 if(goal==='event'){
  if(t.knowledge.event)return fail('上一场变故尚未结束')
  return t.queueIdea?.({kind:'event'})??issueAction(t,study,{goal:'event',source:'local',event:localEvent(t)})
 }
 if(goal==='water'&&bestTool(t,'water'))return issueAction(t,study,{goal,source:'player'})
 if(t.errands?.active.some(q=>q.goal==='invent'||goal==='water'&&q.goal==='water'))return fail('族人已经在做了')
 const target=goal==='water'?'water':currentNeed(t,19),cause=goal==='water'?'player':'spark'
 const brief=briefFor(t,target,cause)
 if(!brief)return fail('材料不足，等倒木滩补充枝材')
 return t.queueIdea?.({kind:'invent',target,cause})??issueAction(t,study,{
  goal:'invent',target,cause,source:'player',origin:'local',design:localDesign(t,brief)})
}
export function actionLabel(p){
 const q=p.errand,s=q.steps[q.index]
 return s.label+(s.op==='skill'?' '+Math.floor(q.progress*100)+'%':'')
}
function closeAction(t,p,result,msg){
 const q=p.errand,l=t.errands
 l.active.splice(l.active.indexOf(q),1)
 l.history.unshift({actor:q.actor,name:q.name,goal:q.goal,source:q.source,day:t.day,step:q.index,
  seconds:+(t.time-q.started).toFixed(2),result,msg})
 if(l.history.length>12)l.history.pop()
 delete p.errand
 p.walk=false;p.carry=false;p.delivery=null;clearNav(p)
 t.log(q.name+' · '+msg)
}
export function cancelAction(t,p,reason='收到新的指引'){
 if(!p?.errand)return
 const q=p.errand
 // Inputs stay in escrow until delivery. As with a foraging trip, an
 // interruption leaves the load at its original patch up to carrying capacity.
 if(q.freight)unloadStock(t,q,true)
 for(const [id,amount] of Object.entries(q.pack)){
  if(q.goal==='program'){changeStock(t,id,amount,true);continue}
  const n=actionSite(t,id)
  n.stock=Math.min(n.max,n.stock+amount)
 }
 if(q.goal!=='water'||q.cargo)toolEvent(t,q,'interrupt',q.actor)
 if(q.story)notePlan(t,q.story,q.actor,'cancel',reason)
 if(q.water)t.field.water=Math.min(100,t.field.water+q.water)
 closeAction(t,p,'cancel',q.title+'中止 · '+reason)
}
function deliver(t,p){
 const q=p.errand,g=q.recipe??GOALS[q.goal]
 let msg,fetch=false
 if(q.goal==='program'){
  if(!finishProgram(t,p,q)){
   if(q.failedTest){
    notePlan(t,q.story,q.actor,'failed','试作失利，材料已用去')
    return closeAction(t,p,'failed',q.design.name+'试作失利，记下教训')
   }
   return cancelAction(t,p,'接收处已满')
  }
  msg=q.treatment?q.title+'完成接触试验':q.design?q.design.name+'已制成':q.title+'已送达 × '+q.payload
 }else if(q.goal==='transfer'){
  if(!q.freight||!unloadStock(t,q))return cancelAction(t,p,'储藏位置不足')
  signal(t,g.from==='camp'?'store':'withdraw',{actor:q.actor})
  msg=g.name
 }else if(q.goal==='learn'){
  const mentor=t.people.find(who=>npcId(who)===g.teacher)
  const gain=Math.min(3,(mentor.skills[q.skill]-p.skills[q.skill])*.1)
  p.skills[q.skill]=Math.min(100,p.skills[q.skill]+Math.max(0,gain))
  p.taughtBy=g.teacher
  apprenticeship(t,mentor,p,q.skill)
  signal(t,'learn',{actor:q.actor,peer:g.teacher})
  msg=g.name+' · 学到了新的窍门'
 }else if(q.goal==='join'){
  const rig=finishRig(t,q)
  signal(t,'make',{actor:q.actor,peer:q.actor,item:'J'+rig.id})
  msg=rig.design.name+'已组装 · '+rig.design.tags.join('、')
 }else if(q.idea){
  const record=recordDesign(t,q),works=record.targets.includes(record.target)
  signal(t,'make',{actor:q.actor,peer:q.actor,item:'T'+record.id})
  msg=record.design.name+(works?'已制成':'试作未达预期')+' · '+targetNames(record.targets)
  fetch=works&&record.target==='water'
 }else if(q.goal==='water'){
  t.knowledge.water+=q.water;t.knowledge.drawn+=q.water
  rememberUse(t,q.toolId,'water',q.water)
  deliveryEvent(t,q,p,'water')
  msg='送回清水 × '+q.water
 }else if(g.make){
  const item={goal:q.goal,name:g.product,day:t.day,maker:q.actor,makerName:q.name,materials:{...q.pack},benefit:g.benefit}
  t.errands.items.push(item)
  signal(t,'make',{actor:q.actor,peer:q.actor,item:'C'+t.errands.items.length})
  msg=g.product+'已交付 · '+g.benefit
 }else{
  const [id]=Object.keys(g.input),n=actionSite(t,id),j=n.job
  let gain
  if(g.stock==='herb'){
   gain=Math.min(q.pack[id],Math.max(0,999-t.sanctum.bag.herb))
   t.sanctum.bag.herb+=gain;t.sanctum.flow.produced.herb+=gain
  }else{
   gain=Math.min(q.pack[id],Math.max(0,9999-t[g.stock]))
   t[g.stock]+=gain;t.stock[j]+=gain*(j===1?2.05:1);t.society.activity[j]+=gain
  }
  rememberUse(t,q.toolId,id,gain)
  if(gain>0)deliveryEvent(t,q,p,id)
  t.field.delivered[id]+=gain;t.field.trips++
  msg='送回'+n.goods+' × '+Number(gain.toFixed(1))
 }
 if(g?.make&&t.knowledge?.realm){
  const d=q.idea?.design||g.design
  const values=q.idea?[['容量',evaluateDesign(d).capacity]]:[]
  recordWork(t,p,g,d,inventory(t),msg,values)
 }
 for(const s of q.steps)if(s.op==='skill')p.skills[s.skill]=Math.min(100,p.skills[s.skill]+s.seconds*.25)
 if(q.rig)q.rig.uses++
 toolEvent(t,q,'return',q.actor)
 t.errands.finished++
 closeAction(t,p,'done',msg)
 if(q.story){
  q.outcomes.push(msg)
  if(q.part+1<q.story.plan.steps.length){
   const next=storyStep(t,q.story,q.part+1,q.actor,q.outcomes)
   if(next.ok&&next.p!==p)t.onHandoff?.(p,next.p)
  }
  else notePlan(t,q.story,q.actor,q.outcomes.some(x=>x.includes('未达预期'))?'failed':'done',q.outcomes.join(' · '))
 }else if(fetch)startAction(t,{goal:'water',source:'local',actor:q.actor})
}
export function stepAction(t,p,dt,step){
 const q=p.errand,s=q.steps[q.index]
 if(p.defending||p.stagger>0||p.until>t.time||p.buildId||p.buildAux)return cancelAction(t,p,'有紧急任务')
 if(q.returnTo){
  p.walk=true
  if(stepResident(p,q.returnTo[0],q.returnTo[1],step*.8,true)>.012)return
  delete q.returnTo;p.walk=false
 }
 if(q.goal==='learn'){
  const tutor=t.people.find(who=>npcId(who)===q.recipe.teacher)
  if(!tutor||tutor.job!==q.skill||tutor.errand||tutor.defending||tutor.outing||tutor.buildId)return cancelAction(t,p,'师傅有别的事')
  q.dest=[tutor.x,tutor.y]
  if(s.op!=='move'&&(p.walk=Math.hypot(p.x-tutor.x,p.y-tutor.y)>.03)){
   if((q.chase=(q.chase||0)+dt)>8)return cancelAction(t,p,'没跟上师傅')
   stepResident(p,tutor.x,tutor.y,step*.8,true)
   return
  }
 }
 q.elapsed+=dt
 if(q.elapsed>24)return cancelAction(t,p,'路线受阻')
 if(t.knowledge?.realm?.rounds&&['load','take','equip','deliver'].includes(s.op)&&!advancePrimitive(p,q,s,dt,step,1,.24))return
 switch(s.op){
  case 'move':
   if(!advancePrimitive(p,q,s,dt,step))return
   break
  case 'skill':
   if(p.skills[s.skill]<s.min)return cancelAction(t,p,'技能不足')
   if(!advancePrimitive(p,q,s,dt,step,workRate(p,s.skill)*rigSpeed(q,q.site)))return
   break
  case 'load':{
   const reason=loadStock(t,q)
   if(reason)return cancelAction(t,p,reason)
   break
  }
  case 'take':{
   if(q.goal==='program'){
    if(!matchesPickup(t,s))return cancelAction(t,p,'原料性质已改变')
    if(!changeStock(t,s.site,-s.count))return cancelAction(t,p,'材料已不足')
    q.pack[s.site]=(q.pack[s.site]||0)+s.count
    q.cargo=s.site
    break
   }
   const n=actionSite(t,s.site)
   if(n.stock<s.count)return cancelAction(t,p,n.goods+'不足')
   n.stock-=s.count;q.pack[s.site]=s.count;q.cargo=s.site
   break
  }
  case 'equip':
   q.cargo='tool'
   toolEvent(t,q,'borrow',q.actor)
   break
  case 'fill':
   q.water=Math.min(getTool(t,q.toolId)?.capacity||0,t.field.water)
   if(!q.water)return cancelAction(t,p,'泉眼干涸')
   t.field.water-=q.water
   break
  case 'make':
   if(q.goal==='program'){q.cargo='product';break}
   if(!Object.entries((q.recipe??GOALS[q.goal]).input).every(([k,v])=>q.pack[k]===v))return cancelAction(t,p,'缺少原料')
   q.cargo=q.goal
   break
  case 'deliver':return deliver(t,p)
  default:return cancelAction(t,p,'动作无效')
 }
 nextStep(t,p)
}
