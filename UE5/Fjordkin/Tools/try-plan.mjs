// Run an isolated camp with an example or a captured model response. No HTTP or model service.
import {readFileSync} from 'node:fs'
import {Session} from '../Bridge/session.mjs'
import {rules,context} from '../Bridge/rules.mjs'
import {replaySaveSync} from '../Bridge/world.mjs'
const topic=process.argv[2]||'invention',filename=process.argv[3]
if(!Object.hasOwn(rules.topics,topic))throw Error('Use one of '+Object.keys(rules.topics))
const input=filename?JSON.parse(readFileSync(filename,'utf8').replace(/^\uFEFF/,'')):rules.examples[topic]
const plans=input.raw?.plans??input.plans
if(!Array.isArray(plans)||plans.length>3)throw Error('Expected a response with up to three plans')
const g=new Session(763)
const step=(verb='',id='',dt=0,plan)=>g.step({seq:g.seq+1,dt,verb,id,plan})
if(topic==='faith'){
 step('speed')
 for(let i=0;i<500&&g.t.wild;i++)step('','',.25)
 step('speed')
}
if(topic==='person')step('select','A1')
const {error,request}=context(g.t,g.selected,topic)
if(error)throw Error(error)
const accepted=g.choices(request,plans)
if(!accepted.length)throw Error('No feasible plans under current conditions')
g.offer(accepted[0])
const preview=step().preview
if(!preview?.valid||step('ok').feedback!=='done')throw Error('Failed to start')
for(let i=0;i<1600&&((g.t.errands?.active.length??0)>0||g.t.knowledge.event);i++)step('','',.25)
const data=g.save()
const verified=data.ok&&replaySaveSync(JSON.parse(data.json)).ok&&g.s.replay(g.t).ok
console.log(JSON.stringify({topic,feasible:accepted.map(c=>c.plan.name),preview,verified,
 outcome:g.t.knowledge.experiences[0],delivered:g.t.errands?.history?.slice(0,4),waterDrawn:g.t.knowledge.drawn,aiCalls:g.used},null,2))
if(!verified)process.exitCode=1
