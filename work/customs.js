// The world emits facts. A clause may change one edge or move one real
// resource. Clauses run in order, once, and can never emit another event.
const han=(x,n=8)=>typeof x==='string'&&x.length>=2&&x.length<=n&&/^[\u3400-\u4dbf\u4e00-\u9fff]+$/.test(x)
export const verbs={borrow:'借出',return:'归还',interrupt:'中止',make:'制成',learn:'学成',water:'送水',wood:'拾枝',berries:'采莓',herbs:'采药',offer:'受祭',refund:'返礼',bless:'赐福',dawn:'天亮',kindle:'点火',bloom:'丰收',gale:'顺风',ward:'庇护',store:'储藏',withdraw:'领回'}
const goods={粮食:'food',木材:'wood',清水:'water'}
const capacities={food:9999,wood:9999,water:9999}
const skills=['采集','拾枝','手作','祭仪']
const roles=['actor','peer','item','camp','store','site']
const n=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b
function validEdge(e,from,tag,to,amount,test=false){
 if(!roles.includes(from)||!roles.includes(to)||!han(tag,from==='item'&&to==='item'?12:8)||['神力','神格'].includes(tag))return false
 if(test?!n(amount,1,99):(!n(amount,-3,3)||!amount))return false
 const available=role=>{
  if(role==='camp'||role==='store')return true
  if(role==='site')return ['bless','berries','water','wood','herbs'].includes(e)
  if(role==='actor')return !['offer','refund','dawn'].includes(e)
  if(['water','berries','wood','herbs'].includes(e))return true
  if(role==='peer')return ['learn','borrow','return','interrupt','make'].includes(e)
  return ['make','borrow','return','interrupt'].includes(e)
 }
 if(!available(from)||!available(to))return false
 if(Object.hasOwn(goods,tag))return ['camp','store'].includes(from)&&['camp','store'].includes(to)&&from!==to&&amount>0
 if(from==='store'||to==='store')return false
 if(from==='item'&&to==='item')return test&&amount===1
 if(tag==='民心')return from==='camp'&&to==='camp'&&(test||Math.abs(amount)===1)
 if(skills.includes(tag))return ['peer','actor'].includes(from)&&to==='camp'&&(test||amount===1)
 if(['缺水','缺粮','旱季'].includes(tag))return test&&from==='camp'&&to==='camp'&&amount===1
 return true
}
export function normalizeBinding(name,clauses){
 if(!han(name,12)||!Array.isArray(clauses)||!clauses.length||clauses.length>8)return null
 for(const c of clauses){
  if(!Array.isArray(c)||![5,9,13].includes(c.length)||typeof c[0]!=='string'||!Object.hasOwn(verbs,c[0])||
   !validEdge(...c.slice(0,5))||c.length>=9&&!validEdge(c[0],...c.slice(5,9),true)||c.length===13&&!validEdge(c[0],...c.slice(9),true))return null
  // Benefits require a real achievement and an earned condition. No passive
  // training/trust from the clock, cancellation or borrowing alone.
  // These signals can create memories only. Repeated storage trips cannot mint rewards.
  if(['kindle','bloom','gale','ward','store','withdraw'].includes(c[0])){
   const allowed=['store','withdraw'].includes(c[0])?['camp','actor']:['camp']
   if(Object.hasOwn(goods,c[2])||skills.includes(c[2])||c[2]==='民心')return null
   for(let i=1;i<c.length;i+=4)if(!allowed.includes(c[i])||!allowed.includes(c[i+2]))return null
  }
  if((c[2]==='民心'||skills.includes(c[2]))&&(c.length<9||['borrow','interrupt','dawn'].includes(c[0])))return null
 }
 if(new Set(clauses.map(c=>JSON.stringify(c))).size!==clauses.length)return null
 return ['bind',name,clauses.map(c=>c.slice())]
}
export const ledger=t=>t.knowledge?.customs
function book(t){
 return t.knowledge.customs??={sequence:0,laws:[],facts:[],stock:{food:0,wood:0,water:0},log:[]}
}
export function checkLaw(t,step){
 const laws=ledger(t)?.laws||[]
 if(laws.length>=6)return '已有六条约定，可先废止旧约'
 if(laws.some(l=>l.name===step[1]||JSON.stringify(l.clauses)===JSON.stringify(step[2])))return '营地已经有这条约定'
 return ''
}
export function adopt(t,step,source){
 const b=book(t)
 b.laws.push({id:++b.sequence,name:step[1],clauses:step[2].map(c=>c.slice()),source,day:t.day,hits:0,last:0})
 t.log('立约 · '+step[1])
}
export function repeal(t,id){
 const b=ledger(t),index=b?.laws.findIndex(l=>l.id===id)??-1
 if(index<0)return {ok:false,msg:'约定已变化'}
 const [law]=b.laws.splice(index,1)
 // Marks are communal memory and may be used by other laws. The reserve
 // can always be reclaimed independently of which law stored the goods.
 const msg='废止 · '+law.name+'，已有记录保留'
 t.log(msg)
 return {ok:true,msg}
}
const supply=(t,k)=>k==='water'?t.knowledge:t
// A carrier removes the load at pickup. Keep space for its return until delivery.
function returning(t,from,k){
 return (t.errands?.active||[]).reduce((sum,q)=>sum+(q.freight?.from===from&&q.freight.key===k?q.freight.count:0),0)
}
export function stockRoute(t,from,k,count){
 const store=ledger(t)?.stock,put=from==='camp'
 const a=put?supply(t,k):store,z=put?store:supply(t,k)
 if(!store||!Number.isFinite(a?.[k])||a[k]<count)return '现有存量不足'
 if(put&&k==='food'&&a.food-count<t.count*.5)return '要给营地留够半天口粮'
 if(z[k]+count+returning(t,put?'store':'camp',k)>(put?24:capacities[k]))return '目的地没有余量'
 return ''
}
export function loadStock(t,q){
 const {from,key,count}=q.recipe,why=stockRoute(t,from,key,count)
 if(why)return why
 const a=from==='camp'?supply(t,key):ledger(t).stock
 a[key]-=count
 q.freight={from,key,count}
 q.cargo=key
 return ''
}
export function unloadStock(t,q,undo=false){
 const {from,key,count}=q.freight
 const atStore=undo?from==='store':from==='camp'
 const destination=atStore?ledger(t).stock:supply(t,key)
 if(!undo&&destination[key]+count>(atStore?24:capacities[key]))return false
 destination[key]+=count
 delete q.freight
 return true
}
function move(t,from,k,count){
 const b=ledger(t),put=from==='camp',a=put?supply(t,k):b.stock,z=put?b.stock:supply(t,k)
 const room=Math.floor((put?24:capacities[k])-z[k]-returning(t,put?'store':'camp',k))
 if(room<count||a[k]<count||put&&k==='food'&&a.food-count<t.count*.5)return false
 a[k]-=count;z[k]+=count
 return true
}
export function releaseStock(t){
 const b=ledger(t)
 let total=0
 if(b)for(const k of Object.values(goods)){
  const count=Math.min(b.stock[k],Math.floor(capacities[k]-supply(t,k)[k]))
  if(count>0&&move(t,'store',k,count))total+=count
 }
 if(!total)return {ok:false,msg:'没有可取回的物资'}
 const msg='开仓 · 取回 '+total+' 份物资'
 t.log(msg)
 return {ok:true,msg}
}
const fact=(b,a,tag,z)=>b.facts.find(f=>f.from===a&&f.tag===tag&&f.to===z)
function read(t,b,a,tag,z,person){
 if(!a||!z)return 0
 if(a===z&&typeof a==='string'&&/^[TJ][0-9]+$/.test(a)){
  const id=Number(a.slice(1))
  const r=a[0]==='T'?t.knowledge.records[id-1]:t.knowledge.implements?.find(it=>it.id===id)
  return Number(!!r&&(r.design.name===tag||(r.tags||r.design.tags).includes(tag)))
 }
 if(tag==='缺水')return Number(t.knowledge.water<Math.ceil(t.count/8))
 if(tag==='缺粮')return Number(t.food<t.count)
 if(tag==='旱季')return Number(t.dry)
 if(tag==='民心')return t.society.trust
 if(skills.includes(tag))return person?.skills[skills.indexOf(tag)]||0
 if(Object.hasOwn(goods,tag))return (a==='camp'?supply(t,goods[tag]):b.stock)[goods[tag]]
 return fact(b,a,tag,z)?.value||0
}
function change(t,b,l,a,tag,z,d,person){
 if(!a||!z)return false
 if(Object.hasOwn(goods,tag))return move(t,a,goods[tag],d)
 if(tag==='民心'||skills.includes(tag)){
  // One modest gain per custom per simulated day, shared among participants.
  if(l.rewardDay===t.day)return false
  const trust=tag==='民心',key=trust?'trust':skills.indexOf(tag),dst=trust?t.society:person?.skills
  if(!dst||dst[key]+d<0||dst[key]+d>100)return false
  dst[key]+=d;l.rewardDay=t.day
  return true
 }
 const f=fact(b,a,tag,z)
 const value=(f?.value||0)+d
 if(value<0||value>99)return false
 if(f){
  if(!value)b.facts.splice(b.facts.indexOf(f),1)
  else{f.value=value;f.day=t.day}
 }else{
  if(b.facts.length>=192)b.facts.splice(b.facts.reduce((i,x,j)=>x.day<b.facts[i].day?j:i,0),1)
  b.facts.push({from:a,tag,to:z,value,day:t.day})
 }
 return true
}
export function signal(t,event,context={}){
 const b=ledger(t)
 if(!b?.laws.length)return
 const id={camp:'camp',store:'store',...context}
 const person=role=>['actor','peer'].includes(role)?t.people.find(p=>(p.life?.id??('P'+p.i))===id[role]):null
 for(const l of b.laws){
  const changes=[]
  for(const [on,from,tag,to,d,x,condition,y,min,u,second,v,amount] of l.clauses){
   if(on!==event||condition&&read(t,b,id[x],condition,id[y],skills.includes(condition)?person(x):null)<min)continue
   if(second&&read(t,b,id[u],second,id[v],skills.includes(second)?person(u):null)<amount)continue
   if(change(t,b,l,id[from],tag,id[to],d,skills.includes(tag)?person(from):null))
    changes.push([id[from],tag,id[to],d])
  }
  if(changes.length){
   l.hits++;l.last=t.day
   const result=changes.find(([,tag])=>tag==='民心'||skills.includes(tag))
   if(result){
    l.outcome={day:t.day,tag:result[1],value:result[3]}
    t.log(l.name+' · '+verbs[event]+'后'+result[1]+(result[3]>0?' +':' ')+result[3])
   }
   b.log.unshift({day:t.day,law:l.name,id:l.id,event,...context,changes})
   if(b.log.length>48)b.log.pop()
  }
 }
}
// Harvest and delivery remember which implement did the work, and allow a
// pupil to keep a promise to the actual teacher across several expeditions.
export function deliveryEvent(t,q,p,site){
 if(!ledger(t)?.laws.length)return
 const ctx={actor:p.life?.id??('P'+p.i),site}
 if(p.taughtBy)ctx.peer=p.taughtBy
 if(q.rig||q.toolId)ctx.item=q.rig?'J'+q.rig.id:'T'+q.toolId
 signal(t,site,ctx)
}
export function toolEvent(t,q,event,actor){
 if(!ledger(t)?.laws.length)return
 if(q.rig)signal(t,event,{actor,peer:q.rig.inventor,item:'J'+q.rig.id})
 const vessel=t.knowledge.records[q.toolId-1]
 if(vessel)signal(t,event,{actor,peer:vessel.inventor,item:'T'+vessel.id})
}
export function lawSummary(l){
 return l.clauses.map(([e,a,k,z,d,x,c,y,n,u,w,v,h])=>verbs[e]+(c?'且'+c+'≥'+n:'')+(w?'且'+w+'≥'+h:'')+' → '+(z==='store'?'存':a==='store'?'取':'')+k+(d>0?'+':'')+d).join(' · ')
}
export const shared=['bind','泉边共用之约',[
 ['borrow','actor','借用','item',1,'item','防漏','item',1],
 ['return','actor','守信','camp',1,'actor','借用','item',1],
 ['return','actor','致谢','peer',1,'actor','借用','item',1],
 ['return','camp','民心','camp',1,'actor','守信','camp',2,'actor','借用','item',1],
 ['return','actor','借用','item',-1],
 ['interrupt','actor','借用','item',-1]
]]

