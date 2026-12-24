// 离线 Node ESM：灾变事件的严格校验、日结效果、短缺、存档回放（只改游戏数值）。
import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {issueAction,normalizeAction,startAction} from './actions.js'
import {normalizeEvent,eventDay} from './worldEvent.js'

const DT=1/30
const good={name:'灰雾病',days:3,effects:[{op:'slow',target:'work',level:2},{op:'demand',target:'water',level:1}]}
const clone=o=>JSON.parse(JSON.stringify(o))
const settle={goal:'settle',source:'world'}
const evt=(event=good)=>({goal:'event',source:'model',event})
const node=(t,id)=>t.field.nodes.find(n=>n.id===id)
const snap=t=>({
 day:t.day,time:t.time,food:t.food,wood:t.wood,
 water:t.knowledge?.water,drawn:t.knowledge?.drawn,drunk:t.knowledge?.drunk,
 spring:t.field.water,shortage:t.knowledge?.shortage,
 field:clone(t.field),
 nodes:t.field.nodes.map(n=>[n.id,n.stock]),nodeStock:Object.fromEntries(t.field.nodes.map(n=>[n.id,n.stock])),
 people:clone(t.people),society:clone(t.society),
 event:clone(t.knowledge.event),history:clone(t.knowledge.history),
 lastEnd:t.knowledge.lastEnd,eventCount:t.knowledge.eventCount
})
// 真实开场：新 Tribe+createStudy，建营须在首个 tick 内（未到日界），再可选发起事件；返回建营后的世界与研究记录
const world=(seed,setup,event)=>{
 const t=new Tribe(seed,'origins'),s=createStudy(seed,'origins')
 const r=issueAction(t,s,settle);assert.ok(r.ok,r.msg)
 assert.ok(t.knowledge,'camp seeded')
 t.tick(DT);s.step(t)
 setup?.(t)
 if(event){const r2=issueAction(t,s,evt(event));assert.ok(r2.ok,r2.msg)}
 return {t,s,start:snap(t)}
}
// 逐 tick 推进（1/30 秒）：每个 tick 都 t.tick(DT) 后 s.step(t)，eventDay 只在 study 的每日 tick 内运行
// 注意：study.step 必须紧跟 tick 记录（回放不调 study.step），故“tick→step”作为一个步进单位
const step1=(t,s)=>{t.tick(DT);s.step(t)}
const advance=(t,s,n)=>{const days=[];let last=t.day;for(let i=0;i<n*6/DT;i++){step1(t,s);if(t.day!==last){last=t.day;step1(t,s);assert.equal(t.day,last);days.push(snap(t))}}return days}
const prep=(w,f)=>{const setup=t=>{t.knowledge.water=w;t.food=f;for(const id of ['berries','wood']){const n=node(t,id);n.stock=n.max=50};t.field.water=90};return setup}
const val=(w,key,i)=>{const d=w.days[i];return d.nodeStock&&Object.hasOwn(d.nodeStock,key)?d.nodeStock[key]:d[key]}
const diffOf=(key)=>(a,b)=>a.days.map((d,i)=>val(a,key,i)-val(b,key,i))
const run=(seed,event,setup,n=6)=>{const w=world(seed,setup,event);w.days=advance(w.t,w.s,n);return w}

// 1. 严格校验：非法反例全部拒绝，合法边界通过，actions 层来源与键集严格
{
 assert.deepEqual(normalizeEvent(good),good)
 assert.deepEqual(normalizeEvent(clone(good)),good)
 // 仅禁止重复 op+target：同 op 不同 target 合法
 assert.deepEqual(normalizeEvent({name:'寒潮',days:2,effects:[{op:'loss',target:'spring',level:1},{op:'loss',target:'wood',level:1}]}),
  {name:'寒潮',days:2,effects:[{op:'loss',target:'spring',level:1},{op:'loss',target:'wood',level:1}]})
 const badEv=[
  ['null',null],['array',[]],['string','灰雾病'],
  ['extra field',{...good,extra:1}],['missing days',{name:good.name,effects:good.effects}],
  ['name 1 char',{...good,name:'雾'}],['name 11 chars',{...good,name:'一二三四五六七八九十甲'}],
  ['name latin',{...good,name:'ab雾病'}],['name space',{...good,name:'灰雾 病'}],['name number',{...good,name:123}],
  ['days 1',{...good,days:1}],['days 6',{...good,days:6}],['days float',{...good,days:3.5}],['days string',{...good,days:'3'}],['days bool',{...good,days:true}],
  ['effects empty',{...good,effects:[]}],['effects object',{...good,effects:{}}],
  ['effects 4',{...good,effects:[{op:'slow',target:'work',level:1},{op:'loss',target:'spring',level:1},{op:'loss',target:'wood',level:1},{op:'loss',target:'berries',level:1}]}],
  ['effect extra',{...good,effects:[{...good.effects[0],x:1}]}],
  ['effect missing',{...good,effects:[{op:'slow',target:'work'}]}],['effect level 0',{...good,effects:[{op:'slow',target:'work',level:0}]}],
  ['effect level 4',{...good,effects:[{op:'slow',target:'work',level:4}]}],['effect level bool',{...good,effects:[{op:'slow',target:'work',level:true}]}],
  ['effect level float',{...good,effects:[{op:'slow',target:'work',level:1.5}]}],
  ['op bad',{...good,effects:[{op:'gain',target:'work',level:1}]}],['target mismatch',{...good,effects:[{op:'loss',target:'water',level:1}]}],
  ['demand wood',{...good,effects:[{op:'demand',target:'wood',level:1}]}],['slow water',{...good,effects:[{op:'slow',target:'water',level:1}]}],
  ['proto op',{...good,effects:[{op:'toString',target:'work',level:1}]}],
  ['dup effect',{...good,effects:[{op:'demand',target:'water',level:1},{op:'demand',target:'water',level:1}]}],
  ['total level 6',{...good,effects:[{op:'slow',target:'work',level:3},{op:'slow',target:'travel',level:3}]}],
  ['total level 7',{...good,effects:[{op:'demand',target:'water',level:3},{op:'demand',target:'food',level:3},{op:'slow',target:'work',level:1}]}],
 ]
 for(const [name,ev] of badEv)assert.equal(normalizeEvent(ev),null,name)
 const okEv=[
  {name:'一二三四五六七八九十',days:5,effects:[{op:'slow',target:'work',level:3},{op:'slow',target:'travel',level:2}]},
  {name:'灰雾',days:2,effects:[{op:'demand',target:'water',level:3},{op:'demand',target:'food',level:2}]},
  {name:'甲乙丙',days:4,effects:[{op:'loss',target:'spring',level:1},{op:'loss',target:'berries',level:2},{op:'loss',target:'wood',level:2}]},
  {name:'灰雾漫谷',days:3,effects:[{op:'slow',target:'travel',level:1}]},
 ]
 for(const ev of okEv)assert.deepEqual(normalizeEvent(ev),ev,ev.name)
 assert.deepEqual(normalizeAction(evt()),evt())
 assert.deepEqual(normalizeAction({goal:'event',source:'local',event:good}),{goal:'event',source:'local',event:good})
 assert.deepEqual(normalizeAction(settle),settle)
 for(const [label,raw] of [
  ['player source',{goal:'event',source:'player',event:good}],['settlement source',{goal:'event',source:'settlement',event:good}],
  ['world source',{goal:'event',source:'world',event:good}],['no event',{goal:'event',source:'model'}],
  ['extra key',{goal:'event',source:'model',event:good,force:true}],['actor',{goal:'event',source:'model',event:good,actor:'A0'}],
  ['bad event',{goal:'event',source:'model',event:{...good,days:1}}],
  ['settle extra',{goal:'settle',source:'world',event:good}],['settle model',{goal:'settle',source:'model'}],['settle actor',{...settle,actor:'A0'}],
 ])assert.equal(normalizeAction(raw),null,label)
 // 非法事件不能进入世界或研究记录
 const {t,s}=world(763)
 for(const [name,ev] of badEv.slice(0,12)){const r=issueAction(t,s,evt(ev));assert.equal(r.ok,false,name);assert.equal(r.cmd,undefined,name);assert.equal(s.events.some(e=>e.type==='action'&&e.data.goal==='event'),false,name)}
 assert.equal(t.knowledge.event,null);assert.equal(t.knowledge.eventCount,0)
 assert.equal(s.events.filter(e=>e.type==='action').length,1,'only settle recorded, no illegal event');assert.equal(s.events[0].data.goal,'settle')
 console.log('PASS validation')
}

// 2. 世界层：未建营不能发起；按日生效、到期；同盘不重叠；同日不重复结算
{
 const t0=new Tribe(763,'origins')
 assert.equal(startAction(t0,{goal:'event',source:'local',event:good}).ok,false)
 seedCampCheck(t0)
 const {t,s}=world(763,t=>{t.knowledge.water=10},good)
 const e=t.knowledge.event
 assert.equal(e.start,t.day);assert.equal(e.end,t.day+3)
 assert.ok(Math.abs(e.work-(1-.15*2))<1e-9)
 assert.equal(startAction(t,{goal:'event',source:'local',event:{...good,name:'另一个'}}).ok,false,'no overlap')
 assert.equal(issueAction(t,createStudy(763,'origins'),evt()).ok,false,'no overlap')
 const d0=snap(t)
 // 同一天内逐 tick 推进（60 tick = 2 秒，未到日界）：日结不触发、不扣事件账
 const e0=clone(t.knowledge.event);for(const k of ['drawn','drunk','shortage','history','eventCount','lastEnd'])assert.deepEqual(t.knowledge[k],d0[k],'same day no charge: '+k)
 for(let i=0;i<60;i++){step1(t,s);assert.equal(t.day,d0.day);assert.equal(t.knowledge.event.daysApplied,e0.daysApplied,'same day no charge');assert.deepEqual(Object.keys(t.knowledge.event.loss),[],'no loss yet');assert.deepEqual(Object.keys(t.knowledge.event.consumed),[],'no demand yet')}
 const d1=advance(t,s,1)[0]
 assert.equal(d1.event.daysApplied,1);assert.ok(d1.drunk-d0.drunk>=1&&d1.drunk-d0.drunk<=2,"day-1 draw may include normal camp drinking")
 const after=advance(t,s,2)
 assert.equal(after[1].event,null,'expires after last day')
 assert.equal(after[1].history[0].name,'灰雾病')
 console.log('PASS world daily')
}
function seedCampCheck(t0){ // 无营地的世界不会凭空结算
 t0.tick(DT);assert.equal(t0.knowledge,undefined)
 console.log('PASS no camp')
}

// 3. 有储水 vs 无储水：demand 逐日扣储水，短缺 unmet 与产能 shortage，差异对照
{
 const E={name:'干风漫谷',days:3,effects:[{op:'demand',target:'water',level:2},{op:'demand',target:'food',level:1},{op:'slow',target:'work',level:1}]}
 const P=prep(20,100),N=prep(0,100)
 const cF=run(763,null,P),cN=run(763,null,N)
 const full=run(763,E,P),none=run(763,E,N)
 // 第 0 天（发起当天）无任何结算
 const strip0=s=>({...s,event:null,eventCount:0,lastEnd:0,shortage:0});assert.deepEqual(strip0(full.start),strip0(cF.start));assert.deepEqual(strip0(none.start),strip0(cN.start))
 assert.equal(full.start.event.start,full.start.event.end-3)
 // 有储水：每天扣 2，三天共 6，之后不再扣；control 无消耗（喝入含需求划拨与日常饮）
 const waterDiff=diffOf('drunk')
 assert.equal(waterDiff(full,cF).join(),'2,4,6,6,6,6')
 full.days.slice(0,2).forEach((d,i)=>{assert.equal(d.event.unmet.water,0);assert.equal(d.event.consumed.water,2*i+2)});assert.equal(full.days[2].history[0].unmet.water,0);assert.equal(full.days[2].history[0].consumed.water,6)
 // 有储水时无水的短缺；food 由 100 起的独立差异不计入 water 判定
 assert.equal(full.days[2].event,null);assert.equal(full.t.knowledge.event,null)
 assert.equal(full.t.knowledge.history.length,1)
 // 无储水：需求全部未满足，消耗/喝入为 0，储量不为负
 for(const d of none.days){assert.ok(d.water>=0&&d.water<=1,'no reserve beyond what the camp carries in');assert.ok(d.drunk>=0&&d.drunk<=d.water+1,'normal camp drinking only')}
 assert.equal(none.days[0].event.unmet.water,2);assert.ok(none.days[0].event.consumed.water<=1,'demand spends only what the camp drew in')
 assert.equal(none.days[1].event.unmet.water,4);assert.equal(none.days[2].history[0].unmet.water,6)
 assert.equal(none.t.knowledge.event,null);assert.ok(none.t.knowledge.drunk<=1)
 // 无储水组喝入始终不超过划入的 1 份；在 camp.ts 不自动取水时与 control 差为 0
 const ctrlDraw=diffOf('drunk')(none,cN)
 assert.ok(ctrlDraw.every(x=>Math.abs(x)<=1),'no drawing from empty reserve')
 assert.equal(ctrlDraw.filter(x=>x<0).length,0,'event never draws more than control')
 // 产能：短缺比有水组低（3 天食物需求 1 + 缺水 2 => 0.06*3=0.18，上限 0.2）
 for(let i=0;i<3;i++){
  assert.equal(full.days[i].shortage,1,'有足够的储水与口粮')
 }
 // 无储水时产能低于有储水（历史记录保留最后一天的 shortage）
 assert.equal(full.days[2].history[0].unmet.water,0,'有储水时水的需求被满足')
 assert.ok(full.days[1].shortage>none.days[1].shortage,'有水时产能不低于缺水')
 assert.equal(none.days[2].event,null);assert.equal(none.days[2].shortage,none.days[1].shortage,'到期晨仍结算最后一天')
 assert.equal(none.days[3].shortage,1,'到期之后恢复')
 assert.equal(full.days[2].shortage,1)
 // 部分储水：只扣可用部分，剩余记为未满足
 const part=run(763,E,prep(1,100),1)
 assert.equal(part.days[0].water,0);assert.equal(part.days[0].drunk,1)
 assert.equal(part.days[0].event.consumed.water,1);assert.equal(part.days[0].event.unmet.water,1)
 assert.equal(part.days[0].shortage,.94)
 // 对照：仅 demand water 时，有/无储水完全相同地只有在事件组中被扣
 const W={name:'灰雾病',days:3,effects:[{op:'demand',target:'water',level:3}]}
 const wA=run(763,W,prep(10,100)),wB=run(763,null,prep(10,100))
 // 仅 water 需求：event 组喝入（需求划拨 + 日常饮）高于对照，储水逐日被扣不为负
 const wd=diffOf('drunk')(wA,wB)
 assert.ok(wd.slice(0,4).every(x=>x>0),'水需求逐日扣储水')
 assert.equal(wA.days[2].event,null);assert.equal(wA.days[2].history[0].consumed.water,8,'3+3+2，第三日只剩 2');assert.equal(wA.days[2].history[0].unmet.water,1,'第三日缺口 1')
 assert.equal(wA.days[3].history.length,1);assert.equal(wA.days[4].history.length,1)
 assert.equal(wA.days[4].history[0].consumed.water,8,'到期后不再多扣')
  assert.deepEqual(wd.slice(0,5),[3,6,7,6,5],'水需求逐日扣储水，到期后只剩日常饮')
 assert.ok(wd[0]>0&&wd[4]>0)
 console.log('PASS shortage full/partial/none')
}

// 4. 实际库存：loss 三类逐日扣现场库存（泉/野莓/倒木），不扣营地储水；与 control 差
{
 const L={name:'寒潮侵林',days:2,effects:[{op:'loss',target:'spring',level:2},{op:'loss',target:'berries',level:2},{op:'loss',target:'wood',level:1}]}
 const setup=prep(10,100)
 const a=run(763,null,setup),b=run(763,L,setup)
 const springDiff=a.days.map((d,i)=>a.days[i].spring-b.days[i].spring)
 assert.deepEqual(springDiff,[12,24,24,24,24,24])
 const dB=diffOf('berries'),dW=diffOf('wood')
  // 事件组确实从两类现场库存扣减：逐日 loss 账本与累计值精确可核（total level −1 时每级 1）
 assert.deepEqual(b.days[0].event.loss,{spring:12,berries:2,wood:1})
 assert.deepEqual(b.days[1].history[0].loss,{spring:24,berries:4,wood:2})
 assert.equal(b.days[1].event,null);assert.equal(b.days[0].event.daysApplied,1);assert.equal(b.days[0].event.end,b.start.event.end);assert.equal(b.days[0].event.start,b.start.event.start)
 assert.equal(b.days[1].history[0].daysApplied,2);assert.equal(b.days[1].history[0].end,b.start.event.start+2)
 // 现场库存期末低于控制组（期间有正常再生/采集波动，只做方向断言）
 assert.ok(b.days[1].nodeStock.berries<a.days[1].nodeStock.berries,'berries end lower than control')
 assert.ok(b.days[1].spring<a.days[1].spring,'spring end lower than control')
 assert.ok(dB(a,b)[0]>0&&dB(a,b)[1]>0&&dW(a,b)[0]>0&&dW(a,b)[1]>0,'loss 使现场库存低于对照')
 assert.equal(b.t.knowledge.event,null);assert.equal(b.t.knowledge.history.length,1)
 assert.equal(b.t.knowledge.history[0].end,b.start.event.end);assert.equal(b.t.knowledge.history[0].daysApplied,2)
 // loss 不影响储水消耗，也不降营地储水
 assert.equal(diffOf('water')(a,b).join(),'0,0,0,0,0,0','reserve untouched by loss')
 assert.equal(diffOf('drawn')(a,b).join(),'0,0,0,0,0,0')
 console.log('PASS loss diff')
}

// All mutations in a replay test must have a recorded origin. Inventory
// injected by the unit-test fixtures above deliberately has no such event.
for(const day of [2,3]){
 const w=world(763,null,good)
 for(let i=1;i<180*day;i++)step1(w.t,w.s)
 assert.equal(w.t.knowledge.event?.daysApplied??w.t.knowledge.history[0].daysApplied,day)
 assert.equal(w.s.events.filter(e=>e.type==='action').length,2)
 const save=buildSave(w.t,w.s)
 assert.ok(save.ok,save.message)
 assert.ok(w.s.replay(w.t).ok)
 const copies=[0,1].map(()=>replaySaveSync(JSON.parse(save.json)))
 for(const r of copies){
  assert.ok(r.ok,r.message)
  assert.deepEqual(snap(r.t),snap(w.t))
 }
 for(let i=0;i<720;i++){
  step1(w.t,w.s)
  for(const r of copies)step1(r.t,r.study)
 }
 for(const r of copies){
  assert.deepEqual(snap(r.t),snap(w.t))
  assert.equal(r.t.knowledge.event,null)
  assert.equal(r.t.knowledge.history.length,1)
  assert.equal(r.t.knowledge.history[0].daysApplied,3)
 }
}
console.log('PASS event save, replay and expiry')
