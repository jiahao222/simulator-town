// Count simulation ticks using the same locomotion threshold and prioritisation as Residents.SetTarget.
import {Session} from './session.mjs'
import {writeFileSync} from 'node:fs'
const [seed='61',path,days='10']=process.argv.slice(2)
const rounds=!process.argv.includes('--legacy')
const s=new Session(+seed,null,true,{radius:128,rounds}),t=s.t
const actors={},summary={},breakdown={},daily=[],history=new Map()
function add(o,k){o[k]=(o[k]||0)+1}
const round=n=>Math.round(n*100)/100
for(let i=1;i<=180*Number(days);i++){
 const f=s.step({seq:i,dt:.15873016})
 for(const v of f.people){
  const old=history.get(v.id),d=old?Math.hypot(old.x-v.x,old.y-v.y):0
  history.set(v.id,v)
  const a=actors[v.id]??={name:v.name.split(' ')[0],clips:{},tasks:{},distance:0,longestIdle:0,run:0}
  const moving=d>1&&d<=250,reaction=v.afloat||['Shelter','Flinch','Salute','Bless'].includes(v.clip)
  const clip=moving&&!reaction?v.prop?'Carry':'Walk':!moving&&['Walk','Carry'].includes(v.clip)?'Idle':v.clip
  a.distance+=d/100
  a.run=clip==='Idle'?a.run+1:0
  a.longestIdle=Math.max(a.longestIdle,a.run)
  add(a.clips,clip);add(a.tasks,v.task);add(summary,clip)
  add(breakdown[clip]??={},v.task)
 }
 if(i%180===0)daily.push({day:i/180,food:round(t.food),wood:round(t.wood),build:round(t.build),hauls:t.society.hauls,hungry:round(t.society.hungry),population:t.population})
}
const ticks=Object.values(summary).reduce((a,b)=>a+b,0)
for(const a of Object.values(actors)){a.distance=round(a.distance);delete a.run}
const idlePercent=round(100*(summary.Idle||0)/ticks)
const report={seed:+seed,days:+days,rounds,ticks,idlePercent,summary,breakdown,actors,daily,deliveries:t.knowledge.deliveries,apiCalls:s.used}
if(path)writeFileSync(path,JSON.stringify(report,null,2)+'\n')
console.log({ticks,idlePercent,summary,idleTasks:breakdown.Idle})
console.table(Object.values(actors).map(a=>({name:a.name,idle:a.clips.Idle||0,max:a.longestIdle,walk:a.clips.Walk||0,carry:a.clips.Carry||0,distance:a.distance})))
console.table(daily)
