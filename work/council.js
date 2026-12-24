import {createOutingDirector} from './outingDirector.js'
import {bindLessonConfig} from './lessonDirector.js'
import {createStoryDirector} from './storyDirector.js'
import {createNpcDirector} from './npcDirector.js'
import {mountNpcPanel} from './npcPanel.js'
// 村落议事与决策模型控制模块（仅发送受限计划，绝不向 DOM 或日志暴露密钥与请求正文）
const $ = s => (typeof document !== 'undefined' ? document.querySelector(s) : null)

const TERMS = {
  conserve: '少取木材，让树林休养',
  festival: '增加粮耗，加快献礼',
  rations: '节约粮食，暂缓居民迁入',
  apprentice: '暂缓营建，优先传授技艺',
  none: '无额外制度'
}
const POLICIES = new Set(['apprentice', 'rations', 'conserve', 'festival', 'none'])
const TACTICS = { guard: '守城', hunt: '出猎', parley: '谈和', raid: '进袭', demand: '索贡', truce: '停战' }
const VILLAGE_STANCES = new Set(['guard', 'hunt', 'parley'])
const ENEMY_STANCES = new Set(['raid', 'demand', 'truce'])
const JOB_LABELS = ['采粮', '伐木', '营建', '供奉']
const PROB_KEYS = {
  pick: new Set(['stores', 'town', 'rite', 'custom']),
  stance: VILLAGE_STANCES,
  enemy: ENEMY_STANCES
}
const PICK_LABELS = { stores: '囤粮备木', town: '优先营建', rite: '筹备献礼', custom: '生成方案' }
const SOURCE_LABELS = { player: '玩家指令', ai: '模型议案', local: '自主判断' }
const JUDGE_LABELS = { none: '不额外评选', subq: 'SubQ Snap', jev: 'TypeSafe Jev' }
const MODES = new Set(['chat', 'judge', 'server'])
const JUDGES = new Set(['none', 'subq', 'jev'])
const REQUEST_TIMEOUT_MS = 55000
const TEST_TIMEOUT_MS = 20000
const MAX_STALE_DAYS = 7
const MAX_BODY_BYTES = 24576
const MAX_MEMORY = 2

// 仅允许静态骨架进入 modal()，任何动态数据一律通过 createElement + textContent 写入
const OPEN_HTML = '<h2>村落议事</h2><p class="sm">村民默认自主生活。模型结合天气、技能、战况与近两轮经历安排三日分工，并为村落与烬旗部提出策略。你的指引与停战约定始终优先。</p><div id="net"></div><div class="row"><button id="options" class="outline">模型设置</button><button id="ask" class="solid">议事一次</button></div>'
const OPEN_HTML_SOCIETY = '<h2>村落议事</h2><p class="sm">村民默认自主生活。模型可根据本族天赋、民意和两位敌神的动向安排三日生产，参与族议。敌神各自行动。你的指引与战令始终优先。</p><div id="net"></div><div class="row"><button id="options" class="outline">模型设置</button><button id="ask" class="solid">议事一次</button></div>'
const OFFLINE_HTML = '<h2>模型设置</h2><p>当前文件可直接离线游玩。接入模型时请解压 PCVR 包，运行「双击启动PCVR.cmd」，在电脑浏览器打开的本地页面填写接口。</p>'
const VISIT_HTML = '<section class="visit-options"><div class="row spread"><label class="inline"><input type="checkbox" id="personalAI">个人 AI · 偶尔外出</label></div>'
  + '<p class="sm">模型只挑一名空闲族人摘野莓、捡枯枝、采药草，也可不外出。只想让它管个人行动时，保持下方自动议事关闭。</p>'
  + '<p class="sm" id="visitBudget"></p></section>'
const CONFIG_HTML = '<h2>模型设置</h2><div class="fields" id="configScroll">'
  + '<label>决策方式<select id="mode"><option value="chat">第三方模型 · Chat Completions</option><option value="judge">只用决策模型 · 分工与双方策略</option><option value="server">沿用启动参数 · Pi 或服务端模型</option></select></label>'
  + '<div id="chatFields"><label>接口地址<input id="base" spellcheck="false" placeholder="https://你的服务地址/v1"></label>'
  + '<div class="row"><label>模型 ID<input id="model" placeholder="服务商给出的模型名"></label><label>API Key<input type="password" id="key" autocomplete="off" placeholder="本机模型可留空"></label></div>'
  + '<label class="inline"><input type="checkbox" id="jsonMode">请求 JSON 格式 · 接口不支持时可取消</label></div>'
  + '<div id="judgeFields"><label>判断模型<select id="judge"><option value="none">不额外评选</option><option value="subq">SubQ Snap</option><option value="jev">TypeSafe Jev</option></select></label>'
  + '<div class="row" id="second"><label>判断模型 ID<input id="judgeModel" placeholder="留空使用官方默认"></label><label>独立 API Key<input type="password" id="judgeKey" autocomplete="off" placeholder="仅发送给该判断服务"></label></div></div>'
  + '<label>文明信念<input id="belief" maxlength="180" placeholder="例如，宁愿少盖屋，也要给后代留一片森林"></label>'
  + '<div class="row spread"><label class="inline"><input id="repeat" type="checkbox">每三天自动议事</label></div>'
  + '<div class="sm t">密钥仅本页暂存，刷新清空。议事会将村况、信念和近期记忆发给所选服务。自动议事从应用设置后开始，每轮最多调用一次生成、一次判断，可能计费。「测试当前配置」只检验格式与连通，不修改当前村落计划（可能计费一次）。</div>'
  + '<div class="gold sm" id="error"></div><div class="sm" id="testResult"></div>'
  + '<div class="row"><button id="forget" class="outline">断开并清空</button><button id="testConfig" class="outline">测试当前配置</button><button class="solid" id="apply">应用设置</button></div></div>'

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function isLocalHost() {
  return typeof location !== 'undefined' && location.protocol === 'http:' && location.hostname === '127.0.0.1'
}

function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

function isDocHidden() {
  return typeof document !== 'undefined' && Boolean(document.hidden)
}

function isGamePaused() {
  return Boolean($('#pause')?.classList?.contains('active'))
}

function isDialogOpen() {
  return Boolean($('#dialog')?.open)
}

function hasServerMeta() {
  return Boolean($('meta[name=command-ai]'))
}

function stripControls(str) {
  return String(str).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function secretList(settings, extras = []) {
  const out = []
  for (const s of [settings?.key, settings?.judgeKey, ...extras]) {
    if (typeof s === 'string') {
      const trimmed = s.trim()
      if (trimmed.length >= 3 && !out.includes(trimmed)) out.push(trimmed)
    }
  }
  out.sort((a, b) => b.length - a.length)
  return out
}

function containsSecret(text, secrets) {
  if (typeof text !== 'string' || !text) return false
  for (const s of secrets) {
    if (text.includes(s)) return true
  }
  return false
}

// 脱敏：隐藏显式密钥、Bearer 令牌、常见前缀密钥及 kv 凭据，并截断超长文本
function redact(text, secrets = [], maxLen = 120) {
  if (typeof text !== 'string') return ''
  let out = stripControls(text)
  for (const s of secrets) {
    if (s && out.includes(s)) out = out.split(s).join('[已隐藏]')
  }
  out = out
    .replace(/Bearer\s+[^\s,;'"<>]+/gi, 'Bearer [已隐藏]')
    .replace(/\b(?:sk|rk|pk|ak)-[A-Za-z0-9._-]{8,}\b/g, '[已隐藏]')
    .replace(/(?:api[_-]?key|x-api-key|authorization|token|password|passphrase|secret|access[_-]?key)\s*[:=]\s*["']?[^\s,;'"&<>]+/gi, '[已隐藏]')
  if (out.length > maxLen) out = out.slice(0, maxLen) + '…'
  return out
}

// 与 ai.py validate_url 保持一致，不回显原始 URL 防止泄密
function validateBaseUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '请填写接口地址。'
  const url = raw.trim()
  if (url.includes('?') || url.includes('#') || url.includes('\\') || /[\x00-\x20\x7f]/.test(url)) {
    return '接口地址不能包含空白、反斜杠、查询参数或片段。'
  }
  let loc
  try {
    loc = new URL(url)
  } catch {
    return '接口地址格式无效，请填写 HTTPS 地址或本机 HTTP 地址。'
  }
  if (!loc.hostname || loc.username || loc.password || url.includes('@')) {
    return '请勿在接口地址中填写凭据或 @ 符号。'
  }
  if (loc.port === '0') return '接口端口号无效。'
  const local = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' || loc.hostname === '::1' || loc.hostname === '[::1]'
  if (loc.protocol !== 'https:' && !(loc.protocol === 'http:' && local)) {
    return '请填写 HTTPS 接口地址，或本机 HTTP 地址（localhost / 127.0.0.1）。'
  }
  return ''
}

function validateSettings(n) {
  if (!MODES.has(n.mode)) return '请选择有效的决策方式。'
  if (!JUDGES.has(n.judge)) return '请选择有效的判断模型。'
  if (n.mode === 'chat') {
    if (!n.base || !n.model) return '请填写接口地址和模型 ID。'
    const urlErr = validateBaseUrl(n.base)
    if (urlErr) return urlErr
  }
  if (n.mode !== 'server' && n.judge !== 'none' && !n.judgeKey) {
    return '请填写判断模型的独立 API Key。'
  }
  if (n.mode === 'judge' && n.judge === 'none') {
    return '请选择 SubQ Snap 或 TypeSafe Jev。'
  }
  return ''
}

function normalizeSettings(raw) {
  const mode = MODES.has(raw.mode) ? raw.mode : 'chat'
  const judge = mode === 'server' ? 'none' : (JUDGES.has(raw.judge) ? raw.judge : 'none')
  return {
    mode,
    base: mode === 'chat' ? String(raw.base || '').trim() : '',
    model: mode === 'chat' ? String(raw.model || '').trim() : '',
    key: mode === 'chat' ? String(raw.key || '').trim() : '',
    judge,
    judgeModel: judge !== 'none' ? String(raw.judgeModel || '').trim() : '',
    judgeKey: judge !== 'none' ? String(raw.judgeKey || '').trim() : '',
    jsonMode: mode === 'chat' ? Boolean(raw.jsonMode) : true
  }
}

function safeServerError(status, body, secrets) {
  const fallback = {
    400: '请求参数被拒（HTTP 400），请检查模型 ID 或尝试关闭 JSON 格式。',
    401: '鉴权失败（HTTP 401），请检查 API Key。',
    403: '访问被拒绝（HTTP 403），请确认从本机页面发起或检查权限。',
    404: '接口或模型不存在（HTTP 404），请检查地址与模型 ID。',
    413: '请求内容超过上限（HTTP 413），已保留自主分工。',
    429: '已有议事请求处理中或触发限流（HTTP 429），请稍后重试。',
    502: '上游模型服务异常（HTTP 502），已保留自主分工。',
    504: '模型服务响应超时（HTTP 504），请稍后重试。'
  }[status] || ('议事失败（HTTP ' + (Number.isInteger(status) ? status : 'ERR') + '），已保留自主分工。')
  const raw = isPlainObject(body) && typeof body.error === 'string' ? stripControls(body.error) : ''
  if (!raw) return fallback
  // 拦截回显的 HTML、JSON 正文、URL 或敏感词
  if (/[<>{}]|https?:\/\/|researchIntent|researchMemory|authorization|bearer\s|sk-|rk-|api[_-]?key|password|secret|token/i.test(raw)) {
    return fallback
  }
  if (containsSecret(raw, secrets)) return fallback
  return redact(raw, secrets, 100) || fallback
}

// 严格按白名单净化计划对象：禁止模型夹带任何资源修改、命令或未知字段
function sanitizePlan(raw, secrets = [], fallbackSource = '', opts = {}) {
  if (!isPlainObject(raw)) return { ok: false, error: '议案格式无效，已保留自主分工。' }
  if (typeof raw.goal !== 'string') return { ok: false, error: '议案缺少有效目标，已保留自主分工。' }
  const goal = stripControls(raw.goal)
  if (!goal || goal.length > 36) return { ok: false, error: '议案目标不完整，已保留自主分工。' }
  if (containsSecret(goal, secrets)) return { ok: false, error: '议案包含异常敏感信息，已拒绝并保留自主分工。' }

  if (!Array.isArray(raw.days) || raw.days.length !== 3) {
    return { ok: false, error: '议案缺少三日分工，已保留自主分工。' }
  }
  const days = []
  for (const row of raw.days) {
    if (!Array.isArray(row) || row.length !== 4) {
      return { ok: false, error: '议案分工列数异常，已保留自主分工。' }
    }
    let sum = 0
    const cleanRow = []
    for (const v of row) {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 100) {
        return { ok: false, error: '议案分工比例无效，已保留自主分工。' }
      }
      sum += v
      cleanRow.push(v)
    }
    if (sum !== 100) return { ok: false, error: '议案各日比例合计必须为 100%，已保留自主分工。' }
    days.push(cleanRow)
  }

  const plan = { goal, days }
  const vote = raw.vote
  if (vote && Number.isSafeInteger(vote.id) && vote.id>0 && vote.id<=1000000 && [0,1].includes(vote.choice)) {
    plan.vote = {id:vote.id,choice:vote.choice}
  }
  if (typeof raw.hypothesis === 'string') {
    const hyp = stripControls(raw.hypothesis).slice(0, 80)
    if (hyp) {
      if (containsSecret(hyp, secrets)) return { ok: false, error: '议案包含异常敏感信息，已拒绝并保留自主分工。' }
      plan.hypothesis = hyp
    }
  }
  if (isPlainObject(raw.initiative) && POLICIES.has(raw.initiative.policy) && typeof raw.initiative.name === 'string') {
    const name = stripControls(raw.initiative.name)
    if (name && name.length <= 16) {
      if (containsSecret(name, secrets)) return { ok: false, error: '议案包含异常敏感信息，已拒绝并保留自主分工。' }
      plan.initiative = { name, policy: raw.initiative.policy }
    }
  }
  if (typeof raw.stance === 'string' && VILLAGE_STANCES.has(raw.stance) && (!opts.society || opts.allowWar !== false)) plan.stance = raw.stance
  if (!opts.society && typeof raw.enemy === 'string' && ENEMY_STANCES.has(raw.enemy)) plan.enemy = raw.enemy
  if (typeof raw.source === 'string') {
    const src = redact(raw.source, secrets, 32)
    if (src && !containsSecret(raw.source, secrets)) plan.source = src
  }
  if (!plan.source && fallbackSource) plan.source = fallbackSource
  if (typeof raw.warning === 'string') {
    const warn = redact(raw.warning, secrets, 100)
    if (warn && !containsSecret(raw.warning, secrets) && !/[<>{}]|https?:\/\//i.test(warn)) {
      plan.warning = warn
    }
  }
  if (isPlainObject(raw.probabilities)) {
    const probs = {}
    for (const [field, allowed] of Object.entries(PROB_KEYS)) {
      if (opts.society && field === 'enemy') continue
      const dist = raw.probabilities[field]
      if (!isPlainObject(dist)) continue
      const cleanDist = {}
      for (const [k, p] of Object.entries(dist)) {
        if (allowed.has(k) && typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 1) {
          cleanDist[k] = Math.round(p * 1e6) / 1e6
        }
      }
      if (Object.keys(cleanDist).length) probs[field] = cleanDist
    }
    if (Object.keys(probs).length) plan.probabilities = probs
  }
  return { ok: true, plan }
}

function planSignature(day, plan) {
  return [
    day,
    plan.goal,
    plan.days.map(r => r.join(',')).join(';'),
    plan.initiative?.policy || '',
    plan.initiative?.name || '',
    plan.vote ? plan.vote.id + '/' + plan.vote.choice : '',
    plan.stance || '',
    plan.enemy || ''
  ].join('|')
}

async function raceAbort(promise, signal) {
  if (!signal) return await promise
  if (signal.aborted) {
    const e = new Error('aborted')
    e.name = 'AbortError'
    throw e
  }
  return await new Promise((resolve, reject) => {
    const onAbort = () => {
      const e = new Error('aborted')
      e.name = 'AbortError'
      reject(e)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(
      v => { signal.removeEventListener('abort', onAbort); resolve(v) },
      err => { signal.removeEventListener('abort', onAbort); reject(err) }
    )
  })
}

async function readJsonSafe(res, signal) {
  if (typeof res?.text === 'function') {
    const txt = await raceAbort(res.text(), signal)
    if (!txt || !txt.trim()) throw new SyntaxError('empty')
    return JSON.parse(txt)
  }
  if (typeof res?.json === 'function') {
    return await raceAbort(res.json(), signal)
  }
  throw new SyntaxError('no body')
}

function byteLength(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length
  if (typeof Buffer !== 'undefined') return Buffer.byteLength(str, 'utf8')
  return str.length * 3
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined && text !== null) node.textContent = String(text)
  return node
}

function styleCard(node, accentBorder = '#b491585c', bg = '#1c343844') {
  node.style.border = '1px solid ' + accentBorder
  node.style.background = bg
  node.style.borderRadius = '6px'
  node.style.padding = '9px 11px'
  node.style.marginTop = '8px'
  return node
}

function makePill(text, tone = 'stone') {
  const p = el('span', 'sm', text)
  const tones = {
    pine: ['#1e3f38cc', '#7fa89b88', '#a8e3cb'],
    bronze: ['#3e301ecc', '#b49158aa', '#f2d99e'],
    amber: ['#4b311bcc', '#d9925999', '#ffd1a3'],
    red: ['#4a201bcc', '#c96550aa', '#ffc2b5'],
    stone: ['#13242acc', '#7a929955', '#b8cbd0']
  }[tone] || ['#13242acc', '#7a929955', '#b8cbd0']
  p.style.display = 'inline-block'
  p.style.padding = '1px 7px'
  p.style.fontSize = '11px'
  p.style.lineHeight = '1.55'
  p.style.borderRadius = '4px'
  p.style.background = tones[0]
  p.style.border = '1px solid ' + tones[1]
  p.style.color = tones[2]
  p.style.whiteSpace = 'nowrap'
  return p
}

export function council(t, study, modal, toast) {
  const available = isLocalHost()
  const initialMode = hasServerMeta() ? 'server' : 'chat'
  let settings = { mode: initialMode, base: '', model: '', key: '', judge: 'none', judgeModel: '', judgeKey: '', jsonMode: true }
  let intent = ''
  let auto = false
  let next = 0
  let history = []
  let last = null
  let lastPlanKey = ''
  let failure = ''
  let networkNote = ''
  let ready = settings.mode === 'server'


  let configEpoch = 0
  let reqSeq = 0
  let activeReq = null
  let testReq = null
  let offline = !isOnline()
  let bgPaused = isDocHidden()
  let modalView = '' // '' | 'open' | 'config'
  let dialogBound = false

  const npcMode = available && $('meta[name=npc-ai]')?.content
  const stories = ['stories','hybrid'].includes(npcMode)&&!!t.knowledge
  const npc = stories ? createStoryDirector(t,study,{hybrid:npcMode==='hybrid'}) :
    npcMode&&!['stories','hybrid'].includes(npcMode) ? createNpcDirector(t,study,{enabled:npcMode==='auto'}) : null
  const trips = t.field ? createOutingDirector(t,study,()=>ready&&available&&!offline&&isOnline()&&!activeReq&&!testReq?{settings,intent}:null) : null
  if (t.family) bindLessonConfig(t,()=>ready&&available&&!offline&&isOnline()&&!activeReq&&!testReq?{settings}:null)
  // Only the per-person endpoint can start automatically at high speed. The
  // council may chain two providers; outings therefore use local scoring too.
  let rapid=false,spent=false,lastSpeed=1,wasJump=false
  function pace(speed,jumping=false){
    const startJump=jumping&&!wasJump&&lastSpeed===0
    if(speed===1){rapid=false;spent=false}
    else if(speed>1&&(!rapid||startJump)){
      rapid=true
      spent=!!(activeReq||testReq||npc?.status.busy||trips?.status.busy)
    }
    lastSpeed=speed;wasJump=jumping
    if(npc)npc.status.rapid=rapid
  }
  const societyMode = () => Boolean(t.society)
  const ERA_LEVELS = { '旧石器时代': 0, '定居氏族': 1, '农耕村社': 2, '青铜集镇': 3, '城邦联盟': 4, '北境王国': 5, '观星王朝': 5 }
  function societyCanCommandWar() {
    if (!societyMode()) return true
    if (Number.isInteger(t.level)) return t.level >= 2
    if (Number.isInteger(t.society.level)) return t.society.level >= 2
    if (typeof t.society.era === 'string' && t.society.era in ERA_LEVELS) return ERA_LEVELS[t.society.era] >= 2
    return Boolean(t.war)
  }

  function isPlanActive() {
    if (!t.plan || !Array.isArray(t.plan.days)) return false
    const age = t.day - (Number.isInteger(t.plan.start) ? t.plan.start : t.day)
    return age >= 0 && age < 3
  }

  function engineShort(cfg = settings, isReady = ready) {
    if (!isReady) return '自主'
    if (cfg.mode === 'server') {
      if (last?.source && last.mode === 'server') {
        if (/^Pi\b/i.test(last.source)) return 'Pi'
        if (/^(?:Snap|Jev)\b/i.test(last.source)) return last.source.split(' ')[0]
      }
      return hasServerMeta() ? 'Pi/服务端' : '服务端'
    }
    if (cfg.mode === 'judge') {
      return cfg.judge === 'jev' ? '判断·Jev' : '判断·Snap'
    }
    if (cfg.judge === 'subq') return '第三方+Snap'
    if (cfg.judge === 'jev') return '第三方+Jev'
    return '第三方'
  }

  function engineLong() {
    if (!ready) return '自主分工（本地规则）'
    if (settings.mode === 'server') {
      return hasServerMeta() ? 'Pi / 服务端启动配置' : '服务端模式（需启动参数 --pi / --chat / --judge）'
    }
    if (settings.mode === 'judge') {
      return '判断模型 · ' + (JUDGE_LABELS[settings.judge] || settings.judge)
    }
    const modelTag = settings.model ? '（' + redact(settings.model, secretList(settings), 28) + '）' : ''
    const judgeTag = settings.judge !== 'none' ? ' + ' + (JUDGE_LABELS[settings.judge] || settings.judge) : ''
    return '第三方模型' + modelTag + judgeTag
  }

  function liveReserves() {
    const directed = [0, 0, 0, 0, 0]
    const workers = [0, 0, 0, 0, 0]
    if (Array.isArray(t.people)) {
      const now = Number(t.time) || 0
      for (const p of t.people) {
        if (!p || !Number.isInteger(p.job) || p.job < 0 || p.job > 4) continue
        workers[p.job]++
        if ((Number(p.until) || 0) > now) directed[p.job]++
      }
      return {
        total: t.people.length,
        workers,
        directed,
        directedTotal: directed.reduce((a, b) => a + b, 0)
      }
    }
    const snap = typeof t.snapshot === 'function' ? t.snapshot() : null
    const w = Array.isArray(snap?.workers) ? snap.workers : [0, 0, 0, 0, 0]
    const d = Array.isArray(snap?.directed) ? snap.directed : [0, 0, 0, 0, 0]
    for (let i = 0; i < 5; i++) {
      workers[i] = Number(w[i]) || 0
      directed[i] = Number(d[i]) || 0
    }
    const total = Number(snap?.population) || workers.reduce((a, b) => a + b, 0)
    return { total, workers, directed, directedTotal: directed.reduce((a, b) => a + b, 0) }
  }

  function emergencyOverrideReason() {
    if (!t.pending && Number.isFinite(t.ritual) && Number.isFinite(t.need) && t.ritual >= t.need) {
      if ((Number(t.food) || 0) < (Number(t.cost) || 0) + 5) return '筹祭补粮优先，暂缓执行议案权重'
      if ((Number(t.wood) || 0) < 4) return '筹祭补木优先，暂缓执行议案权重'
    }
    const pop = Array.isArray(t.people) ? t.people.length : (Number(t.count) || 0)
    if (pop > 0 && (Number(t.food) || 0) < pop * 0.38) {
      return '口粮告急，优先采粮（暂缓议案权重）'
    }
    return ''
  }

  function badge() {
    if (activeReq) return '议事中 · ' + engineShort()
    if (offline) return '离线 · 自主分工'
    if (npc?.status.busy) return npc.status.scope==='settlement'?'聚落商议中':npc.status.scope==='person'?'听取个人心愿':'逐人调度 · '+npc.status.batch+' 人'
    if (trips?.status.busy) return '外出 AI · 选择族人'
    if (rapid&&(npc?.status.enabled||auto||trips?.status.enabled))return !spent&&npc?.status.enabled&&!npc.status.localFast?'快速推演 · 至多 1 批':'快速推演 · 本地判断'
    if (trips?.status.enabled && !auto) return '个人 AI · 已用 '+trips.status.used+' 次'
    if (auto) return '自动·' + engineShort()
    if (npc?.status.enabled) {
      const s=npc.status
      return (s.goals?'意愿与议案 · ':'逐人调度 · ')+s.used
    }
    if (isPlanActive()) return '议案·' + (t.plan.initiative?.name || t.plan.source || engineShort())
    if (ready) return '召集议事 · ' + engineShort()
    return '村落议事 · 自主分工'
  }

  function cancelActive(reason = 'cancel', notify = false) {
    if (!activeReq) return false
    const req = activeReq
    activeReq = null
    req.abortReason = reason
    try { req.controller.abort() } catch {}
    if (notify) {
      failure = reason === 'offline' ? '网络已断开，已取消当前议事并保留自主分工。' : ''
      if (reason === 'cancel') toast('已取消本次议事，保持自主分工')
    }
    refreshIfOpen()
    return true
  }

  function cancelTest() {
    if (!testReq) return
    const req = testReq
    testReq = null
    req.abortReason = 'cancel'
    try { req.controller.abort() } catch {}
  }

  function refreshIfOpen() {
    if (modalView === 'open' && isDialogOpen() && $('#net')) {
      renderPanel()
    }
  }

  function bindLifecycle() {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('offline', () => {
        offline = true
        trips?.cancel()
        npc?.cancel()
        networkNote = '网络已断开，已暂停发起新议事，村民保持自主分工。'
        if (activeReq) cancelActive('offline', true)
        if (testReq) cancelTest()
        refreshIfOpen()
      })
      window.addEventListener('online', () => {
        const wasOffline = offline
        offline = false
        if (wasOffline) {
          networkNote = '网络已恢复，可点击「议事一次」或重新开启自动议事。'
          toast('网络已恢复，议事会待命中')
        }
        refreshIfOpen()
      })
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        const hidden = isDocHidden()
        if (hidden) {
          bgPaused = true
          trips?.cancel()
          npc?.cancel()
        } else {
          bgPaused = false
          refreshIfOpen()
        }
      })
    }
  }
  bindLifecycle()

  function ensureDialogCloseHook() {
    const dlg = $('#dialog')
    if (!dialogBound && dlg && typeof dlg.addEventListener === 'function') {
      dialogBound = true
      dlg.addEventListener('close', () => {
        if (!dlg.open) {
          modalView = ''
          cancelTest()
        }
      })
    }
  }

  function buildPayload(snap, cfg, curIntent, curHistory) {
    const payload = {
      ...snap,
      researchIntent: String(curIntent || '').slice(0, 180),
      researchMemory: Array.isArray(curHistory) ? curHistory.slice(-MAX_MEMORY) : [],
      settings: cfg
    }
    let body = JSON.stringify(payload)
    if (byteLength(body) > MAX_BODY_BYTES && payload.researchMemory.length) {
      payload.researchMemory = payload.researchMemory.slice(-1)
      body = JSON.stringify(payload)
    }
    if (byteLength(body) > MAX_BODY_BYTES) {
      payload.researchMemory = []
      body = JSON.stringify(payload)
    }
    if (byteLength(body) > MAX_BODY_BYTES) {
      return { ok: false, error: '当前村况数据超过 24 KiB 上限，无法发送请求。' }
    }
    return { ok: true, body }
  }

  async function ask(opts = {}) {
    if (activeReq) return
    if (!available) { toast('请先在电脑端本地启动页打开模型设置'); return }
    if (!ready) { toast('请先在电脑端打开模型设置'); return }
    if (offline || !isOnline()) {
      offline = true
      networkNote = '当前处于离线状态，已保留村民自主分工。'
      failure = networkNote
      toast(networkNote)
      refreshIfOpen()
      return
    }
    const fromAuto = Boolean(opts && opts.fromAuto)
    const snap = t.snapshot()
    const reqSettings = normalizeSettings(settings)
    const reqIntent = intent
    const reqHistory = history.slice(-MAX_MEMORY)
    const reqSecrets = secretList(reqSettings)
    const packed = buildPayload(snap, reqSettings, reqIntent, reqHistory)
    if (!packed.ok) {
      auto = false
      failure = packed.error
      toast(failure)
      refreshIfOpen()
      return
    }

    // 避免与配置连通测试同时争用 Python 端单并发锁
    cancelTest()

    const myId = ++reqSeq
    const myEpoch = configEpoch
    const controller = new AbortController()
    const req = {
      id: myId,
      epoch: myEpoch,
      mode: reqSettings.mode,
      judge: reqSettings.judge,
      controller,
      abortReason: null,
      startedAt: Date.now(),
      requestDay: snap.day,
      seed: snap.seed,
      kind: 'plan'
    }
    activeReq = req
    failure = ''
    networkNote = ''
    const timer = setTimeout(() => {
      if (activeReq && activeReq.id === myId) {
        req.abortReason = 'timeout'
        try { controller.abort() } catch {}
      }
    }, REQUEST_TIMEOUT_MS)

    const isCurrent = () => activeReq !== null && activeReq.id === myId && myEpoch === configEpoch
    const fail = msg => {
      if (!isCurrent()) return
      auto = false
      failure = redact(msg, reqSecrets, 120) || '模型未响应，村民已恢复自主分工。'
      toast(failure)
      study.record(t, 'unavailable', { requested: snap.day, action: 'local policy' })
    }

    refreshIfOpen()
    try {
      const res = await raceAbort(fetch('/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: packed.body,
        signal: controller.signal
      }), controller.signal)
      if (!isCurrent()) return
      if (t.seed !== undefined && req.seed !== undefined && t.seed !== req.seed) return

      let rawBody
      try {
        rawBody = await readJsonSafe(res, controller.signal)
      } catch (parseErr) {
        if (!isCurrent()) return
        if (parseErr?.name === 'AbortError' || req.abortReason) throw parseErr
        if (!res.ok) { fail(safeServerError(res.status, null, reqSecrets)); return }
        fail('模型服务返回了非 JSON 内容，已保留自主分工。')
        return
      }
      if (!isCurrent()) return
      if (t.seed !== undefined && req.seed !== undefined && t.seed !== req.seed) return

      if (!res.ok) {
        fail(safeServerError(res.status, rawBody, reqSecrets))
        return
      }

      if (t.day < snap.day) {
        fail('世界时间已重置，已忽略过期议案。')
        return
      }
      if (t.day - snap.day > MAX_STALE_DAYS) {
        fail('议案已过期（超过 ' + MAX_STALE_DAYS + ' 天），保留自主分工。请在 1× 下议事。')
        return
      }

      const checked = sanitizePlan(rawBody, reqSecrets, engineShort(reqSettings, true), { society: societyMode(), allowWar: societyCanCommandWar() })
      if (!checked.ok) {
        fail(checked.error)
        return
      }
      const plan = checked.plan
      if (plan.vote) {
        if (plan.vote.id !== snap.society?.meeting?.id || plan.vote.id !== t.society?.issue?.id) delete plan.vote
      }
      const sig = planSignature(snap.day, plan)

      // 相同日期相同内容的重复议案不重复写入日志、记忆和研究事件
      if (isPlanActive() && t.plan.start === t.day && sig === lastPlanKey) {
        next = Math.max(next, t.day + 3)
        toast('议案与当前执行方案相同，已继续沿用。')
        return
      }

      const adopted = t.adopt(plan)
      if (!adopted) {
        fail('议案不完整，保留自主分工。')
        return
      }

      const applied = societyMode() ? {
        stance: t.war?.stance || 'guard',
        source: t.war?.source || 'local'
      } : {
        stance: t.war?.stance || 'guard',
        enemy: t.war?.enemy || 'demand',
        source: t.war?.source || 'local'
      }
      const conflictNote = (plan.stance && applied.source === 'player' && plan.stance !== applied.stance)
        ? '（已保留你的战令）'
        : ''
      lastPlanKey = sig
      last = {
        ...plan,
        applied,
        mode: reqSettings.mode,
        judge: reqSettings.judge,
        modelLabel: reqSettings.mode === 'chat' ? redact(reqSettings.model, reqSecrets, 28) : '',
        requestDay: snap.day,
        adoptedDay: t.day,
        ageDays: Math.max(0, t.day - snap.day),
        blockedStance: Boolean(conflictNote)
      }
      study.record(t, 'plan', {
        ...plan,
        applied,
        requestDay: snap.day,
        modelId: reqSettings.mode === 'chat' ? reqSettings.model : reqSettings.mode,
        judge: reqSettings.judge,
        judgeId: reqSettings.judgeModel,
        belief: reqIntent
      })
      history.push({
        day: snap.day,
        food: snap.food,
        wood: snap.wood,
        population: snap.population,
        forest: snap.forestPercent,
        integrity: snap.war?.integrity,
        relation: snap.war?.relation,
        bossKills: snap.war?.bossKills,
        applied,
        goal: plan.goal,
        initiative: plan.initiative,
        hypothesis: plan.hypothesis
      })
      history = history.slice(-MAX_MEMORY)
      next = t.day + 3
      toast((plan.initiative && plan.initiative.policy !== 'none' ? plan.initiative.name + ' · ' : '议案通过 · ') + plan.goal + conflictNote)
      if (plan.warning) t.log(plan.warning)
    } catch {
      if (!isCurrent()) return
      if (req.abortReason === 'timeout') {
        fail('模型请求超时（55 秒），村民已恢复自主分工。')
      } else if (req.abortReason === 'offline' || !isOnline()) {
        offline = true
        fail('网络已断开，村民已恢复自主分工。')
      } else if (req.abortReason === 'cancel' || req.abortReason === 'switch' || req.abortReason === 'forget') {
        return
      } else {
        fail('模型未响应，村民已恢复自主分工。')
      }
    } finally {
      clearTimeout(timer)
      if (activeReq && activeReq.id === myId) activeReq = null
      refreshIfOpen()
    }
  }

  function renderStatusBanner(container) {
    const activePlan = isPlanActive()
    const override = activePlan ? emergencyOverrideReason() : ''
    const box = styleCard(el('div'), activePlan ? '#7fa89b77' : '#b491584d', '#0d2026cc')
    const top = el('div', 'row spread')
    top.style.flexWrap = 'wrap'
    top.style.gap = '6px'

    const left = el('div', 'row')
    left.style.flexWrap = 'wrap'
    left.style.gap = '6px'
    left.append(makePill('当前引擎 · ' + engineLong(), ready ? 'bronze' : 'stone'))
    if (societyMode() && ready) left.append(makePill('模型支持本族议题', 'pine'))

    if (activeReq) {
      left.append(makePill('议事中 · 等待响应', 'bronze'))
    } else if (activePlan && override) {
      left.append(makePill('应急接管中', 'amber'))
    } else if (activePlan) {
      const dayIdx = Math.min(3, Math.max(1, t.day - t.plan.start + 1))
      const leftDays = Math.max(1, 3 - (t.day - t.plan.start))
      left.append(makePill('执行中 · 第 ' + dayIdx + '/3 天（余 ' + leftDays + ' 天）', 'pine'))
    } else if (last) {
      left.append(makePill('已回退自主分工', 'stone'))
    } else {
      left.append(makePill('自主分工运行中', 'pine'))
    }

    if (auto) left.append(makePill('自动议事', 'bronze'))
    if (offline) left.append(makePill('离线', 'red'))
    if (bgPaused) left.append(makePill('后台暂停自动议事', 'amber'))
    if (isGamePaused()) left.append(makePill('游戏已暂停', 'stone'))
    top.append(left)

    if (activeReq) {
      const cancelBtn = el('button', 'outline sm', '取消议事')
      cancelBtn.id = 'cancelAsk'
      cancelBtn.style.marginTop = '0'
      cancelBtn.style.padding = '2px 8px'
      cancelBtn.style.flex = 'none'
      cancelBtn.onclick = () => cancelActive('cancel', true)
      top.append(cancelBtn)
    }
    box.append(top)

    if (!ready && activePlan) {
      const note = el('div', 'sm t', '已切回自主模式，当前这份三日议案将在到期后自动回退自主分工。')
      note.style.marginTop = '6px'
      box.append(note)
    }
    if (override) {
      const note = el('div', 'sm gold', '暂未按议案比例分配：' + override)
      note.style.marginTop = '6px'
      box.append(note)
    }
    if (last && !activePlan) {
      const note = el('div', 'sm t', '上一份三日议案已结束或被替换，村民当前已回退为自主分工。')
      note.style.marginTop = '6px'
      box.append(note)
    }
    container.append(box)
  }

  function renderPlanGrid(container) {
    const activePlan = isPlanActive()
    const days = activePlan ? t.plan.days : (last?.days || null)
    const dayIdx = activePlan ? Math.min(2, Math.max(0, t.day - t.plan.start)) : -1
    const live = liveReserves()
    const fallbackWeights = Array.isArray(t.needs) && t.needs.length >= 4 ? t.needs : null

    const card = styleCard(el('div'), '#b491584d', '#13272d88')
    const head = el('div', 'row spread')
    head.append(el('b', 'sm', activePlan ? '未来三天各工种计划与当前保留' : '当前自主分工与玩家保留'))
    const summary = el('span', 'sm t', '总 ' + live.total + ' · 自由 ' + (live.total - live.directedTotal) + ' · 保留 ' + live.directedTotal)
    summary.style.fontVariantNumeric = 'tabular-nums'
    head.append(summary)
    card.append(head)

    const grid = el('div')
    grid.style.display = 'grid'
    grid.style.gridTemplateColumns = days ? '48px repeat(3,1fr) 58px' : '54px 1fr 64px'
    grid.style.gap = '4px 6px'
    grid.style.marginTop = '7px'
    grid.style.fontSize = '12px'
    grid.style.alignItems = 'center'
    grid.style.fontVariantNumeric = 'tabular-nums'

    const addCell = (txt, opts = {}) => {
      const c = el('div', opts.cls || '', txt)
      c.style.textAlign = opts.align || 'center'
      c.style.padding = '2px 4px'
      c.style.borderRadius = '3px'
      if (opts.color) c.style.color = opts.color
      if (opts.bg) c.style.background = opts.bg
      if (opts.border) c.style.border = opts.border
      grid.append(c)
    }

    if (days) {
      addCell('工种', { align: 'left', color: '#a8bec3' })
      for (let d = 0; d < 3; d++) {
        const isToday = d === dayIdx
        addCell(isToday ? '第' + (d + 1) + '天·今' : '第' + (d + 1) + '天', {
          color: isToday ? '#ffda8b' : '#a8bec3',
          bg: isToday ? '#7d5f2c44' : '',
          border: isToday ? '1px solid #d4b06b66' : ''
        })
      }
      addCell('保留人数', { align: 'right', color: '#e4cb96' })
      for (let j = 0; j < 4; j++) {
        addCell(JOB_LABELS[j], { align: 'left', color: '#e6dfd0' })
        for (let d = 0; d < 3; d++) {
          const isToday = d === dayIdx
          const pct = Number(days[d]?.[j]) || 0
          addCell(pct + '%', {
            color: isToday ? '#ffefc7' : '#c0d1d4',
            bg: isToday ? '#2a454966' : '#0a191f66'
          })
        }
        const held = live.directed[j]
        addCell(held > 0 ? held + ' 人' : '0', {
          align: 'right',
          color: held > 0 ? '#ffd88f' : '#80969c'
        })
      }
    } else {
      addCell('工种', { align: 'left', color: '#a8bec3' })
      addCell('当前在岗 / 自主权重', { align: 'left', color: '#a8bec3' })
      addCell('保留人数', { align: 'right', color: '#e4cb96' })
      for (let j = 0; j < 4; j++) {
        addCell(JOB_LABELS[j], { align: 'left', color: '#e6dfd0' })
        const wText = fallbackWeights ? live.workers[j] + ' 人（' + Math.round(fallbackWeights[j]) + '%）' : live.workers[j] + ' 人'
        addCell(wText, { align: 'left', color: '#c0d1d4', bg: '#0a191f66' })
        const held = live.directed[j]
        addCell(held > 0 ? held + ' 人' : '0', {
          align: 'right',
          color: held > 0 ? '#ffd88f' : '#80969c'
        })
      }
    }
    card.append(grid)

    if (live.directed[4] > 0) {
      const rally = el('div', 'sm gold', '另有玩家保留「集结」' + live.directed[4] + ' 人（不参与三日分工调配）。')
      rally.style.marginTop = '5px'
      card.append(rally)
    }

    const actual = el('div', 'sm t', '当前在岗：采粮 ' + live.workers[0] + ' · 伐木 ' + live.workers[1] + ' · 营建 ' + live.workers[2] + ' · 供奉 ' + live.workers[3] + (live.workers[4] ? ' · 集结 ' + live.workers[4] : ''))
    actual.style.marginTop = '6px'
    card.append(actual)
    container.append(card)
  }

  function renderReasonAndConflict(container) {
    const activePlan = isPlanActive()
    const war = t.war || null
    const nowTime = Number(war?.time) || Number(t.time) || 0
    const manualWarActive = Boolean(war && (Number(war.manualUntil) || 0) > nowTime)
    const truceActive = Boolean(war && (Number(war.truceUntil) || 0) > nowTime)

    const shown = last || (activePlan ? {
      goal: t.plan.goal,
      days: t.plan.days,
      initiative: t.plan.initiative,
      hypothesis: t.plan.hypothesis,
      stance: t.plan.stance,
      enemy: t.plan.enemy,
      source: t.plan.source,
      probabilities: t.plan.probabilities,
      warning: t.plan.warning
    } : null)

    if (shown) {
      const box = styleCard(el('div', 'councilHistory'), '#7fa89b44', '#1c343836')
      const titleRow = el('div', 'row spread')
      titleRow.append(el('b', 'sm', activePlan ? '模型为什么这样分工' : '上次议案记录'))
      const srcLabel = shown.source || engineShort()
      const dayInfo = Number.isInteger(shown.requestDay)
        ? ' · 第 ' + shown.requestDay + ' 天' + (shown.ageDays > 0 ? '（延迟 ' + shown.ageDays + ' 天采纳）' : '')
        : ''
      titleRow.append(el('span', 'sm t', '来源：' + srcLabel + dayInfo))
      box.append(titleRow)

      const addLine = (label, value, color = '#d6d4c8') => {
        const line = el('div', 'sm')
        line.style.marginTop = '4px'
        line.style.lineHeight = '1.55'
        const k = el('span', 't', label + '　')
        const v = el('span', '', value)
        v.style.color = color
        line.append(k, v)
        box.append(line)
      }

      addLine('决策目标', shown.goal, '#ffefc7')
      if (shown.initiative && TERMS[shown.initiative.policy]) {
        addLine('推行制度', '「' + shown.initiative.name + '」' + TERMS[shown.initiative.policy], '#b7e5d0')
      }
      if (shown.hypothesis) {
        addLine('预期假设', shown.hypothesis, '#d8d6ca')
      }
      if (shown.probabilities && isPlainObject(shown.probabilities)) {
        const parts = []
        if (shown.probabilities.pick) {
          const topPick = Object.entries(shown.probabilities.pick).sort((a, b) => b[1] - a[1])[0]
          if (topPick) parts.push('方案「' + (PICK_LABELS[topPick[0]] || topPick[0]) + '」' + Math.round(topPick[1] * 100) + '%')
        }
        if (shown.probabilities.stance) {
          const topStance = Object.entries(shown.probabilities.stance).sort((a, b) => b[1] - a[1])[0]
          if (topStance) parts.push('村落' + (TACTICS[topStance[0]] || topStance[0]) + ' ' + Math.round(topStance[1] * 100) + '%')
        }
        if (!societyMode() && shown.probabilities.enemy) {
          const topEnemy = Object.entries(shown.probabilities.enemy).sort((a, b) => b[1] - a[1])[0]
          if (topEnemy) parts.push('烬旗部' + (TACTICS[topEnemy[0]] || topEnemy[0]) + ' ' + Math.round(topEnemy[1] * 100) + '%')
        }
        if (parts.length) addLine('判断置信', parts.join(' · '), '#e4cb96')
      }
      if (shown.warning) {
        addLine('复核提示', shown.warning, '#ffd1a3')
      }
      container.append(box)
    }

    if (war) {
      const warBox = styleCard(el('div'), manualWarActive ? '#d9925977' : '#b491583d', '#102026aa')
      const curStance = TACTICS[war.stance] || '自主'
      const curSrc = SOURCE_LABELS[war.source] || '自主判断'
      if (societyMode()) {
        warBox.append(el('div', 'sm', '当前本族策略：「' + curStance + '」（' + curSrc + '）'))
        if (shown && shown.stance) {
          const propLine = el('div', 'sm t', '议案拟定本族策略：' + (TACTICS[shown.stance] || '未指定'))
          propLine.style.marginTop = '3px'
          warBox.append(propLine)
        }
        const rivals = t.snapshot().society?.rivals || []
        for (const r of rivals) {
          if (!isPlainObject(r)) continue
          const who = typeof r.god === 'string' && r.god ? r.god : '敌神'
          const action = typeof r.action === 'string' && r.action ? redact(r.action, [], 80) : ''
          if (action) {
            const line = el('div', 'sm t', who + '动向：' + action)
            line.style.marginTop = '3px'
            warBox.append(line)
          }
        }
        if (manualWarActive) {
          const conflict = shown?.stance && shown.stance !== war.stance
          const msg = conflict
            ? '玩家战令优先：已保留你的「' + curStance + '」，未采用模型建议的「' + (TACTICS[shown.stance] || shown.stance) + '」。'
            : '玩家战令生效中：模型议案不会覆盖你的边境指令。'
          const note = el('div', 'sm gold', msg)
          note.style.marginTop = '3px'
          warBox.append(note)
        }
        if (truceActive) {
          const left = Math.max(0, Math.ceil(war.truceUntil - nowTime))
          const note = el('div', 'sm mint', '停战约定生效中（余 ' + left + ' 秒），本族暂不主动出击。')
          note.style.marginTop = '3px'
          warBox.append(note)
        }
      } else {
        const curEnemy = TACTICS[war.enemy] || '自主'
        warBox.append(el('div', 'sm', '当前生效策略：村落「' + curStance + '」（' + curSrc + '） · 烬旗部「' + curEnemy + '」'))
        if (shown && (shown.stance || shown.enemy)) {
          const propLine = el('div', 'sm t', '议案拟定策略：村落' + (TACTICS[shown.stance] || '未指定') + ' · 烬旗部' + (TACTICS[shown.enemy] || '未指定'))
          propLine.style.marginTop = '3px'
          warBox.append(propLine)
        }
        if (manualWarActive) {
          const conflict = shown?.stance && shown.stance !== war.stance
          const msg = conflict
            ? '玩家战令优先：已保留你的「' + curStance + '」，未采用模型建议的「' + (TACTICS[shown.stance] || shown.stance) + '」。'
            : '玩家战令生效中：模型议案不会覆盖你的边境指令。'
          const note = el('div', 'sm gold', msg)
          note.style.marginTop = '3px'
          warBox.append(note)
        }
        if (truceActive) {
          const left = Math.max(0, Math.ceil(war.truceUntil - nowTime))
          const note = el('div', 'sm mint', '停战约定生效中（余 ' + left + ' 秒），烬旗部暂不改变。')
          note.style.marginTop = '3px'
          warBox.append(note)
        }
      }
      container.append(warBox)
    }
  }

  function renderPanel() {
    const net = $('#net')
    if (!net) return
    net.replaceChildren()
    net.style.maxHeight = '54vh'
    net.style.overflowY = 'auto'
    net.style.paddingRight = '3px'

    renderStatusBanner(net)
    if(npc){
      const s=npc.status
      const activity=s.goals?'个人 '+s.personal+' · 议案 '+s.settlements+' · 开工 '+s.started:'回复 '+s.reviewed+' 人次 · 换岗 '+s.adopted+' 人次'
      const detail=styleCard(el('p','sm',(s.goals?'意愿与议案':'逐人调度')+' · '+(s.enabled?'开':'关')+'　已用 '+s.used+' 次 · '+activity), '#c9a25f66','#102936')
      if(s.note)detail.append(el('div','sm',s.note))
      net.append(detail)
    }
    if (networkNote) {
      const p = styleCard(el('p', 'sm', networkNote), offline ? '#c9655088' : '#7fa89b77', offline ? '#3a1a1788' : '#18332f88')
      p.style.margin = '8px 0 0'
      p.style.color = offline ? '#ffc2b5' : '#a8e3cb'
      net.append(p)
    }
    if (failure && failure !== networkNote) {
      const p = styleCard(el('p', 'sm', failure), '#c9655088', '#3a1a1788')
      p.style.margin = '8px 0 0'
      p.style.color = '#ffc2b5'
      net.append(p)
    }
    renderPlanGrid(net)
    renderReasonAndConflict(net)

    const foot = el('div', 'sm t', '研究记录与完整轨迹请在「世界菜单 → 导出世界纪年 JSON」查看。')
    foot.style.marginTop = '8px'
    net.append(foot)

    if (auto) {
      const b = el('button', 'outline', '暂停自动议事')
      b.id = 'pauseAuto'
      b.style.width = '100%'
      b.style.marginTop = '8px'
      b.onclick = () => { auto = false; open() }
      net.append(b)
    }

    const askBtn = $('#ask')
    if (askBtn) askBtn.disabled = !available || !ready || offline || Boolean(activeReq)
  }

  function open() {
    ensureDialogCloseHook()
    modal(societyMode() ? OPEN_HTML_SOCIETY : OPEN_HTML)
    modalView = 'open'
    renderPanel()
    const optBtn = $('#options')
    const askBtn = $('#ask')
    if (optBtn) optBtn.onclick = configure
    if (askBtn) {
      askBtn.onclick = () => {
        const dlg = $('#dialog')
        if (dlg?.close) dlg.close()
        ask()
      }
    }
  }

  async function runConfigTest(formReader) {
    const errEl = $('#error')
    const outEl = $('#testResult')
    const setErr = s => { if (errEl) errEl.textContent = s }
    const setOut = (s, color = '#b8cbd0') => {
      if (!outEl) return
      outEl.textContent = s
      outEl.style.color = color
    }
    setErr('')
    if (!available) return setOut('当前为离线文件，请在本地启动页测试配置。', '#ffd1a3')
    if (offline || !isOnline()) return setOut('当前网络不可用，无法进行连通测试。', '#ffc2b5')
    if (activeReq) return setOut('已有正式议事请求正在处理，请稍候或先取消后再测试。', '#ffd1a3')

    const { draft } = formReader()
    const checkErr = validateSettings(draft)
    if (checkErr) {
      setErr(checkErr)
      return setOut('配置校验未通过，未发送测试请求。', '#ffc2b5')
    }
    const cleanCfg = normalizeSettings(draft)
    const packed = buildPayload(t.snapshot(), cleanCfg, $('#belief')?.value?.trim() || '', [])
    if (!packed.ok) return setOut(packed.error, '#ffc2b5')

    cancelTest()
    const myEpoch = configEpoch
    const testSecrets = secretList(cleanCfg)
    const controller = new AbortController()
    const req = { controller, abortReason: null }
    testReq = req
    const started = Date.now()
    const timer = setTimeout(() => {
      if (testReq === req) {
        req.abortReason = 'timeout'
        try { controller.abort() } catch {}
      }
    }, TEST_TIMEOUT_MS)
    const testBtn = $('#testConfig')
    if (testBtn) testBtn.disabled = true
    setOut('正在检查连通性与返回格式（不改动当前村落计划）…', '#e4cb96')

    try {
      const res = await raceAbort(fetch('/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: packed.body,
        signal: controller.signal
      }), controller.signal)
      if (testReq !== req || myEpoch !== configEpoch || modalView !== 'config') return
      let rawBody
      try {
        rawBody = await readJsonSafe(res, controller.signal)
      } catch (parseErr) {
        if (testReq !== req || modalView !== 'config') return
        if (parseErr?.name === 'AbortError' || req.abortReason) throw parseErr
        if (!res.ok) return setOut(safeServerError(res.status, null, testSecrets), '#ffc2b5')
        return setOut('服务返回了非 JSON 内容，请检查接口地址与 JSON 格式设置。', '#ffc2b5')
      }
      if (testReq !== req || myEpoch !== configEpoch || modalView !== 'config') return
      if (!res.ok) return setOut(safeServerError(res.status, rawBody, testSecrets), '#ffc2b5')
      const checked = sanitizePlan(rawBody, testSecrets, engineShort(cleanCfg, true), { society: societyMode(), allowWar: societyCanCommandWar() })
      if (!checked.ok) return setOut('已连通，但返回计划未通过校验：' + checked.error, '#ffd1a3')
      const ms = Math.max(0.1, Math.round((Date.now() - started) / 100) / 10)
      const warn = checked.plan.warning ? ' · ' + checked.plan.warning : ''
      setOut('连通正常（' + ms + 's）· 来源：' + (checked.plan.source || engineShort(cleanCfg, true)) + ' · 已验证受限计划格式，未应用到村落。' + warn, '#a8e3cb')
    } catch {
      if (testReq !== req || modalView !== 'config') return
      if (req.abortReason === 'timeout') setOut('测试请求超时（20 秒），请检查地址、网络或服务状态。', '#ffc2b5')
      else if (req.abortReason === 'cancel') return
      else setOut('无法连接到模型服务，请检查本地启动窗口与接口配置。', '#ffc2b5')
    } finally {
      clearTimeout(timer)
      if (testReq === req) testReq = null
      const btn = $('#testConfig')
      if (btn) btn.disabled = false
    }
  }

  function configure() {
    ensureDialogCloseHook()
    if (!available) {
      modal(OFFLINE_HTML)
      modalView = 'config'
      return
    }
    cancelTest()
    const configHtml = societyMode()
      ? CONFIG_HTML.replace('只用决策模型 · 分工与双方策略', '只用决策模型 · 本族分工与议题')
      : CONFIG_HTML
    modal(trips?configHtml.replace('<div class="row spread"><label class="inline"><input id="repeat"', VISIT_HTML+'<div class="row spread"><label class="inline"><input id="repeat"'):configHtml)
    const fields=$('#configScroll')
    if(fields?.prepend){
      const section=document.createElement('section')
      fields.prepend(section)
      mountNpcPanel(section,npc)
    }
    if(trips && $('#personalAI')){
      $('#personalAI').checked=trips.status.enabled

      $('#visitBudget').textContent='已用 '+trips.status.used+' 次。两次请求至少间隔 45 秒。每次向所选模型发送物资、天气、信念和候选人的编号、特质与技能，可能计费。'
    }
    modalView = 'config'

    const scroll = $('#configScroll')
    if (scroll) {
      scroll.style.maxHeight = '64vh'
      scroll.style.overflowY = 'auto'
      scroll.style.paddingRight = '3px'
    }

    const inputs = ['mode', 'base', 'key', 'model', 'judge', 'judgeKey', 'judgeModel']
    for (const k of inputs) {
      const node = $('#' + k)
      if (node) node.value = settings[k]
    }
    if ($('#belief')) $('#belief').value = intent
    if ($('#repeat')) $('#repeat').checked = auto

    if ($('#jsonMode')) $('#jsonMode').checked = settings.jsonMode

    const show = () => {
      const m = $('#mode')?.value || 'chat'
      if ($('#chatFields')) $('#chatFields').hidden = m !== 'chat'
      if ($('#judgeFields')) $('#judgeFields').hidden = m === 'server'
      if (m === 'judge' && $('#judge')?.value === 'none') $('#judge').value = 'subq'
      if ($('#second')) $('#second').hidden = ($('#judge')?.value || 'none') === 'none'
    }
    if ($('#mode')) $('#mode').onchange = show
    if ($('#judge')) $('#judge').onchange = show
    show()

    if ($('#mode')?.value === 'server' && !hasServerMeta() && $('#testResult')) {
      $('#testResult').textContent = '提示：未检测到 PCVR 启动器注入的参数标记；若通过 ai.py --pi / --chat / --judge 直接启动可点击「测试当前配置」验证。'
      $('#testResult').style.color = '#ffd1a3'
    }

    const readForm = () => {
      const draft = Object.fromEntries(inputs.map(k => [k, String($('#' + k)?.value || '').trim()]))
      draft.jsonMode = Boolean($('#jsonMode')?.checked)

      return { draft }
    }

    if ($('#testConfig')) $('#testConfig').onclick = () => runConfigTest(readForm)

    // 允许在请求卡住时随时切换或断开，立刻中止旧请求并递增配置纪元
    if ($('#forget')) {
      $('#forget').onclick = () => {
        configEpoch++
        cancelTest()
        cancelActive('forget', false)
        trips?.configure(false)
        npc?.configure(false)
        auto = false
        ready = false
        settings = { mode: 'chat', base: '', model: '', key: '', judge: 'none', judgeKey: '', judgeModel: '', jsonMode: true }
        failure = ''
        networkNote = ''
        intent = ''
        history = []
        last = null
        lastPlanKey = ''
        modalView = ''
        const dlg = $('#dialog')
        if (dlg?.close) dlg.close()
        toast('已切回本地模拟，当前议案到期后结束')
      }
    }

    if ($('#apply')) {
      $('#apply').onclick = () => {
        const { draft } = readForm()
        const err = s => { if ($('#error')) $('#error').textContent = s }
        const checkErr = validateSettings(draft)
        if (stories && !ready && !draft.base && !draft.key && !draft.model && draft.mode==='chat') {

          npc.configure(!!$('#npcAI')?.checked)
          modalView='';$('#dialog')?.close();toast('已更新族人推演设置');return
        }
        if (checkErr) return err(checkErr)

        const npcEnabled=Boolean($('#npcAI')?.checked)


        const personal = Boolean($('#personalAI')?.checked)

        const n = normalizeSettings(draft)
        const engineChanged = n.mode !== settings.mode || n.judge !== settings.judge || n.model !== settings.model || n.base !== settings.base
        configEpoch++
        cancelTest()
        cancelActive('switch', false)
        if (engineChanged) {
          last = null
          lastPlanKey = ''
          history = []
        }
        settings = n
        intent = String($('#belief')?.value || '').trim().slice(0, 180)
        npc?.configure(npcEnabled)
        if(npc)npc.status.localFast=stories||($('#npcLocalFast')?.checked??npc.status.localFast)
        trips?.configure(personal)
        auto = Boolean($('#repeat')?.checked)


        ready = true
        next = t.day
        failure = ''
        modalView = ''
        const dlg = $('#dialog')
        if (dlg?.close) dlg.close()
        toast(npc&&npcEnabled?'已应用设置 · 族人调度已开启':personal?(auto?'已开启个人 AI 与自动议事':'个人 AI 已开启 · 日常分工照旧'):auto ? '自动议事已开启' : '接口设置已应用，可点击村落议事')
      }
    }
  }

  return {
    ask,
    configure,
    open,
    badge,
    stopVisits(){if(trips)trips.configure(false)},
    pace,
    toggleNpc(){
      if(!npc||(!ready&&!stories))return false
      return npc.configure(!npc.status.enabled)
    },
    tick() {
      if (isDocHidden() || isGamePaused() || isDialogOpen()) return
      const online=ready&&available&&!offline&&isOnline()
      if(rapid){
        trips?.tick(false)
        if(npc){
          const used=npc.status.used
          npc.tick(online&&!spent&&!activeReq&&!testReq&&!trips?.status.busy,true)
          if(npc.status.used>used)spent=true
        }
        return
      }
      const due=auto&&t.day>=next
      trips?.tick(!npc?.status.busy&&!due)
      npc?.tick((online||stories&&!offline&&isOnline())&&!activeReq&&!testReq&&!trips?.status.busy&&!due)
      if(!auto||activeReq||!online||npc?.status.busy||trips?.status.busy)return

      if(due)ask({fromAuto:true})
    },
    get timeWaiting() { return Boolean(activeReq || trips?.waiting || npc?.waiting) },
    getCommandSettings() {
      if (!ready) return null
      if (settings.mode === 'server') return { mode: 'server' }
      if (settings.mode !== 'chat') return null
      const cfg = normalizeSettings(settings)
      if (!cfg.base || !cfg.model || validateBaseUrl(cfg.base)) return null
      return {
        mode: 'chat',
        base: cfg.base,
        model: cfg.model,
        key: cfg.key,
        jsonMode: cfg.jsonMode
      }
    },
    get ready() { return ready },
    get busy() { return Boolean(activeReq) },
    get auto() { return auto },
    toggle() {
      if (auto) {
        auto = false
        toast('已暂停自动议事')
        refreshIfOpen()
      } else if (activeReq) {
        cancelActive('cancel', true)
      } else {
        ask()
      }
    }
  }
}
