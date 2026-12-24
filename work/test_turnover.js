import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Tribe } from './sim.js'
import { resolveSize } from './workspec.js'
import { removeResidents } from './population.js'
import { fieldOptions, tryOuting } from './field.js'

const DT = 1 / 30
const EPS = 1e-6
const SEED = 763
const near = (a, b, eps = EPS, msg = '') => assert.ok(Math.abs(a - b) <= eps, msg || `${a} != ${b}`)
const hutRaw = JSON.parse(fs.readFileSync(new URL('./hut.json', import.meta.url), 'utf8')).blueprint
const smallBp = resolveSize(hutRaw, 'small', () => 0.5)
const ordinaryBp = { building: 'granary', name: '木料仓', site: 'east', bays: 2, depth: 2, levels: 1, steps: 1, courtyard: false }

function pinNonBuilders(t, pr) {
  const others = t.people.filter(p => p.buildId !== pr.id)
  if (!others.length) return
  const need = others.filter(p => p.job !== 4 || p.until < t.time + 10)
  if (need.length) t.direct(new Set(need.map(p => p.i)), 4)
}

function checkDense(t) {
  t.people.forEach((p, i) => assert.equal(p.i, i, 'people index must be dense'))
  assert.equal(t.count, t.people.length)
}

function checkLegsAndRefs(t, pr) {
  const seen = new Set()
  for (const part of pr.parts) {
    if (Array.isArray(part.supply)) {
      assert.ok(part.supply.length <= part.loadCount, `supply exceeds loadCount on ${part.id}`)
      for (const leg of part.supply) {
        assert.ok(!seen.has(leg), 'supply leg object duplicated')
        seen.add(leg)
        for (const k of ['worker', 'porter']) {
          const v = leg[k]
          if (v === undefined || v === null) continue
          assert.ok(Number.isInteger(v), `leg ${k} must be integer`)
          assert.ok(v === -1 || (v >= 0 && v < t.people.length), `leg ${k} out of range`)
        }
      }
    }
    for (const k of ['worker', 'active', 'installer', 'installedBy']) {
      const v = part[k]
      if (v === undefined || v === null) continue
      assert.ok(Number.isInteger(v), `part ${k} must be integer`)
      assert.ok(v === -1 || (v >= 0 && v < t.people.length), `part ${k} out of range`)
    }
  }
  for (const p of t.people) {
    if (p.buildId) assert.equal(p.buildId, pr.id, 'builder must belong to active project')
    if (p.buildAux) assert.equal(p.buildAux, pr.id, 'helper must belong to active project')
  }
}

function checkSupplyComplete(t, pr) {
  let legs = 0
  for (const part of pr.parts) {
    assert.equal(part.status, 'installed', `${part.id} must be installed`)
    assert.equal(part.lift, 1)
    assert.ok(Number.isInteger(part.installedBy) && part.installedBy >= 0 && part.installedBy < t.people.length)
    assert.equal(part.supply.length, part.loadCount, `${part.id} supply legs complete`)
    legs += part.supply.length
  }
  assert.equal(legs, pr.plan.loads, 'all planned loads supplied')
  assert.equal(pr.trips, pr.plan.loads)
  assert.equal(pr.transfers, pr.plan.loads)
  near(pr.delivered, pr.totalWood, 1e-5)
  near(pr.inTransit, 0, 1e-9)
}

function drain(t, pr, total0, label, maxSec = 320) {
  for (let n = 0; n < maxSec * 30 && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
    if (total0 !== null) near(t.wood + pr.delivered + pr.inTransit, total0, 1e-5, `${label} wood conservation`)
    checkDense(t)
    checkLegsAndRefs(t, pr)
  }
  assert.equal(pr.completed, true, `${label} must complete after turnover`)
  near(pr.delivered, pr.totalWood, 1e-5, `${label} delivered full budget`)
  near(pr.inTransit, 0, 1e-9, `${label} no in-transit left`)
  if (total0 !== null) near(t.wood, total0 - pr.totalWood, 1e-5, `${label} exact wood consumed`)
  if (pr.plan) checkSupplyComplete(t, pr)
  else {
    assert.equal(pr.placed, pr.parts.length)
    for (const part of pr.parts) {
      assert.equal(part.status, 'installed')
      assert.ok(Number.isInteger(part.installedBy) && part.installedBy >= 0 && part.installedBy < t.people.length)
    }
  }
  assert.ok(t.people.every(p => !p.buildId && !p.buildAux), `${label} workers released after completion`)
}

// 1. removeResidents dense index, family references and counts.
{
  const t = new Tribe(SEED, 'origins', true, true)
  assert.equal(t.family.lineage, true)
  const [victim, partnerA, partnerB] = t.people
  partnerA.life.partner = partnerB.i
  partnerB.life.partner = partnerA.i
  const child = { id: 'C-turnover', parents: [partnerA.i, partnerB.i] }
  t.family.children.push(child)
  t.family.pairBirths[`${partnerA.i}-${partnerB.i}`] = 2
  t.family.lastBirth[partnerA.life.id] = 1
  t.family.lastBirth[partnerB.life.id] = 1
  t.family.lastBirth[victim.life.id] = 1
  const oldLen = t.people.length
  const oldB = partnerB.i
  const oldA = partnerA.i
  const oldV = victim.i
  const map = removeResidents(t, new Set([victim, partnerA]))
  assert.equal(map.length, oldLen)
  assert.equal(map[oldV], -1)
  assert.equal(map[oldA], -1)
  assert.equal(victim.i, -1)
  assert.equal(partnerA.i, -1)
  assert.equal(partnerB.i, oldB - 2)
  checkDense(t)
  assert.equal(t.people.length, oldLen - 2)
  assert.equal(partnerB.life.partner, null, 'removed partner becomes null')
  assert.deepEqual(child.parents, [-1, partnerB.i], 'child parents remapped with dead side -1')
  assert.equal(t.family.pairBirths[`${oldA}-${oldB}`], undefined)
  assert.equal(t.family.lastBirth[victim.life.id], undefined)
  assert.equal(t.family.lastBirth[partnerA.life.id], undefined)
  assert.equal(t.family.lastBirth[partnerB.life.id], 1)
  assert.equal(t.population, t.count + t.family.children.length)
  console.log('PASS 1 removeResidents dense indexes, family links and counts')
}

// 2. Field outing actor remap when someone before it leaves, then cancel when actor leaves.
{
  const t = new Tribe(SEED, 'origins', true, true)
  t.field.next = 0
  const opt = fieldOptions(t).find(o => o.actor > 0)
  assert.ok(opt, 'must have an outing option with actor after index 0')
  assert.equal(tryOuting(t, { site: opt.site, source: 'model', actor: opt.actor }), true)
  const actor = t.people[opt.actor]
  const oldActor = actor.i
  const task = () => t.field.task
  assert.ok(task() && task().actor === oldActor && actor.outing === opt.site)
  const before = t.people[0]
  assert.notEqual(before, actor)
  removeResidents(t, new Set([before]))
  assert.equal(actor.i, oldActor - 1, 'surviving outing actor reindexed')
  assert.equal(t.people[actor.i], actor)
  assert.ok(task(), 'surviving actor keeps outing task')
  assert.equal(task().actor, actor.i, 'task actor follows reindexed index')
  assert.equal(t.field.lastActor, actor.i, 'lastActor follows reindexed index')
  assert.equal(actor.outing, opt.site)
  const x0 = actor.x, y0 = actor.y
  for (let n = 0; n < 30; n++) t.tick(DT)
  assert.ok(Math.hypot(actor.x - x0, actor.y - y0) > 0.001, 'reindexed outing actor keeps moving')
  if (task()) assert.equal(task().actor, actor.i, 'task still points to living actor after ticks')
  removeResidents(t, new Set([actor]))
  assert.equal(task(), null, 'leaving actor cancels field task')
  assert.equal(actor.i, -1)
  assert.equal(actor.outing, null, 'leaving actor outing cleared')
  assert.equal(t.field.task, null)
  console.log('PASS 2 field outing actor reindex and cancellation')
}

// 3. Sized supply project. Loaded fetch carrier leaves mid-transit, refund once, crew finishes.
{
  const t = new Tribe(SEED)
  const res = t.buildProject(smallBp)
  assert.equal(res.ok, true, res.msg)
  assert.ok(res.project.plan, 'sized project must have supply plan')
  const pr = res.project
  pinNonBuilders(t, pr)
  const total0 = t.wood + pr.delivered + pr.inTransit
  let carrier = null
  for (let n = 0; n < 180 * 30 && !carrier && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-5, 'sized conservation before fetch removal')
    carrier = t.people.find(p => p.buildId === pr.id && p.siteLeg === 'fetch' && p.carry && p.buildLoad > 0)
  }
  assert.ok(carrier, 'must find loaded fetch carrier')
  const part = pr.parts[carrier.siteIndex]
  const load = carrier.buildLoad
  const before = {
    wood: t.wood, delivered: pr.delivered, transit: pr.inTransit, trips: pr.trips, transfers: pr.transfers,
    supplyLen: part.supply.length, refs: part.supply.slice(),
    totalLegs: pr.parts.reduce((s, p) => s + p.supply.length, 0), people: t.people.length
  }
  assert.ok(load > 1e-6)
  removeResidents(t, new Set([carrier]))
  assert.equal(carrier.i, -1)
  assert.equal(carrier.buildId, 0)
  assert.equal(carrier.partRole, null)
  assert.equal(carrier.carry, false)
  assert.equal(carrier.buildLoad, 0)
  assert.equal(t.people.length, before.people - 1)
  near(t.wood, before.wood + load, 1e-9, 'fetch load refunded to stock once')
  near(pr.inTransit, before.transit - load, 1e-9, 'inTransit reduced once')
  assert.equal(pr.delivered, before.delivered)
  assert.equal(pr.trips, before.trips)
  assert.equal(pr.transfers, before.transfers)
  assert.equal(part.active, null)
  assert.equal(part.status, 'waiting')
  assert.equal(part.supply.length, before.supplyLen)
  assert.ok(part.supply.every((leg, i) => leg === before.refs[i]), 'same leg objects retained')
  assert.equal(pr.parts.reduce((s, p) => s + p.supply.length, 0), before.totalLegs, 'no duplicate legs added')
  checkDense(t)
  checkLegsAndRefs(t, pr)
  t.redistribute()
  drain(t, pr, total0, 'sized fetch removal', 320)
  console.log('PASS 3 sized project refunds carried wood once and finishes after fetch carrier leaves')
}

// 4. Sized supply project. Relay porter carrying from stock leaves, handoff returns to atStock once.
{
  const t = new Tribe(SEED)
  const res = t.buildProject(smallBp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  pinNonBuilders(t, pr)
  const total0 = t.wood + pr.delivered + pr.inTransit
  let porter = null
  for (let n = 0; n < 180 * 30 && !porter && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-5, 'sized conservation before transfer removal')
    porter = t.people.find(p => p.buildId === pr.id && p.siteLeg === 'transfer' && p.partRole === 'pickup' && p.carry)
  }
  assert.ok(porter, 'must find carrying relay porter')
  const part = pr.parts[porter.siteIndex]
  const leg = part.supply[part.atFoot]
  assert.ok(leg && 'pickedAt' in leg && leg.porter === porter.i)
  const before = {
    wood: t.wood, delivered: pr.delivered, transit: pr.inTransit, trips: pr.trips, transfers: pr.transfers,
    atStock: part.atStock, atFoot: part.atFoot, supplyLen: part.supply.length, refs: part.supply.slice(),
    totalLegs: pr.parts.reduce((s, p) => s + p.supply.length, 0), people: t.people.length
  }
  removeResidents(t, new Set([porter]))
  assert.equal(porter.i, -1)
  assert.equal(porter.buildId, 0)
  assert.equal(porter.carry, false)
  assert.equal(porter.partRole, null)
  assert.equal(t.people.length, before.people - 1)
  near(t.wood, before.wood, 1e-9)
  assert.equal(pr.delivered, before.delivered)
  assert.equal(pr.inTransit, before.transit)
  assert.equal(pr.trips, before.trips)
  assert.equal(pr.transfers, before.transfers)
  assert.equal(part.active, null)
  assert.equal(part.atStock, before.atStock + 1, 'picked load returned to stock once')
  assert.ok(part.atStock <= part.loadCount)
  assert.equal(part.atFoot, before.atFoot)
  assert.equal(part.supply.length, before.supplyLen)
  assert.ok(part.supply.every((l, i) => l === before.refs[i]), 'same leg objects retained')
  assert.equal(pr.parts.reduce((s, p) => s + p.supply.length, 0), before.totalLegs)
  assert.ok(!('pickedAt' in leg) && !('porter' in leg) && !('relayFrom' in leg) && !('relayDistance' in leg),
    'relay leg cleaned for a later porter')
  assert.equal(part.status, part.supply.length === part.loadCount ? 'stocked' : 'waiting')
  checkDense(t)
  checkLegsAndRefs(t, pr)
  t.redistribute()
  drain(t, pr, total0, 'sized transfer removal', 340)
  console.log('PASS 4 sized project relay handoff returns once and finishes after porter leaves')
}

// 5. Ordinary component project. Wood carrier leaves, refund once, part resets and crew finishes.
{
  const t = new Tribe(SEED)
  const res = t.buildProject(ordinaryBp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  assert.equal(pr.plan, undefined, 'ordinary project has no sized plan')
  pinNonBuilders(t, pr)
  const total0 = t.wood + pr.delivered + pr.inTransit
  let carrier = null
  for (let n = 0; n < 180 * 30 && !carrier && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-5, 'ordinary conservation before removal')
    carrier = t.people.find(p => p.buildId === pr.id && p.partRole === 'toStock' && p.carry && p.buildLoad > 0)
  }
  assert.ok(carrier, 'must find ordinary wood carrier')
  const part = pr.parts.find(q => q.id === carrier.partId)
  assert.ok(part)
  const load = carrier.buildLoad
  const before = { wood: t.wood, delivered: pr.delivered, transit: pr.inTransit, people: t.people.length }
  assert.ok(load > 1e-6)
  removeResidents(t, new Set([carrier]))
  assert.equal(carrier.i, -1)
  assert.equal(carrier.buildId, 0)
  assert.equal(carrier.carry, false)
  assert.equal(carrier.buildLoad, 0)
  assert.equal(carrier.partRole, null)
  assert.equal(t.people.length, before.people - 1)
  near(t.wood, before.wood + load, 1e-9, 'ordinary carried wood refunded once')
  near(pr.inTransit, before.transit - load, 1e-9, 'ordinary inTransit reduced once')
  assert.equal(pr.delivered, before.delivered)
  assert.equal(part.status, 'waiting')
  assert.equal(part.worker, null)
  checkDense(t)
  checkLegsAndRefs(t, pr)
  t.redistribute()
  drain(t, pr, total0, 'ordinary removal', 320)
  console.log('PASS 5 ordinary project refunds carried wood once and finishes after carrier leaves')
}

// 6. Whole original crew leaves both project types, new adults take over and finish.
for (const [label, bp, maxSec] of [['sized', smallBp, 360], ['ordinary', ordinaryBp, 520]]) {
  const t = new Tribe(SEED)
  const res = t.buildProject(bp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  pinNonBuilders(t, pr)
  for (let n = 0; n < 90 * 30 && pr.delivered <= 0 && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
  }
  assert.equal(pr.completed, false, `${label} must still be active before full turnover`)
  const originals = t.people.slice()
  const oldBuilderCount = originals.filter(p => p.buildId === pr.id).length
  assert.ok(oldBuilderCount > 0)
  removeResidents(t, new Set(originals))
  assert.equal(t.people.length, 0)
  assert.ok(originals.every(p => p.i === -1 && !p.buildId), 'all original residents cleared')
  near(pr.inTransit, 0, 1e-9, `${label} all in-transit refunded on full exit`)
  const added = t.add(20, null, '新居')
  assert.equal(added, 20)
  // 先补工再让其余人待命 关闭抢掠隔离验证木料守恒
  t.war.nextDecision = t.war.nextBoss = t.war.nextPack = t.war.truceUntil = 5000
  t.tick(0)
  const fresh = t.people.slice()
  assert.equal(fresh.length, 20)
  assert.ok(fresh.every(p => !originals.includes(p)), 'new adults are distinct people')
  t.redistribute()
  const total0 = t.wood + pr.delivered + pr.inTransit
  t.tick(0)
  let freshWorked = false
  for (let n = 0; n < maxSec * 30 && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
    if (t.people.some(p => p.buildId === pr.id && fresh.includes(p))) freshWorked = true
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-5, `${label} full turnover wood conservation`)
    checkDense(t)
    checkLegsAndRefs(t, pr)
  }
  assert.ok(freshWorked, `${label} new adults must take over the project`)
  assert.equal(pr.completed, true, `${label} project must not stall after original crew leaves`)
  if (total0 !== null) near(t.wood, total0 - pr.totalWood, 1e-5, `${label} full turnover exact wood consumed`)
  if (pr.plan) checkSupplyComplete(t, pr)
  else {
    assert.equal(pr.placed, pr.parts.length)
    assert.ok(pr.parts.every(q => q.status === 'installed'))
  }
  assert.ok(t.people.every(p => !p.buildId && !p.buildAux))
  console.log(`PASS 6 whole original ${label} crew replaced by new adults and project completes`)
}

console.log('ALL TURNOVER TESTS PASSED')
