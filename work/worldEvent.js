import {recordBeat} from './chronicle.js'
// The name is narrative. Only the bounded operations below can change a world.
import {draw} from './habitat.js'
import {npcId} from './npcIntent.js'

const targets={loss:['spring','berries','wood'],slow:['work','travel'],demand:['water','food']}
const names={spring:'泉位',berries:'野莓',wood:'枯枝',work:'劳作',travel:'移动',water:'储水',food:'口粮'}
const fields=(o,n)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===n
const inRange=(v,lo,hi)=>Number.isInteger(v)&&lo<=v&&v<=hi
export function normalizeEvent(e){
 if(!fields(e,3)||typeof e.name!=='string'||!/^[\u3400-\u4dbf\u4e00-\u9fff]{2,10}$/.test(e.name)||
    !inRange(e.days,2,5)||!Array.isArray(e.effects)||!inRange(e.effects.length,1,3))return null
 let cost=0
 const effects=[]
 for(const a of e.effects){
  if(!fields(a,3)||typeof a.op!=='string'||!Object.hasOwn(targets,a.op)||!targets[a.op].includes(a.target)||
     !inRange(a.level,1,3)||(cost+=a.level)>5||effects.some(x=>x.target===a.target))return null
  effects.push({op:a.op,target:a.target,level:a.level})
 }
 return {name:e.name,days:e.days,effects}
}
export function describeEvent(e){
 return e.effects.map(({target,op,level})=>names[target]+(op==='slow'?'慢'+15*level+'%':
  op==='demand'?'需'+level+'/日':'−'+level*(target==='spring'?6:1)+'/日')).join(' · ')
}
export function sceneFor(t,mode){
 return {land:t.knowledge.env.label,spring:t.field.water,reserve:Math.min(9999,t.knowledge.water),
  forest:Math.max(0,Math.min(100,Math.round(t.forest))),berries:t.field.nodes[0].stock,mode}
}
export function localEvent(t){
 const n=s=>draw(t.seed,t.day,s+300)
 const damp=t.field.water>55, rough=n(1)<.45
 const name=(damp?['灰雾','寒潮',t.season.id==='rain'?'冷雨':'湿雾']:['干风','赤尘','薄霜'])[Math.floor(n(2)*3)]+(rough?'病':n(3)<.5?'侵林':'漫谷')
 const effects=[{op:'slow',target:rough?'work':'travel',level:1+Math.floor(n(4)*2)}]
 if(n(5)<.5)effects.push({op:'loss',target:damp?'berries':n(6)<.5?'wood':'spring',level:2})
 else effects.push({op:'demand',target:damp?'food':'water',level:1})
 return {name,days:2+Math.floor(n(7)*4),effects}
}
export function beginEvent(t,raw,origin){
 const k=t.knowledge,event=normalizeEvent(raw)
 if(!k||!event||k.event||!t.count)return false
 const id=++k.eventCount
 // Keep a stable cohort over the whole episode, even when the roster changes.
 const group=t.people.filter(p=>p.clan===t.society.player)
 const chosen=group.filter(p=>draw(t.seed,t.day,p.i+1301)<.4)
 if(!chosen.length&&group.length)chosen.push(group[Math.floor(draw(t.seed,t.day,1300)*group.length)])
 const affected=event.effects.some(a=>a.op==='slow')?chosen.map(npcId):[]
 const e=k.event={...event,id,origin,start:t.day,end:t.day+event.days,affected,daysApplied:0,
   loss:{},consumed:{},unmet:{},work:1,travel:1}
 for(const a of event.effects)if(a.op==='slow')e[a.target]=1-.15*a.level
 recordBeat(t,'event',id,'begin',affected,event.name,{origin,effects:event.effects})
 k.lastEnd=e.end
 t.log(event.name+' · '+event.days+' 天 · '+describeEvent(event))
 return true
}
export function eventDay(t){
 const k=t.knowledge
 // A daily tick charges once at each subsequent dawn. Slow effects end
 // at the last dawn, so an event never charges an extra day on reload.
 const e=k.event
 if(e&&t.day>e.start+e.daysApplied){
  e.daysApplied++
  let missing=0
  for(const {op,target,level} of e.effects){
   if(op==='loss'){
    const spring=target==='spring',site=spring?t.field:t.field.nodes.find(n=>n.id===target)
    const key=spring?'water':'stock',lost=Math.min(site[key],level*(spring?6:1))
    site[key]-=lost
    e.loss[target]=(e.loss[target]||0)+lost
   }else if(op==='demand'){
    const stock=target==='water'?k:t,spent=Math.min(level,Math.max(0,stock[target]))
    stock[target]-=spent
    if(target==='water')k.drunk+=spent
    e.consumed[target]=(e.consumed[target]||0)+spent
    e.unmet[target]=(e.unmet[target]||0)+(level-spent)
    missing+=level-spent
   }
  }
  // Under-supply costs the camp productive effort for one day, including
  // the day after the last demand. There is no permanent stat mutation.
  k.shortage=1-Math.min(.2,missing*.06)
  if(t.day>=e.end){
   recordBeat(t,'event',e.id,'end',e.affected,e.name,{loss:{...e.loss},unmet:{...e.unmet},consumed:{...e.consumed}})
   k.history.unshift(e)
   if(k.history.length>40)k.history.pop()
   k.event=null
   t.log(e.name+'消退了。')
  }
 }else k.shortage=1
 if(!k.event&&t.count&&t.day>k.lastEnd+10&&(t.field.water<28||t.field.water>78||t.dry)&&draw(t.seed,t.day,1342)<.008+k.env.volatility*.012)
  beginEvent(t,localEvent(t),'local')
}
const cohorts=new WeakMap()
export function inCohort(e,p){
 if(!e?.affected.length)return false
 let ids=cohorts.get(e)
 if(!ids){ids=new Set(e.affected);cohorts.set(e,ids)}
 return ids.has(npcId(p))
}
export function pressing(t,key){
 const e=t.knowledge?.event
 return !!e?.effects.some(a=>a.target===key||key==='water'&&a.target==='spring'||key==='berries'&&a.target==='food')
}
