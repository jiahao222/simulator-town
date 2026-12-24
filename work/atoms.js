import {material,contact,attachMatter,validReactions,matterSchema} from './matter.js'
import {observeMaterial,canRepeat} from './experience.js'
import {makeQuality,wear} from './checks.js'
// Declarative material programs. A new item is data, never executable JS.
// Only this adapter knows how stored quantities map to the existing simulation.
import {npcId,availableForNpc} from './npcIntent.js'
import {safeDelivery,springApproach,safeSpawn} from './navigation.js'

export const algebra={
 version:1,matter:matterSchema,
 operations:{contact:['object id','spring|hearth|air'],derive:['blueprint'],apply:['id','ability'],remake:['id']},
 primitives:{move:['to'],take:['source','tag','count','unit'],equip:['id'],skill:['skill','min','seconds'],make:['blueprint'],deliver:['to','count','unit']},
 blueprint:{name:'label',tags:'label[]',values:'[quality,amount,unit][]',inputs:'[tag,count,unit,optional [quality,min,unit]][]',
 skill:'[skill index,min,seconds]',profile:'[base,body,mouth,height] cm',uses:'[label,sourceTag,sinkTag,count,unit,skill,autoBelow][]'},
 limits:{inputs:6,properties:10,tags:12,uses:4}
}
const label=s=>typeof s==='string'&&/^[\u3400-\u9fffA-Za-z0-9·-]{1,18}$/.test(s)
const name=s=>label(s)&&s.length>=2
const tuple=(a,n)=>Array.isArray(a)&&a.length===n
const bounded=(x,l,h)=>Number.isFinite(x)&&x>=l&&x<=h
const int=(n,l,h)=>Number.isSafeInteger(n)&&bounded(n,l,h)
const unit=x=>label(x)&&x.length<=6
const value=a=>tuple(a,3)&&label(a[0])&&bounded(a[1],0,100000)&&unit(a[2])
const list=(a,l,h,valid)=>Array.isArray(a)&&int(a.length,l,h)&&a.every(valid)
const unique=a=>new Set(a).size===a.length
const fail=msg=>({ok:false,msg})
const grade=(a,tag,u)=>a.values.find(v=>v[0]===tag&&v[2]===u)?.[1]
export const programOp=op=>op==='contact'||op==='derive'||op==='apply'||op==='remake'
export function normalizeProgram(a){
 if(!Array.isArray(a))return null
 const [op,b,key]=a
 if(op==='contact')return tuple(a,3)&&typeof b==='string'&&/^art-[1-9][0-9]{0,8}$/.test(b)&&['spring','hearth','air'].includes(key)?[op,b,key]:null
 if(op==='apply'||op==='remake'){
  if(typeof b!=='string'||!/^(art|tool)-[1-9][0-9]{0,8}$/.test(b))return null
  return op==='apply'?tuple(a,3)&&name(key)?[op,b,key]:null:tuple(a,2)?[op,b]:null
 }
 if(op!=='derive'||!tuple(a,2)||!b||typeof b!=='object'||Array.isArray(b)||
   Object.keys(b).length!==(Object.hasOwn(b,'reactions')?8:7)||Object.hasOwn(b,'reactions')&&!validReactions(b.reactions)||!Object.keys(algebra.blueprint).every(k=>Object.hasOwn(b,k)))return null
 const {tags,values,inputs,skill,profile,uses}=b
 if(!name(b.name)||!list(tags,1,12,label)||!unique(tags)||!list(values,1,10,value)||!unique(values.map(v=>v[0])))return null
 // Derived quantities arise only from a real material contact.
 if([b.name,...tags,...values.map(x=>x[0])].some(x=>x.startsWith('状态·')||['潮湿','蒸腾','发热','湿度','热度','水汽'].includes(x)))return null
 if(!list(inputs,1,6,v=>(tuple(v,3)||tuple(v,4)&&value(v[3]))&&label(v[0])&&int(v[1],1,12)&&unit(v[2])))return null
 if(!tuple(skill,3)||!int(skill[0],0,3)||!int(skill[1],0,100)||!bounded(skill[2],.5,18))return null
 if(!list(profile,4,4,x=>int(x,1,180)))return null
 if(!list(uses,0,4,v=>tuple(v,7)&&name(v[0])&&label(v[1])&&label(v[2])&&v[1]!==v[2]&&
    int(v[3],1,12)&&unit(v[4])&&int(v[5],0,3)&&int(v[6],0,200)&&v[3]<=(grade(b,'容量',v[4])??0))||
    !unique(uses.map(u=>u[0])))return null
 return [op,JSON.parse(JSON.stringify({name:b.name,tags,values,inputs,skill,profile,uses,...(b.reactions?{reactions:b.reactions}:{})}))]
}
const base={
 reed:['芦苇',['芦苇','纤维','植物'],[['韧性',5,'级']]],
 wood:['枝材',['木材','枝材','可燃'],[['硬度',6,'级']]],
 hide:['鹿皮',['鹿皮','皮革','柔软'],[['韧性',8,'级']]],
 herbs:['药草',['药草','植物'],[['含水',54,'百分比']]],
 berries:['野莓',['野莓','食物','果实'],[['含水',82,'百分比']]]
}
const works=[-.156,.355]
function lot(id,name,tags,amount,unit,values,at,extra={}){
 return {id,name,tags:[...new Set([name,...tags])],amount,unit,values,at,...extra}
}
export function inventory(t){
 const k=t.knowledge
 if(!k)return []
 const out=[]
 for(const site of [...t.field.nodes,t.field.stores.reed,t.field.stores.hide]){
  const def=site&&base[site.id]
  if(def)out.push(lot(site.id,def[0],def[1],site.stock,'份',def[2],[site.x,site.y],{resource:site.id,source:true}))
 }
 const w=t.field.stores.water
 out.push(lot('spring','石泉',['水','液体','水源'],t.field.water,'升',[['容量',100,'升']],[w.x,w.y],{resource:'water',source:true}))
 const camp=[-.147,.42]
 for(const [id,title,tags,count,u,capacity,resource] of [
  ['cistern','储水',['饮水','营地储水'],k.water,'升',100,'water'],
  ['fuelStore','柴堆',['营地木材','燃料'],t.wood,'份',9999,'wood'],
  ['pantry','口粮',['食物储备'],t.food,'份',9999,'berries'],
  ['herbStore','草药架',['草药储备'],t.sanctum.bag.herb,'份',999,'herbs']])
  out.push(lot(id,title,tags,count,u,[['容量',capacity,u]],camp,{resource,sink:true}))
 for(const rec of k.records){
  const uses=[]
  for(const [key,from,to,u] of [['water','水源','储水','升'],['wood','枝材','柴堆','份'],['berries','野莓','口粮','份'],['herbs','药草','草药架','份']]){
   if(rec.targets.includes(key))uses.push(['转运'+from,from,to,Math.min(12,rec.capacity),u,0,0])
  }
  out.push(lot('tool-'+rec.id,rec.design.name,['器具',...rec.tags],1,'件',[['容量',rec.capacity,'升'],['容量',rec.capacity,'份']],works,{uses,legacy:rec.id}))
 }
 for(const a of k.artifacts||[]){
  const b=a.blueprint
  out.push(lot(a.id,b.name,['制品',...b.tags],a.busy?0:a.count,'件',a.durability==null?b.values:[...b.values.filter(x=>x[0]!=='耐久'),['耐久',a.durability,'点']],a.at,{source:a.count>0&&!a.busy,uses:b.uses,blueprint:b,material:a.material}))
 }
 return k.matter?out.map(x=>attachMatter(t,x)):out
}
export function itemHints(t){
 const all=inventory(t)
 const parts=all.filter(e=>e.amount>0||e.sink)
 return parts.map(e=>[e.id,e.tags,Math.floor(e.amount),e.unit,e.values,...(e.uses?[e.uses.map(a=>a[0])]:[])])
}
const match=(e,[tag,n,u,test])=>e.tags.includes(tag)&&e.unit===u&&(!test||(grade(e,test[0],test[2])??-1)>=test[1])
const held=(t,id)=>t.errands?.active.some(q=>q.device===id||q.toolId&&id==='tool-'+q.toolId)||t.field.task?.toolId&&id==='tool-'+t.field.task.toolId
export function matchesPickup(t,s){
 const lot=inventory(t).find(x=>x.id===s.site)
 return !!lot&&match(lot,[s.tag,s.count,s.unit,s.requirement])
}
export function compileProgram(t,c){
 const [op,b,key]=c.plan.steps[0],all=inventory(t),ledger=t.errands?.active||[]
 if(ledger.length>=3)return fail('暂无空闲工位')
 const part=all.find(x=>x.id===b)
 const design=op==='derive'?b:op==='remake'?part?.blueprint:null
 const treatment=op==='contact'?key:null
 if(treatment&&(!part?.blueprint||treatment==='hearth'&&t.knowledge.hands?.fire===0))return fail('需要在场的制品和可用的环境')
 const use=treatment?['接触'+({spring:'泉水',hearth:'火塘',air:'空气'})[key],'水源','',1,'升',2]:op==='apply'?part?.uses?.find(x=>x[0]===key):null
 if(!design&&!use)return fail('没有对应的图纸或能力')
 const stock=new Map(all.map(x=>[x.id,x.amount]))
 for(const q of ledger)for(let i=q.index;i<q.steps.length;i++){
  const s=q.steps[i]
  if(s.op==='take')stock.set(s.site,(stock.get(s.site)??0)-s.count)
 }
 const inputs=treatment&&treatment!=='spring'?[]:design?design.inputs:[[use[1],use[3],use[4]]],sources=[]
 for(const row of inputs){
  const available=all.find(e=>e.source&&match(e,row)&&stock.get(e.id)>=row[1]&&!held(t,e.id))
  if(!available){
   const have=Math.max(0,...all.filter(e=>e.source&&match(e,row)&&!held(t,e.id)).map(e=>Math.floor(stock.get(e.id))))
   return {...fail('缺少符合条件的'+row[0]+' × '+row[1]+row[2]),gap:[row[0],row[1],row[2],have]}
  }
  stock.set(available.id,stock.get(available.id)-row[1])
  sources.push(available)
 }
 let sink
 if(use&&(!part.amount||held(t,part.id)||stock.get(part.id)<1))return fail('器具已用完或正在使用')
 if(use&&!treatment){
  sink=all.find(e=>e.sink&&e.tags.includes(use[2])&&e.resource===sources[0].resource&&e.unit===use[4])
  const incoming=ledger.reduce((n,q)=>n+(q.sink===sink?.id&&q.sink?q.payload:0),0)
  if(!sink||sink.amount+incoming+use[3]>grade(sink,'容量',sink.unit))return fail('没有容量足够且相容的接收处')
 }
 const [skill,min,seconds]=design?design.skill:[use[5],0,.55+use[3]*.26]
 const spot=sources[0]?.at||part.at
 let p=null,best=Infinity
 for(const a of t.people){
  if(c.actor&&npcId(a)!==c.actor||!availableForNpc(a,t.time)||a.carry||a.i===t.sanctum.smith||a.clan!==t.society.player||a.skills[skill]<min)continue
  if(op==='remake'&&!canRepeat(t,a,design))continue
  const cost=Math.hypot(a.x-spot[0],a.y-spot[1])/.16+seconds/(.6+a.skills[skill]*.01)
  if(cost<best){p=a;best=cost}
 }
 if(!p)return fail(op==='remake'?'需要记得做法的空闲工匠':'缺少符合技能要求的空闲族人')
 const steps=[]
 const move=(id,label,at)=>steps.push({op:'move',to:id,label:'前往'+label,at})
 if(use){
  move(part.id,part.name,part.at)
  steps.push({op:'equip',id:part.id,label:'拿起'+part.name})
 }
 for(let i=0;i<inputs.length;i++){
  const src=sources[i],[tag,count,unit]=inputs[i]
  const at=src.id==='spring'||src.id==='herbs'?springApproach(p):src.at
  move(src.id,src.name,at)
  if(use)steps.push({op:'skill',skill,min,seconds,label:use[0]})
  steps.push({op:'take',site:src.id,tag,count,unit,...(inputs[i][3]?{requirement:inputs[i][3]}:{}),label:'取'+src.name+count+unit})
 }
 if(treatment&&treatment!=='spring'){
  if(treatment==='hearth')move('hearth','火塘',safeSpawn(-.144,.421,p.i))
  steps.push({op:'skill',skill,min,seconds,label:use[0]})
 }
 if(design){
  move('work','工位',safeSpawn(...t.jobSites[2],p.i))
  const volume=design.profile[3]*Math.max(...design.profile.slice(0,3))**2
  const work=Math.min(18,Math.max(seconds,.6+inputs.length*.48+Math.cbrt(volume)*.038))
  steps.push({op:'skill',skill,min,seconds:work,label:'加工'+design.name},{op:'make',blueprint:design,label:'组装'+design.name})
 }
 move(sink?.id||'camp',sink?.name||'营地',safeDelivery(p,.115))
 steps.push({op:'deliver',to:sink?.id||'camp',count:use?use[3]:1,unit:use?use[4]:'件',label:'交付'+(design?.name||use[0])})
 return {ok:true,cmd:c,p,design,use,part,sink,treatment,skill,steps,execution:steps.map(s=>({...s,actor:npcId(p),part:0}))}
}
export function changeStock(t,id,delta,refund=false){
 const k=t.knowledge
 const a=k.artifacts?.find(x=>x.id===id)
 if(a){if(a.count+delta<0)return false;a.count+=delta;return true}
 const site=t.field.nodes.find(n=>n.id===id)||t.field.stores[id]
 const [obj,key,max]=id==='spring'?[t.field,'water',100]:id==='cistern'?[k,'water',100]:
   id==='fuelStore'?[t,'wood',9999]:id==='pantry'?[t,'food',9999]:id==='herbStore'?[t.sanctum.bag,'herb',999]:[site,'stock',site?.max]
 if(!obj||!Number.isFinite(obj[key])||obj[key]+delta<0||!refund&&obj[key]+delta>max)return false
 if(refund&&obj[key]+delta>max){
  const back=t.knowledge.returnedLots??={}
  back[id]=(back[id]||0)+obj[key]+delta-max
  obj[key]=max
  return true
 }
 obj[key]+=delta
 return true
}
export function finishProgram(t,p,q){
 const k=t.knowledge
 if(q.treatment){
  const lot=inventory(t).find(x=>x.id===q.device&&x.amount>0)
  if(!lot||q.treatment==='hearth'&&k.hands?.fire===0||q.treatment==='spring'&&!q.pack.spring)return false
  const [channel,amount]=q.treatment==='spring'?['水量',60]:q.treatment==='hearth'?['热度',50]:['风力',k.hands?.gale?.end>t.time?60:22]
  const changed=contact(t,lot,channel,amount)
  if(!changed)return false
  const after=attachMatter(t,lot)
  const reading=after.values.find(v=>v[0].startsWith('状态·')&&v[1]>0)||after.values.find(v=>v[0]==='湿度'||v[0]==='热度')
  if(reading)observeMaterial(t,p,after,reading)
 }else if(q.sink){
  if(!changeStock(t,q.sink,q.payload))return false
  if(q.sink==='cistern')k.drawn+=q.payload
  const device=k.artifacts?.find(x=>x.id===q.device)
  if(device){device.times++;wear(device,1)}
 }else{
  const quality=k.realm?makeQuality(t,p,q):{}
  if(!quality){q.failedTest=true;return false}
  const list=k.artifacts??=[]
  const at=safeSpawn(-.135+.061*Math.sin(list.length*2.4),.423+.072*Math.cos(list.length*2.4),p.i)
  // A bath or liquid ingredient does not supply the structure of its container.
  const inputs=inventory(t).filter(x=>q.pack[x.id]&&!x.tags.includes('液体'))
  const source=inputs.sort((a,b)=>a.unit===b.unit?q.pack[b.id]-q.pack[a.id]:0)[0]
  list.push({...quality,material:material(source||q.design),id:'art-'+(list.length+1),at,day:t.day,actor:q.actor,blueprint:q.design,materials:{...q.pack},count:1,times:0})
 }
 const history=k.programLog??=[]
 history.push({actor:q.actor,day:t.day,source:q.source,name:q.story.plan.name,device:q.device||'',inputs:{...q.pack},output:q.treatment?q.device:q.sink||k.artifacts.at(-1).id,count:q.payload||1})
 if(history.length>100)history.shift()
 return true
}
// A capability declares its own unmet-demand threshold. No per-item dispatch table.
export function needForProgram(t){
 if(!t.knowledge?.artifacts?.length||t.time<(t.knowledge.checkSupply||0))return null
 t.knowledge.checkSupply=t.time+2
 const all=inventory(t)
 for(const e of all){
  if(!e.blueprint||!e.amount||held(t,e.id))continue
  for(const use of e.uses){
   if(!use[6]||!all.some(v=>v.sink&&v.tags.includes(use[2])&&v.amount<use[6]))continue
   const command={goal:'story',source:'settlement',topic:'camp',plan:{name:'调配物资',why:'营地储量偏低',steps:[['apply',e.id,use[0]]]}}
   if(compileProgram(t,command).ok)return command
  }
 }
 return null
}
