import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy,normalizeLesson} from './study.js'
import {teach,TOPICS} from './education.js'
import {familySummary,kin,childPosition,reservedBeds} from './family.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'

const seed=737
const DT=1/30
const KEYS=['forage','wood','craft','ritual']
assert.deepEqual(Object.keys(TOPICS),KEYS)
assert.deepEqual(Object.values(TOPICS),['采集','林木','工艺','祭仪'])

const t=new Tribe(seed,'origins',true)
const study=createStudy(seed,'origins',true)
const tick=()=>{t.tick(DT);study.step(t)}
const toDay=day=>{while(t.day<day)tick()}

toDay(50)
assert.equal(t.day,50)
assert.ok(t.family&&Array.isArray(t.family.children))
const c1=t.family.children.find(c=>c.id==='C1')
const c2=t.family.children.find(c=>c.id==='C2')
assert.ok(c1&&c2&&c1!==c2)
assert.ok(c1.age>=3&&c1.age<=17&&c2.age>=3&&c2.age<=17)
const c1Name=c1.name,c1Sex=c1.sex,c1Parents=c1.parents.slice()
const c2Name=c2.name,c2Sex=c2.sex,c2Parents=c2.parents.slice()
const c1Practice=c1.mind.practice.slice()
const p1Before=c1.mind.practice[KEYS.indexOf('craft')]
const p2Before=c2.mind.practice[KEYS.indexOf('wood')]

const lesson1={id:c1.id,topic:'craft',source:'player'}
const lesson2={id:c2.id,topic:'wood',source:'ai'}
assert.equal(teach(t,lesson1),true)
assert.deepEqual(c1.mind.practice,c1Practice)
assert.equal(c1.mind.practice[KEYS.indexOf('craft')],p1Before)
assert.equal(teach(t,lesson1),false)
assert.equal(study.record(t,'lesson',lesson1),true)

const eventCount=study.events.length
const badLessons=[
 null,[],{},
 {id:c1.id,topic:'craft'},
 {id:c1.id,topic:'craft',source:'player',extra:1},
 {id:'A0',topic:'craft',source:'player'},
 {id:c1.id,topic:'hunt',source:'player'},
 {id:c1.id,topic:'__proto__',source:'player'},
 {id:c1.id,topic:'craft',source:'other'},
 {id:'C',topic:'craft',source:'player'},
]
for(const bad of badLessons){
 assert.equal(normalizeLesson(bad),null)
 assert.equal(study.record(t,'lesson',bad),false)
 assert.equal(teach(t,bad),false)
}
const young=t.family.children.find(c=>c.age<3)
if(young)assert.equal(study.record(t,'lesson',{id:young.id,topic:'forage',source:'ai'}),false)
assert.equal(study.events.length,eventCount)

assert.equal(teach(t,lesson2),true)
assert.equal(teach(t,lesson2),false)
assert.equal(study.record(t,'lesson',lesson2),true)
assert.equal(study.events.length,eventCount+1)

const adultDay=c1.bornDay+72
assert.equal(c2.bornDay+72,adultDay)
toDay(adultDay-1)
assert.equal(t.day,adultDay-1)
for(const id of [c1.id,c2.id]){
 const c=t.family.children.find(x=>x.id===id)
 assert.ok(c)
 assert.equal(c.age,17)
}
toDay(adultDay)
assert.equal(t.day,adultDay)

const p1=t.people.find(p=>p.life?.id===c1.id)
const p2=t.people.find(p=>p.life?.id===c2.id)
assert.ok(p1&&p2)
assert.equal(p1.life.name,c1Name)
assert.equal(p2.life.name,c2Name)
assert.equal(p1.life.sex,c1Sex)
assert.equal(p2.life.sex,c2Sex)
assert.deepEqual(p1.life.parents,c1Parents)
assert.deepEqual(p2.life.parents,c2Parents)
assert.equal(p1.life.age,18)
assert.equal(p2.life.age,18)
assert.equal(p1.life.bornDay,c1.bornDay)
assert.equal(p2.life.bornDay,c2.bornDay)
assert.ok(!t.family.children.some(c=>c.id===c1.id||c.id===c2.id))

for(const [p,orig,lesson] of [[p1,c1,lesson1],[p2,c2,lesson2]]){
 assert.equal(p.life.id,orig.id)
 const k=KEYS.indexOf(lesson.topic)
 assert.equal(p.life.mind.focus,lesson.topic)
 assert.equal(p.life.mind.source,lesson.source)
 assert.ok(p.life.mind.practice[k]>(lesson===lesson1?p1Before:p2Before))
 assert.equal(p.preferred,k)
 assert.ok(Array.isArray(p.skills)&&p.skills.length===4)
 assert.ok(p.skills.every(n=>Number.isFinite(n)&&n>=0))
 assert.ok(p.skills[k]>=28)
 assert.equal(p.life.mind.axes.length,4)
 assert.ok(p.life.mind.axes.every(n=>Number.isInteger(n)&&n>=0&&n<=100))
 assert.equal(p.life.mind.innate.length,4)
 assert.ok(p.life.mind.traits.length>0)
 assert.ok(p.life.mind.history.some(x=>typeof x==='string'&&x.includes('成年')))
 const mother=t.people[p.life.parents[0]]
 const father=t.people[p.life.parents[1]]
 assert.ok(mother&&father)
 assert.equal(mother.life.sex,'f')
 assert.equal(father.life.sex,'m')
 assert.ok(mother.life.kids.includes(p.life.id))
 assert.ok(father.life.kids.includes(p.life.id))
 assert.equal(kin(t,p,mother),true)
 assert.equal(kin(t,p,father),true)
 assert.equal(mother.life.partner,father.i)
 assert.equal(father.life.partner,mother.i)
}

let guard=0
while(guard++<240){
 const growing=t.family.children.some(c=>c.age<18)
 const pending=t.people.some(p=>p.life?.due>0)
 if(growing&&pending)break
 for(let k=0;k<180;k++)tick()
}
assert.ok(guard<240)
assert.ok(t.day>adultDay)
assert.equal(p1.life.age,Math.floor((t.day-p1.life.bornDay)/4))
assert.equal(p2.life.age,Math.floor((t.day-p2.life.bornDay)/4))
for(const p of t.people){
 if(p.life)assert.equal(p.life.age,Math.max(0,Math.floor((t.day-p.life.bornDay)/4)))
}

const pregnant=t.people.filter(p=>p.life?.due>0)
assert.ok(pregnant.length>0)
for(const m of pregnant){
 assert.equal(m.life.sex,'f')
 assert.ok(m.life.due>t.day)
 const f=t.people[m.life.partner]
 assert.ok(f&&f.life&&f.life.sex==='m'&&f.life.partner===m.i)
}
assert.equal(reservedBeds(t),t.family.children.length+pregnant.length)
assert.ok(t.family.children.length>0)
const childIds=new Set()
for(const c of t.family.children){
 assert.ok(/^C\d+$/.test(c.id)&&!childIds.has(c.id))
 childIds.add(c.id)
 assert.ok(c.age>=0&&c.age<18)
 assert.equal(c.parents.length,2)
 const mother=t.people[c.parents[0]],father=t.people[c.parents[1]]
 assert.ok(mother&&father)
 assert.ok(mother.life.kids.includes(c.id)&&father.life.kids.includes(c.id))
 assert.ok(c.mind&&Array.isArray(c.mind.axes)&&c.mind.axes.length===4)
 const pos=childPosition(t,c)
 assert.ok(Number.isFinite(pos.x)&&Number.isFinite(pos.y))
}

const snap=src=>({
 day:src.day,time:src.time,population:src.count,
 family:JSON.parse(JSON.stringify(src.family)),
 summary:familySummary(src,true),
 people:src.people.map(p=>({
  i:p.i,name:p.life?.name,preferred:p.preferred,trait:p.trait,
  skills:Array.isArray(p.skills)?p.skills.slice():null,
  life:p.life?JSON.parse(JSON.stringify(p.life)):null
 })),
 positions:Object.fromEntries(src.family.children.map(c=>[c.id,childPosition(src,c)]))
})
const before=snap(t)

const built=buildSave(t,study)
assert.equal(built.ok,true)
assert.equal(built.save.family,true)
const savedLessons=built.save.events.filter(e=>e.type==='lesson')
assert.equal(savedLessons.length,2)
assert.deepEqual(savedLessons.map(e=>e.data),[lesson1,lesson2])

const parsed=parseSave(built.json)
assert.equal(parsed.ok,true)
assert.equal(parsed.save.family,true)
assert.deepEqual(parsed.save.events.filter(e=>e.type==='lesson').map(e=>e.data),[lesson1,lesson2])
const loaded=replaySaveSync(parsed.save)
assert.equal(loaded.ok,true)
assert.equal(loaded.t.family!==undefined,true)
assert.deepEqual(snap(loaded.t),before)
assert.equal(loaded.study.events.filter(e=>e.type==='lesson').length,2)

const rp1=loaded.t.people.find(p=>p.life?.id==='C1')
const rp2=loaded.t.people.find(p=>p.life?.id==='C2')
assert.equal(rp1.life.name,p1.life.name)
assert.equal(rp1.life.age,Math.floor((loaded.t.day-rp1.life.bornDay)/4))
assert.equal(rp2.life.age,Math.floor((loaded.t.day-rp2.life.bornDay)/4))
assert.equal(rp1.life.mind.source,'player')
assert.equal(rp2.life.mind.source,'ai')
assert.deepEqual(rp2.skills,p2.skills)
assert.equal(loaded.t.people.filter(p=>p.life?.due>0).length,pregnant.length)
assert.equal(loaded.t.family.children.length,t.family.children.length)

for(const [data,ok] of [
 [{id:'C1',topic:'hunt',source:'player'},false],
 [{id:'A0',topic:'craft',source:'player'},false],
 [{id:'C1',topic:'craft',source:'player',extra:1},false],
 [{id:'C1',topic:'craft',source:'player'},true]
]){
 const fake={seed:study.seed,steps:study.steps,events:[{step:1,day:1,sequence:0,type:'lesson',data}]}
 const r=buildSave(t,fake)
 assert.equal(r.ok,ok)
 if(!ok)assert.equal(r.reason,'invalid')
}

const oldT=new Tribe(seed,'origins',false)
const oldStudy=createStudy(seed,'origins',false)
assert.equal(oldT.family,undefined)
assert.equal(oldStudy.withFamily,false)
assert.equal(oldT.snapshot().family,undefined)
assert.equal(familySummary(oldT).population,oldT.count)
assert.equal(oldStudy.record(oldT,'lesson',lesson1),false)
assert.equal(teach(oldT,lesson1),false)
while(oldT.day<6){oldT.tick(DT);oldStudy.step(oldT)}
const oldBuilt=buildSave(oldT,oldStudy)
assert.equal(oldBuilt.ok,true)
assert.equal(Object.prototype.hasOwnProperty.call(oldBuilt.save,'family'),false)
const oldParsed=parseSave(oldBuilt.json)
assert.equal(oldParsed.ok,true)
assert.equal(Object.prototype.hasOwnProperty.call(oldParsed.save,'family'),false)
const oldLoaded=replaySaveSync(oldParsed.save)
assert.equal(oldLoaded.ok,true)
assert.equal(oldLoaded.t.family,undefined)
assert.equal(oldLoaded.t.day,oldT.day)
assert.equal(oldLoaded.t.count,oldT.count)
assert.equal(familySummary(oldLoaded.t).children,0)

const classicT=new Tribe(seed)
const classicStudy=createStudy(seed,'classic',false)
assert.equal(classicT.family,undefined)
assert.equal(classicStudy.withFamily,false)
assert.equal(classicStudy.record(classicT,'lesson',lesson1),false)

console.log('PASS family save tests',t.day,'days',study.steps,'steps',t.family.children.length,'children',pregnant.length,'pregnant')
