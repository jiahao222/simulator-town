import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,replaySaveSync} from './savegame.js'
import {familyDay} from './family.js'
import {teach} from './education.js'
import {lifeReport,lifeSummary,lifeView,YEAR_DAYS} from './lifeJournal.js'

const t=new Tribe(737,'origins'),study=createStudy(737,'origins')
const advance=day=>{while(t.day<day){t.tick(1/30);study.step(t)}}
assert.equal(YEAR_DAYS,4)
assert.equal(lifeReport(t).people.length,8)
const root=t.people[0]
assert(root.life.bornDay<0)
assert.equal(lifeView(t,root).years.length,1)
assert.equal(lifeView(t,root).years[0].age,root.life.age)
advance(4)
assert.equal(lifeReport(t).year,1)
advance(5)
assert.deepEqual(lifeView(t,root).years.map(r=>r.year),[1,2])
advance(50)
const child=t.family.children.find(c=>c.id==='C1')
const cmd={id:child.id,topic:'craft',source:'player'}
assert(teach(t,cmd))
assert(study.record(t,'lesson',cmd))
const childView=lifeView(t,child)
assert.equal(childView.years[0].year,Math.ceil(child.bornDay/4))
assert.equal(childView.years[0].age,0)
assert(childView.years.every(r=>r.day>=child.bornDay))
assert(childView.years[0].history.some(x=>x.includes('出生')))
assert(childView.years.at(-1).history.some(x=>x.includes('学习方向改为工艺')))
for(const id of childView.parents){
 const parent=lifeView(t,id)
 assert(parent.kids.includes(child.id))
 assert(parent.years.some(y=>y.history.some(h=>h.includes(child.name))))
}
advance(child.bornDay+18*YEAR_DAYS)
const adult=t.people.find(p=>p.life.id===child.id)
assert(adult)
const view=lifeView(t,adult)
assert.equal(view.years.at(-1).age,18)
assert(view.years.at(-1).history.some(x=>x.includes('成年')))
assert(view.years.some(y=>y.history.some(h=>h.includes('学习工艺'))))
assert(view.years.some(y=>y.history.some(h=>h.includes('练习提升'))))
assert(view.years.every((r,i)=>r.year===view.years[0].year+i))
assert.deepEqual(lifeView(t,child.id),view)
const before=JSON.stringify(t.family.journals)
view.traits.push('篡改')
view.years[0].history.length=0
assert.equal(JSON.stringify(t.family.journals),before)
const save=buildSave(t,study)
assert(save.ok,save.message)
const copy=replaySaveSync(JSON.parse(save.json))
assert(copy.ok,copy.message)
assert.deepEqual(lifeReport(copy.t),lifeReport(t))
const summary=lifeSummary(t,adult)
assert(summary.length<=3&&summary.every(x=>typeof x==='string'&&x.length<60))
adult.know=[{private:'隐秘',expires:1}]
adult.social={history:[{detail:'隐秘试验'}]}
adult.life.mind.history.unshift('隐秘发现')
assert.deepEqual(lifeSummary(t,adult),summary)
assert(!JSON.stringify(lifeView(t,adult)).includes('隐秘'))
const id=root.life.id
root.life.lifespan=root.life.age
t.day++
familyDay(t)
const final=lifeView(t,id)
assert.equal(final.status,'老逝')
assert(final.years.at(-1).history.some(h=>h.includes('老逝')))
t.family.archive.length=0
for(let i=0;i<8;i++){t.day++;familyDay(t)}
assert.deepEqual(lifeView(t,id),final)
assert.deepEqual(lifeReport(t).people.find(x=>x.id===id),final)
const old=new Tribe(737,'origins')
delete old.family.journals
old.day=41
old.family.lastDay=40
familyDay(old)
assert.deepEqual(lifeView(old,old.people[0]).years.map(x=>x.year),[11])
assert.deepEqual(lifeView(old,'missing'),{years:[]})
assert.deepEqual(lifeReport(new Tribe(737,'classic')).people,[])
console.log('PASS annual life journal, birth to adulthood, privacy, archive, legacy state and save replay')
