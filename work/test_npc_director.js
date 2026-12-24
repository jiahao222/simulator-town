import assert from 'node:assert/strict'
import {createNpcDirector,NPC_GAP} from './npcDirector.js'
import {NPC_BATCH} from './npcIntent.js'
import {createStudy} from './study.js'
assert.equal(NPC_GAP,15000);assert.equal(NPC_BATCH,12)
const flush=async()=>{await Promise.resolve();await Promise.resolve();await new Promise(r=>setImmediate(r))}
const stay=body=>({ok:true,json:async()=>({choices:body.actors.map(a=>({id:a.id,job:-1,why:'stay'}))})})
const npcEvents=study=>study.events.filter(e=>e.type==='npc')
function fixture(n=80){
 const people=Array.from({length:n},(_,i)=>({i,name:'族人'+i,job:i%4,until:0,skills:[50,40,30,20],preferred:i%4,
  trait:'耐劳',life:{id:'A'+i,age:20,mind:{traits:['耐劳']}}}))
 const t={day:3,stageName:'定居氏族',season:{name:'春'},population:n,count:n,food:100,wood:100,
  jobNames:['采果','拾枝','取火','祭火','集结'],wild:false,pending:null,ritual:0,need:100,time:0,people,
  nameOf:i=>people[i]?.name||('族人'+i),log:()=>{}}
 const study=createStudy(763,'classic',false,false),h={t,study,calls:[],now:0}
 const send=async(url,init)=>{const body=JSON.parse(init.body),call={url,init,body};h.calls.push(call);return h.reply?h.reply(body,call):stay(body)}
 h.director=createNpcDirector(t,study,{enabled:true,now:()=>h.now,send})
 h.advance=ms=>{h.now+=ms};h.settle=async()=>{await flush();h.director.tick()};h.lastCall=()=>h.calls.at(-1)
 return h
}

// 单飞与结算计数
{
 const h=fixture();let release
 h.reply=body=>new Promise(r=>{release=()=>r(stay(body))})
 h.director.tick();h.director.tick();h.director.tick();assert.equal(h.calls.length,1,'进行中不得并发发送')
 release();await flush();h.director.tick();h.director.tick();assert.equal(h.calls.length,1,'同一时间窗只能调用一次')
 assert.equal(h.lastCall().url,'/npc');assert.equal(h.lastCall().init.method,'POST')
 assert.equal(h.director.status.used,1);assert.equal(h.director.status.reviewed,NPC_BATCH)
 assert.equal(npcEvents(h.study).length,1);assert.equal(npcEvents(h.study)[0].data.choices.length,NPC_BATCH)
 console.log('PASS 单飞与结算计数')
}
// 普通多轮公平覆盖80人 最多12人且真实15秒间隔
{
 const h=fixture(),seen=new Set();let total=0
 for(let r=0;r<7;r++){
  if(r===1){h.advance(NPC_GAP-1);h.director.tick();assert.equal(h.calls.length,1,'未满15秒不得发送');h.advance(1)}
  else if(r>0)h.advance(NPC_GAP)
  h.director.tick();assert.equal(h.calls.length,r+1)
  const actors=h.lastCall().body.actors;assert.ok(actors.length<=NPC_BATCH,'普通批次最多12人')
  for(const a of actors){if(seen.has(a.id))assert.equal(seen.size,80,'未轮遍80人前不得重复');else seen.add(a.id)}
  total+=actors.length;await h.settle()
 }
 assert.equal(seen.size,80,'七轮普通批次应公平覆盖80人')
 assert.equal(h.director.status.used,7);assert.equal(h.director.status.reviewed,total);assert.equal(npcEvents(h.study).length,7)
 console.log('PASS 普通多轮公平覆盖80人与15秒间隔')
}
// 不抢手动指令
{
 const h=fixture();h.director.tick();const body=h.lastCall().body
 const p=h.t.people.find(x=>x.life.id===body.actors[0].id)
 h.t.beforeNpcOrder([p]);p.until=100;p.job=2
 h.reply=()=>({ok:true,json:async()=>({choices:body.actors.map(a=>({id:a.id,job:-1,why:'stay'}))})})
 await h.settle()
 assert.equal(p.npcIntent,undefined,'手动指令者不得被模型覆盖');assert.equal(h.director.status.reviewed,NPC_BATCH-1)
 assert.equal(npcEvents(h.study).at(-1).data.choices.length,NPC_BATCH-1);assert.equal(h.director.status.used,1)
 console.log('PASS 不抢手动指令')
}
// 曾下达手动指令又释放仍不覆盖
{
 const h=fixture();h.director.tick();const body=h.lastCall().body
 const p=h.t.people.find(x=>x.life.id===body.actors[0].id)
 h.t.beforeNpcOrder([p])
 h.reply=()=>({ok:true,json:async()=>({choices:body.actors.map(a=>({id:a.id,job:-1,why:'stay'}))})})
 await h.settle()
 assert.equal(p.until,0);assert.equal(p.npcIntent,undefined,'释放也不得接受在途旧响应')
 assert.equal(h.director.status.reviewed,NPC_BATCH-1);assert.equal(npcEvents(h.study).length,1)
 console.log('PASS 曾下达又释放')
}
// 关闭丢弃在途响应
{
 const h=fixture();let release
 h.reply=body=>new Promise(r=>{release=()=>r(stay(body))})
 h.director.tick();assert.equal(h.calls.length,1);h.director.configure(false)
 release();await flush();h.director.tick()
 assert.equal(h.director.status.enabled,false);assert.equal(h.director.status.used,1);assert.equal(h.director.status.reviewed,0)
 assert.equal(npcEvents(h.study).length,0);assert.ok(h.t.people.every(p=>p.npcIntent===undefined));assert.equal(h.calls.length,1)
 console.log('PASS 关闭丢弃响应')
}
// 返回名单外视为无效响应
{
 const h=fixture()
 h.reply=body=>({ok:true,json:async()=>({choices:body.actors.map((a,i)=>({id:i? a.id:'A999',job:-1,why:'stay'}))})})
 h.director.tick();await h.settle()
 assert.equal(h.director.status.used,1);assert.equal(h.director.status.reviewed,0);assert.equal(npcEvents(h.study).length,0)
 assert.ok(h.t.people.every(p=>p.npcIntent===undefined));console.log('PASS 返回名单外')
}
// 失败回退与恢复
{
 const h=fixture();let attempt=0
 h.reply=body=>{attempt++;return attempt===1?Promise.reject(new Error('fail')):stay(body)}
 h.director.tick();await h.settle()
 assert.equal(h.calls.length,1);assert.equal(h.director.status.reviewed,0);assert.equal(npcEvents(h.study).length,0)
 assert.ok(h.t.people.every(p=>p.npcIntent===undefined))
 h.advance(1000);h.director.tick();assert.equal(h.calls.length,1,'失败后不得立即重试')
 h.advance(90000);h.director.tick();assert.equal(h.calls.length,2,'退避后应恢复请求');await h.settle()
 assert.equal(h.director.status.reviewed,NPC_BATCH);assert.equal(npcEvents(h.study).length,1);console.log('PASS 失败回退')
}
// 后续仍可继续请求
{
 const h=fixture();assert.equal(h.director.configure(true,1),true);h.director.tick();await h.settle()
 assert.equal(h.calls.length,1);assert.equal(h.director.status.used,1);assert.equal(h.director.status.reviewed,NPC_BATCH)
 h.advance(NPC_GAP*4);h.director.tick()
 assert.equal(h.calls.length,2);assert.equal(h.director.status.used,2);console.log('PASS 连续请求')
}
// fast批次 80人取48 payload.fast为true
{
 const h=fixture();h.director.tick(true,true)
 assert.equal(h.calls.length,1);assert.equal(h.lastCall().body.fast,true,'高速批次需标记fast')
 const ids=h.lastCall().body.actors.map(a=>a.id)
 assert.equal(ids.length,48,'高速批次最多48人');assert.equal(new Set(ids).size,48);assert.equal(h.director.status.used,1)
 await h.settle();assert.equal(h.director.status.reviewed,48)
 assert.equal(npcEvents(h.study).length,1);assert.equal(npcEvents(h.study)[0].data.choices.length,48)
 assert.equal(h.t.people.filter(p=>p.npcIntent).length,48);console.log('PASS fast批次48人')
}
// The extension is inert outside the game's isolated NPC subprocess. In it,
// transient upstream errors cannot spend a second request on the same batch.
{
 const {default:install}=await import('./npc-none.mjs')
 const original=globalThis.fetch,flag=process.env.FJORDKIN_NPC_ONCE
 try{
  let attempts=0
  const fake=async (url,options)=>{
   attempts++;assert.equal(options.redirect,'error')
   return new Response('temporary failure',{status:503})
  }
  globalThis.fetch=fake
  delete process.env.FJORDKIN_NPC_ONCE
  install({on(){}})
  assert.equal(globalThis.fetch,fake)
  process.env.FJORDKIN_NPC_ONCE='1'
  const hooks={}
  install({on(name,fn){hooks[name]=fn}})
  const model={id:'deepseek-ai/DeepSeek-V4.1-Flash-1214',api:'openai-responses',reasoning:true}
  hooks.before_agent_start({},{model})
  assert.equal(model.api,'openai-completions')
  const sent=hooks.before_provider_request({payload:{model:model.id,messages:[],reasoning_effort:'high'}})
  assert.equal(sent.thinking.type,'disabled');assert.equal(sent.enable_thinking,false)
  assert(!('reasoning_effort' in sent))
  const codes=await Promise.all([1,2,3,4].map(async()=> (await fetch('https://example.invalid',{method:'POST'})).status))
  assert.deepEqual(codes,[503,400,400,400]);assert.equal(attempts,1)
  console.log('PASS Pi 503 retry budget and thinking flags')
 }finally{
  globalThis.fetch=original
  if(flag===undefined)delete process.env.FJORDKIN_NPC_ONCE
  else process.env.FJORDKIN_NPC_ONCE=flag
 }
}
console.log('ALL NPC DIRECTOR TESTS PASSED')
