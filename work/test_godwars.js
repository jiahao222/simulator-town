import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {rates,socialAct} from './society.js'
import {FACTIONS,createFactions,tickGods,CAMP_SITES} from './factions.js'
import {initConflict,tickConflict} from './conflict.js'

const clone=o=>JSON.parse(JSON.stringify(o))
const HEARTH=[-.14,.42]
const POSITIONS=CAMP_SITES
const live=t=>t.war.units.filter(u=>!u.dead&&!u.retreat)
const liveRaiders=t=>live(t).filter(u=>u.kind==='raider')

function reach(t,pred,max=30000,dt=.2){
 let n=0
 while(!pred(t)&&n++<max)t.tick(dt)
 assert.ok(pred(t),'condition not reached within tick budget')
 return n
}
function seedForPlayer(id){
 for(let seed=1;seed<500;seed++)if(createFactions(seed).player===id)return seed
 throw new Error('no seed for player '+id)
}
function rivalState(id,extra={}){
 return {id,x:0,y:0,level:0,population:1,housing:1,food:20,wood:20,power:1,
  action:'围火祭'+FACTIONS[id].god,raids:0,raidReady:false,build:0,boon:0,
  lastReady:0,seed:1000+id*97,...extra}
}
const godHost=(day,level,rivals)=>({day,level,society:{rivals},war:{}})

// 0. 固定氏族接口、单一玩家氏族与两处敌营坐标
{
 assert.deepEqual(clone(FACTIONS),[
  {name:'霜湾部族',god:'涅拉',color:'#68ced7',totem:'双浪',trait:'粮产+18%'},
  {name:'白鹿部族',god:'赫恩',color:'#a3ca79',totem:'鹿角',trait:'木产+20%'},
  {name:'灰烬部族',god:'布兰',color:'#ef9862',totem:'焰纹',trait:'营建+16%'}
 ])
 for(let seed=1;seed<=40;seed++){
  const a=createFactions(seed),b=createFactions(seed)
  assert.deepEqual(a,b,'createFactions is deterministic')
  assert.ok(Number.isInteger(a.player)&&a.player>=0&&a.player<3)
  assert.equal(a.rivals.length,2)
  assert.deepEqual(a.rivals.map(r=>r.id).sort((x,y)=>x-y),[0,1,2].filter(x=>x!==a.player))
 }
 const t=new Tribe(763,'origins'),s=t.society
 assert.equal(s.clans,undefined,'three-clan co-governance is gone')
 assert.ok(t.people.length>0&&t.people.every(p=>p.clan===s.player),'only player clan lives in the village')
 assert.deepEqual(s.rivals.map(r=>[r.x,r.y]),POSITIONS.map(([x,y])=>[x,y]))
 assert.deepEqual(s.rivals.map(r=>r.id).sort((x,y)=>x-y),[0,1,2].filter(x=>x!==s.player))
 console.log('PASS faction interface, single-clan village and rival camp positions')
}

// 1. 原始模式前两期无狼、不可战；真实推进到第三期才接触外敌
{
 const t=new Tribe(763,'origins')
 assert.equal(t.level,0)
 assert.equal(t.war.units.filter(u=>!u.dead).length,0)
 tickConflict(t,5)
 assert.equal(t.war.units.filter(u=>!u.dead).length,0,'no wolves before contact')
 for(const stance of ['guard','hunt','parley']){
  const r=t.strategy(stance)
  assert.equal(r.ok,false,'strategy '+stance+' must fail before third era')
 }
 assert.equal(t.miracle(3),false,'thunder unavailable before contact/unlock')

 let sawLevel1=false,checkedLevel1=false,guard=0
 while(t.level<2&&guard++<30000){
  t.tick(.2)
  if(t.level<2){
   if(t.level===1){
    sawLevel1=true
    if(!checkedLevel1){
     checkedLevel1=true
     assert.equal(t.strategy('hunt').ok,false,'no war in second era either')
     assert.equal(t.strategy('parley').ok,false,'no diplomacy in second era either')
    }
   }
   assert.equal(live(t).length,0,'no wolves, raiders or bosses in first two eras')
   assert.equal(t.war.wave,0,'boss waves do not advance before contact')
  }
 }
 assert.ok(t.level>=2,'real ticks should reach the third era')
 assert.ok(sawLevel1,'should pass through the second era')
 assert.equal(t.war.contact,true)
 assert.ok(live(t).some(u=>u.kind==='wolf'),'contact opens with real wolves')
 console.log('PASS origins first two eras have no wolves and no war; contact opens at era 3')
}

// 2. 模型不能带敌方命令操控来袭或指挥敌神
{
 const t=new Tribe(763,'origins')
 reach(t,x=>x.level>=2)
 const s=t.society,beforeRivals=clone(s.rivals)
 for(const c of [
  {op:'relief',id:s.rivals[0].id},
  {op:'relief',id:s.rivals[1].id},
  {op:'command',id:s.rivals[0].id,action:'raid'},
  {op:'gift',id:s.rivals[1].id,food:5},
  {op:'rival',id:s.rivals[0].id,action:'move'}
 ]){
  assert.equal(socialAct(t,c).ok,false,'model enemy command must be rejected')
 }
 assert.deepEqual(clone(s.rivals),beforeRivals,'rejected enemy commands do not mutate rivals')

 const plan={goal:'敌方指令不得生效',days:[[40,20,30,10],[40,20,30,10],[40,20,30,10]],enemy:'raid'}
 const raiderCount=liveRaiders(t).length,attacker=t.war.attacker
 const raids=clone(s.rivals)
 assert.equal(t.adopt(plan),true)
 assert.equal('enemy' in t.plan,false,'enemy field is stripped from society plans')
 assert.equal(liveRaiders(t).length,raiderCount,'enemy plan does not trigger a raid')
 assert.equal(t.war.attacker,attacker)
 assert.deepEqual(clone(s.rivals),raids,'enemy plan does not touch rival gods')

 t.wood=Math.max(t.wood,20)
 const reachable={goal:'守备但不号令敌军',days:[[35,25,30,10],[35,25,30,10],[35,25,30,10]],stance:'guard',enemy:'raid'}
 assert.equal(t.adopt(reachable),true)
 assert.equal('enemy' in t.plan,false)
 assert.equal(liveRaiders(t).length,raiderCount,'even with a stance, enemy cannot be ordered to raid')
 assert.deepEqual(clone(s.rivals),raids)
 assert.equal(t.strategy('raid').ok,false,'raid is not a player strategy')
 console.log('PASS model cannot command rival gods or inject an enemy raid')
}

// 3. 三位神明各有真实经济特性、献祭付出与神迹效果
{
 const expected={0:['grain',1.18],1:['wood',1.2],2:['craft',1.16]}
 for(let id=0;id<3;id++){
  const t=new Tribe(seedForPlayer(id),'origins')
  assert.equal(t.society.player,id)
  const r=rates(t),[key,mult]=expected[id]
  assert.ok(Math.abs(r[key]-mult)<1e-9,FACTIONS[id].name+' trait applies to '+key)
  for(const other of ['grain','wood','craft']){
   if(other!==key)assert.ok(Math.abs(r[other]-1)<1e-9,'other production lines stay neutral')
  }
 }

 // 献祭：旧石器时代最早第10天才开始献祭；三神都会在真实日结算中付出自己的特色实物并积累神力。
 for(let id=0;id<3;id++){
  const early=id===0?rivalState(id,{population:1,housing:1,food:20,wood:1,power:1,seed:777+id*31}):
   id===1?rivalState(id,{population:1,housing:3,food:1,wood:6,power:1,seed:777+id*31}):
   rivalState(id,{population:1,housing:3,food:2,wood:20,power:1,seed:777+id*31})
  tickGods(godHost(1,0,[early]))
  assert.equal(early.power,1,'no sacrifice before day 10 in the Paleolithic')
  assert.ok(!early.action.includes(FACTIONS[id].god),'no shrine action before day 10 in the Paleolithic')

  const r=id===0?rivalState(id,{population:1,housing:1,food:20,wood:1,power:1,seed:777+id*31}):
   id===1?rivalState(id,{population:1,housing:3,food:1,wood:6,power:1,seed:777+id*31}):
   rivalState(id,{population:1,housing:3,food:2,wood:20,power:1,seed:777+id*31})
  tickGods(godHost(10,0,[r]))
  assert.ok(r.action.includes(FACTIONS[id].god)&&/献|祭/.test(r.action),FACTIONS[id].god+' should receive a sacrifice')
  assert.equal(r.boon,0,'sacrifice alone does not create a miracle boon')
  assert.ok(r.power>1,'sacrifice converts goods into divine power')
  if(id===0)assert.ok(r.food<20,'grain god pays food')
  if(id===1)assert.ok(r.wood<6,'timber god pays wood')
  if(id===2)assert.ok(r.wood<20,'craft god pays wood')
 }

 // 神迹：在无献祭的日子，不同神明都会消耗神力施放不同神迹。
 for(let id=0;id<3;id++){
  const day=id===1?2:1 // (day + id) is odd, with power >= 3, so no sacrifice today
  const r=id===1?rivalState(id,{population:1,housing:3,food:1,wood:5,power:9,boon:0,seed:888+id*37}):
   rivalState(id,{population:1,housing:1,food:20,wood:1,power:9,boon:0,seed:888+id*37})
  tickGods(godHost(day,0,[r]))
  assert.equal(r.power,1,'miracle spends 8 power at level 0')
  assert.equal(r.boon,3,'miracle grants a three-day boon')
  assert.ok(r.action.includes(FACTIONS[id].god)&&/恩雨|林间|神火/.test(r.action),FACTIONS[id].god+' miracle differs')
  if(id===1)assert.ok(r.wood>7.5,'timber miracle creates extra wood (no expansion)')
  if(id===2)assert.ok(r.build>2,'craft miracle advances construction')
 }

 // 涅拉恩雨确实提高粮产：同状态同一天，有恩雨的粮产增量更高。
 const base=rivalState(0,{population:1,housing:1,food:20,wood:1,power:4,boon:0,seed:4242})
 const blessed=rivalState(0,{population:1,housing:1,food:20,wood:1,power:4,boon:1,seed:4242})
 tickGods(godHost(1,0,[base]))
 tickGods(godHost(1,0,[blessed]))
 assert.ok(blessed.food-20>(base.food-20)*1.5,'rain boon boosts grain harvest')
 assert.equal(blessed.boon,0,'boon counts down after the day')
 console.log('PASS three gods: traits, paid sacrifices, distinct miracles and rain harvest bonus')
}

// 4. 准备出兵会真实扣除该敌神的资源并进入待命，但尚未掠夺
{
 const t=new Tribe(763,'origins')
 reach(t,x=>x.level>=2)
 const [targetId,otherId]=t.society.rivals.map(r=>r.id)
 const day=targetId%2?22:21 // make (day+targetId) odd so sacrifice does not run
 const target=rivalState(targetId,{level:2,population:10,housing:10,food:30,wood:5,power:11,boon:0,raids:0,lastReady:0,raidReady:false,seed:31337})
 const other=rivalState(otherId,{level:0,population:2,housing:5,food:1,wood:0,power:0,boon:0,seed:31338})
 const high=godHost(day,2,[clone(target),clone(other)])
 const low=godHost(day,1,[clone(target),clone(other)])
 tickGods(high)
 tickGods(low)
 const hr=high.society.rivals[0],lr=low.society.rivals[0]
 assert.equal(lr.raidReady,false,'rival only prepares once player reaches era 3')
 assert.equal(hr.raidReady,true,'sufficient rival resources prepare a raid')
 assert.equal(hr.raids,0,'preparing is not yet a launched raid')
 assert.ok(hr.action.includes(FACTIONS[targetId].name)&&hr.action.includes('集结'),'preparation is announced in rival action')
 const costPower=3+2,costFood=2+Math.floor(2/2),costWood=1
 assert.ok(Math.abs((lr.power-hr.power)-costPower)<1e-9,'preparation deducts power')
 assert.ok(Math.abs((lr.food-hr.food)-costFood)<1e-9,'preparation deducts food')
 assert.ok(Math.abs((lr.wood-hr.wood)-costWood)<1e-9,'preparation deducts wood')
 console.log('PASS preparing a raid pays power, food and wood before any raider spawns')
}

// 5. 两敌营各自从领地出兵，航行需时；出粮谈和能撤军；击败掠兵只削减对应氏族
{
 const t=new Tribe(763,'origins')
 reach(t,x=>x.level>=2)

 function resetWar(){
  t.war=initConflict(t)
  t.war.units=[]
  t.war.nextBoss=Infinity
  t.war.nextPack=Infinity
  t.war.contact=true
  t.war.attacker=null
  t.war.raidTurn=0
 }
 function launchFrom(targetId){
  resetWar()
  for(const r of t.society.rivals)r.raidReady=false
  const r=t.society.rivals.find(x=>x.id===targetId)
  r.raidReady=true;r.raids=0;r.population=Math.max(12,r.population)
  tickConflict(t,.01)
  return r
 }

 for(const targetId of t.society.rivals.map(r=>r.id)){
  // 出地、名称、航行速度与预计航时
  const r=launchFrom(targetId)
  assert.equal(r.raidReady,false)
  assert.equal(r.raids,1)
  assert.equal(t.war.attacker,targetId)
  const spawned=t.war.units.filter(u=>u.kind==='raider')
  assert.ok(spawned.length>=2,'launch spawns a real raider band')
  for(const u of spawned){
   assert.equal(u.clan,targetId)
   assert.equal(u.name,FACTIONS[targetId].name+'掠兵')
   assert.equal(u.homeX,r.x)
   assert.equal(u.homeY,r.y)
   assert.ok(Math.hypot(u.x-r.x,u.y-r.y)<.05,'raiders spawn at their own camp, not the hearth')
   assert.ok(Math.hypot(u.x-HEARTH[0],u.y-HEARTH[1])>.4,'raiders start far from the player hearth')
  }
  const first=liveRaiders(t)[0]
  assert.ok(first)
  const startX=first.x,startY=first.y
  const targetDist=Math.hypot(first.tx-startX,first.ty-startY)
  const eta=targetDist/.087
  assert.ok(eta>4&&eta<12,'rival camp has a real multi-second march ETA, got '+eta.toFixed(1))
  tickConflict(t,1)
  const mover=t.war.units.find(u=>u.id===first.id)
  assert.ok(mover&&!mover.dead&&!mover.retreat)
  const moved=Math.hypot(mover.x-startX,mover.y-startY)
  assert.ok(moved>.06&&moved<=.087*1.05,'raider travels at real speed without teleporting')
  assert.ok(Math.hypot(mover.tx-mover.x,mover.ty-mover.y)>targetDist*.55,'raider is still en route after one second')

  // 玩家出粮谈和：粮不足失败；付出 10 粮后掠兵掉头返回自己的营地
  const foodBefore=t.food
  t.food=5
  const poor=t.strategy('parley')
  assert.equal(poor.ok,false,'parley fails without 10 food')
  assert.equal(t.food,5)
  assert.ok(t.war.units.filter(u=>u.kind==='raider'&&!u.dead).every(u=>!u.retreat),'failed parley does not withdraw troops')
  t.food=Math.max(foodBefore,40)
  const paidFood=t.food
  const parley=t.strategy('parley')
  assert.equal(parley.ok,true,'player can pay food for peace')
  assert.equal(t.food,paidFood-10,'parley costs exactly 10 food')
  assert.equal(t.war.stance,'parley')
  assert.equal(t.war.attacker,null)
  assert.ok(t.war.truceUntil>t.war.time)
  const retreating=t.war.units.filter(u=>u.kind==='raider'&&!u.dead)
  assert.ok(retreating.length>0)
  for(const u of retreating){
   assert.equal(u.retreat,true)
   assert.equal(u.tx,u.homeX)
   assert.equal(u.ty,u.homeY)
  }
  let back=0
  while(t.war.units.some(u=>u.kind==='raider'&&!u.dead)&&back++<200)tickConflict(t,.2)
  assert.equal(t.war.units.some(u=>u.kind==='raider'&&!u.dead),false,'all raiders march home and disappear')

  // 击败该族任一掠兵：只减该氏族人口，不扣玩家或另一敌族人口
  const r2=launchFrom(targetId)
  const other=t.society.rivals.find(x=>x.id!==targetId)
  const popBefore=r2.population,otherPopBefore=other.population,ownBefore=t.people.length
  assert.ok(popBefore>=2)
  const victim=liveRaiders(t).find(u=>u.clan===targetId)
  assert.ok(victim)
  t.war.focus=victim.id
  t.accepted=Math.max(t.accepted,4)
  t.power=30
  t.lastSmite=null
  assert.equal(t.miracle(3),true,'thunder can defeat a live rival raider')
  const killed=t.war.units.filter(u=>u.kind==='raider'&&u.clan===targetId&&u.dead>0).length
  assert.ok(killed>=1,'at least one raider of the target clan fell')
  assert.equal(r2.population,Math.max(1,popBefore-killed),'only the attacked clan loses population')
  assert.equal(other.population,otherPopBefore,'the uninvolved rival clan keeps its population')
  assert.equal(t.people.length,ownBefore,'the player clan loses no people')
  assert.ok(t.people.every(p=>p.clan===t.society.player))
 }
 console.log('PASS both camps spawn at own territory with travel time, parley withdraws them, and raider deaths hit only that rival clan')
}

console.log('ALL GODWARS TESTS PASSED')
