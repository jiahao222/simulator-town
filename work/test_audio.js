import assert from 'node:assert/strict'
import fs from 'node:fs'

// 轻量可观测 WebAudio 模拟环境，用于检验节点拓扑、音量约束、尾音包络、冷却与资源回收
function makeMockEnv({ offline = false, minimal = false, initialState = 'running' } = {}) {
  const listeners = new Map()
  const doc = {
    hidden: false,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    dispatch(type) {
      for (const fn of listeners.get(type) || []) fn({})
    }
  }

  const contexts = []

  class MockParam {
    constructor(name, value = 0, events = null, owner = null) {
      this.name = name
      this.value = value
      this.events = events
      this.owner = owner
      this.lastTime = -1
    }
    _rec(op, val, t) {
      assert.ok(Number.isFinite(val), `${this.name}.${op} value must be finite, got ${val}`)
      assert.ok(Number.isFinite(t) && t >= 0, `${this.name}.${op} time must be finite >= 0, got ${t}`)
      if (op === 'exp') {
        assert.ok(val > 0, `${this.name}.exponentialRampToValueAtTime must be > 0, got ${val}`)
      }
      if (this.events) this.events.push({ node: this.owner, param: this.name, op, val, t })
      this.value = val
      this.lastTime = Math.max(this.lastTime, t)
    }
    setValueAtTime(v, t) { this._rec('set', v, t) }
    linearRampToValueAtTime(v, t) { this._rec('lin', v, t) }
    exponentialRampToValueAtTime(v, t) { this._rec('exp', v, t) }
    cancelScheduledValues(t) {
      if (this.events) this.events.push({ node: this.owner, param: this.name, op: 'cancel', val: 0, t })
    }
  }

  class MockNode {
    constructor(ctx, kind) {
      this.context = ctx
      this.kind = kind
      this.outputs = new Set()
      this.disconnected = false
      this.connectedEver = false
      ctx.nodes.push(this)
    }
    connect(target) {
      if (!target) return target
      this.outputs.add(target)
      this.connectedEver = true
      this.context.edges.push([this, target])
      return target
    }
    disconnect() {
      this.outputs.clear()
      this.disconnected = true
      this.context.disconnectCount++
    }
  }

  class MockSource extends MockNode {
    constructor(ctx, kind) {
      super(ctx, kind)
      this.started = false
      this.stopped = false
      this.startTime = null
      this.stopTime = null
      this.onended = null
      ctx.sources.push(this)
    }
    start(t = 0, offset = 0) {
      assert.ok(Number.isFinite(t) && t >= 0, `${this.kind}.start invalid time ${t}`)
      assert.ok(Number.isFinite(offset) && offset >= 0, `${this.kind}.start invalid offset ${offset}`)
      this.started = true
      this.startTime = t
      if (this.kind === 'buffer' && this.buffer) {
        assert.ok(offset < this.buffer.duration, `noise offset ${offset} must be < duration ${this.buffer.duration}`)
      }
      this.context.activeSources.add(this)
    }
    stop(t = this.context.currentTime) {
      assert.ok(Number.isFinite(t) && t >= 0, `${this.kind}.stop invalid time ${t}`)
      this.stopped = true
      this.stopTime = t
      if (this.context.activeSources.size > this.context.peakActiveSources) {
        this.context.peakActiveSources = this.context.activeSources.size
      }
      if (t <= this.context.currentTime) this.finish()
    }
    finish() {
      if (!this.context.activeSources.has(this)) return
      this.context.activeSources.delete(this)
      if (typeof this.onended === 'function') this.onended()
    }
  }

  class MockAudioContext {
    constructor() {
      this.sampleRate = 48000
      this.currentTime = 0
      this.state = initialState
      this.nodes = []
      this.sources = []
      this.edges = []
      this.paramEvents = []
      this.activeSources = new Set()
      this.peakActiveSources = 0
      this.disconnectCount = 0
      this.suspendCalls = 0
      this.resumeCalls = 0
      this.destination = { kind: 'destination', outputs: new Set() }
      contexts.push(this)
    }
    createGain() {
      const n = new MockNode(this, 'gain')
      n.gain = new MockParam('gain', 1, this.paramEvents, n)
      return n
    }
    createOscillator() {
      const n = new MockSource(this, 'osc')
      n.type = 'sine'
      n.frequency = new MockParam('frequency', 440, this.paramEvents, n)
      return n
    }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length))
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: i => data[i]
      }
    }
    createBufferSource() {
      const n = new MockSource(this, 'buffer')
      n.buffer = null
      n.loop = false
      return n
    }
    advance(dt) {
      this.currentTime += dt
      for (const s of [...this.activeSources]) {
        if (s.stopTime !== null && s.stopTime <= this.currentTime) s.finish()
      }
    }
    close() {
      this.state = 'closed'
    }
  }

  if (!minimal) {
    MockAudioContext.prototype.createBiquadFilter = function () {
      const n = new MockNode(this, 'filter')
      n.type = 'lowpass'
      n.frequency = new MockParam('frequency', 350, this.paramEvents, n)
      n.Q = new MockParam('Q', 1, this.paramEvents, n)
      return n
    }
    MockAudioContext.prototype.createDynamicsCompressor = function () {
      const n = new MockNode(this, 'compressor')
      n.threshold = new MockParam('threshold', -24, this.paramEvents, n)
      n.knee = new MockParam('knee', 30, this.paramEvents, n)
      n.ratio = new MockParam('ratio', 12, this.paramEvents, n)
      n.attack = new MockParam('attack', 0.003, this.paramEvents, n)
      n.release = new MockParam('release', 0.25, this.paramEvents, n)
      return n
    }
    MockAudioContext.prototype.createWaveShaper = function () {
      const n = new MockNode(this, 'shaper')
      n.curve = null
      return n
    }
    MockAudioContext.prototype.createConvolver = function () {
      const n = new MockNode(this, 'convolver')
      n.buffer = null
      return n
    }
  }

  if (!offline) {
    MockAudioContext.prototype.resume = async function () {
      this.resumeCalls++
      if (this.state === 'suspended') this.state = 'running'
    }
    MockAudioContext.prototype.suspend = async function () {
      this.suspendCalls++
      if (this.state === 'running') this.state = 'suspended'
    }
  }

  return { doc, contexts, MockAudioContext }
}

function assertAcyclic(ctx) {
  // 对整个节点图做三色 DFS，确保绝无反馈回路引发尖啸
  const state = new Map()
  const visit = node => {
    if (!node || !node.outputs) return
    const s = state.get(node) || 0
    assert.notEqual(s, 1, `detected feedback cycle involving ${node.kind}`)
    if (s === 2) return
    state.set(node, 1)
    for (const next of node.outputs) {
      if (next instanceof Object && next.outputs) visit(next)
    }
    state.set(node, 2)
  }
  for (const n of ctx.nodes) visit(n)
}

function peakGainFor(events, nodeSet) {
  let max = 0
  for (const e of events) {
    if (e.param === 'gain' && nodeSet.has(e.node) && e.val > max) max = e.val
  }
  return max
}

async function loadFresh(tag) {
  return import(`./music.js?audio_case=${tag}_${Math.random().toString(36).slice(2)}`)
}

const origDocument = globalThis.document
const origAC = globalThis.AudioContext
const origWebkitAC = globalThis.webkitAudioContext

function restoreGlobals() {
  if (origDocument === undefined) delete globalThis.document
  else globalThis.document = origDocument
  if (origAC === undefined) delete globalThis.AudioContext
  else globalThis.AudioContext = origAC
  if (origWebkitAC === undefined) delete globalThis.webkitAudioContext
  else globalThis.webkitAudioContext = origWebkitAC
}

try {
  // 0. 静态约束：无网络资源请求、无系统音量接口
  const src = fs.readFileSync(new URL('./music.js', import.meta.url), 'utf8')
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|https?:\/\/|new\s+Audio\s*\(/.test(src), 'music.js must not load network media')
  assert.ok(!/setVolume|systemVolume|volumeControl|mediaDevices|getUserMedia/.test(src), 'music.js must not touch system volume or mic')

  // 1. 不支持 WebAudio 且无 document 时安全降级，原导出完整
  delete globalThis.document
  delete globalThis.AudioContext
  delete globalThis.webkitAudioContext
  const noWebAudio = await loadFresh('noweb')
  assert.equal(typeof noWebAudio.chime, 'function')
  assert.equal(typeof noWebAudio.audioActive, 'function')
  assert.equal(typeof noWebAudio.toggleAudio, 'function')
  assert.equal(typeof noWebAudio.beastAudio, 'function')
  assert.equal(noWebAudio.audioActive(), true)
  noWebAudio.chime(9)
  noWebAudio.beastAudio({ time: 1, roar: 1, impact: 1 })
  noWebAudio.toggleAudio()
  assert.equal(noWebAudio.audioActive(), false)
  noWebAudio.toggleAudio()
  assert.equal(noWebAudio.audioActive(), true)
  console.log('PASS unsupported WebAudio & headless Node fallback')

  // 2. 未经用户交互不自动创建 AudioContext、不自动发声
  {
    const env = makeMockEnv()
    globalThis.document = env.doc
    globalThis.AudioContext = env.MockAudioContext
    const m = await loadFresh('gesture')
    m.chime(0)
    m.chime(9)
    m.beastAudio({ time: 0.1, roar: 0.9, impact: 0.9 })
    assert.equal(env.contexts.length, 0, 'must not create AudioContext before user interaction')
    env.doc.dispatch('pointerdown')
    assert.equal(env.contexts.length, 1, 'should create AudioContext on pointerdown')
    assert.equal(env.contexts[0].sources.length, 0, 'must not autoplay sound on unlock gesture')
    // 确认总音量克制，且含限幅器与无反馈拓扑
    const ctx = env.contexts[0]
    assertAcyclic(ctx)
    const masterGainNode = ctx.nodes.find(n => n.kind === 'gain' && n.outputs.has(ctx.destination))
    assert.ok(masterGainNode, 'master gain must connect to destination')
    assert.ok(masterGainNode.gain.value > 0 && masterGainNode.gain.value <= 0.2, `master gain too loud: ${masterGainNode.gain.value}`)
    assert.ok(ctx.nodes.some(n => n.kind === 'compressor'), 'master chain should include dynamics compressor limiter')
    assert.ok(ctx.nodes.some(n => n.kind === 'convolver'), 'master chain should include finite convolver tail')
  }
  console.log('PASS lazy gesture unlock, restrained master gain, limiter & acyclic graph')

  // 3. 兼容 OfflineAudioContext 风格环境（无 resume/suspend 且缺失可选节点）
  {
    const env = makeMockEnv({ offline: true, minimal: true })
    globalThis.document = env.doc
    globalThis.AudioContext = env.MockAudioContext
    const m = await loadFresh('offline')
    env.doc.dispatch('pointerdown')
    const ctx = env.contexts[0]
    for (let k = 0; k <= 12; k++) {
      m.chime(k)
      ctx.advance(0.6)
    }
    m.chime(-1)
    m.chime(NaN)
    m.toggleAudio()
    assert.equal(m.audioActive(), false)
    m.chime(9)
    m.toggleAudio()
    assert.equal(m.audioActive(), true)
    assert.ok(ctx.sources.length > 10, 'offline-like context should schedule chimes without optional nodes')
    assertAcyclic(ctx)
  }
  console.log('PASS OfflineAudioContext-compatible minimal environment')

  // 4. 全部音效层次对比、尾音收敛与静音/暂停/切后台行为
  {
    const env = makeMockEnv({ initialState: 'suspended' })
    globalThis.document = env.doc
    globalThis.AudioContext = env.MockAudioContext
    const m = await loadFresh('mix')
    env.doc.dispatch('pointerdown')
    await Promise.resolve()
    const ctx = env.contexts[0]
    assert.equal(ctx.state, 'running')

    const measure = fn => {
      const before = new Set(ctx.nodes)
      fn()
      const created = new Set(ctx.nodes.filter(n => !before.has(n)))
      return {
        nodes: created,
        sources: ctx.sources.filter(s => created.has(s)),
        peak: peakGainFor(ctx.paramEvents, created)
      }
    }

    const tap = measure(() => m.chime(7))
    ctx.advance(0.5)
    const order = measure(() => m.chime(8))
    ctx.advance(0.5)
    const offer = measure(() => m.chime(3))
    ctx.advance(2.5)
    const upgrade = measure(() => m.chime(5))
    ctx.advance(2.8)
    const smite = measure(() => m.chime(9))
    ctx.advance(2.6)
    const horn = measure(() => m.chime(11))
    ctx.advance(2.2)

    assert.ok(tap.peak > 0 && tap.peak < 0.1, `select chime should be quiet: ${tap.peak}`)
    assert.ok(order.peak > 0 && order.peak < 0.15, `order chime should stay restrained: ${order.peak}`)
    assert.ok(offer.sources.length >= 5, 'accept offering should layer bronze bell chord and gong')
    assert.ok(upgrade.sources.length >= 5, 'upgrade should layer drone and ascending bells')
    assert.ok(smite.peak > tap.peak * 3, 'smite thunder should have stronger impact than UI tap')
    assert.ok(smite.sources.length >= 5, 'smite thunder should layer crack, thump and rolling tails')
    assert.ok(horn.sources.length >= 4, 'wave horn should layer dual bronze tones and breath')

    // 确认每条声部都在结束前衰减到近乎静音（柔和尾音）
    for (const s of [...smite.sources, ...offer.sources, ...upgrade.sources, ...horn.sources]) {
      assert.ok(s.stopTime !== null && s.stopTime > s.startTime)
    }
    for (const gainNode of [...smite.nodes, ...offer.nodes, ...upgrade.nodes, ...horn.nodes]) {
      if (gainNode.kind !== 'gain') continue
      const gEv = ctx.paramEvents.filter(e => e.node === gainNode && e.param === 'gain')
      if (gEv.length >= 2) {
        assert.ok(gEv[0].val <= 0.0002, 'envelope should start quietly without click')
        assert.ok(gEv[gEv.length - 1].val <= 0.0002, 'envelope should decay smoothly to soft tail')
      }
    }

    // 切后台暂停、回前台恢复；用户主动静音后回前台不得擅自恢复
    env.doc.hidden = true
    env.doc.dispatch('visibilitychange')
    assert.equal(ctx.state, 'suspended')
    env.doc.hidden = false
    env.doc.dispatch('visibilitychange')
    await Promise.resolve()
    assert.equal(ctx.state, 'running')

    m.toggleAudio()
    assert.equal(m.audioActive(), false)
    assert.equal(ctx.state, 'suspended')
    env.doc.hidden = true
    env.doc.dispatch('visibilitychange')
    env.doc.hidden = false
    env.doc.dispatch('visibilitychange')
    await Promise.resolve()
    assert.equal(ctx.state, 'suspended', 'must stay suspended after visibilitychange while muted')

    // 快速开关 20 次不泄漏多个 AudioContext
    for (let i = 0; i < 20; i++) m.toggleAudio()
    assert.equal(env.contexts.length, 1, 'repeated toggle must reuse single AudioContext')
    assertAcyclic(ctx)
  }
  console.log('PASS chime layering, restraint, tail decay, visibility & mute toggles')

  // 5. 巨兽咆哮/蓄力/扑击/砸地/受击/脚步/倒地触发与异常输入防护
  {
    const env = makeMockEnv()
    globalThis.document = env.doc
    globalThis.AudioContext = env.MockAudioContext
    const m = await loadFresh('beast')
    env.doc.dispatch('pointerdown')
    const ctx = env.contexts[0]

    // 首帧仅建立基线，不爆发音效
    m.beastAudio({ time: 1.0, phase: 0, walk: 1, roar: 0.9, impact: 0.9, wind: 0.8, leap: 0.8, hit: 0.8 })
    assert.equal(ctx.sources.length, 0)

    // 暂停/同帧重复调用不触发新音效
    m.beastAudio({ time: 1.0, phase: 3.5, walk: 1, roar: 1, impact: 1 })
    assert.equal(ctx.sources.length, 0)

    // NaN / Infinity 异常数据不抛错也不损坏状态
    m.beastAudio({ time: NaN, phase: Infinity, roar: NaN, impact: Infinity })
    assert.equal(ctx.sources.length, 0)

    // 正常时序触发咆哮、蓄力、跃起、砸地、受击、脚步
    m.beastAudio({ time: 1.1, phase: 0.1, walk: 0.8, roar: 0, wind: 0, leap: 0, impact: 0, hit: 0, fall: 0 })
    ctx.advance(0.1)
    const beforeRoar = ctx.sources.length
    m.beastAudio({ time: 1.2, phase: 0.2, walk: 0.1, roar: 0.72, wind: 0, leap: 0, impact: 0, hit: 0, fall: 0, rage: 0.6 })
    assert.ok(ctx.sources.length - beforeRoar >= 4, 'roar should layer formant vocal fold, sub and breath')
    assert.ok(ctx.nodes.some(n => n.kind === 'shaper'), 'roar should use soft waveshaper')

    // 冷却期内再次咆哮被抑制
    const afterRoar = ctx.sources.length
    ctx.advance(0.1)
    m.beastAudio({ time: 1.3, phase: 0.3, roar: 0.1 })
    ctx.advance(0.1)
    m.beastAudio({ time: 1.4, phase: 0.4, roar: 0.8 })
    assert.equal(ctx.sources.length, afterRoar, 'roar cooldown must block rapid re-trigger')

    // 蓄力 -> 跃起 -> 砸地冲击
    ctx.advance(0.2)
    m.beastAudio({ time: 1.6, phase: 0.5, wind: 0.65 })
    assert.ok(ctx.sources.length > afterRoar, 'windup should trigger')
    const afterWind = ctx.sources.length
    ctx.advance(0.3)
    m.beastAudio({ time: 1.9, phase: 0.6, leap: 0.7 })
    assert.ok(ctx.sources.length > afterWind, 'leap should trigger')
    const afterLeap = ctx.sources.length
    ctx.advance(0.3)
    m.beastAudio({ time: 2.2, phase: 0.7, impact: 0.95 })
    assert.ok(ctx.sources.length - afterLeap >= 4, 'impact should layer sub, body and debris noise')
    const afterImpact = ctx.sources.length

    // 受击与脚步交替
    ctx.advance(0.3)
    m.beastAudio({ time: 2.5, phase: 0.8, hit: 0.6 })
    assert.ok(ctx.sources.length > afterImpact, 'hit should trigger')
    const afterHit = ctx.sources.length
    ctx.advance(0.4)
    m.beastAudio({ time: 2.9, phase: 3.3, walk: 0.9 })
    assert.ok(ctx.sources.length > afterHit, 'footstep should trigger on stride crossing PI')

    // 死亡哀嚎与重摔各触发一次，卸载时立即回收声部
    const beforeFall = ctx.sources.length
    ctx.advance(0.4)
    m.beastAudio({ time: 3.3, phase: 3.4, fall: 0.1 })
    const afterGroan = ctx.sources.length
    assert.ok(afterGroan > beforeFall, 'fall groan should trigger')
    ctx.advance(0.5)
    m.beastAudio({ time: 3.8, phase: 3.5, fall: 0.85 })
    assert.ok(ctx.sources.length > afterGroan, 'fall thud should trigger')
    // 卸载 beastAudio(null) 立即断开巨兽声部
    const discBefore = ctx.disconnectCount
    m.beastAudio(null)
    assert.ok(ctx.disconnectCount > discBefore, 'beastAudio(null) should disconnect active beast nodes')
    assertAcyclic(ctx)
  }
  console.log('PASS beast foley edges, cooldowns, invalid pose guards & cleanup')

  // 6. 高频狂点与长时间运行压测：声部上限与资源回收
  {
    const env = makeMockEnv()
    globalThis.document = env.doc
    globalThis.AudioContext = env.MockAudioContext
    const m = await loadFresh('stress')
    env.doc.dispatch('pointerdown')
    const ctx = env.contexts[0]

    for (let i = 0; i < 400; i++) {
      m.chime(i % 12)
      if (i % 4 === 0) ctx.advance(0.02)
    }
    assert.ok(ctx.activeSources.size <= 48, `active sources exploded under burst: ${ctx.activeSources.size}`)
    assert.ok(ctx.peakActiveSources <= 48, `peak active sources exceeded budget: ${ctx.peakActiveSources}`)

    // 模拟连续 10 分钟战斗与步态推进，确认结束后活跃声部归零且无泄漏
    let t = 0
    m.beastAudio({ time: t, phase: 0, walk: 1 })
    for (let i = 1; i <= 1800; i++) {
      t += 1 / 3
      ctx.advance(1 / 3)
      const phase = t * 4.2
      m.beastAudio({
        time: t,
        phase,
        walk: 0.8,
        roar: (i % 24 === 0) ? 0.85 : 0.05,
        wind: (i % 30 === 5) ? 0.7 : 0,
        leap: (i % 30 === 7) ? 0.75 : 0,
        impact: (i % 30 === 9) ? 0.95 : 0,
        hit: (i % 11 === 0) ? 0.6 : 0,
        rage: (i % 60 > 30) ? 0.9 : 0.2
      })
    }
    ctx.advance(4.0)
    assert.equal(ctx.activeSources.size, 0, 'all scheduled sources must finish and disconnect after tail')
    assert.ok(ctx.disconnectCount >= ctx.sources.length, 'finished nodes must be disconnected')
    assert.equal(env.contexts.length, 1, 'long run must keep single AudioContext')
    assertAcyclic(ctx)

    // 外部关闭 AudioContext 后能安全重建，不报错
    ctx.close()
    env.doc.dispatch('pointerdown')
    assert.equal(env.contexts.length, 2, 'closed AudioContext should recover on next user gesture')
    m.chime(8)
    assert.ok(env.contexts[1].sources.length > 0, 'recovered context should play normally')
  }
  console.log('PASS burst throttling, 10-minute stability, node cleanup & closed-context recovery')

  console.log('PASS audio suite complete')
} finally {
  restoreGlobals()
}
