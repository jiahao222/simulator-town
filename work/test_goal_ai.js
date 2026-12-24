import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {createNpcDirector,GOAL_GAP} from './npcDirector.js'
import {normalizeAction} from './actions.js'
import {npcId} from './npcIntent.js'

const DT=1/30
const wait=()=>new Promise(r=>setTimeout(r,10))
const acts=study=>study.events.filter(e=>e.type==='action').map(e=>e.data)
// 一倍速 origins：真实 Tribe + study，只注入模拟网络与时钟
function fixture(seed){
 const t=new Tribe(seed,'origins'),study=createStudy(seed,'origins'),h={t,study,calls:[],now:1000}
 for(const p of t.people)p.clan=t.society.player
 assert.ok(t.field&&t.society&&t.wild,seed+' 须为真实 origins 场景')
 t.tick(DT);study.step(t)
 h.send=async(url,init)=>{const body=JSON.parse(init.body),call={url,init,body};h.calls.push(call);return h.reply(body,call)}
 h.director=createNpcDirector(t,study,{enabled:true,send:h.send,now:()=>h.now,random:()=>0})
 h.advance=ms=>{h.now+=ms}
 // 等模拟网络响应落地，再 tick 结算或发出下一份
 h.settle=async()=>{await wait();h.director.tick()}
 h.fire=()=>{h.advance(GOAL_GAP);h.director.tick();return h.calls.length}
 return h
}
// 找首个能发起聚落议案的 origins 种子（首日林地资源有限）
let h=null
for(let s=1;s<400&&!h;s++){const f=fixture(s);f.director.tick();if(f.calls.length){f.director.configure(false);h=f}}
assert.ok(h,'未找到可发起议案的 origins 种子')

// 1. 首次聚落议案无名单、45s 限频、wait 空操作
{
 assert.equal(h.director.configure(true),true)
 const {url,init,body}=h.calls[0];assert.equal(url,'/npc');assert.equal(init.method,'POST');assert.equal(h.calls.length,1)
 assert.equal(body.scope,'settlement');assert.ok(Array.isArray(body.options)&&body.options.length>0)
 assert.deepEqual(body.actors,[],'聚落议案不得携带名单');assert.equal('goal' in body,false)
 h.advance(GOAL_GAP-1);h.director.tick();assert.equal(h.calls.length,1,'未满45秒不得发送')
 await h.settle();assert.equal(h.calls.length,1,'在途时不得并发发送')
 h.advance(1);h.reply=()=>({ok:true,json:async()=>({goal:'wait'})});h.director.tick();assert.equal(h.calls.length,2)
 await h.settle();assert.equal(acts(h.study).length,0,'wait 不得产生 action');assert.equal(h.t.errands,undefined)
 assert.equal(h.director.status.started,0);assert.equal(h.director.status.settlements,1);assert.ok(h.director.status.note.includes('保留'))
 h.director.tick();assert.equal(h.calls.length,2,'响应后同一窗口不得再发');console.log('PASS 首次聚落无名单/45s限频/wait')
}
// 2. 接受议案：存档与回放一致，行动与 study 事件一致
{
 const goal=h.calls[0].body.options[0],h2=fixture(h.study.seed)
 h2.reply=()=>({ok:true,json:async()=>({goal})});h2.director.tick();await h2.settle()
 assert.deepEqual(acts(h2.study),[{goal,source:'settlement'}]);assert.equal(h2.director.status.started,1)
 const q=h2.t.errands.active[0];assert.equal(q.source,'settlement');assert.equal(q.goal,goal);assert.equal(typeof q.actor,'string')
 for(let i=1;i<=500;i++){h2.t.tick(DT);h2.study.step(h2.t)}
 assert.equal(h2.t.errands.finished,1,'一倍速下行动应完成');assert.equal(h2.t.errands.history[0].result,'done');assert.equal(q.steps.length-1,q.index)
 const saved=buildSave(h2.t,h2.study);assert.ok(saved.ok,saved.message);const back=replaySaveSync(JSON.parse(saved.json))
 assert.ok(back.ok,back.message);assert.deepEqual(back.t.errands,h2.t.errands);assert.deepEqual(back.t.people.map(npcId),h2.t.people.map(npcId))
 assert.deepEqual(acts(back.study),acts(h2.study));console.log('PASS 接受议案/存档回放一致')
}
// 3. 个人议案：每次仅随机一名族人，响应后 45s 才可再发
{
 const h2=fixture(h.study.seed);h2.reply=()=>({ok:true,json:async()=>({goal:'wait'})});h2.director.tick();await h2.settle()
 assert.equal(h2.director.status.settlements,1);let seen=0
 for(let i=1;i<=8;i++){h2.advance(GOAL_GAP-1);const n0=h2.calls.length;h2.director.tick();assert.equal(h2.calls.length,n0,'未满45秒不得再发: 第'+i+'次')
  const n=h2.fire(),b=h2.calls.at(-1).body
  if(b.scope!=='person'){assert.equal(b.scope,'settlement','无个人议案时只退回聚落议案');assert.deepEqual(b.actors,[]);await h2.settle();continue}
  assert.equal(b.actors.length,1,'个人议案每次仅随机一人');seen++
  assert.ok(h2.t.people.some(p=>npcId(p)===b.actors[0].id&&p.clan===h2.t.society.player));assert.ok(b.options.length>0)
  assert.equal(h2.director.status.personal,seen-1);h2.reply=()=>({ok:true,json:async()=>({goal:b.options.includes('pouch')?'pouch':'wait'})})
  h2.director.tick();assert.equal(h2.calls.length,n,'在途不得并发');await h2.settle();assert.equal(h2.director.status.personal,seen)}
 assert.ok(seen>=1,'应至少发出一份个人议案');assert.equal(h2.director.status.personal+h2.director.status.settlements,h2.calls.length);console.log('PASS 个人每次随机一人',seen)
}
// 4. 超过旧的 48 次限制后仍然能继续
{
 const h2=fixture(h.study.seed);h2.reply=()=>({ok:true,json:async()=>({goal:'wait'})})
 for(let i=0;i<53;i++){h2.fire();assert.equal(h2.director.status.used,i+1,'第'+(i+1)+'次');await h2.settle()}
 assert.equal(h2.calls.length,53);assert.equal(h2.fire(),54);await h2.settle()
 console.log('PASS 连续 54 次请求')
}
// 5. 玩家在途改派 / 材料变少：旧回复不得落地
{
 const g=h.calls[0].body.options[0],h2=fixture(h.study.seed);let rel
 h2.reply=()=>new Promise(r=>{rel=()=>r({ok:true,json:async()=>({goal:g})})})
 h2.director.tick();const r=h2.t.people.find(p=>h2.t.sanctum.smith!==p.i);h2.t.people.forEach(p=>{if(p!==r)p.clan=-1})
 h2.t.beforeNpcOrder([r]);rel();await h2.settle()
 assert.equal(acts(h2.study).length,0,'玩家改派后不得启动议案');assert.equal(h2.director.status.started,0);assert.equal(h2.t.errands,undefined)
 const h3=fixture(h.study.seed);h3.reply=()=>new Promise(r2=>{rel=()=>r2({ok:true,json:async()=>({goal:g})})})
 h3.director.tick();for(const n of h3.t.field.nodes)n.stock=0;rel();await h3.settle()
 assert.equal(acts(h3.study).length,0,'材料变少不得启动议案');assert.equal(h3.director.status.started,0);assert.equal(h3.t.errands,undefined)
 console.log('PASS 在途改派/材料变少')
}
// 6. 非白名单 goal 与多余参数拒绝
{
 for(const bad of [{goal:'wait'},{goal:'build'},{goal:'toString'},{goal:'basket',x:1},{goal:1},[],'basket',null,{},{goal:'basket',actor:'A0'},['basket']]){
  const h2=fixture(h.study.seed);h2.reply=()=>({ok:true,json:async()=>bad});h2.director.tick();await h2.settle()
  assert.equal(h2.director.status.started,0,'非法回复不得启动: '+JSON.stringify(bad));assert.equal(acts(h2.study).length,0)
  if(bad&&bad.actor)assert.equal(h2.study.events.length,0,'含多余参数的 action 不得入档: '+JSON.stringify(bad))
 }
 for(const c of [{goal:'wait',source:'settlement'},{goal:'__proto__',source:'settlement'},{goal:'basket',source:'city'},{goal:'basket',source:'settlement',x:1},{goal:'basket',source:'person'}])
  assert.equal(normalizeAction(c),null,JSON.stringify(c))
 assert.deepEqual(normalizeAction({goal:'basket',source:'settlement'}),{goal:'basket',source:'settlement'})
 console.log('PASS 非白名单goal/多余参数')
}
console.log('ALL GOAL AI TESTS PASSED')
