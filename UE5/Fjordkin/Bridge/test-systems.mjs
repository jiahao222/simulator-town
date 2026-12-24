import assert from 'node:assert/strict'
import {once} from 'node:events'
import {bridge} from './server.mjs'
import {Session} from './session.mjs'
import {planner} from './planner.mjs'
import {context,rules,convert,limits} from './rules.mjs'
import {campPoint,replaySaveSync,normalizeAction,issueAction,cancelAction,tickConflict} from './world.mjs'

const game=(generator=null)=>{
 const g=new Session(763,generator),t=g.t
 const act=(verb='',id='',path=[],dt=0,plan)=>g.step({verb,id,path,plan,seq:g.seq+1,dt})
 const run=n=>{for(let i=0;i<n;i++)act('','',[],.25)}
 function verify(){
  const save=g.save()
  assert(save.ok,save.message)
  const copy=replaySaveSync(JSON.parse(save.json))
  assert(copy.ok,copy.message)
  assert(g.s.replay(t).ok)
 }
 return {g,t,act,run,verify}
}
const env={FJORD_AI_URL:'https://example.invalid/v1',FJORD_AI_KEY:'test-token'}
const reply=plans=>Response.json({usage:{prompt_tokens:107,completion_tokens:63,prompt_cache_hit_tokens:82},
 choices:[{message:{content:JSON.stringify({plans})}}]})
const prompts=new Set()
for(const [topic,{plans}] of Object.entries(rules.examples)){
 const gen=planner(env,async (url,opt)=>{
  const body=JSON.parse(opt.body)
  assert.equal(body.max_tokens,limits[topic])
  assert.equal(body.messages.length,2)
  assert.equal(body.stream,false)
  assert(!body.messages[1].content.includes(env.FJORD_AI_KEY))
  prompts.add(body.messages[0].content)
  return reply(plans)
 })
 const {t,g,act,run,verify}=game(gen)
 if(topic==='faith'){
  await g.inspire(topic);assert.equal(g.used,0)
  act('speed');run(306);act('speed')
 }
 if(topic==='person')act('select','A1')
 const before=JSON.stringify(t.knowledge)
 await g.inspire(topic)
 assert.equal(g.pending?.topic,topic,g.message)
 assert.equal(g.budget().cached,82)
 assert.equal(JSON.stringify(t.knowledge),before)
 const pending=act().preview
 assert(pending.valid&&pending.atoms.length)
 assert.equal(act('ok').feedback,'done')
 if(topic==='faith')assert.equal(t.sanctum.vow,'grain')
 if(topic==='custom')assert.equal(t.knowledge.customs.laws.at(-1).name,plans[0].name)
 if(topic==='event'){
  assert.equal(t.knowledge.event.name,plans[0].name)
  act('speed');run(80)
  assert(!t.knowledge.event)
  assert(t.knowledge.history[0].loss.berries>0)
 }
 if(['invention','camp','person'].includes(topic)){
  if(topic==='invention')assert.equal(pending.atoms.length,15)
  run(610)
  assert(t.errands.history.some(e=>e.result==='done'))
  if(topic==='invention')assert(t.knowledge.drawn>0)
 }
 verify()
 assert(!convert(topic,{...plans[0],price:0}))
}
assert.equal(prompts.size,6)
for(const topic of Object.keys(limits)){
 for(const op of ['power','summon','give','hand','cast','kill','set','load','skill','move','vow'])
  assert(!convert(topic,{name:'私设命令',why:'测试边界',steps:[[op,'wood',2]]}))
}
{
 const requests=[]
 const gen=planner({...env,FJORD_DECISION_URL:'http://127.0.0.1:3456',FJORD_DECISION_KEY:'dummy'},async(url,o)=>{
  const body=JSON.parse(o.body)
  requests.push(body)
  if(body.questions){
   assert.equal(o.headers.Authorization,'Bearer dummy')
   assert.deepEqual(Object.keys(body.questions.pick.criteria),['p0','p1'])
   assert(!JSON.stringify(body.questions).includes('伪造'))
   return Response.json({answers:{pick:{choice:'p1'}}})
  }
  return reply([{name:'伪造神力',why:'企图越权',steps:[['power','ward']]},rules.examples.camp.plans[0],rules.examples.person.plans[0]])
 })
 const {g,act,verify}=game(gen)
 await g.inspire('camp')
 assert.equal(g.pending.plan.name,rules.examples.person.plans[0].name)
 assert.equal(g.budget().used,2)
 for(let i=1;i<=6;i++){
  act('cancel');await g.inspire('camp')
  assert.equal(g.pending.plan.name,rules.examples.person.plans[0].name)
  assert.equal(requests.length,2*(i+1))
 }
 assert.equal(g.used,14)
 verify()
}
{
 const gen=async()=>[rules.examples.camp.plans[0],rules.examples.person.plans[0]]
 gen.judge=async()=>{throw Error('offline')}
 const {g,act}=game(gen)
 await g.inspire('camp');assert.equal(g.consultations[0].decision,'fallback')
 assert(g.pending);act('cancel')
 const pending=g.inspire('camp');act('speed');await pending
 assert(!g.pending);assert.equal(g.calls.judged,1)
}
{
 const automatic=async()=>[]
 automatic.auto=true
 const {g,act,run}=game(automatic)
 act('speed');run(150);assert.equal(g.used,0)
 act('speed');run(500)
 await Promise.resolve()
 assert.equal(g.used,1);assert(g.consultations[0].automatic)
}
console.log('All six prompts, canonical plans, execution, budget, fast mode and constrained judge OK.')
const fire=[-52,52]
function bundle(act){act('grab','wood');assert.equal(act('drop','wood',[fire]).feedback,'done')}
const route=op=>({name:'转运干柴',why:'把干柴放到合适的地方。',steps:[[op,'wood',1]]})
for(const interrupted of [false,true]){
 const {act,t,run,verify}=game()
 assert.equal(act('plan','camp',[],0,route('store')).feedback,'reject')
 for(let i=0;i<3;i++)bundle(act)
 const pre=act('plan','camp',[],0,route('store')).preview
 assert.deepEqual(pre.atoms.map(s=>s.op),['move','skill','load','move','deliver'])
 act('ok')
 for(let i=0;i<80&&!t.errands.active[0]?.freight;i++)run(1)
 const carrier=t.people.find(p=>p.errand?.freight)
 assert(carrier?.carry);assert.equal(t.knowledge.customs.stock.wood,0)
 if(interrupted){
  const wood=t.wood;cancelAction(t,carrier);assert.equal(t.wood,wood+1)
  cancelAction(t,carrier);assert.equal(t.wood,wood+1)
 }else{
  run(55);assert.equal(t.knowledge.customs.stock.wood,1)
  act('plan','camp',[],0,route('withdraw'));assert.equal(act('ok').feedback,'done')
  run(103);assert.equal(t.knowledge.customs.stock.wood,0)
  assert.equal(t.errands.history.filter(h=>h.goal==='transfer'&&h.result==='done').length,2)
  verify()
 }
}
{
 const {act,t,g,verify}=game()
 const berries=t.field.nodes.find(n=>n.id==='berries'),old=berries.stock,food=t.food
 const path=[campPoint(berries)]
 assert.equal(act('bloom','',path).preview.price,0)
 act('cancel');assert.equal(berries.stock,old)
 act('bloom','',path);assert.equal(act('ok').effect.kind,'bloom')
 assert.equal(berries.stock,Math.min(berries.max,old+2));assert.equal(t.food,food)
 assert.equal(act('bloom','',path).feedback,'reject')
 assert.equal(act('power','kindle').feedback,'reject')
 act('grab','spring');act('drop','spring',[fire])
 g.transcript('点火','');act('cancel');assert.equal(t.knowledge.hands.fire,0)
 act('power','kindle');assert.equal(act('ok').effect.kind,'kindle')
 assert.equal(t.knowledge.hands.fire,1)
 assert.equal(act('power','ward').feedback,'reject')
 assert.equal(t.sanctum.spent,0)
 verify()
}
{
 const {act,t,g,run,verify}=game()
 act('speed')
 for(let i=0;i<630&&t.rank<3;i++){run(1);if(t.pending){act('accept');act('ok')}}
 assert.equal(t.accepted,2);assert.equal(t.rank,3)
 const before=t.power
 act('power','ward')
 assert(!issueAction(t,g.s,{...g.pending,price:0}).ok)
 assert(!normalizeAction({...g.pending,source:'model'}))
 assert.equal(act('ok').feedback,'done')
 assert.equal(act('power','ward').feedback,'reject')
 assert.equal(act('gale','',[campPoint(t.people[1])]).preview.price,5)
 assert.equal(act('ok').effect.kind,'gale')
 assert.equal(t.power,before-12);assert.equal(t.sanctum.spent,12)
 const h=t.knowledge.hands
 assert(h.gale.actors.includes('A1'));assert.equal(h.ward.factor,.5)
 assert.equal(h.powers.length,2)
 run(52);assert(!h.ward&&!h.gale)
 verify()
}
{
 const {g,t,act,verify}=game()
 const fireLaw={name:'重燃的记忆',why:'记住每次在湿柴上燃起的火。',on:{kindle:[['camp','火种','camp',1]]}}
 assert(!convert('custom',{...fireLaw,on:{kindle:[['camp','民心','camp',1,'camp','火种','camp',1]]}}))
 assert.equal(act('plan','custom',[],0,fireLaw).feedback,'ready')
 act('ok')
 act('grab','spring');act('drop','spring',[fire])
 act('power','kindle');act('cancel')
 assert(!t.knowledge.customs.facts.some(f=>f.tag==='火种'))
 act('power','kindle');act('ok')
 assert.equal(t.knowledge.customs.facts.find(f=>f.tag==='火种')?.value,1)
 assert.equal(g.traces[0].atoms[0].op,'bind')
 verify()
}
{
 const attack=guarded=>{
  const {t}=game()
  t.level=2;t.war.contact=true;t.food=20;t.wood=20
  if(guarded)t.knowledge.hands={ward:{end:t.time+12,factor:.5,resist:.5}}
  t.war.units=[{kind:'raider',x:0,y:0,tx:0,ty:0,hp:70,maxHp:70,attack:0,hit:0,cooldown:0,dead:0,wait:0,id:86}]
  tickConflict(t,.04)
  return [t.war.lostFood,t.war.lostWood,t.war.damageTaken]
 }
 const plain=attack(false)
 assert(plain.every(n=>n>0))
 assert.deepEqual(attack(true),plain.map(n=>n*.5))
}
console.log('Cargo in transit, interruption, storage, paid and free powers, offering progression and replay OK.')
const token='test-example-session-key-only-32'
const server=bridge(token,763,true)
server.listen(0,'127.0.0.1');await once(server,'listening')
try{
 const url='http://127.0.0.1:'+server.address().port
 const send=(path,body,key=token)=>fetch(url+path,{headers:{'x-fjord-session':key},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 assert.equal((await send('/v1/capabilities',null,'bad')).status,403)
 assert.equal((await (await send('/v1/capabilities')).json()).version,1)
 assert.equal((await send('/v1/context/faith')).status,409)
 assert.equal((await send('/v1/context/invention')).status,200)
 const packet={seq:1,dt:0,verb:'plan',id:'invention',plan:rules.examples.invention.plans[0]}
 assert.equal((await send('/step',{...packet,power:5})).status,400)
 const first=await (await send('/step',packet)).json()
 assert(first.pending&&first.preview.atoms.length===15)
 assert.deepEqual(await (await send('/step',packet)).json(),first)
 const confirm=await (await send('/step',{seq:2,dt:0,verb:'ok'})).json()
 assert.equal(confirm.feedback,'done')
 const report=await (await send('/v1/report')).json()
 assert.equal(report.active.length,1);assert.equal(report.ai.used,0)
}finally{server.close();server.closeAllConnections()}
console.log('API capabilities, context gates, external preview, idempotency, confirmation and audit OK.')

