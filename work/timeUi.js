const LAST_HTML = `<div class="tj-last" id="jumpLast" hidden>
<div class="tj-last-head"><span>上次跳跃 <i id="jumpLastKind"></i></span><span id="jumpLastMeta"></span></div>
<div class="tj-last-grid" id="jumpLastGrid"></div>
</div>`
const POP_HTML = `<div id="timeJumpPop" role="dialog" aria-modal="false" aria-labelledby="timeJumpTitle" hidden>
<form id="jumpForm" novalidate autocomplete="off">
<div class="tj-title" id="timeJumpTitle">时间跳跃 <small>1年=4天</small></div>
<label class="tj-field" for="jumpAmount">跳过时长
<span class="tj-input"><input id="jumpAmount" type="text" inputmode="numeric" pattern="[0-9]*" value="1" maxlength="6" autocomplete="off" spellcheck="false" aria-describedby="jumpHint"><select id="jumpUnit" aria-label="时间单位"><option value="day">日</option><option value="day">天</option><option value="year">年</option></select></span>
</label>
<div class="tj-preview"><span>预览目标</span><b id="jumpPreview"></b></div>
<div class="tj-hint" id="jumpHint">1年=4天 · 可输入 3日、5天、20年 · 最多 1000年 或 4000天</div>
${LAST_HTML}
<div class="tj-err" id="jumpError" role="alert" hidden></div>
<div class="tj-actions"><button id="jumpCancel" type="button">取消</button><button id="jumpStart" type="button">开始跳跃</button></div>
</form>
</div>`
const HUD_HTML = `<div id="timeJumpHud" hidden aria-live="polite">
<div class="tj-hud-head"><span>时间跳跃</span><span id="jumpActual"></span></div>
<div class="tj-hud-track"><i id="jumpHudBar"></i></div>
<div class="tj-hud-foot"><span id="jumpHudDay"></span><span id="jumpWait" hidden>等待模型</span><button id="jumpStop" type="button" title="停止跳跃并暂停">停止</button></div>
</div>`

const STYLE_HTML = `<style id="timeJumpStyle">
#timeJumpPop{max-height:calc(100vh - 88px);overflow-y:auto;box-sizing:border-box;overscroll-behavior:contain;scrollbar-width:thin}
#timeJumpPop .tj-last{margin-top:9px;padding:8px 9px 9px;border:1px solid #86a9ad3d;border-radius:9px;background:linear-gradient(160deg,#0b202bcc,#07151fb3)}
#timeJumpPop .tj-last-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px;row-gap:4px;color:#f7dfa6;font-size:12.5px;letter-spacing:.4px}
#timeJumpPop .tj-last-head>span:first-child{white-space:nowrap}
#timeJumpPop #jumpLastKind{font-style:normal;font-size:10px;font-weight:normal;margin-left:3px;padding:1px 5px;border:1px solid #8fd8c266;border-radius:6px;color:#9fe0c2;letter-spacing:.5px;white-space:nowrap}
#timeJumpPop #jumpLastKind.abort{border-color:#ffb6a666;color:#ffb6a6}
#timeJumpPop #jumpLastMeta{flex-basis:100%;min-width:0;color:#a9c6c6;font-size:10.5px;white-space:normal;overflow-wrap:anywhere}
#timeJumpPop .tj-last-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 6px;margin-top:7px}
#timeJumpPop .tj-stat{display:flex;align-items:baseline;justify-content:space-between;gap:5px;min-width:0;padding:3px 6px;border:1px solid #86a9ad1f;border-radius:6px;background:#06131b80}
#timeJumpPop .tj-stat.wide{grid-column:1/-1}
#timeJumpPop .tj-stat em{font-style:normal;font-size:10.5px;color:#a8c4c5;white-space:nowrap}
#timeJumpPop .tj-stat b{font:12px/1.2 Georgia,'Times New Roman',serif;color:#ffe3a6;font-variant-numeric:tabular-nums;white-space:nowrap}
#timeJumpPop .tj-stat b.up{color:#9fe0c2}
#timeJumpPop .tj-stat b.down{color:#ffb6a6}
</style>`
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const fmtSpeed = v => {
  const n = Number(v)
  if (!Number.isFinite(n)) return '0'
  return String(Math.round(n * 100) / 100)
}
const fmtDay = n => String(Math.max(0, Math.round(Number.isFinite(+n) ? +n : 0)))

function ensureDom() {
  const clock = document.querySelector('#clock')
  const glass = clock?.querySelector('.glass')
  if (!document.getElementById('timeJump')) {
    const btn = document.createElement('button')
    btn.id = 'timeJump'
    btn.type = 'button'
    btn.textContent = '跳跃'
    btn.title = '跳跃时间'
    btn.setAttribute('aria-haspopup', 'dialog')
    btn.setAttribute('aria-expanded', 'false')
    btn.setAttribute('aria-controls', 'timeJumpPop')
    if (glass) glass.appendChild(btn)
  }
  if (!document.getElementById('timeJumpStyle') && document.head) document.head.insertAdjacentHTML('beforeend', STYLE_HTML)
  if (!document.getElementById('timeJumpPop') && document.body) document.body.insertAdjacentHTML('beforeend', POP_HTML)
  const pop = document.getElementById('timeJumpPop')
  if (pop && !document.getElementById('jumpPolicy')) {
    pop.querySelector('#jumpHint')?.insertAdjacentHTML('afterend', '<div class="tj-hint" id="jumpPolicy"></div>')
  }
  if (pop && !document.getElementById('jumpLast')) {
    const actions = pop.querySelector('.tj-actions')
    if (actions) actions.insertAdjacentHTML('beforebegin', LAST_HTML)
    else pop.insertAdjacentHTML('beforeend', LAST_HTML)
  }
  if (!document.getElementById('timeJumpHud') && document.body) document.body.insertAdjacentHTML('beforeend', HUD_HTML)
  if (!document.getElementById('timeActual') && glass) {
    const span = document.createElement('span')
    span.id = 'timeActual'
    span.hidden = true
    glass.appendChild(span)
  }
}

export function installTimeUI({ t, flow, toast }) {
  ensureDom()
  const $ = id => document.getElementById(id)
  const els = {
    btn: $('timeJump'), glass: document.querySelector('#clock .glass'),
    pop: $('timeJumpPop'), hud: $('timeJumpHud'),
    form: $('jumpForm'), amount: $('jumpAmount'), unit: $('jumpUnit'),
    preview: $('jumpPreview'), start: $('jumpStart'), cancel: $('jumpCancel'),
    error: $('jumpError'), stop: $('jumpStop'), timeActual: $('timeActual'),
    hudActual: $('jumpActual'), hudDay: $('jumpHudDay'), hudBar: $('jumpHudBar'), hudWait: $('jumpWait'),
    last: $('jumpLast'), lastKind: $('jumpLastKind'), lastMeta: $('jumpLastMeta'), lastGrid: $('jumpLastGrid')
  }

  const notify = msg => {
    if (typeof toast === 'function') { try { toast(msg) } catch {} }
  }
  const setError = msg => {
    if (!els.error) return
    els.error.textContent = msg || ''
    els.error.hidden = !msg
    if (els.amount) {
      if (msg) els.amount.setAttribute('aria-invalid', 'true')
      else els.amount.removeAttribute('aria-invalid')
    }
  }
  const rawDay = () => Number.isFinite(+t?.day) ? +t.day : 0
  const readStatus = () => {
    let s = null
    try { s = flow?.status } catch {}
    if (!s || typeof s !== 'object') {
      const d = rawDay()
      const sp = Number.isFinite(+flow?.speed) ? +flow.speed : 0
      s = { speed: sp, actual: 0, jumping: false, waiting: false, fromDay: d, targetDay: d, progress: 0 }
    }
    return s
  }
  const currentDay = () => {
    if (Number.isFinite(+t?.day)) return +t.day
    const s = readStatus()
    return Number.isFinite(+s.fromDay) ? +s.fromDay : 0
  }

  const fmtSigned = n => {
    const v = Math.round(Number.isFinite(+n) ? +n : 0)
    return (v > 0 ? '+' : '') + String(v)
  }
  let lastSummaryRef = null
  function renderLastSummary() {
    const policy = $('jumpPolicy')
    if (policy && !els.pop.hidden) {
      const n = t.npcStatus
      const msg = n?.enabled && !n.localFast
        ? '加速与跳跃合计最多 1 批 AI（48 人），其余本地判断。'
        : '跳跃期间只用本地判断，不新增 AI 请求。'
      if (policy.textContent !== msg) policy.textContent = msg
    }
    if (!els.last) return
    const s = flow?.lastSummary || readStatus()?.lastSummary
    if (!s || typeof s !== 'object') {
      lastSummaryRef = null
      els.last.hidden = true
      return
    }
    if (s === lastSummaryRef) return
    lastSummaryRef = s
    els.last.hidden = false
    if (els.lastKind) {
      els.lastKind.textContent = s.kind === 'abort' ? '中止' : '完成'
      els.lastKind.className = s.kind === 'abort' ? 'abort' : ''
    }
    if (els.lastMeta) els.lastMeta.textContent = `到达第 ${fmtDay(s.toDay)} 天 · 跨过 ${fmtDay(s.days)} 天` + (Number.isFinite(s.npcBatches) ? ` · 新增 AI 请求 ${s.npcBatches} 批` : "")
    if (!els.lastGrid) return
    const rich = s.lineage === true || Number(s.deaths) > 0 || Number(s.arrivals) > 0 || Number(s.departures) > 0 || Number(s.bequests) > 0
    const net = Number.isFinite(+s.population) ? +s.population : 0
    const netItem = ['人口净变化', fmtSigned(net), net > 0 ? 'up' : net < 0 ? 'down' : '']
    const items = rich
      ? [['出生', fmtDay(s.births)], ['成年', fmtDay(s.adults)], ['老逝', fmtDay(s.deaths)], ['迁入', fmtDay(s.arrivals)], ['迁出', fmtDay(s.departures)], ['传承', fmtDay(s.bequests)], netItem]
      : [['出生', fmtDay(s.births)], ['成年', fmtDay(s.adults)], netItem]
    const frag = document.createDocumentFragment()
    for (const [label, value, cls] of items) {
      const item = document.createElement('span')
      item.className = 'tj-stat' + (label === '人口净变化' ? ' wide' : '')
      const em = document.createElement('em')
      em.textContent = label
      const b = document.createElement('b')
      b.textContent = value
      if (cls) b.className = cls
      item.append(em, b)
      frag.appendChild(item)
    }
    els.lastGrid.replaceChildren(frag)
  }

  // 接受纯整数，也接受 3日、5天、20年 这样的键盘输入；拒绝 0、负数、小数与其他字符。
  function parseInput() {
    const raw = String(els.amount?.value ?? '').trim()
    const m = /^(\d+)(日|天|年)?$/.exec(raw)
    if (!m) return { ok: false, msg: '请输入正整数，例如 3日、5天 或 20年' }
    const amount = Number(m[1])
    if (!Number.isSafeInteger(amount) || amount < 1) return { ok: false, msg: '数量必须是大于 0 的整数' }
    let unit
    if (m[2]) {
      unit = m[2] === '年' ? 'year' : 'day'
      if (els.unit) {
        if (m[2] === '年') els.unit.value = 'year'
        else els.unit.selectedIndex = m[2] === '天' ? 1 : 0
      }
    } else {
      unit = (els.unit && (els.unit.value === 'year' || els.unit.selectedIndex === 2)) ? 'year' : 'day'
    }
    const max = unit === 'year' ? 1000 : 4000
    if (amount > max) return { ok: false, msg: unit === 'year' ? '最多可跳 1000 年' : '最多可跳 4000 天' }
    return { ok: true, amount, unit, days: amount * (unit === 'year' ? 4 : 1) }
  }

  function updatePreview() {
    if (!els.preview) return null
    const p = parseInput()
    if (!p.ok) {
      els.preview.textContent = '—'
      if (els.pop && !els.pop.hidden) setError(p.msg)
      return p
    }
    const from = Math.round(currentDay())
    els.preview.textContent = `第 ${fmtDay(from)} 天 → 第 ${fmtDay(from + p.days)} 天`
    if (els.error && !els.error.hidden) setError('')
    return p
  }

  function placeAt(el, anchor) {
    if (!el || el.hidden) return
    const r = anchor?.getBoundingClientRect?.()
    if (!r) return
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024
    const vh = window.innerHeight || document.documentElement.clientHeight || 768
    const fallbackW = el === els.pop ? 286 : 238
    const w = el.offsetWidth || fallbackW
    const h = el.offsetHeight || 0
    const left = clamp(r.right - w, 8, Math.max(8, vw - w - 8))
    let top = r.bottom + 8
    if (h && top + h > vh - 8) top = Math.max(8, r.top - h - 8)
    el.style.left = left + 'px'
    el.style.right = 'auto'
    el.style.top = top + 'px'
  }

  function openPop() {
    if (!els.pop) return
    els.pop.hidden = false
    els.btn?.setAttribute('aria-expanded', 'true')
    updatePreview()
    renderLastSummary()
    placeAt(els.pop, els.glass || els.btn)
    if (typeof els.amount?.focus === 'function') {
      try { els.amount.focus({ preventScroll: true }); els.amount.select?.() } catch {}
    }
  }

  function closePop() {
    if (!els.pop || els.pop.hidden) return
    els.pop.hidden = true
    els.btn?.setAttribute('aria-expanded', 'false')
    const active = document.activeElement
    if (active && els.pop.contains(active) && typeof active.blur === 'function') active.blur()
  }

  function attemptJump() {
    const p = parseInput()
    if (!p.ok) {
      setError(p.msg)
      notify(p.msg)
      return false
    }
    setError('')
    let ok = false
    try { ok = flow?.jump(p.amount, p.unit) === true } catch { ok = false }
    if (ok) {
      closePop()
      refresh()
      return true
    }
    const msg = '无法开始跳跃，请检查范围或等待当前跳跃结束'
    setError(msg)
    notify(msg)
    return false
  }

  function refresh() {
    const s = readStatus()
    const speed = Number.isFinite(+s.speed) ? +s.speed : (Number.isFinite(+flow?.speed) ? +flow.speed : 0)
    const actual = Number.isFinite(+s.actual) ? +s.actual : 0
    const jumping = !!s.jumping
    const waiting = !!s.waiting

    if (els.timeActual) {
      const show = jumping || waiting || speed >= 10 || (speed > 1 && Math.abs(actual - speed) > 0.05)
      els.timeActual.hidden = !show
      els.timeActual.classList.toggle('waiting', waiting)
      els.timeActual.textContent = show ? `实际 ${fmtSpeed(actual)}×${waiting ? ' · 等待模型' : ''}` : ''
    }

    if (els.hud) {
      els.hud.hidden = !jumping
      if (jumping) {
        const from = Number.isFinite(+s.fromDay) ? +s.fromDay : currentDay()
        const target = Number.isFinite(+s.targetDay) ? +s.targetDay : from
        let progress = +s.progress
        if (!Number.isFinite(progress)) progress = target > from ? (currentDay() - from) / (target - from) : 0
        progress = clamp(progress, 0, 1)
        const cur = Number.isFinite(+t?.day) ? +t.day : from + (target - from) * progress
        if (els.hudActual) els.hudActual.textContent = `实际 ${fmtSpeed(actual)}×`
        if (els.hudDay) els.hudDay.textContent = `第 ${fmtDay(cur)} 天 → 第 ${fmtDay(target)} 天`
        if (els.hudBar) els.hudBar.style.width = (progress * 100).toFixed(1) + '%'
        if (els.hudWait) els.hudWait.hidden = !waiting
        placeAt(els.hud, els.glass || els.btn)
      }
    }

    els.btn?.classList.toggle('jumping', jumping)
    if (els.btn) els.btn.setAttribute('aria-expanded', String(!!els.pop && !els.pop.hidden))
    renderLastSummary()
    updatePreview()
  }

  // 用户交互
  els.btn?.addEventListener('click', e => {
    e.stopPropagation()
    if (els.pop && !els.pop.hidden) closePop()
    else openPop()
  })
  els.start?.addEventListener('click', e => { e.preventDefault(); attemptJump() })
  els.form?.addEventListener('submit', e => { e.preventDefault(); attemptJump() })
  els.cancel?.addEventListener('click', () => closePop())
  els.amount?.addEventListener('input', () => updatePreview())
  els.unit?.addEventListener('change', () => updatePreview())
  els.stop?.addEventListener('click', () => {
    try { flow?.stop() } catch {}
    if (typeof els.stop.blur === 'function') els.stop.blur()
    refresh()
  })

  // 小窗与进度条独立于全局快捷键：按键不冒泡到游戏的键盘处理。
  const stopKeys = e => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      closePop()
    }
  }
  els.pop?.addEventListener('keydown', stopKeys)
  els.pop?.addEventListener('keyup', e => e.stopPropagation())
  els.pop?.addEventListener('keypress', e => e.stopPropagation())
  els.hud?.addEventListener('keydown', e => e.stopPropagation())
  els.hud?.addEventListener('keyup', e => e.stopPropagation())
  els.hud?.addEventListener('keypress', e => e.stopPropagation())
  els.amount?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      attemptJump()
    }
  })

  document.addEventListener('pointerdown', e => {
    if (!els.pop || els.pop.hidden) return
    if (els.pop.contains(e.target) || e.target === els.btn || els.btn?.contains(e.target)) return
    closePop()
  })
  window.addEventListener('resize', () => {
    if (els.pop && !els.pop.hidden) placeAt(els.pop, els.glass || els.btn)
    if (els.hud && !els.hud.hidden) placeAt(els.hud, els.glass || els.btn)
  })

  refresh()
  return refresh
}
