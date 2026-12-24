import * as T from 'three';
import {rng,clamp} from './sim.js';
import {coord,basis,elevation} from './land.js';
import {TAKEOFF,LAND} from './beastCombat.js';

const V=T.Vector3,pi=Math.PI,tau=pi*2,{cos,sin,max,min,sqrt,hypot}=Math;
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
const SMITE_R=0.17;
const _n=new V();

function groundR(x,y){
 const cy=cos(y);
 const h=elevation(_n.set(sin(x)*cy,sin(y),cos(x)*cy));
 const u=clamp((h+.016)/.047,0,1);
 return .9875+.023*u*u*(3-2*u);
}

// 贴合星球曲面的古铜蚀纹雷击落点（精确 0.17 命中范围，克制暗青铜风暴感，无霓虹大光圈）
function seal(parent,high){
 const geo=new T.RingGeometry(0,high?.095:.205,72,high?1:8).rotateX(-pi/2);
 if(!high){
  const pos=geo.attributes.position;
  // 紧贴地表（约 1.0135，消除原先 1.026 悬空漂浮）
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),z=pos.getZ(i);
   pos.setY(i,sqrt(max(.01,1.0138*1.0138-x*x-z*z)));
  }
 }
 const uniforms={life:{value:0},top:{value:high?1:0}};
 const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
  vertexShader:`varying vec2 p;
  void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
  varying vec2 p;uniform float life;uniform float top;
  float stroke(float d,float w,float aa){return 1.-smoothstep(w,w+aa,abs(d));}
  void main(){
   float a=atan(p.y,p.x+.00001)+life*(top-.42)*.48;
   float x=length(p);
   float aa=clamp(fwidth(x),.00045,.006);
   float r=mix(.17,.068,top)*(.92+.08*smoothstep(0.,.14,life));
   float fadeOut=1.-smoothstep(.26,mix(1.32,.72,top),life);
   float hold=smoothstep(0.,.07,life)*fadeOut;
   // 分段雷蚀刻度弧，清楚标示 0.17 真实雷击范围但不做刺眼连续大圆环
   float seg=smoothstep(-.22,.48,sin(6.*(a-.10*life)));
   float rim=stroke(x-r,.0016,aa)*(.26+.74*seg);
   float tick=stroke(sin(a*16.)*x*.052,.0011,aa*.8)*stroke(x-r*1.03,.0045,aa);
   // 瞬时冲击微尘扩散波（很快衰减并被角度噪点打散）
   float f=clamp((life-.10)/.62,0.,1.);
   float waveR=.026+.162*(1.-pow(1.-f,2.6));
   float waveBreak=smoothstep(-.18,.58,sin(a*7.+life*3.1));
   float wave=(1.-top)*smoothstep(.10,.16,life)*(1.-smoothstep(.30,.72,life))*stroke(x-waveR,.0018,aa)*waveBreak*.65;
   // 落雷中心焦痕与微弱电辉
   float scorch=(1.-top)*exp(-x*22.)*smoothstep(.08,.18,life)*(1.-smoothstep(.45,1.28,life))*.46;
   float flash=exp(-x*mix(34.,48.,top))*smoothstep(.06,.16,life)*(1.-smoothstep(.20,.46,life))*.68;
   float bronze=hold*(tick*.55+rim*.32);
   float storm=hold*rim*.65+wave;
   float weight=bronze+storm+flash+scorch;
   if(weight<.012)discard;
   vec3 colBronze=vec3(.52,.38,.20);
   vec3 colStorm=vec3(.30,.56,.68);
   vec3 colFlash=vec3(.78,.88,.92);
   vec3 colScorch=vec3(.07,.065,.06);
   vec3 tint=(bronze*colBronze+storm*colStorm+flash*colFlash+scorch*colScorch)/weight;
   gl_FragColor=vec4(tint,min(.78,weight));
  }`});
 mat.forceSinglePass=true;
 const m=new T.Mesh(geo,mat);m.renderOrder=4;parent.add(m);
 return uniforms.life
}

function bolt(seed,hitTargets,baseX,baseY){
 const random=rng(seed*17851+31),segments=[];
 // 共享节点折线，确保所有分叉与主雷干严丝合缝连接
 function strand(from,to,steps,spread,width,delay){
  let a=from;const list=[a];
  for(let i=1;i<=steps;i++){
   const k=i/steps,s=spread*Math.pow(sin(pi*k),.55);
   const p=from.clone().lerp(to,k);
   p.x+=s*((random()-.5)*1.55+cos(6*k)*.38);
   p.z+=s*((random()-.5)*1.55+sin(7*k)*.35);
   segments.push({a,b:p,width:width*(1.12-k*.30),at:delay+.095*k});
   list.push(p);a=p
  }
  return list
 }
 // 转换目标相对坐标至雷击锚点局部空间
 const inv=basis(baseX,baseY,0).invert();
 const localOf=(tx,ty,hOff)=>{
  const r=groundR(tx,ty)+hOff;
  return coord(tx,ty,r).applyMatrix4(inv);
 };
 const mainH=hitTargets?.[0]?.h??.04;
 const mainEnd=hitTargets?.[0]?localOf(hitTargets[0].x,hitTargets[0].y,mainH):new V(0,groundR(baseX,baseY)+.03,0);
 const start=new V(.055,1.39,-.044);
 const core=strand(start,mainEnd,16,.048,.0048,.04);

 // 优先把真实分叉引向 0.17 范围内其他遭雷击的敌人，让玩家直观看到谁中雷
 const extras=(hitTargets||[]).slice(1,6);
 for(let i=0;i<extras.length;i++){
  const tg=extras[i];
  const node=core[min(core.length-3,4+i*2)];
  const dest=localOf(tg.x,tg.y,tg.h);
  strand(node,dest,7,.026,.0028,.085+i*.01);
 }
 // 少量自然接地余弧
 const groundForks=max(2,5-extras.length);
 for(let i=0;i<groundForks;i++){
  const p=tau*(i+random()*.35)/groundForks+.4,d=.078+random()*.072;
  const branch=strand(core[5+i*2],new V(sin(p)*d,1.013,cos(p)*d),7,.028,.0021,.088+i*.012);
  if(i%2===0)strand(branch[3],new V(sin(p+.42)*d,1.012,cos(p+.42)*d),4,.014,.0014,.145+i*.008)
 }
 const sparks=[];
 for(let i=0;i<46;i++){
  const theta=i*2.39996;const r=.035+random()*.165;
  sparks.push({x:r*cos(theta),z:r*sin(theta),h:.030+random()*.135,start:.13+.11*random(),life:.32+random()*.68,size:.0022+.0030*random(),isChip:i%3===0})
 }
 // 落雷扬起的贴地石尘
 const dusts=[];
 for(let i=0;i<22;i++){
  const theta=i*2.39996+random()*.4;const r=.030+random()*.135;
  dusts.push({x:cos(theta)*r,z:sin(theta)*r,y:.006+random()*.028,start:.11+.08*random(),life:.42+random()*.65,size:.016+.020*random(),tone:i%3})
 }
 return {segments,sparks,dusts}
}

// 柔边尘雾批次（AgX 下不发白，适配双眼 VR）
function makeDustBatch(root,cap){
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:`varying vec3 vCol; varying vec3 vNrm; varying vec3 vView;
   void main(){
    vCol=instanceColor;
    vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
    vNrm=normalize((modelViewMatrix*instanceMatrix*vec4(normal,0.)).xyz);
    vView=projectionMatrix[3][3]>.5?vec3(0.,0.,1.):normalize(-mv.xyz);
    gl_Position=projectionMatrix*mv;
   }`,
  fragmentShader:`varying vec3 vCol; varying vec3 vNrm; varying vec3 vView;
   void main(){
    float ndv=clamp(abs(dot(normalize(vNrm),normalize(vView))),.0001,1.);
    float a=pow(ndv,1.55)*.38;
    if(a<.012)discard;
    gl_FragColor=vec4(vCol,a);
   }`
 });
 mat.forceSinglePass=true;
 const m=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),mat,cap);
 m.instanceMatrix.setUsage(T.DynamicDrawUsage);
 m.frustumCulled=false;m.count=0;m.visible=false;m.renderOrder=4;
 root.add(m);
 return m;
}

export function createThunder(globe){
 const root=new T.Group();root.name='雷霆与箭矢';globe.add(root);
 const batches=[];
 function batch(geometry,maxCount,opacity,add=false){
  // 启用 toneMapped:true，交给 AgX 自然压缩高光，避免头显刺眼白闪
  const material=new T.MeshBasicMaterial({transparent:true,opacity,depthWrite:false,
    blending:add?T.AdditiveBlending:T.NormalBlending});
  const m=new T.InstancedMesh(geometry,material,maxCount);
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;
  m.count=0;m.visible=false;m.renderOrder=add?6:5;
  root.add(m);batches.push(m);return m
 }
 const core=batch(new T.CylinderGeometry(.82,1,1,6),180,.92);
 const aura=batch(new T.CylinderGeometry(.86,1,1,6),180,.26,true);
 const chips=batch(new T.OctahedronGeometry(1),215,.88);
 const arrows=batch(new T.CylinderGeometry(.68,1,1,5),96,.90);
 const tips=batch(new T.ConeGeometry(1,1,5),24,.95);
 const dustBatch=makeDustBatch(root,64);
 batches.push(dustBatch);

 const v=new V(),mid=new V(),size=new V(),up=new V(0,1,0),quat=new T.Quaternion(),m=new T.Matrix4(),color=new T.Color();
 function push(b,c,s){
  if(b.count>=b.instanceMatrix.count||s<.02)return;
  b.setMatrixAt(b.count,m);b.setColorAt(b.count++,color.copy(c).multiplyScalar(s))
 }
 function segment(b,x,y,width,c,s=1){
  const len=v.subVectors(y,x).length();
  if(len<.00005||width<.00008)return;
  quat.setFromUnitVectors(up,v.multiplyScalar(1/len));
  m.compose(mid.addVectors(x,y).multiplyScalar(.5),quat,size.set(width,len+.35*width,width));
  push(b,c,s)
 }
 function shard(pos,dir,w,h,c,amount=1){
  const len=dir.length();
  if(len<1e-5)return;
  quat.setFromUnitVectors(up,dir.multiplyScalar(1/len));
  m.compose(pos,quat,size.set(w,h,w));push(chips,c,amount)
 }
 // 写实风暴与古铜冷铁色板（去卡通荧光青与刺眼纯白）
 const stormCore=new T.Color('#dce9ed');
 const stormArc=new T.Color('#70a8bd');
 const stormAura=new T.Color('#42748a');
 const bronzeSpark=new T.Color('#b88948');
 const ashChip=new T.Color('#5a564f');
 const woodTrail=new T.Color('#8e7a5c');
 const shaftCol=new T.Color('#59493a');
 const steelTip=new T.Color('#b8c3c7');
 const dustCols=[new T.Color('#736957'),new T.Color('#5c5648'),new T.Color('#8a7a62')];

 const slots=Array.from({length:2},()=>{
  const rig=new T.Group();rig.visible=false;rig.matrixAutoUpdate=false;root.add(rig);
  const crown=new T.Group();crown.position.set(.055,1.39,-.044);rig.add(crown);
  return {rig,crown,ground:seal(rig,false),air:seal(crown,true),simAnchor:0,shape:null}
 });
 const p=new V(),q=new V(),direction=new V(),tmpBasis=new T.Matrix4(),invBasis=new T.Matrix4(),tmpLocal=new V();
 const leapLiftOf=(u,simSec)=>{
  if(!u||u.kind!=='boss'||u.variant!==0||!u.landing||u.launchAt==null)return 0;
  const elapsed=simSec-u.launchAt;
  if(elapsed<TAKEOFF||elapsed>LAND)return 0;
  const f=clamp((elapsed-TAKEOFF)/(LAND-TAKEOFF),0,1);
  return 0.063*4*f*(1-f);
 };

 function discharge(slot,simSec){
  const seconds=simSec-slot.simAnchor;
  if(seconds>1.45||seconds<0||!slot.shape){slot.rig.visible=false;return}
  const matrix=slot.rig.matrix;
  slot.ground.value=slot.air.value=seconds;
  slot.crown.rotation.y=seconds*.18;
  const arcFade=1-smooth(.22,.62,seconds),charge=smooth(0,.09,seconds)*arcFade;
  if(charge>0){
   const bend=(point,out)=>{
    const y=point.y-1.015,amplitude=.0075*sin(y*8);
    out.copy(point);out.x+=amplitude*sin(13*seconds+26*y);
    out.z+=amplitude*cos(9*seconds+35*y);
    return out.applyMatrix4(matrix)
   };
   for(const e of slot.shape.segments){
    const power=arcFade*smooth(e.at-.03,e.at+.025,seconds);
    if(power<.015)continue;
    bend(e.a,p);bend(e.b,q);const w=e.width*power;
    segment(core,p,q,w,e.width>.003?stormCore:stormArc,.52+.48*power);
    segment(aura,p,q,w*2.35,stormAura,power*.78)
   }
   for(let j=0;j<4;j++){
    const ang=j*pi/2+seconds*.16;
    p.set(.055+.062*cos(ang),1.39,-.044+.062*sin(ang)).applyMatrix4(matrix);
    direction.set(0,1,0).transformDirection(matrix);
    shard(p,direction,.0045*charge,.018*charge,bronzeSpark,.85)
   }
   p.set(.055,1.39,-.044).applyMatrix4(matrix);
   direction.set(.04*sin(seconds*6),1,.06).transformDirection(matrix);
   shard(p,direction,.013*charge,.032*charge,stormCore,.8)
  }
  for(const a of slot.shape.sparks){
   const f=(seconds-a.start)/a.life;if(f<=0||f>=1)continue;
   const sc=a.size*Math.pow(sin(f*pi),.55);
   p.set(a.x*f,1.022+4*a.h*f*(1-f)-.025*f*f,a.z*f).applyMatrix4(matrix);
   direction.set(a.x,4*a.h*(1-2*f)-.050*f,a.z).transformDirection(matrix);
   shard(p,direction,sc*(a.isChip?.9:.58),sc*(a.isChip?1.2:2.2),a.isChip?ashChip:(a.h>.11?bronzeSpark:stormArc),.92)
  }
  // 雷击落地扬尘
  for(const d of slot.shape.dusts){
   const f=(seconds-d.start)/d.life;if(f<=0||f>=1)continue;
   const env=sin(f*pi);
   const r=d.size*(.55+.85*f);
   p.set(d.x*(.38+.78*f),1.012+d.y*f,d.z*(.38+.78*f)).applyMatrix4(matrix);
   m.makeScale(r,r*.52,r).setPosition(p);
   push(dustBatch,dustCols[d.tone],env*.95);
  }
 }

 const shots=[],hp=new Map();
 let rrIndex=0;

 function volley(t,simSec,paused,smite){
  const units=t.war?.units||[];
  const liveById=new Map();
  for(const u of units)liveById.set(u.id,u);

  if(!paused){
   const people=t.people||[];
   for(const u of units){
    const last=hp.get(u.id);
    hp.set(u.id,u.hp);
    if(u.retreat||shots.length>=18||!(u.hp<last||last==null&&u.hit>0))continue;
    if(smite&&hypot(smite.x-u.x,smite.y-u.y)<SMITE_R)continue;

    // 优先从正在狙击该敌人的居民阵线轮流发射箭矢，体现反击来自真实守军
    const exact=[];
    for(const actor of people){
     if(actor.defending&&actor.targetId===u.id)exact.push(actor);
    }
    const drop=last!=null?max(0,last-u.hp):0;
    const extraVolley=u.kind==='boss'&&exact.length>=4&&drop>=2?min(3,Math.floor(exact.length/3)):1;
    const destR=groundR(u.x,u.y)+(u.kind==='boss'?.088+leapLiftOf(u,simSec):u.kind==='raider'?.034:.021);
    const dest=coord(u.x,u.y,destR);
    for(let c=0;c<extraVolley&&shots.length<18;c++){
     let src=null;
     if(exact.length){
      src=exact[(rrIndex++)%exact.length];
     }else{
      let best=.095;
      for(const actor of people){
       const d=(actor.x-u.x)**2+(actor.y-u.y)**2;
       if(d>.00016&&d<best&&(actor.defending||actor.job===4)){
        src=actor;best=d
       }
      }
     }
     const sx=src?.x??-.14,sy=src?.y??.42;
     const fromR=groundR(sx,sy)+.036;
     const from=coord(sx,sy,fromR);
     const d=from.distanceTo(dest);
     if(d<.018)continue;
     // 以模拟时间计飞行时长，紧凑利落，与受击硬直节拍同步
     const lifeSec=clamp(d*.62,.105,.215);
     shots.push({
      from,fromR,dest:dest.clone(),destX:u.x,destY:u.y,targetId:u.id,
      targetKind:u.kind,targetH:u.kind==='boss'?.088:u.kind==='raider'?.034:.021,
      startSim:simSec,lifeSec,arc:.012+min(.10,d*.32),seed:rrIndex*1.7+c*.9,
     });
    }
   }
  }else{
   for(const u of units)hp.set(u.id,u.hp);
  }

  if(hp.size>units.length){
   for(const id of hp.keys())if(!liveById.has(id))hp.delete(id);
  }

  for(let i=shots.length-1;i>=0;i--){
   const shot=shots[i];
   // 实时追踪目标位置（只读模拟数据，绝不修改 u）
   const live=liveById.get(shot.targetId);
   if(live&&!live.dead){
    shot.destX=live.x;shot.destY=live.y;
    const leapLift=leapLiftOf(live,simSec);
    shot.dest.copy(coord(live.x,live.y,groundR(live.x,live.y)+shot.targetH+leapLift));
   }
   const a=(simSec-shot.startSim)/shot.lifeSec;
   if(a<0||a>1.42){shots.splice(i,1);continue}

   const fromLen=shot.from.length(),destLen=shot.dest.length();
   const point=(k,out)=>out.copy(shot.from).lerp(shot.dest,k).setLength(fromLen+k*(destLen-fromLen)+shot.arc*4*k*(1-k));

   if(a<1){
    // 写实箭身 + 淡暖木色风尾（去荧光激光白条）
    for(let k=0;k<4;k++){
     const v0=a-.065*k;if(v0<=0)break;
     point(v0,p);point(max(0,v0-.065),q);
     segment(arrows,p,q,.0014*(1-.2*k),k===0?shaftCol:woodTrail,.95-.22*k);
    }
    point(a,p);
    if(a<.06)point(min(1,a+.05),q),direction.subVectors(p,q);
    else point(max(0,a-.05),q),direction.subVectors(q,p);
    const dl=direction.length();
    if(dl>1e-5){
     direction.multiplyScalar(1/dl);
     q.copy(p).addScaledVector(direction,.013);
     segment(tips,q,p,.0034,steelTip,1);
    }
   }else{
    // 命中溅射在目标局部切线空间展开（确保星球任意位置都不穿入地下）
    const f=(a-1)/.42;
    const env=1-f;
    tmpBasis.copy(basis(shot.destX,shot.destY,groundR(shot.destX,shot.destY)+shot.targetH));
    // 计算来箭在局部切平面的前进方向，用于偏转溅射
    point(1,p);point(.92,q);direction.subVectors(p,q).normalize();
    invBasis.copy(tmpBasis).invert();
    const invTmp=tmpLocal.copy(direction).transformDirection(invBasis);
    const fwdX=invTmp.x,fwdZ=invTmp.z;
    for(let j=0;j<4;j++){
     const theta=(j-1.5)*.62+sin(shot.seed+j)*.22;
     const cs=cos(theta),sn=sin(theta);
     const lx=(fwdX*cs-fwdZ*sn)*.024*f;
     const lz=(fwdX*sn+fwdZ*cs)*.024*f;
     const ly=(.012+.010*(j%2))*f-.022*f*f;
     p.set(lx,ly,lz).applyMatrix4(tmpBasis);
     direction.set(lx,.014-.044*f,lz).transformDirection(tmpBasis);
     shard(p,direction,.0020*env,.0072*env,j===0?steelTip:j%2?bronzeSpark:ashChip,.92);
    }
    // 命中扬起的极小尘团
    p.set(fwdX*.008*f,.005+.008*f,fwdZ*.008*f).applyMatrix4(tmpBasis);
    const dr=.009*(.55+.75*f);
    m.makeScale(dr,dr*.55,dr).setPosition(p);
    push(dustBatch,dustCols[0],env*.75);
   }
  }
 }

 let lastId=0,scene=null,lastSimTime=null;
 function draw(t,clock=performance.now()){
  const event=t?.lastSmite;
  const hasSimTime=Number.isFinite(t?.time);
  const simSec=hasSimTime?t.time:(Number.isFinite(clock)?clock:performance.now())*.001;
  if(scene!==t||(lastSimTime!==null&&hasSimTime&&t.time<lastSimTime)){
   scene=t;lastId=0;lastSimTime=null;hp.clear();shots.length=0;
   for(const fx of slots){fx.rig.visible=false;fx.shape=null}
  }
  const paused=lastSimTime!==null&&hasSimTime&&t.time===lastSimTime;
  lastSimTime=hasSimTime?t.time:null;
  if(!event)lastId=0;

  let struck=null;
  if(event&&event.id!==lastId&&Number.isFinite(event.x)&&Number.isFinite(event.y)){
   lastId=event.id;
   if(simSec-event.at<1.45){
    struck=event;
    // 收集 0.17 雷击半径内所有实际受击单位，生成对应分叉电弧
    const hitTargets=[];
    const units=t.war?.units||[];
    for(const u of units){
     if(u&&!u.retreat&&hypot(u.x-event.x,u.y-event.y)<=SMITE_R){
      const isCenter=hypot(u.x-event.x,u.y-event.y)<.005;
      hitTargets.push({
       x:u.x,y:u.y,dist:isCenter?0:hypot(u.x-event.x,u.y-event.y),
       h:(u.kind==='boss'?.125+leapLiftOf(u,simSec):u.kind==='raider'?.036:.022),
      });
     }
    }
    hitTargets.sort((a,b)=>a.dist-b.dist);
    const s=slots[event.id%slots.length];
    s.rig.matrix.copy(basis(event.x,event.y,0));s.rig.matrixWorldNeedsUpdate=true;
    s.rig.visible=true;
    // 若在暂停瞬间施放雷霆（simSec === event.at），直接停在峰值 0.19s 确保立即可见；正常运行时严丝合缝同步模拟时钟
    s.simAnchor=(paused||simSec===event.at)?event.at-.19:event.at;
    s.shape=bolt(event.id,hitTargets,event.x,event.y);
   }
  }
  for(const b of batches)b.count=0;
  for(const fx of slots)if(fx.rig.visible)discharge(fx,simSec);
  volley(t||{},simSec,paused,struck);
  for(const b of batches){
   b.visible=b.count>0;
   if(b.visible){
    b.instanceMatrix.needsUpdate=true;
    if(b.instanceColor)b.instanceColor.needsUpdate=true;
   }
  }
 }
 draw.dispose=()=>{globe.remove(root);root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();if(o.isInstancedMesh)o.dispose()}})};
 return draw
}
