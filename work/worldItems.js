// 材料账本。粮、木仍以村庄库存为唯一真值。其余材料保留小数产出，整件支取。
import {createItem, ELEMENTS, materialInfo} from './elements.js'

// 文明阶段：仅当 t.society 存在时启用；旧存档/旧模式不读这些门槛。
import {ERAS} from './society.js'
export {ERAS}
export const MATERIAL_ERA={wood:0,herb:0,stone:1,cloth:2,tile:2,bronze:3}
export function eraLevel(t){
 const n=Number(t?.level)
 return Number.isFinite(n)?Math.min(5,Math.max(0,Math.floor(n))):0
}
export function materialEra(k){return Object.prototype.hasOwnProperty.call(MATERIAL_ERA,k)?MATERIAL_ERA[k]:0}
export function materialUnlocked(t,k){return !t?.society||eraLevel(t)>=materialEra(k)}
export function unlockReason(t,k){
 if(materialUnlocked(t,k))return ''
 const era=materialEra(k)
 return '需进入「'+ERAS[era]+'」解锁'+(RESOURCES[k]?.[0]||k)
}

export const RESOURCES = {
 food:['粮食','田地收成，供人口与祭礼消耗'],wood:['木材','林场采伐，建造与工坊共用'],
 stone:['石料','营建时开采，制作石器与石基'],tile:['陶片','营建时烧制，用于祭器与屋瓦'],
 bronze:['青铜','营建时冶炼，也可缴获敌军铜件'],cloth:['麻布','采粮时收麻，缝制战旗或包裹器物'],
 herb:['药草','林场采集，制造水、木器物'],core:['灵核','击败兽王或建成奇观，可强化已得的权能']
}
export const ARTS = {
 water:{name:'潮汐圣杯',material:'stone',cost:{herb:2},power:'潮涌',price:4,delay:12},
 fire:{name:'熔炉战锤',material:'bronze',cost:{tile:2},power:'锻造',price:7,delay:23},
 earth:{name:'山岩符石',material:'stone',cost:{tile:2},power:'岩盾',price:6,delay:26},
 wind:{name:'风暴战旗',material:'cloth',cost:{wood:2},power:'北风',price:5,delay:20},
 wood:{name:'白桦之枝',material:'wood',cost:{herb:2},power:'复苏',price:4,delay:15}
}
// 旧称只用于兼容输入与提示，存档与指令始终按元素键保存。
export const ART_ALIASES = Object.freeze({
 潮汐圣杯:'water', 潮生瓶:'water',
 熔炉战锤:'fire', 赤炼锤:'fire',
 山岩符石:'earth', 镇山印:'earth',
 风暴战旗:'wind', 鸣风幡:'wind',
 白桦之枝:'wood', 回春枝:'wood'
})
export const POWER_ALIASES = Object.freeze({
 潮涌:'water', 锻造:'fire', 天工:'fire', 岩盾:'earth', 山佑:'earth',
 北风:'wind', 御风:'wind', 复苏:'wood', 森罗:'wood'
})
export function elementForArt(value){
 const key=typeof value==='string'?value.trim():''
 return Object.prototype.hasOwnProperty.call(ART_ALIASES,key)?ART_ALIASES[key]:null
}
export function elementForPower(value){
 const key=typeof value==='string'?value.trim():''
 return Object.prototype.hasOwnProperty.call(POWER_ALIASES,key)?POWER_ALIASES[key]:null
}
const BASE = {
 stone:{cost:{stone:3},seconds:6,intensity:.8},bronze:{cost:{bronze:3},seconds:9,intensity:1},
 cloth:{cost:{cloth:2},seconds:5,intensity:.7},wood:{cost:{wood:4},seconds:4,intensity:.6}
}
export const MAX_ITEMS=10,MAX_QUEUE=3
export const readQty=(t,k)=>k==='food'||k==='wood'?t[k]:t.sanctum.bag[k]
const change=(t,k,n)=>{if(k==='food'||k==='wood')t[k]+=n;else t.sanctum.bag[k]+=n}
export function bill(cost){return Object.entries(cost).map(([k,v])=>RESOURCES[k][0]+v).join(' · ')}
export function recipe(c){
 const preset=c.op==='craft', element=preset?(Object.prototype.hasOwnProperty.call(ARTS,c.key)?c.key:elementForArt(c.key)||c.key):c.element
 const art=ARTS[element], material=preset?art.material:c.material, base=BASE[material], cost={...base.cost}
 for(const [k,v] of Object.entries(art.cost))cost[k]=(cost[k]||0)+v
 return {name:preset?art.name:c.name,material,element,cost,seconds:base.seconds,intensity:base.intensity,custom:!preset}
}
function recipeNeed(r){
 let need=0
 for(const k of [...Object.keys(r.cost||{}),r.material])if(materialEra(k)>need)need=materialEra(k)
 return need
}
function recipeUnlockReason(t,r){
 if(!t?.society)return ''
 const need=recipeNeed(r)
 if(need<=eraLevel(t))return ''
 const labels=[]
 for(const k of [...Object.keys(r.cost||{}),r.material]){
  if(materialEra(k)===need&&!labels.includes(RESOURCES[k]?.[0]||k))labels.push(RESOURCES[k]?.[0]||k)
 }
 return '需进入「'+ERAS[need]+'」解锁'+(labels.join('、')||r.name)
}
export function checkCraft(t,r){
 const s=t.sanctum
 const locked=recipeUnlockReason(t,r)
 if(locked)return locked
 if(s.queue.length>=MAX_QUEUE)return '工坊排满'
 if(s.items.length+s.queue.length>=MAX_ITEMS)return '器库已满'
 if(s.nextId>1000000)return '编号用尽'
 for(const [k,v] of Object.entries(r.cost))if(readQty(t,k)<v)return '缺'+(v-Math.floor(readQty(t,k)))+RESOURCES[k][0]
 return ''
}
function makeItem(r,id,time,smith,origin){
 return {...createItem(r.material,r.element,r.intensity),id,name:r.name,origin,smith,created:time,custom:r.custom,cost:{...r.cost}}
}
export function newStore(){
 const bag={stone:5,tile:3,bronze:3,cloth:3,herb:4,core:0}
 const blank=()=>Object.fromEntries(Object.keys(bag).map(k=>[k,0]))
 const heirloom=makeItem({...recipe({op:'craft',key:'water'}),cost:{}},1,0,null,'祖传')
 return {bag,flow:{initial:{...bag},produced:blank(),loot:blank(),spent:blank(),transit:blank(),delivered:blank(),onsite:blank()},
  items:[heirloom],queue:[],nextId:2,smith:null,crafted:0,used:0,sacrificed:0}
}
export function orderItem(t,r){
 const s=t.sanctum
 if(recipeUnlockReason(t,r))return null
 for(const [k,n] of Object.entries(r.cost))change(t,k,-n)
 const job={...r,id:s.nextId++,ordered:t.time,elapsed:0}
 s.queue.push(job)
 return job
}
export function refundItem(t,job){
 for(const [k,n] of Object.entries(job.cost))change(t,k,n)
 const s=t.sanctum
 if(job===s.queue[0])s.smith=null
 s.queue.splice(s.queue.indexOf(job),1)
}
export function smithName(t){
 const s=t.sanctum
 if(!s.queue.length)return '工坊空闲'
 return s.smith==null?'等待营建者到岗':'工匠 '+String(s.smith+1).padStart(3,'0')+' · '+Math.min(99,Math.floor(100*s.queue[0].elapsed/s.queue[0].seconds))+'%'
}
// 一名真正到达工坊的营建者从公共营建产能中转出。不在岗、运料或被指引离开时停工。
export function stepSmith(t,dt,effort){
 const s=t.sanctum,job=s.queue[0]
 if(!job||s.smith==null||dt<=0)return null
 job.elapsed+=dt*effort
 if(job.elapsed+1e-8<job.seconds)return null
 const item=makeItem(job,job.id,t.time,s.smith,'工坊')
 for(const [k,n] of Object.entries(job.cost))if(k in s.bag)s.flow.spent[k]+=n
 s.items.push(item);s.queue.shift();s.crafted++;s.smith=null
 return item
}
export function harvest(t,grain,wood,work){
 const {bag,flow}=t.sanctum
 const add=(k,n)=>{
   if(!materialUnlocked(t,k))return
   const d=Math.min(n,Math.max(0,999-bag[k]))
   if(d>0){bag[k]+=d;flow.produced[k]+=d}
 }
 add('cloth',grain/40);add('herb',wood/17)
 add('stone',work/12);add('tile',work/20);add('bronze',work/33)
}
export function award(t,source){
 if(!t.sanctum)return
 const k=source==='raider'?'bronze':source==='wolf'?'herb':'core',n=source==='wonder'?2:1
 if(!materialUnlocked(t,k))return
 t.sanctum.bag[k]+=n;t.sanctum.flow.loot[k]+=n
}
// 工坊和真实施工共用非木材。预留一份基础配方，其余在装车时转入在途。
// 仓储不足时，搬运者走原有现场采石、烧瓦、铸铜工序，不凭空给仓库增加库存。
export function issueLoad(t,k,leg){
 if(!t.sanctum||!['stone','tile','bronze'].includes(k))return
 if(!materialUnlocked(t,k))return
 const {bag,flow}=t.sanctum
 leg.fromStore=Number(bag[k]>=(k==='tile'?3:4))
 if(leg.fromStore){bag[k]--;flow.transit[k]++}
}
export function settleLoad(t,k,leg,returned){
 if(!t?.sanctum||leg?.fromStore===undefined)return
 const {bag,flow}=t.sanctum
 if(leg.fromStore){
  flow.transit[k]--
  if(returned)bag[k]++
  else flow.delivered[k]++
 }else if(!returned)flow.onsite[k]++
}
export function materialName(k){return materialInfo(k).label}
export const states=()=>Object.fromEntries(ELEMENTS.map(e=>[e,0]))

