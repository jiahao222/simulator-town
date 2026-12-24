// Same world, same opportunities. Simulate only the empty model reply so
// generated actions cannot alter later opportunities. No provider or API key.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {setImmediate as flush} from 'node:timers/promises'
import {Session} from './session.mjs'
import {socialReport} from './world.mjs'
import {chatPacket} from './compact.mjs'
import {limits} from './rules.mjs'
import prompts from './prompts.json' with {type:'json'}
const seed=61,days=100
let baseline
const results=[]
for(const id of ['low','medium','high','custom:1','custom:0']){
 let count=0
 const generate=async info=>{
  const prompt=chatPacket(generate.model,info,prompts,limits)
  assert(prompt.messages[1].content.length<=1800)
  count++
  return []
 }
 generate.model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
 generate.realmAuto=true
 const s=new Session(seed,generate,true,{radius:128})
 s.step({seq:1,dt:0,verb:'ai-settings',id})
 for(let i=1;i<=days*180;i++){
  s.step({seq:i+1,dt:.15873016})
  if(s.thinking)await flush()
 }
 const {byCategory,generated,judged}=s.budget()
 assert.equal(s.t.day,days+1)
 assert.equal(count,generated)
 assert.equal(judged,0)
 assert.equal(Object.values(byCategory).reduce((a,b)=>a+b,0),generated)
 if(!baseline)baseline=socialReport(s.t)
 else assert.deepEqual(socialReport(s.t),baseline)
 results.push({id,generated,byCategory})
}
assert(results[0].generated<results[1].generated&&results[1].generated<results[2].generated)
assert.equal(results[4].generated,0)
assert.equal(results[3].byCategory.negotiation,results[3].generated)
const report={seed,days,radius:128,networkRequests:0,method:'相同世界，原速调度，实际组装请求。使用本地空回复，避免模型行动改变后续事件。仅计自动生成。',results}
writeFileSync(new URL('../../../outputs/Fjordkin-DeepSeek-Frequency.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(results))
