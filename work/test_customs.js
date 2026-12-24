import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Tribe} from './sim.js'
import {issueAction,issueNeed,normalizeAction,directedTask,cancelAction} from './actions.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {createStoryDirector,feasible,situation} from './storyDirector.js'
import {inspectGrace,parseInvocation,graceTarget} from './grace.js'
import {normalizeBinding,signal,shared} from './customs.js'
import {normalizeAssembly,exampleTool,rigSpeed} from './assembly.js'
import {npcId} from './npcIntent.js'
import {parseFieldGoal,fieldPage} from './fieldPage.js'
import {buildInvention} from './inventionArt.js'
function world(seed=763){
 const t=new Tribe(seed,'origins'),s=createStudy(seed,'origins')
 const run=c=>issueAction(t,s,c)
 assert(run({goal:'settle',source:'world'}).ok)
 const tick=n=>{for(let i=0;i<n;++i){t.tick(1/30);s.step(t)}}
 const verify=()=>{
  assert(s.replay(t).ok)
  const save=buildSave(t,s)
  assert(save.ok,save.message)
  const copy=replaySaveSync(JSON.parse(save.json))
  assert(copy.ok,copy.message)
  for(const key of ['knowledge','errands','field','power'])assert.deepEqual(copy.t[key],t[key])
  assert.deepEqual(copy.t.people.map(p=>p.graceUntil),t.people.map(p=>p.graceUntil))
 }
 return {t,s,tick,verify,run}
}
const custom=(...steps)=>({goal:'story',source:'player',topic:'custom',plan:{name:'共同生活',why:'族人围坐在一起商量。',steps}})
const grace=(target,price=0)=>({goal:'grace',source:'player',target,price})
const until=(tick,p)=>{for(let i=0;i<1200&&!p();i++)tick(1);assert(p())}
{
 const {t,s,tick,verify}=world()
 assert.equal(parseFieldGoal('共用水器'),'commons')
 assert(issueNeed(t,s,'commons').ok)
 const b=t.knowledge.customs
 assert.equal(b.log.length,0)
 assert.equal(issueNeed(t,s,'commons').ok,false)
 until(tick,()=>b.log.length===1)
 const a=b.log[0]
 assert.equal(a.event,'borrow')
 assert.notEqual(a.actor,a.peer)
 assert.equal(b.facts[0].tag,'借用')
 verify()
 until(tick,()=>b.log.length===4)
 assert.deepEqual(b.log.map(l=>l.event),['return','borrow','return','borrow'])
 assert(!b.log[2].changes.some(([,k])=>k==='民心'))
 assert(b.log[0].changes.some(([,k])=>k==='民心'))
 assert(!b.facts.some(f=>f.tag==='借用'))
 assert(b.facts.some(f=>f.from===a.actor&&f.to===a.peer&&f.tag==='致谢'&&f.value===2))
 assert.equal(t.knowledge.drawn,4)
 assert.equal(b.laws[0].rewardDay,t.day)
 assert(fieldPage(t).rows.find(r=>r.goal==='law').meta.includes('守信'))
 verify()
}
{
 const {t,s,tick,verify}=world()
 assert(issueNeed(t,s,'commons').ok)
 const b=t.knowledge.customs
 until(tick,()=>b.log.length===1)
 const p=t.people.find(p=>p.errand?.goal==='water')
 const ids=[p.i]
 t.direct(new Set(ids),1);s.record(t,'order',{ids,job:1,spot:null})
 assert.equal(b.log[0].event,'interrupt')
 assert.equal(b.facts.length,0)
 assert.equal(t.knowledge.drawn,0)
 verify()
}
{
 const {t,s,run,tick,verify}=world()
 assert.equal(parseFieldGoal('组装、采果梳。'),'assemble')
 assert(issueNeed(t,s,'assemble').ok)
 tick(660)
 const rig=t.knowledge.implements[0]
 assert.equal(rig.uses,1)
 assert.deepEqual(rig.materials,{wood:2,reed:2})
 assert.equal(rigSpeed({rig},'berries'),1.31)
 assert.deepEqual(t.knowledge.best,{})
 const responses=[{name:'借梳记痕',why:'谁借谁还。',steps:[['bind','借梳记痕',[
  ['borrow','actor','借梳','peer',1,'item','弯齿采果梳','item',1],
  ['return','actor','借梳','peer',-1,'actor','借梳','peer',1]]]]}]
 const choices=feasible(t,{topic:'custom'},responses)
 assert.equal(choices.length,1)
 assert(run(choices[0]).ok)
 const cmd=directedTask(t,'A2','forage')
 assert(cmd.ok)
 assert.equal(run(cmd.cmd).p.i,2)
 assert(t.knowledge.customs.facts.some(f=>f.tag==='借梳'))
 tick(300)
 assert.equal(t.knowledge.customs.facts.length,0)
 assert.equal(rig.uses,2)
 verify()
 const draw=[]
 class Parts{mat(){return this}rings(...a){draw.push(a)}put(...a){draw.push(a)}}
 for(let i=1;i<=8;i++){
  draw.length=0;buildInvention({Parts,g:{},mat:{}},rig.design,true,'work',i)
  assert(draw.length>0)
 }
 assert(draw.length>10)
}
{
 const {t,s,tick,verify,run}=world()
 assert(run(custom(['bind','天亮开仓',[
  ['berries','camp','粮食','store',1],
  ['dawn','store','粮食','camp',1,'camp','缺粮','camp',1]
 ]])).ok)
 tick(660)
 assert(run({goal:'forage',source:'player'}).ok)
 const b=t.knowledge.customs
 until(tick,()=>b.stock.food===1)
 const before=t.food
 assert(run({goal:'repeal',id:1,source:'player'}).ok)
 assert(!run({goal:'repeal',id:1,source:'player'}).ok)
 assert.equal(b.stock.food,1)
 assert(run({goal:'release',source:'player'}).ok)
 assert.equal(t.food,before+1)
 assert(!run({goal:'release',source:'player'}).ok)
 assert.equal(b.stock.food,0)
 verify()
}
{
 const {t,run}=world()
 assert(run(custom(['bind','互助之约',[
  ['wood','camp','木材','store',1],
  ['dawn','store','木材','camp',1,'camp','缺水','camp',1]
 ]])).ok)
 t.wood=30
 const b=t.knowledge.customs
 for(let i=0;i<200;i++)signal(t,'wood',{actor:'A1',site:'wood'})
 assert.equal(b.stock.wood,24)
 assert.equal(t.wood,6)
 for(let i=0;i<100;i++)signal(t,'dawn')
 assert.equal(t.wood,30)
 assert.equal(b.stock.wood,0)
 assert.equal(b.log.length,48)
}
{
 const {t,s,tick,run,verify}=world()
 const {target}=parseInvocation('请给这里赐福！',t,new Set(),'water')
 assert.equal(target,'water')
 assert.equal(graceTarget(t,{site:[-.026,.579]}),'water')
 assert.equal(graceTarget(t,{site:[1,1]}),null)
 assert.equal(graceTarget(t,{id:0,site:[0,0]}),'A0')
 assert.equal(parseInvocation('赐福选中的族人',t,new Set([0])).target,'A0')
 assert.equal(parseInvocation('赐福他',t,new Set(),'water').target,null)
 assert.equal(parseInvocation('不要施展甘霖',t,new Set()),null)
 assert.equal(parseInvocation('施展甘霖',t,new Set()).cast,0)
 assert.equal(parseInvocation('赐福这里吗',t,new Set(),'A1').target,null)
 assert(run(custom(['bind','泉边记愿',[['bless','site','春恩','camp',1]]])).ok)
 const amount=t.field.water,preview=inspectGrace(t,'water')
 assert(preview.ok)
 assert.equal(t.field.water,amount)
 assert(!t.knowledge.grace)
 assert(run(preview.cmd).ok)
 assert.equal(t.field.water,amount+25)
 assert.equal(t.knowledge.customs.facts[0].from,'water')
 assert(!run(preview.cmd).ok)
 assert(!run(grace('A0',3)).ok)
 assert(!run(grace('A999')).ok)
 assert(!run({...grace('A1'),source:'model'}).ok)
 assert(!normalizeAction({...grace('A1'),amount:999}))
 assert(!normalizeAction(grace('__proto__')))
 tick(2520)
 const id=npcId(t.people[0]),before=t.power,spent=t.sanctum.spent
 assert(run(grace(id,3)).ok)
 assert.equal(t.power,before-3);assert.equal(t.sanctum.spent,spent+3)
 assert.equal(t.people[0].graceUntil,t.time+12)
 assert(!run(grace(id,3)).ok)
 tick(30);verify()
}
{
 const a=world(),b=world()
 assert(a.run(grace('A1')).ok)
 const boost=a.t.profile(1).efficiency,base=b.t.profile(1).efficiency
 assert(Math.abs(boost-1.5*base)<2)
 for(const g of [a,b]){
  assert(g.run({goal:'forage',source:'player',actor:'A1'}).ok)
  g.tick(360);g.verify()
 }
 assert(a.t.errands.history[0].seconds<b.t.errands.history[0].seconds)
 assert(a.t.time+1e-6>=a.t.people[1].graceUntil)
 const old=world()
 const first=issueNeed(old.t,old.s,'assemble')
 until(old.tick,()=>Object.keys(first.p.errand.pack).length>0)
 const n=old.t.field.nodes[1],taken=first.p.errand.pack.wood,stock=n.stock
 cancelAction(old.t,first.p)
 assert.equal(n.stock,Math.min(n.max,stock+taken))
 assert(!old.t.knowledge.implements)
}
{
 const {t,s,tick,run}=world()
 for(const bad of [
  ['offer','actor','义气','camp',1],['dawn','camp','民心','camp',1],['dawn','camp','粮食','camp',1],
  ['dawn','camp','粮食','store',-1],['wood','camp','粮食','store',1,'camp','缺粮','camp',0],
  ['__proto__','camp','神力','camp',1],['water','constructor','善意','peer',1],
  ['water','camp','失信','camp',NaN],['make','item','防漏','item',1],['make','item','<item>','peer',1]
 ]){
  assert(!normalizeBinding('不成立',[bad]))
  assert(!run(custom(['bind','不成立',[bad]])).ok)
 }
 assert(!t.knowledge.customs)
 assert(!normalizeAssembly('重叠部件',[['shaft','wood',0],['loop','reed',1],['tooth','wood',1]]))
 assert(!normalizeAssembly('悬空部件',[['loop','wood',0],['loop','reed',1]]))
 assert(!normalizeAssembly('错误材料',[['shaft','wood',0],['wrap','wood',1]]))
 assert(!run(custom(shared,['collect','wood',20])).ok)
 assert(!t.knowledge.customs)
 assert(normalizeAssembly(...exampleTool.slice(1)))
 const calls=[]
 const d=createStoryDirector(t,s,{hybrid:true,send:async(path,init)=>{
  const body=JSON.parse(init.body)
  calls.push([path,body.state.need])
  return {ok:true,json:async()=>({plans:[custom(shared).plan]})}
 }})
 d.configure(true,1)
 assert(t.queueIdea({kind:'custom',brief:'愿意共用水器'}).ok)
 d.tick();await new Promise(r=>setTimeout(r,4));d.tick()
 assert.deepEqual(calls,[['/ideas','愿意共用水器']])
 assert.equal(d.status.used,1)
 assert.equal(t.knowledge.customs.laws.length,1)
 assert(situation(t,{topic:'custom'}).state.customs.laws.length===1)
 assert(t.queueIdea({kind:'custom'}).ok,'连续提议不受旧调用次数上限阻挡')
 assert(!t.queueIdea({kind:'custom'}).ok,'在途提议仍需去重')
 tick(400);d.tick(true,true)
 assert.equal(calls.length,1)
}
{
 const {t,run,tick,verify}=world()
 const plan=JSON.parse(readFileSync(new URL('./waterOath.json',import.meta.url),'utf8'))
 assert(run({goal:'story',topic:'custom',plan,source:'settlement'}).ok)
 const {target}=parseInvocation('赐福芬恩',t,new Set([1]))
 assert.equal(target,'A1')
 assert(run(grace(target)).ok)
 const proposed=directedTask(t,target,'water',true)
 assert(proposed.ok)
 assert(run(proposed.cmd).ok)
 until(tick,()=>!t.people[1].errand)
 const water=t.knowledge.customs.log.filter(e=>e.event==='water')
 assert.equal(water.length,2)
 assert(!water[1].changes.some(x=>x[1]==='民心'))
 assert(water[0].changes.some(x=>x[1]==='民心'))
 assert(t.knowledge.customs.facts.some(f=>f.tag==='报水'&&f.value===2))
 verify()
}
{
 const {t,run,tick,verify}=world(1)
 const plan={name:'采莓还师恩',why:'学会了采集就给师傅带回野莓。',steps:[
  ['bind','记师恩',[
   ['learn','actor','师恩','peer',1],
   ['berries','actor','回礼','peer',1,'actor','师恩','peer',1]]],
  ['learn',0],['collect','berries',1]]}
 const r=run({goal:'story',topic:'camp',source:'settlement',plan})
 assert(r.ok,r.msg)
 const id=r.p.errand.recipe.teacher
 tick(420)
 const gift=t.knowledge.customs.facts.find(f=>f.tag==='回礼')
 assert.equal(gift.to,id)
 assert.equal(gift.from,npcId(r.p))
 verify()
}
console.log('PASS physical assemblies, lending, conditional obligations, reserves, grammar, god powers, cost and replay')
