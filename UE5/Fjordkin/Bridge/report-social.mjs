import {Session} from './session.mjs'
import {issueAction,craftBonus,previewStory,socialLibrary,socialReport,replaySaveSync} from './world.mjs'
import {diagnostics} from '../../../work/social/train.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {estimate} from './feasibility.mjs'
import {rules} from './rules.mjs'
import assert from 'node:assert/strict'
const write=(name,x)=>writeFileSync(new URL('../../../outputs/Fjordkin-'+name+'.json',import.meta.url),JSON.stringify(x,null,2)+'\n')
write('Social-Library',socialLibrary)
write('API-v1',rules)
const sessions=[],stats={scheduled:0,completed:0,refused:0,cancelled:0,inProgress:0,groups:{},actions:{},ops:{},seconds:{}}
const init=seed=>new Session(seed,null,true,{radius:128})
const advance=(s,days)=>{for(let i=0;i<180*days;i++){s.t.tick(1/30);s.s.step(s.t)}}
for(let seed=763;seed<787;seed++){
 const g=init(seed)
 advance(g,20)
 assert.equal(g.used,0)
 const social=socialReport(g.t)
 const {scheduled,completed,refused,cancelled,groups,ops,actions,seconds}=social.stats
 const inProgress=scheduled-completed-refused-cancelled
 assert.equal(inProgress,g.t.people.filter(p=>p.pursuit?.leader).length)
 sessions.push({seed,population:g.t.population,scheduled,completed,refused,cancelled,inProgress,groups,calls:g.used})
 for(const key of ['scheduled','completed','refused','cancelled','inProgress'])stats[key]+=sessions.at(-1)[key]
 for(const [k,map] of Object.entries({groups,ops,actions,seconds}))for(const [tag,count] of Object.entries(map))stats[k][tag]=(stats[k][tag]||0)+count
 if(seed===763){
  const save=g.save(),replay=replaySaveSync(JSON.parse(save.json));assert(replay.ok);assert.deepEqual(socialReport(replay.t),social)
  write('Society-Seed763',{seed,days:20,social,save:save.save})
 }
}
for(const k in stats.seconds)stats.seconds[k]=+stats.seconds[k].toFixed(3)
const scenario=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans[2]
function experiment(blueprint){
 const rows=[]
 for(let seed=1;seed<=48;seed++){
  const g=init(seed)
  g.oracle('你们要跨海')
  const trial=previewStory(g.t,{goal:'story',source:'settlement',topic:'camp',plan:blueprint})
  const missing=!trial.ok&&trial.msg
  g.proposePlan('camp',blueprint)
  if(g.pending)g.confirm()
  advance(g,20)
  const k=g.t.knowledge
  const v=k.voyages||[]
  rows.push({seed,unavailable:!!missing,missing,attempts:k.lab?.attempts||0,failed:k.lab?.failed||0,made:!!k.artifacts?.length,
   near:v.some(x=>x.km===2&&x.status==='passed'),ocean:v.some(x=>x.km===60&&x.status==='passed'),
   blocks:v.filter(x=>x.status==='blocked').map(x=>({km:x.km,reason:x.missing})),left:k.artifacts?.[0]?.durability})
 }
 return {plan:blueprint,counts:Object.fromEntries(['unavailable','attempts','failed','made','near','ocean'].map(key=>[key,rows.reduce((n,x)=>n+Number(x[key]),0)])),rows}
}
const proto=structuredClone(scenario)
proto.name='试制浮架'
Object.assign(proto.steps[0][1],{name:'试制浮架',tags:['漂浮','平底'],values:[['浮力',160,'千克'],['稳定',3,'级'],['续航',7,'公里'],['耐久',10,'点']],inputs:[['木材',2,'份'],['纤维',2,'份']]})
const generated=experiment(scenario),control=experiment(proto)
const research={seeds:24,days:30,cooperation:0,invocations:0,insights:0,unanswered:0,examples:[]}
for(let seed=1;seed<=24;seed++){
 const g=init(seed)
 g.oracle('你们要跨海')
 advance(g,30)
 const a=g.t.knowledge
 research.cooperation+=a.social.stats.ops.cooperate||0
 research.invocations+=a.social.stats.ops.seek||0
 research.insights+=a.social.stats.ops.insight||0
 research.unanswered+=a.inquiry.log.filter(e=>e.event==='未得回应').length
 if(seed<4)research.examples.push({seed,log:a.inquiry.log})
}
console.log('Research',JSON.stringify({...research,examples:undefined}))
const pricing=[1,10,100,1000].map(n=>({calls:n,...estimate({input:3000*n,output:400*n})}))
write('Social-Report',{conditions:'24个种子，每局20天。计数按活动发起人，秒数按双方参与时间，含赴约。没有付费调用。',diagnostics,stats,sessions,
  trials:'各48个种子，每局20天。独立回放图纸，跳过在线模型。generated为DeepSeek生成的苇皮浮子，control为人工构造近岸浮架对照组。',
  research,generated,control,pricingAssumption:'每轮3000输入400输出，缓存未命中。单位元。只含DeepSeek 1214，不含决策服务。',pricing})
console.log({completed:stats.completed,refused:stats.refused,cancelled:stats.cancelled,inProgress:stats.inProgress,scheduled:stats.scheduled,
 unique:Object.keys(stats.actions).length,ops:Object.keys(stats.ops).length,groups:stats.groups,generated:generated.counts,control:control.counts})
// One controlled intervention to verify whether a learned observation survives
// a change of worker and material. The replacement recipe here is a test input.
{
 const g=init(6),t=g.t,k=t.knowledge
 const tick=()=>{t.tick(1/30);g.s.step(t)}
 g.oracle('你们要跨海')
 g.proposePlan('camp',scenario)
 assert(g.pending);g.confirm()
 const sent=()=>k.lab?.transfers?.find(m=>m.id===k.lab.evidence.find(x=>x.kind==='craft')?.id)
 for(let i=0;i<2000&&!sent();i++)tick()
 const first=sent();assert(first)
 const plan=structuredClone(scenario)
 plan.name='换材复试';plan.why='鹿皮已用去，改用枝条'
 const b=plan.steps[0][1]
 b.name='缚枝小样';b.inputs=[['芦苇',1,'份'],['木材',1,'份']]
 const c={goal:'story',source:'person',actor:first.to,topic:'invention',plan}
 for(let i=0;i<1400&&!previewStory(t,c).ok;i++)tick()
 assert(previewStory(t,c).ok)
 const prior=t.people.map(p=>({id:p.life.id,...craftBonus(t,p,b)}))
 assert.equal(prior.find(x=>x.id===first.to).points,1)
 assert(prior.some(x=>x.points===0))
 const applied=issueAction(t,g.s,c);assert(applied.ok)
 for(let i=0;i<900&&applied.p.errand;i++)tick()
 const check=k.tests.log.find(x=>x.label===b.name)
 assert.equal(check.experience.points,1)
 assert.equal(check.actor,first.to)
 const saved=g.save();assert(saved.ok)
 const replay=replaySaveSync(JSON.parse(saved.json));assert(replay.ok)
 assert.deepEqual(socialReport(replay.t),socialReport(t))
 write('Handoff',{seed:6,source:'原浮子为 DeepSeek 样本。换材图纸由测试明确指定，用于验证新的制作人能否继承经验。首次分享由族人自主行动触发，具体方式见 first.how。',first,prior,plan,check,
   evidence:k.lab.evidence,transfers:k.lab.transfers,tests:k.tests.log,save:saved.save})
 console.log('Verified actual transfer',first.from,first.to,check.experience)
}
