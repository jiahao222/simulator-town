// Offline workload sample. No API or credentials. Retain the live clock and
// event dispatcher, inject only the (fast) model responses, and count requests.
import {Session} from './session.mjs'
import {estimate} from './feasibility.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=new URL('../../../outputs/',import.meta.url)
const log=JSON.parse(readFileSync(new URL('Fjordkin-Substitution.json',dir)))
const fee=log.events[0].usage,snap=log.decisions[0].model
const original=JSON.parse(readFileSync(new URL('./fixtures/shore.json',import.meta.url))).plans[2]
const alt={name:log.traces[0].name,why:'试一试手边的材料',steps:log.traces[0].steps}
const live={deepseekUsage:fee,deepseekCNY:estimate(fee),snapInput:snap.input,snapUSD:snap.input*.04/1e6}
const scenarios={}
for(const mode of ['idle','noPlan','defer','test']){
 const samples=[]
 for(const seed of [1,2,3,5,6,17,19,22,763,764,765,766]){
  const generate=async ({state},signal,usage)=>{
    usage(fee)
    return mode==='noPlan'?[]:[state.research?.gap?alt:original]
  }
  generate.judge=async(req,signal,record)=>{record?.(snap);return mode==='defer'?1:0}
  const s=new Session(seed,generate,true,{radius:128})
  if(mode!=='idle')s.oracle('你们要跨海')
  // 30 full days at the normal runtime rate. Do not wait on wall time.
  for(let i=0;i<3400&&s.t.day<31;i++){
   s.step({seq:s.seq+1,dt:.3})
   if(s.thinking)await new Promise(r=>setImmediate(r))
  }
  assert.equal(s.t.day,31)
  const b=s.budget()
  assert.equal(b.used,b.generated+b.judged)
  samples.push({seed,generation:b.generated,decision:b.judged,requests:b.used,counts:s.consultations.reduce((m,e)=>{m[e.result]=(m[e.result]||0)+1;return m},{}),deepseekCny:estimate(b),snapUSD:b.judged*live.snapUSD})
 }
 const avg=k=>samples.reduce((n,x)=>n+x[k],0)/samples.length
 const gen=avg('generation'),judge=avg('decision'),h=3600*.21/(30*6)
 const estimates={avgGeneration:gen,avgDecision:judge,min:Math.min(...samples.map(x=>x.requests)),max:Math.max(...samples.map(x=>x.requests)),
  perHour:{generation:gen*h,decision:judge*h,deepseekCny:{offPeak:live.deepseekCNY.offPeak*gen*h,peak:live.deepseekCNY.peak*gen*h},snapUSD:live.snapUSD*judge*h}}
 if(mode==='idle')assert.equal(avg('requests'),0)
 scenarios[mode]={estimates,samples}
 console.log(mode,JSON.stringify(estimates))
}
writeFileSync(new URL('Fjordkin-Meter.json',dir),JSON.stringify({currency:'DeepSeek CNY, Snap USD',source:'12 seeds, 30 simulated days, real clock rate 0.21, generated plans replayed offline. Fees extrapolated using a single observed request. No real API requests in benchmark.',live,scenarios},null,2))
