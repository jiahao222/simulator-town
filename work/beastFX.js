import * as T from 'three';

const {PI,sin,cos,min,max,sqrt}=Math;
const TAU=2*PI;
const unit=v=>max(0,min(1,v||0));
const phaseOf=v=>v-Math.floor(v);
const envelope=v=>v<=0||v>=1?0:sin(v*PI);

// 贴合星球曲率的局部切线地面；前爪着地点位于 +Z
// 所有余烬、碎石、尘雾与地面裂纹均在兽王局部空间渲染，避免双眼 VR 漂浮或视差错位
function field(root){
 const geo=new T.RingGeometry(0,.248,76,10);
 geo.rotateX(-PI*.5);
 const pos=geo.attributes.position;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i)+.026;
  // 与局部地表 r=0 紧密贴合（中心抬高仅 0.0035），消除悬空感
  pos.setXYZ(i,x,sqrt(1.0035*1.0035-x*x-z*z)-1.0,z)
 }
 const power={value:new T.Vector4()},age={value:0};
 const mat=new T.ShaderMaterial({
  uniforms:{power,age},transparent:true,side:T.DoubleSide,depthWrite:false,
  vertexShader:`varying vec2 tile;
  void main(){tile=position.xz-vec2(0.,.026);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
  varying vec2 tile;uniform vec4 power;uniform float age;
  float noise(float x){return fract(sin(x*1.736+1.921)*1753.581);}
  float cracks(float d,float angle,float rings,float width){
   float sector=angle*rings;
   float id=floor(sector);
   float path=fract(sector)-.5;
   float q=d*53.0+noise(id);
   float joint=mix(noise(id*19.+floor(q)),noise(id*19.+floor(q)+1.),fract(q));
   float jagged=(path+(joint-.5)*.52)*d*6.2831853/rings;
   float fork=abs(abs(jagged)-max(0.,d-.082)*.34);
   float value=min(abs(jagged),fork+.0012);
   float taper=1.-smoothstep(.092,.132+.108*noise(id+37.),d);
   return (1.-smoothstep(.0007,.0018+width,value))*taper;
  }
  void main(){
   float d=length(tile);float a=atan(tile.y,tile.x+.00001);
   float aa=clamp(fwidth(d),.00045,.006);
   float t=1.-power.x;float radius=.044+.194*(1.-pow(1.-t,2.3));
   float noiseD=.0038*sin(7.*a)+.0022*sin(13.*a+1.1);
   float crest=abs(d-radius+noiseD);
   // 用不规则断点打散冲击波前沿，表现为撕裂的尘热气浪而非连续发光圆环
   float gapA=smoothstep(-.25,.55,sin(a*5.+t*1.8+.6*sin(a*3.)));
   float gapB=smoothstep(-.15,.60,sin(a*8.-t*2.4));
   float shockBand=(1.-smoothstep(.0010,.0034+aa,crest))*gapA;
   float haze=exp(-62.*crest)*(.28+.72*gapA);
   float tail=abs(d-radius*.76-noiseD);
   float echo=(1.-smoothstep(.0006,.0022+aa,tail))*gapB*.48;
   float onset=smoothstep(.00,.08,t);
   float wave=onset*pow(power.x,.72)*(.62*shockBand+.28*haze+.32*echo);
   float fissure=cracks(d,a/6.2831853+.5,11.,aa)*(1.-smoothstep(radius-.008,radius+.024,d));
   float ember=fissure*onset*smoothstep(.0,.35,power.x);
   // 扑击蓄力预警改为朝向 +Z 前方的分段古铜暗红弧线，取消常驻狂暴大圆环
   float fwd=smoothstep(-.35,.55,sin(a));
   float dash=smoothstep(-.18,.48,sin(a*9.+age*.5));
   float warnR=.094+.010*sin(3.*a-.6*age);
   float warnArc=(1.-smoothstep(.0010,.0032+aa,abs(d-warnR)))*dash*(.22+.78*fwd);
   float warnFill=exp(-95.*abs(d-warnR))*(.14+.42*fwd);
   float glow=(.54*warnArc+.20*warnFill)*power.y;
   // 狂暴态仅在前爪附近地缝渗出微弱暗烬，不画连续外环
   float rageCrack=cracks(d,a/6.2831853+.5,9.,aa*.6)*power.z*(1.-smoothstep(.05,.12,d))*.26;
   float scorch=.18*power.x*exp(-13.*d)+.09*power.y*exp(-16.*d)*fwd;
   float v=wave+ember+glow+rageCrack+scorch;
   v*=smoothstep(.008,.024,d)*(1.-smoothstep(.224,.247,d))*power.w;
   if(v<.008)discard;
   // 线性空间写实余烬色板：暗炭褐 → 沉稳古铜红 → 哑光赭金（避免过曝白闪）
   vec3 soot=vec3(.07,.048,.038);
   vec3 deepEmber=vec3(.24,.042,.015);
   vec3 copper=vec3(.52,.17,.052);
   vec3 ochreGold=vec3(.74,.46,.18);
   float heat=clamp(.52*wave+.86*ember+.26*warnArc+.45*rageCrack-.18*scorch,0.,1.);
   vec3 tint=mix(soot,deepEmber,smoothstep(0.,.22,heat));
   tint=mix(tint,copper,smoothstep(.22,.62,heat));
   tint=mix(tint,ochreGold,smoothstep(.62,1.,heat)*.72);
   gl_FragColor=vec4(tint,min(.74,v));
  }`
 });
 const mesh=new T.Mesh(geo,mat);mesh.renderOrder=4;mat.forceSinglePass=true;root.add(mesh);
 return (time,impact,wind,rage,life)=>{
  mesh.visible=life>.001&&(impact>.001||wind>.001||rage>.05);
  power.value.set(impact,wind,rage,life);age.value=time
 }
}

// 咆哮热浪压缩波：两层柔边不规则弧雾向前散开，去除生硬的三道橘色细圈
function breath(root){
 const ring=new T.InstancedMesh(new T.RingGeometry(.52,1,64,2),new T.ShaderMaterial({
  side:T.DoubleSide,transparent:true,depthWrite:false,
  uniforms:{amplitude:{value:0},elapsed:{value:0}},
  vertexShader:`varying vec2 p;varying float energy;
  void main(){p=position.xy;energy=instanceColor.r;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`,
  fragmentShader:`
  varying vec2 p;varying float energy;uniform float amplitude;uniform float elapsed;
  void main(){
   float a=atan(p.y,p.x);
   float radius=length(p);
   float ridge=radius-.80+.045*sin(a*5.+elapsed*3.2)+.022*sin(9.*a-2.4*elapsed);
   float pix=clamp(fwidth(radius),.018,.095);
   float wave=exp(-14.*abs(ridge))*(1.-smoothstep(.04,.16+pix,abs(ridge)));
   float haze=exp(-6.5*abs(ridge))*.28;
   float strands=smoothstep(-.62,.42,sin(a*3.+elapsed*1.1+.5*sin(a*7.)));
   float bottomFade=smoothstep(-1.05,.25,p.y);
   float strength=amplitude*energy*(.42*wave+haze)*(.22+.78*strands)*(.55+.45*bottomFade);
   if(strength<.012)discard;
   vec3 dustHeat=mix(vec3(.32,.21,.13),vec3(.58,.29,.12),wave);
   gl_FragColor=vec4(dustHeat,min(.52,strength));
  }`
 }),2);
 ring.material.forceSinglePass=true;ring.frustumCulled=false;ring.renderOrder=5;
 root.add(ring);
 const matrix=new T.Matrix4(),v=new T.Vector3(),color=new T.Color();
 return (time,strength,h)=>{
  ring.visible=strength>.02;
  if(!ring.visible)return;
  ring.material.uniforms.amplitude.value=strength;
  ring.material.uniforms.elapsed.value=time;
  for(let i=0;i<2;i++){
   const k=phaseOf(time*1.08+i*.5),r=.016+.096*k;
   matrix.makeRotationX(-.18).scale(v.set(r*1.12,r*.88,r)).setPosition(.004*sin(k*PI),h+.018*k,.138+.152*k);
   ring.setMatrixAt(i,matrix);ring.setColorAt(i,color.setScalar(envelope(k)))
  }
  ring.instanceMatrix.needsUpdate=true;ring.instanceColor.needsUpdate=true
 }
}

// 玄武岩与焦土碎石实例池（斜阳方向与 view.js 一致）
function instances(root,geometry,capacity,order){
 const data=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2);
 geometry.setAttribute('style',data);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,
  vertexShader:`attribute vec2 style; varying vec3 base; varying float alpha;
   void main(){
    float lit=clamp(dot(normalize(mat3(instanceMatrix)*normal),normalize(vec3(-.80,.51,.37))),0.,1.);
    vec3 col=instanceColor;
    float fire=clamp(style.y,0.,1.);
    float y=clamp(.5+.5*position.y,0.,1.);
    vec3 gradient=mix(vec3(.62,.36,.14),vec3(.24,.048,.018),y);
    base=mix(col*(.36+.72*lit),gradient,fire);
    alpha=style.x;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
   }`,
  fragmentShader:`varying vec3 base; varying float alpha;
   void main(){gl_FragColor=vec4(base,alpha);}`
 });
 const b=new T.InstancedMesh(geometry,mat,capacity);
 b.renderOrder=order;b.frustumCulled=false;b.count=0;b.visible=false;
 b.instanceMatrix.setUsage(T.DynamicDrawUsage);data.setUsage(T.DynamicDrawUsage);root.add(b);
 const matrix=new T.Matrix4(),v=new T.Vector3(),e=new T.Euler();
 function put(x,y,z,s,h,d,rx,ry,rz,tint,alpha,fire=0){
  if(alpha<.012||s<.00008||b.count>=capacity)return;
  matrix.makeRotationFromEuler(e.set(rx,ry,rz)).scale(v.set(s,h,d)).setPosition(x,y,z);
  const i=b.count++;
  b.setMatrixAt(i,matrix);b.setColorAt(i,tint);data.setXY(i,alpha,fire)
 }
 function commit(){
  b.visible=b.count>0;
  if(!b.visible)return;
  b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true;data.needsUpdate=true
 }
 return {put,commit,clear:()=>{b.count=0}}
}

// 柔边尘雾/余烬粒子池：视角法线羽化，消除锯齿边缘，双眼 VR 立体一致
function softInstances(root,geometry,capacity,order,softness=1.4){
 const data=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2);
 geometry.setAttribute('style',data);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,
  uniforms:{uSoft:{value:softness}},
  vertexShader:`attribute vec2 style; varying vec3 base; varying float alpha; varying float vFire; varying vec3 vNrm; varying vec3 vView;
   void main(){
    float lit=clamp(dot(normalize(mat3(instanceMatrix)*normal),normalize(vec3(-.80,.51,.37))),0.,1.);
    vec3 col=instanceColor;
    float fire=clamp(style.y,0.,1.);
    float y=clamp(.5+.5*position.y,0.,1.);
    vec3 gradient=mix(vec3(.68,.40,.16),vec3(.28,.055,.018),y);
    base=mix(col*(.46+.62*lit),gradient,fire);
    alpha=style.x;
    vFire=fire;
    vec4 mvPos=modelViewMatrix*instanceMatrix*vec4(position,1.);
    vNrm=normalize((modelViewMatrix*instanceMatrix*vec4(normal,0.)).xyz);
    vView=projectionMatrix[3][3]>.5?vec3(0.,0.,1.):normalize(-mvPos.xyz);
    gl_Position=projectionMatrix*mvPos;
   }`,
  fragmentShader:`uniform float uSoft; varying vec3 base; varying float alpha; varying float vFire; varying vec3 vNrm; varying vec3 vView;
   void main(){
    float ndv=clamp(abs(dot(normalize(vNrm),normalize(vView))),.0001,1.);
    float feather=pow(ndv,mix(uSoft,uSoft*.85,vFire));
    float a=alpha*feather;
    if(a<.01)discard;
    gl_FragColor=vec4(base,a);
   }`
 });
 const b=new T.InstancedMesh(geometry,mat,capacity);
 b.renderOrder=order;b.frustumCulled=false;b.count=0;b.visible=false;
 b.instanceMatrix.setUsage(T.DynamicDrawUsage);data.setUsage(T.DynamicDrawUsage);root.add(b);
 const matrix=new T.Matrix4(),v=new T.Vector3(),e=new T.Euler();
 function put(x,y,z,s,h,d,rx,ry,rz,tint,alpha,fire=0){
  if(alpha<.012||s<.00008||b.count>=capacity)return;
  matrix.makeRotationFromEuler(e.set(rx,ry,rz)).scale(v.set(s,h,d)).setPosition(x,y,z);
  const i=b.count++;
  b.setMatrixAt(i,matrix);b.setColorAt(i,tint);data.setXY(i,alpha,fire)
 }
 function commit(){
  b.visible=b.count>0;
  if(!b.visible)return;
  b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true;data.needsUpdate=true
 }
 return {put,commit,clear:()=>{b.count=0}}
}

// 保持正确线性色彩空间（Three r180 Color 已自动将 hex 转为 linear），避免 AgX 下发白过亮
const tint=value=>new T.Color(value);
const ash=tint('#7c715e'),dustTint=tint('#96856a'),peat=tint('#5c5649'),mossDust=tint('#686a56');
const coal=tint('#2c2827'),basalt=tint('#3e3530'),slateChip=tint('#544c44');
const sparks=[tint('#b8441c'),tint('#cfa25c'),tint('#bd6d2b'),tint('#8f3018')],emberHit=tint('#d6a868');

export function createBeastFX(parent){
 const root=new T.Group();root.name='赤角 · 蹄焰与震地';parent.add(root);
 const ground=field(root),heat=breath(root);
 const dust=softInstances(root,new T.IcosahedronGeometry(1,1),112,4,1.55);
 const rocks=instances(root,new T.IcosahedronGeometry(1,0),48,5);
 const fire=softInstances(root,new T.SphereGeometry(.72,7,5),184,6,1.25);
 let seed=341777;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const seeds=Array.from({length:112},(_,i)=>({a:i*2.39996323,b:random(),c:random(),d:random(),e:random()}));
 function draw(pose){
  const time=pose.time||0,phase=pose.phase||0,fade=unit(pose.fade),fall=unit(pose.fall);
  const lift=unit(pose.leap),life=(1-fade)*(1-fall),walking=unit(pose.walk)*(1-lift)*life;
  const wind=unit(pose.wind)*life,rage=unit(pose.rage)*life,impact=unit(pose.impact)*life;
  const roar=unit(pose.roar)*life,hit=unit(pose.hit)*life;
  const head=.112+.035*roar+.048*lift-.014*wind;
  root.visible=fade<.999;
  if(!root.visible)return;
  dust.clear();fire.clear();rocks.clear();
  ground(time,impact,wind,rage,life);
  heat(time,roar,head);

  // 脚步扬起贴地干土与松绿苔尘
  if(walking>.01)for(let foot=0;foot<4;foot++){
   const lr=foot%2?-1:1,fb=foot<2?1:-1;
   const stroke=phaseOf(phase/TAU+(lr*fb>0?0:.5)+.07);
   for(let j=0;j<4;j++){
    const s=seeds[foot*4+j],f=(stroke-.028*j)/(.40+s.c*.14),v=envelope(f);
    if(v<=0)continue;
    const r=(.0055+.008*s.d)*(.55+.70*f);
    const x=lr*(.03+.03*s.b*f),z=fb*.061-.052*f+.015*(s.e-.5);
    dust.put(x,.003+.014*f*s.c,z,r,r*.48,r*1.26,f*.38,s.a,f*.22,j%4===0?mossDust:j%3===0?peat:j%2?dustTint:ash,.34*walking*v)
   }
  }

  // 扑击蓄力：四爪刨地，向后掀起贴地尘土与碎砾，强化起跳预判
  if(wind>.02)for(let foot=0;foot<4;foot++){
   const lr=foot%2?-1:1,fb=foot<2?1:-1;
   for(let j=0;j<3;j++){
    const s=seeds[16+foot*3+j],f=phaseOf(time*(1.45+.35*s.c)+s.e),v=envelope(f);
    if(v<=0)continue;
    const r=(.006+.0085*s.d)*(.5+.75*f);
    const x=lr*(.034+.022*s.b*f),z=fb*.055-.056*f;
    dust.put(x,.004+.018*f*s.c,z,r,r*.50,r*1.25,0,s.a,0,j===0?peat:dustTint,.34*wind*v);
   }
  }

  // 肩鬃处升起细碎余烬与暗炭灰屑，克制收敛
  const charge=max(.48*rage,wind,.62*lift,roar*.42);
  if(charge>.012)for(let j=0;j<24;j++){
   const s=seeds[j],f=phaseOf(s.d+time*(.46+s.e*.64)),v=envelope(f);
   const a=s.a+1.05*f+.48*time,r=.058+.054*(1-f);
   const x=r*cos(a),z=.013+1.10*r*sin(a),h=.014+(.095+.048*s.c)*f;
   const k=(.0009+.0014*s.e)*v*(.55+.45*charge);
   const isAsh=j%3===0;
   fire.put(x,h,z,k,k*(isAsh?1.1:1.25+s.b*.45),k,.22*cos(a),0,.18*sin(a),isAsh?coal:sparks[j%4],(isAsh?.44:.62)*charge*v,isAsh?0:.10)
  }

  // 咆哮喷出的少量火星与热尘
  if(roar>.015){
   for(let i=0;i<8;i++){
    const s=seeds[41+i],f=phaseOf(time*1.48+s.e),k=.0014*envelope(f);
    fire.put(cos(s.a)*f*.048,head+(.018+.024*sin(s.a))*f,.128+.135*f,k,.0042*envelope(f),k,1.43,s.b*.28,0,sparks[i%4],roar*.58,.10)
   }
   for(let i=0;i<6;i++){
    const s=seeds[64+i],f=phaseOf(time*1.12+s.b),v=envelope(f);
    if(v<=0)continue;
    const r=(.009+.012*s.d)*(.55+.95*f);
    dust.put(cos(s.a)*(.018+.032*f),head+.010+.020*f*s.c,.122+.125*f,r,r*.72,r*1.18,0,s.a,0,i%2?ash:dustTint,.18*roar*v);
   }
  }

  // 着地重击：多层贴地扬尘（前爪浓裙 + 前向滚涌尘浪 + 滞留低雾）与抛射玄武岩土块
  if(impact>.006){
   const t=1-impact;
   // 内层浓密前爪扬尘裙
   for(let i=0;i<22;i++){
    const s=seeds[i+50],f=unit((t-.012*s.c)/(.62+.28*s.e)),v=envelope(f);
    if(v<=0)continue;
    const a=s.a,fwdBias=1+.28*max(0,sin(a));
    const r=(.038+(.068+.062*s.d)*Math.pow(f,.78))*fwdBias;
    const x=cos(a)*r,z=.038+sin(a)*r;
    const rs=(.013+.018*s.d)*(.48+.78*f);
    const groundY=-.48*(x*x+z*z);
    dust.put(x,groundY+.006+.024*f*(.45+.55*s.c),z,rs,rs*.54,rs*1.22,0,a,0,i%4===0?peat:i%3===0?mossDust:dustTint,.46*v*sqrt(impact));
   }
   // 外层不规则滚涌尘浪
   for(let i=0;i<20;i++){
    const s=seeds[i+74],f=unit((t-.04*s.c)/(.78+.22*s.e)),v=envelope(f);
    if(v<=0)continue;
    const a=s.a+.22*sin(i*1.7),cluster=.82+.32*sin(a*3.+1.1);
    const r=(.064+(.095+.082*s.e)*f)*cluster,x=cos(a)*r,z=.028+sin(a)*r;
    const rs=(.012+.017*s.b)*(.55+.95*f);
    const groundY=-.48*(x*x+z*z);
    dust.put(x,groundY+.007+.020*f*s.c,z,rs,rs*.44,rs*1.28,0,a,0,i%3===0?peat:i%2?ash:dustTint,.34*v);
   }
   // 滞留低空余尘雾，赋予着地重量感
   for(let i=0;i<10;i++){
    const s=seeds[i+94],f=unit((t-.14-.06*s.c)/.86),v=envelope(f);
    if(v<=0)continue;
    const a=s.a,r=.045+.095*s.b+.035*f,x=cos(a)*r,z=.030+sin(a)*r;
    const rs=(.020+.016*s.d)*(.6+.7*f);
    dust.put(x,-.48*(x*x+z*z)+.012+.030*f*s.c,z,rs,rs*.46,rs*1.16,0,a,0,i%2?ash:mossDust,.19*v);
   }
   // 抛射玄武岩与焦土碎屑（触地止停，不穿入地下） + 收敛火舌
   for(let i=0;i<20;i++){
    const s=seeds[i],f=unit((t-.024*s.c)/(.72+.24*s.e)),v=envelope(f);
    if(v<=0)continue;
    const a=s.a,r=.056+(.078+.094*s.e)*f,x=cos(a)*r,z=.030+sin(a)*r;
    const groundY=-.49*(x*x+z*z);
    const y=max(groundY+.003,groundY+.006+4*(.028+.072*s.b)*f*(1-f));
    const size=(.0032+.0044*s.d)*sqrt(v);
    rocks.put(x,y,z,size,size*(.58+s.c*.65),size*.75,a+f*7,4*s.d+f*3,f*5,i%3===0?slateChip:i%2?basalt:coal,min(.94,3.2*v));
    if(i<14){
     const k=unit((t-s.b*.12)/(.46+.20*s.e)),w=envelope(k);
     const rr=.060+.074*s.c+.022*k,fx=rr*cos(a),fz=.028+rr*sin(a);
     const fh=(.009+.021*s.b)*w;
     fire.put(fx,.002+fh-.49*(fx*fx+fz*fz),fz,.0076*w,fh,.0072*w,.30*sin(a),0,-.30*cos(a),sparks[1],w*.56,.92)
    }
   }
   for(let i=0;i<34;i++){
    const s=seeds[i+23],f=unit((t-.045*s.d)/(.62+.34*s.b)),v=envelope(f);
    const r=.052+(.084+.106*s.d)*f,x=cos(s.a)*r,z=.028+sin(s.a)*r,k=(.0009+s.c*.0013)*v;
    const h=max(-.49*(x*x+z*z)+.004,.010+(.032+.092*s.e)*4*f*(1-f)-.49*(x*x+z*z));
    fire.put(x,h,z,k,k*1.68,k,1.46,s.a,-.56+f,sparks[i%4],v*.76,.20)
   }
  }

  // 受击反馈：利落定向火花与少量碎石（支持可选 hitDirX/Y/Z），避免泛白圆球闪光
  if(hit>.01){
   const hdx=pose.hitDirX??0,hdy=pose.hitDirY??.35,hdz=pose.hitDirZ??.65;
   const hLen=max(1e-4,sqrt(hdx*hdx+hdy*hdy+hdz*hdz));
   const ux=hdx/hLen,uy=hdy/hLen,uz=hdz/hLen;
   for(let j=0;j<14;j++){
    const s=seeds[27+j],u=1-hit;
    const spread=.055*(s.b-.5),dist=.026+.074*u;
    const px=ux*dist+cos(s.a)*spread,py=head*.82+uy*dist+.024*s.c*u,pz=.04+uz*dist+sin(s.a)*spread;
    const k=(.0014+.0013*s.c)*sqrt(hit);
    fire.put(px,py,pz,k,k*1.85,k,.22*uy,s.a,cos(s.a),j%3?sparks[1]:emberHit,min(.92,hit*1.0),.18)
   }
   for(let j=0;j<6;j++){
    const s=seeds[82+j],u=1-hit;
    const px=ux*(.028+.052*u)+cos(s.a)*.032*u;
    const py=max(.004,head*.72+.028*s.b*u-.048*u*u);
    const pz=.035+uz*(.028+.052*u)+sin(s.a)*.032*u;
    const sz=(.0028+.0028*s.d)*sqrt(hit);
    rocks.put(px,py,pz,sz,sz*.7,sz*.8,u*5,s.a,u*4,j%2?basalt:slateChip,min(.85,hit*1.2))
   }
  }

  // 死亡溃散：暗炭灰烬与逐渐熄灭的微弱余烬
  if(fall>.002||fade>.002)for(let i=0;i<56;i++){
   const s=seeds[i],f=unit((.32*fall+.68*fade-.30*s.b)/.70),v=envelope(f);
   const k=(.0014+.0022*s.d)*v,a=s.a+.85*f,r=.022+.054*s.c+.038*f;
   const x=r*cos(a),y=.016+.046*s.c+f*(.078+.094*s.e),z=.112*sin(a)+.02*f;
   const isAsh=i%3!==0;
   fire.put(x,y,z,k,(isAsh?1.15:1.55)*k,k,.13*cos(a),a,.16*sin(a),isAsh?coal:sparks[i%4],v*(isAsh?.52:.68),isAsh?0:.14)
  }
  dust.commit();rocks.commit();fire.commit()
 }
 draw.dispose=()=>{parent.remove(root);root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();if(o.isInstancedMesh)o.dispose()}})};
 return draw
}
