import * as T from 'three'
import {softenForeground} from './followFade.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import lionData from './models/lion.glb'
import {buildSpire} from './northSpire.js'
import templeData from './models/shrine.glb'

import {makeLionRig,paintWeights} from './lionRig.js'
import {beastPose} from './beastCombat.js'
import {createBeastFX} from './beastFX.js'
import {beastAudio} from './music.js'

// The two Tripo exports are embedded at build time. There is no network or account dependency at runtime.
async function decode(data,name){
 const buffer=data.byteLength===data.buffer.byteLength?data.buffer:data.slice().buffer
 const {scene}=await new GLTFLoader().parseAsync(buffer,'')
 const mesh=scene.getObjectByProperty('isMesh',true)
 if(!mesh?.material.map||!mesh.material.normalMap||!mesh.material.roughnessMap)throw Error('Missing PBR texture on '+name)
 const mat=mesh.material
 mesh.name=name
 mat.map.anisotropy=4
 mat.normalMap.anisotropy=2
 mat.metalness=.62
 mat.roughness=.91
 mat.emissiveMap=mat.map
 mat.emissive.setScalar(.044)
 mesh.castShadow=mesh.receiveShadow=true
 mat.color.setScalar(1.024)
 return mesh
}

function bindLion(model,parent){
 const mat=model.material.clone(),rig=makeLionRig()
 const skin=new T.SkinnedMesh(model.geometry,mat)
 skin.name=model.name
 skin.castShadow=skin.receiveShadow=true
 skin.add(rig.root)
 skin.updateMatrixWorld(true)
 skin.bind(new T.Skeleton(rig.joints,rig.inverse))
 skin.scale.setScalar(.281)
 skin.frustumCulled=false
 parent.add(skin)
 const fx=createBeastFX(parent)
 mat.transparent=true
 return function animate(time,u){
  const pose=rig.applyPose(beastPose(time,u))
  const {rage,hit,wind,fade,roar}=pose
  const glow=.45*rage+.39*wind+.15*roar+1.35*fade
  mat.emissive.setRGB(.057+glow+hit*1.6,.042+hit*1.17+.28*glow,.036+hit*.9)
  mat.opacity=1-fade
  skin.visible=fade<.998
  fx(pose)
  beastAudio(pose)
  return pose
 }
}

// Follow the local surface curvature. Temple inlay has one quarter per unlocked power.
function ceremony(mount){
 const geo=new T.RingGeometry(.094,.214,120,14)
 geo.rotateX(-Math.PI*.5)
 const p=geo.attributes.position
 for(let i=0;i<p.count;i++){
  const d2=p.getX(i)**2+p.getZ(i)**2
  p.setY(i,Math.sqrt(1.011**2-d2)-1.006)
 }
 const uniforms={rank:{value:1},age:{value:9},ready:{value:0},t:{value:0}}
 const mat=new T.ShaderMaterial({
  depthWrite:false,transparent:true,uniforms,
  vertexShader:`
    varying vec2 pos;
    void main(){pos=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec2 pos;
    uniform float t,age,ready,rank;
    float band(float d,float w,float aa){return 1.-smoothstep(w,w+aa,abs(d));}
    void main(){
     float r=length(pos),a=atan(pos.x,pos.y)+3.14159265;
     float aa=max(.00035,fwidth(r)*.70);
     float phase=fract(a*0.63661977);
     float bright=1.-step(rank,floor(a*0.63661977));
     float gate=smoothstep(.018,.04,min(phase,1.-phase));
     float ring=band(r-.110,.00073,aa)+.8*band(r-.117,.00044,aa);
     float ticks=band(r-.1135,.0029,aa)*step(.965,cos(48.*a));
     float rhombus=abs(phase-.50)*.135+abs(r-.1135);
     float jewel=band(rhombus-.007,.0008,aa)+band(rhombus,.0026,aa);
     float sigil=min(1.,(ring+ticks+jewel)*gate);
     float flare=ready*(.55+.45*sin(t*3.+4.*a));
     float wave=band(r-.103-.097*age,.0015,aa+.004)*(1.-smoothstep(.0,1.05,age));
     vec3 tone=mix(vec3(.12,.32,.31),vec3(1.,.89,.51),bright);
     tone=mix(tone,vec3(1.,1.,.93),max(wave,flare));
     float strength=clamp(sigil*(.37+.49*bright+.26*flare)+wave*.92,0.,1.);
     gl_FragColor=vec4(tone,strength);
    }
  `
 })
 const inlay=new T.Mesh(geo,mat)
 mount.add(inlay)
 let last=-1,changed=-10
 return (time,state,pending)=>{
  const value=state?.divinity??0
  if(value!==last&&last>=0)changed=time
  last=value
  uniforms.t.value=time
  uniforms.age.value=time-changed
  uniforms.ready.value=pending?1:0
  uniforms.rank.value=state?.rank??1
 }
}

export function createTripoArt(){
 const assets={ceremony}
 const status=document.body.dataset
 status.tripo='loading'
 const shrine=decode(templeData,'霜湾圣所').then(mesh=>{buildSpire(mesh);softenForeground(mesh.material);assets.shrine=mesh})
 const beast=decode(lionData,'赤角兽王').then(mesh=>{
  const skin=paintWeights(mesh.geometry.attributes.position,makeLionRig())
  mesh.geometry.setAttribute('skinIndex',new T.BufferAttribute(skin.joints,4))
  mesh.geometry.setAttribute('skinWeight',new T.BufferAttribute(skin.weights,4))
  assets.makeLion=parent=>bindLion(mesh,parent)
 })
 Promise.all([shrine,beast]).then(()=>{status.tripo='ready'}).catch(error=>{
  status.tripo='fallback'
  console.warn('无法解码 Tripo 模型，保留对应的简化造型。',error)
 })
 return assets
}

