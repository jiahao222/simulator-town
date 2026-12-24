import * as T from 'three'
import {sites,rng} from './sim.js'
const {sin,cos,PI}=Math,tau=PI*2
// Stereo-correct atmospheric feedback rendered in the planet's local coordinate frame.
// Soft feathered shaders replace hard geometric octahedra, plastic rings and cone flares.
const instColorVert=`
vec3 iColor=vec3(1.);
#ifdef USE_INSTANCING_COLOR
 iColor=instanceColor;
#endif`;

function shaderBatch(root,buckets,geo,count,vert,frag,uniforms={},blend=true){
 const mat=new T.ShaderMaterial({
  uniforms,
  vertexShader:vert,
  fragmentShader:frag,
  transparent:true,
  depthWrite:false,
  side:T.DoubleSide,
  blending:blend?T.AdditiveBlending:T.NormalBlending
 });
 mat.forceSinglePass=true;
 const m=new T.InstancedMesh(geo,mat,count);
 m.instanceMatrix.setUsage(T.DynamicDrawUsage);
 m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(count*3),3);
 m.instanceColor.setUsage(T.DynamicDrawUsage);
 m.frustumCulled=false;m.count=0;m.visible=false;m.renderOrder=3;
 buckets.push(m);root.add(m);return m;
}

export function createVRFx(globe){
 const pulses=[],r=rng(1537),samples=Array.from({length:220},()=>[r(),r(),r(),r()])
 const root=new T.Group();globe.add(root)
 const buckets=[]
 const uTime={value:0}

 // 1) Soft camera-facing dust motes / incense embers (2 tris/mote, true per-eye stereo billboard).
 const dust=shaderBatch(root,buckets,new T.PlaneGeometry(2,2),380,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   vUv=uv*2.-1.;
   ${instColorVert}
   vCol=iColor;
   mat4 m=modelViewMatrix*instanceMatrix;
   // Extract view-space basis lengths so world scale survives billboarding cleanly.
   float sx=length(m[0].xyz);
   float sy=length(m[1].xyz);
   vec4 center=m*vec4(0.,0.,0.,1.);
   center.xy+=position.xy*vec2(sx,sy);
   gl_Position=projectionMatrix*center;
  }`,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   float d=length(vUv);
   if(d>1.)discard;
   // Tight luminous pearl core + wide silky halo falloff (no hard diamond silhouette).
   float core=exp(-d*d*16.)*.72;
   float halo=exp(-d*d*4.0)*.28;
   float edge=1.-smoothstep(.62,1.,d);
   float a=clamp((core+halo)*edge,0.,1.);
   gl_FragColor=vec4(vCol,a);
  }`);

 // 2) View-aligned tapered mist-rain streaks (aligned along planet-local radial up axis).
 const rain=shaderBatch(root,buckets,new T.PlaneGeometry(1,1),200,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   vUv=uv;
   ${instColorVert}
   vCol=iColor;
   mat4 m=modelViewMatrix*instanceMatrix;
   vec3 center=m[3].xyz;
   float sx=length(m[0].xyz);
   float sy=length(m[1].xyz);
   vec3 upDir=normalize(m[1].xyz);
   vec3 eyeDir=normalize(-center);
   vec3 sideDir=cross(eyeDir,upDir);
   float sLen=length(sideDir);
   sideDir=sLen>1e-4?sideDir/sLen:vec3(1.,0.,0.);
   vec3 pos=center+sideDir*(position.x*sx)+upDir*(position.y*sy);
   gl_Position=projectionMatrix*vec4(pos,1.);
  }`,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   float w=1.-abs(vUv.x*2.-1.);
   float across=pow(max(0.,w),2.1);
   float along=smoothstep(0.,.30,vUv.y)*(1.-smoothstep(.62,1.,vUv.y));
   float a=across*along*.42;
   if(a<.004)discard;
   gl_FragColor=vec4(vCol,a);
  }`,{},false);

 // 3) Analytic feathered ground rings (zero hard plastic hoops, subtle engraved cadence).
 const rings=shaderBatch(root,buckets,new T.PlaneGeometry(2,2).rotateX(-PI*.5),72,`
  varying vec2 vLocal;varying vec3 vCol;
  void main(){
   vLocal=position.xz;
   ${instColorVert}
   vCol=iColor;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`,`
  uniform float uTime;
  varying vec2 vLocal;varying vec3 vCol;
  void main(){
   float d=length(vLocal);
   if(d>1.)discard;
   float ang=atan(vLocal.y,vLocal.x);
   // Crisp feathered primary band + soft outer atmospheric bloom + whisper-faint inner mist.
   float rim=exp(-pow((d-.88)/.028,2.))*.68;
   float halo=exp(-pow((d-.87)/.10,2.))*.20;
   float inner=smoothstep(.15,.84,d)*exp(-max(0.,.86-d)*4.2)*.06;
   // Delicate uneven brightness around the arc keeps rings organic, not flat CAD circles.
   float cadence=.78+.22*sin(ang*3.+uTime*.55);
   float fade=1.-smoothstep(.92,1.,d);
   float a=clamp((rim*cadence+halo+inner)*fade,0.,1.);
   if(a<.004)discard;
   gl_FragColor=vec4(vCol,a);
  }`,{uTime},true);

 // 4) Soft concentric rain ripples on water/stone (replaces chunky 9-sided polygons).
 const flecks=shaderBatch(root,buckets,new T.PlaneGeometry(2,2).rotateX(-PI*.5),140,`
  varying vec2 vLocal;varying vec3 vCol;
  void main(){
   vLocal=position.xz;
   ${instColorVert}
   vCol=iColor;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`,`
  varying vec2 vLocal;varying vec3 vCol;
  void main(){
   float d=length(vLocal);
   if(d>1.)discard;
   float r1=exp(-pow((d-.78)/.085,2.));
   float r2=exp(-pow((d-.46)/.075,2.))*.45;
   float a=(r1+r2)*(1.-smoothstep(.84,1.,d))*.34;
   if(a<.004)discard;
   gl_FragColor=vec4(vCol,a);
  }`,{},false);

 // 5) Cylindrical-billboard soft light veils (replaces rigid 8-sided plastic cones).
 const flare=shaderBatch(root,buckets,new T.PlaneGeometry(1,1),56,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   vUv=uv;
   ${instColorVert}
   vCol=iColor;
   mat4 m=modelViewMatrix*instanceMatrix;
   vec3 center=m[3].xyz;
   float sx=length(m[0].xyz);
   float sy=length(m[1].xyz);
   vec3 upDir=normalize(m[1].xyz);
   vec3 eyeDir=normalize(-center);
   vec3 sideDir=cross(eyeDir,upDir);
   float sLen=length(sideDir);
   sideDir=sLen>1e-4?sideDir/sLen:vec3(1.,0.,0.);
   // Gently widen upward like a soft beam of scattered light.
   float spread=.72+.58*uv.y;
   vec3 pos=center+sideDir*(position.x*sx*spread)+upDir*(position.y*sy);
   gl_Position=projectionMatrix*vec4(pos,1.);
  }`,`
  varying vec2 vUv;varying vec3 vCol;
  void main(){
   float x=abs(vUv.x*2.-1.);
   float across=exp(-x*x*5.2)*(1.-smoothstep(.65,1.,x));
   float along=smoothstep(0.,.18,vUv.y)*pow(max(0.,1.-vUv.y),1.9);
   float a=clamp(across*along*.24,0.,1.);
   if(a<.003)discard;
   gl_FragColor=vec4(vCol,a);
  }`,{},true);

 const mat=new T.Matrix4(),v=new T.Vector3(),e=new T.Vector3(),u=new T.Vector3(),z=new T.Vector3()
 // Restrained epic-fantasy palette: weathered ochre-gold, muted pine-mist, warm parchment, bronze.
 const tmp=new T.Color()
 const gold=new T.Color('#c89c57')
 const bronze=new T.Color('#a47942')
 const mist=new T.Color('#80aeb4')
 const rainBlessed=new T.Color('#96c2c4')
 const ivory=new T.Color('#ded1b2')

 function put(b,x,y,h,s,sy,color,intensity=1){
  if(b.count>=b.instanceMatrix.count||s<.00001||sy<.00001)return;
  e.set(cos(x),0,-sin(x));u.set(sin(x)*cos(y),sin(y),cos(x)*cos(y));z.crossVectors(e,u)
  mat.makeBasis(e,u,z).setPosition(u.multiplyScalar(h)).scale(v.set(s,sy,s))
  b.setMatrixAt(b.count,mat);
  b.setColorAt(b.count++,tmp.copy(color).multiplyScalar(intensity))
 }
 function ping(x,y,color='#d4ab62'){
  if(!Number.isFinite(x)||!Number.isFinite(y))return
  // Soften incoming bright/neon hex tones so additive halos stay elegant over sunlit stone.
  const col=new T.Color(color).lerp(ivory,.16)
  const lum=.299*col.r+.587*col.g+.114*col.b
  if(lum>.78)col.multiplyScalar(.78/lum)
  pulses.push({x,y,col,start:null});if(pulses.length>5)pulses.shift()
 }
 function ring(x,y,r,c,a){put(rings,x,y,Math.sqrt(Math.max(.01,1.024**2-r*r)),r*1.12,1,c,a)}
 function smoothEnv(f){return Math.min(1,f/.08)}
 function draw(t,clock=performance.now()){
  const tt=t.time;uTime.value=tt
  for(const b of buckets)b.count=0
  if(t.buff[0]>0||t.season?.id==='rain'){
   const blessed=t.buff[0]>0,[x,y]=sites[blessed?0:4]
   const rainCol=blessed?rainBlessed:mist
   for(let i=0;i<185;i++){
    const [a,b,c,k]=samples[i]
    const ru=x+(a-.5)*(blessed?.48:1.52),rv=y+(b-.5)*(blessed?.38:.84)
    const f=(tt*(1.18+.38*k)+c)%1
    if(f<.90)put(rain,ru,rv,1.022+.265*(.90-f),.0032+.0014*k,.028+.032*a,rainCol,.85)
    else put(flecks,ru,rv,1.018,.006+.042*(f-.90),1,rainCol,(1-(f-.90)/.10)*.75)
   }
  }
  for(const job of [2,3]){
   if(job===2?t.buff[1]<=0:!t.pending)continue
   const [x,y]=sites[job],rad=job===3?.104:.152
   const breathe=.84+.16*sin(tt*1.35+job)
   // Subtle sacred bronze-gold ground aura (won't wash out temple roof tiles).
   ring(x,y,rad,gold,(job===3?.38:.32)*breathe)
   ring(x,y,rad*.72,bronze,.18*breathe)
   // Delicate soft light veil rising softly above the shrine/forge.
   put(flare,x,y,1.085,rad*.82,.165,gold,(job===3?.46:.36)*breathe)
   for(let i=0;i<30;i++){
    const [a,b,c,k]=samples[i]
    const f=(tt*(.34+.18*k)+c)%1
    const q=tau*a+tt*.32+sin(tt*.7+i)*.18
    const d=rad*(.38+.74*b)
    const dx=x+d*sin(q)/cos(y),dy=y+d*cos(q)
    const env=sin(f*PI)
    const moteR=.0028+.0032*k
    put(dust,dx,dy,1.024+f*.21,moteR*env,moteR*env*1.12,i%3?gold:ivory,(.46+.24*k)*env)
    if(i%10===0)put(flare,dx,dy,1.062,.028,.095+.025*sin(tt*1.2+i),gold,.28*breathe)
   }
  }
  for(let i=pulses.length-1;i>=0;i--){
   let pulse=pulses[i],{x,y,col}=pulse;pulse.start??=clock
   let f=(clock-pulse.start)/2150
   if(f>=1){pulses.splice(i,1);continue}
   const ease=1-(1-f)**3
   const gain=Math.min(1,(1-f)*1.55)*smoothEnv(f)
   const rad=.018+.195*ease
   // Restrained soft outer halo + trailing inner echo (replaces glaring white double-hoop).
   ring(x,y,rad,col,.48*gain)
   ring(x,y,rad*.78,col,.22*gain)
   put(flare,x,y,1.105,.095*(.65+.35*ease),.21,col,.50*gain)
   for(let j=0;j<32;j++){
    const [a,b,c,k]=samples[j]
    const q=tau*a+f*.52
    const d=rad*(.28+.82*b)
    const h=1.026+.185*c*sin(f*PI)
    const moteR=(.0026+.0030*k)*(.65+.35*gain)
    put(dust,x+sin(q)*d/cos(y),y+cos(q)*d,h,moteR,moteR*1.08,j%4?col:ivory,.58*gain)
   }
  }
  if(t.knowledge?.grace)for(const p of t.people){
   if(!(p.graceUntil>tt))continue
   const gain=Math.min(1,p.graceUntil-tt)
   ring(p.x,p.y,.027,ivory,.69*gain)
   put(flare,p.x,p.y,1.075,.047,.13,gold,.48*gain)
   for(let i=0;i<8;i++){
    const a=tt*1.5+tau*i/8,h=(i/8+tt*.51)%1
    put(dust,p.x+.017*sin(a),p.y+.017*cos(a),1.026+h*.078,.0036,.0046,ivory,gain*sin(h*PI))
   }
  }
  // Persistent gather point: calm mist-teal ring, slow orbiting motes, gentle core beacon.
  let mark=t.people.find(p=>p.job===4&&p.until>tt&&p.spot)
  if(mark){
   const [x,y]=mark.spot,rad=Math.min(.24,.026+Math.sqrt(mark.total||1)*.0105)
   const breathe=.85+.15*sin(tt*2.1)
   ring(x,y,rad,mist,.42*breathe)
   ring(x,y,rad*.64,mist,.16)
   for(let j=0;j<10;j++){
    const q=j*tau/10+tt*.44
    put(dust,x+sin(q)*rad/cos(y),y+cos(q)*rad,1.036+.006*sin(tt*1.8+j),.0044,.0048,mist,.58)
   }
   put(dust,x,y,1.084+.013*sin(tt*2.8),.0095,.0105,ivory,.68*breathe)
   put(flare,x,y,1.078,.046,.125,mist,.46*breathe)
  }
  for(let b of buckets){
   b.visible=!!b.count
   if(b.visible){
    b.instanceMatrix.needsUpdate=true
    if(b.instanceColor)b.instanceColor.needsUpdate=true
   }
  }
 }
 function dispose(){for(let b of buckets){b.dispose();b.geometry.dispose();b.material.dispose()}globe.remove(root)}
 return {ping,draw,dispose,show(b){root.visible=b}}
}
