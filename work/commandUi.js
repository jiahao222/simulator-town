// 《潮生纪》营造与神谕界面：右侧非模态暗金深松绿面板、自由造物立面图与经典柱梁蓝图。
// 只负责界面呈现与用户交互；指令解析、工程创建、语音与导入由 commandCenter 负责。
import {drawingFor,partsFor} from './joinery.js'
import {mountLab} from './workbench.js'
import {freeCost,freeLayout,freeParts} from './freeform.js'

const SVG_NS='http://www.w3.org/2000/svg'

const BUILDING_LABEL={temple:'神殿',granary:'粮仓',watchtower:'瞭望塔'}
const SITE_LABEL={auto:'自动选址',east:'东岸',west:'西岸',south:'南岸'}
const ROOF_LABEL={gable:'人字坡',hip:'四坡顶',spire:'尖塔顶'}
const MATERIAL_LABEL={wood:'木构',stone:'石基'}
const FREE_MATERIAL_LABEL={stone:'石',timber:'木',tile:'瓦',bronze:'铜'}
const FREE_MATERIAL_ORDER=['timber','stone','tile','bronze']
const ACCENT_LABEL={jade:'松绿玉',cinnabar:'朱砂',bronze:'古铜',slate:'青石'}
const ELEMENT_LABEL={water:'水',fire:'火',earth:'土',wind:'风',wood:'木'}
const TIMBER_LABEL={cedar:'雪杉',oak:'青橡',pine:'赤松'}
const TILE_LABEL={celadon:'海绿釉瓦',ink:'灰黑板岩',clay:'赤陶瓦'}
const TIMBER_COLOR={cedar:'#d6a06a',oak:'#bb8b55',pine:'#e2c27d'}
const TILE_COLOR={celadon:'#8acbba',ink:'#95a8c1',clay:'#cd8b68'}
const PHASE_LABEL={gather:'备料',foundation:'筑基',frame:'立架',roof:'封顶',complete:'完工'}
const STATUS_LABEL={waiting:'待运',carrying:'搬运',stocked:'堆料',placing:'安装',installed:'已装'}
const STATUS_KEYS=['waiting','carrying','stocked','placing','installed']
const SIZE_KEYS=['auto','small','medium','large','wonder']
const SIZE_LABEL={auto:'自定/模型',small:'小',medium:'中',large:'大',wonder:'奇观'}
const SIZE_FULL={auto:'自定',small:'小型',medium:'中型',large:'大型',wonder:'奇观'}
const SIZE_TITLE={auto:'自定（或由模型决定）',small:'小型',medium:'中型',large:'大型',wonder:'奇观'}
const PLAN_MATERIALS=[['timber','木'],['stone','石'],['tile','瓦'],['bronze','铜']]
const PLAN_LABOR=[['fetch','取料'],['haul','搬运'],['stock','堆料'],['carry','抬运'],['install','安装']]
const FREE_PALETTE=['#c9a45c','#7fb7a0','#c97b63','#8fa6c4','#b58bc0','#d6c08a','#6fa3b8','#b77158']
const BP_IDS=new WeakMap()
let bpSeq=0

const cleanText=v=>typeof v==='string'?v:''
const numText=(v,digits=0)=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(digits):''
const compactNum=v=>{
  if(typeof v!=='number'||!Number.isFinite(v))return '0'
  const r=Math.round(v*10)/10
  return Number.isInteger(r)?String(r):r.toFixed(1)
}
const validColor=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v)?v:null
function bpId(bp){
  if(!bp||typeof bp!=='object')return 'none'
  let id=BP_IDS.get(bp)
  if(!id){id=++bpSeq;BP_IDS.set(bp,id)}
  return String(id)
}

function el(tag,props,children){
  const node=document.createElement(tag)
  if(props){
    for(const k in props){
      const v=props[k]
      if(v===undefined||v===null||v===false)continue
      if(k==='className')node.className=v
      else if(k==='for')node.htmlFor=String(v)
      else if(k==='text')node.textContent=String(v)
      else if(k==='html'){/* 禁止外部输入作为 HTML */}
      else if(k==='on'&&v&&typeof v==='object'){
        for(const ev in v)if(typeof v[ev]==='function')node.addEventListener(ev,v[ev])
      }else if(k==='attrs'&&v&&typeof v==='object'){
        for(const a in v)if(v[a]!==undefined&&v[a]!==null&&v[a]!==false)node.setAttribute(a,String(v[a]))
      }else if(k==='dataset'&&v&&typeof v==='object'){
        for(const a in v)node.dataset[a]=String(v[a])
      }else node[k]=v
    }
  }
  if(children!==undefined&&children!==null){
    for(const c of Array.isArray(children)?children:[children]){
      if(c===undefined||c===null||c===false)continue
      node.append(c instanceof Node?c:document.createTextNode(String(c)))
    }
  }
  return node
}

function s(tag,attrs,text){
  const node=document.createElementNS(SVG_NS,tag)
  if(attrs){
    for(const k in attrs){
      const v=attrs[k]
      if(v===undefined||v===null||v===false)continue
      node.setAttribute(k,String(v))
    }
  }
  if(text!==undefined&&text!==null)node.textContent=String(text)
  return node
}

function rewardOf(building){
  if(building==='temple')return '日入神力 +0.35'
  if(building==='granary')return '粮产 +12%'
  if(building==='watchtower')return '受袭损失 -10%'
  return '—'
}

function statusKey(status){
  return STATUS_KEYS.includes(status)?status:'waiting'
}

function normalizeSize(value){
  return SIZE_KEYS.includes(value)?value:'auto'
}
function scaleText(v){
  if(typeof v!=='number'||!Number.isFinite(v)||v<=0)return ''
  const r=Math.round(v*100)/100
  return '×'+(Number.isInteger(r)?String(r):r.toFixed(2).replace(/0$/,''))
}
function planRewardOf(plan){
  if(!plan||typeof plan!=='object')return ''
  if(Array.isArray(plan.reward)){
    return plan.reward.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim()).join(' · ')
  }
  return cleanText(plan.reward).trim()
}

function defaultMode(){
  try{
    const loc=window.location
    if(!loc||loc.protocol==='file:')return 'local'
    if(loc.protocol==='http:'||loc.protocol==='https:'){
      const h=loc.hostname
      if(h==='localhost'||h==='127.0.0.1'||h==='::1'||h==='[::1]')return 'pi'
    }
    return 'local'
  }catch{return 'local'}
}

function drawingColorMap(d){
  const timber=cleanText(d&&d.timber)
  const tile=cleanText(d&&d.tile)
  return {
    timber:TIMBER_COLOR[timber]||TIMBER_COLOR.cedar,
    tile:TILE_COLOR[tile]||TILE_COLOR.celadon
  }
}

function readBox(p){
  if(!p||typeof p!=='object')return null
  if(Array.isArray(p.from)&&Array.isArray(p.to)&&p.from.length>=3&&p.to.length>=3){
    const a=p.from.map(Number),b=p.to.map(Number)
    if(a.every(Number.isFinite)&&b.every(Number.isFinite))return {from:a.slice(0,3),to:b.slice(0,3)}
  }
  if(Array.isArray(p.min)&&Array.isArray(p.max)&&p.min.length>=3&&p.max.length>=3){
    const a=p.min.map(Number),b=p.max.map(Number)
    if(a.every(Number.isFinite)&&b.every(Number.isFinite))return {from:a.slice(0,3),to:b.slice(0,3)}
  }
  if(Array.isArray(p.bbox)&&p.bbox.length===6&&p.bbox.every(v=>Number.isFinite(Number(v)))){
    return {from:p.bbox.slice(0,3).map(Number),to:p.bbox.slice(3,6).map(Number)}
  }
  if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)){
    return {from:[p.x,p.y,p.z],to:[p.x,p.y,p.z]}
  }
  return null
}

function buildFreeInfo(bp){
  let layout=null, rawParts=[]
  try{layout=freeLayout(bp)}catch{}
  try{rawParts=freeParts(bp)}catch{}
  const scale=layout&&Number.isFinite(layout.scale)&&layout.scale>0?layout.scale:1
  const offset=layout&&Array.isArray(layout.offset)?layout.offset.map(Number):[0,0,0]
  if(!offset.every(Number.isFinite))offset[0]=offset[1]=offset[2]=0
  const source=(layout&&Array.isArray(layout.parts)&&layout.parts.length)?layout.parts:rawParts
  const boxes=source.map(readBox)
  // 原始建模坐标仍以数字单位表示（高约80..200）；已缩放坐标高约0.2。
  // 自动判定是否还需要乘 scale 再加 offset，兼容两套字段约定。
  let maxY=-Infinity,minY=Infinity,maxX=-Infinity,minX=Infinity,maxZ=-Infinity,minZ=Infinity
  for(const b of boxes){
    if(!b)continue
    for(let k=0;k<3;k++){
      const lo=Math.min(b.from[k],b.to[k]),hi=Math.max(b.from[k],b.to[k])
      if(k===0){if(lo<minX)minX=lo;if(hi>maxX)maxX=hi}
      else if(k===1){if(lo<minY)minY=lo;if(hi>maxY)maxY=hi}
      else{if(lo<minZ)minZ=lo;if(hi>maxZ)maxZ=hi}
    }
  }
  const needTransform=Number.isFinite(minY)?((maxY-minY)>0.5||(maxX-minX)>0.5||(maxZ-minZ)>0.5):true
  const tx=v=>v*(needTransform?scale:1)+(needTransform?offset[0]:0)
  const ty=v=>v*(needTransform?scale:1)+(needTransform?offset[1]:0)
  const tz=v=>v*(needTransform?scale:1)+(needTransform?offset[2]:0)
  const forms=Array.isArray(bp.forms)?bp.forms:[]
  const parts=[]
  for(let i=0;i<source.length;i++){
    const p=source[i]||{}
    const box=boxes[i]
    let from,to
    if(box){
      const ax=tx(box.from[0]),ay=ty(box.from[1]),az=tz(box.from[2])
      const bx=tx(box.to[0]),by=ty(box.to[1]),bz=tz(box.to[2])
      from=[Math.min(ax,bx),Math.min(ay,by),Math.min(az,bz)]
      to=[Math.max(ax,bx),Math.max(ay,by),Math.max(az,bz)]
    }else{
      const x=tx(Number(p.x)||0),y=ty(Number(p.y)||0),z=tz(Number(p.z)||0)
      from=[x,y,z];to=[x,y,z]
    }
    const fi=Number.isInteger(p.formIndex)?p.formIndex:i
    const row=Array.isArray(forms[fi])?forms[fi]:null
    const color=validColor(p.color)||validColor(row&&row[2])||FREE_PALETTE[i%FREE_PALETTE.length]
    const material=cleanText(p.material)||(row&&typeof row[1]==='string'?row[1]:'')
    parts.push({
      id:cleanText(p.id)||('G'+(i+1)),
      material,color,from,to,
      x:(from[0]+to[0])/2,y:(from[1]+to[1])/2,z:(from[2]+to[2])/2,
      formIndex:fi
    })
  }
  return {parts,height:layout&&Number.isFinite(layout.height)?layout.height:0}
}

export function createCommandUi(options={}){
  if(typeof document==='undefined'||!document.body)return null
  const call=(name,...args)=>{
    const fn=options&&options[name]
    return typeof fn==='function'?fn(...args):undefined
  }

  // 清理旧实例，避免重复挂载。
  const stale=document.getElementById('edictPanel')
  if(stale&&stale.parentNode)stale.parentNode.removeChild(stale)
  const staleBtn=document.getElementById('edictOpen')
  if(staleBtn&&staleBtn.parentNode)staleBtn.parentNode.removeChild(staleBtn)

  let panelOpen=false
  let holding=false
  let pending=false
  let pendingKind=null
  let previewRef=null
  let currentBp=null
  let displayRef=null
  let displayBp=null
  let displaySource=''
  let displaySignature=''
  let labMounted=false

  // ── 入口按钮：左下角，避让中央操作坞、右下导航与日志 ──
  const openBtn=el('button',{
    id:'edictOpen',type:'button',className:'glass forge-entry',
    attrs:{title:'打开营造与神谕面板（G）','aria-controls':'edictPanel','aria-expanded':'false'}
  },[
    el('span',{className:'forge-entry-mark',attrs:{'aria-hidden':'true'},text:'✦'}),
    el('span',{className:'forge-entry-text'},[
      el('b',{text:'营造 · 神谕'}),
      el('small',{text:'G 开合'})
    ])
  ])

  // ── 面板骨架：全部使用 div/span/button，避开全局 header/nav/svg 样式 ──
  const legacyBtn=el('button',{
    id:'edictLegacy',type:'button',className:'forge-mini',
    attrs:{title:'切换到原版文明面板（再次点击营造入口可返回）','aria-pressed':'false'},text:'文明面板'
  })
  const closeBtn=el('button',{
    id:'edictClose',type:'button',className:'forge-close',
    attrs:{title:'收起营造面板','aria-label':'收起营造面板'},text:'×'
  })

  const tabBuild=el('button',{
    id:'edictTabBuildBtn',type:'button',className:'forge-tab active',
    attrs:{role:'tab','aria-selected':'true'},text:'营造蓝图'
  })
  const tabLab=el('button',{
    id:'edictTabLabBtn',type:'button',className:'forge-tab',
    attrs:{role:'tab','aria-selected':'false'},text:'材质试验'
  })

  const textInput=el('textarea',{
    id:'edictText',className:'forge-input',rows:2,maxLength:1800,
    attrs:{placeholder:'编一个桦皮篮，或建一座有蓝色尖顶的石堡…','aria-label':'神谕输入'}
  })
  const modeSelect=el('select',{id:'edictMode',className:'forge-select','aria-label':'模型来源'},[
    el('option',{value:'pi',text:'Pi · DeepSeek'}),
    el('option',{value:'chat',text:'Chat 接口模型'}),
    el('option',{value:'local',text:'离线模板'})
  ])
  modeSelect.value=defaultMode()

  const exampleBtn=el('button',{
    id:'edictExample',type:'button',className:'forge-example',
    attrs:{title:'载入 DeepSeek 霜湾圣堂样图'},text:'霜湾圣堂'
  })
  const towerBtn=el('button',{
    id:'edictTower',type:'button',className:'forge-example',
    attrs:{title:'载入 DeepSeek 霜岩堡样图'},text:'霜岩堡'
  })
  const giantBtn=el('button',{
    id:'edictGiant',type:'button',className:'forge-example',
    attrs:{title:'载入 DeepSeek 巨像样图'},text:'巨型石像'
  })
  const hutBtn=el('button',{
    id:'edictHut',type:'button',className:'forge-example',
    attrs:{title:'载入 DeepSeek 草屋样图'},text:'草屋'
  })
  const sizeButtons={}
  const sizeGroup=el('div',{className:'forge-sizes',attrs:{role:'group','aria-label':'营造规模档位'}})
  for(const key of SIZE_KEYS){
    const btn=el('button',{
      id:'edictSize'+key.charAt(0).toUpperCase()+key.slice(1),type:'button',className:'forge-size',
      attrs:{'data-size':key,title:SIZE_TITLE[key],'aria-pressed':'false'},text:SIZE_LABEL[key]
    })
    btn.addEventListener('click',()=>{call('onSize',key)})
    sizeButtons[key]=btn
    sizeGroup.append(btn)
  }
  const importInput=el('input',{
    id:'edictImport',type:'file',className:'forge-file',
    attrs:{accept:'.json,application/json','aria-label':'导入蓝图 JSON'}
  })
  const importBtn=el('button',{
    id:'edictImportBtn',type:'button',className:'forge-io-btn',
    attrs:{title:'选择 .json 蓝图文件导入（≤96KB）'},text:'导入蓝图'
  })
  const exportBtn=el('button',{
    id:'edictExport',type:'button',className:'forge-io-btn',disabled:true,
    attrs:{title:'下载当前预览或施工工程的 bp JSON'},text:'导出 JSON'
  })
  const trackBtn=el('button',{id:'edictTrack',type:'button',className:'forge-io-btn',text:'跟随运料',hidden:true,attrs:{title:'跟随一名实际参与搬运的工人，再点返回工地'}})
  trackBtn.addEventListener('click',()=>call('track'))
  const sendBtn=el('button',{id:'edictSend',type:'button',className:'forge-send',text:'发送神谕'})
  const micBtn=el('button',{
    id:'edictMic',type:'button',className:'forge-mic',
    attrs:{title:'按住说话（V）','aria-pressed':'false'},text:'按住说话'
  })
  const focusBtn=el('button',{
    id:'edictFocus',type:'button',className:'forge-focus',
    attrs:{title:'把镜头对准预览工地'},text:'回到工地'
  })
  const msgEl=el('div',{id:'edictMsg',className:'forge-msg',attrs:{role:'status','aria-live':'polite'}})

  const commandSection=el('div',{className:'forge-command'},[
    el('div',{className:'forge-label-row'},[
      el('span',{className:'forge-label',text:'神谕指令'}),
      el('span',{className:'forge-mode-wrap'},[
        el('span',{className:'forge-mode-label',text:'模型'}),
        modeSelect
      ])
    ]),
    textInput,
    el('div',{className:'forge-examples'},[exampleBtn,towerBtn,giantBtn,hutBtn]),
    el('div',{className:'forge-size-row'},[
      el('span',{className:'forge-size-label',text:'规模'}),
      sizeGroup
    ]),
    el('div',{className:'forge-io'},[importInput,importBtn,exportBtn,trackBtn]),
    el('div',{className:'forge-actions'},[sendBtn,micBtn,focusBtn]),
    el('div',{className:'forge-note',text:'编篮等林野任务由营地直接执行。其他在线请求会向模型发送指令文字和村庄摘要。'}),
    msgEl
  ])

  const previewTitle=el('b',{id:'edictPreviewTitle',className:'forge-preview-title',text:'尚无营造预览'})
  const previewSub=el('small',{id:'edictPreviewSub',className:'forge-preview-sub',text:'发送神谕或载入样图开始设计'})
  const badge=el('span',{id:'edictBadge',className:'forge-badge',hidden:true})

  const emptyEl=el('div',{id:'edictEmpty',className:'forge-empty',text:'写下神谕并发送，或点选样图查看 DeepSeek 造物蓝图。'})
  const confirmNote=el('div',{id:'edictConfirmNote',className:'forge-confirm-note',hidden:true})
  const planEl=el('div',{id:'edictPlan',className:'forge-plan',hidden:true})
  const blueprintEl=el('div',{id:'edictBlueprint',className:'forge-blueprint',hidden:true})
  const metaEl=el('div',{id:'edictMeta',className:'forge-meta',hidden:true})

  const progressBarFill=el('i',{className:'forge-bar-fill'})
  const progressText=el('span',{id:'edictProgressText',className:'forge-progress-text'})
  const progressPhase=el('span',{id:'edictPhase',className:'forge-phase'})
  const progressEl=el('div',{id:'edictProgress',className:'forge-progress',hidden:true},[
    el('div',{className:'forge-progress-head'},[progressText,progressPhase]),
    el('div',{className:'forge-bar'},[progressBarFill])
  ])

  const rewardLabel=el('span',{className:'forge-reward-label',text:'完工效果'})
  const rewardText=el('b',{id:'edictRewardText',className:'forge-reward-text'})
  const rewardState=el('small',{id:'edictRewardState',className:'forge-reward-state'})
  const rewardEl=el('div',{id:'edictReward',className:'forge-reward',hidden:true},[
    rewardLabel,rewardText,rewardState
  ])

  const confirmBtn=el('button',{id:'edictConfirm',type:'button',className:'forge-confirm-btn',text:'确认营造'})
  const cancelBtn=el('button',{id:'edictCancel',type:'button',className:'forge-cancel-btn',text:'取消'})
  // 确认栏固定在滚动区之外，任何时候都可见。
  const confirmRow=el('div',{id:'edictConfirmRow',className:'forge-confirm-row',hidden:true},[confirmBtn,cancelBtn])

  const previewBody=el('div',{id:'edictPreviewBody',className:'forge-preview-body'},[
    emptyEl,confirmNote,planEl,rewardEl,progressEl,blueprintEl,metaEl
  ])
  const previewSection=el('div',{className:'forge-preview'},[
    el('div',{className:'forge-preview-head'},[
      el('div',{className:'forge-preview-titles'},[previewTitle,previewSub]),
      badge
    ]),
    previewBody
  ])

  const buildTab=el('div',{id:'edictTabBuild',className:'forge-body forge-build-tab'},[commandSection,previewSection])
  const labMount=el('div',{id:'edictLabMount',className:'forge-lab'})
  const labTab=el('div',{id:'edictTabLab',className:'forge-body forge-lab-tab',hidden:true},[labMount])
  const scrollEl=el('div',{id:'edictScroll',className:'forge-scroll'},[buildTab,labTab])

  const panel=el('div',{
    id:'edictPanel',className:'glass forge-panel',
    attrs:{role:'region','aria-label':'营造与神谕面板'}
  },[
    el('div',{className:'forge-head'},[
      el('div',{className:'forge-title-wrap'},[
        el('span',{className:'forge-emblem',attrs:{'aria-hidden':'true'},text:'◈'}),
        el('div',{className:'forge-title-box'},[
          el('div',{className:'forge-title',text:'营造 · 神谕'}),
          el('div',{className:'forge-subtitle',text:'自由造物 · 蓝图与施工'})
        ])
      ]),
      el('div',{className:'forge-head-actions'},[legacyBtn,closeBtn])
    ]),
    el('div',{className:'forge-tabs',attrs:{role:'tablist'}},[tabBuild,tabLab]),
    scrollEl,
    el('div',{className:'forge-foot'},[
      el('span',{text:'G 开合'}),el('span',{text:'V 按住说话'}),el('span',{text:'确认后由村民营建'})
    ]),
    confirmRow
  ])
  panel.hidden=true

  document.body.append(openBtn,panel)
  let campMode
  function syncCamp(){
    const early=!!options.camp?.()
    if(early===campMode)return
    campMode=early
    panel.classList.toggle('forge-camp',early)
    const title=early?'猎营 · 神谕':'营造 · 神谕'
    panel.querySelector('.forge-title').textContent=title
    openBtn.querySelector('b').textContent=title
    panel.querySelector('.forge-subtitle').textContent=early?'赐福 · 造物 · 立约':'自由造物 · 蓝图与施工'
    panel.querySelector('.forge-label').textContent=early?'交给游猎者':'神谕指令'
    panel.querySelector('.forge-note').textContent=early?'按住 V 说「赐福石泉」「共用水器」或「组装采果梳」。可粘贴元指令。用「让族人立约…」「让工匠设计…」会把设想交给已启用的模型。':'林野任务直接执行。其他在线请求会向模型发送指令文字和村庄摘要。'
    textInput.placeholder=early?'赐福石泉，或编一个桦皮篮…':'编一个桦皮篮，或建一座有蓝色尖顶的石堡…'
    sendBtn.textContent=early?'分派任务':'发送神谕'
  }
  syncCamp()

  // ── 标签切换与材质试验台 ──
  let buildScrollTop=0
  function selectTab(which){
    const isLab=which==='lab'
    if(isLab)buildScrollTop=scrollEl.scrollTop
    tabBuild.classList.toggle('active',!isLab)
    tabLab.classList.toggle('active',isLab)
    tabBuild.setAttribute('aria-selected',String(!isLab))
    tabLab.setAttribute('aria-selected',String(isLab))
    buildTab.hidden=isLab
    labTab.hidden=!isLab
    if(isLab)ensureLab()
    else scrollEl.scrollTop=buildScrollTop
  }
  function ensureLab(){
    if(labMounted)return
    labMounted=true
    try{
      const r=mountLab(labMount)
      if(r?.getState&&options.design){
        const name=el('input',{id:'labItemName',type:'text',maxLength:12,attrs:{placeholder:'为新器物命名', 'aria-label':'器物名'}})
        const submit=el('button',{id:'labOrder',type:'button',className:'forge-send',text:'送工坊制器'})
        const hint=el('div',{className:'forge-lab-hint',text:'沿用所选材质与元素。确认后扣料，完成后按 R 查看器库。'})
        labMount.append(el('div',{className:'forge-lab-order'},[name,submit]),hint)
        submit.onclick=()=>{
          const {material,element}=r.getState()
          const title=name.value.trim()
          if(!/^[一-鿿A-Za-z0-9]{1,12}$/.test(title)){hint.textContent='请输入 1 至 12 个汉字、英文字母或数字。';name.focus();return}
          const status=options.design({op:'design',name:title,element,material})
          hint.textContent=status||'器物已送审。确认后可按 R 查看进度。'
        }
      }
      if(r&&typeof r.then==='function')r.catch(err=>showLabError(err))
    }catch(err){showLabError(err)}
  }
  function showLabError(err){
    const p=el('p',{className:'forge-lab-error',text:'材质试验台暂不可用：'+(err&&err.message?err.message:'未知错误')})
    labMount.replaceChildren(p)
  }
  tabBuild.addEventListener('click',()=>selectTab('build'))
  tabLab.addEventListener('click',()=>selectTab('lab'))

  // ── 开关与收起 ──
  function open(){
    panelOpen=true
    panel.hidden=false
    document.body.classList.add('forge-open')
    document.body.classList.remove('forge-legacy')
    legacyBtn.setAttribute('aria-pressed','false')
    legacyBtn.setAttribute('title','切换到原版文明面板（再次点击营造入口可返回）')
    openBtn.classList.add('active')
    openBtn.setAttribute('aria-expanded','true')
    openBtn.setAttribute('title','收起营造面板（G）')
  }
  function close(){
    if(holding)releaseHold()
    panelOpen=false
    panel.hidden=true
    document.body.classList.remove('forge-open')
    document.body.classList.remove('forge-legacy')
    legacyBtn.setAttribute('aria-pressed','false')
    openBtn.classList.remove('active')
    openBtn.setAttribute('aria-expanded','false')
    openBtn.setAttribute('title','打开营造与神谕面板（G）')
  }
  openBtn.addEventListener('click',()=>{
    if(document.body.classList.contains('forge-legacy')){open();return}
    if(panelOpen)close();else open()
  })
  closeBtn.addEventListener('click',close)
  legacyBtn.addEventListener('click',()=>{
    const on=!document.body.classList.contains('forge-legacy')
    document.body.classList.toggle('forge-legacy',on)
    legacyBtn.setAttribute('aria-pressed',String(on))
    if(on){
      panel.hidden=true
      legacyBtn.setAttribute('title','原版文明面板显示中；再次点击营造入口可返回')
    }else{
      panel.hidden=false
      legacyBtn.setAttribute('title','切换到原版文明面板（再次点击营造入口可返回）')
    }
  })
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!e.isComposing){
      e.stopPropagation()
      call('cancel')
      close()
    }
  })

  // ── 输入与按钮 ──
  function message(text){
    const msg=text===undefined||text===null?'':String(text)
    msgEl.textContent=msg
    msgEl.classList.toggle('warn',/失败|无效|不能|请先|错误|不足|未|无法|不支持/.test(msg))
  }
  function setText(text){
    textInput.value=text===undefined||text===null?'':String(text)
  }
  function doSend(){
    const raw=textInput.value
    const text=raw.trim()
    if(!text){
      message('请先写下神谕，或点击样图载入蓝图。')
      try{textInput.focus({preventScroll:true})}catch{}
      return
    }
    call('send',text,modeSelect.value)
  }
  sendBtn.addEventListener('click',doSend)
  textInput.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){
      e.preventDefault();doSend()
    }
  })

  function runExample(key){
    if(typeof options.example==='function'){options.example(key);return}
    if(typeof options.onExample==='function'){options.onExample(key);return}
    call('example',key)
  }
  exampleBtn.addEventListener('click',()=>runExample('temple'))
  towerBtn.addEventListener('click',()=>runExample('tower'))
  giantBtn.addEventListener('click',()=>runExample('giant'))
  hutBtn.addEventListener('click',()=>runExample('hut'))
  focusBtn.addEventListener('click',()=>call('focus'))
  modeSelect.addEventListener('change',()=>{
    panel.dataset.mode=modeSelect.value
  })
  panel.dataset.mode=modeSelect.value

  // ── 导入 / 导出 JSON ──
  importBtn.addEventListener('click',()=>{
    try{importInput.click()}catch{}
  })
  importInput.addEventListener('change',()=>{
    const file=importInput.files&&importInput.files[0]
    if(!file)return
    const reset=()=>{try{importInput.value=''}catch{}}
    if(file.size>96*1024){
      message('导入失败：JSON 文件不得超过 96KB。')
      reset();return
    }
    const applyText=txt=>{
      reset()
      let obj=null
      try{obj=JSON.parse(String(txt||''))}catch{message('导入失败：不是合法 JSON。');return}
      if(!obj||typeof obj!=='object'||Array.isArray(obj)){
        message('导入失败：蓝图须为 JSON 对象。');return
      }
      if(typeof options.importPlan!=='function'){
        message('当前版本不支持导入蓝图。');return
      }
      try{options.importPlan(obj)}catch{message('导入失败：无法应用该蓝图。')}
    }
    try{
      if(typeof file.text==='function'){
        file.text().then(applyText).catch(()=>{reset();message('导入失败：无法读取文件。')})
      }else{
        const reader=new FileReader()
        reader.onload=()=>applyText(reader.result)
        reader.onerror=()=>{reset();message('导入失败：无法读取文件。')}
        reader.readAsText(file)
      }
    }catch{reset();message('导入失败：无法读取文件。')}
  })
  exportBtn.addEventListener('click',()=>{
    if(!displayBp){message('当前没有可导出的蓝图。');return}
    try{
      const text=JSON.stringify(displayBp,null,2)
      const blob=new Blob([text],{type:'application/json;charset=utf-8'})
      const url=URL.createObjectURL(blob)
      const a=document.createElement('a')
      const nm=(cleanText(displayBp.name)||'blueprint').replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,40)||'blueprint'
      a.href=url
      a.download=nm+'.json'
      a.style.display='none'
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(()=>{try{URL.revokeObjectURL(url)}catch{}},1000)
      message('已导出蓝图 JSON。')
    }catch{message('导出失败。')}
  })

  // ── 按住说话：鼠标、触屏与键盘均可按住 ──
  function startHold(e){
    if(e&&typeof e.preventDefault==='function'&&e.cancelable)e.preventDefault()
    if(holding)return
    holding=true
    micBtn.classList.add('recording')
    micBtn.setAttribute('aria-pressed','true')
    micBtn.textContent='松开结束'
    panel.classList.add('forge-recording')
    if(e&&e.pointerId!==undefined){
      try{micBtn.setPointerCapture(e.pointerId)}catch{}
    }
    call('hold')
  }
  function releaseHold(){
    if(!holding)return
    holding=false
    micBtn.classList.remove('recording')
    micBtn.setAttribute('aria-pressed','false')
    micBtn.textContent='按住说话'
    panel.classList.remove('forge-recording')
    call('release')
  }
  micBtn.addEventListener('pointerdown',startHold)
  micBtn.addEventListener('pointerup',e=>{
    if(e&&e.pointerId!==undefined){try{micBtn.releasePointerCapture(e.pointerId)}catch{}}
    releaseHold()
  })
  micBtn.addEventListener('pointercancel',releaseHold)
  micBtn.addEventListener('lostpointercapture',()=>{if(holding)releaseHold()})
  micBtn.addEventListener('contextmenu',e=>e.preventDefault())
  micBtn.addEventListener('keydown',e=>{
    if((e.key===' '||e.key==='Enter')&&!e.repeat)startHold(e)
  })
  micBtn.addEventListener('keyup',e=>{
    if(e.key===' '||e.key==='Enter'){e.preventDefault();releaseHold()}
  })
  micBtn.addEventListener('blur',()=>{if(holding)releaseHold()})
  window.addEventListener('blur',()=>{if(holding)releaseHold()})

  // ── 预览、确认与取消 ──
  function hideResultBlocks(){
    emptyEl.hidden=true
    confirmNote.hidden=true
    planEl.hidden=true
    blueprintEl.hidden=true
    metaEl.hidden=true
    progressEl.hidden=true
    rewardEl.hidden=true
  }
  function syncConfirmRow(){
    confirmRow.hidden=!pending
    panel.classList.toggle('has-confirm',pending)
    if(pending){
      confirmBtn.textContent=pendingKind==='build'?'确认营造':'确认执行'
      cancelBtn.textContent='取消'
    }
  }
  function clearPending(){
    pending=false
    pendingKind=null
    previewRef=null
    currentBp=null
    syncConfirmRow()
  }
  confirmBtn.addEventListener('click',()=>{
    if(!pending)return
    const kind=pendingKind
    pending=false
    syncConfirmRow()
    pendingKind=null
    call('confirm',kind)
  })
  cancelBtn.addEventListener('click',()=>{
    if(!pending)return
    const kind=pendingKind
    pending=false
    syncConfirmRow()
    pendingKind=null
    call('cancel',kind)
  })

  function showPreview(bp,pr,source){
    const validBp=bp&&typeof bp==='object'?bp:null
    pending=true
    if(labTab.hidden===false)selectTab('build')
    if(validBp){
      pendingKind='build'
      currentBp=validBp
      previewRef=pr&&typeof pr==='object'?pr:null
      displayBp=validBp
      displayRef=pr&&typeof pr==='object'?pr:null
    }else{
      pendingKind='confirm'
      currentBp=null
      previewRef=null
      displayBp=null
      displayRef=null
    }
    displaySource=cleanText(source)
    displaySignature=''
    syncConfirmRow()
    renderConfirmOrPreview(true)
  }

  function update(projectOrNull){
    syncCamp()
    trackBtn.hidden=!projectOrNull||!projectOrNull.plan||projectOrNull.completed
    const tracking=options.tracked?.()
    const label=tracking?'返回工地':'跟随运料'
    if(trackBtn.textContent!==label)trackBtn.textContent=label
    if(tracking&&msgEl.textContent!==tracking)message(tracking)
    const project=projectOrNull&&typeof projectOrNull==='object'?projectOrNull:null
    if(pending&&pendingKind==='build'&&previewRef&&project===previewRef){
      displayRef=project
      displayBp=currentBp||project.bp||displayBp
      renderConfirmOrPreview(false)
      return
    }
    if(!pending&&displayRef===project&&confirmNote.hidden){
      if(project)renderConfirmOrPreview(false)
      return
    }
    clearPending()
    displayRef=project
    displayBp=project&&project.bp&&typeof project.bp==='object'?project.bp:null
    displaySource=''
    displaySignature=''
    renderConfirmOrPreview(true)
  }

  function renderConfirmOrPreview(force){
    const keepTop=scrollEl.scrollTop
    if(pending&&pendingKind==='confirm'){
      hideResultBlocks()
      previewTitle.textContent='确认指令'
      previewSub.textContent='请确认是否执行这条神谕'
      badge.hidden=false
      badge.textContent='待确认'
      badge.className='forge-badge pending'
      confirmNote.hidden=false
      confirmNote.textContent=displaySource||'确认执行这条指令？'
      displaySignature=''
      exportBtn.disabled=true
      scrollEl.scrollTop=keepTop
      return
    }
    if(!displayBp){
      hideResultBlocks()
      emptyEl.hidden=false
      previewTitle.textContent='尚无营造预览'
      previewSub.textContent='发送神谕或载入样图开始设计'
      badge.hidden=true
      displaySignature=''
      exportBtn.disabled=true
      scrollEl.scrollTop=keepTop
      return
    }
    renderBuilding(displayBp,displayRef,!!(pending&&pendingKind==='build'),displaySource,force)
    exportBtn.disabled=false
    scrollEl.scrollTop=keepTop
  }

  function makeSignature(bp,project,isPreview,isFree,drawing,parts){
    const p=project||{}
    let live=''
    if(Array.isArray(p.parts)){
      for(const part of p.parts){
        if(!part)continue
        live+=part.id+':'+part.status+':'+(Number.isFinite(part.lift)?Math.round(part.lift*10):0)+';'
      }
    }
    const bpKey=isFree
      ? ['free',bpId(bp),bp.name,bp.site,bp.element,Array.isArray(bp.forms)?bp.forms.length:0].join('|')
      : [
        bp.building,bp.name,bp.site,bp.bays,bp.depth,bp.levels,bp.steps,
        bp.roof,bp.material,bp.accent,bp.courtyard,bp.element,
        bp.drawing?JSON.stringify(bp.drawing):''
      ].join('|')
    let planSig=''
    try{
      const pl=p.plan&&typeof p.plan==='object'?p.plan:null
      if(pl)planSig=JSON.stringify([pl.size,pl.label,pl.scale,pl.loads,pl.materials,pl.seconds,pl.reward,pl.difficulty])
    }catch{planSig=''}
    const lg=p.logistics&&typeof p.logistics==='object'?p.logistics:{}
    const logSig=[p.trips??'',lg.fetch??'',lg.haul??'',lg.stock??'',lg.carry??'',lg.install??''].join(',')
    return [
      bpKey,isPreview?'P':'R',
      p.id??'',p.site??'',p.x??'',p.y??'',p.totalWood??'',
      p.delivered??'',p.inTransit??'',p.workers??'',p.progress??'',p.phase??'',p.completed?1:0,
      drawing?drawing.posts.length+'/'+drawing.beams.length:'0',
      parts?parts.length:0,live,planSig,logSig
    ].join('~')
  }

  function renderBuilding(bp,project,isPreview,source,force){
    const isFree=bp.building==='free'||(Array.isArray(bp.forms)&&!bp.building)
    let drawing=null,parts=[],freeInfo=null
    if(isFree){
      freeInfo=buildFreeInfo(bp)
      parts=freeInfo.parts
    }else{
      drawing=drawingFor(bp)
      parts=partsFor(bp)||[]
    }
    const sig=makeSignature(bp,project,isPreview,isFree,drawing,parts)
    if(!force&&sig===displaySignature)return
    displaySignature=sig

    const name=cleanText(bp.name)||(isFree?'未命名造物':'未命名建筑')
    const typeLabel=isFree?'自由造物':(BUILDING_LABEL[bp.building]||'建筑')
    const siteKey=cleanText(project&&project.site)||cleanText(bp.site)||'auto'
    const siteLabel=SITE_LABEL[siteKey]||siteKey
    const completed=!isPreview&&!!(project&&project.completed)
    const phaseKey=completed?'complete':cleanText(project&&project.phase)||'gather'
    const phaseLabel=isFree?({gather:'备料',foundation:'基座',frame:'主体',roof:'收尾',complete:'完工'}[phaseKey]||phaseKey):PHASE_LABEL[phaseKey]||phaseKey

    hideResultBlocks()
    previewTitle.textContent=name
    previewSub.textContent=[typeLabel,siteLabel,source].filter(Boolean).join(' · ')

    badge.hidden=false
    if(isPreview){badge.textContent='待确认';badge.className='forge-badge pending'}
    else if(completed){badge.textContent='完工';badge.className='forge-badge done'}
    else{badge.textContent='在建 · '+phaseLabel;badge.className='forge-badge active'}

    renderPlanInfo(project&&project.plan,project,isPreview,completed)

    if(isFree){
      if(parts.length){
        blueprintEl.hidden=false
        renderFreeBlueprint(bp,parts)
      }else{
        emptyEl.hidden=false
        emptyEl.textContent='自由造物蓝图暂时无法解析，稍后重试或重新导入。'
      }
      metaEl.hidden=false
      renderFreeMeta(bp,project,isPreview,parts,completed)
    }else{
      if(!drawing){
        emptyEl.hidden=false
        emptyEl.textContent='图纸无法解析，暂时只能显示基本信息。'
      }else{
        blueprintEl.hidden=false
        renderBlueprint(bp,drawing,parts,project,isPreview)
      }
      metaEl.hidden=false
      renderMeta(bp,project,isPreview,parts,drawing)
    }

    // 进度与供料
    const liveMap=new Map(),liveForm=new Map()
    if(project&&Array.isArray(project.parts)){
      for(const p of project.parts){
        if(!p)continue
        if(p.id)liveMap.set(p.id,p)
        if(Number.isInteger(p.formIndex))liveForm.set(p.formIndex,p)
      }
    }
    const total=parts.length
    let installed=0
    const counts={waiting:0,carrying:0,stocked:0,placing:0,installed:0}
    const allDone=!isPreview&&!!(project&&(project.completed||(typeof project.progress==='number'&&project.progress>=1)))
    for(const p of parts){
      let st='waiting'
      if(!isPreview){
        const live=liveMap.get(p.id)||(Number.isInteger(p.formIndex)?liveForm.get(p.formIndex):null)
        if(live&&live.status)st=statusKey(live.status)
        else if(allDone)st='installed'
      }
      if(!STATUS_KEYS.includes(st))st='waiting'
      counts[st]++
      if(st==='installed')installed++
    }
    let progress=0
    if(!isPreview){
      if(completed)progress=1
      else if(project&&typeof project.progress==='number'&&Number.isFinite(project.progress)){
        progress=Math.max(0,Math.min(1,project.progress))
      }else if(total>0){
        progress=installed/total
      }
    }
    const pct=Math.round(progress*100)
    progressEl.hidden=false
    progressBarFill.style.width=pct+'%'
    progressPhase.textContent=isPreview?'尚未动工':completed?'完工':phaseLabel

    if(isPreview){
      progressText.textContent='待确认 · 共 '+total+' 件 · 尚未动工'
    }else{
      const bits=['已装 '+installed+'/'+total+' 件']
      if(project?.plan)bits.push('到位 '+project.transfers+'/'+project.plan.loads+' 趟')
      else if(isFree)bits.push('搬运 '+counts.carrying+' 件')
      if(project&&Number.isFinite(project.workers)&&project.workers>0)bits.push(Math.floor(project.workers)+' 人')
      if(project&&Number.isFinite(project.totalWood)){
        const delivered=Number.isFinite(project.delivered)?Math.floor(project.delivered):0
        bits.push('木料 '+delivered+'/'+compactNum(project.totalWood))
      }
      if(project&&Number.isFinite(project.inTransit)&&project.inTransit>0.001)bits.push('途 '+Math.ceil(project.inTransit))
      progressText.textContent=bits.join(' · ')
    }

    rewardEl.hidden=false
    rewardLabel.textContent=completed?'已生效':'落成后'
    const planReward=planRewardOf(project&&project.plan)
    rewardText.textContent=planReward||(isFree?'日入神力 +0.2':rewardOf(bp.building))
    rewardState.textContent=project?.plan?'':isPreview?'尚未动工 · 确认后生效':completed?'已生效 · 持续加成':'完工后生效'
  }

  function renderPlanInfo(plan,project,isPreview,completed){
    planEl.replaceChildren()
    if(!plan||typeof plan!=='object'){planEl.hidden=true;return}
    planEl.hidden=false
    const p=project||{}
    const sizeKey=SIZE_KEYS.includes(plan.size)?plan.size:''
    const sizeName=cleanText(plan.label)||SIZE_FULL[sizeKey]||cleanText(plan.size)||'—'
    const scale=scaleText(plan.scale)
    const sizeValue=sizeName+(scale?' · '+scale:'')

    const seconds=typeof plan.seconds==='number'&&Number.isFinite(plan.seconds)&&plan.seconds>=0?plan.seconds:null
    let timeValue='—'
    if(seconds!==null){
      const secText=compactNum(Math.round(seconds*10)/10)
      const dayText=compactNum(Math.round((seconds/6)*10)/10)
      timeValue=secText+' 秒 ≈ '+dayText+' 日'
    }
    const difficulty=cleanText(plan.difficulty)||'—'
    const loads=typeof plan.loads==='number'&&Number.isFinite(plan.loads)&&plan.loads>=0?Math.round(plan.loads):null

    let deliveredValue
    if(isPreview){
      deliveredValue='尚未动工'
    }else if(completed){
      deliveredValue=loads!==null?('全部 '+loads+' 趟'):'全部运抵'
    }else if(typeof p.trips==='number'&&Number.isFinite(p.trips)&&p.trips>=0){
      deliveredValue='已运抵 '+Math.floor(p.trips)+(loads!==null?'/'+loads:'')+' 趟'
    }else{
      deliveredValue='—'
    }

    const grid=el('div',{className:'forge-plan-grid'},[
      el('div',{className:'forge-plan-cell'},[
        el('span',{className:'forge-plan-k',text:'尺寸 · 倍率'}),
        el('b',{className:'forge-plan-v',text:sizeValue})
      ]),
      el('div',{className:'forge-plan-cell'},[
        el('span',{className:'forge-plan-k',text:'工期估算'}),
        el('b',{className:'forge-plan-v',text:timeValue,attrs:{title:'每 6 秒折合 1 个游戏日'}})
      ]),
      el('div',{className:'forge-plan-cell'},[
        el('span',{className:'forge-plan-k',text:'难度'}),
        el('b',{className:'forge-plan-v',text:difficulty})
      ]),
      el('div',{className:'forge-plan-cell live'},[
        el('span',{className:'forge-plan-k',text:'运抵进度'}),
        el('b',{className:'forge-plan-v',text:deliveredValue})
      ])
    ])
    planEl.append(grid)

    const mats=plan.materials&&typeof plan.materials==='object'?plan.materials:null
    const matRow=el('div',{className:'forge-plan-row'},[
      el('span',{className:'forge-plan-k',text:'需备料'})
    ])
    const matWrap=el('div',{className:'forge-plan-chips'})
    let matCount=0
    if(mats){
      for(const [key,label] of PLAN_MATERIALS){
        const raw=mats[key]
        if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0)continue
        if(raw<=0)continue
        matCount++
        matWrap.append(el('span',{className:'forge-chip'},[
          el('i',{text:label}),
          el('b',{text:String(Math.round(raw))+' 趟'})
        ]))
      }
    }
    if(!matCount){
      matWrap.append(el('span',{className:'forge-plan-muted',text:loads!==null&&loads>0?('共 '+loads+' 趟'):'—'}))
    }else if(loads!==null&&loads>0){
      matWrap.append(el('span',{className:'forge-plan-muted',text:'共 '+loads+' 趟'}))
    }
    matRow.append(matWrap)
    planEl.append(matRow)

    const laborRow=el('div',{className:'forge-plan-row'},[
      el('span',{className:'forge-plan-k',text:'施工'})
    ])
    const laborWrap=el('div',{className:'forge-plan-chips'})
    if(isPreview){
      laborWrap.append(el('span',{className:'forge-plan-muted',text:'按 8 人估算 · 木料 '+compactNum(p.totalWood)+' · 运至堆场后转运到位'}))
    }else{
      const lg=p.logistics&&typeof p.logistics==='object'?p.logistics:null
      let laborCount=0
      if(lg){
        for(const [key,label] of PLAN_LABOR){
          const raw=lg[key]
          if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0)continue
          laborCount++
          const val=Math.round(raw)
          laborWrap.append(el('span',{className:'forge-chip'+(raw>0?' on':'')},[
            el('i',{text:label}),
            el('b',{text:String(val)+(key==='stock'?' 包':' 人')})
          ]))
        }
      }
      if(!laborCount){
        if(typeof p.workers==='number'&&Number.isFinite(p.workers)&&p.workers>0){
          laborWrap.append(el('span',{className:'forge-chip on'},[
            el('i',{text:'在场'}),el('b',{text:String(Math.floor(p.workers))+' 人'})
          ]))
        }else{
          laborWrap.append(el('span',{className:'forge-plan-muted',text:completed?'施工已结束':'—'}))
        }
      }
    }
    laborRow.append(laborWrap)
    planEl.append(laborRow)
  }

  function addMetaKV(label,value,className){
    const row=el('div',{className:'forge-kv'+(className?' '+className:'')},[
      el('span',{className:'forge-k',text:label}),
      el('span',{className:'forge-v',text:value})
    ])
    metaEl.append(row)
  }

  function renderFreeMeta(bp,project,isPreview,parts,completed){
    metaEl.replaceChildren()
    const total=parts.length
    const matSet=new Set()
    for(const p of parts)if(p.material&&FREE_MATERIAL_LABEL[p.material])matSet.add(p.material)
    const matList=FREE_MATERIAL_ORDER.filter(k=>matSet.has(k)).map(k=>FREE_MATERIAL_LABEL[k])
    if(!matList.length){
      for(const p of parts)if(p.material)matSet.add(p.material)
      for(const k of matSet)matList.push(FREE_MATERIAL_LABEL[k]||cleanText(k))
    }
    const materials=matList.length?matList.join('·'):'—'
    const elementLabel=ELEMENT_LABEL[bp.element]||cleanText(bp.element)||'—'

    const liveMap=new Map(),liveForm=new Map()
    if(project&&Array.isArray(project.parts)){
      for(const p of project.parts){
        if(!p)continue
        if(p.id)liveMap.set(p.id,p)
        if(Number.isInteger(p.formIndex))liveForm.set(p.formIndex,p)
      }
    }
    let installed=0,carrying=0
    const allDone=!isPreview&&!!(project&&(project.completed||(typeof project.progress==='number'&&project.progress>=1)))
    for(const part of parts){
      let st='waiting'
      if(!isPreview){
        const live=liveMap.get(part.id)||(Number.isInteger(part.formIndex)?liveForm.get(part.formIndex):null)
        if(live&&live.status)st=statusKey(live.status)
        else if(allDone)st='installed'
      }
      if(st==='installed')installed++
      if(st==='carrying')carrying++
    }

    let wood=0
    try{
      const cost=freeCost(bp)
      if(typeof cost==='number'&&Number.isFinite(cost))wood=cost
    }catch{wood=0}
    if(project&&Number.isFinite(project.totalWood))wood=project.totalWood
    let woodNote=''
    if(!isPreview&&project&&Number.isFinite(project.delivered)&&Number.isFinite(project.totalWood)){
      woodNote=' · 已到 '+Math.floor(project.delivered)+'/'+compactNum(project.totalWood)
    }

    addMetaKV('形制','自由造物 · '+elementLabel+'行','forge-kv-material')
    addMetaKV('材料',materials)
    addMetaKV('构件数',total+' 件')
    addMetaKV('已装',installed+'/'+total+' 件')
    addMetaKV('搬运',carrying+' 件')
    addMetaKV('木料',compactNum(wood)+woodNote)
  }

  function renderMeta(bp,project,isPreview,parts,drawing){
    metaEl.replaceChildren()
    const d=drawing||drawingFor(bp)||{}
    const siteKey=cleanText(project&&project.site)||cleanText(bp.site)||'auto'
    const siteLabel=SITE_LABEL[siteKey]||siteKey
    const x=project&&Number.isFinite(project.x)?numText(project.x,3):''
    const y=project&&Number.isFinite(project.y)?numText(project.y,3):''
    const where=siteLabel+(x&&y?' ('+x+', '+y+')':'')
    const scale=[bp.bays+'开间 × '+bp.depth+'进深',(bp.levels||1)+'层',(bp.steps||1)+'阶',bp.courtyard?'前庭':''].filter(Boolean).join(' · ')
    const roofLabel=ROOF_LABEL[bp.roof]||cleanText(bp.roof)
    const materialLabel=MATERIAL_LABEL[bp.material]||cleanText(bp.material)
    const timberLabel=TIMBER_LABEL[d.timber]||cleanText(d.timber)||'—'
    const tileLabel=TILE_LABEL[d.tile]||cleanText(d.tile)||'—'
    const accentLabel=ACCENT_LABEL[bp.accent]||cleanText(bp.accent)||'素色'
    const elementLabel=ELEMENT_LABEL[bp.element]||cleanText(bp.element)||'—'
    const postsN=drawing&&Array.isArray(drawing.posts)?drawing.posts.length:0
    const beamsN=drawing&&Array.isArray(drawing.beams)?drawing.beams.length:0
    let woodTotal=project&&Number.isFinite(project.totalWood)?compactNum(project.totalWood):'—'
    let woodNote=''
    if(!isPreview&&project&&Number.isFinite(project.delivered)&&Number.isFinite(project.totalWood)){
      woodNote=' · 已到 '+Math.floor(project.delivered)+'/'+compactNum(project.totalWood)
    }
    addMetaKV('选址',where)
    addMetaKV('规模',scale)
    addMetaKV('形制',roofLabel+' · '+materialLabel+' · '+timberLabel+'木 · '+tileLabel+' · '+accentLabel+' · '+elementLabel+'行','forge-kv-material')
    addMetaKV('柱梁','柱 '+postsN+' · 梁 '+beamsN+' · 共 '+(parts?parts.length:0)+' 件 · 木耗 '+woodTotal+woodNote)
  }

  // ── 自由造物：精确正视立面示意图（bbox 投影 x,y，逐组配色） ──
  function renderFreeBlueprint(bp,parts){
    blueprintEl.replaceChildren()
    const W=340,H=204
    const svg=s('svg',{
      viewBox:'0 0 '+W+' '+H,role:'img',
      'aria-label':(cleanText(bp.name)||'自由造物')+' 正视立面图',
      preserveAspectRatio:'xMidYMid meet'
    })
    blueprintEl.append(svg)

    svg.append(s('rect',{x:1,y:1,width:W-2,height:H-2,rx:6,class:'bp-sheet'}))

    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
    for(const p of parts){
      if(!p)continue
      if(p.from[0]<minX)minX=p.from[0]
      if(p.to[0]>maxX)maxX=p.to[0]
      if(p.from[1]<minY)minY=p.from[1]
      if(p.to[1]>maxY)maxY=p.to[1]
    }
    if(!Number.isFinite(minX)){minX=0;maxX=1;minY=0;maxY=1}
    const padL=16,padR=16,padT=22,padB=24
    const dx=Math.max(maxX-minX,0.0001)
    const dy=Math.max(maxY-minY,0.0001)
    const plotW=W-padL-padR
    const plotH=H-padT-padB
    const k=Math.min(plotW/dx,plotH/dy)
    const drawW=dx*k,drawH=dy*k
    const originX=padL+(plotW-drawW)/2
    const groundY=padT+drawH+(plotH-drawH)/2
    const sx=x=>originX+(x-minX)*k
    const sy=y=>groundY-(y-minY)*k

    // 背景网格
    const grid=s('g',{class:'bp-grid'})
    for(let i=0;i<=6;i++){
      const yy=padT+(plotH/6)*i
      grid.append(s('line',{x1:padL,y1:yy,x2:W-padR,y2:yy,class:i===6?'bp-grid-line strong':'bp-grid-line'}))
    }
    for(let i=0;i<=8;i++){
      const xx=padL+(plotW/8)*i
      grid.append(s('line',{x1:xx,y1:padT,x2:xx,y2:padT+plotH,class:i===0||i===8?'bp-grid-line strong':'bp-grid-line'}))
    }
    svg.append(grid)

    svg.append(s('text',{x:padL,y:14,class:'bp-title'},'自由造物 · 正视立面'))
    svg.append(s('text',{x:W-padR,y:14,'text-anchor':'end',class:'bp-label'},parts.length+' 组构件'))

    svg.append(s('line',{x1:padL-4,y1:groundY,x2:W-padR+4,y2:groundY,class:'bp-ground'}))
    svg.append(s('text',{x:padL-5,y:groundY-2,'text-anchor':'end',class:'bp-label'},'0'))
    svg.append(s('text',{x:W/2,y:H-7,'text-anchor':'middle',class:'bp-label'},'地面 · 正面朝 +Z'))

    // 由后向前（z 小先画，z 大靠近镜头后画）绘制每个构件的立面投影
    const ordered=parts.slice().sort((a,b)=>a.z-b.z)
    const layer=s('g',{class:'bp-elev'})
    for(let idx=0;idx<ordered.length;idx++){
      const p=ordered[idx]
      if(!p)continue
      const x1=sx(p.from[0]),x2=sx(p.to[0])
      const y1=sy(p.to[1]),y2=sy(p.from[1])
      const w=Math.max(1.4,x2-x1)
      const h=Math.max(1.4,y2-y1)
      const rect=s('rect',{
        x:x1,y:y1,width:w,height:h,rx:0.7,
        fill:p.color,'fill-opacity':(0.68+(idx%4)*0.07).toFixed(2),class:'bp-part'
      })
      rect.append(s('title',{},(cleanText(p.id)||'构件')+' · '+(FREE_MATERIAL_LABEL[p.material]||cleanText(p.material)||'—')))
      layer.append(rect)
    }
    svg.append(layer)
  }

  // ── 经典建筑：俯视柱梁蓝图（压缩版） ──
  function renderBlueprint(bp,drawing,parts,project,isPreview){
    blueprintEl.replaceChildren()
    const W=320,H=224
    const svg=s('svg',{
      viewBox:'0 0 '+W+' '+H,role:'img',
      'aria-label':(cleanText(bp.name)||'建筑')+' 俯视柱梁蓝图',
      preserveAspectRatio:'xMidYMid meet'
    })
    const colors=drawingColorMap(drawing)
    svg.style.setProperty('--bp-timber',colors.timber)
    svg.style.setProperty('--bp-tile',colors.tile)
    blueprintEl.append(svg)

    const left=38,top=14,size=162
    const px=u=>left+(u/100)*size
    const py=v=>top+(v/100)*size

    svg.append(s('rect',{x:1,y:1,width:W-2,height:H-2,rx:6,class:'bp-sheet'}))
    const grid=s('g',{class:'bp-grid'})
    for(let i=0;i<=20;i++){
      const p=i*5
      const strong=i%5===0
      grid.append(s('line',{x1:px(p),y1:top,x2:px(p),y2:top+size,class:strong?'bp-grid-line strong':'bp-grid-line'}))
      grid.append(s('line',{x1:left,y1:py(p),x2:left+size,y2:py(p),class:strong?'bp-grid-line strong':'bp-grid-line'}))
    }
    svg.append(grid)

    const axis=s('g',{class:'bp-axis'})
    for(const t of [0,20,40,60,80,100]){
      axis.append(s('text',{x:px(t),y:top+size+10,'text-anchor':'middle',class:'bp-label'},String(t)))
      axis.append(s('text',{x:left-5,y:py(t)+2.2,'text-anchor':'end',class:'bp-label'},String(t)))
    }
    axis.append(s('text',{x:left+size/2,y:H-7,'text-anchor':'middle',class:'bp-axis-title'},'u 西0 → 东100'))
    axis.append(s('text',{x:left+size/2,y:10,'text-anchor':'middle',class:'bp-axis-title'},'v 北0 → 南100'))
    axis.append(s('text',{x:left+size+8,y:top+8,class:'bp-compass'},'北'))
    svg.append(axis)

    const posts=drawing.posts
    const beams=drawing.beams
    const n=posts.length
    const m=beams.length
    const levels=Math.max(1,Number(bp.levels)||1)

    const live=new Map()
    if(project&&Array.isArray(project.parts)){
      for(const p of project.parts)if(p&&p.id)live.set(p.id,p)
    }
    const allDone=!isPreview&&!!(project&&(project.completed||(typeof project.progress==='number'&&project.progress>=1)))
    const statusOf=id=>{
      if(isPreview)return 'waiting'
      const p=live.get(id)
      if(p&&p.status)return statusKey(p.status)
      return allDone?'installed':'waiting'
    }

    let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity
    for(const [u,v] of posts){
      if(u<minU)minU=u;if(u>maxU)maxU=u
      if(v<minV)minV=v;if(v>maxV)maxV=v
    }
    if(Number.isFinite(minU)){
      const pad=4
      svg.append(s('rect',{
        x:px(Math.max(0,minU-pad)),y:py(Math.max(0,minV-pad)),
        width:px(Math.min(100,maxU+pad))-px(Math.max(0,minU-pad)),
        height:py(Math.min(100,maxV+pad))-py(Math.max(0,minV-pad)),
        class:'bp-bbox'
      }))
    }

    const roofStatuses=['T1','T2','T3','T4'].map(id=>statusOf(id))
    const roofDone=roofStatuses.every(st=>st==='installed')
    const roofGroup=s('g',{class:'bp-roof'+(roofDone?' full':'')})
    if(Number.isFinite(minU)){
      const pad=8
      const r0=Math.max(0,minU-pad),r1=Math.min(100,maxU+pad),r2=Math.max(0,minV-pad),r3=Math.min(100,maxV+pad)
      const x0=px(r0),x1=px(r1),y0=py(r2),y1=py(r3)
      roofGroup.append(s('rect',{x:x0,y:y0,width:x1-x0,height:y1-y0,class:'bp-roof-eave'}))
      const midX=(x0+x1)/2,midY=(y0+y1)/2
      const roof=(bp.roof==='hip')?'hip':(bp.roof==='spire'?'spire':'gable')
      if(roof==='gable'){
        if(r1-r0>=r3-r2){
          roofGroup.append(s('line',{x1:x0,y1:y0,x2:midX-7,y2:midY}))
          roofGroup.append(s('line',{x1:x0,y1:y1,x2:midX-7,y2:midY}))
          roofGroup.append(s('line',{x1:x1,y1:y0,x2:midX+7,y2:midY}))
          roofGroup.append(s('line',{x1:x1,y1:y1,x2:midX+7,y2:midY}))
          roofGroup.append(s('line',{x1:midX-7,y1:midY,x2:midX+7,y2:midY,class:'bp-ridge'}))
        }else{
          roofGroup.append(s('line',{x1:x0,y1:y0,x2:midX,y2:midY-7}))
          roofGroup.append(s('line',{x1:x1,y1:y0,x2:midX,y2:midY-7}))
          roofGroup.append(s('line',{x1:x0,y1:y1,x2:midX,y2:midY+7}))
          roofGroup.append(s('line',{x1:x1,y1:y1,x2:midX,y2:midY+7}))
          roofGroup.append(s('line',{x1:midX,y1:midY-7,x2:midX,y2:midY+7,class:'bp-ridge'}))
        }
      }else if(roof==='hip'){
        if(r1-r0>=r3-r2){
          const a=x0+(x1-x0)*0.22,b=x1-(x1-x0)*0.22
          roofGroup.append(s('line',{x1:x0,y1:y0,x2:a,y2:midY}))
          roofGroup.append(s('line',{x1:x0,y1:y1,x2:a,y2:midY}))
          roofGroup.append(s('line',{x1:x1,y1:y0,x2:b,y2:midY}))
          roofGroup.append(s('line',{x1:x1,y1:y1,x2:b,y2:midY}))
          roofGroup.append(s('line',{x1:a,y1:midY,x2:b,y2:midY,class:'bp-ridge'}))
        }else{
          const a=y0+(y1-y0)*0.22,b=y1-(y1-y0)*0.22
          roofGroup.append(s('line',{x1:x0,y1:y0,x2:midX,y2:a}))
          roofGroup.append(s('line',{x1:x1,y1:y0,x2:midX,y2:a}))
          roofGroup.append(s('line',{x1:x0,y1:y1,x2:midX,y2:b}))
          roofGroup.append(s('line',{x1:x1,y1:y1,x2:midX,y2:b}))
          roofGroup.append(s('line',{x1:midX,y1:a,x2:midX,y2:b,class:'bp-ridge'}))
        }
      }else{
        roofGroup.append(s('line',{x1:x0,y1:y0,x2:midX,y2:midY,class:'bp-ridge'}))
        roofGroup.append(s('line',{x1:x1,y1:y0,x2:midX,y2:midY,class:'bp-ridge'}))
        roofGroup.append(s('line',{x1:x0,y1:y1,x2:midX,y2:midY,class:'bp-ridge'}))
        roofGroup.append(s('line',{x1:x1,y1:y1,x2:midX,y2:midY,class:'bp-ridge'}))
        roofGroup.append(s('circle',{cx:midX,cy:midY,r:5.5,class:'bp-finial'}))
      }
    }
    svg.append(roofGroup)

    for(let floor=1;floor<=levels;floor++){
      const scale=floor===1?1:0.78
      const uu=u=>50+(u-50)*scale
      const vv=v=>50+(v-50)*scale
      const layer=s('g',{class:floor===1?'bp-floor floor-1':'bp-floor floor-2'})
      if(floor===1){
        for(let i=0;i<n;i++){
          const [u,v]=posts[i]
          const st=statusOf('F'+(i+1))
          const g=s('g',{class:'bp-foundation st-'+st})
          g.append(s('title',{},'基础 F'+(i+1)+' · 柱脚 ('+u+', '+v+') · '+STATUS_LABEL[st]))
          g.append(s('rect',{x:px(u)-3.2,y:py(v)-3.2,width:6.4,height:6.4,rx:1}))
          layer.append(g)
        }
      }
      for(let j=0;j<m;j++){
        const pair=beams[j]
        if(!Array.isArray(pair)||pair.length<2)continue
        const a=posts[pair[0]],b=posts[pair[1]]
        if(!a||!b)continue
        const id='B'+((floor-1)*m+j+1)
        const st=statusOf(id)
        const g=s('g',{class:'bp-beam st-'+st})
        g.append(s('title',{},'梁 '+(j+1)+' · 第'+floor+'层 · 连柱 '+(pair[0]+1)+'—'+(pair[1]+1)+' · '+STATUS_LABEL[st]))
        g.append(s('line',{x1:px(uu(a[0])),y1:py(vv(a[1])),x2:px(uu(b[0])),y2:py(vv(b[1]))}))
        layer.append(g)
        if(floor===1&&m<=24){
          const mx=(px(uu(a[0]))+px(uu(b[0])))/2
          const my=(py(vv(a[1]))+py(vv(b[1])))/2
          layer.append(s('text',{x:mx,y:my-2.5,'text-anchor':'middle',class:'bp-beam-no'+(st==='installed'?' on':'')},String(j+1)))
        }
      }
      for(let i=0;i<n;i++){
        const [u,v]=posts[i]
        const id='P'+((floor-1)*n+i+1)
        const st=statusOf(id)
        const X=px(uu(u)),Y=py(vv(v))
        const g=s('g',{class:'bp-post st-'+st+(floor===2?' upper':'')})
        g.append(s('title',{},'柱 P'+((floor-1)*n+i+1)+' · 第'+floor+'层 · ('+u+', '+v+') · '+STATUS_LABEL[st]))
        const half=floor===1?2.6:2.1
        g.append(s('rect',{x:X-half,y:Y-half,width:half*2,height:half*2,rx:0.8}))
        layer.append(g)
      }
      svg.append(layer)
    }

    const legend=s('g',{class:'bp-legend'})
    const lx=214
    legend.append(s('text',{x:lx,y:34,class:'bp-legend-title'},'楼层'))
    legend.append(s('text',{x:lx,y:47,class:'bp-label'},'1F 实线'))
    if(levels>=2)legend.append(s('text',{x:lx,y:59,class:'bp-label'},'2F ×0.78 虚'))
    legend.append(s('text',{x:lx,y:78,class:'bp-legend-title'},'构件'))
    const legendStatuses=isPreview?['waiting']:['installed','placing','stocked','waiting']
    let ly=91
    for(const st of legendStatuses){
      legend.append(s('circle',{cx:lx+3,cy:ly-2.2,r:2.7,class:'bp-dot st-'+st}))
      legend.append(s('text',{x:lx+10,y:ly,class:'bp-label'},STATUS_LABEL[st]))
      ly+=12
    }
    legend.append(s('text',{x:lx,y:ly+8,class:'bp-legend-title'},'屋顶'))
    legend.append(s('text',{x:lx,y:ly+21,class:'bp-tile-text'},ROOF_LABEL[bp.roof]||''))
    legend.append(s('text',{x:lx,y:ly+36,class:'bp-label'},'预览待确认'))
    svg.append(legend)
  }

  // 档位选中态：仅由 setSize 无回调刷新，点击仅通知 options.onSize。
  function setSize(value){
    const key=normalizeSize(value)
    for(const k of SIZE_KEYS){
      const btn=sizeButtons[k]
      const on=k===key
      btn.classList.toggle('active',on)
      btn.setAttribute('aria-pressed',String(on))
      if(on)btn.dataset.selected='true';else delete btn.dataset.selected
    }
  }
  setSize('auto')

  // 初始状态
  renderConfirmOrPreview(true)

  return {
    open,
    close,
    showPreview,
    message,
    update,
    setText,
    setSize,
    get mode(){return modeSelect.value}
  }
}
