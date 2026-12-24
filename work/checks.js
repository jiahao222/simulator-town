import {craftBonus,observeResult,rehearse} from './experience.js'
// Independent rolls stay deterministic across preview, save, frame rate and devices.
// All difficulties and units below are game-balance parameters, not navigation advice.
export function draw(seed,index,salt=0){
 let x=(seed^Math.imul(index+1,0x9e3779b1)^Math.imul(salt+3,0x85ebca6b))>>>0
 x=Math.imul(x^(x>>>16),0x7feb352d)
 x=Math.imul(x^(x>>>15),0x846ca68b)
 return ((x^(x>>>16))>>>0)/4294967296
}
export function roll(t,p,label,skill,difficulty,bonus=0){
 const log=t.knowledge.tests??={rolls:0,passes:0,log:[]}
 const face=1+Math.floor(draw(t.seed,log.rolls++,831)*20)
 const modifier=Math.floor((p.skills[skill]||0)/10)+bonus-(p.desires?.fatigue>=80?2:0)
 const result={label,day:t.day,actor:p.life?.id||'P'+p.i,skill,face,modifier,difficulty,pass:face+modifier>=difficulty}
 if(result.pass)log.passes++
 log.log.unshift(result)
 if(log.log.length>48)log.log.pop()
 return result
}
const value=(b,k,u)=>b.values.find(v=>v[0]===k&&v[2]===u)?.[1]||0
const qty=b=>b.inputs.reduce((x,v)=>x+v[1],0)
export function makeQuality(t,p,q){
 const b=q.design,lab=t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 // Anchor the physical budget in resources actually collected, including earlier parts.
 const weight=Object.entries(q.pack).reduce((n,[id,count])=>{
  const old=t.knowledge.artifacts?.find(x=>x.id===id)
  return n+count*(old?.structure??({wood:2,hide:1,reed:1}[id]||.25))
 },0)
 const complexity=Math.min(9,Math.ceil((b.inputs.length+b.values.length+b.uses.length*2+qty(b)/4)/2))
 const prior=lab.notes.find(x=>x.recipe===JSON.stringify(b))
 const attempts=(prior?.attempts||0)+1
 const experience=craftBonus(t,p,b)
 const r=roll(t,p,b.name,q.skill,6+complexity,experience.points)
 r.experience=experience
 rehearse(t,p,experience.records)
 const observed=observeResult(t,p,b,r.pass?'制成样品':'试作失败',r.pass?'尚待实测':'未达手作难度，差'+(r.difficulty-r.face-r.modifier)+'点')
 lab.attempts++
 const note={day:t.day,name:b.name,recipe:JSON.stringify(b),attempts,pass:r.pass}
 lab.notes.unshift(note)
 if(lab.notes.length>24)lab.notes.pop()
 if(!r.pass){
  lab.failed++
  p.skills[q.skill]=Math.min(100,p.skills[q.skill]+.6)
  lab.retry={key:observed.id,design:b,after:t.time+4,until:t.time+40,attempts}
  return null
 }
 if(lab.retry?.design.name===b.name)delete lab.retry
 const margin=r.face+r.modifier-r.difficulty
 const limit=Math.max(3,Math.min(100,Math.round(weight*4+margin+5)))
 const durability=Math.max(1,Math.floor(Math.min(limit,value(b,'耐久','点')||limit)))
 return {structure:weight,durability,maxDurability:durability,margin}
}
export function wear(a,n){
 if(a?.durability==null)return
 a.durability=Math.max(0,a.durability-n)
 if(!a.durability){a.count=0;a.broken=true}
}
export const floated=b=>value(b,'浮力','千克')>=85
// Tests capability, not an object's name. A die roll cannot bypass a hard constraint.
export function voyage(a,km,storm=false){
 const b=a.blueprint,w=a.structure??qty(b),force=storm?2:1
 const lift=Math.min(value(b,'浮力','千克'),w*24)
 const range=Math.min(value(b,'续航','公里')||3,w*3)
 const stability=Math.min(value(b,'稳定','级')||1,Math.floor(w/3))
 const load=75+Math.ceil(km*.4)
 const cost=Math.ceil((1+km*.32)*force)
 const checks=[['浮力',lift,load],['续航',range,km],['稳定',stability,Math.ceil(Math.sqrt(km)/2)*force],['耐久',a.durability??0,cost]]
 const missing=checks.filter(([,have,need])=>have<need)
 return {km,storm,cost,checks,missing,ok:!missing.length}
}
