// A proposal describes an intention and its ordered operations. The engine,
// never the narrator, sets all costs, travel, actor assignments and effects.
import {normalizeDesign,GOODS} from './affordance.js'
import {normalizeAssembly} from './assembly.js'
import {normalizeBinding} from './customs.js'
import {normalizeEvent} from './worldEvent.js'
import {programOp,normalizeProgram} from './atoms.js'
import {isSocial,normalizeSocial} from './social/library.js'

const label=/^[\u3400-\u4dbf\u4e00-\u9fff]{2,12}$/
const reason=/^[\u3400-\u4dbf\u4e00-\u9fff，。！？、；“”‘’：]{2,38}$/
const valid=(s,pattern)=>typeof s==='string'&&pattern.test(s)
export const TOPICS={person:'个人心愿',camp:'营地商议',invention:'试制新器',faith:'祭火立愿',event:'环境变故',custom:'围火立约'}
export function normalizePlan(topic,plan){
 if(typeof topic!=='string'||!Object.hasOwn(TOPICS,topic)||!plan||typeof plan!=='object'||Array.isArray(plan)||
    Object.keys(plan).length!==3||!valid(plan.name,label)||!valid(plan.why,reason)||
    !Array.isArray(plan.steps)||!plan.steps.length||plan.steps.length>4)return null
 const steps=[]
 for(const raw of plan.steps){
   if(!Array.isArray(raw))return null
  const [op,target,value]=raw
   if(isSocial(op)){
     const instruction=normalizeSocial(raw)
     if(!instruction||plan.steps.length!==1||!['camp','person'].includes(topic))return null
     return {name:plan.name,why:plan.why,steps:[instruction]}
   }
   if(programOp(op)){
     if(!['person','camp','invention'].includes(topic)||plan.steps.length!==1)return null
     const instruction=normalizeProgram(raw)
     return instruction?{name:plan.name,why:plan.why,steps:[instruction]}:null
   }
  if(topic==='event'){
   const event=normalizeEvent(target)
   if(op!=='event'||!event||event.name!==plan.name||raw.length!==2||plan.steps.length!==1)return null
   steps.push([op,event])
  }else if(topic==='faith'){
   if(op!=='vow'||!['grain','wood','craft'].includes(target)||raw.length!==2||plan.steps.length!==1)return null
   steps.push([op,target])
  }else if(op==='bind'&&steps.length===0&&raw.length===3&&['camp','custom'].includes(topic)){
   const part=normalizeBinding(target,value)
   if(!part)return null
   steps.push(part)
  }else if(op==='join'&&raw.length===3&&!steps.some(s=>s[0]==='join')){
   const part=normalizeAssembly(target,value)
   if(!part)return null
   steps.push(part)
  }else if(['store','withdraw'].includes(op)&&raw.length===3&&['camp','person'].includes(topic)&&
    ['food','water','wood'].includes(target)&&Number.isInteger(value)&&value>=1&&value<=3&&!steps.some(s=>s[0]==='store'||s[0]==='withdraw')){
   steps.push([op,target,value])
  }else if(op==='collect'&&raw.length===3&&['berries','wood','herbs'].includes(target)&&Number.isInteger(value)&&value>=1&&value<=3){
   steps.push([op,target,value])
  }else if(op==='make'&&raw.length===3&&typeof target==='string'&&Object.hasOwn(GOODS,target)){
   const design=normalizeDesign(value)
   if(!design||steps.some(s=>s[0]==='make'))return null
   steps.push([op,target,design])
  }else if(op==='learn'&&raw.length===2&&Number.isInteger(target)&&target>=0&&target<3&&!steps.some(s=>s[0]==='learn')){
   steps.push([op,target])
  }else if(op==='fetch'&&raw.length===1)steps.push([op])
  else if(op==='fetch'&&raw.length===2&&target==='other'&&steps.some(s=>s[0]==='make')&&topic!=='person')steps.push([op,target])
  else return null
 }
 if(topic==='custom'&&steps[0][0]!=='bind')return null
 return {name:plan.name,why:plan.why,steps}
}
export function notePlan(t,c,actor,result,detail){
 const notes=t.knowledge.experiences
 const evidenceOnly=t.knowledge.realm&&c.plan.steps.some(x=>['derive','remake','make','join'].includes(x[0]))
 notes.unshift({day:t.day,topic:c.topic,name:c.plan.name,why:c.plan.why,actor,result,detail,...(evidenceOnly?{evidenceOnly:true}:{})})
 if(notes.length>48)notes.pop()
}
// Reject specific contradictions with recorded facts. Prose never creates
// an underlying condition, even when its claim cannot be checked.
export function grounded(t,plan){
 const line=plan.why
 if(t.returned<0&&/被退|退回|退还|拒收|没收下|未收下|上次拒绝/.test(line))return false
 if(t.field.water>=40&&/泉.{0,3}(干涸|枯竭|将涸|见底)/.test(line))return false
 if(t.forest>=60&&/林地稀少|无林可伐/.test(line))return false
 if(t.season.id!=='rain'&&!(t.buff[0]>0)&&/连日降雨|连日大雨|连日阴雨|下起雨|天降暴雨/.test(line))return false
 return true
}
export function eventPlausible(t,event,why=''){
 const k=t.knowledge
 if(!k||k.event||!t.count)return false
 // Weather is reserved for the climate simulation. Even an invented title
 // cannot announce rain, floods, drought or snow without corresponding signs.
 const story=event.name+why
 if(/雨|暴洪|洪水/.test(story)&&t.season.id!=='rain'&&!(t.buff[0]>0))return false
 if(/旱|枯泉/.test(event.name)&&!t.dry&&t.field.water>=35)return false
 if(/雪|冰封|雪崩/.test(story))return false
 return event.effects.every(a=>a.op!=='loss'||(a.target==='spring'?t.field.water:t.field.nodes.find(n=>n.id===a.target).stock)>0)
}

