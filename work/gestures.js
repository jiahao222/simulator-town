import {activity} from './subsistence.js'
import {racks} from './routine.js'
// Resolve gestures from the executable branch, never from the name of a
// routine or an arbitrary animation id in model text. Effects still belong
// solely to the simulation. An omitted gesture (e.g. memory decay) is silent.
const social={
 ask:['Chat','Listen'],say:['Chat','Listen'],answer:['Listen','Chat'],listen:['Listen','Watch'],
 teach:['Point','Watch'],relay:['Point','Listen'],request:['Listen','Point'],
 invite:['Salute','Watch'],vote:['Point','Listen'],signal:['Point','Watch'],
 promise:['Pledge','Nod'],fulfill:['Salute','Nod'],
 seek:['Kneel','Watch'],believe:['Kneel','Watch'],insight:['Ponder','Listen'],
 reflect:['Consider','Watch'],review:['Consider','Listen'],recall:['Consider','Listen'],compare:['Examine','Watch'],
 inspect:['Examine','Watch'],try:['Bind','Examine'],check:['Examine','Watch'],
 propose:['Propose','Consider'],counter:['Counter','Consider'],accept:['Nod','Listen'],
 decline:['Decline','Listen'],withdraw:['Withdraw','Watch'],passTurn:['Point','Nod'],endTurn:['Salute','Watch']
}
const practice=['Pluck','Gather','Weave','Kneel']
function pair([op,key,arg]){
 if(op==='give')return key==='other'?['Offer','Receive']:[arg==='water'?'Drink':'Eat','Watch']
 if(op==='practice')return [practice[key],'Watch']
 if(op==='observe')return [['火塘','木材','粮食','饮水','泉量'].includes(key)?'Examine':'Watch','Ponder']
 if(op==='recall'&&key==='other')return ['Listen','Consider']
 if(op==='compare'&&key==='记忆')return ['Consider','Listen']
 if(op==='cooperate'||op==='support'){
  const work=practice[op==='support'?arg:key]
  const helper=work==='Kneel'?'Watch':'Bind'
  return op==='support'&&key==='other'?[helper,work]:[work,helper]
 }
 return social[op]
}
// Relative lengths and selection priorities are separate. A quick passing
// of the floor can be important even when it needs less time than a question.
const timing={
 give:[84/60,10],ask:[1.06,5],answer:[1.24,5],say:[1,3],listen:[.58,1],
 propose:[90/60,8],counter:[94/60,8],accept:[.8,8],decline:[89/60,8],
 withdraw:[87/60,8],passTurn:[.9,7],endTurn:[.84,7],
 reflect:[104/60,6],review:[104/60,6],recall:[104/60,4],
 teach:[1.32,5],relay:[1.16,5],request:[1.14,5],practice:[1.32,4],
 cooperate:[1.5,5],support:[1.3,5],signal:[.86,4],vote:[.8,4],
 promise:[86/60,7],fulfill:[1.04,7],try:[1.26,5],check:[.9,4],inspect:[1,3],seek:[1.42,5]
}
const deliberate=new Set(['promise','fulfill','propose','counter','accept','decline','withdraw','passTurn','endTurn','reflect','review','recall'])
function callsActivity(program){
 return program?.some(([op,,yes,no])=>op==='guard'||op==='if'&&(callsActivity(yes)||callsActivity(no)))
}
export function phrases(plan,effects){
 // A mixed composition inherits the first called clip, even when that
 // call was conditional. Only preserve whole-body defaults on their own.
 const mixed=callsActivity(plan.program)
 const whole=!mixed&&['Dance','Rest','Shelter','Flinch','Bless','Salute','Chop','Draw'].includes(plan.clip)
 const beats=[]
 for(const row of effects){
  const atom=row[0],clips=pair(row)
  const keepWhole=whole&&atom!=='give'&&!deliberate.has(atom)
  if(!clips||keepWhole&&(!plan.pair||plan.clip==='Dance'||plan.clip==='Shelter'))continue
  const pose=keepWhole&&!beats.length?[plan.clip,clips[1]]:clips
  const last=beats.at(-1)
  const [length,priority]=timing[atom]||[.88,2]
  const active=['answer','request'].includes(atom)||['recall','support'].includes(atom)&&row[1]==='other'?1:0
  const speech=['ask','say','answer'].includes(atom)
  const weight=length+(speech?Math.min(12,row[1]?.length||0)*.025:0)
  const beat={clips:pose,atom,material:atom==='give'?row[2]:'',active,weight,priority}
  // An utterance can contain several clauses. Reciting and comparing the
  // same memory are one reflective gesture, not two starts of the same take.
  if(last&&atom!=='give'&&pose.every((c,j)=>last.clips[j]===c)){
   if(priority>last.priority)beats[beats.length-1]=beat
   continue
  }
  beats.push(beat)
 }
 if(!beats.length)return null
 // Keep transfers, then give distinct actions a chance before repeats.
 const seen=new Set()
 for(const b of beats){
  if(seen.has(b.atom)&&b.atom!=='give')b.priority-=2
  seen.add(b.atom)
 }
 // Budget by the actual duration of each take. Never shorten the simulation
 // or advance a transfer to accommodate more body-language cues.
 const chosen=new Map()
 let remaining=plan.time
 for(const b of [...beats].sort((a,b)=>b.priority-a.priority)){
  const minimum=b.atom==='give'?.83:deliberate.has(b.atom)?Math.max(.58,b.weight*.5):.41
  if(chosen.size&&b.atom!=='give'&&remaining<minimum)continue
  chosen.set(b,minimum)
  remaining-=minimum
 }
 const seq=beats.filter(b=>chosen.has(b))
 let total=0
 for(const [i,b] of seq.entries()){
  const prev=seq[i-1]
  // Give the new speaker a breath before taking over.
  b.turn=!!prev&&prev.active!==b.active
  total+=b.weight+(b.turn?.1:0)
 }
 let elapsed=0
 for(const b of seq){
  const share=(b.weight+(b.turn?.1:0))/total
  elapsed+=remaining<0?share:(chosen.get(b)+remaining*share)/plan.time
  b.end=elapsed
 }
 seq.at(-1).end=1
 return seq
}
export function actPose(p,peer){
 const q=p.pursuit,lead=q.leader?q:peer?.pursuit,seq=lead?.beats
 if(!seq?.length||q.stage!=='act')return {}
 const u=Math.max(0,Math.min(.999999,lead.age/lead.plan.time))
 // Older saves stored only clip pairs.
 const end=i=>i<0?0:seq[i].end??(i+1)/seq.length
 let i=0
 while(i+1<seq.length&&u>=end(i))i++
 const b=seq[i],side=q.leader?0:1,clip=b.clips[side]
 let first=i,last=i
 // Hold attention across successive remarks instead of restarting the
 // listening pose. Contact always uses the exact same clock on both sides.
 if(clip==='Watch'||clip==='Listen'||clip==='Consider'||clip==='Chat'){
  while(seq[first-1]?.clips[side]===clip)first--
  while(seq[last+1]?.clips[side]===clip)last++
 }
 const t=(u-end(first-1))/(end(last)-end(first-1))
 const start=seq[first]
 const delay=start.atom==='give'||start.active==null?0:
   start.active===side?(start.turn?.08:0):clip==='Nod'?.23:.12
 // Ease into the listener's reaction without freezing either endpoint.
 const phase=t-delay*t*(1-t)*3
 return {clip,atom:b.atom,phase,timed:true,material:b.material,beat:i,
   partner:q.peer||'',prop:''}
}
const look=([x,y])=>({x:(y-.43)*5200,y:(x+.15)*5200})
// Cosmetic stance only. During handover the actors share a midpoint and
// opposite facing vectors, even if navigation stopped both at the same spot.
// Ease the correction in once per sequence and out after the last contact.
export function pairedStance(p,peer){
 const q=p.pursuit,lead=q.leader?q:peer.pursuit
 const a=look([p.x,p.y]),b=look([peer.x,peer.y])
 if(q.stage!=='act'||!lead?.beats?.some(beat=>beat.clips[0]==='Offer'))return {look:b}
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
 const x=d>.01?dx/d:q.leader?1:-1,y=d>.01?dy/d:0
 const seq=lead.beats,u=clamp(lead.age/lead.plan.time)
 const ramp=Math.min(.18/lead.plan.time,(seq[0].end??1/seq.length)*.32,
  (1-(seq.at(-2)?.end??(seq.length-1)/seq.length))*.32)
 const w=clamp(Math.min(u,1-u)/ramp)
 const shift=(d-121)*.5*w*w*(3-2*w)
 return {x:a.x+x*shift,y:a.y+y*shift,look:{x:b.x-x*shift,y:b.y-y*shift}}
}
const rack={wood:'bundle',food:'basket',berries:'basket',herbs:'basket',spring:'bucket',water:'bucket',tool:'bucket'}
const clamp=x=>Math.min(1,Math.max(0,x))
export function laborPose(t,p){
 if(p.pursuit||p.defending||p.buildId||p.buildAux||p.stagger)return {}
 if(p.outing){
  const a=t.field.task
  return a?.phase==='gather'?{clip:a.site==='wood'?'Gather':'Pluck',atom:'skill'}:
    p.carry?{clip:'Carry',prop:rack[a?.site]||'bundle',atom:'move'}:{}
 }
 const q=p.errand||p.round
 if(q&&!q.returnTo){
  const s=q.steps[q.index],loaded=q.cargo||q.freight?.key,mat=s.site||loaded||q.site||q.steps[q.index+1]?.site
  const prop=rack[mat]||(q.sink==='cistern'?'bucket':'bundle')
  const home=q===p.round
  const wood=q.job===1
  // A conversation has just ended. An interrupted harvest can still be
  // attached to the person, but the patch may be metres away.
  if(home&&s.op!=='move'){
   const at=q.steps[q.index>=3?3:0].at
   if(Math.hypot(p.x-at[0],p.y-at[1])>.005)return {clip:q.cargo?'Carry':'Walk',task:q.cargo?'回到存放处':'回到采集地',atom:'move',prop:q.cargo?prop:'',look:look(at)}
  }
  const target=home?{look:look(q.index===4?racks[q.job]:q.bush)}:{}
  const base={atom:s.op,phase:clamp(q.progress),material:t.knowledge?.land?.practice&&q.source?.id?(q.source.mode==='hunt'?'meat':q.source.id):mat||'',skill:s.skill??-1}
  if(s.op==='move')return {...base,clip:loaded?'Carry':'Walk',prop:loaded?prop:'',
   ...(home?{task:loaded?wood?'把柴捆带回营地':q.source?.mode==='hunt'?'带回'+q.source.name:'把食物带回营地':wood?'寻找枝材':q.source?activity(q.source):'前往采集地'}:{})}
  if(s.op==='take'&&['sow','test'].includes(q.source?.mode))return {...base,...target,clip:'Kneel',prop:'',task:'覆土'}
  if(s.op==='take'||s.op==='load'||s.op==='equip'||s.op==='deliver'&&loaded){
   const down=s.op==='deliver'
   return {...base,...target,clip:down?'SetDown':'Lift',prop,timed:true,
    ...(home?{task:down?wood?'放下柴捆':'放下食物':wood?'提起柴捆':'提起食物'}:{})}
  }
  if(s.op==='skill'){
   if(q.goal==='water'||q.steps[q.index-1]?.to==='spring')return {}
   if(q.source){
    const clip=q.source.mode==='hunt'?(q.progress<.48?'Watch':q.progress<.84?'Strike':'Kneel'):['search','scout'].includes(q.source.mode)?'Watch':q.source.mode==='inspect'?'Examine':['sow','test'].includes(q.source.mode)?'Kneel':q.progress>.81?'Examine':'Pluck'
    return {...base,...target,clip,prop:'',task:activity(q.source),material:q.source.name}
   }
   if(q.goal==='learn')return {...base,clip:'Watch'}
   let clip=s.skill===0?'Pluck':s.skill===1?'Gather':s.skill===2?'Weave':'Kneel'
   if(s.skill===1&&t.level>0&&!t.protect)clip='Chop'
   if(s.skill===1&&q.progress>.73)clip='Bind'
   if(s.skill===0&&q.progress>.81)clip='Examine'
   return {...base,...target,clip,prop:'',...(home?{task:s.skill===1?clip==='Bind'?'捆扎枝材':clip==='Chop'?'砍伐林木':'俯身拾枝':clip==='Examine'?'分拣食物':t.level?'收取谷穗':'摘取野果'}:{})}
  }
  if(s.op==='make')return {...base,clip:'Bind'}
  if(s.op==='fill')return {...base,clip:'Draw',prop:'bucket'}
  return {}
 }
 if(p.walk||p.carry)return {atom:'move'}
 if(p.job===2){
  if(t.wood<.01&&!t.society?.expansion&&!t.sanctum.queue?.length)return {clip:'Watch',atom:'observe',task:'等候送柴',look:look(racks[1])}
  if(t.knowledge?.land?.practice&&t.wild)return {atom:'skill',skill:2,...(p.handwork?.until>t.time?p.handwork:{material:'wood',task:'摆弄枯枝',clip:'Gather'})}
  const phase=t.society?.dawn
  return {atom:'skill',skill:2,clip:phase===0?'Tend':phase===2?'Strike':t.sanctum.smith===p.i?'Weave':'Bind',
   material:phase===2?'stone':'wood'}
 }
 if(p.job===3)return {atom:'skill',skill:3,clip:'Kneel',look:look([-.14,.42])}
 return {}
}
// Cosmetic read-only traits. Do not spend a decision, reset an activity or
// advance the world's random stream when a renderer requests another frame.
export function motionCues(t,p){
 const m=p.social?.mood||{},[brave,curious,,empathy]=p.life?.mind?.axes||[50,50,50,50]
 const fatigue=p.desires?.fatigue??32
 const intent={
  vitality:clamp(.61+(brave-50)*.003+(32-fatigue)*.006+((m.joy??44)-(m.grief??9)-35)*.004),
  tension:clamp(((m.fear??8)*.64+(m.anger??8)*.36)/72),
  attention:clamp((curious*.46+empathy*.54)/100)
 }
 if(p.pursuit?.peer)intent.partner=p.pursuit.peer
 if(p.pursuit||p.outing||p.buildId||p.defending||p.stagger)return intent
 const q=p.errand||p.round
 if(!q||q.returnTo)return intent
 const s=q.steps[q.index],next=q.steps[q.index+1]
 if(s.op==='take'&&next?.at){
  intent.ahead=look(next.at)
  intent.lead=clamp((q.progress-.55)/.34)
 }else if(s.op==='deliver'&&q===p.round&&p.job<2&&p.station){
  intent.ahead=look(p.station)
  intent.lead=clamp((q.progress-.61)/.32)
 }else if(s.op==='move'&&q===p.round){
  const near=Math.hypot(q.dest[0]-p.x,q.dest[1]-p.y)
  if(near>.038&&(!p.walk||p.carry)){
   intent.ahead=look(q.dest)
   intent.lead=1
  }else{
   intent.ahead=look(q.cargo?racks[q.job]:q.bush)
   intent.lead=clamp(1-near/.038)
  }
 }
 return intent
}
