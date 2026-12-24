import {packRite,unpackRite} from './sanctum.js'
import {ARTS} from './worldItems.js'
import {ERAS} from './society.js'
import {Tribe,stages,jobs,gifts,powers,rites} from './sim.js'
import {normalizeBlueprint} from './blueprint.js'
import {normalizeOuting,tryOuting,fieldSummary} from './field.js'
import {seedCamp} from './discovery.js'
import {GOODS} from './affordance.js'
import {startAction,normalizeAction} from './actions.js'
import {normalizeNpc,applyNpc} from './npcIntent.js'
import {familySummary} from './family.js'
import {teach,TOPICS} from './education.js'
const DT=1/30
const hidden=/settings?|key|password|passphrase|secret|token|credential|headers?|authorization|bearer|cookie|endpoint|url|config|private|signature|api.?base|auth|密钥|密码|令牌|凭证|设置/i
function clean(value,depth=0){
 if(depth>10)return null
 if(typeof value==='string')return value.replace(/(?:Bearer\s+|sk-|rk-|api[_-]?key\s*[:=]\s*)[^\s,;"']+/gi,'[redacted]')
 if(typeof value==='number'||typeof value==='boolean')return value
 if(Array.isArray(value))return value.map(v=>clean(v,depth+1))
 if(value instanceof Set)return Array.from(value,v=>clean(v,depth+1))
 if(!value||typeof value!=='object')return null
 return Object.fromEntries(Object.entries(value).filter(([k])=>!hidden.test(k)&&k!=='__proto__').map(([k,v])=>[k,clean(v,depth+1)]))
}
const round=n=>Math.round(n*1e5)/1e5
const DRAWING_KEYS=['posts','beams','timber','tile','pitch','rise','overhang']
const TIMBERS=new Set(['cedar','oak','pine'])
const TILES=new Set(['celadon','ink','clay'])
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const drawInt=(v,lo,hi)=>typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi
function validateDrawing(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const proto=Object.getPrototypeOf(raw)
 if(proto!==Object.prototype&&proto!==null)return null
 const keys=Object.keys(raw)
 if(keys.length!==DRAWING_KEYS.length)return null
 for(const k of DRAWING_KEYS)if(!hasOwn(raw,k))return null
 for(const k of keys)if(!DRAWING_KEYS.includes(k))return null
 const {posts,beams,timber,tile,pitch,rise,overhang}=raw
 if(!Array.isArray(posts)||posts.length<4||posts.length>20)return null
 if(!Array.isArray(beams)||beams.length<4||beams.length>36)return null
 if(typeof timber!=='string'||!TIMBERS.has(timber))return null
 if(typeof tile!=='string'||!TILES.has(tile))return null
 if(!drawInt(pitch,28,46)||!drawInt(rise,30,44)||!drawInt(overhang,6,12))return null
 const pts=[]
 for(const p of posts){
  if(!Array.isArray(p)||p.length!==2||!drawInt(p[0],0,100)||!drawInt(p[1],0,100))return null
  pts.push([p[0],p[1]])
 }
 for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){
  const dx=pts[i][0]-pts[j][0],dy=pts[i][1]-pts[j][1]
  if(dx*dx+dy*dy<144)return null
 }
 let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity
 for(const [u,v] of pts){if(u<minU)minU=u;if(u>maxU)maxU=u;if(v<minV)minV=v;if(v>maxV)maxV=v}
 if(maxU-minU<60||maxV-minV<60)return null
 const corners=[[minU,minV],[maxU,minV],[minU,maxV],[maxU,maxV]]
 for(const [cu,cv] of corners){
  if(!pts.some(([u,v])=>u===cu&&v===cv))return null
 }
 const edges=[],seen=new Set(),adj=pts.map(()=>[])
 for(const b of beams){
  if(!Array.isArray(b)||b.length!==2||!Number.isInteger(b[0])||!Number.isInteger(b[1]))return null
  const [i,j]=b
  if(i<0||j<0||i>=pts.length||j>=pts.length||i===j)return null
  const key=i<j?`${i}:${j}`:`${j}:${i}`
  if(seen.has(key))return null
  seen.add(key)
  const a=pts[i],c=pts[j]
  if(a[0]!==c[0]&&a[1]!==c[1])return null
  edges.push([i,j,a,c])
  adj[i].push(j);adj[j].push(i)
 }
 for(let x=0;x<edges.length;x++)for(let y=x+1;y<edges.length;y++){
  const e=edges[x],f=edges[y]
  const horiz=e[2][1]===e[3][1]
  if(horiz!==(f[2][1]===f[3][1]))continue
  if(horiz){
   if(e[2][1]!==f[2][1])continue
   const lo1=Math.min(e[2][0],e[3][0]),hi1=Math.max(e[2][0],e[3][0])
   const lo2=Math.min(f[2][0],f[3][0]),hi2=Math.max(f[2][0],f[3][0])
   if(Math.max(lo1,lo2)<Math.min(hi1,hi2))return null
  }else{
   if(e[2][0]!==f[2][0])continue
   const lo1=Math.min(e[2][1],e[3][1]),hi1=Math.max(e[2][1],e[3][1])
   const lo2=Math.min(f[2][1],f[3][1]),hi2=Math.max(f[2][1],f[3][1])
   if(Math.max(lo1,lo2)<Math.min(hi1,hi2))return null
  }
 }
 const visited=new Set([0]),queue=[0]
 while(queue.length){
  const cur=queue.shift()
  for(const nxt of adj[cur])if(!visited.has(nxt)){visited.add(nxt);queue.push(nxt)}
 }
 if(visited.size!==pts.length)return null
 return {posts:pts.map(p=>[p[0],p[1]]),beams:beams.map(b=>[b[0],b[1]]),
  timber,tile,pitch,rise,overhang}
}
export function normalizeLesson(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const proto=Object.getPrototypeOf(raw)
 if(proto!==Object.prototype&&proto!==null)return null
 const keys=Object.keys(raw)
 if(keys.length!==3)return null
 for(const k of ['id','topic','source'])if(!hasOwn(raw,k))return null
 const {id,topic,source}=raw
 if(typeof id!=='string'||!/^C\d+$/.test(id))return null
 if(typeof topic!=='string'||!hasOwn(TOPICS,topic))return null
 if(source!=='player'&&source!=='ai')return null
 return {id,topic,source}
}
export function normalizeBuildBlueprint(raw){
 const bp=normalizeBlueprint(raw)
 if(!bp)return null
 const rawHas=raw&&typeof raw==='object'&&!Array.isArray(raw)&&hasOwn(raw,'drawing')&&raw.drawing!==undefined
 const hasDrawing=rawHas||(hasOwn(bp,'drawing')&&bp.drawing!==undefined)
 if(!hasDrawing)return bp
 const drawing=validateDrawing(rawHas?raw.drawing:bp.drawing)
 if(!drawing)return null
 return {...bp,drawing}
}
function partView(part){
 if(!part||typeof part!=='object')return null
 const vec=a=>Array.isArray(a)&&a.length===3&&a.every(v=>typeof v==='number'&&Number.isFinite(v))?a.slice():null
 const num=v=>typeof v==='number'&&Number.isFinite(v)?round(v):null
 const lift=typeof part.lift==='number'&&Number.isFinite(part.lift)?round(Math.min(1,Math.max(0,part.lift))):0
 return {id:typeof part.id==='string'?part.id:null,kind:typeof part.kind==='string'?part.kind:null,
  material:typeof part.material==='string'?part.material:null,
  x:part.x,y:part.y,z:part.z,formIndex:part.formIndex,from:vec(part.from),to:vec(part.to),
  floor:Number.isInteger(part.floor)?part.floor:null,stage:Number.isInteger(part.stage)?part.stage:null,
  status:typeof part.status==='string'?part.status:'waiting',lift,
  worker:Number.isInteger(part.worker)?part.worker:null,
  installedBy:Number.isInteger(part.installedBy)?part.installedBy:null,
  ...(part.supply?{loadCount:part.loadCount,drop:vec(part.drop),rigStart:vec(part.rigStart),
    placingStartedAt:num(part.placingStartedAt),atStock:part.atStock,atFoot:part.atFoot,
    supply:part.supply.map(b=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,Array.isArray(v)?v.slice():num(v)])))}:{}),
  deliveredAt:num(part.deliveredAt),installedAt:num(part.installedAt),stock:vec(part.stock)}
}
function projectView(t,detailed=false){
 if(!t||!Array.isArray(t.projects))return []
 return t.projects.map(pr=>{
  if(!pr||typeof pr!=='object')return null
  const bp=normalizeBuildBlueprint(pr.bp)
  const element=bp?bp.element:(typeof pr.element==='string'?pr.element:null)
  const parts=Array.isArray(pr.parts)?(detailed?pr.parts.map(partView).filter(Boolean):pr.parts):[]
  const placed=Number.isInteger(pr.placed)?pr.placed:parts.filter(p=>p.status==='installed').length
  const base={id:Number.isInteger(pr.id)?pr.id:0,bp,building:bp?bp.building:null,name:bp?bp.name:null,
   element,site:typeof pr.site==='string'?pr.site:null,
   x:Number.isFinite(pr.x)?pr.x:null,y:Number.isFinite(pr.y)?pr.y:null,
   totalWood:Number.isFinite(pr.totalWood)?pr.totalWood:0,delivered:Number.isFinite(pr.delivered)?pr.delivered:0,
   inTransit:Number.isFinite(pr.inTransit)?pr.inTransit:0,workers:Number.isInteger(pr.workers)?pr.workers:0,
   progress:Number.isFinite(pr.progress)?round(Math.min(1,Math.max(0,pr.progress))):0,
   phase:typeof pr.phase==='string'?pr.phase:'gather',placed,completed:!!pr.completed}
  if(pr.plan)Object.assign(base,{plan:pr.plan,trips:pr.trips,transfers:pr.transfers,
    logistics:{...pr.logistics},startedAt:round(pr.startedAt),finishedAt:pr.completed?round(pr.finishedAt):null})
  if(detailed)base.parts=parts
  return base
 }).filter(Boolean)
}
function familyWithStats(t,family){
 const f=t.family
 if(!family||!f||f.lineage!==true)return family
 return {...family,deaths:f.deaths??0,arrivals:f.arrivals??0,departures:f.departures??0,
  bequests:f.bequests??0,maxGeneration:f.maxGeneration??0}
}
export function measure(t,detailed=false){
 const snap=t.snapshot()
 const {family:snapFamily,...s}=snap
 const family=t.family?familyWithStats(t,detailed?familySummary(t,true):snapFamily||familySummary(t,false)):null
 const childCount=t.family&&Array.isArray(t.family.children)?t.family.children.length:0
 const population=t.count+childCount
 return {stage:s.stage,...(s.society?{society:s.society}:{}),...(t.field?{field:fieldSummary(t)}:{}),
 ...(t.knowledge?{ecology:{land:t.knowledge.env.label,reserve:t.knowledge.water,drawn:t.knowledge.drawn,
  inventions:t.knowledge.records.length+(t.knowledge.implements?.length||0),customs:t.knowledge.customs?.laws.length||0,blessings:t.knowledge.grace?.count||0,incidents:t.knowledge.eventCount,incident:t.knowledge.event?.name||'',shortage:t.knowledge.shortage}}:{}),...(family?{family}:{}),level:t.level+1,districts:t.tier,season:t.season.name,
 population,totalPopulation:population,workingPopulation:t.count,bornPopulation:population,children:childCount,births:t.family?.births||0,
 food:round(t.food),wood:round(t.wood),forest:round(t.forest),build:round(t.build),
 power:round(t.power),cap:t.cap,sanctum:s.sanctum,ritual:round(t.ritual),pending:t.pending?gifts[t.pending.kind]:'',
 rank:t.rank,rankTitle:t.rankTitle,divinity:t.divinity,unlockedPowers:s.unlockedPowers,war:s.war,
 accepted:t.accepted,tradition:t.tradition,directed:t.count-t.free,
 workers:s.workers,ordered:s.directed,skillByJob:s.skillByJob,skillPopulation:s.skillPopulation,
 relics:s.relics,buffs:t.buff.map(round),initiative:clean(t.initiative||t.plan?.initiative||null),
 plan:!!t.plan,carrying:t.people.reduce((n,p)=>n+Number(p.carry),0),projects:projectView(t,detailed)}
}
function metrics(t){
 const family=t.family?familyWithStats(t,familySummary(t,true)):null
 return JSON.stringify([measure(t),t.food,t.wood,t.forest,t.build,t.power,t.buff,t.stock,t.ritual,t.returned,t.pending,t.sanctum,
 t.society,t.protect,t.custom,t.needs,t.plan?.days,t.war,t.lastSmite,t.field??null,
 t.people.map(p=>[p.x,p.y,p.job,p.until,p.skills,p.carry,p.branches,p.nextTrip,p.station,p.errand,p.buildId,p.haulLog,p.preferred,p.trait,p.graceUntil,p.taughtBy]),family,t.family?.lineage===true,Array.isArray(t.projects)?t.projects:[],t.errands,t.knowledge])
}
function enact(t,{type,data:d}){
 switch(type){
  case 'order':t.direct(new Set(d.ids),d.job,d.spot);break
  case 'offer':t.answer(d.accept);break
  case 'rite':t.rite(unpackRite(d));break
  case 'miracle':t.miracle(d.id);break
  case 'stance':t.strategy(d.stance);break
  case 'society':t.govern(d);break
  case 'outing':return tryOuting(t,d)
  case 'plan':t.adopt(d);break
  case 'build':t.buildProject(d.bp);break
  case 'lesson':return teach(t,d)
  case 'action':return startAction(t,d).ok
  case 'npc':return applyNpc(t,d)
 }
}
const fields={stage:'阶段',level:'文明级别',districts:'扩建次数',season:'季节',population:'人口',totalPopulation:'总人口',workingPopulation:'工作人口',bornPopulation:'已出生人口',children:'孩子人数',births:'出生次数',food:'粮食',wood:'木材',
 forest:'林木百分比',build:'累计建设',power:'神力',cap:'神力上限',ritual:'仪式进度值',pending:'待领祭品',accepted:'接纳次数',
 tradition:'传统',directed:'受指引人数',plan:'有三日计划',carrying:'运输人数','initiative.name':'制度','initiative.policy':'制度策略'}
for(const [j,label] of jobs.entries()){
 fields['workers.'+j]=label+'人数';fields['ordered.'+j]=label+'受指引人数'
 if(j<4){fields['skillByJob.'+j]=label+'在岗平均熟练度';fields['skillPopulation.'+j]=label+'全体平均熟练度'}
}
gifts.forEach((g,j)=>fields['relics.'+j]=g+'件数')
fields['buffs.0']='甘霖剩余秒';fields['buffs.1']='巧工剩余秒'
const keys=Object.keys(fields)
function quote(v){
 if(typeof v==='number')return String(v)
 let x=String(v??'')
 if(/^\s*[+@=-]/.test(x))x="'"+x
 return '"'+x.replaceAll('"','""')+'"'
}
function save(content,ext,seed){
 if(typeof document!=='undefined'){
  const href=URL.createObjectURL(new Blob([content],{type:ext==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8'}))
  let a=document.createElement('a');a.href=href;a.download='潮生纪-'+seed+'-'+Date.now()+'.'+ext
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000)
 }
 return content
}
export function createStudy(seed=763,mode='classic',withFamily=true,withLineage=true){
 const useFamily=!!withFamily
 const useLineage=useFamily&&!!withLineage&&mode==='origins'
 const control=new Tribe(seed,mode,useFamily,useLineage),events=[],rows=[],rowByStep=new Map(),created=new Date().toISOString()
 seed=control.seed
 let steps=0,controlStep=0
 const first={day:control.day,step:0,treatment:measure(control),control:measure(control)}
 rows.push(first);rowByStep.set(0,first)
 const source=typeof __CONTROL_WORKER__==='string'?__CONTROL_WORKER__:null
 const canWorker=typeof source==='string'&&source.length>0&&typeof Worker==='function'&&typeof Blob==='function'&&typeof URL!=='undefined'&&typeof URL.createObjectURL==='function'
 let useWorker=canWorker,worker=null,workerUrl=null,workerBroken=false
 let workerStep=0,workerDesired=0,workerInflight=false,lastWorker=null
 const syncWaiters=new Set()
 function finishWaiters(){const list=[...syncWaiters];syncWaiters.clear();for(const fn of list)fn()}
 function revokeUrl(){if(workerUrl){try{URL.revokeObjectURL(workerUrl)}catch{}workerUrl=null}}
 function applyControl(step,value){
  if(!Number.isFinite(step)||!value||typeof value!=='object')return
  const row=rowByStep.get(step)
  if(row&&!row.control)row.control=value
  if(!lastWorker||step>=lastWorker.step)lastWorker={step,control:value}
 }
 function failWorker(){
  if(workerBroken&&!useWorker)return
  workerBroken=true;useWorker=false;workerInflight=false
  revokeUrl()
  const w=worker
  worker=null
  if(w){try{w.onmessage=null;w.onerror=null;w.onmessageerror=null;w.terminate()}catch{}}
  finishWaiters()
 }
 function onMessage(msg){
  if(!msg||typeof msg!=='object'||msg.type==='error')return failWorker()
  const step=Number(msg.step)
  if(!Number.isFinite(step)||!msg.control||typeof msg.control!=='object')return failWorker()
  workerInflight=false
  if(Array.isArray(msg.days))for(const d of msg.days){if(d)applyControl(Number(d.step),d.control)}
  applyControl(step,msg.control)
  workerStep=Math.max(workerStep,step)
  pump()
  finishWaiters()
 }
 function startWorker(){
  if(worker||workerBroken||!canWorker)return false
  try{
   workerUrl=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
   const w=new Worker(workerUrl)
   worker=w
   w.onmessage=e=>{revokeUrl();if(worker===w)onMessage(e.data)}
   w.onerror=()=>{if(worker===w)failWorker()}
   w.onmessageerror=()=>{if(worker===w)failWorker()}
   return true
  }catch{
   revokeUrl()
   worker=null
   workerBroken=true
   return false
  }
 }
 function pump(){
  if(!useWorker||workerBroken||workerInflight||workerDesired<=workerStep)return
  if(!worker&&!startWorker()){useWorker=false;finishWaiters();return}
  workerInflight=true
  try{worker.postMessage({type:'advance',to:workerDesired,seed,mode,withFamily:useFamily,withLineage:useLineage,ecology:!!control.knowledge})}
  catch{workerInflight=false;failWorker()}
 }
 function requestControl(target){
  if(!useWorker)return
  if(target>workerDesired)workerDesired=target
  pump()
 }
 if(useWorker&&!startWorker())useWorker=false
 function fillRow(step){
  const row=rowByStep.get(step)
  if(row&&!row.control)row.control=measure(control)
 }
 function advanceLocalTo(target){
  while(controlStep<target){control.tick(DT);controlStep++;fillRow(controlStep)}
 }
 async function advanceLocalToAsync(target){
  let end=Date.now()+6
  while(controlStep<target){
   control.tick(DT);controlStep++;fillRow(controlStep)
   if(Date.now()>=end){
    await new Promise(r=>setTimeout(r,0))
    end=Date.now()+6
   }
  }
 }
 function controlAtCurrent(){
  if(controlStep===steps)return measure(control)
  if(lastWorker&&lastWorker.step===steps)return lastWorker.control
  advanceLocalTo(steps)
  return measure(control)
 }
 function controlsReady(target){
  return target===0||(!!lastWorker&&lastWorker.step===target&&rows.every(r=>r.control))
 }
 function ensureControlSync(){
  if(useWorker&&controlsReady(steps))return
  advanceLocalTo(steps)
 }
 function sample(t,detailed=false){return {day:t.day,step:steps,treatment:measure(t,detailed),control:controlAtCurrent()}}
 function step(t){
  steps++
  if(useWorker){
   if(rows[rows.length-1].day!==t.day){
    const row={day:t.day,step:steps,treatment:measure(t),control:null}
    rows.push(row);rowByStep.set(steps,row)
    requestControl(steps)
   }
   return
  }
  advanceLocalTo(steps)
  if(rows[rows.length-1].day!==t.day){
   const row={day:t.day,step:steps,treatment:measure(t),control:measure(control)}
   rows.push(row);rowByStep.set(steps,row)
  }
 }
 async function syncControl(){
  for(;;){
   if(!useWorker){
    await advanceLocalToAsync(steps)
    return
   }
   const target=steps
   if(controlsReady(target))return
   requestControl(target)
   if(!useWorker)continue
   await new Promise(resolve=>syncWaiters.add(resolve))
  }
 }
 function dispose(){
  useWorker=false
  revokeUrl()
  if(worker){const w=worker;worker=null;try{w.onmessage=null;w.onerror=null;w.onmessageerror=null;w.terminate()}catch{}}
  workerInflight=false
  finishWaiters()
 }
 function record(t,type,data={}){
  const name=String(type)
  if(name==='outing'){
   const cmd=normalizeOuting(data)
   if(!cmd)return false
   events.push({step:steps,day:t.day,sequence:events.length,type:'outing',data:cmd})
   return true
  }
  if(name==='lesson'){
   const cmd=normalizeLesson(data)
   if(!cmd||!t.family||!t.family.children.some(c=>c&&c.id===cmd.id&&Number.isInteger(c.age)&&c.age>=3&&c.age<=17))return false
   events.push({step:steps,day:t.day,sequence:events.length,type:'lesson',data:cmd})
   return true
  }
  if(name==='action'){
   const cmd=normalizeAction(data)
   if(!cmd)return false
   if(cmd.goal==='settle'){
    if(steps!==0||!seedCamp(control))return false
    first.control=measure(control);first.treatment=measure(t)
   }
   events.push({step:steps,day:t.day,sequence:events.length,type:'action',data:cmd})
   return true
  }
  if(name==='npc'){
   const cmd=normalizeNpc(data)
   if(!cmd)return false
   events.push({step:steps,day:t.day,sequence:events.length,type:'npc',data:cmd})
   return true
  }
  const isBuild=name==='build'
  const payload=name==='rite'?(packRite(data)||packRite(unpackRite(data))):isBuild?{bp:normalizeBuildBlueprint(data&&data.bp)}:data
  events.push({step:steps,day:t.day,sequence:events.length,type:clean(name),data:clean(payload)})
 }
 function downloadJSON(t){
  ensureControlSync()
  return save(JSON.stringify({metadata:{format:'TideStudy/2',created,seed,steps,dt:DT,secondsPerDay:6,
   sampled:'每日开始，首日为干预前。final 为导出瞬间。',control:'同种子、无外部干预、不接纳或返还祭品',
   powerOrder:powers,elementPowers:ARTS,rankThresholds:rites,jobOrder:t.jobNames,stageOrder:t.society?ERAS:stages,relicOrder:gifts,eventTiming:'step 为指令前已完成的 tick 数，同一步按 sequence 顺序执行'},
   events,rows,final:sample(t,true),society:t.society,...(t.field?{field:t.field}:{}),...(t.errands?{errands:t.errands}:{}),...(t.knowledge?{knowledge:t.knowledge,goods:GOODS}:{}),
   ...(t.npcStatus?.dynamic?{decisions:{...t.npcStatus}}:{} ),...(t.family?{family:familyWithStats(t,familySummary(t,true))}:{}),sanctum:t.sanctum,projects:projectView(t,true),
   threats:t.war.units.filter(u=>!u.dead).map(u=>({id:u.id,name:u.name,kind:u.kind,hp:u.hp,maxHp:u.maxHp,longitude:u.x,latitude:u.y,retreating:u.retreat})),
   residents:t.people.map(p=>({id:p.i,...t.profile(p.i),defending:!!p.defending,longitude:p.x,latitude:p.y,jobSkills:p.skills,remainingSeconds:Math.max(0,p.until-t.time)}))},null,2),'json',seed)
 }
 function downloadCSV(t){
  ensureControlSync()
  const groups=['treatment','control']
  const lines=[['种子','天','步','采样点',...['实验','对照'].flatMap(g=>keys.map(k=>g+'_'+fields[k]))]]
  const append=(row,what)=>lines.push([seed,row.day,row.step,what,...groups.flatMap(g=>keys.map(k=>k.split('.').reduce((x,y)=>x?.[y],row[g])))])
  for(const row of rows)append(row,'日初')
  const last=sample(t)
  if(JSON.stringify(rows.at(-1))!==JSON.stringify(last))append(last,'导出时')
  return save('\ufeff'+lines.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n','csv',seed)
 }
 function* run(t){
  const total=steps,commands=events.slice(),reference=metrics(t),copy=new Tribe(seed,mode,useFamily,useLineage)
  let next=0,valid=true
  for(let n=0;n<=total;n++){
   while(next<commands.length&&commands[next].step===n){if(enact(copy,commands[next++])===false){valid=false;break}}
   if(!valid)break
   if(n<total)copy.tick(DT)
   if(n%180===179)yield
  }
  return {ok:valid&&next===commands.length&&metrics(copy)===reference,day:copy.day,steps:total}
 }
 function replay(t){const it=run(t);let x;do{x=it.next()}while(!x.done);return x.value}
 async function replayAsync(t){
  const it=run(t);let x
  while(!(x=it.next()).done)await new Promise(r=>setTimeout(r,0))
  return x.value
 }
 return {seed,withFamily:useFamily,withLineage:useLineage,step,record,downloadJSON,downloadCSV,control,rows,events,replay,replayAsync,syncControl,dispose,
  get steps(){return steps},
  get controlProgress(){const target=steps;if(target<=0)return 1;const done=useWorker?Math.min(target,workerStep):Math.min(target,controlStep);return Math.max(0,Math.min(1,done/target))}}
}
