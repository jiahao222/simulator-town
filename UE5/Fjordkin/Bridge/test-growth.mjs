import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {Session} from './session.mjs'
import {context,limits} from './rules.mjs'
import {readPlans,chatPacket} from './compact.mjs'
import {pages} from './speech.mjs'
import {replaySaveSync,npcId,stories,issueAction} from './world.mjs'
import {prepare,applySocial,update} from '../../../work/social/runtime.js'
import {compile} from '../../../work/social/library.js'
import {talent} from './talent.mjs'
import prompts from './prompts.json' with {type:'json'}

const start=(seed=1,g=null)=>new Session(seed,g,true,{radius:128})
const step=s=>s.step({seq:s.seq+1,dt:.15873016})
function doAct(t,p,q,rows){
 const action=compile('旁观',rows),ready=prepare(t,p,q,action,true)
 if(!ready)return false
 applySocial(t,p,q,action,ready)
 return true
}
function verify(s){
 const save=s.save()
 assert(save.ok,save.message)
 const result=replaySaveSync(JSON.parse(save.json))
 assert(result.ok,result.message)
 assert.deepEqual(stories(result.t),stories(s.t))
}

test('failed experiments award only their own field and each point can be reflected on once',()=>{
 const {t}=start(),[p,q]=t.people
 update(t,p);update(t,q)
 p.skills[2]=0
 p.life.mind.practice[2]=0
 const before=talent(t,p,10).chance
 const attempt=()=>assert(doAct(t,p,null,[['try','草结牢靠'],['check',2,24]]))
 attempt()
 assert.equal(p.social.learning[2].failures,1)
 assert(!doAct(t,q,null,[['reflect',2]]))
 assert(!doAct(t,p,null,[['reflect',0]]))
 assert(doAct(t,p,null,[['reflect',2]]))
 assert(!doAct(t,p,null,[['reflect',2]]))
 for(let i=0;i<24;i++)attempt()
 assert.equal(p.social.learning[2].spent,25)
 assert.equal(p.life.mind.practice[2],25)
 assert(talent(t,p,10).chance>before)
 assert(talent(t,p,10).chance<1)
})
test('individual bonus cannot veto a team, a dialogue, a crisis or a research opportunity',async()=>{
 const calls=[],gen=async info=>{calls.push(info);return []}
 const s=start(1,gen),t=s.t,p=t.people[0]
 s.setFrequency('high')
 let draws=0
 s.reflection.draw=()=>({chosen:false,mark:draws++})
 const routine=async(index,act)=>{
  s.feed.push(index,'刚才的经历',p.life.id,{act,extra:true,day:t.day})
  s.consultRoutine()
  await flush()
 }
 await routine(17,{group:'bond'})
 assert.equal(calls.length,0)
 assert.equal(draws,1)
 await routine(18,{group:'bond',peer:'A1'})
 await routine(10,{group:'explore',study:true,peer:'A1'})
 await routine(1,{group:'exchange',peer:'A1'})
 await routine(6,undefined)
 assert.equal(calls.length,4)
 assert.equal(draws,1)
 assert.equal(calls[1].mode,'research')
 await s.inspire('person',false,p)
 assert.equal(calls.length,5)
})
test('role payload is sealed and first person feelings have no mechanical effects',async()=>{
 const gen=async info=>readPlans('{"feel":"我担心这根绳子撑不住。"}',info.mode)
 const s=start(1,gen),p=s.t.people[0],id=npcId(p)
 const {info}=context(s.t,id,'person',true)
 const packet=x=>chatPacket('deepseek',x,prompts,limits)
 assert.match(packet(info).messages[0].content,/只扮演/)
 for(const field of ['role','items','memory','materials','trigger','callback']){
  const changed=structuredClone(info)
  changed.state[field]='另一个人藏着的记忆'
  assert.throws(()=>packet(changed),/role scope/)
 }
 const state=()=>{const {savedAt,...rest}=JSON.parse(s.save().json);return rest}
 const prior=state()
 await s.inspire('person',true,p)
 assert.equal(s.reflection.view(s.t,p).thought,'我担心这根绳子撑不住。')
 assert.equal(s.reflection.report(s.t).people.find(x=>x.id===id).years.at(-1).reflection.feeling,'我担心这根绳子撑不住。')
 assert.deepEqual(state(),prior)
 assert.equal(s.pending,null)
})
test('speech keeps over-length text and its pages, extras cannot trigger world mutations',()=>{
 const line='这条路被涨水冲坏了。我想等天亮再过去，你若先出发，就在石头边上刻一道印子，我带着干柴沿路慢慢来找你，免得咱们走散。'
 assert(line.length>50)
 for(const raw of [JSON.stringify({line,a:[['give','other','food',10]]}),line,JSON.stringify({台词:line})]){
  const data=readPlans(raw,'speech')
  assert.equal(data.line,line)
  assert.equal(data.length,0)
  const screens=pages(data.line)
  assert(screens.every(x=>x.length<=22))
  assert.equal(screens.join(''),line)
 }
 const draft=readPlans(JSON.stringify({n:'议定分工',r:'听听意见',a:[['propose','照料']],line,unexpected:true}),'personal')
 assert.equal(draft.line,line)
 assert.equal(draft.length,1)
})
test('promise, fulfilment and later promise are separate committed stories',()=>{
 const s=start(),{t}=s,[p,q]=t.people
 update(t,p);update(t,q)
 assert(!doAct(t,p,q,[['fulfill','看守']]))
 assert.equal(s.stories().length,0)
 assert(doAct(t,p,q,[['promise','看守']]))
 assert(!s.stories()[0].closed)
 assert(doAct(t,p,q,[['fulfill','看守']]))
 assert(s.stories()[0].closed)
 assert(doAct(t,p,q,[['promise','看守']]))
 const [next,first]=s.stories()
 assert.notEqual(next.id,first.id)
 assert.deepEqual(first.beats.map(b=>b.op),['promise','fulfilled'])
 assert.equal(next.beats.length,1)
})
test('actual spoken proposal attaches after completion, not at planning time, and is not regenerated',async()=>{
 const line='我愿照料他们，你能替我守一会儿火吗？'
 const gen=async info=>readPlans(JSON.stringify({n:'议定分工',r:'商议做法',line,a:[['propose','照料']]}),info.mode)
 const s=start(1,gen),p=s.t.people[0]
 await s.inspire('person',true,p)
 assert.equal(s.consultations[0].result,'started')
 assert.equal(s.stories().length,0)
 for(let i=0;i<175;i++)step(s)
 assert.equal(s.used,1)
 const event=s.stories().find(a=>a.kind==='dialogue').beats[0]
 assert.equal(event.line,line)
 assert.equal(event.actors[0],'A0')
 verify(s)
})
test('engine action gets a typed line, belongs to its speaker and cannot alter the response',async()=>{
 const lines=[],gen=async info=>{
  if(info.mode!=='speech')return []
  const body=chatPacket('deepseek',info,prompts,limits)
  assert.deepEqual(body.response_format,{type:'json_object'})
  const x=JSON.parse(body.messages[1].content)
  assert(!x.全局&&!x.其他人)
  lines.push(x)
  return readPlans('{"line":"我想先照料他们。","a":[["decline","照料"]]}',info.mode)
 }
 gen.supportsLines=true;gen.realmAuto=true
 const s=start(1,gen)
 s.setFrequency('events:3'+'0'.repeat(31))
 const cmd={goal:'story',source:'person',actor:'A0',topic:'person',plan:{name:'议定分工',why:'商议做法',steps:[['compose',[['propose','照料']]]]}}
 assert(issueAction(s.t,s.s,cmd).ok)
 for(let i=0;i<175;i++){step(s);if(s.thinking)await flush()}
 assert.equal(lines.length,1)
 assert.equal(lines[0].本人.id,'A0')
 assert.equal(lines[0].议题,'照料')
 assert.equal(s.stories().find(a=>a.kind==='dialogue').beats[0].line,'我想先照料他们。')
 assert(!s.traces.length)
 verify(s)
})
