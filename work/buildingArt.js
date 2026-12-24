import {sculptHip} from './templeRoof.js'
// 潮生纪 · 营造美术：古代东方史诗微缩建筑（程序化几何，按材质合批）
// 纯模块：不依赖 document / Canvas，可直接在 Node 中导入检查。
import {
  Color, Vector3, Quaternion, Matrix4, Euler, Group, Mesh, InstancedMesh,
  BoxGeometry, CylinderGeometry, SphereGeometry, CircleGeometry,
  BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, DoubleSide
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {makeFreeArt} from './freeArt.js'
import {addCarving} from './hallCarving.js'
import {addCourt} from './tideCourt.js'
import { partsFor, drawingFor } from './joinery.js'

const PI = Math.PI
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const isNum = v => typeof v === 'number' && Number.isFinite(v) && v > 0

const ACCENT = { jade: '#4f9b83', cinnabar: '#b5442e', bronze: '#b08a4d', slate: '#63737b' }
const ELEM = { water: '#3f93ad', fire: '#d4552f', earth: '#c39a4f', wind: '#9fc4bd', wood: '#6c9a52' }
const ELEM_GLOW = { water: '#57c9e8', fire: '#ff7a3a', earth: '#ffc76a', wind: '#b8f0e4', wood: '#9be06a' }
const GOLD = '#d8ae55'
const GOLD_LIT = '#f0cf7a'
const ROPE = '#a88b58'
const IRON = '#3a3e43'
const IRON_LIT = '#565d64'
const BRASS = '#b08a4d'
const BRASS_LIT = '#d8b46a'

const colorCache = new Map()
function baseColor(hex) {
  let c = colorCache.get(hex)
  if (!c) { c = new Color(hex); colorCache.set(hex, c) }
  return c
}

function paint(geo, hex, shade = 1) {
  let g = geo
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n }
  if (g.getAttribute('uv')) g.deleteAttribute('uv')
  if (g.getAttribute('uv1')) g.deleteAttribute('uv1')
  if (g.getAttribute('uv2')) g.deleteAttribute('uv2')
  if (g.getAttribute('tangent')) g.deleteAttribute('tangent')
  g.clearGroups()
  const pos = g.getAttribute('position')
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const n = pos.count
  const arr = new Float32Array(n * 3)
  const c = baseColor(hex)
  const r = c.r * shade, gg = c.g * shade, b = c.b * shade
  for (let i = 0; i < n; i++) { arr[i * 3] = r; arr[i * 3 + 1] = gg; arr[i * 3 + 2] = b }
  g.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return g
}

function place(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')),
    new Vector3(sx, sy, sz)
  )
  geo.applyMatrix4(m)
  return geo
}

function barGeometry(a, b, w, h) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (len < 1e-7) return null
  const dir = new Vector3(dx / len, dy / len, dz / len)
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir)
  const geo = new BoxGeometry(w, h, len)
  const m = new Matrix4().compose(
    new Vector3((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5),
    q, new Vector3(1, 1, 1)
  )
  geo.applyMatrix4(m)
  return geo
}

function triGeometry(tris) {
  const arr = new Float32Array(tris.length * 9)
  let k = 0
  for (const t of tris) {
    for (const p of t) { arr[k++] = p[0]; arr[k++] = p[1]; arr[k++] = p[2] }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(arr, 3))
  g.computeVertexNormals()
  return g
}

function nameHash(name) {
  const s = typeof name === 'string' ? name : ''
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function makeBuilding(root, pr, ghost = false) {
  const bp = (pr && pr.bp) || {}
  if(bp.building==='free')return makeFreeArt(root,pr,ghost)
  const type = bp.building === 'granary' || bp.building === 'watchtower' ? bp.building : 'temple'
  const name = typeof bp.name === 'string' ? bp.name : ''
  const hash = nameHash(name)
  const bays = clamp(Math.round(isNum(bp.bays) ? bp.bays : 3), 2, 4)
  const depth = clamp(Math.round(isNum(bp.depth) ? bp.depth : 2), 2, 3)
  const levels = bp.levels === 2 ? 2 : 1
  const steps = clamp(Math.round(isNum(bp.steps) ? bp.steps : 2), 1, 4)
  const shape = bp.roof === 'hip' || bp.roof === 'spire' ? bp.roof : 'gable'
  const material = bp.material === 'stone' ? 'stone' : 'wood'
  const accent = ACCENT[bp.accent] || ACCENT.jade
  const element = ELEM[bp.element] ? bp.element : 'water'
  const elemCol = ELEM[element]
  const elemGlow = ELEM_GLOW[element]
  const courtyard = !!bp.courtyard
  const site = bp.site === 'east' || bp.site === 'west' ? bp.site : 'south'

  // 与共享蓝图严格对齐：平面尺寸、基座顶面
  const W = 0.026 * bays
  const D = 0.028 * depth

  // 施工图参数（joinery.js 负责严格校验/缺省回退）
  let drawing = null
  try { drawing = drawingFor(bp) } catch (e) { drawing = null }
  if (!drawing || typeof drawing !== 'object') drawing = null
  const timberKind = drawing && (drawing.timber === 'cedar' || drawing.timber === 'oak' || drawing.timber === 'pine') ? drawing.timber : 'oak'
  const tileKind = drawing && (drawing.tile === 'celadon' || drawing.tile === 'ink' || drawing.tile === 'clay') ? drawing.tile : (material === 'stone' ? 'celadon' : 'clay')
  const pitchDeg = drawing && Number.isFinite(drawing.pitch) ? clamp(drawing.pitch, 28, 46) : 34
  const over = drawing && Number.isFinite(drawing.overhang) ? clamp(drawing.overhang, 6, 12) / 1000 : 0.008
  const riseRaw = drawing && Number.isFinite(drawing.rise) ? clamp(drawing.rise, 30, 44) / 1000 : 0.038

  // 构件数据：优先工程实际 pr.parts；幽灵/缺省回退到 partsFor(bp)
  let baseParts = null
  if(bp.scale){
    const {scale,size,...unscaled}=bp
    baseParts=partsFor(unscaled)
  } else if (Array.isArray(pr && pr.parts) && pr.parts.length) baseParts = pr.parts
  else {
    try { const made = partsFor(bp); if (Array.isArray(made) && made.length) baseParts = made } catch (e) { baseParts = null }
  }
  if (!Array.isArray(baseParts)) baseParts = []
  const partOf = (kind, floor) => baseParts.filter(pt => pt && pt.kind === kind && (floor === undefined || pt.floor === floor))
  const foundationParts = partOf('foundation')
  const post1Parts = partOf('post', 1)
  const post2Parts = partOf('post', 2)
  const beam1Parts = partOf('beam', 1)
  const beam2Parts = partOf('beam', 2)
  const roofParts = partOf('roof')
  const finishParts = partOf('finish')
  const minYOf = list => {
    let m = Infinity
    for (const pt of list) {
      if (Array.isArray(pt.from) && Number.isFinite(pt.from[1])) m = Math.min(m, pt.from[1])
      else if (Number.isFinite(pt.y)) m = Math.min(m, pt.y)
    }
    return m
  }
  const maxYOf = list => {
    let m = -Infinity
    for (const pt of list) {
      if (Array.isArray(pt.to) && Number.isFinite(pt.to[1])) m = Math.max(m, pt.to[1])
      else if (Number.isFinite(pt.y)) m = Math.max(m, pt.y)
    }
    return m
  }
  const baseTop = 0.006 + steps * 0.0026
  const floorY1 = Number.isFinite(minYOf(post1Parts)) ? minYOf(post1Parts) : baseTop
  const eaveY1 = Number.isFinite(maxYOf(post1Parts)) ? maxYOf(post1Parts) : floorY1 + riseRaw
  const beamTop1 = maxYOf(beam1Parts)
  const upperBase = (() => {
    const py = minYOf(post2Parts)
    if (Number.isFinite(py)) return py
    if (Number.isFinite(beamTop1)) return beamTop1
    return eaveY1
  })()
  const upperEave = (() => {
    const py = maxYOf(post2Parts)
    if (Number.isFinite(py)) return py
    return upperBase + riseRaw
  })()
  const hasUpper = levels === 2 || post2Parts.length > 0
  const upper = hasUpper ? {
    W: W * 0.78, D: D * 0.78, floorY: upperBase, eaveY: upperEave,
    bays: Math.max(2, Math.round(bays * 0.78)), depth: Math.max(2, Math.round(depth * 0.78)), colH: upperEave - upperBase
  } : null
  const colH = eaveY1 - floorY1
  const mainW = W
  const mainD = D
  const mainEave = upper ? upper.eaveY : eaveY1

  const TIMBER = {
    cedar: { wood: '#8b5a3c', dark: '#583724', plank: '#a06a47', wall: '#8a6448', wallDark: '#5c3f2e' },
    oak: { wood: '#75563a', dark: '#473322', plank: '#8d6a45', wall: '#7d6549', wallDark: '#514030' },
    pine: { wood: '#9b7a4d', dark: '#634a2d', plank: '#b08d59', wall: '#8f7a58', wallDark: '#5f5038' }
  }[timberKind]
  const palette = material === 'stone'
    ? {
        stone: '#9a978c', stoneDark: '#75736b', stoneLit: '#b6b2a3',
        wall: '#b4ac99', wallDark: '#8a8372', plank: TIMBER.plank, wood: TIMBER.wood, woodDark: TIMBER.dark
      }
    : {
        stone: '#918d7f', stoneDark: '#6e6b60', stoneLit: '#aba593',
        wall: TIMBER.wall, wallDark: TIMBER.wallDark, plank: TIMBER.plank, wood: TIMBER.wood, woodDark: TIMBER.dark
      }
  const TILE = {
    celadon: ['#394854', '#4c5d6b', '#6d808e'],
    ink: ['#2c363f', '#3c4a55', '#5a6a77'],
    clay: ['#424e58', '#566672', '#778793']
  }
  const tile = TILE[tileKind] || TILE.celadon
  const { stone: stoneCol, stoneDark, stoneLit, wall: wallCol, wallDark, plank, wood: woodCol, woodDark } = palette

  // 阶段/构件容器：按可见性依赖分桶（0 石阶石基 / dg 斗拱 / 4 围栏板墙 / 5 瓦顶分区 / 6 屋脊飞檐 / 7 金饰灯盏）
  const buckets = new Map()
  function bucketOf(key) {
    let b = buckets.get(key)
    if (!b) { b = { m: [], g: [], l: [] }; buckets.set(key, b) }
    return b
  }
  const roofTilePrims = []
  let roofMode = 'main'
  let inRoofFn = false
  function addGeo(stage, kind, geo, hex, shade = 1) {
    if (!geo) return
    const painted = paint(geo, hex, shade)
    if (stage === 5) {
      if (roofMode === 'waist') bucketOf('waistRoof')[kind].push(painted)
      else roofTilePrims.push({ kind, geo: painted })
    } else if (stage === 6) {
      bucketOf(roofMode === 'waist' ? 'waistRoofTrim' : 'roofTrim')[kind].push(painted)
    } else if (stage === 7 && inRoofFn) {
      bucketOf(roofMode === 'waist' ? 'waistRoofGold' : 'roofGold')[kind].push(painted)
    } else {
      bucketOf(stage)[kind].push(painted)
    }
  }
  function addBox(stage, kind, hex, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, shade = 1) {
    const geo = new BoxGeometry(Math.max(w, 1e-4), Math.max(h, 1e-4), Math.max(d, 1e-4))
    place(geo, x, y, z, rx, ry, rz)
    addGeo(stage, kind, geo, hex, shade)
  }
  function addCyl(stage, kind, hex, rTop, rBot, h, seg, x, y, z, rx = 0, ry = 0, rz = 0, shade = 1, open = false) {
    const geo = new CylinderGeometry(Math.max(rTop, 1e-5), Math.max(rBot, 1e-5), Math.max(h, 1e-4), seg, 1, open)
    place(geo, x, y, z, rx, ry, rz)
    addGeo(stage, kind, geo, hex, shade)
  }
  function addCone(stage, kind, hex, r, h, seg, x, y, z, rx = 0, ry = 0, rz = 0, shade = 1) {
    addCyl(stage, kind, hex, 0.00005, r, h, seg, x, y, z, rx, ry, rz, shade, false)
  }
  function addSphere(stage, kind, hex, r, ws, hs, x, y, z, sx = 1, sy = 1, sz = 1, shade = 1) {
    const geo = new SphereGeometry(r, ws, hs)
    place(geo, x, y, z, 0, 0, 0, sx, sy, sz)
    addGeo(stage, kind, geo, hex, shade)
  }
  function addFlatCyl(stage, kind, hex, rTop, rBot, h, seg, x, y, z, open = false, shade = 1) {
    let geo = new CylinderGeometry(Math.max(rTop, 1e-5), Math.max(rBot, 1e-5), Math.max(h, 1e-4), seg, 1, open)
    if (geo.index) { const g2 = geo.toNonIndexed(); geo.dispose(); geo = g2 }
    geo.computeVertexNormals()
    place(geo, x, y, z)
    addGeo(stage, kind, geo, hex, shade)
  }
  function addTris(stage, kind, hex, tris, shade = 1) {
    if (!tris.length) return
    addGeo(stage, kind, triGeometry(tris), hex, shade)
  }
  function addBar(stage, kind, hex, a, b, w, h, shade = 1) {
    const geo = barGeometry(a, b, w, h)
    if (geo) addGeo(stage, kind, geo, hex, shade)
  }

  // 尺寸与层高（全部来自蓝图/施工图/真实构件）
  const floorY = baseTop
  const stairTop = baseTop
  const run = 0.0046
  const stairRise = stairTop / steps
  const stairW = clamp(Math.min(W * 0.46, bays * 0.0135), 0.016, 0.030)
  const baseW = W + 0.010
  const baseD = D + 0.010
  const hScale = 1

  const hdMain = mainD / 2 + over
  const tanPitch = Math.tan(pitchDeg * PI / 180)
  let roofH
  if (shape === 'spire') roofH = clamp(Math.max(mainW, mainD) * 0.62 + over, 0.024, 0.056)
  else roofH = clamp((Math.min(mainW, mainD) / 2 + over) * tanPitch, 0.012, 0.060)

  // ───────────────────────── 0 石阶 · 石基 · 庭院 ─────────────────────────
  {
    // 台阶（正面 +Z）
    for (let k = 0; k < steps; k++) {
      const h = stairTop - k * stairRise
      const z = baseD / 2 + (k + 0.5) * run
      addBox(0, 'm', stoneCol, stairW, h, run * 1.02, 0, h / 2, z, 0, 0, 0, 0.86 + (k % 2) * 0.10)
      addBox(0, 'm', stoneLit, stairW * 0.96, 0.0012, run * 0.86, 0, h + 0.0004, z, 0, 0, 0, 0.92)
    }
    // 台阶两侧垂带石
    for (const sx of [-1, 1]) {
      const zc = baseD / 2 + steps * run * 0.5
      addBox(0, 'm', stoneDark, 0.0022, Math.max(0.003, stairTop * 0.7), steps * run,
        sx * (stairW / 2 + 0.0012), Math.max(0.003, stairTop * 0.7) / 2, zc, 0, 0, 0, 0.9)
    }

    if (type === 'watchtower') {
      const courses = Math.max(3, Math.round(baseTop / 0.0052))
      const ch = baseTop / courses
      for (let c = 0; c < courses; c++) {
        const f = c / courses
        const bw = baseW + 0.005 * (1 - f) + 0.0015
        const bd = baseD + 0.005 * (1 - f) + 0.0015
        addBox(0, 'm', stoneCol, bw, ch * 0.97, bd, 0, (c + 0.5) * ch, 0, 0, 0, 0, 0.82 + 0.16 * ((c * 5 + 2) % 3) / 2)
        // 四角隅石
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const q = c % 2 === 0 ? 0.0062 : 0.0042
          addBox(0, 'm', stoneLit, q, ch * 0.86, q, sx * (bw / 2 - q * 0.42), (c + 0.5) * ch, sz * (bd / 2 - q * 0.42), 0, 0, 0, 0.86 + 0.08 * ((c + (sz > 0 ? 1 : 0)) % 2))
        }
      }
      // 压顶石板
      addBox(0, 'm', stoneLit, baseW + 0.0065, 0.0024, baseD + 0.0065, 0, baseTop + 0.0004, 0, 0, 0, 0, 0.96)
      addBox(0, 'm', stoneDark, baseW + 0.003, 0.0018, baseD + 0.003, 0, baseTop - 0.0012, 0, 0, 0, 0, 0.8)
      // 箭窗
      const slitY = baseTop * 0.56
      for (const sx of [-1, 1]) {
        addBox(0, 'm', '#1b1a17', 0.0028, 0.0062, 0.0018, sx * (baseW / 2 - 0.004), slitY, 0.0, 0, 0, 0, 1)
        addBox(0, 'm', '#1b1a17', 0.0018, 0.0062, 0.0028, 0, slitY, sx * (baseD / 2 - 0.004), 0, 0, 0, 1)
      }
      addBox(0, 'm', '#1b1a17', 0.0030, 0.0070, 0.0018, 0, slitY, baseD / 2 + 0.0008, 0, 0, 0, 1)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBox(0, 'm', stoneDark, 0.007, 0.002, 0.007, sx * (baseW / 2 + 0.001), 0.001, sz * (baseD / 2 + 0.001), 0, 0, 0, 0.75)
      }
    } else if (type === 'temple') {
      // 须弥座三层台基
      const c1 = baseTop * 0.42, c2 = baseTop * 0.34, c3 = baseTop - c1 - c2
      addBox(0, 'm', stoneDark, baseW + 0.003, c1, baseD + 0.003, 0, c1 / 2, 0, 0, 0, 0, 0.9)
      addBox(0, 'm', stoneCol, baseW + 0.001, c2, baseD + 0.001, 0, c1 + c2 / 2, 0, 0, 0, 0, 0.96)
      addBox(0, 'm', stoneLit, baseW, c3, baseD, 0, c1 + c2 + c3 / 2, 0, 0, 0, 0, 0.98)
      addBox(0, 'm', stoneDark, baseW + 0.0035, 0.0018, baseD + 0.0035, 0, baseTop - 0.0012, 0, 0, 0, 0, 0.82)
      addBox(0, 'm', stoneDark, baseW + 0.004, 0.0018, baseD + 0.004, 0, 0.001, 0, 0, 0, 0, 0.72)
      // 台基正面浮雕线脚
      addBox(0, 'm', accent, stairW + 0.010, 0.0012, 0.0012, 0, c1 + 0.001, baseD / 2 + 0.0018, 0, 0, 0, 0.9)
    } else {
      // granary 石砌基座/柱础
      addBox(0, 'm', stoneDark, baseW + 0.002, baseTop * 0.6, baseD + 0.002, 0, baseTop * 0.3, 0, 0, 0, 0, 0.85)
      addBox(0, 'm', stoneCol, baseW, baseTop * 0.4, baseD, 0, baseTop * 0.8, 0, 0, 0, 0, 0.95)
    }

    // 庭院（石墙、铺地、门缺）
    if (courtyard) {
      const hcw = baseW / 2 + 0.004, hcd = baseD / 2 + 0.006
      const wallH = 0.0052, wt = 0.0030
      const gateHalf = Math.max(0.009, stairW / 2 + 0.0025)
      // 铺地石板
      for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
        const px = ix * hcw * 0.42, pz = iz * hcd * 0.40
        if (Math.abs(px) < baseW / 2 + 0.002 && Math.abs(pz) < baseD / 2 + 0.002) continue
        addBox(0, 'm', stoneCol, hcw * 0.34, 0.0012, hcd * 0.32, px, 0.0005, pz, 0, 0, 0, 0.7 + 0.12 * ((ix + iz + 7) % 3) / 2)
      }
      // 后墙、侧墙
      addBox(0, 'm', stoneCol, hcw * 2, wallH, wt, 0, wallH / 2, -hcd, 0, 0, 0, 0.9)
      addBox(0, 'm', stoneDark, hcw * 2 + 0.002, 0.0012, wt + 0.0012, 0, wallH + 0.0005, -hcd, 0, 0, 0, 0.86)
      for (const sx of [-1, 1]) {
        addBox(0, 'm', stoneCol, wt, wallH, hcd * 2, sx * hcw, wallH / 2, 0, 0, 0, 0, 0.92)
        addBox(0, 'm', stoneDark, wt + 0.0012, 0.0012, hcd * 2 + 0.002, sx * hcw, wallH + 0.0005, 0, 0, 0, 0, 0.86)
      }
      // 前墙留门
      const segW = hcw - gateHalf
      for (const sx of [-1, 1]) {
        addBox(0, 'm', stoneCol, segW, wallH, wt, sx * (gateHalf + segW / 2), wallH / 2, hcd, 0, 0, 0, 0.9)
        addBox(0, 'm', stoneDark, segW + 0.001, 0.0012, wt + 0.0012, sx * (gateHalf + segW / 2), wallH + 0.0005, hcd, 0, 0, 0, 0.86)
      }
      // 四角与门柱
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBox(0, 'm', stoneLit, 0.0048, wallH + 0.0018, 0.0048, sx * hcw, (wallH + 0.0018) / 2, sz * hcd, 0, 0, 0, 0.96)
        addBox(0, 'm', stoneDark, 0.0058, 0.0012, 0.0058, sx * hcw, wallH + 0.0024, sz * hcd, 0, 0, 0, 0.9)
      }
      for (const sx of [-1, 1]) {
        addBox(0, 'm', stoneLit, 0.0044, wallH + 0.0022, 0.0044, sx * gateHalf, (wallH + 0.0022) / 2, hcd, 0, 0, 0, 0.98)
      }
    }

    // site 方位石碑：东/西在侧前方，南在台阶旁
    let mx, mz
    if (site === 'east') { mx = baseW / 2 + 0.0055; mz = baseD / 2 + 0.002 }
    else if (site === 'west') { mx = -baseW / 2 - 0.0055; mz = baseD / 2 + 0.002 }
    else { mx = stairW / 2 + 0.008; mz = baseD / 2 + 0.003 }
    addBox(0, 'm', stoneDark, 0.0042, 0.009, 0.0026, mx, 0.0045, mz, 0, 0, 0, 0.9)
    addBox(0, 'm', stoneLit, 0.0052, 0.0014, 0.0034, mx, 0.0095, mz, 0, 0, 0, 0.98)
    addBox(0, 'm', elemCol, 0.0026, 0.0036, 0.0006, mx, 0.006, mz + 0.0016, 0, 0, 0, 1)
  }

  // ───────────────────────── 1/2 真实构件柱梁（由 pr.parts / partsFor 驱动） ─────────────────────────
  // 旧版整排柱子/梁架已移除，柱与梁全部按构件真实 from / to 生成。

  const cols1 = post1Parts.map(pt => [pt.x, pt.z])

  const cols2 = post2Parts.map(pt => [pt.x, pt.z])

  // 二层楼面（仅在底层柱梁到位后显露，避免二层悬空）
  if (upper) {
    addBox('floor2', 'm', plank, upper.W + 0.004, 0.0018, upper.D + 0.004, 0, upper.floorY - 0.0009, 0, 0, 0, 0, 0.92)
    addBox('floor2', 'm', woodDark, upper.W + 0.005, 0.0014, 0.0020, 0, upper.floorY - 0.0021, upper.D / 2, 0, 0, 0, 0.84)
    addBox('floor2', 'm', woodDark, upper.W + 0.005, 0.0014, 0.0020, 0, upper.floorY - 0.0021, -upper.D / 2, 0, 0, 0, 0.84)
  }

  // ───────────────────────── 2 梁架（北境 oak 斜撑） ─────────────────────────
  function buildDougong(key, tEave, positions) {
    for (const [x, z] of positions) {
      const outX = Math.sign(x), outZ = Math.sign(z)
      addBox(key, 'm', woodCol, 0.0050, 0.0014, 0.0050, x, tEave + 0.0003, z, 0, 0, 0, 0.94)
      addBox(key, 'm', woodDark, 0.0032, 0.0013, 0.0032, x, tEave + 0.0014, z, 0, 0, 0, 0.86)
      if (outX) addBar(key, 'm', woodCol, [x, tEave - 0.0052, z], [x + outX * 0.0036, tEave + 0.0006, z], 0.0017, 0.0016, 0.92)
      if (outZ) addBar(key, 'm', woodDark, [x, tEave - 0.0052, z], [x, tEave + 0.0006, z + outZ * 0.0036], 0.0017, 0.0016, 0.90)
    }
  }
  buildDougong('dg1', eaveY1, cols1)
  if (upper) buildDougong('dg2', upper.eaveY, cols2)

  // ───────────────────────── 4 围栏 / 板墙 / 特殊构造 ─────────────────────────
  function railing(x0, z0, x1, z1, baseY, h, hex, balHex, key = 4) {
    const dx = x1 - x0, dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 1e-4) return
    const n = Math.max(2, Math.round(len / 0.0072))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      addBox(key, 'm', hex, 0.0018, h, 0.0018, x0 + dx * t, baseY + h / 2, z0 + dz * t, 0, 0, 0, 0.9)
      if (i < n) {
        const tm = (i + 0.5) / n
        addBox(key, 'm', balHex, 0.0010, h * 0.62, 0.0010, x0 + dx * tm, baseY + h * 0.46, z0 + dz * tm, 0, 0, 0, 0.86)
      }
    }
    addBox(key, 'm', hex, Math.abs(dx) + 0.0022, 0.0019, Math.abs(dz) + 0.0022,
      (x0 + x1) / 2, baseY + h, (z0 + z1) / 2, 0, 0, 0, 0.96)
    addBox(key, 'm', balHex, Math.abs(dx) + 0.0014, 0.0013, Math.abs(dz) + 0.0014,
      (x0 + x1) / 2, baseY + h * 0.30, (z0 + z1) / 2, 0, 0, 0, 0.8)
  }

  if (type === 'temple') {
    const wallH = colH * 0.78
    const wz = -D / 2 + 0.0022
    // 后墙
    addBox(4, 'm', wallCol, W * 0.90, wallH, 0.0024, 0, floorY + wallH / 2, wz, 0, 0, 0, 0.9)
    addBox(4, 'm', wallDark, W * 0.92, 0.0026, 0.0030, 0, floorY + wallH + 0.0008, wz, 0, 0, 0, 0.85)
    // 后墙格栅
    const nLat = bays * 3
    for (let i = 0; i <= nLat; i++) {
      const x = -W * 0.42 + (W * 0.84 * i) / nLat
      addBox(4, 'm', accent, 0.0011, wallH * 0.78, 0.0011, x, floorY + wallH * 0.48, wz + 0.0018, 0, 0, 0, 0.9)
    }
    for (const f of [0.24, 0.48, 0.72]) {
      addBox(4, 'm', accent, W * 0.84, 0.0011, 0.0011, 0, floorY + wallH * f, wz + 0.0020, 0, 0, 0, 0.82)
    }
    // 两侧矮栏
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2)
      railing(x, -D / 2 + 0.002, x, -D * 0.05, floorY + 0.001, colH * 0.30, woodDark, accent)
      addBox(4, 'm', wallDark, 0.0024, colH * 0.26, D * 0.42, x, floorY + colH * 0.13, -D * 0.28, 0, 0, 0, 0.86)
    }
    // 前檐两侧矮栏
    for (const sx of [-1, 1]) {
      railing(sx * W / 2, D / 2 - 0.001, sx * W * 0.24, D / 2 - 0.001, floorY + 0.001, colH * 0.28, woodDark, accent)
    }
    // 殿内供台与垂幔
    const altarZ = -D * 0.18
    addBox(4, 'm', stoneDark, W * 0.36, 0.0034, D * 0.22, 0, floorY + 0.0017, altarZ, 0, 0, 0, 0.88)
    addBox(4, 'm', stoneLit, W * 0.32, 0.0026, D * 0.18, 0, floorY + 0.0046, altarZ, 0, 0, 0, 0.96)
    addBox(4, 'm', elemCol, W * 0.27, 0.0009, D * 0.15, 0, floorY + 0.0062, altarZ, 0, 0, 0, 0.92)
    // 悬挂经幡（名称哈希决定数量）
    const bannerN = 2 + (hash % 2)
    for (let i = 0; i < bannerN; i++) {
      const bx = (-0.5 + (i + 0.5) / bannerN) * W * 0.72
      const bz = D * 0.10 + (i % 2) * D * 0.13
      addBox(4, 'm', elemCol, 0.0048, 0.017, 0.0007, bx, eaveY1 - 0.013, bz, 0, 0, 0, 0.9)
      addBox(4, 'm', accent, 0.0056, 0.0013, 0.0009, bx, eaveY1 - 0.0045, bz, 0, 0, 0, 0.86)
      addBox(4, 'm', GOLD, 0.0012, 0.014, 0.0008, bx - 0.0019, eaveY1 - 0.013, bz, 0, 0, 0, 0.9)
      addBox(4, 'm', GOLD, 0.0012, 0.014, 0.0008, bx + 0.0019, eaveY1 - 0.013, bz, 0, 0, 0, 0.9)
    }
  } else if (type === 'granary') {
    // 木板条围护，留通风缝；正面中央双扇门
    const slatH = colH * 0.68
    const y0 = floorY + 0.002
    const frontGap = W / bays * 0.52
    // 后墙与侧墙木条
    const nf = Math.max(5, Math.round((W * 0.94) / 0.0046))
    for (let i = 0; i < nf; i++) {
      const x = -W * 0.47 + (W * 0.94 * (i + 0.5)) / nf
      addBox(4, 'm', plank, 0.0028, slatH, 0.0017, x, y0 + slatH / 2, -D / 2, 0, 0, 0, 0.8 + 0.16 * (i % 3) / 2)
    }
    for (const sx of [-1, 1]) {
      const ns = Math.max(4, Math.round((D * 0.9) / 0.0046))
      for (let i = 0; i < ns; i++) {
        const z = -D * 0.45 + (D * 0.90 * (i + 0.5)) / ns
        addBox(4, 'm', plank, 0.0017, slatH, 0.0028, sx * (W / 2), y0 + slatH / 2, z, 0, 0, 0, 0.8 + 0.14 * ((i + (sx > 0 ? 1 : 0)) % 3) / 2)
      }
    }
    // 正面木条（门洞两侧）
    for (let i = 0; i < nf; i++) {
      const x = -W * 0.47 + (W * 0.94 * (i + 0.5)) / nf
      if (Math.abs(x) < frontGap / 2) continue
      addBox(4, 'm', plank, 0.0028, slatH, 0.0017, x, y0 + slatH / 2, D / 2, 0, 0, 0, 0.82 + 0.14 * (i % 3) / 2)
    }
    // 横向箍木
    for (const f of [0.22, 0.52, 0.82]) {
      const y = y0 + slatH * f
      addBox(4, 'm', woodDark, W + 0.002, 0.0018, 0.0020, 0, y, -D / 2 - 0.0012, 0, 0, 0, 0.86)
      addBox(4, 'm', woodDark, W + 0.002, 0.0018, 0.0020, 0, y, D / 2 + 0.0012, 0, 0, 0, 0.86)
      for (const sx of [-1, 1]) addBox(4, 'm', woodDark, 0.0020, 0.0018, D + 0.002, sx * (W / 2 + 0.0012), y, 0, 0, 0, 0, 0.86)
    }
    // 正面双扇门
    const doorH = Math.min(colH * 0.62, 0.015)
    for (const sx of [-1, 1]) {
      addBox(4, 'm', woodDark, frontGap / 2 - 0.0006, doorH, 0.0018, sx * frontGap / 4, y0 + doorH / 2, D / 2 + 0.0008, 0, 0, 0, 0.9)
      addBox(4, 'm', accent, 0.0012, doorH * 0.9, 0.0010, sx * frontGap / 4, y0 + doorH / 2, D / 2 + 0.0019, 0, 0, 0, 0.86)
    }
    addBox(4, 'm', woodDark, frontGap + 0.004, 0.0018, 0.0030, 0, y0 + doorH + 0.0009, D / 2 + 0.0014, 0, 0, 0, 0.86)
    // 底部石砌/木槛
    addBox(4, 'm', material === 'stone' ? stoneCol : woodDark, W + 0.002, 0.0042, 0.0030, 0, floorY + 0.0022, D / 2, 0, 0, 0, 0.84)
    addBox(4, 'm', material === 'stone' ? stoneCol : woodDark, W + 0.002, 0.0042, 0.0030, 0, floorY + 0.0022, -D / 2, 0, 0, 0, 0.84)
    // 粮袋与竹筐
    const sackCols = ['#c7a45a', '#b9964f', '#d2b56a']
    for (let i = 0; i < 3; i++) {
      const bx = -W * 0.5 - 0.003 - (i === 2 ? 0.002 : 0), bz = D * 0.16 - i * 0.009
      addSphere(4, 'm', sackCols[i % 3], 0.0040, 7, 5, bx, 0.0036 + (i === 2 ? 0.0045 : 0), bz, 1, 0.78, 1.15, 0.9)
    }
    addCyl(4, 'm', '#8a6b3d', 0.0050, 0.0042, 0.0060, 8, W * 0.5 + 0.004, 0.0032, D * 0.22, 0, 0, 0, 0.88)
    addCyl(4, 'm', '#a3844a', 0.0044, 0.0048, 0.0010, 8, W * 0.5 + 0.004, 0.0058, D * 0.22, 0, 0, 0, 0.96)
  } else {
    // watchtower：栏杆、垛墙、箭窗、木梯
    const isTwo = levels === 2
    if (isTwo) {
      // 下层墙体
      const lowH = colH * 0.86
      addBox(4, 'm', wallCol, W * 0.92, lowH, 0.0024, 0, floorY + lowH / 2, -D / 2 + 0.002, 0, 0, 0, 0.9)
      for (const sx of [-1, 1]) addBox(4, 'm', wallCol, 0.0024, lowH, D * 0.92, sx * (W / 2 - 0.002), floorY + lowH / 2, 0, 0, 0, 0, 0.9)
      // 正门
      const doorW = Math.min(W * 0.36, 0.014), doorH = Math.min(lowH * 0.8, 0.018)
      addBox(4, 'm', '#241c15', doorW, doorH, 0.0026, 0, floorY + doorH / 2 + 0.001, D / 2 - 0.0008, 0, 0, 0, 1)
      addBox(4, 'm', accent, doorW + 0.004, 0.0020, 0.0032, 0, floorY + doorH + 0.002, D / 2 - 0.0006, 0, 0, 0, 0.9)
      for (const sx of [-1, 1]) addBox(4, 'm', accent, 0.0020, doorH + 0.002, 0.0030, sx * (doorW / 2 + 0.001), floorY + doorH / 2, D / 2 - 0.0004, 0, 0, 0, 0.86)
      // 上层栏杆
      const railH = colH * 0.32
      const ux = upper.W / 2, uz = upper.D / 2, uy = upper.floorY + 0.001
      railing(-ux, uz, -ux * 0.24, uz, uy, railH, woodDark, accent, 'wall2')
      railing(ux * 0.24, uz, ux, uz, uy, railH, woodDark, accent, 'wall2')
      railing(-ux, -uz, ux, -uz, uy, railH, woodDark, accent, 'wall2')
      railing(-ux, -uz, -ux, uz, uy, railH, woodDark, accent, 'wall2')
      railing(ux, -uz, ux, uz, uy, railH, woodDark, accent, 'wall2')
    } else {
      // 单层高台：四周石垛女儿墙与木栏
      const parH = colH * 0.34
      const y = floorY + 0.001
      const gx = Math.max(0.008, stairW / 2 + 0.002)
      railing(-W / 2, D / 2, -gx, D / 2, y, parH, woodDark, accent)
      railing(gx, D / 2, W / 2, D / 2, y, parH, woodDark, accent)
      railing(-W / 2, -D / 2, W / 2, -D / 2, y, parH, woodDark, accent)
      railing(-W / 2, -D / 2, -W / 2, D / 2, y, parH, woodDark, accent)
      railing(W / 2, -D / 2, W / 2, D / 2, y, parH, woodDark, accent)
      // 垛口
      const nC = bays * 2 + 1
      for (let i = 0; i < nC; i++) {
        const x = -W / 2 + (W * (i + 0.5)) / nC
        addBox(4, 'm', stoneCol, 0.0050, parH * 0.42, 0.0030, x, y + parH + parH * 0.16, D / 2, 0, 0, 0, 0.92)
      }
    }
    // 侧面木梯
    for (const sx of [-1, 1]) {
      addBar(4, 'm', woodDark, [sx * (W / 2 + 0.003), 0.001, -D * 0.28], [sx * (W / 2 + 0.003), floorY + 0.001, -D * 0.14], 0.0014, 0.0012, 0.86)
      for (let i = 1; i <= 4; i++) {
        const t = i / 5
        const y = 0.001 + (floorY) * t
        const z = -D * 0.28 + D * 0.14 * t
        addBox(4, 'm', woodDark, 0.0042, 0.0009, 0.0016, sx * (W / 2 + 0.003), y, z, 0, 0, 0, 0.82)
      }
    }
  }

  // ───────────────────────── 5/6/7 屋顶系统 ─────────────────────────
  function roofGable(tw, td, eave, rh, minor, over = 0.008) {
    const Wr = tw + over * 2, Dr = td + over * 2
    const hw = Wr / 2, hd = Dr / 2
    const peak = eave + rh
    const ang = Math.atan2(rh, hd)
    const slopeLen = Math.hypot(hd, rh)
    const my = (eave + peak) / 2
    const nR = clamp(Math.round(Wr / 0.009), 5, 11)
    for (const side of [-1, 1]) {
      addBox(5, 'm', tile[0], Wr, 0.0022, slopeLen + 0.001, 0, my, side * Dr / 4, side * ang, 0, 0, 0.94)
      for (let i = 0; i < nR; i++) {
        const x = -Wr * 0.44 + (Wr * 0.88 * i) / (nR - 1)
        addBox(5, 'm', tile[1 + (i % 2)], 0.0023, 0.0018, slopeLen * 0.95,
          x, my + 0.0016 * Math.cos(ang), side * (Dr / 4 + 0.0016 * Math.sin(ang)),
          side * ang, 0, 0, 0.96 - 0.08 * (i % 2))
      }
      for (const t of [0.30, 0.56, 0.80]) {
        addBox(5, 'm', tile[2], Wr * 0.985, 0.0017, 0.0022, 0,
          peak - rh * t + 0.0018, side * (hd * t + 0.0008), side * ang, 0, 0, 0.86)
      }
      // 檐口封檐板
      addBox(6, 'm', woodDark, Wr + 0.0012, 0.0032, 0.0030, 0, eave + 0.0005, side * (hd + 0.0005), 0, 0, 0, 0.86)
      // 山花板
      for (const sx of [-1, 1]) {
        const x = sx * (tw / 2 + 0.0006), th = 0.0020
        const zB = td / 2 + 0.0005, yB = eave - 0.001, yA = peak - 0.001
        const tris = []
        for (const xo of [-th / 2, th / 2]) {
          const A = [x + xo, yB, -zB], B = [x + xo, yB, zB], C = [x + xo, yA, 0]
          if (xo > 0) tris.push([A, C, B])
          else tris.push([A, B, C])
        }
        tris.push([[x - th / 2, yB, -zB], [x + th / 2, yB, -zB], [x + th / 2, yB, zB]])
        tris.push([[x - th / 2, yB, -zB], [x + th / 2, yB, zB], [x - th / 2, yB, zB]])
        addTris(5, 'm', wallCol, tris, 0.82)
        // oak 博风板与直坡檐口
        addBar(6, 'm', woodCol, [sx * (tw / 2 + 0.002), peak - 0.001, 0], [sx * (tw / 2 + 0.002), eave + 0.001, zB * 1.03], 0.0020, 0.0020, 0.88)
        addBar(6, 'm', woodCol, [sx * (tw / 2 + 0.002), peak - 0.001, 0], [sx * (tw / 2 + 0.002), eave + 0.001, -zB * 1.03], 0.0020, 0.0020, 0.88)
      }
    }
    // 板岩屋脊与铁质压条（长度不超出地块）
    const ridgeLen = Math.min(Wr + 0.005, 0.128)
    addCyl(6, 'm', tile[1], 0.0024, 0.0024, ridgeLen, 8, 0, peak + 0.0016, 0, 0, 0, PI / 2, 0.86)
    addBox(6, 'm', IRON, ridgeLen, 0.0014, 0.0042, 0, peak + 0.0008, 0, 0, 0, 0, 0.8)
    // 直坡檐角铁件（不使用飞檐翘角）
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addBox(6, 'm', IRON, 0.0024, 0.0020, 0.0024, sx * hw, eave + 0.0004, sz * hd, 0, 0, 0, 0.82)
    }
    if (!minor) {
      const nOrn = 2 + (hash % 3)
      for (let i = 0; i < nOrn; i++) {
        const x = nOrn === 1 ? 0 : -Wr * 0.34 + (Wr * 0.68 * i) / (nOrn - 1)
        addCyl(7, 'g', BRASS, 0.0012, 0.0015, 0.0018, 6, x, peak + 0.0032, 0, 0, 0, 0, 0.96)
        addCone(7, 'g', IRON_LIT, 0.0009, 0.0016, 5, x, peak + 0.0048, 0, 0, 0, 0, 0.92)
      }
      for (const sx of [-1, 1]) {
        addBox(7, 'g', BRASS, 0.0028, 0.0014, 0.0028, sx * Math.min(hw - 0.002, 0.060), peak + 0.0024, 0, 0, 0, 0, 0.96)
      }
    }
  }

  function roofHip(tw,td,eave,rh,minor,over=.009){
    sculptHip({tw,td,eave,rh,minor,over,tile,accent,woodDark,GOLD,GOLD_LIT,addTris,addBox,addBar,addSphere,addCyl,addCone})
  }
  function roofSpire(tw, td, eave, rh, minor, over = 0.011) {
    const halfX = Math.min(tw / 2 + over, 0.0625)
    const halfZ = Math.min(td / 2 + over, 0.0625)
    const peak = eave + rh
    const C = [
      [-halfX, eave, -halfZ], [halfX, eave, -halfZ],
      [halfX, eave, halfZ], [-halfX, eave, halfZ]
    ]
    const apex = [0, peak, 0]
    const faceTri = (p0, p1, p2, out) => {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2]
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const d = nx * out[0] + ny * out[1] + nz * out[2]
      return [d < 0 ? [p0, p2, p1] : [p0, p1, p2]]
    }
    // 四块直坡板岩面（按象限分开，保持原有四屋面分区依赖）
    addTris(5, 'm', tile[0], faceTri(C[3], C[2], apex, [0, 0, 1]), 0.94)
    addTris(5, 'm', tile[0], faceTri(C[0], C[1], apex, [0, 0, -1]), 0.88)
    addTris(5, 'm', tile[0], faceTri(C[1], C[2], apex, [1, 0, 0]), 0.92)
    addTris(5, 'm', tile[0], faceTri(C[0], C[3], apex, [-1, 0, 0]), 0.86)
    // 板岩横向搭接缝
    for (const t of [0.34, 0.62]) {
      const y = eave + rh * t
      const f = 1 - t
      const hx = halfX * f, hz = halfZ * f
      addBox(5, 'm', tile[1], hx * 2, 0.0014, 0.0012, 0, y, hz, 0, 0, 0, 0.92)
      addBox(5, 'm', tile[1], hx * 2, 0.0014, 0.0012, 0, y, -hz, 0, 0, 0, 0.92)
      addBox(5, 'm', tile[1], 0.0012, 0.0014, hz * 2, hx, y, 0, 0, 0, 0.92)
      addBox(5, 'm', tile[1], 0.0012, 0.0014, hz * 2, -hx, y, 0, 0, 0, 0.92)
    }
    // 直坡檐口木封边与四条板岩戗脊
    for (let i = 0; i < 4; i++) {
      const a = C[i], b = C[(i + 1) % 4]
      addBar(6, 'm', woodDark, [a[0], eave - 0.0002, a[2]], [b[0], eave - 0.0002, b[2]], 0.0022, 0.0022, 0.86)
      addBar(6, 'm', tile[1], [a[0], eave + 0.0004, a[2]], apex, 0.0020, 0.0018, 0.90)
    }
    if (!minor) {
      // 铁质尖顶与黄铜饰帽
      addCyl(7, 'g', IRON, 0.0028, 0.0036, 0.0020, 8, 0, peak + 0.0010, 0, 0, 0, 0, 0.94)
      addSphere(7, 'g', BRASS, 0.0023, 8, 5, 0, peak + 0.0034, 0, 1, 0.92, 1, 0.98)
      addCone(7, 'g', IRON_LIT, 0.0013, 0.0064, 6, 0, peak + 0.0082, 0, 0, 0, 0, 0.94)
    }
  }

  // 下层腰檐（两层建筑）
  if (upper) {
    roofMode = 'waist'
    inRoofFn = true
    const waistOver = over * 0.82
    const waistRh = clamp((D / 2 + waistOver) * tanPitch * 0.56, 0.006, 0.022)
    if (shape === 'gable') roofGable(W + 0.002, D + 0.002, eaveY1, waistRh, true, waistOver)
    else if (shape === 'hip') roofHip(W + 0.002, D + 0.002, eaveY1, waistRh, true, waistOver)
    else roofSpire(W * 0.72, D * 0.72, eaveY1, Math.max(0.012, roofH * 0.45), true, waistOver)
    inRoofFn = false
    roofMode = 'main'
  }
  // 主屋顶（4 块代表分区屋面）
  inRoofFn = true
  roofMode = 'main'
  if (shape === 'spire') roofSpire(mainW, mainD, mainEave, roofH, false, over)
  else if (shape === 'hip') roofHip(mainW, mainD, mainEave, roofH, false, over)
  else roofGable(mainW, mainD, mainEave, roofH, false, over)
  inRoofFn = false

  // ───────────────────────── 7 神纹金饰 · 灯盏 · 匾额 ─────────────────────────
  // 元素纹样（水/火/土/风/木）
  function elementMotif(cx, cy, cz, s, onFront) {
    const z = cz
    const box = (hex, w, h, x, y, rz = 0, shade = 1) =>
      addBox(7, 'm', hex, w * s, h * s, 0.0008 * s + 0.0004, cx + x * s, cy + y * s, z, 0, 0, rz, shade)
    const core = elemCol
    const lit = GOLD_LIT
    if (element === 'water') {
      for (let r = -1; r <= 1; r++) {
        for (let i = 0; i < 3; i++) {
          box(r === 0 ? core : lit, 0.0058, 0.0011, (i - 1) * 0.0046, r * 0.0026 + (i % 2 ? 0.0010 : -0.0010), 0.16 * (i % 2 ? 1 : -1), r === 0 ? 1.05 : 0.94)
        }
      }
    } else if (element === 'fire') {
      for (let i = -1; i <= 1; i++) {
        box(core, 0.0024, 0.0066, i * 0.0044, 0, i * 0.20, 1.0)
        box(lit, 0.0014, 0.0034, i * 0.0044 - 0.0008, 0.0038, i * 0.20 - 0.1, 0.96)
        box(lit, 0.0012, 0.0014, i * 0.0044, -0.0042, 0, 0.9)
      }
    } else if (element === 'earth') {
      for (let ring = 0; ring < 2; ring++) {
        const rw = 0.012 - ring * 0.0048, rh = 0.0072 - ring * 0.0030
        const col = ring === 0 ? core : lit
        box(col, rw, 0.0010, 0, rh / 2, 0, 1)
        box(col, rw, 0.0010, 0, -rh / 2, 0, 0.9)
        box(col, 0.0010, rh, -rw / 2, 0, 0, 0.95)
        box(col, 0.0010, rh, rw / 2, 0, 0, 0.95)
      }
      box(lit, 0.0022, 0.0022, 0, 0, PI / 4, 0.96)
    } else if (element === 'wind') {
      for (let i = 0; i < 3; i++) {
        box(i === 1 ? core : lit, 0.0074, 0.0010, 0, (i - 1) * 0.0032, 0.30, 0.98)
        box(i === 1 ? lit : core, 0.0040, 0.0010, 0.0022, (i - 1) * 0.0032 + 0.0012, -0.46, 0.9)
      }
    } else {
      box(core, 0.0014, 0.0090, 0, 0, 0, 0.96)
      for (let i = -1; i <= 1; i++) {
        box(lit, 0.0052, 0.0010, 0.0022, i * 0.0028, 0.62, 0.94)
        box(lit, 0.0052, 0.0010, -0.0022, i * 0.0028, -0.62, 0.94)
      }
      addSphere(7, 'g', GOLD, 0.0013 * s / 0.02, 5, 4, cx, cy + 0.0044 * s, z + 0.0004, 1, 1, 0.6, 0.95)
    }
    if (!onFront) addBox(7, 'm', elemCol, 0.0005, 0.0005, 0.0005, cx, cy, z, 0, 0, 0, 1)
  }

  // 黄铜盾（名称哈希决定铆钉明暗）
  function plaque(x, y, z, w, h) {
    const zf = z + 0.0003
    // 深色铁质底衬
    addBox(7, 'm', IRON, w * 0.96, h * 0.96, 0.0010, x, y, z, 0, 0, 0, 0.88)
    // 上宽下窄的黄铜盾面
    addBox(7, 'g', BRASS, w, h * 0.42, 0.0013, x, y + h * 0.24, zf, 0, 0, 0, 0.98)
    addBox(7, 'g', BRASS, w * 0.78, h * 0.32, 0.0013, x, y - h * 0.10, zf, 0, 0, 0, 0.95)
    addBox(7, 'g', BRASS, w * 0.40, h * 0.22, 0.0013, x, y - h * 0.36, zf, 0, 0, 0, 0.90)
    // 铁质盾缘与侧边加固条
    addBox(7, 'g', IRON_LIT, w + 0.0010, 0.0009, 0.0011, x, y + h * 0.48, zf + 0.0002, 0, 0, 0, 0.9)
    addBox(7, 'g', IRON_LIT, 0.0009, h * 0.86, 0.0011, x - w * 0.47, y + h * 0.04, zf + 0.0002, 0, 0, 0, 0.9)
    addBox(7, 'g', IRON_LIT, 0.0009, h * 0.86, 0.0011, x + w * 0.47, y + h * 0.04, zf + 0.0002, 0, 0, 0, 0.9)
    // 中央黄铜盾凸与按名称哈希分布的铆钉
    addCyl(7, 'g', IRON, w * 0.16, w * 0.18, 0.0010, 8, x, y + h * 0.02, zf + 0.0008, PI / 2, 0, 0, 0.86)
    addSphere(7, 'g', BRASS_LIT, w * 0.12, 6, 4, x, y + h * 0.02, zf + 0.0013, 1, 1, 0.45, 0.98)
    const bits = 8 + (hash % 8)
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 ? 1 : -1, sy = i < 2 ? 1 : -1
      const col = ((bits >> (i % 10)) & 1) ? BRASS_LIT : IRON_LIT
      addSphere(7, 'g', col, w * 0.05, 5, 4, x + sx * w * 0.34, y + h * (sy > 0 ? 0.34 : -0.20), zf + 0.0010, 1, 1, 0.5, 0.96)
    }
  }

  // 铁框暖光提灯
  function lantern(x, y, z, s = 1) {
    // 铁质吊杆与顶盖
    addCyl(7, 'g', IRON, 0.0006 * s, 0.0006 * s, 0.0046 * s, 6, x, y + 0.0023 * s, z, 0, 0, 0, 0.9)
    addCyl(7, 'g', IRON, 0.0030 * s, 0.0024 * s, 0.0010 * s, 6, x, y + 0.0002 * s, z, 0, 0, 0, 0.96)
    addCone(7, 'g', IRON_LIT, 0.0016 * s, 0.0016 * s, 5, x, y + 0.0014 * s, z, 0, 0, 0, 0.9)
    // 暖色玻璃灯罩
    addSphere(7, 'l', '#ffd49a', 0.0027 * s, 8, 6, x, y - 0.0032 * s, z, 1, 1.28, 1, 1)
    // 四根铁框立条与底环
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2 + PI / 4
      const bx = x + Math.cos(a) * 0.0029 * s, bz = z + Math.sin(a) * 0.0029 * s
      addBar(7, 'g', IRON, [bx, y - 0.0004 * s, bz], [bx, y - 0.0064 * s, bz], 0.00042 * s, 0.00042 * s, 0.92)
    }
    addCyl(7, 'g', IRON, 0.0021 * s, 0.0026 * s, 0.0010 * s, 6, x, y - 0.0069 * s, z, 0, 0, 0, 0.94)
    addCone(7, 'g', IRON_LIT, 0.0006 * s, 0.0018 * s, 5, x, y - 0.0083 * s, z, 0, 0, 0, 0.9)
  }

  // 通用金饰：檐下金饰、神纹、灯盏
  const frontZ = D / 2
  const principalEave = eaveY1
  // 台基正面元素纹
  elementMotif(0, baseTop * 0.52, baseD / 2 + 0.0016, 1.35, true)
  // 匾额置于正门上方
  const plqW = Math.min(0.026, W * 0.48), plqH = 0.0082
  plaque(0, principalEave - 0.0072, frontZ + 0.0040, plqW, plqH)

  // 檐下金饰小斗与联珠
  const nStud = 4 + (hash % 4)
  for (let i = 0; i < nStud; i++) {
    const x = -W * 0.42 + (W * 0.84 * i) / Math.max(1, nStud - 1)
    addSphere(7, 'g', GOLD, 0.0011, 5, 4, x, principalEave - 0.0016, frontZ + 0.0028, 1, 1, 1, 0.96)
  }
  // 正门金钉 / 门环
  if (type === 'granary') {
    for (const sx of [-1, 1]) addSphere(7, 'g', GOLD, 0.0014, 5, 4, sx * 0.0032, floorY + 0.008, frontZ + 0.0020, 1, 1, 0.7, 0.96)
  } else if (type === 'temple') {
    // 殿内金神像与灯盏
    const altarZ = -D * 0.18
    const ay = floorY + 0.0065
    addBox(7, 'g', GOLD, 0.0090, 0.0022, 0.0070, 0, ay + 0.0011, altarZ, 0, 0, 0, 0.9)
    addCyl(7, 'g', GOLD, 0.0030, 0.0042, 0.0072, 8, 0, ay + 0.0058, altarZ, 0, 0, 0, 0.96)
    addSphere(7, 'g', GOLD_LIT, 0.0028, 8, 5, 0, ay + 0.0112, altarZ, 1, 1, 1, 0.98)
    addCone(7, 'g', GOLD, 0.0018, 0.0034, 6, 0, ay + 0.0148, altarZ, 0, 0, 0, 0.94)
    addSphere(7, 'l', elemGlow, 0.0014, 6, 4, 0, ay + 0.0170, altarZ, 1, 1, 1, 1)
    for (const sx of [-1, 1]) {
      addCyl(7, 'g', GOLD, 0.0014, 0.0020, 0.0030, 6, sx * W * 0.13, ay + 0.0015, altarZ + 0.002, 0, 0, 0, 0.94)
      addSphere(7, 'l', elemGlow, 0.0017, 6, 4, sx * W * 0.13, ay + 0.0042, altarZ + 0.002, 1, 1.35, 1, 1)
    }
  } else {
    // watchtower 烽燧铜火盆
    addCyl(7, 'g', GOLD, 0.0038, 0.0030, 0.0040, 8, W * 0.40, baseTop + 0.002, -D * 0.22, 0, 0, 0, 0.9)
    addSphere(7, 'l', elemGlow, 0.0030, 6, 4, W * 0.40, baseTop + 0.0050, -D * 0.22, 1, 1.3, 1, 1)
  }
  // 檐下铁框提灯
  const lampXs = [-W * 0.34, W * 0.34]
  if (type === 'temple') lampXs.push(0)
  for (const lx of lampXs) {
    const lz = frontZ + 0.010
    addBar(7, 'g', IRON, [lx, principalEave - 0.0006, frontZ + 0.001], [lx, principalEave - 0.0002, lz], 0.0008, 0.0008, 0.92)
    lantern(lx, principalEave - 0.0035, lz, 1)
  }
  if (type === 'watchtower' && levels === 2) {
    lantern(-upper.W * 0.32, upper.eaveY - 0.0035, upper.D / 2 + 0.008, 0.8)
    lantern(upper.W * 0.32, upper.eaveY - 0.0035, upper.D / 2 + 0.008, 0.8)
  }
  // 庭院铁框灯柱
  if (courtyard) {
    const hcw = baseW / 2 + 0.004, hcd = baseD / 2 + 0.006
    for (const sx of [-1, 1]) {
      addBox(7, 'm', IRON, 0.0048, 0.0016, 0.0048, sx * hcw, 0.0010, hcd, 0, 0, 0, 0.88)
      addBox(7, 'm', IRON_LIT, 0.0022, 0.0050, 0.0022, sx * hcw, 0.0040, hcd, 0, 0, 0, 0.94)
      addBox(7, 'm', IRON, 0.0048, 0.0013, 0.0048, sx * hcw, 0.0072, hcd, 0, 0, 0, 0.9)
      addSphere(7, 'l', '#ffd49a', 0.0017, 6, 4, sx * hcw, 0.0062, hcd, 1, 1.2, 1, 1)
      for (const ox of [-1, 1]) addBox(7, 'g', IRON, 0.0005, 0.0024, 0.0005, sx * hcw + ox * 0.0017, 0.0062, hcd, 0, 0, 0, 0.9)
    }
  }
  // 山面/侧面神纹（脊下）
  if (shape !== 'spire') {
    // 侧面纹样：朝向 ±X 的薄片
    const ex = W / 2 + 0.0022
    const ey = principalEave - 0.0076
    addBox(7, 'm', elemCol, 0.0009, 0.0046, 0.0080, ex, ey, 0, 0, 0, 0, 0.94)
    addBox(7, 'g', GOLD_LIT, 0.0010, 0.0012, 0.0034, ex + 0.0002, ey, 0, 0, 0, 0, 0.96)
    addBox(7, 'm', elemCol, 0.0009, 0.0046, 0.0080, -ex, ey, 0, 0, 0, 0, 0.94)
    addBox(7, 'g', GOLD_LIT, 0.0010, 0.0012, 0.0034, -ex - 0.0002, ey, 0, 0, 0, 0.96)
  }

  // ───────────────────────── 构件原材 / 精材几何（逐件施工） ─────────────────────────
  function makeLogGeometry(len = 0.013, r = 0.0023) {
    const parts = []
    const push = (geo, hex, shade = 1) => { parts.push(paint(geo, hex, shade)) }
    push(place(new CylinderGeometry(r, r, len, 8, 1, true), 0, 0, 0, PI / 2), woodDark, 0.92)
    for (const sz of [-1, 1]) {
      const z = sz * (len / 2 + 0.0001)
      const circle = (rad, hex, off) => {
        const g = new CircleGeometry(rad, 8)
        place(g, 0, 0, z + sz * off, 0, sz > 0 ? 0 : PI, 0)
        push(g, hex, 1)
      }
      circle(r * 0.98, '#b99562', 0)
      circle(r * 0.68, '#987445', 0.00012)
      circle(r * 0.36, '#6e4f30', 0.00024)
    }
    for (const zz of [-len * 0.27, len * 0.27]) {
      const rope = new CylinderGeometry(r + 0.0005, r + 0.0005, 0.0014, 8, 1)
      place(rope, 0, 0, zz, PI / 2)
      push(rope, ROPE, 0.96)
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    if (merged) merged.translate(0, r, 0)
    return merged
  }

  function makeFoundationUnit() {
    const parts = []
    const add = (w, h, d, y, hex, shade = 1) => { const g = new BoxGeometry(w, h, d); place(g, 0, y, 0); parts.push(paint(g, hex, shade)) }
    add(1, 0.55, 1, -0.225, stoneDark, 0.92)
    add(0.92, 0.30, 0.92, 0.10, stoneCol, 0.99)
    add(1.06, 0.15, 1.06, 0.425, stoneLit, 0.97)
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    return merged
  }
  function makePostUnit() {
    const parts = []
    const body = new CylinderGeometry(0.0017, 0.0021, 1, 8, 1)
    parts.push(paint(body, woodCol, 0.94))
    for (const [yy, hex, rad] of [[0.46, accent, 0.00235], [-0.42, woodDark, 0.00235]]) {
      const g = new CylinderGeometry(rad, rad, 0.055, 8, 1)
      place(g, 0, yy, 0)
      parts.push(paint(g, hex, 0.96))
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    return merged
  }
  function makeBeamUnit() {
    const parts = []
    const g = new BoxGeometry(1, 1, 0.84)
    parts.push(paint(g, woodCol, 0.93))
    for (const sz of [-1, 1]) {
      const cap = new BoxGeometry(1.10, 1.10, 0.08)
      place(cap, 0, 0, sz * 0.46)
      parts.push(paint(cap, accent, 0.94))
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    return merged
  }
  function makeRoofPieceGeo() {
    const parts = []
    const base = new BoxGeometry(1, 0.18, 1)
    parts.push(paint(base, tile[0], 0.96))
    for (let i = -1; i <= 1; i++) {
      const rib = new BoxGeometry(0.22, 0.26, 0.94)
      place(rib, i * 0.30, 0.14, 0)
      parts.push(paint(rib, tile[1 + ((i + 1) % 2)], 0.98))
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    return merged
  }
  function makeFinishGeo() {
    const parts = []
    const base = new CylinderGeometry(0.0032, 0.0042, 0.0018, 8); place(base, 0, -0.003, 0); parts.push(paint(base, GOLD, 0.95))
    const body = new SphereGeometry(0.0030, 8, 6); place(body, 0, 0.0005, 0, 0, 0, 0, 1, 1.1, 1); parts.push(paint(body, GOLD_LIT, 0.98))
    const cone = new CylinderGeometry(0.0002, 0.0018, 0.0045, 6); place(cone, 0, 0.0048, 0); parts.push(paint(cone, GOLD, 0.96))
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    return merged
  }
  function makeStoneRawGeo() {
    const parts = []
    const g1 = new BoxGeometry(0.0064, 0.0036, 0.0052); place(g1, 0, 0, 0); parts.push(paint(g1, stoneDark, 0.9))
    const g2 = new BoxGeometry(0.0050, 0.0020, 0.0040); place(g2, 0.0005, 0.0026, 0.0004); parts.push(paint(g2, stoneCol, 0.98))
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    if (merged) merged.translate(0, 0.0018, 0)
    return merged
  }
  function makeTileRawGeo() {
    const parts = []
    for (let i = 0; i < 3; i++) {
      const g = new BoxGeometry(0.0060 - i * 0.0004, 0.0012, 0.0044 - i * 0.0003)
      place(g, i * 0.0004, -0.0012 + i * 0.00115, i * 0.0003)
      parts.push(paint(g, tile[i % 3], 0.96))
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    if (merged) merged.translate(0, 0.0019, 0)
    return merged
  }
  function makeCrateRawGeo() {
    const parts = []
    const b = new BoxGeometry(0.0054, 0.0042, 0.0054); parts.push(paint(b, woodDark, 0.94))
    for (const yy of [-0.0011, 0.0011]) {
      const band = new BoxGeometry(0.0058, 0.0006, 0.0058); place(band, 0, yy, 0); parts.push(paint(band, accent, 0.95))
    }
    const merged = mergeGeometries(parts, false)
    parts.forEach(p => p.dispose())
    if (merged) merged.translate(0, 0.0021, 0)
    return merged
  }

  const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
  const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t) }
  const _pos = new Vector3(), _sc = new Vector3(), _qq = new Quaternion(), _mm = new Matrix4()
  const _tp = new Vector3(), _tq = new Quaternion(), _ts = new Vector3()
  const _eu = new Euler()
  const Y_AXIS = new Vector3(0, 1, 0), Z_AXIS = new Vector3(0, 0, 1)
  const ZERO_M = new Matrix4().makeScale(0, 0, 0)

  function targetMatrix(part, out) {
    const cx = Number.isFinite(part.x) ? part.x : 0
    const cy = Number.isFinite(part.y) ? part.y : 0
    const cz = Number.isFinite(part.z) ? part.z : 0
    const f = Array.isArray(part.from) && part.from.length >= 3 ? part.from : null
    const t = Array.isArray(part.to) && part.to.length >= 3 ? part.to : null
    const kind = part.kind
    if (kind === 'post' || kind === 'beam') {
      if (f && t) {
        _pos.set(t[0] - f[0], t[1] - f[1], t[2] - f[2])
        const len = _pos.length() || 0.001
        _pos.multiplyScalar(1 / len)
        if (kind === 'post') { _qq.setFromUnitVectors(Y_AXIS, _pos); _sc.set(1, len, 1) }
        else { _qq.setFromUnitVectors(Z_AXIS, _pos); _sc.set(0.0024, 0.0022, len) }
        out.compose(_tp.set(cx, cy, cz), _qq, _sc)
        return out
      }
      _qq.identity()
      if (kind === 'post') _sc.set(1, Math.max(riseRaw, 0.01), 1)
      else _sc.set(0.0024, 0.0022, 0.018)
      out.compose(_tp.set(cx, cy, cz), _qq, _sc)
      return out
    }
    if (kind === 'foundation') {
      let h = 0.006
      if (f && t && Math.abs(t[1] - f[1]) > 1e-5) h = Math.abs(t[1] - f[1])
      const foot = clamp(Math.min(W, D) * 0.10, 0.0056, 0.0076)
      _qq.identity()
      _sc.set(foot, Math.max(h, 0.002), clamp(foot * 0.92, 0.005, 0.008))
      out.compose(_tp.set(cx, cy, cz), _qq, _sc)
      return out
    }
    if (kind === 'roof') {
      let yaw = 0
      if (f && t) {
        const dx = t[0] - f[0], dz = t[2] - f[2]
        if (Math.hypot(dx, dz) > 1e-4) yaw = Math.atan2(dx, dz)
      }
      _qq.setFromEuler(_eu.set(0, yaw, 0))
      _sc.set(0.016, 0.004, 0.018)
      out.compose(_tp.set(cx, cy, cz), _qq, _sc)
      return out
    }
    _qq.identity()
    if (kind === 'finish') _sc.set(1, 1, 1)
    else _sc.set(1, 1, 1)
    out.compose(_tp.set(cx, cy, cz), _qq, _sc)
    return out
  }

  function fallbackStock(part, i) {
    const side = (i % 2 === 0) ? 1 : -1
    const row = Math.floor(i / 2)
    return [
      side * (baseW / 2 + 0.011 + (row % 3) * 0.004),
      0.004 + (row % 2) * 0.003,
      -baseD / 2 + 0.008 + ((row * 7) % 9) * 0.0045
    ]
  }
  function stockOf(part, i) {
    if (part && Array.isArray(part.stock) && part.stock.length >= 3 &&
        part.stock.every(v => typeof v === 'number' && Number.isFinite(v))) return part.stock
    return fallbackStock(part, i)
  }

  // ───────────────────────── 脚手架 ─────────────────────────
  const scaffoldParts = []
  {
    const push = (geo, hex, shade = 1) => { if (geo) scaffoldParts.push(paint(geo, hex, shade)) }
    const bamboo = '#a08d56', lash = '#6e5a36'
    const hw = W / 2 + 0.007, hd = D / 2 + 0.007
    const topY = (upper ? upper.eaveY : eaveY1) + 0.006
    const posts = [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, hd], [0, -hd]]
    for (const [x, z] of posts) {
      push(place(new CylinderGeometry(0.0012, 0.0015, topY, 6, 1), x, topY / 2, z), bamboo, 0.92)
    }
    const levelsY = [topY * 0.35, topY * 0.68, topY * 0.96]
    for (const y of levelsY) {
      const a = [-hw, y, -hd], b = [hw, y, -hd], c = [hw, y, hd], d = [-hw, y, hd]
      for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) {
        push(barGeometry(p, q, 0.0014, 0.0014), bamboo, 0.86)
      }
    }
    for (const sz of [-1, 1]) {
      push(barGeometry([-hw, 0.002, sz * hd], [hw, topY * 0.92, sz * hd], 0.0012, 0.0012), bamboo, 0.82)
      push(barGeometry([hw, 0.002, sz * hd], [-hw, topY * 0.92, sz * hd], 0.0012, 0.0012), bamboo, 0.84)
    }
    for (const sx of [-1, 1]) {
      push(barGeometry([sx * hw, 0.002, -hd], [sx * hw, topY * 0.92, hd], 0.0012, 0.0012), bamboo, 0.82)
    }
    // 绑扎节点
    for (const [x, z] of posts) for (const y of levelsY) {
      push(place(new BoxGeometry(0.0034, 0.0018, 0.0034), x, y, z), lash, 0.95)
    }
    // 跳板
    push(place(new BoxGeometry(W + 0.012, 0.0012, 0.0060), 0, topY * 0.68, hd + 0.0005), '#8a7248', 0.9)
  }

  // 建模、堆放与施工共用同一局部坐标系。
  const detail={bp,W,D,eaveY1,floorY,upper,baseW,baseD,stairW,stoneDark,stoneCol,stoneLit,woodDark,woodCol,accent,elemCol,elemGlow,post1Parts,post2Parts,addBox,addBar,addSphere,addCyl,addTris}
  if(type==='temple'){addCarving(detail); addCourt(detail)}
  const yaw = 0

  // ───────────────────────── 组装并返回更新函数 ─────────────────────────
  const group = new Group()
  if(bp.scale)group.scale.setScalar(bp.scale)
  group.name = 'buildingArt'
  group.rotation.y = yaw
  root.add(group)

  const matteMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.03 })
  const metalMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.76 })
  const glowMat = new MeshStandardMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.08,
    emissive: new Color(elemGlow), emissiveIntensity: 1.05
  })

  // 腰檐瓦面并入同组控制；主屋顶按 4 个屋面构件中心划分 4 个分区
  for (const k of ['m', 'g', 'l']) {
    const base = bucketOf('waistRoof')
    for (const key of ['waistRoofTrim', 'waistRoofGold']) {
      const b = buckets.get(key)
      if (!b) continue
      base[k].push(...b[k])
      b[k].length = 0
    }
  }
  const roofCenters = roofParts.length
    ? roofParts.map(pt => [Number.isFinite(pt.x) ? pt.x : 0, Number.isFinite(pt.z) ? pt.z : 0])
    : [[-W / 4, -D / 4], [W / 4, -D / 4], [-W / 4, D / 4], [W / 4, D / 4]]
  const roofZoneLists = roofCenters.map(() => ({ m: [], g: [], l: [] }))
  for (const prim of roofTilePrims) {
    prim.geo.computeBoundingBox()
    const bb = prim.geo.boundingBox
    const cx = (bb.min.x + bb.max.x) * 0.5, cz = (bb.min.z + bb.max.z) * 0.5
    let best = 0, bd = Infinity
    for (let i = 0; i < roofCenters.length; i++) {
      const dx = cx - roofCenters[i][0], dz = cz - roofCenters[i][1]
      const d = dx * dx + dz * dz
      if (d < bd) { bd = d; best = i }
    }
    roofZoneLists[best][prim.kind].push(prim.geo)
  }

  function appendPartGeoms(list) {
    for (const pt of baseParts) {
      if (!pt) continue
      let geo = null
      if (pt.kind === 'foundation') geo = makeFoundationUnit()
      else if (pt.kind === 'post') geo = makePostUnit()
      else if (pt.kind === 'beam') geo = makeBeamUnit()
      else continue
      targetMatrix(pt, _mm)
      geo.applyMatrix4(_mm)
      list.push(geo)
    }
  }

  if (ghost) {
    const all = []
    for (const [, b] of buckets) for (const k of ['m', 'g', 'l']) for (const g of b[k]) all.push(g)
    for (const z of roofZoneLists) for (const k of ['m', 'g', 'l']) for (const g of z[k]) all.push(g)
    appendPartGeoms(all)
    const merged = all.length ? mergeGeometries(all, false) : null
    all.forEach(g => g.dispose())
    scaffoldParts.forEach(g => g.dispose())
    const fillMat = new MeshStandardMaterial({
      vertexColors:true,color:'#b0fff6',emissive:'#06383b',roughness:.65,transparent:true,opacity:.93,
      depthWrite: true
    })
    const lineMat = new MeshBasicMaterial({
      color: '#6fd0c4', transparent: true, opacity: 0.08,
      depthWrite: false, wireframe: true
    })
    if (merged) {
      merged.computeBoundingSphere()
      const fill = new Mesh(merged, fillMat)
      fill.name = 'ghostFill'
      fill.renderOrder = 3
      fill.castShadow = false
      fill.receiveShadow = false
      const lines = new Mesh(merged, lineMat)
      lines.name = 'ghostLines'
      lines.renderOrder = 4
      lines.castShadow = false
      lines.receiveShadow = false
      group.add(fill, lines)
    }
    const updateGhost = (project, time = 0) => {
      const t = Number.isFinite(time) ? time : 0
      lineMat.opacity = 0.055 + 0.025 * Math.sin(t * 1.3)
    }
    updateGhost(pr, 0)
    return updateGhost
  }

  function buildMesh(list, material) {
    if (!list.length) return null
    const merged = mergeGeometries(list, false)
    list.forEach(g => g.dispose())
    if (!merged) return null
    const m = new Mesh(merged, material)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }

  function makeGroupFromBucket(b, name) {
    const g = new Group()
    g.name = name
    for (const [k, mat] of [['m', matteMat], ['g', metalMat], ['l', glowMat]]) {
      if (!b[k] || !b[k].length) continue
      const mesh = buildMesh(b[k], mat)
      if (mesh) g.add(mesh)
    }
    g.visible = false
    group.add(g)
    return g
  }
  const groups = {}
  for (const [key, b] of buckets) {
    if (!b.m.length && !b.g.length && !b.l.length) continue
    groups[String(key)] = makeGroupFromBucket(b, 'build_' + key)
  }
  const roofZoneGroups = roofZoneLists.map((z, i) => makeGroupFromBucket(z, 'roofZone' + i))

  let scaffoldMesh = null
  if (scaffoldParts.length) {
    scaffoldMesh = buildMesh(scaffoldParts, matteMat)
    if (scaffoldMesh) { scaffoldMesh.name = 'scaffold'; group.add(scaffoldMesh) }
  }

  const cats = {
    foundation: { indices: [], rawGeo: makeStoneRawGeo(), refGeo: makeFoundationUnit(), rawMat: matteMat, refMat: matteMat },
    post: { indices: [], rawGeo: makeLogGeometry(), refGeo: makePostUnit(), rawMat: matteMat, refMat: matteMat },
    beam: { indices: [], rawGeo: makeLogGeometry(), refGeo: makeBeamUnit(), rawMat: matteMat, refMat: matteMat },
    roof: { indices: [], rawGeo: makeTileRawGeo(), refGeo: makeRoofPieceGeo(), rawMat: matteMat, refMat: matteMat },
    finish: { indices: [], rawGeo: makeCrateRawGeo(), refGeo: makeFinishGeo(), rawMat: matteMat, refMat: metalMat }
  }
  const partSlots = new Array(baseParts.length).fill(null)
  for (let i = 0; i < baseParts.length; i++) {
    const pt = baseParts[i]
    if (!pt) continue
    const c = cats[pt.kind]
    if (!c) continue
    const slot = c.indices.length
    c.indices.push(i)
    partSlots[i] = { c: pt.kind, slot }
  }
  for (const name of Object.keys(cats)) {
    const c = cats[name]
    if (!c.indices.length) continue
    const cap = c.indices.length
    c.raw = new InstancedMesh(c.rawGeo, c.rawMat, cap)
    c.ref = new InstancedMesh(c.refGeo, c.refMat, cap)
    for (const m of [c.raw, c.ref]) {
      m.castShadow = true
      m.receiveShadow = true
      m.frustumCulled = false
      m.count = cap
    }
    for (let s = 0; s < cap; s++) { c.raw.setMatrixAt(s, ZERO_M); c.ref.setMatrixAt(s, ZERO_M) }
    c.raw.instanceMatrix.needsUpdate = true
    c.ref.instanceMatrix.needsUpdate = true
    c.raw.name = 'partRaw_' + name
    c.ref.name = 'partRef_' + name
    group.add(c.raw, c.ref)
  }

  const baseIndex = new Map()
  baseParts.forEach((pt, i) => baseIndex.set(pt, i))
  const _m2 = new Matrix4(), _qp = new Vector3()

  function rawMatrixAt(c, slot, pos, i, sc) {
    const yaw = ((i * 37) % 9 - 4) * 0.06
    _qq.setFromEuler(_eu.set(0, yaw, 0))
    _m2.compose(_qp.set(pos[0], pos[1], pos[2]), _qq, _ts.set(sc, sc, sc))
    c.raw.setMatrixAt(slot, _m2)
  }
  function refinedAt(c, slot, targetM, pos, sc) {
    targetM.decompose(_tp, _tq, _ts)
    _ts.multiplyScalar(sc)
    _m2.compose(_qp.set(pos[0], pos[1], pos[2]), _tq, _ts)
    c.ref.setMatrixAt(slot, _m2)
  }
  function resolveState(rp, index, p, done) {
    if (rp && typeof rp.status === 'string' &&
        (rp.status === 'waiting' || rp.status === 'carrying' || rp.status === 'stocked' || rp.status === 'placing' || rp.status === 'installed')) {
      const lift = rp.status === 'installed' ? 1 : rp.status === 'placing' ? clamp01(rp.lift) : 0
      return { status: rp.status, lift }
    }
    if (done) return { status: 'installed', lift: 1 }
    const n = baseParts.length || 1
    const f = p * n
    if (index + 1 <= Math.floor(f + 1e-9)) return { status: 'installed', lift: 1 }
    if (index < f) return { status: 'placing', lift: clamp01(f - index) }
    return { status: 'waiting', lift: 0 }
  }
  const stateDone = st => st.status === 'installed' || (st.status === 'placing' && st.lift >= 0.72)
  const subsetDone = (list, states) => list.length === 0 ? true : list.every(pt => {
    const idx = baseIndex.get(pt)
    if (idx === undefined || !states[idx]) return true
    return stateDone(states[idx])
  })
  const KNOWN_KEYS = new Set(['0', 'dg1', 'dg2', '4', 'wall2', 'floor2', 'waistRoof', 'roofTrim', 'roofGold', '7'])

  function update(project, time = 0) {
    const proj = project || pr || {}
    const rawP = Number.isFinite(proj.progress) ? proj.progress : (Number.isFinite(pr && pr.progress) ? pr.progress : 0)
    const p = clamp(rawP, 0, 1)
    const done = !!proj.completed || p >= 0.999
    const rps = Array.isArray(proj.parts) && proj.parts.length ? proj.parts : null
    const states = new Array(baseParts.length)
    for (let i = 0; i < baseParts.length; i++) {
      const rp = rps ? (rps[i] || baseParts[i]) : null
      states[i] = resolveState(rp, i, p, done)
    }
    const fDone = subsetDone(foundationParts, states)
    const p1Done = subsetDone(post1Parts, states)
    const p2Done = subsetDone(post2Parts, states)
    const b1Done = subsetDone(beam1Parts, states)
    const b2Done = subsetDone(beam2Parts, states)
    const roofDone = subsetDone(roofParts, states)
    const finishDone = subsetDone(finishParts, states)

    if (groups['0']) groups['0'].visible = done || fDone
    if (groups['dg1']) groups['dg1'].visible = done || (p1Done && b1Done)
    if (groups['4']) groups['4'].visible = done || (p1Done && b1Done)
    if (groups['floor2']) groups['floor2'].visible = done || (!!upper && p1Done && b1Done)
    if (groups['dg2']) groups['dg2'].visible = done || (!!upper && p2Done && b2Done)
    if (groups['wall2']) groups['wall2'].visible = done || (!!upper && p2Done && b2Done)
    if (groups['waistRoof']) groups['waistRoof'].visible = done || (!!upper && p1Done && b1Done)
    if (groups['roofTrim']) groups['roofTrim'].visible = done || roofDone
    if (groups['roofGold']) groups['roofGold'].visible = done || roofDone
    if (groups['7']) groups['7'].visible = done || finishDone
    for (const key of Object.keys(groups)) if (!KNOWN_KEYS.has(key)) groups[key].visible = done || p >= 0.96
    for (let i = 0; i < roofZoneGroups.length; i++) {
      if (roofParts.length === 0) roofZoneGroups[i].visible = done
      else {
        const pt = roofParts[Math.min(i, roofParts.length - 1)]
        const idx = baseIndex.get(pt)
        roofZoneGroups[i].visible = done || (idx !== undefined && stateDone(states[idx]))
      }
    }
    if (scaffoldMesh) scaffoldMesh.visible = !done && p > 0.015 && p < 0.985

    for (const cname of Object.keys(cats)) {
      const c = cats[cname]
      if (!c.raw) continue
      for (let s = 0; s < c.indices.length; s++) {
        const i = c.indices[s]
        const st = states[i]
        const pt = baseParts[i]
        if (!pt) continue
        const rp = rps ? (rps[i] || pt) : pt
        c.raw.setMatrixAt(s, ZERO_M)
        c.ref.setMatrixAt(s, ZERO_M)
        if (st.status === 'waiting' || st.status === 'carrying') continue
        if (st.status === 'installed') {
          targetMatrix(pt, _mm)
          c.ref.setMatrixAt(s, _mm)
          continue
        }
        const stock = rp.rigStart ? rp.rigStart.map(x=>x/(bp.scale||1)) : stockOf(rp, i)
        const tx = Number.isFinite(pt.x) ? pt.x : 0
        const ty = Number.isFinite(pt.y) ? pt.y : 0
        const tz = Number.isFinite(pt.z) ? pt.z : 0
        if (st.status === 'stocked') {
          if(rp.atStock===undefined)rawMatrixAt(c, s, stock, i, 1)
        } else if (st.status === 'placing') {
          const lift = rp.rigStart?clamp01(st.lift/.82):st.lift
          const ss = lift * lift * (3 - 2 * lift)
          const ax = stock[0] + (tx - stock[0]) * ss
          const ay = stock[1] + (ty - stock[1]) * ss + Math.sin(PI * ss) * (rp.rigStart?.012/(bp.scale||1):.0035)
          const az = stock[2] + (tz - stock[2]) * ss
          const rawSc = 1 - smooth(0.18, 0.55, lift)
          const refSc = smooth(0.32, 0.82, lift)
          if (rawSc > 0.002) rawMatrixAt(c, s, [ax, ay, az], i, rawSc)
          if (refSc > 0.002) {
            targetMatrix(pt, _mm)
            refinedAt(c, s, _mm, [ax, ay, az], refSc)
          }
        }
      }
      c.raw.instanceMatrix.needsUpdate = true
      c.ref.instanceMatrix.needsUpdate = true
    }
    const t = Number.isFinite(time) ? time : 0
    glowMat.emissiveIntensity = 0.88 + 0.38 * (0.5 + 0.5 * Math.sin(t * 2.2 + 0.6))
  }

  update(pr, 0)
  return update
}
