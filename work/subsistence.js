import {animals,graze,reconcile} from './wildlife.js'
import {rememberMeal} from './foodMemory.js'
// Subsistence uses the normal move / skill / take / move / deliver loop.
// Quantities are portions unless the descriptor supplies a different unit.
// No era check, no daily food grant. In-flight loads are outside the larder.
import {draw} from './checks.js'
import {known,observeMaterial} from './experience.js'
import {npcId} from './npcIntent.js'
export const foods={
 berry:{name:'林莓',tags:['果实','食物'],capacity:10,renew:1.85},
 oat:{name:'野燕麦',tags:['食物','穗粒','种子'],capacity:12,renew:1.28,grow:3,dry:.54},
 pea:{name:'野豌豆',tags:['食物','豆荚','种子'],capacity:8,renew:.88,grow:2,dry:.34},
 ...animals
}
const ids=Object.keys(foods),crops=ids.filter(id=>foods[id].grow)
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
const r=x=>Math.round(x*1000)/1000
const lot=.18
export function foodYear(){
 return {exhausted:{},arrivals:{},births:{},woodCut:0,wild:0,meat:0,crop:0,species:{},hunts:0,kills:0,sown:0,failed:0,seedKept:0,seedEaten:0,events:[]}
}
const report=t=>t.knowledge.yearbook.stores.land
function event(t,p,op,id,amount=0){
 const a=t.knowledge.land,who=p?.life?.id||p?.id||null
 const entry={day:t.day,op,id,name:foods[id].name,who,actor:p?.life?.name||p?.name,amount:r(amount)}
 const list=report(t).events
 if(!list.some(x=>x.op===op&&x.id===id))list.push(entry)
 a.first[op+':'+id]??=entry
}
export function initLand(t){
 if(!t.knowledge?.realm?.rounds||t.knowledge.land)return
 const scale=clamp(Math.sqrt(t.knowledge.realm.radius/128),.77,1.5)
 const sites={}
 ids.forEach((id,i)=>{
  const d=foods[id],capacity=Math.round(d.capacity*scale*(.67+.62*draw(t.seed,i,643)))
  sites[id]={capacity,stock:d.optional?0:Math.ceil(.7*capacity),refuge:d.optional?0:Math.ceil(capacity*.65),scared:0}
  if(d.grow)Object.assign(sites[id],{seed:0,shed:0,ripe:0,sprouts:0,reaped:0})
 })
 t.knowledge.land={sites,woodScale:2.8*scale,first:{},moisture:t.field.water,plots:[],area:Math.round(185*scale*(.86+draw(t.seed,3,645)*.45)),used:0,pressure:0}
}
export function seasonal(t){
 const a=t.knowledge?.land
 if(!a)return
 const y=report(t),rain=t.buff[0]>0||t.season.id==='rain'
 a.moisture=clamp(.55*a.moisture+.45*t.field.water+(rain?22:t.dry?-18:0),0,100)
 // Timber grows from standing forest, never from an empty logging site.
 if(t.forest>0){
  const rainBonus=rain?2.1:t.dry?.09:.81
  const regen=(rainBonus+(t.policyId==='conserve'?.5:0))*Math.min(1,t.forest/25)*(t.custom===1?1.5:1)
  t.forest=clamp(t.forest+regen,0,100)
 }
 a.pressure=clamp(a.pressure*.78+(t.food<t.population*.65?.36:0))
 const moisture=a.moisture/100,cover=t.forest/100
 ids.forEach((id,i)=>{
  const d=foods[id],s=a.sites[id]
  if(d.meat){
   const n=s.stock,room=1-n/s.capacity
   // Local breeding needs a pair. Fresh arrivals are separate from breeding.
   const born=(n>=2?n*d.renew*room*(.45+.55*cover):0)
   const increase=Math.min(s.capacity-n,Math.floor(born+draw(t.seed,t.day,700+i)))
   s.stock+=increase
   if(increase)y.births[id]=(y.births[id]||0)+increase
   if(s.refuge>0&&n<2&&!t.dry&&draw(t.seed,t.day,673+i)<.07*cover){
    const migrants=Math.min(s.refuge,s.capacity-s.stock,2)
    s.refuge-=migrants;s.stock+=migrants
    y.arrivals[id]=(y.arrivals[id]||0)+migrants
   }
   s.scared*=.38
  }else{
   // A fully stripped patch cannot regrow by itself. Rain can expose
   // a finite dormant reserve. Sown plots have their own separate stock.
   if(!s.stock&&rain&&s.refuge>0&&draw(t.seed,t.day,677+i)<.42){
    s.refuge--;s.stock++;y.arrivals[id]=(y.arrivals[id]||0)+1
   }else if(s.stock>0&&moisture>.13)
    s.stock=clamp(s.stock+d.renew*Math.min(1,s.stock/2)*(t.dry?.12:rain?1.46:.62+moisture)*(t.season.id==='rich'?1.5:1),0,s.capacity)
   if(!d.grow)return
   if(s.shed>0&&moisture>.33&&draw(t.seed,t.day,752+i)<Math.min(.98,s.shed*19)*(rain?1:.68)){
    s.sprouts=t.day+3;s.shed=0
    event(t,null,'sprout',id)
   }
   s.shed*=.88
   // Old ears fall or are eaten in the field. Standing yield is not food yet.
   s.ripe*=t.dry?.73:.88
   if(s.ripe<.04)s.ripe=0
   if(t.food<t.population*.09&&s.seed>0){
    const eaten=Math.min(s.seed,t.population*.14,9999-t.food)
    if(eaten>0){s.seed-=eaten;t.food+=eaten;y.seedEaten+=eaten;event(t,null,'eatSeed',id,eaten)}
   }
  }
 })
 graze(t)
 a.plots=a.plots.filter(b=>{
  const d=foods[b.id],s=a.sites[b.id]
  const water=clamp(moisture+(t.dry?-.12:.1)+(rain?.28:0))
  b.vigor+=d.dry+(1.07-d.dry)*water
  if(t.day-b.day<d.grow)return true
  a.used-=b.count
  const health=b.vigor/d.grow
  // Shared weather can wipe out an entire sowing, even for a skilled worker.
  const failure=draw(t.seed,b.day,b.id==='oat'?740:741)<clamp(.025+(.78-health)*.87,.025,.88)
  if(failure){y.failed+=b.count;event(t,b.by,'failure',b.id,b.count)}
  else{
   const gain=(5.3*b.count+1.65*b.skill)*health
   s.ripe+=gain;event(t,b.by,'ripe',b.id,gain)
  }
  return false
 })
}
function witness(t,p,id){
 const s=t.knowledge.land.sites[id],d=foods[id]
 if(s.sprouts<t.day&&!s.ripe)return false
 if(!informed(t,p,id)){
  observeMaterial(t,p,{id:'sprout-'+id,name:d.name,tags:d.tags,amount:1,values:[['发芽',1,'次']]},'发芽')
  event(t,p,'observe',id)
 }
 return true
}
const informed=(t,p,id)=>known(t,p).some(x=>x.name===foods[id].name&&x.qualities.includes('发芽'))
// Both skills are innate. Keep the four existing profession indices stable
// for saves, generated programs and education. Hunting is a specialisation.
export function huntSkill(t,p){
 return p.life.hunting??=Math.min(100,.29*p.skills[0]+draw(t.seed,p.i,877)*19)
}
function depleted(t,p,id){
 const s=t.knowledge.land.sites[id],y=report(t)
 if(s.stock>0)return
 y.exhausted[id]=(y.exhausted[id]||0)+1
 event(t,p,'empty',id)
}
export function findFood(t,p){
 const a=t.knowledge.land,salt=p.i*19661+(p.trips||0)
 const dice=k=>draw(t.seed,salt,790+k)
 const hunter=huntSkill(t,p)/100
 const hungry=t.food<t.population*.38,skilled=p.skills[0]/100
 const curiosity=(p.life?.mind?.axes?.[1]??50)/100
 const poor=ids.every(id=>a.sites[id].stock<(foods[id].meat?2:1))
 let best=-1,plan
 function offer(id,mode,weight){
  const score=weight/(.15-Math.log(.00001+.99998*dice(ids.indexOf(id)*4+['wild','hunt','sow','reap'].indexOf(mode))))
  if(score>best&&score>0){best=score;plan={id,mode,name:foods[id].name}}
 }
 for(const id of ids){
  const d=foods[id],s=a.sites[id]
  if(d.meat){
   if(s.stock)offer(id,'hunt',(.21+.78*hunter+(hungry?.29:0))*Math.min(1,s.stock/3)/(1+s.scared))
   continue
  }
  if(s.stock>0)offer(id,'wild',Math.min(1,s.stock/1.6)*(d.grow?1.08:1))
  if(!d.grow)continue
  if(s.ripe>0)offer(id,'reap',Math.min(20,s.ripe)*.67+(hungry?2:.8))
  if(s.seed>=lot&&a.used<a.area&&informed(t,p,id)){
   const effort=(a.pressure+curiosity*.45+skilled*.34+(poor?1.2:.22))*(t.dry?.41:1)
   const need=(a.used*1.55+s.ripe)<t.population*.87
   offer(id,'sow',effort*(hungry?.62:1)*(need?4.4:.34))
  }
 }
 if(!plan)return {mode:'search',name:'兽迹'}
 const s=a.sites[plan.id]
 if(plan.mode==='hunt'&&s.groups?.length)plan.track=s.groups[0]
 if(plan.mode==='sow'){s.seed-=lot;a.used++;plan.reserved=lot}
 return plan
}
export function returnSeed(t,q){
 const g=q?.source
 if(!g?.reserved)return
 const a=t.knowledge.land
 a.sites[g.id].seed+=g.reserved;a.used--;g.reserved=0
}
export function takeFood(t,p,q){
 const a=t.knowledge.land,y=report(t),g=q.source,{id,mode}=g
 if(mode==='search')return 0
 const d=foods[id],s=a.sites[id]
 if(mode==='hunt'){
  if(s.stock<1){rememberMeal(t,p,'没找到',d.name,0);return 0}
  const h=huntSkill(t,p)/100
  const chance=clamp(.85-d.escape+.35*h-.09*s.scared+(t.dry?-.07:0),.09,.96)
  p.life.hunting=Math.min(100,p.life.hunting+(p.trait===2?2.9:2.1))
  s.scared++;y.hunts++
  if(draw(t.seed,p.i*19661+(p.trips||0),849)>=chance){
   rememberMeal(t,p,'没猎到',d.name,0);return 0
  }
  s.stock--;reconcile(s);y.kills++;event(t,p,'hunt',id,1);depleted(t,p,id)
  return d.meat*(.82+.48*h)
 }
 if(d.grow)witness(t,p,id)
 if(mode==='sow'){
  if(!g.reserved)return 0
  const b=a.plots.find(x=>x.id===id&&x.day===t.day)
  if(b){b.count++;b.skill+=p.skills[0]/100}
  else a.plots.push({day:t.day,id,count:1,skill:p.skills[0]/100,vigor:0,by:{id:npcId(p),name:p.life?.name}})
  rememberMeal(t,p,'种过',d.name,1)
  g.reserved=0;y.sown++;event(t,p,'sow',id,1)
  return 0
 }
 const field=mode==='reap'?'ripe':'stock'
 const amount=Math.min(s[field],q.picked*(mode==='reap'?2.9+1.14*p.skills[0]/100:.9+.52*p.skills[0]/100))
 s[field]-=amount
 if(!amount)rememberMeal(t,p,'没采到',d.name,0)
 if(mode==='wild')depleted(t,p,id)
 return amount
}
export function bringFood(t,p,q){
 const g=q.source,{mode,id}=g
 if(!id||!q.picked)return 0
 const s=t.knowledge.land.sites[id],d=foods[id],y=report(t)
 let net=q.picked
 if(d.grow){
  // What fell along the way and what was saved for seed cannot also be eaten.
  const spill=mode==='wild'?net*.035:0
  s.shed+=spill;net-=spill
  const enough=t.food>t.population*.15
  const reserve=Math.min(Math.max(0,lot*(2+.6*t.population)-s.seed),net*(enough?.135:.045))
  s.seed+=reserve;y.seedKept+=reserve;net-=reserve
  witness(t,p,id)
 }
 return net
}
export function deliveredFood(t,p,q,amount){
 const {id,mode}=q.source,d=foods[id],y=report(t)
 const group=d.meat?'meat':mode==='reap'?'crop':'wild'
 rememberMeal(t,p,group==='meat'?'猎回':group==='crop'?'收成带回':'采回',d.name,amount)
 y[group]+=amount
 y.species[id]=(y.species[id]||0)+amount
 if(mode==='reap'){t.knowledge.land.sites[id].reaped+=amount;event(t,p,'reap',id,amount)}
}
export function closeLand(t,y){
 const a=t.knowledge.land
 if(!a)return
 const sites={}
 for(const id of ids){
  const s=a.sites[id]
  sites[id]={name:foods[id].name,stock:r(s.stock),refuge:s.refuge,...(foods[id].grow?{ripe:r(s.ripe),seed:r(s.seed)}:{})}
 }
 return {...y,woodCut:r(y.woodCut),timber:r(t.forest*a.woodScale),...Object.fromEntries(['wild','meat','crop','seedKept','seedEaten'].map(k=>[k,r(y[k])])),
  species:Object.fromEntries(Object.entries(y.species).map(([k,n])=>[k,r(n)])),sites,plots:a.used,moisture:r(a.moisture)}
}
export function activity(g){
 return ({sow:'播下',reap:'收割',hunt:'追猎',wild:'采集',search:'寻找'})[g.mode]+g.name
}
