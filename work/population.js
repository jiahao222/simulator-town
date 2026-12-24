// 居民离村后的索引压缩与引用清理。死亡统计与传承由调用者处理。
import {onPlayerDirect,reindexConstruction} from './construction.js'
import {cancelAction} from './actions.js'
import {endOuting} from './field.js'

const isIndex=v=>Number.isInteger(v)&&v>=0

export function removeResidents(t,removed){
 if(!t||!Array.isArray(t.people))return []
 const oldPeople=t.people.slice()
 const isRemoved=removed&&typeof removed.has==='function'?p=>removed.has(p):
  Array.isArray(removed)?p=>removed.includes(p):()=>false
 const leaving=new Set()
 for(const p of oldPeople)if(p&&isRemoved(p))leaving.add(p)
 const map=new Array(oldPeople.length)
 let next=0
 for(let i=0;i<oldPeople.length;i++){
  const p=oldPeople[i]
  map[i]=p&&!leaving.has(p)?next++:-1
 }
 if(!leaving.size){
  t.onReindex?.(map)
  return map
 }

 const lookup=v=>isIndex(v)&&v<map.length?map[v]:-1
 const remapLive=v=>{
  if(!Number.isInteger(v)||v<0)return v??null
  const nv=lookup(v)
  return nv>=0?nv:null
 }
 const remapHistory=v=>{
  if(!Number.isInteger(v))return v
  if(v<0)return v
  const nv=lookup(v)
  return nv>=0?nv:-1
 }
 const remapParent=v=>{
  if(!isIndex(v))return -1
  const nv=lookup(v)
  return nv>=0?nv:-1
 }

 // 先撤销外出与施工任务，此时旧索引仍可用于退还物资。
 if(t.field?.task){
  const actor=t.field.task.actor
  const p=isIndex(actor)?oldPeople[actor]:null
  if(p&&leaving.has(p))endOuting(t,'cancel')
 }
 for(const p of leaving){
  if(!p.outing)continue
  if(t.field?.task&&oldPeople[t.field.task.actor]===p)endOuting(t,'cancel')
  else{p.outing=null;p.carry=false;p.delivery=null;p.walk=false}
 }
 for(const p of leaving)if(p.errand)cancelAction(t,p,'离开营地')
 onPlayerDirect(t,Array.from(leaving))

 const alive=[]
 for(let i=0;i<oldPeople.length;i++){
  const p=oldPeople[i]
  if(!p)continue
  if(leaving.has(p)){p.i=-1;continue}
  p.i=map[i]
  alive.push(p)
 }
 t.people.length=0
 t.people.push(...alive)
 if(Object.prototype.hasOwnProperty.call(t,'count')&&typeof t.count==='number')t.count=alive.length

 const processedShipments=new Set()
 for(let i=0;i<oldPeople.length;i++){
  if(map[i]<0)continue
  const p=oldPeople[i]
  const s=p.shipment
  if(!s||typeof s!=='object'||processedShipments.has(s))continue
  processedShipments.add(s)
  if(Number.isInteger(s.worker)&&s.worker>=0)s.worker=remapHistory(s.worker)
  if(Number.isInteger(s.porter)&&s.porter>=0)s.porter=remapHistory(s.porter)
 }

 const fam=t.family
 if(fam){
  if(Array.isArray(fam.children))for(const c of fam.children){
   if(c&&Array.isArray(c.parents))c.parents=c.parents.map(remapParent)
  }
  for(const p of t.people){
   const l=p.life
   if(!l)continue
   if(Array.isArray(l.parents))l.parents=l.parents.map(remapParent)
   if(l.partner===null||l.partner===undefined)l.partner=null
   else if(isIndex(l.partner)){
    const np=lookup(l.partner)
    l.partner=np>=0&&np!==p.i?np:null
   }else l.partner=null
  }
  if(fam.pairBirths&&typeof fam.pairBirths==='object'){
   const nextPair={}
   for(const [key,val] of Object.entries(fam.pairBirths)){
    const m=/^(\d+)-(\d+)$/.exec(key)
    if(!m)continue
    const a=lookup(Number(m[1])),b=lookup(Number(m[2]))
    if(a<0||b<0||a===b)continue
    const nk=a<b?a+'-'+b:b+'-'+a
    nextPair[nk]=(nextPair[nk]||0)+(Number(val)||0)
   }
   fam.pairBirths=nextPair
  }
  if(fam.lastBirth&&typeof fam.lastBirth==='object'){
   const valid=new Set()
   for(const p of t.people)if(p.life?.id)valid.add(p.life.id)
   if(Array.isArray(fam.children))for(const c of fam.children)if(c?.id)valid.add(c.id)
   const nextBirth={}
   for(const [id,day] of Object.entries(fam.lastBirth))if(valid.has(id))nextBirth[id]=day
   fam.lastBirth=nextBirth
  }
 }

 if(t.field){
  const f=t.field
  f.revision=(Number.isFinite(f.revision)?f.revision:0)+1
  if(f.task&&f.task.actor!=null){
   const na=remapLive(f.task.actor)
   if(na==null)f.task=null
   else f.task.actor=na
  }
  if(Number.isInteger(f.lastActor)&&f.lastActor>=0)f.lastActor=remapHistory(f.lastActor)
  if(Array.isArray(f.history))for(const e of f.history){
   if(e&&Number.isInteger(e.actor)&&e.actor>=0)e.actor=remapHistory(e.actor)
  }
 }

 if(t.sanctum){
  const s=t.sanctum
  if(s.smith!==null&&s.smith!==undefined)s.smith=remapLive(s.smith)
  if(Array.isArray(s.items))for(const item of s.items){
   if(item&&Number.isInteger(item.smith)&&item.smith>=0)item.smith=remapHistory(item.smith)
  }
 }

 reindexConstruction(t,map,processedShipments)
 t.onReindex?.(map)
 return map
}
