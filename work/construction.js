// 建筑工程：真实构件搬运、逐件安装、阶段推进与完工长期加成。
// 只负责工程本身；不导入 sim.js，导航与资源均由外部注入的 t 提供。
import {workPlan,completedEffect,resolveSize} from './workspec.js'
import {boost as riteBoost} from './sanctum.js'
import {award, eraLevel, unlockReason} from './worldItems.js'
import {supplySetup,crewAction,crewDest,returnSupply,advanceCrew,crewCounters} from './siteCrew.js'
import {normalizeBlueprint,costOf,siteFor} from './blueprint.js'
import {partsFor} from './joinery.js'
import {newElementState,tickElements} from './elements.js'
import {stepResident,clearNav,resolveOutside,inland,isOpenSpot} from './navigation.js'
import {efficiency} from './evolution.js'

const SOURCES={woodlot:[-.12,.77],camp:[-.14,.42],quarry:[.24,.50]}
const TARGET_WORKERS=8
const AUX_LIMIT=3
const refillProjects=new WeakSet()
function crewTarget(t){
 if(!t?.society)return TARGET_WORKERS
 const count=Array.isArray(t.people)?t.people.length:Math.max(0,Number(t.count)||0)
 if(count<=0)return 0
 if(count===1)return 1
 const early=eraLevel(t)<=1
 const share=Math.max(1,Math.floor(count*(early?.2:.25)))
 const cap=early?Math.min(6,TARGET_WORKERS):TARGET_WORKERS
 return Math.max(1,Math.min(cap,share,count-1))
}
const MAX_INSTALLERS=3
const PLACE_TIME=1.35
const FINISH_PLACE_TIME=2.0
const EPS=1e-5
function findProject(t,id){
 if(!t||!Array.isArray(t.projects))return null
 for(const pr of t.projects)if(pr&&pr.id===id)return pr
 return null
}
function activeProject(t){
 if(!t||!Array.isArray(t.projects))return null
 for(const pr of t.projects)if(pr&&!pr.completed)return pr
 return null
}
function refreshWorkers(t){
 const counts=[0,0,0,0,0]
 for(const p of t.people)if(p.job>=0&&p.job<5)counts[p.job]++
 t.workers=counts
}
function refreshProjectWorkers(t){
 if(!t||!Array.isArray(t.projects))return
 for(const pr of t.projects){
  if(!pr)continue
  let n=0
  for(const p of t.people)if(p.buildId===pr.id)n++
  pr.workers=n
 }
}
function updatePhase(pr){
 if(pr.completed){pr.phase='complete';return}
 const parts=Array.isArray(pr.parts)?pr.parts:[]
 let started=pr.progress>0||pr.delivered>EPS||pr.trips>0
 if(!started){
  for(const p of parts)if(p&&(p.status==='stocked'||p.status==='placing'||p.status==='installed')){started=true;break}
 }
 if(!started){pr.phase='gather';return}
 let current=null
 for(const p of parts)if(p&&p.status!=='installed'){current=p;break}
 if(!current)current=parts.length?parts[parts.length-1]:null
 if(pr.bp&&pr.bp.building==='free'){
  const stage=current&&Number.isInteger(current.stage)?current.stage:0
  if(stage<=0)pr.phase='foundation'
  else if(stage<=4)pr.phase='frame'
  else pr.phase='roof'
  return
 }
 const kind=current&&current.kind
 if(kind==='foundation')pr.phase='foundation'
 else if(kind==='post'||kind==='beam')pr.phase='frame'
 else if(kind==='roof'||kind==='finish')pr.phase='roof'
 else pr.phase='frame'
}
function gateOf(part){
 const kind=part&&part.kind
 const floor=part&&part.floor>=2?2:1
 if(kind==='foundation')return 0
 if(kind==='post')return floor===2?3:1
 if(kind==='beam')return floor===2?4:2
 if(kind==='roof')return 5
 if(kind==='finish')return 6
 if(kind==='form')return Math.max(0,Math.min(6,Number.isInteger(part&&part.stage)?part.stage:0))
 return Math.max(0,Math.min(6,Number.isInteger(part?.stage)?part.stage:5))
}
function findPart(pr,id){
 if(!pr||!Array.isArray(pr.parts))return null
 for(const part of pr.parts)if(part&&part.id===id)return part
 return null
}
function partIndex(pr,id){
 if(!pr||!Array.isArray(pr.parts))return -1
 for(let i=0;i<pr.parts.length;i++)if(pr.parts[i]&&pr.parts[i].id===id)return i
 return -1
}
function stockWorld(pr,stock){
 return [pr.x+stock[0]/Math.cos(pr.y),pr.y-stock[2]]
}
function partWorld(pr,part){
 const x=Number(part&&part.x)||0,z=Number(part&&part.z)||0
 return [pr.x+x/Math.cos(pr.y),pr.y-z]
}
function facePart(pr,p,part){
 const wp=partWorld(pr,part)
 const fx=wp[0]-p.x,fy=wp[1]-p.y
 if(fx*fx+fy*fy>1e-12)p.ang=Math.atan2(fx,-fy)
}
function makeStock(pr,part,idx){
 const x=Number(part.x)||0,z=Number(part.z)||0
 let baseAng=Math.atan2(z,x)
 if(Math.hypot(x,z)<1e-4)baseAng=idx*2.39996
 // Free-form objects can be concentric. Reserve separate storage bays on the approach
 // instead of putting every layer in the same spot behind the building.
 if(part.kind==='form'){
  baseAng=({stone:2.96,timber:1.04,tile:2.26,bronze:.36}[part.material]||0)+(idx%3-1)*.243
 }
 const ring=part.kind==='form'?.081:.076+(idx%4)*.002
 for(let k=0;k<26;k++){
  const off=k===0?0:(k%2?1:-1)*Math.ceil(k/2)*.24
  const ang=baseAng+off
  for(const r of [ring,ring+.004]){
   const sx=Math.cos(ang)*r,sz=Math.sin(ang)*r
   const wx=pr.x+sx/Math.cos(pr.y),wy=pr.y-sz
   if(inland(wx,wy,.02)&&isOpenSpot(wx,wy,.019,.004))return [sx,0,sz]
  }
 }
 const sx=Math.cos(baseAng)*.078,sz=Math.sin(baseAng)*.078
 return [sx,0,sz]
}
function sourceFor(part){
 if(part.material==='timber')return SOURCES.woodlot
 if(part.material==='stone')return SOURCES.quarry
 return SOURCES.camp
}
function sourcePoint(pr,p,part){
 const src=sourceFor(part)
 const a=p.i*2.39996+pr.id*.71
 const r=part.material==='timber'?.028:.04
 return resolveOutside(src[0]+Math.cos(a)*r,src[1]+Math.sin(a)*r,'r',.006,.02)
}
function workPoint(pr,p){
 const a=p.i*2.39996+pr.id*1.37
 const r=.08+(p.i%3)*.001
 return resolveOutside(pr.x+Math.cos(a)*r,pr.y+Math.sin(a)*r,'r',.003,.02)
}
function clearTaskFields(p){
 p.partId=null
 p.partRole=null
 p.haulKind=null
 p.carry=false
 p.haulLog=false
 p.buildLoad=0
 p.delivery=null
 p.walk=false
 clearNav(p)
}

function recruitInitial(t,pr){
 const free=t.people.filter(p=>p.until<=t.time&&!p.outing&&!p.errand&&!p.buildId&&!p.buildAux&&!p.defending)
 free.sort((a,b)=>{
  const ja=a.job===2?1:0,jb=b.job===2?1:0
  if(ja!==jb)return jb-ja
  const a4=a.job===4?-1:0,b4=b.job===4?-1:0
  if(a4!==b4)return b4-a4
  const sa=a.skills[2]+(a.preferred===2?18:0)+(a.trait===2?9:0)
  const sb=b.skills[2]+(b.preferred===2?18:0)+(b.trait===2?9:0)
  if(sb!==sa)return sb-sa
  return a.i-b.i
 })
 const take=Math.min(crewTarget(t),free.length)
 for(let k=0;k<take;k++){
  const p=free[k]
  p.job=2
  p.buildId=pr.id
  p.until=0
  p.spot=null
  p.buildState='idle'
  p.buildSource=null
  clearTaskFields(p)
  pr.roster.push(p.i)
 }
}

function recruitRoster(t,pr){
 if(pr.completed||!Array.isArray(pr.roster))return
 let active=0
 for(const p of t.people)if(p.buildId===pr.id)active++
 const target=crewTarget(t)
 if(active>=target)return
 for(const id of pr.roster){
  if(active>=target)break
  const p=t.people[id]
  if(!p||p.outing||p.errand||p.buildId||p.buildAux||p.defending)continue
  if(p.until>t.time)continue
  if(p.job!==0&&p.job!==2&&p.job!==-1)continue
  p.job=2
  p.buildId=pr.id
  p.until=0
  p.spot=null
  p.buildState='idle'
  p.buildSource=null
  clearTaskFields(p)
  active++
 }
 // 老逝或迁出后原工班可能断层，需要从其余族人补位，避免工程无人接班。
 if(active<target&&(t.family?.lineage===true||refillProjects.has(pr))){
  const candidates=t.people.filter(p=>p&&!p.outing&&!p.errand&&!p.buildId&&!p.buildAux&&!p.defending&&p.until<=t.time)
  candidates.sort((a,b)=>{
   const ja=a.job===2?1:0,jb=b.job===2?1:0
   if(ja!==jb)return jb-ja
   const sa=(a.skills?.[2]||0)+(a.preferred===2?18:0)+(a.trait===2?9:0)
   const sb=(b.skills?.[2]||0)+(b.preferred===2?18:0)+(b.trait===2?9:0)
   if(sb!==sa)return sb-sa
   return a.i-b.i
  })
  for(const p of candidates){
   if(active>=target)break
   p.job=2
   p.buildId=pr.id
   p.until=0
   p.spot=null
   p.buildState='idle'
   p.buildSource=null
   clearTaskFields(p)
   if(!pr.roster.includes(p.i))pr.roster.push(p.i)
   active++
  }
 }
}

function revertPlacedAfter(t,pr,p,idx){
 // 较早构件被撤回时，后续已开始安装的构件一并退回堆料，保证不悬空、不倒序。
 for(const q of t.people){
  if(q===p||!q.buildId||q.buildId!==pr.id||!q.partRole)continue
  if(q.partRole!=='placeToStock'&&q.partRole!=='placing')continue
  const qi=partIndex(pr,q.partId)
  if(qi<idx)continue
  const qp=pr.parts[qi]
  if(qp&&qp.status!=='installed'&&qp.installer===q.i){
   qp.status='stocked'
   qp.lift=0
   qp.installer=null
   qp.placingStartedAt=null
  }
  q.partId=null
  q.partRole=null
  q.haulKind=null
  q.walk=false
  clearNav(q)
 }
}

function releasePart(t,pr,p){
 if(pr?.plan){returnSupply(pr,p,t);return}
 if(!pr||!Array.isArray(pr.parts)||!p.partId||!p.partRole)return
 const idx=partIndex(pr,p.partId)
 if(idx<0)return
 const part=pr.parts[idx]
 if(p.partRole==='toSource'||p.partRole==='toStock'){
  if(part&&part.worker===p.i&&(part.status==='carrying'||part.status==='waiting')){
   part.status='waiting'
   part.worker=null
   part.deliveredAt=null
  }
 }else if(p.partRole==='placeToStock'||p.partRole==='placing'){
  if(part&&part.status!=='installed'&&part.installer===p.i){
   part.status='stocked'
   part.lift=0
   part.installer=null
   part.placingStartedAt=null
   revertPlacedAfter(t,pr,p,idx)
  }
 }
}

function detachBuilder(t,p,pr,refund=true){
 releasePart(t,pr,p)
 const load=Math.max(0,p.buildLoad||0)
 if(refund&&load>0){
  if(pr)pr.inTransit=Math.max(0,pr.inTransit-load)
  t.wood=Math.min(9999,t.wood+load)
 }
 p.buildId=0
 p.haulLog=false
 p.carry=false
 p.buildLoad=0
 p.delivery=null
 p.buildState=null
 p.buildSource=null
 p.partId=null
 p.partRole=null
 p.haulKind=null
 p.walk=false
 clearNav(p)
}

function stackDeliveries(pr){
 if(pr.bp.building!=='free')return
 const heights=new Map()
 for(const item of pr.parts){
  if(item.status!=='stocked')continue
  const key=item.stock[0]
  item.stock[1]=heights.get(key)||0
  heights.set(key,item.stock[1]+({stone:.0115,timber:.0085,tile:.0044,bronze:.0086}[item.material]))
 }
}
function updatePlacementProgress(pr){
 if(!Array.isArray(pr.parts))return
 let n=0
 for(const part of pr.parts)if(part&&part.status==='installed')n++
 pr.placed=n
 pr.progress=pr.parts.length>0?n/pr.parts.length:0
 if(pr.plan&&n<pr.parts.length)pr.progress=Math.min(.99,pr.progress*.55+(pr.trips*.25+pr.transfers*.20)/pr.plan.loads)
 updatePhase(pr)
}

export function initConstruction(t){
 if(!Array.isArray(t.projects))t.projects=[]
}

export function startProject(t,raw){
 if(t.wild)return {ok:false,msg:'先取火、搭窝，打制出能切削木料的石片。'}
 if(!Array.isArray(t.projects))t.projects=[]
 let bp=normalizeBlueprint(raw)
 // 档位与实测尺寸随蓝图一同记录。没有规格的早期纪年仍走原始时间表。
 if(bp&&(bp.size||bp.benefits)){
  const r=((Math.imul((t.seed||0)+1,1664525)+Math.round(t.time*30)*2654435761+1013904223)>>>0)/4294967296
  bp=resolveSize(bp,'auto',()=>r)
 }
 if(!bp)return {ok:false,msg:'蓝图无效，无法开工。'}
 // 自定义 AI 建造始终开放；常规蓝图仅按文明阶段校验主材。
 if(t?.society&&bp.building!=='free'){
  const why=unlockReason(t,bp.material)
  if(why)return {ok:false,msg:why}
 }
 if(t.projects.some(pr=>pr&&!pr.completed))return {ok:false,msg:'已有工程在建，请等待完成。'}
 const loc=siteFor(t,bp)
 if(!loc)return {ok:false,msg:'没有可用的工地。'}
 const totalWood=costOf(bp)
 if(!Number.isInteger(totalWood)||totalWood<0)return {ok:false,msg:'木料预算无效。'}
 const rawParts=partsFor(bp)
 if(!Array.isArray(rawParts)||!rawParts.length)return {ok:false,msg:'建筑构件图无效，无法开工。'}
 const id=(t.projects.reduce((m,pr)=>Math.max(m,pr?.id||0),0))+1
 const pr={
  id,bp,site:loc.site,x:loc.x,y:loc.y,totalWood,
  delivered:0,inTransit:0,workers:0,progress:0,phase:'gather',completed:false,
  elementState:newElementState(bp.building==='free'?{...bp,material:totalWood?'wood':'stone'}:bp),startedAt:t.time,finishedAt:null,
  parts:[],placed:0,roster:[]
 }
 const parts=rawParts.map((o,idx)=>{
  const part={...o,
   status:'waiting',worker:null,installedBy:null,deliveredAt:null,installedAt:null,
   lift:0,stock:makeStock(pr,o,idx),installer:null,placingStartedAt:null}
  return part
 })
 let timberCount=0
 for(const part of parts)if(part.material==='timber')timberCount++
 const woodShare=timberCount>0?totalWood/timberCount:0
 for(const part of parts)part.woodCost=part.material==='timber'?woodShare:0
 pr.parts=parts
 if(bp.size){
  const {plan,jobs}=workPlan(bp,parts,loc.site)
  pr.plan=plan
  supplySetup(pr,jobs)
 }
 t.projects.push(pr)
 recruitInitial(t,pr)
 refreshProjectWorkers(t)
 refreshWorkers(t)
 const msg=pr.plan?'开工「'+bp.name+'」 · '+pr.plan.label+' '+pr.plan.scale+'× · '+pr.plan.loads+' 趟 · 木料 '+totalWood:
  '开始建造「'+bp.name+'」，需木料 '+totalWood+'，共 '+parts.length+' 件构件。'
 if(typeof t.log==='function')t.log(msg)
 return {ok:true,msg,project:pr}
}

export function onPlayerDirect(t,members){
 if(!Array.isArray(members)||!members.length)return
 let touched=false
 for(const p of members){
  if(p.buildId){
   const pr=findProject(t,p.buildId)
   detachBuilder(t,p,pr,true)
   touched=true
  }
  if(p.buildAux){p.buildAux=0;touched=true}
 }
 if(touched){
  refreshProjectWorkers(t)
  refreshWorkers(t)
 }
}

export function reindexConstruction(t,map,processed){
 if(!t||!Array.isArray(t.projects)||!Array.isArray(map))return
 const lookup=v=>Number.isInteger(v)&&v>=0&&v<map.length?map[v]:-1
 const seenShipments=processed instanceof Set?processed:new Set()
 for(const pr of t.projects){
  if(!pr)continue
  if(Array.isArray(pr.roster)){
   const next=[],seen=new Set()
   for(const id of pr.roster){
    if(!Number.isInteger(id)||id<0)continue
    const ni=lookup(id)
    if(ni<0||seen.has(ni))continue
    seen.add(ni);next.push(ni)
   }
   pr.roster=next
  }
  if(!Array.isArray(pr.parts))continue
  for(const part of pr.parts){
   if(!part)continue
   if(Number.isInteger(part.worker)&&part.worker>=0){
    const nw=lookup(part.worker)
    if(nw>=0)part.worker=nw
    else if(part.status==='waiting'||part.status==='carrying'){
     if(part.status==='carrying')part.status='waiting'
     part.worker=null
    }else part.worker=-1
   }
   if(Number.isInteger(part.active)&&part.active>=0){
    const na=lookup(part.active)
    if(na>=0)part.active=na
    else if(part.status==='installed')part.active=-1
    else{
     part.active=null
     if(part.status==='carrying')part.status=part.supply&&part.supply.length===part.loadCount?'stocked':'waiting'
    }
   }
   if(Number.isInteger(part.installer)&&part.installer>=0){
    const ni=lookup(part.installer)
    if(ni>=0)part.installer=ni
    else if(part.status==='installed'){
     part.installer=-1
     part.lift=1
    }else{
     part.installer=null;part.lift=0;part.placingStartedAt=null;part.rigStart=null
     if(part.status==='placing')part.status=part.supply&&part.supply.length===part.loadCount?'stocked':'waiting'
    }
   }
   if(Number.isInteger(part.installedBy)&&part.installedBy>=0){
    const nb=lookup(part.installedBy)
    part.installedBy=nb>=0?nb:-1
   }
   if(Array.isArray(part.supply))for(const leg of part.supply){
    if(!leg||seenShipments.has(leg))continue
    seenShipments.add(leg)
    if(Number.isInteger(leg.worker)&&leg.worker>=0){
     const nw=lookup(leg.worker)
     leg.worker=nw>=0?nw:-1
    }
    if(Number.isInteger(leg.porter)&&leg.porter>=0){
     const np=lookup(leg.porter)
     leg.porter=np>=0?np:-1
    }
   }
  }
 }
 refreshProjectWorkers(t)
 refreshWorkers(t)
 const pr=activeProject(t)
 if(pr){
  refillProjects.add(pr)
  recruitRoster(t,pr)
  refreshProjectWorkers(t)
  refreshWorkers(t)
 }
}

export function projectDest(t,p){
 if(!p||!p.buildId)return null
 const pr=findProject(t,p.buildId)
 if(!pr||pr.completed)return null
 if(pr.plan)return crewDest(pr,p)
 if(p.partRole){
  const part=findPart(pr,p.partId)
  if(part){
   if(p.partRole==='toSource')return sourcePoint(pr,p,part)
   if(p.partRole==='toStock')return p.delivery||stockWorld(pr,part.stock)
   if(p.partRole==='placeToStock')return stockWorld(pr,part.stock)
   if(p.partRole==='placing')return [p.x,p.y]
  }
 }
 return workPoint(pr,p)
}

export function projectProfileAction(t,p){
 if(!p)return null
 if(p.buildId){
  const pr=findProject(t,p.buildId)
  if(pr){
   if(pr.plan)return crewAction(pr,p)
   if(p.carry||p.haulLog)return '运送'+({timber:'木料',tile:'瓦片',bronze:'铜件',stone:'石料'}[p.haulKind]||'建材')+'到「'+pr.bp.name+'」'
   if(p.partRole==='placeToStock'||p.partRole==='placing'){
    const label={gather:'筹备',foundation:'筑基',frame:'立架',roof:'封顶'}[pr.phase]||'施工'
    return label+'「'+pr.bp.name+'」'
   }
   if(p.partRole==='toSource'||p.partRole==='toStock'){
    return '为「'+pr.bp.name+'」搬运'+({timber:'木料',stone:'石料',tile:'瓦件',bronze:'铜饰'}[p.haulKind]||'构件')
   }
   return '为「'+pr.bp.name+'」搬运木料'
  }
 }
 if(p.buildAux){
  const pr=findProject(t,p.buildAux)
  if(pr)return '为「'+pr.bp.name+'」伐木备料'
 }
 return null
}

export function shieldProjectWorkers(t){
 if(!t||!Array.isArray(t.projects)||!t.projects.length)return null
 let list=null
 for(const p of t.people){
  if((p.buildId||p.buildAux)&&p.until<=t.time){
   if(!list)list=[]
   list.push([p,p.until])
   p.until=t.time+1
  }
 }
 return list
}
export function restoreProjectWorkers(list){
 if(!list)return
 for(const [p,u] of list)p.until=u
}

function syncRoster(t,pr,dt){
 for(const p of t.people){
  if(p.buildId){
   const owner=findProject(t,p.buildId)
   if(!owner||owner.completed||owner.id!==pr.id||p.job!==2||p.until>t.time){
    detachBuilder(t,p,owner,true)
   }
  }
  if(p.buildAux){
   const owner=findProject(t,p.buildAux)
   if(!owner||owner.completed||owner.id!==pr.id||p.job!==1||p.until>t.time)p.buildAux=0
  }
 }
}
function releaseAux(t,pr){
 let released=false
 for(const p of t.people)if(p.buildAux===pr.id){p.buildAux=0;released=true}
 if(released&&typeof t.redistribute==='function')t.redistribute()
}
function syncAux(t,pr){
 const need=pr.totalWood-pr.delivered-pr.inTransit
 let auxCount=0
 for(const p of t.people)if(p.buildAux===pr.id)auxCount++
 let active=0
 for(const p of t.people)if(p.buildId===pr.id)active++
 if(need<=EPS||active===0){
  if(auxCount)releaseAux(t,pr)
  return
 }
 const count=Array.isArray(t.people)?t.people.length:Math.max(0,Number(t.count)||0)
 const auxLimit=t?.society?Math.max(1,Math.min(AUX_LIMIT,Math.floor(count*.05))):AUX_LIMIT
 if(t.wood<.75&&auxCount<auxLimit){
  const candidates=t.people.filter(p=>p.until<=t.time&&!p.outing&&!p.errand&&!p.buildId&&!p.buildAux&&p.job!==1&&p.job!==4&&!p.defending)
  candidates.sort((a,b)=>{
   const sa=(a.job===2?20:0)+(a.skills[1]||0)*.2+(a.preferred===1?8:0)
   const sb=(b.job===2?20:0)+(b.skills[1]||0)*.2+(b.preferred===1?8:0)
   if(sb!==sa)return sb-sa
   return a.i-b.i
  })
  const add=Math.min(auxLimit-auxCount,candidates.length)
  for(let k=0;k<add;k++){
   const p=candidates[k]
   p.job=1
   p.buildAux=pr.id
   p.carry=false
   p.delivery=null
   p.spot=null
   p.walk=false
   clearNav(p)
  }
  if(add)refreshWorkers(t)
 }
}

export function tickConstruction(t,dt){
 if(!t||!Array.isArray(t.projects)||!t.projects.length)return
 const rain=!!(t.season&&t.season.id==='rain')||!!(t.buff&&t.buff[0]>0)
 const dry=!!t.dry
 for(const pr of t.projects){
  if(!pr)continue
  const wind=.2+.18*Math.sin(t.time*.37+pr.id*1.7)
  tickElements(pr,dt,{rain,dry,wind})
  if(!pr.completed)updatePlacementProgress(pr)
 }
 const pr=activeProject(t)
 if(pr){
  syncRoster(t,pr,dt)
  syncAux(t,pr)
  recruitRoster(t,pr)
  updatePlacementProgress(pr)
  refreshProjectWorkers(t)
 }
}

function findInstallable(pr,t){
 if(!Array.isArray(pr.parts))return -1
 for(let k=0;k<pr.parts.length;k++){
  const part=pr.parts[k]
  if(!part||part.status==='installed')continue
  if((part.status==='placing')||(part.status==='stocked'&&part.installer!=null))continue
  if(part.status!=='stocked'||part.installer!=null)return -1
  const g=gateOf(part)
  const strict=part.kind==='form'
  for(let j=0;j<k;j++){
   const q=pr.parts[j]
   if(!q)continue
   if(strict){
    if(q.status!=='installed')return -1
    continue
   }
   const qg=gateOf(q)
   if(qg<g){
    if(q.status!=='installed')return -1
   }else if(qg===g){
    if(q.status==='installed'||q.status==='placing')continue
    if(q.status==='stocked'&&q.installer!=null)continue
    return -1
   }else return -1
  }
  return k
 }
 return -1
}

function canBeginPlace(pr,k){
 const part=pr.parts[k]
 if(!part)return false
 const g=gateOf(part)
 const strict=part.kind==='form'
 for(let j=0;j<k;j++){
  const q=pr.parts[j]
  if(!q)continue
  if(strict){
   if(q.status!=='installed')return false
   continue
  }
  const qg=gateOf(q)
  if(qg<g){
   if(q.status!=='installed')return false
  }else if(qg===g){
   if(q.status==='installed'||q.status==='placing')continue
   return false
  }else return false
 }
 return true
}

function assignTask(t,p,pr){
 let installers=0
 for(const q of t.people){
  if(q.buildId===pr.id&&(q.partRole==='placeToStock'||q.partRole==='placing'))installers++
 }
 const crewLimit=Math.min(MAX_INSTALLERS,Math.max(1,Math.ceil((pr.workers||0)/2)))
 if(installers<crewLimit){
  const k=findInstallable(pr,t)
  if(k>=0){
   const part=pr.parts[k]
   part.installer=p.i
   p.partId=part.id
   p.haulKind=part.material
   p.partRole='placeToStock'
   p.buildState='work'
   p.carry=false
   p.haulLog=false
   p.buildLoad=0
   p.delivery=null
   clearNav(p)
   return true
  }
 }
 const limit=pr.bp.building==='free'?Math.min(pr.parts.length,pr.placed+14):pr.parts.length
 for(let row=0;row<limit;row++){
  const part=pr.parts[row]
  if(!part||part.status!=='waiting')continue
  if(part.worker!==null&&part.worker!==undefined)continue
  part.status='carrying'
  part.worker=p.i
  p.partId=part.id
  p.haulKind=part.material
  p.partRole='toSource'
  p.buildState='fetch'
  p.carry=false
  p.haulLog=false
  p.buildLoad=0
  p.delivery=null
  clearNav(p)
  return true
 }
 return false
}

function runTask(t,p,pr,dt,step){
 const part=findPart(pr,p.partId)
 if(!part){clearTaskFields(p);return true}
 if(p.partRole==='toSource'){
  if(part.status!=='carrying'||part.worker!==p.i){clearTaskFields(p);return true}
  if(p.carry){p.carry=false;p.haulLog=false;p.buildLoad=0;clearNav(p)}
  const src=sourcePoint(pr,p,part)
  const len=stepResident(p,src[0],src[1],step,true)
  p.walk=len>=.012
  if(len<.02){
   p.walk=false
   let load=0
   if(part.material==='timber'){
    const need=part.woodCost||0
    if(t.wood+1e-9<need)return true
    load=need
    t.wood=Math.max(0,t.wood-load)
    pr.inTransit+=load
   }
   p.buildLoad=load
   p.carry=true
   p.haulLog=true
   p.delivery=stockWorld(pr,part.stock)
   p.partRole='toStock'
   clearNav(p)
   p.walk=true
   p.ang=Math.atan2(p.delivery[0]-p.x,-(p.delivery[1]-p.y))
  }
  return true
 }
 if(p.partRole==='toStock'){
  if(part.status!=='carrying'||part.worker!==p.i){clearTaskFields(p);return true}
  const dest=p.delivery||stockWorld(pr,part.stock)
  const len=stepResident(p,dest[0],dest[1],step,true)
  p.walk=len>=.012
  if(len<.012){
   const load=Math.max(0,p.buildLoad||0)
   if(load>0){
    pr.inTransit=Math.max(0,pr.inTransit-load)
    pr.delivered=Math.min(pr.totalWood,pr.delivered+load)
   }
   part.status='stocked'
   part.deliveredAt=t.time
   p.buildLoad=0
   p.carry=false
   p.haulLog=false
   p.delivery=null
   p.walk=false
   p.partId=null
   p.partRole=null
   p.haulKind=null
   p.buildState='idle'
   clearNav(p)
  }
  return true
 }
 if(p.partRole==='placeToStock'){
  if(part.status==='installed'||part.installer!==p.i){clearTaskFields(p);return true}
  const dest=stockWorld(pr,part.stock)
  const len=stepResident(p,dest[0],dest[1],step,true)
  p.walk=len>=.012
  if(len<.02){
   p.walk=false
   const idx=partIndex(pr,part.id)
   if(idx<0||!canBeginPlace(pr,idx))return true
   facePart(pr,p,part)
   part.status='placing'
   part.lift=0
   part.placingStartedAt=t.time
   part.forgeWork=0
   p.partRole='placing'
   clearNav(p)
  }
  return true
 }
 if(p.partRole==='placing'){
  if(part.status!=='placing'||part.installer!==p.i){clearTaskFields(p);return true}
  p.walk=false
  facePart(pr,p,part)
  const dur=part.kind==='finish'?FINISH_PLACE_TIME:PLACE_TIME
  part.forgeWork=(part.forgeWork||0)+dt*riteBoost(t,'fire')
  const lift=Math.min(1,Math.max(0,(t.time-part.placingStartedAt+part.forgeWork)/dur))
  part.lift=lift
  if(lift>=1-1e-9){
   part.lift=1
   part.status='installed'
   part.installedBy=p.i
   part.installedAt=t.time
   part.installer=p.i
   p.skills[2]=Math.min(100,p.skills[2]+dt*(p.trait===2?1.03:.67)*(t.policyId==='apprentice'?2:1))
   p.partId=null
   p.partRole=null
   p.haulKind=null
   p.buildState='idle'
   p.walk=false
   clearNav(p)
   updatePlacementProgress(pr)
  }
  return true
 }
 clearTaskFields(p)
 return true
}

export function stepProjectWorker(t,p,dt){
 if(!p||!p.buildId)return false
 const pr=findProject(t,p.buildId)
 if(!pr||pr.completed){
  detachBuilder(t,p,pr,true)
  return false
 }
 if(p.job!==2||p.until>t.time){
  detachBuilder(t,p,pr,true)
  return false
 }
 if(p.carry&&!p.haulLog){p.carry=false;p.delivery=null;p.buildLoad=0;clearNav(p)}
 if(pr.plan)return advanceCrew(t,pr,p,dt)
 const step=dt*(1+riteBoost(t,'wind'))*(.19+.016*(p.i%4))*(p.trait===0?1.18:1)*1.15
 if(!p.partRole)assignTask(t,p,pr)
 if(!p.partRole)return true
 return runTask(t,p,pr,dt,step)
}

export function finishConstruction(t){
 if(!t||!Array.isArray(t.projects)||!t.projects.length)return
 const pr=activeProject(t)
 if(!pr)return
 updatePlacementProgress(pr)
 if(pr.plan)crewCounters(t,pr)
 else stackDeliveries(pr)
 const total=Array.isArray(pr.parts)?pr.parts.length:0
 const done=total>0&&(!pr.plan||(pr.trips===pr.plan.loads&&pr.transfers===pr.plan.loads))&&pr.placed===total&&pr.delivered>=pr.totalWood-1e-4&&pr.inTransit<=1e-4
 if(done){
  for(const p of t.people){
   if(p.buildId===pr.id){
    const load=Math.max(0,p.buildLoad||0)
    if(load>0){
     pr.inTransit=Math.max(0,pr.inTransit-load)
     pr.delivered=Math.min(pr.totalWood,pr.delivered+load)
    }
    detachBuilder(t,p,pr,false)
   }
   if(p.buildAux===pr.id)p.buildAux=0
  }
  pr.placed=total
  pr.progress=1
  pr.delivered=pr.totalWood
  pr.inTransit=0
  pr.phase='complete'
  pr.completed=true
  if(pr.plan?.size==='wonder')award(t,'wonder')
  pr.finishedAt=t.time
  refreshProjectWorkers(t)
  const kind=pr.bp&&pr.bp.building
  let effect
  if(pr.plan)effect=pr.plan.reward+(pr.plan.size==='wonder'?' · 灵核 +2':'')
  else if(kind==='free'){
   const el=pr.bp&&pr.bp.element
   const praise={water:'水泽润物',fire:'火照长明',earth:'厚土安基',wind:'清风绕梁',wood:'木意生春'}[el]||'巧思成真'
   effect=praise+'，日入神力 +0.2'
  }else if(kind==='temple')effect='日入神力 +0.35'
  else if(kind==='granary')effect='粮产 +12%'
  else effect='受袭损失 -10%'
  const msg='「'+pr.bp.name+'」落成，'+effect+'。'
  if(typeof t.log==='function')t.log(msg)
  if(typeof t.emit==='function')t.emit(msg,5)
  if(typeof t.redistribute==='function')t.redistribute()
  else refreshWorkers(t)
 }else{
  refreshProjectWorkers(t)
 }
}

function completedCount(t,kind){
 let n=0
 if(t&&Array.isArray(t.projects)){
  for(const pr of t.projects)if(pr&&pr.completed&&!pr.plan&&pr.bp&&pr.bp.building===kind)n++
 }
 return n
}
export function divineBonus(t){return completedEffect(t,'faith')+completedCount(t,'temple')*.35+completedCount(t,'free')*.2}
export function foodMultiplier(t){return 1+completedEffect(t,'food')+completedCount(t,'granary')*.12}
export function defenseMitigation(t){return Math.min(.9,completedEffect(t,'defense')+completedCount(t,'watchtower')*.1)}
