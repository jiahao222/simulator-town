import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Group, Box3 } from 'three'
import { normalizeBlueprint, costOf, layoutOf } from './blueprint.js'
import { freeLayout, freeCost } from './freeform.js'
import { partsFor } from './joinery.js'
import { makeBuilding } from './buildingArt.js'
import { FACTIONS, createFactions } from './factions.js'
import { Tribe } from './sim.js'

const finite = v => Number.isFinite(v)
const north = {
  hall: { file: 'northHall.json', name: '霜湾圣堂', site: 'south', element: 'water' },
  keep: { file: 'northKeep.json', name: '霜岩堡', site: 'east', element: 'earth' }
}

function checkBox(root, label) {
  const box = new Box3().setFromObject(root)
  assert.ok(box.min && box.max, `${label} 缺少包围盒`)
  for (const v of [...box.min.toArray(), ...box.max.toArray()]) assert.ok(finite(v), `${label} 包围盒含非有限值`)
  const size = box.max.clone().sub(box.min)
  assert.ok(size.x > 0.01 && size.z > 0.01 && size.y > 0.01, `${label} 尺寸过小`)
  assert.ok(size.x <= 0.126 && size.z <= 0.126, `${label} 水平溢出 ${size.x.toFixed(4)}/${size.z.toFixed(4)}`)
  assert.ok(size.y <= 0.226, `${label} 高度溢出 ${size.y.toFixed(4)}`)
  assert.ok(box.min.y >= -0.004, `${label} 下陷 ${box.min.y.toFixed(4)}`)
  return size
}

// 北境两份自由蓝图在规范化和真实构件生成下无损
for (const spec of Object.values(north)) {
  const raw = JSON.parse(fs.readFileSync(new URL('./' + spec.file, import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(raw), ['blueprint'], `${spec.file} 顶层结构`)
  const bp = normalizeBlueprint(raw.blueprint)
  assert.ok(bp, `${spec.file} 应通过规范化`)
  assert.deepEqual(bp, raw.blueprint, `${spec.file} 规范化不得丢字段或改值`)
  assert.equal(JSON.stringify(bp), JSON.stringify(raw.blueprint), `${spec.file} 序列化无损`)
  assert.equal(bp.building, 'free')
  assert.equal(bp.name, spec.name)
  assert.equal(bp.site, spec.site)
  assert.equal(bp.element, spec.element)
  assert.ok(Array.isArray(bp.forms) && bp.forms.length >= 100 && bp.forms.length <= 160)

  const layout = freeLayout(bp)
  assert.ok(layout && finite(layout.scale) && layout.scale > 0)
  assert.ok(layout.height > 0 && layout.height <= 0.216, `${spec.file} 布局高度`)
  assert.equal(layout.parts.length, bp.forms.length)
  for (const p of layout.parts) {
    assert.ok(p.kind === 'form' && finite(p.x) && finite(p.y) && finite(p.z))
    assert.ok([...p.from, ...p.to].every(finite))
  }
  assert.ok(Math.abs(layoutOf(bp).height - layout.height) < 1e-12)
  assert.equal(costOf(bp), freeCost(bp))
  assert.ok(Number.isInteger(costOf(bp)) && costOf(bp) > 0)

  const parts = partsFor(bp)
  assert.equal(parts.length, bp.forms.length, `${spec.file} 施工部件数`)
  assert.ok(parts.every((p, i) => p.kind === 'form' && p.formIndex === i && finite(p.x) && finite(p.y) && finite(p.z)))
  assert.ok(parts.some(p => p.material === 'timber') && parts.some(p => p.material === 'stone'))
  assert.ok(parts.every(p => ['stone', 'timber', 'tile', 'bronze'].includes(p.material)))

  // 完工实体与幽灵预览均有限且贴合自由布局上限
  const complete = {
    bp,
    parts: parts.map(p => ({ ...p, status: 'installed', lift: 1, stock: [0, 0, 0] })),
    completed: true, progress: 1, delivered: 1, inTransit: 0, totalWood: 1
  }
  const doneRoot = new Group()
  const update = makeBuilding(doneRoot, complete, false)
  update(complete, 2)
  const doneSize = checkBox(doneRoot, `${spec.name} 完工`)

  const ghostRoot = new Group()
  makeBuilding(ghostRoot, { bp }, true)
  const ghostSize = checkBox(ghostRoot, `${spec.name} 预览`)

  assert.ok(Math.abs(doneSize.y - ghostSize.y) < 0.01, `${spec.name} 完工与预览高度应一致`)
  assert.ok(Math.abs(doneSize.x - ghostSize.x) < 0.012, `${spec.name} 完工与预览宽度应一致`)
  assert.ok(Math.abs(doneSize.z - ghostSize.z) < 0.012, `${spec.name} 完工与预览进深应一致`)
}

// 多种子新世界随机一部族与两位敌神，北境名称固定正确
assert.deepEqual(FACTIONS, [
  { name: '霜湾部族', god: '涅拉', color: '#68ced7', totem: '双浪', trait: '粮产+18%' },
  { name: '白鹿部族', god: '赫恩', color: '#a3ca79', totem: '鹿角', trait: '木产+20%' },
  { name: '灰烬部族', god: '布兰', color: '#ef9862', totem: '焰纹', trait: '营建+16%' }
])
const seenPlayers = new Set()
for (const seed of [1, 7, 17, 42, 763, 2026, 9001]) {
  const f = createFactions(seed)
  assert.deepEqual(f, createFactions(seed), '同种子氏族身份应确定')
  assert.ok(Number.isInteger(f.player) && f.player >= 0 && f.player <= 2)
  assert.equal(f.rivals.length, 2, '新世界应恰有两位敌神')
  const ids = f.rivals.map(r => r.id)
  assert.equal(new Set(ids).size, 2)
  assert.deepEqual(ids.slice().sort(), [0, 1, 2].filter(id => id !== f.player))
  seenPlayers.add(f.player)

  const t = new Tribe(seed, 'origins')
  assert.equal(t.society.player, f.player)
  assert.deepEqual(t.society.rivals.map(r => r.id).sort(), ids.slice().sort())
  assert.equal(t.stageName, '旧石器时代')
  assert.ok(FACTIONS[t.society.player].name.endsWith('部族'))
  for (const id of ids) assert.ok(FACTIONS[id].god.length >= 2)

  // 旧石器荒野拒绝任何实际开工，推进中也绝不凭空出现城建工程
  assert.equal(t.wild, true)
  assert.equal(t.projects.length, 0)
  const rejected = [
    t.buildProject({ building: 'temple' }),
    t.buildProject({ building: 'free', name: '霜湾圣堂', site: 'south', element: 'water', forms: [['box', 'stone', '#808080', 0, 1, 0, 10, 10, 10]] })
  ]
  assert.ok(rejected.every(r => r && r.ok === false && !r.project), '旧石器时代不得开工')
  assert.equal(t.projects.length, 0)
  for (let i = 0; i < 150; i++) t.tick(1 / 30)
  assert.equal(t.projects.length, 0, '旧石器时代不得出现实际城建')
}
assert.deepEqual([...seenPlayers].sort(), [0, 1, 2], '多种子应覆盖全部三个部族')

console.log('PASS north blueprints, construction art bounds, factions and Paleolithic building gate')
