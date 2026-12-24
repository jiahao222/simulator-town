// Real triggers, scopes and role prompts. Stub the transport only. A no-op
// at both endpoints keeps later opportunities comparable across settings.
import {Session} from './session.mjs'
import {chatPacket,readPlans} from './compact.mjs'
import {limits} from './rules.mjs'
import {socialReport,stories,replaySaveSync} from './world.mjs'
import prompts from './prompts.json' with {type:'json'}
import {setImmediate as flush} from 'node:timers/promises'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const file=(name,value)=>writeFileSync(new URL('../../../outputs/Fjordkin-'+name+'.json',import.meta.url),JSON.stringify(value,null,2)+'\n')
const periods=['low','medium','high']
const days=100,seed=71,results=[]
let baseline
for(const preset of periods){
 let generation=0,decision=0,speech=0,bonus=0
 const generate=async info=>{
  const packet=chatPacket(generate.model,info,prompts,limits)
  assert(packet.messages[1].content.length<=1800)
  generation++
  if(info.mode==='speech'){
   speech++
   return readPlans('{}','speech')
  }
  return []
 }
 generate.model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
 generate.supportsAnnals=generate.supportsLines=true
 generate.realmAuto=true
 generate.judge=async req=>{
  decision++
  const i=req.candidates.indexOf('按原安排继续')
  if(i===-1)throw Error('no abstention')
  return i
 }
 const s=new Session(seed,generate,true,{radius:128})
 s.setFrequency(preset)
 s.setDecisionFrequency(preset)
 let inspected=0
 for(let i=0;i<days*180;i++){
  s.step({seq:s.seq+1,dt:.15873016})
  if(s.thinking)await flush()
  if(generation!==inspected){
   const e=s.consultations.at(-1)
   if(e.personalBonus){assert.equal(e.category,'personal');bonus++}
   inspected=generation
  }
 }
 const b=s.budget(),lives=s.reflection.report(s.t),threads=s.stories()
 assert.equal(generation,b.generated)
 assert.equal(decision,b.judged)
 assert.equal(s.t.day,days+1)
 assert.equal(lives.selection.ordinary.chosen+lives.selection.notable.chosen,bonus)
 const raw=s.save()
 assert(raw.ok,raw.message)
 const again=replaySaveSync(JSON.parse(raw.json))
 assert(again.ok,again.message)
 assert.deepEqual(stories(again.t),stories(s.t))
 assert.deepEqual(again.t.knowledge.yearbook,s.t.knowledge.yearbook)
 assert.equal(s.annals.report().length,25)
 if(!baseline)baseline=socialReport(s.t)
 else assert.deepEqual(socialReport(s.t),baseline)
 results.push({preset,generation,decision,speech,bonus,selection:lives.selection,
  byGeneration:b.generationByEvent,byDecision:b.decisionByEvent,replay:true})
 console.log(preset,{generation,decision,speech,bonus},lives.selection)
 if(preset==='high'){
  file('Life-Sample',{seed,days,source:'离线推演，未填写虚构的模型回答',lives,stories:threads,annals:s.annals.report()})
 }
}
assert(results[0].decision<results[1].decision&&results[1].decision<results[2].decision)
assert(results[0].generation<results[1].generation&&results[1].generation<results[2].generation)
file('Dual-Activity',{seed,days,radius:128,networkCalls:0,
 method:'同一世界原速，使用真实调度。生成接口本地返回空，判断接口选择维持原安排，无此选项则回退本地。speech 和 bonus 均含在 generation 内。各档对世界结算和故事存档回放作一致性核对。',results})
