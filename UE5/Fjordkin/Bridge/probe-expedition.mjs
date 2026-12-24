// Manual research sample only. Uses the same context, proposal validator, gate,
// production, navigation and save as a realm. Pi usage includes its own wrapper.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFileSync,writeFileSync} from 'node:fs'
import {Session} from './session.mjs'
import {context} from './rules.mjs'
import {decisionClient} from './decisions.mjs'
import {replaySaveSync,voyage} from './world.mjs'
const prompts=JSON.parse(readFileSync(new URL('./prompts.json',import.meta.url)))
const events=[]
const entry=process.argv[2]
if(!entry)throw Error('Pass the local Pi entry script as the first argument')
const ask=async({topic,state},signal,add)=>{
 const prompt=(topic==='camp'&&state.research?.wish?prompts.research:prompts[topic])+'\n'+JSON.stringify(state)
 const env={...process.env};delete env.FJORD_DECISION_KEY
 const pending=promisify(execFile)(process.execPath,[entry,'--model','local-provider/deepseek-ai/DeepSeek-V4.1-Flash-1214','--thinking','off','--no-tools','--no-extensions','--no-skills','--no-prompt-templates','--no-context-files','--no-session','-p','--mode','json',prompt],{windowsHide:true,signal,env,maxBuffer:2000000})
 pending.child.stdin.end()
 const p=await pending.catch(()=>null)
 if(!p)throw Error('pi incomplete')
 const m=p.stdout.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s)).find(x=>x.type==='message_end'&&x.message?.role==='assistant')?.message
 if(!m?.usage)throw Error('missing usage')
 const u=m.usage,usage={input:u.input+u.cacheRead+u.cacheWrite,output:u.output,cached:u.cacheRead}
 add(usage)
 const ev={day:state.day,usage}
 events.push(ev)
 const content=m.content.find(x=>x.type==='text').text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'')
 try{
  const {plans}=JSON.parse(content)
  ev.plans=plans.map(p=>p.name)
  ev.eligible=s.choices(context(s.t,'',topic,true).request,plans).map(c=>c.plan.name)
  return plans
 }catch{ev.invalidJSON=true;return []}
}
ask.judge=decisionClient()
const seed=process.argv.includes('--shortage')?17:763
const s=new Session(seed,ask,true,{radius:128})
s.oracle('你们要跨海')
const k=s.t.knowledge
if(seed===17)s.proposePlan('camp',JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans[2])
// Fixed observation grid for comparing runs. The ordinary game uses researchKey().
for(const day of [1,3,5,7]){
 while(s.t.day<day){s.t.tick(1/30);s.s.step(s.t)}
 if(k.artifacts?.some(a=>a.count&&voyage(a,2).ok))break
 if(s.t.errands?.active.length||k.sailing||k.lab?.retry)continue
 if(!context(s.t,'','camp',true).info)continue
 await s.inspire('camp',true)
 console.log(day,s.consultations.at(-1)?.result,events.at(-1)?.plans,s.gates.at(-1)?.verdict??'')
}
while(s.t.day<10){s.t.tick(1/30);s.s.step(s.t)}
const save=s.save(),replayed=save.ok&&replaySaveSync(JSON.parse(save.json)).ok
const data={seed,research:k.inquiry,windowDays:9,observationDays:[1,3,5,7],opening:k.directive,usage:s.budget(),events,consultations:s.consultations,
  decisions:s.gates,traces:s.traces,results:k.programLog||[],lab:k.lab,artifacts:k.artifacts||[],tests:k.tests,voyages:k.voyages||[],replayed}
writeFileSync(new URL(seed===17?'../../../outputs/Fjordkin-Substitution.json':'../../../outputs/Fjordkin-Expedition.json',import.meta.url),JSON.stringify(data,null,2))
console.log('Usage',s.budget(),'replay',replayed)
