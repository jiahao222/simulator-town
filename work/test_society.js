import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {ERAS,assembly,socialAct,unavailable,normalizeSocial,buildShelter,socializeDay} from './society.js'
import {FACTIONS,CAMP_SITES,createFactions} from './factions.js'
import {parseSave,replaySaveSync,replaySaveAsync,saveWorld,loadWorld} from './savegame.js'

function makeStorage(){
 const map=new Map()
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(String(k),String(v))},removeItem:k=>{map.delete(k)}}
}
const tickFor=(t,study,n)=>{while(n--){t.tick(1/30);if(study)study.step(t)}}
const reach=(t,pred,max=12000,dt=.2)=>{let n=0;while(!pred(t)&&n++<max)t.tick(dt);assert.ok(pred(t),'condition not reached within tick budget');return n}
const clone=x=>JSON.parse(JSON.stringify(x))
const rivalIds=t=>t.society.rivals.map(r=>r.id).sort((a,b)=>a-b)
const otherIds=id=>[0,1,2].filter(x=>x!==id)

// 救济命令在新契约下允许带本族 id 或无 id；优先选用实现接受的形式。
function reliefCmd(t,id=t.society.player){
 for(const c of [{op:'relief',id},{op:'relief'}])if(normalizeSocial(c))return c
 return {op:'relief',id}
}
function assertRivalState(r){
 assert.ok(Number.isInteger(r.id)&&r.id>=0&&r.id<3)
 assert.equal(typeof r.x,'number')
 assert.equal(typeof r.y,'number')
 assert.ok(Number.isInteger(r.level)&&r.level>=0)
 assert.ok(Number.isInteger(r.population)&&r.population>=0)
 for(const k of ['food','wood','power'])assert.ok(Number.isFinite(r[k]),k+' must be finite')
 assert.equal(typeof r.action,'string')
 assert.ok(r.action.length>0,'rival action should be a Chinese description')
 assert.ok(Number.isInteger(r.raids)&&r.raids>=0)
 assert.equal(typeof r.raidReady,'boolean')
}

// 0. 固定氏族表与随机/确定性身份接口
{
 assert.deepEqual(clone(FACTIONS),[
  {name:'霜湾部族',god:'涅拉',color:'#68ced7',totem:'双浪',trait:'粮产+18%'},
  {name:'白鹿部族',god:'赫恩',color:'#a3ca79',totem:'鹿角',trait:'木产+20%'},
  {name:'灰烬部族',god:'布兰',color:'#ef9862',totem:'焰纹',trait:'营建+16%'}
 ])
 const a=createFactions(763),b=createFactions(763)
 assert.ok(Number.isInteger(a.player)&&a.player>=0&&a.player<3)
 assert.equal(a.rivals.length,2)
 assert.deepEqual(a,b,'same seed must yield same identity and rivals')
 assert.deepEqual(a.rivals.map(r=>r.id).sort((x,y)=>x-y),otherIds(a.player))
 console.log('PASS factions contract and createFactions determinism')
}

// 1. 旧石器开局：玩家单一氏族8人露宿、无火无房、没有三家共治、两个敌神
{
 const t=new Tribe(763,'origins')
 assert.equal(t.count,8)
 assert.equal(t.food,3)
 assert.equal(t.wood,0)
 assert.equal(t.power,0)
 assert.equal(t.cap,12)
 assert.equal(t.level,0)
 assert.equal(t.stageName,'旧石器时代')
 assert.equal(t.stageName,ERAS[0])
 assert.equal(t.wild,true)
 assert.equal(t.day,1)
 assert.equal(t.pending,null)
 assert.equal(t.ritual,0)
 const s=t.society
 assert.equal(s.clans,undefined,'three-clan co-governance must be removed')
 assert.equal(typeof s.dawn,'number')
 assert.equal(s.dawn,0,'day one starts without fire')
 assert.equal(s.mood,'岩下露宿')
 assert.equal(s.trust,62)
 assert.equal(s.housing,0,'no housing at the dawn of the Paleolithic')
 assert.equal(t.jobNames[2],'取火')
 assert.ok(Number.isInteger(s.player)&&s.player>=0&&s.player<3)
 assert.equal(s.rivals.length,2)
 assert.deepEqual(rivalIds(t),otherIds(s.player))
 for(const r of s.rivals)assertRivalState(r)
 const byX=[...s.rivals].sort((a,b)=>a.x-b.x)
 assert.deepEqual(byX.map(r=>[r.x,r.y]),CAMP_SITES,'rivals live at their own camps')
 assert.ok(byX[0].x<-.5&&byX[0].y>.1&&byX[0].y<.5,'rival one west of the player camp')
 assert.ok(byX[1].x>.4&&byX[1].y>.1&&byX[1].y<.5,'rival two east of the player camp')
 for(const p of t.people)assert.equal(p.clan,s.player)
 assert.deepEqual(FACTIONS[s.player],FACTIONS[createFactions(763).player])

 // 第一晚不能跳过；取火要靠原木与动手，缺一都不会推进第一项任务。
 const cold=new Tribe(763,'origins')
 cold.tick(.2)
 assert.equal(cold.day,1)
 assert.equal(cold.society.dawn,0,'cannot skip the first night')
 const noWood=new Tribe(763,'origins')
 noWood.wood=0
 noWood.direct(new Set(noWood.people.map(p=>p.i)),2)
 noWood.tick(1)
 assert.equal(noWood.build,0,'making fire needs wood')
 assert.equal(noWood.society.dawn,0)
 const noHands=new Tribe(763,'origins')
 noHands.wood=6
 noHands.direct(new Set(noHands.people.map(p=>p.i)),0)
 noHands.tick(.5)
 assert.equal(noHands.build,0,'making fire needs hands assigned to it')
 assert.equal(noHands.society.dawn,0)
 console.log('PASS Paleolithic start: single player clan of 8, fireless camp, two rival gods')
}

// 2. 多种子能见到全部三族；每个种子身份稳定且另两族恰为敌神
{
 const seen=new Set(),seenRivals=new Set()
 for(let seed=1;seed<=80;seed++){
  const f=createFactions(seed),again=createFactions(seed)
  assert.deepEqual(f,again)
  assert.deepEqual(f.rivals.map(r=>r.id).sort((x,y)=>x-y),otherIds(f.player))
  assert.equal(new Set(f.rivals.map(r=>r.id)).size,2)
  seen.add(f.player);for(const r of f.rivals)seenRivals.add(r.id)
 }
 assert.deepEqual([...seen].sort((a,b)=>a-b),[0,1,2],'many seeds must expose all three playable clans')
 assert.deepEqual([...seenRivals].sort((a,b)=>a-b),[0,1,2])
 for(const seed of [7,763,2026]){
  const t=new Tribe(seed,'origins')
  for(const p of t.people)assert.equal(p.clan,t.society.player)
  assert.equal(t.society.player,createFactions(seed).player)
 }
 console.log('PASS multi-seed covers all three clans and stable identities')
}

// 3. 同种子身份与敌神发展必然相同
{
 const a=new Tribe(763,'origins'),b=new Tribe(763,'origins')
 assert.equal(a.society.player,b.society.player)
 assert.deepEqual(clone(a.society.rivals),clone(b.society.rivals))
 tickFor(a,null,180);tickFor(b,null,180)
 assert.deepEqual(clone(a.society.rivals),clone(b.society.rivals),'rival development must be deterministic')
 assert.equal(a.society.player,b.society.player)
 assert.deepEqual(a.people.map(p=>p.clan),b.people.map(p=>p.clan))
 assert.deepEqual(a.snapshot(),b.snapshot())
 console.log('PASS same seed deterministic identity, rival development and snapshot')
}

// 4. 敌神独立发展，我方不能指挥敌神或给敌方发粮
{
 const t=new Tribe(763,'origins'),s=t.society
 reach(t,x=>x.society.dawn>=3)
 const before=clone(s.rivals)
 const attacks=[
  {op:'relief',id:s.rivals[0].id},
  {op:'relief',id:s.rivals[1].id},
  {op:'command',id:s.rivals[0].id,action:'attack'},
  {op:'rival',id:s.rivals[1].id,action:'move'},
  {op:'gift',id:s.rivals[0].id,food:5},
  {op:'raid',id:s.rivals[1].id}
 ]
 const foodBefore=t.food
 for(const c of attacks){
  const r=socialAct(t,c)
  assert.equal(r.ok,false,'player must not command rival via '+c.op)
 }
 assert.deepEqual(clone(s.rivals),before,'rejected enemy commands must not mutate rival gods')
 assert.equal(t.food,foodBefore)
 for(const c of attacks.filter(c=>c.op==='relief')){
  assert.ok(s.rivals.every(r=>r.food===before.find(x=>x.id===r.id).food))
 }
 assert.equal(t.govern({op:'relief',id:s.rivals[0].id}).ok,false)
 assert.equal(t.food,foodBefore)

 // 我方赈济只作用于本族民心与本族粮食
 const own=reliefCmd(t)
 const trustBefore=s.trust
 const ownRes=socialAct(t,own)
 assert.equal(ownRes.ok,true)
 assert.ok(s.trust>trustBefore)
 assert.equal(t.food,foodBefore-(3+Math.floor(t.count/15)))
 assert.deepEqual(clone(s.rivals),before,'own relief must not feed or alter either rival')

 // 敌神随时间自行发展，不依赖玩家指令
 const t2=new Tribe(763,'origins')
 const start=clone(t2.society.rivals)
 for(let i=0;i<300;i++){
  t2.tick(.2)
  for(const r of t2.society.rivals)assertRivalState(r)
 }
 const grown=t2.society.rivals
 for(let i=0;i<grown.length;i++){
  const a=start[i],b=grown[i]
  assert.ok(b.level>a.level||b.population>a.population||b.food!==a.food||b.wood!==a.wood||b.power!==a.power||b.raids>a.raids,
   'rival '+b.id+' should develop independently over time')
 }
 assert.notDeepEqual(clone(grown),start)
 console.log('PASS rival independence and player cannot command or feed rivals')
}

// 5. 两族会来袭，且 raidReady/raids 状态受控推进
{
 const t=new Tribe(763,'origins')
 let guard=0
 while(t.day<=600&&t.society.rivals.some(r=>r.raids<1)&&guard++<8000){
  t.tick(.2)
  for(const r of t.society.rivals)assertRivalState(r)
 }
 for(const r of t.society.rivals){
  assert.ok(r.raids>=1,'rival '+r.id+' should raid the player village (day '+t.day+')')
 }
 assert.ok(t.society.rivals.some(r=>r.raidReady===true||r.raids>=1))
 console.log('PASS both rival clans launch raids by day',t.day)
}

// 6. 投票与到期自动裁定：先真实度过旧石器求生阶段，首个习俗在 dawn=3 才出现
{
 const t=new Tribe(763,'origins')
 assert.equal(assembly(t),null,'no customs before dawn=3')
 reach(t,x=>x.society.dawn>=3)
 const m=assembly(t)
 assert.ok(m)
 assert.equal(typeof m.id,'number')
 assert.ok(Number.isInteger(m.until)&&m.until>t.day)
 assert.equal(m.options.length,2)
 const trustBefore=t.society.trust
 const voted=socialAct(t,{op:'vote',id:m.id,choice:1})
 assert.equal(voted.ok,true)
 assert.equal(t.society.settled[0],1)
 assert.ok(t.society.trust>=0&&t.society.trust<=100)
 assert.ok(t.society.trust!==trustBefore,'vote should affect own clan trust')
 assert.equal(socialAct(t,{op:'vote',id:m.id,choice:0}).ok,false)
 assert.equal(assembly(t),null)
 assert.equal(t.society.history.at(-1).kind,'vote')

 const e=new Tribe(763,'origins')
 reach(e,x=>!!assembly(x))
 const first=assembly(e),expiry=first.until
 let guard=0
 while(e.society.issue?.id===first.id&&guard++<400)e.tick(.2)
 assert.ok(e.day>=expiry)
 assert.ok(!e.society.issue||e.society.issue.id!==first.id,'first custom must resolve on expiry')
 assert.ok([0,1].includes(e.society.settled[0]))
 const auto=e.society.history.filter(x=>x.kind==='vote'&&x.id===first.id).at(-1)
 assert.equal(auto.source,'氏族合议')
 assert.equal(auto.id,first.id)
 console.log('PASS vote and expiry auto-resolution for single clan')
}

// 7. 赈济分粮：每天一次、扣粮、本族民心变化、上限
{
 const t=new Tribe(763,'origins'),s=t.society
 reach(t,x=>x.society.dawn>=3)
 const before=t.food,cost=3+Math.floor(t.count/15)
 assert.equal(cost,3)
 const trustBefore=s.trust
 const own=reliefCmd(t)
 const r=socialAct(t,own)
 assert.equal(r.ok,true)
 assert.equal(t.food,before-cost)
 assert.equal(s.trust,Math.min(100,trustBefore+12))
 assert.equal(unavailable(t,own),'今日已分')
 const today=t.day
 let guard=0
 while(t.day===today&&guard++<200)t.tick(.2)
 const next=socialAct(t,reliefCmd(t))
 assert.equal(next.ok,true)
 assert.ok(s.trust>Math.min(100,trustBefore+12))
 assert.ok(t.food>=0)

 const full=new Tribe(763,'origins')
 reach(full,x=>x.society.dawn>=3)
 full.society.trust=100
 const fullCmd=reliefCmd(full)
 assert.equal(socialAct(full,fullCmd).ok,false)
 assert.equal(unavailable(full,fullCmd),'民心已满')
 console.log('PASS relief food rationing once per day for own clan')
}

// 8. 扩建住房：预付木材一次，只消耗实际工时
{
 const t=new Tribe(763,'origins')
 reach(t,x=>x.society.dawn>=3)
 const woodBefore=t.wood
 const started=t.govern({op:'hut'})
 assert.equal(started.ok,true)
 assert.equal(t.society.expansion.wood,4)
 assert.equal(t.society.expansion.work,4)
 assert.equal(t.society.expansion.beds,4)
 assert.equal(t.wood,woodBefore-4)
 assert.equal(t.society.expansion.done,0)
 assert.equal(unavailable(t,{op:'hut'}),'施工中')
 let total=0
 for(let i=0;i<2;i++){
  const unused=buildShelter(t,1)
  total+=1-unused
  assert.equal(t.wood,woodBefore-4)
  assert.ok(t.society.expansion)
 }
 assert.ok(Math.abs(t.society.expansion.done-total)<1e-9&&t.society.expansion.done<4)
 let steps=0
 while(t.society.expansion&&steps++<20){
  buildShelter(t,1)
  assert.equal(t.wood,woodBefore-4)
 }
 assert.equal(t.society.expansion,null)
 assert.equal(t.society.extraBeds,4)
 assert.equal(t.society.houses,1)
 assert.equal(t.society.housing,12)

 const poor=new Tribe(763,'origins')
 poor.wood=3
 assert.equal(poor.govern({op:'hut'}).ok,false)
 assert.equal(poor.society.expansion,null)
 assert.equal(poor.wood,3)

 const sim=new Tribe(763,'origins')
 reach(sim,x=>x.society.dawn>=3)
 const simWood=sim.wood
 assert.equal(sim.govern({op:'hut'}).ok,true)
 assert.equal(sim.wood,simWood-4)
 let n=0
 while(sim.society.expansion&&n++<400)sim.tick(.2)
 assert.equal(sim.society.expansion,null)
 assert.equal(sim.society.extraBeds,4)
 assert.equal(sim.society.houses,1)
 assert.equal(sim.society.housing,12)
 assert.ok(n>1,'housing must require actual work, not finish instantly')
 console.log('PASS housing prepaid wood once and requires actual labor')
}

// 9. 民心变化：饥饿下降、共食/赈济变化、上下限
{
 const t=new Tribe(763,'origins')
 const before=t.society.trust
 t.food=.05
 socializeDay(t)
 assert.ok(t.society.trust<before)
 assert.ok(t.society.trust>=0)

 const share=new Tribe(763,'origins')
 assert.equal(share.govern({op:'food',choice:'share'}).ok,true)
 assert.equal(share.society.foodRule,'share')
 assert.equal(share.govern({op:'food',choice:'share'}).ok,false)
 share.food=100
 const old=share.society.trust
 socializeDay(share)
 assert.ok(share.society.trust>=old)
 assert.equal(share.society.delta,share.society.trust-old)
 console.log('PASS own clan trust changes and bounds')
}

// 10. 社会操作参数校验与效果
{
 const t=new Tribe(763,'origins')
 assert.deepEqual(normalizeSocial({op:'food',choice:'lean'}),{op:'food',choice:'lean'})
 assert.equal(normalizeSocial({op:'food',choice:'lean',extra:1}),null)
 assert.deepEqual(normalizeSocial({op:'food',choice:'normal'}),{op:'food',choice:'normal'})
 assert.equal(normalizeSocial({op:'vote',id:1,choice:2}),null)
 assert.equal(normalizeSocial({op:'relief',id:3}),null)
 assert.equal(normalizeSocial({op:'relief',id:-1}),null)
 assert.deepEqual(normalizeSocial({op:'hut'}),{op:'hut'})
 assert.equal(normalizeSocial({op:'hut',id:0}),null)
 assert.equal(normalizeSocial({op:'observe'}),null)
 assert.equal(normalizeSocial({op:'rally'}),null)
 assert.equal(t.govern({op:'food',choice:'bad'}).ok,false)
 assert.equal(t.govern({op:'food',choice:'lean'}).ok,true)
 assert.equal(t.society.foodRule,'lean')
 assert.equal(t.govern({op:'food',choice:'normal'}).ok,true)
 assert.equal(t.society.foodRule,'normal')
 console.log('PASS social operations validation and food rules')
}

// 11. 无干预时代演进：自动到期表决，直到最高时代且不超过300天
{
 const t=new Tribe(763,'origins')
 let steps=0
 while(t.level<5&&t.day<=300){
  t.tick(.2)
  steps++
  if(t.food<0||t.people.length>480)assert.fail('invalid simulation state')
 }
 assert.equal(t.level,5,'should reach highest era automatically')
 assert.ok(t.day<=300,`highest era reached on day ${t.day} (>300)`)
 assert.equal(t.stageName,ERAS[5])
 assert.equal(t.society.chronicle.length,6)
 assert.equal(t.society.chronicle.at(-1).era,5)
 for(let i=0;i<5;i++)assert.ok([0,1].includes(t.society.settled[i]),`era ${i} settled by assembly`)
 assert.ok(t.people.length<=480)
 console.log('PASS unassisted evolution reached highest era on day',t.day,'in',steps,'ticks')
}

// 12. 含 vote 的 plan 存档与同步/异步重演（社会模式含敌神状态）
{
 const t=new Tribe(763,'origins'),study=createStudy(763,'origins')
 let warm=0
 while(!assembly(t)&&warm++<10000)tickFor(t,study,1)
 assert.ok(assembly(t),'custom should open at dawn=3')
 const m=assembly(t)
 const plan={goal:'稳定口粮与住处',days:[[40,20,30,10],[42,20,28,10],[38,22,30,10]],vote:{id:m.id,choice:1}}
 assert.equal(t.adopt(plan),true)
 assert.equal(t.society.settled[0],1)
 study.record(t,'plan',plan)
 tickFor(t,study,30)
 const relief=reliefCmd(t)
 assert.equal(t.govern(relief).ok,true)
 study.record(t,'society',relief)
 tickFor(t,study,20)

 const store=makeStorage()
 const saved=saveWorld(t,study,{storage:store,savedAt:'2026-12-23T01:00:00.000Z'})
 assert.equal(saved.ok,true)
 const raw=store.getItem('tide-planet.save.v1')
 const parsed=parseSave(raw)
 assert.equal(parsed.ok,true)
 const planEv=parsed.save.events.find(e=>e.type==='plan')
 assert.deepEqual(planEv.data.vote,{id:m.id,choice:1})
 const sync=replaySaveSync(parsed.save)
 assert.equal(sync.ok,true)
 assert.equal(sync.t.society.settled[0],1)
 assert.equal(sync.t.society.player,t.society.player)
 assert.equal(sync.t.society.trust,t.society.trust)
 assert.deepEqual(clone(sync.t.society.rivals),clone(t.society.rivals))
 assert.deepEqual(sync.t.snapshot(),t.snapshot())
 assert.equal(sync.study.steps,study.steps)
 const asyncRes=await replaySaveAsync(parsed.save,{batchSteps:20,yieldFn:async()=>{}})
 assert.equal(asyncRes.ok,true)
 assert.equal(asyncRes.t.day,t.day)
 assert.deepEqual(clone(asyncRes.t.society.rivals),clone(t.society.rivals))
 const loaded=await loadWorld({storage:store,yieldFn:async()=>{}})
 assert.equal(loaded.ok,true)
 assert.deepEqual(loaded.t.snapshot(),t.snapshot())
 assert.deepEqual(clone(loaded.t.society.rivals),clone(t.society.rivals))
 console.log('PASS plan with vote save and deterministic replay including rivals')
}

// 13. 旧默认存档（classic 模式）仍可读取与重演
{
 const t=new Tribe(763),study=createStudy(763)
 assert.equal(t.society,undefined)
 tickFor(t,study,60)
 const plan={goal:'旧档演练',days:[[35,25,30,10],[35,25,30,10],[35,25,30,10]]}
 assert.equal(t.adopt(plan),true)
 study.record(t,'plan',plan)
 tickFor(t,study,45)
 const store=makeStorage()
 const saved=saveWorld(t,study,{storage:store,savedAt:'2026-12-23T01:05:00.000Z'})
 assert.equal(saved.ok,true)
 const info=parseSave(store.getItem('tide-planet.save.v1'))
 assert.equal(info.ok,true)
 const sync=replaySaveSync(info.save)
 assert.equal(sync.ok,true)
 assert.equal(sync.t.society,undefined)
 assert.equal(sync.t.stageName,t.stageName)
 assert.deepEqual(sync.t.snapshot(),t.snapshot())
 const loaded=await loadWorld({storage:store,yieldFn:async()=>{}})
 assert.equal(loaded.ok,true)
 assert.equal(loaded.t.count,t.count)
 console.log('PASS old default classic save still loads and replays')
}

console.log('ALL SOCIETY TESTS PASSED')
