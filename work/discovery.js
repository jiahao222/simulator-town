// Functional requirements come from materials and geometry. No prerequisite
// list, tier score, or unlocked research sequence is stored here.
import {GOODS,evaluateDesign,canCarry,normalizeDesign} from './affordance.js'
import {eventDay,pressing} from './worldEvent.js'
import {habitat,draw,localWeather} from './habitat.js'

export const MATERIALS={wood:'原木',bark:'桦皮',reed:'芦苇',hide:'鹿皮'}
export const CAUSES={need:'眼前所需',spark:'偶然发现',improve:'改换做法',player:'玩家指引'}
export const METHODS={model:'模型图纸',local:'本地构思'}
const clamp=(n,max)=>Math.min(max,Math.max(0,n))
export const targetNames=targets=>targets.map(key=>GOODS[key].name).join('、')||'尚无合适用途'
export function seedCamp(t){
 if(!t.field||t.knowledge||t.time!==0)return false
 const env=habitat(t.seed)
 t.field.water=env.water;t.forest=env.forest
 const [berries,wood,herbs]=t.field.nodes
 berries.stock=clamp(Math.round(2+env.fertility*6),berries.max)
 wood.stock=clamp(Math.round(4+(env.forest-55)/7),wood.max)
 herbs.stock=clamp(Math.round(env.water/16),herbs.max)
 t.field.stores.reed={id:'reed',name:'浅滩苇丛',x:-.06,y:.55,stock:env.reed,max:8,job:0,goods:'芦苇',verb:'割取芦苇'}
 t.field.stores.water={id:'water',name:'石泉',x:-.026,y:.579}
 t.knowledge={env,records:[],experiences:[],pressure:{water:0,berries:0,wood:0},best:{},water:0,drawn:0,drunk:0,lastTrial:0,notes:[],
  event:null,eventCount:0,history:[],lastEnd:0,shortage:1}
 return true
}

export function normalizeInvention(c){
 if(!Object.hasOwn(CAUSES,c.cause)||typeof c.cause!=='string'||typeof c.origin!=='string'||
    !Object.hasOwn(METHODS,c.origin)||typeof c.target!=='string'||!Object.hasOwn(GOODS,c.target))return null
 const design=normalizeDesign(c.design)
 return design?{design,target:c.target,origin:c.origin,cause:c.cause}:null
}
export function recipeFor(design){
 const {material,profile,handle,seal,name}=design
 const input=material==='hide'?{hide:1}:material==='reed'?{reed:2}:{wood:material==='wood'?3:2}
 if(seal==='resin'||handle==='loop'&&material==='hide')input.wood=(input.wood||0)+1
 const {capacity}=evaluateDesign(design)
 const min=8+capacity*2+(seal==='resin'?2:0)
 const verb=material==='wood'?'凿制':material==='hide'?'缝制':'编制'
 return {name:verb+name,product:name,input,prepare:{
  wood:material==='wood'?'截取木坯':material==='bark'?'剥取桦皮':'采集树脂与枝材',reed:'割取芦苇',hide:'裁取鹿皮'},
  make:[2,min,3+.25*profile[3]+capacity+(seal==='open'?0:1.5)+(handle==='none'?0:1)]}
}
export function bestTool(t,target){
 const k=t.knowledge
 if(!k)return null
 // At most four carriers can be away at once. Five ranked tools per
 // purpose keep tool selection constant time in multi-century games.
 for(const id of k.best[target]||[]){
  if(t.field.task?.toolId!==id&&!t.errands?.active.some(q=>q.toolId===id))return k.records[id-1]
 }
 return null
}
export const getTool=(t,id)=>id?t.knowledge?.records[id-1]:null
export function rememberUse(t,id,target,amount){
 const record=getTool(t,id)
 if(!record||amount<=0)return
 const first=!record.use[target]
 record.use[target]=(record.use[target]||0)+amount
 if(first&&target!==record.target){
  t.log(record.design.name+'原为携带'+GOODS[record.target].name+'而作，现在也用来携带'+GOODS[target].name+'。')
  remember(t,{type:'reuse',id,target})
 }
}
function remember(t,event){
 const notes=t.knowledge.notes
 notes.unshift({day:t.day,...event})
 if(notes.length>80)notes.pop()
}
export function recordDesign(t,q){
 const k=t.knowledge,{design,target,origin,cause}=q.idea
 const facts=evaluateDesign(design)
 const record={id:k.records.length+1,day:t.day,inventor:q.actor,name:q.name,source:q.source,
  design,target,origin,cause,...facts,materials:{...q.pack},use:{}}
 k.records.push(record)
 for(const key of record.targets){
  const list=k.best[key]??=[]
  list.unshift(record.id)
  list.sort((a,b)=>k.records[b-1].capacity-k.records[a-1].capacity)
  if(list.length>5)list.pop()
 }
 k.lastTrial=t.day
 remember(t,{type:'invention',id:record.id,target,success:canCarry(facts.tags,target)})
 return record
}

// Reserve enough for the most expensive seam when asking for a drawing.
// The final bill is computed again at dispatch and each pickup is atomic.
export function briefFor(t,target,cause){
 if(!t.knowledge||!Object.hasOwn(GOODS,target)||!Object.hasOwn(CAUSES,cause))return null
 const available=id=>{
  let n=(t.field.stores[id]||t.field.nodes.find(node=>node.id===id)).stock
  for(const q of t.errands?.active||[])for(let j=q.index;j<q.steps.length;j++){
   const step=q.steps[j]
   if(step.op==='take'&&step.site===id)n-=step.count
  }
  return n
 }
 const wood=available('wood'),materials=[]
 if(wood>=4)materials.push('wood')
 if(wood>=3)materials.push('bark')
 if(wood>=1&&available('reed')>=2)materials.push('reed')
 if(wood>=1&&available('hide')>=1)materials.push('hide')
 return materials.length?{target,cause,materials}:null
}
export function localDesign(t,brief){
 const {target,cause,materials}=brief,k=t.knowledge
 let salt=71+k.records.length*31
 const pick=items=>items[Math.floor(draw(t.seed,t.day,++salt)*items.length)]
 const material=pick(materials)
 const trial=cause==='spark'
 const water=!trial&&target==='water'
 const seal=water?(material==='wood'?'open':material==='hide'?'stitch':'resin'):pick(['stitch','open','open','resin'])
 const handle=pick(trial?['loop','strap','none']:['loop','strap'])
 const mouth=water?pick([3,4,5,6]):pick([7,8,9,10,11])
 const profile=[pick([4,5,6,7]),pick([6,7,8,9,10,11]),mouth,pick([7,8,10,11,12,14,16])]
 const noun=mouth<7?pick(['水罐','水壶','水筒']):seal==='open'&&material!=='wood'?pick(['采集篓','提篮','背筐']):pick(['宽口罐','储物筒','行囊'])
 const name=MATERIALS[material]+noun
 const tags=['容器','便携']
 if(water)tags.push('防漏')
 if(mouth>=7)tags.push('宽口')
 return {name,material,profile,handle,seal,tags}
}

// A repeated unmet need takes priority over idle experiments. When several
// choices make sense, the world seed determines what caught someone's eye.
export function currentNeed(t,salt=0){
 const f=t.field,k=t.knowledge
 const sites=f.nodes.filter(n=>n.stock>0).map(n=>n.id)
 if(f.water>0)sites.push('water')
 if(!sites.length)return 'herbs'
 const unmet=sites.filter(id=>!k.best[id]?.length)
 const pool=unmet.length?unmet:sites
 const urgent=pool.filter(id=>pressing(t,id)||k.pressure[id]>=2)
 const choices=urgent.length?urgent:pool
 return choices[Math.floor(draw(t.seed,t.day,41+salt)*choices.length)]
}
export function discoveryDay(t){
 const k=t.knowledge,f=t.field
 if(!k)return null
 const weather=localWeather(t.seed,t.day,k.env)
 f.water=clamp(f.water+weather.water,100)
 for(const n of [f.nodes[0],f.nodes[1],f.stores.reed])n.stock=clamp(n.stock+(n.id==='wood'&&k.land&&!t.forest?0:weather[n.id]),n.max)
 eventDay(t)
 const need=Math.ceil(t.count/8)
 const short={water:k.water<need&&f.water>0&&(t.dry||f.water<38||pressing(t,'water')),
  berries:t.food<t.count||pressing(t,'berries'),wood:t.wood<t.count*.4||pressing(t,'wood')}
 for(const key of Object.keys(short))k.pressure[key]=short[key]?k.pressure[key]+1:0
 if(need&&k.water){
  const amount=Math.min(need,k.water)
  k.water-=amount;k.drunk+=amount
  t.society.trust=Math.min(100,t.society.trust+.5*amount/need)
 }
 if(!t.count||t.day<3||t.war.units.some(u=>!u.dead&&!u.retreat&&u.hp>0)||t.errands?.active.length>=2)return null
 const roll=draw(t.seed,t.day,231)
 if(!k.water&&f.water>0&&(pressing(t,'water')||t.dry||f.water<40||roll<.08)&&bestTool(t,'water'))return {goal:'water',source:'local'}
 if(t.day-k.lastTrial<3||t.errands?.active.some(q=>q.idea))return null
 const chronic=Object.keys(k.pressure).find(key=>k.pressure[key]>=2&&!k.best[key]?.length&&(key==='water'||f.nodes.find(n=>n.id===key).stock>0))
 const target=chronic||currentNeed(t),existing=bestTool(t,target)
 const chance=draw(t.seed,t.day,234)
 const cause=chronic&&k.pressure[chronic]>=4?'need':chance<.025?'spark':
  !existing&&!chronic&&chance<.06?'need':existing&&chance<.037?'improve':null
 if(!cause){
  if(pressing(t,'berries')&&f.nodes[0].stock>=2&&t.food<t.count*2)return {goal:'forage',source:'local'}
  if(pressing(t,'wood')&&f.nodes[1].stock>=2&&t.wood<t.count)return {goal:'fuel',source:'local'}
  return null
 }
 const brief=briefFor(t,target,cause)
 if(!brief)return null
 const design=localDesign(t,brief)
 return {goal:'invent',source:'local',target,cause,design,origin:'local'}
}
