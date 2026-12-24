// 《潮生纪》· 西北欧城邦高地风格四坡石板屋顶
// 仅负责 hip 屋面。陡直四坡、深蓝靛灰矩形叠片、风化铜脊盖、厚直木檐。
// 纯几何生成，不依赖 three / buildingArt，所有三角面按向上或向外绕序提交。
const PI = Math.PI
const TAU = PI * 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ]
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2])
  if (l < 1e-10) return [0, 1, 0]
  return [v[0] / l, v[1] / l, v[2] / l]
}
function neg(v) { return [-v[0], -v[1], -v[2]] }

// 按参考方向自动纠正绕序，保证背面剔除下正确受光。
function pushTri(tris, p0, p1, p2, ref) {
  if (!p0 || !p1 || !p2) return
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2]
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2]
  const nx = uy * vz - uz * vy
  const ny = uz * vx - ux * vz
  const nz = ux * vy - uy * vx
  if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-14) return
  const d = nx * ref[0] + ny * ref[1] + nz * ref[2]
  if (d < 0) tris.push([p0, p2, p1])
  else tris.push([p0, p1, p2])
}

// 深蓝到靛灰的石板色阶与风化铜色阶。
const SLATE = ['#17243c', '#22324e', '#2e3e58', '#3d4b63', '#505b6e']
const SLATE_DECK = '#111a2b'
const SLATE_EDGE = '#131c2d'
const COPPER = ['#3e655c', '#507a6f', '#668d80']
const COPPER_DARK = '#314f49'
const COPPER_PATINA = '#7ea394'

export function sculptHip(opts) {
  const o = opts || {}
  const addTris = o.addTris
  if (typeof addTris !== 'function') return

  const fin = (v, d) => (Number.isFinite(v) ? v : d)
  const tw = Math.max(0.012, fin(o.tw, 0.052))
  const td = Math.max(0.012, fin(o.td, 0.056))
  const eave = fin(o.eave, 0.02)
  const rh = clamp(fin(o.rh, 0.036), 0.008, 0.072)
  const minor = !!o.minor
  const over = clamp(fin(o.over, 0.008), 0, 0.018)
  const woodDark = typeof o.woodDark === 'string' ? o.woodDark : '#473322'

  // 外沿严格收束在地块内，保留直檐与铜脊盖的厚度。
  const hw = Math.min(tw / 2 + over, 0.0606)
  const hd = Math.min(td / 2 + over, 0.0606)
  const ridgeHalf = minor
    ? Math.max(0.0028, Math.min(hw * 0.28, Math.max(0.0028, hw - hd)))
    : Math.max(0.0042, Math.min(hw * 0.80, Math.max(0.0042, hw - hd)))
  const roofPeak = eave + rh
  const TH = 0.0018

  // 行距与叠片抬升量，供所有坡面共享。
  const nRows = minor
    ? clamp(Math.round(rh / 0.009) + 2, 3, 4)
    : clamp(Math.round(rh / 0.008) + 2, 5, 7)
  const liftStep = clamp(rh * 0.006, 0.00016, 0.00030)
  const baseLift = 0.00045
  const ridgeBaseY = roofPeak + baseLift + (nRows - 1) * liftStep + 0.00018

  // ── 三角面批次 ──
  // 瓦片按四象限分别聚合，保证 buildingArt 按包围盒中心分派到四个屋面构件。
  const tileBatches = new Map()
  const trimBatches = new Map()
  const copperBatches = new Map()
  function tileTri(qid, hex, shade, p0, p1, p2, ref) {
    const key = qid + '|' + hex + '|' + shade
    let b = tileBatches.get(key)
    if (!b) { b = { quad: qid, hex, shade, tris: [] }; tileBatches.set(key, b) }
    pushTri(b.tris, p0, p1, p2, ref)
  }
  function trimTri(hex, shade, p0, p1, p2, ref) {
    const key = hex + '|' + shade
    let b = trimBatches.get(key)
    if (!b) { b = { hex, shade, tris: [] }; trimBatches.set(key, b) }
    pushTri(b.tris, p0, p1, p2, ref)
  }
  function copperTri(hex, shade, p0, p1, p2, ref) {
    const key = hex + '|' + shade
    let b = copperBatches.get(key)
    if (!b) { b = { hex, shade, tris: [] }; copperBatches.set(key, b) }
    pushTri(b.tris, p0, p1, p2, ref)
  }
  const qidOf = (x, z) => (x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0)
  const qidForFace = (axis, sign, halfSign) =>
    axis === 'z' ? qidOf(halfSign, sign) : qidOf(sign, halfSign)

  // 直线四坡在 (u,s) 平面参数化，u 为水平横向，s 从檐口 0 到屋脊 1。
  // 两个坡向都保持严格直线，不设曲面起翘。
  function facePoint(axis, sign, u, s, d, n) {
    const y = eave + rh * s
    let x, z
    if (axis === 'z') {
      x = u
      z = sign * hd * (1 - s)
    } else {
      x = sign * (hw + (ridgeHalf - hw) * s)
      z = u
    }
    const off = d || 0
    return [x + n[0] * off, y + n[1] * off, z + n[2] * off]
  }
  function faceNormal(axis, sign) {
    if (axis === 'z') return norm([0, sign * hd, rh])
    return norm([rh, sign * (hw - ridgeHalf), 0])
  }

  // 半坡多边形裁剪，保留 0 <= u <= U(s)。
  function clipToHip(poly, k, U0) {
    const a = 1, b = -k, c = -U0
    const out = []
    const m = poly.length
    for (let i = 0; i < m; i++) {
      const P = poly[i], Q = poly[(i + 1) % m]
      const vp = a * P[0] + b * P[1] + c
      const vq = a * Q[0] + b * Q[1] + c
      const inp = vp <= 1e-9, inq = vq <= 1e-9
      if (inp) out.push(P)
      if (inp !== inq) {
        const t = vp / (vp - vq)
        out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t])
      }
    }
    return out
  }

  // ── 1. 四坡底板与檐下木望板 ──
  function roofDeck(axis, sign, halfSign, qid) {
    const n = faceNormal(axis, sign)
    const U0 = axis === 'z' ? hw : hd
    const U1 = axis === 'z' ? ridgeHalf : 0
    const P = (up, s, d) => facePoint(axis, sign, halfSign * up, s, d, n)
    const A = P(0, 0, 0), B = P(U0, 0, 0)
    const C = P(U1, 1, 0), D = P(0, 1, 0)
    tileTri(qid, SLATE_DECK, 0.62, A, B, C, n)
    tileTri(qid, SLATE_DECK, 0.62, A, C, D, n)

    const A2 = P(0, 0, -TH), B2 = P(U0, 0, -TH)
    const C2 = P(U1, 1, -TH), D2 = P(0, 1, -TH)
    trimTri(woodDark, 0.58, A2, B2, C2, neg(n))
    trimTri(woodDark, 0.58, A2, C2, D2, neg(n))
  }

  // ── 2. 矩形石板叠片，按排错缝并在斜脊处裁切 ──
  function addSlateTile(axis, sign, halfSign, qid, n, poly, lift, thick, hex, shade) {
    const m = poly.length
    if (m < 3) return
    const top = []
    let cx = 0, cy = 0, cz = 0
    for (let i = 0; i < m; i++) {
      const p = facePoint(axis, sign, halfSign * poly[i][0], poly[i][1], lift, n)
      top.push(p)
      cx += p[0]; cy += p[1]; cz += p[2]
    }
    cx /= m; cy /= m; cz /= m
    const center = [cx, cy, cz]
    for (let i = 1; i < m - 1; i++) {
      tileTri(qid, hex, shade, top[0], top[i], top[i + 1], n)
    }
    // 叠片四周的暗色薄边，形成清晰的石板层次与压缝阴影。
    const bot = top.map(p => [p[0] - n[0] * thick, p[1] - n[1] * thick, p[2] - n[2] * thick])
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const mid = [
        (top[i][0] + top[j][0]) * 0.5,
        (top[i][1] + top[j][1]) * 0.5,
        (top[i][2] + top[j][2]) * 0.5
      ]
      const out = [mid[0] - center[0], mid[1] - center[1], mid[2] - center[2]]
      tileTri(qid, SLATE_EDGE, 0.82, top[i], top[j], bot[j], out)
      tileTri(qid, SLATE_EDGE, 0.82, top[i], bot[j], bot[i], out)
    }
  }

  function slateFace(axis, sign, halfSign, qid) {
    const n = faceNormal(axis, sign)
    const U0 = axis === 'z' ? hw : hd
    const U1 = axis === 'z' ? ridgeHalf : 0
    const k = U1 - U0
    const tileW = minor ? 0.0095 : 0.0078
    const nCols = Math.max(1, Math.round(U0 / tileW))
    const colW = U0 / nCols
    const gap = Math.min(0.00010, colW * 0.05)
    const thick = clamp(liftStep * 1.6 + 0.00022, 0.00042, 0.00075)

    for (let r = 0; r < nRows; r++) {
      const s0 = r / nRows
      const s1 = (r + 1) / nRows
      const lift = baseLift + r * liftStep
      const stagger = (r % 2) * 0.5 * colW
      for (let start = -stagger; start < U0 - 1e-7; start += colW) {
        const ua = Math.max(0, start) + gap
        const ub = Math.min(U0, start + colW) - gap
        if (ub - ua < colW * 0.10) continue
        const rect = [[ua, s0], [ub, s0], [ub, s1], [ua, s1]]
        const poly = clipToHip(rect, k, U0)
        if (poly.length < 3) continue
        let area = 0
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i], q = poly[(i + 1) % poly.length]
          area += p[0] * q[1] - q[0] * p[1]
        }
        if (Math.abs(area) < 1e-10) continue

        const ci = Math.round((start + stagger) / colW)
        const grad = (r / Math.max(1, nRows - 1)) * (SLATE.length - 1)
        const jitter = (((r * 7 + ci * 5 + qid * 3) % 5) - 2) * 0.24
        const hex = SLATE[clamp(Math.round(grad + jitter), 0, SLATE.length - 1)]
        const shade = (r * 3 + ci * 5 + qid) % 2 ? 0.84 : 0.96
        addSlateTile(axis, sign, halfSign, qid, n, poly, lift, thick, hex, shade)
      }
    }
  }

  // 四坡两半
  for (const axis of ['z', 'x']) {
    for (const sign of [-1, 1]) {
      for (const halfSign of [-1, 1]) {
        const qid = qidForFace(axis, sign, halfSign)
        roofDeck(axis, sign, halfSign, qid)
        slateFace(axis, sign, halfSign, qid)
      }
    }
  }

  // ── 3. 厚直木檐与檐下承托木条 ──
  function quadEmit(emit, hex, shade, A, B, C, D, ref) {
    emit(hex, shade, A, B, C, ref)
    emit(hex, shade, A, C, D, ref)
  }
  function boxTri(emit, hex, shade, cx, cy, cz, w, h, d) {
    const x0 = cx - w / 2, x1 = cx + w / 2
    const y0 = cy - h / 2, y1 = cy + h / 2
    const z0 = cz - d / 2, z1 = cz + d / 2
    quadEmit(emit, hex, shade, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0])
    quadEmit(emit, hex, shade, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0])
    quadEmit(emit, hex, shade, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0])
    quadEmit(emit, hex, shade, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0])
    quadEmit(emit, hex, shade, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1])
    quadEmit(emit, hex, shade, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1])
  }

  const eaveH = clamp(rh * 0.085 + 0.0012, 0.0022, 0.0040)
  const boardT = 0.0026
  const ext = 0.0016
  const topY = eave + 0.00075
  const cy = topY - eaveH / 2
  const innerZ = Math.max(0.002, hd - 0.0010)
  for (const sign of [-1, 1]) {
    // 前后厚直封檐板与上沿压条
    boxTri(trimTri, woodDark, 0.90, 0, cy, sign * (hd + ext - boardT / 2), 2 * (hw + ext), eaveH, boardT)
    boxTri(trimTri, woodDark, 1.18, 0, topY + 0.00032, sign * (hd + ext - 0.0005), 2 * (hw + ext), 0.00064, 0.0010)
    // 檐下内收承托木条
    boxTri(trimTri, woodDark, 0.62, 0, topY - eaveH - 0.00038, sign * (hd - 0.0002), 2 * (hw + 0.0007), 0.00076, 0.0020)
    // 左右厚直封檐板与上沿压条
    boxTri(trimTri, woodDark, 0.90, sign * (hw + ext - boardT / 2), cy, 0, boardT, eaveH, 2 * innerZ)
    boxTri(trimTri, woodDark, 1.18, sign * (hw + ext - 0.0005), topY + 0.00032, 0, 0.0010, 0.00064, 2 * innerZ)
    boxTri(trimTri, woodDark, 0.62, sign * (hw - 0.0002), topY - eaveH - 0.00038, 0, 0.0020, 0.00076, 2 * Math.max(0.002, hd - 0.0010))
  }
  // 四角直木斗块，保持檐口方正
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      boxTri(trimTri, woodDark, 0.74,
        sx * (hw + ext - boardT / 2), cy - eaveH * 0.16, sz * (hd + ext - boardT / 2),
        boardT, eaveH * 1.18, boardT)
    }
  }

  // ── 4. 三角截面挤出，用于直脊盖与直斜脊盖 ──
  function addPrism(emit, path, widths, heights, hex, shade) {
    const count = path.length
    if (count < 2) return
    const sec = []
    for (let i = 0; i < count; i++) {
      let dx, dz
      if (i === 0) { dx = path[1][0] - path[0][0]; dz = path[1][2] - path[0][2] }
      else if (i === count - 1) { dx = path[i][0] - path[i - 1][0]; dz = path[i][2] - path[i - 1][2] }
      else { dx = path[i + 1][0] - path[i - 1][0]; dz = path[i + 1][2] - path[i - 1][2] }
      const l = Math.hypot(dx, dz) || 1
      dx /= l; dz /= l
      const side = [-dz, 0, dx]
      const p = path[i]
      const w = widths[i]
      const h = heights[i]
      sec.push({
        p, dir: [dx, 0, dz],
        left: [p[0] - side[0] * w, p[1], p[2] - side[2] * w],
        right: [p[0] + side[0] * w, p[1], p[2] + side[2] * w],
        top: [p[0], p[1] + h, p[2]]
      })
    }
    for (let i = 0; i < count - 1; i++) {
      const a = sec[i], b = sec[i + 1]
      const base = [
        (a.p[0] + b.p[0]) * 0.5,
        (a.p[1] + b.p[1]) * 0.5,
        (a.p[2] + b.p[2]) * 0.5
      ]
      const prismTri = (p0, p1, p2) => {
        const cx = (p0[0] + p1[0] + p2[0]) / 3 - base[0]
        const cy2 = (p0[1] + p1[1] + p2[1]) / 3 - base[1]
        const cz = (p0[2] + p1[2] + p2[2]) / 3 - base[2]
        emit(hex, shade, p0, p1, p2, [cx, cy2, cz])
      }
      prismTri(a.left, b.left, b.top)
      prismTri(a.left, b.top, a.top)
      prismTri(a.right, b.right, b.top)
      prismTri(a.right, b.top, a.top)
      emit(hex, shade, a.left, b.left, b.right, [0, -1, 0])
      emit(hex, shade, a.left, b.right, a.right, [0, -1, 0])
    }
    const s0 = sec[0], s1 = sec[count - 1]
    emit(hex, shade, s0.left, s0.right, s0.top, [-s0.dir[0], 0, -s0.dir[2]])
    emit(hex, shade, s1.left, s1.right, s1.top, [s1.dir[0], 0, s1.dir[2]])
  }

  // ── 5. 风化铜直脊盖、直斜脊盖与脊顶铜压条 ──
  const ridgeW = minor ? 0.0016 : 0.0023
  const ridgeH = minor ? 0.0014 : 0.0020
  const span = ridgeHalf + (minor ? 0.00030 : 0.00045)
  const nSeg = clamp(Math.round((2 * span) / 0.016), 2, 4)
  const segGap = 0.00014
  const segLen = (2 * span - (nSeg - 1) * segGap) / nSeg
  for (let i = 0; i < nSeg; i++) {
    const x0 = -span + i * (segLen + segGap)
    const x1 = x0 + segLen
    addPrism(copperTri,
      [[x0, ridgeBaseY, 0], [x1, ridgeBaseY, 0]],
      [ridgeW, ridgeW], [ridgeH, ridgeH],
      COPPER[i % COPPER.length], i % 2 ? 0.94 : 0.86)
  }
  // 四条直斜脊铜盖，从檐角直抵正脊端
  const hipW = minor ? 0.00125 : 0.00170
  const hipH = minor ? 0.00110 : 0.00155
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addPrism(copperTri,
        [[sx * hw, eave + baseLift + 0.00025, sz * hd], [sx * ridgeHalf, ridgeBaseY, 0]],
        [hipW, hipW * 0.92], [hipH, hipH * 0.92],
        COPPER_DARK, 0.96)
    }
  }
  // 脊顶风化铜压条与横向铜箍，替代旧金珠兽件
  const railY = ridgeBaseY + ridgeH
  const railLen = Math.max(0.005, 2 * span - 0.0004)
  boxTri(copperTri, COPPER_PATINA, 0.96, 0, railY + 0.00034, 0, railLen, 0.00068, 0.00115)
  const nClamp = minor ? 1 : 3
  for (let i = 0; i < nClamp; i++) {
    const cx = nClamp === 1 ? 0 : -0.52 * span + (1.04 * span * i) / (nClamp - 1)
    boxTri(copperTri, COPPER[1], 0.92, cx, railY + ridgeH * 0.42, 0,
      0.00082, ridgeH * 0.92, ridgeW * 2 + 0.00072)
  }

  // ── 提交批次：瓦片四象限分开，木檐与铜脊分别聚合 ──
  for (const b of tileBatches.values()) {
    if (b.tris.length) addTris(5, 'm', b.hex, b.tris, b.shade)
  }
  for (const b of trimBatches.values()) {
    if (b.tris.length) addTris(6, 'm', b.hex, b.tris, b.shade)
  }
  for (const b of copperBatches.values()) {
    if (b.tris.length) addTris(7, 'g', b.hex, b.tris, b.shade)
  }
}
