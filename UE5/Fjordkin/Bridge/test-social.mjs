import {assist,chances} from '../../../work/inquiry.js'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Session} from './session.mjs'
import {craftBonus,testimony,socialLibrary as library,socialReport,replaySaveSync,previewStory,normalizePlan,issueAction,voyage} from './world.mjs'
import {createLibrary} from '../../../work/social/library.js'
import {estimate} from './feasibility.mjs'
import {context} from './rules.mjs'
import {response} from '../../../work/social/runtime.js'
import {compiled} from '../../../work/social/library.js'
import {wear} from '../../../work/checks.js'
const plans=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans
const init=(seed=763,gen=null)=>new Session(seed,gen,true,{radius:128,focus:1})
const step=(s,count)=>{for(let i=0;i<count;i++){s.t.tick(1/30);s.s.step(s.t)}}
const cmd=(name,x)=>({goal:'story',source:'settlement',topic:'camp',plan:{name,why:'族人试一试',steps:[x]}})
const preview=(s,x)=>previewStory(s.t,x)
const act=(s,x)=>{const r=issueAction(s.t,s.s,x);assert(r.ok,r.msg);return r}
const same=s=>{
 const built=s.save();assert(built.ok,built.message)
 const loaded=replaySaveSync(JSON.parse(built.json))
 assert(loaded.ok,loaded.message);assert.deepEqual(socialReport(loaded.t),socialReport(s.t))
}
assert.equal(library.activities.length,106)
assert.equal(Object.keys(library.operations).length,45)
assert.throws(()=>createLibrary([],{环:[['call','圈']],圈:[['call','环']]}))
assert.throws(()=>createLibrary([],{越权:[['power','add',9]]}))
assert(createLibrary([...library.activities,{...library.activities[0],id:'另一次探望'}]).compiled.另一次探望)
{
 const s=init(),t=s.t
 assert.equal(t.knowledge.realm.focus,0)
 const bad=[
 ['concept',{环:['inv','环']}],['concept',{假:['mean','未定义']}],['concept',{量:['stock','粮','份',0]}],
 ['concept',{读:['inv','喜悦','疲劳']}],['prefer',{groups:{care:Infinity}}],['prefer',{groups:{care:0}}],
 ['compose',[['observe','不存在']]],['compose',[['power',20]]],['compose',[['feel','other','joy',100]]],
 ['compose',[['remember','other','凭空记忆']]],['compose',[['check',12,1]]],
 ['compose',[['call','不存在']]],['compose',[['call','问候'],['if','无效',[],[]]]],
 ['compose',[['call','交谈'],['call','交谈'],['call','交谈'],['call','交谈'],['call','交谈'],['call','交谈']]],
 ['compose',[['call','分水照料']]],['compose',[['fulfill','回礼']]]
 ]
 for(const row of bad)assert.equal(preview(s,cmd('异常测试',row)).ok,false,JSON.stringify(row))
 assert(!t.knowledge.social)
 const defs={安宁:['inv','恐惧'],意愿:['avg','安宁','好奇'],族群倾向:['mean','意愿'],木质:['grade','木材','硬度','级',10],储量:['stock','木材','份',6]}
 act(s,cmd('定观察法',['concept',defs]))
 act(s,cmd('先看材料',['prefer',{groups:{explore:.7,care:.3},activities:{检查木料:.7}}]))
 const before=socialReport(t)
 assert.equal(before.people[0].readings.木质,60)
 assert.equal(before.people[0].readings.储量,100)
 assert(!preview(s,cmd('重复定义',['concept',defs])).ok)
 const combine=cmd('比较枝条',['compose',[['inspect','木材','硬度'],['if',['gte','木质',50],
   [['try','枝条支撑'],['check',2,13],['if','通过',[['remember','self','可用']],[['remember','self','太软']]]],[['call','沉静']]]]])
 for(let i=0;i<6;i++)assert(preview(s,combine).ok)
 assert.deepEqual(socialReport(t),before)
 act(s,combine)
 assert(!t.knowledge.tests)
 step(s,110)
 assert(t.knowledge.social.saved.比较枝条)
 assert(t.knowledge.tests.rolls>=1)
 assert.deepEqual(t.knowledge.social.findings[0],['木材','硬度',6,'级'])
 act(s,cmd('沿用新法',['compose',[['call','比较枝条'],['observe','族群倾向']]]))
 step(s,240)
 assert(t.knowledge.social.saved.沿用新法)
 assert(t.knowledge.social.recent.some(x=>x.external))
 assert(t.knowledge.social.recent.filter(x=>x.joint).every(x=>x.joint===x.pg*x.pa&&x.joint>0&&x.joint<=1))
 same(s)
}
{
 const s=init(),t=s.t
 const c=cmd('试分口粮',['compose',[['call','进食'],['call','进食']]])
 t.food=.1
 const f=t.food
 assert(!preview(s,c).ok);assert.equal(t.food,f)
 const p=act(s,cmd('问候伙伴',['pursue','交谈'])).p
 const q=t.people.find(x=>x!==p&&x.pursuit)
 q.until=10
 step(s,1)
 assert(!p.pursuit&&!q.pursuit)
 assert.equal(t.knowledge.social.stats.cancelled,1)
 assert(!p.conversations)
}
{
 const s=init();step(s,3600)
 assert(!s.t.knowledge.artifacts?.length)
 assert.equal(s.used,0)
 const p=s.t.people[1],q=s.t.people[5]
 q.desires.fatigue=91
 assert(response(s.t,p,q,2,compiled.探望).chance>response(s.t,p,q,2,compiled.结伴拾枝).chance)
}
const prototype=structuredClone(plans[2])
Object.assign(prototype.steps[0][1],{name:'浮架',values:[['浮力',160,'千克'],['稳定',3,'级'],['续航',7,'公里'],['耐久',10,'点']],inputs:[['木材',2,'份'],['纤维',2,'份']]})
for(const seed of [1,3,5,6]){
 const s=init(seed)
 s.oracle('你们要跨海')
 s.proposePlan('camp',prototype);assert(s.pending);s.confirm()
 step(s,3600)
 const k=s.t.knowledge
 assert(k.voyages.some(x=>x.km===2&&x.status==='passed'))
 assert(k.voyages.some(x=>x.km===60&&x.status==='blocked'&&x.missing.some(m=>m[0]==='续航')))
 assert(k.artifacts[0].durability<10)
 if(seed===3)assert(k.lab.failed>0&&k.lab.attempts>1)
 same(s)
 const a=structuredClone(k.artifacts[0]);wear(a,100)
 assert(!a.count&&a.broken&&!voyage(a,2).ok)
}
{
 const s=init(3)
 s.proposePlan('camp',plans[2]);s.confirm();step(s,2000)
 assert.equal(s.t.knowledge.lab.failed,1)
 assert.equal(s.t.field.stores.hide.stock,0)
 assert(!s.t.knowledge.artifacts?.length&&!s.t.knowledge.lab.retry)
 same(s)
}
for(const verdict of [0,1,2]){
 const gen=async()=>[plans[2]]
 gen.judge=async req=>{assert.equal(req.topic,'feasibility');assert(req.state.action.materials.length);return verdict}
 const s=init(763,gen)
 s.oracle('你们要跨海')
 await s.inspire('camp',true)
 assert.equal(s.used,2)
 const k=s.t.knowledge
 assert(!k.tests)
 step(s,980)
 assert.equal(!!k.lab?.attempts,!verdict)
 if(verdict){assert.equal(s.t.field.stores.hide.stock,1);assert(!k.artifacts?.length)}
 else assert(k.voyages.at(-1).missing.some(x=>x[0]==='浮力'))
 same(s)
}
{
 const gen=async()=>[plans[2]]
 gen.judge=async()=>1
 const s=init(763,gen)
 s.oracle('你们要跨海')
 for(let i=0;i<6;i++)await s.inspire('camp')
 assert.equal(s.calls.judged,1)
 assert.equal(s.calls.generated,6)
 assert.equal(s.gates.at(-1).source,'cache')
 s.t.buff[0]=3
 await s.inspire('camp')
 assert.equal(s.calls.judged,2)
 assert.equal(s.used,9)
 assert.equal(estimate({input:3000,output:400,cached:0}).peak,.0092)
 const bad=structuredClone(plans[2]);bad.steps[0][1].inputs=[['不存在',1,'份']]
 assert(!s.choices(context(s.t,'','camp').request,[bad]).length)
 assert(!normalizePlan('invention',cmd('误用',['pursue','交谈']).plan))
}
console.log('Social: compilation, nested reuse, relationships, stock, uncertainty, cached verdicts, retries, durability, range and replay OK')
{
 const s=init(17)
 s.oracle('你们要跨海')
 s.proposePlan('camp',plans[2])
 assert(!s.pending)
 const ctx=context(s.t,'','camp',true).info.state
 assert.deepEqual(ctx.research.gap,['芦苇',2,'份',1])
 const want=structuredClone(plans[2])
 want.steps[0][1].inputs[0][1]=1
 let calls=0
 s.generate=async info=>{
  calls++
  assert.deepEqual(info.state.research.gap,['芦苇',2,'份',1])
  return [want]
 }
 s.step({seq:1,dt:.1})
 await new Promise(r=>setTimeout(r,0))
 assert.equal(calls,1)
 assert.equal(s.consultations[0].result,'started')
 assert.equal(s.t.errands.active.length,1)
 assert.equal(s.t.errands.active[0].design.inputs[0][1],1)
 step(s,800)
 same(s)
}
{
 const s=init(),t=s.t,p=t.people[0]
 const before=chances(t,p,2),old=p.skills[2],low=assist(p,2)
 const h=t.knowledge.hands??={},records=h.observers??={}
 records[p.life.id]={belief:5,history:[]}
 assert(chances(t,p,2).seek>before.seek)
 const high=chances(t,p,2).insight
 p.skills[2]=100
 assert(chances(t,p,2).insight>high)
 assert(assist(p,2)>low)
 p.skills[2]=old
}
{
 const s=init()
 s.oracle('你们要跨海')
 const order=cmd('相互帮忙',['compose',[['cooperate',2,5],['signal','需要助手'],['promise','照看'],['fulfill','照看']]])
 const p=act(s,order).p
 const q=s.t.people.find(x=>x!==p&&x.pursuit)
 const r=s.t.knowledge.inquiry
 for(let i=0;i<160&&!r.latest;i++)step(s,1)
 assert(r.latest&&r.latest.partner)
 assert.equal(r.latest.lead,p.life.id);assert.equal(r.latest.partner,q.life.id)
 assert(r.latest.multiplier>1&&r.latest.multiplier<=2)
 assert(p.social.help.by===q.life.id&&q.social.help.by===p.life.id)
 assert(Math.abs(Object.values(r.work).reduce((a,x)=>a+x,0)-r.progress)<1e-8)
 assert.equal(s.t.knowledge.social.stats.ops.fulfill,1)
 assert.equal(s.t.knowledge.social.alerts[0].tag,'需要助手')
 same(s)
}
{
 let prayer,discovery,ambient
 for(let seed=1;seed<=8;seed++){
  const s=init(seed);s.oracle('你们要跨海')
  const r=s.t.knowledge.inquiry
  for(let i=0;i<7200;i++){
   step(s,1)
   if(r.waiting&&!prayer){
    prayer=true
    const power=s.t.power
    if(power>=1){s.oracle('先试试附近的材料');assert.equal(r.answer,'先试试附近的材料');assert(s.t.power<=power-.999)}
    else {step(s,400);assert(!r.waiting);assert(r.log.some(x=>x.event==='未得回应'))}
    same(s)
   }
   if(r.hypothesis)discovery=true
   if(discovery&&prayer)break
  }
  if(discovery&&prayer)break
 }
 assert(prayer&&discovery)
 for(let seed=763;seed<=768;seed++){
  const s=init(seed);step(s,3600)
  if(s.t.knowledge.inquiry?.ambient){ambient=true;assert(!s.t.knowledge.directive);break}
 }
 assert(ambient)
}
console.log('Inquiry: actual material gap, alternate design, ability, consent, cooperative credit, oracle, insight, ambient research and deterministic save OK')
{
 // A single real failed attempt enters one person's memory. Partners learn
 // through subsequent contact, without clan-wide skill assignment.
 const s=init(6),t=s.t
 s.oracle('你们要跨海')
 s.proposePlan('camp',plans[2]);s.confirm()
 for(let i=0;i<1800&&!t.knowledge.lab?.failed;i++)step(s,1)
 const b=plans[2].steps[0][1],trial=t.knowledge.lab.evidence.find(x=>x.kind==='craft')
 const has=p=>p.know?.some(m=>m.id===trial.id)
 const creator=t.people.find(has)
 assert(creator);assert.equal(t.people.filter(has).length,1)
 assert.equal(craftBonus(t,creator,b).points,1)
 const first=()=>t.knowledge.lab.transfers?.find(x=>x.id===trial.id)
 for(let i=0;i<2000&&!first();i++)step(s,1)
 const transfer=first();assert(transfer)
 assert.equal(transfer.from,creator.life.id)
 const peer=t.people.find(p=>p.life.id===transfer.to),stranger=t.people.find(p=>!has(p))
 assert.equal(craftBonus(t,peer,b).points,1)
 assert.equal(craftBonus(t,stranger,b).points,0)
 assert.equal(testimony(t,peer)[0][1],'试作失败')
 assert(!testimony(t,stranger).some(x=>x[1]==='试作失败'))
 assert.equal(context(t,peer.life.id,'person').info.state.research.experience[0][1],'试作失败')
 assert(!context(t,stranger.life.id,'person').info.state.research?.experience?.some(x=>x[1]==='试作失败'))
 same(s)
 console.log('Knowledge transfer:',transfer,'new crafter bonus +1; uninformed +0')
}
