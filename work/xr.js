import * as T from 'three'
import {graceTarget,inspectGrace} from './grace.js'
import {createPanel} from './vrpanel.js'
import {createVRFx} from './vrfx.js'
import {createCosmos} from './cosmos.js'
import {elevation} from './land.js'
import {clamp,sites} from './sim.js'
import {childPosition} from './family.js'

const V=T.Vector3, Q=T.Quaternion, M4=T.Matrix4;
const forward=new V(0,0,-1), normal=new V(0,0,1);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const safeBtn=b=>!!b&&(!!b.pressed||finite(b.value)&&b.value>.69);
const TIME_KEYS=['time','timeConfirm','timeBack','timeDay','timeYear','timePlus10','timePlus1','timeMinus1','timeMinus10','timeClear','timeBackspace'];
const isTimeKey=k=>typeof k==='string'&&(TIME_KEYS.includes(k)||/^timeDigit[0-9]$/.test(k));

// 双阈值滞回：防止 Quest Touch 模拟扳机/握把在临界点抖动连发
function analogPressed(btn,was){
 if(!btn)return false;
 const v=finite(btn.value)?btn.value:0;
 if(was)return !!btn.pressed||v>=.52;
 return !!btn.pressed||v>=.72;
}

// 径向死区 + 平滑幂曲线：消除摇杆微小漂移与十字轴吸附感
function radialStick(ax,ay,dead=.15,curve=1.55){
 const x=finite(ax)?ax:0, y=finite(ay)?ay:0;
 const len=Math.hypot(x,y);
 if(len<=dead)return [0,0];
 const mag=Math.min(1,Math.pow((len-dead)/(1-dead),curve));
 return [x/len*mag,y/len*mag];
}

function pulse(pad,amount=.24,ms=30){
 try{
  const a=pad?.hapticActuators?.[0]||pad?.vibrationActuator;
  if(a?.pulse)a.pulse(clamp(amount,0,1),Math.max(8,ms))?.catch(()=>{});
 }catch{}
}

// 从头部四元数提取水平前向偏航角，俯仰接近 ±90° 时返回 null 以防万向节跳变
function horizontalYaw(q,out){
 out.copy(forward).applyQuaternion(q);
 const h=Math.hypot(out.x,out.z);
 if(h<.10)return null;
 return Math.atan2(-out.x,-out.z);
}

function shortestAngle(a){
 return Math.atan2(Math.sin(a),Math.cos(a));
}

function laser(scene,side){
 const isRight=side==='right';
 const baseColor=isRight?0xe6c888:0x7ec2b8;
 const hotColor=isRight?0xf2e2b6:0xbbe2db;
 const idleColor=isRight?0xb99e69:0x5f968f;
 const group=new T.Group();scene.add(group);
 const beamMat=new T.MeshBasicMaterial({color:baseColor,transparent:true,opacity:.55,depthWrite:false});
 const beam=new T.Mesh(new T.CylinderGeometry(.00050,.00108,1,8).rotateX(-Math.PI/2),beamMat);
 const dotMat=new T.MeshBasicMaterial({color:baseColor,depthTest:false,transparent:true,opacity:.92});
 const dot=new T.Mesh(new T.SphereGeometry(.0046,16,12),dotMat);dot.renderOrder=40;
 // 面板/悬停细分准星环：仅在命中按钮或表面时显示，避免深空浮圈干扰双目深度
 const retMat=new T.MeshBasicMaterial({color:hotColor,side:T.DoubleSide,transparent:true,opacity:0,depthTest:false,depthWrite:false});
 const ret=new T.Mesh(new T.RingGeometry(.0082,.0104,32),retMat);ret.renderOrder=41;
 group.add(beam,dot,ret);group.visible=false;

 const wand=new T.Group();group.add(wand);
 const handle=new T.Mesh(new T.CapsuleGeometry(.016,.052,4,12),new T.MeshStandardMaterial({color:0x1f2f35,metalness:.52,roughness:.36}));
 handle.position.set(0,-.013,.028);handle.rotation.x=-.57;wand.add(handle);
 const stoneMat=new T.MeshBasicMaterial({color:baseColor});
 const stone=new T.Mesh(new T.OctahedronGeometry(.011),stoneMat);stone.position.z=-.014;wand.add(stone);
 const bandMats=[];
 for(let i=0;i<2;i++){
  const bm=new T.MeshBasicMaterial({color:i?0xa98854:baseColor,transparent:true,opacity:.78});
  const band=new T.Mesh(new T.TorusGeometry(.021+i*.004,.001,6,36),bm);
  band.rotation.x=i*.66-.51;band.position.z=-.012;wand.add(band);
  bandMats.push(bm);
 }
 let curOpacity=.55,curLen=.28,curDotScale=.72,curRetScale=1,curRetOp=0;
 const tmpDir=new V();
 return {
  group,
  reset(){curOpacity=.55;curLen=.28;curDotScale=.72;curRetScale=1;curRetOp=0;group.visible=false;},
  // mode: 'idle' | 'panel-bg' | 'button' | 'surface' | 'resident' | 'lasso' | 'rally' | 'grab' | 'secondary'
  point(ray,dist,mode,dt=.016,clock=0){
   group.visible=true;
   group.position.copy(ray.origin);
   tmpDir.copy(ray.direction);
   if(tmpDir.lengthSq()<1e-6)tmpDir.copy(forward);else tmpDir.normalize();
   group.quaternion.setFromUnitVectors(forward,tmpDir);

   const distScale=clamp(dist*.82,.68,1.55);
   const pulseWave=.5+.5*Math.sin(clock*.008);
   let targetLen=dist,targetOp=.42,targetDot=.68*distScale,targetRet=0,targetRetS=1,showDot=true;
   let bColor=baseColor,dColor=baseColor,spin=.014;

   if(mode==='button'){
    targetOp=.88;targetDot=1.08*distScale;targetRet=.88;targetRetS=(1.12+.06*pulseWave)*distScale;
    bColor=hotColor;dColor=hotColor;spin=.052;
   }else if(mode==='resident'){
    targetOp=.86;targetDot=1.18*distScale;targetRet=.90;targetRetS=(1.32+.12*pulseWave)*distScale;
    bColor=hotColor;dColor=hotColor;spin=.060;
   }else if(mode==='lasso'){
    targetOp=.90;targetDot=.95*distScale;targetRet=.72;targetRetS=(1.2+.08*pulseWave)*distScale;
    bColor=0xe5c882;dColor=hotColor;spin=.055;
   }else if(mode==='rally'){
    targetOp=.84;targetDot=1.0*distScale;targetRet=.82;targetRetS=(1.25+.10*pulseWave)*distScale;
    bColor=0x7ec2b8;dColor=0xc8ece6;spin=.048;
   }else if(mode==='surface'){
    targetOp=.48;targetDot=.72*distScale;targetRet=.36;targetRetS=.92*distScale;
    bColor=baseColor;dColor=baseColor;spin=.020;
   }else if(mode==='panel-bg'){
    targetOp=.32;targetDot=.52*distScale;targetRet=0;
    bColor=idleColor;dColor=idleColor;spin=.012;
   }else if(mode==='grab'){
    targetOp=.22;targetDot=.0;targetRet=0;showDot=false;
    bColor=0x7ec2b8;spin=.040;
   }else if(mode==='secondary'){
    targetLen=Math.min(dist,.24);targetOp=.22;targetDot=.44;targetRet=0;showDot=dist<=.26;
    bColor=idleColor;dColor=idleColor;spin=.010;
   }else{
    // 'idle' 指向深空：缩短射线并隐藏浮空圆点，保持空间整洁
    targetLen=.52;targetOp=.18;showDot=false;targetRet=0;
    bColor=idleColor;spin=.009;
   }

   const k=1-Math.exp(-dt*22);
   curLen=dist<=1.0?targetLen:curLen+(targetLen-curLen)*k;
   // 命中表面/按钮/居民时紧贴命中距离，绝不因缓动产生“穿模或悬空”偏差
   const exactLen=(mode==='button'||mode==='resident'||mode==='surface'||mode==='panel-bg'||mode==='lasso'||mode==='rally')?targetLen:curLen;
   curOpacity+=(targetOp-curOpacity)*k;
   curDotScale+=(targetDot-curDotScale)*k;
   curRetScale+=(targetRetS-curRetScale)*k;
   curRetOp+=(targetRet-curRetOp)*k;

   beam.scale.z=Math.max(.02,exactLen);beam.position.z=-exactLen*.5;
   beamMat.color.setHex(bColor);beamMat.opacity=curOpacity;

   dot.visible=showDot;
   if(showDot){
    dot.position.z=-exactLen+.003;
    dot.scale.setScalar(Math.max(.2,curDotScale));
    dotMat.color.setHex(dColor);dotMat.opacity=Math.min(.96,curOpacity+.18);
   }
   // 居民与集结的表面环由 globe 局部空间的贴地环渲染，激光环用于面板按钮与微准星
   const showLaserRet=mode==='button'||mode==='surface'||mode==='lasso'||mode==='rally';
   ret.visible=showLaserRet&&curRetOp>.02;
   if(ret.visible){
    ret.position.z=-exactLen+.004;
    ret.scale.setScalar(curRetScale);
    retMat.color.setHex(mode==='rally'?0x9fd6cc:hotColor);
    retMat.opacity=curRetOp;
   }
   stoneMat.color.setHex(bColor);
   stone.rotation.y+=spin*clamp(dt*60,.2,2.5);
   bandMats[0].opacity=mode==='button'||mode==='resident'||mode==='lasso'||mode==='rally'?.94:.66;
   bandMats[1].opacity=mode==='grab'?.94:.72;
  }
 };
}

// All poses, controller rays, cards, and selector geometry live in one metre-based reference space.
export function makeXR({renderer,scene,globe,terrain,crowd,getTribe,selected,onPick,onGo,hooks}){
 const rig=new T.Group(),panel=createPanel(),sky=createCosmos(),fx=createVRFx(globe);
 rig.add(panel.group,sky.group);
 const lens=new T.PerspectiveCamera(61,1,.02,85),pose=new V(),orientation=new Q();
 const hands={left:laser(scene,'left'),right:laser(scene,'right')};

 // 圈选范围环（外环 + 极淡填充圆盘，保持古铜金克制观感）
 const ring=new T.Mesh(new T.RingGeometry(.976,1,96),new T.MeshBasicMaterial({color:0xe5c882,side:T.DoubleSide,transparent:true,opacity:.80,depthTest:false,depthWrite:false}));
 const ringFill=new T.Mesh(new T.CircleGeometry(.976,72),new T.MeshBasicMaterial({color:0xd4b272,side:T.DoubleSide,transparent:true,opacity:.09,depthTest:false,depthWrite:false}));
 ring.add(ringFill);ring.renderOrder=10;globe.add(ring);ring.visible=false;

 // 贴合球面的精准瞄准环（锁定居民：暖金；集结预览：松青）
 const aimRing=new T.Mesh(new T.RingGeometry(.76,1,48),new T.MeshBasicMaterial({color:0xf0e0b2,side:T.DoubleSide,transparent:true,opacity:.82,depthTest:false,depthWrite:false}));
 aimRing.renderOrder=11;globe.add(aimRing);aimRing.visible=false;
 const rallyRing=new T.Mesh(new T.RingGeometry(.70,1,48),new T.MeshBasicMaterial({color:0x7ec2b8,side:T.DoubleSide,transparent:true,opacity:.84,depthTest:false,depthWrite:false}));
 rallyRing.renderOrder=11;globe.add(rallyRing);rallyRing.visible=false;

 // 复用临时数学对象，避免 90Hz PCVR 逐帧 GC 抖动
 const inverse=new M4(),localRay=new T.Ray(),localTarget=new V(),localEye=new V(),tmpSphere=new T.Sphere(new V(),1.014);
 const headRig=new V(),rigInvQ=new Q(),tmpV=new V(),tmpV2=new V(),tmpQ=new Q(),tmpN=new V();
 const globeBasePos=new V();

 let last=0,session=null,active=false,preview=false,observing=false,recenter=true;
 let previous={},rawPrev={},activeRaw={},connected={left:false,right:false},latched={left:null,right:null};
 let over=null,lastPanel=-1e4,drag=null,grab=null,rGrip=null,prevHover=null,confirm=0,previousKey=null;
 let yaw=-.10,pitch=.19,zoom=1,tx=yaw,ty=pitch,tz=zoom,safeOffsetZ=0;
 let notice='',deadline=0,brush=[],oldBg=null,follow=null,familyFollow=null,lastBrushCount=-1;
 let voiceHeld=false,voiceSource=null,lastCmdStatus='',lastCmdPanel=-1e4;
 let sessionListeners=null,windowListeners=null;
 let heavyAt=-1e9,heavyForce=true,wasAccelerated=false,lastTribe=null;
 let lastSelSig='',lastHoverKey,lastCountKey='',lastInteractKey='',lastFollowKey='';
 let skyVisual=null,skyPrev=null;
 const hapticAt={left:{},right:{}};
 let mouse={x:0,y:0,inside:false,queued:false},mouseListeners=null;
 const previewRay=new T.Ray(),previewNdc=new V();
 function mouseRay(){
  lens.updateMatrixWorld(true);
  previewNdc.set(mouse.x,mouse.y,.5).unproject(lens);
  previewRay.origin.copy(lens.position);
  previewRay.direction.copy(previewNdc).sub(lens.position).normalize();
  return previewRay
 }
 function unbindPreviewMouse(){
  if(mouseListeners){mouseListeners();mouseListeners=null;}
  mouse.inside=false;mouse.queued=false;
 }
 function bindPreviewMouse(){
  unbindPreviewMouse();
  if(typeof window==='undefined'||typeof window.addEventListener!=='function')return;
  const el=renderer?.domElement;if(!el)return;
  const update=e=>{
   const r=typeof el.getBoundingClientRect==='function'?el.getBoundingClientRect():null;
   const l=r?.left||0,t=r?.top||0,w=r?.width||globalThis.innerWidth||1,h=r?.height||globalThis.innerHeight||1;
   mouse.x=clamp((((Number(e.clientX)||0)-l)/Math.max(1,w))*2-1,-1.5,1.5);
   mouse.y=clamp(-((((Number(e.clientY)||0)-t)/Math.max(1,h))*2-1),-1.5,1.5);
   mouse.inside=mouse.x>=-1.02&&mouse.x<=1.02&&mouse.y>=-1.02&&mouse.y<=1.02;
  };
  const onMove=e=>{if(e.target!==el)return;update(e)};
  const onDown=e=>{
   if(e.target!==el)return;
   if(e.button!=null&&e.button!==0)return;
   update(e);
   if(!active||!preview||observing){mouse.queued=false;return}
   lens.updateMatrixWorld(true);
   const card=panel.hit(mouseRay());
   if(card&&card.key&&card.key!=='panel'||commands()?.aiming&&!card){
    mouse.queued=true;
    if(typeof e.preventDefault==='function')e.preventDefault();
    if(typeof e.stopPropagation==='function')e.stopPropagation();
   }else mouse.queued=false;
  };
  const onBlur=()=>{mouse.inside=false;mouse.queued=false;};
  const onLeave=()=>{mouse.inside=false;};
  window.addEventListener('pointermove',onMove,true);
  window.addEventListener('pointerdown',onDown,true);
  window.addEventListener('blur',onBlur);
  el.addEventListener?.('pointerleave',onLeave);
  mouseListeners=()=>{
   window.removeEventListener('pointermove',onMove,true);
   window.removeEventListener('pointerdown',onDown,true);
   window.removeEventListener('blur',onBlur);
   el.removeEventListener?.('pointerleave',onLeave);
  };
 }

 const label=(s,seconds=2.3)=>{notice=s;deadline=performance.now()+seconds*1000;};
 const commands=()=>{try{return hooks?.commands?.()||null}catch{return null}};
 function releaseVoice(){
  if(!voiceHeld)return;
  voiceHeld=false;voiceSource=null;
  const c=commands();
  if(typeof c?.release==='function'){try{c.release()}catch{}}
 }
 function cancelVoice(){
  const c=commands();
  if(!voiceHeld&&!c?.recording&&!c?.listening&&!c?.targeting)return;
  voiceHeld=false;voiceSource=null;
  if(typeof c?.cancel==='function'){try{c.cancel()}catch{}}
 }
 function haptic(side,pad,amount,ms,tag='evt',minGap=60){
  if(!pad)return;
  const now=performance.now();
  const bucket=hapticAt[side]||hapticAt.right;
  if(now-(bucket[tag]||0)<minGap)return;
  bucket[tag]=now;
  pulse(pad,amount,ms);
 }
 function setQuitHidden(hidden){
  const btn=typeof document!=='undefined'?document.getElementById('quitDemo'):null;
  if(btn)btn.style.display=hidden?'none':'';
 }
 function clearGestures({hideHands=true,resetConfirm=true,keepPrevious=false}={}){
  drag=null;grab=null;rGrip=null;brush=[];lastBrushCount=-1;
  ring.visible=false;aimRing.visible=false;rallyRing.visible=false;
  prevHover=null;over=null;previousKey=null;
  if(resetConfirm)confirm=0;
  if(hideHands){hands.left.reset();hands.right.reset();}
  if(!keepPrevious)previous={};
 }
 function latchAll(inputs){
  for(const side of ['left','right']){
   const cur=inputs?.[side];
   latched[side]=cur?{tr:!!cur.tr,gr:!!cur.gr,thumb:!!cur.thumb,a:!!cur.a,b:!!cur.b}:null;
  }
 }
 // 释放后再允许触发，避免切模式/断连重连/失焦恢复瞬间发生误触
 function filterLatched(side,cur){
  const lk=latched[side];
  if(!cur){latched[side]=null;return null;}
  if(!lk)return cur;
  let any=false;
  const out={...cur};
  for(const k of ['tr','gr','thumb','a','b']){
   if(lk[k]){
    if(cur[k]){out[k]=false;any=true;}
    else lk[k]=false;
   }
  }
  if(!any)latched[side]=null;
  return out;
 }
 function applyObservation(on,holdSource=previous){
  const next=!!on;
  const changed=next!==observing;
  observing=next;
  panel.group.visible=!observing;
  if(typeof document!=='undefined'&&document.body?.classList)document.body.classList.toggle('xr-observe',observing);
  setQuitHidden(preview&&observing);
  if(observing){
   // 隐藏面板时彻底清除未完成的圈选/集结/二次确认并锁定当前按住的按键
   cancelVoice();
   clearGestures({hideHands:true,resetConfirm:true,keepPrevious:true});
   if(changed)latchAll(holdSource);
  }else{
   if(changed){
    latchAll(holdSource);
    prevHover=null;over=null;previousKey=null;confirm=0;
   }
   lastPanel=-1e4;
  }
 }
 function toggleObservation(){
  if(!active||!preview)return false;
  applyObservation(!observing);
  if(!observing)label('已恢复面板与提示 · 按 H 观景',2.2);
  return observing;
 }
 function home(instant=false,holdSource=activeRaw){
  follow=null;familyFollow=null;
  // 按最短角路径回到默认朝向，避免大角度倒转或浮点累积跳动
  yaw=shortestAngle(yaw);
  tx=-.10;ty=.19;tz=1;
  recenter=true;
  clearGestures({hideHands:observing,resetConfirm:true,keepPrevious:true});
  if(!instant)latchAll(holdSource);
  if(!preview)applyObservation(false,holdSource);
  else panel.group.visible=!observing;
  label('沙盘已对准前方');
 }
 function focus(){
  follow=null;familyFollow=null;
  const id=selected.values().next().value,t=getTribe(),p=selected.size===1?t.people[id]:null;
  const pr=!p&&(t.projectPreview||t.projects?.at(-1))
  if(pr){tx=yaw+shortestAngle(pr.x-yaw);ty=clamp(pr.y,-1.47,1.47);tz=3.8;label('已聚焦 · '+pr.bp.name);return}
  const goalX=p?.x??-.11,goalY=p?.y??.35;
  tx=yaw+shortestAngle(goalX-yaw);ty=clamp(goalY,-1.47,1.47);tz=p?2.54:1.88;
  label(p?'已聚焦居民':'已聚焦村落');
 }
 function bindGlobalListeners(){
  unbindGlobalListeners();
  if(typeof window==='undefined')return;
  const onBlur=()=>{
   if(!active)return;
   cancelVoice();
   latchAll(rawPrev);
   clearGestures({hideHands:true,resetConfirm:true,keepPrevious:false});
   last=0;
  };
  const onDocVis=()=>{
   if(!active)return;
   if(typeof document!=='undefined'&&document.hidden)onBlur();
  };
  window.addEventListener('blur',onBlur);
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',onDocVis);
  windowListeners=()=>{
   window.removeEventListener('blur',onBlur);
   if(typeof document!=='undefined')document.removeEventListener('visibilitychange',onDocVis);
  };
 }
 function unbindGlobalListeners(){
  if(windowListeners){windowListeners();windowListeners=null;}
 }
 function unbindSessionListeners(){
  if(sessionListeners){sessionListeners();sessionListeners=null;}
 }
 function start(isPreview){
  preview=isPreview;active=true;oldBg=scene.background;scene.background=new T.Color('#071217');
  scene.add(rig);rig.add(globe);rig.position.set(0,0,0);rig.quaternion.identity();
  lens.position.set(0,0,0);lens.quaternion.identity();
  previous={};rawPrev={};activeRaw={};connected={left:false,right:false};latched={left:null,right:null};
  last=0;lastPanel=-1e4;confirm=0;safeOffsetZ=0;voiceHeld=false;voiceSource=null;lastCmdStatus='';lastCmdPanel=-1e4;
  heavyAt=-1e9;heavyForce=true;wasAccelerated=false;lastTribe=null;
  lastSelSig='';lastHoverKey=undefined;lastCountKey='';lastInteractKey='';lastFollowKey='';
  skyVisual=null;skyPrev=null;
  familyFollow=null;
  observing=false;applyObservation(false);
  home(true);
  if(getTribe()?.projectPreview||getTribe()?.projects?.some(p=>!p.completed))focus();
  // 首帧直接落位，避免刚进入 VR/预览 时出现镜头拉扯
  yaw=tx;pitch=ty;zoom=tz;
  fx.show(true);
  if(typeof document!=='undefined'&&document.body?.classList)document.body.classList.toggle('xr-demo',preview);
  bindGlobalListeners();
  if(preview)bindPreviewMouse();else unbindPreviewMouse();
  if(preview)label('空间预览 · 点击面板操作，H 观景，Esc 返回',5);
  else label('欢迎来到北境 · 右手扳机选择居民，左摇杆转动星球',5);
 }
 function leave(){
  if(!active)return;
  cancelVoice();
  if(panel.menuOpen)panel.altarAction('altarBack');
  if(panel.timeOpen)panel.timeAction?.('timeBack');
  unbindGlobalListeners();
  unbindSessionListeners();
  unbindPreviewMouse();
  clearGestures({hideHands:true,resetConfirm:true,keepPrevious:false});
  connected={left:false,right:false};latched={left:null,right:null};rawPrev={};activeRaw={};
  safeOffsetZ=0;last=0;follow=null;familyFollow=null;
  heavyForce=true;wasAccelerated=false;
  if(renderer?.shadowMap){renderer.shadowMap.autoUpdate=true;renderer.shadowMap.needsUpdate=true;}
  scene.add(globe);scene.remove(rig);scene.background=oldBg;
  globe.position.set(0,0,0);globe.scale.setScalar(1);
  observing=false;applyObservation(false);
  active=preview=false;fx.show(false);
  if(typeof document!=='undefined'&&document.body?.classList)document.body.classList.remove('xr-demo');
  hooks.end();
 }
 function exit(){if(session)session.end().catch(()=>{});else leave();}
 function actions(k){
  if(!k||k==='panel')return;
  if(panel.timeOpen&&k==='pause'){hooks.command('pause');lastPanel=-1e4;return}
  if(panel.timeOpen&&!isTimeKey(k))return;
  if(k==='time'||isTimeKey(k)){
   const res=panel.timeAction?.(k);
   if(res?.type==='jump'){
    hooks.command('jump',{amount:res.amount,unit:res.unit});
    label('时间跳跃 '+res.amount+(res.unit==='year'?' 年':' 天'),2.2);
   }else if(res?.type==='error')label(res.message||'无法跳跃',2.4);
   lastPanel=-1e4;
   return;
  }
  if(k==='home')home(false);
  else if(k==='warFocus'){
   const u=getTribe().warTarget();
   familyFollow=null;
   follow=u.kind==='boss'?u:null;
   tx=yaw+shortestAngle(u.x-yaw);ty=clamp(u.y,-1.47,1.47);tz=u.kind==='boss'?2.54:2.14;
   label('已聚焦 · '+u.name);
   fx.ping(u.x,u.y,'#ffb059');
  }else if(k==='exit'){
   if(preview||performance.now()<confirm){confirm=0;exit();}
   else{confirm=performance.now()+3300;label('再按一次「退出 VR」返回桌面',3.3);}
  }else if(k==='job3'&&!selected.size){
   follow=null;familyFollow=null;tx=yaw+shortestAngle(sites[3][0]-yaw);ty=clamp(sites[3][1],-1.47,1.47);tz=2.54;
   label(getTribe().society&&getTribe().level<3?'石祭台 · 选中族人后可引导献礼':'霜湾圣所 · 选中居民后可引导供奉');
  }else if(k==='focus')focus();
  else if(k==='altar'||k==='society'||k==='altarBack'||k==='altarPrev'||k==='altarNext'||/^altar(?:Row[0-2]|Tab[0-5])$/.test(k)){
   const res=panel.altarAction?.(k);
   if(res?.type==='rite'&&res.cmd)hooks.command('rite',res.cmd);
   else if(res?.type==='society'&&res.cmd)hooks.command('society',res.cmd);
   lastPanel=-1e4;
  }else hooks.command(k);
 }
 // Rebase on the user's actual viewing position and yaw. Neither head tilt nor normal movement drags the world.
 function align(){
  rig.position.copy(pose);
  const y=horizontalYaw(orientation,tmpV);
  if(y!==null)rig.rotation.set(0,y,0);
  recenter=false;
 }
 function controls(frame,ref){
  const pads={};
  if(!session?.inputSources)return pads;
  for(const input of session.inputSources){
   const side=input?.handedness;if(side!=='left'&&side!=='right')continue;
   if(pads[side]||input.targetRayMode!=='tracked-pointer'||!input.targetRaySpace)continue;
   const p=frame.getPose(input.targetRaySpace,ref);
   if(!p)continue;
   const v=p.transform.position,q=p.transform.orientation;
   if(!finite(v?.x)||!finite(v?.y)||!finite(v?.z)||!finite(q?.x)||!finite(q?.y)||!finite(q?.z)||!finite(q?.w))continue;
   tmpQ.set(q.x,q.y,q.z,q.w);
   if(tmpQ.lengthSq()<1e-6)continue;
   tmpQ.normalize();
   const dir=new V(0,0,-1).applyQuaternion(tmpQ).normalize();
   const ray=new T.Ray(new V(v.x,v.y,v.z),dir);
   const pad=input.gamepad;
   const btns=pad?.buttons||[];
   const was=rawPrev[side]||{};
   const trRaw=analogPressed(btns[0],!!was.trRaw);
   const grRaw=analogPressed(btns[1],!!was.grRaw);
   const a=pad?.axes||[],s=a.length>=4?2:0;
   const [sx,sy]=radialStick(a[s],a[s+1],side==='right'?.16:.15,1.55);
   pads[side]={
    ray,pad,source:input,
    tr:trRaw,
    gr:grRaw,
    trRaw,
    grRaw,
    thumb:safeBtn(btns[3]),
    a:safeBtn(btns[4]),
    b:safeBtn(btns[5]),
    x:sx,y:sy
   };
  }
  return pads;
 }
 function reach(ray,points,radius){
  localRay.copy(ray).applyMatrix4(inverse);
  if(localRay.direction.lengthSq()<1e-6)return null;
  // 若手柄伸入星球内部，忽略内壁穿透命中以免误选背面
  if(localRay.origin.lengthSq()<=1.014*1.014)return null;
  localRay.direction.normalize();
  const v=localRay.intersectSphere(tmpSphere,localTarget);
  const sphereDist=v?v.distanceTo(localRay.origin):Infinity;
  const baseLimit=clamp(.012+.007/Math.max(.2,radius),.016,.034);
  const baseLimitSq=baseLimit*baseLimit;
  let best=null,bestScore=Infinity;
  for(let i=0;i<points.length;i++){
   const p=points[i];if(!p)continue;
   // 排除射线后方及被星球前表面遮挡的远侧居民，保证选点与视线一致
   tmpV.subVectors(p,localRay.origin);
   const along=tmpV.dot(localRay.direction);
   if(along<=0)continue;
   if(v&&along>sphereDist+.045)continue;
   const ds=localRay.distanceSqToPoint(p);
   const maxAllowed=baseLimitSq*(i===prevHover?1.22:1);
   if(ds<maxAllowed){
    const score=ds*(i===prevHover?.78:1);
    if(score<bestScore){best=i;bestScore=score;}
   }
  }
  const hasPoint=best!==null?points[best]:v;
  if(!hasPoint)return null;
  const pt=tmpN.copy(hasPoint).normalize().clone();
  tmpV2.copy(hasPoint).applyMatrix4(globe.matrixWorld);
  const size=tmpV2.distanceTo(ray.origin);
  return {id:best,n:pt,distance:size,site:[Math.atan2(pt.x,pt.z),Math.asin(clamp(pt.y,-1,1)),elevation(pt)]};
 }
 function placeSurfaceRing(mesh,n,scaleRad,lift=1.028){
  mesh.visible=true;
  mesh.position.copy(n).multiplyScalar(lift);
  mesh.scale.setScalar(scaleRad);
  mesh.quaternion.setFromUnitVectors(normal,n);
 }
 function sweep(side,h,points,held,addHeld,prev,dt,pad,zoomVal){
  if(held&&!prev&&h){
   drag={side,anchor:h.n.clone(),id:h.id,add:!!addHeld,r:0,lastN:h.n.clone()};
   brush=[];lastBrushCount=-1;
   haptic(side,pad,.18,18,'pickStart',55);
  }
  if(drag&&held&&h){
   drag.lastN.copy(h.n);
   const d=drag.anchor.angleTo(h.n);
   // 按缩放比例自适应点按/圈选阈值，防止远景轻扣扳机误开圈选，同时近景灵敏跟手
   const dragEnter=clamp(.068/Math.pow(zoomVal,.48),.040,.072);
   if(d>=dragEnter||drag.r){
    drag.r=clamp(d,.042,.92);
    const c=Math.cos(drag.r),s=Math.sin(drag.r);
    ring.visible=true;
    ring.position.copy(drag.anchor).multiplyScalar(1.034*c);
    ring.scale.setScalar(Math.max(.001,s*1.034));
    ring.quaternion.setFromUnitVectors(normal,drag.anchor);
    brush=[];
    for(let i=0;i<points.length;i++){
     const p=points[i];if(!p)continue;
     const l2=p.lengthSq();if(l2<1e-6)continue;
     if(p.dot(drag.anchor)/Math.sqrt(l2)>=c)brush.push(i);
    }
    ringFill.material.opacity=brush.length?.11:.05;
    ring.material.color.setHex(brush.length?0xe5c882:0x9aa4a0);
    if(brush.length!==lastBrushCount){
     if(lastBrushCount>=0)haptic(side,pad,.07,10,'brushTick',90);
     lastBrushCount=brush.length;
    }
    label('圈选 '+brush.length+' 人 · 松开右扳机确认',.25);
   }
  }
  if(drag&&!held){
   const list=drag.r?brush:(drag.id===null?[]:[drag.id]);
   const additive=drag.add||!!addHeld;
   onPick(list,additive);
   if(!active)return;
   if(drag.r&&!brush.length&&additive){
    label(selected.size?'圈选内无居民 · 保留当前 '+selected.size+' 人':'未圈选到居民');
   }else{
    label(selected.size?'已选 '+selected.size+' 人 · 右握把集结或在右侧派工':'已取消选择');
   }
   haptic(side,pad,selected.size?.22:.10,selected.size?22:14,'pickEnd',50);
   drag=null;brush=[];lastBrushCount=-1;ring.visible=false;
  }
 }
 // 物理头部位移近看时，只在 YZ 平面轻柔推离地球，保持臂仪星环同心对齐且绝不穿入头部
 function clampHeadClearance(radius,dt){
  rigInvQ.copy(rig.quaternion).invert();
  headRig.copy(pose).sub(rig.position).applyQuaternion(rigInvQ);
  const dx=headRig.x-globeBasePos.x, dy=headRig.y-globeBasePos.y;
  const minDist=radius*1.12+.24;
  const hardDist=radius*1.06+.14;
  let desiredOffset=0;
  if(dx*dx+dy*dy<minDist*minDist){
   const reqZ=headRig.z-Math.sqrt(Math.max(0,minDist*minDist-dx*dx-dy*dy));
   if(headRig.z>=globeBasePos.z-.08&&reqZ<globeBasePos.z){
    desiredOffset=reqZ-globeBasePos.z;
   }
  }
  const k=1-Math.exp(-dt*10);
  safeOffsetZ+=(desiredOffset-safeOffsetZ)*k;
  let finalZ=globeBasePos.z+safeOffsetZ;
  if(dx*dx+dy*dy<hardDist*hardDist&&headRig.z>=globeBasePos.z-.08){
   const hardZ=headRig.z-Math.sqrt(Math.max(0,hardDist*hardDist-dx*dx-dy*dy));
   if(finalZ>hardZ){finalZ=hardZ;safeOffsetZ=finalZ-globeBasePos.z;}
  }
  return finalZ;
 }
 function liveResident(t,p){return !!p&&Number.isInteger(p.i)&&t?.people?.[p.i]===p}
 function reindex(map){
  drag=null;brush=[];lastBrushCount=-1;ring.visible=false;
  if(rGrip){rGrip.cancelled=true;rallyRing.visible=false;}
  prevHover=null;previousKey=null;over=null;
  const t=getTribe();
  if(follow&&!t?.war?.units?.includes(follow)&&!((follow.outing||follow.errand)&&liveResident(t,follow)))follow=null;
  if(familyFollow&&!resolveFamilyFollow(t,familyFollow))familyFollow=null;
 }
 function resolveFamilyFollow(t,life){
  if(!life||!t)return null;
  const child=t.family?.children?.find(c=>c===life||(life.id!=null&&c?.id===life.id));
  if(child){
   const pos=childPosition(t,child);
   return finite(pos?.x)&&finite(pos?.y)?{child,pos}:null;
  }
  for(const p of t.people||[]){
   if(p?.life===life||(life.id!=null&&p?.life?.id===life.id)){
    return finite(p.x)&&finite(p.y)?{person:p,pos:{x:p.x,y:p.y}}:null;
   }
  }
  return null;
 }
 function frame(clock,xrFrame){
  if(!active)return;
  const dt=last===0?1/72:clamp((clock-last)*.001,.001,.056);
  last=clock;
  const t=getTribe();
  let rawInputs={};
  if(preview){
   lens.aspect=innerWidth/innerHeight;
   lens.fov=Math.max(68,2*Math.atan(1.1/lens.aspect)*180/Math.PI);
   lens.updateProjectionMatrix();
   lens.position.set(0,.02,.08);lens.rotation.set(-.158,0,0);
   pose.set(0,0,0);orientation.identity();
  }else{
   if(!xrFrame||!session)return;
   // 失焦/系统菜单打开时冻结交互与输入，防止残留按住或误下令
   if(session.visibilityState&&session.visibilityState!=='visible'){
    cancelVoice();
    latchAll(rawPrev);
    clearGestures({hideHands:true,resetConfirm:true,keepPrevious:false});
    last=0;
    return;
   }
   const space=renderer.xr.getReferenceSpace();
   const p=space?xrFrame.getViewerPose(space):null;
   if(!p){
    cancelVoice();
    latchAll(rawPrev);
    clearGestures({hideHands:true,resetConfirm:false,keepPrevious:false});
    return;
   }
   const v=p.transform.position,q=p.transform.orientation;
   pose.set(v.x,v.y,v.z);orientation.set(q.x,q.y,q.z,q.w);
   rawInputs=controls(xrFrame,space);
  }
  activeRaw=rawInputs;

  // 手柄断连/重连追踪：重连瞬间锁定当前按住键，断连瞬间立刻取消残留手势
  const inputs={};
  for(const side of ['left','right']){
   const cur=rawInputs[side]||null;
   const wasConnected=connected[side];
   if(cur&&!wasConnected){
    connected[side]=true;
    if(cur.tr||cur.gr||cur.thumb||cur.a||cur.b)latched[side]={tr:!!cur.tr,gr:!!cur.gr,thumb:!!cur.thumb,a:!!cur.a,b:!!cur.b};
   }else if(!cur&&wasConnected){
    connected[side]=false;
    latched[side]=null;
    if(drag?.side===side){drag=null;brush=[];lastBrushCount=-1;ring.visible=false;}
    if(side==='left')grab=null;
    if(side==='right'){rGrip=null;rallyRing.visible=false;cancelVoice();}
    if(side==='right'||!rawInputs.right){prevHover=null;over=null;previousKey=null;aimRing.visible=false;confirm=0;}
   }
   const filtered=filterLatched(side,cur);
   if(filtered)inputs[side]=filtered;
  }

  const l=inputs.left||{},r=inputs.right||{},pl=previous.left||{},pr=previous.right||{};
  const timeModal=!!panel.timeOpen;
  const cmd=commands(),cmdPending=!!cmd?.pending;
  const protectedInput=!!(cmd?.targeting||cmd?.listening||voiceHeld)
  let aimLabel=''
  const confirmPressed=r.a&&!pr.a&&!observing;
  const cancelPressed=r.b&&!pr.b&&!observing;

  // 按左摇杆隐藏/恢复面板，Y 复位并恢复面板（VR）
  if(l.thumb&&!pl.thumb){applyObservation(!observing,rawInputs);haptic('left',l.pad,.22,24,'obs',180);}

  // 右手摇杆按钮（按钮3）按住录音，松开提交；断连/切出时由上方逻辑取消
  if(voiceHeld&&voiceSource&&r.source&&r.source!==voiceSource)cancelVoice();
  const startVoice=!observing&&!timeModal&&r.thumb&&!pr.thumb&&!protectedInput&&!cancelPressed
  if(cancelPressed&&(voiceHeld||cmd?.listening))cancelVoice()
  else if((!r.thumb||!inputs.right)&&voiceHeld)releaseVoice();
  const shield=protectedInput||startVoice
  if(shield){drag=null;brush=[];lastBrushCount=-1;ring.visible=false;rGrip=null;}

  if(l.b&&!pl.b){home(false,rawInputs);haptic('left',l.pad,.20,22,'home',150);}
  if(l.a&&!pl.a&&!observing){actions('pause');haptic('left',l.pad,.18,20,'pause',120);}
  if(cmdPending){
   if(!timeModal&&!observing&&!voiceHeld&&Math.abs(r.x||0)>.72&&Math.abs(pr.x||0)<=.72&&t.projectPreview){
    cmd.cycleSize?.(r.x)
    haptic('right',r.pad,.20,22,'size',160)
   }
   // 待确认时 A 优先确认、B 优先取消，并消费按键避免触发聚焦/暂停/清选/复位
   if(confirmPressed&&!timeModal&&!cancelPressed&&!cmd.aiming&&!cmd.listening){
    if(typeof cmd?.confirm==='function'){try{cmd.confirm()}catch{}}
    haptic(r.pad?'right':'left',r.pad||l.pad,.28,28,'confirm',120);
   }else if(cancelPressed&&!timeModal){
    if(typeof cmd?.cancel==='function'){try{cmd.cancel()}catch{}}
    haptic(r.pad?'right':'left',r.pad||l.pad,.22,22,'cancel',120);
   }
  }else{
   if(!shield&&r.a&&!pr.a&&!observing&&!timeModal){focus();haptic('right',r.pad,.18,20,'focus',120);}
   if(!shield&&r.b&&!pr.b){
    drag=null;brush=[];lastBrushCount=-1;ring.visible=false;
    if(rGrip){rGrip.cancelled=true;rallyRing.visible=false;}
    if(!observing&&!timeModal){actions('clear');haptic('right',r.pad,.16,18,'clear',100);}
   }
  }

  if(recenter)align();
  const followCancel=Math.abs(l.x||0)>0||Math.abs(l.y||0)>0||l.gr||(!cmdPending&&r.b);
  if(follow&&(followCancel||follow.dead||follow.retreat||(!t.war?.units?.includes(follow)&&!((follow.outing||follow.errand)&&liveResident(t,follow)))))follow=null;
  if(familyFollow){
   const hit=followCancel?null:resolveFamilyFollow(t,familyFollow);
   if(!hit||(hit.person&&(hit.person.dead||hit.person.retreat)))familyFollow=null;
   else{tx=yaw+shortestAngle(hit.pos.x-yaw);ty=clamp(hit.pos.y,-1.47,1.47);}
  }
  if(follow){tx=yaw+shortestAngle(follow.x-yaw);ty=clamp(follow.y,-1.47,1.47);}

  const factor=dt*1.2/Math.pow(Math.max(.72,zoom),.68);
  tx+=(l.x||0)*factor;ty=clamp(ty-(l.y||0)*factor,-1.47,1.47);
  if(!voiceHeld&&!startVoice)tz=clamp(tz*Math.exp(-(r.y||0)*dt*1.05),.72,4.1);

  // 左握把抓转（球面方位角/仰角防翻转）+ 双握把缩放（缩放期间冻结单手旋转并重基，消除漂移）
  const twoHand=!!(l.gr&&l.ray&&r.gr&&r.ray);
  if(l.gr&&l.ray){
   rigInvQ.copy(rig.quaternion).invert();
   tmpV.copy(l.ray.direction).applyQuaternion(rigInvQ).normalize();
   const az=Math.atan2(tmpV.x,-tmpV.z);
   const el=Math.asin(clamp(tmpV.y,-1,1));
   if(!grab){
    grab={az,el,x:tx,y:ty,z:tz,refZoom:Math.max(.72,tz),gap:0,scaling:false};
    haptic('left',l.pad,.14,18,'grab',120);
   }
   if(twoHand){
    // 双手缩放开始瞬间重基，冻结旋转只做纯粹缩放，避免两手拉扯导致星球漂移
    const d=l.ray.origin.distanceTo(r.ray.origin);
    if(!grab.scaling){
     grab.scaling=true;
     grab.gap=Math.max(.10,d);
     grab.z=tz;
     grab.x=tx;grab.y=ty;grab.az=az;grab.el=el;
     haptic('left',l.pad,.16,18,'scale',140);
     haptic('right',r.pad,.16,18,'scale',140);
    }else if(finite(d)&&d>.04){
     const nextZ=clamp(grab.z*d/grab.gap,.72,4.1);
     // 到达缩放边界时自动重基，反向回拉无死区
     if((nextZ===.72||nextZ===4.1)&&nextZ!==tz){grab.gap=Math.max(.10,d);grab.z=nextZ;}
     tz=nextZ;
    }
    // 同步抑制右握把集结触发
    if(rGrip)rGrip.chorded=true;
   }else{
    if(grab.scaling){
     grab.scaling=false;grab.gap=0;
     grab.az=az;grab.el=el;grab.x=tx;grab.y=ty;grab.refZoom=Math.max(.72,tz);
    }
    const sens=1.42/grab.refZoom;
    tx=grab.x+shortestAngle(grab.az-az)*sens;
    ty=clamp(grab.y+(el-grab.el)*sens,-1.47,1.47);
   }
  }else grab=null;

  // 缓动收敛无过冲；仅平滑地球自身变换，星海保持稳定避免眩晕
  const blend=1-Math.exp(-dt*(grab?16:10.5));
  yaw+=shortestAngle(tx-yaw)*blend;
  pitch+=(ty-pitch)*blend;
  zoom+=(tz-zoom)*blend;
  if(!grab&&Math.abs(tx)>Math.PI*2){tx=shortestAngle(tx);yaw=shortestAngle(yaw);}

  const radius=.41*zoom;
  const close=T.MathUtils.smoothstep(zoom,1.05,2.54),tilt=.705*close;
  globeBasePos.set(
   0,
   -.16+.065*close-radius*Math.sin(tilt),
   -1.23-(radius-.41)*.78+.65*radius*(1-Math.cos(tilt))
  );
  const safeZ=preview?globeBasePos.z:clampHeadClearance(radius,dt);
  globe.position.set(0,globeBasePos.y,safeZ);
  globe.scale.setScalar(radius);globe.rotation.set(pitch-tilt,-yaw,0,'XYZ');
  rig.updateMatrixWorld(true);inverse.copy(globe.matrixWorld).invert();localEye.copy(pose).applyMatrix4(inverse);
  terrain(t.time,t.level,t.pending,t,clock);
  const points=crowd.projectXR(t,localEye,zoom);

  hands.left.group.visible=false;hands.right.group.visible=false;
  aimRing.visible=false;rallyRing.visible=false;

  let key=null,h=null;
  const padSide=r.ray?'right':l.ray?'left':null;
  const pad=padSide?inputs[padSide]:null;
  const old=padSide?(previous[padSide]||{}):{};

  if(observing){
   // 自由观测模式：屏蔽所有面板按钮、圈选与集结误触，保持视野与射线完全干净
   if(drag){drag=null;brush=[];lastBrushCount=-1;ring.visible=false;}
   rGrip=null;prevHover=null;
  }else if(pad&&pad.ray){
   const card=panel.hit(pad.ray);
   h=timeModal?null:reach(pad.ray,points,radius);
   if(timeModal&&drag){drag=null;brush=[];lastBrushCount=-1;ring.visible=false;}
   if(timeModal)rGrip=null;
   if(card&&!drag){key=card.key;h=null;}

   const dist=key?card.distance:h?h.distance:1.46;
   const hoverBtn=!!(key&&key!=='panel');
   const hoverRes=!!(!key&&h&&h.id!==null);

   // 轻量级悬停触觉反馈（进出边界防抖）
   if(hoverBtn&&key!==previousKey)haptic(padSide,pad.pad,.09,12,'hoverBtn',75);
   if(hoverRes&&!drag&&h.id!==prevHover)haptic(padSide,pad.pad,.11,14,'hoverRes',85);

   // 若正在拖动圈选，或右手正在握把抓放缩放，严格隔离扳机与握把冲突
   const triggerActive=!!pad.tr;
   const gripActive=!!pad.gr;
   const sameHandChord=triggerActive&&gripActive;

   // 右手扳机：仅在未处于抓转/双握缩放/同手双键刚按下时响应面板与圈选
   if(startVoice&&padSide==='right'&&typeof cmd?.hold==='function'){
    try{
     if(cmd.hold(graceTarget(t,h))!==false){
      voiceHeld=true;voiceSource=r.source||null
      haptic('right',r.pad,.14,16,'voice',160)
     }
    }catch{}
   }
   if(cmd?.aiming&&padSide==='right'&&!timeModal&&!grab&&!key){
    const target=graceTarget(t,h),hint=inspectGrace(t,target)
    aimLabel=hint.msg+' · '+(hint.ok?'右扳机锁定 · ':'')+'B 取消'
    if(triggerActive&&!old.tr&&!gripActive&&!cancelPressed){
     if(hint.ok)cmd.proposeGrace(target)
     else label(hint.msg,1.5)
     haptic('right',pad.pad,hint.ok?.28:.08,30,'target',90)
    }
   }
   const canTriggerAction=!shield&&!grab&&(padSide!=='right'||!rGrip||drag);
   if(canTriggerAction&&triggerActive&&!old.tr&&key&&!sameHandChord){
    actions(key);
    haptic(padSide,pad.pad,key==='exit'?.28:.24,key==='exit'?32:24,'click',65);
    if(!active)return;
   }
   if(!shield&&padSide==='right'&&!timeModal){
    // 若同时按住左握把/右扳机，则把右握把标记为组合手势，松开绝不误下集结令
    if(gripActive&&!old.gr&&!grab){
     rGrip={
      site:h?h.site:null,
      n:h?h.n.clone():null,
      chorded:!!(twoHand||l.gr||triggerActive||drag||key||sameHandChord),
      cancelled:false,
      at:clock
     };
     if(!rGrip.chorded&&h)haptic('right',pad.pad,.14,16,'rallyArm',90);
    }
    if(rGrip){
     if(twoHand||l.gr||grab||drag||triggerActive||sameHandChord)rGrip.chorded=true;
     if(!rGrip.chorded&&!rGrip.cancelled&&h&&!key){
      // 若起始瞄准在陆地外滑入陆地，允许在按住期间温和锁定可见预览点
      if(!rGrip.n||rGrip.n.angleTo(h.n)>.08){rGrip.n=h.n.clone();rGrip.site=h.site;}
     }
     if(gripActive&&!rGrip.chorded&&!rGrip.cancelled&&rGrip.n){
      const s=rGrip.site;
      const validRally=selected.size>0&&!!s&&s[2]>=.045&&s[0]>=-1.23&&s[0]<=1.05&&s[1]>=-.28&&s[1]<=1.20;
      placeSurfaceRing(rallyRing,rGrip.n,.032+.006*Math.sin(clock*.01)/Math.max(.8,zoom),1.030);
      rallyRing.material.color.setHex(validRally?0x7ec2b8:0xb59c72);
      rallyRing.material.opacity=validRally?.72+.16*Math.sin(clock*.01):.46;
     }
     if(!gripActive){
      if(!rGrip.chorded&&!rGrip.cancelled&&rGrip.site){
       onGo(rGrip.site);
       haptic('right',pad.pad,.40,48,'rallyGo',120);
       if(!active)return;
      }
      rGrip=null;rallyRing.visible=false;
     }
    }
   }

   // 圈选与点选：仅允许未锁定在按钮上且不在单/双手抓转状态；圈选一旦开始须由发起手完成
   if(!shield&&!timeModal&&(!key||drag)&&(!grab||drag)){
    const allowSweep=!sameHandChord||!!drag;
    if(allowSweep){
     sweep(padSide,h,points,triggerActive,padSide==='right'?!!l.tr:false,!!old.tr,dt,pad.pad,zoom);
     if(!active)return;
    }
   }else{
    prevHover=null;
   }

   // 无圈选时更新悬停对象（避免圈选中误改右侧居民详情卡）
   if(!drag){
    if(key)prevHover=null;
    else prevHover=h?h.id:null;
   }

   // 计算视觉瞄准状态与贴地准星环
   let aimMode='idle';
   if(drag&&drag.r)aimMode='lasso';
   else if(rGrip&&!rGrip.chorded&&!rGrip.cancelled&&rGrip.n)aimMode='rally';
   else if(grab&&padSide==='left')aimMode='grab';
   else if(hoverBtn)aimMode='button';
   else if(key==='panel')aimMode='panel-bg';
   else if(hoverRes)aimMode='resident';
   else if(h)aimMode='surface';

   hands[padSide].point(pad.ray,dist,aimMode,dt,clock);

   if(h&&!drag&&!(rGrip&&!rGrip.chorded&&!rGrip.cancelled&&rGrip.n)){
    if(hoverRes){
     const rs=clamp(.024+.010/Math.max(.35,radius),.026,.048)*(.96+.08*Math.sin(clock*.008));
     placeSurfaceRing(aimRing,h.n,rs,1.028);
     aimRing.material.color.setHex(0xf2e2b6);aimRing.material.opacity=.88;
    }else{
     const rs=clamp(.015+.006/Math.max(.35,radius),.017,.030);
     placeSurfaceRing(aimRing,h.n,rs,1.026);
     aimRing.material.color.setHex(0xc8ab72);aimRing.material.opacity=.46;
    }
   }

   if(cmd?.aiming&&aimRing.visible&&h){
    const hint=inspectGrace(t,graceTarget(t,h))
    if(hint.ok){
     const c=Math.cos(hint.y)
     tmpN.set(c*Math.sin(hint.x),Math.sin(hint.y),c*Math.cos(hint.x))
     placeSurfaceRing(aimRing,tmpN,.047+.004*Math.sin(clock*.006),1.034)
    }
    aimRing.material.color.setHex(hint.ok?0x86ffe5:0xe5a975);aimRing.material.opacity=.95
   }
   // 次要左手柄保持轻量锚定视觉，不抢右手焦点
   if(padSide==='right'&&l.ray){
    const loc=panel.hit(l.ray);
    hands.left.point(l.ray,loc?.distance??1.4,grab?'grab':'secondary',dt,clock);
   }
  }else{
   drag=null;brush=[];lastBrushCount=-1;ring.visible=false;rGrip=null;prevHover=null;
  }

  // 预览模式：鼠标射线直接指向面板，与手柄共用命中区域和点击动作
  let mouseKey=null;
  if(preview&&!observing&&mouse.inside&&!drag){
   const mc=panel.hit(mouseRay());
   if(mc&&mc.key&&mc.key!=='panel'){mouseKey=mc.key;key=mouseKey;h=null;}
   if(cmd?.aiming&&!mc){
    const target=graceTarget(t,reach(previewRay,points,radius))
    const hint=inspectGrace(t,target)
    aimLabel=hint.msg+' · '+(hint.ok?'单击锁定 · ':'')+'B 取消'
    if(mouse.queued&&hint.ok)cmd.proposeGrace(target)
   }
  }
  if(mouse.queued){
   mouse.queued=false;
   if(mouseKey&&!observing&&!shield){actions(mouseKey);if(!active)return;}
  }

  if(!observing&&cmd?.lock){
   const hint=inspectGrace(t,cmd.lock)
   if(finite(hint.x)&&finite(hint.y)){
    const c=Math.cos(hint.y)
    tmpN.set(c*Math.sin(hint.x),Math.sin(hint.y),c*Math.cos(hint.x))
    placeSurfaceRing(aimRing,tmpN,.045+.003*Math.sin(clock*.005),1.034)
    aimRing.material.color.setHex(hint.ok?0xffdc83:0xcf9560)
    aimRing.material.opacity=.94
   }
  }
  previous=inputs;
  rawPrev=rawInputs;
  const cmdStatus=observing?'':cmd?.aiming&&aimLabel?aimLabel:String(cmd?.status||'').trim();
  const cmdChanged=cmdStatus!==lastCmdStatus;
  const cmdDue=cmdChanged&&clock-lastCmdPanel>=160;
  if(clock-lastPanel>=99||previousKey!==key||over!==prevHover||cmdDue){
   const ai=hooks.ai();
   panel.update(t,selected,hooks.speed(),observing?null:key,performance.now()<deadline?notice:'',observing?null:prevHover,ai,cmdStatus);
   lastPanel=clock;previousKey=key;over=prevHover;
   if(cmdChanged){lastCmdStatus=cmdStatus;lastCmdPanel=clock;}
  }
  // 高速时间按人数分级降低 crowd.draw 与阴影刷新，逐帧输入/投影/双眼渲染保持不变
  const timeline=t.timeline;
  const accelerated=Number(timeline?.speed)>=100||!!timeline?.jumping;
  const peopleCount=Array.isArray(t.people)?t.people.length:0;
  const totalCount=finite(Number(t.count))?Number(t.count):peopleCount;
  let selH1=0,selH2=0;
  if(selected)for(const id of selected){const n=Number(id)||0;selH1=(selH1+Math.imul(n+1,2654435761))|0;selH2=(selH2^Math.imul(n+17,1597334677))|0;}
  const selSig=(selected?.size||0)+':'+selH1+':'+selH2;
  const hoverKey=observing?'obs':String(prevHover);
  const countKey=peopleCount+':'+totalCount;
  const interactKey=(grab?'g':'-')+(rGrip?'r':'-')+(drag?'d':'-');
  let followKey='-';
  if(follow)followKey='f:'+(follow.i??follow.kind??'')+':'+Math.round((Number(follow.x)||0)*24)+':'+Math.round((Number(follow.y)||0)*24);
  else if(familyFollow){
   const fid=typeof familyFollow==='object'?(familyFollow.id??familyFollow.name??''):familyFollow;
   followKey='m:'+fid+':'+Math.round(tx*24)+':'+Math.round(ty*24);
  }
  if(accelerated&&!wasAccelerated)heavyForce=true;
  if(t!==lastTribe||selSig!==lastSelSig||hoverKey!==lastHoverKey||countKey!==lastCountKey||interactKey!==lastInteractKey||followKey!==lastFollowKey)heavyForce=true;
  lastTribe=t;lastSelSig=selSig;lastHoverKey=hoverKey;lastCountKey=countKey;lastInteractKey=interactKey;lastFollowKey=followKey;
  const interval=peopleCount>360?50:peopleCount>180?40:33;
  const drawCrowd=!accelerated||heavyForce||clock<heavyAt||clock-heavyAt>=interval;
  const shadows=renderer?.shadowMap;
  if(shadows){shadows.autoUpdate=false;shadows.needsUpdate=!!drawCrowd;}
  if(drawCrowd){
   heavyAt=clock;heavyForce=false;
   crowd.draw(t,selected,observing?null:prevHover,clock,dt);
  }
  wasAccelerated=accelerated;

  // 天空使用平滑视觉时钟，最高 10× 以防高速时闪烁；真实 t.time 保持不变
  const simTime=Number(t.time);
  if(skyVisual===null||!Number.isFinite(skyVisual)){
   skyVisual=Number.isFinite(simTime)?simTime:0;
  }else if(Number.isFinite(simTime)&&skyPrev!==null&&simTime<skyPrev-1e-6){
   skyVisual=simTime;
  }else{
   const sp=Number(timeline?.speed);
   const rate=accelerated?10:(Number.isFinite(sp)?clamp(sp,0,10):1);
   skyVisual+=dt*rate;
  }
  if(Number.isFinite(simTime))skyPrev=simTime;
  sky.update(skyVisual,radius,globe.position);
  fx.draw(t,clock);
  renderer.render(scene,lens);
 }
 return {
  async enter(s){
   session=s;renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local');
   renderer.xr.setFramebufferScaleFactor(1);
   try{
    await renderer.xr.setSession(s);renderer.xr.setFoveation(.1);
    const onVis=()=>{
     if(!session)return;
     if(session.visibilityState!=='visible'){
      cancelVoice();
      latchAll(rawPrev);
      clearGestures({hideHands:true,resetConfirm:true,keepPrevious:false});
      last=0;
     }else{
      last=0;
     }
    };
    const onInputs=()=>{
     // 输入源变化时立即校验在手势中的控制器是否仍存在，避免残留
     const liveSides=new Set();let rightSource=null;
     for(const src of session?.inputSources||[]){if(src?.handedness==='left'||src?.handedness==='right')liveSides.add(src.handedness);if(src?.handedness==='right')rightSource=src;}
     if(voiceHeld&&(!rightSource||(voiceSource&&rightSource!==voiceSource)))cancelVoice();
     if(drag&&!liveSides.has(drag.side)){drag=null;brush=[];lastBrushCount=-1;ring.visible=false;}
     if(!liveSides.has('left')){grab=null;connected.left=false;latched.left=null;}
     if(!liveSides.has('right')){rGrip=null;rallyRing.visible=false;connected.right=false;latched.right=null;cancelVoice();}
    };
    const onEnd=()=>{
     renderer.xr.removeEventListener('sessionend',onEnd);
     unbindSessionListeners();
     session=null;renderer.xr.enabled=false;leave();
    };
    session.addEventListener('visibilitychange',onVis);
    session.addEventListener('inputsourceschange',onInputs);
    renderer.xr.addEventListener('sessionend',onEnd);
    sessionListeners=()=>{
     try{session?.removeEventListener('visibilitychange',onVis);}catch{}
     try{session?.removeEventListener('inputsourceschange',onInputs);}catch{}
    };
    start(false);
   }catch(e){
    unbindSessionListeners();
    renderer.xr.enabled=false;session=null;
    await s.end().catch(()=>{});throw e;
   }
  },
  preview:()=>start(true),
  previewFocus(key){
   if(!preview)return;
   const cmd=commands()
   if(cmd?.pending&&['a','b'].includes(key))return key==='b'?cmd.cancel():cmd.confirm()
   if(key==='t'){follow=null;familyFollow=null;tx=yaw+shortestAngle(sites[3][0]-yaw);ty=clamp(sites[3][1],-1.47,1.47);tz=2.54;label(getTribe().society&&getTribe().level<3?'石祭台':'霜湾圣所');}
   else if(key==='b')actions('warFocus');
   else if(key==='f')home(false);
  },
  get resident(){return follow},
  followResident(p){
   if(!p?.outing&&!p?.errand)return false;
   if(panel.menuOpen)panel.altarAction('altarBack');
   familyFollow=null;follow=p;tz=3.8;return true
  },
  followFamily(life){
   if(!active||!life)return false;
   if(!resolveFamilyFollow(getTribe(),life))return false;
   if(panel.menuOpen)panel.altarAction('altarBack');
   follow=null;familyFollow=life;tz=3.8;
   label('跟随 · '+(life.name||'族人'),2.2);
   return true;
  },
  focusSite(x,y){
   if(!finite(x)||!finite(y))return false;
   follow=null;familyFollow=null;
   tx=yaw+shortestAngle(x-yaw);
   ty=clamp(y,-1.47,1.47);
   tz=3.8;
   return true;
  },
  reindex,toggleObservation,exit,frame,label,ping:fx.ping,
  get active(){return active;},
  get demo(){return preview;},
  get observing(){return observing;}
 };
}
