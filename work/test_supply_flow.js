import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {resolveSize} from './workspec.js'
import {resolveConflict, conflictSnapshot} from './conflict.js'
import {award} from './worldItems.js'

const DT=1/30, EPS=1e-6, SEED=763
const near=(a,b,eps=EPS,msg='')=>assert.ok(Math.abs(a-b)<=eps,msg||`${a} != ${b}`)
const mixedRaw={
  building:'free',name:'四材小亭',site:'south',element:'wood',forms:[
    ['box','timber','#4B3328',0,10,0,20,20,20],
    ['box','stone','#778899',25,10,0,20,20,20],
    ['box','tile','#884422',-25,10,0,20,20,20],
    ['box','bronze','#AA8833',0,10,25,20,20,20]
  ]
}
const windFireRaw={
  building:'free',name:'风火小亭',site:'south',element:'wood',forms:[
    ['box','timber','#4B3328',0,10,0,20,20,20],
    ['box','stone','#778899',0,10,25,20,20,20]
  ]
}
const smallBp=resolveSize(mixedRaw,'small',()=>.5)
const lightBp=resolveSize(windFireRaw,'small',()=>.5)

// 1. 同一世界：工坊制器与真实工地共用非木料库存；从仓库装车的非木料被调走时只退一次，且全程账本守恒。
{
  const t=new Tribe(SEED), s=t.sanctum
  const craft=t.rite({op:'craft',key:'fire'})
  assert.equal(craft.ok,true,craft.msg)
  assert.equal(s.queue.length,1)
  assert.equal(s.bag.bronze,0,'craft must deduct bronze from shared bag')
  assert.equal(s.bag.tile,1,'craft must deduct tile from shared bag')
  const res=t.buildProject(smallBp)
  assert.equal(res.ok,true,res.msg)
  const pr=res.project
  const smith=t.people.find(p=>p.buildId!==pr.id)
  assert.ok(smith)
  t.direct(new Set([smith.i]),2)
  const pin=()=>{
    const ids=new Set()
    for(const p of t.people)if(p.buildId!==pr.id&&p.i!==smith.i&&(p.job!==4||p.until<t.time+2))ids.add(p.i)
    if(ids.size)t.direct(ids,4)
  }
  const keys=['stone','tile','bronze','cloth','herb','core']
  const queued=k=>{let n=0;for(const job of s.queue)n+=job.cost[k]||0;return n}
  const checkInvariant=label=>{
    for(const k of keys){
      const rhs=s.flow.initial[k]+s.flow.produced[k]+s.flow.loot[k]
      const lhs=s.bag[k]+s.flow.transit[k]+s.flow.delivered[k]+s.flow.spent[k]+queued(k)
      near(lhs,rhs,1e-5,`${label} ${k} stored inventory not conserved: ${lhs} != ${rhs}`)
      assert.ok(s.bag[k]>=-1e-9,`${label} ${k} bag negative: ${s.bag[k]}`)
      assert.ok(s.flow.transit[k]>=-1e-9,`${label} ${k} transit negative: ${s.flow.transit[k]}`)
    }
  }
  checkInvariant('start')
  let craftDone=false, craftWhileActive=false, returned=false
  for(let n=0;n<180*30&&!(pr.completed&&craftDone);n++){
    pin()
    t.tick(DT)
    checkInvariant('tick')
    if(!craftDone&&s.crafted===1){
      craftDone=true
      craftWhileActive=!pr.completed
      assert.ok(s.items.some(i=>i.element==='fire'&&i.name==='熔炉战锤'))
      near(s.flow.spent.bronze,3,1e-9)
      near(s.flow.spent.tile,2,1e-9)
    }
    if(!returned){
      const p=t.people.find(q=>q.buildId===pr.id&&q.siteLeg==='fetch'&&q.carry&&q.shipment?.fromStore&&
        ['stone','tile','bronze'].includes(pr.parts[q.siteIndex]?.material))
      if(p){
        const k=pr.parts[p.siteIndex].material
        const before={bag:s.bag[k],transit:s.flow.transit[k],delivered:s.flow.delivered[k],onsite:s.flow.onsite[k],
          part:pr.parts[p.siteIndex],supply:pr.parts[p.siteIndex].supply.slice(),loads:pr.parts[p.siteIndex].loadCount}
        t.direct(new Set([p.i]),0)
        assert.equal(p.buildId,0)
        assert.equal(p.carry,false)
        near(s.bag[k],before.bag+1,1e-9,`${k} returned to store once`)
        near(s.flow.transit[k],before.transit-1,1e-9,`${k} transit decremented once`)
        near(s.flow.delivered[k],before.delivered,1e-9)
        near(s.flow.onsite[k],before.onsite,1e-9)
        assert.deepEqual(before.part.supply,before.supply)
        assert.equal(before.part.loadCount,before.loads)
        checkInvariant('return')
        returned=true
      }
    }
  }
  assert.equal(craftDone,true,'craft must finish in the same world as construction')
  assert.equal(craftWhileActive,true,'craft should finish while the project is still active')
  assert.equal(returned,true,'must exercise returning a stored non-timber load on redispatch')
  assert.equal(pr.completed,true)
  assert.ok(s.flow.delivered.stone>0,'stone load from store must reach the site')
  assert.ok(s.flow.onsite.tile>0&&s.flow.onsite.bronze>0,'tile/bronze without store stock must be processed on site')
  checkInvariant('final')
  near(s.flow.spent.stone,0,1e-9)
  near(s.flow.spent.tile,2,1e-9)
  near(s.flow.spent.bronze,3,1e-9)
  console.log('PASS 1 shared craft/construction stock, redispatch refund, nonwood conservation')
}

// 2. 风只加速运料，火只加速装载/吊装；真实工地同状态对照。
function worlds(bp){
  return [0,1,2].map(()=>{
    const t=new Tribe(SEED),r=t.buildProject(bp)
    assert.equal(r.ok,true,r.msg)
    return {t,pr:r.project}
  })
}
function enable(t,key){
  const price=key==='wind'?5:7
  t.sanctum.levels[key]=1
  t.power=Math.max(t.power,price)
  const r=t.rite({op:'invoke',key})
  assert.equal(r.ok,true,r.msg)
  assert.ok(t.sanctum.until[key]>t.time&&t.sanctum.strength[key]>0)
}
function findCommon(ws,pred){
  for(const p of ws[0].t.people){
    if(!pred(p,ws[0]))continue
    for(const w of ws)assert.ok(pred(w.t.people[p.i],w),`worlds diverged before boost at worker ${p.i}`)
    return p.i
  }
  return -1
}
{
  // 负重运料：风加速，火不影响。
  let ws=worlds(lightBp), idx=-1
  for(let n=0;n<120*30&&idx<0;n++){
    for(const w of ws)w.t.tick(DT)
    idx=findCommon(ws,(p,w)=>p.buildId===w.pr.id&&p.partRole==='toStock'&&p.carry&&
      Math.hypot(p.delivery[0]-p.x,p.delivery[1]-p.y)>.05)
  }
  assert.ok(idx>=0,'must find a loaded walking worker')
  enable(ws[1].t,'wind'); enable(ws[2].t,'fire')
  const pos=ws.map(w=>[w.t.people[idx].x,w.t.people[idx].y])
  const moved=[0,0,0]
  for(let n=0;n<4;n++){
    for(const w of ws)w.t.tick(DT)
    for(let j=0;j<3;j++){
      const p=ws[j].t.people[idx]
      assert.equal(p.partRole,'toStock','carrier must remain in transit during sample')
      moved[j]+=Math.hypot(p.x-pos[j][0],p.y-pos[j][1])
      pos[j]=[p.x,p.y]
    }
  }
  assert.ok(moved[1]>moved[0]*1.2,`wind must speed loaded transport: ${moved[1]} vs ${moved[0]}`)
  assert.ok(moved[2]<=moved[0]*1.05&&moved[1]>moved[2]*1.15,'fire must not speed walking')

  // 装载：火缩短时间，风不影响。
  ws=worlds(lightBp); idx=-1
  for(let n=0;n<120*30&&idx<0;n++){
    for(const w of ws)w.t.tick(DT)
    idx=findCommon(ws,(p,w)=>p.buildId===w.pr.id&&p.partRole==='loading'&&p.carry&&p.siteLeg==='fetch'&&p.siteElapsed<=DT*1.05)
  }
  assert.ok(idx>=0,'must find a loading worker')
  enable(ws[1].t,'wind'); enable(ws[2].t,'fire')
  const loadTicks=[0,0,0], done=[false,false,false]
  for(let n=0;n<240&&!done.every(Boolean);n++){
    for(const w of ws)w.t.tick(DT)
    for(let j=0;j<3;j++)if(!done[j]){
      loadTicks[j]++
      if(ws[j].t.people[idx].partRole!=='loading')done[j]=true
    }
  }
  assert.ok(done.every(Boolean),'loading must finish in all worlds')
  assert.ok(loadTicks[2]<loadTicks[0],`fire must speed loading: ${loadTicks[2]} vs ${loadTicks[0]}`)
  assert.equal(loadTicks[1],loadTicks[0],'wind must not change loading time')

  // 安装：火缩短时间，风不影响。
  ws=worlds(lightBp); idx=-1
  for(let n=0;n<120*30&&idx<0;n++){
    for(const w of ws)w.t.tick(DT)
    idx=findCommon(ws,(p,w)=>p.buildId===w.pr.id&&p.partRole==='placing'&&p.siteLeg==='install'&&p.siteElapsed<=DT*1.05)
  }
  assert.ok(idx>=0,'must find a placing worker')
  enable(ws[1].t,'wind'); enable(ws[2].t,'fire')
  const placeTicks=[0,0,0], placed=[false,false,false]
  for(let n=0;n<300&&!placed.every(Boolean);n++){
    for(const w of ws)w.t.tick(DT)
    for(let j=0;j<3;j++)if(!placed[j]){
      placeTicks[j]++
      if(ws[j].t.people[idx].partRole!=='placing')placed[j]=true
    }
  }
  assert.ok(placed.every(Boolean),'placement must finish in all worlds')
  assert.ok(placeTicks[2]<placeTicks[0],`fire must speed placement: ${placeTicks[2]} vs ${placeTicks[0]}`)
  assert.equal(placeTicks[1],placeTicks[0],'wind must not change placement time')
  console.log('PASS 2 wind speeds hauling only; fire speeds loading/placement only',moved[1].toFixed(3),loadTicks,placeTicks)
}

// 3. 兽王战掉落：实际击杀只结算一次灵核，并验证各类掉落映射。
{
  const t=new Tribe(SEED)
  t.tick(49)
  const boss=t.war.units.find(u=>u.kind==='boss')
  assert.ok(boss,'boss must appear after 49s')
  assert.equal(t.sanctum.bag.core,0)
  const kills0=t.war.bossKills, before=t.war.integrity
  let hits=0
  while(t.war.units.some(u=>u.id===boss.id&&!u.dead&&!u.retreat)&&hits<12){
    const r=resolveConflict(t,'smite')
    assert.equal(r.ok,true,r.msg)
    hits++
  }
  assert.ok(hits>=1&&hits<=4,`unexpected boss hit count ${hits}`)
  assert.equal(t.war.bossKills,kills0+1)
  assert.equal(conflictSnapshot(t).bossKills,kills0+1)
  assert.equal(t.sanctum.bag.core,1,'boss kill drops exactly one core')
  assert.equal(t.sanctum.flow.loot.core,1)
  near(t.war.integrity,Math.min(100,before+15),1e-6,'boss kill repairs integrity by 15')
  t.tick(2)
  assert.equal(t.sanctum.bag.core,1,'dead boss must not drop a second core')

  const beforeAward={herb:t.sanctum.bag.herb,bronze:t.sanctum.bag.bronze,core:t.sanctum.bag.core,
    lootHerb:t.sanctum.flow.loot.herb,lootBronze:t.sanctum.flow.loot.bronze,lootCore:t.sanctum.flow.loot.core}
  award(t,'wolf'); award(t,'raider'); award(t,'wonder')
  near(t.sanctum.bag.herb,beforeAward.herb+1)
  near(t.sanctum.bag.bronze,beforeAward.bronze+1)
  near(t.sanctum.bag.core,beforeAward.core+2)
  near(t.sanctum.flow.loot.herb,beforeAward.lootHerb+1)
  near(t.sanctum.flow.loot.bronze,beforeAward.lootBronze+1)
  near(t.sanctum.flow.loot.core,beforeAward.lootCore+2)
  console.log('PASS 3 boss combat loot core once; wolf/raider/wonder award mapping')
}

console.log('ALL SUPPLY FLOW TESTS PASSED')
