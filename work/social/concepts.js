import {memoryFields} from './memory.js'
import {memoryReading} from '../experience.js'
import {inventory} from '../atoms.js'
// Values are read-only, normalized observations. No predefined social aggregate.
// A named expression can consume older expressions. No code or dynamic property paths.
import {npcId} from '../npcIntent.js'
export const clip=(n,lo=0,hi=100)=>Math.max(lo,Math.min(hi,n))
export const mark=s=>typeof s==='string'&&/^(?:状态·)?[\u3400-\u9fff]{1,14}$/.test(s)
export const own=(o,k)=>o!=null&&Object.hasOwn(o,k)
export const danger=t=>(t.war?.units?.length||0)>0
export const hasFood=t=>t.food>=Math.max(1,t.population*.6)
export const mood=p=>p?.social?.mood||{joy:42,anger:10,fear:10,grief:8,hope:50,calm:52}
export const witnessOf=(t,p)=>t.knowledge.hands?.observers?.[npcId(p)]
const inputs={
 ...Object.fromEntries(memoryFields.map(k=>[k,(t,p)=>memoryReading(t,p,k)])),
 喜悦:(t,p)=>mood(p).joy,愤怒:(t,p)=>mood(p).anger,恐惧:(t,p)=>mood(p).fear,悲伤:(t,p)=>mood(p).grief,希望:(t,p)=>mood(p).hope,平静:(t,p)=>mood(p).calm,
 饥饿:(t,p)=>p.life?.body?.hunger??0,食欲:(t,p)=>100*(p.life?.body?.appetite??.5),
 健康负担:(t,p)=>100*(p.life?.body?.strain??0),负重步数:(t,p)=>p.life?.body?.last?.loaded??0,
 疲劳:(t,p)=>p.desires?.fatigue??0,玩兴:(t,p)=>p.desires?.fun??0,交往需求:(t,p)=>p.desires?.company??0,求学欲:(t,p)=>p.desires?.practice??0,
 勇气:(t,p)=>p.life?.mind?.axes?.[0]??50,好奇:(t,p)=>p.life?.mind?.axes?.[1]??50,耐心:(t,p)=>p.life?.mind?.axes?.[2]??50,同理心:(t,p)=>p.life?.mind?.axes?.[3]??50,
 储粮:t=>100*t.food/Math.max(1,t.population),储水:t=>100*(t.knowledge.water||0)/Math.max(1,t.population),
 火光:t=>t.knowledge.hands?.fire===0?0:100,威胁:t=>danger(t)?100:0,信念:(t,p)=>50+10*(witnessOf(t,p)?.belief||0),
 待履诺:(t,p)=>(p.social?.pledges.length||0)*20,最近受助:(t,p)=>p.social?.help?.until>t.time?100:0
}
export const measures=Object.keys(inputs)
export const formulaOps={stock:'带标签物资的数量占参考量百分比',grade:'实物属性的最高值占参考量百分比',avg:'个人等权均值',min:'取最小',max:'取最大',product:'比例相乘',inv:'百分制取反',mean:'本族成年人口均值',low:'本族成年人口第十百分位',share:'本族成年人口中达到阈值的比例'}
export function validDefs(map,prior={}){
 if(!map||typeof map!=='object'||Array.isArray(map)||!Object.keys(map).length||Object.keys(map).length>6||Object.keys(map).length+Object.keys(prior).length>24)return false
 const all={...prior,...map}
 if(Object.keys(map).some(k=>!mark(k)||own(inputs,k)||own(prior,k)))return false
 const done=new Set()
 function check(k,path){
  if(own(inputs,k))return true
  if(!mark(k)||!own(all,k)||path.includes(k)||path.length>=16)return false
  if(done.has(k))return true
  const expr=all[k]
  if(!Array.isArray(expr)||expr.length<2||expr.length>7||typeof expr[0]!=='string'||!own(formulaOps,expr[0]))return false
  const [op,...args]=expr
  if(op==='stock'||op==='grade'){
   if(args.length!==(op==='grade'?4:3)||!args.slice(0,-1).every(mark)||!Number.isFinite(args.at(-1))||args.at(-1)<=0)return false
   done.add(k);return true
  }
  if(op==='share'){
   if(args.length!==2||!Number.isFinite(args[1])||clip(args[1])!==args[1])return false
   args.pop()
  }else if(['inv','mean','low'].includes(op)?args.length!==1:args.length<2)return false
  if(!args.every(x=>mark(x)&&check(x,[...path,k])))return false
  done.add(k);return true
 }
 return Object.keys(all).every(k=>check(k,[]))
}
export function readings(t){
 const defs=t.knowledge.social?.defs||{},cache=new Map(),collective=new Map()
 let members,lots
 function read(name,p){
  if(!p)return null
  if(own(inputs,name))return clip(inputs[name](t,p))
  if(!own(defs,name))return null
  const [op,...xs]=defs[name]
  if(op==='grade'||op==='stock'){
   if(!collective.has(name)){
    lots??=inventory(t)
    const [tag,attr,unit]=xs,items=lots.filter(v=>v.amount>0&&v.tags.includes(tag))
    const n=op==='grade'?Math.max(0,...items.flatMap(a=>a.values.filter(v=>v[0]===attr&&v[2]===unit).map(v=>v[1]))):
       items.reduce((n,a)=>n+(a.unit===attr?a.amount:0),0)
    collective.set(name,clip(n*100/xs.at(-1)))
   }
   return collective.get(name)
  }
  if(['mean','low','share'].includes(op)){
   if(!collective.has(name)){
    members??=t.people.filter(a=>a.clan===t.society.player)
    const vs=members.map(a=>read(xs[0],a))
    const v=!vs.length?null:op==='low'?vs.sort((a,b)=>a-b)[Math.floor((vs.length-1)*.1)]:
      vs.reduce((sum,x)=>sum+(op==='share'?Number(x>=xs[1])*100:x),0)/vs.length
    collective.set(name,v)
   }
   return collective.get(name)
  }
  if(!cache.has(p))cache.set(p,{})
  const row=cache.get(p)
  if(!own(row,name)){
   const vs=xs.map(x=>read(x,p))
   row[name]=op==='min'?Math.min(...vs):op==='max'?Math.max(...vs):op==='inv'?100-vs[0]:
     op==='product'?vs.reduce((a,x)=>a*x/100,100):vs.reduce((a,x)=>a+x,0)/vs.length
  }
  return row[name]
 }
 return read
}
export function sample(t,p){
 const defs=t.knowledge.social?.defs||{},read=readings(t)
 return Object.fromEntries(Object.keys(defs).map(k=>[k,Math.round(read(k,p)??0)]))
}
