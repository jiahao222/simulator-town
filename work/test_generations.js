import assert from 'node:assert/strict'
import {Tribe,maxPop} from './sim.js'
import {createStudy} from './study.js'
import {newFamily,reservedBeds,kin,familySummary} from './family.js'
import {availableBeds} from './society.js'
import {initRoot,initDescendant,nearKin,rememberExit} from './lineage.js'
import {removeResidents} from './population.js'
import {recordArrivals,migrationLimit,chooseEmigrants} from './migration.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'

const DT=1/30,DAY_TICKS=180,SKILLS=['采集','林木','工艺','祭仪']
const clone=x=>JSON.parse(JSON.stringify(x))
const ticks=(t,study,n)=>{while(n--){t.tick(DT);if(study)study.step(t)}}
const advance=(t,days,study)=>{const end=t.day+days;let guard=0;while(t.day<end&&guard++<days*DAY_TICKS*3+1000){t.tick(DT);if(study)study.step(t)};assert.ok(t.day>=end,'模拟未到达目标天数')}
const isText=s=>typeof s==='string'&&s.trim().length>0
const isZh=s=>isText(s)&&/[\u4e00-\u9fff]/.test(s)&&!/[:：;；]/.test(s)
const isId=s=>isText(s)&&!/[:：;；]/.test(s)
const skillName=s=>SKILLS.includes(s)

function assertLife(life,{descendant=false}={}){
 assert.ok(life&&typeof life==='object','life exists')
 assert.ok(isId(life.id),'stable life id '+life.id)
 assert.ok(isText(life.name),'life name')
 assert.ok(life.sex==='f'||life.sex==='m','life sex')
 assert.ok(Number.isInteger(life.generation)&&life.generation>=1,'generation')
 assert.ok(isZh(life.line),'line Chinese '+life.line)
 assert.ok(isZh(life.origin),'origin Chinese '+life.origin)
 assert.ok(Number.isFinite(life.lifespan)&&life.lifespan>0,'lifespan hidden numeric')
 assert.ok(Array.isArray(life.parentIds),'permanent parentIds')
 assert.ok(Array.isArray(life.parentNames),'permanent parentNames')
 assert.ok(life.parentIds.every(isId)&&life.parentNames.every(x=>typeof x==='string'))
 assert.ok(Array.isArray(life.kinIds)&&life.kinIds.every(isId),'kinIds')
 assert.ok(Array.isArray(life.kids)&&life.kids.every(isId),'kids stable ids')
 assert.ok(Array.isArray(life.legacies)&&life.legacies.length<=6,'legacies bounded')
 for(const leg of life.legacies){
  assert.ok(Number.isInteger(leg.day)&&leg.day>=1)
  assert.ok(isId(leg.fromId)&&isText(leg.fromName))
  assert.ok(skillName(leg.skill),'legacy skill '+leg.skill)
  assert.ok(Number.isFinite(leg.gain)&&leg.gain>0,'legacy gain')
 }
 if(descendant){
  assert.equal(life.parentIds.length,2,'descendant keeps two permanent parent ids')
  assert.equal(life.parentNames.length,2,'descendant parent names')
  assert.ok(life.generation>=2,'descendant generation')
 }
}

function assertArchiveEntry(e,dayNow){
 assert.ok(isId(e.id)&&isText(e.name))
 assert.ok(Number.isInteger(e.age)&&e.age>=0)
 assert.ok(Number.isInteger(e.day)&&e.day>=1&&e.day<=dayNow)
 assert.ok(e.sex==='f'||e.sex==='m')
 assert.ok(e.reason==='老逝'||e.reason==='迁出')
 assert.ok(isZh(e.destination),'destination Chinese')
 assert.ok(Number.isInteger(e.generation)&&e.generation>=1)
 assert.ok(isZh(e.line),'archive line Chinese')
 assert.ok(e.heirId===null||isId(e.heirId))
 assert.ok(e.heirName===null||typeof e.heirName==='string')
 assert.ok(skillName(e.skill),'archive skill')
 assert.ok(Number.isFinite(e.gain)&&e.gain>=0)
 assert.ok(Array.isArray(e.parentNames)&&e.parentNames.every(x=>typeof x==='string'))
 assert.ok(Array.isArray(e.kids)&&e.kids.every(isId))
}

function assertJourney(j,dayNow){
 assert.ok(Number.isInteger(j.day)&&j.day>=1&&j.day<=dayNow)
 assert.ok(j.kind==='迁入'||j.kind==='迁出')
 assert.ok(isZh(j.place),'journey place Chinese '+j.place)
 assert.ok(isText(j.reason),'journey reason')
 assert.ok(Number.isInteger(j.count)&&j.count>=1)
 assert.ok(Array.isArray(j.names)&&j.names.length===j.count)
 assert.ok(j.names.every(isZh),'journey names Chinese')
}

function assertDenseIds(t){
 assert.equal(t.count,t.people.length,'count matches people')
 assert.equal(t.population,t.count+t.family.children.length,'population includes children')
 assert.ok(t.population<=maxPop,'population bounded by maxPop')
 const seen=new Set()
 for(let i=0;i<t.people.length;i++){
  const p=t.people[i]
  assert.equal(p.i,i,'p.i remains dense index')
  assert.ok(!seen.has(p.life.id),'duplicate adult id '+p.life.id)
  seen.add(p.life.id)
 }
 for(const c of t.family.children){
  assert.ok(!seen.has(c.id),'duplicate child id '+c.id)
  seen.add(c.id)
 }
 return seen
}

function assertLineageInvariants(t,{checkHousing=true,checkStats=true}={}){
 const f=t.family
 assert.ok(f&&f.lineage===true,'lineage world')
 const seen=assertDenseIds(t)
 if(checkHousing){
  const pregnant=t.people.filter(p=>p.life?.due>0).length
  assert.equal(reservedBeds(t),f.children.length+pregnant,'reserved beds exact')
  assert.ok(f.children.every(c=>c.age>=0&&c.age<18&&c.due===0))
  if(t.society){
   assert.equal(availableBeds(t),Math.max(0,t.society.housing-t.count-reservedBeds(t)),'available beds')
   if(t.society.housing>0)assert.ok(t.count+reservedBeds(t)<=t.society.housing,'beds do not overflow housing')
  }
 }
 for(const p of t.people){
  const l=p.life
  assert.ok(l,'adult life')
  assertLife(l)
  assert.ok(Array.isArray(l.parents))
  assert.ok(Array.isArray(p.skills)&&p.skills.length===4&&p.skills.every(v=>Number.isFinite(v)&&v>=0))
  for(const idx of l.parents){
   assert.ok(Number.isInteger(idx),'parent index integer')
   if(idx>=0){
    assert.ok(idx<t.people.length,'live parent index in range')
    const parent=t.people[idx]
    assert.ok(l.parentIds.length===0||l.parentIds.includes(parent.life.id),'parent index points to permanent parent')
    assert.notEqual(parent,p,'parent cannot be self')
   }
  }
  if(l.partner!=null){
   assert.ok(Number.isInteger(l.partner)&&l.partner>=0&&l.partner<t.people.length,'partner index valid')
   const q=t.people[l.partner]
   assert.notEqual(q,p,'partner cannot be self')
   assert.equal(q.life.partner,p.i,'partner mutual')
  }
 }
 for(const c of f.children){
  assertLife(c,{descendant:true})
  assert.ok(Array.isArray(c.parents)&&c.parents.length>=2)
  for(const idx of c.parents){
   assert.ok(Number.isInteger(idx))
   if(idx>=0){
    assert.ok(idx<t.people.length)
    assert.ok(c.parentIds.includes(t.people[idx].life.id),'child parent index points to permanent parent')
   }
  }
  assert.equal(c.partner,null,'minor has no partner')
 }
 if(!checkStats)return
 for(const key of ['deaths','arrivals','departures','bequests'])assert.ok(Number.isInteger(f[key])&&f[key]>=0,key+' integer')
 assert.ok(Number.isInteger(f.maxGeneration)&&f.maxGeneration>=1,'maxGeneration integer')
 assert.ok(Array.isArray(f.archive)&&f.archive.length<=96,'archive bounded')
 assert.ok(Array.isArray(f.journeys)&&f.journeys.length<=24,'journeys bounded')
 assert.ok(Array.isArray(f.history)&&f.history.length<=60,'family history bounded')
 for(let i=0;i<f.archive.length;i++){
  assertArchiveEntry(f.archive[i],t.day)
  if(i)assert.ok(f.archive[i-1].day>=f.archive[i].day,'archive newest first')
 }
 for(let i=0;i<f.journeys.length;i++){
  assertJourney(f.journeys[i],t.day)
  if(i)assert.ok(f.journeys[i-1].day>=f.journeys[i].day,'journeys newest first')
 }
 for(const l of [...t.people.map(p=>p.life),...f.children]){
  assert.ok(f.maxGeneration>=l.generation,'maxGeneration tracks lives')
  assert.ok(l.legacies.length<=6)
 }
 for(const e of f.archive)assert.ok(f.maxGeneration>=e.generation,'maxGeneration keeps archive generations')
 // 人口守恒：初始8人 + 累计迁入 + 出生 - 老逝 - 迁出
 assert.equal(t.population,8+f.arrivals+f.births-f.deaths-f.departures,'population conservation')
 const computed=t.people.filter(p=>p.life.age>=60).length
 assert.equal(familySummary(t).elders,computed,'elders summary count')
}

function relations(t){
 const map=new Map()
 const add=l=>{if(l)map.set(l.id,{partnerId:l.partner==null?null:(t.people[l.partner]?.life?.id??null),parentIds:Array.isArray(l.parentIds)?l.parentIds.slice():[]})}
 for(const p of t.people)add(p.life)
 for(const c of t.family.children)add(c)
 return map
}

function checkExits(t,prev,knownExits,{report}={}){
 for(const e of t.family.archive){
  if(knownExits.has(e.id))continue
  knownExits.add(e.id)
  if(report)report.exits.push(e)
  for(const p of t.people){
   const l=p.life
   const before=prev?.get(l.id)
   if(before?.partnerId===e.id)assert.equal(l.partner,null,'survivor partner cleared after exit '+e.name)
   const at=Array.isArray(l.parentIds)?l.parentIds.indexOf(e.id):-1
   if(at>=0&&Array.isArray(l.parents)&&at<l.parents.length){
    assert.equal(l.parents[at],-1,'survivor parent slot set to -1 after exit '+e.name)
   }
   if(at>=0)assert.equal(nearKin(l,{id:e.id,parentIds:[],kinIds:[]}),true,'dead kin still recognized by permanent id')
  }
  for(const c of t.family.children){
   const before=prev?.get(c.id)
   if(before?.partnerId===e.id)assert.fail('child cannot keep exited partner')
   const at=Array.isArray(c.parentIds)?c.parentIds.indexOf(e.id):-1
   if(at>=0&&Array.isArray(c.parents)&&at<c.parents.length){
    assert.equal(c.parents[at],-1,'child parent slot set to -1 after exit '+e.name)
   }
  }
 }
}

function makeChildStub(t,id,parents=[]){
 return {
  id,name:'测试孩子 · '+id,sex:'f',bornDay:t.day,age:2,
  parents:parents.map(x=>Number.isInteger(x.i)?x.i:-1),
  partner:null,kids:[],due:0,mind:clone(t.people[0].life.mind)
 }
}

// 0. 开关与模块契约
{
 const on=newFamily(true),off=newFamily(false)
 assert.equal(on.lineage,true)
 assert.equal(off.lineage,false)

 const classic=new Tribe(763,'classic',true,true)
 assert.equal(classic.family,undefined,'classic never has family')
 const noFam=new Tribe(763,'origins',false,true)
 assert.equal(noFam.family,undefined,'origins without family')
 const offT=new Tribe(763,'origins',true,false)
 assert.equal(offT.family.lineage,false,'lineage switch off')
 const onT=new Tribe(763,'origins',true,true)
 const defT=new Tribe(763,'origins')
 assert.equal(onT.family.lineage,true,'lineage switch on')
 assert.equal(defT.family.lineage,true,'lineage default on')
 assert.equal(onT.family.arrivals,0,'initial 8 are not arrivals')
 assert.ok(Array.isArray(onT.family.archive)&&Array.isArray(onT.family.journeys))
 for(const p of onT.people){
  assertLife(p.life)
  assert.equal(p.life.generation,1)
  assert.equal(p.life.origin,'先民')
  assert.deepEqual(p.life.parentIds,[])
  assert.deepEqual(p.life.parentNames,[])
 }
 assertLife(initRoot(onT,onT.people[0],'先民'))
 assert.equal(initRoot(offT,offT.people[0],'山口'),null,'initRoot respects switch')
 assert.equal(offT.people[0].life.line,undefined,'switch off leaves old life untouched')
 const childStub=makeChildStub(onT,'C900',[onT.people[0],onT.people[1]])
 assert.equal(initDescendant(offT,clone(childStub),offT.people[0],offT.people[1]),null,'initDescendant respects switch')
 const child=initDescendant(onT,childStub,onT.people[0],onT.people[1])
 assertLife(child,{descendant:true})
 assert.deepEqual(child.parentIds,[onT.people[0].life.id,onT.people[1].life.id])
 assert.deepEqual(child.parentNames,[onT.people[0].life.name,onT.people[1].life.name])
 assert.ok([onT.people[0].life.line,onT.people[1].life.line].includes(child.line))
 assert.ok(onT.family.maxGeneration>=2)
 assert.equal(onT.people[0].life.kinIds.includes(child.id),false)

 const a={id:'A1',parentIds:[],kinIds:[]}
 const b={id:'B1',parentIds:['A1'],kinIds:['A1']}
 const c={id:'C1',parentIds:['B1'],kinIds:['B1','A1']}
 const d={id:'D1',parentIds:['C1'],kinIds:['C1','B1','A1']}
 const e={id:'E1',parentIds:['B1'],kinIds:['B1','A1']}
 assert.equal(nearKin(a,b),true,'parent child kin')
 assert.equal(nearKin(b,e),true,'siblings kin')
 assert.equal(nearKin(c,e),true,'shared grandparent kin')
 const f1={id:'F1',parentIds:['C1'],kinIds:['C1','B1','A1']}
 const f2={id:'F2',parentIds:['E1'],kinIds:['E1','B1','A1']}
 assert.equal(nearKin(f1,f2),true,'three layer shared ancestor')
 assert.equal(nearKin(d,{id:'X1',parentIds:['X0'],kinIds:['X0']}),false,'unrelated not kin')
 assert.equal(nearKin(a,a),true,'same id kin')
 console.log('PASS switches, lineage module contract and nearKin layers')
}

// 0b. 四代谱系与祖先离开后的永久亲缘
{
 const t=new Tribe(763,'origins',true,true)
 const root=t.people[0],rootSpouse=t.people[1]
 const g2=initDescendant(t,makeChildStub(t,'L4G2'),root,rootSpouse)
 const g3=initDescendant(t,makeChildStub(t,'L4G3'),g2,t.people[2])
 const g4=initDescendant(t,makeChildStub(t,'L4G4'),g3,t.people[3])
 const cousinParent=initDescendant(t,makeChildStub(t,'L4G2B'),root,rootSpouse)
 const cousin=initDescendant(t,makeChildStub(t,'L4G3B'),cousinParent,t.people[4])
 assert.equal(g2.generation,2)
 assert.equal(g3.generation,3)
 assert.equal(g4.generation,4)
 assert.equal(cousin.generation,3)
 assert.equal(t.family.maxGeneration,4)
 assert.equal(nearKin(g4,g3),true,'parent child nearKin')
 assert.equal(nearKin(g4,cousin),true,'shared ancestor cousin nearKin')
 assert.equal(nearKin(g4,t.people[5].life),false,'unrelated resident not nearKin')
 const entry=rememberExit(t,root,'老逝','先祖之地',new Set([root]))
 removeResidents(t,new Set([root]))
 assert.equal(root.i,-1)
 assert.equal(entry.id,root.life.id)
 assert.equal(t.family.archive[0].id,root.life.id)
 assert.equal(nearKin(g4,{id:entry.id,parentIds:[],kinIds:[]}),true,'deceased ancestor recognized by permanent id')
 assert.equal(nearKin(g4,cousin),true,'shared ancestor kin survives ancestor exit')
 console.log('PASS four-generation descendants and kin after ancestor exit')
}

// 1. 直接注册、迁入统计、移民上限与分支开关
{
 const t=new Tribe(763,'origins',true,true)
 t.society.housing=48
 const before=t.count
 const n=t.add(3,null,'神谕')
 assert.equal(n,3)
 assert.equal(t.count,before+3)
 assert.equal(t.family.arrivals,3)
 assertJourney(t.family.journeys[0],t.day)
 assert.equal(t.family.journeys[0].kind,'迁入')
 assert.equal(t.family.journeys[0].place,'神谕')
 assert.equal(t.family.journeys[0].count,3)
 for(const p of t.people.slice(-3)){
  assert.equal(p.life.origin,'神谕')
  assert.equal(p.life.generation,1)
  assert.ok(t.family.journeys[0].names.includes(p.life.name))
 }
 const extra=t.people.at(-1),arrivals=t.family.arrivals
 recordArrivals(t,[extra],'山口')
 assert.equal(t.family.arrivals,arrivals+1,'direct recordArrivals increments arrivals')
 assert.equal(t.family.journeys[0].place,'山口')
 assert.equal(t.count,before+3,'recordArrivals does not change population')
 for(let i=0;i<30;i++)recordArrivals(t,[extra],'海边')
 assert.equal(t.family.journeys.length,24,'journeys bounded to 24')
 assert.ok(t.family.journeys[0].day>=t.family.journeys.at(-1).day)

 const off=new Tribe(763,'origins',true,false)
 for(const n0 of [0,1,2,4,9]){
  assert.equal(migrationLimit(off,n0),n0,'lineage off preserves migration limit')
 }
 const offJourneys=clone(off.family.journeys||[])
 const offArrivals=off.family.arrivals??0
 recordArrivals(off,[off.people[0]],'山口')
 assert.equal(off.family.arrivals??0,offArrivals,'recordArrivals respects switch')
 assert.deepEqual(clone(off.family.journeys||[]),offJourneys)
 for(const n0 of [0,1,2,4,9]){
  const lim=migrationLimit(t,n0)
  assert.ok(Number.isInteger(lim)&&lim>=0&&lim<=maxPop,'lineage migration limit bounded')
  assert.equal(migrationLimit(t,n0),lim,'migrationLimit deterministic')
 }

 const twins=[new Tribe(763,'origins',true,true),new Tribe(763,'origins',true,true)]
 for(const [idx,tw] of twins.entries()){
  tw.society.housing=48
  tw.add(2,null,'北境山口')
  if(idx===0){
   migrationLimit(tw,3)
   initRoot(tw,tw.people[0],'山口')
   initDescendant(tw,makeChildStub(tw,'C901',[tw.people[0],tw.people[1]]),tw.people[0],tw.people[1])
   tw.family.trust=0
  }
 }
 assert.equal(twins[0].r(),twins[1].r(),'lineage helpers must not consume t.r')
 console.log('PASS arrivals, journey cap, migrationLimit and random-stream isolation')
}

// 2. 密集重排、永久身份、亲属不误认与重排后的任务
{
 const t=new Tribe(763,'origins',true,true)
 const victimA=t.people[1],victimB=t.people[5],survivor=t.people[7]
 const idsBefore=t.people.map(p=>p.life.id)
 const removed=new Set([victimA,victimB])
 let mapSeen=null
 t.onReindex=map=>{mapSeen=map}
 const removedIds=new Set([victimA.life.id,victimB.life.id])
 removeResidents(t,removed)
 assert.ok(mapSeen,'onReindex called with mapping')
 assert.equal(t.count,6)
 assert.equal(t.people.length,6)
 assert.equal(victimA.i,-1)
 assert.equal(victimB.i,-1)
 assert.deepEqual(t.people.map(p=>p.life.id),idsBefore.filter(id=>!removedIds.has(id)))
 for(let i=0;i<t.people.length;i++)assert.equal(t.people[i].i,i)
 assert.equal(survivor.i,5)
 assert.equal(survivor.life.id,idsBefore[7],'permanent id survives reindex')
 assert.equal(kin(t,survivor,survivor),true)
 assert.equal(nearKin(survivor.life,{id:idsBefore[1],parentIds:[],kinIds:[]}),false,'unrelated victim not mistaken as kin')
 const peer=t.people[0]
 t.direct(new Set([survivor.i,peer.i]),0)
 assert.equal(survivor.job,0)
 assert.equal(peer.job,0)
 t.tick(DT)
 assert.equal(survivor.job,0,'direct task still works after reindex')
 for(const p of t.people)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y))
 assert.equal(t.profile(survivor.i).life.id,idsBefore[7])

 // 亲缘随永久ID穿越死亡，不随旧索引误认
 const dead=survivor.life
 const fakeKin={id:'N1',parentIds:[dead.id],parentNames:[dead.name],kinIds:[dead.id],kids:[],legacies:[]}
 const stranger={id:'N2',parentIds:['Z9'],kinIds:['Z9'],kids:[],legacies:[]}
 assert.equal(nearKin(fakeKin,dead),true)
 assert.equal(nearKin(fakeKin,stranger),false)
 const leaving=new Set([victimA])
 const beforeDeaths=t.family.deaths??0
 rememberExit(t,victimA,'迁出','河谷',leaving)
 assert.equal(t.family.departures,1)
 assert.equal(t.family.deaths??beforeDeaths,beforeDeaths)
 assert.equal(t.family.archive[0].reason,'迁出')
 assert.equal(t.family.archive[0].destination,'河谷')
 console.log('PASS dense removal, onReindex, task continuity and permanent kin ids')
}

// 3. 传艺遗赠、档案上限与数据有界
{
 const t=new Tribe(763,'origins',true,true)
 let guard=0
 while(!t.family.children.length&&t.day<90&&guard++<3000)t.tick(.2)
 assert.ok(t.family.children.length>0,'seed world should have a child')
 const child=t.family.children.find(c=>{
  const mother=t.people.find(p=>p.life.id===c.parentIds[0])
  const father=t.people.find(p=>p.life.id===c.parentIds[1])
  return [mother,father].some(p=>p&&p.life.line===c.line)
 })
 assert.ok(child,'seed world child with matching parental line')
 const mother=t.people.find(p=>p.life.id===child.parentIds[0]&&p.life.sex==='f')
 const father=t.people.find(p=>p.life.id===child.parentIds[1]&&p.life.sex==='m')
 const parent=[mother,father].find(p=>p&&p.life.line===child.line)
 assert.ok(parent&&parent.life.kids.includes(child.id))
 const skillIdx=parent.skills.reduce((best,v,i)=>v>parent.skills[best]?i:best,0)
 const skillLabel=SKILLS[skillIdx]
 const beforeMap=new Map()
 const capture=(life,value)=>beforeMap.set(life.id,value)
 for(const c of t.family.children)capture(c,c.mind.practice[skillIdx])
 for(const p of t.people)if(p!==parent)capture(p.life,p.skills[skillIdx])
 const deaths=t.family.deaths,bequests=t.family.bequests,archives=t.family.archive.length
 const entry=rememberExit(t,parent,'老逝','先祖之地',new Set([parent]))
 assert.equal(t.family.deaths,deaths+1)
 assert.equal(t.family.departures,0)
 assert.equal(t.family.bequests,bequests+1)
 assert.equal(t.family.archive.length,archives+1)
 assert.equal(t.family.archive[0],entry)
 assert.equal(t.family.archive[0].reason,'老逝')
 assert.equal(t.family.archive[0].skill,skillLabel)
 assert.ok(t.family.archive[0].gain>0)
 assert.ok(entry.heirId&&entry.heirName)
 const heirChild=t.family.children.find(c=>c.id===entry.heirId)
 const heirAdult=t.people.find(p=>p.life.id===entry.heirId&&p!==parent)
 const heirLife=heirChild||heirAdult?.life
 assert.ok(heirLife,'bequest heir exists')
 const after=heirChild?heirChild.mind.practice[skillIdx]:heirAdult.skills[skillIdx]
 const before=beforeMap.get(entry.heirId)
 assert.ok(after>before,'bequest actually raises descendant skill')
 assert.ok(Math.abs((after-before)-entry.gain)<1e-9,'reported gain matches change')
 assert.ok(heirLife.legacies.length>=1)
 assert.deepEqual(heirLife.legacies[0],{day:Math.floor(t.day),fromId:parent.life.id,fromName:parent.life.name,skill:skillLabel,gain:entry.gain})
 // 多次离开保持档案与传承有界，最新在前
 for(let i=0;i<110;i++){
  rememberExit(t,parent,i%2?'迁出':'老逝','河谷',new Set([parent]))
  if(t.day<40)t.day++
 }
 assert.ok(t.family.archive.length<=96,'archive hard capped at 96')
 assert.ok(heirLife.legacies.length<=6,'legacies hard capped at 6')
 assert.ok(t.family.history.length<=60,'history bounded')
 assert.equal(t.family.bequests>bequests,true)
 assert.ok(t.family.archive.length===96)
 console.log('PASS bequest skill gain, legacies, archive and bounded records')
}

// 4. 迁出评估记录但不改人数，开关关闭保持旧行为
{
 const off=new Tribe(763,'origins',true,false)
 const offRes=chooseEmigrants(off,new Set())
 assert.ok(offRes&&Array.isArray(offRes.members)&&typeof offRes.place==='string')
 assert.equal(offRes.members.length,0,'lineage off cannot choose emigrants')
 assert.ok(!off.family.journeys||off.family.journeys.length===0)

 let t=new Tribe(763,'origins',true,true)
 let guard=0
 while(t.society.dawn<3&&t.day<80&&guard++<4000)t.tick(.2)
 t.society.extraBeds=Math.max(t.society.extraBeds,140)
 t.society.housing=Math.max(t.society.housing,t.count+50)
 t.add(30,null,'北境山口')
 t.food=0
 t.society.trust=0
 t.society.hungry=2
 t.shortage=true
 let res=null,departuresAtChoice=0
 for(let attempt=0;attempt<8;attempt++){
  t.food=0;t.society.trust=0;t.society.hungry=2;t.shortage=true
  const peopleRef=t.people.slice(),countRef=t.count,departRef=t.family.departures
  const r=chooseEmigrants(t,new Set())
  assert.ok(r&&Array.isArray(r.members)&&isZh(r.place),'chooseEmigrants shape')
  assert.equal(t.count,countRef,'chooseEmigrants must not remove people')
  assert.equal(t.family.departures,departRef,'chooseEmigrants only records plan journey')
  assert.equal(t.people.length,peopleRef.length)
  for(let i=0;i<peopleRef.length;i++)assert.equal(t.people[i],peopleRef[i])
  if(r.members.length){res=r;departuresAtChoice=t.family.departures;break}
  t.tick(.2)
 }
 assert.ok(res&&res.members.length>0,'crisis world should evaluate some emigrants')
 const uniq=new Set(res.members)
 assert.equal(uniq.size,res.members.length,'emigrant members unique')
 for(const p of res.members){
  assert.ok(t.people.includes(p),'emigrant is live resident object')
  assert.ok(p.life&&p.life.id,'emigrant has permanent identity')
 }
 const j=t.family.journeys[0]
 assertJourney(j,t.day)
 assert.equal(j.kind,'迁出')
 assert.equal(j.place,res.place)
 assert.equal(j.count,res.members.length)
 assert.deepEqual(j.names,res.members.map(p=>p.life.name))
 assert.equal(t.family.departures,departuresAtChoice,'journey recorded before actual removal')
 console.log('PASS chooseEmigrants records journey without mutating population, off switch inert')
}

// 5. 真实至少400日：出生、成年、老逝、遗赠、迁入、床位与关系守恒
{
 const t=new Tribe(763,'origins',true,true)
 const knownExits=new Set()
 const report={births:0,deaths:0,arrivals:0,bequests:0,matured:0,exits:[]}
 let prev=relations(t)
 let lastDay=t.day
 let maxGen=1
 let sawSkillChange=false
 const skillMemory=new Map()
 for(const p of t.people)skillMemory.set(p.life.id,p.skills.join(','))
 const watched=new Map()
 let guard=0
 while(t.day<420&&guard++<420*40){
  t.tick(.2)
  for(const p of t.people){
   const key=p.life.id
   const sig=p.skills.map(v=>Math.round(v*100)/100).join(',')
   if(skillMemory.has(key)&&skillMemory.get(key)!==sig)sawSkillChange=true
   if(!skillMemory.has(key))skillMemory.set(key,sig)
  }
  for(const c of t.family.children){
   if(!watched.has(c.id))watched.set(c.id,{id:c.id,parentIds:clone(c.parentIds),parentNames:clone(c.parentNames),line:c.line,generation:c.generation,lifespan:c.lifespan,origin:c.origin,parentKids:null})
  }
  for(const [id,info] of watched){
   const adult=t.people.find(p=>p.life.id===id)
   if(!adult)continue
   assert.equal(adult.life.id,id,'child keeps permanent id into adulthood')
   assert.deepEqual(adult.life.parentIds,info.parentIds)
   assert.deepEqual(adult.life.parentNames,info.parentNames)
   assert.equal(adult.life.line,info.line)
   assert.equal(adult.life.generation,info.generation)
   assert.equal(adult.life.lifespan,info.lifespan)
   assert.equal(adult.life.origin,info.origin)
   assert.ok(adult.life.age>=18&&adult.life.bornDay+72<=t.day)
   watched.delete(id)
   report.matured++
  }
  if(t.day!==lastDay){
   assert.equal(t.day,lastDay+1,'day advances one at a time')
   assertLineageInvariants(t)
   checkExits(t,prev,knownExits,{report})
   prev=relations(t)
   lastDay=t.day
   maxGen=Math.max(maxGen,t.family.maxGeneration)
  }
 }
 assert.ok(t.day>=420,'real simulation covers at least 400 days')
 assertLineageInvariants(t)
 checkExits(t,prev,knownExits,{report})
 assert.ok(t.family.deaths>0,'old age deaths occur by 420 days')
 assert.ok(t.family.births>0,'births occur')
 assert.ok(t.family.arrivals>0,'arrivals occur')
 assert.ok(report.matured>0,'born children mature into adults')
 assert.ok(t.family.bequests>0,'bequests occur on old-age exits')
 assert.ok(sawSkillChange,'skills really change during simulation')
 assert.ok(t.family.maxGeneration>=maxGen)
 assert.ok(t.family.maxGeneration>=2)
 assert.ok(t.family.archive.length>0)
 for(const e of t.family.archive){
  if(e.reason==='老逝'&&e.heirId){
   assert.ok(e.gain>0,'archived bequest has real gain')
   assert.ok(t.family.bequests>0)
  }
 }
 // 已离开者不会继续占床或留在活人列表
 for(const id of knownExits){
  assert.ok(!t.people.some(p=>p.life.id===id),'exited resident removed from live index')
  assert.ok(!t.family.children.some(c=>c.id===id),'exited resident not lingering as child')
 }
 assertLineageInvariants(t)
 console.log('PASS 420-day lineage run',t.day,'days',t.family.births,'births',t.family.deaths,'deaths',t.family.arrivals,'arrivals',t.family.bequests,'bequests')
}

// 6. 饥荒迁出集成：离开后幸存关系、床位与人口上限保持
{
 const t=new Tribe(763,'origins',true,true)
 const knownExits=new Set()
 let guard=0
 while(t.society.dawn<3&&t.day<80&&guard++<4000)t.tick(.2)
 t.society.extraBeds=Math.max(t.society.extraBeds,140)
 t.society.housing=Math.max(t.society.housing,t.count+50)
 t.add(30,null,'北境山口')
 t.food=0
 t.society.trust=0
 let prev=relations(t)
 const oldDepartures=t.family.departures
 let days=0
 while(t.family.departures===oldDepartures&&days++<45){
  t.food=0;t.society.trust=0;t.society.hungry=2;t.shortage=true
  const before=prev
  t.tick(.2)
  prev=relations(t)
  checkExits(t,before,knownExits)
  if(t.family.departures!==oldDepartures){
   assertLineageInvariants(t)
   // 本轮至少发生一次迁出，检查所有幸存者关系没有指向旧索引
   for(const p of t.people){
    const l=p.life
    if(l.partner!=null)assert.ok(l.partner>=0&&l.partner<t.people.length&&t.people[l.partner].life.partner===p.i)
    for(const idx of l.parents)assert.ok(idx===-1||(idx>=0&&idx<t.people.length&&l.parentIds.includes(t.people[idx].life.id)))
   }
   for(const c of t.family.children){
    for(const idx of c.parents)assert.ok(idx===-1||(idx>=0&&idx<t.people.length&&c.parentIds.includes(t.people[idx].life.id)))
   }
   break
  }
 }
 assert.ok(t.family.departures>oldDepartures,'famine pressure causes real departures')
 assert.ok(t.family.journeys.some(j=>j.kind==='迁出'),'departure journey recorded')
 assertLineageInvariants(t)
 assert.ok(t.people.length<=maxPop&&t.population<=maxPop,'population stays under maxPop')
 console.log('PASS departure integration preserves survivors, beds and caps')
}

// 7. 新旧存档兼容、传承存档重演、study 对照
{
 const seed=763,oldSeed=741
 const offT=new Tribe(oldSeed,'origins',true,false)
 const offS=createStudy(oldSeed,'origins',true,false)
 assert.equal(offS.withLineage,false)
 advance(offT,12,offS)
 assert.equal(offT.family.lineage,false)
 const oldSave=buildSave(offT,offS,{savedAt:'2026-12-23T01:00:00.000Z'})
 assert.equal(oldSave.ok,true)
 assert.equal(Object.prototype.hasOwnProperty.call(oldSave.save,'lineage'),false,'old format omits lineage flag')
 const oldParsed=parseSave(oldSave.json)
 assert.equal(oldParsed.ok,true)
 const oldLoaded=replaySaveSync(oldParsed.save)
 assert.equal(oldLoaded.ok,true)
 assert.equal(oldLoaded.t.family.lineage,false,'legacy save replays with lineage off')
 assert.deepEqual(oldLoaded.t.snapshot(),offT.snapshot())
 assert.ok(!oldLoaded.t.people.some(p=>p.life.line!==undefined),'legacy replay keeps old life shape')

 const t=new Tribe(seed,'origins',true,true)
 const study=createStudy(seed,'origins',true,true)
 assert.equal(study.withLineage,true)
 assert.equal(study.control.family.lineage,true)
 while(t.day<231)ticks(t,study,1)
 assert.equal(t.day,231,'lineage save world advances to day 231')
 assert.ok(t.family.births>0,'lineage save world has births')
 assert.ok(t.family.deaths>0,'lineage save world has old-age deaths')
 assert.ok(t.family.bequests>0,'lineage save world has bequests')
 assert.ok(t.family.archive.length>0,'lineage save world has archive')
 assert.ok([...t.people.map(p=>p.life),...t.family.children].some(l=>l.legacies.length>0),'lineage save world has legacies')
 assert.equal(t.people.length,t.count)
 const built=buildSave(t,study,{savedAt:'2026-12-23T01:02:00.000Z'})
 assert.equal(built.ok,true)
 assert.equal(built.save.lineage,true,'new lineage save marks flag')
 const parsed=parseSave(built.json)
 assert.equal(parsed.ok,true)
 assert.equal(parsed.save.lineage,true)
 const loaded=replaySaveSync(parsed.save)
 assert.equal(loaded.ok,true)
 assert.equal(loaded.t.family.lineage,true)
 assert.deepEqual(loaded.t.snapshot(),t.snapshot(),'lineage replay snapshot exact')
 assert.deepEqual(loaded.t.family.archive,clone(t.family.archive))
 assert.deepEqual(loaded.t.family.journeys,clone(t.family.journeys))
 for(const k of ['deaths','arrivals','departures','bequests','maxGeneration'])assert.equal(loaded.t.family[k],t.family[k])
 for(const p of loaded.t.people){
  const orig=t.people.find(q=>q.life.id===p.life.id)
  assert.ok(orig,'replayed resident identity')
  assert.deepEqual(p.skills,orig.skills,'replayed resident skills')
  for(const k of ['id','line','generation','origin','lifespan','parentIds','parentNames','kinIds','legacies','kids','parents','partner']){
   assert.deepEqual(p.life[k],orig.life[k],'replayed life field '+k)
  }
 }
 for(const c of loaded.t.family.children){
  const orig=t.family.children.find(q=>q.id===c.id)
  assert.ok(orig,'replayed child identity')
  for(const k of ['id','name','sex','age','bornDay','line','generation','origin','lifespan','parentIds','parentNames','kinIds','legacies','kids','parents','partner']){
   assert.deepEqual(c[k],orig[k],'replayed child field '+k)
  }
  assert.deepEqual(c.mind.practice,orig.mind.practice,'replayed child practice')
 }
 const rep=study.replay(t)
 assert.equal(rep.ok,true,'study replay matches treatment')
 console.log('PASS old/new save compatibility, lineage replay and study control')
}

// 8. 同种子开关对照与随机序列不受谱系演算影响
{
 const seed=733
 const a=new Tribe(seed,'origins',true,true),b=new Tribe(seed,'origins',true,false)
 assert.equal(a.family.lineage,true)
 assert.equal(b.family.lineage,false)
 for(let i=0;i<a.people.length;i++){
  const la=a.people[i].life,lb=b.people[i].life
  assert.equal(la.id,lb.id)
  assert.equal(la.name,lb.name)
  assert.equal(la.sex,lb.sex)
  assert.equal(la.age,lb.age)
  assert.equal(la.bornDay,lb.bornDay)
  assert.deepEqual(a.people[i].skills,b.people[i].skills)
  assert.deepEqual(la.mind.axes,lb.mind.axes)
 }
 for(let i=0;i<8;i++)assert.equal(a.r(),b.r(),'initial random stream identical across switch')
 const c=new Tribe(seed,'origins',true,true),d=new Tribe(seed,'origins',true,true)
 for(const w of [c,d]){w.society.housing=40;w.add(2,null,'山口')}
 const p=c.people[0]
 rememberExit(c,p,'迁出','河谷',new Set([p]))
 chooseEmigrants(c,new Set())
 migrationLimit(c,3)
 initRoot(c,c.people[1],'山口')
 for(let i=0;i<8;i++)assert.equal(c.r(),d.r(),'lineage helpers do not consume random values')
 console.log('PASS on/off control identities and random stream isolation')
}

console.log('ALL GENERATION TESTS PASSED')
