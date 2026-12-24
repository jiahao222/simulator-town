import assert from 'node:assert/strict'
import {chatPacket,correction,readPlans} from './compact.mjs'
import {Session} from './session.mjs'
import {planner} from './planner.mjs'
import {convert,context,limits} from './rules.mjs'
import {issueAction,replaySaveSync,socialReport} from './world.mjs'
import prompts from './prompts.json' with {type:'json'}
const sketch={n:'试编小筏',r:'观察浮力',t:['漂浮'],i:[['木材',1,'份']],v:[['浮力',3,'千克']],s:[2,1,22],p:[10,10,6,15]}
const short={n:'看看木料',r:'核实材质',a:[['inspect','木材','硬度']]}
const plans=(mode,item,target)=>readPlans(JSON.stringify(item),mode,target)
const fixture=generate=>new Session(6,generate,true,{radius:128})
const tick=(s,n=1)=>{for(let i=0;i<n;i++){s.t.tick(1/30);s.s.step(s.t)}}
const frame=(s,verb='',id='')=>s.step({seq:s.seq+1,dt:.1,verb,id})
const reply=x=>Response.json({usage:{prompt_tokens:100,completion_tokens:12},choices:[{message:{content:JSON.stringify(x)}}]})
for(const [topic,raw,target] of [
 ['faith',{n:'祈晴',r:'守好余粮',v:'grain'}],
 ['custom',{n:'尊师',r:'不忘传授',on:{learn:[['actor','师恩','peer',1]]}}],
 ['event',{n:'干风',r:'林地稀少',a:[['slow','travel',1]],d:3}],
 ['invention',{n:'盛水篮',r:'先备清水',m:'reed',p:[4,6,5,8],h:'strap',s:'resin',t:['容器','便携']},'water']
]){
 const plan=plans(topic,raw,target)[0]
 assert(convert(topic,plan),topic)
 if(target)assert.deepEqual(plan.steps[1],['fetch'])
}
{
 const s=fixture()
 for(const topic of ['person','camp','research']){
  if(topic==='research')s.oracle('你们要跨海')
  const {info}=context(s.t,'A0',topic==='research'?'camp':topic,true)
  const packet=chatPacket('deepseek',info,prompts,limits)
  const original=chatPacket('deepseek',{...info,mode:null},prompts,limits)
  assert(packet.max_tokens<original.max_tokens)
  const size=b=>b.messages.reduce((n,m)=>n+m.content.length,0)
  assert(size(packet)<size(original)*.5)
  if(topic==='person')assert(!packet.messages[1].content.includes('木材'))
  if(topic==='research')assert(packet.messages[1].content.includes('你们要跨海'))
 }
 assert.throws(()=>plans('personal',{...short,actor:'A1'}))
 assert.throws(()=>plans('personal',['查验','出门','select','K1']))
 assert(!s.choices({topic:'camp'},plans('camp',{...short,a:[['imprint',1]]})).length)
 assert.deepEqual(plans('personal',{}),[])
 const patch=correction({mode:'research',topic:'camp'},plans('research',sketch))
 assert.deepEqual(patch.apply([20]),[])
 assert.deepEqual(patch.apply([1,2]),[])
 assert.deepEqual(patch.apply([{quantity:99}]),[])
 assert.equal(patch.apply([5])[0].steps[0][1].skill[2],5)
}
{
 const frames=[]
 const gen=planner({FJORD_AI_URL:'https://example.invalid/v1'},async(url,o)=>{
  const body=JSON.parse(o.body);frames.push(body)
  return reply(frames.length===1?sketch:[5])
 })
 const s=fixture(gen);s.oracle('你们要跨海')
 await s.inspire('camp',true)
 assert.equal(s.calls.generated,2);assert.equal(s.calls.input,200);assert.equal(s.calls.output,24)
 assert.equal(frames[1].max_tokens,48)
 assert(!frames[1].messages[1].content.includes('木材'))
 assert(!frames[1].messages[1].content.includes('跨海'))
 assert.equal(s.t.errands.active[0].design.skill[2],5)
 tick(s,1100)
 const r=replaySaveSync(JSON.parse(s.save().json));assert(r.ok)
 assert.deepEqual(socialReport(r.t),socialReport(s.t))
}
{
 const sent=[]
 let finish
 const gen=async info=>{sent.push(info);return new Promise(resolve=>{finish=resolve})}
 gen.realmAuto=true
 const s=fixture(gen)
 const act=issueAction(s.t,s.s,{goal:'story',source:'settlement',topic:'camp',plan:plans('camp',short)[0]})
 assert(act.ok)
 for(let i=0;i<300&&act.p.pursuit;i++)tick(s)
 frame(s);assert.equal(sent.length,1)
 assert.equal(sent[0].mode,'personal')
 assert.equal(sent[0].state.social.notes[0][1],'枝材')
 for(let i=0;i<10;i++)frame(s)
 assert.equal(sent.length,1)
 frame(s,'select','A2');assert.equal(s.selected,'A2')
 finish(plans('personal',{n:'复习旧法',r:'不要忘记',a:[['select','最近'],['review']]}))
 await new Promise(r=>setImmediate(r))
 assert(!s.thinking&&!s.pending)
 assert.equal(s.consultations[0].result,'expired')
 assert(!s.t.knowledge.social.saved.复习旧法)
 frame(s,'speed');for(let i=0;i<80;i++)frame(s)
 assert.equal(sent.length,1)
}
console.log('Compact API: roles, reduced input, data-only patch, real movement, cancellation and replay OK')
