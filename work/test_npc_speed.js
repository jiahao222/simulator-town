// No network. Exercise the real time driver, village AI, optional model outings
// and NPC director together. Pass --millennium for a 720,000-step stress run.
import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createTimeFlow} from './timeFlow.js'
import {council} from './council.js'
import {createStudy} from './study.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'

const long=process.argv.includes('--millennium')
let ms=100,behavior='ok'
const requests=[]
const ui={
 'meta[name=command-ai]':{content:'1'},'meta[name=npc-ai]':{content:'auto'},
 '#pause':{classList:{contains:()=>false}},'#dialog':{open:false,close(){}},
 '#mode':{value:'server'},'#judge':{value:'none'},'#error':{},'#repeat':{},'#limit':{},'#npcAI':{checked:true},'#npcLimit':{value:'48'},
 '#personalAI':{},'#personalLimit':{value:6},'#visitBudget':{},'#apply':{}
}
globalThis.document={hidden:false,querySelector:k=>ui[k]||null}
globalThis.location={protocol:'http:',hostname:'127.0.0.1'}
globalThis.performance={now:()=>ms}
globalThis.fetch=async (path,options)=>{
 const data=JSON.parse(options.body)
 requests.push({path,n:data.actors?.length,fast:!!data.fast})
 if(behavior==='fail'||path!=='/npc')return {ok:false}
 return {ok:true,json:async()=>({choices:data.actors.map((a,i)=>({id:a.id,job:i===0?(a.job+1)%3:-1,why:i===0?'interest':'stay'}))})}
}
const flush=async()=>new Promise(r=>setImmediate(r))
function create(mode='origins',full=false){
 const t=new Tribe(763,mode)
 const study=full?createStudy(763,mode):{steps:0,step(){this.steps++},record(){}}
 const ai=council(t,study,()=>{},()=>{})
 ai.configure()
 for(const id of ['#repeat','#personalAI','#npcAI'])ui[id].checked=true
 ui['#limit'].value='9999';ui['#apply'].onclick()
 assert.equal(ai.auto,true,ui['#error'].textContent)
 if(t.field)assert(t.outingStatus.enabled)
 const flow=createTimeFlow({t,study,ai,now:()=>ms})
 return {t,study,ai,flow}
}
{
 const {flow,t,study}=create()
 const years=long?1000:10
 assert(flow.jump(years,'year'))
 let frames=0
 while(flow.status.jumping){
  flow.advance(.02)
  if(flow.status.waiting)await flush()
  ms+=1000
  assert(++frames<30000)
 }
 assert.equal(t.day,1+4*years)
 assert.equal(study.steps,years*720)
 assert.deepEqual(requests,[{path:'/npc',n:8,fast:true}])
 assert.equal(t.npcStatus.reviewed,8)
 assert.equal(t.npcStatus.localFast,false)
 assert.equal(flow.lastSummary.npcBatches,1)
 assert.equal(t.outingStatus.used,0)
 console.log('PASS fast jump',years,'years',study.steps,'steps',frames,'frames',requests,'population',t.population)
}
{
 requests.length=0
 const {flow,t,study}=create('classic',true)
 for(const speed of [10,100,1000,0,100,10]){
  assert(flow.setSpeed(speed))
  flow.advance(.04);await flush();flow.advance(.04);ms+=45000
 }
 assert.deepEqual(requests,[{path:'/npc',n:48,fast:true}])
 const file=buildSave(t,study)
 assert(file.ok,file.message)
 const restored=replaySaveSync(parseSave(file.json).save)
 assert(restored.ok,restored.message)
 assert.deepEqual(restored.t.people,t.people)
 assert(study.replay(t).ok)
 assert.equal(requests.length,1)
 console.log('PASS speed changes, pause, large-batch save and replay')
}
{
 requests.length=0;behavior='fail'
 const {flow}=create()
 flow.setSpeed(1000)
 for(let i=0;i<5;i++){flow.advance(.01);await flush();ms+=30000}
 assert.equal(requests.length,1)
 console.log('PASS failed batch never retries during fast play')
}
{
 requests.length=0;behavior='ok'
 const t=new Tribe(763),study=createStudy(763)
 const ai=council(t,study,()=>{},()=>{})
 const flow=createTimeFlow({t,study,ai,now:()=>ms})
 flow.advance(.31)
 assert.equal(requests.length,1)
 flow.setSpeed(1000);await flush();flow.advance(.01)
 ms+=60000;flow.advance(.01)
 assert.deepEqual(requests,[{path:'/npc',n:12,fast:false}])
 flow.setSpeed(1);flow.advance(.31);await flush();flow.advance(.02)
 assert.equal(requests.length,2)
 console.log('PASS an in-flight batch uses the only fast slot, 1x resumes normal rotation')
}
{
 requests.length=0
 ui['#npcLocalFast']={checked:true}
 const {t,flow,ai}=create()
 assert.equal(t.npcStatus.localFast,true)
 for(const speed of [10,0,100,1000]){
  flow.setSpeed(speed);flow.advance(.05);ms+=60000
 }
 assert(flow.jump(1,'year'))
 flow.advance(.02)
 assert.equal(flow.lastSummary.npcBatches,0)
 assert.deepEqual(requests,[])
 assert(ai.auto&&t.outingStatus.enabled)
 delete ui['#npcLocalFast']
 console.log('PASS local fast mode suppresses all three automatic endpoints')
}
{
 requests.length=0
 const t=new Tribe(763),study=createStudy(763)
 const ai=council(t,study,()=>{},()=>{})
 const flow=createTimeFlow({t,study,ai,now:()=>ms})
 flow.advance(.31)
 assert(flow.jump(1,'year'))
 await flush();flow.advance(.02)
 assert.equal(flow.lastSummary.npcBatches,0)
 assert.equal(requests.length,1)
 ms+=60000
 assert(flow.jump(1,'year'))
 flow.advance(.02);await flush();flow.advance(.02)
 assert.equal(flow.lastSummary.npcBatches,1)
 assert.equal(requests.length,2)
 console.log('PASS jump summary excludes in-flight requests and counts fresh batches')
}
{
 requests.length=0
 const {flow,t}=create()
 flow.advance(.31)
 assert.deepEqual(requests.map(r=>r.path),['/plan'])
 flow.setSpeed(100)
 await flush()
 for(const speed of [100,0,10,1000]){
  ms+=60000;flow.setSpeed(speed);flow.advance(.04)
 }
 assert.equal(requests.length,1)
 assert.equal(t.npcStatus.used+t.outingStatus.used,0)
 console.log('PASS an outstanding automatic council uses the fast slot even on failure')
}
