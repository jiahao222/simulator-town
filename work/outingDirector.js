import {fieldOptions,tryOuting} from './field.js'

// Only this live controller can contact the user's model. Sim, save and replay
// consume discrete validated commands and never consult a clock or network.
export const REQUEST_GAP_MS=45000
const replyKeys=new Set(['berries','wood','herbs','wait'])
function slimConfig(c){
 if(c.mode==='chat')return {mode:'chat',base:c.base,key:c.key,model:c.model,jsonMode:c.jsonMode}
 if(c.mode==='judge')return {mode:'judge',judgeKey:c.judgeKey,judge:c.judge,judgeModel:c.judgeModel}
 return {mode:'server'}
}
export function outingPayload(t,options,settings,intent){
 return {population:t.count,day:t.day,stage:t.stageName,season:t.season.name,food:Math.floor(t.food),
  wood:Math.floor(t.wood),herb:Math.floor(t.sanctum.bag.herb),water:t.field.water,options,
  intent:String(intent||'').replace(/\s+/g,' ').slice(0,180),settings:slimConfig(settings)}
}
export function createOutingDirector(t,study,readConfig,{send=(...args)=>fetch(...args),now=()=>performance.now()}={}){
 const status={enabled:false,busy:false,used:0,note:'',picked:0}
 t.outingStatus=status
 let active=null,nextReal=0,scan=0
 function expired(r){
  return t.time-r.started>12||now()-r.at>12000||r.revision!==t.field?.revision
 }
 function cancel(){
  if(!active)return
  const r=active
  active=null;status.busy=false
  clearTimeout(r.timer)
  r.abort.abort()
 }
 function configure(enabled=false){
  cancel()
  status.enabled=!!enabled
  status.note=''
 }
 function apply(c){
  if(!tryOuting(t,c))return false
  study.record(t,'outing',c)
  return true
 }
 function local(options){
  const o=options[0]
  return o&&apply({site:o.site,actor:o.actor,source:'local'})
 }
 function request(options,cfg){
  const abort=new AbortController()
  const r={options,abort,started:t.time,at:now(),revision:t.field.revision,settled:false,site:null}
  active=r
  status.busy=true;status.used++;status.note=''
  nextReal=r.at+REQUEST_GAP_MS
  r.timer=setTimeout(()=>{r.settled=true;abort.abort()},12000)
  ;(async()=>{
   try{
    const res=await send('/outing',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(outingPayload(t,options,cfg.settings,cfg.intent)),signal:abort.signal,cache:'no-store'})
    if(!res.ok)return
    const body=await res.json()
    if(active!==r||abort.signal.aborted)return
    if(body&&Object.keys(body).length===1&&replyKeys.has(body.site)&&
      (body.site==='wait'||options.some(o=>o.site===body.site)))r.site=body.site
   }catch{}finally{clearTimeout(r.timer);r.settled=true}
  })()
 }
 function tick(canSend=true){
  const f=t.field
  if(!f||t.time+1e-8<scan)return
  if(active){
   const r=active
   const stale=expired(r)
   if(!r.settled&&!stale)return
   // Never interrupt an ordinary delivery. Allow a short finish window for
   // the named villager, then recheck the exact offer, including user orders.
   if(!stale&&r.site&&r.site!=='wait'){
    const o=r.options.find(item=>item.site===r.site)
    if(o&&t.people[o.actor]?.carry){
     r.grace??=t.time+1.6
     if(t.time<r.grace)return
    }
   }
   cancel()
   if(r.site&&!stale){
    const actor=r.options.find(o=>o.site===r.site)?.actor??-1
    if(apply({site:r.site,actor,source:'model'})){
     status.picked++
     status.note=r.site==='wait'?'模型决定维持原分工':'上次由模型选人外出'
     return
    }
   }
   status.note=stale||r.site?'情况有变，已交回族人判断':'模型未给出有效选择，已转为自主'
   local(fieldOptions(t))
   return
  }
  if(f.task||t.time+1e-8<f.next)return
  scan=t.time+.25
  const options=fieldOptions(t)
  if(!options.length)return
  if(canSend&&status.enabled&&now()>=nextReal){
   const cfg=readConfig()
   if(cfg){request(options,cfg);return}
   status.note='模型暂不可用，族人自主判断'
  }
  local(options)
 }
 return {tick,configure,cancel,status,
  get waiting(){const r=active;return Boolean(r&&!r.settled&&!expired(r))}
 }
}
