// 潮生纪 · 神殿地面庭院装饰（仅 temple）
// 只使用 buildingArt.js 传入的局部建模 API，所有构件位于局部 ±0.065 内，stage 仅 0 / 7。

export function addCourt(args) {
  const a = args || {}
  const bp = a.bp || {}
  const building = !bp.building ? 'temple' : bp.building
  if (building !== 'temple') return 0
  if (typeof a.addBox !== 'function' || typeof a.addCyl !== 'function' ||
      typeof a.addSphere !== 'function' || typeof a.addBar !== 'function' ||
      typeof a.addTris !== 'function') return 0

  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const iClamp = (v, lo, hi) => clamp(Math.round(num(v, lo)), lo, hi)

  const bays = iClamp(bp.bays, 2, 4)
  const depthN = iClamp(bp.depth, 2, 3)
  const steps = iClamp(bp.steps, 1, 4)
  const courtyard = !!bp.courtyard
  const site = bp.site === 'east' || bp.site === 'west' ? bp.site : 'south'

  const W = Math.max(0.02, num(a.W, 0.026 * bays))
  const D = Math.max(0.02, num(a.D, 0.028 * depthN))
  const baseW = Math.max(0.03, num(a.baseW, W + 0.010))
  const baseD = Math.max(0.03, num(a.baseD, D + 0.010))
  const stairW = Math.max(0.012, num(a.stairW, clamp(Math.min(W * 0.46, bays * 0.0135), 0.016, 0.030)))
  const stoneDark = typeof a.stoneDark === 'string' ? a.stoneDark : '#6e6b60'
  const stoneCol = typeof a.stoneCol === 'string' ? a.stoneCol : '#918d7f'
  const stoneLit = typeof a.stoneLit === 'string' ? a.stoneLit : '#aba593'
  const elemGlow = typeof a.elemGlow === 'string' ? a.elemGlow : '#8fd7cb'

  const bx = baseW / 2
  const bz = baseD / 2
  const stairHalf = stairW / 2
  const LIM = 0.0636
  const maxX = LIM
  const maxZ = LIM

  // 与 buildingArt.js 台基、垂带石、方位石碑对齐
  const baseOuterX = bx + 0.0020
  const baseOuterZ = bz + 0.0020
  const steleX = site === 'east' ? bx + 0.0055 : site === 'west' ? -(bx + 0.0055) : stairHalf + 0.008
  const steleZ = site === 'south' ? bz + 0.0030 : bz + 0.0020
  const steleR = 0.0028
  const clearX = baseOuterX + (courtyard ? 0.0048 : 0.0008)
  const clearZ = baseOuterZ + (courtyard ? 0.0068 : 0.0008)

  let calls = 0
  const CAP = 596
  function B(stage, kind, hex, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, shade = 1) {
    if (calls >= CAP) return
    if (!Number.isFinite(w + h + d + x + y + z)) return
    calls++
    a.addBox(stage, kind, hex, Math.max(w, 1e-4), Math.max(h, 1e-4), Math.max(d, 1e-4), x, y, z, rx, ry, rz, shade)
  }
  function C(stage, kind, hex, rTop, rBot, h, seg, x, y, z, rx = 0, ry = 0, rz = 0, shade = 1, open = false) {
    if (calls >= CAP) return
    if (!Number.isFinite(rTop + rBot + h + x + y + z)) return
    calls++
    a.addCyl(stage, kind, hex, Math.max(rTop, 1e-5), Math.max(rBot, 1e-5), Math.max(h, 1e-4), seg, x, y, z, rx, ry, rz, shade, open)
  }
  function S(stage, kind, hex, r, ws, hs, x, y, z, sx = 1, sy = 1, sz = 1, shade = 1) {
    if (calls >= CAP) return
    if (!Number.isFinite(r + x + y + z)) return
    calls++
    a.addSphere(stage, kind, hex, Math.max(r, 1e-5), ws, hs, x, y, z, sx, sy, sz, shade)
  }
  function BAR(stage, kind, hex, p0, p1, w, h, shade = 1) {
    if (calls >= CAP) return
    calls++
    a.addBar(stage, kind, hex, p0, p1, Math.max(w, 1e-4), Math.max(h, 1e-4), shade)
  }
  function TRI(stage, kind, hex, tris, shade = 1) {
    if (calls >= CAP || !Array.isArray(tris) || !tris.length) return
    calls++
    a.addTris(stage, kind, hex, tris, shade)
  }

  // 暖灰古石、青铜、浅色石灰岩、锻铁与水色
  const SLAB = ['#878176', '#938c7f', '#7c766c', '#8d8679', '#817b71', '#989083', '#767168']
  const SLAB_DARK = '#6b665d'
  const WARM_DARK = '#5f5a51'
  const BRONZE_DARK = '#5c4a2c'
  const BRONZE = '#9a7a45'
  const BRONZE_LIT = '#c9a45f'
  const IRON = '#3b4046'
  const IRON_DARK = '#25292e'
  const OAK = '#5b4229'
  const LIMESTONE = '#d8d2c3'
  const LIMESTONE_DARK = '#b9b3a4'
  const WATER_D = '#24464b'
  const WATER_M = '#3b7478'
  const WATER_L = '#7fb9b2'
  const WATER_GLOW = '#a9ddd2'
  const LAMP = '#e3b060'
  const LAMP_LIT = '#ffd48a'
  const LEAF = '#4c7659'
  const LEAF_D = '#355942'
  const LILY = '#e6ddd0'

  const h3 = (i, j, k) => {
    let h = (Math.imul(i | 0, 73856093) ^ Math.imul(j | 0, 19349663) ^ Math.imul(k | 0, 83492791)) >>> 0
    h ^= h >>> 13
    h = Math.imul(h, 1274126177) >>> 0
    return (h ^ (h >>> 16)) >>> 0
  }

  // ───────────── 1. 环绕台基的错落暖灰石板 ─────────────
  if (!courtyard) {
    function paveBand(x0, x1, z0, z1, nxBase, nzBase, skipFront) {
      const bw = x1 - x0, bd = z1 - z0
      if (bw < 0.0016 || bd < 0.0016) return
      const gap = 0.00042
      for (let j = 0; j < nzBase; j++) {
        const za = z0 + bd * j / nzBase, zb = z0 + bd * (j + 1) / nzBase
        const nx = nxBase + ((j & 1) ? 1 : 0)
        for (let i = 0; i < nx; i++) {
          const xa = x0 + bw * i / nx, xb = x0 + bw * (i + 1) / nx
          const tx = (xa + xb) * 0.5, tz = (za + zb) * 0.5
          const w = xb - xa - gap, d = zb - za - gap
          if (w < 0.0011 || d < 0.0011) continue
          if (skipFront && Math.abs(tx) < stairHalf + 0.0044 && tz > bz - 0.001) continue
          const hh = 0.00084 + ((h3(i + 3, j + 5, nx + nzBase) % 7) * 0.000075)
          const col = SLAB[h3(i * 3 + 1, j * 5 + 2, nx + 11) % SLAB.length]
          const shade = 0.88 + ((h3(i + 7, j + 3, 17) % 12) * 0.012)
          B(0, 'm', col, w, hh, d, tx, hh * 0.5, tz, 0, 0, 0, shade)
        }
      }
    }

    const sideW = maxX - clearX
    if (sideW > 0.0018) {
      const nx = clamp(Math.round(sideW / 0.0095), 1, 3)
      const nz = clamp(Math.round((2 * maxZ) / 0.0098), 6, 15)
      paveBand(clearX, maxX, -maxZ, maxZ, nx, nz, false)
      paveBand(-maxX, -clearX, -maxZ, maxZ, nx, nz, false)
    }
    const backD = -clearZ - (-maxZ)
    if (backD > 0.0018) {
      const nx = clamp(Math.round((2 * clearX) / 0.0105), 3, 12)
      const nz = clamp(Math.round(backD / 0.0095), 1, 4)
      paveBand(-clearX, clearX, -maxZ, -clearZ, nx, nz, false)
    }
    const frontD = maxZ - clearZ
    if (frontD > 0.0018) {
      const nx = clamp(Math.round((2 * clearX) / 0.0105), 3, 12)
      const nz = clamp(Math.round(frontD / 0.0095), 1, 4)
      paveBand(-clearX, clearX, clearZ, maxZ, nx, nz, true)
    }

    // 暖灰石板间点缀少量深色石屑与暗绿苔痕
    const pebbleSpots = [
      [-(clearX + sideW * 0.5), -maxZ + 0.004],
      [clearX + sideW * 0.5, -maxZ + 0.004],
      [-(clearX + sideW * 0.5), maxZ - 0.005],
      [clearX + sideW * 0.5, maxZ - 0.005]
    ]
    for (let i = 0; i < pebbleSpots.length; i++) {
      const [px, pz] = pebbleSpots[i]
      if (Math.abs(px) > maxX - 0.002 || Math.abs(pz) > maxZ - 0.002) continue
      S(0, 'm', i % 2 ? SLAB_DARK : '#5c6853', 0.0011, 5, 3, px, 0.00145, pz, 1.25, 0.42, 0.9, 0.82)
    }
  }

  // ───────────── 2. 青铜边饰与铆钉 ─────────────
  if (!courtyard) {
    const tx = baseOuterX + 0.00045
    const tz = baseOuterZ + 0.00045
    const tw = 0.00056
    const hy = 0.00155
    const yTrim = hy + 0.00022
    function goldStrip(x0, x1, z0, z1) {
      const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0)
      if (w < 0.0010 || d < 0.0004) return
      B(0, 'g', BRONZE_DARK, w, 0.00044, d, (x0 + x1) * 0.5, yTrim, (z0 + z1) * 0.5, 0, 0, 0, 0.94)
    }
    goldStrip(-tx - tw * 0.5, tx + tw * 0.5, -tz - tw * 0.5, -tz + tw * 0.5)
    goldStrip(-tx - tw * 0.5, -tx + tw * 0.5, -tz + tw * 0.5, tz - tw * 0.5)
    goldStrip(tx - tw * 0.5, tx + tw * 0.5, -tz + tw * 0.5, tz - tw * 0.5)

    // 前边：避开石阶通道与方位石碑
    const stairGap = stairHalf + 0.0032
    function addFrontGold(xa, xb) {
      if (xb - xa < 0.0012) return
      if (Math.abs(steleZ - tz) < 0.0032 && steleX > xa - 0.002 && steleX < xb + 0.002) {
        const cut = steleR + 0.0007
        if (steleX - cut - xa > 0.0012) goldStrip(xa, steleX - cut, tz - tw * 0.5, tz + tw * 0.5)
        if (xb - (steleX + cut) > 0.0012) goldStrip(steleX + cut, xb, tz - tw * 0.5, tz + tw * 0.5)
      } else {
        goldStrip(xa, xb, tz - tw * 0.5, tz + tw * 0.5)
      }
    }
    addFrontGold(-tx - tw * 0.5, -stairGap)
    addFrontGold(stairGap, tx + tw * 0.5)

    // 四角青铜铆钉
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      S(0, 'g', BRONZE, 0.00092, 6, 4, sx * tx, yTrim + 0.00044, sz * tz, 1, 0.62, 1, 0.96)
    }

    // 侧边铺地中嵌青铜菱形几何绳结
    const sideW = maxX - clearX
    if (sideW > 0.0022) {
      const cx = clearX + sideW * 0.5
      const d = Math.min(0.00125, sideW * 0.31)
      const yIn = 0.00141
      const zs = [-(bz * 0.62), bz * 0.30]
      for (const sx of [-1, 1]) for (const zz of zs) {
        const x = sx * cx
        if (Math.abs(x) + d > maxX || Math.abs(zz) + d > maxZ) continue
        if (Math.hypot(x - steleX, zz - steleZ) < steleR + d + 0.0008) continue
        const A = [x - d, yIn, zz], P = [x, yIn, zz + d], R = [x + d, yIn, zz], Q = [x, yIn, zz - d]
        TRI(0, 'g', BRONZE, [[A, P, R], [A, R, Q]], 0.96)
      }
    }
  }

  // ───────────── 3. 后侧浅水石渠（水系装饰） ─────────────
  if (!courtyard) {
    const rillZ = -(baseOuterZ + 0.0019)
    const span = Math.min(bx - 0.003, maxX - 0.006)
    if (Math.abs(rillZ) + 0.0018 < maxZ && span > 0.010) {
      const yBase = 0.00158
      B(0, 'm', stoneDark, 2 * span + 0.0032, 0.00038, 0.0030, 0, yBase, rillZ, 0, 0, 0, 0.82)
      B(0, 'm', WATER_D, 2 * span, 0.00020, 0.00145, 0, yBase + 0.00028, rillZ, 0, 0, 0, 0.96)
      for (const sz of [-1, 1]) {
        B(0, 'm', LIMESTONE_DARK, 2 * span + 0.0030, 0.00052, 0.00042, 0, yBase + 0.00040, rillZ + sz * 0.00131, 0, 0, 0, 0.92)
      }
      for (const sx of [-1, 1]) {
        B(0, 'g', BRONZE_DARK, 0.00085, 0.00030, 0.0027, sx * span, yBase + 0.00052, rillZ, 0, 0, 0, 0.94)
      }
      for (let i = 0; i < 6; i++) {
        const x = -span * 0.76 + (span * 1.52 * i) / 5
        const w = 0.0028 + (i % 3) * 0.0011
        B(0, 'l', WATER_GLOW, w, 0.00007, 0.00058, x, yBase + 0.00041, rillZ + ((i % 2) ? 0.00028 : -0.00026), 0, 0, 0, 0.72 + 0.08 * (i % 2))
      }
      const leafXs = [-span * 0.42, span * 0.16, span * 0.58]
      for (let i = 0; i < leafXs.length; i++) {
        C(0, 'm', i === 1 ? LEAF : LEAF_D, 0.00105, 0.00105, 0.00018, 8, leafXs[i], yBase + 0.00044, rillZ + ((i % 2) ? -0.00025 : 0.00022), 0, 0, 0, 0.94)
      }
      for (const fx of [-span * 0.2, span * 0.36]) {
        B(0, 'g', BRONZE, 0.0011, 0.00006, 0.00038, fx, yBase + 0.00046, rillZ + 0.00012, 0, 0.5, 0, 0.92)
      }
    }
  }

  // ───────────── 4. 四角石灰岩墩与青铜盾饰 ─────────────
  if (!courtyard) {
    const marginX = maxX - baseOuterX
    const marginZ = maxZ - baseOuterZ
    const half = clamp(Math.min(marginX * 0.47, marginZ * 0.47, 0.0029), 0.00175, 0.0029)
    if (half >= 0.00175) {
      const sc = half / 0.0029
      const cx = Math.min(baseOuterX + 0.0008 + half, maxX - half)
      const czBase = Math.min(baseOuterZ + 0.0008 + half, maxZ - half)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        let px = sx * cx
        let pz = sz * czBase
        if (Math.hypot(px - steleX, pz - steleZ) < half + steleR + 0.0008) {
          const zTry = Math.min(maxZ - half, pz + 0.0064)
          if (Math.hypot(px - steleX, zTry - steleZ) >= half + steleR + 0.0008) pz = zTry
          else continue
        }
        let y = 0.00112
        let h = 0.00115 * sc
        B(0, 'm', WARM_DARK, half * 2, h, half * 2, px, y + h * 0.5, pz, 0, 0, 0, 0.84)
        y += h
        h = 0.00034 * sc
        B(0, 'g', BRONZE_DARK, half * 1.86, h, half * 1.86, px, y + h * 0.5, pz, 0, 0, 0, 0.94)
        y += h
        const shaftH = 0.00355 * sc
        const shaftMid = y + shaftH * 0.5
        B(0, 'm', LIMESTONE, half * 1.64, shaftH, half * 1.64, px, shaftMid, pz, 0, 0, 0, 0.98)
        y += shaftH
        h = 0.00033 * sc
        B(0, 'g', BRONZE, half * 1.82, h, half * 1.82, px, y + h * 0.5, pz, 0, 0, 0, 0.97)
        y += h
        h = 0.00080 * sc
        B(0, 'm', LIMESTONE, half * 2.02, h, half * 2.02, px, y + h * 0.5, pz, 0, 0, 0, 0.96)
        y += h
        h = 0.00034 * sc
        B(0, 'g', BRONZE_LIT, half * 1.44, h, half * 1.44, px, y + h * 0.5, pz, 0, 0, 0, 0.98)
        y += h
        S(7, 'g', BRONZE, 0.00105 * sc, 6, 4, px, y + 0.00075 * sc, pz, 1, 1.12, 1, 0.98)
        // 外侧面青铜盾牌与盾心铆钉
        B(0, 'g', BRONZE, 0.00022 * sc, 0.00136 * sc, 0.00110 * sc,
          px + sx * (half * 0.825), shaftMid, pz, 0, 0, 0, 0.94)
        S(0, 'g', BRONZE_LIT, 0.00020 * sc, 5, 4,
          px + sx * (half * 0.825 + 0.00018), shaftMid, pz, 1, 1.15, 1, 0.98)
        B(0, 'g', BRONZE, 0.00110 * sc, 0.00136 * sc, 0.00022 * sc,
          px, shaftMid, pz + sz * (half * 0.825), 0, 0, 0, 0.94)
        S(0, 'g', BRONZE_LIT, 0.00020 * sc, 5, 4,
          px, shaftMid, pz + sz * (half * 0.825 + 0.00018), 1, 1.15, 1, 0.98)
      }
    }
  }

  // ───────────── 5. 阶前两侧锻铁灯柱 ─────────────
  const frontStartZ = baseOuterZ + (courtyard ? 0.0065 : 0.0009)
  const frontAvail = maxZ - frontStartZ
  const lanternBaseR = 0.00345
  let lanternZ = Math.min(maxZ - lanternBaseR - 0.0002, bz + (courtyard ? 0.0112 : 0.0072))
  if (frontAvail < 0.0072) lanternZ = Math.min(maxZ - lanternBaseR - 0.0001, frontStartZ + 0.0037)

  for (const sx of [-1, 1]) {
    let lx = sx * Math.min(maxX - lanternBaseR - 0.0002, stairHalf + 0.0068)
    let lz = lanternZ
    if (Math.hypot(lx - steleX, lz - steleZ) < lanternBaseR + steleR + 0.0007) {
      const tryZ = Math.min(maxZ - lanternBaseR - 0.0002, lz + 0.0038)
      if (Math.hypot(lx - steleX, tryZ - steleZ) >= lanternBaseR + steleR + 0.0007) lz = tryZ
      else continue
    }
    if (Math.abs(lx) + lanternBaseR > maxX + 1e-6 || Math.abs(lz) + lanternBaseR > maxZ + 1e-6) continue
    if (frontAvail < 0.0045) continue

    let y = 0.00112
    let h = 0.00155
    C(0, 'm', WARM_DARK, 0.00295, lanternBaseR, h, 8, lx, y + h * 0.5, lz, 0, 0, 0, 0.86)
    y += h
    h = 0.00085
    C(0, 'm', LIMESTONE, 0.00220, 0.00270, h, 8, lx, y + h * 0.5, lz, 0, 0, 0, 0.97)
    y += h
    h = 0.00072
    C(0, 'g', IRON_DARK, 0.00145, 0.00185, h, 6, lx, y + h * 0.5, lz, 0, 0, 0, 0.9)
    y += h
    h = 0.00355
    C(0, 'g', IRON, 0.00082, 0.00108, h, 6, lx, y + h * 0.5, lz, 0, 0, 0, 0.92)
    y += h
    h = 0.00048
    C(0, 'g', BRONZE_DARK, 0.00172, 0.00124, h, 8, lx, y + h * 0.5, lz, 0, 0, 0, 0.95)
    y += h
    h = 0.00046
    B(0, 'g', IRON_DARK, 0.00365, h, 0.00365, lx, y + h * 0.5, lz, 0, 0, 0, 0.95)
    y += h
    const pillarH = 0.00235
    const pillarOff = 0.00125
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      B(0, 'g', IRON_DARK, 0.00042, pillarH, 0.00042,
        lx + dx * pillarOff, y + pillarH * 0.5, lz + dz * pillarOff, 0, 0, 0, 0.96)
    }
    S(7, 'l', LAMP, 0.00138, 7, 5, lx, y + pillarH * 0.47, lz, 1, 1.28, 1, 1)
    S(7, 'l', LAMP_LIT, 0.00078, 6, 4, lx, y + pillarH * 0.56, lz, 0.92, 1.35, 0.92, 1)
    y += pillarH
    h = 0.00034
    B(0, 'g', IRON, 0.00400, h, 0.00400, lx, y + h * 0.5, lz, 0, 0, 0, 0.97)
    y += h
    h = 0.00205
    C(0, 'g', IRON_DARK, 0.00068, 0.00375, h, 4, lx, y + h * 0.5, lz, 0, Math.PI / 4, 0, 0.88)
    y += h
    h = 0.00040
    C(0, 'g', BRONZE_DARK, 0.00050, 0.00100, h, 6, lx, y + h * 0.5, lz, 0, 0, 0, 0.98)
    y += h
    S(7, 'g', BRONZE, 0.00082, 6, 4, lx, y + 0.00062, lz, 1, 1.18, 1, 0.98)
  }

  // ───────────── 6. 阶前两侧小水镜池与浮叶 ─────────────
  if (frontAvail > 0.0070) {
    const pondR = clamp(Math.min(frontAvail * 0.35, 0.0072), 0.0036, 0.0072)
    const outerR = pondR * 1.18 + 0.0002
    const pondZ = clamp(frontStartZ + frontAvail * (courtyard ? 0.46 : 0.60), -maxZ + outerR, maxZ - outerR)
    let pondX = stairHalf + 0.0120 + pondR * 1.08
    pondX = Math.min(pondX, maxX - outerR)
    for (const sx of [-1, 1]) {
      let px = sx * pondX
      let pz = pondZ
      if (Math.hypot(px - steleX, pz - steleZ) < outerR + steleR + 0.0008) {
        const push = outerR + steleR + 0.0012 - Math.hypot(px - steleX, pz - steleZ)
        const tryX = px + sx * push
        if (Math.abs(tryX) + outerR <= maxX) px = tryX
        else {
          const tryZ = Math.min(maxZ - outerR, pz + push)
          if (Math.hypot(px - steleX, tryZ - steleZ) >= outerR + steleR + 0.0008) pz = tryZ
          else continue
        }
      }
      if (Math.hypot(px - steleX, pz - steleZ) < outerR + steleR + 0.0006) continue
      if (Math.abs(px) + outerR > maxX || Math.abs(pz) + outerR > maxZ) continue

      const rimR = pondR * 1.12
      const y0 = 0.00116
      C(0, 'm', WARM_DARK, pondR * 0.98, pondR * 1.06, 0.00150, 12, px, y0 + 0.00075, pz, 0, 0, 0, 0.84)
      const nRim = 8
      for (let k = 0; k < nRim; k++) {
        const ang = (k + 0.5) * Math.PI * 2 / nRim
        const rx = px + Math.cos(ang) * pondR * 1.01
        const rz = pz + Math.sin(ang) * pondR * 1.01
        const tang = (Math.PI * 2 * rimR / nRim) * 0.70
        const hex = k % 3 === 0 ? stoneLit : k % 3 === 1 ? stoneCol : LIMESTONE_DARK
        B(0, 'm', hex, tang, 0.00132, 0.00195, rx, y0 + 0.00066, rz, 0, -(ang + Math.PI / 2), 0, 0.9 + 0.04 * (k % 2))
      }
      const waterTop = y0 + 0.00238
      C(0, 'm', WATER_D, pondR * 0.79, pondR * 0.76, 0.00076, 12, px, waterTop - 0.00038, pz, 0, 0, 0, 0.96)
      C(0, 'm', WATER_M, pondR * 0.58, pondR * 0.64, 0.00020, 10, px - pondR * 0.10, waterTop + 0.00004, pz - pondR * 0.08, 0, 0, 0, 0.94)
      C(0, 'l', WATER_L, pondR * 0.36, pondR * 0.42, 0.00012, 8, px + pondR * 0.12, waterTop + 0.00012, pz + pondR * 0.08, 0, 0, 0, 0.76)
      C(0, 'l', WATER_GLOW, pondR * 0.17, pondR * 0.20, 0.00009, 7, px - pondR * 0.02, waterTop + 0.00018, pz - pondR * 0.02, 0, 0, 0, 0.88)
      for (let k = 0; k < 3; k++) {
        const ang = k * 2.1 + (sx > 0 ? 0.7 : 0)
        const rr = pondR * (0.42 + k * 0.11)
        S(0, 'l', WATER_GLOW, pondR * 0.085, 5, 3,
          px + Math.cos(ang) * rr, waterTop + 0.00013, pz + Math.sin(ang) * rr,
          1.9, 0.22, 0.72, 0.66 + k * 0.08)
      }
      const pads = [
        [-0.34, -0.20, 0.27],
        [0.22, -0.30, 0.22],
        [0.34, 0.24, 0.24],
        [-0.18, 0.34, 0.20]
      ]
      for (let k = 0; k < pads.length; k++) {
        const [ox, oz, rr] = pads[k]
        C(0, 'm', k % 2 ? LEAF : LEAF_D, pondR * rr, pondR * rr, 0.00019, 8,
          px + pondR * ox, waterTop + 0.00021, pz + pondR * oz, 0, k * 0.6, 0, 0.9 + 0.05 * (k % 2))
      }
      const fx = px + pondR * 0.22, fz = pz - pondR * 0.30, fy = waterTop + 0.00034
      for (let k = 0; k < 5; k++) {
        const ang = k * Math.PI * 2 / 5 - Math.PI / 2
        const pr = pondR * 0.15
        S(0, 'm', k % 2 ? LILY : '#d3c9bc', pondR * 0.085, 6, 4,
          fx + Math.cos(ang) * pr, fy + pondR * 0.035, fz + Math.sin(ang) * pr,
          0.85, 1.20, 0.48, 0.94)
      }
      S(0, 'g', BRONZE_DARK, pondR * 0.055, 6, 4, fx, fy + pondR * 0.075, fz, 1, 1.05, 1, 0.96)
      const bx2 = px - pondR * 0.30, bz2 = pz + pondR * 0.18
      C(0, 'm', '#587b50', pondR * 0.022, pondR * 0.042, pondR * 0.24, 5, bx2, waterTop + pondR * 0.13, bz2, 0, 0, 0, 0.9)
      S(0, 'm', '#6b4d32', pondR * 0.050, 5, 4, bx2, waterTop + pondR * 0.25, bz2, 0.8, 1.7, 0.8, 0.94)
      const reeds = [
        [-0.78, 0.30, 0.56, 0.16],
        [-0.68, 0.46, 0.72, -0.12],
        [0.62, -0.52, 0.64, 0.20]
      ]
      for (const [ox, oz, hh, lean] of reeds) {
        const rx = px + pondR * ox, rz = pz + pondR * oz
        BAR(0, 'm', '#587b50',
          [rx, waterTop - 0.0001, rz],
          [rx + pondR * lean, waterTop + pondR * hh, rz + pondR * 0.08],
          0.00038, 0.00038, 0.9)
        S(0, 'm', '#6f8f5a', pondR * 0.055, 4, 3,
          rx + pondR * lean, waterTop + pondR * hh, rz + pondR * 0.08, 0.55, 1.9, 0.55, 0.9)
      }
      for (const k of [1, 4]) {
        const ang = (k + 0.5) * Math.PI * 2 / nRim
        S(0, 'g', BRONZE, 0.00052, 5, 4,
          px + Math.cos(ang) * pondR * 1.01, y0 + 0.00142, pz + Math.sin(ang) * pondR * 1.01,
          1, 0.7, 1, 0.96)
      }
    }
  }

  return calls
}
