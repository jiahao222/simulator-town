import {actPose,phrases,pairedStance} from './gestures.js'
import {known,observeResult} from './experience.js'
import {chooseStudy,inquiryStep,setback} from './inquiry.js'
import {npcId,availableForNpc} from './npcIntent.js'
import {clearNav,safeSpawn,stepResident} from './navigation.js'
import {compileProgram} from './atoms.js'
import {compiled,compile,trace,availableRoutines} from './social/library.js'
import {own,validDefs} from './social/concepts.js'
import {state,bump,push,update,prepare,applySocial,response} from './social/runtime.js'
import {chooseDialogue} from './social/negotiation.js'
import {rank} from './social/scheduler.js'
import {floated,voyage,wear,roll} from './checks.js'

// Ignore obsolete starting technology slots, including in old realm options.
export const interests=['自由']
export const motives=compiled
export function realmOptions(r){
 return r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).every(k=>k==='radius'||k==='focus'||k==='rounds'||k==='devotion'||k==='primal')&&
  (r.primal===undefined||r.primal===true)&&(r.devotion===undefined||r.devotion===true)&&(r.rounds===undefined||typeof r.rounds==='boolean')&&(r.focus===undefined||Number.isInteger(r.focus)&&r.focus>=0&&r.focus<=4)&&[84,128,216,352].includes(r.radius)?{radius:r.radius,focus:0,...(r.primal?{primal:true}:{}),...(r.devotion?{devotion:true}:{}),...(r.rounds?{rounds:true}:{})}:null
}
export const longShip=floated
function bearing(t){return (216+t.seed%69)*Math.PI/180}
function coast(t,r){const a=bearing(t);return [-.15+Math.sin(a)*r/52,.43+Math.cos(a)*r/52]}
const nearFire=(p,i)=>safeSpawn(-.14+Math.sin(p.home+i)*.066,.42+Math.cos(p.home+i)*.066,p.i)
const idle=(t,p)=>!p.pursuit&&availableForNpc(p,t.time)&&p.i!==t.sanctum.smith&&!p.carry&&p.clan===t.society.player&&
 npcId(p)!==t.knowledge.hands?.job?.who&&npcId(p)!==t.knowledge.hands?.held?.id
const ready=(t,p)=>idle(t,p)&&(!p.respite||t.time>=p.respite)
function log(t,p,what){
 const a=t.knowledge.daily??=[]
 a.unshift({day:t.day,time:+t.time.toFixed(2),who:npcId(p),activity:what})
 if(a.length>64)a.length=64
}
function begin(t,p,what,dest,peer,device){
 const q=p.pursuit={what,dest,peer,device,started:t.time,stage:'move',age:0}
 clearNav(p)
 p.walk=true
 log(t,p,what)
 return q
}

const fail=msg=>({ok:false,msg})
function start(t,p,q,a,why,body){
 const s=state(t),serial=++s.serial
 update(t,p)
 if(q)update(t,q)
 const loc=nearFire(p,serial)
 const prepared=prepare(t,p,q,a),binding=prepared?.lessons?.signature()
 const leader=begin(t,p,a.id,loc,q?npcId(q):null)
 if(t.knowledge.realm.rounds&&prepared)leader.beats=phrases(a,prepared.effects)
 if(binding)leader.binding=JSON.stringify(binding)
 Object.assign(leader,{leader:true,plan:a,serial,body,why})
 if(q){
  const angle=Math.atan2(loc[0]+.14,loc[1]-.42)+.32
  const spot=safeSpawn(-.14+Math.sin(angle)*.066,.42+Math.cos(angle)*.066,q.i)
  Object.assign(begin(t,q,a.id,spot,npcId(p)),{leader:false,serial,plan:a})
 }
 s.stats.scheduled++
 bump(s.stats.ops,'approach',q?2:1)
}
export function socialPlan(t,c,commit=false){
 const [op,v]=c.plan.steps[0],name=c.plan.name,s=t.knowledge?.social
 if(!t.knowledge?.realm)return fail('此存档未启用社会模拟')
 const ok={ok:true,cmd:c,execution:[{op,value:v}]}
 if(op==='concept'){
  if(!validDefs(v,s?.defs))return fail('表达式重名、缺少来源或循环引用')
  if(commit)Object.assign(state(t).defs,v)
  return ok
 }
 if(op==='prefer'){
  if(commit)state(t).prior={...v,actor:c.actor||'',until:t.time+12}
  return ok
 }
 let a
 // A response is tied to one particular proposal. Never add it to the
 // shared library as a reusable unconditional reply to future neighbours.
 const reply=op==='compose'&&c.actor&&v.length===1&&['accept','decline','counter','withdraw','passTurn','endTurn'].includes(v[0][0])
 if(op==='compose'){
   if(!reply&&(own(compiled,name)||own(s?.saved,name)||Object.keys(s?.saved||{}).length>=24))return fail('组合已存在或记忆已满')
   try{a=compile(name,v,s?.defs,availableRoutines(s,c.actor))}catch{return fail('无法展开组合')}
 }else a=compiled[v]
 if(!a)return fail('活动未登记')
 if(a.personal&&!c.actor)return fail('需要由本人决定这条经验的用途')
 const free=t.people.filter(p=>idle(t,p))
 for(const p of free){
  if(c.actor&&npcId(p)!==c.actor)continue
  const q=a.pair?free.find(x=>x!==p&&prepare(t,p,x,a)):null
  if(a.pair?!q:!prepare(t,p,null,a))continue
  if(commit)start(t,p,q,a,{actor:npcId(p),day:t.day,id:a.id,source:c.source},op==='compose'&&!reply?v:null)
  return {...ok,p,execution:trace(a,npcId(p),q&&npcId(q))}
 }
 return fail('缺少空闲伙伴、技能或物资')
}
function finish(t,p,q,status){
 const r=p.pursuit,s=state(t)
 if(r){
  s.stats[status]++
  push(s.recent,{...r.why,...(q?{peer:npcId(q)}:{}),result:status},36)
  if(status==='completed'){
   bump(s.stats.groups,r.plan.group);bump(s.stats.actions,r.what)
   if(r.body&&!own(s.saved,r.what)&&Object.keys(s.saved).length<24){
    s.saved[r.what]=r.body
    if(r.plan.personal)(s.owners??={})[r.what]=npcId(p)
   }
  }
 }
 if(q)stop(t,q)
 stop(t,p)
}
const busy=(t,p)=>p.errand||p.defending||p.buildId||p.buildAux||p.outing||p.stagger>0||p.until>t.time||
 t.knowledge.hands?.held?.id===npcId(p)||t.knowledge.hands?.job?.who===npcId(p)
function trials(t,free){
 const k=t.knowledge,lab=k.lab
 if(!lab)return
 if(lab.retry&&(lab.retry.attempts>=3||t.time>lab.retry.until))delete lab.retry
 if(!free.length)return
 const retry=lab.retry
 if(retry&&retry.attempts<3&&t.time>=retry.after&&t.time<=retry.until&&!t.errands?.active.some(q=>q.design)){
  for(const actor of free){
   if(!known(t,actor).some(x=>x.id===retry.key&&x.kind==='craft'))continue
   const cmd={goal:'story',actor:npcId(actor),source:'person',topic:'invention',plan:{name:'复查试作',why:'试试上回记住的做法',steps:[['derive',retry.design]]}}
   const trial=compileProgram(t,cmd)
   if(trial.ok){delete lab.retry;return cmd}
   if(trial.gap&&k.inquiry&&!retry.gap){
    retry.gap=trial.gap
    setback(t,{name:retry.design.name,reason:'原料不足',skill:retry.design.skill[0],gap:trial.gap})
   }
  }
 }
 if(k.sailing||t.time<(k.nextSail||0))return
 const vessels=(k.artifacts||[]).filter(a=>a.count&&!a.busy&&a.blueprint.values.some(v=>v[0]==='浮力')&&
  !t.errands?.active.some(q=>q.device===a.id||q.steps.some(x=>x.site===a.id)))
 if(!vessels.length)return
 const a=vessels.find(x=>!x.inspected)||vessels.find(x=>x.seaworthy&&k.directive?.distance>2&&x.voyaged!==k.directive?.distance)
 if(!a)return
 const p=free.reduce((x,y)=>x.skills[2]>y.skills[2]?x:y)
 const km=a.inspected?(k.directive?.distance||2):2
 const run=voyage(a,km,t.season.id==='rain'||t.buff[0]>0)
 const history=k.voyages??=[]
 a.inspected=true
 k.nextSail=t.time+6
 if(!run.ok){
  push(history,{day:t.day,id:a.id,status:'blocked',...run},36)
  observeResult(t,p,a.blueprint,'未能启航',run.missing.map(([key,x,n])=>key+' '+x+'/'+n).join('，'),'voyage')
  a.seaworthy=false
  if(run.storm&&voyage(a,km,false).ok)a.inspected=false
  return
 }
 const passage=begin(t,p,'行舟',coast(t,9),null,a.id)
 passage.run=run
 a.busy=true;k.sailing=npcId(p)
}
export function consider(t){
 const k=t.knowledge
 if(!k?.realm||t.time<(k.nextChoice||0))return null
 k.nextChoice=t.time+.52
 const s=state(t),free=[]
 let taken=0
 for(const p of t.people){
  if(p.clan!==t.society.player)continue
  update(t,p)
  if(p.pursuit){
    taken++
    if(busy(t,p)||p.pursuit.started+26<t.time){
     const q=p.pursuit,peer=q.peer&&t.people.find(x=>npcId(x)===q.peer&&x.pursuit?.serial===q.serial)
     if(q.device)stop(t,p)
     else if(q.leader||!peer)finish(t,p,peer,'cancelled')
     else finish(t,peer,p,'cancelled')
    }
  }else if(ready(t,p))free.push(p)
 }
 inquiryStep(t)
 const cmd=trials(t,free)
 if(cmd)return cmd
 const foraging=k.land&&(k.land.underfed>.27||t.food<t.population*.24)
 const slots=(foraging?Math.ceil(t.count*.16):Math.max(2,Math.ceil(t.count*.3)))-taken
 if(!free.length||slots<1||t.time<.98||t.food<.05)return null
 const open=free.filter(p=>!p.pursuit)
 const studySeats=slots===1&&taken<Math.ceil(t.count*.4)&&t.food>t.population*.25?2:slots
 const choice=chooseDialogue(t,open,studySeats,s)||chooseStudy(t,open,studySeats,s.serial)||rank(t,open,s,slots)
 if(choice){
   const {p,q,a,why}=choice
   if(prepare(t,p,q,a))start(t,p,q,a,why)
   else s.serial++
 }
 return null
}
function stop(t,p){
 if(p.pursuit?.device){
  const k=t.knowledge,ship=k.artifacts.find(x=>x.id===p.pursuit.device)
  if(ship)ship.busy=false
  k.nextSail=t.time+10;k.sailing=''
 }
 delete p.pursuit;p.respite=t.time+3+(p.i%4);p.walk=false;clearNav(p)
}
export function pursuitStep(t,p,dt,step){
 const q=p.pursuit
 if(!q)return false

 const peer=q.peer&&t.people.find(x=>npcId(x)===q.peer&&x.pursuit?.serial===q.serial)
 const leader=q.leader?p:peer
 function cancel(){
  if(q.device)stop(t,p)
  else if(q.leader||!peer)finish(t,p,peer,'cancelled')
  else finish(t,peer,p,'cancelled')
 }
 if(busy(t,p)||q.peer&&!peer||t.time-q.started>28){cancel();return false}
 q.age+=dt
 if(q.plan)bump(state(t).stats.seconds,q.plan.group,dt)
 if(q.stage==='move'){
   p.walk=true
   if(stepResident(p,...q.dest,step*.86,true)>.005){if(q.age>10)cancel();return true}
   q.age=0;q.stage=q.device?'coast':'ready';p.walk=false
 }
 if(q.device){
   const out=q.stage==='coast'
   const returning=q.stage==='home'
   const r=out?30.55:returning?9:q.stage==='out'?48:30.55
   const dest=coast(t,r),dx=dest[0]-p.x,dy=dest[1]-p.y,dist=Math.hypot(dx,dy)
   q.afloat=!out&&!returning
   const alpha=Math.min(1,step*(q.afloat?.43:.86)/Math.max(.00001,dist))
   p.x+=alpha*dx;p.y+=alpha*dy;p.walk=!q.afloat
   if(alpha>=1){
     if(returning){

       const a=t.knowledge.artifacts.find(x=>x.id===q.device)
       if(a){
        const check=roll(t,p,'航行',2,7+Math.ceil(Math.sqrt(q.run.km))+(q.run.storm?3:0))
        const passed=check.pass
        wear(a,q.run.cost+(passed?0:2))
        a.times++
        a.seaworthy=passed&&!a.broken
        if(passed)a.voyaged=q.run.km
        if(!passed&&a.times<3&&!a.broken)a.inspected=false
        push(t.knowledge.voyages,{day:t.day,id:a.id,...q.run,status:passed?'passed':'failed',check,left:a.durability},36)
        observeResult(t,p,a.blueprint,passed?'试航返回':'试航受挫',q.run.km+'公里，剩余耐久'+a.durability,'voyage')
        log(t,p,passed?'试航返回':'试航受挫')
       }
       stop(t,p)
     }else q.stage=out?'out':q.stage==='out'?'back':'home'
   }
   return true
 }
 if(leader!==p||peer?.pursuit.stage==='move')return true
 if(peer&&busy(t,peer)){cancel();return true}
 const a=q.plan
 if(q.stage==='ready'){
  if(peer){
   bump(state(t).stats.ops,'invite')
   const answer=q.why.response=response(t,p,peer,q.serial,a)
   if(!answer.accepted){
    push(p.social.history,{day:t.day,tag:'邀约未成',detail:q.what})
    finish(t,p,peer,'refused');return true
   }
   peer.pursuit.stage='act';peer.pursuit.age=0
  }
  q.stage='act';q.age=0
  bump(state(t).stats.ops,'wait')
 }
 if(q.age>=a.time){
  update(t,p);if(peer)update(t,peer)
  const prepared=prepare(t,p,peer,a,true)
  if(!prepared||q.binding&&q.binding!==JSON.stringify(prepared.lessons?.signature())){cancel();return true}
  applySocial(t,p,peer,a,prepared)
  finish(t,p,peer,'completed')
 }
 return true
}
export function presentPursuit(t,p){
 const q=p.pursuit
 if(!q)return {}
 const peer=q.peer&&t.people.find(x=>npcId(x)===q.peer)
 const task=q.device?q.afloat?'试航':q.stage==='home'?'返回营地':'走向水湾':q.what
 const clip=q.afloat?'Paddle':p.walk?'Walk':q.device?'Idle':q.stage==='ready'?'Idle':q.plan.clip
 return {clip,task:p.walk&&!q.device?'去'+task:task,atom:p.walk?'move':'skill',prop:'',afloat:!!q.afloat,...actPose(p,peer),
    ...(peer?pairedStance(p,peer):{})}
}
