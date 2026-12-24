import assert from 'node:assert/strict'
import {suggestLesson,bindLessonConfig} from './lessonDirector.js'

const clone = o => JSON.parse(JSON.stringify(o))
const HINT = /PCVR|AI 议事|配置模型/

function makeT({age = 9, focus = '', source = '', motherSkills = [70.4, 20.2, 35.6, 120], fatherSkills = [-5, 65.5, 40, 30]} = {}) {
  const child = {
    id: 'C1', name: '测试孩子', age,
    parents: [0, 1],
    mind: { axes: [60, 40, 75, 55], practice: [1, 0, 2, 0], traits: ['好奇', '有耐心'], focus, source }
  }
  const t = {
    count: 12, day: 5, stageName: '定居氏族', season: { name: '春' }, food: 34, wood: 29,
    society: { trust: 62 },
    people: [
      { i: 0, name: '母亲', skills: motherSkills, life: { id: 'A0', mind: { practice: [1, 0, 2, 0], focus: 'forage' } } },
      { i: 1, name: '父亲', skills: fatherSkills, life: { id: 'A1', mind: { practice: [15, 65, 40, 30], focus: 'wood' } } }
    ],
    family: { children: [child] }
  }
  return { t, child }
}

function replying(body = { topic: 'craft' }) {
  const calls = []
  const send = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    return { ok: true, json: async () => body }
  }
  return { calls, send }
}

function deferred() {
  let resolve, reject
  const call = { called: 0 }
  const send = (url, init) => {
    call.called++
    call.url = url
    call.init = init
    return new Promise((res, rej) => {
      resolve = v => res({ ok: true, json: async () => v })
      reject = rej
    })
  }
  return { call, send, resolve: v => resolve(v), reject: e => reject(e) }
}

// 1. settings 模式白名单、实时第三方配置沿用与父母真实技能
{
  const modes = [
    {
      raw: { mode: 'chat', base: 'https://model.example/v1', model: 'm1', key: 'chat-secret', jsonMode: false, judge: 'jev', judgeKey: 'rank-secret', judgeModel: 'jm', extra: '隐藏' },
      clean: { mode: 'chat', base: 'https://model.example/v1', key: 'chat-secret', model: 'm1', jsonMode: false }
    },
    {
      raw: { mode: 'judge', judge: 'subq', judgeKey: 'rank-secret', judgeModel: 'jm', base: 'https://evil.example/v1', key: 'chat-secret', model: 'm1', extra: '隐藏' },
      clean: { mode: 'judge', judgeKey: 'rank-secret', judge: 'subq', judgeModel: 'jm' }
    },
    {
      raw: { mode: 'server', key: 'chat-secret', judgeKey: 'rank-secret', base: 'https://evil.example/v1', model: 'm1', extra: '隐藏' },
      clean: { mode: 'server' }
    }
  ]
  for (const { raw, clean } of modes) {
    const { t } = makeT()
    const { calls, send } = replying({ topic: 'wood' })
    const out = await suggestLesson(t, 'C1', { settings: raw, send })
    assert.deepEqual(out, { id: 'C1', topic: 'wood', source: 'ai' })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/lesson')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.cache, 'no-store')
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
    assert.ok(calls[0].init.signal instanceof AbortSignal)
    const body = calls[0].body
    assert.deepEqual(Object.keys(body).sort(), ['child', 'day', 'food', 'parents', 'population', 'season', 'settings', 'stage', 'trust', 'wood'])
    assert.deepEqual(body.settings, clean, 'settings 必须按模式白名单裁剪')
    assert.equal(JSON.stringify(body).includes('隐藏'), false)
    assert.equal(JSON.stringify(body).includes('测试孩子'), false)
    assert.equal(JSON.stringify(body).includes('母亲'), false)
    assert.deepEqual(body.child, { age: 9, axes: [60, 40, 75, 55], practice: [1, 0, 2, 0], traits: ['好奇', '有耐心'], focus: '' })
    assert.deepEqual(body.parents, [
      { relation: 'mother', practice: [70, 20, 36, 100], focus: 'forage' },
      { relation: 'father', practice: [15, 66, 40, 30], focus: 'wood' }
    ])
    const text = JSON.stringify(body)
    if (raw.mode === 'chat') assert.equal(text.includes('rank-secret'), false)
    else assert.equal(text.includes('chat-secret'), false)
  }
  {
    const { t } = makeT()
    const state = { ready: true, settings: { mode: 'chat', base: 'https://model.example/v1', model: 'third-party', key: 'k', jsonMode: true } }
    bindLessonConfig(t, () => state.ready ? { settings: state.settings } : null)
    const { calls, send } = replying({ topic: 'craft' })
    const first = await suggestLesson(t, 'C1', { send })
    assert.equal(first.topic, 'craft')
    assert.deepEqual(calls[0].body.settings, { mode: 'chat', base: 'https://model.example/v1', key: 'k', model: 'third-party', jsonMode: true })
    state.settings = { mode: 'judge', judge: 'jev', judgeKey: 'jk', judgeModel: 'jm' }
    await suggestLesson(t, 'C1', { send })
    assert.deepEqual(calls[1].body.settings, { mode: 'judge', judgeKey: 'jk', judge: 'jev', judgeModel: 'jm' })
    state.ready = false
    await assert.rejects(() => suggestLesson(t, 'C1', { send }), HINT)
    assert.equal(calls.length, 2)
  }
  console.log('PASS settings 模式白名单 第三方实时配置 父母技能')
}

// 2. 读档无请求 不沿用旧对象绑定 不猜 t 上的凭据 不向危险地址发 key
{
  const { t } = makeT()
  t.lessonAI = { mode: 'chat', base: 'https://model.example/v1', model: 'm1', key: 'bad-secret' }
  t.aiConfig = clone(t.lessonAI)
  t.modelConfig = clone(t.lessonAI)
  t.modelSettings = clone(t.lessonAI)
  t.settings = clone(t.lessonAI)
  let called = 0
  const send = async () => { called++; return { ok: true, json: async () => ({ topic: 'craft' }) } }
  await assert.rejects(() => suggestLesson(t, 'C1', { send }), HINT)
  assert.equal(called, 0, '未绑定时不得从 t 猜配置或发请求')
  bindLessonConfig(t, () => null)
  await assert.rejects(() => suggestLesson(t, 'C1', { send }), HINT)
  assert.equal(called, 0)
  // 读档/重开生成的新对象没有绑定，旧注册不能泄漏配置
  const other = makeT().t
  bindLessonConfig(t, () => ({ settings: { mode: 'server' } }))
  await suggestLesson(t, 'C1', { send })
  assert.equal(called, 1)
  await assert.rejects(() => suggestLesson(other, 'C1', { send }), HINT)
  assert.equal(called, 1, '新读档对象不应继承旧对象配置')
  // file 页面与未配置模式明确提示且不请求
  const prevLocation = globalThis.location
  try {
    globalThis.location = { protocol: 'file:' }
    await assert.rejects(() => suggestLesson(makeT().t, 'C1', { settings: { mode: 'server' }, send }), HINT)
  } finally {
    if (prevLocation === undefined) delete globalThis.location
    else globalThis.location = prevLocation
  }
  assert.equal(called, 1)
  for (const raw of [
    { mode: 'chat', base: '', model: 'm1', key: 'chat-secret' },
    { mode: 'chat', base: 'http://evil.example/v1', model: 'm1', key: 'chat-secret' },
    { mode: 'chat', base: 'https://user@evil.example/v1', model: 'm1', key: 'chat-secret' },
    { mode: 'judge', judge: 'subq', judgeKey: '' },
    { mode: 'judge', judge: 'none', judgeKey: 'jk' },
    {}
  ]) {
    await assert.rejects(() => suggestLesson(makeT().t, 'C1', { settings: raw, send }), HINT)
  }
  assert.equal(called, 1, '未配置或不安全地址不得发送请求')
  console.log('PASS 读档无请求 不猜凭据 file与未配置提示 拒绝危险地址')
}

// 3. 等待中状态校验 单请求 生日不误废 成年/换人/手动改方向作废
{
  const { t, child } = makeT()
  const d = deferred()
  const first = suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d.send })
  await assert.rejects(() => suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d.send }), /正在等待/)
  assert.equal(d.call.called, 1)
  d.resolve({ topic: 'craft' })
  assert.equal((await first).topic, 'craft')
  assert.equal((await suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: async () => ({ ok: true, json: async () => ({ topic: 'wood' }) }) })).topic, 'wood')

  // 生日只涨年龄且仍是同一个孩子，结果保留
  const d1 = deferred()
  const p1 = suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d1.send })
  child.age = 10
  d1.resolve({ topic: 'forage' })
  assert.equal((await p1).topic, 'forage')

  // 成年作废
  const d2 = deferred()
  const p2 = suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d2.send })
  child.age = 18
  d2.resolve({ topic: 'forage' })
  await assert.rejects(() => p2, /孩子状态已变化/)
  child.age = 10

  // 本人不是同一个（同 id 新对象）作废
  const d3 = deferred()
  const p3 = suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d3.send })
  t.family.children[0] = { ...clone(child), mind: clone(child.mind) }
  d3.resolve({ topic: 'ritual' })
  await assert.rejects(() => p3, /孩子状态已变化/)
  t.family.children[0] = child

  // 手动教育方向变更作废
  const d4 = deferred()
  const p4 = suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: d4.send })
  child.mind.focus = 'wood'
  child.mind.source = 'player'
  d4.resolve({ topic: 'craft' })
  await assert.rejects(() => p4, /孩子状态已变化/)
  console.log('PASS 等待中单请求 生日保留 成年/换人/手动方向变更作废')
}

// 4. 超时中止并释放等待锁 非法返回不落地
{
  const { t } = makeT()
  let initRef = null
  const send = (url, init) => { initRef = init; return new Promise(() => {}) }
  await assert.rejects(() => suggestLesson(t, 'C1', { settings: { mode: 'server' }, send, timeoutMs: 15 }), /超时/)
  assert.equal(initRef.signal.aborted, true, '超时后应中止请求')
  // 等待锁已释放
  const ok = await suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: async () => ({ ok: true, json: async () => ({ topic: 'ritual' }) }) })
  assert.equal(ok.topic, 'ritual')
  await assert.rejects(() => suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: async () => ({ ok: true, json: async () => ({ topic: 'craft', extra: 1 }) }) }), /有效/)
  await assert.rejects(() => suggestLesson(t, 'C1', { settings: { mode: 'server' }, send: async () => ({ ok: false, status: 504, json: async () => ({}) }) }), /超时/)
  console.log('PASS 超时中止 释放等待锁 非法返回拒绝')
}
console.log('ALL PASS test_lesson_director')
