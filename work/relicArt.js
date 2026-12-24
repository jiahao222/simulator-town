import * as T from 'three'

// Hovering votive reliquary for the earth shrine at sites[3].
// Local +Y is radial up, +Z faces the southern, slightly elevated view.
const {sin,cos,abs,sqrt,PI,min,max,pow,atan2,floor}=Math
const TAU=PI*2
const LON=-.12,LAT=.19,RADIUS=1.222
const UP=new T.Vector3(0,1,0)

const clamp=(v,a,b)=>v<a?a:v>b?b:v
const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const band=(y,a,b,f=.0008)=>ss(a-f,a+f,y)*(1-ss(b-f,b+f,y))
const C=h=>new T.Color(h)

function xf(px=0,py=0,pz=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1){
 const m=new T.Matrix4()
 return m.compose(new T.Vector3(px,py,pz),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(sx,sy,sz))
}

function anchorMatrix(){
 const ex=cos(LON),ez=-sin(LON)
 const nx=sin(LON)*cos(LAT),ny=sin(LAT),nz=cos(LON)*cos(LAT)
 return new T.Matrix4().makeBasis(
  new T.Vector3(ex,0,ez),
  new T.Vector3(nx,ny,nz),
  new T.Vector3(-ez*ny,ez*nx-ex*nz,ex*ny)
 ).setPosition(nx*RADIUS,ny*RADIUS,nz*RADIUS)
}

class Builder{
 constructor(){this.pos=[];this.nor=[];this.col=[]}
 add(geo,matrix,color,colorFn){
  let g=geo.index?geo.toNonIndexed():geo.clone()
  if(!g.attributes.normal)g.computeVertexNormals()
  if(matrix)g.applyMatrix4(matrix)
  const p=g.attributes.position,n=g.attributes.normal
  const base=color instanceof T.Color?color:new T.Color(color)
  const tmp=new T.Color()
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   this.pos.push(x,y,z)
   this.nor.push(n.getX(i),n.getY(i),n.getZ(i))
   if(colorFn){colorFn(tmp,x,y,z);this.col.push(tmp.r,tmp.g,tmp.b)}
   else this.col.push(base.r,base.g,base.b)
  }
  g.dispose()
  return this
 }
 addIndexed(positions,indices,color,colorFn,matrix){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setIndex(indices)
  if(matrix)geo.applyMatrix4(matrix)
  geo.computeVertexNormals()
  const p=geo.attributes.position,n=geo.attributes.normal,ix=geo.index
  const base=color instanceof T.Color?color:new T.Color(color)
  const tmp=new T.Color()
  for(let i=0;i<ix.count;i++){
   const vi=ix.getX(i),x=p.getX(vi),y=p.getY(vi),z=p.getZ(vi)
   this.pos.push(x,y,z)
   this.nor.push(n.getX(vi),n.getY(vi),n.getZ(vi))
   if(colorFn){colorFn(tmp,x,y,z);this.col.push(tmp.r,tmp.g,tmp.b)}
   else this.col.push(base.r,base.g,base.b)
  }
  geo.dispose()
  return this
 }
 addColored(positions,colors,indices,matrix){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setIndex(indices)
  if(matrix)geo.applyMatrix4(matrix)
  geo.computeVertexNormals()
  const p=geo.attributes.position,n=geo.attributes.normal,ix=geo.index
  for(let i=0;i<ix.count;i++){
   const vi=ix.getX(i)
   this.pos.push(p.getX(vi),p.getY(vi),p.getZ(vi))
   this.nor.push(n.getX(vi),n.getY(vi),n.getZ(vi))
   this.col.push(colors[vi*3],colors[vi*3+1],colors[vi*3+2])
  }
  geo.dispose()
  return this
 }
 build(){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(this.nor,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(this.col,3))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
 }
}

function radSeq(arr){
 return t=>{const f=t*(arr.length-1),i=min(arr.length-2,floor(f)),u=f-i;return arr[i]+(arr[i+1]-arr[i])*u}
}
function profileRadius(prof,y){
 if(y<=prof[0][1])return prof[0][0]
 for(let i=1;i<prof.length;i++){
  if(y<=prof[i][1]){
   const a=prof[i-1],b=prof[i],u=(y-a[1])/max(1e-7,b[1]-a[1])
   return a[0]+(b[0]-a[0])*u
  }
 }
 return prof[prof.length-1][0]
}
function addCyl(mb,a,b,r0,r1,color,radial=6,colorFn){
 const A=new T.Vector3(a[0],a[1],a[2]),B=new T.Vector3(b[0],b[1],b[2])
 const d=B.clone().sub(A),len=d.length()
 if(len<1e-7)return
 const m=new T.Matrix4().compose(
  A.clone().add(B).multiplyScalar(.5),
  new T.Quaternion().setFromUnitVectors(UP,d.normalize()),
  new T.Vector3(1,1,1)
 )
 mb.add(new T.CylinderGeometry(r1,r0,len,radial,1,false),m,color,colorFn)
}
function addSphere(mb,x,y,z,sx,sy,sz,color,seg=8,colorFn){
 mb.add(new T.SphereGeometry(1,seg,max(4,seg>>1)),xf(x,y,z,0,0,0,sx,sy,sz),color,colorFn)
}
function sweep(mb,pts,radii,color,opt={}){
 const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(p[0],p[1],p[2])),false,'catmullrom',.5)
 const seg=opt.segments||Math.max(8,pts.length*4)
 const radial=opt.radial||6
 const aspect=opt.aspect||1
 const frames=curve.computeFrenetFrames(seg,false)
 const rAt=typeof radii==='function'?radii:Array.isArray(radii)?radSeq(radii):()=>radii
 const pos=[],idx=[],c=new T.Vector3(),v=new T.Vector3()
 for(let i=0;i<=seg;i++){
  const t=i/seg
  curve.getPointAt(t,c)
  const N=frames.normals[i],B=frames.binormals[i],r=rAt(t)
  for(let j=0;j<radial;j++){
   const a=j/radial*TAU
   v.copy(c).addScaledVector(N,cos(a)*r).addScaledVector(B,sin(a)*r*aspect)
   pos.push(v.x,v.y,v.z)
  }
 }
 for(let i=0;i<seg;i++){
  for(let j=0;j<radial;j++){
   const a=i*radial+j,b=(i+1)*radial+j,d=i*radial+(j+1)%radial,e=(i+1)*radial+(j+1)%radial
   idx.push(a,d,b,b,d,e)
  }
 }
 if(opt.cap!==false){
  const p0=curve.getPointAt(0),p1=curve.getPointAt(1)
  const ci=pos.length/3
  pos.push(p0.x,p0.y,p0.z)
  for(let j=0;j<radial;j++)idx.push(ci,(j+1)%radial,j)
  const ce=pos.length/3
  pos.push(p1.x,p1.y,p1.z)
  for(let j=0;j<radial;j++)idx.push(ce,seg*radial+j,seg*radial+(j+1)%radial)
 }
 mb.addIndexed(pos,idx,color,opt.colorFn,opt.matrix||null)
}
function lathe(mb,prof,color,colorFn,opt={}){
 const g=new T.LatheGeometry(prof.map(p=>new T.Vector2(p[0],p[1])),opt.segments||24,opt.phiStart||0,opt.phiLength||TAU)
 mb.add(g,opt.matrix||null,color,colorFn)
}
function torus(mb,r,tube,color,matrix,radial=6,tubular=20,arc=TAU,colorFn){
 mb.add(new T.TorusGeometry(r,tube,radial,tubular,arc),matrix,color,colorFn)
}
function roundedRect(w,h,r){
 const s=new T.Shape(),x=-w/2,y=-h/2
 s.moveTo(x+r,y)
 s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r)
 s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h)
 s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r)
 s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y)
 s.closePath()
 return s
}
function addRoundBox(mb,w,d,h,corner,bevel,color,colorFn,yCenter){
 const g=new T.ExtrudeGeometry(roundedRect(w,d,corner),{
  depth:max(.0001,h-2*bevel),bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,steps:1,curveSegments:3
 })
 g.rotateX(-PI/2)
 g.computeBoundingBox()
 const bb=g.boundingBox
 g.translate(-(bb.min.x+bb.max.x)/2,yCenter-(bb.min.y+bb.max.y)/2,-(bb.min.z+bb.max.z)/2)
 mb.add(g,null,color,colorFn)
 g.dispose()
}
function faceted(geo){
 const g=geo.index?geo.toNonIndexed():geo
 g.computeVertexNormals()
 return g
}

// ---------------------------------------------------------------------------
// Pending gifts: 0 golden ear of grain, 1 bound long-burning wood, 2 glazed zun.
// ---------------------------------------------------------------------------

const GRAIN_PROFILE=[[0,-.5],[.16,-.45],[.34,-.28],[.47,-.04],[.48,.15],[.36,.34],[.16,.46],[0,.5]].map(p=>new T.Vector2(p[0],p[1]))
const GRAIN_GEO=new T.LatheGeometry(GRAIN_PROFILE,10)

function blade(mb,pts,radii,cA,cB,opt={}){
 const a=pts[0],b=pts[pts.length-1]
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l2=dx*dx+dy*dy+dz*dz||1
 sweep(mb,pts,radii,cA,{
  radial:opt.radial||6,segments:opt.segments||12,aspect:opt.aspect||.28,cap:false,
  colorFn:(o,x,y,z)=>{
   const k=clamp(((x-a[0])*dx+(y-a[1])*dy+(z-a[2])*dz)/l2,0,1)
   o.copy(cA).lerp(cB,k)
  }
 })
 if(opt.vein){
  sweep(mb,pts,opt.vein,opt.veinColor||cB,{radial:4,segments:10,aspect:1,cap:false})
 }
}

function buildWheat(mb){
 const bronze=C('#6d512a'),dark=C('#4d381e'),gold=C('#c19443'),bright=C('#e2bb6c'),pale=C('#f0d79b')
 const leafA=C('#6f6533'),leafB=C('#b79d52'),awn=C('#d7b263')
 const gBase=C('#a97b34'),gLight=C('#dfb665'),gHi=C('#f0d28a')

 // suspension loop and bail
 torus(mb,.0026,.00058,bronze,xf(0,.0326,0),6,18)
 addCyl(mb,[.0018,.0294,0],[0,.0311,0],.0009,.00065,bronze,6)

 // gently bowed stem
 sweep(mb,[[-.0020,-.0285,0],[-.0014,-.016,.0004],[.0002,-.004,.0008],[.0018,.008,.0005],[.0024,.020,0],[.0019,.0300,0]],
  [.0018,.00155,.0014,.0013,.00105,.00075],gold,{
   radial:6,segments:24,
   colorFn:(o,x,y,z)=>o.copy(bronze).lerp(gold,clamp((y+.0285)/.056,0,1))
  })
 for(const [x,y] of [[-.0014,-.016],[.0002,-.004],[.0018,.008]]){
  torus(mb,.00185,.00048,bronze,xf(x,y,0,PI/2,0,0),5,10)
 }

 // long gilded leaves, each with a raised midrib
 blade(mb,[[-.0016,-.023,0],[-.0085,-.020,.0012],[-.0165,-.011,.0020],[-.0205,-.001,.0015]],
  [.0012,.0022,.0019,.0002],leafA,leafB,{vein:.00030,veinColor:gold})
 blade(mb,[[.0004,-.013,0],[.0078,-.009,.0012],[.0148,.000,.0018],[.0192,.008,.0010]],
  [.0011,.00195,.0017,.0002],leafA,leafB,{vein:.00028,veinColor:gold})
 blade(mb,[[-.0006,-.0265,0],[.0055,-.0245,.0010],[.0115,-.019,.0012],[.0150,-.013,.0008]],
  [.0010,.0015,.00125,.0002],leafA,leafB,{vein:.00024,veinColor:gold})
 blade(mb,[[.0016,.001,0],[-.004,.0045,.0008],[-.0088,.0105,.0010]],
  [.0009,.00135,.0002],leafA,leafB)

 // the ear: alternating paired kernels around a thin rachis
 sweep(mb,[[.0022,.001,0],[.0027,.008,.0004],[.0021,.015,0],[.0024,.022,-.0004],[.0021,.0295,0]],
  [.0014,.0013,.0012,.0011,.0007],bronze,{radial:5,segments:16})

 const kernels=[]
 for(let i=0;i<7;i++){
  for(const side of [-1,1]){
   const y=.0030+i*.00335+(side>0?.00055:0)
   const th=.94-i*.072
   const len=.0093-.00025*i,wid=.00475,dep=.0041
   const dir=new T.Vector3(side*sin(th),cos(th),side*.11).normalize()
   const cx=.0022+dir.x*len*.46,cy=y+dir.y*len*.46,cz=dir.z*len*.46+(side>0?.0005:-.0005)
   const m=new T.Matrix4().compose(
    new T.Vector3(cx,cy,cz),
    new T.Quaternion().setFromUnitVectors(UP,dir),
    new T.Vector3(wid,len,dep)
   )
   const vary=.88+.12*(((i*3+(side>0?2:0))%5)/4)
   mb.add(GRAIN_GEO,m,gBase,(o,x,y2,z)=>{
    const k=clamp((y2-(cy-dir.y*len*.5))/(dir.y*len),0,1)
    o.copy(gBase).lerp(gLight,k*vary)
    o.lerp(gHi,ss(.68,1,k)*.55)
   })
   const tip=new T.Vector3(cx+dir.x*len*.47,cy+dir.y*len*.47,cz+dir.z*len*.47)
   const end=tip.clone().add(new T.Vector3(dir.x*.70+side*(.85+.06*((i+1)%2)),dir.y*.35+.40,dir.z*.50).normalize().multiplyScalar(.0088+.0008*((i*7+3)%3)-.00020*i))
   addCyl(mb,[tip.x,tip.y,tip.z],[end.x,end.y,end.z],.00048,.00011,awn,4)
   kernels.push({tip,side,i})
  }
 }
 // terminal spikelet
 {
  const dir=new T.Vector3(.10,.99,.04).normalize(),len=.0074
  const cx=.0023+dir.x*len*.46,cy=.0258+dir.y*len*.46,cz=0
  const m=new T.Matrix4().compose(new T.Vector3(cx,cy,cz),new T.Quaternion().setFromUnitVectors(UP,dir),new T.Vector3(.0043,len,.0038))
  mb.add(GRAIN_GEO,m,gBase,(o,x,y,z)=>{
   const k=clamp((y-(cy-dir.y*len*.5))/(dir.y*len),0,1)
   o.copy(gBase).lerp(gLight,k);o.lerp(gHi,ss(.6,1,k)*.6)
  })
  addCyl(mb,[cx+dir.x*len*.45,cy+dir.y*len*.45,0],[cx+.0010,cy+.0050,0],.00042,.00010,awn,4)
 }

 // small collar where the ear joins the stem
 torus(mb,.0018,.00052,bright,xf(.002,0,0,PI/2,0,0),5,10)
}

function buildWoodBundle(mb){
 const bark=[C('#5b3d27'),C('#704d2f'),C('#4b3322'),C('#7a5631')]
 const patina=C('#9a7840'),charDark=C('#211b18'),charWarm=C('#4a2a1c'),cut=C('#cba05c'),cutDark=C('#866033')
 const gold=C('#c89b4c'),brightGold=C('#e7c377'),darkGold=C('#7d5b2b'),cord=C('#6d4528')

 const logs=[
  {x:0,z:0,r:.00555,len:.0555,yc:-.0008,splay:0,seed:1.3},
  {x:.0126,z:0,r:.00515,len:.0535,yc:-.0005,splay:.040,seed:2.1},
  {x:.0039,z:.0120,r:.00510,len:.0560,yc:-.0010,splay:.045,seed:3.4},
  {x:-.0102,z:.0074,r:.00515,len:.0520,yc:.0001,splay:.038,seed:4.7},
  {x:-.0102,z:-.0074,r:.00505,len:.0545,yc:-.0009,splay:.043,seed:5.2},
  {x:.0039,z:-.0120,r:.00510,len:.0515,yc:.0004,splay:.036,seed:6.6}
 ]

 for(const L of logs){
  const a=Math.atan2(L.z,L.x)
  const sx=L.splay*cos(a),sz=L.splay*sin(a)
  const rx=sz,rz=-sx
  const m=xf(L.x,L.yc,L.z,rx,0,rz)
  const baseCol=bark[floor(L.seed)%bark.length]
  const yTop=L.yc+L.len*.5*cos(L.splay)
  const geo=new T.CylinderGeometry(L.r*.91,L.r*1.04,L.len,9,6,true)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ang=atan2(z,x),yn=y/L.len+.5
   const f=1+.075*sin(ang*3+L.seed)+.045*sin(ang*5-yn*9+L.seed*2.3)+.028*sin(yn*15+L.seed*1.7)
   p.setX(i,x*f+sin(yn*PI*1.4+L.seed)*.00065)
   p.setZ(i,z*f+cos(yn*PI+L.seed)*.00030)
  }
  geo.computeVertexNormals()
  mb.add(geo,m,baseCol,(o,x,y,z)=>{
   const k=clamp((y-(yTop-.013))/.013,0,1)
   const grain=.5+.5*sin(x*310+z*270+y*95+L.seed*3.1)
   o.copy(baseCol).lerp(patina,grain*.34)
   o.lerp(charWarm,ss(0,.45,k)*.5)
   o.lerp(charDark,ss(.35,1,k)*.9)
  })
  geo.dispose()

  // end faces
  const top=new T.Vector3(0,L.len*.5,0).applyMatrix4(m)
  const bot=new T.Vector3(0,-L.len*.5,0).applyMatrix4(m)
  mb.add(new T.CircleGeometry(L.r*.88,10),xf(top.x,top.y,top.z,-PI/2,0,rz),charDark,(o,x,y,z)=>o.copy(charDark).lerp(charWarm,.35+.3*sin(x*600+z*520)))
  mb.add(new T.CircleGeometry(L.r*.90,10),xf(bot.x,bot.y,bot.z,PI/2,0,rz),cut,(o,x,y,z)=>{
   const d=Math.hypot(x-L.x,z-L.z)/L.r
   o.copy(cut).lerp(cutDark,.25+.35*(.5+.5*sin(d*22)))
  })
  for(const rr of [.36,.67]){
   torus(mb,L.r*rr,.00030,cutDark,xf(bot.x,bot.y-.00015,bot.z,PI/2,0,0),4,12)
  }
  // charcoal flecks at the charred top
  for(let k=0;k<2;k++){
   const ox=cos(k*2.7+L.seed)*L.r*.36,oz=sin(k*1.9+L.seed)*L.r*.36
   mb.add(faceted(new T.DodecahedronGeometry(L.r*.27,0)),xf(top.x+ox,top.y+.0006,top.z+oz,L.seed+k,0,0,1,.8,1),charDark,(o,x,y,z)=>o.copy(charDark).lerp(charWarm,.25))
  }
 }

 // three bindings around the waist
 const bindR=.0198
 for(const [y,col,res] of [[-.0066,gold,brightGold],[-.0026,cord,gold],[.0014,gold,brightGold]]){
  torus(mb,bindR,.00128,col,xf(0,y,0,PI/2,0,0,1,1,1),6,30,TAU,(o,x,yy,z)=>{
   const k=.5+.5*sin(atan2(x,z)*3+y*90)
   o.copy(col).lerp(res,.22+.25*k)
  })
 }
 // studs on the gilded straps
 for(let j=0;j<7;j++){
  const a=(j/6-.5)*2.2
  for(const y of [-.0066,.0014]){
   addSphere(mb,sin(a)*bindR,y,cos(a)*bindR,.00105,.00105,.00105,brightGold,6)
  }
 }

 // knot, hanging cords and a small bronze tally
 addSphere(mb,0,-.0026,.0181,.0026,.0020,.0016,cord,8)
 sweep(mb,[[.0015,-.0032,.0184],[.0034,-.010,.0189],[.0026,-.0185,.0184]],[.00095,.00075,.00050],cord,{radial:5,segments:10})
 sweep(mb,[[-.0014,-.0032,.0184],[-.0028,-.011,.0190],[-.0042,-.0165,.0182]],[.00090,.00070,.00046],cord,{radial:5,segments:10})
 addSphere(mb,.0026,-.0197,.0184,.0012,.0017,.0012,gold,6)
 addSphere(mb,-.0042,-.0177,.0182,.0011,.0016,.0011,gold,6)
 // small tally plaque in front of the cords
 mb.add(new T.BoxGeometry(.0060,.0086,.0009),xf(.0008,-.0135,.0194,0,0,-.10),gold,(o,x,y,z)=>{
  const frame=abs(x-.0008)>.0024||abs(y+.0135)>.0036
  o.copy(frame?brightGold:darkGold).lerp(gold,frame?.35:.7)
 })

 // top bail and ring
 addCyl(mb,[0,.0264,.001],[0,.0302,0],.00095,.00072,cord,6)
 torus(mb,.00255,.00060,gold,xf(0,.0323,0,0,0,.05),6,18)
}

function buildZun(mb){
 const deep=C('#113d48'),teal=C('#1f666e'),tealLight=C('#4e9d96'),celadon=C('#9ac9b6')
 const cream=C('#ead8b4'),red=C('#a94e35'),darkRed=C('#6d2d21'),navy=C('#0a2a33')
 const gold=C('#c89f50'),brightGold=C('#e4c273'),darkGold=C('#7c5a2d'),umber=C('#4a3723'),interior=C('#08232a')

 const prof=[
  [.0001,-.0310],[.0095,-.0310],[.0110,-.0302],[.0110,-.0286],[.0098,-.0274],
  [.0128,-.0240],[.0165,-.0208],[.0188,-.0185],[.0206,-.0150],[.0218,-.0120],[.0224,-.0090],
  [.0226,-.0060],[.0226,-.0030],[.0224,.0000],[.0220,.0030],[.0213,.0060],[.0198,.0085],
  [.0175,.0108],[.0152,.0135],[.0130,.0165],[.0118,.0185],[.0114,.0198],[.0124,.0222],
  [.0150,.0245],[.0178,.0265],[.0196,.0280],[.0205,.0290],[.0206,.0300],[.0198,.0312],
  [.0190,.0320],[.0186,.0314]
 ]
 const colorOuter=(o,x,y,z)=>{
  const g=ss(-.026,.008,y),sh=ss(.008,.024,y)
  o.copy(deep).lerp(teal,g).lerp(celadon,sh*.78)
  const phi=atan2(x,z)/TAU+.5
  // painted lozenge band around the belly
  if(y>-.0180&&y<-.0082){
   const chk=sin(phi*TAU*8)*sin((y+.0131)/.0098*PI*2)
   if(chk>.12)o.copy(cream).lerp(red,ss(.12,.75,chk)*.72)
   else if(chk<-.46)o.copy(navy).lerp(deep,.45)
   else o.copy(teal).lerp(tealLight,.35+.25*cos((y+.0131)/.0098*PI))
  }
  // a quieter cloud band on the shoulder
  if(y>.0000&&y<.0058){
   const q=sin(phi*TAU*10+y*420)
   if(q>.30)o.copy(cream).lerp(gold,.45)
   else if(q<-.62)o.copy(deep)
  }
  let gb=0
  gb=max(gb,band(y,-.0230,-.0212,.0007))
  gb=max(gb,band(y,-.0204,-.0194,.0005))
  gb=max(gb,band(y,-.0089,-.0078,.0005))
  gb=max(gb,band(y,.0063,.0075,.0005))
  gb=max(gb,band(y,.0168,.0192,.0008))
  gb=max(gb,band(y,.0264,.0276,.0006))
  if(y<-.0268)gb=max(gb,ss(-.031,-.0278,y))
  o.lerp(gold,clamp(gb,0,1))
  if(y>.0284)o.lerp(brightGold,ss(.0284,.0318,y)*.92)
 }
 lathe(mb,prof,gold,colorOuter,{segments:32})
 // dark glazed interior
 lathe(mb,[[.0185,.0312],[.0178,.0294],[.0158,.0254],[.0112,.0200],[.0068,.0174],[.0001,.0168]],interior,(o,x,y,z)=>{
  o.copy(navy).lerp(interior,ss(.017,.031,y)*.6)
 },{segments:24})

 // raised gilded rings
 const ringSpec=[[-.0297,.0108,.00055],[-.0208,.0167,.00062],[-.0083,.0220,.00055],[.0069,.0210,.00060],[.0180,.0124,.00055],[.0315,.0200,.00072]]
 for(const [y,r,t] of ringSpec){
  torus(mb,r,t,gold,xf(0,y,0,PI/2,0,0),6,32,TAU,(o,x,yy,z)=>o.copy(gold).lerp(brightGold,.35+.25*sin(atan2(x,z)*6)))
 }

 // beading around the shoulder
 for(let j=0;j<18;j++){
  const a=j/18*TAU,y=.0108,r=.0193
  addSphere(mb,sin(a)*r,y,cos(a)*r,.00115,.00115,.00115,j%3===0?cream:brightGold,6)
 }

 // two ring-handled lugs
 for(const side of [-1,1]){
  addSphere(mb,side*.0152,.0148,0,.0029,.0032,.0022,gold,8,(o,x,y,z)=>o.copy(darkGold).lerp(gold,.55+.3*sin(y*400)))
  torus(mb,.0046,.00128,gold,xf(side*.0197,.0124,0,0,PI/2,0),6,20,TAU,(o,x,y,z)=>o.copy(gold).lerp(brightGold,ss(.006,.019,y)*.5))
  addSphere(mb,side*.0156,.0176,0,.00155,.00155,.00155,brightGold,6)
 }

 // front medallion
 const my=-.0012,mr=profileRadius(prof,my)
 torus(mb,.0043,.00085,brightGold,xf(0,my,mr+.0001,0,0,0),6,22)
 mb.add(new T.CircleGeometry(.0035,18),xf(0,my,mr+.00018,0,0,0),red,(o,x,y,z)=>{
  const d=Math.hypot(x,y-my)/.0035
  o.copy(red).lerp(cream,ss(.15,.75,d)*.42)
 })
 addSphere(mb,0,my,mr+.0007,.0017,.0017,.0009,brightGold,8)

 // raised cloud scrolls flanking the belly
 for(const side of [-1,1]){
  const pts=[]
  for(let k=0;k<=6;k++){
   const u=k/6,x=side*(.0068+.0042*sin(u*PI)),y=.0012+u*.0056
   const r=profileRadius(prof,y)
   pts.push([x,y,sqrt(max(.00004,r*r-x*x))+.00055])
  }
  sweep(mb,pts,[.00055,.00062,.00055,.00045],gold,{radial:5,segments:10,aspect:.8})
 }
}

// ---------------------------------------------------------------------------
// Sanctum pulse artifacts: water bottle, fire hammer, earth seal, wind banner, wood branch.
// ---------------------------------------------------------------------------

function buildTideBottle(mb){
 const deep=C('#0d3848'),sea=C('#155565'),teal=C('#1f747c'),cyan=C('#49a5a8'),celadon=C('#9dd3cb')
 const foam=C('#cfe7df'),navy=C('#082833'),gold=C('#c7a04f'),brightGold=C('#e5c578'),darkGold=C('#7b5a2d'),gem=C('#6ac7c5')

 const prof=[
  [.0001,-.0305],[.0088,-.0305],[.0102,-.0290],[.0098,-.0265],[.0126,-.0240],
  [.0158,-.0175],[.0178,-.0110],[.0187,-.0060],[.0186,.0000],[.0176,.0050],
  [.0152,.0090],[.0122,.0122],[.0098,.0150],[.0085,.0178],[.0081,.0205],
  [.0088,.0232],[.0106,.0250],[.0128,.0262],[.0142,.0272],[.0145,.0282],
  [.0136,.0288],[.0124,.0282]
 ]
 const colorOuter=(o,x,y,z)=>{
  o.copy(deep).lerp(sea,ss(-.026,-.012,y))
  o.lerp(teal,ss(-.014,.002,y)*.85)
  o.lerp(cyan,ss(.000,.014,y)*.45)
  o.lerp(celadon,ss(.012,.024,y)*.82)
  if(y>.0278)o.lerp(brightGold,ss(.0278,.0290,y)*.9)
  const phi=atan2(x,z)/TAU+.5
  // scrolling sea-wave frieze on the belly
  if(y>-.0205&&y<-.0055){
   const wv=sin(phi*TAU*6+(y+.013)*165)
   if(wv>.34)o.copy(foam).lerp(celadon,.35+.35*sin(phi*TAU*3))
   else if(wv<-.68)o.copy(navy).lerp(deep,.4)
   else o.lerp(cyan,.15+.15*(.5+.5*cos(phi*TAU*6)))
  }
  // small cloud scrolls on shoulder
  if(y>.006&&y<.014){
   const q=sin(phi*TAU*9-y*520)
   if(q>.42)o.copy(foam).lerp(cyan,.35)
  }
  let gb=0
  gb=max(gb,band(y,-.0264,-.0246,.0007))
  gb=max(gb,band(y,-.0198,-.0188,.0005))
  gb=max(gb,band(y,-.0058,-.0046,.0005))
  gb=max(gb,band(y,.0120,.0132,.0005))
  gb=max(gb,band(y,.0194,.0206,.0005))
  gb=max(gb,band(y,.0228,.0238,.0004))
  if(y<-.0292)gb=max(gb,ss(-.0305,-.0290,y))
  o.lerp(gold,clamp(gb,0,1))
 }
 lathe(mb,prof,gold,colorOuter,{segments:30})
 lathe(mb,[[.0123,.0282],[.0114,.0260],[.0090,.0228],[.0080,.0200],[.0001,.0188]],navy,(o,x,y,z)=>{
  o.copy(navy).lerp(sea,ss(.018,.028,y)*.5)
 },{segments:22})

 // gilt rings
 for(const [y,r,t] of [[-.0298,.0090,.00052],[-.0242,.0122,.00060],[-.0189,.0148,.00055],[-.0052,.0187,.00065],[.0126,.0116,.00055],[.0198,.0084,.00055],[.0281,.0141,.00088]]){
  torus(mb,r,t,gold,xf(0,y,0,PI/2,0,0),6,30,TAU,(o,x,yy,z)=>{
   o.copy(gold).lerp(brightGold,.35+.25*sin(atan2(x,z)*5+y*60))
  })
 }

 // raised tide ribbons spiralling around the body
 for(const [phase,turns,y0,y1,tube,col] of [[.2,1.45,-.0225,.0075,.00072,foam],[2.3,1.55,-.0195,.0095,.00065,cyan],[1.2,1.25,-.0095,.0020,.00050,gold]]){
  const pts=[]
  for(let k=0;k<=22;k++){
   const t=k/22,a=phase+t*TAU*turns,y=y0+(y1-y0)*t,r=profileRadius(prof,y)+.00065
   pts.push([sin(a)*r,y,cos(a)*r])
  }
  sweep(mb,pts,[tube*.35,tube,tube,tube*.35],col,{
   radial:5,segments:28,cap:false,
   colorFn:(o,x,y,z)=>{
    if(col===gold)o.copy(gold).lerp(brightGold,.35+.35*sin(y*300))
    else o.copy(col).lerp(celadon,clamp((y+.022)/.032,0,1)*.35)
   }
  })
 }
 // a few suspended foam pearls
 for(let j=0;j<9;j++){
  const a=j*2.1+.5,y=-.018+j*.0026,r=profileRadius(prof,y)+.0010
  addSphere(mb,sin(a)*r,y,cos(a)*r,.00075,.00075,.00075,foam,6)
 }

 // necklace lug handles, joined to the shoulder by short bronze stems
 for(const side of [-1,1]){
  addSphere(mb,side*.0104,.0198,0,.0024,.0026,.0019,gold,8,(o,x,y,z)=>o.copy(darkGold).lerp(gold,.55))
  addCyl(mb,[side*.0118,.0180,0],[side*.0212,.0178,0],.00125,.00105,gold,6)
  torus(mb,.0048,.00125,gold,xf(side*.0212,.0178,0,0,PI/2,0),6,20,TAU,(o,x,y,z)=>o.copy(gold).lerp(brightGold,ss(.011,.023,y)*.55))
  addSphere(mb,side*.0107,.0218,0,.00135,.00135,.00135,brightGold,6)
 }

 // domed stopper and water-cyan finial
 lathe(mb,[[.0107,.0286],[.0109,.0295],[.0090,.0300],[.0055,.0304],[.0028,.0307],[.0001,.0308]],darkGold,(o,x,y,z)=>{
  o.copy(darkGold).lerp(gold,ss(.0286,.0306,y)*.85)
 },{segments:22})
 torus(mb,.0060,.00072,brightGold,xf(0,.0297,0,PI/2,0,0),6,22)
 addSphere(mb,0,.0308,0,.0023,.0023,.0023,gold,10,(o,x,y,z)=>o.copy(darkGold).lerp(brightGold,ss(.0290,.0328,y)))
 addSphere(mb,0,.0325,0,.00150,.00150,.00150,gem,10,(o,x,y,z)=>o.copy(cyan).lerp(gem,ss(.0318,.0342,y)*.7))
}

function buildFireHammer(mb){
 const iron=C('#33221e'),ironHi=C('#5a3a2b'),redDeep=C('#7e2a20'),redHot=C('#b54a2b'),scarlet=C('#d36535')
 const gold=C('#c69a4a'),brightGold=C('#e8c374'),darkGold=C('#735126'),orange=C('#e58a3c')
 const leather=C('#4c261d'),leatherHi=C('#6d3a2a'),wood=C('#623522')

 // handle (lathe)
 const hprof=[[.0001,-.0302],[.0035,-.0304],[.0042,-.0290],[.0033,-.0268],[.0032,-.0235],[.0038,-.0160],[.0047,-.0065],[.0044,.0025],[.0038,.0095],[.0040,.0155],[.0046,.0200],[.0042,.0245],[.0001,.0255]]
 lathe(mb,hprof,wood,(o,x,y,z)=>{
  if(y<-.0095)o.copy(leather).lerp(leatherHi,.25+.25*sin(y*260))
  else o.copy(wood).lerp(leatherHi,.2+.25*sin(y*190+x*160))
  if(y>.0075&&y<.0160)o.lerp(darkGold,.55)
 },{segments:14})

 // wrapped grip rings
 for(let j=0;j<8;j++){
  const y=-.0275+j*.00235,r=y<-.012?.00375:.00410
  torus(mb,r+.00025,.00056,j%2?gold:leather,xf(0,y,0,PI/2,0,j%2?.08:-.06),5,14)
 }
 torus(mb,.0045,.00072,gold,xf(0,.0100,0,PI/2,0,0),6,18)
 torus(mb,.0048,.00065,brightGold,xf(0,.0162,0,PI/2,0,0),6,18)
 addSphere(mb,0,-.0310,0,.0038,.0016,.0038,gold,8,(o,x,y,z)=>o.copy(darkGold).lerp(brightGold,ss(-.0326,-.030,y)))

 // head silhouette: flat face on -X, tapered peen on +X
 const shape=new T.Shape()
 const pts=[[-.0190,-.0098],[-.0102,-.0098],[-.0085,-.0085],[.0100,-.0085],[.0115,-.0070],[.0230,-.0033],[.0242,0],[.0230,.0033],[.0115,.0070],[.0100,.0085],[-.0085,.0085],[-.0102,.0098],[-.0190,.0098]]
 shape.moveTo(pts[0][0],pts[0][1])
 for(let i=1;i<pts.length;i++)shape.lineTo(pts[i][0],pts[i][1])
 shape.closePath()
 const hg=new T.ExtrudeGeometry(shape,{depth:.0118,bevelEnabled:true,bevelThickness:.00125,bevelSize:.00105,bevelSegments:1,steps:1,curveSegments:1})
 hg.translate(0,0,-.0059)
 mb.add(hg,xf(0,.0217,0),redDeep,(o,x,y,z)=>{
  const face=ss(.0038,.0062,abs(z))
  if(x<-.0128){
   o.copy(gold).lerp(brightGold,.25+.55*face)
  }else if(x<-.0088){
   o.copy(iron).lerp(darkGold,.35)
  }else if(x<.0128){
   const heat=.45+.55*ss(.010,.027,y)
   o.copy(redDeep).lerp(redHot,heat*.65).lerp(scarlet,face*.35)
   if(abs(z)<.0032)o.lerp(darkGold,.20+.20*sin(y*430))
  }else{
   o.copy(iron).lerp(ironHi,.35+.25*sin(y*500)).lerp(gold,ss(.0155,.0240,x)*.72)
  }
 })
 hg.dispose()

 // bright striking plate
 mb.add(new T.BoxGeometry(.0034,.0166,.0124),xf(-.0205,.0217,0,0,0,0),brightGold,(o,x,y,z)=>{
  const edge=abs(y-.0217)>.0063||abs(z)>.0052
  o.copy(gold).lerp(brightGold,edge?.75:.3+.25*sin(y*380+z*260))
 })
 // central eye collar around the handle
 mb.add(new T.CylinderGeometry(.0067,.0075,.0068,16,1,false),xf(0,.0217,0),gold,(o,x,y,z)=>{
  o.copy(darkGold).lerp(gold,.35+.45*ss(-.003,.003,z))
 })
 torus(mb,.0073,.00075,brightGold,xf(0,.0186,0,PI/2,0,0),6,20)
 torus(mb,.0070,.00072,gold,xf(0,.0252,0,PI/2,0,0),6,20)
 addSphere(mb,0,.0292,0,.0036,.0024,.0036,brightGold,8)

 // medallions on both cheeks and bright rivets
 for(const side of [-1,1]){
  mb.add(new T.CylinderGeometry(.0031,.0031,.0014,14),xf(0,.0217,side*.0065,PI/2,0,0),gold,(o,x,y,z)=>{
   const d=Math.hypot(x,y-.0217)/.0031
   o.copy(darkGold).lerp(brightGold,d>.7?.75:.22)
  })
  addSphere(mb,0,.0217,side*.0073,.00135,.00135,.0010,brightGold,6)
 }
 for(const [x,y] of [[-.0148,.0217],[.0108,.0217],[.0164,.0217]]){
  addSphere(mb,x,y,.0070,.00086,.00086,.00070,brightGold,6)
 }

 // stylised flame scrolls on the front cheek
 for(const side of [-1,1]){
  sweep(mb,[[side*.0046,.0168,.00725],[side*.0072,.0192,.00735],[side*.0052,.0218,.00735],[side*.0080,.0252,.00725]],
   [.00050,.00072,.00066,.00022],orange,{
    radial:5,segments:12,aspect:.72,
    colorFn:(o,x,y,z)=>o.copy(scarlet).lerp(orange,ss(.017,.025,y)*.85)
   })
 }
}

function buildMountainSeal(mb){
 const darkEarth=C('#3b2c1e'),earth=C('#786039'),earthMid=C('#967544'),gold=C('#c39a4c'),brightGold=C('#e6c273')
 const umber=C('#4a3827'),cinnabar=C('#9c3c29'),cream=C('#ead6a7'),peakDark=C('#443121'),peakMid=C('#b28943'),peakHi=C('#dfb965')

 // main square seal block
 addRoundBox(mb,.0400,.0330,.0205,.0030,.0013,earthMid,(o,x,y,z)=>{
  const k=ss(-.031,-.0105,y)
  o.copy(umber).lerp(earth,k*.85).lerp(earthMid,.10*sin(x*280+z*310))
  if(z>.0150){o.lerp(earthMid,.35);o.lerp(gold,.18*ss(.006,.020,x))}
  if(y<-.0280)o.lerp(darkEarth,ss(-.0280,-.031,y)*.65)
 },-.02075)
 // gilded waist band
 addRoundBox(mb,.0420,.0350,.0032,.0034,.00055,gold,(o,x,y,z)=>{
  const k=.5+.5*sin(x*260+z*240)
  o.copy(gold).lerp(brightGold,.25+.4*k)
  if(y<-.0188)o.lerp(darkEarth,.45)
 },-.0172)
 // dark foot fillet
 addRoundBox(mb,.0408,.0338,.0020,.0032,.00045,darkEarth,(o,x,y,z)=>{
  o.copy(darkEarth).lerp(gold,.25*ss(.006,.020,abs(x)))
 },-.0297)

 // stepped top plateau
 addRoundBox(mb,.0285,.0240,.0042,.0022,.00060,gold,(o,x,y,z)=>{
  const k=ss(-.0115,-.0070,y)
  o.copy(darkEarth).lerp(earthMid,k).lerp(gold,k*.55)
 },-.0084)

 // mountain cluster knob
 function peak(x,z,baseY,w,d,h,rot,seed){
  const g=new T.ConeGeometry(1,1,5,1)
  g.rotateY(rot);g.translate(0,.5,0)
  const fg=faceted(g)
  mb.add(fg,xf(x,baseY,z,0,0,0,w*.5,h,d*.5),peakMid,(o,px,py,pz)=>{
   const k=clamp((py-baseY)/h,0,1)
   const n=.5+.5*sin(px*430+pz*360+seed)
   o.copy(peakDark).lerp(peakMid,ss(0,.52,k))
   o.lerp(peakHi,ss(.52,1,k)*.85+(n>.78?.12:0))
  })
  g.dispose();fg.dispose()
 }
 const baseY=-.0063
 peak(0,.0015,baseY,.0195,.0180,.0368,.35,1.1)
 peak(-.0135,.0040,baseY,.0148,.0140,.0225,1.15,2.4)
 peak(.0135,-.0020,baseY,.0142,.0135,.0262,.72,3.7)
 peak(.0010,.0100,baseY,.0098,.0088,.0148,.22,4.2)
 peak(-.0040,-.0080,baseY,.0102,.0092,.0158,1.85,5.6)

 // gilt ridge veins running down the principal peak
 sweep(mb,[[0,.0298,.0018],[-.0036,.0200,.0030],[-.0062,.0095,.0040]],[.00048,.00042,.00024],brightGold,{radial:4,segments:8})
 sweep(mb,[[.0002,.0298,.0018],[.0032,.0205,-.0005],[.0058,.0100,-.0018]],[.00045,.00038,.00022],gold,{radial:4,segments:8})
 sweep(mb,[[0,.0298,.0018],[.0008,.0180,.0070],[.0012,.0070,.0100]],[.00042,.00036,.00020],gold,{radial:4,segments:8})

 // curling cloud reliefs at the mountain foot
 for(const side of [-1,1]){
  sweep(mb,[[side*.0042,-.0060,.0112],[side*.0078,-.0068,.0114],[side*.0122,-.0054,.0104],[side*.0150,-.0034,.0088],[side*.0134,-.0018,.0096]],
   [.00042,.00062,.00058,.00046,.00022],brightGold,{radial:5,segments:12,aspect:.68})
 }

 // seal-script-style relief panel on the front face
 const fz=.01695
 for(const [x,y,w,h] of [[0,-.0150,.0138,.00070],[0,-.0262,.0138,.00070],[-.00675,-.0206,.00070,.0118],[.00675,-.0206,.00070,.0118]]){
  mb.add(new T.BoxGeometry(w,h,.00075),xf(x,y,fz),brightGold)
 }
 for(const [x,y,w,h] of [[-.0036,-.0191,.0010,.0076],[.0028,-.0189,.0010,.0078],[.0002,-.0186,.0056,.0010],[-.0022,-.0212,.0036,.0010],[.0032,-.0220,.0010,.0032],[.0040,-.0208,.0030,.0010]]){
  mb.add(new T.BoxGeometry(w,h,.00095),xf(x,y,fz+.00028,0,0,0),cream,(o,px,py,pz)=>o.copy(cream).lerp(gold,.35))
 }
 // traces of cinnabar seal paste in the lower corners
 for(const side of [-1,1]){
  mb.add(new T.BoxGeometry(.0042,.0012,.0006),xf(side*.0142,-.0282,fz-.0002,0,0,side*.25),cinnabar)
 }
 // corner studs on the waist band
 for(const sx of [-1,1])for(const sz of [-1,1]){
  addSphere(mb,sx*.0186,-.0172,sz*.0155,.0011,.0011,.0011,earthMid,6)
 }
}

function buildWindBanner(mb){
 const deep=C('#154b52'),lake=C('#2a7f75'),mint=C('#70bda6'),pale=C('#b9dccb')
 const gold=C('#cba95c'),brightGold=C('#edd28c'),darkGold=C('#7a5b2e'),tealDark=C('#0e3d44'),ivory=C('#f0e5c7')
 const cols=14,rows=18
 const topY=.0250,wTop=.0186,wBot=.0158
 const pos=[],colArr=[],idx=[]
 const c=new T.Color()
 for(let j=0;j<=rows;j++){
  const v=j/rows
  for(let i=0;i<=cols;i++){
   const u=i/cols*2-1
   const width=wTop+(wBot-wTop)*v
   const x=u*width
   const bottom=-.0304+.0080*(1-abs(u))
   const y=topY+(bottom-topY)*v
   const z=.0029*sin(u*PI*2.35+v*3.4)*(.24+.76*v)+.0017*sin(v*5.2+u*1.35)+.0013*u*u
   pos.push(x,y,z)
   c.copy(deep).lerp(lake,ss(0,.34,v))
   c.lerp(mint,ss(.34,.86,v)*.72)
   // woven wave/cloud shading
   const wv=sin(u*6.5+v*24)
   if(wv>.55)c.lerp(tealDark,.32*ss(.55,.95,wv))
   else if(wv<-.5)c.lerp(pale,.16*ss(-.5,-.9,wv))
   // border bands
   if(v<.065)c.copy(gold).lerp(brightGold,.25)
   else if(v>.105&&v<.135)c.copy(gold).lerp(brightGold,.20+.15*sin(u*14))
   if(abs(u)>.84)c.copy(gold).lerp(brightGold,.30+.25*sin(v*22))
   if(v>.95)c.copy(gold).lerp(brightGold,.30+.15*sin(u*18))
   // central gilt lozenge and small cloud roundels
   const d=abs(u)/.25+abs(v-.455)/.135
   if(d<1){
    if(d>.62)c.copy(ivory).lerp(gold,.35)
    else if(d<.24)c.copy(brightGold)
    else c.copy(lake).lerp(mint,.35)
   }
   const q=abs(abs(u)-.30)+abs(v-.715)*1.5
   if(q<.17)c.copy(gold).lerp(ivory,.25+.25*ss(.08,.17,q))
   const q2=abs(u)/.9+abs(v-.84)/.055
   if(q2<1&&q2>.55)c.copy(pale).lerp(mint,.35)
   colArr.push(c.r,c.g,c.b)
  }
 }
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const a=j*(cols+1)+i,b=a+cols+1,cI=a+1,d=b+1
  idx.push(a,b,cI,cI,b,d)
 }
 mb.addColored(pos,colArr,idx,null)

 // raised gilt borders along sides and swallow-tail hem
 function gridPoint(i,j){
  const u=i/cols*2-1,v=j/rows,width=wTop+(wBot-wTop)*v
  const bottom=-.0304+.0080*(1-abs(u)),y=topY+(bottom-topY)*v
  const z=.0029*sin(u*PI*2.35+v*3.4)*(.24+.76*v)+.0017*sin(v*5.2+u*1.35)+.0013*u*u
  return [u*width,y,z+.00035]
 }
 for(const i of [0,cols]){
  const pts=[]
  for(let j=0;j<=rows;j++)pts.push(gridPoint(i,j))
  sweep(mb,pts,[.00080,.00086,.00080],gold,{radial:5,segments:22,aspect:.75,cap:false,colorFn:(o,x,y,z)=>o.copy(gold).lerp(brightGold,.25+.25*sin(y*130))})
 }
 {
  const pts=[]
  for(let i=0;i<=cols;i++)pts.push(gridPoint(i,rows))
  sweep(mb,pts,[.00080,.00090,.00080],gold,{radial:5,segments:24,aspect:.75,cap:false,colorFn:(o,x,y,z)=>o.copy(gold).lerp(brightGold,.3)})
 }

 // top sleeve, suspension rod, finials and ring
 mb.add(new T.CylinderGeometry(.00215,.00215,.0390,10),xf(0,topY,0,0,0,PI/2),gold,(o,x,y,z)=>{
  o.copy(darkGold).lerp(gold,.35+.35*ss(-.003,.003,y-topY))
 })
 addCyl(mb,[-.0238,.0272,0],[.0238,.0272,0],.00165,.00165,gold,10,(o,x,y,z)=>o.copy(darkGold).lerp(brightGold,.45+.25*sin(x*95)))
 for(const side of [-1,1]){
  torus(mb,.00245,.00072,brightGold,xf(side*.0188,.0272,0,0,PI/2,0),5,16)
  addSphere(mb,side*.0238,.0272,0,.0020,.0020,.0020,gold,10,(o,x,y,z)=>o.copy(gold).lerp(brightGold,ss(.0225,.0260,abs(x))*.6))
  addSphere(mb,side*.0249,.0272,0,.00095,.00115,.00095,brightGold,8)
 }
 addCyl(mb,[0,.0286,0],[0,.0292,0],.00075,.00070,gold,6)
 torus(mb,.0026,.00058,gold,xf(0,.0305,0,0,0,0),6,18)

 // three slender bronze wind chimes hung just in front of the cloth
 const chimeSpec=[[-.0105,.0130],[.0005,.0172],[.0112,.0142]]
 for(const [x,len] of chimeSpec){
  const top=.0244,bot=top-len,z=.0064
  addCyl(mb,[x,.0270,z*.55],[x,top,z],.00036,.00036,darkGold,4)
  addSphere(mb,x,top-.0004,z,.00085,.00085,.00085,gold,6)
  mb.add(new T.CylinderGeometry(.00122,.00122,len,10,1,false),xf(x,top-len*.5,z,0,0,0),gold,(o,px,py,pz)=>{
   const k=ss(bot,top,py)
   o.copy(darkGold).lerp(gold,.25+.55*k).lerp(brightGold,ss(.78,1,k)*.45)
  })
  torus(mb,.00136,.00024,darkGold,xf(x,bot+.0007,z,PI/2,0,0),4,12)
 }
 // little jade-green wind catcher below the centre chime
 addCyl(mb,[.0005,.0072,.0064],[.0005,.0039,.0064],.00030,.00030,gold,4)
 mb.add(faceted(new T.OctahedronGeometry(1,0)),xf(.0005,.0003,.0064,0,0,.3,.00135,.0028,.00042),mint,(o,x,y,z)=>{
  o.copy(lake).lerp(mint,ss(-.002,.003,y))
 })

 // short tassels at both rod ends
 for(const side of [-1,1]){
  torus(mb,.00125,.00038,gold,xf(side*.0223,.0252,0,0,0,0),5,12)
  sweep(mb,[[side*.0223,.0248,0],[side*.0228,.0195,.0006],[side*.0225,.0128,.0010]],[.00075,.00066,.00048],lake,{
   radial:5,segments:10,colorFn:(o,x,y,z)=>o.copy(deep).lerp(mint,ss(.012,.025,y)*.65)
  })
  addSphere(mb,side*.0224,.0150,.0008,.00115,.00145,.00115,gold,6)
  addSphere(mb,side*.0224,.0122,.0010,.0010,.0014,.0010,brightGold,6)
 }
}

function buildRejuvenationBranch(mb){
 const barkA=C('#473420'),barkB=C('#8b6937'),patina=C('#6d6a3e'),gilt=C('#c59a4f'),giltHi=C('#e2bd70')
 const deepA=C('#255231'),deepB=C('#5c9b45'),greenA=C('#2f6b39'),greenB=C('#8cc969'),jadeA=C('#3c7c42'),jadeB=C('#afd981')
 const vein=C('#d6bd7b'),ivory=C('#efe2bd'),blush=C('#d2a56b'),budA=C('#6f9a4f'),budB=C('#c5c879')
 const barkColor=(o,x,y,z)=>{
  const k=clamp((y+.031)/.058,0,1)
  const n=.5+.5*sin(x*390+z*310+y*150)
  o.copy(barkA).lerp(barkB,ss(0,.65,k)*.8+.15*n)
  o.lerp(patina,.22*ss(.45,.9,n))
  o.lerp(giltHi,ss(.72,1,k)*.28)
 }

 // gnarled main stem
 sweep(mb,[[.0010,-.0302,0],[-.0045,-.0220,.0015],[-.0060,-.0130,.0022],[-.0025,-.0030,.0010],[.0030,.0060,0],[.0040,.0150,-.0010],[.0015,.0240,0]],
  [.0038,.0033,.0028,.0023,.0018,.0013,.00055],barkB,{radial:7,segments:34,colorFn:barkColor})
 // root flare
 sweep(mb,[[.0010,-.0292,0],[.0042,-.0262,.0010],[.0062,-.0224,.0012]],[.0022,.0014,.0003],barkA,{radial:5,segments:8,colorFn:barkColor})

 // side branches
 sweep(mb,[[-.0046,-.0160,.0016],[-.0110,-.0110,.0020],[-.0160,-.0050,.0015],[-.0170,.0030,0]],[.0023,.0019,.0014,.00045],barkB,{radial:6,segments:18,colorFn:barkColor})
 sweep(mb,[[.0000,-.0010,.0010],[.0080,.0030,.0005],[.0140,.0080,0],[.0170,.0140,0]],[.0021,.0017,.0012,.00040],barkB,{radial:6,segments:18,colorFn:barkColor})
 sweep(mb,[[.0030,.0090,0],[-.0020,.0140,-.0005],[-.0080,.0180,0],[-.0110,.0225,0]],[.0018,.0014,.0009,.00032],barkB,{radial:6,segments:16,colorFn:barkColor})
 sweep(mb,[[.0035,.0150,-.0010],[.0080,.0190,-.0010],[.0110,.0245,-.0005]],[.0015,.0010,.00030],barkB,{radial:5,segments:14,colorFn:barkColor})
 // two gnarled knots
 for(const [x,y,z,r] of [[-.006,-.0125,.0022,.0022],[.0032,.0062,0,.0020]]){
  addSphere(mb,x,y,z,r*1.15,r*.9,r*.95,barkA,7,(o,px,py,pz)=>o.copy(barkA).lerp(gilt,.25))
 }

 // gilded ties around the lower stem
 torus(mb,.00345,.00072,gilt,xf(-.0042,-.0260,.0012,PI/2,.12,.16),5,16)
 torus(mb,.00320,.00065,giltHi,xf(-.0046,-.0244,.0015,PI/2,-.16,-.12),5,16)
 sweep(mb,[[-.0018,-.0226,.0034],[.0006,-.0196,.0042],[.0024,-.0172,.0036]],[.00052,.00048,.00020],gilt,{radial:4,segments:8})

 // leaves
 function leaf(base,dir,length,width,cA,cB,bend){
  const D=new T.Vector3(dir[0],dir[1],dir[2]).normalize()
  const P=new T.Vector3(-D.y,D.x,0)
  if(P.lengthSq()<.05)P.set(1,0,0).cross(D).normalize()
  else P.normalize()
  const B=new T.Vector3(base[0],base[1],base[2])
  const pts=[]
  for(const [s,lat] of [[0,0],[.34,.20],[.68,.46],[1,.34]]){
   const p=B.clone().addScaledVector(D,length*s).addScaledVector(P,length*lat*bend)
   pts.push([p.x,p.y,p.z])
  }
  blade(mb,pts,[.00038,width*.48,width*.43,.00014],cA,cB,{
   aspect:.235,segments:10,radial:6,vein:.00027,veinColor:vein
  })
 }
 const leafDefs=[
  [[.0014,.0004,.0018],[-1,.55,.25],.0142,.0066,greenA,greenB,.25],
  [[.0026,.0052,.0012],[1,.55,.20],.0140,.0062,jadeA,jadeB,-.25],
  [[.0041,.0132,-.0004],[-.9,.60,.05],.0130,.0058,deepA,deepB,.30],
  [[.0012,.0218,0],[.45,.86,.20],.0110,.0052,greenA,jadeB,-.20],
  [[-.0170,.0030,0],[-.7,.60,.22],.0112,.0054,deepA,greenB,.25],
  [[-.0160,-.0020,0],[-1,.05,.15],.0100,.0048,jadeA,jadeB,-.20],
  [[.0170,.0140,0],[.6,.70,.20],.0120,.0055,greenA,jadeB,.22],
  [[.0150,.0092,0],[1,.10,.15],.0105,.0048,deepA,greenB,-.22],
  [[-.0110,.0225,0],[-.7,.65,.15],.0105,.0050,jadeA,jadeB,.22],
  [[-.0080,.0180,0],[-.9,.25,.20],.0100,.0046,deepA,greenB,-.20],
  [[.0110,.0245,0],[.65,.70,.10],.0100,.0048,greenA,jadeB,.22],
  [[.0080,.0192,-.0004],[.95,.25,.20],.0092,.0044,jadeA,jadeB,-.20],
  [[.0038,.0034,.0010],[.85,-.15,.25],.0110,.0050,deepA,greenB,.20],
  [[-.0042,.0080,.0012],[-.85,.15,.25],.0110,.0050,jadeA,jadeB,-.24],
  [[-.0028,-.0100,.0018],[-.65,-.32,.30],.0090,.0044,deepA,deepB,.20],
  [[.0018,-.0040,.0016],[.75,-.30,.25],.0086,.0042,greenA,greenB,-.18]
 ]
 for(const d of leafDefs)leaf(d[0],d[1],d[2],d[3],d[4],d[5],d[6])

 // one small ivory blossom on the front of the stem
 const bl={x:.0030,y:.0083,z:.0030}
 for(let j=0;j<5;j++){
  const a=j/5*TAU+.35
  const px=bl.x+cos(a)*.0024,py=bl.y+sin(a)*.0024
  addSphere(mb,px,py,bl.z,.00235,.00135,.00055,ivory,8,(o,x,y,z)=>{
   const d=Math.hypot(x-bl.x,y-bl.y)
   o.copy(blush).lerp(ivory,clamp(1-d/.0038,0,1))
  })
 }
 addSphere(mb,bl.x,bl.y,bl.z+.00065,.00125,.00125,.00095,giltHi,8)

 // buds at the shoot tips
 for(const [x,y,z,sz] of [[-.0128,.0232,.0005,.0019],[.0128,.0250,-.0002,.0018],[.0010,.0262,0,.0019]]){
  addSphere(mb,x,y,z,sz*.82,sz*1.15,sz*.82,budA,7,(o,px,py,pz)=>{
   o.copy(budA).lerp(budB,ss(y-sz,y+sz,py)*.75)
  })
 }
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------

export function createRelicArt(root){
 const group=new T.Group()
 group.name='RelicArt'
 group.applyMatrix4(anchorMatrix())
 if(root&&typeof root.add==='function')root.add(group)

 const bronzeMat=new T.MeshStandardMaterial({vertexColors:true,metalness:.72,roughness:.38,envMapIntensity:1.05})
 const ceramicMat=new T.MeshPhysicalMaterial({vertexColors:true,metalness:.06,roughness:.26,clearcoat:.82,clearcoatRoughness:.18,envMapIntensity:1.0,side:T.DoubleSide})
 const clothMat=new T.MeshStandardMaterial({vertexColors:true,metalness:.16,roughness:.58,envMapIntensity:.9,side:T.DoubleSide})

 const make=(build,mat)=>{
  const mb=new Builder()
  build(mb)
  const mesh=new T.Mesh(mb.build(),mat)
  mesh.visible=false
  mesh.frustumCulled=false
  group.add(mesh)
  return mesh
 }

 const pending=[
  make(buildWheat,bronzeMat),
  make(buildWoodBundle,bronzeMat),
  make(buildZun,ceramicMat)
 ]
 const elemental={
  water:make(buildTideBottle,ceramicMat),
  fire:make(buildFireHammer,bronzeMat),
  earth:make(buildMountainSeal,bronzeMat),
  wind:make(buildWindBanner,clothMat),
  wood:make(buildRejuvenationBranch,bronzeMat)
 }
 const all=[...pending,...Object.values(elemental)]

 const PENDING_YAW=[.24,.32,.30]
 const PENDING_PITCH=[.075,.07,.065]
 const PULSE_YAW={water:.26,fire:.28,earth:.34,wind:.20,wood:.22}
 const PULSE_PITCH={water:.055,fire:.065,earth:.10,wind:.045,wood:.06}
 const PULSE_PHASE={water:.4,fire:1.3,earth:2.1,wind:.9,wood:1.7}

 return (t,time)=>{
  const now=Number.isFinite(time)?time:(t&&Number.isFinite(t.time)?t.time:0)
  let active=null,mode=0,el=null

  // 1) latest sanctum pulse within the past 2.5 simulation seconds
  const pulse=t&&t.sanctum&&t.sanctum.pulse
  if(pulse&&pulse.kind!=='cast'&&Number.isFinite(pulse.at)&&elemental[pulse.element]){
   const age=now-pulse.at
   if(age>=0&&age<=2.5){
    active=pulse.kind==='offer'&&pending[pulse.gift]?pending[pulse.gift]:elemental[pulse.element]
    el=pulse.element
    mode=2
    const a=clamp(age/.36,0,1)
    const e=1-(1-a)*(1-a)
    const p=clamp(age/2.5,0,1)
    const hold=1-.18*p
    const g=(1+.09*e*hold)*(1-ss(2.12,2.5,age))
    active.scale.set(
     g*(1-.040*e),
     g*(1+.020*e),
     g*(1-.040*e)
    )
    const yaw=PULSE_YAW[el]+.12*e-.05*p
    const pitch=PULSE_PITCH[el]+.015*e
    active.rotation.set(pitch,yaw,.014*sin(age*1.15+PULSE_PHASE[el])*e)
    active.position.set(0,.0105*e*hold,.0025*e)
   }
  }

  // 2) otherwise the pending gift, hanging and barely swaying
  if(!active&&t&&t.pending){
   const k=t.pending.kind
   if(k===0||k===1||k===2){
    active=pending[k]
    mode=1
    const ph=k*1.9+.4
    active.scale.set(1,1,1)
    active.position.set(.0008*sin(now*.62+ph),.0016*sin(now*1.42+ph),.0006*cos(now*.55+ph))
    active.rotation.set(
     PENDING_PITCH[k]+.020*sin(now*.82+ph*1.7),
     PENDING_YAW[k]+.055*sin(now*.50+ph),
     .032*sin(now*1.08+ph)
    )
   }
  }

  for(let i=0;i<all.length;i++)if(all[i]!==active)all[i].visible=false
  if(active){
   active.visible=true
  }
  return mode
 }
}
