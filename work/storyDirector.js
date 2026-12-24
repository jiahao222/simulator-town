import {issueAction,previewStory} from './actions.js'
import {bestTool,briefFor,targetNames} from './discovery.js'
import {npcId,availableForNpc} from './npcIntent.js'
import {TOPICS} from './ideas.js'
import {draw} from './habitat.js'
import {traits} from './evolution.js'
import {inspectRite} from './sanctum.js'
import {describeEvent} from './worldEvent.js'

const vows=t=>t.wild||t.pending||t.sanctum.vow!=='auto'?[]:
 ['grain','wood','craft'].filter(key=>inspectRite(t,{op:'vow',key}).ok)
const fighting=t=>t.war.units.some(u=>!u.dead&&!u.retreat&&u.hp>0)
const idle=t=>t.people.filter(p=>availableForNpc(p,t.time)&&!p.carry&&p.i!==t.sanctum.smith&&p.clan===t.society.player)
const active=t=>t.errands?.active||[]
const signs=t=>{
 const k=t.knowledge,f=t.field
 return [t.dry&&'旱季',f.water<28&&'泉水将涸',f.water>82&&'泉位很高',t.forest<40&&'林地稀少',
  t.season.id==='rain'&&'处于雨季',k.event&&k.event.name].filter(Boolean)
}
// A continuing weather signal represents one risk until it changes or clears.
export function hazardKey(t){
 const k=t.knowledge
 if(!k||k.event||t.day<k.lastEnd+10||!(k.pressure.water>=2||t.field.water>85||t.forest<40||t.season.id==='rain'))return ''
 const evidence=signs(t)
 if(!evidence.length)return ''
 return JSON.stringify([evidence,k.pressure.water>=2,k.lastEnd])
}
function person(t){
 const pool=idle(t)
 if(!pool.length)return
 const recent=t.knowledge.experiences[0]?.actor
 const shy=pool.length>1?pool.filter(p=>npcId(p)!==recent):pool
 return shy[Math.floor(draw(t.seed,t.day,733)*shy.length)]
}
export function opportunity(t,allow=()=>true){
 const k=t.knowledge
 if(!k||!t.count||t.day<2||fighting(t))return
 const ongoing=active(t)
 const target=Object.keys(k.pressure).find(id=>k.pressure[id]>=2&&!k.best[id]?.length&&(id==='water'||t.field.nodes.find(n=>n.id===id).stock>0))
 if(allow('invention')&&target&&briefFor(t,target,'need')&&!ongoing.some(q=>q.idea)&&idle(t).length)
  return {topic:'invention',target,reason:'连续'+k.pressure[target]+'天缺'+targetNames([target])}
 const ready=vows(t)
 if(allow('faith')&&ready.length&&(k.event||t.ritual>=t.need*.55||t.society.trust<50||k.lastEnd>0&&t.day-k.lastEnd<=3))
  return {topic:'faith',reason:k.event?'变故中的心愿':t.society.trust<50?'民心动摇':'族人围火议礼'}
 if(allow('event')&&hazardKey(t))
  return {topic:'event',reason:signs(t).join('、')}
 if(ongoing.length>=2||!idle(t).length)return
 if(allow('camp')&&(k.event||t.food<t.count*.5||t.wood<t.count*.2))
  return {topic:'camp',reason:k.event?.name||(t.food<t.count*.5?'口粮不足':'枯枝不足')}
 // A practice can inspire a custom only after there is something to explain.
 const last=k.customs?.laws.at(-1)
 if(allow('custom')&&(k.customs?.laws.length||0)<3&&(!last||t.day-last.day>=18)&&
    (k.records.slice(-4).some(r=>Object.values(r.use).some(n=>n>0))||k.implements?.some(r=>r.uses)||k.grace||t.accepted)&&
    draw(t.seed,t.day,776)<.13)return {topic:'custom',reason:'有人想谈谈最近的往来'}
 // A quiet day can leave time for a personal project. Existing needs and
 // techniques stay legal regardless of this opportunity.
 if(allow('person')&&draw(t.seed,t.day,775)<.18)return {topic:'person',actor:person(t),reason:'暂时闲下来'}
}
export function situation(t,request){
 const {topic,target,actor}=request,k=t.knowledge,f=t.field
 const need=target?targetNames([target]):request.reason
 const state={land:k.env.label,stage:t.stageName,season:t.season.name,population:t.population||t.count,day:t.day,
  supplies:{food:Math.floor(t.food),timber:Math.floor(t.wood),spring:f.water,water:k.water,
   ...Object.fromEntries([...f.nodes,f.stores.reed,f.stores.hide].map(n=>[n.id,n.stock]))},
  signs:signs(t),need,pressure:!!k.event||Object.values(k.pressure).some(n=>n>0),
  work:active(t).map(q=>q.title),requested:!!request.manual}
 if(f.task)state.work.push('采集'+targetNames([f.task.site]))
 if(actor)state.actor={age:actor.life?.age,peers:[0,1,2].map(j=>Math.max(0,...idle(t).filter(p=>p.job===j&&p!==actor).map(p=>Math.floor(p.skills[j])))),
  traits:[traits[actor.trait],...(actor.life?.mind?.traits||[])].slice(0,4),
  skills:actor.skills.slice(0,4).map(Math.floor),favorite:t.jobNames[actor.preferred],job:t.jobNames[actor.job]}
 if(topic==='faith'){
  state.allowedVows=vows(t)
  state.faith={trust:Math.round(t.society.trust),progress:Math.floor(100*t.ritual/t.need),returned:['grain','wood','craft'][t.returned]||'none'}
 }else if(topic!=='event'){
  state.materials=briefFor(t,target||'water','need')?.materials||[]
  state.tools=k.records.slice(-3).map(r=>[r.design.name,targetNames(r.targets),r.capacity])
  if(bestTool(t,'water'))state.tools.push('可用盛水器')
 }
 const b=k.customs
 if(['custom','camp','person'].includes(topic)&&(b||k.grace||k.implements||topic==='custom')){
  state.customs={laws:b?.laws.map(l=>[l.name,l.hits])||[],recent:b?.facts.slice(-4).map(f=>[f.from,f.tag,f.to,f.value])||[],
   reserve:b?.stock,grace:k.grace?.name,tools:k.implements?.slice(-2).map(r=>[r.design.name,r.uses]),
   uses:k.records.slice(-3).map(r=>[r.design.name,r.use])}
 }
 const memory=k.experiences.filter(x=>!x.evidenceOnly&&(!actor||x.actor===npcId(actor)))
 state.memory=memory.slice(0,3).map(x=>x.name+' · '+x.detail)
 state.memory=state.memory.map(line=>line.slice(0,90))
 if(k.history.length)state.memory.push('最近变故 · '+k.history[0].name)
 if(k.event)state.memory.push(k.event.name+' · '+describeEvent(k.event))
 return {topic,state}
}

export function feasible(t,req,plans){
 if(!Array.isArray(plans)||plans.length>3)return []
 const unique=new Set(),picks=[]
 for(const plan of plans){
  const cmd={goal:'story',source:req.actor?'person':req.manual&&req.topic!=='custom'?'player':'settlement',topic:req.topic,plan}
  if(req.actor)cmd.actor=npcId(req.actor)
  const r=previewStory(t,cmd)
  if(!r.ok)continue
  if(req.topic==='invention'&&!plan.steps.some(([op,goal])=>op==='make'&&(!req.target||goal===req.target)||op==='join'&&!req.target))continue
  if(req.target==='water'&&!plan.steps.some(([op])=>op==='fetch'))continue
  const key=JSON.stringify(r.cmd.plan.steps.map(([op,k,n])=>op==='make'?[op,k,n.material,n.profile,n.seal,n.handle]:
   op==='event'?[op,k.days,k.effects]:[op,k,n]))
  if(unique.has(key))continue
  unique.add(key)
  picks.push(r.cmd)
 }
 return picks
}
const MAX_AGE=5
export function createStoryDirector(t,study,{hybrid=false,send=(...args)=>fetch(...args),now=()=>performance.now()}={}){
 const s=t.npcStatus={enabled:true,dynamic:true,hybrid,localFast:true,goals:true,busy:false,used:0,
  personal:0,settlements:0,started:0,scope:'',note:'留意族人的处境',generated:0,judged:0,reused:0,
  tokens:{input:0,output:0,cached:0,cacheReports:0,snap:0},trace:[]}
 let activeRun=null,pending=null,nextAt=0,checked=-1,failures=0
 const recent=new Map(),library=new Map()
 const mark=(req,note,extra={})=>{
  s.note=note
  s.trace.unshift({day:t.day,topic:req.topic,reason:req.reason,note,...extra})
  if(s.trace.length>48)s.trace.pop()
 }
 function cancel(){
  activeRun?.abort.abort()
  activeRun=null;s.busy=false;pending=null
 }
 function configure(on){
  if(!on)cancel()
  s.enabled=!!on
  if(on)failures=0
  s.note=on?'留意新的处境':'模型已休息，族人照常生活'
  return true
 }
 t.beforeNpcOrder=members=>{if(activeRun)for(const p of members)activeRun.blocked.add(p)}
 t.queueIdea=({kind,target,cause,brief})=>{
  if(!s.enabled||s.rapid||t.timeline?.jumping||t.timeline?.speed>1)return null
  const topic=kind==='invent'?'invention':kind
  if(cause==='spark')target=undefined
  if(pending||activeRun?.req.manual)return {ok:false,msg:'已有一项请求在等候'}
  if(topic==='faith'&&!vows(t).length)return {ok:false,msg:'目前无法安排献礼'}
  if(topic==='custom'&&t.knowledge.customs?.laws.length>=6)return {ok:false,msg:'请先废止一条旧约'}
  pending={topic,target,manual:true,reason:brief|| (target?'想办法携带'+targetNames([target]):'玩家希望听听新想法')}
  const wait=Math.ceil(Math.max(0,nextAt-now())/1000)
  s.note=TOPICS[topic]+(wait?' · 约 '+wait+' 秒后可商量':' · 等族人商议')
  return {ok:true,msg:s.note}
 }
 const current=r=>activeRun===r&&!r.abort.signal.aborted&&s.enabled&&!s.rapid&&t.day-r.day<=MAX_AGE
 async function post(r,path,payload){
  if(!current(r))throw Error()
  s.used++
  if(path==='/ideas')s.generated++
  else s.judged++
  const res=await send(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
   signal:r.abort.signal,cache:'no-store'})
  if(!res.ok)throw Error()
  const read=name=>res.headers?.get?.(name)?.split(',').map(Number)||[]
  const [input,output,hit]=read('X-NPC-Tokens'),snap=read('X-NPC-Route')[2]
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=1000000
  if(valid(input))s.tokens.input+=input
  if(valid(output))s.tokens.output+=output
  if(valid(hit)&&hit<=input){s.tokens.cached+=hit;s.tokens.cacheReports++}
  if(valid(snap))s.tokens.snap+=snap
  return res.json()
 }
 async function consider(r){
  const req=r.req
  const data=situation(t,req),{topic}=req
  // Reuse only routine ideas under comparable circumstances. Never reuse
  // the model's decision, personal history, an event or an invention.
  const reuse=topic==='camp'&&!req.manual&&t.knowledge.experiences[0]?.result!=='cancel'
  const key=[topic,req.reason,data.state.stage,data.state.season,data.state.land,
   data.state.signs.join(','),data.state.materials?.join(','),data.state.work.join(',')].join('|')
  let saved=reuse&&library.get(key),plans=saved&&t.day-saved.day<=35?saved.plans:[]
  let choices=feasible(t,req,plans)
  if(choices.length)s.reused++
  else{
   const result=await post(r,'/ideas',data)
   if(!current(r))return
   plans=result?.plans
   if(!Array.isArray(plans)||plans.length>3)throw Error()
   choices=feasible(t,req,plans)
   if(reuse&&choices.length){
    library.set(key,{day:t.day,plans:choices.map(c=>c.plan)})
    if(library.size>8)library.delete(library.keys().next().value)
   }
  }
  r.count=plans.length
  r.state=data.state
  r.alternatives=choices.map(x=>x.plan)
  r.options=choices.map(c=>c.plan.name)
  if(!choices.length){r.empty=true;return}
  let index=0
  if(hybrid&&choices.length>1&&current(r)){
   s.note='有 '+choices.length+' 种可行办法，族人正在权衡'
   try{
    const ranked=await post(r,'/prefer',{...situation(t,req),candidates:choices.map(c=>JSON.stringify(c.plan))})
    if(!Number.isInteger(ranked.index)||!choices[ranked.index])throw Error()
    index=ranked.index
   }catch{r.fallback=true}
  }
  r.cmd=choices[index]
 }
 function finish(r){
  const req=r.req
  if(!current(r))return mark(req,'处境已变化，保留原分工')
  if(r.error){
   if(++failures>=3)s.enabled=false
   return mark(req,s.enabled?'没有收到可用方案，族人照常生活':'连续三次请求失败，模型已暂停')
  }
  failures=0
  const detail={proposed:r.count,feasible:r.options,state:r.state,alternatives:r.alternatives}
  if(r.empty)return mark(req,r.count?'没有通过现场检查的方案':'族人决定按原来的办法生活',detail)
  if(!req.manual&&req.target&&(!t.knowledge.pressure[req.target]||t.knowledge.best[req.target]?.length))
   return mark(req,'这件事已有着落，不再重复派工',detail)
  const trial=previewStory(t,r.cmd)
  if(!trial.ok||r.blocked.has(trial.p)||fighting(t)||req.actor&&t.people[req.actor.i]!==req.actor)
   return mark(req,trial.msg||'有人另有安排，暂缓行动',detail)
  const result=issueAction(t,study,r.cmd)
  if(!result.ok)library.clear()
  if(result.ok)s.started++
  mark(req,(r.fallback?'按首选方案 · ':'')+result.msg,detail)
 }
 function tick(canSend=true,fast=false){
  if(!s.enabled)return
  if(fast||s.rapid){if(activeRun||pending)cancel();return}
  if(activeRun){
   const r=activeRun
   if(r.done||now()-r.at>31000||!current(r)){
    if(!r.done)r.error=true
    finish(r);r.abort.abort();activeRun=null;s.busy=false
   }
   return
  }
  if(!canSend||now()<nextAt||!pending&&checked===t.day)return
  checked=t.day
  const req=pending||opportunity(t)
  if(!req)return
  pending=null
  if(fighting(t)&&!req.manual)return
  const signature=req.topic+(req.target||'')
  if(!req.manual&&t.day-(recent.get(signature)??-100)<(req.topic==='event'?16:6))return
  recent.set(signature,t.day)
  const r=activeRun={req,blocked:new Set(),at:now(),day:t.day,abort:new AbortController()}
  nextAt=r.at+45000
  s.busy=true;s.scope=req.actor?'person':'settlement';s.note=TOPICS[req.topic]+' · '+req.reason
  if(req.actor)s.personal++
  else s.settlements++
  void consider(r).catch(()=>{r.error=true}).finally(()=>{r.done=true})
 }
 return {tick,configure,status:s,cancel,get waiting(){return !!activeRun&&!activeRun.done}}
}
