// 桌面模型设置里的个人 AI 意向面板，只负责呈现与预填，不保存配置也不发送请求。

const PANEL_STYLE = `
.npcPanel{margin-top:12px;padding:12px 14px 13px;border:1px solid #c9a25f66;border-radius:12px;background:radial-gradient(ellipse at 8% 0%,#315a6840,transparent 62%),linear-gradient(152deg,#102936f5,#071621f7);box-shadow:0 10px 26px #010b1655,inset 0 1px 0 #ffe8b31f;color:#f1ead6;font:12px/1.5 'Microsoft YaHei UI','PingFang SC',sans-serif}
.npcPanel *{box-sizing:border-box}
.npcPanel .npcHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.npcPanel .npcTitle{margin:0;color:#f6dfa6;font-family:var(--serif,'STZhongsong','Songti SC','SimSun',serif);font-size:14px;font-weight:700;letter-spacing:1px}
.npcPanel .npcTag{flex:none;padding:1px 7px;border:1px solid #c9a25f4d;border-radius:10px;background:#0b1c28aa;color:#cdb88d;font-size:10.5px;line-height:1.6;white-space:nowrap}
.npcPanel .npcTag[data-state="on"]{border-color:#d8b46e80;color:#ffe0a0}
.npcPanel .npcTag[data-state="busy"]{border-color:#f0d18f99;color:#fff1c9;background:#2b526166}
.npcPanel .npcDesc{margin:0 0 9px;color:#c6d9dc;font-size:11.5px;line-height:1.65}
.npcPanel .npcControls{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;margin-bottom:9px}
.npcPanel .npcControls label{display:inline-flex;flex:none;flex-direction:row;white-space:nowrap;align-items:center;gap:6px;font-size:12px;cursor:pointer}
.npcPanel .npcCheck{color:#f2e3bd}
.npcPanel #npcAI,.npcPanel #npcLocalFast{width:14px;height:14px;margin:0;accent-color:#d8b46e;cursor:pointer}
.npcPanel .npcStats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:7px}
.npcPanel .npcStats>div{min-width:0;padding:5px 7px;border:1px solid #a9c5d126;border-radius:7px;background:#0a1d28aa}
.npcPanel .npcStats small{display:block;color:#9fb8c2;font-size:10.5px;line-height:1.4}
.npcPanel .npcStats b{display:block;color:#ffdd97;font:normal 15px/1.3 Georgia,'Times New Roman',serif;font-variant-numeric:tabular-nums}
.npcPanel .npcNote{margin:0;padding:5px 8px;border-left:2px solid #c9a25f80;border-radius:0 6px 6px 0;background:#0b1c2880;color:#e2c997;font-size:11.5px;line-height:1.55;overflow-wrap:anywhere}
.npcPanel .npcNote:empty{display:none}
.npcPanelOffline{margin:10px 0 0;padding:9px 11px;border:1px dashed #c9a25f59;border-radius:9px;background:#0a1d28aa;color:#e2c997;font:12px/1.6 'Microsoft YaHei UI','PingFang SC',sans-serif}
`

const PANEL_HTML = `<div class="npcPanel">
  <div class="npcHead"><h3 class="npcTitle">意愿与议案</h3><span class="npcTag" id="npcState"></span></div>
  <p class="npcDesc">Pi · DeepSeek 1214 · 关闭思考 · 调用可能计费。点击「应用设置」生效。<br>常速每隔至少 45 秒听取一项个人心愿或聚落议案。营地按技能选人，玩家指引优先。</p>
  <p class="npcDesc">10×、100×、1000× 与跳跃全程合计最多 1 批（48 人），模型最多返回 6 项变更，其余由本地判断。期间暂停其他自动模型请求。</p>
  <div class="npcControls">
    <label class="npcCheck"><input type="checkbox" id="npcAI">启用意愿调度</label>
    <label class="npcCheck"><input type="checkbox" id="npcLocalFast">加速与跳跃只用本地判断</label>
  </div>
  <div class="npcStats">
    <div><small>已用次数</small><b id="npcUsed">0</b></div>
    <div><small title="本页模型覆盖的人次">覆盖人次</small><b id="npcReviewed">0</b></div>
    <div><small title="实际受模型影响换岗的人次">意向换岗人次</small><b id="npcAdopted">0</b></div>
  </div>
  <p class="npcNote" id="npcNote"></p>
</div>`

export function mountNpcPanel(container, director) {
  if (!container) return
  const style = document.createElement('style')
  style.textContent = PANEL_STYLE

  if (!director) {
    const line = document.createElement('p')
    line.className = 'npcPanelOffline'
    line.textContent = '要让 Pi 按人调度，请运行「用DeepSeek启动PCVR.cmd」。'
    container.replaceChildren(style, line)
    return
  }

  const holder = document.createElement('div')
  holder.innerHTML = PANEL_HTML
  container.replaceChildren(style, holder)

  const status = director.status || {}
  if(status.dynamic){
    const descriptions=holder.querySelectorAll('.npcDesc')
    descriptions[0].textContent='DeepSeek 根据当前处境构思做法。'+(status.hybrid?'有多种办法能执行时，SubQ 辅助取舍。':'优先尝试第一个可行方案。')+'每次请求单独计入上限。'
    descriptions[1].textContent='两轮至少相隔 45 秒。快速推演时仅在本地模拟。'
    holder.querySelector('#npcLocalFast').disabled=true
    holder.querySelector('#npcLocalFast').checked=true
    holder.querySelectorAll('.npcStats small')[1].textContent='构思 / 判断'
    holder.querySelectorAll('.npcStats small')[2].textContent='已采用'
  }else if(status.goals){
    const labels=holder.querySelectorAll('.npcStats small')
    labels[1].textContent='个人 / 聚落'
    labels[1].title='已收到的有效心愿与议案，含暂缓'
    labels[2].textContent='已开工'
    labels[2].title='常速下采纳的心愿与议案'
  }else{
    holder.querySelector('.npcTitle').textContent='逐人调度 · 工作意向'
    holder.querySelector('.npcDesc').lastChild.textContent='常速每 15 秒最多询问 12 人，工作意向有效两天。'
  }
  const ai = holder.querySelector('#npcAI')
  const localFast = holder.querySelector("#npcLocalFast")
  if (localFast) localFast.checked = Boolean(status.localFast)
  if (ai) ai.checked = Boolean(status.enabled)

  const state = holder.querySelector('#npcState')
  if (state) {
    state.textContent = status.busy ? '处理中' : status.enabled ? '已开启' : '已关闭'
    state.dataset.state = status.busy ? 'busy' : status.enabled ? 'on' : 'off'
  }
  const setText = (id, value) => {
    const node = holder.querySelector('#' + id)
    if (node) node.textContent = String(value ?? 0)
  }
  setText('npcUsed', status.used)
  setText('npcReviewed', status.dynamic?status.generated+' / '+status.judged:status.goals?status.personal+' / '+status.settlements:status.reviewed)
  setText('npcAdopted', status.goals?status.started:status.adopted)
  const note = holder.querySelector('#npcNote')
  if (note) note.textContent = String(status.note || '')
}
