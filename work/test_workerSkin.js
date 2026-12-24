import assert from 'node:assert/strict'
import * as THREE from 'three'
import {bindWeights, makeWorkerSkins} from './workerSkin.js'

// Deterministic fake geometry covering both sides, arms, torso, legs and head.
function fakeGeometry(shift) {
  const pos = []
  const ys = [0.03, 0.08, 0.2, 0.4, 0.55, 0.7, 0.8, 0.9]
  const xs = [-0.62, -0.3, 0, 0.3, 0.62]
  const zs = [-0.08, 0.08]
  for (const y of ys) for (const x of xs) for (const z of zs) {
    pos.push(x + shift, y, z)
  }
  const index = []
  for (let i = 0; i + 2 < pos.length / 3; i += 2) index.push(i, i + 1, i + 2)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(index)
  return geo
}

function fakeTexture(r, g, b) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat)
  t.needsUpdate = true
  return t
}

function fakeMaterial() {
  return new THREE.MeshStandardMaterial({
    map: fakeTexture(160, 120, 90),
    normalMap: fakeTexture(128, 128, 255)
  })
}

function inspectSkin(geo, female) {
  const skin = bindWeights(geo, female)
  assert.ok(skin instanceof THREE.BufferAttribute)
  assert.equal(skin.count, geo.attributes.position.count)
  for (let j = 0; j < skin.count; j++) {
    const a = skin.getX(j), b = skin.getY(j), q = skin.getZ(j)
    assert.ok(Number.isFinite(a) && Number.isInteger(a), `bone a finite integer at ${j}`)
    assert.ok(Number.isFinite(b) && Number.isInteger(b), `bone b finite integer at ${j}`)
    assert.ok(Number.isFinite(q), `weight finite at ${j}`)
    assert.ok(a >= 0 && a <= 14, `bone a in 0..14 at ${j}: ${a}`)
    assert.ok(b >= 0 && b <= 14, `bone b in 0..14 at ${j}: ${b}`)
    assert.ok(q >= 0 && q <= 1, `weight in 0..1 at ${j}: ${q}`)
  }
  return skin
}

// 1. bindWeights: finite weights, 0..1, joint ids 0..14, for both sexes.
for (const female of [false, true]) {
  inspectSkin(fakeGeometry(0), female)
}

const root = new THREE.Group()
const models = [0, 1, 2, 3].map(n => ({
  geometry: fakeGeometry(n * 0.005),
  material: n % 2 ? fakeMaterial() : fakeMaterial()
}))
const skins = makeWorkerSkins(root)
skins.bind(models)
assert.equal(root.children.length, 4)
assert.deepEqual(root.children.map(m => m.name), [
  '海岛木匠 · 近景', '海岛女工匠 · 近景', '海岛木匠 · 中景', '海岛女工匠 · 中景'
])

// Bound geometries must also carry valid weights.
for (const mesh of root.children) inspectSkin(mesh.geometry, false)

// 2. Shader hook gives access to the shared bone texture and matrix data.
const mainMesh = root.children[0]
let capturedTexture = null
{
  const shader = {
    uniforms: {},
    vertexShader: [
      '#include <common>',
      'void main() {',
      '#include <beginnormal_vertex>',
      '#include <begin_vertex>'
    ].join('\n'),
    fragmentShader: '#include <map_fragment>'
  }
  mainMesh.material.onBeforeCompile(shader)
  assert.ok(shader.uniforms.tideBones?.value)
  capturedTexture = shader.uniforms.tideBones.value
  assert.ok(capturedTexture.isDataTexture)
  assert.equal(capturedTexture.image.width, 4 * 15)
  assert.equal(capturedTexture.image.height, 480)
  assert.equal(capturedTexture.image.data.length, 480 * 15 * 16)
  assert.match(shader.vertexShader, /tideMatrix/)
}
const data = capturedTexture.image.data

// Depth material shares the same texture and also compiles without touching fragment dye.
{
  const depthShader = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>',
    fragmentShader: ''
  }
  mainMesh.customDepthMaterial.onBeforeCompile(depthShader)
  assert.equal(depthShader.uniforms.tideBones.value, capturedTexture)
  assert.match(depthShader.vertexShader, /tidePose/)
}

function poseAll(pose, y, z, pitch) {
  pose.body(y, z, pitch * 0.25, pitch, 0.15)
  pose.leg(-1, y, z, -0.12, 0.25, 0.02, 0.11, -0.04, pitch)
  pose.leg(1, y, z, 0.12, 0.25, 0.02, -0.11, -0.04, -pitch)
  pose.arm(-1, -0.45, 0.55, 0.08, -0.58, 0.4, 0.22, -0.5, 0.3, 0.3)
  pose.arm(1, 0.45, 0.55, -0.08, 0.58, 0.4, -0.22, 0.5, 0.3, -0.3)
}

function transformVertex(mesh, idx, instance, dataArr) {
  const geo = mesh.geometry
  const p = geo.attributes.position
  const skin = geo.attributes.tideBind
  const info = geo.attributes.tideInfo
  const row = info.getW(instance)
  const a = skin.getX(idx), b = skin.getY(idx), q = skin.getZ(idx)
  const px = p.getX(idx), py = p.getY(idx), pz = p.getZ(idx)
  const apply = bone => {
    const off = row * 15 * 16 + bone * 16
    const m = dataArr
    return [
      m[off] * px + m[off + 4] * py + m[off + 8] * pz + m[off + 12],
      m[off + 1] * px + m[off + 5] * py + m[off + 9] * pz + m[off + 13],
      m[off + 2] * px + m[off + 6] * py + m[off + 10] * pz + m[off + 14]
    ]
  }
  const va = apply(a), vb = apply(b)
  return va.map((v, k) => v * (1 - q) + vb[k] * q)
}

// 3. Deformation between two rendered frames (male near).
const poseMesh = root.children[0]
const testIndex = 5
const original = [
  poseMesh.geometry.attributes.position.getX(testIndex),
  poseMesh.geometry.attributes.position.getY(testIndex),
  poseMesh.geometry.attributes.position.getZ(testIndex)
]
skins.begin(false, false)
const base = new THREE.Matrix4().makeTranslation(1, 2, 3)
let pose = skins.claim(10, 0, 100, base, true, false, true)
assert.ok(pose, 'claim returns pose')
poseAll(pose, 1.1, 2.2, 0.35)
let tris = skins.end()
assert.ok(tris > 0)
assert.equal(poseMesh.visible, true)
const frameA = transformVertex(poseMesh, testIndex, 0, data)
for (const v of frameA) assert.ok(Number.isFinite(v), 'deformed frame A finite')
assert.ok(Math.hypot(frameA[0] - original[0], frameA[1] - original[1], frameA[2] - original[2]) > 1e-3, 'frame A deforms mesh')

skins.begin(false, false)
pose = skins.claim(10, 2, 100, base, true, false, true)
poseAll(pose, 1.8, 1.1, -0.5)
tris = skins.end()
assert.ok(tris > 0)
const frameB = transformVertex(poseMesh, testIndex, 0, data)
for (const v of frameB) assert.ok(Number.isFinite(v), 'deformed frame B finite')
assert.ok(frameA.some((v, k) => Math.abs(v - frameB[k]) > 1e-4), 'frame B differs from frame A')

// 4. Near/mid male/female mix in one frame, with distinct i rows in the bone texture.
const ids = {female: [0, 2, 4, 6], male: [1, 3, 5, 7]}
skins.begin(false, false)
const claims = [
  {i: ids.female[0], meshIndex: 1, px: 100, focus: true, pos: [1, 0, 0]},
  {i: ids.male[0], meshIndex: 0, px: 100, focus: true, pos: [2, 0, 0]},
  {i: ids.female[1], meshIndex: 3, px: 10, focus: false, pos: [3, 0, 0]},
  {i: ids.male[1], meshIndex: 2, px: 10, focus: false, pos: [4, 0, 0]},
  {i: ids.female[2], meshIndex: 1, px: 100, focus: true, pos: [5, 0, 0]},
  {i: ids.male[2], meshIndex: 0, px: 100, focus: true, pos: [6, 0, 0]}
]
for (const c of claims) {
  const mtx = new THREE.Matrix4().makeTranslation(c.pos[0], c.pos[1], c.pos[2])
  const p = skins.claim(c.i, c.i % 6, c.px, mtx, c.focus, false, true)
  assert.ok(p, `claim ${c.i}`)
  p.body(c.pos[0], c.i * 0.05, 0.1, 0.05, 0.2)
  p.leg(-1, 0, 0, -0.12, 0.25, 0.02, 0.11, -0.04, 0.1)
  p.leg(1, 0, 0, 0.12, 0.25, 0.02, -0.11, -0.04, -0.1)
  p.arm(-1, -0.45, 0.55, 0.08, -0.58, 0.4, 0.22, -0.5, 0.3, 0.3)
  p.arm(1, 0.45, 0.55, -0.08, 0.58, 0.4, -0.22, 0.5, 0.3, -0.3)
}
tris = skins.end()
assert.ok(tris > 0)
for (const mi of [0, 1, 2, 3]) {
  const m = root.children[mi]
  assert.equal(m.visible, true, `mesh ${mi} visible`)
  const count = m.count
  assert.ok(count >= 1, `mesh ${mi} used`)
  const expected = claims.filter(c => c.meshIndex === mi)
  assert.equal(count, expected.length)
  const info = m.geometry.attributes.tideInfo
  const instRows = new Set()
  for (let n = 0; n < count; n++) {
    const infoW = info.getW(n)
    assert.ok(expected.some(c => c.i === infoW), `mesh ${mi} instance ${n} has expected i row`)
    instRows.add(infoW)
    for (let k = 0; k < 3; k++) assert.ok(Number.isFinite(info.getComponent(n, k)))
  }
  assert.equal(instRows.size, count, `mesh ${mi} rows distinct per i`)
}

// Every claimed worker wrote matrix data into its own texture row, with distinct translations.
const rowTranslations = new Map()
for (const c of claims) {
  const off = c.i * 15 * 16
  // bone 0 translation sits in column 3
  const tx = data[off + 12], ty = data[off + 13], tz = data[off + 14]
  assert.ok([tx, ty, tz].every(Number.isFinite), `row ${c.i} finite`)
  assert.ok(data.subarray(off, off + 15 * 16).some(v => v !== 0), `row ${c.i} populated`)
  rowTranslations.set(c.i, `${tx.toFixed(3)},${ty.toFixed(3)},${tz.toFixed(3)}`)
}
assert.equal(new Set(rowTranslations.values()).size, claims.length, 'each i row has independent transform')

// Rows beyond claimed i are not overwritten by other workers' rows (spot check a distant row).
const untouchedBefore = data.slice(300 * 15 * 16, 301 * 15 * 16)
skins.begin(false, false)
const p2 = skins.claim(5, 1, 100, new THREE.Matrix4(), true, false, true)
p2.body(0, 0, 0.2, 0, 0)
skins.end()
assert.deepEqual(data.slice(300 * 15 * 16, 301 * 15 * 16), untouchedBefore)

// Check the unloaded log rests on its rack and never jumps to three logs per trip.
import {makeSupplyPiles} from './supplyPiles.js'
{
 const stage=new THREE.Group(),padMat=new THREE.Matrix4(),logMat=new THREE.Matrix4()
 const part={material:'timber',atStock:1,atFoot:0,stock:[.11,0,.048],drop:[.02,0,-.076]}
 const site={plan:{},parts:[part]},update=makeSupplyPiles(stage,site)
 const timber=stage.getObjectByName('supplyPile_timber'),pads=stage.getObjectByName('supplyPile_pads')
 assert.equal(timber.count,1);assert.equal(pads.count,1)
 pads.getMatrixAt(0,padMat);timber.getMatrixAt(0,logMat)
 const p=new THREE.Vector3().setFromMatrixPosition(padMat)
 assert.ok(p.z-part.stock[2]>.015)
 p.y+=1.008
 assert.ok(Math.abs(p.length()-1.0103)<1e-6)
 const h=new THREE.Vector3().setFromMatrixPosition(logMat).applyMatrix4(padMat.invert())
 assert.ok(h.y>.0022&&h.y<.0026)
 part.atStock=0;part.atFoot=1;update(site,1)
 timber.getMatrixAt(0,logMat);assert.ok(logMat.elements[14]<part.drop[2])
 part.atFoot=0;update(site,2);assert.equal(timber.count,0)
}
console.log('test_workerSkin.js: all assertions passed')
