// Offline cognitive boundaries, from the knowledge ledger to the actual chat body.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {context,limits} from './rules.mjs'
import {chatPacket} from './compact.mjs'
import {lessonPlan,observeResult,testimony} from '../../../work/experience.js'
import shore from './fixtures/shore.json' with {type:'json'}
import prompts from './prompts.json' with {type:'json'}

const start=gen=>new Session(6,gen,true,{radius:128})
const packet=info=>chatPacket('deepseek-chat',info,prompts,limits).messages
const personal=(t,p)=>{
 const {info,error}=context(t,p.life.id,'person',true)
 assert.ok(info,error)
 return info
}
const remember=(t,p,name)=>{
 t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 const design={...shore.plans[2].steps[0][1],name}
 return observeResult(t,p,design,'制成样品',name+'刻痕')
}
function lesson(t,p,q,ops){
 const tx=lessonPlan(t,p,q)
 for(const op of ops)assert.ok(tx.apply(op),JSON.stringify(op))
 assert.ok(tx.commit())
}
function binding(t,info,expected){
 const role=info.state.role
 assert.ok(role,'missing bound NPC')
 const p=t.people.find(x=>x.life.id===role.id)
 assert.ok(p)
 if(expected)assert.equal(p.life.id,expected.life.id)
 assert.equal(role.name,t.nameOf(p.i))
 assert.ok(Array.isArray(role.traits)&&role.traits.length)
 assert.deepEqual(role.skills,p.skills.slice(0,4).map(Math.floor))
 const [,message]=packet(info)
 const payload=JSON.parse(message.content)
 assert.ok(JSON.stringify(payload).includes(role.name))
 assert.ok(message.content.includes(role.id))
 return p
}

test('a personal prompt carries the selected NPC and cannot infer the strongest peer',async()=>{
 const calls=[],s=start(async info=>{calls.push(info);return []})
 const t=s.t,[p,q]=t.people
 p.skills=[3,5,7,9]
 q.skills=[96,97,98,99]
 await s.inspire('person',true,p)
 assert.equal(calls.length,1)
 const info=calls[0]
 binding(t,info,p)
 assert.equal(info.mode,'personal')
 assert.deepEqual(info.state.role.skills,[3,5,7,9])
 const before=JSON.stringify(info.state)
 q.skills=[87,88,89,90]
 const after=personal(t,p)
 assert.equal(JSON.stringify(after.state),before,'changing only a peer skill altered the private snapshot')
 assert.deepEqual(packet(after),packet(info))
})

test('private and shareable evidence stays with its holder until actually taught',()=>{
 const t=start().t,[p,q]=t.people
 const fact=remember(t,p,'星纹密结')
 const select=['select','K'+fact.id]
 lesson(t,p,q,[select,['scope','自留']])
 const owner=personal(t,p)
 assert.deepEqual(owner.state.research.experience,testimony(t,p))
 assert.match(packet(owner)[1].content,/星纹密结刻痕/)
 const unseen=()=>{
  const outsider=personal(t,q)
  assert.doesNotMatch(JSON.stringify(outsider),/星纹密结/)
  assert.doesNotMatch(JSON.stringify(packet(outsider)),/星纹密结/)
 }
 unseen()
 lesson(t,p,q,[select,['scope','公开']])
 assert.ok(testimony(t).length)
 unseen()
 lesson(t,p,q,[select,['relay','other']])
 const taught=personal(t,q)
 assert.deepEqual(taught.state.research.experience,testimony(t,q))
 assert.match(packet(taught)[1].content,/星纹密结刻痕/)
 q.know[0].until=t.day
 unseen()
})

test('an uninvolved villager cannot read camp research, private hypotheses or answers',()=>{
 const s=start(),t=s.t,[owner,other]=t.people
 s.oracle('寻找琉璃星轮')
 Object.assign(t.knowledge.inquiry,{
  last:'密试绞轴',hypothesis:{who:owner.life.id,word:'藏纹猜想'},
  answer:'塔中秘答',gap:['隐纹石',2,'份'],route:'暗河捷径'
 })
 remember(t,owner,'私藏工法')
 const info=personal(t,other)
 const forbidden=/密试绞轴|藏纹猜想|塔中秘答|隐纹石|暗河捷径|私藏工法/
 assert.doesNotMatch(JSON.stringify(info),forbidden)
 assert.doesNotMatch(JSON.stringify(packet(info)),forbidden)
})

test('an oracle binds research to one witness without supplying the meaning or solution',async()=>{
 const calls=[],s=start(async info=>{calls.push(info);return []}),t=s.t
 const wish='你们要寻找琉璃星轮'
 s.oracle(wish)
 const markers=[...'甲乙丙丁戊己庚辛'].map(c=>c+'纹旧法')
 for(const [i,p] of t.people.entries()){
  p.skills=[i+1,20-i,i+5,30-i]
  remember(t,p,markers[i])
 }
 // Session.inspire adds the latest gate after context assembly. A previous
 // review belonging to a different witness must not bypass the scope check.
 s.gates.push({day:t.day,evidence:{actor:'A999'},verdict:'旧匠密评'})
 await s.inspire('camp',true)
 assert.equal(calls.length,1)
 const info=calls[0],p=binding(t,info)
 assert.equal(info.mode,'research')
 assert.equal(info.state.research.wish,wish)
 assert.deepEqual(info.state.research.experience,testimony(t,p))
 const [header,user]=packet(info)
 assert.ok(user.content.includes(wish))
 assert.doesNotMatch(JSON.stringify(info.state),/旧匠密评/)
 assert.doesNotMatch(user.content,/旧匠密评/)
 assert.match(header.content,/未知|陌生|不懂|不知|不认识|未必理解/)
 assert.doesNotMatch(header.content,/漂浮物|浮力千克|续航公里|编芦储水囊|琉璃星轮/)
 for(const [i,marker] of markers.entries()){
  assert.equal(JSON.stringify(info.state).includes(marker),p===t.people[i])
  assert.equal(user.content.includes(marker),p===t.people[i])
 }
 const maxima=[0,1,2,3].map(i=>Math.max(...t.people.map(x=>x.skills[i])))
 assert.notDeepEqual(info.state.research.skills,maxima)
 assert.ok(!JSON.stringify(info.state).includes(JSON.stringify(maxima)))
})
