import {bodyYear,reportEnergy} from './metabolism.js'
import {foodYear,closeLand} from './subsistence.js'
import {YEAR_DAYS} from './lifeJournal.js'
import {FACTIONS} from './factions.js'
const r2=x=>Math.round(x*100)/100
function stores(t){
 return {energy:bodyYear(),land:foodYear(),opening:t.food,harvest:0,consumed:0,unmet:0,spoiled:0,shortDays:0,capped:0,lossStart:t.war?.lostFood||0}
}
export function foodTick(t,harvest,need){
 const s=t.knowledge?.yearbook?.stores
 if(!s)return
 const balance=t.food+harvest-need
 s.harvest+=harvest
 s.consumed+=Math.min(need,t.food+harvest)
 s.capped+=Math.max(0,balance-9999)
 if(balance< -1e-9){
  s.unmet-=balance
  if(s.lastShort!==t.day){s.lastShort=t.day;s.shortDays++}
 }
}
function closeStores(t,s){
 const looted=(t.war?.lostFood||0)-s.lossStart
 const other=t.food-s.opening-s.harvest+s.consumed+s.spoiled+s.capped+looted
 return Object.fromEntries(Object.entries({opening:s.opening,harvest:s.harvest,consumed:s.consumed,unmet:s.unmet,shortDays:s.shortDays,
  spoiled:s.spoiled,capped:s.capped,looted,other,closing:t.food}).map(([key,x])=>[key,r2(x)]))
}
// This runs at the last tick of the old year, before the next day's births,
// rites or harvest. Keep one small public record even if nobody is online.
const census=t=>({raids:t.war?.raids||0,bosses:t.war?.bossKills||0,stage:t.level,births:t.family?.births||0,deaths:t.family?.deaths||0,
 adults:t.family?.adults||0,accepted:t.accepted||0,houses:t.society?.houses||0})
export function yearBoundary(t,day){
 const k=t.knowledge
 if(!k?.realm)return
 const book=k.yearbook??={years:[],start:census(t),stores:stores(t)}
 if(t.day===day||(t.day-1)/YEAR_DAYS>=Math.floor((day-1)/YEAR_DAYS))return
 const year=Math.ceil(t.day/YEAR_DAYS)
 if(book.years.at(-1)?.year>=year)return
 const first=t.day-YEAR_DAYS+1,now=census(t),delta=x=>now[x]-book.start[x]
 const facts=[],food=closeStores(t,book.stores),land=closeLand(t,book.stores.land)
 if(land){food.land=land;food.energy=reportEnergy(book.stores.energy)}
 const host=FACTIONS[t.society.player]?.name||'族人'
 const clashes=(t.war.campaigns||[]).filter(b=>b.day>=first&&b.day<=t.day)
 const visitors=clashes.filter(b=>b.op==='raid').map(b=>FACTIONS[b.from]?.name)
 const border=clashes.filter(b=>b.op==='border')
 const frontier=t.society.rivals.map(r=>({name:FACTIONS[r.id].name,id:r.id,population:r.population,level:r.level,raids:r.raids,
  stance:r.front?.stance,arms:r.front?.arms,drill:r.front?.drill}))
 const add=(rank,kind,text)=>facts.push({rank,kind,text})
 // Official milestones and enacted votes are distinct from wishes or rumours.
 for(const e of t.society?.history||[]){
  if(e.day<first||e.day>t.day)continue
  if(e.kind==='dawn')add(94,'聚落',e.text.replace(/。$/,''))
  if(e.kind==='vote'){
   const title=e.text.match(/「([^」]+)」/)?.[1]
   if(title)add(89,'议决','氏族通过「'+title+'」')
  }
  if(e.kind==='trade')add(68,'来往','有人来聚落交换物资')
  if(e.kind==='aid')add(69,'救济','族人匀出粮食相互接济')
 }
 if(land){
  for(const e of land.events){
   const person=e.actor?.split('·')[0].trim()||'族人'
   if(k.land.first[e.op+':'+e.id]?.day!==e.day)continue
   if(e.op==='observe')add(94,'生计',person+'见散落的'+e.name+'出了芽')
   if(e.op==='notice')add(94,'生计',person+'回到先前见芽的地方，那里结出了'+e.name)
   if(e.op==='trial')add(96,'试验',person+'拾了几粒'+e.name+'，照着先前看见的样子埋进土里')
   if(e.op==='verified')add(103,'技艺',person+'回到埋种处，认出了亲手埋下的'+e.name)
   if(e.op==='loss')add(95,'试验',person+'扒开泥土，没找到先前埋下的'+e.name)
   if(e.op==='sow')add(97,'生计',person+'把留下的'+e.name+'种进土里')
   if(e.op==='failure')add(95,'生计','先前播下的'+e.name+'，这一批未能结实')
   if(e.op==='reap')add(101,'生计',person+'把第一批'+(k.land.practice?'试种所得的':'亲手种出的')+e.name+'带回了营地')
   if(e.op==='eatSeed')add(95,'生计','口粮将尽，族人吃掉了留种的'+e.name)
   if(e.op==='hunt')add(76,'生计',person+'猎得一头'+e.name)
  }
 }
 const deaths=clashes.filter(b=>b.op==='slain')
 if(deaths.length)add(94,'防御',deaths.map(b=>b.by).join('、')+'被'+host+'击杀')
 if(visitors.length)add(88,'防御',[...new Set(visitors)].join('、')+'来犯'+(food.looted>0?'。岁末清点，战乱与兽袭共折粮'+food.looted+'份':''))
 if(clashes.some(b=>b.op==='breach'))add(92,'防御','营地的围栏被攻破，族人着手重建')
 if(border.length){
  const b=border.at(-1)
  add(57,'邻邦',FACTIONS[b.from].name+'遣出'+b.size+'名战士，袭击'+FACTIONS[b.to].name+'。'+FACTIONS[b.winner].name+'占了上风')
 }
 if(food.energy?.lateMeals)add(90,'口粮','晚归的食物分给了挨饿的人，共补食'+food.energy.lateMeals+'人次')
 if(food.energy?.starved)add(105,'饥荒','粮尽，'+food.energy.starved+'名族人饿死')
 if(food.land&&Object.keys(food.land.exhausted).length){
  const names=Object.keys(food.land.exhausted).map(id=>food.land.sites[id].name)
  add(86,'生计','营地附近的'+names.join('、')+'一度绝迹')
 }
 if(food.shortDays)add(93,'口粮','有'+food.shortDays+'日，营地的口粮不够众人分食')
 if(k.directive?.day>=first&&k.directive.day<=t.day)add(110,'神谕',(k.land?.practice?'人群听见神谕「':'族人在火塘边听见神谕「')+k.directive.text+'」')
 if(k.directive?.intent?.day>=first&&k.directive.intent.day<=t.day)add(104,'议论',(t.family?.journals?.[k.directive.intent.who]?.name?.split('·')[0].trim()||'一位族人')+'第一次说出远行的打算「'+k.directive.intent.line+'」')
 // Dialogue outcomes are evidence of disagreement, never a new law.
 const moments=k.chronicle?.threads?.filter(x=>x.updated>=first)||[]
 const pair=moments.find(a=>a.kind==='dialogue'&&a.beats.some(x=>['counter','decline','endTurn'].includes(x.op)&&x.day>=first))
 if(pair){
  const b=pair.beats.at(-1)
  const who=id=>t.family.journals?.[id]?.name?.split('·')[0].trim()||'一位族人'
  const proposal=b.subject==='缓祭'?'暂缓献祭':b.subject
  add(48,'商议',who(b.actors[0])+({counter:'改提',decline:'谢绝了',endTurn:'结束了有关'}[b.op]||'提起')+'「'+proposal+'」'+(b.op==='endTurn'?'的商议':''))
 }
 const kept=moments.filter(a=>a.kind==='promise'&&a.beats.at(-1).op==='fulfilled')
 if(kept.length)add(38,'互助',kept.length+'项族人间的约定得到履行')
 if(now.stage>book.start.stage)add(100,'时代',host+'进入'+t.stageName)
 const lastVoyage=k.voyages?.filter(x=>x.day>=first).at(-1)
 if(lastVoyage)add(102,'航行',lastVoyage.status==='passed'?'试航者走完了'+lastVoyage.km+'公里的航程，平安返回':lastVoyage.status==='failed'?'试航者折返，未能走完'+lastVoyage.km+'公里':'出发前验看器具，'+lastVoyage.missing.map(x=>x[0]).join('、')+'不足。行程搁下了')
 for(const x of (k.history||[]).filter(x=>x.end>=first&&x.end<=t.day)){
  const lack=Object.keys(x.unmet||{}).filter(a=>x.unmet[a]>0).map(a=>a==='water'?'饮水':'口粮').join('、')
  add(87,'变故',x.name+'消退'+(lack?'，其间'+lack+'未能备足':''))
 }
 if(k.event)add(85,'变故',k.event.name+(k.event.start>=first?'来袭':'仍未消退'))
 const law=k.customs?.laws?.find(x=>x.day>=first&&x.day<=t.day)
 if(law)add(80,'习俗','聚落订下「'+law.name+'」')
 if(delta('houses')>0)add(78,'营建','聚落增建了'+delta('houses')+'处住屋')
 if(delta('births')>0)add(76,'人口',delta('births')+'名孩子出生')
 if(delta('deaths')>0)add(75,'人口','这一年共失去'+delta('deaths')+'位族人')
 if(delta('adults')>0)add(74,'人口',delta('adults')+'名年轻人成年')
 if(delta('accepted')>0)add(73,'信仰','族人献上的祭品被接纳'+delta('accepted')+'次')
 if(k.lab?.transfers?.some(x=>x.day>=first&&x.origin!==x.destination))add(72,'来往','不同氏族间传授了经验')
 const samples=k.lab?.notes?.filter(x=>x.day>=first)
 if(samples?.length)add(70,'手艺',samples.some(x=>x.pass)?'手艺人制成了试样':'手艺人的试作尚未成功')
 if(k.inquiry?.log?.some(x=>x.day>=first&&x.partner))add(55,'研究','有人结伴研习，互相帮忙')
 const population=t.count+(t.family?.children?.length||0)
 if(!facts.length)add(0,'平年',population?'年末聚落有'+population+'人，未录大事':'年末聚落没有居民')
 facts.sort((a,b)=>b.rank-a.rank)
 const [major]=facts
 book.years.push({year,start:first,end:t.day,stage:t.stageName,population,kind:major.kind,fact:major.text,food,frontier,
  context:facts.slice(1,3).map(f=>f.text)})
 book.start=now;book.stores=stores(t)
}
