import assert from 'node:assert/strict'
import {posture, equip, expedition} from './frontier.js'

const rivals = (seed) => [{
  seed, id: 'rival-a', level: 2, population: 40, food: 80, wood: 60, power: 40,
  lastReady: 0, raidReady: false, front: null,
}, {
  seed: seed + 1000, id: 'rival-b', level: 1, population: 30, food: 60, wood: 40, power: 30,
  lastReady: 0, raidReady: false, front: null,
}]

function mock(seed) {
  const [a, b] = rivals(seed)
  const t = {
    day: 1,
    knowledge: {realm: true},
    level: 2,
    society: {player: {grain: 100}, rivals: [a, b]},
    war: {time: 1, truceUntil: 0, units: [], campaigns: [], encounters: {}, raids: 0, kills: 0, bossKills: 0, lostFood: 0, lostWood: 0, breaches: 0},
    snapshot() { return {society: this.society} },
  }
  return {t, a, b}
}

function simulate(seed, food0 = 80, days = 180) {
  const {t, a, b} = mock(seed)
  const list = [a, b]
  const log = []
  let raids = 0
  for (const r of list) {
    r.food = food0; r.wood = 60; r.power = 40
    posture(t, r)
    log.push({day: 1, r: r.id, c: {...r.front}})
  }
  for (let d = 1; d <= days; d++) {
    t.day = d; t.war.time = d
    for (const r of list) {
      r.food+=4; r.wood+=2; r.power+=1
      const before = {food: r.food, wood: r.wood, power: r.power}
      const spent = r.front.spent
      posture(t, r)
      equip(t, r)
      if(r===b && expedition(t, list))raids++
      assert.ok(r.food >= 0 && r.wood >= 0 && r.power >= 0, `negative resource day ${d}`)
      assert.ok(r.front.arms >= 0, `negative arms day ${d}`)
      log.push({day: d, id: r.id, before, after: {food: r.food, wood: r.wood, power: r.power}, spent: {...spent}})
      if (r.raidReady && r.front.party) {
        const p = r.front.party
        assert.ok(p.n > 0 && typeof p.force === 'number')
        r.raidReady = false; r.front.party = null
      }
    }
  }
  return {t, a, b, log, raids}
}

// repeatability
const run1 = simulate(42), run2 = simulate(42)
assert.deepEqual(run1.a.front, run2.a.front)
assert.deepEqual(run1.b.front, run2.b.front)
assert.deepEqual(run1.t.war.campaigns, run2.t.war.campaigns)
const run3 = simulate(77)
assert.notDeepEqual(run1.a.front, run3.a.front)

// spending aggregates match
for (const run of [run1, run3]) {
  for (const r of [run.a, run.b]) {
    assert.ok(r.front.spent.food > 0)
    assert.ok(r.front.spent.wood >= 0)
    assert.ok(r.front.spent.power >= 0)
  }
}

// no payment on lack of food
{
  const {t, a, b} = mock(5)
  a.food = 0; a.wood = 50; a.power = 50
  b.food = 50; b.wood = 50; b.power = 50
  posture(t, a); posture(t, b)
  a.front.focus = 1; a.front.arms = 5
  const before = {...a.front.spent}
  assert.equal(expedition(t, [a, b]), undefined)
  assert.deepEqual(a.front.spent, before)
  assert.equal(a.front.arms, 5)
}

assert.deepEqual(run1.log,run2.log)
assert.ok(run1.raids>0)
assert.ok(run1.t.war.campaigns.some(c=>c.op==='border'))
for(const r of [run1.a,run1.b])assert.ok(r.front.spent.power>0&&r.front.spent.wood>0)
console.log('Local rival policies, purchases, dispatches and replay OK')
