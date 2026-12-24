// 潮生纪 · 自由造物美术：按 freeLayout / formGeometry 数据绘制任意蓝图模型。
// 纯模块：不依赖 DOM，不旋转工地；静态几何只构建一次，更新时仅改 drawRange / 实例矩阵。
import {
  Group, Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute,
  MeshPhysicalMaterial, MeshBasicMaterial, Color, Vector3, Quaternion,
  Matrix4, Euler, DoubleSide, BackSide, DynamicDrawUsage,
  DodecahedronGeometry, CylinderGeometry, BoxGeometry
} from 'three'
import { freeLayout } from './freeform.js'
import { formGeometry } from './freeShapes.js'

const PI = Math.PI
const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const MATERIALS = ['stone', 'timber', 'tile', 'bronze']
const RAW_COLOR = { stone: '#96938c', timber: '#b28457', tile: '#7da59b', bronze: '#c49a56' }

// Material detail in local coordinates stays anchored when a player turns the globe.
function surfaceFinish(mat,kind) {
  const pattern={
   stone:`vec3 mP=vCraft*1000.;
    float pat=cc_noise(mP*.55)*.17+cc_noise(mP*1.52)*.1+cc_noise(mP*.115)*.22;
    float vein=sin(dot(mP,vec3(.23,.41,.13))+cc_noise(mP*.15)*4.0);
    diffuseColor.rgb*=.69+pat-.085*pow(max(0.,vein),9.);
    diffuseColor.rgb*=mix(vec3(.74,.76,.71),vec3(1.),smoothstep(0.,14.,mP.y));`,
   timber:`vec3 mP=vCraft*1000.;
    float pat=cc_noise(mP*vec3(1.7,.12,1.7));
    diffuseColor.rgb*=.74+.28*pat+.09*cc_noise(mP*.28);`,
   tile:`vec3 mP=vCraft*1000.;
    float u=atan(mP.x,mP.z+.00001)*8.5944;
    float rib=abs(fract(u)-.5)*2.;
    float lines=fract(mP.y*1.28);
    float vis=1.-smoothstep(.19,.62,fwidth(u));
    float seam=(1.-smoothstep(.03,.25,lines))*(1.-smoothstep(.3,.9,fwidth(mP.y)));
    diffuseColor.rgb*=.84+.12*cc_noise(mP*.8)+vis*(.31*pow(rib,4.)-.27*exp(-abs(rib-.73)*11.))-.25*seam;`,
   bronze:`diffuseColor.rgb*=.78+.32*cc_noise(vCraft*1260.0);`
  }[kind]
  mat.customProgramCacheKey=()=> 'craft-'+kind
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vCraft;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCraft=position;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vCraft;
    float cc_hash(vec3 p){
      p=fract(p*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float cc_noise(vec3 p){
     vec3 q=floor(p),a=fract(p);a=a*a*(3.-2.*a);
     vec3 i=vec3(1,0,0),j=i.yxz,k=i.zyx;
     return mix(mix(mix(cc_hash(q),cc_hash(q+i),a.x),mix(cc_hash(q+j),cc_hash(q+i+j),a.x),a.y),
       mix(mix(cc_hash(q+k),cc_hash(q+i+k),a.x),mix(cc_hash(q+j+k),cc_hash(q+i+j+k),a.x),a.y),a.z);
    }`).replace('#include <color_fragment>','#include <color_fragment>\n'+pattern)
  }
  return mat
}
function makeMaterials() {
  const common = { vertexColors: true, color: 0xffffff }
  return {
    stone: new MeshPhysicalMaterial({
      ...common, name: 'freeArt_stone', roughness: 0.86, metalness: 0.02,
      envMapIntensity: 0.42
    }),
    timber: new MeshPhysicalMaterial({
      ...common, name: 'freeArt_timber', roughness: 0.7, metalness: 0.0,
      envMapIntensity: 0.38
    }),
    tile: new MeshPhysicalMaterial({
      ...common, name: 'freeArt_tile', roughness: 0.38, metalness: 0.06,
      clearcoat: 0.42, clearcoatRoughness: 0.34, envMapIntensity: 0.72
    }),
    bronze: new MeshPhysicalMaterial({
      ...common, name: 'freeArt_bronze', roughness: 0.3, metalness: 0.78,
      clearcoat: 0.22, clearcoatRoughness: 0.26, envMapIntensity: 0.88
    })
  }
}

function paintedGeometry(geo, hex, liftToGround) {
  let g = geo
  if (g.index) g = g.toNonIndexed()
  if (liftToGround) {
    g.computeBoundingBox()
    if (g.boundingBox) g.translate(0, -g.boundingBox.min.y, 0)
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  const n = pos.count
  const p = new Float32Array(n * 3)
  const nn = new Float32Array(n * 3)
  const cc = new Float32Array(n * 3)
  const c = new Color(hex)
  for (let i = 0; i < n; i++) {
    const i3 = i * 3
    p[i3] = pos.getX(i); p[i3 + 1] = pos.getY(i); p[i3 + 2] = pos.getZ(i)
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i)
    nn[i3] = nx; nn[i3 + 1] = ny; nn[i3 + 2] = nz
    const shade = 0.82 + 0.18 * clamp01(0.5 + 0.5 * ny)
    cc[i3] = c.r * shade; cc[i3 + 1] = c.g * shade; cc[i3 + 2] = c.b * shade
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(p, 3))
  out.setAttribute('normal', new Float32BufferAttribute(nn, 3))
  out.setAttribute('color', new Float32BufferAttribute(cc, 3))
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

function makeRawGeometry(kind) {
  let g
  if (kind === 'stone') {
    g = new DodecahedronGeometry(0.0068, 0)
  } else if (kind === 'timber') {
    g = new CylinderGeometry(0.0042, 0.0049, 0.017, 7, 1)
    g.rotateZ(PI / 2)
  } else if (kind === 'tile') {
    g = new BoxGeometry(0.012, 0.0042, 0.0085)
    g.rotateY(0.16)
  } else {
    g = new CylinderGeometry(0.0052, 0.007, 0.0085, 6, 1)
  }
  return paintedGeometry(g, RAW_COLOR[kind] || '#999999', true)
}

export function makeFreeArt(root, pr, ghost = false) {
  const group = new Group()
  group.name = 'freeArt'
  if (root && typeof root.add === 'function') root.add(group)

  const projectRef = pr || {}
  const bp = projectRef.bp || {}
  const forms = Array.isArray(bp.forms) ? bp.forms : []
  const nForms = forms.length

  let layout = null
  try { layout = freeLayout(bp) } catch (e) { layout = null }

  if (!layout || !Number.isFinite(layout.scale) || layout.scale <= 0) {
    const empty = () => {}
    empty.group = group
    return empty
  }

  const scale = layout.scale
  const offRaw = Array.isArray(layout.offset) ? layout.offset : [0, 0, 0]
  const ox = Number.isFinite(offRaw[0]) ? offRaw[0] : 0
  const oy = Number.isFinite(offRaw[1]) ? offRaw[1] : 0
  const oz = Number.isFinite(offRaw[2]) ? offRaw[2] : 0
  const layoutParts = Array.isArray(layout.parts) ? layout.parts : []
  const modelHeight = Number.isFinite(layout.height) && layout.height > 0 ? layout.height : 0.15

  const materials = makeMaterials()
  const buckets = {}
  for (const m of MATERIALS) {
    buckets[m] = {
      material: surfaceFinish(materials[m],m), rows: [], chunksPos: [], chunksNrm: [], chunksCol: [],
      totalVerts: 0, geometry: null, mesh: null
    }
  }

  const rowInfos = new Array(nForms).fill(null)

  // ── 只构建一次：逐行调用 formGeometry，转为实际世界局部坐标并按材料归并 ──
  for (let i = 0; i < nForms; i++) {
    const row = forms[i]
    if (!Array.isArray(row)) continue
    let kind = row[1]
    if (!materials[kind]) kind = 'stone'
    let geo = null
    try { geo = formGeometry(row) } catch (e) { geo = null }
    if (!geo) continue
    let src = geo
    if (src.index) src = src.toNonIndexed()
    const pos = src.getAttribute('position')
    if (!pos || pos.count <= 0) continue
    if (!src.getAttribute('normal')) src.computeVertexNormals()
    const nrm = src.getAttribute('normal')
    const col = src.getAttribute('color')
    const n = pos.count
    const pChunk = new Float32Array(n * 3)
    const nChunk = new Float32Array(n * 3)
    const cChunk = new Float32Array(n * 3)
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    const fb = new Color(RAW_COLOR[kind])
    for (let v = 0; v < n; v++) {
      const v3 = v * 3
      const x = pos.getX(v) * scale + ox
      const y = pos.getY(v) * scale + oy
      const z = pos.getZ(v) * scale + oz
      pChunk[v3] = x; pChunk[v3 + 1] = y; pChunk[v3 + 2] = z
      if (x < minX) minX = x; if (x > maxX) maxX = x
      if (y < minY) minY = y; if (y > maxY) maxY = y
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      nChunk[v3] = nrm ? nrm.getX(v) : 0
      nChunk[v3 + 1] = nrm ? nrm.getY(v) : 1
      nChunk[v3 + 2] = nrm ? nrm.getZ(v) : 0
      if (col) {
        cChunk[v3] = col.getX(v); cChunk[v3 + 1] = col.getY(v); cChunk[v3 + 2] = col.getZ(v)
      } else {
        cChunk[v3] = fb.r; cChunk[v3 + 1] = fb.g; cChunk[v3 + 2] = fb.b
      }
    }
    const b = buckets[kind]
    const start = b.totalVerts
    b.totalVerts += n
    b.chunksPos.push(pChunk)
    b.chunksNrm.push(nChunk)
    b.chunksCol.push(cChunk)
    const info = {
      formIndex: i, material: kind, start, count: n,
      min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
      center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
      height: maxY - minY
    }
    rowInfos[i] = info
    b.rows.push(info)
  }

  for (const m of MATERIALS) {
    const b = buckets[m]
    if (!b.totalVerts) continue
    const total = b.totalVerts * 3
    const p = new Float32Array(total)
    const n = new Float32Array(total)
    const c = new Float32Array(total)
    let cursor = 0
    for (let k = 0; k < b.chunksPos.length; k++) {
      p.set(b.chunksPos[k], cursor)
      n.set(b.chunksNrm[k], cursor)
      c.set(b.chunksCol[k], cursor)
      cursor += b.chunksPos[k].length
    }
    b.chunksPos.length = 0; b.chunksNrm.length = 0; b.chunksCol.length = 0
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(p, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(n, 3))
    geo.setAttribute('color', new Float32BufferAttribute(c, 3))
    geo.setDrawRange(0, 0)
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    b.geometry = geo
  }

  function partCenterOf(info, rawPart) {
    if (rawPart && Number.isFinite(rawPart.x) && Number.isFinite(rawPart.y) && Number.isFinite(rawPart.z)) {
      return [rawPart.x, rawPart.y, rawPart.z]
    }
    const lp = layoutParts[info.formIndex]
    if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.y) && Number.isFinite(lp.z)) {
      return [lp.x, lp.y, lp.z]
    }
    return info.center
  }

  // ── 幽灵预览：完整模型、浅青描边、接近实体的材质与扫描线（非线框） ──
  if (ghost) {
    const all = []
    let total = 0
    for (const m of MATERIALS) {
      const b = buckets[m]
      if (b.geometry) {
        all.push(b.geometry)
        total += b.geometry.getAttribute('position').count
      }
    }
    const ghostTime = { value: 0 }
    if (total > 0) {
      const gp = new Float32Array(total * 3)
      const gn = new Float32Array(total * 3)
      const gc = new Float32Array(total * 3)
      const op = new Float32Array(total * 3)
      const on = new Float32Array(total * 3)
      let cur = 0
      let bx0 = Infinity, by0 = Infinity, bz0 = Infinity
      let bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity
      const thick = Math.max(0.00045, Math.min(0.0013, modelHeight * 0.007))
      for (const geo of all) {
        const pa = geo.getAttribute('position')
        const na = geo.getAttribute('normal')
        const ca = geo.getAttribute('color')
        for (let i = 0; i < pa.count; i++) {
          const j3 = (cur + i) * 3
          const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i)
          const nx = na ? na.getX(i) : 0
          const ny = na ? na.getY(i) : 1
          const nz = na ? na.getZ(i) : 0
          gp[j3] = x; gp[j3 + 1] = y; gp[j3 + 2] = z
          gn[j3] = nx; gn[j3 + 1] = ny; gn[j3 + 2] = nz
          op[j3] = x + nx * thick; op[j3 + 1] = y + ny * thick; op[j3 + 2] = z + nz * thick
          on[j3] = nx; on[j3 + 1] = ny; on[j3 + 2] = nz
          gc[j3] = ca ? ca.getX(i) : 0.83
          gc[j3 + 1] = ca ? ca.getY(i) : 0.85
          gc[j3 + 2] = ca ? ca.getZ(i) : 0.86
          if (x < bx0) bx0 = x; if (x > bx1) bx1 = x
          if (y < by0) by0 = y; if (y > by1) by1 = y
          if (z < bz0) bz0 = z; if (z > bz1) bz1 = z
        }
        cur += pa.count
      }
      // 接近实体填充内缩极小比例，描边外扩但限制在原模型包围盒内，
      // 既保持清晰浅青轮廓，也不超出 freeLayout 的尺寸上限。
      const bcx = (bx0 + bx1) * 0.5, bcy = (by0 + by1) * 0.5, bcz = (bz0 + bz1) * 0.5
      const shrink = 0.995
      for (let i = 0; i < total; i++) {
        const j3 = i * 3
        gp[j3] = bcx + (gp[j3] - bcx) * shrink
        gp[j3 + 1] = bcy + (gp[j3 + 1] - bcy) * shrink
        gp[j3 + 2] = bcz + (gp[j3 + 2] - bcz) * shrink
        if (op[j3] < bx0) op[j3] = bx0; else if (op[j3] > bx1) op[j3] = bx1
        if (op[j3 + 1] < by0) op[j3 + 1] = by0; else if (op[j3 + 1] > by1) op[j3 + 1] = by1
        if (op[j3 + 2] < bz0) op[j3 + 2] = bz0; else if (op[j3 + 2] > bz1) op[j3 + 2] = bz1
      }
      const fillGeo = new BufferGeometry()
      fillGeo.setAttribute('position', new Float32BufferAttribute(gp, 3))
      fillGeo.setAttribute('normal', new Float32BufferAttribute(gn, 3))
      fillGeo.setAttribute('color', new Float32BufferAttribute(gc, 3))
      fillGeo.computeBoundingBox()
      fillGeo.computeBoundingSphere()
      const fillMat = new MeshPhysicalMaterial({
        name: 'freeArt_ghostFill', vertexColors: true, color: 0xffffff,
        roughness: 0.46, metalness: 0.08, clearcoat: 0.3, clearcoatRoughness: 0.4,
        transparent: true, opacity: 0.72, depthWrite: true, side: DoubleSide,
        emissive: new Color('#1e9d91'), emissiveIntensity: 0.32, envMapIntensity: 0.8
      })
      fillMat.onBeforeCompile = shader => {
        shader.uniforms.uGhostTime = ghostTime
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGhostPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGhostPos = transformed;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGhostPos;\nuniform float uGhostTime;')
          .replace('#include <opaque_fragment>', `#include <opaque_fragment>
 float ghostScan = smoothstep(0.55, 1.0, sin(vGhostPos.y * 1600.0 - uGhostTime * 5.0));
 float ghostSweep = smoothstep(0.84, 1.0, sin(vGhostPos.y * 150.0 - uGhostTime * 1.7));
 gl_FragColor.rgb += vec3(0.40, 0.98, 0.90) * (ghostScan * 0.22 + ghostSweep * 0.55);`)
      }
      const fill = new Mesh(fillGeo, fillMat)
      fill.name = 'ghostFill'
      fill.renderOrder = 2
      fill.castShadow = false
      fill.receiveShadow = false
      fill.frustumCulled = false
      group.add(fill)

      const outlineGeo = new BufferGeometry()
      outlineGeo.setAttribute('position', new Float32BufferAttribute(op, 3))
      outlineGeo.setAttribute('normal', new Float32BufferAttribute(on, 3))
      outlineGeo.computeBoundingBox()
      outlineGeo.computeBoundingSphere()
      const outlineMat = new MeshBasicMaterial({
        name: 'freeArt_ghostOutline', color: new Color('#93f7e8'),
        transparent: true, opacity: 0.58, depthWrite: false, side: BackSide
      })
      const outline = new Mesh(outlineGeo, outlineMat)
      outline.name = 'ghostOutline'
      outline.renderOrder = 3
      outline.castShadow = false
      outline.receiveShadow = false
      outline.frustumCulled = false
      group.add(outline)
    }
    for (const geo of all) geo.dispose()
    const updateGhost = (project, time = 0) => {
      ghostTime.value = Number.isFinite(time) ? time : 0
    }
    updateGhost.group = group
    updateGhost(projectRef, 0)
    return updateGhost
  }

  // ── 正式施工视图 ──
  for (const m of MATERIALS) {
    const b = buckets[m]
    if (!b.geometry) continue
    const mesh = new Mesh(b.geometry, b.material)
    mesh.name = 'freeFinal_' + m
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.visible = false
    group.add(mesh)
    b.mesh = mesh
  }

  const rawMeshes = {}
  for (const m of MATERIALS) {
    const b = buckets[m]
    if (!b.rows.length) continue
    const cap = Math.max(1, b.rows.length)
    const raw = new InstancedMesh(makeRawGeometry(m), b.material, cap)
    raw.name = 'freeRaw_' + m
    raw.count = 0
    raw.visible = false
    raw.castShadow = true
    raw.receiveShadow = true
    raw.frustumCulled = false
    raw.instanceMatrix.setUsage(DynamicDrawUsage)
    const zero = new Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < cap; i++) raw.setMatrixAt(i, zero)
    raw.instanceMatrix.needsUpdate = true
    group.add(raw)
    rawMeshes[m] = raw
  }

  const placingPool = []
  const islandPool = []
  function acquirePool(pool, prefix) {
    for (const mesh of pool) {
      if (!mesh.visible) {
        if (mesh.parent !== group) group.add(mesh)
        mesh.visible = true
        return mesh
      }
    }
    const mesh = new Mesh()
    mesh.name = prefix + pool.length
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.visible = true
    group.add(mesh)
    pool.push(mesh)
    return mesh
  }

  // 并行错序与举升使用的缓存段几何；同键只构建一次，静态刷新不重复计算。
  const segmentCache = new Map()
  function segmentGeometry(material, start, count) {
    const key = material + ':' + start + ':' + count
    let g = segmentCache.get(key)
    if (g) return g
    const b = buckets[material]
    const src = b && b.geometry
    if (!src) return null
    const posA = src.getAttribute('position')
    const nrmA = src.getAttribute('normal')
    const colA = src.getAttribute('color')
    const p = new Float32Array(count * 3)
    const n = new Float32Array(count * 3)
    const c = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const s = start + i
      const d = i * 3
      p[d] = posA.getX(s); p[d + 1] = posA.getY(s); p[d + 2] = posA.getZ(s)
      n[d] = nrmA.getX(s); n[d + 1] = nrmA.getY(s); n[d + 2] = nrmA.getZ(s)
      c[d] = colA.getX(s); c[d + 1] = colA.getY(s); c[d + 2] = colA.getZ(s)
    }
    g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    segmentCache.set(key, g)
    return g
  }

  const _m = new Matrix4()
  const _q = new Quaternion()
  const _e = new Euler()
  const _pos = new Vector3()
  const _scl = new Vector3()

  function resolveStates(proj) {
    const states = new Array(nForms).fill(null)
    const parts = Array.isArray(proj.parts) && proj.parts.length ? proj.parts : null
    if (parts) {
      for (let idx = 0; idx < parts.length; idx++) {
        const p = parts[idx]
        if (!p) continue
        const fi = Number.isInteger(p.formIndex) ? p.formIndex : idx
        if (fi < 0 || fi >= nForms || !rowInfos[fi]) continue
        const status = p.status
        if (status !== 'waiting' && status !== 'carrying' && status !== 'stocked' &&
            status !== 'placing' && status !== 'installed') continue
        const lift = status === 'installed' ? 1 : status === 'placing' ? clamp01(p.lift) : 0
        const stock = Array.isArray(p.stock) && p.stock.length >= 3
          ? [Number(p.stock[0]) || 0, Number(p.stock[1]) || 0, Number(p.stock[2]) || 0]
          : [0, 0, 0]
        states[fi] = { status, lift, stock, part: p }
      }
      return states
    }
    const prog = proj.completed ? 1
      : Number.isFinite(proj.progress) ? clamp01(proj.progress)
        : Number.isFinite(projectRef.progress) ? clamp01(projectRef.progress) : 0
    if (prog <= 0) return states
    const n = nForms || 1
    const f = prog * n
    for (let i = 0; i < nForms; i++) {
      if (i + 1 <= Math.floor(f + 1e-9)) {
        states[i] = { status: 'installed', lift: 1, stock: [0, 0, 0], part: null }
      } else if (i < f) {
        states[i] = { status: 'placing', lift: clamp01(f - i), stock: [0, 0, 0], part: null }
      }
    }
    return states
  }

  let settled=false
  function update(project, time = 0) {
    const proj = project || projectRef || {}
    if(settled && proj.completed) return
    settled=!!proj.completed
    const states = resolveStates(proj)

    // 1) 已装入主网格的连续前缀（按材料合并，drawRange 显示）。
    for (const m of MATERIALS) {
      const b = buckets[m]
      if (!b.mesh) continue
      const rows = b.rows
      let prefix = 0
      while (prefix < rows.length) {
        const st = states[rows[prefix].formIndex]
        if (!st || st.status !== 'installed') break
        prefix++
      }
      const prefixCount = prefix > 0 ? rows[prefix - 1].start + rows[prefix - 1].count : 0
      b.geometry.setDrawRange(0, prefixCount)
      b.mesh.visible = prefixCount > 0
    }

    // 2) 前缀之后小范围并行安装完成的构件：用缓存段几何补充（不显示任何等待件）。
    let islandUsed = 0
    for (const m of MATERIALS) {
      const b = buckets[m]
      if (!b.mesh) continue
      const rows = b.rows
      let prefix = 0
      while (prefix < rows.length) {
        const st = states[rows[prefix].formIndex]
        if (!st || st.status !== 'installed') break
        prefix++
      }
      const ranges = []
      let k = prefix
      while (k < rows.length) {
        const st = states[rows[k].formIndex]
        if (!st || st.status !== 'installed') { k++; continue }
        const s0 = rows[k].start
        let e = k
        while (e + 1 < rows.length) {
          const nx = states[rows[e + 1].formIndex]
          if (!nx || nx.status !== 'installed') break
          e++
        }
        const s1 = rows[e].start + rows[e].count
        ranges.push([s0, s1 - s0])
        k = e + 1
      }
      for (const r of ranges) {
        const seg = segmentGeometry(m, r[0], r[1])
        if (!seg) continue
        const mesh = islandUsed < islandPool.length
          ? islandPool[islandUsed]
          : acquirePool(islandPool, 'freeIsland_')
        if (mesh.parent !== group) group.add(mesh)
        mesh.geometry = seg
        mesh.material = b.material
        mesh.position.set(0, 0, 0)
        mesh.quaternion.identity()
        mesh.scale.set(1, 1, 1)
        mesh.visible = true
        islandUsed++
      }
    }
    for (let j = islandUsed; j < islandPool.length; j++) {
      islandPool[j].visible = false
      if (islandPool[j].parent === group) group.remove(islandPool[j])
    }

    // 3) 原料堆料 / 举升动画，收集举升中的构件。
    const rawSlots = {}
    for (const m of MATERIALS) rawSlots[m] = 0
    const placingRequests = []

    for (let fi = 0; fi < nForms; fi++) {
      const info = rowInfos[fi]
      if (!info) continue
      const st = states[fi]
      if (!st) continue
      if (st.status === 'waiting' || st.status === 'carrying') continue
      const m = info.material
      const raw = rawMeshes[m]
      const stock = st.part?.rigStart || st.stock
      if (st.status === 'stocked') {
        if (!raw||st.part?.atStock!==undefined) continue
        const slot = rawSlots[m]
        if (slot < raw.instanceMatrix.count) {
          const yaw = ((fi * 37) % 9 - 4) * 0.07
          _q.setFromEuler(_e.set(0, yaw, 0))
          _m.compose(_pos.set(stock[0], stock[1], stock[2]), _q, _scl.set(1, 1, 1))
          raw.setMatrixAt(slot, _m)
          rawSlots[m] = slot + 1
        }
      } else if (st.status === 'placing') {
        const lift = clamp01(st.part?.rigStart?st.lift/.82:st.lift)
        const ss = lift * lift * (3 - 2 * lift)
        const center = partCenterOf(info, st.part)
        const arc = Math.sin(PI * ss) * (st.part?.rigStart?.012:Math.max(0.0035, info.height * 0.28))
        const ax = stock[0] + (center[0] - stock[0]) * ss
        const ay = stock[1] + (center[1] - stock[1]) * ss + arc
        const az = stock[2] + (center[2] - stock[2]) * ss
        const rawSc = 1 - smoothstep(0.18, 0.55, lift)
        const refSc = smoothstep(0.32, 0.82, lift)
        if (rawSc > 0.002 && raw) {
          const slot = rawSlots[m]
          if (slot < raw.instanceMatrix.count) {
            const yaw = ((fi * 37) % 9 - 4) * 0.07 + ss * 1.1
            _q.setFromEuler(_e.set(0, yaw, 0))
            _m.compose(_pos.set(ax, ay, az), _q, _scl.set(rawSc, rawSc, rawSc))
            raw.setMatrixAt(slot, _m)
            rawSlots[m] = slot + 1
          }
        }
        if (refSc > 0.002) {
          placingRequests.push({
            material: m, start: info.start, count: info.count,
            pos: [ax - center[0] * refSc, ay - center[1] * refSc, az - center[2] * refSc],
            scale: refSc
          })
        }
      }
    }

    for (const m of MATERIALS) {
      const raw = rawMeshes[m]
      if (!raw) continue
      const n = rawSlots[m] || 0
      raw.count = n
      raw.visible = n > 0
      raw.instanceMatrix.needsUpdate = true
    }

    // 4) 举升中的构件：共享段几何缓存，独立于主网格 drawRange。
    let pi = 0
    for (const req of placingRequests) {
      let mesh
      if (pi < placingPool.length) {
        mesh = placingPool[pi]
      } else {
        mesh = acquirePool(placingPool, 'freePlacing_')
      }
      pi++
      if (mesh.parent !== group) group.add(mesh)
      const seg = segmentGeometry(req.material, req.start, req.count)
      if (!seg) { mesh.visible = false; continue }
      mesh.geometry = seg
      mesh.material = buckets[req.material].material
      mesh.position.set(req.pos[0], req.pos[1], req.pos[2])
      mesh.quaternion.identity()
      mesh.scale.set(req.scale, req.scale, req.scale)
      mesh.visible = true
    }
    for (let j = pi; j < placingPool.length; j++) {
      placingPool[j].visible = false
      if (placingPool[j].parent === group) group.remove(placingPool[j])
    }
  }

  update.group = group
  update(projectRef, 0)
  return update
}
