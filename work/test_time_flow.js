import assert from 'node:assert/strict'
import {createTimeFlow} from './timeFlow.js'
import {Tribe} from './sim.js'
import {createStudy} from './study.js'
import {buildSave,parseSave,replaySaveSync} from './savegame.js'

const DT=1/30,STEPS_DAY=180

function fakeWorld(){
 let clock=1000,slowMs=0
 const t={
  time:0,day:1,count:8,people:[],family:{births:0,adults:0,children:[]},ticks:0,score:0,
  tick(dt){this.time+=dt;this.ticks++;this.day=1+Math.floor((this.time+1e-8)/6);this.score+=this.ticks%17;clock+=slowMs}
 }
 const study={steps:0,step(){this.steps++}}
 const ai={
  timeWaiting:false,ticks:0,forbidden:0,
  tick(){this.ticks++},
  ask(){this.forbidden++;throw new Error('不应自动发起模型请求')},
  configure(){this.forbidden++;throw new Error('不应自动修改模型配置')}
 }
 const notices=[],changes=[]
 const flow=createTimeFlow({
  t,study,ai,
  onChange:n=>changes.push(n),
  onNotice:s=>notices.push(s),
  now:()=>clock
 })
 return {t,study,ai,flow,notices,changes,setSlow:ms=>{slowMs=ms},clock:()=>clock}
}

// 1x、10x、100x 与分帧推演相同模拟时间应得到完全相同的结果
{
 const runs={}
 for(const [name,speed,dt,frames] of [['1x',1,6,1],['10x',10,.6,1],['100x',100,.06,1],['split',100,.02,3]]){
  const w=fakeWorld()
  assert.equal(w.flow.setSpeed(speed),true)
  for(let n=0;n<frames;n++)w.flow.advance(dt)
  runs[name]={ticks:w.t.ticks,study:w.study.steps,day:w.t.day,time:w.t.time,score:w.t.score}
 }
 for(const name of ['1x','10x','100x','split']){
  assert.equal(runs[name].ticks,180,name)
  assert.equal(runs[name].study,180,name)
  assert.equal(runs[name].day,2,name)
 }
 assert.deepEqual(runs.split,runs['1x'])
 assert.deepEqual(runs['10x'],runs['1x'])
 assert.deepEqual(runs['100x'],runs['1x'])
}

// onChange 仅在用户动作与跳跃结束时同步调用
{
 const w=fakeWorld()
 assert.equal(w.flow.speed,1)
 assert.deepEqual(w.changes,[])
 assert.equal(w.flow.setSpeed(5),false)
 assert.deepEqual(w.changes,[])
 assert.equal(w.flow.setSpeed(10),true)
 assert.deepEqual(w.changes,[10])
 w.flow.advance(.1)
 assert.deepEqual(w.changes,[10])
 assert.equal(w.flow.toggle(),undefined)
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[10,0])
 w.flow.toggle()
 assert.equal(w.flow.speed,10)
 assert.deepEqual(w.changes,[10,0,10])
 w.flow.stop()
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[10,0,10,0])
}

// 步长余量累积与暂停
{
 const w=fakeWorld()
 w.flow.advance(.02)
 assert.equal(w.t.ticks,0)
 w.flow.advance(.015)
 assert.equal(w.t.ticks,1)
 w.flow.advance(.03)
 assert.equal(w.t.ticks,1)
 w.flow.advance(.01)
 assert.equal(w.t.ticks,2)
 w.flow.setSpeed(0)
 w.flow.advance(2)
 assert.equal(w.t.ticks,2)
 assert.equal(w.flow.status.speed,0)
 assert.equal(w.flow.status.actual,0)
 w.flow.toggle()
 assert.equal(w.flow.speed,1)
 w.flow.advance(.04)
 assert.equal(w.t.ticks,3)
}

// 慢机帧预算与实际限速，未完成债务不会滚雪球
{
 const w=fakeWorld()
 w.setSlow(1)
 w.flow.setSpeed(100)
 w.flow.advance(.1)
 const first=w.t.ticks
 assert.ok(first>0&&first<60,'慢机应只推进预算内少量步数')
 assert.equal(w.study.steps,first)
 assert.ok(w.flow.status.actual>0&&w.flow.status.actual<100)
 assert.equal(w.flow.speed,100)
 w.flow.advance(.1)
 const second=w.t.ticks-first
 assert.ok(second>0&&second<60,'下一帧不应追补上一帧全部欠账')
 const wx=fakeWorld()
 wx.setSlow(1)
 wx.flow.setSpeed(100)
 wx.flow.advance(.1,{xr:true})
 assert.ok(wx.t.ticks>0&&wx.t.ticks<60)
}

// 跳跃输入校验与边界
{
 const w=fakeWorld()
 const bad=[
  [0,'day'],[-1,'day'],[1.5,'day'],['2','day'],[NaN,'day'],[Infinity,'day'],
  [4001,'day'],[1001,'year'],[2,'week'],[2,'天'],[null,'day'],undefined
 ]
 for(const args of bad)assert.equal(w.flow.jump(...(args||[])),false)
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.t.ticks,0)
 assert.equal(w.flow.jump(4000,'day'),true)
 assert.equal(w.flow.jump(1000,'year'),false)
 assert.equal(w.flow.status.jumping,true)
 assert.deepEqual(w.changes,[100])
 w.flow.stop()
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[100,0])
 assert.equal(w.flow.jump(1000,'year'),true)
 assert.equal(w.flow.status.targetDay,1+1000*4)
 assert.equal(w.flow.status.jumping,true)
 w.flow.stop()
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.flow.speed,0)
}

// X 日与 X 年精确停在目标日，跳跃结束自动暂停
{
 const w=fakeWorld()
 assert.equal(w.flow.jump(2,'day'),true)
 let st=w.flow.status
 assert.equal(st.jumping,true)
 assert.equal(st.fromDay,1)
 assert.equal(st.targetDay,3)
 assert.equal(st.progress,0)
 assert.deepEqual(w.changes,[100])
 w.flow.advance(.001)
 st=w.flow.status
 assert.equal(st.jumping,false)
 assert.equal(st.waiting,false)
 assert.equal(st.progress,0)
 assert.equal(w.flow.speed,0)
 assert.equal(w.t.day,3)
 assert.equal(w.t.ticks,2*STEPS_DAY)
 assert.equal(w.study.steps,2*STEPS_DAY)
 assert.equal(w.ai.ticks,2*STEPS_DAY/9)
 assert.deepEqual(w.changes,[100,0])
 assert.match(w.notices.at(-1),/完成/)

 const y=fakeWorld()
 assert.equal(y.flow.jump(1,'year'),true)
 assert.equal(y.flow.status.targetDay,5)
 y.flow.advance(0)
 assert.equal(y.t.day,5)
 assert.equal(y.t.ticks,4*STEPS_DAY)
 assert.equal(y.study.steps,4*STEPS_DAY)
 assert.equal(y.flow.speed,0)
 assert.deepEqual(y.changes,[100,0])
 assert.match(y.notices.at(-1),/完成/)
 assert.equal(y.ai.ticks,4*STEPS_DAY/9)
}

// 跳跃中主动中断停在当前进度，之后保持暂停
{
 const w=fakeWorld()
 w.setSlow(.2)
 assert.equal(w.flow.jump(1,'year'),true)
 w.flow.advance(.016)
 const st=w.flow.status
 assert.equal(st.jumping,true)
 assert.equal(st.fromDay,1)
 assert.equal(st.targetDay,5)
 assert.ok(st.progress>0&&st.progress<1)
 const reached=w.t.ticks
 assert.ok(reached>0&&reached<720)
 assert.deepEqual(w.changes,[100])
 w.flow.toggle()
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.flow.status.progress,0)
 assert.equal(w.flow.speed,0)
 assert.equal(w.t.ticks,reached)
 assert.match(w.notices.at(-1),/中止/)
 assert.deepEqual(w.changes,[100,0])
 w.flow.advance(1)
 assert.equal(w.t.ticks,reached)

 const s=fakeWorld()
 s.setSlow(.2)
 assert.equal(s.flow.jump(1,'day'),true)
 s.flow.advance(.016)
 const stoppedAt=s.t.ticks
 assert.ok(stoppedAt>0&&stoppedAt<STEPS_DAY)
 s.flow.stop()
 assert.equal(s.flow.status.jumping,false)
 assert.equal(s.flow.speed,0)
 assert.equal(s.t.ticks,stoppedAt)
 assert.match(s.notices.at(-1),/中止/)
 s.flow.advance(1)
 assert.equal(s.t.ticks,stoppedAt)
}

// 跳跃等待模型并解除，期间不推进且不发起请求
{
 const w=fakeWorld()
 assert.equal(w.flow.jump(1,'day'),true)
 w.ai.timeWaiting=true
 w.flow.advance(.1)
 assert.equal(w.t.ticks,0)
 assert.equal(w.flow.status.jumping,true)
 assert.equal(w.flow.status.waiting,true)
 assert.equal(w.flow.status.progress,0)
 w.flow.advance(.1)
 assert.equal(w.t.ticks,0)
 assert.deepEqual(w.changes,[100])
 assert.equal(w.ai.forbidden,0)
 w.ai.timeWaiting=false
 w.flow.advance(.016)
 assert.equal(w.t.ticks,STEPS_DAY)
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.flow.status.waiting,false)
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[100,0])
 assert.match(w.notices.at(-1),/完成/)

 const s=fakeWorld()
 s.flow.setSpeed(10)
 s.ai.timeWaiting=true
 s.flow.advance(.1)
 assert.equal(s.t.ticks,0)
 assert.equal(s.flow.status.waiting,true)
 assert.equal(s.flow.status.speed,10)
 s.ai.timeWaiting=false
 s.flow.advance(.1)
 assert.equal(s.t.ticks,30)
 assert.equal(s.flow.status.waiting,false)
 assert.equal(s.ai.forbidden,0)
}

// 暂停后从跳跃进入激活 AI，跳跃开始与完成各通知一次，AI 每 9 步固定 tick
{
 const w=fakeWorld()
 assert.equal(w.flow.setSpeed(0),true)
 assert.deepEqual(w.changes,[0])
 const calls=[]
 const rawTick=w.ai.tick.bind(w.ai)
 w.ai.tick=()=>{calls.push(w.t.ticks);rawTick()}
 assert.equal(w.flow.jump(1,'day'),true)
 assert.equal(w.flow.speed,100)
 assert.deepEqual(w.changes,[0,100])
 w.flow.advance(0)
 assert.equal(w.t.ticks,STEPS_DAY)
 assert.equal(w.study.steps,STEPS_DAY)
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[0,100,0])
 assert.equal(calls.length,STEPS_DAY/9)
 for(let i=0;i<calls.length;i++)assert.equal(calls[i],(i+1)*9)
}

// 跳跃中修改 t.time 不能跳过步数，仍精确完成目标步数
{
 const w=fakeWorld()
 w.setSlow(.2)
 assert.equal(w.flow.jump(1,'day'),true)
 w.flow.advance(.016)
 const first=w.t.ticks
 assert.ok(first>0&&first<STEPS_DAY)
 w.t.time+=1000
 w.setSlow(0)
 w.flow.advance(.016)
 assert.equal(w.t.ticks,STEPS_DAY)
 assert.equal(w.study.steps,STEPS_DAY)
 assert.equal(w.flow.status.jumping,false)
 assert.equal(w.flow.speed,0)
 assert.deepEqual(w.changes,[100,0])
}

// 已运行跳跃中再次 jump 返回 false 且不产生嵌套通知
{
 const w=fakeWorld()
 assert.equal(w.flow.jump(1,'day'),true)
 assert.equal(w.flow.jump(2,'day'),false)
 assert.equal(w.flow.status.targetDay,2)
 assert.deepEqual(w.changes,[100])
 w.flow.advance(0)
 assert.equal(w.t.day,2)
 assert.equal(w.t.ticks,STEPS_DAY)
 assert.equal(w.study.steps,STEPS_DAY)
 assert.deepEqual(w.changes,[100,0])
}

// 真实 Tribe 与 study 快进到有孩子成年，存档重演并与正常步长一致
{
 const seed=737,jumpSteps=20*4*STEPS_DAY
 const t=new Tribe(seed,'origins',true)
 const study=createStudy(seed,'origins',true)
 while(t.day<50){t.tick(DT);study.step(t)}
 const warmSteps=study.steps
 const childIds=new Set(t.family.children.map(c=>c.id))
 assert.ok(childIds.size>0)
 const flow=createTimeFlow({
  t,study,
  ai:{timeWaiting:false,tick(){}},
  onChange(){},
  onNotice(){},
  now:()=>5000
 })
 assert.equal(flow.jump(20,'year'),true)
 let frames=0
 while(flow.status.jumping){
  const before=study.steps
  flow.advance(.001)
  const delta=study.steps-before
  assert.ok(delta>0&&delta<=720,'每帧最多推进 720 步')
  frames++
  assert.ok(frames<=Math.ceil(jumpSteps/720))
 }
 assert.equal(frames,Math.ceil(jumpSteps/720))
 assert.equal(flow.status.jumping,false)
 assert.equal(flow.speed,0)
 assert.equal(t.day,130)
 assert.equal(study.steps,warmSteps+jumpSteps)
 assert.ok(t.family.adults>0)
 assert.ok(t.people.some(p=>p.life&&childIds.has(p.life.id)),'快进后应有孩子成年')

 const built=buildSave(t,study)
 assert.equal(built.ok,true)
 const parsed=parseSave(built.json)
 assert.equal(parsed.ok,true)
 const loaded=replaySaveSync(parsed.save)
 assert.equal(loaded.ok,true)
 assert.equal(loaded.t.day,t.day)
 assert.equal(loaded.study.steps,study.steps)
 assert.deepEqual(loaded.t.snapshot(),t.snapshot())
 assert.ok(loaded.t.people.some(p=>p.life&&childIds.has(p.life.id)))

 const normal=new Tribe(seed,'origins',true)
 const normalStudy=createStudy(seed,'origins',true)
 while(normal.day<50){normal.tick(DT);normalStudy.step(normal)}
 assert.equal(normalStudy.steps,warmSteps)
 for(let i=0;i<jumpSteps;i++){normal.tick(DT);normalStudy.step(normal)}
 assert.equal(normal.day,t.day)
 assert.equal(normalStudy.steps,study.steps)
 assert.deepEqual(normal.snapshot(),t.snapshot())
 assert.deepEqual(normal.family.children.map(c=>c.id),t.family.children.map(c=>c.id))
 assert.deepEqual(normal.people.map(p=>p.life?.id),t.people.map(p=>p.life?.id))
}

// 长局累计 1/30 秒的浮点误差不会让日界提前一步触发
{
 const days=[2043,4000,8000]
 const before={}
 let time=0
 for(let k=1;k<=8000*STEPS_DAY;k++){
  time+=DT
  for(const d of days)if(k===(d-1)*STEPS_DAY-1)before[d]=time
 }
 for(const d of days){
  const t=new Tribe()
  t.time=before[d]
  t.day=d-1
  t.tick(DT)
  assert.equal(t.day,d,'第 '+d+' 日应准时到达')
 }
}

console.log('test_time_flow.js 通过')
