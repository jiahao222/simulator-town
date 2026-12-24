import assert from 'node:assert/strict'
import fs from 'node:fs'
import { normalizeBlueprint, layoutOf } from './blueprint.js'
import { validateDrawing, drawingFor, partsFor } from './joinery.js'

const clone = (v) => JSON.parse(JSON.stringify(v))
const near = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)
const design = JSON.parse(fs.readFileSync(new URL('./deepseek-design.json', import.meta.url), 'utf8'))
const rawBp = design.blueprint
const drawing = rawBp.drawing

// 1. 实际模型柱图：严格校验、深拷贝、无硬编码。
{
  const input = clone(rawBp)
  const norm = normalizeBlueprint(input)
  assert.ok(norm, 'deepseek blueprint must normalize')
  assert.deepEqual(norm.drawing, drawing)
  assert.notEqual(norm.drawing, input.drawing)
  assert.notEqual(norm.drawing.posts, input.drawing.posts)
  assert.deepEqual(validateDrawing(drawing), drawing)
  assert.notEqual(validateDrawing(drawing), drawing)

  // 修改输入不能污染规范结果。
  const probe = validateDrawing(drawing)
  input.drawing.posts[0][0] = 13
  assert.equal(norm.drawing.posts[0][0], 12)
  assert.equal(probe.posts[0][0], 12)
  assert.deepEqual(Object.keys(validateDrawing(drawing)).sort(),
    ['posts', 'beams', 'timber', 'tile', 'pitch', 'rise', 'overhang'].sort())

  const lay = layoutOf(norm)
  near(lay.width, 0.026 * 3)
  near(lay.depth, 0.028 * 2)
  near(lay.storyHeight, 0.042)
  near(lay.stepHeight, 0.0026)
  assert.equal(lay.posts.length, 12)
  near(lay.posts[0].x, (12 / 100 - 0.5) * 0.078)
  near(lay.posts[0].z, (12 / 100 - 0.5) * 0.056)
  near(lay.posts[5].x, (34 / 100 - 0.5) * 0.078)
  near(lay.posts[5].z, (50 / 100 - 0.5) * 0.056)
}

// 2. 深seek 神殿构件清单：数量、顺序、精确坐标、楼层关系、屋面与装饰。
{
  const bp = normalizeBlueprint(rawBp)
  const parts = partsFor(bp)
  const N = drawing.posts.length
  const M = drawing.beams.length
  assert.equal(N, 12)
  assert.equal(M, 17)
  assert.equal(parts.length, N + bp.levels * (N + M) + 4 + 1)

  const count = (kind) => parts.filter(p => p.kind === kind).length
  assert.equal(count('foundation'), N)
  assert.equal(count('post'), N * bp.levels)
  assert.equal(count('beam'), M * bp.levels)
  assert.equal(count('roof'), 4)
  assert.equal(count('finish'), 1)
  assert.equal(new Set(parts.map(p => p.id)).size, parts.length)

  const fields = ['id', 'kind', 'material', 'x', 'y', 'z', 'from', 'to', 'floor', 'stage'].sort()
  for (const part of parts) {
    assert.deepEqual(Object.keys(part).sort(), fields)
    assert.equal(typeof part.id, 'string')
    assert.ok(part.id.length > 0)
    assert.ok(Number.isFinite(part.x) && Number.isFinite(part.y) && Number.isFinite(part.z))
    assert.equal(part.from.length, 3)
    assert.equal(part.to.length, 3)
    near(part.x, (part.from[0] + part.to[0]) / 2)
    near(part.y, (part.from[1] + part.to[1]) / 2)
    near(part.z, (part.from[2] + part.to[2]) / 2)
    assert.ok(part.floor === 1 || part.floor === 2)
    assert.ok(Number.isInteger(part.stage) && part.stage >= 0 && part.stage <= 7)
  }
  const materialOf = { foundation: 'stone', post: 'timber', beam: 'timber', roof: 'tile', finish: 'bronze' }
  for (const part of parts) assert.equal(part.material, materialOf[part.kind])

  // 施工顺序：基础 -> 一层柱梁 -> 二层柱梁 -> 屋面 -> 装饰（stage 不下降）。
  for (let i = 1; i < parts.length; i++) assert.ok(parts[i].stage >= parts[i - 1].stage)
  for (let i = 0; i < N; i++) assert.equal(parts[i].kind, 'foundation')
  assert.equal(parts[N].kind, 'post')
  assert.equal(parts[N + N].kind, 'beam')
  assert.equal(parts.at(-4).kind, 'roof')
  assert.equal(parts.at(-1).kind, 'finish')

  const width = 0.026 * bp.bays
  const depth = 0.028 * bp.depth
  const baseTop = 0.006 + bp.steps * 0.0026
  const story = drawing.rise / 1000
  const plan = drawing.posts.map(([u, v]) => ({
    x: (u / 100 - 0.5) * width,
    z: (v / 100 - 0.5) * depth
  }))

  // 基础精确坐标：第一层柱脚各一块，顶面为基座顶面。
  const foundations = parts.filter(p => p.kind === 'foundation')
  foundations.forEach((f, i) => {
    assert.equal(f.id, 'F' + (i + 1))
    assert.equal(f.floor, 1)
    assert.equal(f.stage, 0)
    near(f.x, plan[i].x)
    near(f.z, plan[i].z)
    near(f.from[0], plan[i].x)
    near(f.from[2], plan[i].z)
    near(f.from[1], 0)
    near(f.to[1], baseTop)
    near(f.y, baseTop / 2)
  })

  // 一层柱精确坐标，柱顶为梁所在高度。
  const posts = parts.filter(p => p.kind === 'post')
  const beams = parts.filter(p => p.kind === 'beam')
  const p1 = posts.filter(p => p.floor === 1)
  const b1 = beams.filter(p => p.floor === 1)
  const p2 = posts.filter(p => p.floor === 2)
  const b2 = beams.filter(p => p.floor === 2)
  assert.equal(p1.length, N)
  assert.equal(p2.length, N)
  assert.equal(b1.length, M)
  assert.equal(b2.length, M)
  p1.forEach((p, i) => {
    assert.equal(p.id, 'P' + (i + 1))
    assert.equal(p.stage, 1)
    near(p.x, plan[i].x)
    near(p.z, plan[i].z)
    near(p.from[1], baseTop)
    near(p.to[1], baseTop + story)
    near(p.y, baseTop + story / 2)
  })
  b1.forEach((b, k) => {
    const [i, j] = drawing.beams[k]
    assert.equal(b.id, 'B' + (k + 1))
    assert.equal(b.stage, 2)
    near(b.from[0], plan[i].x)
    near(b.from[2], plan[i].z)
    near(b.to[0], plan[j].x)
    near(b.to[2], plan[j].z)
    near(b.from[1], baseTop + story)
    near(b.to[1], baseTop + story)
    near(b.y, baseTop + story)
    near(b.x, (plan[i].x + plan[j].x) / 2)
    near(b.z, (plan[i].z + plan[j].z) / 2)
  })

  // 二层平面 ×0.78；柱底从底层梁顶开始，层高相同。
  p2.forEach((p, i) => {
    assert.equal(p.id, 'P' + (N + i + 1))
    assert.equal(p.stage, 3)
    near(p.x, plan[i].x * 0.78)
    near(p.z, plan[i].z * 0.78)
    near(p.from[1], b1[0].y)
    near(p.from[1], baseTop + story)
    near(p.to[1], baseTop + story * 2)
    near(p.y, baseTop + story * 1.5)
  })
  b2.forEach((b, k) => {
    const [i, j] = drawing.beams[k]
    assert.equal(b.id, 'B' + (M + k + 1))
    assert.equal(b.stage, 4)
    near(b.from[0], plan[i].x * 0.78)
    near(b.from[2], plan[i].z * 0.78)
    near(b.to[0], plan[j].x * 0.78)
    near(b.to[2], plan[j].z * 0.78)
    near(b.y, baseTop + story * 2)
  })

  // 屋面 4 分区与最后 1 件装饰。
  const roofs = parts.filter(p => p.kind === 'roof')
  assert.equal(roofs.length, 4)
  assert.equal(new Set(roofs.map(r => r.id)).size, 4)
  for (const r of roofs) {
    assert.equal(r.stage, 5)
    assert.equal(r.floor, 2)
    assert.ok(r.y > b2[0].y)
    assert.ok(Number.isFinite(r.from[1]) && Number.isFinite(r.to[1]))
    assert.ok(Math.abs(r.from[0]) > 1e-9 && Math.abs(r.from[2]) > 1e-9)
  }
  const finish = parts.at(-1)
  assert.equal(finish.id, 'D1')
  assert.equal(finish.kind, 'finish')
  assert.equal(finish.stage, 7)
  assert.equal(finish.floor, 2)
  assert.ok(finish.y > Math.max(...roofs.map(r => r.y)))
}

// 3. 改变一个合法内柱坐标，构件坐标必须随之变化（非硬编码）。
{
  const modified = clone(rawBp)
  modified.drawing.posts[5] = [30, 50]
  modified.drawing.beams = modified.drawing.beams.filter(([a, b]) => {
    const pair = [Math.min(a, b), Math.max(a, b)].join(':')
    return pair !== '1:5' && pair !== '5:9'
  })
  assert.ok(normalizeBlueprint(modified), 'modified interior post drawing remains legal')
  assert.ok(validateDrawing(modified.drawing))
  const a = partsFor(rawBp)
  const b = partsFor(modified)
  assert.equal(b.length, 12 + 2 * (12 + 15) + 5)
  const pa = a.find(p => p.id === 'P6'), pb = b.find(p => p.id === 'P6')
  assert.ok(pa && pb)
  const width = 0.026 * rawBp.bays
  near(pb.x, (30 / 100 - 0.5) * width)
  near(pa.x, (34 / 100 - 0.5) * width)
  assert.ok(Math.abs(pa.x - pb.x) > 1e-6)
  const pa2 = a.find(p => p.id === 'P18'), pb2 = b.find(p => p.id === 'P18')
  near(pb2.x, pb.x * 0.78)
  assert.ok(Math.abs(pa2.x - pb2.x) > 1e-6)
  assert.notDeepEqual(a, b)
}

// 4. 缺省绘图回退规则柱网：全部体型均可校验、施工顺序一致。
{
  for (const building of ['temple', 'granary', 'watchtower']) {
    for (const bays of [2, 3, 4]) for (const depth of [2, 3]) for (const levels of [1, 2]) {
      const bp = normalizeBlueprint({ building, bays, depth, levels, steps: 1 })
      assert.ok(bp)
      const dr = drawingFor(bp)
      assert.ok(dr, `${building} ${bays}/${depth}/${levels}`)
      assert.deepEqual(validateDrawing(dr), dr)
      const N = (bays + 1) * (depth + 1)
      const M = bays * (depth + 1) + (bays + 1) * depth
      assert.equal(dr.posts.length, N)
      assert.equal(dr.beams.length, M)
      assert.ok(N >= 4 && N <= 20)
      assert.ok(M >= 4 && M <= 36)
      // 缺省生成不是共享可变对象。
      dr.posts[0][0] = 0
      assert.ok(drawingFor(bp).posts[0][0] !== 0)

      const lay = layoutOf(bp)
      assert.equal(lay.posts.length, N)
      const parts = partsFor(bp)
      assert.equal(parts.length, N + levels * (N + M) + 4 + 1)
      assert.equal(parts.filter(p => p.kind === 'foundation').length, N)
      assert.equal(parts.filter(p => p.kind === 'post').length, N * levels)
      assert.equal(parts.filter(p => p.kind === 'beam').length, M * levels)
      assert.equal(parts.filter(p => p.kind === 'roof').length, 4)
      assert.equal(parts.filter(p => p.kind === 'finish').length, 1)
      assert.equal(new Set(parts.map(p => p.id)).size, parts.length)
      for (let i = 1; i < parts.length; i++) assert.ok(parts[i].stage >= parts[i - 1].stage)
    }
  }
  assert.equal(drawingFor({ building: 'bad' }), null)
  assert.deepEqual(partsFor({ building: 'bad' }), [])
  // 未提供绘图的旧布局行为保持兼容。
  const old = layoutOf({ building: 'temple', bays: 3, depth: 3, levels: 2 })
  assert.equal(old.posts.length, 16)
  assert.equal(old.storyHeight, 0.038)
  assert.equal(old.stepHeight, 0.0026)
}

// 5. 严格拒绝坏图：字段、柱距、包围盒、梁索引/重叠/越界/斜梁/断连、参数越界。
{
  const valid = () => clone(drawing)
  assert.equal(validateDrawing(null), null)
  assert.equal(validateDrawing([]), null)
  assert.equal(validateDrawing('x'), null)
  assert.equal(validateDrawing({ ...valid(), extra: 1 }), null)
  { const d = valid(); delete d.rise; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts = d.posts.slice(0, 3); assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts = Array.from({ length: 21 }, (_, i) => [i, i]); assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[0] = [12.5, 12]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[0] = [-1, 12]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[0] = [12, 101]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[0] = [12]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[1] = [12, 12]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.posts[1] = [18, 12]; assert.equal(validateDrawing(d), null) }
  {
    const d = valid()
    d.posts = [[12, 12], [70, 12], [12, 70], [70, 70]]
    d.beams = [[0, 1], [1, 3], [3, 2], [2, 0]]
    assert.equal(validateDrawing(d), null) // 跨度 58 < 60
  }
  {
    const d = valid()
    d.posts[11] = [50, 88]
    assert.equal(validateDrawing(d), null) // 包围盒四角缺柱
  }
  { const d = valid(); d.beams[0] = [0, 0]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.beams[0] = [-1, 1]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.beams[0] = [0, 12]; assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.beams[1] = [2, 1]; assert.equal(validateDrawing(d), null) } // 反向重叠
  { const d = valid(); d.beams[0] = [0, 6]; assert.equal(validateDrawing(d), null) } // 斜梁
  {
    const d = valid()
    d.beams = d.beams.filter(([a, b]) => a !== 5 && b !== 5)
    assert.equal(validateDrawing(d), null) // 索引 5 孤立，断连
  }
  { const d = valid(); d.beams = d.beams.slice(0, 3); assert.equal(validateDrawing(d), null) }
  { const d = valid(); d.beams = d.beams.concat(Array.from({ length: 20 }, () => [0, 1])); assert.equal(validateDrawing(d), null) }
  for (const [k, vals] of Object.entries({
    timber: ['wood', 1], tile: ['gold', null],
    pitch: [27, 47, 35.5, '35'], rise: [29, 45, 38.5, '38'], overhang: [5, 13, 9.5, '9']
  })) {
    for (const v of vals) {
      const d = valid()
      d[k] = v
      assert.equal(validateDrawing(d), null, `${k}=${v}`)
    }
  }
  for (const [k, v] of [['pitch', 28], ['pitch', 46], ['rise', 30], ['rise', 44], ['overhang', 6], ['overhang', 12]]) {
    const d = valid()
    d[k] = v
    assert.ok(validateDrawing(d), `${k}=${v} boundary should pass`)
  }
  // normalizeBlueprint 对存在但非法的 drawing 返回 null；缺省仍兼容。
  for (const bad of [null, {}, { ...drawing, pitch: 99 }, { ...drawing, beams: [[0, 0]] }]) {
    assert.equal(normalizeBlueprint({ ...rawBp, drawing: bad }), null)
  }
  const noDrawing = clone(rawBp)
  delete noDrawing.drawing
  const clean = normalizeBlueprint(noDrawing)
  assert.ok(clean)
  assert.equal('drawing' in clean, false)
}

console.log('PASS joinery drawing validation, fallback grids, exact parts and mutation sensitivity')

