import * as T from 'three'

// Restrained sanctum FX for the shared planet / PCVR scene.
// Everything lives in a local frame at the altar (sites[3]); local Y is radial up.
const {sin,cos,abs,sqrt,PI,pow,exp,floor}=Math
const TAU=PI*2
const SITE=[-.12,.19]
const GROUND_R=1.0125
const MAX_PARTICLES=88

const PALETTE={
 water:[.42,.78,1.00],
 fire:[1.00,.56,.26],
 earth:[.95,.78,.44],
 wind:[.66,.95,.84],
 wood:[.52,.88,.42]
}
const IVORY=[1.00,.95,.84]
const PENDING_EL=['water','wood','earth']
const MOTION={
 water:{rise:.88,swirl:.85,spread:.96},
 fire:{rise:1.30,swirl:.64,spread:.88},
 earth:{rise:.62,swirl:.46,spread:1.00},
 wind:{rise:1.06,swirl:1.50,spread:1.12},
 wood:{rise:.82,swirl:1.04,spread:.94}
}
const PULSES={
 offer:{dur:1.9,amp:.78,sparks:24},
 use:{dur:1.7,amp:.72,sparks:20},
 sacrifice:{dur:2.6,amp:1.0,sparks:34},
 invoke:{dur:2.1,amp:.90,sparks:28},
 craft:{dur:1.6,amp:.70,sparks:18},
 cast:{dur:1.9,amp:.82,sparks:24}
}

function rng(seed){
 let s=seed>>>0
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}
function anchorMatrix(){
 const lon=SITE[0],lat=SITE[1]
 const ex=cos(lon),ez=-sin(lon)
 const nx=sin(lon)*cos(lat),ny=sin(lat),nz=cos(lon)*cos(lat)
 return new T.Matrix4().makeBasis(
  new T.Vector3(ex,0,ez),
  new T.Vector3(nx,ny,nz),
  new T.Vector3(-ez*ny,ez*nx-ex*nz,ex*ny)
 ).setPosition(nx,ny,nz)
}

export function createSanctumFx(globe){
 const root=new T.Group()
 root.name='SanctumFX'
 root.applyMatrix4(anchorMatrix())
 globe.add(root)

 // 1) Curved ground sigil + pulse waves (single additive draw, writes no depth).
 const groundGeo=new T.RingGeometry(0,.32,72,12)
 groundGeo.rotateX(-PI*.5)
 {
  const p=groundGeo.attributes.position
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),z=p.getZ(i),d2=x*x+z*z
   p.setY(i,sqrt(Math.max(.0001,GROUND_R*GROUND_R-d2))-1)
  }
 }
 const groundU={
  uTime:{value:0},
  uPulseAge:{value:2},
  uPulseAmp:{value:0},
  uGlow:{value:.74},
  uColor:{value:new T.Vector3(.95,.78,.44)},
  uPulseColor:{value:new T.Vector3(.95,.78,.44)}
 }
 const groundMat=new T.ShaderMaterial({
  uniforms:groundU,
  transparent:true,
  depthTest:true,
  depthWrite:false,
  blending:T.AdditiveBlending,
  vertexShader:`
   varying vec2 vP;
   void main(){vP=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
   varying vec2 vP;
   uniform float uTime,uPulseAge,uPulseAmp,uGlow;
   uniform vec3 uColor,uPulseColor;
   float band(float x,float w,float aa){return 1.-smoothstep(w,w+aa,abs(x));}
   void main(){
    float r=length(vP);
    if(r>.32)discard;
    float a=atan(vP.x,vP.y);
    float aa=max(.00042,fwidth(r)*.72);
    float ar=a+uTime*.045;
    float ring1=band(r-.150,.00068,aa)*.62;
    float ring2=band(r-.165,.00046,aa)*.40;
    float tick=band(r-.1575,.0021,aa)*step(.92,cos(54.*ar))*.34;
    float p5=fract(ar*0.795774715+.5);
    float d5=abs(p5-.5);
    float diamond=abs(r-.153)+d5*.024;
    float jewel=band(diamond-.00155,.00045,aa)*.80+band(diamond,.00055,aa)*.34;
    float inner=band(r-.137,.00095,aa)*.30;
    float soft=(1.-smoothstep(.07,.148,r))*.10;
    float pattern=ring1+ring2+tick+jewel+inner+soft;
    float ua=clamp(uPulseAge,0.,1.);
    float live=step(uPulseAge,1.);
    float ease=1.-pow(1.-ua,2.2);
    float wr=mix(.148,.305,ease);
    float fade=pow(1.-ua,1.55)*uPulseAmp*live;
    float wave=band(r-wr,.0015+.0045*ease,aa+.0015)*fade;
    float wr2=mix(.142,.232,ease);
    float fade2=pow(1.-clamp(ua*1.3,0.,1.),1.5)*uPulseAmp*live*.40;
    float wave2=band(r-wr2,.0010+.0018*ease,aa+.001)*fade2;
    float flash=exp(-ua*7.)*uPulseAmp*live;
    float glowfill=(1.-smoothstep(.03,wr+.01,r))*fade*.16+exp(-pow((r-.153)/.018,2.))*flash*.30;
    float base=pattern*uGlow*.52;
    float strength=clamp(base+wave*.68+wave2*.65+pattern*flash*.33+glowfill*.7,0.,.56);
    vec3 col=mix(uColor,uPulseColor,clamp(wave+wave2+flash*.8,0.,1.));
    col=mix(col,vec3(1.,.96,.88),clamp((wave+flash*.5)*.30,0.,.40));
    gl_FragColor=vec4(col,strength);
   }
  `
 })
 const groundMesh=new T.Mesh(groundGeo,groundMat)
 groundMesh.frustumCulled=false
 groundMesh.renderOrder=2
 root.add(groundMesh)

 // 2) Two delicate hovering rings around the shrine.
 const ringGeoA=new T.TorusGeometry(.112,.0008,6,64)
 ringGeoA.rotateX(PI*.5)
 const ringGeoB=new T.TorusGeometry(.086,.00062,6,48)
 ringGeoB.rotateX(PI*.5)
 const ringMatA=new T.MeshBasicMaterial({color:0xf0c46e,transparent:true,opacity:.2,depthTest:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
 const ringMatB=new T.MeshBasicMaterial({color:0xf0c46e,transparent:true,opacity:.12,depthTest:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
 const ringGroup=new T.Group()
 ringGroup.position.y=.150
 const ringA=new T.Mesh(ringGeoA,ringMatA)
 ringA.position.y=.006
 ringA.rotation.x=.27
 ringA.rotation.z=.06
 ringA.renderOrder=3
 ringA.frustumCulled=false
 const ringB=new T.Mesh(ringGeoB,ringMatB)
 ringB.position.y=.016
 ringB.rotation.x=-.36
 ringB.rotation.z=.23
 ringB.renderOrder=3
 ringB.frustumCulled=false
 ringGroup.add(ringA,ringB)
 root.add(ringGroup)

 // 3) Three floating ritual vessels (lathe bronze bowl) with luminous pearls.
 const profile=[
  [.0001,0],[.0070,0],[.0084,.0014],[.0034,.0028],[.0032,.0062],
  [.0118,.0092],[.0152,.0130],[.0158,.0148],[.0142,.0148],[.0112,.0116],[.0036,.0080]
 ].map(([x,y])=>new T.Vector2(x,y))
 const vesselGeo=new T.LatheGeometry(profile,18)
 const vesselMat=new T.MeshStandardMaterial({
  color:0x966a32,metalness:.66,roughness:.44,
  emissive:0x5a3a12,emissiveIntensity:.30,side:T.DoubleSide
 })
 const orbGeo=new T.SphereGeometry(.0052,12,8)
 const orbMat=new T.MeshBasicMaterial({color:0xf0c46e,toneMapped:false})
 const vessels=new T.InstancedMesh(vesselGeo,vesselMat,3)
 const orbs=new T.InstancedMesh(orbGeo,orbMat,3)
 vessels.instanceMatrix.setUsage(T.DynamicDrawUsage)
 orbs.instanceMatrix.setUsage(T.DynamicDrawUsage)
 vessels.frustumCulled=orbs.frustumCulled=false
 vessels.renderOrder=1
 orbs.renderOrder=2
 root.add(vessels,orbs)

 // 4) Single instanced billboard batch: rising motes, vessel halos, pulse sparks.
 const partGeo=new T.PlaneGeometry(2,2)
 const partCol=new T.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES*3),3)
 partCol.setUsage(T.DynamicDrawUsage)
 partGeo.setAttribute('iColor',partCol)
 const partMat=new T.ShaderMaterial({
  transparent:true,
  depthTest:true,
  depthWrite:false,
  blending:T.AdditiveBlending,
  vertexShader:`
   attribute vec3 iColor;
   varying vec2 vUv;
   varying vec3 vCol;
   void main(){
    vUv=uv*2.-1.;
    vCol=iColor;
    mat4 m=modelViewMatrix*instanceMatrix;
    float sx=length(m[0].xyz);
    float sy=length(m[1].xyz);
    vec4 center=m*vec4(0.,0.,0.,1.);
    center.xy+=position.xy*vec2(sx,sy);
    gl_Position=projectionMatrix*center;
   }
  `,
  fragmentShader:`
   varying vec2 vUv;
   varying vec3 vCol;
   void main(){
    float d=length(vUv);
    if(d>1.)discard;
    float core=exp(-d*d*15.)*.52;
    float halo=exp(-d*d*3.4)*.48;
    float edge=1.-smoothstep(.55,1.,d);
    float a=clamp((core+halo)*edge,0.,1.);
    gl_FragColor=vec4(vCol,a);
   }
  `
 })
 const particles=new T.InstancedMesh(partGeo,partMat,MAX_PARTICLES)
 particles.instanceMatrix.setUsage(T.DynamicDrawUsage)
 particles.frustumCulled=false
 particles.renderOrder=4
 particles.count=0
 particles.visible=false
 root.add(particles)

 // Deterministic sample sets (fixed at creation, no runtime randomness).
 const rand=rng(84217)
 const ambA=new Float32Array(40),ambB=new Float32Array(40),ambC=new Float32Array(40),ambK=new Float32Array(40)
 for(let i=0;i<40;i++){ambA[i]=rand();ambB[i]=rand();ambC[i]=rand();ambK[i]=rand()}
 const spkA=new Float32Array(36),spkB=new Float32Array(36),spkC=new Float32Array(36),spkK=new Float32Array(36)
 for(let i=0;i<36;i++){spkA[i]=rand();spkB[i]=rand();spkC[i]=rand();spkK[i]=rand()}

 const cur=[.95,.78,.44]
 const pulseRGB=[.95,.78,.44]
 let pendingS=0
 let activeSerial=null,activeAt=0,activeEl='earth',activeKind='invoke',activeDur=2,activeAmp=.8,activeSparks=24
 let lastNow=0,started=false

 const m4=new T.Matrix4(),q=new T.Quaternion(),v3=new T.Vector3(),s3=new T.Vector3(),eul=new T.Euler()
 const qId=new T.Quaternion()
 const colArr=partCol.array
 const vx=[0,0,0],vy=[0,0,0],vz=[0,0,0]
 const baseR=[.116,.129,.122],baseY=[.148,.163,.154]

 function setInstance(n,x,y,z,size,r,g,b){
  v3.set(x,y,z);s3.set(size,size,size)
  m4.compose(v3,qId,s3)
  particles.setMatrixAt(n,m4)
  const o=n*3
  colArr[o]=r;colArr[o+1]=g;colArr[o+2]=b
 }

 function update(t,time){
  let now=Number.isFinite(time)?time:(t&&Number.isFinite(t.time)?t.time:0)
  if(!Number.isFinite(now))now=0
  const first=!started
  let dt=0
  if(first){started=true}
  else{
   dt=now-lastNow
   if(dt<0||dt>.5)dt=0
  }
  lastNow=now

  // Capture the latest pulse event; keep it alive by simulation time even if state clears it.
  const pulse=t&&t.sanctum&&t.sanctum.pulse
  const hasPulse=!!(pulse&&typeof pulse==='object'&&Number.isFinite(pulse.at))
  if(hasPulse){
   const kk=typeof pulse.kind==='string'&&PULSES[pulse.kind]?pulse.kind:'invoke'
   const el=PALETTE[pulse.element]?pulse.element:'earth'
   if(pulse.serial!==activeSerial||pulse.at!==activeAt||el!==activeEl||kk!==activeKind){
    activeSerial=pulse.serial
    activeAt=pulse.at
    activeEl=el
    activeKind=kk
    activeDur=PULSES[kk].dur
    activeAmp=PULSES[kk].amp
    activeSparks=PULSES[kk].sparks
   }
  }
  let activeOn=false,p01=0,age=0,pulseEnergy=0,pulseRise=0
  if(activeSerial!==null){
   age=now-activeAt
   if(age>=0&&age<activeDur){
    activeOn=true
    p01=age/activeDur
    pulseEnergy=activeAmp*pow(1-p01,1.25)
    pulseRise=sin(Math.min(1,age/.25)*PI*.5)*(1-p01)*activeAmp
   }else if((age>=activeDur&&!hasPulse)||(age<0&&(!hasPulse||age<-.5))){
    // State cleared after completion, or clock rewound: forget it to avoid ghost replays.
    activeSerial=null
   }
  }

  const pending=!!(t&&t.pending)
  let pendingEl='earth'
  if(pending&&t.pending&&typeof t.pending==='object'&&Number.isInteger(t.pending.kind)){
   pendingEl=PENDING_EL[t.pending.kind]||'earth'
  }
  const targetEl=activeOn?activeEl:(pending?pendingEl:'earth')
  const k1=first?1:Math.min(1,dt*5.5)
  const tgt=PALETTE[targetEl]
  cur[0]+=(tgt[0]-cur[0])*k1
  cur[1]+=(tgt[1]-cur[1])*k1
  cur[2]+=(tgt[2]-cur[2])*k1
  const ptgt=activeOn?PALETTE[activeEl]:PALETTE[targetEl]
  const k2=first?1:Math.min(1,dt*(activeOn?11:6))
  pulseRGB[0]+=(ptgt[0]-pulseRGB[0])*k2
  pulseRGB[1]+=(ptgt[1]-pulseRGB[1])*k2
  pulseRGB[2]+=(ptgt[2]-pulseRGB[2])*k2
  pendingS+=((pending?1:0)-pendingS)*(first?1:Math.min(1,dt*5))

  const motion=MOTION[targetEl]||MOTION.earth
  const breathe=.5+.5*sin(now*1.15)
  const rC=cur[0],gC=cur[1],bC=cur[2]

  // Ground sigil + shockwave.
  groundU.uTime.value=now
  groundU.uGlow.value=.74+pendingS*.42+pulseEnergy*.16
  groundU.uColor.value.set(rC,gC,bC)
  groundU.uPulseColor.value.set(pulseRGB[0],pulseRGB[1],pulseRGB[2])
  if(activeOn){groundU.uPulseAge.value=p01;groundU.uPulseAmp.value=activeAmp}
  else{groundU.uPulseAge.value=2;groundU.uPulseAmp.value=0}

  // Subtle hovering rings.
  const ringGain=.42+pendingS*.48+pulseEnergy*.72
  ringMatA.color.setRGB(rC,gC,bC,T.SRGBColorSpace)
  ringMatB.color.setRGB(rC,gC,bC,T.SRGBColorSpace)
  ringMatA.opacity=Math.min(.42,(.135+.07*breathe)*ringGain)
  ringMatB.opacity=Math.min(.30,(.085+.05*(1-breathe))*ringGain)
  ringGroup.rotation.y=now*.12
  ringA.rotation.x=.27+.04*sin(now*.37)
  ringB.rotation.x=-.36+.035*cos(now*.31)

  // Vessels orbit and bob; pulse lifts and brightens them.
  const scBase=.60+.14*pendingS+.1*pulseRise
  for(let i=0;i<3;i++){
   const ang=now*.14+i*TAU/3+.32*sin(now*.33+i*1.7)
   const rr=baseR[i]+.004*sin(now*.5+i*2.2)+.006*pulseRise
   const px=sin(ang)*rr,pz=cos(ang)*rr
   const py=baseY[i]+.007*sin(now*.85+i*1.9)+.010*pulseRise
   eul.set(.17*sin(now*.72+i*2.1),now*(.5+i*.11)+i*1.3,.14*cos(now*.61+i*1.3))
   q.setFromEuler(eul)
   const sc=scBase*(1+.04*sin(now*1.1+i))
   v3.set(px,py,pz);s3.set(sc,sc,sc)
   m4.compose(v3,q,s3)
   vessels.setMatrixAt(i,m4)
   const os=.46+.06*sin(now*1.7+i*2.2)+.16*pulseRise
   v3.set(px,py+.016*sc,pz);s3.set(os,os,os)
   m4.compose(v3,qId,s3)
   orbs.setMatrixAt(i,m4)
   vx[i]=px;vy[i]=py+.016*sc;vz[i]=pz
  }
  vessels.instanceMatrix.needsUpdate=true
  orbs.instanceMatrix.needsUpdate=true
  vesselMat.emissive.setRGB(rC*.52,gC*.52,bC*.52,T.SRGBColorSpace)
  vesselMat.emissiveIntensity=.30+pendingS*.22+pulseEnergy*.95
  orbMat.color.setRGB(rC,gC,bC,T.SRGBColorSpace)

  // Billboards: ambient rising motes, vessel halos, faint altar core, pulse sparks.
  let n=0
  const ambCount=18+Math.round(16*pendingS)
  const rise=motion.rise
  for(let i=0;i<ambCount&&n<MAX_PARTICLES;i++){
   const a=ambA[i],b=ambB[i],c=ambC[i],k=ambK[i]
   let f=now*(.12+.12*k)*rise+c
   f-=floor(f)
   const ang=TAU*a+now*motion.swirl*.28+sin(now*.6+i)*.22
   const d=(.028+.078*b)*(.80+.42*f)
   const x=sin(ang)*d,z=cos(ang)*d
   const y=.098+f*(.125+.040*pendingS)+.012*sin(now*.8+i)
   const env=sin(f*PI)
   const size=(.0026+.0036*k)*(.75+.5*env)*(1+.10*pendingS)
   const br=env*(.48+.34*pendingS)*(.65+.35*k)
   const w=(i%5===0)?.46:.08
   setInstance(n,x,y,z,size,
    (rC*(1-w)+IVORY[0]*w)*br,
    (gC*(1-w)+IVORY[1]*w)*br,
    (bC*(1-w)+IVORY[2]*w)*br)
   n++
  }
  for(let i=0;i<3&&n<MAX_PARTICLES;i++){
   const hb=.09+.04*breathe+.08*pendingS+.2*pulseEnergy
   const size=(.012+.002*sin(now*1.6+i*2.1))*(1+.10*pendingS+.22*pulseRise)
   const w=.38
   setInstance(n,vx[i],vy[i],vz[i],size,
    (rC*(1-w)+IVORY[0]*w)*hb,
    (gC*(1-w)+IVORY[1]*w)*hb,
    (bC*(1-w)+IVORY[2]*w)*hb)
   n++
  }
  if(n<MAX_PARTICLES){
   const cb=.065+.045*pendingS+.17*pulseEnergy
   const w=.55
   setInstance(n,0,.104,0,.032+.006*sin(now*1.3),
    (rC*(1-w)+IVORY[0]*w)*cb,
    (gC*(1-w)+IVORY[1]*w)*cb,
    (bC*(1-w)+IVORY[2]*w)*cb)
   n++
  }
  if(activeOn&&n<MAX_PARTICLES){
   const pr=pulseRGB[0],pg=pulseRGB[1],pb=pulseRGB[2]
   for(let j=0;j<activeSparks&&n<MAX_PARTICLES;j++){
    const a=spkA[j],b=spkB[j],c=spkC[j],k=spkK[j]
    const life=activeDur*(.42+.30*k)
    const local=(age-c*activeDur*.42)/life
    if(local<=0||local>=1)continue
    const l=local
    const ease=1-(1-l)*(1-l)
    const ang=TAU*a+age*(.52*motion.swirl)+l*(.42*motion.swirl)
    const dist=.035+.238*ease*(.45+.55*b)*motion.spread
    const env=pow(sin(l*PI),.8)
    const y=.102+.088*sin(l*PI)*(.55+.55*b)+.014*ease*Math.min(1,motion.rise)
    const size=(.0028+.0038*k)*(.78+.42*env)*(.90+.18*activeAmp)
    const br=env*(.52+.36*k)*activeAmp
    const w=(j%4===0)?.52:.10
    setInstance(n,sin(ang)*dist,y,cos(ang)*dist,size,
     (pr*(1-w)+IVORY[0]*w)*br,
     (pg*(1-w)+IVORY[1]*w)*br,
     (pb*(1-w)+IVORY[2]*w)*br)
    n++
   }
  }
  if(n>0){
   particles.count=n
   particles.visible=true
   particles.instanceMatrix.needsUpdate=true
   partCol.needsUpdate=true
  }else{
   particles.count=0
   particles.visible=false
  }
 }

 return update
}
