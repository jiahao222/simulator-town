// 施工中的每一包材料经过产地、料场、工位三处，移动依赖居民导航。
// 调走工人只退回其当前尚未交付的载荷，已抵达工位的材料留在现场。
import {issueLoad,settleLoad} from './worldItems.js'
import {boost} from './sanctum.js'
import {stepResident,clearNav,resolveOutside,inland,isOpenSpot} from './navigation.js'
import {completedEffect} from './workspec.js'
const sources={timber:[-.12,.77],stone:[.24,.50],tile:[-.30,.37],bronze:[.255,.295]}
const matName={timber:'木料',stone:'石块',tile:'瓦片',bronze:'铜件'}
const walking=new Set(['toSource','toStock','placeToStock','toInstall','toRig'])
const twoPi=2*Math.PI
const point=(p)=>[p.x,p.y]
function local(pr,pt,h=0){return [(pt[0]-pr.x)*Math.cos(pr.y),h,pr.y-pt[1]]}
function world(pr,pt){return [pr.x+pt[0]/Math.cos(pr.y),pr.y-pt[2]]}
function yardPoint(pr,a,r,exclude=null){
 let best,score=-Infinity
 for(let k=0;k<48;k++){
  const h=a+(k%2?1:-1)*Math.ceil(k/2)*twoPi/48
  for(const delta of [0,.013,-.009,.025]){
   const len=r+delta
   const x=pr.x+Math.cos(h)*len/Math.cos(pr.y),y=pr.y-Math.sin(h)*len
   if(!inland(x,y,.021)||!isOpenSpot(x,y,.021,.005))continue
   const q=local(pr,[x,y])
   if(!exclude)return q
   const distance=Math.hypot(exclude[0]-q[0],exclude[2]-q[2])
   if(distance>.079)return q
   if(distance>score){score=distance;best=q}
  }
 }
 if(best)return best
 return local(pr,resolveOutside(pr.x+Math.cos(a)*r,pr.y-Math.sin(a)*r,'r',.006,.021))
}
export function supplySetup(pr,jobs){
 pr.trips=0;pr.transfers=0;pr.logistics={fetch:0,haul:0,stock:0,carry:0,install:0}
 const radius=Math.min(.107,Math.max(.077,Math.max(pr.plan.width,pr.plan.depth)*.5+.019))
 const slots=Array.from({length:8},(_,i)=>yardPoint(pr,(-.03+i*.40),radius+.036))
 const foot=Array.from({length:14},(_,i)=>yardPoint(pr,i*twoPi/14,radius))
 let timber=0
 for(const [idx,p] of pr.parts.entries()){
  const m=p.material
  const pile=slots[({timber:0,stone:6,tile:2,bronze:4}[m])+(idx%2)]
  const a=Math.hypot(p.x,p.z)>.006?Math.atan2(p.z,p.x):.62+idx*1.92
  const d=foot[(Math.round(a*14/twoPi)+14)%14]
  const drop=Math.hypot(pile[0]-d[0],pile[2]-d[2])>.079?d:yardPoint(pr,a,radius,pile)
  const j=jobs[idx]
  Object.assign(p,{stock:pile.slice(),drop:drop.slice(),loadCount:j.count,processTime:j.process,installTime:j.seconds,
   supply:[],atStock:0,atFoot:0,active:null,rigStart:null})
  if(m==='timber')timber+=j.count
 }
 for(const p of pr.parts)p.woodCost=p.material==='timber'?pr.totalWood/timber:0
}
function activePart(pr,p){return pr.parts[p.siteIndex]}
function face(p,dest){
 if(Math.hypot(dest[0]-p.x,dest[1]-p.y)>1e-8)p.ang=Math.atan2(dest[0]-p.x,p.y-dest[1])
}
function stage(p,role,dest,carried){
 p.partRole=role;p.actionT=0;p.siteElapsed=0;p.walk=false;p.delivery=dest
 p.buildState=role;p.haulLog=carried;p.carry=carried
 clearNav(p)
 if(dest)face(p,dest)
}
function release(p,part){
 if(part&&part.active===p.i)part.active=null
 p.partId=null;p.siteIndex=null;p.partRole=null;p.haulKind=null;p.siteLeg=null;p.actionT=0
 p.haulLog=false;p.carry=false;p.buildLoad=0;p.delivery=null;p.walk=false
 p.buildState='idle';p.shipment=null;p.siteElapsed=0
 clearNav(p)
}
export function returnSupply(pr,p,t){
 const part=activePart(pr,p)
 if(!part||part.active!==p.i)return
 if(p.siteLeg==='fetch')settleLoad(t,part.material,p.shipment,true)
 if(p.siteLeg==='transfer'){
  if(p.carry){part.atStock++;const leg=part.supply[part.atFoot];if(leg){delete leg.pickedAt;delete leg.porter;delete leg.relayDistance;delete leg.relayFrom}}
 }else if(p.siteLeg==='install'){
  if(part.status==='placing')part.atFoot=part.loadCount
  part.installer=null;part.lift=0;part.rigStart=null;part.placingStartedAt=null
 }
 part.active=null
 part.status=part.supply.length===part.loadCount?'stocked':'waiting'
 part.worker=part.supply.at(-1)?.worker??null
 // 采集中的木料由通用 detachBuilder 退还。
 p.siteIndex=null;p.actionT=0;p.siteLeg=null;p.shipment=null
}
function reserve(pr,p,k,leg){
 const part=pr.parts[k]
 part.active=p.i;p.partId=part.id;p.haulKind=part.material;p.siteIndex=k;p.siteLeg=leg
 if(leg==='install'){
  part.installer=p.i
  stage(p,'toRig',world(pr,part.drop),false)
 }else if(leg==='transfer'){
  stage(p,'placeToStock',world(pr,part.stock),false)
 }else{
  const src=sources[part.material],angle=p.i*2.39996+pr.id*.71
  const r=part.material==='timber'?.026:.033
  const pos=resolveOutside(src[0]+Math.cos(angle)*r,src[1]+Math.sin(angle)*r,'r',.006,.021)
  part.worker=p.i;part.status='carrying'
  stage(p,'toSource',pos,false)
 }
}
function ready(pr,k){
 const part=pr.parts[k]
 if(k===pr.placed)return true
 if(part.kind==='form')return false
 for(let i=0;i<k;i++)if(pr.parts[i].status!=='installed'&&pr.parts[i].stage!==part.stage)return false
 return true
}
function assign(t,pr,p){
 const n=pr.parts.length,first=pr.parts.findIndex(q=>q.status!=='installed')
 if(first===-1)return
 // 尽量让刚抬到工位的工人留在这里完成安装。先到的料可以等，不越过承重顺序。
 const limit=Math.min(n,first+12)
 let install=0
 for(let i=first;i<limit;i++)if(pr.parts[i].installer!=null&&pr.parts[i].status!=='installed')install++
 for(let i=first;i<limit;i++){
  const part=pr.parts[i]
  if(part.active!=null||part.status==='installed')continue
  if(part.atFoot===part.loadCount&&install<3&&ready(pr,i))return reserve(pr,p,i,'install')
  if(part.atStock>0&&i<first+5)return reserve(pr,p,i,'transfer')
 }
 for(let i=first;i<limit;i++){
  const part=pr.parts[i]
  if(part.active!=null||part.status==='installed'||part.supply.length>=part.loadCount)continue
  // 木材短缺时保留余力处理其他材料，避免全员守着空仓。
  if(part.material==='timber'&&part.woodCost>t.wood+1e-9)continue
  return reserve(pr,p,i,'fetch')
 }
}
export function crewAction(pr,p){
 const what=matName[p.haulKind]||'建材'
 const role={toSource:'前往产地取'+what,loading:'备料装载 · '+what,toStock:'负重运送'+what+'到堆场',
  unloading:p.siteLeg==='fetch'?'卸下'+what+'到料堆':'放下'+what+'待吊装',placeToStock:'前往料堆',
  pickup:'从料堆抬起'+what,toInstall:'抬'+what+'到安装位',toRig:'前往工位',placing:p.actionT<.55?'牵绳吊装':'锤击固定'}
 return (role[p.partRole]||'等待下一道工序')+' · '+pr.bp.name
}
export function crewDest(pr,p){return p.delivery||point(p)}
function timed(p,dt,duration){
 p.siteElapsed+=dt;p.actionT=Math.min(1,p.siteElapsed/duration)
 return p.actionT>=1
}
function finishPart(t,pr,p,part){
 part.status='installed';part.installedAt=t.time;part.installedBy=p.i;part.lift=1
 p.skills[2]=Math.min(100,p.skills[2]+.16*(p.trait===2?1.5:1)*(t.policyId==='apprentice'?2:1))
 release(p,part)
 pr.placed++
}
export function advanceCrew(t,pr,p,dt){
 if(!p.partRole)assign(t,pr,p)
 if(!p.partRole){p.walk=false;return true}
 const part=activePart(pr,p)
 if(!part||part.active!==p.i){release(p,part);return true}
 const weather=t.season?.id==='rain'?.86:1
 const skill=(.92+(p.skills?.[2]||0)*.0018)*(p.trait===2?1.09:1)
 if(walking.has(p.partRole)){
  const startX=p.x,startY=p.y
  const loaded=p.carry
  const weight={stone:.69,timber:.86,bronze:.77,tile:.9}[part.material]
  const speed=(1+boost(t,'wind'))*(.172+.009*(p.i%4))*(p.trait===0?1.12:1)*(loaded?weight*weather:1)
  const d=stepResident(p,p.delivery[0],p.delivery[1],dt*speed,true)
  const step=Math.hypot(p.x-startX,p.y-startY)
  p.walk=step>1e-7
  if(p.partRole==='toStock')p.shipment.distance+=step
  if(p.partRole==='toInstall')p.shipment.relayDistance+=step
  if(d>.007)return true
  const loc=point(p)
  if(p.partRole==='toSource'){
   const needed=part.woodCost
   if(t.wood+1e-9<needed){part.worker=part.supply.at(-1)?.worker??null;part.status='waiting';release(p,part);return true}
   t.wood=Math.max(0,t.wood-needed);pr.inTransit+=needed;p.buildLoad=needed
   p.shipment={worker:p.i,source:loc,startedAt:t.time,distance:0,wood:needed}
   issueLoad(t,part.material,p.shipment)
   stage(p,'loading',null,true)
  }else if(p.partRole==='placeToStock'){
   p.shipment=part.supply[part.atFoot]
   p.shipment.porter=p.i;p.shipment.relayFrom=loc;p.shipment.relayDistance=0;p.shipment.pickedAt=t.time
   part.atStock--;stage(p,'pickup',null,true)
  }else if(p.partRole==='toRig'){
   part.status='placing';part.placingStartedAt=t.time;part.lift=0
   part.rigStart=local(pr,loc,.009);part.atFoot=0
   stage(p,'placing',null,false)
   face(p,world(pr,[part.x,0,part.z]))
  }else stage(p,'unloading',null,true)
  return true
 }
 if(p.partRole==='loading'||p.partRole==='pickup'){
  const first=p.partRole==='loading'
  if(timed(p,dt*skill*(1+boost(t,'fire')),first?part.processTime:.47)){
   if(first)p.shipment.departedAt=t.time
   stage(p,first?'toStock':'toInstall',world(pr,first?part.stock:part.drop),true)
  }
  return true
 }
 if(p.partRole==='unloading'){
  if(!timed(p,dt,.48))return true
  const leg=p.shipment
  if(p.siteLeg==='fetch'){
   pr.inTransit=Math.max(0,pr.inTransit-p.buildLoad)
   pr.delivered=Math.min(pr.totalWood,pr.delivered+p.buildLoad)
   settleLoad(t,part.material,leg,false)
   leg.deliveredAt=t.time;leg.depot=point(p)
   part.supply.push(leg);part.atStock++;pr.trips++
   if(part.supply.length===part.loadCount)part.deliveredAt=t.time
  }else{
   leg.arrivedAt=t.time;leg.foot=point(p)
   part.atFoot++;pr.transfers++
  }
  part.status=part.supply.length===part.loadCount?'stocked':'waiting'
  const stay=part.atFoot===part.loadCount&&ready(pr,p.siteIndex)&&p.siteLeg==='transfer'
  const idx=p.siteIndex
  release(p,part)
  if(stay)reserve(pr,p,idx,'install')
  return true
 }
 if(p.partRole==='placing'){
  const buildRate=(1+boost(t,'fire'))*(1+completedEffect(t,'craft'))*(t.buff?.[1]>0?1.52:1)*(t.food<1?.65:1)
  const done=timed(p,dt*skill*weather*buildRate,part.installTime)
  part.lift=p.actionT
  if(done)finishPart(t,pr,p,part)
 }
 return true
}
export function crewCounters(t,pr){
 const s=pr.logistics
 s.fetch=0;s.haul=0;s.stock=0;s.carry=0;s.install=0
 for(const part of pr.parts)s.stock+=part.atStock
 for(const p of t.people){
  if(p.buildId!==pr.id)continue
  if(p.siteLeg==='fetch')s[(p.partRole==='toSource'||p.partRole==='loading')?'fetch':'haul']++
  else if(p.siteLeg==='transfer')s.carry++
  else if(p.siteLeg==='install')s.install++
 }
}

