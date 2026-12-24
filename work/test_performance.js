import assert from 'node:assert/strict'
import {phrases,actPose} from './gestures.js'
import {compile} from './social/library.js'

function perform(plan,effects){
 const beats=phrases(plan,effects)
 const a={pursuit:{plan,leader:true,stage:'act',peer:'B',beats}}
 const b={pursuit:{plan,leader:false,stage:'act',peer:'A',age:0}}
 function frame(u){
  a.pursuit.age=plan.time*u
  const x=actPose(a,b),y=actPose(b,a)
  assert.equal(x.beat,y.beat)
  assert.equal(x.partner,'B')
  assert.equal(y.partner,'A')
  for(const pose of [x,y])assert(pose.phase>=0&&pose.phase<=1)
  return [x,y]
 }
 return {beats,frame}
}
{
 const rows=[['observe','天气'],['inspect','木材','硬度'],['say','你看这枝条'],['listen']]
 const {beats}=perform(compile('临时',rows),rows)
 assert.deepEqual(beats.map(b=>b.clips[0]),['Examine','Chat'])
}
{
 const rows=[['ask','还好吗'],['answer'],['listen'],['give','other','water',1],['give','other','food',.1]]
 const {beats,frame}=perform({time:3,clip:'Chat'},rows)
 assert.notEqual(beats[0].end,.2)
 assert.deepEqual(beats[1].clips,['Listen','Chat'])
 const [a,b]=frame(beats[0].end/2)
 assert(a.phase>b.phase)
 const edge=beats[1].end
 assert(Math.abs(frame(edge-.0001)[0].phase-frame(edge+.0001)[0].phase)<.002)
 const materials=new Set()
 for(let i=0;i<=1000;i++){
  const [x,y]=frame(i/1000)
  if(x.atom==='give'){
   assert.equal(x.clip,'Offer')
   assert.equal(y.clip,'Receive')
   assert.equal(y.phase,x.phase)
   materials.add(x.material)
  }
 }
 assert.equal(materials.size,2)
}
{
 const plan=compile('试行',[['if','有粮',[['call','休息']],[['ask','可好'],['answer']]]])
 const {beats}=perform(plan,[['ask','可好'],['answer']])
 assert.deepEqual(beats.map(b=>b.atom),['ask','answer'])
 assert.equal(beats[0].clips[0],'Chat')
}
for(const op of ['propose','counter','accept','decline','withdraw','passTurn','endTurn']){
 const {frame}=perform({time:.85,clip:'Chat'},[[op,'轮值']])
 const [x,y]=frame(.5)
 assert.equal(x.atom,op)
 assert.notEqual(x.clip,y.clip)
 assert.notEqual(x.phase,y.phase)
}
console.log('PASS paired timing, continuous listening, nested branches, handoffs and negotiation gestures')

// Check actual library bodies, including whole-body defaults on Rest/Salute.
{
 const {compiled}=await import('./social/library.js')
 for(const [id,clips] of [
  ['许诺回报',['Pledge','Nod']],['回礼',['Offer','Receive']],
  ['分水照料',['Offer','Receive']],['履约照看',['Salute','Nod']],
  ['温习旧事',['Consider','Listen']],['反思遭遇',['Consider','Listen']],
  ['饮水',['Drink','Watch']],['进食',['Eat','Watch']]
 ]){
  const p=compiled[id],beats=phrases(p,p.program)
  assert.deepEqual(beats[0].clips,clips,id)
  if(['许诺回报','回礼','温习旧事','反思遭遇'].includes(id))assert.equal(beats.length,1,id)
 }
 for(const [op,clips] of Object.entries({
  propose:['Propose','Consider'],counter:['Counter','Consider'],accept:['Nod','Listen'],
  decline:['Decline','Listen'],withdraw:['Withdraw','Watch'],promise:['Pledge','Nod'],
  fulfill:['Salute','Nod'],review:['Consider','Listen'],reflect:['Consider','Watch']
 })){
  const rows=[[op,'议题']]
  const {frame}=perform({time:.85,clip:'Chat',pair:true},rows)
  let last=[-1,-1]
  for(let i=0;i<=60;i++){
   const f=frame(i/60)
   assert.deepEqual(f.map(x=>x.clip),clips)
   f.forEach((x,k)=>assert(x.phase>last[k]))
   last=f.map(x=>x.phase)
  }
 }
 const rows=[['recall','self'],['compare','记忆'],['say','问好'],['say','再见']]
 const {beats}=perform({time:2.7,clip:'Chat'},rows)
 assert.deepEqual(beats.map(b=>b.clips[0]),['Consider','Chat'])
}
{
 const {presentPursuit}=await import('./pursuits.js')
 const rows=[['give','other','food',.1],['give','other','water',1]]
 const plan={clip:'Chat',time:2.8,pair:true},beats=phrases(plan,rows)
 const a={i:0,x:-.15,y:.43,pursuit:{leader:true,stage:'act',age:0,peer:'P1',plan,beats}}
 const b={i:1,x:-.15,y:.43,pursuit:{leader:false,stage:'act',age:.31,peer:'P0',plan}}
 const t={people:[a,b],r(){throw Error('animation consumed simulation random value')}}
 for(const offset of [0,.01,.022,.033]){
  b.x=a.x+offset
  for(const u of [.25,.75]){
   a.pursuit.age=u*plan.time
   const before=JSON.stringify(t)
   const x=presentPursuit(t,a),y=presentPursuit(t,b)
   assert.deepEqual(x.look,{x:y.x,y:y.y})
   assert.deepEqual(y.look,{x:x.x,y:x.y})
   assert(Math.abs(Math.hypot(y.x-x.x,y.y-x.y)-121)<1e-6)
   assert(Math.abs(x.phase-.5)<1e-6)
   assert.equal(x.phase,y.phase)
   assert.equal(x.material,u===.25?'food':'water')
   assert.equal(JSON.stringify(t),before)
  }
 }
 a.pursuit.stage='move'
 assert.equal(presentPursuit(t,a).timed,undefined)
}
console.log('PASS dedicated clips, coalesced remarks, opposite facing and synchronized 121 cm handovers')
