import assert from 'node:assert/strict'
import {once} from 'node:events'
import {bridge} from './server.mjs'
import {Session} from './session.mjs'
import {replaySaveSync} from './world.mjs'
const s=new Session()
let seq=0
const step=(verb='',id='',dt=.1)=>s.step({seq:++seq,dt,verb,id})
for(const person of s.t.people)assert.equal(step('select',person.life.id,0).selected,person.life.id)
step('select','A1',0)
assert(step('ok','',0).pending);step('cancel','',0);assert.equal(s.t.knowledge.grace?.count||0,0)
s.transcript('赐福选中的人','A1')
assert.equal(s.pending?.price,0)
const first=step('ok','',0)
assert.equal(first.people[1].active,true)
assert.equal(s.step({seq,dt:.2,verb:'ok'}),first)
assert.equal(s.t.knowledge.grace.count,1)
assert.equal(step('grace').pending,false)
s.transcript('让他去取两次水','A1')
assert.equal(s.pending?.actor,'A1');step('ok')
const clips=new Set(),props=new Set(),tasks=new Set()
for(let i=0;i<1350;i++){
 const r=step(),p=r.people.find(a=>a.id==='A1')
 assert(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.phase))
 clips.add(p.clip);props.add(p.prop);tasks.add(p.task.split(' ')[0])
 if(p.clip==='Draw')assert.equal(p.prop,'bucket')
 if(p.task==='背回营地')assert.equal(p.prop,'bucket')
 if(p.task==='负水回营')assert(p.filled)
}
for(const name of ['Work','Draw','Carry','Walk'])assert(clips.has(name))
for(const name of ['bundle','bucket'])assert(props.has(name))
assert.equal(s.t.errands.history.filter(r=>r.goal==='water'&&r.result==='done').length,2)
assert(s.t.knowledge.customs.log.some(r=>r.event==='water'&&r.changes.some(c=>JSON.stringify(c).includes('民心'))))
const save=s.save();assert(save.ok);assert(replaySaveSync(JSON.parse(save.json)).ok)
console.log([...tasks].join(' → '),'\nTwo deliveries, reciprocity, voice command routing and save replay OK.')
step('pause');const now=s.t.time;step();assert.equal(now,s.t.time)
const key='test-only-isolated-loopback-token'
const http=bridge(key);http.listen(0,'127.0.0.1')
await once(http,'listening')
try{
 const url='http://127.0.0.1:'+http.address().port
 const send=(obj,token=key)=>fetch(url+'/step',{method:'POST',headers:{'x-fjord-session':token},body:JSON.stringify(obj)})
 assert.equal((await send({},'x')).status,403)
 assert.equal((await send({seq:2,dt:0})).status,400)
 let one={seq:1,dt:.1,verb:'select',id:'A1'}
 const response=await (await send(one)).json();assert.equal(response.selected,'A1')
 assert.deepEqual(await (await send(one)).json(),response)
 assert.equal((await send({seq:2,dt:.1,verb:'ok'})).status,200)
 console.log('Local HTTP protocol, state ordering and duplicate suppression OK.')
}finally{http.close()}
// No external model call. Simulate a compatible gateway with one unexecutable plan and one legal one.
import {planner} from './planner.mjs'
let calls=0
const generation=planner({FJORD_AI_URL:'http://127.0.0.1:9981/v1'},async(url,options)=>{
 ++calls
 assert.equal(url.pathname,'/v1/chat/completions')
 const body=JSON.parse(options.body)
 assert.equal(body.thinking.type,'disabled')
 assert.equal(body.max_tokens,420)
 assert(JSON.parse(body.messages[1].content).actor)
 const plans=[{name:'虚构物资',why:'直接添加',steps:[['give','gold',44]]},{name:'捡些柴火',why:'篝火边留些干枝',steps:[['collect','wood',1]]}]
 return Response.json({choices:[{message:{content:JSON.stringify({plans})}}]})
})
const council=new Session(763,generation)
council.selected='A1'
await council.inspire()
assert.equal(council.pending?.plan?.name,'捡些柴火')
assert(!council.t.people[1].errand)
council.confirm()
assert(council.t.people[1].errand)
await council.inspire()
assert.equal(calls,2)
council.speed=5
await council.inspire()
assert.equal(calls,2)
council.speed=1
for(let i=0;i<10;i++){council.control('cancel');await council.inspire()}
assert.equal(calls,12)
assert.equal(council.budget().used,12)
assert(!('left' in council.budget())&&!('limit' in council.budget()))
const delayed=new Session(763,async()=>{await new Promise(resolve=>setTimeout(resolve,5));return []})
const query=delayed.inspire()
delayed.control('cancel')
await query
assert.equal(delayed.pending,null);assert.equal(delayed.message,'已取消')
console.log('Mock planner, feasibility, confirmation, fast mode, uncapped usage and cancellation OK.')
