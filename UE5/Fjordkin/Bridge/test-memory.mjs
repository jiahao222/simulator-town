import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Session} from './session.mjs'
import {context} from './rules.mjs'
import {previewStory,issueAction,socialReport,replaySaveSync} from './world.mjs'
import {compile} from '../../../work/social/library.js'
import {prepare,update,applySocial} from '../../../work/social/runtime.js'
import {inventory} from '../../../work/atoms.js'
import {familyDay} from '../../../work/family.js'
import {partRecipe,exampleTool} from '../../../work/assembly.js'
import {lessonPlan,recordWork,observeResult,observeMaterial,inspectLot,knowledgeView,knowledgeDay,canRepeat,depart,known,privateNotes,craftBonus,testimony,memoryTest,rivalPractice} from '../../../work/experience.js'
const plan=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans[2]
const design=plan.steps[0][1]
const init=(seed=6)=>new Session(seed,null,true,{radius:128})
const advance=(s,n)=>{for(let i=0;i<n;i++){s.t.tick(1/30);s.s.step(s.t)}}
const camp=(steps,name='试习旧法')=>({goal:'story',source:'settlement',topic:'camp',plan:{name,why:'看看上回的做法',steps:[['compose',steps]]}})
const self=(p,steps,name)=>({...camp(steps,name),source:'person',actor:p.life.id,topic:'person'})
const note=(t,p)=>{
 t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 return observeResult(t,p,design,'制成样品','测试样本')
}
const run=(t,p,q,steps)=>{
 const tx=lessonPlan(t,p,q)
 if(!steps.every(x=>tx.apply(x)))return false
 return tx.commit()
}
const status=t=>knowledgeView(t).facts[0].status
const pick=['select','K1']
const guard=['scope','自留'],share=['scope','公开'],relay=['relay','other']
const resume=s=>{
 const saved=s.save();assert(saved.ok)
 const other=replaySaveSync(JSON.parse(saved.json));assert(other.ok,other.message)
 assert.deepEqual(socialReport(other.t),socialReport(s.t))
}
{
 const s=init(),t=s.t,[p,q]=t.people
 update(t,p);update(t,q)
 for(const op of ['imprint','fade','depart'])assert.throws(()=>compile('越权',[[op,1]]))
 assert.throws(()=>compile('越权',[['call','假传']],{},{假传:[['imprint',1]]}))
 assert(!previewStory(t,self(p,[pick,share])).ok)
 note(t,p);assert(canRepeat(t,p,design));assert(!canRepeat(t,q,design))
 assert.equal(status(t),'独传')
 assert(!previewStory(t,camp([['call','公开心得']])).ok)
 assert(!previewStory(t,self(q,[pick,share])).ok)
 const keep=self(p,[pick,guard])
 assert(previewStory(t,keep).ok)
 assert.equal(p.know[0].scope,'同族')
 const failed=lessonPlan(t,p,q)
 assert(failed.apply(pick)&&failed.apply(guard)&&!failed.apply(relay))
 assert.equal(failed.commit(),false)
 assert.equal(p.know[0].scope,'同族')
 assert(!prepare(t,p,q,compile('回滚',[pick,guard,relay])))
 const talk=compile('打个招呼',[['say','今天如何'],['listen'],['cooperate',2,2]])
 applySocial(t,p,q,talk,prepare(t,p,q,talk))
 assert(!known(t,q).length)
 const cond=compile('按需教习',[pick,guard,['if',['can','relay','other',2],[relay],[]]])
 applySocial(t,p,q,cond,prepare(t,p,q,cond))
 assert.equal(p.know[0].scope,'自留');assert(!known(t,q).length)
 assert(!run(t,q,p,[['request','other','最近']]))
 assert(!run(t,q,p,[['request','child','最近']]))
 assert(!testimony(t).length)
 assert.equal(context(t,p.life.id,'person').info.state.social.notes[0][0],'K1')
 assert(!context(t,q.life.id,'person').info.state.research?.experience)
 assert(!context(t,'','camp').info.state.research?.experience)
 assert(run(t,p,q,[pick,share]))
 assert(!memoryTest(t,p,q,['can','relay','other',1]))
 assert(memoryTest(t,p,q,['can','relay','other',2]))
 assert(!canRepeat(t,q,design))
 assert(run(t,q,p,[['request','other','芦苇']]))
 assert(canRepeat(t,q,design))
 assert(!run(t,q,p,[['request','other','芦苇']]))
 assert(run(t,p,q,[pick,guard]));assert.equal(q.know[0].scope,'同族')
 assert.equal(status(t),'族内流传')
}
{
 const t=init().t,[p,q]=t.people
 const lot=inventory(t).find(x=>x.id==='wood')
 observeMaterial(t,p,lot,'硬度')
 assert.deepEqual(testimony(t,p),[['枝材','实测硬度','6级']])
 assert.equal(craftBonus(t,p,design).points,0)
 assert(!canRepeat(t,p,design))
 observeMaterial(t,p,lot,'虚构值')
 assert.equal(privateNotes(t,p).length,1)
 const made={...lot,id:'art-88',name:'草绳',tags:['缆绳'],blueprint:design,values:[['拉力',8,'级']]}
 const [found,reading]=inspectLot(t,p,[lot,made],'实物','待测')
 assert.equal(found,made);observeMaterial(t,p,found,reading)
 assert(run(t,p,q,[['select','拉力'],relay]))
 assert.equal(known(t,q)[0].name,'草绳')
 assert(!canRepeat(t,q,design))
}
{
 const t=init().t,[p,q]=t.people
 note(t,p)
 const child={id:'C999',age:6,name:'小孩',parentIds:[p.life.id],parents:[p.i]}
 t.family.children.push(child)
 assert(run(t,p,q,[pick,['scope','亲属']]))
 assert(!run(t,p,q,[pick,relay]))
 assert(!run(t,q,p,[['request','other','最近']]))
 assert(run(t,p,null,[pick,['relay','child']]))
 assert.equal(child.know[0].from,p.life.id);assert.equal(child.know[0].scope,'亲属')
 const old=child.know[0].until
 t.day=old-3
 assert(run(t,child,null,[pick,['review']]))
 assert(child.know[0].until>old)
 t.day=old;knowledgeDay(t);assert.equal(known(t,child).length,1)
 depart(t,p)
 assert.equal(status(t),'独传')
 t.day=child.know[0].until;knowledgeDay(t)
 assert.equal(status(t),'失传');assert(!canRepeat(t,child,design))
 assert(!run(t,child,null,[pick,['review']]))
 assert.equal(t.knowledge.lab.operations.fade,1)
}
{
 const t=init().t,[p,q]=t.people
 note(t,p)
 const r=t.society.rivals[0]
 assert(run(t,p,null,[pick,share]))
 assert(!run(t,p,null,[pick,['relay','visitor']]))
 const guest={id:'R'+r.id,clan:r.id,name:'来客'}
 r.bearers=[guest]
 const lab=t.knowledge.lab
 lab.visit={day:t.day,clan:r.id,who:guest.id,until:t.day+3}
 r.raidReady=true;assert(!run(t,p,null,[pick,['relay','visitor']]))
 r.raidReady=false;assert(run(t,p,null,[pick,['relay','visitor']]))
 assert.equal(status(t),'跨族流传')
 assert.equal(rivalPractice(t,r),0)
 assert(!run(t,q,null,[['request','visitor','最近']]))
 assert(run(t,guest,null,[pick,share]))
 assert(run(t,q,null,[['request','visitor','最近']]))
 t.day+=4
 assert(!memoryTest(t,p,q,'有访客'))
 assert(rivalPractice(t,r)>0)
 depart(t,p,r.id);depart(t,q)
 assert.equal(status(t),'本地失传')
 assert.equal(r.bearers.at(-1).id,p.life.id)
 assert(!testimony(t).length)
 assert(!canRepeat(t,p,design))
 assert.equal(lab.transfers.length,2)
}
{
 const s=init(),t=s.t,[p,q]=t.people
 note(t,p)
 p.life.age=p.life.lifespan=75;p.life.bornDay=t.day-300
 t.family.lastDay=null
 familyDay(t)
 assert(!t.people.includes(p));assert(!known(t,q).length)
 assert.equal(status(t),'失传')
 assert(!t.family.bequests)
}
{
 // Real movement and completion: new knowledge from an actual inventory item
 // is never awarded during preview. No fixture state in this replay.
 const s=init(),t=s.t
 const cmd=camp([['inspect','木材','硬度']],'查验硬木')
 const action=issueAction(t,s.s,cmd);assert(action.ok,action.msg)
 const p=action.p
 assert(!known(t,p).length);assert.equal(p.pursuit.stage,'move')
 for(let i=0;i<380&&p.pursuit;i++)advance(s,1)
 assert(known(t,p).length)
 const k='K'+known(t,p)[0].id
 const personal=self(p,[['select',k],guard,['review']],'只记心中')
 const a=issueAction(t,s.s,personal);assert(a.ok,a.msg)
 assert.equal(p.know[0].scope,'同族')
 for(let i=0;i<380&&p.pursuit;i++)advance(s,1)
 assert.equal(p.know[0].scope,'自留')
 const q=t.people.find(x=>x!==p)
 assert(context(t,p.life.id,'person').info.state.social.known.includes('只记心中'))
 assert(!context(t,q.life.id,'person').info.state.social.known.includes('只记心中'))
 assert(!previewStory(t,self(q,[['call','只记心中']])).ok)
 resume(s)
}
{
 const s=init(3),t=s.t
 s.oracle('你们要跨海');s.proposePlan('camp',plan);s.confirm()
 advance(s,40*180)
 const x=t.knowledge.lab.evidence.find(f=>f.kind==='craft')
 assert(x&&x.result==='试作失败')
 assert(!t.knowledge.lab.transfers?.some(m=>m.id===x.id))
 assert.equal(knowledgeView(t).facts.find(f=>f.id==='K'+x.id).status,'独传')
 resume(s)
}
{
 const s=init(),t=s.t
 const [,title,parts]=exampleTool,g=partRecipe(title,parts)
 const command=p=>({goal:'story',source:'person',actor:p.life.id,topic:'person',
  plan:{name:'组装试验',why:'看看是否顺手',steps:[exampleTool]}})
 const [p,q]=t.people.filter(a=>previewStory(t,command(a)).ok)
 assert(p&&q)
 const duration=()=>previewStory(t,command(q)).execution.filter(x=>x.op==='skill').at(-1).seconds
 const original=duration()
 recordWork(t,p,g,g.design,inventory(t),'手作装配')
 assert.equal(original,duration())
 assert(run(t,p,q,[['select',2],relay]))
 assert.equal(duration(),original*.9)
 const different=structuredClone(command(q))
 different.plan.steps[0][2][1][2]=5
 assert(!previewStory(t,different).ok||previewStory(t,different).execution.filter(x=>x.op==='skill').at(-1).seconds===original)
}
console.log('Memory OK: private choices, conditional teaching, durable knowledge, decay, family, death, migration, guests, remaking, replay')
