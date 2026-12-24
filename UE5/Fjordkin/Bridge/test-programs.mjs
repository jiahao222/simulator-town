import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {Interaction} from './affordances.mjs'
import {context,preview,convert} from './rules.mjs'
import {inventory,cancelAction} from './world.mjs'
import {readFileSync} from 'node:fs'

const proposal=(step)=>({name:'试制用具',why:'为营地备料',steps:[step]})
const cord={name:'苇编芯',tags:['柔韧芯材','轻质'],values:[['韧度',6,'级']],inputs:[['纤维',1,'份',['韧性',3,'级']]],skill:[2,0,1],profile:[10,8,6,32],uses:[]}
const device={name:'双管引流器',tags:['引流','手持'],values:[['容量',3,'升'],['硬度',4,'级']],inputs:[['柔韧芯材',1,'件',['韧度',5,'级']],['枝材',1,'份']],skill:[2,0,2],profile:[8,12,7,38],uses:[['汲水补给','液体','营地储水',2,'升',0,1]]}
const make=b=>proposal(['derive',b])
const session=new Session(763,null,true),t=session.t
const step=(verb='',id='',plan=null,dt=0)=>session.step({seq:session.seq+1,dt,verb,id,plan})
const row=id=>inventory(t).find(e=>e.id===id)
const run=(until,max=2000)=>{
 for(let i=0;i<max;i++){
   const f=step('','',null,.15873016)
   for(const p of f.people){
     const d=Math.hypot(p.x-f.spring.x,p.y-f.spring.y)
     assert(d>=163.99,'walked on spring '+p.id+' '+d)
   }
   if(until(f))return
 }
 throw Error('timeout '+JSON.stringify(t.errands?.history?.slice(0,2)))
}
const offer=b=>{
 const f=step('plan','invention',make(b))
 assert(f.pending,f.message)
 assert.equal(step('ok').feedback,'done')
 return f.preview.atoms.map(a=>a.op)
}
const test=b=>{
 const plan=convert('invention',make(b))
 return !!plan&&preview(t,context(t,'','invention').request,plan).ok
}
assert(!test(device))
for(const bad of [{inputs:[['纤维',0,'份']]},{inputs:[['纤维',2,'升']]},{inputs:[['纤维',1,'份',['韧性',99,'级']]]},{skill:[2,100,1]},{values:[['容量',NaN,'升']]},{script:'set'},{uses:[['搬走','水源','药草架',3,'升',0,2]]}])assert(!test({...cord,...bad}))
const start=row('reed').amount
const atoms=offer(cord)
run(()=>t.knowledge.artifacts?.length===1)
assert.equal(row('reed').amount,start-1)
assert.deepEqual(row('art-1').values,cord.values)
assert(context(t,'','invention').info.state.items.some(e=>e[0]==='art-1'))
assert(test(device))
offer(device)
run(()=>t.knowledge.artifacts?.length===2)
assert.equal(row('art-1').amount,0)
assert(!test(device))
assert.deepEqual(t.knowledge.artifacts[1].materials,{'art-1':1,wood:1})
const menu=new Interaction()
menu.focus='art-2'
assert(menu.describe(session,session.last).menu.some(c=>c.label==='汲水补给'))
run(()=>t.knowledge.programLog.length===3)
assert.equal(t.knowledge.programLog[2].count,2)
assert.equal(t.knowledge.programLog[2].output,'cistern')
assert.equal(t.knowledge.drawn,2)
assert.equal(session.used,0)
const result={first:atoms,artifacts:t.knowledge.artifacts,log:t.knowledge.programLog,usage:session.used}
console.log(JSON.stringify(result,null,2))
const before=row('reed').amount
offer(cord)
run(()=>row('reed').amount<before)
cancelAction(t,t.people.find(p=>p.errand?.design?.name===cord.name))
assert.equal(row('reed').amount,before)
assert.equal(t.knowledge.artifacts.length,2)
const f=step('rain','',null)
const globe=new Session(763,null,true)
assert(globe.step({seq:1,verb:'rain',path:[[19700,3500]],dt:0}).pending)
assert.equal(globe.step({seq:2,verb:'ok',dt:0}).hands.climate.pools[0].x,19700)
const plan=JSON.parse(readFileSync(new URL('../../../Unity/Fjordkin/Tools/hearth-plan.json',import.meta.url))).plan
let nearest=Infinity,draws=0
const replay=new Session(763,null,true)
assert(replay.step({seq:1,verb:'plan',id:'invention',plan,dt:0}).pending)
replay.step({seq:2,verb:'ok',dt:0})
for(let j=0;j<820;j++){
 const f=replay.step({seq:j+3,dt:.15873016})
 for(const actor of f.people){
   const d=Math.hypot(actor.x-f.spring.x,actor.y-f.spring.y)
   nearest=Math.min(nearest,d)
   if(actor.clip==='Draw'){draws++;assert(d>163.99&&d<190)}
 }
}
assert(draws>0&&nearest>=163.99)
console.error('Shore minimum (cm)',nearest,'draw samples',draws)
