import {ledger,lawSummary,verbs,shared} from './customs.js'
import {npcId} from './npcIntent.js'
import {graceHint} from './grace.js'
import {describeEvent} from './worldEvent.js'
import {fieldAction} from './field.js'
import {GOALS,SKILLS,SOURCES,actionSite,extraLoad} from './actions.js'
import {MATERIALS,CAUSES,METHODS,targetNames,bestTool,currentNeed} from './discovery.js'
import {GOODS,canCarry} from './affordance.js'

// Local, complete requests only. Keep questions, negations and a building's
// name containing a craft noun out of this fast path.
const REQUESTS=[
 ['basket',/^(?:做|制作|编织|编|编制)(?:一?个|一?只|1个)?(?:篮子|提篮|桦皮篮|背篓|筐)$/],
 ['pouch',/^(?:做|制作|缝制|缝)(?:一?个|一?只|1个)?(?:鹿皮挎包|驯鹿皮挎包|皮挎包|挎包|猎人挎包|皮包)$/],
 ['forage',/^(?:采莓备粮|(?:去?采集|采|摘|采摘|收集)(?:一些|点|些)?(?:野莓|莓果|浆果|莓))$/],
 ['fuel',/^(?:拾枝备柴|(?:收集|拾取|捡拾|捡|拾|备)(?:一些|点|些)?(?:枯枝|干柴|柴))$/]
]
const EXACT={共用水器:'commons',共用水壶:'commons',组装采果梳:'assemble',做个采果梳:'assemble',商议新约:'custom',商量约定:'custom',一场变故:'event',来一场变故:'event',来场变故:'event',商量献礼:'faith',取水:'water',打水:'water',派人取水:'water',制作一个能装水的容器:'water',做个水壶:'water',灵光一闪:'spark',试试新做法:'spark'}
const WATER_NAME='取水',SPARK_NAME='试试新做法'
export function parseFieldGoal(text){
 const s=String(text??'').trim().replace(/[\s，,。！!、]/g,'').replace(/吧$/,'')
  .replace(/^(?:请|帮我|帮忙|麻烦)?(?:我想要|我想|我要|想要|想|要)?(?:给大家|给营地|给聚落)?(?:去|来)?/,'')
 if(Object.hasOwn(EXACT,s))return EXACT[s]
 return REQUESTS.find(([,pattern])=>pattern.test(s))?.[0]??null
}
const actionCaption=q=>q.steps[q.index].label+(q.steps[q.index].op==='skill'?' '+Math.floor(q.progress*100)+'%':'')
function errandRows(t){
 const ledger=t.errands
 return Object.entries(GOALS).map(([goal,g])=>{
  const q=ledger?.active.find(job=>job.goal===goal),item=ledger?.items.find(i=>i.goal===goal)
  if(q){
   const next=q.steps[q.index+1]
   return {kind:'work',goal,title:g.name+' · '+q.name.split(' · ')[0],desc:actionCaption(q)+(next?' → '+next.label:''),
    meta:SOURCES[q.source]+' · 第 '+(q.index+1)+' / '+q.steps.length+' 步',progress:(q.index+q.progress)/q.steps.length,
    button:'跟随',cmd:{op:'errandFollow',actor:q.actor,goal}}
  }
  if(item)return {kind:'work',goal,title:item.name+' · 已装备',desc:item.benefit,
   meta:'第 '+item.day+' 天 · '+item.makerName+' 制成',button:'生效中'}
  const mat=Object.entries(g.input).map(([id,n])=>actionSite(t,id).goods+' × '+(n+(g.stock?extraLoad(t,id):0))).join(' + ')
  return {kind:'work',goal,title:g.name,desc:mat+(g.make?' · '+SKILLS[g.make[0]]+' ≥ '+g.make[1]:''),
   meta:g.benefit,button:g.make?'制作':'采集',cmd:{op:'errand',goal}}
 })
}

export function fieldPage(t){
 const f=t.field,q=f.task,a=t.outingStatus
 const recent=f.history[0]
 const active=a?.enabled, budget=a?.enabled?'本页已用 '+a.used+' 次':'每次最多一人'
 const model=a?.busy?'个人 AI 正在选择':active?'个人 AI 已启用':a?.enabled?'个人 AI 额度用完':'族人自主判断'
 const target=q&&f.nodes.find(n=>n.id===q.site)
 const info={kind:'hero',
  title:q?actorName(t,q.actor)+' · '+target.name:'营地周边',
  desc:q?fieldAction(t,t.people[q.actor])+(q.amount?' × '+q.amount:''):recent?'上次 · '+describe(t,recent):'有人发现食物、枯枝或药草时，可以独自走一趟。',
  meta:q?q.need:'已送回 '+f.trips+' 趟 · 其余人照常劳作',
  button:q?'跟随':'归营',cmd:q?{op:'fieldFollow',actor:q.actor}:{op:'focus',id:t.society.player}
 }
 const advisor={kind:'ai',title:model,desc:a?.busy?'族人照常劳作，模型只决定这趟要不要去。':a?.note||(
    active?'只在有合适人选时询问，间隔至少 45 秒。':a?.enabled?'接下来由族人自己决定。':'可在电脑端的模型设置中单独开启个人 AI。'),
    meta:budget,button:active||a?.busy?'停用':'',
    cmd:active||a?.busy?{op:'fieldStop'}:null}
 const s=t.npcStatus
 const rota=s?[{kind:'ai',title:'意愿与议案 · '+(s.busy?'询问中':!s.enabled?'已停用':'DeepSeek'),
  desc:s.note||'每隔至少 45 秒听取一项建议，人选和路线由营地安排。',
  meta:s.dynamic?'构思 '+s.generated+' · 判断 '+s.judged+' · 采用 '+s.started+' · 请求 '+s.used:'本页 '+s.used+' 次 · 个人 '+s.personal+' · 议案 '+s.settlements+' · 开工 '+s.started,
  button:s.enabled?'停用':'开启',cmd:{op:'npcToggle'},reason:''}]:[]
 const note=t.season.name+' · 石泉水位 '+f.water+'% · 林木 '+Math.round(t.forest)+'%'
 const k=t.knowledge,e=k?.event
 const trial=e?{kind:'weather',title:e.name+' · 余 '+(e.end-t.day)+' 天',desc:describeEvent(e),
  meta:(e.origin==='model'?'模型推演':'本地推演')+(e.affected.length?' · '+e.affected.length+' 人受影响':'')}:
  {kind:'work',goal:'event',title:'山谷里的变故',desc:k?.history[0]?k.history[0].name+'已经过去':'让眼前的征兆发展成一次意外',meta:'不会叠加变故',button:'试演',cmd:{op:'errand',goal:'event'}}
 const faith=s?.dynamic&&!t.wild?[{kind:'work',goal:'faith',title:'火边立愿',desc:'听听族人下次想献上什么',meta:'仍由你决定是否收下',button:'听取',cmd:{op:'errand',goal:'faith'}}]:[]
 const memory=(k?.experiences||[]).slice(0,3).map(m=>({kind:'work',title:m.name+' · 第 '+m.day+' 天',desc:m.why,meta:m.detail}))
 const errands=k?[...priorityRows(t),...(e?[trial]:[]),waterRow(t),sparkRow(t),...(!e?[trial]:[]),...worldRows(t),...faith,...rota,...memory,...recordRows(t),...errandRows(t)]:[...errandRows(t),...rota]
 const history=(t.errands?.history||[]).slice(0,4).map(e=>({title:e.msg,desc:e.name+' · '+SOURCES[e.source],meta:'第 '+e.day+' 天 · '+e.seconds+' 秒'}))
 const weather={kind:'weather',title:'山泉与四季',desc:f.weather,meta:'甘霖补水，旱季消耗泉水'}
 const summaries=['水足时结果，旱季鹿群也来觅食。','雨后枝条增多，捡拾不消耗林木。','靠近泉眼生长，采回后可用于制器。']
 const patches=f.nodes.map((n,i)=>({
  title:n.name,desc:summaries[i],meta:n.goods+' '+n.stock+' / '+n.max+' · 每趟最多 '+(n.load+extraLoad(t,n.id))+' 份',
  stock:n.stock,max:n.max,cmd:{op:'fieldSite',site:n.id},button:'定位'
 }))
 const entries=f.history.slice(0,6).map(e=>({
  title:describe(t,e),desc:'第 '+e.day+' 天 · '+(e.source==='model'?'个人 AI':'自主'),meta:e.need||''}))
 return {key:'field',label:'林野',note,rows:[...errands,info,advisor,weather,...patches,...history,...entries]}
}
export function installFieldWatch(t,govern){
 const watch=document.createElement('button')
 watch.id='fieldWatch';watch.type='button'
 watch.innerHTML='<span class="trailIcon" aria-hidden="true">◇</span><span><b></b><small></small></span><span class="trailLink">林野 ›</span>'
 const title=watch.querySelector('b'),desc=watch.querySelector('small')
 document.querySelector('#left')?.append(watch)
 watch.onclick=()=>govern({op:'fieldOpen'})
 return ()=>{
  const f=t.field,q=f.task,a=t.outingStatus
  const activeJobs=t.errands?.active||[]
  const job=activeJobs.find(j=>t.knowledge&&j.goal==='invent')||activeJobs.find(j=>t.knowledge&&j.goal==='water')||activeJobs[0]
  const jobName=job&&(job.title||GOALS[job.goal]?.name||job.name)
  const state=job?'action':q?.source||(a?.busy?'model':'idle')
  if(watch.dataset.source!==state)watch.dataset.source=state
  const heading=job?jobName:t.knowledge?.event?t.knowledge.event.name+' · 余 '+(t.knowledge.event.end-t.day)+' 天':q?actorName(t,q.actor)+' · '+f.nodes.find(n=>n.id===q.site).name:
    a?.busy?'个人 AI 正在选择':t.season.name+' · 石泉水位 '+f.water+'%'
  const sub=job?actionCaption(job):t.knowledge?.event?describeEvent(t.knowledge.event):t.npcStatus?.dynamic&&t.npcStatus.busy?t.npcStatus.note:q?fieldAction(t,t.people[q.actor]):a?.busy?'族人照常劳作':f.history.length?describe(t,f.history[0]):'野莓坡 · 倒木滩 · 石泉'
  if(title.textContent!==heading)title.textContent=heading
  if(desc.textContent!==sub)desc.textContent=sub
 }
}
// 新开局（t.knowledge 存在）专属行；旧模式不读取、不渲染。
const clip=(s,n)=>{const a=Array.from(String(s??'').replace(/\s+/g,' ').trim());return a.length>n?a.slice(0,n-1).join('')+'…':a.join('')}
const NEW_GOALS={join:'组装',learn:'跟师',gather:'采集',invent:'试作新器',water:'取水'}
function activeCaption(q){
 const step=q.steps?.[q.index]
 if(!step)return ''
 if(step.op==='skill')return clip(step.label+' '+Math.floor(q.progress*100)+'%',18)
 return clip(step.label,18)
}
function priorityRows(t){
 return (t.errands?.active||[]).filter(q=>Object.hasOwn(NEW_GOALS,q.goal)).map(q=>{
  const g=NEW_GOALS[q.goal],title=typeof q.title==='string'&&q.title?q.title:g
  const steps=q.steps?.length||0,who=clip(q.name?.split(' · ')[0]||'族人',8),meta=steps?'第 '+(q.index+1)+' / '+steps+' 步 · '+who:who+' 在做'
  return {kind:'work',goal:q.goal,title:clip(title,22),desc:activeCaption(q)||g,meta:q.story?who+' · '+q.story.plan.why:meta,progress:steps?(q.index+(q.progress||0))/steps:0,
   button:'跟随',cmd:{op:'errandFollow',actor:q.actor,goal:q.goal}}
 })
}
function worldRows(t){
 const b=ledger(t),k=t.knowledge,laws=b?.laws||[],last=k.grace
 const rows=[]
 const person=id=>{
  const p=t.people.find(p=>npcId(p)===id)
  return p?t.nameOf(p.i).split(' · ')[0]:''
 }
 for(const law of laws){
  const latest=b.log.find(item=>item.id===law.id)
  let desc='等待约定中的事发生',meta=lawSummary(law)
  if(latest){
   const item=latest.item||'',id=Number(item.slice(1))
   const tool=item[0]==='J'?k.implements?.find(r=>r.id===id):item[0]==='T'?k.records[id-1]:null
   const effects=[]
   for(const [a,key,z,delta] of latest.changes){
    const mark=b.facts.find(f=>f.from===a&&f.tag===key&&f.to===z)
    if(key==='借用'&&delta<0)continue
    if(key==='致谢'&&person(z))effects.push('感谢'+person(z))
    else if(mark&&delta>0)effects.push(key+' '+mark.value)
    else if(a==='store'||z==='store')effects.push((a==='store'?'开仓取':'入库')+key+' '+delta)
    else effects.push(key+(delta>0?' +':' ')+delta)
   }
   desc='第 '+latest.day+' 天 · '+person(latest.actor)+verbs[latest.event]+(tool?.design.name||'')
   if(law.outcome?.day===latest.day&&!latest.changes.some(([,tag])=>tag===law.outcome.tag))
    effects.push('当日'+law.outcome.tag+(law.outcome.value>0?' +':' ')+law.outcome.value)
   meta=effects.join(' · ')||'已销去借用记录'
  }
  rows.push({kind:'work',goal:'law',title:law.name+' · 生效 '+law.hits+' 次',desc,meta,button:'废止',cmd:{op:'repeal',id:law.id}})
 }
 if(!laws.some(l=>l.name===shared[1]))rows.push({kind:'work',goal:'commons',title:'共用水器',desc:'营地制器，换人借用，取水后归还',meta:'同一个人守约两次，民心才会提升',button:'立约',cmd:{op:'errand',goal:'commons'}})
 if(t.npcStatus?.dynamic)rows.push({kind:'work',goal:'custom',title:'商议新约',desc:'让族人根据最近的往来拟约',meta:'使用世界推演的本页额度',button:'商议',cmd:{op:'errand',goal:'custom'}})
 if(b&&Object.values(b.stock).some(v=>v>0))rows.push({kind:'work',goal:'reserve',title:'共有库藏',desc:'粮食 '+b.stock.food+' · 木材 '+b.stock.wood+' · 清水 '+b.stock.water,meta:'存入的物资不参与日常消耗',button:'取回',cmd:{op:'release'}})
 rows.push({kind:'work',goal:'assemble',title:'组装采果梳',desc:'木杆、梳齿和苇束 · 组装后试采',meta:'枝木 2 · 苇秆 2 · 手作 14',button:'试制',cmd:{op:'errand',goal:'assemble'}})
 for(const rig of (k.implements||[]).slice(-2).reverse()){
  const {design:d}=rig
  rows.push({kind:'work',title:d.name+' · 使用 '+rig.uses+' 次',desc:d.tags.join(' · '),
   meta:'采莓 +'+d.bonus.berries+'% · 拾枝 +'+d.bonus.wood+'% · 采药 +'+d.bonus.herbs+'%'})
 }
 rows.push({kind:'work',goal:'grace',title:'赐福石泉 · '+graceHint(t),desc:last?'上次 · 第 '+last.day+' 天 · '+last.name:'补充泉水，也可以指向族人加快劳作',
  meta:'按住右摇杆说「赐福这里」',button:'预览',cmd:{op:'grace',target:'water'}})
 return rows
}
function waterRow(t){
 const k=t.knowledge,f=t.field,tool=bestTool(t,'water')
 const live=(t.errands?.active||[]).some(q=>q.goal==='water')
 const desc=live?'族人正在运水':tool?'带上'+tool.design.name:'缺容器 · 先制器'
 const meta='储水 '+Math.round(Number(k.water)||0)+' · 泉位 '+Math.round(Number(f.water)||0)+'%'+(live?' · 正在进行':'')
 return {kind:'work',goal:'water',title:WATER_NAME,desc,meta,button:live?'在办':'派人',cmd:{op:'errand',goal:'water'}}
}
function sparkRow(t){
 const k=t.knowledge,live=(t.errands?.active||[]).some(q=>q.goal==='invent')
 const habitat=clip(k.env?.label||'此地',10),need=clip(targetNames([currentNeed(t)]),10)
 return {kind:'work',goal:'spark',title:SPARK_NAME,desc:'当下需求 '+need,meta:habitat+(live?' · 试作中':''),button:live?'在办':'试试',cmd:{op:'errand',goal:'spark'}}
}
function toolCarry(r){
 const raw=r.targets||r.tags&&Object.keys(GOODS).filter(g=>canCarry(r.tags,g))||[]
 const goods=raw.filter(g=>Object.hasOwn(GOODS,g)).map(g=>GOODS[g].name)
 return goods.length?'能带 '+clip(goods.join('、'),14):'暂无可用'
}
function recordLine(r){
 const d=r.design||{}
 const why=clip(CAUSES[r.cause]||'眼前所需',6)+'·'+METHODS[r.origin]
 const name=clip(d.name||r.name||'新器',10)
 const mat=MATERIALS[d.material]||'材质未详'
 const aim=GOODS[r.target]?.name||'',carry=toolCarry(r)
 const ok=canCarry(r.tags||[],r.target)
 const fail=ok?'':aim?'试装'+aim+'不成':'试作未成'
 const used=Object.entries(r.use||{}).filter(([,n])=>Number(n)>0).map(([g,n])=>clip(GOODS[g]?.name||g,4)+'×'+Math.round(Number(n)))
 const status=used.length?'已用 '+clip(used.join(' '),12):'尚未实用'
 return {kind:'work',title:name+' · '+(ok?mat:'试作'),desc:(fail?fail+' · ':'')+carry+' · '+status,meta:'第 '+r.day+' 天 · '+why}
}
function recordRows(t){
 return (t.knowledge?.records||[]).slice(-3).reverse().map(recordLine)
}
function actorName(t,id,entry){
 if(entry&&typeof entry.actorName==='string'&&entry.actorName)return entry.actorName
 if(t.family?.lineage===true){
  const valid=Number.isInteger(id)&&id>=0&&t.people[id]
  return valid?t.nameOf(id).replace(' · ',' '):'族人'
 }
 return t.nameOf(id).replace(' · ',' ')
}
function describe(t,e){
 const site=t.field.nodes.find(n=>n.id===e.site)
 if(e.result==='wait')return '维持原分工'
 const who=actorName(t,e.actor,e)
 if(e.result==='cancel')return who+' 中途归队'
 return who+' 带回'+site.goods+' × '+Number(e.amount.toFixed(1))
}
