import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {context,limits} from './rules.mjs'
import {chatPacket} from './compact.mjs'
import {personalOutlook} from './world.mjs'
import {foods,findFood,seasonal,takeFood,bringFood,deliveredFood} from '../../../work/subsistence.js'
import {initBody,meals,settleBodies,eatExtra,kcalPerPortion} from '../../../work/metabolism.js'
import {rememberMeal} from '../../../work/foodMemory.js'
const start=()=>{
 const t=new Session(71,null,false,{radius:128}).t
 t.tick(1/30)
 return t
}
function strip(t){
 t.food=t.forest=0
 for(const s of Object.values(t.knowledge.land.sites))s.stock=s.refuge=0
}
{
 const t=start()
 strip(t)
 for(let i=0;i<180*14;i++)t.tick(1/30)
 assert.equal(t.population,0)
 assert.equal(t.family.deaths,8)
 assert.equal(t.family.archive.filter(x=>x.reason==='饿死').length,8)
 assert.equal(t.forest,0)
 assert.equal(t.food,0)
 assert.equal(t.knowledge.yearbook.years.reduce((s,r)=>s+r.food.energy.starved,0),8)
 assert(t.snapshot().skillPopulation.every(Number.isFinite))
}
{
 const t=start(),a=t.knowledge.land,p=t.people[0]
 strip(t)
 assert.equal(findFood(t,p).mode,'search')
 const berries=a.sites.berry
 berries.stock=.2
 const q={source:{id:'berry',mode:'wild'},picked:3}
 q.picked=takeFood(t,p,q)
 assert.equal(q.picked,.2)
 assert.equal(t.food,0)
 assert.equal(berries.stock,0)
 assert.equal(bringFood(t,p,q),.2)
 deliveredFood(t,p,q,.2)
 for(let i=0;i<8;i++)seasonal(t)
 assert.equal(berries.stock,0)
 const h=a.sites.hare;h.stock=1
 let taken=0
 for(let i=0;!taken&&i<60;i++){
  p.trips=i;h.scared=0
  taken=takeFood(t,p,{source:{id:'hare',mode:'hunt'}})
 }
 assert(taken>0)
 assert.equal(h.stock,0)
 assert.equal(takeFood(t,p,{source:{id:'hare',mode:'hunt'}}),0)
 for(let i=0;i<10;i++)seasonal(t)
 assert.equal(h.stock,0)
}
{
 const t=start(),p=t.people[0]
 strip(t)
 const a=t.knowledge.land,s=a.sites.oat
 s.seed=1
 t.level=4
 assert.equal(findFood(t,p).mode,'search')
 s.sprouts=t.day+1;s.stock=.5
 takeFood(t,p,{source:{id:'oat',mode:'wild'},picked:1})
 const plan=findFood(t,p)
 assert.equal(plan.mode,'sow')
 assert(s.seed<1)
 takeFood(t,p,{source:plan,picked:2})
 assert.equal(a.plots.length,1)
 assert.equal(s.ripe,0);assert.equal(t.food,0)
 for(let j=0;j<foods.oat.grow;j++){t.day++;t.buff[0]=2;seasonal(t)}
 assert.equal(a.plots.length,0)
 assert(s.ripe>0||t.knowledge.yearbook.stores.land.failed===1)
 // Under hunger they can eat the unplanted reserve, never standing grain.
 assert(Math.abs(t.food-.82)<1e-8)
 assert.equal(t.food,t.knowledge.yearbook.stores.land.seedEaten)
}
{
 const t=start(),[p,q]=t.people
 const a=initBody(t,p),b=initBody(t,q)
 a.appetite=1;b.appetite=0;a.weight=b.weight=a.frame=b.frame=a.target=b.target=65
 a.dx=b.dx=p.x=q.x=0;a.dy=b.dy=p.y=q.y=0
 for(const c of [p,q]){c.job=1;c.walk=true;c.carry=false;c.round=null;c.desires={fatigue:28,company:18,practice:0,fun:0}}
 t.food=100
 for(let i=0;i<179;i++){p.x+=.005;q.x+=.005;meals(t,1/30,0,1)}
 assert(a.current.eat>b.current.eat)
 assert(a.current.stepCount>50)
 const before=b.current.walk
 q.carry=true;q.x+=.005;meals(t,1/30,0,1)
 assert(b.current.walk>before&&b.current.loaded>0)
 assert(a.current.walk>0)
 settleBodies(t)
 assert(a.weight>b.weight)
 const late=initBody(t,p)
 late.debt=4;late.current.burn=2100
 const stock=t.food
 settleBodies(t)
 assert(!late.died)
 assert.equal(late.last.energyIn,2100)
 assert(Math.abs(stock-t.food-2100/kcalPerPortion)<1e-7)
 const old=t.knowledge.yearbook.stores.consumed
 eatExtra(t,q,.08)
 assert(Math.abs(t.knowledge.yearbook.stores.consumed-old-.08)<1e-8)
 assert.equal(b.current.eat,360)
}
{
 const t=start(),[p,q]=t.people
 rememberMeal(t,p,'分给我','仅本人知道的分粮人',.14,q)
 rememberMeal(t,p,'没猎到','狍鹿',0)
 const v=personalOutlook(t,p)
 assert(v.亲历.some(x=>x[1].includes('分粮人')))
 const read=x=>{
  const {info}=context(t,x.life.id,'person',true)
  return chatPacket('deepseek',info,{},limits).messages[1].content
 }
 assert(read(p).includes('分粮人'))
 assert(!read(q).includes('分粮人'))
 t.day+=32
 assert(!read(p).includes('分粮人'))
}
console.log('Scarcity, extinction, hunting, crops, energy, late meals and actor memory OK')

