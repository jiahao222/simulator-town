// 《潮生纪》开放造物协议测试：仅测试 freeform / freeShapes / freeArt 及其在蓝图、
// 施工、多场地、手动存档 replay 与 study 回放中的集成。只读 tower.json，不依赖 giant.json。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as THREE from 'three'
import { normalizeFree, validName, freeParts, freeCost, freeLayout } from './freeform.js'
import { formGeometry } from './freeShapes.js'
import { makeFreeArt } from './freeArt.js'
import { normalizeBlueprint, costOf, layoutOf, siteFor } from './blueprint.js'
import { partsFor, drawingFor } from './joinery.js'
import { Tribe } from './sim.js'
import { createStudy } from './study.js'
import { buildSave, parseSave, replaySaveSync } from './savegame.js'
import { divineBonus } from './construction.js'

const clone = (v) => JSON.parse(JSON.stringify(v))
const near = (a, b, eps = 1e-6, msg = '') => {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= eps, `${msg} expected ${b}, got ${a}`)
}
const nearArr = (a, b, eps = 1e-6, msg = '') => {
  assert.equal(a.length, b.length, msg)
  for (let i = 0; i < a.length; i++) near(a[i], b[i], eps, msg + '[' + i + ']')
}

const TOWER_BP = JSON.parse(fs.readFileSync('./tower.json', 'utf8')).blueprint
assert.equal(TOWER_BP.building, 'free')
assert.equal(TOWER_BP.forms.length, 95)

function rowExpandedCount(row) {
  const tag = row[0]
  if (tag === 'loft' || tag === 'mesh') return row.length === 6 ? row[5][0] : 1
  if (tag === 'rod') return row.length === 12 ? row[11][0] : 1
  return (row.length === 10 || row.length === 13) ? row[row.length - 1][0] : 1
}

function towerCounts(bp) {
  let total = 0, timber = 0
  const byMat = { stone: 0, timber: 0, tile: 0, bronze: 0 }
  for (const row of bp.forms) {
    const n = rowExpandedCount(row)
    total += n
    if (row[1] === 'timber') timber += n
    byMat[row[1]] = (byMat[row[1]] || 0) + n
  }
  return { total, timber, byMat }
}

function validateGeometry(row, label = 'form') {
  const geo = formGeometry(row)
  assert.ok(geo instanceof THREE.BufferGeometry, `${label}: not BufferGeometry`)
  assert.equal(geo.index, null, `${label}: must be non-indexed`)
  const keys = Object.keys(geo.attributes).sort()
  assert.deepEqual(keys, ['color', 'normal', 'position'], `${label}: unexpected attributes ${keys}`)
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const col = geo.getAttribute('color')
  assert.ok(pos && nor && col, `${label}: missing attribute`)
  assert.equal(pos.itemSize, 3)
  assert.equal(nor.itemSize, 3)
  assert.equal(col.itemSize, 3)
  assert.ok(pos.count > 0, `${label}: empty geometry`)
  assert.equal(pos.count % 3, 0, `${label}: non-triangle vertex count`)
  assert.equal(nor.count, pos.count)
  assert.equal(col.count, pos.count)
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${label}: non-finite position`)
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i)
    assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz), `${label}: non-finite normal`)
    near(Math.hypot(nx, ny, nz), 1, 2e-3, `${label}: normal not unit`)
    const r = col.getX(i), g = col.getY(i), b = col.getZ(i)
    assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1, `${label}: color out of range`)
  }
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  for (const v of [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z]) assert.ok(Number.isFinite(v), `${label}: bad bbox`)
  for (const ax of ['x', 'y', 'z']) assert.ok(bb.min[ax] <= bb.max[ax], `${label}: inverted bbox`)
  return { geo, bb, pos, nor, col }
}

const BASE_RAW = {
  building: 'free', name: '试造', site: 'auto', element: 'water',
  forms: [['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10]]
}

// ============================================================
// 1. tower.json 蓝图：校验、深拷贝、蓝图/木作集成
// ============================================================
{
  const raw = clone(TOWER_BP)
  const before = JSON.stringify(raw)
  const norm = normalizeFree(raw)
  assert.ok(norm, 'tower blueprint must normalize')
  assert.deepEqual(norm, raw, 'normalizeFree preserves all five fields and row values')
  assert.equal(JSON.stringify(raw), before, 'normalizeFree must not mutate input')
  assert.notEqual(norm, raw)
  assert.notEqual(norm.forms, raw.forms)
  assert.notEqual(norm.forms[0], raw.forms[0])
  assert.notEqual(norm.forms[2][9], raw.forms[2][9], 'batch array must be deep copied')

  // 修改返回值不影响输入，修改输入不影响已返回值。
  const norm2 = normalizeFree(raw)
  norm2.forms[0][3] = 999
  norm2.forms[2][9][0] = 31
  assert.equal(raw.forms[0][3], 0)
  assert.equal(raw.forms[2][9][0], 8)
  raw.forms[0][4] = 123
  assert.equal(norm2.forms[1][4], TOWER_BP.forms[1][4])
  raw.forms[0][4] = TOWER_BP.forms[0][4]

  // 复杂嵌套行深拷贝：loft 圈参数与 mesh 顶点/面、batch。
  const complex = {
    building: 'free', name: '深拷贝试件', site: 'south', element: 'earth',
    forms: [
      ['loft', 'tile', '#2F6B55', 8, [[0, 8, 8], [10, 12, 12, 1, -2, 3]], [4, 12, 0, 1, 0]],
      ['mesh', 'stone', '#425466', [[0, 0, 0], [2, 0, 0], [0, 2, 0]], [[0, 1, 2]], [2, 30, 2, 0, 0]]
    ]
  }
  const cBefore = JSON.stringify(complex)
  const cNorm = normalizeFree(complex)
  assert.deepEqual(cNorm, complex)
  cNorm.forms[0][4][1][3] = 77
  cNorm.forms[0][5][1] = 91
  cNorm.forms[1][3][1][0] = 88
  cNorm.forms[1][4][0][0] = 2
  cNorm.forms[1][5][2] = 99
  assert.equal(JSON.stringify(complex), cBefore, 'nested rows/batches must be deep copied')

  // blueprint.js / joinery.js 集成统一走 free 协议且无物体名分支。
  assert.deepEqual(normalizeBlueprint(TOWER_BP), norm)
  assert.equal(costOf(TOWER_BP), freeCost(TOWER_BP))
  const l1 = freeLayout(TOWER_BP)
  const l2 = layoutOf(TOWER_BP)
  assert.ok(l1 && l2)
  assert.equal(l2.scale, l1.scale)
  nearArr(l2.offset, l1.offset, 0, 'layoutOf offset')
  assert.equal(l2.height, l1.height)
  assert.equal(l2.parts.length, 95)
  assert.deepEqual(partsFor(TOWER_BP), freeParts(TOWER_BP))
  assert.equal(drawingFor(TOWER_BP), null, 'free blueprint has no classic drawing')
  console.log('PASS 1 tower blueprint normalize/deep-copy/blueprint/joinery integration')
}

// ============================================================
// 2. 校验器：全部字段、操作符、参数边界、预算与不合法拒绝
// ============================================================
{
  const bad = []
  const add = (label, raw) => bad.push([label, raw])
  const mut = (label, fn) => {
    const b = clone(BASE_RAW)
    fn(b)
    add(label, b)
  }

  add('null', null); add('array', []); add('string', 'x'); add('empty object', {})
  mut('missing field', b => { delete b.element })
  mut('extra field', b => { b.extra = 1 })
  mut('classic drawing field', b => { b.drawing = {} })
  mut('building wrong', b => { b.building = 'temple' })
  mut('site invalid', b => { b.site = 'north' })
  mut('site non-string', b => { b.site = 1 })
  mut('element invalid', b => { b.element = 'metal' })
  mut('element non-string', b => { b.element = null })
  mut('name empty', b => { b.name = '' })
  mut('name spaces', b => { b.name = '   ' })
  mut('name too long 17', b => { b.name = '字'.repeat(17) })
  mut('name non-string', b => { b.name = 3 })
  mut('name script', b => { b.name = '云<script>' })
  mut('name secret word', b => { b.name = '密钥屋' })
  mut('name braces', b => { b.name = '云{舟}' })
  mut('forms not array', b => { b.forms = 'x' })
  mut('forms empty', b => { b.forms = [] })
  mut('forms 161 rows', b => { b.forms = Array.from({ length: 161 }, () => ['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1]) })
  mut('row not array', b => { b.forms = ['box'] })
  mut('unknown operator', b => { b.forms = [['sphere', 'stone', '#808080', 0, 0, 0, 1, 1, 1]] })
  mut('material wood', b => { b.forms[0][1] = 'wood' })
  mut('material invalid', b => { b.forms[0][1] = 'glass' })
  mut('color short', b => { b.forms[0][2] = '#fff' })
  mut('color name', b => { b.forms[0][2] = 'red' })
  mut('color invalid hex', b => { b.forms[0][2] = '#GGGGGG' })
  mut('color alpha', b => { b.forms[0][2] = '#11223344' })
  mut('color non-string', b => { b.forms[0][2] = 123 })
  mut('box len 8', b => { b.forms[0].pop() })
  mut('box len 11', b => { b.forms[0].push(0, 0) })
  mut('box len 14', b => { b.forms[0].push(0, 0, 0, 0, 0) })
  mut('box x 501', b => { b.forms[0][3] = 501 })
  mut('box x -501', b => { b.forms[0][3] = -501 })
  mut('box x NaN', b => { b.forms[0][3] = NaN })
  mut('box x Infinity', b => { b.forms[0][3] = Infinity })
  mut('box x bool', b => { b.forms[0][3] = true })
  mut('box x string', b => { b.forms[0][3] = '0' })
  mut('box w 0', b => { b.forms[0][6] = 0 })
  mut('box w negative', b => { b.forms[0][6] = -2 })
  mut('box w 500.1', b => { b.forms[0][6] = 500.1 })
  mut('box h 0', b => { b.forms[0][7] = 0 })
  mut('box d 0', b => { b.forms[0][8] = 0 })
  mut('box rot NaN', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, NaN, 0, 0]] })
  mut('box rot 501', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, 0, 501, 0]] })
  mut('box batch len 4', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [2, 0, 0, 0]]] })
  mut('box batch len 6', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [2, 0, 0, 0, 0, 0]]] })
  mut('box batch count 0', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [0, 0, 0, 0, 0]]] })
  mut('box batch count 33', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [33, 0, 0, 0, 0]]] })
  mut('box batch count fractional', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [2.5, 0, 0, 0, 0]]] })
  mut('box batch count string', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, ['2', 0, 0, 0, 0]]] })
  mut('box batch offset 501', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [2, 0, 501, 0, 0]]] })
  mut('box batch offset NaN', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [2, 0, 0, NaN, 0]]] })
  mut('box batch not array', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, 3]] })
  mut('box rot+batch missing array', b => { b.forms = [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, 0, 0, 0, 2]] })
  mut('oval d 0', b => { b.forms = [['oval', 'bronze', '#C9A227', 0, 1, 0, 2, 2, 0]] })
  mut('oval rot batch bad', b => { b.forms = [['oval', 'bronze', '#C9A227', 0, 1, 0, 2, 2, 2, 0, 0, 0, [2, 0, 0, 0, 0, 0]]] })

  mut('rod len too short', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 1, 0, 0, 1]] })
  mut('rod same endpoints', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 0, 0, 0, 1, 1]] })
  mut('rod r1 0', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 1, 0, 0, 0, 1]] })
  mut('rod r2 negative', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 1, 0, 0, 1, -1]] })
  mut('rod r > 500', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 1, 0, 0, 501, 1]] })
  mut('rod endpoint >500', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 0, 0, 501, 1, 1]] })
  mut('rod batch invalid', b => { b.forms = [['rod', 'timber', '#8B5A2B', 0, 0, 0, 1, 0, 0, 1, 1, [32, 0, 0, 0, 0, 0]]] })

  mut('loft len 4', b => { b.forms = [['loft', 'tile', '#2F6B55', 4]] })
  mut('loft n 2', b => { b.forms = [['loft', 'tile', '#2F6B55', 2, [[0, 2, 2], [4, 2, 2]]]] })
  mut('loft n 33', b => { b.forms = [['loft', 'tile', '#2F6B55', 33, [[0, 2, 2], [4, 2, 2]]]] })
  mut('loft n fractional', b => { b.forms = [['loft', 'tile', '#2F6B55', 4.5, [[0, 2, 2], [4, 2, 2]]]] })
  mut('loft rings 1', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2]]]] })
  mut('loft rings 25', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, Array.from({ length: 25 }, (_, i) => [i, 2, 2])]] })
  mut('loft rings not array', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, 'x']] })
  mut('loft ring len 2', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2], [4, 2, 2]]]] })
  mut('loft ring len 4', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2, 0], [4, 2, 2]]]] })
  mut('loft ring len 7', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2, 0, 0, 0, 0], [4, 2, 2]]]] })
  mut('loft ring rx 0', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 0, 2], [4, 2, 2]]]] })
  mut('loft ring rz negative', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2], [4, 2, -2]]]] })
  mut('loft y descending', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[5, 2, 2], [4, 2, 2]]]] })
  mut('loft ring y NaN', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[NaN, 2, 2], [4, 2, 2]]]] })
  mut('loft ring offset >500', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2, 501, 0], [4, 2, 2]]]] })
  mut('loft lift NaN', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2, 0, 0, NaN], [4, 2, 2]]]] })
  mut('loft batch invalid', b => { b.forms = [['loft', 'tile', '#2F6B55', 4, [[0, 2, 2], [4, 2, 2]], [2]]] })

  const tri = [[0, 0, 0], [2, 0, 0], [0, 2, 0]]
  mut('mesh len 4', b => { b.forms = [['mesh', 'stone', '#425466', tri]] })
  mut('mesh only 2 verts', b => { b.forms = [['mesh', 'stone', '#425466', tri.slice(0, 2), [[0, 1, 0]]]] })
  mut('mesh 97 verts', b => { b.forms = [['mesh', 'stone', '#425466', Array.from({ length: 97 }, () => [0, 0, 0]), [[0, 1, 2]]]] })
  mut('mesh 0 faces', b => { b.forms = [['mesh', 'stone', '#425466', tri, []]] })
  mut('mesh 161 faces', b => { b.forms = [['mesh', 'stone', '#425466', tri, Array.from({ length: 161 }, () => [0, 1, 2])]] })
  mut('mesh vert not len3', b => { b.forms = [['mesh', 'stone', '#425466', [[0, 0], [2, 0, 0], [0, 2, 0]], [[0, 1, 2]]]] })
  mut('mesh vert >500', b => { b.forms = [['mesh', 'stone', '#425466', [[0, 0, 0], [501, 0, 0], [0, 2, 0]], [[0, 1, 2]]]] })
  mut('mesh face not len3', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, 1]]]] })
  mut('mesh face out of range', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, 1, 3]]]] })
  mut('mesh face negative', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, -1, 2]]]] })
  mut('mesh face fractional', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, 1.5, 2]]]] })
  mut('mesh face duplicate', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, 1, 1]]]] })
  mut('mesh batch invalid', b => { b.forms = [['mesh', 'stone', '#425466', tri, [[0, 1, 2]], [2, 0, 0, 0]]] })

  // 预算：32*37 + 16 = 1200 通过；末行改 17 -> 1201 拒绝；161 行也拒绝。
  const batch32 = ['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [32, 0, 0, 0, 0]]
  const exact1200 = Array.from({ length: 37 }, () => clone(batch32))
  exact1200.push(['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [16, 0, 0, 0, 0]])
  const total1200 = exact1200.reduce((n, r) => n + rowExpandedCount(r), 0)
  assert.equal(total1200, 1200)
  const ok1200 = normalizeFree({ ...BASE_RAW, forms: exact1200 })
  assert.ok(ok1200, 'expanded total 1200 must be accepted')
  assert.equal(ok1200.forms.length, 38)
  const over1201 = clone(exact1200)
  over1201[over1201.length - 1] = ['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [17, 0, 0, 0, 0]]
  add('expanded total 1201', { ...BASE_RAW, forms: over1201 })
  const beforeBad = JSON.stringify(over1201)
  assert.equal(normalizeFree({ ...BASE_RAW, forms: over1201 }), null)
  assert.equal(JSON.stringify(over1201), beforeBad, 'rejected input must remain untouched')

  for (const [label, raw] of bad) {
    assert.equal(normalizeFree(raw), null, `validator must reject: ${label}`)
  }

  // 合法边界与全部操作符/材质/元素/场地/旋转/阵列形状均应通过。
  const validEdge = [
    {
      building: 'free', name: '一二三四五六七八九十一二三四五六', site: 'auto', element: 'wood',
      forms: [
        ['box', 'stone', '#aAbBcC', -500, 500, -500, 500, 500, 500, 500, -500, 500],
        ['box', 'timber', '#112233', 0, 0, 0, 1, 1, 1, [1, 0, 0, 0, 0]],
        ['oval', 'tile', '#445566', 0, 0, 0, 1, 1, 1, 0, 0, 0],
        ['oval', 'bronze', '#778899', 0, 0, 0, 1, 1, 1, [32, 45, 500, -500, 500]],
        ['rod', 'timber', '#B33D28', 0, 10, 26, 0, 40, 26, 1.8, 1.4, [32, 45, 0, 0, 0]],
        ['loft', 'tile', '#2F6B55', 32, [[0, 5, 5], [0, 5, 5, 0, 0], [10, 8, 6, -2, 3, 4]], [1, 12, 0, 0, 0]],
        ['loft', 'stone', '#123456', 3, Array.from({ length: 24 }, (_, i) => [i * 2, 5, 4, 0, 0, 1])],
        ['mesh', 'stone', '#425466', Array.from({ length: 96 }, (_, i) => [i, i * 0.5, -i * 0.25]),
          Array.from({ length: 160 }, (_, i) => [i % 96, (i + 1) % 96, (i + 2) % 96])],
        ['mesh', 'bronze', '#AABBCC', [[0, 0, 0], [2, 0, 0], [0, 2, 0]], [[0, 1, 2]], [32, 90, 2, 0, 0]]
      ]
    },
    { building: 'free', name: '地火风木', site: 'east', element: 'fire', forms: [['box', 'stone', '#000000', 0, 0, 0, 1, 1, 1]] },
    { building: 'free', name: '地火风木', site: 'west', element: 'earth', forms: [['oval', 'stone', '#FFFFFF', 0, 0, 0, 1, 1, 1]] },
    { building: 'free', name: '地火风木', site: 'south', element: 'wind', forms: [['rod', 'stone', '#123ABC', 0, 0, 0, 1, 1, 1, 1, 1]] }
  ]
  for (const v of validEdge) assert.ok(normalizeFree(v), 'valid edge blueprint must pass: ' + JSON.stringify(v).slice(0, 80))
  assert.equal(validName('  云帆星舟  '), '云帆星舟')
  assert.equal(validName('字'.repeat(16)), '字'.repeat(16))
  assert.equal(validName('字'.repeat(17)), null)
  console.log('PASS 2 validator covers all fields/operators/boundaries/budget and rejects', bad.length, 'bad inputs')
}

// ============================================================
// 3. freeCost / 材料预算
// ============================================================
{
  const stoneOnly = {
    building: 'free', name: '纯石灯', site: 'south', element: 'earth',
    forms: [
      ['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10, [32, 0, 2, 0, 0]],
      ['oval', 'tile', '#4F7C6C', 0, 20, 0, 8, 8, 8]
    ]
  }
  assert.equal(freeCost(stoneOnly), 0, 'no timber rows => 0 wood even with tile/stone arrays')
  const allTimber = {
    building: 'free', name: '全木塔', site: 'auto', element: 'wood',
    forms: [['box', 'timber', '#7A5230', 0, 5, 0, 10, 10, 10, [32, 0, 2, 0, 0]]]
  }
  assert.equal(freeCost(allTimber), 36, 'all timber capped at 36')
  const oneOfThree = {
    building: 'free', name: '三材阁', site: 'auto', element: 'wood',
    forms: [
      ['box', 'timber', '#7A5230', 0, 5, 0, 10, 10, 10, [16, 0, 2, 0, 0]],
      ['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10, [16, 0, 2, 0, 0]],
      ['box', 'tile', '#4F7C6C', 0, 5, 0, 10, 10, 10, [16, 0, 2, 0, 0]]
    ]
  }
  assert.equal(freeCost(oneOfThree), 12, '1/3 timber => 12')
  const minOne = {
    building: 'free', name: '微木像', site: 'auto', element: 'earth',
    forms: [
      ['box', 'timber', '#7A5230', 0, 5, 0, 2, 2, 2],
      ...Array.from({ length: 37 }, () => clone(['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10, [32, 0, 2, 0, 0]])),
      ['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10, [15, 0, 2, 0, 0]]
    ]
  }
  const minTotal = minOne.forms.reduce((n, r) => n + rowExpandedCount(r), 0)
  assert.equal(minTotal, 1200)
  assert.equal(freeCost(minOne), 1, 'timber ratio rounds to zero => clamped to 1')
  const tc = towerCounts(TOWER_BP)
  assert.equal(freeCost(TOWER_BP), Math.round((36 * tc.timber) / tc.total))
  assert.ok(freeCost(TOWER_BP) >= 1 && freeCost(TOWER_BP) <= 36 && Number.isInteger(freeCost(TOWER_BP)))
  assert.equal(freeCost({ ...TOWER_BP, extra: 1 }), 0)
  assert.equal(freeCost(null), 0)
  assert.equal(freeCost({ ...stoneOnly, forms: [] }), 0)
  console.log('PASS 3 freeCost/materials budget (tower cost', freeCost(TOWER_BP) + ')')
}

// ============================================================
// 4. 几何：五种操作符、旋转、阵列、材质颜色、非索引化与属性
// ============================================================
{
  const materialPalette = ['stone', 'timber', 'tile', 'bronze']
  const colorRows = materialPalette.map((m, i) => ['box', m, ['#FF0000', '#00FF00', '#0000FF', '#C9A227'][i], 0, 5, 0, 10, 10, 10])
  for (const row of colorRows) {
    const { col, pos } = validateGeometry(row, 'material ' + row[1])
    let r = 0, g = 0, b = 0
    for (let i = 0; i < col.count; i++) { r += col.getX(i); g += col.getY(i); b += col.getZ(i) }
    r /= col.count; g /= col.count; b /= col.count
    if (row[1] === 'stone') assert.ok(r > 0.6 && r > b * 1.5)
    if (row[1] === 'timber') assert.ok(g > 0.6 && g > b * 1.5)
    if (row[1] === 'tile') assert.ok(b > 0.6 && b > r * 1.5)
    if (row[1] === 'bronze') assert.ok(r > 0.45 && g > 0.35 && b < r)
    assert.ok(pos.count > 0)
  }

  // box：中心/尺寸、三轴旋转、阵列旋转与平移累加。
  {
    const { bb } = validateGeometry(['box', 'stone', '#808080', 10, 20, 30, 40, 20, 10], 'box')
    nearArr([bb.min.x, bb.min.y, bb.min.z], [-10, 10, 25], 1e-6, 'box min')
    nearArr([bb.max.x, bb.max.y, bb.max.z], [30, 30, 35], 1e-6, 'box max')

    const ry = validateGeometry(['box', 'stone', '#808080', 10, 20, 30, 40, 20, 10, 0, 90, 0], 'box ry90').bb
    nearArr([ry.min.x, ry.min.y, ry.min.z], [5, 10, 10], 1e-6, 'box ry90 min')
    nearArr([ry.max.x, ry.max.y, ry.max.z], [15, 30, 50], 1e-6, 'box ry90 max')

    const rx = validateGeometry(['box', 'stone', '#808080', 0, 20, 0, 40, 20, 10, 90, 0, 0], 'box rx90').bb
    near(rx.max.y - rx.min.y, 10, 1e-6, 'box rx90 Y extent = d')
    near(rx.max.z - rx.min.z, 20, 1e-6, 'box rx90 Z extent = h')

    const rz = validateGeometry(['box', 'stone', '#808080', 0, 20, 0, 40, 20, 10, 0, 0, 90], 'box rz90').bb
    near(rz.max.x - rz.min.x, 20, 1e-6, 'box rz90 X extent = h')
    near(rz.max.y - rz.min.y, 40, 1e-6, 'box rz90 Y extent = w')
  }
  {
    const row = ['box', 'bronze', '#C49A56', 30, 20, 0, 10, 10, 10, [4, 90, 0, 0, 0]]
    const { bb, pos } = validateGeometry(row, 'box array rot')
    const base = formGeometry(['box', 'bronze', '#C49A56', 30, 20, 0, 10, 10, 10])
    assert.equal(pos.count, base.getAttribute('position').count * 4)
    nearArr([bb.min.x, bb.min.y, bb.min.z], [-35, 15, -35], 1e-6, 'rot array min')
    nearArr([bb.max.x, bb.max.y, bb.max.z], [35, 25, 35], 1e-6, 'rot array max')

    const tr = validateGeometry(['box', 'stone', '#808080', 0, 0, 0, 10, 10, 10, [3, 0, 12, 3, -4]], 'box array translate').bb
    nearArr([tr.min.x, tr.min.y, tr.min.z], [-5, -5, -13], 1e-6, 'translate array min')
    nearArr([tr.max.x, tr.max.y, tr.max.z], [29, 11, 5], 1e-6, 'translate array max')
    const one = validateGeometry(['box', 'stone', '#808080', 0, 0, 0, 10, 10, 10, [1, 45, 20, 30, 40]], 'array count 1').bb
    const plain = validateGeometry(['box', 'stone', '#808080', 0, 0, 0, 10, 10, 10], 'plain').bb
    nearArr([one.min.x, one.min.y, one.min.z], [plain.min.x, plain.min.y, plain.min.z], 1e-6, 'count1 min')
    nearArr([one.max.x, one.max.y, one.max.z], [plain.max.x, plain.max.y, plain.max.z], 1e-6, 'count1 max')
  }

  // oval：三轴全直径与旋转。
  {
    const { bb } = validateGeometry(['oval', 'bronze', '#C9A227', 0, 30, 0, 20, 40, 10], 'oval')
    // 椭球按经纬细分，采样极值略小于解析直径，容差取 2.5%。
    nearArr([bb.min.x, bb.min.y, bb.min.z], [-10, 10, -5], 0.25, 'oval min')
    nearArr([bb.max.x, bb.max.y, bb.max.z], [10, 50, 5], 0.25, 'oval max')
    const rz = validateGeometry(['oval', 'bronze', '#C9A227', 0, 30, 0, 20, 40, 10, 0, 0, 90], 'oval rz90').bb
    near(rz.max.x - rz.min.x, 40, 1, 'oval rz90 X extent = h')
    near(rz.max.y - rz.min.y, 20, 0.5, 'oval rz90 Y extent = w')
    near(rz.max.z - rz.min.z, 10, 0.25, 'oval rz90 Z extent = d')
    const arr = validateGeometry(['oval', 'tile', '#4F7C6C', 0, 10, 0, 10, 10, 10, [4, 90, 0, 0, 0]], 'oval array')
    const base = formGeometry(['oval', 'tile', '#4F7C6C', 0, 10, 0, 10, 10, 10])
    assert.equal(arr.pos.count, base.getAttribute('position').count * 4)
    assert.ok(arr.bb.min.x < -4.8 && arr.bb.max.x > 4.8, 'oval ring array x extent')
  }

  // rod：不同端点、半径渐变、环列阵列（协议示例）。
  {
    const { bb, pos } = validateGeometry(['rod', 'timber', '#B33D28', 0, 10, 0, 0, 40, 0, 4, 2], 'rod')
    // 圆台环向 18 段，X/Z 采样极值略小于半径，Y 端点精确。
    near(bb.min.x, -4, 0.1, 'rod min x'); near(bb.min.z, -4, 0.1, 'rod min z')
    near(bb.max.x, 4, 0.1, 'rod max x'); near(bb.max.z, 4, 0.1, 'rod max z')
    nearArr([bb.min.y, bb.max.y], [10, 40], 1e-6, 'rod y')
    // 底端环半径 4，顶端环半径 2：检查 y=10 附近存在半径 4 的顶点，y=40 附近存在半径 2 的顶点。
    let maxRBottom = 0, maxRTop = 0
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      if (Math.abs(y - 10) < 1e-4) maxRBottom = Math.max(maxRBottom, Math.hypot(x, z))
      if (Math.abs(y - 40) < 1e-4) maxRTop = Math.max(maxRTop, Math.hypot(x, z))
    }
    near(maxRBottom, 4, 1e-4, 'rod bottom radius')
    near(maxRTop, 2, 1e-4, 'rod top radius')

    const columns = ['rod', 'timber', '#B33D28', 0, 10, 26, 0, 40, 26, 1.8, 1.4, [8, 45, 0, 0, 0]]
    const { bb: cb, pos: cp } = validateGeometry(columns, 'rod ring array')
    const oneRod = formGeometry(['rod', 'timber', '#B33D28', 0, 10, 26, 0, 40, 26, 1.8, 1.4])
    assert.equal(cp.count, oneRod.getAttribute('position').count * 8)
    nearArr([cb.min.y, cb.max.y], [10, 40], 1e-5, 'rod ring y')
    near(cb.min.x, -27.8, 0.05, 'rod ring min x')
    near(cb.max.x, 27.8, 0.05, 'rod ring max x')
    near(cb.min.z, -27.8, 0.05, 'rod ring min z')
    near(cb.max.z, 27.8, 0.05, 'rod ring max z')
  }

  // loft：n 边形截面、偏心、角点抬高、放样/封顶及阵列。
  {
    const square = validateGeometry(['loft', 'stone', '#808080', 4, [[0, 10, 10], [20, 5, 5]]], 'loft n4')
    nearArr([square.bb.min.x, square.bb.min.y, square.bb.min.z], [-Math.SQRT1_2 * 10, 0, -Math.SQRT1_2 * 10], 1e-5, 'loft n4 min')
    nearArr([square.bb.max.x, square.bb.max.y, square.bb.max.z], [Math.SQRT1_2 * 10, 20, Math.SQRT1_2 * 10], 1e-5, 'loft n4 max')

    const ecc = validateGeometry(['loft', 'tile', '#2F6B55', 4, [[0, 10, 10, 5, 0], [10, 10, 10, 5, 2]]], 'loft ecc').bb
    near(ecc.min.x, 5 - Math.SQRT1_2 * 10, 1e-5, 'loft eccentric min x')
    near(ecc.max.x, 5 + Math.SQRT1_2 * 10, 1e-5, 'loft eccentric max x')
    near(ecc.min.z, -Math.SQRT1_2 * 10, 1e-5, 'loft eccentric min z')
    near(ecc.max.z, 2 + Math.SQRT1_2 * 10, 1e-5, 'loft eccentric max z')

    const lift = validateGeometry(['loft', 'tile', '#2F6B55', 8, [[0, 10, 10], [10, 10, 10, 0, 0, 6]]], 'loft lift').bb
    near(lift.min.y, 0, 1e-5, 'loft lift min y')
    near(lift.max.y, 16, 1e-5, 'loft lift max y')

    const arr = validateGeometry(['loft', 'tile', '#2F6B55', 8, [[0, 8, 8], [10, 6, 6]], [4, 90, 0, 0, 0]], 'loft array')
    const base = formGeometry(['loft', 'tile', '#2F6B55', 8, [[0, 8, 8], [10, 6, 6]]])
    assert.equal(arr.pos.count, base.getAttribute('position').count * 4)
  }

  // mesh：手绘网格、顶点/面原样、法线单位、阵列。
  {
    const verts = [[0, 0, 0], [20, 0, 0], [20, 0, 20], [0, 0, 20], [10, 25, 10]]
    const faces = [[0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0], [0, 1, 2], [0, 2, 3]]
    const { bb, pos } = validateGeometry(['mesh', 'stone', '#D0D4C8', verts, faces], 'mesh')
    nearArr([bb.min.x, bb.min.y, bb.min.z], [0, 0, 0], 1e-6, 'mesh min')
    nearArr([bb.max.x, bb.max.y, bb.max.z], [20, 25, 20], 1e-6, 'mesh max')
    assert.equal(pos.count, faces.length * 3)
    // 三角形顶点应与手绘顶点完全一致。
    for (let f = 0; f < faces.length; f++) {
      for (let k = 0; k < 3; k++) {
        const v = verts[faces[f][k]]
        const i = f * 3 + k
        near(pos.getX(i), v[0], 1e-6, 'mesh pos x')
        near(pos.getY(i), v[1], 1e-6, 'mesh pos y')
        near(pos.getZ(i), v[2], 1e-6, 'mesh pos z')
      }
    }
    const arr = validateGeometry(['mesh', 'bronze', '#AABBCC', verts, faces, [3, 120, 10, 0, 0]], 'mesh array')
    const base = formGeometry(['mesh', 'bronze', '#AABBCC', verts, faces])
    assert.equal(arr.pos.count, base.getAttribute('position').count * 3)
  }

  // tower.json 全部 95 行几何：属性、法线、包围盒、阵列展开顶点数。
  {
    let totalExpanded = 0
    for (let i = 0; i < TOWER_BP.forms.length; i++) {
      const row = TOWER_BP.forms[i]
      const g = validateGeometry(row, `tower row ${i} ${row[0]}`)
      const n = rowExpandedCount(row)
      totalExpanded += n
      if (n > 1) {
        const baseRow = clone(row)
        baseRow.pop()
        const baseGeo = formGeometry(baseRow)
        assert.equal(g.pos.count, baseGeo.getAttribute('position').count * n, `tower row ${i} array vertex count`)
        baseGeo.dispose()
      }
      g.geo.dispose()
    }
    assert.equal(totalExpanded, towerCounts(TOWER_BP).total)
    assert.ok(totalExpanded <= 1200)
    // 原始建模坐标不除 1000：tower 原始包围盒远大于 0.1。
    const first = formGeometry(TOWER_BP.forms[0])
    first.computeBoundingBox()
    assert.ok(first.boundingBox.max.x - first.boundingBox.min.x > 10, 'formGeometry returns raw units')
    first.dispose()
  }
  console.log('PASS 4 geometry operators/rotations/arrays/materials/non-indexed attributes and all 95 tower rows')
}

// ============================================================
// 5. 自由布局 / 部件：缩放、居中、贴地、缓存一致性与深拷贝
// ============================================================
{
  // 小物体默认 scale=0.001。
  const small = {
    building: 'free', name: '小石台', site: 'south', element: 'earth',
    forms: [['box', 'stone', '#808080', 0, 10, 0, 10, 10, 10]]
  }
  const ls = freeLayout(small)
  assert.ok(ls)
  assert.equal(ls.scale, 0.001)
  nearArr(ls.offset, [0, -0.005, 0], 1e-9, 'small offset')
  near(ls.height, 0.01, 1e-9, 'small height')
  assert.equal(ls.parts.length, 1)
  nearArr([ls.parts[0].from[0], ls.parts[0].from[1], ls.parts[0].from[2]], [-0.005, 0, -0.005], 1e-9)
  nearArr([ls.parts[0].to[0], ls.parts[0].to[1], ls.parts[0].to[2]], [0.005, 0.01, 0.005], 1e-9)
  nearArr([ls.parts[0].x, ls.parts[0].y, ls.parts[0].z], [0, 0.005, 0], 1e-9)

  // 超宽与超高自动压缩，尺寸不超过 .116/.116/.215，X/Z 居中，最低点贴地。
  const wide = {
    building: 'free', name: '宽平台', site: 'east', element: 'earth',
    forms: [['box', 'stone', '#808080', 100, 300, -50, 500, 20, 40]]
  }
  const lw = freeLayout(wide)
  assert.ok(lw)
  assert.ok(lw.scale < 0.001)
  const wBox = formGeometry(wide.forms[0]); wBox.computeBoundingBox()
  const rawW = wBox.boundingBox.max.x - wBox.boundingBox.min.x
  const rawD = wBox.boundingBox.max.z - wBox.boundingBox.min.z
  const rawH = wBox.boundingBox.max.y - wBox.boundingBox.min.y
  assert.ok(rawW * lw.scale <= 0.116 + 1e-12)
  assert.ok(rawD * lw.scale <= 0.116 + 1e-12)
  assert.ok(rawH * lw.scale <= 0.215 + 1e-12)
  near(lw.height, rawH * lw.scale, 1e-9)
  near(lw.offset[0], -((wBox.boundingBox.min.x + wBox.boundingBox.max.x) / 2) * lw.scale, 1e-9)
  near(lw.offset[1], -wBox.boundingBox.min.y * lw.scale, 1e-9)
  near(lw.offset[2], -((wBox.boundingBox.min.z + wBox.boundingBox.max.z) / 2) * lw.scale, 1e-9)
  near(lw.parts[0].from[1], 0, 1e-9, 'grounded min y')
  near(lw.parts[0].from[0] + lw.parts[0].to[0], 0, 1e-9, 'centered X')
  near(lw.parts[0].from[2] + lw.parts[0].to[2], 0, 1e-9, 'centered Z')
  wBox.dispose()

  const tall = {
    building: 'free', name: '高石柱', site: 'west', element: 'earth',
    forms: [['box', 'stone', '#808080', 0, 250, 0, 20, 500, 20]]
  }
  const lt = freeLayout(tall)
  assert.ok(lt && lt.scale > 0)
  assert.ok(lt.height <= 0.215 + 1e-12)
  assert.ok(500 * lt.scale <= 0.215 + 1e-12 && 20 * lt.scale <= 0.116 + 1e-12)
  near(lt.parts[0].from[1], 0, 1e-9)

  // tower layout：所有行合并包围盒、parts 与 freeParts 一致、stage 0..6、id 连续。
  const ltow = freeLayout(TOWER_BP)
  const ltow2 = freeLayout(TOWER_BP)
  assert.equal(ltow, ltow2, 'layout cache returns stable result for same bp object')
  assert.ok(ltow.scale > 0 && Number.isFinite(ltow.height))
  assert.ok(ltow.height <= 0.215 + 1e-12)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const row of TOWER_BP.forms) {
    const g = formGeometry(row); g.computeBoundingBox()
    minX = Math.min(minX, g.boundingBox.min.x); maxX = Math.max(maxX, g.boundingBox.max.x)
    minY = Math.min(minY, g.boundingBox.min.y); maxY = Math.max(maxY, g.boundingBox.max.y)
    minZ = Math.min(minZ, g.boundingBox.min.z); maxZ = Math.max(maxZ, g.boundingBox.max.z)
    g.dispose()
  }
  const localW = (maxX - minX) * ltow.scale
  const localD = (maxZ - minZ) * ltow.scale
  const localH = (maxY - minY) * ltow.scale
  assert.ok(localW <= 0.116 + 1e-12 && localD <= 0.116 + 1e-12 && localH <= 0.215 + 1e-12)
  near(ltow.height, localH, 1e-9, 'tower height')
  near(ltow.offset[0], -(minX + maxX) / 2 * ltow.scale, 1e-9, 'tower center X')
  near(ltow.offset[1], -minY * ltow.scale, 1e-9, 'tower ground')
  near(ltow.offset[2], -(minZ + maxZ) / 2 * ltow.scale, 1e-9, 'tower center Z')

  const parts = freeParts(TOWER_BP)
  assert.equal(parts.length, 95)
  assert.deepEqual(parts, ltow.parts)
  let prevStage = -1
  const stageSet = new Set()
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    assert.equal(p.id, 'G' + (i + 1))
    assert.equal(p.kind, 'form')
    assert.equal(p.material, TOWER_BP.forms[i][1])
    assert.equal(p.floor, 1)
    assert.equal(p.formIndex, i)
    assert.ok(Number.isInteger(p.stage) && p.stage >= 0 && p.stage <= 6)
    assert.equal(p.stage, Math.min(6, Math.floor((i * 7) / parts.length)))
    assert.ok(p.stage >= prevStage, 'stages nondecreasing')
    prevStage = p.stage; stageSet.add(p.stage)
    assert.ok(p.from[0] <= p.to[0] && p.from[1] <= p.to[1] && p.from[2] <= p.to[2])
    near(p.x, (p.from[0] + p.to[0]) / 2, 1e-9, 'part center x')
    near(p.y, (p.from[1] + p.to[1]) / 2, 1e-9, 'part center y')
    near(p.z, (p.from[2] + p.to[2]) / 2, 1e-9, 'part center z')
    assert.ok(p.from[0] >= -(maxX - minX) / 2 * ltow.scale - 1e-6)
  }
  assert.deepEqual(Array.from(stageSet), [0, 1, 2, 3, 4, 5, 6])

  // freeParts 返回深拷贝：改返回值不影响后续调用。
  const p0from = parts[0].from[0]
  parts[0].from[0] = 999
  parts[0].x = 999
  parts[0].material = 'bronze'
  const again = freeParts(TOWER_BP)
  assert.equal(again[0].from[0], p0from)
  assert.equal(again[0].material, TOWER_BP.forms[0][1])

  assert.equal(freeLayout({ ...small, extra: 1 }), null)
  assert.deepEqual(freeParts({ ...small, extra: 1 }), [])
  console.log('PASS 5 freeLayout/freeParts scale-center-ground, tower parts/stages/deep-copy')
}

// ============================================================
// 6. freeArt 渲染：drawRange、材料分桶、原料/举升/岛屿与幽灵
// ============================================================
{
  const rowVerts = new Map()
  const vertsOf = (row) => {
    const key = JSON.stringify(row)
    if (!rowVerts.has(key)) {
      const g = formGeometry(row)
      rowVerts.set(key, g.getAttribute('position').count)
      g.dispose()
    }
    return rowVerts.get(key)
  }
  const baseParts = freeParts(TOWER_BP)
  const makePr = (statuses) => ({
    bp: TOWER_BP,
    parts: baseParts.map((p, i) => {
      const st = statuses ? statuses(i) : 'waiting'
      return {
        ...p, status: st, lift: 0, stock: [0.02, 0, 0.01],
        ...(typeof st === 'object' ? st : {})
      }
    })
  })
  const getGroup = (root) => root.children.find(c => c.name === 'freeArt')
  const named = (group, name) => group.children.find(c => c.name === name)
  const visibleIslands = (group) => group.children.filter(c => c.name.startsWith('freeIsland_') && c.visible)
  const visiblePlacing = (group) => group.children.filter(c => c.name.startsWith('freePlacing_') && c.visible)

  // 6.1 全等待：drawRange 0、mesh 隐藏、无原料/岛屿/举升。
  const root1 = new THREE.Group()
  const update1 = makeFreeArt(root1, makePr(null))
  const g1 = getGroup(root1)
  assert.ok(g1 && typeof update1 === 'function')
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    const mesh = named(g1, 'freeFinal_' + m)
    assert.ok(mesh, 'final bucket ' + m)
    assert.equal(mesh.geometry.drawRange.start, 0)
    assert.equal(mesh.geometry.drawRange.count, 0)
    assert.equal(mesh.visible, false)
    const raw = named(g1, 'freeRaw_' + m)
    assert.ok(raw, 'raw bucket ' + m)
    assert.equal(raw.visible, false)
    assert.equal(raw.count, 0)
  }
  assert.equal(visibleIslands(g1).length, 0)
  assert.equal(visiblePlacing(g1).length, 0)

  // 6.2 连续前缀安装：每种材料 drawRange = 该材料已安装连续前缀顶点数。
  const N = 12
  const root2 = new THREE.Group()
  makeFreeArt(root2, makePr((i) => i < N ? 'installed' : 'waiting'))
  const g2 = getGroup(root2)
  let nonZero = 0
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    let expected = 0
    for (let i = 0; i < N; i++) if (TOWER_BP.forms[i][1] === m) expected += vertsOf(TOWER_BP.forms[i])
    const mesh = named(g2, 'freeFinal_' + m)
    assert.equal(mesh.geometry.drawRange.count, expected, `prefix drawRange ${m}`)
    assert.equal(mesh.visible, expected > 0)
    if (expected > 0) nonZero++
  }
  assert.ok(nonZero >= 2)
  assert.equal(visibleIslands(g2).length, 0, 'contiguous prefix uses main drawRange only')

  // 6.3 中间缺件：主网格只画前缀，后续已安装连续段使用岛网格；总顶点数守恒。
  const missing = new Set([3, 20])
  const installed = (i) => !missing.has(i)
  const root3 = new THREE.Group()
  makeFreeArt(root3, makePr((i) => installed(i) ? 'installed' : 'waiting'))
  const g3 = getGroup(root3)
  let islandRuns = 0, islandVerts = 0
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    const rows = []
    for (let i = 0; i < TOWER_BP.forms.length; i++) if (TOWER_BP.forms[i][1] === m) rows.push({ i, v: vertsOf(TOWER_BP.forms[i]) })
    let k = 0, prefixVerts = 0
    while (k < rows.length && installed(rows[k].i)) { prefixVerts += rows[k].v; k++ }
    const mesh = named(g3, 'freeFinal_' + m)
    assert.equal(mesh.geometry.drawRange.count, prefixVerts, `gap prefix ${m}`)
    assert.equal(mesh.visible, prefixVerts > 0)
    while (k < rows.length) {
      if (!installed(rows[k].i)) { k++; continue }
      let run = 0
      while (k < rows.length && installed(rows[k].i)) { run += rows[k].v; k++ }
      islandRuns++; islandVerts += run
    }
  }
  const isl3 = visibleIslands(g3)
  assert.equal(isl3.length, islandRuns, 'one island mesh per installed run per material')
  assert.equal(isl3.reduce((n, mesh) => n + mesh.geometry.getAttribute('position').count, 0), islandVerts)
  assert.equal(visiblePlacing(g3).length, 0)

  // 6.4 全部安装：drawRange 等于整桶顶点数，无岛屿残留。
  const root4 = new THREE.Group()
  makeFreeArt(root4, makePr(() => 'installed'))
  const g4 = getGroup(root4)
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    let total = 0
    for (const row of TOWER_BP.forms) if (row[1] === m) total += vertsOf(row)
    const mesh = named(g4, 'freeFinal_' + m)
    assert.equal(mesh.geometry.drawRange.count, total, `full drawRange ${m}`)
    assert.equal(mesh.geometry.drawRange.count, mesh.geometry.getAttribute('position').count)
    assert.equal(mesh.visible, true)
  }
  assert.equal(visibleIslands(g4).length, 0)
  assert.equal(visiblePlacing(g4).length, 0)

  // 6.5 原料/举升动画：独立小蓝图，stocked 与 placing(.5) 同时显示 raw 与 placing 段。
  const artBp = {
    building: 'free', name: '四材台', site: 'auto', element: 'earth',
    forms: [
      ['box', 'stone', '#808080', 0, 5, 0, 10, 10, 10],
      ['box', 'timber', '#7A5230', 12, 5, 0, 10, 10, 10],
      ['box', 'tile', '#4F7C6C', 24, 5, 0, 10, 10, 10],
      ['box', 'bronze', '#C49A56', 36, 5, 0, 10, 10, 10]
    ]
  }
  const artParts = freeParts(artBp)
  const artPr = {
    bp: artBp,
    parts: artParts.map((p, i) => ({
      ...p,
      status: ['stocked', 'placing', 'carrying', 'waiting'][i],
      lift: i === 1 ? 0.5 : 0,
      stock: [0.01 + i * 0.005, 0, -0.01]
    }))
  }
  const root5 = new THREE.Group()
  makeFreeArt(root5, artPr)
  const g5 = getGroup(root5)
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    const mesh = named(g5, 'freeFinal_' + m)
    assert.equal(mesh.geometry.drawRange.count, 0, 'no installed parts in early art')
  }
  const rawStone = named(g5, 'freeRaw_stone')
  const rawTimber = named(g5, 'freeRaw_timber')
  assert.equal(rawStone.visible, true)
  assert.equal(rawStone.count, 1, 'stocked stone is drawn as raw pile')
  assert.equal(rawTimber.visible, true)
  assert.equal(rawTimber.count, 1, 'placing timber also shows shrinking raw piece')
  assert.equal(named(g5, 'freeRaw_tile').visible, false, 'carrying part not shown as pile')
  assert.equal(named(g5, 'freeRaw_bronze').visible, false)
  const placing = visiblePlacing(g5)
  assert.equal(placing.length, 1, 'placing part shows lifted segment mesh')
  const timberGeo = formGeometry(artBp.forms[1])
  assert.equal(placing[0].geometry.getAttribute('position').count, timberGeo.getAttribute('position').count)
  timberGeo.dispose()
  near(placing[0].scale.x, placing[0].scale.y, 1e-9)
  assert.ok(placing[0].scale.x > 0 && placing[0].scale.x < 1)

  // 6.6 幽灵预览：完整几何填充 + 描边，可接收时间更新。
  const root6 = new THREE.Group()
  const ghostUpdate = makeFreeArt(root6, { bp: TOWER_BP, parts: [] }, true)
  const gg = getGroup(root6)
  const fill = named(gg, 'ghostFill')
  const outline = named(gg, 'ghostOutline')
  assert.ok(fill && outline)
  let totalVerts = 0
  for (const row of TOWER_BP.forms) totalVerts += vertsOf(row)
  assert.equal(fill.geometry.getAttribute('position').count, totalVerts)
  assert.equal(outline.geometry.getAttribute('position').count, totalVerts)
  assert.equal(named(gg, 'freeFinal_stone'), undefined, 'ghost has no final meshes')
  assert.doesNotThrow(() => ghostUpdate({ bp: TOWER_BP }, 1.25))

  // 6.7 材质对象：四种材料都有独立材质且名称正确。
  for (const m of ['stone', 'timber', 'tile', 'bronze']) {
    const mesh = named(g1, 'freeFinal_' + m)
    assert.equal(mesh.material.name, 'freeArt_' + m)
    assert.equal(mesh.material.vertexColors, true)
  }
  console.log('PASS 6 freeArt drawRange/material buckets/islands/raw/placing/ghost rendering')
}

// ============================================================
// 7. 施工：纯石像（全部操作符、零木料、阶段/顺序/位置/神力）
// ============================================================
{
  const statue = {
    building: 'free', name: '静山石像', site: 'south', element: 'earth',
    forms: [
      ['box', 'stone', '#7D867D', 0, 5, 0, 30, 10, 30],
      ['loft', 'stone', '#98A398', 8, [[10, 12, 12], [25, 9, 9], [40, 5, 5, 0, 0, 3]]],
      ['rod', 'stone', '#778177', -10, 30, 0, 10, 30, 0, 3, 3],
      ['oval', 'stone', '#B9C2B7', 0, 52, 0, 14, 16, 14],
      ['mesh', 'stone', '#D0D4C8', [[0, 42, 0], [10, 42, 0], [0, 42, 10]], [[0, 1, 2]]]
    ]
  }
  assert.equal(freeCost(statue), 0)
  const t = new Tribe(763)
  const res = t.buildProject(statue)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  assert.equal(pr.site, 'south')
  nearArr([pr.x, pr.y], [-0.079, 0.024], 1e-12, 'statue site coords')
  assert.equal(pr.totalWood, 0)
  assert.equal(pr.parts.length, 5)
  const layoutParts = freeParts(statue)
  for (let i = 0; i < pr.parts.length; i++) {
    const p = pr.parts[i]
    assert.equal(p.id, 'G' + (i + 1))
    assert.equal(p.kind, 'form')
    assert.equal(p.material, 'stone')
    assert.equal(p.formIndex, layoutParts[i].formIndex)
    nearArr([p.x, p.y, p.z], [layoutParts[i].x, layoutParts[i].y, layoutParts[i].z], 1e-12, 'part center')
    nearArr(p.from, layoutParts[i].from, 1e-12, 'part from')
    nearArr(p.to, layoutParts[i].to, 1e-12, 'part to')
    assert.ok(Number.isInteger(p.stage) && p.stage >= 0 && p.stage <= 6)
  }
  const phases = new Set()
  const order = []
  const seen = new Set()
  let maxSteps = 3000
  for (let n = 0; n < maxSteps && !pr.completed; n++) {
    t.tick(1 / 30)
    phases.add(pr.phase)
    for (const p of pr.parts) if (p.status === 'installed' && !seen.has(p.id)) { seen.add(p.id); order.push(p.id) }
  }
  phases.add(pr.phase)
  assert.equal(pr.completed, true, 'pure stone statue must complete without wood stall')
  assert.equal(pr.phase, 'complete')
  assert.equal(pr.placed, 5)
  assert.equal(pr.progress, 1)
  assert.equal(pr.delivered, 0)
  assert.equal(pr.inTransit, 0)
  assert.deepEqual(order, ['G1', 'G2', 'G3', 'G4', 'G5'], 'free project installs strictly in form order')
  for (const ph of ['gather', 'foundation', 'frame', 'roof', 'complete']) assert.ok(phases.has(ph), 'missing phase ' + ph)
  for (let i = 0; i < pr.parts.length; i++) {
    const p = pr.parts[i]
    assert.equal(p.status, 'installed')
    assert.equal(p.lift, 1)
    assert.equal(p.woodCost, 0)
    assert.ok(Number.isInteger(p.installedBy) && p.installedBy >= 0)
    assert.ok(Number.isFinite(p.deliveredAt) && Number.isFinite(p.installedAt))
    if (i > 0) assert.ok(p.installedAt >= pr.parts[i - 1].installedAt - 1e-9)
    near(Math.hypot(p.stock[0], p.stock[2]), 0.076 + (i % 4) * 0.002, 0.02, 'stock ring near site for part ' + i)
  }
  near(divineBonus(t), 0.2, 1e-12, 'pure stone completed divine bonus')
  assert.ok(t.logs.some(l => l.msg.includes('静山石像') && l.msg.includes('厚土安基') && l.msg.includes('神力 +0.2')))
  assert.ok(t.people.every(p => !p.buildId && !p.log || !p.haulLog))
  console.log('PASS 7 pure-stone statue (box/loft/rod/oval/mesh) builds per form with zero wood, stages, order, positions, +0.2 divine')
}

// ============================================================
// 8. 混合材料、旋转阵列预算和木材守恒
// ============================================================
{
  const mixed = {
    building: 'free', name: '风铃灯架', site: 'east', element: 'wind',
    forms: [
      ['box', 'timber', '#7A5230', 0, 10, 0, 20, 20, 20, [2, 0, 25, 0, 0]],
      ['oval', 'tile', '#4F7C6C', 0, 30, 0, 20, 10, 20],
      ['rod', 'bronze', '#B8883C', -5, 20, 0, 5, 20, 0, 2, 2]
    ]
  }
  assert.equal(freeCost(mixed), 18)
  const t = new Tribe(763)
  const res = t.buildProject(mixed)
  assert.equal(res.ok, true, res.msg)
  const pr = res.project
  assert.equal(pr.totalWood, 18)
  assert.equal(pr.parts.length, 3)
  assert.deepEqual(pr.parts.map(p => p.material), ['timber', 'tile', 'bronze'])
  assert.deepEqual(pr.parts.map(p => p.id), ['G1', 'G2', 'G3'])
  near(pr.parts[0].woodCost, 18, 1e-12, 'only timber part carries wood cost')
  assert.equal(pr.parts[1].woodCost, 0)
  assert.equal(pr.parts[2].woodCost, 0)
  const order = []
  const seen = new Set()
  for (let n = 0; n < 2500 && !pr.completed; n++) {
    t.tick(1 / 30)
    for (const p of pr.parts) if (p.status === 'installed' && !seen.has(p.id)) { seen.add(p.id); order.push(p.id) }
  }
  assert.equal(pr.completed, true, 'mixed material project completes')
  assert.deepEqual(order, ['G1', 'G2', 'G3'])
  assert.equal(pr.delivered, 18)
  assert.equal(pr.inTransit, 0)
  assert.equal(pr.placed, 3)
  near(pr.parts[0].deliveredAt !== null && pr.parts[0].installedAt > pr.parts[0].deliveredAt ? 1 : 0, 1, 1e-9, 'timber delivered before install')
  near(divineBonus(t), 0.2, 1e-12)
  assert.ok(t.logs.some(l => l.msg.includes('风铃灯架') && l.msg.includes('清风绕梁') && l.msg.includes('神力 +0.2')))
  console.log('PASS 8 mixed timber/tile/bronze build with array budget, wood conservation and element praise')
}

// ============================================================
// 9. 多场地重用：同一蓝图 auto/east/west/south，占满拒绝，无效不改变模拟
// ============================================================
{
  const lamp = {
    building: 'free', name: '潮石小灯', site: 'auto', element: 'water',
    forms: [['box', 'stone', '#8A9A90', 0, 5, 0, 10, 10, 10]]
  }
  const expected = { east: [0.058, 0.493], west: [-0.394, 0.138], south: [-0.079, 0.024] }
  const t = new Tribe(801)
  assert.deepEqual(siteFor(t, lamp), { site: 'east', x: 0.058, y: 0.493 })
  const visited = []
  for (const site of ['east', 'west', 'south']) {
    const res = t.buildProject(lamp)
    assert.equal(res.ok, true, res.msg)
    const pr = res.project
    assert.equal(pr.site, site, 'auto site order')
    nearArr([pr.x, pr.y], expected[site], 1e-12, site + ' coords')
    visited.push(site)
    // 在建期间再次开工（合法或非法）必须拒绝且不改变现有工程/模拟。
    const beforeProjects = JSON.stringify(t.projects)
    const beforeWood = t.wood, beforeFood = t.food
    const again = t.buildProject(lamp)
    assert.equal(again.ok, false)
    assert.equal(JSON.stringify(t.projects), beforeProjects)
    assert.equal(t.wood, beforeWood)
    assert.equal(t.food, beforeFood)
    let done = false
    for (let n = 0; n < 2500 && !done; n++) {
      t.tick(1 / 30)
      done = pr.completed
    }
    assert.equal(pr.completed, true, 'lamp completes at ' + site)
    assert.equal(pr.totalWood, 0)
    assert.equal(pr.parts.length, 1)
    const lp = freeParts(lamp)[0]
    const part = pr.parts[0]
    nearArr([part.x, part.y, part.z], [lp.x, lp.y, lp.z], 1e-12)
    nearArr(part.from, lp.from, 1e-12)
    nearArr(part.to, lp.to, 1e-12)
    assert.equal(part.status, 'installed')
    near(divineBonus(t), visited.length * 0.2, 1e-12, 'stacked divine bonus')
  }
  assert.deepEqual(visited, ['east', 'west', 'south'])
  assert.equal(t.projects.length, 3)
  assert.equal(siteFor(t, lamp), null, 'no free site after three projects')
  const snapProjects = JSON.stringify(t.projects)
  const snapWood = t.wood
  const fourth = t.buildProject(lamp)
  assert.equal(fourth.ok, false, 'fourth auto site rejected')
  assert.equal(JSON.stringify(t.projects), snapProjects)
  assert.equal(t.wood, snapWood)
  const explicit = t.buildProject({ ...lamp, site: 'east' })
  assert.equal(explicit.ok, false, 'occupied explicit site rejected')
  assert.equal(JSON.stringify(t.projects), snapProjects)

  // 无效蓝图开工被拒绝且模拟状态完全不变。
  const t2 = new Tribe(763)
  const beforeSnap = JSON.stringify(t2.snapshot())
  const beforeLogs = t2.logs.length
  const badBuilds = [
    { ...lamp, extra: 1 },
    { ...lamp, name: '' },
    { ...lamp, site: 'north' },
    { ...lamp, element: 'metal' },
    { ...lamp, forms: [] },
    { ...lamp, forms: [['box', 'wood', '#808080', 0, 0, 0, 1, 1, 1]] },
    { ...lamp, forms: [['box', 'stone', '#808080', 0, 0, 0, 0, 1, 1]] },
    { ...lamp, forms: [['box', 'stone', '#808080', 0, 0, 0, 1, 1, 1, [33, 0, 0, 0, 0]]] }
  ]
  for (const bad of badBuilds) {
    const r = t2.buildProject(bad)
    assert.equal(r.ok, false, 'invalid build rejected')
    assert.equal(r.project, undefined)
  }
  assert.equal(t2.projects.length, 0)
  assert.equal(t2.logs.length, beforeLogs, 'rejected builds must not log')
  assert.equal(JSON.stringify(t2.snapshot()), beforeSnap, 'rejected builds must not alter simulation')
  console.log('PASS 9 multi-site reuse (auto east/west/south), occupancy rejection, invalid build leaves sim untouched')
}

// ============================================================
// 10. tower 完整施工 + study（无模型精确回放与导出）
// ============================================================
{
  const tc = towerCounts(TOWER_BP)
  const t = new Tribe(763)
  const study = createStudy(t.seed)
  const res = t.buildProject(TOWER_BP)
  assert.equal(res.ok, true, res.msg)
  study.record(t, 'build', { bp: TOWER_BP })
  const pr = res.project
  assert.equal(pr.parts.length, 95)
  assert.equal(pr.totalWood, 28)
  const layoutParts = freeParts(TOWER_BP)
  let timberPartCount = 0
  for (let i = 0; i < pr.parts.length; i++) {
    const p = pr.parts[i]
    assert.equal(p.id, 'G' + (i + 1))
    assert.equal(p.material, TOWER_BP.forms[i][1])
    assert.equal(p.formIndex, i)
    near(p.woodCost, p.material === 'timber' ? 28 / pr.parts.filter(q => q.material === 'timber').length : 0, 1e-9)
    if (p.material === 'timber') timberPartCount++
    nearArr([p.x, p.y, p.z], [layoutParts[i].x, layoutParts[i].y, layoutParts[i].z], 1e-12, 'tower part center')
    nearArr(p.from, layoutParts[i].from, 1e-12, 'tower part from')
    nearArr(p.to, layoutParts[i].to, 1e-12, 'tower part to')
  }
  assert.ok(timberPartCount > 0)
  const phases = new Set()
  const order = []
  const seen = new Set()
  for (let n = 0; n < 12000 && !pr.completed; n++) {
    t.tick(1 / 30)
    study.step(t)
    phases.add(pr.phase)
    for (const p of pr.parts) if (p.status === 'installed' && !seen.has(p.id)) { seen.add(p.id); order.push(p.id) }
  }
  phases.add(pr.phase)
  assert.equal(pr.completed, true, 'tower blueprint completes')
  assert.equal(pr.placed, 95)
  assert.equal(pr.progress, 1)
  assert.equal(pr.delivered, 28)
  assert.equal(pr.inTransit, 0)
  assert.equal(order.length, 95)
  assert.deepEqual(order, Array.from({ length: 95 }, (_, i) => 'G' + (i + 1)), 'tower installs all 95 forms in order')
  for (const ph of ['gather', 'foundation', 'frame', 'roof', 'complete']) assert.ok(phases.has(ph), 'tower missing phase ' + ph)
  for (let i = 0; i < pr.parts.length; i++) {
    const p = pr.parts[i]
    assert.equal(p.status, 'installed')
    assert.equal(p.lift, 1)
    assert.ok(Number.isFinite(p.installedAt) && Number.isFinite(p.deliveredAt))
    if (i > 0) assert.ok(p.installedAt >= pr.parts[i - 1].installedAt - 1e-9)
  }
  near(divineBonus(t), 0.2, 1e-12)
  assert.ok(t.logs.some(l => l.msg.includes('黄鹤楼') && l.msg.includes('水泽润物') && l.msg.includes('神力 +0.2')))
  assert.equal(study.events.length, 1)
  assert.equal(study.events[0].type, 'build')
  assert.deepEqual(study.events[0].data.bp.forms, TOWER_BP.forms)

  // study 精确回放：无需任何外部模型，指标与工程逐件状态完全一致。
  const rep = study.replay(t)
  assert.equal(rep.ok, true, 'study replay must match exactly')
  assert.equal(rep.day, t.day)
  assert.equal(rep.steps, study.steps)
  const exported = JSON.parse(study.downloadJSON(t))
  assert.deepEqual(exported.events.find(e => e.type === 'build').data.bp.forms, TOWER_BP.forms)
  assert.equal(exported.projects.length, 1)
  assert.equal(exported.projects[0].name, '黄鹤楼')
  assert.equal(exported.projects[0].parts.length, 95)
  assert.equal(exported.final.treatment.projects[0].parts.length, 95)
  assert.equal(exported.projects[0].placed, 95)
  const matCounts = {}
  for (const p of exported.projects[0].parts) {
    assert.equal(p.kind, 'form')
    assert.ok(['stone', 'timber', 'tile', 'bronze'].includes(p.material))
    assert.ok(Array.isArray(p.from) && p.from.length === 3)
    assert.ok(Array.isArray(p.to) && p.to.length === 3)
    assert.equal(typeof p.x, 'number')
    matCounts[p.material] = (matCounts[p.material] || 0) + 1
  }
  assert.equal(matCounts.timber, TOWER_BP.forms.filter(r => r[1] === 'timber').length)
  assert.equal(tc.total, 452)
  console.log('PASS 10 tower full build + study exact replay/export (95 parts, cost 28,', t.day, 'days,', study.steps, 'steps)')
}

// ============================================================
// 11. 手动存档 buildSave → parseSave → replaySaveSync（在建中途中止与恢复）
// ============================================================
{
  const t = new Tribe(763)
  const study = createStudy(t.seed)
  const res = t.buildProject(TOWER_BP)
  assert.equal(res.ok, true, res.msg)
  study.record(t, 'build', { bp: TOWER_BP })
  const STEPS = 600
  for (let n = 0; n < STEPS; n++) {
    t.tick(1 / 30)
    study.step(t)
  }
  const pr = t.projects[0]
  assert.equal(pr.completed, false, 'mid-build save should be incomplete')
  assert.ok(pr.placed > 0 && pr.placed < 95, 'mid-build should have partial progress, placed=' + pr.placed)
  assert.ok(pr.delivered > 0, 'mid-build should have delivered some wood')

  const built = buildSave(t, study, { savedAt: '2026-12-22T12:00:00.000Z' })
  assert.equal(built.ok, true, built.message)
  const parsed = parseSave(built.json)
  assert.equal(parsed.ok, true, parsed.message)
  const savedEvent = parsed.save.events.find(e => e.type === 'build')
  assert.ok(savedEvent)
  assert.equal(savedEvent.data.bp.building, 'free')
  assert.equal(savedEvent.data.bp.name, TOWER_BP.name)
  assert.deepEqual(savedEvent.data.bp.forms, TOWER_BP.forms, 'manual save preserves all forms exactly')

  const replayed = replaySaveSync(parsed.save)
  assert.equal(replayed.ok, true, replayed.message)
  assert.equal(replayed.t.day, t.day)
  assert.equal(replayed.t.count, t.count)
  assert.equal(replayed.t.wood, t.wood)
  assert.equal(replayed.t.food, t.food)
  assert.equal(replayed.t.projects.length, 1)
  assert.deepEqual(replayed.t.projects, t.projects, 'manual save replay reproduces every project part exactly')
  assert.equal(replayed.study.events.length, 1)
  assert.equal(replayed.study.events[0].type, 'build')
  assert.deepEqual(replayed.study.events[0].data.bp.forms, TOWER_BP.forms)
  assert.equal(replayed.study.steps, study.steps)
  const replayPr = replayed.t.projects[0]
  assert.equal(replayPr.completed, false)
  assert.equal(replayPr.placed, pr.placed)
  assert.equal(replayPr.parts.filter(p => p.status === 'installed').length, pr.placed)

  // 损坏校验码的存档拒绝读取。
  const badSave = JSON.parse(built.json)
  badSave.events[0].data.bp.forms[0][3] += 1
  const tampered = parseSave(JSON.stringify(badSave))
  assert.equal(tampered.ok, false)
  assert.match(String(tampered.message), /校验|损坏|篡改/)

  // 含无效自由蓝图的存档事件被拒绝。
  const badStudy = createStudy(763)
  const badBp = { ...TOWER_BP, forms: [['box', 'stone', '#808080', 0, 0, 0, 0, 1, 1]] }
  badStudy.record(t, 'build', { bp: badBp })
  const rejectedSave = buildSave(t, badStudy)
  assert.equal(rejectedSave.ok, false, 'invalid free blueprint cannot enter manual save')
  console.log('PASS 11 manual save/parse/replay preserves in-progress tower at step', STEPS, 'placed', pr.placed, 'delivered', pr.delivered)
}

console.log('ALL FREEFORM TESTS PASSED')
