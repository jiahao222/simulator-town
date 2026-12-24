// Ambient coastal & landscape life for 《潮生纪》 (pure 3D, stereo-VR ready).
// All animation uses simulation time (uniforms.simTime) so pausing freezes motion.
// No top-level DOM/WebGL access so pure helpers remain safe to import in Node.
import * as T from 'three'
import { rng } from './sim.js'

const { sin, cos, abs, max, min, sqrt, atan2, floor, PI } = Math
const TAU = PI * 2

export const OCEAN_RADIUS = 0.986
const LAND_RADIUS = 1.009

// Match atlas.js coast() radial displacement so surf ribbons & tufts seat cleanly.
export function surfaceRadius(h) {
  const t = max(0, min(1, (h - (-0.016)) / (0.031 - (-0.016))))
  const s = t * t * (3 - 2 * t)
  return OCEAN_RADIUS + (LAND_RADIUS - OCEAN_RADIUS) * s
}

// Match land.js boat trajectories analytically so wake & hull stay locked together.
export function boatPose(time, index) {
  const i = index ? 1 : 0
  const scale = i ? 0.71 : 1.0
  const lon = (i ? 0.33 : 0.08) + (i ? 0.12 : 0.16) * sin(time * 0.135 + i * 4)
  const lat = (i ? -0.643 : -0.505) + 0.027 * sin(0.29 * time + i)
  const r = 0.987 + 0.004 * sin(time * 2.7 + i)
  const yaw = -0.34 + 0.084 * sin(0.4 * time)
  const roll = 0.066 * sin(2 * time + i)
  const dLon = (i ? 0.12 : 0.16) * 0.135 * cos(time * 0.135 + i * 4)
  const dLat = 0.027 * 0.29 * cos(0.29 * time + i)
  const east = dLon * cos(lat)
  const south = -dLat
  // In basis(lon,lat): +X east, +Y up, +Z south. rotY(yaw) maps bow (+X) to (cos(yaw),0,-sin(yaw)).
  const vBow = east * cos(yaw) - south * sin(yaw)
  const vSide = east * sin(yaw) + south * cos(yaw)
  const speed = sqrt(east * east + south * south)
  return { lon, lat, r, yaw, roll, scale, vBow, vSide, speed }
}

// Jetty piling positions matching shipyard.js jetty().
export function jettyWaterPilings(coord, elevation) {
  const lon = -0.095, latStart = -0.21, step = 0.0148, bays = 14
  const pilings = []
  for (let i = 0; i <= bays; i++) {
    if (i % 2 !== 0 && i !== bays) continue
    const lat = latStart - i * step
    const h = elevation(coord(lon, lat))
    if (h >= 0.006) continue
    const isLanding = i >= 10 && i <= 14
    const halfW = isLanding ? 0.043 : 0.038
    const pileX = halfW - 0.007
    for (const s of [-1, 1]) {
      pilings.push({ lon: lon + (s * pileX) / max(0.25, cos(lat)), lat, r: 0.017, phase: (i * 0.71 + (s > 0 ? 1.4 : 0)) % TAU })
    }
  }
  return pilings
}

// Exact gradient of elevation in local tangent (east, north) coordinates.
function elevGrad(coord, elevation, lon, lat, eps = 0.010) {
  const cl = max(0.2, cos(lat))
  const hx1 = elevation(coord(lon + eps / cl, lat))
  const hx0 = elevation(coord(lon - eps / cl, lat))
  const hy1 = elevation(coord(lon, min(1.48, lat + eps)))
  const hy0 = elevation(coord(lon, max(-1.48, lat - eps)))
  return [(hx1 - hx0) / (2 * eps), (hy1 - hy0) / (2 * eps)]
}

// Pure marching-squares extraction along the real h ≈ -0.002 shoreline contour.
// Returns compact ordered coastal surf strip segments conforming to the island bays.
export function sampleCoastline(coord, elevation, opts = {}) {
  const iso = opts.iso ?? -0.002
  const maxSegs = opts.maxSegs ?? 320
  const lonMin = opts.lonMin ?? -1.95
  const lonMax = opts.lonMax ?? 1.95
  const latMin = opts.latMin ?? -1.12
  const latMax = opts.latMax ?? 1.12
  const cols = opts.cols ?? 68
  const rows = opts.rows ?? 40
  const dLon = (lonMax - lonMin) / cols
  const dLat = (latMax - latMin) / rows

  const grid = new Float32Array((cols + 1) * (rows + 1))
  for (let r = 0; r <= rows; r++) {
    const lat = latMin + r * dLat
    for (let c = 0; c <= cols; c++) {
      const lon = lonMin + c * dLon
      grid[r * (cols + 1) + c] = elevation(coord(lon, lat)) - iso
    }
  }

  const interp = (a, b, va, vb) => {
    const t = abs(vb - va) < 1e-6 ? 0.5 : max(0, min(1, -va / (vb - va)))
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }

  const raw = []
  for (let r = 0; r < rows; r++) {
    const lat0 = latMin + r * dLat, lat1 = lat0 + dLat
    for (let c = 0; c < cols; c++) {
      const lon0 = lonMin + c * dLon, lon1 = lon0 + dLon
      const v0 = grid[r * (cols + 1) + c]
      const v1 = grid[r * (cols + 1) + c + 1]
      const v2 = grid[(r + 1) * (cols + 1) + c + 1]
      const v3 = grid[(r + 1) * (cols + 1) + c]
      const code = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0)
      if (code === 0 || code === 15) continue
      const p0 = [lon0, lat0], p1 = [lon1, lat0], p2 = [lon1, lat1], p3 = [lon0, lat1]
      const pts = []
      if ((code & 1) !== ((code >> 1) & 1)) pts.push(interp(p0, p1, v0, v1))
      if (((code >> 1) & 1) !== ((code >> 2) & 1)) pts.push(interp(p1, p2, v1, v2))
      if (((code >> 2) & 1) !== ((code >> 3) & 1)) pts.push(interp(p2, p3, v2, v3))
      if (((code >> 3) & 1) !== (code & 1)) pts.push(interp(p3, p0, v3, v0))
      if (pts.length >= 2) {
        const pairs = pts.length === 4 ? [[pts[0], pts[1]], [pts[2], pts[3]]] : [[pts[0], pts[1]]]
        for (const [a, b] of pairs) {
          const midLon = (a[0] + b[0]) * 0.5
          const midLat = (a[1] + b[1]) * 0.5
          const ds = sqrt(((b[0] - a[0]) * cos(midLat)) ** 2 + (b[1] - a[1]) ** 2)
          if (ds < 0.008) continue
          // Prioritize the hero main bay & front hemisphere when respecting triangle budget.
          const frontScore = abs(midLon + 0.08) * 0.85 + abs(midLat - 0.02) * 0.65
          raw.push({ a, b, midLon, midLat, ds, frontScore })
        }
      }
    }
  }

  raw.sort((u, v) => u.frontScore - v.frontScore)
  const chosen = raw.slice(0, maxSegs)
  return chosen.map((seg, idx) => {
    const [gx, gy] = elevGrad(coord, elevation, seg.midLon, seg.midLat)
    const gl = sqrt(gx * gx + gy * gy) || 1
    // Seaward unit direction in (east, north) space points opposite elevation gradient.
    const seaE = -gx / gl, seaN = -gy / gl
    return { a: seg.a, b: seg.b, seaE, seaN, seed: (idx * 0.6180339) % 1 }
  })
}

// Seabird closed oceanic flight orbits kept strictly away from the village & VR hands.
export const BIRD_ORBITS = [
  { lon0: -0.05, lat0: -0.58, ax: 0.28, ay: 0.14, r0: 1.112, ar: 0.012, speed: 0.19, phase: 0.3, scale: 0.72 },
  { lon0: 0.26, lat0: -0.47, ax: 0.20, ay: 0.12, r0: 1.132, ar: 0.010, speed: -0.16, phase: 2.1, scale: 0.64 },
  { lon0: -0.58, lat0: -0.42, ax: 0.24, ay: 0.16, r0: 1.106, ar: 0.014, speed: 0.15, phase: 4.0, scale: 0.68 },
  { lon0: 0.84, lat0: -0.18, ax: 0.18, ay: 0.21, r0: 1.124, ar: 0.012, speed: 0.14, phase: 1.3, scale: 0.62 },
  { lon0: -1.02, lat0: -0.16, ax: 0.17, ay: 0.22, r0: 1.118, ar: 0.011, speed: -0.17, phase: 3.4, scale: 0.65 },
  { lon0: 0.06, lat0: -0.78, ax: 0.32, ay: 0.12, r0: 1.142, ar: 0.013, speed: 0.13, phase: 5.1, scale: 0.60 },
]

export function birdState(orbit, time) {
  const th = time * orbit.speed + orbit.phase
  const lon = orbit.lon0 + orbit.ax * cos(th)
  const lat = orbit.lat0 + orbit.ay * sin(th)
  const r = orbit.r0 + orbit.ar * sin(2 * th)
  const dLon = -orbit.ax * orbit.speed * sin(th)
  const dLat = orbit.ay * orbit.speed * cos(th)
  const east = dLon * cos(lat)
  const south = -dLat
  const yaw = atan2(-south, east)
  const bank = (orbit.speed >= 0 ? -0.26 : 0.26) * (0.75 + 0.25 * sin(th * 2))
  return { lon, lat, r, yaw, bank, east, south }
}

// Pure village road polylines matching atlas.js tracks(sites), used to frame dirt paths with tufts.
function buildRoadPolylines(sites) {
  const segs = []
  const addCurve = (a, b, amp) => {
    let prev = a
    for (let i = 1; i <= 14; i++) {
      const f = i / 14
      const cur = [
        a[0] + (b[0] - a[0]) * f + amp * sin(PI * f),
        a[1] + (b[1] - a[1]) * f + 0.39 * amp * sin(2 * PI * f),
      ]
      segs.push([prev, cur])
      prev = cur
    }
  }
  for (let i = 0; i < 4; i++) addCurve(sites[4], sites[i], 0.035)
  for (const [x, y, a, b] of [
    [-0.32, 0.45, -0.29, 0.40], [-0.15, 0.55, -0.094, 0.499], [0.022, 0.312, 0.046, 0.386],
    [-0.38, 0.29, -0.302, 0.393], [-0.34, 0.57, -0.29, 0.40], [0.154, 0.363, 0.138, 0.365],
    [0.3, 0.36, 0.225, 0.33], [0.175, 0.27, 0.12, 0.34], [0.03, 0.62, -0.09, 0.61],
  ]) addCurve([x, y], [a, b], 0.009)
  addCurve(sites[3], [-0.095, -0.21], 0.046)
  addCurve([-0.53, 0.32], [-0.89, 0.26], 0.016)
  return segs
}

function minRoadDist(lon, lat, segs) {
  const cl = max(0.25, cos(lat))
  let best = 9
  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i]
    const ax = a[0] * cl, ay = a[1], bx = b[0] * cl, by = b[1]
    const px = lon * cl, py = lat
    const dx = bx - ax, dy = by - ay
    const l2 = dx * dx + dy * dy
    const t = l2 > 1e-10 ? max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
    const d = sqrt((px - (ax + dx * t)) ** 2 + (py - (ay + dy * t)) ** 2)
    if (d < best) best = d
  }
  return best
}

// Building & field clearance circles (matching outdoors.js / land.js coordinates).
const DWELLING_CLEAR = [
  [-0.32, 0.45, 0.072], [-0.15, 0.55, 0.084], [0.022, 0.312, 0.068],
  [-0.38, 0.29, 0.056], [-0.34, 0.57, 0.068], [0.154, 0.363, 0.050],
  [0.30, 0.36, 0.094], [0.175, 0.27, 0.054], [0.03, 0.62, 0.054],
  [0.124, 0.115, 0.064], [0.252, 0.434, 0.058], [0.31, 0.36, 0.066],
  [-0.211, 0.687, 0.052], [-0.14, 0.42, 0.064], [-0.12, 0.19, 0.122],
]

// Pure placement of swaying forest-edge, road-edge, and headland grass tufts.
export function planTufts(coord, elevation, sites, targetCount = 320) {
  const rand = rng(90421)
  const segs = buildRoadPolylines(sites)
  const items = []
  const tooClose = (lon, lat, pad = 0) => {
    const cl = max(0.25, cos(lat))
    if (lon > -0.71 && lon < -0.45 && lat > 0.16 && lat < 0.49) return true
    for (const [x, y, rad] of DWELLING_CLEAR) {
      if (sqrt(((x - lon) * cl) ** 2 + (y - lat) ** 2) < rad + pad) return true
    }
    return false
  }

  // 1. Road-edge framing tufts (grounding dirt paths cleanly into turf).
  for (let i = 0; i < segs.length && items.length < 78; i += 2) {
    const [a, b] = segs[i]
    const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5
    const dx = b[0] - a[0], dy = b[1] - a[1], dl = sqrt(dx * dx + dy * dy) || 1
    const nx = -dy / dl, ny = dx / dl
    const side = (i & 2) ? 1 : -1
    const off = 0.029 + rand() * 0.017
    const lon = mx + nx * side * off / max(0.3, cos(my))
    const lat = my + ny * side * off
    const h = elevation(coord(lon, lat))
    if (h < 0.032 || tooClose(lon, lat)) continue
    items.push({ lon, lat, h, scale: 0.78 + rand() * 0.42, kind: 0, yaw: rand() * TAU, phase: rand() * TAU })
  }

  // 2. Building-skirt grounding tufts (hugging outside dwelling walls to banish floating feel).
  for (let d = 0; d < DWELLING_CLEAR.length && items.length < 118; d++) {
    const [bx, by, br] = DWELLING_CLEAR[d]
    const n = d >= 13 ? 3 : 2
    for (let k = 0; k < n; k++) {
      const ang = rand() * TAU
      const rad = br + 0.008 + rand() * 0.022
      const lon = bx + cos(ang) * rad / max(0.3, cos(by))
      const lat = by + sin(ang) * rad
      const h = elevation(coord(lon, lat))
      if (h < 0.032 || minRoadDist(lon, lat, segs) < 0.023 || tooClose(lon, lat, -0.004)) continue
      items.push({ lon, lat, h, scale: 0.85 + rand() * 0.45, kind: 1, yaw: rand() * TAU, phase: rand() * TAU })
    }
  }

  // 3. Forest-edge, mountain-foot, coastal-sedge, and wasteland-filling tufts.
  let guard = 0
  while (items.length < targetCount && guard < 4200) {
    guard++
    const lon = rand() * 2.95 - 1.48
    const lat = rand() * 1.85 - 0.62
    if (abs(lat) > 1.06) continue
    const h = elevation(coord(lon, lat))
    if (h < 0.022 || h > 0.44) continue
    if (tooClose(lon, lat)) continue
    if (minRoadDist(lon, lat, segs) < 0.025) continue
    const coastal = h < 0.056
    const highland = h > 0.16
    // Concentrate tufts along forest edges, barren NW/NE/E ridges, and coastal rims.
    const ridgeBias = (lon < -0.45 || lon > 0.28 || lat > 0.62 || coastal) ? 0.92 : 0.45
    if (rand() > ridgeBias) continue
    const kind = coastal ? 2 : highland ? 3 : (rand() < 0.45 ? 1 : 0)
    const sc = (coastal ? 1.08 : highland ? 0.95 : 1.05) * (0.76 + rand() * 0.56)
    items.push({ lon, lat, h, scale: sc, kind, yaw: rand() * TAU, phase: rand() * TAU })
  }
  return items
}

// ---------- Geometry builders ----------

function buildWakeGeometry() {
  const segX = 16, segZ = 10
  const geo = new T.PlaneGeometry(1, 1, segX, segZ)
  geo.rotateX(-PI / 2)
  const pos = geo.attributes.position
  const wakeR = OCEAN_RADIUS + 0.0009
  const halfLen = 0.225, halfWid = 0.118, shiftX = -0.028
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2 // [-1, 1]
    const v = pos.getZ(i) * 2 // [-1, 1]
    const lx = u * halfLen + shiftX
    const lz = v * halfWid
    // Curve wake sheet onto the planet sphere cap so edges stay flush with ocean.
    const ly = sqrt(max(0.01, wakeR * wakeR - lx * lx - lz * lz)) - wakeR
    pos.setXYZ(i, lx, ly, lz)
  }
  geo.computeVertexNormals()
  return geo
}

function buildShoreGeometry(coord, basis, elevation, sites) {
  const segs = sampleCoastline(coord, elevation, { iso: -0.002, maxSegs: 420, cols: 72, rows: 42 })
  const pilings = jettyWaterPilings(coord, elevation)
  const pArr = [], uArr = [], sArr = [], iArr = []
  let vIdx = 0
  const v = new T.Vector3()

  const addTriOutward = (i0, i1, i2) => {
    const ax = pArr[i0 * 3], ay = pArr[i0 * 3 + 1], az = pArr[i0 * 3 + 2]
    const bx = pArr[i1 * 3] - ax, by = pArr[i1 * 3 + 1] - ay, bz = pArr[i1 * 3 + 2] - az
    const cx = pArr[i2 * 3] - ax, cy = pArr[i2 * 3 + 1] - ay, cz = pArr[i2 * 3 + 2] - az
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx
    if (nx * ax + ny * ay + nz * az >= 0) iArr.push(i0, i1, i2)
    else iArr.push(i0, i2, i1)
  }
  const addQuadOutward = (i0, i1, i2, i3) => {
    addTriOutward(i0, i1, i2)
    addTriOutward(i1, i3, i2)
  }

  // A. Shoreline lapping surf strips (2 quad cols per contour segment -> 4 tris each).
  const seaLen = 0.044, landLen = 0.011
  for (const s of segs) {
    const aLon = s.a[0], aLat = s.a[1], bLon = s.b[0], bLat = s.b[1]
    const clA = max(0.25, cos(aLat)), clB = max(0.25, cos(bLat))
    const rows = [
      { off: -landLen, u: 0.0 },
      { off: seaLen * 0.35, u: 0.42 },
      { off: seaLen, u: 1.0 },
    ]
    const base = vIdx
    for (let r = 0; r < rows.length; r++) {
      const { off, u } = rows[r]
      const laA = max(-1.48, min(1.48, aLat + s.seaN * off))
      const loA = aLon + (s.seaE * off) / clA
      const hA = elevation(v.copy(coord(loA, laA)))
      const radA = max(OCEAN_RADIUS + 0.0008, surfaceRadius(hA) + (u < 0.1 ? 0.0008 : 0.0009))
      v.multiplyScalar(radA)
      pArr.push(v.x, v.y, v.z); uArr.push(u, 0.0); sArr.push(s.seed, 0.0)

      const laB = max(-1.48, min(1.48, bLat + s.seaN * off))
      const loB = bLon + (s.seaE * off) / clB
      const hB = elevation(v.copy(coord(loB, laB)))
      const radB = max(OCEAN_RADIUS + 0.0008, surfaceRadius(hB) + (u < 0.1 ? 0.0008 : 0.0009))
      v.multiplyScalar(radB)
      pArr.push(v.x, v.y, v.z); uArr.push(u, 1.0); sArr.push(s.seed, 0.0)
      vIdx += 2
    }
    for (let r = 0; r < 2; r++) {
      const i0 = base + r * 2
      addQuadOutward(i0, i0 + 1, i0 + 2, i0 + 3)
    }
  }

  // B. Concentric lapping ripple rings around the 10 submerged jetty pilings.
  const sides = 12, ringR = OCEAN_RADIUS + 0.0010, innerR = 0.006, outerR = 0.025
  const tmp = new T.Vector3(), m = new T.Matrix4()
  for (const p of pilings) {
    m.copy(basis(p.lon, p.lat, ringR))
    const base = vIdx
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * TAU
      const ca = cos(ang), sa = sin(ang)
      const xi = ca * innerR, zi = sa * innerR
      const yi = sqrt(max(0.01, ringR * ringR - xi * xi - zi * zi)) - ringR
      tmp.set(xi, yi, zi).applyMatrix4(m)
      pArr.push(tmp.x, tmp.y, tmp.z); uArr.push(0.0, k / sides); sArr.push(p.phase, 1.0)

      const xo = ca * outerR, zo = sa * outerR
      const yo = sqrt(max(0.01, ringR * ringR - xo * xo - zo * zo)) - ringR
      tmp.set(xo, yo, zo).applyMatrix4(m)
      pArr.push(tmp.x, tmp.y, tmp.z); uArr.push(1.0, k / sides); sArr.push(p.phase, 1.0)
      vIdx += 2
    }
    for (let k = 0; k < sides; k++) {
      const i0 = base + k * 2
      addQuadOutward(i0, i0 + 2, i0 + 1, i0 + 3)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pArr, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uArr, 2))
  geo.setAttribute('aMeta', new T.Float32BufferAttribute(sArr, 2))
  geo.setIndex(iArr)
  geo.computeVertexNormals()
  return { geo, segCount: segs.length, pilingCount: pilings.length }
}

function buildMistGeometry(basis) {
  // Sculpted thin curved atmospheric veils hugging distant passes & coastal coves.
  // Never covers the village core, shrine, hearth, or sky.
  const specs = [
    { lon: -0.92, lat: 0.72, w: 0.44, d: 0.25, r: 1.074, yaw: 0.35, phase: 0.0, op: 0.14 },
    { lon: -0.02, lat: 0.96, w: 0.52, d: 0.24, r: 1.070, yaw: -0.10, phase: 1.7, op: 0.13 },
    { lon: 0.58, lat: 0.76, w: 0.42, d: 0.25, r: 1.076, yaw: -0.45, phase: 3.1, op: 0.13 },
    { lon: -1.06, lat: 0.12, w: 0.38, d: 0.22, r: 1.032, yaw: 0.70, phase: 4.4, op: 0.12 },
    { lon: 0.70, lat: 0.04, w: 0.36, d: 0.22, r: 1.030, yaw: -0.62, phase: 2.3, op: 0.11 },
    { lon: -0.62, lat: -0.34, w: 0.38, d: 0.21, r: 1.026, yaw: 0.22, phase: 5.2, op: 0.10 },
  ]
  const sx = 6, sz = 5
  const pArr = [], uArr = [], mArr = [], iArr = []
  let vIdx = 0
  const tmp = new T.Vector3(), mat = new T.Matrix4(), rot = new T.Matrix4()
  for (const sp of specs) {
    mat.copy(basis(sp.lon, sp.lat, sp.r)).multiply(rot.makeRotationY(sp.yaw))
    const base = vIdx
    for (let j = 0; j <= sz; j++) {
      const v = j / sz
      const lz = (v - 0.5) * sp.d
      for (let i = 0; i <= sx; i++) {
        const u = i / sx
        const lx = (u - 0.5) * sp.w
        const arch = sin(u * PI) * sin(v * PI) * 0.014
        const ly = sqrt(max(0.01, sp.r * sp.r - lx * lx - lz * lz)) - sp.r + arch
        tmp.set(lx, ly, lz).applyMatrix4(mat)
        pArr.push(tmp.x, tmp.y, tmp.z)
        uArr.push(u, v)
        mArr.push(sp.phase, sp.op)
        vIdx++
      }
    }
    const stride = sx + 1
    for (let j = 0; j < sz; j++) {
      for (let i = 0; i < sx; i++) {
        const i0 = base + j * stride + i
        iArr.push(i0, i0 + stride, i0 + 1, i0 + 1, i0 + stride, i0 + stride + 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pArr, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uArr, 2))
  geo.setAttribute('aMist', new T.Float32BufferAttribute(mArr, 2))
  geo.setIndex(iArr)
  geo.computeVertexNormals()
  return { geo, count: specs.length }
}

function buildBirdGeometry() {
  // Cambered 3D gull/tern: body + fanned tail + articulated left/right swept wings.
  // Attribute aWing = (spanFactor [0 body -> 1 wingtip], side [-1/+1]).
  const pArr = [], cArr = [], wArr = []
  const pushTri = (a, b, c, ca, cb, cc, wa, wb, wc) => {
    pArr.push(...a, ...b, ...c)
    cArr.push(...ca, ...cb, ...cc)
    wArr.push(...wa, ...wb, ...wc)
  }
  const body = [0.80, 0.79, 0.75]
  const belly = [0.58, 0.60, 0.59]
  const mantle = [0.34, 0.39, 0.43]
  const tip = [0.10, 0.12, 0.14]
  const z0 = [0, 0]

  // Fusiform body (4 tapered quads -> 8 tris, nose at +X, tail at -X).
  const nose = [0.017, 0.0005, 0], tailMid = [-0.016, 0.0008, 0]
  const mT = [0.002, 0.0030, 0], mB = [0.001, -0.0024, 0], mL = [0.001, 0.0, -0.0034], mR = [0.001, 0.0, 0.0034]
  pushTri(nose, mR, mT, body, body, mantle, z0, z0, z0)
  pushTri(nose, mT, mL, body, mantle, body, z0, z0, z0)
  pushTri(nose, mL, mB, body, body, belly, z0, z0, z0)
  pushTri(nose, mB, mR, body, belly, body, z0, z0, z0)
  pushTri(tailMid, mT, mR, mantle, mantle, body, z0, z0, z0)
  pushTri(tailMid, mL, mT, mantle, body, mantle, z0, z0, z0)
  pushTri(tailMid, mB, mL, belly, belly, body, z0, z0, z0)
  pushTri(tailMid, mR, mB, belly, body, belly, z0, z0, z0)

  // Forked fanned tail (4 tris).
  const tL = [-0.025, 0.0015, -0.0062], tR = [-0.025, 0.0015, 0.0062], tC = [-0.020, 0.0012, 0]
  pushTri(tailMid, tL, tC, body, mantle, body, z0, z0, z0)
  pushTri(tailMid, tC, tR, body, body, mantle, z0, z0, z0)

  // Swept gull wings (each wing: 3 chord segments -> inner elbow + outer swept primary, 6 tris per side).
  for (const s of [-1, 1]) {
    const r0 = [0.006, 0.0018, s * 0.0024], r1 = [-0.005, 0.0012, s * 0.0022]
    const e0 = [0.0085, 0.0046, s * 0.0145], e1 = [-0.0045, 0.0032, s * 0.0138]
    const m0 = [0.0015, 0.0028, s * 0.0245], m1 = [-0.0078, 0.0018, s * 0.0220]
    const tp = [-0.0105, 0.0012, s * 0.0325]
    const wR = [0.0, s], wE = [0.45, s], wM = [0.78, s], wT = [1.0, s]
    const order = (a, b, c, ca, cb, cc, wa, wb, wc) => {
      if (s > 0) pushTri(a, b, c, ca, cb, cc, wa, wb, wc)
      else pushTri(a, c, b, ca, cc, cb, wa, wc, wb)
    }
    order(r0, e0, e1, body, mantle, body, wR, wE, wE)
    order(r0, e1, r1, body, body, body, wR, wE, wR)
    order(e0, m0, m1, mantle, mantle, body, wE, wM, wM)
    order(e0, m1, e1, mantle, body, body, wE, wM, wE)
    order(m0, tp, m1, mantle, tip, tip, wM, wT, wM)
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pArr, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(cArr, 3))
  geo.setAttribute('aWing', new T.Float32BufferAttribute(wArr, 2))
  geo.computeVertexNormals()
  return geo
}

function buildTuftGeometry() {
  // 4 gently curved tapered grass blades (3 tris each = 12 tris total per tuft, DoubleSide).
  const pArr = [], hArr = [], cArr = []
  const blades = [
    { ang: 0.25, len: 0.0155, wid: 0.0014, lean: 0.0070, ox: 0.0015, oz: 0.0005, tint: 1.00 },
    { ang: 1.85, len: 0.0124, wid: 0.0012, lean: 0.0062, ox: -0.0018, oz: 0.0014, tint: 0.88 },
    { ang: 3.38, len: 0.0138, wid: 0.0013, lean: 0.0066, ox: -0.0010, oz: -0.0018, tint: 0.94 },
    { ang: 4.92, len: 0.0108, wid: 0.0011, lean: 0.0050, ox: 0.0020, oz: -0.0014, tint: 0.82 },
  ]
  for (const b of blades) {
    const dx = cos(b.ang), dz = sin(b.ang)
    const sx = -dz, sz = dx
    const baseY = -0.0014
    const pL0 = [b.ox - sx * b.wid, baseY, b.oz - sz * b.wid]
    const pR0 = [b.ox + sx * b.wid, baseY, b.oz + sz * b.wid]
    const pL1 = [b.ox + dx * b.lean * 0.35 - sx * b.wid * 0.62, b.len * 0.56, b.oz + dz * b.lean * 0.35 - sz * b.wid * 0.62]
    const pR1 = [b.ox + dx * b.lean * 0.35 + sx * b.wid * 0.62, b.len * 0.56, b.oz + dz * b.lean * 0.35 + sz * b.wid * 0.62]
    const pTip = [b.ox + dx * b.lean, b.len * 0.94, b.oz + dz * b.lean]
    // 3 tris per curved blade (root quad + tapered tip tri).
    pArr.push(...pL0, ...pR0, ...pL1, ...pR0, ...pR1, ...pL1, ...pL1, ...pR1, ...pTip)
    hArr.push(0, 0, 0.58, 0, 0.58, 0.58, 0.58, 0.58, 1.0)
    const t = b.tint
    cArr.push(t, t, t, t, t, t, t, t, t)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pArr, 3))
  geo.setAttribute('aHeight', new T.Float32BufferAttribute(hArr, 1))
  geo.setAttribute('aShade', new T.Float32BufferAttribute(cArr, 1))
  geo.computeVertexNormals()
  return geo
}

// ---------- Main factory ----------

export function createTideLife(root, { coord, basis, elevation, uniforms, sites, boats }) {
  const group = new T.Group()
  group.name = 'TideLife'
  root.add(group)

  const simTime = uniforms.simTime
  const patterns = uniforms.patterns
  const climate = uniforms.climate

  // 1. Realistic boat waterline collar + Kelvin V-wake (1 drawcall, InstancedMesh x2).
  const wakeGeo = buildWakeGeometry()
  const wakeMotionArr = new Float32Array(4) // [vBowNorm, vSideNorm] per boat
  const wakeScaleArr = new Float32Array([1.0, 0.71])
  wakeGeo.setAttribute('aMotion', new T.InstancedBufferAttribute(wakeMotionArr, 2))
  wakeGeo.setAttribute('aScale', new T.InstancedBufferAttribute(wakeScaleArr, 1))
  const wakeMat = new T.ShaderMaterial({
    uniforms: { time: simTime, patterns },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec2 aMotion;
      attribute float aScale;
      varying vec2 vLocal;
      varying vec2 vMotion;
      varying float vScale;
      varying float vSeed;
      void main(){
        vLocal = position.xz;
        vMotion = aMotion;
        vScale = aScale;
        vSeed = float(gl_InstanceID) * 3.17;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform sampler2D patterns;
      varying vec2 vLocal;
      varying vec2 vMotion;
      varying float vScale;
      varying float vSeed;

      float hullHalfBeam(float u){
        float au = abs(u);
        if(au > 1.0) return 0.0;
        if(u >= 0.0){
          return 0.029 * pow(max(0.0, 1.0 - u), 0.62) * (0.94 + 0.12 * (1.0 - u));
        }
        return 0.029 * (0.58 + 0.42 * pow(max(0.0, 1.0 - u * u), 0.85));
      }

      void main(){
        vec2 p = vLocal / max(0.3, vScale);
        // Normalized hull coordinate (bow +X = +0.090, stern -X = -0.090)
        float uHull = p.x / 0.092;
        float hb = hullHalfBeam(clamp(uHull, -1.0, 1.0));
        float dxEnd = max(0.0, abs(p.x) - 0.091);
        float dzSide = max(0.0, abs(p.y) - hb);
        float hullDist = sqrt(dxEnd * dxEnd + dzSide * dzSide);
        float inside = (abs(p.x) < 0.090 && abs(p.y) < hb) ? 1.0 : 0.0;

        // Soft organic breakup from seamless multi-octave noise (no dot-grid noise).
        float dirSign = vMotion.x >= 0.0 ? 1.0 : -1.0;
        float spd = clamp(length(vMotion), 0.0, 1.2);
        vec2 flowUv = p * 5.2 + vec2(dirSign * time * 0.14 + vSeed, vSeed * 0.5);
        float n1 = texture2D(patterns, flowUv).r;
        float n2 = texture2D(patterns, flowUv * 1.9 + vec2(0.31, -time * 0.07)).g;
        float lace = smoothstep(0.28, 0.78, 0.62 * n1 + 0.38 * n2);

        // Soft fade to zero well before the wake sheet border (zero hard rectangle edge).
        float bx = (p.x + 0.028) / 0.220;
        float bz = p.y / 0.114;
        float edgeFade = (1.0 - smoothstep(0.58, 0.98, abs(bx))) * (1.0 - smoothstep(0.55, 0.98, abs(bz)));
        if(edgeFade <= 0.002) discard;

        // 1. Dark hull shadow / contact trough directly beneath waterline.
        float underShadow = inside * 0.52 + (1.0 - inside) * exp(-hullDist * 95.0) * 0.34;

        // 2. Crisp frothy waterline collar hugging the curved clinker hull.
        float lap = 0.5 + 0.5 * sin(time * 2.4 + p.x * 46.0 + n1 * 4.2 + vSeed);
        float collar = exp(-abs(hullDist - 0.0045) * 145.0) * (1.0 - inside * 0.85) * (0.48 + 0.52 * lace) * (0.72 + 0.28 * lap);

        // 3. Directional Kelvin V-wake trailing behind the active motion end.
        float trailX = (-p.x * dirSign) - 0.042;
        float behind = smoothstep(-0.02, 0.055, trailX);
        float driftCurve = vMotion.y * trailX * 0.55;
        float latDist = abs(p.y - driftCurve);
        float vSpread = 0.024 + max(0.0, trailX) * 0.39;
        float arm = exp(-abs(latDist - vSpread) * 86.0) * behind * exp(-max(0.0, trailX) * 8.2);
        float rippleWave = 0.5 + 0.5 * sin(trailX * 155.0 - time * 3.1 + n1 * 2.8);
        float sternChurn = exp(-latDist * latDist * 1400.0) * smoothstep(-0.01, 0.04, trailX) * exp(-max(0.0, trailX) * 12.0);
        float kelvin = (arm * (0.55 + 0.45 * rippleWave) + sternChurn * 0.52) * lace * (0.35 + 0.65 * spd);

        // 4. Gentle concentric bow wave + ambient moored ripples even near turnaround apex.
        float bowX = (p.x * dirSign) - 0.072;
        float bowWave = exp(-abs(hullDist - 0.015 - 0.006 * sin(time * 1.9 + vSeed)) * 90.0) * smoothstep(-0.03, 0.05, bowX) * (0.38 + 0.62 * lace) * (0.45 + 0.55 * spd);
        float calmRing = exp(-abs(hullDist - 0.026 - 0.008 * fract(time * 0.32 + vSeed * 0.1)) * 105.0) * (1.0 - smoothstep(0.0, 0.9, fract(time * 0.32 + vSeed * 0.1))) * (0.42 + 0.58 * lace) * 0.46;

        float foam = clamp((collar * 0.78 + kelvin * 0.72 + bowWave * 0.55 + calmRing) * edgeFade, 0.0, 0.86);
        float alpha = clamp(max(underShadow * (1.0 - foam * 0.6) * edgeFade, foam * 0.80), 0.0, 0.82);
        if(alpha < 0.012) discard;

        vec3 troughCol = vec3(0.022, 0.068, 0.105);
        vec3 foamCol = mix(vec3(0.46, 0.61, 0.63), vec3(0.80, 0.84, 0.79), clamp(foam * 1.25, 0.0, 1.0));
        vec3 finalCol = mix(troughCol, foamCol, clamp(foam / max(alpha, 0.04), 0.0, 1.0));
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  })
  const boatWakes = new T.InstancedMesh(wakeGeo, wakeMat, 2)
  boatWakes.name = 'BoatWakes'
  boatWakes.frustumCulled = false
  boatWakes.renderOrder = 2
  group.add(boatWakes)

  // 2. Shoreline lapping surf ribbons + submerged jetty piling ripples (1 drawcall).
  const shoreData = buildShoreGeometry(coord, basis, elevation, sites)
  const shoreMat = new T.ShaderMaterial({
    uniforms: { time: simTime, patterns },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
      attribute vec2 aMeta;
      varying vec2 vUv;
      varying vec2 vMeta;
      varying vec3 vObjPos;
      void main(){
        vUv = uv;
        vMeta = aMeta;
        vObjPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform sampler2D patterns;
      varying vec2 vUv;
      varying vec2 vMeta;
      varying vec3 vObjPos;
      void main(){
        float u = vUv.x;
        float kind = vMeta.y;
        float seed = vMeta.x;
        vec3 p0 = normalize(vObjPos);
        vec2 nUv = p0.xy * 11.5 + vec2(p0.z * 5.2, seed * 0.43);
        float n1 = texture2D(patterns, nUv + vec2(time * 0.018, -time * 0.014)).r;
        float n2 = texture2D(patterns, nUv * 2.1 - vec2(time * 0.012, time * 0.020)).g;
        float lace = smoothstep(0.28, 0.80, 0.58 * n1 + 0.42 * n2);

        float alpha = 0.0;
        vec3 col = vec3(0.70, 0.78, 0.75);
        if(kind < 0.5){
          // Two gentle out-of-phase swash crests lapping shoreward along real coves.
          float phaseA = fract(time * 0.22 + seed + n1 * 0.16);
          float phaseB = fract(time * 0.22 + seed + 0.5 + n2 * 0.14);
          float dA = (u - (1.0 - phaseA)) * 7.8;
          float dB = (u - (1.0 - phaseB)) * 8.6;
          float dR = (u - 0.14 - 0.06 * sin(time * 1.1 + seed * 6.28)) * 9.5;
          float wA = exp(-(dA * dA)) * sin(phaseA * 3.14159);
          float wB = exp(-(dB * dB)) * sin(phaseB * 3.14159) * 0.72;
          float rim = exp(-(dR * dR)) * 0.58;
          float env = smoothstep(0.0, 0.16, u) * smoothstep(1.0, 0.62, u);
          alpha = clamp((wA + wB + rim) * env * (0.28 + 0.72 * lace) * 0.54, 0.0, 0.58);
          col = mix(vec3(0.42, 0.59, 0.60), vec3(0.78, 0.84, 0.80), clamp(alpha * 1.65, 0.0, 1.0));
        } else {
          // Concentric lapping ripples around submerged jetty oak pilings.
          float r1 = fract(time * 0.42 + seed * 0.17);
          float r2 = fract(time * 0.42 + seed * 0.17 + 0.5);
          float d1 = (u - r1) * 8.5;
          float d2 = (u - r2) * 8.5;
          float ring1 = exp(-(d1 * d1)) * sin(r1 * 3.14159);
          float ring2 = exp(-(d2 * d2)) * sin(r2 * 3.14159) * 0.85;
          float collar = exp(-u * 8.0) * 0.55;
          float env = smoothstep(1.0, 0.70, u);
          alpha = clamp((ring1 + ring2 + collar) * env * (0.40 + 0.60 * lace) * 0.56, 0.0, 0.58);
          col = mix(vec3(0.44, 0.60, 0.62), vec3(0.80, 0.85, 0.81), clamp(collar + ring1, 0.0, 1.0));
        }
        if(alpha < 0.015) discard;
        // Modulate slightly by sunset key direction so shadow bays stay muted & cohesive.
        float sunLit = 0.72 + 0.28 * clamp(dot(p0, normalize(vec3(-0.80, 0.51, 0.37))), 0.0, 1.0);
        gl_FragColor = vec4(col * sunLit, alpha);
      }
    `,
  })
  const shoreSurf = new T.Mesh(shoreData.geo, shoreMat)
  shoreSurf.name = 'ShoreSurf'
  shoreSurf.renderOrder = 1
  group.add(shoreSurf)

  // 3. Slow-breathing low coastal & valley thin mist veils (1 drawcall).
  const mistData = buildMistGeometry(basis)
  const mistMat = new T.ShaderMaterial({
    uniforms: { time: simTime, patterns, climate },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec2 aMist;
      uniform float time;
      varying vec2 vUv;
      varying vec2 vMist;
      varying vec3 vObjPos;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      void main(){
        vUv = uv;
        vMist = aMist;
        vObjPos = position;
        float breathe = 0.005 * sin(time * 0.28 + aMist.x + uv.x * 3.14);
        vec3 p = position + normalize(position) * breathe;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normalize(p));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float climate;
      uniform sampler2D patterns;
      varying vec2 vUv;
      varying vec2 vMist;
      varying vec3 vObjPos;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      void main(){
        // Soft elliptical mask guarantees zero sheet border pops.
        vec2 c = (vUv - 0.5) * 2.0;
        float rad = length(c);
        float mask = 1.0 - smoothstep(0.28, 0.98, rad);
        if(mask <= 0.005) discard;
        // Grazing-angle fade prevents hard thin ribbon edges in stereo VR.
        float ndv = abs(dot(normalize(vViewNormal), normalize(vViewPos)));
        float angleFade = smoothstep(0.08, 0.50, ndv);

        vec2 driftA = vUv * vec2(1.4, 1.1) + vec2(time * 0.013 + vMist.x, -time * 0.007);
        vec2 driftB = vUv * vec2(2.3, 1.8) - vec2(time * 0.009, time * 0.011 + vMist.x * 0.4);
        float n1 = texture2D(patterns, driftA).r;
        float n2 = texture2D(patterns, driftB).g;
        float wisp = smoothstep(0.30, 0.86, 0.60 * n1 + 0.40 * n2);

        float rainBoost = 1.0 + 0.28 * clamp(-climate, 0.0, 1.0);
        float alpha = mask * angleFade * wisp * vMist.y * rainBoost * (0.82 + 0.18 * sin(time * 0.23 + vMist.x));
        if(alpha < 0.006) discard;

        vec3 p0 = normalize(vObjPos);
        float sunWarm = smoothstep(-0.2, 0.85, dot(p0, normalize(vec3(-0.80, 0.51, 0.37))));
        vec3 col = mix(vec3(0.46, 0.57, 0.62), vec3(0.79, 0.72, 0.59), sunWarm * 0.52);
        gl_FragColor = vec4(col, min(alpha, 0.19));
      }
    `,
  })
  const coastMist = new T.Mesh(mistData.geo, mistMat)
  coastMist.name = 'CoastMist'
  coastMist.renderOrder = 3
  group.add(coastMist)

  // 4. Very small flock of articulated gliding/flapping seabirds (1 drawcall, InstancedMesh x6).
  const birdGeo = buildBirdGeometry()
  const birdPhases = new Float32Array(BIRD_ORBITS.map(o => o.phase))
  birdGeo.setAttribute('aPhase', new T.InstancedBufferAttribute(birdPhases, 1))
  const birdMat = new T.ShaderMaterial({
    uniforms: { time: simTime },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 color;
      attribute vec2 aWing;
      attribute float aPhase;
      uniform float time;
      varying vec3 vColor;
      varying vec3 vNormal;
      void main(){
        vColor = color;
        vec3 p = position;
        float span = aWing.x;
        if(span > 0.01){
          // Alternating serene glides with brief gentle 3-beat wing flaps.
          float cycle = fract(time * 0.16 + aPhase * 0.159);
          float flapEnv = smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.28, 0.38, cycle));
          float beat = sin(time * 6.8 + aPhase * 2.7);
          float glide = sin(time * 0.85 + aPhase) * 0.0014;
          p.y += span * (beat * 0.0125 * flapEnv + glide);
          // Slight outer primary lag for organic avian wing flexure.
          p.y += span * span * cos(time * 6.8 + aPhase * 2.7) * 0.0032 * flapEnv;
        }
        vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying vec3 vNormal;
      void main(){
        vec3 keyDir = normalize(vec3(-0.72, 0.48, 0.50));
        float lit = clamp(dot(normalize(vNormal), keyDir) * 0.55 + 0.58, 0.32, 1.15);
        vec3 sunTint = mix(vec3(0.76, 0.84, 0.90), vec3(1.04, 0.96, 0.84), lit * 0.65);
        gl_FragColor = vec4(vColor * lit * sunTint, 1.0);
      }
    `,
  })
  const seaBirds = new T.InstancedMesh(birdGeo, birdMat, BIRD_ORBITS.length)
  seaBirds.name = 'SeaBirds'
  seaBirds.frustumCulled = false
  group.add(seaBirds)

  // 5. Swaying forest-edge, road-edge, and headland grass tufts (1 drawcall, InstancedMesh).
  const tuftPlans = planTufts(coord, elevation, sites, 440)
  const tuftGeo = buildTuftGeometry()
  const tuftMeta = new Float32Array(tuftPlans.length * 2) // [phase, kind]
  for (let i = 0; i < tuftPlans.length; i++) {
    tuftMeta[i * 2] = tuftPlans[i].phase
    tuftMeta[i * 2 + 1] = tuftPlans[i].kind
  }
  tuftGeo.setAttribute('aMeta', new T.InstancedBufferAttribute(tuftMeta, 2))
  const tuftMat = new T.ShaderMaterial({
    uniforms: { time: simTime, climate },
    side: T.DoubleSide,
    vertexShader: `
      attribute float aHeight;
      attribute float aShade;
      attribute vec2 aMeta;
      uniform float time;
      varying float vH;
      varying float vShade;
      varying float vKind;
      varying vec3 vObjNormal;
      void main(){
        vH = aHeight;
        vShade = aShade;
        vKind = aMeta.y;
        vec3 p = position;
        float sway = aHeight * aHeight;
        float gust = sin(time * 1.45 + aMeta.x) * 0.0028 + sin(time * 0.62 + aMeta.x * 1.7) * 0.0018;
        p.x += gust * sway;
        p.z += cos(time * 1.18 + aMeta.x * 0.85) * 0.0016 * sway;
        vec4 worldPos = instanceMatrix * vec4(p, 1.0);
        vObjNormal = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float climate;
      varying float vH;
      varying float vShade;
      varying float vKind;
      varying vec3 vObjNormal;
      void main(){
        float rain = clamp(-climate, 0.0, 1.0);
        float dry = clamp(climate, 0.0, 1.0);
        // Kind 0 road-edge sage-olive, 1 pine-moss skirt, 2 coastal marram sedge, 3 highland heather/grass.
        vec3 rootCol = vec3(0.085, 0.115, 0.072);
        vec3 tipCol = vKind < 0.5 ? vec3(0.35, 0.37, 0.21)
          : vKind < 1.5 ? vec3(0.24, 0.34, 0.19)
          : vKind < 2.5 ? vec3(0.46, 0.42, 0.25)
          : vec3(0.36, 0.34, 0.24);
        tipCol = mix(tipCol, vec3(0.18, 0.31, 0.20), rain * 0.35);
        tipCol = mix(tipCol, vec3(0.50, 0.40, 0.23), dry * 0.42);
        vec3 baseCol = mix(rootCol, tipCol, smoothstep(0.0, 0.92, vH)) * vShade;
        float ndl = clamp(dot(normalize(vObjNormal), normalize(vec3(-0.80, 0.51, 0.37))), 0.0, 1.0);
        vec3 lightTint = mix(vec3(0.76, 0.86, 0.92), vec3(1.06, 0.94, 0.78), ndl);
        vec3 col = baseCol * (0.58 + 0.58 * ndl) * lightTint;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  const edgeTufts = new T.InstancedMesh(tuftGeo, tuftMat, tuftPlans.length)
  edgeTufts.name = 'EdgeTufts'
  const tmpM = new T.Matrix4(), tmpRot = new T.Matrix4(), tmpScale = new T.Vector3()
  for (let i = 0; i < tuftPlans.length; i++) {
    const t = tuftPlans[i]
    const r = surfaceRadius(t.h)
    tmpM.copy(basis(t.lon, t.lat, r))
      .multiply(tmpRot.makeRotationY(t.yaw))
      .scale(tmpScale.setScalar(t.scale))
    edgeTufts.setMatrixAt(i, tmpM)
  }
  edgeTufts.instanceMatrix.needsUpdate = true
  group.add(edgeTufts)

  const shift = new T.Matrix4(), rollM = new T.Matrix4(), sVec = new T.Vector3()

  function update(time, level) {
    // 1. Update both boat wakes flush on ocean surface r = 0.9869.
    for (let i = 0; i < 2; i++) {
      const bp = boatPose(time, i)
      const vis = level >= i * 2
      wakeScaleArr[i] = bp.scale
      wakeMotionArr[i * 2] = bp.vBow / 0.022
      wakeMotionArr[i * 2 + 1] = bp.vSide / 0.022
      if (vis) {
        tmpM.copy(basis(bp.lon, bp.lat, OCEAN_RADIUS + 0.0009))
          .multiply(shift.makeRotationY(bp.yaw))
      } else {
        tmpM.makeScale(0, 0, 0)
      }
      boatWakes.setMatrixAt(i, tmpM)
      // Also mirror boat visibility hint safely if boats are supplied.
      if (boats?.[i]) boats[i].visible = vis
    }
    boatWakes.instanceMatrix.needsUpdate = true
    wakeGeo.attributes.aMotion.needsUpdate = true
    wakeGeo.attributes.aScale.needsUpdate = true

    // 2. Update gliding/flapping seabirds along oceanic arcs.
    for (let i = 0; i < BIRD_ORBITS.length; i++) {
      const orb = BIRD_ORBITS[i]
      const bs = birdState(orb, time)
      tmpM.copy(basis(bs.lon, bs.lat, bs.r))
        .multiply(shift.makeRotationY(bs.yaw))
        .multiply(rollM.makeRotationX(bs.bank))
        .scale(sVec.setScalar(orb.scale))
      seaBirds.setMatrixAt(i, tmpM)
    }
    seaBirds.instanceMatrix.needsUpdate = true
  }

  const triCount = geo => {
    if (!geo) return 0
    return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3
  }
  const stats = {
    drawCalls: 5,
    triangles:
      triCount(wakeGeo) * 2 +
      triCount(shoreData.geo) +
      triCount(mistData.geo) +
      triCount(birdGeo) * BIRD_ORBITS.length +
      triCount(tuftGeo) * tuftPlans.length,
    wakes: 2,
    surfSegments: shoreData.segCount,
    pilingRipples: shoreData.pilingCount,
    mistRibbons: mistData.count,
    birds: BIRD_ORBITS.length,
    tufts: tuftPlans.length,
  }

  update(0, 0)
  return { group, update, stats }
}
