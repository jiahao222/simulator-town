import {campaign} from './frontier.js'
import {award} from './worldItems.js'
import {earnPower} from './sanctum.js'
import {armBeast,isEmber,stepBeast,DEATH} from './beastCombat.js'
import {FACTIONS} from './factions.js'
// The combat clock and wave pattern use no extra random draws from the village.
// A different policy can therefore be compared on the same initial world.
const CAMP=[-.92,.26],HEARTH=[-.14,.42]
const GATES=[[.30,.12],[-.28,-.04],[.30,.56],[-.545,.62]]
const ENEMIES=['raid','demand','truce'],STANCES=['guard','hunt','parley']
const traits=['狂暴后连续快攻','濒危时呼唤狼群','重甲破城，集结破甲']
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const distance=(a,b,x,y)=>(a-x)**2+(b-y)**2
const ok=(msg,x,y)=>({ok:true,msg,x,y})
const fail=msg=>({ok:false,msg})
function note(t,msg){if(t.log)t.log(msg)}
const societyMode=t=>!!t?.society
const contactOpen=t=>!societyMode(t)||(Number.isFinite(t.level)&&t.level>=2)
const bossUnlocked=t=>!societyMode(t)||(Number.isFinite(t.level)&&t.level>=3)
const factionOf=id=>FACTIONS[id]||{name:'异族',god:'敌神',color:'#fff',totem:'',trait:''}
const rivalsOf=t=>Array.isArray(t?.society?.rivals)?t.society.rivals.filter(r=>r&&Number.isFinite(r.id)):[]
const rivalById=(t,id)=>rivalsOf(t).find(r=>r.id===id)||null
const hasActiveRaid=w=>w.units.some(u=>u.kind==='raider'&&!u.dead&&!u.retreat)
function spawn(w,kind,x,y,delay=0,meta=null){
 const id=++w.sequence,angle=id*2.39996
 const hp=kind==='wolf'?18+Math.min(14,w.wave*2):kind==='raider'?30+Math.min(16,w.raids*2):120+Math.min(120,w.wave*12)
 const fac=kind==='raider'&&meta?.clan!=null?factionOf(meta.clan):null
 const name=kind==='boss'?['赤角兽王','霜牙兽王','裂岩兽王'][(w.wave-1)%3]:kind==='wolf'?'荒原狼':fac?fac.name+'掠兵':'烬旗掠兵'
 const u={id,kind,name,x,y,hp,maxHp:hp,hit:0,attack:0,dead:0,ang:0,walk:false,
   tx:HEARTH[0]+Math.cos(angle)*.079,ty:HEARTH[1]+Math.sin(angle)*.079,wait:delay,
   cooldown:0,retreat:false,berserk:false,variant:kind==='boss'?(w.wave-1)%3:0}
 if(fac){u.clan=meta.clan;u.homeX=Number.isFinite(meta.homeX)?meta.homeX:x;u.homeY=Number.isFinite(meta.homeY)?meta.homeY:y}
 // Approach by the two flanks. Keep the southern wolves off the altar stairs.
 if(kind==='wolf'&&y<.15){
  u.via=x<0?[-.274,.235]:[.080,.376]
 }
 if(isEmber(u))armBeast(w,u)
 if(meta?.force){
  u.force=meta.force
  u.hp=u.maxHp=Math.ceil(u.hp*meta.force)
 }
 const tally=w.encounters??={}
 const label=kind==='raider'?'掠兵':u.name
 tally[label]=(tally[label]||0)+1
 w.units.push(u)
 return u
}
export function initConflict(t){
 const w=t.war={units:[],sequence:0,name:'',detail:'',relation:46,enemy:societyMode(t)?'raid':'demand',stance:'guard',
   kills:0,bossKills:0,integrity:100,focus:null,defenders:0,deadline:0,manualUntil:0,
   enemyUntil:0,truceUntil:0,nextDecision:6,raids:0,wave:0,nextBoss:48,nextPack:24,
   volley:0,time:t.time||0,damageTaken:0,spentFood:0,spentWood:0,lostFood:0,lostWood:0,
   demandUntil:0,raidUntil:0,breachUntil:0,source:'local',attacker:null,raidTurn:0}
 if(societyMode(t)){
   w.nextDecision=w.time+6;w.nextBoss=w.time+48;w.nextPack=w.time+24
   w.contact=contactOpen(t)
   if(w.contact){
     spawn(w,'wolf',...GATES[0],.4)
     spawn(w,'wolf',...GATES[1],1.7)
   }
 }else{
   spawn(w,'wolf',...GATES[0],.4)
   spawn(w,'wolf',...GATES[1],1.7)
 }
 describe(w,t)
 return w
}
function openContact(t,w){
 w.contact=true
 w.time=Number.isFinite(t.time)?t.time:(w.time||0)
 w.nextDecision=w.time+6;w.nextPack=w.time+24;w.nextBoss=w.time+48
 w.demandUntil=0;w.raidUntil=0;w.breachUntil=0;w.enemyUntil=0;w.truceUntil=0
 w.volley=0
 if(!w.units.length){
   spawn(w,'wolf',...GATES[0],.4)
   spawn(w,'wolf',...GATES[1],1.7)
 }
}
function priority(u){
 const near=Math.max(0,1-Math.sqrt(distance(u.x,u.y,...HEARTH)))
 return near*15+(u.kind==='boss'?30:u.kind==='raider'?2:0)+(u.attack>0?4:0)
}
function describe(w,t){
 if(t&&societyMode(t)&&!contactOpen(t)){w.focus=null;w.defenders=0;w.name='';w.detail='';return}
 let top=null,best=-1,live=0
 for(const u of w.units)if(!u.dead&&!u.retreat){
   live++;const score=priority(u)
   if(score>best){best=score;top=u}
 }
 w.focus=top?.id??null
 if(t&&societyMode(t)){
   if(top&&top.kind==='boss'){
     w.name=top.name+(top.berserk?' · 狂暴':' · 来袭')
     if(isEmber(top)){
       const dt=w.time-(top.launchAt??-100)
       w.name=top.name+' · '+(dt<.54?'蓄力':dt<1.12?'飞扑':dt<1.64?'震地':w.time-top.spawnAt<1.35?'咆哮':top.berserk?'狂暴':'来袭')
     }
     w.detail=traits[top.variant]+' · '+(top.variant===2?'集结至少 6 人':'集结拦截或施放雷霆')
   }else if(top){
     if(top.kind==='raider'){
       const fac=factionOf(top.clan??w.attacker)
       w.name=fac.name+'进袭'
       w.detail='来敌 '+live+' · '+fac.god+'治下掠兵'+(top.walk?'在敌人前方集结可拦截':'驻守减损，出猎加快击退')
     }else{
       w.name='荒原狼突袭'
       w.detail='来敌 '+live+' · '+(top.walk?'在敌人前方集结可拦截':'驻守减损，出猎加快击退')
     }
   }else if(w.truceUntil>w.time){
     w.name='两族敌神停战';w.detail='余 '+Math.ceil(w.truceUntil-w.time)+' 秒 · 野兽仍会来袭'
   }else if(w.nextBoss-w.time<=12){
     w.name='山间传来低吼';w.detail='兽王约 '+Math.max(0,Math.ceil(w.nextBoss-w.time))+' 秒后现身'
   }else{
     w.name=w.integrity<75?'聚落修缮中':'边境平静'
     w.detail=w.integrity<100?'居民正在修复围栏':'林地暂时安全，可安心生产'
   }
   return
 }
 if(top&&top.kind==='boss'){
   w.name=top.name+(top.berserk?' · 狂暴':' · 来袭')
   if(isEmber(top)){
    const dt=w.time-(top.launchAt??-100)
    w.name=top.name+' · '+(dt<.54?'蓄力':dt<1.12?'飞扑':dt<1.64?'震地':w.time-top.spawnAt<1.35?'咆哮':top.berserk?'狂暴':'来袭')
   }
   w.detail=traits[top.variant]+' · '+(top.variant===2?'集结至少 6 人':'集结拦截或施放雷霆')
 }else if(w.demandUntil>w.time){
   w.name='烬旗部索贡'
   w.detail='余 '+Math.ceil(w.demandUntil-w.time)+' 秒 · 付 10 粮谈和，或备战'
 }else if(top){
   w.name=top.kind==='raider'?'烬旗部进袭':'荒原狼突袭'
   w.detail='来敌 '+live+' · '+(top.walk?'在敌人前方集结可拦截':'驻守减损，出猎加快击退')
 }else if(w.truceUntil>w.time){
   w.name='烬旗部停战';w.detail='余 '+Math.ceil(w.truceUntil-w.time)+' 秒 · 野兽仍会来袭'
 }else if(w.nextBoss-w.time<=12){
   w.name='山间传来低吼';w.detail='兽王约 '+Math.max(0,Math.ceil(w.nextBoss-w.time))+' 秒后现身'
 }else{
   w.name=w.integrity<75?'聚落修缮中':'边境平静'
   w.detail=w.integrity<100?'居民正在修复围栏':'林地暂时安全，可安心生产'
 }
}
function retreat(w){
 for(const u of w.units)if(u.kind==='raider'&&!u.dead){
    u.retreat=true;u.tx=Number.isFinite(u.homeX)?u.homeX:CAMP[0];u.ty=Number.isFinite(u.homeY)?u.homeY:CAMP[1];u.attack=0;u.wait=0;u.via=null;u.stoppedAt=null
 }
}
function enemyChoice(t,w,choice,forced=false){
 if(societyMode(t))return false
 if(w.truceUntil>w.time&&choice!=='truce')return false
 if(choice==='raid'){
   if(w.units.some(u=>u.kind==='raider'&&!u.dead&&!u.retreat))return false
   let size=Math.min(5,2+Math.floor(w.raids/2))
   w.raids++;w.raidUntil=w.time+18;w.demandUntil=0
   w.relation=clamp(w.relation-9,0,100)
   for(let j=0;j<size;j++)spawn(w,'raider',CAMP[0]+.018*j,CAMP[1]+(j%2?-.032:.015),j*.65)
   note(t,'烬旗部派出 '+size+' 名掠兵，从西岸进攻。')
 }else if(choice==='demand'){
   retreat(w);w.demandUntil=w.time+(forced?18:7)
   note(t,'烬旗部索要 10 粮。谈和可免去进袭。')
 }else{
   retreat(w);w.demandUntil=0;w.truceUntil=w.time+(forced?18:12)
   note(t,'烬旗部收兵，边界暂时安宁。')
 }
 w.enemy=choice
 return true
}
function updateDiplomacy(t,w){
 if(societyMode(t))return
 if(w.truceUntil>w.time||w.enemyUntil>w.time||w.breachUntil>w.time)return
 if(w.demandUntil>0&&w.time>=w.demandUntil){
   w.demandUntil=0
   enemyChoice(t,w,'raid');w.nextDecision=w.time+24;return
 }
 if(w.time<w.nextDecision||w.demandUntil>w.time)return
 // Utility depends on the village's actual state, the last raid and past deals.
 const surplus=t.food/Math.max(1,t.count||80)
 const demand=surplus*5+23+(w.raids===0?36:0)-(w.enemy==='demand'?5:0)
 const peace=w.relation*.9+(surplus<.25?14:0)-(w.enemy==='truce'?11:0)
 const raid=54-w.relation*.5+(w.integrity<65?9:0)-(w.enemy==='raid'?9:0)
 const choice=demand>peace&&demand>raid?'demand':peace>=raid?'truce':'raid'
 enemyChoice(t,w,choice)
 if(choice==='truce')w.relation=clamp(w.relation-5,0,100)
 w.nextDecision=w.time+(choice==='raid'?24:17)
}
function updateRivals(t,w){
 if(w.truceUntil>w.time||w.enemyUntil>w.time||w.breachUntil>w.time)return
 if(hasActiveRaid(w))return
 const rivals=rivalsOf(t)
 if(!rivals.length)return
 const turn=Number.isInteger(w.raidTurn)?((w.raidTurn%rivals.length)+rivals.length)%rivals.length:0
 for(let k=0;k<rivals.length;k++){
   const i=(turn+k)%rivals.length,r=rivals[i]
   if(r.raidReady!==true)continue
   const fac=factionOf(r.id)
   const party=r.front?.party,size=party?.n??Math.min(5,2+Math.floor((Number(r.raids)||0)/2))
   if(party){
    r.front.fielded+=size
    delete r.front.party
    campaign(t,{op:'raid',from:r.id,to:t.society.player,size,force:party.force,stance:party.stance})
   }
   const ox=Number.isFinite(r.x)?r.x:CAMP[0]
   const oy=Number.isFinite(r.y)?r.y:CAMP[1]
   r.raidReady=false
   r.raids=(Number(r.raids)||0)+1
   r.action=fac.name+'出兵袭扰聚落'
   w.raids++;w.attacker=r.id;w.enemy='raid';w.raidUntil=w.time+18
   w.relation=clamp(w.relation-9,0,100)
   for(let j=0;j<size;j++)spawn(w,'raider',ox+.008*j,oy+(j%2?-.012:.008),j*.65,{clan:r.id,homeX:ox,homeY:oy,force:party?.force})
   w.raidTurn=(i+1)%rivals.length
   note(t,fac.name+'掠兵自'+fac.god+'辖地来袭。')
   return
 }
}
function fall(t,u){
 const w=t.war
 if(u.dead||u.retreat)return
 const society=societyMode(t)
 let rival=null
 if(society&&u.kind==='raider'){
   rival=rivalById(t,u.clan??w.attacker)
   if(rival){
     const pop=Number.isFinite(Number(rival.population))?Math.floor(Number(rival.population)):1
     rival.population=Math.max(1,pop-1)
   }
 }
 u.hp=0;u.dead=isEmber(u)?DEATH:.7;u.walk=false;u.attack=0;w.kills++
 const reward=t.knowledge?.realm?.devotion?0:u.kind==='boss'?8:u.kind==='raider'?2:1,actual=Math.min(reward,Math.max(0,t.cap-t.power))
 earnPower(t,reward)
 award(t,u.kind==='boss'?'boss':u.kind==='raider'?'raider':'wolf')
 if(u.kind==='boss'){
    campaign(t,{op:'slain',by:u.name})
    w.bossKills++;w.integrity=Math.min(100,w.integrity+15)
    note(t,t.knowledge?.realm?.devotion?'击败'+u.name+'，修复聚落，灵核 +1。':'击败'+u.name+'，修复聚落，神格 +2，灵核 +1。'+(actual>0?'神力 +' + Number(actual.toFixed(1))+'。':'神力已满。'))
 }else if(!w.units.some(v=>!v.dead&&!v.retreat&&v.kind===u.kind)){
    if(society&&u.kind==='raider'){
      const fac=factionOf(u.clan??w.attacker)
      note(t,fac.name+'掠兵败退'+(rival?'，'+fac.name+'人口降至 '+rival.population:'')+'，'+(t.knowledge?.realm?.devotion?'守住了营地。':actual>0?'获得神力。':'神力已满。'))
    }else note(t,(u.kind==='wolf'?'狼群已被击退':'烬旗掠兵败退')+'，'+(t.knowledge?.realm?.devotion?'守住了营地。':actual>0?'获得神力。':'神力已满。'))
 }
}
// Resolve a frozen hit list so a boss's newly summoned guards are not struck on this cast.
export function strikeInside(t,targets){
 const rank=t.rank
 for(const [i,u] of targets.entries()){u.smiteAt=t.war.time;damage(t,u,i===0?55:23)}
 describe(t.war,t);t.ascension(rank)
}
function damage(t,u,value){
 if(u.dead||u.retreat)return
 u.hp=Math.max(0,u.hp-value);u.hit=.135
 if(u.hp<=0)fall(t,u)
 else if(u.kind==='boss'&&!u.berserk&&u.hp<=u.maxHp*.45){
   u.berserk=true;u.enragedAt=t.war.time
   if(u.variant===1){
     const a=Math.atan2(u.ty-u.y,u.tx-u.x)
     for(const side of [-1,1])spawn(t.war,'wolf',u.x+Math.cos(a+side*.6)*.116,u.y+Math.sin(a+side*.6)*.116,.38)
     note(t,u.name+'发出长啸，两匹荒原狼赶来护卫。')
   }else note(t,u.name+(u.variant===2?'蓄力重击，集结六人可破甲。':'陷入狂暴，攻击加快。'))
 }
}
function selectStance(t,stance,manual){
 let w=t.war
 if(!STANCES.includes(stance))return fail('请选择驻守、出猎或谈和。')
 if(!manual&&w.manualUntil>w.time)return fail('保留玩家的边境指令。')
 // A player may take over the same stance from an AI/local order, but an
 // already active player order should not be paid for twice.
 if(stance===w.stance&&w.deadline>w.time&&(!manual||w.source==='player'))return fail('当前策略仍在生效。')
 let food=stance==='hunt'?5:stance==='parley'?10:0,wood=stance==='guard'?4:0
 if(food>t.food||wood>t.wood)return fail(wood?'驻守需要 4 木。':(food===10?'谈和':'出猎')+'需要 '+food+' 粮。')
 t.food-=food;t.wood-=wood;w.spentFood+=food;w.spentWood+=wood
 w.stance=stance;w.deadline=w.time+18;w.source=manual?'player':'ai'
 if(manual)w.manualUntil=w.deadline
 let msg
 if(stance==='guard'){
   w.integrity=Math.min(100,w.integrity+10)
   msg='消耗 4 木加固聚落，三天内减轻袭击损失。'
 }else if(stance==='hunt'){
   msg='花费 5 粮整备猎队，三天内加强远程拦截。'
 }else{
   w.truceUntil=w.time+18;w.enemy='truce';w.demandUntil=0;w.enemyUntil=0
   w.nextDecision=w.truceUntil;w.relation=Math.min(100,w.relation+22)
   if(societyMode(t)){w.attacker=null;w.raidUntil=0}
   retreat(w);msg=societyMode(t)?'付出 10 粮，两族敌神共同停战三天。':'付出 10 粮，烬旗部停战三天。'
 }
 note(t,msg);describe(w,t)
 return ok(msg,...(stance==='parley'?CAMP:HEARTH))
}
export function resolveConflict(t,action){
 const w=t.war||initConflict(t)
 if(societyMode(t)&&!contactOpen(t))return action==='smite'?fail('当前没有可打击的敌人。'):fail('尚未接触外敌。')
 if(action!=='smite')return selectStance(t,action,true)
 describe(w,t)
 const target=w.units.find(u=>u.id===w.focus&&!u.dead&&!u.retreat)
 if(!target)return fail('当前没有可打击的敌人。')
 const {x,y}=target
 // Snapshot the targets before damage: a summoned wolf appears during this
 // strike and must not also be wounded or counted by the same lightning.
 const hit=w.units.filter(u=>!u.dead&&!u.retreat&&distance(u.x,u.y,x,y)<=.17**2)
 for(const u of hit){u.smiteAt=w.time;damage(t,u,u===target?55:23)}
 const n=hit.length
 describe(w,t)
 const msg='雷霆命中 '+n+' 个目标。'
 note(t,msg);return ok(msg,x,y)
}
export function setStrategy(t,stance,enemy){
 const w=t.war||initConflict(t)
 if(societyMode(t)&&!contactOpen(t))return fail('尚未接触外敌。')
 const answer=STANCES.includes(stance)?selectStance(t,stance,false):fail('本轮沿用本地策略。')
 if(!societyMode(t)&&ENEMIES.includes(enemy)&&w.truceUntil<=w.time&&w.breachUntil<=w.time){
   if(enemyChoice(t,w,enemy,true)){w.enemyUntil=w.time+18;w.nextDecision=w.enemyUntil}
 }
 describe(w,t)
 return answer
}
function strike(t,w,u){
 const boss=u.kind==='boss',raider=u.kind==='raider'
 const fort=w.stance==='guard'?(w.deadline>w.time?.34:.80):1
 const guard=t.knowledge?.hands?.ward
 const severity=fort*(raider?Math.sqrt(u.force||1):1)*(t.level>=4?.74:1)*(guard?.end>t.time?guard.factor:1)
 const grain=Math.min(Math.max(0,t.food-3),(boss?5:raider?3:2)*severity)
 const wood=Math.min(Math.max(0,t.wood-1),(boss?4:raider?2:0)*severity)
 t.food-=grain;t.wood-=wood;w.lostFood+=grain;w.lostWood+=wood
 const loss=(boss?(u.variant===2?16:u.variant===1?6:9):raider?4:2.4)*severity
 const applied=Math.min(w.integrity,loss)
 w.integrity=Math.max(0,w.integrity-loss);w.damageTaken+=applied
 u.cooldown=boss?(u.variant===2?(u.berserk?1.8:2.45):u.berserk?(u.variant===0?1.1:1.55):1.95):2.35;u.attack=.42
 if(w.integrity<=0){
   w.breaches=(w.breaches||0)+1
   campaign(t,{op:'breach',from:u.clan??null,by:u.name,to:t.society?.player})
   w.integrity=22;w.breachUntil=w.time+10
   for(const v of w.units)if(!v.dead){
     const rx=v.kind==='raider'?Number.isFinite(v.homeX)?v.homeX:CAMP[0]:-.27
     const ry=v.kind==='raider'?Number.isFinite(v.homeY)?v.homeY:CAMP[1]:-.04
     v.retreat=true;v.tx=rx;v.ty=ry
     v.wait=0;v.attack=0;v.landing=null;v.launchAt=null;v.stoppedAt=null
   }
   note(t,'围栏破损，敌人掠夺后散去。居民重建防线。')
 }
}
// Every resident contributes to at most one foe per volley. Moving residents
// retain their civilian jobs, while nearby rallies deliver a much larger bonus.
function defend(t,w,seconds){
 const targets=w.units.filter(u=>!u.dead&&!u.retreat)
 w.defenders=0
 for(const u of targets){u.support=0;u.rally=0}
 for(const p of t.people){
   p.defending=false;p.targetId=null;p.attack=0
   if(!targets.length||p.stagger>0||p.buildId&&p.partRole)continue
   const rallied=p.job===4&&p.until>t.time
   let best=rallied?.222**2:.133**2,pick=null
   for(const u of targets){
     const d=distance(u.x,u.y,p.x,p.y)
     if(d<best){best=d;pick=u}
   }
   if(!pick)continue
   p.defending=true;p.targetId=pick.id;p.targetX=pick.x;p.targetY=pick.y;p.attack=.25
   w.defenders++
   if(rallied)pick.rally++;else pick.support++
 }
 for(const u of targets){
   const central=distance(u.x,u.y,...HEARTH)<.24**2
   const hunt=w.stance==='hunt'?(w.deadline>w.time?3.5:1.55):0
   const local=Math.min(3.2,u.support*.097)+Math.min(17,u.rally*.86)
   const watch=central?2.45+t.level*.34+Math.max(0,t.level-3)*1.25:0
   const armor=u.kind==='boss'&&u.variant===2&&u.rally<6?.65:1
   const damageRate=(watch+local+hunt)*armor
   if(damageRate>0)damage(t,u,damageRate*seconds)
 }
}
function waves(t,w){
 if(w.time>=w.nextBoss&&w.time>=w.breachUntil){
   if(!bossUnlocked(t)){
     w.nextBoss=w.time+54
   }else{
     w.wave++
     const gate=GATES[(w.wave+1)%GATES.length]
     const u=spawn(w,'boss',...gate)
     if(w.wave>1)spawn(w,'wolf',gate[0]-.066,gate[1]+.028,.6)
     w.nextBoss=w.time+54+6*(w.wave%3)
     note(t,u.name+'现身，'+traits[u.variant]+'。')
   }
 }
 if(w.time>=w.nextPack&&w.time>=w.breachUntil){
   const gate=GATES[(w.sequence+(t.seed||0))%GATES.length]
   const n=t.dry||t.level>=3?3:2
   for(let i=0;i<n;i++)spawn(w,'wolf',gate[0]-.044*i,gate[1]+.027*i,i*.67)
   w.nextPack=w.time+24+(w.sequence%3)*3
 }
}
function step(t,w,dt){
 w.time+=dt
 if(w.deadline<=w.time){
   w.source='local'
   w.stance=w.integrity<67||t.food<14?'guard':w.units.some(u=>!u.dead&&!u.retreat&&u.kind==='boss')?'hunt':'guard'
 }
 if(societyMode(t))updateRivals(t,w);else updateDiplomacy(t,w)
 waves(t,w)
 let sieged=false,clean=false
 for(const u of w.units){
   u.hit=Math.max(0,u.hit-dt);u.attack=Math.max(0,u.attack-dt)
   if(u.dead){u.dead-=dt;if(u.dead<=0){clean=true;u.dead=-1}continue}
   if(u.wait>0){u.wait-=dt;continue}
   if(isEmber(u)){
    if(stepBeast(t,w,u,dt,strike))clean=true
    if(!u.retreat&&u.stoppedAt!=null)sieged=true
    continue
   }
   if(u.via&&(u.retreat||Math.hypot(u.x-u.via[0],u.y-u.via[1])<.009))u.via=null
   let dx=(u.via?.[0]??u.tx)-u.x,dy=(u.via?.[1]??u.ty)-u.y,d=Math.hypot(dx,dy)
   u.walk=d>.008
   if(u.walk){
     const speed=u.retreat?.135:u.kind==='raider'?.087:u.kind==='boss'?[.037,.053,.031][u.variant]:.049
     const f=Math.min(1,dt*speed/d)
     u.x+=dx*f;u.y+=dy*f;u.ang=Math.atan2(dx,-dy)
   }else if(u.retreat){clean=true;u.dead=-1}
   else{
     sieged=true;u.cooldown-=dt
     if(u.cooldown<=0)strike(t,w,u)
   }
 }
 if(clean)w.units=w.units.filter(u=>u.dead>=0)
 for(const p of t.people){
  if(p.attack>0)p.attack=Math.max(0,p.attack-dt)
  if(p.stagger>0)p.stagger=Math.max(0,p.stagger-dt)
 }
 if(!sieged)w.integrity=Math.min(100,w.integrity+dt*(.24+Math.min(1.75,(t.workers?.[2]||0)*.018)))
 w.volley+=dt
 if(w.volley>=.35){defend(t,w,w.volley);w.volley=0}
}
export function tickConflict(t,dt){
 const w=t.war||initConflict(t)
 if(!Number.isFinite(dt)||dt<=0)return
 if(societyMode(t)){
   if(!contactOpen(t)){describe(w,t);return}
   if(!w.contact)openContact(t,w)
 }
 let n=Math.max(1,Math.ceil(dt/.125))
 for(let i=0;i<n;i++)step(t,w,dt/n)
 describe(w,t)
}
export function conflictSnapshot(t){
 const w=t.war||initConflict(t)
 const society=societyMode(t)
 if(society&&!contactOpen(t))describe(w,t)
 let count={wolf:0,raider:0,boss:0}
 for(let u of w.units)if(!u.dead&&!u.retreat)count[u.kind]++
 const boss=w.units.find(u=>u.kind==='boss'&&!u.dead&&!u.retreat)
 const fac=society&&w.attacker!=null?factionOf(w.attacker):null
 const out={name:w.name,detail:w.detail,enemyFaction:society?(fac?fac.name:'两族敌神'):'烬旗部',enemy:w.enemy,relation:w.relation,
   boss:boss?{name:boss.name,ability:traits[boss.variant],hp:Math.ceil(boss.hp),maxHp:boss.maxHp,berserk:boss.berserk}:null,
   demandSeconds:Math.max(0,Math.ceil(w.demandUntil-w.time)),wave:w.wave,damageTaken:Math.round(w.damageTaken),
   stance:w.stance,source:w.source,remainingSeconds:Math.max(0,Math.ceil(w.deadline-w.time)),threats:count,
   integrity:Math.round(w.integrity),kills:w.kills,bossKills:w.bossKills,defenders:w.defenders,
   truceSeconds:Math.max(0,Math.ceil(w.truceUntil-w.time)),foodLost:Math.round(w.lostFood),woodLost:Math.round(w.lostWood)}
 if(society){
   out.attacker=w.attacker??null
   out.rivals=rivalsOf(t).map(r=>({id:r.id,god:factionOf(r.id).god,name:factionOf(r.id).name,population:r.population,raids:r.raids,raidReady:!!r.raidReady,action:r.action}))
 }
 return out
}

