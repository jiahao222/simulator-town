import {Session} from './session.mjs'
import {socialReport,replaySaveSync} from './world.mjs'
import {knowledgeView} from '../../../work/experience.js'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const results=[]
const days=160
const tick=s=>{s.t.tick(1/30);s.s.step(s.t)}
const shore=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans[2]
function replay(s){
 const saved=s.save();assert(saved.ok,saved.message)
 const r=replaySaveSync(JSON.parse(saved.json));assert(r.ok,r.message)
 assert.deepEqual(socialReport(r.t),socialReport(s.t))
 return true
}
const contact=[]
for(const seed of [3,6]){
 const s=new Session(seed,null,true,{radius:128}),t=s.t
 s.oracle('你们要跨海');s.proposePlan('camp',shore);s.confirm()
 const events=[]
 for(let i=0;i<40*180;i++){
  tick(s)
  if(i%180===179){
   const x=knowledgeView(t)?.facts.find(x=>x.kind==='craft')
   if(x&&JSON.stringify(x.keepers.map(k=>[k.who,k.scope]))!==JSON.stringify(events.at(-1)?.holders)){
    events.push({day:t.day,record:x.id,name:x.name,result:x.result,holders:x.keepers.map(k=>[k.who,k.scope])})
   }
  }
 }
 contact.push({seed,observations:events,replayed:replay(s)})
}
for(const seed of [1,3,6,763]){
 const s=new Session(seed,null,true,{radius:128}),t=s.t,children=[],adopted=[],moved=[],cross=[],loss=[],revived=[]
 const seen=new Set(),status=new Map()
 for(let i=0;i<180*days;i++){
  tick(s)
  if(i%180!==179)continue
  const v=knowledgeView(t),lab=t.knowledge.lab
  if(!v)continue
  for(const m of [...(lab.transfers||[])].reverse()){
   if(seen.has(m))continue
   seen.add(m)
   const f=lab.evidence.find(x=>x.id===m.id)
   const event={...m,name:f?.name,kind:f?.kind}
   if(m.how==='家中传授')children.push(event)
   if(m.origin!==m.destination)cross.push(event)
  }
  for(const e of children){
   if(e.adult)continue
   const p=t.people.find(p=>p.life.id===e.to)
   if(!p)continue
   e.adult=t.day
   const m=p.know?.find(x=>x.id===e.id&&x.from===e.from&&x.day===e.day)
   if(m){e.until=m.until;adopted.push(e)}
  }
  for(const j of t.family.journeys||[])if(j.carriers&&!seen.has(j)){seen.add(j);moved.push({...j})}
  for(const f of v.facts){
   const last=status.get(f.id),state=f.status
   if(last===state)continue
   const event={day:t.day,id:f.id,name:f.name,kind:f.kind,state,previous:last}
   if(state.endsWith('失传'))loss.push(event)
   if(last?.endsWith('失传')&&!state.endsWith('失传')){
    const m=lab.transfers?.find(x=>'K'+x.id===f.id&&x.day>=t.day-1)
    revived.push({...event,source:m||'重新实测'})
   }
   status.set(f.id,state)
  }
 }
 assert.equal(s.used,0)
 const v=knowledgeView(t)
 const counts={family:children.length,learners:new Set(children.map(m=>m.to)).size,retained:adopted.length,adults:new Set(adopted.map(m=>m.to)).size,
   cross:cross.length,inbound:cross.filter(x=>x.destination===t.society.player).length,migrations:moved.length,lost:loss.length,revived:revived.length}
 const report={seed,days,counts,routes:v.routes,operations:v.operations,children,cross,moved,loss,revived,final:v.facts,replayed:replay(s)}
 results.push(report);console.log(seed,JSON.stringify(counts))
}
assert(results.some(x=>x.counts.adults)&&results.some(x=>x.counts.cross)&&results.some(x=>x.counts.lost))
writeFileSync(new URL('../../../outputs/Fjordkin-Knowledge.json',import.meta.url),JSON.stringify({
 conditions:'4 局各运行 160 日，离线自主推演。每个模拟日末采样。retained 为成年时仍保留相同编号、来源与授课日期的知识条数，adults 为对应的去重人数。lost 是本地或全局失传状态变化次数，重新实测也可能恢复观察结果。',
 results,comparison:'另在种子 3 和 6 分别传达相同神谕并输入同一份苇皮浮子图纸，随后自主运行 40 日。记录知识持有人及传授范围变化。',contact},null,2)+'\n')
