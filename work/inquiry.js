import {recordBeat} from './chronicle.js'
import {known} from './experience.js'
import {draw} from './checks.js'
import {clip,witnessOf} from './social/concepts.js'
import {npcId} from './npcIntent.js'
import {compile} from './social/library.js'

const note=(r,x)=>{r.log.push(x);if(r.log.length>40)r.log.shift()}
export function observeHypothesis(t,p,text){
 const k=t.knowledge
 if(!k.realm||k.inquiry||t.day<2)return
 const seen=k.questions??=[]
 if(!seen.some(x=>x.text===text&&x.who!==npcId(p))){
  seen.push({text,who:npcId(p)});if(seen.length>12)seen.shift()
  return
 }
 openInquiry(t,text,true)
}
// A description of a remote place is a hint, not a commanded expedition.
// Keep it unresolved until somebody actually voices a relevant intention.
const horizon=text=>/海|大洋/.test(text)&&/彼岸|对岸|那边|另一边|那头|尽头|以外|之外|远方/.test(text)?60:
 /河|湖|江/.test(text)&&/彼岸|对岸|那边|另一边|那头|以外|之外/.test(text)?2:0
export function interpret(t,p,op,line){
 const k=t.knowledge,r=k?.inquiry,d=k?.directive
 if(!d||!r||r.done||line===d.text)return
 const who=npcId(p)
 if(op==='try'){
  r.perceptions??={}
  r.perceptions[who]={day:t.day,line}
 }
 if(d.distance||!d.horizon||!/渡|横越|划向|划去|远航|出航|启航|过海|过河|跨海|越海|到对岸|往彼岸|向海|漂去|到那边|去那边/.test(line)||
  /不宜|别去|不可|不要|不该|不能|莫要|不渡|不去|不愿|放弃/.test(line))return
 d.distance=d.horizon
 d.intent={who,day:t.day,line,op}
 note(r,{event:'有人主张远行',...d.intent})
 recordBeat(t,'research',r.thread,'insight',[who],line)
 r.revision++
}
export function openInquiry(t,text,ambient=false){
 const k=t.knowledge,old=k.inquiry
 if(old?.waiting){
  if(!k.directive)k.directive={day:t.day,text:old.goal,distance:0}
  old.answer=text;old.waiting=null;old.revision++
  old.phase='收到神谕'
  recordBeat(t,'research',old.thread,'answer',[],text)
  note(old,{day:t.day,event:old.phase,text})
  return
 }
 if(old&&!old.done)recordBeat(t,'research',old.thread,'superseded')
 const thread=(k.chronicle?.serial||0)+1
 recordBeat(t,'research',thread,'start',[],text)
 if(!ambient)k.directive={day:t.day,text,...(horizon(text)?{horizon:horizon(text)}:{}),distance:/跨海|远洋|大洋|渡海|出海远行/.test(text)?60:/过河|渡河/.test(text)?2:0}
 k.inquiry={thread,ambient,goal:text,phase:'观察',skill:2,progress:0,revision:0,next:t.time+1.5,log:[],work:{},round:0,experiments:0}
}
export function setback(t,c){
 const k=t.knowledge
 if(!k?.realm)return {ok:false,msg:'没有研究情境'}
 if(!k.inquiry)openInquiry(t,c.name)
 const r=k.inquiry
 if(c.gap)r.gap=c.gap
 else if(c.name!==r.last)r.gap=null
 r.phase=c.reason
 r.skill=c.skill;r.last=c.name
 r.next=Math.min(t.time+1,r.next)
 note(r,{day:t.day,event:c.reason,name:c.name,gap:c.gap})
 return {ok:true,cmd:c,msg:c.reason}
}
export function chances(t,p,skill){
 const faith=clip(50+10*(witnessOf(t,p)?.belief||0)+(p.preferred===3?8:0))
 const ability=clip(.8*p.skills[skill]+.2*(p.life?.mind?.axes?.[1]??50))
 const prayer=.03+(faith/100)**2
 const discovery=.03+(ability/100)**2
 return {faith,ability,seek:prayer/(prayer+discovery),insight:discovery/(prayer+discovery)}
}
export const assist=(q,skill)=>1+(.18+.82*clip(q.skills[skill])/100)*(.65+.35*(q.life?.mind?.axes?.[2]??50)/100)
export function contribute(t,p,q,skill,seconds,op){
 const r=t.knowledge.inquiry
 if(!r||r.waiting||r.done||r.progress>=100||skill!==r.skill)return
 const tired=clip(1-(p.desires?.fatigue||0)*.006,.4,1)
 const ability=chances(t,p,skill).ability
 const multiplier=q?assist(q,skill):1
 const base=seconds*(3+ability*.09)*tired
 const earned=Math.min(100-r.progress,base*multiplier)
 r.progress+=earned
 const credit=(x,amount)=>{
  const id=npcId(x)
  r.work[id]=(r.work[id]||0)+amount
  x.skills[skill]=clip(x.skills[skill]+.06*seconds)
 }
 credit(p,earned/multiplier)
 if(q)credit(q,earned-earned/multiplier)
 r.phase=q?'合作研习':'独自研习'
 r.latest={day:t.day,event:op,lead:npcId(p),partner:q?npcId(q):null,skill,ability,seconds,multiplier,earned,progress:r.progress}
 recordBeat(t,'research',r.thread,q?'cooperate':'solo',[npcId(p),q&&npcId(q)])
 note(r,r.latest)
}
export function milestone(t,p,op,word){
 const r=t.knowledge.inquiry
 if(!r||r.done||r.waiting||r.progress<100||!r.work[npcId(p)])return false
 const route=op==='seek'?'寻求神谕':'灵光一闪'
 const record={day:t.day,event:route,who:npcId(p),word,work:r.work,...chances(t,p,r.skill)}
 recordBeat(t,'research',r.thread,op,[npcId(p)],word)
 note(r,record)
 r.route=route;r.round++;r.phase=route;r.revision++
 r.progress=0;r.work={};r.next=t.time+2
 if(op==='seek')r.waiting={who:npcId(p),question:word,until:t.time+12}
 else r.hypothesis={who:npcId(p),word}
 t.log(t.nameOf(p.i)+' · '+route+' · '+word)
 return true
}
export function inquiryStep(t){
 const k=t.knowledge,r=k.inquiry
 if(!r||r.done)return
 if(r.waiting&&t.time>=r.waiting.until){
  r.waiting=null;r.phase='继续观察';r.revision++
  recordBeat(t,'research',r.thread,'silent')
  note(r,{day:t.day,event:'未得回应'})
 }
 const v=k.voyages?.at(-1)
 if(k.directive?.distance&&v?.status==='passed'&&v.km>=k.directive.distance){
  r.done=true;r.phase='完成航行试验';r.waiting=null
  note(r,{day:t.day,event:r.phase,id:v.id})
 }
 if(r.ambient&&r.round>=2&&!r.waiting&&!k.directive){r.done=true;r.phase='记下经验'}
 if(r.done)recordBeat(t,'research',r.thread,'done',[],r.phase)
 if(k.lab?.attempts>r.experiments){
  r.experiments=k.lab.attempts
  const x=k.lab.notes[0]
  r.phase=x.pass?'样品完成':'试作受挫'
  r.gap=null
  note(r,{day:t.day,event:r.phase,name:x.name})
 }
}
// Work is a scheduled use of real NPC time. Seek and insight are alternative
// transitions. Cooperation is independently composable with other actions.
export function chooseStudy(t,free,slots,serial){
 const r=t.knowledge.inquiry
 if(!r||r.done||r.waiting||r.next>t.time||!free.length||t.errands?.active.some(q=>q.design))return
 if(t.people.some(p=>p.pursuit?.why?.study))return
 const skill=r.skill,ready=r.progress>=100
 const pool=free.filter(p=>!ready||r.work[npcId(p)])
 if(!pool.length){
  if(ready&&!t.people.some(p=>r.work[npcId(p)])){r.progress=85;r.work={}}
  return
 }
 // A recent hands-on attempt makes its author a useful collaborator.
 // This adjusts selection only. Memory sharing still goes through consent,
 // visibility, and the encounter's conditional relay/request instructions.
 const firstHand=x=>!ready&&t.knowledge.realm?.rounds&&known(t,x).some(k=>
   k.by===npcId(x)&&k.skill===skill&&k.kind==='craft'&&t.day-k.day<=3)
 const score=x=>(firstHand(x)?32:0)+x.skills[skill]-.62*x.desires.fatigue+.22*(x.life?.mind?.axes?.[1]||50)+draw(t.seed,serial,91+x.i)*24
 pool.sort((x,y)=>score(y)-score(x))
 const p=pool[0],why={day:t.day,actor:npcId(p),group:'explore',study:true}
 let q=null,body,id
 if(ready){
  const prob=chances(t,p,skill),seek=draw(t.seed,serial,401)<prob.seek
  id=seek?'寻求神谕':'灵光一闪'
  const word=(r.gap?'缺'+r.gap[0]+'，可以换什么材料？':r.last?'试过'+r.last+'，还该怎么做？':'该怎样开始尝试'+r.goal+'？').slice(0,24)
  body=[[seek?'seek':'insight',seek?word:(r.gap?'换一种材料':r.last?'改变'+r.last+'的做法':'从已有发现推想新用途')]]
 }else{
  const partner=slots>=2?pool.find(x=>x!==p&&x.desires.fatigue<96):null
  if(partner&&draw(t.seed,serial,404)<.52+(p.life?.mind?.axes?.[3]??50)/250)q=partner
  id=q?'合作研习':'独自研习'
  body=[['compare','记忆'],['try',(r.gap?r.gap[0]+'的替代材料':r.last||r.goal).slice(0,24)]]
  if(q)body.push(['cooperate',skill,3],['call','互授'])
 }
 const a=compile(id,body)
 a.clip=ready?(id==='寻求神谕'?'Salute':'Idle'):q?'Chat':'Work'
 a.time=ready?1.3:1.85
 a.group='explore'
 why.id=id;r.next=t.time+(ready?2:3.6)
 return {p,q,a,why}
}
export function inquiryView(t){
 const r=t.knowledge.inquiry
 if(!r)return
 return {goal:r.goal,progress:r.done?100:Math.floor(r.progress),phase:r.phase,round:r.round,question:r.waiting?.question,
  lead:r.latest?.lead,peer:r.latest?.partner,multiplier:r.latest?.multiplier||1,missing:r.gap?.[0]}
}
