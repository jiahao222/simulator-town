import {socialPages,conditions,ERAS} from './society.js'
import {familyPage} from './familyPage.js'
import {reservedBeds} from './family.js'

import {FACTIONS as FACTION_META} from './factions.js'
const TAB_LABELS={assembly:'族议',people:'诸神',rule:'民生',era:'文明',field:'林野',family:'家族'}
const TOTEM=[
 '<svg viewBox="0 0 56 56" aria-hidden="true"><circle class="t-ring" cx="28" cy="28" r="25"/><path class="t-main" d="M9 29c5-8 10-8 15-2s11 6 16-2M10 37c5-8 10-8 15-2s11 6 15-2M15 21c2-5 6-7 10-7M40 20c-1-5-4-8-8-9"/><circle class="t-dot" cx="28" cy="12" r="2"/></svg>',
 '<svg viewBox="0 0 56 56" aria-hidden="true"><circle class="t-ring" cx="28" cy="28" r="25"/><path class="t-main" d="M28 46V24M28 29c-4-5-8-7-13-7M28 29c4-5 8-7 13-7M19 22c-4-3-5-7-4-11M37 22c4-3 5-7 4-11M24 18c-2-4-2-7 0-10M32 18c2-4 2-7 0-10M23 40c-5-2-8-5-9-9M33 40c5-2 8-5 9-9"/><circle class="t-dot" cx="28" cy="14" r="2"/></svg>',
 '<svg viewBox="0 0 56 56" aria-hidden="true"><circle class="t-ring" cx="28" cy="28" r="25"/><path class="t-main" d="M28 8c5 8 12 12 10 21-1 5-5 8-10 8s-9-3-10-8c-1-6 4-10 6-17 1 6 4 8 5 12 3-4 3-10-1-16zM18 44c6 4 14 4 20 0"/><path class="t-dot" d="M28 33c-2-3-2-6 0-9 2 3 2 6 0 9z"/></svg>'
]
const $=s=>document.querySelector(s)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const num=(x,d=0)=>{const n=Number(x);return Number.isFinite(n)?n:d}
const floorNum=x=>Math.floor(num(x))
const totem=id=>TOTEM[id]||TOTEM[0]
const metaFor=id=>FACTION_META[id]||FACTION_META[0]
const PRIMITIVE_JOB_ICONS=[
 '<svg class="art prim-art prim-food" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 39c4-9 8-15 15-21"/><path d="M13 40c4-8 9-15 16-21" opacity=".5"/><path d="M25 18c0-5 2-8 5-11M25 18c4-2 7-2 10 0" opacity=".78"/><circle cx="21" cy="25" r="4.2"/><circle cx="30" cy="29" r="3.7"/><circle cx="16" cy="34" r="3.2"/><path d="M24 13c3 1 5 3 6 6" opacity=".65"/></g></svg>',
 '<svg class="art prim-art prim-wood" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39C17 30 25 22 34 11"/><path d="M13 42c6-8 13-15 22-24" opacity=".5"/><path d="M12 37l3-9M20 29l-1-7M26 22l6 2M18 31l6 4"/><path d="M33 13l4-5M37 16l5-1" opacity=".72"/><path d="M20 35c5-5 11-11 17-18" opacity=".48"/></g></svg>',
 '<svg class="art prim-art prim-fire" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M13 40l22-9M33 40l-21-9"/><path d="M24 32c-4-4-4-9-1-13 1 3 2 4 4 3-1-4 2-8 5-12 0 5 6 9 5 16-1 4-4 7-8 7-4 0-7-3-7-7 2 1 3 3 4 5 0-2 0-4-2-6z"/><path d="M17 42l14-2" opacity=".65"/></g></svg>'
]
const FIELD_ART={
 water:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C13 9 7 14 7 19a9 9 0 0 0 18 0c0-5-6-10-9-16zM11 19q0 4 4 5"/></svg>',
 spark:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3l2 10 10 3-10 3-2 10-2-10-10-3 10-3zM6 5l3 4m17-4-3 4M6 27l3-4m17 4-3-4"/></svg>',
 invent:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M11 4h10l-2 6c1 4 7 5 7 11l-4 7H10l-4-7c0-6 6-7 7-11zM12 8h8M8 17h16M7 22h18"/></svg>',
 basket:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 13h24l-4 13H8zM10 13c0-12 12-12 12 0M6 17h20M7 21h18M11 13l2 13M21 13l-2 13M16 13v13"/></svg>',
 pouch:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 12Q9 1 16 4Q24 6 26 12M5 11h22v14l-4 2H9l-4-2ZM5 14l9 5m4 0 9-5M14 17h4v5h-4Z"/></svg>',
 walk:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M12 27c0-6 2-10 3-15M19 27c-1-5 0-9 2-13"/><path d="M9 25c1-3 2-6 1-9M24 25c0-2 0-5-1-7"/><circle cx="19.5" cy="6" r="2.1"/><path d="M12 13c3-4 7-4 10-1"/><path d="M23 8c2-1 4-1 5 0"/></svg>',
 eye:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 16c4-6 8-9 12-9s8 3 12 9c-4 6-8 9-12 9s-8-3-12-9z"/><circle cx="16" cy="16" r="3.4"/><circle cx="16" cy="16" r="1.1"/></svg>',
 weather:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 20c-3 0-5-2-5-5 0-2.6 1.8-4.6 4.4-4.9C9.6 7 12 5 15.4 5c3.6 0 6.4 2.5 6.8 5.8 2.7.3 4.8 2.3 4.8 5 0 2.6-2 4.2-4.7 4.2z"/><path d="M12 24l-1.2 3M17 24l-1.2 3M22 24l-1.2 3"/><path d="M10 10l-2-2M11 7l-1-3"/></svg>',
 berries:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 26c4-5 8-10 13-16M11 24c3-4 6-8 10-12"/><path d="M20 10c1-3 3-5 6-6-1 3-3 5-6 6z"/><circle cx="12" cy="22" r="2.5"/><circle cx="18" cy="21" r="2.4"/><circle cx="15" cy="16" r="2.1"/></svg>',
 wood:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 23l17-11 3 5-17 11zM7 16l12-8 3 5-12 8z"/><path d="M11 25l4-2M13 18l4-2M25 18c1-1 4-1 4 1-1 2-3 2-4-1z"/><path d="M12 21l2 3M17 17l2 3"/></svg>',
 herbs:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 28V12M16 18c-4-1-6-4-6-8 4 0 6 3 6 8zM16 22c4-1 6-4 6-8-4 0-6 3-6 8z"/><path d="M16 28c-3-2-5-4-6-7M23 10c-2-3-2-5 0-7 2 2 2 4 0 7z"/></svg>'
}
const FAMILY_AXES=['勇气','好奇','耐心','共情']
const FAMILY_TOPICS=['forage','wood','craft','ritual']
const FAMILY_TOPIC_NAMES={forage:'采集',wood:'林木',craft:'工艺',ritual:'祭仪'}
const FAMILY_CREST={
 f:'<svg viewBox="0 0 56 60" aria-hidden="true"><path class="fc-shield" d="M28 3 49 10v21c0 13-8 21-21 26C15 52 7 44 7 31V10z"/><path class="fc-branch" d="M28 45V29M28 33c-6-3-9-8-10-14M28 33c6-3 9-8 10-14M19 25c-3-2-5-5-5-9M37 25c3-2 5-5 5-9"/><circle class="fc-node" cx="28" cy="21" r="2"/><circle class="fc-node" cx="18" cy="18" r="1.5"/><circle class="fc-node" cx="38" cy="18" r="1.5"/><path class="fc-bust" d="M21 47c0-5 3-8 7-8s7 3 7 8M28 37a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z"/><path class="fc-hair" d="M21 32c1-5 4-8 7-8s6 3 7 8M21 33c-1 3 0 6 1 8M35 33c1 3 0 6-1 8"/></svg>',
 m:'<svg viewBox="0 0 56 60" aria-hidden="true"><path class="fc-shield" d="M28 3 49 10v21c0 13-8 21-21 26C15 52 7 44 7 31V10z"/><path class="fc-branch" d="M28 45V29M28 33c-6-3-9-8-10-14M28 33c6-3 9-8 10-14M19 25c-3-2-5-5-5-9M37 25c3-2 5-5 5-9"/><circle class="fc-node" cx="28" cy="21" r="2"/><circle class="fc-node" cx="18" cy="18" r="1.5"/><circle class="fc-node" cx="38" cy="18" r="1.5"/><path class="fc-bust" d="M21 47c0-5 3-8 7-8s7 3 7 8M28 37a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z"/><path class="fc-hair" d="M22 31c1-4 3-6 6-6s5 2 6 6M22 31l1 3M34 31l-1 3"/></svg>'
}
const FAMILY_TOPIC_ART={
 forage:'<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 26c4-6 9-10 17-14"/><path d="M12 21c-1-4 1-7 5-9 1 4-1 7-5 9z"/><path d="M17 17c3-1 6 0 8 3-3 1-6 0-8-3z"/><circle cx="10" cy="25" r="1.7"/><circle cx="15" cy="23" r="1.6"/><path d="M7 8c2 2 3 4 3 7"/></g></svg>',
 wood:'<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22l13-8 4 6-13 8z"/><path d="M8 17l12-7 4 6-12 7"/><path d="M22 8l4-3 4 5-4 3z"/><path d="M23 12l6 8"/><path d="M11 24l3 3M15 21l3 3"/></g></svg>',
 craft:'<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 24c4-2 7-2 10-1l4 3c1 1 0 3-2 3h-6"/><path d="M17 23c3-4 5-8 6-13l3 3c-1 5-3 9-6 12"/><path d="M8 14c3 1 5 3 6 6"/><circle cx="22" cy="9" r="1.5"/></g></svg>',
 ritual:'<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 28V16"/><path d="M10 28h12"/><path d="M16 17c-3-3-2-7 1-10 0 3 2 4 3 3 1 4 0 6-4 7z"/><path d="M11 21c2-1 3-3 3-5M21 21c-2-1-3-3-3-5"/></g></svg>'
}
const FAMILY_ICON={
 lineage:'<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 2l3 4-3 4-3-4 3-4zm0 8v13m-5 1h10M4 10l4-2v5H4v-3zm20 0-4-2v5h4v-3zM7 13l7 6 7-6" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"/></svg>',
 legacy:'<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 3l7 8-7 8-7-8 7-8zm0 6 7 8-7 8-7-8 7-8zM3 14h4m14 0h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>',
 growth:'<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 24V11"/><path d="M14 16c-4-1-6-4-6-8 4 0 6 3 6 8z"/><path d="M14 19c4-1 6-4 6-8-4 0-6 3-6 8z"/><path d="M8 24h12"/></g></svg>',
 ai:'<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l2.3 6.7L23 14l-6.7 2.3L14 23l-2.3-6.7L5 14l6.7-2.3z"/><circle cx="14" cy="14" r="2"/></g></svg>',
 kin:'<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="9" r="3"/><path d="M5 23c0-4 2-7 6-7s6 3 6 7"/><circle cx="19" cy="12" r="2.2"/><path d="M17 23c0-3 1-5 4-5 2 0 3 2 3 5"/></g></svg>',
 switch:'<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10h15l-3-3M22 18H7l3 3"/></g></svg>',
 crest:'<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3 24 7v7c0 6-4 9-10 11C8 23 4 20 4 14V7z"/><path d="M14 20V11M14 14c-3-1-4-3-4-6M14 16c3-1 4-3 4-6"/></g></svg>'
}
const pctNum=x=>clamp(Math.round(num(x,0)),0,100)
const originalJobIcons=new Map()
const dawnOf=(s,t)=>{
 const raw=Number(s?.dawn)
 return Number.isFinite(raw)?clamp(Math.floor(raw),0,3):3
}
const el=(tag,cls,text)=>{
 const node=document.createElement(tag)
 if(cls)node.className=cls
 if(text!==undefined&&text!==null)node.textContent=String(text)
 return node
}
const withFamily=(pages,t)=>{
 const list=Array.isArray(pages)?pages.slice():[]
 if(t?.family&&!list.some(p=>p&&p.key==='family')){
  const page=familyPage(t);if(page)list.push(page)
 }
 return list
}

export function installSociety({t,view,govern,pick,altar}){
 const s=t.society
 const body=document.body
 if(!s)return {toggle(){},refresh(){},close(){},get open(){return false}}

 let tab='assembly',openState=false,rowData=[],pageData=[],liveData=null,signature='',tabSignature='',lastEpoch=-1,lastPlayer=-1
 let familyPointer=false,familyRedraw=false,familyRedrawTimer=0

 function words(){
  const dawn=dawnOf(s,t)
  const early=t.level===0
  if(!early)return {dawn,early:false,unbonded:false,assembly:'氏族议事',empty:'此刻暂无可议之事，文明仍在自行运转。'}
  const unbonded=dawn<3
  return {
   dawn,early:true,unbonded,
   assembly:unbonded?'游群':'火塘',
   empty:unbonded?'林风穿过营地，游群仍在为火种和吃食奔忙。':'火塘边暂无可议之事，族人仍在劳作。'
  }
 }

 function applyJobArt(primitive){
  for(let j=0;j<4;j++){
   const btn=document.getElementById('job'+j)
   if(!btn)continue
   const cur=btn.firstElementChild
   if(!cur)continue
   if(primitive&&j<3&&!cur.classList.contains('prim-art')){
    originalJobIcons.set(btn.id,cur.outerHTML)
    cur.outerHTML=PRIMITIVE_JOB_ICONS[j]
   }else if(!primitive&&cur.classList.contains('prim-art')){
    const orig=originalJobIcons.get(btn.id)
    if(orig)cur.outerHTML=orig
   }
  }
 }

 function applyLabels(w){
  const label=w.assembly
  if(pane.getAttribute('aria-label')!==label)pane.setAttribute('aria-label',label)
  const closeBtn=$('#socClose')
  if(closeBtn){
   const tLabel='关闭'+label+'（Esc）'
   if(closeBtn.getAttribute('aria-label')!==tLabel)closeBtn.setAttribute('aria-label',tLabel)
  }
  if(civil){
   const cTitle='打开'+label+'（C）'
   if(civil.title!==cTitle)civil.title=cTitle
  }
  if(trad){
   const tradText=label+' · C'
   if(trad.textContent!==tradText)trad.textContent=tradText
  }
  const foot=pane.querySelector('.soc-foot span:first-child')
  const footText=foot&&foot.lastChild
  const paused=$('#pause')?.classList.contains('active')===true
  const footWord=paused?'已暂停 · 空格继续':(w.early?'风土仍在流转':'模拟持续进行')
  if(footText&&footText.nodeType===3&&footText.textContent!==footWord)footText.textContent=footWord
 }

 /* ── 右侧氏族抽屉 ── */
 const veil=el('div')
 veil.id='societyVeil'
 veil.hidden=true
 const pane=el('aside')
 pane.id='society'
 pane.hidden=true
 pane.setAttribute('aria-label','氏族议事')
 pane.innerHTML=
  '<div class="soc-head">'+
   '<div class="soc-crest" id="socCrest"></div>'+
   '<div class="soc-title"><small id="socHouse"></small><h2 id="socName"></h2><p id="socGod"></p><span class="soc-traitbadge" id="socTrait"></span></div>'+
   '<button class="soc-close" id="socClose" type="button" aria-label="关闭氏族议事（Esc）">×</button>'+
  '</div>'+
  '<div class="soc-tabs" id="socTabs" role="tablist"></div>'+
  '<div class="soc-note" id="socNote"></div>'+
  '<div class="soc-scroll" id="socScroll"><div class="soc-rows" id="socRows"></div></div>'+
  '<div class="soc-foot"><span><i></i>模拟持续进行</span><span>Esc / C 关闭</span></div>'
 body.append(veil,pane)

 const crest=$('#socCrest'),houseEl=$('#socHouse'),nameEl=$('#socName'),godEl=$('#socGod'),traitEl=$('#socTrait')
 const tabsEl=$('#socTabs'),noteEl=$('#socNote'),scrollEl=$('#socScroll'),rowsEl=$('#socRows')

 /* ── 左侧本族纹章卡 ── */
 const left=$('#left')
 const hearth=el('button','hearth-card')
 hearth.id='hearthCouncil'
 hearth.type='button'
 hearth.innerHTML=
  '<span class="hearth-crest"></span>'+
  '<span class="hearth-body">'+
   '<span class="hearth-top"><strong class="hearth-name"></strong><em class="hearth-god"></em><kbd class="hearth-key">C</kbd></span>'+
   '<span class="hearth-trait"></span>'+
   '<span class="hearth-stats">'+
    '<span><small>民心</small><b class="h-trust"></b></span>'+
    '<span><small>床位</small><b class="h-beds"></b></span>'+
    '<span class="h-issue"><small>待议</small><b class="h-issue-v"></b></span>'+
   '</span>'+
  '</span>'+
  '<span class="hearth-arrow" aria-hidden="true">›</span>'
 if(left)left.append(hearth)
 const hCrest=hearth.querySelector('.hearth-crest'),hName=hearth.querySelector('.hearth-name'),hGod=hearth.querySelector('.hearth-god')
 const hTrait=hearth.querySelector('.hearth-trait'),hTrust=hearth.querySelector('.h-trust'),hBeds=hearth.querySelector('.h-beds'),hIssue=hearth.querySelector('.h-issue-v')
 hearth.addEventListener('click',()=>show('assembly'))

 /* ── 原面板锚点 ── */
 const civil=$('#civil'),trad=$('#trad')
 if(civil){
  civil.onclick=e=>{if(e)e.preventDefault();show('assembly')}
  civil.title='打开'+words().assembly+'（C）'
 }

 function setHouseLabel(text,title){
  const label=document.querySelector('#panelTop > span:first-child')||document.querySelector('#panelTop .row')
  if(!label)return
  let span=label.querySelector('.soc-house-label')
  if(!span){
   span=el('span','soc-house-label',text)
   for(const n of [...label.childNodes])if(n.nodeType===3&&n.textContent.trim())n.remove()
   label.append(span)
  }
  if(span.textContent!==text)span.textContent=text
  if(title)label.title=title
 }

 function factionIdOfRow(row,i,key){
  const c=row&&row.cmd
  if(key==='people'){
   if(c&&Number.isInteger(c.id)&&c.id>=0&&c.id<3)return c.id
   const order=[s.player,...(s.rivals||[]).map(r=>r&&r.id)]
   const v=order[i]
   if(Number.isInteger(v)&&v>=0&&v<3)return v
  }
  return null
 }

 function liveFor(id){
  if(id===s.player){
   return {
    kind:'self',
    stats:[['时代',ERAS[clamp(t.level,0,5)]||'第 '+(t.level+1)+' 期'],['人口',floorNum(t.population??t.count)],['粮食',floorNum(t.food)],['木材',floorNum(t.wood)],['神力',floorNum(t.power)],['民心',Math.round(num(s.trust))]],
    action:s.mood,tags:[]
   }
  }
  const r=(s.rivals||[]).find(x=>x&&x.id===id)
  if(!r)return null
  const lv=clamp(floorNum(r.level),0,5)
  const tags=[]
  if(r.raidReady)tags.push(['来袭就绪',true])
  if(t.war?.attacker===id&&t.war?.units.some(u=>u.clan===id&&!u.retreat&&!u.dead))tags.push(['进攻中',true])
  return {
   kind:'rival',
   stats:[['时代',ERAS[lv]],['人口',floorNum(r.population)],['粮食',floorNum(r.food)],['木材',floorNum(r.wood)],['神力',floorNum(r.power)],['出征',floorNum(r.raids)+' 次']],
   action:r.action?String(r.action):'',tags
  }
 }

 function buildDeity(row,i,live){
  const fid=factionIdOfRow(row,i,'people')
  const id=fid==null?0:fid
  const fac=metaFor(id)
  const card=el('article','soc-deity'+(id===s.player?' is-owner':' is-rival'))
  card.dataset.faction=String(id)
  card.style.setProperty('--fc',fac.color)
  const crestEl=el('div','soc-totem')
  crestEl.innerHTML=totem(id)
  const main=el('div','soc-deity-main')
  const head=el('div','soc-deity-head')
  const title=String(row&&row.title!=null?row.title:(fac.name+' · '+fac.god))
  head.append(el('h3','',title))
  head.append(el('span','soc-tag'+(id===s.player?' owner':''),id===s.player?'我方':'敌神'))
  const sub=[]
  if(!title.includes(fac.name))sub.push(fac.name)
  if(!title.includes(fac.god))sub.push(fac.god)
  sub.push(fac.totem,fac.trait)
  appendAction(head,row,i)
  main.append(head,el('p','soc-godline',sub.join(' · ')))
  if(!live&&row?.desc)main.append(el('p','soc-deity-desc',row.desc))
  if(live&&live.stats&&live.stats.length){
   const stats=el('div','soc-stats')
   for(const [k,v] of live.stats){
    const cell=el('div')
    cell.append(el('small','',k),el('b','',v))
    stats.append(cell)
   }
   main.append(stats)
  }
  if(live&&(live.action||(live.tags&&live.tags.length))){
   const act=el('div','soc-action')
   if(live.action)act.append(el('span','',live.action))
   for(const [tag,alert] of live.tags||[])act.append(el('span','soc-pill'+(alert?' alert':''),tag))
   main.append(act)
  }
  card.append(crestEl,main)
  return card
 }

 function appendAction(parent,row,i){
  const c=row&&row.cmd
  const reason=row&&row.reason?String(row.reason):''
  if(c&&typeof c==='object'&&typeof c.op==='string'){
   const b=el('button','soc-btn',row.button||'执行')
   b.type='button'
   b.dataset.row=String(i)
   b.setAttribute('data-op',c.op)
   if(reason){b.disabled=true;b.title=reason}
   parent.append(b)
  }else if(row&&row.button){
   parent.append(el('span','soc-chip',row.button))
  }
 }

 function fillRowCopy(copy,row){
  if(row.title!=null)copy.append(el('b','',row.title))
  if(row.desc)copy.append(el('span','',row.desc))
  if(row.meta)copy.append(el('small','',row.meta))
  if(row.reason)copy.append(el('em','soc-reason',row.reason))
 }

 function buildFieldRow(row,i){
  row=row||{}
  const c=row.cmd&&typeof row.cmd==='object'?row.cmd:null
  const op=c&&typeof c.op==='string'?c.op:''
  const site=op==='fieldSite'&&FIELD_ART[c.site]?c.site:''
  const kind=site?'site':row.kind||'log'
  const card=el('article','soc-row '+(kind==='site'?'soc-field-site':kind==='hero'?'soc-field-hero':kind==='ai'?'soc-field-ai':kind==='weather'?'soc-field-weather':'soc-field-log'))
  if(kind==='site')card.dataset.site=site
  if(kind==='work'&&row.goal)card.dataset.goal=row.goal
  const copy=el('div','soc-row-copy')
  const side=el('div','soc-row-side')
  if(kind!=='log'){
   const mark=el('span','soc-field-mark')
   const key=kind==='work'?({forage:'berries',fuel:'wood',gather:'walk',join:'spark',assemble:'spark',grace:'water',commons:'water',law:'eye',custom:'eye',reserve:'berries',learn:'eye',event:'weather',faith:'spark'})[row.goal]||row.goal:
    kind==='hero'?'walk':kind==='ai'?'eye':kind==='weather'?'weather':site
   mark.innerHTML=FIELD_ART[key]||FIELD_ART.invent
   card.append(mark)
  }
  fillRowCopy(copy,kind==='site'?{...row,meta:row.meta.split(' · ').at(-1)}:row)
  if(kind==='work'&&row.progress!=null){
   const meter=el('div','soc-field-meter'),fill=el('span','soc-field-fill')
   fill.style.width=Math.floor(row.progress*100)+'%'
   meter.append(fill);copy.append(meter)
  }
  if(kind==='site'){
   const stock=Math.max(0,floorNum(row.stock))
   const max=Math.max(1,floorNum(row.max,1))
   const pct=Math.round(clamp(stock/max,0,1)*1000)/10
   const meter=el('div','soc-field-meter')
   meter.setAttribute('aria-hidden','true')
   const fill=el('span','soc-field-fill')
   fill.style.width=pct+'%'
   meter.append(fill)
   copy.append(meter)
   side.append(el('span','soc-field-stock','库存 '+stock+' / '+max))
  }
  appendAction(side,row,i)
  card.append(copy)
  if(side.childNodes.length)card.append(side)
  return card
 }

 function buildFamilyBasic(row,i){
  row=row||{}
  const act=row.cmd&&row.cmd.op==='family'?String(row.cmd.act||''):''
  let kind='lore'
  if(act==='ai')kind='ai'
  else if(act==='nextChild')kind='growth'
  else if(act==='adult'||act==='child')kind='kin'
  else if(act==='nextAdult')kind='switch'
  else if(act==='focus')kind='lead'
  if(row.family?.kind==='lineage'||row.family?.kind==='lineageSummary')kind='lineage'
  else if(row.family?.kind==='legacy'||row.family?.kind==='heir')kind='legacy'
  const card=el('article','soc-row soc-family-row soc-family-'+kind)
  card.dataset.kind=kind
  if(row.family?.kind==='lineageEvent')card.dataset.eraEvent=row.family.event
  const iconKey=kind==='legacy'||kind==='lineage'?kind:kind==='growth'?'growth':kind==='ai'?'ai':kind==='kin'?'kin':kind==='switch'?'switch':kind==='lead'?'crest':''
  if(iconKey){
   const mark=el('span','soc-family-mark')
   mark.innerHTML=iconKey==='crest'?FAMILY_CREST[(row.family&&row.family.sex)==='m'?'m':'f']:FAMILY_ICON[iconKey]
   card.append(mark)
  }
  const copy=el('div','soc-row-copy')
  const head=el('div','soc-family-head')
  if(row.title!=null)head.append(el('b','',row.title))
  copy.append(head)
  if(row.desc)copy.append(el('span','soc-family-desc',row.desc))
  if(row.meta)copy.append(el('small','soc-family-meta',row.meta))
  if(row.reason)copy.append(el('em','soc-reason',row.reason))
  const side=el('div','soc-row-side')
  appendAction(side,row,i)
  if(!side.childNodes.length&&row.cmd==null)side.append(el('span','soc-chip',row.button||'志'))
  card.append(copy,side)
  return card
 }

 function familyAxes(f){
  const grid=el('div','soc-axes')
  const cur=Array.isArray(f.axes)?f.axes:[]
  const inn=Array.isArray(f.innate)?f.innate:[]
  FAMILY_AXES.forEach((name,k)=>{
   const value=pctNum(cur[k]??50)
   const initial=pctNum(inn[k]??value)
   const cell=el('div','soc-axis')
   const top=el('div','soc-axis-top')
   top.append(el('span','soc-axis-name',name),el('b','soc-axis-val',value))
   const track=el('div','soc-axis-track')
   track.setAttribute('aria-hidden','true')
   const fill=el('i','soc-axis-fill')
   fill.style.width=value+'%'
   const mark=el('i','soc-axis-mark')
   mark.style.left=initial+'%'
   track.append(fill,mark)
   cell.append(top,track,el('em','soc-axis-init','初始 '+initial))
   grid.append(cell)
  })
  return grid
 }

 function buildFamilyProfile(row,i,f){
  const card=el('article','soc-row soc-family-row soc-family-profile')
  card.dataset.kind='profile'
  const fid=f.id??(row.cmd&&row.cmd.id)
  if(fid!=null)card.dataset.person=String(fid)
  const trackedId=view?.familyTrackedId
  const following=fid!=null&&trackedId!=null&&String(fid)===String(trackedId)
  if(following)card.classList.add('is-following')
  const crest=el('div','soc-profile-crest')
  crest.innerHTML=FAMILY_CREST[f.sex==='m'?'m':'f']
  const body=el('div','soc-profile-body')
  const head=el('div','soc-profile-head')
  const nameWrap=el('div','soc-profile-namewrap')
  const title=row.title!=null?String(row.title):''
  const metaText=row.meta!=null?String(row.meta):''
  nameWrap.append(el('b','soc-profile-name',title||'族人'))
  const badges=el('span','soc-profile-badges')
  if(following)badges.append(el('span','soc-profile-follow','跟随中'))
  const sexWord=f.sex==='f'?'女':f.sex==='m'?'男':''
  const ageNum=Number(f.age)
  const ageWord=Number.isFinite(ageNum)&&ageNum>=0?Math.floor(ageNum)+'岁':''
  const shown=title+' '+metaText+' '+String(row.desc||'')
  if(sexWord&&!shown.includes(sexWord))badges.append(el('span','soc-profile-tag',sexWord))
  if(ageWord&&!shown.includes(ageWord))badges.append(el('span','soc-profile-tag',ageWord))
  if(badges.childNodes.length)nameWrap.append(badges)
  head.append(nameWrap)
  const side=el('div','soc-row-side soc-profile-side')
  appendAction(side,row,i)
  if(!side.childNodes.length&&row.cmd==null)side.append(el('span','soc-chip',row.button||'志'))
  head.append(side)
  body.append(head)
  if(row.desc)body.append(el('span','soc-family-desc',row.desc))
  if(metaText)body.append(el('small','soc-family-meta',metaText))
  if(row.reason)body.append(el('em','soc-reason',row.reason))
  body.append(familyAxes(f))
  card.append(crest,body)
  return card
 }

 function buildFamilyTopic(row,i,f){
  const key=FAMILY_TOPICS.includes(String(f.topic))?String(f.topic):'forage'
  const progress=pctNum(f.progress??0)
  const active=f.active===true
  const card=el('article','soc-row soc-family-row soc-family-topic'+(active?' is-active':''))
  card.dataset.kind='topic'
  card.dataset.topic=key
  const top=el('div','soc-topic-top')
  const mark=el('span','soc-topic-mark')
  mark.innerHTML=FAMILY_TOPIC_ART[key]
  const copy=el('div','soc-topic-copy')
  copy.append(el('span','soc-topic-eyebrow','培养方向'))
  const head=el('div','soc-topic-head')
  let title=String(row.title||'').replace(/^培养方向\s*·\s*/,'').replace(/\s*·\s*当前$/,'').trim()
  head.append(el('b','soc-topic-name',title||FAMILY_TOPIC_NAMES[key]))
  if(active)head.append(el('span','soc-topic-flag','当前'))
  copy.append(head)
  if(row.desc)copy.append(el('span','soc-topic-desc',row.desc))
  if(row.meta){
   const meta=el('small','soc-topic-meta',row.meta)
   meta.title=String(row.meta)
   copy.append(meta)
  }
  if(row.reason)copy.append(el('em','soc-topic-reason',row.reason))
  top.append(mark,copy)
  const prog=el('div','soc-topic-progress')
  const phead=el('div','soc-topic-phead')
  phead.append(el('small','','技能'),el('b','',progress+'%'))
  const track=el('div','soc-topic-track')
  track.setAttribute('role','progressbar')
  track.setAttribute('aria-valuemin','0')
  track.setAttribute('aria-valuemax','100')
  track.setAttribute('aria-valuenow',String(progress))
  const fill=el('i','soc-topic-fill')
  fill.style.width=progress+'%'
  track.append(fill)
  prog.append(phead,track)
  const side=el('div','soc-row-side soc-topic-side')
  appendAction(side,row,i)
  if(!side.childNodes.length&&row.cmd==null)side.append(el('span','soc-chip',row.button||'志'))
  card.append(top,prog,side)
  return card
 }

 function buildFamilyRow(row,i){
  row=row||{}
  const f=row.family&&typeof row.family==='object'?row.family:null
  if(f&&f.kind==='profile')return buildFamilyProfile(row,i,f)
  if(f&&f.kind==='topic')return buildFamilyTopic(row,i,f)
  return buildFamilyBasic(row,i)
 }

 function buildRow(row,i,key){
  if(key==='field')return buildFieldRow(row,i)
  if(key==='family')return buildFamilyRow(row,i)
  row=row||{}
  const card=el('article','soc-row')
  const copy=el('div','soc-row-copy')
  fillRowCopy(copy,row)
  const side=el('div','soc-row-side')
  appendAction(side,row,i)
  if(!side.childNodes.length&&row.cmd==null)side.append(el('span','soc-chip',row.button||'志'))
  card.append(copy,side)
  return card
 }

 function draw(force){
  const produced=withFamily(socialPages(t),t)
  const pages=Array.isArray(produced)?produced:[]
  const w=words()
  const labels=w.early?{...TAB_LABELS,assembly:w.assembly,rule:'生计',era:'岁月'}:TAB_LABELS
  const pageList=pages.length?pages:[{key:'assembly',label:labels.assembly,note:'',rows:[]}]
  const active=pageList.find(p=>p.key===tab)||pageList[0]
  tab=active.key
  pageData=pageList
  const rows=Array.isArray(active.rows)?active.rows:[]
  const live=active.key==='people'?rows.map((row,i)=>liveFor(factionIdOfRow(row,i,'people'))):null
  liveData=live
  const labelFor=p=>p.key==='people'?'诸神':(p.label||labels[p.key]||p.key)
  const tsig=JSON.stringify(pageList.map(p=>[p.key,labelFor(p)]))
  if(force||tsig!==tabSignature){
   tabSignature=tsig
   const frag=document.createDocumentFragment()
   for(const p of pageList){
    const b=el('button','soc-tab',labelFor(p))
    b.type='button'
    b.dataset.tab=p.key
    b.setAttribute('role','tab')
    frag.append(b)
   }
   tabsEl.replaceChildren(frag)
  }
  tabsEl.querySelectorAll('button[data-tab]').forEach(b=>{
   const on=b.dataset.tab===active.key
   b.setAttribute('aria-selected',String(on))
   b.classList.toggle('active',on)
  })
  const noteText=active.note?String(active.note):''
  if(noteEl.textContent!==noteText)noteEl.textContent=noteText
  noteEl.hidden=!noteText
  if(rowsEl.dataset.page!==active.key)rowsEl.dataset.page=active.key
  let sig=''
  try{sig=JSON.stringify([active.key,noteText,rows,live])}catch{sig=String(performance.now())}
  if(!force&&sig===signature)return
  if(active.key==='family'&&familyPointer&&!force){familyRedraw=true;return}
  rowData=rows
  if(familyRedrawTimer){clearTimeout(familyRedrawTimer);familyRedrawTimer=0}
  familyRedraw=false
  signature=sig
  const frag=document.createDocumentFragment()
  if(active.key==='people'){
   rows.forEach((row,i)=>frag.append(buildDeity(row,i,live[i])))
  }else{
   rows.forEach((row,i)=>frag.append(buildRow(row,i,active.key)))
  }
  if(!rows.length)frag.append(el('div','soc-empty',w.empty))
  rowsEl.replaceChildren(frag)
 }

 function updateIdentity(pid){
  const fac=metaFor(pid)
  const era=ERAS[clamp(t.level,0,5)]||''
  const w=words()
  if(lastPlayer!==pid||lastEpoch!==t.level){
   lastPlayer=pid;lastEpoch=t.level
   crest.innerHTML=totem(pid)
   hCrest.innerHTML=totem(pid)
  }
  pane.style.setProperty('--fc',fac.color)
  hearth.style.setProperty('--fc',fac.color)
  if(crest.dataset.faction!==String(pid)){crest.dataset.faction=String(pid);crest.innerHTML=totem(pid)}
  if(hearth.dataset.faction!==String(pid)){hearth.dataset.faction=String(pid);hCrest.innerHTML=totem(pid)}
  const houseWord=w.early?(w.unbonded?'游群':'火塘'):'本族'
  const houseText=houseWord+' · '+era
  if(houseEl.textContent!==houseText)houseEl.textContent=houseText
  if(nameEl.textContent!==fac.name)nameEl.textContent=fac.name
  const godText=fac.god+'·玩家'
  if(godEl.textContent!==godText)godEl.textContent=godText
  const traitText=fac.totem+'·'+fac.trait
  if(traitEl.textContent!==traitText)traitEl.textContent=traitText
  const hearthTitle='打开'+w.assembly+'（C） · '+fac.name+' · '+fac.god
  if(hearth.title!==hearthTitle)hearth.title=hearthTitle
  if(hName.textContent!==fac.name)hName.textContent=fac.name
  const hGodText=fac.god+'·玩家'
  if(hGod.textContent!==hGodText)hGod.textContent=hGodText
  const ht=fac.totem+'·'+fac.trait
  if(hTrait.textContent!==ht)hTrait.textContent=ht
  setHouseLabel(fac.name,fac.name+' · '+fac.god+' · 玩家')
  if(trad){
   const tradText=w.assembly+' · C'
   if(trad.textContent!==tradText)trad.textContent=tradText
  }
 }

 function refresh(){
  const pid=Number.isInteger(s.player)?s.player:0
  const w=words()
  const primitive=t.level===0&&w.dawn<3
  body.dataset.epoch=String(t.level)
  body.dataset.dawn=String(w.dawn)
  applyJobArt(primitive)
  applyLabels(w)
  updateIdentity(pid)
  const trust=Math.round(num(s.trust))
  const houses=Math.max(0,floorNum(s.housing))
  const bedUsed=floorNum(t.count)+Math.max(0,floorNum(reservedBeds(t)))
  const beds=houses===0?'露宿':bedUsed+'/'+houses
  if(hTrust.textContent!==String(trust))hTrust.textContent=String(trust)
  if(hBeds.textContent!==beds)hBeds.textContent=beds
  const issueLabel=hIssue.previousElementSibling
  const caption=w.unbonded?'火种':'待议'
  if(issueLabel&&issueLabel.textContent!==caption)issueLabel.textContent=caption
  let issueText='已决'
  if(w.unbonded){
   issueText=w.dawn===0?'未燃':'已燃'
  }else if(s.issue){
   const leftDays=Math.max(0,Math.ceil(num(s.issue.until)-num(t.day)))
   issueText=leftDays+'天'
  }
  if(hIssue.textContent!==issueText)hIssue.textContent=issueText
  const names=Array.isArray(t.jobNames)?t.jobNames:[]
  for(let j=0;j<4;j++){
   const name=names[j]!=null?String(names[j]):''
   const btn=document.getElementById('job'+j)
   if(!btn)continue
   const small=btn.querySelector('small')
   if(small&&name&&small.textContent!==name)small.textContent=name
   const tip='选中后指引居民'+name+' 3 天，未选时定位'
   if(name&&btn.title!==tip)btn.title=tip
  }
  if(openState){
   if(view&&view.xr&&view.xr.active){close();return}
   draw(false)
  }
 }

 function show(which){
  if(view&&view.xr&&view.xr.active)return
  if(altar&&altar.open)altar.close()
  const forge=$('#edictPanel')
  if(forge&&!forge.hidden)$('#edictClose')?.click()
  if(body.classList.contains('observe'))$('#observe')?.click()
  if(which&&(pageData.some(p=>p.key===which)||which==='assembly'||which==='people'||which==='rule'||which==='era'||which==='field'||which==='family'))tab=which
  openState=true
  pane.hidden=false
  veil.hidden=false
  body.classList.add('society-open')
  scrollEl.scrollTop=0
  signature=''
  draw(true)
 }

 function close(){
  if(!openState)return
  openState=false
  pane.hidden=true
  veil.hidden=true
  body.classList.remove('society-open')
 }

 function toggle(){if(openState)close();else show()}

 pane.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.id==='socClose'){close();return}
  if(b.dataset.tab){
   if(tab===b.dataset.tab)return
   tab=b.dataset.tab
   scrollEl.scrollTop=0
   signature=''
   draw(true)
   return
  }
  if(b.hasAttribute('data-op')){
   if(b.disabled)return
   const row=rowData[Number(b.dataset.row)]
   if(!row||!row.cmd||row.reason)return
   const act=row.cmd.op==='family'?String(row.cmd.act||''):''
   const onFamily=tab==='family'
   const switchPerson=onFamily&&(act==='adult'||act==='child'||act==='nextChild'||act==='nextAdult'||act==='home'||act.startsWith('lineage'))
   if(switchPerson)scrollEl.scrollTop=0
   govern(row.cmd)
   if(switchPerson)scrollEl.scrollTop=0
   refresh()
  }
 })
 rowsEl.addEventListener('pointerdown',()=>{if(tab==='family')familyPointer=true})
 const releaseFamilyPointer=()=>{
  if(!familyPointer)return
  familyPointer=false
  if(familyRedrawTimer)clearTimeout(familyRedrawTimer)
  familyRedrawTimer=setTimeout(()=>{
   familyRedrawTimer=0
   if(!familyRedraw||!openState)return
   familyRedraw=false
   draw(false)
  },150)
 }
 window.addEventListener('pointerup',releaseFamilyPointer)
 window.addEventListener('pointercancel',releaseFamilyPointer)
 window.addEventListener('blur',releaseFamilyPointer)
 veil.addEventListener('click',close)
 for(const selector of ['#sanctumOpen','#edictOpen','#demo','#xrLaunch','#observe']){
  $(selector)?.addEventListener('click',close,true)
 }
 window.addEventListener('resize',()=>{signature=''})

 updateIdentity(Number.isInteger(s.player)?s.player:0)
 refresh()
 return {toggle,refresh,close,show,get open(){return openState}}
}
