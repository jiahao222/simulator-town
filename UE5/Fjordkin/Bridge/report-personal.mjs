import {Session} from './session.mjs'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {writeFileSync} from 'node:fs'
const results=[],days=100
const sum={ordinary:{opportunities:0,chosen:0},notable:{opportunities:0,chosen:0}}
for(const seed of [71,61,763,1,5,12,29,6]){
 const g=async()=>[]
 g.supportsLines=g.supportsAnnals=g.realmAuto=true
 g.model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
 const s=new Session(seed,g,true,{radius:128})
 let daily=0,all=0,group=0
 for(let i=0;i<days*180;i++){
  s.step({dt:.15873016,seq:i+1})
  if(s.thinking)await flush()
  if(all!==s.calls.generated){
   const last=s.consultations.at(-1)
   if(last.personalBonus!=null){assert.equal(last.category,'personal');daily++}
   if(last.mode==='research')group++
   all=s.calls.generated
  }
 }
 const selection=s.reflection.stats
 assert.equal(daily,selection.ordinary.chosen+selection.notable.chosen)
 for(const key of Object.keys(sum))for(const field of Object.keys(sum[key]))sum[key][field]+=selection[key][field]
 results.push({seed,selection,extra:daily,research:group,years:s.annals.report().length})
}
const data={mode:'medium',days,method:'每个世界原速推演，无外部请求，不启用判断。只统计个人额外灵感。普通与突出按当次擅长程度划分，同一人可以属于不同组。',sum,results}
writeFileSync(new URL('../../../outputs/Fjordkin-Personal.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
console.log(sum,results[0])
