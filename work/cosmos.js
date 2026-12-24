import * as T from 'three';
import {rng} from './sim.js';
const {sin,cos,PI,sqrt}=Math,tau=2*PI;
const skyAxis=new T.Vector3(-.413,.864,.254).normalize();
// Shared ochre-gold low sunlight direction across all distant celestial bodies.
const sunDir=new T.Vector3(-.84,.39,.45).normalize();

// Small seamless tile with independent noise octaves. Reused for sky dust, clouds and moon relief.
function cloudTexture(r){
 const n=256,b=new Uint8Array(n*n*4);
 for(let channel=0;channel<4;channel++){
  const m=8<<channel,grid=Array.from({length:m*m},r),v=(a,c)=>grid[(c%m)*m+a%m];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const a=x*m/n,d=y*m/n,i=a|0,j=d|0,u=a-i,w=d-j;
   const s=u*u*(3-2*u),t=w*w*(3-2*w);
   b[(x+y*n)*4+channel]=255*((1-t)*((1-s)*v(i,j)+s*v(i+1,j))+t*((1-s)*v(i,j+1)+s*v(i+1,j+1)))
  }
 }
 const tex=new T.DataTexture(b,n,n,T.RGBAFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 return tex
}

const vertex=`varying vec3 v;varying vec2 q;
void main(){v=position;q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

function deepSky(parent,r,tile){
 // Orthonormal basis tied to the Milky Way plane for seam-free 360° VR wrapping.
 const mwU=new T.Vector3(0,0,1).cross(skyAxis);
 if(mwU.lengthSq()<1e-4)mwU.set(1,0,0);
 mwU.normalize();
 const mwV=new T.Vector3().crossVectors(skyAxis,mwU).normalize();
 const bulgeDir=new T.Vector3(.42,.20,-.885).normalize();

 const sky=new T.Mesh(new T.SphereGeometry(38,48,32),new T.ShaderMaterial({
  uniforms:{
   cloud:{value:tile},
   axis:{value:skyAxis},
   mwU:{value:mwU},
   mwV:{value:mwV},
   bulgeDir:{value:bulgeDir},
   sun:{value:sunDir}
  },
  side:T.BackSide,depthWrite:false,
  vertexShader:vertex,fragmentShader:`
  varying vec3 v;uniform vec3 axis;uniform vec3 mwU;uniform vec3 mwV;
  uniform vec3 bulgeDir;uniform vec3 sun;uniform sampler2D cloud;
  float n1(vec2 p){return dot(texture2D(cloud,p),vec4(.48,.27,.16,.09));}
  float fbm(vec2 p){
   return n1(p)*.52+n1(p*2.13+vec2(.17,.41))*.27+n1(p*4.71+vec2(.53,.19))*.14+n1(p*9.8+.31)*.07;
  }
  void main(){
   vec3 d=normalize(v);
   // Seamless spherical coordinates in the Milky Way frame + pole-free domain warp.
   float wRaw=dot(d,axis);
   vec2 ringUV=vec2(dot(d,mwU),dot(d,mwV));
   vec2 p1=ringUV*1.12+vec2(wRaw*1.35,-wRaw*.95);
   vec2 p2=vec2(d.x*.92+d.z*.64,d.y*1.18-d.z*.41);
   vec2 warp=texture2D(cloud,p1*.52).rg-.5;
   vec2 warp2=texture2D(cloud,p2*.88+warp*.18).gb-.5;
   float n=fbm(p1*.95+warp*.26);
   float fine=fbm(p1*2.35+warp2*.22+vec2(.31,-.19));
   float wisps=fbm(p2*3.6-warp*.16+vec2(-.24,.47));

   // Deep pine-slate abyssal sky (avoid dead crushed black while preserving panel contrast).
   float zenith=smoothstep(-.65,.85,d.y);
   vec3 col=mix(vec3(.020,.038,.048),vec3(.010,.019,.029),zenith);
   // Gentle distant atmospheric wash so open space breathes subtly in stereo.
   col+=vec3(.014,.029,.033)*smoothstep(.15,.85,fine)*(1.-zenith*.45);
   col+=vec3(.009,.020,.025)*smoothstep(.35,.92,wisps)*.55;

   // Subtle ochre-gold low sun horizon warmth toward sunDir.
   float sunDot=max(0.,dot(d,sun));
   col+=vec3(.062,.042,.022)*pow(sunDot,6.);
   col+=vec3(.12,.082,.044)*pow(sunDot,30.)*.38;

   // Restrained, layered Milky Way river sweeping diagonally across the visible sky.
   float w=wRaw+.095*warp.x+.052*(n-.5)+.028*(fine-.5);
   float wideBand=exp(-w*w*8.2);
   float coreBand=exp(-pow((w+.018)*9.8,2.));
   float spineBand=exp(-pow((w-.008)*20.5,2.));
   float bulge=smoothstep(-.55,.88,dot(d,bulgeDir));

   // Carved dark dust absorption rifts for realistic galactic structure.
   float riftA=exp(-pow((w+.014+.075*(n-.5))*28.,2.))*smoothstep(.26,.72,fine);
   float riftB=exp(-pow((w-.034+.058*(fine-.5))*36.,2.))*smoothstep(.30,.76,wisps);
   float riftC=exp(-pow((w+.052+.04*(wisps-.5))*44.,2.))*smoothstep(.38,.78,n)*.55;
   float dustMask=clamp(1.-.76*riftA-.54*riftB-.36*riftC,.18,1.);

   // Palette: cool pine-slate outer mist, aged parchment & weathered ochre-bronze core.
   vec3 outerMist=vec3(.078,.124,.138);
   vec3 midNebula=vec3(.125,.152,.150);
   vec3 warmCore=vec3(.235,.186,.126);
   vec3 faintRose=vec3(.185,.124,.106);

   float cloudMass=smoothstep(.16,.84,n)*.68+smoothstep(.24,.88,fine)*.32;
   float cirrus=pow(max(0.,fine-.26)*1.45,1.85)*wideBand;
   float coreClump=pow(max(0.,n*.62+wisps*.38-.20)*1.38,1.55);

   vec3 mwTint=mix(outerMist,midNebula,smoothstep(.2,.8,coreBand));
   mwTint=mix(mwTint,warmCore,clamp(bulge*.68+warp2.x*.28+.10,0.,1.)*smoothstep(.08,.9,coreBand));
   mwTint=mix(mwTint,faintRose,smoothstep(.58,.92,wisps)*bulge*.22);

   float mwEnergy=wideBand*(.38+.62*cloudMass)*.46+coreBand*coreClump*.72+spineBand*coreClump*.44;
   col+=(mwTint*mwEnergy+vec3(.15,.17,.16)*cirrus*.26)*dustMask;

   // Soft cool abyssal depth veil behind the island sphere to separate foreground cleanly.
   col+=vec3(.014,.034,.038)*smoothstep(.55,1.,-d.z)*(.55+.45*fine);

   // Subtle micro-dither to prevent 8-bit banding in dark VR gradients.
   float dither=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
   col+=dither*.0038;

   gl_FragColor=vec4(max(col,vec3(0.)),1.);
  }`
 }));
 sky.material.forceSinglePass=true;
 sky.renderOrder=-200;parent.add(sky);

 // Pinpoint astronomical starfield (single draw call, natural blackbody tints, subtle scintillation).
 const points=[],texcoords=[],colors=[],phases=[],indices=[];
 const norm=new T.Vector3(),e=new T.Vector3(),a=new T.Vector3();
 const orient=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),skyAxis);
 // Low-chroma realistic star temperatures: parchment ivory, ochre-amber, silver-slate, pale ice, warm bronze.
 const palette=[[.95,.92,.84],[.98,.83,.62],[.76,.86,.92],[.89,.89,.86],[.88,.72,.54],[.82,.88,.86]];
 const total=14800;
 for(let i=0;i<total;i++){
  const u=tau*r();
  const tier=i/total;
  // 40% wide sky field, 34% broad Milky Way river, 26% tight galactic stardust core.
  const y=tier<.40?r()*2-1:tier<.74?(r()+r()+r()-1.5)*.34:(r()+r()+r()+r()-2.0)*.14;
  const l=sqrt(Math.max(0,1-y*y));
  norm.set(l*cos(u),y,l*sin(u)).applyQuaternion(orient);
  const inDust=tier>=.74;
  const k=Math.pow(r(),inDust?4.8:6.5),bright=i%127===1,far=22+13*r();
  // Crisp varied pinpoint angular sizes so stars read cleanly without bloated bubbles.
  const size=far*(bright?.0068+.0054*r():inDust?.0014+.0022*k:.0018+.0032*k);
  e.set(norm.z,0,-norm.x);
  if(e.lengthSq()<1e-5)e.set(1,0,0);
  e.normalize().multiplyScalar(size);
  a.crossVectors(norm,e);
  norm.multiplyScalar(far);
  const tone=palette[Math.floor(r()*palette.length)];
  const glow=bright?(.68+.24*r()):inDust?(.14+.38*k):(.20+.50*k);
  const ph=r()*tau;
  for(const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   points.push(norm.x+e.x*x+a.x*z,norm.y+e.y*x+a.y*z,norm.z+e.z*x+a.z*z);
   texcoords.push(x,z);
   colors.push(tone[0]*glow,tone[1]*glow,tone[2]*glow,bright?1:0);
   phases.push(ph);
  }
  const j=i*4;indices.push(j,j+1,j+2,j,j+2,j+3)
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));
 g.setAttribute('tint',new T.Float32BufferAttribute(colors,4));
 g.setAttribute('phase',new T.Float32BufferAttribute(phases,1));
 g.setIndex(indices);
 const starMat=new T.ShaderMaterial({
  uniforms:{uTime:{value:0}},
  transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`attribute vec4 tint;attribute float phase;varying vec2 s;varying vec4 c;varying float p;
  void main(){s=uv;c=tint;p=phase;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float uTime;varying vec2 s;varying vec4 c;varying float p;
  void main(){
   float d=length(s);
   if(d>1.)discard;
   float twinkle=.90+.10*sin(uTime*.78+p);
   float a=exp(-d*d*7.5)*twinkle;
   if(c.w>.5){
    // Tight Airy core with whisper-thin understated optical spikes.
    float core=exp(-d*9.5)*.94+.24*exp(-d*3.4);
    float spike=pow(max(0.,1.-d),2.8)*exp(-min(abs(s.x),abs(s.y))*64.)*.28;
    a=(core+spike)*twinkle;
   }
   gl_FragColor=vec4(c.rgb,clamp(a,0.,1.));
  }`
 });
 starMat.forceSinglePass=true;
 const stars=new T.Mesh(g,starMat);stars.renderOrder=-197;parent.add(stars);
 return time=>{starMat.uniforms.uTime.value=time}
}

function planet(parent,tile,center,radius,ringed,uSunWorld){
 const body=new T.Group();
 body.position.set(...center);
 body.lookAt(0,0,0);
 body.rotateZ(ringed?.26:-.52);
 body.rotateX(ringed?.22:.14);
 body.scale.setScalar(radius);

 // Precompute sun direction in body-local space so ring shadows stay exact under any VR rig pose.
 const sunLocal=sunDir.clone().applyQuaternion(body.quaternion.clone().invert()).normalize();

 const sphere=new T.Mesh(new T.SphereGeometry(1,64,42),new T.ShaderMaterial({
  uniforms:{cloud:{value:tile},flag:{value:ringed?1:0},uSun:uSunWorld},
  vertexShader:`varying vec3 v;varying vec3 vwn;varying vec3 vwp;
  void main(){
   v=position;
   vwn=normalize(mat3(modelMatrix)*normal);
   vec4 wp=modelMatrix*vec4(position,1.);
   vwp=wp.xyz;
   gl_Position=projectionMatrix*viewMatrix*wp;
  }`,
  fragmentShader:`varying vec3 v;varying vec3 vwn;varying vec3 vwp;
  uniform float flag;uniform sampler2D cloud;uniform vec3 uSun;
  float n1(vec2 p){return dot(texture2D(cloud,p),vec4(.48,.28,.16,.08));}
  void main(){
   vec3 n=normalize(v);
   vec3 wn=normalize(vwn);
   vec3 eye=normalize(cameraPosition-vwp);
   float ndl=dot(wn,uSun);
   float day=smoothstep(-.18,.68,ndl);
   float term=exp(-pow((ndl+.02)*5.2,2.))*smoothstep(-.38,.22,ndl);
   float fres=pow(1.-clamp(dot(wn,eye),0.,1.),3.4);

   vec3 base;
   vec3 atmCol;
   float microShade=1.;

   if(flag>.5){
    // Banded weathered-ochre / slate-umber gas giant (restrained, atmospheric).
    vec2 uv=vec2(atan(n.z,n.x)/6.28318+.5,n.y*.5+.5);
    vec4 f1=texture2D(cloud,vec2(uv.x*1.5,uv.y*2.4));
    float eddy=(f1.g-.5)*.065+(f1.b-.5)*.024+(f1.r-.5)*.012;
    float lat=n.y+eddy;
    float bands=.5+.28*sin(lat*14.)+.14*sin(lat*34.+f1.r*2.2)+.08*sin(lat*84.);
    float stormSpot=exp(-dot((vec2(uv.x-.38,lat+.18)*vec2(4.2,9.5)),(vec2(uv.x-.38,lat+.18)*vec2(4.2,9.5))));
    vec3 umber=vec3(.24,.17,.14);
    vec3 bronze=vec3(.50,.37,.24);
    vec3 parchment=vec3(.66,.58,.44);
    vec3 slateBand=vec3(.29,.35,.37);
    base=mix(umber,bronze,smoothstep(.15,.72,bands));
    base=mix(base,parchment,smoothstep(.66,.95,bands)*.65);
    base=mix(base,slateBand,smoothstep(.58,.86,f1.r)*smoothstep(.1,.7,1.-abs(n.y))*.32);
    base=mix(base,vec3(.44,.22,.17),stormSpot*.55);
    atmCol=vec3(.56,.46,.32);
   }else{
    // Rocky weathered moon with dark basaltic maria, parchment highlands, and subtle terminator relief.
    vec2 p=n.xy*.78+vec2(.21,-.14)*n.z;
    float h0=n1(p*1.15)*.56+n1(p*2.9+.37)*.28+n1(p*6.7+.12)*.16;
    float h1=n1(p*1.15+vec2(.022,.014))*.56+n1(p*2.9+.392)*.28+n1(p*6.7+.14)*.16;
    float ridge=(h1-h0)*14.;
    // Low sun grazing angle reveals subtle surface relief near the terminator.
    microShade=clamp(1.+ridge*(1.-day*.55)*smoothstep(-.16,.28,ndl),0.55,1.28);
    vec3 mare=vec3(.13,.19,.21);
    vec3 dust=vec3(.34,.35,.33);
    vec3 ridgeLight=vec3(.58,.54,.46);
    base=mix(mare,dust,smoothstep(.34,.58,h0));
    base=mix(base,ridgeLight,smoothstep(.57,.80,h0));
    // Sparse high-altitude mist veil.
    float haze=smoothstep(.60,.90,n1(p*1.9+vec2(.6,.2)))*.16;
    base=mix(base,vec3(.56,.60,.58),haze);
    atmCol=vec3(.34,.44,.47);
   }

   vec3 nightAmbient=vec3(.018,.029,.036);
   vec3 lit=base*vec3(1.06,.95,.80)*microShade;
   vec3 col=mix(nightAmbient,lit,day*.94);
   // Subtle ochre twilight band along the terminator.
   col+=vec3(.15,.085,.04)*term*(flag>.5?.52:.22);
   // Restrained Rayleigh limb scattering, strictly stronger on the sunlit crescent.
   float sunLimb=smoothstep(-.22,.58,ndl);
   col+=atmCol*fres*(.18+.48*sunLimb);

   gl_FragColor=vec4(col,1.);
  }`
 }));
 body.add(sphere);

 if(ringed){
  const rings=new T.Mesh(new T.RingGeometry(1.36,2.24,144).rotateX(-PI/2),new T.ShaderMaterial({
   side:T.DoubleSide,depthWrite:false,transparent:true,
   uniforms:{uSunLocal:{value:sunLocal}},
   vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 v;uniform vec3 uSunLocal;
   void main(){
    float d=length(v);
    float fine=.36+.16*sin(d*58.)+.12*sin(d*142.)+.09*sin(d*290.);
    // Cassini & subtle Encke divisions.
    float gapA=smoothstep(.0,.035,abs(d-1.835)-.025);
    float gapB=.45+.55*smoothstep(.0,.018,abs(d-2.06)-.008);
    float a=fine*(.24+.76*gapA)*gapB;
    a*=smoothstep(1.36,1.46,d)*(1.-smoothstep(2.05,2.24,d));

    // Exact planet-cast cylindrical shadow in body-local space (unit sphere radius = 1).
    float along=dot(v,uSunLocal);
    float perp=length(v-uSunLocal*along);
    float inShadow=(along<0.)?1.-smoothstep(.92,1.08,perp):0.;

    vec3 innerCol=vec3(.42,.34,.26);
    vec3 midCol=vec3(.64,.55,.41);
    vec3 outerCol=vec3(.31,.35,.35);
    vec3 ringCol=mix(innerCol,midCol,smoothstep(1.40,1.76,d));
    ringCol=mix(ringCol,outerCol,smoothstep(1.88,2.22,d)*.55);
    ringCol*=mix(1.,.14,inShadow);

    gl_FragColor=vec4(ringCol,a*.74);
   }`
  }));
  rings.renderOrder=-170;body.add(rings)
 }
 parent.add(body)
}

function armillary(parent){
 const ring=new T.Group(),base=new T.Group();
 parent.add(ring,base);

 // Ultra-subtle depth halo behind planet (no bright neon cyan bubble!).
 const aura=new T.Mesh(new T.PlaneGeometry(3.2,3.2),new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:vertex,
  fragmentShader:`varying vec3 v;void main(){
   float r=length(v.xy);
   float h=max(0.,r-.99);
   float inner=exp(-h*26.)*.16;
   float outer=exp(-h*7.5)*.055;
   vec3 col=mix(vec3(.24,.34,.35),vec3(.56,.44,.28),smoothstep(.98,1.16,r));
   gl_FragColor=vec4(col,inner+outer);
  }`
 }));
 aura.renderOrder=-150;ring.add(aura);

 // Precision shader-engraved weathered-bronze graduated dial (zero pixel aliasing in VR).
 const dialMat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{uTime:{value:0}},
  vertexShader:vertex,
  fragmentShader:`uniform float uTime;varying vec3 v;
  void main(){
   float r=length(v.xy);
   float ang=atan(v.y,v.x);
   float deg=mod(degrees(ang)+360.,360.);

   // Crisp concentric bronze hairlines.
   float rimInner=smoothstep(.0036,.0007,abs(r-1.132));
   float rimMain=smoothstep(.0042,.0009,abs(r-1.162));
   float rimOuter=smoothstep(.0028,.0006,abs(r-1.188));
   float bezelBand=smoothstep(1.132,1.136,r)*(1.-smoothstep(1.184,1.189,r))*.14;

   // Fine 1° / 5° / 10° / 30° astronomical degree graduations (seam-free analytic widths).
   float d1=abs(fract(deg+.5)-.5);
   float d5=abs(fract(deg/5.+.5)-.5)*5.;
   float d10=abs(fract(deg/10.+.5)-.5)*10.;
   float d30=abs(fract(deg/30.+.5)-.5)*30.;

   float tick1=(1.-smoothstep(.08,.22,d1))*step(1.153,r)*step(r,1.162)*.38;
   float tick5=(1.-smoothstep(.10,.26,d5))*step(1.147,r)*step(r,1.162)*.60;
   float tick10=(1.-smoothstep(.14,.34,d10))*step(1.136,r)*step(r,1.168)*.86;
   float tick30=(1.-smoothstep(.20,.44,d30))*step(1.124,r)*step(r,1.186)*.95;

   float alpha=max(max(rimInner*.52,rimMain*.82),max(rimOuter*.48,max(bezelBand,max(max(tick1,tick5),max(tick10,tick30)))));
   if(alpha<.01)discard;

   // Weathered bronze metallic variation + faint verdigris shadow patina.
   float sheen=.76+.24*sin(ang*2.+.65+uTime*.06);
   vec3 bronze=vec3(.56,.44,.27);
   vec3 brass=vec3(.79,.64,.40);
   vec3 patina=vec3(.31,.45,.43);
   vec3 col=mix(bronze,brass,sheen*(.5+.5*max(tick10,rimMain)));
   col=mix(col,patina,bezelBand*1.8+smoothstep(-.4,.9,-sin(ang+.4))*.16);

   gl_FragColor=vec4(col,clamp(alpha*.92,0.,1.));
  }`
 });
 dialMat.forceSinglePass=true;
 const dial=new T.Mesh(new T.RingGeometry(1.11,1.21,180),dialMat);
 dial.renderOrder=-127;ring.add(dial);

 // Subtle rotating bronze sighting arcs & slim cardinal finials.
 const arms=new T.Group();ring.add(arms);
 const brassMat=new T.MeshBasicMaterial({color:'#b8965c',transparent:true,opacity:.78,depthWrite:false,side:T.DoubleSide});
 const darkBronzeMat=new T.MeshBasicMaterial({color:'#6e5738',transparent:true,opacity:.68,depthWrite:false,side:T.DoubleSide});
 const patinaMat=new T.MeshBasicMaterial({color:'#486e6a',transparent:true,opacity:.48,depthWrite:false,side:T.DoubleSide});
 brassMat.forceSinglePass=darkBronzeMat.forceSinglePass=patinaMat.forceSinglePass=true;

 for(let s=0;s<2;s++){
  const arc=new T.Mesh(new T.RingGeometry(1.199,1.206,72,1,s*PI+.38,1.18),darkBronzeMat);
  arc.renderOrder=-124;arms.add(arc);
  const innerArc=new T.Mesh(new T.RingGeometry(1.106,1.112,64,1,s*PI+1.75,.72),patinaMat);
  innerArc.renderOrder=-125;arms.add(innerArc);
 }

 // Slim tapered cardinal needles (no chunky octahedra).
 const needleGeo=new T.OctahedronGeometry(1);
 const finials=new T.InstancedMesh(needleGeo,brassMat,8);
 const matrix=new T.Matrix4(),v=new T.Vector3();
 for(let i=0;i<8;i++){
  const a=i*tau/8,major=i%2===0;
  finials.setMatrixAt(i,matrix.makeRotationZ(a)
   .setPosition((major?1.192:1.178)*cos(a),(major?1.192:1.178)*sin(a),.002)
   .scale(v.set(major?.042:.020,major?.008:.006,.007)));
 }
 finials.renderOrder=-120;arms.add(finials);

 // Grounded weathered-bronze maritime compass plinth below the island globe.
 base.rotation.x=-PI/2;
 const baseMat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{uTime:{value:0}},
  vertexShader:vertex,
  fragmentShader:`uniform float uTime;varying vec3 v;
  void main(){
   float r=length(v.xy);
   float ang=atan(v.y,v.x);
   float deg=mod(degrees(ang)+360.,360.);

   // Concentric ancient nautical rings.
   float rOuter=smoothstep(.014,.003,abs(r-.84));
   float rMain=smoothstep(.021,.004,abs(r-.77));
   float rMid=smoothstep(.013,.003,abs(r-.59));
   float rInner=smoothstep(.008,.002,abs(r-.44));
   float plate=smoothstep(.85,.82,r)*.46;

   // 16-point faint windrose ticks.
   float d22=abs(fract(deg/22.5+.5)-.5)*22.5;
   float ticks=(1.-smoothstep(.45,1.2,d22))*step(.60,r)*step(r,.76)*.45;
   float d45=abs(fract(deg/45.+.5)-.5)*45.;
   float spokes=(1.-smoothstep(.4,1.1,d45))*step(.45,r)*step(r,.84)*.62;

   float alpha=max(plate,max(max(rOuter*.62,rMain*.88),max(max(rMid*.66,rInner*.38),max(ticks,spokes))));
   if(alpha<.01)discard;

   float sheen=.74+.26*cos(ang*2.-.4+uTime*.04);
   vec3 abyss=vec3(.045,.095,.11);
   vec3 bronze=vec3(.56,.43,.26)*sheen;
   vec3 verdigris=vec3(.28,.44,.42);
   vec3 col=abyss;
   col=mix(col,verdigris,max(rMid*.8,rInner*.65)+plate*.22);
   col=mix(col,bronze,clamp(max(max(rOuter,rMain),max(ticks,spokes)),0.,1.));
   gl_FragColor=vec4(col,clamp(alpha,0.,1.));
  }`
 });
 baseMat.forceSinglePass=true;
 const basePlate=new T.Mesh(new T.CircleGeometry(.88,128),baseMat);
 basePlate.renderOrder=-130;base.add(basePlate);

 const halo=new T.Mesh(new T.CylinderGeometry(.82,.75,.085,96,1,true),new T.MeshBasicMaterial({
  color:'#0d1d24',transparent:true,opacity:.58,depthWrite:false,side:T.DoubleSide
 }));
 halo.rotation.x=PI/2;halo.position.z=-.055;halo.renderOrder=-132;base.add(halo);

 return (time,r,center)=>{
  const y=center?.y??-.16,z=center?.z??-1.23,d=Math.hypot(y,z);
  ring.position.set(0,y*1.14,z*1.14);ring.lookAt(0,0,0);
  ring.scale.setScalar(r*1.14/Math.sqrt(1-(r/d)**2));
  arms.rotation.z=.016*sin(time*.22);
  dialMat.uniforms.uTime.value=time;
  baseMat.uniforms.uTime.value=time;
  base.position.set(0,y-r*1.205,z-.10);base.scale.setScalar(Math.min(r,.51))
 }
}

export function createCosmos(){
 const group=new T.Group();group.name='潮生纪 · 星海';
 const tile=cloudTexture(rng(1242));
 const updateSky=deepSky(group,rng(27411),tile);
 const uSunWorld={value:sunDir.clone()};
 const tmpQ=new T.Quaternion();
 planet(group,tile,[-10.6,5.25,-14],1.53,true,uSunWorld);
 planet(group,tile,[8.2,5.33,-16.5],.67,false,uSunWorld);
 planet(group,tile,[12.2,3.24,10.5],2.42,true,uSunWorld);
 planet(group,tile,[-10.1,-3.3,11.8],1.84,false,uSunWorld);
 const updateArmillary=armillary(group);
 const update=(time,r,center)=>{
  group.getWorldQuaternion(tmpQ);
  uSunWorld.value.copy(sunDir).applyQuaternion(tmpQ).normalize();
  updateSky(time);
  updateArmillary(time,r,center);
 };
 update(0,.41);
 return {group,update}
}
