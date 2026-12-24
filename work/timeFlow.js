// 时间流速与时间跳跃。所有推演都走同一步长，保证与重放一致。
const DT=1/30
const STEPS_PER_DAY=180
const DAYS_PER_YEAR=4
const AI_STEP=9
const SPEEDS=new Set([0,1,10,100,1000])
const MAX_STEPS_XR=120
const MAX_STEPS=720

export function createTimeFlow({t,study,ai,onChange,onNotice,now}={}){
 const clock=typeof now==='function'?now:()=>typeof performance!=='undefined'?performance.now():Date.now()
 let speed=1,lastSpeed=1
 let jumping=false,waiting=false,jump=null,lastSummary=null
 let carry=0,actual=0,batchSize=4
 let localSteps=Number.isFinite(Number(study?.steps))?Number(study.steps):0

 const notify=text=>{if(typeof onNotice==='function')onNotice(String(text))}
 const change=()=>{ai?.pace?.(speed,jumping);if(typeof onChange==='function')onChange(speed)}
 const day=()=>Number.isFinite(Number(t?.day))?Number(t.day):1
 const tickAI=()=>{if(ai&&typeof ai.tick==='function')ai.tick()}
 const isWaiting=()=>!!ai&&ai.timeWaiting===true
 const currentSteps=()=>{
  const n=Number(study?.steps)
  if(Number.isFinite(n)&&n>localSteps)localSteps=n
  return localSteps
 }
 function population(){
  if(Number.isFinite(Number(t?.population)))return Number(t.population)
  return (Number(t?.count)||t?.people?.length||0)+(t?.family?.children?.length||0)
 }
 function num(v){const n=Number(v);return Number.isFinite(n)?n:0}
 function snapshot(){
  const f=t?.family
  return {
   day:day(),
   npcBatches:t?.npcStatus?.used,
   population:population(),
   births:num(f?.births),
   adults:num(f?.adults),
   deaths:num(f?.deaths),
   arrivals:num(f?.arrivals),
   departures:num(f?.departures),
   bequests:num(f?.bequests)
  }
 }
 function makeSummary(j,kind,end){
  const start=j.start
  const lineage=t?.family?.lineage===true
  const diff=k=>Math.max(0,Math.round(end[k]-start[k]))
  const population=Math.round(end.population-start.population)
  const days=kind==='complete'?j.targetDay-j.fromDay:Math.max(0,Math.round(end.day-j.fromDay))
  const toDay=Math.round(end.day)
  const sum={
   kind,fromDay:Math.round(j.fromDay),toDay,targetDay:Math.round(j.targetDay),days,
   births:diff('births'),adults:diff('adults'),deaths:diff('deaths'),
   arrivals:diff('arrivals'),departures:diff('departures'),bequests:diff('bequests'),
   population,net:population,lineage
  }
  if(Number.isFinite(start.npcBatches)&&Number.isFinite(end.npcBatches))sum.npcBatches=diff('npcBatches')
  lastSummary=sum
  return sum
 }
 function summaryText(sum,aborted){
  const sign=sum.population>0?'+':''
  const head=aborted?`时间跳跃已中止 停在第${sum.toDay}天`:`时光跳跃完成 抵达第 ${sum.toDay} 天`
  return [
   head,
   (aborted?'本次':'')+`跨过 ${sum.days} 天`,
   `出生 ${sum.births} 人`,
   `成年 ${sum.adults} 人`,
   `老逝 ${sum.deaths} 人`,
   `迁入 ${sum.arrivals} 人`,
   `迁出 ${sum.departures} 人`,
   `传承 ${sum.bequests} 次`,
   `人口 ${sign}${sum.population}`
  ].join(' · ')
 }
 function doStep(){
  if(typeof t?.tick==='function')t.tick(DT)
  if(study&&typeof study.step==='function')study.step(t)
  localSteps++
  currentSteps()
 }
 function updateActual(realDt,simDt){
  const instant=realDt>0?simDt/realDt:0
  const k=realDt>0?1-Math.exp(-realDt/0.35):(simDt>0?0.25:0)
  actual+=(instant-actual)*k
  if(!Number.isFinite(actual)||actual<0)actual=0
 }
 function clearJump(){jumping=false;jump=null;waiting=false;carry=0}
 function finishJump(){
  const j=jump
  const end=snapshot()
  clearJump()
  const sum=makeSummary(j,'complete',end)
  const days=j.targetDay-j.fromDay
  const births=end.births-j.start.births
  const adults=end.adults-j.start.adults
  const delta=end.population-j.start.population
  const sign=delta>0?'+':''
  speed=0;actual=0
  change()
  if(sum.lineage)notify(summaryText(sum,false))
  else notify(`时光跳跃完成 抵达第 ${end.day} 天 · 跨过 ${days} 天 · 出生 ${births} 人 · 成年 ${adults} 人 · 人口 ${sign}${delta}`)
 }
 function abortNotice(j){
  let sum=null
  if(j)sum=makeSummary(j,'abort',snapshot())
  if(sum&&sum.lineage)notify(summaryText(sum,true))
  else notify('时间跳跃已中止 停在第'+day()+'天')
 }

 function setSpeed(n){
  if(!SPEEDS.has(n))return false
  if(jumping){const j=jump;clearJump();if(j)makeSummary(j,'abort',snapshot())}
  waiting=false;carry=0;actual=0
  if(n>0)lastSpeed=n
  speed=n
  change()
  return true
 }
 function toggle(){
  if(jumping){
   const j=jump
   clearJump();speed=0;actual=0;abortNotice(j);change()
   return
  }
  carry=0;waiting=false;actual=0
  if(speed>0){lastSpeed=speed;speed=0}
  else speed=lastSpeed||1
  change()
 }
 function stop(){
  const j=jump
  const hadJump=jumping||!!jump
  clearJump();speed=0;actual=0
  if(hadJump)abortNotice(j)
  change()
 }
 function jumpTo(amount,unit){
  if(jumping)return false
  if(typeof amount!=='number'||!Number.isInteger(amount)||amount<1)return false
  let days,steps
  if(unit==='day'){
   if(amount>4000)return false
   days=amount;steps=amount*STEPS_PER_DAY
  }else if(unit==='year'){
   if(amount>1000)return false
   days=amount*DAYS_PER_YEAR;steps=amount*DAYS_PER_YEAR*STEPS_PER_DAY
  }else return false
  const fromDay=day()
  const baseSteps=currentSteps()
  jump={fromDay,targetDay:fromDay+days,baseSteps,targetSteps:baseSteps+steps,startedAt:clock(),start:snapshot()}
  jumping=true;waiting=false;carry=0;batchSize=4;actual=0
  speed=100
  change()
  return true
 }

 function advance(dt,{xr=false}={}){
  const rawDt=Number(dt)
  const realDt=Number.isFinite(rawDt)?Math.max(0,rawDt):0
  if(!jumping&&speed===0){carry=0;updateActual(realDt,0);return}
  if(isWaiting())tickAI()
  const accelerated=jumping||speed>1
  if(accelerated&&isWaiting()){
   waiting=true;carry=0;updateActual(realDt,0)
   return
  }
  waiting=false

  const budgetMs=xr?4:jumping?14:speed>=100?10:speed>=10?6:4
  const startMs=clock()
  const hardCap=xr?MAX_STEPS_XR:MAX_STEPS

  let desired=0
  if(jumping&&jump){
   desired=Math.max(0,jump.targetSteps-localSteps)
  }else{
   carry+=realDt*speed
   desired=Math.max(0,Math.floor((carry+1e-9)/DT))
   carry-=desired*DT
   if(carry<0)carry=0
  }
  const limit=desired
  let processed=0,overloaded=false,waitHit=false

  while(processed<limit&&processed<hardCap){
   const chunk=Math.min(batchSize,limit-processed,hardCap-processed)
   for(let i=0;i<chunk;i++){
    const beforeDay=day()
    doStep()
    processed++
    if(day()!==beforeDay||localSteps%AI_STEP===0){
     tickAI()
     if(accelerated&&isWaiting()){waitHit=true;break}
    }
    if(jumping&&jump&&localSteps>=jump.targetSteps)break
   }
   if(waitHit)break
   if(jumping&&jump&&localSteps>=jump.targetSteps)break
   if(processed<limit&&processed<hardCap&&clock()-startMs>=budgetMs){
    overloaded=true
    if(batchSize>1)batchSize=Math.max(1,batchSize>>1)
    break
   }
  }

  if(waitHit){waiting=true;carry=0}
  // 未完成的整步债务直接丢弃，只保留不足一步的余量，慢机不会无限欠账。
  if(!jumping&&processed<limit)carry=Math.min(carry,DT*0.999)
  if(!overloaded&&!waitHit&&batchSize<8)batchSize++

  updateActual(realDt,processed*DT)
  if(jumping&&jump&&localSteps>=jump.targetSteps)finishJump()
 }

 return {
  setSpeed,
  toggle,
  jump:jumpTo,
  stop,
  advance,
  get speed(){return speed},
  get lastSummary(){return lastSummary},
  get status(){
   let progress=0
   if(jumping&&jump){
    const span=jump.targetSteps-jump.baseSteps
    progress=span>0?Math.min(1,Math.max(0,(localSteps-jump.baseSteps)/span)):1
   }
   return {
    speed,
    actual,
    jumping,
    waiting,
    fromDay:jumping&&jump?jump.fromDay:null,
    targetDay:jumping&&jump?jump.targetDay:null,
    progress,
    lastSummary
   }
  }
 }
}
