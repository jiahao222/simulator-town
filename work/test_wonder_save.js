import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'
import {resolveSize} from './workspec.js'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const t=new Tribe(763),study=createStudy(t.seed)
const raw=JSON.parse(readFileSync('tower.json','utf8')).blueprint
const bp=resolveSize({...raw,benefits:['faith','craft','defense']},'wonder',()=>.5)
const res=t.buildProject(bp);assert.equal(res.ok,true,res.msg)
study.record(t,'build',{bp:res.project.bp})
const progress=(t,study)=>{t.tick(1/30);study.step(t)}
for(let i=0;i<18300;i++)progress(t,study)
assert.ok(!res.project.completed&&res.project.placed>0)
const saved=buildSave(t,study);assert.ok(saved.ok,saved.message)
const parsed=parseSave(saved.json);assert.ok(parsed.ok,parsed.message)
const r=replaySaveSync(parsed.save);assert.ok(r.ok,r.message)
assert.deepEqual(r.t.projects[0],res.project)
console.log('restored',r.t.time,r.t.projects[0].trips,r.t.projects[0].transfers,r.t.projects[0].placed,r.elapsedMs)
while(t.time<1500&&!res.project.completed){progress(t,study);progress(r.t,r.study)}
const pr=r.t.projects[0]
assert.ok(pr.completed)
assert.deepEqual(res.project,pr)
assert.equal(pr.transfers,pr.plan.loads)
assert.equal(pr.trips,pr.plan.loads)
assert.equal(r.t.income-t.income,0)
assert.equal(pr.plan.effects.faith,.8)
assert.ok(pr.parts.every(q=>q.supply.every(b=>b.arrivedAt<=q.placingStartedAt&&b.distance>.05&&b.relayDistance>.04)))
console.log('completed',pr.finishedAt,pr.placed,pr.trips,pr.transfers,pr.totalWood,pr.plan.reward)

