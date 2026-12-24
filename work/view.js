import * as T from 'three';
import {createSanctumFx} from './sanctumFx.js'
import {land,elevation} from './land.js';
import {followWindow} from './followFade.js'
import {createWorkers} from './workerAssets.js'
import {createCrowd} from './crowd.js';
import {crowdFX} from './crowdFX.js';
import {rng,clamp} from './sim.js';
import {makeXR} from './xr.js';
import {createTripoArt} from './tripoArt.js';
import {createInvaders} from './invaders.js';
import {createThunder} from './thunder.js';
import {childPosition} from './family.js';
const {cos,sin,PI,hypot}=Math, $=s=>document.querySelector(s);
export function createView(getTribe,selected,onPick,onGo,onHover=()=>{}){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,80);
 camera.position.set(0,0,9);
 let canvas=$('#world'),renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.8));renderer.setClearColor(0,0)
 const globe=new T.Group();scene.add(globe)
 renderer.toneMapping=T.AgXToneMapping
 renderer.toneMappingExposure=1.30
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 // Build a lightweight procedural PMREM once at startup so metallic bronze/gold/iron
 // catch warm ochre key and cool slate sky reflections with zero per-frame or stereo cost.
 function makeEnv(){
  const pmrem=new T.PMREMGenerator(renderer)
  const env=new T.Scene()
  const skyGeo=new T.SphereGeometry(8,24,16),pos=skyGeo.attributes.position,cols=[]
  const zenith=new T.Color(0x4f78a0),horizon=new T.Color(0x6c8290),ground=new T.Color(0x1f2c28),tmp=new T.Color()
  for(let i=0;i<pos.count;i++){
   const ny=clamp(pos.getY(i)/8,-1,1)
   if(ny>=0)tmp.copy(horizon).lerp(zenith,Math.pow(ny,.68))
   else tmp.copy(horizon).lerp(ground,Math.pow(-ny,.55))
   cols.push(tmp.r,tmp.g,tmp.b)
  }
  skyGeo.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  const skyMat=new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide})
  env.add(new T.Mesh(skyGeo,skyMat))
  const sunGeo=new T.CircleGeometry(1.55,24),haloGeo=new T.CircleGeometry(3.2,24),rimGeo=new T.PlaneGeometry(5.5,3.2)
  const sunMat=new T.MeshBasicMaterial({color:new T.Color(0xffe1ac).multiplyScalar(3.4)})
  const haloMat=new T.MeshBasicMaterial({color:new T.Color(0xdcb478).multiplyScalar(1.25)})
  const rimMat=new T.MeshBasicMaterial({color:new T.Color(0x78b0e2).multiplyScalar(1.65)})
  const keyCard=new T.Mesh(sunGeo,sunMat),haloCard=new T.Mesh(haloGeo,haloMat),rimCard=new T.Mesh(rimGeo,rimMat)
  keyCard.position.copy(key).multiplyScalar(5.8);keyCard.lookAt(0,0,0)
  haloCard.position.copy(key).multiplyScalar(6.3);haloCard.lookAt(0,0,0)
  rimCard.position.copy(backDir).multiplyScalar(6.2);rimCard.lookAt(0,0,0)
  env.add(haloCard,keyCard,rimCard)
  const rt=pmrem.fromScene(env,.035)
  skyGeo.dispose();skyMat.dispose();sunGeo.dispose();sunMat.dispose()
  haloGeo.dispose();haloMat.dispose();rimGeo.dispose();rimMat.dispose()
  pmrem.dispose()
  return rt.texture
 }
 // The star and the bounce light share the player's reference space. They do
 // not spin with the planet and a single light-space depth pass serves both eyes.
 const lightFrame=new T.Group()
 const sun=new T.DirectionalLight(0xffe1bf,5.10)
 const key=new T.Vector3(-.80,.51,.37).normalize()
 const backDir=new T.Vector3(1.9,1.4,-3.35).normalize()
 const fill=new T.HemisphereLight(0xc3dbff,0x95aec3,1.38)
 const back=new T.DirectionalLight(0x95cbff,1.02)
 back.position.copy(backDir).multiplyScalar(4.0)
 sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
 sun.shadow.bias=-.00022;sun.shadow.intensity=.88
 lightFrame.add(sun,sun.target,back,back.target)
 scene.add(lightFrame,fill)
 scene.environment=makeEnv()
 scene.environmentIntensity=.36
 const lightRight=new T.Vector3().crossVectors(new T.Vector3(0,1,0),key).normalize()
 const lightUp=new T.Vector3().crossVectors(key,lightRight).normalize()
 const shadowFocus=new T.Vector3(),shadowCenter=new T.Vector3()
 let shadowRadius=0,shadowSpan=0,viewTilt=0
 let lastSunR=-1,lastSunA=-1,lastSunCx=NaN,lastSunCy=NaN,lastSunCz=NaN
 let lastSunPx=NaN,lastSunPy=NaN,lastSunPz=NaN,sunParent=null
 function sunlight(){
  if(globe.parent!==lightFrame.parent)globe.parent.add(lightFrame)
  const gp=globe.position,r=globe.scale.x,isXR=!!xr?.active
  // Keep a rock-steady full-globe shadow frustum in VR and wide desktop views;
  // gently focus the single 2048 shadow map on desktop closeups, snapped to texels.
  const a=(isXR||zoom<=1.4?1.26:clamp(1.26/Math.pow(zoom/1.4,.58),.58,1.26))*r
  const texel=2*a/2048
  if(isXR||zoom<=1.4){
   shadowCenter.set(0,0,0)
  }else{
   shadowFocus.set(0,sin(viewTilt)*r,cos(viewTilt)*r)
   const u=Math.round(shadowFocus.dot(lightRight)/texel)*texel
   const v=Math.round(shadowFocus.dot(lightUp)/texel)*texel
   shadowCenter.copy(lightRight).multiplyScalar(u).addScaledVector(lightUp,v)
  }
  const moved=gp.x!==lastSunPx||gp.y!==lastSunPy||gp.z!==lastSunPz||sunParent!==lightFrame.parent
  const shifted=Math.abs(shadowCenter.x-lastSunCx)>1e-6||Math.abs(shadowCenter.y-lastSunCy)>1e-6||Math.abs(shadowCenter.z-lastSunCz)>1e-6
  const resized=r!==shadowRadius||Math.abs(a-shadowSpan)>1e-5
  if(moved||shifted||resized||isXR||r!==lastSunR||a!==lastSunA){
   lightFrame.position.copy(gp)
   sun.target.position.copy(shadowCenter)
   sun.position.copy(shadowCenter).addScaledVector(key,3.2*r)
   if(resized){
    sun.shadow.normalBias=Math.max(.00055*r,texel*.78)
    Object.assign(sun.shadow.camera,{left:-a,right:a,top:a,bottom:-a,near:1.65*r,far:4.75*r})
    sun.shadow.camera.updateProjectionMatrix();shadowRadius=r;shadowSpan=a
   }
   lightFrame.updateMatrixWorld(true)
   sunParent=lightFrame.parent
   lastSunR=r;lastSunA=a;lastSunPx=gp.x;lastSunPy=gp.y;lastSunPz=gp.z
   lastSunCx=shadowCenter.x;lastSunCy=shadowCenter.y;lastSunCz=shadowCenter.z
   shadowDirty=true
  }
 }
 const art=createTripoArt();
 const altarEffects=new T.Group();globe.add(altarEffects)
 const sanctumFx=createSanctumFx(altarEffects),landView=land(globe,art,!!getTribe().society),invaders=createInvaders(globe,art),thunder=createThunder(globe);
 const readTimeline=t=>{try{const tl=t?.timeline;return tl&&typeof tl==='object'?tl:null}catch{return null}}
 let visualClock=null,lastVisualReal=null,lastVisualSim=null
 let lastVrLandClock=-Infinity,lastVrLandTribe=null
 function advanceVisualClock(t,clock){
  const now=Number.isFinite(clock)?clock:(typeof performance!=='undefined'?performance.now():0)
  const simNow=Number.isFinite(t?.time)?t.time:0
  if(visualClock===null){visualClock=simNow;lastVisualSim=simNow;lastVisualReal=now;return visualClock}
  const dtReal=lastVisualReal===null?0:clamp((now-lastVisualReal)*.001,0,.25)
  lastVisualReal=now
  const prevSim=lastVisualSim===null?simNow:lastVisualSim
  lastVisualSim=simNow
  if(simNow+1e-6<prevSim){visualClock=simNow;return visualClock}
  const simDelta=Math.max(0,simNow-prevSim)
  const tl=readTimeline(t)
  const jumping=!!tl&&tl.jumping===true
  const rawSpeed=tl?.speed
  const speed=typeof rawSpeed==='number'&&Number.isFinite(rawSpeed)?rawSpeed:1
  const fast=jumping||speed>=100
  // 连续视觉时钟：正常与10倍速跟随真实模拟时间；超快与跳跃期间每真实秒最多推进10个模拟秒，离开高速后从当前位置连续前进不瞬移。
  visualClock+=fast?Math.min(simDelta,dtReal*10):simDelta
  return visualClock
 }
 function terrain(tt,level,pending,t,clock){
  const now=Number.isFinite(clock)?clock:(typeof performance!=='undefined'?performance.now():0)
  const logical=Number.isFinite(t?.time)?t.time:(Number.isFinite(tt)?tt:0)
  const visual=advanceVisualClock(t,now)
  sunlight()
  const markerVisible=(xr?.active?!xr.observing:!isObserving())&&!selected.has(t.field?.task?.actor)
  let drawLand=true
  if(xr?.active){
   const tl=readTimeline(t),fast=!!tl&&(tl.jumping===true||tl.speed>=100)
   const interval=fast?1000/20:1000/30
   if(lastVrLandTribe===t&&now-lastVrLandClock<interval)drawLand=false
  }
  globe.userData.childFocusId=familyFollow?.id??null
  globe.userData.childClose=xr?.active?(!!familyFollow||!!follow):zoom>=7
  if(drawLand){landView(visual,level,pending,t,markerVisible);lastVrLandClock=now;lastVrLandTribe=t}
  altarEffects.visible=!t.society||level>=3;if(altarEffects.visible)sanctumFx(t,logical);invaders(t,now);thunder(t,now)
 }
 // 交互与渲染状态常量
 const PICK_MIN_Z=.24,PICK_SKY_Z=.35,MAX_RIM_SQ=1.04
 const DBL_CLICK_MS=300,PICK_DELAY_MS=240,RALLY_MAX_MS=380,RALLY_MAX_MOVE=4,TOUCH_MAX_MS=450,TOUCH_TAP_MOVE=8
 const EMPTY_SET=new Set()
 const surfaceVec=new T.Vector3(),surfaceQuat=new T.Quaternion(),familyVec=new T.Vector3()
 const skyEl=$('#sky'),glowEl=$('#glow'),zoomEl=$('#zoomVal'),dialogEl=$('#dialog'),box=$('#marquee')
 const skyCtx=skyEl.getContext('2d'),glowCtx=glowEl.getContext('2d')
 const isObserving=()=>document.body.classList.contains('observe')
 const isDialogOpen=()=>!!dialogEl?.open
 function isBlocked(x,y){
  if(typeof document.elementFromPoint!=='function')return false
  if(x<0||y<0||x>=w||y>=h)return true
  const el=document.elementFromPoint(x,y)
  return el!==canvas
 }
 let zoom=1,target=1,lon=-.09,lat=.095,xrot=lon,yrot=lat,cx=0,cy=0,originY=0,radius=1,w=0,h=0,pixel=1,points=[],lastZoom=0;
 let targetCx=0,targetOriginY=0,starCx=NaN,starCy=NaN,lastAtmCx=NaN,lastAtmCy=NaN,initialized=false
 let orbit=0,orbitTo=0,centerHeight=0,centerTo=0
 const orbitQ=new T.Quaternion(),tiltQ=new T.Quaternion(),axZ=new T.Vector3(0,0,1),axX=new T.Vector3(1,0,0)
 let camBlend=13,lastObserve=isObserving(),isCloseup=false,lastZoomText=''
 let camCx=NaN,camCy=NaN,camPixel=NaN,camW=0,camH=0
 let camDirty=true,shadowDirty=true,crowdDirty=true,wasXR=false
 let lastTribe=null,lastSimTime=-1,lastSimClock=0,lastLevel=-1,lastForest=-1,lastPending=null,lastAccepted=-1,lastCount=-1,lastUnits=-1,lastWorkers=-1,lastTopLog=null
 let lastSelSize=-1,lastSelH1=0,lastSelH2=0,lastHoverSent=null,lastLive=false,lastLiveAt=0,pointerDirty=true
 const workers=createWorkers(globe)
 const crowd=createCrowd(globe,workers),fx=crowdFX(canvas,globe)
 let xr=null,follow=null,followResident=false,familyFollow=null;
 workers.ready.then(()=>{shadowDirty=crowdDirty=true})
 function ping(...a){if(xr?.active)xr.ping(...a);else fx.ping(...a)}
 let pointer=null,hoverId=null,lastClock=performance.now();
 function selectionHash(){
  let h1=0,h2=0
  for(const id of selected){
   h1=(h1+Math.imul(id+1,2654435761))|0
   h2=(h2^Math.imul(id+17,1597334677))|0
  }
  return [selected.size,h1,h2]
 }
 function nearest(x,y,touch=false){
  if(!pixel||pixel<1)return null
  const offRim=((x-cx)/pixel)**2+((cy-y)/pixel)**2>MAX_RIM_SQ
  const maxD=clamp(pixel*.021,touch?19:9,31)
  let bestD=Infinity,hit=null,bestZ=-1
  for(let i=0;i<points.length;i++){
   const v=points[i]
   if(!v||!Number.isFinite(v.z)||!Number.isFinite(v.x)||!Number.isFinite(v.y))continue
   // 过滤背面和过近地平线的居民，并阻止点击星球外侧天空误抓边缘居民
   if(v.z<PICK_MIN_Z||(offRim&&v.z<PICK_SKY_Z))continue
   const dx=v.x-v.fx,dy=v.y-v.fy,f=clamp(((x-v.fx)*dx+(y-v.fy)*dy)/Math.max(.001,dx*dx+dy*dy),0,1.08);
   const d=hypot(v.fx+f*dx-x,v.fy+f*dy-y);
   if(d>=maxD)continue
   if(hit===null||d<bestD-1.5){hit=i;bestD=d;bestZ=v.z}
   else if(d<=bestD+1.5&&v.z>bestZ){hit=i;bestZ=v.z;if(d<bestD)bestD=d}
  }
  return hit
 }
 function hover(i){
  if(i===hoverId&&i===null)return;
  hoverId=i;canvas.style.cursor=i===null?'':'pointer';onHover(i,pointer?.x??0,pointer?.y??0);
 }
 function leave(){pointer=null;pointerDirty=false;lastLive=false;hover(null)}
 function size(){
  const observe=isObserving(),nw=innerWidth,nh=innerHeight
  const resized=nw!==w||nh!==h
  w=nw;h=nh
  targetCx=w>820&&!observe?w*.5-Math.min(w*.08,114):w*.5
  targetOriginY=observe?h*.5:h*.49
  radius=Math.min(.331*h,(w>820?.288:.397)*w)
  if(w<=820){if(!observe)targetOriginY=h*.39;radius=Math.min(h*.259,w*.402)}
  if(!initialized||resized){
   cx=targetCx;originY=targetOriginY;cy=originY
   fx.size(w,h);renderer.setSize(w,h,false)
   stars();starCx=cx;starCy=originY
   lastZoom=0;camDirty=true;shadowDirty=true;crowdDirty=true;initialized=true
  }
  if(observe!==lastObserve){
   lastObserve=observe
   onObserveChange(observe)
  }
 }
 function stars(){
  let ratio=Math.min(devicePixelRatio,1.5);skyEl.width=w*ratio;skyEl.height=h*ratio;
  skyCtx.setTransform(ratio,0,0,ratio,0,0)
  let random=rng(138),g=skyCtx.createRadialGradient(cx,cy,1,cx,cy,Math.max(w*.65,h*.83));
  g.addColorStop(0,'#1f3033');g.addColorStop(.4,'#101d26');g.addColorStop(.76,'#081119');g.addColorStop(1,'#04080d');skyCtx.fillStyle=g;skyCtx.fillRect(0,0,w,h)
  for(let i=0;i<w*h/1850;i++){
  let x=random()*w,y=random()*h,s=random(),r=.25+s*s*.96;
  skyCtx.fillStyle=i%3?'#d2e6fb':'#f4d89e';skyCtx.globalAlpha=.18+random()*.65;
  skyCtx.globalAlpha*=.78
  if(i%35===3){
   let halo=skyCtx.createRadialGradient(x,y,0,x,y,5*r)
   halo.addColorStop(0,'#f5d292a8');halo.addColorStop(1,'#f5d29200')
   skyCtx.fillStyle=halo;skyCtx.fillRect(x-6*r,y-6*r,r*12,r*12);skyCtx.fillStyle='#ffe8c8'
  }
  skyCtx.beginPath();skyCtx.arc(x,y,r*.84,0,2*PI);skyCtx.fill()}
  skyCtx.globalAlpha=1
 }
 function atmosphere(){
  let ratio=Math.min(devicePixelRatio,1.5);glowEl.width=w*ratio;glowEl.height=h*ratio;glowCtx.setTransform(ratio,0,0,ratio,0,0)
  let r=radius*zoom;
  let g=glowCtx.createRadialGradient(cx,cy,r*.954,cx,cy,r*1.37);
  g.addColorStop(0,'#b5d7ea80');g.addColorStop(.16,'#8eb5d436');g.addColorStop(.55,'#5e7e940e');g.addColorStop(1,'#53708200')
  glowCtx.fillStyle=g;glowCtx.fillRect(0,0,w,h)
  glowCtx.translate(cx,cy);glowCtx.rotate(-.27)
  for(let [a,b,k] of [[1.49,.54,.44],[1.505,.549,.12],[1.153,1.153,.12]]){
   glowCtx.lineWidth=.85;glowCtx.strokeStyle='rgba(206,174,118,'+k+')';glowCtx.beginPath();glowCtx.ellipse(0,0,a*r,b*r,0,0,PI*2);glowCtx.stroke()
  }
  glowCtx.strokeStyle='#c9a3685a';glowCtx.lineWidth=.7;glowCtx.beginPath()
  for(let j=0;j<180;j++){
   const a=j*PI/90,d=j%15===0?.033:j%5===0?.019:.008
   glowCtx.moveTo(1.149*r*cos(a),1.149*r*sin(a));glowCtx.lineTo((1.149+d)*r*cos(a),(1.149+d)*r*sin(a))
  }
  glowCtx.stroke()
  for(let a of [.2,2.82,3.54,5.63]){
   let x=1.49*r*cos(a),y=.54*r*sin(a);glowCtx.fillStyle='#cca769';glowCtx.beginPath();glowCtx.arc(x,y,1.7,0,PI*2);glowCtx.fill()
   glowCtx.strokeStyle='#d4b17099';glowCtx.beginPath();glowCtx.arc(x,y,5.9,0,PI*2);glowCtx.stroke()
  }
  lastZoom=zoom;lastAtmCx=cx;lastAtmCy=cy
 }
 size();window.addEventListener('resize',size)

 let lastWorldDraw=-Infinity,fastVisual=false
 function fastDrawInterval(t,jumping){
  if(!jumping)return 1000/30
  const n=Math.max(Number(t?.people?.length)||0,Number(t?.count)||0)
  const fps=20-8*clamp((n-40)/440,0,1)
  return 1000/clamp(fps,12,20)
 }
 function frame(clock,xrf){
  followWindow.w=0
  if(xr?.active){
   wasXR=true
   renderer.shadowMap.autoUpdate=true
   xr.frame(clock,xrf)
   return
  }
  if(wasXR){
   wasXR=false;renderer.shadowMap.autoUpdate=false
   camDirty=shadowDirty=crowdDirty=true;lastZoom=0
  }
  const observe=isObserving()
  if(observe!==lastObserve){lastObserve=observe;onObserveChange(observe)}
  const t=getTribe(),tl=readTimeline(t)
  const jumping=!!tl&&tl.jumping===true
  const fastWorld=!!tl&&(jumping||tl.speed>=100)
  const enteringFast=fastWorld&&!fastVisual
  const leavingFast=!fastWorld&&fastVisual
  fastVisual=fastWorld
  if(fastWorld&&!enteringFast&&clock-lastWorldDraw<fastDrawInterval(t,jumping))return
  lastWorldDraw=clock
  if(leavingFast){shadowDirty=true;crowdDirty=true}
  const tt=t.time
  const dt=clamp((clock-lastClock)*.001,.001,.1);lastClock=clock
  const prevLon=lon,prevLat=lat,prevZoom=zoom,prevCx=cx,prevOriginY=originY
  let familyChild=null,familyPos=null
  if(familyFollow){
   const hit=resolveFamilyFollow(t,familyFollow)
   if(!hit)familyFollow=null
   else if(hit.child){familyChild=hit.child;familyPos=hit.pos
    xrot=lon+Math.atan2(sin(familyPos.x-lon),cos(familyPos.x-lon))
    yrot=clamp(familyPos.y,-1.47,1.47)
   }else{
    familyFollow=null;follow=hit.person;followResident=true
   }
  }
  if(follow){
   if(Number.isInteger(follow.i)&&t.people[follow.i]===follow){
    if(follow.buildId||followResident){
     xrot=lon+Math.atan2(sin(follow.x-lon),cos(follow.x-lon))
     yrot=clamp(follow.y,-1.47,1.47)
    }else{
     const pr=t.projects.at(-1)
     follow=null
     if(pr)inspectBuilding(pr.x,pr.y,pr.plan?.height)
    }
   }else if(!t.war?.units?.includes(follow))follow=null
   else{
    xrot=lon+Math.atan2(sin(follow.x-lon),cos(follow.x-lon))
    yrot=clamp(follow.y+(follow.kind==='boss'?.062:.018),-1.47,1.47)
   }
  }
  const k=1-Math.exp(-dt*(drag?.rotate?27:camBlend));
  lon+=(xrot-lon)*k;lat+=(yrot-lat)*k;zoom+=(target-zoom)*k
  // 极小残差直接收敛，避免镜头无限逼近导致静止态优化永不触发
  if(Math.abs(xrot-lon)<1e-4)lon=xrot
  if(Math.abs(yrot-lat)<1e-4)lat=yrot
  if(Math.abs(target-zoom)<1e-4)zoom=target
  const ck=1-Math.exp(-dt*9.5)
  cx+=(targetCx-cx)*ck;originY+=(targetOriginY-originY)*ck
  if(Math.abs(targetCx-cx)<.25&&Math.abs(targetOriginY-originY)<.25){
   cx=targetCx;originY=targetOriginY
   if(Math.abs(starCx-cx)>1||Math.abs(starCy-originY)>1){stars();starCx=cx;starCy=originY}
  }
  pixel=radius*zoom;
  const prevOrbit=orbit,prevHeight=centerHeight
  orbit+=(orbitTo-orbit)*k;centerHeight+=(centerTo-centerHeight)*k
  if(Math.abs(orbitTo-orbit)<1e-5)orbit=orbitTo
  if(Math.abs(centerTo-centerHeight)<1e-6)centerHeight=centerTo
  const tilt=.64*clamp((zoom-1)/1.28,0,1)+.09*clamp((zoom-2.28)/2,0,1)+.32*clamp(centerHeight*25,0,1)*clamp((zoom-4)/4,0,1);
  viewTilt=tilt;
  cy=originY+Math.sin(tilt)*pixel*(1+centerHeight);
  const camMoved=prevOrbit!==orbit||prevHeight!==centerHeight||Math.abs(lon-prevLon)>1e-6||Math.abs(lat-prevLat)>1e-6||Math.abs(zoom-prevZoom)>1e-6||Math.abs(cx-prevCx)>1e-4||Math.abs(originY-prevOriginY)>1e-4
  const settlingAtm=zoom===target&&Math.abs(lastZoom-zoom)>1e-4
  if(Math.abs(lastZoom-zoom)>.012||Math.abs(lastAtmCx-cx)>.5||Math.abs(lastAtmCy-cy)>.5||settlingAtm)atmosphere();
  globe.rotation.set(lat,-lon,0,'XYZ')
  globe.quaternion.premultiply(orbitQ.setFromAxisAngle(axZ,orbit)).premultiply(tiltQ.setFromAxisAngle(axX,-tilt))
  const closeNow=zoom>1.17
  if(closeNow!==isCloseup){isCloseup=closeNow;document.body.classList.toggle('closeup',closeNow)}
  // Scale the camera's XY span, keeping depth in planet units.
  if(camDirty||Math.abs(cx-camCx)>1e-4||Math.abs(cy-camCy)>1e-4||Math.abs(pixel-camPixel)>1e-4||w!==camW||h!==camH){
   camera.left=-cx/pixel;camera.right=(w-cx)/pixel;camera.top=cy/pixel;camera.bottom=(cy-h)/pixel;camera.updateProjectionMatrix()
   camCx=cx;camCy=cy;camPixel=pixel;camW=w;camH=h;camDirty=false
  }
  const simAdvanced=t!==lastTribe||tt!==lastSimTime
  if(simAdvanced)lastSimClock=clock
  const unitsLen=t.war?.units?.length||0
  const wk=t.workers?(((t.workers[0]||0)<<24)^((t.workers[1]||0)<<16)^((t.workers[2]||0)<<8)^(t.workers[3]||0)):0
  const topLog=t.logs?.[0]||null
  const worldChanged=simAdvanced||t.level!==lastLevel||t.forest!==lastForest||t.pending!==lastPending||t.accepted!==lastAccepted||t.count!==lastCount||unitsLen!==lastUnits||wk!==lastWorkers||topLog!==lastTopLog
  if(worldChanged){
   lastTribe=t;lastSimTime=tt;lastLevel=t.level;lastForest=t.forest
   lastPending=t.pending;lastAccepted=t.accepted;lastCount=t.count;lastUnits=unitsLen;lastWorkers=wk;lastTopLog=topLog
   shadowDirty=true;crowdDirty=true
  }
  terrain(tt,t.level,t.pending,t,clock);
  const [selSz,selH1,selH2]=selectionHash()
  const selChanged=selSz!==lastSelSize||selH1!==lastSelH1||selH2!==lastSelH2
  if(selChanged){lastSelSize=selSz;lastSelH1=selH1;lastSelH2=selH2;crowdDirty=true}
  const poseSettling=clock-lastSimClock<400
  const needProject=worldChanged||camMoved||poseSettling||points.length!==t.people.length
  if(needProject)points=crowd.project(t,cx,cy,pixel);
  if(familyChild&&familyPos&&zoom>5){
   const cy0=cos(familyPos.y),sy0=sin(familyPos.y)
   familyVec.set(sin(familyPos.x)*cy0,sy0,cos(familyPos.x)*cy0).applyQuaternion(globe.quaternion)
   const ratio=renderer.getPixelRatio(),px=55*.001*pixel
   const fx=cx+familyVec.x*pixel*1.0106,fy=cy-familyVec.y*pixel*1.0106
   const x=cx+familyVec.x*pixel,y=cy-familyVec.y*pixel
   const clip=(camera.position.z-familyVec.z*1.034+.005-camera.near)/(camera.far-camera.near)
   followWindow.set((x+fx)*.5*ratio,(h-(y+fy)*.5)*ratio,clip,px*ratio*1.06)
  }else if(Number.isInteger(follow?.i)&&points[follow.i]&&zoom>5){
   const f=points[follow.i],ratio=renderer.getPixelRatio()
   const clip=(camera.position.z-f.z*1.034+.005-camera.near)/(camera.far-camera.near)
   followWindow.set((f.x+f.fx)*.5*ratio,(h-(f.y+f.fy)*.5)*ratio,clip,f.px*ratio*1.06)
  }
  const canHover=!observe&&!drag&&!isDialogOpen()&&!!pointer
  let live=false
  if(canHover){
   if(pointerDirty||clock-lastLiveAt>120){
    lastLive=!isBlocked(pointer.x,pointer.y)
    pointerDirty=false;lastLiveAt=clock
   }
   live=lastLive
  }else lastLive=false
  const i=live?nearest(pointer.x,pointer.y):null;
  hover(i)
  const hoverChanged=i!==lastHoverSent
  if(hoverChanged){lastHoverSent=i;crowdDirty=true}
  const arrowBob=!observe&&selected.size>0&&(selected.size<=25||i!==null)
  if(crowdDirty||camMoved||poseSettling||arrowBob){
   globe.userData.followId=Number.isInteger(follow?.i)?follow.i:-1
   crowd.draw(t,observe?EMPTY_SET:selected,observe?null:i,clock,dt);
   crowdDirty=false
  }
  fx.draw(cx,cy,pixel,clock,t,observe?EMPTY_SET:selected,live,live&&selected.size&&i===null?surface(pointer.x,pointer.y):null)
  const zTxt=zoom.toFixed(1)+'×'
  if(zTxt!==lastZoomText){lastZoomText=zTxt;zoomEl.textContent=zTxt}
  // 暂停且画面静止时复用现有 2048 阴影贴图，运动/模拟/VR 状态下照常逐帧更新
  renderer.shadowMap.autoUpdate=false
  if(shadowDirty||camMoved||poseSettling){renderer.shadowMap.needsUpdate=true;shadowDirty=false}
  renderer.render(scene,camera)
 }
 function surface(x,y){
  if(!pixel||pixel<1)return null
  let a=(x-cx)/pixel,b=(cy-y)/pixel,t=1-a*a-b*b;if(t<0)return null;
  surfaceQuat.copy(globe.quaternion).invert()
  surfaceVec.set(a,b,Math.sqrt(t)).applyQuaternion(surfaceQuat);
  return [Math.atan2(surfaceVec.x,surfaceVec.z),Math.asin(clamp(surfaceVec.y,-1,1)),elevation(surfaceVec)]
 }
 function livePerson(t,p){return !!p&&Number.isInteger(p.i)&&t?.people?.[p.i]===p}
 function reindex(map){
  clearPendingPick();lastClick=null;hover(null)
  const t=getTribe()
  if(follow){
   if(Number.isInteger(follow.i)){if(t?.people?.[follow.i]!==follow)follow=null}
   else if(!t?.war?.units?.includes(follow))follow=null
  }
  if(!follow)followResident=false
  if(familyFollow&&!resolveFamilyFollow(t,familyFollow))familyFollow=null
  xr?.reindex?.(map)
 }
 function resolveFamilyFollow(t,life){
  if(!life||!t)return null
  const child=t.family?.children?.find(c=>c===life||(life.id!=null&&c?.id===life.id))
  if(child){
   const pos=childPosition(t,child)
   return pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y)?{child,pos}:null
  }
  for(const p of t.people||[]){
   if(p?.life===life||(life.id!=null&&p?.life?.id===life.id)){
    return Number.isFinite(p.x)&&Number.isFinite(p.y)?{person:p,pos:{x:p.x,y:p.y}}:null
   }
  }
  return null
 }
 function followFamily(life){
  if(!life)return false
  if(xr?.active)return xr.followFamily(life)
  const t=getTribe(),hit=resolveFamilyFollow(t,life)
  if(!hit)return false
  if(hit.person){
   trackWorker(hit.person,true)
   target=26;centerTo=.024;orbitTo=-.36
   return true
  }
  follow=null;followResident=false;familyFollow=life
  xrot=lon+Math.atan2(sin(hit.pos.x-lon),cos(hit.pos.x-lon))
  yrot=clamp(hit.pos.y,-1.47,1.47)
  target=26;orbitTo=-.36;centerTo=.024;camBlend=13
  return true
 }
 function watch(u,instant=false){
  const boss=u.kind==='boss'
  focus(u.x,u.y+(boss?.062:.018),boss?(instant?6.22:5.5):3.8)
  familyFollow=null;followResident=false
  follow=u.id?u:null
  if(instant){lat=yrot;lon=xrot;zoom=target;camDirty=shadowDirty=crowdDirty=true}
 }
 function focus(x=-.12,y=.37,k=2.28){
  follow=null;followResident=false;familyFollow=null;camBlend=8.5
  xrot=lon+Math.atan2(sin(x-lon),cos(x-lon))
  yrot=clamp(y,-1.47,1.47)
  target=clamp(k,.66,36);centerTo=0;orbitTo=0
 }
 function trackWorker(p,resident=false){
  if(!p||(!resident&&!p.buildId)||xr?.active)return
  focus(p.x,p.y,resident?23:18.5)
  familyFollow=null
  follow=p;followResident=resident;centerTo=.036;orbitTo=-.36;camBlend=13
 }
 function inspectBuilding(x,y,height=.125){
  const extent=Math.max(.148,height*.86+.055)
  focus(x,y,clamp(2.07/extent,5.9,14))
  centerTo=height*.46+.009;orbitTo=.68
 }
 function orbitBy(angle){
  if(zoom>2.2&&!xr?.active){orbitTo+=angle;camBlend=6}
 }
 function adjust(f,x,y){
  if(!Number.isFinite(f)||f<=0)return
  camBlend=13
  let p=x!==undefined&&!follow?surface(x,y):null,z=clamp(target*f,.66,36);
  if(p&&f>1&&z>target){
   let frac=clamp(1-target/z,0,.72),dp=p[0]-xrot;
   xrot+=Math.atan2(sin(dp),cos(dp))*frac;
   yrot=clamp(yrot+(p[1]-yrot)*frac,-1.47,1.47)
  }
  if(z<=2.2){orbitTo=0;centerTo=0}
  if(z<=1.05&&target>1.05){
   follow=null;familyFollow=null
   xrot=lon+Math.atan2(sin(-.09-lon),cos(-.09-lon))
   yrot=.095
  }
  target=z;
 }
 let drag=null,touch={},multiTouch=false,lastTouchAt=0
 let pickTimer=null,pendingPick=null,lastClick=null
 function clearPendingPick(){
  if(pickTimer!==null){clearTimeout(pickTimer);pickTimer=null}
  pendingPick=null
 }
 function flushPick(){
  if(pickTimer===null||!pendingPick)return
  const p=pendingPick;clearPendingPick()
  if(isObserving()||isDialogOpen())return
  onPick(p.hit,p.additive)
 }
 function schedulePick(hit,additive,x,y){
  clearPendingPick()
  pendingPick={hit,additive}
  lastClick={x,y,at:performance.now()}
  pickTimer=setTimeout(flushPick,PICK_DELAY_MS)
 }
 function cancel(){
  box.hidden=true
  if(drag&&canvas.hasPointerCapture?.(drag.id)){
   try{canvas.releasePointerCapture(drag.id)}catch{}
  }
  drag=null;canvas.classList.remove('dragging')
 }
 function onObserveChange(observe){
  cancel();leave();clearPendingPick();lastClick=null
  if(observe){touch={};multiTouch=false}
  crowdDirty=true
 }
 function resetPointerState(){
  cancel();leave();clearPendingPick();lastClick=null;touch={};multiTouch=false
 }
 window.addEventListener('blur',resetPointerState)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPointerState()})
 // 玩家在延迟确认窗口内直接点面板按钮或按快捷键时，立刻提交先前单选
 document.addEventListener('pointerdown',e=>{if(e.target!==canvas)flushPick()},true)
 document.addEventListener('keydown',e=>{
  if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return
  const k=e.key.toLowerCase()
  if(k==='escape'||k==='h'){clearPendingPick();lastClick=null;return}
  flushPick()
 },true)
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('wheel',e=>{
  if(xr?.active)return
  e.preventDefault()
  flushPick()
  adjust(Math.exp(-clamp(e.deltaY,-150,150)*.002),e.clientX,e.clientY)
 },{passive:false})
 canvas.onpointerleave=leave;canvas.onpointerdown=e=>{
  if(xr?.active)return
  if(isDialogOpen())return
  leave()
  const isTouch=e.pointerType==='touch',observe=isObserving(),now=performance.now()
  if(isTouch){
   lastTouchAt=now
   touch[e.pointerId]=[e.clientX,e.clientY]
   if(Object.keys(touch).length>1){multiTouch=true;clearPendingPick();cancel();return}
  }
  // 已有主拖拽时忽略其他按键按下，避免左拖框途中误触右键打断并集结
  if(drag&&drag.id!==e.pointerId)return
  let suppressClick=false
  if(!isTouch&&e.button===0&&!observe){
   const isSecond=e.detail>=2||(lastClick&&now-lastClick.at<=DBL_CLICK_MS&&hypot(e.clientX-lastClick.x,e.clientY-lastClick.y)<=8)
   if(isSecond){clearPendingPick();lastClick=null;suppressClick=true}
   else flushPick()
  }else{
   flushPick()
  }
  try{canvas.setPointerCapture(e.pointerId)}catch{}
  drag={
   x:e.clientX,y:e.clientY,lon:xrot,lat:yrot,id:e.pointerId,
   rotate:observe||e.button===2||e.button===1||e.altKey||isTouch,
   moved:false,maxMove:0,downAt:now,additive:e.shiftKey,button:e.button,
   isTouch,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,suppressClick
  }
 }
 function spanAndMid(){
  const pts=Object.values(touch)
  if(pts.length<2)return null
  const [a,b]=pts
  return [hypot(a[0]-b[0],a[1]-b[1]),(a[0]+b[0])*.5,(a[1]+b[1])*.5]
 }
 canvas.onpointermove=e=>{
  if(xr?.active)return
  const isTouch=e.pointerType==='touch'
  if(!isTouch&&!drag){pointer={x:e.clientX,y:e.clientY};pointerDirty=true}
  if(isTouch&&touch[e.pointerId]){
   if(Object.keys(touch).length===2){
    const prev=spanAndMid()
    touch[e.pointerId]=[e.clientX,e.clientY]
    const next=spanAndMid()
    if(prev&&next&&prev[0]>0)adjust(next[0]/prev[0],next[1],next[2])
    return
   }
   touch[e.pointerId]=[e.clientX,e.clientY]
  }
  if(!drag||drag.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,dist=hypot(dx,dy)
  if(dist>drag.maxMove)drag.maxMove=dist
  if(!drag.moved&&dist<5)return
  drag.moved=true
  if(drag.suppressClick||isObserving())clearPendingPick()
  if(drag.rotate){
   follow=null;familyFollow=null;camBlend=27;canvas.classList.add('dragging')
   const dv=dy/Math.max(.45,Math.cos(viewTilt))
   xrot=drag.lon-(dx*cos(orbit)-dv*sin(orbit))/pixel
   yrot=clamp(drag.lat+(dv*cos(orbit)+dx*sin(orbit))/pixel,-1.47,1.47)
  }else{
   const x0=clamp(Math.min(drag.x,e.clientX),0,w),y0=clamp(Math.min(drag.y,e.clientY),0,h)
   const x1=clamp(Math.max(drag.x,e.clientX),0,w),y1=clamp(Math.max(drag.y,e.clientY),0,h)
   box.hidden=false
   Object.assign(box.style,{left:x0+'px',top:y0+'px',width:(x1-x0)+'px',height:(y1-y0)+'px'})
  }
 }
 canvas.onpointercancel=e=>{
  delete touch[e.pointerId]
  if(!Object.keys(touch).length)multiTouch=false
  if(drag&&drag.id===e.pointerId)cancel()
 }
 canvas.onpointerup=e=>{
  if(xr?.active)return
  const isTouch=e.pointerType==='touch'
  if(isTouch)delete touch[e.pointerId]
  const wasMulti=isTouch&&multiTouch
  if(isTouch&&!Object.keys(touch).length)multiTouch=false
  if(!drag||drag.id!==e.pointerId)return
  const a=drag,now=performance.now(),x=e.clientX,y=e.clientY
  cancel()
  if(!isTouch){pointer={x,y};pointerDirty=true}
  // 观察模式、弹窗开启或多指手势结束时绝不触发选中或集结
  if(isObserving()||isDialogOpen()||wasMulti)return
  if(a.rotate&&a.moved)return
  // 触摸端长按或轻微抖动抬手视为取消，避免旋转/松手误选
  if(isTouch&&(a.maxMove>=TOUCH_TAP_MOVE||now-a.downAt>TOUCH_MAX_MS))return
  if(a.button===2){
   if(a.altKey||a.ctrlKey||a.metaKey||a.maxMove>RALLY_MAX_MOVE||now-a.downAt>RALLY_MAX_MS)return
   if(isBlocked(x,y))return
   const s=surface(x,y)
   if(s){flushPick();onGo(s)}
   return
  }
  if(a.button!==0||a.altKey)return
  if(a.suppressClick)return
  let hit=[]
  if(a.moved){
   const minX=Math.min(a.x,x),maxX=Math.max(a.x,x),minY=Math.min(a.y,y),maxY=Math.max(a.y,y)
   for(let i=0;i<points.length;i++){
    const v=points[i]
    if(!v||!Number.isFinite(v.z)||v.z<PICK_MIN_Z)continue
    if(v.x<minX||v.x>maxX||v.y<minY||v.y>maxY)continue
    // 排除被交互面板遮挡的居民，避免拖框穿面板选中
    if(isBlocked(v.x,v.y))continue
    hit.push(i)
   }
   onPick(hit,a.additive)
  }else{
   if(isBlocked(x,y))return
   const i=nearest(x,y,isTouch)
   if(i!==null)hit.push(i)
   if(isTouch)onPick(hit,false)
   else schedulePick(hit,a.additive,x,y)
  }
 }
 canvas.ondblclick=e=>{
  if(isDialogOpen())return
  clearPendingPick();lastClick=null
  // 忽略触屏合成双击，保留桌面双击定位（观察模式亦可用）
  if(performance.now()-lastTouchAt<600)return
  if(isBlocked(e.clientX,e.clientY))return
  const s=surface(e.clientX,e.clientY)
  if(s)focus(s[0],s[1],Math.max(2.28,target))
 };
 function setup(hooks){
  if(!xr)xr=makeXR({renderer,scene,globe,terrain,crowd,getTribe,selected,onPick,onGo,hooks});
  return xr
 }
 return {frame,focus,inspectBuilding,orbitBy,watch,trackWorker,followFamily,reindex,get familyTrackedId(){const t=getTribe();if(familyFollow&&resolveFamilyFollow(t,familyFollow))return familyFollow.id??null;return followResident&&livePerson(t,follow)?follow.life?.id??null:null},get resident(){return followResident?follow:null},get tracked(){const t=getTribe();return !followResident&&follow?.buildId&&livePerson(t,follow)?follow:null},adjust,ping,home:()=>focus(-.09,.095,1),setup,loop:fn=>renderer.setAnimationLoop(fn),get xr(){return xr}}
}
