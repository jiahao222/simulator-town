// Model adapters are in memory. The world clock, dispatcher and accounting are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {Session} from './session.mjs'
import {context} from './rules.mjs'
import shore from './fixtures/shore.json' with {type:'json'}
import {events} from './event-types.mjs'
import {parseFrequency,samples} from './frequency.mjs'

const frame=(s,verb='',id='',dt=0)=>s.step({seq:s.seq+1,dt,verb,id})
const genPolicy=(s,id)=>frame(s,'ai-settings',id).ai
const judgePolicy=(s,id)=>frame(s,'decision-settings',id).ai
const reading=({mode,mask,levels})=>[mode,mask,levels]
const decision=({decisionMode,decisionMask,decisionLevels})=>[decisionMode,decisionMask,decisionLevels]
const off='0'.repeat(32)
const one=(index,level=3)=>off.slice(0,index)+level+off.slice(index+1)
const expanded=mask=>Array.from({length:8},(_,i)=>mask&(1<<i)?'3333':'0000').join('')
function fixture({fail=false,auto=true}={}){
 const prompts=[],judgments=[]
 const gen=async info=>{prompts.push(info);return []}
 gen.model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
 gen.realmAuto=auto
 gen.judge=async(req,signal,record)=>{
  judgments.push(req)
  if(fail)throw Error('mock decision unavailable')
  record?.({input:11,output:1})
  return 0
 }
 return {s:new Session(763,gen,true,{radius:128}),prompts,judgments}
}
async function advance(s,steps,until=()=>false){
 for(let i=0;i<steps&&!until();i++){
  frame(s,'','',.3)
  await flush()
 }
}

test('saved event order and per-level sampling stay stable for both adapters',()=>{
 const ordered=[
  '提议回应 互助履约 争执和解 分工议事','气候灾害 伤病照料 敌袭防御 避险迁移',
  '营建工程 工具材料 科研试作 造船航行','食物饮水 采集搬运 储藏分配 聚落发展',
  '饮食休息 情绪性格 交友亲密 娱乐舞蹈','家庭生育 抚育教育 传授记忆 来访交流',
  '祭品献祭 祈愿信念 质疑抗拒 神谕神迹','习俗规则 交换借还 氏族关系 信任声望'
 ].join(' ').split(' ')
 assert.deepEqual(events,ordered)
 for(const fast of [false,true])for(let i=0;i<32;i++){
  const counts=[0,1,2,3].map(level=>{
   const policy=parseFrequency('events:'+one(i,level),fast)
   assert.equal(samples(policy,(i+1)%32,0,fast,true),false)
   return Array.from({length:100},(_,j)=>samples(policy,i,j/100,fast)).filter(Boolean).length
  })
  assert.equal(counts[0],0)
  assert.ok(counts[1]>0&&counts[1]<counts[2]&&counts[2]<100)
  assert.equal(counts[3],100)
 }
})

test('both policies start at medium and switch independently without resetting the world',()=>{
 const {s}=fixture(),world=s.t
 const initial=frame(s,'','',.3).ai,time=world.time
 assert.ok(initial.enabled&&initial.deepseek&&initial.decisionEnabled)
 assert.equal(initial.mode,'medium')
 assert.equal(initial.decisionMode,'medium')
 assert.equal(initial.mask,255)
 assert.equal(initial.decisionMask,255)
 for(const g of ['high','low','medium']){
  const before=decision(s.budget())
  const gen=genPolicy(s,g)
  assert.deepEqual(decision(gen),before)
  assert.equal(gen.mode,g)
  assert.match(gen.levels,/^[0-3]{32}$/)
  for(const j of ['low','high','medium']){
   const ai=judgePolicy(s,j)
   assert.deepEqual(reading(ai),reading(gen))
   assert.equal(ai.decisionMode,j)
   assert.match(ai.decisionLevels,/^[0-3]{32}$/)
   assert.deepEqual(decision(s.budget()),decision(ai))
   assert.deepEqual(reading(s.budget()),reading(ai))
  }
 }
 assert.equal(s.t,world)
 assert.equal(world.time,time)
})

test('legacy generation masks expand to four high slots per enabled group',()=>{
 const {s}=fixture()
 const baseline=decision(judgePolicy(s,'events:'+'0123'.repeat(8)))
 for(let mask=0;mask<=255;mask++){
  const ai=genPolicy(s,'custom:'+mask)
  assert.deepEqual(reading(ai),['custom',mask,expanded(mask)])
  assert.deepEqual(decision(ai),baseline)
 }
})

test('each event slot retains its own level and maps to the correct compatibility bit',()=>{
 const {s}=fixture()
 for(let i=0;i<32;i++)for(let level=1;level<=3;level++){
  const g=one(i,level),j=one(31-i,4-level)
  const before=decision(s.budget())
  assert.deepEqual(decision(genPolicy(s,'events:'+g)),before)
  const ai=judgePolicy(s,'events:'+j)
  assert.deepEqual(reading(ai),['custom',1<<(i>>2),g])
  assert.deepEqual(decision(ai),['custom',1<<((31-i)>>2),j])
 }
})

test('malformed settings never partially replace either policy',()=>{
 const {s}=fixture()
 genPolicy(s,'events:'+'1230'.repeat(8))
 const baseline=judgePolicy(s,'events:'+'0020'.repeat(8))
 for(const set of [genPolicy,judgePolicy]){
  for(const id of ['bad','custom:256','custom:-1','events:','events:'+off.slice(1),
    'events:'+off+'0','events:'+one(17,4),'events:'+one(3,' '),'events:'+one(31,'a')]){
   const ai=set(s,id)
   assert.deepEqual(reading(ai),reading(baseline),id)
   assert.deepEqual(decision(ai),decision(baseline),id)
  }
 }
})

test('automatic judgments run with DeepSeek disabled and keep a separate meter',async()=>{
 const {s,prompts,judgments}=fixture()
 genPolicy(s,'custom:0')
 judgePolicy(s,'high')
 await advance(s,500,()=>judgments.length>0)
 assert.ok(judgments.length>0)
 assert.equal(prompts.length,0)
 const ai=s.budget()
 assert.equal(ai.generated,0)
 assert.equal(ai.judged,judgments.length)
 assert.equal(ai.decisionInput,11*judgments.length)
 assert.equal(ai.used,ai.judged)
 assert.equal(ai.input,0)
 for(const request of judgments){
  assert.equal(request.topic,'person')
  assert.ok(events.includes(request.state.场景))
  assert.ok(request.candidates.length>=2&&request.candidates.length<=3)
  assert.ok(request.candidates.every(x=>typeof x==='string'))
 }
})

test('fast-forward suppresses both adapters and normal speed permits decisions again',async()=>{
 const {s,prompts,judgments}=fixture()
 genPolicy(s,'high')
 judgePolicy(s,'high')
 assert.equal(frame(s,'speed').speed,5)
 await advance(s,100)
 assert.equal(prompts.length+judgments.length,0)
 assert.equal(s.used,0)
 genPolicy(s,'events:'+off)
 assert.equal(frame(s,'speed').speed,1)
 await advance(s,500,()=>judgments.length>0)
 assert.ok(judgments.length)
 assert.equal(prompts.length,0)
})

test('disabled decisions permit DeepSeek and skip even a valid feasibility check',async()=>{
 const {s,prompts,judgments}=fixture()
 genPolicy(s,'high')
 judgePolicy(s,'events:'+off)
 s.oracle('你们要跨海')
 const cmd=s.choices(context(s.t,'','camp').request,shore.plans).find(c=>c.plan.steps[0][0]==='derive')
 assert.ok(cmd)
 assert.ok((await s.assess(cmd,new AbortController())).ok)
 await advance(s,230)
 assert.equal(judgments.length,0)
 assert.ok(prompts.some(r=>r.mode==='research'))
 assert.equal(s.budget().judged,0)
})

test('failed fast decisions leave the world running without a paid generation fallback',async()=>{
 const {s,prompts,judgments}=fixture({fail:true})
 genPolicy(s,'events:'+off)
 judgePolicy(s,'high')
 await advance(s,500,()=>judgments.length>0)
 assert.ok(judgments.length)
 const time=s.t.time
 await advance(s,15)
 assert.ok(s.t.time>time)
 assert.ok(!frame(s).busy)
 assert.equal(prompts.length,0)
 assert.equal(s.budget().decisionInput,0)
 assert.equal(s.budget().unmeteredDecision,judgments.length)
})

test('a disabled pair or a disabled automatic scheduler makes no requests',async()=>{
 for(const auto of [true,false]){
  const {s,prompts,judgments}=fixture({auto})
  genPolicy(s,auto?'events:'+off:'high')
  judgePolicy(s,auto?'events:'+off:'high')
  await advance(s,320)
  assert.equal(prompts.length+judgments.length,0)
  assert.equal(s.used,0)
 }
})

test('construction and tools occupy different slots even though both map to mask 4',async()=>{
 for(const [slot,count] of [[8,1],[9,0],[10,0],[11,0]]){
  const {s,prompts,judgments}=fixture()
  genPolicy(s,'events:'+one(slot))
  judgePolicy(s,'events:'+off)
  s.t.projects=[{id:1,phase:0,placed:0,delivered:0,totalWood:3}]
  for(let i=0;i<3;i++){
   frame(s,'','',.001)
   await flush()
  }
  assert.equal(prompts.length,count,'slot '+slot)
  assert.equal(judgments.length,0)
 }
})

test('decision sampling increases across presets on the same seed with DeepSeek off',async()=>{
 const counts=[]
 for(const preset of ['low','medium','high']){
  const {s,prompts,judgments}=fixture()
  genPolicy(s,'events:'+off)
  judgePolicy(s,preset)
  await advance(s,1000)
  counts.push(judgments.length)
  assert.equal(prompts.length,0)
 }
 assert.ok(counts[0]<counts[1]&&counts[1]<counts[2],JSON.stringify(counts))
})

test('only eating and resting selected for judgment still produces decisions without generation',async()=>{
 const {s,prompts,judgments}=fixture()
 const ai=judgePolicy(s,'events:'+one(16))
 assert.deepEqual(decision(ai),['custom',16,one(16)])
 genPolicy(s,'events:'+off)
 await advance(s,500,()=>judgments.length>0)
 assert.ok(judgments.length)
 assert.ok(judgments.every(r=>r.state.场景==='饮食休息'))
 assert.equal(prompts.length,0)
})
