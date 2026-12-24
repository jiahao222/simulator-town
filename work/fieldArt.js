// fieldArt.js — 林野三处生态点（野莓坡、倒木滩、石泉）的独立场景美术
// 仅使用 Three.js 顶点色合并几何体；没有 t.field 时全部隐藏。
// 不依赖游戏逻辑文件，不创建 UI 或灯光，更新时只改可见性、绘制范围与少量矩阵。
import * as T from 'three'

const {sin,cos,sqrt,abs,PI,floor,min,max,atan2,pow}=Math, TAU=PI*2
const R=1.009
const Y=[0,1,0]
let _basis=null
const clamp=(v,a,b)=>v<a?a:v>b?b:v
const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const vlen=a=>sqrt(dot(a,a))
const norm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const lerp=(a,b,t)=>a+(b-a)*t
const mixv=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]

const _pal=new Map()
function C(hex,f=1){
 let a=_pal.get(hex)
 if(!a){const c=new T.Color(hex);a=[c.r,c.g,c.b];_pal.set(hex,a)}
 return f===1?a:[a[0]*f,a[1]*f,a[2]*f]
}
const shade=(c,f)=>[c[0]*f,c[1]*f,c[2]*f]
const mix3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
const h2=(x,y)=>{
 let n=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)
 n=Math.imul(n^(n>>>13),1274126177)
 return ((n^(n>>>16))>>>0)/4294967296
}
const vnoise=(x,y)=>{
 const ix=floor(x),iy=floor(y),fx=x-ix,fy=y-iy
 const ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy)
 return lerp(lerp(h2(ix,iy),h2(ix+1,iy),ux),lerp(h2(ix,iy+1),h2(ix+1,iy+1),ux),uy)
}
function rng(seed){
 let s=(seed>>>0)||1
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}

const ROCK_PAL=['#6f7168','#7c8076','#8a887c','#5d625d','#939184','#676a63','#757a72']
const WET_ROCK=['#566462','#657270','#4d5a59','#71807b','#5d6d6a','#465351']
const MOSS_PAL=['#485a32','#59693b','#69783f','#3a4b2b','#77824d','#52613b']
const GRASS_GREEN=['#42572f','#556a39','#697d43','#37482a','#7a874e','#4b5e34']
const GRASS_DRY=['#857a49','#9d8c55','#6f643a','#b09a60','#5e5635']
const LEAF_GREEN=['#3d542c','#4d6535','#5f7740','#6d8248','#344828']
const LEAF_BRIGHT=['#55723a','#668446','#789154','#4c6835']
const BARK_PAL=['#4b382a','#594333','#3f3024','#624a38','#53402f']
const CUTWOOD=['#c9ab7d','#b08e60','#98784f','#d6bb8d']
const BERRY_PAL=['#a32d3c','#8a2433','#bd4650','#6f1d2b','#b93a45']
const HERB_PAL=['#f2d36b','#efe7cf','#b99bd8','#d9c2e8','#f0cf63','#f5ecd4']

// ---------------------------------------------------------------------------
// 顶点色合并器：局部坐标按球面曲率下沉，支持按站点或局部站点放置
// ---------------------------------------------------------------------------
class Geo{
 constructor(){this.p=[];this.c=[];this.m=new T.Matrix4();this.e=this.m.elements;this.ox=0;this.oz=0}
 site(lon,lat){this.m.copy(_basis(lon,lat,R));this.e=this.m.elements;this.ox=0;this.oz=0;return this}
 local(ox=0,oz=0){this.m.identity();this.e=this.m.elements;this.ox=ox;this.oz=oz;return this}
 v(x,y,z,col){
  const dx=x+this.ox,dz=z+this.oz
  const yy=y-(dx*dx+dz*dz)/(2*R)
  const e=this.e
  this.p.push(e[0]*x+e[4]*yy+e[8]*z+e[12],e[1]*x+e[5]*yy+e[9]*z+e[13],e[2]*x+e[6]*yy+e[10]*z+e[14])
  this.c.push(col[0],col[1],col[2])
 }
 tri(a,b,c,ca,cb=ca,cc=ca,hint=Y){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2]
  const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2]
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
  if(nx*hint[0]+ny*hint[1]+nz*hint[2]<0){const t=b;b=c;c=t;const tc=cb;cb=cc;cc=tc}
  this.v(a[0],a[1],a[2],ca);this.v(b[0],b[1],b[2],cb);this.v(c[0],c[1],c[2],cc)
 }
 quad(a,b,c,d,ca,cb=ca,cc=ca,cd=ca,hint=Y){
  this.tri(a,b,c,ca,cb,cc,hint);this.tri(a,c,d,ca,cc,cd,hint)
 }
 count(){return this.p.length/3}
}

function bufferGeo(g){
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3))
 geo.computeVertexNormals()
 geo.computeBoundingSphere()
 return geo
}

function makeMesh(g,material,parent,name,cast=true,receive=true){
 const mesh=new T.Mesh(bufferGeo(g),material)
 mesh.name=name
 mesh.castShadow=cast;mesh.receiveShadow=receive
 parent.add(mesh)
 return mesh
}

// ---------------------------------------------------------------------------
// 基础形体
// ---------------------------------------------------------------------------
function rod(g,a,b,r0,r1,sides,colA,colB,opt={}){
 const axis=sub(b,a),L=vlen(axis)
 if(L<1e-7)return
 const az=mul(axis,1/L)
 const ref=abs(az[1])>.92?[1,0,0]:Y
 const u=norm(cross(ref,az)),v=cross(az,u)
 const p0=[],p1=[],c0=[],c1=[],phase=opt.phase||0,seed=opt.seed||1,jit=opt.jitter||0
 for(let k=0;k<sides;k++){
  const ang=TAU*k/sides+phase
  const radial=add(mul(u,cos(ang)),mul(v,sin(ang)))
  const j0=jit?1+(h2(k*7+seed,1)-.5)*jit:1
  const j1=jit?1+(h2(k*11+seed,2)-.5)*jit:1
  p0.push(add(a,radial,r0*j0));p1.push(add(b,radial,r1*j1))
  const t0=shade(colA,.86+.26*h2(k*3+seed,5)),t1=shade(colB,.86+.26*h2(k*5+seed,9))
  c0.push(t0);c1.push(t1)
 }
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides,ang=TAU*(k+.5)/sides+phase
  const hint=add(mul(u,cos(ang)),mul(v,sin(ang)))
  g.quad(p0[k],p0[k2],p1[k2],p1[k],c0[k],c0[k2],c1[k2],c1[k],hint)
 }
 if(opt.caps){
  const ca=shade(colA,.72),cb=shade(colB,.72)
  for(let k=1;k<sides-1;k++){
   g.tri(a,p0[k],p0[k+1],ca,c0[k],c0[k+1],mul(az,-1))
   g.tri(b,p1[k+1],p1[k],cb,c1[k+1],c1[k],az)
  }
 }
}

function mossPatch(g,cx,cz,rx,rz,seed,y,col){
 const r=rng(seed*47+3),n=9,pts=[]
 for(let k=0;k<n;k++){
  const a=TAU*k/n,j=.78+.34*r()
  pts.push([cx+cos(a)*rx*j,y,cz+sin(a)*rz*j])
 }
 const inner=shade(col,.86),outer=shade(col,1.08)
 const c0=[cx,y+.0002,cz]
 for(let k=0;k<n;k++){
  const k2=(k+1)%n
  g.tri(c0,pts[k],pts[k2],shade(col,1.03),inner,outer,Y)
 }
}
function groundMoss(g,cx,cz,rx,rz,seed,hex='#4d6035'){
 const c=C(hex),pts=[],r=rng(seed*37+7),n=8
 for(let k=0;k<n;k++){
  const a=TAU*k/n+r()*.15,j=.72+.42*r()
  pts.push([cx+cos(a)*rx*j,.00055,cz+sin(a)*rz*j])
 }
 for(let k=0;k<n;k++){
  const k2=(k+1)%n
  g.tri([cx,.0008,cz],pts[k],pts[k2],shade(c,1.06),shade(c,.8),shade(c,.94),Y)
 }
}

function rock(g,x,z,sx,sy,sz,hex,seed,opt={}){
 const r=rng(seed*53+11),sides=opt.sides||6,yaw=opt.yaw||0,base=opt.y==null?.0006:opt.y
 const col=C(hex),tint=opt.tint,moss=opt.moss||0
 const cs=cos(yaw),sn=sin(yaw),rot=(lx,lz)=>[lx*cs-lz*sn,lx*sn+lz*cs]
 const levels=[[.03,.68],[.36,1.0],[.7,.78],[.94,.34]]
 const rings=[],cols=[]
 for(let li=0;li<levels.length;li++){
  const row=[],cr=[]
  for(let k=0;k<sides;k++){
   const a=TAU*k/sides+h2(seed+k*7,li*11+3)*.32
   const jr=.84+.30*h2(seed+k*13+li*5,li*17+9)
   const p=rot(cos(a)*sx*levels[li][1]*jr,sin(a)*sz*levels[li][1]*jr)
   const yy=base+sy*levels[li][0]
   row.push([x+p[0],yy,z+p[1]])
   let cc=shade(col,.78+.36*h2(seed+k*5,li*7+1))
   if(tint)cc=mix3(cc,tint,.38)
   if(moss&&li>=1&&h2(seed+k*3,li*13)>.38)cc=mix3(cc,C(MOSS_PAL[(k+li+seed)%MOSS_PAL.length]),moss)
   if(li===1&&h2(seed+k,li)>.72)cc=shade(cc,1.12)
   cr.push(cc)
  }
  rings.push(row);cols.push(cr)
 }
 const top=[x,base+sy*1.02,z],topCol=shade(col,1.1)
 const bot=[x,base-.001,z]
 for(let li=0;li<rings.length-1;li++)for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  const hint=[rings[li][k][0]-x,rings[li][k][1]-base-sy*.4,rings[li][k][2]-z]
  g.quad(rings[li][k],rings[li][k2],rings[li+1][k2],rings[li+1][k],cols[li][k],cols[li][k2],cols[li+1][k2],cols[li+1][k],hint)
 }
 const last=rings.length-1
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  g.tri(rings[last][k],rings[last][k2],top,cols[last][k],cols[last][k2],topCol,Y)
  g.tri(rings[0][k2],rings[0][k],bot,shade(cols[0][k2],.8),shade(cols[0][k],.8),shade(col,.6),[0,-1,0])
 }
}

function leaf(g,base,dir,len,width,col,seed=1){
 const d=norm(dir)
 let side=cross(Y,d)
 if(vlen(side)<.15)side=[1,0,0]
 side=norm(side)
 const fold=norm(cross(d,side))
 const tip=add(base,d,len)
 const mid=add(base,d,len*.48)
 const lf=add(mid,side,-width*.5),rt=add(mid,side,width*.5)
 const ridge=add(mid,fold,width*.16+.001)
 const c0=shade(col,.78+.22*h2(seed,1)),c1=shade(col,1.06+.14*h2(seed,2)),c2=shade(col,.9+.18*h2(seed,3))
 g.tri(base,lf,ridge,c0,c1,c0,fold)
 g.tri(base,ridge,rt,c0,c0,c1,fold)
 g.tri(lf,tip,ridge,c1,c2,c0,fold)
 g.tri(ridge,tip,rt,c0,c2,c1,fold)
}

function grassTuft(g,x,z,blades,hMin,hMax,spread,palette,seed,lush=1){
 const r=rng(seed*73+19)
 for(let i=0;i<blades;i++){
  const ang=r()*TAU,rad=spread*sqrt(r())
  const bx=x+cos(ang)*rad,bz=z+sin(ang)*rad
  const la=r()*TAU,ln=.005+r()*.010
  const h=lerp(hMin,hMax,pow(r(),.8))
  const w=(.0012+.0015*r())*lush
  const sx=-sin(la),sz=cos(la)
  const p0=[bx-sx*w*.5,.0006,bz-sz*w*.5],p0b=[bx+sx*w*.5,.0006,bz+sz*w*.5]
  const p1=[bx+sin(la)*ln*.45-sx*w*.32,h*.58,bz+cos(la)*ln*.45-sz*w*.32]
  const p1b=[bx+sin(la)*ln*.45+sx*w*.32,h*.58,bz+cos(la)*ln*.45+sz*w*.32]
  const tip=[bx+sin(la)*ln*1.25,h,bz+cos(la)*ln*1.25]
  const c0=C(palette[0]),c1=C(palette[1]),c2=C(palette[2])
  const j=.78+.28*r()
  const a=shade(c0,j),b=shade(c1,j),c=shade(c2,j)
  g.tri(p0,p0b,p1b,a,a,b,Y)
  g.tri(p0,p1b,p1,a,b,b,Y)
  g.tri(p1,p1b,tip,b,b,c,Y)
  if(i%5===0&&h>hMin*.9){
   const sw=w*.7,sh=h*.16
   const s0=[tip[0]-sw*.5,h*.94,tip[2]],s1=[tip[0]+sw*.5,h*.94,tip[2]]
   const s2=[tip[0],h*.94+sh*1.4,tip[2]],s3=[tip[0],h*.94-sh*.2,tip[2]]
   const sc=C('#c6b17d',.82+.18*r())
   g.tri(s0,s1,s2,sc,sc,shade(sc,1.07),Y)
   g.tri(s0,s2,s3,sc,shade(sc,1.07),sc,Y)
  }
 }
}

function fern(g,x,z,scale,seed){
 const r=rng(seed*41+7),fronds=5+floor(r()*3)
 for(let f=0;f<fronds;f++){
  const ang=(f/fronds)*TAU+r()*.5
  const len=(.032+r()*.018)*scale,arch=(.015+r()*.010)*scale
  const dir=[cos(ang),0,sin(ang)],perp=[-sin(ang),0,cos(ang)]
  const segs=4
  let prev=null
  for(let s=0;s<=segs;s++){
   const t=s/segs
   const cur=[x+dir[0]*len*t,.0015+arch*sin(PI*min(1,t*.82)),z+dir[2]*len*t]
   if(prev){
    const c0=C('#34482a'),c1=C('#596f3b')
    const r0=.0018*scale*(1-s/segs*.55),r1=.0018*scale*(1-(s+1)/segs*.55)
    rod(g,prev,cur,r0,r1,3,mix3(c0,c1,s/segs),mix3(c0,c1,(s+1)/segs),{})
    if(t>.15&&t<.92){
     const halfL=(.014*(1-t*.8)+.0025)*scale
     for(const side of [-1,1]){
      const fwd=[dir[0]*.007*scale,0,dir[2]*.007*scale]
      const tipP=[cur[0]+perp[0]*halfL*side+fwd[0],cur[1]+.0018*scale*sin(t*PI),cur[2]+perp[2]*halfL*side+fwd[2]]
      const backP=[cur[0]-fwd[0],cur[1]-.0008,cur[2]-fwd[2]]
      const lc0=C('#42572f'),lc1=C('#6c8245')
      g.tri(backP,tipP,cur,lc0,lc1,lc0,Y)
     }
    }
   }
   prev=cur
  }
 }
}

function twig(g,x,z,len,yaw,seed,baseY=.001,thick=1,barkHex='#8d7a5f'){
 const r=rng(seed*29+11)
 let cur=[x,baseY,z],a=yaw
 const colA=C(barkHex),colB=shade(colA,1.14),colD=shade(colA,.78)
 for(let i=0;i<3;i++){
  a+=(r()-.5)*.6
  const l=len/3
  const nxt=[cur[0]+cos(a)*l,baseY+abs(r()-.5)*.0018,cur[2]+sin(a)*l]
  const r0=(.0023*(1-i/3*.35)+.0006)*thick,r1=(.0023*(1-(i+1)/3*.35)+.0006)*thick
  rod(g,cur,nxt,r0,r1,4,mix3(colD,colA,i/3),mix3(colA,colB,(i+1)/3),{seed:seed+i})
  if(i===1){
   const fa=a+(r()<.5?-1:1)*(.65+r()*.35),fl=l*(.55+.3*r())
   rod(g,[nxt[0]-cos(a)*l*.25,nxt[1]+.0004,nxt[2]-sin(a)*l*.25],[nxt[0]+cos(fa)*fl,nxt[1]+.0012,nxt[2]+sin(fa)*fl],.0012*thick,.0005*thick,3,colA,colB,{seed:seed+9})
  }
  cur=nxt
 }
}

// ---------------------------------------------------------------------------
// 野莓坡
// ---------------------------------------------------------------------------
function berry(g,c,r,col,hi){
 const x=c[0],y=c[1],z=c[2]
 const top=[x,y+r,z],bot=[x,y-r*.92,z]
 const px=[x+r*.86,y,z],nx=[x-r*.86,y,z],pz=[x,y,z+r*.86],nz=[x,y,z-r*.86]
 const ct=mix3(col,hi,.58),cb=shade(col,.52),cs=col,cd=shade(col,.8)
 g.tri(top,px,pz,ct,cs,cd,[1,1,1])
 g.tri(top,pz,nx,ct,cd,cs,[-1,1,1])
 g.tri(top,nx,nz,ct,cs,cd,[-1,1,-1])
 g.tri(top,nz,px,ct,cd,cs,[1,1,-1])
 g.tri(bot,pz,px,cb,shade(col,.7),shade(col,.7),[1,-1,1])
 g.tri(bot,nx,pz,cb,shade(col,.7),shade(col,.7),[-1,-1,1])
 g.tri(bot,nz,nx,cb,shade(col,.7),shade(col,.7),[-1,-1,-1])
 g.tri(bot,px,nz,cb,shade(col,.7),shade(col,.7),[1,-1,-1])
}

function berryBush(stemG,folG,berryG,counts,bx,bz,sc,seed,clusters){
 const r=rng(seed*131+7)
 const stemN=6+floor(r()*3)
 const barkA=C('#4b392b'),barkB=C('#65503b')
 const anchors=[]
 for(let s=0;s<stemN;s++){
  let ang=(s/stemN)*TAU+r()*.65
  const bd=Math.hypot(bx,bz)
  if(bd>.001&&(cos(ang)*bx+sin(ang)*bz)<-.12*bd)ang=atan2(bz,bx)+(s%2?1:-1)*(.5+r()*.75)
  const rad=(.010+r()*.008)*sc
  const h=(.025+r()*.017)*sc
  const p0=[bx+cos(ang)*.002,.0005,bz+sin(ang)*.002]
  const p1=[bx+cos(ang)*rad*.46,h*.56,bz+sin(ang)*rad*.46]
  const p2=[bx+cos(ang)*rad,h,bz+sin(ang)*rad]
  rod(stemG,p0,p1,.0022*sc,.0015*sc,4,barkA,barkB,{seed:seed+s*3})
  rod(stemG,p1,p2,.0015*sc,.0008*sc,4,barkB,barkA,{seed:seed+s*3+7})
  if(Math.hypot(p2[0],p2[2])>.015)anchors.push(p2,[(p1[0]+p2[0])*.5,(p1[1]+p2[1])*.5,(p1[2]+p2[2])*.5])
  const branchN=1+floor(r()*2)
  for(let b=0;b<branchN;b++){
   const t=.38+.42*r()
   const q=[lerp(p1[0],p2[0],t),lerp(p1[1],p2[1],t),lerp(p1[2],p2[2],t)]
   const ba=ang+(r()<.5?-1:1)*(.6+r()*.7)
   const bl=(.007+r()*.006)*sc
   const tip=[q[0]+cos(ba)*bl,q[1]+(.004+r()*.005)*sc,q[2]+sin(ba)*bl]
   rod(stemG,q,tip,.0011*sc,.0005*sc,3,barkB,barkA,{seed:seed+s*5+b})
   for(let l=0;l<3;l++){
    const lt=.45+.55*r()
    const base=[lerp(q[0],tip[0],lt),lerp(q[1],tip[1],lt),lerp(q[2],tip[2],lt)]
    const la=r()*TAU
    const dir=[cos(la)*.85,.28+r()*.45,sin(la)*.85]
    const pal=r()<.45?LEAF_GREEN:LEAF_BRIGHT
    leaf(folG,base,dir,(.005+r()*.0045)*sc,(.003+.0022*r())*sc,C(pal[floor(r()*pal.length)]),seed+s*17+b*3+l)
   }
  }
  for(let l=0;l<5;l++){
   const t=.16+.84*r()
   const base=[lerp(p1[0],p2[0],t)+(r()-.5)*.005*sc,lerp(p1[1],p2[1],t)+(r()-.5)*.004*sc,lerp(p1[2],p2[2],t)+(r()-.5)*.005*sc]
   const la=r()*TAU
   const dir=[cos(la)*.9,.25+r()*.55,sin(la)*.9]
   const pal=r()<.5?LEAF_GREEN:LEAF_BRIGHT
   leaf(folG,base,dir,(.0045+r()*.0045)*sc,(.0028+.0022*r())*sc,C(pal[floor(r()*pal.length)]),seed+s*23+l)
  }
  for(let l=0;l<3;l++){
   const t=.2+.5*r()
   const base=[lerp(p0[0],p1[0],t)+(r()-.5)*.004*sc,lerp(p0[1],p1[1],t),lerp(p0[2],p1[2],t)+(r()-.5)*.004*sc]
   const la=r()*TAU
   leaf(folG,base,[cos(la),.32+r()*.25,sin(la)],(.005+r()*.0055)*sc,(.003+.0025*r())*sc,C(LEAF_GREEN[floor(r()*LEAF_GREEN.length)]),seed+s*31+l)
  }
 }
 for(let ci=0;ci<clusters;ci++){
  const ai=floor((ci+.5)*anchors.length/clusters)%anchors.length
  const a=anchors[ai]
  const n=4+floor(r()*2)
  const baseCol=BERRY_PAL[floor(r()*BERRY_PAL.length)]
  for(let j=0;j<n;j++){
   const ca=r()*TAU,rad=(.0028+.0042*r())*sc
   const p=[a[0]+cos(ca)*rad+(r()-.5)*.002*sc,a[1]+(r()-.65)*.007*sc,a[2]+sin(ca)*rad+(r()-.5)*.002*sc]
   berry(berryG,p,(.0032+.0018*r())*sc,C(baseCol,.88+.22*r()),C('#ef8a82'))
  }
  counts.push(berryG.count())
 }
}

function buildBerries(stemG,folG,berryG,counts,lon,lat){
 stemG.site(lon,lat);berryG.site(lon,lat);folG.local()
 const r=rng(9103)
 for(const [x,z,rx,rz,sd,hex] of [[-.021,.005,.017,.011,11,'#4a5a34'],[-.004,.020,.014,.010,13,'#575a38'],[.021,.001,.015,.012,17,'#48582f'],[.003,-.022,.016,.010,19,'#5a5636']])groundMoss(stemG,x,z,rx,rz,sd,hex)
 for(const [x,z,sx,sy,sz,sd] of [[-.035,.010,.007,.005,.006,31],[.028,.028,.006,.004,.005,33],[-.006,-.038,.007,.0045,.006,35],[.036,-.012,.005,.0035,.005,37],[.012,.038,.0055,.004,.005,39]]){
  rock(stemG,x,z,sx,sy,sz,ROCK_PAL[sd%ROCK_PAL.length],sd,{sides:5,yaw:r()*TAU,moss:.35})
 }
 const bushes=[
  [-.023,-.009,.86,8,2],[-.010,.021,.78,14,2],[.019,.015,.88,20,2],
  [.018,-.018,.76,26,1],[-.006,-.026,.80,32,1]
 ]
 for(const [x,z,sc,sd,cl] of bushes)berryBush(stemG,folG,berryG,counts,x,z,sc,sd,cl)
 let placed=0
 for(let t=0;t<300&&placed<26;t++){
  const a=r()*TAU,rad=.016+r()*.022
  const x=cos(a)*rad,z=sin(a)*rad
  const dry=vnoise(x*11+2.4,z*11-1.2)>.56
  const pal=dry?GRASS_DRY:GRASS_GREEN
  const pick=floor(r()*3)*2
  const sub=[pal[pick%pal.length],pal[(pick+1)%pal.length],pal[(pick+2)%pal.length]]
  const h=.006+r()*.009
  grassTuft(folG,x,z,3+floor(r()*3),h*.45,h,.005+r()*.005,sub,410+t*7,.7+r()*.18)
  placed++
 }
 for(let i=0;i<12;i++){
  const a=i/12*TAU+.3+r()*.25,rad=.018+r()*.018
  const x=cos(a)*rad,z=sin(a)*rad
  twig(stemG,x,z,.008+r()*.006,a+(i%2?1:-1)*(.45+r()*.9),700+i,.0007,.55,'#8f7a58')
 }
 for(const [x,z,sc,sd] of [[.027,.011,.40,61],[-.020,-.021,.38,63]]){
  fern(folG,x,z,sc,sd)
 }
 for(let i=0;i<8;i++){
  const a=i*2.1+.6,rad=.026+.014*r(),x=cos(a)*rad,z=sin(a)*rad
  const h=.011+r()*.009
  rod(stemG,[x,.0005,z],[x+.001,h,z+.001],.0008,.0005,3,C('#55693a'),C('#6a7d45'),{})
  for(let p=0;p<4;p++){
   const pa=p/4*TAU
   const pc=C('#ede7d1')
   folG.tri([x,.0005+h,z],[x+cos(pa)*.003,h+.0004,z+sin(pa)*.003],[x+cos(pa+1.4)*.002,h,z+sin(pa+1.4)*.002],shade(pc,.98),pc,shade(pc,.86),Y)
  }
 }
}

// ---------------------------------------------------------------------------
// 倒木滩
// ---------------------------------------------------------------------------
function fallenLog(g,cx,cz,len,rad,yaw,seed,baseY){
 const r=rng(seed*173+3)
 const dir=[cos(yaw),0,sin(yaw)],side=[-sin(yaw),0,cos(yaw)]
 const segs=12,sides=10
 const centers=[],radii=[],rings=[],cols=[]
 const bark=[...BARK_PAL].map(h=>C(h)),moss=[...MOSS_PAL].map(h=>C(h)),wood=[...CUTWOOD].map(h=>C(h))
 for(let s=0;s<=segs;s++){
  const t=s/segs,u=(t-.5)*len
  const bend=sin(t*PI)*.0024+(r()-.5)*.0005
  const x=cx+dir[0]*u+side[0]*bend,z=cz+dir[2]*u+side[2]*bend
  const taper=1-.16*pow(abs(t-.42)*1.8,2)
  const rr=rad*taper*(.94+.10*r())
  const y=baseY+rr*.82+.0014*sin(t*PI)
  centers.push([x,y,z]);radii.push(rr)
 }
 for(let s=0;s<=segs;s++){
  const t=s/segs,c=centers[s],rr=radii[s]
  const rowP=[],rowC=[]
  for(let k=0;k<sides;k++){
   const a=TAU*k/sides+.18
   const radial=add(mul(side,cos(a)),mul(Y,sin(a)))
   const ridge=1+.11*sin(a*3+seed*.27)+.06*sin(a*7-seed*.4)+.06*(h2(s*7+seed,k*3)-.5)
   const p=add(c,radial,rr*ridge)
   rowP.push(p)
   let col=bark[(floor(h2(s*5+seed,k*7)*3.99)+k+s)%bark.length]
   col=shade(col,.72+.42*h2(s*11+seed,k*13))
   const worn=vnoise(t*5.3+seed*.13,a*1.4+seed*.07)
   if(worn>.57)col=mix3(col,wood[(k+s)%wood.length],clamp((worn-.57)*2.6,0,.78))
   if(sin(a)>.28){
    const mn=vnoise(t*4.6+seed*.11,k*.4+seed*.2)
    if(mn>.35)col=mix3(col,moss[(k+s+seed)%moss.length],clamp((mn-.35)*1.9,0,.78))
   }
   rowC.push(col)
  }
  rings.push(rowP);cols.push(rowC)
 }
 for(let s=0;s<segs;s++)for(let k=0;k<sides;k++){
  const k2=(k+1)%sides,a=TAU*(k+.5)/sides+.18
  const hint=add(mul(side,cos(a)),mul(Y,sin(a)))
  g.quad(rings[s][k],rings[s][k2],rings[s+1][k2],rings[s+1][k],cols[s][k],cols[s][k2],cols[s+1][k2],cols[s+1][k],hint)
 }
 const c0=centers[0],r0=radii[0]
 const innerC=add(c0,dir,.0075)
 const innerRing=[]
 for(let k=0;k<sides;k++){
  const a=TAU*k/sides+.18
  const radial=add(mul(side,cos(a)),mul(Y,sin(a)))
  innerRing.push(add(add(innerC,radial,r0*.52),Y,(h2(k+seed,3)-.5)*.0015))
 }
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  const wc=wood[(k+seed)%wood.length],wc2=shade(wc,.8)
  g.quad(rings[0][k],rings[0][k2],innerRing[k2],innerRing[k],shade(wc,.82),shade(wc2,.8),wc2,wc,[-dir[0],.15,-dir[2]])
 }
 const holeC=add(innerC,dir,.004)
 const holeCol=C('#201812'),holeCol2=C('#30241a')
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  g.tri(holeC,innerRing[k],innerRing[k2],holeCol,holeCol2,shade(holeCol2,.8),[-dir[0],0,-dir[2]])
 }
 for(let i=0;i<4;i++){
  const a=TAU*i/4+.5,radial=add(mul(side,cos(a)),mul(Y,sin(a)))
  const p=add(c0,radial,r0*.82)
  const outD=norm([radial[0],abs(radial[1])*.55+.16,radial[2]])
  const tl=.005+.004*h2(seed,i)*.6
  const tip=add(p,outD,tl)
  tip[0]-=dir[0]*(.004+.005*h2(seed,i+5));tip[2]-=dir[2]*(.004+.005*h2(seed,i+5))
  rod(g,p,tip,r0*.24,r0*.09,4,wood[1],wood[3],{seed:seed+i,caps:true})
 }
 const ce=centers[segs],re=radii[segs],endC=add(ce,dir,.001)
 const capCols=[wood[0],wood[2],wood[1],shade(wood[2],.75)]
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  g.tri(endC,rings[segs][k],rings[segs][k2],shade(wood[2],.8),capCols[k%4],shade(capCols[k2%4],.88),[dir[0],.2,dir[2]])
 }
 for(let i=0;i<3;i++){
  const a=1.1+i*.55,radial=add(mul(side,cos(a)),mul(Y,sin(a)))
  const p=add(ce,radial,re*.6)
  const tip=add(p,dir,.006+.004*h2(seed,i+9));tip[1]+=.004+.005*h2(seed,i+11)
  rod(g,p,tip,.0024,.0007,4,wood[3],wood[0],{seed:seed+i+20})
 }
 const stubs=[[.20,1.15,.014,.35],[.45,2.15,.017,-.45],[.71,.72,.012,.25],[.36,3.32,.010,-.35]]
 for(let i=0;i<stubs.length;i++){
  const [tt,a,l,skew]=stubs[i],s=Math.round(tt*segs)
  const c=centers[s],rr=radii[s]
  const radial=add(mul(side,cos(a)),mul(Y,sin(a)))
  const p=add(c,radial,rr*.86)
  const tip=add(add(p,radial,l*.42),dir,l*skew)
  tip[1]+=l*.34
  const w0=rad*.34,w1=rad*.17
  rod(g,p,tip,w0,w1,5,bark[1],bark[0],{seed:seed+i+30,jitter:.14})
  const d=norm(sub(tip,p))
  rod(g,tip,add(tip,d,l*.18),w1,w1*.72,4,wood[2],wood[0],{seed:seed+i+40,caps:true})
 }
 for(const [tt,ox,rr,sd] of [[.2,-.01,.008,441],[.48,.006,.009,443],[.72,-.004,.007,447]]){
  const s=Math.round(tt*segs),c=centers[s],rr0=radii[s]
  mossPatch(g,c[0]+side[0]*ox,c[2]+side[2]*ox,rr,rr*.65,sd,c[1]+rr0*.72,C(MOSS_PAL[sd%MOSS_PAL.length]))
 }
}

function billet(g,x,z,yaw,len,rad,seed){
 const dir=[cos(yaw),0,sin(yaw)],side=[-sin(yaw),0,cos(yaw)]
 const c=[x,rad*.78+.001,z]
 const a=[c[0]-dir[0]*len*.5,c[1],c[2]-dir[2]*len*.5],b=[c[0]+dir[0]*len*.5,c[1],c[2]+dir[2]*len*.5]
 const r=rng(seed*61+5)
 const barkA=C(BARK_PAL[seed%BARK_PAL.length]),barkB=shade(barkA,1.22)
 rod(g,a,b,rad,rad*.94,7,barkA,barkB,{seed,caps:false,jitter:.08})
 for(const [cc,sgn] of [[a,-1],[b,1]]){
  const ring=[],cols=[]
  for(let k=0;k<7;k++){
   const ang=TAU*k/7+.2,radial=add(mul(side,cos(ang)),mul(Y,sin(ang)))
   ring.push(add(cc,radial,rad*(.9+.08*r())))
   cols.push(shade(C(CUTWOOD[(k+seed)%CUTWOOD.length]),.88+.18*r()))
  }
  const nc=shade(C(CUTWOOD[2]),.8)
  for(let k=0;k<7;k++){
   const k2=(k+1)%7
   g.tri(cc,ring[k],ring[k2],nc,cols[k],cols[k2],[dir[0]*sgn,0,dir[2]*sgn])
  }
 }
}
function branchPiece(g,x,z,yaw,len,rad,seed){
 const r=rng(seed*59+17)
 const baseY=rad*.75+.0008
 let cur=[x,baseY,z],ang=yaw
 for(let i=0;i<2;i++){
  ang+=(r()-.5)*.28
  const l=len/2
  const nxt=[cur[0]+cos(ang)*l,baseY+abs(r()-.5)*.0018,cur[2]+sin(ang)*l]
  rod(g,cur,nxt,rad*(1-i*.2),rad*(.86-i*.2),5,C('#5e4a38'),C('#806a50'),{seed:seed+i,caps:true,jitter:.1})
  if(i===0){
   const fa=ang+(r()<.5?-1:1)*(.55+r()*.35),fl=l*(.55+.25*r())
   rod(g,[nxt[0],nxt[1]+.0002,nxt[2]],[nxt[0]+cos(fa)*fl,nxt[1]+.002,nxt[2]+sin(fa)*fl],rad*.45,.0012,4,C('#574536'),C('#8c7558'),{seed:seed+4,caps:true})
  }
  cur=nxt
 }
}

function mushroom(g,x,z,scale,seed,capHex){
 const r=rng(seed*43+9)
 const h=(.005+.003*r())*scale
 const stemA=C('#d8c8a8'),stemB=C('#f0e6cf')
 const p0=[x,.0006,z],p1=[x+(r()-.5)*.0018*scale,h,z+(r()-.5)*.0018*scale]
 rod(g,p0,p1,.0012*scale,.0016*scale,5,stemA,stemB,{seed})
 const cap=C(capHex),capDark=shade(cap,.72),capLight=shade(cap,1.16)
 const cr=(.0045+.0024*r())*scale,sides=7
 const c=[p1[0],p1[1]+.0004,p1[2]],top=[p1[0],p1[1]+h*.42,p1[2]]
 const ring=[],ringC=[]
 for(let k=0;k<sides;k++){
  const a=TAU*k/sides+.3
  const rad=cr*(.88+.18*h2(seed+k,5))
  ring.push([c[0]+cos(a)*rad,p1[1]-.0003*scale,c[2]+sin(a)*rad])
  ringC.push(shade(cap,.86+.22*h2(seed+k,7)))
 }
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  g.tri(top,ring[k],ring[k2],capLight,ringC[k],ringC[k2],Y)
  g.tri(c,ring[k2],ring[k],capDark,shade(capDark,.8),capDark,[0,-1,0])
 }
}
function buildWood(stemG,folG,woodG,counts,lon,lat){
 stemG.site(lon,lat);woodG.site(lon,lat);folG.local()
 const r=rng(9217)
 fallenLog(stemG,-.017,.026,.047,.0102,-.30,1701,.0024)
 for(const [x,z,sx,sy,sz,sd,moss] of [[-.038,.020,.0065,.0045,.0055,51,.45],[.004,.019,.006,.004,.0052,53,.35],[-.008,.036,.0065,.0036,.0052,55,.5],[.016,.032,.0055,.0038,.005,57,.25]]){
  rock(stemG,x,z,sx,sy,sz,ROCK_PAL[sd%ROCK_PAL.length],sd,{sides:5,yaw:r()*TAU,moss})
 }
 for(let i=0;i<7;i++){
  const a=i/7*TAU+.35+r()*.25,rad=.021+r()*.014
  const x=cos(a)*rad,z=sin(a)*rad
  const lx=(x+.017)/.036,lz=(z-.026)/.020
  if(lx*lx+lz*lz<1)continue
  twig(stemG,x,z,.008+r()*.006,a+(i%2?1:-1)*(.45+r()*.9),760+i,.0008,.8,'#756149')
 }
 for(const [x,z,rx,rz,sd,hex] of [[-.026,.001,.015,.010,71,'#4b5d35'],[.014,.001,.013,.010,73,'#4f6037'],[-.002,-.021,.015,.009,75,'#566138']])groundMoss(stemG,x,z,rx,rz,sd,hex)
 for(const [x,z,sc,sd] of [[-.036,-.004,.40,81],[.024,-.004,.42,83]])fern(folG,x,z,sc,sd)
 for(const [x,z,sc,sd,hex] of [[-.030,.034,.95,901,'#a65a3a'],[-.026,.037,.72,903,'#c98748'],[-.003,.035,.85,905,'#b8783f'],[.004,.013,.70,907,'#d4b077'],[-.037,.014,.78,909,'#8f5a3a']])mushroom(stemG,x,z,sc,sd,hex)
 let placed=0
 for(let t=0;t<220&&placed<13;t++){
  const a=r()*TAU,rad=.016+r()*.016
  const x=cos(a)*rad,z=sin(a)*rad
  const lx=(x+.017)/.030,lz=(z-.026)/.016
  if(lx*lx+lz*lz<1)continue
  const pal=r()<.7?GRASS_GREEN:GRASS_DRY,pick=floor(r()*3)*2
  const sub=[pal[pick%pal.length],pal[(pick+1)%pal.length],pal[(pick+2)%pal.length]]
  const h=.005+r()*.007
  grassTuft(folG,x,z,3+floor(r()*3),h*.4,h,.005+r()*.004,sub,510+t*7,.68+r()*.18)
  placed++
 }
 const pieces=[
  ['b',-.027,-.018,.55,.017,.0040,301],
  ['b',.002,-.031,-.25,.016,.0038,303],
  ['b',.029,-.018,1.15,.018,.0041,305],
  ['b',.033,.010,.72,.015,.0036,307],
  ['b',.015,.033,2.0,.017,.0039,309],
  ['r',-.036,.004,-.7,.022,.0034,311],
  ['r',-.014,-.032,.15,.024,.0036,313],
  ['r',.026,.025,1.8,.021,.0033,315],
  ['r',-.005,-.024,-.9,.020,.0032,317]
 ]
 for(const p of pieces){
  if(p[0]==='b')billet(woodG,p[1],p[2],p[3],p[4],p[5],p[6])
  else branchPiece(woodG,p[1],p[2],p[3],p[4],p[5],p[6])
  counts.push(woodG.count())
 }
}

// ---------------------------------------------------------------------------
// 石泉
// ---------------------------------------------------------------------------
const POOL_X=-.037,POOL_Z=-.008,POOL_R=.034
const poolShape=a=>1+.12*sin(3*a+.7)+.06*sin(5*a+2.1)+.035*cos(2*a)
const poolRad=a=>POOL_R*poolShape(a)
const SPRING_A=2.55
const SPRING_X=cos(SPRING_A)*poolRad(SPRING_A)*.74
const SPRING_Z=sin(SPRING_A)*poolRad(SPRING_A)*.74

function makeWaterGeo(){
 const g=new Geo();g.local(POOL_X,POOL_Z)
 const segs=40,rings=[.26,.5,.72,.88,1.0]
 const cDeep=C('#13535e'),cMid=C('#338a90'),cShallow=C('#84bda9'),cEdge=C('#addcbc'),cGlint=C('#d8f5eb')
 const center=[0,.00137,0]
 let prev=null,prevC=null
 const c0=mix3(cDeep,cMid,.36)
 for(let ri=0;ri<rings.length;ri++){
  const f=rings[ri],row=[],col=[]
  for(let k=0;k<segs;k++){
   const a=TAU*k/segs
   const rad=poolRad(a)*f
   const x=cos(a)*rad,z=sin(a)*rad
   const y=.00115+.00022*(1-f)
   row.push([x,y,z])
   const edge=clamp((f-.4)*1.35,0,1)
   let cc=mix3(mix3(cDeep,cMid,clamp(f*1.18,0,1)),cShallow,edge*.72)
   if(f>.5)cc=mix3(cc,cEdge,clamp((f-.58)*1.4,0,.5))
   const patch=vnoise(cos(a)*3.4+7.3,sin(a)*3.4+f*2.6)
   cc=mix3(cc,cGlint,clamp((patch-.54)*1.9,0,.62)*(.32+f*.6))
   col.push(shade(cc,.93+.13*h2(k*5+7,ri*11+3)))
  }
  if(!prev){
   for(let k=0;k<segs;k++){
    const k2=(k+1)%segs
    g.tri(center,row[k],row[k2],c0,col[k],col[k2],Y)
   }
  }else{
   for(let k=0;k<segs;k++){
    const k2=(k+1)%segs
    g.quad(prev[k],prev[k2],row[k2],row[k],prevC[k],prevC[k2],col[k2],col[k],Y)
   }
  }
  prev=row;prevC=col
 }
 return g
}

function makeLilyGeo(){
 const g=new Geo();g.local(POOL_X,POOL_Z)
 const pads=[[.22,.58,.0086,1],[1.12,.46,.0068,2],[3.36,.62,.0090,3],[4.30,.48,.0064,4],[5.28,.70,.0078,5]]
 const greens=[C('#4d7c49'),C('#67985b'),C('#3d6c43'),C('#77a363'),C('#568650')]
 for(const [a,f,pr,sd] of pads){
  const d=poolRad(a)*f, cx=cos(a)*d, cz=sin(a)*d
  const n=10, a0=.32, a1=TAU-.12, y=0
  const col=greens[sd%greens.length],colL=shade(col,1.16),colD=shade(col,.78)
  const ring=[]
  for(let k=0;k<=n;k++){
   const ang=lerp(a0,a1,k/n), r=pr*(.88+.14*h2(sd*7+k,3))
   ring.push([cx+cos(ang)*r, y, cz+sin(ang)*r])
  }
  for(let k=0;k<n;k++){
   const ca=k===0?colL:(k%3===0?colD:col)
   const cb=(k+1)===n?colL:((k+1)%3===0?colD:col)
   g.tri([cx,y+.00012,cz],ring[k],ring[k+1],shade(col,1.06),ca,cb,Y)
  }
  if(sd===3){
   const fy=y+.0009,pet=C('#f4e7e2'),pet2=C('#e6c7cd')
   for(let p=0;p<5;p++){
    const pa=TAU*p/5+.4,pa2=pa+.4
    g.tri([cx,fy,cz],[cx+cos(pa)*.0024,fy-.0003,cz+sin(pa)*.0024],[cx+cos(pa2)*.0016,fy+.0002,cz+sin(pa2)*.0016],pet2,pet,shade(pet,1.05),Y)
   }
   g.tri([cx,fy+.0005,cz],[cx+.0006,fy+.0001,cz],[cx,fy+.0001,cz+.0006],C('#e8bf4d'),C('#d9ad3c'),C('#f0cf6a'),Y)
  }
 }
 return g
}

function makeRippleGeo(){
 const g=new Geo();g.local(POOL_X,POOL_Z)
 const pale=C('#d4efe6'),pale2=C('#a9d8cd')
 const arcs=[[.34,.3,1.5,.0036],[.55,1.9,1.35,.0031],[.72,3.3,1.2,.0027],[.88,5.0,1.05,.0022]]
 for(const [f,start,span,w] of arcs){
  const segs=10
  let prevIn=null,prevOut=null
  for(let s=0;s<=segs;s++){
   const a=start+span*s/segs
   const r=poolRad(a)*f
   const inn=[cos(a)*(r-w),0,sin(a)*(r-w)]
   const out=[cos(a)*(r+w),0,sin(a)*(r+w)]
   if(prevIn){
    const cc=s%2?pale:pale2
    g.quad(prevIn,prevOut,out,inn,cc,cc,cc,cc,Y)
   }
   prevIn=inn;prevOut=out
  }
 }
 const sl=Math.hypot(SPRING_X,SPRING_Z)||1
 const nx=-SPRING_Z/sl,nz=SPRING_X/sl
 for(let i=0;i<3;i++){
  const s0x=SPRING_X*.82+nx*.0006*i,s0z=SPRING_Z*.82+nz*.0006*i
  const ea=SPRING_A+i*.42-.4,er=.0052+i*.0012
  const s1x=cos(ea)*er,s1z=sin(ea)*er
  const side=(i-1)*.012
  const cx=(s0x+s1x)*.45+nx*side,cz=(s0z+s1z)*.45+nz*side
  let prev=null
  for(let s=0;s<=8;s++){
   const t=s/8,u=1-t
   const px=u*u*s0x+2*u*t*cx+t*t*s1x,pz=u*u*s0z+2*u*t*cz+t*t*s1z
   const tx=2*u*(cx-s0x)+2*t*(s1x-cx),tz=2*u*(cz-s0z)+2*t*(s1z-cz)
   const tl=Math.hypot(tx,tz)||1,w=(.00105*(1-t*.45))
   const ox=-tz/tl*w,oz=tx/tl*w
   const cur={l:[px+ox,0,pz+oz],r:[px-ox,0,pz-oz]}
   if(prev){
    const cc=t<.5?pale:C('#b8e2d6')
    g.quad(prev.l,prev.r,cur.r,cur.l,cc,cc,cc,cc,Y)
   }
   prev=cur
  }
 }
 return g
}

function makeSpringRippleGeo(){
 const g=new Geo();g.local(POOL_X+SPRING_X,POOL_Z+SPRING_Z)
 const pale=C('#e0f6ef'),pale2=C('#b8e4d8')
 const rings=[[.0018,.0007,0],[.0036,.0006,.5],[.0054,.0005,1.1],[.0071,.00045,1.7]]
 for(const [r,w,start] of rings){
  const segs=11
  let prevIn=null,prevOut=null
  for(let s=0;s<=segs;s++){
   const a=start+TAU*s/segs
   const inn=[cos(a)*(r-w),0,sin(a)*(r-w)]
   const out=[cos(a)*(r+w),0,sin(a)*(r+w)]
   if(prevIn){
    const cc=s%2?pale:pale2
    g.quad(prevIn,prevOut,out,inn,cc,cc,cc,cc,Y)
   }
   prevIn=inn;prevOut=out
  }
 }
 const core=C('#eefaf5')
 const c0=[0,0,0]
 for(let k=0;k<6;k++){
  const a=TAU*k/6
  const p=[cos(a)*.0011,0,sin(a)*.0011],q=[cos(a+.45)*.0007,0,sin(a+.45)*.0007]
  g.tri(c0,p,q,core,core,shade(core,.95),Y)
 }
 return g
}

function herbClump(g,x,z,scale,seed,petalHex,kind){
 const r=rng(seed*89+13)
 const stems=3+floor(r()*3)
 const stemA=C('#4d6335'),stemB=C('#6b7f48')
 const petal=C(petalHex),petalDark=shade(petal,.82),petalLight=shade(petal,1.08)
 const centerC=C('#e7bd47')
 for(let s=0;s<stems;s++){
  const a=r()*TAU,rad=(.003+.006*r())*scale
  const h=(.016+.012*r())*scale
  const p0=[x+cos(a)*rad*.35,.0006,z+sin(a)*rad*.35]
  const p1=[x+cos(a)*rad*.8,h*.55,z+sin(a)*rad*.8]
  const p2=[x+cos(a)*rad,h,z+sin(a)*rad]
  rod(g,p0,p1,.0013*scale,.0009*scale,3,stemA,stemB,{seed:seed+s})
  rod(g,p1,p2,.0009*scale,.0006*scale,3,stemB,stemA,{seed:seed+s+5})
  for(let l=0;l<3;l++){
   const t=.22+.26*l
   const base=[lerp(p0[0],p2[0],t),lerp(p0[1],p2[1],t),lerp(p0[2],p2[2],t)]
   const la=a+(l%2?1.35:-1.35)+(r()-.5)*.5
   leaf(g,base,[cos(la)*.95,.25+r()*.35,sin(la)*.95],(.005+.0035*r())*scale,(.002+.0015*r())*scale,kind===1?C('#5f7743'):C('#4c6638'),seed+s*7+l)
  }
  const flowers=4+floor(r()*4)
  for(let f=0;f<flowers;f++){
   const fa=f/flowers*TAU+r()*.4
   const fr=(.0035+.003*r())*scale
   const fx=p2[0]+cos(fa)*fr,fz=p2[2]+sin(fa)*fr,fy=p2[1]+(r()-.5)*.002*scale
   const pn=4
   for(let p=0;p<pn;p++){
    const pa=p/pn*TAU+fa
    const tip=[fx+cos(pa)*.0028*scale,fy+.0003,fz+sin(pa)*.0028*scale]
    const side1=[fx+cos(pa-.5)*.0015*scale,fy,fz+sin(pa-.5)*.0015*scale]
    const side2=[fx+cos(pa+.5)*.0015*scale,fy,fz+sin(pa+.5)*.0015*scale]
    g.tri([fx,fy,fz],side1,tip,petalDark,petal,petalLight,Y)
    g.tri([fx,fy,fz],tip,side2,petalDark,petalLight,petal,Y)
   }
   const ctop=[fx,fy+.0012*scale,fz]
   const c0=[fx+.001*scale,fy,fz],c1=[fx,fy,fz+.001*scale],c2=[fx-.001*scale,fy,fz],c3=[fx,fy,fz-.001*scale]
   g.tri(ctop,c0,c1,shade(centerC,1.1),centerC,centerC,Y)
   g.tri(ctop,c1,c2,shade(centerC,1.1),centerC,centerC,Y)
   g.tri(ctop,c2,c3,shade(centerC,1.1),centerC,centerC,Y)
   g.tri(ctop,c3,c0,shade(centerC,1.1),centerC,centerC,Y)
  }
 }
 for(let l=0;l<5;l++){
  const la=l/5*TAU+r()*.3
  leaf(g,[x,.0007,z],[cos(la),.22+r()*.2,sin(la)],(.006+.004*r())*scale,(.0026+.0016*r())*scale,C(LEAF_GREEN[(l+seed)%LEAF_GREEN.length]),seed+l*3)
 }
}

function buildHerbs(stemG,folG,herbG,counts,lon,lat){
 stemG.site(lon,lat);herbG.site(lon,lat);folG.local()
 const r=rng(9341)
 const px=POOL_X,pz=POOL_Z
 const gb=[],gc=[],segs=32
 const cMud1=C('#35483f'),cMud2=C('#465a4e'),cMud3=C('#5b6858')
 const ringF=[.56,.94,1.14,1.34]
 for(let ring=0;ring<ringF.length;ring++){
  const f=ringF[ring]
  const row=[],col=[]
  for(let k=0;k<segs;k++){
   const a=TAU*k/segs,rad=poolRad(a)*f
   row.push([px+cos(a)*rad,.0007+.00004*ring,pz+sin(a)*rad])
   col.push(mix3(mix3(cMud1,cMud2,clamp(ring*.34,0,.8)),cMud3,clamp((ring-.6)*.42,0,.55)))
  }
  gb.push(row);gc.push(col)
 }
 for(let ring=0;ring<ringF.length-1;ring++)for(let k=0;k<segs;k++){
  const k2=(k+1)%segs
  stemG.quad(gb[ring][k],gb[ring][k2],gb[ring+1][k2],gb[ring+1][k],gc[ring][k],gc[ring][k2],gc[ring+1][k2],gc[ring+1][k],Y)
 }
 const rimDefs=[
  [.04,1.04,.0074,.0050,.0066,101],
  [.58,1.12,.0060,.0040,.0054,103],
  [1.10,1.03,.0070,.0044,.0060,105],
  [1.66,1.13,.0066,.0042,.0056,107],
  [2.16,1.07,.0058,.0038,.0050,109],
  [2.90,1.10,.0062,.0040,.0054,111],
  [3.42,1.02,.0070,.0046,.0060,113],
  [3.98,1.14,.0072,.0046,.0062,115],
  [4.50,1.04,.0062,.0040,.0054,117],
  [5.04,1.11,.0068,.0044,.0058,119],
  [5.58,1.02,.0058,.0038,.0050,121],
  [6.06,1.10,.0064,.0042,.0056,123]
 ]
 for(const [a,f,sx,sy,sz,sd] of rimDefs){
  const rad=poolRad(a)*f,x=px+cos(a)*rad,z=pz+sin(a)*rad
  rock(stemG,x,z,sx,sy,sz,WET_ROCK[sd%WET_ROCK.length],sd,{sides:6,yaw:r()*TAU,moss:sd%5===0?.26:0,y:.0007})
 }
 for(const [da,f,sx,sy,sz,sd] of [[-.24,.86,.0048,.0032,.0042,141],[.24,.87,.0050,.0034,.0044,143],[0,.96,.0038,.0026,.0034,145],[.02,.80,.0028,.0020,.0026,147]]){
  const a=SPRING_A+da,rad=poolRad(a)*f
  rock(stemG,px+cos(a)*rad,pz+sin(a)*rad,sx,sy,sz,WET_ROCK[(sd+1)%WET_ROCK.length],sd,{sides:5,yaw:r()*TAU,moss:0,y:.0007})
 }
 for(const [x,z,sx,sy,sz,sd] of [[.020,-.030,.0055,.0034,.0050,151],[.012,.038,.0050,.0032,.0046,153],[-.034,.048,.0052,.0034,.0048,155],[-.078,-.029,.0048,.0030,.0044,157]]){
  rock(stemG,x,z,sx,sy,sz,ROCK_PAL[sd%ROCK_PAL.length],sd,{sides:5,yaw:r()*TAU,moss:.32,y:.0006})
 }
 for(const [x,z,rx,rz,sd,hex] of [[.018,-.020,.010,.007,91,'#485b34'],[.014,.026,.010,.007,93,'#52603a'],[-.072,.020,.009,.007,95,'#4a5a35'],[-.040,.048,.010,.006,97,'#4d5d38']])groundMoss(stemG,x,z,rx,rz,sd,hex)
 for(const [a,f,sc,sd] of [[3.55,1.42,.42,201],[1.35,1.40,.40,203]]){
  const rad=poolRad(a)*f
  fern(folG,px+cos(a)*rad,pz+sin(a)*rad,sc,sd)
 }
 const footA=atan2(-pz,-px)
 let placed=0
 for(let t=0;t<320&&placed<18;t++){
  const a=r()*TAU
  if(abs(atan2(sin(a-footA),cos(a-footA)))<.62)continue
  if(abs(atan2(sin(a-SPRING_A),cos(a-SPRING_A)))<.4)continue
  const rad=poolRad(a)*(1.14+.3*r())
  const x=px+cos(a)*rad,z=pz+sin(a)*rad
  if(x*x+z*z<.014*.014)continue
  const pal=r()<.76?GRASS_GREEN:GRASS_DRY,pick=floor(r()*3)*2
  const sub=[pal[pick%pal.length],pal[(pick+1)%pal.length],pal[(pick+2)%pal.length]]
  const h=.006+r()*.009
  grassTuft(folG,x,z,3+floor(r()*2),h*.42,h,.005+r()*.005,sub,610+t*7,.74+r()*.18)
  placed++
 }
 for(let i=0;i<3;i++){
  const a=3.15+i*.62,rad=poolRad(a)*(1.16+.08*r())
  const ax=px+cos(a)*rad,az=pz+sin(a)*rad
  for(let j=0;j<3;j++){
   const ox=(r()-.5)*.004,oz=(r()-.5)*.004,len=.016+r()*.006
   const bend=(r()-.5)*.008
   const p0=[ax+ox,.0008,az+oz]
   const p1=[p0[0]+bend*.4,len*.55,p0[2]+bend*.3]
   const p2=[p0[0]+bend,len*.96,p0[2]+bend*.8]
   const cA=C('#54693d'),cB=C('#7a8b52')
   rod(folG,p0,p1,.0010,.0007,3,cA,cB,{seed:225+i*5+j})
   rod(folG,p1,p2,.0007,.0003,3,cB,C('#93965d'),{seed:229+i*5+j})
   rod(folG,[p2[0],p2[1]-.0005,p2[2]],[p2[0]+bend*.15,p2[1]+.0034,p2[2]+bend*.1],.0010,.0007,4,C('#6b5338'),C('#806646'),{seed:233+i*5+j})
  }
 }
 const herbs=[
  [.026,.018,1.00,401,HERB_PAL[0],0],
  [.014,.032,.92,403,HERB_PAL[1],1],
  [-.004,.033,.88,405,HERB_PAL[2],0],
  [-.068,-.040,.95,407,HERB_PAL[3],1],
  [-.004,-.038,1.02,409,HERB_PAL[4],0],
  [.031,-.020,.90,411,HERB_PAL[5],1]
 ]
 for(const [x,z,sc,sd,hex,kind] of herbs){
  herbClump(herbG,x,z,sc,sd,hex,kind)
  counts.push(herbG.count())
 }
}

// ---------------------------------------------------------------------------
// 飞鸟与飞虫的紧凑几何
// ---------------------------------------------------------------------------
function birdGeo(){
 const g=new Geo();g.local()
 const body=C('#30322e'),wing=C('#3f433c'),wingL=C('#565a50')
 const nose=[0,0,.5],tail=[0,-.02,-.45]
 const ltip=[-.5,.14,-.12],ltip2=[-.34,.10,.10]
 const rtip=[.5,.14,-.12],rtip2=[.34,.10,.10]
 const lmid=[-.22,.05,.12],rmid=[.22,.05,.12]
 g.tri(nose,ltip,lmid,wingL,wing,wing,Y)
 g.tri(nose,lmid,ltip2,wingL,wing,body,Y)
 g.tri(nose,rmid,rtip,wingL,wing,wing,Y)
 g.tri(nose,rtip2,rmid,wingL,body,wing,Y)
 g.tri(nose,tail,lmid,body,body,wing,Y)
 g.tri(nose,rmid,tail,body,wing,body,Y)
 return g
}
function insectGeo(){
 const g=new Geo();g.local()
 const c1=C('#f3dc9a'),c2=C('#e9e6cc'),c3=C('#c9a55f')
 const b=[0,0,.25],t=[0,0,-.2]
 const pts=[[.34,.05,.05],[.26,.02,-.22],[-.34,.05,.05],[-.26,.02,-.22],[0,.08,.1],[.16,-.02,.34],[-.16,-.02,.34]]
 g.tri(b,t,pts[0],c2,c1,c1,Y)
 g.tri(b,t,pts[1],c2,c3,c1,Y)
 g.tri(b,t,pts[2],c2,c1,c1,Y)
 g.tri(b,t,pts[3],c2,c1,c3,Y)
 g.tri(b,pts[4],pts[5],c3,c1,c2,Y)
 g.tri(b,pts[6],pts[4],c3,c2,c1,Y)
 return g
}

// ---------------------------------------------------------------------------
// 导出
// ---------------------------------------------------------------------------
export function createFieldArt(root,basis){
 _basis=basis
 const litMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
 const foliageMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
 const waterMat=new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.72,depthWrite:false,side:T.DoubleSide,shininess:64,specular:new T.Color('#536964'),emissive:new T.Color('#0c3a34'),emissiveIntensity:.4})
 const rippleMat=new T.MeshBasicMaterial({color:'#cfece3',transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide})
 const birdMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
 const insectMat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,opacity:.9,depthWrite:false})

 const staticG=new Geo(),folG=[new Geo(),new Geo(),new Geo()],berryG=new Geo(),woodG=new Geo(),herbG=new Geo()
 const berryCounts=[],woodCounts=[],herbCounts=[]
 const sites=[
  {id:'berries',lon:-.285,lat:.324},
  {id:'wood',lon:-.030,lat:.399},
  {id:'herbs',lon:-.026,lat:.579}
 ]
 const siteGroups=[],foliageMeshes=[],water=[],rippleMeshes=[],siteMats=[]
 for(let i=0;i<3;i++){
  const g=new T.Group();g.name='fieldSite'+i
  g.applyMatrix4(basis(sites[i].lon,sites[i].lat,R))
  root.add(g);siteGroups.push(g)
  siteMats.push(basis(sites[i].lon,sites[i].lat,R))
 }
 buildBerries(staticG,folG[0],berryG,berryCounts,sites[0].lon,sites[0].lat)
 buildWood(staticG,folG[1],woodG,woodCounts,sites[1].lon,sites[1].lat)
 const wm=new T.Mesh(bufferGeo(makeWaterGeo()),waterMat);wm.name='fieldWater'
 wm.position.set(POOL_X,0,POOL_Z)
 wm.renderOrder=1
 const lilyMesh=new T.Mesh(bufferGeo(makeLilyGeo()),litMat);lilyMesh.name='fieldLilies'
 lilyMesh.castShadow=false;lilyMesh.receiveShadow=false;lilyMesh.position.set(0,.00142,0);lilyMesh.renderOrder=0
 wm.add(lilyMesh)
 const rm=new T.Mesh(bufferGeo(makeRippleGeo()),rippleMat);rm.name='fieldRipple';rm.position.set(0,.00145,0);rm.renderOrder=2
 wm.add(rm)
 const srm=new T.Mesh(bufferGeo(makeSpringRippleGeo()),rippleMat);srm.name='fieldSpringRipple';srm.position.set(SPRING_X,.00146,SPRING_Z);srm.renderOrder=3
 wm.add(srm)
 siteGroups[2].add(wm);water.push(wm);rippleMeshes.push(rm,srm)
 buildHerbs(staticG,folG[2],herbG,herbCounts,sites[2].lon,sites[2].lat)
 for(let i=0;i<3;i++){
  const mesh=makeMesh(folG[i],foliageMat,siteGroups[i],'fieldFoliage'+i,false,true)
  foliageMeshes.push(mesh)
 }
 const staticMesh=makeMesh(staticG,litMat,root,'fieldStatic',true,true)
 const berryMesh=makeMesh(berryG,litMat,root,'fieldBerries',true,true)
 const woodMesh=makeMesh(woodG,litMat,root,'fieldWoodPieces',true,true)
 const herbMesh=makeMesh(herbG,litMat,root,'fieldHerbs',true,true)
 berryMesh.frustumCulled=false;woodMesh.frustumCulled=false;herbMesh.frustumCulled=false

 const birds=new T.InstancedMesh(bufferGeo(birdGeo()),birdMat,5)
 birds.name='fieldBirds';birds.frustumCulled=false;birds.castShadow=false;birds.receiveShadow=false;birds.visible=false
 const insects=new T.InstancedMesh(bufferGeo(insectGeo()),insectMat,7)
 insects.name='fieldInsects';insects.frustumCulled=false;insects.castShadow=false;insects.receiveShadow=false;insects.visible=false
 root.add(birds,insects)

 const _m=new T.Matrix4(),_tmp=new T.Matrix4(),_v=new T.Vector3()
 let burstAt=-1e9,burstSite=-1,burstKey=''

 function hideAll(){
  staticMesh.visible=false
  for(let i=0;i<3;i++)foliageMeshes[i].visible=false
  berryMesh.visible=false;woodMesh.visible=false;herbMesh.visible=false
  for(let i=0;i<water.length;i++)water[i].visible=false
  for(let i=0;i<rippleMeshes.length;i++)rippleMeshes[i].visible=false
  lilyMesh.visible=false
  birds.visible=false;insects.visible=false
 }
 hideAll()

 function ratio(field,idx,buildMax){
  const nodes=field&&field.nodes
  if(!Array.isArray(nodes))return 1
  const n=nodes[idx]
  if(!n)return 1
  const mx=Number.isFinite(n.max)&&n.max>0?n.max:buildMax
  const st=Number.isFinite(n.stock)?clamp(n.stock,0,mx):0
  return st/mx
 }
 function setRange(mesh,counts,r){
  const n=Math.round(clamp(r,0,1)*counts.length)
  if(n<=0||!counts.length){mesh.visible=false;return}
  mesh.visible=true
  mesh.geometry.setDrawRange(0,counts[n-1])
 }

 return function(t,time){
  const field=t&&t.field&&typeof t.field==='object'?t.field:null
  if(!field){
   hideAll();burstKey='';burstAt=-1e9;burstSite=-1
   return
  }
  const now=Number.isFinite(time)?time:0
  staticMesh.visible=true
  const rB=ratio(field,0,8),rW=ratio(field,1,9),rH=ratio(field,2,6)
  setRange(berryMesh,berryCounts,rB)
  setRange(woodMesh,woodCounts,rW)
  setRange(herbMesh,herbCounts,rH)

  // 季节：叶丛色调与高度随旱雨变化，旱季偏枯黄，雨季更沉绿，丰年偏暖亮
  const sid=t&&t.season&&t.season.id?t.season.id:'mild'
  let tr=1,tg=1,tb=1,fy=1
  if(sid==='dry'){tr=1.2;tg=1.02;tb=.68;fy=.84}
  else if(sid==='rain'){tr=.84;tg=1.05;tb=.9;fy=1.06}
  else if(sid==='rich'){tr=1.08;tg=1.08;tb=.88;fy=1.03}
  foliageMat.color.setRGB(tr,tg,tb)
  const fr=[rB,rW,rH]
  for(let i=0;i<3;i++){
   const mesh=foliageMeshes[i]
   const on=fr[i]>0
   mesh.visible=on
   if(on)mesh.scale.set(1,fy,1)
  }

  // 石泉水面随水位涨缩，枯水时池石露出
  const wv=Number.isFinite(field.water)?field.water:50
  const lvl=clamp(wv,0,100)/100
  const ws=.14+.86*pow(lvl,.8)
  const wmesh=water[0],rip=rippleMeshes[0],srip=rippleMeshes[1]
  const wOn=wv>0
  wmesh.visible=wOn
  rip.visible=wOn
  srip.visible=wOn
  lilyMesh.visible=wOn&&wv>5
  if(wOn){
   wmesh.scale.set(ws,1,ws)
   wmesh.position.y=-(1-lvl)*.0009
   waterMat.opacity=.69+.20*lvl
   rippleMat.opacity=.16+.24*lvl
   const rs=1+.045*sin(now*1.7)
   rip.scale.set(rs,1,rs)
   rip.rotation.y=sin(now*.45)*.03
   const ss=1+.16*sin(now*2.5)+.05*sin(now*4.1)
   srip.scale.set(ss,1,ss)
   srip.rotation.y=-now*.35
  }

  // 外出任务在目标处短暂惊起小鸟或飞虫
  const task=field.task
  const siteKey=task&&typeof task==='object'?task.site:null
  const si=siteKey==='berries'?0:siteKey==='wood'?1:siteKey==='herbs'?2:-1
  const gathering=si>=0&&task.phase==='gather'
  if(gathering){
   const key=siteKey+'|'+task.actor+'|'+task.started
   if(key!==burstKey){burstKey=key;burstAt=now;burstSite=si}
   else if(now-burstAt>5.8){burstAt=now;burstSite=si}
  }else if(!task){burstKey='';burstSite=-1}
  const age=now-burstAt
  const birdOn=burstSite===1||burstSite===2
  const insectOn=burstSite===0||burstSite===2
  const birdDur=2.6,insectDur=2.0
  if(birdOn&&age>=0&&age<birdDur){
   const a=age/birdDur,sm=siteMats[burstSite]
   birds.visible=true
   const fade=a>.82?(1-a)/.18:1
   for(let i=0;i<5;i++){
    const sd=i*2.399+.7
    const ang=sd+a*.6
    const rad=.009+(.043+.012*sin(sd*1.7))*a
    const lx=cos(ang)*rad+.004*sin(now*10+sd*3)
    const lz=sin(ang)*rad*.86
    const ly=.012+(.066+.012*sin(sd*2.3))*a+.006*sin(now*7+sd)
    const span=.018*fade*(.8+.2*h2(i*7,3))
    const flap=.36+.78*sin(now*17+sd*2.1)
    _m.makeRotationY(-ang+sin(now*4+sd)*.15)
    _m.scale(_v.set(span,span*flap,span))
    _m.setPosition(lx,ly,lz)
    _tmp.copy(sm).multiply(_m)
    birds.setMatrixAt(i,_tmp)
   }
   birds.instanceMatrix.needsUpdate=true
  }else birds.visible=false
  if(insectOn&&age>=0&&age<insectDur){
   const a=age/insectDur,sm=siteMats[burstSite]
   insects.visible=true
   const fade=a>.8?(1-a)/.2:1
   for(let i=0;i<7;i++){
    const sd=i*1.13+.4,rad=.020+.010*sin(i*2.1)
    const lx=cos(sd)*rad+sin(now*5.2+i*1.7)*.008
    const lz=sin(sd)*rad+cos(now*4.4+i*.9)*.008
    const ly=.012+.010*(.5+.5*sin(now*3.1+i*2.3))+.008*a
    const span=.0056*fade*(.8+.3*h2(i*5,11))
    _m.makeRotationY(now*2.4+i*1.3)
    _m.scale(_v.set(span,span,span))
    _m.setPosition(lx,ly,lz)
    _tmp.copy(sm).multiply(_m)
    insects.setMatrixAt(i,_tmp)
   }
   insects.instanceMatrix.needsUpdate=true
  }else insects.visible=false
 }
}
