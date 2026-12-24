import {personalMilestone} from './social/growth.js'
import {recordBeat} from './chronicle.js'
// Evidence belongs to a carrier. Lab records are an audit trail, not public memory.
import {npcId} from './npcIntent.js'
import {audiences,memoryPublic,memoryTypes,memoryOps} from './social/memory.js'
const recipe=b=>JSON.stringify([b.inputs,b.skill[0],b.profile,b.values,b.uses,...(b.reactions?[b.reactions]:[])])
const id=p=>p?.life?npcId(p):p?.id
const clan=(t,p)=>p?.clan??t.society.player
const life=p=>p?.life??p
const kin=(p,q)=>!!p&&!!q&&(life(p).parentIds?.includes(id(q))||life(q).parentIds?.includes(id(p))||
 life(p).kids?.includes(id(q))||life(q).kids?.includes(id(p))||life(p).parentIds?.some(k=>life(q).parentIds?.includes(k)))
const family=(t,p)=>(t.family?.children||[]).filter(c=>c.age>=3&&c.age<18&&(c.parentIds?.length?c.parentIds.includes(id(p)):c.parents?.includes(p.i)))
const hours=(t,m)=>Math.max(0,(m.until??m.day+60)-t.day)
const holders=t=>[...t.people,...(t.family?.children||[]),...(t.society.rivals||[]).flatMap(r=>r.bearers||[])]
const data=t=>t.knowledge?.lab
const fact=(t,key)=>data(t)?.evidence?.find(x=>x.id===key)
const fresh=(t,p)=>p?.know?.filter(a=>hours(t,a)>0)||[]
const findMem=(t,p,n)=>p?.know?.find(x=>x.id===n&&hours(t,x)>0)
const visible=(t,m,from,to)=>!!to&&m&&(m.scope==='公开'||m.scope==='同族'&&clan(t,from)===clan(t,to)||m.scope==='亲属'&&kin(from,to))
function bounded(a,x,n=80){a.unshift(x);if(a.length>n)a.length=n}
function log(t,op,event){
 const lab=data(t)
 if(!lab)return
 const stats=lab.operations??={}
 stats[op]=(stats[op]||0)+1
 bounded(lab.history??=[],{day:t.day,op,...event},100)
}
export function known(t,p){
 if(!p?.know?.length)return []
 return fresh(t,p).map(a=>fact(t,a.id)).filter(Boolean)
}
function refresh(t,p,m){
 const f=life(p)?.mind?.axes?.[2]??50
 m.used=t.day
 m.until=t.day+(m.how==='亲历'?62:32)+Math.floor(f/5)+Math.min(36,m.practice||0)
}
// Only world events and accepted transfers can issue lifecycle instructions.
// Resolve ids through the evidence ledger; no model-supplied evidence or dates.
function settle(t,actor,[op,arg],context={}){
 if(!Object.hasOwn(memoryOps,op)||!data(t)||!actor)return false
 if(op==='imprint'){
  const x=fact(t,arg)
  if(!x||!context.from||!context.how)return false
  return imprint(t,actor,x,context.from,context.how,context.scope)
 }
 if(op==='fade'){
  const bag=actor.know,i=bag?.findIndex(m=>m.id===arg)??-1
  if(i<0||hours(t,bag[i])>0&&bag.length<=12)return false
  const [m]=bag.splice(i,1)
  if(actor.lesson?.id===m.id)delete actor.lesson
  log(t,'fade',{who:id(actor),key:m.id,reason:hours(t,m)>0?'记忆挤占':'久未使用'})
  return true
 }
 if(op==='depart')return relocate(t,actor,arg,context.until)
 return false
}
function imprint(t,to,x,from,how,scope){
 const bag=to.know??=[]
 if(findMem(t,to,x.id))return false
 const existing=bag.findIndex(m=>m.id===x.id)
 if(existing>=0)bag.splice(existing,1)
 const m={id:x.id,day:t.day,from:id(from),how,scope:scope||'同族',practice:0}
 refresh(t,to,m)
 bag.unshift(m)
 if(bag.length>12){
  const ended=bag.slice(1).reduce((a,b)=>a.until<b.until?a:b)
  settle(t,to,['fade',ended.id])
 }
 to.lesson={...m,word:x.name+' · '+x.result}
 log(t,'imprint',{who:id(to),key:x.id,from:id(from),how})
 if(how==='亲历')recordBeat(t,'experience',x.id,'trial',[id(to)],x.name,{result:x.result,kind:x.kind})
 else if(id(from)&&id(from)!==id(to)){
  recordBeat(t,'experience',x.id,'learn',[id(from),id(to)],x.name)
  personalMilestone(t,to,x.skill,'受教')
 }
 if(how==='亲历'&&['craft','voyage'].includes(x.kind))personalMilestone(t,to,x.skill,x.result)
 return true
}
export function observeResult(t,p,b,result,detail,kind='craft'){
 const lab=data(t)
 if(!lab||!p)return
 const list=lab.evidence??=[],who=id(p)
 const x={id:lab.serial=(lab.serial||0)+1,day:t.day,by:who,name:b.name,kind,skill:b.skill[0],recipe:recipe(b),
  tags:b.inputs.map(v=>v[0]),qualities:b.values.map(v=>v[0]),result,detail}
 list.unshift(x)
 settle(t,p,['imprint',x.id],{from:p,how:'亲历'})
 // Bound dead history independently of active memories. Never quietly remove
 // the last usable reference because a different NPC made a new discovery.
 if(list.length>80){
  const live=new Set(holders(t).flatMap(p=>fresh(t,p).map(x=>x.id)))
  lab.evidence=list.filter((x,i)=>i<80||live.has(x.id))
 }
 return x
}
function choose(t,p,key,to,scopeOf=m=>m.scope){
 const pool=fresh(t,p).filter(m=>!to||visible(t,{...m,scope:scopeOf(m)},p,to)&&!findMem(t,to,m.id))
 if(key==='最旧')return pool.sort((a,b)=>a.until-b.until)[0]
 if(key==='保密中')return pool.find(m=>['亲属','自留'].includes(scopeOf(m)))
 if(['最近','可传子女','可传同伴','可传访客'].includes(key))return pool[0]
 return pool.find(m=>{
  const x=fact(t,m.id)
  return x&&(key==='K'+m.id||key===x.skill||key===x.name||x.tags.includes(key)||x.qualities.includes(key))
 })
}
function compatible(t,r){
 return !!r&&r.population>0&&!r.raidReady&&!t.war?.units?.some(u=>!u.dead&&!u.retreat&&u.clan===r.id)
}
const visitor=t=>{
 const meet=data(t)?.visit
 if(!meet||t.day>=meet.until)return
 const r=t.society.rivals.find(a=>a.id===meet.clan)
 return compatible(t,r)?r.bearers?.find(p=>id(p)===meet.who):null
}
function childFor(t,p,m,scope){
 return family(t,p).find(c=>m?visible(t,{...m,scope:scope||m.scope},p,c)&&!findMem(t,c,m.id):choose(t,p,'最近',c))
}
export function memoryTest(t,p,q,g,permission=m=>m.scope){
 if(Array.isArray(g)&&g[0]==='can'&&g[1]==='relay'){
  const m=choose(t,p,g[3],null,permission)
  if(!m)return false
  const to=g[2]==='child'?childFor(t,p,m,permission(m)):g[2]==='visitor'?visitor(t):q
  return !!to&&p!==to&&visible(t,{...m,scope:permission(m)},p,to)&&!findMem(t,to,m.id)
 }
 switch(g){
  case '有心得':return !!fresh(t,p).length
  case '将遗忘':return fresh(t,p).some(a=>hours(t,a)<=10)
  case '已守密':return !!choose(t,p,'保密中',null,permission)
  case '可传同伴':return !!q&&!!choose(t,p,'最近',q,permission)
  case '同伴可教':return !!q&&!!choose(t,q,'最近',p)
  case '可传子女':return !!p.know?.length&&family(t,p).some(c=>choose(t,p,'最近',c,permission))
  case '可传访客':return !!visitor(t)&&!!choose(t,p,'最近',visitor(t),permission)
  case '访客可教':return !!visitor(t)&&!!choose(t,visitor(t),'最近',p)
  case '有访客':return !!visitor(t)
  case '独传':return fresh(t,p).some(m=>!holders(t).some(x=>x!==p&&findMem(t,x,m.id)))
  default:return false
 }
}
export function memoryReading(t,p,k){
 const notes=fresh(t,p)
 if(k==='掌握条数')return notes.length
 if(k==='最短余日')return notes.length?Math.min(...notes.map(m=>hours(t,m))):0
 if(k==='守密条数')return notes.filter(m=>m.scope==='亲属'||m.scope==='自留').length
 if(k==='亲授次数')return p.taughtCount||0
}
export function privateNotes(t,p){
 return fresh(t,p).map(m=>{const x=fact(t,m.id);return ['K'+m.id,x?.name,x?.result,m.scope,hours(t,m)]})
}
// Resolve against the sender's live reference, never an archive id supplied
// by a model. The resulting transaction is only committed after both arrive.
export function lessonPlan(t,p,q,mode='交流'){
 const changes=[],pending=new Map(),destinations=new Set()
 const permission=m=>pending.get(m)??m.scope
 let selected=null
 const stage=row=>{
  const [op,arg,key]=row
  if(!memoryPublic.includes(op)||row.length!==memoryOps[op].length+1||!memoryOps[op].every((k,i)=>memoryTypes[k](row[i+1])))return false
  if(op==='select'){
   const to=arg==='可传同伴'?q:arg==='可传子女'?family(t,p).find(c=>choose(t,p,'最近',c,permission)):arg==='可传访客'?visitor(t):null
   if(!to&&['可传同伴','可传子女','可传访客'].includes(arg))return false
   selected=choose(t,p,arg,to,permission)
   if(!selected||!fact(t,selected.id))return false
   changes.push({op,from:p,m:selected})
   return true
  }
  if(op==='scope'||op==='review'){
   if(!selected)return false
   if(op==='scope'){if(!audiences.includes(arg))return false;pending.set(selected,arg)}
   changes.push({op,from:p,m:selected,scope:arg})
   return true
  }
  const target=arg==='child'?childFor(t,p,selected,selected&&permission(selected)):arg==='visitor'?visitor(t):q
  const from=op==='request'?target:p,to=op==='request'?p:target
  if(!from||!to||from===to)return false
  const m=op==='request'?choose(t,from,key,to):selected
  if(!m||!visible(t,{...m,scope:permission(m)},from,to)||findMem(t,to,m.id))return false
  const stamp=id(to)+':'+m.id
  if(destinations.has(stamp))return false
  destinations.add(stamp)
  const x=fact(t,m.id)
  if(!x)return false
  const how=arg==='child'?'家中传授':arg==='visitor'?'跨族交流':mode
  changes.push({op,from,to,m,x,how,scope:permission(m)})
  return true
 }
 let committed=false,failed=false
 function apply(row){
  if(committed||failed)return false
  failed=!Array.isArray(row)||!stage(row)
  return !failed
 }
 function commit(){
  if(committed||failed)return false
  committed=true
  for(const {op,from,to,m,x,how,scope} of changes){
   if(op==='scope')m.scope=scope
   if(op==='review'){m.practice=Math.min(36,(m.practice||0)+6);refresh(t,from,m)}
   if(to){
    if(!settle(t,to,['imprint',x.id],{from,how,scope:scope==='亲属'?'亲属':'同族'}))continue
    const routes=data(t).routes??={}
    routes[how]=(routes[how]||0)+1
    refresh(t,from,m)
    from.taughtCount=(from.taughtCount||0)+1
    bounded(data(t).transfers??=[],{day:t.day,id:x.id,from:id(from),to:id(to),how,origin:clan(t,from),destination:clan(t,to)},60)
    if(how==='家中传授'||how==='跨族交流')t.log?.((life(from).name||id(from))+'把'+x.name+'的经验告诉了'+(life(to).name||id(to)))
   }
   log(t,op,{who:id(from),key:m.id,to:id(to),scope})
  }
  return true
 }
 const test=g=>memoryTest(t,p,q,g,permission)
 return {apply,commit,test,signature:()=>changes.map(x=>[x.op,id(x.from),id(x.to),x.m.id])}
}
export function apprenticeship(t,mentor,student,skill){
 const lesson=lessonPlan(t,student,mentor,'学艺')
 if(lesson.apply(['request','other',skill]))lesson.commit()
}
export function rehearse(t,p,records){
 for(const n of records){
  const a=lessonPlan(t,p,null)
  if(a.apply(['select','K'+n])&&a.apply(['review']))a.commit()
 }
}
// Existing containers, assembled implements and handcrafts share a structural
// signature. Renaming a basket does not create a new technique.
const methodKey=(g,d)=>JSON.stringify([g.input,g.make[0],d?.material,d?.profile,d?.handle,d?.seal,d?.parts,d?null:g.product])
export function practiced(t,p,g,d){
 if(!g?.make||!t.knowledge?.realm)return
 const key=methodKey(g,d)
 return known(t,p).find(x=>x.kind==='method'&&x.recipe===key)
}
export function recordWork(t,p,g,d,lots,detail,values=[]){
 if(!t.knowledge?.realm||!g?.make)return
 const old=practiced(t,p,g,d)
 if(old){rehearse(t,p,[old.id]);return}
 t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 const inputs=Object.entries(g.input).map(([id,n])=>[lots.find(x=>x.id===id)?.name||id,n])
 const b={name:g.product,inputs,skill:g.make,values,profile:d?.profile}
 const x=observeResult(t,p,b,'完成加工',detail,'method')
 x.recipe=methodKey(g,d)
 x.tags=[...new Set([...x.tags,...lots.filter(v=>Object.hasOwn(g.input,v.id)).flatMap(v=>v.tags)])]
}
export function canRepeat(t,p,b){
 if(!t.knowledge?.realm)return true
 return known(t,p).some(x=>x.kind==='craft'&&x.recipe===recipe(b)&&x.result==='制成样品')
}
export function craftBonus(t,p,b){
 const a=known(t,p)
 if(!a.length)return {points:0,records:[]}
 const key=recipe(b)
 const same=a.filter(x=>x.kind==='craft'&&x.recipe===key).slice(0,3)
 const similar=a.find(x=>x.kind!=='measurement'&&x.recipe!==key&&x.skill===b.skill[0]&&
    b.inputs.some(([tag])=>x.tags.includes(tag))&&b.values.some(([attr])=>x.qualities.includes(attr)))
 const records=same.map(x=>x.id)
 if(similar)records.push(similar.id)
 return {points:records.length,records}
}
// A measured material property is teachable even in a fully offline world.
// The caller supplies a matched inventory lot. No free-form model claim can
// become a fact, a blueprint or a crafting bonus.
export function inspectLot(t,p,lots,tag,property){
 const candidates=lots.filter(x=>x.amount>0&&(tag==='实物'?x.source||x.blueprint||x.legacy:x.tags.includes(tag)))
 if(property!=='待测'){
  const lot=candidates.find(e=>e.values.some(x=>x[0]===property))
  return [lot,lot?.values.find(x=>x[0]===property)]
 }
 const previous=new Set(known(t,p).filter(x=>x.kind==='measurement').map(x=>x.recipe))
 const all=candidates.flatMap(v=>v.values.map(m=>[v,m]))
 const fresh=all.filter(([v,m])=>!previous.has(JSON.stringify([v.id,m])))
 const choices=fresh.length?fresh:all
 return choices.length?choices[((t.seed>>>0)+t.day+p.i+(p.social?.history.length||0))%choices.length]:[]
}
export function observeMaterial(t,p,lot,property){
 if(!t.knowledge?.realm||!lot?.amount)return
 const measured=lot.values.find(x=>x===property||x[0]===property)
 if(!measured)return
 const lab=t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 const key=JSON.stringify([lot.id,measured])
 let x=lab.evidence?.find(v=>v.kind==='measurement'&&v.recipe===key)
 if(x){
  if(!findMem(t,p,x.id))settle(t,p,['imprint',x.id],{from:p,how:'亲历'})
  else rehearse(t,p,[x.id])
  return
 }
 const skill=lot.blueprint?.skill?.[0]??(lot.tags.includes('木材')?1:lot.tags.some(v=>['植物','食物','水源'].includes(v))?0:2)
 const b={name:lot.name,skill:[skill],inputs:lot.tags.map(k=>[k]),values:[measured]}
 x=observeResult(t,p,b,'实测'+measured[0],measured[1]+measured[2],'measurement')
 x.recipe=key
}
export function testimony(t,p){
 const items=p?known(t,p):data(t)?.evidence?.filter(x=>t.people.some(a=>{
  const m=findMem(t,a,x.id)
  return a.clan===t.society.player&&(m?.scope==='同族'||m?.scope==='公开')
 }))||[]
 return items.slice(0,2).map(x=>[x.name,x.result,x.detail])
}
export function knowledgeView(t){
 const lab=data(t)
 if(!lab?.evidence)return
 const live=new Map()
 for(const a of holders(t))for(const m of fresh(t,a)){
  if(!live.has(m.id))live.set(m.id,[])
  live.get(m.id).push({who:id(a),clan:clan(t,a),scope:m.scope,days:hours(t,m)})
 }
 return {visitor:id(visitor(t)),visit:lab.visit,operations:lab.operations,routes:lab.routes,history:lab.history,
  facts:lab.evidence.map(x=>{
   const keepers=live.get(x.id)||[],own=keepers.filter(a=>a.clan===t.society.player)
   const status=!keepers.length?'失传':!own.length?'本地失传':keepers.length===1?'独传':new Set(keepers.map(a=>a.clan)).size>1?'跨族流传':'族内流传'
   return {id:'K'+x.id,name:x.name,kind:x.kind,result:x.result,detail:x.detail,by:x.by,keepers,status}
  })}
}
const localIndex=t=>t.society.player
function envoy(r){
 const a=r.bearers??=[]
 if(!a.length)a.push({id:'R'+r.id,clan:r.id,name:'邻族来客',know:[]})
 return a
}
// A migrant is still the same person. Crossing the border is not a lesson.
// Record the new community only when the simulation selected a real neighbour.
export function depart(t,p,destination){
 return settle(t,p,['depart',destination])
}
function relocate(t,p,destination,until){
 if(!data(t)||!p.know?.length)return
 const to=destination!=null?t.society?.rivals?.find(r=>r.id===destination):null
 const notes=fresh(t,p)
 if(to&&notes.length){
  const a=envoy(to)
  a.push({id:id(p),clan:to.id,name:life(p).name,know:notes.map(x=>({...x})),origin:localIndex(t),until,
   parentIds:life(p).parentIds,kids:life(p).kids,empathy:life(p).mind?.axes?.[3]})
  to.population++
 }
 for(const m of notes)log(t,'depart',{who:id(p),key:m.id,clan:to?.id??null})
 p.know=[]
 delete p.lesson
 return true
}
export function onMove(t,plan,leaving,dying,yearDays){
 if(!data(t)?.evidence?.length)return
 const r=(t.society.rivals||[]).filter(a=>compatible(t,a))
 const day=t.day,host=r.length?r[((t.seed>>>0)+day)%r.length]:null
 const names=[]
 for(const p of leaving){
  const move=!!host&&!dying.has(p)&&plan?.members.includes(p)&&p.know?.length
  if(move)names.push(id(p))
  settle(t,p,['depart',move?host.id:null],{until:life(p).bornDay+life(p).lifespan*yearDays})
 }
 if(names.length){
  const trip=t.family.journeys?.find(a=>a.day===day&&a.kind==='迁出')
  if(trip){trip.host=host.id;trip.carriers=names}
 }
}
// An off-map delegate can reconsider disclosure when a meeting starts.
// No new evidence is created and the local listener must still spend time asking.
function prepareVisit(t,r,guest){
 const pool=fresh(t,guest)
 if(!pool.length)return
 const m=pool[((r.seed>>>0)+t.day)%pool.length]
 if(m.scope==='亲属'||m.scope==='自留')return
 const open=.18+(guest.empathy??50)/200+(r.food>r.population*.5?.16:0)
 const draw=((Math.imul((r.seed^t.day^Math.imul(m.id,179))>>>0,2654435761))>>>0)/4294967296
 const choice=lessonPlan(t,guest,null)
 if(!choice.apply(['select','K'+m.id]))return
 if(choice.apply(['scope',draw<open?'公开':'同族']))choice.commit()
}
export function knowledgeDay(t){
 const lab=data(t)
 if(!t.knowledge?.realm||!lab?.evidence?.length||lab.memoryDay===t.day)return
 lab.memoryDay=t.day
 for(const r of t.society.rivals){
  if(!r.bearers)continue
  r.bearers=r.bearers.filter(p=>{
   if(!(p.until<=t.day))return true
   depart(t,p)
   r.population=Math.max(0,r.population-1)
   return false
  })
 }
 for(const p of holders(t)){
  if(!p.know?.length)continue
  for(let i=p.know.length-1;i>=0;i--){
   const m=p.know[i]
   if(hours(t,m)>0)continue
   settle(t,p,['fade',m.id])
  }
 }
 // Visiting parties are off-map members of rival settlements. A meeting
 // only permits contact. No transfer occurs until a compatible action finishes.
 const r=t.society.rivals.filter(x=>compatible(t,x))
 if(!visitor(t))delete lab.visit
 if(!lab.visit&&r.length&&t.day>=(lab.nextVisit??lab.evidence[0].day+3)&&!t.war?.units?.some(x=>x.kind==='raider'&&!x.dead)){
  const dest=r[(t.seed+t.day)%r.length]
  const group=envoy(dest),who=group[((t.seed>>>0)+t.day)%group.length]
  lab.visit={day:t.day,clan:dest.id,who:id(who),until:t.day+3}
  prepareVisit(t,dest,who)
  lab.nextVisit=t.day+7+(t.seed+t.day*3)%6
 }
 for(const other of t.society.rivals){
  const all=other.bearers||[]
  const visiting=visitor(t)
  if(!all.length)continue
  // Keep the settlement-level proxy even when its last apprentice forgets.
  other.bearers=all.filter((p,i)=>!i||p===visiting||p.know?.length||p.until>t.day)
  if(other.bearers.length<2)continue
  const home=other.bearers.filter(x=>x!==visiting)
  if(home.length<2)continue
  const n=(t.seed+t.day)%home.length,p=home[n],q=home[(n+1)%home.length]
  const tx=lessonPlan(t,p,q,'邻族授艺')
  if(tx.apply(['select','可传同伴'])&&tx.apply(['relay','other']))tx.commit()
 }
}
export function rivalPractice(t,r){
 if(!r.bearers?.length)return 0
 const crew=r.bearers.filter(x=>x!==visitor(t))
 const learners=crew.filter(p=>known(t,p).some(x=>x.skill===2&&['method','craft'].includes(x.kind)))
 return learners.length?Math.min(.08,.02*learners.length):0
}
