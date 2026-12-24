// wildHerd.js — 旧石器时代空地上的野生鹿群（手工建模 + 骨骼蒙皮动画）
// 1 只带枝杈角的雄鹿 + 2 只母鹿；每个个体只有一个 SkinnedMesh 绘制批次。
// 所有动态只读取传入的 t / time：暂停时 time 不变，画面完全静止。
import * as T from 'three'

const {sin,cos,sqrt,abs,min,max,PI,atan2,hypot,acos,floor,pow}=Math
const TAU=PI*2
const clamp=(v,a,b)=>v<a?a:v>b?b:v
const lerp=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)}
const wrapAngle=a=>{a=(a+PI)%TAU;if(a<0)a+=TAU;return a-PI}
const fract=x=>x-floor(x)
function hash(n){const s=sin(n*127.1+311.7)*43758.5453123;return fract(s)}
function noise3(x,y,z,s=0){const u=sin(x*173.3+y*91.7+z*127.1+s*17.3)*43758.5453123;return fract(u)}
function rng(seed){let s=(seed>>>0)||1;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}

function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function norm3(a){const l=sqrt(a[0]*a[0]+a[1]*a[1]+a[2]*a[2])||1;return [a[0]/l,a[1]/l,a[2]/l]}
function dot3(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}

const _cc=new Map()
function col(hex){let c=_cc.get(hex);if(!c){const t=new T.Color(hex);c=[t.r,t.g,t.b];_cc.set(hex,c)}return c}
function mulc(a,f){return [a[0]*f,a[1]*f,a[2]*f]}
function mixc(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}

// ---------------------------------------------------------------------------
// 顶点色 + 蒙皮权重合并器：一个个体全部部件写入同一份索引几何
// ---------------------------------------------------------------------------
class Geo{
 constructor(){this.pos=[];this.col=[];this.si=[];this.sw=[];this.idx=[];this.off=[0,0,0]}
 vert(p,c,w){
  const i=this.pos.length/3
  const o=this.off
  this.pos.push(p[0]+o[0],p[1]+o[1],p[2]+o[2]);this.col.push(c[0],c[1],c[2])
  let ws=typeof w==='number'?[[w,1]]:w
  if(!ws||!ws.length)ws=[[0,1]]
  let sum=0;for(const e of ws)sum+=e[1]
  if(sum<=0){sum=1;ws=[[ws[0][0],1]]}
  const a=[0,0,0,0],b=[0,0,0,0],n=min(4,ws.length)
  for(let k=0;k<n;k++){a[k]=ws[k][0];b[k]=ws[k][1]/sum}
  this.si.push(a[0],a[1],a[2],a[3]);this.sw.push(b[0],b[1],b[2],b[3])
  return i
 }
 tri(a,b,c){this.idx.push(a,b,c)}
 quad(a,b,c,d){this.idx.push(a,b,c,a,c,d)}
 face(a,b,c,nx,ny,nz){
  const p=this.pos
  const ux=p[b*3]-p[a*3],uy=p[b*3+1]-p[a*3+1],uz=p[b*3+2]-p[a*3+2]
  const vx=p[c*3]-p[a*3],vy=p[c*3+1]-p[a*3+1],vz=p[c*3+2]-p[a*3+2]
  const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx
  if(cx*nx+cy*ny+cz*nz<0)this.tri(a,c,b);else this.tri(a,b,c)
 }
 build(){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(this.col,3))
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.si,4))
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(this.sw,4))
  geo.setIndex(this.idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
 }
}

// 沿路径的椭圆截面放样管（带顶点色与权重回调）
function sweep(g,stations,sides,colorFn,weightFn,opts={}){
 const n=stations.length,rings=[]
 for(let i=0;i<n;i++){
  const st=stations[i],p=st.p
  const pa=stations[max(0,i-1)].p,pb=stations[min(n-1,i+1)].p
  const t=norm3([pb[0]-pa[0],pb[1]-pa[1],pb[2]-pa[2]])
  let n1=cross([0,0,1],t)
  if(!Number.isFinite(n1[0])||sqrt(dot3(n1,n1))<.2)n1=cross([1,0,0],t)
  n1=norm3(n1)
  const n2=norm3(cross(t,n1))
  const u=n>1?i/(n-1):0, ring=[]
  for(let j=0;j<sides;j++){
   const a=TAU*j/sides,sa=sin(a),ca=cos(a)
   const r1=st.up!==undefined?(sa>=0?st.up:st.down):(st.rx!==undefined?st.rx:.001)
   const r2=st.rz!==undefined?st.rz:(st.rw!==undefined?st.rw:.001)
   const pos=[p[0]+n1[0]*r1*sa+n2[0]*r2*ca,p[1]+n1[1]*r1*sa+n2[1]*r2*ca,p[2]+n1[2]*r1*sa+n2[2]*r2*ca]
   const c=colorFn(sa,ca,u,pos,i)
   const w=weightFn?weightFn(i,u,st):st.w
   ring.push(g.vert(pos,c,w))
  }
  rings.push(ring)
 }
 for(let i=0;i<n-1;i++)for(let j=0;j<sides;j++){
  const a=rings[i][j],b=rings[i][(j+1)%sides],c=rings[i+1][(j+1)%sides],d=rings[i+1][j]
  g.tri(a,c,b);g.tri(a,d,c)
 }
 if(opts.caps!==false){
  const st0=stations[0],stn=stations[n-1]
  const c0=g.vert(st0.p,colorFn(0,0,0,st0.p,0),weightFn?weightFn(0,0,st0):st0.w)
  for(let j=0;j<sides;j++)g.tri(c0,rings[0][j],rings[0][(j+1)%sides])
  const c1=g.vert(stn.p,colorFn(0,0,1,stn.p,n-1),weightFn?weightFn(n-1,1,stn):stn.w)
  for(let j=0;j<sides;j++)g.tri(c1,rings[n-1][(j+1)%sides],rings[n-1][j])
 }
 return rings
}

function ellipsoid(g,cx,cy,cz,rx,ry,rz,colorFn,w,sides=10,rings=6){
 const theta0=.0001,theta1=PI-.0001
 const top=g.vert([cx,cy+ry,cz],colorFn(0,1,0,0,0),w)
 const bot=g.vert([cx,cy-ry,cz],colorFn(0,-1,0,0,1),w)
 const loop=[]
 for(let i=0;i<rings;i++){
  const v=(i+.5)/rings,th=lerp(theta0,theta1,v),st=sin(th),ct=cos(th),ring=[]
  for(let j=0;j<sides;j++){
   const ph=TAU*j/sides,x=st*cos(ph),z=st*sin(ph)
   ring.push(g.vert([cx+rx*x,cy+ry*ct,cz+rz*z],colorFn(x,ct,z,v,ph/TAU),w))
  }
  loop.push(ring)
 }
 for(let j=0;j<sides;j++){
  g.tri(top,loop[0][(j+1)%sides],loop[0][j])
  g.tri(bot,loop[rings-1][j],loop[rings-1][(j+1)%sides])
 }
 for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
  const a=loop[i][j],b=loop[i][(j+1)%sides],c=loop[i+1][(j+1)%sides],d=loop[i+1][j]
  g.tri(a,b,c);g.tri(a,c,d)
 }
}

// 鹿身截面参数 [x, cy, 背高, 腹深, 半宽]
const TORSO=[
 [-.0290,.0268,.0024,.0024,.0016],
 [-.0268,.0262,.0058,.0056,.0044],
 [-.0228,.0256,.0087,.0077,.0078],
 [-.0170,.0253,.0095,.0077,.0092],
 [-.0100,.0252,.0095,.0071,.0095],
 [-.0022,.0254,.0094,.0061,.0094],
 [.0052,.0260,.0096,.0055,.0093],
 [.0118,.0263,.0099,.0060,.0098],
 [.0172,.0263,.0097,.0069,.0096],
 [.0220,.0260,.0087,.0068,.0082],
 [.0250,.0257,.0067,.0057,.0060],
 [.0264,.0254,.0037,.0033,.0033],
]
function torsoAt(x){
 let i=0
 while(i<TORSO.length-2&&x>TORSO[i+1][0])i++
 const a=TORSO[i],b=TORSO[i+1],t=clamp((x-a[0])/(b[0]-a[0]),0,1)
 return [lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(a[3],b[3],t),lerp(a[4],b[4],t)]
}

const PAL_MALE={coat:'#8e603c',flank:'#a07248',dark:'#5a3c26',belly:'#d2bc96',rump:'#e6dac1',spot:'#d3bb92',
 neckMane:'#563924',muzzle:'#7a5a42',legs:'#7b583b',legLow:'#6d5540',legDark:'#4a3628',hoof:'#2a221c',
 antler:'#b79b70',antlerDark:'#8c7350',antlerTip:'#dccaa2',earIn:'#c9a78a',
 eye:'#130c08',eyeRim:'#4d3523',nose:'#1c1613',chin:'#c8b28f',mouth:'#3b2520'}
const PAL_DOE1={coat:'#986942',flank:'#aa7c52',dark:'#62432b',belly:'#d8c29e',rump:'#e8dec8',spot:'#ddc59a',
 neckMane:'#5e4029',muzzle:'#806047',legs:'#805c3e',legLow:'#725a44',legDark:'#4f3a2b',hoof:'#2b231d',
 antler:'#b79b70',antlerDark:'#8c7350',antlerTip:'#dccaa2',earIn:'#cba98d',
 eye:'#140d09',eyeRim:'#503826',nose:'#1d1714',chin:'#ccb794',mouth:'#3d2721'}
const PAL_DOE2={coat:'#8a5d3a',flank:'#9b6d46',dark:'#573a25',belly:'#cfb893',rump:'#e2d6bd',spot:'#cdb58c',
 neckMane:'#533722',muzzle:'#76573f',legs:'#775539',legLow:'#68503b',legDark:'#483426',hoof:'#29211b',
 antler:'#b79b70',antlerDark:'#8c7350',antlerTip:'#dccaa2',earIn:'#c5a184',
 eye:'#130c08',eyeRim:'#4b3322',nose:'#1b1512',chin:'#c6af8b',mouth:'#39231e'}

function torsoColor(sa,ca,u,pos,pal,seed){
 const x=pos[0],s=sa
 let c=col(pal.coat)
 const flankW=.35+.35*abs(ca)
 c=mixc(c,col(pal.flank),flankW*.6)
 c=mixc(c,col(pal.dark),smooth(.28,.96,s)*.62)
 c=mixc(c,col(pal.belly),smooth(-.22,-.86,s)*.9)
 // 臀部浅色斑（从侧后方可见）
 const rumpW=smooth(-.0175,-.0245,x)*(.34+.66*smooth(-.5,.55,s))
 c=mixc(c,col(pal.rump),rumpW*.82)
 // 肩部略深
 c=mixc(c,col(pal.dark),smooth(.010,.024,x)*smooth(.1,.8,s)*.18)
 const n=noise3(x*420,s*9.0,ca*7.0,seed)
 const fine=1+(n-.5)*.12+sin(x*900+seed)*.022
 return mulc(c,clamp(fine,.75,1.2))
}

function addSpots(g,pal,seed,weights){
 const r=rng(seed*131+5)
 const rows=[{a:.50,off:0,n:7},{a:.86,off:.0022,n:6},{a:1.18,off:.004,n:4}]
 for(const side of [1,-1]){
  for(let ri=0;ri<rows.length;ri++){
   const row=rows[ri]
   for(let k=0;k<row.n;k++){
    const x=-.0195+row.off+(k/(row.n-1))*(.0335-row.off)+(r()-.5)*.0026
    const cy=torsoAt(x)
    const r1=cy[1],r2=cy[3],a=row.a+(r()-.5)*.13
    if(noise3(x*310,ri*2.7,side*1.3,seed*3)<.13)continue
    const yy=cy[0]+r1*sin(a),zz=side*r2*cos(a)
    const ny=r2*sin(a),nz=side*r1*cos(a)
    const nl=hypot(ny,nz)||1
    const N=[0,ny/nl,nz/nl]
    const ts=[0,r1*cos(a),-side*r2*sin(a)]
    const tl=hypot(ts[1],ts[2])||1
    const TS=[0,ts[1]/tl,ts[2]/tl]
    const sx=(.0015+r()*.0010)*1.35,sz=(.0012+r()*.0006)
    const cx=x,cyy=yy,czz=zz
    const center=g.vert([cx+N[0]*.00036,cyy+N[1]*.00036,czz+N[2]*.00036],mixc(col(pal.spot),col(pal.coat),.08),weights)
    const rim=[]
    const seg=8
    for(let j=0;j<seg;j++){
     const th=TAU*j/seg,ct=cos(th),st=sin(th)
     const edgeC=mixc(col(pal.spot),col(pal.coat),.24)
     const px=cx+ct*sx,py=cyy+ct*sx*0+st*sz*TS[1]+N[1]*.00013,pz=czz+st*sz*TS[2]+N[2]*.00013
     rim.push(g.vert([px,py,pz],edgeC,weights))
    }
    for(let j=0;j<seg;j++){
     const b=rim[j],c2=rim[(j+1)%seg]
     g.face(center,b,c2,N[0],N[1],N[2])
    }
   }
  }
 }
}

const S_LEG={front:{side:null},hind:{}}

function addLeg(g,def,pal,seed,idx,weightsFn){
 const {hip,j1,j2,foot,side,front,bones}=def
 const legGrad=col(pal.legs),low=col(pal.legLow),dark=col(pal.legDark)
 const colorLeg=(sa,ca,u,pos,frontSide)=>{
  let c=mixc(legGrad,low,u*.75)
  // 内侧偏浅
  const inner=clamp(-ca*side,0,1)
  c=mixc(c,col(pal.belly),inner*(.32-.16*u))
  // 前侧（sa>0）略深
  if(sa>0)c=mixc(c,dark,sa*.16)
  const n=noise3(pos[0]*560,pos[1]*410,pos[2]*480,seed)
  return mulc(c,.92+(n-.5)*.14)
 }
 for(let s=0;s<3;s++){
  const a=[hip,j1,j2,foot][s],b=[hip,j1,j2,foot][s+1]
  const sideMul=s===0?1.9:s===1?1.25:1
  const tmp=[.00002,.00012,.0022]
  const st=[]
  const start=[lerp(a[0],b[0],-.06),lerp(a[1],b[1],-.06),lerp(a[2],b[2],-.06)]
  const end=[lerp(a[0],b[0],s===2?1.0:1.06),lerp(a[1],b[1],s===2?1.0:1.06),lerp(a[2],b[2],s===2?1.0:1.06)]
  const radii=[
   s===0?[front?.0060:.0072,front?.0044:.0052]:s===1?[front?.0031:.0035,front?.0025:.0028]:[front?.00145:.0015,front?.00118:.0012],
   s===0?[front?.0046:.0051,front?.0033:.0037]:s===1?[front?.0020:.0022,front?.0017:.0018]:[front?.0012:.00125,front?.0010:.00105]
  ]
  // 沿骨骼的放样：rx 为顺路径前后径，rz 为左右径
  const nSeg=5
  for(let k=0;k<=nSeg;k++){
   const t=k/nSeg
   const p=[lerp(start[0],end[0],t),lerp(start[1],end[1],t),lerp(start[2],end[2],t)]
   const rad=lerp(radii[0][0],radii[1][0],t),rz=lerp(radii[0][1],radii[1][1],t)
   const bulge=1+.12*Math.pow(abs(t-.5)*2,2)
   const w=s===0
    ? (t>.87?[[bones[0],1-smooth(.87,1,t)*.45],[bones[1],smooth(.87,1,t)*.45]]:bones[0])
    : s===1
    ? (t<.13?[[bones[0],.45*(1-smooth(0,.13,t))],[bones[1],1-.45*(1-smooth(0,.13,t))]]
       : t>.87?[[bones[1],1-smooth(.87,1,t)*.45],[bones[2],smooth(.87,1,t)*.45]]:bones[1])
    : (t<.13?[[bones[1],.45*(1-smooth(0,.13,t))],[bones[2],1-.45*(1-smooth(0,.13,t))]]:bones[2])
   st.push({p,rx:rad*bulge,rz:rz*bulge,w})
  }
  sweep(g,st,front?8:8,colorLeg,null,{caps:true})
  // 关节圆垫，弯曲时不露缝
  if(s===0){
   ellipsoid(g,hip[0],hip[1]-.0005,hip[2],.0048,front?.0060:.0066,.0044,()=>mulc(colorLeg(.2,-.2,.1,hip,true),.95),bones[0],8,5)
   ellipsoid(g,j1[0],j1[1],j1[2],front?.0027:.0032,front?.0025:.0030,front?.0023:.0026,()=>mulc(colorLeg(.2,-.2,.4,j1,true),.93),[[bones[0],.5],[bones[1],.5]],8,5)
  }
  if(s===1){
   ellipsoid(g,j2[0],j2[1],j2[2],front?.0016:.0018,front?.0016:.0018,front?.0015:.0017,()=>mulc(colorLeg(-.2,.2,.75,j2,true),.96),[[bones[1],.55],[bones[2],.45]],8,5)
  }
 }
 // 偶蹄：两瓣小蹄壳，底缘贴地
 for(const toe of [1,-1]){
  const tz=side*(front?.00605:.00675)+toe*(front?.00062:.00068)
  const tx=foot[0]+.00035
  const horn=col(pal.hoof)
  const st=[
   {p:[tx-.00025,.0031,tz],rx:.00105,rz:.00072,w:bones[2]},
   {p:[tx+.00010,.0021,tz],rx:.00130,rz:.00086,w:bones[2]},
   {p:[tx+.00040,.00095,tz],rx:.00145,rz:.00092,w:bones[2]},
   {p:[tx+.00062,.00005,tz],rx:.00130,rz:.00080,w:bones[2]},
  ]
  sweep(g,st,7,(sa,ca,u,pos)=>{
   let c=mixc(horn,col(pal.legLow),.22*(1-u))
   c=mixc(c,col('#5a4a3a'),u>.6?(u-.6)*.5:0)
   return mulc(c,1+(noise3(pos[0]*700,pos[1]*700,pos[2]*700,seed)-.5)*.14)
  },null,{caps:true})
 }
}

function buildDeer(male,pal,seed){
 const g=new Geo(),bones=[],idx={}
 const add=(name,parent,pos)=>{
  const b=new T.Bone();b.name=name;b.position.set(pos[0],pos[1],pos[2])
  if(parent!==null&&parent!==undefined)bones[idx[parent]].add(b)
  idx[name]=bones.length;bones.push(b);return idx[name]
 }
 add('root',null,[0,0,0])
 add('torso','root',[0,.026,0])
 add('neck0','torso',[.0180,.0330-.026,0])
 add('neck1','neck0',[.0052,.0052,0])
 add('neck2','neck1',[.0056,.0038,0])
 add('head','neck2',[.0044,.0022,0])
 add('jaw','head',[.0032,-.0022,0])
 add('earL','head',[.0004,.0028,-.0030])
 add('earR','head',[.0004,.0028,.0030])
 add('tail0','torso',[-.0245,.0322-.026,0])
 add('tail1','tail0',[-.0045,-.0010,0])
 const B=idx
 const S={}
 // 四条腿
 S.FL={front:true,side:-1,hip:[.0180,.0300,-.0060],j1:[.0172,.0186,-.0062],j2:[.0187,.0082,-.0061],foot:[.0181,0,-.0061]}
 S.FR={front:true,side:1,hip:[.0180,.0300,.0060],j1:[.0172,.0186,.0062],j2:[.0187,.0082,.0061],foot:[.0181,0,.0061]}
 S.HL={front:false,side:-1,hip:[-.0195,.0302,-.0066],j1:[-.0152,.0188,-.0072],j2:[-.0223,.0092,-.0068],foot:[-.0213,0,-.0068]}
 S.HR={front:false,side:1,hip:[-.0195,.0302,.0066],j1:[-.0152,.0188,.0072],j2:[-.0223,.0092,.0068],foot:[-.0213,0,.0068]}
 for(const key of ['FL','FR','HL','HR']){
  const d=S[key]
  const pre=key
  d.bones=[add(pre+'0','root',d.hip),add(pre+'1',pre+'0',[d.j1[0]-d.hip[0],d.j1[1]-d.hip[1],d.j1[2]-d.hip[2]]),add(pre+'2',pre+'1',[d.j2[0]-d.j1[0],d.j2[1]-d.j1[1],d.j2[2]-d.j1[2]])]
 }

 // ---------- 躯干 ----------
 const torsoSt=TORSO.map(([x,cy,top,bot,rz])=>({p:[x,cy,0],up:top,down:bot,rz,w:B.torso}))
 sweep(g,torsoSt,18,(sa,ca,u,pos)=>torsoColor(sa,ca,u,pos,pal,seed),null,{caps:true})
 addSpots(g,pal,seed,B.torso)

 // ---------- 颈部 ----------
 const neckStations=[
  {p:[.0172,.0312,0],rx:.0064,rz:.0058,w:B.neck0},
  {p:[.0190,.0342,0],rx:.0060,rz:.0054,w:B.neck0},
  {p:[.0210,.0368,0],rx:.0056,rz:.0050,w:[[B.neck0,.75],[B.neck1,.25]]},
  {p:[.0232,.0388,0],rx:.0052,rz:.0046,w:[[B.neck0,.35],[B.neck1,.65]]},
  {p:[.0254,.0404,0],rx:.0048,rz:.0042,w:[[B.neck1,.85],[B.neck2,.15]]},
  {p:[.0274,.0416,0],rx:.0044,rz:.0039,w:[[B.neck1,.45],[B.neck2,.55]]},
  {p:[.0294,.0428,0],rx:.0040,rz:.0037,w:B.neck2},
  {p:[.0312,.0437,0],rx:.0038,rz:.0035,w:B.neck2},
 ]
 if(male){for(const st of neckStations){st.rx*=1.07;st.rz*=1.06}}
 sweep(g,neckStations,12,(sa,ca,u,pos)=>{
  let c=col(pal.coat)
  const flankW=.25+.25*abs(ca)
  c=mixc(c,col(pal.flank),flankW*.45)
  // 背侧鬃毛色带
  c=mixc(c,col(pal.neckMane),smooth(.18,.92,sa)*(male?.72:.55))
  // 喉部浅色
  c=mixc(c,col(pal.belly),smooth(-.15,-.82,sa)*.78)
  const n=noise3(pos[0]*620,pos[1]*520,pos[2]*560,seed)
  return mulc(c,1+(n-.5)*.13)
 },null,{caps:true})

 // ---------- 头部 ----------
 // 头部各部件先以头骨关节点为局部原点建模，再平移到静置骨架位置
 g.off=[.0332,.0442,0]
 const HEAD=[
  [-.0024,.0000,.0032,.0032,.0030],
  [-.0006,.0005,.0043,.0036,.0040],
  [.0018,.0006,.0047,.0036,.0043],
  [.0042,.0003,.0044,.0032,.0039],
  [.0064,-.0001,.0036,.0027,.0032],
  [.0086,-.0005,.0029,.0023,.0026],
  [.0108,-.0008,.0025,.0020,.0023],
  [.0128,-.0010,.0022,.0018,.0021],
  [.0148,-.0011,.0020,.0016,.0019],
  [.0163,-.0012,.0016,.0013,.0016],
  [.0172,-.0013,.0009,.0007,.0009],
 ]
 const headSt=HEAD.map(([x,cy,top,bot,rz])=>({p:[x,cy,0],up:top,down:bot,rz,w:B.head}))
 sweep(g,headSt,14,(sa,ca,u,pos)=>{
  let c=col(pal.coat)
  c=mixc(c,col(pal.flank),.18*abs(ca))
  c=mixc(c,col(pal.dark),smooth(.35,.95,sa)*.42)
  c=mixc(c,col(pal.belly),smooth(-.2,-.85,sa)*.72)
  // 鼻梁和吻部颜色渐深
  c=mixc(c,col(pal.muzzle),smooth(.56,.9,u)*.7)
  c=mixc(c,col(pal.nose),smooth(.9,1,u)*.82)
  // 眼周略浅
  const ex=abs(pos[0]-.0056),ez=abs(pos[2])
  const eyeRing=(1-smooth(.0026,.0042,hypot(ex,pos[1]-.0006)))*smooth(.0018,.0032,ez)
  c=mixc(c,col(pal.belly),eyeRing*.28)
  const n=noise3(pos[0]*900,pos[1]*820,pos[2]*860,seed)
  return mulc(c,1+(n-.5)*.09)
 },null,{caps:true})

 // 鼻镜与鼻孔
 ellipsoid(g,.0171,-.00125,0,.00115,.00102,.00152,()=>col(pal.nose),B.head,10,5)
 for(const s of [-1,1])ellipsoid(g,.01795,-.00138,s*.00062,.00036,.00034,.00034,()=>col('#080605'),B.head,6,4)
 // 双眼（含眼睑与高光）
 for(const s of [-1,1]){
  ellipsoid(g,.0052,.00055,s*.00355,.00172,.00128,.00086,()=>col(pal.eyeRim),B.head,9,5)
  ellipsoid(g,.0057,.0006,s*.00402,.00138,.00112,.00092,()=>col(pal.eye),B.head,10,6)
  ellipsoid(g,.00615,.00102,s*.00482,.00034,.00030,.00022,()=>col('#fff8e8'),B.head,6,3)
  // 眉脊小隆起
  ellipsoid(g,.0046,.00215,s*.00325,.00165,.00062,.00110,()=>mulc(col(pal.dark),1.06),B.head,8,4)
 }

 // 下颌（咀嚼）
 const jawSt=[
  {p:[.0022,-.0024,0],rx:.0016,rz:.0020},
  {p:[.0050,-.0029,0],rx:.00155,rz:.0022},
  {p:[.0080,-.0033,0],rx:.0014,rz:.0019},
  {p:[.0110,-.00355,0],rx:.0012,rz:.00155},
  {p:[.0138,-.00365,0],rx:.00095,rz:.00115},
  {p:[.0153,-.00365,0],rx:.00062,rz:.00075},
 ].map(st=>({...st,w:B.jaw}))
 sweep(g,jawSt,10,(sa,ca,u,pos)=>{
  let c=col(pal.chin)
  c=mixc(c,col(pal.muzzle),smooth(.55,.95,u)*.5)
  c=mixc(c,col(pal.belly),smooth(.1,.8,sa)*.35)
  c=mixc(c,col(pal.nose),smooth(.9,1,u)*.55)
  const n=noise3(pos[0]*880,pos[1]*840,pos[2]*860,seed)
  return mulc(c,1+(n-.5)*.1)
 },null,{caps:true})
 // 口腔内部（张嘴时露出）
 ellipsoid(g,.0090,-.00255,0,.0047,.0011,.00155,()=>col(pal.mouth),B.head,8,4)

 // 双耳（叶片形，内耳浅色）
 for(const s of [-1,1]){
  const earBone=s>0?B.earR:B.earL
  const earPts=[
   [.0005,.0028,s*.0029],
   [-.0005,.0047,s*.0043],
   [-.0015,.0067,s*.0058],
   [-.0023,.0084,s*.0072],
   [-.0028,.0096,s*.0082],
   [-.0030,.0101,s*.0086],
  ]
  const earSt=earPts.map((p,i)=>{
   const w=[.0013,.0025,.0028,.0022,.0011,.00028][i]
   const th=[.00085,.00090,.00072,.00055,.00036,.00012][i]
   return {p,rx:w,rz:th,w:earBone}
  })
  sweep(g,earSt,10,(sa,ca,u,pos)=>{
   const inner=smooth(.05,-.55,ca)
   let c=mixc(col(pal.coat),col(pal.dark),smooth(.3,.95,sa)*.35)
   c=mixc(c,col(pal.earIn),inner*.85)
   c=mixc(c,col(pal.dark),smooth(.78,1,u)*.45)
   // 耳缘略深
   c=mixc(c,col(pal.dark),smooth(.35,.95,abs(sa))*.2)
   const n=noise3(pos[0]*900,pos[1]*780,pos[2]*820,seed+4)
   return mulc(c,1+(n-.5)*.1)
  },null,{caps:true})
 }

 // ---------- 枝杈鹿角（仅雄鹿） ----------
 if(male){
  const antCol=(sa,ca,u,pos,tipF)=>{
   let c=mixc(col(pal.antlerDark),col(pal.antler),smooth(.0,.45,u))
   c=mixc(c,col(pal.antlerTip),smooth(.55,1,u)*.7)
   const n=noise3(pos[0]*1100,pos[1]*900,pos[2]*1000,seed+9)
   return mulc(c,.9+(n-.5)*.2)
  }
  for(const s of [-1,1]){
   const jx=(hash(seed+s*7.1)-.5)*.0005,jy=(hash(seed+s*3.3)-.5)*.0004
   const beam=[
    [.0016,.0042,s*.0022,.00128],
    [.0009,.0062+jx,s*.0036,.00108],
    [-.0001,.0080+jx,s*.0052,.00092],
    [.0005,.0097+jy,s*.0068,.00072],
    [.0019,.0107+jy,s*.0078,.00050],
    [.0034,.0112+jy,s*.0081,.00026],
   ]
   const st=beam.map(([x,y,z,r])=>({p:[x,y,z],rx:r,rz:r,w:B.head}))
   sweep(g,st,7,(sa,ca,u,pos)=>antCol(sa,ca,u,pos),null,{caps:true})
   const branches=[
    [[.0008,.0057,s*.0033,.00080],[.0028,.0066,s*.0030,.00062],[.0046,.0073,s*.0027,.00042],[.0057,.0078,s*.0025,.00018]],
    [[.0000,.0075,s*.0048,.00072],[.0017,.0084,s*.0046,.00056],[.0031,.0092,s*.0043,.00038],[.0040,.0098,s*.0040,.00017]],
    [[-.0004,.0079,s*.0053,.00072],[-.0021,.0087,s*.0058,.00055],[-.0034,.0093,s*.0062,.00036],[-.0042,.0098,s*.0065,.00016]],
    [[.0007,.0094,s*.0064,.00058],[.0020,.0102,s*.0069,.00044],[.0030,.0108,s*.0072,.00028],[.0036,.0112,s*.0074,.00014]],
   ]
   for(const b of branches){
    const bs=b.map(([x,y,z,r])=>({p:[x,y,z],rx:r,rz:r,w:B.head}))
    sweep(g,bs,6,(sa,ca,u,pos)=>antCol(sa,ca,u,pos),null,{caps:true})
   }
   ellipsoid(g,.0016,.0042,s*.0022,.00165,.00125,.00145,()=>mulc(col(pal.dark),.9),B.head,8,4)
  }
 }

 g.off=[0,0,0]

 // ---------- 尾巴 ----------
 const tailSt=[
  [-.0242,.0320,0,.0035,.0031],
  [-.0266,.0314,0,.0036,.0030],
  [-.0292,.0302,0,.0031,.0026],
  [-.0314,.0284,0,.0023,.0020],
  [-.0328,.0264,0,.0013,.0012],
  [-.0335,.0248,0,.00036,.0004],
 ].map(([x,y,z,rx,rz],i)=>({p:[x,y,z],rx,rz,w:i<2?B.tail0:[[B.tail0,.25*(1-smooth(1,3,i))],[B.tail1,1-.25*(1-smooth(1,3,i))]]}))
 // 权重按站序号平滑
 tailSt.forEach((st,i)=>{
  const blend=smooth(1,3.2,i)
  st.w=[[B.tail0,1-blend],[B.tail1,blend]]
 })
 sweep(g,tailSt,10,(sa,ca,u,pos)=>{
  let c=mixc(col(pal.coat),col(pal.dark),smooth(-.2,.8,sa)*.35)
  // 尾下白毛
  c=mixc(c,col(pal.rump),smooth(.05,.85,sa)*.95)
  c=mixc(c,col(pal.dark),smooth(.6,1,u)*.3)
  return c
 },null,{caps:true})
 // 尾根白斑周围的短毛簇
 ellipsoid(g,-.0252,.0324,0,.0028,.0024,.0034,()=>col(pal.rump),B.tail0,8,5)

 // ---------- 四肢 ----------
 for(const key of ['FL','FR','HL','HR'])addLeg(g,S[key],pal,seed,key)

 const geo=g.build()
 return {geo,bones,B,S}
}

function headStations(HEAD){
 return HEAD.map(([x,cy,top,bot,rz])=>({p:[x,cy,0],up:top,down:bot,rz,w:null}))
}

// ---------------------------------------------------------------------------
// 材质与接触阴影（全局共享，控制绘制调用）
// ---------------------------------------------------------------------------
let SHARED_MAT=null
function herdMaterial(){
 if(!SHARED_MAT){
  SHARED_MAT=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:0,flatShading:false})
 }
 return SHARED_MAT
}
let SHADOW_MAT=null
function shadowMaterial(){
 if(!SHADOW_MAT){
  SHADOW_MAT=new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float r=length(p*vec2(.96,1.02));float a=pow(clamp(1.-r,0.,1.),1.35);gl_FragColor=vec4(.028,.036,.030,a*.59);}'
  })
 }
 return SHADOW_MAT
}
let SHADOW_GEO=null
function shadowGeo(){
 if(!SHADOW_GEO){
  const g=new T.PlaneGeometry(.070,.034,1,1)
  g.rotateX(-PI/2)
  SHADOW_GEO=g
 }
 return SHADOW_GEO
}

// ---------------------------------------------------------------------------
// 个体
// ---------------------------------------------------------------------------
const SPECS=[
 {male:true,palette:PAL_MALE,seed:11,home:[.028,.504],yaw:-.27,scale:.76,stepOff:.42,alertOff:12.75,chewOff:.4,lookOff:.7,roamX:.0085,roamZ:.0070},
 {male:false,palette:PAL_DOE1,seed:29,home:[.011,.454],yaw:2.77,scale:.645,stepOff:1.02,alertOff:4.95,chewOff:2.2,lookOff:2.6,roamX:.0080,roamZ:.0070},
 {male:false,palette:PAL_DOE2,seed:47,home:[.088,.525],yaw:-.77,scale:.70,stepOff:.74,alertOff:.32,chewOff:4.1,lookOff:4.4,roamX:.0080,roamZ:.0075},
]
const CLEAR_BOUNDS={x0:-.045,x1:.120,y0:.425,y1:.540}
const FOREST_HOMES=[[.151,.782],[.171,.794],[.137,.797]]
const SPRING={lon:-.069,lat:.587,r:.034,standLon:0,standLat:.58,minWater:14}
const SPRING_YAW=atan2(.008,-.066)
const SPRING_OUT=1.9,SPRING_DRINK=3.9,SPRING_BACK=1.9

const STEP_PERIOD=4.9,MOVE_GAP=1.55,MOVE_DUR=1.30
const PERIOD=13.8

function wrapPulse(ph,c,w,per){
 let d=abs(ph-c);d=min(d,per-d)
 return 1-smooth(w*.45,w,d)
}
function resetSkeleton(rig){
 for(const b of rig.bones){b.rotation.set(0,0,0);b.position.copy(b.userData.rest||b.position);b.scale.set(1,1,1)}
}

function makeRig(spec){
 const built=buildDeer(spec.male,spec.palette,spec.seed)
 const mesh=new T.SkinnedMesh(built.geo,herdMaterial())
 mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false
 const rootBone=built.bones[0]
 for(const b of built.bones)b.userData={pos:b.position.clone()}
 mesh.add(rootBone)
 mesh.updateMatrixWorld(true)
 const skel=new T.Skeleton(built.bones)
 mesh.bind(skel)
 const group=new T.Group()
 group.add(mesh)
 group.matrixAutoUpdate=false
 const shadow=new T.Mesh(shadowGeo(),shadowMaterial())
 shadow.position.set(-.002,.00125,0)
 shadow.renderOrder=2
 shadow.frustumCulled=false
 group.add(shadow)
 const B=built.B
 // 每条腿的二维静置参数
 for(const key of ['FL','FR','HL','HR']){
  const d=built.S[key]
  const v0=[d.j1[0]-d.hip[0],d.j1[1]-d.hip[1]]
  const v1=[d.j2[0]-d.j1[0],d.j2[1]-d.j1[1]]
  const v2=[d.foot[0]-d.j2[0],d.foot[1]-d.j2[1]]
  d.a0=atan2(v0[1],v0[0]);d.a1=atan2(v1[1],v1[0]);d.a2=atan2(v2[1],v2[0])
  d.L0=hypot(v0[0],v0[1]);d.L1=hypot(v1[0],v1[1]);d.L2=hypot(v2[0],v2[1])
  d.bend=d.front?-1:1
  d.restX=d.foot[0];d.restZ=d.foot[2]
 }
 return {
  spec,group,mesh,bones:built.bones,B,S:built.S,
  torso:built.bones[B.torso],neck0:built.bones[B.neck0],neck1:built.bones[B.neck1],neck2:built.bones[B.neck2],head:built.bones[B.head],jaw:built.bones[B.jaw],
  earL:built.bones[B.earL],earR:built.bones[B.earR],tail0:built.bones[B.tail0],tail1:built.bones[B.tail1],
  init:false,retreat:0,lon:spec.home[0],lat:spec.home[1],yaw:spec.yaw,baseYaw:spec.yaw,
  avoidX:0,avoidZ:0,pushYaw:0,avoidGait:0,gaitSeed:0,prevLon:spec.home[0],prevLat:spec.home[1],
  trip:null,tripNext:null,tripCount:0,tripGait:0,tripWalk:0,drinkS:0,shakeS:0,
 }
}

function solveLeg(d,b0,b1,b2,tfx,tfy,lean){
 const hip=d.hip,L0=d.L0,L1=d.L1,L2=d.L2
 const dir2=d.a2+lean
 const j2x=tfx-L2*cos(dir2),j2y=tfy-L2*sin(dir2)
 let dx=j2x-hip[0],dy=j2y-hip[1]
 let dist=hypot(dx,dy)
 const mn=abs(L0-L1)+.00012,mx=L0+L1-.00003
 if(dist<mn){const k=mn/(dist||1e-6);dx*=k;dy*=k;dist=mn}
 if(dist>mx){const k=mx/(dist||1e-6);dx*=k;dy*=k;dist=mx}
 const base=atan2(dy,dx)
 const cosA=clamp((L0*L0+dist*dist-L1*L1)/(2*L0*dist),-1,1)
 const A=acos(cosA)
 const angJ1=base+d.bend*A
 const j1x=hip[0]+L0*cos(angJ1),j1y=hip[1]+L0*sin(angJ1)
 const ang2=atan2(j2y-j1y,j2x-j1x)
 const t0=angJ1-d.a0
 const t1=ang2-d.a1-t0
 const t2=dir2-d.a2-t0-t1
 b0.rotation.z=t0;b1.rotation.z=t1;b2.rotation.z=t2
}

export function createWildHerd(root,basis){
 const mat=herdMaterial()
 const herd=SPECS.map((spec,i)=>{
  const rig=makeRig(spec)
  root.add(rig.group)
  rig.zoneHome=spec.home.slice()
  rig.forestHome=FOREST_HOMES[i]
  rig.identityIndex=i
  rig.group.visible=false
  return rig
 })
 const rotM=new T.Matrix4(),sclM=new T.Matrix4(),tmpM=new T.Matrix4()
 let lastT=null,wasVisible=false
 let springActor=0,bestSpring=Infinity
 for(let i=0;i<herd.length;i++){
  const h=herd[i].zoneHome,d=hypot(h[0]-SPRING.standLon,h[1]-SPRING.standLat)
  if(d<bestSpring){bestSpring=d;springActor=i}
 }

 function applyAnchor(rig,lon,lat,yaw){
  rotM.makeRotationY(yaw)
  sclM.makeScale(rig.spec.scale,rig.spec.scale,rig.spec.scale)
  rig.group.matrix.copy(basis(lon,lat,1.009)).multiply(rotM).multiply(sclM)
  rig.group.matrixWorldNeedsUpdate=true
 }

 function stepGoal(rig,n,retreat){
  const s=rig.spec
  const rx=lerp(s.roamX,.011,retreat),rz=lerp(s.roamZ,.009,retreat)
  const hx=(hash(s.seed*91.7+n*17.31+3.7)*2-1)*rx
  const hz=(hash(s.seed*53.3+n*29.17+9.1)*2-1)*rz
  return [hx,hz]
 }

 return function update(t,time,levelArg){
  const now=Number.isFinite(time)?time:0
  const level=t&&typeof t.level==='number'?t.level:(typeof levelArg==='number'?levelArg:0)
  const society=!!(t&&t.society)
  let dt=0
  if(lastT===null||now<lastT-1e-5){dt=0;for(const rig of herd){rig.init=false;rig.avoidX=0;rig.avoidZ=0;rig.avoidGait=0;rig.trip=null;rig.tripNext=null;rig.tripGait=0;rig.tripWalk=0;rig.drinkS=0;rig.shakeS=0}}
  else dt=clamp(now-lastT,0,.1)
  lastT=now
  const wantRetreat=society&&level>=1?1:0
  const visible=level<2
  if(!visible){
   for(const rig of herd){rig.group.visible=false;rig.prevLon=rig.lon;rig.prevLat=rig.lat;rig.trip=null;rig.drinkS=0;rig.shakeS=0}
   wasVisible=false
   return
  }
  const field=(t&&t.field&&typeof t.field==='object')?t.field:null
  const water=field&&Number.isFinite(field.water)?field.water:0
  const dry=!!(t&&t.season&&t.season.id==='dry')
  const springOK=!!field&&level===0&&water>SPRING.minWater
  const people=(t&&Array.isArray(t.people))?t.people:[]
  const cosLatCache={}
  for(let rigIdx=0;rigIdx<herd.length;rigIdx++){
   const rig=herd[rigIdx]
   const s=rig.spec
   rig.group.visible=true
   if(!rig.init){
    rig.init=true;rig.retreat=wantRetreat
    rig.baseYaw=s.yaw
    const cl=rig.zoneHome,fo=rig.forestHome
    rig.lon=lerp(cl[0],fo[0],rig.retreat);rig.lat=lerp(cl[1],fo[1],rig.retreat)
    rig.prevLon=rig.lon;rig.prevLat=rig.lat
    rig.yaw=s.yaw;rig.alertS=0;rig.walkS=0
   }
   const eK=dt>0?1-Math.exp(-dt*1.5):0
   rig.retreat+=(wantRetreat-rig.retreat)*eK
   const ret=rig.retreat
   const cl=rig.zoneHome,fo=rig.forestHome
   const baseLon=lerp(cl[0],fo[0],ret),baseLat=lerp(cl[1],fo[1],ret)
   const cosB=max(.2,cos(baseLat))

   // 定时小步移动 + 停顿吃草
   const ts=now+s.stepOff
   const n=floor(ts/STEP_PERIOD)
   const tl=ts-n*STEP_PERIOD
   const prevG=stepGoal(rig,n-1,ret),nextG=stepGoal(rig,n,ret)
   const pM=clamp((tl-MOVE_GAP)/MOVE_DUR,0,1)
   const pSm=pM*pM*(3-2*pM)
   const roamX=lerp(prevG[0],nextG[0],pSm),roamZ=lerp(prevG[1],nextG[1],pSm)
   const roamWalk=(tl>MOVE_GAP&&tl<MOVE_GAP+MOVE_DUR)?sin(PI*pM):0

   // 居民接近时的轻微避让
   const latNow=rig.lat
   let pushX=0,pushZ=0,spook=0
   for(let i=0;i<people.length;i++){
    const p=people[i];if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue
    const dx=(p.x-rig.lon)*cos(latNow),dz=-(p.y-rig.lat)
    const dist=hypot(dx,dz)
    if(dist<.062){
     if(dist<1e-4){pushX+=(hash(s.seed+i*3.1)-.5)*.02;pushZ+=(hash(s.seed+i*7.3)-.5)*.02;spook=1}
     else{
      const w=1-dist/.062
      const k=w*w*(.011+w*.004)
      pushX-=dx/dist*k;pushZ-=dz/dist*k
      spook=max(spook,min(1,w*1.25))
     }
    }
   }
   const oldAX=rig.avoidX,oldAZ=rig.avoidZ
   if(dt>0){
    const k=1-Math.exp(-dt*2.7)
    rig.avoidX+=(pushX-rig.avoidX)*k
    rig.avoidZ+=(pushZ-rig.avoidZ)*k
   }
   const newAX=rig.avoidX,newAZ=rig.avoidZ
   const pushLen=hypot(newAX,newAZ)
   let avoidSpeed=0
   if(dt>1e-5)avoidSpeed=hypot(newAX-oldAX,newAZ-oldAZ)/dt
   const avoidWalk=clamp(avoidSpeed*55,0,1)*clamp(pushLen/.0015,0,1)
   if(dt>0&&(avoidWalk>.02||pushLen>.001)){
    rig.avoidGait+=dt*TAU*1.25*(.55+.45*avoidWalk)
   }
   if(pushLen>.0005)rig.pushYaw=atan2(-newAZ,newAX)

   // 石泉饮水行程（只作用于靠泉的一只鹿，模拟状态只读）
   const isActor=rigIdx===springActor
   if(isActor){
    if(!field){rig.trip=null;rig.tripNext=null;rig.tripGait=0;rig.tripWalk=0;rig.drinkS=0;rig.shakeS=0}
    if(rig.tripNext==null&&field)rig.tripNext=now+(dry?1.2:3.0+hash(s.seed*3.7+2.1)*4.0)
    if(rig.trip&&!springOK&&rig.trip.phase!=='back')rig.trip.phase='back'
    if(springOK&&!rig.trip&&now>=rig.tripNext){
     rig.trip={phase:'out',u:0,timer:0};rig.tripCount++
    }
    const q=rig.trip
    if(q&&dt>0){
     if(q.phase==='out'){
      q.u=min(1,q.u+dt/SPRING_OUT)
      if(q.u>=1){q.phase='drink';q.timer=0}
     }else if(q.phase==='drink'){
      q.timer+=dt
      if(!springOK||q.timer>=SPRING_DRINK)q.phase='back'
     }
     if(q.phase==='back'){
      q.u=max(0,q.u-dt/SPRING_BACK)
      if(q.u<=0){
       rig.trip=null
       const h=hash(s.seed*5.3+rig.tripCount*2.17+now*.07)
       rig.tripNext=now+(dry?.6+h*1.2:1.0+h*4.0)
      }
     }
    }
    let drinkTarget=0,shakeTarget=0
    const qt=rig.trip
    if(qt&&qt.phase==='drink'&&springOK){
     drinkTarget=1
     const tt=qt.timer
     shakeTarget=smooth(SPRING_DRINK-1.5,SPRING_DRINK-1.0,tt)*(1-smooth(SPRING_DRINK-.55,SPRING_DRINK-.15,tt))
    }
    if(dt>0){
     rig.drinkS+=(drinkTarget-rig.drinkS)*(1-Math.exp(-dt*4.2))
     rig.shakeS+=(shakeTarget-rig.shakeS)*(1-Math.exp(-dt*9))
    }
   }
   const trip=isActor?rig.trip:null
   const tripW=trip?smooth(0,1,trip.u):0

   // 合成位置并限制在空地/山林范围
   let offX=roamX+newAX,offZ=roamZ+newAZ
   let lon=baseLon+offX/cosB,lat=baseLat-offZ
   const x0=lerp(CLEAR_BOUNDS.x0,.128,ret),x1=lerp(CLEAR_BOUNDS.x1,.180,ret)
   const y0=lerp(CLEAR_BOUNDS.y0,.770,ret),y1=lerp(CLEAR_BOUNDS.y1,.810,ret)
   lon=clamp(lon,x0,x1);lat=clamp(lat,y0,y1)
   if(tripW>0){
    const sLon=clamp(SPRING.standLon+newAX/cosB,-.008,.016)
    const sLat=clamp(SPRING.standLat-newAZ,.569,.589)
    lon=lerp(lon,sLon,tripW);lat=lerp(lat,sLat,tripW)
   }
   rig.prevLon=rig.lon;rig.prevLat=rig.lat
   rig.lon=lon;rig.lat=lat
   const movedX=(lon-rig.prevLon)*cos(lat),movedZ=-(lat-rig.prevLat)
   const stepDist=hypot(movedX,movedZ)
   const moveSpeed=dt>1e-5?stepDist/dt:0
   if(isActor){
    const travelTarget=trip&&trip.phase!=='drink'?clamp((moveSpeed-.0004)/.014,0,1):0
    if(dt>0){
     rig.tripWalk+=(travelTarget-rig.tripWalk)*(1-Math.exp(-dt*9))
     if(travelTarget>.02&&stepDist>1e-6)rig.tripGait+=stepDist*620
    }
   }
   const travelWalk=isActor?rig.tripWalk:0
   const animRoamWalk=isActor?roamWalk*(1-tripW*.95):roamWalk
   const animAvoidWalk=isActor?avoidWalk*(1-tripW*.65):avoidWalk

   // 朝向：基向 + 缓慢摆头 + 移动方向 + 避让方向
   let targetYaw=rig.baseYaw+.10*sin(now*.13+s.lookOff)
   if(roamWalk>.02){
    const dgx=nextG[0]-prevG[0],dgz=nextG[1]-prevG[1]
    if(hypot(dgx,dgz)>.0005){
     const my=atan2(-dgz,dgx)
     targetYaw+=wrapAngle(my-rig.baseYaw)*.72*roamWalk
    }
   }
   if(pushLen>.0005&&avoidWalk>.02){
    targetYaw+=wrapAngle(rig.pushYaw-rig.baseYaw)*.48*avoidWalk
   }
   if(isActor&&trip){
    if(trip.phase==='drink'&&springOK){
     targetYaw=lerp(targetYaw,SPRING_YAW,clamp(rig.drinkS*1.15,0,1))
    }else if(stepDist>1e-7&&moveSpeed>.0008){
     const my=atan2(-movedZ,movedX)
     targetYaw=lerp(targetYaw,my,clamp(smooth(.0006,.005,moveSpeed)*tripW,0,1))
    }
   }
   if(dt>0){
    const ky=1-Math.exp(-dt*3.0)
    rig.yaw+=wrapAngle(targetYaw-rig.yaw)*ky
   }else if(!rig.yawInit){rig.yaw=targetYaw}
   rig.yawInit=true
   applyAnchor(rig,lon,lat,rig.yaw)

   // ---- 神态周期 ----
   let ph=((now+s.alertOff)%PERIOD+PERIOD)%PERIOD
   let alertCycle=max(wrapPulse(ph,0,2.55,PERIOD),wrapPulse(ph,7.4,1.15,PERIOD)*.92)
   alertCycle=max(alertCycle,wrapPulse(ph,4.0,.62,PERIOD)*.55)
   let alert=clamp(alertCycle+spook*1.05+avoidWalk*.35,0,1)
   alert=max(alert,animRoamWalk*.28)
   alert=clamp(alert,0,1)
   if(isActor&&rig.drinkS>0)alert*=1-rig.drinkS*.45*(1-clamp(spook,0,1))
   if(!rig.alertInit){rig.alertS=alert;rig.alertInit=true}
   rig.alertS+=(alert-rig.alertS)*(dt>0?1-Math.exp(-dt*7):0)
   const al=rig.alertS
   const gr=1-al

   // 呼吸与身体重心
   const breath=.00034*sin(now*1.55+s.lookOff*1.3)+.00016*sin(now*.61+s.chewOff)
   rig.torso.position.y=.026+breath-.00045*gr+.00040*sin(rig.avoidGait*2)*animAvoidWalk+.00035*sin(rig.tripGait*2)*travelWalk
   const bobX=.018*sin(rig.avoidGait*2+.5)*animAvoidWalk+.010*sin(pSm*TAU*2.3)*animRoamWalk+.012*sin(rig.tripGait*2)*travelWalk
   rig.torso.rotation.x=.020*sin(now*.41+s.lookOff)+.014*sin(rig.avoidGait)*animAvoidWalk
   rig.torso.rotation.z=-.024*gr+.012*sin(now*.52+s.chewOff)*gr+bobX*.5-.026*rig.drinkS*(1-spook*.7)
   rig.torso.rotation.y=.030*sin(now*.33+s.lookOff)*(.4+.6*al)*al

   // 颈部与头部
   const lookWave=.44*sin(now*.53+s.lookOff)+.20*sin(now*.27+s.lookOff*1.7)
   let look=al*lookWave
   if(pushLen>.0005)look+=clamp(wrapAngle(rig.pushYaw-rig.yaw),-.7,.7)*spook*.62
   look=clamp(look,-.75,.75)
   const sipT=(isActor&&rig.trip&&rig.trip.phase==='drink')?rig.trip.timer:0
   const drinkW=clamp(rig.drinkS*(1-clamp(spook,0,1)*.75),0,1)
   const shakeW=clamp(rig.shakeS*drinkW,0,1)
   const sip=sin(sipT*TAU*1.25)
   const baseN0=lerp(-1.15,.13,al)+.030*sin(now*.9+s.lookOff)*al
   const baseN1=lerp(-.44,.08,al)+.022*sin(now*1.1+s.chewOff)*al
   const baseN2=lerp(-.11,.03,al)+.016*sin(now*1.3+s.lookOff)*al
   const n0z=lerp(baseN0,-.96-.018*sip,drinkW)+.035*shakeW
   const n1z=lerp(baseN1,-.32-.012*sip,drinkW)+.025*shakeW
   const n2z=lerp(baseN2,0-.008*sip,drinkW)+.020*shakeW
   const shakeOsc=sin(sipT*TAU*3.9)
   const chewPh=now*TAU*2.15+s.chewOff
   const chewPulse=.5+.5*sin(chewPh)
   const chewAmp=(gr*.082+al*.020*(.5+.5*sin(now*.37+s.chewOff)))*(1-drinkW)
   const headNod=.018*sin(now*TAU*2.15*.5+s.chewOff)*gr+.020*sin(now*.8+s.lookOff)*al
   rig.neck0.rotation.set(.015*sin(now*.37+s.lookOff),look*.12+shakeW*.05*shakeOsc,n0z)
   rig.neck1.rotation.set(0,look*.22+shakeW*.12*shakeOsc,n1z)
   rig.neck2.rotation.set(0,look*.30+shakeW*.18*shakeOsc,n2z)
   rig.head.rotation.set(al*.045*sin(now*.41+s.lookOff)+gr*.035*sin(now*.6+s.chewOff)+drinkW*.035*sip,look*.45+shakeW*.38*shakeOsc,lerp(lerp(.34,-.17,al)+headNod,.25+.016*sip,drinkW)+shakeW*.10*sin(sipT*TAU*3.9+.7))
   rig.jaw.rotation.set(0,.028*gr*sin(chewPh*.5+1.2),-chewAmp*chewPulse-drinkW*.05*(.5+.5*sin(sipT*TAU*2.5)))
   // 耳朵：警觉竖起前倾，吃草时放松外张并偶尔抖动
   const flickBase=now*4.3+s.lookOff*3.1
   const flickR=pow(max(0,sin(flickBase)),10),flickL=pow(max(0,sin(flickBase+1.9)),10)
   for(const side of [-1,1]){
    const ear=side>0?rig.earR:rig.earL
    const flick=side>0?flickR:flickL
    const perk=lerp(.16,.42,al)
    ear.rotation.x=-side*(perk*.45- gr*.05)+ (flick*.28-.05)*.8 + .04*sin(now*1.7+s.lookOff+side)+shakeW*.10*shakeOsc
    ear.rotation.z=lerp(.28,.05,al)*-side + flick*.16 + .06*sin(now*1.1+s.chewOff+side*1.4)+drinkW*.10*side+shakeW*.16*side*shakeOsc
    ear.rotation.y=.10*sin(now*.9+s.lookOff+side*.8)+flick*.12*side+shakeW*.12*shakeOsc
   }
   // 尾巴
   const swish=sin(now*1.7+s.lookOff)+.35*sin(now*3.1+s.lookOff*2)
   rig.tail0.rotation.set(.08*sin(now*1.3+s.chewOff),.32*swish*(.45+.55*gr),-.22*al-.06*gr+.06*sin(now*2.2+s.lookOff))
   rig.tail1.rotation.set(0,.30*sin(now*1.7+s.lookOff-.8)*(.45+.55*gr),.06*sin(now*2.2+s.lookOff-.5))

   // 四肢：Z 字形步态 + 两段 IK（蹄底贴地）
   const strideRoam=pSm*TAU*1.32
   const strideAvoid=rig.avoidGait
   const strideTravel=rig.tripGait
   const A=.0036,H=.0048
   const legKeys=['FL','FR','HL','HR']
   for(let li=0;li<4;li++){
    const key=legKeys[li],d=rig.S[key],side=d.side
    const phaseOff=d.front?(side>0?.74:.24):(side>0?.49:-.01)
    const rphi=strideRoam+phaseOff*TAU
    const aphi=strideAvoid+phaseOff*TAU
    const tphi=strideTravel+phaseOff*TAU
    let stanceX=0,stanceZ=0
    if(d.front){stanceX=.0019*gr;stanceZ=side*.0015*gr}
    else{stanceX=-.0010*gr;stanceZ=side*.0009*gr}
    const dxWalk=animRoamWalk*A*cos(rphi)+animAvoidWalk*A*cos(aphi)+travelWalk*A*cos(tphi)
    let lift=animRoamWalk*H*max(0,-sin(rphi))+animAvoidWalk*H*max(0,-sin(aphi))+travelWalk*H*max(0,-sin(tphi))
    lift=clamp(lift,0,H*.95)
    const tx=d.restX+stanceX+dxWalk
    const ty=lift
    const liftRatio=lift/H
    const lean=d.front?-.30*liftRatio:.16*liftRatio
    solveLeg(d,rig.bones[d.bones[0]],rig.bones[d.bones[1]],rig.bones[d.bones[2]],tx,ty,lean)
   }
  }
 }
}
