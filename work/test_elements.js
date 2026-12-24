import assert from 'node:assert/strict'
import {
  createItem, newElementState, applyElement, tickElements, elementLabel,
  MATERIALS, ELEMENTS, materialInfo
} from './elements.js'

const inUnit = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const assertState = (s, material, element) => {
  assert.equal(s.material, material)
  assert.equal(s.element, element)
  for (const k of ['wetness', 'heat', 'fuel', 'integrity']) {
    assert.ok(inUnit(s[k]), `${material}/${element} ${k}=${s[k]} should be 0..1`)
  }
  assert.equal(typeof s.burning, 'boolean')
}

// 1. 元素中文单字与材料表
assert.deepEqual(ELEMENTS.map(elementLabel), ['水', '火', '土', '风', '木'])
for (const m of ['wood', 'stone', 'bronze', 'cloth']) {
  const info = materialInfo(m)
  assert.equal(info.key, m)
  assert.ok(info.label.length >= 2)
}
assert.equal(materialInfo('木梁').key, 'wood')
assert.equal(materialInfo('石材').key, 'stone')
assert.equal(materialInfo('铜器').key, 'bronze')
assert.equal(materialInfo('麻布').key, 'cloth')
assert.ok(Object.keys(MATERIALS).length >= 4)

// 2. 物品工厂覆盖四类材料与五元素，范围稳定
for (const m of ['wood', 'stone', 'bronze', 'cloth']) {
  for (const el of ELEMENTS) {
    for (const intensity of [0, 0.5, 1, 2, 3]) {
      const item = createItem(m, el, intensity)
      assert.equal(item.kind, 'item')
      assert.equal(item.materialLabel, MATERIALS[m].label)
      assert.ok(inUnit(item.intensity))
      assertState(item, m, el)
    }
  }
}
// 异常输入不产生 NaN / 越界
const odd = createItem('unknown', '???', 999)
assertState(odd, 'wood', 'earth')
assert.ok(inUnit(odd.intensity))
// 同一输入结果确定
assert.deepEqual(createItem('cloth', 'water', 1.2), createItem('cloth', 'water', 1.2))

// 3. 水降温、增湿、灭火
const dryWood = createItem('wood', 'earth', 0)
dryWood.heat = 0.8
dryWood.wetness = 0.1
dryWood.burning = true
const beforeWaterHeat = dryWood.heat
const beforeWaterWet = dryWood.wetness
applyElement(dryWood, 'water', 1)
assert.ok(dryWood.heat < beforeWaterHeat)
assert.ok(dryWood.wetness > beforeWaterWet)
assert.equal(dryWood.burning, false)
assert.ok(inUnit(dryWood.heat) && inUnit(dryWood.wetness))

// 4. 潮湿难点燃；干燥可燃物可被火点燃；石材耐火
const wetWood = createItem('wood', 'earth', 0)
wetWood.wetness = 0.85
wetWood.heat = 0.05
applyElement(wetWood, 'fire', 1)
assert.equal(wetWood.burning, false)
assert.ok(wetWood.wetness < 0.85) // 火会蒸掉一部分水，但潮湿仍抑制燃烧

const readyWood = createItem('wood', 'earth', 0)
readyWood.wetness = 0.05
readyWood.heat = 0.05
applyElement(readyWood, 'fire', 1)
assert.equal(readyWood.burning, true)
assert.ok(readyWood.heat > 0.5)

const stone = createItem('stone', 'earth', 0)
applyElement(stone, 'fire', 3)
assert.equal(stone.burning, false)
const bronze = createItem('bronze', 'earth', 0)
applyElement(bronze, 'fire', 3)
assert.equal(bronze.burning, false)
// 火属性木梁物品达到足够强度可以点燃，石材火属性物品永不燃烧
const fireWoodItem = createItem('wood', 'fire', 2)
assert.equal(fireWoodItem.burning, true)
const fireStoneItem = createItem('stone', 'fire', 3)
assert.equal(fireStoneItem.burning, false)

// 5. 风助燃、风干；无火源时风不生火
const burningA = createItem('wood', 'earth', 0)
burningA.wetness = 0.05
burningA.heat = 0.7
burningA.fuel = 0.7
burningA.burning = true
const burningB = {...burningA}
applyElement(burningA, 'wind', 1)
assert.ok(burningA.heat > burningB.heat)
assert.ok(burningA.fuel < burningB.fuel)
assert.equal(burningA.burning, true)

const calmWood = createItem('wood', 'earth', 0)
calmWood.wetness = 0.05
calmWood.heat = 0.05
applyElement(calmWood, 'wind', 1)
assert.equal(calmWood.burning, false)
assert.equal(calmWood.heat, 0.05) // 未燃烧时风不凭空加热生火

const dampCloth = createItem('cloth', 'earth', 0)
dampCloth.wetness = 0.8
applyElement(dampCloth, 'wind', 1)
assert.ok(dampCloth.wetness < 0.8)

// 6. 新建筑状态：任何材料/元素组合初始不燃烧，数值规范且确定
for (const material of ['wood', 'stone']) {
  for (const element of ELEMENTS) {
    const bp = {material, element}
    const s1 = newElementState(bp)
    const s2 = newElementState(bp)
    assert.deepEqual(s1, s2)
    assertState(s1, material, element)
    assert.equal(s1.burning, false)
    assert.deepEqual(bp, {material, element}) // 不修改蓝图
  }
}
assert.equal(newElementState(null).burning, false)
assert.equal(newElementState({}).burning, false)

// 7. 火属性神殿长期无激励绝不自燃；风干也不自燃
for (const material of ['stone', 'wood']) {
  const temple = {bp: {building: 'temple', material, element: 'fire'}, elementState: newElementState({material, element: 'fire'})}
  for (let i = 0; i < 600; i++) {
    tickElements(temple, 1 / 30, {rain: 0, dry: 0.2, wind: 0.3})
    assert.equal(temple.elementState.burning, false)
  }
  assertState(temple.elementState, material, 'fire')
}

// 8. 甘霖灭火，并降温增湿
const labBp = {building: 'granary', material: 'wood', element: 'fire'}
const lab = {bp: labBp, workshop: true, elementState: newElementState(labBp)}
lab.elementState.heat = 0.85
lab.elementState.wetness = 0.08
lab.elementState.fuel = 0.75
lab.elementState.burning = true
const rainBefore = {...lab.elementState}
tickElements(lab, 1, {rain: true})
assert.equal(lab.elementState.burning, false)
assert.ok(lab.elementState.heat < rainBefore.heat)
assert.ok(lab.elementState.wetness > rainBefore.wetness)
assert.ok(inUnit(lab.elementState.heat) && inUnit(lab.elementState.wetness))

// 9. 燃烧耗燃料；只在专门工坊内损耗耐久，用户建筑耐久不受损
const making = bp => ({bp, elementState: {...newElementState(bp), heat: 0.8, wetness: 0.04, fuel: 0.7, burning: true}})
const workShop = {...making({material: 'wood', element: 'fire'}), workshop: true}
const userHouse = making({material: 'wood', element: 'fire'})
tickElements(workShop, 1, {})
tickElements(userHouse, 1, {})
assert.ok(workShop.elementState.fuel < 0.7)
assert.ok(userHouse.elementState.fuel < 0.7)
assert.ok(workShop.elementState.integrity < 1) // 工坊实验可观察损耗
assert.equal(userHouse.elementState.integrity, 1) // 用户建筑不受损
assert.equal(workShop.elementState.bp, undefined)
assert.deepEqual(workShop.bp, {material: 'wood', element: 'fire'})

// 10. 无风无雨燃烧也会在燃料耗尽后熄灭
let ember = {...making({material: 'cloth', element: 'earth'}), workshop: true}
ember.elementState.fuel = 0.08
for (let i = 0; i < 120; i++) tickElements(ember, 1 / 30, {})
assert.equal(ember.elementState.burning, false)
assert.ok(ember.elementState.fuel <= 0.02)

// 11. 风干与干燥多步协同，且同输入确定性
const wetA = {bp: {material: 'cloth', element: 'water'}, elementState: newElementState({material: 'cloth', element: 'water'})}
const wetB = {bp: {material: 'cloth', element: 'water'}, elementState: {...wetA.elementState}}
wetA.elementState.wetness = 0.9
wetB.elementState.wetness = 0.9
const startWet = wetA.elementState.wetness
for (let i = 0; i < 90; i++) {
  tickElements(wetA, 1 / 30, {dry: 0.8, wind: 0.8})
  tickElements(wetB, 1 / 30, {dry: 0.8, wind: 0.8})
}
assert.ok(wetA.elementState.wetness < startWet)
assert.deepEqual(wetA.elementState, wetB.elementState)
for (const k of ['wetness', 'heat', 'fuel', 'integrity']) assert.ok(inUnit(wetA.elementState[k]))

// 12. 物品多步组合：润湿 -> 火难燃 -> 风干 -> 再点火 -> 风助燃 -> 甘霖熄灭
const combo = createItem('wood', 'earth', 0)
combo.wetness = 0.5
combo.heat = 0.05
applyElement(combo, 'fire', 1)
assert.equal(combo.burning, false)
for (let i = 0; i < 30; i++) applyElement(combo, 'wind', 0.5)
assert.ok(combo.wetness < 0.2)
applyElement(combo, 'fire', 1.2)
assert.equal(combo.burning, true)
combo.heat = 0.55
const comboHeat = combo.heat
const comboFuel = combo.fuel
applyElement(combo, 'wind', 1)
assert.ok(combo.heat > comboHeat)
assert.ok(combo.fuel < comboFuel)
applyElement(combo, 'earth', 1)
assert.equal(combo.burning, false)
applyElement(combo, 'fire', 1.5)
assert.equal(combo.burning, true)
applyElement(combo, 'water', 1)
assert.equal(combo.burning, false)
for (const k of ['wetness', 'heat', 'fuel', 'integrity']) assert.ok(inUnit(combo[k]))

console.log('Element tests passed:', Object.keys(MATERIALS).length, 'materials,', ELEMENTS.length, 'elements')
