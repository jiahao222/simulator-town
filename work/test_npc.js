import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'
import {NPC_BATCH,MOTIVES,canOffer,npcId,availableForNpc,normalizeNpc,applyNpc,matchVolunteers,npcLabel} from './npcIntent.js'

const DT=1/30
const stepTo=(t,study,n)=>{while(n--){t.tick(DT);study.step(t)}}
const counts=t=>{const c=[0,0,0,0,0];for(const p of t.people)c[p.job]++;return c}
const idOf=p=>npcId(p)
const okIntent=(t,c)=>{const p=t.people.find(x=>availableForNpc(x,t.time));assert.ok(p);return {p,data:{choices:[{id:idOf(p),job:-1,why:c}]}}}

// 1 校验与非法输入
{
 const one={id:'P1',job:0,why:'food'}
 assert.deepEqual(normalizeNpc({choices:[one]}),{choices:[one]})
 assert.ok(MOTIVES.food&&NPC_BATCH===12)
 const many=Array.from({length:13},(_,i)=>({id:'P'+i,job:0,why:'food'}))
 const bad=[null,{},[],{choices:[]},{choices:one},{choices:[one],extra:1},{choices:many},{choices:[{id:'X1',job:0,why:'food'}]},
  {choices:[{id:'P',job:0,why:'food'}]},{choices:[{id:'P12345678901',job:0,why:'food'}]},{choices:[one,one]},{choices:[{id:'P1',job:4,why:'food'}]},
  {choices:[{id:'P1',job:-2,why:'food'}]},{choices:[{id:'P1',job:1.5,why:'food'}]},{choices:[{id:'P1',job:0,why:'nope'}]},
  {choices:[{id:'P1',job:0,why:'food',x:1}]},{choices:[{id:'P1',job:0}]}]
 for(const b of bad)assert.equal(normalizeNpc(b),null,'非法意向应拒绝 '+JSON.stringify(b))
 assert.equal(applyNpc(new Tribe(763,'origins'),{choices:[]}),false);assert.equal(canOffer(new Tribe(763,'origins')),false)
 console.log('PASS normalizeNpc 与非法输入')
}
// 2 非候选 重复 玩家指引 施工 原子失败
{
 const t=new Tribe(763,'origins')
 const p=t.people.find(x=>availableForNpc(x,t.time)),other=t.people.find(x=>x!==p&&availableForNpc(x,t.time))
 const good={id:idOf(p),job:-1,why:'interest'}
 assert.equal(applyNpc(t,{choices:[good,{id:idOf(p),job:0,why:'food'}]}),false);assert.equal(p.npcIntent,undefined,'重复批次不得部分写入')
 assert.equal(applyNpc(t,{choices:[{id:'P999',job:0,why:'food'}]}),false)
 assert.equal(applyNpc(t,{choices:[{id:idOf(p),job:3,why:'faith'}]}),false,'祭祀不可用')
 p.until=t.time+5
 assert.equal(applyNpc(t,{choices:[{id:idOf(p),job:-1,why:'interest'}]}),false,'玩家指引者不是候选')
 assert.equal(applyNpc(t,{choices:[{id:idOf(other),job:-1,why:'interest'},{id:idOf(p),job:-1,why:'interest'}]}),false,'整批原子拒绝')
 assert.equal(other.npcIntent,undefined)
 p.until=0;p.buildId=1
 assert.equal(applyNpc(t,{choices:[{id:idOf(p),job:-1,why:'interest'}]}),false,'施工中不是候选')
 p.buildId=0
 assert.equal(applyNpc(t,{choices:[good]}),true)
 assert.equal(p.npcIntent.day,t.day);assert.equal(p.npcIntent.from,p.job);assert.equal(p.npcIntent.job,-1);assert.equal(p.npcIntent.adopted,false)
 assert.ok(npcLabel(p,t).includes('自主分工'))
 console.log('PASS applyNpc 非候选 重复 玩家与施工保护')
}
// 3 matchVolunteers 保持配额 真实换岗 过期与忙碌跳过
{
 const t=new Tribe(763,'origins')
 const before=counts(t),oldOnes=new Set(t.people.filter(x=>x.job===1).map(idOf))
 const p=t.people.find(x=>x.job===0&&availableForNpc(x,t.time))
 assert.equal(applyNpc(t,{choices:[{id:idOf(p),job:1,why:'skill'}]}),true)
 const stats={adopted:0}
 matchVolunteers(t.people,t.time,stats)
 assert.equal(p.job,1,'志愿者真实换到意向岗位');assert.ok(t.people.some(x=>oldOnes.has(idOf(x))&&x.job===0),'原岗位族人真实对调')
 assert.deepEqual(counts(t),before,'换岗后各岗位配额不变');assert.equal(stats.adopted,1,'统计真实换岗');assert.equal(p.npcIntent.adopted,true)
 const t2=new Tribe(763,'origins')
 const p2=t2.people.find(x=>x.job===0&&availableForNpc(x,t2.time))
 assert.equal(applyNpc(t2,{choices:[{id:idOf(p2),job:1,why:'skill'}]}),true)
 p2.carry=true
 const stats2={adopted:0}
 matchVolunteers(t2.people,t2.time,stats2)
 assert.equal(p2.job,0,'携带途中不换岗');assert.equal(p2.npcIntent.adopted,false)
 p2.carry=false;p2.branches=.4
 matchVolunteers(t2.people,t2.time,stats2)
 assert.equal(p2.job,0,'带枝途中不换岗')
 p2.branches=0;p2.npcIntent.until=t2.time-1
 matchVolunteers(t2.people,t2.time,stats2)
 assert.equal(p2.job,0,'过期意向不执行');assert.equal(p2.npcIntent.adopted,false);assert.equal(stats2.adopted,0);assert.ok(npcLabel(p2,t2))
 console.log('PASS matchVolunteers 配额 换岗 过期与忙碌')
}
// 4 命令干预清除意向并恢复自主身份
{
 const t=new Tribe(763,'origins')
 const {p,data}=okIntent(t,'stay'),id=idOf(p)
 assert.equal(applyNpc(t,data),true);assert.ok(p.npcIntent)
 t.direct(new Set([p.i]),2)
 assert.equal(p.npcIntent,undefined,'玩家命令清除模型意向');assert.equal(p.job,2);assert.ok(p.until>t.time);assert.equal(idOf(p),id,'身份保持稳定')
 t.direct(new Set([p.i]),-1)
 assert.equal(p.npcIntent,undefined);assert.equal(p.until,0,'恢复自主分工');assert.equal(idOf(p),id)
 t.redistribute();assert.ok(p.job>=0&&p.job<=4)
 console.log('PASS 命令干预与恢复自主')
}
// 5 默认世界真实固定步保存与重放 npc 事件
{
 const seed=763,t=new Tribe(seed,'origins'),study=createStudy(seed,'origins')
 stepTo(t,study,15)
 const {data}=okIntent(t,'interest')
 assert.equal(applyNpc(t,data),true);assert.equal(study.record(t,'npc',data),true)
 stepTo(t,study,195);assert.ok(t.day>=2,'进入次日触发常规分工')
 const {data:data2}=okIntent(t,'stay')
 assert.equal(applyNpc(t,data2),true);assert.equal(study.record(t,'npc',data2),true)
 assert.equal(study.events.filter(e=>e.type==='npc').length,2)
 const built=buildSave(t,study,{savedAt:'2026-12-23T03:00:00.000Z'})
 assert.equal(built.ok,true);assert.equal(built.save.events.filter(e=>e.type==='npc').length,2)
 const parsed=parseSave(built.json);assert.equal(parsed.ok,true)
 const loaded=replaySaveSync(parsed.save)
 assert.equal(loaded.ok,true,'npc 事件可重放');assert.deepEqual(loaded.t.snapshot(),t.snapshot())
 for(const q of t.people){
  const r=loaded.t.people.find(x=>x.life?.id===q.life?.id)
  assert.ok(r,'重放居民存在');assert.equal(r.job,q.job);assert.equal(r.until,q.until);assert.deepEqual(r.npcIntent,q.npcIntent)
 }
 assert.ok(loaded.t.people.some(x=>x.npcIntent),'重放保留意向');assert.equal(study.replay(t).ok,true,'study 重演一致')
 console.log('PASS 固定步 npc 事件保存重放')
}
// 6 旧世界无意向时照常
{
 const t=new Tribe(763,'classic'),study=createStudy(763,'classic',false,false)
 stepTo(t,study,40);assert.ok(t.people.every(p=>p.npcIntent===undefined))
 const built=buildSave(t,study,{savedAt:'2026-12-23T03:05:00.000Z'});assert.equal(built.ok,true)
 const parsed=parseSave(built.json);assert.equal(parsed.ok,true)
 const loaded=replaySaveSync(parsed.save);assert.equal(loaded.ok,true);assert.deepEqual(loaded.t.snapshot(),t.snapshot());assert.equal(study.replay(t).ok,true)
 console.log('PASS 旧世界无意向照常运行与重放')
}
console.log('ALL NPC TESTS PASSED')
