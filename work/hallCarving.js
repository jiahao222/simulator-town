// 潮生纪 · 神殿立面雕饰：西北欧早期城邦神殿风格的橡木桁架围檐、
// 几何绳结隔扇、铅条暖光窗、青铜盾徽与铁箍立柱。仅绘制，不修改既有构件。
// 由 buildingArt.js 在 temple 类型下调用；全部构件挂在 wall2 / 4 阶段桶中。

const PI = Math.PI

const BRONZE = '#9a7a45'
const BRONZE_LIT = '#c9a45f'
const BRONZE_DARK = '#5c4a2c'
const OAK = '#5b4229'
const OAK_LIT = '#7d6040'
const OAK_DARK = '#2a2118'
const OAK_DEEP = '#1c1610'
const IRON = '#3b4046'
const IRON_DARK = '#25292e'
const IRON_BLUE = '#2f4a63'
const IRON_BLUE_DARK = '#1b2d3f'
const IRON_BLUE_LIT = '#4e6d88'
const LAMP = '#e3b060'
const LAMP_LIT = '#ffd48a'
const IVORY = '#d8c9a6'

export function addCarving(opts) {
  if (!opts || typeof opts !== 'object') return
  const {
    bp, W, D, eaveY1, floorY, upper, baseW, baseD, stairW,
    stoneDark, stoneCol, stoneLit, woodDark, woodCol, accent, elemCol, elemGlow,
    post1Parts, post2Parts, addBox, addBar, addSphere, addCyl, addTris
  } = opts

  // 只在 temple 类型出现（缺省 building 与 buildingArt 一致视为 temple）
  if (!bp || (bp.building && bp.building !== 'temple')) return
  if (!Number.isFinite(W) || !Number.isFinite(D) || !Number.isFinite(eaveY1) || !Number.isFinite(floorY)) return
  if (typeof addBox !== 'function' || typeof addBar !== 'function') return

  const FRAME = woodDark || '#4a3224'
  const FRAME_DEEP = '#241812'
  const FRAME_LIT = woodCol || '#75563a'
  const STONE_DARK = stoneDark || '#6e6b60'

  // 总 add 调用上限守卫（协议要求最多 1200 个调用）
  let calls = 0
  const MAX_CALLS = 1196
  const can = () => calls < MAX_CALLS
  const bx = (stage, kind, hex, w, h, d, x, y, z, rx, ry, rz, shade) => {
    if (!can()) return
    calls++
    addBox(stage, kind, hex, w, h, d, x, y, z, rx || 0, ry || 0, rz || 0, shade === undefined ? 1 : shade)
  }
  const bar = (stage, kind, hex, a, b, w, h, shade) => {
    if (!can()) return
    calls++
    addBar(stage, kind, hex, a, b, w, h, shade === undefined ? 1 : shade)
  }
  const sph = (stage, kind, hex, r, ws, hs, x, y, z, sx, sy, sz, shade) => {
    if (!can() || typeof addSphere !== 'function') return
    calls++
    addSphere(stage, kind, hex, r, ws, hs, x, y, z, sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz, shade === undefined ? 1 : shade)
  }
  const cyl = (stage, kind, hex, rTop, rBot, h, seg, x, y, z, rx, ry, rz, shade, open) => {
    if (!can() || typeof addCyl !== 'function') return
    calls++
    addCyl(stage, kind, hex, rTop, rBot, h, seg, x, y, z, rx || 0, ry || 0, rz || 0, shade === undefined ? 1 : shade, !!open)
  }
  const tri = (stage, kind, hex, tris, shade) => {
    if (!can() || typeof addTris !== 'function' || !Array.isArray(tris) || !tris.length) return
    calls++
    addTris(stage, kind, hex, tris, shade === undefined ? 1 : shade)
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const collectPosts = list => Array.isArray(list)
    ? list.filter(pt => pt && Number.isFinite(pt.x) && Number.isFinite(pt.z))
    : []
  const p1 = collectPosts(post1Parts)
  const p2 = collectPosts(post2Parts)

  const postSpan = (pt, fallbackBot, fallbackTop) => {
    const fy = Array.isArray(pt.from) && Number.isFinite(pt.from[1]) ? pt.from[1]
      : (Number.isFinite(pt.y) ? pt.y : fallbackBot)
    const ty = Array.isArray(pt.to) && Number.isFinite(pt.to[1]) ? pt.to[1]
      : (Number.isFinite(pt.y) ? pt.y : fallbackTop)
    return [Math.min(fy, ty), Math.max(fy, ty)]
  }

  // ── 立面坐标辅助：a 为立面横向坐标，off 为沿外法线向外的偏移 ──
  const mkSide = (tag, axis, coord, sign, a0, a1) => ({
    tag, axis, coord, sign, a0, a1, span: Math.abs(a1 - a0),
    base: coord - sign * 0.0012
  })
  const pointOf = (side, a, y, off = 0) => (
    side.axis === 'z'
      ? [a, y, side.base + side.sign * off]
      : [side.base + side.sign * off, y, a]
  )
  const pbx = (side, stage, kind, hex, aLen, hLen, thick, aC, yC, off, shade = 1) => {
    const p = pointOf(side, aC, yC, off)
    if (side.axis === 'z') bx(stage, kind, hex, aLen, hLen, thick, p[0], p[1], p[2], 0, 0, 0, shade)
    else bx(stage, kind, hex, thick, hLen, aLen, p[0], p[1], p[2], 0, 0, 0, shade)
  }
  const pbar = (side, stage, kind, hex, aA, yA, aB, yB, off, w, h, shade = 1) => {
    const p1v = pointOf(side, aA, yA, off)
    const p2v = pointOf(side, aB, yB, off)
    bar(stage, kind, hex, p1v, p2v, w, h, shade)
  }
  const psphere = (side, stage, kind, hex, r, a, y, off, shade = 1, sy = 1) => {
    const p = pointOf(side, a, y, off)
    sph(stage, kind, hex, r, 6, 4, p[0], p[1], p[2], 1, sy, 1, shade)
  }

  // 在立面矩形内裁切等距平行斜线，形成几何绳结格
  const diagFamily = (side, stage, aLo, aHi, yLo, yHi, slope, spacing, off, kind, hex, thick, shade) => {
    if (!(spacing > 1e-5) || aHi - aLo < 0.002 || yHi - yLo < 0.002) return
    let cMin = Infinity, cMax = -Infinity
    for (const a of [aLo, aHi]) for (const y of [yLo, yHi]) {
      const c = y - slope * a
      if (c < cMin) cMin = c
      if (c > cMax) cMax = c
    }
    let guard = 0
    for (let c = Math.floor(cMin / spacing) * spacing; c <= cMax + spacing * 0.5 && guard < 60; c += spacing, guard++) {
      const pts = []
      const push = (a, y) => {
        if (a < aLo - 1e-6 || a > aHi + 1e-6 || y < yLo - 1e-6 || y > yHi + 1e-6) return
        for (const q of pts) if (Math.abs(q[0] - a) < 1e-5 && Math.abs(q[1] - y) < 1e-5) return
        pts.push([a, y])
      }
      push(aLo, slope * aLo + c)
      push(aHi, slope * aHi + c)
      push((yLo - c) / slope, yLo)
      push((yHi - c) / slope, yHi)
      if (pts.length < 2) continue
      let best = null, bestD = 0
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
        if (d > bestD) { bestD = d; best = [pts[i], pts[j]] }
      }
      if (best && bestD > 0.0008) {
        pbar(side, stage, kind, hex, best[0][0], best[0][1], best[1][0], best[1][1], off, thick, thick, shade)
      }
    }
  }
  const diamondGrid = (side, stage, aLo, aHi, yLo, yHi, off, kind, hex, spacing, thick, shade = 0.94, slope = 1.12) => {
    diagFamily(side, stage, aLo, aHi, yLo, yHi, slope, spacing, off, kind, hex, thick, shade)
    diagFamily(side, stage, aLo, aHi, yLo, yHi, -slope, spacing, off, kind, hex, thick, shade * 0.97)
  }
  const knotDiamond = (side, stage, ac, yc, ra, ry, off, thick, hex = BRONZE_LIT, kind = 'g') => {
    const pts = [[ac, yc - ry], [ac + ra, yc], [ac, yc + ry], [ac - ra, yc]]
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4]
      pbar(side, stage, kind, hex, a[0], a[1], b[0], b[1], off, thick, thick, 0.98)
    }
  }

  // ───────────────────────── 橡木立柱与锻铁箍环 ─────────────────────────
  const dressPost = (pt, stage, yMin, yMax, bands, fallbackBot, fallbackTop) => {
    const [fy, ty] = postSpan(pt, fallbackBot, fallbackTop)
    const y0 = Math.max(fy + 0.0005, yMin)
    const y1 = Math.min(ty - 0.0005, yMax)
    const h = y1 - y0
    if (!(h > 0.0045)) return
    const x = pt.x, z = pt.z, cy = (y0 + y1) / 2
    // 橡木柱身套筒：略粗于原木柱，形成深色橡木立柱
    cyl(stage, 'm', OAK, 0.00236, 0.00248, h, 8, x, cy, z, 0, 0, 0, 0.97)
    // 柱脚锻铁箍
    cyl(stage, 'g', IRON_DARK, 0.00272, 0.00278, 0.0012, 8, x, y0 + 0.0009, z, 0, 0, 0, 0.92)
    // 多层青铜箍环：带斜面的锻打环，明暗相间
    for (let k = 0; k < bands; k++) {
      const t = bands === 1 ? 0.5 : (k + 0.6) / (bands + 0.2)
      const y = y0 + h * t
      const lip = k % 2 === 0 ? BRONZE : BRONZE_LIT
      cyl(stage, 'g', lip, 0.00314, 0.00300, 0.0017, 8, x, y, z, 0, 0, 0, k % 2 ? 0.94 : 1.0)
    }
  }

  // 下层橡木柱铁箍
  if (p1.length) {
    for (const pt of p1) dressPost(pt, 4, floorY, eaveY1, 3, floorY, eaveY1)
  }

  // ───────────────────────── 下层：廊庑、挂落与侧墙雕饰（stage 4） ─────────────────────────
  const colH = Math.max(0.024, eaveY1 - floorY)
  const lowerStage = 4

  // 下层侧面雕花槛窗（贴在既有侧墙外表面）
  const sidePanelY0 = floorY + colH * 0.24
  const sidePanelY1 = floorY + colH * 0.58
  const sideSpan0 = -D * 0.44
  const sideSpan1 = -D * 0.09
  const lowerSidePanel = (side, a0, a1, idx) => {
    const w = a1 - a0, h = sidePanelY1 - sidePanelY0
    if (w < 0.005 || h < 0.006) return
    const ac = (a0 + a1) / 2, yc = (sidePanelY0 + sidePanelY1) / 2
    const fw = Math.min(0.00135, w * 0.13)
    // 底板与铁蓝嵌心
    pbx(side, lowerStage, 'm', OAK_DEEP, w, h, 0.0008, ac, yc, 0.0001, 0.94)
    pbx(side, lowerStage, 'm', IRON_BLUE_DARK, w - fw * 1.6, h - fw * 1.6, 0.0005, ac, yc, 0.00055, 0.95)
    pbx(side, lowerStage, 'm', IRON_BLUE, (w - fw * 1.6) * 0.72, (h - fw * 1.6) * 0.58, 0.00035, ac, yc, 0.0008, 0.9)
    // 木框
    pbx(side, lowerStage, 'm', FRAME, fw, h, 0.0017, a0 + fw / 2, yc, 0.0009, 0.95)
    pbx(side, lowerStage, 'm', FRAME, fw, h, 0.0017, a1 - fw / 2, yc, 0.0009, 0.88)
    pbx(side, lowerStage, 'm', FRAME, w, fw, 0.0018, ac, sidePanelY0 + fw / 2, 0.0009, 0.96)
    pbx(side, lowerStage, 'm', FRAME, w, fw, 0.0018, ac, sidePanelY1 - fw / 2, 0.0009, 0.9)
    // 青铜细边
    pbx(side, lowerStage, 'g', BRONZE_DARK, w - fw * 2, 0.00034, 0.00055, ac, sidePanelY0 + fw * 1.08, 0.00145, 0.9)
    pbx(side, lowerStage, 'g', BRONZE_DARK, w - fw * 2, 0.00034, 0.00055, ac, sidePanelY1 - fw * 1.08, 0.00145, 0.9)
    // 错菱几何绳结窗棂
    const ia0 = a0 + fw * 1.3, ia1 = a1 - fw * 1.3
    const iy0 = sidePanelY0 + fw * 1.3, iy1 = sidePanelY1 - fw * 1.3
    diamondGrid(side, lowerStage, ia0, ia1, iy0, iy1, 0.00115, 'g', BRONZE_DARK, 0.0037, 0.00062, 0.95, 1.08)
    // 绳结中心青铜盾钉
    knotDiamond(side, lowerStage, ac, yc, Math.min(w * 0.16, 0.0022), Math.min(h * 0.24, 0.0026), 0.00162, 0.00058, idx % 2 ? BRONZE : BRONZE_LIT, 'g')
    psphere(side, lowerStage, 'g', BRONZE_LIT, 0.00072, ac, yc, 0.00178, 1, 1)
  }
  for (const sx of [-1, 1]) {
    const lside = mkSide('side', 'x', sx * (W / 2 + 0.0024), sx, sideSpan0, sideSpan1)
    const aM = (sideSpan0 + sideSpan1) / 2
    lowerSidePanel(lside, sideSpan0, aM - 0.0004, 0)
    lowerSidePanel(lside, aM + 0.0004, sideSpan1, 1)
  }

  // 下层檐下侧面花板与铁蓝檐枋
  for (const sx of [-1, 1]) {
    const fside = mkSide('frieze', 'x', sx * (W / 2 + 0.0025), sx, -D * 0.46, D * 0.46)
    const ac = (fside.a0 + fside.a1) / 2
    const fy = eaveY1 - 0.0058
    pbx(fside, lowerStage, 'm', FRAME, fside.span, 0.0020, 0.0018, ac, fy + 0.0006, 0.0007, 0.94)
    pbx(fside, lowerStage, 'm', IRON_BLUE_DARK, fside.span * 0.96, 0.0010, 0.00055, ac, fy - 0.0003, 0.00155, 0.92)
    pbx(fside, lowerStage, 'g', BRONZE_DARK, fside.span * 0.98, 0.00034, 0.0005, ac, fy + 0.0011, 0.00178, 0.92)
    // 檐下橡木桁架端头与青铜钉
    const n = 5
    for (let i = 0; i < n; i++) {
      const a = ac + (i - (n - 1) / 2) * (fside.span * 0.16)
      pbx(fside, lowerStage, 'm', i % 2 ? OAK_LIT : OAK_DEEP, 0.0023, 0.0011, 0.0007, a, fy - 0.0002, 0.00185, i % 2 ? 0.88 : 0.94)
      pbx(fside, lowerStage, 'g', BRONZE_LIT, 0.0012, 0.00042, 0.00055, a, fy + 0.0003, 0.00212, 0.98)
    }
  }

  // 下层正面檐下橡木花格（避开中央盾徽与开敞门廊）
  const innerGap = Math.min(W * 0.455, Math.max(stairW * 0.5 + 0.006, Math.min(0.026, W * 0.48) / 2 + 0.004))
  const outerGap = W * 0.475
  const hangSide = mkSide('front', 'z', D / 2 + 0.0026, 1, -outerGap, outerGap)
  const hangTop = eaveY1 - 0.0031
  const hangBot = eaveY1 - 0.0114
  const buildHang = (a0, a1) => {
    if (a1 - a0 < 0.005) return
    const ac = (a0 + a1) / 2, span = a1 - a0
    // 上下横枋
    pbx(hangSide, lowerStage, 'm', FRAME, span, 0.0017, 0.0018, ac, hangTop, 0.0008, 0.95)
    pbx(hangSide, lowerStage, 'm', FRAME, span, 0.0014, 0.0016, ac, hangBot, 0.0008, 0.9)
    pbx(hangSide, lowerStage, 'g', BRONZE_DARK, span * 0.98, 0.00034, 0.0005, ac, hangBot + 0.00075, 0.00165, 0.94)
    // 镂空几何绳结花格
    const ia0 = a0 + 0.0010, ia1 = a1 - 0.0010
    const iy0 = hangBot + 0.0010, iy1 = hangTop - 0.0010
    diamondGrid(hangSide, lowerStage, ia0, ia1, iy0, iy1, 0.00115, 'g', BRONZE_DARK, 0.0036, 0.00058, 0.95, 1.05)
    // 桁架垂饰与青铜坠
    for (const sx of [-1, 1]) {
      const a = ac + sx * span * 0.38
      psphere(hangSide, lowerStage, 'g', BRONZE, 0.00085, a, hangBot - 0.0009, 0.00125, 0.96, 1.12)
      psphere(hangSide, lowerStage, 'g', IRON, 0.00055, a, hangBot - 0.0021, 0.00125, 0.9, 1.4)
    }
  }
  buildHang(-outerGap, -innerGap)
  buildHang(innerGap, outerGap)

  // 正门青铜盾徽外围铆钉与托座
  const plqW0 = Math.min(0.026, W * 0.48)
  const plqH0 = 0.0082
  const plqY0 = eaveY1 - 0.0072
  const plqZ0 = D / 2 + 0.0049
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    sph(lowerStage, 'g', BRONZE_LIT, 0.00072, 6, 4, sx * (plqW0 / 2 + 0.0007), plqY0 + sy * (plqH0 / 2 + 0.0007), plqZ0, 1, 1, 0.8, 0.98)
  }
  for (const sx of [-1, 1]) {
    bx(lowerStage, 'g', IRON_DARK, 0.0014, 0.0032, 0.0011, sx * plqW0 * 0.28, plqY0 + plqH0 / 2 + 0.0016, plqZ0 - 0.0004, 0, 0, 0, 0.94)
    sph(lowerStage, 'g', BRONZE, 0.00062, 5, 4, sx * plqW0 * 0.28, plqY0 + plqH0 / 2 + 0.0034, plqZ0 - 0.0004, 1, 1, 0.8, 0.96)
  }

  // 下层前檐柱头橡木斜撑（对准真实柱坐标）
  if (p1.length) {
    let maxZ = -Infinity
    for (const pt of p1) if (pt.z > maxZ) maxZ = pt.z
    const frontP1 = p1.filter(pt => Math.abs(pt.z - maxZ) < Math.max(0.006, D * 0.10))
    for (const pt of frontP1) {
      const [fy, ty] = postSpan(pt, floorY, eaveY1)
      const yB = Math.min(ty, eaveY1) - 0.0032
      const { x, z } = pt
      for (const sx of [-1, 1]) {
        // 橡木斜撑与铁蓝绳结嵌条
        bar(lowerStage, 'g', BRONZE_DARK, [x + sx * 0.0021, yB - 0.0062, z], [x + sx * 0.0076, yB - 0.0002, z], 0.0015, 0.0012, 0.94)
        bar(lowerStage, 'g', BRONZE, [x + sx * 0.0032, yB - 0.0034, z], [x + sx * 0.0066, yB - 0.0007, z], 0.00092, 0.00082, 1.0)
        bar(lowerStage, 'm', IRON_BLUE, [x + sx * 0.0028, yB - 0.0048, z], [x + sx * 0.0058, yB - 0.0024, z], 0.0007, 0.0006, 0.9)
        sph(lowerStage, 'g', BRONZE_LIT, 0.00076, 5, 4, x + sx * 0.0078, yB + 0.0001, z, 1, 1, 0.85, 0.98)
      }
    }
  }

  // ───────────────────────── 二层：橡木围檐与绳结隔扇（stage 'wall2'） ─────────────────────────
  if (upper && Number.isFinite(upper.eaveY) && upper.eaveY > eaveY1 + 0.014) {
    const stageU = 'wall2'
    const yCeil = upper.eaveY
    const yBase = Math.min(eaveY1 + 0.012, yCeil - 0.011)
    const yTop = Math.max(yBase + 0.0075, yCeil - 0.0042)

    // 二层平面包围盒：严格对准二层真实柱坐标
    let ux0, ux1, uz0, uz1
    if (p2.length) {
      ux0 = Infinity; ux1 = -Infinity; uz0 = Infinity; uz1 = -Infinity
      for (const pt of p2) {
        if (pt.x < ux0) ux0 = pt.x
        if (pt.x > ux1) ux1 = pt.x
        if (pt.z < uz0) uz0 = pt.z
        if (pt.z > uz1) uz1 = pt.z
      }
    } else {
      ux0 = -upper.W * 0.38; ux1 = upper.W * 0.38
      uz0 = -upper.D * 0.38; uz1 = upper.D * 0.38
    }
    if (ux1 - ux0 < 0.012 || uz1 - uz0 < 0.012) {
      ux0 = -upper.W * 0.38; ux1 = upper.W * 0.38
      uz0 = -upper.D * 0.38; uz1 = upper.D * 0.38
    }
    const midX = (ux0 + ux1) / 2
    const midZ = (uz0 + uz1) / 2
    const frontSide = mkSide('front', 'z', uz1, 1, ux0, ux1)
    const backSide = mkSide('back', 'z', uz0, -1, ux0, ux1)
    const eastSide = mkSide('east', 'x', ux1, 1, uz0, uz1)
    const westSide = mkSide('west', 'x', ux0, -1, uz0, uz1)
    const sides = [frontSide, backSide, eastSide, westSide]

    // 二层橡木柱铁箍（严格落在 eaveY1+.012 至 upper.eaveY 之间）
    if (p2.length) {
      for (const pt of p2) dressPost(pt, stageU, eaveY1 + 0.012, yCeil - 0.0004, 3, upper.floorY || eaveY1, yCeil)
    }

    // 橡木隔扇/铅条暖窗/绳结嵌板
    const buildPanel = (side, a0, a1, style, detail) => {
      const w = a1 - a0, h = yTop - yBase
      if (w < 0.0045 || h < 0.0065) return
      const ac = (a0 + a1) / 2, yc = (yBase + yTop) / 2
      const fw = Math.min(0.00125, w * 0.135)
      const ia0 = a0 + fw * 1.28, ia1 = a1 - fw * 1.28
      const iy0 = yBase + fw * 1.28, iy1 = yTop - fw * 1.28
      const iw = ia1 - ia0, ih = iy1 - iy0
      if (iw < 0.0025 || ih < 0.0035) return

      // 背板 + 四边木框
      pbx(side, stageU, 'm', OAK_DEEP, w, h, 0.0008, ac, yc, 0.0001, 0.94)
      pbx(side, stageU, 'm', FRAME, fw, h, 0.0017, a0 + fw / 2, yc, 0.0009, 0.95)
      pbx(side, stageU, 'm', FRAME, fw, h, 0.0017, a1 - fw / 2, yc, 0.0009, 0.88)
      pbx(side, stageU, 'm', FRAME, w, fw, 0.0018, ac, yBase + fw / 2, 0.0009, 0.96)
      pbx(side, stageU, 'm', FRAME, w, fw, 0.0018, ac, yTop - fw / 2, 0.0009, 0.9)
      // 青铜细边
      pbx(side, stageU, 'g', BRONZE_DARK, w - fw * 2.1, 0.00034, 0.00055, ac, yBase + fw * 1.08, 0.00145, 0.92)
      pbx(side, stageU, 'g', BRONZE_DARK, w - fw * 2.1, 0.00034, 0.00055, ac, yTop - fw * 1.08, 0.00145, 0.92)

      if (style === 'scroll') {
        // 铁蓝底绳结嵌板：青铜横档与错落饰块
        pbx(side, stageU, 'm', IRON_BLUE_DARK, iw, ih, 0.00045, ac, (iy0 + iy1) / 2, 0.0005, 0.95)
        pbx(side, stageU, 'm', IRON_BLUE, iw * 0.84, ih * 0.78, 0.0003, ac, (iy0 + iy1) / 2, 0.00072, 0.88)
        const rows = 3
        for (let r = 0; r < rows; r++) {
          const ry = iy0 + ih * (r + 0.17) / rows
          pbx(side, stageU, 'g', BRONZE, iw * 0.94, 0.00068, 0.00105, ac, ry, 0.00105, 0.92)
          const cols = 3
          for (let c = 0; c < cols; c++) {
            const ca = ac + (c - 1) * iw * 0.245 + ((r + c) % 2 ? 0.0005 : -0.0004)
            const bh = ih * (0.19 + ((r * 2 + c) % 3) * 0.025)
            const colHex = (r + c) % 3 === 0 ? BRONZE_DARK : ((r + c) % 3 === 1 ? IVORY : IRON_DARK)
            pbx(side, stageU, 'm', colHex, Math.min(0.0020, iw * 0.15), bh, 0.00085, ca, ry + 0.0003 + bh / 2, 0.00125, (r + c) % 2 ? 0.95 : 0.86)
          }
        }
        // 绳结十字束带
        pbx(side, stageU, 'g', BRONZE_LIT, 0.0005, ih * 0.82, 0.0004, ac, (iy0 + iy1) / 2, 0.00155, 0.92)
        if (detail) knotDiamond(side, stageU, ac, (iy0 + iy1) / 2, Math.min(iw * 0.18, 0.0024), Math.min(ih * 0.17, 0.0026), 0.0017, 0.0005, BRONZE, 'g')
        return
      }

      if (style === 'silk') {
        // 铅条暖光窗：外琥珀、内灯芯亮金、深色几何绳结窗棂
        pbx(side, stageU, 'm', LAMP, iw, ih, 0.00048, ac, (iy0 + iy1) / 2, 0.00048, 0.9)
        pbx(side, stageU, 'm', LAMP_LIT, iw * 0.62, ih * 0.62, 0.00034, ac, (iy0 + iy1) / 2, 0.00073, 1.05)
        diamondGrid(side, stageU, ia0, ia1, iy0, iy1, 0.00116, 'm', FRAME_DEEP, 0.0045, 0.00078, 0.98, 1.15)
        // 中横档与竖向窗棂
        pbar(side, stageU, 'm', FRAME_DEEP, ia0, yc, ia1, yc, 0.00142, 0.0009, 0.0008, 0.95)
        pbar(side, stageU, 'm', FRAME_DEEP, ac, iy0, ac, iy1, 0.00136, 0.00066, 0.0007, 0.94)
        if (detail) {
          knotDiamond(side, stageU, ac, yc, Math.min(iw * 0.17, 0.0026), Math.min(ih * 0.16, 0.0024), 0.00166, 0.00054, BRONZE_LIT, 'g')
          psphere(side, stageU, 'g', BRONZE, 0.00072, ac, yc, 0.00184, 0.98, 1)
        } else {
          psphere(side, stageU, 'g', BRONZE_DARK, 0.00055, ac, yc, 0.00168, 0.95, 1)
        }
        return
      }

      // screen / door：上段铅条暖光窗，下段铁蓝绳结嵌板
      const lowerH = ih * 0.36
      const lyc = iy0 + lowerH / 2
      const uy0 = iy0 + lowerH + 0.00075
      const uy1 = iy1
      const uh = Math.max(0.002, uy1 - uy0)
      const uyc = (uy0 + uy1) / 2

      // 裙板：铁蓝底 + 青铜几何绳结
      pbx(side, stageU, 'm', IRON_BLUE_DARK, iw, lowerH, 0.00048, ac, lyc, 0.0005, 0.96)
      pbx(side, stageU, 'm', IRON_BLUE, iw * 0.82, lowerH * 0.74, 0.00032, ac, lyc, 0.00075, 0.92)
      diamondGrid(side, stageU, ia0, ia1, iy0, iy0 + lowerH, 0.00116, 'g', BRONZE_DARK, 0.0037, 0.00060, 0.95, 1.08)
      if (detail) {
        knotDiamond(side, stageU, ac, lyc, Math.min(iw * 0.15, 0.0021), Math.min(lowerH * 0.25, 0.0024), 0.00162, 0.00056, BRONZE_LIT, 'g')
        psphere(side, stageU, 'g', BRONZE, 0.00068, ac, lyc, 0.00178, 0.98, 1)
      }

      // 中槛（橡木框 + 青铜线）
      pbx(side, stageU, 'm', FRAME, iw + fw * 0.4, fw * 0.78, 0.00155, ac, iy0 + lowerH + 0.00038, 0.00105, 0.94)
      pbx(side, stageU, 'g', BRONZE_DARK, iw * 0.96, 0.0003, 0.00045, ac, iy0 + lowerH + 0.00038, 0.00156, 0.92)

      // 上段：铅条暖光窗与细密几何绳结窗棂
      pbx(side, stageU, 'm', LAMP, iw, uh, 0.00046, ac, uyc, 0.00048, 0.9)
      pbx(side, stageU, 'm', LAMP_LIT, iw * 0.6, uh * 0.58, 0.00032, ac, uyc, 0.00072, 1.05)
      diamondGrid(side, stageU, ia0, ia1, uy0, uy1, 0.00115, 'm', FRAME_DEEP, 0.0040, 0.00072, 0.98, 1.12)
      pbar(side, stageU, 'm', FRAME_DEEP, ia0, uyc, ia1, uyc, 0.00138, 0.00072, 0.00066, 0.94)
      if (detail) {
        knotDiamond(side, stageU, ac, uyc, Math.min(iw * 0.14, 0.0022), Math.min(uh * 0.19, 0.0022), 0.00162, 0.00052, BRONZE_LIT, 'g')
        psphere(side, stageU, 'g', BRONZE, 0.00064, ac, uyc, 0.00178, 0.98, 1)
      }

      if (style === 'door') {
        // 双扇橡木门中缝、锻铁门环与铜箍
        pbar(side, stageU, 'm', FRAME_DEEP, ac, iy0, ac, iy1, 0.00152, 0.0010, 0.00072, 0.96)
        pbar(side, stageU, 'g', BRONZE_DARK, ac, iy0 + 0.0005, ac, iy1 - 0.0005, 0.00168, 0.00036, 0.00034, 0.95)
        for (const sx of [-1, 1]) {
          psphere(side, stageU, 'g', BRONZE_LIT, 0.00088, ac + sx * iw * 0.11, lyc + lowerH * 0.08, 0.00182, 1, 0.9)
          psphere(side, stageU, 'g', IRON_DARK, 0.00112, ac + sx * iw * 0.11, lyc + lowerH * 0.08, 0.00168, 0.88, 0.88)
        }
      }
    }

    // 正面布局：中央双扇橡木门，两侧绳结隔扇与铅条暖光窗
    let nF = clamp(Math.round(frontSide.span / 0.0108), 3, 5)
    const fwPanel = frontSide.span / nF
    let frontStyles
    if (nF === 3) frontStyles = ['screen', 'door', 'screen']
    else if (nF === 4) frontStyles = ['silk', 'door', 'door', 'silk']
    else frontStyles = ['silk', 'screen', 'door', 'screen', 'silk']
    for (let i = 0; i < nF; i++) {
      const a0 = frontSide.a0 + fwPanel * i
      const a1 = a0 + fwPanel
      const style = frontStyles[i] || 'silk'
      buildPanel(frontSide, a0 + 0.00028, a1 - 0.00028, style, style !== 'silk' || i === 0 || i === nF - 1)
      // 隔扇上槛青铜钉
      const ac = (a0 + a1) / 2
      if (i !== Math.floor(nF / 2)) psphere(frontSide, stageU, 'g', BRONZE, 0.00055, ac, yTop - fwPanel * 0.0 - 0.0004, 0.0019, 0.94, 1)
    }

    // 侧面布局：铅条暖光窗与绳结隔扇交替
    for (const side of [eastSide, westSide]) {
      const nS = clamp(Math.round(side.span / 0.0125), 2, 3)
      const sw = side.span / nS
      for (let i = 0; i < nS; i++) {
        const a0 = side.a0 + sw * i
        const a1 = a0 + sw
        const style = (i + (side === eastSide ? 0 : 1)) % 2 === 0 ? 'silk' : 'screen'
        buildPanel(side, a0 + 0.00028, a1 - 0.00028, style, i === Math.floor(nS / 2))
      }
    }

    // 背面布局：绳结嵌板与铅条暖光窗相间
    {
      const nB = clamp(Math.round(backSide.span / 0.0125), 3, 4)
      const bw = backSide.span / nB
      for (let i = 0; i < nB; i++) {
        const a0 = backSide.a0 + bw * i
        const a1 = a0 + bw
        const style = (nB % 2 === 1 && i === Math.floor(nB / 2)) || (nB % 2 === 0 && (i === nB / 2 - 1 || i === nB / 2))
          ? 'scroll' : 'silk'
        buildPanel(backSide, a0 + 0.00028, a1 - 0.00028, style, style === 'scroll')
      }
    }

    // 二层围檐：三层叠涩檐枋、铁蓝束腰与青铜线
    const cornY1 = yTop + 0.0008
    const cornY2 = yTop + 0.00195
    const cornY3 = yTop + 0.00325
    for (const side of sides) {
      const ac = (side.a0 + side.a1) / 2
      const ext = side.span + 0.0032
      // 檐下橡木枋
      pbx(side, stageU, 'm', FRAME, ext, 0.00145, 0.0030, ac, cornY1, 0.00125, 0.94)
      // 铁蓝束腰与暗青铜线
      pbx(side, stageU, 'm', IRON_BLUE_DARK, ext + 0.0008, 0.00115, 0.0037, ac, cornY2, 0.00165, 0.96)
      pbx(side, stageU, 'g', BRONZE_DARK, ext + 0.0012, 0.00034, 0.0040, ac, cornY2 - 0.00038, 0.00186, 0.94)
      // 檐口压顶
      pbx(side, stageU, 'm', OAK_DEEP, ext + 0.0016, 0.00105, 0.0043, ac, cornY3, 0.0020, 0.94)
      pbx(side, stageU, 'g', BRONZE, ext + 0.0012, 0.00028, 0.0045, ac, Math.min(yCeil - 0.00045, cornY3 + 0.00058), 0.0021, 0.92)
    }

    // 围檐下橡木桁架端头与石托垫块
    for (const side of sides) {
      const n = clamp(Math.round(side.span / 0.0095) + 1, 3, 7)
      for (let i = 0; i < n; i++) {
        const a = side.a0 + (side.span * i) / (n - 1)
        const yb = yTop - 0.00055
        pbx(side, stageU, 'm', i % 2 ? OAK_DEEP : OAK, 0.0036, 0.00185, 0.0023, a, yb, 0.00255, 0.94)
        pbx(side, stageU, 'g', i % 2 ? BRONZE : IRON_BLUE_LIT, 0.0021, 0.00078, 0.0015, a, yb + 0.00095, 0.00320, i % 2 ? 0.98 : 0.9)
        pbx(side, stageU, 'g', BRONZE_DARK, 0.0046, 0.00052, 0.00085, a, yb - 0.00072, 0.00330, 0.92)
      }
    }

    // 四角围檐锻铁吊灯与铁蓝垂饰
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cx = sx <= 0 ? ux0 : ux1
      const cz = sz <= 0 ? uz0 : uz1
      const y = yTop - 0.0007
      cyl(stageU, 'g', IRON_DARK, 0.00055, 0.00055, 0.0016, 6, cx + sx * 0.0018, y + 0.0002, cz + sz * 0.0018, 0, 0, 0, 0.9)
      sph(stageU, 'l', LAMP, 0.00105, 6, 4, cx + sx * 0.0018, y - 0.0012, cz + sz * 0.0018, 0.86, 1.25, 0.86, 0.96)
      sph(stageU, 'g', IRON_BLUE_LIT, 0.00062, 5, 4, cx + sx * 0.0018, y - 0.0025, cz + sz * 0.0018, 1, 1.4, 1, 0.92)
    }

    // 正面青铜盾徽（铁框、铁蓝盾心、几何绳结与铁蓝三角旌旗）
    {
      const pw = Math.min(0.026, frontSide.span * 0.44)
      const ph = Math.min(0.0064, (yTop - yBase) * 0.34)
      const py = yTop - ph / 2 - 0.0008
      const poff = 0.00235
      pbx(frontSide, stageU, 'm', OAK_DARK, pw + 0.0020, ph + 0.0016, 0.0013, midX, py, poff, 0.94)
      // 青铜框四边
      pbx(frontSide, stageU, 'g', BRONZE, pw + 0.0024, 0.00055, 0.0015, midX, py + ph / 2 + 0.0006, poff + 0.00035, 0.98)
      pbx(frontSide, stageU, 'g', BRONZE, pw + 0.0024, 0.00055, 0.0015, midX, py - ph / 2 - 0.0006, poff + 0.00035, 0.98)
      pbx(frontSide, stageU, 'g', BRONZE_DARK, 0.00055, ph + 0.0012, 0.0015, midX - pw / 2 - 0.0007, py, poff + 0.00035, 0.94)
      pbx(frontSide, stageU, 'g', BRONZE_DARK, 0.00055, ph + 0.0012, 0.0015, midX + pw / 2 + 0.0007, py, poff + 0.00035, 0.94)
      // 铁蓝盾心
      pbx(frontSide, stageU, 'm', IRON_BLUE_DARK, pw * 0.94, ph * 0.82, 0.00045, midX, py, poff + 0.00045, 0.96)
      // 盾心几何绳结边线
      pbx(frontSide, stageU, 'g', BRONZE_DARK, pw * 0.86, 0.00026, 0.00038, midX, py + ph * 0.29, poff + 0.00072, 0.9)
      pbx(frontSide, stageU, 'g', BRONZE_DARK, pw * 0.86, 0.00026, 0.00038, midX, py - ph * 0.29, poff + 0.00072, 0.9)
      // 几何绳结浮雕（四枚错落青铜结块）
      for (let i = 0; i < 4; i++) {
        const gx = midX + (i - 1.5) * pw * 0.215
        const gh = ph * (i % 2 ? 0.38 : 0.46)
        pbx(frontSide, stageU, 'g', i % 2 ? BRONZE_LIT : BRONZE, pw * 0.115, gh, 0.00062, gx, py, poff + 0.00085, i % 2 ? 1.0 : 0.95)
        if (i % 2) pbx(frontSide, stageU, 'g', BRONZE_DARK, pw * 0.075, 0.00034, 0.00045, gx, py + gh * 0.12, poff + 0.00118, 0.92)
      }
      // 盾上铁蓝三角旌旗（addTris）
      const crestBase = py + ph / 2 + 0.0014
      const crestApex = Math.min(yCeil - 0.0004, crestBase + 0.0026)
      if (crestApex > crestBase + 0.0008) {
        const cx = midX, half = pw * 0.30, zf = frontSide.base + frontSide.sign * (poff + 0.0006)
        const triFront = [
          [[cx - half, crestBase, zf], [cx + half, crestBase, zf], [cx, crestApex, zf]],
          [[cx + half, crestBase, zf + 0.0004], [cx - half, crestBase, zf + 0.0004], [cx, crestApex, zf + 0.0004]]
        ]
        tri(stageU, 'm', IRON_BLUE, triFront, 0.96)
        sph(stageU, 'g', BRONZE_LIT, 0.00082, 6, 4, cx, crestApex + 0.0002, zf, 1, 1.2, 0.8, 0.98)
      }
    }

    // 正面铁蓝长幡与几何绳结（中央隔扇两侧）
    {
      const cw = frontSide.span / nF
      const coupletH = Math.min(0.0155, (yTop - yBase) * 0.72)
      const coupletW = Math.min(0.0026, cw * 0.30)
      const cyC = yBase + (yTop - yBase) * 0.47
      const offC = 0.00218
      const offsets = nF % 2 === 1
        ? [-(cw * 0.86), cw * 0.86]
        : [-(cw * 0.54), cw * 0.54]
      for (let s = 0; s < 2; s++) {
        const ax = midX + offsets[s]
        // 铁蓝长幡底板
        pbx(frontSide, stageU, 'm', IRON_BLUE_DARK, coupletW, coupletH, 0.0010, ax, cyC, offC, 0.95)
        // 青铜双边与上下箍
        pbx(frontSide, stageU, 'g', BRONZE_DARK, 0.00036, coupletH, 0.00125, ax - coupletW * 0.36, cyC, offC + 0.00025, 0.94)
        pbx(frontSide, stageU, 'g', BRONZE_DARK, 0.00036, coupletH, 0.00125, ax + coupletW * 0.36, cyC, offC + 0.00025, 0.94)
        pbx(frontSide, stageU, 'g', BRONZE, coupletW * 0.92, 0.00038, 0.00128, ax, cyC + coupletH * 0.49, offC + 0.00025, 0.96)
        pbx(frontSide, stageU, 'g', BRONZE, coupletW * 0.92, 0.00038, 0.00128, ax, cyC - coupletH * 0.49, offC + 0.00025, 0.96)
        // 绳结纹样：每幡五组错落交织铜线
        for (let g = 0; g < 5; g++) {
          const gy = cyC + (2 - g) * coupletH * 0.165
          const gw = coupletW * (g % 2 ? 0.58 : 0.72)
          pbx(frontSide, stageU, 'g', g % 2 ? IRON_BLUE_LIT : BRONZE, gw, 0.00034, 0.0005, ax, gy, offC + 0.00085, 0.96)
          if (g % 2 === 0) {
            pbx(frontSide, stageU, 'g', BRONZE_DARK, 0.00034, coupletH * 0.085, 0.00046, ax + coupletW * 0.22, gy - coupletH * 0.035, offC + 0.00086, 0.9)
          }
        }
      }
    }
  }
}
