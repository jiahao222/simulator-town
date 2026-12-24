import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {npcId} from './npcIntent.js'
import {GOALS,planAction,startAction,issueAction,actionLabel,extraLoad} from './actions.js'

const DT=1/30
const fresh=seed=>{const t=new Tribe(seed,'origins'),s=createStudy(seed,'origins');t.tick(DT);s.step(t);return {t,s}}
const nodeOf=(t,id)=>t.field.stores[id]??t.field.nodes.find(n=>n.id===id)
const tickWhile=(t,cond,max=800)=>{for(let i=0;i<max&&cond();i++)t.tick(DT)}
const snap=t=>({
 errands:JSON.parse(JSON.stringify(t.errands??null)),
 hide:t.field.stores.hide.stock,nodes:t.field.nodes.map(n=>[n.id,n.stock]),delivered:{...t.field.delivered},trips:t.field.trips,wood:t.wood,food:t.food,
 people:t.people.map(p=>({x:p.x,y:p.y,carry:p.carry,walk:p.walk,errand:p.errand,skills:p.skills}))
})

// 1. 编篮：倒木取 2 份，工位按门槛制作，交付后装备桦皮篮并加成采莓
{
 const {t}=fresh(142)
 const before=nodeOf(t,'wood').stock
 const r=startAction(t,{goal:'basket',source:'player'})
 assert.ok(r.ok,r.msg)
 const p=r.p,q=p.errand
 assert.equal(q.actor,npcId(p))
 assert.equal(q.steps.map(s=>s.op).join('>'),'move>skill>take>move>skill>make>move>deliver')
 const craft=q.steps[4]
 assert.equal(craft.label,'编织桦皮篮');assert.equal(craft.skill,GOALS.basket.make[0]);assert.equal(craft.min,GOALS.basket.make[1]);assert.equal(craft.seconds,GOALS.basket.make[2])
 const seen=[]
 for(let i=0;i<4000&&p.errand;i++){
  const s=q.steps[q.index]
  if(s.op==='move'&&s.to==='work'&&!seen.includes('toWork')){assert.equal(q.pack.wood,2);assert.equal(nodeOf(t,'wood').stock,before-2);seen.push('toWork')}
  if(s.op==='skill'&&s.label==='编织桦皮篮'&&!seen.includes('craft')){
   assert.equal(q.pack.wood,2);assert.equal(q.cargo,'wood')
   assert.ok(p.skills[craft.skill]>=craft.min)
   assert.ok(q.elapsed<DT+1e-9,'craft begins at step entry')
   seen.push('craft',actionLabel(p))
  }
  if(s.op==='make'){assert.equal(q.pack.wood,2);assert.equal(q.cargo,'wood');seen.push('make')}
  t.tick(DT)
 }
 assert.deepEqual(seen,['toWork','craft','编织桦皮篮 0%','make'])
 assert.equal(p.errand,undefined);assert.equal(p.carry,false);assert.equal(p.walk,false)
 assert.equal(t.errands.active.length,0);assert.equal(t.errands.finished,1)
 const item=t.errands.items.find(i=>i.goal==='basket')
 assert.ok(item);assert.equal(item.name,'桦皮篮');assert.deepEqual(item.materials,{wood:2});assert.equal(item.maker,npcId(p))
 assert.equal(extraLoad(t,'berries'),1);assert.equal(extraLoad(t,'herbs'),0)
 assert.equal(t.errands.history[0].result,'done')
 assert.ok(p.skills[craft.skill]>craft.min,'craft practice')
 // 已配备的桦皮篮不重复制作
 const again=planAction(t,{goal:'basket',source:'player'})
 assert.equal(again.ok,false);assert.ok(again.msg.includes('桦皮篮'),again.msg)
 console.log('PASS basket')
}

// 2. 鹿皮挎包：木1 + 鹿皮1，制作门槛（手作）
{
 const {t}=fresh(143)
 const r=startAction(t,{goal:'pouch',source:'settlement'})
 assert.ok(r.ok,r.msg)
 assert.equal(r.p.errand.skill,GOALS.pouch.make[0])
 assert.ok(r.p.errand.steps.some(s=>s.label===GOALS.pouch.name&&s.min===GOALS.pouch.make[1]))
 for(let i=0;i<5000&&r.p.errand;i++)t.tick(DT)
 assert.equal(r.p.errand,undefined)
 const item=t.errands.items.find(i=>i.goal==='pouch')
 assert.ok(item);assert.equal(item.name,'鹿皮挎包');assert.deepEqual(item.materials,{wood:1,hide:1})
 assert.equal(t.field.stores.hide.stock,0)
 assert.equal(extraLoad(t,'herbs'),1);assert.equal(extraLoad(t,'berries'),0)
 assert.equal(t.errands.history[0].source,'settlement');assert.equal(t.errands.history[0].result,'done')
 console.log('PASS pouch')
}

// 3. 指定技能：actor 技能不足被拒并提示门槛，合格者被选中；无指定时不选不合格者；装备加成
{
 const {t}=fresh(144)
 const J=GOALS.pouch.make[0],k=GOALS.pouch.make[1]
 for(const p of t.people)p.skills[J]=k+20
 const low=t.people[0],high=t.people[1]
 low.skills[J]=k-1;high.skills[J]=k+40
 const bad=planAction(t,{goal:'pouch',source:'player',actor:npcId(low)})
 assert.equal(bad.ok,false);assert.ok(bad.msg.includes('需要')&&bad.msg.includes('达到'),bad.msg)
 const good=planAction(t,{goal:'pouch',source:'player',actor:npcId(high)})
 assert.ok(good.ok,good.msg);assert.equal(good.p,high)
 const any=startAction(t,{goal:'pouch',source:'player'})
 assert.ok(any.ok,any.msg);assert.notEqual(any.p,low)
 for(let i=0;i<5000&&any.p.errand;i++)t.tick(DT)
 assert.equal(any.p.errand,undefined);assert.equal(extraLoad(t,'herbs'),1)
 // 备粮：无桦皮篮 2 份，有桦皮篮多带 1 份
 const {t:t2}=fresh(151)
 const f2=startAction(t2,{goal:'forage',source:'player'})
 assert.ok(f2.ok,f2.msg)
 assert.equal(f2.p.errand.steps.find(s=>s.op==='take').count,2)
 t2.errands.items.push({goal:'basket',name:'桦皮篮',day:t2.day,maker:npcId(f2.p),materials:{wood:2},benefit:GOALS.basket.benefit})
 assert.equal(extraLoad(t2,'berries'),1)
 assert.equal(Math.min(nodeOf(t2,'berries').stock,GOALS.forage.input.berries+extraLoad(t2,'berries')),3)
 console.log('PASS skill gate and extra load')
}

// 4. 材料不足：规划即拒绝。途中皮料被取走或技能降级则取消并归还已装材料。
{
 const {t}=fresh(155)
 nodeOf(t,'hide').stock=0
 const bad=planAction(t,{goal:'pouch',source:'player'})
 assert.equal(bad.ok,false);assert.ok(bad.msg.includes('还缺 1'),bad.msg)
 assert.equal(t.errands,undefined)
 nodeOf(t,'hide').stock=1
 const r=startAction(t,{goal:'pouch',source:'player'})
 assert.ok(r.ok,r.msg)
 const p=r.p
 // 同一件装备制作中不能重复领料
 const second=planAction(t,{goal:'pouch',source:'person',actor:npcId(t.people[1])})
 assert.equal(second.ok,false)
 assert.ok(second.msg.includes('正在进行')||second.msg.includes('还缺 1'),second.msg)
 // 木已取走，鹿皮被占用，取消并归还木料
 tickWhile(t,()=>p.errand?.index<4)
 assert.deepEqual({...p.errand.pack},{wood:1})
 assert.equal(nodeOf(t,'wood').stock,6)
 nodeOf(t,'hide').stock=0
 for(let i=0;i<800&&p.errand;i++)t.tick(DT)
 assert.equal(p.errand,undefined)
 const h=t.errands.history[0]
 assert.equal(h.result,'cancel');assert.ok(h.msg.includes('鹿皮不足'),h.msg)
 assert.equal(t.errands.items.length,0);assert.equal(nodeOf(t,'wood').stock,7);assert.equal(p.carry,false);assert.equal(p.walk,false)
 // 技能降级
 const {t:t2}=fresh(146)
 const r2=startAction(t2,{goal:'pouch',source:'player'})
 assert.ok(r2.ok,r2.msg)
 const p2=r2.p
 tickWhile(t2,()=>p2.errand?.index<7)
 assert.equal(p2.errand.steps[p2.errand.index].label,GOALS.pouch.name)
 assert.deepEqual({...p2.errand.pack},{wood:1,hide:1})
 const n0=t2.field.nodes.map(n=>n.stock)
 p2.skills[GOALS.pouch.make[0]]=0
 t2.tick(DT)
 assert.equal(p2.errand,undefined);assert.equal(t2.errands.history[0].result,'cancel')
 assert.ok(t2.errands.history[0].msg.includes('技能不足'))
 assert.equal(t2.errands.items.length,0)
 assert.equal(nodeOf(t2,'wood').stock,n0[1]+1);assert.equal(nodeOf(t2,'hide').stock,1)
 console.log('PASS shortage and mid-way cancel')
}

// 5. 玩家中断：恢复分工直接改派、急任务都取消并归还材料
{
 const {t}=fresh(148)
 const r=startAction(t,{goal:'basket',source:'player'})
 assert.ok(r.ok,r.msg)
 const p=r.p,w0=nodeOf(t,'wood').stock
 tickWhile(t,()=>!p.errand?.cargo)
 assert.equal(p.errand.cargo,'wood');assert.equal(nodeOf(t,'wood').stock,w0-2)
 t.direct(new Set([p.i]),1)
 assert.equal(p.errand,undefined)
 assert.ok(t.errands.history[0].result==='cancel'&&t.errands.history[0].msg.includes('中止'),JSON.stringify(t.errands.history[0]))
 assert.equal(nodeOf(t,'wood').stock,w0)
 assert.equal(p.carry,false);assert.equal(p.walk,false);assert.equal(p.delivery,null)
 // 急任务
 const {t:t2}=fresh(150)
 const r2=startAction(t2,{goal:'pouch',source:'player'})
 assert.ok(r2.ok,r2.msg)
 const p2=r2.p
 tickWhile(t2,()=>p2.errand?.index<6)
 assert.deepEqual({...p2.errand.pack},{wood:1,hide:1})
 const n0=t2.field.nodes.map(n=>n.stock)
 // 下个 tick 经过 working 判定前即看到 defending
 p2.defending=true
 t2.tick(DT)
 assert.equal(p2.errand,undefined);assert.equal(p2.carry,false);assert.equal(p2.walk,false);assert.equal(p2.delivery,null)
 assert.equal(t2.errands.history[0].result,'cancel');assert.ok(t2.errands.history[0].msg.includes('紧急任务'))
 assert.equal(nodeOf(t2,'wood').stock,n0[1]+1,'已装木料归还')
 assert.equal(nodeOf(t2,'hide').stock,1,'已装鹿皮归还')
 assert.equal(t2.errands.active.length,0);assert.equal(t2.errands.items.length,0)
 console.log('PASS player interruption')
}

// 6. 真实存档回放：途中携料存档、交付后再存，回放世界与实跑一致
{
 const {t,s}=fresh(147)
 const r=issueAction(t,s,{goal:'basket',source:'player'})
 assert.ok(r.ok,r.msg)
 const r2=issueAction(t,s,{goal:'pouch',source:'settlement'})
 assert.ok(r2.ok,r2.msg)
 // 个人来源须携带合法 actor（如 A0），并记录到研究事件
 const {t:t0,s:s0}=fresh(149)
 assert.equal(issueAction(t0,s0,{goal:'forage',source:'person',actor:'P0'}).ok,false)
 const r3=issueAction(t0,s0,{goal:'forage',source:'person',actor:npcId(t0.people.find(p=>p.clan===t0.society.player))})
 assert.ok(r3.ok,r3.msg);assert.equal(r3.cmd.actor,npcId(t0.people.find(p=>p.clan===t0.society.player)))
 assert.equal(s0.events.filter(e=>e.type==='action').length,1)
 for(let i=0;i<150;i++){t.tick(DT);s.step(t)}
 assert.equal(t.errands.active.length,2)
 assert.ok(t.errands.active.every(q=>q.pack.wood>0))
 const saved=buildSave(t,s,{savedAt:'2026-01-01T00:00:00.000Z'})
 assert.ok(saved.ok,saved.message)
 assert.equal(saved.save.events.filter(e=>e.type==='action').length,2)
 const back=replaySaveSync(JSON.parse(saved.json))
 assert.ok(back.ok,back.message)
 assert.deepEqual(snap(back.t),snap(t))
 for(let i=0;i<3000;i++){t.tick(DT);s.step(t)}
 assert.equal(t.errands.finished,2)
 assert.deepEqual(t.errands.items.map(i=>i.goal).sort(),['basket','pouch'])
 assert.ok(t.errands.items.some(i=>i.goal==='basket'&&i.maker===npcId(r.p)))
 assert.ok(t.errands.items.some(i=>i.goal==='pouch'&&i.maker===npcId(r2.p)))
 const saved2=buildSave(t,s,{savedAt:'2026-01-02T00:00:00.000Z'})
 assert.ok(saved2.ok,saved2.message)
 const back2=replaySaveSync(JSON.parse(saved2.json))
 assert.ok(back2.ok,back2.message)
 assert.deepEqual(snap(back2.t),snap(t))
 console.log('PASS save replay')
}
