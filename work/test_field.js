import assert from 'node:assert/strict'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {fieldOptions,tryOuting,normalizeOuting,fieldSummary} from './field.js'
import {SAVE_KEY,saveWorld,inspectSave,parseSave,replaySaveSync,loadWorld} from './savegame.js'

const DT=1/30
const SITES=['berries','wood','herbs']
const NODES=[
 {id:'berries',name:'野莓坡',x:-.285,y:.324,max:8},
 {id:'wood',name:'倒木滩',x:-.03,y:.399,max:9},
 {id:'herbs',name:'石泉',x:-.026,y:.579,max:6}
]
const SITE_JOB={berries:0,wood:1,herbs:0}
const clone=o=>JSON.parse(JSON.stringify(o))
const tick=(t,n=1)=>{for(let i=0;i<n;i++)t.tick(DT)}
const reach=(t,pred,max=12000)=>{let n=0;while(!pred(t)&&n++<max)t.tick(DT);assert.ok(pred(t),'条件未在步数预算内到达');return n}
const reachStudy=(t,study,pred,max=12000)=>{let n=0;while(!pred(t)&&n++<max){t.tick(DT);study.step(t)}assert.ok(pred(t),'实验条件未在步数预算内到达');return n}
const optionsFor=t=>{reach(t,t=>fieldOptions(t).length>0);return fieldOptions(t)}
const optionOf=(t,site)=>{const opts=fieldOptions(t),o=opts.find(x=>x.site===site);assert.ok(o,'应有 '+site+' 候选');return o}
const nodeOf=(t,id)=>t.field.nodes.find(n=>n.id===id)
function makeStorage(){
 const map=new Map()
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(String(k),String(v))},removeItem:k=>{map.delete(k)}}
}
const SECRET_KEY=/^(?:settings?|key|password|passphrase|secret|token|credential|headers?|authorization|bearer|cookie|endpoint|url|config|private|signature|api.?base|auth)$/i
function assertClean(value,path='value'){
 if(value===null||value===undefined)return
 if(Array.isArray(value)){value.forEach((v,i)=>assertClean(v,path+'['+i+']'));return}
 if(typeof value==='object'){
  for(const k of Object.keys(value)){
   assert.equal(SECRET_KEY.test(k),false,path+' 含敏感字段 '+k)
   assertClean(value[k],path+'.'+k)
  }
 }
}
function assertFieldShape(f){
 assert.ok(f&&typeof f==='object')
 assert.ok(Number.isInteger(f.water)&&f.water>=0&&f.water<=100,'water 应为 0..100 整数')
 assert.ok(Array.isArray(f.nodes)&&f.nodes.length===3,'nodes 应有序三项')
 for(let i=0;i<3;i++){
  const n=f.nodes[i],e=NODES[i]
  assert.equal(n.id,e.id)
  assert.equal(n.name,e.name)
  assert.equal(n.x,e.x)
  assert.equal(n.y,e.y)
  assert.equal(n.max,e.max)
  assert.ok(Number.isInteger(n.stock)&&n.stock>=0&&n.stock<=n.max,'stock 应在 0..max')
 }
 assert.ok(f.task===null||typeof f.task==='object')
 if(f.task){
  const q=f.task
  assert.ok(Number.isInteger(q.actor)&&q.actor>=0&&q.actor<480)
  assert.ok(SITES.includes(q.site))
  assert.ok(q.source==='local'||q.source==='model')
  assert.ok(['walk','gather','return'].includes(q.phase))
  assert.ok(Number.isFinite(q.started)&&q.started>=0)
  assert.ok(Number.isInteger(q.amount)&&q.amount>=0)
  assert.ok(Number.isFinite(q.work)&&q.work>=0)
 }
 assert.ok(Number.isFinite(f.next))
 assert.ok(Array.isArray(f.history))
}
function assertOptionShape(t,o){
 assert.ok(SITES.includes(o.site),'site 合法')
 assert.ok(Number.isInteger(o.actor)&&o.actor>=0&&o.actor<t.people.length,'actor 合法')
 const n=nodeOf(t,o.site)
 assert.ok(Number.isInteger(o.stock)&&o.stock===n.stock,'stock 与节点一致')
 assert.ok(Number.isInteger(o.skill)&&o.skill>=0&&o.skill<=100,'skill 为 0..100 整数')
 assert.equal(typeof o.trait,'string');assert.ok(o.trait.length>0,'trait 非空')
 assert.equal(typeof o.need,'string');assert.ok(o.need.length>0,'need 非空')
}

// 0. 初始形态、经典模式不介入、摘要脱敏
{
 const t=new Tribe(763,'origins')
 assert.ok(t.society,'新版应有 society')
 assertFieldShape(t.field)
 assert.equal(t.field.task,null)
 assert.equal(t.field.history.length,0)
 assert.equal(t.field.next,4,'新局下次可出发时间应为 4 秒')
 const sum=fieldSummary(t)
 assert.equal(sum.water,t.field.water)
 assert.equal(sum.task,null)
 assert.equal(sum.history,undefined,'摘要不应含历史或内部字段')
 assert.equal(sum.people,undefined)
 assert.equal(sum.society,undefined)
 assert.equal(sum.war,undefined)
 assertClean(sum,'fieldSummary')
 assert.deepEqual(JSON.parse(JSON.stringify(sum)),sum)

 const old=new Tribe(763,'classic')
 assert.equal(old.society,undefined)
 assert.equal(old.field,undefined,'经典旧版不应创建 t.field')
 assert.deepEqual(fieldOptions(old),[])
 assert.equal(tryOuting(old,{site:'berries',actor:0,source:'local'}),false)
 assert.equal(fieldSummary(old),null)
 tick(old,30)
 assert.equal(old.field,undefined,'经典旧版运行后也不介入')
 console.log('PASS 初始林野形状 摘要脱敏 经典版不介入')
}

// 1. 命令白名单 normalizeOuting
{
 for(const site of SITES){
  assert.deepEqual(normalizeOuting({site,actor:0,source:'local'}),{site,actor:0,source:'local'})
  assert.deepEqual(normalizeOuting({site,actor:7,source:'model'}),{site,actor:7,source:'model'})
 }
 assert.deepEqual(normalizeOuting({site:'wait',actor:-1,source:'model'}),{site:'wait',actor:-1,source:'model'})
 const bads=[
  null,undefined,[], 'x',{},
  {site:'berries',actor:0},
  {site:'berries',actor:0,source:'local',extra:1},
  {site:'bogus',actor:0,source:'local'},
  {site:'berries',actor:-1,source:'local'},
  {site:'berries',actor:1.5,source:'model'},
  {site:'berries',actor:'0',source:'model'},
  {site:'berries',actor:480,source:'model'},
  {site:'berries',actor:0,source:'ai'},
  {site:'wait',actor:0,source:'model'},
  {site:'wait',actor:-1,source:'local'},
  {site:'wait',actor:1,source:'model'}
 ]
 for(const b of bads)assert.equal(normalizeOuting(b),null,'非法命令应返回 null')
 console.log('PASS normalizeOuting 白名单与非法输入')
}

// 2. 首次 4 秒门槛 只更新生态 不自动出发 确定性
{
 const t=new Tribe(763,'origins')
 while(t.time<3.9)tick(t)
 assert.ok(t.time<4)
 assert.deepEqual(fieldOptions(t),[],'4 秒前不应有候选')
 reach(t,()=>t.time>=4-1e-9)
 const opts=fieldOptions(t)
 assert.ok(opts.length>0,'首次 4 秒后应有候选')
 for(const o of opts)assertOptionShape(t,o)
 const again=new Tribe(763,'origins')
 reach(again,()=>again.time>=t.time-1e-9)
 assert.deepEqual(fieldOptions(again),opts,'同种子同刻候选应确定')
 const water0=t.field.water,stock0=t.field.nodes.map(n=>n.stock)
 const kept=reach(t,()=>t.time>=6.1)
 assert.ok(kept>0)
 assert.equal(t.field.task,null,'t.tick 不应自动发起外出')
 assert.ok(water0!==t.field.water||stock0.some((s,i)=>s!==t.field.nodes[i].stock),'跨日后水位或库存应更新')
 assertFieldShape(t.field)
 for(const p of t.people)assert.ok(!p.outing,'未主动调用 tryOuting 时无人外出')
 console.log('PASS 4 秒门槛 生态更新 不自动出发 确定性')
}

// 3. 非法命令与不在选项内命令不生效 模型可等待 本地不可等待
{
 const t=new Tribe(763,'origins')
 const opts=optionsFor(t)
 const opt=opts[0]
 const before=clone(t.field)
 for(const bad of [
  null,
  {site:'bogus',actor:opt.actor,source:'local'},
  {site:opt.site,actor:-1,source:'local'},
  {site:opt.site,actor:999,source:'model'},
  {site:'wait',actor:-1,source:'local'},
  {site:opt.site,actor:opt.actor,source:'other'},
  {site:opt.site,actor:opt.actor,source:'local',extra:true}
 ])assert.equal(tryOuting(t,bad),false,'非法命令不应启动外出')
 const job=SITE_JOB[opt.site]
 const other=t.people.find(p=>p.i!==opt.actor&&p.job===job&&p.until<=t.time&&!p.outing&&
  !p.defending&&!p.buildId&&!p.buildAux&&!p.carry&&p.clan===t.society.player&&
  !opts.some(o=>o.actor===p.i))
 assert.ok(other,'应存在未入选但条件相近的族人用于白名单验证')
 assert.equal(tryOuting(t,{site:opt.site,actor:other.i,source:'local'}),false,'必须限定在 fieldOptions 选项内')
 assert.equal(tryOuting(t,{site:opt.site,actor:other.i,source:'model'}),false,'模型同样必须限定在选项内')
 assert.equal(t.field.task,null)
 assert.deepEqual(t.field,before,'失败命令不应改动林野状态')

 const w=new Tribe(763,'origins')
 optionsFor(w)
 const wStart=w.time
 assert.equal(tryOuting(w,{site:'wait',actor:-1,source:'model'}),true,'模型可选等待')
 assert.equal(w.field.task,null,'等待不产生外出任务')
 assert.ok(w.field.next>=wStart+30-1e-9,'等待也进入 30 秒间隔')
 assert.equal(w.field.history.length,1)
 assert.deepEqual(fieldOptions(w),[])
 assert.equal(tryOuting(w,{site:'berries',actor:0,source:'local'}),false,'冷却期内不可出发')
 console.log('PASS 非法与重复拒绝 选项内限制 模型等待')
}

// 4. 不抢工地 玩家 战斗 大战时返回空候选
{
 const t=new Tribe(763,'origins')
 const opt=optionsFor(t)[0]
 const p=t.people[opt.actor]
 const cmd={site:opt.site,actor:opt.actor,source:'local'}

 p.buildId=999
 try{
  assert.ok(fieldOptions(t).every(o=>o.actor!==p.i),'工地占用者不应成为候选')
  assert.equal(tryOuting(t,cmd),false,'工地占用者不应外出')
 }finally{p.buildId=0}
 assert.ok(fieldOptions(t).some(o=>o.actor===p.i),'恢复后应重新可候选')

 p.buildAux=999
 try{
  assert.ok(fieldOptions(t).every(o=>o.actor!==p.i),'辅助施工者不应成为候选')
  assert.equal(tryOuting(t,cmd),false)
 }finally{p.buildAux=0}

 p.defending=true
 try{
  assert.ok(fieldOptions(t).every(o=>o.actor!==p.i),'战斗中的族人不应成为候选')
  assert.equal(tryOuting(t,cmd),false)
 }finally{p.defending=false}

 const war=t.war
 const backup={units:war.units,contact:war.contact,defenders:war.defenders,integrity:war.integrity}
 try{
  war.contact=true
  war.integrity=50
  war.units=[{id:9999,kind:'raider',name:'测试掠兵',x:0,y:0,hp:10,maxHp:10,dead:0,retreat:false,attack:0}]
  assert.deepEqual(fieldOptions(t),[],'大战时不应有候选')
  assert.equal(tryOuting(t,cmd),false,'大战时不应出发')
 }finally{
  war.units=backup.units;war.contact=backup.contact;war.defenders=backup.defenders;war.integrity=backup.integrity
 }
 assert.ok(fieldOptions(t).length>0,'战事解除后候选恢复')

 const busy=new Tribe(763,'origins')
 const bopt=optionsFor(busy)[0]
 busy.direct(new Set([bopt.actor]),4)
 assert.ok(fieldOptions(busy).every(o=>o.actor!==bopt.actor),'受玩家指引者不应成为候选')
 assert.equal(tryOuting(busy,{site:bopt.site,actor:bopt.actor,source:'local'}),false,'受玩家指引者不应外出')
 assert.equal(busy.field.task,null)
 console.log('PASS 不抢工地 不抢玩家 不抢战斗 大战时候选为空')
}

// 5. 完整往返 阶段推进 库存与到账时机 回归工作 冷却后再次出发
{
 const t=new Tribe(763,'origins')
 const opts=optionsFor(t)
 const opt=opts[0]
 const f=t.field
 const cmd={site:opt.site,actor:opt.actor,source:'local'}
 const started=t.time
 const hist0=f.history.length
 const trips0=f.trips
 const delivered0={...f.delivered}
 assert.equal(tryOuting(t,cmd),true,'合法选项应可出发')
 assert.ok(f.task,'出发后应有任务')
 assert.equal(f.task.actor,opt.actor)
 assert.equal(f.task.site,opt.site)
 assert.equal(f.task.source,'local')
 assert.equal(f.task.started,started)
 assert.ok(f.task.phase==='walk'||f.task.phase==='gather')
 assert.ok(Number.isInteger(f.task.amount)&&f.task.amount>=0)
 assert.ok(Number.isFinite(f.task.work)&&f.task.work>=0)
 assert.ok(f.next>=started+30-1e-9,'出发后应记录至少 30 秒间隔')
 assert.deepEqual(fieldOptions(t),[],'任务进行中无候选')
 assert.equal(tryOuting(t,cmd),false,'任务进行中重复命令应拒绝')
 assert.equal(tryOuting(t,{...cmd,source:'model'}),false,'任务进行中换来源也应拒绝')
 const sum=fieldSummary(t)
 assert.ok(sum.task&&sum.task.actor===opt.actor&&sum.task.site===opt.site&&sum.task.phase===f.task.phase)
 assertClean(sum,'进行中摘要')
 assert.equal(sum.history,undefined)

 const startPos=t.people.map(p=>[p.x,p.y])
 let sawWalk=false,sawGather=false,sawReturn=false,savedAmount=0
 let guard=0
 while(f.task&&guard++<20*30){
  const q=f.task,prevPhase=q.phase,node=nodeOf(t,opt.site)
  const stockBefore=node.stock,dayBefore=t.day
  if(prevPhase==='walk'){
   sawWalk=true
   assert.equal(f.delivered[opt.site],delivered0[opt.site],'去程不应提前到账')
   assert.equal(f.trips,trips0,'去程不应记完成')
  }else if(prevPhase==='gather'){
   sawGather=true
   assert.equal(f.delivered[opt.site],delivered0[opt.site],'采集未结束不应提前到账')
   assert.equal(f.trips,trips0)
  }else if(prevPhase==='return'){
   sawReturn=true
   assert.ok(q.amount>=1,'返程时必须已有采集量')
   assert.equal(f.delivered[opt.site],delivered0[opt.site],'未归队不应提前到账')
   assert.equal(f.trips,trips0,'未归队不应记完成')
  }
  t.tick(DT)
  if(prevPhase==='gather'&&f.task&&f.task.phase==='return'){
   const actor=t.people[f.task.actor]
   assert.ok(Math.hypot(actor.delivery[0]-actor.x,actor.delivery[1]-actor.y)>=.13,'外出者应把物资背回营地')
   savedAmount=f.task.amount
   assert.ok(savedAmount>=1&&Number.isInteger(savedAmount))
   const after=nodeOf(t,opt.site).stock
   if(t.day===dayBefore)assert.equal(after,stockBefore-savedAmount,'采集完成时应按量扣减节点库存')
   else assert.ok(after>=0&&after<=nodeOf(t,opt.site).max)
  }
 }
 assert.equal(f.task,null)
 assert.ok(sawWalk&&sawGather&&sawReturn,'应经历 walk gather return 三阶段')
 assert.ok(savedAmount>=1)
 assert.equal(f.trips,trips0+1,'归队后完成次数加一')
 assert.equal(f.delivered[opt.site],delivered0[opt.site]+savedAmount,'归队后才到账且数量一致')
 assert.ok(f.history.length>hist0,'归队后应有日志')
 assert.ok(f.history[0].site===opt.site&&f.history[0].actor===opt.actor,'最新日志应在首条')
 assertClean(fieldSummary(t),'归队摘要')

 const actor=t.people[opt.actor]
 assert.ok(!actor.outing,'归队后应解除外出标记')
 assert.ok(!actor.carry,'归队后不应停在运输状态')
 assert.ok(actor.until<=t.time)
 assert.ok(Number.isInteger(actor.job)&&actor.job>=-1&&actor.job<=4)
 let movedOther=false
 for(const p of t.people){
  if(p.i===opt.actor)continue
  assert.ok(!p.outing,'其他族人不应被打上外出标记')
  if(Math.hypot(p.x-startPos[p.i][0],p.y-startPos[p.i][1])>.004)movedOther=true
 }
 assert.ok(movedOther,'外出期间其余族人应正常行动')
 tick(t,90)
 assert.ok(Number.isInteger(actor.job)&&actor.job>=0&&actor.job<=4,'归队后应恢复日常工作')
 assert.ok(t.profile(opt.actor)&&typeof t.profile(opt.actor).action==='string')

 while(t.time<started+30-1e-9){
  assert.deepEqual(fieldOptions(t),[],'30 秒间隔内不应有候选')
  const before=clone(t.field)
  assert.equal(tryOuting(t,{site:opt.site,actor:opt.actor,source:'local'}),false,'冷却期内不应再出发')
  assert.deepEqual(t.field,before)
  t.tick(DT)
 }
 reach(t,()=>fieldOptions(t).length>0,240)
 const laterOpts=fieldOptions(t)
 assert.ok(laterOpts.length>0,'间隔结束后应重新可选')
 const histBefore=clone(t.field.history)
 const tripsBefore=t.field.trips
 const laterOpt=laterOpts[0]
 const laterCmd={site:laterOpt.site,actor:laterOpt.actor,source:'model'}
 assert.equal(tryOuting(t,laterCmd),true,'冷却后可再次出发')
 assert.equal(t.field.task.source,'model')
 let g=0
 while(t.field.task&&g++<20*30)t.tick(DT)
 assert.equal(t.field.task,null)
 assert.equal(t.field.trips,tripsBefore+1)
 assert.ok(t.field.history.length>histBefore.length)
 assert.deepEqual(t.field.history.slice(1,histBefore.length+1),histBefore,'新日志插入首条且旧日志后移')
 console.log('PASS 往返阶段 无提前到账 库存扣减 日志顺序 回归工作 30 秒冷却与再次出发')
}

// 6. 玩家接管立即停止外出 不提前到账 归还库存
{
 for(const job of [0,4]){
  const t=new Tribe(763,'origins')
  const opt=optionsFor(t)[0]
  const cmd={site:opt.site,actor:opt.actor,source:'local'}
  assert.equal(tryOuting(t,cmd),true)
  reach(t,()=>t.field.task&&t.field.task.phase==='return'&&t.field.task.amount>0,900)
  const q=t.field.task,node=nodeOf(t,opt.site)
  const stockBefore=node.stock,amount=q.amount
  const deliveredBefore=t.field.delivered[opt.site],tripsBefore=t.field.trips,histBefore=t.field.history.length
  t.direct(new Set([opt.actor]),job)
  assert.equal(t.field.task,null,'玩家接管应立即取消该人的外出')
  const p=t.people[opt.actor]
  assert.ok(!p.outing,'取消后不应保留外出标记')
  assert.equal(p.carry,false,'取消后不应继续携带')
  assert.ok(p.until>t.time,'接管命令应保持玩家指引')
  assert.equal(p.job,job)
  assert.equal(t.field.delivered[opt.site],deliveredBefore,'取消后不应到账')
  assert.equal(t.field.trips,tripsBefore,'取消后不计完成')
  assert.equal(node.stock,Math.min(node.max,stockBefore+amount),'取消后应把已取库存放回节点')
  assert.ok(t.field.history.length>histBefore,'取消应记入日志')
  tick(t,30)
  assert.equal(t.field.task,null,'取消后继续运行也不应恢复该次外出')
  assert.equal(t.field.delivered[opt.site],deliveredBefore)
 }
 console.log('PASS 玩家接管立即取消 不到账 库存归还')
}

// 7. 不同地点任务与不同 seed
{
 for(const site of SITES){
  const t=new Tribe(763,'origins')
  reach(t,()=>fieldOptions(t).some(o=>o.site===site))
  const opt=optionOf(t,site)
  const cmd={site,actor:opt.actor,source:'local'}
  assert.equal(tryOuting(t,cmd),true,'地点 '+site+' 应可出发')
  assert.equal(t.field.task.site,site)
  assert.equal(t.field.task.actor,opt.actor)
  let g=0
  while(t.field.task&&g++<20*30)t.tick(DT)
  assert.equal(t.field.task,null)
  assert.equal(t.field.trips,1)
  assert.ok(t.field.delivered[site]>=1,'地点 '+site+' 应有带回')
  assert.ok(nodeOf(t,site).stock<=nodeOf(t,site).max)
 }
 for(const seed of [763,701,2026]){
  const t=new Tribe(seed,'origins')
  const opts=optionsFor(t)
  assert.ok(opts.length>0,'种子 '+seed+' 应有候选')
  const twin=new Tribe(seed,'origins')
  reach(twin,()=>twin.time>=t.time-1e-9)
  assert.deepEqual(fieldOptions(twin),opts,'种子 '+seed+' 同刻候选应一致')
  const opt=opts[0]
  const cmd={site:opt.site,actor:opt.actor,source:'model'}
  assert.equal(tryOuting(t,cmd),true,'种子 '+seed+' 应可出发')
  let g=0
  while(t.field.task&&g++<20*30)t.tick(DT)
  assert.equal(t.field.task,null)
  assert.equal(t.field.trips,1)
  assert.equal(t.field.history[0].site,opt.site)
 }
 console.log('PASS 三处地点任务与不同种子确定性')
}

// 8. 存储 回放 实验重演 JSON 导出一致
{
 const seed=763
 const t=new Tribe(seed,'origins'),study=createStudy(seed,'origins')
 assert.equal(study.record(t,'outing',{site:'bogus',actor:0,source:'local'}),false,'非法外出不应记录')
 assert.equal(study.events.length,0)
 reachStudy(t,study,()=>fieldOptions(t).length>0)
 const opt=optionsFor(t)[0]
 const cmd1={site:opt.site,actor:opt.actor,source:'local'}
 assert.equal(tryOuting(t,cmd1),true)
 assert.equal(study.record(t,'outing',cmd1),true,'合法外出应记录')
 let g=0
 while(t.field.task&&g++<20*30){t.tick(DT);study.step(t)}
 assert.equal(t.field.task,null)
 assert.equal(t.field.trips,1)
 reachStudy(t,study,()=>t.time>=t.field.next-1e-9&&fieldOptions(t).length>0,1200)
 const opt2=optionsFor(t)[0]
 const cmd2={site:opt2.site,actor:opt2.actor,source:'model'}
 assert.equal(tryOuting(t,cmd2),true)
 assert.equal(study.record(t,'outing',cmd2),true)
 reachStudy(t,study,()=>t.field.task&&(t.field.task.phase==='gather'||t.field.task.phase==='return'),900)
 assert.ok(t.field.task,'保存时应有进行中的外出')

 const fieldJson=JSON.stringify(t.field)
 assert.deepEqual(JSON.parse(fieldJson),t.field,'t.field 应可无损 JSON 往返')
 const summary=fieldSummary(t)
 assert.deepEqual(JSON.parse(JSON.stringify(summary)),summary)
 assertClean(summary,'存储前摘要')
 const eventsBefore=study.events.filter(e=>e.type==='outing')
 assert.equal(eventsBefore.length,2)
 assert.deepEqual(eventsBefore.map(e=>e.data),[cmd1,cmd2])
 for(const e of eventsBefore)assert.deepEqual(normalizeOuting(e.data),e.data)

 const store=makeStorage()
 const saved=saveWorld(t,study,{storage:store,savedAt:'2026-12-22T12:00:00.000Z'})
 assert.equal(saved.ok,true,'应可写入存储')
 assert.equal(saved.meta.seed,seed)
 const raw=store.getItem(SAVE_KEY)
 assert.ok(typeof raw==='string'&&raw.length>0)
 assert.ok(!/password|passphrase|secret|token|apiKey|judgeKey|settings/i.test(raw),'存档不应含敏感字段')
 const info=inspectSave(store)
 assert.equal(info.available,true)
 assert.equal(info.exists,true)
 assert.equal(info.valid,true)
 const parsed=parseSave(raw)
 assert.equal(parsed.ok,true)
 const savedOutings=parsed.save.events.filter(e=>e.type==='outing')
 assert.equal(savedOutings.length,2,'存储应保留两次 outing 指令')
 assert.deepEqual(savedOutings.map(e=>e.data),[cmd1,cmd2])
 assert.deepEqual(savedOutings.map(e=>normalizeOuting(e.data)),[cmd1,cmd2])

 const replay=replaySaveSync(parsed.save)
 assert.equal(replay.ok,true,'存储回放应成功')
 assert.equal(JSON.stringify(replay.t.field),fieldJson,'回放后的林野状态应与保存时完全一致')
 assert.deepEqual(fieldSummary(replay.t),summary)
 assert.deepEqual(replay.t.field.history,t.field.history)
 assert.equal(replay.study.replay(replay.t).ok,true,'回放世界可被实验再次重演')

 const loaded=await loadWorld({storage:store,yieldFn:async()=>{}})
 assert.equal(loaded.ok,true,'从存储读取应成功')
 assert.equal(JSON.stringify(loaded.t.field),fieldJson,'读取后的林野状态应一致')

 const studyReplay=study.replay(t)
 assert.equal(studyReplay.ok,true,'createStudy 重演 tryOuting 应一致')
 assert.equal(studyReplay.steps,study.steps)

 const exported=JSON.parse(study.downloadJSON(t))
 assert.equal(exported.metadata.format,'TideStudy/2')
 assert.equal(exported.metadata.seed,seed)
 assert.equal(exported.metadata.steps,study.steps)
 assert.deepEqual(exported.field,t.field,'导出 JSON 的 field 应与当前一致')
 assert.deepEqual(exported.final.treatment.field,summary,'导出摘要应与 fieldSummary 一致')
 const exportOutings=exported.events.filter(e=>e.type==='outing')
 assert.equal(exportOutings.length,2)
 assert.deepEqual(exportOutings.map(e=>e.data),[cmd1,cmd2])
 assertClean(exported.field,'导出 field')
 assertClean(exported.final.treatment.field,'导出摘要')
 assert.deepEqual(JSON.parse(JSON.stringify(exported.field)),exported.field)
 console.log('PASS 存储 回放 实验重演 JSON 导出与林野状态一致')
}

console.log('ALL PASS test_field')
