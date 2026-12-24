import assert from 'node:assert/strict'
import {compiled,compile,normalizeSocial,library} from './social/library.js'
import {prepare,applySocial,update,atRisk} from './social/runtime.js'
import {dialoguePublic,dialogueView} from './social/dialogue.js'

assert.equal(Object.keys(compiled).length,106)
for(const op of dialoguePublic){
 assert(library.publicOps.includes(op))
 assert(compile('发言',[[op,'巡河']]).pair)
 for(const bad of [[op],[op,'X'],[op,'巡河','other'],[op,15]])assert.equal(normalizeSocial(['compose',[bad]]),null)
}
for(const bad of [['topic','有险','巡河'],['topic','轮到我'],['topic','轮到我',1]]){
 assert.equal(normalizeSocial(['compose',[['if',bad,[['say','好']],[]]]]),null)
}
assert(compile('听候',[['if',['topic','轮到我','巡河'],[['say','好']],[]]]).pair)

function scenario(){
 const t={time:1,day:1,seed:15,food:4,population:3,knowledge:{water:2},people:[0,1,2].map(i=>({i,life:{id:'人'+i}}))}
 const [a,b,c]=t.people
 for(const p of t.people)update(t,p)
 const saved={换人:[['passTurn','守夜'],['if','轮到对方',[['say','该你了']],[]]]}
 function run(p,q,body,ok=true){
  const plan=compile('商议',body,{},saved),before=structuredClone(t)
  const preview=prepare(t,p,q,plan),ready=prepare(t,p,q,plan,true)
  assert.deepEqual(t,before)
  assert.equal(!!preview,ok,JSON.stringify(body))
  assert.equal(!!ready,ok)
  if(ok){applySocial(t,p,q,plan,ready);t.time++}
 }
 const reject=(p,q,...rows)=>run(p,q,rows,false)
 reject(a,null,['propose','巡河'])
 reject(a,a,['propose','巡河'])
 reject(a,b,['propose','巡河'],['accept','巡河'])
 reject(a,b,['propose','巡河'],['fulfill','巡河'])
 reject(a,b,['promise','备粮'],['propose','巡河'],['withdraw','守夜'])
 assert.equal(t.knowledge.social,undefined)
 run(a,b,[['propose','巡河'],['if','待对方回应',[['say','等你答复']],[]]])
 assert.deepEqual(dialogueView(t,b),[['人0','巡河','待我回应']])
 const restored=JSON.parse(JSON.stringify(t))
 assert.deepEqual(dialogueView(restored,restored.people[1]),[['人0','巡河','待我回应']])
 restored.people[0].life.id='新人'
 assert.deepEqual(dialogueView(restored,restored.people[1]),[])
 assert.equal(prepare(restored,restored.people[1],restored.people[0],compile('回应',[['accept','巡河']])),null)
 assert.notEqual(a.social.dialogues[0],b.social.dialogues[0])
 reject(a,b,['accept','巡河'])
 reject(b,a,['withdraw','巡河'])
 reject(b,a,['counter','巡河'])
 reject(b,a,['propose','守夜'])
 reject(c,a,['accept','巡河'])
 run(a,c,[['propose','巡河']])
 run(b,a,[['counter','守夜']])
 assert.equal(b.social.dialogues[0].previous,'巡河')
 assert(atRisk(t,a,b,['topic','待我回应','守夜']))
 assert(!atRisk(t,a,b,['topic','待我回应','巡河']))
 reject(a,b,['accept','巡河'])
 run(a,b,[['accept','守夜']])
 reject(a,b,['passTurn','守夜'])
 reject(b,a,['passTurn','守夜'],['endTurn','守夜'])
 run(b,a,[['call','换人']])
 assert.equal(a.social.history.at(-1).detail,'该你了')
 assert.deepEqual(dialogueView(t,a),[['人1','守夜','轮到我'],['人2','巡河','待对方回应']])
 run(a,b,[['call','换人']])
 run(b,a,[['endTurn','守夜']])
 reject(b,a,['passTurn','守夜'])
 run(c,a,[['decline','巡河']])
 assert(atRisk(t,a,c,'已被拒绝'))
 assert(!atRisk(t,c,a,'已被拒绝'))
 assert(!atRisk(t,a,b,'已被拒绝'))
 run(a,b,[['propose','守夜'],['withdraw','守夜']])
 reject(b,a,['accept','守夜'])
 assert.deepEqual(dialogueView(t,a),[])
 assert.equal(t.knowledge.social.stats.ops.passTurn,2)
 assert.equal(a.social.history.at(-1).source,'商议')
 assert.equal(t.food,4)
 assert.equal(t.knowledge.water,2)
 return JSON.parse(JSON.stringify(t))
}
assert.deepEqual(scenario(),scenario())
console.log('dialogue: 7 verbs, pair isolation, role checks, branching, rollback and deterministic replay passed')
