// Offline integration. Keep the real opportunity selection, lifecycle and metering.
import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {Session} from './session.mjs'
import {issueAction} from './world.mjs'
import {convert,context} from './rules.mjs'
import shore from './fixtures/shore.json' with {type:'json'}
import {readPlans} from './compact.mjs'

const start=(generate,seed=763)=>new Session(seed,generate,true,{radius:128})
const step=(s,verb='',id='',dt=0)=>s.step({seq:s.seq+1,verb,id,dt})
const tick=s=>step(s,'','',.15873016)
const policy=(s,id)=>step(s,'ai-settings',id)
const snapshot=({mode,mask,enabled})=>({mode,mask,enabled})
function check(s,f,mode,mask,enabled){
 for(const source of [f.ai,s.budget()])assert.deepEqual(snapshot(source),{mode,mask,enabled})
}
function recorder(){
 const calls=[]
 const generate=async info=>{calls.push(info);return []}
 generate.realmAuto=true
 return {calls,generate}
}

test('settings and replay of a duplicate seq preserve the running world',()=>{
 const s=start(null),world=s.t
 check(s,tick(s),'medium',255,false)
 step(s,'select','A1')
 const time=s.t.time
 for(const [id,mode,mask] of [['low','low',7],['high','high',255],['custom:0','custom',0],
  ['custom:255','custom',255],['medium','medium',255],['custom:173','custom',173]]){
  const f=policy(s,id)
  check(s,f,mode,mask,false)
  assert.equal(s.t,world)
  assert.equal(s.t.time,time)
  assert.equal(s.selected,'A1')
  assert.equal(s.step({seq:s.seq,dt:0,verb:'ai-settings',id:'low'}),f)
 }
 for(const id of ['','bad','custom:','custom:-1','custom:256','custom:1.5','custom:1e2','custom:7x'])
  check(s,policy(s,id),'custom',173,false)
 policy(s,'high')
 step(s,'idea','person')
 s.oracle('你们要跨海')
 for(let i=0;i<220;i++)tick(s)
 assert.equal(s.budget().used,0)
 assert.equal(s.consultations.length,0)
})

test('zero mask blocks automatic work, including research, while manual requests still run',async()=>{
 const {generate,calls}=recorder(),s=start(generate)
 check(s,step(s),'medium',255,true)
 check(s,policy(s,'custom:0'),'custom',0,true)
 for(let i=0;i<230;i++)tick(s)
 s.oracle('你们要跨海')
 for(let i=0;i<100;i++)tick(s)
 assert.equal(calls.length,0)
 assert.equal(s.used,0)
 step(s,'idea','invention')
 await flush()
 assert.equal(calls.length,1)
 assert.equal(s.consultations[0].automatic,false)
 assert.equal(s.budget().generated,1)
})

test('low admits oracle research, disabling automation aborts it and ignores late output',async()=>{
 let finish,signal
 const s=start((info,sig)=>new Promise(resolve=>{signal=sig;finish=resolve}))
 policy(s,'low')
 s.oracle('你们要跨海')
 try{
  for(let i=0;i<180&&!signal;i++)tick(s)
  assert.ok(signal&&!signal.aborted)
  assert.equal(s.consultations[0].mode,'research')
  assert.equal(policy(s,'custom:0').busy,false)
  assert.ok(signal.aborted)
 }finally{
  finish?.([{name:'迟来指示',why:'了解环境',steps:[['compose',[['observe','天气']]]]}])
  await flush()
 }
 assert.equal(s.consultations[0].result,'expired')
 assert.equal(s.pending,null)
 assert.equal(s.used,1)
})

test('a real proposal reaches low and the negotiation bit, independently of personal tasks',async()=>{
 const plan=convert('person',readPlans(JSON.stringify({n:'议定分工',r:'商议做法',a:[['propose','照料']]}),'personal')[0])
 for(const [id,count] of [['low',1],['custom:1',1],['custom:16',0],['custom:0',0]]){
  const {generate,calls}=recorder(),s=start(generate,1)
  policy(s,id)
  const action=issueAction(s.t,s.s,{goal:'story',source:'person',actor:'A0',topic:'person',plan})
  assert.ok(action.ok,action.msg)
  for(let i=0;i<175;i++){tick(s);if(s.thinking)await flush()}
  const proposals=calls.filter(c=>c.state.trigger?.startsWith('有人提议'))
  assert.equal(proposals.length,count,id)
  if(count)assert.equal(s.consultations.find(c=>c.trigger?.startsWith('有人提议')).actor,'A1')
 }
})

test('custom:0 leaves feasibility decisions and their accounting intact',async()=>{
 const {generate,calls}=recorder()
 let decision
 generate.judge=async(req,signal,record)=>{decision=req;record({input:37});return 1}
 const s=start(generate)
 policy(s,'custom:0')
 s.oracle('你们要跨海')
 const cmd=s.choices(context(s.t,'','camp').request,shore.plans).find(c=>c.plan.steps[0][0]==='derive')
 assert.ok(cmd)
 const result=await s.assess(cmd,new AbortController())
 assert.equal(decision?.topic,'feasibility')
 assert.equal(result.ok,false)
 assert.equal(calls.length,0)
 assert.equal(s.budget().judged,1)
 assert.equal(s.budget().decisionInput,37)
 assert.equal(s.budget().generated,0)
})

test('non-DeepSeek generation retains normal automatic research under custom:0',async()=>{
 const {generate,calls}=recorder()
 generate.model='third-party-fixture'
 const s=start(generate)
 policy(s,'custom:0')
 s.oracle('你们要跨海')
 for(let i=0;i<180&&!calls.length;i++)tick(s)
 await flush()
 assert.equal(calls[0]?.mode,'research')
 assert.equal(s.consultations[0].automatic,true)
})

test('changing frequency while an automatic feasibility decision is in flight preserves it',async()=>{
 let finish,signal
 const generate=async()=>[shore.plans[2]]
 generate.judge=(req,sig)=>new Promise(resolve=>{signal=sig;finish=resolve})
 const s=start(generate)
 s.oracle('你们要跨海')
 tick(s)
 await flush()
 try{
  assert.ok(signal&&!signal.aborted)
  assert.equal(policy(s,'custom:0').busy,true)
  assert.equal(signal.aborted,false)
 }finally{
  finish?.(1)
  await flush()
 }
 assert.equal(s.consultations[0].result,'deferred')
 assert.equal(s.budget().judged,1)
 assert.equal(s.budget().generated,1)
})

// Position the world immediately before a known opportunity. Positive dt below
// one tick lets step() run its real dispatcher without overwriting the fixture.
const opportunities=[
 [2,'major','event',10,t=>{t.forest=22}],
 [4,'construction','invention',2,t=>{t.knowledge.pressure.water=3}],
 [8,'camp','camp',2,t=>{t.food=0}],
 [16,'personal','personal',7,()=>{}],
 [32,'knowledge','personal',1,t=>{
  t.knowledge.nextChoice=1
  t.knowledge.lab={visit:{day:1,until:4},history:[]}
  for(const p of t.people)p.know=[{id:1,until:4}]
 }],
 [64,'faith','faith',2,t=>{t.society.dawn=3;t.society.trust=30}],
 [128,'customs','custom',23,t=>{t.accepted=1}]
]
for(const [bit,category,mode,day,prepare] of opportunities){
 test('automatic opportunity bit '+bit+' '+mode,async()=>{
  for(const [id,expected] of [['custom:'+bit,1],['custom:'+(255^bit),0],['low',Number(bit<=4)]]){
   const {generate,calls}=recorder(),s=start(generate)
   policy(s,id)
   Object.assign(s.t,{day,food:50,wood:50})
   prepare(s.t)
   step(s,'','',.001)
   await flush()
   // Another permitted opportunity can replace a filtered-out topic.
   assert.equal(s.consultations.filter(c=>c.category===category).length,expected,id)
   assert.equal(calls.length,s.consultations.length)
   if(expected){
    assert.equal(calls[0].mode,mode,id)
    if(bit===32)assert.equal(calls[0].state.trigger,'邻族来访')
   }
  }
 })
}

test('frequency rises on identical daily camp opportunities with no new world ticks',async()=>{
 const counts=[]
 for(const id of ['low','medium','high']){
  const {generate,calls}=recorder(),s=start(generate)
  policy(s,id)
  s.t.food=0
  for(let day=2;day<=65;day++){
   s.t.day=day
   step(s,'','',.0001)
   await flush()
  }
  counts.push(calls.length)
 }
 const [low,medium,high]=counts
 assert.equal(low,0)
 assert.ok(medium>low&&high>medium&&high<=64,JSON.stringify(counts))
})

test('high samples additional completed local activity once, never once per frame',async()=>{
 for(const [id,expected] of [['low',0],['medium',0],['high',1],['custom:16',1],['custom:32',0]]){
  const {generate,calls}=recorder(),s=start(generate)
  policy(s,id)
  tick(s)
  const k=s.t.knowledge
  k.social??={}
  k.nextChoice=1
  k.social.recent=[{actor:'A0',day:1,id:'问候',result:'done'}]
  for(let i=0;i<6;i++){
   step(s,'','',.001)
   await flush()
  }
  assert.equal(calls.length,expected,id)
  if(expected)assert.equal(s.consultations[0].category,'personal')
 }
})

test('a new construction phase reaches low even without an oracle or settlement meeting',async()=>{
 for(const [id,expected] of [['low',2],['custom:4',2],['custom:8',0],['custom:0',0]]){
  const {generate,calls}=recorder(),s=start(generate)
  policy(s,id)
  const site={id:1,phase:0,placed:0,delivered:0,totalWood:3}
  s.t.projects=[site]
  for(const phase of [0,0,1,1]){
   site.phase=phase
   step(s,'','',.001)
   await flush()
  }
  assert.equal(calls.length,expected,id)
  assert.ok(s.consultations.every(c=>c.category==='construction'))
 }
})

test('one unchanging risk produces one automatic request and can recur after clearing',async()=>{
 const {generate,calls}=recorder(),s=start(generate)
 policy(s,'custom:2')
 Object.assign(s.t,{forest:18,food:50,wood:50})
 for(const [day,forest] of [[10,18],[11,22],[12,65],[13,25],[14,24]]){
  Object.assign(s.t,{day,forest})
  step(s,'','',.001)
  await flush()
 }
 assert.deepEqual(calls.map(c=>c.state.day),[10,13])
})
