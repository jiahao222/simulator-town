import {roleScope} from './compact.mjs'
import {bindRole,narrator,observableItems} from './viewpoint.mjs'
import {events} from './event-types.mjs'
import {categoryBits,modes} from './frequency.mjs'
import {readFileSync} from 'node:fs'
import {personalOutlook,dialogueView,memoryTest,privateNotes,testimony,socialReadings,socialLibrary,algebra,itemHints,programOp,weather,normalizePlan,TOPICS,SKILLS,blessings,costs,signals,previewStory,situation,npcId,opportunity} from './world.mjs'

export const limits={person:420,camp:420,invention:560,custom:480,event:320,faith:160}
const intents=['learn','collect','make','join','fetch','store','withdraw','pursue','compose','prefer','concept']
const scopes={person:[...intents,...Object.keys(algebra.operations)],camp:[...intents,...Object.keys(algebra.operations)],invention:[...intents.slice(0,5),...Object.keys(algebra.operations)],event:['event'],custom:['bind'],faith:['vow']}
export const rules={
 version:1,deepseek:{modes,categoryBits,default:'medium',custom:'events:32x[0-3]',legacy:'custom:0..255',events},decision:{default:'medium',events,custom:'events:32x[0-3]'},social:{catalog:'/v1/social',operations:Object.keys(socialLibrary.operations),categories:socialLibrary.groups},algebra,topics:TOPICS,scopes,limits,skills:SKILLS,powers:{...blessings,rain:{cost:costs[0],first:true,...weather.rain},bolt:{cost:costs[3],first:true,...weather.bolt},ring:{price:'min(12,2+people)',sharedFree:'grace'},grace:{cost:3,sharedFree:'ring'},craft:{cost:costs[1],rank:2},summon:{cost:costs[2],rank:3}}, 
 examples:JSON.parse(readFileSync(new URL('./examples.json',import.meta.url))),
 actions:{move:['to'],skill:['skill','min','seconds'],take:['site','count'],load:['from','key','count'],
  make:[],equip:[],fill:[],deliver:[]},
 effects:{slow:['work','travel'],loss:['spring','wood','berries'],demand:['food','water'],vow:['grain','wood','craft'],
   bind:Object.keys(signals)},
 budget:{timeoutSeconds:18,snapshotChars:1800}
}
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
// Convert only the documented external shapes. Never accept an actor, price, source,
// rank, power, effect script or arbitrary save command from a model.
export function convert(topic,p){
 if(!Object.hasOwn(scopes,topic)||!object(p))return null
 const {name,why}=p
 let steps
 if(topic==='event'&&exact(p,['name','why','days','effects'])){
  steps=[['event',{name,days:p.days,effects:p.effects}]]
 }else if(topic==='faith'&&exact(p,['name','why','vow'])){
  steps=[['vow',p.vow]]
 }else if(topic==='custom'&&exact(p,['name','why','on'])&&object(p.on)){
  const clauses=[]
  for(const [event,rows] of Object.entries(p.on)){
   if(!Array.isArray(rows)||!rows.length)return null
   for(const row of rows){
    if(!Array.isArray(row)||![4,8,12].includes(row.length)||clauses.length>=5)return null
    clauses.push([event,...row])
   }
  }
  steps=[['bind',name,clauses]]
 }else if(['person','camp','invention'].includes(topic)){
  if(!exact(p,['name','why','steps'])||!Array.isArray(p.steps)||!p.steps.every(s=>Array.isArray(s)&&scopes[topic].includes(s[0])))return null
  steps=p.steps
 }else return null
 return normalizePlan(topic,{name,why,steps})
}
const why={person:'这位族人眼下想做的事',camp:'围火商量眼前的困难',invention:'尝试一种能解决眼前麻烦的新工具',custom:'从最近的共同经历商量新约定',event:'根据现有征兆推演后果',faith:'为下次献上供品立愿'}
export function context(t,selected,id='',automatic=false,allow,preferred=null,forModel=false){
 const topic=id||(selected?'person':'camp')
 const request=topic==='auto'?opportunity(t,allow):{topic,reason:why[topic]}
 if(!request||!Object.hasOwn(TOPICS,request.topic))return {error:'暂时没有需要商议的新情况'}
 if(request.topic==='person'){
  if(!request.actor)request.actor=t.people.find(p=>npcId(p)===selected)
  if(!request.actor)return {error:'请先选择一位族人'}
 }
 request.manual=!automatic
 const pov=t.knowledge.realm?(forModel||automatic||request.actor?narrator(t,request,preferred):null):request.actor
 if(t.knowledge.realm&&forModel&&!pov)return {error:'没有能回答的族人'}
 const info=situation(t,pov?{...request,actor:pov}:request),s=info.state,h=t.knowledge.hands
 // Material and social work must be executable by the actual speaker.
 if(pov&&forModel&&['invention','camp'].includes(request.topic))request.actor=pov
 if(info.topic==='faith'&&!s.allowedVows.length)return {error:'成立氏族后，需有可准备的供品且尚未立愿'}
 if(info.topic==='event'){
  if(t.knowledge.event)return {error:'上一场变故尚未结束'}
  if(t.food<t.count*.5)s.signs.push('口粮不足半天')
  if(h?.fire===0)s.signs.push('火塘熄灭')
  if(!s.signs.length&&!s.pressure)return {error:'没有足够的环境征兆'}
 }
 if(info.topic==='custom'&&t.knowledge.customs?.laws.length>=6)return {error:'请先撤销一条旧约'}
 if(h){
  const seen=pov&&h.observers?.[npcId(pov)]
  s.camp={fire:h.fire===0?'火已熄灭，需要干柴':'火塘有火',happened:h.last||'',work:h.news||''}
  if(seen){s.camp.witness=seen.history.slice(-2).map(r=>r.word);s.camp.trust=seen.belief}
 }
 if(t.knowledge.realm&&['person','camp'].includes(request.topic)){
   const n=request.actor?.desires
   const a=pov||request.actor||t.people.find(x=>x.clan===t.society.player)
   const local=t.knowledge.social
   if(request.actor&&automatic)s.contacts=['可传子女','可传访客','访客可教','将遗忘','独传'].filter(g=>memoryTest(t,request.actor,null,g))
   s.desires=n?Object.fromEntries(['fatigue','fun','company','practice'].map(k=>[k,Math.round(n[k])])):{}
   s.social={notes:request.actor?privateNotes(t,request.actor).slice(0,4):undefined,known:Object.keys(local?.saved||{}).filter(key=>!local.owners?.[key]||request.actor&&local.owners[key]===npcId(request.actor)).slice(-5),readings:Object.fromEntries(Object.entries(socialReadings(t,a)).slice(-5)),
    recent:request.actor?.social?.history.slice(-2),mood:request.actor?.social?Object.values(a.social.mood).map(Math.round):undefined,
    votes:local?.votes.slice(-2).map(v=>v.tag),signals:local?.alerts.slice(-2).map(v=>v.tag)}
   const topics=request.actor?dialogueView(t,a).slice(-3):[]
   if(topics.length)s.social.dialogues=topics
 }
 if(t.knowledge.realm&&['person','camp','invention'].includes(request.topic)){
   const k=t.knowledge
   const r=k.inquiry
   const speaker=pov&&npcId(pov)
   const participant=!!speaker&&(r?.hypothesis?.who===speaker||r?.latest?.lead===speaker||r?.latest?.partner===speaker||r?.work?.[speaker]>0)
   const observer=participant||!pov
   const gapReported=r?.gap&&!r?.hypothesis&&!r?.answer&&request.topic==='camp'
   s.research={wish:k.directive?.text,own:speaker?r?.perceptions?.[speaker]?.line:undefined,question:participant&&r?.ambient?r.goal:undefined,gap:observer||gapReported?r?.gap:undefined,prior:observer?r?.last:undefined,
    route:observer?r?.route:undefined,lead:r?.hypothesis?.who===speaker?r?.hypothesis?.word:undefined,
    reply:participant?r?.answer:undefined,round:observer?r?.round||undefined:undefined,skills:pov?.skills.slice(0,4).map(Math.floor)}
   const accounts=testimony(t,pov||request.actor)
   if(accounts.length)s.research.experience=accounts
   if(!Object.keys(s.research).some(k=>k!=='skills'&&s.research[k]))delete s.research
 }
 if(pov&&t.knowledge.realm)bindRole(t,pov,s)
 if(pov&&request.topic==='person'&&t.knowledge.land)s.outlook=personalOutlook(t,pov)
 const fits=()=>JSON.stringify(s).length<=rules.budget.snapshotChars
 for(const list of [s.social?.recent,s.memory,s.social?.notes,s.customs?.recent,s.customs?.uses,s.customs?.tools,s.tools,s.social?.dialogues]){
  while(list?.length&&!fits())list.shift()
 }
 if(!fits())delete s.callback
 if(!fits())delete s.outlook
 if(['person','camp','invention'].includes(request.topic)){
  s.items=[]
  const rows=pov?observableItems(t,pov,itemHints(t)):itemHints(t)
  // Recently produced lots first. Trim at row boundaries, never split a property.
  const made=rows.filter(r=>/^(art|tool)-/.test(r[0])).reverse()
  const raw=rows.filter(r=>!/^(art|tool)-/.test(r[0]))
  for(const row of [...made.slice(0,2),...raw,...made.slice(2)]){
   s.items.push(row)
   if(!fits())s.items.pop()
  }
  if(!s.items.length)delete s.items
 }
 if(!fits())return {error:'当前情境太长，暂用本地判断'}
 if(t.knowledge.realm){
  if(info.topic==='camp'&&s.research?.wish)info.mode='research'
  else if(automatic&&info.topic==='person')info.mode='personal'
  else if(automatic&&['camp','event','custom','faith'].includes(info.topic))info.mode=info.topic
  else if(automatic&&info.topic==='invention'&&request.target){info.mode='invention';s.target=request.target}
 }
 if(s.role)info.scope=roleScope(s)
 return {info:structuredClone(info),request}
}
export function preview(t,request,plan){
 const c={goal:'story',source:request.actor?'person':'settlement',topic:request.topic,plan}
 if(request.actor)c.actor=npcId(request.actor)
 if(programOp(plan.steps[0][0]))return previewStory(t,c)
 if(request.topic==='invention'&&!plan.steps.some(([op,key])=>op==='make'&&(!request.target||key===request.target)||op==='join'&&!request.target))return {ok:false,msg:'试制需要图纸或零件'}
 if(request.target==='water'&&!plan.steps.some(([op])=>op==='fetch'))return {ok:false,msg:'缺少试用取水步骤'}
 return previewStory(t,c)
}
export function planTrace(t,c){
 if(!c)return null
 if(c.goal==='story'){
  const trial=previewStory(t,c)
  return {topic:c.topic,name:c.plan.name,steps:c.plan.steps,atoms:trial.execution||[],valid:!!trial.ok}
 }
 if(c.goal==='hand')return {power:c.kind,price:c.price,path:c.path}
 return null
}


