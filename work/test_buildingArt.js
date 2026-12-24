// 建筑美术模块单测：按真实蓝图与逐件施工状态检查数值、依赖与幽灵预览。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  Group, Matrix4, Vector3, Quaternion, Box3
} from 'three'
import { makeBuilding } from './buildingArt.js'
import { partsFor, drawingFor } from './joinery.js'
import { normalizeBlueprint } from './blueprint.js'

const design = JSON.parse(fs.readFileSync(new URL('./deepseek-design.json', import.meta.url), 'utf8'))
const bp = normalizeBlueprint(design.blueprint)
assert.ok(bp, '实际蓝图应通过规范化')
const drawing = drawingFor(bp)
assert.ok(drawing && drawing.timber === 'oak' && drawing.tile === 'celadon', '实际蓝图应保留细节图')

const rawParts = partsFor(bp)
assert.ok(rawParts.length > 20, '构件清单应有足够构件')
assert.equal(rawParts.filter(p => p.kind === 'foundation').length, 12)
assert.equal(rawParts.filter(p => p.kind === 'roof').length, 4)
assert.equal(rawParts.filter(p => p.kind === 'finish').length, 1)

function makeProj(parts, overrides = {}) {
  return {
    bp,
    parts: parts.map((p, i) => ({
      ...p,
      status: 'waiting',
      lift: 0,
      stock: [0.076 + (i % 4) * 0.004, 0, -0.03 + (i % 5) * 0.004],
      ...overrides
    })),
    progress: 0,
    completed: false,
    delivered: 0,
    inTransit: 0,
    totalWood: 20
  }
}
const pr = makeProj(rawParts)
const root = new Group()
const update = makeBuilding(root, pr, false)
const art = root.getObjectByName('buildingArt')
assert.ok(art)
const get = name => root.getObjectByName(name)

function matAt(mesh, slot) {
  const m = new Matrix4()
  mesh.getMatrixAt(slot, m)
  return m
}
function posAt(mesh, slot) {
  const m = matAt(mesh, slot)
  const p = new Vector3(), q = new Quaternion(), s = new Vector3()
  m.decompose(p, q, s)
  return { p, q, s, m }
}
function visible(name) {
  const obj = get(name)
  return !!(obj && obj.visible)
}
function assertFiniteInstances(name) {
  const mesh = get(name)
  assert.ok(mesh && mesh.isInstancedMesh, name + ' 应为 InstancedMesh')
  const arr = mesh.instanceMatrix.array
  for (const v of arr) assert.ok(Number.isFinite(v), name + ' 实例矩阵含非有限值')
}
function assertClose(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} != ${b}`)
}
function countDrawables(group) {
  let n = 0
  group.traverse(o => { if (o.isMesh || o.isInstancedMesh) n++ })
  return n
}
function setStatuses(filter, patch) {
  for (const p of pr.parts) if (filter(p)) Object.assign(p, patch)
}

// 1. 初始全部等待：无静态假模型、无假木堆、实例全隐藏
assert.equal(get('deliveredLogs'), undefined, '不应再有假原木堆')
assert.ok(countDrawables(root) <= 42, '每建筑 drawcall 应 <=42')
update(pr, 0)
for (const k of ['build_0', 'build_dg1', 'build_dg2', 'build_4', 'build_roofTrim', 'build_7', 'roofZone0']) {
  assert.equal(visible(k), false, k + ' 初始不可见')
}
for (const name of ['partRaw_foundation', 'partRef_foundation', 'partRaw_post', 'partRef_post', 'partRaw_beam', 'partRef_beam', 'partRaw_roof', 'partRef_roof']) {
  assertFiniteInstances(name)
  const { s } = posAt(get(name), 0)
  assert.ok(Math.abs(s.x) < 1e-6 && Math.abs(s.y) < 1e-6, name + ' 等待时隐藏')
}

// 2. 构件交付堆料：原料位于 part.stock；placing 举升过渡；installed 严格对齐蓝图
const f0 = pr.parts[0]
f0.status = 'stocked'
update(pr, 1)
{
  const { p, s } = posAt(get('partRaw_foundation'), 0)
  assertClose(p.x, f0.stock[0], 1e-5, 'stock x')
  assertClose(p.y, f0.stock[1], 1e-5, 'stock y')
  assertClose(p.z, f0.stock[2], 1e-5, 'stock z')
  assertClose(s.x, 1, 1e-5, 'stock raw scale')
  assert.equal(visible('build_0'), false, '柱脚未齐时基础面不出现')
}
f0.status = 'placing'
f0.lift = 0.5
update(pr, 1.5)
{
  const raw = posAt(get('partRaw_foundation'), 0)
  const ref = posAt(get('partRef_foundation'), 0)
  assert.ok(raw.s.x > 0 && raw.s.x < 1, 'placing 原料渐隐')
  assert.ok(ref.s.x > 0 && ref.s.x < 1, 'placing 精材渐显')
  assert.ok(raw.p.x > Math.min(f0.stock[0], f0.x) - 1e-4 && raw.p.x < Math.max(f0.stock[0], f0.x) + 1e-4, 'placing 沿搬运路径过渡')
  assert.notEqual(Math.sign(raw.p.y - f0.stock[1]), 0, 'placing 应被举升')
}
f0.status = 'installed'
f0.lift = 1
update(pr, 2)
{
  const { p, s } = posAt(get('partRef_foundation'), 0)
  assertClose(p.x, f0.x, 1e-6, 'foundation installed x')
  assertClose(p.y, f0.y, 1e-6, 'foundation installed y')
  assertClose(p.z, f0.z, 1e-6, 'foundation installed z')
  assertClose(s.y, f0.to[1] - f0.from[1], 1e-6, 'foundation installed height')
}
setStatuses(p => p.kind === 'foundation', { status: 'installed', lift: 1 })
update(pr, 3)
assert.equal(visible('build_0'), true, '柱脚全部到位后基础完成')
assert.equal(visible('build_dg1'), false, '未立柱前不出现斗拱')

// 3. 下层柱/梁真实 from/to：柱身方向与长度、梁中点与方向严格对齐
setStatuses(p => p.kind === 'post' && p.floor === 1, { status: 'installed', lift: 1 })
update(pr, 4)
assert.equal(visible('build_4'), false, '只有柱没有梁时墙体/斗拱隐藏')
{
  const p0 = pr.parts.find(p => p.kind === 'post' && p.floor === 1)
  const slot = pr.parts.filter(p => p.kind === 'post').indexOf(p0)
  const { p, q, s, m } = posAt(get('partRef_post'), slot)
  assertClose(p.x, p0.x, 1e-6, 'post x')
  assertClose(p.y, p0.y, 1e-6, 'post y')
  assertClose(p.z, p0.z, 1e-6, 'post z')
  const len = new Vector3(...p0.to).sub(new Vector3(...p0.from)).length()
  assertClose(s.y, len, 1e-5, 'post length')
  const yAxis = new Vector3(m.elements[4], m.elements[5], m.elements[6]).normalize()
  const dir = new Vector3(...p0.to).sub(new Vector3(...p0.from)).normalize()
  assertClose(yAxis.dot(dir), 1, 1e-5, 'post direction')
  void q
}
setStatuses(p => p.kind === 'beam' && p.floor === 1, { status: 'installed', lift: 1 })
update(pr, 5)
assert.equal(visible('build_dg1'), true, '下层梁齐后斗拱出现')
assert.equal(visible('build_4'), true, '下层梁齐后墙体出现')
assert.equal(visible('build_floor2'), true, '底层梁架完成后二层楼面出现')
assert.equal(visible('build_dg2'), false, '二层未立前上层斗拱不出现')
{
  const b0 = pr.parts.find(p => p.kind === 'beam' && p.floor === 1)
  const slot = pr.parts.filter(p => p.kind === 'beam').indexOf(b0)
  const { p, s, m } = posAt(get('partRef_beam'), slot)
  assertClose(p.x, b0.x, 1e-6, 'beam x')
  assertClose(p.y, b0.y, 1e-6, 'beam y')
  assertClose(p.z, b0.z, 1e-6, 'beam z')
  const len = new Vector3(...b0.to).sub(new Vector3(...b0.from)).length()
  assertClose(s.z, len, 1e-5, 'beam length')
  const zAxis = new Vector3(m.elements[8], m.elements[9], m.elements[10]).normalize()
  const dir = new Vector3(...b0.to).sub(new Vector3(...b0.from)).normalize()
  assertClose(zAxis.dot(dir), 1, 1e-5, 'beam direction')
}

// 4. 上层：只立上层柱不悬空出现梁架/墙/屋面
setStatuses(p => p.kind === 'post' && p.floor === 2, { status: 'installed', lift: 1 })
update(pr, 6)
assert.equal(visible('build_dg2'), false, '上层梁未装时斗拱不出现')
assert.equal(visible('roofZone0'), false, '屋面未装时不出现')
setStatuses(p => p.kind === 'beam' && p.floor === 2, { status: 'installed', lift: 1 })
update(pr, 7)
assert.equal(visible('build_dg2'), true, '上层梁齐后斗拱出现')

// 5. 屋面 4 分区按构件依赖逐个显示；屋脊/金饰最后出现
const roofParts = pr.parts.filter(p => p.kind === 'roof')
for (let i = 0; i < roofParts.length; i++) {
  roofParts[i].status = 'installed'
  roofParts[i].lift = 1
  update(pr, 8 + i)
  assert.equal(visible('roofZone' + i), true, '第 ' + (i + 1) + ' 块屋面出现')
  if (i < roofParts.length - 1) {
    assert.equal(visible('roofZone' + (i + 1)), false, '后续屋面未装不出现')
    assert.equal(visible('build_roofTrim'), false, '屋脊未齐不出现')
  }
  const slot = i
  const rp = roofParts[i]
  const { p } = posAt(get('partRef_roof'), slot)
  assertClose(p.x, rp.x, 1e-5, 'roof piece x')
  assertClose(p.y, rp.y, 1e-5, 'roof piece y')
  assertClose(p.z, rp.z, 1e-5, 'roof piece z')
}
assert.equal(visible('build_roofTrim'), true, '屋面齐后屋脊飞檐出现')
assert.equal(visible('build_roofGold'), true, '屋面齐后屋脊金饰出现')
assert.equal(visible('build_7'), false, '装饰件未装前不出现')
setStatuses(p => p.kind === 'finish', { status: 'installed', lift: 1 })
update(pr, 20)
assert.equal(visible('build_7'), true, '装饰件装完后整体金饰出现')
{
  const fn = pr.parts.find(p => p.kind === 'finish')
  const { p } = posAt(get('partRef_finish'), 0)
  assertClose(p.x, fn.x, 1e-6, 'finish x')
  assertClose(p.y, fn.y, 1e-6, 'finish y')
  assertClose(p.z, fn.z, 1e-6, 'finish z')
}

// 6. 完工：完整质感且尺寸/性能约束
pr.completed = true
pr.progress = 1
update(pr, 21)
for (const k of ['build_0', 'build_dg1', 'build_dg2', 'build_4', 'build_floor2', 'build_roofTrim', 'build_roofGold', 'build_7', 'roofZone0', 'roofZone3']) {
  assert.equal(visible(k), true, '完工后 ' + k + ' 可见')
}
assert.ok(countDrawables(root) <= 42, '完工 drawcall <=42')
assert.ok(get('scaffold') && get('scaffold').visible === false, '完工后脚手架隐藏')
{
  const roofBox = new Box3()
  root.updateMatrixWorld(true)
  for (const k of ['roofZone0', 'roofZone1', 'roofZone2', 'roofZone3', 'build_roofTrim', 'build_roofGold']) {
    const g = get(k)
    if (g) roofBox.expandByObject(g)
  }
  const sz = roofBox.getSize(new Vector3())
  assert.ok(sz.x <= 0.1301 && sz.z <= 0.1301, '屋顶范围不超过 .13：' + sz.x + ',' + sz.z)
  assert.ok(sz.x >= 0.026 * bp.bays * 0.95, '屋顶覆盖柱网宽度')
}
// 无 NaN 实例矩阵
for (const name of ['partRaw_foundation', 'partRef_foundation', 'partRaw_post', 'partRef_post', 'partRaw_beam', 'partRef_beam', 'partRaw_roof', 'partRef_roof', 'partRaw_finish', 'partRef_finish']) {
  if (get(name)) assertFiniteInstances(name)
}

// 7. 幽灵预览：无 pr.parts 时回退 partsFor(bp)，含完整柱梁细节
{
  const g1 = new Group()
  const u1 = makeBuilding(g1, { bp }, true)
  assert.equal(typeof u1, 'function')
  const fill = g1.getObjectByName('ghostFill')
  const lines = g1.getObjectByName('ghostLines')
  assert.ok(fill && lines, '幽灵应生成填充与线框')
  assert.ok(fill.geometry.getAttribute('position').count > 1000, '幽灵含完整建筑几何')
  const box = new Box3().setFromObject(fill)
  const sz = box.getSize(new Vector3())
  assert.ok(sz.x <= 0.131 && sz.z <= 0.131, '幽灵尺寸不超地块')
  assert.ok(sz.x >= 0.026 * bp.bays * 0.95, '幽灵覆盖柱网')
  const g2 = new Group()
  makeBuilding(g2, { bp, parts: rawParts }, true)
  const fill2 = g2.getObjectByName('ghostFill')
  assert.equal(fill.geometry.getAttribute('position').count, fill2.geometry.getAttribute('position').count, 'ghost 回退 partsFor 与显式 parts 几何一致')
  u1({}, 0)
}

// 8. 缺省 drawing 回退与三类建筑均可生成，drawcall 仍受限
for (const building of ['temple', 'granary', 'watchtower']) {
  const b = normalizeBlueprint({
    building, name: '回落' + building, site: 'auto', bays: 3, depth: 2, levels: building === 'watchtower' ? 2 : 1,
    steps: 2, roof: building === 'watchtower' ? 'spire' : 'gable', material: 'wood', accent: 'jade', courtyard: false, element: 'earth'
  })
  assert.ok(b)
  const ps = partsFor(b)
  const project = { bp: b, parts: ps.map((p, i) => ({ ...p, status: 'installed', lift: 1, stock: [0.07, 0, 0] })), progress: 1, completed: true }
  const r = new Group()
  makeBuilding(r, project, false)
  assert.ok(countDrawables(r) <= 42, building + ' drawcall <=42')
}

console.log('PASS buildingArt parts=%d draws<=42 ghost+stages', rawParts.length)
