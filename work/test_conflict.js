import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {setStrategy,resolveConflict,conflictSnapshot} from './conflict.js'
import {coord,elevation} from './land.js'

let t=new Tribe()
assert.equal(t.war.units.length,2)
const start=t.war.units[0].x
t.tick(6.1)
assert.notEqual(t.war.units[0].x,start)
assert.ok(t.war.demandUntil>t.time)
const food=t.food
assert.ok(resolveConflict(t,'parley').ok)
assert.equal(food-t.food,10)
assert.ok(!setStrategy(t,'hunt','raid').ok)
assert.equal(t.war.stance,'parley')
t.tick(16)
assert.equal(t.war.enemy,'truce')
assert.equal(t.war.units.filter(u=>u.kind==='raider').length,0)
t.tick(3)
assert.ok(setStrategy(t,'hunt','raid').ok)
assert.ok(t.war.units.some(u=>u.kind==='raider'))
t=new Tribe()
t.food=0;t.wood=0
for(let action of ['guard','hunt','parley'])assert.ok(!resolveConflict(t,action).ok)
assert.ok(!setStrategy(t,'hunt','demand').ok)
console.log('PASS cost, player priority, diplomacy and expiry')
const a=new Tribe(),b=new Tribe()
a.tick(49);b.tick(49)
assert.ok(a.war.damageTaken>0&&a.war.lostFood>0)
const first=a.warTarget()
assert.equal(first.kind,'boss')
const group=new Set(b.people.slice(0,32).map(p=>p.i))
b.direct(group,4,[-.11,.47])
a.tick(13);b.tick(13)
assert.ok(b.war.bossKills>a.war.bossKills||b.warTarget().hp<a.warTarget().hp)
assert.ok(b.war.damageTaken<=a.war.damageTaken)
const charge=a.power=1,aim=a.warTarget()
for(let i=0;i<4&&aim.hp>0;i++)assert.ok(resolveConflict(a,'smite').ok)
assert.ok(a.war.bossKills===1&&a.power-charge>=8)
assert.equal(conflictSnapshot(a).bossKills,1)
console.log('PASS raid losses, useful rally, boss and lightning')
t=new Tribe()
for(let i=0;i<600;i++){
 t.tick(1)
 for(const u of t.war.units)assert.ok(elevation(coord(u.x,u.y))>.025)
 assert.ok(t.war.integrity>=0&&t.war.integrity<=100&&t.wood>=0&&t.food>=0)
 assert.ok(t.war.units.length<22)
}
assert.ok(t.war.wave>=9)
console.log('PASS 100 days, enemy positions and event bounds')

