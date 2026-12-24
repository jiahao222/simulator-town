import {availableForNpc,applyNpc,canOffer,npcId,normalizeNpc,NPC_BATCH,FAST_BATCH} from './npcIntent.js'
import {traits} from './evolution.js'
import {GOALS,issueAction,planAction} from './actions.js'

// One Pi process per batch. Neither the wall clock nor a network request enters a replay.
export const NPC_GAP=15000
export const GOAL_GAP=45000
const TIMEOUT=17000
const bounded=(v,max=9999999)=>Math.max(0,Math.min(max,Math.floor(v||0)))
export function npcPayload(t,group,fast=false){
 return {...(fast?{fast:true}:{}),day:t.day,stage:t.stageName,season:t.season.name,population:t.population||t.count,
  food:bounded(t.food),wood:bounded(t.wood),jobs:t.jobNames.slice(0,4),allowed:canOffer(t)?[0,1,2,3]:[0,1,2],
  actors:group.map(p=>({id:npcId(p),age:bounded(p.life?.age,150),
   traits:[...new Set([traits[p.trait],...(p.life?.mind?.traits||[])].filter(Boolean))].slice(0,4),
   skills:p.skills.slice(0,4).map(n=>bounded(n,100)),job:p.job,preferred:p.preferred}))}
}

export function createNpcDirector(t,study,{send=(...args)=>fetch(...args),now=()=>performance.now(),random=Math.random,enabled=false}={}){
 const goals=!!(t.field&&t.society)
 const status={enabled:!!enabled,localFast:false,busy:false,used:0,reviewed:0,adopted:0,note:'',batch:0,
  goals,scope:'',personal:0,settlements:0,started:0}
 t.npcStatus=status
 let queue=[],active=null,next=0,failures=0,lastPerson=null
 // A single deliberation per window. Samples never consume the world RNG.
 // A village only asks for missing tools or supplies it needs. No roster
 // leaves the engine for a village proposal.
 function opportunity(){
  if(t.errands?.active.length>=3||t.war?.units.some(u=>!u.dead&&!u.retreat&&u.hp>0))return null
  const needed=Object.keys(GOALS).filter(goal=>{
   if(goal==='forage')return t.food<t.count*1.5
   if(goal==='fuel')return t.wood<Math.max(4,t.count*.35)
   return true
  })
  const options=needed.filter(goal=>planAction(t,{goal,source:'settlement'}).ok)
  if(!options.length)return null
  if(status.settlements>status.personal){
   let pool=t.people.filter(p=>availableForNpc(p,t.time)&&p.clan===t.society.player&&!p.carry&&p.i!==t.sanctum.smith)
   if(pool.length>1)pool=pool.filter(p=>p!==lastPerson)
   const p=pool[Math.floor(random()*pool.length)]
   if(p){
    const personal=options.filter(goal=>planAction(t,{goal,source:'person',actor:npcId(p)}).ok)
    if(personal.length){
     lastPerson=p
     return {scope:'person',group:[p],options:personal}
    }
   }
  }
  return {scope:'settlement',group:[],options}
 }
 // Keep references, not array indexes. A death can compact hundreds of slots in one day.
 function rotate(size){
  const living=new Set(t.people)
  queue=queue.filter(p=>living.has(p))
  const known=new Set(queue)
  for(const p of living)if(!known.has(p))queue.push(p)
  const group=[],rest=[]
  for(const p of queue){
   if(group.length<size&&availableForNpc(p,t.time))group.push(p)
   else rest.push(p)
  }
  queue=rest.concat(group)
  return group
 }
 function cancel(){
  if(!active)return
  clearTimeout(active.timer)
  active.abort.abort();active=null
  status.busy=false;status.batch=0
 }
 function configure(on){
  if(!on)cancel()
  if(on&&!status.enabled)failures=0
  status.enabled=!!on
  if(!on)status.note='已停用，已接下的意向到期后结束'
  else if(!active)status.note=goals?'等候下一次个人心愿或聚落议案':'等候下一批族人'
  return true
 }
 // A manual order, even if released before the response, always wins.
 t.beforeNpcOrder=members=>{if(active)for(const p of members)active.blocked.add(p)}
 async function request(group,fast,offer=null){
  const body=npcPayload(t,group,fast),abort=new AbortController()
  if(offer){body.scope=offer.scope;body.options=offer.options}
  const r={abort,body,group,blocked:new Set(),at:now(),start:t.time,done:false,cmd:null}
  active=r;status.busy=true;status.batch=group.length;status.used++
  status.scope=body.scope||'jobs'
  status.note=body.scope==='settlement'?'聚落正在商议要事':body.scope==='person'?'正在听取'+t.nameOf(group[0].i)+'的心愿':'正在询问 '+group.length+' 位族人的意向'
  next=r.at+(offer?GOAL_GAP:NPC_GAP)
  r.timer=setTimeout(()=>{r.done=true;abort.abort()},TIMEOUT)
  try{
   const res=await send('/npc',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:abort.signal,cache:'no-store'})
   if(!res.ok)return
   const reply=await res.json()
   if(!reply||Object.keys(reply).length!==1||active!==r||abort.signal.aborted)return
   if(offer){
    if(reply.goal==='wait'||body.options.includes(reply.goal))r.cmd={goal:reply.goal}
    return
   }
   if(!Array.isArray(reply.choices))return
   const cmd=normalizeNpc(fast?{choices:reply.choices,fast:true}:reply)
   if(active!==r||abort.signal.aborted||!cmd||cmd.choices.length!==group.length)return
   const ids=new Set(body.actors.map(a=>a.id))
   if(cmd.choices.every(c=>ids.has(c.id)&&(c.job===-1||body.allowed.includes(c.job))))r.cmd=cmd
  }catch{}finally{clearTimeout(r.timer);r.done=true}
 }
 function expire(r){return now()-r.at>TIMEOUT||t.time-r.start>18}
 function settleGoal(r){
  const source=r.body.scope,p=r.group[0],cmd={goal:r.cmd.goal,source}
  if(source==='person'){
   status.personal++;status.reviewed++
   cmd.actor=r.body.actors[0].id
   if(t.people[p.i]!==p||npcId(p)!==cmd.actor||r.blocked.has(p)){
    status.note='族人已有其他安排，本轮结束';return
   }
  }else status.settlements++
  const prefix=source==='person'?'个人心愿 · ':'聚落议案 · '
  if(cmd.goal==='wait'){status.note=prefix+'暂时保留原来的分工';return}
  // Re-plan against the live world. A reply cannot select a replacement
  // for a missing volunteer or overrule a player command.
  const plan=planAction(t,cmd)
  if(!plan.ok||r.blocked.has(plan.p)||t.war.units.some(u=>!u.dead&&!u.retreat&&u.hp>0)){
   status.note=prefix+(plan.msg||'情况有变，维持原分工');return
  }
  const result=issueAction(t,study,cmd)
  if(result.ok)status.started++
  status.note=prefix+result.msg
 }
 function settle(r){
  const stale=expire(r)
  cancel()
  if(!r.cmd){
   failures++
   next=Math.max(next,now()+Math.min(90000,NPC_GAP*2**(failures-1)))
   status.note='本轮未收到有效回复，族人照常工作'
   if(failures>=3){status.enabled=false;status.note='连续三次未收到有效回复，已暂停。请检查 Pi 后重新开启。'}
   return
  }
  failures=0
  if(stale){status.note='意向已过期，维持自主分工';return}
  if(r.body.scope){settleGoal(r);return}
  const seen=new Map(r.group.map((p,i)=>[r.body.actors[i].id,p]))
  const choices=r.cmd.choices.filter(c=>{
   const p=seen.get(c.id)
   return p&&t.people[p.i]===p&&npcId(p)===c.id&&!r.blocked.has(p)&&availableForNpc(p,t.time)&&
    (c.job!==3||canOffer(t))&&(c.job<0||t.jobNames[c.job]===r.body.jobs[c.job])
  })
  const data=r.body.fast?{choices,fast:true}:{choices}
  if(!choices.length||!applyNpc(t,data)){status.note='族人已有其他安排，等待下一轮';return}
  study.record(t,'npc',data);status.reviewed+=choices.length
  const want=choices.filter(c=>c.job>=0&&c.job!==seen.get(c.id).job)
  status.note='第 '+t.day+' 天 · '+choices.length+' 人回应，'+(want.length?want.length+' 人想换岗':'维持自主分工')
  if(want.length){
   const c=want[0],name=t.nameOf(seen.get(c.id).i)
   status.note+=' · '+name+' 想去'+t.jobNames[c.job]
  }
  t.log('个人调度 · '+status.note)
 }
 function tick(canSend=true,fast=false){
  if(!status.enabled)return
  if(active){if(active.done||expire(active))settle(active);return}
  if(!canSend||(fast&&status.localFast)||now()<next)return
  if(goals&&!fast){
   const offer=opportunity()
   if(offer)void request(offer.group,false,offer)
   else{status.note='暂无合适任务，本地分工继续';next=now()+6000}
   return
  }
  const group=rotate(fast?FAST_BATCH:NPC_BATCH)
  if(group.length)void request(group,fast)
  else{status.note='族人正在忙，稍后再看';next=now()+1000}
 }
 return {tick,configure,cancel,status,get waiting(){return !!active&&!expire(active)}}
}
