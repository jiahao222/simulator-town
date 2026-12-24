import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {Session} from './session.mjs'
import {readPlans,chatPacket} from './compact.mjs'
import {replaySaveSync} from './world.mjs'
import {limits} from './rules.mjs'
import prompts from './prompts.json' with {type:'json'}
const start=(name,behaviour='extract')=>{
 const calls=[]
 const gen=async info=>{
  if(info.mode!=='annal')return []
  const packet=chatPacket(gen.model,info,prompts,limits)
  assert.equal(packet.response_format.type,'json_object')
  const body=JSON.parse(packet.messages[1].content)
  assert.deepEqual(Object.keys(body),['前两年','本年'])
  assert(body.前两年.length<=2)
  calls.push(body)
  if(behaviour==='fail')throw Error('offline')
  const title=behaviour==='extract'?body.本年.大事.match(/[\u3400-\u9fff]{2,6}/)?.[0]:'凭空立国'
  return readPlans(JSON.stringify({text:title,a:[['give','other','water',9]]}),'annal')
 }
 gen.supportsAnnals=true;gen.realmAuto=true;gen.model='deepseek-'+name
 const s=new Session(71,gen,true,{radius:128})
 s.setFrequency('events:'+'0'.repeat(15)+'3'+'0'.repeat(16))
 return {s,calls}
}
async function run(s,day){
 while(s.t.day<day){
  s.step({seq:s.seq+1,dt:.15873016})
  if(s.thinking)await flush()
 }
}
test('one public record per year, no duplicate or premature years, zero calls for uneventful years, stable model-specific cache',async()=>{
 const {s,calls}=start('A')
 await run(s,4)
 assert.equal(s.annals.report().length,0)
 await run(s,25)
 const entries=s.annals.report()
 assert.equal(entries.length,6)
 assert.equal(new Set(entries.map(x=>x.year)).size,6)
 for(const x of entries){
  assert.equal(x.start,(x.year-1)*4+1)
  assert.equal(x.end,x.year*4)
  if(x.kind==='平年')assert.equal(x.source,'local')
  else assert(x.text.includes(x.fact))
 }
 assert(calls.some(c=>c.前两年.length===2))
 assert.equal(calls.length,entries.filter(x=>x.kind!=='平年').length)
 assert.equal(s.step({seq:s.seq,dt:.15}),s.last)
 const repeat=start('A')
 await run(repeat.s,25)
 assert.equal(repeat.calls.length,0)
 assert(repeat.s.annals.report().some(x=>x.source==='cache'))
 assert.deepEqual(repeat.s.annals.report().map(x=>x.text),entries.map(x=>x.text))
 const other=start('B')
 await run(other.s,5)
 assert.equal(other.calls.length,1)
 const save=s.save(),replayed=replaySaveSync(JSON.parse(save.json))
 assert(replayed.ok,replayed.message)
 assert.deepEqual(replayed.t.knowledge.yearbook,s.t.knowledge.yearbook)
})
test('a bad title cannot invent history, a failed call leaves a completed local record',async()=>{
 for(const mode of ['bad','fail']){
  const {s,calls}=start(mode,mode)
  await run(s,5)
  const row=s.annals.report()[0]
  assert.equal(calls.length,1)
  assert.equal(row.source,'local')
  assert.equal(row.text,row.fact)
  if(mode==='bad')assert.equal(row.draft,'凭空立国')
 }
})
test('fast-forward and disabled generation still record every year without a burst on resume',async()=>{
 const {s,calls}=start('fast')
 s.speed=5
 await run(s,53)
 assert.equal(s.annals.report().length,13)
 s.speed=1
 await run(s,54)
 s.setFrequency('custom:0')
 await run(s,65)
 assert.equal(s.annals.report().length,16)
 assert.equal(calls.length,0)
})

