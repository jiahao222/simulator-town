// 施工合同。抽样只在接受新图纸时进行，蓝图一经确认就保存实际倍率。
export const SIZES={
 small: {label:'小型',min:55,max:72,tier:0,perks:1},
 medium:{label:'中型',min:86,max:102,tier:1,perks:1},
 large: {label:'大型',min:116,max:134,tier:2,perks:2},
 wonder:{label:'奇观',min:154,max:178,tier:3,perks:3}
}
const has=(x,key)=>Object.prototype.hasOwnProperty.call(x,key)
const benefits=['faith','food','timber','craft','defense']
export function readSpec(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const fields={}
 if(has(raw,'size')){
  if(typeof raw.size!=='string'||!has(SIZES,raw.size))return null
  fields.size=raw.size
 }
 if(has(raw,'scale')){
  const tier=SIZES[fields.size],x=raw.scale
  if(!tier||!Number.isFinite(x)||x<tier.min/100||x>tier.max/100||Math.round(x*100)/100!==x)return null
  fields.scale=x
 }
 if(has(raw,'benefits')){
  const a=raw.benefits
  if(!Array.isArray(a)||a.length<1||a.length>3||new Set(a).size!==a.length||![...a].every(x=>benefits.includes(x)))return null
  fields.benefits=a.slice()
 }
 return fields
}
export function sizeFromText(input){
 const text=String(input||'').replace(/[,，。\s:：]+/g,' ').trim()
 if(/(?:别|不要|不想要|不想|无需|拒绝|不要建|不做|不需要|不是)(?:做成|建成|建|造|做|修)?(?:一座|一个)?(?:世界)?(?:超大|特别大|奇观)/.test(text)){
  return sizeFromText(text.replace(/(?:别|不要|不想要|不想|无需|拒绝|不要建|不做|不需要|不是)(?:做成|建成|建|造|做|修)?(?:一座|一个)?(?:世界)?(?:超大|特别大|奇观)/g,''))||'medium'
 }
 if(/奇观|特别大|超大|巨大无比|极大|特大|超巨|巨型地标|世界级|史诗级/.test(text))return 'wonder'
 if(/小型|小号|微型|迷你|袖珍|小巧|小一点|缩小|小小的/.test(text))return 'small'
 if(/中型|中号|中等|适中|普通大小|标准尺寸/.test(text))return 'medium'
 if(/大型|大号|巨型|巨大|宏伟|高大|大一点|加大|庞大/.test(text))return 'large'
 const m=text.match(/(?:^| |尺寸|规模|大小|[座间尊栋幢个所处建造修盖搭])(?:为|选)?([大中小])(?= |$|的|[房楼塔阁屋庙桥堂殿坝船钟型号石木草茅像亭宫堡风仓台院城门神雕树])/)
 return m?({大:'large',中:'medium',小:'small'})[m[1]]:null
}
function defaults(bp){
 const first={temple:'faith',granary:'food',watchtower:'defense'}[bp.building]||
  ({water:'food',earth:'defense',fire:'craft',wood:'timber',wind:'faith'})[bp.element]
 return [...new Set([...(bp.benefits||[]),first,'faith','craft','food','defense','timber'])]
}
export function resolveSize(bp,override='auto',random=Math.random){
 const size=has(SIZES,override)?override:bp.size||((bp.forms?.length||0)>80?'large':'medium')
 const band=SIZES[size]
 const scale=size===bp.size&&bp.scale?bp.scale:(band.min+Math.floor(Math.max(0,Math.min(.9999999,random()))*(band.max-band.min+1)))/100
 return {...bp,size,scale,benefits:defaults(bp).slice(0,band.perks)}
}
export function scaleOf(bp){
 const b=SIZES[bp.size]
 return bp.scale||(b?(b.min+b.max)/200:1)
}
function repeats(row){
 const tail=row?.[row.length-1]
 return Array.isArray(tail)&&typeof tail[0]==='number'?tail[0]:1
}
// 木料计库存，其余三种在相应产地加工装载。重复构件和承重件加量。
export function sizedWood(bp,base){
 if(!bp.size)return base
 if(bp.forms){
  let units=0
  for(const row of bp.forms)if(row[1]==='timber'){
   units+=.58+Math.sqrt(repeats(row))*.26+(row[0]==='loft'?.35:0)
  }
  base=units
 }
 return base>0?Math.max(1,Math.ceil(base*scaleOf(bp)**2*(bp.size==='wonder'?1.45:1))):0
}
export function benefitPlan(bp){
 const {tier,perks}=SIZES[bp.size]
 const values={faith:[.10,.22,.38,.8], food:[.035,.075,.12,.21], timber:[.04,.08,.14,.24],
   craft:[.05,.10,.16,.28], defense:[.03,.06,.10,.18]}
 const text={food:'粮产',timber:'伐木',craft:'营建',defense:'受袭损失'}
 const effects={},labels=[]
 for(const k of defaults(bp).slice(0,perks)){
  const v=values[k][tier];effects[k]=v
  labels.push(k==='faith'?'神力 +'+v+'/日':text[k]+(k==='defense'?' −':' +')+Number((v*100).toFixed(1))+'%')
 }
 return {effects,reward:labels.join(' · ')}
}
export function workPlan(bp,parts,site=bp.site){
 const band=SIZES[bp.size],scale=scaleOf(bp),tier=band.tier
 let loads=0,work=0,spanX=0,spanZ=0,height=0
 const materials={timber:0,stone:0,tile:0,bronze:0}
 const jobs=parts.map(p=>{
  const row=bp.forms?.[p.formIndex],n=repeats(row)
  const [a,b]=[p.from,p.to]
  spanX=Math.max(spanX,Math.abs(a[0]),Math.abs(b[0]))
  spanZ=Math.max(spanZ,Math.abs(a[2]),Math.abs(b[2]))
  height=Math.max(height,a[1],b[1])
  const length=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
  const mass={stone:1.55,timber:1,tile:.86,bronze:1.36}[p.material]
  const detail=1+.1*Math.sqrt(n-1)+(row?.[0]==='loft'||row?.[0]==='mesh'?.24:0)
  const weight=mass*detail*(.72+Math.min(1.25,length*5.7))
  const count=Math.max(1,Math.min(7,Math.round(weight*scale**1.65*[.65,1.27,1.29,1.32][tier])))
  const process=({timber:.48,stone:1.18,bronze:1.48,tile:.82}[p.material])*(.78+scale*.27)
  const seconds=(.56+weight*.39+Math.max(0,p.y)*2.7)*[.62,1,1.43,2.4][tier]*(.75+.25*scale)
  loads+=count;materials[p.material]+=count;work+=seconds
  return {count,process,seconds}
 })
 const difficulty=tier===3?'旷世奇观':loads<=16?'简易':loads<=70?'常规':loads<=145?'精工':'浩大'
 // 一天等于六模拟秒。按八人、并行运料及按序吊装的主要瓶颈估算。
 const express=bp.building!=='free'?2.35:1
 const distanceFactor=({east:.77,west:.94,south:1})[site]||.86
 const routeCost=1.65*materials.timber+1.98*materials.stone+1.73*materials.bronze+1.57*materials.tile
 const capacity=Math.min(1,parts.length/8)
 const relay=loads*1.15
 const seconds=Math.round(6+Math.max(distanceFactor*routeCost/(capacity*.84+.16)+(parts.length<=16?(loads-parts.length)*.65:0),(work+.45*loads)/express,relay))
 return {plan:{size:bp.size,scale,label:band.label,width:spanX*2,depth:spanZ*2,height,
  materials,loads,difficulty,seconds,...benefitPlan(bp)},jobs}
}
export function completedEffect(t,key){
 let value=0
 for(const pr of t.projects||[])if(pr.completed&&pr.plan)value+=pr.plan.effects[key]||0
 return value
}

