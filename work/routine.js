import {huntSkill,findFood,returnSeed,takeFood,bringFood,deliveredFood} from './subsistence.js'
// Shared clock for jobs, player suggestions and generated programs. A contact
// has to finish before the caller can commit take/deliver to its own ledger.
import {safeSpawn,clearNav,stepResident} from './navigation.js'
import {formation} from './evolution.js'
import {npcId} from './npcIntent.js'
export function advancePrimitive(p,q,s,dt,stride,rate=1,contact=0){
 if(s.op==='move'){
  const gap=s.reach??(['water','herbs','spring'].includes(s.to)?.0022:.012)
  return stepResident(p,q.dest[0],q.dest[1],stride*(p.carry?.55:.8),true)<=gap
 }
 const seconds=s.seconds??contact
 if(!seconds)return true
 q.progress+=dt*rate/seconds
 return q.progress>=1
}
// Ordinary renewable work sites are independent of the finite expedition
// nodes. The quantities here are physical batches, never a second deposit.
export const racks=[[-.191,.409],[-.088,.425]]
const resources=['food','wood']
const co=([x,y])=>({x:(y-.43)*5200,y:(x+.15)*5200})
const patches=new Map()
const patch=([x,y],j)=>[x+(j?.012:-.012),y+(j?.008:-.008)]
export function workStores(t){
 return racks.map((rack,i)=>{
  const site=t.jobSites[i],key=site.join(',')
  if(!patches.has(key))patches.set(key,formation(...site,6,.034).map(p=>co(patch(p,i))))
  const a=t.knowledge?.land
  const remaining=i?t.forest:a?a.sites.berry.stock:10
  const planted=!i&&a?a.used:0,ripe=!i&&a?a.sites.oat.ripe+a.sites.pea.ripe:0
  return {...co(rack),id:resources[i],amount:t[resources[i]],remaining,planted,ripe,lastFood:a?.practice?.cargo||'berry',patches:patches.get(key)}
 })
}
function begin(t,p){
 const j=p.job,site=resources[j],serial=p.trips||0
 const a=p.home+serial*2.39996,station=p.station||t.jobSites[j]
 const bush=patch(station,j)
 const end=safeSpawn(station[0]+.01*Math.cos(a),station[1]+.01*Math.sin(a),p.i)
 // Workers choose a different free side on each return. The actual depot
 // remains fixed, including if the worker is assigned a different trade.
 const [x,y]=racks[j],home=safeSpawn(x+(j?1:-1)*.012,y+.014*Math.sin(1.7*a),p.i)
 const seconds=(j?2.95:2.04)+.58*(1+Math.sin(a))
 const source=!j&&t.knowledge?.land?findFood(t,p):null
 if(source?.track){
  const [u,v]=safeSpawn(source.track.y/5200-.15,source.track.x/5200+.43,p.i)
  end[0]=u;end[1]=v;bush[0]=u;bush[1]=v
 }
 const rate=source?.mode==='hunt'?.88+huntSkill(t,p)*.004:1
 const steps=[{op:'move',to:site,at:end,reach:.004},{op:'skill',skill:j,seconds:seconds/rate},
  {op:'take',site,seconds:.24},{op:'move',to:'camp',at:home,reach:.004},{op:'deliver',seconds:.24}]
 clearNav(p)
 return p.round={source,job:j,site,steps,bush,index:0,dest:end,progress:0,picked:0,started:t.time}
}
function goto(p,q,i){
 q.index=i;q.dest=q.steps[i].at??q.dest
 q.progress=0;p.walk=q.steps[i].op==='move';p.carry=!!q.cargo
 p.delivery=p.carry?q.steps[3].at:null
 clearNav(p)
}
export function stepRound(t,p,dt,stride,effort,yieldRate,journal){
 let q=p.round
 if(q&&q.job!==p.job&&!q.picked){returnSeed(t,q);delete p.round;q=null;clearNav(p)}
 if(!q){
  if(p.job>1||p.job<0)return false
  q=begin(t,p)
 }
 // Interruptions may move a resident away. Re-approach instead of finishing
 // the contact at the new position or erasing previous work.
 const home=q.index>=3,target=q.steps[home?3:0].at
 if(q.index!==0&&q.index!==3&&Math.hypot(target[0]-p.x,target[1]-p.y)>.005){
  if(q.index===1)q.resume=q.progress
  goto(p,q,home?3:0)
 }
 if(!q.source&&p.job!==q.job&&q.index===1&&q.picked>0)goto(p,q,2)
 const s=q.steps[q.index]
 p.carry=!!q.cargo;p.walk=s.op==='move';p.delivery=p.carry?q.steps[3].at:null
 if(s.op==='skill'){
  const work=Math.min(dt*effort,(1-q.progress)*s.seconds)
  if(work<=0)return true
  const land=t.knowledge?.land
  if(q.job===1&&land){
   const cut=Math.min(work*yieldRate[1],Math.max(0,t.forest*land.woodScale-journal.forest))
   q.picked+=cut;journal.forest+=cut
  }else{
   q.picked+=work*yieldRate[q.job]
   if(q.job===1)journal.forest+=work
  }
  if(q.source?.mode!=='hunt')p.skills[q.job]=Math.min(100,p.skills[q.job]+dt*journal.training*(p.trait===2?1.03:.67))
 }
 if(!advancePrimitive(p,q,s,dt,stride,s.op==='skill'?effort:1))return true
 if(s.op==='take'){
  if(q.source||q.job===1&&t.knowledge?.land){
   if(q.source)q.picked=takeFood(t,p,q)
   if(!q.picked){
    p.trips=(p.trips||0)+1
    p.walk=false;p.carry=false;p.delivery=null;delete p.round;clearNav(p)
    return true
   }
  }
  q.cargo=q.site
 }
 if(s.op==='deliver'){
  const amount=Math.max(0,Math.min(q.source?bringFood(t,p,q):q.picked,9999-t[q.site]-journal[q.site]))
  journal[q.site]+=amount
  const record=t.knowledge.deliveries??={food:0,wood:0,amounts:{food:0,wood:0},recent:[]}
  if(amount>0){
   if(q.source)deliveredFood(t,p,q,amount)
   record[q.site]++;record.amounts[q.site]+=amount
   record.recent.push({day:t.day,actor:npcId(p),site:q.site,...(q.source?{source:q.source.id,method:q.source.mode}:{}),amount:+amount.toFixed(4),time:+t.time.toFixed(3)})
   if(record.recent.length>64)record.recent.shift()
   if(q.job===1)t.society.hauls++
  }
  p.trips=(p.trips||0)+1
  p.walk=false;p.carry=false;p.delivery=null;delete p.round;clearNav(p)
  return true
 }
 goto(p,q,q.index+1)
 if(q.index===1&&q.resume){q.progress=q.resume;delete q.resume}
 return true
}
