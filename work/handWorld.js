import {method} from './practice.js'
import {releasePlan,releaseSpec} from './wildlife.js'
import {contact,materialView} from './matter.js'
import {inventory} from './atoms.js'
// Spatial actions are stored in integer centimetres in the camp frame, never in headset coordinates.
import {blessings,divinePlan,powerView} from './divinity.js'
import {clearNav,isOpenSpot,stepResident} from './navigation.js'
import {npcId} from './npcIntent.js'
import {signal} from './customs.js'
import {strikeInside} from './conflict.js'

const unit=5200, limit=1120
// Weather reaches the exposed rim, beyond the safe walking / placement area.
export const weather={planetSpan:110585,rain:{radius:242,span:1490,ops:['wet','refill','grow','quench','witness']},
 bolt:{radius:242,span:1490,ops:['flash','strike','fell','witness']}}
const hearth=[-52,52],tree=[-347,715]
const cargo={wood:['柴捆','bundle','木材'],berries:['野莓篮','basket','食物']}
const kinds=['introduce','downpour','drop','rain','bolt','ring','lift','release',...Object.keys(blessings)]
const fail=msg=>({ok:false,msg})
export const campPoint=p=>[Math.round((p.y-.43)*unit),Math.round((p.x+.15)*unit)]
const xy=([x,y])=>({x,y})
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const toWorld=([x,y])=>[y/unit-.15,x/unit+.43]
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&Math.hypot(...p)<=limit
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const on=(p,a,b)=>cross(a,b,p)===0&&(p[0]-a[0])*(p[0]-b[0])<=0&&(p[1]-a[1])*(p[1]-b[1])<=0
function cuts(a,b,c,d){
 return on(c,a,b)||on(d,a,b)||on(a,c,d)||on(b,c,d)||
  cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0
}
function valid(path,kind){
 const spec=kind==='introduce'?weather.rain:kind==='rain'||kind==='bolt'?weather[kind]:null
 const inBounds=spec?p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&Math.hypot(...p)<=(path.length===1?weather.planetSpan:spec.span):point
 if(!Array.isArray(path)||path.length<1||path.length>32||!path.every(inBounds))return false
 const n=path.length
 if(n===1)return kind!=='ring'
 if(n<3||kind==='drop'||Object.hasOwn(blessings,kind))return false
 let twice=0
 for(let i=0;i<n;i++){
  const a=path[i],b=path[(i+1)%n]
  if(distance(a,b)<2)return false
  twice+=a[0]*b[1]-a[1]*b[0]
  for(let j=i+2;j<n;j++){
   if(i===0&&j===n-1)continue
   if(cuts(a,b,path[j],path[(j+1)%n]))return false
  }
 }
 return Math.abs(twice)>=5000
}
export function includesPoint(path,p,r=242){
 if(path.length===1)return distance(p,path[0])<=r
 let hit=false
 for(let i=0,j=path.length-1;i<path.length;j=i++){
  const a=path[i],b=path[j]
  if(on(p,a,b))return true
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit
 }
 return hit
}
export function normalizeHand(c){
 if(c?.goal!=='hand'||c.source!=='player'||Object.keys(c).length!==6||!kinds.includes(c.kind))return null
 const {kind,target,path,price}=c
 const isGrip=kind==='lift'||kind==='release'
 if(kind==='introduce'||kind==='downpour'){
  if(!Array.isArray(path)||path.length!==1)return null
  if(kind==='introduce'?!releaseSpec(target):!['1','2','3'].includes(target))return null
 }else if(typeof target!=='string'||(kind==='drop'||isGrip?target!=='spring'&&!Object.hasOwn(cargo,target)&&!/^[ACP][0-9]{1,10}$/.test(target):target!==''))return null
 if(!Number.isInteger(price)||price<0||price>(kind==='introduce'?1998:24)||(isGrip?price!==0||!Array.isArray(path)||path.length!==0:!valid(path,kind)))return null
 return {goal:'hand',source:'player',kind,target,path:path.map(([x,y])=>[x,y]),price}
}
const node=(t,id)=>t.field.nodes.find(n=>n.id===id)
const hand=t=>t.knowledge.hands
export function loose(t){
 return Object.keys(cargo).flatMap(id=>{
  if(hand(t)?.job?.loaded&&hand(t).job.item===id)return []
  const n=node(t,id),p=hand(t)?.[id]
  return p||n.stock>0?[{id,name:t.knowledge?.land?.practice&&id==='berries'?'散落野莓':cargo[id][0],model:cargo[id][1],...xy(p||campPoint(n)),stock:p?1:n.stock}]:[]
 })
}
export function handView(t){
 const h=hand(t)
 return {items:loose(t),divinity:powerView(t),climate:campView(t),hearth:xy(hearth),tree:{...xy(tree),standing:!(h?.felled>t.time)},
  hostiles:t.war.units.filter(u=>!u.retreat&&!u.dead&&u.hp>0&&point(campPoint(u))).map(u=>xy(campPoint(u))),
  offer:!!t.pending,offering:t.pending?{food:t.pending.food,wood:t.pending.wood,gain:Math.min(t.pending.gain,t.cap+t.pending.inc-t.power)}:null,freeRain:!t.knowledge.realm?.devotion&&!h?.rain,freeBolt:!t.knowledge.realm?.devotion&&!h?.bolt,freeGrace:!t.knowledge.realm?.devotion&&!t.knowledge.grace,
  rainReady:t.unlocked(0),boltReady:t.unlocked(3),accepted:t.accepted}
}
const nearCamp=p=>distance(p,hearth)<135
export function canLift(t,id){
 return id===springId||!!t.people.find(p=>npcId(p)===id)||loose(t).some(p=>p.id===id)
}
function drop(t,c){
 const {target:id,path:[at]}=c
 const p=t.people.find(v=>npcId(v)===id),[x,y]=toWorld(at)
 const held=hand(t)?.held
 if(held&&held.id!==id)return fail('目标不匹配')
 if(id==='spring'){
   if(!held)return fail('请先从石泉捧起水')
   if(distance(at,campPoint(t.field.stores.water))<116)return fail('已把水倒回石泉')
   return {price:0,msg:distance(at,hearth)<=178?'水浇灭了火焰 · 族人会重新引火':'浇灌草地 · 水分将逐渐散去',apply(h){
      wet(t,h,at,178);witness(t,'pour',[at]);h.pours=(h.pours||0)+1
   }}
 }
 if(!p&&!loose(t).some(v=>v.id===id))return fail('目标已不在原处')
 const stash=!p&&nearCamp(at)
 if(!stash&&(!isOpenSpot(x,y,.019,.002)||distance(at,campPoint(t.field.stores.water))<100||
    distance(at,[280,-771])<150||distance(at,[633,-595])<121||
    t.people.some(a=>a!==p&&distance(campPoint(a),at)<33)))return fail('落点被挡住了，请换一片空地')
 if(p){
  return {msg:t.nameOf(p.i)+' · 已放下，继续原来的事情',price:0,apply(){
    // A worker displaced mid-task must walk back to its worksite before work can continue.
    const q=p.errand
    if(q&&q.steps[q.index]?.op!=='move'&&!q.returnTo)q.returnTo=[p.x,p.y]
    p.x=x;p.y=y;p.walk=false;clearNav(p)
  }}
 }
 const n=node(t,id),key=id==='wood'?'wood':'food'
 if(stash&&t[key]>=9999)return fail('营地库存已满')
 return {msg:stash?'送到火塘 · '+cargo[id][2]+' +1':'放下'+cargo[id][0],price:0,apply(h){
    if(!h[id])n.stock--
    if(stash){
     delete h[id];credit(t,id,n)
    }else {h[id]=at;h.check=t.time+.7}
 }}
}
function plan(t,c){
 const h=hand(t)||{},kind=c.kind,path=c.path
 if(kind==='lift'||kind==='release')return grip(t,c)
 if(kind==='drop')return drop(t,c)
 if(h.held)return fail('请先放下手中物品')
 if(kind==='introduce')return releasePlan(t,c)
 if(kind==='downpour'){
  const strength=Number(c.target)
  const price=t.knowledge.sandbox?0:4+2*strength
  const effects=[{op:'wet',scope:'world',days:strength},{op:'refill',site:'spring'},{op:'grow',site:'fields'},{op:'quench'},{op:'witness'}]
  return {price,effects,msg:'全境降雨 '+strength+' 日 · 土壤吸水，泉水回升，露天炉火熄灭',apply(state){
   // Scope is resolved here. Only liquid already in this world contacts goods.
   for(const e of effects){
    if(e.op==='wet'){
     t.buff[0]=Math.max(t.buff[0],6*e.days)
     state.downpourUntil=Math.max(state.downpourUntil||0,t.time+e.days*6)
     state.rain=(state.rain||0)+1
     wet(t,state,hearth,weather.rain.radius,false)
     touch(t,[hearth],Infinity,'水量',100)
    }
    if(e.op==='refill')t.field.water=Math.min(100,t.field.water+20*strength)
    if(e.op==='grow'&&t.knowledge.land)t.knowledge.land.moisture=Math.min(100,t.knowledge.land.moisture+19*strength)
    if(e.op==='quench'){quench(t,state);state.soakUntil=Math.max(state.soakUntil||0,state.downpourUntil)}
    if(e.op==='witness')witness(t,'rain',[hearth],t.people.map(npcId),'hearth')
   }
   const log=state.powers??=[]
   log.push({kind,day:t.day,price,effects});if(log.length>64)log.shift()
  }}
 }
 if(Object.hasOwn(blessings,kind)){
  const r=divinePlan(t,c,hearth,campPoint)
  if(!r.apply)return r
  return {...r,apply(state){
    r.apply(state)
    if(kind==='gale')touch(t,path,blessings.gale.radius,'风力',40)
    if(kind==='kindle'){light(t);touch(t,path,155,'热度',24)}
    signal(t,kind)
    witness(t,kind,path,kind==='gale'?state.gale.actors:kind==='ward'?t.people.map(npcId):undefined)
  }}
 }
 const inside=p=>includesPoint(path,campPoint(p))
 if(kind==='ring'){
  const selected=t.people.filter(p=>inside(p)&&(t.knowledge.sandbox||!(p.graceUntil>t.time)))
  if(!selected.length)return fail('圈内没有等待赐福的族人')
  const price=(t.knowledge.realm?.devotion||t.knowledge.grace)&&!t.knowledge.sandbox?Math.min(12,2+selected.length):0
  if(price&&t.wild)return fail('结族后可再次赐福')
  return {price,msg:'圈内 '+selected.length+' 人 · 劳作提速两天',apply(){
   const n=selected.length,k=t.knowledge
   for(const p of selected){p.graceUntil=t.time+12;signal(t,'bless',{actor:npcId(p)})}
   const p=selected[0]
   witness(t,'ring',path,selected.map(npcId))
   k.grace={count:(k.grace?.count||0)+1,day:t.day,at:t.time,x:p.x,y:p.y,target:npcId(p),price,amount:n,name:'围圈赐福'}
  }}
 }
 if(kind==='rain'){
  if(!t.knowledge.realm?.devotion&&!t.knowledge.sandbox&&h.rain&&!t.unlocked(0))return fail('首次降雨已用，成立氏族后可再次使用')
  const spring=inside(t.field.stores.water)?Math.min(25,100-t.field.water):0
  const plants=[...t.field.nodes,t.field.stores.reed].filter(n=>n.id!=='wood'&&n.stock<n.max&&inside(n))
  const hearthWet=includesPoint(path,hearth)
  // Always wet the targeted terrain. Resolve secondary operations by contact,
  // not by a list of legal casting sites. Never trust client-supplied effects.
  const effects=[{op:'wet',at:path[0],radius:weather.rain.radius}]
  if(spring)effects.push({op:'refill',amount:spring})
  for(const n of plants)effects.push({op:'grow',site:n.id,amount:Math.min(2,n.max-n.stock)})
  if(hearthWet)effects.push({op:'quench'})
  effects.push({op:'witness',site:hearthWet?'hearth':spring?'spring':plants.length?'plants':'ground'})
  const detail=[hearthWet?(h.fire===0?'延长湿润':'浇灭火塘'):'',spring?'泉水 +'+spring+'%':'',...plants.map(n=>n.goods+' +'+Math.min(2,n.max-n.stock))].filter(Boolean)
  return {price:(h.rain||t.knowledge.realm?.devotion)&&!t.knowledge.sandbox?5:0,effects,msg:'降雨 · '+(detail.join(' ')||'地面湿润，留下积水'),
   apply(state){
    for(const e of effects){
     if(e.op==='wet')wet(t,state,e.at,e.radius,false)
     if(e.op==='refill')t.field.water+=e.amount
     if(e.op==='grow')plants.find(n=>n.id===e.site).stock+=e.amount
     if(e.op==='quench')quench(t,state)
     if(e.op==='witness')witness(t,'rain',path,null,e.site)
    }
    touch(t,path,weather.rain.radius,'水量',100)
    state.rain=(state.rain||0)+1
   }}
 }
 if(!t.knowledge.realm?.devotion&&!t.knowledge.sandbox&&h.bolt&&!t.unlocked(3))return fail('首次雷击已用，成为风暴之王后可再次使用')
 if(!t.knowledge.sandbox&&t.cooldown>1e-6)return fail('雷击仍在恢复')
 const targets=t.war.units.filter(u=>!u.dead&&!u.retreat&&u.hp>0&&inside(u))
 const wood=node(t,'wood')
 const fell=includesPoint(path,tree)&&!(h.felled>t.time)&&t.forest>=3&&wood.stock<wood.max
 const gain=fell?Math.min(wood.max-wood.stock,3):0
 const detail=[targets.length?'命中来敌 '+targets.length+' 个':'',fell?'击落枯枝 +'+gain:''].filter(Boolean)
 return {price:(h.bolt||t.knowledge.realm?.devotion)&&!t.knowledge.sandbox?9:0,msg:'雷击 · '+(detail.join(' ')||'落雷震响，附近族人会看见'),
  apply(state){
   touch(t,path,weather.bolt.radius,'热度',70)
   if(targets.length)strikeInside(t,targets)
   if(fell){t.forest-=3;wood.stock+=gain;state.felled=t.time+42;state.windfall=true}
   witness(t,'bolt',path,null,fell?'tree':targets.length?'enemy':'ground')
   state.bolt=(state.bolt||0)+1
   const [x,y]=toWorld(path[0]);t.lastSmite={x,y,at:t.time,id:1+(t.lastSmite?.id||0)}
  }}
}
function inspect(t,c){
 if(!c||!t.knowledge||!t.field?.stores?.water)return fail('位置无效，画圈请勿交叉或超出营地')
 if(!t.knowledge.realm?.devotion&&!t.knowledge.sandbox&&(c.kind==='rain'||c.kind==='bolt')&&c.path.some(p=>Math.hypot(...p)>weather[c.kind].span))return fail('落点超出营地')
 const r=plan(t,c)
 if(!r.apply)return r
 if(t.power+1e-8<r.price)return fail('神力不足，需要 '+r.price+' 点')
 return {...r,ok:true}
}
export function previewHand(t,kind,target,path){
 const c=normalizeHand({goal:'hand',source:'player',kind,target,path,price:0})
 const r=inspect(t,c)
 if(!r.ok)return r
 c.price=r.price
 return {ok:true,cmd:c,...(r.effects?{effects:r.effects}:{}),msg:r.msg+(t.knowledge.sandbox||kind==='drop'?'':r.price?' · '+r.price+' 神力':' · 首次免费')}
}
export function commitHand(t,raw){
 const c=normalizeHand(raw),r=inspect(t,c)
 if(!r.ok)return r
 if(c.price!==r.price)return fail('神力消耗已改变，请重新瞄准')
 t.power=Math.max(0,t.power-r.price);t.sanctum.spent+=r.price
 r.apply(t.knowledge.hands??={})
 if(c.kind==='drop')delete t.knowledge.hands.held
 if(c.kind!=='lift'&&c.kind!=='release')t.log(r.msg)
 return {ok:true,msg:r.msg,cmd:c}
}

// Holds are world commands. Only the lifted actor or one reserved unit leaves circulation.
// Uncommitted input and headset poses never become part of a replay.
const springId='spring',scoop=8
export function handControl(kind,target){
 return {goal:'hand',source:'player',kind,target,path:[],price:0}
}
function grip(t,c){
 const id=c.target,h=hand(t)||{}
 if(c.kind==='release'){
   if(h.held?.id!==id)return fail('没有提起这个目标')
   return {price:0,msg:'已放回原位',apply(state){
    const held=state.held
    if(held.patch){
     const n=node(t,id)
     if(n.stock<n.max){n.stock++;delete state[id]}
    }
    if(id===springId)t.field.water=Math.min(100,t.field.water+scoop)
    delete state.held
   }}
 }
 if(h.held||!canLift(t,id))return fail('目标已离开，或正在搬运')
 if(id===springId&&t.field.water<scoop)return fail('泉水已不足一捧')
 return {price:0,msg:id===springId?'捧起泉水 · 松手浇地或浇灭火塘':'已提起 · 移到空地再松手',apply(state){
   const patch=Object.hasOwn(cargo,id)&&!state[id]
   if(patch){const n=node(t,id);state[id]=campPoint(n);n.stock--}
   if(id===springId)t.field.water-=scoop
   state.held={id,patch}
   if(state.job?.item===id&&!state.job.loaded)delete state.job
 }}
}
export function campView(t){
 const h=hand(t)||{},fire=h.fire??1
 return {fire,primal:!!t.knowledge.land?.practice,shelter:!!t.knowledge.land?.practice?.shelter,rain:Math.max(0,(h.downpourUntil??0)-t.time),matter:materialView(t,'hearth'),soaked:Math.max(0,(h.soakUntil??0)-t.time),scoop,
  daylight:((t.time/6+.31)%1),season:t.season.id,
  pools:(h.pools||[]).map(p=>({...xy(p.at),radius:p.r,amount:Math.min(1,Math.max(0,(p.end-t.time)/6))})),
  news:h.news||'',job:h.job?.who||'',lastEvent:h.last||'',inHand:h.held?.id||''}
}
function tell(t,h,msg){
 h.news=msg;h.changed=t.time;t.log(msg)
}
// World impulses are resolved only on commit, using the same footprint as
// the gesture. Hunger, stock and actor skills are outside this state space.
const firebed={id:'hearth',material:'wood'}
function touch(t,path,r,channel,n){
 for(const lot of inventory(t)){
  if(!lot.amount||lot.sink||lot.id==='spring')continue
  const where=campPoint({x:lot.at[0],y:lot.at[1]})
  if(includesPoint(path,where,r))contact(t,lot,channel,n)
 }
}
function light(t){
 contact(t,firebed,'风力',100)
 contact(t,firebed,'热度',35)
}
function wet(t,h,at,r,contact=true){
 const pools=h.pools??=[]
 const patch=pools.find(w=>distance(w.at,at)<r*.5)
 if(patch){patch.end=t.time+12;patch.at=at;patch.r=Math.max(patch.r,r)}
 else {pools.push({at,r,end:t.time+12});if(pools.length>6)pools.shift()}
 if(contact)touch(t,[at],r,'水量',100)
 if(contact&&distance(at,hearth)<=r)quench(t,h)
}
function quench(t,h){
   const heat=materialView(t,'hearth')?.values.find(row=>row[0]==='热度')?.[1]||0
   if(h.fire!==0&&heat<35)contact(t,firebed,'热度',35-heat)
   const {values}=contact(t,firebed,'水量',100)
   if(values.热度>0)return
   h.fire=0;h.soakUntil=t.time+Math.max(1.55,(values.湿度||0)*.04)
   tell(t,h,'火塘熄灭 · 等石圈晾干，再用一份柴引火')
}
const observes=(t,p)=>!p.pursuit&&!p.errand&&!p.outing&&!p.carry&&!p.buildId&&!p.buildAux&&!p.defending&&!p.stagger&&p.until<=t.time&&
 p.job!==4&&t.sanctum.smith!==p.i
const whoName=(t,p)=>t.nameOf(p.i).split(' · ')[0]
export function witness(t,kind,path,targets,site){
 const h=t.knowledge.hands??={},mem=h.observers??={}
 let count=0
 const center=path.reduce((a,b)=>[a[0]+b[0]/path.length,a[1]+b[1]/path.length],[0,0])
 const radius=kind==='bolt'?1130:kind==='rain'?1070:460
 for(const p of t.people){
   const id=npcId(p),dis=distance(center,campPoint(p))
   if((targets?!targets.includes(id):dis>radius)||id===h.held?.id)continue
   const [courage,curiosity,,kindness]=p.life?.mind?.axes||[50,50,50,50]
   const rec=mem[id]??={belief:0,history:[]}
   const afraid=kind==='bolt'&&(courage<49||dis<310||rec.belief<0&&courage<55)
   const awe=Object.hasOwn(blessings,kind)||kind==='ring'||kind==='grace'||p.preferred===3||kind==='bolt'&&courage>=58
   const clip=afraid?'Flinch':awe?'Salute':kind==='rain'&&curiosity>40?'Shelter':''
   const word=({kindle:'湿柴又燃了起来',bloom:'我看见新果实长出来了',gale:'顺风让脚步轻快了',ward:'火塘上方亮起了护盾'})[kind]??(kind==='bolt'?(afraid?'刚才的雷声吓了我一跳':site==='ground'?'一道闪电落在了空地上':site==='enemy'?'我看见闪电击中了敌人':awe?'雷击带来了干柴':'我看见闪电劈断了树枝'):
    kind==='rain'?(site==='hearth'?'我看见大雨浇灭了火塘':awe?'我想谢过这场雨':site==='spring'?'我见过雨水落进石泉':'我见过雨水落进草丛'):
    kind==='pour'?(distance(center,hearth)<=178?'我眼看着水浇灭了火塘':'我看见水从空中落下'):'我曾在金光里得到祝福')
   rec.belief=Math.max(-5,Math.min(5,rec.belief+(afraid?-1:awe||kindness>57?1:0)))
   rec.history.push({day:t.day,event:kind,word})
   if(rec.history.length>4)rec.history.shift()
   if(clip&&observes(t,p)&&id!==h.job?.who){
     const delay=(p.i*7%5)*.022
     const duration={Flinch:.38,Shelter:.55,Salute:.59}[clip]
     rec.act={clip,at:[...center],start:t.time+delay,end:t.time+delay+duration}
   }
   count++
 }
 h.last=({rain:'降雨',bolt:'雷击',ring:'范围祝福',grace:'赐福',pour:'泼水'}[kind]||blessings[kind]?.name||kind)+' · '+count+' 人亲历'
}
const serviceText={
 approach:'走向熄灭的火塘',
 seek:'去找柴',load:'捆起枯枝',haul:'把柴送到火塘',tend:'俯身引火'
}
export function campActor(t,p){
 const h=hand(t),id=npcId(p),rec=h?.observers?.[id],job=h?.job
 const act=rec?.act
 const memory=rec?.history.at(-1)?.word||''
 const info={memory:p.lesson&&t.day-p.lesson.day<4?p.lesson.how+' · '+p.lesson.word:memory,belief:rec?.belief||0}
 if(h?.held?.id===id)return info
 if(job?.who===id)return {...info,task:job.item==='berries'?({seek:'走向野莓篮',load:'拿起野莓篮',haul:'把野莓送回营地'})[job.stage]:
 serviceText[job.stage],prop:job.loaded?(job.item==='berries'?'basket':'bundle'):'',
 clip:job.stage==='haul'?'Carry':job.stage==='seek'||job.stage==='approach'?'Walk':'Work'}
 if(act&&t.time>=act.start&&act.end>t.time&&observes(t,p)){
   return {...info,clip:act.clip,look:xy(act.at),task:({Shelter:'伸手接雨',Flinch:'俯身避雷',Salute:'低头致谢'})[act.clip],progress:(t.time-act.start)/(act.end-act.start)}
 }
 return info
}
function setJob(t,h){
 // Recover goods the player has left on the ground. A firekeeper also hunts for
 // a real unit of fuel after a lightning strike or a dousing.
 const cold=h.fire===0&&(!t.knowledge.land?.practice||!!t.knowledge.land.practice.first['heat/learn'])
 const n=node(t,'wood')
 const last=!!h.windfall&&n.stock>0
 const seekWood=(h.wood&&t.wood<9999)||last||cold&&t.wood<1&&n.stock>0
 const item=seekWood&&h.held?.id!=='wood'?'wood':t.food<9999&&h.berries&&h.held?.id!=='berries'?'berries':''
 const ready=cold&&t.wood>=1&&t.time>=(h.soakUntil||0)
 if(!item&&!ready)return
 const stage=ready?'tend':'seek'
 const at=ready?hearth:h[item]||campPoint(n)
 const jobId=ready?2:item==='wood'?1:0
 let best=null,score=-Infinity
 for(const p of t.people){
   const id=npcId(p),rec=h.observers?.[id]
   if(!observes(t,p)||id===h.held?.id||rec?.act?.end>t.time)continue
   if(ready&&t.knowledge.land?.practice&&!method(t,p,'引火'))continue
   const [brave,,patience,empathy]=p.life?.mind?.axes||[50,50,50,50]
   const fit=p.skills[jobId]+(p.preferred===jobId?16:0)-distance(at,campPoint(p))*.029+
     (cold?(empathy+patience)*.21:brave*.32)+(rec?.belief||0)*4
   if(fit>score){best=p;score=fit}
 }
 if(best){
   h.job={who:npcId(best),stage:ready?'approach':stage,item:ready?'':item,at:[...at],spent:0,loaded:false}
   clearNav(best)
   tell(t,h,whoName(t,best)+(ready?'走向火塘重新引火':item==='berries'?'去取地上的野莓篮':h.wood?'去搬地上的柴捆':'去倒木滩找干柴'))
 }
}
function advanceJob(t,h,p,dt,step){
 const j=h.job
 const target=j.stage==='haul'||j.stage==='approach'||j.stage==='tend'?hearth:j.at
 if(j.stage!=='load'&&j.stage!=='tend'){
    const [x,y]=toWorld(target)
    p.walk=true
    const limit=j.loaded?.68:.85,remaining=distance(campPoint(p),target)
    // The strategic map reserves a wide circle for the central building. Inside
    // that circle the camp only has an 80 cm hearth, approached on foot.
    if(target===hearth&&remaining<370){
      if(remaining>100){
        const f=Math.min(1,step*limit*unit/(remaining-94))
        const portion=f*(remaining-94)/remaining
        p.x+=(x-p.x)*portion;p.y+=(y-p.y)*portion
        return
      }
    }else if(stepResident(p,x,y,step*limit,true)>.012)return
    p.walk=false;clearNav(p)
    if(j.stage==='approach'){j.stage='tend';j.spent=0;return}
    if(j.stage==='seek'){j.stage='load';j.spent=0;return}
    if(!j.loaded){delete h.job;return}
    const id=j.item,n=node(t,id),key=id==='wood'?'wood':'food'
    if(t[key]>=9999){h[id]=[...j.at];delete h.job;return}
    credit(t,id,n)
    tell(t,h,whoName(t,p)+'送回一份'+cargo[id][2])
    delete h.job
    return
 }
 if(distance(campPoint(p),target)>(target===hearth?112:89)){
    j.stage=j.stage==='tend'?'approach':'seek';j.spent=0;return
 }
 p.walk=false
 if(j.stage==='tend'){
    if(t.wood<1||t.time<h.soakUntil){delete h.job;return}
    j.spent+=dt*(1+p.skills[2]*.008)
    if(j.spent>=.58){
      t.wood--;h.fire=1;light(t);h.relights=(h.relights||0)+1
      tell(t,h,whoName(t,p)+'用了 1 份柴重新点燃火塘')
      delete h.job
    }
    return
 }
 j.spent+=dt*(1+p.skills[j.item==='wood'?1:0]*.004)
 if(j.spent<.24)return
 if(h[j.item])delete h[j.item]
 else if(j.item==='wood'&&node(t,'wood').stock>0){node(t,'wood').stock--;delete h.windfall}
 else {delete h.job;return}
 j.loaded=true;j.stage='haul';clearNav(p)
}
function credit(t,id,n){
 t[id==='wood'?'wood':'food']++;t.stock[n.job]+=id==='wood'?2.05:1;t.field.delivered[id]++
}
export function stepCamp(t,dt){
 const h=hand(t)
 if(!h||dt<=0)return
 if(h.ward?.end<=t.time)delete h.ward
 if(h.gale?.end<=t.time)delete h.gale
 if(h.observers&&h.prunedDay!==t.day){
   const live=new Set(t.people.map(npcId))
   for(const id of Object.keys(h.observers))if(!live.has(id))delete h.observers[id]
   h.prunedDay=t.day
 }
 if(h.pools?.length){
   for(let i=h.pools.length-1;i>=0;i--)if(h.pools[i].end<=t.time)h.pools.splice(i,1)
   // Each damp patch can replenish one extra yield after a growing period.
   for(const w of h.pools)if(!w.grown&&w.end-t.time<8){
     w.grown=true
     const n=[...t.field.nodes,t.field.stores.reed].find(v=>v.id!=='wood'&&v.stock<v.max&&distance(campPoint(v),w.at)<=w.r)
     if(n){n.stock++;tell(t,h,'雨后新生 · '+n.goods+' +1')}
   }
 }
 const j=h.job
 if(j){
   const p=t.people.find(a=>npcId(a)===j.who)
   if(!p||!observes(t,p)){
     if(j.loaded)h[j.item]=p&&point(campPoint(p))?campPoint(p):j.at
     delete h.job
   }
 }
 if(!h.job&&(!h.check||h.check<=t.time)){
   h.check=t.time+.21
   setJob(t,h)
 }
}
export function localDuty(t,p,dt,step){
 const h=hand(t),id=npcId(p)
 if(h.held?.id===id)return true
 if(h.job?.who===id){advanceJob(t,h,p,dt,step);return true}
 const r=h.observers?.[id]?.act
 return !!(r&&t.time>=r.start&&r.end>t.time&&observes(t,p))
}
