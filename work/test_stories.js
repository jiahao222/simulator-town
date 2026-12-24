import assert from 'node:assert/strict'
import * as THREE from 'three'
import {createCrowd} from './crowd.js'
import {Tribe} from './sim.js'
import {issueAction,issueNeed,previewStory,normalizeAction} from './actions.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {createStoryDirector,feasible,opportunity} from './storyDirector.js'
import {parseFieldGoal,fieldPage} from './fieldPage.js'
import {argumentsForModel,parseUsage} from './npc-none.mjs'
const base={name:'树脂苇桶',material:'reed',profile:[7,8,9,12],handle:'strap',seal:'resin',tags:['提水','防漏']}
const make=(d)=>({name:d.name,why:'做只桶把泉水带回营地。',steps:[['make','water',d],['fetch']]})
const ideas=[make({...base,seal:'open'}),make(base),make({...base,name:'独木水罐',material:'wood',seal:'open'})]
const story=(plan,topic='camp')=>({goal:'story',source:'settlement',topic,plan})
const next=()=>new Promise(r=>setTimeout(r,1))
function game(seed=763){
 const t=new Tribe(seed,'origins'),s=createStudy(seed,'origins')
 assert(issueAction(t,s,{goal:'settle',source:'world'}).ok)
 const tick=(n=1)=>{for(let i=0;i<n;i++){t.tick(1/30);s.step(t)}}
 return {t,s,tick}
}
function check(t,s){
 assert(s.replay(t).ok)
 const save=buildSave(t,s)
 assert(save.ok,save.message)
 const copy=replaySaveSync(JSON.parse(save.json))
 assert(copy.ok,copy.message)
 assert.deepEqual(copy.t.knowledge,t.knowledge)
 assert.deepEqual(copy.t.errands,t.errands)
}
function fixture(plans=ideas,limit=12,rank=0){
 const g=game(),{t,s}=g,calls=[]
 const send=async (path,init)=>{
  const body=JSON.parse(init.body)
  calls.push({path,body})
  return {ok:true,headers:{get:k=>k==='X-NPC-Tokens'&&path==='/ideas'?'300,80,-1':null},
   json:async()=>path==='/ideas'?{plans}:{index:rank}}
 }
 let time=0
 const d=createStoryDirector(t,s,{hybrid:true,send,now:()=>time})
 d.configure(true,limit)
 const act=async()=>{
  assert(issueNeed(t,s,'water').ok)
  d.tick()
  await next();d.tick()
 }
 return {...g,d,calls,act,advance:ms=>time+=ms}
}
{
 const {t,s,tick}=game(1)
 const learn={name:'跟师采果',why:'跟熟手学过，再去野莓坡。',steps:[['learn',0],['collect','berries',1]]}
 const r=issueAction(t,s,story(learn))
 assert(r.ok)
 const prev=r.p.skills[0]
 assert.notEqual(r.p.errand.recipe.teacher,r.p.errand.actor)
 tick(85);check(t,s);tick(365)
 assert(r.p.skills[0]>prev)
 assert.equal(t.knowledge.experiences[0].result,'done')
 assert.equal(t.field.delivered.berries,1)
 check(t,s)
 assert(!normalizeAction(story({...learn,steps:[['spawn','food',99]]})))
 assert(!normalizeAction(story({...learn,steps:[['learn',99]]})))
 assert(!normalizeAction(story({...learn,why:'<script>'})))
 assert(!previewStory(t,story({...learn,steps:Array(4).fill(['collect','wood',3])})).ok)
 assert.equal(parseFieldGoal('不要取水'),null)
 assert.equal(parseFieldGoal('请给营地取水'),'water')
 assert.equal(parseFieldGoal('来一场变故'),'event')
}
{
 const {t,s,tick,d,calls,act}=fixture()
 await act()
 assert.deepEqual(calls.map(c=>c.path),['/ideas','/prefer'])
 assert(!Object.hasOwn(calls[0].body,'options'))
 assert.deepEqual(calls[1].body.candidates.map(c=>JSON.parse(c).name),['树脂苇桶','独木水罐'])
 assert.equal(d.status.tokens.cacheReports,0)
 assert.equal(d.status.started,1)
 const p=t.people.find(p=>p.errand)
 assert.equal(p.errand.story.plan.name,'树脂苇桶')
 const root=new THREE.Group(),crowd=createCrowd(root),sel=new Set([p.i]),seen=new Set(),stages=new Set()
 for(let i=0;i<1250;i++){
  tick()
  if(i%10===0){
   crowd.project(t,640,360,5400)
   crowd.draw(t,sel,null,i*33,1/30)
   for(const mesh of root.children.filter(m=>m.name.startsWith('invention-')&&m.count)){
    if(mesh.userData.mode==='work')stages.add(mesh.userData.stage)
    if(!seen.has(mesh.userData.mode)){
     seen.add(mesh.userData.mode)
     const geo=mesh.geometry
     for(const a of Object.values(geo.attributes))assert(a.array.every(Number.isFinite))
     assert(mesh.instanceMatrix.array.every(Number.isFinite))
     geo.computeBoundingBox()
     assert(geo.boundingBox.max.y<22&&geo.boundingBox.min.y> -1)
    }
   }
  }
 }
 assert.deepEqual([...seen],['work','carry'])
 assert(stages.size>=6)
 assert.equal(t.knowledge.records[0].design.name,'树脂苇桶')
 assert(t.knowledge.drawn>=2)
 assert.equal(t.knowledge.experiences[0].result,'done')
 assert(fieldPage(t).rows.some(row=>row.title.includes('树脂苇桶')))
 check(t,s)
}
for(const [plans,limit,started] of [[ideas,1,1],[ideas.slice(0,2),12,1],[ideas.slice(0,1),12,0],[[],12,0]]){
 const {d,calls,act}=fixture(plans,limit)
 await act()
 assert.equal(d.status.started,started)
 assert.equal(calls.length,plans===ideas?2:1)
}
{
 const {d,calls,t,s}=fixture()
 for(let i=0;i<50;i++)d.tick(true,true)
 assert.equal(calls.length,0)
 issueNeed(t,s,'water');d.tick();await next();d.configure(false);d.tick()
 assert.equal(t.errands,undefined)
 assert.equal(s.events.length,1)
}
{
 const {t,s,d,act}=fixture(ideas,4,999)
 await act()
 // A bogus index can only fall back to a pre-checked, feasible proposal.
 assert.equal(t.errands.active[0].story.plan.name,'树脂苇桶')
 assert.equal(d.status.used,2)
 check(t,s)
}
{
 const {t,s,tick}=game(2)
 const event={name:'雨幕漫谷',why:'天降暴雨。',steps:[['event',{name:'雨幕漫谷',days:3,effects:[{op:'slow',target:'work',level:2}]}]]}
 assert(!previewStory(t,story(event,'event')).ok)
 assert(!previewStory(t,story({name:'荒林之愿',why:'上次旧礼被退回来。',steps:[['collect','wood',1]]})).ok)
 const dry={...event,name:'泉边拾柴',why:'去泉边拾柴添火。',steps:[['collect','wood',1]]}
 assert(previewStory(t,story(dry)).ok)
 const faith={name:'火塘守望',why:'愿来年林木茂盛。',steps:[['vow','wood']]}
 assert(!previewStory(t,story(faith,'faith')).ok)
 for(let i=0;i<100*180&&opportunity(t)?.topic!=='faith';i++)tick()
 assert.equal(opportunity(t)?.topic,'faith')
 assert(issueAction(t,s,story(faith,'faith')).ok)
 assert.equal(t.sanctum.vow,'wood')
 assert.equal(t.accepted,0)
 assert(!previewStory(t,story(faith,'faith')).ok)
 check(t,s)
}
{
 const q=argumentsForModel({model:'deepseek-ai/DeepSeek-V4.1-Flash-1214',messages:[{role:'user',content:'static rule\n{"day":1}'}]},10)
 assert.equal(q.max_tokens,10)
 assert.equal(q.messages[0].content,'static rule')
 assert.deepEqual(parseUsage({prompt_tokens:24,completion_tokens:1}),[24,1,-1])
}
console.log('PASS free proposals, dynamic comparison, stock, mentorship, ceremonies, geometry and replay')
