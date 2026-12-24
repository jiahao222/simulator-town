import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {findFood,bringFood,takeFood} from '../../../work/subsistence.js'
import {knowsCrop,method} from '../../../work/practice.js'
import {replaySaveSync} from './world.mjs'
const start=(seed=71)=>new Session(seed,null,false,{radius:128,devotion:true})
{
 const s=start(),t=s.t,a=t.knowledge.land,p=t.people[0]
 assert(a.practice&&!a.practice.shelter&&!t.knowledge.hands.fire)
 assert(!t.knowledge.customs)
 assert(!method(t,p,'引火')&&!knowsCrop(t,p,'野燕麦'))
 t.level=5;p.skills[0]=100
 for(const d of Object.values(a.sites))d.stock=d.refuge=0
 const oat=a.sites.oat
 oat.stock=2;oat.sprouts=3;oat.sproutDay=t.day
 const q={source:{mode:'wild',id:'oat'},picked:1}
 q.picked=takeFood(t,p,q)
 assert(Math.abs(bringFood(t,p,q)-q.picked*.965)<1e-8)
 assert(oat.shed>0&&oat.seed===0)
 oat.seed=2;oat.stock=0;t.day++
 assert.equal(findFood(t,p).mode,'search')
 assert(!knowsCrop(t,p,'野燕麦'))
 const amount=oat.seed
 oat.seed-=.18;a.used++
 takeFood(t,p,{source:{mode:'sow',id:'oat',reserved:.18}})
 assert.equal(a.plots.length,0)
 assert.equal(oat.seed,amount)
}
const report=[]
for(const seed of [71,763,33,12,42,81,27,34,109,304,102,120]){
 const s=start(seed),t=s.t,a=t.knowledge.land
 let first=0
 for(let i=0;i<180*90;i++){
  t.tick(1/30)
  if(seed===71)s.s.step(t)
  assert.equal(t.power,0)
  if(!first&&t.pending)first=t.day
  if(i%180===0){
   assert(Object.values(a.sites).every(x=>x.stock>=0&&x.refuge>=0))
   assert.equal(a.used,a.plots.reduce((n,b)=>n+b.count,0)+t.people.filter(p=>p.round?.source?.reserved).length)
  }
 }
 const day=(op,id)=>a.first[op+':'+id]?.day||0
 for(const id of ['oat','pea']){
  if(day('trial',id))assert(day('notice',id)>0&&day('notice',id)<day('trial',id))
  if(day('verified',id))assert(day('verified',id)>=day('trial',id)+(id==='oat'?3:2))
  if(day('sow',id))assert(day('verified',id)>0&&day('verified',id)<=day('sow',id))
 }
 if(seed===71){
  const copy=replaySaveSync(JSON.parse(s.save().json))
  assert(copy.ok)
  assert.deepEqual(copy.t.knowledge.land,a)
  assert(day('loss','pea')<day('verified','pea')&&day('loss','pea'))
  assert(a.practice.first['oat/copy'])
 }
 const tech=Object.fromEntries(['heat','cover','edge','oat','pea'].map(key=>[key,a.practice.first[key+'/learn']?.day||null]))
 report.push({seed,people:t.population,stage:t.stageName,tech,firstOffering:first||null,regular:['oat','pea'].map(k=>day('sow',k)||null),first:Object.values(a.first).filter(x=>['observe','notice','trial','loss','verified','sow','reap'].includes(x.op))})
}
assert(report.some(x=>x.people&&!x.tech.oat&&!x.tech.pea))
assert(report.some(x=>x.tech.edge<x.tech.cover)&&report.some(x=>x.tech.edge>x.tech.cover))
if(process.argv.includes('--export')){
 const {writeFileSync}=await import('node:fs')
 writeFileSync(new URL('../../../outputs/Fjordkin-Foragers.json',import.meta.url),JSON.stringify({days:90,model:false,oracle:false,acceptOfferings:false,report},null,2))
}
console.log('12 seeds x 90 days. Household trials, finite resources, no instant farming, replay and imitation verified.')

