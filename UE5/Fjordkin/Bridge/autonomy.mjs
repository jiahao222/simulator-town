import {socialLibrary,previewStory,availableForNpc,npcId,frequencyDraw,hazardKey} from './world.mjs'
import {activityEvent,events,pivotal,researchEvent} from './event-types.mjs'

// A changed fact generates a single opportunity. No network work is done
// from inside the simulation or its save/replay loop.
export class Opportunities {
 constructor(){
  this.previous=new Map()
  this.queue=[]
  this.serial=0
 }
 push(index,reason,actor,details={}){
  const event={index,reason,actor,serial:++this.serial,...details}
  this.queue.push(event)
 }
 change(key,value){
  if(this.previous.get(key)===value)return false
  this.previous.set(key,value)
  return true
 }
 observe(t){
  const k=t.knowledge,s=k.social,lab=k.lab
  if(!k.realm||!this.change('time',k.nextChoice))return
  const add=(index,reason,actor,other)=>this.push(index,reason,actor,{day:t.day,...other})
  const insights=k.personalInsights
  if(insights?.length&&this.change('insight',insights.at(-1))){
   const seen=this.insight,first=seen?insights.indexOf(seen)+1:0
   for(const x of insights.slice(first))if(x.day===t.day)
    add(17,(['采集','林木','手作','祭仪'][x.skill]||'手艺')+'方面刚有了新经历，'+x.how,x.actor,
     {extra:true,checked:true,insight:true,rating:[12,13,10,25][x.skill]})
   this.insight=insights.at(-1)
  }
  const offer=s?.lastProposal
  if(offer&&this.change('offer',offer))add(0,'收到提议'+offer.tag,offer.to,{offer})
  const site=t.projects?.find(v=>v&&!v.completed)
  const works=site?'工程'+site.id+'阶段'+site.phase:t.society?.expansion?'扩建住处'+t.society.houses:''
  if(this.change('works',works)&&works)add(8,works)
  const risk=hazardKey(t)
  if(this.change('hazard',risk)&&risk)add(4,'环境征兆发生变化')
  const attack=t.war?.units?.some(x=>!x.dead&&!x.retreat&&x.hp>0)
  if(this.change('attack',attack)&&attack)add(6,'发现来袭者',null,{extra:true})
  const ill=k.event&&/病|伤|痛|疫/.test(k.event.name)
  if(this.change('ill',ill)&&ill)add(5,k.event.name,null,{extra:true})
  const family=t.family
  if(family){
   const n=family.births+family.pregnancies
   if(this.change('family',n)&&n)add(20,'家中需要迎接和照顾新成员',null,{extra:true})
   if(this.change('grown',family.adults)&&family.adults)add(21,'新一代长大成人',null,{extra:true})
  }
  if(this.change('stage',t.level)&&t.level>0)add(15,'聚落到了'+t.stageName,null,{extra:true})
  const rite=t.pending
  if(this.change('rite',rite)&&rite)add(24,'营地已送来供品')
  const visitor=lab?.visit
  if(this.change('visit',visitor?.day)&&visitor)add(23,'邻族来访')
  const history=lab?.history?.find(x=>x.op==='imprint')
  if(this.change('learn',history)&&history)add(22,'有了新心得',history.who)
  const relation=t.society?.trust
  if(this.change('trust',Math.floor((relation??50)/25))&&t.day>1)add(31,'氏族的信任感发生变化',null,{extra:true})
  const law=k.customs?.laws.at(-1)
  if(this.change('rule',law)&&law&&t.day>1)add(28,'新约定开始生效',null,{extra:true})
  const voyage=k.voyages?.at(-1)
  if(this.change('voyage',voyage)&&voyage)add(11,'试航结果'+voyage.status)
  const inquiry=k.inquiry
  if(inquiry&&!inquiry.done&&this.change('study',inquiry.goal+'/'+inquiry.revision))add(researchEvent(t),'研究方向有了新线索')
  const result=lab?.notes?.[0]
  if(this.change('trial',result)&&result)add(10,result.pass?'试作有了结果':'试作受挫')
  if(this.change('day',t.day)){
   if(t.food<t.count*.5||k.water<1)add(12,'口粮或饮水吃紧')
   if(t.wood<t.count*.2)add(13,'营地缺柴')
   const danger=t.war?.units?.find(x=>!x.dead&&!x.retreat)
   if(danger&&this.change('opponent',danger))add(30,'与其他氏族发生接触',null,{extra:true})
  }
  const act=s?.recent.at(-1)
  if(act&&this.change('social',act)&&!act.source&&act.result!=='cancelled'&&act.day>=t.day-1){
   const index=activityEvent(act)
   add(index,(act.result==='refused'?'邀约未成，':'刚刚')+act.id,act.actor,{act,extra:true})
  }
  // Expire stale opportunities as actors move on. Keep urgent matters first.
  this.queue=this.queue.filter(a=>a.day>=t.day-1&&(!a.offer||a.offer===s?.lastProposal))
  this.queue.sort((a,b)=>Number(pivotal.has(b.index))-Number(pivotal.has(a.index)))
 }
}

// Weigh only acts already registered in the simulation. The decision service
// receives short labels. It may select an index; it never supplies a command.
const preferred=['order','care','tension','order','safety','care','safety','safety','labor','labor','explore','explore',
 'subsistence','labor','order','order','subsistence','bond','bond','play','care','culture','culture','culture',
 'ritual','ritual','ritual','ritual','order','exchange','bond','order']
const free=(t,p)=>p&&p.clan===t.society.player&&!p.carry&&p.i!==t.sanctum.smith&&availableForNpc(p,t.time)
export function shortlist(t,e){
 const people=t.people.filter(p=>free(t,p))
 const p=e.actor?people.find(x=>npcId(x)===e.actor):people[frequencyDraw(t.seed,e.serial,571)*people.length|0]
 if(!p)return
 const id=npcId(p),k=t.knowledge,choices=[]
 function add(name,op,label=name){
  const cmd={goal:'story',source:'person',actor:id,topic:'person',plan:{name,why:'依当前处境判断',steps:[op]}}
  const check=previewStory(t,cmd)
  if(!check.ok)return
  const peer=check.execution?.find(x=>x.op==='invite')?.peer
  if(e.offer&&peer!==e.offer.from)return
  choices.push({cmd,label,peer})
 }
 let row
 if(e.offer){
  row=p.social?.dialogues?.find(x=>x.peer===e.offer.from&&x.tag===e.offer.tag&&x.at===e.offer.at&&x.phase==='pending')
  if(!row||!people.some(q=>npcId(q)===row.peer))return
  add('回应同意',['compose',[['accept',row.tag]]],'同意讨论'+row.tag)
  add('回应谢绝',['compose',[['decline',row.tag]]],'谢绝'+row.tag)
  const alternative=k.social.votes.slice().reverse().find(v=>v.who===id&&!v.heard&&v.tag!==row.tag)
  if(alternative)add('改提己见',['compose',[['counter',alternative.tag]]],'改提'+alternative.tag)
 }else{
  const pool=socialLibrary.activities
  const ordered=pool.map((a,i)=>{
   const affinity=activityEvent(a)===e.index?2:a.group===preferred[e.index]?1.2:0
   const urge=(p.desires?.[a.drive]??40)/100
   return {a,score:affinity+urge+frequencyDraw(t.seed,e.serial,i+351)}
  }).sort((a,b)=>b.score-a.score)
  for(const {a} of ordered){
   if(a.id===e.act?.id)continue
   add(a.id,['pursue',a.id])
   if(choices.length>=2)break
  }
 }
 if(!choices.length)return
 if(choices.length<3)choices.push({label:'按原安排继续'})
 const state={场景:events[e.index],起因:e.reason,供给:[Math.floor(t.food),Math.floor(t.wood),k.water||0],
  季节:t.season.name,技能:p.skills.slice(0,4).map(Math.floor),疲劳:Math.round(p.desires?.fatigue||0),
  情绪:p.social?Object.values(p.social.mood).map(Math.round):undefined,性格:p.life?.mind?.traits?.slice(0,3),
  意见:row?.tag,关系:row?p.social.links.find(x=>x.to===row.peer)?.scores:undefined}
 return {actor:p,row,choices,request:{topic:'person',state,candidates:choices.map(c=>c.label)}}
}
export function stillFits(t,item,choice){
 if(!free(t,item.actor)||!t.people.includes(item.actor))return false
 if(item.row&&!item.actor.social?.dialogues?.includes(item.row))return false
 const trial=previewStory(t,choice.cmd)
 return trial.ok&&trial.execution?.find(x=>x.op==='invite')?.peer===choice.peer
}
