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
const sample=[]
const report=new URL('../../../outputs/Fjordkin-Short-API.json',import.meta.url)
const previous=existsSync(report)?JSON.parse(readFileSync(report)).sample:[]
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
for(const mode of ['personal','camp','research']){
 const s=new Session(6,null,true,{radius:128}),t=s.t
 let actor
 if(mode==='personal'){
  for(let i=0;i<3000&&!actor;i++){
   tick(s)
   actor=t.people.find(p=>p.know?.length&&!p.carry&&availableForNpc(p,t.time))
  }
  assert(actor)
 }
 if(mode==='research')s.oracle('你们要跨海')
 const {info,request}=context(t,actor?npcId(actor):'',actor?'person':'camp',true)
 const b=chatPacket(provider,info,prompts,limits)
 const old=chatPacket(provider,{...info,mode:null},prompts,limits)
 const chars=b=>b.messages.reduce((n,m)=>n+m.content.length,0)
 const row={mode,day:t.day,fullChars:chars(old),shortChars:chars(b),maxOutput:b.max_tokens}
 const msg=await ask(b)
 const content=msg?.content.find(x=>x.type==='text')?.text
 if(!content){row.unavailable=true;sample.push(row);continue}
 row.outputChars=content.length
 row.outputTokens=msg.usage?.output
 let proposals
 try{proposals=readPlans(content,mode)}catch(e){row.invalid=true;console.log(e.message.slice(0,60),content.slice(0,320))}
 const fix=correction(info,proposals)
 if(fix){
  const packet=chatPacket(provider,fix.info,prompts,limits)
  const next=await ask(packet)
  row.repairChars=chars(packet)
  row.repairTokens=next?.usage?.output
  const raw=next?.content.find(x=>x.type==='text')?.text
  proposals=fix.apply(readPlans(raw,fix.info.mode))
 }
 const c=s.choices(request,proposals)[0]
 if(!c&&proposals?.length)console.log('declined',JSON.stringify(proposals).slice(0,280))
 if(c){
  row.plan=c.plan;row.fullReplyChars=JSON.stringify({plans:[c.plan]}).length
  const a=issueAction(t,s.s,c)
  row.started=a.ok
  for(let i=0;i<1500&&(a.p?.pursuit||a.p?.errand);i++)tick(s)
  row.completions=t.knowledge.social?.stats.actions[c.plan.name]||0
  row.socialResult=t.knowledge.social?.recent.find(x=>x.id===c.plan.name)?.result
  row.trials=t.knowledge.lab?.attempts||0
  row.trialResult= t.knowledge.lab?.evidence?.find(e=>e.kind==='craft')?.result
  const restored=replaySaveSync(JSON.parse(s.save().json));assert(restored.ok)
  assert.deepEqual(socialReport(restored.t),socialReport(t));row.replayed=true
 }else row.reason=proposals?.length?'方案未通过当时世界校验':row.invalid?'格式无效':'未提议'
 sample.push(row)
 console.log(JSON.stringify(row))
}
if(sample.some(a=>a.plan))writeFileSync(report,JSON.stringify({provider,previous,
 note:'用 Pi 无工具模式对每个场景发起一次，越界数字另发修正请求。输入字符仅统计实际两条消息正文，排除 Pi 自带的外层提示。回复由游戏编译，实际执行并重放。fullReplyChars 是同一方案展开为兼容 JSON 的字符数。',sample},null,2)+'\n')
else throw Error('No executable proposals')
