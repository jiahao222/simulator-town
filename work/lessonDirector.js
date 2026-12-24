// 只为一名 3 至 17 岁孩子请求一次家庭教育倾向，不落地、不写 study、不改界面。
export const LESSON_TOPICS = Object.freeze(['forage', 'wood', 'craft', 'ritual'])
export const LESSON_TIMEOUT_MS = 12000
const TOPIC_SET = new Set(LESSON_TOPICS)
const CONFIG_HINT = '请用 PCVR 启动器打开，在 AI 议事中配置模型。'
const configGetters = new WeakMap()
let pending = false

// council 启动时按当前界面对象注册实时配置读取器，不把凭据放进全局变量。
export function bindLessonConfig(t, readConfig) {
  if (!t || typeof t !== 'object') return
  if (typeof readConfig === 'function') configGetters.set(t, readConfig)
  else configGetters.delete(t)
}

function childLife(child) {
  return child && child.life && typeof child.id !== 'string' ? child.life : child
}

function findChild(t, id) {
  const list = t && t.family && Array.isArray(t.family.children) ? t.family.children : []
  for (const child of list) {
    const life = childLife(child)
    if (life && life.id === id) return life
  }
  return null
}

function intList(value) {
  if (!Array.isArray(value) || value.length !== 4) return null
  if (!value.every(v => Number.isInteger(v) && v >= 0 && v <= 100)) return null
  return value.slice()
}

function topicOf(value) {
  return typeof value === 'string' && TOPIC_SET.has(value) ? value : ''
}

function cleanTraits(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const trait of value) {
    if (typeof trait !== 'string' || !trait.trim()) continue
    const text = trait.trim().slice(0, 20)
    if (!out.includes(text)) out.push(text)
    if (out.length >= 8) break
  }
  return out
}

function checkPage() {
  if (typeof location !== 'undefined' && location && location.protocol === 'file:') {
    throw new Error(CONFIG_HINT)
  }
}

function safeBaseUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false
  const url = raw.trim()
  if (url.includes('?') || url.includes('#') || url.includes('\\') || /[\x00-\x20\x7f]/.test(url)) {
    return false
  }
  let loc
  try { loc = new URL(url) } catch { return false }
  if (!loc.hostname || loc.username || loc.password || url.includes('@') || loc.port === '0') return false
  const local = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' ||
    loc.hostname === '::1' || loc.hostname === '[::1]'
  return loc.protocol === 'https:' || (loc.protocol === 'http:' && local)
}

// 只按模式发送必要字段，避免把第三方密钥带给判断模型或服务端启动配置。
function slimSettings(raw) {
  if (!raw || typeof raw !== 'object') throw new Error(CONFIG_HINT)
  if (raw.mode === 'chat') {
    const base = String(raw.base || '').trim()
    const model = String(raw.model || '').trim()
    if (!base || !model) throw new Error(CONFIG_HINT)
    if (!safeBaseUrl(base)) throw new Error('接口地址需为 HTTPS 或本机 HTTP，请在 AI 议事中配置模型。')
    return {
      mode: 'chat', base, key: String(raw.key || '').trim(), model,
      jsonMode: raw.jsonMode !== false
    }
  }
  if (raw.mode === 'judge') {
    const judge = raw.judge === 'subq' || raw.judge === 'jev' ? raw.judge : ''
    const judgeKey = String(raw.judgeKey || '').trim()
    if (!judge || !judgeKey) throw new Error(CONFIG_HINT)
    return {
      mode: 'judge', judgeKey, judge,
      judgeModel: String(raw.judgeModel || '').trim()
    }
  }
  if (raw.mode === 'server') return { mode: 'server' }
  throw new Error(CONFIG_HINT)
}

function resolveSettings(t, options) {
  let raw
  if (options && Object.prototype.hasOwnProperty.call(options, 'settings')) {
    raw = options.settings
  } else {
    const read = configGetters.get(t)
    if (typeof read !== 'function') throw new Error(CONFIG_HINT)
    let live
    try { live = read() } catch { live = null }
    if (!live || typeof live !== 'object') throw new Error(CONFIG_HINT)
    raw = Object.prototype.hasOwnProperty.call(live, 'settings') ? live.settings : live
  }
  return slimSettings(raw)
}

function parentPractice(person, mind) {
  const out = intList(mind.practice) || [0, 0, 0, 0]
  const skills = person && Array.isArray(person.skills) ? person.skills : null
  if (!skills) return out
  for (let k = 0; k < 4; k++) {
    if (typeof skills[k] !== 'number' || !Number.isFinite(skills[k])) continue
    const value = Math.max(0, Math.min(100, Math.round(skills[k])))
    if (value > out[k]) out[k] = value
  }
  return out
}

function buildPayload(t, life, settings) {
  if (!t || typeof t !== 'object') throw new Error('村落数据不完整。')
  const people = Array.isArray(t.people) ? t.people : []
  if (!Number.isInteger(t.count) || t.count < 1) throw new Error('村落人口数据无效。')
  const mind = life.mind
  if (!mind || typeof mind !== 'object') throw new Error('孩子成长资料不完整。')
  const axes = intList(mind.axes)
  const practice = intList(mind.practice) || [0, 0, 0, 0]
  if (!axes) throw new Error('孩子性格资料不完整。')
  const parents = []
  const ids = Array.isArray(life.parents) ? life.parents.slice(0, 2) : []
  for (let index = 0; index < ids.length; index++) {
    const pi = ids[index]
    if (!Number.isInteger(pi)) continue
    const person = people.find(p => p && p.i === pi)
    const parent = childLife(person && person.life)
    if (!parent || !parent.mind) continue
    parents.push({
      relation: index === 0 ? 'mother' : 'father',
      practice: parentPractice(person, parent.mind),
      focus: topicOf(parent.mind.focus)
    })
  }
  const season = t.season && typeof t.season.name === 'string' ? t.season.name : ''
  const trust = t.society && Number.isFinite(t.society.trust) ? Math.max(0, Math.min(100, Math.round(t.society.trust))) : 0
  return {
    population: t.count,
    day: Number.isInteger(t.day) && t.day >= 1 ? t.day : 1,
    stage: String(t.stageName || '未知').slice(0, 30),
    season: (season || '未知').slice(0, 10),
    food: Math.max(0, Math.floor(Number(t.food) || 0)),
    wood: Math.max(0, Math.floor(Number(t.wood) || 0)),
    trust,
    child: {
      age: life.age,
      axes,
      practice,
      traits: cleanTraits(mind.traits),
      focus: topicOf(mind.focus)
    },
    parents,
    settings
  }
}

function raceAbort(promise, signal) {
  if (!signal) return Promise.resolve(promise)
  if (signal.aborted) return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value) },
      error => { signal.removeEventListener('abort', onAbort); reject(error) }
    )
  })
}

function snapshotOf(life) {
  const mind = life && life.mind && typeof life.mind === 'object' ? life.mind : {}
  return { life, focus: topicOf(mind.focus) }
}

function stillValid(t, id, snap) {
  const current = findChild(t, id)
  if (!current || current !== snap.life) return false
  if (!Number.isInteger(current.age) || current.age < 3 || current.age > 17) return false
  const mind = current.mind
  if (!mind || typeof mind !== 'object') return false
  if (mind.source === 'player' && topicOf(mind.focus) !== snap.focus) return false
  return true
}

export async function suggestLesson(t, id, options = {}) {
  if (pending) throw new Error('正在等待AI选择，请稍候。')
  checkPage()
  if (typeof id !== 'string' || !id) throw new Error('孩子编号无效。')
  const life = findChild(t, id)
  if (!life) throw new Error('未找到这个孩子。')
  if (!Number.isInteger(life.age) || life.age < 3 || life.age > 17) {
    throw new Error('仅可为3至17岁的孩子请AI选择教育倾向。')
  }
  const settings = resolveSettings(t, options)
  const payload = buildPayload(t, life, settings)
  const snap = snapshotOf(life)
  const send = typeof options.send === 'function' ? options.send : (...args) => fetch(...args)
  const timeoutMs = Number.isInteger(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs : LESSON_TIMEOUT_MS
  const abort = new AbortController()
  pending = true
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; abort.abort() }, timeoutMs)
  try {
    let res
    try {
      res = await raceAbort(send('/lesson', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: abort.signal, cache: 'no-store'
      }), abort.signal)
    } catch {
      if (timedOut || abort.signal.aborted) throw new Error('AI选择超时，请稍后重试。')
      throw new Error('无法连接AI服务，请稍后重试。')
    }
    if (!res || !res.ok) {
      if (timedOut || abort.signal.aborted) throw new Error('AI选择超时，请稍后重试。')
      const status = res && res.status
      if (status === 403) throw new Error('请从本机启动页发起请求。')
      if (status === 429) throw new Error('已有AI请求正在处理，请稍后重试。')
      if (status === 504) throw new Error('AI选择超时，请稍后重试。')
      throw new Error('AI暂时没有给出选择，请稍后重试。')
    }
    let body
    try {
      body = await raceAbort(res.json(), abort.signal)
    } catch {
      if (timedOut || abort.signal.aborted) throw new Error('AI选择超时，请稍后重试。')
      throw new Error('AI返回的内容无法识别。')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !TOPIC_SET.has(body.topic)) {
      throw new Error('AI没有给出有效的教育倾向。')
    }
    if (!stillValid(t, id, snap)) throw new Error('孩子状态已变化，请重试。')
    return { id, topic: body.topic, source: 'ai' }
  } finally {
    clearTimeout(timer)
    pending = false
  }
}
