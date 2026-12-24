// Context is a live query. A client chooses a key, never an actor skill, price or effect payload.
import {animals,longShip,inventory,campPoint,canLift,npcId,directedTask,previewStory,weather} from './world.mjs'

const rule=(key,label,requires,steps,verb=key,arg='')=>({key,label,requires:requires.split(' '),ops:steps.split(' '),verb,arg})
export const recipes=[
 rule('take','拿起','portable','lift drop','grab'),
 rule('scoop','捧水','liquid portable','lift wet quench','grab'),
 rule('grace','赐福','person','bless'),
 rule('water','取水','worker','move skill make equip fill deliver'),
 rule('fuel','拾柴','worker','move skill take deliver'),
 rule('forage','采果','worker','move skill take deliver'),
 rule('assemble','制器','worker','move skill make equip take deliver'),
 rule('fetch','装水','器具 容器 便携 防漏','move equip fill deliver','assign','water'),
 rule('pick','运野莓','器具 容器 便携','move take deliver','assign','forage'),
 rule('carrywood','运柴','器具 容器 便携 宽口','move take deliver','assign','fuel'),
 rule('think','心愿','person','observe propose','idea','person'),
 rule('supply','请人取水','source','move equip fill deliver','assign','water'),
 rule('collect','请人采集','edible harvest','move skill take deliver','assign','forage'),
 rule('gather','请人拾柴','fuel harvest','move skill take deliver','assign','fuel'),
 rule('kindle','引火','hearth cold','dry ignite','power','kindle'),
 rule('ward','庇护','hearth','guard resist','power','ward'),
 rule('accept','接受','offering','consume empower'),
 rule('return','归还','offering','release'),
 rule('faith','祷愿','hearth','observe propose','idea','faith'),
 rule('recorded','旧图纸','craft','preview make fetch'),
 rule('invent','新发明','craft','observe propose','idea','invention'),
 rule('craft','营建','settlement','build','power','craft'),
 rule('summon','召集','settlement','summon','power','summon'),
 rule('rain','降雨','exposed',weather.rain.ops.join(' '),'cast'),
 rule('bolt','落雷','conductive',weather.bolt.ops.join(' '),'cast'),
 rule('bloom','丰收','growable','grow','cast'),
 rule('gale','顺风','passable','stride','cast'),
 rule('ring','祝福','drawable','outline bless','aim','ring'),
 rule('camp','议事','social','observe propose','page','council'),
 rule('powers','神迹','altar','inspect','page','sky'),
 rule('world','世界','observer','inspect','page','world'),
 rule('speed','变速','clock','rate'),
 rule('pause','暂停','clock','pause'),
 rule('globe','星球','observerView','view','local','globe'),
 rule('report','记录','observerView','serialize','local','report'),
 ...['camp','invention','faith','custom','event','auto'].map((arg,i)=>rule('ask-'+arg,
    ['聚落','发明','信仰','习俗','环境','倾听'][i],'forum','observe propose','idea',arg))
]
const titles={favor:'赐福',storm:'灾难',sky:'神迹',world:'世界',council:'商议',ground:'土地'}
const pages={
 favor:['exposed','growable','passable','drawable'],storm:['conductive'],
 sky:['exposed','conductive','growable','passable','drawable','social','observer','archive'],
 world:['clock','observerView','settlement','altar'],
 council:['forum','altar','archive']
}
// The same tags on a new item select the same recipes; no model, name or prefab comparisons in the UI.
export function actionsFor(tags){
 const has=new Set(tags)
 return recipes.filter(r=>r.requires.every(k=>has.has(k))&&!(r.key==='take'&&has.has('liquid')))
}
function entities(s,f){
 const list=[],lots=inventory(s.t),byId=new Map(lots.map(v=>[v.id,v]))
 const add=(id,name,at,radius,height,tags)=>{
  const ops=[...new Set(actionsFor(tags).flatMap(r=>r.ops))]
  const lot=byId.get(id)??(id==='hearth'?f.hands.climate?.matter:null)
  const traits=lot?.tags||[]
  const values=lot?.values||[]
  const item={id,name,x:Math.round(at.x),y:Math.round(at.y),radius,height,tags:[...new Set([...tags,...traits])],ops,
    unit:lot?.unit||'个',amount:lot?.amount??1,values:values.map(([tag,amount,unit])=>({tag,amount,unit})),traits}
  if(lot?.uses)item.capabilities=lot.uses.map(([label,from,to,count,unit])=>({label,from,to,count,unit}))
  if(id==='hearth')item.values.push({tag:'火势',amount:f.hands.climate.fire,unit:'级'})
  if(tags.includes('person')){
   const p=s.t.people.find(p=>npcId(p)===id)
   for(const [i,tag] of ['采集','拾枝','手作','祭仪'].entries())item.values.push({tag,amount:Math.floor(p.skills[i]),unit:'级'})
  }
  list.push(item)
 }
 for(const p of f.people)add(p.id,p.name,p,56,98,['person','worker','portable','altar'])
 const h=f.hands
 add('spring','石泉',f.spring,148,15,['source','liquid','exposed','growable',...(f.water>=h.climate.scoop?['portable']:[]),'altar'])
 add('hearth','火塘',h.hearth,100,30,['hearth','social','exposed','altar',...(!h.climate.fire?['cold']:[]),...(h.offer?['offering']:[])])
 if(h.tree.standing)add('tree','杉树',h.tree,91,142,['conductive','exposed','altar'])
 add('reed','苇丛',f.reeds,95,39,['growable','craft','exposed','altar'])
 for(const item of h.items){
  const tags=item.id==='wood'?['fuel']:['edible','growable']
  const moved=!!s.t.knowledge.hands?.[item.id]
  add(item.id,item.name,item,75,24,[...tags,...(!moved?['harvest']:[]),'portable','craft','exposed','altar'])
 }
 for(const item of s.t.knowledge.records||[]){
   // Actual device capabilities were derived from the validated design at make-time.
   if(!item.design||!Array.isArray(item.tags))continue
   const angle=item.id*2.39996,r=175+43*Math.sqrt(item.id)
   add('tool-'+item.id,item.design.name,{x:r*Math.sin(angle),y:r*Math.cos(angle)},55,32,['器具',...item.tags,'altar'])
   list.at(-1).geometry=item.design.profile
 }
 for(const e of lots){
   if(!e.blueprint||e.amount<1)continue
   const [x,y]=campPoint({x:e.at[0],y:e.at[1]})
   add(e.id,e.name,{x,y},49,Math.max(24,e.blueprint.profile[3]),['craft','altar'])
   list.at(-1).geometry=e.blueprint.profile
   list.at(-1).vessel=longShip(e.blueprint)
 }
 return list
}
function programs(t,obj){
 const offers=[]
 function add(label,step){
   const plan={name:'工艺委托',why:'按手边的物资试作',steps:[step]}
   const cmd={goal:'story',source:'player',topic:'camp',plan}
   const trial=previewStory(t,cmd)
   const key=step.join('/')
   const hint=trial.ok?trial.execution.length+' 步':trial.msg
   offers.push({key,label,verb:'program',hint,ops:trial.ok?trial.execution.map(x=>x.op):[],cmd})
 }
 for(const use of obj.capabilities||[])add(use.label,['apply',obj.id,use.label])
 if(obj.id?.startsWith('art-'))add('再制',['remake',obj.id])
 const seen=new Set()
 for(const a of t.knowledge.artifacts||[]){
   if(!obj.traits||a.id===obj.id||seen.has(a.blueprint.name))continue
   if(a.blueprint.inputs.some(([tag,n,u])=>obj.traits.includes(tag)&&u===obj.unit)){
    add('制'+a.blueprint.name,['remake',a.id])
    seen.add(a.blueprint.name)
   }
 }
 return offers
}
const location=at=>[[Math.round(at.x),Math.round(at.y)]]
export class Interaction {
 constructor(){this.clear()}
 clear(){this.animal='';this.focus='';this.spot=null;this.aim='';this.carry=false}
 getTarget(items){
   if(this.spot&&['fauna','fauna2','number'].includes(this.focus))return {id:this.focus,name:this.focus==='number'?animals[this.animal].name:'赐福 · 放生',...this.spot,tags:[]}
   if(Object.hasOwn(pages,this.focus)){
     return {id:this.focus,name:titles[this.focus],tags:pages[this.focus],global:true}
   }
   if(this.focus==='ground'&&Math.hypot(this.spot.x,this.spot.y)>1120)return {id:'ground',name:'荒野',...this.spot,tags:['exposed','conductive','altar','observer']}
   if(this.focus==='ground')return {id:'ground',name:'土地',...this.spot,tags:['exposed','conductive','passable','drawable','altar']}
   return items.find(x=>x.id===this.focus)
 }
 options(s,f,items){
   if(f.pending||f.busy)return [...(f.pending?[{key:'ok',label:'确认',verb:'ok',ops:['commit']}]:[]),
    {key:'cancel',label:'撤销',verb:'cancel',ops:['cancel']}]
   if(f.held||this.aim)return [{key:'cancel',label:'撤销',verb:'cancel',ops:['cancel']}]
   const obj=this.getTarget(items)
   if(!obj)return []
   const primal=s.t.knowledge.realm?.primal
   if(primal&&obj.id==='sky')return [
    {key:'favor',label:'赐福',hint:'滋养万物',verb:'page',arg:'favor',ops:['inspect']},
    {key:'oracle',label:'神谕',hint:'传达意愿 · 1 神力',verb:'local',arg:'oracle',ops:['inspect']},
    {key:'storm',label:'灾难',hint:'改变环境',verb:'page',arg:'storm',ops:['inspect']}
   ]
   if(obj.id==='fauna'||obj.id==='fauna2'){
    const second=obj.id==='fauna2'
    const choices=Object.entries(animals).slice(second?5:0,second?10:5).map(([key,v])=>({key:'species-'+key,label:v.name,verb:'species',arg:key,ops:['introduce'],hint:'本地 '+s.t.knowledge.land.sites[key].stock+' 只'}))
    choices.push({key:'moreFauna',label:second?'上一页':'下一页',verb:'page',arg:second?'fauna':'fauna2',ops:['inspect']},{key:'back',label:'返回',verb:'page',arg:'ground',ops:['inspect']})
    return choices
   }
   if(obj.id==='number'){
    const d=animals[this.animal],rate=d.meat>=5||d.prey?2:1
    return [...[1,2,4,8].map(n=>({key:'release-'+n,label:n+' 只',hint:s.t.knowledge.sandbox?'放生':rate*n+' 神力',verb:'introduce',arg:this.animal+'.'+n,ops:['introduce']})),{key:'back',label:'返回',verb:'page',arg:'fauna',ops:['inspect']}]
   }
   // Engine authority tags and invented material tags have separate namespaces.
   let list=actionsFor(obj.id?.startsWith('art-')?['craft','altar']:obj.tags).map(r=>({...r}))
   if(primal){
    list=list.filter(e=>!['ask-auto','ask-camp','ask-event','ask-faith','craft','summon','assemble','think','invent','recorded','collect','supply','water','fuel','forage','gather','camp','faith'].includes(e.key))
    if(obj.id==='favor'||obj.id==='storm')list.push({key:'back',label:'返回',verb:'page',arg:'sky',ops:['inspect']})
    if(obj.id==='ground'&&!list.some(e=>e.key==='world'))list.push({key:'world',label:'世界',verb:'page',arg:'world',ops:['inspect']})
   }
   if(obj.id==='ground'&&s.t.knowledge.land)list.unshift({key:'fauna',label:'赐福',hint:'放生动物',verb:'page',arg:'fauna',ops:['introduce']})
   const derived=programs(s.t,obj)
   if(derived.length)list.unshift(...derived)
   if(!primal&&obj.tags.includes('archive'))list.splice(1,0,{...recipes.find(r=>r.key==='recorded')})
   for(const entry of list){
     if(entry.key==='accept'&&f.hands.offering)entry.hint='神力 +'+f.hands.offering.gain
     if(entry.key==='return'&&f.hands.offering)entry.hint='粮 '+f.hands.offering.food+' · 柴 '+f.hands.offering.wood
     if(entry.key==='pause'&&s.paused)entry.label='继续'
     if(entry.key==='speed')entry.label=s.speed===1?'快进':'常速'
     if(entry.verb==='idea')entry.hint=f.ai.enabled?'已请求 '+f.ai.used+' 次':'未连接模型'
     if(entry.key==='recorded')entry.hint='苇筐 · 本地'
     if(entry.verb==='cast'){
       const q=f.hands.divinity.powers[entry.key]
       entry.hint=s.t.knowledge.sandbox?'自由施展':q?.hint??(entry.key==='rain'?(f.hands.freeRain?'首次免费':'5 神力'):(f.hands.freeBolt?'首次免费':'9 神力'))
     }
   }
   return list
 }
 // Resolve a gesture from current state, including stale or withdrawn targets.
 resolve(s,m,path,recorded){
   const verb=m.verb||'',id=m.id||''
   const direct=(verb,id='',path=undefined)=>({verb,id,path})
   const no=()=>direct('')
   if(!verb)return no()
   const f=s.last
   if(verb==='cancel'){this.clear();return direct('cancel')}
   if(verb==='focus'){
     if(!f||s.held||s.pending||this.aim||s.thinking)return no()
     const obj=entities(s,f).find(x=>x.id===id)
     if(id==='ground'){
       if(path?.length!==1||!path[0].every(Number.isInteger)||Math.hypot(...path[0])>(s.t.knowledge.realm?weather.planetSpan:weather.rain.span))return no()
       this.spot={x:path[0][0],y:path[0][1]}
     }else if(!obj&&id!=='sky'&&id!=='world')return no()
     this.focus=id
     return obj?.tags.includes('person')?direct('select',id):no()
   }
   if(verb==='cast'){
     if(!this.aim)return no()
     const k=this.aim;this.clear();return direct(k,'',path)
   }
   if(verb!=='use'){
     if(['grab','drop','ok','recorded','grace'].includes(verb))this.clear()
     return verb==='recorded'?{verb:'plan',id:'invention',plan:recorded}:direct(verb,id,path)
   }
   if(!f)return no()
   const items=entities(s,f),obj=this.getTarget(items)
   const r=this.options(s,f,items).find(a=>a.key===id)
   if(!r){this.clear();s.message='目标已改变，请重新选择';return no()}
   if(r.verb==='program'){
     this.clear()
     const trial=previewStory(s.t,r.cmd)
     if(trial.ok){s.pending=trial.cmd;s.message=s.t.nameOf(trial.p.i)+' · '+r.label+' · '+r.hint}
     else s.message=trial.msg
     return no()
   }
   if(r.verb==='species'){this.animal=r.arg;this.focus='number';return no()}
   if(r.verb==='introduce'){this.clear();return direct('introduce',r.arg,location(obj))}
   if(r.verb==='page'){this.focus=r.arg;return no()}
   this.clear()
   if(r.verb==='local'){this.local=r.arg;return no()}
   if(r.verb==='aim'||(r.verb==='cast'&&obj.global)){this.aim=r.arg||r.key;return no()}
   if(r.verb==='cast')return direct(r.key,'',location(obj))
   if(r.verb==='grab'){
     if(!canLift(s.t,obj.id))return no()
     this.carry=true
     return direct('grab',obj.id)
   }
   if(r.verb==='assign'){
     // Try available workers in skill order. The engine checks reserves and path requirements.
     const skill=r.arg==='fuel'?1:0
     for(const p of [...s.t.people].sort((a,b)=>b.skills[skill]-a.skills[skill])){
       const task=directedTask(s.t,npcId(p),r.arg)
       if(task.ok&&previewStory(s.t,task.cmd).ok){
         s.selected=npcId(p)
         s.pending=task.cmd;s.message=s.t.nameOf(p.i)+' · '+task.cmd.plan.name
         return no()
       }
     }
     s.message='暂时没有符合条件的族人';return no()
   }
   if(r.verb==='recorded')return {verb:'plan',id:'invention',plan:recorded}
   return direct(r.verb,r.arg)
 }
 describe(s,f){
   const targets=entities(s,f)
   if(this.focus&&!this.getTarget(targets))this.clear()
   const obj=this.getTarget(targets)
   const menu=this.options(s,f,targets).map(({cmd,...item})=>item)
   const local=this.local||''
   this.local=''
   return {targets,menu,local,focus:this.focus,aim:this.aim,carry:this.carry&&!!f.held,
    title:f.pending?'确认':f.busy?'商议':f.held?'放下':this.aim?'瞄准':obj?.name||'神迹',
    at:obj&&!obj.global?{x:obj.x,y:obj.y}:null}
 }
}
