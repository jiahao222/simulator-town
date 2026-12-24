// 物品属性试验台：在给定容器内挂载一个紧凑的材质 / 元素交互面板。
// 仅复用 elements.js 的真实物品状态 API，不产生全局变量、全局样式或后台计时器。
import { createItem, applyElement, tickElements, ELEMENTS, ELEMENT_LABELS, MATERIALS } from './elements.js'

const MATERIAL_ORDER = ['wood', 'stone', 'bronze', 'cloth']
const MATERIAL_NOTES = {
  wood: '可燃 · 木纹蓄热',
  stone: '耐火 · 不燃不吸火',
  bronze: '导热快 · 遇火升温猛',
  cloth: '易燃 · 吸水快'
}

const STYLE = `
.cswb-root{
  width:294px;min-width:270px;max-width:315px;max-height:360px;overflow-y:auto;
  box-sizing:border-box;padding:10px 11px 9px;border-radius:10px;
  color:#e9e1cc;background:
    radial-gradient(120% 80% at 100% 0%,rgba(40,84,66,.42),transparent 55%),
    linear-gradient(160deg,#13221c 0%,#0b1512 62%,#0a110f 100%);
  border:1px solid rgba(201,169,97,.42);
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.03),inset 0 12px 24px -18px rgba(0,0,0,.9);
  font-family:"Noto Serif SC","Songti SC","Microsoft YaHei",serif;
  font-size:11px;line-height:1.35;
  scrollbar-width:thin;scrollbar-color:rgba(201,169,97,.42) transparent;
}
.cswb-root *{box-sizing:border-box}
.cswb-root::-webkit-scrollbar{width:5px}
.cswb-root::-webkit-scrollbar-thumb{background:rgba(201,169,97,.4);border-radius:4px}
.cswb-root button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}
.cswb-root button:focus-visible{outline:1px solid #d9b56b;outline-offset:1px}
.cswb-head{display:flex;align-items:center;gap:7px;padding-bottom:6px;margin-bottom:7px;border-bottom:1px solid rgba(201,169,97,.2)}
.cswb-mark{width:3px;height:19px;border-radius:2px;background:linear-gradient(#e2c078,#8a6a33);box-shadow:0 0 6px rgba(226,192,120,.35)}
.cswb-title{font-size:13px;font-weight:700;letter-spacing:.16em;color:#f1dfb4}
.cswb-sub{margin-left:auto;font-size:9px;letter-spacing:.08em;color:#7f9488}
.cswb-section{margin-bottom:6px}
.cswb-label{display:flex;align-items:center;justify-content:space-between;margin-bottom:3px;font-size:9.5px;letter-spacing:.14em;color:#9caf9f}
.cswb-label b{font-weight:400;color:#c6a868;letter-spacing:.04em}
.cswb-row{display:grid;gap:4px}
.cswb-row-mats{grid-template-columns:repeat(4,1fr)}
.cswb-row-els{grid-template-columns:repeat(5,1fr)}
.cswb-chip{
  position:relative;padding:4px 2px 3px;border-radius:6px;text-align:center;
  border:1px solid rgba(142,164,146,.22);background:rgba(255,255,255,.025);
  color:#c8d2c4;font-size:10.5px;letter-spacing:.04em;
  transition:background .14s,border-color .14s,color .14s,box-shadow .14s;
}
.cswb-chip:hover{border-color:rgba(201,169,97,.55);background:rgba(201,169,97,.09)}
.cswb-chip.is-active{
  color:#f4e3b8;border-color:rgba(222,186,108,.78);
  background:linear-gradient(180deg,rgba(201,169,97,.22),rgba(201,169,97,.08));
  box-shadow:inset 0 0 0 1px rgba(255,232,178,.08),0 0 8px -4px rgba(222,186,108,.7);
}
.cswb-els .cswb-chip.is-active[data-el="water"]{border-color:#6fb3c4;color:#c6e8f0;background:rgba(82,148,168,.22)}
.cswb-els .cswb-chip.is-active[data-el="fire"]{border-color:#d98d56;color:#ffe0c2;background:rgba(176,92,44,.25)}
.cswb-els .cswb-chip.is-active[data-el="earth"]{border-color:#b59d71;color:#f0e2c2;background:rgba(148,118,68,.24)}
.cswb-els .cswb-chip.is-active[data-el="wind"]{border-color:#96c5b4;color:#d8f1e8;background:rgba(84,146,124,.22)}
.cswb-els .cswb-chip.is-active[data-el="wood"]{border-color:#8fba72;color:#dff0ce;background:rgba(88,134,64,.24)}
.cswb-note{margin-top:3px;font-size:9px;color:#82988a;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cswb-card{
  margin-top:7px;padding:7px 8px 8px;border-radius:8px;
  border:1px solid rgba(201,169,97,.2);
  background:linear-gradient(180deg,rgba(255,255,255,.04),rgba(0,0,0,.14));
}
.cswb-status{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.cswb-dot{width:7px;height:7px;border-radius:50%;background:#62756a;box-shadow:0 0 0 2px rgba(98,117,106,.18)}
.cswb-status.is-burning .cswb-dot{background:#f0a04b;box-shadow:0 0 8px 1px rgba(240,160,75,.75)}
.cswb-status-text{font-size:10.5px;letter-spacing:.08em;color:#b9c6b8}
.cswb-status.is-burning .cswb-status-text{color:#ffd9a8}
.cswb-id{margin-left:auto;font-size:9px;letter-spacing:.06em;color:#8f9c8a}
.cswb-metrics{display:grid;gap:4px}
.cswb-metric{display:grid;grid-template-columns:42px 1fr 32px;align-items:center;gap:6px}
.cswb-metric-name{font-size:9.5px;color:#a9b8aa;letter-spacing:.06em}
.cswb-track{height:5px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
.cswb-fill{height:100%;width:0;border-radius:3px;transition:width .16s ease-out}
.cswb-fill[data-k="heat"]{background:linear-gradient(90deg,#a85a35,#f0b25c)}
.cswb-fill[data-k="wetness"]{background:linear-gradient(90deg,#396d82,#8bd0df)}
.cswb-fill[data-k="fuel"]{background:linear-gradient(90deg,#596b3f,#c0bb6a)}
.cswb-fill[data-k="integrity"]{background:linear-gradient(90deg,#8d7541,#e6cf92)}
.cswb-val{text-align:right;font-size:9.5px;font-variant-numeric:tabular-nums;color:#e3d7bb}
.cswb-actions{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:7px}
.cswb-btn{
  padding:5px 4px;border-radius:6px;border:1px solid rgba(201,169,97,.32);
  background:rgba(201,169,97,.08);color:#e4d2a6;font-size:10px;letter-spacing:.1em;
  transition:background .14s,border-color .14s;
}
.cswb-btn:hover{background:rgba(201,169,97,.17);border-color:rgba(201,169,97,.6)}
.cswb-btn-reset{border-color:rgba(142,164,146,.3);background:rgba(142,164,146,.07);color:#b9c8b8}
.cswb-btn-reset:hover{background:rgba(142,164,146,.15);border-color:rgba(142,164,146,.55)}
.cswb-tip{margin-top:6px;font-size:9px;line-height:1.45;color:#7f9587;letter-spacing:.02em}
`

function roundPct(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return Math.round(Math.max(0, Math.min(1, n)) * 100)
}

export function mountLab(container) {
  if (!container || typeof container.appendChild !== 'function') return null

  const root = container.ownerDocument.createElement('div')
  root.className = 'cswb-root'
  root.innerHTML = `
    <style>${STYLE}</style>
    <div class="cswb-head">
      <span class="cswb-mark"></span>
      <span class="cswb-title">物品属性试验台</span>
      <span class="cswb-sub">五元素工坊</span>
    </div>
    <div class="cswb-section">
      <div class="cswb-label"><span>材质</span><b class="cswb-mat-note"></b></div>
      <div class="cswb-row cswb-row-mats cswb-mats"></div>
    </div>
    <div class="cswb-section">
      <div class="cswb-label"><span>附加元素</span><b class="cswb-el-note"></b></div>
      <div class="cswb-row cswb-row-els cswb-els"></div>
    </div>
    <div class="cswb-card">
      <div class="cswb-status">
        <span class="cswb-dot"></span>
        <span class="cswb-status-text">未燃烧</span>
        <span class="cswb-id"></span>
      </div>
      <div class="cswb-metrics">
        <div class="cswb-metric"><span class="cswb-metric-name">热量</span><span class="cswb-track"><span class="cswb-fill" data-k="heat"></span></span><span class="cswb-val" data-metric="heat">0%</span></div>
        <div class="cswb-metric"><span class="cswb-metric-name">湿度</span><span class="cswb-track"><span class="cswb-fill" data-k="wetness"></span></span><span class="cswb-val" data-metric="wetness">0%</span></div>
        <div class="cswb-metric"><span class="cswb-metric-name">燃料</span><span class="cswb-track"><span class="cswb-fill" data-k="fuel"></span></span><span class="cswb-val" data-metric="fuel">0%</span></div>
        <div class="cswb-metric"><span class="cswb-metric-name">完整度</span><span class="cswb-track"><span class="cswb-fill" data-k="integrity"></span></span><span class="cswb-val" data-metric="integrity">0%</span></div>
      </div>
    </div>
    <div class="cswb-actions">
      <button type="button" class="cswb-btn cswb-btn-tick">静置片刻</button>
      <button type="button" class="cswb-btn cswb-btn-reset">重置实验</button>
    </div>
    <div class="cswb-tip">水克火且增湿，火蒸湿并点燃干木；土压火，风助燃或风干，木添燃料。铜石不燃，麻布吸水。</div>
  `
  container.appendChild(root)

  const matsBox = root.querySelector('.cswb-mats')
  const elsBox = root.querySelector('.cswb-els')
  const matNote = root.querySelector('.cswb-mat-note')
  const elNote = root.querySelector('.cswb-el-note')
  const statusBox = root.querySelector('.cswb-status')
  const statusText = root.querySelector('.cswb-status-text')
  const idEl = root.querySelector('.cswb-id')

  let material = 'wood'
  let element = 'earth'
  let lab = null

  const makeButtons = (box, keys, labelOf, extraClass) => {
    const map = {}
    for (const key of keys) {
      const btn = root.ownerDocument.createElement('button')
      btn.type = 'button'
      btn.className = 'cswb-chip' + (extraClass ? ' ' + extraClass : '')
      btn.dataset.key = key
      if (box === elsBox) btn.dataset.el = key
      btn.textContent = labelOf(key)
      box.appendChild(btn)
      map[key] = btn
    }
    return map
  }
  const matButtons = makeButtons(matsBox, MATERIAL_ORDER, k => MATERIALS[k].label, 'cswb-mat')
  const elButtons = makeButtons(elsBox, ELEMENTS, k => ELEMENT_LABELS[k], 'cswb-el')

  function freshItem() {
    const item = createItem(material, element, 0)
    item.element = element
    lab = { bp: { material, element }, workshop: true, elementState: item }
  }

  function sync() {
    const item = lab.elementState
    root.dataset.material = material
    root.dataset.element = element
    root.dataset.burning = item.burning ? 'true' : 'false'
    for (const m of MATERIAL_ORDER) {
      const active = m === material
      matButtons[m].classList.toggle('is-active', active)
      matButtons[m].setAttribute('aria-pressed', active ? 'true' : 'false')
    }
    for (const el of ELEMENTS) {
      const active = el === element
      elButtons[el].classList.toggle('is-active', active)
      elButtons[el].setAttribute('aria-pressed', active ? 'true' : 'false')
    }
    matNote.textContent = MATERIAL_NOTES[material]
    elNote.textContent = '已附 ' + ELEMENT_LABELS[element]
    statusBox.classList.toggle('is-burning', !!item.burning)
    statusText.textContent = item.burning ? '燃烧中' : '未燃烧'
    idEl.textContent = MATERIALS[material].label + ' · ' + ELEMENT_LABELS[element]
    for (const k of ['heat', 'wetness', 'fuel', 'integrity']) {
      const pct = roundPct(item[k])
      const val = root.querySelector('[data-metric="' + k + '"]')
      const fill = root.querySelector('.cswb-fill[data-k="' + k + '"]')
      if (val) val.textContent = pct + '%'
      if (fill) fill.style.width = pct + '%'
    }
  }

  function resetAll() {
    material = 'wood'
    element = 'earth'
    freshItem()
    sync()
  }

  function onClickMaterials(ev) {
    const btn = ev.target.closest('.cswb-mat')
    if (!btn) return
    const key = btn.dataset.key
    if (!MATERIALS[key]) return
    material = key
    freshItem()
    sync()
  }

  function onClickElements(ev) {
    const btn = ev.target.closest('.cswb-el')
    if (!btn) return
    const key = btn.dataset.key
    if (!ELEMENTS.includes(key)) return
    element = key
    lab.elementState.element = key
    applyElement(lab.elementState, key, 1)
    sync()
  }

  function onClickTick() {
    if (!lab) return
    tickElements(lab, 0.8, {})
    sync()
  }

  function onClickReset() {
    resetAll()
  }

  matsBox.addEventListener('click', onClickMaterials)
  elsBox.addEventListener('click', onClickElements)
  root.querySelector('.cswb-btn-tick').addEventListener('click', onClickTick)
  root.querySelector('.cswb-btn-reset').addEventListener('click', onClickReset)

  resetAll()

  return {
    reset: resetAll,
    getState() {
      const s = lab.elementState
      return {
        material,
        element,
        wetness: s.wetness,
        heat: s.heat,
        fuel: s.fuel,
        integrity: s.integrity,
        burning: s.burning
      }
    },
    destroy() {
      matsBox.removeEventListener('click', onClickMaterials)
      elsBox.removeEventListener('click', onClickElements)
      root.querySelector('.cswb-btn-tick').removeEventListener('click', onClickTick)
      root.querySelector('.cswb-btn-reset').removeEventListener('click', onClickReset)
      if (root.parentNode) root.parentNode.removeChild(root)
    }
  }
}
