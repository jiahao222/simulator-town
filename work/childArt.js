import * as T from 'three'
import {childPosition} from './family.js'

// 共用 family.js 的地表坐标与成年角色的单位尺度（约 50 单位高，size≈0.001）。
// 孩童全部使用实例化网格，仅增加头型与上下腿分层，不按人数创建对象。
const CAP = 160
const LIMB_CAP = CAP * 2
const REF_H = 49.7
const REF_HIP = 27.5
const REF_HEAD = 44.5
const REF_HEAD_R = 5.2
const LEG_THIGH = 12.4
const LEG_SHIN = 15.1
const TAU = Math.PI * 2

const P = new T.Vector3(), N = new T.Vector3(), E = new T.Vector3(), F = new T.Vector3()
const euler = new T.Euler(), scale = new T.Vector3(), quat = new T.Quaternion()
const UP = new T.Vector3(0, 1, 0), ID = new T.Matrix4()

// 躯体与衣物的固定色。布料留白，由实例色带出各家的铜棕、暗绿、暗红、灰等主色。
const SKIN = '#c8a17d', SKIN_WARM = '#c99876', SKIN_DARK = '#ad8160'
const LIP = '#9b5f52', EYE = '#281d16', EYE_HI = '#e7dcc5'
const HAIR0 = '#3b2a20', HAIR1 = '#74482d'
const LEATHER = '#5f4531', LEATHER_LIGHT = '#7a5a3e', LEATHER_DARK = '#463222', SOLE = '#31241b'
const TRIM = '#c5ae82', BRONZE = '#aa8850', BRONZE_DARK = '#7c6239'
const CLOTH_WHITE = '#ffffff', CLOTH_MID = '#e2dbcd', CLOTH_DARK = '#c9c2b4'
const FAMILY_COLORS = [
  '#98623f', '#4d6146', '#8a4d42', '#747c79',
  '#9d8357', '#705543', '#59696a', '#ae9871'
]

// 发丝与织物的明暗层次，直接烘焙进顶点色，不再额外增加材质或贴图。
const clothShade = v => .86 + .085 * Math.sin(v.x * 1.7 + v.y * 1.15) * Math.cos(v.z * 1.45) + .045 * Math.sin(v.y * 2.9 + v.x * .7)
const skinShade = v => .95 + .04 * Math.sin(v.x * 1.3 + v.y * 1.7)
const hairShade = v => .80 + .15 * Math.sin(v.x * 2.2 + v.y * 1.8 + v.z * 2.0) + .06 * Math.sin(v.x * 6.3 + v.z * 4.9)

function partGeo(parts) {
  const pos = [], norm = [], col = [], pal = [], idx = []
  const c = new T.Color(), v = new T.Vector3(), n = new T.Vector3(), m3 = new T.Matrix3()
  for (const part of parts) {
    const {geo, matrix = ID, color, shade, palette = 0} = part
    const p = geo.attributes.position, nl = geo.attributes.normal
    m3.getNormalMatrix(matrix)
    const base = pos.length / 3
    c.set(color)
    const palVal = palette ? 1 : 0
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix)
      pos.push(v.x, v.y, v.z)
      n.fromBufferAttribute(nl, i).applyMatrix3(m3).normalize()
      norm.push(n.x, n.y, n.z)
      const f = shade ? shade(v, i) : 1
      col.push(c.r * f, c.g * f, c.b * f)
      pal.push(palVal)
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) idx.push(geo.index.getX(i) + base)
    else for (let i = 0; i < p.count; i++) idx.push(base + i)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setAttribute('aPalette', new T.Float32BufferAttribute(pal, 1))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  euler.set(rx, ry, rz)
  return new T.Matrix4().makeRotationFromEuler(euler).scale(scale.set(sx, sy, sz)).setPosition(x, y, z)
}

// 沿 Y 轴放样的有机轮廓，可带布褶、偏心和局部弧面，避免圆筒积木感。
function loft(rows, seg = 10, opts = {}) {
  const {fold = 0, lobes = 6, phase = 0, arc = TAU, arcStart = 0, cap = true} = opts
  const full = arc >= TAU - 1e-4
  const cols = full ? seg : seg + 1
  const pos = [], idx = []
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j], y = r.y, rx = r.rx, rz = r.rz ?? r.rx, cx = r.cx || 0, cz = r.cz || 0
    for (let i = 0; i < cols; i++) {
      const a = full ? TAU * i / seg : arcStart + arc * i / seg
      const f = fold ? 1 + fold * Math.sin(a * lobes + j * .27 + phase) : 1
      pos.push(cx + Math.sin(a) * rx * f, y, cz + Math.cos(a) * rz * f)
    }
  }
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * cols + i
      const b = j * cols + (full ? (i + 1) % cols : i + 1)
      const c = a + cols, d = b + cols
      idx.push(a, b, c, b, d, c)
    }
  }
  if (cap && full) {
    const r0 = rows[0], rn = rows[rows.length - 1]
    const bc = pos.length / 3
    pos.push(r0.cx || 0, r0.y, r0.cz || 0)
    for (let i = 0; i < seg; i++) idx.push(bc, (i + 1) % seg, i)
    const tc = pos.length / 3
    pos.push(rn.cx || 0, rn.y, rn.cz || 0)
    const top = (rows.length - 1) * cols
    for (let i = 0; i < seg; i++) idx.push(tc, top + i, top + (i + 1) % seg)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// 沿 Z 轴放样的靴子与脚掌轮廓。
function loftZ(rows, seg = 10) {
  const pos = [], idx = []
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j], z = r.z, rx = r.rx, ry = r.ry, cx = r.cx || 0, cy = r.cy || 0
    for (let i = 0; i < seg; i++) {
      const a = TAU * i / seg
      pos.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z)
    }
  }
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + (i + 1) % seg
      const c = a + seg, d = b + seg
      idx.push(a, b, c, b, d, c)
    }
  }
  const r0 = rows[0], rn = rows[rows.length - 1]
  const bc = pos.length / 3
  pos.push(r0.cx || 0, r0.cy || 0, r0.z)
  for (let i = 0; i < seg; i++) idx.push(bc, (i + 1) % seg, i)
  const tc = pos.length / 3
  pos.push(rn.cx || 0, rn.cy || 0, rn.z)
  const top = (rows.length - 1) * seg
  for (let i = 0; i < seg; i++) idx.push(tc, top + i, top + (i + 1) % seg)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// 一绺带弯曲与收尖的发束或布条，用少量环段就能打破半球轮廓。
function addLock(parts, p0, p1, r, color, opts = {}) {
  const {flat = .78, taper = .16, bend = 0, bendX = 0, seg = 6, palette = 0, shade = hairShade, profile} = opts
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2]
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-4) return
  const pr = profile || [[0, .62], [.22, 1], [.52, .94], [.78, .68], [1, taper]]
  const rows = pr.map(([t, k]) => ({
    y: t * len, rx: r * k, rz: r * k * flat,
    cx: bendX * t * t * len, cz: bend * t * t * len
  }))
  const geo = loft(rows, seg, {fold: .03, lobes: 5})
  quat.setFromUnitVectors(UP, new T.Vector3(dx / len, dy / len, dz / len))
  const m = new T.Matrix4().compose(new T.Vector3(p0[0], p0[1], p0[2]), quat, new T.Vector3(1, 1, 1))
  parts.push({geo, matrix: m, color, shade, palette})
}

function addBand(parts, pts, w, t, color, opts = {}) {
  const {palette = 0, shade = clothShade} = opts
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const len = Math.hypot(dx, dy, dz)
    if (len < 1e-4) continue
    const rows = [
      {y: -.12, rx: w * .96, rz: t}, {y: .12, rx: w, rz: t},
      {y: len - .12, rx: w, rz: t}, {y: len + .12, rx: w * .95, rz: t}
    ]
    const geo = loft(rows, 8, {cap: true})
    quat.setFromUnitVectors(UP, new T.Vector3(dx / len, dy / len, dz / len))
    const m = new T.Matrix4().compose(new T.Vector3(a[0], a[1], a[2]), quat, new T.Vector3(1, 1, 1))
    parts.push({geo, matrix: m, color, shade, palette})
  }
}

function makeBody() {
  const parts = []
  // 及膝束腰短袍，下摆有真实褶量与厚度，不再是一段直筒。
  parts.push({
    geo: loft([
      {y: -8.75, rx: 7.48, rz: 5.36}, {y: -7.95, rx: 7.34, rz: 5.27},
      {y: -5.4, rx: 6.72, rz: 4.86}, {y: -2.2, rx: 6.0, rz: 4.4},
      {y: .8, rx: 5.32, rz: 3.96}
    ], 14, {fold: .052, lobes: 9, phase: .35}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 下摆包边
  parts.push({
    geo: loft([{y: -9.03, rx: 7.58, rz: 5.44}, {y: -7.9, rx: 7.45, rz: 5.35}], 14, {fold: .05, lobes: 9, phase: .35}),
    matrix: ID, color: TRIM, palette: 0, shade: clothShade
  })
  // 上身
  parts.push({
    geo: loft([
      {y: .6, rx: 5.32, rz: 3.96}, {y: 2.8, rx: 5.42, rz: 4.06},
      {y: 5.6, rx: 5.82, rz: 4.16}, {y: 8.3, rx: 6.06, rz: 4.13},
      {y: 9.7, rx: 5.82, rz: 3.85}, {y: 10.35, rx: 4.25, rz: 3.22},
      {y: 10.75, rx: 2.6, rz: 2.46}
    ], 12, {fold: .018, lobes: 7}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 前襟窄织带
  parts.push({
    geo: loft([
      {y: 2.2, rx: .42, rz: .21, cz: 4.06}, {y: 5.6, rx: .45, rz: .22, cz: 4.2},
      {y: 8.5, rx: .45, rz: .22, cz: 4.17}, {y: 10.35, rx: .4, rz: .2, cz: 3.72}
    ], 6, {cap: true}),
    matrix: ID, color: TRIM, palette: 0, shade: clothShade
  })
  // 腰带与铜扣、侧囊
  parts.push({
    geo: loft([
      {y: .35, rx: 5.4, rz: 4.06}, {y: .95, rx: 5.52, rz: 4.14},
      {y: 1.85, rx: 5.52, rz: 4.14}, {y: 2.4, rx: 5.4, rz: 4.04}
    ], 12, {}),
    matrix: ID, color: LEATHER, palette: 0, shade: clothShade
  })
  parts.push({geo: new T.BoxGeometry(1.5, 1.32, .34), matrix: mat(0, 1.4, 4.14), color: BRONZE, palette: 0})
  parts.push({geo: new T.BoxGeometry(.72, .56, .4), matrix: mat(0, 1.4, 4.31), color: LEATHER_DARK, palette: 0})
  parts.push({geo: new T.SphereGeometry(1.22, 7, 5), matrix: mat(5.15, .8, .9, 0, 0, 0, .72, 1.12, .82), color: LEATHER, palette: 0, shade: clothShade})
  parts.push({geo: new T.BoxGeometry(.92, .42, 1.5), matrix: mat(5.15, 1.64, .9, 0, 0, .06), color: LEATHER_LIGHT, palette: 0})
  // 颈与卷边领口
  parts.push({
    geo: loft([{y: 10.02, rx: 2.85, rz: 2.76, cz: .04}, {y: 10.55, rx: 3.14, rz: 3.0, cz: .04},
      {y: 11.05, rx: 2.72, rz: 2.65, cz: .04}, {y: 11.42, rx: 2.05, rz: 2.05, cz: .04}], 10, {}),
    matrix: ID, color: LEATHER_LIGHT, palette: 0, shade: clothShade
  })
  parts.push({
    geo: loft([{y: 10.25, rx: 1.92, rz: 1.92}, {y: 12.7, rx: 1.78, rz: 1.78, cz: .05}, {y: 14.35, rx: 1.9, rz: 1.9, cz: .05}], 10, {cap: true}),
    matrix: ID, color: SKIN, palette: 0, shade: skinShade
  })
  // 背后小兜帽与肩披（前襟敞开，露出束腰短袍）
  parts.push({
    geo: loft([
      {y: 6.55, rx: 7.05, rz: 4.96, cz: -.15}, {y: 8.15, rx: 6.95, rz: 4.86, cz: -.1},
      {y: 9.65, rx: 6.55, rz: 4.6}, {y: 10.75, rx: 5.55, rz: 3.9}, {y: 11.5, rx: 3.4, rz: 2.95}
    ], 16, {fold: .04, lobes: 7, arc: Math.PI * 1.44, arcStart: Math.PI * .28}),
    matrix: ID, color: CLOTH_DARK, palette: 1, shade: clothShade
  })
  parts.push({geo: new T.SphereGeometry(2.7, 9, 6), matrix: mat(0, 8.1, -4.15, .26, 0, 0, 1.12, .74, .72), color: CLOTH_DARK, palette: 1, shade: clothShade})
  // 肩扣
  for (const s of [-1, 1]) {
    parts.push({geo: new T.SphereGeometry(.58, 7, 5), matrix: mat(s * 2.35, 10.25, 3.02, 0, 0, 0, .82, 1, .46), color: BRONZE, palette: 0})
  }
  return partGeo(parts)
}

function makeHead(female, hairColor) {
  const parts = []
  // 额头、脸颊与下颌的连续轮廓，保留孩童的圆润与短下巴。
  parts.push({
    geo: loft([
      {y: -4.5, rx: .95, rz: 1.2, cz: .55}, {y: -4.1, rx: 2.15, rz: 2.32, cz: .48},
      {y: -3.3, rx: 3.15, rz: 3.02, cz: .32}, {y: -2.1, rx: 3.86, rz: 3.5, cz: .16},
      {y: -.6, rx: 4.28, rz: 3.85, cz: .04}, {y: 1.05, rx: 4.44, rz: 3.98, cz: -.02},
      {y: 2.75, rx: 4.2, rz: 3.8, cz: -.1}, {y: 4.0, rx: 3.34, rz: 3.14, cz: -.18},
      {y: 4.72, rx: 1.92, rz: 1.88, cz: -.22}, {y: 5.02, rx: .52, rz: .52, cz: -.22}
    ], 14, {}),
    matrix: ID, color: SKIN, palette: 0, shade: skinShade
  })
  // 耳朵与耳廓内侧
  for (const s of [-1, 1]) {
    parts.push({geo: new T.SphereGeometry(1, 7, 5), matrix: mat(s * 4.16, -.12, -.08, 0, 0, s * .08, .46, 1.16, .76), color: SKIN, palette: 0, shade: skinShade})
    parts.push({geo: new T.SphereGeometry(.58, 6, 4), matrix: mat(s * 4.38, -.08, .12, 0, 0, 0, .25, .68, .42), color: SKIN_DARK, palette: 0})
  }
  // 鼻梁与鼻尖
  parts.push({geo: new T.SphereGeometry(.5, 8, 5), matrix: mat(0, -.5, 3.96, -.18, 0, 0, .78, 1.15, .8), color: SKIN, palette: 0, shade: skinShade})
  parts.push({geo: new T.SphereGeometry(.45, 8, 5), matrix: mat(0, -1.35, 4.25, 0, 0, 0, 1, .86, 1), color: SKIN, palette: 0, shade: skinShade})
  // 眼睛、眼神光与眉
  for (const s of [-1, 1]) {
    parts.push({geo: new T.SphereGeometry(.56, 8, 6), matrix: mat(s * 1.55, -.12, 3.66, 0, 0, 0, 1, 1.14, .5), color: EYE, palette: 0})
    parts.push({geo: new T.SphereGeometry(.14, 5, 4), matrix: mat(s * 1.55 - .16, .02, 3.93), color: EYE_HI, palette: 0})
    parts.push({geo: new T.SphereGeometry(.36, 6, 4), matrix: mat(s * 1.55, .78, 3.72, -.1, 0, s * .1, 1, .32, .45), color: hairColor, palette: 0, shade: hairShade})
    // 面颊的柔和起伏
    parts.push({geo: new T.SphereGeometry(1.35, 8, 5), matrix: mat(s * 2.25, -1.45, 2.7, 0, 0, 0, .72, .85, .52), color: SKIN_WARM, palette: 0, shade: skinShade})
  }
  // 微扬的嘴唇
  parts.push({geo: new T.SphereGeometry(.42, 6, 4), matrix: mat(0, -2.4, 3.62, 0, 0, 0, 1.25, .34, .38), color: LIP, palette: 0})
  for (const s of [-1, 1]) {
    parts.push({geo: new T.SphereGeometry(.26, 6, 4), matrix: mat(s * .46, -2.34, 3.56, 0, 0, s * .28, 1, .32, .36), color: LIP, palette: 0})
  }

  // 后脑与头顶的头发底座，表面做波状起伏，避免规则半球罩帽。
  parts.push({
    geo: loft([
      {y: female ? -4.05 : -3.55, rx: 3.0, rz: 1.72, cz: -1.18},
      {y: -2.55, rx: 3.86, rz: 2.6, cz: -.94},
      {y: -.8, rx: 4.5, rz: 3.34, cz: -.70},
      {y: 1.2, rx: 4.78, rz: 3.64, cz: -.58},
      {y: 3.1, rx: 4.54, rz: 3.48, cz: -.5},
      {y: 4.45, rx: 3.42, rz: 2.7, cz: -.4},
      {y: 5.02, rx: 1.62, rz: 1.36, cz: -.34}
    ], 11, {fold: .05, lobes: 5, arc: Math.PI * .94, arcStart: Math.PI * .53}),
    matrix: ID, color: hairColor, palette: 0, shade: hairShade
  })
  parts.push({
    geo: loft([
      {y: 2.75, rx: 4.52, rz: 3.62, cz: -.3},
      {y: 3.45, rx: 4.3, rz: 3.4, cz: -.32},
      {y: 4.35, rx: 3.38, rz: 2.72, cz: -.34},
      {y: 4.95, rx: 2.0, rz: 1.72, cz: -.34},
      {y: 5.25, rx: .62, rz: .62, cz: -.34}
    ], 11, {fold: .055, lobes: 6, phase: .4, cap: true}),
    matrix: ID, color: hairColor, palette: 0, shade: hairShade
  })

  // 额前斜扫的碎发、鬓角与头顶翘发，按绺叠压。
  addLock(parts, [-1.15, 4.15, 1.35], [-2.55, 1.6, 3.38], .86, hairColor, {bend: .35, bendX: -.1})
  addLock(parts, [-.2, 4.3, 1.42], [-.55, 1.25, 3.86], .72, hairColor, {bend: .28})
  addLock(parts, [.8, 4.2, 1.32], [2.35, 1.42, 3.45], .82, hairColor, {bend: .32, bendX: .1})
  addLock(parts, [.1, 4.4, .9], [1.7, 2.25, 3.55], .52, hairColor, {bend: .2})
  addLock(parts, [-1.95, 3.95, .78], [-3.62, .52, 2.45], .74, hairColor, {bend: .22})
  addLock(parts, [1.95, 3.95, .78], [3.62, .48, 2.42], .74, hairColor, {bend: .22})
  for (const s of [-1, 1]) {
    addLock(parts, [s * 3.78, 1.42, 1.1], [s * 4.02, -1.72, 1.36], .54, hairColor, {bend: .1})
    addLock(parts, [s * 4.1, .6, -.25], [s * 4.32, -2.15, -.32], .58, hairColor, {bend: -.12})
  }
  // 头顶与后脑的翘发、碎发
  addLock(parts, [-.15, 4.85, .05], [.45, 5.36, -.55], .6, hairColor, {bend: .16, taper: .08})
  addLock(parts, [-1.65, 4.4, -.05], [-2.35, 4.95, -1.35], .66, hairColor, {bend: .18})
  addLock(parts, [1.55, 4.42, -.05], [2.55, 4.78, -1.3], .66, hairColor, {bend: .18})
  addLock(parts, [-3.05, 3.5, -.45], [-4.42, 2.25, -1.55], .72, hairColor, {bend: .15})
  addLock(parts, [3.05, 3.5, -.45], [4.42, 2.2, -1.5], .72, hairColor, {bend: .15})
  for (const s of [-1, 1]) {
    addLock(parts, [s * 1.55, 1.85, -2.75], [s * 1.85, -2.65, -3.42], .78, hairColor, {bend: -.16})
    addLock(parts, [s * 2.95, 1.35, -1.95], [s * 3.25, -2.25, -2.55], .68, hairColor, {bend: -.12})
  }
  addLock(parts, [0, 1.5, -2.95], [.15, -2.45, -3.55], .76, hairColor, {bend: -.12})

  if (female) {
    // 双辫：交错叠压的辫股，末端用皮绳扎紧
    for (const s of [-1, 1]) {
      const pts = [
        [s * 3.5, -.05, -1.75], [s * 3.72, -1.75, -2.02], [s * 3.95, -3.45, -2.18],
        [s * 4.06, -5.05, -2.25], [s * 4.02, -6.2, -2.26]
      ]
      for (let k = 0; k < pts.length - 1; k++) {
        const off = k % 2 ? .32 : -.32
        const a = pts[k], b = pts[k + 1]
        addLock(parts, [a[0] + off, a[1], a[2]], [b[0] - off, b[1], b[2]], .88 - k * .07, hairColor, {flat: .82, bend: off * .3, taper: .48})
      }
      parts.push({geo: loft([{y: -5.95, rx: .5, rz: .48}, {y: -6.35, rx: .58, rz: .54}, {y: -6.75, rx: .42, rz: .4}], 7, {}), matrix: mat(s * 4.03, 0, -2.26), color: TRIM, palette: 0})
      // 鬓边碎发
      addLock(parts, [s * 3.86, 1.7, 1.55], [s * 4.08, -2.65, 1.35], .46, hairColor, {bend: .1, taper: .12})
      // 辫根松散发束
      addLock(parts, [s * 3.2, 1.2, -1.65], [s * 3.55, -.75, -2.05], .62, hairColor, {bend: -.1})
    }
  } else {
    // 男孩颈后短碎发与额前小绺
    addLock(parts, [-.45, 4.45, .85], [-1.15, 2.65, 3.72], .48, hairColor, {bend: .22, taper: .1})
    addLock(parts, [.65, 4.35, .75], [1.35, 2.75, 3.62], .46, hairColor, {bend: .2, taper: .1})
    for (const s of [-1, 1]) {
      addLock(parts, [s * 3.4, 1.1, -1.45], [s * 3.12, -2.35, -2.15], .62, hairColor, {bend: -.12, taper: .22})
    }
  }
  return partGeo(parts)
}

function makeArm() {
  const parts = []
  // 肩头泡袖与上臂，肘部略向前弯
  parts.push({
    geo: loft([
      {y: 1.35, rx: .72, rz: .72}, {y: .58, rx: 1.98, rz: 1.88},
      {y: -.85, rx: 2.5, rz: 2.3}, {y: -3.1, rx: 2.44, rz: 2.26},
      {y: -5.15, rx: 2.24, rz: 2.12, cz: .16}, {y: -6.55, rx: 2.12, rz: 2.02, cz: .44}
    ], 10, {fold: .028, lobes: 6}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 肘部堆褶袖筒
  parts.push({
    geo: loft([
      {y: -6.95, rx: 2.08, rz: 1.98, cz: .5}, {y: -6.4, rx: 2.24, rz: 2.12, cz: .42},
      {y: -5.8, rx: 2.2, rz: 2.08, cz: .34}
    ], 10, {fold: .04, lobes: 6}),
    matrix: ID, color: CLOTH_MID, palette: 1, shade: clothShade
  })
  // 前臂袖与卷边袖口
  parts.push({
    geo: loft([
      {y: -6.35, rx: 2.03, rz: 1.93, cz: .5}, {y: -8.45, rx: 1.95, rz: 1.86, cz: .95},
      {y: -10.35, rx: 1.88, rz: 1.8, cz: 1.34}, {y: -11.1, rx: 2.02, rz: 1.92, cz: 1.52}
    ], 10, {fold: .025, lobes: 6}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  parts.push({
    geo: loft([
      {y: -11.72, rx: 1.76, rz: 1.68, cz: 1.6}, {y: -11.15, rx: 1.96, rz: 1.88, cz: 1.52},
      {y: -10.78, rx: 1.92, rz: 1.84, cz: 1.46}
    ], 10, {}),
    matrix: ID, color: TRIM, palette: 0, shade: clothShade
  })
  // 腕部皮绳与手掌、拇指
  parts.push({
    geo: loft([
      {y: -12.62, rx: 1.52, rz: 1.46, cz: 1.78}, {y: -12.05, rx: 1.64, rz: 1.58, cz: 1.7},
      {y: -11.72, rx: 1.58, rz: 1.52, cz: 1.64}
    ], 8, {}),
    matrix: ID, color: LEATHER, palette: 0, shade: clothShade
  })
  parts.push({
    geo: loft([
      {y: -12.55, rx: 1.32, rz: 1.16, cz: 1.84}, {y: -13.25, rx: 1.55, rz: 1.1, cz: 1.98},
      {y: -14.15, rx: 1.34, rz: .94, cz: 2.04}, {y: -14.72, rx: .82, rz: .64, cz: 2.08}
    ], 8, {fold: .025, lobes: 4}),
    matrix: ID, color: SKIN, palette: 0, shade: skinShade
  })
  parts.push({geo: new T.SphereGeometry(.62, 6, 4), matrix: mat(.12, -13.35, 2.74, .35, 0, .15, .82, 1.15, .62), color: SKIN, palette: 0, shade: skinShade})
  return partGeo(parts)
}

function makeThigh() {
  const parts = []
  // 髋部到膝上的宽松裤腿，裤脚收拢进绑腿
  parts.push({
    geo: loft([
      {y: 1.15, rx: 2.85, rz: 2.95}, {y: -.4, rx: 3.02, rz: 3.02},
      {y: -3.6, rx: 2.92, rz: 2.86}, {y: -7.1, rx: 2.6, rz: 2.5},
      {y: -10.4, rx: 2.32, rz: 2.22}, {y: -12.55, rx: 2.08, rz: 2.0}
    ], 10, {fold: .035, lobes: 6}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 膝上布带
  parts.push({
    geo: loft([
      {y: -12.82, rx: 2.0, rz: 1.92}, {y: -12.3, rx: 2.2, rz: 2.12}, {y: -11.75, rx: 2.16, rz: 2.08}
    ], 10, {fold: .025, lobes: 6}),
    matrix: ID, color: CLOTH_MID, palette: 1, shade: clothShade
  })
  return partGeo(parts)
}

function makeShin() {
  const parts = []
  // 膝下绑腿
  parts.push({
    geo: loft([
      {y: .85, rx: 2.02, rz: 1.96}, {y: -.6, rx: 2.08, rz: 2.0},
      {y: -3.6, rx: 1.98, rz: 1.92}, {y: -6.3, rx: 1.8, rz: 1.74}
    ], 9, {fold: .03, lobes: 5}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 绑腿交叉皮条
  for (const y of [-1.25, -2.75, -4.25]) {
    parts.push({geo: new T.TorusGeometry(1.98, .2, 4, 10).rotateX(Math.PI * .5), matrix: mat(0, y, 0, 0, 0, .14), color: LEATHER_LIGHT, palette: 0})
  }
  // 皮靴筒与翻口
  parts.push({
    geo: loft([
      {y: -5.75, rx: 2.16, rz: 2.04}, {y: -6.45, rx: 2.3, rz: 2.18},
      {y: -7.15, rx: 2.12, rz: 2.02}, {y: -9.2, rx: 2.02, rz: 1.94},
      {y: -11.2, rx: 1.82, rz: 1.82}, {y: -12.65, rx: 1.68, rz: 1.76}
    ], 10, {fold: .018, lobes: 6}),
    matrix: ID, color: LEATHER, palette: 0, shade: clothShade
  })
  parts.push({
    geo: loft([
      {y: -6.58, rx: 2.22, rz: 2.1}, {y: -5.95, rx: 2.38, rz: 2.24},
      {y: -5.55, rx: 2.22, rz: 2.1}
    ], 10, {fold: .025, lobes: 6}),
    matrix: ID, color: LEATHER_LIGHT, palette: 0, shade: clothShade
  })
  // 靴筒前侧缝线与绑带扣
  parts.push({geo: new T.BoxGeometry(.3, 5.2, .22), matrix: mat(-.1, -8.6, 1.96), color: LEATHER_DARK, palette: 0})
  parts.push({geo: new T.TorusGeometry(2.02, .18, 4, 10).rotateX(Math.PI * .5), matrix: mat(0, -8.0, 0, 0, 0, -.12), color: LEATHER_LIGHT, palette: 0})
  parts.push({geo: new T.SphereGeometry(.34, 6, 4), matrix: mat(1.25, -8.0, 1.55, 0, 0, 0, .9, 1, .55), color: BRONZE, palette: 0})
  // 靴面与圆头，鞋底落在 y=-15.1
  const footRows = [
    {z: -2.05, rx: .38, ry: .55, cy: -14.25}, {z: -1.65, rx: 1.35, ry: 1.05, cy: -14.02},
    {z: -.4, rx: 1.64, ry: 1.22, cy: -13.86}, {z: 1.45, rx: 1.7, ry: 1.18, cy: -13.9},
    {z: 3.4, rx: 1.88, ry: 1.0, cy: -14.07}, {z: 4.95, rx: 1.72, ry: .76, cy: -14.3},
    {z: 5.75, rx: .72, ry: .42, cy: -14.52}
  ]
  parts.push({geo: loftZ(footRows, 10), matrix: ID, color: LEATHER, palette: 0, shade: clothShade})
  // 鞋底
  const soleRows = [
    {z: -2.12, rx: .45, ry: .26, cy: -14.84}, {z: -1.65, rx: 1.5, ry: .27, cy: -14.83},
    {z: -.3, rx: 1.78, ry: .28, cy: -14.82}, {z: 1.5, rx: 1.86, ry: .28, cy: -14.82},
    {z: 3.45, rx: 2.02, ry: .28, cy: -14.82}, {z: 5.0, rx: 1.86, ry: .27, cy: -14.83},
    {z: 5.85, rx: .8, ry: .23, cy: -14.86}
  ]
  parts.push({geo: loftZ(soleRows, 10), matrix: ID, color: SOLE, palette: 0})
  // 圆头包皮、脚背搭带与小铜扣
  parts.push({geo: loftZ([
    {z: 3.85, rx: 1.96, ry: 1.04, cy: -14.02}, {z: 4.95, rx: 1.84, ry: .84, cy: -14.22},
    {z: 5.82, rx: .82, ry: .48, cy: -14.46}
  ], 10), matrix: ID, color: LEATHER_LIGHT, palette: 0, shade: clothShade})
  parts.push({geo: new T.BoxGeometry(3.25, .34, .78), matrix: mat(0, -13.75, 2.05, -.16, 0, 0), color: LEATHER_DARK, palette: 0})
  parts.push({geo: new T.BoxGeometry(.52, .36, .3), matrix: mat(.72, -13.42, 2.42, -.16, 0, 0), color: BRONZE, palette: 0})
  parts.push({geo: new T.BoxGeometry(3.05, .28, .55), matrix: mat(0, -14.05, -1.22, .18, 0, 0), color: LEATHER_LIGHT, palette: 0})
  return partGeo(parts)
}

function makeSwaddle() {
  const parts = []
  // 背带布兜里的襁褓，圆润包裹、前襟交叠，不再贴地拖行。
  parts.push({
    geo: loft([
      {y: .25, rx: .85, rz: 1.02}, {y: .95, rx: 2.35, rz: 2.2},
      {y: 2.2, rx: 3.35, rz: 3.12}, {y: 4.5, rx: 3.68, rz: 3.4},
      {y: 7.2, rx: 3.62, rz: 3.34}, {y: 9.55, rx: 3.28, rz: 3.0},
      {y: 11.45, rx: 2.66, rz: 2.42}, {y: 12.5, rx: 1.55, rz: 1.46}
    ], 12, {fold: .058, lobes: 7}),
    matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade
  })
  // 包裹布带与交叠前襟
  parts.push({geo: new T.TorusGeometry(3.5, .4, 5, 16).rotateX(Math.PI * .5), matrix: mat(0, 3.5, 0, 0, 0, .05), color: CLOTH_MID, palette: 1, shade: clothShade})
  parts.push({geo: new T.TorusGeometry(3.58, .36, 5, 16).rotateX(Math.PI * .5), matrix: mat(0, 6.65, 0, .04, 0, -.05), color: TRIM, palette: 0, shade: clothShade})
  parts.push({geo: new T.TorusGeometry(3.22, .38, 5, 16).rotateX(Math.PI * .5), matrix: mat(0, 9.4, 0, 0, 0, .04), color: CLOTH_MID, palette: 1, shade: clothShade})
  parts.push({geo: new T.BoxGeometry(1.88, 6.2, .4), matrix: mat(-1.05, 5.35, 3.12, .1, 0, .28), color: CLOTH_MID, palette: 1, shade: clothShade})
  parts.push({geo: new T.BoxGeometry(1.86, 6.05, .4), matrix: mat(1.0, 5.2, 3.2, .08, 0, -.26), color: CLOTH_WHITE, palette: 1, shade: clothShade})
  // 兜帽外壳、帽檐与婴儿脸
  parts.push({
    geo: loft([
      {y: 11.35, rx: 3.12, rz: 2.55, cz: -.12}, {y: 12.65, rx: 3.42, rz: 2.86, cz: -.26},
      {y: 14.15, rx: 3.38, rz: 2.92, cz: -.3}, {y: 15.45, rx: 2.82, rz: 2.48, cz: -.34},
      {y: 16.32, rx: 1.48, rz: 1.36, cz: -.34}
    ], 14, {fold: .032, lobes: 6, arc: Math.PI * 1.46, arcStart: Math.PI * .28}),
    matrix: ID, color: CLOTH_MID, palette: 1, shade: clothShade
  })
  parts.push({geo: new T.TorusGeometry(2.82, .58, 6, 16), matrix: mat(0, 14.2, 2.52, .06, 0, 0, 1, 1.06, .86), color: TRIM, palette: 0, shade: clothShade})
  parts.push({geo: new T.SphereGeometry(2.44, 12, 9), matrix: mat(0, 14.12, 1.2, 0, 0, 0, .96, 1.06, .98), color: SKIN, palette: 0, shade: skinShade})
  parts.push({geo: new T.SphereGeometry(.74, 6, 4), matrix: mat(-1.12, 13.5, 3.12, 0, 0, 0, 1, .82, .5), color: SKIN_WARM, palette: 0, shade: skinShade})
  parts.push({geo: new T.SphereGeometry(.74, 6, 4), matrix: mat(1.12, 13.5, 3.12, 0, 0, 0, 1, .82, .5), color: SKIN_WARM, palette: 0, shade: skinShade})
  parts.push({geo: new T.SphereGeometry(.27, 6, 4), matrix: mat(-.86, 14.02, 3.5, 0, 0, 0, 1, 1.15, .5), color: EYE, palette: 0})
  parts.push({geo: new T.SphereGeometry(.27, 6, 4), matrix: mat(.86, 14.02, 3.5, 0, 0, 0, 1, 1.15, .5), color: EYE, palette: 0})
  parts.push({geo: new T.SphereGeometry(.25, 6, 4), matrix: mat(0, 13.5, 3.6, 0, 0, 0, .95, .82, .9), color: SKIN, palette: 0, shade: skinShade})
  parts.push({geo: new T.SphereGeometry(.34, 6, 4), matrix: mat(0, 12.9, 3.38, 0, 0, 0, 1.25, .34, .34), color: LIP, palette: 0})
  // 额前胎发
  addLock(parts, [-.72, 15.5, 2.22], [-.95, 14.8, 3.15], .34, HAIR0, {flat: .8, taper: .18, bend: .14})
  addLock(parts, [.05, 15.6, 2.28], [.5, 14.76, 3.18], .32, HAIR0, {flat: .8, taper: .18, bend: .12})
  addLock(parts, [.75, 15.35, 2.15], [.98, 14.85, 3.02], .27, HAIR0, {flat: .8, taper: .2})
  // 从包被里探出的小手
  parts.push({geo: new T.TorusGeometry(1.08, .32, 5, 12), matrix: mat(2.52, 10.25, 2.18, .2, 0, -.45), color: TRIM, palette: 0, shade: clothShade})
  parts.push({geo: new T.SphereGeometry(.6, 7, 5), matrix: mat(2.55, 10.68, 2.48, .2, 0, -.3, 1.02, 1.12, .82), color: SKIN, palette: 0, shade: skinShade})
  return partGeo(parts)
}

function makeCarrier() {
  // 以母亲脚下地面为原点的布兜与背带，跟随 p.ang 与地形，包裹住襁褓背面。
  const parts = []
  parts.push({
    geo: loft([
      {y: 21.2, rx: 6.85, rz: 5.15}, {y: 24.5, rx: 7.3, rz: 5.45},
      {y: 28.8, rx: 7.05, rz: 5.28}, {y: 33.2, rx: 7.32, rz: 5.46},
      {y: 37.6, rx: 7.85, rz: 5.6}, {y: 41.2, rx: 7.55, rz: 5.3},
      {y: 43.2, rx: 5.65, rz: 4.4}
    ], 14, {fold: .036, lobes: 7, arc: Math.PI * .80, arcStart: Math.PI * .60}),
    matrix: ID, color: CLOTH_DARK, palette: 1, shade: clothShade
  })
  // 背后兜底与上沿的包边滚条，只环住后背，不做整圈硬环
  parts.push({
    geo: loft([
      {y: 21.85, rx: 7.18, rz: 5.32}, {y: 22.35, rx: 7.38, rz: 5.47}, {y: 22.85, rx: 7.18, rz: 5.32}
    ], 14, {arc: Math.PI * .82, arcStart: Math.PI * .59}),
    matrix: ID, color: TRIM, palette: 0, shade: clothShade
  })
  parts.push({
    geo: loft([
      {y: 42.1, rx: 7.72, rz: 5.52}, {y: 42.55, rx: 7.94, rz: 5.68}, {y: 43.05, rx: 7.62, rz: 5.46}
    ], 14, {arc: Math.PI * .82, arcStart: Math.PI * .59}),
    matrix: ID, color: TRIM, palette: 0, shade: clothShade
  })
  // 绕过双肩的背带，把布兜固定在成人肩背与胸前
  for (const s of [-1, 1]) {
    addBand(parts, [
      [s * 2.2, 42.4, -4.35], [s * 3.4, 44.6, -2.65], [s * 4.15, 45.25, -.6],
      [s * 4.1, 43.5, 2.0], [s * 3.35, 36.8, 4.62], [s * 4.0, 30.2, 4.1],
      [s * 5.75, 26.2, 1.0], [s * 5.8, 24.2, -2.4], [s * 3.55, 23.4, -4.85]
    ], 1.05, .28, CLOTH_MID, {palette: 1, shade: clothShade})
    // 背带在肩头的小结
    parts.push({geo: new T.SphereGeometry(.9, 6, 4), matrix: mat(s * 4.15, 45.15, -.55, 0, 0, 0, 1.1, .72, 1.05), color: CLOTH_MID, palette: 1, shade: clothShade})
  }
  return partGeo(parts)
}

// 远景儿童简版着衣网格：保留袍服、头型、四肢活动与襁褓轮廓，大幅降低分段与发束数量。
function makeBodyLow() {
  const parts = [
    {geo: loft([
      {y: -8.9, rx: 7.45, rz: 5.35}, {y: -2.2, rx: 6.0, rz: 4.4},
      {y: 5.6, rx: 5.82, rz: 4.16}, {y: 10.35, rx: 4.25, rz: 3.22}
    ], 7, {fold: .035, lobes: 5}), matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade},
    {geo: loft([{y: .55, rx: 5.5, rz: 4.1}, {y: 2.15, rx: 5.5, rz: 4.1}], 7, {}), matrix: ID, color: LEATHER, palette: 0, shade: clothShade},
    {geo: loft([
      {y: 6.55, rx: 7.05, rz: 4.96, cz: -.15}, {y: 9.65, rx: 6.55, rz: 4.6},
      {y: 11.5, rx: 3.4, rz: 2.95}
    ], 7, {fold: .03, lobes: 4, arc: Math.PI * 1.44, arcStart: Math.PI * .28}), matrix: ID, color: CLOTH_DARK, palette: 1, shade: clothShade}
  ]
  return partGeo(parts)
}

function makeHeadLow(female, hairColor) {
  const parts = [
    {geo: loft([
      {y: -4.4, rx: 1.6, rz: 1.9, cz: .45}, {y: -2.5, rx: 3.45, rz: 3.2, cz: .2},
      {y: -.4, rx: 4.4, rz: 3.95, cz: .02}, {y: 2.2, rx: 4.36, rz: 3.86, cz: -.1},
      {y: 4.2, rx: 3.1, rz: 2.9, cz: -.2}, {y: 5.02, rx: .62, rz: .62, cz: -.22}
    ], 7, {}), matrix: ID, color: SKIN, palette: 0, shade: skinShade},
    {geo: loft([
      {y: female ? -4.05 : -3.35, rx: 2.95, rz: 1.75, cz: -1.14},
      {y: -1.2, rx: 4.25, rz: 2.95, cz: -.82},
      {y: 1.2, rx: 4.78, rz: 3.64, cz: -.58},
      {y: 3.45, rx: 4.32, rz: 3.32, cz: -.46},
      {y: 5.05, rx: 1.2, rz: 1.1, cz: -.35}
    ], 7, {fold: .04, lobes: 4, arc: Math.PI * 1.08, arcStart: Math.PI * .46}), matrix: ID, color: hairColor, palette: 0, shade: hairShade}
  ]
  if (female) {
    parts.push({geo: loft([{y: 1.2, rx: 1.15, rz: 1.05, cx: 3.65, cz: -1.9}, {y: -3.4, rx: .95, rz: .9, cx: 4.0, cz: -2.2}, {y: -6.1, rx: .45, rz: .42, cx: 4.0, cz: -2.26}], 5, {fold: 0}), matrix: ID, color: hairColor, palette: 0, shade: hairShade})
    parts.push({geo: loft([{y: 1.2, rx: 1.15, rz: 1.05, cx: -3.65, cz: -1.9}, {y: -3.4, rx: .95, rz: .9, cx: -4.0, cz: -2.2}, {y: -6.1, rx: .45, rz: .42, cx: -4.0, cz: -2.26}], 5, {fold: 0}), matrix: ID, color: hairColor, palette: 0, shade: hairShade})
  }
  return partGeo(parts)
}

function makeArmLow() {
  return partGeo([
    {geo: loft([
      {y: 1.35, rx: .8, rz: .8}, {y: -.85, rx: 2.45, rz: 2.25},
      {y: -5.5, rx: 2.2, rz: 2.08}, {y: -10.7, rx: 1.9, rz: 1.82},
      {y: -14.6, rx: .9, rz: .78, cz: 2.02}
    ], 5, {fold: .025, lobes: 4}), matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade}
  ])
}

function makeThighLow() {
  return partGeo([
    {geo: loft([
      {y: 1.15, rx: 2.85, rz: 2.95}, {y: -3.6, rx: 2.85, rz: 2.78},
      {y: -8.2, rx: 2.45, rz: 2.35}, {y: -12.55, rx: 2.08, rz: 2.0}
    ], 5, {fold: .025, lobes: 4}), matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade}
  ])
}

function makeShinLow() {
  return partGeo([
    {geo: loft([
      {y: .8, rx: 2.04, rz: 1.98}, {y: -3.6, rx: 2.0, rz: 1.94},
      {y: -7.2, rx: 2.15, rz: 2.05}, {y: -11.2, rx: 1.82, rz: 1.82},
      {y: -13.1, rx: 1.55, rz: 1.62, cz: 1.2}
    ], 5, {fold: .02, lobes: 4}), matrix: ID, color: LEATHER, palette: 0, shade: clothShade}
  ])
}

function makeSwaddleLow() {
  return partGeo([
    {geo: loft([
      {y: .25, rx: .9, rz: 1.05}, {y: 2.2, rx: 3.35, rz: 3.12},
      {y: 7.2, rx: 3.62, rz: 3.34}, {y: 11.45, rx: 2.66, rz: 2.42},
      {y: 12.6, rx: 1.5, rz: 1.42}
    ], 6, {fold: .045, lobes: 4}), matrix: ID, color: CLOTH_WHITE, palette: 1, shade: clothShade},
    {geo: loft([
      {y: 11.35, rx: 3.12, rz: 2.55, cz: -.12}, {y: 13.2, rx: 3.4, rz: 2.88, cz: -.28},
      {y: 15.45, rx: 2.82, rz: 2.48, cz: -.34}, {y: 16.32, rx: 1.48, rz: 1.36, cz: -.34}
    ], 6, {fold: .03, lobes: 4, arc: Math.PI * 1.46, arcStart: Math.PI * .28}), matrix: ID, color: CLOTH_MID, palette: 1, shade: clothShade},
    {geo: new T.SphereGeometry(2.2, 5, 4), matrix: mat(0, 14.1, 1.25, 0, 0, 0, .96, 1.06, .98), color: SKIN, palette: 0, shade: skinShade}
  ])
}

function makeCarrierLow() {
  return partGeo([
    {geo: loft([
      {y: 21.2, rx: 6.85, rz: 5.15}, {y: 28.8, rx: 7.05, rz: 5.28},
      {y: 37.6, rx: 7.85, rz: 5.6}, {y: 43.2, rx: 5.65, rz: 4.4}
    ], 7, {fold: .03, lobes: 4, arc: Math.PI * .80, arcStart: Math.PI * .60}), matrix: ID, color: CLOTH_DARK, palette: 1, shade: clothShade}
  ])
}

// 实例化材质只做一次 shader 注入：布料区域乘以家庭主色，皮肤皮革保持原色。
function paletteMaterial(opts, key) {
  const m = new T.MeshStandardMaterial(opts)
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPalette;')
      .replace('#include <color_vertex>', `
#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aPalette );
#endif
`)
  }
  m.customProgramCacheKey = () => key
  return m
}

function hashId(id) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0
  return h
}
function heightOf(age) {
  if (age <= 3) return 13 + age * 7 / 3
  return 20 + Math.min(18, age - 3) / 15 * (REF_H - 20)
}

export function createChildArt(root) {
  const matPalette = paletteMaterial({vertexColors: true, roughness: .92, metalness: .02, side: T.DoubleSide}, 'childPalette')
  const matHead = new T.MeshStandardMaterial({vertexColors: true, roughness: .9, metalness: .01, side: T.DoubleSide})
  const bodyG = makeBody()
  const headShapes = [
    [makeHead(false, HAIR0), makeHead(false, HAIR1)],
    [makeHead(true, HAIR0), makeHead(true, HAIR1)]
  ]
  const armG = makeArm(), thighG = makeThigh(), shinG = makeShin()
  const swaddleG = makeSwaddle(), carrierG = makeCarrier()
  const lowBodyG = makeBodyLow()
  const lowHeadShapes = [
    [makeHeadLow(false, HAIR0), makeHeadLow(false, HAIR1)],
    [makeHeadLow(true, HAIR0), makeHeadLow(true, HAIR1)]
  ]
  const lowArmG = makeArmLow(), lowThighG = makeThighLow(), lowShinG = makeShinLow()
  const lowSwaddleG = makeSwaddleLow(), lowCarrierG = makeCarrierLow()
  const meshes = []
  function inst(geo, material, name, capacity = CAP, cast = true) {
    const m = new T.InstancedMesh(geo, material, capacity)
    m.name = name
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    m.castShadow = cast
    m.receiveShadow = true
    m.frustumCulled = false
    m.count = 0
    m.visible = false
    root.add(m)
    m.setColorAt(0, new T.Color(1, 1, 1))
    meshes.push(m)
    return m
  }
  const body = inst(bodyG, matPalette, 'childArt_body')
  const heads = [
    [inst(headShapes[0][0], matHead, 'childArt_headM0'), inst(headShapes[0][1], matHead, 'childArt_headM1')],
    [inst(headShapes[1][0], matHead, 'childArt_headF0'), inst(headShapes[1][1], matHead, 'childArt_headF1')]
  ]
  const arm = inst(armG, matPalette, 'childArt_arm', LIMB_CAP)
  const thigh = inst(thighG, matPalette, 'childArt_thigh', LIMB_CAP)
  const shin = inst(shinG, matPalette, 'childArt_shin', LIMB_CAP)
  const swaddle = inst(swaddleG, matPalette, 'childArt_swaddle')
  const carrier = inst(carrierG, matPalette, 'childArt_carrier')
  // 远景简版实例（不投射阴影，靠近观察仍用回原高清网格）。
  const lowBody = inst(lowBodyG, matPalette, 'childArt_bodyLow', CAP, false)
  const lowHeads = [
    [inst(lowHeadShapes[0][0], matHead, 'childArt_headM0Low', CAP, false), inst(lowHeadShapes[0][1], matHead, 'childArt_headM1Low', CAP, false)],
    [inst(lowHeadShapes[1][0], matHead, 'childArt_headF0Low', CAP, false), inst(lowHeadShapes[1][1], matHead, 'childArt_headF1Low', CAP, false)]
  ]
  const lowArm = inst(lowArmG, matPalette, 'childArt_armLow', LIMB_CAP, false)
  const lowThigh = inst(lowThighG, matPalette, 'childArt_thighLow', LIMB_CAP, false)
  const lowShin = inst(lowShinG, matPalette, 'childArt_shinLow', LIMB_CAP, false)
  const lowSwaddle = inst(lowSwaddleG, matPalette, 'childArt_swaddleLow', CAP, false)
  const lowCarrier = inst(lowCarrierG, matPalette, 'childArt_carrierLow', CAP, false)

  const states = new Map()
  const base = new T.Matrix4(), stand = new T.Matrix4(), hip = new T.Matrix4(), bodyRot = new T.Matrix4()
  const local = new T.Matrix4(), tmp = new T.Matrix4(), yawM = new T.Matrix4(), sizeM = new T.Matrix4()
  const out = new T.Matrix4(), col = new T.Color(), headCol = new T.Color(), palCol = new T.Color()
  const mA = new T.Matrix4(), mB = new T.Matrix4(), mC = new T.Matrix4(), mS = new T.Matrix4()
  const pStand = new T.Matrix4(), pYaw = new T.Matrix4(), pScale = new T.Matrix4(), pLocal = new T.Matrix4()
  const parentE = new T.Vector3(), parentN = new T.Vector3(), parentF = new T.Vector3(), parentP = new T.Vector3()
  const viewP = new T.Vector3()
  let frame = 0, lastTime = -1, lastLive = -1, pruneAt = 0, lastTribe = null
  let frameMs = 16.7, lastPerf = 0, childPressure = 0
  let focusChildId = null, childClose = false, closeDepth = .55
  function farChildAt(x, y, hash, id) {
    // 被跟随的儿童始终用高精度网格。
    if (id && id === focusChildId) return false
    if (childPressure <= 0) return false
    const sy = Math.sin(y), cy = Math.cos(y)
    viewP.set(Math.sin(x) * cy, sy, Math.cos(x) * cy)
    if (root?.quaternion) viewP.applyQuaternion(root.quaternion)
    // 近景时靠近镜头的儿童保持高精度，背面与远处仍沿用现有降面。
    if (childClose && viewP.z >= closeDepth) return false
    const nearBias = Math.max(0, viewP.z) * .18
    return (hash % 1000) / 1000 < childPressure * 1.5 - nearBias
  }

  // 每个母亲的婴幼儿槽位计数，预先分配为定长数组，避免逐帧对象垃圾。
  let slotCap = 0, infMark = new Int32Array(0), infCount = new Int32Array(0), slotMark = new Int32Array(0), slotNum = new Int32Array(0)
  let carryMark = new Int32Array(0)
  function ensureSlots(n) {
    if (n <= slotCap) return
    slotCap = Math.max(64, n)
    infMark = new Int32Array(slotCap)
    infCount = new Int32Array(slotCap)
    slotMark = new Int32Array(slotCap)
    slotNum = new Int32Array(slotCap)
    carryMark = new Int32Array(slotCap)
  }

  function reset() {
    for (const m of meshes) { m.count = 0; m.visible = false }
    lastLive = -1
  }
  function stamp(mesh, m, tint) {
    const capacity = mesh.instanceMatrix.count
    if (mesh.count >= capacity) return
    const i = mesh.count++
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, tint)
  }
  function hideAll() {
    for (const m of meshes) { m.count = 0; m.visible = false }
  }
  function setStand(target, x, y, yaw, size) {
    const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y)
    E.set(cx, 0, -sx)
    N.set(sx * cy, sy, cx * cy)
    F.crossVectors(E, N)
    P.copy(N).multiplyScalar(1.0106)
    base.makeBasis(E, N, F)
    base.setPosition(P)
    euler.set(0, yaw, 0)
    yawM.makeRotationFromEuler(euler)
    sizeM.makeScale(size, size, size)
    return target.copy(base).multiply(yawM).multiply(sizeM)
  }
  function paletteFor(hash) {
    const idx = hash % FAMILY_COLORS.length
    const bright = .92 + .15 * (((hash >>> 8) % 17) / 17)
    palCol.set(FAMILY_COLORS[idx]).multiplyScalar(bright)
    return idx
  }

  return function updateChildren(t, time) {
    frame++
    const perfNow = typeof performance !== 'undefined' ? performance.now() : 0
    if (perfNow && lastPerf) frameMs += (Math.min(80, Math.max(0, perfNow - lastPerf)) - frameMs) * .06
    if (perfNow) lastPerf = perfNow
    const list = t?.family?.children
    if (!list || !list.length) {
      if (lastLive !== 0 || body.visible) hideAll()
      lastLive = 0; lastTime = time
      return 0
    }
    reset()
    if (t !== lastTribe) { states.clear(); lastTribe = t; lastTime = time }
    const dt = lastTime >= 0 ? Math.max(0, Math.min(.25, time - lastTime)) : 0
    lastTime = time
    const paused = dt <= 1e-6
    const parentList = t.people || []
    ensureSlots(parentList.length + 1)
    const childCap = Math.min(CAP, Math.max(0, 480 - Math.min(parentList.length, 480)))
    const tl = t?.timeline
    const speed = Math.max(Number(tl?.speed) || 0, Number(tl?.actual) || 0)
    const jumping = !!tl?.jumping
    const totalPop = parentList.length + list.length
    const zoom = root?.scale ? root.scale.x / .41 : 1
    const ud = root?.userData
    focusChildId = typeof ud?.childFocusId === 'string' ? ud.childFocusId : null
    childClose = ud?.childClose === true
    closeDepth = Math.max(.35, Math.min(.86, 1 - 1.6 / Math.max(1.5, zoom)))
    let pressure = 0
    if (jumping) pressure += .35
    if (speed >= 100) pressure += .35
    else if (speed >= 10) pressure += .18
    if (totalPop >= 360) pressure += .25
    else if (totalPop >= 260) pressure += .14
    else if (totalPop >= 180) pressure += .07
    if (list.length >= 64) pressure += .42
    else if (list.length >= 32) pressure += .2
    else if (list.length >= 16) pressure += .08
    if (frameMs > 20) pressure += Math.min(1, (frameMs - 19) / 26) * .45
    else if (frameMs > 17.5) pressure += .08
    childPressure = Math.max(0, Math.min(1, pressure)) * Math.max(0, Math.min(1, (3.2 - zoom) / 1.4))

    // 先统计每位母亲背上的婴幼儿数量，便于一个或两个孩子的槽位稳定排布。
    for (let n = 0; n < list.length; n++) {
      const c = list[n]
      if (!c || typeof c.id !== 'string') continue
      const age = Math.max(0, Math.min(17.99, Number.isFinite(c.age) ? c.age : 0))
      if (age >= 3) continue
      const momIdx = Array.isArray(c.parents) ? c.parents[0] : null
      if (!Number.isInteger(momIdx) || momIdx < 0 || momIdx >= slotCap) continue
      if (infMark[momIdx] !== frame) { infMark[momIdx] = frame; infCount[momIdx] = 0 }
      infCount[momIdx]++
    }

    let live = 0
    for (let n = 0; n < list.length && live < childCap; n++) {
      const c = list[n]
      if (!c || typeof c.id !== 'string') continue
      const age = Math.max(0, Math.min(17.99, Number.isFinite(c.age) ? c.age : 0))
      const hash = hashId(c.id)
      const momIdx = Array.isArray(c.parents) ? c.parents[0] : null
      const dadIdx = Array.isArray(c.parents) ? c.parents[1] : null
      const mom = momIdx != null ? parentList[momIdx] : null
      const dad = dadIdx != null ? parentList[dadIdx] : null
      const infant = age < 3
      const familySource = mom?.life?.id || (momIdx != null ? 'A' + momIdx : '') || dad?.life?.id || c.id
      const famHash = hashId(String(familySource))
      const paletteIdx = paletteFor(famHash)
      const hairVariant = (famHash >>> 5) & 1

      if (infant) {
        // 婴幼儿坐进母亲背后的布兜，以母亲脚下地表为基准，随 p.ang 与地形一同转动。
        let anchor = mom && Number.isFinite(mom.x) && Number.isFinite(mom.y) ? mom : dad
        if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
          const pos = childPosition(t, c)
          if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue
          const s = heightOf(age) / 18
          const farInf = farChildAt(pos.x, pos.y, hash, c.id)
          setStand(stand, pos.x, pos.y, (hash % 360) * .0174, .001)
          euler.set(0, 0, .03 * Math.sin(time * 1.3 + (hash % 13)))
          local.makeRotationFromEuler(euler)
          mS.makeScale(s, s, s)
          out.copy(stand).multiply(local).multiply(mS)
          stamp(farInf ? lowSwaddle : swaddle, out, palCol)
          live++
          continue
        }
        const aIdx = anchor === mom && Number.isInteger(momIdx) && momIdx >= 0 && momIdx < slotCap ? momIdx : (Number.isInteger(dadIdx) && dadIdx >= 0 && dadIdx < slotCap ? dadIdx : -1)
        let slot = 0, siblings = 1
        if (aIdx >= 0) {
          siblings = Math.max(1, infCount[aIdx] || 1)
          if (slotMark[aIdx] !== frame) { slotMark[aIdx] = frame; slotNum[aIdx] = 0 }
          slot = slotNum[aIdx]++ % 3
        }
        const pang = Number.isFinite(anchor.ang) ? anchor.ang : 0
        const pSize = .001
        const farInf = farChildAt(anchor.x, anchor.y, hash, c.id)
        setStand(pStand, anchor.x, anchor.y, pang, pSize)
        // 每位带孩子的母亲只画一次布兜背带
        if (aIdx >= 0) {
          if (carryMark[aIdx] !== frame) {
            carryMark[aIdx] = frame
            stamp(farInf ? lowCarrier : carrier, pStand, palCol)
          }
        } else {
          stamp(farInf ? lowCarrier : carrier, pStand, palCol)
        }
        let cxOff = 0, cyOff = 25.9, czOff = -9.05, rock = 0
        if (siblings === 2) {
          if (slot === 0) { cxOff = -3.72; cyOff = 26.7; czOff = -9.0; rock = -.05 }
          else { cxOff = 3.72; cyOff = 25.1; czOff = -9.35; rock = .05 }
        } else if (siblings >= 3) {
          if (slot === 0) { cxOff = -3.85; cyOff = 27.4; czOff = -9.0; rock = -.06 }
          else if (slot === 1) { cxOff = 3.85; cyOff = 26.2; czOff = -9.3; rock = .06 }
          else { cxOff = 0; cyOff = 20.9; czOff = -9.05; rock = 0 }
        }
        const sway = .026 * Math.sin(time * 1.45 + (hash % 31) * .1)
        const nod = .02 * Math.sin(time * 1.15 + (hash % 19) * .17)
        pLocal.makeTranslation(cxOff, cyOff, czOff)
        // 襁褓迎面朝外，绕母亲背后的朝向转动
        euler.set(nod, Math.PI, rock + sway)
        local.makeRotationFromEuler(euler)
        mS.makeScale(.99, .99, .99)
        out.copy(pStand).multiply(pLocal).multiply(local).multiply(mS)
        stamp(farInf ? lowSwaddle : swaddle, out, palCol)
        live++
        continue
      }

      const pos = childPosition(t, c)
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue
      const x = pos.x, y = pos.y
      const farLod = farChildAt(x, y, hash, c.id)
      const h = heightOf(age)
      const col4 = col.set(FAMILY_COLORS[paletteIdx])
      col4.multiplyScalar(.92 + .15 * (((hash >>> 8) % 17) / 17))
      let st = states.get(c.id)
      if (!st) {
        st = {px: x, py: y, has: false, gw: 0, phase: (hash % 628) / 100, yaw: (hash % 360) * .0174, hasYaw: false, look: 0, last: frame}
        states.set(c.id, st)
      }
      st.last = frame
      // 位移与步态：按实际地表位移驱动，停步时平滑收势
      if (!st.has) {
        st.px = x; st.py = y; st.has = true
      } else if (!paused) {
        const dx = Math.atan2(Math.sin(x - st.px), Math.cos(x - st.px)) * Math.cos(y)
        const dy = y - st.py, dist = Math.hypot(dx, dy)
        st.px = x; st.py = y
        if (dist < .12 && dt > 1e-5) {
          const speed = dist / dt
          const want = Math.max(0, Math.min(1, (speed - .001) / .022))
          st.gw += (want - st.gw) * (1 - Math.exp(-dt * 8))
          if (st.gw < .003) st.gw = 0
          if (speed > .001 && dist > 1e-5) {
            const target = Math.atan2(dx, -dy)
            if (!st.hasYaw) { st.yaw = target; st.hasYaw = true }
            else {
              const da = Math.atan2(Math.sin(target - st.yaw), Math.cos(target - st.yaw))
              const lim = 6.4 * dt
              st.yaw += Math.max(-lim, Math.min(lim, da * (1 - Math.exp(-dt * 9))))
            }
            const stride = Math.max(.011, .029 * Math.max(.38, h / REF_H))
            st.phase += dist / stride * Math.PI * .88
          }
        } else {
          st.gw *= Math.exp(-dt * 8)
          if (st.gw < .003) st.gw = 0
        }
      }

      // 跟随学习时选择最近的双亲之一，头部平滑转向那位家长
      let nearParent = false, parentYaw = 0, nearDist = Infinity
      if (mom && Number.isFinite(mom.x) && Number.isFinite(mom.y)) {
        const dpx = Math.atan2(Math.sin(mom.x - x), Math.cos(mom.x - x)) * Math.cos(y), dpy = mom.y - y
        const d = Math.hypot(dpx, dpy)
        if (d < .078) { nearDist = d; nearParent = true; parentYaw = Math.atan2(dpx, -dpy) }
      }
      if (dad && Number.isFinite(dad.x) && Number.isFinite(dad.y)) {
        const dpx = Math.atan2(Math.sin(dad.x - x), Math.cos(dad.x - x)) * Math.cos(y), dpy = dad.y - y
        const d = Math.hypot(dpx, dpy)
        if (d < .078 && d < nearDist) { nearParent = true; parentYaw = Math.atan2(dpx, -dpy) }
      }
      if (!paused) {
        let lookTarget = .12 * Math.sin(time * .55 + (hash % 23) * .13) * (1 - st.gw)
        if (nearParent && st.gw < .35) {
          const rel = Math.atan2(Math.sin(parentYaw - st.yaw), Math.cos(parentYaw - st.yaw))
          lookTarget = Math.max(-.62, Math.min(.62, rel))
          const lim = 1.8 * dt
          st.yaw += Math.max(-lim, Math.min(lim, rel * (1 - Math.exp(-dt * 2.5))))
          st.hasYaw = true
        }
        st.look += (lookTarget - st.look) * (1 - Math.exp(-dt * 4.5))
      }

      const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y)
      E.set(cx, 0, -sx)
      N.set(sx * cy, sy, cx * cy)
      F.crossVectors(E, N)
      P.copy(N).multiplyScalar(1.0106)
      base.makeBasis(E, N, F)
      base.setPosition(P)
      const size = .001 * (.975 + .05 * Math.sin((hash % 1000) * .01 + n))
      const yaw = st.yaw + .045 * Math.sin(time * .7 + hash % 7)
      euler.set(0, yaw, 0)
      yawM.makeRotationFromEuler(euler)
      sizeM.makeScale(size, size, size)
      stand.copy(base).multiply(yawM).multiply(sizeM)

      const progress = Math.max(0, (age - 3) / 15)
      const hs = .72 + .28 * progress
      const bodyScale = Math.max(.2, (h - hs * REF_HEAD_R) / REF_HEAD)
      const width = bodyScale * (1.25 - .25 * progress)
      const limbW = width * .9
      const hipBaseY = REF_HIP * bodyScale
      const gw = st.gw
      const wave = Math.sin(st.phase)
      const other = Math.cos(st.phase)
      const learn = nearParent && gw < .35 ? 1 - gw / .35 : 0
      const gesture = Math.sin(time * 1.7 + (hash % 53) * .19)
      const gesture2 = Math.sin(time * 2.3 + (hash % 29) * .31)

      // 双腿步态：大腿摆动、摆动相屈膝抬脚，支撑相小腿回正让靴底贴地
      const legAmp = .36 * gw
      const swingAbs = Math.abs(wave) * legAmp
      const bobBase = LEG_THIGH * (1 - Math.cos(swingAbs)) + LEG_SHIN * (1 - Math.cos(.25 * swingAbs))
      const bob = -bobBase * .78 * bodyScale
      const lean = .055 + .055 * wave * gw + .05 * learn + .018 * other * gw + .012 * learn * gesture
      const twist = .045 * wave * gw + .016 * learn * gesture * .5
      const nod = .04 * Math.sin(time * 1.3 + (hash % 17) * .2) * (1 - gw) + .085 * learn * gesture2
      const headYaw = st.look + .05 * Math.sin(time * .8 + (hash % 11) * .2) * (1 - learn)

      local.makeTranslation(0, hipBaseY + bob, 0)
      hip.multiplyMatrices(stand, local)
      euler.set(lean, twist, .022 * wave * gw)
      local.makeRotationFromEuler(euler)
      bodyRot.multiplyMatrices(hip, local)

      // 躯干与短袍
      local.makeScale(width, bodyScale, width)
      out.multiplyMatrices(bodyRot, local)
      stamp(farLod ? lowBody : body, out, col4)

      // 手臂：与对侧腿同向摆动，学习时抬手比划
      const armAmp = .44 * gw
      const learnArm = learn * (.16 + .17 * Math.max(0, gesture))
      for (const s of [-1, 1]) {
        const side = s > 0 ? 1 : -1
        const uArm = st.phase + (s > 0 ? Math.PI : 0)
        let ax = -armAmp * Math.sin(uArm) + .03 * (1 - gw) * Math.sin(time * 1.1 + side)
        let az = side * (.09 + .025 * other * gw + .02 * Math.sin(time * 1.5 + side))
        if (learn) {
          if (side > 0) {
            ax += -learnArm - .14 * learn
            az += learn * (.2 + .07 * gesture2)
          } else {
            ax += -learn * (.05 + .07 * Math.max(0, -gesture))
            az += -learn * .13
          }
        }
        euler.set(ax, 0, az)
        local.makeRotationFromEuler(euler)
        local.scale(scale.set(limbW, bodyScale, limbW))
        tmp.makeTranslation(s * 5.28 * width, 9.78 * bodyScale, .12 * width)
        out.multiplyMatrices(bodyRot, tmp).multiply(local)
        stamp(farLod ? lowArm : arm, out, col4)
      }

      // 双腿：左右反相，摆动相屈膝抬脚，支撑相小腿接近垂直
      const legW = width * .95
      for (const s of [-1, 1]) {
        const u = st.phase + (s > 0 ? Math.PI : 0)
        const a = legAmp * Math.sin(u)
        const swing = Math.max(0, -Math.cos(u))
        const sw = swing * swing * gw
        const cTarget = a * .25 * (1 - swing) + (a + .82 * sw) * swing
        const knee = cTarget - a
        mA.makeTranslation(s * 3.12 * width, 0, 0)
        mC.makeRotationFromEuler(euler.set(a, 0, s * .035 * gw))
        mS.makeScale(legW, bodyScale, legW)
        out.copy(hip).multiply(mA).multiply(mC).multiply(mS)
        stamp(farLod ? lowThigh : thigh, out, col4)
        tmp.makeTranslation(0, -LEG_THIGH * bodyScale, 0)
        mB.makeRotationFromEuler(euler.set(knee, 0, 0))
        out.copy(hip).multiply(mA).multiply(mC).multiply(tmp).multiply(mB).multiply(mS)
        stamp(farLod ? lowShin : shin, out, col4)
      }

      // 头部与颈部衔接，随身体前倾并转向最近家长
      euler.set(nod, headYaw, .022 * wave * gw)
      local.makeRotationFromEuler(euler)
      local.scale(scale.set(hs, hs, hs))
      tmp.makeTranslation(0, (REF_HEAD - REF_HIP) * bodyScale, .28 * bodyScale)
      out.multiplyMatrices(bodyRot, tmp).multiply(local)
      const hb = .95 + .08 * (((hash >>> 11) % 9) / 9)
      headCol.setRGB(hb, hb, hb)
      const sexRow = farLod ? (c.sex === 'f' ? lowHeads[1] : lowHeads[0]) : (c.sex === 'f' ? heads[1] : heads[0])
      stamp(sexRow[hairVariant], out, headCol)
      live++
    }
    // 清理已经成年的孩子状态（低频执行，不产生逐帧垃圾）
    if (frame >= pruneAt) {
      pruneAt = frame + 180
      if (states.size > list.length) {
        const alive = new Set()
        for (const c of list) if (c?.id) alive.add(c.id)
        for (const id of states.keys()) if (!alive.has(id)) states.delete(id)
      }
    }
    for (const m of meshes) {
      m.visible = m.count > 0
      if (m.visible) {
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
      }
    }
    lastLive = live
    return live
  }
}
