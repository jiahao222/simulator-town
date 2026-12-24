import {posture,equip,expedition} from './frontier.js'
import {rivalPractice} from './experience.js'
// 敌对氏族与敌神。纯确定性、无外部依赖，由 socializeDay 每天调用一次 tickGods。
export const FACTIONS = [
  { name: '霜湾部族', god: '涅拉', color: '#68ced7', totem: '双浪', trait: '粮产+18%' },
  { name: '白鹿部族', god: '赫恩', color: '#a3ca79', totem: '鹿角', trait: '木产+20%' },
  { name: '灰烬部族', god: '布兰', color: '#ef9862', totem: '焰纹', trait: '营建+16%' }
]

export const CAMP_SITES = [[-.92, .18], [.69, .272]]
const ERAS = ['旧石器时代', '定居氏族', '农耕村社', '青铜集镇', '城邦联盟', '北境王国']
const ADVANCES = [
  '筑起过冬草屋，踏入定居氏族',
  '驯种开田，踏入农耕村社',
  '兴建冶坊与神殿，踏入青铜集镇',
  '联村筑城，踏入城邦联盟',
  '订立法典，踏入北境王国'
]
// 进入下一时代所需的累计发展量。按人口与时代产出推进，约在第 9/24/42/71/99 天前后。
const EARNED = [0, 56, 195, 440, 980, 1780]
const DEFAULT_ACTION = [
  '沿河采集野麦，晾晒鱼干',
  '入林拾柴，修补鹿角栅栏',
  '钻木取火，编扎草席与绳索'
]
const SHRINE_ACTION = [
  '向涅拉献上新谷与鱼获，神力渐长',
  '向赫恩献上长木与青枝，神力渐长',
  '向布兰献上陶器与薪火，神力渐长'
]
const MIRACLE_ACTION = [
  '涅拉降下恩雨，河谷丰饶',
  '赫恩踏过林间，新木速生',
  '布兰赐下神火，营建加速'
]
const EXPAND_ACTION = [
  '沿河搭起新草棚，接纳更多族人',
  '在白桦下扩建木屋，安顿新来的族人',
  '垒起石墙与陶窑，营地扩大'
]
const RAID_ACTION = [
  '双浪号角响起，霜湾部族掠手集结',
  '鹿角哨声传遍林缘，白鹿部族战士集结',
  '焰纹燃起战火，灰烬部族掠兵集结'
]

const round = (n, digits = 1) => {
  const p = 10 ** digits
  return Math.round(n * p) / p
}
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

function hash32(...parts) {
  let h = 2166136261 >>> 0
  for (const part of parts) {
    const s = String(part)
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    h ^= 0x1f
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return h >>> 0
}

function seededRandom(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createFactions(seed = 763) {
  const base = hash32('factions', seed)
  const pick = seededRandom(hash32(base, 'player'))
  const player = Math.min(2, Math.floor(pick() * 3))
  const rivals = []
  for (let id = 0; id < 3; id++) {
    if (id === player) continue
    const rnd = seededRandom(hash32(base, 'rival', id))
    const population = 7 + Math.floor(rnd() * 3)
    const food = round((id === 0 ? 4 : 3) + rnd() * 2)
    const wood = 0
    const power = 0
    const [x, y] = CAMP_SITES[rivals.length]
    rivals.push({
      id, x, y,
      level: 0,
      population,
      housing: 0,
      food, wood, power,
      action: ['沿河寻找野果','在桦林下捡拾枯枝','在河滩捡拾火石'][id],
      raids: 0,
      raidReady: false,
      build: 0,
      boon: 0,
      lastReady: 0,
      seed: hash32(base, 'life', id)
    })
  }
  return { player, rivals }
}

function dayNoise(r, day, tag) {
  return hash32(r.seed, day, tag) / 4294967296
}

function levelUp(r, day, events) {
  if (r.level >= 5 || r.build < EARNED[r.level + 1]) return
  r.build -= EARNED[r.level + 1]
  r.level++
  r.housing = Math.max(r.housing,r.population)+3+r.level*2
  r.food = Math.max(0, r.food - 2)
  events.push({ priority: 5, text: ADVANCES[r.level - 1] + ' · ' + ERAS[r.level] })
}

function tickOne(t, r, day) {
  const policy=posture(t,r)
  const id = r.id
  const grain = id === 0, timber = id === 1, craft = id === 2
  const lvl = r.level
  const pop = Math.max(1, r.population)
  const boon = r.boon > 0
  const events = []

  // 本地生产与口粮消耗。特性、神迹与每日小幅天时都进入真实收支。
  const harvest = (0.94 + dayNoise(r, day, 'harvest') * 0.12)*(policy?1+.09*policy.reach+(policy.focus===0?.16:0):1)
  const foodGain = (t.knowledge?.hands?.downpourUntil>t.time?1.18:1) * pop * (0.5 + lvl * 0.09) * (grain ? 1.18 : 1) * (boon && grain ? 1.42 : 1) * harvest
  const foodCost = pop * 0.37
  r.food += foodGain - foodCost
  r.wood += pop * (0.22 + lvl * 0.05) * (timber ? 1.2 : 1) * (boon && timber ? 1.42 : 1) * (0.9 + dayNoise(r, day, 'wood') * 0.18)

  if (r.food < 0) r.food = 0
  if (r.food < pop * 0.16) {
    r.population = Math.max(4, pop - 1)
    events.push({ priority: 3, text: '粮窖见底，族人外出觅食，人口减一' })
  }

  if (r.boon > 0) r.boon--

  const cap = 12 + lvl * 8
  const riteDay = (day + id) % 2 === 0 || r.power < 3
  let sacrificed = false

  // 献祭：只在留足口粮/木料后消耗实物，换来神力增长。
  if ((lvl>0||day>=10) && riteDay && r.power < cap) {
    if (grain && r.food > pop * 0.58 + 2) {
      const cost = Math.min(r.food - pop * 0.5, 2 + lvl * 0.6)
      r.food -= cost
      r.power = Math.min(cap, r.power + 1.2 + lvl * 0.35 + cost * 0.15)
      sacrificed = true
    } else if (timber && r.wood > 4 + pop * 0.12) {
      const cost = Math.min(r.wood * 0.35, 1.4 + lvl * 0.5)
      r.wood -= cost
      r.power = Math.min(cap, r.power + 1.15 + lvl * 0.35 + cost * 0.2)
      sacrificed = true
    } else if (craft) {
      if (r.food > pop * 0.55 + 2 || r.wood > 4 + pop * 0.1) {
        const fc = r.food > pop * 0.55 + 2 ? Math.min(r.food - pop * 0.5, 1.5 + lvl * 0.4) : 0
        const wc = r.wood > 4 + pop * 0.1 ? Math.min(r.wood * 0.3, 1 + lvl * 0.35) : 0
        r.food -= fc; r.wood -= wc
        r.power = Math.min(cap, r.power + 1.35 + lvl * 0.38 + (fc + wc) * 0.16)
        sacrificed = true
      }
    }
    if (sacrificed) events.push({ priority: 2, text: SHRINE_ACTION[id] })
  }

  // 神迹：积蓄足够神力才施放，消耗神力换取数日发展增益。
  const miracleCost = 8 + lvl * 2.5
  if (r.power >= miracleCost && r.boon <= 0 && r.food > pop * 0.4) {
    r.power -= miracleCost
    r.boon = 3 + Math.floor(lvl / 2)
    if (craft) r.build += 2 + lvl * 0.8
    if (timber) r.wood += 3 + lvl
    events.push({ priority: 4, text: MIRACLE_ACTION[id] })
  }

  // 扩张：木料足够且住处紧张时扩建营地，真实扣除木料并提供新床位。
  const expandCost = 8 + lvl * 4
  if (lvl>0 && r.population >= r.housing - 1 && r.wood >= expandCost) {
    r.wood -= expandCost
    r.housing = Math.min(policy?.lands??480, r.housing + 3 + Math.floor(lvl * 1.5))
    events.push({ priority: 3, text: EXPAND_ACTION[id] })
  }

  // 人口增长：有余粮且有床位时自然迁入。
  const growthCap = 1 + Math.floor(lvl / 4) + (policy&&policy.focus===0&&lvl>=1?1:0)
  if (r.population < r.housing && r.food > pop * 0.62 && dayNoise(r, day, 'grow') < 0.56 + lvl * 0.03) {
    const n = Math.min(growthCap, r.housing - r.population, Math.max(0, Math.floor((r.food - pop * 0.55) / 1.8)))
    if (n > 0) {
      r.population += n
      r.food = Math.max(0, r.food - n * 0.9)
    }
  }

  // 营建与时代推进：消耗木料，特性与神迹影响进度。
  const woodUse = Math.min(r.wood, pop * 0.05 + lvl * 0.1)
  r.wood -= woodUse
  const craftBoost = (policy?1+.08*policy.discipline+(policy.focus===2?.25:0):1)*(1+rivalPractice(t,r)) * (craft ? 1.16 : 1) * (boon && craft ? 1.3 : 1)
  r.build += (pop * (0.44 + lvl * 0.075) + woodUse * 0.8) * craftBoost * (0.93 + dayNoise(r, day, 'build') * 0.14)
  while (r.level < 5 && r.build >= EARNED[r.level + 1]) levelUp(r, day, events)

  // 侵袭准备：玩家与敌神都进入农耕村社后，资源与神力充足才考虑。
  // 每次只让一方进入待命，优先补足出击次数少、上次准备更早的一方，形成轮流来袭。
  events.sort((a, b) => b.priority - a.priority)
  const top = events[0]
  r.action = r.raidReady ? RAID_ACTION[id] : (top ? top.text : !lvl ? (day<4?'捡拾枯木，寻找火绒':day<9?'守着火种，寻找兽迹':'打制石片，准备越冬') : DEFAULT_ACTION[id])
  r.food = round(clamp(r.food, 0, 9999))
  r.wood = round(clamp(r.wood, 0, 9999))
  r.power = round(clamp(r.power, 0, 9999))
  r.build = round(r.build, 2)
}

export function tickGods(t) {
  const society = t && t.society
  if (!society || !Array.isArray(society.rivals) || !society.rivals.length) return
  const day = Number.isFinite(t.day) ? t.day : 1
  const rivals = society.rivals
  for (const r of rivals) {
    if (!r || !FACTIONS[r.id]) continue
    tickOne(t, r, day)
  }

  if(t.knowledge?.realm){
   for(const r of rivals)equip(t,r)
   const mobilized=expedition(t,rivals)
   if(mobilized)mobilized.action=RAID_ACTION[mobilized.id]
   return
  }
  // 已有敌神待命时不再让另一位同时待命，避免同一时间两面夹击或一方垄断。
  if (rivals.some(r => r && r.raidReady)) return
  // 远征后休整。边境低好感时更容易遭进犯，停战期间优先建设。
  if (t.war?.truceUntil > t.war?.time) return
  const peace = (t.war?.relation ?? 46) > 60 ? 9 : 6
  if (rivals.some(r=>r.lastReady && day-r.lastReady<peace)) return
  if (!(Number.isFinite(t.level) && t.level >= 2)) return

  const ready = rivals.filter(r => r && FACTIONS[r.id] &&
    r.level >= 2 &&
    r.population >= 6 &&
    r.food >= r.population * 0.45 + 4 &&
    r.wood >= 2 &&
    r.power >= 6 + r.level * 2 &&
    day - (r.lastReady || 0) >= (r.id===2?8:r.id===1?11:13))
  if (!ready.length) return

  ready.sort((a, b) => (a.raids - b.raids) || ((a.lastReady || 0) - (b.lastReady || 0)) || (a.id - b.id))
  const r = ready[0]
  const costPower = 3 + r.level
  r.power = round(Math.max(0, r.power - costPower))
  r.food = round(Math.max(0, r.food - (2 + Math.floor(r.level / 2))))
  r.wood = round(Math.max(0, r.wood - 1))
  r.raidReady = true
  r.lastReady = day
  r.action = RAID_ACTION[r.id]
}
