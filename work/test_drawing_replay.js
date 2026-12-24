import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'

const design=JSON.parse(fs.readFileSync('./deepseek-design.json','utf8'))
const DESIGN_BP=design.blueprint
assert.ok(DESIGN_BP&&DESIGN_BP.drawing)
const BASE_BP={building:'temple',name:'听潮水神殿',site:'south',bays:3,depth:2,levels:2,steps:3,
 roof:'hip',material:'stone',accent:'jade',courtyard:true,element:'water'}
const clone=o=>JSON.parse(JSON.stringify(o))

// 1. 合法精细图通过 study 记录与存档，严格保留坐标/梁序并原样回放
{
 const t=new Tribe(763),study=createStudy(t.seed)
 const res=t.buildProject(DESIGN_BP)
 assert.equal(res.ok,true,res.msg)
 for(let i=0;i<12;i++){t.tick(1/30);study.step(t)}
 study.record(t,'build',{bp:DESIGN_BP})
 const recorded=study.events.at(-1)
 assert.equal(recorded.type,'build')
 assert.deepEqual(recorded.data.bp.drawing,DESIGN_BP.drawing)
 assert.deepEqual(recorded.data.bp.drawing.posts,DESIGN_BP.drawing.posts)
 assert.deepEqual(recorded.data.bp.drawing.beams,DESIGN_BP.drawing.beams)

 const built=buildSave(t,study,{savedAt:'2026-12-22T12:00:00.000Z'})
 assert.equal(built.ok,true,built.message)
 const parsed=parseSave(built.json)
 assert.equal(parsed.ok,true,parsed.message)
 const savedEv=parsed.save.events.find(e=>e.type==='build')
 assert.ok(savedEv)
 assert.deepEqual(savedEv.data.bp,clone(study.events.at(-1).data.bp))
 assert.deepEqual(savedEv.data.bp.drawing,DESIGN_BP.drawing)

 const replayed=replaySaveSync(parsed.save)
 assert.equal(replayed.ok,true,replayed.message)
 const replayEv=replayed.study.events.find(e=>e.type==='build')
 assert.ok(replayEv)
 assert.deepEqual(replayEv.data.bp.drawing,DESIGN_BP.drawing)
 assert.equal(replayed.t.projects.length,1)
 assert.equal(replayed.t.projects[0].bp.building,'temple')
 console.log('PASS valid detailed drawing survives study save and replay')
}

// 2. 破损、越界、非法连接与参数一律拒绝
{
 function rejects(label,drawing){
  const t=new Tribe(763),study=createStudy(t.seed)
  study.record(t,'build',{bp:{...BASE_BP,drawing}})
  const built=buildSave(t,study)
  assert.equal(built.ok,false,`expected reject: ${label}`)
 }
 const valid=DESIGN_BP.drawing
 const mut=fn=>{const d=clone(valid);fn(d);return d}

 rejects('null drawing',null)
 rejects('array drawing',[])
 rejects('missing tile',mut(d=>{delete d.tile}))
 rejects('extra field',mut(d=>{d.extra=1}))
 rejects('invalid timber',mut(d=>{d.timber='teak'}))
 rejects('invalid tile',mut(d=>{d.tile='blue'}))
 rejects('pitch low',mut(d=>{d.pitch=27}))
 rejects('pitch high',mut(d=>{d.pitch=47}))
 rejects('pitch fractional',mut(d=>{d.pitch=35.5}))
 rejects('rise low',mut(d=>{d.rise=29}))
 rejects('rise high',mut(d=>{d.rise=45}))
 rejects('overhang low',mut(d=>{d.overhang=5}))
 rejects('overhang high',mut(d=>{d.overhang=13}))
 rejects('too few posts',mut(d=>{d.posts=d.posts.slice(0,3);d.beams=[[0,1],[1,2],[2,0],[0,1]]}))
 rejects('too many posts',mut(d=>{d.posts=Array.from({length:21},(_,k)=>[k%5*20,Math.floor(k/5)*20]);d.beams=[[0,1],[1,2],[2,3],[3,4]]}))
 rejects('post fractional',mut(d=>{d.posts[0]=[12.5,12]}))
 rejects('post out of range',mut(d=>{d.posts[0]=[101,12]}))
 rejects('posts too close',mut(d=>{d.posts[1]=[20,12]}))
 rejects('duplicate post',mut(d=>{d.posts[1]=[12,12]}))
 rejects('missing bbox corner',mut(d=>{d.posts[11]=[88,77]}))
 rejects('span too small',mut(d=>{
  const map={12:12,34:24,66:36,88:48}
  d.posts=d.posts.map(([u,v])=>[map[u],v])
 }))
 rejects('too few beams',mut(d=>{d.beams=d.beams.slice(0,3)}))
 rejects('self loop',mut(d=>{d.beams[0]=[1,1]}))
 rejects('duplicate beam',mut(d=>{d.beams[1]=[1,2]}))
 rejects('beam out of range',mut(d=>{d.beams[0]=[0,12]}))
 rejects('diagonal beam',mut(d=>{d.beams[0]=[1,6]}))
 rejects('overlapping beams',mut(d=>{
  d.beams[0]=[0,2]
  d.beams[1]=[0,1]
 }))
 rejects('disconnected graph',mut(d=>{d.beams=d.beams.filter(b=>!b.includes(11))}))
 console.log('PASS damaged, out-of-bounds and malformed drawings are rejected')
}

// 3. study 导出最终项目包含逐件 material、坐标、进度、人员与时间；每日行不重复海量部件
{
 const t=new Tribe(763),study=createStudy(t.seed)
 const parts=[
  {id:'F1',kind:'foundation',material:'stone',x:-.039,y:.012,z:-.028,
   from:[-.039,.006,-.028],to:[-.013,.006,-.028],floor:1,stage:0,
   status:'installed',worker:2,installedBy:5,deliveredAt:12.5,installedAt:18.25,lift:0,
   stock:[-.06,.006,-.04]},
  {id:'P1',kind:'post',material:'timber',x:-.039,y:.05,z:-.028,
   from:[-.039,.0138,-.028],to:[-.039,.0558,-.028],floor:1,stage:1,
   status:'placing',worker:3,installedBy:4,deliveredAt:20.125,installedAt:null,lift:.45,
   stock:[-.05,.006,-.036]}
 ]
 t.projects=[{
  id:1,bp:clone(DESIGN_BP),site:'south',x:-.079,y:.024,totalWood:13,delivered:13,inTransit:0,
  workers:2,progress:.42,phase:'frame',completed:false,placed:1,parts
 }]
 study.record(t,'build',{bp:DESIGN_BP})
 t.day=2
 study.step(t)
 assert.equal(study.rows.length,2)
 const daily=study.rows[1].treatment.projects[0]
 assert.equal(daily.parts,undefined,'daily rows must stay compact without full part lists')
 assert.equal(daily.placed,1)

 const exported=JSON.parse(study.downloadJSON(t))
 const proj=exported.projects[0]
 assert.deepEqual(proj.bp.drawing,DESIGN_BP.drawing)
 assert.equal(proj.placed,1)
 assert.equal(proj.parts.length,2)
 const f1=proj.parts[0],p1=proj.parts[1]
 assert.equal(f1.id,'F1');assert.equal(f1.kind,'foundation');assert.equal(f1.material,'stone')
 assert.equal(f1.status,'installed');assert.equal(f1.worker,2);assert.equal(f1.installedBy,5)
 assert.equal(f1.deliveredAt,12.5);assert.equal(f1.installedAt,18.25)
 assert.deepEqual(f1.from,[-.039,.006,-.028]);assert.deepEqual(f1.to,[-.013,.006,-.028])
 assert.deepEqual(f1.stock,[-.06,.006,-.04]);assert.equal(f1.x,-.039);assert.equal(f1.y,.012);assert.equal(f1.z,-.028)
 assert.equal(p1.id,'P1');assert.equal(p1.kind,'post');assert.equal(p1.material,'timber')
 assert.equal(p1.status,'placing');assert.equal(p1.lift,.45)
 assert.equal(p1.worker,3);assert.equal(p1.installedBy,4)
 assert.equal(p1.deliveredAt,20.125);assert.equal(p1.installedAt,null)
 assert.equal(p1.floor,1);assert.equal(p1.stage,1)
 assert.equal(exported.final.treatment.projects[0].parts.length,2)
 assert.deepEqual(exported.events.find(e=>e.type==='build').data.bp.drawing,DESIGN_BP.drawing)
 console.log('PASS study final projects include per-part material, coordinates, progress, workers and timestamps')
}

console.log('ALL DRAWING REPLAY TESTS PASSED')
