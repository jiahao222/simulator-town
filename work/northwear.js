// Dress the original Tripo bind poses before generating weights. Added vertices share
// each worker's own bone row, depth pass, material and both instanced levels of detail.
import * as T from 'three'

export function dressWorker(source, woman, near) {
 const p=source.attributes.position, n=source.attributes.normal, uv=source.attributes.uv
 const xyz=[],norm=[],st=[],pigment=[],idx=Array.from(source.index.array)
 for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  // Tuck the topknot and pin inside a fitted hood. Do this to the mesh so the
  // silhouette is also correct in the shadow pass.
  if(y>.933){
   const w=T.MathUtils.smoothstep(y,.933,.964)
   y=.933+(y-.933)*(1-.74*w)
   z+=(.003-z)*w*.8;x*=1-.68*w
  }
  xyz.push(x,y,z);norm.push(n.getX(i),n.getY(i),n.getZ(i))
  st.push(uv.getX(i),uv.getY(i));pigment.push(0,0,0,0)
 }
 const count=xyz.length/3
 const ochre=0xc8974f, hair=woman?0x765136:0x43271d, flax=0xe0c697
 const dye=woman?0x3a5963:0x643f36, leather=0x442c20, edge=woman?0x244357:0x4d3023
 const V=(x,y,z,col,tone=1,tag=1)=>{
  const c=new T.Color(col).multiplyScalar(tone)
  xyz.push(x,y,z);norm.push(0,0,0);st.push(.35,.35);pigment.push(c.r,c.g,c.b,tag)
  return xyz.length/3-1
 }
 // Horizontal sections. Heights, radii, local centre, colour and hem fall.
 function spin(rows,segments=near?22:10,fold=0,tag=1){
  let off=xyz.length/3
  for(let k=0;k<rows.length;k++){
   const [y,w,d,z,col,drop=0,x=0]=rows[k]
   for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments, s=Math.sin(a),c=Math.cos(a),r=1+fold*(.6*Math.sin(7*a+.2)+.4*Math.cos(12*a))
    V(x+w*s*r,y-drop*(.28+.72*Math.abs(c))+fold*.023*Math.cos(a*7),z+d*c*r,col,.94+.06*Math.cos(9*a+.3),tag)
    if(k){
     const lo=off+(k-1)*segments+i,b=off+(k-1)*segments+(i+1)%segments
     idx.push(lo,b,lo+segments,b,b+segments,lo+segments)
    }
   }
  }
 }
 const crown=woman?0x295061:0x58332a
 const cap=woman?0x355263:0x583d36
 spin([[.919,.055,.063,.007,leather,.004],[.927,.058,.065,.008,crown,.005],
 [.933,.058,.066,.008,ochre,.005],[.936,.058,.066,.008,flax,.005],[.942,.057,.065,.008,crown,.005],
 [.944,.059,.066,.006,cap,.004],[.959,.057,.059,-.001,cap],
 [.976,.045,.05,-.012,cap],[.985,.025,.034,-.024,cap],[.99,0,0,-.039,crown]],near?32:10,.03,2)
 // One woollen shoulder wrap, edged in contrasting wool, on top of linen.
 const w=woman?.133:.148
 spin([[.704,w*.87,.105,-.004,leather,.054],[.709,w*.89,.108,-.005,edge,.054],
 [.717,w*.90,.109,-.005,ochre,.054],[.720,w*.91,.109,-.005,flax,.054],[.726,w*.924,.109,-.005,edge,.054],
 [.732,w*.935,.108,-.005,dye,.054],[.782,w*.96,.093,-.009,dye,.038],
 [.804,w*.91,.084,-.009,dye,.03],[.822,.078,.067,-.009,dye,.019],
 [.829,.055,.054,-.004,edge,.012],[.837,.044,.049,-.004,edge,.013],
 [.83,.033,.04,-.004,leather,.015]],near?48:14,.075,2)
 function boss(cx,y,z,rx,ry,d,col){
  const rows=[]
  for(let i=0;i<=(near?6:3);i++){
   const a=(i/(near?6:3)-.5)*Math.PI
   rows.push([y+Math.sin(a)*ry,rx*Math.cos(a),d*Math.cos(a),z,col,0,cx])
  }
  spin(rows,near?10:6)
 }
 const clip=woman?-.048:.042
 boss(clip,.739,.082,.021,.022,.010,leather)
 boss(clip,.740,.089,.018,.019,.007,ochre)
 boss(clip,.74,.094,.013,.014,.005,edge)
 boss(clip,.74,.098,.008,.009,.005,flax)
 if(near)for(let i=0;i<8;i++){
  const a=Math.PI*i*.25
  boss(clip+.016*Math.cos(a),.74+.016*Math.sin(a),.095,.0018,.0018,.0018,flax)
 }
 // Layered locks curve around the back of the skull, the temple and nape.
 // Explicit head weights keep the low ends of the plaits on the moving head.
 for(let i=0;i<(near?13:5);i++){
  const f=i/(near?12:4),a=(f-.5)*3.47, dx=Math.sin(a),dz=-Math.cos(a)
  const tint=[0x483529,0x36251e,0x553826,0x5b3a23][i%4]
  const l=woman?.794:.827
  spin([[l+.022*Math.abs(dx)+.008*Math.sin(i*33),.004,.004,dz*.060-.011,tint,0,dx*.054],
   [l+.046,.016,.015,dz*.057,tint,0,dx*.05],
   [.888,.018,.018,.006+dz*.051,tint,0,dx*.046],
   [.917,.014,.013,.007+dz*.05,tint,0,dx*.045],
   [.941,.007,.006,.008+dz*.043,tint,0,dx*.039]],near?9:5,.10,3)
 }
 for(const s of [-1,1]){
  if(woman){
   for(let k=0;k<(near?3:1);k++){
    const rows=[]
    for(let t=0;t<=18;t++){
     const f=t/18,at=2.1*k+t*1.18,r=(near?.005:.009)*(.40+.86*Math.sqrt(f))
     const a=(near?.005:0)*Math.cos(at)*(.3+.7*f)
     rows.push([.788+.134*f,r,r,.047-.023*f+.004*Math.sin(at),t===2?ochre:[0x784322,0x94633c,0x603c21][k],0,s*(.044+.004*f+a)])
    }
    spin(rows,near?7:5,.082,3)
   }
  }else{
   for(let i=0;i<(near?7:2);i++){
    const f=near?i/6:i,w=near?.009:.016, x=.003+.031*f
    spin([[.795+.022*f+.003*Math.sin(7*i),.0015,.001,.068-.022*f,hair,0,s*x*.61],
     [.811+.016*f,w*.85,.012,.067-.022*f,hair,0,s*x*.76],
     [.825+.018*f,w,.015,.058-.014*f,hair,0,s*x*.95],
     [.840+.023*f,w,.009,.058-.02*f,hair,0,s*x],
     [.846+.03*f,w*.34,.002,.056-.032*f,hair,0,s*x]],near?8:5,.09,3)
   }
  }
 }
 // Uneven wolfskin collar anchored to the shoulder, with overlapping tapered tufts.
 const tufts=near?58:20
 for(let k=0;k<tufts;k++){
  const a=k*2*Math.PI/tufts, dx=Math.sin(a),dz=Math.cos(a), f=Math.sin(k*23.73)*.5+.5
  const col=[0x8b7d6e,0x584d42,0x675e57,0x9e9282,0x4d423c][k%5]
  const h=.803-.027*Math.abs(dz),r=(near?.011:.017)*(.91+f*.35)
  spin([[h-.02-.022*f,.001,.001,.092*dz-.011,col,0,w*dx],
   [h,r,r,.082*dz-.01,col,0,w*.925*dx],
   [h+.02,r*1.22,r*1.3,.068*dz-.008,col,0,w*.66*dx],
   [.828-.006*Math.abs(dz),r*.85,r*.87,.054*dz-.006,col,0,.058*dx],
   [.835+.009*f-.007*Math.abs(dz),r*.35,r*.45,.046*dz-.005,col,0,.047*dx]],near?7:4,.158,4)
 }
 const g=new T.BufferGeometry()
 g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(st,2))
 g.setAttribute('fjordWeave',new T.Float32BufferAttribute(pigment,4))
 // Preserve the source artist's normals at the texture seams.
 g.computeVertexNormals()
 g.attributes.normal.array.set(norm.slice(0,count*3))
 return g
}

// The early rig already owns a neck transform and rawhide clothing. Keep only
// the Tripo face with a bare scalp and loose hair. Never include the wool cap,
// fastening, tunic or jewellery in this detail level.
export function hunterHead(model) {
 const src=model.geometry,a=src.attributes,ids=src.index.array
 const positions=[],normal=[],uv=[],hair=[],index=[],map=new Map()
 const add=i=>{
  if(map.has(i))return map.get(i)
  const k=positions.length/3
  const x=a.position.getX(i),y=a.position.getY(i),z=a.position.getZ(i)
  const lock=a.fjordWeave.getW(i)===3
  const lift=lock?0:T.MathUtils.smoothstep(y,.91,.949)*(1+.08*Math.sin(190*x-83*y)+.07*Math.cos(170*z+65*x))
  positions.push(x*52,(y-.886)*53+.91*lift,(z-.009)*50)
  normal.push(a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i))
  uv.push(a.uv.getX(i),a.uv.getY(i))
  hair.push(lock?1:0)
  map.set(i,k)
  return k
 }
 for(let i=0;i<ids.length;i+=3){
  const u=ids[i],v=ids[i+1],w=ids[i+2],t=a.fjordWeave.getW(u)
  if(t!==3){
   if(t!==0||Math.min(a.position.getY(u),a.position.getY(v),a.position.getY(w))<.825)continue
   if(Math.max(Math.abs(a.position.getX(u)),Math.abs(a.position.getX(v)),Math.abs(a.position.getX(w)))>.069)continue
  }
  index.push(add(u),add(v),add(w))
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(index)
 for(const [name,attr,dim] of [['position',positions,3],['normal',normal,3],['uv',uv,2],['hairLock',hair,1]])geo.setAttribute(name,new T.Float32BufferAttribute(attr,dim))
 const material=model.material.clone()
 material.roughness=.9;material.metalness=0
 material.normalScale.setScalar(.45)
 material.customProgramCacheKey=()=> 'hunter-pbr-v1'
 material.onBeforeCompile=shader=>{
  shader.vertexShader='attribute float hairLock; varying vec4 vHead; varying vec3 vHairDye;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHead=vec4(position,hairLock);\n#ifdef USE_INSTANCING_COLOR\nvHairDye=instanceColor;\n#else\nvHairDye=vec3(.16,.07,.03);\n#endif')
  shader.fragmentShader='varying vec4 vHead; varying vec3 vHairDye;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   vec3 h=vHead.xyz;
   float tone=dot(diffuseColor.rgb,vec3(.21,.71,.08));
   float tuft=smoothstep(.91,1.,vHead.w);
   float darkHair=1.-smoothstep(.013,.06,tone);
   float hair=max(max(tuft,smoothstep(1.65,2.23,h.y+.21*abs(h.x)+.08*sin(h.x*5.))),darkHair*max(smoothstep(.48,1.68,h.y),1.-smoothstep(.3,1.55,h.z)));
   float fibers=.84+.21*sin(h.x*58.+h.y*8.+h.z*22.+sin(4.*h.y+h.x*3.))+.16*cos(h.x*32.+h.y*7.+h.z*7.);
   vec3 lockColor=vHairDye*fibers*mix(.39+min(1.2,tone*18.),.69,tuft);
   diffuseColor.rgb=mix(diffuseColor.rgb,lockColor,hair);
   float strokes=1.-smoothstep(.085,.19,abs(abs(h.x)+h.y*.22-1.39));
   float cheek=smoothstep(1.6,2.3,h.z)*smoothstep(-1.65,-1.31,h.y)*(1.-smoothstep(-.65,-.46,h.y));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.059,.024),cheek*strokes*.7);
  `)
 }
 return {geo,material}
}

// Attach only raw fur to the early torso. It keeps moving with the shoulders
// while the head can turn independently to follow the actor's gaze.
export function hunterMantle(model){
 const src=model.geometry, a=src.attributes, ids=src.index.array
 const pos=[],pig=[],index=[],map=new Map()
 const vertex=i=>{
  if(map.has(i))return map.get(i)
  const j=pos.length/3,p=a.position,c=a.fjordWeave
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const end=1-T.MathUtils.smoothstep(y,.71,.81)
  pos.push(x*(60+end*2),(y-.51)*57+.12-end*1.35,(z+.007)*(61+end*3))
  const shade=(.79+.18*Math.sin(273*x+92*z)+.10*Math.cos(490*x+628*y))*(1.09-.28*end)
  pig.push(c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade)
  map.set(i,j)
  return j
 }
 for(let i=0;i<ids.length;i+=3)if(a.fjordWeave.getW(ids[i])===4)index.push(vertex(ids[i]),vertex(ids[i+1]),vertex(ids[i+2]))
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(pig,3))
 geo.setIndex(index);geo.computeVertexNormals()
 const material=new T.MeshStandardMaterial({roughness:.94,vertexColors:true})
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 vHide;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHide=position;')
  shader.fragmentShader='varying vec3 vHide;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float theta=atan(vHide.x,vHide.z);
   float lock=sin(23.*theta+vHide.y*.84);
   float strand=sin(197.*theta+4.*lock+vHide.y*2.2);
   float tuft=sin(theta*484.+3.*lock+strand+vHide.y*3.7);
   float fringe=1.-smoothstep(.045,.21,fwidth(theta));
   diffuseColor.rgb *= .98+fringe*(.24*strand+.21*tuft+.13*lock);
  `)
 }
 return {geo,material}
}