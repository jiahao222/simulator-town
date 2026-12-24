// 性格与教育模块 只依赖角色与部落的公开数据 不使用随机序列与界面
import {lifeEvent} from './lifeJournal.js'
export const TOPICS = { forage: '采集', wood: '林木', craft: '工艺', ritual: '祭仪' }

const KEYS = ['forage', 'wood', 'craft', 'ritual']
const MAX_HISTORY = 5
const MAX_TRAITS = 4
const AXIS_WORDS = ['勇气', '好奇', '耐心', '共情']
const WORK_WORDS = ['采集', '照看林木', '做工艺', '守祭仪']
const AXIS_POOLS = [
  ['果敢', '刚毅', '勇莽'],
  ['好奇', '好问', '机灵'],
  ['沉静', '稳重', '耐心'],
  ['热心', '仁厚', '体贴'],
]
const TOPIC_TRAITS = ['知野', '恋林', '巧手', '虔敬']
const TOPIC_AXES = [[1, 2], [0, 2], [1, 2], [3, 2]]
const SYNERGY = TOPIC_AXES.map(([a, b]) => AXIS_POOLS[a].concat(AXIS_POOLS[b]))
const TRAIT_TOPIC = [0, 1, 2, 1, 3]
const LESSONS = {
  forage: ['辨认野菜', '寻访果林', '识别兽踪', '采集草药'],
  wood: ['辨认松木', '修整枝杈', '捆扎柴薪', '磨利斧刃'],
  craft: ['打磨石器', '揉制陶坯', '搓制绳索', '修整木器'],
  ritual: ['诵读祭辞', '整理祭台', '学习鼓点', '辨认星位'],
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

function hashStr(s) {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function pick(list, key) {
  return list[Math.floor(hashStr(key) * list.length) % list.length]
}

function mindOf(x) {
  if (!x) return null
  if (x.life && x.life.mind && Array.isArray(x.life.mind.axes)) return x.life.mind
  if (x.mind && Array.isArray(x.mind.axes)) return x.mind
  return null
}

function mean(arr, fallback = 0) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : fallback
}

const MIND_CACHE = Symbol('mindCache')
function bumpMind(m) {
  if (!m) return
  const cached = m[MIND_CACHE]
  if (cached) cached.job = -2
}

function ensureMind(m) {
  if (Array.isArray(m.axes) && Array.isArray(m.innate) && Array.isArray(m.traits) &&
      Array.isArray(m.practice) && Array.isArray(m.history) &&
      typeof m.focus === 'string' && (m.source === '' || m.source === 'player' || m.source === 'ai')) return m
  if (!Array.isArray(m.axes)) m.axes = [50, 50, 50, 50]
  if (!Array.isArray(m.innate)) m.innate = m.axes.slice()
  if (!Array.isArray(m.traits)) m.traits = []
  if (!Array.isArray(m.practice)) m.practice = [0, 0, 0, 0]
  if (!Array.isArray(m.history)) m.history = []
  if (typeof m.focus !== 'string') m.focus = ''
  if (m.source !== 'player' && m.source !== 'ai') m.source = ''
  bumpMind(m)
  return m
}

function pushHistory(m, text) {
  if (!text) return
  if (!Array.isArray(m.history)) m.history = []
  if (m.history[0] === text) return
  m.history.unshift(text)
  if (m.history.length > MAX_HISTORY) m.history.length = MAX_HISTORY
}

function addTrait(m, trait) {
  if (!trait || m.traits.includes(trait) || m.traits.length >= MAX_TRAITS) return false
  m.traits.push(trait)
  return true
}

function affinity(axes, k) {
  const a = axes[0] || 0, b = axes[1] || 0, c = axes[2] || 0, d = axes[3] || 0
  if (k === 0) return b * 0.35 + c * 0.65
  if (k === 1) return a * 0.55 + c * 0.45
  if (k === 2) return b * 0.55 + c * 0.45
  return d * 0.7 + c * 0.3
}

function bestTopic(axes) {
  let best = 0
  for (let k = 1; k < 4; k++) if (affinity(axes, k) > affinity(axes, best)) best = k
  return best
}

function stepInt(cur, delta, r) {
  const next = Math.round(cur + delta)
  if (next !== cur) return clamp(next, 0, 100)
  if (Math.abs(delta) < 0.35) return clamp(cur, 0, 100)
  return clamp(cur + (r < Math.abs(delta) ? Math.sign(delta) : 0), 0, 100)
}

function hasAxisTrait(m, axis) {
  return m.traits.some(t => AXIS_POOLS[axis].includes(t))
}

function checkTraits(m, age, child) {
  const gained = []
  for (let axis = 0; axis < 4; axis++) {
    if ((m.axes[axis] || 0) < 64 || age < (child ? 4 : 3) || hasAxisTrait(m, axis)) continue
    const key = axis + '|' + (m.axes[axis] || 0) + '|' + (m.practice || []).reduce((a, b) => a + (b || 0), 0)
    const trait = pick(AXIS_POOLS[axis], key)
    if (addTrait(m, trait)) gained.push(trait)
  }
  for (let k = 0; k < 4; k++) {
    if ((m.practice[k] || 0) >= 30 && age >= (child ? 6 : 3) && addTrait(m, TOPIC_TRAITS[k])) gained.push(TOPIC_TRAITS[k])
  }
  return gained
}

function cleanName(raw) {
  const name = typeof raw === 'string' ? raw.replace(/\s*[·•\-]?\s*\d+\s*$/u, '').trim() : ''
  return name || '长辈'
}

function parentInfo(p) {
  const pm = mindOf(p)
  const life = p && p.life ? p.life : null
  const skills = p && Array.isArray(p.skills) ? p.skills : [0, 0, 0, 0]
  const preferred = p && Number.isInteger(p.preferred) ? p.preferred : -1
  const job = p && Number.isInteger(p.job) && p.job >= 0 && p.job < 4 ? p.job : -1
  let top = 0
  for (let k = 1; k < 4; k++) if ((skills[k] || 0) > (skills[top] || 0)) top = k
  const occ = preferred >= 0 ? preferred : job >= 0 ? job : top
  const name = cleanName(life && life.name)
  const role = life && life.sex === 'f' ? '母亲' : life && life.sex === 'm' ? '父亲' : '长辈'
  return { p, pm, life, skills, preferred, job, occ, top, name, role }
}

export function makeMind(seed, id, parents = []) {
  const pMinds = (parents || []).map(mindOf).filter(Boolean)
  const key = String(seed) + '|' + String(id)
  const axes = [50, 50, 50, 50]
  if (pMinds.length) {
    const inherited = [0, 1, 2, 3].map(a => mean(pMinds.map(m => Number.isFinite(m.axes && m.axes[a]) ? m.axes[a] : 50), 50))
    const score = [0, 1, 2, 3].map(a => inherited[a] + (hashStr(key + '|d' + a) - 0.5) * 10)
    const dom = score.indexOf(Math.max(...score))
    const rest = [0, 1, 2, 3].filter(a => a !== dom)
    const weak = rest.reduce((x, a) => inherited[a] < inherited[x] ? a : x, rest[0])
    for (let a = 0; a < 4; a++) axes[a] = clamp(Math.round(inherited[a] + (hashStr(key + '|a' + a) - 0.5) * 12), 18, 82)
    axes[dom] = clamp(Math.max(axes[dom], 66 + Math.floor(hashStr(key + '|dv') * 14)), 66, 84)
    axes[weak] = clamp(Math.min(axes[weak], 28 + Math.floor(hashStr(key + '|wv') * 12)), 18, 40)
  } else {
    for (let a = 0; a < 4; a++) axes[a] = clamp(Math.round(44 + hashStr(key + '|a' + a) * 12), 40, 56)
    const dom = Math.floor(hashStr(key + '|dom') * 4) % 4
    const rest = [0, 1, 2, 3].filter(a => a !== dom)
    const weak = pick(rest, key + '|weak')
    axes[dom] = 66 + Math.floor(hashStr(key + '|dv') * 16)
    axes[weak] = 22 + Math.floor(hashStr(key + '|wv') * 15)
  }
  const practice = [0, 1, 2, 3].map(k => {
    const inherited = pMinds.length ? mean(pMinds.map(m => (m.practice && m.practice[k]) || 0), 0) : 0
    return clamp(Math.round(inherited * 0.1 + hashStr(key + '|p' + k) * 1.6), 0, 10)
  })
  const mind = { axes, innate: axes.slice(), traits: [], practice, history: [], focus: '', source: '' }
  const dom = axes.indexOf(Math.max(...axes))
  const trait = pick(AXIS_POOLS[dom], key + '|tr')
  addTrait(mind, trait)
  pushHistory(mind, '0 岁 · 天生' + trait + '。')
  return mind
}

export function growMind(t, c, parents = []) {
  if (!c || !c.mind) return
  const m = ensureMind(c.mind)
  const age = Number.isFinite(c.age) ? Math.round(c.age) : 0
  if (age < 3 || age > 17) return
  const seed = t && t.seed != null ? t.seed : 0
  const day = t && Number.isFinite(t.day) ? t.day : 1
  const scarcity = !!(t && Number.isFinite(t.food) && t.count > 0 && t.food < t.count * 0.5)
  const trust = t && t.society && Number.isFinite(t.society.trust) ? t.society.trust : null
  const base = seed + '|' + c.id + '|' + age + '|' + day
  const infos = (parents || []).filter(Boolean).map(parentInfo).filter(x => x.pm)
  const pMinds = infos.map(x => x.pm)
  const focusIdx = KEYS.indexOf(m.focus)

  const occScore = [0, 0, 0, 0]
  let hasOcc = false
  for (const x of infos) {
    if (x.preferred >= 0 || x.job >= 0 || x.skills.some(v => (v || 0) > 0)) hasOcc = true
    for (let k = 0; k < 4; k++) {
      occScore[k] += (x.skills[k] || 0) + (x.preferred === k ? 24 : 0) + (x.job === k ? 18 : 0)
    }
  }
  let parentTopic = 0
  for (let k = 1; k < 4; k++) if (occScore[k] > occScore[parentTopic]) parentTopic = k
  const ownTopic = bestTopic(m.axes)
  let topic = ownTopic
  if (focusIdx >= 0) topic = focusIdx
  else if (infos.length && hasOcc) topic = hashStr(base + '|topic') < 0.68 ? parentTopic : ownTopic

  let teacher = null
  let bestTeach = -Infinity
  for (const x of infos) {
    const ability = (x.skills[topic] || 0) + (x.preferred === topic ? 22 : 0) + (x.job === topic ? 18 : 0) + ((x.pm.practice && x.pm.practice[topic]) || 0) * 0.25
    if (ability > bestTeach) { bestTeach = ability; teacher = x }
  }

  for (let a = 0; a < 4; a++) {
    const cur = m.axes[a] || 0
    let delta = pMinds.length ? (mean(pMinds.map(x => x.axes[a] || 50), 50) - cur) * 0.1 : 0
    delta += (hashStr(base + '|ax' + a) - 0.5) * 1.4
    if (scarcity && a === 2) delta += 0.3
    if (trust != null && trust >= 70 && a === 3) delta += 0.3
    if (t && Number.isFinite(t.forest) && t.forest < 35 && a === 0) delta += 0.25
    if (focusIdx >= 0) {
      if ((focusIdx === 0 || focusIdx === 2) && (a === 1 || a === 2)) delta += 0.25
      if (focusIdx === 1 && (a === 0 || a === 2)) delta += 0.25
      if (focusIdx === 3 && (a === 3 || a === 2)) delta += 0.25
    }
    const [axA, axB] = TOPIC_AXES[topic]
    if (a === axA) delta += 0.65
    else if (a === axB) delta += 0.35
    if (age < 5) delta *= 0.8
    m.axes[a] = stepInt(cur, delta, hashStr(base + '|ar' + a))
  }

  const parentSkill = teacher ? clamp(teacher.skills[topic] || 0, 0, 100) : 0
  const aff = affinity(m.axes, topic)
  let mainRaw = 2.2 + parentSkill * 0.045 + clamp((aff - 50) / 22, -1, 2) + (focusIdx === topic ? 1.2 : 0)
  if (teacher) mainRaw += (teacher.preferred === topic ? 1.4 : 0) + (teacher.job === topic ? 1.2 : 0)
  mainRaw += (hashStr(base + '|pk' + topic) - 0.5) * 1.2
  if (age < 5) mainRaw *= 0.75
  for (let k = 0; k < 4; k++) {
    if (k === topic) {
      m.practice[k] = clamp((m.practice[k] || 0) + Math.max(1, Math.round(mainRaw)), 0, 100)
    } else {
      const home = teacher && k === teacher.occ
      let raw = 0.35 + (home ? 0.8 + clamp(teacher.skills[k] || 0, 0, 100) * 0.02 : 0)
      if (focusIdx === k) raw += 0.5
      raw += clamp((affinity(m.axes, k) - 50) / 60, 0, 0.7)
      raw += (hashStr(base + '|pk' + k) - 0.5) * 0.6
      if (age < 5) raw *= 0.75
      if (raw > 0.5) m.practice[k] = clamp((m.practice[k] || 0) + Math.round(raw), 0, 100)
    }
  }

  const gained = checkTraits(m, age, true)
  const topicKey = KEYS[topic]
  lifeEvent(t,c,'lesson',topic)
  const act = pick(LESSONS[topicKey], base + '|act')
  const who = teacher ? teacher.role + teacher.name : '乡邻'
  if (gained.length) {
    const list = gained.map(t => '「' + t + '」').join('、')
    pushHistory(m, age + ' 岁 · 跟' + who + '学' + act + '，练出' + list + '。')
  } else {
    pushHistory(m, age + ' 岁 · ' + (teacher ? who + '教我' : '跟' + who + '学') + act + '。')
  }
  bumpMind(m)
}

export function matureMind(p, c) {
  if (!p || !c) return false
  const m = mindOf(c) || mindOf(p)
  if (!m) return false
  ensureMind(m)
  if (p.life && p.life.mind !== m) p.life.mind = m
  const skills = Array.isArray(p.skills) ? p.skills : null
  if (!skills) return false
  const traitIdx = Number.isInteger(p.trait) ? p.trait : -1
  const traitTopic = traitIdx >= 0 && traitIdx < TRAIT_TOPIC.length ? TRAIT_TOPIC[traitIdx] : -1
  const scores = [0, 1, 2, 3].map(k => {
    let s = (m.practice[k] || 0) + (affinity(m.axes, k) - 50) * 0.2
    if (m.focus === KEYS[k]) s += 3
    if (m.traits.includes(TOPIC_TRAITS[k])) s += 6
    for (const t of m.traits) if (SYNERGY[k].includes(t)) s += 2
    if (k === traitTopic) s += 4
    return s
  })
  let best = 0
  for (let k = 1; k < 4; k++) if (scores[k] > scores[best]) best = k
  p.preferred = best
  for (let k = 0; k < 4; k++) {
    let val = 8 + (m.practice[k] || 0) * 0.42 + (affinity(m.axes, k) - 50) * 0.14
    if (m.traits.includes(TOPIC_TRAITS[k])) val += 5
    for (const t of m.traits) if (SYNERGY[k].includes(t)) val += 2
    if (k === traitTopic) val += 4
    if (k === best) val = Math.max(val + 4, 28)
    skills[k] = Math.round(clamp(val, 5, 70))
  }
  const topSkill = Math.max(...skills)
  if (skills[best] < topSkill) skills[best] = topSkill
  const age = Number.isFinite(c.age) ? c.age : 18
  if (!m.history.some(x => typeof x === 'string' && x.includes('成年'))) {
    pushHistory(m, age + ' 岁 · 成年，将童年擅长的' + TOPICS[KEYS[best]] + '定为专长。')
  }
  bumpMind(m)
  return true
}

const adultSeen = new WeakMap()

export function adultDay(t, p) {
  if (!p || !p.life || !p.life.mind) return
  const m = p.life.mind
  if (!Array.isArray(m.axes)) return
  ensureMind(m)
  const day = t && Number.isFinite(t.day) ? Math.floor(t.day) : 0
  if (adultSeen.get(m) === day) return
  adultSeen.set(m, day)
  const seed = t && t.seed != null ? t.seed : 0
  const idx = Number.isFinite(p.i) ? p.i : 0
  if ((day + idx) % 8 !== 0) return
  const jobTopic = Number.isInteger(p.job) && p.job >= 0 && p.job <= 3 ? p.job : -1
  let grewAxis = false
  if (jobTopic >= 0) {
    m.practice[jobTopic] = clamp((m.practice[jobTopic] || 0) + 1, 0, 100)
    if (hashStr(seed + '|ad|' + idx + '|' + day + '|ax') < 0.55) {
      const slot = hashStr(seed + '|ad|' + idx + '|' + day + '|w') < 0.27 ? 0 : 1
      const axis = TOPIC_AXES[jobTopic][slot]
      const next = clamp((m.axes[axis] || 50) + 1, 0, 100)
      grewAxis = next !== (m.axes[axis] || 50)
      m.axes[axis] = next
    }
  } else if (m.focus && KEYS.includes(m.focus)) {
    const k = KEYS.indexOf(m.focus)
    m.practice[k] = clamp((m.practice[k] || 0) + 1, 0, 100)
  }
  if (t && t.count > 0 && Number.isFinite(t.food) && t.food < t.count * 0.45 && hashStr(seed + '|ad|' + idx + '|' + day + '|h') < 0.3) {
    m.axes[2] = clamp((m.axes[2] || 50) + 1, 0, 100)
  }
  if (t && t.society && Number.isFinite(t.society.trust) && t.society.trust >= 72 && hashStr(seed + '|ad|' + idx + '|' + day + '|s') < 0.25) {
    m.axes[3] = clamp((m.axes[3] || 50) + 1, 0, 100)
  }
  const age = p.life && Number.isFinite(p.life.age) ? p.life.age : 18
  const gained = checkTraits(m, age, false)
  const work = jobTopic >= 0 ? WORK_WORDS[jobTopic]
    : m.focus && KEYS.includes(m.focus) ? WORK_WORDS[KEYS.indexOf(m.focus)] : ''
  for (const trait of gained) {
    pushHistory(m, day + ' 天 · ' + (work ? (jobTopic >= 0 ? '常年' : '平日里') + work + '，练出' : '平日生活里练出') + '「' + trait + '」。')
  }
  if (!gained.length && grewAxis && jobTopic >= 0 && (day + idx) % 48 === 0) {
    const word = AXIS_WORDS[TOPIC_AXES[jobTopic][1]]
    pushHistory(m, day + ' 天 · 常年' + work + '，' + word + '渐长。')
  }
  bumpMind(m)
}

export function teach(t, cmd = {}) {
  if (!t || !cmd || typeof cmd !== 'object') return false
  const { id, topic, source } = cmd
  if (!id || typeof topic !== 'string' || !KEYS.includes(topic)) return false
  if (source !== 'player' && source !== 'ai') return false
  const children = t.family && Array.isArray(t.family.children) ? t.family.children : null
  if (!children) return false
  const c = children.find(x => x && x.id === id)
  if (!c || !c.mind) return false
  const age = c.age
  if (!Number.isInteger(age) || age < 3 || age > 17) return false
  const m = ensureMind(c.mind)
  if (m.focus === topic) {
    if (m.source === source) return false
    m.source = source
    bumpMind(m)
    return true
  }
  m.focus = topic
  m.source = source
  lifeEvent(t,c,'focus',KEYS.indexOf(topic))
  pushHistory(m, age + ' 岁 · ' + (source === 'player' ? '你为孩子定下' : '听从 AI 建议转向') + TOPICS[topic] + '方向。')
  bumpMind(m)
  return true
}

export function mindFactor(p) {
  const life = p && p.life
  const own = p && p.mind
  let m = life && life.mind && Array.isArray(life.mind.axes) ? life.mind
    : own && Array.isArray(own.axes) ? own : null
  if (!m) return 1
  m = ensureMind(m)
  const job = p.job
  const cached = m[MIND_CACHE]
  if (cached && cached.job === job) return cached.factor
  const factor = mindFactorWith(m, p)
  if (cached) {
    cached.job = job
    cached.factor = factor
  } else {
    Object.defineProperty(m, MIND_CACHE, { value: { job, factor }, writable: true, configurable: true })
  }
  return factor
}

function mindFactorWith(m, p) {
  const job = p.job
  const practice = m.practice
  let topic
  if (Number.isInteger(job) && job >= 0 && job <= 3) {
    topic = job
  } else {
    topic = 0
    for (let k = 1; k < 4; k++) if ((practice[k] || 0) > (practice[topic] || 0)) topic = k
  }
  const axes = m.axes
  const a = axes[0] || 0, b = axes[1] || 0, c = axes[2] || 0, d = axes[3] || 0
  const aff = topic === 0 ? b * 0.35 + c * 0.65
    : topic === 1 ? a * 0.55 + c * 0.45
    : topic === 2 ? b * 0.55 + c * 0.45
    : d * 0.7 + c * 0.3
  const pv = practice[topic] || 0
  let bonus = ((aff - 50) / 50) * 0.014 + (Math.min(100, Math.max(0, pv)) / 100) * 0.007
  if (m.focus === KEYS[topic]) bonus += 0.004
  let synergy = 0
  const traits = m.traits
  const pool = SYNERGY[topic]
  if (traits) for (let i = 0; i < traits.length; i++) {
    const trait = traits[i]
    if (pool.indexOf(trait) >= 0 && synergy < 2) synergy++
  }
  bonus += synergy * 0.0015
  const value = 1 + bonus
  return Math.min(1.028, Math.max(0.985, value))
}
