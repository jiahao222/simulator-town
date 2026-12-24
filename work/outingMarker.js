// 潮生纪 · 林野外出追踪标记
// 纯 Three.js 模块：不依赖 DOM/canvas/其他游戏模块，共 3 个 drawcall。
// 坐标与 view/crowd 一致：x/y 为经纬度，地面半径 1.009，局部 Y 沿球面法线。
import * as T from 'three'

const GROUND = 1.009
const DECAL_R = 1.00945
const FLOAT_R = GROUND + 0.049
const MAX_TRAIL = 16
const SPACING = 0.011
const TRAIL_LIFE = 3.4
const PAUSE_WALL = 0.09

const COLORS = {
  local: { diamond: '#ebb65c', ring: '#e8c783', trail: '#f2d18f' },
  model: { diamond: '#67d2e4', ring: '#8bdbe8', trail: '#a9e7f0' }
}

function sphereBasis(x, y, r) {
  const e = new T.Vector3(Math.cos(x), 0, -Math.sin(x))
  const n = new T.Vector3(Math.sin(x) * Math.cos(y), Math.sin(y), Math.cos(x) * Math.cos(y))
  return new T.Matrix4().makeBasis(e, n, e.clone().cross(n)).setPosition(n.multiplyScalar(r))
}

// 脚下断开的细弧，半径避开 crowd 选中圈（约 0.013..0.016）。
function makeBrokenRing() {
  const arcs = [[-0.44, 1.02], [1.18, 1.00], [2.72, 1.05], [4.30, 1.00]]
  const seg = 6, r0 = 0.0186, r1 = 0.01955
  const pos = [], idx = []
  for (const [start, len] of arcs) {
    const base = pos.length / 3
    for (let i = 0; i <= seg; i++) {
      const a = start + len * i / seg, c = Math.cos(a), s = Math.sin(a)
      pos.push(c * r0, 0, s * r0, c * r1, 0, s * r1)
    }
    for (let i = 0; i < seg; i++) {
      const a = base + i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

// 一枚短弧脚印，弧心朝向前进方向（局部 +Z）。
function makeFootprint() {
  const seg = 5, half = 0.48, r0 = 0.00235, r1 = 0.00355
  const pos = [], idx = []
  for (let i = 0; i <= seg; i++) {
    const a = -half + half * 2 * i / seg, s = Math.sin(a), c = Math.cos(a)
    pos.push(s * r0, 0, c * r0, s * r1, 0, c * r1)
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

// 带方向感的极小菱形：前尖长、后尾短，上下略鼓。
function makeDirectionalDiamond() {
  const v = [
    0, 0, 0.0072,       // 0 前
    0, 0, -0.0040,      // 1 后
    -0.0035, 0, 0.0002, // 2 左
    0.0035, 0, 0.0002,  // 3 右
    0, 0.0051, 0.0005,  // 4 上（径向）
    0, -0.0051, 0.0005  // 5 下
  ]
  const f = [0, 4, 3, 0, 3, 5, 0, 5, 2, 0, 2, 4, 1, 3, 4, 1, 5, 3, 1, 2, 5, 1, 4, 2]
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setIndex(f)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function createOutingMarker(root, basis) {
  const frame = typeof basis === 'function' ? basis : sphereBasis

  const ringMat = new T.MeshBasicMaterial({
    color: COLORS.local.ring, transparent: true, opacity: 0.46,
    depthWrite: false, depthTest: true, side: T.DoubleSide, toneMapped: false
  })
  const ring = new T.Mesh(makeBrokenRing(), ringMat)
  ring.name = 'outingRing'
  ring.renderOrder = 3; ring.frustumCulled = false; ring.castShadow = false; ring.receiveShadow = false
  ring.matrixAutoUpdate = false; ring.visible = false
  root.add(ring)

  const diamondMat = new T.MeshBasicMaterial({
    color: COLORS.local.diamond, transparent: true, opacity: 0.86,
    depthWrite: false, depthTest: true, side: T.DoubleSide, toneMapped: false
  })
  const diamond = new T.Mesh(makeDirectionalDiamond(), diamondMat)
  diamond.name = 'outingDiamond'
  diamond.renderOrder = 4; diamond.frustumCulled = false; diamond.castShadow = false; diamond.receiveShadow = false
  diamond.matrixAutoUpdate = false; diamond.visible = false
  root.add(diamond)

  const trailAlpha = new Float32Array(MAX_TRAIL)
  const trailGeo = makeFootprint()
  const alphaAttr = new T.InstancedBufferAttribute(trailAlpha, 1)
  alphaAttr.setUsage(T.DynamicDrawUsage)
  trailGeo.setAttribute('aAlpha', alphaAttr)
  const trailMat = new T.ShaderMaterial({
    uniforms: { uColor: { value: new T.Color(COLORS.local.trail) } },
    vertexShader: [
      'attribute float aAlpha;',
      'varying float vA;',
      'void main(){',
      '  vA = aAlpha;',
      '  vec4 p = vec4(position, 1.0);',
      '  #ifdef USE_INSTANCING',
      '  p = instanceMatrix * p;',
      '  #endif',
      '  gl_Position = projectionMatrix * modelViewMatrix * p;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor;',
      'varying float vA;',
      'void main(){',
      '  if(vA < 0.004) discard;',
      '  gl_FragColor = vec4(uColor, vA);',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false, depthTest: true,
    side: T.DoubleSide, toneMapped: false
  })
  const trail = new T.InstancedMesh(trailGeo, trailMat, MAX_TRAIL)
  trail.name = 'outingTrail'
  trail.instanceMatrix.setUsage(T.DynamicDrawUsage)
  trail.renderOrder = 3; trail.frustumCulled = false; trail.castShadow = false; trail.receiveShadow = false
  trail.visible = false
  trail.count = MAX_TRAIL
  root.add(trail)

  const trailTime = new Float32Array(MAX_TRAIL).fill(-1e9)
  const m0 = new T.Matrix4(), mL = new T.Matrix4(), mShift = new T.Matrix4(), mScale = new T.Matrix4()
  const sVec = new T.Vector3()
  let trailHead = 0, trailSide = 1, hasPrev = false, prevX = 0, prevY = 0
  let sinceEmit = 0, heading = 0, lastSim = null, lastProgressWall = null, lastWall = null
  let lastSource = '', lastActor = null, lastTask = null
  let wasActive = false

  function resetTrail() {
    trailTime.fill(-1e9)
    for (let i = 0; i < MAX_TRAIL; i++) trailAlpha[i] = 0
    alphaAttr.needsUpdate = true
    trailHead = 0; trailSide = 1; hasPrev = false; sinceEmit = 0
    trail.visible = false
  }

  function emitFootprint(x, y, h, simTime) {
    const slot = trailHead
    trailHead = (trailHead + 1) % MAX_TRAIL
    const side = trailSide
    trailSide = -trailSide
    m0.copy(frame(x, y, DECAL_R))
    mL.makeRotationY(h)
    mShift.makeTranslation(side * 0.0036, 0, 0)
    mL.multiply(mShift)
    m0.multiply(mL)
    mScale.makeRotationY(side * 0.16)
    m0.multiply(mScale)
    trail.setMatrixAt(slot, m0)
    trail.instanceMatrix.needsUpdate = true
    trailTime[slot] = simTime
  }

  function hide() {
    if (ring.visible) ring.visible = false
    if (diamond.visible) diamond.visible = false
    if (trail.visible) trail.visible = false
    resetTrail()
    wasActive = false
  }

  return function update(t, time, visible = true) {
    const task = visible && t && t.field ? t.field.task : null
    if (!task) { hide(); return }

    let person = null
    const actor = task.actor
    if (Number.isInteger(actor) && t.people) {
      for (let i = 0; i < t.people.length; i++) {
        const p = t.people[i]
        if (p && p.i === actor) { person = p; break }
      }
      if (!person) person = t.people[actor] || null
    }
    if (!person || !Number.isFinite(person.x) || !Number.isFinite(person.y)) { hide(); return }

    const simTime = Number.isFinite(t.time) ? t.time : 0
    const wall = Number.isFinite(time) ? time * 0.001 : null
    const source = task.source === 'model' ? 'model' : 'local'

    if (!wasActive || lastTask !== task || lastActor !== actor) {
      resetTrail()
      lastTask = task; lastActor = actor
      heading = Number.isFinite(person.ang) ? person.ang : 0
      lastSim = null; lastProgressWall = null; lastWall = null
      wasActive = true
    }

    if (lastSource !== source) {
      lastSource = source
      const c = COLORS[source]
      ringMat.color.set(c.ring)
      diamondMat.color.set(c.diamond)
      trailMat.uniforms.uColor.value.set(c.trail)
    }

    const x = person.x, y = person.y
    const simAdvanced = lastSim === null || simTime > lastSim + 1e-7
    if (lastSim === null || simTime < lastSim - 1e-6) resetTrail()
    const wallStalled = wall !== null && lastWall !== null && wall <= lastWall + 1e-6
    if (simAdvanced) {
      lastProgressWall = wall
    } else if (wall === null || wallStalled || (lastProgressWall !== null && wall - lastProgressWall > PAUSE_WALL)) {
      // 时间暂停时不展示尾迹。
      trail.visible = false
      resetTrail()
    }
    lastWall = wall
    const paused = !simAdvanced && (wall === null || wallStalled || (lastProgressWall !== null && wall - lastProgressWall > PAUSE_WALL))

    // 位置、朝向与脚印
    if (simAdvanced) {
      const dt = lastSim === null ? 0 : Math.max(0, Math.min(0.25, simTime - lastSim))
      if (!hasPrev) {
        hasPrev = true; prevX = x; prevY = y; sinceEmit = SPACING * 0.5
        if (!Number.isFinite(person.ang)) heading = 0
      } else {
        const dLon = Math.atan2(Math.sin(x - prevX), Math.cos(x - prevX))
        const dLat = y - prevY
        const cosLat = Math.max(0.25, Math.cos(y))
        const dist = Math.hypot(dLon * cosLat, dLat)
        if (dist > 0.2) {
          resetTrail()
          hasPrev = true; prevX = x; prevY = y; sinceEmit = SPACING * 0.5
        } else if (dist > 1e-4) {
          const target = Math.atan2(dLon * cosLat, -dLat)
          heading += Math.atan2(Math.sin(target - heading), Math.cos(target - heading)) * (dt > 0 ? 1 - Math.exp(-dt * 11) : 1)
          let remaining = dist, cx = prevX, cy = prevY, count = 0
          let need = SPACING - sinceEmit
          while (need <= remaining && count < 4) {
            const f = need / remaining
            const nx = cx + dLon * f, ny = cy + dLat * f
            emitFootprint(nx, ny, heading, simTime)
            cx = nx; cy = ny; remaining -= need
            need = SPACING; sinceEmit = 0; count++
          }
          sinceEmit += remaining
          prevX = x; prevY = y
        }
      }
      // 刷新尾迹透明度
      for (let i = 0; i < MAX_TRAIL; i++) {
        const age = simTime - trailTime[i]
        if (age < 0 || age >= TRAIL_LIFE) trailAlpha[i] = 0
        else {
          const k = 1 - age / TRAIL_LIFE
          trailAlpha[i] = 0.40 * k * Math.sqrt(k)
        }
      }
      alphaAttr.needsUpdate = true
      lastSim = simTime
    }

    // 断开的细弧光圈，缓慢旋转并轻微呼吸
    const breath = Math.sin(simTime * 2.35)
    m0.copy(frame(x, y, DECAL_R))
    mL.makeRotationY(simTime * 0.22)
    m0.multiply(mL)
    sVec.setScalar(1 + breath * 0.025)
    mScale.makeScale(sVec.x, sVec.y, sVec.z)
    m0.multiply(mScale)
    ring.matrix.copy(m0); ring.matrixWorldNeedsUpdate = true
    ring.visible = true
    ringMat.opacity = 0.40 + 0.07 * (0.5 + 0.5 * breath)

    // 悬空方向菱形：略呼吸，始终高于头顶
    const bob = Math.sin(simTime * 2.35 + 0.7) * 0.0009
    m0.copy(frame(x, y, FLOAT_R + bob))
    mL.makeRotationY(heading)
    m0.multiply(mL)
    sVec.setScalar(1 + Math.sin(simTime * 2.35) * 0.055)
    mScale.makeScale(sVec.x, sVec.y, sVec.z)
    m0.multiply(mScale)
    diamond.matrix.copy(m0); diamond.matrixWorldNeedsUpdate = true
    diamond.visible = true
    diamondMat.opacity = 0.80 + 0.10 * (0.5 + 0.5 * Math.sin(simTime * 2.35 - 0.5))

    trail.visible = !paused
    if (trail.visible) {
      let any = false
      for (let i = 0; i < MAX_TRAIL; i++) if (trailAlpha[i] > 0.004) { any = true; break }
      trail.visible = any
    }
  }
}
