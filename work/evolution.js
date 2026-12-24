// 主岛边界与静态建筑数据统一由 navigation.js 提供，保证选点与避障同源
import {SHORE,BUILDINGS,inland,isOpenSpot,clearNav} from './navigation.js'
export {inland}
import {mindFactor} from './education.js'
import {matchVolunteers} from './npcIntent.js'
const limits=SHORE.map(([x,y],i)=>{
 const [a,b]=SHORE[(i+1)%SHORE.length],len=Math.hypot(a-x,b-y)
 return {x,y,u:(b-y)/len,v:(x-a)/len}
});
export function rendezvous(x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y))return [-.14,.42];
 if(inland(x,y,.021))return [x,y];
 let dx=x+.14,dy=y-.42,f=1;
 for(const l of limits){
   const proj=dx*l.u+dy*l.v;
   if(proj<0)f=Math.min(f,((-.14-l.x)*l.u+(.42-l.y)*l.v-.022)/-proj)
 }
 return [-.14+dx*f,.42+dy*f]
}
const buildings=BUILDINGS;
function open(x,y){
 return isOpenSpot(x,y,.019)
}
// Uniformly spaced hexagonal array, sorted near-to-far. Unlike clamping each
// soldier to the coast, removing invalid slots does not stack them on a line.
const grid=[]
for(let j=-45;j<=45;j++)for(let i=-45;i<=45;i++){
 const a=i+(j%2)*.5,b=j*.8660254;
 grid.push([a,b,a*a+b*b])
}
grid.sort((a,b)=>a[2]-b[2])
export function formation(x,y,count,spacing){
 const slots=[],dx=spacing/Math.cos(y)
 for(const [a,b] of grid){
   let u=x+a*dx,v=y+b*spacing;
   if(!open(u,v))continue;
   slots.push([u,v]);if(slots.length===count)break
 }
 return slots
}
// Reuse a slot wherever possible; rebalancing should not move an entire field
// just because one villager went to a new job.
const stationCache=new Map()
export function positionWorkers(members,job,site){
 if(!members.length)return;
 const step=members.length<=65?.034:members.length<=160?.028:members.length<=285?.023:.019;
 const key=[site[0],site[1],step].join('/')
 if(!stationCache.has(key))stationCache.set(key,formation(...site,480,step))
 const slots=stationCache.get(key),occupied=new Set(),newcomers=[];
 for(const p of members){
   if(p.slotKey===key&&p.slot<members.length+3&&!occupied.has(p.slot))occupied.add(p.slot)
   else newcomers.push(p)
 }
 let i=0;
 for(const p of newcomers){
   while(occupied.has(i))i++;
   p.slotKey=key;p.slot=i;p.station=slots[i++];clearNav(p)
 }
}
export function rallyGroup(members,point){
 const slots=formation(...point,members.length,.032);
 slots.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 members.sort((a,b)=>a.x-b.x||a.y-b.y)
 members.forEach((p,k)=>{p.station=slots[k];p.spot=point;p.slotKey=null;clearNav(p)})
}
const weather=[
 ['mild','春生','草木复苏，粮木产量平稳',3],
 ['dry','旱季','收成减半，甘霖可解旱',3],
 ['rain','雨季','林木加速恢复，收成增加 15%',2],
 ['rich','丰年','收成增加 35%，适合扩建',3]
];
export function calendar(day){
 let i=(day-1)%11;
 for(const [id,name,detail,duration] of weather){
   if(i<duration)return {id,name,detail,days:duration-i};
   i-=duration
 }
}
export const customs=[
 ['稻作','采粮增加 12%'],['林护','林木恢复加快 50%'],['陶艺','营建效率提高 12%'],
 ['共生','献礼筹备提速 15%'],['初火','接纳献礼，形成文明传统']
];
export function customOf(relics){
 const best=Math.max(...relics);
 return !best?4:relics.filter(n=>n===best).length>1?3:relics.indexOf(best)
}
export const traits=['轻捷','耐劳','好学','坚韧','虔诚'];
export function ageFactor(p){
 const l=p?.life
 if(!l||!Number.isFinite(l.lifespan)||!Number.isFinite(l.age)||l.age<=60)return 1;
 const span=Math.max(1,l.lifespan-60),t=Math.min(1,(l.age-60)/span);
 return 1-.32*t;
}
export function efficiency(p,dry){
 const j=p.job;
 if(j<0||j>3)return 1;
 const base=.77+p.skills[j]*.0036+(j===p.preferred?.11:0)+(p.trait===1?.06:0)+
        (p.trait===3&&dry?.18:0)+(p.trait===4&&j===3?.17:0)
 return p.life?base*mindFactor(p)*ageFactor(p):base
}
// Reserve player-directed residents first. Free residents compete for the
// remaining positions, using aptitude, preference, and the cost of changing jobs.
export function allocate(people,weights,time,sites,npcStats){
 const quota=weights.map(w=>w*people.length/100),free=[];
 for(const p of people){
   if(p.until>time||p.outing||p.errand){if(p.job<4)quota[p.job]-=1}
   else{p.until=0;p.spot=null;free.push(p)}
 }
 let sum=quota.reduce((a,b)=>a+Math.max(0,b),0);
 let shares=quota.map(q=>Math.max(0,q)*free.length/(sum||1)),left=shares.map(Math.floor)
 for(let i=left.reduce((a,b)=>a+b,0);i<free.length;i++){
   let k=0;
   for(let j=1;j<4;j++)if(shares[j]-left[j]>shares[k]-left[k])k=j;
   left[k]++
 }
 let candidates=[];
 for(let p of free)for(let j=0;j<4;j++){
   if(!left[j])continue;
   const distance=Math.hypot(p.x-sites[j][0],p.y-sites[j][1]);
   let value=p.skills[j]+(p.preferred===j?19:0)+(p.job===j?28:0)+(p.trait===4&&j===3?16:0)-distance*16;
   candidates.push({p,j,value})
 }
 candidates.sort((a,b)=>b.value-a.value)
 const assigned=new Set();
 for(const {p,j} of candidates){
   if(left[j]&&!assigned.has(p)){if(p.job!==j&&!p.round?.cargo)p.carry=false;p.job=j;left[j]--;assigned.add(p)}
 }
 matchVolunteers(people,time,npcStats)
 const rows=[[],[],[],[],[]]
 for(const p of people)rows[p.job].push(p);
 for(let j=0;j<4;j++)positionWorkers(rows[j],j,sites[j])
 return rows.map(a=>a.length)
}
