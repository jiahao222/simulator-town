import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {normalizeAction} from './world.mjs'
import {replaySaveSync,previewHand,issueAction,handView} from './world.mjs'
const sim=(seed=763)=>{
 const game=new Session(seed)
 const act=(verb='',id='',path=[],dt=0)=>game.step({seq:game.seq+1,dt,verb,id,path})
 const t=game.t
 const verify=()=>{
  const save=game.save()
  assert(save.ok,save.message)
  const copy=replaySaveSync(JSON.parse(save.json))
  assert(copy.ok,copy.message)
  assert.deepEqual(game.s.replay(t).ok,true)
  return copy
 }
 return {act,game,t,verify}
}
const {act,t,game,verify}=sim()
const from=p=>[p.x,p.y]
const before=act(),position=from(before.people[1])
const ground=[200,320],circle=[[-490,-480],[480,-500],[465,535],[-480,480]]
assert.equal(act('grab','A1').held,'A1')
assert.equal(act('','',[],.25).speed,1);assert(t.time>0);assert.deepEqual(from(act().people[1]),position)
assert.equal(act('cancel').held,'');assert.deepEqual(from(act().people[1]),position)
act('grab','A1')
assert.equal(act('drop','A1',[[1200,800]]).feedback,'reject')
assert.deepEqual(from(act().people[1]),position)
act('grab','A1');assert.equal(act('drop','A1',[[280,-771]]).feedback,'reject')
act('grab','A1');const placed=act('drop','A1',[ground]);assert.deepEqual(from(placed.people[1]).map(Math.round),ground)
assert.equal(act('drop','A1',[[0,541]]).feedback,'reject')
for(const [id,key] of [['wood','wood'],['berries','food']]){
 const supply=t.field.nodes.find(n=>n.id===id),old=supply.stock,store=t[key]
 act('grab',id);act('drop',id,[[-430,170]])
 assert.equal(supply.stock,old-1)
 act('grab',id);act('drop',id,[[0,548]])
 assert.equal(supply.stock,old-1)
 const grabbed=act('grab',id)
 const packet={seq:game.seq+1,dt:0,verb:'drop',id,path:[from(grabbed.hands.hearth)]}
 const result=game.step(packet);assert.equal(result.feedback,'done')
 assert.equal(game.step(packet),result)
 assert.equal(t[key],store+1);assert.equal(supply.stock,old-1)
}
const initialWater=t.field.water
const atWater=from(act().spring).map(Math.round),tree=from(handView(t).tree)
for(const at of [[0,-600],[1250,0],[884,884],[0,1250],[-884,884],[-1250,0],[-884,-884],[0,-1250],[884,-884]]){
 const s=sim(),before=s.act()
 assert(s.act('rain','',[at]).pending)
 assert.equal(s.act('cancel').hands.climate.pools.length,0)
 assert(s.act().hands.freeRain)
 s.act('rain','',[at])
 const v=s.act('ok')
 assert.deepEqual(v.hands.climate.pools,[{x:at[0],y:at[1],radius:242,amount:1}])
 assert.equal(v.water,before.water)
 assert.equal(v.hands.climate.fire,1)
 s.verify()
}
for(const at of [[9999,0],[NaN,0],[0,Infinity]])assert.equal(act('rain','',[at]).feedback,'reject')
assert(act('rain','',[atWater]).aiming);assert.equal(t.field.water,initialWater)
act('cancel');assert.equal(t.field.water,initialWater)
act('rain','',[atWater]);assert.equal(act('ok').effect.kind,'rain');assert(t.field.water>initialWater)
assert.equal(act('rain','',[atWater]).feedback,'reject')
const forest=t.forest
assert(act('bolt','',[tree]).aiming);assert.equal(act('ok').effect.kind,'bolt')
assert.equal(t.forest,forest-3);assert(!act().hands.tree.standing)
assert.equal(act('bolt','',[tree]).feedback,'reject')
for(const invalid of [null,[],[[0,0]],[[0,1],[0,2],[0,3]],[[0,0],[300,200],[0,300],[300,0]],[[0,0],[0,110],[0,0]],Array(34).fill([30,70]),[[0,1],[2,NaN],[3,4]]])
 assert.equal(act('ring','',invalid).feedback,'reject')
assert(act('ring','',circle).pending);assert.equal(act('ok').effect.kind,'ring')
assert.equal(t.people.filter(p=>p.graceUntil>0).length,8)
assert.equal(t.sanctum.spent,0);assert(!act().hands.freeGrace)
assert.equal(act('ring','',circle).feedback,'reject')
act('grab','A2');for(let i=0;i<122;i++)act('','',[],.3)
assert.equal(game.held,'')
verify()
const busy=sim()
busy.act('select','A1');busy.act('water');busy.act('ok')
for(let i=0;i<90&&!busy.t.people[1].errand?.index;i++)busy.act('','',[],.25)
const job=busy.t.people[1].errand
assert(job.index===1)
busy.act('grab','A1');assert.equal(busy.act('drop','A1',[[-430,170]]).feedback,'done')
assert(job.returnTo)
const progress=job.progress
busy.act('','',[],.2);assert.equal(job.progress,progress)
for(let i=0;i<800;i++)busy.act('','',[],.25)
assert.equal(busy.t.errands.history.filter(h=>h.goal==='water'&&h.result==='done').length,2)
busy.verify()
const paid=sim()
paid.t.knowledge.hands={rain:1,bolt:1};paid.t.society.dawn=3
paid.t.power=4
assert(!paid.act('rain','',[atWater]).pending)
paid.t.power=13
const raw=previewHand(paid.t,'rain','',[atWater]).cmd
assert(raw.price===5)
assert(!issueAction(paid.t,paid.game.s,{...raw,price:0}).ok)
assert(!issueAction(paid.t,paid.game.s,{...raw,source:'model'}).ok)
assert(!normalizeAction({...raw,untrusted:1}))
assert(paid.act('rain','',[atWater]).pending)
assert.equal(paid.act('ok').effect.kind,'rain');assert.equal(paid.t.power,8)
assert.equal(paid.t.sanctum.spent,5)
paid.t.accepted=4;paid.t.power=15
const a={kind:'wolf',x:-.12,y:.31,hp:80,maxHp:80,id:42,dead:0,retreat:false}
const b={...a,id:43,x:-.22,y:.53}
paid.t.war.units.push(a,b)
assert(paid.act('bolt','',[[ -624,156 ]]).pending)
paid.act('ok');assert.equal(a.hp,25);assert.equal(b.hp,80);assert.equal(paid.t.power,6)
console.log('Hands OK: lift, cancel, drop, inventory, timeouts, repairs, outlines, targeted spells, costs, enemies, replay.')


// The world advances during a grip. Lasting changes, including reservations, replay.
const heldCamp=sim()
const initial=heldCamp.act().people.map(from)
heldCamp.act('grab','A1')
let frame
for(let i=0;i<8;i++)frame=heldCamp.act('','',[],.2)
assert.deepEqual(from(frame.people[1]),initial[1])
assert(frame.people.some((p,i)=>i!==1&&from(p).some((v,k)=>v!==initial[i][k])))
heldCamp.act('cancel')
heldCamp.verify()

const cold=sim()
const spring=cold.t.field.water,fire=from(cold.act().hands.hearth)
for(const reason of ['cancel','invalid','spring']){
 assert.equal(cold.act('grab','spring').feedback,'lift')
 assert.equal(cold.t.field.water,spring-8)
 if(reason==='cancel')cold.act('cancel')
 else assert.equal(cold.act('drop','spring',[reason==='spring'?atWater:[1500,-90]]).feedback,'reject')
 assert.equal(cold.t.field.water,spring)
 assert.equal(cold.act().hands.climate.fire,1)
}
cold.act('grab','spring')
const soaked=cold.act('drop','spring',[fire])
assert.equal(soaked.hands.climate.fire,0)
assert.equal(soaked.hands.climate.pools.length,1)
assert.equal(cold.t.field.water,spring-8)
const phases=new Set(),clips=new Set()
let fuel
for(let i=0;i<90;i++){
 const beforeWood=cold.t.wood
 const view=cold.act('','',[],.2),h=cold.t.knowledge.hands
 if(h.fire===1){fuel=beforeWood-cold.t.wood;break}
 if(h.job){
  phases.add(h.job.stage)
  const person=view.people.find(p=>p.id===h.job.who)
  clips.add(person.clip)
  if(h.job.loaded)assert.equal(person.prop,'bundle')
  if(h.job.stage==='tend')assert.equal(view.hands.climate.soaked,0)
 }
}
assert.deepEqual([...phases],['seek','load','haul','approach','tend'])
assert.deepEqual(clips,new Set(['Walk','Work','Carry']))
assert(Math.abs(fuel-1)<.02)
assert.equal(cold.t.knowledge.hands.relights,1)
assert.equal(cold.t.field.delivered.wood,1)
assert.equal(cold.t.sanctum.spent,0)
for(let i=0;i<255;i++)cold.act('','',[],.2)
assert.equal(cold.act().hands.climate.pools.length,0)
assert.equal(cold.t.knowledge.hands.relights,1)
cold.verify()

for(const item of ['wood','berries']){
 const loose=sim(),supply=loose.t.field.nodes.find(n=>n.id===item),was=supply.stock
 loose.act('grab',item)
 loose.act('cancel')
 assert.equal(supply.stock,was)
 loose.act('grab',item)
 assert.equal(loose.act('drop',item,[[-380,280]]).feedback,'done')
 const stages=new Set()
 for(let i=0;i<85;i++){
  loose.act('','',[],.2)
  const job=loose.t.knowledge.hands.job
  if(job)stages.add(job.stage)
 }
 assert.deepEqual([...stages],['seek','load','haul'])
 assert.equal(loose.t.knowledge.hands[item],undefined)
 assert.equal(supply.stock,was-1)
 assert.equal(loose.t.field.delivered[item],1)
 loose.verify()
}
const memory=sim(),requests=[]
memory.game.generate=async snapshot=>{requests.push(snapshot);return []}
memory.game.transcript('不要使用雷击','')
assert(!memory.game.pending)
memory.game.transcript('请在石泉降雨','')
assert.equal(memory.game.pending.kind,'rain')
memory.act('cancel')
assert.equal(memory.t.field.water,spring)
memory.game.transcript('施展降雨','')
assert.equal(memory.act('ok').effect.kind,'rain')
const gestures=new Set()
for(let i=0;i<6;i++)for(const p of memory.act('','',[],.2).people)gestures.add(p.clip)
memory.game.transcript('雷击杉树','')
assert.equal(memory.act('ok').effect.kind,'bolt')
for(let i=0;i<6;i++)for(const p of memory.act('','',[],.2).people)gestures.add(p.clip)
assert(gestures.has('Shelter')&&gestures.has('Flinch')&&gestures.has('Salute'))
memory.act('select','A1')
memory.act('grace')
assert.equal(memory.act('ok').effect.kind,'grace')
const record=memory.t.knowledge.hands.observers.A1
assert.equal(record.history.at(-1).event,'grace')
for(let i=0;i<5;i++){
 memory.act('grab','spring')
 memory.act('drop','spring',[fire])
}
assert.equal(record.history.length,4)
assert.equal(requests.length,0)
await memory.game.inspire()
assert.equal(requests.length,1)
assert.deepEqual(requests[0].state.camp.witness,record.history.slice(-2).map(r=>r.word))
assert.equal(requests[0].state.camp.trust,record.belief)
memory.verify()
console.log('Camp OK: water, fuel, autonomous pickup, jobs, reactions, voice previews, bounded memories, opt-in AI and replay.')
