// 潮生纪 · 料场与中转工位：按 pr.parts 的 atStock / atFoot 逐包显示真实建材。
// 纯模块：不依赖 DOM；每类材料合并为 1 个 InstancedMesh（共 4 类 + 1 个工位垫 = 5 draw calls）。
// 坐标与 buildingArt 一致：x 向右、y 朝天、z 向前。不修改 pr 数据。
import {
  Group, InstancedMesh, Matrix4, Vector3, Quaternion, Euler, Color,
  BufferAttribute, BoxGeometry, CylinderGeometry, TorusGeometry,
  MeshStandardMaterial, DynamicDrawUsage
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI
const MAX_PACKS = 128
const MAX_PADS = 128
const MAX_STACK = 4
const MATERIAL_KEYS = ['timber', 'stone', 'tile', 'bronze']

const colCache = new Map()
function colOf(hex) {
  let c = colCache.get(hex)
  if (!c) { c = new Color(hex); colCache.set(hex, c) }
  return c
}

const _quat = new Quaternion()
const _pos = new Vector3()
const _normal = new Vector3(),_up = new Vector3(0,1,0)
// The site's frame is tangent to the planet at 1.008. Match the radial surface
// under each rack instead of floating above the ground at the edge of a large site.
function sitOnGround(x,z,dx,dy,dz){
  const y=Math.sqrt(Math.max(.01,1.0103**2-x*x-z*z))
  _quat.setFromUnitVectors(_up,_normal.set(x,y,z).normalize())
  _pos.set(dx,dy,dz).applyQuaternion(_quat)
  _pos.x+=x;_pos.y+=y-1.008;_pos.z+=z
}
const _scl = new Vector3(1, 1, 1)
const _mat = new Matrix4()
const _col = new Color()

function piece(geo, hex, shade = 1, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  let g = geo.index ? geo.toNonIndexed() : geo
  if (g !== geo) geo.dispose()
  for (const k of ['uv', 'uv1', 'uv2', 'tangent']) if (g.getAttribute(k)) g.deleteAttribute(k)
  g.clearGroups()
  if (x || y || z || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) {
    const m = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')),
      new Vector3(sx, sy, sz)
    )
    g.applyMatrix4(m)
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const n = g.getAttribute('position').count
  const arr = new Float32Array(n * 3)
  const c = colOf(hex)
  const r = c.r * shade, gg = c.g * shade, b = c.b * shade
  for (let i = 0; i < n; i++) {
    arr[i * 3] = r
    arr[i * 3 + 1] = gg
    arr[i * 3 + 2] = b
  }
  g.setAttribute('color', new BufferAttribute(arr, 3))
  return g
}

function box(list, w, h, d, x, y, z, hex, shade = 1, rx = 0, ry = 0, rz = 0) {
  list.push(piece(new BoxGeometry(w, h, d), hex, shade, x, y, z, rx, ry, rz))
}
function cyl(list, rt, rb, h, seg, x, y, z, hex, shade = 1, rx = 0, ry = 0, rz = 0) {
  list.push(piece(new CylinderGeometry(rt, rb, h, seg, 1, false), hex, shade, x, y, z, rx, ry, rz))
}
function torus(list, radius, tube, radSeg, tubSeg, x, y, z, hex, shade = 1, rx = 0, ry = 0, rz = 0) {
  list.push(piece(new TorusGeometry(radius, tube, radSeg, tubSeg), hex, shade, x, y, z, rx, ry, rz))
}

function finish(list) {
  const merged = mergeGeometries(list, false)
  for (const g of list) g.dispose()
  if (!merged) throw new Error('supplyPiles: geometry merge failed')
  merged.computeBoundingBox()
  const bb = merged.boundingBox
  if (bb.min.y < 0) merged.translate(0, -bb.min.y, 0)
  const cx = (bb.min.x + bb.max.x) * 0.5, cz = (bb.min.z + bb.max.z) * 0.5
  if (Math.abs(cx) > 1e-6 || Math.abs(cz) > 1e-6) merged.translate(-cx, 0, -cz)
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  const size = merged.boundingBox.getSize(new Vector3())
  return { geometry: merged, sizeX: size.x, sizeY: size.y, sizeZ: size.z }
}

// 转运路线以工人脚底定位，垫木在交接点的外侧，给脚和膝盖留出位置。
export function rackZ(z){return z+(z<0?-.016:.016)}
// ── 每一肩对应一根原木（树皮、切口、捆绳） ─────────────────────────
function makeTimberGeometry() {
  const p = []
  const r = 0.0027, len = 0.0364, capLen = 0.0009
  const logs = [
    { y: r + 0.0002, z: 0, bark: '#65442d', cut: '#d2aa6d' }
  ]
  for (const L of logs) {
    cyl(p, r, r * 1.04, len, 10, 0, L.y, L.z, L.bark, 1, 0, 0, PI / 2)
    for (const s of [-1, 1]) {
      cyl(p, r * 0.92, r * 0.92, capLen, 7, s * (len * 0.5 + capLen * 0.35), L.y, L.z, L.cut, 1, 0, 0, PI / 2)
      cyl(p, r * 0.46, r * 0.46, capLen * 1.05, 6, s * (len * 0.5 + capLen * 0.42), L.y, L.z, L.cut, 0.68, 0, 0, PI / 2)
    }
    box(p, len * 0.86, r * 0.18, r * 0.34, 0, L.y + r * 0.82, L.z + r * 0.28, '#8d7246', 0.72)
  }
  for (const x of [-0.0105, 0.0105]) {
    torus(p, 0.00282, 0.00035, 4, 12, x, 0.0029, 0, '#b2945d', 1, 0, PI / 2, 0)
    torus(p, 0.00285, 0.00027, 4, 12, x + 0.0006, 0.0029, 0, '#8d7246', 0.9, 0, PI / 2, 0)
  }
  box(p, 0.0022, 0.0016, 0.0018, 0.0108, 0.0053, 0.0018, '#b2945d', 1.05, 0, 0, 0.2)
  return finish(p)
}

// ── 石料包：错缝砌块，灰岩深浅与凿痕 ─────────────────────────────
function makeStoneGeometry() {
  const p = []
  box(p, 0.0084, 0.0058, 0.0128, -0.0042, 0.0029, 0, '#939087', 1, 0, 0.05, 0)
  box(p, 0.0084, 0.0058, 0.0128, 0.0042, 0.0029, 0, '#a29e94', 0.97, 0, -0.04, 0)
  box(p, 0.0126, 0.0021, 0.0102, 0.0002, 0.0069, 0.0002, '#7f7d76', 0.95, 0, 0.05, 0)
  box(p, 0.0088, 0.0022, 0.0086, -0.0008, 0.0090, -0.0006, '#adaba0', 0.98, 0, -0.08, 0.02)
  box(p, 0.0168, 0.00055, 0.0011, 0, 0.0058, 0.0062, '#5e5d58', 0.8)
  box(p, 0.0048, 0.0005, 0.0042, 0.0046, 0.0053, -0.0032, '#adaba0', 1.06, 0, 0.3, 0)
  box(p, 0.0022, 0.0016, 0.0034, -0.0076, 0.0080, 0.0050, '#939087', 0.92, 0.1, 0.2, 0.1)
  return finish(p)
}

// ── 瓦片包：灰青色叠层瓦，麻绳两道捆扎 ───────────────────────────
function makeTileGeometry() {
  const p = []
  const shades = ['#7b9994', '#90aca5', '#6d8985', '#87a39b', '#79958f']
  for (let k = 0; k < 5; k++) {
    const y = 0.0010 + k * 0.00172
    const off = (k % 2 ? 1 : -1) * 0.00045
    box(p, 0.0214, 0.00135, 0.0142, off, y, 0, shades[k], 1, 0, (k % 2 ? 1 : -1) * 0.025, 0)
    box(p, 0.0216, 0.00036, 0.0012, off, y + 0.00062, 0.0064, '#4f6b68', 0.86)
  }
  for (const x of [-0.0062, 0.0062]) {
    box(p, 0.0017, 0.0086, 0.0152, x, 0.0045, 0, '#a0865a', 1)
    box(p, 0.0019, 0.0006, 0.0154, x, 0.0084, 0, '#c0a471', 1)
  }
  box(p, 0.0048, 0.0007, 0.0016, 0.0005, 0.0088, -0.0045, '#8f754c', 0.95, 0, 0.12, 0)
  return finish(p)
}

// ── 铜件包：发亮铜锭，叠放带倒角顶面与铜绿小斑 ───────────────────
function makeBronzeGeometry() {
  const p = []
  for (const z of [-0.0030, 0.0030]) {
    box(p, 0.0182, 0.0040, 0.0052, 0, 0.0022, z, '#bd7d3f', 1)
    box(p, 0.0162, 0.0010, 0.0036, 0, 0.0041, z, '#e0a355', 1.02)
    box(p, 0.0012, 0.0038, 0.0053, -0.0084, 0.0022, z, '#e0a355', 0.95)
  }
  box(p, 0.0178, 0.0040, 0.0054, 0.0005, 0.0061, 0, '#bd7d3f', 0.98, 0, -0.03, 0)
  box(p, 0.0156, 0.0010, 0.0036, 0.0005, 0.0080, 0, '#f3c879', 1.04, 0, -0.03, 0)
  box(p, 0.0184, 0.0005, 0.0056, 0, 0.0004, -0.0030, '#7a4b25', 0.8)
  box(p, 0.0022, 0.0016, 0.0012, -0.0064, 0.0072, -0.0016, '#6d9c84', 0.92, 0, 0.2, 0)
  box(p, 0.0052, 0.0012, 0.0010, 0.0040, 0.0070, 0.0026, '#f3c879', 1.02)
  return finish(p)
}

// ── 工位垫：木栈板/麻席，带四角矮桩，区分 stock / drop 色 ─────────
function makePadGeometry() {
  const p = []
  box(p, 0.050, 0.0014, 0.050, 0, 0.0007, 0, '#6d573b', 0.95)
  for (let i = -2; i <= 2; i++) {
    box(p, 0.046, 0.0009, 0.0066, 0, 0.00175, i * 0.0094, i % 2 ? '#9b7e54' : '#8d714a', 1)
  }
  box(p, 0.052, 0.0011, 0.0026, 0, 0.0012, -0.0247, '#7e6545', 1)
  box(p, 0.052, 0.0011, 0.0026, 0, 0.0012, 0.0247, '#7e6545', 1)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl(p, 0.0013, 0.0016, 0.0065, 5, sx * 0.0225, 0.0034, sz * 0.0225, '#8b6d48', 1)
    box(p, 0.0028, 0.0007, 0.0028, sx * 0.0225, 0.0069, sz * 0.0225, '#c3a46d', 1)
  }
  return finish(p)
}

function makeMaterial(mat) {
  if (mat === 'bronze') {
    return new MeshStandardMaterial({
      vertexColors: true, roughness: 0.32, metalness: 0.38,
      emissive: new Color('#3a2711'), emissiveIntensity: 0.42
    })
  }
  if (mat === 'tile') return new MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.04 })
  if (mat === 'stone') return new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 })
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0 })
}

function hash01(x, z, seed) {
  const s = Math.sin(x * 137.13 + z * 269.51 + seed * 57.31 + 19.19) * 43758.5453
  return s - Math.floor(s)
}

export function makeSupplyPiles(root, pr) {
  if (!root || typeof root.add !== 'function') throw new Error('makeSupplyPiles: root 无效')
  const group = new Group()
  group.name = 'supplyPiles'
  group.visible = false
  root.add(group)

  const geoInfo = {
    timber: makeTimberGeometry(),
    stone: makeStoneGeometry(),
    tile: makeTileGeometry(),
    bronze: makeBronzeGeometry()
  }
  const padInfo = makePadGeometry()

  const meshes = {}
  for (const mat of MATERIAL_KEYS) {
    const info = geoInfo[mat]
    const mesh = new InstancedMesh(info.geometry, makeMaterial(mat), MAX_PACKS)
    mesh.name = 'supplyPile_' + mat
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    group.add(mesh)
    meshes[mat] = mesh
  }

  const padMesh = new InstancedMesh(padInfo.geometry, new MeshStandardMaterial({
    vertexColors: true, roughness: 0.86, metalness: 0.0
  }), MAX_PADS)
  padMesh.name = 'supplyPile_pads'
  padMesh.count = 0
  padMesh.visible = false
  padMesh.frustumCulled = false
  padMesh.instanceMatrix.setUsage(DynamicDrawUsage)
  group.add(padMesh)

  let lastSig = 'init|'

  function hideAll() {
    group.visible = false
    for (const mat of MATERIAL_KEYS) {
      const m = meshes[mat]
      if (m.count !== 0) m.count = 0
      m.visible = false
    }
    if (padMesh.count !== 0) padMesh.count = 0
    padMesh.visible = false
  }

  function addPile(map, x, z, count) {
    const key = x.toFixed(4) + ',' + z.toFixed(4)
    let e = map.get(key)
    if (!e) { e = { x, z, count: 0 }; map.set(key, e) }
    e.count += count
  }
  function addPad(map, x, z, isDrop) {
    const key = x.toFixed(4) + ',' + z.toFixed(4)
    let e = map.get(key)
    if (!e) { e = { x, z, stock: false, drop: false }; map.set(key, e) }
    if (isDrop) e.drop = true; else e.stock = true
  }

  // 以计数/坐标/材料变化驱动更新；每帧仅做轻量签名比较。
  function update(prNow, time) {
    const active = !!(prNow && prNow.plan && !prNow.completed && Array.isArray(prNow.parts))
    if (!active) {
      if (lastSig !== 'off') { lastSig = 'off'; hideAll() }
      return
    }

    const piles = { timber: new Map(), stone: new Map(), tile: new Map(), bronze: new Map() }
    const pads = new Map()
    const sigParts = []
    let total = 0

    for (const part of prNow.parts) {
      if (!part) continue
      const mat = part.material
      if (!(mat in piles)) continue
      const rawA = Number(part.atStock), rawF = Number(part.atFoot)
      const a = Number.isFinite(rawA) ? Math.max(0, Math.floor(rawA)) : 0
      const f = Number.isFinite(rawF) ? Math.max(0, Math.floor(rawF)) : 0
      const sx = Array.isArray(part.stock) ? Number(part.stock[0]) : NaN
      const sz = Array.isArray(part.stock) ? rackZ(Number(part.stock[2])) : NaN
      const dx = Array.isArray(part.drop) ? Number(part.drop[0]) : NaN
      const dz = Array.isArray(part.drop) ? rackZ(Number(part.drop[2])) : NaN
      const sOk = Number.isFinite(sx) && Number.isFinite(sz)
      const dOk = Number.isFinite(dx) && Number.isFinite(dz)
      const ac = sOk ? a : 0
      const fc = dOk ? f : 0
      sigParts.push(
        mat + ':' + ac + ':' + fc + ':' +
        (sOk ? sx.toFixed(5) + ',' + sz.toFixed(5) : '-') + ':' +
        (dOk ? dx.toFixed(5) + ',' + dz.toFixed(5) : '-')
      )
      if (ac > 0) { addPile(piles[mat], sx, sz, ac); addPad(pads, sx, sz, false); total += ac }
      if (fc > 0) { addPile(piles[mat], dx, dz, fc); addPad(pads, dx, dz, true); total += fc }
    }

    if (total <= 0) {
      const sig = 'empty|' + sigParts.join(';')
      if (sig !== lastSig) { lastSig = sig; hideAll() }
      return
    }

    const sig = 'on|' + sigParts.join(';')
    if (sig === lastSig) return
    lastSig = sig
    group.visible = true

    // ── 逐类材料实例化摆放 ───────────────────────────────────────
    for (let mi = 0; mi < MATERIAL_KEYS.length; mi++) {
      const mat = MATERIAL_KEYS[mi]
      const mesh = meshes[mat]
      const info = geoInfo[mat]
      const pileMap = piles[mat]
      let idx = 0
      const spacingX = info.sizeX + 0.0032
      const spacingZ = info.sizeZ + 0.0024
      const stepY = info.sizeY + 0.0003

      for (const entry of pileMap.values()) {
        const n = entry.count
        const columns = Math.max(1, Math.ceil(n / MAX_STACK))
        let colsX = 1, colsZ = columns, bestMax = (columns - 1) * spacingZ, bestArea = 0
        for (let cx = 1; cx <= columns; cx++) {
          const cz = Math.ceil(columns / cx)
          const ex = (cx - 1) * spacingX
          const ez = (cz - 1) * spacingZ
          const mx = Math.max(ex, ez), area = ex * ez
          if (mx < bestMax - 1e-7 || (Math.abs(mx - bestMax) <= 1e-7 && area < bestArea)) {
            bestMax = mx; bestArea = area; colsX = cx; colsZ = cz
          }
        }
        const baseOffX = -((colsX - 1) * spacingX) * 0.5
        const baseOffZ = -((colsZ - 1) * spacingZ) * 0.5
        for (let i = 0; i < n && idx < MAX_PACKS; i++) {
          const c = i % columns
          const level = Math.floor(i / columns)
          const ix = c % colsX
          const iz = Math.floor(c / colsX)
          const h1 = hash01(entry.x, entry.z, mi * 17 + i * 3)
          const h2 = hash01(entry.z, entry.x, mi * 23 + i * 5)
          const jx = (h1 - 0.5) * 0.00055
          const jz = (h2 - 0.5) * 0.00055
          sitOnGround(entry.x,entry.z,baseOffX + ix * spacingX + jx,
            level * stepY + .00235,baseOffZ + iz * spacingZ + jz)
          _scl.set(1, 1, 1)
          _mat.compose(_pos, _quat, _scl)
          mesh.setMatrixAt(idx, _mat)
          const h3 = hash01(entry.x + i * 0.37, entry.z - i * 0.19, mi * 11)
          if (mat === 'bronze') {
            const v = 0.96 + h3 * 0.08
            _col.setRGB(v, v * (0.97 + h3 * 0.03), v * (0.92 + h3 * 0.05))
          } else if (mat === 'tile') {
            const v = 0.93 + h3 * 0.11
            _col.setRGB(v * (0.97 + h3 * 0.04), v, v)
          } else if (mat === 'timber') {
            const v = 0.92 + h3 * 0.13
            _col.setRGB(v, v * (0.97 + h3 * 0.04), v * (0.93 + h3 * 0.06))
          } else {
            const v = 0.92 + h3 * 0.14
            _col.setRGB(v, v, v * (0.97 + h3 * 0.04))
          }
          mesh.setColorAt(idx, _col)
          idx++
        }
      }
      mesh.count = idx
      mesh.visible = idx > 0
      if (idx > 0) {
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }

    // ── 料场 / 中转工位垫 ────────────────────────────────────────
    let pi = 0
    for (const e of pads.values()) {
      if (pi >= MAX_PADS) break
      sitOnGround(e.x,e.z,0,0,0)
      _scl.set(1, 1, 1)
      _mat.compose(_pos, _quat, _scl)
      padMesh.setMatrixAt(pi, _mat)
      if (e.drop && !e.stock) _col.setRGB(0.78, 1.0, 0.9)
      else if (e.drop) _col.setRGB(0.9, 1.0, 0.94)
      else _col.setRGB(1.0, 0.99, 0.95)
      padMesh.setColorAt(pi, _col)
      pi++
    }
    padMesh.count = pi
    padMesh.visible = pi > 0
    if (pi > 0) {
      padMesh.instanceMatrix.needsUpdate = true
      if (padMesh.instanceColor) padMesh.instanceColor.needsUpdate = true
    }
  }

  update(pr, 0)
  return update
}
