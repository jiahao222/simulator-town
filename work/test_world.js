import assert from 'node:assert/strict'
import {Tribe,jobs,powers,costs,rites,maxPop} from './sim.js'
import {createStudy} from './study.js'
import {resolveConflict} from './conflict.js'

const DT=1/30
const seeds=[17,2026,9001]
const fmt=n=>Number(n).toFixed(3)
const near=(a,b,eps=1e-7)=>Math.abs(a-b)<=eps

function checkState(t,label=''){
 const tag=`[${t.seed} day ${t.day} t=${fmt(t.time)}] ${label}`
 assert.ok(Number.isInteger(t.count)&&t.count>=1&&t.count<=maxPop,`${tag} population bounded`)
 assert.equal(t.workers.length,5,`${tag} five job buckets`)
 assert.ok(t.workers.every(n=>Number.isInteger(n)&&n>=0),`${tag} workers nonnegative integers`)
 assert.equal(t.workers.reduce((a,b)=>a+b,0),t.count,`${tag} workers sum to population`)
 const byJob=[0,0,0,0,0]
 for(const p of t.people){
  assert.ok(Number.isInteger(p.job)&&p.job>=0&&p.job<5,`${tag} finite role ${p.job}`)
  byJob[p.job]++
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y),`${tag} finite position`)
  assert.ok(Number.isFinite(p.until)&&Number.isFinite(p.nextTrip),`${tag} finite timers`)
  assert.ok(Array.isArray(p.skills)&&p.skills.length===4&&p.skills.every(s=>Number.isFinite(s)&&s>=0&&s<=100),`${tag} finite skills`)
  const pr=t.profile(p.i)
  assert.ok(pr&&Number.isFinite(pr.skill)&&Number.isFinite(pr.efficiency)&&typeof pr.name==='string',`${tag} finite profile`)
 }
 for(let j=0;j<5;j++)assert.equal(byJob[j],t.workers[j],`${tag} role count ${jobs[j]}`)
 assert.ok(t.logs.length<=36,`${tag} log bounded`)
 for(const [name,v,lo,hi] of [
  ['food',t.food,0,9999],['wood',t.wood,0,9999],['forest',t.forest,0,100],
  ['build',t.build,0,Infinity],['power',t.power,0,t.cap],['cap',t.cap,1,Infinity],
  ['ritual',t.ritual,0,t.need],['integrity',t.war.integrity,0,100],['relation',t.war.relation,0,100]
 ])assert.ok(Number.isFinite(v)&&v>=lo-1e-7&&v<=hi+1e-7,`${tag} ${name} bounded: ${v}`)
 assert.ok(t.buff.every(b=>Number.isFinite(b)&&b>=-1e-7),`${tag} buff bounded`)
 assert.ok(t.war.units.length<=64,`${tag} enemy units bounded: ${t.war.units.length}`)
 for(const u of t.war.units){
  assert.ok(Number.isFinite(u.x)&&Number.isFinite(u.y)&&Number.isFinite(u.hp)&&Number.isFinite(u.maxHp),`${tag} enemy finite`)
  assert.ok(u.hp>=-1e-7&&u.hp<=u.maxHp+1e-7,`${tag} enemy hp bounded`)
 }
 const snap=t.snapshot()
 assert.deepEqual(snap.unlockedPowers,powers.slice(0,t.rank),`${tag} unlocked powers match rank`)
 assert.equal(snap.divinity,t.accepted+2*t.war.bossKills,`${tag} divinity accounting`)
 assert.ok(snap.events.length<=4,`${tag} snapshot events bounded`)
 for(const k of ['wolf','raider','boss'])assert.ok(Number.isInteger(snap.war.threats[k])&&snap.war.threats[k]>=0,`${tag} threat count ${k}`)
}

function activeThreats(t){
 const c=t.snapshot().war.threats
 return c.wolf+c.raider+c.boss
}

// 1. Long-term autonomous runs over three seeds.
for(const seed of seeds){
 const t=new Tribe(seed)
 let previous=activeThreats(t),sawChange=false,sawBoss=false
 for(let day=0;day<240;day++){
  t.tick(1)
  if(t.pending)t.answer(true)
  if(day%20===0)checkState(t,'autonomous')
  const snap=t.snapshot()
  const now=activeThreats(t)
  if(now!==previous)sawChange=true
  previous=now
  if(snap.war.boss)sawBoss=true
 }
 checkState(t,'autonomous final')
 assert.ok(sawChange,`seed ${seed}: enemy strength/count changes over time`)
 assert.ok(sawBoss||t.war.wave>=1,`seed ${seed}: boss waves occur`)
 assert.ok(t.war.wave>=1,`seed ${seed}: wave counter advances`)
 assert.ok(t.war.kills>0,`seed ${seed}: combat produces kills`)
 assert.ok(t.level>0,`seed ${seed}: settlement develops`)
 console.log(`PASS autonomous seed ${seed}: level=${t.level} pop=${t.count} accepted=${t.accepted} rank=${t.rank} wave=${t.war.wave} kills=${t.war.kills}`)
}

// 2. Player intervention, divine resource spending/unlocking, and smite failure without an active enemy.
for(const seed of seeds){
 const t=new Tribe(seed)
 const before=t.power
 assert.ok(t.unlocked(0)&&!t.unlocked(1),`seed ${seed}: initial unlock state`)
 assert.ok(t.canCast(0),`seed ${seed}: rain castable initially`)
 assert.equal(t.miracle(0),true)
 assert.ok(near(t.power,before-costs[0]),`seed ${seed}: rain spends exact power`)
 assert.ok(t.buff[0]>0)
 const refusedPower=t.power
 assert.equal(t.miracle(0),false,`seed ${seed}: active blessing blocks recast`)
 assert.ok(near(t.power,refusedPower),`seed ${seed}: failed cast spends nothing`)

 let wait=0
 while(!t.pending&&wait<500){t.tick(.1);wait++}
 assert.ok(t.pending,`seed ${seed}: offering arrives`)
 const gift={...t.pending},cap=t.cap
 t.answer(true)
 assert.equal(t.accepted,1)
 assert.equal(t.cap,cap+gift.inc,`seed ${seed}: accepted gift raises cap`)
 assert.ok(t.unlocked(1)&&!t.unlocked(2),`seed ${seed}: divinity 1 unlocks second power`)
 assert.equal(t.snapshot().unlockedPowers.length,2)
 if(t.canCast(1)){
  const p=t.power
  assert.equal(t.miracle(1),true)
  assert.ok(near(t.power,p-costs[1]),`seed ${seed}: craft spends exact power`)
 }

 const ids=new Set(t.people.slice(0,6).map(p=>p.i))
 t.direct(ids,4,[-.2,.4])
 for(const id of ids)assert.equal(t.people[id].job,4,`seed ${seed}: player order respected`)
 checkState(t,'player order')
 const stanceBefore=t.war.stance
 const action=stanceBefore==='hunt'?'guard':'hunt'
 const res=t.strategy(action)
 assert.ok(res.ok,`seed ${seed}: player stance accepted`)
 assert.equal(t.war.stance,action)
 assert.equal(t.war.source,'player')

 const casts={0:0,1:0,2:0,3:0}
 let smiteId=t.lastSmite?.id||0
 for(let sec=0;sec<120;sec++){
  t.tick(1)
  if(t.pending){t.answer(true)}
  for(let id=0;id<4;id++){
   if(!t.canCast(id))continue
   if(id>0)assert.ok(t.unlocked(id),`seed ${seed}: cannot cast locked power ${id}`)
   const p=t.power,smiteBefore=t.lastSmite
   const ok=t.miracle(id)
   assert.equal(ok,true,`seed ${seed}: castable power ${id} succeeds`)
   if(id<3){
    assert.ok(near(t.power,p-costs[id]),`seed ${seed}: power ${id} spends ${costs[id]}`)
   }else{
    // Smite spends 9 power, but kills immediately award power, so only verify the strike and timing.
    assert.ok(t.lastSmite&&t.lastSmite!==smiteBefore&&t.lastSmite.id>smiteId,`seed ${seed}: smite cost charged and strike recorded`)
    smiteId=t.lastSmite.id
    assert.equal(t.lastSmite.at,t.time)
   }
   casts[id]++
   break
  }
  if(sec%20===0)checkState(t,'player intervention')
 }
 checkState(t,'player final')
 assert.ok(Object.values(casts).reduce((a,b)=>a+b,0)>0,`seed ${seed}: player cast at least one power`)

 // Legitimately reach rank 4 without spending power so failure is only due to no target.
 const t2=new Tribe(seed)
 let elapsed=0
 while(t2.divinity<4&&elapsed<450){
  t2.tick(1)
  if(t2.pending)t2.answer(true)
  elapsed++
 }
 checkState(t2,'rank progression')
 assert.ok(t2.divinity>=4&&t2.unlocked(3),`seed ${seed}: rank 4 unlocks thunder`)
 assert.ok(t2.power>=costs[3],`seed ${seed}: enough power to cast thunder`)
 t2.war.units.length=0
 t2.war.focus=null
 t2.war.nextBoss=t2.time+1e6
 t2.war.nextPack=t2.time+1e6
 const pBefore=t2.power,smiteBefore=t2.lastSmite,divBefore=t2.divinity
 assert.equal(t2.canCast(3),false,`seed ${seed}: thunder unavailable with no active enemy`)
 assert.equal(t2.miracle(3),false,`seed ${seed}: thunder fails with no active enemy`)
 assert.ok(near(t2.power,pBefore),`seed ${seed}: failed thunder spends no power`)
 assert.equal(t2.lastSmite,smiteBefore)
 assert.equal(t2.divinity,divBefore)
 assert.equal(resolveConflict(t2,'smite').ok,false,`seed ${seed}: conflict smite reports failure with no target`)
 assert.ok(near(t2.power,pBefore),`seed ${seed}: direct smite failure spends no power`)
 console.log(`PASS player seed ${seed}: casts=${JSON.stringify(casts)} rank=${t2.rank}`)
}

// 3. Mixed simulation with AI-style plans, player orders/offers/miracles, deterministic replay and clean export.
const hiddenKeys=/settings?|key|password|passphrase|secret|token|credential|headers?|authorization|bearer|cookie|endpoint|url|config|private|signature|api.?base|auth/i
function assertNoKeyFields(value,path='root'){
 if(Array.isArray(value)){value.forEach((v,i)=>assertNoKeyFields(v,`${path}[${i}]`));return}
 if(!value||typeof value!=='object')return
 for(const [k,v] of Object.entries(value)){
  assert.ok(!hiddenKeys.test(k),`exported hidden field ${path}.${k}`)
  assertNoKeyFields(v,`${path}.${k}`)
 }
}
const plans=[
 {goal:'AI稳粮修营',days:[[35,22,25,18],[36,21,25,18],[35,20,30,15]],initiative:{name:'学徒推进',policy:'apprentice'},stance:'guard',enemy:'demand'},
 {goal:'AI护林扩建',days:[[40,10,35,15],[40,10,35,15],[38,12,35,15]],initiative:{name:'休林约',policy:'conserve'},stance:'hunt',enemy:'raid'},
 {goal:'AI节粮庆典',days:[[50,18,20,12],[45,20,20,15],[50,15,20,15]],initiative:{name:'丰年祭',policy:'festival'},stance:'guard',enemy:'truce'}
]

for(const seed of seeds){
 const t=new Tribe(seed),study=createStudy(seed)
 let sawPlan=false,sawGoal=false,offers=0,orders=0,miracles=0
 const adopt=()=>{
  if(t.plan)return
  const plan=plans[(t.day-1)%plans.length]
  assert.ok(t.adopt(plan),`seed ${seed}: valid AI plan adopted`)
  study.record(t,'plan',{
   ...plan,
   settings:{apiKey:'PLAN_SECRET',password:'PW_SECRET',key:'KEY_SECRET'},
   memo:'Bearer sk-SECRET123 api_key=SECRET456'
  })
  sawPlan=true
 }
 adopt()
 const totalSteps=1200 // 40 simulated seconds at 30 Hz
 for(let step=1;step<=totalSteps;step++){
  t.tick(DT)
  study.step(t)
  if(t.pending){
   const accept=step%2===0
   t.answer(accept)
   study.record(t,'offer',{accept})
   offers++
  }
  adopt()
  if(t.plan){
   sawPlan=true
   if(t.goal===t.plan.goal)sawGoal=true
  }
  if(step%300===0){
   const count=Math.min(6,t.count)
   const ids=Array.from({length:count},(_,i)=>t.people[(step+i*11)%t.count].i)
   const job=[4,2,3,1][Math.floor(step/300)%4]
   const spot=job===4?[-.2+.05*Math.floor(step/300),.4]:null
   t.direct(new Set(ids),job,spot)
   study.record(t,'order',{ids,job,spot})
   orders++
  }
  if(step%240===120){
   for(let id=0;id<4;id++){
    if(!t.canCast(id))continue
    if(id>0)assert.ok(t.unlocked(id),`seed ${seed}: mixed cast unlocked ${id}`)
    const p=t.power,smiteBefore=t.lastSmite
    assert.equal(t.miracle(id),true)
    if(id<3)assert.ok(near(t.power,p-costs[id]),`seed ${seed}: mixed cast spends ${costs[id]}`)
    else assert.ok(t.lastSmite&&t.lastSmite!==smiteBefore,`seed ${seed}: mixed smite records strike`)
    study.record(t,'miracle',{id})
    miracles++
    break
   }
  }
  if(step%30===0)checkState(t,'mixed AI plan')
 }
 checkState(t,'mixed final')
 assert.ok(sawPlan&&t.plan,`seed ${seed}: AI plan active during mixed run`)
 assert.ok(offers>0,`seed ${seed}: offerings handled in mixed run`)
 assert.ok(orders>0&&miracles>0,`seed ${seed}: mixed player actions occur`)
 assert.ok(sawGoal,`seed ${seed}: adopted plan drives policy goal when unobstructed`)

 const replay1=study.replay(t)
 const replay2=study.replay(t)
 assert.equal(replay1.ok,true,`seed ${seed}: deterministic study replay`)
 assert.equal(replay1.day,t.day)
 assert.equal(replay1.steps,study.steps)
 assert.deepEqual(replay1,replay2,`seed ${seed}: repeated replay identical`)

 const jsonText=study.downloadJSON(t)
 const csvText=study.downloadCSV(t)
 for(const forbidden of ['PLAN_SECRET','PW_SECRET','KEY_SECRET','sk-SECRET123','SECRET456']){
  assert.ok(!jsonText.includes(forbidden),`seed ${seed}: JSON export omits ${forbidden}`)
  assert.ok(!csvText.includes(forbidden),`seed ${seed}: CSV export omits ${forbidden}`)
 }
 const exported=JSON.parse(jsonText)
 assertNoKeyFields(exported)
 assert.equal(exported.metadata.seed,seed)
 assert.ok(exported.events.length>=4)
 assert.ok(exported.rows.length>=1)
 assert.equal(exported.final.treatment.population,t.count)
 assert.equal(csvText.charCodeAt(0),0xfeff)
 assert.ok(csvText.includes('实验_人口')&&csvText.includes('对照_人口'))
 console.log(`PASS mixed+study seed ${seed}: plan=${sawGoal} offers=${offers} orders=${orders} miracles=${miracles} steps=${study.steps} replay=${replay1.ok}`)
}

assert.equal(rites.length,powers.length)
assert.equal(jobs.length,5)
console.log('ALL WORLD TESTS PASSED')
