import {rememberMeal} from '../foodMemory.js'
import {eatExtra} from '../metabolism.js'
import {interpret} from '../inquiry.js'
import {pairKey,recordBeat} from '../chronicle.js'
import {learnByDoing,reflect} from './growth.js'
import {dialoguePlan,dialogueTest,isDialogueTest,dialoguePublic} from './dialogue.js'
import {matterReport} from '../matter.js'
import {lessonPlan,inspectLot,observeMaterial,memoryTest,memoryReading,knowledgeView} from '../experience.js'
import {memoryPublic,memoryFields,memoryTests} from './memory.js'
import {assist,contribute,milestone,observeHypothesis} from '../inquiry.js'
import {inventory} from '../atoms.js'
import {npcId} from '../npcIntent.js'
import {clip,danger,hasFood,mood,witnessOf,readings,own,sample} from './concepts.js'
import {roll,draw} from '../checks.js'
import {needs,emotions} from './catalog.js'
export function state(t){
 return t.knowledge.social??={serial:0,stats:{scheduled:0,completed:0,cancelled:0,refused:0,groups:{},actions:{},ops:{},seconds:{}},defs:{},saved:{},votes:[],alerts:[],recent:[]}
}
const defaults=p=>({mood:{...mood(p)},history:[],links:[],pledges:[],observed:{},last:'',at:0})
export const edge=(p,q,key)=>p?.social?.links.find(e=>e.to===npcId(q))?.scores[key]||0
const pledged=(p,q,tag)=>p?.social?.pledges.some(e=>e.to===npcId(q)&&(!tag||tag===e.tag))
export const strained=p=>mood(p).fear>=32||mood(p).anger>=30
export const low=p=>strained(p)||mood(p).grief>=28||mood(p).hope<=32||mood(p).joy<=28
export function update(t,p){
 const n=p.desires??={fatigue:15+(p.i*31+t.seed)%54,fun:18+(p.i*41+t.seed)%53,company:10+(p.i*53+t.seed)%54,practice:12+(p.i*39+t.seed)%51,at:t.time}
 const dt=Math.max(0,t.time-n.at);n.at=t.time
 const rise=[p.life?.body?0:p.carry?6:2.5,p.trait===0?5:3,p.trait===2?6:3,p.preferred===1?4:2]
 for(let i=0;i<needs.length;i++)n[needs[i]]=clip(n[needs[i]]+dt*rise[i])
 const s=p.social??=defaults(p),hunger=!hasFood(t),threat=danger(t)
 const base=[hunger?20:44,hunger?48:8,threat?68:8,hunger?39:9,hunger?24:55,threat?18:50]
 const memory=witnessOf(t,p)?.history?.at(-1)
 if(memory&&s.witness!==memory.word+memory.day){
  s.witness=memory.word+memory.day
  s.mood.fear=clip(s.mood.fear+(memory.event==='bolt'?24:-3))
 }
 for(let i=0;i<base.length;i++){
  const k=emotions[i]
  s.mood[k]+=Math.min(1,dt*.07)*(base[i]-s.mood[k])
 }
}
export const atRisk=(t,p,q,g,passed=false,read=null)=>{
 if(isDialogueTest(g))return dialogueTest(p,q,g)
 if(Array.isArray(g)){
  if(g[0]==='can')return memoryTest(t,p,q,g)
  const n=(read||readings(t))(g[1],p)
  return n!=null&&(g[0]==='lt'?n<g[2]:n>=g[2])
 }
 switch(g){
 case '有粮':return t.food>=.08
 case '有水':return t.knowledge.water>=1
 case '有柴':return t.wood>0||t.field.nodes.some(n=>n.id==='wood'&&n.stock)
 case '有火':return t.knowledge.hands?.fire!==0
 case '有险':return danger(t)
 case '缺食':return !hasFood(t)
 case '紧张':return strained(p)
 case '低落':return low(p)
 case '信任':return !!q&&edge(p,q,'信任')>=2
 case '亲近':return !!q&&edge(p,q,'亲近')>=2
 case '有约':return q&&pledged(p,q)
 case '对方有约':return q&&pledged(q,p)
 case '有疑':return (witnessOf(t,p)?.belief??0)<0||low(p)
 case '曾见':return !!(p.social?.history.length||witnessOf(t,p)?.history.length)
 case '同伴低落':return !!q&&low(q)
 case '愿意':return !low(p)&&(witnessOf(t,p)?.belief??0)>0
 case '有余':return t.food>t.population*.75+.14
 case '通过':return passed
 default:return memoryTest(t,p,q,g)
 }
}
export function eligible(t,p,q,a){
 if(a.pair&&!q||!a.requires.every(g=>atRisk(t,p,q,g)))return false
 // Fulfilment is checked in the ordered transaction, since an earlier
 // step in the same plan may have created the pledge.
 for(const [op,k] of a.program){
  if(op==='fulfill'&&a.requires.includes('有约')&&!pledged(p,q,k)||op==='teach'&&p.skills[k]<=q.skills[k])return false
 }
 return true
}
export function response(t,p,q,serial,plan){
 const m=mood(q),empathy=q.life?.mind?.axes?.[3]??50
 const fatigue=q.desires?.fatigue||0,loneliness=q.desires?.company||0
 const receiving=plan.group==='care'||plan.program.some(([op,x])=>op==='give'&&x==='other')
 const effort=plan.group==='labor'||plan.clip==='Work'||plan.clip==='Chop'
 const play=plan.group==='play'
 const factors={
   trust:edge(q,p,'信任')*.012-edge(q,p,'怨恨')*.012,
   mood:-(m.anger+m.fear)/(receiving?650:400),
   empathy:(empathy-50)/(receiving?700:250),
   rest:receiving?fatigue/680:effort?-fatigue/260:play?-fatigue/380:-fatigue/510,
   company:loneliness/610,
   context:receiving&&low(q)?.09:play?(q.desires.fun-50)/300:effort&&!hasFood(t)?.08:0
 }
 const chance=clip(.77+Object.values(factors).reduce((n,x)=>n+x,0),.08,.97)
 const drawValue=draw(t.seed,serial,30+q.i)
 return {peer:npcId(q),receiving,effort,play,chance,draw:drawValue,factors,accepted:drawValue<chance}
}
function sense(t,p,q,k,read){
 if(memoryFields.includes(k))return memoryReading(t,p,k)
 const h=t.knowledge.hands
 switch(k){
 case '粮食':return +t.food.toFixed(2)
 case '木材':return Math.floor(t.wood)
 case '饮水':return t.knowledge.water||0
 case '泉量':return Math.floor(t.field.water)
 case '火塘':return h?.fire===0?0:1
 case '敌情':return t.war?.units?.length||0
 case '天气':return t.buff[0]>0?'雨':t.season.id
 case '情绪':return low(p)?'低落':'安稳'
 case '同伴情绪':return low(q)?'低落':'安稳'
 case '记忆':return p.social?.history.at(-1)?.tag??witnessOf(t,p)?.history.at(-1)?.word??'未见'
 case '关系':return edge(p,q,'亲近')
 case '信仰':return witnessOf(t,p)?.belief??0
 case '信任':return q?edge(p,q,'信任'):t.society.trust
 case '生活':return hasFood(t)?'有储备':'口粮不足'
 default:return read(k,p)
 }
}
export const bump=(map,k,n=1)=>map[k]=(map[k]||0)+n
export const push=(a,x,max=12)=>{a.push(x);if(a.length>max)a.shift()}
// Prepare all debits, skill checks, promises and branches before committing a
// single effect. Rolls use a private cursor so previews can't consume luck.
export function prepare(t,p,q,plan,execute=false){
 if(!eligible(t,p,q,plan))return null
 const read=readings(t),effects=[],ledger={food:t.food,water:t.knowledge.water||0}
 const tests=t.knowledge.tests
 const sandbox={seed:t.seed,day:t.day,knowledge:{tests:{rolls:tests?.rolls||0,passes:tests?.passes||0,log:[]}}}
 let passed=false,hypothesis=plan.id,lessons=null
 const learningMode=plan.program.some(x=>x[0]==='cooperate')?'合作':plan.program.some(x=>x[0]==='teach')?'传授':'交流'
 const promises=new Set((p.social?.pledges||[]).filter(x=>q&&npcId(q)===x.to).map(x=>x.tag))
 let dialogue
 const passes=g=>dialogue&&isDialogueTest(g)?dialogue.test(g):lessons&&(memoryTests.includes(g)||Array.isArray(g)&&g[0]==='can')?lessons.test(g):atRisk(t,p,q,g,passed,read)
 function visit(list){
  for(const row of list){
   const [op,a,b,c]=row
   if(op==='guard'){
    if(!a.every(passes)||!visit(b))return false
   }else if(op==='if'){
    if((a!=='通过'||execute)&&!visit(passes(a)?b:c))return false
   }else{
    if(dialoguePublic.includes(op)){
     dialogue??=dialoguePlan(t,p,q,plan.id)
     if(!dialogue.apply(op,a))return false
    }
    if(memoryPublic.includes(op)){
     lessons??=lessonPlan(t,p,q,learningMode)
     if(!lessons.apply(row))return false
    }
    if(op==='seek'||op==='insight'){
     const r=t.knowledge.inquiry
     if(!r||r.done||r.waiting||r.progress<100||!r.work[npcId(p)]||effects.some(e=>e[0]==='seek'||e[0]==='insight'))return false
    }
    if(op==='reflect'){
     const row=p.social?.learning?.[a]
     if(!row||row.spent>=row.earned||effects.some(x=>x[0]==='reflect'&&x[1]===a))return false
    }
    if(op==='try')hypothesis=a
    if(op==='check'&&execute)passed=roll(sandbox,p,hypothesis,a,b).pass
    if(op==='give'&&(ledger[b]-=c)<-1e-9)return false
    if(op==='fulfill'&&!promises.delete(a))return false
    if(op==='promise')promises.add(a)
    if(op==='teach'&&p.skills[a]<=q.skills[a])return false
    effects.push(row)
   }
  }
  return true
 }
 if(!visit(plan.program))return null
 return {effects,ledger,lessons,dialogue}
}
export function applySocial(t,p,q,plan,prepared){
 const {ledger,effects}=prepared,s=state(t),read=readings(t),day=t.day
 t.food=Math.max(0,ledger.food);t.knowledge.water=Math.max(0,ledger.water)
 const gains=[]
 const memo=(actor,tag,detail)=>push(actor.social.history,{day,tag,detail})
 const message=(from,to,line)=>{memo(from,'说',line);if(to)memo(to,'听见',line)}
 let hypothesis=plan.id,reply='',eventIndex=0
 for(const [op,a,b,c] of effects){
  bump(s.stats.ops,op)
  if(['try','signal','vote','propose','counter'].includes(op))interpret(t,p,op,a)
  const x=a==='other'?q:p,y=x===p?q:p
  if(dialoguePublic.includes(op)){
   const event=prepared.dialogue.events[eventIndex++]
   recordBeat(t,'dialogue',pairKey(npcId(p),npcId(q)),op,[npcId(p),npcId(q)],a,{serial:p.pursuit?.serial})
   if(op==='propose'||op==='counter'){
    const to=npcId(q),from=npcId(p)
    if(op==='propose')s.lastProposal={to,from,tag:a,at:t.time,day}
    // A refused invitation never reaches this transaction. Keep both
    // positions on record, without restarting from the same two votes.
    for(const vote of s.votes)if(vote.tag===a&&(vote.who===to||vote.who===from))vote.heard=true
   }
   for(const [actor,peer] of [[p,q],[q,p]])push(actor.social.history,{day,tag:op,detail:a,actor:event.actor,peer:npcId(peer),source:event.source,at:event.at})
   continue
  }
  switch(op){
   case 'inspect':{
    const [actual,measure]=inspectLot(t,p,inventory(t),a,b)
    memo(p,'实物查验',measure?[actual.name,...measure]:[a,b,'未知'])
    if(measure){
     observeMaterial(t,p,actual,measure)
     gains.push([p,actual.blueprint?.skill?.[0]??(actual.tags.includes('木材')?1:actual.tags.some(x=>['植物','食物','水源'].includes(x))?0:2),'实测'])
     const row=[a==='实物'?actual.name:a,...measure]
     if(!s.findings?.some(x=>JSON.stringify(x)===JSON.stringify(row)))push(s.findings??=[],row,6)
    }
    break
   }
   case 'observe':case 'compare':{
    const old=p.social.observed[a],value=sense(t,p,q,a,read)
    p.social.observed[a]=value
    memo(p,a,op==='compare'&&old!=null?[old,value]:value);break
   }
   case 'remember':memo(x,b);break
   case 'recall':x.social.recall=x.social.history.at(-1)?.tag||witnessOf(t,x)?.history.at(-1)?.word||'';break
   case 'ask':case 'say':message(p,q,a);break
   case 'answer':reply=low(q)?'我不太好':!hasFood(t)?'我担心口粮':'我愿听听';message(q,p,reply);break
   case 'listen':memo(p,'倾听',reply||q.social.last||'沉默');break
   case 'feel':x.social.mood[b]=clip(x.social.mood[b]+c);break
   case 'ease':x.desires[b]=clip(x.desires[b]-c);break
   case 'give':if(b==='food'){
    eatExtra(t,x,c)
    if(x!==p)rememberMeal(t,x,'分给我',p.life?.name?.split('·')[0].trim()||'同伴',c,p)
   }
    memo(x,b==='food'?'吃过口粮':'喝过水',c);x.social.mood.joy=clip(x.social.mood.joy+4);break
   case 'relate':{
    const to=npcId(y)
    let link=x.social.links.find(e=>e.to===to)
    if(!link){link={to,scores:{}};push(x.social.links,link,16)}
    link.scores[b]=clip((link.scores[b]||0)+c,-50,50);break
   }
   case 'promise':if(!pledged(p,q,a)){
    push(p.social.pledges,{day,to:npcId(q),tag:a})
    recordBeat(t,'promise',JSON.stringify([npcId(p),npcId(q),a]),op,[npcId(p),npcId(q)],a,{serial:p.pursuit?.serial})
   }break
   case 'fulfill':
    recordBeat(t,'promise',JSON.stringify([npcId(p),npcId(q),a]),'fulfilled',[npcId(p),npcId(q)],a,{serial:p.pursuit?.serial})
    p.social.pledges=p.social.pledges.filter(e=>e.to!==npcId(q)||e.tag!==a);memo(q,'履约',a);break
   case 'reflect':if(reflect(t,p,a))memo(p,'复盘',a);break
   case 'teach':gains.push([q,a,'请教']);q.skills[a]=Math.min(p.skills[a],q.skills[a]+b);q.taughtBy=npcId(p);break
   case 'practice':gains.push([p,a,'练习']);p.skills[a]=clip(p.skills[a]+b);break
   case 'cooperate':
    gains.push([p,a,'合作'],[q,a,'合作'])
    p.social.help={skill:a,until:t.time+b,by:npcId(q),multiplier:assist(q,a)}
    q.social.help={skill:a,until:t.time+b,by:npcId(p),multiplier:assist(p,a)}
    memo(p,'共同研习',npcId(q));memo(q,'共同研习',npcId(p));break
   case 'seek':case 'insight':milestone(t,p,op,a);break
   case 'support':x.social.help={skill:b,until:t.time+c};break
   case 'try':hypothesis=a;memo(p,'待验证',a);observeHypothesis(t,p,a);break
   case 'check':{
    const passed=roll(t,p,hypothesis,a,b).pass
    gains.push([p,a,passed?'检验':'受挫'])
    memo(p,passed?'通过':'未通过',hypothesis);break
   }
   case 'signal':case 'vote':push(op==='signal'?s.alerts:s.votes,{day,who:npcId(p),tag:a},32);break
   case 'believe':{
    const h=t.knowledge.hands??={},records=h.observers??={},entry=records[npcId(p)]??={belief:0,history:[]}
    entry.belief=clip(entry.belief+a,-5,5);break
   }
  }
 }
 prepared.dialogue?.commit()
 prepared.lessons?.commit()
 // Describe a real exchange once, even when a longer compound action
 // contains both a gesture, speech and its response. Pledges have their
 // own durable record; a greeting embedded in them is not another scene.
 if(q&&!prepared.dialogue?.events?.length&&!effects.some(x=>x[0]==='promise'||x[0]==='fulfill')){
  const beat=['give','teach','cooperate','support','ask','say'].map(k=>effects.find(x=>x[0]===k&&(!['give','support'].includes(k)||x[1]==='other'))).find(Boolean)
  if(beat){
   const [op,a,b]=beat
   const what=op==='give'?(b==='food'?'口粮':'饮水'):op==='ask'||op==='say'?a:plan.id
   recordBeat(t,'encounter',p.pursuit?.serial??t.time,op==='cooperate'?'collaborate':op,[npcId(p),npcId(q)],what,
    {serial:p.pursuit?.serial,group:plan.group,activity:plan.id,reply:!!reply})
  }
 }
 for(const args of gains)learnByDoing(t,...args)
 const pair=effects.find(x=>x[0]==='cooperate')
 const trial=effects.find(x=>x[0]==='check')
 const practice=effects.find(x=>x[0]==='practice')
 if(!effects.some(x=>x[0]==='seek'||x[0]==='insight')){
  if(pair)contribute(t,p,q,pair[1],plan.time,'cooperate')
  else if(trial||practice)contribute(t,p,null,(trial||practice)[1],plan.time,trial?'check':'practice')
  else if(effects.some(x=>x[0]==='try'))contribute(t,p,null,t.knowledge.inquiry?.skill,plan.time,'try')
 }
 for(const x of q?[p,q]:[p]){
  x.social.last=plan.id;x.social.at=t.time;x.social.group=plan.group
  if(q){x.lastCompanion=npcId(x===p?q:p);x.conversations=(x.conversations||0)+1}
 }
}
export function report(t){
 const s=t.knowledge.social,k=t.knowledge
 return {stats:s?.stats,formulas:s?.defs||{},recipes:s?.saved||{},prior:s?.prior,decisions:s?.recent,latestVotes:s?.votes,alerts:s?.alerts,
  goal:k.directive,matter:matterReport(t),knowledge:knowledgeView(t),research:k.inquiry,tests:k.tests,lab:k.lab,voyages:k.voyages,people:t.people.filter(p=>p.clan===t.society.player).map(p=>({id:npcId(p),needs:p.desires,social:p.social,know:p.know,lesson:p.lesson,readings:sample(t,p)}))}
}
