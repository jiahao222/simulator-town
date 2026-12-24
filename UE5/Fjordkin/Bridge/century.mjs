// Reproducible headless game. The simulation runs every 1/30 second.
// Opt-in Pi calls for selected research opportunities only. All resulting
// actions go through the same Session and study log as the PCVR client.
import {writeFileSync,readFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {Session} from './session.mjs'
import {npcId,availableForNpc,FACTIONS,replaySaveSync,YEAR_DAYS} from './world.mjs'
import {chatPacket,readPlans} from './compact.mjs'
import {limits} from './rules.mjs'
import prompts from './prompts.json' with {type:'json'}
const seed=Number(process.env.FJORD_RUN_SEED||71),days=100*YEAR_DAYS
const primal=process.argv.includes('--primal')
const live=process.argv.includes('--live-pi'),oracle=process.argv.includes('--silent')?'':'海的那边是应许之地'
const replay=process.argv.includes('--cached')
const model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
const dir=new URL('../../../outputs/',import.meta.url)
const cache=new URL('../../../work/UnityBuild/research-'+seed+'.json',import.meta.url)
const prior=existsSync(cache)?JSON.parse(readFileSync(cache,'utf8')):[]
let requests=0,hits=0,misses=0
const writer=async info=>{
 const packet=chatPacket(model,info,prompts,limits)
 assert(['research','repair','reactions'].includes(info.mode))
 const [sys,scene]=packet.messages
 const key=JSON.stringify(packet.messages)
 let reply=prior.find(x=>x.key===key)?.reply
 if(reply)hits++
 else if(live){
  const path=join(process.env.APPDATA,'npm/node_modules/@earendil-works/pi-coding-agent/dist/cli.js')
  requests++
  reply=execFileSync(process.execPath,[path,'-p','--no-session','--no-tools','-ne','-nc','-ns','-np','--no-themes','--provider','local-provider','--model',model,'--thinking','off','--system-prompt',sys.content,scene.content],
    {encoding:'utf8',windowsHide:true,timeout:65000,maxBuffer:65536,stdio:['ignore','pipe','pipe']}).trim()
  prior.push({key,reply});writeFileSync(cache,JSON.stringify(prior))
 }else{misses++;throw Error('uncached turn')}
 const last=consults.at(-1)
 if(info.mode==='research'){last.speaker=info.state.role.name;last.actor=info.state.role.id;last.raw=reply}
 else last.repair={mode:info.mode,reply}
 return readPlans(reply,info.mode,info.state.target)
}
writer.model=model
const s=new Session(seed,live||replay?writer:null,false,{radius:128,focus:0,...(primal?{primal:true}:{})}),t=s.t,k=t.knowledge
if(oracle){s.oracle(oracle);assert.equal(k.directive.text,oracle)}
const daily=[],consults=[],episodes=[],probes=[],results=[],campaigns=[],records=[],read=new WeakSet()
let prevHarvest=0,prevEat=0,trigger='',pending,solved,final,yearMark=0
function note(items,out,filter=()=>true){
 for(const x of items||[])if(!read.has(x)){
  read.add(x)
  if(filter(x))out.push(structuredClone(x))
 }
}
function collect(){
 note(t.war.campaigns,campaigns)
 note(k.inquiry?.log,episodes,x=>x.who||x.name||x.event==='未得回应')
 note(k.lab?.notes,probes)
 note(k.voyages,results)
 note(t.society.history,records)
}
function census(){
 return {day:t.day,people:t.population,adults:t.count,children:t.family.children.length,stage:t.stageName,food:t.food,wood:t.wood,
  births:t.family.births,deaths:t.family.deaths,rank:t.rank,faith:t.accepted,frontier:s.frontier(),directive:k.directive,
  research:{phase:k.inquiry?.phase,rounds:k.inquiry?.round,attempts:k.lab?.attempts||0,failed:k.lab?.failed||0,
  perceptions:k.inquiry?.perceptions||{},completed:!!k.inquiry?.done},artifacts:k.artifacts?.map(a=>({name:a.blueprint.name,remaining:a.count,uses:a.times,wear:a.durability}))||[]}
}
for(let i=0;i<days*180;i++){
 if(i===days*180-1){collect();final=structuredClone(census())}
 if(i%15===0){
  collect()
  const r=k.inquiry
  if((live||replay)&&r&&!r.done){
   const revision=[t.level,r.round,r.waiting?'waiting':'free',k.directive?.intent?.day||0].join('/')
   if(trigger!==revision){
    trigger=revision
    pending=r.waiting?null:{cause:t.day===1?'你亲耳听到神谕。你会怎样理解，眼下愿意做什么？':r.route==='灵光一闪'?'你刚有了一点想法，可以用手头材料试一试，也可以怀疑原来的想法。':'人们又提起旧神谕。按你所知，眼下能做什么？',who:r.route==='灵光一闪'?r.hypothesis?.who:r.latest?.lead}
   }
   if(pending&&!t.errands?.active?.length&&!k.sailing){
    const free=t.people.filter(p=>p.clan===t.society.player&&!p.carry&&p.i!==t.sanctum.smith&&availableForNpc(p,t.time))
    let speaker=free.find(p=>npcId(p)===pending.who)
    if(!speaker&&!t.people.some(p=>npcId(p)===pending.who))speaker=free[(seed+r.round+t.level*3)%free.length]
    if(speaker){
     const row={day:t.day,year:Math.ceil(t.day/YEAR_DAYS),stage:t.stageName,trigger:pending.cause}
     consults.push(row)
     const before=s.consultations.at(-1)
     await s.inspire('camp',true,speaker,pending.cause,null,'construction',10)
     if(s.consultations.at(-1)!==before){
      row.event=structuredClone(s.consultations.at(-1))
      row.plan=s.traces.findLast(x=>x.day===t.day)?.steps
      console.log('DS',row.day,row.speaker,row.event.result,row.raw?.slice(0,175))
     }else consults.pop()
     pending=null
    }
   }
  }
 }
 const day=t.day,oldBook=k.yearbook?.stores,already=oldBook?.energy.lateFood||0
 if((i+1)%180===0){
  const b=k.yearbook.stores
  const morning=t.family.archive.filter(x=>x.day===day).map(x=>[x.id,x.reason])
  daily.push({day,population:t.population,daybreak:morning,endingFood:+t.food.toFixed(3),
   harvested:+(b.harvest-prevHarvest).toFixed(3),eaten:+(b.consumed-prevEat).toFixed(3),
   forest:+t.forest.toFixed(3),moisture:+k.land.moisture.toFixed(2),
   stocks:Object.fromEntries(Object.entries(k.land.sites).map(([id,a])=>[id,+a.stock.toFixed(3)]))})
  prevHarvest=day%YEAR_DAYS?b.harvest:0;prevEat=day%YEAR_DAYS?b.consumed:0
 }
 t.tick(1/30)
 if(day!==t.day&&oldBook){
  const r=daily.at(-1),extra=oldBook.energy.lateFood-already
  if(extra>0){
   r.extra=+extra.toFixed(3);r.endingFood=+Math.max(0,r.endingFood-extra).toFixed(3)
   r.eaten=+(r.eaten+extra).toFixed(3)
   if(day%YEAR_DAYS)prevEat+=extra
   if(day===days)final.food=Math.max(0,final.food-extra)
  }
 }
 s.s.step(t)
 if(t.day>yearMark+100){yearMark+=100;console.log('Year',yearMark/4,'population',t.population,t.stageName,'raids',t.war.raids)}
}
s.annals.observe(null,false)
const annals=s.annals.report()
assert.equal(annals.length,100)
const saved=s.save()
assert(saved.ok,saved.message)
const copy=replaySaveSync(JSON.parse(saved.json))
assert(copy.ok,copy.message)
assert.deepEqual(copy.t.knowledge.yearbook,k.yearbook)
assert.deepEqual(copy.t.war.encounters,t.war.encounters)
assert.deepEqual(copy.t.knowledge.directive,k.directive)
assert.deepEqual(copy.t.knowledge.land,k.land)
assert.deepEqual(copy.t.people.map(p=>p.life.body),t.people.map(p=>p.life.body))
assert.deepEqual(copy.t.family.archive,t.family.archive)
assert.deepEqual(copy.t.people.map(p=>p.life.foodHistory),t.people.map(p=>p.life.foodHistory))
const total=Object.fromEntries(['harvest','consumed','spoiled','capped','looted','other','shortDays','unmet'].map(field=>[field,+annals.reduce((sum,row)=>sum+row.food[field],0).toFixed(2)]))
for(const {food:b} of annals)assert(Math.abs(b.opening+b.harvest-b.consumed-b.spoiled-b.capped-b.looted+b.other-b.closing)<.061)
const lives=s.reflection.report(t)
if(lives?.people){
 for(const p of lives.people){
  p.years=p.years.filter(x=>x.day<=days)
  if(p.years.at(-1)?.day===days&&['病逝','饿死','老逝','迁出'].includes(p.status)&&t.family.archive.some(x=>x.id===p.id&&x.day>days))p.status='在世'
 }
 lives.people=lives.people.filter(p=>p.years.length)
 lives.year=100
}
for(const {food} of annals){
 assert(Math.abs(food.consumed-food.energy.eat/4500)<.01)
 assert(Math.abs(food.harvest-food.land.meat-food.land.wild-food.land.crop)<.01)
 assert(food.shortDays<=YEAR_DAYS)
}
if(replay&&!live)assert.equal(misses,0)
assert.equal(daily.length,days)
assert.equal(final.deaths,annals.reduce((n,{food:{energy:e}})=>n+e.starved+e.oldAge+e.healthDeaths,0))
const data={seed,oracle,model:live||replay?model:null,days,years:100,ticks:s.s.steps,clan:FACTIONS[t.society.player],requests,hits,decisionRequests:0,rivalRequests:0,
 method:'每年四日，每日180次结算。第400日末取人口与资源，下一次日界结清年记。仅开局神谕、时代变化和研究里程碑可能触发研究员提案。无二次神谕。',verifiedReplay:true,kcalPerPortion:4500,
 final,total,annals,daily,discoveries:Object.values(k.land.first).filter(x=>x.day<=days),consults,episodes,probes,results,records,campaigns,stories:s.stories(),lives}
if(primal)data.practices=k.land.practice
const base='Fjordkin-Century'+(primal?'-Primal':'')+(oracle?live||replay?'':'-Local':'-Silent')+(seed===71?'':'-'+seed)
const reportFile=new URL(base+'.json',dir)
if(replay&&existsSync(reportFile)){
 const prev=JSON.parse(readFileSync(reportFile,'utf8'))
 if(JSON.stringify(prev.daily)===JSON.stringify(daily)&&JSON.stringify(prev.consults)===JSON.stringify(consults)){
  data.origin=prev.origin||{requests:prev.requests,hits:prev.hits}
 }
}
writeFileSync(reportFile,JSON.stringify(data,null,2))
writeFileSync(new URL(base+'-Save.json',dir),saved.json)
console.log('Done',base,'calls',requests,'hits',hits,'outcomes',consults.map(x=>x.event?.result),'food',total,'final',JSON.stringify(final).slice(0,190))
