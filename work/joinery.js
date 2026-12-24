// 《潮生纪》木作与构件：细节图校验、缺省柱网回退与可施工构件清单。
// 纯函数模块，不依赖 sim 或运行时状态。
import { normalizeBlueprint } from './blueprint.js'
import { freeParts } from './freeform.js'

const TIMBERS = new Set(['cedar', 'oak', 'pine'])
const TILES = new Set(['celadon', 'ink', 'clay'])
const DRAWING_KEYS = ['posts', 'beams', 'timber', 'tile', 'pitch', 'rise', 'overhang']
const HAS = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const NUM = (v, lo, hi) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

export function validateDrawing(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    if (Object.keys(raw).length !== DRAWING_KEYS.length) return null
    for (const key of DRAWING_KEYS) if (!HAS(raw, key)) return null

    const rawPosts = raw.posts
    if (!Array.isArray(rawPosts) || rawPosts.length < 4 || rawPosts.length > 20) return null
    const posts = []
    for (const p of rawPosts) {
      if (!Array.isArray(p) || p.length !== 2) return null
      const [u, v] = p
      if (!Number.isInteger(u) || !Number.isInteger(v) || u < 0 || u > 100 || v < 0 || v > 100) return null
      posts.push([u, v])
    }
    for (let i = 0; i < posts.length; i++) {
      for (let j = i + 1; j < posts.length; j++) {
        const du = posts[i][0] - posts[j][0]
        const dv = posts[i][1] - posts[j][1]
        if (du * du + dv * dv < 144) return null
      }
    }

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
    for (const [u, v] of posts) {
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    if (maxU - minU < 60 || maxV - minV < 60) return null
    const hasCorner = (u, v) => posts.some(p => p[0] === u && p[1] === v)
    if (!hasCorner(minU, minV) || !hasCorner(minU, maxV)
      || !hasCorner(maxU, minV) || !hasCorner(maxU, maxV)) return null

    const rawBeams = raw.beams
    if (!Array.isArray(rawBeams) || rawBeams.length < 4 || rawBeams.length > 36) return null
    const beams = []
    const seen = new Set()
    const adj = Array.from({ length: posts.length }, () => [])
    for (const b of rawBeams) {
      if (!Array.isArray(b) || b.length !== 2) return null
      const [i, j] = b
      if (!Number.isInteger(i) || !Number.isInteger(j)) return null
      if (i < 0 || j < 0 || i >= posts.length || j >= posts.length) return null
      if (i === j) return null
      const lo = Math.min(i, j), hi = Math.max(i, j)
      const key = lo + ':' + hi
      if (seen.has(key)) return null
      seen.add(key)
      if (posts[i][0] !== posts[j][0] && posts[i][1] !== posts[j][1]) return null
      beams.push([i, j])
      adj[i].push(j)
      adj[j].push(i)
    }
    const visited = new Set([0])
    const stack = [0]
    while (stack.length) {
      const cur = stack.pop()
      for (const next of adj[cur]) {
        if (!visited.has(next)) { visited.add(next); stack.push(next) }
      }
    }
    if (visited.size !== posts.length) return null

    if (typeof raw.timber !== 'string' || !TIMBERS.has(raw.timber)) return null
    if (typeof raw.tile !== 'string' || !TILES.has(raw.tile)) return null
    if (!NUM(raw.pitch, 28, 46) || !NUM(raw.rise, 30, 44) || !NUM(raw.overhang, 6, 12)) return null
    return {
      posts, beams, timber: raw.timber, tile: raw.tile,
      pitch: raw.pitch, rise: raw.rise, overhang: raw.overhang
    }
  } catch {
    return null
  }
}

export function drawingFor(bp) {
  const norm = normalizeBlueprint(bp)
  if (!norm) return null
  if (norm.building === 'free') return null
  if (norm.drawing) return validateDrawing(norm.drawing)

  const cols = norm.bays + 1
  const rows = norm.depth + 1
  const us = []
  const vs = []
  for (let i = 0; i < cols; i++) us.push(Math.round(12 + (76 * i) / norm.bays))
  for (let j = 0; j < rows; j++) vs.push(Math.round(12 + (76 * j) / norm.depth))
  const posts = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) posts.push([us[i], vs[j]])
  }
  const at = (i, j) => j * cols + i
  const beams = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols - 1; i++) beams.push([at(i, j), at(i + 1, j)])
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows - 1; j++) beams.push([at(i, j), at(i, j + 1)])
  }
  const timber = norm.material === 'stone' ? 'oak' : 'cedar'
  const tile = norm.accent === 'jade' ? 'celadon'
    : (norm.accent === 'cinnabar' || norm.accent === 'bronze') ? 'clay' : 'ink'
  const pitch = norm.roof === 'spire' ? 42 : norm.roof === 'hip' ? 35 : 32
  const overhang = norm.roof === 'spire' ? 8 : norm.roof === 'hip' ? 10 : 9
  return validateDrawing({
    posts, beams, timber, tile,
    pitch, rise: 38, overhang
  })
}

export function partsFor(bp) {
  if(bp && bp.building!=='free' && bp.scale!==undefined){
    const checked=normalizeBlueprint(bp)
    if(!checked)return []
    const {size,scale,...base}=checked
    return partsFor(base).map(p=>({...p,x:p.x*scale,y:p.y*scale,z:p.z*scale,
      from:p.from.map(v=>v*scale),to:p.to.map(v=>v*scale)}))
  }
  if (bp && typeof bp === 'object' && !Array.isArray(bp) && bp.building === 'free') return freeParts(bp)
  const norm = normalizeBlueprint(bp)
  if (!norm) return []
  if (norm.building === 'free') return freeParts(norm)
  const drawing = drawingFor(norm)
  if (!drawing) return []

  const width = 0.026 * norm.bays
  const depth = 0.028 * norm.depth
  const baseTop = 0.006 + norm.steps * 0.0026
  const story = drawing.rise / 1000
  const overhang = drawing.overhang / 1000
  const pitchRad = drawing.pitch * Math.PI / 180

  const plan = drawing.posts.map(([u, v]) => ({
    x: (u / 100 - 0.5) * width,
    z: (v / 100 - 0.5) * depth
  }))

  const parts = []
  let f = 0, p = 0, b = 0

  // 基础：第一层每个柱脚一块，顶面即基座顶面。
  for (const pt of plan) {
    f++
    parts.push({
      id: 'F' + f, kind: 'foundation', material: 'stone',
      x: pt.x, y: baseTop / 2, z: pt.z,
      from: [pt.x, 0, pt.z], to: [pt.x, baseTop, pt.z],
      floor: 1, stage: 0
    })
  }

  // 逐层：先柱后梁；梁位于该层柱顶，二层平面为底层 ×0.78。
  for (let floor = 1; floor <= norm.levels; floor++) {
    const scale = floor === 1 ? 1 : 0.78
    const postBase = baseTop + story * (floor - 1)
    const postTop = postBase + story
    const postStage = floor === 1 ? 1 : 3
    const beamStage = floor === 1 ? 2 : 4
    const floorPlan = plan.map(pt => ({ x: pt.x * scale, z: pt.z * scale }))

    for (const pt of floorPlan) {
      p++
      parts.push({
        id: 'P' + p, kind: 'post', material: 'timber',
        x: pt.x, y: postBase + story / 2, z: pt.z,
        from: [pt.x, postBase, pt.z], to: [pt.x, postTop, pt.z],
        floor, stage: postStage
      })
    }
    for (const [i, j] of drawing.beams) {
      b++
      const a = floorPlan[i], c = floorPlan[j]
      parts.push({
        id: 'B' + b, kind: 'beam', material: 'timber',
        x: (a.x + c.x) / 2, y: postTop, z: (a.z + c.z) / 2,
        from: [a.x, postTop, a.z], to: [c.x, postTop, c.z],
        floor, stage: beamStage
      })
    }
  }

  // 屋面：四块代表分区，由顶层檐口升至屋脊。
  const yTop = baseTop + story * norm.levels
  const hw = width / 2 + overhang
  const hd = depth / 2 + overhang
  const roofRise = Math.max(0.004, Math.min(hw, hd) * Math.tan(pitchRad))
  const yPeak = yTop + roofRise
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
  let t = 0
  for (const [sx, sz] of corners) {
    t++
    const from = [sx * hw, yTop, sz * hd]
    const to = [0, yPeak, 0]
    parts.push({
      id: 'T' + t, kind: 'roof', material: 'tile',
      x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, z: (from[2] + to[2]) / 2,
      from, to, floor: norm.levels, stage: 5
    })
  }

  // 最后一件装饰：屋脊中央青铜宝顶。
  parts.push({
    id: 'D1', kind: 'finish', material: 'bronze',
    x: 0, y: yPeak + 0.003, z: 0,
    from: [0, yPeak, 0], to: [0, yPeak + 0.006, 0],
    floor: norm.levels, stage: 7
  })

  return parts
}
