import {rememberMeal} from './foodMemory.js'
// Balancing units for compressed game days, not a clinical model.
// A food portion carries the same energy for the camp, gifts and rations.
import {draw} from './checks.js'
export const kcalPerPortion=4500
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const r=x=>Math.round(x*100)/100
const dayLog=()=>({eat:0,burn:0,meters:0,stepCount:0,loaded:0,walk:0,work:0,base:0,snack:0,paid:0})
export function bodyYear(){
 return {burn:0,eat:0,steps:0,loaded:0,work:0,walk:0,base:0,personDays:0,exposed:0,deficit:0,excess:0,healthDeaths:0,starved:0,oldAge:0,departed:0,lateFood:0,lateMeals:0}
}
function identity(l){
 let h=23
 for(const ch of String(l.id))h=Math.imul(h,31)+ch.charCodeAt(0)|0
 return h
}
function size(l,adult){return l.age>=18?adult:adult*(.09+.91*l.age/18)}
export function initBody(t,p){
 const l=p.life||p
 if(l.body)return l.body
 if(p.life)l.hunting??=Math.min(100,.29*p.skills[0]+draw(t.seed,p.i,877)*19)
 const id=identity(l),gene=draw(t.seed,id,600),patience=l.mind?.axes?.[2]??50
 const frame=54+draw(t.seed,id,601)*25
 const style=clamp(gene*.81+(100-patience)*.0019,0,1)
 const target=size(l,frame)
 return l.body={id,frame,target,weight:target*(.94+.12*draw(t.seed,id,602)),stride:.61+.18*draw(t.seed,id,603),
  appetite:style,palate:style>.73?'贪嘴':style<.27?'节食':'随和',
  hunger:0,debt:0,strain:0,risk:0,fatigueFactor:1,dx:p.x,dy:p.y,current:dayLog()}
}
export function eatExtra(t,p,portions){
 if(!p?.life||!t.knowledge?.realm?.rounds||!(portions>0))return
 const d=initBody(t,p).current
 d.snack+=portions*kcalPerPortion;d.eat+=portions*kcalPerPortion
 const stores=t.knowledge.yearbook?.stores
 if(stores)stores.consumed+=portions
}
// The same coordinate scale is used by navigation and the 3D camp. Ignore
// respawns / teleports. Accumulate fractional steps before the daily round.
function demand(t,p,dt,allowance,kid){
 const l=kid?p:p.life,b=l.body||initBody(t,p),d=b.current
 let walk=0,work=0
 const fatigue=p.desires?.fatigue||0
 if(!kid){
  const x=p.x-b.dx,y=p.y-b.dy
  b.dx=p.x;b.dy=p.y
  const gap=x*x+y*y
  const meters=gap>0&&gap<=(dt*1.9+.004)**2?Math.sqrt(gap)*52:0
  const steps=meters/b.stride
  d.meters+=meters;d.stepCount+=steps
  const load=p.carry?1.55:1
  if(p.carry)d.loaded+=steps
  walk=steps*.00084*b.weight*load
  const task=p.round?.steps[p.round.index]?.op||p.errand?.steps[p.errand.index]?.op
  const effort=p.defending?1.28:p.pursuit?.id==='休息'?.01:p.carry?.82:
    task==='skill'||p.buildId?1:p.walk?.43:p.job===2?.8:p.job===3?.28:.14
  if(p.desires)p.desires.fatigue=clamp(fatigue+dt*(.93+3.5*effort+(p.carry?1.05:0))*b.fatigueFactor,0,100)
  work=dt/6*effort*(385+4.6*b.weight)*(1+fatigue*.0013)
 }
 const base=dt/6*(kid?590+l.age*67:890+10.25*b.weight+(l.due>0?190:0))
 d.base+=base;d.walk+=walk;d.work+=work;d.burn+=base+walk+work
 const excess=b.weight/b.target-1
 const preference=kid?1:clamp(1+(b.appetite-.45)*.44+fatigue*.00045-excess*.61+b.hunger*.002,.71,1.35)
 // A shared portion taken through the social ledger counts toward today's needs.
 const wanted=(base+walk+work)*preference*allowance
 const offset=Math.min(d.snack-d.paid,wanted)
 d.paid+=offset
 b.want=(wanted-offset)/kcalPerPortion
 return b.want
}
export function meals(t,dt,grain,allowance){
 let amount=0
 for(const p of t.people)amount+=demand(t,p,dt,allowance,false)
 for(const c of t.family.children)amount+=demand(t,c,dt,allowance,true)
 // Scarcity is prorated in one pass. The first worker in the array has no priority.
 const fraction=amount?Math.min(1,Math.max(0,t.food+grain)/amount):1
 for(const p of t.people){const b=p.life.body;b.current.eat+=b.want*fraction*kcalPerPortion}
 for(const c of t.family.children)c.body.current.eat+=c.body.want*fraction*kcalPerPortion
 return amount
}
function closeDay(t,p,y,kid){
 const l=kid?p:p.life,b=l.body
 if(!b)return
 const d=b.current
 if(!d.burn)return
 const balance=d.eat-d.burn
 const old=b.weight
 b.weight=clamp(b.weight+balance/3000,b.target*.55,b.target*1.86)
 const rel=b.weight/b.target
 const over=Math.max(0,rel-1.16),under=Math.max(0,.84-rel)
 const gap=clamp(1-d.eat/d.burn,0,1)
 b.hunger=clamp(b.hunger*.67+gap*65,0,100)
 b.fatigueFactor=1+Math.max(0,rel-1)*1.38+under+b.hunger*.005
 const strain=clamp(over*2.9+under*3.6+(b.hunger>64?.25:0),0,1)
 b.strain=clamp(b.strain*.94+strain*.06,0,1)
 // Weight alone is never a death test. It takes sustained strain over time.
 b.risk=kid?0:Math.max(0,b.strain-.08)*(.013+Math.max(0,l.age-40)*.0005)
 // Hunger debt is measured in days of this person's own expenditure.
 // A meagre meal cannot reset a famine. Adequate meals gradually repay it.
 const ratio=d.eat/d.burn
 b.debt=Math.max(0,b.debt+(ratio<.78?.97-ratio:-.2-.8*(ratio-.78)))
 if(!kid&&ratio<.6)rememberMeal(t,p,'没吃饱','',ratio)
 const reserve=clamp(2.5+(rel-1)*3.6+(kid?-.28:0),1.55,4.3)
 const danger=b.debt-reserve
 b.famineRisk=danger<=0||ratio>=.78?0:clamp(.12+danger*.33+gap*.1,0,1)
 if(b.famineRisk>0&&draw(t.seed,b.id,1740+t.day)<b.famineRisk)b.died='饿死'
 else if(!kid&&b.risk>0&&draw(t.seed,b.id,900+t.day)<b.risk)b.died='病逝'
 if(!kid&&p.desires)p.desires.fatigue=clamp(p.desires.fatigue+gap*11+over*6,0,100)
 b.last={day:t.day,kg:r(b.weight),change:r(b.weight-old),appetite:b.palate,energyIn:Math.round(d.eat),energyOut:Math.round(d.burn),
  base:Math.round(d.base),work:Math.round(d.work),walk:r(d.walk),meters:r(d.meters),steps:Math.round(d.stepCount),
  loaded:Math.round(d.loaded),fatigue:r(p.desires?.fatigue||0),hunger:r(b.hunger),hungerDebt:r(b.debt),starvationPpm:Math.round(b.famineRisk*1e6),foraging:kid?null:r(p.skills[0]),hunting:kid?null:r(l.hunting??0),strain:r(b.strain),riskPpm:Math.round(b.risk*1e6)}
 y.personDays++;y.steps+=Math.round(d.stepCount);y.loaded+=Math.round(d.loaded)
 for(const k of ['eat','burn','walk','work','base'])y[k]+=d[k]
 y.deficit+=Math.max(0,-balance);y.excess+=Math.max(0,balance)
 if(b.risk>0)y.exposed++
 // A night is compressed into the day boundary. Recovery depends on
 // shelter, fatigue and having eaten, without another ration debit.
 if(!kid&&p.desires){
  const sheltered=t.society.housing>=t.population
  const recovery=(7+(sheltered?4:0)+p.desires.fatigue*.22)*(1-gap*.55)
  p.desires.fatigue=clamp(p.desires.fatigue-recovery,0,100)
 }
 b.current=dayLog()
}
// Late deliveries are edible before the night roll. Pool endangered
// residents first so a roster reorder cannot decide who gets the last meal.
function lateMeals(t){
 if(t.food<=0)return
 const stores=t.knowledge.yearbook.stores
 const queue=[]
 let need=0
 function check(l,kid){
  const b=l?.body,d=b?.current
  if(!d?.burn||d.eat>=d.burn*.78)return
  const reserve=clamp(2.5+(clamp((b.weight+(d.eat-d.burn)/3000)/b.target,.55,1.86)-1)*3.6-(kid?.28:0),1.55,4.3)
  if(b.debt+.97-d.eat/d.burn<=reserve)return
  const missing=d.burn-d.eat
  need+=missing
  queue.push({d,missing})
 }
 for(const p of t.people)check(p.life,false)
 for(const c of t.family.children)check(c,true)
 if(!need)return
 const portions=Math.min(t.food,need/kcalPerPortion)
 t.food-=portions
 stores.consumed+=portions;stores.unmet=Math.max(0,stores.unmet-portions)
 stores.energy.lateFood+=portions;stores.energy.lateMeals+=queue.length
 for(const {d,missing} of queue)d.eat+=portions*kcalPerPortion*(missing/need)
}
export function settleBodies(t){
 if(!t.knowledge?.realm?.rounds)return
 const y=t.knowledge.yearbook?.stores?.energy
 if(!y)return
 lateMeals(t)
 let demand=0,served=0
 for(const p of t.people){
  const d=p.life?.body?.current
  if(d){demand+=d.burn;served+=Math.min(d.burn,d.eat)}
  closeDay(t,p,y,false)
 }
 for(const c of t.family.children){
  const d=c.body?.current
  if(d){demand+=d.burn;served+=Math.min(d.burn,d.eat)}
  closeDay(t,c,y,true)
 }
 t.knowledge.land.underfed=demand?1-served/demand:0
}
export function growBody(l){
 const b=l?.body
 if(!b)return
 const target=size(l,b.frame)
 b.weight+=target-b.target;b.target=target
}
export function reportEnergy(y){
 return Object.fromEntries(Object.entries(y).map(([k,v])=>[k,r(v)]))
}
