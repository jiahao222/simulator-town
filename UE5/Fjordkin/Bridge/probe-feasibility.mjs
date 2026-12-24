// Optional explicit diagnostic. Only synthetic cases, never log a credential or raw response.
import {decisionClient} from './decisions.mjs'
import {verdicts,evidence} from './feasibility.mjs'
import {Session} from './session.mjs'
import {context} from './rules.mjs'
import {readFileSync} from 'node:fs'
const probe=decisionClient(process.env,async(url,options)=>{
 const res=await fetch(url,options)
 const data=await res.clone().json().catch(()=>({}))
 console.log('HTTP',res.status,'counts',data.usage?.input_tokens,data.usage?.output_tokens,'probabilities',Object.fromEntries(Object.entries(data.answers?.pick?.probabilities||{}).filter(([k,v])=>/^p[0-2]$/.test(k)&&Number.isFinite(v))))
 return res
})
if(!probe)throw Error('FJORD_DECISION_URL required')
const a=new Session(763,null,true,{radius:128})
a.oracle('你们要跨海')
const plans=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans
const req=evidence(a.t,a.choices(context(a.t,'','camp').request,plans).find(c=>c.plan.steps[0][0]==='derive'))
if(!req)throw Error('invalid fixture')
for(const [caseName,state] of [['nearshore',req.state],['ocean',{...req.state,event:'立即载人横渡大洋',missing:[['浮力',2,99],['续航',3,60]]}]]){
 try{
 const answer=await probe({...req,state},AbortSignal.timeout(6500))
 console.log(caseName,answer,verdicts[answer])
 }catch{console.log('no valid answer');process.exitCode=1;break}
}
