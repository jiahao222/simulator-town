// wildCamp.js — 旧石器时代第一幕：无人荒野、天然岩洞、岩画与简陋挡风窝
// 仅使用 Three.js 顶点色合并几何体；旧存档（无 t.society）或 level>=1 全部隐藏。
import * as T from 'three'
import {pine,birch} from './wilderness.js'

const {sin,cos,sqrt,abs,PI,floor,min,max,atan2}=Math, TAU=PI*2
const Y=[0,1,0], Z=[0,0,1]
const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const vlen=a=>sqrt(dot(a,a))
const norm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const clamp=(v,a,b)=>v<a?a:v>b?b:v
const lerp=(a,b,t)=>a+(b-a)*t

const _pal=new Map()
function C(hex, f=1){
 let a=_pal.get(hex)
 if(!a){const c=new T.Color(hex);a=[c.r,c.g,c.b];_pal.set(hex,a)}
 return f===1?a:[a[0]*f,a[1]*f,a[2]*f]
}
const shade=(c,f)=>[c[0]*f,c[1]*f,c[2]*f]
const mix3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
const tint3=(c,t)=>[clamp(c[0]*t[0],0,1),clamp(c[1]*t[1],0,1),clamp(c[2]*t[2],0,1)]

function h2(x,y){
 let n=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)
 n=Math.imul(n^(n>>>13),1274126177)
 return ((n^(n>>>16))>>>0)/4294967296
}
function vnoise(x,y){
 const ix=floor(x), iy=floor(y), fx=x-ix, fy=y-iy
 const ux=fx*fx*(3-2*fx), uy=fy*fy*(3-2*fy)
 const a=h2(ix,iy), b=h2(ix+1,iy), c=h2(ix,iy+1), d=h2(ix+1,iy+1)
 return lerp(lerp(a,b,ux),lerp(c,d,ux),uy)
}
function rng(seed){
 let s=(seed>>>0)||1
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}

// 岩层 / 苔藓 / 赭石 / 枯草 色板
const ROCK_PAL=['#6b655b','#7c7364','#8e8371','#5a5750','#9a8d78','#4f4e49','#766b5a','#877e6d','#665f54','#938772','#70695d','#817562']
const MOSS_PAL=['#485a32','#59693b','#69783f','#3a4b2b','#7c8451','#52613b']
const BARK_PAL=['#4b382a','#5a4333','#3f3024','#634a37','#54402f','#6a503b']
const DRY_PAL=['#8d7a46','#a38d52','#746537','#b29b60','#685831','#97864d']
const GRASS_GREEN=['#475a32','#5a6c3c','#6c7d44','#394a2d','#7c8851','#516339']
const GRASS_DRY=['#796e42','#918451','#665e37','#a2935d','#595232']
const CUTWOOD=['#bd9563','#a67f51','#8b6844','#d0ac7c']
const OCHRE=['#ad4b28','#c15e30','#984022','#ca6d38']
const GRANITE_COOL=['#46545e','#566570','#6c7c85','#3b4852','#7e8c92','#50606a','#61707a','#43515a']
const MOSS_COOL=['#3f5545','#4d6550','#5b7357','#36493d','#687c5d']
const HEATHER_PAL=['#6b4a7c','#845a95','#5c3f6d','#9a6fa7','#4b365a','#7a5390']
const HEATHER_LEAF=['#3c4b3b','#4b5b46','#5c6b50','#344237']

const TARGET=[-.14,.42], CAVE=[-.312,.46], CAVE_YAW=.16, SHELTER=[-.15,.55]

// ---------------------------------------------------------------------------
// 顶点色合并器
// ---------------------------------------------------------------------------
class Batch{
 constructor(basis){
  this.basis=basis; this.p=[]; this.c=[]; this.m=new T.Matrix4(); this.anchor=this.m
 }
 at(lon,lat,yaw=0,ox=0,oy=0,oz=0,s=1){
  this.m.copy(this.basis(lon,lat,1.009))
  if(yaw)this.m.multiply(new T.Matrix4().makeRotationY(yaw))
  if(ox||oy||oz)this.m.multiply(new T.Matrix4().makeTranslation(ox,oy,oz))
  if(s!==1)this.m.multiply(new T.Matrix4().makeScale(s,s,s))
  return this
 }
 v(p,col){
  const e=this.m.elements,x=p[0],y=p[1],z=p[2]
  this.p.push(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14])
  this.c.push(col[0],col[1],col[2])
 }
 tri(a,b,c,ca,cb=ca,cc=ca,hint=Y){
  const n=cross(sub(b,a),sub(c,a))
  if(dot(n,hint)<0){const t=b;b=c;c=t;const tc=cb;cb=cc;cc=tc}
  this.v(a,ca);this.v(b,cb);this.v(c,cc)
 }
 quad(a,b,c,d,ca,cb=ca,cc=ca,cd=ca,hint=Y){
  this.tri(a,b,c,ca,cb,cc,hint)
  this.tri(a,c,d,ca,cc,cd,hint)
 }
 make(parent,material,name,cast=true,receive=true){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const mesh=new T.Mesh(geo,material)
  mesh.name=name
  mesh.castShadow=cast; mesh.receiveShadow=receive
  mesh.visible=false
  parent.add(mesh)
  return mesh
 }
}

// ---------------------------------------------------------------------------
// 基础几何函数
// ---------------------------------------------------------------------------
function rod(bt,a,b,r0,r1,sides,c0,c1,opt={}){
 const axis=sub(b,a),L=vlen(axis)
 if(L<1e-7)return
 const az=mul(axis,1/L)
 const ref=abs(az[1])>.92?Z:Y
 const u=norm(cross(ref,az)),v=cross(az,u)
 const rings=opt.rings||1
 const rp=[],rc=[]
 for(let r=0;r<=rings;r++){
  const t=r/rings, cen=add(a,axis,t), rr=lerp(r0,r1,t)
  const col=mix3(c0,c1,t)
  const rowP=[],rowC=[]
  for(let k=0;k<sides;k++){
   const ang=TAU*k/sides+(opt.phase||0)
   const radial=add(mul(u,cos(ang)),mul(v,sin(ang)))
   const j=opt.jitter?1+(h2(r*31+k*17,(opt.seed||1)*7)-.5)*opt.jitter:1
   rowP.push(add(cen,radial,rr*j))
   rowC.push(shade(col,.84+.28*h2(k*13+r*5,(opt.seed||3)*11)))
  }
  rp.push(rowP); rc.push(rowC)
 }
 for(let r=0;r<rings;r++)for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  const ang=TAU*(k+.5)/sides+(opt.phase||0)
  const hint=add(mul(u,cos(ang)),mul(v,sin(ang)))
  bt.quad(rp[r][k],rp[r][k2],rp[r+1][k2],rp[r+1][k],rc[r][k],rc[r][k2],rc[r+1][k2],rc[r+1][k],hint)
 }
 if(opt.caps){
  const cA=mix3(c0,C('#2b2118'),.2),cB=mix3(c1,C('#2b2118'),.2)
  for(let k=1;k<sides-1;k++){
   bt.tri(a,rp[0][k],rp[0][k+1],cA,rc[0][k],rc[0][k+1],mul(az,-1))
   bt.tri(b,rp[rings][k+1],rp[rings][k],cB,rc[rings][k+1],rc[rings][k],az)
  }
 }
}

function rockChunk(bt,cx,cy,cz,sx,sy,sz,col,seed,opt={}){
 const sides=opt.sides||6, yaw=opt.yaw||0, mossAmt=opt.moss||0, tint=opt.tint
 const base=tint?tint3(col,tint):col
 const cs=cos(yaw), sn=sin(yaw)
 const rot=(x,z)=>[x*cs-z*sn,x*sn+z*cs]
 const levels=[[-.72,.72],[-.18,1.02],[.44,.68]]
 const ringPts=[],ringCols=[]
 for(let r=0;r<levels.length;r++){
  const rowP=[],rowC=[]
  for(let k=0;k<sides;k++){
   const ang=TAU*k/sides+h2(seed+k*7,r*11+3)*.36
   const jr=.84+.32*h2(seed+k*13+r*5,r*17+9)
   const rx=sx*levels[r][1]*jr, rz=sz*levels[r][1]*jr
   const lx=cos(ang)*rx, lz=sin(ang)*rz
   const rr=rot(lx,lz)
   const yy=sy*levels[r][0]+sy*.14*(h2(seed+k*19,r*23)-.5)
   rowP.push([cx+rr[0],cy+yy,cz+rr[1]])
   let c=shade(base,.76+.38*h2(seed+k*29+r*7,r*31+k))
   if(mossAmt>0&&r>=1){
    const mn=vnoise(lx*90+seed*.13,lz*90-seed*.07)
    if(mn>.5){const mp=opt.mossCols?opt.mossCols[(seed+k+r)%opt.mossCols.length]:MOSS_PAL[(seed+k+r)%MOSS_PAL.length];c=mix3(c,C(mp),clamp((mn-.5)*3.2,0,1)*mossAmt)}
   }
   rowC.push(c)
  }
  ringPts.push(rowP);ringCols.push(rowC)
 }
 const toff=rot(sx*.08,sy*.05)
 const top=[cx+toff[0],cy+sy*1.02,cz+toff[1]]
 const bot=[cx-toff[0],cy-sy*.92,cz-toff[1]]
 const cTop=shade(base,1.04), cBot=shade(base,.58)
 for(let k=0;k<sides;k++){
  const k2=(k+1)%sides
  const hint=[ringPts[2][k][0]-cx,ringPts[2][k][1]-cy,ringPts[2][k][2]-cz]
  bt.tri(top,ringPts[2][k],ringPts[2][k2],cTop,ringCols[2][k],ringCols[2][k2],hint)
  for(let r=0;r<2;r++){
   const h0=[(ringPts[r][k][0]+ringPts[r][k2][0])*.5-cx,(ringPts[r][k][1]+ringPts[r][k2][1])*.5-cy,(ringPts[r][k][2]+ringPts[r][k2][2])*.5-cz]
   bt.quad(ringPts[r][k],ringPts[r][k2],ringPts[r+1][k2],ringPts[r+1][k],ringCols[r][k],ringCols[r][k2],ringCols[r+1][k2],ringCols[r+1][k],h0)
  }
  const hb=[ringPts[0][k][0]-cx,ringPts[0][k][1]-cy,ringPts[0][k][2]-cz]
  bt.tri(bot,ringPts[0][k2],ringPts[0][k],cBot,ringCols[0][k2],ringCols[0][k],hb)
 }
}

function octa(bt,c,r,col,seed){
 const ax=[[r,0,0],[-r,0,0],[0,r*.82,0],[0,-r*.82,0],[0,0,r],[0,0,-r]]
 const pts=ax.map(o=>[c[0]+o[0],c[1]+o[1],c[2]+o[2]])
 const cols=[
  shade(col,.86+.25*h2(seed,1)),shade(col,.78+.2*h2(seed,2)),shade(col,1.05+.15*h2(seed,3)),
  shade(col,.62+.18*h2(seed,4)),shade(col,.92+.2*h2(seed,5)),shade(col,.8+.15*h2(seed,6))
 ]
 const faces=[[0,2,4],[2,1,4],[1,3,4],[3,0,4],[2,0,5],[1,2,5],[3,1,5],[0,3,5]]
 for(const [a,b,d] of faces)bt.tri(pts[a],pts[b],pts[d],cols[a],cols[b],cols[d],sub(add(add(pts[a],pts[b]),pts[d]),c))
}

function mossPatch(bt,cx,cz,rx,rz,seed,y=0.0008){
 const n=11, pts=[], cols=[]
 const base=C(MOSS_PAL[seed%MOSS_PAL.length])
 for(let k=0;k<n;k++){
  const a=TAU*k/n
  const rr=.75+.35*h2(seed+k*7,seed*3+k*5)
  pts.push([cx+cos(a)*rx*rr,y,cz+sin(a)*rz*rr])
  cols.push(shade(base,.72+.42*h2(seed+k*11,3)))
 }
 for(let k=1;k<n-1;k++)bt.tri([cx,y,cz],pts[k],pts[k+1],base,cols[k],cols[k+1],Y)
}

// ---------------------------------------------------------------------------
// 岩洞：前脸连续岩面（含真实洞口）+ 深暗内腔 + 裂隙
// ---------------------------------------------------------------------------
const MOUTH={cx:-.004,cy:.030,rx:.038,ry:.045}
function mouthPoint(a){
 const c=cos(a), s=sin(a)
 const x=MOUTH.cx+MOUTH.rx*Math.sign(c)*Math.pow(abs(c),.78)*(1+.06*sin(a*6.0)+.045*cos(a*11.0))
 let y
 if(s>=0)y=MOUTH.cy+MOUTH.ry*Math.pow(s,.84)*(1+.085*sin(a*5.0)+.05*sin(a*10.0))
 else y=.0025+(MOUTH.cy-.0025)*Math.pow(1+s,1.15)
 return [x,max(.002,y)]
}
const CAVE_CRACKS=[
 [[-.050,.112],[-.044,.098],[-.052,.084],[-.046,.072],[-.058,.058],[-.052,.044],[-.062,.030],[-.056,.016],[-.062,.002]],
 [[-.052,.084],[-.068,.078],[-.074,.065],[-.084,.056],[-.087,.041]],
 [[-.058,.058],[-.041,.052],[-.037,.040]],
 [[.050,.114],[.058,.100],[.052,.086],[.062,.075],[.080,.069]],
 [[-.093,.086],[-.086,.073],[-.090,.057],[-.081,.045]],
 [[.092,.090],[.096,.075],[.090,.061]]
]
function distPolyline(x,y,pts){
 let best=1e9
 for(let i=0;i<pts.length-1;i++){
  const a=pts[i],b=pts[i+1]
  const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1e-9
  let t=((x-a[0])*dx+(y-a[1])*dy)/l2
  t=clamp(t,0,1)
  const px=a[0]+dx*t,py=a[1]+dy*t
  best=min(best,Math.hypot(x-px,y-py))
 }
 return best
}
function crackDist(x,y){
 let d=1e9
 for(const c of CAVE_CRACKS)d=min(d,distPolyline(x,y,c))
 return d
}

const TINT_PLAYER=[1,1,1]
const TINT_RIVAL=[[.94,.98,1.02],[.95,1.0,.94],[1.03,.97,.91]]

function caveRockCol(x,y,seed,mossAmt,tint){
 const strata=y*86+.8*sin(x*44+seed*.7)+1.4*(vnoise(x*22+seed,y*8+seed*.3)-.5)
 const band=((strata%ROCK_PAL.length)+ROCK_PAL.length)%ROCK_PAL.length
 const i0=floor(band), bf=band-i0
 const sm=bf*bf*(3-2*bf)
 let c=mix3(C(ROCK_PAL[i0%ROCK_PAL.length]),C(ROCK_PAL[(i0+1)%ROCK_PAL.length]),sm)
 const grain=vnoise(x*92+seed*1.3,y*92-seed*.7)
 const grain2=vnoise(x*26+seed*2.1+4.3,y*26-seed+1.1)
 c=shade(c,.78+.34*grain)
 if(grain2>.66)c=mix3(c,C('#947355'),clamp((grain2-.66)*2.2,0,.42))
 if(grain2<.28)c=mix3(c,C('#4b4b47'),clamp((.28-grain2)*1.9,0,.42))
 if(mossAmt>0){
  const m1=vnoise(x*25+seed*.11+3.1,y*25-seed*.17)
  if(m1>.52){
   const mc=C(MOSS_PAL[(seed+i0)%MOSS_PAL.length])
   const t=clamp((m1-.52)*3.4,0,1)*mossAmt*(.55+.45*vnoise(x*73,y*73+seed))
   c=mix3(c,mc,min(.84,t))
  }
  const l1=vnoise(x*37-seed*.2,y*37+seed*.4)
  if(l1>.72)c=mix3(c,C('#9b9884'),(l1-.72)*1.6*mossAmt)
 }
 const w=vnoise(x*120+seed*2,y*120-seed)
 c=shade(c,.89+.20*w)
 return tint?tint3(c,tint):c
}

function buildCave(bt,bd,opt={}){
 const seed=opt.seed||1, detail=opt.detail!==false, mossAmt=opt.moss==null?1:opt.moss
 const tint=opt.tint||TINT_PLAYER
 const N=detail?96:48, R=detail?6:4
 const cx0=-.002, cy0=.040, Rx=.098, Ry=.090
 function outerPoint(a){
  const c=cos(a),s=sin(a)
  const wob=1+.075*(vnoise(c*2.6+seed*.31+7.3,s*2.6-seed*.23+1.7)-.5)+.035*sin(a*2.7+seed)
  const x=cx0+Rx*Math.sign(c)*Math.pow(abs(c),.58)*wob
  let y=cy0+Ry*Math.sign(s)*Math.pow(abs(s),.64)*wob
  return [x,max(.001,y)]
 }
 function rimZ(a){
  const s=sin(a)
  return .011+.0025*sin(a*3.3+seed*.7)+max(0,s)**1.6*.005-min(0,s)*.004
 }
 function faceZ(x,y,a,f){
  const ro=rimZ(a)
  const outer=.0038+.0025*vnoise(x*52+seed*.3,y*52-seed*.4)
  const brow=max(0,sin(a))**1.6*.004*Math.pow(1-f,1.4)
  const lump=(.003+.0035*f)*(vnoise(x*68+seed*1.1,y*68+seed*.5)-.5)
  const cd=crackDist(x,y)
  const groove=detail?-.0075*Math.pow(clamp(1-cd/.0034,0,1),1.7):0
  return max(.0025, lerp(ro,outer,f)+brow+lump+groove)
 }
 const grid=[]
 for(let j=0;j<N;j++){
  const a=TAU*j/N
  const inner=mouthPoint(a), outer=outerPoint(a)
  const row=[]
  for(let k=0;k<=R;k++){
   let f=k/R
   if(k>0&&k<R)f=clamp(f+(h2(j*7+seed,k*13)-.5)*.045,.01,.99)
   let x=lerp(inner[0],outer[0],f), y=lerp(inner[1],outer[1],f)
   if(k>0&&k<R){x+=(h2(j*11+seed*3,k*17+5)-.5)*.004; y+=(h2(j*5+seed,k*7+9)-.5)*.003; y=max(.0015,y)}
   const z=faceZ(x,y,a,f)
   const cd=crackDist(x,y)
   let c=caveRockCol(x,y,seed,mossAmt,tint)
   const ao=k===0?.60:.7+.3*min(1,f/.45)
   c=shade(c,ao)
   if(cd<.0034&&detail)c=shade(c,.30+.2*(1-cd/.0034))
   row.push({p:[x,y,z],c})
  }
  grid.push(row)
 }
 for(let j=0;j<N;j++){
  const j2=(j+1)%N
  for(let k=0;k<R;k++){
   const a=grid[j][k],b=grid[j2][k],c=grid[j2][k+1],d=grid[j][k+1]
   bt.quad(a.p,b.p,c.p,d.p,a.c,b.c,c.c,d.c,[0,.05,1])
  }
 }
 // 洞内：从洞口内缘向深处渐暗，保留有厚度的岩壁与地面，不贴黑色面片
 const angS=[1,.985,.93,.82,.64,.40]
 const depthS=[0,.018,.042,.072,.102,.128]
 const dcols=['#362f26','#151513','#090909','#060607','#050505','#020202'].map(h=>C(h))
 const rings=[]
 for(let k=0;k<angS.length;k++){
  const row=[]
  for(let j=0;j<N;j++){
   const a=TAU*j/N, mp=mouthPoint(a)
   const sc=angS[k]
   const x=MOUTH.cx+(mp[0]-MOUTH.cx)*sc
   const yDrop=1-.30*Math.pow(k/(angS.length-1),1.15)
   const y=max(.0018,.002+(mp[1]-.002)*yDrop*sc+(1-sc)*.003)
   const z=rimZ(a)-depthS[k]-(k===0?0:.004)
   row.push([x,y,z])
  }
  rings.push(row)
 }
 for(let k=0;k<rings.length-1;k++){
  for(let j=0;j<N;j++){
   const j2=(j+1)%N
   const colA=dcols[k], colB=dcols[k+1]
   bd.quad(rings[k][j],rings[k][j2],rings[k+1][j2],rings[k+1][j],colA,colA,colB,colB,[0,0,1])
  }
 }
 const last=rings[rings.length-1]
 const capP=[MOUTH.cx,.017,rimZ(0)-.145]
 for(let j=0;j<N;j++){
  const j2=(j+1)%N
  bd.tri(capP,last[j],last[j2],dcols[dcols.length-1],dcols[dcols.length-1],dcols[dcols.length-1],[0,0,1])
 }
 // 洞口岩石唇缘（连接前脸与内腔）
 for(let j=0;j<N;j++){
  const j2=(j+1)%N
  const fa=grid[j][0], fb=grid[j2][0]
  const da=rings[0][j], db=rings[0][j2]
  bt.quad(fa.p,fb.p,db,da,shade(fa.c,.80),shade(fb.c,.80),dcols[0],dcols[0],[0,0,1])
 }
 // 外壳：从前脸外缘向后包住顶部、左右、后方和底部，封闭内腔背面
 const M=detail?9:5
 const shellRings=[],shellCols=[]
 for(let m=0;m<=M;m++){
  const t=m/M
  const ringP=[],ringC=[]
  const scX=1-.32*Math.pow(t,1.35), scY=1-.26*Math.pow(t,1.22)
  for(let j=0;j<N;j++){
   const a=TAU*j/N, op=outerPoint(a), fz=faceZ(op[0],op[1],a,1)
   let x,y,z,c
   if(m===0){
    x=op[0]; y=op[1]; z=fz
    c=caveRockCol(x,y,seed,mossAmt,tint)
   }else{
    const wob=1+(vnoise(cos(a)*2.3+seed*.17+t*3.7,sin(a)*2.3-seed*.11+t*1.9)-.5)*.16*Math.sin(PI*t)
    x=cx0+(op[0]-cx0)*scX*wob
    y=op[1]<.025?op[1]-.023*t:cy0+(op[1]-cy0)*scY*wob
    z=lerp(fz,-.142,Math.pow(t,.9))+(vnoise(a*1.7+seed*.3,t*5+seed)-.5)*.014*Math.sin(PI*t)
    c=caveRockCol(x+z*.45,y+z*.18,seed+11,mossAmt*.85,tint)
    c=shade(c,.72+.28*clamp(y/.095,0,1))
   }
   ringP.push([x,y,z]); ringC.push(c)
  }
  shellRings.push(ringP); shellCols.push(ringC)
 }
 for(let m=0;m<M;m++)for(let j=0;j<N;j++){
  const j2=(j+1)%N
  const A=shellRings[m][j],B=shellRings[m][j2],C=shellRings[m+1][j2],D=shellRings[m+1][j]
  const hint=[(A[0]+B[0]+C[0]+D[0])*.25-cx0,(A[1]+B[1]+C[1]+D[1])*.25-cy0,.05]
  bt.quad(A,B,C,D,shellCols[m][j],shellCols[m][j2],shellCols[m+1][j2],shellCols[m+1][j],hint)
 }
 const backRing=shellRings[M], backCol=shellCols[M]
 const backP=[cx0,cy0*.78,-.158]
 for(let j=0;j<N;j++){
  const j2=(j+1)%N
  bt.tri(backP,backRing[j],backRing[j2],shade(backCol[j],.82),backCol[j],backCol[j2],[0,0,-1])
 }
 // 层岩块石：压住外壳顶部、两侧、后方与前沿，破除圆环薄壁感
 const chunks=[
  [-.082,.108,.004,.026,.018,.024,6,.55],
  [-.052,.126,-.006,.034,.021,.029,6,.55],
  [-.018,.134,-.018,.032,.020,.030,5,.50],
  [.016,.135,-.022,.034,.021,.032,6,.45],
  [.050,.124,-.012,.030,.019,.027,5,.45],
  [.080,.108,.000,.026,.017,.024,5,.35],
  [.102,.086,-.012,.022,.016,.024,5,.35],
  [-.102,.082,.000,.024,.020,.026,5,.65],
  [-.112,.054,-.010,.021,.025,.025,6,.70],
  [-.108,.026,.000,.022,.021,.026,5,.65],
  [-.092,.008,.010,.020,.014,.022,5,.55],
  [.110,.060,-.018,.020,.023,.024,5,.35],
  [.104,.030,-.016,.020,.020,.025,5,.35],
  [.094,.010,-.006,.018,.013,.022,5,.35],
  [-.062,.092,-.088,.028,.020,.028,5,.60],
  [-.028,.116,-.094,.032,.019,.030,5,.50],
  [.012,.120,-.098,.034,.019,.030,6,.40],
  [.048,.101,-.090,.029,.018,.028,5,.40],
  [-.070,.060,-.110,.026,.024,.026,5,.65],
  [-.034,.054,-.124,.030,.027,.026,6,.55],
  [.006,.052,-.128,.032,.027,.026,5,.45],
  [.044,.062,-.114,.027,.024,.026,5,.45],
  [-.056,.020,-.102,.022,.018,.024,5,.55],
  [.030,.018,-.106,.024,.017,.024,5,.40],
  [-.062,.088,.012,.024,.015,.020,5,.55],
  [.066,.092,.010,.022,.014,.019,5,.35],
  [-.072,.064,.010,.019,.020,.019,5,.65],
  [-.080,.036,.012,.016,.019,.018,5,.65],
  [-.084,.016,.020,.017,.012,.019,5,.55]
 ]
 for(let i=0;i<chunks.length;i++){
  if(!detail&&(i%2)===1&&i>14)continue
  const [x,y,z,sx,sy,sz,side,ms]=chunks[i]
  const base=C(ROCK_PAL[(seed+i*3)%ROCK_PAL.length])
  rockChunk(bt,x,y,z,sx,sy,sz,base,seed*7+i*13,{sides:side,yaw:i*.73+seed*.11,moss:ms*mossAmt,tint})
 }
 // 洞脚散石（避开洞口正前方与岩画）
 const feet=[
  [-.062,.006,.032,.016,.011,.014],
  [-.082,.004,.026,.013,.009,.013],
  [-.036,.004,.040,.011,.007,.011],
  [.094,.003,.030,.011,.008,.012],
  [-.072,.003,.046,.009,.006,.010],
  [-.096,.003,.016,.010,.007,.012],
  [-.086,-.002,-.068,.026,.027,.061],[.090,-.002,-.069,.024,.025,.064],
  [-.031,-.008,-.144,.051,.026,.027],[.046,-.012,-.137,.045,.030,.030],
  [-.039,.006,.019,.012,.016,.015],[.031,.004,.016,.009,.009,.017],
  [-.019,.002,.018,.006,.005,.006],[.014,.002,.015,.005,.004,.005]
 ]
 for(let i=0;i<feet.length;i++){
  const [x,y,z,sx,sy,sz]=feet[i]
  const base=C(ROCK_PAL[(seed*3+i*5)%ROCK_PAL.length])
  rockChunk(bt,x,y,z,sx,sy,sz,base,seed*11+i*17,{sides:5,yaw:i*1.3,moss:.45*mossAmt,tint})
 }
 if(detail){
  // 高山风化花岗岩：洞顶与两侧外缘少量冷色层叠板石，留出通透洞口与赭石岩画
  const alpine=[
   [-.070,.143,-.030,.030,.010,.024,5,.80],
   [-.040,.151,-.043,.032,.011,.026,5,.86],
   [-.008,.157,-.053,.034,.012,.028,6,.84],
   [.026,.155,-.049,.032,.011,.026,5,.80],
   [.056,.147,-.037,.028,.010,.024,5,.76],
   [-.106,.099,-.027,.023,.011,.024,5,.88],
   [-.117,.081,-.040,.024,.012,.025,6,.92],
   [-.119,.061,-.023,.021,.011,.022,5,.86],
   [-.112,.041,-.013,.020,.012,.022,5,.82],
   [.107,.087,-.030,.023,.011,.024,5,.82],
   [.117,.067,-.042,.023,.011,.025,5,.78],
   [.116,.047,-.021,.020,.010,.021,5,.74],
   [-.052,.136,-.083,.030,.011,.026,5,.76],
   [.028,.134,-.087,.030,.011,.026,5,.72],
   [-.127,.013,.010,.018,.014,.021,5,.88],
   [.127,.011,-.006,.017,.013,.020,5,.82]
  ]
  for(let i=0;i<alpine.length;i++){
   const [x,y,z,sx,sy,sz,side,ms]=alpine[i]
   const base=C(GRANITE_COOL[(seed*5+i*3)%GRANITE_COOL.length])
   rockChunk(bt,x,y,z,sx,sy,sz,base,seed*17+i*23,{sides:side,yaw:i*.63+seed*.07,moss:ms*mossAmt,mossCols:MOSS_COOL,tint})
  }
  // 洞脚两侧的冷地苔藓与石南
  mossPatch(bt,-.094,.022,.025,.016,191,.0009)
  mossPatch(bt,.101,.018,.023,.015,193,.0009)
  mossPatch(bt,-.113,-.012,.020,.016,195,.0009)
  mossPatch(bt,.117,-.020,.019,.015,197,.0009)
  const heath=[[-.123,.016,1.0],[.133,.015,1.12],[-.112,-.076,.92],[.125,-.068,1.04],[-.152,-.020,.9],[.154,-.016,.86]]
  for(let i=0;i<heath.length;i++){
   const [x,z,sc]=heath[i]
   heatherClump(bt,sc,1750+i*29,x,z)
  }
 }
}

// ---------------------------------------------------------------------------
// 斜坡岩画：野牛 / 奔鹿 + 掌印 + 派系纹样（0 双浪，1 鹿角，2 焰纹）
// ---------------------------------------------------------------------------
const ART={
 cx:.061, cy:.039, cz:.024,
 u:[.0300,.0019,.0109],
 v:[-.00113,.0255,-.00907],
 n:[-.341,.300,.887]
}
function artPoint(s,t,off=0){
 const bulge=.0011*vnoise(s*3.1+4.2,t*3.1-1.7)
 const h=bulge+off
 return [
  ART.cx+ART.u[0]*s+ART.v[0]*t+ART.n[0]*h,
  ART.cy+ART.u[1]*s+ART.v[1]*t+ART.n[1]*h,
  ART.cz+ART.u[2]*s+ART.v[2]*t+ART.n[2]*h
 ]
}
function slabInside(s,t){
 const r=Math.pow(Math.pow(abs(s),3)+Math.pow(abs(t),3.1),1/3)
 return r<=.955+.06*vnoise(s*3.3+2.1,t*3.3+7.4)
}
function slabCol(s,t){
 const idx=((floor((t*.5+.5)*5.2+vnoise(s*4+1.2,t*4-2.3)*2.2)%ROCK_PAL.length)+ROCK_PAL.length)%ROCK_PAL.length
 let c=C(ROCK_PAL[idx])
 c=shade(c,.88+.28*vnoise(s*14+3.1,t*14-1.8))
 if(vnoise(s*11-4.2,t*11+5.3)>.68)c=mix3(c,C(MOSS_PAL[(floor(s*3+t*5)+6)%MOSS_PAL.length]),.35)
 const r=Math.pow(Math.pow(abs(s),3)+Math.pow(abs(t),3.1),1/3)
 c=shade(c,1-clamp((r-.78)/.24,0,1)*.28)
 return c
}
function buildSlabBase(bt){
 const Ns=56,Nt=48
 const cache={}
 function vert(i,j){
  const key=i*1000+j
  if(cache[key])return cache[key]
  const s=-1+2*i/Ns, t=-1+2*j/Nt
  const p=artPoint(s,t,0)
  return cache[key]={p,c:slabCol(s,t),s,t}
 }
 for(let i=0;i<Ns;i++)for(let j=0;j<Nt;j++){
  const a=vert(i,j),b=vert(i+1,j),c=vert(i+1,j+1),d=vert(i,j+1)
  if(!slabInside(a.s,a.t)||!slabInside(b.s,b.t)||!slabInside(c.s,c.t)||!slabInside(d.s,d.t))continue
  bt.quad(a.p,b.p,c.p,d.p,a.c,b.c,c.c,d.c,ART.n)
 }
 rockChunk(bt,.060,.011,.026,.029,.017,.021,C('#6c6253'),701,{sides:6,yaw:.4,moss:.5})
 rockChunk(bt,.088,.015,.022,.016,.013,.016,C('#5c5449'),711,{sides:5,yaw:1.1,moss:.4})
}

function inEll(s,t,cx,cy,rx,ry,ang=0){
 const dx=s-cx,dy=t-cy
 const cs=cos(ang),sn=sin(ang)
 const x=dx*cs+dy*sn,y=-dx*sn+dy*cs
 return (x*x)/(rx*rx)+(y*y)/(ry*ry)<=1
}
function inCap(s,t,ax,ay,bx,by,ra,rb=ra){
 const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy||1e-9
 let u=((s-ax)*dx+(t-ay)*dy)/l2
 u=clamp(u,0,1)
 const px=ax+dx*u,py=ay+dy*u,r=ra+(rb-ra)*u
 const ddx=s-px,ddy=t-py
 return ddx*ddx+ddy*ddy<=r*r
}
function inHand(s,t,cx,cy,ang,k){
 const dx=(s-cx)/k,dy=(t-cy)/k
 const cs=cos(ang),sn=sin(ang)
 const u=dx*cs+dy*sn,v=-dx*sn+dy*cs
 if(inEll(u,v,0,-.012,.068,.070))return true
 if(inCap(u,v,0,-.072,0,-.004,.042,.060))return true
 const fu=[-.056,-.025,.007,.037,.063],fl=[.104,.140,.154,.134,.104]
 for(let i=0;i<5;i++){
  const tipU=fu[i]*1.3+(i-2)*.008
  if(inCap(u,v,fu[i]*.88,.030,tipU,.030+fl[i],.021,.012))return true
 }
 if(inCap(u,v,.050,.002,.150,.060,.024,.013))return true
 return false
}
function bisonHit(x,y){
 let v=false
 v=v||inEll(x,y,-.06,.06,.40,.23,-.06)
 v=v||inEll(x,y,-.16,.23,.23,.20)
 v=v||inEll(x,y,.38,-.05,.16,.145,.15)
 v=v||inEll(x,y,.50,-.14,.10,.08,.15)
 v=v||inEll(x,y,.39,-.24,.075,.115,.08)
 v=v||inCap(x,y,.29,.09,.36,.25,.034,.024)
 v=v||inCap(x,y,.35,.24,.45,.27,.024,.017)
 v=v||inCap(x,y,.20,-.13,.26,-.58,.052,.030)
 v=v||inCap(x,y,.10,-.13,.06,-.54,.049,.028)
 v=v||inCap(x,y,-.25,-.12,-.32,-.56,.052,.030)
 v=v||inCap(x,y,-.16,-.12,-.10,-.52,.047,.027)
 v=v||inCap(x,y,-.45,.10,-.56,-.08,.029,.018)
 v=v||inEll(x,y,-.585,-.125,.038,.056,-.3)
 return v
}
function bisonHole(x,y){
 return inEll(x,y,.435,-.028,.026,.020,.1)||inEll(x,y,.575,-.155,.016,.013)
}
function deerHit(s,t){
 let v=false
 v=v||inEll(s,t,-.04,.04,.30,.17,.10)
 v=v||inEll(s,t,.12,.04,.15,.145,.15)
 v=v||inCap(s,t,.14,.07,.34,.27,.09,.055)
 v=v||inEll(s,t,.43,.31,.14,.085,.35)
 v=v||inCap(s,t,.46,.29,.58,.22,.048,.032)
 v=v||inCap(s,t,.33,.37,.24,.46,.035,.010)
 v=v||inCap(s,t,.37,.38,.33,.48,.032,.010)
 v=v||inCap(s,t,.32,.40,.20,.68,.024,.009)
 v=v||inCap(s,t,.285,.50,.37,.62,.018,.009)
 v=v||inCap(s,t,.25,.56,.16,.67,.017,.008)
 v=v||inCap(s,t,.215,.63,.28,.74,.016,.007)
 v=v||inCap(s,t,.36,.42,.29,.70,.021,.008)
 v=v||inCap(s,t,.335,.54,.43,.64,.017,.008)
 v=v||inCap(s,t,.31,.62,.23,.75,.016,.007)
 v=v||inCap(s,t,.16,-.08,.45,-.39,.048,.022)
 v=v||inCap(s,t,.10,-.06,.28,-.45,.044,.020)
 v=v||inCap(s,t,-.22,-.08,-.54,-.27,.050,.021)
 v=v||inCap(s,t,-.16,-.06,-.36,-.45,.044,.019)
 v=v||inCap(s,t,-.31,.08,-.44,.18,.032,.014)
 return v
}
function deerHole(s,t){
 return inEll(s,t,.47,.335,.025,.019,.3)||inEll(s,t,.575,.228,.015,.012,.3)
}
function flameHit(s,t,cx,cy,k){
 const x=(s-cx)/k,y=(t-cy)/k
 let v=inEll(x,y,0,.02,.075,.05)
 v=v||inCap(x,y,0,.02,.02,.20,.055,.014)
 v=v||inCap(x,y,-.04,.02,-.07,.12,.034,.008)
 v=v||inCap(x,y,.05,.01,.09,.14,.034,.008)
 return v
}
function wavesHit(s,t){
 if(abs(s)>.74)return false
 const fade=1-Math.pow(abs(s)/.74,6)
 const y1=.71+.055*sin(s*8+.4)
 const y2=.585+.05*sin(s*8+2.6)
 return (abs(t-y1)<.027*fade)||(abs(t-y2)<.027*fade)
}
function artCover(s,t,f){
 if(f===1){if(deerHole(s,t))return false}
 else{if(bisonHole(s+.01,t-.07))return false}
 let hit=false
 if(f===1)hit=deerHit(s,t)
 else{
  hit=bisonHit(s+.01,t-.07)
  if(f===0)hit=hit||wavesHit(s,t)
  else hit=hit||flameHit(s,t,-.66,.61,.52)||flameHit(s,t,-.48,.74,.42)||flameHit(s,t,.65,.67,.50)||flameHit(s,t,.75,.47,.36)
 }
 if(!hit)hit=inHand(s,t,-.70,.51,.16,.72)||inHand(s,t,.70,-.55,-.14,.65)||inHand(s,t,-.68,-.63,.10,.60)
 return hit
}
function buildArtOverlay(bt,f){
 const Ns=88,Nt=74, off=.0011
 const cache={}
 function vert(i,j){
  const key=i*1000+j
  if(cache[key])return cache[key]
  const s=-1+2*i/Ns,t=-1+2*j/Nt
  const p=artPoint(s,t,off)
  const w=vnoise(s*15+f*3.1+2,t*15-f*1.7)
  const base=C(OCHRE[(floor((vnoise(s*7,t*7)+s*.5+.5)*3.99))%OCHRE.length])
  const col=shade(base,.80+.34*w)
  return cache[key]={p,c:col,s,t}
 }
 function cellWear(s,t){
  return vnoise(s*11+f*2.3+5,t*11-f*1.1)*.62+vnoise(s*31-f,t*31+f*3)*.38
 }
 for(let i=0;i<Ns;i++)for(let j=0;j<Nt;j++){
  const s0=-1+2*i/Ns,t0=-1+2*j/Nt
  const s1=s0+2/Ns,t1=t0+2/Nt
  if(!slabInside(s0,t0)||!slabInside(s1,t0)||!slabInside(s1,t1)||!slabInside(s0,t1))continue
  const a=artCover(s0,t0,f),b=artCover(s1,t0,f),c=artCover(s1,t1,f),d=artCover(s0,t1,f)
  if(!(a||b||c||d))continue
  if(cellWear((s0+s1)*.5,(t0+t1)*.5)<.20)continue
  const A=vert(i,j),B=vert(i+1,j),Cc=vert(i+1,j+1),D=vert(i,j+1)
  bt.quad(A.p,B.p,Cc.p,D.p,A.c,B.c,Cc.c,D.c,ART.n)
 }
}

// ---------------------------------------------------------------------------
// 植被与地面细节
// ---------------------------------------------------------------------------
function grassTuft(bt,blades,hMin,hMax,spread,palette,seed,lush=1){
 const r=rng(seed*73+19)
 for(let i=0;i<blades;i++){
  const ang=r()*TAU,rad=spread*sqrt(r())
  const bx=cos(ang)*rad,bz=sin(ang)*rad
  const la=r()*TAU,ln=.006+r()*.015
  const h=lerp(hMin,hMax,Math.pow(r(),.8))
  const w=(.0013+.0014*r())*lush
  const sideX=-sin(la),sideZ=cos(la)
  const p0=[bx-sideX*w*.48,.0005,bz-sideZ*w*.48]
  const p0b=[bx+sideX*w*.48,.0005,bz+sideZ*w*.48]
  const mx=bx+sin(la)*ln*.42,mz=bz+cos(la)*ln*.42
  const p1=[mx-sideX*w*.34,h*.55,mz-sideZ*w*.34]
  const p1b=[mx+sideX*w*.34,h*.55,mz+sideZ*w*.34]
  const tx=bx+sin(la)*ln*1.2,tz=bz+cos(la)*ln*1.2
  const tip=[tx,h,tz]
  const c0=C(palette[0]), c1=C(palette[1]), c2=C(palette[2])
  const j=.78+.3*r()
  const col0=shade(c0,j),col1=shade(c1,j),col2=shade(c2,j)
  bt.tri(p0,p0b,p1b,col0,col0,col1,[0,1,0])
  bt.tri(p0,p1b,p1,col0,col1,col1,[0,1,0])
  bt.tri(p1,p1b,tip,col1,col1,col2,[0,1,0])
  if(i%4===0&&h>hMin*.9){
   const sw=w*.75, sh=h*.16
   const s0=[tx-sw*.5,h*.94,tz], s1=[tx+sw*.5,h*.94,tz]
   const s2=[tx,h*.94+sh*1.5,tz], s3=[tx,h*.94-sh*.2,tz]
   const sc=C('#c7b381',.86+.2*r())
   bt.tri(s0,s1,s2,sc,sc,shade(sc,1.08),[0,1,0])
   bt.tri(s0,s2,s3,sc,shade(sc,1.08),sc,[0,1,0])
  }
 }
}

function fern(bt,scale,seed){
 const r=rng(seed*41+7)
 const fronds=6+floor(r()*3)
 for(let f=0;f<fronds;f++){
  const ang=(f/fronds)*TAU+r()*.5
  const len=(.045+r()*.023)*scale
  const arch=(.020+r()*.012)*scale
  const dir=[cos(ang),0,sin(ang)]
  const perp=[-sin(ang),0,cos(ang)]
  const segs=5
  let prev=null
  for(let s=0;s<=segs;s++){
   const t=s/segs
   const px=dir[0]*len*t, pz=dir[2]*len*t
   const py=arch*sin(PI*min(1,t*.82))+.002
   const cur=[px,py,pz]
   if(prev){
    const c0=C('#384b2b'),c1=C('#566c39')
    const r0=.0022*scale*(1-s/segs*.55),r1=.0022*scale*(1-(s+1)/segs*.55)
    rod(bt,prev.p,cur,r0,r1,3,mix3(c0,c1,s/segs),mix3(c0,c1,(s+1)/segs),{})
    const tm=t
    const halfL=(.017*(1-tm*.85)+.003)*scale
    if(tm>.12&&tm<.92){
     for(const side of [-1,1]){
      const baseP=cur
      const fwd=[dir[0]*.009*scale,0,dir[2]*.009*scale]
      const tipP=[baseP[0]+perp[0]*halfL*side+fwd[0],baseP[1]+.002*scale*sin(tm*PI),baseP[2]+perp[2]*halfL*side+fwd[2]]
      const backP=[baseP[0]-fwd[0],baseP[1]-.001,baseP[2]-fwd[2]]
      const midP=[baseP[0]+perp[0]*halfL*side*.55+fwd[0]*.3,baseP[1]+.0018*scale,baseP[2]+perp[2]*halfL*side*.55+fwd[2]*.3]
      const lc0=C('#455b30'),lc1=C('#6f8246')
      bt.tri(backP,midP,tipP,lc0,lc0,lc1,[0,1,0])
      bt.tri(backP,tipP,baseP,lc0,lc1,lc0,[0,1,0])
     }
    }
   }
   prev={p:cur}
  }
 }
}

function berryBush(bt,scale,seed){
 const r=rng(seed*97+5)
 const stems=6+floor(r()*3)
 const bark1=C('#4a3828'),bark2=C('#604934')
 const leaves=[C('#3d532d'),C('#4f6736'),C('#637843'),C('#73854d')]
 const berryCols=['#a83c43','#8d2d38','#c25350','#792632']
 for(let s=0;s<stems;s++){
  const ang=(s/stems)*TAU+r()*.7
  const rad=(.014+r()*.010)*scale
  const h=(.020+r()*.018)*scale
  const p0=[cos(ang)*.004,0,sin(ang)*.004]
  const p1=[cos(ang)*rad*.55,h*.62,sin(ang)*rad*.55]
  const p2=[cos(ang)*rad,h,sin(ang)*rad]
  rod(bt,p0,p1,.0021*scale,.0015*scale,4,bark1,bark2,{seed:seed+s})
  rod(bt,p1,p2,.0015*scale,.0008*scale,4,bark2,bark1,{seed:seed+s+7})
  const nodes=2+floor(r()*2)
  for(let n=0;n<=nodes;n++){
   const t=.38+.62*(n/nodes)
   const cx=lerp(p1[0],p2[0],(t-.62)/.38), cy=lerp(p1[1],p2[1],(t-.62)/.38), cz=lerp(p1[2],p2[2],(t-.62)/.38)
   for(let l=0;l<2;l++){
    const la=r()*TAU,ll=(.006+.006*r())*scale
    const lx=cx+cos(la)*ll,lz=cz+sin(la)*ll,ly=cy+.002*scale
    const perp=[-sin(la)*ll*.5,0,cos(la)*ll*.5]
    const tip=[cx+cos(la)*ll*.25,ly+.0015,cz+sin(la)*ll*.25]
    const col=leaves[floor(r()*leaves.length)]
    bt.tri([cx,cy,cz],[lx+perp[0],ly,lz+perp[2]],tip,col,shade(col,1.08),shade(col,.92),[0,1,0])
    bt.tri([cx,cy,cz],tip,[lx-perp[0],ly,lz-perp[2]],shade(col,.9),shade(col,.92),shade(col,.82),[0,1,0])
   }
   if(r()<.55){
    const nb=1+floor(r()*3)
    for(let b=0;b<nb;b++){
     const br=(.0026+.0018*r())*scale
     const bx=cx+(r()-.5)*.008*scale, by=cy-(.002+.004*r())*scale, bz=cz+(r()-.5)*.008*scale
     const bc=C(berryCols[floor(r()*berryCols.length)])
     octa(bt,[bx,by,bz],br,bc,seed+s*7+b*3)
    }
   }
  }
 }
}

function heatherClump(bt,scale,seed,cx=0,cz=0){
 const r=rng(seed*83+17)
 const stems=8+floor(r()*4)
 const twigC=[C('#4e4034'),C('#635344'),C('#3e332a')]
 const foliage=HEATHER_LEAF.map(h=>C(h))
 const flowers=HEATHER_PAL.map(h=>C(h))
 for(let s=0;s<stems;s++){
  const ang=(s/stems)*TAU+r()*.8
  const rad=(.012+r()*.017)*scale
  const h=(.012+r()*.015)*scale
  const bendA=ang+(r()-.5)*.5
  const p0=[cx+cos(ang)*.003*scale,0,cz+sin(ang)*.003*scale]
  const p1=[cx+cos(ang)*rad*.5,h*.55,cz+sin(ang)*rad*.5]
  const p2=[cx+cos(bendA)*rad,h,cz+sin(bendA)*rad]
  rod(bt,p0,p1,.0018*scale,.0013*scale,3,twigC[s%3],twigC[(s+1)%3],{seed:seed+s})
  rod(bt,p1,p2,.0013*scale,.0007*scale,3,twigC[(s+2)%3],twigC[s%3],{seed:seed+s+11})
  for(let n=0;n<3;n++){
   const t=.35+.65*(n/2)
   const cx1=lerp(p1[0],p2[0],t), cy=lerp(p1[1],p2[1],t), cz1=lerp(p1[2],p2[2],t)
   for(let l=0;l<2;l++){
    const la=r()*TAU, ll=(.0045+.003*r())*scale
    const lx=cx1+cos(la)*ll,lz=cz1+sin(la)*ll,ly=cy+.0008
    const perp=[-sin(la)*ll*.55,0,cos(la)*ll*.55]
    const tip=[cx1+cos(la)*ll*.15,ly+.002*scale,cz1+sin(la)*ll*.15]
    const col=foliage[floor(r()*foliage.length)]
    bt.tri([cx1,cy,cz1],[lx+perp[0],ly,lz+perp[2]],tip,col,shade(col,1.1),shade(col,.9),[0,1,0])
    bt.tri([cx1,cy,cz1],tip,[lx-perp[0],ly,lz-perp[2]],shade(col,.9),shade(col,.9),shade(col,.8),[0,1,0])
   }
  }
  const spikes=2+floor(r()*2)
  for(let n=0;n<spikes;n++){
   const t=.55+.45*r()
   const fx=lerp(p1[0],p2[0],t)+(r()-.5)*.004*scale
   const fy=lerp(p1[1],p2[1],t)
   const fz=lerp(p1[2],p2[2],t)+(r()-.5)*.004*scale
   const fh=(.006+r()*.006)*scale, fw=(.0018+r()*.0014)*scale
   const fa=r()*TAU
   const c0=flowers[floor(r()*flowers.length)]
   for(let q=0;q<2;q++){
    const a=fa+q*PI*.5, dx=cos(a),dz=sin(a)
    const base=[fx-dx*fw,fy,fz-dz*fw], top=[fx+dx*fw,fy,fz+dz*fw]
    const tip=[fx+dx*fw*.25,fy+fh,fz+dz*fw*.25]
    const tip2=[fx-dx*fw*.25,fy+fh*.92,fz-dz*fw*.25]
    const cb=shade(c0,.82), ct=shade(c0,1.15)
    bt.tri(base,top,tip,cb,shade(c0,.95),ct,[0,1,0])
    bt.tri(top,base,tip2,shade(c0,.95),cb,ct,[0,1,0])
   }
  }
 }
}

function fallenLog(bt,len,rad,seed,opt={}){
 const r=rng(seed*67+3)
 const nSeg=opt.segs||7, nSides=opt.sides||10
 const bark=[...BARK_PAL].map(h=>C(h))
 const mossCols=MOSS_PAL.map(h=>C(h))
 const side=[0,0,1], up=[0,1,0]
 const centers=[],radii=[]
 for(let s=0;s<=nSeg;s++){
  const t=s/nSeg
  const bend=(r()-.5)*.004
  centers.push([(t-.5)*len, rad*.84+bend+sin(t*PI)*.0015, (r()-.5)*.004])
  radii.push(rad*(1-.10*Math.pow(abs(t-.5)*2,2.2))*(.92+.16*r()))
 }
 const rings=[],cols=[]
 for(let s=0;s<=nSeg;s++){
  const rowP=[],rowC=[]
  const cen=centers[s]
  for(let k=0;k<nSides;k++){
   const a=TAU*k/nSides+.15
   const radial=add(mul(side,cos(a)),mul(up,sin(a)))
   const barkRidge=1+.11*sin(a*3+seed*.3)+.07*sin(a*5-seed*.7)+(.06*h2(s*7+seed,k*3)-.03)
   const rr=radii[s]*barkRidge
   const p=[cen[0]+radial[0]*rr,cen[1]+radial[1]*rr,cen[2]+radial[2]*rr]
   rowP.push(p)
   let c=bark[(floor(h2(s*5+seed,k*7)*3.99)+k+s)%bark.length]
   c=shade(c,.72+.42*h2(s*11+seed,k*13))
   if(sin(a)>.35){
    const mn=vnoise(cen[0]*22+seed*.1,k*.6+seed*.2)
    if(mn>.48&&opt.moss!==0)c=mix3(c,mossCols[(k+s+seed)%mossCols.length],clamp((mn-.48)*2.8,0,.8)*.85)
   }
   rowC.push(c)
  }
  rings.push(rowP);cols.push(rowC)
 }
 for(let s=0;s<nSeg;s++)for(let k=0;k<nSides;k++){
  const k2=(k+1)%nSides
  const a=TAU*(k+.5)/nSides
  const hint=add(mul(side,cos(a)),mul(up,sin(a)))
  bt.quad(rings[s][k],rings[s][k2],rings[s+1][k2],rings[s+1][k],cols[s][k],cols[s][k2],cols[s+1][k2],cols[s+1][k],hint)
 }
 // 断面年轮（两端）
 for(const end of [0,1]){
  const s=end?nSeg:0
  const cen=centers[s], sgn=end?1:-1
  const woodCols=[C(CUTWOOD[0]),C(CUTWOOD[1]),C(CUTWOOD[2]),C(CUTWOOD[3])]
  const ringsC=[.30,.64,.86,1.0]
  const cc=[cen[0]+sgn*.001,cen[1],cen[2]]
  const cHub=shade(woodCols[0],.78)
  for(let k=0;k<nSides;k++){
   const a0=TAU*k/nSides+.15,a1=TAU*(k+1)/nSides+.15
   const r0=radii[s]*ringsC[0]
   const q0=[cc[0],cen[1]+sin(a0)*r0,cen[2]+cos(a0)*r0]
   const q1=[cc[0],cen[1]+sin(a1)*r0,cen[2]+cos(a1)*r0]
   bt.tri(cc,q0,q1,cHub,shade(woodCols[2],.9),shade(woodCols[2],.95),[sgn,0,0])
  }
  for(let rr=0;rr<ringsC.length-1;rr++){
   const r0=radii[s]*ringsC[rr],r1=radii[s]*ringsC[rr+1]
   for(let k=0;k<nSides;k++){
    const a0=TAU*k/nSides+.15,a1=TAU*(k+1)/nSides+.15
    const p00=[cen[0]+sgn*.001, cen[1]+sin(a0)*r0, cen[2]+cos(a0)*r0]
    const p01=[cen[0]+sgn*.001, cen[1]+sin(a1)*r0, cen[2]+cos(a1)*r0]
    const p10=[cen[0]+sgn*.001, cen[1]+sin(a0)*r1, cen[2]+cos(a0)*r1]
    const p11=[cen[0]+sgn*.001, cen[1]+sin(a1)*r1, cen[2]+cos(a1)*r1]
    const c0=woodCols[(rr+1)%2],c1=woodCols[rr%2]
    bt.quad(p00,p01,p11,p10,c0,c0,c1,c1,[sgn,0,0])
   }
  }
 }
 const stubs=opt.stubs==null?2:opt.stubs
 for(let i=0;i<stubs;i++){
  const sx=(r()-.5)*len*.7
  const a=.4+r()*1.1
  const p0=[sx,rad*.75+cos(a)*rad*.15,sin(a)*rad*.85]
  const p1=[sx+(r()-.5)*.014,rad+.021+r()*.013,sin(a)*rad+(r()-.5)*.008]
  rod(bt,p0,p1,.0055*rad/.012,.0025*rad/.012,5,bark[1],bark[0],{seed:seed+i})
 }
}

function dryBranch(bt,len,yaw,seed){
 const r=rng(seed*29+11)
 const pts=[[0,.0028,0]]
 let cur=[0,.0028,0],a=yaw
 const segs=3
 for(let i=0;i<segs;i++){
  a+=(r()-.5)*.55
  const l=len/segs
  const nx=cur[0]+cos(a)*l, nz=cur[2]+sin(a)*l, ny=.0028+abs(r()-.5)*.0015
  const nxt=[nx,ny,nz]
  const c0=C('#c3ad84'),c1=C('#a38d67')
  rod(bt,cur,nxt,.0026*(1-i/segs*.35),.0026*(1-(i+1)/segs*.35),4,shade(c0,.9+.1*r()),c1,{seed:seed+i})
  cur=nxt
 }
 const mid=[cur[0]*.45,.0028,cur[2]*.45]
 const fa=a+(r()<.5?-1:1)*(.65+r()*.4)
 const fl=len*(.35+r()*.15)
 rod(bt,mid,[mid[0]+cos(fa)*fl,.0034,mid[2]+sin(fa)*fl],.0021,.0012,4,C('#b7a077'),C('#94805e'),{seed:seed+7})
 for(let i=0;i<2;i++){
  const t=.3+r()*.5
  const px=cur[0]*t, pz=cur[2]*t
  const sa=(r()*TAU), sl=.006+r()*.006
  rod(bt,[px,.003,pz],[px+cos(sa)*sl,.0035,pz+sin(sa)*sl],.0012,.0007,3,C('#a8926b'),C('#c1ad84'),{seed:seed+i+17})
 }
}

function wildflowers(bt,count,petalHex,seed){
 const r=rng(seed*53+3)
 const petal=C(petalHex), pc=C('#e9c95a')
 const stemC=C('#55693a')
 for(let i=0;i<count;i++){
  const ang=r()*TAU,rad=r()*.012
  const bx=cos(ang)*rad,bz=sin(ang)*rad
  const h=.012+r()*.013
  const leanA=r()*TAU, lean=.002+r()*.004
  const tx=bx+cos(leanA)*lean, tz=bz+sin(leanA)*lean
  rod(bt,[bx,0,bz],[tx,h,tz],.0011,.0007,3,stemC,C('#6e8148'),{seed:seed+i})
  const la=r()*TAU,ll=.005+r()*.004
  const ly=h*.45
  const lx=bx+cos(leanA)*lean*.4, lz=bz+sin(leanA)*lean*.4
  const col=C('#4b5f32')
  bt.tri([lx,ly,lz],[lx+cos(la)*ll,ly+.001,lz+sin(la)*ll],[lx+cos(la+1.4)*ll*.35,ly+.0005,lz+sin(la+1.4)*ll*.35],col,shade(col,1.12),col,[0,1,0])
  const pn=5+floor(r()*2)
  const pr=.0048+r()*.003
  for(let p=0;p<pn;p++){
   const a=p/pn*TAU+r()*.2
   const p1=[tx+cos(a)*pr,h+sin(pr*30)*.0008,tz+sin(a)*pr]
   const p2=[tx+cos(a+.32)*pr*.7,h-.0006,tz+sin(a+.32)*pr*.7]
   const p3=[tx+cos(a-.32)*pr*.7,h-.0006,tz+sin(a-.32)*pr*.7]
   bt.tri(p2,p3,p1,shade(petal,.86),shade(petal,.86),shade(petal,1.02),[0,1,0])
  }
  octa(bt,[tx,h+.0015,tz],.0018,pc,seed+i*3)
 }
}

// ---------------------------------------------------------------------------
// 简陋挡风窝（仅 dawn>=2 显示）
// ---------------------------------------------------------------------------
function buildShelter(bt){
 const r=rng(881)
 const ribs=15, ribPts=[]
 const barkC=['#544032','#684e39','#473528','#72573f','#5d4633'].map(h=>C(h))
 // 1) 多层弯枝骨架：先画主肋，保证搭建进度早期就有形状
 for(let k=0;k<ribs;k++){
  const u=k/(ribs-1), a=-1.78+3.56*u
  const bx=sin(a)*.060, bz=-cos(a)*.050
  const h=.036+.018*Math.pow(sin(PI*u),.8)+r()*.006
  const top=[sin(a)*.060*.46,h,-cos(a)*.050*.38+.006]
  const p1=[lerp(bx,top[0],.34)+sin(a)*.006+r()*.002,h*.34,lerp(bz,top[2],.34)+(r()-.5)*.004]
  const p2=[lerp(bx,top[0],.69)+sin(a)*.004+r()*.002,h*.70,lerp(bz,top[2],.69)+(r()-.5)*.004]
  rod(bt,[bx,.0006,bz],p1,.0026,.0021,5,barkC[k%5],barkC[(k+1)%5],{seed:k+1})
  rod(bt,p1,p2,.0021,.0017,4,barkC[(k+1)%5],barkC[(k+2)%5],{seed:k+11})
  rod(bt,p2,top,.0017,.0010,4,barkC[(k+2)%5],barkC[k%5],{seed:k+21})
  ribPts.push({a,bx,bz,p1,p2,top})
 }
 const pAt=(q,f)=>{
  if(f<.34){const t=f/.34;return [lerp(q.bx,q.p1[0],t),lerp(.001,q.p1[1],t),lerp(q.bz,q.p1[2],t)]}
  if(f<.69){const t=(f-.34)/.35;return [lerp(q.p1[0],q.p2[0],t),lerp(q.p1[1],q.p2[1],t),lerp(q.p1[2],q.p2[2],t)]}
  const t=(f-.69)/.31
  return [lerp(q.p2[0],q.top[0],t),lerp(q.p2[1],q.top[1],t),lerp(q.p2[2],q.top[2],t)]
 }
 // 2) 横向编枝与跨顶弯枝，增加原始棚架的厚度
 for(const f of [.22,.40,.58,.76,.92]){
  const pts=[]
  for(let k=0;k<ribs;k++)pts.push(pAt(ribPts[k],f))
  for(let k=0;k<ribs-1;k++){
   const c=barkC[(k+floor(f*10))%5]
   rod(bt,pts[k],pts[k+1],.0019,.0016,4,shade(c,.9),shade(c,1.07),{seed:k+floor(f*7)})
  }
 }
 for(let h=0;h<7;h++){
  const zOff=-.040+h*.0125, hArch=.043+.012*sin(h*.9+1.2)+r()*.004
  const pts=[]
  for(let s=0;s<=5;s++){
   const a=-1.52+3.04*(s/5)
   const arch=cos(a)*.005*.6
   pts.push([sin(a)*.060, .004+Math.cos(a*1.18)*hArch+r()*.002, zOff+arch])
  }
  for(let s=0;s<5;s++){
   const c=barkC[(h+s)%5]
   rod(bt,pts[s],pts[s+1],.0017,.0013,4,shade(c,.86),shade(c,1.05),{seed:h*7+s})
  }
 }
 for(let b=0;b<12;b++){
  const a=-1.55+r()*3.1, side=r()<.5?-1:1
  const base=[sin(a)*.058,.002,-cos(a)*.046]
  const tx=(r()-.5)*.036, tz=-.012+r()*.032
  const p1=[lerp(base[0],tx,.38)+side*.010,.018+r()*.008,lerp(base[2],tz,.38)+r()*.006]
  const p2=[lerp(base[0],tx,.74)+side*.005,.037+r()*.009,lerp(base[2],tz,.74)+r()*.005]
  const tip=[tx,.050+.006*sin(b*1.7),tz]
  const c=barkC[b%5]
  rod(bt,base,p1,.0018,.0015,4,shade(c,.84),shade(c,1.02),{seed:b+31})
  rod(bt,p1,p2,.0015,.0012,4,shade(c,1.0),c,{seed:b+41})
  rod(bt,p2,tip,.0012,.0007,3,c,shade(c,.82),{seed:b+51})
 }
 // 3) 厚叶顶：上下两层交叠叶片与叶尖簇
 const leafPal=['#7f6c3e','#927e48','#685a34','#9c8752','#5b4f2e','#877543','#716038'].map(h=>C(h))
 for(let k=0;k<ribs-1;k++){
  const A=ribPts[k],B=ribPts[k+1]
  for(let layer=0;layer<2;layer++){
   const strands=layer===0?9+floor(r()*3):6+floor(r()*2)
   for(let s=0;s<strands;s++){
    const u=.07+r()*.86
    const topF=layer===0?.70+r()*.28:.82+r()*.16
    const botF=layer===0?.08+r()*.26:.24+r()*.30
    const at=pAt(A,topF), bt2=pAt(B,topF)
    const ab=pAt(A,botF), bb=pAt(B,botF)
    const qTop=[lerp(at[0],bt2[0],u),lerp(at[1],bt2[1],u),lerp(at[2],bt2[2],u)]
    const qBot=[lerp(ab[0],bb[0],u),lerp(ab[1],bb[1],u),lerp(ab[2],bb[2],u)]
    const w=(.0036+.0026*r())*(.68+topF*.34)*(layer===0?1:.8)
    const side=[cos(u+.4)*w,0,-sin(u+.4)*w]
    const c=leafPal[floor(r()*leafPal.length)]
    const j=.80+.30*r()
    const col=shade(c,j),col2=shade(c,j*1.08)
    const lift=.0013+layer*.0006
    const p0=[qTop[0]-side[0],qTop[1]+lift,qTop[2]-side[1]]
    const p1=[qTop[0]+side[0],qTop[1]+lift,qTop[2]+side[1]]
    const p2=[qBot[0]+side[0]*.52,qBot[1],qBot[2]+side[1]*.52]
    const p3=[qBot[0]-side[0]*.52,qBot[1],qBot[2]-side[1]*.52]
    const hint=[qTop[0],.5,qTop[2]+.5]
    bt.quad(p0,p1,p2,p3,col,col,col2,col2,hint)
    // 叶尖小三角，柔化边缘
    const tip=[qBot[0]+side[0]*.08,qBot[1]-.001,qBot[2]+sin(u)*.003]
    bt.tri(p3,p2,tip,col2,col2,shade(col,.84),hint)
   }
  }
  for(let l=0;l<3;l++){
   const u=.12+r()*.76, f=.74+r()*.22
   const c0=pAt(ribPts[k],f),c1=pAt(ribPts[k+1],f)
   const cx=lerp(c0[0],c1[0],u),cy=lerp(c0[1],c1[1],u),cz=lerp(c0[2],c1[2],u)
   const ll=.008+r()*.007, la=r()*TAU
   const col=leafPal[floor(r()*leafPal.length)]
   const tip=[cx+cos(la)*ll,cy+.0025,cz+sin(la)*ll]
   const side=[-sin(la)*ll*.44,0,cos(la)*ll*.44]
   bt.tri([cx,cy,cz],[tip[0]+side[0],tip[1]-.001,tip[2]+side[2]],[tip[0]-side[0],tip[1]-.001,tip[2]-side[2]],shade(col,.86),shade(col,1.06),shade(col,.96),[0,1,0])
  }
 }
 for(let i=0;i<44;i++){
  const a=-1.65+r()*3.3, f=.80+r()*.20
  const q=ribPts[clamp(floor((a+1.78)/3.56*(ribs-1)),0,ribs-1)]
  const p=pAt(q,f)
  const ll=.007+r()*.008, la=r()*TAU
  const col=leafPal[floor(r()*leafPal.length)]
  const y=p[1]+.0015+r()*.002
  const tip=[p[0]+cos(la)*ll,y+.002,p[2]+sin(la)*ll]
  const side=[-sin(la)*ll*.43,0,cos(la)*ll*.43]
  bt.tri([p[0],y,p[2]],[tip[0]+side[0],tip[1]-.001,tip[2]+side[2]],[tip[0]-side[0],tip[1]-.001,tip[2]-side[2]],shade(col,.84),shade(col,1.05),shade(col,.94),[0,1,0])
 }
 // 4) 干草茅披：檐口垂草、顶面覆草，增加厚实感
 const dryPal=DRY_PAL.map(h=>C(h))
 const strawPal=['#b09a61','#9b8550','#c0aa72','#857342','#a8925a'].map(h=>C(h))
 for(let k=0;k<ribs-1;k++){
  const A=ribPts[k],B=ribPts[k+1]
  for(let s=0;s<4;s++){
   const u=.08+r()*.84
   const topF=.46+r()*.36, botF=.04+r()*.18
   const at=pAt(A,topF), bt2=pAt(B,topF)
   const ab=pAt(A,botF), bb=pAt(B,botF)
   const qTop=[lerp(at[0],bt2[0],u),lerp(at[1],bt2[1],u),lerp(at[2],bt2[2],u)]
   const qBot=[lerp(ab[0],bb[0],u),lerp(ab[1],bb[1],u),lerp(ab[2],bb[2],u)]
   const c=dryPal[floor(r()*dryPal.length)]
   for(let g=0;g<5;g++){
    const gu=(g-2)*.0014+(r()-.5)*.0018
    const col=shade(c,.74+.34*r())
    const w=.0009+r()*.0010
    const bx=qTop[0]+gu, bz=qTop[2]+gu*.8
    const tx=qBot[0]+gu+(r()-.5)*.004, tz=qBot[2]+gu*.8+(r()-.5)*.004
    bt.tri([bx-w,qTop[1]-.001,bz],[bx+w,qTop[1]-.001,bz],[tx+u*w,qBot[1]-.002,qBot[2]+u*gu],shade(col,.86),col,shade(col,.72),[0,1,0])
   }
  }
 }
 for(let i=0;i<90;i++){
  const a=-1.58+r()*3.16, f=.18+r()*.76
  const q=ribPts[clamp(floor((a+1.78)/3.56*(ribs-1)),0,ribs-1)]
  const p=pAt(q,f)
  const c=strawPal[floor(r()*strawPal.length)]
  const la=r()*TAU, ll=.007+r()*.010
  const w=.0010+r()*.0012
  const x1=p[0]+cos(la)*ll, z1=p[2]+sin(la)*ll
  const y=p[1]+.001+r()*.002
  const sx=-sin(la)*w, sz=cos(la)*w
  bt.tri([p[0]-sx,y,p[2]-sz],[p[0]+sx,y+.0005,p[2]+sz],[x1,y+.0025+cos(la)*.003,z1],shade(c,.8),shade(c,.94),c,[0,1,0])
 }
 // 5) 地铺：厚干草与落叶垫层，中央略隆起
 for(let i=0;i<130;i++){
  const ang=r()*TAU, rr=sqrt(r())*.040
  const x=cos(ang)*rr*.96, z=sin(ang)*rr*.80-.004
  const mound=.0012+.0038*(1-min(1,rr/.040))
  const y=mound+r()*.0012
  const la=r()*TAU, ll=.006+r()*.011, w=.0011+r()*.0015
  const sx=-sin(la)*w, sz=cos(la)*w
  const c=i%3===0?dryPal[floor(r()*dryPal.length)]:strawPal[floor(r()*strawPal.length)]
  const col=shade(c,.78+.34*r())
  const x1=x+cos(la)*ll, z1=z+sin(la)*ll
  bt.tri([x-sx,y,z-sz],[x+sx,y+.0004,z+sz],[x1,y+.0015,z1],shade(col,.82),shade(col,.94),col,[0,1,0])
  bt.tri([x-sx,y,z-sz],[x1,y+.0015,z1],[x+cos(la+.5)*ll*.55-sx*.3,y+.0005,z+sin(la+.5)*ll*.55-sz*.3],shade(col,.78),col,shade(col,.9),[0,1,0])
 }
 for(let i=0;i<38;i++){
  const a=r()*TAU, rr=sqrt(r())*.034
  const x=cos(a)*rr, z=sin(a)*rr*.82-.004
  const y=.0018+.004*(1-min(1,rr/.034))+(r()-.5)*.001
  const ll=.006+r()*.007, la=r()*TAU
  const col=leafPal[floor(r()*leafPal.length)]
  const tip=[x+cos(la)*ll,y+.002,z+sin(la)*ll]
  const side=[-sin(la)*ll*.42,0,cos(la)*ll*.42]
  bt.tri([x,y,z],[tip[0]+side[0],tip[1]-.001,tip[2]+side[2]],[tip[0]-side[0],tip[1]-.001,tip[2]-side[2]],shade(col,.72),shade(col,.94),shade(col,.82),[0,1,0])
 }
}

// ---------------------------------------------------------------------------
// 主场景摆放
// ---------------------------------------------------------------------------
function insideFire(x,y){
 const dx=(x+.14)*cos(y),dy=y-.42
 return dx*dx+dy*dy<.084*.084
}
function insideCaveFoot(x,y){
 const dx=(x+.303)*cos(.46),dy=y-.478
 return (dx*dx)/(.122*.122)+(dy*dy)/(.083*.083)<1
}
function insideShelterFoot(x,y){
 const dx=(x+.15)*cos(.55),dy=y-.55
 return (dx*dx)/(.096*.096)+(dy*dy)/(.088*.088)<1
}
function insideClearing(x,y){
 const dx=(x+.175)*cos(.47),dy=y-.485
 return (dx*dx)/(.142*.142)+(dy*dy)/(.104*.104)<1
}
function blockedMain(x,y){
 if(Math.hypot(x+.285,y-.324)<.058||Math.hypot(x+.03,y-.399)<.054||Math.hypot(x+.047,y-.579)<.076)return true
 return insideFire(x,y)||insideCaveFoot(x,y)||insideShelterFoot(x,y)||insideClearing(x,y)||x<-.428||x>.142||y<.212||y>.652
}

function addMainProps(bt,basis){
 const r=rng(4401)
 bt.at(-.382,.296,.27); fallenLog(bt,.079,.0125,11,{moss:1})
 bt.at(-.414,.246,-.42); fallenLog(bt,.052,.0087,23,{moss:.7,stubs:1,segs:5,sides:8})
 for(const [x,y,sc,sd] of [[-.404,.385,.95,31],[-.246,.622,1.05,37],[-.044,.313,.86,43]]){
  bt.at(x,y,r()*TAU); berryBush(bt,sc,sd)
 }
 for(const [x,y,sc,sd] of [[-.405,.352,1.0,51],[-.354,.596,.9,55],[-.199,.272,.55,59],[-.252,.615,.8,63],[-.106,.662,.58,67],[-.418,.53,.78,71]]){
  bt.at(x,y,r()*TAU); fern(bt,sc,sd)
 }
 for(const [x,y,len,yaw,sd] of [[-.374,.343,.045,.4,81],[-.269,.563,.054,-.3,85],[-.062,.469,.041,.9,89],[-.346,.331,.035,-.7,93],[-.414,.582,.039,.2,97],[.046,.556,.044,-.5,101]]){
  bt.at(x,y,0); dryBranch(bt,len,yaw,sd)
 }
 for(const [x,y,n,col,sd] of [[-.055,.493,4,'#f1e9cd',111],[.074,.306,3,'#e8d36a',117],[-.397,.246,4,'#c9b5e0',123],[-.329,.228,3,'#f1e9cd',129],[-.077,.646,4,'#e8d36a',135],[.081,.462,3,'#d9b7d4',141]]){
  bt.at(x,y,0); wildflowers(bt,n,col,sd)
 }
 for(const [x,y,rx,rz,sd] of [[-.397,.437,.028,.018,151],[-.335,.521,.026,.016,153],[-.252,.359,.024,.015,157],[-.183,.39,.018,.012,159],[-.372,.267,.022,.014,161],[-.396,.316,.018,.012,163]]){
  bt.at(x,y,0); mossPatch(bt,0,0,rx,rz,sd,.0009)
 }
 for(let i=0;i<24;i++){
  let x=0,y=0,ok=false
  for(let t=0;t<12&&!ok;t++){
   x=-.415+r()*.55; y=.22+r()*.42
   if(!blockedMain(x,y))ok=true
  }
  if(!ok)continue
  const s=.0045+r()*.0075
  bt.at(x,y,r()*TAU)
  rockChunk(bt,0,s*.55,0,s,s*.72,s*.9,C(ROCK_PAL[floor(r()*ROCK_PAL.length)]),200+i*7,{sides:5,yaw:r()*TAU,moss:r()<.35?.55:0})
 }
 let placed=0
 for(let t=0;t<420&&placed<58;t++){
  const x=-.424+r()*.562, y=.215+r()*.432
  if(blockedMain(x,y))continue
  const dry=vnoise(x*9+3.1,y*9-1.4)>.56
  const pal=(dry?GRASS_DRY:GRASS_GREEN)
  const pick=floor(r()*3)*2
  const sub=[pal[pick%pal.length],pal[(pick+1)%pal.length],pal[(pick+2)%pal.length]]
  const hMax=.016+r()*.019
  bt.at(x,y,r()*TAU)
  grassTuft(bt,4+floor(r()*5),hMax*.45,hMax,.010+r()*.014,sub,310+t*7,.9+r()*.25)
  placed++
 }
 for(const [x,y,sd] of [[-.405,.335,411],[-.236,.352,415],[-.34,.565,419]]){
  if(blockedMain(x,y))continue
  bt.at(x,y,r()*TAU)
  grassTuft(bt,5,.006,.019,.011,[GRASS_GREEN[0],GRASS_GREEN[2],GRASS_GREEN[4]],sd,.9)
 }
 const ar=rng(4477)
 for(const [x,y,sc,sd] of [[-.408,.405,.9,171],[-.262,.632,1.0,175],[-.054,.340,.85,179],[-.338,.558,.8,183],[-.086,.668,.75,187],[.048,.338,.8,191],[-.416,.575,.9,195]]){
  if(blockedMain(x,y))continue
  bt.at(x,y,ar()*TAU)
  heatherClump(bt,sc,sd)
 }
 for(const [cx,cy,sd] of [[-.402,.396,211],[-.250,.612,217],[-.040,.322,223],[-.356,.580,229],[.044,.582,233]]){
  if(blockedMain(cx,cy))continue
  for(let k=0;k<3;k++){
   const ox=(ar()-.5)*.010, oz=(ar()-.5)*.010
   const sx=.013+ar()*.007, sy=.007+ar()*.004, sz=.011+ar()*.006
   const x=cx+ox,y=cy+oz
   if(blockedMain(x,y))continue
   bt.at(x,y,ar()*TAU)
   rockChunk(bt,0,sy*.55+k*sy*.55,0,sx,sy,sz,C(GRANITE_COOL[(sd+k)%GRANITE_COOL.length]),sd*3+k*7,{sides:5,yaw:ar()*TAU,moss:.55,mossCols:MOSS_COOL})
  }
 }
}

// ---------------------------------------------------------------------------
// 敌营：克制版小岩洞 + 草丛（与 clanArt 共用 r.x/r.y 与朝向）
// ---------------------------------------------------------------------------
function addRivalScatter(bt,f){
 bt.m.identity()
 const r=rng(730+f*61)
 const tint=TINT_RIVAL[f]
 const pal=f===0?GRASS_GREEN:f===1?[GRASS_GREEN[0],GRASS_GREEN[1],GRASS_GREEN[2],GRASS_GREEN[3],GRASS_GREEN[5]]:GRASS_DRY
 for(let i=0;i<3;i++){
  const x=(r()-.5)*.10,z=-.072+(r()-.5)*.035
  mossPatch(bt,x,z,.016+r()*.012,.011+r()*.009,810+i*13+f,.0009)
 }
 for(const [x,y,z,sx,sy,sz,sd] of [[-.062,.006,-.055,.014,.010,.013,1],[.060,.005,-.048,.012,.008,.012,2],[-.072,.004,-.015,.010,.007,.010,3],[.070,.004,-.012,.011,.007,.011,4],[.015,.004,-.105,.013,.009,.012,5]]){
  rockChunk(bt,x,y,z,sx,sy,sz,C(ROCK_PAL[(sd+f*3)%ROCK_PAL.length]),880+sd*7+f,{sides:5,yaw:r()*TAU,moss:.5,tint})
 }
 let placed=0
 for(let t=0;t<160&&placed<14;t++){
  const a=r()*TAU,rad=.060+r()*.041
  const x=cos(a)*rad,z=sin(a)*rad*.9
  if(z<-.035&&abs(x)<.058)continue
  if((x*x)/(.070*.070)+((z+.074)*(z+.074))/(.052*.052)<1)continue
  const fdx=x,fdz=z-.026
  if(fdx*fdx+fdz*fdz<.046*.046)continue
  const hMax=.012+r()*.015
  const pick=floor(r()*3)*2
  const sub=[pal[pick%pal.length],pal[(pick+1)%pal.length],pal[(pick+2)%pal.length]]
  grassTuft(bt,4+floor(r()*4),hMax*.45,hMax,.009+r()*.012,sub,950+t*5+f*101,.82+r()*.22)
  placed++
 }
}

function addCaveAlpineTrees(bt){
 const trees=[
  ['pine',-.128,-.115,.158,.35],
  ['pine',.118,-.126,.140,1.65],
  ['pine',-.178,-.012,.124,2.70],
  ['birch',.150,-.062,.132,.90],
  ['birch',-.020,-.176,.118,2.15]
 ]
 for(const [kind,ox,oz,h,yaw] of trees){
  bt.at(CAVE[0],CAVE[1],CAVE_YAW+yaw,ox,0,oz)
  if(kind==='pine')pine(bt,h);else birch(bt,h)
 }
}

// ---------------------------------------------------------------------------
// 导出
// ---------------------------------------------------------------------------
export function createWildCamp(root,basis){
 const litMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
 const darkMat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})

 const bLit=new Batch(basis), bDark=new Batch(basis)
 bLit.at(CAVE[0],CAVE[1],CAVE_YAW,0,0,0,.86); bDark.at(CAVE[0],CAVE[1],CAVE_YAW,0,0,0,.86)
 buildCave(bLit,bDark,{seed:1701,detail:true,moss:1,tint:TINT_PLAYER})
 buildSlabBase(bLit)
 addCaveAlpineTrees(bLit)
 addMainProps(bLit,basis)
 const mainLit=bLit.make(root,litMat,'wildCampLit',true,true)
 const mainDark=bDark.make(root,darkMat,'wildCampDark',false,false)

 const artMeshes=[]
 for(let f=0;f<3;f++){
  const ba=new Batch(basis)
  ba.at(CAVE[0],CAVE[1],CAVE_YAW,0,0,0,.86)
  buildArtOverlay(ba,f)
  const m=ba.make(root,litMat,'wildCampArt'+f,false,true)
  artMeshes.push(m)
 }

 const bShelter=new Batch(basis)
 bShelter.at(SHELTER[0],SHELTER[1],.05)
 buildShelter(bShelter)
 const shelterMesh=bShelter.make(root,litMat,'wildCampShelter',true,true)
 const shelterGeo=shelterMesh.geometry
 const shelterTris=floor(shelterGeo.attributes.position.count/3)

 const rivalGroups=[]
 for(let f=0;f<3;f++){
  const g=new T.Group(); g.name='rivalWildCamp'+f; g.visible=false; root.add(g)
  const bl=new Batch(basis),bd=new Batch(basis)
  bl.m.identity(); bd.m.identity()
  const scale=f===0?.61:f===1?.65:.60
  const place=new T.Matrix4().makeTranslation(0,0,-.071).multiply(new T.Matrix4().makeScale(scale,scale,scale))
  bl.m.copy(place); bd.m.copy(place)
  buildCave(bl,bd,{
   seed:3101+f*173,detail:false,
   moss:f===1?1.15:f===0?1.0:.78,
   tint:TINT_RIVAL[f]
  })
  addRivalScatter(bl,f)
  const rl=bl.make(g,litMat,'rivalWildCampLit'+f,true,true)
  const rd=bd.make(g,darkMat,'rivalWildCampDark'+f,false,false)
  rl.visible=true; rd.visible=true
  rivalGroups.push(g)
 }

 const _m=new T.Matrix4(),_rot=new T.Matrix4()
 function rivalYaw(lon,lat){
  const dx=cos(lat)*(TARGET[0]-lon), dz=-(TARGET[1]-lat)
  return atan2(dx,dz)
 }
 return function(t,time){
  const s=t&&t.society
  const wild=!!(s&&typeof s==='object'&&t.level===0)
  mainLit.visible=wild
  mainDark.visible=wild
  const pf=s&&Number.isInteger(s.player)&&s.player>=0&&s.player<3?s.player:0
  for(let f=0;f<3;f++)artMeshes[f].visible=wild&&f===pf
  if(wild&&s&&s.dawn>=1){
   shelterMesh.visible=true
   let n=shelterTris
   if(s.dawn===1){
    const p=clamp(Number(t.dawnInfo&&t.dawnInfo.progress)||0,0,1)
    n=Math.min(shelterTris,floor(p*shelterTris))
   }
   shelterGeo.setDrawRange(0,n*3)
  }else shelterMesh.visible=false
  const rivals=Array.isArray(s?.rivals)?s.rivals:null
  for(let f=0;f<3;f++)rivalGroups[f].visible=false
  if(rivals){
   for(let i=0;i<rivals.length&&i<4;i++){
    const r=rivals[i]
    if(!r||typeof r!=='object')continue
    const id=floor(r.id)
    if(!(id>=0&&id<3)||id===pf)continue
    if(!(r.level===0))continue
    let lon=r.x,lat=r.y
    if(!Number.isFinite(lon)||!Number.isFinite(lat)){
     const fb=i===0?[-.92,.18]:[.69,.272]
     lon=fb[0];lat=fb[1]
    }
    const yaw=rivalYaw(lon,lat)
    _m.copy(basis(lon,lat,1.009))
    if(Number.isFinite(yaw))_m.multiply(_rot.makeRotationY(yaw))
    const g=rivalGroups[id]
    _m.decompose(g.position,g.quaternion,g.scale)
    g.visible=true
   }
  }
 }
}
