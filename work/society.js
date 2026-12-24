// 社会模拟。一个游戏日为六秒。采集、学艺、迁入、族议共用模拟时钟。
// 玩家随机归属一个氏族，其余两族由各自敌神自行衍进，不受玩家指挥。
// 社会状态不依赖界面或墙钟，同一份存档可重演表决。
import {fieldPage} from './fieldPage.js'
import {FACTIONS,createFactions,tickGods} from './factions.js'
import {reservedBeds} from './family.js'
import {migrationLimit} from './migration.js'
export const ERAS=['旧石器时代','定居氏族','农耕村社','青铜集镇','城邦联盟','北境王国']
export const ADVANCES=['筑起过冬草屋','分工与聚落扩张','兴建冶坊和神殿','联村筑城','订立法典与王庭','扩建都城']
export const UNLOCKS=['安居、分工与传艺','聚落扩张与邻族往来','集镇、神殿与兽王','城墙、商道与联防','王庭与双倍基础回能','增加住宅与接纳新居民']
export const FOUNDING=[0,52,209,730,2290,5830]
const TEACHING=[16,24,35,48,64,0],BEDS=[8,24,52,90,154,250]
const maxPop=480
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const floor=Math.floor
// 议题中的两个方案均能维持文明发展。逾期时由本族成员的职业偏好、擅长、家庭与眼下资源决定。
const issues=[
 ['沿河还是入林','族人要选一处过冬。河谷有野麦，林缘有好木。',[['河湾定居','采集与农耕产出 +16%'],['林缘定居','伐木产出 +22%，林木恢复更快']]],
 ['谁来保管余粮','新谷够吃几季，老人们争论该怎样分存。',[['设公共粮窖','减少余粮腐坏'],['分户建屋','新增 10 床，扩建每次多住 2 人']]],
 ['手艺如何传承','陶工与木匠想把技艺留给下一代。',[['师徒传习','技能增长 +50%，协作日多 1 点见识'],['工匠结社','公共营建与制器效率 +24%']]],
 ['各村如何守望','远商和掠手从海路而来，邻人请求议定盟约。',[['守望同盟','聚落受袭时额外减损 22%'],['峡湾商港','每 3 天以 4 木换 7 粮和 1 铜']]],
 ['王城由谁主持','盟约已行数代。族人推举代表，祭司也想走访各领地。',[['族人议庭','每天民心多恢复 1 点'],['神殿共治','每日神力 +0.45，献礼备办提速 25%']]],
 ['王城的秋会','新一轮秋会开场，选择接下来七天的公共事务。',[['开仓共宴','七天内民心每日 +2，粮耗 +10%'],['推广秋耕','七天内粮产 +20%，营建效率降低 8%']]]
]
const DAWN_TASKS=[
 {title:'钻木取火',goal:'采果充饥，捡来枯枝和火绒',detail:'拾枝供给燃料，取火者才能钻木。',job:'取火',need:8,event:'第一缕青烟升起，游群有了火。'},
 {title:'搭起第一处避风窝',goal:'收集枯枝和厚叶，在岩下过夜',detail:'用树枝作骨架，覆上茅草。',job:'搭窝',need:24,event:'树枝和茅草挡住了夜风，八人有了落脚处。'},
 {title:'打制石片',goal:'挑选石块，用硬木做柄，合力打制石器',detail:'有了切割工具，游群就能备下第一份祭品。',job:'打石',need:40,event:'石片剥下了兽皮。族人围火商议今后的生活。'}
]
const DRIVES={free:['随群而行','由族人根据饥饱和柴薪分工',[44,27,29,0]],fruit:['先寻食物','多派人寻找野果，保住口粮',[64,19,17,0]],fuel:['搜集枯枝','趁天亮多捡柴，备足燃料',[38,44,18,0]],hands:['集中人手','更多人合力动手，耗柴更快',[38,20,42,0]]}
export const socialJobs=(level,dawn=3)=>level===0?['采果','拾枝',DAWN_TASKS[dawn]?.job||'搭窝','祭火','集结']:
 level===1?['试种','伐木','筑屋','祭祖','集结']:['农耕','伐木','营建','供奉','集结']
export function newSociety(seed){
 return {...createFactions(seed),
  since:1,housing:0,extraBeds:0,trust:62,dawn:0,hauls:0,drive:'free',mood:'岩下露宿',practice:0,foodRule:'normal',settled:[],
  issue:null,serial:0,lastRelief:0,expansion:null,houses:0,sheltered:0,
  lastFood:0,hungry:0,arrived:0,turn:0,activity:[0,0,0,0],priorDamage:0,delta:0,history:[],
  chronicle:[{era:0,day:1}],festivalUntil:0,festival:-1,lastStudy:0}
}
export function dawnInfo(t){
 if(!t.society||t.level>0)return null
 if(t.knowledge?.land?.practice)return {title:'就地摸索',goal:'觅食，寻找避风处',detail:'在尝试中积累经验',need:40,progress:clamp(t.build/40,0,1)}
 const step=t.society.dawn,a=DAWN_TASKS[step]
 if(!a)return null
 const last=DAWN_TASKS[step-1]?.need||0
 return {...a,progress:clamp((t.build-last)/(a.need-last),0,1)}
}
export function advanceDawn(t){
 const s=t.society,task=DAWN_TASKS[s.dawn]
 const a=t.knowledge?.land?.practice
 if(a){
  if(t.level||s.dawn>=3)return
  // Cohesion affects settlement. It never grants a technique.
  const stage=t.build>=40&&a.shelter?3:a.shelter?2:t.build>=8?1:0
  if(stage<=s.dawn)return
  s.dawn=stage;resize(t)
  if(stage===3){
   s.issue={id:++s.serial,era:0,opened:t.day,until:t.day+8};s.drive='free'
   councilRecord(t,'dawn','有人开始在窝棚旁一起分食。',{dawn:3})
  }
  t.redistribute()
  return
 }
 if(t.level||!task||t.build+1e-8<task.need)return
 s.dawn++
 if(s.dawn===2)resize(t)
 if(s.dawn===3){
  s.issue={id:++s.serial,era:0,opened:t.day,until:t.day+8}
  s.drive='free'
  if(!t.knowledge?.realm?.devotion){t.power=Math.min(t.cap,t.power+5);t.sanctum.earned+=5}
 }
 councilRecord(t,'dawn',task.event,{dawn:s.dawn})
 t.emit(task.event,5,{silent:true})
 t.redistribute()
}
const rule=(s,i,v)=>s.settled[i]===v
const seasonRule=(t,v)=>t.day<t.society.festivalUntil&&t.society.festival===v
export function rates(t){
 const s=t.society
 const spirit=s.trust<35?.70:s.trust>=75?1.08:1
 return {
  grain:(s.player===0?1.18:1)*spirit*(rule(s,0,0)?1.16:1)*(seasonRule(t,1)?1.2:1),
  wood:(s.player===1?1.2:1)*spirit*(rule(s,0,1)?1.22:1),
  food:(!t.knowledge?.land&&rule(s,1,0)?.88:1)*(s.foodRule==='lean'?.78:s.foodRule==='share'?1.18:1)*(seasonRule(t,0)?1.1:1),
  craft:(s.player===2?1.16:1)*spirit*(rule(s,2,1)?1.24:1)*(seasonRule(t,1)?.92:1),
  skill:rule(s,2,0)?1.5:1,ritual:rule(s,4,1)?1.25:1,
  forest:rule(s,0,1)?.5:0,defense:rule(s,3,0)?.22:0
 }
}
export function availableBeds(t){return t.society?Math.max(0,t.society.housing-t.count-(t.family?reservedBeds(t):0)):maxPop-t.count}
// 家庭模式下把已出生孩子与孕期预留一并计入占用和口粮负担，旧档与classic仍按成人原样计算。
const familyChildren=t=>t.family&&Array.isArray(t.family.children)?t.family.children.length:0
const peopleCount=t=>t.count+familyChildren(t)
const mouths=t=>t.family?t.count+familyChildren(t)*.32:t.count
const bedUse=t=>t.count+(t.family?reservedBeds(t):0)
const isCrowded=t=>t.family?bedUse(t)>=t.society.housing:t.count>=t.society.housing
function councilRecord(t,kind,text,detail={}){
 const s=t.society
 s.history.push({day:t.day,era:t.level,kind,text,...detail})
 if(s.history.length>80)s.history.shift()
 t.log(text)
}
function change(s,n,reason){
 const old=s.trust;s.trust=clamp(s.trust+n,0,100)
 s.delta=s.trust-old;s.mood=reason
}
function resize(t){
 const s=t.society
 if(s.dawn<2&&!t.level){s.housing=0;return}
 const projects=t.projects.filter(p=>p.completed).length
 s.housing=Math.min(maxPop,BEDS[t.level]+t.tier*18+s.extraBeds+projects*4+(rule(s,1,1)?10:0))
}
// 有符合生育条件的夫妇且当前没有待产孩子时，预留最后一床给将来生育。
function birthReserve(t){
 const f=t.family
 if(!f)return 0
 if(t.people.some(p=>p.life?.due>0))return 0
 const pairBirths=f.pairBirths||{},lastBirth=f.lastBirth||{},day=Number.isFinite(t.day)?t.day:1
 for(const p of t.people){
  const l=p.life
  if(!l||l.sex!=='f'||!Number.isInteger(l.age)||l.age<18||l.age>40||l.partner==null)continue
  const q=t.people[l.partner]?.life
  if(!q||q.sex!=='m'||q.partner!==p.i||!Number.isInteger(q.age)||q.age<18||q.age>55)continue
  const key=p.i<l.partner?p.i+'-'+l.partner:l.partner+'-'+p.i
  if((pairBirths[key]||0)>=3)continue
  const last=lastBirth[l.id]
  if(last!==undefined&&day-last<3)continue
  return 1
 }
 return 0
}
function minorCounts(t){
 const counts=new Map()
 if(!t.family||!Array.isArray(t.family.children))return counts
 for(const c of t.family.children){
  if(!c||!Array.isArray(c.parents))continue
  for(const i of c.parents)if(Number.isInteger(i))counts.set(i,(counts.get(i)||0)+1)
 }
 return counts
}
function householdSize(p,minor=0){
 const raw=p.family??p.household??p.dependents
 let base=1
 if(Array.isArray(raw))base=Math.max(1,raw.length)
 else if(typeof raw==='number'&&Number.isFinite(raw))base=Math.max(1,raw)
 else base=p.trait===1||p.trait===3?2:1
 return base+(minor>0?minor:0)
}
// 每位本族成人按职业偏好、擅长、家庭负担与聚落资源投票。
function ballot(t,p,i,burden=householdSize(p)){
 const s=t.society
 const preferred=Number.isInteger(p.preferred)?p.preferred:0
 const skills=p.skills||[0,0,0,0]
 const skill=j=>skills[j]||0
 const family=burden
 const foodShort=t.food<mouths(t)*.6
 const crowded=isCrowded(t)
 const woodLow=t.wood<8
 const lowTrust=s.trust<55
 const lowIntegrity=(t.war?.integrity??100)<70
 let a=0,b=0
 const fav=(opt,job,weight=1)=>{
  const gain=(preferred===job?3:0)+skill(job)/28+family*.15
  if(opt===0)a+=gain*weight;else b+=gain*weight
 }
 if(i===0){
  fav(0,0,1.2);fav(1,1,1.2)
  if(foodShort)a+=2
  if(woodLow)b+=1
  if(family>=2)a+=.6
  if(p.trait===1)b+=.4
 }else if(i===1){
  fav(0,0,.8);fav(1,2,1)
  if(crowded)b+=2
  if(foodShort)a+=1.5
  if(family>=2)b+=.5
  if(s.foodRule==='share')a+=.5
 }else if(i===2){
  fav(0,3,.6);fav(1,2,1.2)
  if(p.trait===2)a+=2
  if(s.practice<8)a+=.5
  if(t.build<t.next*.5)b+=.5
 }else if(i===3){
  fav(0,3,.8);fav(1,1,.8)
  if(lowIntegrity)a+=2
  if(t.wood>15||t.forest>60)b+=1
  if(p.trait===3)a+=.8
  if(p.trait===2)b+=.4
 }else if(i===4){
  fav(0,0,.7);fav(1,3,1)
  if(p.trait===4)b+=1.5
  if(lowTrust)a+=1.5
  if(t.power>12)b+=.8
  if(family>=2)a+=.4
 }else{
  fav(0,0,.6);fav(1,1,.8)
  if(lowTrust)a+=2
  if(foodShort)a+=1
  if(preferred===0&&skill(0)>skill(1))b+=.8
  if(p.trait===4)a+=.6
  if(s.trust>=70&&t.food>mouths(t)*1.5)b+=1
 }
 return b>a?1:0
}
function memberBallots(t,era){
 const votes=[0,0],minors=minorCounts(t),hasFamily=!!t.family
 for(const p of t.people){
  if(p.clan!==t.society.player)continue
  if(hasFamily&&p.life&&Number.isInteger(p.life.age)&&p.life.age<18)continue
  votes[ballot(t,p,era,householdSize(p,hasFamily?(minors.get(p.i)||0):0))]++
 }
 return {votes}
}
export function assembly(t){
 const s=t.society,m=s.issue
 if(!m)return null
 const [name,story,options]=issues[m.era],{votes}=memberBallots(t,m.era)
 const majority=votes[0]>=votes[1]?0:1
 return {...m,name,story,options,votes,majority}
}
const RULES={normal:['按需分粮','照常分配口粮，恢复日常劳作'],lean:['节衣缩食','少耗 22% 粮，每天承受不满'],share:['围火共食','多耗 18% 粮，吃饱时民心增长更快']}
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
export function normalizeSocial(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||![Object.prototype,null].includes(Object.getPrototypeOf(c)))return null
 const {op,id,choice}=c
 const fields=(...keys)=>Object.keys(c).length===keys.length&&keys.every(k=>has(c,k))
 if(op==='drive'&&fields('op','choice')&&typeof choice==='string'&&has(DRIVES,choice))return {op,choice}
 if(op==='vote'&&fields('op','id','choice')&&Number.isSafeInteger(id)&&id>0&&id<=1e6&&[0,1].includes(choice))return {op,id,choice}
 if(op==='food'&&fields('op','choice')&&typeof choice==='string'&&has(RULES,choice))return {op,choice}
 if(op==='relief'&&fields('op','id')&&Number.isInteger(id)&&id>=0&&id<3)return {op,id}
 if(op==='hut'&&fields('op'))return {op}
 return null
}
function shelter(t){return {wood:4+t.level*2,work:4+t.level*3,beds:4+t.level*2+(rule(t.society,1,1)?2:0)}}
function reliefCost(t){return 3+Math.floor(peopleCount(t)/15)}
export function unavailable(t,c){
 const s=t.society
 if(!s)return '此聚落沿用旧制'
 if(c.op==='drive')return s.dawn>=3?'游猎已结束':s.drive===c.choice?'进行中':''
 if(s.dawn<3&&c.op!=='food')return '围火结族后开放'
 if(c.op==='vote')return s.issue?.id===c.id?'':'议题已结束'
 if(c.op==='food')return s.foodRule===c.choice?'施行中':''
 if(c.op==='hut')return s.expansion?'施工中':s.housing>=maxPop?'已住满':t.wood<shelter(t).wood?'木材不足':''
 if(c.op==='relief'){
  if(c.id!==s.player)return '只能赈济本族'
  return s.trust>=100?'民心已满':s.lastRelief===t.day?'今日已分':t.food<reliefCost(t)?'粮食不足':''
 }
 return '无效的社会指令'
}
export function socialAct(t,raw,source='神谕'){
 const c=normalizeSocial(raw)
 if(!c)return {ok:false,msg:'无效的社会指令'}
 const block=unavailable(t,c)
 if(block)return {ok:false,msg:block}
 const s=t.society
 let text
 if(c.op==='vote'){
  const m=assembly(t),v=c.choice,l=m.era,name=m.options[v][0]
  if(l<5)s.settled[l]=v
  else{s.festival=v;s.festivalUntil=t.day+7}
  s.issue=null
  change(s,m.majority===v?5:-4,(m.majority===v?'赞同':'反对')+name)
  resize(t)
  text=source+'裁定「'+name+'」，'+m.options[v][1]+'。'
  councilRecord(t,'vote',text,{id:c.id,source,choice:v,votes:m.votes,majority:m.majority})
 }else{
  if(c.op==='drive'){s.drive=c.choice;text='游群决定「'+DRIVES[c.choice][0]+'」。'}
  if(c.op==='food'){s.foodRule=c.choice;text='本族改为「'+RULES[c.choice][0]+'」。'}
  if(c.op==='hut'){
   s.expansion={...shelter(t),done:0};t.wood-=s.expansion.wood
   text='拨出 '+s.expansion.wood+' 木扩建住处，等待营建者施工。'
  }
  if(c.op==='relief'){
   const cost=reliefCost(t);s.lastRelief=t.day;t.food-=cost
   change(s,12,'领到额外口粮')
   text='拨 '+cost+' 粮赈济'+FACTIONS[s.player].name+'，民心 +'+s.delta+'。'
  }
  councilRecord(t,c.op,text,c)
 }
 t.redistribute()
 t.emit(text,c.op==='vote'?5:7,{silent:true})
 return {ok:true,msg:text,cmd:c}
}
export function foundingPolicy(t){
 if(t.society.dawn<3&&!t.level){
  const {drive,dawn}=t.society
  if(t.food<mouths(t)*.29)return ['先填饱肚子，再收拢枯枝',[63,22,15,0]]
  if(drive!=='free')return [DRIVES[drive][0],DRIVES[drive][2]]
  if(t.plan&&t.day-t.plan.start<3)return [t.plan.goal,t.plan.days[t.day-t.plan.start]]
  const weights=t.dry?[59,21,20,0]:t.wood<1?[44,35,21,0]:DRIVES.free[2]
  return [t.knowledge?.land?.practice?'觅食，寻找避风处':DAWN_TASKS[dawn].goal,weights]
 }
 if(t.food<mouths(t)*.53)return ['先让族人吃饱，再动工',[63,19,13,5]]
 if(t.plan&&t.day-t.plan.start<3)return null
 if(t.dry&&t.food<mouths(t)*1.3)return ['旱季沿溪寻找食物',[56,16,20,8]]
 if(t.wood<4)return ['先备柴木，保留采集人手',[39,36,17,8]]
 if(t.society.expansion)return ['合力搭建新住处',[34,24,34,8]]
 if(t.level<2)return [t.knowledge?.land?'入林寻食，照看营地':t.level?'试种野麦，开出第一块田':'采果拾柴，搭起过冬的住所',[38,22,28,12]]
 return null
}
// 住房已预付木材，只分配实际到岗工人的工时，不重复扣除普通营建的木耗。
export function buildShelter(t,labor){
 const s=t.society,q=s.expansion
 if(!q)return labor
 const used=Math.min(labor*.72,Math.max(0,q.work-q.done))
 q.done+=used
 if(q.done>=q.work-1e-8){
  s.extraBeds+=q.beds;s.houses++;s.expansion=null;resize(t)
  councilRecord(t,'housing','新住处落成，增加 '+q.beds+' 个床位。')
  t.emit('扩建完工 · 床位 +'+q.beds,5)
 }
 return labor-used
}
export function socializeDay(t){
 const s=t.society
 tickGods(t)
 // Exposed fruit spoils overnight. The band cannot hoard a granary's worth before settling.
 if(t.level===0&&t.food>mouths(t)){
  const amount=mouths(t)+(t.food-mouths(t))*.38
  if(t.knowledge?.yearbook)t.knowledge.yearbook.stores.spoiled+=t.food-amount
  t.food=amount
 }
 // A granary protects the surplus. It must never shrink anybody's meal.
 if(t.knowledge?.land&&t.level>0){
  const surplus=Math.max(0,t.food-peopleCount(t)*.65)
  const loss=surplus*(rule(s,1,0)?.008:.045)
  t.food-=loss
  t.knowledge.yearbook.stores.spoiled+=loss
 }
 const worked=s.activity.filter(n=>n>.04).length
 const damage=t.war.damageTaken-s.priorDamage
 s.priorDamage=t.war.damageTaken
 const before=s.trust
 s.lastStudy=worked>=2?(worked>=3?2:1)+(rule(s,2,0)?1:0):0
 s.practice=Math.min(TEACHING[t.level],s.practice+s.lastStudy)
 const land=t.knowledge?.land
 // Count the meals that people missed. An empty rack after supper does
 // not imply starvation, and a full house need not be overcrowded.
 const hungry=land?land.underfed>.18:s.hungry>.6||t.food<.1
 const common=(hungry?land?-Math.ceil(land.underfed*7):-7:1)+(s.foodRule==='lean'?-3:s.foodRule==='share'&&!hungry?2:0)+(seasonRule(t,0)?2:0)
  +(rule(s,4,0)?1:0)-(damage>1?3:0)
 const need=hungry||t.food<mouths(t)*.45?0:t.forest<38||s.dawn>=2&&(t.family?land?bedUse(t)>s.housing:bedUse(t)>=s.housing:t.count>s.housing)?1:s.activity[2]<.1&&t.build<t.next?2:-1
 const mood=hungry?'缺少口粮':damage>1?'忧心袭击':need===0?'担心断粮':need===1?'盼望安居':need===2?'盼望开工':s.foodRule==='lean'?'口粮紧缩':s.foodRule==='share'?'围火共食':s.dawn<2?'岩下露宿':s.dawn===2?'有了栖身处':'家计安稳'
 change(s,common+(need>=0?land&&!hungry?-1:-2:0)-(s.trust>=75&&common>0?1:0),mood)
 // 常规分粮时本族可以自发开仓解困。短粮、主动紧缩时不挪用粮食。
 if(s.dawn>=3&&s.foodRule==='normal'&&s.trust<42&&t.food>mouths(t)*1.6&&t.day%3===0){
  const cost=Math.ceil(mouths(t)*.45)
  t.food-=cost
  change(s,10,'族人协力接济')
  councilRecord(t,'aid','族人匀出 '+cost+' 粮接济本族。')
 }
 s.delta=s.trust-before
 s.hungry=0;s.activity.fill(0)
 if(s.issue&&t.day>=s.issue.until){
  const m=assembly(t)
  if(m)socialAct(t,{op:'vote',id:m.id,choice:m.majority},'氏族合议')
 }
 if(!t.population&&t.knowledge?.land)return
 if(t.level===5&&!s.issue&&t.day>=s.festivalUntil){
  s.issue={id:++s.serial,opened:t.day,until:t.day+3,era:5}
  councilRecord(t,'assembly','秋会开场，族人开始表决。')
 }
 if(rule(s,3,1)&&t.day%3===0&&t.wood>=10){
  t.wood-=4;t.food=Math.min(9999,t.food+7)
  t.sanctum.bag.bronze++;t.sanctum.flow.loot.bronze++
  councilRecord(t,'trade','来船用 7 粮和 1 铜换走了 4 木。')
 }
 resize(t)
 const freeBeds=availableBeds(t)-birthReserve(t)
 if((!t.knowledge?.land||t.population)&&s.dawn>=3&&!hungry&&s.trust>=40&&t.food>mouths(t)*.65&&t.wood>2&&t.policyId!=='rations'&&freeBeds>0){
  const n=migrationLimit(t,Math.min(freeBeds,1+Math.floor(t.level*.8)+(s.trust>=78?1:0)))
  const added=t.add(n,null,'北境山口')
  if(added){t.food-=added*.6;s.arrived+=added}
 }
}
export function conditions(t){
 const s=t.society,l=t.level
 const list=[['营建',Math.min(t.next-FOUNDING[l]-t.tier*500,Math.max(0,t.build-FOUNDING[l]-t.tier*500)),t.next-FOUNDING[l]-t.tier*500]]
 if(l<5){
  list.push(['见识',s.practice,TEACHING[l]],['民心',s.trust,35],['储粮',t.food,Math.ceil(mouths(t)*.28)],['议定习俗',s.settled[l]==null?0:1,1])
 }
 return list
}
export function milestone(t){
 const s=t.society
 if(s.dawn<3||t.build+1e-8<t.next||conditions(t).some(([,v,goal])=>v+1e-8<goal))return
 const l=t.level
 t.build=t.next
 if(l<5){
  t.level++;s.since=t.day;s.practice=0
  s.chronicle.push({day:t.day,era:t.level})
  s.issue={id:++s.serial,era:t.level,opened:t.day,until:t.day+(t.level===5?3:8)}
 }else{
  t.tier++;resize(t)
  const n=migrationLimit(t,Math.min(6,Math.max(0,availableBeds(t)-birthReserve(t))))
  t.add(n,null,'沿海商路')
 }
 resize(t)
 const msg=(l<5?'进入「'+(t.stageName||ERAS[t.level])+'」':'街区扩建完成')+' · '+(l===4&&t.knowledge?.realm?.devotion?'王庭':UNLOCKS[l])
 councilRecord(t,'era',msg)
 t.emit(msg,5);t.redistribute()
}
function factionView(id){
 const f=FACTIONS[id]||{}
 return {id,name:f.name,god:f.god,color:f.color,totem:f.totem,trait:f.trait}
}
function rivalView(r){
 const f=factionView(r.id)
 return {...f,level:r.level,population:r.population,food:r.food,wood:r.wood,power:r.power,
  action:r.action,raids:r.raids,raidReady:r.raidReady,x:r.x,y:r.y,...(r.front?{strategy:{...r.front,spent:{...r.front.spent}}}:{})}
}
export function socialSummary(t){
 const s=t.society,m=assembly(t)
 return {player:s.player,level:t.level,dawn:s.dawn,hauls:s.hauls,survival:dawnInfo(t),priority:s.drive,era:t.stageName||ERAS[t.level],since:s.since,housing:s.housing,trust:s.trust,practice:s.practice,foodRule:s.foodRule,
  faction:{...factionView(s.player),members:t.count,mood:s.mood||'家计安稳'},
  rivals:s.rivals.map(rivalView),
  milestones:conditions(t).map(([name,actual,need])=>({name,actual:Math.floor(actual*100)/100,need})),
  institutions:s.settled.map((v,i)=>issues[i][2][v][0]),
  meeting:m?{id:m.id,topic:m.name,until:m.until,choices:m.options.map(([name,effect],choice)=>({choice,name,effect})),votes:m.votes,majority:m.majority}:null,
  house:s.expansion?{...s.expansion}:null,immigrants:s.arrived}
}
export function socialPages(t){
 const s=t.society,m=assembly(t),l=t.level
 const extra=t.field?[fieldPage(t)]:[]
 const button=(title,desc,meta,label,cmd)=>{
  const uiOnly=cmd?.op==='focus'
  return {title,desc,meta,button:label,cmd,reason:cmd?(uiOnly?'':unavailable(t,cmd)):'',element:''}
 }
 const info=(title,desc,meta='')=>button(title,desc,meta,'志',null)
 const vote=m?m.options.map(([name,effect],v)=>button(name,effect,'支持 '+m.votes[v]+' 人 · 反对 '+m.votes[1-v]+' 人','裁定',{op:'vote',id:m.id,choice:v})):[]
 const current=s.history.filter(e=>e.kind==='vote').at(-1)
 const passed=s.settled.map((v,i)=>info(issues[i][2][v][0],issues[i][2][v][1],ERAS[i]+'立约'))
 const stages=ERAS.map((name,i)=>info(name,i===0?'采果、拾枝、取火与打制石片':UNLOCKS[i-1],l>=i?'第 '+s.chronicle[i].day+' 天踏入':'尚未到达'))
 const req=conditions(t).map(([name,v,n])=>name+' '+floor(v+1e-7)+'/'+n)
 const q=s.expansion,a=shelter(t)
 const own=factionView(s.player)
 const godRow=(f,title,desc,meta,label)=>({...button(title,desc,meta,label,{op:'focus',id:f.id})})
 const ownRow=godRow(own,
  own.name+' · '+own.god,
  '图腾 '+own.totem+' · 天赋 '+own.trait+' · 神力 '+floor(t.power)+' · 人口 '+peopleCount(t)+' · 时代 '+ERAS[l]+' · '+(s.mood||'家计安稳'),
  '本族 · 民心 '+s.trust,'归营')
 const rivalRows=s.rivals.map(r=>{
  const f=factionView(r.id),lv=clamp(Number.isInteger(r.level)?r.level:0,0,5)
  return godRow(f,
   f.name+' · '+f.god,
   '图腾 '+f.totem+' · 天赋 '+f.trait+' · 神力 '+floor(r.power||0)+' · 人口 '+floor(r.population||0)+' · 时代 '+ERAS[lv]+' · '+(r.action||'静观其变'),
   '敌神 · 来袭 '+floor(r.raids||0)+' 次'+(r.raidReady?' · 蓄势待发':''),'观测')
 })
 if(s.dawn<3&&!t.level){
  const now=dawnInfo(t),pct=floor(now.progress*100)
  return [
   {key:'assembly',label:'求生',note:now.title+' · '+pct+'%',rows:[
    info(s.dawn===0?'岩下露宿':s.dawn===1?'守住火种':'第一处窝棚',now.detail,'日常 · '+DRIVES[s.drive][0]),
    ...Object.entries(DRIVES).map(([choice,[name,desc]])=>button(name,desc,'可随时改变分工倾向','引导',{op:'drive',choice}))]},
   {key:'people',label:'诸神',note:'你守护'+own.name+' · 远观其他游群',rows:[ownRow,...rivalRows]},
   {key:'rule',label:'分食',note:'野果是仅有的食物',rows:Object.entries(RULES).map(([choice,[name,desc]])=>button(choice==='share'&&s.dawn===0?'分享野果':name,desc,'吃饱才能安心过夜','施行',{op:'food',choice}))},
   {key:'era',label:'足迹',note:'旧石器时代 · '+(s.dawn+1)+'/3',rows:DAWN_TASKS.map((a,i)=>info(a.title,a.detail,s.dawn>i?'已学会':s.dawn===i?pct+'%':'尚未学会'))},...extra
  ]
 }
 return [
  {key:'assembly',label:'族议',note:m?m.name+' · 余 '+(m.until-t.day)+' 天':l===5?'秋会已定':'本族已议定，推进下一时代',rows:[
   info(ERAS[l]+' · '+(l+1)+'/6',m?m.story:current?.text||'族人生活安定',m?'到期按本族多数自动裁定':'日常分工持续积累见识'),...vote,...(!m?passed.slice(-2):[])]},
  {key:'people',label:'诸神',note:'你守护'+own.name+' · 可观测两处敌营',rows:[ownRow,...rivalRows]},
  {key:'rule',label:'民生',note:'本族赈济每天一次 · 需 '+reliefCost(t)+' 粮',rows:[
   button(q?'扩建中 · '+floor(q.done*100/q.work)+'%':'增建住所',q?'营建者优先搭屋，建成后新增 '+q.beds+' 床':'预付 '+a.wood+' 木，建成后增加 '+a.beds+' 床','已住 '+bedUse(t)+' / '+s.housing+(t.family?' · 含孩子与孕期预留':''),'扩建',{op:'hut'}),
   button('赈济'+own.name,'民心 '+s.trust+' · '+(s.mood||'家计安稳')+'，拨粮可恢复 12 民心','本族 · 需 '+reliefCost(t)+' 粮','赈济',{op:'relief',id:s.player}),
   ...Object.entries(RULES).map(([choice,[name,desc]])=>button(name,desc,'当前 · '+RULES[s.foodRule][0],'施行',{op:'food',choice}))]},
  {key:'era',label:'文明',note:ADVANCES[l]+' · '+req[0],rows:[info(l===5?'王城扩建':'迈向'+ERAS[l+1],req.slice(0,3).join(' · '),req.slice(3).join(' · ')||'新增住宅'),...stages,...passed]},...extra
 ]
}
