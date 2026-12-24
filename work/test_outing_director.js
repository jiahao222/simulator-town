import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {fieldOptions} from './field.js'
import {createOutingDirector,REQUEST_GAP_MS} from './outingDirector.js'

const DT=1/30
const SITES=['berries','wood','herbs']
const clone=o=>JSON.parse(JSON.stringify(o))
const flush=()=>new Promise(r=>setImmediate(r))
const tickTo=(t,pred,max=20000)=>{
 let n=0
 while(!pred(t)&&n++<max)t.tick(DT)
 assert.ok(pred(t),'等待条件未在步数预算内到达')
 return n
}
const ready=t=>tickTo(t,()=>fieldOptions(t).length>0)
const stepTime=(t,sec=.35)=>{const n=Math.ceil(sec/DT);for(let i=0;i<n;i++)t.tick(DT)}
const stubStudy=()=>{
 const events=[]
 return {events,record(t,type,data){
  assert.equal(type,'outing')
  events.push({step:0,type,data:clone(data)})
  return true
 }}
}
function deferredSend(){
 let resolve,reject
 const call={called:0}
 const send=(url,init)=>{
  call.called++;call.url=url;call.init=init
  return new Promise((res,rej)=>{
   resolve=v=>res({ok:true,json:async()=>v})
   reject=rej
   init.signal?.addEventListener('abort',()=>rej(new Error('aborted')))
  })
 }
 return {send,call,resolve:v=>resolve(v),reject:e=>reject(e)}
}
const makeDirector=(t,study,readConfig,opts={})=>{
 const clock=opts.clock??{v:1000}
 const director=createOutingDirector(t,study,readConfig,{send:opts.send??(async()=>({ok:true,json:async()=>({})})),now:()=>clock.v})
 return {director,clock}
}

// 1. 默认不启用模型 走本地首选 记录 outing
{
 const t=new Tribe(763,'origins'),study=stubStudy()
 let sends=0
 const {director}=makeDirector(t,study,()=>null,{send:async()=>{sends++;return{ok:true,json:async()=>({})}}})
 const opts=(ready(t),fieldOptions(t))
 assert.equal(opts.length>0,true)
 assert.equal(t.field.task,null,'t.tick 本身不会出发')
 director.tick()
 assert.equal(sends,0,'默认配置不应请求模型')
 assert.equal(director.status.enabled,false)
 assert.equal(director.status.used,0)
 assert.ok(t.field.task&&t.field.task.source==='local')
 assert.equal(t.field.task.actor,opts[0].actor)
 assert.equal(t.field.task.site,opts[0].site)
 assert.deepEqual(study.events[0].data,{site:opts[0].site,actor:opts[0].actor,source:'local'})
 director.cancel()
 console.log('PASS 默认本地出行 无模型请求')
}

// 2. 显式启用 请求体真实字段 以及 settings 白名单
{
 const modes=[
  {raw:{mode:'chat',base:'https://example.invalid/v1',key:'sk-chat',model:'m1',jsonMode:false,extra:'隐藏',judge:'jev',judgeKey:'jk'},
   clean:{mode:'chat',base:'https://example.invalid/v1',key:'sk-chat',model:'m1',jsonMode:false}},
  {raw:{mode:'judge',judge:'subq',judgeKey:'jk',judgeModel:'jm',key:'sk-chat',base:'x',model:'m1',extra:'隐藏'},
   clean:{mode:'judge',judgeKey:'jk',judge:'subq',judgeModel:'jm'}},
  {raw:{mode:'server',key:'sk-chat',judge:'jev',judgeKey:'jk',base:'x',model:'m1',extra:'隐藏'},
   clean:{mode:'server'}}
 ]
 for(const {raw,clean} of modes){
  const t=new Tribe(763,'origins'),study=stubStudy()
  ready(t)
  const opts=fieldOptions(t),before={population:t.count,day:t.day,stage:t.stageName,season:t.season.name,
   food:Math.floor(t.food),wood:Math.floor(t.wood),herb:Math.floor(t.sanctum.bag.herb),water:t.field.water}
  let captured=null
  const {director,clock}=makeDirector(t,study,()=>({settings:raw,intent:'多采野莓'}),{
   send:async(url,init)=>{captured={url,init,body:JSON.parse(init.body)};return{ok:true,json:async()=>({site:'wait'})}}
  })
  director.configure(true)
  director.tick()
  assert.equal(captured.url,'/outing')
  assert.equal(captured.init.method,'POST')
  assert.equal(captured.init.cache,'no-store')
  assert.equal(captured.init.headers['Content-Type'],'application/json')
  assert.ok(captured.init.signal instanceof AbortSignal)
  const body=captured.body
  assert.deepEqual(Object.keys(body).sort(),['day','food','herb','intent','options','population','season','settings','stage','water','wood'])
  assert.deepEqual({population:body.population,day:body.day,stage:body.stage,season:body.season,
   food:body.food,wood:body.wood,herb:body.herb,water:body.water},before)
  assert.deepEqual(body.options,opts)
  assert.equal(body.intent,'多采野莓')
  assert.deepEqual(body.settings,clean,'settings 必须按模式白名单裁剪')
  assert.equal(JSON.stringify(body).includes('隐藏'),false)
  assert.equal(clock.v,1000)
  await flush()
  stepTime(t)
  director.tick()
  assert.equal(director.status.used,1)
  assert.equal(director.status.busy,false)
  assert.equal(t.field.task,null)
  assert.deepEqual(study.events.at(-1).data,{site:'wait',actor:-1,source:'model'})
  director.cancel()
 }
 // 无配置时明确回退本地
 {
  const t=new Tribe(763,'origins'),study=stubStudy()
  ready(t)
  let sends=0
  const {director}=makeDirector(t,study,()=>null,{send:async()=>{sends++;return{ok:true,json:async()=>({})}}})
  director.configure(true)
  director.tick()
  assert.equal(sends,0)
  assert.match(director.status.note,/模型暂不可用/)
  assert.equal(t.field.task.source,'local')
  assert.equal(study.events.at(-1).data.source,'local')
  director.cancel()
 }
 console.log('PASS 显式启用 请求体字段 settings 白名单 无配置回退')
}

// 3. 模型可选 wait
{
 const t=new Tribe(763,'origins'),study=stubStudy()
 ready(t)
 const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{
  send:async()=>({ok:true,json:async()=>({site:'wait'})})
 })
 director.configure(true)
 director.tick()
 assert.equal(t.field.task,null,'响应尚未解析时不应 apply')
 await flush()
 stepTime(t)
 director.tick()
 assert.equal(t.field.task,null,'wait 不启动外出任务')
 assert.ok(t.field.next+1e-8>=t.time+30)
 assert.equal(t.field.history[0].site,'wait')
 assert.equal(t.field.history[0].actor,-1)
 assert.equal(t.field.history[0].source,'model')
 assert.deepEqual(study.events.at(-1).data,{site:'wait',actor:-1,source:'model'})
 assert.equal(director.status.picked,1)
 assert.match(director.status.note,/维持/)
 assert.equal(clock.v,1000)
 director.cancel()
 console.log('PASS 模型可选 wait 不产生外出')
}

// 4. 非法返回与超时转回本地
{
 for(const bad of [{site:'bogus'},{site:'wait',extra:1},{site:'berries',note:'控制全村'}]){
  const t=new Tribe(763,'origins'),study=stubStudy()
  ready(t)
  const opts=fieldOptions(t)
  const response=bad.site==='berries'&&!opts.some(o=>o.site==='berries')?{site:'bogus'}:bad
  const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{
   send:async()=>({ok:true,json:async()=>response})
  })
  director.configure(true)
  director.tick()
  await flush()
  stepTime(t)
  director.tick()
  assert.ok(t.field.task&&t.field.task.source==='local','非法返回应回退本地')
  assert.equal(t.field.task.actor,opts[0].actor)
  assert.equal(study.events.at(-1).data.source,'local')
  assert.match(director.status.note,/未给出有效选择/)
  assert.equal(director.status.picked,0)
  assert.equal(clock.v,1000)
  director.cancel()
 }
 {
  const t=new Tribe(763,'origins'),study=stubStudy()
  ready(t)
  const opts=fieldOptions(t)
  const deferred=deferredSend()
  const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{send:deferred.send})
  director.configure(true)
  director.tick()
  assert.equal(deferred.call.called,1)
  assert.equal(director.status.busy,true)
  clock.v+=12001
  stepTime(t)
  director.tick()
  assert.equal(deferred.call.init.signal.aborted,true,'超时应中止请求')
  assert.equal(director.status.busy,false)
  assert.ok(t.field.task&&t.field.task.source==='local','超时应交回本地')
  assert.equal(t.field.task.actor,opts[0].actor)
  assert.equal(study.events.at(-1).data.source,'local')
  assert.match(director.status.note,/情况有变/)
  deferred.resolve({site:'wait'})
  await flush()
  director.cancel()
 }
 console.log('PASS 非法返回与超时转回本地')
}

// 5. 过期玩家命令优先 不应用陈旧模型选择
{
 const t=new Tribe(763,'origins'),study=stubStudy()
 ready(t)
 const oldOpt=fieldOptions(t)[0]
 const deferred=deferredSend()
 const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{send:deferred.send})
 director.configure(true)
 director.tick()
 const rev=t.field.revision
 t.direct(new Set([oldOpt.actor]),4)
 assert.notEqual(t.field.revision,rev,'玩家指引应使林野版本过期')
 deferred.resolve({site:oldOpt.site})
 await flush()
 stepTime(t)
 director.tick()
 assert.equal(t.field.task.source,'local')
 assert.notEqual(t.field.task.actor,oldOpt.actor,'不应抢回已被玩家指引的族人')
 const p=t.people[oldOpt.actor]
 assert.equal(p.job,4)
 assert.ok(p.until>t.time,'玩家指引仍有效')
 assert.ok(!p.outing)
 assert.equal(study.events.at(-1).data.source,'local')
 assert.match(director.status.note,/情况有变/)
 assert.equal(director.status.picked,0)
 assert.equal(clock.v,1000)
 director.cancel()
 console.log('PASS 过期玩家命令优先 不覆盖玩家指令')
}

// 6. 等待中不 apply 不并发 断开配置即取消
{
 const t=new Tribe(763,'origins'),study=stubStudy()
 ready(t)
 const deferred=deferredSend()
 const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{send:deferred.send})
 director.configure(true,3)
 director.tick()
 assert.equal(deferred.call.called,1)
 assert.equal(director.status.busy,true)
 for(let i=0;i<12;i++){
  t.tick(DT);clock.v+=100;director.tick()
  assert.equal(deferred.call.called,1,'等待响应时不得并发第二条请求')
  assert.equal(t.field.task,null,'响应未完成时不得 apply')
  assert.equal(director.status.busy,true)
  assert.equal(study.events.length,0)
 }
 assert(!('limit' in director.status))
 director.configure(false)
 assert.equal(director.status.enabled,false)
 assert.equal(director.status.busy,false)
 assert.equal(deferred.call.init.signal.aborted,true,'断开配置应中止请求')
 assert.equal(director.status.note,'')
 await flush()
 stepTime(t)
 director.tick()
 assert.equal(deferred.call.called,1,'断开后不再请求模型')
 assert.ok(t.field.task&&t.field.task.source==='local','断开配置后转本地')
 assert.equal(study.events.at(-1).data.source,'local')
 director.cancel()
 // 默认限额常量
 const t2=new Tribe(763,'origins')
 const {director:d2}=makeDirector(t2,stubStudy(),()=>null)
 assert(!('limit' in d2.status))
 console.log('PASS 等待中不 apply 单请求不并发 断开取消')
}

// 7. 外出机会与连续请求
{
 const t=new Tribe(763,'origins'),study=stubStudy()
 ready(t)
 const calls=[]
 const send=async(url,init)=>{calls.push(JSON.parse(init.body));return{ok:true,json:async()=>({site:'wait'})}}
 const clock={v:5000}
 const {director}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{send,clock})
 director.configure(true,2)
 director.tick()
 assert.equal(calls.length,1)
 assert.equal(director.status.used,1)
 await flush()
 stepTime(t)
 director.tick()
 assert.equal(t.field.task,null)
 assert.equal(t.field.history[0].site,'wait')
 const firstAt=clock.v
 tickTo(t,()=>t.time+1e-8>=t.field.next&&fieldOptions(t).length>0)
 clock.v=firstAt+REQUEST_GAP_MS-1
 director.tick()
 assert.equal(calls.length,1,'真实间隔未满 45s 不应请求')
 assert.equal(t.field.task.source,'local','真实间隔未满走本地')
 tickTo(t,()=>t.field.task===null,3000)
 tickTo(t,()=>t.time+1e-8>=t.field.next&&fieldOptions(t).length>0)
 clock.v=firstAt+REQUEST_GAP_MS
 director.tick()
 assert.equal(calls.length,2,'真实间隔满 45s 后可再次请求')
 assert.equal(director.status.used,2)
 await flush()
 stepTime(t)
 director.tick()
 assert.equal(t.field.task,null)
 assert.equal(t.field.history[0].site,'wait')
 tickTo(t,()=>t.time+1e-8>=t.field.next&&fieldOptions(t).length>0)
 clock.v=firstAt+REQUEST_GAP_MS*2
 director.tick()
 assert.equal(calls.length,3,'后续出现机会时仍可请求')
 assert.equal(director.status.used,3)
 assert(!('limit' in director.status))
 director.cancel()
 console.log('PASS 外出机会与连续请求')
}

// 8. 记录与重演
{
 const seed=763
 const t=new Tribe(seed,'origins'),study=createStudy(seed,'origins')
 let sends=0
 const send=async()=>{sends++;return{ok:true,json:async()=>({site:'wait'})}}
 const {director,clock}=makeDirector(t,study,()=>({settings:{mode:'server'},intent:''}),{send})
 // 默认本地出发 完整往返
 let guard=0
 while(t.field.task===null&&guard++<4000){t.tick(DT);study.step(t);director.tick()}
 assert.ok(t.field.task,'应已本地出发')
 assert.equal(sends,0)
 assert.equal(study.events.length,1)
 assert.equal(study.events[0].type,'outing')
 assert.deepEqual(study.events[0].data,{site:t.field.task.site,actor:t.field.task.actor,source:'local'})
 while(t.field.task!==null&&guard++<8000){t.tick(DT);study.step(t);director.tick()}
 assert.equal(t.field.task,null)
 assert.equal(t.field.trips,1)
 // 等待下一次可出发但先不触发 再启用模型选 wait
 while(!(t.time+1e-8>=t.field.next&&fieldOptions(t).length>0)&&guard++<20000){t.tick(DT);study.step(t)}
 assert.ok(fieldOptions(t).length>0,'应重新出现候选')
 director.configure(true,1)
 clock.v=20000
 director.tick()
 assert.equal(sends,1)
 await flush()
 for(let i=0;i<12;i++){t.tick(DT);study.step(t)}
 director.tick()
 assert.equal(study.events.length,2)
 assert.deepEqual(study.events[1].data,{site:'wait',actor:-1,source:'model'})
 assert.equal(t.field.history[0].site,'wait')
 const replay=study.replay(t)
 assert.equal(replay.ok,true,'记录应可重演且状态一致')
 assert.equal(replay.steps,study.steps)
 assert.deepEqual(study.events.map(e=>e.data),[{site:study.events[0].data.site,actor:study.events[0].data.actor,source:'local'},{site:'wait',actor:-1,source:'model'}])
 director.cancel()
 console.log('PASS 记录与重演一致')
}

// A result may arrive in the middle of the nominated worker's ordinary delivery.
{
 const t=new Tribe(763,'origins'),study=createStudy(763,'origins'),reply=deferredSend()
 const director=createOutingDirector(t,study,()=>({settings:{mode:'server'},intent:''}),
  {send:reply.send,now:()=>t.time*1000})
 director.configure(true,1)
 function tick(n){for(let i=0;i<n;i++){t.tick(DT);study.step(t);director.tick()}}
 tick(225)
 assert(t.people[0].carry)
 reply.resolve({site:'wood'});await flush()
 tick(1);assert.equal(t.field.task,null)
 tick(16);assert.equal(t.field.task.site,'wood');assert.equal(t.field.task.actor,0)
 assert.equal(t.field.task.source,'model')
 tick(200)
 assert.equal(reply.call.called,1)
 assert(study.replay(t).ok)
 console.log('PASS 模型回复时正在交货的拾枝者先卸货再出发')
}
console.log('ALL PASS test_outing_director')
