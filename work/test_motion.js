import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {setupTrial} from './trial.js'
import {makeLionRig} from './lionRig.js'
import {beastPose} from './beastCombat.js'
const t=new Tribe(763),study=createStudy(t.seed),u=setupTrial(t,study)
assert.equal(t.rank,4);assert.equal(u.name,'赤角兽王');assert.equal(t.day,9)
const rig=makeLionRig(),seen=new Set()
assert.equal(rig.joints.length,24)
const ticks=()=>{t.tick(1/30);study.step(t)}
const poses=[]
for(let n=0;n<360;n++){
 if(n===170||n===251){assert(t.miracle(3));study.record(t,'miracle',{id:3})}
 if(t.war.units.includes(u)){
  const pose=beastPose(t.time,u)
  rig.applyPose(pose)
  rig.root.updateMatrixWorld(true)
  for(const b of rig.joints){
   assert(b.matrixWorld.elements.every(Number.isFinite))
   assert(Math.abs(b.quaternion.length()-1)<1e-6)
  }
  for(const key of ['walk','roar','wind','leap','impact','hit','rage','fall','fade']){
   if(pose[key]>.83)seen.add(key)
  }
  if(pose.leap>.9)assert(rig.root.position.y>.19)
  if(pose.impact>.7&&t.people.some(p=>p.stagger>0))seen.add('stagger')
  if(pose.walk>.98)poses.push(rig.joints[rig.indices.ForeLPaw].matrixWorld.elements[13])
 }
 ticks()
}
assert(Math.max(...poses)-Math.min(...poses)>.04)
assert.equal(seen.size,10)
assert(!t.war.units.includes(u));assert.equal(t.war.bossKills,1)
assert(study.replay(t).ok)
console.log('PASS 24 joint transforms, events',...seen,'and deterministic trial replay')

