import * as T from 'three'
import {softenForeground} from './followFade.js'

// Preserve the textured Tripo steps, column bases, open arcade and capitals.
// All new roof details are static and share a single draw call in both eyes.
export function buildSpire(shrine){
 const g=shrine.geometry, p=g.attributes.position, index=g.index.array,base=[]
 for(let i=0;i<index.length;i+=3){
  const a=index[i],b=index[i+1],c=index[i+2]
  if(Math.max(p.getY(a),p.getY(b),p.getY(c))<.428)base.push(a,b,c)
 }
 g.setIndex(base)
 const points=[],colors=[],tmp=new T.Color(),N=8,step=2*Math.PI/N
 const stone=0xa69980,slate=0x293c50,wood=0x523425,iron=0x2c3032,gold=0xd3a55f
 const at=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r]
 function tri(a,b,c,col,light=1){
  points.push(...a,...b,...c)
  tmp.set(col).multiplyScalar(light)
  for(let i=0;i<3;i++)colors.push(tmp.r,tmp.g,tmp.b)
 }
 function quad(a,b,c,d,color,light){tri(a,b,c,color,light);tri(c,d,a,color,light)}
 function band(y0,r0,y1,r1,col,offset=step/2){
  for(let i=0;i<N;i++){
   const a=i*step+offset
   quad(at(a,r0,y0),at(a+step,r0,y0),at(a+step,r1,y1),at(a,r1,y1),col)
  }
 }
 function beam(a,b,r,col,depth=r){
  const l=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
  const u=new T.Vector3().crossVectors(l,Math.abs(l.y)>.95?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize()
  const v=new T.Vector3().crossVectors(l,u).normalize().multiplyScalar(depth)
  u.multiplyScalar(r)
  const side=(point,i)=>new T.Vector3(...point).addScaledVector(u,i===0||i===1?1:-1).addScaledVector(v,i===0||i===3?1:-1).toArray()
  const P=[0,1,2,3].map(i=>side(a,i)),Q=[0,1,2,3].map(i=>side(b,i))
  for(let i=0;i<4;i++){const next=(i+1)%4;quad(P[i],P[next],Q[next],Q[i],col)}
  quad(...P,col);quad(...Q.reverse(),col)
 }
 // Staggered courses with overhanging lead lips, corner ribs and an oak soffit.
 function roof(y,R,H,top,rows,cols){
  const deck=(a,h,x,off=0)=>{
   const r=R+(top-R)*h,d=Math.cos(step/2)*r+off,w=Math.sin(step/2)*r*x
   return [Math.sin(a)*d+Math.cos(a)*w,y+H*h,Math.cos(a)*d-Math.sin(a)*w]
  }
  band(y-.025,0,y-.025,R,wood);band(y-.026,R,y,R,iron)
  band(y-.007,R+.001,y,R+.001,gold)
  band(y,R,y+H,top,slate)
  for(let i=0;i<N;i++){
   const a=i*step
   for(let j=0;j<rows;j++){
    const m=Math.round(cols*(1-.70*j/rows)),h=j/rows,k=(j+1)/rows
    for(let b=0;b<m;b++){
     const l=-1+2*b/m+.001,r=-1+2*(b+1)/m-.001
     const A=deck(a,h,l,.008),B=deck(a,h,r,.008)
     const shade=.82+.29*Math.abs(Math.sin((b+1)*52.39+j*71.27+i*82.43))
     quad(A,B,deck(a,k,r,.001),deck(a,k,l,.001),[0x364958,0x334d60,0x415868,0x415260][(b+j*5+i)%4],shade)
     quad(deck(a,h,l),deck(a,h,r),B,A,iron)
    }
   }
   beam(at(a+step*.5,R+.006,y),at(a+step*.5,top+.004,y+H),.009,0x846747)
  }
 }
 band(.367,.37,.383,.393,stone)
 band(.38,.394,.40,.417,0x5a4230)
 band(.391,.418,.404,.423,gold)
 roof(.416,.432,.293,.126,11,10)
 // Lighted tower with a deep timber frame and diagonal arch braces.
 band(.69,.154,.721,.154,wood);band(.716,.166,.733,.166,gold)
 band(.728,.127,.872,.127,0xd79649)
 for(let i=0;i<N;i++){
  const a=i*step,h=a+step/2
  beam(at(h,.137,.729),at(h,.137,.88),.014,wood)
  beam(at(a,.125,.73),at(a,.125,.874),.004,iron)
  for(const d of [-1,1])beam(at(a+d*.35,.132,.805),at(a,.132,.86),.008,stone)
 }
 band(.855,.15,.881,.176,wood)
 roof(.884,.188,.238,.025,7,5)
 band(1.105,.032,1.143,.027,gold);band(1.14,.028,1.232,0,gold)
 // Four slate dormers break the large facets at the cardinal points.
 for(let i=0;i<4;i++){
  const a=i*Math.PI/2
  const spot=(x,y,z)=>[Math.cos(a)*x+Math.sin(a)*z,y,Math.cos(a)*z-Math.sin(a)*x]
  for(const s of [-1,1]){
   const A=spot(.088*s,.475,.37),B=spot(0,.613,.37)
   quad(A,B,spot(0,.613,.19),spot(.088*s,.475,.19),slate)
   tri(spot(.083*s,.47,.362),spot(0,.47,.362),spot(0,.612,.362),wood)
   beam(A,B,.009,gold)
   beam(spot(.075*s,.46,.36),spot(.075*s,.491,.36),.009,wood)
   beam(spot(.03*s,.49,.366),spot(.03*s,.535,.366),.009,0xf3b869,.014)
  }
  beam(spot(0,.614,.38),spot(0,.614,.18),.008,gold)
  beam(spot(-.08,.477,.37),spot(.08,.477,.37),.01,wood)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geo.computeVertexNormals()
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.77,metalness:.23,side:T.DoubleSide})
 softenForeground(mat)
 const roofMesh=new T.Mesh(geo,mat)
 roofMesh.name='霜湾圣所 · 八角钟楼'
 roofMesh.castShadow=roofMesh.receiveShadow=true
 shrine.add(roofMesh)
}