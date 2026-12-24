import {createFieldArt} from './fieldArt.js'
import {createOutingMarker} from './outingMarker.js'
import {createWildCamp} from './wildCamp.js'
import {createWildHerd} from './wildHerd.js'
import {CAMP_SITES} from './factions.js'
import {createClanArt} from './clanArt.js'
import {createOriginCamp} from './originCamp.js'
import {createRelicArt} from './relicArt.js'
import {softenForeground} from './followFade.js'
import {coast,weathered} from './atlas.js'
import {createTideLife,boatPose} from './tideLife.js'
import {pine,mountain,orchard} from './wilderness.js'
import {house,fields} from './hamlet.js'
import {hearth,meadow,smokePlumes,keep} from './outdoors.js'
import {buildSite,jetty,sailBoat} from './shipyard.js'
import {makeYardRig} from './yardRig.js'
import {makeSupplyPiles} from './supplyPiles.js'
import {makeBuilding} from './buildingArt.js'
import {createChildArt} from './childArt.js'
import * as T from 'three';
import {sites,rng} from './sim.js';
const {sin,cos,abs,max,min,sqrt,PI,pow}=Math, rand=rng(2914),tau=2*PI;
export function coord(x,y,r=1){return new T.Vector3(sin(x)*cos(y)*r,sin(y)*r,cos(x)*cos(y)*r)}
export function basis(x,y,r=1.006){let e=new T.Vector3(cos(x),0,-sin(x)),n=coord(x,y);
return new T.Matrix4().makeBasis(e,n,e.clone().cross(n)).setPosition(n.multiplyScalar(r))}
const WORK_SITES=[[.058,.493],[-.394,.138],[-.079,.024]],SITE_CLEAR=.072,SITE_CLEAR2=SITE_CLEAR*SITE_CLEAR;
function nearWorkSite(x,y){for(let i=0;i<WORK_SITES.length;i++){const dx=x-WORK_SITES[i][0],dy=y-WORK_SITES[i][1];if(dx*dx+dy*dy<SITE_CLEAR2)return true}return false}
const centers=[[-.17,.49,.79],[.45,.38,.42],[-.72,.27,.39],[-.85,-.06,.31],[-1.42,.65,.42],
[.91,-.64,.34],[.51,-.89,.16],[1.41,.7,.41],[1.82,.18,.55],[2.22,-.28,.47],[-2.45,.14,.71],[-2.13,-.57,.48],
[-1.7,-.94,.35],[-.34,-1.15,.275],[-.91,-.81,.20],[2.93,1,.62],[2.53,-1.2,.23],[-.42,-.57,.087],[.19,-.17,.09]];
const roots=centers.map(([x,y,r])=>[coord(x,y),2-2*cos(r),r])
export function elevation(p){
 let {x,y,z}=p,v=-2;
 for(let [q,d,r] of roots)v=max(v,(d-p.distanceToSquared(q))/(2*r));
 let wave=sin(12*x+3*y)*cos(10*y+5*z)*.093+sin(25*z+8*x)*cos(y*21-x*8)*.055+sin(x*42+z*28)*cos(y*45)*.028;
 return v+wave
}
const c=new T.Color(),up=new T.Vector3(0,1,0)
// Bake the scenery into a handful of static draws. The moving population stays instanced.
const shapes=new Map();
function unit(type){
 if(!shapes.has(type)){
 let g=type==='cube'?new T.BoxGeometry(1,1,1):type==='stone'?new T.DodecahedronGeometry(.5,0):
 type==='cone'?new T.ConeGeometry(.5,1,7):type==='spire'?new T.ConeGeometry(.71,1,4,1,false,Math.PI/4):
 type==='band'?new T.CylinderGeometry(.28,.50,1,7):type==='pad'?new T.CylinderGeometry(.5,.5,1,10):
 type==='roof'?new T.CylinderGeometry(.54,.54,1,3,1,false,0):new T.OctahedronGeometry(.5)
 if(g.index)g=g.toNonIndexed();shapes.set(type,g.attributes.position)}
 return shapes.get(type)
}
class Batch{
 constructor(){this.sh=[];this.sa=[];this.p=[];this.c=[];this.anchor=new T.Matrix4()}
 at(lon,lat,r=1.009,yaw=0){this.anchor=basis(lon,lat,r).multiply(new T.Matrix4().makeRotationY(yaw));return this}
 put(shape,color,x,y,z,w,h,d=w,ay=0,az=0,ax=0){
 const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(ax,ay,az)).scale(new T.Vector3(w,h,d)).setPosition(x,y,z).premultiply(this.anchor)
 let v=new T.Vector3(),a=unit(shape);c.set(color);
 for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(m);this.p.push(v.x,v.y,v.z);this.c.push(c.r,c.g,c.b)}
 }
 shadow(w,d=w*.86){
 let p=new T.Vector3(),v=new T.Vector3();
 const put=(x,z,a)=>{p.set(w*(x+.13),0,d*(z+.13)).applyMatrix4(this.anchor);v.copy(p).setLength(new T.Vector3().setFromMatrixPosition(this.anchor).length()+.00165);
 this.sh.push(v.x,v.y,v.z);this.sa.push(a)};
 for(let i=0;i<12;i++){
 let a=i*tau/12,b=a+tau/12;put(0,0,.54);put(cos(a)*.64,sin(a)*.64,0);put(cos(b)*.64,sin(b)*.64,0)
 }
 }
 make(parent,unlit=false){if(!this.p.length)return;
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(this.c,3));geo.computeVertexNormals()
 let mat=unlit?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
 if(!unlit)softenForeground(weathered(mat))
 let obj=new T.Mesh(geo,mat);obj.castShadow=obj.receiveShadow=!unlit;parent.add(obj);
 if(this.sh.length){let g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.sh,3));g.setAttribute("opacity",new T.Float32BufferAttribute(this.sa,1));let m=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,vertexShader:"attribute float opacity;varying float a;void main(){a=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:"varying float a;void main(){gl_FragColor=vec4(.035,.045,.04,a*.70);}"});obj.add(new T.Mesh(g,m))}return obj}
}
function altar(b){
 b.at(...sites[3],1.009,.11);b.shadow(.27);
 ['#937252','#fbdda0','#335274','#ffcc57'].forEach((col,i)=>b.put('pad',col,0,.006+.013*i,0,.193-.023*i,.014))
 for(let i of [-1,1]){
 for(let j of [-1,1]){
 let x=i*.061,z=j*.041,h=j<0?.089:.043;
 b.put('pad','#274e62',x,.04+h*.5,z,.023,h)
 b.put('pad','#ffe090',x,.04+h,z,.032,.011)
 b.put('oct','#ffd949',x,.059+h,z,.021,.036)
 b.put('pad','#ffe090',x,.032,z,.031,.023)
 }
 b.put('cube','#754734',i*.102,.079,-.036,.005,.16)
 b.put('oct','#ffbe38',i*.102,.168,-.036,.016,.024)
 b.put('cube','#207b91',i*.087,.115,-.036,.032,.072,.005)
 b.put('oct','#fff5a8',i*.087,.122,-.031,.016,.031,.005)
 b.put('cube','#ffbc47',i*.087,.151,-.036,.041,.005)
 }
 for(let j=0;j<4;j++)b.put('cube','#f8e0ae',0,.009+j*.012,.102-.013*j,.061,.012,.022)
 b.put('pad','#122b45',0,.061,0,.076,.027)
 b.put('pad','#ffda7c',0,.078,0,.081,.008)
}
export function land(root,art,originsWorld=false){
 const daylight=coast(root,elevation,sites);const b=new Batch(),formerGrove=new Batch()
 // Keep the original tree placement for legacy worlds. New settlements occupy these clearings.
 const inCamp=(x,y)=>CAMP_SITES.some(([lon,lat])=>Math.hypot((x-lon)*cos(lat),y-lat)<.16)
 const grove=(x,y)=>inCamp(x,y)?formerGrove:b
 for(let i=0;i<2350;i++){
 let x=(rand()-.5)*tau,y=Math.asin(rand()*2-1),q=coord(x,y),h=elevation(q);
 if(nearWorkSite(x,y))continue;
 if(h<.053||q.distanceTo(coord(-.15,.42))<.64)continue;
 const wild=grove(x,y);wild.at(x,y,1.008,rand()*3);
 let n=cos(x*9)*sin(y*11)+sin(x*3-y*9);
 if(n<-.73&&rand()<.42){let s=.082+.155*rand();if(i%3===0)mountain(wild,s*.81)}
 else if(n>.01&&rand()<.83)pine(wild,.042+rand()*.086);
 else if(rand()<.13)wild.put('stone','#a4a59a',0,.009,0,.053,.057)
 }
 for(let [x,y,s] of [[-.85,.73,.245],[-1.1,.55,.16],[-.68,.78,.142],[.43,.88,.25],[.64,.76,.16],[.27,.91,.138],[-.97,.45,.10],[.95,-.63,.18],[.78,-.59,.102]])if(!nearWorkSite(x,y))mountain(b.at(x,y),s);
 for(let [x,y,n,sc] of [[-.1,.845,20,.72],[-.86,.19,11,.77],[-.42,.68,9,.76],[.46,.51,14,.86],[.27,.07,10,.73],[-.46,-.035,12,.87],[-.71,.56,7,.8],[-.01,-.065,8,.76]]){
 for(let j=0;j<n;j++){let u=x+(rand()-.5)*.37,v=y+(rand()-.5)*.19;
 if(elevation(coord(u,v))>.05){
  // Leave the eastern approach open, with the pines framing the path.
  if(u>.22&&u<.445&&v>.404&&v<.668)u=.446+(u-.22)*.45
  if(nearWorkSite(u,v))continue
  const treeHeight=(.064+rand()*.091)*sc
  if(v<.024&&Math.hypot(u+.079,v-.024)<.153)continue
  pine(grove(u,v).at(u,v),treeHeight)
 }}
 }

 const basic=new Batch(),later=new Batch(),farm=new Batch(),yard=new Batch()
 const field=originsWorld?createFieldArt(root,basis):null,marker=originsWorld?createOutingMarker(root,basis):null
 const wildCamp=originsWorld?createWildCamp(root,basis):null,herd=originsWorld?createWildHerd(root,basis):null
 const updateCamp=originsWorld?createOriginCamp(root,basis):null,updateClans=originsWorld?createClanArt(root,basis):null
 const updateChildren=originsWorld?createChildArt(root):null
 let dwelling=0
 for(let [x,y,s,r] of [[-.32,.45,.09,.22],[-.15,.55,.105,-.18],[.022,.312,.086,.36],[-.38,.29,.07,-.35],[-.34,.57,.055,.05],[.154,.363,.057,-.15]])house(dwelling++<3?basic:later,x,y,s,r>0?'#d35430':'#f18b30',r)
 fields(farm,-.60,.31,'#ffdf55');fields(farm,-.57,.432,'#e1c455')
 const altarBatch=new Batch()
 altar(altarBatch)
 const simpleAltar=altarBatch.make(root)
 const templeMount=new T.Group()
 templeMount.applyMatrix4(basis(...sites[3],1.006))
 root.add(templeMount)
 later.at(...sites[3],1.009,.12);later.shadow(.255)
 let temple=null
 let updateTemple=null
 const fireplace=new T.Group(),pit=new Batch();root.add(fireplace)
 hearth(pit,fireplace,basis,daylight);pit.make(fireplace)
 // Shipyard scaffolding, timber yard and firewood depot.
 buildSite(yard)
 const homes=basic.make(root),town=later.make(root),crops=farm.make(root),works=yard.make(root)
 meadow(b,coord,elevation)
 const r=rng(5658)
 // Orchard trees with multiple layered crowns.
 for(let [x,y] of [[-.31,.18],[-.215,.264],[.056,.212],[.192,.695],[-.258,.568],[-.44,.464],[-.53,.1],[-.26,.019],[.195,.017],[-.75,.464],[-.79,.402],[-.055,.588],[.53,.246]]){
  if(nearWorkSite(x,y))continue;
  if(originsWorld&&x===-.055){x=-.102;y=.693}
  if(originsWorld&&x===-.215){x=-.305;y=.221}
  orchard(b.at(x,y,1.009,r()*Math.PI),.089+.053*r())
 }
 b.make(root)
 const oldTrees=formerGrove.make(root)
 const forest=[]
 for(let j=0;j<4;j++){
  const q=new Batch();
  for(let k=0;k<5;k++){
   let x=-.09+(j-1.6)*.124+(r()-.5)*.084, y=.93+.12*r()
   if(nearWorkSite(x,y))continue
   if(elevation(coord(x,y))>.045)pine(q.at(x,y),.085+.078*r())
  }
  forest.push(q.make(root))
 }
 // A wooden footbridge between the beach and the fishing boats.
 const dock=new Batch()
 jetty(dock)
 const pier=dock.make(root)
 const boats=[]
 for(let j=0;j<2;j++){
  let h=new T.Group(),q=new Batch(),s=j===0?1:.71;
  sailBoat(q,s)
  q.make(h);root.add(h);boats.push(h)
 }
 // Instanced chimney plumes and meadow fireflies.
 const smoke=smokePlumes(daylight)
 const sparks=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:'#ffc06a',toneMapped:false}),38)
 smoke.frustumCulled=sparks.frustumCulled=false;root.add(smoke,sparks)
 const plumes=[[-.32,.45,.09,.22],[-.15,.55,.105,-.18],[.022,.312,.086,.36],[.30,.36,.128,.14]].map(([x,y,s,a])=>basis(x,y,1.009).multiply(new T.Matrix4().makeRotationY(a)).multiply(new T.Matrix4().makeTranslation(s*(s>.095?-.34:.31),s*1.35,-.189*s)))
 const growth=[];
 for(let n=1;n<=5;n++){
 let q=new Batch();
 if(n===1){fields(q,-.438,.38,'#ffe062');fields(q,-.636,.187,'#efb737');fields(q,-.477,.245,'#e7cb4d')}
 if(n===2){house(q,.30,.36,.128,'#266987',.14);house(q,.175,.27,.066,'#ed6134',-.37);house(q,.03,.62,.066,'#b9412a',.27)}
 if(n===3)keep(q.at(.124,.115,1.009,-.12))
 if(n===4){for(let j=0;j<=32;j++){
 let t=PI*j/32,x=originsWorld?-.125+.662*cos(t):-.09+.715*cos(t),y=.48-.531*sin(t);
 if(elevation(coord(x,y))<.04||abs(x+.115)<.075||nearWorkSite(x,y)||Math.hypot(x+.079,y-.024)<.153)continue;q.at(x,y,1.008,t);
 q.put('cube','#a49a87',0,.022,0,.052,.054,.084);q.put('cube','#72634d',0,.055,0,.055,.013,.087);
 if(j%5===0){q.put('pad','#b6a48b',0,.049,0,.078,.11);q.put('cone','#394549',0,.129,0,.088,.09)}}}
 if(n===5)keep(q.at(-.34,.57,1.009),true)
 growth.push(q.make(root))
 }
 // windmill sails and offering display
 const rotor=new T.Group();rotor.applyMatrix4(basis(.124,.115,1.01).multiply(new T.Matrix4().makeTranslation(0,.134,.061)));root.add(rotor)
 let w=new Batch()
 for(let j=0;j<4;j++){let x=j*PI*.5;w.put('cube','#703427',sin(x)*.122,cos(x)*.122,.004,.032,.011,.006,0,-x);w.put('cube','#5a4130',sin(x)*.062,cos(x)*.062,0,.007,.123,.009,0,-x);w.put('cube','#c5b493',sin(x)*.083,cos(x)*.083,.004,.032,.083,.005,0,-x)}
 w.put('stone','#675237',0,0,.009,.037,.037);w.make(rotor)
 const relics=new T.Group();root.add(relics)
 const relicArt=createRelicArt(relics)
 const life=createTideLife(root,{coord,basis,elevation,uniforms:daylight,sites,boats})
 const projectViews=new Map();
 let ghostView=null,ghostKey='';
 function disposeGroup(group){
  const geos=new Set(),mats=new Set();
  group.traverse(o=>{
   if(o.geometry)geos.add(o.geometry);
   if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];for(const m of ms)if(m)mats.add(m)}
  });
  for(const g of geos)if(typeof g.dispose==='function')g.dispose();
  for(const m of mats)if(typeof m.dispose==='function')m.dispose();
 }
 function previewKey(preview){
  const b=preview.bp||{};
  return JSON.stringify([b.building,b.name,b.site,b.bays,b.depth,b.levels,b.steps,b.roof,b.material,b.accent,b.courtyard,b.element,b.drawing,b.forms,b.size,b.scale,preview.site,preview.x,preview.y]);
 }
 const hoists=root.userData.hoists=new Map()
 function syncProjects(state,time){
  const list=state&&Array.isArray(state.projects)?state.projects:[];
  const live=new Set();
  for(let i=0;i<list.length;i++){
   const pr=list[i];
   if(!pr||typeof pr!=='object'||!Number.isInteger(pr.id)||pr.id===0)continue;
   live.add(pr.id);
   let view=projectViews.get(pr.id);
   if(!view){
    const group=new T.Group();
    group.applyMatrix4(basis(pr.x,pr.y,1.008));
    root.add(group);
    view={group,update:makeBuilding(group,pr,false)};
    if(pr.plan&&!pr.completed){view.rig=makeYardRig(group,pr);view.supply=makeSupplyPiles(group,pr)}
    projectViews.set(pr.id,view);
   }
   if(typeof view.update==='function')view.update(pr,time);
   view.rig?.(pr,time);view.supply?.(pr,time);
   if(view.rig?.anchor&&!pr.completed){
    if(!view.hoist)view.hoist=new T.Vector3()
    view.group.updateMatrix()
    hoists.set(pr.id,view.hoist.fromArray(view.rig.anchor).applyMatrix4(view.group.matrix))
   }else hoists.delete(pr.id)
   view.group.visible=true;
  }
  for(const [id,view] of projectViews){
   if(live.has(id))continue;
   root.remove(view.group);
   disposeGroup(view.group);
   projectViews.delete(id);hoists.delete(id);
  }
  const preview=state&&state.projectPreview&&typeof state.projectPreview==='object'?state.projectPreview:null;
  if(!preview){
   if(ghostView){
    root.remove(ghostView.group);
    disposeGroup(ghostView.group);
    ghostView=null;ghostKey='';
   }
   return;
  }
  let key='';
  try{key=previewKey(preview)}catch{key=''}
  if(!ghostView||key!==ghostKey){
   if(ghostView){
    root.remove(ghostView.group);
    disposeGroup(ghostView.group);
   }
   const group=new T.Group();
   group.applyMatrix4(basis(preview.x,preview.y,1.008));
   root.add(group);
   ghostView={group,update:makeBuilding(group,preview,true)};
   ghostKey=key;
  }
  if(typeof ghostView.update==='function')ghostView.update(preview,time);
  ghostView.group.visible=true;
 }
 const shift=new T.Matrix4(),mat=new T.Matrix4(),vec=new T.Vector3();
 let weather=0;
 return (time,level,pending,state,markers=true)=>{
 const origins=!!state?.society,village=!origins||level>=2,port=!origins||level>=3
 if(oldTrees)oldTrees.visible=!origins
 updateCamp?.(state,time);updateClans?.(state,time)
 wildCamp?.(state,time);herd?.(state,time)
 field?.(state,time);marker?.(state,time,markers)
 updateChildren?.(state,time)
 fireplace.visible=!origins||level>0||state.society.dawn>=1
 daylight.flame.value=fireplace.visible?1:0
 daylight.settlement.value=origins?[0,.28,.69,1,1,1][level]:1
 homes.visible=works.visible=village
 town.visible=templeMount.visible=pier.visible=relics.visible=port
 simpleAltar.visible=port&&!temple
 crops.visible=!origins||level>=1
 const season=state?.season?.id;
 weather+=((season==='dry'?1:season==='rich'?.34:season==='rain'?-1:0)-weather)*.044;
 daylight.simTime.value=time;daylight.climate.value=weather;
 forest.forEach((g,i)=>{if(g)g.visible=(state?.forest??100)>12+i*20})
 boats.forEach((obj,i)=>{
 obj.visible=port&&level>=i*2;
 const bp=boatPose(time,i)
 mat.copy(basis(bp.lon,bp.lat,bp.r)).multiply(shift.makeRotationY(bp.yaw)).multiply(shift.makeRotationZ(bp.roll))
 mat.decompose(obj.position,obj.quaternion,obj.scale)
 })
 life.update(time,port?level:-1,state)
 smoke.count=!village?0:port&&level>=2?28:21;
 for(let k=0;k<smoke.count;k++){
  let a=(time*.25+k/7+k*.017)%1
  mat.copy(plumes[k/7|0]).multiply(shift.makeTranslation((.1+.024*sin(time+5*a))*a,.197*a,.02*sin(k)*a))
  mat.scale(vec.setScalar(.025*Math.pow(sin(PI*a),.71)));smoke.setMatrixAt(k,mat)
 }
 smoke.instanceMatrix.needsUpdate=true
 sparks.count=fireplace.visible?(pending?38:14):0;
 for(let k=0;k<sparks.count;k++){
  let a=(time*.49+k*.237)%1,theta=k*1.63+time*.65;
  let d=k<14?.04:.076+.045*sin(a*PI),site=sites[k<14||origins&&!level?4:3];
  mat.copy(basis(site[0]+sin(theta)*d,site[1]+cos(theta)*d,1.048+.173*a)).scale(vec.setScalar(.0021*sin(PI*a)));sparks.setMatrixAt(k,mat)
 }
 sparks.instanceMatrix.needsUpdate=true
 rotor.visible=level>=3;rotor.rotation.z=-time*1.3;growth.forEach((g,i)=>g.visible=level>i&&(!origins||i>1||level>=i+2))
 if(port&&!temple&&art?.shrine){
  temple=art.shrine;templeMount.add(temple);simpleAltar.visible=false
  temple.scale.setScalar(.212);temple.rotation.y=.12
  updateTemple=art.ceremony(templeMount)
 }
 if(port&&updateTemple)updateTemple(time,state,pending)
 if(port)relicArt(state,time)
 syncProjects(state,time)
 }
}
