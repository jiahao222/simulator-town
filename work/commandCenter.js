// 指令中枢：连接桌面/VR 指令面板、语音识别、本地规则与 /command 服务。
import {normalizeRite,inspectRite,commandSummary,VOW_NAMES,VOWS} from './sanctum.js'
import {ELEMENT_LABELS} from './elements.js'
import {elementForArt,elementForPower} from './worldItems.js'
import hut from './hut.json' with {type:'json'}
import {resolveSize,sizeFromText,workPlan,SIZES} from './workspec.js'
import {partsFor} from './joinery.js'
import sample from './northHall.json' with { type: 'json' }
import tower from './northKeep.json' with { type: 'json' }
import pagoda from './tower.json' with { type: 'json' }
import giant from './giant.json' with { type: 'json' }
import { freeLayout } from './freeform.js'
import { normalizeBlueprint, costOf, siteFor, localBlueprint } from './blueprint.js'
import { createRecorder } from './voiceRecorder.js'
import { createCommandUi } from './commandUi.js'

const SITES = {
  east: { x: 0.058, y: 0.493 },
  west: { x: -0.394, y: 0.138 },
  south: { x: -0.079, y: 0.024 }
}
const SITE_ORDER = ['east', 'west', 'south']
const JOB_NAMES = ['采粮', '伐木', '营建', '供奉']
const POWER_NAMES = ['甘霖', '巧工', '召民', '雷霆']
const PHASE_NAMES = { gather: '筹备', foundation: '筑基', frame: '立架', roof: '封顶', complete: '落成' }
const COMMAND_TIMEOUT = 268000
const UPDATE_INTERVAL = 100
const ALL_WORDS = /全体|全部|全员|所有|大家|每个|每一位|一律|通通|全都|一起|都|全/

const isInt = v => typeof v === 'number' && Number.isInteger(v)
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const nowMs = () => (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
  ? performance.now() : Date.now()

function mentionsAll(text) {
  return ALL_WORDS.test(String(text || ''))
}

function selectedIds(selected) {
  if (!selected) return []
  if (Array.isArray(selected)) return selected.slice()
  if (typeof selected[Symbol.iterator] === 'function') return Array.from(selected)
  return []
}

function selectedRefs(t, selected) {
  const refs = []
  for (const i of selectedIds(selected)) {
    const p = t && Array.isArray(t.people) ? t.people[i] : null
    if (p) refs.push(p)
  }
  return refs
}

function sameSelection(t, selected, refs) {
  const ids = selectedIds(selected)
  if (ids.length !== refs.length) return false
  for (let k = 0; k < ids.length; k++) {
    if (!t || !Array.isArray(t.people) || t.people[ids[k]] !== refs[k]) return false
  }
  return true
}

function populationOf(t) {
  if (!t) return 0
  if (Number.isFinite(t.count)) return Math.max(0, Math.floor(t.count))
  if (Array.isArray(t.people)) return t.people.length
  return 0
}

function sitesState(t) {
  const used = new Set()
  const projects = t && Array.isArray(t.projects) ? t.projects : []
  for (const pr of projects) {
    if (!pr || typeof pr !== 'object') continue
    if (typeof pr.site === 'string' && has(SITES, pr.site)) { used.add(pr.site); continue }
    if (typeof pr.x === 'number' && typeof pr.y === 'number') {
      for (const key of SITE_ORDER) {
        const pos = SITES[key]
        if (Math.abs(pr.x - pos.x) < 1e-9 && Math.abs(pr.y - pos.y) < 1e-9) { used.add(key); break }
      }
    }
  }
  return SITE_ORDER.filter(k => !used.has(k))
}

function validateCommand(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const action = raw.action
  if (action === 'unknown') return { action: 'unknown' }
  if (action === 'build') {
    const bp = normalizeBlueprint(raw.bp)
    if (!bp) return null
    return { action: 'build', bp }
  }
  if (action === 'assign') {
    if (!isInt(raw.job) || raw.job < 0 || raw.job > 3) return null
    if (!isInt(raw.count) || raw.count < 0) return null
    if (raw.scope !== 'selected' && raw.scope !== 'all') return null
    return { action: 'assign', job: raw.job, count: raw.count, scope: raw.scope }
  }
  if (action === 'cast') {
    if (!isInt(raw.id) || raw.id < 0 || raw.id > 3) return null
    return { action: 'cast', id: raw.id }
  }
  if (action === 'rite') {
    const cmd=normalizeRite(raw.cmd)
    return cmd?{action:'rite',cmd}:null
  }
  if (action === 'offer') {
    if (typeof raw.accept !== 'boolean') return null
    return { action: 'offer', accept: raw.accept }
  }
  if (action === 'focus') {
    if (!['village', 'temple', 'boss', 'project', 'world'].includes(raw.target)) return null
    return { action: 'focus', target: raw.target }
  }
  if (action === 'speed') {
    if (Object.keys(raw).length !== 2 || !has(raw, 'speed')) return null
    if (!isInt(raw.speed) || ![0, 1, 3, 10, 100, 1000].includes(raw.speed)) return null
    return { action: 'speed', speed: raw.speed === 3 ? 10 : raw.speed }
  }
  if (action === 'jump') {
    if (Object.keys(raw).length !== 3 || !has(raw, 'amount') || !has(raw, 'unit')) return null
    if (!isInt(raw.amount) || raw.amount < 1) return null
    if (raw.unit === 'day') {
      if (raw.amount > 4000) return null
    } else if (raw.unit === 'year') {
      if (raw.amount > 1000) return null
    } else return null
    return { action: 'jump', amount: raw.amount, unit: raw.unit }
  }
  return null
}

// 离线时仅识别明确的短语，不猜测库存编号或消耗品。
function localRite(input,t){
 if(!t.sanctum)return null
 const clean=input.replace(/[。！!，,\s]/g,'').replace(/^(请|帮我|让工坊)/,'')
 const craft=elementForArt(clean.match(/^(?:制作|做|打造|制造)(?:一[个面柄块枝只])?(.+)$/)?.[1])
 if(craft)return {op:'craft',key:craft}
 const invoke=elementForPower(clean.match(/^(?:施放|施展|释放|发动)(.+)$/)?.[1])
 if(invoke)return {op:'invoke',key:invoke}
 const attune=elementForPower(clean.match(/^用灵核强化(.+)$/)?.[1])
 if(attune)return {op:'attune',key:attune}
 const direction=VOW_NAMES.findIndex(v=>clean==='下次献礼'+v||clean==='指定'+v)
 if(direction!==-1)return {op:'vow',key:VOWS[direction]}
 const use=clean.match(/^(使用|赐用|献祭|取消订单)(.+)$/)
 if(!use)return null
 const op=use[1]==='献祭'?'sacrifice':use[1]==='取消订单'?'cancel':'use'
 const pool=op==='cancel'?t.sanctum.queue:t.sanctum.items
 const id=use[2].match(/^#?(\d+)号?$/)
 const alias=elementForArt(use[2])
 const list=pool.filter(it=>id?it.id===Number(id[1]):it.name===use[2]||!!alias&&elementForArt(it.name)===alias)
 return list.length===1?{op,id:list[0].id}:null
}

import {parseInvocation,inspectGrace} from './grace.js'
import {costs,rites} from './sim.js'
import {issueAction,previewStory,directedTask} from './actions.js'
import {npcId} from './npcIntent.js'
import {lawSummary} from './customs.js'
import {parseFieldGoal} from './fieldPage.js'

export function createCommands({ t, study, view, selected, ai, toast, order, cast, offer, rite, pick, govern, setSpeed, jump, paint }) {
  let pendingKind = null
  let pendingPreview = null
  let pendingBp = null
  let pendingCast = null, pendingWorld = null, voiceTarget = null
  let pendingOffer = null, pendingRite = null, pendingGift = null

  let recording = false
  let voiceStatus = ''
  let voiceKey = false
  let baseStatus = '待命'
  let inflight = null
  let requestSeq = 0
  let lastUiAt = -Infinity
  let lastVrStatus = ''
  let disposed = false
  let forgeHandled = false
  let ui = null
  let sizeChoice='auto',originalPlan=null

  const can = fn => typeof fn === 'function'
  function say(msg, withToast = false) {
    const text = String(msg == null ? '' : msg)
    if (!text) return
    try { ui.message(text) } catch {}
    if (withToast && can(toast)) { try { toast(text) } catch {} }
  }
  function vrSay(text) {
    const s = String(text || '').trim()
    if (!s) return
    try {
      if (view && view.xr && can(view.xr.label)) view.xr.label(s.length > 34 ? s.slice(0, 33) + '…' : s, 2.4)
    } catch {}
  }

  function currentMode() {
    let m = ''
    try { m = ui.mode } catch {}
    if (m === 'local' || m === 'pi' || m === 'chat') return m
    const proto = typeof location !== 'undefined' && location ? location.protocol : ''
    if (proto === 'file:') return 'local'
    if (proto === 'http:' || proto === 'https:') return 'pi'
    return 'local'
  }

  function activeProject() {
    if (t && Array.isArray(t.projects)) {
      const active = t.projects.find(pr => pr && !pr.completed)
      if (active) return active
    }
    return null
  }
  function currentProject() {
    const active = activeProject()
    if (active) return active
    if (t && Array.isArray(t.projects)) {
      for (let i = t.projects.length - 1; i >= 0; i--) {
        if (t.projects[i]) return t.projects[i]
      }
    }
    return null
  }

  function statusText() {
    if (voiceStatus) return voiceStatus
    if (recording) return '正在听…'
    if (pendingKind === 'build' && pendingBp) return pendingBp.name+' · '+pendingPreview.plan.label+' '+pendingBp.scale.toFixed(2)+'× · ↔ 尺寸 · A 确认 · B 取消'
    if (pendingKind === 'cast' && pendingCast !== null) return POWER_NAMES[pendingCast]+' · '+costs[pendingCast]+' 神力 · A 确认 / B 取消'
    if (pendingKind === 'aim') return '赐福 · 右扳机锁定族人或资源点 · B 取消'
    if (pendingKind === 'world') return pendingWorld.line+' · A 确认 / B 取消'
    if (pendingKind === 'rite') return pendingRite.title+' · A 确认 / B 取消'
    if (pendingKind === 'offer') return '待确认' + (pendingOffer ? '接纳' : '返还') + '献礼'
    if (inflight) return '正在请求指令…'
    const pr = activeProject() || currentProject()
    if (pr && pr.bp) {
      if (pr.completed) return '已落成：' + pr.bp.name
      const pct = Math.max(0, Math.min(100, Math.round((Number(pr.progress) || 0) * 100)))
      return '施工中：' + pr.bp.name + ' ' + pct + '%' + (pr.plan?' · 运抵 '+pr.trips+'/'+pr.plan.loads+' · 安装 '+pr.placed+'/'+pr.parts.length:'')
    }
    return baseStatus
  }

  function clearPendingQuiet() {
    pendingKind = null
    pendingPreview = null
    pendingBp = null
    pendingCast = null
    pendingWorld = null
    pendingOffer = null; pendingRite=null; pendingGift=null
    if (t) t.projectPreview = null
  }

  function refreshUi(force = false) {
    const now = nowMs()
    if (!force && now - lastUiAt < UPDATE_INTERVAL) return
    lastUiAt = now
    // 非建筑确认等待期间不要用 update 覆盖确认提示。
    if (!force && (pendingKind === 'aim' || pendingKind === 'world' || pendingKind === 'cast' || pendingKind === 'offer' || pendingKind === 'rite')) return
    let arg = null
    if (pendingKind === 'build' && pendingPreview && t.projectPreview === pendingPreview) arg = pendingPreview
    else if (t && t.projectPreview && typeof t.projectPreview === 'object') arg = t.projectPreview
    else arg = currentProject()
    ui.update(arg)
    const st = statusText()
    if (st !== lastVrStatus) {
      lastVrStatus = st
      vrSay(st)
    }
  }

  function fail(msg, withToast = true) {
    baseStatus = '待命'
    say(msg, withToast)
    vrSay(msg)
  }

  function chooseSize(key){
    if(key!=='auto'&&!Object.hasOwn(SIZES,key))return
    if(key===sizeChoice&&pendingKind==='build')return
    if(activeProject()){say('开工后尺寸锁定，落成后可为下一张图选尺寸。');return}
    sizeChoice=key
    ui.setSize(key)
    if(originalPlan&&pendingKind==='build')proposeBuild(originalPlan,'调整规模',true)
  }
  function cycleSize(dir){
    if(pendingKind!=='build'||!pendingBp)return
    const keys=Object.keys(SIZES),idx=keys.indexOf(pendingBp.size)
    chooseSize(keys[(idx+(dir>0?1:keys.length-1))%keys.length])
  }
  function proposeBuild(raw, source,resize=false,text='') {
    if(activeProject())return fail('请等当前工程落成后再开工。')
    const valid=normalizeBlueprint(raw)
    if (!valid) return fail('蓝图无效，无法预览。')
    if(!resize){
      const explicit=sizeFromText(text)
      if(explicit){sizeChoice=explicit;ui.setSize(explicit)}
      if(text&&!explicit&&valid.size==='wonder'&&sizeChoice==='auto'){
        valid.size='large';delete valid.scale
      }
      originalPlan=valid
    }
    const bp=resolveSize(valid,sizeChoice)
    const parts=partsFor(bp)
    if(!parts.length)return fail('无法展开这张施工图。')
    const loc = siteFor(t, bp)
    if (!loc) return fail('没有可用的工地。')
    const {plan}=workPlan(bp,parts,loc.site)
    const totalWood = costOf(bp)
    if (!isInt(totalWood) || totalWood < 0 || (bp.building==='free'&&!freeLayout(bp))) return fail('木料预算无效。')
    const preview = {
      id: 0, bp, site: loc.site, x: loc.x, y: loc.y,
      totalWood, plan, completed: true, progress: 1
    }
    clearPendingQuiet()
    pendingKind = 'build'
    pendingPreview = preview
    pendingBp = bp
    if (t) t.projectPreview = preview
    ui.showPreview(bp, preview, source || '等待确认')
    focusPreviewOrProject()
    refreshUi(true)
    return true
  }

  function proposeCast(id) {
    clearPendingQuiet()
    if(!t.canCast(id))return fail(t.wild?'请先围火结族':!t.unlocked(id)?'还需 '+(rites[id]-t.divinity)+' 神格':
      t.power<costs[id]?'神力不足':id===2?'没有空余住处':id===3?'雷霆冷却中或没有敌人':'神迹正在生效')
    pendingKind = 'cast'
    pendingCast = id
    if(!view?.xr?.active)open()
    ui.showPreview(null,null,'施放「'+POWER_NAMES[id]+'」将消耗 '+costs[id]+' 神力')
    vrSay(statusText())
  }

  function proposeWorld(cmd,line){
    if(recording||recorder.busy||inflight||pendingKind&&pendingKind!=='aim')return fail('请先完成或取消当前神谕')
    clearPendingQuiet()
    pendingWorld={cmd,line}
    pendingKind='world'
    if(!view?.xr?.active)open()
    ui.showPreview(null,null,line)
    vrSay(statusText())
  }
  function proposeGrace(target){
    const result=inspectGrace(t,target)
    if(!result.ok)return fail(result.msg)
    proposeWorld(result.cmd,'赐福 · '+result.msg)
  }
  function armGrace(){
    if(pendingKind||inflight||recording||recorder.busy||!t.knowledge)return
    pendingKind='aim'
    vrSay(statusText())
  }
  function proposeScript(input){
    let plan
    try{plan=JSON.parse(input)}catch{return fail('请检查元指令的数组、引号和括号')}
    if(Array.isArray(plan)){
      const steps=typeof plan[0]==='string'?[plan]:plan
      const [op,name]=Array.isArray(steps[0])?steps[0]:[]
      plan={name:['bind','join'].includes(op)?name:'营地委托',why:'依照神谕尝试新的做法。',steps}
    }
    const r=previewStory(t,{goal:'story',source:'player',topic:'camp',plan})
    if(!r.ok)return fail(r.msg)
    const steps=r.cmd.plan.steps.map(([op,k,n])=>op==='bind'?lawSummary({clauses:n}):
      op==='join'?k+' · '+n.length+' 件':op==='make'?n.name:op==='learn'?'跟师':op==='fetch'?'取水':'采集 × '+n)
    proposeWorld(r.cmd,r.cmd.plan.name+' · '+steps.join(' → '))
  }

  function proposeOffer(accept) {
    clearPendingQuiet()
    pendingKind = 'offer';open()
    pendingGift = t.pending; pendingOffer = !!accept
    try { ui.showPreview(null, null, '确认' + (pendingOffer ? '接纳' : '返还') + '献礼？') } catch {}
    vrSay('确认' + (pendingOffer ? '接纳' : '返还') + '献礼？')
  }

  function applyAssign(cmd, text, population, selCount) {
    const job = cmd.job
    const isAll = cmd.scope === 'all'
    let ids
    if (isAll) {
      ids = Array.isArray(t.people) ? t.people.map(p => p && p.i).filter(i => Number.isInteger(i) && i >= 0) : []
      if (!ids.length && population > 0) ids = Array.from({ length: population }, (_, i) => i)
    } else {
      ids = selectedIds(selected)
    }
    if (cmd.scope === 'selected') {
      if (selCount <= 0) return fail('当前没有选中居民，请说明人数或全体。')
      if (cmd.count > selCount) return fail('人数超过选中居民。')
    } else {
      if (population <= 0) return fail('当前没有可调配的居民。')
      if (cmd.count > population) return fail('人数超过居民总数。')
      if (cmd.count === 0 && selCount <= 0 && !mentionsAll(text)) {
        return fail('未选中居民，请说明人数或全体。')
      }
    }
    let target = cmd.count === 0 ? ids : ids.slice(0, cmd.count)
    if (cmd.scope === 'all' && cmd.count === 0 && selCount > 0 && !mentionsAll(text)) {
      target = selectedIds(selected)
    }
    if (!target.length) return fail('没有可调配的居民。')
    try {
      if (can(pick)) pick(target, false)
      if (can(order)) order(job)
    } catch {
      return fail('指派失败。')
    }
    const msg = '已指派 ' + target.length + ' 人' + JOB_NAMES[job] + '。'
    baseStatus = '待命'
    say(msg)
    if (can(paint)) { try { paint() } catch {} }
  }

  function focusPreviewOrProject() {
    if (!view || !can(view.focus)) return
    const pr = (pendingKind === 'build' && pendingPreview) || t?.projectPreview || activeProject() || currentProject()
    if (pr && Number.isFinite(pr.x) && Number.isFinite(pr.y)) {
      const b=pr.bp
      const height=b.building==='free'?freeLayout(b).height:
        (b.drawing?.rise||36)*.001*b.levels+.007+.0026*b.steps+.032
      view.inspectBuilding(pr.x,pr.y,pr.plan?.height||height)
      try { if (view.xr && can(view.xr.focusSite)) view.xr.focusSite(pr.x, pr.y) } catch {}
    }
  }

  function applyFocus(target) {
    try {
      if (target === 'village') {
        if (view && can(view.focus)) view.focus()
      } else if (target === 'temple') {
        if (view && can(view.focus)) view.focus(-0.12, 0.19 + 0.045, 5.75)
      } else if (target === 'boss') {
        const u = t && can(t.warTarget) ? t.warTarget() : null
        if (!u) { say('暂时没有可定位的威胁。'); return }
        if (view && can(view.watch)) view.watch(u)
        else if (view && can(view.focus)) view.focus(u.x, u.y + 0.018, 5.5)
      } else if (target === 'project') {
        const pr = (pendingKind === 'build' && pendingPreview) || activeProject() || currentProject()
        if (!pr) { say('暂无工程可聚焦。'); return }
        focusPreviewOrProject()
      } else if (target === 'world') {
        if (view && can(view.home)) view.home()
        else if (view && can(view.focus)) view.focus(-0.09, 0.095, 1)
      }
    } catch {}
  }

  function applyCommand(cmd, text) {
    if (cmd.action === 'unknown') {
      baseStatus = '待命'
      say('未能理解该指令。')
      return
    }
    if (cmd.action === 'build') {
      const sites = sitesState(t)
      if (cmd.bp.site !== 'auto' && sites.length && !sites.includes(cmd.bp.site)) {
        return fail('所选工地当前不可用。')
      }
      proposeBuild(cmd.bp, '模型图纸',false,text)
      return
    }
    const population = populationOf(t)
    const selCount = selectedIds(selected).length
    if (cmd.action === 'assign') {
      applyAssign(cmd, text, population, selCount)
      return
    }
    if (cmd.action === 'cast') {
      proposeCast(cmd.id)
      return
    }
    if (cmd.action === 'rite') {
      const preview=inspectRite(t,cmd.cmd)
      if(!preview.ok)return fail(preview.msg)
      clearPendingQuiet();pendingKind='rite';pendingRite=preview;open()
      const line=preview.title+' · '+(preview.r?ELEMENT_LABELS[preview.e]+'属性 · ':'')+preview.desc
      ui.showPreview(null,null,line)
      vrSay(line)
      return
    }
    if (cmd.action === 'offer') {
      proposeOffer(cmd.accept)
      return
    }
    if (cmd.action === 'focus') {
      baseStatus = '待命'
      applyFocus(cmd.target)
      return
    }
    if (cmd.action === 'speed') {
      if (can(setSpeed)) { try { setSpeed(cmd.speed) } catch {} }
      baseStatus = '待命'
      return
    }
    if (cmd.action === 'jump') {
      if (!can(jump)) return fail('当前无法跳跃时间。')
      let ok = false
      try { ok = jump(cmd.amount, cmd.unit) === true } catch { ok = false }
      baseStatus = '待命'
      if (!ok) return fail('时间跳跃未能开始。')
      say('时间快进 ' + cmd.amount + (cmd.unit === 'year' ? ' 年。' : ' 天。'))
      return
    }
  }

  function clearInflight(silent = true) {
    if (!inflight) return false
    const job = inflight
    inflight = null
    if (job.timer) clearTimeout(job.timer)
    if (job.controller) {
      try { job.controller.abort() } catch {}
    }
    if (!silent) baseStatus = '待命'
    return true
  }

  function handleRecorderText(text) {
    recording = false
    voiceKey = false
    voiceStatus = ''
    const clean = String(text == null ? '' : text).trim()
    if (!clean) return
    try { ui.setText(clean) } catch {}
    try { say('识别：' + clean) } catch {}
    const target=voiceTarget
    voiceTarget=null
    send(clean, currentMode(),target)
  }

  const recorder = createRecorder({
    onStatus(s) {
      const text = typeof s === 'string' ? s : ''
      voiceStatus = text
      if (text) {
        say(text)
        vrSay(text)
      }
    },
    onText(text) {
      handleRecorderText(text)
    },
    onError(msg) {
      recording = false
      voiceKey = false
      voiceStatus = ''
      fail(String(msg || '语音识别失败。'), true)
    }
  })

  function hold(target=null) {
    if (recording||recorder.busy||inflight||pendingKind&&pendingKind!=='build') return false
    voiceTarget=target
    if (!view?.xr?.active) open()
    recording = true
    voiceKey = true
    voiceStatus = '正在听…'
    vrSay('正在听…')
    try {
      const res = recorder.start()
      if (res && typeof res.then === 'function') {
        res.then(ok => {
          if (ok === false && recording && !recorder.active) {
            recording = false
            voiceKey = false
            if (voiceStatus === '正在听…') voiceStatus = ''
          }
        }).catch(() => {
          if (recording) {
            recording = false
            voiceKey = false
            voiceStatus = ''
          }
        })
      }
    } catch {
      recording = false
      voiceKey = false
      voiceStatus = ''
      fail('当前环境无法使用麦克风。', true)
    }
  }

  function release() {
    if (!recording) { voiceKey = false; return }
    recording = false
    voiceKey = false
    if (!voiceStatus || voiceStatus === '正在听…') voiceStatus = '本机转写…'
    vrSay(voiceStatus)
    try {
      const res = recorder.stop()
      if (res && typeof res.then === 'function') res.catch(() => {})
    } catch {}
  }

  function cancelVoice(notify = false) {
    const active = recording || recorder.busy
    voiceTarget=null
    recording = false
    voiceKey = false
    voiceStatus = ''
    if (active) {
      try {
        const res = recorder.cancel()
        if (res && typeof res.then === 'function') res.catch(() => {})
      } catch {}
      if (notify) {
        say('录音已取消。')
        vrSay('录音已取消')
      }
    }
  }

  function cancel() {
    const had = !!(pendingKind || inflight || recording || recorder.busy)
    requestSeq++
    clearInflight(true)
    cancelVoice(false)
    if(pendingKind==='build'||had){sizeChoice='auto';ui.setSize('auto');originalPlan=null}
    if (pendingKind) clearPendingQuiet()
    baseStatus = '待命'
    if (had) {
      say('已取消。')
      vrSay('已取消')
      refreshUi(true)
    } else {
      refreshUi(true)
    }
  }

  function confirm() {
    if (!pendingKind) return
    if (pendingKind === 'build') {
      const bp = pendingBp
      let result = null
      try {
        if (t && can(t.buildProject)) result = t.buildProject(bp)
        else result = { ok: false, msg: '当前无法开工。' }
      } catch {
        result = { ok: false, msg: '开工失败。' }
      }
      if (result && result.ok) {
        const project = result.project
        const recordedBp = project && project.bp ? project.bp : bp
        sizeChoice="auto";ui.setSize("auto");originalPlan=null
        if (study && can(study.record)) {
          try { study.record(t, 'build', { bp: recordedBp }) } catch {}
        }
        pendingKind = null
        pendingPreview = null
        pendingBp = null
        if (t) t.projectPreview = null
        const msg = result.msg || ('开始建造「' + (recordedBp && recordedBp.name ? recordedBp.name : '建筑') + '」。')
        baseStatus = '待命'
        say(msg, true)
        vrSay(msg)
        if (can(paint)) { try { paint() } catch {} }
        refreshUi(true)
      } else {
        const msg = result && result.msg ? result.msg : '无法开工。'
        // 保留预览与确认，失败只提示，不冒充成功。
        fail(msg, true)
        ui.showPreview(pendingBp,pendingPreview,'待确认')
      }
      return
    }
    if (pendingKind === 'world') {
      const {cmd}=pendingWorld
      clearPendingQuiet()
      const r=issueAction(t,study,cmd)
      refreshUi(true)
      say(r.msg,true)
      vrSay(r.msg)
      paint?.()
      return
    }
    if (pendingKind === 'cast') {
      const id = pendingCast
      clearPendingQuiet()
      baseStatus = '待命'
      if (can(cast)) { try { cast(id) } catch {} }
      refreshUi(true)
      return
    }
    if (pendingKind === 'rite') {
      const cmd=pendingRite.cmd
      clearPendingQuiet()
      const result=rite(cmd)
      refreshUi(true)
      say(result.msg)
      return
    }
    if (pendingKind === 'offer') {
      if(!pendingGift||t.pending!==pendingGift){clearPendingQuiet();refreshUi(true);return fail('献礼已变化，请重新下达指令。')}
      const accept = pendingOffer
      clearPendingQuiet()
      baseStatus = '待命'
      if (can(offer)) { try { offer(accept) } catch {} }
      refreshUi(true)
    }
  }

  function open() {
    try { ui.open() } catch {}
  }

  function importPlan(raw, source='导入图纸') {
    if(t.wild)return fail('围火结族后才能营造。')
    const bp=normalizeBlueprint(raw?.blueprint||raw?.bp||raw)
    if(!bp)return fail('图纸无法读取，请检查构件格式和数量。')
    if(activeProject())return fail('请等当前工程落成后，再开启下一项工程。')
    ++requestSeq; clearInflight()
    if(!siteFor(t,bp)&&siteFor(t,{...bp,site:'auto'})){
      bp.site='auto';source+=' · 原址已占用，另行选址'
    }
    say(source)
    return proposeBuild(bp,source)
  }
  function example(key='temple'){
    const art=key==='tower'?tower:key==='giant'?giant:key==='hut'?hut:sample
    const [size,benefits]=({tower:['large',['faith','craft','defense']],giant:['large',['defense','faith','craft']],hut:['small',['food','timber','craft']]})[key]||['medium',['faith','food','craft']]
    return importPlan({...art.blueprint,size,benefits},'DeepSeek 1214 样图')
  }

  async function send(text, mode, aim=null) {
    const input = String(text == null ? '' : text).trim()
    if (!input) return
    if(pendingKind==='build'&&/^(?:改为|换成|改成|调整到|要)?(?:大|小|中|小型|中型|大型|特别大|超大|特大|奇观|巨大|巨型|大一点|小一点)[吧。！!]*$/.test(input)){
      const requested=sizeFromText(input.replace(/^(?:改为|换成|改成|调整到|要)|[吧。！!]+$/g,''))
      if(requested){chooseSize(requested);return}
    }
    const useMode = (mode === 'local' || mode === 'pi' || mode === 'chat') ? mode : currentMode()
    clearPendingQuiet()
    requestSeq++
    clearInflight(true)
    baseStatus = '待命'
    if (pendingKind) { pendingKind = null; refreshUi(true) }
    try { ui.update(argForUpdate()) } catch {}
    if(t.knowledge&&/^[\[{]/.test(input))return proposeScript(input)
    const phrase=input.replace(/[，,。！!、\s]/g,'').replace(/^(?:请帮我|帮我|请)/,'')
    const directed=t.knowledge&&phrase.match(/^(?:让|叫|派)(他|她|它|这位族人|这个人|选中的人|选中的族人)去?(.+)$/)
    if(directed){
      const p=selected.size===1?t.people[[...selected][0]]:null
      const actor=directed[1].startsWith('选中')?(p&&npcId(p)):(aim??(p&&npcId(p)))
      const twice=/^(?:取|打)(?:两|二|2)次水$/.test(directed[2])
      const r=directedTask(t,actor,twice?'water':parseFieldGoal(directed[2]),twice)
      if(!r.ok)return fail(r.msg)
      return proposeWorld(r.cmd,t.nameOf(r.p.i)+' · '+r.cmd.plan.name)
    }
    if(t.knowledge&&/^(?:让族人立约|请族人立约|让工匠设计|让族人设计)/.test(phrase)){
      const match=phrase.match(/^(让族人立约|请族人立约|让工匠设计|让族人设计)([一-鿿]{2,48})$/)
      if(!match)return fail('用两至四十八个汉字说说你的设想')
      const kind=match[1].endsWith('立约')?'custom':'invent'
      const r=t.queueIdea?.({kind,brief:match[2]})
      if(!r)return fail('请用世界推演入口启动并保持常速，检查模型额度')
      say(r.msg,true);vrSay(r.msg);return
    }
    const spell=parseInvocation(input,t,selected,aim)
    if(spell)return spell.cast!==undefined?proposeCast(spell.cast):proposeGrace(spell.target)
    if(input.length>300)return fail('文字神谕最多 300 字。')
    const goal=t.field&&parseFieldGoal(input)
    if(goal&&govern){
      const r=govern({op:'errand',goal,follow:true})
      say(r.msg)
      if(r.ok)ui.close()
      return
    }
    if(t.wild)return fail('可以编篮、缝鹿皮挎包、采野莓或捡枯枝。围火结族后开放其他神谕。')
    if (useMode === 'local') {
      const cmd=localRite(input,t)
      if(cmd)return applyCommand({action:'rite',cmd},input)
      const sampleBp=!/不要|取消|停止|别建|拆除/.test(input)&&/建|造|搭|修|盖|做/.test(input)?
        (/茅草屋|茅屋|草房|草屋/.test(input)?{...hut.blueprint,size:'small',benefits:['food']}:
        /黄鹤楼/.test(input)?{...pagoda.blueprint,size:'large',benefits:['faith','craft']}:
        /霜岩堡|城堡|石堡|要塞/.test(input)?{...tower.blueprint,size:'large',benefits:['defense','craft']}:
        /霜湾圣堂|^(?:请|帮我)?(?:建造|盖|搭建|建|造)(?:一座|一间|一个)?(?:小型|中型|大型|特大|小|中|大)?(?:北欧)?(?:圣堂|长屋|神庙|神殿)[。！!]*$/.test(input)?{...sample.blueprint,size:'medium',benefits:['faith','food','craft']}:
        /石像|巨像/.test(input)?{...giant.blueprint,size:'large',benefits:['defense','faith']}:null):null
      const bp = sampleBp||localBlueprint(input)
      if (!bp) return fail('本地规则未能识别该指令。')
      proposeBuild(bp, sampleBp?'离线样图':'本地规则',false,input)
      return
    }
    let settings
    if (useMode === 'pi') {
      settings = { mode: 'pi' }
    } else {
      let cfg = null
      try { cfg = ai && can(ai.getCommandSettings) ? ai.getCommandSettings() : null } catch { cfg = null }
      if (!cfg || typeof cfg !== 'object' || !['pi', 'chat', 'server'].includes(cfg.mode)) {
        return fail('请先在模型设置中配置可用模型。')
      }
      settings = { ...cfg }
    }
    const context = {
      population: populationOf(t),
      selected: selectedIds(selected).length,
      wood: Math.max(0, Math.floor(Number(t && t.wood) || 0)),
      food: Math.max(0, Math.floor(Number(t && t.food) || 0)),
      power: Math.max(0, Math.floor(Number(t && t.power) || 0)),
      sites: sitesState(t),
      ...(t.sanctum?{sanctum:commandSummary(t)}:{})
    }
    if (typeof fetch !== 'function') return fail('当前环境无法连接指令服务。')
    const selectionAtRequest=selectedRefs(t,selected)
    const seq = ++requestSeq
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const job = { seq, controller, timer: null, timedOut: false }
    inflight = job
    say('正在等待模型回复，绘制复杂造物需要一些时间。')
    vrSay('正在请求指令…')
    let timer
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        job.timedOut = true
        if (controller) { try { controller.abort() } catch {} }
        reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
      }, COMMAND_TIMEOUT)
    })
    job.timer = timer
    let response
    try {
      const options = {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input, settings, context })
      }
      if (controller) options.signal = controller.signal
      const req = fetch('/command', options)
      response = await Promise.race([req, timeoutPromise])
    } catch (err) {
      if (seq !== requestSeq) return
      if (job.timer) clearTimeout(job.timer)
      if (inflight === job) inflight = null
      if (job.timedOut || (err && err.name === 'TimeoutError')) {
        fail('指令请求超时，请稍后重试。', true)
      } else if (err && err.name === 'AbortError') {
        return
      } else {
        fail('无法连接本机指令服务，请确认服务正在运行。', true)
      }
      return
    }
    if (seq !== requestSeq) return
    if (job.timer) clearTimeout(job.timer)
    if (inflight === job) inflight = null
    let data = null
    try { data = await response.json() } catch { data = null }
    if (seq !== requestSeq) return
    if (data && typeof data === 'object' && !Array.isArray(data) && typeof data.error === 'string' && data.error.trim()) {
      return fail(data.error.trim(), true)
    }
    if (!response || response.ok === false) {
      return fail('指令服务返回错误。', true)
    }
    const cmd = validateCommand(data)
    if (!cmd) return fail('收到无效指令，未执行。', true)
    if(cmd.action==='assign'&&!sameSelection(t,selected,selectionAtRequest))return fail('选择已变化，未派工。请重新下达指令。')
    say(useMode==='pi'?'Pi 模型已回复':'自选模型已回复')
    applyCommand(cmd, input)
  }

  function argForUpdate() {
    if (pendingKind === 'build' && pendingPreview && t && t.projectPreview === pendingPreview) return pendingPreview
    if (t && t.projectPreview && typeof t.projectPreview === 'object') return t.projectPreview
    return currentProject()
  }

  function maybeForge() {
    if (forgeHandled) return false
    try {
      if (typeof location !== 'undefined' && location && ['#forge','#tower','#giant','#hut','#wonder'].includes(location.hash)) {
        forgeHandled = true
        open()
        if(location.hash==='#wonder'){chooseSize('wonder');example('tower')}
        else example(location.hash.slice(1))
        return true
      }
    } catch {}
    return false
  }

  function update() {
    if (disposed) return
    if (maybeForge()) return
    // 若外部清除了预览，则同步撤销待确认状态。
    if (pendingKind === 'build' && pendingPreview && (!t || t.projectPreview !== pendingPreview)) {
      pendingKind = null
      pendingPreview = null
      pendingBp = null
      originalPlan=null;sizeChoice='auto';ui.setSize('auto')
      lastUiAt = -Infinity
    }
    refreshUi(false)
  }

  ui = createCommandUi({
    camp:()=>t.wild,
    onSize:chooseSize,
    design:cmd=>{
      const v=inspectRite(t,cmd)
      if(!v.ok)return v.msg+(v.desc?' · '+v.desc:'')
      if(pendingKind||inflight||recording)return '请先完成或取消当前神谕。'
      applyCommand({action:'rite',cmd},'')
    },
    track:()=>{
      if(view?.tracked){focusPreviewOrProject();say('已返回施工现场');return}
      const pr=activeProject(),crew=t.people.filter(p=>p.buildId&&p.buildId===pr?.id)
      const person=crew.find(p=>p.partRole==='loading')||crew.find(p=>p.partRole==='toStock')||crew.find(p=>p.partRole==='toSource')||crew.find(p=>p.partId)||crew[0]
      if(!person){say('目前没有在岗工人');return}
      view?.trackWorker?.(person)
    },
    tracked:()=>{const p=view?.tracked;if(!p)return '';const prof=Number.isInteger(p.i)&&t?.people?.[p.i]===p?t.profile(p.i):null;return prof?'工人 '+p.i+' · '+prof.action:''}, 
    send: (text, mode) => { send(text, mode) },
    example: key => { example(key) },
    importPlan: raw=>{ importPlan(raw) },
    hold: () => { hold() },
    release: () => { release() },
    cancel: () => { cancel() },
    confirm: () => { confirm() },
    focus: () => { const wasTracking=!!view?.tracked;focusPreviewOrProject();if(wasTracking)say('已返回施工现场') }
  })

  function isEditable(el) {
    if (!el) return false
    const tag = String(el.tagName || '').toUpperCase()
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable
  }
  function blockedContext(target) {
    if (isEditable(target)) return true
    try {
      if (typeof document !== 'undefined') {
        if (document.activeElement && isEditable(document.activeElement)) return true
        if (document.body && document.body.classList &&
          (document.body.classList.contains('observe') || document.body.classList.contains('xr-observe'))) return true
        if (typeof document.querySelector === 'function' && document.querySelector('dialog[open]')) return true
        const dlg = typeof document.getElementById === 'function' ? document.getElementById('dialog') : null
        if (dlg && dlg.open) return true
      }
    } catch {}
    try { if (view && view.xr && view.xr.observing) return true } catch {}
    return false
  }
  function keyName(e) {
    const k = String((e && e.key) || '').toLowerCase()
    if (k === 'g' || k === 'v' || k === 'escape') return k
    if (e && e.code === 'KeyG') return 'g'
    if (e && e.code === 'KeyV') return 'v'
    return k
  }
  function onKeyDown(e) {
    if (!e) return
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const k = keyName(e)
    if (k !== 'g' && k !== 'v' && k !== 'escape') return
    if (blockedContext(e.target)) return
    if (k === 'escape') {
      if (pendingKind || recording || recorder.busy || inflight) cancel()
      return
    }
    if (e.repeat) return
    if (k === 'g') {
      if (recording) return
      if(document.body.classList.contains('forge-open')&&!document.body.classList.contains('forge-legacy'))ui.close();else open()
    } else if (k === 'v') {
      if (recording) return
      hold()
      if (typeof e.preventDefault === 'function') e.preventDefault()
    }
  }
  function onKeyUp(e) {
    if (!e) return
    const k = keyName(e)
    if (k !== 'v') return
    if (voiceKey || recording) {
      release()
      if (typeof e.preventDefault === 'function') e.preventDefault()
    }
  }
  function onBlur() {
    if (recording || recorder.busy) cancelVoice(false)
  }
  function onVisibility() {
    if (typeof document !== 'undefined' && document.hidden && (recording || recorder.busy)) cancelVoice(false)
  }
  function bindKeys() {
    try {
      if (typeof document !== 'undefined' && can(document.addEventListener)) {
        document.addEventListener('keydown', onKeyDown)
        document.addEventListener('keyup', onKeyUp)
        document.addEventListener('visibilitychange', onVisibility)
      } else if (typeof window !== 'undefined' && can(window.addEventListener)) {
        window.addEventListener('keydown', onKeyDown)
        window.addEventListener('keyup', onKeyUp)
      }
      if (typeof window !== 'undefined' && can(window.addEventListener)) {
        window.addEventListener('blur', onBlur)
      }
    } catch {}
  }
  bindKeys()

  // #forge 自动打开并展示真实样图，等待确认后才开工。
  maybeForge()

  return {
    update,
    open,
    hold,
    release,
    cancel,
    confirm,
    cycleSize,
    armGrace, proposeGrace, proposeWorld,
    requestCast(id){if(!pendingKind&&!inflight&&!recorder.busy)proposeCast(id)},
    get aiming(){return pendingKind==='aim'},
    get lock(){return pendingWorld?.cmd.goal==='grace'?pendingWorld.cmd.target:null},
    get targeting(){return pendingKind==='aim'||pendingKind==='world'||pendingKind==='cast'},
    get listening(){return recording||recorder.busy},
    get pending() { return pendingKind !== null },
    get status() { return statusText() },
    get recording() { return !!recording }
  }
}
