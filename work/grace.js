import {npcId} from './npcIntent.js'
import {signal} from './customs.js'
import {campPoint,witness} from './handWorld.js'

// Keep only stable references across a recording, a preview, or a replay.
const sites={water:'石泉',wood:'倒木滩',berries:'野莓坡',reed:'浅滩苇丛'}
const location=(t,id)=>t.field?.stores[id]||t.field?.nodes.find(n=>n.id===id)
export const gracePrice=t=>(t.knowledge?.realm?.devotion||t.knowledge?.grace)&&!t.knowledge?.sandbox?3:0
export const graceHint=t=>gracePrice(t)?'3 神力':'首次免费'
export function normalizeGrace(c){
 if(c.source!=='player'||Object.keys(c).length!==4||typeof c.target!=='string'||!([0,3].includes(c.price)))return null
 if(!Object.hasOwn(sites,c.target)&&!/^[ACP][0-9]{1,10}$/.test(c.target))return null
 return {goal:'grace',source:'player',target:c.target,price:c.price}
}
export function graceTarget(t,hit){
 if(!t.knowledge||!hit)return null
 if(Number.isInteger(hit.id)&&t.people[hit.id])return npcId(t.people[hit.id])
 const [x,y]=hit.site||[]
 let best=.082,where=null
 for(const id of Object.keys(sites)){
  const n=location(t,id)
  if(!n)continue
  const d=Math.hypot((n.x-x)*Math.cos(y),n.y-y)
  if(d<best){best=d;where=id}
 }
 return where
}
const spells=['甘霖','巧工','召民','雷霆']
export function parseInvocation(text,t,selected,aim){
 const line=String(text).trim().replace(/[，,。！!\s]/g,'').replace(/^(?:请帮我|帮我|请)/,'').replace(/吧$/,'')
 const spell=line.match(/^(?:(?:施放|施展|释放|发动|降下|降下神迹|神迹|使用)(?:神迹)?)?(甘霖|巧工|召民|雷霆)$/)
 if(spell)return {cast:spells.indexOf(spell[1])}
 if(!t.knowledge)return null
 const m=line.match(/^(?:(?:施展|施放|降下|给予)?(?:赐福|祝福)(?:给)?(.*)|(?:给|为|向|对)(.+?)(?:施展|降下|送上)?(?:赐福|祝福))$/)
 if(!m)return null
 const noun=m[1]??m[2]
 if(['这里','此处','这儿','那儿'].includes(noun))return {target:aim}
 if(['这个人','这位族人','他','她','它','那个人'].includes(noun)){
  if(aim)return {target:Object.hasOwn(sites,aim)?null:aim}
  const p=selected?.size===1?t.people[[...selected][0]]:null
  return {target:p?npcId(p):null}
 }
 if(['','选中者','选中的人','选中的族人','选中族人'].includes(noun)){
  const p=selected?.size===1?t.people[[...selected][0]]:null
  return {target:p?npcId(p):null}
 }
 const id=Object.keys(sites).find(k=>sites[k]===noun||k==='reed'&&noun==='苇丛')
 if(id)return {target:id}
 const people=t.people.filter(p=>t.nameOf(p.i).split(' · ')[0]===noun)
 return {target:people.length===1?npcId(people[0]):null}
}
export function inspectGrace(t,target,price=gracePrice(t)){
 const fail=msg=>({ok:false,msg})
 if(!t.knowledge||!target)return fail('请指向一位族人、石泉、野莓坡、倒木滩或苇丛')
 const node=Object.hasOwn(sites,target)?location(t,target):null
 const p=node?null:t.people.find(p=>npcId(p)===target)
 if(!p&&!node)return fail('目标已离开或无法确定')
 const name=p?t.nameOf(p.i):sites[target]
 const at=p||node
 const info={name,x:at.x,y:at.y,price}
 const stop=msg=>({...info,ok:false,msg:name+' · '+msg})
 if(price!==gracePrice(t))return stop('神力消耗已变，请重新选择')
 if(price&&(t.wild||t.power<price))return stop(t.wild?'结族后才能继续赐福':'还需 '+Math.ceil(price-t.power)+' 神力')
 if(!t.knowledge.sandbox&&p?.graceUntil>t.time)return stop('赐福尚在生效')
 const spring=target==='water'
 const amount=p?0:spring?Math.min(25,100-t.field.water):Math.min(3,node.max-node.stock)
 if(!p&&amount<=0)return stop('储量已满')
 const effect=p?'劳作加快 50% · 两天':spring?'泉水 +'+amount+'%':node.goods+' +'+amount
 return {...info,ok:true,p,node,amount,effect,cmd:{goal:'grace',source:'player',target,price},
  msg:name+' · '+effect+(t.knowledge.sandbox?'':' · '+(price?price+' 神力':'首次免费'))}
}
export function bestow(t,c){
 const r=inspectGrace(t,c.target,c.price)
 if(!r.ok)return r
 const {p,amount,x,y,price}=r
 t.power-=price;t.sanctum.spent+=price
 if(p){p.graceUntil=t.time+12;witness(t,'grace',[campPoint(p)],[c.target])}
 else if(c.target==='water')t.field.water+=amount
 else r.node.stock+=amount
 const k=t.knowledge
 k.grace={count:(k.grace?.count||0)+1,day:t.day,at:t.time,x,y,target:c.target,price,amount,name:r.name}
 signal(t,'bless',p?{actor:c.target}:{site:c.target})
 const msg='赐福 · '+r.msg
 t.log(msg);t.emit(msg,7,{x,y})
 return {ok:true,msg,cmd:r.cmd}
}
