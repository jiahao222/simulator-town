// 北欧聚落自主迁徙。所有判断只依赖模拟日与稳定索引，不触碰 t.r 随机序列。
// 仅在家族传承新制开启时生效，关闭时三个接口均保持原行为。
import { nearKin } from './lineage.js'
const on = t => !!(t && t.family && t.family.lineage === true)
const dayOf = t => Number.isFinite(Number(t?.day)) ? Number(t.day) : 1
const timeOf = t => Number.isFinite(Number(t?.time)) ? Number(t.time) : (dayOf(t) - 1) * 6
const int = (v, d = 0) => Number.isFinite(Number(v)) ? Math.floor(Number(v)) : d

function hash(t, salt = 0) {
  let h = (Number(t?.seed) || 763) >>> 0
  h ^= Math.imul(Math.floor(dayOf(t)), 374761393)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= Math.imul((salt | 0), 2654435761)
  return (h ^ (h >>> 16)) >>> 0
}

function nameOf(t, p) {
  if (typeof p?.life?.name === 'string' && p.life.name) return p.life.name
  if (typeof p?.name === 'string' && p.name) return p.name
  if (Number.isInteger(p?.i) && typeof t?.nameOf === 'function') {
    try { return t.nameOf(p.i) } catch (e) {}
  }
  return '无名'
}

function pushJourney(f, entry) {
  if (!Array.isArray(f.journeys)) f.journeys = []
  f.journeys.unshift(entry)
  if (f.journeys.length > 24) f.journeys.length = 24
}

function lastJourneyDay(f, kind) {
  let last = null
  for (const j of Array.isArray(f?.journeys) ? f.journeys : []) {
    if (!j || j.kind !== kind) continue
    const d = Number(j.day)
    if (!Number.isFinite(d)) continue
    if (last === null || d > last) last = d
  }
  return last
}

function lastArchiveDay(f, reason) {
  let last = null
  for (const e of Array.isArray(f?.archive) ? f.archive : []) {
    if (!e || e.reason !== reason) continue
    const d = Number(e.day)
    if (!Number.isFinite(d)) continue
    if (last === null || d > last) last = d
  }
  return last
}

function liveEnemy(t, kinds) {
  const units = Array.isArray(t?.war?.units) ? t.war.units : []
  return units.some(u => u && !u.dead && !u.retreat && kinds.includes(u.kind))
}

function hasFertile(t) {
  const people = Array.isArray(t?.people) ? t.people : []
  for (const p of people) {
    const l = p?.life
    if (!l || l.sex !== 'f' || l.due > 0) continue
    if (!Number.isFinite(l.age) || l.age < 18 || l.age > 40) continue
    const pi = l.partner
    if (!Number.isInteger(pi) || pi < 0) continue
    const q = people[pi]?.life
    if (!q || q.sex !== 'm' || q.partner !== p.i) continue
    if (!Number.isFinite(q.age) || q.age < 18 || q.age > 55) continue
    return true
  }
  return false
}

function noteArrival(t, f, text) {
  if (Array.isArray(f.history)) {
    f.history.unshift(text)
    if (f.history.length > 60) f.history.length = 60
  }
  if (typeof t.log === 'function') t.log(text)
}

export function recordArrivals(t, adults, origin) {
  if (!on(t)) return
  const list = (Array.isArray(adults) ? adults : []).filter(Boolean)
  if (!list.length) return
  const f = t.family
  f.arrivals = int(f.arrivals) + list.length
  const day = dayOf(t)
  const raw = typeof origin === 'string' && origin.trim() ? origin.trim() : ''
  const first = list.find(p => p.life) || list[0]
  const src = raw || (typeof first?.life?.origin === 'string' && first.life.origin.trim()) || '山口'
  const divine = /神|召|谕/.test(src)
  const place = src
  let reason = '听闻此地安稳'
  if (divine) reason = '神迹感召'
  else if (/扩张|新居|街区|扩建/.test(src)) reason = '新居落成'
  else if (/先民/.test(src)) reason = '先民落脚'
  else if (/邻|亲|族/.test(src)) reason = '投靠亲族'
  else if (/丰|谷|粮/.test(src)) reason = '追寻丰年'
  else if (day <= 8) reason = '寻处安身'
  else if ((hash(t, list.length) % 3) === 0) reason = '结伴迁来'
  const names = list.map(p => nameOf(t, p))
  pushJourney(f, { day, kind: '迁入', place, reason, count: list.length, names })
  const prev = f.journeys.length > 1 ? f.journeys[1] : null
  const firstEver = f.arrivals === list.length
  const notable = !prev || firstEver || (day !== prev.day && (list.length >= 4 || day - prev.day >= 8))
  if (notable) {
    const who = names.slice(0, 3).join('、') + (names.length > 3 ? '等' : '')
    noteArrival(t, f, '第' + day + '日 ' + who + '共' + list.length + '人' + (divine ? '应神谕迁入' : '自' + place + '迁入') + ' · ' + reason + '。')
  }
}

export function migrationLimit(t, n) {
  if (!on(t)) return n
  const day = dayOf(t)
  const f = t.family
  const todayOut = Math.max(
    lastJourneyDay(f, '迁出') ?? -Infinity,
    lastArchiveDay(f, '迁出') ?? -Infinity
  )
  if (todayOut === day) return 0
  if (day <= 150) return n
  const orig = Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : 0
  if (orig <= 0) return 0
  const people = Array.isArray(t.people) ? t.people : []
  const children = Array.isArray(f.children) ? f.children : []
  const adults = people.length
  const due = people.reduce((a, p) => a + (p?.life?.due > 0 ? 1 : 0), 0)
  const pop = adults + children.length
  const s = t.society
  const housing = Number.isFinite(Number(s?.housing)) ? Number(s.housing)
    : Number.isFinite(Number(t.cap)) ? Number(t.cap) : 0
  if (housing <= 0) return 0
  const reserve = hasFertile(t) ? (pop >= 18 ? 2 : 1) : 0
  const free = housing - adults - children.length - due
  const usable = free - reserve
  if (usable <= 0) return 0
  const trust = Number.isFinite(Number(s?.trust)) ? Number(s.trust) : 60
  const mouths = adults + children.length * 0.32
  const food = Number.isFinite(Number(t.food)) ? Number(t.food) : 0
  const hungry = !!t.shortage || Number(s?.hungry) > 0.4 || food < Math.max(1, mouths) * 0.72
  if (trust < 45 || hungry) return 0
  if (liveEnemy(t, ['raider', 'boss'])) return 0
  const lastOut = lastJourneyDay(f, '迁出')
  if (lastOut !== null && day - lastOut < 12) return 0
  const lastDeath = lastArchiveDay(f, '老逝')
  if (lastDeath !== null && day - lastDeath <= 1 && free < Math.max(10, housing * 0.08)) return 0
  const lastIn = lastJourneyDay(f, '迁入')
  const inflowGap = pop >= 40 ? 6 : 3
  if (lastIn !== null && day - lastIn < inflowGap) return 0
  let cap = orig
  if (pop >= 30) cap = Math.min(cap, 1)
  else if (pop >= 18) cap = Math.min(cap, 2)
  else cap = Math.min(cap, 3)
  let out = Math.min(orig, cap, usable)
  if (pop < 18 && out <= 0 && usable >= 1) out = Math.min(orig, 1)
  return Math.max(0, Math.floor(out))
}

function dyingHas(dying, p) {
  if (!dying) return false
  if (typeof dying.has === 'function') return dying.has(p)
  if (Array.isArray(dying)) return dying.includes(p)
  return false
}

export function chooseEmigrants(t, dying) {
  const empty = { members: [], place: '' }
  if (!on(t)) return empty
  const f = t.family
  const people = Array.isArray(t.people) ? t.people : []
  let dyingCount = 0
  if (dying && typeof dying.size === 'number') dyingCount = dying.size
  else if (Array.isArray(dying)) dyingCount = dying.length
  const maxLeave = people.length - dyingCount - 8
  if (maxLeave < 1) return empty
  const day = dayOf(t)
  const time = timeOf(t)
  const s = t.society
  const children = Array.isArray(f.children) ? f.children : []
  const dueCount = people.reduce((a, p) => a + (p?.life?.due > 0 ? 1 : 0), 0)
  const pop = people.length + children.length
  const mouths = people.length + children.length * 0.32
  const food = Number.isFinite(Number(t.food)) ? Number(t.food) : 0
  const trust = Number.isFinite(Number(s?.trust)) ? Number(s.trust) : 60
  const housing = Number.isFinite(Number(s?.housing)) ? Number(s.housing)
    : Number.isFinite(Number(t.cap)) ? Number(t.cap) : 0
  const occupancy = people.length + children.length + dueCount
  const raid = liveEnemy(t, ['raider'])
  const boss = liveEnemy(t, ['boss'])
  const warNow = raid || boss
  const integrity = Number.isFinite(Number(t.war?.integrity)) ? Number(t.war.integrity) : 100
  const severeHunger = food < Math.max(1, mouths) * 0.28
  const severeRaid = warNow && (integrity <= 55 || Number(t.war?.breachUntil) > time)
  const severeTrust = trust <= 20
  let cause = ''
  if (day <= 150) {
    if (severeHunger) cause = 'food'
    else if (severeRaid && trust < 22) cause = 'war'
    else if (severeTrust) cause = 'trust'
    else return empty
  } else {
    if (severeHunger) cause = 'food'
    else if (severeRaid && trust < 50) cause = 'war'
    else if (trust < 30) cause = 'trust'
    else if (housing > 0 && pop >= 28 && occupancy >= housing - 1 && food >= mouths * 0.8) cause = 'settle'
    else return empty
  }
  const lastOut = Math.max(
    lastJourneyDay(f, '迁出') ?? -Infinity,
    lastArchiveDay(f, '迁出') ?? -Infinity
  )
  const cooldown = cause === 'settle'
    ? 32 + (hash(t, people.length) % 33)
    : 8 + (hash(t, people.length + 17) % 9)
  if (lastOut > -Infinity && day - lastOut < cooldown) return empty

  const dyingLives = []
  if (dying && typeof dying[Symbol.iterator] === 'function') {
    for (const p of dying) if (p?.life) dyingLives.push(p.life)
  }
  const isAncestor = (a, b) => {
    if (!a || !b || a.id === null || a.id === undefined) return false
    return Array.isArray(b.kinIds) && b.kinIds.includes(a.id)
  }
  const closeKin = (a, b) => {
    if (!a || !b) return false
    return nearKin(a, b)
  }
  const free = p => {
    const l = p?.life
    if (!l) return false
    if (!Number.isFinite(l.age) || l.age < 18 || l.age > 45) return false
    const pt = l.partner
    if (pt !== null && pt !== undefined && pt !== -1) return false
    if (l.due > 0) return false
    if (dyingHas(dying, p)) return false
    if (children.some(c => Array.isArray(c.parents) &&
      (c.parents[0] === p.i || c.parents[1] === p.i)) ||
      (l.id !== null && l.id !== undefined && children.some(c =>
        Array.isArray(c.parentIds) && c.parentIds.includes(l.id)))) return false
    if (p.until > time + 1e-6 || p.outing || p.errand || p.buildId || p.buildAux ||
        p.buildState || p.buildSource || p.carry || p.defending ||
        (p.targetId !== null && p.targetId !== undefined) ||
        p.oracle || p.directive) return false
    if (dyingLives.some(dl => closeKin(l, dl))) return false
    return true
  }
  const eligible = people.filter(free)
  if (!eligible.length) return empty
  const score = p => {
    const l = p.life
    let s = Math.max(0, 42 - l.age) * 1.2
    const axes = Array.isArray(l.mind?.axes) ? l.mind.axes : []
    const courage = Number.isFinite(Number(axes[0])) ? Number(axes[0]) : 50
    const curiosity = Number.isFinite(Number(axes[1])) ? Number(axes[1]) : 50
    s += (courage - 50) * 0.18 + (curiosity - 50) * 0.12
    const tr = Number.isInteger(p.trait) ? p.trait : 2
    const bonus = [14, 8, 4, 10, -4]
    s += Number.isFinite(bonus[tr]) ? bonus[tr] : 4
    const skills = Array.isArray(p.skills) ? p.skills : []
    let best = 0
    for (const v of skills) if (Number.isFinite(Number(v))) best = Math.max(best, Number(v))
    s += Math.min(100, best) * 0.08
    return s
  }
  const sorted = eligible.slice().sort((a, b) => score(b) - score(a) || a.i - b.i)
  const base = Math.ceil(pop / 16)
  let desired
  if (cause === 'war') desired = Math.min(6, Math.max(3, base))
  else if (cause === 'settle') desired = Math.min(6, Math.max(3, base + 1))
  else desired = Math.min(5, Math.max(2, base))
  const target = Math.min(desired, eligible.length, maxLeave)
  if (target < 1) return empty

  const leader = sorted[0]
  const chosen = [leader]
  while (chosen.length < target) {
    let best = null
    let bestScore = -Infinity
    for (const p of sorted) {
      if (chosen.includes(p)) continue
      const l = p.life
      if (chosen.some(q => isAncestor(l, q.life) || isAncestor(q.life, l))) continue
      let sc = score(p)
      if (chosen.some(q => closeKin(l, q.life))) sc += 18
      if (p.trait === leader.trait) sc += 7
      if (Math.abs(l.age - leader.life.age) <= 4) sc += 6
      if (l.generation !== null && l.generation !== undefined &&
          leader.life.generation !== null && leader.life.generation !== undefined &&
          l.generation === leader.life.generation) sc += 3
      if (sc > bestScore || (sc === bestScore && p.i < best.i)) {
        bestScore = sc
        best = p
      }
    }
    if (!best) break
    chosen.push(best)
  }
  if (!chosen.length) return empty

  const tables = {
    food: { reason: '饥荒远行', places: ['海岸', '西部山谷', '河谷上游'] },
    war: { reason: '躲避战乱', places: ['西部山谷', '海岸', '北境林缘'] },
    trust: { reason: '人心离散', places: ['西部山谷', '北境林缘', '河谷上游'] },
    settle: { reason: '另寻新居', places: ['海岸', '西部山谷', '北境林缘', '河谷上游'] }
  }
  const opt = tables[cause]
  const salt = chosen.reduce((a, p) => a + (Number.isInteger(p.i) ? p.i : 0), cause.length)
  const place = opt.places[hash(t, salt) % opt.places.length]
  const names = chosen.map(p => nameOf(t, p))
  pushJourney(f, { day, kind: '迁出', place, reason: opt.reason, count: chosen.length, names })
  return { members: chosen, place }
}
