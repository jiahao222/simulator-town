// The combat clock drives every pose. Hits and landing resolve on the same simulation tick.
export const DEATH=1.72, TAKEOFF=.54, LAND=1.12, RECOVER=1.8
export const isEmber=u=>u?.kind==='boss'&&u.variant===0
const clamp=x=>Math.min(1,Math.max(0,x))
const ramp=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
const envelope=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d))
export function beastPose(time,u){
 const born=time-u.spawnAt,elapsed=time-(u.launchAt??-100)
 const struck=time-(u.smiteAt??-100),dying=u.dead>0?DEATH-u.dead:-1
 const shout=Math.max(envelope(born,0,.39,.86,1.52),envelope(time-(u.enragedAt??-100),.26,.53,.88,1.38))
 const fall=ramp(dying,.06,1.03),live=1-ramp(dying,0,.46)
 const flight=clamp((elapsed-TAKEOFF)/(LAND-TAKEOFF))
 const wind=envelope(elapsed,0,.39,.414,TAKEOFF+.075)*live
 const leap=4*flight*(1-flight)*live
 const impact=(1-clamp((elapsed-LAND)/.62))*(elapsed>=LAND?1:0)*live
 const walk=ramp(born,1.21,1.63)*(1-envelope(elapsed,0,.24,LAND+.23,RECOVER))*(1-ramp(time-(u.stoppedAt??1e9),0,.28))*live
 const hit=Math.max(envelope(struck,0,.09,.19,.61),envelope(dying,0,.08,.14,.42),.11*clamp((u.hit||0)/.135))
 return {time,phase:u.stride??0,walk,roar:shout*live,wind,leap,flight,impact,hit,
  rage:u.berserk?live:0,fall,fade:ramp(dying,1.03,DEATH),rush:u.retreat?1:0}
}
export function armBeast(w,u){
 u.spawnAt=w.time
 u.stride=0
 u.nextLaunch=w.time+4.15
 u.ang=Math.atan2((u.tx-u.x)*Math.cos(u.y),u.y-u.ty)
}
export function stepBeast(t,w,u,dt,hitVillage){
 const dx=u.tx-u.x,dy=u.ty-u.y,d=Math.hypot(dx,dy)
 if(d>.001)u.ang=Math.atan2(dx*Math.cos(u.y),-dy)
 u.walk=false
 if(w.time-u.spawnAt<1.38)return false
 if(u.retreat){
  u.stoppedAt=null
  if(d<.008){u.dead=-1;return true}
  const move=Math.min(d,.135*dt)
  u.walk=true;u.x+=dx*move/d;u.y+=dy*move/d;u.stride+=move*2*Math.PI/.31
  return false
 }
 if(!u.landing&&(w.time>=u.nextLaunch||d<.01&&u.launchAt==null)){
  u.launchAt=w.time;u.landing={x:u.x,y:u.y,dx,dy,d,reach:Math.min(d,.106),hit:false}
  u.nextLaunch=w.time+(d<.12?(u.berserk?1.88:2.48):(u.berserk?2.45:3.58))
 }
 const a=u.landing
 if(a){
  const elapsed=w.time-u.launchAt
  const f=clamp((elapsed-TAKEOFF)/(LAND-TAKEOFF))*a.reach/(a.d||1)
  u.x=a.x+f*a.dx;u.y=a.y+f*a.dy
  if(elapsed>=LAND&&!a.hit){
   a.hit=true
   for(const p of t.people){
    if(Math.hypot((p.x-u.x)*Math.cos(u.y),p.y-u.y)<.162)p.stagger=.48
   }
   if(a.reach>=a.d-.009)hitVillage(t,w,u)
   else u.attack=.42
  }
  if(elapsed<LAND+.32)return false
  u.landing=null
 }
 if(d>.009){
  u.walk=true;const m=Math.min(d,dt*(u.berserk?.056:.038))
  const mx=m*dx/d,my=m*dy/d
  u.x+=mx;u.y+=my;u.stride+=2*Math.PI*Math.hypot(mx*Math.cos(u.y),my)/.191
 }else{
  u.stoppedAt??=w.time
  u.nextLaunch=Math.min(u.nextLaunch,(u.launchAt??w.time)+(u.berserk?1.88:2.48))
 }
 return false
}

