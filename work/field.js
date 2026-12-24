// Personal foraging trips. Decisions are recorded as inputs. Travel, harvest and
// return are driven by the same fixed simulation clock as every other worker.
import {deliveryEvent,toolEvent} from './customs.js'
import {rigFor,rigSpeed} from './assembly.js'
import {npcId} from './npcIntent.js'
import {bestTool,rememberUse} from './discovery.js'
import {extraLoad} from './actions.js'
import {traits} from './evolution.js'
import {stepResident,clearNav,safeDelivery} from './navigation.js'

const PLACES=[
 {id:'berries',name:'野莓坡',x:-.285,y:.324,stock:6,max:8,job:0,load:3,goods:'野莓',verb:'摘野莓'},
 {id:'wood',name:'倒木滩',x:-.03,y:.399,stock:7,max:9,job:1,load:3,goods:'枯枝',verb:'捡枯枝'},
 {id:'herbs',name:'石泉',x:-.026,y:.579,stock:4,max:6,job:0,load:2,goods:'药草',verb:'采药草'}
]
const label=source=>source==='model'?'个人 AI':'自主'
const findSite=(f,id)=>f.nodes.find(s=>s.id===id)
const clamp=(n,max)=>Math.min(max,Math.max(0,n))
export const TRIP_GAP=30
export function newField(){
 // The hunters bring one cured hide. It is finite camp equipment, separate
 // from the three seasonal patches. Wildlife rendering never changes stocks.
 const stores={hide:{id:'hide',name:'猎人营地',x:-.25,y:.458,stock:1,max:1,job:2,goods:'鹿皮',verb:'取下鹿皮卷',seconds:.95}}
 return {water:64,stores,nodes:PLACES.map(n=>({...n})),next:4,task:null,history:[],lastActor:-1,
   trips:0,delivered:{berries:0,wood:0,herbs:0},weather:'岩缝里渗出泉水，坡上的野莓正在成熟。'}
}

// Patches lie outside the regular food and timber workplaces. Ordinary
// production never consumes their stock, and their yields require a return trip.
export function fieldDay(t){
 const f=t.field,[berries,wood,herbs]=f.nodes
 const rain=t.season.id==='rain'||t.buff[0]>0
 const rich=t.season.id==='rich',dry=t.dry
 const forest=t.forest<40
 const change=(rain?24:dry?-18:rich?3:5)-(forest?5:0)
 f.water=clamp(f.water+change,100)
 const thirsty=f.water<28, high=f.water>=65
 const grazed=dry&&t.level<2&&berries.stock>0&&(!t.knowledge?.land||t.knowledge.land.sites.roe.stock>0)
 berries.stock=clamp(berries.stock+(thirsty||dry?0:rich?2:high||t.day%2===0?1:0)-(grazed?1:0),berries.max)
 wood.stock=clamp(wood.stock+(t.knowledge?.land&&!t.forest?0:rain?2:!forest&&t.day%2===0?1:0),wood.max)
 herbs.stock=clamp(herbs.stock+(thirsty?-1:high||rain?1:0),herbs.max)
 f.weather=rain?'雨水汇进石泉，湿地抽芽，倒木旁多了断枝。':
   thirsty?'泉眼将干，药草枯萎，野莓停止生长。':
   grazed?'旱季里，鹿群吃掉了一份野莓。':
   forest?'林木稀疏，枯枝和泉水都恢复得更慢。':
   rich?'野莓熟透，坡上每天能长出两份果子。':
   high?'石泉充盈，草药沿湿石长出新叶。':'泉水回升，坡上的野莓陆续成熟。'
}
export function fieldSummary(t){
 const f=t.field
 if(!f)return null
 const q=f.task
 return {water:f.water,weather:f.weather,hides:f.stores.hide.stock,stock:Object.fromEntries(f.nodes.map(n=>[n.id,n.stock])),
  delivered:{...f.delivered},trips:f.trips,task:q?{actor:q.actor,source:q.source,site:q.site,phase:q.phase,amount:q.amount}:null}
}
const danger=t=>t.war.units.some(u=>!u.dead&&!u.retreat&&u.hp>0)
const allowed=(t,p,n)=>p&&p.clan===t.society.player&&p.job===n.job&&p.until<=t.time&&!p.outing&&!p.errand&&
 !p.defending&&!p.buildId&&!p.buildAux&&!p.carry&&t.sanctum.smith!==p.i
const opportunity=(t,n)=>{
 const f=t.field
 if(!n.stock)return null
 if(n.id==='berries'){
  if(t.food>t.count*2.5)return t.season.id==='rich'&&n.stock===n.max?[29,'丰年野莓满枝，抢在落果前摘一捧']:null
  return t.food<t.count*.55?[100,'口粮吃紧，带回野莓充饥']:t.dry?[75,'趁鹿群来前采摘野莓']:[38,'补充口粮']
 }
 if(n.id==='wood'){
  if(t.wood>Math.max(16,t.count*.7))return t.season.id==='rain'&&n.stock===n.max?[26,'雨后枝条积满倒木，趁腐烂前带回']:null
  return t.wood<1?[95,t.wild?'缺少生火搭窝的枯枝':'补充急需的木料']:
     t.forest<40?[72,'林地稀疏，捡拾落枝代替砍伐']:[36,'给营地补些干柴']
 }
 if(t.sanctum.bag.herb>=8)return f.water>=80&&n.stock===n.max&&t.sanctum.bag.herb<990?[27,'石泉水满，正适合采下新药草']:null
 return f.water<36?[70,'泉水退去，趁草药还没枯萎去采摘']:[31,'收集石泉边的草药，留作制器']
}
export function fieldOptions(t){
 const f=t.field
 if(!f||f.task||t.time+1e-8<f.next||danger(t))return []
 const options=[],used=new Set()
 for(const n of f.nodes){
  const urgency=opportunity(t,n)
  if(!urgency)continue
  let actor=null,best=-Infinity
  for(const p of t.people){
   if(!allowed(t,p,n))continue
   // Compare normal work sites so returning from a delivery doesn't reshuffle a live offer.
   const [x,y]=p.station||[p.x,p.y]
   const score=p.skills[n.job]+(p.trait===0?7:p.trait===1?8:0)-Math.hypot(n.x-x,n.y-y)*24-
    (p.i===f.lastActor?48:0)-(used.has(p.i)?64:0)
   if(score>best){actor=p;best=score}
  }
  if(actor){
   used.add(actor.i)
   const rank=urgency[0]-(f.history[0]?.site===n.id?14:0)
   options.push({rank,site:n.id,actor:actor.i,stock:n.stock,skill:Math.floor(actor.skills[n.job]),trait:traits[actor.trait],need:urgency[1]})
  }
 }
 return options.sort((a,b)=>b.rank-a.rank).map(({rank,...o})=>o)
}
export function normalizeOuting(cmd){
 if(!cmd||typeof cmd!=='object'||Array.isArray(cmd)||Object.keys(cmd).length!==3||
    !['site','source','actor'].every(k=>Object.hasOwn(cmd,k)))return null
 const {site,source,actor}=cmd
 if(source!=='local'&&source!=='model'||!Number.isInteger(actor))return null
 if(site==='wait')return actor===-1&&source==='model'?{site,actor,source}:null
 return actor>=0&&actor<480&&PLACES.some(n=>n.id===site)?{site,actor,source}:null
}
function remember(t,entry,person){
 const f=t.field
 const record={day:t.day,...entry}
 if(t.family?.lineage===true){
  const p=person||(Number.isInteger(entry.actor)&&entry.actor>=0?t.people[entry.actor]:null)
  if(p){
   const name=typeof t.nameOf==='function'?t.nameOf(p.i):p.name
   record.actorName=String(name||p.name||'').replace(' · ',' ')
   record.actorId=p.life?.id??null
  }
 }
 f.history.unshift(record)
 if(f.history.length>16)f.history.pop()
}
// The next opportunity depends on this expedition and the world seed. Do not
// consume the main RNG stream, which also generates future residents.
function nextVisit(t,id){
 const seed=(t.seed^Math.imul(t.day+1,0x45d9f3b)^Math.imul(id+3,0x9e3779b9))>>>0
 return t.time+TRIP_GAP+(seed%25)/4
}
export function tryOuting(t,raw){
 const c=normalizeOuting(raw),f=t.field
 if(!f||!c||f.task||t.time+1e-8<f.next||danger(t))return false
 if(c.site==='wait'){
  if(!fieldOptions(t).length)return false
  f.next=nextVisit(t,c.actor)
  remember(t,{...c,result:'wait',amount:0})
  t.log('个人 AI · 这次维持原分工。')
  return true
 }
 const p=t.people[c.actor],n=findSite(f,c.site)
 const chosen=fieldOptions(t).find(o=>o.site===c.site&&o.actor===c.actor)
 if(!chosen)return false
 f.task={...c,need:chosen.need,phase:'walk',started:t.time,work:0,amount:0}
 const rig=rigFor(t,n.id)
 if(rig){f.task.rig=rig;toolEvent(t,f.task,'borrow',npcId(p))}
 f.next=nextVisit(t,c.actor)
 f.lastActor=p.i
 p.outing=n.id
 clearNav(p)
 p.walk=true
 const message=label(c.source)+' · '+t.nameOf(p.i)+' 去'+n.name+n.verb
 t.log(message+'。')
 t.emit(message,8,{silent:true})
 return true
}
export function endOuting(t,result='cancel'){
 const f=t.field,q=f?.task
 if(!q)return
 const p=t.people[q.actor],n=findSite(f,q.site)
 if(result==='home'){
  const k=n.id
  let gain=q.amount
  if(k==='herbs'){
   gain=Math.min(gain,Math.max(0,999-t.sanctum.bag.herb))
   t.sanctum.bag.herb+=gain
   t.sanctum.flow.produced.herb+=gain
  }else{
   const resource=k==='wood'?'wood':'food',j=n.job
   gain=Math.min(gain,Math.max(0,9999-t[resource]))
   t[resource]+=gain
   t.stock[j]+=gain*(j===1?2.05:1)
   t.society.activity[j]+=gain
  }
  if(gain>0)deliveryEvent(t,q,p,k)
  if(q.rig)q.rig.uses++
  f.trips++
  rememberUse(t,q.toolId,k,gain)
  f.delivered[k]+=gain
  q.amount=gain
  t.log(t.nameOf(p.i)+' 从'+n.name+'带回'+n.goods+' × '+Number(gain.toFixed(1))+'。')
 }else{
  // An interrupted load is left at the patch. It cannot be credited twice.
  n.stock=clamp(n.stock+q.amount,n.max)
  q.amount=0
 }
 toolEvent(t,q,result==='home'?'return':'interrupt',npcId(p))
 remember(t,{actor:q.actor,site:q.site,source:q.source,result,amount:q.amount,need:q.need},p)
 f.task=null
 p.outing=null;p.carry=false;p.delivery=null;p.walk=false
 clearNav(p)
}
export function fieldAction(t,p){
 const f=t.field,q=f.task,n=findSite(f,q.site)
 const detail=q.phase==='walk'?'前往'+n.name:q.phase==='gather'?n.verb:'带回'+n.goods
 return label(q.source)+' · '+detail
}
export function stepOuting(t,p,dt,step){
 const f=t.field,q=f.task,n=findSite(f,q.site)
 if(t.time-q.started>14||p.until>t.time||p.defending||p.buildId||p.buildAux||danger(t)){
  endOuting(t);return
 }
 if(q.phase==='gather'){
  q.work+=dt*rigSpeed(q,q.site)
  if(!n.stock){endOuting(t);return}
  if(q.work<3.25-p.skills[n.job]*.004)return
  q.amount=Math.min(n.load+extraLoad(t,n.id),n.stock)
  const tool=bestTool(t,n.id)
  if(tool){q.toolId=tool.id;toolEvent(t,{toolId:tool.id},'borrow',npcId(p))}
  n.stock-=q.amount
  q.phase='return'
  // Return to the camp stores, never hand off a bundle at the patch edge.
  p.carry=true;p.walk=true;p.delivery=safeDelivery(p,.135);clearNav(p)
  return
 }
 const back=q.phase==='return'
 const gx=back?p.delivery[0]:n.x,gy=back?p.delivery[1]:n.y
 const dist=stepResident(p,gx,gy,step*(back?.41:.72),true)
 p.walk=dist>.012
 if(p.walk)return
 if(back)endOuting(t,'home')
 else q.phase='gather'
}

