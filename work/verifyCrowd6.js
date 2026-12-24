import * as T from 'three'
import {Tribe} from './sim.js'
import {createCrowd} from './crowd.js'
import {createWorkers} from './workerAssets.js'
document.addEventListener('DOMContentLoaded',async()=>{
const t=new Tribe(763);t.add(480-t.count);t.redistribute()
for(const p of t.people){const d=t.dest(p);p.x=d[0];p.y=d[1]}
t.tick(.1)
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,80);camera.position.z=9
const gl=new T.WebGLRenderer({antialias:true});gl.setSize(1440,900);document.body.appendChild(gl.domElement)
scene.add(new T.HemisphereLight(0xfffaf3,0xcebdab,1.58));const sun=new T.DirectionalLight(0xffecd4,2.1);sun.position.set(-2,3,2);scene.add(sun)
const globe=new T.Group();scene.add(globe)
const skins=createWorkers(globe),crowd=createCrowd(globe,skins)
await skins.ready
const hero=479;const p=t.people[hero]
const rows=[]
for(const xr of [false,true])for(const zoom of [1,3,13,36]){
 globe.rotation.set(p.y,-p.x,0,'XYZ')
 const pixel=300*zoom
 const d=new T.Vector3().setFromSphericalCoords(1+2/zoom,Math.PI/2-p.y,p.x)
 if(xr)crowd.projectXR(t,d,zoom)
 else crowd.project(t,720,450,pixel)
 globe.userData.followId=hero
 crowd.draw(t,new Set(),xr?hero:null,1000,1/30)
 const batches=globe.children.filter(b=>b.isInstancedMesh&&b.geometry.attributes.tideInfo)
 const main=batches.slice(0,2).flatMap(b=>Array.from({length:b.count},(_,i)=>b.geometry.attributes.tideInfo.getW(i)))
 const seen=batches.flatMap(b=>Array.from({length:b.count},(_,i)=>b.geometry.attributes.tideInfo.getW(i)))
 const sh={uniforms:{},vertexShader:'',fragmentShader:''};batches[0].material.onBeforeCompile(sh)
 const bones=sh.uniforms.tideBones.value.image.data
 if(seen.some(id=>!Array.from(bones.subarray(id*240,(id+1)*240)).every(Number.isFinite)))throw Error('bone matrices')
 if(!main.includes(hero)||new Set(seen).size!==seen.length)throw Error('hero '+main)
 camera.left=-720/pixel;camera.right=720/pixel;camera.top=450/pixel;camera.bottom=-450/pixel;camera.updateProjectionMatrix();gl.render(scene,camera)
 const err=gl.getContext().getError()
 rows.push({xr,zoom,people:t.count,visible:globe.userData.crowdStats.visible,hi:main.length,modelled:seen.length,tri:gl.info.render.triangles,calls:gl.info.render.calls,error:err})
}
document.body.dataset.rows=JSON.stringify(rows)
})
