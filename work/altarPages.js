import {ARTS, RESOURCES, readQty, materialName, smithName, bill} from './worldItems.js'
import {inspectRite, VOW_NAMES, VOWS, remaining, powerEffect} from './sanctum.js'
import {ELEMENTS,ELEMENT_LABELS} from './elements.js'

const bonuses=['甘霖延长 2 秒','巧工延长 2 秒','召民多 2 人']
const pct=(x)=>Math.min(100,Math.floor(100*x))+'%'
export function altarPages(t){
 const s=t.sanctum,g=t.pending
 function row(c,title,desc,button,meta='',symbol=''){
  const v=inspectRite(t,c),key=v.e
  return {title,desc:desc||v.desc||'',button,meta,reason:v.ok?'':v.msg,cmd:c,
   element:ELEMENT_LABELS[key]||'',tone:key||'',symbol:symbol||key||'bowl'}
 }
 const giftRows=[]
 if(g){
  const gain=Number(Math.min(t.cap+g.inc-t.power,g.gain).toFixed(1))
  for(const yes of [true,false])giftRows.push({
   title:yes?VOW_NAMES[1+g.kind]+' · 神格 +1':'分还各家',
   desc:yes?'神力 +'+gain+' · 上限 +'+g.inc+' · '+bonuses[g.kind]:'返还 '+g.food+' 粮、'+g.wood+' 木，最多迁入 4 人',
   cmd:{op:'gift',accept:yes,seq:s.issued},button:yes?'接纳':'返还',reason:'',symbol:yes?'bowl':'people',tone:yes?'gold':'wind'
  })
 }
 VOWS.forEach((key,i)=>giftRows.push(row({op:'vow',key},VOW_NAMES[i],
  i?bonuses[i-1]+' · 已接纳 '+t.relic[i-1]+' 份':'依物产与传统选择，避开刚返还的祭品','指定',i?'下次筹备':'自动', ['star','grain','wood','tool'][i])))
 const craftRows=ELEMENTS.map(key=>{
  const a=ARTS[key],r=row({op:'craft',key},a.name,'','制作',materialName(a.material)+' · '+a.power)
  return r
 })
 const jobs=s.queue.map((job,i)=>row({op:'cancel',id:job.id},job.name+' #'+job.id,
  (i?'排队中':smithName(t))+' · 撤单返料','撤单',bill(job.cost),'tool'))
 const inventory=op=>s.items.map(it=>{
  const r=row({op,id:it.id},it.name+' #'+it.id,'',op==='use'?'赐用':'献祭',
   it.origin+' · '+materialName(it.material)+' · 强度 '+pct(it.intensity))
  if(op==='sacrifice')r.hint=powerEffect(it.element,Math.min(3,s.levels[it.element]+1)).desc
  return r
 })
 const divine=ELEMENTS.map(key=>{
  const a=ARTS[key],level=s.levels[key]
  const r=row({op:'invoke',key},a.power+' · '+(level?level+' 阶':'未得'),'','施放',
   a.price+' 神力 · 冷却 '+a.delay+' 秒')
  if(!level){r.desc='献祭'+ELEMENT_LABELS[key]+'属性器物解锁 · '+r.desc;r.reason='未解锁'}
  r.price=a.price
  return r
 })
 const focus=ELEMENTS.filter(key=>s.levels[key]&&s.levels[key]<3).map(key=>row({op:'attune',key},ARTS[key].power+' · 灵核',
  '消耗 1 灵核升至 '+(s.levels[key]+1)+' 阶，上限 +2','强化','持有 '+s.bag.core+' 枚'))
 const stock=Object.keys(RESOURCES).map(k=>({title:RESOURCES[k][0]+'  × '+Math.floor(readQty(t,k)),desc:RESOURCES[k][1],
  symbol:({food:'grain',wood:'wood',herb:'wood',core:'star',cloth:'wind',bronze:'fire',tile:'bowl'})[k]||'earth',
  meta:k in s.bag?'产出 '+Math.floor(s.flow.produced[k]+s.flow.loot[k])+' · 制用 '+s.flow.spent[k]+(s.flow.delivered[k]?' · 交付 '+s.flow.delivered[k]:''):'',
  cmd:null,reason:'',button:'库存'}))
 return [
  {key:'sacrifice',label:'献器',note:s.items.length?'献器永久习得权能，器物随之消耗':'暂无器物，请到工坊制作',rows:inventory('sacrifice')},
  {key:'use',label:'赐用',note:s.items.length?'一次性消耗器物，立即惠及聚落':'暂无器物，请到工坊制作',rows:inventory('use')},
  {key:'divine',label:'权能',note:'每升一阶，神力每日多恢复 0.05',rows:[...divine,...focus]},
  {key:'craft',label:'工坊',note:'营建者到岗制器 · '+s.queue.length+'/3 单',rows:[...craftRows,...jobs]},
  {key:'vow',label:'献礼',note:g?'决定本次献礼，或指定下一份':'筹备 '+pct(t.ritual/t.need)+' · 需 '+t.cost+' 粮、4 木',rows:giftRows},
  {key:'stores',label:'物资',note:'全岛共用 · 订单预扣，撤单返料',rows:stock}
 ]
}
export function activePowers(t){
 return ELEMENTS.filter(e=>remaining(t,e)>1e-6).map(e=>ARTS[e].power+' '+Math.ceil(remaining(t,e))+' 秒')
}

