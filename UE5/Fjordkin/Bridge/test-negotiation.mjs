import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {readPlans,chatPacket} from './compact.mjs'
import {convert,context,limits} from './rules.mjs'
import {npcId,issueAction,replaySaveSync,socialReport,dialogueView,validReactions} from './world.mjs'
import {chooseDialogue} from '../../../work/social/negotiation.js'
import prompts from './prompts.json' with {type:'json'}

const act=(name,row)=>readPlans(JSON.stringify({n:name,r:'商议做法',a:[row]}),'personal')[0]
const proposal=act('议定分工',['propose','照料'])
const launch=(seed,gen=null)=>{
 const s=new Session(seed,gen,true,{radius:128})
 const action=issueAction(s.t,s.s,{goal:'story',source:'person',actor:'A0',topic:'person',plan:convert('person',proposal)})
 assert(action.ok,action.msg)
 return s
}
const tick=s=>s.step({seq:s.seq+1,dt:.15873016})
const check=s=>{
 const saved=s.save()
 assert(saved.ok,saved.message)
 const again=replaySaveSync(JSON.parse(saved.json))
 assert(again.ok,again.message)
 assert.deepEqual(socialReport(again.t),socialReport(s.t))
}
assert.deepEqual(act('取回干粮',['withdraw','food',1]).steps,[['withdraw','food',1]])
assert.deepEqual(act('撤回提议',['withdraw','照料']).steps,[['compose',[['withdraw','照料']]]])
for(const [seed,expected] of [[3,['propose','accept','passTurn','endTurn']],[9,['propose','decline']]]){
 const s=launch(seed),t=s.t
 const timeline=[]
 for(let i=0;i<3000;i++){
  tick(s)
  const row=t.people[0].social?.dialogues?.find(x=>x.peer==='A1')
  if(!row||timeline.at(-1)===row.op)continue
  timeline.push(row.op)
  if(row.op==='propose'){
   const get=id=>context(t,id,'person',true).info
   assert.deepEqual(get('A0').state.social.dialogues,[['A1','照料','待对方回应']])
   const info=get('A1')
   assert.deepEqual(info.state.social.dialogues,[['A0','照料','待我回应']])
   assert(!get('A2').state.social.dialogues)
   assert(!context(t,'','camp',true).info.state.social.dialogues)
   const [system,user]=chatPacket('deepseek',info,prompts,limits).messages
   assert(system.content.includes('passTurn'))
   assert.deepEqual(JSON.parse(user.content).协商,info.state.social.dialogues)
   check(s)
  }
  if(row.phase==='ended'||row.phase==='declined')break
 }
 assert.deepEqual(timeline,expected)
 assert.deepEqual(dialogueView(t,t.people[1]),[])
 assert.equal(s.used,0)
 check(s)
}
{
 // Two real voters, not two entries from one person. Re-use the actual topic.
 const s=new Session(3,null,true,{radius:128})
 tick(s)
 const open=s.t.people.slice(0,2)
 const vote=x=>({day:s.t.day,who:npcId(x),tag:'河边歇脚'})
 const a=vote(open[0]),b=vote(open[1])
 const choice=(votes,slots=2)=>chooseDialogue(s.t,open,slots,{votes})
 assert(!choice([a,a]));assert(!choice([a,b],1));assert(!choice([a,{...b,day:0}]))
 assert.deepEqual(choice([a,b]).a.program,[['propose','河边歇脚']])
}
{
 const calls=[]
 const gen=async info=>{calls.push(info);return [act('替换议题',['counter','供水'])]}
 gen.realmAuto=true
 // Isolate proposal replies. Other group activities now have independent
 // generation requests, even for villagers without personal bonuses.
 const s=launch(1,gen)
 s.setFrequency('events:3'+'0'.repeat(31))
 for(let i=0;i<175;i++){
  tick(s)
  if(s.thinking)await new Promise(resolve=>setImmediate(resolve))
 }
 assert.equal(calls.length,1)
 assert.equal(calls[0].mode,'personal')
 assert.equal(s.consultations[0].actor,'A1')
 assert.deepEqual(dialogueView(s.t,s.t.people[0]),[['A1','供水','待我回应']])
 check(s)
}
{
 // A prediction must not change an agreement already settled by the world.
 let finish
 const gen=info=>info.state.trigger?.startsWith('有人提议')?new Promise(r=>finish=r):Promise.resolve([])
 gen.realmAuto=true
 const s=launch(9,gen)
 for(let i=0;i<300;i++)tick(s)
 assert.equal(s.t.people[0].social.dialogues[0].phase,'declined')
 finish([act('改变议题',['counter','换班'])])
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(s.t.people[0].social.dialogues[0].phase,'declined')
 assert(!s.t.knowledge.social.stats.ops.counter)
 check(s)
}
{
 const x=[['guard','热度',5,100],['transfer','热度','储热',15],['percent','储热','散热',20],['excess','储热','散热',2],['spend','散热',4],['mark','储热',2,'温热']]
 const design={n:'暖石',r:'留一点热',t:['便携'],i:[['石材',1,'份']],v:[['耐久',3,'点']],s:[2,1,6],p:[10,10,6,15],x}
 const read=()=>convert('camp',readPlans(JSON.stringify(design),'research')[0])
 assert(validReactions(x))
 assert.deepEqual(read().steps[0][1].reactions,x)
 x[2][3]=101
 assert.equal(read(),null)
}
console.log('Negotiation OK: independent voters, private context, consent, decline, turns, replay, model counter, stale reply and material plan')
