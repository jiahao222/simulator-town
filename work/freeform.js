// 《潮生纪》开放造物协议：通用蓝图校验、布局、成本与构件清单。
// 几何计算委托给 freeShapes.js；本模块不做物体名称分支。
import {readSpec,scaleOf,sizedWood} from './workspec.js'
import { formGeometry } from './freeShapes.js'

const HAS = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const MATERIALS = new Set(['stone', 'timber', 'tile', 'bronze'])
const ELEMENTS = new Set(['water', 'fire', 'earth', 'wind', 'wood'])
const SITES = new Set(['auto', 'east', 'west', 'south'])
const COLOR = /^#[0-9a-fA-F]{6}$/
const DIRTY = /[\u0000-\u001f\u007f-\u009f<>{}`\\]|script|javascript\s*:|data\s*:|vbscript\s*:|on(?:error|load|click|mouseover|focus|submit|change|input)\s*=|eval\s*\(|function\s*\(|=>|import\s*\(|require\s*\(|process\s*\.|bearer\s+|sk-[a-z0-9]|rk-[a-z0-9]|api[_-]?key|access[_-]?key|password|passwd|passphrase|secret|token|credential|authorization|cookie|密钥|密码|口令|令牌|凭证|私钥|凭据/i
const TOP_KEYS = ['building', 'name', 'site', 'element', 'forms']

export function validName(v) {
  if (typeof v !== 'string') return null
  const name = v.trim()
  if (!name || name.length > 64) return null
  const chars = Array.from(name)
  if (chars.length < 1 || chars.length > 16) return null
  if (DIRTY.test(name)) return null
  return name
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= -500 && v <= 500
const isPos = (v) => isNum(v) && v > 0
const isInt = (v, lo, hi) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

function copyBatch(v) {
  if (!Array.isArray(v) || v.length !== 5) return null
  const count = v[0]
  if (!isInt(count, 1, 32)) return null
  const out = [count]
  for (let i = 1; i < 5; i++) {
    if (!isNum(v[i])) return null
    out.push(v[i])
  }
  return out
}

function copyBaseHead(row) {
  const tag = row[0]
  const material = row[1]
  const color = row[2]
  if (typeof material !== 'string' || !MATERIALS.has(material)) return null
  if (typeof color !== 'string' || !COLOR.test(color)) return null
  return [tag, material, color]
}

function parseBoxLike(row) {
  const len = row.length
  if (len !== 9 && len !== 10 && len !== 12 && len !== 13) return null
  const head = copyBaseHead(row)
  if (!head) return null
  let hasRot = false
  let hasBatch = false
  if (len === 10) hasBatch = true
  else if (len === 12) hasRot = true
  else if (len === 13) { hasRot = true; hasBatch = true }

  const x = row[3], y = row[4], z = row[5]
  const w = row[6], h = row[7], d = row[8]
  if (!isNum(x) || !isNum(y) || !isNum(z)) return null
  if (!isPos(w) || !isPos(h) || !isPos(d)) return null

  let rot = null
  if (hasRot) {
    const rx = row[9], ry = row[10], rz = row[11]
    if (!isNum(rx) || !isNum(ry) || !isNum(rz)) return null
    rot = [rx, ry, rz]
  }
  let batch = null
  if (hasBatch) {
    batch = copyBatch(row[len - 1])
    if (!batch) return null
  }
  const out = head.concat([x, y, z, w, h, d])
  if (rot) out.push(rot[0], rot[1], rot[2])
  if (batch) out.push(batch)
  return out
}

function parseRod(row) {
  const len = row.length
  if (len !== 11 && len !== 12) return null
  const head = copyBaseHead(row)
  if (!head) return null
  const vals = []
  for (let i = 3; i <= 8; i++) {
    if (!isNum(row[i])) return null
    vals.push(row[i])
  }
  const r1 = row[9], r2 = row[10]
  if (!isPos(r1) || !isPos(r2)) return null
  if (vals[0] === vals[3] && vals[1] === vals[4] && vals[2] === vals[5]) return null
  let batch = null
  if (len === 12) {
    batch = copyBatch(row[11])
    if (!batch) return null
  }
  const out = head.concat(vals, [r1, r2])
  if (batch) out.push(batch)
  return out
}

function parseLoft(row) {
  const len = row.length
  if (len !== 5 && len !== 6) return null
  const head = copyBaseHead(row)
  if (!head) return null
  const n = row[3]
  if (!isInt(n, 3, 32)) return null
  const rawRings = row[4]
  if (!Array.isArray(rawRings) || rawRings.length < 2 || rawRings.length > 24) return null
  let batch = null
  if (len === 6) {
    batch = copyBatch(row[5])
    if (!batch) return null
  }
  const rings = []
  let prevY = -Infinity
  for (const ring of rawRings) {
    if (!Array.isArray(ring)) return null
    const rl = ring.length
    if (rl !== 3 && rl !== 5 && rl !== 6) return null
    const y = ring[0], rx = ring[1], rz = ring[2]
    if (!isNum(y) || !isPos(rx) || !isPos(rz)) return null
    if (y < prevY) return null
    prevY = y
    if (rl === 3) {
      rings.push([y, rx, rz])
    } else {
      const ex = ring[3], ez = ring[4]
      if (!isNum(ex) || !isNum(ez)) return null
      if (rl === 5) rings.push([y, rx, rz, ex, ez])
      else {
        const lift = ring[5]
        if (!isNum(lift)) return null
        rings.push([y, rx, rz, ex, ez, lift])
      }
    }
  }
  const out = head.concat([n, rings])
  if (batch) out.push(batch)
  return out
}

function parseMesh(row) {
  const len = row.length
  if (len !== 5 && len !== 6) return null
  const head = copyBaseHead(row)
  if (!head) return null
  const rawVerts = row[3]
  const rawFaces = row[4]
  if (!Array.isArray(rawVerts) || rawVerts.length < 3 || rawVerts.length > 96) return null
  if (!Array.isArray(rawFaces) || rawFaces.length < 1 || rawFaces.length > 160) return null
  let batch = null
  if (len === 6) {
    batch = copyBatch(row[5])
    if (!batch) return null
  }
  const verts = []
  for (const v of rawVerts) {
    if (!Array.isArray(v) || v.length !== 3) return null
    if (!isNum(v[0]) || !isNum(v[1]) || !isNum(v[2])) return null
    verts.push([v[0], v[1], v[2]])
  }
  const faces = []
  for (const f of rawFaces) {
    if (!Array.isArray(f) || f.length !== 3) return null
    const i = f[0], j = f[1], k = f[2]
    if (!isInt(i, 0, verts.length - 1) || !isInt(j, 0, verts.length - 1) || !isInt(k, 0, verts.length - 1)) return null
    if (i === j || j === k || i === k) return null
    faces.push([i, j, k])
  }
  const out = head.concat([verts, faces])
  if (batch) out.push(batch)
  return out
}

function parseForm(row) {
  if (!Array.isArray(row) || row.length < 1) return null
  const tag = row[0]
  if (tag === 'box' || tag === 'oval') return parseBoxLike(row)
  if (tag === 'rod') return parseRod(row)
  if (tag === 'loft') return parseLoft(row)
  if (tag === 'mesh') return parseMesh(row)
  return null
}

function formCount(row) {
  const tag = row[0]
  if (tag === 'loft' || tag === 'mesh') return row.length === 6 ? row[5][0] : 1
  if (tag === 'rod') return row.length === 12 ? row[11][0] : 1
  return (row.length === 10 || row.length === 13) ? row[row.length - 1][0] : 1
}

export function normalizeFree(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const spec=readSpec(raw)
    if (!spec || Object.keys(raw).length !== TOP_KEYS.length+Object.keys(spec).length) return null
    for (const key of TOP_KEYS) if (!HAS(raw, key)) return null
    if (raw.building !== 'free') return null
    const name = validName(raw.name)
    if (!name) return null
    if (typeof raw.site !== 'string' || !SITES.has(raw.site)) return null
    if (typeof raw.element !== 'string' || !ELEMENTS.has(raw.element)) return null
    if (!Array.isArray(raw.forms) || raw.forms.length < 1 || raw.forms.length > 160) return null
    const forms = []
    let total = 0
    for (const rr of raw.forms) {
      if (!Array.isArray(rr)) return null
      const row = parseForm(rr)
      if (!row) return null
      total += formCount(row)
      if (total > 1200) return null
      forms.push(row)
    }
    return { building: 'free', name, site: raw.site, element: raw.element, forms, ...spec }
  } catch {
    return null
  }
}

export function freeCost(raw) {
  try {
    const bp = normalizeFree(raw)
    if (!bp) return 0
    let total = 0
    let timber = 0
    for (const row of bp.forms) {
      const n = formCount(row)
      total += n
      if (row[1] === 'timber') timber += n
    }
    if (timber <= 0 || total <= 0) return 0
    let cost = Math.round((36 * timber) / total)
    if (cost < 1) cost = 1
    if (cost > 36) cost = 36
    return sizedWood(bp,cost)
  } catch {
    return 0
  }
}

const layoutCache = new WeakMap()

export function freeLayout(bp) {
  try {
    if (!bp || typeof bp !== 'object' || Array.isArray(bp)) return null
    if (layoutCache.has(bp)) return layoutCache.get(bp)
    const norm = normalizeFree(bp)
    if (!norm) return null

    const boxes = []
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    for (const row of norm.forms) {
      const geom = formGeometry(row)
      if (!geom || typeof geom.computeBoundingBox !== 'function') return null
      geom.computeBoundingBox()
      const box = geom.boundingBox
      if (!box || !box.min || !box.max) return null
      const rmin = [box.min.x, box.min.y, box.min.z]
      const rmax = [box.max.x, box.max.y, box.max.z]
      for (let i = 0; i < 3; i++) {
        if (!Number.isFinite(rmin[i]) || !Number.isFinite(rmax[i]) || rmin[i] > rmax[i]) return null
      }
      boxes.push({ min: rmin, max: rmax })
      if (rmin[0] < minX) minX = rmin[0]
      if (rmin[1] < minY) minY = rmin[1]
      if (rmin[2] < minZ) minZ = rmin[2]
      if (rmax[0] > maxX) maxX = rmax[0]
      if (rmax[1] > maxY) maxY = rmax[1]
      if (rmax[2] > maxZ) maxZ = rmax[2]
      if (typeof geom.dispose === 'function') {
        try { geom.dispose() } catch { /* 忽略几何释放失败 */ }
      }
    }

    const rawW = maxX - minX
    const rawD = maxZ - minZ
    const rawH = maxY - minY
    let scale = 0.001
    const fit = (size, cap) => {
      if (!(size > 0)) return
      let s = cap / size
      if (size * s > cap) s *= (1 - 1e-12)
      if (s < scale) scale = s
    }
    if(norm.size){
      // 统一单位后按档抽样，保留原设计的三轴比例。
      scale=Infinity
      fit(rawW,.096);fit(rawD,.096);fit(rawH,.192)
      scale*=scaleOf(norm)
    }else{
      fit(rawW, 0.116);fit(rawD, 0.116);fit(rawH, 0.215)
    }
    if (!(scale > 0) || !Number.isFinite(scale)) return null

    const zero = (v) => v === 0 ? 0 : v
    const offset = [
      zero(-((minX + maxX) / 2) * scale),
      zero(-minY * scale),
      zero(-((minZ + maxZ) / 2) * scale)
    ]
    const height = zero(rawH * scale)
    const n = norm.forms.length
    const parts = boxes.map((b, i) => {
      const from = [
        zero(b.min[0] * scale + offset[0]),
        zero(b.min[1] * scale + offset[1]),
        zero(b.min[2] * scale + offset[2])
      ]
      const to = [
        zero(b.max[0] * scale + offset[0]),
        zero(b.max[1] * scale + offset[1]),
        zero(b.max[2] * scale + offset[2])
      ]
      const stage = Math.min(6, Math.max(0, Math.floor((i * 7) / n)))
      return {
        id: 'G' + (i + 1),
        kind: 'form',
        material: norm.forms[i][1],
        x: zero((from[0] + to[0]) / 2),
        y: zero((from[1] + to[1]) / 2),
        z: zero((from[2] + to[2]) / 2),
        from,
        to,
        floor: 1,
        stage,
        formIndex: i
      }
    })

    const layout = { scale, offset, height, parts }
    layoutCache.set(bp, layout)
    return layout
  } catch {
    return null
  }
}

export function freeParts(bp) {
  const layout = freeLayout(bp)
  if (!layout) return []
  return layout.parts.map(p => ({
    id: p.id,
    kind: p.kind,
    material: p.material,
    x: p.x,
    y: p.y,
    z: p.z,
    from: [p.from[0], p.from[1], p.from[2]],
    to: [p.to[0], p.to[1], p.to[2]],
    floor: p.floor,
    stage: p.stage,
    formIndex: p.formIndex
  }))
}
