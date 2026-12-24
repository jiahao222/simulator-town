import * as T from 'three'
import {createCrowd} from './crowd.js'
import {createWorkers} from './workerAssets.js'
document.addEventListener('DOMContentLoaded',async()=>{
const scene=new T.Scene(),camera=new T.OrthographicCamera(-.053,.053,.033125,-.033125,.01,6)
camera.position.set(0,.038,.23);camera.lookAt(0,.027,0)
const gl=new T.WebGLRenderer({antialias:true});gl.setPixelRatio(1.45);gl.setSize(1440,900);document.body.appendChild(gl.domElement)
scene.background=new T.Color(0x243135)
scene.add(new T.HemisphereLight(0xfffaf3,0xcebdab,1.6))
const sun=new T.DirectionalLight(0xffecd4,2.1);sun.position.set(-2,3,2);scene.add(sun)
const rim=new T.DirectionalLight(0xd0eeff,2.3);rim.position.set(1,1,-1.7);scene.add(rim)
const globe=new T.Group();scene.add(globe)
const skins=createWorkers(globe),crowd=createCrowd(globe,skins)
await skins.ready
globe.rotation.x=-Math.PI*.5;globe.position.y=-1.0106
const t={time:1,accepted:0,count:2,people:[]}
const set=new Set()
window.pose=(kind='timber',yaw=.32,role='toStock',u=.7,phase=1.3)=>{
 t.people=[0,1].map(i=>({i,x:(i-.5)*.05,y:0,walk:role==='toStock',job:2,home:phase+i*1.6,ang:i===0?-yaw:yaw,buildId:'demo',partRole:role,actionT:u,haulLog:role==='toStock',haulKind:kind}))
 const a={...t}
 crowd.project(a,720,450,12500)
 crowd.draw(a,set,null,0,1/30)
 gl.render(scene,camera)
}
window.pose()
document.body.dataset.loaded='1'
})
