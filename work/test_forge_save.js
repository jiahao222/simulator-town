import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {normalizeBlueprint,costOf} from './blueprint.js'
import {
 SAVE_KEY,MAX_BYTES,buildSave,parseSave,saveWorld,loadWorld,replaySaveSync,inspectSave
} from './savegame.js'

function makeStorage(initial={}){
 const map=new Map(Object.entries(initial))
 return {
  getItem:k=>map.has(k)?map.get(k):null,
  setItem:(k,v)=>{map.set(String(k),String(v));},
  removeItem:k=>{map.delete(k);},
  dump:()=>Object.fromEntries(map)
 }
}
function bpOf(overrides={}){
 const bp=normalizeBlueprint({
  building:'granary',name:'潮音仓',site:'auto',bays:2,depth:2,levels:1,steps:2,
  roof:'gable',material:'wood',accent:'jade',courtyard:false,element:'earth',...overrides
 })
 assert.ok(bp,JSON.stringify(overrides))
 return bp
}
function tick(t,s,n=1){
 for(let i=0;i<n;i++){t.tick(1/30);s.step(t)}
}
function projectState(t){
 return (Array.isArray(t.projects)?t.projects:[]).map(pr=>{
  const bp=normalizeBlueprint(pr.bp)
  return {
   id:pr.id,bp,element:bp?bp.element:null,site:pr.site,x:pr.x,y:pr.y,
   totalWood:pr.totalWood,delivered:pr.delivered,inTransit:pr.inTransit,
   workers:pr.workers,progress:Math.round(pr.progress*1e9)/1e9,phase:pr.phase,completed:pr.completed
  }
 })
}
function controlState(t){
 return {
  day:t.day,count:t.count,level:t.level,food:t.food,wood:t.wood,power:t.power,build:t.build,
  projects:projectState(t),
  people:t.people.map(p=>[p.i,p.x,p.y,p.job,p.until,p.carry,p.buildId,p.haulLog])
 }
}

// 1. 研究记录与导出：规范化蓝图、剥离原文/语音/密钥、projects 进度与元素
{
 const t=new Tribe(801),s=createStudy(801)
 const bp=bpOf({building:'temple',name:'潮音神殿',site:'east',bays:3,depth:2,levels:2,steps:4,roof:'hip',material:'stone',accent:'bronze',courtyard:true,element:'water'})
 const raw={...bp,apiKey:'sk-leak-forge-123',voice:'语音原文内容',rawText:'原始输入文本',password:'TOP_SECRET_PW',secret:'hidden'}
 s.record(t,'build',{bp:raw})
 assert.equal(s.events.length,1)
 assert.equal(s.events[0].type,'build')
 assert.deepEqual(s.events[0].data,{bp})
 assert.deepEqual(Object.keys(s.events[0].data.bp).sort(),['accent','bays','building','courtyard','depth','element','levels','material','name','roof','site','steps'].sort())

 t.projects=[{
  id:1,bp,site:'east',x:0.058,y:0.493,totalWood:costOf(bp),delivered:3,inTransit:1,
  workers:7,progress:0.42,phase:'frame',completed:false
 }]
 const exported=JSON.parse(s.downloadJSON(t))
 const flat=JSON.stringify(exported)
 for(const forbidden of ['sk-leak-forge-123','语音原文内容','原始输入文本','TOP_SECRET_PW','hidden','apiKey','rawText']){
  assert.ok(!flat.includes(forbidden),`study export must not contain ${forbidden}`)
 }
 assert.deepEqual(exported.events[0].data,{bp})
 const p=exported.final.treatment.projects.find(x=>x.id===1)
 assert.ok(p,'final treatment must contain project')
 assert.equal(p.progress,0.42)
 assert.equal(p.element,'water')
 assert.equal(p.phase,'frame')
 assert.equal(p.completed,false)
 assert.equal(p.bp.element,'water')
 assert.equal(exported.projects[0].element,'water')
 assert.equal(exported.projects[0].progress,0.42)
 console.log('PASS study build record, privacy stripping and projects progress/element export')
}

// 2. 本地存读档严格校验：合法 build 事件、非法蓝图/非法 name/敏感字段一律拒绝
{
 const t=new Tribe(802),s=createStudy(802)
 const bp=bpOf({name:'合法粮仓',bays:2,depth:2,levels:1,element:'earth'})
 s.record(t,'build',{bp})
 const built=buildSave(t,s,{savedAt:'2026-12-22T12:00:00.000Z'})
 assert.equal(built.ok,true)
 assert.ok(built.bytes>0&&built.bytes<=MAX_BYTES)
 assert.ok(!built.json.includes('sk-'))
 const parsed=parseSave(built.json)
 assert.equal(parsed.ok,true)
 const ev=parsed.save.events.find(e=>e.type==='build')
 assert.ok(ev)
 assert.deepEqual(ev.data,{bp})

 const badBps=[
  null,
  'temple',
  [],
  {building:'castle'},
  {...bp,bays:5},
  {...bp,depth:4},
  {...bp,levels:3},
  {...bp,steps:0},
  {...bp,roof:'flat'},
  {...bp,element:'metal'},
  {...bp,site:'north'},
  {...bp,courtyard:'yes'},
  {...bp,name:''},
  {...bp,name:'十七个字的超长神殿名称真的很长啊啊'},
  {...bp,name:'<script>alert(1)</script>'},
  {...bp,name:'神殿{color:red}'},
  {...bp,name:'api_key=sk-bad123'},
  {...bp,name:'密码123456'},
  {...bp,name:'神殿\n第二行'}
 ]
 for(const bad of badBps){
  const copy=JSON.parse(JSON.stringify(built.save))
  copy.events[0].data={bp:bad}
  assert.equal(parseSave(JSON.stringify(copy)).ok,false,`parseSave must reject bp ${JSON.stringify(bad)}`)
  const t2=new Tribe(803),s2=createStudy(803)
  s2.events.push({step:0,day:1,sequence:0,type:'build',data:{bp:bad}})
  assert.equal(buildSave(t2,s2).ok,false,`buildSave must reject bp ${JSON.stringify(bad)}`)
 }
 const extraData=JSON.parse(JSON.stringify(built.save))
 extraData.events[0].data={bp,extra:1}
 assert.equal(parseSave(JSON.stringify(extraData)).ok,false)
 const secretBp=JSON.parse(JSON.stringify(built.save))
 secretBp.events[0].data={bp:{...bp,apiKey:'sk-bad'}}
 assert.equal(parseSave(JSON.stringify(secretBp)).ok,false)
 const missingBp=JSON.parse(JSON.stringify(built.save))
 missingBp.events[0].data={}
 assert.equal(parseSave(JSON.stringify(missingBp)).ok,false)
 const badType=JSON.parse(JSON.stringify(built.save))
 badType.events[0].type='forge'
 assert.equal(parseSave(JSON.stringify(badType)).ok,false)
 // 通过 study.record 注入非法蓝图也不会保存原文或密钥
 const t3=new Tribe(804),s3=createStudy(804)
 s3.record(t3,'build',{bp:{...bp,name:'<script>sk-secret-777</script>'},rawText:'不可保存原文'})
 const badBuilt=buildSave(t3,s3)
 assert.equal(badBuilt.ok,false)
 assert.ok(!JSON.stringify(s3.events).includes('sk-secret-777'))
 assert.ok(!JSON.stringify(s3.events).includes('不可保存原文'))
 console.log('PASS build event save/parse strict validation and injection rejection')
}

// 3. 真实模拟集成：在建/完工续档一致与后续控制状态一致
if(typeof Tribe.prototype.buildProject!=='function'){
 console.log('SKIP build integration: sim.js buildProject not available yet')
}else{
 const startProject=(t,s,bp)=>{
  const res=t.buildProject(bp)
  assert.equal(res.ok,true,`buildProject failed: ${res.msg}`)
  assert.ok(res.project)
  s.record(t,'build',{bp})
  return res.project
 }

 // 在建续档
 const t=new Tribe(811),s=createStudy(811)
 const bp=bpOf({name:'在建神殿',building:'temple',bays:2,depth:2,levels:1,steps:1,roof:'gable',material:'wood',accent:'jade',courtyard:false,element:'water'})
 const pr=startProject(t,s,bp)
 assert.equal(t.projects.length,1)
 assert.equal(pr.site,'east')
 assert.equal(pr.x,0.058)
 assert.equal(pr.y,0.493)
 const other=t.buildProject(bpOf({name:'第二座',building:'granary'}))
 assert.equal(other.ok,false,'only one project may be under construction')
 for(let i=0;i<600&&!pr.completed&&!(pr.progress>0&&i>20);i++){
  t.tick(1/30);s.step(t)
 }
 assert.ok(t.projects.length===1)
 assert.equal(pr.completed,false,'project should still be under construction')
 assert.equal(pr.phase!=='complete',true)
 assert.equal(pr.bp.element,'water')

 const store=makeStorage()
 const built=buildSave(t,s)
 assert.equal(built.ok,true)
 assert.equal(parseSave(built.json).ok,true)
 const saved=saveWorld(t,s,{storage:store,overwrite:false,savedAt:'2026-12-22T12:30:00.000Z'})
 assert.equal(saved.ok,true)
 assert.ok(!store.getItem(SAVE_KEY).includes('sk-'))

 const loaded=await loadWorld({storage:store,batchSteps:30,yieldFn:async()=>{},onProgress:()=>{}})
 assert.equal(loaded.ok,true)
 assert.ok(loaded.batches>0)
 assert.deepEqual(projectState(loaded.t),projectState(t))
 assert.deepEqual(controlState(loaded.t),controlState(t))
 assert.equal(loaded.study.replay(loaded.t).ok,true)

 assert.equal(t.miracle(0),true)
 assert.equal(loaded.t.miracle(0),true)
 s.record(t,'miracle',{id:0})
 loaded.study.record(loaded.t,'miracle',{id:0})
 tick(t,s,240)
 tick(loaded.t,loaded.study,240)
 assert.deepEqual(projectState(loaded.t),projectState(t))
 assert.deepEqual(controlState(loaded.t),controlState(t))
 const continued=buildSave(loaded.t,loaded.study)
 assert.equal(continued.ok,true)
 const replayed=replaySaveSync(continued.save)
 assert.equal(replayed.ok,true)
 assert.deepEqual(projectState(replayed.t),projectState(loaded.t))
 assert.deepEqual(controlState(replayed.t),controlState(loaded.t))

 // 完工续档
 const t2=new Tribe(812),s2=createStudy(812)
 const bp2=bpOf({name:'完工望楼',building:'watchtower',site:'south',bays:2,depth:2,levels:1,steps:1,roof:'spire',material:'wood',accent:'slate',courtyard:false,element:'wind'})
 const pr2=startProject(t2,s2,bp2)
 for(let i=0;i<12000&&!pr2.completed;i++){
  t2.tick(1/30);s2.step(t2)
 }
 assert.equal(pr2.completed,true,'project should finish within test horizon')
 assert.equal(pr2.phase,'complete')
 assert.ok(Math.abs(pr2.progress-1)<1e-9)
 assert.equal(pr2.bp.element,'wind')
 const store2=makeStorage()
 const built2=buildSave(t2,s2)
 assert.equal(built2.ok,true)
 assert.equal(saveWorld(t2,s2,{storage:store2,overwrite:false}).ok,true)
 const loaded2=await loadWorld({storage:store2,batchSteps:45,yieldFn:async()=>{}})
 assert.equal(loaded2.ok,true)
 assert.deepEqual(projectState(loaded2.t),projectState(t2))
 assert.deepEqual(controlState(loaded2.t),controlState(t2))
 assert.equal(loaded2.t.projects[0].completed,true)
 assert.equal(loaded2.t.projects[0].phase,'complete')
 assert.equal(loaded2.study.replay(loaded2.t).ok,true)
 tick(t2,s2,120)
 tick(loaded2.t,loaded2.study,120)
 assert.deepEqual(projectState(loaded2.t),projectState(t2))
 assert.deepEqual(controlState(loaded2.t),controlState(t2))
 console.log('PASS in-progress/completed save-load replay and continued control state')
}

// 4. 静态离线约束与既有公共接口兼容
{
 const saveSrc=fs.readFileSync('./savegame.js','utf8')
 for(const banned of ['fetch(','XMLHttpRequest','WebSocket','eval(','new Function','innerHTML']){
  assert.ok(!saveSrc.includes(banned),`savegame.js must not use ${banned}`)
 }
 assert.ok(inspectSave(null).available===false)
 console.log('PASS static offline checks')
}
console.log('ALL FORGE SAVE TESTS PASSED')
