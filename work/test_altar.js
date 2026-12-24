import assert from 'node:assert/strict'
import * as T from 'three'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {ARTS} from './worldItems.js'
import {altarPages} from './altarPages.js'
import {inspectRite} from './sanctum.js'
import {createSanctumFx} from './sanctumFx.js'
import {createRelicArt} from './relicArt.js'

// 桌面和控制器读同一份可用性。翻页、切换和预览不能扣除物资或推进模拟。
const t=new Tribe(),s=t.sanctum,study=createStudy(t.seed)
function checkPages(){
 const before=JSON.stringify(s)
 const pages=altarPages(t)
 assert.equal(new Set(pages.map(p=>p.key)).size,6)
 for(const p of pages)for(const r of p.rows){
  assert.ok(r.title&&r.desc)
  if(!r.cmd||r.cmd.op==='gift')continue
  const v=inspectRite(t,r.cmd)
  assert.equal(v.ok,!r.reason,r.title)
 }
 assert.equal(JSON.stringify(s),before)
}
function doRite(c){
 const r=t.rite(c);assert.ok(r.ok,r.msg);study.record(t,'rite',r.cmd);checkPages()
}
function advance(ticks){
 while(ticks--){t.tick(1/30);study.step(t)}
}
checkPages()
{
 const pages=altarPages(t)
 const craftTitles=pages.find(p=>p.key==='craft').rows.slice(0,5).map(r=>r.title)
 assert.deepEqual(craftTitles,Object.values(ARTS).map(a=>a.name))
 const powerTitles=pages.find(p=>p.key==='divine').rows.slice(0,5).map(r=>r.title)
 for(const a of Object.values(ARTS))assert.ok(powerTitles.some(title=>title.startsWith(a.power+' · ')))
}
doRite({op:'design',name:'凌波',material:'bronze',element:'wind'})
doRite({op:'sacrifice',id:1})
doRite({op:'vow',key:'craft'})
doRite({op:'invoke',key:'water'})
advance(600)
assert.equal(s.items[0].name,'凌波')
assert.equal(s.items[0].element,'wind')
assert.equal(s.items[0].material,'bronze')
assert.equal(t.pending.kind,2)
const gift=altarPages(t).find(p=>p.key==='vow').rows[0]
assert.equal(gift.cmd.seq,s.issued)
assert.equal(gift.cmd.accept,true)
t.answer(true);study.record(t,'offer',{accept:true})
doRite({op:'sacrifice',id:2})
doRite({op:'invoke',key:'wind'})
assert.ok(t.miracle(0));study.record(t,'miracle',{id:0})
advance(300)
assert.ok(study.replay(t).ok)
assert.ok(Math.abs(12+s.earned-s.spent-t.power)<1e-7,'赐福、战获与神迹神力收支守恒')
assert.ok(t.power<=t.cap)
const report=JSON.parse(study.downloadJSON(t))
assert.equal(report.sanctum.history.filter(h=>h.kind==='sacrifice').length,2)
assert.equal(report.final.treatment.sanctum.calls.wind,1)
assert.equal(report.final.control.sanctum.calls.wind,0)

// 模型设计的 20 种材质与元素搭配均能报价、制造与赐用。强度由材质计算。
for(const material of ['wood','cloth','stone','bronze'])for(const element of Object.keys(ARTS)){
 const a=new Tribe(),c={op:'design',name:'传世器',material,element}
 const q=inspectRite(a,c)
 assert.ok(q.ok)
 const base=a.wood
 assert.ok(a.rite(c).ok)
 assert.equal(a.wood,base-(q.r.cost.wood||0))
 a.tick(16)
 const it=a.sanctum.items[1]
 assert.equal(it.element,element)
 assert.equal(it.material,material)
 assert.equal(it.intensity,q.r.intensity)
 a.forest=55
 assert.ok(a.rite({op:'use',id:it.id}).ok)
 assert.equal(a.rite({op:'sacrifice',id:it.id}).ok,false)
}

// 星球与 PCVR 共用场景，循环激活时不新增绘制对象、几何或材质。
const globe=new T.Group(),fx=createSanctumFx(globe),art=createRelicArt(globe)
globe.getObjectByName('RelicArt').traverse(o=>{
 if(!o.isMesh)return
 o.geometry.computeBoundingBox()
 const scale=o.geometry.boundingBox.getSize(new T.Vector3())
 assert.ok(scale.y>.04&&scale.y<.08&&scale.x<.09&&scale.z<.09,'祭品必须与神殿同尺度')
 for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite))
})
const frame=(k,pending=null)=>{
 const u={pending,time:1,sanctum:{pulse:k?{serial:4,kind:'sacrifice',at:.4,element:k}:null}}
 fx(u,1);art(u,1)
 globe.updateMatrixWorld(true)
 let calls=0
 globe.traverseVisible(o=>{
  assert.ok(o.matrixWorld.elements.every(Number.isFinite))
  if(o.isMesh){calls++;assert.ok(o.geometry.attributes.position.count>0)}
 })
 assert.ok(calls>0&&calls<=14,'单次展示最多 14 个网格')
}
const resources=()=>{
 const ids=[]
 globe.traverse(o=>{if(o.isMesh)ids.push(o.uuid,o.geometry.uuid,o.material.uuid)})
 return ids.join(',')
}
const loop=()=>{for(const e of Object.keys(ARTS))frame(e);for(const kind of [0,1,2])frame(null,{kind});frame(null)}
loop();const ids=resources();loop();assert.equal(ids,resources())
console.log('PASS altar UI, receipts, power conservation, 20 recipes, history replay and 3D scene reuse')

