import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import male from './models/carpenter.glb'
import female from './models/artisan.glb'
document.addEventListener('DOMContentLoaded',async()=>{
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1.04,1.04,.65,-.65,.05,12);
camera.position.set(0,.52,3);camera.lookAt(0,.52,0)
const gl=new T.WebGLRenderer({antialias:true});gl.setSize(1440,900);document.body.appendChild(gl.domElement)
scene.background=new T.Color(0x243135)
scene.add(new T.HemisphereLight(0xfffaf3,0xcebdab,1.6))
const sun=new T.DirectionalLight(0xffecd4,2.1);sun.position.set(-2,3,2);scene.add(sun)
const rim=new T.DirectionalLight(0xd0eeff,2.3);rim.position.set(1,1,-1.7);scene.add(rim)
for(const [i,d] of [male,female].entries()){
const {scene:m}=await new GLTFLoader().parseAsync(d.slice().buffer,'')
m.position.x=i-.5
m.traverse(o=>{if(o.isMesh){o.material.metalness=.15;o.material.roughness=.97;const a=o.geometry.attributes.position
for(const x of [.1,.14,.18,.23,.26,.30,.34,.41]){
 const pts=[];for(let j=0;j<a.count;j++)if(Math.abs(a.getX(j)-x)<.008&&a.getY(j)>.53)pts.push(a.getY(j));console.log(i,x,Math.min(...pts).toFixed(3),Math.max(...pts).toFixed(3))
}
}})
scene.add(m)
}
gl.render(scene,camera);document.body.dataset.ready='true'
})
