// Other settlements have independent local policies. No network adapter, no
// simulation RNG draws. Each order must be paid for by its own inventory.
import {draw} from './checks.js'
const round=x=>Math.round(x*100)/100
const types=['拓荒','劫掠','筑垒','猎行']
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
export function posture(t,r){
 if(!t.knowledge?.realm)return
 const roll=(i,n)=>draw(r.seed,i,n)
 const c=r.front??={
  ambition:round(.43+.56*roll(0,501)),discipline:round(.31+.67*roll(0,502)),
  reach:round(.3+.69*roll(0,503)),lands:345+Math.floor(235*roll(0,504)),
  bent:Math.floor(4*roll(0,505)),arms:0,drill:0,wins:0,losses:0,fielded:0,spent:{food:0,wood:0,power:0}}
 if((c.until??0)<=t.day){
  const lean=r.food<r.population*.95
  const focus=lean?0:roll(t.day,506)<.48?c.bent:Math.floor(roll(t.day,507)*4)
  c.focus=focus;c.stance=types[focus]
  c.until=t.day+5+Math.floor(roll(t.day,508)*12)
 }
 return c
}
function spend(r,food,wood,power){
 if(r.food<food||r.wood<wood||r.power<power)return false
 const s=r.front.spent
 r.food=round(r.food-food);r.wood=round(r.wood-wood);r.power=round(r.power-power)
 s.food=round(s.food+food);s.wood=round(s.wood+wood);s.power=round(s.power+power)
 return true
}
export function equip(t,r){
 const c=r.front
 if(!c||r.level<1||r.population<5)return
 const reserve=Math.max(0,r.food-r.population*.55)
 const n=Math.min(Math.floor(reserve/1.2),Math.floor(r.wood/1.5),Math.floor(r.population*.19)-c.arms,
  1+Math.floor(c.discipline*r.level)+(c.focus===2?1:0))
 if(n>0&&spend(r,1.2*n,1.5*n,0))c.arms+=n
 if(c.arms&&reserve>3&&spend(r,.15*c.arms,.08*c.arms,0))
  c.drill=round(clamp(c.drill+.014*c.discipline+(c.focus===3?.018:.003),0,1))
 else c.drill=round(Math.max(0,c.drill-.03))
}
export function campaign(t,event){
 const war=t.war
 if(!war||!t.knowledge?.realm)return
 const row={day:t.day,...event}
 const logs=war.campaigns??=[]
 logs.push(row)
 if(logs.length>160)logs.shift()
}
export function expedition(t,rivals){
 // An expedition can turn on a rival, remain at home, or reach the player.
 // Demand, strength, policy, provisions and the current truce all matter.
 const offers=[]
 for(const r of rivals){
  const c=r.front
  if(!c||r.raidReady||r.level<1||c.arms<2||r.population<8)continue
  const opportunity=draw(r.seed,t.day,526)
  const chance=.048+c.ambition*.095+(c.focus===1?.15:c.focus===0?-.035:0)
  if(t.day-(r.lastReady||0)<Math.ceil(8-3*c.reach)||opportunity>chance)continue
  const n=Math.min(c.arms,Math.floor(r.population*.24),2+Math.floor(r.level*.48+1.8*c.reach+draw(r.seed,t.day,521)*2))
  const food=round(n*(1.6-.5*c.reach)),wood=round(n*(1.1-.4*c.discipline)),power=2+Math.floor(r.level*.9)
  if(r.food-food<r.population*.5||r.wood<wood||r.power<power)continue
  const attack=t.level>=2&&t.war.truceUntil<=t.war.time&&
    !t.war.units.some(u=>u.kind==='raider'&&!u.dead&&!u.retreat)&&!rivals.some(x=>x.raidReady)&&
    draw(r.seed,t.day,529)<.61+.16*c.ambition
  const other=rivals.find(x=>x!==r&&x.front&&x.level>0&&x.population>5)
  if(!attack&&!other)continue
  offers.push({r,c,n,food,wood,power,other,attack,initiative:draw(r.seed,t.day,522)+c.ambition*.3})
 }
 const o=offers.sort((a,b)=>b.initiative-a.initiative)[0]
 if(!o)return
 const {r,c,n,food,wood,power,other}=o
 if(!spend(r,food,wood,power))return
 c.arms-=n;r.lastReady=t.day
 const force=round(1+c.drill*.17+c.discipline*.13+draw(r.seed,t.day,528)*.12)
 if(o.attack){
  r.raidReady=true;c.party={n,force,stance:c.stance,day:t.day}
  return r
 }
 const defending=other.front
 const success=n*force*(.8+draw(r.seed,t.day,531)*.55)>
   Math.min(8,2+Math.sqrt(defending.arms))*(1+defending.drill*.2+(defending.focus===2?.32:0))
 const winner=success?r:other,loser=success?other:r
 winner.front.wins++;loser.front.losses++
 const casualties=Math.min(loser.population-4,1+Math.floor(draw(r.seed,t.day,533)*n*.5))
 loser.population-=casualties
 const haul=success?Math.min(Math.floor(other.food),n*2):0
 if(haul){other.food=round(other.food-haul);r.food=round(r.food+haul)}
 c.arms+=Math.max(0,Math.floor(n*.5)-(success?0:casualties))
 campaign(t,{op:'border',from:r.id,to:other.id,size:n,force,winner:winner.id,loss:casualties,haul})
}
export function frontierReport(t){
 const w=t.war
 return {player:t.society.player,rivals:t.snapshot().society.rivals,
  campaigns:w.campaigns??[],encounters:w.encounters??{},raids:w.raids,kills:w.kills,bossKills:w.bossKills,
  grainLost:round(w.lostFood),timberLost:round(w.lostWood),breaches:w.breaches||0}
}
