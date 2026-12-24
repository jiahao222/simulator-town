import {draw} from './checks.js'
// Optional fauna use the same stock, hunt and reproduction rules as indigenous prey.
// Only these three species exist in an untouched starting valley.
export const fauna={
 hare:['野兔','Hare',16,.32,1.62,.19],roe:['狍鹿','Deer',9,.15,3.95,.43],boar:['野猪','Boar',6,.12,5.15,.58],
 fox:['赤狐','Fox',6,.13,1.94,.51,'hare'],bull:['野牛','Bull',7,.09,7.35,.63],
 horse:['野马','Horse',8,.11,5.1,.59],donkey:['野驴','Donkey',8,.13,3.85,.39],
 alpaca:['羊驼','Alpaca',9,.16,3.04,.26],wolf:['灰狼','Wolf',6,.14,2.71,.61,'roe']
}
export const animals=Object.fromEntries(Object.entries(fauna).map(([id,[name,model,capacity,renew,meat,escape,prey]],i)=>
 [id,{name,model,capacity,renew,meat,escape,prey,optional:i>=3,tags:['猎物','肉食',prey?'捕食者':'食草']}]))
export function releaseSpec(target){
 const m=typeof target==='string'&&/^([a-z]+)\.([1-9]\d{0,2})$/.exec(target)
 if(!m||!Object.hasOwn(animals,m[1]))return null
 return {id:m[1],n:Number(m[2])}
}
export function releasePlan(t,c){
 const a=t.knowledge.land,spec=releaseSpec(c.target)
 if(!a||!spec)return {ok:false,msg:'请在世界里选择要放生的动物'}
 const {id,n}=spec,[x,y]=c.path[0],d=animals[id]
 const price=t.knowledge.sandbox?0:Math.ceil(n*(d.meat>=5||d.prey?2:1))
 const remote=Math.hypot(x,y)>1120
 const effects=[{op:'introduce',species:id,count:n,at:[x,y]}]
 return {price,effects,msg:'赐福 · 放生'+d.name+' × '+n+(remote?' · 营地以外':''),apply(){
  const index=a.serial=(a.serial||0)+1
  const row={day:t.day,id,n,x,y,index,remote}
  const log=a.releases??=[]
  log.push(row);if(log.length>128)log.shift()
  if(remote){
   const sites=a.outlands??=[]
   sites.push({...row,stock:n,capacity:Math.max(n,d.capacity)})
  }else{
   const s=a.sites[id]
   s.stock+=n;s.capacity=Math.max(s.stock,s.capacity)
   const groups=s.groups??=[]
   groups.push({index,x,y,n})
   s.introduced=true
  }
 }}
}
export function reconcile(s){
 if(!s.groups)return
 let spare=s.stock
 for(let i=s.groups.length-1;i>=0;i--){
  const g=s.groups[i]
  g.n=Math.min(g.n,spare);spare-=g.n
  if(!g.n)s.groups.splice(i,1)
 }
}
export function graze(t){
 const a=t.knowledge.land
 if(!a.releases)return
 for(const [id,d] of Object.entries(animals)){
  const s=a.sites[id]
  if(!s.introduced||!s.stock)continue
  reconcile(s)
  if(d.prey){
   const victim=a.sites[d.prey]
   if(victim.stock>0&&draw(t.seed,t.day,1190+d.capacity)<Math.min(.8,s.stock*.12)){
    victim.stock--;reconcile(victim)
    s.taken=(s.taken||0)+1
   }else if(!victim.stock&&draw(t.seed,t.day,1290+d.capacity)<.19)s.stock--
  }else{
   const plants=[a.sites.berry,a.sites.oat,a.sites.pea].filter(p=>p.stock>0)
   const site=plants.sort((x,y)=>y.stock-x.stock)[0]
   if(site)site.stock=Math.max(0,site.stock-.065*s.stock)
   else if(t.dry&&draw(t.seed,t.day,1240+d.capacity)<.17)s.stock--
  }
  reconcile(s)
 }
 for(const g of a.outlands||[]){
  const d=animals[g.id]
  if(g.stock>=2&&g.stock<g.capacity&&draw(t.seed,t.day,1430+g.index)<d.renew)g.stock++
  if(g.stock&&t.dry&&draw(t.seed,t.day,1450+g.index)<.06)g.stock--
 }
 if(a.outlands)a.outlands=a.outlands.filter(x=>x.stock>0)
}
export function wildlifeView(t){
 const a=t.knowledge?.land
 if(!a)return []
 const result=[]
 const active={}
 for(const p of t.people){
  const q=p.round,g=q?.source
  if(g?.mode==='hunt'&&q.index<=2&&!p.pursuit&&!p.errand){
   const [x,y]=q.steps[0].at
   active[g.id]??={x:(y-.43)*5200,y:(x+.15)*5200,stalk:q.index>0,actor:p.life.id}
  }
 }
 function add(id,stock,index,x,y){
  if(!stock)return
  const d=animals[id]
  result.push({id,stock,index,x,y,baseX:x,baseY:y,model:d.model,...(active[id]&&index>=0?active[id]:{})})
  delete active[id]
 }
 for(const id of Object.keys(animals)){
  const s=a.sites[id]
  let left=s.stock
  for(const g of s.groups||[]){const n=Math.min(left,g.n);add(id,n,g.index,g.x,g.y);left-=n}
  const at=id==='hare'?[-405,-643]:id==='roe'?[704,240]:id==='boar'?[-648,447]:[306,661]
  add(id,left,0,...at)
 }
 for(const g of a.outlands||[])add(g.id,g.stock,-g.index,g.x,g.y)
 return result
}
