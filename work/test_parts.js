import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {normalizeBlueprint} from './blueprint.js'
import {partsFor} from './joinery.js'
import {inland,isOpenSpot} from './navigation.js'

const DT=1/30
// 深度图：听潮水神殿（12 主柱、17 梁、两层、四坡顶、出檐 12‰）。
const DEEP={
 building:'temple',name:'听潮水神殿',site:'south',bays:3,depth:2,levels:2,steps:3,
 roof:'hip',material:'stone',accent:'jade',courtyard:true,element:'water',
 drawing:{
  posts:[[12,12],[34,12],[66,12],[88,12],[12,50],[34,50],[66,50],[88,50],[12,88],[34,88],[66,88],[88,88]],
  beams:[[1,2],[0,1],[2,3],[0,4],[3,7],[1,5],[2,6],[5,6],[4,5],[6,7],[4,8],[7,11],[5,9],[6,10],[9,10],[8,9],[10,11]],
  timber:'oak',tile:'celadon',pitch:35,rise:42,overhang:12
 }
}
const RANK={waiting:0,carrying:1,stocked:2,placing:3,installed:4}
function gateOf(p){
 const floor=p.floor>=2?2:1
 if(p.kind==='foundation')return 0
 if(p.kind==='post')return floor===2?3:1
 if(p.kind==='beam')return floor===2?4:2
 if(p.kind==='roof')return 5
 if(p.kind==='finish')return 6
 return p.stage
}

const norm=normalizeBlueprint(DEEP)
assert.ok(norm,'深度蓝图必须合法')
assert.ok(norm.drawing,'规范化蓝图必须保留 drawing')
assert.equal(partsFor(norm).length,75,'深度图应生成 75 件构件')

const t=new Tribe(42)
const res=t.buildProject(DEEP)
assert.equal(res.ok,true,res.msg)
const pr=res.project
assert.equal(pr.parts.length,75)
assert.equal(pr.placed,0)
assert.equal(pr.progress,0)
assert.equal(pr.totalWood,16)
assert.ok(pr.workers>=8&&pr.workers<=10)

const lastStatus=new Map()
const seenStatus=new Set(['waiting'])
const haulers=new Set()
const installers=new Set()
const stockPressures=new Set()
let lastProgress=0,lastPlaced=0,maxLiftSeen=0,sawPlacing=false,sawStocked=false,sawCarrying=false
let minWorldDist=Infinity,maxWorldDist=0

for(const part of pr.parts){
 assert.equal(part.status,'waiting')
 assert.ok(Array.isArray(part.stock)&&part.stock.length===3&&part.stock.every(Number.isFinite),'每件都有局部堆料点')
 assert.equal(part.lift,0)
 lastStatus.set(part.id,'waiting')
}

const start=Date.now()
for(let n=0;n<100*30&&!pr.completed;n++){
 t.tick(DT)
 // 每帧核对：被 NPC 搬运/安装的每件都能对应到真实工人和真实料垛。
 for(const p of t.people){
  if(p.buildId!==pr.id)continue
  if(p.partRole){
   const part=pr.parts.find(x=>x.id===p.partId)
   assert.ok(part,`p.partId ${p.partId} 必须指向工程构件`)
   assert.equal(p.haulKind,part.material,'p.haulKind 必须等于构件 material')
   if(p.partRole==='toSource'||p.partRole==='toStock'){
    assert.equal(part.worker,p.i,'搬运构件的 worker 必须是实际搬运人')
    if(p.partRole==='toStock'){
     assert.equal(p.haulLog,true,'运送途中 haulLog=true')
     assert.equal(p.carry,true,'运送途中 carry=true')
     const sw=[pr.x+part.stock[0]/Math.cos(pr.y),pr.y-part.stock[2]]
     assert.ok(Math.abs(p.delivery[0]-sw[0])<1e-9&&Math.abs(p.delivery[1]-sw[1])<1e-9,'落料点必须由 stock 局部坐标换算')
    }
   }else if(p.partRole==='placeToStock'||p.partRole==='placing'){
    assert.equal(part.installer,p.i,'安装者必须是实际 NPC')
   }
  }
 }

 // 状态只能按 waiting→carrying→stocked→placing→installed 前进（无倒序）。
 let installed=0
 for(const part of pr.parts){
  const prev=lastStatus.get(part.id)
  assert.ok(RANK[part.status]>=RANK[prev],`${part.id} 状态倒退 ${prev}->${part.status}`)
  if(part.status!==prev){
   if(part.status==='installed'){
    assert.ok(part.installedBy!==null&&Number.isInteger(part.installedBy),'安装完成必须有 installedBy')
    assert.ok(part.installedAt!==null&&Number.isFinite(part.installedAt),'安装完成必须有 installedAt')
    assert.ok(part.deliveredAt!==null&&Number.isFinite(part.deliveredAt),'安装前必须已落料 deliveredAt')
    assert.ok(part.deliveredAt<=part.installedAt+1e-9,'必须先交付后安装')
    assert.equal(part.lift,1,'安装完成 lift=1')
    installers.add(part.installedBy)
   }
   if(part.status==='placing'){
    assert.ok(Number.isInteger(part.installer),'placing 必须绑定安装者')
    assert.ok(part.lift>=0&&part.lift<=1,'placing 时 lift 必须在 0..1')
    assert.ok(Number.isFinite(part.placingStartedAt),'placing 必须记录开始时间')
   }
   if(part.status==='stocked'){
    assert.ok(part.worker!==null&&Number.isInteger(part.worker),'落料必须记录实际搬运人 worker')
    assert.ok(part.deliveredAt!==null&&Number.isFinite(part.deliveredAt),'落料必须记录 deliveredAt')
    haulers.add(part.worker)
   }
   seenStatus.add(part.status)
   lastStatus.set(part.id,part.status)
  }
  if(part.status==='installed')installed++
  if(part.status==='placing'){
   sawPlacing=true
   maxLiftSeen=Math.max(maxLiftSeen,part.lift)
   assert.ok(part.lift>=0&&part.lift<=1)
  }
  if(part.status==='stocked')sawStocked=true
  if(part.status==='carrying')sawCarrying=true
 }
 assert.equal(pr.placed,installed,'pr.placed 必须等于已安装件数')
 assert.ok(Math.abs(pr.progress-installed/75)<1e-9,'progress 必须来自真实安装件数')
 assert.ok(pr.progress>=lastProgress-1e-12,'progress 单调不回退')
 lastProgress=pr.progress
 assert.ok(pr.inTransit>=-1e-9&&pr.delivered+pr.inTransit<=pr.totalWood+1e-5,'木料守恒')
 assert.ok(t.wood>=-1e-9)
 if(pr.placed>lastPlaced){
  // 安装顺序：基础→1层柱→1层梁→2层柱→2层梁→屋面→装饰；不得悬空或倒序。
  const done=pr.parts.filter(x=>x.status==='installed')
  for(let i=1;i<done.length;i++){
   assert.ok(done[i].installedAt>=done[i-1].installedAt-1e-9,`安装时间顺序 ${done[i-1].id} -> ${done[i].id}`)
   assert.ok(gateOf(done[i])>=gateOf(done[i-1]),`构件类型顺序 ${done[i-1].id} -> ${done[i].id}`)
  }
  lastPlaced=pr.placed
 }
}

assert.equal(pr.completed,true,'75 件工程应完工')
assert.equal(pr.phase,'complete')
assert.equal(pr.progress,1)
assert.equal(pr.placed,75)
assert.equal(pr.delivered,pr.totalWood)
assert.equal(pr.inTransit,0)
assert.equal(pr.workers,0)
assert.ok(t.time>=35&&t.time<=80,`常速 8 人 75 件工期 ${t.time.toFixed(2)}s 应在 35~80 秒`)
assert.ok(sawCarrying&&sawStocked&&sawPlacing,'应真实出现搬运、落料、安装阶段')
assert.ok(maxLiftSeen>0&&maxLiftSeen<=1,'安装动画 lift 应有缓动过程')
for(const id of pr.roster){const p=t.people[id];assert.ok(!p.buildId&&!p.haulLog&&!p.carry,'完工后工人应恢复自主')}
for(const s of ['waiting','carrying','stocked','placing','installed'])assert.ok(seenStatus.has(s),`缺少状态 ${s}`)

// 逐件验收：每件都有真实交付人、落料点、安装人、时间戳与合理顺序。
assert.equal(pr.parts.length,75)
const lastById=new Map()
let prevTime=-Infinity
for(let i=0;i<pr.parts.length;i++){
 const part=pr.parts[i]
 assert.equal(part.status,'installed')
 assert.equal(part.lift,1)
 assert.ok(Number.isInteger(part.worker)&&part.worker>=0,`${part.id} 交付人缺失`)
 assert.ok(Number.isInteger(part.installedBy)&&part.installedBy>=0,`${part.id} 安装人缺失`)
 assert.ok(Number.isInteger(part.worker)&&part.worker<t.count)
 assert.ok(Number.isInteger(part.installedBy)&&part.installedBy<t.count)
 assert.ok(Number.isFinite(part.deliveredAt)&&Number.isFinite(part.installedAt))
 assert.ok(part.deliveredAt<=part.installedAt+1e-9&&part.installedAt<=pr.finishedAt+1e-9)
 assert.ok(part.installedAt>=prevTime-1e-9,`${part.id} 安装时间应随施工顺序不倒退`)
 prevTime=part.installedAt
 assert.ok(Array.isArray(part.stock)&&part.stock.length===3&&part.stock.every(Number.isFinite))
 const sx=part.stock[0],sz=part.stock[2]
 const wx=pr.x+sx/Math.cos(pr.y),wy=pr.y-sz
 assert.ok(inland(wx,wy,.019),`${part.id} 料垛应在岸内`)
 assert.ok(isOpenSpot(wx,wy,.019,.001),`${part.id} 料垛应可达且不压障碍`)
 const wd=Math.hypot(wx-pr.x,wy-pr.y)
 assert.ok(wd>=.06&&wd<=.1,`${part.id} 料垛应在工地外圈`)
 minWorldDist=Math.min(minWorldDist,wd)
 maxWorldDist=Math.max(maxWorldDist,wd)
 const prev=lastById.get(i-1)
 if(prev){
  assert.ok(gateOf(part)>=gateOf(prev),`${prev.id} 必须先于 ${part.id}`)
 }
 lastById.set(i,part)
}
assert.ok(haulers.size>=2,'应由多名搬运工分件搬运')
assert.ok(installers.size>=2,'应由多名安装工分件安装')
assert.equal(pr.parts[0].kind,'foundation')
assert.equal(pr.parts[1].kind,'foundation')
assert.equal(pr.parts[12].kind,'post')
assert.equal(pr.parts[12].floor,1)
assert.equal(pr.parts[24].kind,'beam')
assert.equal(pr.parts[24].floor,1)
assert.equal(pr.parts[41].kind,'post')
assert.equal(pr.parts[41].floor,2)
assert.equal(pr.parts[53].kind,'beam')
assert.equal(pr.parts[53].floor,2)
assert.equal(pr.parts[70].kind,'roof')
assert.equal(pr.parts[74].kind,'finish')
// 二层柱底必须从一层梁顶起（不得悬空）。
for(const p of pr.parts){
 if(p.kind==='post'&&p.floor===2){
  const beamTop=Math.max(...pr.parts.filter(b=>b.kind==='beam'&&b.floor===1).map(b=>b.y))
  assert.ok(p.from[1]>=beamTop-1e-9,'二层柱底不得低于一层梁顶')
 }
}

console.log('PASS parts: 75 pieces all delivered & installed by real NPCs;',
 `time=${t.time.toFixed(2)}s haulers=${haulers.size} installers=${installers.size}`,
 `stockRing=${minWorldDist.toFixed(3)}~${maxWorldDist.toFixed(3)} wall=${Date.now()-start}ms`)
console.log('ALL PART TESTS PASSED')
