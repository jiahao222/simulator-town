// Optional live provider test. Each reply must survive the same action validator
// as the device build. Never persist CLI metadata, prompts, keys or session logs.
import {Session} from './session.mjs'
import {context,limits} from './rules.mjs'
import {chatPacket,readPlans,correction} from './compact.mjs'
import {issueAction,npcId,replaySaveSync,socialReport,availableForNpc} from './world.mjs'
import prompts from './prompts.json' with {type:'json'}
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFileSync,readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const entry=process.argv[2]
if(!entry)throw Error('Pass the installed Pi entry script')
const provider='local-provider/deepseek-ai/DeepSeek-V4.1-Flash-1214'
async function ask(b){
 const prompt=b.messages.map(x=>x.content).join('\n')
 const env={...process.env};delete env.FJORD_DECISION_KEY
 const pending=promisify(execFile)(process.execPath,[entry,'--model',provider,'--thinking','off','--no-tools','--no-extensions','--no-skills','--no-prompt-templates','--no-context-files','--no-session','-p','--mode','json',prompt],{windowsHide:true,timeout:55000,env,maxBuffer:2000000})
 pending.child.stdin.end()
 const result=await pending.catch(()=>null)
 const msg=result?.stdout.split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x)).find(x=>x.type==='message_end'&&x.message?.role==='assistant')?.message
 return msg
}
const tick=s=>{s.t.tick(1/30);s.s.step(s.t)}
import {inventory} from './world.mjs'
const s=new Session(763,null,true,{radius:128}),t=s.t
const wish='做一件浸水后会改变性质的东西，你们自己想好材料和变化，去试一试'
s.oracle(wish)
const {info,request}=context(t,'','camp',true)
const packet=chatPacket(provider,info,prompts,limits)
const prior=process.argv.includes('--replay')?JSON.parse(readFileSync(new URL('../../../outputs/Fjordkin-Material-DS.json',import.meta.url))):null
const reply=prior?null:await ask(packet)
const raw=prior?JSON.stringify({plans:[prior.plan]}):reply?.content.find(x=>x.type==='text')?.text
if(!raw)throw Error('No response from provider')
console.log('draft',raw.slice(0,380))
let plans=readPlans(raw,'research')
const fix=correction(info,plans)
if(fix){
 const retry=await ask(chatPacket(provider,fix.info,prompts,limits))
 console.log('patch',retry.content.find(x=>x.type==='text').text.slice(0,200))
 plans=fix.apply(readPlans(retry.content.find(x=>x.type==='text').text,fix.info.mode))
}
const c=s.choices(request,plans)[0]
console.log(JSON.stringify(plans).slice(0,380))
if(!c)throw Error('Plan did not validate')
function execute(cmd){
 const a=issueAction(t,s.s,cmd);assert(a.ok,a.msg)
 for(let n=0;n<1400&&(a.p.errand||a.p.pursuit);n++)tick(s)
 return a.p.life.id
}
const maker=execute(c)
const get=()=>inventory(t).find(x=>x.id==='art-1')
const before=get()
const data={seed:763,wish,provider,plan:c.plan,corrected:fix?.fields||prior?.corrected,maker,before,output:reply?.usage?.output||prior?.output,
 note:'图纸和局部反应修正由 DeepSeek 生成。浸水动作由测试指定。用同一图纸在当前材质规则下重演。'}
if(before){
 const task={goal:'story',source:'settlement',topic:'camp',plan:{name:'遇水试验',why:'观察实物受潮后的变化',steps:[['contact','art-1','spring']]}}
 data.requestedByTest=task.plan
 data.tester=execute(task)
 data.after=get();data.report=socialReport(t).matter
}
const saved=s.save()
const replay=replaySaveSync(JSON.parse(saved.json));assert(replay.ok)
assert.deepEqual(socialReport(replay.t),socialReport(t))
data.save=saved.save
console.log(JSON.stringify([data.maker,data.tester,data.after?.values,data.after?.tags]))
writeFileSync(new URL('../../../outputs/Fjordkin-Material-DS.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
