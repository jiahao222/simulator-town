import * as T from 'three'

// Both models are Y-up, +Z forward. These are measurements of the two Tripo bind poses.
// A row of the bone texture is one citizen. Neither LOD changes nor job changes reset a pose.
const bindPoses=[
 {shoulder:.106,upper:.242,palm:.41,armY:.762,armZ:-.031,handY:.775,handZ:.003,hip:.056,knee:.078,ankle:.1},
 {shoulder:.099,upper:.227,palm:.39,armY:.762,armZ:-.022,handY:.766,handZ:-.023,hip:.047,knee:.046,ankle:.034}
]
const bones=15,capacity=480,H=55.8
const smooth=(a,b,x)=>{const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)}
// At most two matrices per vertex. Split the sleeve at the armpit and keep the tunic
// centre on the pelvis so that alternating strides do not tear its front panel.
export function bindWeights(geo,female){
 const p=geo.attributes.position,skin=new T.BufferAttribute(new Float32Array(p.count*3),3)
 const spec=bindPoses[+female]
 for(let j=0;j<p.count;j++){
   const x=p.getX(j),y=p.getY(j),u=Math.abs(x),base=x<0?3:9
   let a=0,b=1,q=smooth(.475,.585,y)
   if(y<.475){
    if(y<.101){a=base+1;b=a+1;q=smooth(.097,.05,y)}
    else if(y<.311){a=base;b=a+1;q=smooth(.3,.218,y)}
    else{b=base;q=smooth(.475,.337,y)*(1-smooth(.306,.379,y)*(1-smooth(.001,.067,u)))}
   }else if(u>spec.shoulder-.026&&y>.65&&y<.828){
    if(u<spec.upper-.042){a=1;b=base+3;q=smooth(spec.shoulder-.026,spec.shoulder+.047,u)*smooth(.65,.713,y)}
    else if(u<spec.palm-.064){a=base+3;b=a+1;q=smooth(spec.upper-.042,spec.upper+.05,u)}
    else{a=base+4;b=a+1;q=smooth(spec.palm-.063,spec.palm-.014,u)}
   }else if(y>.797){a=1;b=2;q=smooth(.797,.858,y)}
   if(geo.attributes.fjordWeave?.getW(j)===3){a=1;b=2;q=1}
   skin.setXYZ(j,a,b,q)
 }
 geo.setAttribute('tideBind',skin)
 return skin
}
const preamble=`
uniform highp sampler2D tideBones;
attribute vec3 tideBind;
attribute vec4 tideInfo;
attribute vec4 tideLook;
attribute vec2 handGrip;
attribute vec4 fjordWeave;
varying vec4 vLayer; varying vec3 vWarp;
varying vec4 vTideDye;
varying vec2 vTideFace;
varying float vTideGrey;
mat4 tideMatrix(float boneId){
 ivec2 offset=ivec2(int(boneId)*4,int(tideInfo.w));
 return mat4(texelFetch(tideBones,offset,0),texelFetch(tideBones,offset+ivec2(1,0),0),
 texelFetch(tideBones,offset+ivec2(2,0),0),texelFetch(tideBones,offset+ivec2(3,0),0));
}
`
function skinned(material,texture,female,depth){
 material.customProgramCacheKey=()=> 'tide-citizen-v2-'+Number(female)+'-'+Number(depth)
 material.onBeforeCompile=shader=>{
   shader.uniforms.tideBones={value:texture}
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+preamble)
    .replace('void main() {',`void main() {
     vLayer=fjordWeave;vWarp=position;
     if(fjordWeave.a>1.5 && fjordWeave.a<2.5)vLayer.rgb*=mix(vec3(1.),tideInfo.rgb,.45);
     if(fjordWeave.a>2.5)vLayer.rgb*=.66+.62*fract(tideLook.x*.271+.52);
     mat4 tidePose=(1.-tideBind.z)*tideMatrix(tideBind.x)+tideBind.z*tideMatrix(tideBind.y);
     float cloth=smoothstep(.363,.416,position.y)*(1.-smoothstep(.793,.821,position.y))*(1.-smoothstep(.213,.264,abs(position.x)));
     vTideDye=vec4(tideInfo.xyz,cloth);
     float pigment=fract((tideLook.x+1.)*.618034);
     float hair=smoothstep(.907,.94,position.y);
     float grey=smoothstep(55.,80.,tideLook.y);
     vTideFace=vec2(hair*smoothstep(.811,.96,pigment),
       (.79+.32*fract(tideLook.x*.57+.62))*smoothstep(.795,.846,position.y));
     vTideGrey=hair*grey*(.62+.38*smoothstep(.035,.095,abs(position.x)));
    `)
    .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=mat3(tidePose)*objectNormal;')
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    vec3 hand=position;
    float closed=position.x>0.?handGrip.y:handGrip.x;
    float tip=max(0.,abs(position.x)-${female?'.39':'.41'});
    float curl=clamp(tip*36.,0.,2.34)*closed;
    hand.x+=sign(position.x)*tip*(cos(curl*.82)-1.);
    hand.y-=tip*.58*sin(curl*.86);
    transformed=(tidePose*vec4(hand,1.)).xyz;`)
   if(!depth){
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=max(.63,roughnessFactor);')
    shader.fragmentShader='varying vec4 vLayer; varying vec3 vWarp; varying vec4 vTideDye; varying vec2 vTideFace; varying float vTideGrey;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    if(vLayer.w>.5){
     float grain=texture2D(map, vWarp.xy*vec2(5.,2.)+vWarp.zy*vec2(3.1,.8)+.35).g;
     float angle=atan(vWarp.x,vWarp.z);
     float fine=sin(vWarp.y*1800.+angle*56.)*cos(vWarp.y*920.-angle*39.);
     float fold=.5+.5*sin(30.*angle+vWarp.y*32.+sin(angle*14.+vWarp.y*68.));
     vec3 dyedThread=vLayer.rgb*(.81+.22*fold+.14*fine);
     if(vLayer.w>2.5){
      float fiber=sin(angle*122.+vWarp.y*52.+sin(36.*angle+vWarp.y*32.));
      dyedThread*=.86+.24*fiber+.16*fold;
     }
     diffuseColor.rgb=dyedThread*clamp(.77+.85*grain,.71,1.24);
    }else{
    vec3 dyed=diffuseColor.rgb;
    float primary=${female?'dyed.r-dyed.g':'dyed.b-dyed.r'};
    float luma=dot(dyed,vec3(.243,.672,.085));
    float mask=smoothstep(.055,.32,primary/(luma+.018))*vTideDye.w;
    diffuseColor.rgb=mix(dyed,luma*vTideDye.rgb,.92*mask);
    diffuseColor.rgb*=vTideFace.y>.65?vTideFace.y:1.;
    diffuseColor.rgb+=vec3(.105,.099,.085)*vTideFace.x*smoothstep(.003,.051,luma);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.71,.68),vTideGrey);
    }
   `)
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <normal_fragment_maps>','if(vLayer.w<.5){\n#include <normal_fragment_maps>\n}')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nif(vLayer.w>.5)totalEmissiveRadiance=vec3(0.);')
   }
 }
 return material
}
// Natural plant/mineral dyes, three families per trade, expressed as linear multipliers.
const dye=[
 [[1.52,1.04,.47],[.66,1.11,.76],[1.75,.72,.44]],
 [[.47,1.13,1.16],[.73,1.05,.63],[1.58,.81,.45]],
 [[.53,1.07,1.61],[2.12,.62,.44],[.5,1.16,1.03]],
 [[1.27,.77,1.66],[1.96,.68,.4],[.88,.96,1.48]],
 [[1.04,1.01,.92],[.68,1.1,1.13],[1.55,.91,.64]],
 [[.42,.84,1.16],[.97,.58,.35],[.4,.65,.81]]
]
export function makeWorkerSkins(root){
 const data=new Float32Array(capacity*bones*16)
 const texture=new T.DataTexture(data,4*bones,capacity,T.RGBAFormat,T.FloatType)
 texture.minFilter=texture.magFilter=T.NearestFilter
 texture.generateMipmaps=false
 const grip=new Float32Array(2*capacity),meshes=[],matrix=new T.Matrix4(),local=new T.Matrix4(),turnM=new T.Matrix4(),quat=new T.Quaternion()
 const from=new T.Vector3(),to=new T.Vector3(),scale=new T.Vector3(),pivot=new T.Vector3()
 let row=0,spec=bindPoses[0],fineCount=0,maxFine=16,frame=1,jaw=1
 function bind(models){
  for(let n=0;n<4;n++){
   const female=n%2===1,high=n<2
   const geo=models[n].geometry,material=models[n%2].material.clone()
   material.roughness=.94;material.metalness=.14
   material.map.anisotropy=4;material.normalScale.set(.66,.66)
   material.emissiveMap=material.map;material.emissive.setScalar(.042)
   if(!high){material.normalMap=null;material.roughnessMap=null;material.metalnessMap=null;material.aoMap=null}
   bindWeights(geo,female)
   const colors=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4)
   colors.setUsage(T.DynamicDrawUsage);geo.setAttribute('tideInfo',colors)
   geo.setAttribute('tideLook',new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage))
   geo.setAttribute('handGrip',new T.InstancedBufferAttribute(new Float32Array(2*capacity),2).setUsage(T.DynamicDrawUsage))
   const m=new T.InstancedMesh(geo,skinned(material,texture,female,false),capacity)
   m.name=(female?'海岛女工匠':'海岛木匠')+(high?' · 近景':' · 中景')
   m.customDepthMaterial=skinned(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),texture,female,true)
   m.receiveShadow=true;m.castShadow=high;m.frustumCulled=false;m.count=0;m.visible=false
   m.instanceMatrix.setUsage(T.DynamicDrawUsage)
   meshes.push(m);root.add(m)
  }
 }
 function begin(xr,mobile){fineCount=0;maxFine=mobile?5:xr?10:14;for(const m of meshes)m.count=0}
 function claim(i,j,px,base,focus,builder,onScreen=true,sex=null,lookSeed=null,age=0){
  if(meshes.length!==4||i<0||i>=capacity)return null
  const v=Number.isFinite(lookSeed)?Math.floor(lookSeed):i
  const female=sex==='f'?1:sex==='m'?0:((v*17+2)%11<5?1:0)
  const fine=focus||(px>67&&onScreen&&fineCount<(builder?maxFine:Math.max(3,maxFine-5)))
  if(fine)fineCount++
  const m=meshes[female+(fine?0:2)],idx=m.count++
  m.setMatrixAt(idx,base)
  const c=dye[j][(v*7+Math.floor(v/4))%3],tone=.87+.25*((v*547)%31)/31
  m.geometry.attributes.tideInfo.setXYZW(idx,c[0]*tone,c[1]*tone,c[2]*tone,i)
  m.geometry.attributes.tideLook.setXYZW(idx,v,Number.isFinite(age)?Math.max(0,age):0,0,0)
  row=i*bones*16;spec=bindPoses[female]
  frame=.94+.15*((v*41+8)%29)/29;jaw=.94+.12*((v*31+12)%17)/17
  return pose
 }
 function store(id,x,y,z,X,Y,Z){
  matrix.setPosition(X,Y,Z).multiply(local.makeTranslation(-x,-y,-z)).toArray(data,row+id*16)
 }
 function rot(id,rx,ry,x,y,z,X,Y,Z,k=H){
  matrix.makeRotationX(rx)
  if(ry)matrix.multiply(turnM.makeRotationY(ry))
  matrix.scale(scale.set(k*(id===2?jaw:id<=1?frame:1),k,k*(id<=1?frame:1)))
  store(id,x,y,z,X,Y,Z)
 }
 // Align the bind segment with the IK segment. Scale only its longitudinal axis,
 // leaving the girth of arms, rolled sleeves and boots independent of reach.
 function limb(id,x,y,z,x1,y1,z1,X,Y,Z,X1,Y1,Z1,wide=H){
  from.set(x1-x,y1-y,z1-z);to.set(X1-X,Y1-Y,Z1-Z)
  const stretch=to.length()/from.length()
  from.normalize();to.normalize()
  quat.setFromUnitVectors(from,to)
  matrix.makeRotationFromQuaternion(quat)
  const a=from.x,b=from.y,c=from.z,d=stretch-wide
  matrix.multiply(local.set(wide+d*a*a,d*a*b,d*a*c,0,d*a*b,wide+d*b*b,d*b*c,0,d*a*c,d*b*c,wide+d*c*c,0,0,0,0,1))
  store(id,x,y,z,X,Y,Z)
 }
 const pose={
  body(y,z,tilt,nod,turn){
   rot(0,tilt*.3,0,0,.51,0,0,y,z)
   rot(1,tilt,0,0,.51,0,0,y,z)
   pivot.set(0,.835,0).applyMatrix4(matrix)
   rot(2,tilt+nod,turn,0,.835,0,pivot.x,pivot.y,pivot.z)
  },
  leg(s,y,z,x,ky,kz,fy,fz,pitch){
   const b=s<0?3:9,h=spec.hip*s,k=spec.knee*s,f=spec.ankle*s
   limb(b,h,.508,0,k,.253,-.009,s*2.85,y,z,x,ky,kz)
   limb(b+1,k,.253,-.009,f,.055,-.019,x,ky,kz,x,fy+3.1,fz)
   rot(b+2,pitch,0,f,.055,-.019,x,fy+3.1,fz)
  },
  arm(s,sx,sy,sz,ex,ey,ez,hx,hy,hz,holding=false,roll=0){
   grip[row/(bones*8)+(s>0?1:0)]=holding?1:.12
   const b=s<0?6:12,u=spec.upper*s,h=spec.palm*s,y=spec.armY,z=spec.armZ
   limb(b,s*spec.shoulder,y,z,u,y,z,sx,sy,sz,ex,ey,ez,53)
   limb(b+1,u,y,z,h,spec.handY,spec.handZ,ex,ey,ez,hx,hy,hz,53)
   matrix.makeRotationFromQuaternion(quat)
   if(roll)matrix.multiply(turnM.makeRotationX(-s*roll))
   matrix.scale(scale.set(39,53,53))
   store(b+2,h,spec.handY,spec.handZ,hx,hy,hz)
  }
 }
 function end(){
  let triangles=0
  for(const m of meshes){
   m.visible=m.count>0
   if(m.visible){
    const info=m.geometry.attributes.tideInfo,fingers=m.geometry.attributes.handGrip,look=m.geometry.attributes.tideLook
    for(let i=0;i<m.count;i++){const j=info.getW(i)*2;fingers.setXY(i,grip[j],grip[j+1])}
    m.instanceMatrix.needsUpdate=info.needsUpdate=look.needsUpdate=fingers.needsUpdate=true
    triangles+=m.count*(m.geometry.index?.count||m.geometry.attributes.position.count)/3
   }
  }
  if(triangles)texture.needsUpdate=true
  return triangles
 }
 return {bind,begin,claim,end}
}

