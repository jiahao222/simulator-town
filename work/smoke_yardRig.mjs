// yardRig 烟测：四档尺寸的合批 drawcall、隐藏规则、脚手逐段生长与挂钩/套索轨迹。
import assert from 'node:assert/strict'
import { Group, Matrix4, Vector3, Quaternion, Euler } from 'three'
import { makeYardRig } from './yardRig.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const sizes = [
  ['small', .07, .06, .11],
  ['medium', .10, .09, .22],
  ['large', .125, .11, .25],
  ['wonder', .17, .15, .32]
]
let maxDraw = 0
for (const [size, width, depth, height] of sizes) {
  const root = new Group()
  const pr = {
    plan: { size, scale: 1, width, depth, height },
    completed: false, progress: 0,
    parts: [
      { x: .012, y: .02, z: -.01, lift: 0, status: 'placing', rigStart: [-.04, .016, -.03] },
      { x: .02, y: .08, z: .01, lift: .5, status: 'placing', rigStart: [-.04, .016, -.03] },
      { x: -.02, y: .15, z: -.02, lift: .82, status: 'placing', rigStart: [-.04, .016, -.03] },
      { x: .01, y: .2, z: 0, lift: 1, status: 'installed' },
      { x: 0, y: 0, z: 0, lift: 0, status: 'installed' }
    ]
  }
  const update = makeYardRig(root, pr)
  const g = root.getObjectByName('yardRig')
  assert.ok(g, size + ' group')
  assert.equal(g.visible, true)
  let draws = 0, hooks = null, ropes = null, scaffold = null, platforms = null, tris = 0
  g.traverse(o => {
    if (o.isMesh) {
      draws++
      const geo = o.geometry
      const n = geo.index ? geo.index.count : geo.getAttribute('position').count
      tris += (n / 3) * (o.isInstancedMesh ? o.count : 1)
    }
  })
  maxDraw = Math.max(maxDraw, draws)
  assert.ok(draws <= 15, size + ' drawcalls ' + draws)
  hooks = g.getObjectByName('yardHooks')
  ropes = g.getObjectByName('yardRopes')
  scaffold = g.getObjectByName('yardScaffold')
  platforms = g.getObjectByName('yardPlatforms')
  assert.ok(hooks && hooks.isInstancedMesh, size + ' hooks')
  if (size === 'small') {
    assert.equal(scaffold, undefined, 'small 不应有脚手')
    assert.equal(ropes, undefined, 'small 不应有大吊机绳')
  } else {
    assert.ok(ropes && ropes.isInstancedMesh, size + ' ropes')
    assert.ok(scaffold && scaffold.isInstancedMesh, size + ' scaffold')
  }
  // 挂钩位置严格匹配 s=clamp(lift/.82), ss=s^2(3-2s), y 上拱 .012
  const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), sc = new Vector3()
  for (let i = 0; i < 3; i++) {
    const part = pr.parts[i]
    const s = clamp(part.lift / .82, 0, 1), ss = s * s * (3 - 2 * s)
    const ex = part.rigStart[0] + (part.x - part.rigStart[0]) * ss
    const ey = part.rigStart[1] + (part.y - part.rigStart[1]) * ss + Math.sin(Math.PI * ss) * .012
    const ez = part.rigStart[2] + (part.z - part.rigStart[2]) * ss
    hooks.getMatrixAt(i, m); m.decompose(p, q, sc)
    assert.ok(Math.abs(p.x - ex) < 1e-6 && Math.abs(p.y - ey) < 1e-6 && Math.abs(p.z - ez) < 1e-6, size + ' hook path ' + i)
    assert.ok(sc.x > .5, size + ' hook visible')
    if (ropes) {
      ropes.getMatrixAt(i, m); m.decompose(p, q, sc)
      assert.ok(sc.x > 0 && sc.y > .005, size + ' rope visible')
    }
  }
  // 非 placing 槽位隐藏
  hooks.getMatrixAt(3, m); m.decompose(p, q, sc)
  assert.ok(sc.x < 1e-6, size + ' unused hook hidden')
  // 隐藏完成工程
  pr.completed = true
  update(pr, 2)
  assert.equal(g.visible, false, size + ' completed hidden')
  // 恢复并推进进度，脚手应逐段出现
  pr.completed = false
  pr.parts.forEach(x => { x.status = 'waiting'; x.lift = 0 })
  pr.progress = 0
  update(pr, 2.1)
  let firstVisible = 0
  if (scaffold) {
    const sc0 = scaffold.instanceMatrix.array
    for (let i = 0; i < scaffold.count; i++) if (Math.abs(sc0[i * 16 + 5]) > 1e-5) firstVisible++
    assert.equal(firstVisible, 0, '进度 0 脚手隐藏')
  }
  pr.progress = .28
  update(pr, 2.2)
  let midVisible = 0
  if (scaffold) {
    const sc1 = scaffold.instanceMatrix.array
    for (let i = 0; i < scaffold.count; i++) if (Math.abs(sc1[i * 16 + 5]) > 1e-5) midVisible++
    assert.ok(midVisible > firstVisible && midVisible < scaffold.count, size + ' 中途脚手逐段生长 ' + midVisible + '/' + scaffold.count)
  }
  pr.progress = .85
  update(pr, 2.3)
  if (scaffold) {
    const sc2 = scaffold.instanceMatrix.array
    let grown = 0
    for (let i = 0; i < scaffold.count; i++) if (Math.abs(sc2[i * 16 + 5] - 1) < .02) grown++
    assert.equal(grown, scaffold.count, size + ' 进度足后脚手全长出')
  }
  // 无 plan 隐藏
  const bare = { ...pr, plan: null }
  update(bare, 2.4)
  assert.equal(g.visible, false, size + ' 无 plan 隐藏')
  console.log(`${size.padEnd(6)} draws=${draws} tris~${Math.round(tris / 1000)}k scaffold=${scaffold ? scaffold.count : 0} platforms=${platforms ? platforms.count : 0}`)
}
// 无 plan 新建也不显示
{
  const root = new Group()
  const update = makeYardRig(root, { completed: false })
  const g = root.getObjectByName('yardRig')
  assert.ok(g && g.visible === false)
  update({ plan: { size: 'medium', width: .1, depth: .09, height: .22 }, completed: false }, 0)
  assert.ok(g.visible === true)
}
console.log('smoke OK · max drawcalls per yard =', maxDraw)
