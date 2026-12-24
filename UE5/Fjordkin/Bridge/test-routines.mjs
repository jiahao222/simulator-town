import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {Session} from './session.mjs'
import {issueAction,replaySaveSync,socialReport} from './world.mjs'
import {stepRound} from '../../../work/routine.js'
import {phrases} from '../../../work/gestures.js'
import {compiled} from '../../../work/social/library.js'
const make=(seed=61)=>new Session(seed,null,true,{radius:128})
const frame=s=>s.step({seq:s.seq+1,dt:.15873016})
const client=new URL('../../../Unity/Fjordkin/Assets/',import.meta.url)
const anim=readFileSync(new URL('Hearth.cs',client),'utf8').match(/foreach\(var move in new\[\]\{([^}]+)\}/)[1]
const clips=JSON.parse('['+anim+']')
// Cover model-composed and autonomous dialogue too. These atoms need not
// occur in the static catalogue of activities.
for(const [op,expected] of Object.entries({
 propose:['Propose','Consider'],counter:['Counter','Consider'],withdraw:['Withdraw','Watch'],
 decline:['Decline','Listen'],promise:['Pledge','Nod'],give:['Offer','Receive']
})){
 const row=op==='give'?[op,'other','water',1]:[op,'协商']
 const beats=phrases({time:1.2,clip:'Chat',pair:true},[row])
 assert.deepEqual(beats[0].clips,expected,op)
 for(const clip of expected)assert(clips.includes(clip),clip)
}
for(const m of ['Eira','Finn'])for(const clip of clips)
 assert(existsSync(new URL('Resources/Fjord/'+m+'/A_'+m+'_'+clip+'.fbx',client)),m+' '+clip)
for(const a of Object.values(compiled)){
 assert(clips.includes(a.clip),a.id)
 for(const beat of phrases(a,a.program)||[])for(const c of beat.clips)assert(clips.includes(c),a.id+' '+c)
}
{
 const t=make().t,p=t.people.find(p=>p.job===0)
 const j={food:0,wood:0,training:1,forest:0}
 const tick=(stride=.007)=>{t.time+=1/30;stepRound(t,p,1/30,stride,1,[.5,.2],j)}
 tick()
 assert.deepEqual(p.round.steps.map(x=>x.op),['move','skill','take','move','deliver'])
 const until=index=>{for(let i=0;i<300&&p.round?.index!==index;i++)tick();assert.equal(p.round.index,index)}
 until(1);tick();tick()
 const before=p.round.picked
 p.x=-.22;p.y=.33
 tick(0);assert.equal(p.round.index,0);assert.equal(p.round.picked,before)
 until(3)
 const load=p.round.picked,site=t.knowledge.land.sites[p.round.source.id]
 const reserve=()=>(site.seed||0)+(site.shed||0),beforeStore=reserve()
 assert(load>before&&p.carry)
 p.job=2
 for(let i=0;i<12;i++)tick(0)
 assert.equal(j.food,0)
 until(4)
 assert.equal(j.food,0)
 p.x=-.23;p.y=.33
 tick(0)
 assert.equal(j.food,0);assert.equal(p.round.index,3)
 until(4)
 for(let i=0;i<16;i++)tick()
 assert(!p.round&&!p.carry);assert(j.food>0);assert(Math.abs(j.food+reserve()-beforeStore-load)<1e-9,'Food delivered + seed held back + spilled must equal cargo');assert.equal(t.knowledge.deliveries.food,1)
}
{
 const s=make(763),t=s.t
 const order={goal:'story',source:'settlement',topic:'camp',
  plan:{name:'同行辨材',why:'带伙伴看看再商量',steps:[['compose',[['observe','天气'],['inspect','木材','硬度'],['say','你看这枝条'],['listen']]]]}}
 const r=issueAction(t,s.s,order)
 assert(r.ok,r.msg)
 const performed=new Set()
 for(let i=0;i<300&&r.p.pursuit;i++){
  const f=frame(s),p=f.people.find(x=>x.id===r.p.life.id)
  if(p.timed)performed.add(p.clip)
 }
 assert(performed.has('Examine')&&performed.has('Chat'),[...performed].join(','))
}
{
 const s=make(),carriers=new Set(),used=new Set()
 let exchange=0
 for(let i=1;i<=2500;i++){
  const f=frame(s)
  for(const p of f.people){
   assert(clips.includes(p.clip),p.clip)
   if(p.timed)assert(p.phase>=0&&p.phase<=1)
   used.add(p.clip)
   if(p.clip==='Carry')carriers.add(p.id)
   if(p.clip==='Offer'){
    const peer=f.people.find(x=>x.id===p.partner)
    assert.equal(peer.clip,'Receive');assert.equal(peer.partner,p.id);assert.equal(peer.phase,p.phase)
    exchange++
   }
  }
  if(i===1800){
    assert.equal(carriers.size,8)
    const before=s.t.knowledge.deliveries,save=s.save().save
    assert(before.food>0&&before.wood>0)
    const replay=replaySaveSync(JSON.parse(JSON.stringify(save)));assert(replay.ok)
    assert.deepEqual(replay.t.knowledge.deliveries,before)
    assert.deepEqual(socialReport(replay.t),socialReport(s.t))
  }
 }
 assert(exchange>0)
 assert.equal(s.used,0)
 console.log('Rigs',clips.length,'each, observed',used.size,'clips and',exchange,'paired handoff frames. Conservation, interruption, composition and replay OK')
}
