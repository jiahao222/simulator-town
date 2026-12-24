import assert from 'node:assert/strict'
import { Tribe } from './sim.js'
import { createStudy } from './study.js'

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

// 轻量内存 DOM / 浏览器环境模拟（无网络、无临时文件）
class ClassList {
  constructor(el) { this.el = el; this.set = new Set() }
  add(...names) { names.forEach(n => n && this.set.add(n)) }
  remove(...names) { names.forEach(n => this.set.delete(n)) }
  toggle(n, force) {
    const on = force === undefined ? !this.set.has(n) : Boolean(force)
    if (on) this.set.add(n); else this.set.delete(n)
    return on
  }
  contains(n) { return this.set.has(n) }
}

class FakeElement {
  constructor(tag, id = '') {
    this.tagName = String(tag).toUpperCase()
    this.id = id
    this.className = ''
    this.style = {}
    this.children = []
    this.parentElement = null
    this.hidden = false
    this.disabled = false
    this.checked = false
    this.value = ''
    this.open = false
    this._text = ''
    this._listeners = new Map()
    this.classList = new ClassList(this)
    this.onclick = null
    this.onchange = null
  }
  get textContent() {
    if (!this.children.length) return this._text
    return this._text + this.children.map(c => c.textContent).join(' ')
  }
  set textContent(v) {
    this._text = String(v ?? '')
    this.children = []
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n === null || n === undefined) continue
      if (typeof n === 'string') {
        const tn = new FakeElement('#text')
        tn._text = n
        tn.parentElement = this
        this.children.push(tn)
      } else {
        n.parentElement = this
        this.children.push(n)
      }
    }
  }
  appendChild(n) { this.append(n); return n }
  replaceChildren(...nodes) {
    this._text = ''
    this.children = []
    this.append(...nodes)
  }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, [])
    this._listeners.get(type).push(fn)
  }
  removeEventListener(type, fn) {
    const arr = this._listeners.get(type)
    if (!arr) return
    const i = arr.indexOf(fn)
    if (i >= 0) arr.splice(i, 1)
  }
  dispatch(type) {
    for (const fn of [...(this._listeners.get(type) || [])]) fn({ type, target: this })
  }
  close() {
    this.open = false
    this.dispatch('close')
  }
  showModal() { this.open = true }
  findById(id) {
    if (this.id === id) return this
    for (const c of this.children) {
      const hit = c.findById?.(id)
      if (hit) return hit
    }
    return null
  }
}

function createFakeEnv({ serverMeta = false, protocol = 'http:', hostname = '127.0.0.1' } = {}) {
  const byId = new Map()
  const dialog = new FakeElement('dialog', 'dialog')
  const pauseBtn = new FakeElement('button', 'pause')
  byId.set('dialog', dialog)
  byId.set('pause', pauseBtn)

  const docListeners = new Map()
  const winListeners = new Map()
  let modalHtmls = []

  const registerFromHtml = html => {
    const dynamicIds = new Set()
    for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
      const id = m[1]
      dynamicIds.add(id)
      let tag = 'div'
      const tagMatch = html.match(new RegExp(`<([a-z0-9]+)[^>]*\\bid="${id}"`, 'i'))
      if (tagMatch) tag = tagMatch[1]
      const node = new FakeElement(tag, id)
      if (tag === 'select') {
        if (id === 'mode') node.value = 'chat'
        if (id === 'judge') node.value = 'none'
      }
      byId.set(id, node)
    }
    // 清理上一个弹窗的动态节点
    for (const k of [...byId.keys()]) {
      if (k !== 'dialog' && k !== 'pause' && !dynamicIds.has(k)) byId.delete(k)
    }
  }

  const getEl = sel => {
    if (sel === 'meta[name=command-ai]') return serverMeta ? { content: '1' } : null
    if (sel === '#pause.active') return pauseBtn.classList.contains('active') ? pauseBtn : null
    if (sel.startsWith('#')) {
      const id = sel.slice(1)
      if (byId.has(id)) return byId.get(id)
      for (const node of byId.values()) {
        const found = node.findById(id)
        if (found) return found
      }
    }
    return null
  }

  const doc = {
    hidden: false,
    querySelector: getEl,
    createElement: tag => new FakeElement(tag),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, [])
      docListeners.get(type).push(fn)
    },
    emit(type) {
      for (const fn of [...(docListeners.get(type) || [])]) fn({ type })
    }
  }

  const win = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, [])
      winListeners.get(type).push(fn)
    },
    emit(type) {
      for (const fn of [...(winListeners.get(type) || [])]) fn({ type })
    }
  }

  const nav = { onLine: true }
  const loc = { protocol, hostname }

  const modal = html => {
    modalHtmls.push(html)
    registerFromHtml(html + '<button id="done">返回沙盘</button>')
    dialog.showModal()
  }

  return {
    doc, win, nav, loc, dialog, pauseBtn, modal, modalHtmls,
    $: getEl,
    setServerMeta(v) { serverMeta = v },
    install() {
      globalThis.document = doc
      globalThis.window = win
      Object.defineProperty(globalThis, 'navigator', {
        value: nav,
        configurable: true,
        enumerable: true,
        writable: true
      })
      globalThis.location = loc
    },
    restore() {
      if (originalNavigatorDescriptor) {
        Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor)
      } else {
        delete globalThis.navigator
      }
    }
  }
}

function jsonResponse(obj, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(obj) },
    async json() { return obj }
  }
}

function defer() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const VALID_PLAN = {
  goal: '先囤粮木，稳步营建',
  hypothesis: '若三日内无旱情，粮储可回升。',
  initiative: { name: '均粮约', policy: 'rations' },
  days: [[45, 25, 20, 10], [40, 25, 25, 10], [35, 25, 30, 10]],
  stance: 'guard',
  enemy: 'demand',
  source: 'Chat'
}

// 每次动态 import 带 query 参数以获得干净的 module-level env
let modCounter = 0
async function loadCouncil(envOpts = {}) {
  const env = createFakeEnv(envOpts)
  env.install()
  const mod = await import(`./council.js?t=${Date.now()}_${++modCounter}`)
  const t = new Tribe(763)
  const study = createStudy(t.seed)
  const toasts = []
  const toast = s => toasts.push(s)
  const ai = mod.council(t, study, env.modal, toast)
  return { env, ai, t, study, toasts }
}

function applyChatConfig(env, overrides = {}) {
  env.$('#options')?.onclick?.()
  const ai_mode = env.$('#mode')
  ai_mode.value = overrides.mode ?? 'chat'
  ai_mode.onchange?.()
  env.$('#base').value = overrides.base ?? 'https://model.example/v1'
  env.$('#model').value = overrides.model ?? 'gpt-test'
  env.$('#key').value = overrides.key ?? 'sk-test-secret-12345'
  env.$('#jsonMode').checked = overrides.jsonMode ?? true
  env.$('#judge').value = overrides.judge ?? 'none'
  env.$('#judge').onchange?.()
  env.$('#judgeModel').value = overrides.judgeModel ?? ''
  env.$('#judgeKey').value = overrides.judgeKey ?? ''
  env.$('#belief').value = overrides.belief ?? '稳妥经营海岛'
  env.$('#repeat').checked = overrides.repeat ?? false
  env.$('#limit').value = String(overrides.limit ?? 5)
  env.$('#apply').onclick()
}

// ── 1. 保留所有原有按钮 ID 与基础自主/Pi模式 ──
{
  const { env, ai } = await loadCouncil({ serverMeta: true })
  assert.equal(ai.ready, true)
  assert.ok(ai.badge().includes('Pi/服务端'))

  ai.open()
  for (const id of ['options', 'ask', 'done', 'net']) {
    assert.ok(env.$('#' + id), `open() 缺少 #${id}`)
  }

  ai.configure()
  for (const id of ['mode', 'chatFields', 'base', 'model', 'key', 'jsonMode', 'judgeFields', 'judge', 'second', 'judgeModel', 'judgeKey', 'belief', 'repeat', 'limit', 'error', 'forget', 'apply', 'testConfig', 'testResult']) {
    assert.ok(env.$('#' + id), `configure() 缺少 #${id}`)
  }
  env.restore()
  console.log('PASS 1. button IDs & server meta mode')
}

// ── 2. 切换或关闭模式后旧请求概率不覆盖新状态 ──
{
  const { env, ai, t, study, toasts } = await loadCouncil({ serverMeta: false })
  const d1 = defer()
  const d2 = defer()
  let calls = 0
  globalThis.fetch = (_url, _opts) => (++calls === 1 ? d1.promise : d2.promise)

  ai.configure()
  applyChatConfig(env, { mode: 'judge', judge: 'subq', judgeKey: 'subq-secret-99999' })
  assert.ok(ai.badge().includes('Snap'))

  const p1 = ai.ask()
  assert.equal(ai.busy, true)
  // 卡住时仍允许打开设置并切换/断开
  ai.configure()
  assert.equal(env.$('#apply').disabled, false)
  assert.equal(env.$('#forget').disabled, false)

  // 切换到第三方模型，清空旧请求上下文
  applyChatConfig(env, { mode: 'chat', judge: 'none', base: 'https://chat.example/v1', model: 'new-model', key: 'chat-secret-88888' })
  assert.equal(ai.busy, false)

  // 旧的 judge 请求晚到并携带高置信度概率
  d1.resolve(jsonResponse({
    ...VALID_PLAN,
    goal: '旧判断方案应被丢弃',
    source: 'Snap · 预案',
    probabilities: { pick: { stores: 0.99 }, stance: { hunt: 0.95 } }
  }))
  await p1
  assert.equal(t.plan, null, '旧请求绝不能覆盖新模式下的计划')
  assert.equal(study.events.length, 0, '被取消的旧请求不应记入 unavailable 或 plan')

  // 发起新请求并返回
  const p2 = ai.ask()
  d2.resolve(jsonResponse({
    ...VALID_PLAN,
    goal: '新第三方方案生效',
    source: 'Chat',
    stance: 'guard',
    enemy: 'truce'
  }))
  await p2
  assert.equal(t.plan.goal, '新第三方方案生效')
  ai.open()
  const panelText = env.$('#net').textContent
  assert.ok(panelText.includes('新第三方方案生效'))
  assert.ok(!panelText.includes('旧判断方案应被丢弃'))
  assert.ok(!panelText.includes('99%'), '旧请求概率不得残留')
  assert.ok(panelText.includes('第三方模型'))
  assert.ok(panelText.includes('执行中'))
  assert.ok(toasts.length > 0)
  env.restore()
  console.log('PASS 2. stale request abort & no probability bleed on mode switch')
}

// ── 3. 断开清空(#forget)中止挂起请求（即使 fetch 忽略 AbortSignal） ──
{
  const { env, ai, t, study } = await loadCouncil({ serverMeta: false })
  const dHang = defer()
  globalThis.fetch = () => dHang.promise // 故意忽略 signal

  ai.configure()
  applyChatConfig(env)
  const p = ai.ask()
  assert.equal(ai.busy, true)

  ai.configure()
  env.$('#forget').onclick()
  assert.equal(ai.ready, false)
  assert.equal(ai.busy, false)
  assert.ok(ai.badge().includes('自主分工'))

  // 挂起的 fetch 稍后才完成
  dHang.resolve(jsonResponse(VALID_PLAN))
  await p
  assert.equal(t.plan, null)
  assert.equal(study.events.length, 0)
  env.restore()
  console.log('PASS 3. forget cancels hanging request even if fetch ignores AbortSignal')
}

// ── 4. 返回过期、时钟回退与重复返回去重 ──
{
  const { env, ai, t, study } = await loadCouncil({ serverMeta: true })
  // 过期 (> 7 天)
  globalThis.fetch = async () => {
    t.day = 10
    return jsonResponse(VALID_PLAN)
  }
  await ai.ask()
  assert.equal(t.plan, null)
  assert.equal(study.events.at(-1).type, 'unavailable')

  // 时钟回退
  t.day = 5
  globalThis.fetch = async () => {
    t.day = 3
    return jsonResponse(VALID_PLAN)
  }
  await ai.ask()
  assert.equal(t.plan, null)

  // 重复议案去重
  t.day = 4
  globalThis.fetch = async () => jsonResponse(VALID_PLAN)
  await ai.ask()
  const logsAfterFirst = t.logs.length
  const eventsAfterFirst = study.events.length
  assert.equal(t.plan.goal, VALID_PLAN.goal)

  await ai.ask()
  assert.equal(t.logs.length, logsAfterFirst, '同日重复议案不应重复写日志')
  assert.equal(study.events.length, eventsAfterFirst, '同日重复议案不应重复记研究事件')
  env.restore()
  console.log('PASS 4. stale expiry, clock rewind & duplicate plan dedup')
}

// ── 5. 后台隐藏、暂停、弹窗打开、断网取消与网络恢复 ──
{
  const { env, ai, t, toasts } = await loadCouncil({ serverMeta: true })
  let fetchCount = 0
  const dInflight = defer()
  globalThis.fetch = () => {
    fetchCount++
    return fetchCount === 1 ? dInflight.promise : Promise.resolve(jsonResponse(VALID_PLAN))
  }

  ai.configure()
  env.$('#mode').value = 'server'
  env.$('#mode').onchange?.()
  env.$('#repeat').checked = true
  env.$('#limit').value = '3'
  env.$('#apply').onclick()
  assert.equal(ai.auto, true)

  // 后台不触发
  env.doc.hidden = true
  env.doc.emit('visibilitychange')
  ai.tick()
  assert.equal(fetchCount, 0)

  // 暂停不触发
  env.doc.hidden = false
  env.doc.emit('visibilitychange')
  env.pauseBtn.classList.add('active')
  ai.tick()
  assert.equal(fetchCount, 0)

  // 弹窗打开不触发
  env.pauseBtn.classList.remove('active')
  env.dialog.open = true
  ai.tick()
  assert.equal(fetchCount, 0)

  // 恢复可见+运行+关窗 -> 触发自动议事
  env.dialog.close()
  ai.tick()
  assert.equal(fetchCount, 1)
  assert.equal(ai.busy, true)

  // 断网中止进行中的请求
  env.nav.onLine = false
  env.win.emit('offline')
  assert.equal(ai.busy, false)
  assert.ok(ai.badge().includes('离线'))
  dInflight.resolve(jsonResponse(VALID_PLAN))
  await new Promise(r => setTimeout(r, 0))
  assert.equal(t.plan, null)

  // 离线期间不能发起新请求
  await ai.ask()
  assert.equal(fetchCount, 1)

  // 网络恢复：不擅自发计费请求，只提示待命
  env.nav.onLine = true
  env.win.emit('online')
  assert.equal(fetchCount, 1, '网络恢复不应突发后台请求')
  assert.ok(toasts.some(m => m.includes('网络已恢复')))

  // 恢复后手动发起可成功
  await ai.ask()
  assert.equal(fetchCount, 2)
  assert.equal(t.plan.goal, VALID_PLAN.goal)
  env.restore()
  console.log('PASS 5. background, pause, dialog, offline abort & safe recovery')
}

// ── 6. 配置校验、无敏感回显与 #testConfig 不改村落计划 ──
{
  const { env, ai, t, study } = await loadCouncil({ serverMeta: false })
  let fetchCount = 0
  let lastPayload = null
  globalThis.fetch = async (_url, opts) => {
    fetchCount++
    lastPayload = JSON.parse(opts.body)
    return jsonResponse(VALID_PLAN)
  }

  ai.configure()
  const badUrls = [
    'file:///tmp/x',
    'http://example.org/v1',
    'https://user:passSECRET@example.org/v1',
    'https://example.org/v1?api_key=sk-LEAK987654321'
  ]
  for (const url of badUrls) {
    env.$('#mode').value = 'chat'
    env.$('#mode').onchange?.()
    env.$('#base').value = url
    env.$('#model').value = 'm'
    env.$('#key').value = 'sk-local'
    env.$('#limit').value = '5'
    env.$('#apply').onclick()
    assert.ok(env.$('#error').textContent.length > 0)
    assert.ok(!env.$('#error').textContent.includes('SECRET'))
    assert.ok(!env.$('#error').textContent.includes('LEAK987654321'))
    env.$('#testConfig').onclick()
    assert.equal(fetchCount, 0, '非法配置不应触发 fetch')
  }

  // 合法配置点击测试：发符合 ai.py 接口的请求，但不采纳、不写研究事件
  env.$('#base').value = 'http://127.0.0.1:8080/v1'
  env.$('#model').value = 'local-llm'
  env.$('#key').value = ''
  env.$('#belief').value = '保护林地'
  env.$('#testConfig').onclick()
  await new Promise(r => setTimeout(r, 15))
  assert.equal(fetchCount, 1)
  assert.equal(typeof lastPayload.population, 'number')
  assert.equal(lastPayload.settings.mode, 'chat')
  assert.equal(lastPayload.settings.base, 'http://127.0.0.1:8080/v1')
  assert.equal(lastPayload.settings.model, 'local-llm')
  assert.equal(lastPayload.settings.key, '')
  assert.equal(t.plan, null, '#testConfig 不能修改村落计划')
  assert.equal(study.events.length, 0, '#testConfig 不能污染研究记录')
  assert.ok(env.$('#testResult').textContent.includes('连通正常'))
  assert.ok(env.$('#testResult').textContent.includes('未应用到村落'))

  // 关闭弹窗会清空视图并中止测试请求
  const dTest = defer()
  globalThis.fetch = () => dTest.promise
  env.$('#testConfig').onclick()
  env.dialog.close()
  dTest.resolve(jsonResponse(VALID_PLAN))
  await new Promise(r => setTimeout(r, 0))
  assert.equal(t.plan, null)
  env.restore()
  console.log('PASS 6. config validation, URL safety & non-mutating #testConfig')
}

// ── 7. 异常脱敏、零 HTML 拼接与受限计划净化 ──
{
  const { env, ai, t, study, toasts } = await loadCouncil({ serverMeta: false })
  const SECRET = 'MY-SUPER-SECRET-TOKEN-778899'
  ai.configure()
  applyChatConfig(env, { key: SECRET })

  // 7a. 上游 HTTP 401/502 返回含密钥及 HTML 的错误正文 -> 绝不泄密
  globalThis.fetch = async () => jsonResponse({ error: `Bad key Bearer ${SECRET} <img src=x onerror=1>` }, 401)
  await ai.ask()
  assert.ok(!toasts.join('|').includes(SECRET))
  assert.ok(!toasts.join('|').includes('<img'))
  ai.open()
  assert.ok(!env.$('#net').textContent.includes(SECRET))

  // 7b. 上游返回非 JSON HTML 报错页
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    async text() { return `<html>${SECRET}</html>` }
  })
  await ai.ask()
  assert.ok(!toasts.join('|').includes(SECRET))

  // 7c. 上游把密钥回显到 goal -> 整份计划拒收
  globalThis.fetch = async () => jsonResponse({ ...VALID_PLAN, goal: `Leak ${SECRET}` })
  await ai.ask()
  assert.equal(t.plan, null)

  // 7d. 恶意夹带额外字段 / 越界概率 / XSS 标签
  const startFood = t.food
  const startWood = t.wood
  const startPower = t.power
  globalThis.fetch = async () => jsonResponse({
    goal: '<img src=x onerror=alert(1)>保粮',
    hypothesis: '<script>evil()</script>粮储上升',
    initiative: { name: '<b>护林</b>', policy: 'conserve' },
    days: [[40, 20, 30, 10], [35, 25, 30, 10], [30, 30, 30, 10]],
    stance: 'guard',
    enemy: 'demand',
    probabilities: { pick: { stores: 0.72, cheat: 1.0 }, evil: { x: 1 } },
    // 越权字段必须全部丢弃
    food: 99999,
    wood: 99999,
    power: 999,
    commands: ['destroy'],
    settings: { key: SECRET }
  })
  await ai.ask()
  assert.ok(t.plan)
  assert.equal(t.food, startFood)
  assert.equal(t.wood, startWood - 4, '守城正常消耗 4 木，伪造木材必须被拒收')
  assert.notEqual(t.wood, 99999, '伪造的木材数值不得写入村落')
  assert.equal(t.power, startPower)
  assert.equal('food' in t.plan, false)
  assert.equal('commands' in t.plan, false)
  assert.equal('settings' in t.plan, false)
  assert.deepEqual(t.plan.probabilities, { pick: { stores: 0.72 } })
  // 确保 modal() 永远只拿到纯静态 HTML，未拼入任何数据或密钥
  ai.open()
  for (const h of env.modalHtmls) {
    assert.ok(!h.includes(SECRET))
    assert.ok(!h.includes('onerror='))
    assert.ok(!h.includes('<script>'))
    assert.ok(!h.includes('保粮'))
  }
  assert.ok(!JSON.stringify(study.events).includes(SECRET))
  assert.ok(study.replay(t).ok, '与 study.js 重放兼容')
  env.restore()
  console.log('PASS 7. redaction, zero HTML injection & restricted plan sanitization')
}

// ── 8. 玩家命令冲突、三天计划展示、应急接管与回退自主 ──
{
  const { env, ai, t, study } = await loadCouncil({ serverMeta: true })
  // 玩家保留 4 人采粮、3 人集结，并下达「守城」战令
  t.direct(new Set([0, 1, 2, 3]), 0)
  study.record(t, 'order', { ids: [0, 1, 2, 3], job: 0, spot: null })
  t.direct(new Set([4, 5, 6]), 4, [-0.26, 0.31])
  study.record(t, 'order', { ids: [4, 5, 6], job: 4, spot: [-0.26, 0.31] })
  assert.equal(t.strategy('guard').ok, true)
  study.record(t, 'stance', { stance: 'guard' })

  // AI 试图改成出猎，应被玩家战令拦截
  globalThis.fetch = async () => jsonResponse({
    goal: '强攻猎兽，筹备祭礼',
    hypothesis: '三日后击败荒原狼群。',
    initiative: { name: '猎祭约', policy: 'festival' },
    days: [[20, 30, 35, 15], [25, 25, 35, 15], [30, 20, 35, 15]],
    stance: 'hunt',
    enemy: 'raid',
    source: 'Pi'
  })
  await ai.ask()
  assert.equal(t.war.stance, 'guard', '玩家战令必须优先')
  assert.equal(t.war.source, 'player')
  assert.equal(t.war.enemy, 'raid')

  ai.open()
  const txt1 = env.$('#net').textContent
  assert.ok(txt1.includes('执行中'))
  assert.ok(txt1.includes('强攻猎兽'))
  assert.ok(txt1.includes('猎祭约'))
  assert.ok(txt1.includes('20%'))
  assert.ok(txt1.includes('4 人'), '应显示采粮玩家保留 4 人')
  assert.ok(txt1.includes('集结') && txt1.includes('3 人'), '应显示集结玩家保留 3 人')
  assert.ok(txt1.includes('玩家战令优先'), '应提示与玩家战令冲突')
  assert.ok(ai.badge().includes('猎祭约'))

  // 通过真实且可回放的 tick / study.step 推进到缺粮应急接管
  const stepOnce = () => {
    t.tick(1 / 30)
    study.step(t)
  }
  let shortageSteps = 0
  while (!(t.count > 0 && t.food < t.count * 0.38) && shortageSteps < 360) {
    stepOnce()
    shortageSteps++
  }
  assert.ok(t.count > 0 && t.food < t.count * 0.38, '真实推进后应进入缺粮状态')
  assert.ok(t.plan, '缺粮时应仍在三日议案执行期内')
  ai.open()
  assert.ok(env.$('#net').textContent.includes('应急接管'))

  // 继续真实推进到第三天结束，让议案自然到期回退
  let expireSteps = 0
  while (t.plan && expireSteps < 600) {
    stepOnce()
    expireSteps++
  }
  assert.equal(t.plan, null, '真实推进三天后议案应到期')
  assert.ok(t.day >= 4, '议案应在第四天回退自主分工')
  ai.open()
  const txt3 = env.$('#net').textContent
  assert.ok(txt3.includes('已回退自主分工'))
  assert.ok(study.replay(t).ok, '完整交互后 study.replay 仍保持确定性一致')
  env.restore()
  console.log('PASS 8. player command conflict, 3-day grid, emergency override & fallback')
}

console.log('ALL COUNCIL TESTS PASSED')
