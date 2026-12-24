import assert from 'node:assert/strict'
import {Tribe,maxPop} from './sim.js'
import {newFamily,registerAdult,familyDay,reservedBeds,familySummary,childPosition,kin} from './family.js'
import {TOPICS,makeMind,growMind,matureMind,adultDay,mindFactor,teach} from './education.js'
import {availableBeds} from './society.js'
import {familyPage,familyAction} from './familyPage.js'

const DT=1/30
const STEPS_PER_DAY=Math.round(6/DT)
const clone=x=>JSON.parse(JSON.stringify(x))
const step=(t,n=1)=>{for(let i=0;i<n;i++)t.tick(DT)}
const sum=a=>a.reduce((x,y)=>x+y,0)

function assertPlainData(v,seen=new Set()){
 if(v===null||v===undefined)return
 const ty=typeof v
 assert.ok(ty==='string'||ty==='number'||ty==='boolean'||ty==='object','report must contain plain data only')
 if(ty==='number'){assert.ok(Number.isFinite(v),'report numbers must be finite');return}
 if(ty!=='object')return
 assert.ok(!seen.has(v),'report must not contain cycles')
 seen.add(v)
 for(const k of Object.keys(v))assertPlainData(v[k],seen)
 seen.delete(v)
}

function assertMind(m,label='mind'){
 assert.ok(m&&typeof m==='object',label+' exists')
 assert.ok(Array.isArray(m.axes)&&m.axes.length===4,label+' axes')
 assert.ok(m.axes.every(v=>Number.isInteger(v)&&v>=0&&v<=100),label+' axes range')
 assert.ok(Array.isArray(m.innate)&&m.innate.length===4,label+' innate')
 assert.ok(m.innate.every(v=>Number.isInteger(v)&&v>=0&&v<=100),label+' innate range')
 assert.ok(Array.isArray(m.traits)&&m.traits.every(v=>typeof v==='string'&&v.length>0),label+' traits')
 assert.ok(Array.isArray(m.practice)&&m.practice.length===4,label+' practice')
 assert.ok(m.practice.every(v=>Number.isInteger(v)&&v>=0&&v<=100),label+' practice range')
 assert.ok(Array.isArray(m.history)&&m.history.every(v=>typeof v==='string'),label+' history')
 assert.equal(typeof m.focus,'string',label+' focus')
 assert.ok(m.focus===''||Object.hasOwn(TOPICS,m.focus),label+' focus topic')
 assert.ok(m.source===''||m.source==='player'||m.source==='ai',label+' source')
}

function assertLife(life,{adult=false,child=false}={}){
 assert.ok(life&&typeof life==='object','life object')
 assert.equal(typeof life.id,'string')
 assert.ok(/^[AC]\d+$/.test(life.id),'life id format '+life.id)
 assert.equal(typeof life.name,'string')
 assert.ok(life.name.length>=2&&/[\u4e00-\u9fff]/.test(life.name),'Chinese name '+life.name)
 assert.ok(!/[:：;；]/.test(life.name),'name must not contain colon or semicolon')
 assert.ok(life.sex==='f'||life.sex==='m')
 assert.ok(Number.isInteger(life.bornDay))
 assert.ok(Number.isInteger(life.age)&&life.age>=0)
 if(adult)assert.ok(life.age>=18,'adult life age')
 if(child)assert.ok(life.age>=0&&life.age<=17,'child life age')
 assert.ok(Array.isArray(life.parents)&&life.parents.every(Number.isInteger))
 assert.ok(life.partner===null||(Number.isInteger(life.partner)&&life.partner>=0))
 assert.ok(Array.isArray(life.kids)&&life.kids.every(k=>typeof k==='string'))
 assert.ok(life.due===0||(Number.isInteger(life.due)&&life.due>=0))
 if(life.due>0)assert.equal(life.sex,'f','only mothers have due')
 if(life.sex==='m')assert.equal(life.due,0)
 assertMind(life.mind,'life '+life.id+' mind')
}

function closeKinByData(t,a,b){
 const la=a.life,lb=b.life
 if(la.parents.includes(b.i)||lb.parents.includes(a.i))return true
 if(la.parents.length&&lb.parents.length&&la.parents.some(x=>lb.parents.includes(x)))return true
 return false
}

function assertPartners(t){
 for(const p of t.people){
  const l=p.life
  if(l.partner==null)continue
  assert.ok(Number.isInteger(l.partner)&&l.partner>=0&&l.partner<t.people.length,'partner index valid')
  assert.notEqual(l.partner,p.i,'partner cannot be self')
  const q=t.people[l.partner]
  assert.equal(q.life.partner,p.i,'partner should be mutual')
  assert.equal(closeKinByData(t,p,q),false,'partners cannot be close kin')
  assert.equal(kin(t,p,q),false,'kin must reject close partners')
 }
}

function validateTribe(t,{checkHousing=false}={}){
 assert.ok(t.family&&typeof t.family==='object')
 assert.ok(Array.isArray(t.family.children))
 assert.ok(Array.isArray(t.family.history)&&t.family.history.every(h=>typeof h==='string'))
 assert.ok(Number.isInteger(t.family.births)&&t.family.births>=0)
 assert.ok(Number.isInteger(t.family.adults)&&t.family.adults>=0)
 assert.equal(t.count,t.people.length)
 assert.equal(t.population,t.count+t.family.children.length)
 assert.ok(t.count<=maxPop&&t.population<=maxPop)
 const ids=new Set()
 for(let i=0;i<t.people.length;i++){
  const p=t.people[i]
  assert.equal(p.i,i,'p.i must remain array index')
  assert.ok(p.life,'every adult has life')
  assertLife(p.life,{adult:true})
  if(p.life.id.startsWith('A'))assert.equal(p.life.id,'A'+i,'initial adult uid')
  assert.ok(!ids.has(p.life.id),'duplicate life id '+p.life.id)
  ids.add(p.life.id)
  if(p.life.partner!=null){
   assert.ok(Number.isInteger(p.life.partner)&&p.life.partner>=0&&p.life.partner<t.people.length)
   assert.notEqual(p.life.partner,i)
  }
 }
 for(const c of t.family.children){
  assertLife(c,{child:true})
  assert.equal(c.due,0,'child has no due day')
  assert.ok(!ids.has(c.id),'duplicate life id '+c.id)
  ids.add(c.id)
 }
 const pregnant=t.people.filter(p=>p.life&&p.life.due>0).length
 const reserved=reservedBeds(t)
 assert.ok(Number.isInteger(reserved)&&reserved>=0)
 assert.equal(reserved,t.family.children.length+pregnant,'reserved = children + pregnancies')
 if(t.society){
  const beds=availableBeds(t)
  assert.equal(beds,Math.max(0,t.society.housing-t.count-reserved),'availableBeds deducts children and pregnancies')
  assert.ok(beds>=0)
  if(checkHousing&&t.society.housing>0){
   assert.ok(t.count+reserved<=t.society.housing,'count and reserved beds must stay within housing')
  }
 }
}

function makeChild(id,{name='林小满',sex='f',bornDay=1,age=3,parents=[],mind}={}){
 return {id,name,sex,bornDay,age,parents:parents.slice(),partner:null,kids:[],due:0,
  mind:mind||makeMind(763,id,[])}
}

const realFetch=globalThis.fetch
let fetchCalls=0
globalThis.fetch=()=>{fetchCalls++;throw new Error('network disabled during offline test')}

try{
 // 0. 模块契约与纯函数
 {
  assert.deepEqual(TOPICS,{forage:'采集',wood:'林木',craft:'工艺',ritual:'祭仪'})
  const f1=newFamily(),f2=newFamily()
  assert.ok(f1&&typeof f1==='object')
  assert.ok(Array.isArray(f1.children)&&f1.children.length===0)
  assert.equal(f1.births,0)
  assert.equal(f1.adults,0)
  assert.ok(Array.isArray(f1.history))
  assert.notEqual(f1,f2)
  for(const k of Object.keys(TOPICS))assert.ok(typeof TOPICS[k]==='string'&&TOPICS[k].length>0)

  const parent={i:0,life:{mind:{axes:[82,74,62,55],innate:[82,74,62,55],traits:['好奇'],practice:[64,52,38,24],history:[],focus:'wood',source:'player'}}}
  const m1=makeMind(763,'C1',[parent]),m2=makeMind(763,'C1',[parent])
  assertMind(m1,'makeMind')
  assert.deepEqual(m1,m2,'makeMind deterministic')
  assert.deepEqual(m1.innate,m1.axes,'innate records initial axes')
  assert.notEqual(m1.axes,m2.axes,'makeMind arrays independent')
  const mNo=makeMind(763,'C1',[])
  assertMind(mNo,'makeMind no parents')
  assert.notDeepEqual(m1,mNo,'parents influence makeMind')
  console.log('PASS family API shape, TOPICS and deterministic minds')
 }

 // 1. 起源开局成人：人格可观测、统计一致、1/30 推进确定
 {
  const t=new Tribe(763,'origins')
  validateTribe(t)
  assert.equal(t.count,8)
  assert.equal(t.population,t.count)
  assert.equal(t.family.children.length,0)
  for(const p of t.people){
   const profile=t.profile(p.i)
   assert.ok(profile)
   assert.equal(t.nameOf(p.i),p.life.name)
   assert.equal(profile.name,p.life.name)
   assert.ok(profile.life&&profile.life.id===p.life.id)
   assert.deepEqual(profile.life.mind.axes,p.life.mind.axes)
   assertPlainData(profile.life.mind)
  }
  const famBefore=JSON.stringify(t.family)
  const s1=familySummary(t,false),s2=familySummary(t,true)
  assertPlainData(s1);assertPlainData(s2)
  assert.deepEqual(familySummary(t,false),s1,'familySummary deterministic')
  assert.equal(JSON.stringify(t.family),famBefore,'familySummary does not mutate family')
  assert.doesNotThrow(()=>JSON.stringify(t.snapshot()))
  assertPlainData(t.snapshot())

  const a=new Tribe(763,'origins'),b=new Tribe(763,'origins')
  step(a,STEPS_PER_DAY);step(b,STEPS_PER_DAY)
  assert.deepEqual(a.snapshot(),b.snapshot(),'1/30 progression deterministic')
  validateTribe(a)
  assert.ok(a.family.births>=0)
  console.log('PASS origins adult lives, observability and deterministic 1/30 ticks')
 }

 // 2. 结伴不近亲、出生占床、床位与人头不越界
 {
  const t=new Tribe(763,'origins')
  let guard=0
  while(t.society.dawn<3&&guard++<36000){
   t.tick(DT)
   if(guard%STEPS_PER_DAY===0)validateTribe(t)
  }
  assert.ok(t.society.dawn>=3,'origins should complete dawn at 1/30')
  t.society.extraBeds=Math.max(t.society.extraBeds,40)
  const housingDay=t.day
  let settle=0
  while(t.day===housingDay&&settle++<STEPS_PER_DAY*2)t.tick(DT)
  assert.ok(t.society.housing>=40,'extra beds should materialize')
  t.food=200;t.wood=100

  let lastDay=t.day
  let sawPartner=t.people.some(p=>p.life.partner!=null)
  if(sawPartner)assertPartners(t)
  const knownIds=new Set(t.family.children.map(c=>c.id))
  let births=0,loop=0
  while(loop++<24000&&!(sawPartner&&births>0)){
   t.tick(DT)
   if(t.day===lastDay)continue
   lastDay=t.day
   if(t.food<60)t.food+=100
   validateTribe(t,{checkHousing:true})
   if(!sawPartner&&t.people.some(p=>p.life.partner!=null)){
    sawPartner=true
    assertPartners(t)
   }
   const fresh=t.family.children.filter(c=>!knownIds.has(c.id))
   for(const c of fresh){
    births++
    assertLife(c,{child:true})
    assert.ok(c.id.startsWith('C'),'child uid starts with C')
    assert.equal(c.age,0)
    assert.equal(c.bornDay,t.day)
    assert.equal(c.due,0)
    assert.equal(c.partner,null)
    assert.deepEqual(c.kids,[])
    assert.equal(c.parents.length,2)
    const mother=t.people[c.parents[0]],father=t.people[c.parents[1]]
    assert.ok(mother&&father,'both parents are adults')
    assert.equal(mother.life.sex,'f')
    assert.equal(father.life.sex,'m')
    assert.ok(mother.life.kids.includes(c.id),'mother records child uid')
    assert.ok(father.life.kids.includes(c.id),'father records child uid')
    assert.equal(mother.life.due,0,'mother due clears on birth')
    assert.ok(!knownIds.has(c.id))
    const pos=childPosition(t,c)
    assert.ok(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y),'childPosition finite')
    knownIds.add(c.id)
   }
   if(fresh.length){
    assert.ok(t.family.births>=1)
    assert.ok(t.family.history.length>=1)
    assert.ok(t.family.history.every(h=>typeof h==='string'))
   }
  }
  assert.ok(sawPartner,'adults should form a partnership')
  assert.ok(births>0,'a child should be born')
  assertPartners(t)
  validateTribe(t,{checkHousing:true})
  assert.ok(t.family.births>=1)
  assertPlainData(familySummary(t,true))
  console.log('PASS non-kin partnership, birth reserves bed and population stays bounded')
 }

 // 3. 教育：双亲影响、不同选择不同结果、防重复刷技能、成年落实技能
 {
  const t=new Tribe(763,'origins')
  const child=makeChild('C70',{age:6,mind:makeMind(763,'C70',[])})
  t.family.children.push(child)
  const practice0=child.mind.practice.slice()
  assert.equal(teach(t,{id:'C70',topic:'forage',source:'player'}),true)
  assert.equal(child.mind.focus,'forage')
  assert.equal(child.mind.source,'player')
  assert.equal(teach(t,{id:'C70',topic:'forage',source:'player'}),false)
  assert.deepEqual(child.mind.practice,practice0,'teach must not directly add practice')
  assert.equal(teach(t,{id:'C70',topic:'craft',source:'ai'}),true)
  assert.equal(child.mind.focus,'craft')
  assert.equal(child.mind.source,'ai')
  assert.equal(teach(t,{id:'C70',topic:'farm',source:'player'}),false)
  assert.equal(teach(t,{id:'C99',topic:'wood',source:'player'}),false)
  assert.equal(teach(t,{id:'C70',topic:'wood',source:'bot'}),false)
  const young=makeChild('C71',{age:2,mind:makeMind(763,'C71',[])})
  const old=makeChild('C72',{age:18,mind:makeMind(763,'C72',[])})
  const top=makeChild('C73',{age:17,mind:makeMind(763,'C73',[])})
  t.family.children.push(young,old,top)
  assert.equal(teach(t,{id:'C71',topic:'wood',source:'player'}),false)
  assert.equal(teach(t,{id:'C72',topic:'wood',source:'player'}),false)
  assert.equal(teach(t,{id:'C73',topic:'wood',source:'player'}),true)

  const parentMind={axes:[50,50,50,50],innate:[50,50,50,50],traits:[],practice:[0,0,0,0],history:[],focus:'',source:''}
  const parentsLow=[{i:0,skills:[0,0,0,0],preferred:-1,job:-1,life:{sex:'m',mind:clone(parentMind)}}]
  const parentsHigh=[{i:0,skills:[60,20,70,10],preferred:2,job:2,life:{sex:'m',mind:clone(parentMind)}}]
  const baseMind=makeMind(763,'C80',[])
  baseMind.focus='craft'
  baseMind.practice=[0,0,0,0]
  const cLow=makeChild('C80',{age:5,mind:clone(baseMind)})
  const cHigh=makeChild('C80',{age:5,mind:clone(baseMind)})
  t.day=20
  growMind(t,cLow,parentsLow)
  growMind(t,cHigh,parentsHigh)
  assert.ok(sum(cHigh.mind.practice)>sum(cLow.mind.practice),'both parents still shape birthday growth')
  assert.notDeepEqual(cHigh.mind.practice,cLow.mind.practice)

  const growWith=focus=>{
   const tx=new Tribe(763,'origins')
   const c=makeChild('C30',{age:3,mind:makeMind(763,'C30',[])})
   tx.family.children.push(c)
   assert.equal(teach(tx,{id:'C30',topic:focus,source:focus==='forage'?'player':'ai'}),true)
   for(let age=3;age<=17;age++){
    c.age=age
    tx.day=age*4
    growMind(tx,c,[])
   }
   return c
  }
  const cForage=growWith('forage'),cCraft=growWith('craft')
  assert.notDeepEqual(cForage.mind.practice,cCraft.mind.practice,'different choices diverge')
  assert.ok(cForage.mind.practice[0]>cForage.mind.practice[2],'forage choice grows forage')
  assert.ok(cCraft.mind.practice[2]>cCraft.mind.practice[0],'craft choice grows craft')
  assert.notDeepEqual(cForage.mind.history,cCraft.mind.history)

  const pMature={i:0,skills:[0,0,0,0],life:null}
  const cMature=makeChild('C40',{age:18,mind:makeMind(763,'C40',[])})
  cMature.mind.focus='craft'
  cMature.mind.practice=[5,5,32,5]
  pMature.life=cMature
  assert.equal(matureMind(pMature,cMature),true)
  assert.ok(pMature.skills[2]>=1&&sum(pMature.skills)>0,'matureMind grants skills')
  assert.equal(pMature.life.mind,cMature.mind)

  const tDay=new Tribe(763,'origins')
  const pDay=tDay.people[0]
  pDay.job=0
  let changed=false
  for(let day=1;day<=16;day++){
   tDay.day=day
   const before=JSON.stringify(pDay.life.mind)
   adultDay(tDay,pDay)
   if(JSON.stringify(pDay.life.mind)!==before)changed=true
  }
  assert.ok(changed,'adultDay eventually grows working mind')
  tDay.day=40
  adultDay(tDay,pDay)
  const once=clone(pDay.life.mind.practice)
  adultDay(tDay,pDay)
  assert.deepEqual(pDay.life.mind.practice,once,'adultDay is idempotent within a day')
  for(const p of t.people){
   const factor=mindFactor(p)
   assert.ok(Number.isFinite(factor)&&factor>=0.9&&factor<=1.1,'mindFactor near 1')
  }
  console.log('PASS education growth, teach guards, divergent choices and maturity')
 }

 // 4. 教育接口不消费 t.r()
 {
  const a=new Tribe(763,'origins'),b=new Tribe(763,'origins')
  a.day=b.day=8
  const ca=makeChild('C55',{age:6,mind:makeMind(763,'C55',[])})
  a.family.children.push(ca)
  const parent={life:{mind:{axes:[70,60,50,40],innate:[70,60,50,40],traits:[],practice:[30,20,10,0],history:[],focus:'wood',source:''}}}
  growMind(a,ca,[parent])
  adultDay(a,a.people[0])
  teach(a,{id:'C55',topic:'wood',source:'player'})
  const fakeAdult={i:0,skills:[0,0,0,0],life:ca}
  matureMind(fakeAdult,ca)
  mindFactor(a.people[0])
  assert.deepEqual([a.r(),a.r(),a.r()],[b.r(),b.r(),b.r()],'education must not consume t.r()')
  console.log('PASS education does not consume the simulation random stream')
 }

 // 5. 18 岁毕业成为成人并保留 uid、父母、姓名、特质，可工作
 {
  const t=new Tribe(763,'origins')
  t.time=(80-1)*6
  t.day=80
  t.society.housing=48
  t.society.extraBeds=40
  t.food=100
  const mother=t.people.find(p=>p.life.sex==='f'&&p.life.id.startsWith('A')&&p.life.due===0)
  const father=t.people.find(p=>p.life.sex==='m'&&p.life.id.startsWith('A'))
  assert.ok(mother&&father)
  const childId='C1'
  const mind=makeMind(t.seed,childId,[mother,father])
  mind.focus='craft';mind.source='player';mind.practice=[8,6,34,10]
  mind.traits=['好奇','巧手'];mind.history=['3岁 开始学艺']
  const child={id:childId,name:'林小满',sex:'f',bornDay:t.day-71,age:17,parents:[mother.i,father.i],partner:null,kids:[],due:0,mind}
  t.family.children.push(child)
  mother.life.kids.push(childId)
  father.life.kids.push(childId)
  validateTribe(t)
  const countBefore=t.count,adultsBefore=t.family.adults,dayBefore=t.day
  step(t,STEPS_PER_DAY)
  assert.equal(t.day,dayBefore+1)
  assert.equal(t.family.children.some(c=>c.id===childId),false,'graduate leaves children list')
  assert.equal(t.family.adults,adultsBefore+1)
  assert.equal(t.count,countBefore+1)
  assert.equal(t.people.length,countBefore+1)
  const adult=t.people[t.people.length-1]
  assert.equal(adult.i,t.people.length-1,'graduated adult keeps array index')
  assert.ok(adult.life)
  assert.equal(adult.life.id,childId,'uid retained')
  assert.equal(adult.life.name,'林小满','name retained')
  assert.deepEqual(adult.life.parents,[mother.i,father.i],'parents retained')
  assert.equal(adult.life.due,0)
  assert.ok(adult.life.age>=18)
  for(const tr of ['好奇','巧手'])assert.ok(adult.life.mind.traits.includes(tr),'trait retained '+tr)
  assert.equal(adult.life.mind.focus,'craft')
  assert.equal(adult.life.mind.source,'player')
  assert.ok(sum(adult.skills)>0,'maturity converts practice to skills')
  assert.ok(Number.isInteger(adult.job)&&adult.job>=-1&&adult.job<=4)
  t.direct(new Set([adult.i]),0)
  assert.equal(adult.job,0,'graduated adult can take work')
  assert.equal(t.profile(adult.i).name,'林小满')
  assert.equal(kin(t,mother,adult),true,'mother and adult child are kin')
  assert.equal(kin(t,father,adult),true,'father and adult child are kin')
  assert.equal(kin(t,mother,father),false,'unrelated parents are not kin')
  assert.equal(t.population,t.count+t.family.children.length)
  validateTribe(t)
  console.log('PASS age 18 graduation retains uid, parents, name and traits and can work')
 }

 // 5.5 家族页真实UI数据、阶段、双亲跳转与动作回归
 {
  const advanceToDay=(t,target)=>{
   let guard=0
   while(t.day<target&&guard++<target*STEPS_PER_DAY*3){
    t.tick(DT)
    if(t.food<60)t.food+=100
   }
   assert.equal(t.day,target,'advanced to day '+target)
  }
  const checkProfile=(row,life,label)=>{
   const f=row&&row.family
   assert.ok(f,label+' profile data')
   assert.equal(f.kind,'profile',label+' profile kind')
   assert.equal(f.id,life.id,label+' profile id')
   assert.equal(f.sex,life.sex,label+' profile sex')
   assert.equal(f.age,life.age,label+' profile age')
   assert.deepEqual(f.axes,life.mind.axes,label+' profile axes')
   assert.deepEqual(f.innate,life.mind.innate,label+' profile innate')
   assert.notEqual(f.axes,life.mind.axes,label+' profile axes copied')
   assert.notEqual(f.innate,life.mind.innate,label+' profile innate copied')
  }
  const noopCtx=()=>({toast:()=>{},paint:()=>{},study:{record:()=>{}}})

  // 第1天先打开家族页，再推进到第50天，不应锁死第一位成人
  const tDay1=new Tribe(763,'origins')
  assert.equal(tDay1.day,1)
  assert.equal(tDay1.family.children.length,0)
  const page1=familyPage(tDay1)
  assert.equal(page1.key,'family')
  checkProfile(page1.rows[0],tDay1.people[0].life,'day1 adult')
  advanceToDay(tDay1,50)
  const page1Later=familyPage(tDay1)
  checkProfile(page1Later.rows[0],tDay1.family.children.find(c=>c.id===page1Later.rows[0].family.id),'day50 default child after day1 open')
  assert.ok(page1Later.rows[0].family.id.startsWith('C'),'day50 opens on child instead of locked adult')

  // 第50天真实家族数据
  const t=new Tribe(763,'origins')
  advanceToDay(t,50)
  let page=familyPage(t)
  const c1=t.family.children.find(c=>c.id==='C1')
  assert.ok(c1,'day50 has default child C1')
  checkProfile(page.rows[0],c1,'day50 default child')
  const topicRowsOf=p=>p.rows.filter(r=>r.family&&r.family.kind==='topic')
  const parentRowsOf=p=>p.rows.filter(r=>r.cmd&&r.cmd.act==='adult')
  let topics=topicRowsOf(page)
  assert.equal(topics.length,4,'child page shows four directions')
  assert.deepEqual(topics.map(r=>r.family.topic).sort(),Object.keys(TOPICS).sort())
  const parents=parentRowsOf(page)
  assert.equal(parents.length,2,'child page has mother and father jumps')
  assert.ok(c1.parents.every(i=>Number.isInteger(i)&&t.people[i]&&t.people[i].life))
  assert.deepEqual(parents.map(r=>r.cmd.index).sort(),c1.parents.slice().sort())

  // 双亲跳转与手动选择成人保持
  for(const pr of parents){
   const res=await familyAction(t,pr.cmd,noopCtx())
   assert.equal(res.ok,true,'parent jump action')
   const adultLife=t.people[pr.cmd.index].life
   const adultPage=familyPage(t)
   checkProfile(adultPage.rows[0],adultLife,'parent '+adultLife.id)
   const again=familyPage(t)
   checkProfile(again.rows[0],adultLife,'manual adult stays selected')
  }
  assert.equal((await familyAction(t,{op:'family',act:'child',id:c1.id},noopCtx())).ok,true)
  page=familyPage(t)
  checkProfile(page.rows[0],c1,'back to child')

  // 每个孩子都能打开四个方向
  const children=t.family.children.slice()
  assert.ok(children.length>0)
  for(const child of children){
   assert.equal((await familyAction(t,{op:'family',act:'child',id:child.id},noopCtx())).ok,true,'select '+child.id)
   const p=familyPage(t)
   checkProfile(p.rows[0],child,'child '+child.id)
   const tr=topicRowsOf(p)
   assert.equal(tr.length,4,'child '+child.id+' has four directions')
   assert.deepEqual(tr.map(r=>r.family.topic).sort(),Object.keys(TOPICS).sort(),'child '+child.id+' direction keys')
   assert.ok(tr.every(r=>r.cmd&&r.cmd.act==='topic'&&r.cmd.id===child.id),'topic actions target '+child.id)
  }

  // 三个阶段：幼儿不能教、学龄可通过真实行命令教课、成年后继续跟踪
  const infant=t.family.children.find(c=>c.age<3)
  assert.ok(infant,'day50 has infant child')
  assert.equal((await familyAction(t,{op:'family',act:'child',id:infant.id},noopCtx())).ok,true)
  page=familyPage(t)
  checkProfile(page.rows[0],infant,'infant stage')
  const infantTopic=topicRowsOf(page)[0]
  assert.ok(infantTopic.reason.includes('未满三岁'),'infant cannot be taught')
  const infantRes=await familyAction(t,infantTopic.cmd,noopCtx())
  assert.equal(infantRes.ok,false,'infant teach rejected')
  assert.equal(infant.mind.focus,'','infant focus unchanged')

  assert.equal((await familyAction(t,{op:'family',act:'child',id:c1.id},noopCtx())).ok,true)
  page=familyPage(t)
  checkProfile(page.rows[0],c1,'school stage')
  assert.ok(c1.age>=3&&c1.age<=17,'C1 is school age at day50')
  const teachRow=topicRowsOf(page).find(r=>r.cmd.topic!==c1.mind.focus)
  assert.ok(teachRow,'teachable direction row')
  const toast=[]
  const teachRes=await familyAction(t,teachRow.cmd,{...noopCtx(),toast:t=>toast.push(t)})
  assert.equal(teachRes.ok,true,'familyAction teaches through row command')
  assert.equal(c1.mind.focus,teachRow.cmd.topic,'lesson focus applied')
  assert.equal(c1.mind.source,'player','lesson source applied')
  assert.ok(toast.length>0&&!/[:：;；]/.test(toast[0]),'lesson toast has no colon or semicolon')

  // focus 行命令走 view.followFamily
  page=familyPage(t)
  const followed=[]
  const view={followFamily(life){followed.push(life);return true}}
  const focusRes=await familyAction(t,page.rows[0].cmd,{...noopCtx(),view})
  assert.equal(focusRes.ok,true,'focus action succeeds')
  assert.equal(followed.length,1,'view.followFamily called')
  assert.ok(followed[0]&&followed[0].id==='C1','view follows selected child')

  // 成年后默认孩子仍按 id 续跟踪，不退回首成人
  let guard=0
  while(!t.people.some(p=>p.life.id==='C1')&&t.day<120&&guard++<120*STEPS_PER_DAY*3){
   t.tick(DT)
   if(t.food<60)t.food+=100
  }
  const adultC1=t.people.find(p=>p.life.id==='C1')
  assert.ok(adultC1&&adultC1.life.age>=18,'C1 matures into adult')
  assert.equal(t.family.children.some(c=>c.id==='C1'),false,'C1 leaves child list')
  const adultPage=familyPage(t)
  checkProfile(adultPage.rows[0],adultC1.life,'adult tracked child')
  assert.equal(adultPage.rows[0].family.id,'C1','default child id remains tracked after adulthood')
  assert.equal(topicRowsOf(adultPage).length,0,'adult stage has no child topic directions')
  console.log('PASS family page real UI profiles, three stages, parent jumps, four directions and actions')
 }

 // 6. 旧版与无家庭模式禁用，离线可用
 {
  const classic=new Tribe(763)
  assert.equal(classic.family,undefined)
  assert.ok(classic.people.every(p=>p.life===undefined))
  assert.equal(reservedBeds(classic),0)
  step(classic,60)
  assert.equal(classic.family,undefined)
  assert.equal(classic.population,classic.count)

  const noFam=new Tribe(763,'origins',false)
  assert.equal(noFam.family,undefined)
  assert.equal(reservedBeds(noFam),0)
  step(noFam,STEPS_PER_DAY)
  assert.equal(noFam.family,undefined)
  assert.equal(noFam.population,noFam.count)

  assert.equal(fetchCalls,0,'family and education features must work offline')
  console.log('PASS classic and old-style saves stay family-free and offline operation works')
 }
}finally{
 if(realFetch===undefined)delete globalThis.fetch
 else globalThis.fetch=realFetch
}
