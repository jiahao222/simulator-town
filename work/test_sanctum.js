// 祭坛、祭器、研究与存档的回归测试。只测实际导出接口，不修改被测状态以外的文件。
import assert from 'node:assert/strict'
import {Tribe, sites} from './sim.js'
import {
  normalizeRite, packRite, unpackRite, inspectRite,
  summary, commandSummary, powerEffect, giftChoice, boost, remaining,
  mastery
} from './sanctum.js'
import {
  ARTS, RESOURCES, MAX_ITEMS, MAX_QUEUE, newStore, recipe, bill, checkCraft,
  orderItem, stepSmith, smithName, harvest, award, issueLoad,
  settleLoad, readQty, materialName
} from './worldItems.js'
import {createStudy} from './study.js'
import {buildSave, parseSave, replaySaveSync} from './savegame.js'

const DT = 1 / 30
const allOwnKeys = (value, out = []) => {
  if (!value || typeof value !== 'object') return out
  for (const k of Object.keys(value)) {
    out.push(k)
    allOwnKeys(value[k], out)
  }
  return out
}

// 1. 指令白名单：拒绝原型、多余字段、越界编号与非法名称，且失败不改状态。
{
  const t = new Tribe(701)
  const before = JSON.stringify({s: summary(t), h: t.sanctum.history.length, logs: t.logs.length})
  const valid = [
    {op: 'vow', key: 'auto'}, {op: 'vow', key: 'wood'}, {op: 'craft', key: 'water'},
    {op: 'invoke', key: 'wind'}, {op: 'attune', key: 'earth'},
    {op: 'cancel', id: 1}, {op: 'use', id: 1}, {op: 'sacrifice', id: 1},
    {op: 'design', name: '青石印', material: 'stone', element: 'earth'}
  ]
  for (const cmd of valid) assert.ok(normalizeRite(cmd), '有效指令应通过')

  const badProto = Object.assign(Object.create({ inherited: 1 }), {op: 'vow', key: 'wood'})
  const bads = [
    null, undefined, [], 'vow', 7, badProto,
    {op: 'vow'}, {op: 'vow', key: 'gold'}, {op: 'vow', key: 'wood', extra: 1},
    {op: 'craft', key: 'metal'}, {op: 'invoke', key: 'water', key2: 1},
    {op: 'design', name: '', material: 'stone', element: 'earth'},
    {op: 'design', name: 'a'.repeat(13), material: 'stone', element: 'earth'},
    {op: 'design', name: 'bad name', material: 'stone', element: 'earth'},
    {op: 'design', name: '石印', material: 'gold', element: 'earth'},
    {op: 'design', name: '石印', material: 'stone', element: 'light'},
    {op: 'design', name: '石印', material: 'stone'},
    {op: 'cancel', id: 0}, {op: 'cancel', id: -1}, {op: 'cancel', id: 1.5},
    {op: 'cancel', id: '1'}, {op: 'use', id: 1000001},
    {op: 'sacrifice', id: 1e6 + 1}, {op: 'sacrifice'}, {op: 'unknown', id: 1}
  ]
  for (const cmd of bads) {
    assert.equal(normalizeRite(cmd), null, '非法指令必须被拒绝: ' + JSON.stringify(cmd))
    assert.equal(packRite(cmd), null)
    const res = t.rite(cmd)
    assert.equal(res.ok, false)
    assert.equal(res.msg, '祭坛指令无效')
  }
  // 存档数据不接受明文 key 字段，choice 也必须严格两字段。
  assert.equal(unpackRite({op: 'vow', key: 'wood'}), null)
  assert.equal(unpackRite({op: 'vow', choice: 'wood', extra: 1}), null)
  assert.deepEqual(packRite({op: 'vow', key: 'wood'}), {op: 'vow', choice: 'wood'})
  assert.deepEqual(unpackRite({op: 'vow', choice: 'wood'}), {op: 'vow', key: 'wood'})
  const design = {op: 'design', name: '青石印', material: 'stone', element: 'earth'}
  assert.deepEqual(packRite(design), design)
  assert.deepEqual(unpackRite(design), design)
  // 旧器物名与权能名仍可识别，且按元素键写入存档与回放。
  assert.deepEqual(normalizeRite({op: 'craft', key: '潮生瓶'}), {op: 'craft', key: 'water'})
  assert.deepEqual(normalizeRite({op: 'craft', key: '赤炼锤'}), {op: 'craft', key: 'fire'})
  assert.deepEqual(normalizeRite({op: 'invoke', key: '天工'}), {op: 'invoke', key: 'fire'})
  assert.deepEqual(normalizeRite({op: 'attune', key: '森罗'}), {op: 'attune', key: 'wood'})
  assert.deepEqual(packRite({op: 'craft', key: '鸣风幡'}), {op: 'craft', choice: 'wind'})
  assert.deepEqual(unpackRite({op: 'craft', choice: '回春枝'}), {op: 'craft', key: 'wood'})
  assert.deepEqual(unpackRite({op: 'invoke', choice: '御风'}), {op: 'invoke', key: 'wind'})
  assert.equal(JSON.stringify({s: summary(t), h: t.sanctum.history.length, logs: t.logs.length}), before)
}

// 2. 材料账本：初始库存、采集、缴获、装车与结算来源清楚且不重复记账。
{
  const st = newStore()
  assert.deepEqual(st.bag, {stone: 5, tile: 3, bronze: 3, cloth: 3, herb: 4, core: 0})
  assert.equal(st.items.length, 1)
  assert.equal(st.items[0].id, 1)
  assert.equal(st.items[0].origin, '祖传')
  assert.equal(st.items[0].element, 'water')
  assert.equal(st.nextId, 2)
  assert.equal(materialName('stone'), '石材')
  assert.equal(RESOURCES.core[0], '灵核')
  assert.deepEqual(Object.fromEntries(Object.entries(ARTS).map(([k,a])=>[k,a.name])), {
    water: '潮汐圣杯', fire: '熔炉战锤', earth: '山岩符石', wind: '风暴战旗', wood: '白桦之枝'
  })
  assert.deepEqual(Object.fromEntries(Object.entries(ARTS).map(([k,a])=>[k,a.power])), {
    water: '潮涌', fire: '锻造', earth: '岩盾', wind: '北风', wood: '复苏'
  })

  const t = new Tribe(702)
  assert.equal(readQty(t, 'food'), t.food)
  assert.equal(readQty(t, 'wood'), t.wood)
  assert.equal(readQty(t, 'stone'), t.sanctum.bag.stone)
  const s = t.sanctum
  const p0 = s.flow.produced.stone
  harvest(t, 120, 68, 132)
  assert.equal(s.bag.cloth, 3 + 3)
  assert.equal(s.bag.herb, 4 + 4)
  assert.equal(s.bag.stone, 5 + 11)
  assert.equal(s.bag.tile, 3 + 132 / 20)
  assert.equal(s.bag.bronze, 3 + 4)
  assert.equal(s.flow.produced.stone - p0, 11)
  // 采集封顶 999，记录实际入库量。
  s.bag.cloth = 998.5
  const made = s.flow.produced.cloth
  harvest(t, 200, 0, 0)
  assert.equal(s.bag.cloth, 999)
  assert.equal(s.flow.produced.cloth - made, 0.5)

  const t2 = new Tribe(703)
  const s2 = t2.sanctum
  award(t2, 'raider'); assert.equal(s2.bag.bronze, 4); assert.equal(s2.flow.loot.bronze, 1)
  award(t2, 'wolf'); assert.equal(s2.bag.herb, 5); assert.equal(s2.flow.loot.herb, 1)
  award(t2, 'wonder'); assert.equal(s2.bag.core, 2); assert.equal(s2.flow.loot.core, 2)
  award(t2, 'other'); assert.equal(s2.bag.core, 3); assert.equal(s2.flow.loot.core, 3)

  // 装车先预留一份，归还回库，不归还则转入交付；非仓储备料走现场来源。
  const t3 = new Tribe(704), s3 = t3.sanctum
  const leg = {}
  issueLoad(t3, 'stone', leg)
  assert.equal(leg.fromStore, 1)
  assert.equal(s3.bag.stone, 4); assert.equal(s3.flow.transit.stone, 1)
  settleLoad(t3, 'stone', leg, false)
  assert.equal(s3.flow.transit.stone, 0); assert.equal(s3.flow.delivered.stone, 1)
  const leg2 = {}
  issueLoad(t3, 'stone', leg2); assert.equal(s3.bag.stone, 3)
  settleLoad(t3, 'stone', leg2, true); assert.equal(s3.bag.stone, 4)
  s3.bag.tile = 2
  const leg3 = {}
  issueLoad(t3, 'tile', leg3)
  assert.equal(leg3.fromStore, 0); assert.equal(s3.bag.tile, 2)
  settleLoad(t3, 'tile', leg3, false); assert.equal(s3.flow.onsite.tile, 1)
  const leg4 = {}
  issueLoad(t3, 'core', leg4); assert.equal(leg4.fromStore, undefined)
  settleLoad(t3, 'stone', {}, false)
}

// 3. 制器：缺料、停/续/取消、退款互斥、完成只消耗一次与队列边界。
{
  const t = new Tribe(705), s = t.sanctum
  const wRec = recipe({op: 'craft', key: 'water'})
  assert.equal(wRec.name, ARTS.water.name)
  assert.deepEqual(wRec.cost, {stone: 3, herb: 2})
  assert.equal(wRec.seconds, 6)
  assert.equal(wRec.intensity, 0.8)
  const dRec = recipe({op: 'design', name: '风帆', material: 'cloth', element: 'wind'})
  assert.deepEqual(dRec.cost, {cloth: 2, wood: 2})
  assert.equal(dRec.custom, true)
  assert.equal(bill(wRec.cost), '石料3 · 药草2')

  const job = orderItem(t, wRec)
  assert.equal(job.id, 2)
  assert.equal(s.bag.stone, 2); assert.equal(s.bag.herb, 2)
  assert.equal(checkCraft(t, wRec), '缺1石料')
  assert.equal(t.rite({op: 'craft', key: 'water'}).ok, false)
  assert.equal(s.queue.length, 1, '缺料订单不能占位或重复扣料')

  // 无工匠不动工；同一订单按时长完成一次并只记录一次材料消耗。
  assert.equal(smithName(t), '等待营建者到岗')
  assert.equal(stepSmith(t, 3, 1), null)
  s.smith = 0
  assert.equal(stepSmith(t, 2, 1), null)
  assert.equal(s.queue[0].elapsed, 2)
  assert.equal(stepSmith(t, 2, 1), null)
  assert.equal(s.queue[0].elapsed, 4)
  assert.equal(stepSmith(t, 0, 1), null)
  const item = stepSmith(t, 2, 1)
  assert.equal(item.id, 2); assert.equal(item.origin, '工坊')
  assert.equal(item.name, ARTS.water.name); assert.equal(item.intensity, 0.8)
  assert.equal(s.queue.length, 0); assert.equal(s.smith, null)
  assert.equal(s.crafted, 1)
  assert.equal(s.bag.stone, 2); assert.equal(s.bag.herb, 2)
  assert.equal(s.flow.spent.stone, 3); assert.equal(s.flow.spent.herb, 2)
  assert.equal(stepSmith(t, 99, 99), null)
  assert.equal(s.items.length, 2, '完成订单不能重复产出')
  assert.equal(s.flow.spent.stone, 3)

  // 取消只返一次；已完成的订单不能取消返料。
  const r1 = t.rite({op: 'cancel', id: 2})
  assert.equal(r1.ok, false)
  assert.equal(r1.msg, '订单已结束')
  assert.equal(t.rite({op: 'cancel', id: 1}).ok, false)
  s.bag.stone = 5; s.bag.herb = 4
  const job2 = orderItem(t, wRec)
  s.smith = 0
  const cancel1 = t.rite({op: 'cancel', id: job2.id})
  assert.equal(cancel1.ok, true)
  assert.equal(s.bag.stone, 5); assert.equal(s.bag.herb, 4)
  assert.equal(s.queue.length, 0); assert.equal(s.smith, null)
  const cancel2 = t.rite({op: 'cancel', id: job2.id})
  assert.equal(cancel2.ok, false)
  assert.equal(s.bag.stone, 5); assert.equal(s.bag.herb, 4, '重复取消不得再次返料')

  // 木材成本从村庄木材扣除，退款也只返一次；flow.spent 不重复记粮木。
  const windJob = orderItem(t, recipe({op: 'craft', key: 'wind'}))
  const woodAfterOrder = t.wood
  assert.equal(t.wood, 24)
  s.smith = 0
  const windItem = stepSmith(t, 5, 1)
  assert.equal(windItem.element, 'wind')
  assert.equal(t.wood, woodAfterOrder)
  assert.equal(s.flow.spent.cloth, 2)
  assert.equal(s.flow.spent.wood, undefined)
  assert.equal(t.rite({op: 'cancel', id: windJob.id}).ok, false)
  assert.equal(t.wood, 24)
  const wind2 = orderItem(t, recipe({op: 'craft', key: 'wind'}))
  assert.equal(t.rite({op: 'cancel', id: wind2.id}).ok, true)
  assert.equal(t.wood, 24)

  // 工坊排队与器库总量上限。
  const q = new Tribe(706), qs = q.sanctum
  qs.bag.stone = 30; qs.bag.herb = 30
  for (let i = 0; i < MAX_QUEUE; i++) orderItem(q, wRec)
  assert.equal(qs.queue.length, MAX_QUEUE)
  assert.equal(checkCraft(q, wRec), '工坊排满')
  const full = new Tribe(707), fs = full.sanctum
  fs.items = Array.from({length: MAX_ITEMS}, (_, i) => ({...fs.items[0], id: 100 + i}))
  assert.equal(checkCraft(full, wRec), '器库已满')
}

// 4. Tribe 实际 tick：制造被指引离开即停工，回到工坊继续，取消返还且不产出。
{
  const setup = seed => {
    const t = new Tribe(seed)
    for (const p of t.people) {
      p.job = 4; p.until = 0; p.carry = false; p.buildId = 0; p.nextTrip = Infinity
      p.x = 0; p.y = 0; p.station = null; p.slotKey = null
    }
    const p = t.people[0]
    p.job = 2; p.until = 0; p.skills[2] = 100; p.station = [...sites[2]]
    const dest = t.dest(p)
    p.x = dest[0]; p.y = dest[1]
    return {t, p}
  }
  const {t, p} = setup(708)
  const rec = recipe({op: 'craft', key: 'water'})
  assert.equal(t.rite({op: 'craft', key: 'water'}).ok, true)
  for (let i = 0; i < 10 && !(t.sanctum.queue[0].elapsed > 0); i++) t.tick(DT)
  assert.equal(t.sanctum.smith, p.i)
  const pausedAt = t.sanctum.queue[0].elapsed
  assert.ok(pausedAt > 0)
  // 指引去采粮：离开工坊，订单保留但不再增长。
  t.direct(new Set([p.i]), 0)
  t.tick(DT)
  assert.equal(t.sanctum.smith, null)
  for (let i = 0; i < 4; i++) t.tick(DT)
  assert.equal(t.sanctum.queue.length, 1)
  assert.equal(t.sanctum.queue[0].elapsed, pausedAt, '停工期间不能偷偷累计工时')
  assert.ok(smithName(t).startsWith('等待营建者到岗'))
  // 指回工坊并放到岗位，继续累计直到完成。
  t.direct(new Set([p.i]), 2)
  const d = t.dest(p); p.x = d[0]; p.y = d[1]; p.nextTrip = Infinity
  let guard = 0
  while (t.sanctum.queue.length && guard++ < 1000) t.tick(DT)
  assert.ok(guard < 1000)
  assert.equal(t.sanctum.crafted, 1)
  assert.equal(t.sanctum.items.length, 2)
  assert.equal(t.sanctum.queue.length, 0)
  assert.equal(t.sanctum.smith, null)
  assert.equal(t.sanctum.items[1].name, rec.name)

  const b = setup(709)
  const design = {op: 'design', name: '青石印', material: 'stone', element: 'earth'}
  assert.equal(b.t.rite(design).ok, true)
  for (let i = 0; i < 10 && !(b.t.sanctum.queue[0]?.elapsed > 0); i++) b.t.tick(DT)
  assert.ok(b.t.sanctum.queue[0].elapsed > 0)
  const jobId = b.t.sanctum.queue[0].id
  assert.equal(b.t.rite({op: 'cancel', id: jobId}).ok, true)
  assert.deepEqual(b.t.sanctum.bag, {stone: 5, tile: 3, bronze: 3, cloth: 3, herb: 4, core: 0})
  assert.equal(b.t.sanctum.queue.length, 0)
  assert.equal(b.t.sanctum.smith, null)
  assert.equal(b.t.sanctum.items.length, 1)
  assert.equal(b.t.rite({op: 'cancel', id: jobId}).ok, false)
  assert.equal(b.t.sanctum.bag.stone, 5)
}

// 5. 灵核强化边界、灵核来源与重复献祭/赐用无收益。
{
  const t = new Tribe(710), s = t.sanctum
  assert.equal(t.rite({op: 'invoke', key: 'water'}).msg, '未解锁')
  assert.equal(t.rite({op: 'attune', key: 'water'}).msg, '先献器解锁')
  assert.equal(t.power, 12)
  const cap0 = t.cap
  const sac = t.rite({op: 'sacrifice', id: 1})
  assert.equal(sac.ok, true)
  assert.equal(s.levels.water, 1)
  assert.equal(t.cap, cap0 + 2)
  assert.equal(t.power, 17)
  assert.equal(s.items.length, 0)
  assert.equal(s.sacrificed, 1)
  assert.equal(t.rite({op: 'sacrifice', id: 1}).ok, false)
  assert.equal(s.sacrificed, 1)
  assert.equal(t.rite({op: 'attune', key: 'water'}).msg, '缺灵核')
  award(t, 'wonder')
  assert.equal(s.bag.core, 2)
  // 神力接近上限时强化只补到新上限，并记录实际获得值。
  t.power = t.cap
  const up1 = t.rite({op: 'attune', key: 'water'})
  assert.equal(up1.ok, true)
  assert.equal(s.levels.water, 2)
  assert.equal(s.bag.core, 1)
  assert.equal(s.flow.spent.core, 1)
  assert.equal(s.attuned, 1)
  assert.equal(t.cap, cap0 + 4)
  assert.equal(t.power, t.cap)
  assert.equal(s.history.at(-1).gained, 2)
  t.power = t.cap
  const up2 = t.rite({op: 'attune', key: 'water'})
  assert.equal(up2.ok, true)
  assert.equal(s.levels.water, 3)
  assert.equal(s.bag.core, 0)
  assert.equal(s.attuned, 2)
  assert.equal(t.cap, cap0 + 6)
  assert.equal(t.power, t.cap)
  assert.equal(s.history.at(-1).gained, 2)
  const capBefore = t.cap, powerBefore = t.power
  const maxed = t.rite({op: 'attune', key: 'water'})
  assert.equal(maxed.ok, false)
  assert.equal(maxed.msg, '已满阶')
  assert.equal(t.cap, capBefore); assert.equal(t.power, powerBefore)
  assert.equal(s.attuned, 2); assert.equal(s.bag.core, 0)
  // 满阶后仍不能借献祭继续加阶或加神力上限。
  const extra = orderItem(t, recipe({op: 'craft', key: 'water'}))
  s.smith = 0
  assert.ok(stepSmith(t, 6, 1))
  const maxItem = s.items.at(-1)
  const beforeReject = JSON.stringify({cap: t.cap, power: t.power, lv: s.levels, n: s.sacrificed, items: s.items.length})
  const fullSac = t.rite({op: 'sacrifice', id: maxItem.id})
  assert.equal(fullSac.ok, false)
  assert.equal(fullSac.msg, '已满阶')
  assert.equal(JSON.stringify({cap: t.cap, power: t.power, lv: s.levels, n: s.sacrificed, items: s.items.length}), beforeReject)
  assert.equal(extra.id, maxItem.id)
}

// 6. 五种权能的实际效果、物品强度、冷却、生效中与神力不足。
{
  const mk = (seed, element, level = 1) => {
    const t = new Tribe(seed)
    t.sanctum.levels[element] = level
    t.power = 24; t.cap = 24; t.time = 10
    return t
  }
  // 水：补粮并按水元素浇灭建筑火情。
  {
    const t = mk(711, 'water'), s = t.sanctum
    t.food = 100
    t.projects = [{elementState: {material: 'wood', element: 'wood', wetness: .2, heat: .8, fuel: .8, integrity: 1, burning: true}}]
    const info = inspectRite(t, {op: 'invoke', key: 'water'})
    assert.equal(info.ok, true)
    assert.equal(info.desc, '补粮 24，浇熄建筑火情')
    assert.equal(t.rite({op: 'invoke', key: 'water'}).ok, true)
    assert.equal(t.food, 124)
    assert.equal(t.projects[0].elementState.burning, false)
    assert.equal(t.power, 20); assert.equal(s.spent, 4)
    assert.equal(s.calls.water, 1); assert.equal(s.ready.water, 22)
    assert.equal(remaining(t, 'water'), 0)
    assert.deepEqual(s.pulse, {kind: 'invoke', element: 'water', serial: s.serial, at: 10})
    // 冷却期间即使有神力也不可再施放；冷却结束可再次施放。
    t.power = 10
    const cd = t.rite({op: 'invoke', key: 'water'})
    assert.equal(cd.ok, false); assert.equal(cd.msg, '冷却 12 秒')
    t.time = 22
    assert.equal(t.rite({op: 'invoke', key: 'water'}).ok, true)
    assert.equal(s.calls.water, 2); assert.equal(t.power, 6)
  }
  // 木：恢复林木，超过 60% 时解除限伐。
  {
    const t = mk(712, 'wood'), s = t.sanctum
    t.forest = 50; t.protect = true
    assert.equal(t.rite({op: 'invoke', key: 'wood'}).ok, true)
    assert.equal(t.forest, 75); assert.equal(t.protect, false)
    assert.equal(t.power, 20); assert.equal(s.ready.wood, 25)
    assert.equal(s.calls.wood, 1)
    t.forest = 99; t.time = 25
    const near = t.rite({op: 'invoke', key: 'wood'})
    assert.equal(near.ok, true); assert.equal(t.forest, 100)
    t.time = 50
    assert.equal(t.rite({op: 'invoke', key: 'wood'}).msg, '森林已满')
  }
  // 土：修城防并给出减伤状态。
  {
    const t = mk(713, 'earth'), s = t.sanctum
    t.war.integrity = 50
    assert.equal(t.rite({op: 'invoke', key: 'earth'}).ok, true)
    assert.equal(t.war.integrity, 64)
    assert.equal(s.until.earth, 26); assert.equal(s.strength.earth, 0.42)
    assert.equal(remaining(t, 'earth'), 16)
    assert.equal(boost(t, 'earth'), 0.42); assert.equal(mastery(t), 1)
    assert.equal(t.power, 18); assert.equal(s.ready.earth, 36)
    assert.equal(t.rite({op: 'invoke', key: 'earth'}).msg, '生效中 16 秒')
  }
  // 火：营建与制器提速状态。
  {
    const t = mk(714, 'fire'), s = t.sanctum
    assert.equal(t.rite({op: 'invoke', key: 'fire'}).ok, true)
    assert.equal(s.until.fire, 22); assert.equal(s.strength.fire, 0.45)
    assert.equal(remaining(t, 'fire'), 12); assert.equal(boost(t, 'fire'), 0.45)
    assert.equal(t.power, 17); assert.equal(s.ready.fire, 33)
    assert.equal(t.rite({op: 'invoke', key: 'fire'}).msg, '生效中 12 秒')
    t.time = 23 // 状态已过但冷却未结束
    assert.equal(t.rite({op: 'invoke', key: 'fire'}).msg, '冷却 10 秒')
  }
  // 风：行走与搬运提速状态。
  {
    const t = mk(715, 'wind'), s = t.sanctum
    assert.equal(t.rite({op: 'invoke', key: 'wind'}).ok, true)
    assert.equal(s.until.wind, 22); assert.equal(s.strength.wind, 0.35)
    assert.equal(remaining(t, 'wind'), 12); assert.equal(boost(t, 'wind'), 0.35)
    assert.equal(t.power, 19); assert.equal(s.ready.wind, 30)
    assert.equal(s.calls.wind, 1)
  }
  // 神力不足不扣费、不进入冷却、不记录施放。
  {
    const t = mk(716, 'water'), s = t.sanctum
    t.power = 3
    const res = t.rite({op: 'invoke', key: 'water'})
    assert.equal(res.ok, false); assert.equal(res.msg, '神力不足')
    assert.equal(t.power, 3); assert.equal(s.calls.water, 0); assert.equal(s.ready.water, 0)
    t.food = 9999
    t.power = 24; t.time = 100
    assert.equal(t.rite({op: 'invoke', key: 'water'}).msg, '粮仓已满')
  }
  // 赐用按器物强度结算，不耗神力、不需要权能已解锁，但会消耗器物且生效中不可叠加。
  {
    const t = new Tribe(717), s = t.sanctum
    const d = t.rite({op: 'design', name: '土印', material: 'stone', element: 'earth'})
    assert.equal(d.ok, true)
    s.smith = 0
    const made = stepSmith(t, 6, 1)
    assert.equal(made.intensity, 0.8)
    assert.equal(made.element, 'earth')
    const lvBefore = s.levels.earth
    t.war.integrity = 50
    t.time = 20; t.power = 4
    const used = t.rite({op: 'use', id: made.id})
    assert.equal(used.ok, true)
    assert.equal(t.war.integrity, 50 + 11)
    assert.equal(s.strength.earth, 0.34); assert.equal(s.until.earth, 30)
    assert.equal(t.power, 4, '赐用不扣神力')
    assert.equal(s.levels.earth, lvBefore)
    assert.equal(s.used, 1)
    assert.equal(s.items.some(i => i.id === made.id), false)
    assert.equal(t.rite({op: 'use', id: made.id}).msg, '器物已不在库中')
  }
  // powerEffect 与 inspectRite 描述一致，三阶上限数值固定。
  assert.equal(powerEffect('water', 3).value, 24 + 2 * 14)
  assert.equal(powerEffect('wood', 3).value, 25 + 2 * 15)
  assert.deepEqual(powerEffect('fire', 3), {value: 0.75, duration: 16, desc: '营建与制器提速 75% · 16 秒'})
  assert.deepEqual(powerEffect('wind', 3), {value: 0.65, duration: 16, desc: '行走与搬运提速 65% · 16 秒'})
  assert.equal(powerEffect('earth', 3).repair, 14 + 2 * 6)
}

// 7. 定向献礼：誓愿确定祭品，祭礼备好后只生成一次，重复指引/应答无额外收益。
{
  const t = new Tribe(718), s = t.sanctum
  assert.equal(t.rite({op: 'vow', key: 'wood'}).ok, true)
  assert.equal(s.vow, 'wood')
  const hist = s.history.length
  const again = t.rite({op: 'vow', key: 'wood'})
  assert.equal(again.ok, false); assert.equal(again.msg, '已选择')
  assert.equal(s.history.length, hist)
  assert.equal(giftChoice(t, [100, 1, 1]), 1)
  s.vow = 'auto'
  assert.equal(giftChoice(t, [10, 30, 20]), 1)
  s.vow = 'craft'
  assert.equal(giftChoice(t, [100, 100, 1]), 2)
  assert.equal(t.rite({op: 'vow', key: 'grain'}).ok, true)
  assert.equal(s.vow, 'grain')
  assert.equal(giftChoice(t, [1, 100, 100]), 0)
  assert.equal(t.rite({op: 'vow', key: 'wood'}).ok, true)

  s.vow = 'wood'
  t.ritual = t.need; t.food = 100; t.wood = 20
  const beforePeople = t.count
  t.tick(0) // 生成待领祭品，不走时间
  assert.ok(t.pending)
  assert.equal(t.pending.kind, 1)
  assert.equal(t.pending.food, t.cost)
  assert.equal(t.pending.wood, 4)
  assert.equal(t.pending.inc, 4 + t.level)
  assert.equal(t.food, 100 - t.cost); assert.equal(t.wood, 16)
  assert.equal(t.ritual, 0)
  const pendingSnapshot = JSON.stringify(t.pending)
  // 待领期间拒绝新的第 3 类指引，但不影响其它分工。
  const p = t.people[0], jobBefore = p.job, untilBefore = p.until
  t.direct(new Set([p.i]), 3)
  assert.equal(p.job, jobBefore); assert.equal(p.until, untilBefore)
  t.direct(new Set([p.i]), 4, [-.2, .2])
  assert.equal(p.job, 4)
  // 再次完成仪式也不会生成第二份祭品或重复扣粮木。
  t.ritual = t.need
  t.tick(0)
  assert.equal(JSON.stringify(t.pending), pendingSnapshot)
  assert.equal(t.food, 100 - t.cost); assert.equal(t.wood, 16)
  assert.equal(t.snapshot().offeringWaiting, true)
  assert.equal(t.snapshot().ritualPercent, 100)
  // 只应答一次；第二次调用完全无收益。
  const acc = t.accepted, cap = t.cap, power = t.power, relic = t.relic[1]
  t.answer(true)
  assert.equal(t.pending, null)
  assert.equal(t.accepted, acc + 1)
  assert.equal(t.relic[1], relic + 1)
  assert.equal(t.cap, cap + 4 + t.level)
  assert.ok(t.power >= power)
  const afterYes = JSON.stringify({a: t.accepted, cap: t.cap, power: t.power, relic: t.relic, food: t.food, wood: t.wood, people: t.count})
  t.answer(true)
  assert.equal(JSON.stringify({a: t.accepted, cap: t.cap, power: t.power, relic: t.relic, food: t.food, wood: t.wood, people: t.count}), afterYes)
  // 拒绝也只返还一次。
  t.ritual = t.need; t.food = 100; t.wood = 20
  t.tick(0)
  const g = t.pending
  const foodBefore = t.food, woodBefore = t.wood
  t.answer(false)
  assert.equal(t.returned, g.kind)
  assert.equal(t.food, foodBefore + g.food)
  assert.equal(t.wood, woodBefore + g.wood)
  assert.equal(t.pending, null)
  const afterNo = JSON.stringify({food: t.food, wood: t.wood, people: t.count, returned: t.returned})
  t.answer(false)
  assert.equal(JSON.stringify({food: t.food, wood: t.wood, people: t.count, returned: t.returned}), afterNo)
  assert.ok(t.count >= beforePeople)
}

// 8. snapshot 与指令摘要反映真实祭坛状态且不产生副作用。
{
  const t = new Tribe(719)
  t.rite({op: 'vow', key: 'wood'})
  t.rite({op: 'craft', key: 'water'})
  const snap1 = t.snapshot()
  const snap2 = t.snapshot()
  assert.deepEqual(snap1, snap2)
  assert.deepEqual(snap1.sanctum, summary(t))
  assert.equal(snap1.sanctum.vow, 'wood')
  assert.equal(snap1.sanctum.orders, 1)
  assert.equal(snap1.sanctum.items, 1)
  assert.equal(snap1.sanctum.bag.stone, 2)
  assert.equal(snap1.relics.length, 3)
  assert.deepEqual(snap1.unlockedPowers, ['甘霖'])
  assert.equal(snap1.offeringWaiting, false)
  assert.equal(snap1.ritualPercent, 0)
  assert.doesNotThrow(() => JSON.stringify(snap1))
  const cmd = commandSummary(t)
  assert.ok(cmd.includes('潮汐圣杯') && cmd.includes('长明木') && cmd.includes('石料') && cmd.includes('灵核'))
}

// 9. study.record(t,'rite',...) 的记录、JSON 导出回放及存档重演。
{
  const t = new Tribe(720), study = createStudy(t.seed)
  const doRite = cmd => {
    const res = t.rite(cmd)
    assert.equal(res.ok, true, '测试指令应成功: ' + JSON.stringify(cmd) + ' ' + res.msg)
    study.record(t, 'rite', cmd)
    return res
  }
  doRite({op: 'vow', key: 'wood'})
  const craftWaterId = t.sanctum.nextId
  const craftWater = doRite({op: 'craft', key: 'water'})
  assert.equal(craftWater.cmd.op, 'craft')
  doRite({op: 'design', name: '流云幡', material: 'cloth', element: 'wind'})
  // 真实指派一名工人到工坊，完成第一单并让第二单（设计）处于制造中。
  t.direct(new Set([0]), 2)
  study.record(t, 'order', {ids: [0], job: 2, spot: null})
  let guard = 0
  while (t.sanctum.crafted < 1 && guard++ < 2000) { t.tick(DT); study.step(t) }
  assert.equal(t.sanctum.crafted, 1)
  assert.equal(t.sanctum.queue.length, 1)
  const designId = t.sanctum.queue[0].id
  guard = 0
  while (!(t.sanctum.queue[0]?.elapsed > 0.2) && guard++ < 500) { t.tick(DT); study.step(t) }
  assert.ok(t.sanctum.queue[0].elapsed > 0.2 && t.sanctum.queue[0].elapsed < 5)
  assert.equal(t.sanctum.queue[0].custom, true)
  const waterItem = t.sanctum.items.find(i => i.id === craftWaterId)
  assert.ok(waterItem)
  // 使用成品、献祭祖传器物、解锁后施放，均写入 rite 事件。
  doRite({op: 'use', id: waterItem.id})
  doRite({op: 'sacrifice', id: 1})
  assert.equal(t.sanctum.levels.water, 1)
  doRite({op: 'invoke', key: 'water'})
  assert.equal(t.sanctum.calls.water, 1)
  assert.equal(t.sanctum.vow, 'wood')

  // 研究 JSON：无 key 字段，含设计/选择/祭器/在制订单状态。
  const json = study.downloadJSON(t)
  assert.equal(json.includes('"key"'), false, '研究记录不应写入 key 字段')
  const parsedJson = JSON.parse(json)
  assert.equal(parsedJson.metadata.format, 'TideStudy/2')
  assert.equal(parsedJson.final.treatment.sanctum.orders, 1)
  assert.equal(parsedJson.final.treatment.sanctum.levels.water, 1)
  assert.ok(parsedJson.events.some(e => e.type === 'rite' && e.data.op === 'design' && e.data.name === '流云幡'))
  assert.ok(parsedJson.events.some(e => e.type === 'rite' && e.data.op === 'vow' && e.data.choice === 'wood'))
  assert.ok(parsedJson.events.some(e => e.type === 'rite' && e.data.op === 'sacrifice' && e.data.id === 1))
  for (const ev of parsedJson.events) assert.equal(allOwnKeys(ev.data).includes('key'), false)
  // 按 JSON 中的 step/sequence 用实代码重演到当前状态。
  const jr = new Tribe(parsedJson.metadata.seed)
  for (let n = 0; n <= parsedJson.metadata.steps; n++) {
    for (const ev of parsedJson.events.filter(e => e.step === n).sort((a, b) => a.sequence - b.sequence)) {
      if (ev.type === 'order') jr.direct(new Set(ev.data.ids), ev.data.job, ev.data.spot)
      else if (ev.type === 'rite') assert.equal(jr.rite(unpackRite(ev.data)).ok, true)
      else assert.fail('本测试不应出现其它事件: ' + ev.type)
    }
    if (n < parsedJson.metadata.steps) jr.tick(DT)
  }
  assert.deepEqual(jr.snapshot(), t.snapshot())
  assert.equal(jr.time, t.time)
  assert.equal(JSON.stringify(jr.sanctum.queue), JSON.stringify(t.sanctum.queue))

  // study.replay 使用同一份事件与步数校验整份状态。
  const rep = study.replay(t)
  assert.deepEqual(rep, {ok: true, day: t.day, steps: study.steps})
  assert.ok((await study.replayAsync(t)).ok)

  // 存档：序列化设计、选择、祭器与制造中订单，重演后逐项一致。
  const built = buildSave(t, study)
  assert.equal(built.ok, true, built.message)
  const parsed = parseSave(built.json)
  assert.equal(parsed.ok, true, parsed.message)
  const evTypes = parsed.save.events.map(e => e.type)
  assert.ok(evTypes.includes('order') && evTypes.includes('rite'))
  const savedRites = parsed.save.events.filter(e => e.type === 'rite').map(e => unpackRite(e.data))
  assert.ok(savedRites.some(c => c.op === 'design' && c.name === '流云幡'))
  assert.ok(savedRites.some(c => c.op === 'vow' && c.key === 'wood'))
  assert.ok(savedRites.some(c => c.op === 'use'))
  assert.ok(savedRites.some(c => c.op === 'sacrifice'))
  const replay = replaySaveSync(parsed.save)
  assert.equal(replay.ok, true, replay.message)
  assert.deepEqual(replay.t.snapshot(), t.snapshot())
  assert.deepEqual(replay.t.sanctum.queue, t.sanctum.queue)
  assert.deepEqual(replay.t.sanctum.items, t.sanctum.items)
  assert.deepEqual(replay.t.sanctum.flow, t.sanctum.flow)
  assert.equal(replay.t.sanctum.vow, 'wood')
  assert.equal(replay.t.sanctum.queue.length, 1)
  assert.equal(replay.t.sanctum.queue[0].id, designId)
  assert.ok(replay.t.sanctum.queue[0].elapsed > 0.2)
  assert.equal(replay.t.sanctum.levels.water, 1)
  assert.equal(replay.t.sanctum.calls.water, 1)
  assert.equal(replay.t.power, t.power)

  // 不信任存档：篡改校验、敏感字段、原型污染与非法祭坛参数都被拒绝。
  const raw = JSON.parse(built.json)
  const tampered = JSON.stringify({...raw, day: raw.day + 1})
  assert.equal(parseSave(tampered).ok, false)
  assert.equal(parseSave(JSON.stringify({...raw, secret: 'x'})).ok, false)
  assert.equal(parseSave(JSON.stringify({...raw, hacked: {__proto__: {x: 1}}})).ok, false)
  const badEvent = JSON.parse(built.json)
  const riteIdx = badEvent.events.findIndex(e => e.type === 'rite')
  badEvent.events[riteIdx].data = {...badEvent.events[riteIdx].data, key: 'wood'}
  assert.equal(parseSave(JSON.stringify(badEvent)).ok, false)
  const badDesign = JSON.parse(built.json)
  const designEv = badDesign.events.find(e => e.type === 'rite' && e.data.op === 'design')
  designEv.data = {...designEv.data, extra: true}
  assert.equal(parseSave(JSON.stringify(badDesign)).ok, false)
  const protoText = built.json.replace('{"format"', '{"__proto__":{"x":1},"format"')
  assert.equal(parseSave(protoText).ok, false)
}

console.log('PASS sanctum regression: 9 groups')
