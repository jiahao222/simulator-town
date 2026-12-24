import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Session} from './session.mjs'
import {issueAction,inventory,previewStory,previewHand,campPoint,replaySaveSync,socialReport} from './world.mjs'
import {validReactions,contact,matterSchema,materialView} from '../../../work/matter.js'
import {readPlans,correction} from './compact.mjs'
const rules=matterSchema.example
assert(validReactions(rules))
for(const x of [
 [['convert',[['湿度',1]],[['营养',2]]]],
 [['convert',[['没有来源',2]],[['变形',1]]]],
 [['convert',[['湿度',2],['湿度',2]],[['变化',3]]]],
 [['mark','虚构',1,'状态']],[['mark','水汽',0,'潮湿']],
 [['convert',[['湿度',2]],[['热度',2]]]],[['set','stock',100]], [['contact','木材','水量',100]]
])assert(!validReactions(x))
const g=new Session(763,null,true,{radius:128}),t=g.t
const cast=(kind,point)=>{
 const before=JSON.stringify(t.knowledge.matter)
 const v=previewHand(t,kind,'',[point])
 assert(v.ok,v.msg);assert.equal(JSON.stringify(t.knowledge.matter),before)
 assert(issueAction(t,g.s,v.cmd).ok)
}
const run=q=>{
 for(let i=0;i<1000&&q.errand;i++){t.tick(1/30);g.s.step(t)}
 assert(!q.errand)
}
const first={n:'芦芯坯',r:'试试遇水的变化',t:['纤维束'],i:[['芦苇',1,'份']],v:[['强度',4,'级']],s:[2,0,1],p:[6,6,8,13],x:rules}
const cmd=a=>({goal:'story',topic:'camp',source:'settlement',plan:readPlans(JSON.stringify(a),'research')[0]})
const invalid={...first,x:[['mark','韧性',8,'韧化']]}
const repair=correction({mode:'research',topic:'camp'},[cmd(invalid).plan])
assert.equal(repair.info.mode,'reactions')
assert(!JSON.stringify(repair.info.state).includes('芦苇'))
assert.deepEqual(repair.apply([['set','库存',100]]),[])
assert.deepEqual(repair.apply(rules)[0],cmd(first).plan)
const next={...first,n:'紧密塞',t:['密合'],i:[['状态·胀紧',1,'件',['状态·紧密度',6,'点']]]}
delete next.x
assert(!previewStory(t,cmd({...first,t:['状态·胀紧']})).ok)
assert(!previewStory(t,cmd({...first,v:[['状态·紧密度',40,'点']]})).ok)
const trial=issueAction(t,g.s,cmd(first));assert(trial.ok,trial.msg);run(trial.p)
const lot=()=>inventory(t).find(x=>x.id==='art-1')
const article=lot();assert(article)
assert(!previewStory(t,cmd(next)).ok)
const before=g.save()
const at=campPoint({x:article.at[0],y:article.at[1]})
cast('rain',at)
const result=lot()
assert(result.tags.includes('状态·胀紧'));assert(result.values.some(([k,v])=>k==='状态·紧密度'&&v>=6))
const acting=issueAction(t,g.s,cmd(next));assert(acting.ok,acting.msg)
run(acting.p)
assert.equal(lot().amount,0)
const hearth=[-52,52]
cast('rain',hearth)
assert.equal(t.knowledge.hands.fire,0)
const bed=materialView(t,'hearth')
assert(bed.tags.includes('蒸腾')&&bed.tags.includes('潮湿'))
const snapshot=g.save();assert(snapshot.ok)
const l=replaySaveSync(JSON.parse(snapshot.json));assert(l.ok)
assert.deepEqual(socialReport(l.t),socialReport(t))
const save={note:'人工测试图纸经模型短协议提交。首件需要芦苇，受潮后形成新的数值与标签。第二次制作需实际取走首件。',first,next,before:article,after:result,
 attempt:t.knowledge.lab.evidence.map(x=>({day:x.day,name:x.name,actor:x.by,result:x.result})),hearth:bed,report:socialReport(t).matter,save:snapshot.save}
const u={knowledge:{},day:1,time:0}
const wood={id:'wood',tags:['木材']},cloth={id:'cloth',tags:['纤维']}
const a=contact(u,wood,'水量',100),b=contact(u,cloth,'水量',100)
assert(a.values.湿度<b.values.湿度)
assert(contact(u,wood,'热度',25).tags.includes('蒸腾'))
assert(!contact(u,wood,'风力',65).tags.includes('潮湿'))
u.time=60
assert(!materialView(u,'cloth').tags.includes('潮湿'))
{
 const h=new Session(763,null,true,{radius:128})
 const job=issueAction(h.t,h.s,cmd(first))
 for(let i=0;i<1000&&job.p.errand;i++){h.t.tick(1/30);h.s.step(h.t)}
 assert.equal(before.save.checksum,h.save().save.checksum)
 const sample=h.t,perform=site=>{
  const order=cmd({n:'观察变化',r:'试试介质',a:[['contact','art-1',site]]})
  const acts=previewStory(sample,order)
  assert(acts.ok,acts.msg)
  const worker=issueAction(sample,h.s,order);assert(worker.ok,worker.msg)
  const travel=[],debits=[]
  let last
  for(let i=0;i<1400&&worker.p.errand;i++){
   const q=worker.p.errand,step=q.steps[q.index]
   if(step!==last){last=step;travel.push(step.op)}
   const prev=sample.field.water,day=sample.day
   sample.tick(1/30);h.s.step(sample)
   if(step.op==='take'){
    if(q.steps[q.index]!==step)debits.push([prev,sample.field.water])
    else if(day===sample.day)assert.equal(sample.field.water,prev,'no debit before the hand closes')
   }
  }
  assert(!worker.p.errand)
  return {id:worker.p.life.id,travel,debits,contact:sample.knowledge.matter?.log[0]}
 }
 save.immersion=perform('spring')
 assert.equal(save.immersion.debits.length,1)
 const [[initial,remaining]]=save.immersion.debits
 assert.equal(remaining,initial-1)
 assert.deepEqual(save.immersion.travel,['move','equip','move','skill','take','move','deliver'])
 assert.equal(save.immersion.contact.id,'art-1')
 assert.equal(save.immersion.contact.channel,'水量')
 assert(sample.knowledge.lab.evidence.some(x=>x.by===save.immersion.id&&x.kind==='measurement'&&x.qualities.includes('状态·紧密度')))
 assert(previewStory(sample,cmd(next)).ok)
 save.heat=perform('hearth')
 assert.equal(save.heat.contact.channel,'热度')
 save.air=perform('air')
 assert.equal(save.air.contact.channel,'风力')
 const load=replaySaveSync(JSON.parse(h.save().json));assert(load.ok)
 assert.deepEqual(socialReport(load.t),socialReport(sample))
 save.npcTrial=h.save().save
}
if(process.argv.includes('--report'))writeFileSync(new URL('../../../outputs/Fjordkin-Material.json',import.meta.url),JSON.stringify(save,null,2)+'\n')
console.log('Reactions',result.values,save.attempt,bed.tags,'replay OK')
