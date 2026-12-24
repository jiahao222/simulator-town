import assert from 'node:assert/strict'
import fs from 'node:fs'
import { resolveSize, SIZES, completedEffect } from './workspec.js'
import { Tribe } from './sim.js'
import { createStudy } from './study.js'

const DT = 1 / 30
const EPS = 1e-6
const SEED = 763
const FIXED_ROLL = 0.5
const hutRaw = JSON.parse(fs.readFileSync(new URL('./hut.json', import.meta.url), 'utf8')).blueprint
const smallBp = resolveSize(hutRaw, 'small', () => FIXED_ROLL)

const near = (a, b, eps = EPS, msg = '') => assert.ok(Math.abs(a - b) <= eps, msg || `${a} != ${b}`)
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const point = (p, label) => {
  assert.ok(Array.isArray(p) && p.length === 2, `${label} must be [x,y]`)
  assert.ok(p.every(Number.isFinite), `${label} must be finite`)
}

function checkOnlineWoodAccounting(t, pr) {
  let supplyWood = 0
  let carryingWood = 0
  for (const part of pr.parts) {
    assert.ok(part.supply.length <= part.loadCount)
    for (const leg of part.supply) supplyWood += leg.wood
  }
  for (const p of t.people) {
    if (p.buildId === pr.id && p.siteLeg === 'fetch' && p.carry && p.buildLoad > 0) carryingWood += p.buildLoad
    assert.ok((p.buildLoad || 0) >= -EPS)
  }
  near(pr.delivered, supplyWood, 1e-5, 'project delivered wood equals stockpiled supply legs')
  near(pr.inTransit, carryingWood, 1e-5, 'project inTransit equals wood actually carried by fetch workers')
  assert.ok(pr.delivered >= -EPS && pr.inTransit >= -EPS)
  assert.ok(pr.delivered + pr.inTransit <= pr.totalWood + 1e-5, 'project cannot deliver more wood than budget')
  assert.ok(supplyWood <= pr.totalWood + 1e-5, 'supply legs cannot exceed wood budget')
}

function checkNoDuplicateSupply(pr) {
  const seen = new Set()
  for (const part of pr.parts) {
    for (const leg of part.supply) {
      assert.ok(!seen.has(leg), `duplicate supply object on ${part.id}`)
      seen.add(leg)
    }
  }
  return seen.size
}

function assertSupplyComplete(pr, t) {
  assert.ok(pr.plan, 'project must use the new crew supply plan')
  let totalLegs = 0
  let totalWood = 0
  const seenRefs = new Set()
  const seenKeys = new Set()
  for (const part of pr.parts) {
    assert.ok(Array.isArray(part.supply))
    assert.equal(part.status, 'installed', `${part.id} must be installed`)
    assert.equal(part.lift, 1)
    assert.ok(Number.isInteger(part.installedBy) && part.installedBy >= 0 && part.installedBy < t.people.length, `${part.id} installedBy`)
    assert.ok(Number.isFinite(part.deliveredAt) && Number.isFinite(part.installedAt), `${part.id} timestamps`)
    assert.ok(part.deliveredAt <= part.installedAt + EPS, `${part.id} delivered before installed`)
    assert.ok(part.supply.length === part.loadCount && part.loadCount >= 1, `${part.id} supply count ${part.supply.length}/${part.loadCount}`)
    const stockW = [pr.x + part.stock[0] / Math.cos(pr.y), pr.y - part.stock[2]]
    const dropW = [pr.x + part.drop[0] / Math.cos(pr.y), pr.y - part.drop[2]]
    for (const leg of part.supply) {
      assert.ok(!seenRefs.has(leg), `duplicate supply object for ${part.id}`)
      seenRefs.add(leg)
      for (const k of ['source', 'depot', 'foot', 'relayFrom']) point(leg[k], `${part.id}.${k}`)
      for (const k of ['startedAt', 'departedAt', 'deliveredAt', 'pickedAt', 'arrivedAt']) {
        assert.ok(Number.isFinite(leg[k]), `${part.id} missing timestamp ${k}`)
      }
      assert.ok(leg.startedAt <= leg.departedAt + EPS, `${part.id} started<=departed`)
      assert.ok(leg.departedAt <= leg.deliveredAt + EPS, `${part.id} departed<=delivered`)
      assert.ok(leg.deliveredAt <= leg.pickedAt + EPS, `${part.id} delivered<=picked`)
      assert.ok(leg.pickedAt <= leg.arrivedAt + EPS, `${part.id} picked<=arrived`)
      assert.ok(Number.isInteger(leg.worker) && leg.worker >= 0 && leg.worker < t.people.length, `${part.id} worker id`)
      assert.ok(Number.isInteger(leg.porter) && leg.porter >= 0 && leg.porter < t.people.length, `${part.id} porter id`)
      assert.ok(Number.isFinite(leg.distance) && leg.distance > 1e-3, `${part.id} haul distance`)
      assert.ok(Number.isFinite(leg.relayDistance) && leg.relayDistance > 1e-3, `${part.id} relay distance`)
      const haulLine = dist(leg.source, leg.depot)
      const relayLine = dist(leg.relayFrom, leg.foot)
      assert.ok(haulLine > 0.2, `${part.id} source->depot must be real travel, got ${haulLine}`)
      assert.ok(relayLine > 0.01, `${part.id} stock->foot must be real travel, got ${relayLine}`)
      assert.ok(leg.distance >= haulLine - EPS, `${part.id} haul path shorter than straight line`)
      assert.ok(leg.relayDistance >= relayLine - EPS, `${part.id} relay path shorter than straight line`)
      assert.ok(dist(leg.depot, stockW) < 0.025, `${part.id} depot must be at stock, got ${dist(leg.depot, stockW)}`)
      assert.ok(dist(leg.foot, dropW) < 0.025, `${part.id} foot must be at drop, got ${dist(leg.foot, dropW)}`)
      if (part.material === 'timber') {
        assert.ok(leg.wood > 0, `${part.id} timber leg must carry wood`)
        near(leg.wood, part.woodCost, 1e-6, `${part.id} per-load wood cost`)
      } else {
        near(leg.wood, 0, 1e-9, `${part.id} non-timber leg must not consume wood`)
      }
      totalWood += leg.wood
      totalLegs++
      const key = [part.id, leg.worker, leg.porter, leg.startedAt, leg.deliveredAt, leg.pickedAt, leg.arrivedAt, leg.source[0], leg.source[1]].join('|')
      assert.ok(!seenKeys.has(key), `duplicate supply route ${key}`)
      seenKeys.add(key)
    }
  }
  assert.equal(checkNoDuplicateSupply(pr), totalLegs)
  assert.equal(totalLegs, pr.plan.loads, 'total supply legs equal planned loads')
  assert.equal(pr.trips, pr.plan.loads, 'trips equal planned loads')
  assert.equal(pr.transfers, pr.plan.loads, 'transfers equal planned loads')
  near(totalWood, pr.totalWood, 1e-5, 'sum of supply wood equals wood budget')
  near(pr.delivered, pr.totalWood, 1e-5)
  near(pr.inTransit, 0, 1e-9)
}

function pinNonBuilders(t, pr) {
  const others = t.people.filter(p => p.buildId !== pr.id)
  if (others.length && others.some(p => p.job !== 4 || p.until < t.time + 10)) {
    t.direct(new Set(others.map(p => p.i)), 4)
  }
}

assert.equal(smallBp.size, 'small')
assert.ok(smallBp.scale >= SIZES.small.min / 100 && smallBp.scale <= SIZES.small.max / 100)
assert.equal(smallBp.scale, 0.64)

// 1. hut.json small fixed scale driven by Tribe + study: all roles, supply chain, accounting,
//    save/replay mid-flight and completed, benefits only after completion.
{
  const study = createStudy(SEED)
  const t = new Tribe(SEED)
  const res = t.buildProject(smallBp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  assert.equal(pr.bp.size, 'small')
  assert.equal(pr.bp.scale, smallBp.scale)
  assert.equal(pr.plan.size, 'small')
  assert.equal(pr.plan.scale, smallBp.scale)
  assert.ok(pr.plan.effects.timber > 0)
  study.record(t, 'build', { bp: smallBp })
  assert.equal(study.events.length, 1)

  const roles = new Set()
  const phases = new Set()
  let midSaved = null
  let midReplayed = false
  for (let n = 0; n < 180 * 30 && !pr.completed; n++) {
    assert.equal(completedEffect(t, 'timber'), 0, 'unfinished project must grant no benefit')
    t.tick(DT)
    study.step(t)
    phases.add(pr.phase)
    for (const p of t.people) {
      if (p.buildId === pr.id && p.partRole) roles.add(p.partRole)
    }
    checkOnlineWoodAccounting(t, pr)
    if (!midSaved && pr.inTransit > 1e-6 && pr.delivered > 0 && !pr.completed) {
      midSaved = JSON.parse(study.downloadJSON(t))
      assert.equal(midSaved.events[0].data.bp.size, 'small')
      assert.equal(midSaved.events[0].data.bp.scale, smallBp.scale)
      const mp = midSaved.projects[0]
      assert.equal(mp.bp.size, 'small')
      assert.equal(mp.bp.scale, smallBp.scale)
      assert.equal(mp.plan.size, 'small')
      assert.equal(mp.plan.scale, smallBp.scale)
      assert.ok(mp.inTransit > 0, 'mid-flight save must retain in-transit wood')
      assert.ok(midSaved.final.treatment.projects[0].inTransit > 0)
      assert.equal(mp.completed, false)
      assert.equal(mp.finishedAt, null)
      near(mp.inTransit, pr.inTransit, 1e-9)
      const r = study.replay(t)
      assert.equal(r.ok, true, 'replay must reproduce in-flight project data')
      assert.equal(r.steps, study.steps)
      midReplayed = true
    }
  }
  assert.equal(pr.completed, true)
  assert.ok(midSaved && midReplayed, 'must save and replay while materials are in transit')
  for (const role of ['toSource', 'loading', 'toStock', 'unloading', 'placeToStock', 'pickup', 'toInstall', 'toRig', 'placing']) {
    assert.ok(roles.has(role), `missing crew role ${role}`)
  }
  for (const phase of ['gather', 'foundation', 'frame', 'roof', 'complete']) assert.ok(phases.has(phase), `missing phase ${phase}`)
  assertSupplyComplete(pr, t)
  assert.ok(Number.isFinite(pr.finishedAt))
  near(pr.finishedAt, t.time, 1e-9)

  const finalSave = JSON.parse(study.downloadJSON(t))
  assert.equal(finalSave.events[0].data.bp.size, 'small')
  assert.equal(finalSave.events[0].data.bp.scale, smallBp.scale)
  const fp = finalSave.projects[0]
  assert.equal(fp.bp.size, 'small')
  assert.equal(fp.bp.scale, smallBp.scale)
  assert.equal(fp.plan.size, 'small')
  assert.equal(fp.plan.scale, smallBp.scale)
  assert.equal(fp.completed, true)
  assert.ok(Number.isFinite(fp.finishedAt))
  assert.equal(fp.inTransit, 0)
  assert.equal(fp.delivered, pr.totalWood)
  assert.equal(fp.trips, pr.plan.loads)
  assert.equal(fp.transfers, pr.plan.loads)
  assert.equal(fp.parts.length, pr.parts.length)
  for (let i = 0; i < fp.parts.length; i++) {
    assert.equal(fp.parts[i].status, 'installed')
    assert.equal(fp.parts[i].supply.length, pr.parts[i].loadCount)
    for (const leg of fp.parts[i].supply) {
      for (const k of ['source', 'depot', 'foot', 'worker', 'porter', 'startedAt', 'departedAt', 'deliveredAt', 'pickedAt', 'arrivedAt']) {
        assert.ok(leg[k] !== undefined && leg[k] !== null, `saved leg missing ${k}`)
      }
    }
  }
  assert.equal(study.replay(t).ok, true, 'replay must reproduce completed project and size')
  near(completedEffect(t, 'timber'), pr.plan.effects.timber)
  assert.ok(completedEffect(t, 'timber') > 0, 'completed project must grant its real benefit')

  const a = new Tribe(SEED)
  const b = new Tribe(SEED)
  b.projects = [{ id: pr.id, bp: pr.bp, plan: pr.plan, completed: true, finishedAt: pr.finishedAt, elementState: pr.elementState }]
  for (let n = 0; n < 360; n++) { a.tick(DT); b.tick(DT) }
  assert.ok(b.wood > a.wood + 0.05, `completed timber benefit must affect real wood production (${a.wood} -> ${b.wood})`)
  console.log('PASS 1 small hut study run: 9 roles, supply chains, timber accounting, save/replay, real completion benefit; finished at', pr.finishedAt.toFixed(2), 's')

  // 2. wonder vs small measured duration on the same hut drawing.
  const wonderBp = resolveSize(hutRaw, 'wonder', () => FIXED_ROLL)
  const wt = new Tribe(SEED)
  const wr = wt.buildProject(wonderBp)
  assert.equal(wr.ok, true, wr.msg)
  const wp = wr.project
  assert.equal(wp.bp.size, 'wonder')
  assert.equal(wp.bp.scale, wonderBp.scale)
  for (let n = 0; n < 600 * 30 && !wp.completed; n++) wt.tick(DT)
  assert.equal(wp.completed, true)
  assert.ok(Number.isFinite(wp.finishedAt))
  assert.ok(wp.finishedAt > pr.finishedAt * 3, `wonder ${wp.finishedAt.toFixed(2)}s must exceed 3x small ${pr.finishedAt.toFixed(2)}s`)
  assert.ok(wp.parts.some(p => p.loadCount > 1), 'wonder must exercise multi-load parts')
  assertSupplyComplete(wp, wt)
  console.log('PASS 2 same hut wonder duration', wp.finishedAt.toFixed(2), 's > 3 x small', pr.finishedAt.toFixed(2), 's; multi-load supply verified')
}

// 3. Mixed-material coverage: every material leg has real source->depot->foot movement, worker ids and ordered timestamps.
{
  const mixedRaw = {
    building: 'free', name: '四材小亭', site: 'south', element: 'wood', forms: [
      ['box', 'timber', '#4B3328', 0, 10, 0, 20, 20, 20],
      ['box', 'stone', '#778899', 25, 10, 0, 20, 20, 20],
      ['box', 'tile', '#884422', -25, 10, 0, 20, 20, 20],
      ['box', 'bronze', '#AA8833', 0, 10, 25, 20, 20, 20]
    ]
  }
  const bp = resolveSize(mixedRaw, 'small', () => FIXED_ROLL)
  const t = new Tribe(SEED)
  const res = t.buildProject(bp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  assert.deepEqual(new Set(pr.parts.map(p => p.material)), new Set(['timber', 'stone', 'tile', 'bronze']))
  for (let n = 0; n < 180 * 30 && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    t.tick(DT)
  }
  assert.equal(pr.completed, true)
  assertSupplyComplete(pr, t)
  for (const mat of ['timber', 'stone', 'tile', 'bronze']) {
    assert.ok(pr.parts.filter(p => p.material === mat).every(p => p.supply.length === p.loadCount), `${mat} supply complete`)
  }
  console.log('PASS 3 all four materials source->depot->foot routes verified')
}

// 4. Isolated exact wood conservation across whole project.
{
  const t = new Tribe(SEED)
  const res = t.buildProject(smallBp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  pinNonBuilders(t, pr)
  const total = t.wood + pr.delivered + pr.inTransit
  for (let n = 0; n < 180 * 30 && !pr.completed; n++) {
    pinNonBuilders(t, pr)
    const beforeWood = t.wood
    const beforeTransit = pr.inTransit
    t.tick(DT)
    near(t.wood + pr.delivered + pr.inTransit, total, 1e-6, 'isolated stock+delivered+inTransit must stay constant')
    if (pr.inTransit > beforeTransit + 1e-9) assert.ok(t.wood < beforeWood - 1e-9, 'loading wood must deduct real stock')
    checkOnlineWoodAccounting(t, pr)
  }
  assert.equal(pr.completed, true)
  near(t.wood + pr.delivered + pr.inTransit, total, 1e-6)
  near(t.wood, total - pr.totalWood, 1e-5, 'completed project consumed exactly totalWood')
  assertSupplyComplete(pr, t)
  console.log('PASS 4 exact isolated timber conservation from stock through transit to completion')
}

// 5. Remove individual porters/relay carriers one at a time: no wood loss, no duplicate supply,
//    and the remaining crew still finishes the project.
{
  const cases = [
    ['fetch-loading', (p) => p.siteLeg === 'fetch' && p.partRole === 'loading' && p.carry && p.buildLoad > 0],
    ['fetch-toStock', (p) => p.siteLeg === 'fetch' && p.partRole === 'toStock' && p.carry && p.buildLoad > 0 && p.shipment.distance > 0.01],
    ['transfer-placeToStock', (p) => p.siteLeg === 'transfer' && p.partRole === 'placeToStock' && !p.carry],
    ['transfer-pickup', (p) => p.siteLeg === 'transfer' && p.partRole === 'pickup' && p.carry],
    ['transfer-toInstall', (p, pr) => p.siteLeg === 'transfer' && p.partRole === 'toInstall' && p.carry && pr.parts[p.siteIndex].supply[pr.parts[p.siteIndex].atFoot]?.relayDistance > 0.01],
    ['placing', (p) => p.siteLeg === 'install' && p.partRole === 'placing' && p.siteElapsed > 0.2]
  ]
  for (const [name, match] of cases) {
    const t = new Tribe(SEED)
    const res = t.buildProject(smallBp)
    assert.equal(res.ok, true, res.msg)
    const pr = res.project
    pinNonBuilders(t, pr)
    const total0 = t.wood + pr.delivered + pr.inTransit
    let worker = null
    for (let n = 0; n < 150 * 30 && !worker && !pr.completed; n++) {
      pinNonBuilders(t, pr)
      t.tick(DT)
      near(t.wood + pr.delivered + pr.inTransit, total0, 1e-6, `${name}: conservation while searching state`)
      worker = t.people.find(p => p.buildId === pr.id && match(p, pr))
    }
    assert.ok(worker, `could not find state ${name}`)
    const idx = worker.siteIndex
    const part = pr.parts[idx]
    const before = {
      wood: t.wood, delivered: pr.delivered, transit: pr.inTransit, trips: pr.trips, transfers: pr.transfers,
      atStock: part.atStock, atFoot: part.atFoot, supplyLen: part.supply.length,
      refs: part.supply.slice(), load: worker.buildLoad, role: worker.partRole,
      currentLeg: part.supply[part.atFoot] || null, totalLegs: pr.parts.reduce((s, p) => s + p.supply.length, 0)
    }
    t.direct(new Set([worker.i]), 0)
    assert.equal(worker.buildId, 0)
    assert.equal(worker.partRole, null)
    assert.equal(worker.carry, false)
    assert.equal(worker.buildLoad, 0)
    assert.equal(part.active, null)
    assert.equal(part.supply.length, before.supplyLen, `${name}: supply entries not added/removed`)
    assert.ok(part.supply.every((leg, i) => leg === before.refs[i]), `${name}: same leg objects retained`)
    assert.equal(pr.parts.reduce((s, p) => s + p.supply.length, 0), before.totalLegs, `${name}: total legs unchanged`)
    checkNoDuplicateSupply(pr)

    if (name.startsWith('fetch-')) {
      assert.ok(before.load > 1e-6)
      near(t.wood, before.wood + before.load, 1e-9, `${name}: carried wood refunded to stock`)
      near(pr.inTransit, before.transit - before.load, 1e-9, `${name}: in-transit cleared`)
      assert.equal(pr.delivered, before.delivered)
      assert.equal(pr.trips, before.trips)
      assert.equal(pr.transfers, before.transfers)
      assert.equal(part.status, 'waiting')
      assert.equal(part.supply.length, before.supplyLen)
    } else if (name === 'transfer-placeToStock') {
      assert.ok(before.atStock > 0)
      near(t.wood, before.wood, 1e-9)
      assert.equal(pr.delivered, before.delivered)
      assert.equal(pr.inTransit, before.transit)
      assert.equal(pr.trips, before.trips)
      assert.equal(pr.transfers, before.transfers)
      assert.equal(part.atStock, before.atStock, `${name}: stock count untouched before pickup`)
      assert.equal(part.atFoot, before.atFoot)
      assert.ok(before.currentLeg && !('pickedAt' in before.currentLeg))
    } else if (name === 'placing') {
      near(t.wood, before.wood, 1e-9)
      assert.equal(pr.delivered, before.delivered)
      assert.equal(pr.inTransit, before.transit)
      assert.equal(pr.trips, before.trips)
      assert.equal(pr.transfers, before.transfers)
      assert.equal(part.atFoot, part.loadCount)
      assert.equal(part.status, 'stocked')
      assert.equal(part.installer, null)
      assert.equal(part.lift, 0)
      assert.equal(part.placingStartedAt, null)
    } else {
      near(t.wood, before.wood, 1e-9)
      assert.equal(pr.delivered, before.delivered)
      assert.equal(pr.inTransit, before.transit)
      assert.equal(pr.trips, before.trips)
      assert.equal(pr.transfers, before.transfers)
      assert.equal(part.atStock, before.atStock + 1, `${name}: picked load returned to stock once`)
      assert.ok(part.atStock <= part.loadCount, `${name}: stock count cannot exceed loads`)
      assert.equal(part.atFoot, before.atFoot, `${name}: not counted at foot`)
      const leg = part.supply[part.atFoot]
      assert.ok(leg && before.currentLeg === leg)
      assert.ok(!('pickedAt' in leg) && !('porter' in leg) && !('relayFrom' in leg) && !('relayDistance' in leg),
        `${name}: relay fields cleared for a clean re-pick`)
      assert.equal(part.status, part.supply.length === part.loadCount ? 'stocked' : 'waiting')
    }
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-6, `${name}: conservation after removal`)

    for (let n = 0; n < 200 * 30 && !pr.completed; n++) {
      pinNonBuilders(t, pr)
      t.tick(DT)
      near(t.wood + pr.delivered + pr.inTransit, total0, 1e-6, `${name}: conservation after removal`)
    }
    assert.equal(pr.completed, true, `${name}: remaining crew must still complete`)
    near(t.wood + pr.delivered + pr.inTransit, total0, 1e-6, `${name}: final conservation`)
    near(t.wood, total0 - pr.totalWood, 1e-5, `${name}: exact wood consumed`)
    assertSupplyComplete(pr, t)
    console.log(`PASS 5 removal (${name}) from worker ${worker.i} preserved materials and still completed`)
  }
}

// 6. Pull every builder away: project pauses; restoring them lets it complete; study replays the whole run.
{
  const t = new Tribe(SEED)
  const study = createStudy(SEED)
  const res = t.buildProject(smallBp)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  study.record(t, 'build', { bp: smallBp })
  for (let n = 0; n < 150 * 30 && !pr.completed && (pr.placed < 2 || pr.delivered < 1); n++) {
    t.tick(DT)
    study.step(t)
  }
  const ids = t.people.filter(p => p.buildId === pr.id).map(p => p.i)
  assert.ok(ids.length > 0)
  t.direct(new Set(ids), 0)
  study.record(t, 'order', { ids, job: 0, spot: null })
  assert.equal(pr.workers, 0)
  assert.equal(pr.inTransit, 0)
  const frozen = {
    progress: pr.progress, delivered: pr.delivered, placed: pr.placed,
    trips: pr.trips, transfers: pr.transfers,
    installed: pr.parts.filter(p => p.status === 'installed').length
  }
  for (let n = 0; n < 120; n++) {
    t.tick(DT)
    study.step(t)
    assert.equal(pr.workers, 0, 'all pulled builders stay away during pause')
    assert.equal(pr.completed, false)
    assert.equal(pr.inTransit, 0)
    assert.equal(pr.progress, frozen.progress, 'paused progress cannot change')
    assert.equal(pr.delivered, frozen.delivered, 'paused delivery cannot change')
    assert.equal(pr.placed, frozen.placed)
    assert.equal(pr.trips, frozen.trips)
    assert.equal(pr.transfers, frozen.transfers)
    assert.equal(pr.parts.filter(p => p.status === 'installed').length, frozen.installed)
  }
  t.direct(new Set(ids), -1)
  study.record(t, 'order', { ids, job: -1, spot: null })
  let rejoined = false
  for (let n = 0; n < 220 * 30 && !pr.completed; n++) {
    t.tick(DT)
    study.step(t)
    if (pr.workers > 0) rejoined = true
  }
  assert.ok(rejoined, 'pulled builders must be able to rejoin the project roster')
  assert.equal(pr.completed, true, 'project must complete after builders return')
  assertSupplyComplete(pr, t)
  const rr = study.replay(t)
  assert.equal(rr.ok, true, 'study replay must reproduce pause/return and completion')
  console.log('PASS 6 all builders pulled pauses, roster returns and completes; study replay ok')
}

console.log('ALL SITECREW TESTS PASSED')
