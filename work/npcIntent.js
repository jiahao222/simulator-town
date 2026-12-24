// Only these small, validated intents enter the deterministic world and its replay.
// A slot number is a stable identity only in worlds without births or departures.
export const NPC_BATCH=12,FAST_BATCH=48
export const MOTIVES=Object.freeze({food:'补充口粮',supply:'备足物资',skill:'发挥专长',faith:'敬奉神明',interest:'个人志趣',stay:'延续分工'})
export const npcId=p=>p.life?.id??('P'+p.i)
export const canOffer=t=>!t.wild&&!t.pending&&t.ritual<t.need
export function availableForNpc(p,time){
 return !!p&&p.job>=0&&p.job<4&&p.until<=time&&!p.outing&&!p.errand&&!p.pursuit&&!p.buildId&&!p.buildAux&&!p.defending&&!p.stagger&&!p.haulLog&&!p.buildLoad
}
export function normalizeNpc(data){
 const list=data?.choices
 const fast=data?.fast===true
 if(!Array.isArray(list)||!list.length||list.length>(fast?FAST_BATCH:NPC_BATCH)||Object.keys(data).length!==(fast?2:1))return null
 const choices=[],seen=new Set()
 for(const c of list){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).length!==3)return null
  const {id,job,why}=c
  if(typeof id!=='string'||!/^[ACP][0-9]{1,10}$/.test(id)||seen.has(id)||!Number.isInteger(job)||job< -1||job>3||
    typeof why!=='string'||!Object.hasOwn(MOTIVES,why))return null
  seen.add(id);choices.push({id,job,why})
 }
 return fast?{choices,fast:true}:{choices}
}
export function applyNpc(t,data){
 const cmd=normalizeNpc(data)
 if(!cmd)return false
 const members=new Map(t.people.map(p=>[npcId(p),p]))
 for(const {id,job} of cmd.choices){
  if(!availableForNpc(members.get(id),t.time)||(job===3&&!canOffer(t)))return false
 }
 for(const {id,job,why} of cmd.choices){
  const p=members.get(id)
  p.npcIntent={day:t.day,from:p.job,job,why,task:job<0?'自主分工':t.jobNames[job],until:t.time+12,adopted:false}
 }
 return true
}

// After ordinary staffing, exchange two volunteers for a better personal match.
// This keeps every work quota intact. A new assignment never costs a delivery.
function free(p,time){
 return availableForNpc(p,time)&&!p.carry&&!(p.branches>0)
}
function adopt(p,stats){
 const a=p.npcIntent
 if(!a||a.adopted||a.job!==p.job||a.from===p.job)return
 a.adopted=true
 if(stats)stats.adopted++
}
export function matchVolunteers(people,time,stats){
 for(const p of people){
  const a=p.npcIntent
  if(!a||a.until<=time||a.job<0||a.job===a.from||a.job===p.job||!free(p,time))continue
  const want=a.job,old=p.job
  let best=null,score=-Infinity
  for(const q of people){
   if(q.job!==want||!free(q,time))continue
   const b=q.npcIntent
   const wish=b&&b.until>time?b.job:-1
   if(wish>=0&&wish!==old)continue
   const value=(wish===old?300:0)+q.skills[old]-q.skills[want]+(q.preferred===old?18:0)
   if(value>score){score=value;best=q}
  }
  if(!best)continue
  p.job=want;best.job=old
  adopt(p,stats)
  if(best.npcIntent?.until>time)adopt(best,stats)
 }
}

export function npcLabel(p,t){
 const a=p?.npcIntent
 if(!a)return ''
 const job=a.task
 return '第 '+a.day+' 天 · '+(a.adopted?'已换岗':a.job<0?'维持':a.from===a.job?'留任':a.until>t.time?'意向':'曾想做')+' · '+job+' · '+MOTIVES[a.why]
}
