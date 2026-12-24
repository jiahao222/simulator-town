import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {normalizeDesign,evaluateDesign,canCarry} from './affordance.js'
import {bestTool,getTool,recipeFor} from './discovery.js'
import {normalizeAction,planAction,issueAction,issueNeed,extraLoad} from './actions.js'

const DT=1/30
// origins 开局：先建营初始化，再进入任何模拟。
const fresh=()=>{
 const t=new Tribe(763,'origins'),s=createStudy(763,'origins')
 assert.equal(t.time,0);assert.equal(t.knowledge,undefined);assert.equal(t.errands,undefined)
 const r=issueAction(t,s,{goal:'settle',source:'world'})
 assert.ok(r.ok,r.msg);assert.ok(t.knowledge&&t.field.stores.reed&&t.field.water>0)
 assert.equal(s.events.length,1);assert.deepEqual(s.events[0].data,{goal:'settle',source:'world'})
 for(let i=0;i<3;i++){t.tick(DT);s.step(t)}
 return {t,s}
}
const nodeOf=(t,id)=>t.field.stores[id]??t.field.nodes.find(n=>n.id===id)
const tickWhile=(t,s,cond,max=4000)=>{let i=0;for(;i<max&&cond();i++){t.tick(DT);s&&s.step(t)}return i}
const snap=t=>({
 errands:JSON.parse(JSON.stringify(t.errands??null)),knowledge:JSON.parse(JSON.stringify(t.knowledge)),
 stores:Object.fromEntries(Object.entries(t.field.stores).map(([k,v])=>[k,v.stock??null])),
 nodes:t.field.nodes.map(n=>[n.id,n.stock]),water:t.field.water,delivered:{...t.field.delivered},
 people:t.people.map(p=>({x:p.x,y:p.y,carry:p.carry,walk:p.walk,errand:p.errand,skills:p.skills}))
})

// 1. 图纸契约：严格六字段，物性只由材料与结构推导，不采信声明
const CONTRACT={name:'桦皮水筒',material:'bark',profile:[5,8,4,10],handle:'strap',seal:'resin',tags:['容器','便携','防漏']}
{
 assert.deepEqual(normalizeDesign(CONTRACT),CONTRACT)
 const ev=evaluateDesign(CONTRACT)
 assert.deepEqual(ev.tags,['容器','便携','防漏'])
 assert.equal(canCarry(ev.tags,'water'),true);assert.equal(canCarry(ev.tags,'berries'),true)
 assert.equal(ev.capacity,1)
 const bad=[
  {...CONTRACT,extra:1},
  (()=>{const {tags,...r}=CONTRACT;return r})(),
  {...CONTRACT,name:'桦'},{...CONTRACT,name:'桦皮水筒二三四五六七八九十一'},{...CONTRACT,name:'bark筒'},{...CONTRACT,name:'桦皮 水筒'},
  {...CONTRACT,material:'stone'},{...CONTRACT,profile:[5,8,4,10.5]},{...CONTRACT,profile:[2,8,4,10]},{...CONTRACT,profile:[5,13,4,10]},{...CONTRACT,profile:[5,8,4,17]},{...CONTRACT,profile:[5,8,4]},
  {...CONTRACT,handle:'rope'},{...CONTRACT,seal:'wax'},{...CONTRACT,tags:['容器']},{...CONTRACT,tags:['容器','容器']},{...CONTRACT,tags:['一','二','三','四','五','六','七']},
  {...CONTRACT,tags:['容器','便携','防漏','容器']},{...CONTRACT,tags:['容器','一二三四五六七']},{...CONTRACT,tags:['容器','']},null,[],'x',
 ]
 for(const d of bad)assert.equal(normalizeDesign(d),null,JSON.stringify(d))
 // 防漏/便携/宽口/透气实证
 const facts=d=>evaluateDesign(normalizeDesign(d))
 const reedOpen={...CONTRACT,name:'苇编筐',material:'reed',seal:'open',tags:['容器','防漏']}
 let f=facts(reedOpen)
 assert.deepEqual(f.rejected,['防漏']);assert.ok(!f.tags.includes('防漏')&&f.tags.includes('透气'))
 assert.equal(canCarry(f.tags,'water'),false);assert.equal(canCarry(f.tags,'berries'),true)
 for(const [material,seal,ok] of [['wood','open',true],['bark','resin',true],['hide','stitch',true],['hide','open',false],['bark','stitch',false],['reed','resin',true],['reed','stitch',false]]){
  assert.equal(facts({...CONTRACT,material,seal}).tags.includes('防漏'),ok,material+'/'+seal)
 }
 // 便携：有提梁/背带或腹宽≤6；手捧宽腹不便携
 for(const [handle,belly,ok] of [['loop',12,true],['strap',12,true],['none',6,true],['none',7,false]]){
  const t=facts({...CONTRACT,handle,profile:[5,belly,4,10],material:'bark',seal:'resin'})
  assert.equal(t.tags.includes('便携'),ok,handle+'/'+belly)
  assert.equal(canCarry(t.tags,'berries'),ok)
 }
 // 宽口：口宽≥7，宽口才可运枯枝
 assert.equal(facts(CONTRACT).tags.includes('宽口'),false)
 assert.equal(canCarry(facts({...CONTRACT,profile:[5,8,7,10]}).tags,'wood'),true)
 // 自创功能标签无附加效果，不赋予能力
 f=facts({...CONTRACT,name:'苇编花篮',material:'reed',seal:'open',handle:'none',profile:[5,4,4,10],tags:['容器','便携','防漏','神奇']})
 assert.ok(!f.tags.includes('防漏'));assert.equal(canCarry(f.tags,'water'),false,'自创词不赋能力')
 assert.ok(f.tags.includes('便携'),'结构推导自动补全')
 console.log('PASS design contract')
}

// 2. 开局取水：issueNeed(water) 本地出图纸，真实制作防漏容器后运水，实际扣料并记录使用
{
 const {t,s}=fresh()
 const water0=t.field.water,barkWood0=nodeOf(t,'wood').stock
 const r=issueNeed(t,s,'water')
 assert.ok(r.ok,r.msg);assert.equal(r.cmd.goal,'invent');assert.equal(r.cmd.target,'water');assert.equal(r.cmd.origin,'local')
 const design=r.cmd.design;assert.ok(normalizeDesign(design));assert.equal(design.material,'bark');assert.equal(design.seal,'resin')
 const plan=recipeFor(design);assert.equal(plan.input.wood,design.seal==='resin'?3:2);assert.deepEqual(Object.keys(plan.input),['wood'])
 const p=r.p
 tickWhile(t,s,()=>!p.errand?.pack.wood,2000)
 assert.equal(nodeOf(t,'wood').stock,barkWood0-plan.input.wood,'制作真实扣除枯枝')
 assert.equal(issueNeed(t,s,'water').ok,false,'进行中不得重复')
 assert.equal(p.errand.goal,'invent')
 let local=p.errand
 tickWhile(t,s,()=>p.errand===local&&p.errand,4000)
 local=p.errand;assert.ok(local,'交付后自动接续取水');assert.equal(local.goal,'water');assert.equal(local.source,'local');assert.equal(local.toolId,1)
 tickWhile(t,s,()=>p.errand,4000)
 const rec=t.knowledge.records[0],fin=t.errands.history.find(h=>h.goal==='invent')
 assert.equal(fin.result,'done');assert.ok(fin.msg.includes(design.name)&&fin.msg.includes('已制成'),fin.msg)
 assert.equal(rec.design.name,design.name);assert.ok(rec.targets.includes('water'));assert.deepEqual(rec.materials,plan.input)
 assert.ok(rec.targets.includes('berries'));assert.equal(getTool(t,1),rec)
 assert.ok(rec.use.water>0)
 assert.equal(t.knowledge.water,rec.capacity);assert.equal(t.knowledge.drawn,rec.capacity)
 assert.ok(t.field.water<water0,'泉水实际扣除')
 assert.equal(t.errands.history[0].msg,'送回清水 × '+rec.capacity)
 assert.ok(s.events.some(e=>e.type==='action'&&e.data.goal==='invent'))
 console.log('PASS issueNeed water: craft',rec.name,rec.capacity,'water')
}

// 3. 明确扣料：制作与取水各自的库存/泉水变化
{
 const {t,s}=fresh()
 const r=issueAction(t,s,{goal:'invent',source:'player',origin:'local',cause:'player',target:'water',design:CONTRACT})
 assert.ok(r.ok,r.msg);const p=r.p
 const w0=nodeOf(t,'wood').stock
 tickWhile(t,s,()=>!p.errand?.pack.wood)
 assert.equal(nodeOf(t,'wood').stock,w0-3,'桦皮+树脂封缝共取3份枯枝');assert.equal(p.errand.cargo,'wood')
 assert.equal(t.knowledge.records.length,0)
 const first=p.errand
 tickWhile(t,s,()=>p.errand===first)
 assert.equal(t.errands.items.length,0);assert.equal(t.knowledge.records.length,1);assert.equal(t.knowledge.water,0)
 const rec=t.knowledge.records[0];assert.equal(rec.target,'water');assert.deepEqual(rec.tags,['容器','便携','防漏']);assert.equal(rec.use.water??0,0)
 // 交付后自动接续取水：灌注即扣泉，途中被打断则归还所取之水
 let wq=null
 tickWhile(t,s,()=>!(wq=p.errand?.goal==='water'?p.errand:null),4000)
 assert.ok(wq,'交付后自动取水');assert.equal(wq.source,'local');assert.equal(wq.toolId,1);assert.equal(wq.pack?.wood??wq.pack?.reed,undefined)
 const water0=t.field.water
 tickWhile(t,s,()=>wq.water===undefined&&p.errand===wq,4000)
 assert.equal(wq.water,1);assert.equal(t.field.water,water0-1,'灌注扣除泉水')
 t.direct(new Set([p.i]),1)
 assert.equal(p.errand,undefined);assert.equal(t.field.water,water0,'中断归还泉水')
 assert.equal(t.errands.history[0].result,'cancel');assert.equal(t.knowledge.water,0);assert.equal(rec.use.water??0,0)
 console.log('PASS deduct and interruption')
}

// 4. 虚报防漏的苇筐：声明防漏但结构透气，不能运水，只能改为装莓并真实使用
{
 const {t,s}=fresh()
 const lie={name:'苇编筐',material:'reed',profile:[5,7,8,10],handle:'strap',seal:'open',tags:['容器','便携','防漏']}
 assert.equal(normalizeDesign(lie).seal,'open')
 assert.deepEqual(evaluateDesign(lie).rejected,['防漏'])
 const r=issueAction(t,s,{goal:'invent',source:'player',origin:'local',cause:'player',target:'water',design:lie})
 assert.ok(r.ok,r.msg);const p=r.p
 // 2 份芦苇，无人偷取时实扣
 const reed0=nodeOf(t,'reed').stock,wood0=nodeOf(t,'wood').stock
 tickWhile(t,s,()=>p.errand,4000)
 const h=t.errands.history[0]
 assert.equal(h.result,'done');assert.ok(h.msg.includes('试作未达预期'),h.msg)
 assert.ok(recipeFor(normalizeDesign(lie)).input.reed>=2);assert.deepEqual(t.knowledge.records[0].materials,recipeFor(normalizeDesign(lie)).input)
 assert.ok(t.knowledge.records[0].materials.reed>=2)
 assert.ok(nodeOf(t,'wood').stock>=wood0,'苇筐只用芦苇，枯枝未因制作减少')
 const rec=getTool(t,1)
 assert.equal(rec.target,'water');assert.ok(!rec.targets.includes('water'));assert.ok(rec.tags.includes('透气')&&!rec.tags.includes('防漏')&&rec.tags.includes('宽口'))
 assert.equal(bestTool(t,'water'),null)
 assert.ok(!t.knowledge.records[0].use.water)
 assert.equal(bestTool(t,'water'),null,'虚假防漏不入运水候选')
 console.log('PASS false leakproof reed basket fails water')
}

// 5. 苇筐改作装莓：真实取得使用日志（reuse 笔记 + use.berries）
{
 const {t,s}=fresh()
 const {t:tc}=fresh() // 对照：同地貌，未制作苇筐
 const notch={name:'苇编莓筐',material:'reed',profile:[5,7,8,10],handle:'strap',seal:'open',tags:['容器','便携']}
 const r=issueAction(t,s,{goal:'invent',source:'player',origin:'local',cause:'player',target:'water',design:notch})
 assert.ok(r.ok,r.msg)
 tickWhile(t,s,()=>r.p.errand,4000)
 const rec=t.knowledge.records[0]
 assert.deepEqual(rec.targets,['berries','herbs','wood']);assert.equal(rec.target,'water')
 // 对照无此器：采集需容器，无记录
 // 对照无此器：采集需容器，无记录
 assert.equal(extraLoad(t,'berries'),2,'容器可用于采集扩容')
 const a=issueAction(t,s,{goal:'forage',source:'player'})
 assert.ok(a.ok,a.msg);assert.equal(a.p.errand.toolId,1)
 const del0=t.field.delivered.berries
 tickWhile(t,s,()=>a.p.errand,4000)
 assert.equal(a.p.errand,undefined);assert.equal(t.errands.history.find(h=>h.goal==='forage'&&h.source==='player').result,'done')
 assert.ok(rec.use.berries>0,'空筐用于采集后真实记账');assert.equal(rec.use.berries,t.field.delivered.berries-del0)
 const note=t.knowledge.notes.find(n=>n.type==='reuse'&&n.id===1)
 assert.ok(note,JSON.stringify(t.knowledge.notes.slice(0,3)));assert.equal(note.target,'berries');assert.equal(note.day,t.day)
 assert.ok(t.logs.some(l=>l.msg.includes(notch.name)&&l.msg.includes('现在也用来携带野莓')))
 // 对照：同种子同地貌、未制作此器，仅跑同样时长
 const envT=t.knowledge.env,tc0=new Tribe(763,'origins')
 assert.equal(issueAction(tc0,null,{goal:'settle',source:'world'}).ok,true,'对照建营')
 tickWhile(tc0,null,()=>tc0.time<t.time)
 assert.equal(extraLoad(tc0,'berries'),0)
 assert.equal(tc0.knowledge.env.label,envT.label,'对照同地貌')
 assert.equal(tc0.knowledge.records.length,0);assert.equal(tc0.logs.some(l=>l.msg.includes('现在也用来携带')),false)
 assert.equal(extraLoad(tc0,'berries'),0);assert.equal(issueNeed(tc0,null,'water').ok,true)
 // 装莓后仍不能取水
 assert.equal(planAction(t,{goal:'water',source:'player'}).ok,false)
 assert.ok(planAction(t,{goal:'water',source:'player'}).msg.includes('防漏'))
 assert.equal(bestTool(t,'water'),null)
 console.log('PASS reuse as berry carrier with log')
}

// 6. 命令校验：issueAction 只接受合法命令，非法不入日志
{
 const {t,s}=fresh()
 const n=s.events.length
 for(const c of [null,{},[],{goal:'water'},{goal:'water',source:'world'},{goal:'water',source:'city'},{goal:'__proto__',source:'player'},{goal:'water',source:'player',x:1},
  {goal:'water',source:'settlement',actor:'A0'},{goal:'water',source:'person'},{goal:'water',source:'person',actor:'x1'},
  {goal:'invent',source:'player',target:'water',origin:'local',cause:'player'}])
  assert.equal(normalizeAction(c),null,JSON.stringify(c))
 assert.equal(issueAction(t,s,{goal:'basket',source:'world'}).ok,false)
 assert.equal(s.events.length,n)
 // study.record 同样拒绝非法动作
 for(const bad of [{goal:'water',source:'person',actor:'A1',x:1},{goal:'water',source:'basket'},null])assert.equal(s.record(t,'action',bad),false)
 assert.equal(s.events.length,n)
 const ok=issueAction(t,s,{goal:'forage',source:'settlement'})
 assert.ok(ok.ok,ok.msg);assert.deepEqual(s.events.at(-1).data,{goal:'forage',source:'settlement'})
 assert.equal(s.events.length,n+1)
 // 材料不足即拒绝且不改状态
 const {t:t2,s:s2}=fresh();nodeOf(t2,'hide').stock=0
 const pity=issueAction(t2,s2,{goal:'pouch',source:'player'})
 assert.equal(pity.ok,false);assert.ok(pity.msg.includes('还缺 1'),pity.msg)
 assert.equal(t2.errands,undefined);assert.equal(s2.events.filter(e=>e.type==='action'&&e.data.goal==='pouch').length,0)
 console.log('PASS command validation')
}

// 7. 存档读回与 study.replay 一致；对照同地貌
{
 const {t,s}=fresh()
 const r=issueNeed(t,s,'water')
 assert.ok(r.ok,r.msg)
 tickWhile(t,s,()=>r.p.errand?.pack.wood===undefined,1200)
 assert.ok(r.p.errand.pack.wood>0,'途中携料存档')
 const saved=buildSave(t,s,{savedAt:'2026-01-01T00:00:00.000Z'})
 assert.ok(saved.ok,saved.message)
 const back=replaySaveSync(JSON.parse(saved.json))
 assert.ok(back.ok,back.message)
 assert.deepEqual(snap(back.t),snap(t));assert.deepEqual(back.t.errands,t.errands)
 assert.deepEqual(back.t.knowledge.records,t.knowledge.records)
 assert.equal(back.t.knowledge.env.label,t.knowledge.env.label)
 assert.equal(s.control.knowledge.env.label,t.knowledge.env.label,'对照同地貌')
 // 继续跑完制作+取水
 tickWhile(t,s,()=>t.knowledge.water===0,9000)
 assert.ok(t.knowledge.water>0&&t.knowledge.drawn>0)
 assert.ok(t.knowledge.records[0].use.water>0)
 assert.equal(t.errands.active.length,0)
 const saved2=buildSave(t,s,{savedAt:'2026-01-02T00:00:00.000Z'})
 assert.ok(saved2.ok,saved2.message)
 const back2=replaySaveSync(JSON.parse(saved2.json))
 assert.ok(back2.ok,back2.message)
 assert.deepEqual(snap(back2.t),snap(t))
 assert.deepEqual(back2.t.knowledge.records[0].use,t.knowledge.records[0].use)
 // study.replay：干预与对照在各自 Tribe 上一致
 const rep=s.replay(t)
 assert.equal(rep.ok,true,JSON.stringify(rep));assert.equal(rep.steps,s.steps)
 assert.equal(rep.day,t.day)
 console.log('PASS save/replay',rep)
}
