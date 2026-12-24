import * as T from 'three'
import {createCrowd} from './crowd.js'
import {createWorkers} from './workerAssets.js'
const $=s=>document.querySelector(s),canvas=$('#scene')
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,2)
const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true})
gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap
gl.setPixelRatio(Math.min(2,Math.max(1.25,devicePixelRatio)))
scene.add(new T.HemisphereLight(0xfffaf0,0xacc5c0,1.34))
const sun=new T.DirectionalLight(0xffe6c5,2.25)
sun.position.set(-.087,.122,.103);scene.add(sun)
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{top:.085,bottom:-.085,left:-.086,right:.086,near:.001,far:.42})
sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00015;sun.shadow.normalBias=.000095
const rim=new T.DirectionalLight(0xd0eeff,2.65);rim.position.set(1,1,-1.7);scene.add(rim)
const edge=new T.DirectionalLight(0xffd69a,1.12);edge.position.set(-2,.4,-1.5);scene.add(edge)
const ground=new T.Mesh(new T.PlaneGeometry(.4,.4),new T.ShadowMaterial({opacity:.34}))
ground.rotation.x=-Math.PI*.5;ground.position.y=-.00052;ground.receiveShadow=true;scene.add(ground)
function ornament(r,w,c,alpha){
 const circle=new T.Mesh(new T.RingGeometry(r-w,r,240),new T.MeshBasicMaterial({color:c,transparent:true,opacity:alpha,depthWrite:false,side:T.DoubleSide}))
 circle.rotation.x=-Math.PI*.5;circle.position.y=-.00045;scene.add(circle)
}
ornament(.0605,.00009,0xecc88a,.41);ornament(.061,.000037,0xecc88a,.21)
const globe=new T.Group();scene.add(globe)
const skins=createWorkers(globe),crowd=createCrowd(globe,skins,p=>p.sample)
globe.rotation.x=-Math.PI*.5;globe.position.y=-1.0106
const t={time:1,accepted:0,count:2,people:[0,1].map(i=>({i,job:2,x:0,y:0,walk:false,home:1+i*3.1,ang:0,buildId:'islanders',sample:{yaw:0,stride:0,step:0}}))}
const none=new Set(),titles={pair:'协力营建',timber:'负木上肩',stone:'搬运石材',tile:'搬运板瓦',bronze:'安放铜饰',lift:'屈膝取放',hammer:'执锤固定',idle:'片刻歇息'}
let active='pair',person='both',paused=false,ready=false,at=0,zoom=1,yaw=0,tilt=.128,last=-1,drag,dirty=true
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
function resize(){gl.setSize(innerWidth,innerHeight,false);dirty=true}
addEventListener('resize',resize);resize()
function select(key,value){
 document.querySelectorAll('[data-'+key+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===value)))
 dirty=true
}
document.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{
 active=b.dataset.act;select('act',active);$('#phase').textContent=titles[active];at=0
})
document.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{
 person=b.dataset.person;select('person',person);zoom=1;yaw=0;tilt=.128
})
$('#pause').onclick=()=>{$('#pause').textContent=(paused=!paused)?'▷':'Ⅱ';dirty=true}
$('#reset').onclick=()=>{yaw=0;tilt=.128;zoom=1;dirty=true}
$('#closeup').onclick=()=>{zoom=zoom>1.3?1:person==='both'?1.68:2.55;tilt=.066;dirty=true}
canvas.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY,yaw,tilt];canvas.setPointerCapture(e.pointerId)})
canvas.addEventListener('pointermove',e=>{if(!drag)return;yaw=drag[2]+(e.clientX-drag[0])*.009;tilt=clamp(drag[3]+(e.clientY-drag[1])*.003,-.06,.73);dirty=true})
canvas.addEventListener('lostpointercapture',()=>drag=null)
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0011),.77,person==='both'?2.15:4.7);dirty=true},{passive:false})
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey)return
 if(e.code==='Space'){e.preventDefault();$('#pause').click()}
 if(e.code==='KeyH')document.body.classList.toggle('clean')
 if(e.code==='ArrowRight'||e.code==='ArrowLeft'){yaw+=e.code==='ArrowRight'?.2:-.2;dirty=true}
 if(e.code==='Escape')$('#reset').click()
})
function draw(dt){
 const aspect=innerWidth/innerHeight,both=person==='both'
 const span=Math.max(.041,(both?.058:.033)/aspect)/zoom
 const center=.0265+.027*clamp(1.15*(zoom-1)/zoom,0,1)
 camera.position.set(0,center+.25*Math.sin(tilt),.25*Math.cos(tilt));camera.lookAt(0,center,0)
 camera.left=-span*aspect;camera.right=span*aspect;camera.top=span;camera.bottom=-span;camera.updateProjectionMatrix()
 const spacing=Math.min(.0205,span*aspect*.39)
 for(const p of t.people){
  const i=p.i,side=i*2-1,show=both||person===String(i),mode=active==='pair'?(i?'timber':'tile'):active
  p.x=show?(both?side*spacing:0):Math.PI
  p.actionT=0;p.haulLog=false;p.walk=false;p.haulKind=mode;p.partRole=null
  if(mode==='lift'){
   const f=(at*.28+i*.08)%1
   p.haulKind=i?'timber':'stone';p.partRole=f<.5?'loading':'unloading';p.actionT=f<.5?f*2:f*2-1
  }else if(mode==='hammer'){
   p.partRole='placing';p.actionT=.625+((at*.28+i*.04)%.25)
  }else if(mode!=='idle'){
   p.walk=p.haulLog=true;p.partRole='toStock'
  }
  p.sample.yaw=yaw+(both?(i?.47:.2):.14)
  p.sample.stride=p.walk?.86:0;p.sample.step=at*(i?6.7:7.08)+i*2.08+.42
 }
 const pixels=innerHeight/(2*span)
 crowd.project(t,innerWidth/2,innerHeight/2+1.04*pixels,pixels)
 crowd.draw(t,none,null,t.time*1000,dt)
 gl.render(scene,camera)
}
function update(now){
 const dt=last<0?0:Math.min(.067,(now-last)/1000);last=now
 if(!paused){at+=dt;t.time+=dt;dirty=true}
 if(dirty&&ready){draw(dt);dirty=false}
 requestAnimationFrame(update)
}
skins.ready.then(ok=>{
 if(!ok){$('#load').textContent='无法解码模型，请使用支持 WebGL 2 的浏览器';return}
 ready=true;$('#load').hidden=true
 requestAnimationFrame(update)
})

