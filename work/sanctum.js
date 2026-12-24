import {ELEMENTS, ELEMENT_LABELS, applyElement} from './elements.js'
import {ARTS, RESOURCES, ERAS, eraLevel, materialEra, newStore, recipe, bill, checkCraft, orderItem, refundItem, stepSmith, states, readQty, elementForArt, elementForPower} from './worldItems.js'

export const VOWS=['auto','grain','wood','craft'],VOW_NAMES=['随民心','金谷穗','长明木','彩陶轮']
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k)
const artKey=k=>typeof k==='string'?(own(ARTS,k)?k:elementForArt(k)):null
const powerKey=k=>typeof k==='string'?(own(ARTS,k)?k:elementForPower(k)):null
export function normalizeRite(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||![null,Object.prototype].includes(Object.getPrototypeOf(c)))return null
 const {op,key,id,name,material,element}=c
 const only=(...ks)=>Object.keys(c).length===ks.length&&ks.every(k=>own(c,k))
 switch(op){
 case 'vow':return only('op','key')&&VOWS.includes(key)?{op,key}:null
 case 'craft':{const e=artKey(key);return only('op','key')&&e?{op,key:e}:null}
 case 'invoke':case 'attune':{const e=powerKey(key);return only('op','key')&&e?{op,key:e}:null}
 case 'design':return only('op','name','material','element')&&typeof name==='string'&&/^[一-鿿A-Za-z0-9]{1,12}$/u.test(name)&&
  ['stone','bronze','wood','cloth'].includes(material)&&ELEMENTS.includes(element)?{op,name,material,element}:null
 case 'cancel':case 'use':case 'sacrifice':return only('op','id')&&Number.isInteger(id)&&id>=1&&id<=1e6?{op,id}:null
 default:return null
 }
}
// 研究记录与存档永不写入名为 key 的字段。内部指令只在校验通过后才转换。
export function packRite(c){const x=normalizeRite(c);return x?.key?{op:x.op,choice:x.key}:x}
export function unpackRite(d){
 if(!d||typeof d!=='object'||own(d,'key'))return null
 if(own(d,'choice')){
  if(!own(d,'op')||Object.keys(d).length!==2)return null
  return normalizeRite({op:d.op,key:d.choice})
 }
 return normalizeRite(d)
}
export function newSanctum(){
 return {...newStore(),issued:0,vow:'auto',levels:states(),until:states(),strength:states(),ready:states(),
  calls:states(),serial:0,pulse:null,history:[],earned:0,spent:0,over:0,attuned:0}
}
export function pulse(t,kind,element){
 const s=t.sanctum
 s.pulse={kind,element,serial:++s.serial,at:t.time}
}
export function logRite(t,kind,details){
 const h=t.sanctum.history
 h.push({day:t.day,time:t.time,kind,...details})
 if(h.length>96)h.shift()
}
export function earnPower(t,n,source=''){
 if(t.knowledge?.realm?.devotion&&source!=='offering')return 0
 const before=t.power;t.power=Math.min(t.cap,t.power+n)
 if(t.sanctum){
  t.sanctum.earned+=t.power-before
  if(t.power>=t.cap)t.sanctum.over+=Math.max(0,n-(t.power-before))
 }
 return t.power-before
}
export function mastery(t){const l=t.sanctum.levels;return l.fire+l.earth+l.wind+l.wood+l.water}
export function remaining(t,k){return Math.max(0,t.sanctum.until[k]-t.time)}
export function boost(t,k){
 const s=t.sanctum
 return s&&s.until[k]>t.time?s.strength[k]:0
}
export function giftChoice(t,scores){
 if(!t?.society){
  const i=VOWS.indexOf(t.sanctum.vow)-1
  return i>=0?i:scores.indexOf(Math.max(...scores))
 }
 const maxKind=eraLevel(t)>=2?2:1
 const i=VOWS.indexOf(t.sanctum.vow)-1
 if(i>=0&&i<=maxKind)return i
 let best=0
 for(let k=1;k<=maxKind;k++)if(scores[k]>scores[best])best=k
 return best
}
export function workOnItem(t,dt,effort){
 const it=stepSmith(t,dt,effort)
 if(!it)return
 pulse(t,'craft',it.element);logRite(t,'crafted',{item:{...it}})
 const msg='工匠制成「'+it.name+'」 · 可献祭或赐用'
 t.log(msg);t.emit(msg,5)
}
// 赐用消耗器物。献祭永久解锁一门权能，施放时单独扣神力并冷却。
// 材料强度决定一次性效果。权能以献器与灵核升阶，统一封顶为三阶。
export function powerEffect(e,level,item=null){
 const q=item?item.intensity:level
 const pct=(v,d)=>({value:v/100,duration:d})
 const scale=(base,step)=>Math.round(item?base*q:base+(q-1)*step)
 if(e==='water'){const n=scale(24,14);return {value:n,desc:'补粮 '+n+'，浇熄建筑火情'}}
 if(e==='wood'){const n=scale(25,15);return {value:n,desc:'林木恢复 '+n+'%，解除限伐需超过 60%'}}
 if(e==='earth'){
  const n=scale(42,12),d=item?10:14+level*2
  return {...pct(n,d),repair:scale(14,6),desc:'修复 '+scale(14,6)+'，受袭损失减 '+n+'% · '+d+' 秒'}
 }
 const fire=e==='fire',n=scale(fire?45:35,15),d=item?8:10+level*2
 return {...pct(n,d),desc:(fire?'营建与制器':'行走与搬运')+'提速 '+n+'% · '+d+' 秒'}
}
function blocked(t,e){
 if(remaining(t,e)>1e-6)return '生效中 '+Math.ceil(remaining(t,e))+' 秒'
 if(e==='wood'&&t.forest>=99.999)return '森林已满'
 if(e==='water'&&t.food>=9999&&!t.projects.some(p=>p.elementState?.burning))return '粮仓已满'
 return ''
}
function apply(t,e,fx){
 const s=t.sanctum
 if(e==='wood'){
  t.forest=Math.min(100,t.forest+fx.value)
  if(t.forest>60&&t.protect){t.protect=false;t.redistribute()}
 }else if(e==='water'){
  t.food=Math.min(9999,t.food+fx.value)
  for(const p of t.projects)if(p.elementState)applyElement(p,'water',1)
 }else{
  if(e==='earth')t.war.integrity=Math.min(100,t.war.integrity+fx.repair)
  s.until[e]=t.time+fx.duration;s.strength[e]=fx.value
 }
}
export function inspectRite(t,raw){
 const c=normalizeRite(raw),s=t.sanctum
 if(!c||!s)return {ok:false,msg:'祭坛指令无效'}
 const {op,key,id}=c
 const done=(reason,title,desc,ext={})=>({ok:!reason,msg:reason||title,title,desc,cmd:c,...ext})
 if(t.wild)return done('打制石片、围火结族后开放','尚未祭火','游群正为生存忙碌')
 if(op==='vow'){
  if(key==='craft'&&t?.society&&eraLevel(t)<2)return done('需进入「'+ERAS[2]+'」解锁'+VOW_NAMES[3],'下一份 · '+VOW_NAMES[VOWS.indexOf(key)],'已送达的献礼不会改变')
  return done(s.vow===key?'已选择':'','下一份 · '+VOW_NAMES[VOWS.indexOf(key)],'已送达的献礼不会改变')
 }
 if(op==='craft'||op==='design'){
  const r=recipe(c)
  return done(checkCraft(t,r),'制作「'+r.name+'」',bill(r.cost)+' · '+r.seconds+' 秒工时',{r,e:r.element})
 }
 if(op==='cancel'){
  const job=s.queue.find(q=>q.id===id)
  return !job?{ok:false,msg:'订单已结束'}:done('','取消「'+job.name+'」','返还 '+bill(job.cost),{job,e:job.element})
 }
 const item=s.items.find(i=>i.id===id)
 if((op==='use'||op==='sacrifice')&&!item)return {ok:false,msg:'器物已不在库中'}
 const e=key||item.element,a=ARTS[e],level=s.levels[e]
 if(op==='invoke'||op==='use'){
  const cast=op==='invoke',fx=powerEffect(e,Math.max(1,level),cast?null:item)
  const cd=s.ready[e]-t.time
  const why=cast&&!level?'未解锁':blocked(t,e)||(cast&&cd>1e-6?'冷却 '+Math.ceil(cd)+' 秒':cast&&t.power<a.price?'神力不足':'')
  return done(why,cast?'施放「'+a.power+'」 · '+a.price+' 神力':'赐用「'+item.name+'」',fx.desc,{e,fx,item})
 }
 const core=op==='attune'
 const why=level>=3?'已满阶':core&&!level?'先献器解锁':core&&s.bag.core<1?'缺灵核':''
 const delta=core&&t.knowledge?.realm?.devotion?0:Math.min(5,Math.max(0,t.cap+2-t.power))
 return done(why,core?'消耗一枚灵核':'献祭「'+item.name+'」',
  level>=3?'已达三阶':(level?'提升':'解锁')+a.power+' '+(level+1)+' 阶 · 上限 +2 · 神力 +'+Number(delta.toFixed(1)),{e,item})
}
export function enactRite(t,raw){
 const v=inspectRite(t,raw)
 if(!v.ok)return v
 const s=t.sanctum,{cmd:c,item,e,fx}=v,{op}=c
 let msg=v.title,detail={}
 if(op==='vow')s.vow=c.key
 else if(op==='craft'||op==='design'){
  const job=orderItem(t,v.r)
  detail={id:job.id,cost:job.cost}
  msg='工坊接单 · '+job.name+' #'+job.id
 }else if(op==='cancel'){
  refundItem(t,v.job);detail={cost:v.job.cost};msg+='，已返料'
 }else{
  if(item){
   s.items.splice(s.items.indexOf(item),1)
   detail={item:{...item}}
  }
  if(op==='sacrifice'||op==='attune'){
   if(op==='attune'){s.bag.core--;s.flow.spent.core++;s.attuned++}
   else s.sacrificed++
   s.levels[e]++;t.cap+=2
   detail.gained=earnPower(t,5,op==='sacrifice'?'offering':'attune');detail.level=s.levels[e]
   pulse(t,'sacrifice',e)
  }else{
   if(op==='invoke'){
    const a=ARTS[e];t.power-=a.price;s.spent+=a.price;s.ready[e]=t.time+a.delay;s.calls[e]++
   }else s.used++
   apply(t,e,fx);pulse(t,op,e)
   detail.effect=fx
  }
  msg+=' · '+v.desc
 }
 logRite(t,op,{...packRite(c),...detail})
 const admin=['cancel','craft','vow','design'].includes(op)
 t.log(msg);t.emit(msg,admin?7:op==='sacrifice'||op==='attune'?10:3,{x:-.12,y:.19,silent:admin})
 return {ok:true,msg,cmd:c,element:e}
}
export function summary(t){
 const s=t.sanctum
 return {vow:s.vow,items:s.items.length,orders:s.queue.length,crafted:s.crafted,sacrificed:s.sacrificed,used:s.used,
  attuned:s.attuned,levels:{...s.levels},calls:{...s.calls},bag:Object.fromEntries(Object.entries(s.bag).map(([k,v])=>[k,Math.floor(v)])),
  remaining:Object.fromEntries(ELEMENTS.map(k=>[k,Math.ceil(remaining(t,k))])),
  cooldown:Object.fromEntries(ELEMENTS.map(k=>[k,Math.max(0,Math.ceil(s.ready[k]-t.time))]))}
}
export function commandSummary(t){
 const s=t.sanctum
 const names=list=>list.map(i=>i.id+'号'+i.name+'('+ELEMENT_LABELS[i.element]+')').join('、')||'空'
 return ['库存 '+names(s.items),'订单 '+names(s.queue),'权能 '+ELEMENTS.map(k=>ARTS[k].power+s.levels[k]+'阶').join(' '),
  '献礼 '+VOW_NAMES[VOWS.indexOf(s.vow)],...Object.keys(s.bag).map(k=>t?.society&&materialEra(k)>eraLevel(t)?RESOURCES[k][0]+'未解锁('+ERAS[materialEra(k)]+')':RESOURCES[k][0]+Math.floor(readQty(t,k)))].join('；').slice(0,480)
}
