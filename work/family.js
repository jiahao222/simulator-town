import {growBody} from './metabolism.js'
import {returnSeed} from './subsistence.js'
import {onMove,knowledgeDay} from './experience.js'
// 家族生命周期。只处理成人与未成年子女，不依赖界面和外部随机序列。
import {makeMind,growMind,matureMind,adultDay} from './education.js'
import {resolveOutside,segmentHitsObstacle,clearNav} from './navigation.js'
import {initRoot,initDescendant,nearKin,rememberExit} from './lineage.js'
import {chooseEmigrants} from './migration.js'
import {removeResidents} from './population.js'
import {YEAR_DAYS,closeLifeYear,lifeEvent} from './lifeJournal.js'

const PREGNANCY_DAYS=3,ADULT_AGE=18,MOTHER_MIN=18,MOTHER_MAX=40
const FATHER_MIN=18,FATHER_MAX=55
const MARRIAGE_MIN=18,MARRIAGE_MAX=55,MAX_AGE_GAP=10
const MIN_BIRTH_GAP=3,MAX_PAIR_CHILDREN=3,START_LIMIT=2,MAX_POP=480
const FEMALE=['艾达','芙蕾雅','伊芙','希尔达','妮娅','英格','布琳','莉芙','西格丽德','阿斯特丽德','托芙','兰薇格']
const MALE=['埃里克','芬恩','奥拉夫','罗恩','莱夫','托尔文','奥斯卡','兰德','比约恩','乌尔夫','哈拉尔','斯文']

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d

export function newFamily(withLineage=true){
 const f={children:[],births:0,adults:0,pregnancies:0,history:[],nextChild:1,nameSerial:0,pairBirths:{},lastBirth:{},lastDay:null,lineage:withLineage===true}
 if(f.lineage){
  Object.assign(f,{deaths:0,arrivals:0,departures:0,bequests:0,maxGeneration:1,archive:[],journeys:[],nextAdult:0,reindexed:false})
 }
 return f
}

function hashStr(s){
 let h=2166136261
 for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}
 return h>>>0
}
const pairKey=(a,b)=>a<b?a+'-'+b:b+'-'+a
const lifeOf=x=>x&&(x.life||x)

function note(t,text){
 const f=t.family
 if(!f)return
 const line='第'+num(t.day,1)+'日 '+text
 f.history.unshift(line)
 if(f.history.length>60)f.history.length=60
 if(typeof t.log==='function')t.log(line)
}

function makeName(f,sex){
 const n=++f.nameSerial
 const pool=sex==='f'?FEMALE:MALE
 return pool[(n-1)%pool.length]+' · '+String(n).padStart(3,'0')
}

function seedFor(t,n){
 const base=num(t.seed,763)>>>0
 return (base+Math.imul(n,2654435761)+Math.imul(num(t.day,1),97))>>>0
}

function normalize(f){
 if(!Array.isArray(f.children))f.children=[]
 if(!Array.isArray(f.history))f.history=[]
 if(!f.pairBirths||typeof f.pairBirths!=='object')f.pairBirths={}
 if(!f.lastBirth||typeof f.lastBirth!=='object')f.lastBirth={}
 if(!Number.isInteger(f.nameSerial))f.nameSerial=0
 if(!Number.isInteger(f.nextChild)||f.nextChild<1)f.nextChild=1
 if(!Number.isInteger(f.pregnancies)||f.pregnancies<0)f.pregnancies=0
 if(f.lineage===true){
  if(!Array.isArray(f.archive))f.archive=[]
  if(!Array.isArray(f.journeys))f.journeys=[]
  if(!Number.isInteger(f.deaths)||f.deaths<0)f.deaths=0
  if(!Number.isInteger(f.arrivals)||f.arrivals<0)f.arrivals=0
  if(!Number.isInteger(f.departures)||f.departures<0)f.departures=0
  if(!Number.isInteger(f.bequests)||f.bequests<0)f.bequests=0
  if(!Number.isInteger(f.maxGeneration)||f.maxGeneration<1)f.maxGeneration=1
  if(!Number.isInteger(f.nextAdult)||f.nextAdult<0)f.nextAdult=0
  if(typeof f.reindexed!=='boolean')f.reindexed=false
 }
}

export function registerAdult(t,p,child=null,origin='山口'){
 const f=t.family
 if(!f||!p)return null
 normalize(f)
 const lineage=f.lineage===true
 if(child){
  p.life=child
  child.due=0
  child.partner=null
  if(!Array.isArray(child.kids))child.kids=[]
  if(!child.mind)child.mind=makeMind(seedFor(t,p.i),child.id,[p])
  return child
 }
 if(p.life)return p.life
 const i=p.i
 let id='A'+i,sex=(i*17+2)%11<5?'f':'m',age=18+((i*13+5)%16)
 if(lineage){
  const n=f.nextAdult++
  id='A'+n
  if(f.reindexed){
   sex=(n&1)?'m':'f'
   age=18+((Math.imul(n,7)+5)%16)
  }
 }
 const life={
  id,name:makeName(f,sex),sex,bornDay:num(t.day,1)-age*YEAR_DAYS,age,
  parents:[],partner:null,kids:[],due:0,
  mind:makeMind(seedFor(t,i+1),id,[])
 }
 p.life=life
 if(lineage){
  const from=typeof origin==='string'&&origin.trim()?origin:'山口'
  initRoot(t,p,from)
 }
 lifeEvent(t,p,origin==='先民'?'start':'arrive')
 return life
}

function ancestors(t,p){
 const seen=new Set(),stack=[]
 const l=lifeOf(p)
 if(!l||!Array.isArray(l.parents))return seen
 for(const i of l.parents)stack.push(i)
 while(stack.length&&seen.size<MAX_POP){
  const idx=stack.pop()
  if(!Number.isInteger(idx)||idx<0||seen.has(idx))continue
  const q=t.people?.[idx]
  if(!q)continue
  seen.add(idx)
  const ql=lifeOf(q)
  if(ql&&Array.isArray(ql.parents))for(const pi of ql.parents)if(!seen.has(pi))stack.push(pi)
 }
 return seen
}

export function kin(t,a,b){
 if(!a||!b||!t||!Array.isArray(t.people))return false
 const la=lifeOf(a),lb=lifeOf(b)
 if(!la||!lb)return false
 const ai=Number.isInteger(a.i)&&a.i>=0?a.i:null,bi=Number.isInteger(b.i)&&b.i>=0?b.i:null
 if((ai!==null&&ai===bi)||(la.id!=null&&la.id===lb.id))return true
 if(t.family?.lineage===true&&Array.isArray(la.parentIds)&&Array.isArray(lb.parentIds))return !!nearKin(la,lb)
 const aa=ancestors(t,a),ab=ancestors(t,b)
 if(ai!==null&&ab.has(ai))return true
 if(bi!==null&&aa.has(bi))return true
 for(const id of aa)if(ab.has(id))return true
 return false
}

function pairScore(a,b){
 const la=lifeOf(a),lb=lifeOf(b)
 if(!la||!lb)return 0
 const ma=la.mind||{},mb=lb.mind||{}
 const ax=Array.isArray(ma.axes)?ma.axes:[50,50,50,50],bx=Array.isArray(mb.axes)?mb.axes:[50,50,50,50]
 let sim=0
 for(let j=0;j<4;j++)sim+=100-Math.abs((ax[j]??50)-(bx[j]??50))
 sim/=4
 const ageScore=Math.max(0,100-Math.abs((la.age||18)-(lb.age||18))*4)
 const ta=Array.isArray(ma.traits)?ma.traits:[],tb=Array.isArray(mb.traits)?mb.traits:[]
 let traitScore=50
 if(ta.length||tb.length){
  const common=ta.filter(x=>tb.includes(x)).length
  const union=new Set([...ta,...tb]).size
  traitScore=union?Math.round(100*common/union):50
 }
 return sim*.58+ageScore*.24+traitScore*.18
}

function matchAdults(t,f){
 const singles=[]
 for(const p of t.people){
  const l=lifeOf(p)
  if(!l)continue
  if(l.partner!==null&&l.partner!==undefined){
   const q=t.people[l.partner]
   if(!q||!q.life||q.life.partner!==p.i||q.life.sex===l.sex){l.partner=null;continue}
   continue
  }
  if(!Number.isInteger(l.age)||l.age<MARRIAGE_MIN||l.age>MARRIAGE_MAX)continue
  if(l.sex!=='f'&&l.sex!=='m')continue
  singles.push(p)
 }
 const women=singles.filter(p=>p.life.sex==='f'),men=singles.filter(p=>p.life.sex==='m')
 if(!women.length||!men.length)return
 const pairs=[]
 for(const a of women)for(const b of men){
  if(Math.abs(a.life.age-b.life.age)>MAX_AGE_GAP)continue
  if(kin(t,a,b))continue
  const score=pairScore(a,b)
  if(score<36)continue
  pairs.push({a,b,score})
 }
 if(!pairs.length)return
 pairs.sort((x,y)=>y.score-x.score||x.a.i-y.a.i||x.b.i-y.b.i)
 for(const {a,b} of pairs){
  if(a.life.partner!==null||b.life.partner!==null)continue
  a.life.partner=b.i;b.life.partner=a.i
  lifeEvent(t,a,'partner',b.life.id)
  lifeEvent(t,b,'partner',a.life.id)
  note(t,a.life.name+'与'+b.life.name+'结为伴侣。')
 }
}

function birthChild(t,mother,father){
 const f=t.family,ml=mother.life,fl=father.life
 const serial=f.nextChild++
 const id='C'+serial
 const sex=((serial+num(t.day,1))%2===0)?'f':'m'
 const child={
  id,name:makeName(f,sex),sex,bornDay:num(t.day,1),age:0,
  parents:[mother.i,father.i],partner:null,kids:[],due:0,
  mind:makeMind(seedFor(t,serial+17),id,[mother,father])
 }
 if(f.lineage===true)initDescendant(t,child,mother,father)
 f.births++
 f.children.push(child)
 ml.kids.push(id);fl.kids.push(id)
 lifeEvent(t,child,'born')
 lifeEvent(t,mother,'child',id)
 lifeEvent(t,father,'child',id)
 const key=pairKey(mother.i,father.i)
 f.pairBirths[key]=(f.pairBirths[key]||0)+1
 f.lastBirth[ml.id]=num(t.day,1)
 note(t,ml.name+'诞下'+child.name+'。')
 return child
}

function deliverDue(t,f){
 for(const p of t.people){
  const l=lifeOf(p)
  if(!l||!l.due||l.due>num(t.day,1))continue
  const father=t.people[l.partner]
  l.due=0
  if(!father||!father.life||father.life.sex!=='m'||father.life.partner!==p.i)continue
  birthChild(t,p,father)
 }
}

function canBear(t,p,f){
 const l=p.life
 if(!l||l.sex!=='f'||l.due>0||l.age<MOTHER_MIN||l.age>MOTHER_MAX)return false
 const q=t.people[l.partner]
 if(!q||!q.life||q.life.sex!=='m'||q.life.partner!==p.i)return false
 if(!Number.isInteger(q.life.age)||q.life.age<FATHER_MIN||q.life.age>FATHER_MAX)return false
 const key=pairKey(p.i,q.i),born=f.pairBirths[key]||0
 if(born>=MAX_PAIR_CHILDREN)return false
 const last=f.lastBirth[l.id]
 if(last!==undefined&&num(t.day,1)-last<MIN_BIRTH_GAP)return false
 return true
}

function startPregnancies(t,f){
 const s=t.society
 if(!s)return
 const housing=Math.min(MAX_POP,num(s.housing,0))
 let free=housing-num(t.count,t.people.length)-reservedBeds(t)
 if(free<=0)return
 if(t.shortage||num(s.hungry,0)>.5||num(t.food,0)<num(t.count,t.people.length)*.8)return
 let started=0
 for(const p of t.people){
  if(started>=START_LIMIT||free<=0)break
  if(!canBear(t,p,f))continue
  const due=num(t.day,1)+PREGNANCY_DAYS
  p.life.due=due
  f.pregnancies++
  if(f.pregnancies===1){
   const adultDay=due+ADULT_AGE*YEAR_DAYS
   note(t,p.life.name+'首度有孕，预产第'+due+'日，孩子将在第'+adultDay+'日成年。')
  }
  started++;free--
 }
}

export function reservedBeds(t){
 const f=t.family
 if(!f)return 0
 let n=f.children.length
 for(const p of t.people||[]){const l=lifeOf(p);if(l&&l.due>0)n++}
 return n
}

function matureChild(t,c){
 const f=t.family
 const idx=f.children.indexOf(c)
 if(idx<0)return false
 const lastPos=childPosition(t,c)
 f.children.splice(idx,1)
 const before=t.people.length
 let n
 try{n=t.add(1,c)}catch(err){
  f.children.splice(idx,0,c)
  throw err
 }
 const p=t.people[before]
 if(!(n>0)||!p||t.people.length<=before){
  f.children.splice(idx,0,c)
  return false
 }
 c.age=ADULT_AGE
 c.due=0
 c.partner=null
 p.x=lastPos.x
 p.y=lastPos.y
 clearNav(p)
 if(c.know){p.know=c.know;delete c.know}
 if(c.lesson){p.lesson=c.lesson;delete c.lesson}
 matureMind(p,c)
 lifeEvent(t,p,'adult',p.preferred)
 f.adults++
 note(t,c.name+'成年，开始参与聚落生活。')
 return true
}

function lineageExits(t,f,day){
 const dying=new Set()
 for(const p of t.people){
  const l=lifeOf(p)
  if(!l)continue
  const span=Number(l.lifespan)
  if(l.body?.died||Number.isFinite(span)&&num(l.age,0)>=span)dying.add(p)
 }
 const plan=chooseEmigrants(t,dying)
 const place=plan&&typeof plan.place==='string'&&plan.place.trim()?plan.place.trim():''
 const leaving=new Set(dying)
 if(Array.isArray(plan?.members))for(const p of plan.members)leaving.add(p)
 if(!leaving.size)return false
 for(const p of t.people){
  if(!leaving.has(p))continue
  const exit=rememberExit(t,p,dying.has(p)?(p.life.body?.died||'老逝'):'迁出',dying.has(p)?'':place||'他乡',leaving)
  if(exit){
   lifeEvent(t,p,exit.reason,exit.destination)
   const partner=t.people[p.life.partner]
   if(partner&&!leaving.has(partner))lifeEvent(t,partner,dying.has(p)?'widowed':'separated')
  }
 }
 for(const p of leaving)if(p.round?.source?.reserved)returnSeed(t,p.round)
 onMove(t,plan,leaving,dying,YEAR_DAYS)
 removeResidents(t,leaving)
 f.reindexed=true
 if(!t.knowledge?.land&&!t.people.length&&typeof t.add==='function'){
  const reserved=reservedBeds(t)
  const housing=Number(t.society?.housing)
  const bedRoom=Number.isFinite(housing)&&housing>0?housing-reserved:2
  const count=Math.min(2,MAX_POP-reserved,bedRoom)
  if(count>0)t.add(count,null,'远亲')
 }
 return true
}

export function familyDay(t){
 const f=t.family
 if(!f||!Array.isArray(t.people))return
 normalize(f)
 const day=num(t.day,1)
 if(f.lastDay===day)return
 closeLifeYear(t,f.lastDay,day)
 f.lastDay=day
 for(const p of t.people)if(!p.life)registerAdult(t,p)
 const today=f.lastDay
 for(const p of t.people){
  const l=lifeOf(p)
  if(!l)continue
  l.age=Math.max(0,Math.floor((today-l.bornDay)/YEAR_DAYS))
  if(!f.journals?.[l.id])lifeEvent(t,p,'record')
 }
 if(f.lineage===true)lineageExits(t,f,day)
 knowledgeDay(t)
 const maturing=[]
 const kids=f.children.slice()
 for(const c of kids){
  if(c.body?.died){
   const exit=rememberExit(t,{life:c},c.body.died,'',new Set())
   if(exit)lifeEvent(t,c,exit.reason,exit.destination)
   f.children.splice(f.children.indexOf(c),1)
   continue
  }
  const target=Math.max(num(c.age,0),Math.floor((today-c.bornDay)/YEAR_DAYS))
  const ageCap=Math.min(target,ADULT_AGE)
  while(c.age<ageCap){
   c.age++
   growBody(c)
   if(c.age>=ADULT_AGE)continue
   const parents=(c.parents||[]).map(i=>t.people[i]).filter(Boolean)
   growMind(t,c,parents)
  }
  if(c.age>=ADULT_AGE)maturing.push(c)
  if(!f.journals?.[c.id])lifeEvent(t,c,'record')
 }
 for(const c of maturing)matureChild(t,c)
 deliverDue(t,f)
 matchAdults(t,f)
 startPregnancies(t,f)
 for(const p of t.people)if(p.life)adultDay(t,p)
}

function validAnchor(p){
 return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null
}

function childAnchor(t,c,age){
 const parents=Array.isArray(c.parents)?c.parents:[]
 const mother=validAnchor(t.people[parents[0]])
 const father=validAnchor(t.people[parents[1]])
 if(age<3)return mother||father
 let idx=-1
 if(Array.isArray(mother?.life?.kids))idx=mother.life.kids.indexOf(c.id)
 if(idx<0&&Array.isArray(father?.life?.kids))idx=father.life.kids.indexOf(c.id)
 if(idx<0)idx=0
 return (idx&1)===0?(father||mother):(mother||father)
}

export function childPosition(t,c){
 const f=t.family
 let child=c
 if(typeof c==='string'){
  child=f?.children?.find(k=>k.id===c)
  if(!child){
   for(const p of t.people||[]){if(p.life?.id===c){child=p.life;break}}
  }
 }
 if(!child)return {x:0,y:0}
 const age=Number.isFinite(child.age)?child.age:Math.max(0,Math.floor((num(t.day,1)-num(child.bornDay,1))/YEAR_DAYS))
 const h=hashStr(String(child.id||'C'))
 const phase=(h%10000)/10000*Math.PI*2
 const tsec=num(t.time,0)
 const anchor=childAnchor(t,child,age)
 if(!anchor){
  const [fx,fy]=resolveOutside(-.11+Math.cos(phase)*.01,.44+Math.sin(phase)*.01,'r',.006,.019)
  return {x:fx,y:fy}
 }
 const parents=Array.isArray(child.parents)?child.parents:[]
 const mother=validAnchor(t.people[parents[0]])
 const father=validAnchor(t.people[parents[1]])
 let idx=-1
 if(Array.isArray(mother?.life?.kids))idx=mother.life.kids.indexOf(child.id)
 if(idx<0&&Array.isArray(father?.life?.kids))idx=father.life.kids.indexOf(child.id)
 if(idx<0)idx=0
 const a=Number.isFinite(anchor.ang)?anchor.ang:phase
 const forwardX=Math.sin(a),forwardY=-Math.cos(a)
 const rightX=-Math.cos(a),rightY=-Math.sin(a)
 const stagger=((h>>5)%5)/5
 const sway=Math.sin(tsec*(1.6+age*.03)+phase)*(age<3?.0008:.0018)
 if(age<3){
  const sideDir=((h>>3)&1)?1:-1
  const back=.008+stagger*.006
  const side=(.007+stagger*.005)*sideDir
  const bx=anchor.x-forwardX*back+rightX*side+forwardX*sway
  const by=anchor.y-forwardY*back+rightY*side+forwardY*sway
  const [sx,sy]=resolveOutside(bx,by,'r',.002,.019)
  if(!segmentHitsObstacle(anchor.x,anchor.y,sx,sy,'coreR',.001))return {x:sx,y:sy}
  const [ax,ay]=resolveOutside(anchor.x,anchor.y,'r',.002,.019)
  return {x:ax,y:ay}
 }
 const slot=idx%3
 const baseAngle=slot===0?-.95:slot===2?.95:0
 const grow=clamp((age-3)/14,0,1)
 let dist=.033+grow*.003+stagger*.0015
 if(idx>=3)dist+=Math.floor(idx/3)*.005
 let placedX=0,placedY=0,hasPlaced=false
 let nearX=0,nearY=0,hasNear=false
 let clearX=0,clearY=0,hasClear=false
 for(let k=0;k<13;k++){
  const delta=k===0?0:(k&1?1:-1)*((k+1)>>1)*.38
  const theta=clamp(baseAngle+delta,-1.45,1.45)
  const back=dist*Math.cos(theta)
  const side=dist*Math.sin(theta)
  const bx=anchor.x-forwardX*back+rightX*side+forwardX*sway
  const by=anchor.y-forwardY*back+rightY*side+forwardY*sway
  const [sx,sy]=resolveOutside(bx,by,'r',.002,.019)
  if(segmentHitsObstacle(anchor.x,anchor.y,sx,sy,'coreR',.001))continue
  if(!hasClear){clearX=sx;clearY=sy;hasClear=true}
  const dd=Math.hypot(sx-anchor.x,sy-anchor.y)
  const inRange=dd>=.03&&dd<=.04
  if(inRange&&!hasNear){nearX=sx;nearY=sy;hasNear=true}
  const ox=sx-bx,oy=sy-by
  if(inRange&&ox*ox+oy*oy<=.006*.006){placedX=sx;placedY=sy;hasPlaced=true;break}
 }
 if(hasPlaced)return {x:placedX,y:placedY}
 if(hasNear)return {x:nearX,y:nearY}
 if(hasClear)return {x:clearX,y:clearY}
 const [ax,ay]=resolveOutside(anchor.x,anchor.y,'r',.002,.019)
 return {x:ax,y:ay}
}

function cloneMind(m){
 if(!m)return null
 return {
  axes:Array.isArray(m.axes)?m.axes.slice():[],
  innate:Array.isArray(m.innate)?m.innate.slice():[],
  practice:Array.isArray(m.practice)?m.practice.slice():[],
  history:Array.isArray(m.history)?m.history.slice():[],
  focus:typeof m.focus==='string'?m.focus:'',
  source:typeof m.source==='string'?m.source:'',
  traits:Array.isArray(m.traits)?m.traits.slice():[]
 }
}

function lineageView(life){
 return {
  line:typeof life.line==='string'?life.line:'',
  origin:typeof life.origin==='string'?life.origin:'',
  generation:Number.isInteger(life.generation)?life.generation:1,
  parentIds:Array.isArray(life.parentIds)?life.parentIds.slice():[],
  parentNames:Array.isArray(life.parentNames)?life.parentNames.slice():[],
  kinIds:Array.isArray(life.kinIds)?life.kinIds.slice():[],
  legacies:copyPlain(Array.isArray(life.legacies)?life.legacies:[])
 }
}

function copyPlain(v){
 if(Array.isArray(v))return v.map(copyPlain)
 if(v&&typeof v==='object'){
  const o={}
  for(const k of Object.keys(v))o[k]=copyPlain(v[k])
  return o
 }
 return v
}

export function familySummary(t,detailed=false){
 const f=t.family
 if(!f){
  const empty={births:0,adults:0,adultsNow:t.people?.length||0,children:0,population:t.people?.length||0,pregnancies:0,couples:0,reserved:0,history:[]}
  if(detailed)Object.assign(empty,{kidList:[],adultList:[],couples:[]})
  return empty
 }
 normalize(f)
 let pregnancies=0
 const adultList=[]
 let couples=0
 for(const p of t.people||[]){
  const l=lifeOf(p)
  if(!l)continue
  if(l.due>0)pregnancies++
  if(l.partner!==null&&l.partner!==undefined&&l.partner>p.i)couples++
  if(detailed){
   const row={
    i:p.i,id:l.id,name:l.name,sex:l.sex,age:l.age,bornDay:l.bornDay,
    parents:Array.isArray(l.parents)?l.parents.slice():[],
    partner:l.partner??null,kids:Array.isArray(l.kids)?l.kids.slice():[],due:l.due||0,
    preferred:Number.isInteger(p.preferred)?p.preferred:-1,
    skills:Array.isArray(p.skills)?p.skills.slice():[],
    focus:l.mind?.focus||'',source:l.mind?.source||'',traits:l.mind?.traits?.slice?.()||[],
    mind:cloneMind(l.mind)
   }
   if(f.lineage===true)Object.assign(row,lineageView(l))
   adultList.push(row)
  }
 }
 const population=(t.people?.length||0)+f.children.length
 const summary={
  births:f.births,adults:f.adults,adultsNow:t.people?.length||0,
  children:f.children.length,population,pregnancies,couples,
  reserved:reservedBeds(t),history:f.history.slice(0,detailed?30:6)
 }
 if(f.lineage===true){
  let elders=0
  for(const p of t.people||[]){const l=lifeOf(p);if(l&&num(l.age,0)>=60)elders++}
  Object.assign(summary,{
   deaths:num(f.deaths,0),arrivals:num(f.arrivals,0),departures:num(f.departures,0),
   bequests:num(f.bequests,0),maxGeneration:num(f.maxGeneration,1),elders
  })
 }
 if(detailed){
  summary.kidList=f.children.map(c=>{
   const row={
    id:c.id,name:c.name,sex:c.sex,age:c.age,bornDay:c.bornDay,
    parents:Array.isArray(c.parents)?c.parents.slice():[],
    partner:c.partner??null,kids:Array.isArray(c.kids)?c.kids.slice():[],due:c.due||0,
    focus:c.mind?.focus||'',source:c.mind?.source||'',traits:c.mind?.traits?.slice?.()||[],
    mind:cloneMind(c.mind)
   }
   if(f.lineage===true)Object.assign(row,lineageView(c))
   return row
  })
  summary.adultList=adultList
  if(f.lineage===true){
   summary.archive=copyPlain(Array.isArray(f.archive)?f.archive:[])
   summary.journeys=copyPlain(Array.isArray(f.journeys)?f.journeys:[])
  }
 }
 return summary
}

