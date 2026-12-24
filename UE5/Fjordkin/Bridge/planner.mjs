import {chatPacket,readPlans} from './compact.mjs'
import {limits} from './rules.mjs'
import {decisionClient} from './decisions.mjs'
import {readFileSync} from 'node:fs'
const rules=JSON.parse(readFileSync(new URL('./prompts.json',import.meta.url)))
// Send only the bounded simulation snapshot. Voice, credentials and replay logs stay local.
export function planner(env=process.env,send=fetch){
 if(!env.FJORD_AI_URL){
  const judge=decisionClient(env,send)
  return judge?{onlyDecisions:true,judge,auto:env.FJORD_AI_AUTO==='1',realmAuto:env.FJORD_AI_AUTO!=='0'}:null
 }
 const url=new URL(env.FJORD_AI_URL)
 const loop=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
 if(url.protocol!=='https:'&&!(loop&&url.protocol==='http:')||url.username||url.password||url.hash||url.search)throw Error('Use HTTPS or a local gateway for AI')
 url.pathname=url.pathname.replace(/\/+$/,'')
 if(!url.pathname.endsWith('/chat/completions'))url.pathname=url.pathname.replace(/\/$/,'')+'/chat/completions'
 const model=env.FJORD_AI_MODEL||'deepseek-ai/DeepSeek-V4.1-Flash-1214'
 const key=env.FJORD_AI_KEY
 let judge=null
 try{judge=decisionClient(env,send)}
 catch{console.warn('Invalid decision service URL. Using validated plans in model order.')}
 const generate=async function(info,signal,onUsage){
  const headers={'Content-Type':'application/json'}
  if(key)headers.Authorization='Bearer '+key
  const body=chatPacket(model,info,rules,limits)
  const response=await send(url,{method:'POST',redirect:'error',signal,headers,body:JSON.stringify(body)})
  if(!response.ok)throw Error('gateway')
  const reader=response.body.getReader(),parts=[]
  let total=0
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>65536){await reader.cancel();throw Error('size')}
   parts.push(value)
  }
  const data=JSON.parse(Buffer.concat(parts).toString('utf8')),text=data?.choices?.[0]?.message?.content
  const u=data.usage||{}
  const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:0
  const input=count(u.prompt_tokens)
  onUsage?.({input,output:count(u.completion_tokens),cached:Math.min(input,count(u.prompt_cache_hit_tokens??u.prompt_tokens_details?.cached_tokens))})
  if(typeof text!=='string'||text.length>3400||key&&text.includes(key))throw Error('invalid response')
  return readPlans(text,info.mode,info.state.target)
 }
 generate.supportsAnnals=generate.supportsLines=true
 generate.model=model
 generate.judge=judge
 generate.auto=env.FJORD_AI_AUTO==='1'
 generate.realmAuto=env.FJORD_AI_AUTO!=='0'
 return generate
}

