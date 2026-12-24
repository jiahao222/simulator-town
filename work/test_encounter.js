import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {resolveConflict,setStrategy,conflictSnapshot} from './conflict.js'
import {createStudy} from './study.js'
import {setupTrial} from './trial.js'

const live = t => t.war.units.filter(u => !u.dead && !u.retreat)

// First boss stays scheduled at day 9, and the trial still accepts four gifts first.
{
  const t = new Tribe(763), study = createStudy(t.seed)
  const boss = setupTrial(t, study)
  assert.ok(t.accepted >= 4)
  assert.equal(t.day, 9)
  assert.equal(boss.kind, 'boss')
  assert.equal(boss.name, '赤角兽王')
  assert.equal(t.war.wave, 1)
  assert.ok(study.replay(t).ok)
  console.log('PASS day-9 boss and four-offering trial')
}

// A lethal smite kills a normal wolf; its death pose is cleared, focus moves to
// the next live unit, and a stale body is never counted or targeted again.
{
  const t = new Tribe(), first = t.war.units.find(u => u.id === t.war.focus)
  const second = live(t).find(u => u !== first)
  assert.ok(resolveConflict(t, 'smite').ok)
  assert.equal(first.hp, 0)
  assert.ok(first.dead > 0)
  assert.equal(t.war.focus, second.id)
  t.tick(0.8)
  assert.ok(!t.war.units.includes(first))
  assert.equal(t.war.focus, second.id)
  assert.ok(resolveConflict(t, 'smite').ok)
  assert.equal(second.hp, 0)
  assert.equal(t.war.focus, null)
  t.tick(0.8)
  assert.equal(live(t).length, 0)
  assert.equal(conflictSnapshot(t).threats.wolf, 0)
  assert.equal(conflictSnapshot(t).threats.boss, 0)
  assert.equal(resolveConflict(t, 'smite').ok, false)
  console.log('PASS dead cleanup, focus refresh and stale-target rejection')
}

// Lightning takes its target snapshot before damage. A cornered 霜牙兽王 summons
// two fresh wolves on the hit; those new wolves must not be hit by the same bolt.
{
  const t = new Tribe()
  const w = t.war
  w.units = []
  w.time = t.time = 0
  w.wave = 1
  w.nextBoss = 0
  w.nextPack = 999
  t.tick(0.01)
  const boss = w.units.find(u => u.kind === 'boss')
  assert.equal(boss.name, '霜牙兽王')
  w.units = [boss]
  boss.x = boss.tx
  boss.y = boss.ty
  boss.hp = 100
  const result = resolveConflict(t, 'smite')
  assert.ok(result.ok)
  assert.equal(result.msg, '雷霆命中 1 个目标。')
  assert.equal(boss.hp, 45)
  assert.equal(boss.berserk, true)
  const summoned = w.units.filter(u => u.kind === 'wolf')
  assert.equal(summoned.length, 2)
  assert.ok(summoned.every(u => u.hp === u.maxHp && !u.dead && u.wait > 0))
  console.log('PASS smite snapshots targets before boss summons')
}

// Breach retreat clears attack/landing state, damages are counted only up to
// remaining integrity, and retreating enemies vanish without lingering attacks.
{
  const t = new Tribe()
  const w = t.war
  const wolf = live(t)[0]
  wolf.hp = 10000
  wolf.x = wolf.tx
  wolf.y = wolf.ty
  wolf.via = null
  wolf.wait = 0
  wolf.cooldown = 0
  w.integrity = 1
  w.damageTaken = 0
  t.tick(0.1)
  assert.ok(Math.abs(w.damageTaken - 1) < 1e-9)
  assert.equal(Number(w.integrity.toFixed(2)), 22)
  assert.ok(w.units.every(u => u.dead || u.retreat))
  assert.ok(w.units.every(u => !u.retreat || (u.attack === 0 && !u.landing)))
  const position = [wolf.x, wolf.y]
  t.tick(0.5)
  assert.ok(wolf.x !== position[0] || wolf.y !== position[1])
  t.tick(8)
  assert.equal(live(t).length, 0)
  console.log('PASS breach retreat cleanup and bounded damage accounting')
}

// A player can take over the same stance from an AI order, while an active
// player order still prevents double charging and resists AI stance changes.
{
  const t = new Tribe()
  assert.ok(setStrategy(t, 'guard').ok)
  assert.equal(t.war.source, 'ai')
  const woodAfterAi = t.wood
  assert.ok(resolveConflict(t, 'guard').ok)
  assert.equal(t.war.source, 'player')
  assert.equal(t.wood, woodAfterAi - 4)
  assert.ok(t.war.manualUntil > t.time)
  const wood = t.wood
  assert.equal(resolveConflict(t, 'guard').ok, false)
  assert.equal(t.war.stance, 'guard')
  assert.equal(t.wood, wood)
  // AI still controls the rival tribe and can launch its raid during the guard.
  assert.equal(setStrategy(t, 'hunt', 'raid').ok, false)
  assert.equal(t.war.stance, 'guard')
  assert.ok(t.war.units.some(u => u.kind === 'raider'))
  console.log('PASS player stance priority and same-stance takeover')
}

// The boss warning must never display a negative countdown when a breach delays
// the scheduled arrival.
{
  const t = new Tribe()
  const w = t.war
  w.units = []
  t.time = w.time = 49.99
  w.nextBoss = 48
  w.nextPack = 999
  w.breachUntil = 100
  t.tick(0.02)
  const snap = conflictSnapshot(t)
  assert.equal(snap.name, '山间传来低吼')
  assert.match(snap.detail, /^兽王约 0 秒后现身$/)
  assert.ok(!snap.detail.includes('-'))
  console.log('PASS non-negative delayed boss warning')
}
