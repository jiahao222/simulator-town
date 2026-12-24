import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
const t=new Tribe(701),s=createStudy(t.seed)
const tick=n=>{while(n--){t.tick(1/30);s.step(t)}}
assert.notDeepEqual(t.people.map(p=>p.x),new Tribe(831).people.map(p=>p.x))
tick(155);assert.deepEqual(t.snapshot(),s.control.snapshot())
for(const [job,ids,spot] of [[4,[6,13],[-.26,.31]],[2,[1,7,9],null]]){
 t.direct(new Set(ids),job,spot);s.record(t,'order',{ids,job,spot})
}
t.miracle(0);s.record(t,'miracle',{id:0})
tick(220)
const p={goal:'修整营地',days:[[40,20,30,10],[45,20,25,10],[30,30,30,10]],initiative:{name:'合力',policy:'apprentice'}}
assert(t.adopt(p));s.record(t,'plan',{...p,settings:{password:'unsafe'},source:'test',nested:{api_key:'unsafe'}})
tick(250);if(t.pending){t.answer(true);s.record(t,'offer',{accept:true})}
tick(300)
assert.deepEqual(s.replay(t),{ok:true,day:t.day,steps:925})
assert((await s.replayAsync(t)).ok)
assert.equal(s.rows.length,t.day)
let csv=s.downloadCSV(t),json=s.downloadJSON(t)
assert.equal(csv.charCodeAt(0),0xfeff);assert(csv.includes('实验_人口')&&csv.includes('对照_人口'))
assert(!json.includes('unsafe'));assert.equal(JSON.parse(json).events[3].data.initiative.name,'合力')
t.food+=.001;assert(!s.replay(t).ok)
console.log('Study tests passed',s.rows.length,'days',s.events.length,'events')
const v=new Tribe(),rec=createStudy(v.seed)
assert.equal(v.rank,1)
for(const id of [1,2,3])assert.ok(!v.miracle(id))
assert.ok(v.strategy('guard').ok);rec.record(v,'stance',{stance:'guard'})
const model={goal:'先守住村口',days:[[35,22,25,18],[36,21,25,18],[36,21,25,18]],stance:'hunt',enemy:'raid'}
v.adopt(model);rec.record(v,'plan',model)
assert.equal(v.war.stance,'guard');assert.equal(v.war.enemy,'raid')
let flashes=0
for(let i=0;i<2880;i++){
 v.tick(1/30);rec.step(v)
 if(v.pending){v.answer(true);rec.record(v,'offer',{accept:true})}
 if(v.warTarget().kind==='boss'&&v.canCast(3)){
   assert(v.miracle(3));flashes++;rec.record(v,'miracle',{id:3})
   assert(!v.miracle(3))
 }
}
assert.equal(v.rank,4);assert.ok(v.war.bossKills>=1&&flashes>=1)
assert(rec.replay(v).ok)
const saved=JSON.parse(rec.downloadJSON(v))
assert.equal(saved.final.treatment.war.bossKills,v.war.bossKills)
assert.equal(saved.final.treatment.divinity,v.accepted+v.war.bossKills*2)
console.log('PASS player strategy, model conflict, divine ranks, smite, boss kills and replay',rec.steps)

