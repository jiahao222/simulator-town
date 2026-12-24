import assert from 'node:assert/strict'
import fs from 'node:fs'
import { SIZES, readSpec, sizeFromText, resolveSize, scaleOf, sizedWood, benefitPlan, workPlan, completedEffect } from './workspec.js'
import { normalizeBlueprint, costOf } from './blueprint.js'
import { normalizeFree, freeCost, freeParts } from './freeform.js'
import { validateDrawing, drawingFor, partsFor } from './joinery.js'

const clone = (v) => JSON.parse(JSON.stringify(v))
const near = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)
const hutRaw = JSON.parse(fs.readFileSync(new URL('./hut.json', import.meta.url), 'utf8')).blueprint

// readSpec：size / scale / benefits 严格校验与拷贝。
assert.deepEqual(readSpec({}), {})
assert.deepEqual(readSpec({ size: 'small' }), { size: 'small' })
for (const bad of [{ size: 'tiny' }, { size: 1 }, { size: 'Small' }]) {
  assert.equal(readSpec(bad), null)
}
for (const size of ['small', 'medium', 'large', 'wonder']) {
  const band = SIZES[size]
  assert.deepEqual(readSpec({ size, scale: band.min / 100 }), { size, scale: band.min / 100 })
  assert.deepEqual(readSpec({ size, scale: band.max / 100 }), { size, scale: band.max / 100 })
  assert.equal(readSpec({ size, scale: band.min / 100 - 0.01 }), null)
  assert.equal(readSpec({ size, scale: band.max / 100 + 0.01 }), null)
  assert.equal(readSpec({ size, scale: (band.min / 100 + 0.005) }), null)
}
assert.equal(readSpec({ scale: 0.9 }), null)
assert.equal(readSpec({ size: 'medium', scale: '0.9' }), null)
assert.equal(readSpec({ size: 'medium', scale: NaN }), null)
assert.equal(readSpec({ size: 'medium', scale: Infinity }), null)

const benefits = ['faith', 'craft']
const bs = readSpec({ benefits })
assert.deepEqual(bs, { benefits: ['faith', 'craft'] })
assert.notEqual(bs.benefits, benefits)
benefits.push('food')
assert.deepEqual(bs.benefits, ['faith', 'craft'])
assert.deepEqual(readSpec({ benefits: ['defense', 'food', 'timber'] }), { benefits: ['defense', 'food', 'timber'] })
for (const bad of [[], ['faith', 'faith'], ['gold'], 'faith', null, ['faith', 'food', 'timber', 'craft']]) {
  assert.equal(readSpec({ benefits: bad }), null)
}

// sizeFromText：大小中奇观、否定/误判防护。
assert.equal(sizeFromText('造一座特别大的楼'), 'wonder')
assert.equal(sizeFromText('建一个小型草房子'), 'small')
assert.equal(sizeFromText('建造大理石像'), null)
assert.equal(sizeFromText('建造一座大理石像'), null)
assert.equal(sizeFromText('在中山建造神殿'), null)
assert.equal(sizeFromText('在汉中造一座楼'), null)
assert.equal(sizeFromText('建造中式的楼'), null)
assert.equal(sizeFromText('建造大型神殿'), 'large')
assert.equal(sizeFromText('建造中型神殿'), 'medium')
assert.equal(sizeFromText('建造奇观神殿'), 'wonder')
assert.equal(sizeFromText('建造小型神殿'), 'small')

// 四档随机区间上下界与抽样锁定。
for (const [size, band] of Object.entries(SIZES)) {
  const lo = resolveSize({ building: 'temple' }, size, () => 0)
  assert.equal(lo.size, size)
  assert.equal(lo.scale, band.min / 100)
  assert.equal(lo.benefits.length, band.perks)
  const hi = resolveSize({ building: 'temple' }, size, () => 1)
  assert.equal(hi.scale, band.max / 100)
}
const lockedRaw = { building: 'temple', size: 'large', scale: 1.25, benefits: ['food', 'defense'] }
let rolls = 0
const locked = resolveSize(lockedRaw, 'auto', () => { rolls++; return 0 })
assert.equal(rolls, 0)
assert.equal(locked.scale, 1.25)
assert.deepEqual(locked.benefits, ['food', 'defense'])
assert.equal(resolveSize(locked, 'large', () => 0).scale, 1.25)
assert.equal(resolveSize(lockedRaw, 'wonder', () => 0).scale, 1.54)
assert.equal(scaleOf({ size: 'large', scale: 1.25 }), 1.25)
near(scaleOf({ size: 'large' }), (116 + 134) / 200)

// 模型字段对经典图纸和自由图纸的校验，含非法字段拒绝。
const classicRaw = {
  building: 'temple', name: '潮音神殿', site: 'east', bays: 3, depth: 2, levels: 2, steps: 3,
  roof: 'gable', material: 'wood', accent: 'jade', courtyard: false, element: 'water',
  size: 'large', scale: 1.25, benefits: ['food', 'defense']
}
const classic = normalizeBlueprint(classicRaw)
assert.ok(classic)
assert.equal(classic.size, 'large')
assert.equal(classic.scale, 1.25)
assert.deepEqual(classic.benefits, ['food', 'defense'])
assert.notEqual(classic.benefits, classicRaw.benefits)
for (const patch of [
  { size: 'huge' }, { scale: 1.1 }, { scale: 1.255 }, { benefits: [] },
  { benefits: ['faith', 'faith'] }, { benefits: ['gold'] }, { benefits: ['faith', 'food', 'timber', 'craft'] }
]) {
  const raw = { ...classicRaw, ...patch }
  if (patch.scale !== undefined) delete raw.size
  assert.equal(normalizeBlueprint(raw), null, JSON.stringify(patch))
}

const freeBase = {
  building: 'free', name: '玄岩石像', site: 'east', element: 'earth',
  forms: [['box', 'stone', '#778899', 0, 10, 0, 20, 20, 20]]
}
const freeRaw = { ...freeBase, size: 'wonder', scale: 1.66, benefits: ['faith'] }
const freeBp = normalizeFree(freeRaw)
assert.ok(freeBp)
assert.equal(freeBp.size, 'wonder')
assert.equal(freeBp.scale, 1.66)
assert.deepEqual(freeBp.benefits, ['faith'])
for (const patch of [
  { size: 'giant' }, { scale: 1.54 }, { scale: 1.661 }, { benefits: [] },
  { benefits: ['faith', 'faith'] }, { benefits: ['nope'] }, { extra: 1 }
]) {
  const raw = { ...freeRaw, ...patch }
  if (patch.scale !== undefined) delete raw.size
  assert.equal(normalizeFree(raw), null, JSON.stringify(patch))
}

// 旧图兼容：省略新字段仍可规范化/计价，resolveSize 再补默认中档。
const oldClassic = normalizeBlueprint({ building: 'temple' })
assert.ok(oldClassic)
for (const key of ['size', 'scale', 'benefits']) assert.equal(key in oldClassic, false)
assert.ok(Number.isInteger(costOf({ building: 'temple' })) && costOf({ building: 'temple' }) >= 8)
const upgradedClassic = resolveSize(oldClassic, 'auto', () => 0)
assert.equal(upgradedClassic.size, 'medium')
assert.equal(upgradedClassic.scale, 0.86)
assert.ok(upgradedClassic.benefits.length >= 1)

const oldFree = normalizeFree(clone(hutRaw))
assert.ok(oldFree)
for (const key of ['size', 'scale', 'benefits']) assert.equal(key in oldFree, false)
assert.ok(freeCost(clone(hutRaw)) > 0)
assert.ok(freeParts(oldFree).length > 0)
const upgradedFree = resolveSize(oldFree, 'auto', () => 0)
assert.equal(upgradedFree.size, 'medium')
assert.equal(upgradedFree.scale, 0.86)

// joinery：旧经典图缺省柱网可用，带倍率图纸按倍率缩放全部构件坐标。
const oldDrawing = drawingFor(oldClassic)
assert.ok(oldDrawing)
assert.equal(oldDrawing.posts.length, 16)
assert.equal(oldDrawing.beams.length, 24)
const { size: _size, scale: _scale, benefits: _benefits, ...plainRaw } = classicRaw
const plainBp = normalizeBlueprint(plainRaw)
const drawing = drawingFor(plainBp)
assert.ok(drawing)
assert.equal(drawing.posts.length, 12)
assert.equal(drawing.beams.length, 17)
assert.equal(validateDrawing({ ...drawing, timber: 'steel' }), null)
assert.equal(validateDrawing({ ...drawing, beams: [...drawing.beams.slice(0, -1), drawing.beams[0]] }), null)
const baseParts = partsFor(plainBp)
assert.ok(baseParts.length > 0)
const scaledBp = normalizeBlueprint({ ...classicRaw, size: 'large', scale: 1.25 })
const scaledParts = partsFor(scaledBp)
assert.equal(scaledParts.length, baseParts.length)
for (let i = 0; i < baseParts.length; i++) {
  const a = baseParts[i], b = scaledParts[i]
  near(b.x, a.x * 1.25)
  near(b.y, a.y * 1.25)
  near(b.z, a.z * 1.25)
  for (let k = 0; k < 3; k++) {
    near(b.from[k], a.from[k] * 1.25)
    near(b.to[k], a.to[k] * 1.25)
  }
}

// 纯石奇观：无木料、多趟、耗时更长、难度更高。
const wonderBp = (material) => resolveSize(normalizeFree({
  ...freeBase,
  name: material === 'stone' ? '玄岩巨像' : '巨木神像',
  forms: [['box', material, material === 'stone' ? '#778899' : '#886644', 0, 10, 0, 20, 20, 20]],
  size: 'wonder'
}), 'auto', () => 0.5)
const stoneWonder = wonderBp('stone')
const timberWonder = wonderBp('timber')
const stoneSmall = resolveSize(normalizeFree({
  ...freeBase, size: 'small', name: '小石像'
}), 'auto', () => 0.5)
const stonePlan = workPlan(stoneWonder, freeParts(stoneWonder)).plan
const timberPlan = workPlan(timberWonder, freeParts(timberWonder)).plan
const stoneSmallPlan = workPlan(stoneSmall, freeParts(stoneSmall)).plan
assert.equal(freeCost(stoneWonder), 0)
assert.ok(freeCost(timberWonder) > 0)
assert.equal(stonePlan.materials.timber, 0)
assert.ok(stonePlan.materials.stone > 0)
assert.ok(stonePlan.loads > timberPlan.loads)
assert.ok(stonePlan.seconds > timberPlan.seconds)
assert.ok(stonePlan.loads > stoneSmallPlan.loads)
assert.ok(stonePlan.seconds > stoneSmallPlan.seconds)
assert.equal(stonePlan.difficulty, '旷世奇观')
assert.notEqual(stoneSmallPlan.difficulty, stonePlan.difficulty)

// 同一 hut.json：尺寸/木料预算/工期/效果逐档增加，趟数也应逐档增加。
{
  const base = normalizeFree(clone(hutRaw))
  const rows = ['small', 'medium', 'large', 'wonder'].map(size => {
    const bp = resolveSize(base, size, () => 0.5)
    const parts = freeParts(bp)
    const plan = workPlan(bp, parts).plan
    return { size, bp, plan, parts, cost: freeCost(bp) }
  })
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1], cur = rows[i]
    assert.ok(cur.bp.scale > prev.bp.scale, `${cur.size} scale`)
    assert.ok(cur.plan.width > prev.plan.width, `${cur.size} width`)
    assert.ok(cur.plan.depth > prev.plan.depth, `${cur.size} depth`)
    assert.ok(cur.plan.height > prev.plan.height, `${cur.size} height`)
    assert.ok(cur.cost > prev.cost, `${cur.size} cost`)
    assert.ok(cur.plan.seconds > prev.plan.seconds, `${cur.size} seconds`)
    const effectsOf = (plan) => Object.values(plan.effects).reduce((a, b) => a + b, 0)
    assert.ok(effectsOf(cur.plan) > effectsOf(prev.plan), `${cur.size} effects`)
    assert.equal(Object.keys(cur.plan.effects).length, SIZES[cur.size].perks)
    for (const [key, value] of Object.entries(cur.plan.effects)) {
      if (key in prev.plan.effects) assert.ok(value > prev.plan.effects[key], `${cur.size} ${key}`)
    }
    assert.ok(cur.plan.reward.length > 0)
  }
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].plan.loads > rows[i - 1].plan.loads,
      `${rows[i].size} loads ${rows[i].plan.loads} should exceed ${rows[i - 1].plan.loads}`)
  }
  assert.ok(sizedWood(rows[3].bp, 1) > sizedWood(rows[0].bp, 1))
  assert.deepEqual(benefitPlan(rows[3].bp), { effects: rows[3].plan.effects, reward: rows[3].plan.reward })
  near(completedEffect({
    projects: [
      { completed: true, plan: { effects: { faith: 0.1 } } },
      { completed: false, plan: { effects: { faith: 0.5 } } },
      { completed: true, plan: { effects: { faith: 0.2, food: 0.3 } } }
    ]
  }, 'faith'), 0.3)
  assert.equal(completedEffect({ projects: [] }, 'faith'), 0)
}
