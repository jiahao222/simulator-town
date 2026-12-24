// 潮生纪 · 工地美术（yardRig）：古代木质三脚吊杆、麻绳绞轮、配重、绑扎脚手与作业平台。
// 纯 Three 模块：不依赖 DOM/Canvas/外部资源；静态几何按材质合批，实例化动态件按需更新。
import {
  Color, Vector3, Quaternion, Matrix4, Euler, Group, Mesh, InstancedMesh,
  BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, PlaneGeometry,
  BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, DoubleSide,
  DynamicDrawUsage
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const isNum = v => typeof v === 'number' && Number.isFinite(v) && v > 0

const UP = new Vector3(0, 1, 0)
const FWD_Z = new Vector3(0, 0, 1)
const ZERO_M = new Matrix4().makeScale(0, 0, 0)

const WOOD_DARK = '#3a2415'
const WOOD = '#5d3b20'
const WOOD_MID = '#744a28'
const WOOD_LIGHT = '#93653a'
const WOOD_END = '#a97b4e'
const BAMBOO_DARK = '#77562d'
const BAMBOO = '#9a7845'
const BAMBOO_LIGHT = '#b3925b'
const ROPE = '#b79d6c'
const ROPE_DARK = '#806a45'
const CLOTH = '#a72b1e'
const CLOTH_LIGHT = '#c23d27'
const IRON = '#45413a'
const STONE = '#8c8579'
const STONE_LIGHT = '#a69e8f'
const SAWDUST = '#c4a06c'

const colorCache = new Map()
function baseColor(hex) {
  let c = colorCache.get(hex)
  if (!c) { c = new Color(hex); colorCache.set(hex, c) }
  return c
}

function paintGeo(geo, hex, shade = 1) {
  let g = geo
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n }
  for (const k of ['uv', 'uv1', 'uv2', 'tangent']) if (g.getAttribute(k)) g.deleteAttribute(k)
  g.clearGroups()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const pos = g.getAttribute('position')
  const n = pos.count
  const arr = new Float32Array(n * 3)
  const c = baseColor(hex)
  const r = c.r * shade, gg = c.g * shade, b = c.b * shade
  for (let i = 0; i < n; i++) { arr[i * 3] = r; arr[i * 3 + 1] = gg; arr[i * 3 + 2] = b }
  g.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return g
}

function v3(a) { return new Vector3(a[0], a[1], a[2]) }
function lerpP(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }

class Builder {
  constructor() { this.list = [] }
  add(geo, hex, shade = 1) {
    const g = paintGeo(geo, hex, shade)
    this.list.push(g)
    return g
  }
  box(hex, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, shade = 1) {
    const g = new BoxGeometry(sx, sy, sz)
    if (rx || ry || rz) g.applyQuaternion(new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')))
    g.translate(x, y, z)
    return this.add(g, hex, shade)
  }
  cyl(hex, a, b, r1, r2 = r1, seg = 6, shade = 1, open = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (len < 1e-7) return null
    const g = new CylinderGeometry(r2, r1, len, seg, 1, open)
    const q = new Quaternion().setFromUnitVectors(UP, new Vector3(dx / len, dy / len, dz / len))
    g.applyQuaternion(q)
    g.translate((a[0] + b[0]) * .5, (a[1] + b[1]) * .5, (a[2] + b[2]) * .5)
    return this.add(g, hex, shade)
  }
  rope(hex, a, b, r = .0012, shade = 1, seg = 4) {
    return this.cyl(hex, a, b, r, r, seg, shade, true)
  }
  ring(hex, center, axis, R, tube, shade = 1, radial = 4, tubular = 8) {
    const len = Math.hypot(axis[0], axis[1], axis[2])
    if (len < 1e-7 || !(R > 0) || !(tube > 0)) return null
    const g = new TorusGeometry(R, tube, radial, tubular)
    const q = new Quaternion().setFromUnitVectors(FWD_Z, new Vector3(axis[0] / len, axis[1] / len, axis[2] / len))
    g.applyQuaternion(q)
    g.translate(center[0], center[1], center[2])
    return this.add(g, hex, shade)
  }
  sphere(hex, x, y, z, r, sx = 1, sy = 1, sz = 1, shade = 1) {
    const g = new SphereGeometry(r, 6, 4)
    g.scale(sx, sy, sz)
    g.translate(x, y, z)
    return this.add(g, hex, shade)
  }
  mergeAll() {
    if (!this.list.length) return new BufferGeometry()
    const merged = mergeGeometries(this.list, false)
    for (const g of this.list) g.dispose()
    if (merged) return merged
    const g = new BufferGeometry()
    return g
  }
}

function transformInto(dst, src, matrix) {
  for (const g of src.list) {
    g.applyMatrix4(matrix)
    dst.list.push(g)
  }
  src.list = []
}

function addSawhorse(b, x, z, yaw, len, h, r, opts = {}) {
  const s = new Builder()
  const topY = h
  // 木马横梁
  s.box(WOOD_MID, 0, topY, 0, len, .0030, .0038, 0, 0, 0, 1)
  s.box(WOOD_DARK, 0, topY - .0017, 0, len * .96, .0007, .0024, 0, 0, 0, .86)
  s.box(WOOD_LIGHT, 0, topY + .0016, 0, len * .90, .0006, .0016, 0, 0, 0, .94)
  const splayZ = len * .30, legTopX = len * .32, legFootX = len * .40
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      s.cyl(WOOD, [sx * legTopX, topY - .001, sz * .0012], [sx * legFootX, .0006, sz * splayZ],
        r * .55, r * .68, 5, sz > 0 ? .96 : .82)
      // 脚端包布/绳
      s.ring(ROPE_DARK, [sx * legFootX, .0028, sz * splayZ * .94], [sx * .35, 1, sz * .3],
        r * .72, .0007, .9, 3, 5)
    }
    // 侧面横撑
    for (const sz of [-1, 1]) {
      s.cyl(WOOD_DARK, [sx * len * .335, h * .39, sz * splayZ * .56],
        [sx * len * .335, h * .39 + .0002, sz * splayZ * .56], r * .38, r * .38, 4, .88, true)
    }
  }
  for (const sz of [-1, 1]) {
    s.cyl(WOOD_DARK, [-len * .34, h * .36, sz * splayZ * .55], [len * .34, h * .36, sz * splayZ * .55],
      r * .34, r * .34, 4, .86)
  }
  // 横梁绑扎
  for (const xp of [-len * .31, 0, len * .31]) {
    for (let k = -1; k <= 1; k++) {
      s.ring(ROPE, [xp + k * .0011, topY, 0], [1, 0, 0], .00265, .00072, k ? .96 : 1, 3, 6)
    }
  }
  // 梁端小木楔
  s.box(WOOD_END, len * .48, topY, 0, .0022, .0034, .0042, 0, 0, 0, .92)
  if (opts.coil) {
    const px = len * .40, py = topY - .004
    for (let k = 0; k < 3; k++) {
      s.ring(ROPE, [px, py - k * .00075, .0020], [0, .35, 1], .0031, .00078, k ? .96 : 1, 3, 7)
    }
  }
  if (opts.endTie) {
    s.ring(CLOTH, [-len * .46, topY - .0005, 0], [1, 0, 0], .0034, .0008, 1, 3, 6)
  }
  const m = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z)
  transformInto(b, s, m)
}

function addBench(b, cx, cz, yaw, len, depth, topY, r) {
  const s = new Builder()
  const pw = depth * .42
  for (const sz of [-1, 1]) {
    s.box(sz > 0 ? WOOD_LIGHT : WOOD_MID, 0, topY, sz * (pw * .55 + .0007), len, .0019, pw, 0, 0, 0, sz > 0 ? .97 : .86)
  }
  // 板下横枨
  for (const sx of [-1, 1]) {
    s.box(WOOD_DARK, sx * len * .32, topY - .0016, 0, len * .07, .0015, depth * 1.02, 0, 0, 0, .88)
  }
  for (const sx of [-1, 1]) {
    const lx = sx * len * .36
    for (const sz of [-1, 1]) {
      s.cyl(WOOD, [lx + sx * len * .04, .0006, sz * depth * .50], [lx, topY - .002, sz * depth * .12],
        r * .56, r * .66, 5, sz > 0 ? .94 : .82)
    }
    s.cyl(WOOD_DARK, [lx - sx * len * .02, topY * .42, -depth * .31], [lx - sx * len * .02, topY * .42, depth * .31],
      r * .34, r * .34, 4, .86)
    s.ring(ROPE, [lx + sx * len * .01, topY - .0015, 0], [0, 0, 1], r * 1.7, .0007, .95, 3, 6)
  }
  // 板上麻绳团
  s.ring(ROPE, [len * .30, topY + .0016, .001], [1, 0, 0], .0028, .00075, .98, 3, 7)
  s.ring(ROPE, [len * .32, topY + .0020, -.001], [0.2, .3, 1], .0024, .0007, .92, 3, 6)
  const m = new Matrix4().makeRotationY(yaw).setPosition(cx, 0, cz)
  transformInto(b, s, m)
}

function makeRibbonGeometry() {
  const g = new PlaneGeometry(1, 1, 5, 2)
  g.translate(0, -.5, 0)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i)
    const taper = 1 - .34 * (-y)
    pos.setX(i, x * taper)
    pos.setZ(i, .15 * Math.sin((-y) * 7.2 + x * 2.2))
  }
  pos.needsUpdate = true
  g.computeVertexNormals()
  return paintGeo(g, CLOTH, 1)
}

function makeScaffoldModule(bayLen, tierH, depth, r, elaborate) {
  const b = new Builder()
  const hw = bayLen * .5, hd = depth * .5
  const pr = r, br = r * .72
  // 四根立杆
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.cyl(sx * sz > 0 ? BAMBOO : BAMBOO_DARK, [sx * hw, -.001, sz * hd], [sx * hw, tierH, sz * hd],
        pr, pr * .86, 5, sx * sz > 0 ? 1 : .86, true)
    }
  }
  // 纵向牵杆
  for (const yf of [.52, .96]) {
    for (const sz of [-1, 1]) {
      b.cyl(BAMBOO, [-hw, tierH * yf, sz * hd], [hw, tierH * yf, sz * hd], pr * .72, pr * .72, 4, .96, true)
    }
    // 横向连系杆
    for (const sx of [-1, 1]) {
      b.cyl(BAMBOO_DARK, [sx * hw, tierH * yf, -hd], [sx * hw, tierH * yf, hd], pr * .64, pr * .64, 4, .84, true)
    }
  }
  // 斜撑（绑扎脚手透空）
  b.cyl(BAMBOO, [-hw, tierH * .04, hd + pr * .3], [hw, tierH * .93, hd + pr * .3], br, br, 4, .92, true)
  if (elaborate) {
    b.cyl(BAMBOO, [hw, tierH * .07, -hd - pr * .3], [-hw, tierH * .90, -hd - pr * .3], br, br, 4, .80, true)
    b.cyl(BAMBOO_DARK, [-hw, tierH * .30, hd + pr * .3], [hw, tierH * .62, hd + pr * .3], br * .8, br * .8, 4, .85, true)
  }
  // 节点麻绳绑扎
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        b.ring(ROPE_DARK, [sx * hw, tierH - .0013 - k * .0015, sz * hd], [0, 1, 0],
          pr * 1.85, pr * .48, 1, 3, 5)
      }
      b.ring(ROPE, [sx * hw, tierH * .52, sz * hd], [1, 0, 0], pr * 1.55, pr * .42, .95, 3, 5)
    }
  }
  return b.mergeAll()
}

function makePlatformGeometry(bayLen, depth) {
  const b = new Builder()
  const len = bayLen * .80
  const nP = 2
  const gap = .0012
  const pw = (depth * .95 - gap * (nP - 1)) / nP
  for (let i = 0; i < nP; i++) {
    const z = (i - (nP - 1) * .5) * (pw + gap)
    b.box(i % 2 ? WOOD_LIGHT : WOOD_MID, 0, .0011, z, len, .0018, pw, 0, 0, 0, i % 2 ? .98 : .88)
  }
  for (const sx of [-1, 1]) {
    b.box(WOOD_DARK, sx * len * .32, -.0007, 0, .0022, .0016, depth * 1.04, 0, 0, 0, .9)
  }
  // 平台端头挡木与麻绳
  for (const sx of [-1, 1]) {
    b.box(WOOD_END, sx * len * .49, .0016, 0, .0014, .0022, depth * .8, 0, 0, 0, .92)
    b.ring(ROPE, [sx * len * .42, .0022, 0], [0, 1, 0], .0022, .0006, .95, 3, 5)
  }
  return b.mergeAll()
}

function readPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return null
  const sraw = plan.size
  let size = 'medium'
  if (typeof sraw === 'number' && Number.isFinite(sraw)) {
    size = sraw <= 0 ? 'small' : sraw <= 1 ? 'medium' : sraw <= 2 ? 'large' : 'wonder'
  } else if (sraw != null) {
    const s = String(sraw).toLowerCase()
    if (/small|tiny|hut|小|茅|s$/.test(s)) size = 'small'
    else if (/wonder|miracle|epic|奇|观/.test(s)) size = 'wonder'
    else if (/large|big|大|l$/.test(s)) size = 'large'
    else if (/medium|mid|中|m$/.test(s)) size = 'medium'
    else if (/^s/.test(s)) size = 'small'
    else if (/^l/.test(s)) size = 'large'
    else if (/^w/.test(s)) size = 'wonder'
  }
  const scale = isNum(plan.scale) ? clamp(plan.scale, .25, 4) : 1
  const base = size === 'small' ? { w: .07, d: .06, h: .11 }
    : size === 'wonder' ? { w: .17, d: .15, h: .32 }
      : size === 'large' ? { w: .125, d: .11, h: .25 }
        : { w: .10, d: .09, h: .22 }
  const W = clamp(isNum(plan.width) ? plan.width : base.w * scale, .045, .36)
  const D = clamp(isNum(plan.depth) ? plan.depth : base.d * scale, .04, .32)
  const H = clamp(isNum(plan.height) ? plan.height : base.h * scale, .07, .55)
  return { size, scale, W, D, H }
}

function makeMaterial() {
  const mat = new MeshStandardMaterial({
    vertexColors: true, roughness: .84, metalness: .02, side: DoubleSide
  })
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vYardPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvYardPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vYardPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float yWave = sin(vYardPos.y * 1180.0 + sin(vYardPos.x * 260.0 + vYardPos.z * 310.0) * 2.2);
        float yFine = sin((vYardPos.x + vYardPos.z) * 2300.0 + vYardPos.y * 170.0);
        float yGrainNoise = fract(sin(dot(floor(vYardPos * 850.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= (0.905 + 0.070 * yWave + 0.023 * yFine + 0.030 * (yGrainNoise - 0.5));`)
  }
  mat.customProgramCacheKey = () => 'yard-grain-v1'
  return mat
}

function buildRig(plan, partsLen, hostGroup) {
  const { size, W, D, H } = plan
  const small = size === 'small'
  const wonder = size === 'wonder'
  const large = size === 'large' || wonder
  const hasCrane = !small
  const b = new Builder()
  const clothSpecs = []
  const rig = {
    W, D, H, size, hasCrane,
    ropeAnchor: null, ropeLift: .004, ropeRadius: .0013,
    workPoint: [-W * .5 - .012, .012, -D * .5 - .012],
    scaffoldGeos: null, platformGeos: null,
    moduleSpecs: [], platformSpecs: [],
    scaffoldTiers: 0, tierH: 0
  }

  const addCloth = (x, y, z, yaw, len, wid, phase, amp = .5) => {
    clothSpecs.push({ x, y, z, yaw, len, wid, phase, amp })
  }

  if (small) {
    // 草屋工地：只放两根小木马，不搭大吊机。
    const len = clamp(W * .44, .026, .042)
    const h = clamp(H * .19, .016, .027)
    const r = clamp(len * .065, .0017, .0025)
    const x1 = -(W * .5 + len * .30 + .006)
    const z1 = -D * .10
    const x2 = W * .20
    const z2 = -(D * .5 + len * .28 + .006)
    addSawhorse(b, x1, z1, .18, len, h, r, { coil: true, endTie: true })
    addSawhorse(b, x2, z2, -.28, len * .94, h * .93, r * .94)
    // 小木马旁的一缕红布条
    addCloth(x1 - len * .34, h + .0022, z1 - .002, .65, clamp(H * .075, .008, .015), clamp(len * .13, .0035, .005), .4, .38)
    rig.workPoint = [x1 + .004, .018, z1 - .004]
    rig.ropeLift = clamp(len * .13, .003, .005)
  } else {
    const R = clamp(Math.max(W, D) * .30, .028, .055)
    const gapBase = clamp(Math.max(W, D) * .13, .012, .024)
    const bx = -(W * .5 + gapBase + R * .25)
    const bz = -(D * .5 + gapBase + R * .25)
    const rBoom = clamp(Math.max(W, D) * .030, .0022, .0038)
    const rLeg = rBoom * .70
    const heel = [bx + R * .48, .016, bz + R * .42]
    const tip = [-W * .13, H * 1.02 + .018, -D * .15]
    const apex = lerpP(heel, tip, .83)
    const boomDir = [tip[0] - heel[0], tip[1] - heel[1], tip[2] - heel[2]]
    const boomLen = Math.hypot(boomDir[0], boomDir[1], boomDir[2])
    const boomU = [boomDir[0] / boomLen, boomDir[1] / boomLen, boomDir[2] / boomLen]
    rig.workPoint = [bx + R * .45, .022, bz + R * .45]

    // 三脚吊杆支腿
    const legOffsets = [[-R * .72, R * .18], [R * .12, -R * .82], [R * .68, R * .52]]
    for (let i = 0; i < legOffsets.length; i++) {
      const ox = legOffsets[i][0], oz = legOffsets[i][1]
      const foot = [bx + ox, .0012, bz + oz]
      b.cyl(i === 1 ? WOOD : WOOD_MID, foot, apex, rLeg * 1.28, rLeg * .76, 6, i === 1 ? .92 : 1)
      // 石质柱脚
      b.sphere(STONE, foot[0], .0016, foot[2], rLeg * 2.25, 1.25, .58, 1.1, .92)
      b.sphere(STONE_LIGHT, foot[0] - rLeg * .3, .0026, foot[2] - rLeg * .25, rLeg * 1.2, 1.1, .55, 1.0, .9)
      // 腿脚麻绳绑扎
      const lp = lerpP(foot, apex, .06)
      b.ring(ROPE_DARK, lp, [apex[0] - foot[0], apex[1] - foot[1], apex[2] - foot[2]],
        rLeg * 1.62, .0008, .96, 3, 6)
      if (large) {
        const lp2 = lerpP(foot, apex, .14)
        b.ring(ROPE, lp2, [apex[0] - foot[0], apex[1] - foot[1], apex[2] - foot[2]],
          rLeg * 1.52, .00065, .92, 3, 6)
      }
    }

    // 主吊杆（木纹由材质着色器与分段深浅表现）
    b.cyl(WOOD_MID, heel, tip, rBoom * 1.28, rBoom * .62, 7, 1)
    // 吊杆下缘副木，增加古木层次
    if (large) {
      const lo = clamp(rBoom * 1.25, .0028, .0048)
      b.cyl(WOOD_DARK, [heel[0], heel[1] - rBoom * .85, heel[2]],
        [tip[0], tip[1] - rBoom * .60, tip[2]], rBoom * .55, rBoom * .32, 5, .88)
      // 副木与主杆之间的短木楔
      for (const t of [.22, .50, .68, .91]) {
        const p = lerpP(heel, tip, t)
        b.box(WOOD_DARK, p[0], p[1] - rBoom * .55, p[2], rBoom * 1.1, rBoom * 1.1, rBoom * .8, 0, .3 + t, .2, .86)
      }
      void lo
    }
    // 吊杆木节与绑扎
    const wrapTs = large ? [.12, .28, .46, .62, .80, .83, .90, .965] : [.16, .45, .83, .93]
    for (const t of wrapTs) {
      const p = lerpP(heel, tip, t)
      const wrapR = rBoom * (1.26 - .56 * t) + .0005
      const turns = t === .83 ? 4 : 2
      for (let k = 0; k < turns; k++) {
        const pp = [p[0] + boomU[0] * k * .0011, p[1] + boomU[1] * k * .0011, p[2] + boomU[2] * k * .0011]
        b.ring(k % 2 ? ROPE_DARK : ROPE, pp, boomDir, wrapR, .00075, k % 2 ? .94 : 1, 3, 7)
      }
    }
    // 三脚交汇节点麻绳箍
    for (let k = -2; k <= 2; k++) {
      const p = lerpP(apex, tip, k * .005 / boomLen)
      b.ring(k % 2 ? ROPE_DARK : ROPE, p, boomDir, rBoom * 2.0, .0010, k % 2 ? .96 : 1, 4, 8)
    }
    b.sphere(ROPE_DARK, apex[0], apex[1] - rBoom * .3, apex[2], rBoom * 1.3, 1.5, .8, 1.2, .94)

    // 杆头滑轮
    const pulR = clamp(rBoom * 2.15, .0040, .0062)
    const pulC = [tip[0], tip[1] - pulR * .85, tip[2]]
    const hx = tip[0] - heel[0], hz = tip[2] - heel[2]
    const hl = Math.hypot(hx, hz) || 1
    const axis = [-hz / hl, 0, hx / hl]
    const axA = [pulC[0] - axis[0] * pulR * .30, pulC[1], pulC[2] - axis[2] * pulR * .30]
    const axB = [pulC[0] + axis[0] * pulR * .30, pulC[1], pulC[2] + axis[2] * pulR * .30]
    b.cyl(WOOD_DARK, axA, axB, pulR, pulR, 10, .88)
    b.ring(ROPE_DARK, pulC, axis, pulR * .99, .00062, 1, 3, 12)
    b.ring(IRON, pulC, axis, pulR * .38, .00075, .95, 3, 8)
    // 滑轮夹板
    for (const s of [-1, 1]) {
      const ca = [pulC[0] + axis[0] * s * pulR * .40, pulC[1], pulC[2] + axis[2] * s * pulR * .40]
      const cb = [ca[0] + axis[0] * s * .0009, ca[1], ca[2] + axis[2] * s * .0009]
      b.cyl(WOOD, ca, cb, pulR * 1.10, pulR * 1.10, 9, s > 0 ? .95 : .84)
      b.cyl(WOOD_DARK, [ca[0] - axis[0] * s * .0005, ca[1], ca[2] - axis[2] * s * .0005],
        [ca[0] + axis[0] * s * .0005, ca[1], ca[2] + axis[2] * s * .0005], pulR * 1.13, pulR * 1.13, 9, .82)
    }
    // 轴销
    b.cyl(IRON, [pulC[0] - axis[0] * pulR * .62, pulC[1], pulC[2] - axis[2] * pulR * .62],
      [pulC[0] + axis[0] * pulR * .62, pulC[1], pulC[2] + axis[2] * pulR * .62],
      rBoom * .34, rBoom * .34, 6, .95)
    rig.ropeAnchor = [tip[0], tip[1] - pulR * 2.15, tip[2]]
    rig.ropeLift = clamp(pulR * .9, .0036, .0058)
    rig.ropeRadius = clamp(rBoom * .46, .0011, .0017)

    // 配重：石料木框吊篮，经麻绳悬于三脚架后侧
    const cwS = clamp(R * .46, .012, .021)
    const cwt = [bx - R * .10, clamp(H * .17, .034, .062), bz - R * .62]
    const cwtTop = [cwt[0], cwt[1] + cwS * .72, cwt[2]]
    b.rope(ROPE, apex, cwtTop, rig.ropeRadius * .9, .96)
    b.rope(ROPE_DARK, [apex[0] + .0008, apex[1] - .001, apex[2]], [cwtTop[0] + cwS * .35, cwtTop[1] - .001, cwtTop[2]], rig.ropeRadius * .68, .9)
    b.ring(ROPE_DARK, [cwtTop[0], cwtTop[1] + .001, cwtTop[2]], [1, 0, .2], cwS * .32, .00085, .96, 3, 6)
    // 木框
    b.box(WOOD_DARK, cwt[0], cwt[1], cwt[2], cwS * 1.20, cwS * 1.04, cwS * .86, 0, .30, .10, .86)
    b.box(WOOD_MID, cwt[0], cwt[1] + cwS * .57, cwt[2], cwS * 1.28, .0018, cwS * .94, 0, .30, .10, .95)
    b.box(WOOD, cwt[0], cwt[1] - cwS * .57, cwt[2], cwS * 1.28, .0018, cwS * .94, 0, .30, .10, .82)
    for (const sx of [-1, 1]) {
      b.box(WOOD_DARK, cwt[0] + sx * cwS * .52, cwt[1], cwt[2], .0018, cwS * 1.14, cwS * .90, 0, .30, .10, .88)
    }
    // 吊篮内的石料
    b.sphere(STONE, cwt[0], cwt[1] + .0008, cwt[2], cwS * .54, 1.25, .80, 1.0, .92)
    b.sphere(STONE_LIGHT, cwt[0] - cwS * .18, cwt[1] + cwS * .24, cwt[2] - cwS * .12, cwS * .34, 1.15, .72, .95, .93)
    if (wonder) {
      b.sphere(STONE, cwt[0] + cwS * .22, cwt[1] - cwS * .2, cwt[2] + cwS * .1, cwS * .30, 1.1, .8, 1.0, .9)
    }
    // 配重绳箍
    b.ring(ROPE, cwt, [Math.cos(.30), 0, -Math.sin(.30)], cwS * .66, .0009, .96, 4, 9)
    if (large) b.ring(ROPE_DARK, [cwt[0], cwt[1] + .0003, cwt[2]], [Math.sin(.30), 0, Math.cos(.30)], cwS * .67, .00082, .94, 3, 8)

    // 绞轮与作业台
    const benchTop = clamp(H * .125, .024, .038)
    const benchLen = clamp(W * .34, .034, .060)
    const benchDep = clamp(W * .16, .016, .026)
    const wx = bx + R * .58
    const wz = bz + R * .58
    const benchYaw = .32
    addBench(b, wx, wz, benchYaw, benchLen, benchDep, benchTop, rBoom * .64)
    const drumR = clamp(rBoom * 1.95, .0040, .0062)
    const drumLen = clamp(rBoom * 4.5, .011, .018)
    const dw = [wx, benchTop + drumR * 1.28 + .0020, wz]
    // 滚筒轴（沿世界 X 方向）
    b.cyl(WOOD, [dw[0] - drumLen * .5, dw[1], dw[2]], [dw[0] + drumLen * .5, dw[1], dw[2]],
      drumR * .86, drumR * .86, 8, .83)
    // 滚筒上的麻绳及两端挡盘
    for (let k = -3; k <= 3; k++) {
      b.ring(k % 2 ? ROPE : ROPE_DARK, [dw[0] + k * drumLen * .115, dw[1], dw[2]], [1, 0, 0],
        drumR + .00035, drumR * .17, k % 2 ? 1 : .94, 4, 9)
    }
    for (const s of [-1, 1]) {
      const x0 = dw[0] + s * (drumLen * .5 + .0012)
      b.cyl(WOOD_DARK, [x0, dw[1], dw[2]], [x0 + s * .0011, dw[1], dw[2]], drumR * 1.38, drumR * 1.38, 9, .86)
      // 绞轮手轮圈与辐条
      b.ring(WOOD_DARK, [x0 + s * .0018, dw[1], dw[2]], [1, 0, 0], drumR * 1.85, rBoom * .36, .93, 5, 10)
      for (let k = 0; k < 4; k++) {
        const ang = k * PI * .5 + (s > 0 ? .35 : .7)
        const rim = [x0 + s * .0018, dw[1] + Math.sin(ang) * drumR * 1.85, dw[2] + Math.cos(ang) * drumR * 1.85]
        b.cyl(k % 2 ? WOOD : WOOD_LIGHT, [x0 + s * .0018, dw[1], dw[2]], rim, rBoom * .30, rBoom * .25, 4, .92)
      }
      b.cyl(IRON, [x0 - s * .0012, dw[1], dw[2]], [x0 + s * .0028, dw[1], dw[2]], drumR * .46, drumR * .46, 6, .95)
      // 手摇曲柄
      if (s > 0) {
        const rimP = [x0 + s * .0042, dw[1] + .0005, dw[2] + drumR * 1.85]
        b.cyl(WOOD_LIGHT, [x0 + s * .0018, rimP[1], rimP[2]], [x0 + s * .0080, rimP[1], rimP[2]], rBoom * .34, rBoom * .30, 5, .96)
        b.cyl(WOOD_END, [x0 + s * .0080, rimP[1], rimP[2]], [x0 + s * .0080, rimP[1] + .0065, rimP[2]], rBoom * .44, rBoom * .40, 6, .96)
        b.sphere(ROPE_DARK, x0 + s * .0080, rimP[1] + .0068, rimP[2], rBoom * .55, 1, .7, 1, .92)
      }
    }
    // 绞轮支架
    for (const s of [-1, 1]) {
      const sx = dw[0] + s * (drumLen * .5 + .0012)
      const baseY = benchTop + .0015
      b.cyl(WOOD, [sx - .0018, baseY, dw[2] - drumR * 1.25], [sx, dw[1], dw[2]], rBoom * .42, rBoom * .42, 5, .9)
      b.cyl(WOOD_DARK, [sx + .0018, baseY, dw[2] + drumR * 1.25], [sx, dw[1], dw[2]], rBoom * .42, rBoom * .42, 5, .82)
      b.box(WOOD_DARK, sx, baseY + .0012, dw[2], .0022, .0020, drumR * 2.5, 0, 0, 0, .86)
    }
    // 从滑轮垂到绞轮的静力麻绳（略带垂弧）
    const p0 = rig.ropeAnchor
    const p3 = [dw[0] - drumLen * .16, dw[1] + drumR + .0004, dw[2]]
    const p1 = lerpP(p0, p3, .33), p2 = lerpP(p0, p3, .66)
    p1[1] -= .0055; p2[1] -= .0030
    b.rope(ROPE, p0, p1, rig.ropeRadius * .82, .95)
    b.rope(ROPE, p1, p2, rig.ropeRadius * .82, .98)
    b.rope(ROPE, p2, p3, rig.ropeRadius * .82, .95)

    // 红布条：系在杆头、三脚交汇处与脚手架上
    const baseLen = clamp(H * .105, .015, .034)
    const baseWid = clamp(W * .055, .0042, .0075)
    const flagPts = large
      ? [[.965, .62], [.90, 2.10], [.72, 1.15], [.56, 2.65]]
      : [[.955, .72], [.84, 2.2]]
    const flagCount = wonder ? 4 : large ? 3 : 2
    for (let i = 0; i < Math.min(flagCount, flagPts.length); i++) {
      const [t, yaw] = flagPts[i]
      const p = lerpP(heel, tip, t)
      addCloth(p[0], p[1] - rBoom * .4, p[2], yaw, baseLen * (i === 0 ? 1 : .82), baseWid * (i === 0 ? 1 : .86), i * 1.7 + .3, i === 0 ? .65 : .48)
    }
    if (large) {
      // 三脚架腿上的小结
      const lp = lerpP([bx - R * .72, .0012, bz + R * .18], apex, .58)
      addCloth(lp[0], lp[1], lp[2], 2.8, baseLen * .55, baseWid * .66, 4.3, .42)
    }
  }

  // 脚手架与少量作业平台（中型仅背后简约两段；大/奇观两侧与背面透空绑扎）
  if (!small) {
    const elaborate = large
    const gapScaf = clamp(Math.min(W, D) * .095, .006, .014)
    const sideX = W * .5 + gapScaf
    const backZ = -(D * .5 + gapScaf)
    const depthScaf = clamp(gapScaf * .90, .005, .010)
    const bayLen = clamp(Math.min(W, D) * .34, .026, .042)
    const rScaf = size === 'medium' ? .00108 : size === 'large' ? .00132 : .00150
    let tiers, tierH
    if (size === 'medium') {
      tiers = 2
      tierH = clamp(H * .27, .040, .060)
    } else {
      tiers = clamp(Math.round(H * .82 / clamp(H * .21, .04, .055)), 3, 6)
      tierH = clamp(H * .82 / tiers, .032, .058)
    }
    const backCount = Math.max(1, Math.round((W * .96) / bayLen))
    const sideCount = size === 'medium' ? 0 : Math.max(1, Math.round((D * .91) / bayLen))
    const moduleSpecs = []
    // 同一层的脚手按 tier 顺序抽长
    const qSide = new Quaternion().setFromEuler(new Euler(0, PI * .5, 0))
    const qBack = new Quaternion()
    for (let t = 0; t < tiers; t++) {
      let order = 0
      const baseTh = .025 + .72 * (t / tiers)
      const spanPer = tiers > 0 ? .72 * (1 / tiers) * .88 / Math.max(1, sideCount * 2 + backCount) : 0
      if (sideCount > 0) {
        for (const sign of [-1, 1]) {
          for (let k = 0; k < sideCount; k++) {
            const zc = -(sideCount * bayLen) * .5 + (k + .5) * bayLen
            moduleSpecs.push({
              x: sign * sideX, y: t * tierH, z: zc, q: qSide.clone(),
              th: baseTh + Math.min(spanPer, .0055) * order, t, kind: 'side', sign, k
            })
            order++
          }
        }
      }
      for (let k = 0; k < backCount; k++) {
        const xc = -(backCount * bayLen) * .5 + (k + .5) * bayLen
        moduleSpecs.push({
          x: xc, y: t * tierH, z: backZ, q: qBack.clone(),
          th: baseTh + Math.min(spanPer, .0055) * order, t, kind: 'back', k
        })
        order++
      }
    }
    // 少量平台：仅选中间层与顶层，隔跨布置
    const platformTiers = tiers <= 1 ? [0] : tiers === 2 ? [tiers - 1] : tiers === 3 ? [1, 2] : [Math.max(0, tiers - 2), tiers - 1]
    const platformSpecs = []
    const maxPlat = size === 'medium' ? 2 : size === 'large' ? 4 : 5
    const byTier = new Map()
    for (const m of moduleSpecs) {
      if (!byTier.has(m.t)) byTier.set(m.t, [])
      byTier.get(m.t).push(m)
    }
    for (const t of platformTiers) {
      const list = byTier.get(t) || []
      let picked = 0
      for (let i = 0; i < list.length && picked < Math.ceil(maxPlat / platformTiers.length); i++) {
        const m = list[i]
        // 避开最靠近正面的侧架跨
        if (m.kind === 'side' && m.k >= 0 && m.z > D * .18) continue
        if ((i + (size === 'wonder' ? 0 : 1)) % 2 !== 0) continue
        platformSpecs.push({
          x: m.x, y: t * tierH + tierH * .96 + .0016, z: m.z, q: m.q.clone(), th: m.th + .012
        })
        picked++
      }
    }
    rig.moduleSpecs = moduleSpecs
    rig.platformSpecs = platformSpecs
    rig.scaffoldTiers = tiers
    rig.tierH = tierH
    rig.scaffoldGeos = makeScaffoldModule(bayLen, tierH, depthScaf, rScaf, elaborate)
    rig.platformGeos = makePlatformGeometry(bayLen, depthScaf + .007)

    // 脚手架顶角的红布条
    if (large) {
      const topY = tiers * tierH + .001
      const want = wonder ? 3 : 2
      const anchors = [
        [-sideX, topY, -(D * .18), 1.1],
        [sideX, topY, -(D * .20), 2.4],
        [0, topY, backZ, .45]
      ]
      for (let i = 0; i < want; i++) {
        const a = anchors[i]
        addCloth(a[0], a[1], a[2], a[3], clamp(H * .085, .013, .028), clamp(W * .050, .004, .007), 5.1 + i * 1.9, .58)
      }
    }
  }

  const geom = b.mergeAll()
  const material = makeMaterial()
  const group = hostGroup
  group.name = 'yardRig'
  while (group.children.length) group.remove(group.children[0])
  rig.material = material

  const staticMesh = new Mesh(geom, material)
  staticMesh.name = 'yardStatic'
  group.add(staticMesh)

  let scaffoldMesh = null
  if (rig.moduleSpecs.length && rig.scaffoldGeos) {
    scaffoldMesh = new InstancedMesh(rig.scaffoldGeos, material, rig.moduleSpecs.length)
    scaffoldMesh.name = 'yardScaffold'
    scaffoldMesh.instanceMatrix.setUsage(DynamicDrawUsage)
    scaffoldMesh.frustumCulled = false
    for (let i = 0; i < rig.moduleSpecs.length; i++) scaffoldMesh.setMatrixAt(i, ZERO_M)
    scaffoldMesh.instanceMatrix.needsUpdate = true
    group.add(scaffoldMesh)
  }
  let platformMesh = null
  if (rig.platformSpecs.length && rig.platformGeos) {
    platformMesh = new InstancedMesh(rig.platformGeos, material, rig.platformSpecs.length)
    platformMesh.name = 'yardPlatforms'
    platformMesh.instanceMatrix.setUsage(DynamicDrawUsage)
    platformMesh.frustumCulled = false
    for (let i = 0; i < rig.platformSpecs.length; i++) platformMesh.setMatrixAt(i, ZERO_M)
    platformMesh.instanceMatrix.needsUpdate = true
    group.add(platformMesh)
  }

  // 挂钩/套索实例
  const cap = Math.max(6, Math.min(64, partsLen || 12))
  const hookB = new Builder()
  const hr = clamp(rig.ropeLift * 2.05, .0034, .0062)
  hookB.ring(ROPE, [0, 0, 0], [0, 1, 0], hr, hr * .20, 1, 4, 10)
  hookB.ring(ROPE_DARK, [0, hr * .05, 0], [0, 1, 0], hr * .86, hr * .14, .95, 3, 8)
  hookB.cyl(ROPE, [0, hr * .28, 0], [0, hr * 1.28, 0], hr * .20, hr * .17, 4, .98, true)
  hookB.sphere(ROPE_DARK, 0, hr * .30, 0, hr * .36, 1, .9, 1, .94)
  // 小木钩/吊爪，随货物上升
  hookB.box(WOOD_DARK, 0, -hr * 1.00, 0, hr * .24, hr * .9, hr * .24, 0, 0, .25, .92)
  hookB.box(WOOD_DARK, hr * .32, -hr * 1.42, 0, hr * .85, hr * .24, hr * .26, 0, 0, -.35, .88)
  const hookGeo = hookB.mergeAll()
  const hookMesh = new InstancedMesh(hookGeo, material, cap)
  hookMesh.name = 'yardHooks'
  hookMesh.instanceMatrix.setUsage(DynamicDrawUsage)
  hookMesh.frustumCulled = false
  for (let i = 0; i < cap; i++) hookMesh.setMatrixAt(i, ZERO_M)
  hookMesh.instanceMatrix.needsUpdate = true
  group.add(hookMesh)

  // 从吊杆滑轮垂向挂钩的麻绳（小系数为圆柱，逐实例定向）
  let ropeMesh = null
  if (hasCrane && rig.ropeAnchor) {
    const rg = new Builder()
    rg.cyl(ROPE, [0, -.5, 0], [0, .5, 0], 1, 1, 4, .96, true)
    // 细麻绳的绞股亮暗靠顶点色轻微条纹
    const ropeGeo = rg.mergeAll()
    ropeMesh = new InstancedMesh(ropeGeo, material, cap)
    ropeMesh.name = 'yardRopes'
    ropeMesh.instanceMatrix.setUsage(DynamicDrawUsage)
    ropeMesh.frustumCulled = false
    for (let i = 0; i < cap; i++) ropeMesh.setMatrixAt(i, ZERO_M)
    ropeMesh.instanceMatrix.needsUpdate = true
    group.add(ropeMesh)
  }

  // 红布条实例
  let clothMesh = null
  if (clothSpecs.length) {
    const clothGeo = makeRibbonGeometry()
    clothMesh = new InstancedMesh(clothGeo, material, clothSpecs.length)
    clothMesh.name = 'yardCloth'
    clothMesh.instanceMatrix.setUsage(DynamicDrawUsage)
    clothMesh.frustumCulled = false
    for (let i = 0; i < clothSpecs.length; i++) clothMesh.setMatrixAt(i, ZERO_M)
    clothMesh.instanceMatrix.needsUpdate = true
    group.add(clothMesh)
  }

  // 复用临时对象
  const _pos = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _scale = new Vector3()
  const _m = new Matrix4(), _e = new Euler()
  const _a = new Vector3(), _b = new Vector3(), _mid = new Vector3(), _dir = new Vector3()
  const hookQuats = []
  for (let i = 0; i < cap; i++) {
    hookQuats.push(new Quaternion().setFromEuler(new Euler(0, i * .73 + .2, 0)))
  }

  let lastProgress = -999
  let lastHookCount = 0
  let lastRopeCount = 0
  let activeParts = []
  const anchors = [0, 0, 0]
  const start = [0, 0, 0]
  const target = [0, 0, 0]
  const hookPos = [0, 0, 0]

  function isFinite3(a) {
    return Array.isArray(a) && a.length >= 3 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2])
  }

  function updateScaffold(progress) {
    if (lastProgress >= 0 && Math.abs(progress - lastProgress) < .0012) return
    lastProgress = progress
    if (scaffoldMesh) {
      const specs = rig.moduleSpecs
      for (let i = 0; i < specs.length; i++) {
        const m = specs[i]
        if (progress < m.th) {
          scaffoldMesh.setMatrixAt(i, ZERO_M)
        } else {
          const grow = clamp(.03 + (progress - m.th) / .045 * .97, .03, 1)
          _pos.set(m.x, m.y, m.z)
          _scale.set(1, grow, 1)
          _m.compose(_pos, m.q, _scale)
          scaffoldMesh.setMatrixAt(i, _m)
        }
      }
      scaffoldMesh.instanceMatrix.needsUpdate = true
    }
    if (platformMesh) {
      const specs = rig.platformSpecs
      for (let i = 0; i < specs.length; i++) {
        const s = specs[i]
        if (progress < s.th) {
          platformMesh.setMatrixAt(i, ZERO_M)
        } else {
          _pos.set(s.x, s.y, s.z)
          _scale.set(1, 1, 1)
          _m.compose(_pos, s.q, _scale)
          platformMesh.setMatrixAt(i, _m)
        }
      }
      platformMesh.instanceMatrix.needsUpdate = true
    }
  }

  function updateHooksAndRopes(p) {
    activeParts.length = 0
    const parts = Array.isArray(p.parts) ? p.parts : null
    if (parts) {
      for (let i = 0; i < parts.length && activeParts.length < cap; i++) {
        const part = parts[i]
        if (part && part.status === 'placing') activeParts.push(part)
      }
    }
    const n = activeParts.length
    if (n === 0 && lastHookCount === 0 && lastRopeCount === 0) return

    // 挂钩/套索：严格按 rigStart -> 目标点平滑上拱，跟随升起建材
    for (let i = 0; i < n; i++) {
      const part = activeParts[i]
      const tx = Number.isFinite(part.x) ? part.x : 0
      const ty = Number.isFinite(part.y) ? part.y : 0
      const tz = Number.isFinite(part.z) ? part.z : 0
      target[0] = tx; target[1] = ty; target[2] = tz
      if (isFinite3(part.rigStart)) {
        start[0] = part.rigStart[0]; start[1] = part.rigStart[1]; start[2] = part.rigStart[2]
      } else {
        start[0] = rig.workPoint[0]; start[1] = rig.workPoint[1]; start[2] = rig.workPoint[2]
      }
      const lift = clamp(Number.isFinite(part.lift) ? part.lift : 0, 0, 1)
      const s = clamp(lift / .82, 0, 1)
      const ss = s * s * (3 - 2 * s)
      hookPos[0] = start[0] + (target[0] - start[0]) * ss
      hookPos[1] = start[1] + (target[1] - start[1]) * ss + Math.sin(PI * ss) * .012
      hookPos[2] = start[2] + (target[2] - start[2]) * ss
      _pos.set(hookPos[0], hookPos[1], hookPos[2])
      _m.compose(_pos, hookQuats[i % hookQuats.length], _scale.set(1, 1, 1))
      hookMesh.setMatrixAt(i, _m)
      if (ropeMesh && rig.ropeAnchor) {
        anchors[0] = rig.ropeAnchor[0]; anchors[1] = rig.ropeAnchor[1]; anchors[2] = rig.ropeAnchor[2]
        _a.set(anchors[0], anchors[1], anchors[2])
        _b.set(hookPos[0], hookPos[1] + rig.ropeLift, hookPos[2])
        _dir.subVectors(_b, _a)
        const len = _dir.length()
        if (len > 1e-5) {
          _dir.multiplyScalar(1 / len)
          _q.setFromUnitVectors(UP, _dir)
          _mid.addVectors(_a, _b).multiplyScalar(.5)
          _m.compose(_mid, _q, _scale.set(rig.ropeRadius, len, rig.ropeRadius))
          ropeMesh.setMatrixAt(i, _m)
        } else {
          ropeMesh.setMatrixAt(i, ZERO_M)
        }
      }
    }
    // 清理本帧不再活动的槽位
    if (lastHookCount > n) {
      for (let i = n; i < lastHookCount; i++) hookMesh.setMatrixAt(i, ZERO_M)
    }
    lastHookCount = n
    hookMesh.instanceMatrix.needsUpdate = true
    if (ropeMesh) {
      if (lastRopeCount > n) {
        for (let i = n; i < lastRopeCount; i++) ropeMesh.setMatrixAt(i, ZERO_M)
      }
      lastRopeCount = n
      ropeMesh.instanceMatrix.needsUpdate = true
    }
  }

  function updateCloth(time) {
    if (!clothMesh) return
    const t = Number.isFinite(time) ? time : 0
    for (let i = 0; i < clothSpecs.length; i++) {
      const c = clothSpecs[i]
      const sx = Math.sin(t * 1.75 + c.phase) * c.amp * .16
      const sz = Math.sin(t * 2.35 + c.phase * 1.37) * c.amp * .30
      _e.set(sx, c.yaw, sz, 'YXZ')
      _q.setFromEuler(_e)
      _pos.set(c.x, c.y, c.z)
      // 奇偶布条交替使用两种轻微不同的红，避免整片同色
      _scale.set(c.wid * (i % 3 === 0 ? 1 : .90), c.len * (i % 3 === 0 ? 1 : .88), c.wid)
      _m.compose(_pos, _q, _scale)
      clothMesh.setMatrixAt(i, _m)
    }
    clothMesh.instanceMatrix.needsUpdate = true
  }

  rig.group = group
  rig.material = material
  rig.updateScaffold = updateScaffold
  rig.updateHooksAndRopes = updateHooksAndRopes
  rig.updateCloth = updateCloth
  return rig
}

function disposeRig(rig) {
  if (!rig || !rig.group) return
  rig.group.traverse(o => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose()
    }
  })
  if (rig.material) rig.material.dispose()
  while (rig.group.children.length) rig.group.remove(rig.group.children[0])
}

export function makeYardRig(root, pr) {
  if (!root || typeof root.add !== 'function') throw new Error('makeYardRig 需要有效的根 Group')
  const group = new Group()
  group.name = 'yardRig'
  root.add(group)

  let rig = null
  let builtSig = ''

  function signatureOf(p, info) {
    const partsLen = p && Array.isArray(p.parts) ? p.parts.length : 0
    return [info.size, info.W.toFixed(4), info.D.toFixed(4), info.H.toFixed(4), info.scale.toFixed(3), partsLen].join('|')
  }

  function projectProgress(p) {
    let frac = 0
    if (p && Array.isArray(p.parts) && p.parts.length) {
      let sum = 0
      for (const part of p.parts) {
        if (!part) continue
        if (part.status === 'installed') sum += 1
        else if (part.status === 'placing') sum += clamp((Number(part.lift) || 0) / .82, 0, 1) * .30
        else if (part.status === 'stocked') sum += .02
      }
      frac = sum / p.parts.length
    }
    const pp = p && Number.isFinite(p.progress) ? clamp(p.progress, 0, 1) : 0
    return Math.max(frac, pp)
  }

  function update(p, time) {
    if (p && p.completed) {
      group.visible = false
      return
    }
    const plan = p && p.plan && typeof p.plan === 'object' && !Array.isArray(p.plan) ? p.plan : null
    if (!plan) {
      group.visible = false
      return
    }
    const info = readPlan(plan)
    if (!info) {
      group.visible = false
      return
    }
    const partsLen = p && Array.isArray(p.parts) ? p.parts.length : 0
    const sig = signatureOf(p, info)
    if (!rig || sig !== builtSig) {
      if (rig) disposeRig(rig)
      rig = buildRig(info, partsLen, group)
      update.anchor = rig.ropeAnchor || null
      builtSig = sig
    }
    group.visible = true
    const progress = projectProgress(p)
    rig.updateScaffold(progress)
    rig.updateHooksAndRopes(p)
    rig.updateCloth(time)
  }

  update(pr, 0)
  return update
}
