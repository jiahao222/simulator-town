// Only the engine expands a player gesture into effects. The wire command contains
// a kind and point, never mutable effect values, a resource delta or a free flag.
import {npcId} from './npcIntent.js'
export const blessings={
 kindle:{name:'点火',cost:2,rank:1,first:true,radius:0,duration:0,ops:['dry','ignite']},
 bloom:{name:'丰收',cost:4,rank:1,first:true,radius:285,duration:0,ops:['grow']},
 gale:{name:'顺风',cost:5,rank:2,first:false,radius:420,duration:12,ops:['stride']},
 ward:{name:'庇护',cost:7,rank:3,first:false,radius:0,duration:12,ops:['guard','resist']}
}
const left=(t,h,k)=>Math.max(0,(h[k]?.end??0)-t.time)
function quote(t,h,kind){
 const spec=blessings[kind]
 if(t.knowledge?.sandbox)return {price:0,blocked:'',seconds:left(t,h,kind),hint:'自由施展'}
 const free=!t.knowledge.realm?.devotion&&spec.first&&!h.uses?.[kind]
 const price=free?0:spec.cost
 const locked=!free&&(t.wild||t.rank<spec.rank)
 const seconds=left(t,h,kind)
 const blocked=seconds?'仍在生效':locked?(t.wild?'先成立氏族':'需神阶 '+spec.rank):''
 return {price,blocked,seconds,hint:blocked||(free?'首次免费':price+' 神力')}
}
export function powerView(t){
 const h=t.knowledge.hands||{}
 return {rank:t.rank,title:t.rankTitle,merit:t.divinity,earned:t.sanctum.earned,source:t.knowledge.realm?.devotion?'献祭':'常规',capacity:t.cap,spent:t.sanctum.spent,
  remaining:Math.max(0,([0,1,2,4][t.rank]??t.divinity)-t.divinity),
  powers:Object.fromEntries(Object.keys(blessings).map(k=>[k,quote(t,h,k)]))}
}
export function divinePlan(t,c,hearth,point){
 const {kind,path:[at]}=c,h=t.knowledge.hands||{},spec=blessings[kind]
 const fail=msg=>({ok:false,msg})
 const {blocked,price}=quote(t,h,kind)
 if(blocked)return fail(spec.name+' · '+blocked)
 if(!spec.radius&&(at[0]!==hearth[0]||at[1]!==hearth[1]))return fail('威能以火塘为中心')
 const distance=a=>Math.hypot(a[0]-at[0],a[1]-at[1])
 const affected=[],effects=[]
 let detail
 if(kind==='kindle'){
  if(!t.knowledge.sandbox&&h.fire!==0)return fail('火塘还在燃烧')
  detail='烘干石圈，立即生火'
  effects.push({op:'dry'},{op:'ignite'})
 }else if(kind==='bloom'){
  for(const n of [...t.field.nodes,t.field.stores.reed]){
   if(n.id==='wood'||distance(point(n))>spec.radius||n.stock>=n.max)continue
   effects.push({op:'grow',site:n.id||'reed',amount:Math.min(2,n.max-n.stock)})
  }
  if(!effects.length&&!t.knowledge.sandbox)return fail('请对准缺产的野莓、药草或芦苇')
  detail='可采集物 +'+effects.reduce((n,e)=>n+e.amount,0)+'，仍需搬运'
 }else if(kind==='gale'){
  for(const p of t.people)if(p.clan===t.society.player&&distance(point(p))<=spec.radius)affected.push(npcId(p))
  if(!affected.length&&!t.knowledge.sandbox)return fail('范围内没有族人')
  detail=affected.length+' 位族人移动加快一半，持续两天'
  effects.push({op:'stride',factor:1.5,actors:affected})
 }else{
  detail='两天内入侵损失与变故减速减半'
  effects.push({op:'guard',factor:.5},{op:'resist',factor:.5})
 }
 return {price,msg:spec.name+' · '+detail,effects,apply(state){
  const uses=state.uses??={}
  uses[kind]=(uses[kind]||0)+1
  for(const e of effects)switch(e.op){
   case 'dry':
    state.soakUntil=t.time
    state.pools=(state.pools||[]).filter(p=>distance(p.at)>p.r)
    break
   case 'ignite':
    state.fire=1
    if(['approach','tend'].includes(state.job?.stage))delete state.job
    break
   case 'grow':{
    const n=t.field.nodes.find(v=>v.id===e.site)??t.field.stores.reed
    n.stock+=e.amount
    break
   }
   case 'stride':state.gale={end:t.time+spec.duration,factor:e.factor,actors:e.actors};break
   case 'guard':state.ward={end:t.time+spec.duration,factor:e.factor};break
   case 'resist':state.ward.resist=e.factor;break
  }
  state.news=spec.name+' · '+detail;state.changed=t.time
  const history=state.powers??=[]
  history.push({day:t.day,at:t.time,kind,price,effects})
  if(history.length>24)history.shift()
 }}
}
