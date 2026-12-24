import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
const $=s=>document.getElementById(s),vec=(x,y,z)=>new T.Vector3(x,y,z),clamp=T.MathUtils.clamp
const token=location.hash.slice(1)||sessionStorage.getItem('fjord')
if(location.hash){sessionStorage.setItem('fjord',token);history.replaceState(null,'','/')}
const heads={'x-fjord-session':token}
let frame,seq=0,busy=false,packet,lastTime=0,waiting=false,ready=false
let selected='',held='',mode='',path=[],press=0,tip='',tipEnd=0,spell=null,hover='',menu=false,pageIndex=0,slot=-1,orb=false,listen=false
const queue=[],now=()=>performance.now()/1000
const notice=(text,n=3)=>{tip=text;tipEnd=now()+n}
function send(verb,id='',trace=[]){
 if(!ready)return
 if((held||mode||press||menu||frame?.aiming)&&['idea','water','fuel','select','voice'].includes(verb))return
 queue.push({verb,id,path:trace.map(p=>p.slice())})
}
async function step(){
 if(busy)return
 busy=true
 const time=now()
 if(!packet){packet={seq:seq+1,dt:clamp(time-lastTime,0,.3),...queue.shift()};lastTime=time}
 try{
  const res=await fetch('/step',{method:'POST',headers:{...heads,'Content-Type':'application/json'},body:JSON.stringify(packet),signal:AbortSignal.timeout(2800)})
  if(!res.ok)throw Error('状态同步失败')
  const data=await res.json()
  if(data.seq!==seq+1)throw Error('另一个窗口正在操作这局游戏')
  const verb=packet.verb
  seq=data.seq;frame=data;packet=null;selected=data.selected
  if(['rain','bolt','ring','bloom','gale','drop'].includes(verb))waiting=false
  if(!data.aiming&&!waiting&&!press&&(['ok','cancel','ring','rain','bolt','bloom','gale'].includes(verb)||data.feedback==='reject')){mode='';path=[]}
  if(data.feedback==='reject'&&!data.held){held='';grips.reset()}
  if(data.feedback==='done'||data.feedback==='ready'||data.feedback==='lift')buzz('right',.5,79)
  if(data.feedback==='reject')buzz('right',.23,120)
  if(data.effect){
    spell={...data.effect,start:now(),origin:ray.ray.at(.13,vec())}
    if(!renderer.xr.isPresenting)spell.origin.copy(cam.position).add(vec(.2,-.2,-.38))
  }
  if(verb&&verb!=='grab'||data.feedback==='reject')tipEnd=0
  refresh()
 }catch(e){notice(e.message,2)}finally{busy=false}
}
const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'})
renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));renderer.xr.enabled=true
renderer.xr.setReferenceSpaceType('local-floor')
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const cam=new T.PerspectiveCamera(47,1,.009,25)
function resize(){renderer.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
onresize=resize;resize()
const scene=new T.Scene(),table=new T.Group(),wheel=new T.Group(),ray=new T.Raycaster(),pointer=new T.Vector2(0,0)
scene.add(wheel,table)
scene.background=new T.Color(0x0d1b22)
const sky=new T.HemisphereLight(0xd6f1ff,0x9d7859,1.95)
scene.add(sky)
const coals=new T.PointLight(0xff7931,0,.32,2);scene.add(coals)
let campUpdate='',reportUntil=0
const sun=new T.DirectionalLight(0xffdcad,2.38)
sun.position.set(-1,3,1);sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-1.35,right:1.35,bottom:-1.35,top:1.35,near:.05,far:12})
sun.shadow.normalBias=.001;sun.shadow.bias=-.00013
scene.add(sun,sun.target)
const rim=new T.DirectionalLight(0x99dfff,1.05)
rim.position.set(1.05,.73,-1.6);scene.add(rim)
const camp=new Map(),models=new Map(),folk=new Map(),items=new Map()
let globe,tree,spring,reeds,lastDraw=0,zoom=.00048,turn=0,tilt=0
const home=vec(0,.99,-1.19),focus=vec(),shift=vec(),local=(p,y=0)=>vec(p.y,y,-p.x),site=(q,y=0)=>vec(q[1],y,-q[0]),world=(p,y=0)=>table.localToWorld(site(p,y))
let baseYaw=0
const load=new GLTFLoader(),textures=new T.TextureLoader()
function prop(name,x,y,scale=1,angle=0,parent=table){
 const ob=camp.get(name).clone()
 ob.position.set(y,0,-x);ob.scale.setScalar(scale);ob.rotation.y=angle;parent.add(ob)
 return ob
}
async function assets(){
 const g=await load.loadAsync('camp.glb')
 const surface=new T.MeshStandardMaterial({roughness:.79,vertexColors:true,side:T.DoubleSide})
 g.scene.traverse(o=>{
  if(!o.isMesh)return
  o.material=surface;o.castShadow=o.name!=='SM_fen';o.receiveShadow=true;camp.set(o.name.slice(3),o)
 })
 globe=prop('world',0,0,.002,0,scene);globe.visible=false
 const dial=prop('oak',0,0,.01,0,wheel);dial.rotation.x=Math.PI/2;dial.castShadow=false
 wheel.visible=false
 prop('fen',0,0).position.y=.54
 prop('lean',280,-771,1.22,-.96);prop('lean',633,-595,1.08,-1.28)
 tree=prop('spruce',-347,715,.48)
 prop('hearth',-52,52);spring=prop('spring',770,650,1.39);reeds=prop('rushes',610,485)
 for(let i=0;i<27;i++){
  const a=i*2*Math.PI/27,r=1080+88*Math.sin(7*a),x=r*Math.cos(a),y=r*Math.sin(a)
  if(Math.hypot(x-770,y-650)<245||Math.hypot(x-633,y+595)<171)continue
  prop('rockpile',x,y,.72+.29*Math.cos(6*a),a)
  if(x>-450&&i%4!==2)prop('spruce',x,y,.74+.29*Math.cos(7*a),i)
  if(i%2)prop('rushes',x*.86,y*.86,.98,i)
 }
 for(const [id,name]of [['wood','bundle'],['berries','basket']])items.set(id,prop(name,0,0,1.6))
 for(let i=0;i<16;i++){
   const a=-1.85+.23*i,x=1170*Math.cos(a),y=1170*Math.sin(a)
   if(Math.hypot(x-770,y-650)>225)prop('spruce',x,y,.72+.26*Math.cos(3*i),i)
 }
 const starGeo=new T.BufferGeometry()
 const stars=[]
 for(let i=0;i<1550;i++){const p=vec().randomDirection().multiplyScalar(7+Math.random()*6);stars.push(...p.toArray())}
 starGeo.setAttribute('position',new T.Float32BufferAttribute(stars,3))
 scene.add(new T.Points(starGeo,new T.PointsMaterial({color:0x96b5b6,size:.011,transparent:true,opacity:.69})))
 await Promise.all(['Finn','Eira'].map(async name=>{
   const [file,albedo,norm,orm]=await Promise.all([load.loadAsync(name+'.glb'),...['BaseColor.jpg','Normal.png','ORM.jpg'].map(f=>textures.loadAsync(name+'/'+f))])
   for(const tex of [albedo,norm,orm]){tex.flipY=false;tex.anisotropy=4}
   albedo.colorSpace=T.SRGBColorSpace
   const skin=new T.MeshStandardMaterial({map:albedo,normalMap:norm,normalScale:new T.Vector2(.61,.61),roughnessMap:orm})
   const hide=skin.clone()
   hide.onBeforeCompile=program=>{program.fragmentShader=program.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.29,.6,.11)))*vec3('+(name==='Finn'?'1.15,.69,.38':'1.05,.81,.57')+');')}
   let k=0
   file.scene.traverse(o=>{if(o.isMesh){o.material=[skin,hide,surface][k++];o.castShadow=true;o.frustumCulled=false}})
   models.set(name,file)
 }))
}
function add(p){
 const file=models.get(p.model),body=clone(file.scene)
 body.position.copy(local(p));table.add(body);body.scale.multiplyScalar(.94+.018*((5*(folk.size+1))%8))
 const mix=new T.AnimationMixer(body)
 const rec={body,mix,actions:new Map(file.animations.map(a=>[a.name,mix.clipAction(a)])),bone:body.getObjectByName('grip_r'),
  basket:prop('basket',0,0,.68),bucket:prop('bucket',0,0),bundle:prop('bundle',0,0),fill:prop('waterline',0,0),heading:0,pace:1}
 folk.set(p.id,rec)
 return rec
}
function refresh(){
 spring.position.copy(local(frame.spring));reeds.position.copy(local(frame.reeds))
 tree.visible=frame.hands.tree.standing
 const climate=frame.hands.climate
 if(climate.news!==campUpdate){campUpdate=climate.news;reportUntil=now()+4}
 sun.intensity=1.91+1.54*Math.cos((climate.daylight-.5)*Math.PI*2)
 sun.color.set(0x9fbcff).lerp(new T.Color(0xffe3bf),clamp(sun.intensity/3,0,1))
 for(const [id,o] of items){
   const info=frame.hands.items.find(v=>v.id===id)
   o.visible=!!info
   if(info&&held!==id)o.position.copy(local(info,id==='wood'?29:2))
 }
 const live=new Set()
 for(const p of frame.people){
  const f=folk.get(p.id)||add(p)
  live.add(p.id);f.p=p
  const target=local(p)
  if(f.to&&target.distanceTo(f.to)>.35)f.heading=Math.atan2(target.x-f.to.x,target.z-f.to.z)
  f.to=target
  if(p.clip==='Draw')f.heading=Math.atan2(spring.position.x-target.x,spring.position.z-target.z)
  if(p.look){const a=local(p.look);f.heading=Math.atan2(a.x-target.x,a.z-target.z)}
  if(f.clip!==p.clip){
   // Lightweight GLBs retain the original nine clips. Map newer verbs to a
   // compatible motion when an older preview bundle is used.
   const fallback={SetDown:'Draw',Lift:'Draw',Gather:'Draw',Pluck:'Draw',Tend:'Draw',Kneel:'Draw',Nod:'Salute',Listen:'Idle',Watch:'Idle',Rest:'Idle',Ponder:'Idle',Point:'Bless'}
   const next=f.actions.get(p.clip)||f.actions.get(fallback[p.clip]||'Work')||f.actions.get('Idle')
   if(f.act)f.act.fadeOut(.13)
   next.reset().fadeIn(.14).play()
   if(p.clip==='Idle'||p.clip==='Work')next.time=(p.id.charCodeAt(1)%9)*.12
   f.act=next;f.clip=p.clip
  }
  if(p.timed||p.clip==='Draw'||p.progress!=null){f.act.paused=true;f.act.time=(p.progress??p.phase)*f.act.getClip().duration}
 }
 for(const [id,f] of folk)if(!live.has(id)){table.remove(f.body,f.bucket,f.bundle,f.fill,f.basket);folk.delete(id)}
 $('stats').textContent='第 '+frame.day+' 日   神阶 '+frame.hands.divinity.rank+'   神力 '+frame.power+'/'+frame.hands.divinity.capacity+'    泉水 '+frame.water+'%'
 $('speed').textContent='×'+(frame.speed||'—');$('pause').textContent=frame.speed?'暂停':'继续'
 document.body.classList.toggle('pending',frame.pending)
}
function animateActors(dt){
 for(const [id,f] of folk){
  const {body,p}=f
  if(held===id&&hit)body.position.copy(site(hit,Math.max(135,.11/zoom)))
  else{
   const old=body.position.clone()
   body.position.lerp(f.to,Math.min(1,12*dt))
   body.rotation.y+=Math.atan2(Math.sin(f.heading-body.rotation.y),Math.cos(f.heading-body.rotation.y))*Math.min(1,dt*11)
   const rate=p.clip==='Walk'||p.clip==='Carry'?clamp(old.distanceTo(body.position)/(Math.max(.001,dt)*55),.45,2.8):1
   f.pace+=(rate-f.pace)*Math.min(1,dt*6)
  }
  f.mix.update(frame.speed&&held!==id?dt*f.pace:0)
  f.basket.visible=p.prop==='basket';f.bucket.visible=p.prop==='bucket';f.bundle.visible=p.prop==='bundle';f.fill.visible=f.bucket.visible&&p.filled
  if(p.prop&&f.bone){
   const grip=table.worldToLocal(f.bone.getWorldPosition(vec()))
   for(const m of [f.bucket,f.bundle,f.fill,f.basket]){m.position.copy(grip);m.rotation.y=body.rotation.y}
  }
 }
 if(items.has(held)&&hit)items.get(held).position.copy(site(hit,.14/zoom))
}

const fonts='"Microsoft YaHei",sans-serif'
function surface(w,h,size){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
 const mesh=new T.Mesh(new T.PlaneGeometry(size,size*h/w),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.FrontSide,toneMapped:false}))
 mesh.renderOrder=9
 return {canvas,ctx,map,mesh}
}
const plate=surface(1536,1536,.376),board=surface(1360,286,.78)
wheel.add(plate.mesh);plate.mesh.position.z=.009
scene.add(board.mesh);board.mesh.visible=false
let labelKey='',hudKey=''
function labelWheel(){
 const titles=frame.wheel[pageIndex].slice()
 if(orb&&!pageIndex)titles[7]=['返回','营地']
 const key=JSON.stringify(titles)+slot
 if(labelKey===key)return
 labelKey=key
 const c=plate.ctx;c.clearRect(0,0,1536,1536);c.textAlign='center';c.textBaseline='middle';c.shadowBlur=6;c.shadowColor='#071716'
 for(let i=0;i<8;i++){
  const a=Math.PI*i/4,x=768+458*Math.sin(a),y=768-458*Math.cos(a)
  if(i===slot){c.strokeStyle='#73e8d6';c.lineWidth=11;c.beginPath();c.arc(768,768,652,a-1.92,a-1.22);c.stroke()}
  c.fillStyle=i===slot?'#91ffff':'#fbdfac';c.font='bold 69px '+fonts;c.fillText(titles[i][0],x,y-38)
  c.fillStyle=i===slot?'#a6fff5':'#d1e1df';c.font='49px '+fonts;c.fillText(titles[i][1],x,y+44)
 }
 plate.map.needsUpdate=true
}
function hud(){
 const xr=renderer.xr.isPresenting
 board.mesh.visible=xr&&!menu
 const target=folk.get(held||selected||hover)?.p
 let text=frame.message
 if(selected&&target?.memory&&!frame.busy)text='「'+target.memory+'」'
 if(reportUntil>now()&&campUpdate)text=campUpdate
 if(orb)text='双手握住旋转星球 · 扣扳机返回营地'
 if(hover==='wood'||hover==='berries')text=(hover==='wood'?'柴捆':'野莓篮')+' · '+(xr?'长握右握把':'按住中键')+'送至火塘'
 if(held)text=hit?(folk.has(held)?'松开放下族人':'松开放下 · 物资可以送到火塘'):'请指向营地内的空地'
 if(hover==='spring'&&!held)text=xr?'长握右握把捧起泉水':'按住中键从石泉捧水'
 if(held==='spring')text='松手洒水 · 可以浇地或浇灭火塘'
 if(menu)text=xr?'右扳机选择 · B 收起':'点击神迹轮盘选择 · Q 收起'
 if(mode&&!frame.pending)text=mode==='ring'?'按住'+(xr?'右扳机':'左键')+'圈住族人，松开预览':({rain:'指向石泉或植被',bloom:'指向野莓、药草或芦苇',gale:'指向族人',bolt:'指向杉树或来敌'})[mode]+' · 按住蓄力再松开'
 if(frame.pending)text=frame.message+(xr?'  A 确认 · B 取消':'  E 确认 · Q 取消')
 else if(!xr&&text.startsWith('A 预览'))text='E 赐福   F 取水   G 捡枝   I 提议'
 else if(!xr&&text.startsWith('指向族人'))text='点击选择族人 · 按 M 打开神迹轮盘'
 if(tipEnd>now())text=tip
 const name=target?target.name+'　'+target.task:''
 const key=text+name+frame.day+frame.power+frame.speed+frame.water+orb+mode+frame.hands.offer
 if(key===hudKey)return
 hudKey=key
 $('say').textContent=(!frame.pending&&name?name+'　｜　':'')+text
 $('globe').textContent=orb?'营地':'星球'
 for(const id of ['rain','bolt','ring'])$(id).dataset.active=String(mode===id)
 const c=board.ctx;c.clearRect(0,0,1360,286);c.fillStyle='rgba(7,20,23,.94)';c.fillRect(0,0,1360,286)
 c.strokeStyle='#bc995f';c.lineWidth=3;c.strokeRect(9,9,1342,268)
 c.fillStyle='#ffe3ae';c.font='bold 46px '+fonts;c.textAlign='center'
 c.fillText('霜湾    第 '+frame.day+' 日  神阶 '+frame.hands.divinity.rank+'  神力 '+frame.power+'/'+frame.hands.divinity.capacity+'    石泉 '+frame.water+'%    '+(frame.speed?'×'+frame.speed:'暂停'),680,72)
 c.fillStyle='#83dace';c.font='42px '+fonts;c.fillText(name||(frame.hands.offer?'火塘前有新的供品':'长握左握把打开神迹轮盘'),680,151,1280)
 c.fillStyle='#fcf1d6';c.font='40px '+fonts;c.fillText(text,680,231,1290);board.map.needsUpdate=true
}
const temp=new T.Object3D(),lightMat=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false})
const marks=new T.InstancedMesh(new T.OctahedronGeometry(1),lightMat,1024)
marks.frustumCulled=false;marks.count=0;scene.add(marks)
const amber=new T.Color(0xffc45e),aqua=new T.Color(0x71f4f2),violet=new T.Color(0xd4b3ff),red=new T.Color(0xff663e)
const yAxis=vec(0,1,0)
function dot(pos,r,col,other){
 if(marks.count>=1024)return
 temp.position.copy(pos);temp.scale.setScalar(r)
 if(other){temp.position.lerp(other,.5);const dir=other.clone().sub(pos);temp.scale.y=dir.length()*.55;temp.quaternion.setFromUnitVectors(yAxis,dir.normalize())}
 temp.updateMatrix();marks.setMatrixAt(marks.count,temp.matrix);marks.setColorAt(marks.count++,col)
}
function halo(at,r,col){
 let a=at.clone().add(vec(r,0,0))
 for(let i=1;i<=40;i++){let b=at.clone().add(vec(Math.cos(i*Math.PI/20)*r,0,Math.sin(i*Math.PI/20)*r));dot(a,.0014,col,b);a=b}
}
function fx(t){
 const fire=world([-52,52]),lit=frame.hands.climate.fire
 coals.visible=!!lit&&!orb
 coals.position.copy(fire).add(vec(0,60*zoom,0));coals.distance=zoom*520
 coals.intensity=(3944+525*Math.cos(t*8))*zoom*zoom
 if(menu||orb)return
 if(hover==='spring'&&!held&&!mode)halo(spring.getWorldPosition(vec()).add(vec(0,.005,0)),zoom*127,aqua)
 if(held==='spring'&&hit){dot(ray.ray.at(.26,vec()),.012,aqua);halo(world(hit,5),zoom*178,aqua)}
 if(lit)for(let i=0;i<14;i++){
  const d=(i*.186+t*1.33)%1
  dot(fire.clone().addScaledVector(vec(12*Math.cos(i*2.4),12+d*53,12*Math.sin(i*2.4)),zoom),zoom*(11-d*7),i%3?red:amber)
 }
 if(frame.hands.divinity.powers.ward.seconds>0){
  halo(fire,525*zoom,aqua)
  for(let i=0;i<16;i++){
   const a=i*Math.PI/8+t*.14
   const b=fire.clone().addScaledVector(vec(Math.cos(a),0,Math.sin(a)),525*zoom)
   dot(b,.0015,aqua,b.clone().add(vec(0,(64+30*Math.sin(i+t*3))*zoom,0)))
  }
 }
 if(frame.hands.offer)dot(fire.clone().add(vec(0,zoom*114,0)),zoom*19,amber)
 for(let p of frame.hands.hostiles)halo(table.localToWorld(local(p,6)),zoom*44,red)
 for(let p of frame.people){
  const f=folk.get(p.id)
  const pt=f.body.getWorldPosition(vec())
  if(p.id===hover||p.id===selected)halo(pt.clone().add(vec(0,.003,0)),zoom*51,p.id===hover?aqua:amber)
  if(p.active)for(let i=0;i<10;i++)dot(pt.clone().addScaledVector(vec(37*Math.cos(i+t),((i*21+t*72)%205),37*Math.sin(i+t)),zoom),.00165,amber)
 }
 if(held&&hit){halo(world(hit,6),zoom*45,aqua);if(items.has(held))halo(fire.clone().add(vec(0,.006,0)),zoom*135,amber)}
 if(mode){
  const c=mode==='bolt'?violet:['rain','gale'].includes(mode)?aqua:amber
  if(mode==='ring'){
   for(let j=0;j<path.length;j++)dot(world(path[j],8),.0017,c,world(path[(j+1)%path.length],8))
  }else{
   const at=press?hit:path[0]||hit
   if(at)halo(world(at,6),(mode==='gale'?420:mode==='bloom'?285:242)*zoom,c)
   for(let n of mode==='rain'?[spring,reeds]:mode==='bolt'?[tree]:[])if(n.visible)halo(n.getWorldPosition(vec()).add(vec(0,.004,0)),70*zoom,c)
  }
  if(press&&renderer.xr.isPresenting){
   let palm=ray.ray.at(.115,vec());dot(palm,.014*clamp((t-press)*2,.2,1),c)
   for(let i=0;i<9;i++){const a=i*2.4+t*6;dot(palm.clone().add(vec(.023*Math.sin(a),.023*Math.cos(a),0)),.002,c)}
  }
 }
 if(!spell)return
 const k=spell.kind,u=t-spell.start
 if(u>2.5){spell=null;return}
 const pos=world(spell.path[0],8)
 if(['bloom','gale','kindle'].includes(k)){
  for(let i=0;i<54;i++){
   const v=(u*.84+i*.137)%1,a=i*2.4+v*(k==='gale'?3:.6)
   const d=(k==='gale'?405:k==='bloom'?276:60)*Math.sqrt(i/54)*(.75+.25*v)
   const p=pos.clone().addScaledVector(vec(d*Math.cos(a),v*(k==='kindle'?260:150),d*Math.sin(a)),zoom)
   const delta=k==='gale'?vec(-70*Math.sin(a),10,70*Math.cos(a)):vec(2,11,0)
   dot(p,.0021*(1-v),k==='gale'?aqua:k==='kindle'?red:amber,p.clone().addScaledVector(delta,zoom))
  }
 }else if(k==='ring'){
  for(let i=0;i<spell.path.length;i++)dot(world(spell.path[i],6+u*70),.0018,amber,world(spell.path[(i+1)%spell.path.length],6+u*70))
 }else if(k==='bolt'||k==='rain'){
  if(u<.36){const f=u/.36;dot(spell.origin.clone().lerp(pos,f).add(vec(0,.61*f*(1-f),0)),.012,k==='bolt'?violet:aqua)}
  else if(k==='rain'){
   for(let i=0;i<131;i++){const a=i*2.4,d=236*Math.sqrt(i/131),q=pos.clone().addScaledVector(vec(d*Math.cos(a),(i*114-u*558+3600)%335,d*Math.sin(a)),zoom)
   dot(q,.00077,aqua,q.clone().add(vec(0,26*zoom,0)))}
  }else if(u<1){
   let p=pos
   for(let i=1;i<=16;i++){const q=pos.clone().addScaledVector(vec(40*Math.cos(i*23+Math.floor(u*12)),45*i,36*Math.sin(i*5)),zoom);dot(p,.0027,violet,q);p=q}
  }
 }else if(u<.82)halo(pos,(u*191+20)*zoom,k==='pour'?aqua:amber)
}

let hit=null,wantCenter=false,tabIndex=0
const sources={left:null,right:null}
const keys=new Set()
function view(){return renderer.xr.isPresenting?renderer.xr.getCamera():cam}
function reset(){
 zoom=.00048;turn=tilt=0;shift.set(0,0,0);focus.set(0,0,0)
 if(!renderer.xr.isPresenting){
  cam.position.set(0,1.51,0);cam.lookAt(0,.94,-1.07);home.set(0,.89,-1.12);baseYaw=0
 }else{
  const v=view(),e=v.getWorldPosition(vec()),f=v.getWorldDirection(vec());f.y=0;f.normalize()
  baseYaw=Math.atan2(-f.x,-f.z)
  home.copy(e).addScaledVector(f,1.13).add(vec(0,-.55,0))
  board.mesh.position.copy(e).addScaledVector(f,1.27).add(vec(0,-.026,0));board.mesh.lookAt(e)
 }
 board.mesh.visible=renderer.xr.isPresenting
}
function buzz(side,value,duration){
 const g=sources[side]?.input.gamepad
 if(g?.hapticActuators?.length)g.hapticActuators[0].pulse(value,duration).catch(()=>{})
}
function target(){
 if(renderer.xr.isPresenting){
  const c=sources.right?.controller
  if(!c?.visible){hit=null;hover='';slot=-1;return}
  c.updateWorldMatrix(true,false)
  ray.ray.origin.setFromMatrixPosition(c.matrixWorld)
  ray.ray.direction.set(0,0,-1).transformDirection(c.matrixWorld)
 }else ray.setFromCamera(pointer,cam)
 const r=ray.ray
 hover='';hit=null
 if(menu){
  const q=wheel.worldToLocal(r.origin.clone()),d=r.direction.clone().transformDirection(wheel.matrixWorld.clone().invert())
  const dist=d.z<-.0001?(.012-q.z)/d.z:-1
  q.addScaledVector(d,dist)
  const rad=Math.hypot(q.x,q.y)
  const hoverSlot=dist>0&&rad<.188&&rad>.056?Math.floor(Math.atan2(q.x,q.y)*4/Math.PI+8.5)%8:-1
  if(hoverSlot!==slot&&hoverSlot>=0)buzz('right',.17,32)
  slot=hoverSlot;labelWheel()
  if(dist>0&&renderer.xr.isPresenting){const point=r.at(dist,vec());dot(r.origin,.00086,aqua,point);dot(point,.003,aqua)}
  return
 }
 if(orb){if(renderer.xr.isPresenting)dot(r.origin,.001,aqua,r.at(.78,vec()));return}
 let distance=r.direction.y<-.001?(table.position.y-r.origin.y)/r.direction.y:-1
 if(distance>0&&distance<4){
  let p=table.worldToLocal(r.at(distance,vec()))
  if(Math.hypot(p.z,p.x)<=1120)hit=[Math.round(-p.z),Math.round(p.x)]
 }
 let best=Infinity
 function aim(id,pt,size){
  const f=r.distanceToPoint(pt)/size+pt.distanceTo(r.origin)*.03
  if(f<best&&f<1){best=f;hover=id;distance=pt.distanceTo(r.origin)}
 }
 for(const [id,f] of folk){
  let pt=f.body.getWorldPosition(vec())
  for(let y of [36,92,142])aim(id,pt.clone().add(vec(0,zoom*y,0)),42*zoom+.009)
 }
 if(!held)aim('spring',spring.getWorldPosition(vec()),zoom*120+.007)
 for(const [id,obj] of items)if(obj.visible)aim(id,obj.getWorldPosition(vec()),57*zoom+.012)
 if(press&&hit&&mode==='ring'){
  const q=path.at(-1)
  if(!q||Math.hypot(hit[0]-q[0],hit[1]-q[1])>35){
   if(path.length>=32)path=path.filter((_,i)=>!(i%2))
   path.push(hit)
  }
 }
 if(renderer.xr.isPresenting)dot(r.origin,.00092,hover?aqua:amber,r.at(distance>0?distance:1.6,vec()))
}
function close(){menu=wheel.visible=false;slot=-1}
function open(){
 if(menu)return close()
 if(frame?.pending||frame?.busy||held||press||waiting)return
 mode='';path=[];pageIndex=0;menu=wheel.visible=true
 const e=view().getWorldPosition(vec()),f=view().getWorldDirection(vec())
 wheel.position.copy(e).addScaledVector(f,renderer.xr.isPresenting?.63:.565)
 wheel.lookAt(e);wheel.updateMatrixWorld();buzz('left',.34,80)
}
function globeToggle(){
 if(held||waiting||press||frame?.aiming||grips.pair)return
 close();mode='';path=[];shift.set(0,0,0);zoom=orb?.00048:.00018
}
function arm(n){
 if(frame?.pending||frame?.busy||held||waiting||grips.pair||press||listen)return
 close();if(orb)globeToggle();mode=n;path=[];buzz('right',.21,58)
}
function choose(){
 if(slot<0)return
 const [,,action,id]=frame.wheel[pageIndex][slot]
 if(action==='page'){pageIndex=Number(id);labelWheel();buzz('right',.2,35);return}
 close()
 if(action==='globe')return globeToggle()
 if(action==='aim')return arm(id)
 if(orb)globeToggle()
 send(action,id)
}
function cancel(all=false){
 const server=!!(frame?.pending||frame?.busy||held||listen||waiting)
 if(server||!mode&&!menu)send('cancel')
 close();held='';path=[];press=0;mode='';waiting=false;listen=false
 grips.reset()
 if(all)keys.clear()
}
function pick(){
 if(menu)return choose()
 if(orb){
  if(ray.ray.intersectsSphere(new T.Sphere(globe.position,zoom*1350)))globeToggle()
  return
 }
 if(held||waiting||frame?.aiming||grips.pair||frame?.busy)return
 if(mode){
  if(!hit)return notice('请瞄准营地内的地面')
  press=now();path=[hit];buzz('right',.26,75);return
 }
 if(folk.has(hover)){send('select',hover);buzz('right',.24,53)}
}
function confirm(){
 if(menu)return choose()
 if(!waiting&&!held&&!press&&!grips.pair&&!listen&&!frame?.busy&&(!mode||frame?.aiming))send('ok')
}
function release(){
 if(!press)return
 const age=now()-press;press=0
 if(mode==='ring'&&path.length>3&&Math.hypot(path[0][0]-path.at(-1)[0],path[0][1]-path.at(-1)[1])<29)path.pop()
 if(!hit||mode==='ring'&&path.length<3||mode!=='ring'&&age<.23){path=[];notice('请按住再松开，画圈时围住族人');return}
 if(mode!=='ring')path=[hit]
 waiting=true;send(mode,'',path)
}
function lift(){
 if(!hover||mode||menu||orb||held||frame?.busy||frame?.pending||grips.pair||waiting)return
 held=hover;send('grab',held)
}
function drop(){
 if(!held)return
 if(hit){waiting=true;send('drop',held,[hit])}
 else send('cancel')
 held=''
}
function voice(start){
 if(start){if(menu||mode||held||frame?.pending||frame?.busy||grips.pair)return;listen=true;send('voice')}
 else if(listen){listen=false;send('release')}
}
const hands=()=>[sources.left.grip.getWorldPosition(vec()),sources.right.grip.getWorldPosition(vec())]
const grips={
 state:{},pair:null,
 reset(){this.state={};this.pair=null},
 down(side){
  if(held||waiting||listen||press||frame?.aiming||frame?.busy||!sources[side])return
  this.state[side]={at:now(),used:false}
  if(this.state.left&&this.state.right&&sources.left&&sources.right&&!this.state.left.used&&!this.state.right.used){
    const [a,b]=hands()
    this.pair={span:b.clone().sub(a),center:b.clone().lerp(a,.5),initial:zoom,shift:shift.clone(),turn,tilt}
    close();mode='';path=[];this.state.left.used=this.state.right.used=true
    for(let s of ['left','right'])buzz(s,.3,69)
  }
 },
 up(side){
   const s=this.state[side];if(!s)return
   delete this.state[side]
   if(this.pair){this.pair=null;return}
   if(side==='right'&&held)drop()
   else if(!s.used)send(side==='left'?'pause':'idea')
 },
 tick(){
   if(this.pair&&(!sources.left?.grip.visible||!sources.right?.grip.visible))return cancel(true)
  if(this.pair&&sources.left&&sources.right){
     const [a,b]=hands(),p=this.pair,q=b.clone().sub(a)
     zoom=clamp(p.initial*q.length()/Math.max(.08,p.span.length()),.00009,.0032)
     turn=p.turn+Math.atan2(p.span.z*q.x-p.span.x*q.z,p.span.x*q.x+p.span.z*q.z)
     tilt=clamp(p.tilt+(q.y-p.span.y)*2,-1.5,1.5)
     shift.copy(b).lerp(a,.5).sub(p.center).add(p.shift).clampLength(0,.38)
     dot(a,.001,aqua,b);return
   }
   for(let [side,s]of Object.entries(this.state))if(!s.used&&now()-s.at>=.28){s.used=true;side==='left'?open():lift()}
 }
}
function stick(dt,dx,dy,scale){
 if(waiting||held||menu||press||frame?.aiming||grips.pair)return
 zoom=clamp(zoom*Math.exp(scale*dt*1.42),.00009,.0032)
 turn+=dx*dt*1.25;tilt=clamp(tilt+dy*dt,-1.5,1.5)
}
for(let i=0;i<2;i++){
 const controller=renderer.xr.getController(i),grip=renderer.xr.getControllerGrip(i)
 scene.add(controller,grip)
 let side
 controller.addEventListener('connected',({data})=>{
  side=data.handedness;if(side!=='left'&&side!=='right')return
  sources[side]={controller,grip,input:data,was:[]}
 })
 controller.addEventListener('disconnected',()=>{if(side){sources[side]=null;cancel(true)}})
 controller.addEventListener('selectstart',()=>side==='left'?voice(true):pick())
 controller.addEventListener('selectend',()=>side==='left'?voice(false):release())
 controller.addEventListener('squeezestart',()=>grips.down(side))
 controller.addEventListener('squeezeend',()=>grips.up(side))
}
function buttons(dt){
 for(const [side,s] of Object.entries(sources)){
   const g=s?.input.gamepad;if(!g)continue
   const l=side==='left'
   const axis=i=>Math.abs(g.axes[i]||0)>.15?g.axes[i]:0
   stick(dt,l?axis(2):0,l?axis(3):0,l?0:-axis(3))
   for(let i of [3,4,5]){
    const b=g.buttons[i]?.pressed
    if(b&&!s.was[i]){
      if(i===3){if(l){cancel(true);reset()}else send('speed')}
      if(i===4){if(l)send('water');else confirm()}
      if(i===5){if(l)send('fuel');else cancel()}
    }
    s.was[i]=b
   }
 }
}

const canvas=renderer.domElement
function aimEvent(e){pointer.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight);if(ready)target()}
canvas.onpointermove=aimEvent
canvas.onpointerdown=e=>{
 if(!ready)return
 canvas.setPointerCapture(e.pointerId);aimEvent(e)
 if(e.button===0)pick();else if(e.button===1)lift();else cancel()
 e.preventDefault()
}
canvas.onpointerup=e=>{aimEvent(e);if(e.button===0)release();if(e.button===1)drop()}
canvas.onpointercancel=()=>cancel(true)
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>stick(1,0,0,-clamp(e.deltaY/820,-.36,.36))
const keydown={m:open,p:globeToggle,v:()=>voice(true),' ':()=>send('pause'),e:confirm,q:()=>cancel(),escape:()=>cancel(),t:()=>send('speed'),
 f:()=>send('water'),g:()=>send('fuel'),r:()=>{cancel(true);reset()},i:()=>send('idea'),1:()=>arm('rain'),2:()=>arm('bolt'),3:()=>arm('ring'),
 tab:()=>{if(frame?.people.length)send('select',frame.people[tabIndex++%frame.people.length].id)}}
window.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase()
 if(!ready||e.repeat||e.ctrlKey||e.metaKey)return
 if(Object.hasOwn(keydown,k)){e.preventDefault();keydown[k]()}
 keys.add(k)
})
window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();keys.delete(k);if(k==='v')voice(false)})
window.addEventListener('blur',()=>{if(ready&&!renderer.xr.isPresenting)cancel(true)})
for(const id of ['rain','bolt','ring'])$(id).onclick=()=>arm(id)
$('globe').onclick=globeToggle;$('speed').onclick=()=>send('speed');$('pause').onclick=()=>send('pause')
$('ok').onclick=confirm;$('back').onclick=()=>cancel();$('wheel').onclick=open
$('vr').onclick=async()=>{
 try{
  if(!navigator.xr)throw Error()
  const session=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor']})
  session.addEventListener('visibilitychange',()=>{if(session.visibilityState!=='visible')cancel(true)})
  session.addEventListener('end',()=>{cancel(true);renderer.shadowMap.enabled=true;reset()})
  renderer.shadowMap.enabled=false
  await renderer.xr.setSession(session)
  wantCenter=true
 }catch(e){notice('请在电脑连接 Quest 串流，并在支持 WebXR 的浏览器启用 VR。',8)}
}
function frameLoop(ms){
 const dt=Math.min(.1,Math.max(0,(ms-lastDraw)/1000));lastDraw=ms
 const time=now()
 marks.count=0
 if(wantCenter&&view().position.y>.2){reset();wantCenter=false}
 if(renderer.xr.isPresenting){
  if((held||press||menu||grips.state.right)&&!sources.right?.controller.visible||listen&&!sources.left?.controller.visible)cancel(true)
  buttons(dt)
 }
 else stick(dt,+keys.has('d')-keys.has('a'),+keys.has('arrowdown')-keys.has('arrowup'),+keys.has('w')-keys.has('s'))
 grips.tick()
 orb=zoom<(orb?.00029:.00024)
 globe.visible=orb;table.visible=!orb
 table.rotation.y=baseYaw+turn
 if(!held&&!press&&!waiting&&!frame.aiming&&!grips.pair){
  const f=folk.get(selected)
  const goal=f?f.to.clone().multiplyScalar(clamp((zoom-.00049)/.00055,0,1)):vec()
  focus.lerp(goal,dt*5)
 }
 table.position.copy(home).add(shift).sub(focus.clone().multiplyScalar(zoom).applyQuaternion(table.quaternion))
 table.scale.setScalar(zoom)
 globe.position.copy(home).add(shift).add(vec(0,.13,0));globe.scale.setScalar(zoom*12.5)
 globe.rotation.set(.77+tilt,baseYaw+turn,.52,'YXZ')
 sun.target.position.copy(home);sun.position.copy(home).add(vec(-1.15,2.05,1.13))
 table.updateMatrixWorld(true);wheel.updateMatrixWorld(true);cam.updateMatrixWorld(true)
 target()
 if(!orb)animateActors(dt)
 fx(time);hud()
 marks.instanceMatrix.needsUpdate=true;if(marks.instanceColor)marks.instanceColor.needsUpdate=true
 renderer.render(scene,cam)
}
async function startup(){
 if(!token)throw Error('请从 Try-WebXR.cmd 启动')
 reset()
 const status=await fetch('/health',{headers:heads})
 if(!status.ok)throw Error('连接已结束，请重新启动')
 seq=(await status.json()).seq
 await assets()
 lastTime=now()
 await step()
 if(!frame)throw Error('无法读取世界状态')
 ready=true
 if(frame.held||frame.aiming)send('cancel')
 $('vr').disabled=false
 setInterval(step,62)
 renderer.setAnimationLoop(frameLoop)
}
startup().catch(e=>{$('say').textContent=e.message;console.error(e)})
