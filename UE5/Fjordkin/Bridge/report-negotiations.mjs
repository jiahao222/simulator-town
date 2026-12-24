// No actor orders, model fixtures, or resource edits. Rebuild from the normal
// save log and compare the complete social report for each independent world.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Session} from './session.mjs'
import {replaySaveSync,socialReport,npcId,socialLibrary,algebra} from './world.mjs'
const seeds=[61,763,1,5,12,29],days=100
const verbs=['propose','counter','accept','decline','withdraw','passTurn','endTurn']
const worlds=[],totals=Object.fromEntries(verbs.map(k=>[k,0]))
for(const seed of seeds){
 const s=new Session(seed,null,true,{radius:128}),t=s.t
 const events=[]
 const seen=new WeakSet()
 for(let i=1;i<=180*days;i++){
  t.tick(1/30);s.s.step(t)
  const social=t.knowledge.social
  // More than one meeting can finish on the same tick.
  if(!social?.recent.length||seen.has(social.recent.at(-1)))continue
  for(const d of social.recent){
   if(seen.has(d))continue
   seen.add(d)
   if(d.source!=='dialogue'||d.result!=='completed')continue
   const who=id=>t.people.find(p=>npcId(p)===id)
   const row=who(d.actor)?.social?.dialogues?.find(x=>x.peer===d.peer)
   assert(row&&row.op===d.op&&row.tag===d.tag)
   const e={tick:i,day:t.day,actor:d.actor,peer:d.peer,op:d.op,tag:d.tag,phase:row.phase}
   if(d.op==='propose'){
    e.positions=[d.actor,d.peer].map(id=>{
     const vote=social.votes.filter(x=>x.who===id).at(-1)
     return {id,day:vote.day,tag:vote.tag}
    })
   }
   if(d.decision)e.willingness={chance:d.decision.chance,draw:d.decision.draw,factors:d.decision.factors}
   events.push(e)
  }
 }
 const stats=t.knowledge.social.stats.ops
 assert.equal(t.day,days+1)
 assert.equal(s.used,0)
 const save=s.save()
 assert(save.ok,save.message)
 const restored=replaySaveSync(JSON.parse(save.json))
 assert(restored.ok,restored.message)
 assert.deepEqual(socialReport(restored.t),socialReport(t))
 const verbsUsed={}
 for(const key of verbs){
  const n=stats[key]||0
  assert.equal(events.filter(e=>e.op===key).length,n,seed+' '+key)
  totals[key]+=n
  verbsUsed[key]=n
 }
 worlds.push({seed,days,apiCalls:s.used,votes:stats.vote,verbsUsed,replayMatched:true,events})
}
const output={daysPerWorld:days,mode:'offline',radius:128,apiCalls:0,socialOperators:Object.keys(socialLibrary.operations).length,
 materialOperators:Object.keys(algebra.matter?.operators||{}),totals,worlds}
assert(verbs.every(k=>totals[k]>0))
const file=new URL('../../../outputs/Fjordkin-Negotiations.json',import.meta.url)
writeFileSync(file,JSON.stringify(output,null,2)+'\n')
console.log('All replays matched',worlds.length,'worlds,',totals)
