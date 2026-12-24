import {campPractice} from './practice.js'
import {meals,settleBodies} from './metabolism.js'
import {initLand,seasonal,activity} from './subsistence.js'
import {yearBoundary,foodTick} from './yearbook.js'
import {stepRound} from './routine.js'
import {npcId as residentKey} from './npcIntent.js'
import {stepCamp,localDuty} from './handWorld.js'
import {needForProgram} from './atoms.js'
import {consider,pursuitStep} from './pursuits.js'
// The simulation only knows longitude, latitude, time and quantities. It never waits for a model.
import {inCohort} from './worldEvent.js'
import {discoveryDay} from './discovery.js'
import {startAction,actionLabel,cancelAction,stepAction,workRate,SKILLS} from './actions.js'
import {newField,fieldDay,stepOuting,endOuting,fieldAction} from './field.js'
import {FACTIONS} from './factions.js'
import {ERAS,FOUNDING,ADVANCES,UNLOCKS,socialJobs,newSociety,availableBeds,rates,foundingPolicy,dawnInfo,advanceDawn,socialAct,socialSummary,buildShelter,socializeDay,milestone} from './society.js'
import {signal} from './customs.js'
import {newSanctum, enactRite, earnPower, logRite, pulse, mastery, boost, giftChoice, workOnItem, summary} from './sanctum.js'
import {harvest} from './worldItems.js'
import {rendezvous,rallyGroup,calendar,customs,traits,customOf,efficiency,ageFactor,allocate} from './evolution.js'
import {mindFactor} from './education.js'
import {initConflict,tickConflict,resolveConflict,setStrategy,conflictSnapshot} from './conflict.js'
import {safeSpawn,safeDelivery,stepResident,clearNav,atRest} from './navigation.js'
import {completedEffect} from './workspec.js'
import {newFamily,registerAdult,familyDay,familySummary} from './family.js'
import {recordArrivals} from './migration.js'
import {startProject,tickConstruction,stepProjectWorker,finishConstruction,projectDest,projectProfileAction,onPlayerDirect,shieldProjectWorkers,restoreProjectWorkers,divineBonus,foodMultiplier,defenseMitigation} from './construction.js'
export const sites=[[-.60,.32],[-.12,.77],[.29,.34],[-.12,.19],[-.14,.42]];
const dawnSites=[[-.223,.34],[-.075,.493],[-.153,.388],[-.12,.19],sites[4]]
const gathering=[dawnSites,[dawnSites[0],dawnSites[1],[-.125,.497],dawnSites[3],sites[4]],[dawnSites[0],dawnSites[1],[-.214,.418],dawnSites[3],sites[4]],[dawnSites[0],dawnSites[1],[-.125,.497],[-.161,.379],sites[4]]]
export const jobs=['采粮','伐木','营建','供奉','集结'];
export const stages=['篝火营地','梯田聚落','木工村庄','风车小镇','高地城邦','北境王城'];
export const upgrades=['开垦梯田','建造木工坊','竖起风车','扩建城墙','筑起王庭','开辟新街区'];
export const levels=[0,95,250,510,900,1440];
export const effects=['收成提高 25%','伐木提高 30%','收成再提高 35%','建造效率提高 40%','神力恢复加倍','新居民迁入'];
export const powers=['甘霖','巧工','召民','雷霆'];
export const costs=[5,7,10,9];
export const rites=[0,1,2,4],ranks=['火种守护者','密林守望者','海潮之主','风暴之王'];
export const gifts=['金谷穗','长明木','彩陶轮'];
export const bonus=['甘霖持续时间 +2 秒','巧工持续时间 +2 秒','每次召民多来 2 人'];
export const maxPop=480;
export const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
export const names=['艾达','埃里克','芬恩','芙蕾雅','奥拉夫','伊芙','罗恩','希尔达','莱夫','妮娅','托尔文','英格','布琳','奥斯卡','兰德','莉芙'];
export function personName(i){return names[i%names.length]+' · '+String(i+1).padStart(3,'0')}
export function validPlan(p){
 return p&&typeof p.goal==='string'&&p.goal.trim().length>0&&p.goal.length<=36&&Array.isArray(p.days)&&p.days.length===3&&
 p.days.every(a=>Array.isArray(a)&&a.length===4&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&a.reduce((a,b)=>a+b,0)===100)
}
export class Tribe{
 constructor(seed=763,mode='classic',withFamily=true,withLineage=true){
 this.seed=Number.isFinite(Number(seed))?Number(seed)>>>0:763;
 Object.assign(this,{people:[],time:0,day:1,wood:26,food:59,build:0,level:0,tier:0,power:12,cap:24,
   buff:[0,0],relic:[0,0,0],stock:[0,0,0],ritual:0,pending:null,returned:-1,accepted:0,logs:[],plan:null,
   goal:'',workers:[0,0,0,0,0],needs:[0,0,0,0],r:rng(this.seed),emit:()=>{},shortage:false,
   season:calendar(1),forest:88,protect:false,custom:4,projects:[]});
 this.sanctum=newSanctum()
 if(mode==='origins'){
  Object.assign(this,{society:newSociety(this.seed),field:newField(),food:3,wood:0,power:0,cap:12})
  if(withFamily)this.family=newFamily(withLineage)
  const s=this.sanctum
  for(const k in s.bag)s.flow.initial[k]=s.bag[k]=0
  s.items=[];s.nextId=1
 }
 this.add(this.society?8:80,null,'先民');initConflict(this);this.lastSmite=null;
 this.log(this.society?FACTIONS[this.society.player].name+'的八名游猎者在岩下露宿。你是守护神「'+FACTIONS[this.society.player].god+'」。':'八十人沿海岸扎营，生起第一堆火。');this.redistribute();
 if(!this.society)for(let p of this.people){let t=this.dest(p);p.x=t[0];p.y=t[1]}
 this.tick(0)
 }
 log(msg){this.logs.unshift({d:this.day,msg});this.logs.length=Math.min(36,this.logs.length)}
 add(count,child=null,origin='山口'){
 let n=Math.min(count,maxPop-this.people.length,this.people.length||!this.society?availableBeds(this):8)
 const adults=[]
 for(let k=0;k<n;k++){
 let i=this.people.length,phi=i*2.39996,u=Math.sqrt(.05+.95*this.r()),a=Math.cos(phi)*u,b=Math.sin(phi)*u;
 const preferred=Math.floor(this.r()*4),trait=Math.floor(this.r()*5);
 const skills=[0,1,2,3].map(j=>(j===preferred?36:8)+this.r()*18);
 const [sx,sy]=this.society&&!this.level?safeSpawn(-.158+a*.088,.413+b*.08,i):safeSpawn(-.15+a*.15,.42+b*.15,i);
 const p={i,...(this.society?{clan:this.society.player}:{}),x:sx,y:sy,job:-1,until:0,a,b,home:phi,walk:false,ang:phi,spot:null,
   preferred,trait,skills,slotKey:null,station:null,carry:false,delivery:null,nextTrip:this.time+1+(i*7.37)%27,
   buildId:0,haulLog:false,buildAux:0,buildLoad:0,buildState:null,buildSource:null,
   navNext:-1,navEnd:-1,navGx:NaN,navGy:NaN}
 this.people.push(p)
 const inherited=k===0?child:null
 if(this.family)registerAdult(this,p,inherited,origin)
 if(!inherited&&origin!=='先民'&&this.family?.lineage===true&&p.life)adults.push(p)
 }
 if(adults.length)recordArrivals(this,adults,origin)
 return n
 }
 get stageName(){if(this.level===2&&this.knowledge?.land?.practice&&!this.knowledge.land.practice.farmed)return '采猎村社'
 return this.level===2&&this.knowledge?.land&&!Object.values(this.knowledge.land.sites).some(v=>v.reaped>0)?'采猎村社':(this.society?ERAS:stages)[this.level]}
 get upgradeName(){return (this.society?ADVANCES:upgrades)[this.level]}
 get upgradeEffect(){return (this.society?UNLOCKS:effects)[this.level]}
 get dawnInfo(){return dawnInfo(this)}
 get wild(){return !!this.society&&!this.level&&this.society.dawn<3}
 get jobNames(){if(!this.society)return jobs
 const names=socialJobs(this.level,this.society.dawn)
 if(this.knowledge?.land){const a=this.knowledge.land;names[0]=(a.practice?a.practice.farmed:Object.values(a.sites).some(s=>s.reaped>0))?'耕猎':'采猎';if(a.practice&&this.wild)names[2]='摸索'}
 return names}
 get jobSites(){return this.society&&this.level===0?gathering[this.society.dawn]:sites}
 get next(){const ls=this.society?FOUNDING:levels;return this.level<5?ls[this.level+1]:ls[5]+500*(1+this.tier)}
 get progress(){const base=(this.society?FOUNDING:levels)[this.level];return (this.build-base-500*this.tier)/(this.next-base-500*this.tier)}
 get cost(){return this.society&&this.level<2?3+this.level*3:10+2*this.level}
 get need(){return this.society&&this.level<2?8+this.level*8:(50+this.level*6)}
 get count(){return this.people.length}
 get population(){return this.count+(this.family?this.family.children.length:0)}
 get divinity(){return this.accepted+(this.knowledge?.realm?.devotion?0:2*this.war.bossKills)}
 get rank(){return rites.filter(n=>n<=this.divinity).length}
 get rankTitle(){return ranks[this.rank-1]}
 unlocked(id){return !this.wild&&Number.isInteger(id)&&id>=0&&id<rites.length&&this.divinity>=rites[id]}
 get cooldown(){return this.lastSmite?Math.max(0,2-(this.time-this.lastSmite.at)):0}
 canCast(id){
 if(this.knowledge?.sandbox&&[0,1,2].includes(id))return true
 if(!this.unlocked(id)||this.power<costs[id])return false
 if(id===3)return this.war.focus!=null&&this.cooldown<1e-6
 return id===2?this.summoned>0&&this.count<maxPop:this.buff[id]<=0
 }
 ascension(before){
 if(this.rank<=before)return
 const msg='晋为「'+this.rankTitle+'」 · 获得权能「'+powers.slice(before,this.rank).join('、')+'」'
 this.log(msg);this.emit(msg,10)
 }
 warTarget(){
  const u=this.war.units.find(u=>u.id===this.war.focus)
  if(u)return u
  if(!this.society)return {x:-.92,y:.26,name:'烬旗部营地'}
  const rivals=this.society.rivals,r=rivals.find(r=>r.id===this.war.attacker)||rivals.find(r=>r.raidReady)||rivals[0]
  return {x:r.x,y:r.y,name:FACTIONS[r.id].name+'营地'}
 }
 strategy(action){
 if(this.society&&this.level<2)return {ok:false,msg:'农耕村社时期才会接触邻族。'}
 if(!['guard','hunt','parley'].includes(action))return {ok:false,msg:'无此战令。'}
 const result=resolveConflict(this,action)
 if(result.ok){this.redistribute();this.emit(result.msg,8,result)}
 return result
 }
 get income(){return this.knowledge?.realm?.devotion||this.wild?0:(this.level>=5?1.2:.6)+divineBonus(this)+.05*mastery(this)+(this.society?.settled[4]===1?.45:0)}
 govern(c){return socialAct(this,c)}
 rite(cmd){return enactRite(this,cmd)}
 get policyId(){return this.plan?.initiative?.policy||'none'}
 get summoned(){const n=12+2*this.relic[2];return this.society?Math.min(availableBeds(this),n):n}
 get free(){return this.people.filter(p=>p.until<=this.time).length}
 get tradition(){if(this.knowledge?.land?.practice&&this.custom===0)return '分享食物';return customs[this.custom][0]}
 get traditionDetail(){return customs[this.custom][1]}
 get dry(){return this.season.id==='dry'&&this.buff[0]<=0}
 nameOf(i){const p=this.people[i];return p?.life?.name??personName(i)}
 profile(i){
 const p=this.people[i];if(!p)return null;
 const early=this.society&&this.level<2
 const action=p.round?.source?(p.round.cargo?'运回'+p.round.source.name:activity(p.round.source)):p.carry?[early?'带回食物':'运粮回村','运送木材',early?'运送茅草':'送回陶器','迎接族人'][p.job]:p.walk?'赶往'+this.jobNames[p.job]+'地点':[
   this.knowledge?.land?.practice?'寻觅食物':early?(this.level?'照料野麦':'沿河采集'):this.buff[0]>0?'雨中抢收':this.dry?'照料旱田':'收割谷物',
   this.protect||early?'采集枯枝':'砍伐林木',this.society?.expansion?'搭建新住处':this.wood<.1?'等待木料':this.dawnInfo?.title??this.upgradeName,
   this.pending?'守护祭品':'筹备献礼','原地待命'][p.job]
 const special=this.sanctum.smith===p.i&&p.job===2&&!p.buildId&&this.sanctum.queue.length?'制器 · '+this.sanctum.queue[0].name:projectProfileAction(this,p)
 return {name:p.life?.name??personName(i),...(p.life?{life:p.life}:{}),trait:traits[p.trait],preferred:this.jobNames[p.preferred],task:p.errand?SKILLS[p.errand.job]:this.jobNames[p.job],...(this.society?{clan:FACTIONS[p.clan].name}:{}),
   action:p.errand?actionLabel(p):p.outing?fieldAction(this,p):!special&&p.defending?'抵御'+(this.war.units.find(u=>u.id===p.targetId)?.name||'来敌'):(special??action),skill:Math.floor(p.skills[p.errand?.job??p.job]??p.skills[p.preferred]),efficiency:Math.round((p.errand?workRate(p,p.errand.job):efficiency(p,this.dry))*100*(p.graceUntil>this.time?1.5:1))}
 }
 rallyPoint(x,y){return rendezvous(x,y)}
 dest(p){
 if(p.errand)return p.errand.dest
 if(p.outing){const n=this.field.nodes.find(n=>n.id===p.outing);return p.carry?p.delivery:[n.x,n.y]}
 if(p.buildId){const d=projectDest(this,p);if(d)return d}
 if(p.carry)return p.delivery;
 const c=p.station||sites[p.job]||sites[4],phase=this.time*.86+p.home;
 if(p.job===4)return c;
 return [c[0]+Math.sin(phase)*.004,c[1]+Math.cos(phase)*.003]
 }
 direct(ids,job,spot=null){
 if(!ids.size||!Number.isInteger(job)||job<-1||job>4)return;
 if(job===3&&(this.wild||this.pending||this.ritual>=this.need))return;
 let members=Array.from(ids,i=>this.people[i]).filter(Boolean);if(!members.length)return;
 if(this.field){
   this.field.revision=(this.field.revision||0)+1
   if(members.some(p=>p.outing))endOuting(this)
 }
 for(const p of members)if(p.errand)cancelAction(this,p)
 this.beforeNpcOrder?.(members)
 onPlayerDirect(this,members)
 for(let p of members){if(p.npcIntent)delete p.npcIntent;p.until=job<0?0:this.time+18;p.spot=null;p.carry=false;clearNav(p);p.total=members.length;if(job>=0)p.job=job}
 if(job===4)rallyGroup(members,this.rallyPoint(...(spot||sites[4])));
 this.log(members.length+' 人'+(job<0?'恢复自主分工。':'收到指引，前往'+this.jobNames[job]+'。'));this.redistribute()
 }
 buildProject(bp){return startProject(this,bp)}
 policy(){
 if(!this.wild&&!this.pending&&this.ritual>=this.need){
   if(this.food<this.cost+5)return ['礼仪已备，采粮补足祭品',[75,25,0,0]];
   if(this.wood<4)return ['礼仪已备，采木补足祭品',[45,55,0,0]];
 }
 if(this.society){const policy=foundingPolicy(this);if(policy)return policy}
 if(this.food<this.count*.38)return ['先填饱肚子，再恢复营建',[62,18,14,6]];
 if(this.plan&&this.day-this.plan.start<3)return [this.plan.goal,this.plan.days[this.day-this.plan.start]];
 if(this.dry&&this.food<this.count*1.35)return ['旱季减产，增派人手保粮',[52,17,20,11]];
 if(this.wood<12)return ['木料告急，先补足林场人手',[32,43,19,6]];
 if(this.protect)return ['林木稀疏，暂缓采伐让树苗生长',[40,6,40,14]];
 if(this.buff[0]>0)return ['趁雨水充足，集中采收',[48,15,23,14]];
 if(this.buff[1]>0)return ['抓紧工期，增派营建人手',[24,20,47,9]];
 if(this.pending)return ['祭礼已备，继续扩建聚落',[33,25,42,0]];
 if(this.season.id==='rich')return ['丰收在望，多留人手营建',[23,23,39,15]];
 if(this.power<9||this.accepted===0)return ['备足口粮，向神明献礼',[35,22,25,18]];
 return ['积攒木材，推进'+this.upgradeName,[32,22,34,12]]
 }
 redistribute(){
 let [goal,weights]=this.policy();
 if(this.wild||this.pending||this.ritual>=this.need){
   // Once the ceremony is complete, no villager can make a second offering
   // until the first is accepted or returned. Preserve all unrelated orders.
   for(const p of this.people)if(p.job===3)p.until=0;
   weights=[weights[0]+weights[3],weights[1],weights[2],0];
 }
 this.goal=goal;this.needs=weights;
 const shield=shieldProjectWorkers(this);
 this.workers=allocate(this.people,weights,this.time,this.jobSites,this.npcStatus);
 restoreProjectWorkers(shield)
 }
 snapshot(){
 const skill=[0,0,0,0],availableSkill=[0,0,0,0],directed=[0,0,0,0,0]
 for(const p of this.people){
   if(p.until>this.time)directed[p.job]++
   if(p.job<4)skill[p.job]+=p.skills[p.job]
   for(let j=0;j<4;j++)availableSkill[j]+=p.skills[j]
 }
 return {seed:this.seed,day:this.day,sanctum:summary(this),stage:this.stageName,next:this.upgradeName,...(this.society?{society:socialSummary(this)}:{}),...(this.family?{family:familySummary(this)}:{}),remaining:Math.ceil(this.next-this.build),
 jobs:this.jobNames.slice(),workers:this.workers.slice(),directed,
 skillByJob:skill.map((s,j)=>this.workers[j]?Math.round(100*s/this.workers[j])/100:null),
 skillPopulation:availableSkill.map(s=>Math.round(100*s/Math.max(1,this.count))/100),
 progressPercent:Math.floor(this.progress*100),offeringsAccepted:this.accepted,
 rank:this.wild?0:this.rank,divinity:this.divinity,unlockedPowers:powers.slice(0,this.wild?0:this.rank),war:conflictSnapshot(this),
 relics:this.relic.slice(),ritualPercent:Math.floor(this.ritual*100/this.need),protectingForest:this.protect,
 population:this.count,available:this.free,food:Math.floor(this.food),wood:Math.floor(this.wood),
 power:Math.floor(this.power),capacity:this.cap,offeringWaiting:!!this.pending,blessingsInSeconds:this.buff.map(Math.ceil),
 season:this.season,forestPercent:Math.round(this.forest),tradition:this.tradition+' · '+this.traditionDetail,
 events:this.logs.slice(0,4).map(l=>l.msg)}
 }
 adopt(plan){if(!validPlan(plan))return false;
 if(this.society&&plan.enemy){plan={...plan};delete plan.enemy}
 this.plan={...plan,start:this.day};this.log('议事决定 · '+plan.goal);
 if(this.policyId!=='none')this.log('村民推行「'+plan.initiative.name+'」。')
 if(plan.vote&&this.society?.issue?.id===plan.vote.id)socialAct(this,{op:'vote',id:plan.vote.id,choice:plan.vote.choice},'议事会')
 if((plan.stance||plan.enemy)&&(!this.society||this.level>=2)){
 const result=setStrategy(this,plan.stance,plan.enemy)
 if(!result.ok&&plan.stance)this.log(result.msg)
 }
 this.redistribute();return true}
 miracle(id){
 if(!this.canCast(id))return false
 const cost=this.knowledge?.sandbox&&id!==3?0:costs[id]
 this.power-=cost;
 if(id===3){
 const old=this.rank,hit=resolveConflict(this,'smite')
 if(!hit.ok){this.power+=costs[id];return false}
 this.sanctum.spent+=costs[id];pulse(this,'cast','fire')
 this.lastSmite={x:hit.x,y:hit.y,at:this.time,id:1+(this.lastSmite?.id||0)}
 this.emit(hit.msg,9,hit);this.ascension(old);return true
 }
 this.sanctum.spent+=cost;pulse(this,'cast',['water','fire','wind'][id])
 if(id<2)this.buff[id]=12+2*this.relic[id];
 let msg=id===0?'甘霖落下，采粮效率翻倍。':id===1?'巧工降临，营建提速、木耗减半。':this.add(this.summoned,null,'神谕')+' 位新居民应召而来。';
 this.log(msg);this.redistribute();this.emit(msg,id);return true
 }
 answer(yes){
 let g=this.pending;if(!g)return;this.pending=null;const old=this.rank;
 let msg;if(yes){this.accepted++;this.relic[g.kind]++;this.cap+=g.inc;
 const gained=earnPower(this,g.gain,'offering')
 pulse(this,'offer',['water','wood','earth'][g.kind]);this.sanctum.pulse.gift=g.kind;logRite(this,'accept',{...g,gained})
 msg=gifts[g.kind]+(this.society&&this.level<3?'献于火前':'入殿')+'，神力 +'+gained+'，上限 +'+g.inc+'。';this.returned=-1
 let before=this.custom;this.custom=customOf(this.relic);
 if(this.custom!==before)this.log('形成'+this.tradition+'传统，'+this.traditionDetail+'。')}
 else{this.food+=g.food;this.wood+=g.wood;this.returned=g.kind;logRite(this,'return',{...g});
 let n=this.add(4,null,'火塘');msg='祭物分还各家'+(n?'，吸引 '+n+' 人定居':'')+'。'}
 signal(this,yes?'offer':'refund')
 this.log(msg);this.emit(msg,yes?3:4);this.redistribute();this.ascension(old)
 }
 tick(dt){
 if(!Number.isFinite(dt)||dt<0)return;
 if(dt>.2){let n=Math.ceil(dt/.125);for(let i=0;i<n;i++)this.tick(dt/n);return}
 this.time+=dt;
 // 1e-6 宽容度吸收长局累加 1/30 秒产生的浮点误差，避免日界提前一步触发
 let d=1+Math.floor((this.time+1e-6)/6),expired=false
 if(d!==this.day)settleBodies(this)
 if(this.knowledge?.realm?.rounds&&!this.knowledge.land)initLand(this)
 if(d!==this.day||this.knowledge?.realm&&!this.knowledge.yearbook)yearBoundary(this,d)
 if(d!==this.day){this.day=d;let old=this.season.id;this.season=calendar(d);
 if(old!==this.season.id)this.log(this.season.name+'到来，'+this.season.detail+'。')
 if(this.forest<40&&!this.protect){this.protect=true;this.log('林场稀疏，采伐效率下降。')}
 if(this.protect&&this.forest>60){this.protect=false;this.log('林木恢复，重新开放林场。')}
 if(this.society){if(this.family)familyDay(this);socializeDay(this);fieldDay(this);seasonal(this)
  if(this.knowledge){
   signal(this,'dawn')
   const cmd=discoveryDay(this)
   if(cmd)startAction(this,cmd)
  }
 }
 else if(this.food>this.count*.42&&this.wood>3&&this.policyId!=='rations'){let n=this.add(2+this.level);this.food-=n*.6}
 if(this.plan&&d-this.plan.start>=3)this.plan=null;
 this.redistribute()}
 if(this.knowledge?.hands)stepCamp(this,dt)
 if(this.knowledge?.realm&&dt>0){
  const plan=consider(this)
  if(plan)startAction(this,plan)
 }
 if(this.knowledge?.artifacts?.length){
  const intent=needForProgram(this)
  if(intent)startAction(this,intent)
 }
 tickConstruction(this,dt)
 const f=this.society?rates(this):null
 let w=[0,0,0,0,0],dry=this.dry,smithWork=0,returnedBranches=0;
 const wind=1+boost(this,'wind'),forge=1+boost(this,'fire')
 const wild=this.wild, people=this.people, society=this.society, sanctum=this.sanctum
 const now=this.time, food=this.food, woodNow=this.wood, count=people.length
 const policyId=this.policyId, pending=this.pending, queueLen=sanctum.queue.length
 const societyMul=society?1+Math.min(.1,Math.max(-.12,(society.trust-60)*.0025)):1
 const policyMul=policyId==='apprentice'?2:1, skillMul=f?.skill??1
 const incident=this.knowledge?.event,shortage=this.knowledge?.shortage??1
 const gale=this.knowledge?.hands?.gale,resist=this.knowledge?.hands?.ward?.resist??1
 const phaseBase=now*.86
 let experimenter=null
 const rounds=this.knowledge?.realm?.rounds
 const journal=rounds?{food:0,wood:0,forest:0,training:policyMul*skillMul}:null
 const climate=dry?.5:this.season.id==='rich'?1.35:this.season.id==='rain'?1.15:1
 const foodRate=.325*(1+(this.level>=1?.25:0)+(this.level>=3?.35:0))*(this.buff[0]>0?2:1)*climate*(this.custom===0?1.12:1)*foodMultiplier(this)*(f?.grain??1)*(wild?.73:1)
 // The old work-rate averaged travel and harvest. Separate productive time
 // at the patch from travel, lifting and unloading. No output on the road.
 const batchRates=rounds?[
  1.68*(this.buff[0]>0?1.55:1)*(dry?.79:this.season.id==='rich'?1.19:1)*(this.custom===0?1.12:1)*foodMultiplier(this)*(f?.grain??1)*.34,
  (wild?.167:.235)*(this.level?3.0:1.29)*clamp(.19+this.forest*.018,.19,1)*(f?.wood??1)*(policyId==='conserve'?.56:1)*(wild?1:(1+completedEffect(this,'timber'))*(this.level>=2?1.3:1))
 ]:null
 sanctum.smith=null
 for(let p of people){
 if(p.until>0&&p.until<=this.time+1e-8){p.until=0;expired=true}
 const affected=incident&&inCohort(incident,p)
 const pace=gale?.actors.includes(residentKey(p))?gale.factor:1
 const help=p.social?.help
 const effortFactor=(help?.until>now&&help.skill===p.job?(help.multiplier??1.2):1)*shortage*(affected?1-(1-incident.work)*resist:1)*(p.graceUntil>now?1.5:1)
 const stride=dt*wind*pace*(affected?1-(1-incident.travel)*resist:1)
 if(this.knowledge?.hands&&localDuty(this,p,dt*effortFactor,stride*(.19+.016*(p.i%4))*(p.trait===0?1.18:1)))continue
 if(p.pursuit&&pursuitStep(this,p,dt,stride*(.19+.016*(p.i%4))))continue
 if(p.errand){stepAction(this,p,dt*effortFactor,stride*(.19+.016*(p.i%4))*(p.trait===0?1.18:1));continue}
 if(p.outing){stepOuting(this,p,dt*effortFactor,stride*(.19+.016*(p.i%4))*(p.trait===0?1.18:1));continue}
 if(p.buildId&&stepProjectWorker(this,p,dt*effortFactor))continue
 if(rounds&&(p.round||p.job<2)&&!p.buildId&&!p.buildAux&&!p.defending&&!p.stagger&&p.job!==4){
  const speed=stride*(.19+.016*(p.i%4))*(p.trait===0?1.18:1)
  if(stepRound(this,p,dt,speed,efficiency(p,dry)*societyMul*effortFactor,batchRates,journal))continue
 }
 // A forager keeps a partly filled pack when redirected. Only a completed trip feeds the fire.
 if(!p.carry&&p.branches>0&&!p.buildId&&(!p.until||p.job===1)&&(p.job!==1||!wild||p.branches>=.63)){
  p.carry=true;p.delivery=safeDelivery(p);clearNav(p)
 }
 const job=p.job
 let x,y,hasDest=false
 if(p.buildId){const d=projectDest(this,p);if(d){x=d[0];y=d[1];hasDest=true}}
 if(!hasDest){
  if(p.carry){x=p.delivery[0];y=p.delivery[1]}
  else if(job===4){const c=p.station||sites[4];x=c[0];y=c[1]}
  else{const c=p.station||sites[job]||sites[4],phase=phaseBase+p.home;x=c[0]+Math.sin(phase)*.004;y=c[1]+Math.cos(phase)*.003}
 }
 const dx=x-p.x,dy=y-p.y,preLen=Math.hypot(dx,dy)
 let len
 if(!p.carry&&job<4&&atRest(p,x,y,preLen)) len=preLen
 else{
  const step=stride*(.19+.016*(p.i%4))*(p.trait===0?1.18:1)
  const movingToGoal=p.carry?preLen>=.012:job===4?preLen>.012:preLen>=.035
  // 确定性绕行避障推进：按实际位移更新朝向，杜绝穿墙与原地滑步
  len=stepResident(p,x,y,step,movingToGoal,preLen)
 }
 if(p.carry){
   if(len<.012){
     if(p.branches>0){returnedBranches+=p.branches;p.branches=0;society.hauls++}
     p.carry=false;clearNav(p);
     let bx,by,hasBack=false
     if(p.buildId){const d=projectDest(this,p);if(d){bx=d[0];by=d[1];hasBack=true}}
     if(!hasBack){
      const c=p.station||sites[job]||sites[4]
      if(job===4){bx=c[0];by=c[1]}else{const phase=phaseBase+p.home;bx=c[0]+Math.sin(phase)*.004;by=c[1]+Math.cos(phase)*.003}
     }
     p.walk=Math.hypot(bx-p.x,by-p.y)>=.035
   }else{
     p.walk=true
   }
   continue
 }
 if(job===4){
   p.walk=len>.012;
   continue
 }
 if(len<.035){
   if(!rounds&&!wild&&!p.until&&now>=p.nextTrip&&food>count*.29){
     p.carry=true;p.delivery=safeDelivery(p);clearNav(p);
     p.nextTrip=now+25+(p.i%10);
     p.walk=true;
     p.ang=Math.atan2(p.delivery[0]-p.x,-(p.delivery[1]-p.y));
     continue
   }
   p.walk=false;
   let baseEffort=1
   if(job>=0&&job<=3){
    baseEffort=.77+p.skills[job]*.0036+(job===p.preferred?.11:0)+(p.trait===1?.06:0)+
      (p.trait===3&&dry?.18:0)+(p.trait===4&&job===3?.17:0)
    if(p.life)baseEffort*=mindFactor(p)*ageFactor(p)
   }
   const effort=baseEffort*societyMul*effortFactor
   if(job===2&&this.knowledge?.land?.practice&&(!experimenter||(p.i+this.day)%people.length<(experimenter.i+this.day)%people.length))experimenter=p
   if(!rounds&&wild&&job===1){
    const sticks=effort*.167*dt*clamp(.19+this.forest*.018,.19,1)*f.wood*(policyId==='conserve'?.56:1)
    p.branches=(p.branches||0)+sticks
   }
   if(job===2&&!p.buildId&&queueLen&&sanctum.smith===null){
     sanctum.smith=p.i;smithWork=effort
   }else w[job]+=effort;
   if((job!==3||!pending)&&(job!==2||woodNow>.01))
      p.skills[job]=Math.min(100,p.skills[job]+dt*(p.trait===2?1.03:.67)*policyMul*skillMul)
 }else{
   p.walk=true
 }
 }
 if(expired)this.redistribute()
 finishConstruction(this)
 if(smithWork>0)workOnItem(this,dt,smithWork*forge*(f?.craft??1)*(this.buff[1]>0?1.52:1))
 let growth=(dry?.13:this.season.id==='rain'?2.15:.66)+(this.buff[0]>0?1.6:0)+(f?.forest??0);
 if(this.policyId==='conserve'){growth+=.65;w[1]*=.56}
 if(this.policyId==='apprentice')w[2]*=.74
 if(this.policyId==='festival')w[3]*=1.6
 if(rounds&&dt>0)w[1]=journal.forest/dt*(this.policyId==='conserve'?.56:1)
 if(rounds&&this.knowledge.land){
  this.forest=Math.max(0,this.forest-journal.forest/this.knowledge.land.woodScale)
  this.knowledge.yearbook.stores.land.woodCut+=journal.forest
 }else this.forest=clamp(this.forest+dt*(growth*(this.custom===1?1.5:1)-w[1]*4.5/Math.max(1,this.count)),0,100);
 const childCount=this.population-this.count
 let grain=rounds?journal.food:w[0]*foodRate*dt,
 wood=rounds?journal.wood:(wild?0:w[1])*.235*(1+completedEffect(this,"timber"))*(this.level>=2?1.3:1)*dt*clamp(.19+this.forest*.018,.19,1)*(f?.wood??1)+returnedBranches;
 const allowance=(f?.food??1)*(this.policyId==='rations'?.72:this.policyId==='festival'?1.24:1)
 const ration=rounds?meals(this,dt,grain,allowance):(this.count+childCount*.32)*.077*dt*allowance
 if(this.knowledge?.yearbook)foodTick(this,grain,ration)
 this.food=clamp(this.food+grain-ration,0,9999);this.wood=Math.min(9999,this.wood+wood);
 let woodCost=this.buff[1]>0?.5:1;
 let labor=w[2]*.115*dt*(this.knowledge?.hands?.fire===0?.48:1)
 if(this.society)labor=buildShelter(this,labor*2.36)/2.36
 const burnable=this.knowledge?.hands?.fire===0&&!this.knowledge?.land?.practice?Math.max(0,this.wood-1):this.wood
 let h=this.society&&this.build>=this.next?0:Math.min(burnable/woodCost,labor);
 this.wood=Math.max(0,this.wood-h*woodCost);
 if(experimenter)campPractice(this,experimenter,h*woodCost)
 let work=h*2.36*forge*(f?.craft??1)*(1+completedEffect(this,"craft"))*(this.buff[1]>0?2.5:1)*(this.level>=4?1.4:1)*(this.food<1?.28:1)*(this.custom===2?1.12:1);
 this.build+=work;
 if(this.society){
  this.build=Math.min(this.next,this.build)
  if(wild)advanceDawn(this)
  const a=this.society.activity
  a[0]+=grain;a[1]+=wood;a[2]+=work+smithWork*dt;a[3]+=w[3]*dt
  if(this.food<.1)this.society.hungry+=dt
 }
 this.stock[0]+=grain;this.stock[1]+=wood*2.05;this.stock[2]+=work*.85
 harvest(this,grain,wood,work)
 earnPower(this,dt*this.income/6)
 this.buff=this.buff.map(s=>Math.max(0,s-dt))
 if(this.society)milestone(this)
 else if(this.build>=this.next){
 let j=this.level;if(j<5)this.level++;else{this.tier++;this.add(6)}
 let msg=upgrades[j]+'完成，'+effects[j]+'。';this.log(msg);this.emit(msg,5);this.redistribute()
 }
 if(!this.pending&&!this.wild){
 const wasReady=this.ritual>=this.need;
 this.ritual=Math.min(this.need,this.ritual+w[3]*.31*dt*(f?.ritual??1)*(this.custom===3?1.15:1))
 if(this.ritual>=this.need&&this.food>=this.cost+5&&this.wood>=4){
 let scores=this.stock.map((s,i)=>i===this.returned?-1:s/(1+this.relic[i]*.32));
 let kind=giftChoice(this,scores);this.food-=this.cost;this.wood-=4;
 this.pending={kind,food:this.cost,wood:4,inc:4+this.level,gain:8+this.level*2};
 this.sanctum.issued++;this.sanctum.vow='auto';logRite(this,'prepare',{...this.pending})
 this.ritual=0;this.stock=[0,0,0];this.log('族人将'+gifts[kind]+'送上祭坛。');this.emit('新的献礼 · '+gifts[kind],6);this.redistribute()
 }else if(!wasReady&&this.ritual>=this.need){
   this.log('祭仪已毕，族人回去采集祭品所需的粮木。');this.redistribute()
 }}
 if(dt>0){
 const old=this.rank,kills=this.war.bossKills,wave=this.war.wave
 const defense=defenseMitigation(this),base=defense+(1-defense)*boost(this,'earth'),mitigation=base+(1-base)*(f?.defense??0)
 const beforeDef=mitigation>0?{integrity:this.war.integrity,food:this.food,wood:this.wood,damageTaken:this.war.damageTaken,lostFood:this.war.lostFood,lostWood:this.war.lostWood}:null
 tickConflict(this,dt)
 if(beforeDef){
  const lostI=Math.max(0,beforeDef.integrity-this.war.integrity)
  if(lostI>0){const back=lostI*mitigation;this.war.integrity=Math.min(100,this.war.integrity+back);this.war.damageTaken=Math.max(0,this.war.damageTaken-back)}
  const lostF=Math.max(0,beforeDef.food-this.food)
  if(lostF>0){const back=lostF*mitigation;this.food=Math.min(9999,this.food+back);this.war.lostFood=Math.max(0,this.war.lostFood-back)}
  const lostW=Math.max(0,beforeDef.wood-this.wood)
  if(lostW>0){const back=lostW*mitigation;this.wood=Math.min(9999,this.wood+back);this.war.lostWood=Math.max(0,this.war.lostWood-back)}
 }
 if(wave!==this.war.wave)this.emit(this.war.name+' · 守住村口！',11,this.warTarget())
 if(kills!==this.war.bossKills)this.emit(this.knowledge?.realm?.devotion?'兽王落败 · 获得灵核':'兽王落败 · 神格 +2',10)
 this.ascension(old)
 }
 }
}
