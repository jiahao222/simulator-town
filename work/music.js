// 本地合成北地民谣背景乐、古铜钟磐、雷霆、号角与巨兽拟音；无网络资源、无麦克风、不修改系统音量。
const MASTER_GAIN = 0.16
const CHIME_BUS_GAIN = 0.78
const BEAST_BUS_GAIN = 0.80
const MUSIC_BUS_GAIN = 0.52
const REVERB_WET_GAIN = 0.22
const MAX_VOICES = 14
const MAX_SOURCES = 48
const MIN_FREQ = 18
const MIN_GAIN = 0.00005

// 各类音效最小触发间隔（秒）与抢占优先级（0 最低，4 最高）
const CHIME_COOLDOWN = [0.28, 0.28, 0.30, 0.36, 0.28, 0.42, 0.32, 0.095, 0.14, 0.36, 0.44, 0.48]
const CHIME_PRIORITY = [2, 2, 2, 3, 2, 3, 2, 0, 1, 4, 4, 3]

let ac = null
let volume = null
let masterHp = null
let masterLp = null
let limiter = null
let chimeBus = null
let beastBus = null
let musicBus = null
let chimeReverbSend = null
let beastReverbSend = null
let musicReverbSend = null
let reverbFilter = null
let reverb = null
let reverbWet = null
let noiseBuf = null
let gritCurve = null
let enabled = true
let unlocked = false
let voices = []
let chimeLastAt = Object.create(null)
let lastChimeClock = -1
let beastState = null
let musicTimer = null
let musicState = null
let eraLevel = 0

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const safeNum = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const safePos = (v, fallback, lo, hi) => clamp(safeNum(v, fallback), lo, hi)
const now = () => Math.max(0, safeNum(ac && ac.currentTime, 0))

function getAudioCtor() {
  if (typeof globalThis !== 'undefined') {
    if (typeof globalThis.AudioContext === 'function') return globalThis.AudioContext
    if (typeof globalThis.webkitAudioContext === 'function') return globalThis.webkitAudioContext
  }
  if (typeof window !== 'undefined') {
    if (typeof window.AudioContext === 'function') return window.AudioContext
    if (typeof window.webkitAudioContext === 'function') return window.webkitAudioContext
  }
  return null
}

function safeDisconnect(node) {
  if (node && typeof node.disconnect === 'function') {
    try { node.disconnect() } catch {}
  }
}

function safeStop(src) {
  if (src && typeof src.stop === 'function') {
    try { src.stop() } catch {}
  }
}

function paramSet(param, val, t) {
  if (!param) return
  if (typeof param.setValueAtTime === 'function') param.setValueAtTime(val, t)
  else param.value = val
}

function paramCancel(param, t) {
  if (param && typeof param.cancelScheduledValues === 'function') {
    try { param.cancelScheduledValues(t) } catch {}
  }
}

function paramLinear(param, val, t) {
  if (!param) return
  if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(val, t)
  else paramSet(param, val, t)
}

function paramExp(param, val, t, floor = MIN_GAIN) {
  if (!param) return
  const safeVal = Math.max(floor, safeNum(val, floor))
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(safeVal, t)
  } else {
    paramSet(param, safeVal, t)
  }
}

function disposeVoice(voice, stopSources = false) {
  if (!voice || voice.disposed) return
  voice.disposed = true
  const idx = voices.indexOf(voice)
  if (idx >= 0) voices.splice(idx, 1)
  if (stopSources) {
    for (let i = 0; i < voice.sources.length; i++) safeStop(voice.sources[i])
  }
  for (let i = 0; i < voice.nodes.length; i++) safeDisconnect(voice.nodes[i])
  voice.sources.length = 0
  voice.nodes.length = 0
}

function disposeAllVoices(stopSources = true, group = null) {
  for (let i = voices.length - 1; i >= 0; i--) {
    if (!group || voices[i].group === group) disposeVoice(voices[i], stopSources)
  }
}

function pruneVoices(t) {
  for (let i = voices.length - 1; i >= 0; i--) {
    if (voices[i].end <= t) disposeVoice(voices[i], false)
  }
}

function countActiveSources() {
  let total = 0
  for (let i = 0; i < voices.length; i++) total += voices[i].sources.length
  return total
}

function reserveVoice(t, end, priority, group, estSources = 4) {
  pruneVoices(t)
  while (voices.length >= MAX_VOICES || countActiveSources() + estSources > MAX_SOURCES) {
    // 优先回收优先级更低或同级非关键且最早结束的声部，杜绝突发堆叠爆音或节点失控
    let victim = null
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i]
      if (v.priority > priority) continue
      if (v.priority === priority && priority >= 3) continue
      if (!victim || v.priority < victim.priority || (v.priority === victim.priority && v.end < victim.end)) {
        victim = v
      }
    }
    if (!victim) return null
    disposeVoice(victim, true)
  }
  const voice = { end, priority, group, sources: [], nodes: [], disposed: false }
  voices.push(voice)
  return voice
}

function trackNode(voice, node) {
  if (node) voice.nodes.push(node)
  return node
}

function trackSource(voice, src) {
  if (src) {
    voice.sources.push(src)
    voice.nodes.push(src)
  }
  return src
}

function bindVoiceEnd(voice) {
  const list = voice.sources
  if (!list.length) {
    disposeVoice(voice, false)
    return
  }
  let left = list.length
  const done = () => {
    left--
    if (left <= 0) disposeVoice(voice, false)
  }
  for (let i = 0; i < list.length; i++) {
    const src = list[i]
    if (!src) { done(); continue }
    try {
      src.onended = done
    } catch {
      done()
    }
  }
}

function resetGraph(clearAc = false) {
  disposeAllVoices(true)
  stopMusicScheduler()
  safeDisconnect(chimeBus)
  safeDisconnect(beastBus)
  safeDisconnect(musicBus)
  safeDisconnect(chimeReverbSend)
  safeDisconnect(beastReverbSend)
  safeDisconnect(musicReverbSend)
  safeDisconnect(reverbFilter)
  safeDisconnect(reverb)
  safeDisconnect(reverbWet)
  safeDisconnect(masterHp)
  safeDisconnect(masterLp)
  safeDisconnect(limiter)
  safeDisconnect(volume)
  volume = masterHp = masterLp = limiter = null
  chimeBus = beastBus = musicBus = null
  chimeReverbSend = beastReverbSend = musicReverbSend = reverbFilter = reverb = reverbWet = null
  noiseBuf = gritCurve = null
  beastState = null
  chimeLastAt = Object.create(null)
  lastChimeClock = -1
  if (clearAc) ac = null
}

function createNoiseBuffer(ctx) {
  if (typeof ctx.createBuffer !== 'function') return null
  try {
    const sr = safePos(ctx.sampleRate, 44100, 8000, 192000)
    const len = Math.max(256, Math.floor(sr * 1.6))
    const buf = ctx.createBuffer(1, len, sr)
    const d = buf.getChannelData(0)
    // 柔和粉棕混合噪声，保留空气感同时削弱刺耳高频颗粒
    let acc = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      acc = (acc + w * 0.085) * 0.925
      d[i] = clamp(acc * 2.7 + w * 0.26, -1, 1)
    }
    return buf
  } catch {
    return null
  }
}

function createReverbBuffer(ctx) {
  if (typeof ctx.createBuffer !== 'function') return null
  try {
    const sr = safePos(ctx.sampleRate, 44100, 8000, 192000)
    const len = Math.max(512, Math.floor(sr * 0.96))
    const preDelay = Math.floor(sr * 0.02)
    const buf = ctx.createBuffer(1, len, sr)
    const d = buf.getChannelData(0)
    // 无反馈循环的有限长脉冲响应：模拟旧石海岛开阔而克制的自然尾音
    let lp = 0
    for (let i = 0; i < len; i++) {
      if (i < preDelay) { d[i] = 0; continue }
      const u = (i - preDelay) / Math.max(1, len - preDelay)
      const fadeIn = u < 0.04 ? u / 0.04 : 1
      const env = fadeIn * Math.pow(1 - u, 2.7)
      const raw = (Math.random() * 2 - 1) * env
      lp += (raw - lp) * 0.22
      d[i] = clamp(lp * 1.35, -1, 1)
    }
    return buf
  } catch {
    return null
  }
}

function createGritCurve() {
  const n = 256
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    curve[i] = Math.tanh(x * 2.2) * 0.85
  }
  return curve
}

function makeFilter(type, freq, q = 0.7) {
  if (!ac || typeof ac.createBiquadFilter !== 'function') return null
  try {
    const f = ac.createBiquadFilter()
    f.type = type
    paramSet(f.frequency, Math.max(MIN_FREQ, freq), now())
    if (f.Q) paramSet(f.Q, Math.max(0.1, q), now())
    return f
  } catch {
    return null
  }
}

function ensureMaster() {
  if (!ac || ac.state === 'closed') return false
  if (typeof ac.createGain !== 'function' || !ac.destination) return false
  if (volume && volume.context === ac && chimeBus && beastBus) return true
  resetGraph(false)
  try {
    volume = ac.createGain()
    paramSet(volume.gain, enabled ? MASTER_GAIN : MIN_GAIN, now())
    volume.connect(ac.destination)

    let tail = volume
    if (typeof ac.createDynamicsCompressor === 'function') {
      try {
        limiter = ac.createDynamicsCompressor()
        paramSet(limiter.threshold, -12, now())
        paramSet(limiter.knee, 20, now())
        paramSet(limiter.ratio, 6, now())
        paramSet(limiter.attack, 0.005, now())
        paramSet(limiter.release, 0.18, now())
        limiter.connect(tail)
        tail = limiter
      } catch { limiter = null }
    }

    masterLp = makeFilter('lowpass', 6800, 0.65)
    if (masterLp) { masterLp.connect(tail); tail = masterLp }

    masterHp = makeFilter('highpass', 30, 0.7)
    if (masterHp) { masterHp.connect(tail); tail = masterHp }

    chimeBus = ac.createGain()
    paramSet(chimeBus.gain, CHIME_BUS_GAIN, now())
    chimeBus.connect(tail)

    beastBus = ac.createGain()
    paramSet(beastBus.gain, BEAST_BUS_GAIN, now())
    beastBus.connect(tail)

    musicBus = ac.createGain()
    paramSet(musicBus.gain, MUSIC_BUS_GAIN, now())
    musicBus.connect(tail)

    // 柔和海岸石廊混响支路（纯前馈 Convolver，无任何反馈通路，杜绝啸叫）
    if (typeof ac.createConvolver === 'function') {
      const ir = createReverbBuffer(ac)
      if (ir) {
        try {
          reverb = ac.createConvolver()
          reverb.buffer = ir
          reverbFilter = makeFilter('lowpass', 2400, 0.7)
          reverbWet = ac.createGain()
          paramSet(reverbWet.gain, REVERB_WET_GAIN, now())
          if (reverbFilter) {
            reverbFilter.connect(reverb)
          }
          reverb.connect(reverbWet)
          reverbWet.connect(tail)

          const revIn = reverbFilter || reverb
          chimeReverbSend = ac.createGain()
          paramSet(chimeReverbSend.gain, 0.28, now())
          chimeBus.connect(chimeReverbSend)
          chimeReverbSend.connect(revIn)

          beastReverbSend = ac.createGain()
          paramSet(beastReverbSend.gain, 0.18, now())
          beastBus.connect(beastReverbSend)
          beastReverbSend.connect(revIn)

          musicReverbSend = ac.createGain()
          paramSet(musicReverbSend.gain, 0.34, now())
          musicBus.connect(musicReverbSend)
          musicReverbSend.connect(revIn)
        } catch {
          safeDisconnect(chimeReverbSend)
          safeDisconnect(beastReverbSend)
          safeDisconnect(musicReverbSend)
          safeDisconnect(reverbFilter)
          safeDisconnect(reverb)
          safeDisconnect(reverbWet)
          chimeReverbSend = beastReverbSend = musicReverbSend = reverbFilter = reverb = reverbWet = null
        }
      }
    }

    noiseBuf = createNoiseBuffer(ac)
    gritCurve = createGritCurve()
    return true
  } catch {
    resetGraph(false)
    return false
  }
}

function init() {
  if (!enabled) return
  try {
    if (ac && ac.state === 'closed') resetGraph(true)
    if (!ac) {
      const Ctx = getAudioCtor()
      if (!Ctx) return
      ac = new Ctx()
      if (!ensureMaster()) { resetGraph(true); return }
    } else if (!ensureMaster()) {
      resetGraph(true)
      return
    }
    unlocked = true
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      Promise.resolve(ac.resume()).catch(() => {})
    }
    startMusicScheduler()
  } catch {}
}

function silenceAndSuspend() {
  stopMusicScheduler()
  disposeAllVoices(true)
  if (!ac || ac.state === 'closed') return
  if (volume) {
    const t0 = now()
    try {
      paramCancel(volume.gain, t0)
      paramSet(volume.gain, MIN_GAIN, t0)
    } catch {}
  }
  if (typeof ac.suspend === 'function') {
    try { Promise.resolve(ac.suspend()).catch(() => {}) } catch {}
  }
}

function onPointerDown() {
  if (!enabled) return
  if (ac && ac.state === 'running' && volume && chimeBus && beastBus) return
  init()
}

function onVisibilityChange() {
  if (!ac || ac.state === 'closed') return
  if (document.hidden) {
    stopMusicScheduler()
    if (ac.state === 'running' && typeof ac.suspend === 'function') {
      try { Promise.resolve(ac.suspend()).catch(() => {}) } catch {}
    }
  } else if (enabled && unlocked && ac.state === 'suspended' && typeof ac.resume === 'function') {
    try { Promise.resolve(ac.resume()).catch(() => {}) } catch {}
    startMusicScheduler()
  }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('visibilitychange', onVisibilityChange)
}

function envGain(voice, t0, peak, att, hold, rel) {
  const g = trackNode(voice, ac.createGain())
  const p = Math.max(MIN_GAIN * 2, safeNum(peak, 0.05))
  const a = Math.max(0.002, att)
  const h = Math.max(0, hold)
  const r = Math.max(0.018, rel)
  paramSet(g.gain, MIN_GAIN, t0)
  paramExp(g.gain, p, t0 + a)
  if (h > 0) paramSet(g.gain, Math.max(MIN_GAIN * 2, p * 0.9), t0 + a + h)
  paramExp(g.gain, MIN_GAIN, t0 + a + h + r)
  return g
}

function startSource(src, t0, offset) {
  if (offset !== undefined) {
    try { src.start(t0, offset) } catch { src.start(t0) }
  } else {
    src.start(t0)
  }
}

function addTone(voice, type, f0, f1, dur, peak, att, t0, dest, hold = 0) {
  if (typeof ac.createOscillator !== 'function') return
  const d = Math.max(0.025, dur)
  const a = Math.min(Math.max(0.002, att), d * 0.65)
  const h = Math.min(Math.max(0, hold), Math.max(0, d - a - 0.02))
  const rel = Math.max(0.02, d - a - h)
  const o = trackSource(voice, ac.createOscillator())
  const g = envGain(voice, t0, peak, a, h, rel)
  o.type = type
  const sf0 = Math.max(MIN_FREQ, safeNum(f0, 220))
  const sf1 = Math.max(MIN_FREQ, safeNum(f1, sf0))
  paramSet(o.frequency, sf0, t0)
  if (Math.abs(sf1 - sf0) > 0.01) paramExp(o.frequency, sf1, t0 + d, MIN_FREQ)
  o.connect(g)
  g.connect(dest)
  startSource(o, t0)
  o.stop(t0 + d + 0.04)
}

function addNoise(voice, type, f0, f1, q, dur, peak, att, t0, dest, hold = 0) {
  if (!noiseBuf || typeof ac.createBufferSource !== 'function') return
  const d = Math.max(0.025, dur)
  const a = Math.min(Math.max(0.002, att), d * 0.65)
  const h = Math.min(Math.max(0, hold), Math.max(0, d - a - 0.02))
  const rel = Math.max(0.02, d - a - h)
  const src = trackSource(voice, ac.createBufferSource())
  src.buffer = noiseBuf
  src.loop = true
  const g = envGain(voice, t0, peak, a, h, rel)
  const flt = trackNode(voice, makeFilter(type, Math.max(40, f0), q))
  if (flt) {
    const sf0 = Math.max(40, safeNum(f0, 300))
    const sf1 = Math.max(40, safeNum(f1, sf0))
    if (Math.abs(sf1 - sf0) > 0.5) paramExp(flt.frequency, sf1, t0 + d, 40)
    src.connect(flt)
    flt.connect(g)
  } else {
    src.connect(g)
  }
  g.connect(dest)
  const bufDur = safePos(noiseBuf.duration, 1.0, 0.05, 30)
  const off = Math.random() * Math.max(0, bufDur - 0.05)
  startSource(src, t0, off)
  src.stop(t0 + d + 0.05)
}

function addBronzeBell(voice, freq, t0, dur, peak, warmth = 0.5, dest = chimeBus) {
  // 古铜泛音结构：基频 + 微失谐八度泛音，温润克制且控制并发节点数
  const f = Math.max(MIN_FREQ, safeNum(freq, 440))
  const partials = [
    { mul: 1.0, amp: 1.0, decay: 1.0, type: 'sine' },
    { mul: 2.004, amp: 0.24 * (1.15 - warmth * 0.55), decay: 0.52, type: 'sine' }
  ]
  for (let i = 0; i < partials.length; i++) {
    const pt = partials[i]
    const pf = f * pt.mul
    if (pf > 5200) continue
    addTone(voice, pt.type, pf, pf * 0.996, dur * pt.decay, peak * pt.amp, 0.014, t0, dest)
  }
}

function addHornNote(voice, freq, fEnd, t0, dur, peak, dest = chimeBus) {
  const f0 = Math.max(MIN_FREQ, freq)
  const f1 = Math.max(MIN_FREQ, fEnd)
  const flt = trackNode(voice, makeFilter('lowpass', Math.min(920, f0 * 3.8), 1.35))
  const out = envGain(voice, t0, peak, Math.min(0.24, dur * 0.22), dur * 0.24, dur * 0.54)
  if (flt) {
    paramExp(flt.frequency, Math.min(460, f1 * 2.4), t0 + dur, 80)
    flt.connect(out)
    out.connect(dest)
  } else {
    out.connect(dest)
  }
  const target = flt || out
  if (typeof ac.createOscillator === 'function') {
    for (const [type, detune, amp] of [['sawtooth', 1.0, 0.62], ['triangle', 0.996, 0.55]]) {
      const o = trackSource(voice, ac.createOscillator())
      const og = trackNode(voice, ac.createGain())
      o.type = type
      paramSet(o.frequency, f0 * detune, t0)
      paramExp(o.frequency, f1 * detune, t0 + dur, MIN_FREQ)
      paramSet(og.gain, amp, t0)
      o.connect(og)
      og.connect(target)
      startSource(o, t0)
      o.stop(t0 + dur + 0.05)
    }
  }
  // 极克制的吹奏气息底噪
  addNoise(voice, 'bandpass', f0 * 2.1, f1 * 1.4, 2.2, dur * 0.9, peak * 0.28, 0.16, t0, dest)
}

// 北地民谣程序化背景乐：骨笛、风声、兽皮低鼓与持续五度低音，留白呼吸，随时代逐层加厚但不增网络请求
const MUSIC_STEP = 0.82
const MUSIC_D2 = 73.42
const MUSIC_A2 = 110.0
const MUSIC_D3 = 146.83
const MUSIC_D4 = 293.66
const MUSIC_E4 = 329.63
const MUSIC_F4 = 349.23
const MUSIC_G4 = 392.0
const MUSIC_A4 = 440.0
const MUSIC_BB4 = 466.16
const MUSIC_B4 = 493.88
const MUSIC_C5 = 523.25
const MUSIC_D5 = 587.33
const MUSIC_MOTIFS = [
  // 多利亚与自然小调交替，乐句之间保留明显呼吸与停顿
  [MUSIC_D4, 0, MUSIC_F4, 0, MUSIC_A4, 0, MUSIC_G4, 0, MUSIC_F4, MUSIC_E4, 0, MUSIC_D4, 0, 0, MUSIC_A4 * 0.75, 0],
  [MUSIC_D4, 0, MUSIC_G4, MUSIC_A4, 0, MUSIC_B4, 0, MUSIC_A4, MUSIC_G4, 0, MUSIC_F4, 0, MUSIC_E4, MUSIC_D4, 0, 0],
  [MUSIC_A4, 0, MUSIC_G4, MUSIC_F4, 0, MUSIC_E4, MUSIC_D4, 0, MUSIC_F4, 0, MUSIC_G4, 0, MUSIC_A4, MUSIC_B4, 0, 0],
  [MUSIC_D4, 0, 0, MUSIC_F4, MUSIC_G4, 0, MUSIC_BB4, 0, MUSIC_A4, MUSIC_G4, 0, MUSIC_F4, 0, MUSIC_D4, 0, 0],
  [MUSIC_D5, 0, MUSIC_C5, MUSIC_B4, 0, MUSIC_A4, 0, MUSIC_G4, MUSIC_A4, 0, MUSIC_B4, 0, MUSIC_A4, 0, MUSIC_F4, 0]
]

function stopMusicScheduler() {
  if (musicTimer !== null) {
    clearInterval(musicTimer)
    musicTimer = null
  }
  musicState = null
}

function startMusicScheduler() {
  if (!enabled || !unlocked || !ac || ac.state === 'closed') return
  if (typeof setInterval !== 'function' || musicTimer !== null) return
  musicState = { nextAt: now() + 1.7, step: 0, phrase: 0, motif: 0 }
  musicTimer = setInterval(musicTick, 460)
  if (musicTimer && typeof musicTimer.unref === 'function') musicTimer.unref()
}

function addMusicFlute(t0, freq, dur, peak) {
  if (!musicBus) return
  const voice = reserveVoice(t0, t0 + dur + 0.12, 0, 'music', 4)
  if (!voice) return
  const f = Math.max(MIN_FREQ, safeNum(freq, MUSIC_D4))
  const d = Math.max(0.35, safeNum(dur, 1.35))
  const p = clamp(safeNum(peak, 0.085), 0.02, 0.12)
  addTone(voice, 'sine', f, f * 0.997, d, p, 0.15, t0, musicBus, d * 0.24)
  addTone(voice, 'triangle', f * 2, f * 1.994, d * 0.82, p * 0.16, 0.2, t0, musicBus, 0)
  addNoise(voice, 'bandpass', f * 2.4, f * 1.9, 3.2, d * 0.8, p * 0.22, 0.17, t0, musicBus, 0)
  bindVoiceEnd(voice)
}

function addMusicDrone(t0, dur) {
  if (!musicBus) return
  const voice = reserveVoice(t0, t0 + dur + 0.25, 0, 'music', eraLevel >= 1 ? 3 : 2)
  if (!voice) return
  const d = Math.max(2, safeNum(dur, 13.8))
  addTone(voice, 'sine', MUSIC_D2, MUSIC_D2, d, 0.17, 1.8, t0, musicBus, d * 0.45)
  addTone(voice, 'sine', MUSIC_A2, MUSIC_A2 * 0.998, d, 0.11, 2.1, t0, musicBus, d * 0.42)
  if (eraLevel >= 1) addTone(voice, 'triangle', MUSIC_D3, MUSIC_D3, d * 0.9, 0.035, 2.4, t0, musicBus, d * 0.34)
  bindVoiceEnd(voice)
}

function addMusicWind(t0) {
  if (!musicBus) return
  const voice = reserveVoice(t0, t0 + 6.8, 0, 'music', 1)
  if (!voice) return
  addNoise(voice, 'bandpass', 520, 165, 1.25, 6.2, 0.065, 1.5, t0, musicBus, 2.0)
  bindVoiceEnd(voice)
}

function addMusicDrum(t0, peak) {
  if (!musicBus) return
  const voice = reserveVoice(t0, t0 + 0.95, 0, 'music', 2)
  if (!voice) return
  const p = clamp(safeNum(peak, 0.16), 0.04, 0.2)
  addTone(voice, 'sine', 86, 41, 0.58, p, 0.008, t0, musicBus, 0.03)
  addNoise(voice, 'lowpass', 195, 68, 0.9, 0.32, p * 0.42, 0.008, t0, musicBus, 0)
  bindVoiceEnd(voice)
}

function addMusicPluck(t0, freq, peak) {
  if (!musicBus) return
  const voice = reserveVoice(t0, t0 + 1.35, 0, 'music', 2)
  if (!voice) return
  const f = Math.max(MIN_FREQ, safeNum(freq, MUSIC_D4))
  const p = clamp(safeNum(peak, 0.045), 0.015, 0.07)
  addTone(voice, 'triangle', f, f * 0.998, 1.15, p, 0.008, t0, musicBus, 0)
  addTone(voice, 'sine', f * 2, f * 1.996, 0.8, p * 0.22, 0.01, t0, musicBus, 0)
  bindVoiceEnd(voice)
}

function playMusicStep(at, st) {
  const step = st.step
  const motif = MUSIC_MOTIFS[st.motif % MUSIC_MOTIFS.length]
  if (step === 0) {
    addMusicDrone(at, MUSIC_STEP * 16 + 0.8)
    addMusicDrum(at, 0.17)
    if (eraLevel >= 2) addMusicPluck(at, MUSIC_D3, 0.04)
  } else if (step === 8) {
    addMusicDrum(at, 0.11)
    if (eraLevel >= 3) addMusicDrum(at + MUSIC_STEP * 0.36, 0.06)
  } else if (eraLevel >= 3 && step === 12) {
    addMusicDrum(at, 0.07)
  }
  if (step === 3 && (st.phrase & 1) === 0) addMusicWind(at)
  else if (step === 10 && (st.phrase & 1) === 1) addMusicWind(at)
  const note = motif[step]
  if (note > 0) {
    const long = step === 0 || step === 15
    const dur = long ? 2.35 : 1.35
    const peak = Math.min(0.11, 0.085 + eraLevel * 0.007)
    addMusicFlute(at, note, dur, peak)
    if (eraLevel >= 1 && step === 8) addMusicFlute(at + 0.05, note * 0.667, 1.5, peak * 0.34)
    if (eraLevel >= 2 && (step === 4 || step === 12)) addMusicPluck(at + 0.04, note * 0.5, 0.036)
  }
}

function musicTick() {
  if (!enabled || !unlocked || !ac || ac.state !== 'running' || !musicBus) return
  if (typeof document !== 'undefined' && document.hidden) return
  const st = musicState
  if (!st) return
  const t = now()
  if (t < st.nextAt - 0.28) return
  if (t > st.nextAt + 0.9) {
    // 挂起恢复或时钟跳变时不补播积压音符，避免瞬时堆叠
    st.nextAt = t + 0.45
    return
  }
  const at = Math.max(st.nextAt, t + 0.03)
  playMusicStep(at, st)
  st.nextAt += MUSIC_STEP
  st.step = (st.step + 1) % 16
  if (st.step === 0) {
    st.phrase++
    const pool = eraLevel >= 2 ? MUSIC_MOTIFS.length : MUSIC_MOTIFS.length - 1
    st.motif = (st.motif + 1 + Math.floor(Math.random() * pool)) % pool
  }
}

export function chime(kind = 0) {
  if (!enabled || !ac || ac.state !== 'running' || !ensureMaster()) return
  const t0 = now()
  if (t0 < lastChimeClock - 0.05) chimeLastAt = Object.create(null)
  lastChimeClock = t0

  const k = Number.isFinite(Number(kind)) ? Math.trunc(Number(kind)) : 0
  const cd = CHIME_COOLDOWN[k] ?? 0.24
  if (k in chimeLastAt && t0 - chimeLastAt[k] < cd) return

  const prio = CHIME_PRIORITY[k] ?? 1
  const durMap = [1.55, 1.45, 1.65, 2.35, 1.30, 2.55, 1.50, 0.16, 0.34, 2.25, 2.85, 1.85]
  const estMap = [7, 8, 8, 10, 6, 11, 6, 2, 4, 8, 12, 6]
  const totalDur = durMap[k] ?? 1.2
  const voice = reserveVoice(t0, t0 + totalDur + 0.08, prio, 'chime', estMap[k] ?? 4)
  if (!voice) return
  chimeLastAt[k] = t0
  if (k === 5 || k === 10) eraLevel = Math.min(3, eraLevel + 1)

  if (k === 0) {
    // 甘霖：温润雨雾与清浅铜钟
    const notes = [392, 493.88, 587.33]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.11 * i, 1.25, 0.13, 0.65)
    addNoise(voice, 'bandpass', 1350, 660, 0.9, 1.15, 0.075, 0.18, t0, chimeBus)
  } else if (k === 1) {
    // 巧工：稳重五度铜音 + 低沉木石轻击
    const notes = [293.66, 392, 440]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.10 * i, 1.15, 0.14, 0.6)
    addTone(voice, 'triangle', 175, 88, 0.14, 0.12, 0.005, t0, chimeBus)
    addNoise(voice, 'bandpass', 540, 260, 1.6, 0.08, 0.09, 0.004, t0, chimeBus)
  } else if (k === 2) {
    // 召民：温和上行钟列
    const notes = [329.63, 392, 493.88, 587.33]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.105 * i, 1.25, 0.13, 0.62)
  } else if (k === 3) {
    // 接纳献礼：古铜祭磐与低沉殿钟余韵
    addTone(voice, 'sine', 146.83, 144, 2.25, 0.19, 0.025, t0, chimeBus)
    const notes = [293.66, 440, 587.33, 659.25]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.115 * i, 1.85, 0.16, 0.58)
    addNoise(voice, 'lowpass', 720, 280, 0.8, 0.7, 0.06, 0.04, t0, chimeBus)
  } else if (k === 4) {
    // 返还献礼：克制缓降的暖调收束
    const notes = [349.23, 293.66, 261.63]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.11 * i, 1.05, 0.12, 0.72)
  } else if (k === 5) {
    // 升级完成：低频铜底 + 递进古钟 + 轻风尾音
    addTone(voice, 'triangle', 130.81, 130.81, 2.15, 0.11, 0.18, t0, chimeBus, 0.55)
    addTone(voice, 'sine', 196, 196, 2.25, 0.12, 0.22, t0, chimeBus, 0.45)
    const notes = [261.63, 329.63, 392, 523.25]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.12 * i, 1.95, 0.17, 0.55)
    addNoise(voice, 'bandpass', 520, 260, 1.2, 1.5, 0.055, 0.24, t0, chimeBus)
  } else if (k === 6) {
    // 新的献礼：礼貌而清晰的祭坛提示
    const notes = [493.88, 587.33, 739.99]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.115 * i, 1.22, 0.13, 0.56)
  } else if (k === 7) {
    // 点选 / 开关音效：轻巧木石轻叩，日常不吵耳
    addTone(voice, 'sine', 340, 240, 0.11, 0.07, 0.005, t0, chimeBus)
    addNoise(voice, 'bandpass', 920, 460, 2.0, 0.05, 0.038, 0.003, t0, chimeBus)
  } else if (k === 8) {
    // 分工 / 集结 / 策略：克制确认双音
    addBronzeBell(voice, 293.66, t0, 0.24, 0.085, 0.72)
    addBronzeBell(voice, 440, t0 + 0.075, 0.24, 0.075, 0.75)
  } else if (k === 9) {
    // 施雷：短促电弧裂响 + 低频气压重击 + 两段远近滚动雷鸣 + 柔和尾音
    addNoise(voice, 'bandpass', 2350, 620, 1.2, 0.11, 0.26, 0.003, t0, chimeBus)
    addTone(voice, 'sine', 118, 32, 0.52, 0.42, 0.005, t0, chimeBus)
    addTone(voice, 'triangle', 168, 46, 0.24, 0.20, 0.004, t0, chimeBus)
    addNoise(voice, 'lowpass', 560, 118, 0.9, 1.45, 0.30, 0.03, t0 + 0.03, chimeBus, 0.14)
    addNoise(voice, 'lowpass', 220, 56, 0.95, 2.05, 0.26, 0.22, t0 + 0.16, chimeBus, 0.28)
    addBronzeBell(voice, 146.83, t0, 1.25, 0.11, 0.7)
  } else if (k === 10) {
    // 升阶 / 兽王落败：庄重铜锣与远古号音和弦
    addTone(voice, 'sine', 98, 95, 2.65, 0.22, 0.04, t0, chimeBus, 0.25)
    addHornNote(voice, 146.83, 146.83, t0, 2.2, 0.14, chimeBus)
    const notes = [293.66, 440, 587.33, 739.99]
    for (let i = 0; i < notes.length; i++) addBronzeBell(voice, notes[i], t0 + 0.125 * i, 2.15, 0.16, 0.52)
  } else if (k === 11) {
    // 敌袭波次：低沉古铜警戒号角，庄重但不刺耳
    addHornNote(voice, 110, 98, t0, 1.72, 0.22, chimeBus)
    addHornNote(voice, 164.81, 146.83, t0 + 0.08, 1.56, 0.12, chimeBus)
  } else {
    addBronzeBell(voice, 392, t0, 0.9, 0.11, 0.68)
  }

  bindVoiceEnd(voice)
}

export function audioActive() {
  return enabled
}

export function toggleAudio() {
  enabled = !enabled
  if (enabled) {
    init()
    if (ac && volume) {
      const t0 = now()
      try {
        paramCancel(volume.gain, t0)
        paramSet(volume.gain, Math.max(MIN_GAIN, safeNum(volume.gain.value, MASTER_GAIN)), t0)
        paramLinear(volume.gain, MASTER_GAIN, t0 + 0.035)
      } catch {}
    }
    chime(7)
  } else {
    beastState = null
    silenceAndSuspend()
  }
}

// 巨兽程序化拟音：克制、厚重、上升沿触发，带冷却、优先级与自动资源回收
function sfxStep(lv, alt, rage) {
  const t0 = now(), p = alt ? 0.93 : 1.05
  const voice = reserveVoice(t0, t0 + 0.28, 0, 'beast', 3)
  if (!voice) return
  addTone(voice, 'sine', 68 * p + rage * 5, 28, 0.18, 0.21 * lv, 0.008, t0, beastBus)
  addNoise(voice, 'lowpass', 190 * p, 78, 1.0, 0.14, 0.14 * lv, 0.006, t0, beastBus)
  addNoise(voice, 'bandpass', 420 * p, 180, 1.6, 0.09, 0.07 * lv, 0.005, t0, beastBus)
  bindVoiceEnd(voice)
}

function sfxRoar(lv, rage) {
  const t0 = now(), dur = 1.08 + rage * 0.2, base = 58 + rage * 12
  const voice = reserveVoice(t0, t0 + dur + 0.1, 4, 'beast', 5)
  if (!voice) return

  // 双共振峰喉腔滤波 + 柔和饱和，模拟厚重胸腔共鸣与张颌变化
  const formantA = trackNode(voice, makeFilter('bandpass', 220, 1.85))
  const formantB = trackNode(voice, makeFilter('bandpass', 620, 2.2))
  const out = envGain(voice, t0, 0.36 * lv, 0.075, dur * 0.30, dur * 0.625)
  out.connect(beastBus)

  let srcTarget = out
  if (formantA) {
    paramExp(formantA.frequency, 520 + rage * 110, t0 + dur * 0.26, 80)
    paramExp(formantA.frequency, 165, t0 + dur, 60)
    formantA.connect(out)
    srcTarget = formantA
  }
  if (formantB) {
    const fbg = trackNode(voice, ac.createGain())
    paramSet(fbg.gain, 0.34, t0)
    paramExp(formantB.frequency, 1080 + rage * 140, t0 + dur * 0.24, 160)
    paramExp(formantB.frequency, 410, t0 + dur, 120)
    formantB.connect(fbg)
    fbg.connect(out)
  }

  let shaper = null
  if (gritCurve && typeof ac.createWaveShaper === 'function') {
    try {
      shaper = trackNode(voice, ac.createWaveShaper())
      shaper.curve = gritCurve
      shaper.connect(srcTarget)
      if (formantB) shaper.connect(formantB)
    } catch { shaper = null }
  }

  if (typeof ac.createOscillator === 'function') {
    const osc = trackSource(voice, ac.createOscillator())
    const sub = trackSource(voice, ac.createOscillator())
    const lfo = trackSource(voice, ac.createOscillator())
    const lfoG = trackNode(voice, ac.createGain())

    osc.type = 'sawtooth'
    sub.type = 'triangle'
    paramSet(osc.frequency, base * 1.03, t0)
    paramExp(osc.frequency, base * 1.24, t0 + dur * 0.18, MIN_FREQ)
    paramExp(osc.frequency, base * 0.62, t0 + dur, MIN_FREQ)

    paramSet(sub.frequency, base * 0.5, t0)
    paramExp(sub.frequency, base * 0.35, t0 + dur, MIN_FREQ)

    lfo.type = 'sine'
    paramSet(lfo.frequency, 22 + rage * 6, t0)
    paramSet(lfoG.gain, 13 + rage * 7, t0)
    lfo.connect(lfoG)
    lfoG.connect(osc.frequency)

    const subG = envGain(voice, t0, 0.30 * lv, 0.065, dur * 0.28, dur * 0.655)
    osc.connect(shaper || srcTarget)
    if (!shaper && formantB) osc.connect(formantB)
    sub.connect(subG)
    subG.connect(beastBus)

    lfo.start(t0); osc.start(t0); sub.start(t0)
    lfo.stop(t0 + dur + 0.05)
    osc.stop(t0 + dur + 0.05)
    sub.stop(t0 + dur + 0.05)
  }

  // 温热喘息与沙哑气浪层
  addNoise(voice, 'bandpass', 390, 185, 1.9, dur * 0.96, 0.22 * lv, 0.08, t0, beastBus)
  addNoise(voice, 'bandpass', 960, 480, 1.5, dur * 0.72, 0.075 * lv, 0.06, t0 + 0.04, beastBus)
  bindVoiceEnd(voice)
}

function sfxWind(lv) {
  const t0 = now()
  const voice = reserveVoice(t0, t0 + 0.48, 2, 'beast', 2)
  if (!voice) return
  addTone(voice, 'triangle', 44, 84, 0.38, 0.14 * lv, 0.16, t0, beastBus)
  addNoise(voice, 'bandpass', 130, 390, 1.6, 0.36, 0.14 * lv, 0.14, t0, beastBus)
  bindVoiceEnd(voice)
}

function sfxLeap(lv) {
  const t0 = now()
  const voice = reserveVoice(t0, t0 + 0.42, 2, 'beast', 2)
  if (!voice) return
  addTone(voice, 'sine', 92, 42, 0.26, 0.18 * lv, 0.015, t0, beastBus)
  addNoise(voice, 'bandpass', 210, 660, 1.3, 0.30, 0.17 * lv, 0.025, t0, beastBus)
  bindVoiceEnd(voice)
}

function sfxImpact(lv) {
  const t0 = now()
  const voice = reserveVoice(t0, t0 + 0.80, 4, 'beast', 4)
  if (!voice) return
  // 分层砸地：深沉地鸣 + 胸骨冲击 + 岩土初裂 + 尘砾沉降尾音
  addTone(voice, 'sine', 108, 26, 0.50, 0.48 * lv, 0.006, t0, beastBus)
  addTone(voice, 'triangle', 168, 42, 0.20, 0.25 * lv, 0.004, t0, beastBus)
  addNoise(voice, 'lowpass', 1080, 175, 0.9, 0.11, 0.26 * lv, 0.004, t0, beastBus)
  addNoise(voice, 'lowpass', 290, 68, 1.05, 0.68, 0.26 * lv, 0.022, t0 + 0.01, beastBus)
  bindVoiceEnd(voice)
}

function sfxHit(lv) {
  const t0 = now()
  const voice = reserveVoice(t0, t0 + 0.22, 2, 'beast', 3)
  if (!voice) return
  addTone(voice, 'triangle', 205, 78, 0.12, 0.17 * lv, 0.005, t0, beastBus)
  addNoise(voice, 'bandpass', 520, 240, 1.75, 0.11, 0.14 * lv, 0.005, t0, beastBus)
  addTone(voice, 'sawtooth', 112, 62, 0.13, 0.075 * lv, 0.008, t0, beastBus)
  bindVoiceEnd(voice)
}

function sfxFallGroan(lv) {
  const t0 = now(), dur = 1.42
  const voice = reserveVoice(t0, t0 + dur + 0.1, 4, 'beast', 3)
  if (!voice) return
  const lp = trackNode(voice, makeFilter('lowpass', 320, 1.1))
  const dest = lp || beastBus
  if (lp) {
    paramExp(lp.frequency, 92, t0 + dur, 50)
    lp.connect(beastBus)
  }
  addTone(voice, 'sawtooth', 72, 25, dur, 0.14 * lv, 0.09, t0, dest)
  addTone(voice, 'sine', 45, 20, dur, 0.28 * lv, 0.08, t0, beastBus)
  addNoise(voice, 'bandpass', 430, 100, 1.75, dur * 0.96, 0.20 * lv, 0.11, t0, beastBus)
  bindVoiceEnd(voice)
}

function sfxFallThud(lv) {
  const t0 = now()
  const voice = reserveVoice(t0, t0 + 0.68, 4, 'beast', 2)
  if (!voice) return
  addTone(voice, 'sine', 76, 23, 0.54, 0.42 * lv, 0.008, t0, beastBus)
  addNoise(voice, 'lowpass', 250, 65, 1.0, 0.52, 0.22 * lv, 0.015, t0, beastBus)
  bindVoiceEnd(voice)
}

export function beastAudio(pose) {
  if (!pose) {
    beastState = null
    disposeAllVoices(true, 'beast')
    return
  }
  if (!enabled) {
    beastState = null
    return
  }
  if (!ac || ac.state !== 'running' || !ensureMaster()) return
  const time = safeNum(pose.time, NaN)
  if (!Number.isFinite(time)) return
  const phase = safeNum(pose.phase, 0)
  const walk = clamp(safeNum(pose.walk, 0), 0, 1)
  const roar = clamp(safeNum(pose.roar, 0), 0, 1)
  const wind = clamp(safeNum(pose.wind, 0), 0, 1)
  const leap = clamp(safeNum(pose.leap, 0), 0, 1)
  const impact = clamp(safeNum(pose.impact, 0), 0, 1)
  const hit = clamp(safeNum(pose.hit, 0), 0, 1)
  const rage = clamp(safeNum(pose.rage, 0), 0, 1)
  const fall = clamp(safeNum(pose.fall, 0), 0, 1)
  const fade = 1 - clamp(safeNum(pose.fade, 0), 0, 1)

  if (!beastState || beastState.ac !== ac || time < beastState.time - 0.05 || time - beastState.time > 1.5) {
    const baseCd = time - 10
    beastState = {
      ac,
      time,
      phase,
      stepBucket: Math.floor(phase / Math.PI),
      roar,
      wind,
      leap,
      impact,
      hit,
      fall,
      fallen: fall >= 0.72,
      groaned: fall >= 0.04,
      cd: { step: baseCd, roar: baseCd, wind: baseCd, leap: baseCd, impact: baseCd, hit: baseCd, groan: baseCd, fall: baseCd }
    }
    return
  }

  const s = beastState, dt = time - s.time
  if (dt <= 0.0005) return // 暂停或同帧重复调用，不触发新音效
  s.time = time
  s.phase = phase
  if (fall < 0.01) { s.groaned = false; s.fallen = false }

  if (fade > 0.02) {
    // 死亡哀嚎与重摔（每次倒下各触发一次，带冷却防抖）
    if (fall >= 0.04 && !s.groaned && time - s.cd.groan > 1.8) {
      sfxFallGroan(fade); s.groaned = true; s.cd.groan = time
    }
    if (fall >= 0.72 && !s.fallen && time - s.cd.fall > 1.8) {
      sfxFallThud(fade); s.fallen = true; s.cd.fall = time
    }
    // 砸地冲击（落地从 1 衰减至 0，仅在起峰触发一次）
    if (impact >= 0.55 && (impact - s.impact > 0.24 || s.impact < 0.32) && time - s.cd.impact > 0.55) {
      sfxImpact(fade * (0.70 + 0.30 * impact)); s.cd.impact = time
    }
    // 咆哮（上升沿触发，严格冷却防刷屏）
    if (roar >= 0.44 && s.roar < 0.44 && fall < 0.2 && time - s.cd.roar > 1.55) {
      sfxRoar(fade * (0.76 + 0.24 * rage), rage); s.cd.roar = time
    }
    // 蓄力与跃起
    if (wind >= 0.36 && s.wind < 0.36 && fall < 0.15 && time - s.cd.wind > 1.3) {
      sfxWind(fade * (0.65 + 0.35 * wind)); s.cd.wind = time
    }
    if (leap >= 0.36 && s.leap < 0.36 && fall < 0.15 && time - s.cd.leap > 1.1) {
      sfxLeap(fade * (0.72 + 0.28 * leap)); s.cd.leap = time
    }
    // 受击短促反馈
    if (hit >= 0.34 && (hit - s.hit > 0.16 || s.hit < 0.18) && fall < 0.9 && time - s.cd.hit > 0.36) {
      sfxHit(fade * (0.55 + 0.45 * hit)); s.cd.hit = time
    }
    // 脚步（按走路周期 π 过零交替触发，避开腾空与砸地）
    const bucket = Math.floor(phase / Math.PI)
    if (bucket !== s.stepBucket) {
      s.stepBucket = bucket
      if (walk > 0.26 && fall < 0.08 && leap < 0.25 && impact < 0.25 && time - s.cd.step > 0.30) {
        sfxStep(fade * (0.34 + 0.66 * walk) * (1 + rage * 0.14), bucket & 1, rage); s.cd.step = time
      }
    }
  } else {
    s.stepBucket = Math.floor(phase / Math.PI)
  }

  s.roar = roar
  s.wind = wind
  s.leap = leap
  s.impact = impact
  s.hit = hit
  s.fall = fall
}
