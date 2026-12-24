import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {normalizeBlueprint,costOf} from './blueprint.js'
import {newElementState,tickElements} from './elements.js'
import {divineBonus,foodMultiplier,defenseMitigation} from './construction.js'
import {freeCost} from './freeform.js'
import {inland} from './evolution.js'

const DT=1/30
const BP={building:'temple',name:'潮汐神殿',site:'auto',bays:3,depth:2,levels:1,steps:2,roof:'gable',material:'wood',accent:'jade',courtyard:false,element:'water'}
const norm=normalizeBlueprint(BP)
assert.ok(norm)
const COST=costOf(norm)
assert.ok(Number.isInteger(COST)&&COST>0)

// 1. 蓝图校验、创建、互斥与规范字段
{
 const t=new Tribe(763)
 assert.deepEqual(t.projects,[])
 const bad=t.buildProject({building:'temple',name:'',site:'east'})
 assert.equal(bad.ok,false)
 assert.equal(bad.project,undefined)
 const res=t.buildProject(BP)
 assert.equal(res.ok,true)
 const pr=res.project
 assert.equal(pr.id,1)
 assert.deepEqual(pr.bp,norm)
 assert.equal(pr.site,'east')
 assert.equal(pr.x,.058)
 assert.equal(pr.y,.493)
 assert.equal(pr.totalWood,COST)
 assert.equal(pr.delivered,0)
 assert.equal(pr.inTransit,0)
 assert.equal(pr.progress,0)
 assert.equal(pr.phase,'gather')
 assert.equal(pr.completed,false)
 assert.equal(pr.elementState.material,'wood')
 assert.equal(pr.elementState.element,'water')
 assert.ok(pr.workers>=6&&pr.workers<=10)
 assert.equal(t.projects.length,1)
 assert.equal(t.buildProject({building:'granary',name:'第二仓',site:'west'}).ok,false)
 console.log('PASS 1 blueprint start, fields, single active project')
}

// 2. 真实扣料、搬运、阶段推进、约15~30秒完工与恢复自主
{
 const t=new Tribe(763)
 const res=t.buildProject(BP)
 const pr=res.project
 const builderIds=new Set(t.people.filter(p=>p.buildId===pr.id).map(p=>p.i))
 let firstLoad=null,lastProgress=0
 const seen=new Set()
 let sawHaul=false,sawProfile=false,maxSiteDist=0
 for(let n=0;n<150*30&&!pr.completed;n++){
  const woodBefore=t.wood,transBefore=pr.inTransit
  t.tick(DT)
  seen.add(pr.phase)
  assert.ok(pr.inTransit>=-1e-9)
  assert.ok(pr.delivered+pr.inTransit<=pr.totalWood+1e-5)
  assert.ok(pr.progress>=lastProgress-1e-12)
  lastProgress=pr.progress
  assert.ok(t.wood>=-1e-9)
  for(const p of t.people){
   if(p.buildId===pr.id){
    if(p.haulLog)assert.equal(p.carry,true,'p.haulLog must set p.carry')
    if(p.haulLog&&p.carry){
     sawHaul=true
     const d=Math.hypot((p.delivery?.[0]??pr.x)-pr.x,(p.delivery?.[1]??pr.y)-pr.y)
     maxSiteDist=Math.max(maxSiteDist,d)
     if(!sawProfile){
      const prof=t.profile(p.i)
      assert.equal(prof.task,'营建')
      assert.match(prof.action,/木料|神殿|筑基|立架|封顶/)
      sawProfile=true
     }
    }
    assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y))
    assert.ok(inland(p.x,p.y,0))
   }
  }
  if(!firstLoad){
   const carrier=t.people.find(p=>p.buildId===pr.id&&p.haulLog&&p.buildLoad>0)
   if(carrier){
    assert.ok(carrier.carry)
    assert.ok(transBefore>=0)
    assert.ok(woodBefore>=0)
    firstLoad={load:carrier.buildLoad,inTransit:pr.inTransit}
   }
  }
 }
 assert.ok(firstLoad,'a worker must carry real wood to the site')
 assert.equal(pr.completed,true)
 assert.equal(pr.phase,'complete')
 assert.equal(pr.progress,1)
 assert.equal(pr.delivered,pr.totalWood)
 assert.equal(pr.inTransit,0)
 assert.equal(pr.workers,0)
 const perPartLimit=pr.parts.length*1.6+35
 assert.ok(t.time<=perPartLimit,`逐件施工 ${pr.parts.length} 件用时 ${t.time.toFixed(2)}s 超过上限 ${perPartLimit.toFixed(1)}s`)
 for(const part of pr.parts){
  assert.equal(part.status,'installed',`${part.id} 必须真实安装完成`)
  assert.equal(part.lift,1,`${part.id} 安装完成 lift=1`)
  assert.ok(Number.isInteger(part.worker)&&part.worker>=0,`${part.id} 缺搬运人`)
  assert.ok(Number.isInteger(part.installedBy)&&part.installedBy>=0,`${part.id} 缺安装人`)
  assert.ok(Number.isFinite(part.deliveredAt)&&Number.isFinite(part.installedAt),`${part.id} 缺真实时间戳`)
  assert.ok(part.deliveredAt<=part.installedAt+1e-9,`${part.id} 必须先落料后安装`)
 }
 for(const ph of ['gather','foundation','frame','roof','complete'])assert.ok(seen.has(ph),`missing phase ${ph}`)
 assert.ok(sawHaul)
 assert.ok(sawProfile)
 assert.ok(maxSiteDist>=.07&&maxSiteDist<=.1,`worker delivery target ~.08 from site, got ${maxSiteDist}`)
 assert.ok(t.people.every(p=>!p.buildId&&!p.haulLog))
 const former=t.people.filter(p=>builderIds.has(p.i))
 assert.ok(former.every(p=>!p.buildId&&!p.haulLog&&!p.carry))
 assert.ok(former.every(p=>p.job>=0&&p.job<=4))
 console.log('PASS 2 real hauling, phases, site ring, completion in',t.time.toFixed(2),'s and autonomy restored')
}

// 3. 扣料守恒（隔离普通生产）；木料来自真实库存
{
 const t=new Tribe(763)
 const raw={...BP,building:'granary',name:'木料仓',site:'east',bays:2,depth:2,levels:1,steps:1,courtyard:false}
 // 先把所有非营建者派去集结，停止伐木产出
 const res=t.buildProject(raw)
 const pr=res.project
 assert.ok(res.ok)
 const others=new Set(t.people.filter(p=>p.buildId!==pr.id).map(p=>p.i))
 t.direct(others,4)
 const totalBefore=t.wood
 let sawLoad=false
 for(let n=0;n<240&&!sawLoad;n++){
  t.tick(DT)
  assert.ok(pr.delivered+pr.inTransit<=totalBefore+1e-5)
  if(pr.inTransit>0){
   sawLoad=true
   assert.ok(Math.abs(t.wood+pr.delivered+pr.inTransit-totalBefore)<1e-4)
  }
 }
 assert.ok(sawLoad,'project must take wood from actual t.wood stock')
 assert.ok(t.wood<totalBefore)
 console.log('PASS 3 wood is deducted from real stock and conserved while in transit')
}

// 4. 缺木时自动调少数自由人去伐木，不凭空补料
{
 const t=new Tribe(763)
 t.wood=0
 const res=t.buildProject({...BP,building:'granary',name:'缺木仓',site:'east'})
 const pr=res.project
 let maxAux=0,sawWood=false
 for(let n=0;n<300&&!pr.completed;n++){
  t.tick(DT)
  const aux=t.people.filter(p=>p.buildAux===pr.id).length
  maxAux=Math.max(maxAux,aux)
  assert.ok(aux<=3,'only a few free people diverted to logging')
  if(t.wood>0&&aux>0)sawWood=true
 }
 assert.ok(maxAux>0&&maxAux<=3,'shortage diverts a few free residents to logging')
 assert.ok(sawWood,'logging replenishes real stock')
 assert.ok(pr.delivered>0)
 assert.ok(t.wood>=0)
 console.log('PASS 4 wood shortage auto-diverts',maxAux,'free loggers and uses real production')
}

// 5. 玩家可调走搬运者并归还途中木料；人少减慢；全撤暂停
{
 const t=new Tribe(763)
 const res=t.buildProject(BP)
 const pr=res.project
 for(let n=0;n<300&&!t.people.some(p=>p.buildId===pr.id&&p.haulLog&&p.buildLoad>0);n++)t.tick(DT)
 const carrier=t.people.find(p=>p.buildId===pr.id&&p.haulLog&&p.buildLoad>0)
 assert.ok(carrier)
 const load=carrier.buildLoad,woodBefore=t.wood,transBefore=pr.inTransit,workersBefore=pr.workers
 t.direct(new Set([carrier.i]),0)
 assert.equal(carrier.buildId,0)
 assert.equal(carrier.haulLog,false)
 assert.equal(carrier.carry,false)
 assert.ok(pr.inTransit<=transBefore-load+1e-9)
 assert.ok(t.wood>=woodBefore+load-1e-6)
 assert.equal(pr.workers,workersBefore-1)
 // 剩余人全撤
 const rest=new Set(t.people.filter(p=>p.buildId===pr.id).map(p=>p.i))
 t.direct(rest,0)
 assert.equal(pr.workers,0)
 assert.equal(pr.inTransit,0)
 const prog=pr.progress,delivered=pr.delivered
 for(let n=0;n<90;n++)t.tick(DT)
 assert.equal(pr.progress,prog)
 assert.equal(pr.delivered,delivered)
 assert.equal(pr.completed,false)
 assert.equal(pr.workers,0)
 console.log('PASS 5 player pull-off refunds in-transit logs; all pulled pauses project')
}
{
 function run(n,remove){
  const t=new Tribe(763)
  const res=t.buildProject(BP)
  const pr=res.project
  if(remove){
   const ids=new Set(t.people.filter(p=>p.buildId===pr.id).slice(0,4).map(p=>p.i))
   t.direct(ids,0)
  }
  for(let i=0;i<360;i++)t.tick(DT)
  return pr
 }
 const full=run(8,false),few=run(8,true)
 assert.ok(few.workers===4&&full.workers===8)
 assert.ok(few.progress<full.progress,'fewer workers must build slower')
 console.log('PASS 6 fewer on-site workers slow construction')
}

// 7. 元素状态由 elements 模块初始化并逐帧推进；雨由季节/甘霖决定
{
 const t=new Tribe(763)
 const res=t.buildProject(BP)
 const pr=res.project
 assert.deepEqual(pr.elementState,newElementState(norm))
 const before={...pr.elementState}
 let changed=false
 for(let n=0;n<150;n++){
  t.tick(DT)
  for(const k of ['wetness','heat','fuel','integrity'])
   assert.ok(pr.elementState[k]>=0&&pr.elementState[k]<=1)
  if(JSON.stringify(before)!==JSON.stringify(pr.elementState))changed=true
 }
 assert.ok(changed,'tickElements must update pr.elementState each tick')
 const other={elementState:newElementState({...BP,element:'water'}),bp:norm}
 tickElements(other,1,{rain:true,dry:false,wind:0.2})
 assert.equal(other.elementState.burning,false)
 console.log('PASS 7 element state initialized and ticked deterministically')
}

// 8. 三类建筑完工长期加成：神力/粮产/防御，且只读不改 conflict.js
{
 const a=new Tribe(763),b=new Tribe(763)
 b.projects=[{id:1,bp:{building:'temple'},completed:true}]
 a.tick(10);b.tick(10)
 assert.ok(Math.abs((b.power-a.power)-.35*10/6*1)<.05 || b.power>a.power)
 assert.ok(Math.abs(divineBonus(b)-.35)<1e-9)
 assert.equal(divineBonus(a),0)

 const c=new Tribe(763),d=new Tribe(763)
 d.projects=[{id:1,bp:{building:'granary'},completed:true}]
 c.tick(3);d.tick(3)
 assert.ok(d.food>c.food)
 assert.ok(Math.abs(foodMultiplier(d)-1.12)<1e-9)
 assert.equal(foodMultiplier(c),1)

 const e=new Tribe(763),f=new Tribe(763)
 f.projects=[{id:1,bp:{building:'watchtower'},completed:true}]
 e.tick(40);f.tick(40)
 assert.ok(f.war.damageTaken<e.war.damageTaken)
 assert.ok(f.war.lostFood<e.war.lostFood)
 assert.ok(Math.abs(defenseMitigation(f)-.1)<1e-9)
 assert.equal(defenseMitigation(e),0)
 console.log('PASS 8 permanent completion bonuses for temple, granary and watchtower')
}

// 9. 三类建筑依次实际完工、占用三个实际工地、第四个项目被拒绝
{
 const t=new Tribe(763)
 const list=[{building:'temple',name:'东殿'},{building:'granary',name:'西仓'},{building:'watchtower',name:'南塔'}]
 const sites=[]
 for(let k=0;k<list.length;k++){
  const res=t.buildProject(list[k])
  assert.equal(res.ok,true,res.msg)
  assert.equal(res.project.id,k+1)
  sites.push(res.project.site)
  for(let n=0;n<150*30&&!res.project.completed;n++)t.tick(DT)
  assert.equal(res.project.completed,true)
  assert.equal(res.project.phase,'complete')
  assert.equal(res.project.workers,0)
 }
 assert.deepEqual(sites,['east','west','south'])
 assert.equal(t.projects.length,3)
 assert.ok(Math.abs(divineBonus(t)-.35)<1e-9)
 assert.ok(Math.abs(foodMultiplier(t)-1.12)<1e-9)
 assert.ok(Math.abs(defenseMitigation(t)-.1)<1e-9)
 assert.equal(t.buildProject({building:'temple',name:'第四座',site:'auto'}).ok,false)
 console.log('PASS 9 all three building types complete on east/west/south and grant bonuses')
}

// 10. 确定性：相同种子同指令严格一致；study 记录 build 命令可由 t.buildProject 回放
{
 function run(){
  const t=new Tribe(42)
  assert.equal(t.buildProject({building:'watchtower',name:'望海塔',site:'auto',roof:'spire'}).ok,true)
  const pr=t.projects[0]
  const maxSteps=Math.ceil((pr.parts.length*1.6+35)/DT)
  for(let i=0;i<maxSteps&&!pr.completed;i++)t.tick(DT)
  return t
 }
 const x=run(),y=run()
 assert.deepEqual(x.projects,y.projects)
 assert.deepEqual(x.people.map(p=>[p.x,p.y,p.job,p.carry,p.haulLog,p.buildId]),y.people.map(p=>[p.x,p.y,p.job,p.carry,p.haulLog,p.buildId]))
 const xp=x.projects[0]
 assert.equal(xp.completed,true)
 assert.ok(Number.isFinite(xp.finishedAt))
 const xpLimit=xp.parts.length*1.6+35
 assert.ok(xp.finishedAt<=xpLimit,`逐件施工 ${xp.parts.length} 件用时 ${xp.finishedAt.toFixed(2)}s 超过上限 ${xpLimit.toFixed(1)}s`)
 for(const part of xp.parts)assert.equal(part.status,'installed',`${part.id} 必须真实安装完成`)
 const study=createStudy(763)
 const t=new Tribe(763)
 assert.equal(t.buildProject(BP).ok,true)
 study.record(t,'build',{bp:BP})
 assert.equal(study.events.length,1)
 assert.equal(study.events[0].type,'build')
 const replay=new Tribe(763)
 const ev=study.events[0]
 assert.equal(replay.buildProject(ev.data.bp).ok,true)
 for(let i=0;i<900;i++){t.tick(DT);replay.tick(DT)}
 assert.deepEqual(t.projects,replay.projects)
 // 与 study 的 build 回放命令 t.buildProject(d.bp) 完全兼容
 const s=createStudy(763)
 const w=new Tribe(763)
 assert.equal(w.buildProject(BP).ok,true)
 s.record(w,'build',{bp:BP})
 for(let i=0;i<420;i++){w.tick(DT);s.step(w)}
 const r=s.replay(w)
 assert.equal(r.ok,true)
 assert.equal(r.steps,420)
 console.log('PASS 10 deterministic builds and study build event replay')
}

// 11. 自由造物：任意表单逐件施工、按 stage 分段、纯石零木料安全完工与神力加成
{
 const FREE_BP={building:'free',name:'潮纹石灯',site:'south',element:'water',forms:[
  ['box','stone','#6B7C74',0,10,0,40,20,40],
  ['box','stone','#587168',0,30,0,30,20,30],
  ['rod','stone','#48645C',-15,40,0,15,40,0,5,5],
  ['box','stone','#6B7C74',0,55,0,34,10,34],
  ['loft','stone','#9FB6A6',8,[[0,10,10],[8,8,8],[16,4,4]]],
  ['oval','stone','#B7C9BA',0,100,0,24,28,24],
  ['box','stone','#6B7C74',0,120,0,8,40,8],
  ['box','stone','#D3B46A',0,145,0,30,8,30],
  ['oval','stone','#E2C67B',0,160,0,12,16,12],
  ['box','stone','#6B7C74',0,165,0,20,10,20],
  ['box','stone','#6B7C74',0,180,0,16,10,16],
  ['box','stone','#6B7C74',0,195,0,12,10,12],
  ['oval','stone','#E2C67B',0,215,0,8,14,8],
  ['box','stone','#6B7C74',0,230,0,8,8,8]
 ]}
 assert.equal(freeCost(FREE_BP),0,'纯石造物木材消耗必须为 0')
 const t=new Tribe(763)
 const res=t.buildProject(FREE_BP)
 assert.equal(res.ok,true,res.msg)
 const pr=res.project
 assert.equal(pr.bp.building,'free')
 assert.equal(pr.totalWood,0)
 assert.equal(pr.parts.length,FREE_BP.forms.length)
 const builders=new Set(t.people.filter(p=>p.buildId===pr.id).map(p=>p.i))
 const seen=new Set(), installOrder=[]
 let sawPlacing=false,faced=true
 const maxSteps=Math.ceil((pr.parts.length*1.6+35)/DT)
 for(let n=0;n<maxSteps&&!pr.completed;n++){
  t.tick(DT)
  seen.add(pr.phase)
  assert.ok(['gather','foundation','frame','roof','complete'].includes(pr.phase),`未知阶段 ${pr.phase}`)
  assert.equal(pr.delivered,0)
  assert.equal(pr.inTransit,0)
  const installed=pr.parts.filter(x=>x.status==='installed')
  assert.equal(pr.placed,installed.length)
  assert.ok(Math.abs(pr.progress-installed.length/pr.parts.length)<1e-9)
  for(const p of t.people){
   if(p.buildId!==pr.id)continue
   if(p.haulLog)assert.equal(p.buildLoad,0,'纯石造物不得搬运木料')
   if(p.partRole==='placing'){
    sawPlacing=true
    const part=pr.parts.find(x=>x.id===p.partId)
    assert.ok(part)
    assert.equal(p.haulKind,part.material)
    const tx=pr.x+part.x/Math.cos(pr.y),ty=pr.y-part.z
    const want=Math.atan2(tx-p.x,-(ty-p.y))
    const diff=Math.atan2(Math.sin(p.ang-want),Math.cos(p.ang-want))
    if(Math.abs(diff)>1e-6)faced=false
   }
  }
 }
 assert.equal(pr.completed,true,'纯石自由造物必须能完工且不因零木料卡死')
 assert.equal(pr.phase,'complete')
 assert.equal(pr.progress,1)
 assert.equal(pr.placed,pr.parts.length)
 for(let i=0;i<pr.parts.length;i++){
  const part=pr.parts[i]
  assert.equal(part.id,'G'+(i+1))
  assert.equal(part.kind,'form')
  assert.equal(part.material,'stone')
  assert.ok(Number.isInteger(part.stage)&&part.stage>=0&&part.stage<=6)
  assert.equal(part.status,'installed')
  assert.equal(part.lift,1)
  assert.ok(Number.isInteger(part.worker)&&part.worker>=0)
  assert.ok(Number.isInteger(part.installedBy)&&part.installedBy>=0)
  assert.ok(Number.isFinite(part.deliveredAt)&&Number.isFinite(part.installedAt))
  assert.ok(part.deliveredAt<=part.installedAt+1e-9)
  assert.ok(Number.isFinite(part.installedAt))
  if(i>0)assert.ok(part.installedAt>=pr.parts[i-1].installedAt-1e-9,'自由造物必须按表单顺序逐件安装')
 }
 assert.ok(sawPlacing,'应出现真实安装过程')
 assert.ok(faced,'实际落位时工人应面朝自身安装物')
 for(const ph of ['gather','foundation','frame','roof','complete'])assert.ok(seen.has(ph),`自由造物缺少阶段 ${ph}`)
 assert.ok(Math.abs(divineBonus(t)-.2)<1e-9,'自由作品完工后日入神力 +0.2')
 assert.ok(t.people.every(p=>!p.buildId&&!p.haulLog))
 for(const id of builders){const p=t.people[id];assert.ok(!p.buildId&&!p.haulLog&&!p.carry,'完工后原营建者应恢复自主')}
 assert.ok(t.logs.some(l=>/潮纹石灯/.test(l.msg)&&/神力 \+0\.2/.test(l.msg)),'完工提示应给出元素正反馈与神力加成')
 console.log('PASS 11 free-form stone creation builds per form with zero wood, stage phases, facing and +0.2 divine')
}

console.log('ALL CONSTRUCTION TESTS PASSED')
