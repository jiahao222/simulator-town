// clanArt.js — 三氏族标识与两座敌神营地（独立模块，仅由 land.js 每帧调用）
// 静态几何合并为每个氏族每级 1 个网格；旗帜合并为 1 个动态网格；人物/炊烟用 InstancedMesh。
import * as T from 'three'
import {FACTIONS,CAMP_SITES} from './factions.js'

const {sin,cos,sqrt,abs,PI,floor,min,max,atan2}=Math, TAU=PI*2
const Y=[0,1,0], Z=[0,0,1]
const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const vlen=a=>sqrt(dot(a,a))
const norm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l]}

const _pal=new Map()
function C(hex,f=1){
 let a=_pal.get(hex)
 if(!a){const c=new T.Color(hex);a=[c.r,c.g,c.b];_pal.set(hex,a)}
 return f===1?a:[a[0]*f,a[1]*f,a[2]*f]
}
const shade=(c,f)=>[c[0]*f,c[1]*f,c[2]*f]
function rng(seed){
 let s=(seed>>>0)||1
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}
const FCOL=FACTIONS.map(f=>f&&f.color?f.color:'#d0c090')
const FNAME=FACTIONS.map(f=>f&&f.name?f.name:'氏族')
const FDARK=['#27586f','#355a32','#7a391f']
const FLIGHT=['#8fdde6','#c7df9c','#ffbf8a']

const STRAW=['#75633c','#8f7a49','#a68d55','#6a5834','#b39a60','#847044','#9c854f']
const STONE=['#5c5a52','#6d685c','#7b7567','#50514b','#8a8272','#5e574c','#76776c']
const BARK=['#4b382a','#5a4333','#3f3024','#634a37','#54402f','#6a503b']
const HIDE=['#8f5e3f','#a06e4a','#7b4d33','#ad7a54','#68412c','#966341']
const BONE='#d9c7a0', ROPE='#a78c60', CUTWOOD='#c19a65', CHAR='#2c231d', SKIN='#b47a52'

// ---------------------------------------------------------------------------
// 顶点色合并器（所有静态资产在构建期烘焙进同一 position/color 数组）
// ---------------------------------------------------------------------------
class Batch{
 constructor(seed=1){this.p=[];this.c=[];this.r=rng(seed)}
 v(p,col){this.p.push(p[0],p[1],p[2]);this.c.push(col[0],col[1],col[2])}
 tri(a,b,c,ca,cb=ca,cc=ca,hint=Y){
  if(dot(cross(sub(b,a),sub(c,a)),hint)<0){const t=b;b=c;c=t;const tc=cb;cb=cc;cc=tc}
  this.v(a,ca);this.v(b,cb);this.v(c,cc)
 }
 quad(a,b,c,d,ca,cb=ca,cc=ca,cd=ca,hint=Y){this.tri(a,b,c,ca,cb,cc,hint);this.tri(a,c,d,ca,cc,cd,hint)}
 triD(a,b,c,ca,cb=ca,cc=ca,hint=Z,back=.62){
  this.tri(a,b,c,ca,cb,cc,hint)
  this.tri(a,b,c,shade(ca,back),shade(cb,back),shade(cc,back),mul(hint,-1))
 }
 quadD(a,b,c,d,ca,cb=ca,cc=ca,cd=ca,hint=Z,back=.62){
  this.quad(a,b,c,d,ca,cb,cc,cd,hint)
  this.quad(a,b,c,d,shade(ca,back),shade(cb,back),shade(cc,back),shade(cd,back),mul(hint,-1))
 }
 grid(nu,nv,fn,colFn,hint=Y){
  const pts=[],cols=[]
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
   const u=i/nu,v=j/nv
   pts.push(fn(u,v));cols.push(colFn(u,v))
  }
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
   const a=pts[j*(nu+1)+i],b=pts[j*(nu+1)+i+1]
   const c=pts[(j+1)*(nu+1)+i+1],d=pts[(j+1)*(nu+1)+i]
   const ca=cols[j*(nu+1)+i],cb=cols[j*(nu+1)+i+1]
   const cc=cols[(j+1)*(nu+1)+i+1],cd=cols[(j+1)*(nu+1)+i]
   const h=typeof hint==='function'?hint((i+.5)/nu,(j+.5)/nv):hint
   this.quad(a,b,c,d,ca,cb,cc,cd,h)
  }
 }
 doubleGrid(nu,nv,fn,colFn,hint=Y,back=.56){
  this.grid(nu,nv,fn,colFn,hint)
  const h2=typeof hint==='function'?()=>mul(hint(.5,.5),-1):mul(hint,-1)
  this.grid(nu,nv,fn,(u,v)=>shade(colFn(u,v),back),h2)
 }
 solid(c,u,v,w,color){
  const cc=typeof color==='string'?C(color):color
  const axes=[[u,v,w,1],[u,w,v,.94],[v,w,u,.9]]
  for(const [a,d,n,sh] of axes)for(const k of [-1,1]){
   const dir=mul(n,k),o=add(c,dir),p=add(o,a,-1),q=add(o,a)
   const f=k>0?sh:(dir[1]<-.5?.6:.76)
   this.quad(add(p,d,-1),add(q,d,-1),add(q,d),add(p,d),shade(cc,f),shade(cc,f),shade(cc,f),shade(cc,f),dir)
  }
 }
 block(cx,cy,cz,w,h,d,color,ry=0){
  const cs=cos(ry),sn=sin(ry)
  this.solid([cx,cy,cz],[cs*w*.5,0,-sn*w*.5],[0,h*.5,0],[sn*d*.5,0,cs*d*.5],color)
 }
 rod(a,b,ra,rb,sides,ca,cb=ca,o={}){
  const axis=sub(b,a),L=vlen(axis)
  if(L<1e-7)return
  const az=mul(axis,1/L)
  const ref=abs(az[1])>.93?Z:Y
  const u=norm(cross(ref,az)),v=cross(az,u)
  const colA=typeof ca==='string'?C(ca):ca, colB=typeof cb==='string'?C(cb):cb
  const jitter=o.jitter||0, A=[],B=[]
  for(let i=0;i<sides;i++){
   const t=TAU*i/sides+(o.phase||0)
   const dir=add(mul(u,cos(t)),mul(v,sin(t)))
   const j1=jitter?1+(this.r()-.5)*jitter:1,j2=jitter?1+(this.r()-.5)*jitter:1
   A.push(add(a,dir,ra*j1)); B.push(add(b,dir,rb*j2))
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides
   const hint=norm(add(add(sub(A[i],a),sub(A[j],a)),[1e-7,0,0]))
   const f1=jitter?1+(this.r()-.5)*jitter*.95:1,f2=jitter?1+(this.r()-.5)*jitter*.95:1
   this.quad(A[i],A[j],B[j],B[i],shade(colA,f1),shade(colA,f1),shade(colB,f2),shade(colB,f2),hint)
  }
  if(o.capA!==false){
   const ca0=typeof o.capA==='string'?C(o.capA):(o.capA||shade(colA,.74)),ctr=o.capStart||ca0
   for(let i=0;i<sides;i++){const j=(i+1)%sides,cf=i%2?shade(ca0,.86):ca0;this.tri(a,A[i],A[j],ctr,cf,cf,mul(az,-1))}
  }
  if(o.capB!==false){
   const cb0=typeof o.capB==='string'?C(o.capB):(o.capB||shade(colB,.82)),ctr=o.capEnd||cb0
   for(let i=0;i<sides;i++){const j=(i+1)%sides,cf=i%2?cb0:shade(cb0,.88);this.tri(b,B[i],B[j],ctr,cf,cf,az)}
  }
 }
 frustum(y0,y1,r0,r1,sides,phase,c0,c1,o={}){
  const cx=o.cx||0,cz=o.cz||0
  const ca=typeof c0==='string'?C(c0):c0, cb=typeof c1==='string'?C(c1):c1
  const jitter=o.jitter||0, bot=[],top=[]
  for(let i=0;i<sides;i++){
   const a=phase+TAU*i/sides,j1=jitter?1+(this.r()-.5)*jitter:1,j2=jitter?1+(this.r()-.5)*jitter:1
   bot.push([cx+sin(a)*r0*j1,y0,cz+cos(a)*r0*j1])
   top.push([cx+sin(a)*r1*j2,y1,cz+cos(a)*r1*j2])
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides,a=phase+TAU*(i+.5)/sides
   const hint=[sin(a),.12,cos(a)]
   const f0=o.weave?(i%2?.86:1.08):1,f1=o.weave?(i%2?.95:1.06):1
   this.quad(bot[i],bot[j],top[j],top[i],shade(ca,f0),shade(ca,f0),shade(cb,f1),shade(cb,f1),hint)
  }
  if(o.capTop){
   const col=o.topColor?(typeof o.topColor==='string'?C(o.topColor):o.topColor):shade(cb,.96),mid=[cx,y1,cz]
   for(let i=0;i<sides;i++){const j=(i+1)%sides;this.tri(mid,top[i],top[j],col,col,col,Y)}
  }
  if(o.capBot){
   const col=o.botColor?(typeof o.botColor==='string'?C(o.botColor):o.botColor):shade(ca,.56),mid=[cx,y0,cz]
   for(let i=0;i<sides;i++){const j=(i+1)%sides;this.tri(mid,bot[i],bot[j],col,col,col,mul(Y,-1))}
  }
 }
 rock(cx,cy,cz,rx,ry,rz,hex,o={}){
  const n=o.sides||6,phase=o.phase!==undefined?o.phase:this.r()*TAU
  const base=typeof hex==='string'?C(hex):hex
  const top=[cx+(this.r()-.5)*rx*.32,cy+ry*(.72+this.r()*.28),cz+(this.r()-.5)*rz*.32]
  const ringT=[],ringB=[]
  for(let i=0;i<n;i++){
   const a=phase+TAU*i/n+(this.r()-.5)*.22,rad=.76+.36*this.r()
   ringT.push([cx+sin(a)*rx*rad*.7,cy+ry*(.1+this.r()*.34),cz+cos(a)*rz*rad*.7])
   ringB.push([cx+sin(a)*rx*rad,cy-ry*(.16+this.r()*.34),cz+cos(a)*rz*rad])
  }
  for(let i=0;i<n;i++){
   const j=(i+1)%n,f=.84+this.r()*.32
   const tc=shade(base,min(1.24,f*1.02)),bc=shade(base,f*.62)
   this.tri(top,ringT[i],ringT[j],tc,tc,tc,Y)
   const hint=[(ringB[i][0]+ringB[j][0])*.5-cx,ry*.25,(ringB[i][2]+ringB[j][2])*.5-cz]
   this.quad(ringT[i],ringT[j],ringB[j],ringB[i],tc,tc,bc,bc,hint)
  }
 }
 disk(cx,cz,y,rx,rz,color,o={}){
  const n=o.sides||18,phase=o.phase||0,base=typeof color==='string'?C(color):color
  const bump=o.bump||0,pts=[]
  for(let i=0;i<n;i++){
   const a=phase+TAU*i/n,rad=.9+.12*this.r()
   pts.push([cx+sin(a)*rx*rad,y,cz+cos(a)*rz*rad])
  }
  const ctr=[cx,y+bump,cz]
  for(let i=0;i<n;i++){
   const j=(i+1)%n,col=shade(base,.86+this.r()*.24)
   this.tri(ctr,pts[i],pts[j],col,col,col,Y)
  }
 }
 make(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
 }
}

// ---------------------------------------------------------------------------
// 小工具：朝向、地面、祭火坑
// ---------------------------------------------------------------------------
const clamp=(v,a,b)=>v<a?a:v>b?b:v
const yawTo=(cx,cz,tx=0,tz=.026)=>atan2(tx-cx,tz-cz)
const FIRE_Z=.026, TOTEM_Z=-.058, CAMP_R=.112

function groundPatch(b,fid){
 // 取消原来平涂的大棕圆垫：不再铺整块实心圆盘，只留贴地草丛、脚印、木屑、碎石和落枝；
 // 柔和的边缘渐隐接触阴影由独立的透明径向贴片承担（见 createClanArt）。
 const ry=rng(720+fid*313)
 const grassCols=fid===0?['#65775a','#7a8a62','#52664c']:fid===1?['#667443','#7d8952','#505f36']:['#6f6845','#867b4d','#5b5538']
 const dirt=['#594a35','#514430','#605038']
 // 沿火塘—寨门与屋舍间踩出的零散脚印（很薄的贴地色片，不是连续圆垫）
 const paths=[
  [[0,FIRE_Z],[0,.094]],
  [[-.040,.030],[-.028,.060]],
  [[.040,.026],[.028,.060]],
  [[0,-.014],[0,-.070]]
 ]
 for(let pi=0;pi<paths.length;pi++){
  const [a,bp]=paths[pi],n=pi===0?7:4
  for(let k=0;k<n;k++){
   const t=(k+.35)/n
   const x=a[0]+(bp[0]-a[0])*t+(k%2?1:-1)*.0028+((ry()-.5)*.003)
   const z=a[1]+(bp[1]-a[1])*t+ (ry()-.5)*.004
   if(x*x+z*z>.085*.085)continue
   b.rock(x,.00125,z,.0017+ry()*.0011,.00028,.0028+ry()*.0012,C(dirt[(k+fid)%dirt.length],.94+ry()*.12),{sides:4,phase:k*1.3})
  }
 }
 // 外围与设施缝隙的草簇（细叶贴地生长，打断营地边缘硬轮廓）
 for(let i=0;i<30;i++){
  const a=i*TAU/30+(ry()-.5)*.34,rr=.070+ry()*.048
  const x=sin(a)*rr,z=cos(a)*rr
  if(z>.055&&abs(x)<.025)continue // 寨门踏道留空
  const n=2+floor(ry()*3),g=grassCols[(i+fid)%grassCols.length]
  for(let k=0;k<n;k++){
   const dx=(ry()-.5)*.006,dz=(ry()-.5)*.006,hh=.006+ry()*.010
   b.rod([x+(ry()-.5)*.002,.0011,z+(ry()-.5)*.002],[x+dx,.0011+hh,z+dz],.00055,.00013,3,C(g,.88+ry()*.22),C(FLIGHT[fid],.72+ry()*.15),{capA:false,capB:false})
  }
 }
 // 木屑、碎树皮、陶片与细石散落（中心密、外缘疏，自然过渡）
 for(let i=0;i<40;i++){
  const a=ry()*TAU,rr=.030+sqrt(ry())*.086
  const x=sin(a)*rr,z=cos(a)*rr
  if(x*x+(z-FIRE_Z)*(z-FIRE_Z)<.008*.008)continue
  const kind=ry()
  if(kind<.46){
   b.rock(x,.0015+ry()*.0012,z,.0012+ry()*.0022,.00055+ry()*.0009,.0007+ry()*.0021,C(STONE[(i+fid)%STONE.length],.88+ry()*.18),{sides:4,phase:i})
  }else if(kind<.82){
   b.rock(x,.0014+ry()*.0010,z,.0014+ry()*.0030,.00045+ry()*.0006,.0007+ry()*.0016,C(i%3?CUTWOOD:BARK[(i+fid)%6],.82+ry()*.2),{sides:4,phase:i*1.7})
  }else{
   b.rock(x,.0014,z,.0011+ry()*.0014,.00055+ry()*.0005,.0010+ry()*.0014,C(i%2?HIDE[(i+3)%6]:'#9b6a4a',.82),{sides:4,phase:i*.7})
  }
 }
 // 少量落枝
 for(let i=0;i<7;i++){
  const a=ry()*TAU,rr=.045+ry()*.060
  const x=sin(a)*rr,z=cos(a)*rr,aa=ry()*TAU,L=.006+ry()*.008
  b.rod([x,.0019,z],[x+cos(aa)*L,.0016+ry()*.0014,z+sin(aa)*L],.00072,.00048,4,C(BARK[(i+fid)%6],.88),C(BARK[(i+fid+2)%6],.95),{capA:CUTWOOD,capB:CUTWOOD,jitter:.12})
 }
}

function firePit(b,cx,cz,r,seed){
 const rr=rng(seed)
 b.disk(cx,cz,.0028,r*.92,r*.92,C('#2f2822'),{sides:11,phase:seed,bump:-.0006})
 // 石圈
 const n=9
 for(let i=0;i<n;i++){
  const a=i*TAU/n+.2
  b.rock(cx+sin(a)*r*.92,.0042,cz+cos(a)*r*.92,r*.30,.0050,r*.28,C(STONE[(i+seed)%STONE.length],.86),{sides:5})
 }
 // 交叉柴薪
 for(let k=0;k<4;k++){
  const a=k*PI*.25+.35+seed*.1, L=r*.65
  const p0=[cx+sin(a)*L,.0038,cz+cos(a)*L], p1=[cx-sin(a)*L*.75,.0045,cz-cos(a)*L*.75]
  b.rod(p0,p1,r*.095,r*.080,5,C('#2b211a'),C('#3a2b20'),{capA:CUTWOOD,capB:CHAR,jitter:.12})
 }
 // 炭火余烬
 for(let k=0;k<5;k++){
  const a=rr()*TAU, d=rr()*r*.42
  b.rock(cx+sin(a)*d,.0052,cz+cos(a)*d,r*.13,r*.08,r*.12,C(k%2?'#b64d20':'#e3822e'),{sides:4})
 }
}

// ---------------------------------------------------------------------------
// 主图腾：三族神像（涅拉 / 赫恩 / 布兰），剪影与雕刻各不相同
// ---------------------------------------------------------------------------
function waveBand(b,x,z,y,w,d,colA,colB,seg=4,thick=.0016){
 for(let s=0;s<seg;s++){
  const u0=s/seg,u1=(s+1)/seg
  const p0=[x-w*.5+w*u0,y+sin(u0*TAU*1.5)*thick*1.6,z+d*.5]
  const p1=[x-w*.5+w*u1,y+sin(u1*TAU*1.5)*thick*1.6,z+d*.5]
  b.rod(p0,p1,thick,thick,4,colA,colB,{capA:false,capB:false})
 }
}

function totemRiver(b,x,z,H,level,seed){
 const w=H*.22,d=H*.17
 // 鱼尾基座与卵石
 b.rock(x-w*.55,.005,z+d*.16,w*.65,w*.26,w*.6,C(STONE[(seed+1)%STONE.length],.9),{sides:6})
 b.rock(x+w*.55,.005,z+d*.14,w*.62,w*.24,w*.58,C(STONE[(seed+4)%STONE.length],.94),{sides:6})
 b.rod([x,H*.08,z-d*.10],[x-w*.95,H*.025,z-d*.62],w*.20,w*.06,4,C('#4f8391'),C(FCOL[0]),{capB:C(FCOL[0]),jitter:.08})
 b.rod([x,H*.08,z-d*.10],[x+w*.95,H*.025,z-d*.62],w*.20,w*.06,4,C('#4f8391'),C(FCOL[0]),{capB:C(FCOL[0]),jitter:.08})
 // 主干（流动感的 S 形分段）
 b.rod([x,0,z],[x+w*.10,H*.34,z],w*.52,w*.46,7,C('#3f3530'),C('#4c4038'),{capA:false,jitter:.08})
 b.rod([x+w*.10,H*.34,z],[x-w*.06,H*.60,z],w*.46,w*.40,7,C('#4c4038'),C('#5a4a3e'),{capA:false,capB:false,jitter:.08})
 b.rod([x-w*.06,H*.60,z],[x,H*.80,z],w*.40,w*.34,7,C('#5a4a3e'),C('#6a5440'),{capA:false,capB:false,jitter:.08})
 // 蓝/赭绘环带
 b.frustum(H*.17,H*.21,w*.55,w*.53,8,0,C(FDARK[0]),C(FCOL[0]),{cx:x,cz:z})
 b.frustum(H*.40,H*.435,w*.47,w*.45,8,0,C('#d8e5dd'),C(FCOL[0]),{cx:x,cz:z})
 // 腹部双浪浮雕
 for(let k=0;k<2;k++){
  const yy=H*(.285+k*.055)
  for(let s=0;s<5;s++){
   const u0=s/5,u1=(s+1)/5, ww=w*.60
   const p0=[x-ww*.5+ww*u0,yy+sin(u0*7+k*1.1)*H*.022,z+d*.40]
   const p1=[x-ww*.5+ww*u1,yy+sin(u1*7+k*1.1)*H*.022,z+d*.40]
   b.rod(p0,p1,w*.052,w*.052,4,k?C(FCOL[0]):C('#dceade'),k?C(FLIGHT[0]):C(FCOL[0]),{capA:false,capB:false})
  }
 }
 // 头部与面容
 const hy=H*.755,hw=w*.92,hd=d*.86
 b.frustum(hy-H*.10,hy+H*.11,hw*.62,hw*.78,8,0,C('#493a30'),C('#5f4d3f'),{cx:x,cz:z,capTop:true,topColor:C('#6a5440'),jitter:.04})
 b.block(x,hy+H*.075,z+hd*.48,hw*.96,H*.045,hd*.10,C('#2b2420'),0)
 for(const sx of [-1,1]){
  b.block(x+sx*hw*.27,hy+H*.022,z+hd*.53,hw*.26,H*.052,hd*.12,C('#1a1513'),0)
  b.block(x+sx*hw*.27,hy+H*.010,z+hd*.61,hw*.11,H*.020,hd*.08,C(FCOL[0]),0)
  // 面颊水纹
  b.rod([x+sx*hw*.45,hy+H*.01,z+hd*.44],[x+sx*hw*.36,hy-H*.06,z+hd*.46],w*.045,w*.045,4,C(FCOL[0]),C('#dceade'),{capA:false,capB:false})
 }
 b.block(x,hy-H*.02,z+hd*.58,hw*.16,H*.10,hd*.14,C(FCOL[0],.9),0)
 b.block(x,hy-H*.065,z+hd*.50,hw*.42,H*.028,hd*.09,C('#241c18'),0)
 b.block(x,hy-H*.070,z+hd*.55,hw*.26,H*.014,hd*.06,C('#d8c7a0'),0)
 // 两侧飘发与双浪冠（核心剪影）
 for(const sx of [-1,1]){
  for(let k=0;k<2;k++){
   const ox=sx*hw*(.55+k*.28)
   b.rod([x+ox,hy+H*.06,z],[x+ox+sx*H*.055,hy+H*.01,z+H*.01],w*.11,w*.075,5,C('#2c4a59'),C(FDARK[0]),{jitter:.08})
   b.rod([x+ox+sx*H*.055,hy+H*.01,z+H*.01],[x+ox+sx*H*.075,hy-H*.075,z+H*.015],w*.075,w*.04,5,C(FDARK[0]),C(FCOL[0]),{jitter:.08})
   b.rock(x+ox+sx*H*.075,hy-H*.085,z+H*.015,w*.10,w*.12,w*.08,C(FCOL[0],.95),{sides:4})
  }
  // 双浪冠：外展后向上内卷
  const base=[x+sx*hw*.36,hy+H*.10,z]
  const p1=[x+sx*(hw*.36+H*.12),hy+H*.125,z+H*.012]
  const p2=[x+sx*(hw*.36+H*.185),hy+H*.205,z+H*.024]
  const p3=[x+sx*(hw*.36+H*.115),hy+H*.265,z+H*.034]
  b.rod(base,p1,w*.13,w*.115,5,C(FCOL[0]),C(FLIGHT[0]),{jitter:.06})
  b.rod(p1,p2,w*.115,w*.095,5,C(FLIGHT[0]),C(FCOL[0]),{jitter:.06})
  b.rod(p2,p3,w*.095,w*.050,5,C(FCOL[0]),C('#eef5ec'),{jitter:.05})
  // 较小第二浪
  const q1=[x+sx*(hw*.50+H*.075),hy+H*.14,z+H*.03]
  const q2=[x+sx*(hw*.50+H*.105),hy+H*.20,z+H*.04]
  b.rod(base,q1,w*.085,w*.07,5,C(FDARK[0]),C(FCOL[0]),{jitter:.04})
  b.rod(q1,q2,w*.07,w*.04,5,C(FCOL[0]),C('#dceade'),{jitter:.04})
 }
 // 双臂捧鱼
 for(const sx of [-1,1]){
  b.rod([x+sx*hw*.52,H*.64,z+d*.18],[x+sx*hw*.64,H*.55,z+d*.58],w*.12,w*.095,5,C('#4c4038'),C('#6a5440'),{jitter:.06})
  b.rod([x+sx*hw*.64,H*.55,z+d*.58],[x+sx*hw*.12,H*.53,z+d*.70],w*.095,w*.07,5,C('#6a5440'),C('#b98a67'),{jitter:.05})
 }
 // 鱼形护符
 b.rock(x,H*.525,z+d*.72,w*.52,w*.16,w*.12,C('#7fa8ae',1),{sides:7,phase:.4})
 b.rod([x-w*.28,H*.525,z+d*.72],[x-w*.58,H*.545,z+d*.70],w*.08,w*.03,4,C(FCOL[0]),C('#dceade'),{})
 b.rod([x-w*.28,H*.525,z+d*.72],[x-w*.58,H*.500,z+d*.70],w*.08,w*.03,4,C(FCOL[0]),C('#dceade'),{})
 b.rock(x+w*.22,H*.54,z+d*.765,w*.06,w*.06,w*.04,C('#1c1715'),{sides:4})
 // 等级成长：贝壳祭堆 / 侧浪柱 / 蓝羽垂饰
 if(level>=1){
  for(const sx of [-1,1]){
   b.rock(x+sx*w*1.35,.005,z+d*.25,w*.42,w*.18,w*.36,C(BONE,.88),{sides:5,phase:sx})
   b.rock(x+sx*w*1.35,.014,z+d*.25,w*.24,w*.16,w*.20,C(FCOL[0],.95),{sides:5,phase:sx+.7})
  }
 }
 if(level>=2){
  for(const sx of [-1,1]){
   b.rod([x+sx*w*1.55,0,z-d*.55],[x+sx*w*1.55,H*.42,z-d*.55],w*.12,w*.06,5,C(BARK[2]),C('#6a5440'),{capA:false,jitter:.1})
   b.rod([x+sx*w*1.55,H*.36,z-d*.55],[x+sx*w*1.55+sx*H*.045,H*.50,z-d*.55],w*.08,w*.035,5,C(FCOL[0]),C('#dceade'),{})
  }
 }
 if(level>=3){
  for(const sx of [-1,1]) for(let k=0;k<2;k++){
   const bx=x+sx*(w*.42+k*w*.12)
   b.rod([bx,hy+H*.095,z+d*.14],[bx+sx*w*.1,hy-H*.11-k*.01,z+d*.2],w*.048,w*.022,4,C(BONE),C(k?FCOL[0]:FLIGHT[0]),{capA:C(BONE)})
   b.rock(bx+sx*w*.1,hy-H*.12-k*.01,z+d*.2,w*.06,w*.12,w*.04,C(k?FCOL[0]:BONE),{sides:4})
  }
 }
}

function totemDeer(b,x,z,H,level,seed){
 const w=H*.21,d=H*.18
 // 盘根与青苔基座
 for(const sx of [-1,1]){
  b.rod([x,H*.045,z],[x+sx*w*.95,.004,z+d*.22],w*.20,w*.12,5,C(BARK[1]),C(BARK[3]),{jitter:.16})
  b.rod([x,H*.04,z],[x+sx*w*.55,.004,z-d*.65],w*.16,w*.09,5,C(BARK[2]),C(BARK[4]),{jitter:.16})
 }
 b.rock(x,H*.006,z-d*.10,w*.72,w*.22,w*.68,C('#4d4b35'),{sides:6})
 // 主干（方中带圆）
 b.rod([x,0,z],[x,H*.46,z],w*.52,w*.45,6,C('#473528'),C('#473528'),{capA:false,jitter:.07})
 b.rod([x,H*.46,z],[x,H*.74,z],w*.45,w*.38,6,C('#473528'),C('#5f4935'),{capA:false,capB:false,jitter:.07})
 // 绿/骨绘环带与松枝胸纹
 b.frustum(H*.17,H*.205,w*.55,w*.53,8,0,C(FDARK[1]),C(FCOL[1]),{cx:x,cz:z})
 b.frustum(H*.44,H*.475,w*.48,w*.46,8,0,C('#ded3a4'),C(FCOL[1]),{cx:x,cz:z})
 for(let k=-2;k<=2;k++){
  b.rod([x,H*.40,z+d*.46],[x+k*w*.14,H*.295,z+d*.40],w*.048,w*.03,4,C(FDARK[1]),C(FCOL[1]),{capA:false})
 }
 // 鹿首长脸
 const hy=H*.70,hw=w*.88,hd=d*.82
 b.block(x,hy+H*.01,z+d*.08,hw,H*.22,hd,C('#4a382a'))
 b.block(x,hy-H*.075,z+d*.09,hw*.60,H*.15,hd*.92,C('#55402f')) // 长吻
 b.block(x,hy-H*.135,z+d*.12,hw*.44,H*.055,hd*.82,C('#2a211c')) // 鼻端
 for(const sx of [-1,1]){
  // 眼窝与绿瞳
  b.block(x+sx*hw*.26,hy+H*.01,z+hd*.50,hw*.26,H*.042,hd*.10,C('#1a1512'))
  b.block(x+sx*hw*.26,hy+H*.004,z+hd*.57,hw*.11,H*.020,hd*.07,C(FLIGHT[1]))
  // 鹿耳（叶形斜立）
  const ex=x+sx*hw*.55,ey=hy+H*.10
  b.rod([ex,ey,z],[ex+sx*hw*.62,ey+H*.075,z-d*.04],w*.18,w*.035,5,C(BARK[2]),C('#8a7656'),{})
  b.rod([ex,ey+.001,z+.002],[ex+sx*hw*.66,ey+H*.065,z+.01],w*.11,w*.025,4,C(FCOL[1]),C(FLIGHT[1]),{})
 }
 b.block(x,hy+H*.075,z+hd*.48,hw*.88,H*.038,hd*.10,C('#2c231d')) // 眉脊
 // 鹿角：分叉大角（核心剪影）
 for(const sx of [-1,1]){
  const bx=x+sx*hw*.30,by=hy+H*.10,bz=z+d*.04
  const a1=[bx+sx*hw*.45,by+H*.11,bz-d*.02]
  const a2=[bx+sx*hw*.85,by+H*.24,bz-d*.08]
  const a3=[bx+sx*hw*.72,by+H*.36,bz-d*.12]
  b.rod([bx,by,bz],a1,w*.14,w*.11,5,C('#b09b72'),C(BONE),{jitter:.08})
  b.rod(a1,a2,w*.11,w*.08,5,C(BONE),C('#e5d7b4'),{jitter:.08})
  b.rod(a2,a3,w*.08,w*.035,5,C('#e5d7b4'),C(BONE),{})
  // 角叉
  b.rod(a1,[a1[0]+sx*hw*.10,a1[1]+H*.13,a1[2]-H*.02],w*.085,w*.03,4,C(BONE),C('#e5d7b4'),{})
  b.rod(a2,[a2[0]-sx*hw*.16,a2[1]+H*.06,a2[2]-H*.02],w*.07,w*.025,4,C(BONE),C('#e5d7b4'),{})
  b.rod(a2,[a2[0]+sx*hw*.12,a2[1]+H*.12,a2[2]+H*.01],w*.065,w*.025,4,C(BONE),C('#e5d7b4'),{})
  if(level>=2){
   b.rod([bx+sx*hw*.12,by+H*.04,bz],[bx+sx*hw*.06,by+H*.17,bz+H*.015],w*.07,w*.025,4,C(BONE),C('#e5d7b4'),{})
   b.rod(a3,[a3[0]+sx*hw*.06,a3[1]+H*.09,a3[2]-H*.02],w*.055,w*.020,4,C(BONE),C('#e5d7b4'),{})
  }
  if(level>=3){
   b.rod(a1,[a1[0]-sx*hw*.05,a1[1]+H*.09,a1[2]+H*.035],w*.06,w*.022,4,C(BONE),C('#f0e4c4'),{})
   // 角上垂挂绿羽/叶饰
   for(let k=0;k<2;k++){
    const px=a2[0]-sx*hw*.08+k*w*.22,py=a2[1]-H*.02
    b.rod([px,py,bz],[px+sx*w*.04,py-H*.12,bz+H*.02],w*.045,w*.020,4,C(FCOL[1]),C(FLIGHT[1]),{capA:C(BONE)})
    b.rock(px+sx*w*.04,py-H*.13,bz+H*.02,w*.06,w*.11,w*.04,C(k?FLIGHT[1]:FCOL[1]),{sides:4})
   }
  }
 }
 // 松枝翠环与手臂
 for(const sx of [-1,1]){
  b.rod([x+sx*hw*.50,H*.62,z+d*.16],[x+sx*hw*.70,H*.54,z+d*.52],w*.12,w*.09,5,C('#4a382a'),C('#6d5439'),{jitter:.06})
  b.rod([x+sx*hw*.70,H*.54,z+d*.52],[x+sx*hw*.20,H*.50,z+d*.68],w*.09,w*.065,5,C('#6d5439'),C('#b98a67'),{jitter:.05})
  for(let k=0;k<3;k++){
   b.rod([x+sx*w*.36,H*(.31+k*.055),z+d*.46],[x+sx*(w*.36+w*.32),H*(.335+k*.055),z+d*.42],w*.07,w*.025,4,C(FDARK[1]),C(k%2?FCOL[1]:'#5d7a43'),{})
  }
 }
 // 胸前木雕松果/鹿首护符
 b.rock(x,H*.525,z+d*.69,w*.40,w*.24,w*.13,C('#7a6a45'),{sides:6})
 b.rock(x,H*.55,z+d*.755,w*.20,w*.14,w*.08,C(FCOL[1],.95),{sides:5})
 // 等级成长：角骨祭堆/小图腾/苔藓
 if(level>=1){
  b.rock(x-w*1.35,.005,z+d*.30,w*.42,w*.15,w*.34,C(BONE,.82),{sides:5})
  b.rock(x+w*1.35,.005,z+d*.28,w*.38,w*.14,w*.32,C('#56634a'),{sides:5})
 }
 if(level>=2){
  for(const sx of [-1,1]){
   b.rod([x+sx*w*1.58,0,z-d*.52],[x+sx*w*1.58,H*.40,z-d*.52],w*.12,w*.065,5,C(BARK[1]),C('#6d5439'),{capA:false,jitter:.1})
   b.rod([x+sx*w*1.58,H*.34,z-d*.52],[x+sx*w*1.58+sx*H*.04,H*.44,z-d*.52],w*.075,w*.03,4,C(BONE),C(FCOL[1]),{})
  }
 }
 if(level>=3){
  // 顶冠绿羽与双角连枝
  b.rod([x-hw*.15,hy+H*.145,z+d*.02],[x+hw*.15,hy+H*.145,z+d*.02],w*.06,w*.06,5,C(BONE),C(FCOL[1]),{})
 }
}

function totemEmber(b,x,z,H,level,seed){
 const w=H*.23,d=H*.19
 // 黑曜/燧石基座
 const shards=[[-.8,.34,.8],[.7,.4,.75],[-.35,.15,-.9],[.45,.18,-.82]]
 for(const [sx,hh,zz] of shards){
  const bx=x+sx*w*.9,bz=z+zz*d*.55
  b.rod([bx,0,bz],[bx+sx*w*.5,H*hh*.50,bz+zz*d*.35],w*.30,w*.04,4,C('#221c1c'),C('#403432'),{capB:C('#1a1516'),jitter:.12})
 }
 // 棱角主干
 b.rod([x,0,z],[x-w*.08,H*.48,z],w*.56,w*.47,5,.31,C('#2c2220'),C('#3a2c27'),{capA:false,jitter:.08})
 b.rod([x-w*.08,H*.48,z],[x+w*.06,H*.78,z],w*.47,w*.40,5,.31,C('#3a2c27'),C('#4c3830'),{capA:false,capB:false,jitter:.08})
 // 熔岩/焰纹裂带
 b.frustum(H*.18,H*.22,w*.58,w*.55,6,.3,C('#8c371c'),C(FCOL[2]),{cx:x,cz:z})
 b.frustum(H*.50,H*.535,w*.49,w*.46,6,.3,C('#5a2115'),C(FCOL[2]),{cx:x,cz:z})
 for(let k=0;k<4;k++){
  const yy=H*(.26+k*.065),sx=k%2?1:-1
  b.rod([x-sx*w*.42,yy,z+d*.44],[x+sx*w*.34,yy+H*.035,z+d*.42],w*.045,w*.03,4,C('#6d2a17'),C(FCOL[2]),{capA:false})
 }
 // 凶面
 const hy=H*.76,hw=w*.94,hd=d*.86
 b.block(x,hy+H*.01,z+d*.06,hw,H*.22,hd,C('#2d2320'))
 // 压眉（斜向）
 for(const sx of [-1,1]){
  b.rod([x+sx*hw*.62,hy+H*.115,z+hd*.52],[x+sx*hw*.14,hy+H*.065,z+hd*.56],w*.115,w*.095,4,C('#181313'),C('#3a2d29'),{})
  // 炽眼
  b.block(x+sx*hw*.27,hy+H*.018,z+hd*.53,hw*.28,H*.045,hd*.12,C('#1a1210'))
  b.block(x+sx*hw*.27,hy+H*.010,z+hd*.61,hw*.15,H*.026,hd*.08,C(FCOL[2]),0)
  b.block(x+sx*hw*.27,hy+H*.010,z+hd*.65,hw*.07,H*.014,hd*.04,C('#ffe0a0'),0)
  // 颧骨斜纹
  b.rod([x+sx*hw*.48,hy-H*.005,z+hd*.44],[x+sx*hw*.34,hy-H*.09,z+hd*.46],w*.075,w*.05,4,C('#4c3830'),C(FCOL[2]),{capA:false})
 }
 // 鼻梁与怒吼口
 b.block(x,hy-H*.03,z+hd*.58,hw*.17,H*.085,hd*.16,C(FCOL[2],.88))
 b.block(x,hy-H*.10,z+hd*.52,hw*.62,H*.075,hd*.12,C('#130e0e'))
 for(let k=-2;k<=2;k++) b.block(x+k*hw*.13,hy-H*.085,z+hd*.60,hw*.075,H*.036,hd*.07,C(BONE,.92))
 b.block(x,hy-H*.128,z+hd*.56,hw*.46,H*.022,hd*.08,C('#6d2a17'))
 // 黑曜石胡须
 for(let k=-2;k<=2;k++){
  const bx=x+k*hw*.17
  b.rod([bx,hy-H*.125,z+hd*.5],[bx+k*w*.05,hy-H*.24-H*.015*abs(k),z+hd*.44],w*.075,w*.025,4,C('#231b1b'),C('#3d3130'),{})
 }
 // 焰冠：多舌升腾（核心剪影）
 const crown=[[0,1.0,0],[-.48,.72,.06],[.48,.72,.06],[-.86,.44,-.02],[.86,.44,-.02]]
 for(const [ox,hh,zz] of crown){
  const bx=x+ox*hw*.60,bz=z+zz*d+hd*.05
  const tip=[bx+ox*hw*.22,hy+H*.13+H*.22*hh,bz+zz*H*.03]
  const mid=[bx+ox*hw*.10,hy+H*.10+H*.12*hh,bz]
  b.rod([bx,hy+H*.085,bz],mid,w*(.20*hh+.06),w*(.13*hh+.03),5,C('#a83617'),C(FCOL[2]),{capA:false,jitter:.12})
  b.rod(mid,tip,w*(.135*hh+.035),w*.015,5,C(FCOL[2]),C('#ffd27a'),{capB:C('#ffe6a8')})
  // 内焰
  b.rod([bx,hy+H*.09,bz], [bx+ox*hw*.06,hy+H*.10+H*.14*hh,bz+H*.005],w*.055,w*.015,4,C('#ffb347'),C('#fff0b0'),{})
 }
 // 肩部燧石
 for(const sx of [-1,1]){
  b.rod([x+sx*hw*.50,H*.64,z+d*.10],[x+sx*hw*.52,H*.62,z+d*.50],w*.17,w*.12,5,C('#3a2c27'),C('#4c3830'),{jitter:.06})
  b.rod([x+sx*hw*.52,H*.62,z+d*.50],[x+sx*hw*.15,H*.56,z+d*.68],w*.12,w*.085,5,C('#4c3830'),C('#9a6a4c'),{jitter:.05})
  b.rod([x+sx*hw*.95,H*.40,z-d*.15],[x+sx*hw*1.35,H*.70,z-d*.25],w*.14,w*.02,4,C('#211b1b'),C(FCOL[2],.85),{})
 }
 // 胸前火纹盾/燧石
 b.rock(x,H*.535,z+d*.69,w*.46,w*.26,w*.14,C('#3b2b26'),{sides:5})
 b.rock(x,H*.55,z+d*.76,w*.22,w*.20,w*.08,C(FCOL[2]),{sides:4,phase:.4})
 b.rock(x,H*.55,z+d*.81,w*.10,w*.11,w*.05,C('#ffe0a0'),{sides:4})
 // 等级成长：祭火石堆/侧图腾/焦骨
 if(level>=1){
  for(const sx of [-1,1]) b.rock(x+sx*w*1.35,.006,z+d*.28,w*.40,w*.20,w*.34,C('#332827'),{sides:5})
 }
 if(level>=2){
  for(const sx of [-1,1]){
   b.rod([x+sx*w*1.58,0,z-d*.52],[x+sx*w*1.58,H*.42,z-d*.52],w*.13,w*.065,4,.3,C('#2c2220'),C('#4c3830'),{capA:false,jitter:.1})
   b.rod([x+sx*w*1.58,H*.42,z-d*.52],[x+sx*w*1.58,H*.55,z-d*.52],w*.085,w*.015,4,C(FCOL[2]),C('#ffd27a'),{})
  }
 }
 if(level>=3){
  for(const sx of [-1,1]) b.rod([x+sx*hw*.92,H*.55,z],[x+sx*hw*1.10,H*.42,z],w*.08,w*.04,4,C('#231b1b'),C('#ffb347'),{})
 }
}

function factionTotem(b,x,z,H,fid,level,seed=1,kind='enemy'){
 if(fid===0)totemRiver(b,x,z,H,level,seed)
 else if(fid===1)totemDeer(b,x,z,H,level,seed)
 else totemEmber(b,x,z,H,level,seed)
}

// ---------------------------------------------------------------------------
// 屋舍、棚屋、瞭望塔、寨门与木栅
// ---------------------------------------------------------------------------
function buildHut(b,cx,cz,R,H,fid,seed,yaw){
 const ry=rng(seed), dark=FDARK[fid], col=FCOL[fid], light=FLIGHT[fid]
 // 墙基
 if(fid===2) b.frustum(0,H*.16,R*1.04,R*1.00,6,0,C('#3e3229'),C(STONE[(seed+2)%STONE.length],.9),{cx,cz,jitter:.06})
 else b.frustum(0,H*.10,R*1.02,R*1.0,fid===0?9:8,0,C('#4a3a2c'),C(STONE[(seed+3)%STONE.length],.82),{cx,cz,jitter:.06})
 if(fid===0){
  // 霜湾部族：柳编圆屋 + 蓝灰芦苇穹顶 + 双浪脊饰
  b.frustum(H*.08,H*.56,R*.96,R*.82,9,.2,C('#7b6345'),C('#9a7d56'),{cx,cz,jitter:.09,weave:true})
  b.frustum(H*.50,H*.76,R*1.16,R*.72,10,.2,C('#56727b'),C('#7b959a'),{cx,cz,jitter:.13,capTop:false})
  b.frustum(H*.72,H*.98,R*.74,R*.26,9,.2,C('#6d888d'),C('#a9b7a9'),{cx,cz,jitter:.1,capTop:true,topColor:C('#8a7a58')})
  b.frustum(H*.55,H*.60,R*.99,R*.94,10,.2,C(col),C(light),{cx,cz,jitter:.02})
  b.frustum(H*.57,H*.585,R*1.02,R*1.00,10,.2,C('#2b4e5e'),C(dark),{cx,cz})
  // 脊顶双浪
  const ty=H*.99
  for(const sx of [-1,1]){
   b.rod([cx+sx*R*.12,ty,cz],[cx+sx*R*.45,ty+H*.10,cz],R*.09,R*.03,4,C(col),C(light),{})
   b.rod([cx+sx*R*.45,ty+H*.10,cz],[cx+sx*R*.24,ty+H*.16,cz],R*.03,R*.012,4,C(light),C('#e6f1ea'),{})
  }
 }else if(fid===1){
  // 白鹿部族：原木圆屋 + 青苔茅草锥顶 + 鹿角脊饰
  b.frustum(H*.08,H*.56,R*.96,R*.84,8,.15,C('#59422f'),C('#7a5b3d'),{cx,cz,jitter:.10,weave:true})
  for(let k=0;k<8;k++){
   const a=k*TAU/8+.3
   b.rod([cx+sin(a)*R*.97,H*.10,cz+cos(a)*R*.97],[cx+sin(a)*R*.85,H*.56,cz+cos(a)*R*.85],R*.045,R*.036,4,C('#4b382a'),C('#6a5038'),{capA:false,capB:false})
  }
  b.frustum(H*.52,H*.78,R*1.18,R*.68,9,.1,C('#5e6238'),C('#7d8448'),{cx,cz,jitter:.13})
  b.frustum(H*.76,H*1.12,R*.70,R*.06,9,.1,C('#707844'),C('#a8a468'),{cx,cz,jitter:.10,capTop:true,topColor:C('#8d8b55')})
  b.frustum(H*.56,H*.615,R*1.00,R*.95,9,.1,C(dark),C(col),{cx,cz})
  // 檐口松枝
  for(let k=0;k<5;k++){
   const a=k*TAU/5+.2
   b.rod([cx+sin(a)*R*.95,H*.54,cz+cos(a)*R*.95],[cx+sin(a)*R*1.22,H*.47,cz+cos(a)*R*1.22],R*.09,R*.025,4,C('#3f5c2f'),C(col),{})
  }
  // 顶鹿角
  const ty=H*1.11
  for(const sx of [-1,1]){
   b.rod([cx,ty,cz],[cx+sx*R*.36,ty+H*.10,cz],R*.075,R*.035,4,C('#b6a078'),C(BONE),{})
   b.rod([cx+sx*R*.22,ty+H*.055,cz],[cx+sx*R*.16,ty+H*.145,cz],R*.045,R*.018,4,C(BONE),C('#e5d7b4'),{})
   b.rod([cx+sx*R*.36,ty+H*.10,cz],[cx+sx*R*.56,ty+H*.16,cz],R*.035,R*.015,4,C(BONE),C('#e5d7b4'),{})
  }
 }else{
  // 灰烬部族：六角兽皮棚屋 + 赭红焰纹 + 交叉燧石脊
  b.frustum(H*.10,H*.56,R*.96,R*.82,6,.52,C('#4a352b'),C('#6d4a34'),{cx,cz,jitter:.12})
  b.frustum(H*.50,H*.88,R*1.14,R*.32,6,.52,C('#7f3a24'),C(FCOL[2]),{cx,cz,jitter:.14,weave:true,capTop:true,topColor:C('#63301f')})
  b.frustum(H*.55,H*.60,R*1.02,R*.97,6,.52,C('#3a2018'),C(col),{cx,cz})
  // 屋脊交叉木与石片
  const ty=H*.88
  b.rod([cx-R*.32,ty,cz],[cx+R*.32,ty+H*.10,cz],R*.065,R*.045,4,C('#33241f'),C('#5b3b2d'),{})
  b.rod([cx-R*.28,ty+H*.05,cz],[cx+R*.26,ty-H*.01,cz],R*.055,R*.045,4,C('#33241f'),C('#5b3b2d'),{})
  b.rock(cx,ty+H*.11,cz,R*.16,R*.13,R*.14,C('#241d1c'),{sides:4})
  b.rock(cx,ty+H*.135,cz,R*.08,R*.08,R*.07,C(FCOL[2]),{sides:4})
 }
 // 门洞与彩边兽皮门帘（朝向 yaw 方向）
 const dx=sin(yaw),dz=cos(yaw)
 const dpx=cx+dx*R*.90,dpz=cz+dz*R*.90
 b.block(dpx,H*.26,dpz,R*.42,H*.40,R*.10,C('#1d1612'),yaw)
 b.block(dpx+dx*.001+cos(yaw)*R*.26,H*.31,dpz+dz*.001-sin(yaw)*R*.26,R*.20,H*.44,R*.08,C(col),yaw)
 b.block(dpx+dx*.002,H*.55,dpz+dz*.002,R*.46,H*.045,R*.12,C(dark),yaw)
}

function leanTo(b,cx,cz,w,d,H,fid,seed,yaw){
 const ry=rng(seed)
 const col=FCOL[fid], dark=FDARK[fid], light=FLIGHT[fid]
 const cs=cos(yaw),sn=sin(yaw)
 const P=(x,y,z)=>[cx+x*cs+z*sn,y,cz-x*sn+z*cs]
 const V=(x,y,z)=>[x*cs+z*sn,y,-x*sn+z*cs]
 const o=w*.13, xr=w*.5+o, zf=d*.5+o, zb=-d*.5-o
 const hFront=H*.95, hBack=H*.42
 const roofY=(x,z)=>{
  const t=clamp((z+d*.5)/d,0,1)
  const base=hBack+(hFront-hBack)*t
  const sag=H*.075*sin(PI*t)*(.35+.65*cos(clamp(x/xr,-1,1)*PI*.5))
  const ripple=H*.014*sin(x/w*13+seed*.7)*sin(t*PI)*abs(x/xr)
  return base-sag+ripple
 }
 const roofPal=[
  ['#3f5d67','#4c6d75','#35505b','#58777b'],
  ['#475633','#55633b','#3a482c','#626f40'],
  ['#6d331f','#813d24','#5c291a','#94482b']
 ][fid]
 const wallPal=[
  ['#4c625d','#5a7068','#3d504c'],
  ['#554b35','#655739','#443c2b'],
  ['#5a3a2a','#6b4431','#482d22']
 ][fid]
 const hidePal=fid===0?['#4f6f78','#5d7f86','#708e8c','#8b6e4e']:fid===1?['#6f6b45','#7b784f','#5b633c','#8b6f4d']:['#8c4728','#a1532f','#74361f','#a76a45']
 // 四根主柱（略外撇，带叉头与绳结），底部扎入地面
 for(const sx of [-1,1]){
  const x=sx*w*.46
  b.rod(P(x,-.002,zf*.72),P(x+sx*.001,hFront+.004,zf*.72),.0027,.0018,5,C(BARK[(seed+1+sx+fid)%6]),C(BARK[(seed+3)%6]),{capA:false,capB:false,jitter:.16})
  b.rod(P(x,-.002,zb*.72),P(x+sx*.001,hBack+.003,zb*.72),.0025,.0017,5,C(BARK[(seed+2+sx+fid)%6]),C(BARK[(seed+4)%6]),{capA:false,capB:false,jitter:.16})
  // 叉口与绑绳
  b.rod(P(x+sx*.001,hFront-.004,zf*.72),P(x+sx*.004,hFront+.008,zf*.72),.0012,.0006,4,C(BARK[3]),C('#7a5f42'),{})
  b.rock(...P(x+sx*.001,hFront-.001,zf*.72),.0021,.0013,.0019,C(ROPE,.9),{sides:5})
  b.rock(...P(x+sx*.001,hBack-.001,zb*.72),.0021,.0013,.0019,C(ROPE,.9),{sides:5})
  // 侧向斜撑
  b.rod(P(x,-.001,zb*.55),P(x,hBack*.66,zf*.24),.0016,.0011,4,C(BARK[4]),C('#6b5237'),{capA:false,jitter:.12})
 }
 // 前后檐口横杆（分段贴在屋面边缘）
 for(const ze of [zf,zb]){
  for(let i=0;i<4;i++){
   const x0=-xr+2*xr*i/4,x1=-xr+2*xr*(i+1)/4
   b.rod(P(x0,roofY(x0,ze)+.0022,ze),P(x1,roofY(x1,ze)+.0022,ze),.00155,.00145,4,C(BARK[(i+seed)%6]),C(BARK[(i+seed+2)%6]),{capA:false,capB:false,jitter:.08})
  }
 }
 // 屋面底色（双面）与分格材质，消除一整块平板感
 b.grid(4,4,(u,v)=>{const x=-xr+2*xr*u,z=zf+(zb-zf)*v;return P(x,roofY(x,z)-.0024,z)},
  (u,v)=>shade(C('#33281f'),.76+.14*((floor(u*3.99)+floor(v*3.99))%2)),mul(Y,-1))
 const NX=4,NZ=5
 b.grid(NX,NZ,(u,v)=>{
  const x=-xr+2*xr*u,z=zf+(zb-zf)*v
  const yy=roofY(x,z)+.0012+.0012*sin(u*PI*3+seed*.8)*sin(v*PI*2)
  return P(x,yy,z)
 },(u,v)=>{
  const i=min(NX-1,floor(u*NX)),j=min(NZ-1,floor(v*NZ))
  const hex=roofPal[(i*3+j*5+seed+fid*2)%roofPal.length]
  const f=.82+.22*((i+j+seed)%3)/2+.05*sin(i*2+j+seed)
  return C(hex,f)
 },Y)
 // 屋脊压条与纵向椽子（沿曲面三折，紧贴屋面）
 for(let k=0;k<3;k++){
  const x=(-.36+k*.36)*w
  for(let seg=0;seg<3;seg++){
   const z0=zf+(zb-zf)*seg/3,z1=zf+(zb-zf)*(seg+1)/3
   b.rod(P(x,roofY(x,z0)+.0035,z0),P(x,roofY(x,z1)+.0035,z1),.00128,.00118,4,C('#4c3a2a'),C('#6a5137'),{capA:false,capB:false,jitter:.08})
  }
 }
 // 横向压条两道
 for(const t of [.27,.65]){
  const z=zf+(zb-zf)*t
  for(let i=0;i<4;i++){
   const x0=-xr+2*xr*i/4,x1=-xr+2*xr*(i+1)/4
   b.rod(P(x0,roofY(x0,z)+.0039,z),P(x1,roofY(x1,z)+.0039,z),.00112,.00112,4,C('#594330'),C('#765a3d'),{capA:false,capB:false})
  }
 }
 // 多条捆绳：三纵一横沿屋面走线，并打绳结
 for(const fx of [-.30,0,.30]){
  const x=fx*w
  for(let seg=0;seg<4;seg++){
   const z0=zf+(zb-zf)*seg/4,z1=zf+(zb-zf)*(seg+1)/4
   b.rod(P(x,roofY(x,z0)+.0053,z0),P(x,roofY(x,z1)+.0053,z1),.00078,.00078,4,C(ROPE,.95),C('#c6ac7d'),{capA:false,capB:false})
   if(seg===1||seg===3)b.rock(...P(x,roofY(x,z0)+.0059,z0),.0017,.0011,.0015,C(ROPE,.93),{sides:5})
  }
 }
 {
  const z=zf+(zb-zf)*.45
  for(let i=0;i<4;i++){
   const x0=-xr+2*xr*i/4,x1=-xr+2*xr*(i+1)/4
   b.rod(P(x0,roofY(x0,z)+.0059,z),P(x1,roofY(x1,z)+.0059,z),.00074,.00074,4,C('#b79b6d'),C(ROPE),{capA:false,capB:false})
  }
 }
 // 斜面补丁（带缝线与鼓包），全部贴合屋面
 const patchAt=(xf,zf2,pw,pd,hex)=>{
  const Q=(u,v)=>{const x=xf+pw*u,z=zf2+pd*v;return P(x,roofY(x,z)+.0028+.0005*(1-u*u)*(1-v*v),z)}
  b.quad(Q(-1,-1),Q(1,-1),Q(1,1),Q(-1,1),C(hex,.94),C(hex,1.06),C(hex,1.0),C(hex,.9),Y)
  const E=[[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]
  for(const [u0,v0,u1,v1] of E){
   const a=Q(u0,v0),c=Q(u1,v1)
   b.rod(add(a,[0,.00055,0]),add(c,[0,.00055,0]),.0005,.0005,3,C('#d8c7a0'),C(ROPE),{capA:false,capB:false})
  }
  const a=Q(-.68,-.68),c=Q(.68,.68)
  b.rod(add(a,[0,.0006,0]),add(c,[0,.0006,0]),.00036,.00036,3,C(ROPE,.85),C(ROPE,.85),{capA:false,capB:false})
 }
 patchAt(-w*.18,zf+(zb-zf)*.43,w*.20,d*.13,HIDE[(seed+1+fid)%HIDE.length])
 patchAt(w*.24,zf+(zb-zf)*.68,w*.15,d*.10,fid===0?'#6f969b':fid===1?'#697843':'#b05a35')
 if(H>w*.65)patchAt(w*.12,zf+(zb-zf)*.80,w*.10,d*.07,wallPal[seed%3])
 // 斜面上的氏族纹样（贴面细条，不是悬浮平板）
 const patLine=(pts,rad,c0,c1)=>{
  for(let i=0;i<pts.length-1;i++){
   const [x0,z0]=pts[i],[x1,z1]=pts[i+1]
   b.rod(P(x0,roofY(x0,z0)+.0041,z0),P(x1,roofY(x1,z1)+.0041,z1),rad,rad,4,C(c0),C(c1),{capA:false,capB:false})
  }
 }
 if(fid===0){
  for(const t of [.24,.55]){
   const pts=[]
   for(let i=0;i<=6;i++){const x=-w*.38+w*.76*i/6;pts.push([x,zf+(zb-zf)*(t+.075*sin(i*1.35+seed*.3))])}
   patLine(pts,.00095,light,col)
  }
  for(const t of [.70])patLine([[-w*.26,zf+(zb-zf)*t],[0,zf+(zb-zf)*(t+.06)],[w*.26,zf+(zb-zf)*t]],.00085,'#dceade',col)
 }else if(fid===1){
  for(const t of [.36,.68]){
   const zc=zf+(zb-zf)*t
   patLine([[-w*.32,zc],[0,zc+(zb-zf)*.10],[w*.32,zc]],.0010,light,col)
   patLine([[-w*.22,zc+(zb-zf)*.055],[0,zc+(zb-zf)*.16],[w*.22,zc+(zb-zf)*.055]],.00075,BONE,col)
  }
 }else{
  for(const t of [.28,.56]){
   const pts=[]
   for(let i=0;i<=7;i++){
    const x=-w*.38+w*.76*i/7
    pts.push([x,zf+(zb-zf)*(t+(i%2?.095:-.005))])
   }
   patLine(pts,.00095,t<.4?'#ffd27a':light,col)
  }
 }
 // 屋脊/檐口毛皮卷与兽皮边（增加皮草层次）
 const rollZ=zf+(zb-zf)*.12
 for(let seg=0;seg<2;seg++){
  const x0=-w*.34+w*.34*seg,x1=-w*.34+w*.34*(seg+1)
  b.rod(P(x0,roofY(x0,rollZ)+.0058,rollZ),P(x1,roofY(x1,rollZ)+.0058,rollZ),.0029,.0025,5,C(hidePal[seg%hidePal.length],.9),C(hidePal[(seg+1)%hidePal.length],.96),{jitter:.22})
 }
 for(const sx of [-1,1])b.rock(...P(sx*w*.38,roofY(sx*w*.38,rollZ)+.0054,rollZ),.0030,.0042,.0024,C(hidePal[(seed+2)%hidePal.length],.84),{sides:5})
 // 前檐垂皮/毛边（垂在檐口下方，紧贴檐口不浮空）
 for(let i=0;i<8;i++){
  const x0=-xr+2*xr*i/8,x1=-xr+2*xr*(i+.66)/8,xm=(x0+x1)*.5
  const y0=roofY(x0,zf)+.0020,y1=roofY(x1,zf)+.0020
  const len=.0028+ry()*.0042
  const tip=P(xm+.001*(ry()-.5),Math.min(y0,y1)-len,zf+.0012+ry()*.0014)
  b.triD(P(x0,y0,zf),P(x1,y1,zf),tip,C(hidePal[(i+seed)%hidePal.length],.84),C(hidePal[(i+seed+1)%hidePal.length],.9),C(dark,.85),V(0,0,1),.62)
 }
 // 檐口厚度立面（前沿与两侧）
 for(let i=0;i<4;i++){
  const x0=-xr+2*xr*i/4,x1=-xr+2*xr*(i+1)/4
  const yt0=roofY(x0,zf)+.0010,yt1=roofY(x1,zf)+.0010
  b.quad(P(x0,yt0,zf),P(x1,yt1,zf),P(x1,yt1-.0032,zf+.0006),P(x0,yt0-.0032,zf+.0006),C(roofPal[i%roofPal.length],.82),C(roofPal[(i+1)%roofPal.length],.82),C(dark,.72),C(dark,.72),V(0,0,1))
 }
 for(const sx of [-1,1]){
  for(let seg=0;seg<3;seg++){
   const z0=zf+(zb-zf)*seg/3,z1=zf+(zb-zf)*(seg+1)/3,x=sx*xr
   const y0=roofY(x,z0)+.0010,y1=roofY(x,z1)+.0010
   b.quad(P(x,y0,z0),P(x,y1,z1),P(x,y1-.0028,z1),P(x,y0-.0028,z0),C(roofPal[(seg+seed)%roofPal.length],.82),C(roofPal[(seg+seed+1)%roofPal.length],.82),C(dark,.68),C(dark,.68),V(sx,0,0))
  }
 }
 // 后墙与两侧下围（挡风兽皮/编草，接到地面）
 b.doubleGrid(3,2,(u,v)=>{
  const x=(-w*.46+w*.92*u), z=zb*.94
  const top=roofY(0,z)-.0015
  return P(x,.0012+max(.001,top-.0012)*v,z)
 },(u,v)=>{
  const hex=wallPal[(floor(u*2.99)+floor(v*1.99)+seed)%wallPal.length]
  return C(hex,.82+.16*v)
 },V(0,0,-1),.52)
 for(const sx of [-1,1]){
  b.doubleGrid(2,2,(u,v)=>{
   const x=sx*w*.47, z=zb*.94+(zf*.06-zb*.94)*u
   const top=roofY(x,z)-.0016
   return P(x,.0012+max(.001,top-.0012)*v,z)
  },(u,v)=>{
   const hex=(u+v>.95?hidePal[(seed+1)%hidePal.length]:wallPal[(floor(u*1.99)+floor(v*1.99)+seed+1)%wallPal.length])
   return C(hex,.8+.16*v)
  },V(sx,0,0),.52)
  // 侧墙压条
  b.rod(P(sx*w*.475,.003,zb*.94),P(sx*w*.475,roofY(sx*w*.475,zb*.94)*.55,zb*.94),.0010,.0010,4,C(BARK[3]),C('#6a5137'),{capA:false})
  b.rod(P(sx*w*.475,.003,zf*.06),P(sx*w*.475,roofY(sx*w*.475,zf*.06)-.002,zf*.06),.0011,.0010,4,C(BARK[3]),C('#6a5137'),{capA:false})
  // 墙脚绳与地钉
  b.rod(P(sx*w*.48,.004,zb*.95),P(sx*w*.48,.004,zf*.08),.00072,.00072,4,C(ROPE,.9),C(ROPE),{capA:false,capB:false})
 }
 // 棚内兽皮铺盖与卷起的毛皮（不悬空）
 b.rock(...P(0,.0012,zb*.45),w*.30,.0012,d*.13,C(HIDE[(seed+2)%HIDE.length],.72),{sides:7,phase:.5})
 b.rod(P(-w*.20,.0030,zb*.50),P(w*.20,.0030,zb*.46),.0026,.0024,5,C(HIDE[(seed+1)%HIDE.length],.86),C(HIDE[(seed+3)%HIDE.length],.8),{jitter:.16})
 // 多条拉绳：从檐角/檐中斜拉到地面木楔，端点全部落在地面或屋面
 const pegAt=(px,pz,dirx,dirz)=>{
  const g=P(px,.0018,pz), top=P(px+dirx*.004,.0095,pz+dirz*.004)
  b.rod(g,top,.00125,.00075,4,C(BARK[(seed+2)%6]),C('#756042'),{capA:false,capB:CUTWOOD,jitter:.1})
  b.rock(...P(px,.0015,pz),.0030,.0016,.0028,C(STONE[((seed+Math.round(px*1000))%STONE.length+STONE.length)%STONE.length],.86),{sides:5})
  return P(px,.0050,pz)
 }
 const corners=[
  [-xr*.96,zf,'front'], [xr*.96,zf,'front'],
  [-xr*.96,zb,'back'], [xr*.96,zb,'back']
 ]
 for(const [ex,ez,sideTag] of corners){
  const sx=ex<0?-1:1
  const outX=ex+sx*.022,outZ=ez+(sideTag==='front'?.014:-.013)
  const anchor=P(ex,roofY(ex,ez)+.0026,ez)
  const peg=pegAt(outX,outZ,sx,sideTag==='front'?.35:-.3)
  b.rod(anchor,peg,.00072,.00062,4,C(ROPE,.96),C('#c8ae80'),{capA:false,capB:false})
 }
 // 两侧檐中拉绳
 for(const sx of [-1,1]){
  const ex=sx*(xr*.96),ez=zf+(zb-zf)*.48
  const anchor=P(ex,roofY(ex,ez)+.0026,ez)
  const peg=pegAt(ex+sx*.022,ez-(zb-zf)*.12,sx,-.1)
  b.rod(anchor,peg,.00068,.00058,4,C(ROPE,.92),C('#c1a779'),{capA:false,capB:false})
 }
 // 前门帘卷边/挂饰（氏族色小羽与骨珠），位于两前柱之间
 const fxw=w*.28,fz=zf*.80
 b.rod(P(-fxw,roofY(-fxw,fz)-.004,fz),P(fxw,roofY(fxw,fz)-.004,fz),.00135,.00135,4,C(BARK[3]),C('#7a5f42'),{capA:false,capB:false})
 for(let k=-1;k<=1;k++){
  const x=k*fxw*.62
  const top=P(x,roofY(x,fz)-.0042,fz)
  const len=.010+(k===0?.006:.002)
  b.rod(top,P(x+sin(k*1.3)*.002,top[1]-len,fz+.001),.0007,.00045,4,C(ROPE),C(k===0?col:BONE),{capA:false})
  if(k===0)b.rock(...P(x+.001,top[1]-len-.002,fz+.0012),.0023,.0042,.0010,C(col),{sides:4})
  else b.rock(...P(x+sin(k*1.3)*.002,top[1]-len-.001,fz+.0012),.0014,.0028,.0008,C(BONE,.9),{sides:4})
 }
 // 门口地面小垫石与柴束
 b.rock(...P(0,.0015,zf*.86),.008,.0015,.004,C(STONE[(seed+2)%STONE.length],.82),{sides:6})
 const wp=P(w*.30,.001,zf*.88)
 woodPile(b,wp[0],wp[2],w*.22,yaw+.5,seed+3)
}
function watchtower(b,cx,cz,H,fid,seed,level){
 const col=FCOL[fid], dark=FDARK[fid], light=FLIGHT[fid]
 const baseR=.017, topR=.0135, legTop=H*.80
 // 四根斜撑腿
 const legs=[]
 for(let k=0;k<4;k++){
  const a=k*PI*.5+PI*.25
  const g=[cx+sin(a)*baseR,0,cz+cos(a)*baseR], t=[cx+sin(a)*topR,legTop,cz+cos(a)*topR]
  legs.push([g,t])
  b.rod(g,t,.0023,.0018,5,C(BARK[(k+seed)%6]),C(BARK[(k+seed+2)%6]),{capA:false,capB:CUTWOOD,jitter:.1})
 }
 // 交叉斜撑
 const LP=(idx,fr)=>add(legs[idx][0],sub(legs[idx][1],legs[idx][0]),fr)
 for(let k=0;k<4;k++){
  const kn=(k+1)%4
  b.rod(LP(k,.12),LP(kn,.62),.00105,.00105,4,C('#5b4432'),C('#6d533a'),{capA:false,capB:false})
  b.rod(LP(kn,.12),LP(k,.62),.00105,.00105,4,C('#5b4432'),C('#6d533a'),{capA:false,capB:false})
 }
 // 平台
 const py=legTop
 b.frustum(py-.004,py+.004,topR*1.62,topR*1.70,6,PI/6,C('#4a382a'),C('#796044'),{cx,cz,capTop:true,topColor:C('#8d7250'),capBot:true,botColor:C('#3a2d23')})
 // 围栏
 const rr=topR*1.52
 for(let k=0;k<6;k++){
  const a=k*TAU/6+PI/6
  if(abs(sin(a))<.3&&cos(a)>0&&k===1)continue // 留梯口
  const x=cx+sin(a)*rr,z=cz+cos(a)*rr
  b.rod([x,py+.004,z],[x,py+.018,z],.0013,.0010,4,C('#5a4432'),C('#785e42'),{capB:CUTWOOD})
 }
 for(let k=0;k<6;k++){
  const a0=k*TAU/6+PI/6,a1=(k+1)*TAU/6+PI/6
  if(abs((a0+a1)*.5)<.45&&cos((a0+a1)*.5)>0)continue
  b.rod([cx+sin(a0)*rr,py+.015,cz+cos(a0)*rr],[cx+sin(a1)*rr,py+.015,cz+cos(a1)*rr],.0012,.0012,4,C(ROPE,.92),C(ROPE),{capA:false,capB:false})
 }
 // 梯子（+z 朝门）
 for(const sx of [-1,1]){
  const x=cx+sx*.0042
  b.rod([x,0,cz+baseR*.92],[x,py+.004,cz+topR*1.52],.0012,.0010,4,C('#5a4432'),C('#7a5f42'),{capA:false})
 }
 for(let k=0;k<4;k++){
  const yy=py*(.18+k*.22),zz=cz+baseR*.92+(topR*1.52-baseR*.92)*(yy/py)
  b.rod([cx-.0044,yy,zz],[cx+.0044,yy,zz],.0009,.0009,4,C('#8a6d4d'),C('#9a7b56'),{capA:false,capB:false})
 }
 // 顶棚四柱与屋顶
 const roofY=py+.020
 for(let k=0;k<4;k++){
  const a=k*PI*.5+PI*.25
  const x=cx+sin(a)*rr*.82,z=cz+cos(a)*rr*.82
  b.rod([x,py+.004,z],[x,roofY,z],.0013,.0011,4,C('#5a4432'),C('#6d533a'),{capA:false})
 }
 if(fid===0){
  b.frustum(roofY,roofY+.016,rr*1.48,rr*.26,8,0,C('#58757f'),C('#93a6a4'),{cx,cz,jitter:.1,capTop:true,topColor:C('#7c8f88')})
  b.frustum(roofY+.004,roofY+.007,rr*1.48,rr*1.38,8,0,C(FDARK[0]),C(col),{cx,cz})
  for(const sx of [-1,1]){
   b.rod([cx+sx*.003,roofY+.015,cz],[cx+sx*.013,roofY+.024,cz],.0014,.0006,4,C(col),C(light),{})
   b.rod([cx+sx*.013,roofY+.024,cz],[cx+sx*.008,roofY+.034,cz],.0009,.0004,4,C(light),C('#e6f1ea'),{})
  }
 }else if(fid===1){
  b.frustum(roofY,roofY+.032,rr*1.42,rr*.10,8,PI/8,C('#5f683a'),C('#a1a05f'),{cx,cz,jitter:.12,capTop:true,topColor:C('#8d8a55')})
  b.frustum(roofY+.004,roofY+.008,rr*1.42,rr*1.32,8,PI/8,C(dark),C(col),{cx,cz})
  for(const sx of [-1,1]){
   b.rod([cx,roofY+.031,cz],[cx+sx*.016,roofY+.045,cz],.0014,.0006,4,C('#b09b72'),C(BONE),{})
   b.rod([cx+sx*.009,roofY+.038,cz],[cx+sx*.011,roofY+.054,cz],.0009,.0004,4,C(BONE),C('#e5d7b4'),{})
  }
 }else{
  b.frustum(roofY,roofY+.025,rr*1.44,rr*.22,6,PI/6,C('#7f3a24'),C('#d06a38'),{cx,cz,jitter:.12,capTop:true,topColor:C('#6e3523')})
  b.frustum(roofY+.004,roofY+.008,rr*1.44,rr*1.33,6,PI/6,C('#3a2018'),C(col),{cx,cz})
  b.rod([cx,roofY+.025,cz],[cx,roofY+.050,cz],.0018,.0005,4,C('#5a2115'),C('#ffd27a'),{})
  b.rod([cx-.006,roofY+.024,cz],[cx-.009,roofY+.040,cz],.0014,.0004,4,C(col),C('#ffb347'),{})
  b.rod([cx+.006,roofY+.024,cz],[cx+.009,roofY+.040,cz],.0014,.0004,4,C(col),C('#ffb347'),{})
 }
 // 平台外侧挂氏族牌/骨饰
 b.rod([cx,py-.004,cz+topR*1.66],[cx,py-.026,cz+topR*1.72],.0011,.0007,4,C(BONE),C(col),{})
 b.rock(cx,py-.030,cz+topR*1.74,.0024,.0040,.0010,C(col),{sides:4})
 if(level>=3){
  // 高级哨塔：外挑战旗短杆与双侧骨号
  for(const sx of [-1,1]){
   b.rod([cx+sx*rr*.9,py+.020,cz],[cx+sx*rr*1.25,py+.050,cz],.0012,.0006,4,C(BARK[2]),C(col),{})
   b.rock(cx+sx*rr*1.25,py+.052,cz,.0018,.0045,.0010,C(light),{sides:4})
  }
 }
}

function palisade(b,level,fid,ry){
 const step=TAU/(level===1?18:level===2?28:36)
 const gateHalf=level>=3?.235:.27
 const rr=CAMP_R
 if(level===0){
  // 仅几根粗糙木桩与低矮枝障
  const ang=[-2.55,-2.05,-1.25,1.25,2.05,2.55]
  for(let i=0;i<ang.length;i++){
   const a=ang[i]+(ry()-.5)*.12,R=rr*(.95+.06*ry()),h=.016+.009*ry()
   const x=sin(a)*R,z=cos(a)*R
   b.rod([x,0,z],[x+sin(a)*.0015,h,z+cos(a)*.0015],.0024,.0009,5,C(BARK[(i+2)%6],.9),C(BARK[(i+4)%6],1.06),{capA:false,capB:C(CUTWOOD,.9),jitter:.16})
  }
  return
 }
 const posts=[]
 const n=level===1?18:level===2?28:36
 for(let i=0;i<n;i++){
  let a=i*step+.05
  let an=a>PI?a-TAU:a
  if(abs(an)<gateHalf)continue
  if(level===1&&i%2===0)continue
  if(level===1&&ry()<.12)continue
  const R=rr+(ry()-.5)*.0035, h=(level===1?.017:level===2?.022:.026)+ry()*.008
  const lean=(ry()-.5)*.06
  const x=sin(a)*R,z=cos(a)*R
  b.rod([x,0,z],[x+sin(a+lean)*h*.06,h,z+cos(a+lean)*h*.06],(level>=3?.0028:.0025)*(.9+.2*ry()),.00055,5,C(BARK[(i+level)%6],.88),C(BARK[(i+fid+1)%6],1.08),{capA:false,capB:C(level===1?CUTWOOD:'#b98d5e',.9),jitter:.16})
  posts.push(a)
 }
 // 横向藤索/木条绑扎
 const rails=level===2?[.010,.016]:level>=3?[.009,.015,.021]:[.011]
 for(const y of rails){
  let prev=null
  for(let i=0;i<=n;i++){
   const a=i*step+.05
   let an=a>PI?a-TAU:a
   if(abs(an)<gateHalf+.035){prev=null;continue}
   if(level===1&&i%2===0){prev=null;continue}
   const R=rr+.004,x=sin(a)*R,z=cos(a)*R,yy=y+sin(a*3+fid)*.0012
   if(prev)b.rod(prev,[x,yy,z],level>=3?.00145:.00125,level>=3?.00145:.00125,4,C(ROPE,.9),C(ROPE,1.02),{capA:false,capB:false})
   prev=[x,yy,z]
  }
 }
 // 寨门柱、横梁与氏族饰物
 const ga=gateHalf+.035
 const gx=sin(ga)*rr,gz=cos(ga)*rr
 const gh=(level===1?.031:level>=3?.041:.035)
 for(const sx of [-1,1]){
  const x=sx*gx,z=gz
  b.rod([x,0,z],[x+sx*.002,gh,z],.0036*(level>=3?1.12:1),.0024,6,C(BARK[1]),C(BARK[3]),{capA:false,capB:CUTWOOD,jitter:.1})
  // 门柱顶饰：各氏族不同
  if(fid===0){
   b.rod([x,gh,z],[x+sx*.006,gh+.011,z],.0021,.0012,4,C(FCOL[0]),C(FLIGHT[0]),{})
   b.rod([x+sx*.006,gh+.011,z],[x+sx*.002,gh+.019,z],.0012,.0005,4,C(FLIGHT[0]),C('#e6f1ea'),{})
  }else if(fid===1){
   b.rod([x,gh,z],[x+sx*.007,gh+.014,z],.0018,.0007,4,C('#b09b72'),C(BONE),{})
   b.rod([x+sx*.004,gh+.008,z],[x+sx*.004,gh+.022,z],.0011,.0004,4,C(BONE),C('#e5d7b4'),{})
  }else{
   b.rod([x,gh,z],[x,gh+.016,z],.0022,.0005,4,C(FCOL[2]),C('#ffd27a'),{})
   b.rod([x+sx*.004,gh+.001,z],[x+sx*.006,gh+.010,z],.0014,.0004,4,C(FCOL[2]),C('#ffb347'),{})
  }
 }
 // 门楣横梁
 const beamY=gh*.84
 if(level>=2){
  b.rod([-gx,beamY,gz],[-gx*.55,beamY+.005,gz*.99],.0018,.0016,5,C(BARK[2]),C('#6a5038'),{jitter:.08})
  b.rod([gx,beamY,gz],[gx*.55,beamY+.005,gz*.99],.0018,.0016,5,C(BARK[2]),C('#6a5038'),{jitter:.08})
  b.rod([-gx*.55,beamY+.005,gz*.99],[gx*.55,beamY+.005,gz*.99],.0016,.0016,5,C(BARK[3]),C('#7a5f42'),{jitter:.08})
  // 门楣垂挂：骨齿/彩布/氏族符号
  for(let k=-2;k<=2;k++){
   const x=k*gx*.24,z=gz*.995,top=beamY
   if(k===0){
    b.rock(x,top-.014,z,.0040,.0075,.0012,C(FCOL[fid]),{sides:4})
    b.rock(x,top-.006,z+.0008,.0024,.0040,.0010,C(BONE),{sides:4})
   }else{
    const len=.010+abs(k)*.002
    b.rod([x,top,z],[x+sin(k*1.4)*.003,top-len,z+.001],.0009,.0005,4,C(BONE),C(k%2?FCOL[fid]:BONE),{})
    b.rock(x+sin(k*1.4)*.003,top-len-.002,z+.001,.0016,.0034,.0008,C(k%2?FCOL[fid]:BONE),{sides:4})
   }
  }
  if(level>=3){
   // 双层横梁与骨角门饰
   b.rod([-gx*.9,beamY-.008,gz+.001],[-gx*.35,beamY-.007,gz+.002],.0012,.0010,4,C(ROPE,.9),C(ROPE),{capA:false,capB:false})
   b.rod([gx*.9,beamY-.008,gz+.001],[gx*.35,beamY-.007,gz+.002],.0012,.0010,4,C(ROPE,.9),C(ROPE),{capA:false,capB:false})
  }
 }
}

// ---------------------------------------------------------------------------
// 营地陈设：晾架、柴堆、陶罐、武器架、供品、塔、寨门
// ---------------------------------------------------------------------------
function dryingRack(b,cx,cz,w,yaw,fid,seed){
 const cs=cos(yaw),sn=sin(yaw)
 const P=(x,y,z)=>[cx+x*cs+z*sn,y,cz-x*sn+z*cs]
 const h=.020
 for(const sx of [-1,1]){
  const g=P(sx*w*.5,0,0)
  b.rod(g,P(sx*w*.5,h,0),.0015,.0010,4,C(BARK[(seed+1)%6]),C(BARK[(seed+2)%6]),{capB:CUTWOOD})
 }
 b.rod(P(-w*.52,h-.001,0),P(w*.52,h-.001,0),.0013,.0013,4,C('#5a4432'),C('#7a5f42'),{capA:false,capB:false})
 // 挂物
 const n=4
 for(let k=0;k<n;k++){
  const u=-.36+k*.24,x=w*u
  const len=h*(.42+.12*((k+seed)%2))
  if(fid===0){
   // 霜湾：鱼干/蓝布条
   if(k%2===0){
    const p=P(x,h-.002,0)
    b.rod(p,P(x,h-len,0),.0007,.0005,3,C(ROPE),C(BONE),{})
    b.rock(...P(x,h-len-.003,.001),.0022,.0058,.0011,C('#7fa8ae'),{sides:4,phase:k*.6})
    b.rock(...P(x,h-len-.008,.001),.0012,.0018,.0009,C(FCOL[0]),{sides:4})
   }else{
    b.rod(P(x,h-.002,0),P(x+.001,h-len*.9,0),.0008,.0005,3,C(ROPE),C(FCOL[0]),{})
    b.rock(...P(x+.001,h-len*.92,0),.0016,.0050,.0008,C(k%4?FCOL[0]:FLIGHT[0]),{sides:4})
   }
  }else if(fid===1){
   // 白鹿：兽皮/药草束
   b.rod(P(x,h-.002,0),P(x+.002,h-len,0),.0008,.0005,3,C(ROPE),C(BONE),{})
   b.rock(...P(x+.002,h-len*.78,0),.0022,.0052,.0010,C(k%2?'#6f7d43':HIDE[(k+seed)%HIDE.length]),{sides:4})
  }else{
   // 灰烬：熏肉/红布条
   b.rod(P(x,h-.002,0),P(x+.001,h-len,0),.0008,.0005,3,C(ROPE),C(FCOL[2]),{})
   b.rock(...P(x+.001,h-len*.72,0),.0020,.0048,.0010,C(k%2?'#8c4c30':FCOL[2]),{sides:4})
  }
 }
}

function woodPile(b,cx,cz,len,yaw,seed){
 const cs=cos(yaw),sn=sin(yaw)
 const P=(x,y,z)=>[cx+x*cs+z*sn,y,cz-x*sn+z*cs]
 const rows=3
 for(let r=0;r<rows;r++){
  const n=3-r
  for(let k=0;k<n;k++){
   const x=(k-(n-1)*.5)*.0037+r*.0012,y=.0022+r*.0033
   b.rod(P(x,y,-len*.5),P(x+(seed%3-1)*.001,y,len*.5),.0017,.0015,4,C(BARK[(r+k+seed)%6]),C(r===rows-1?CUTWOOD:C(BARK[(r+k+seed+2)%6])),{capA:CUTWOOD,capB:CUTWOOD,jitter:.1})
  }
 }
}

function clayPots(b,cx,cz,seed,fid){
 const pal=['#a26b48','#8b573a','#b07a55','#96603f']
 for(let k=0;k<2;k++){
  const x=cx+(k? .008:-.006)*(seed%2?1:-1),z=cz+(k?.005:-.004),r=.0045-k*.0008,h=.010-k*.001
  const hex=pal[(seed+k)%pal.length],base=C(hex),light=C(hex,1.14),dark=C(hex,.64)
  b.frustum(0,h*.3,r*.55,r*.92,8,0,dark,base,{cx:x,cz:z,jitter:.05})
  b.frustum(h*.3,h*.65,r*.92,r*1.04,8,0,base,C(FCOL[fid],.95),{cx:x,cz:z,jitter:.04})
  b.frustum(h*.65,h,r*1.04,r*.66,8,0,C(FCOL[fid],.95),light,{cx:x,cz:z})
  b.disk(x,z,h-.0002,r*.58,r*.58,C('#2c211b'),{sides:8,phase:k})
 }
}

function weaponRack(b,cx,cz,yaw,fid,seed){
 const cs=cos(yaw),sn=sin(yaw)
 const P=(x,y,z)=>[cx+x*cs+z*sn,y,cz-x*sn+z*cs]
 for(let k=0;k<3;k++){
  const x=(k-1)*.006
  const g=P(x,0,.004),t=P(x*1.6,.032,.004+((k+seed)%2)*.003)
  b.rod(g,t,.0009,.0007,4,C(BARK[(k+2)%6]),C('#7a5f42'),{capA:C(BARK[2])})
  // 石/燧石矛头
  const tip=add(t,sub(t,g),.14)
  b.rod(t,tip,.0021*(k===1?1.1:.9),.0004,4,C(fid===2?'#2b2322':C(BONE,.9)),C(fid===2?FCOL[2]:C(BONE,.95)),{capA:false})
  if(fid===1){b.rod(add(t,sub(t,g),.03),add(t,sub(t,g),-.02),.0008,.0004,4,C(FCOL[1]),C(FLIGHT[1]),{})}
 }
 // 靠架横杆
 b.rod(P(-.010,.020,.002),P(.010,.020,.002),.0011,.0011,4,C('#5a4432'),C('#7a5f42'),{capA:false,capB:false})
}

function offeringSpot(b,cx,cz,fid,seed,level){
 // 氏族供品：石堆+陶碗+族色祭物
 b.rock(cx,.004,cz,.0065,.008,.006,C(STONE[(seed+1)%STONE.length],.9),{sides:6})
 b.rock(cx+.002,.011,cz,.0045,.006,.0042,C(STONE[(seed+3)%STONE.length],.95),{sides:5})
 if(fid===0){
  b.rock(cx-.002,.015,cz,.0026,.0034,.0022,C(FCOL[0]),{sides:5})
  b.rock(cx-.004,.003,cz+.007,.0022,.0016,.0020,C(BONE,.9),{sides:5})
 }else if(fid===1){
  b.rod([cx-.003,.010,cz],[cx-.004,.020,cz],.0010,.0005,4,C(BONE),C(FCOL[1]),{})
  b.rock(cx+.003,.014,cz,.0020,.0036,.0014,C(FCOL[1]),{sides:4})
 }else{
  b.rod([cx,.014,cz],[cx,.023,cz],.0016,.0004,4,C(FCOL[2]),C('#ffd27a'),{})
  b.rock(cx+.004,.012,cz,.0018,.0030,.0012,C('#ffb347'),{sides:4})
 }
 // 小陶碗
 b.frustum(.001,.0045,.0042,.0052,8,0,C('#8b573a'),C('#b07a55'),{cx:cx+.007,cz:cz+.002,capTop:true,topColor:C('#c9a94e')})
 if(level>=3){
  // 额外骨饰与红/蓝布条
  b.rod([cx-.012,.002,cz+.004],[cx-.002,.010,cz+.008],.0013,.0006,4,C(BONE),C(BONE,.85),{})
  b.rod([cx-.008,.014,cz+.004],[cx-.008,.003,cz+.007],.0009,.0005,4,C(ropeSafe(fid)),C(FCOL[fid]),{})
 }
}
const ropeSafe=fid=>fid===0?'#3d6578':fid===1?'#56613a':'#8c3c20'

function buildCamp(fid,level){
 const b=new Batch(3100+fid*713+level*173)
 const ry=rng(4100+fid*577+level*131)
 const s=500+fid*97+level*31
 groundPatch(b,fid)
 palisade(b,level,fid,ry)
 firePit(b,0,FIRE_Z,[.018,.021,.024,.026][level],700+fid*11)
 const TH=[.054,.064,.075,.086][level]
 factionTotem(b,0,TOTEM_Z,TH,fid,level,s)
 // 屋舍随等级成长
 if(level===0){
  leanTo(b,-.052,-.004,.046,.034,.036,fid,s+1,yawTo(-.052,-.004))
  leanTo(b,.052,-.012,.048,.036,.038,fid,s+2,yawTo(.052,-.012))
  // 独木小图腾/骨饰
  b.rod([-.030,.0,.062],[-.030,.030,.062],.0022,.0010,4,C(BARK[2]),C(BARK[4]),{capB:C(FCOL[fid],.9)})
  b.rackSmall=true
 }else{
  buildHut(b,-.068,.016,.029,.038,fid,s+11,yawTo(-.068,.016))
  buildHut(b,.070,.014,.029,.038,fid,s+12,yawTo(.070,.014))
  if(level>=2)buildHut(b,-.050,-.064,.026,.034,fid,s+13,yawTo(-.050,-.064))
  if(level>=3)buildHut(b,.050,-.066,.027,.035,fid,s+14,yawTo(.050,-.066))
  if(level>=2)watchtower(b,-.092,-.026,level>=3?.096:.080,fid,s+20,level)
  // 屋门木架/储物
  woodPile(b,-.042,.066,.024,.55+ .2*fid,s+31)
  // 门侧晾晒架
  dryingRack(b,.038,.068,.032,-.5-.25*(fid-1),fid,s+32)
  // 备用棚架（白鹿/霜湾）
  if(level>=2){
   // 小储物棚
   leanTo(b,.000,-.090,.028,.020,.024,fid,s+33,PI*.98)
  }
 }
 // 陶罐、武器架、供品
 clayPots(b,-.026,.052,s+40,fid)
 if(level>=1){
  weaponRack(b,-.040,.090,.35,fid,s+41)
  weaponRack(b,.040,.088,-.35,fid,s+42)
  offeringSpot(b,-.023,-.040,fid,s+43,level)
  offeringSpot(b,.024,-.042,fid,s+44,level)
 }else{
  weaponRack(b,.036,.074,-.2,fid,s+41)
  // 简陋兽皮堆/石器
  b.rock(-.032,.004,.046,.007,.004,.005,C(HIDE[(fid+s)%HIDE.length],.9),{sides:5})
  b.rock(.000,.003,.052,.0045,.003,.0038,C('#2d2520'),{sides:4})
 }
 if(level>=2){
  // 木栅内侧挂盾/鼓
  b.frustum(.002,.004,.006,.006,10,0,C(ropeSafe(fid)),C(FCOL[fid]),{cx:-.062,cz:.048})
  b.block(-.062,.012,.050,.016,.013,.003,C('#5a4432'),.5)
  b.block(-.062,.012,.052,.010,.009,.002,C(FCOL[fid]),.5)
  woodPile(b,.052,.048,.020,-.4,s+51)
 }
 if(level>=3){
  // 大型战利/图腾架与额外祭品
  b.rod([.078,-.001,.038],[.078,.045,.038],.0020,.0010,4,C(BARK[2]),C(BARK[4]),{capB:C(FCOL[fid],.9)})
  b.rod([.064,.036,.038],[.092,.036,.038],.0014,.0014,4,C('#5a4432'),C('#7a5f42'),{})
  for(let k=0;k<3;k++)b.rock(.068+k*.008,.030,.039,.0017,.0055,.0009,C(k===1?FCOL[fid]:BONE),{sides:4})
  clayPots(b,.030,.046,s+60,fid)
  offeringSpot(b,.010,.070,fid,s+61,level)
 }
 return b
}

function buildPlayerEmblem(fid){
 const b=new Batch(5200+fid*311)
 const ry=rng(6600+fid*97)
 // 小石环与踩实土
 b.disk(0,0,.0014,.028,.028,C('#5f4f38'),{sides:14,phase:fid*.8,bump:.002})
 for(let i=0;i<7;i++){
  const a=i*TAU/7+.35
  b.rock(sin(a)*.023,.0032,cos(a)*.023,.0042,.0028,.0036,C(STONE[(i+fid)%STONE.length],.9),{sides:5})
 }
 // 本族神像（略小于敌营主图腾，标识明显但不挡路）
 factionTotem(b,0.001,0.004,.058,fid,1,880+fid)
 // 祭品与护符
 b.frustum(.001,.005,.0042,.0052,8,0,C('#8b573a'),C('#b07a55'),{cx:-.013,cz:.012,capTop:true,topColor:C('#c9a94e')})
 if(fid===0){
  b.rock(.014,.010,.010,.0048,.0018,.0028,C('#7fa8ae'),{sides:5})
  b.rock(.014,.014,.009,.0018,.0022,.0012,C(FCOL[0]),{sides:4})
 }else if(fid===1){
  b.rod([-.011,.001,.010],[-.014,.017,.011],.0010,.0004,4,C('#b09b72'),C(BONE),{})
  b.rod([-.012,.009,.010],[-.008,.018,.010],.0007,.0003,4,C(BONE),C(FLIGHT[1]),{})
  b.rock(.013,.004,.009,.0038,.0030,.0032,C('#56634a'),{sides:5})
 }else{
  b.rod([.013,.001,.010],[.015,.018,.011],.0015,.0004,4,C(FCOL[2]),C('#ffd27a'),{})
  b.rock(.010,.003,.008,.0032,.0026,.0028,C('#2d2524'),{sides:5})
  b.rock(.018,.003,.012,.0022,.0020,.0022,C(FCOL[2]),{sides:4})
 }
 // 小守护木桩（挂族色羽饰）
 const px=-.016,pz=-.013
 b.rod([px,0,pz],[px+.001,.026,pz],.0021,.0012,5,C(BARK[2]),C(BARK[4]),{capA:false,capB:C(FCOL[fid])})
 b.rod([px,.021,pz],[px+.009,.025,pz+.002],.0008,.0005,4,C(BONE),C(FCOL[fid]),{})
 b.rock(px+.010,.023,pz+.002,.0017,.0042,.0009,C(FCOL[fid]),{sides:4})
 b.rock(px+.010,.017,pz+.002,.0014,.0032,.0008,C(BONE,.9),{sides:4})
 return b
}

// ---------------------------------------------------------------------------
// 旗帜图集（单张 CanvasTexture，三族图腾各不相同）
// ---------------------------------------------------------------------------
function drawFlagTile(ctx,x0,y0,w,h,fid){
 const col=FCOL[fid], dark=FDARK[fid], light=FLIGHT[fid]
 const r=rng(9100+fid*77)
 // 底布渐变
 const bg=ctx.createLinearGradient(x0,y0,x0+w,y0+h)
 if(fid===0){bg.addColorStop(0,'#245b78');bg.addColorStop(.55,'#1d4b67');bg.addColorStop(1,'#163a52')}
 else if(fid===1){bg.addColorStop(0,'#416b3f');bg.addColorStop(.55,'#31583a');bg.addColorStop(1,'#23422b')}
 else{bg.addColorStop(0,'#b84b25');bg.addColorStop(.55,'#9c3d1e');bg.addColorStop(1,'#732a16')}
 ctx.fillStyle=bg;ctx.fillRect(x0,y0,w,h)
 // 布纹
 ctx.save();ctx.globalAlpha=.10
 for(let y=y0;y<y0+h;y+=4){ctx.fillStyle=y%8?'rgba(255,255,255,.05)':'rgba(0,0,0,.08)';ctx.fillRect(x0,y,w,1.4)}
 for(let x=x0;x<x0+w;x+=5){ctx.fillStyle='rgba(0,0,0,.05)';ctx.fillRect(x, y0, 1, h)}
 ctx.restore()
 // 染色边与缝线
 ctx.strokeStyle='#2a2118';ctx.lineWidth=7;ctx.strokeRect(x0+5,y0+5,w-10,h-10)
 ctx.strokeStyle='#ead9b0';ctx.lineWidth=3.2;ctx.strokeRect(x0+11,y0+11,w-22,h-22)
 ctx.save();ctx.setLineDash([7,6]);ctx.strokeStyle='rgba(234,217,176,.65)';ctx.lineWidth=1.8;ctx.strokeRect(x0+19,y0+19,w-38,h-38);ctx.restore()
 // 上/下缘族色条
 ctx.fillStyle=dark;ctx.fillRect(x0+12,y0+h-64,w-24,26)
 ctx.fillStyle=col;ctx.fillRect(x0+12,y0+h-57,w-24,11)
 ctx.fillStyle='#ead9b0'
 for(let k=0;k<7;k++){
  const fx=x0+28+k*((w-56)/6)
  ctx.beginPath();ctx.moveTo(fx,y0+h-45);ctx.lineTo(fx+8,y0+h-30);ctx.lineTo(fx-8,y0+h-30);ctx.closePath();ctx.fill()
 }
 const cx=x0+w*.5, cy=y0+h*.45
 // 大块族色菱纹底与角饰，缩略图中也能一眼分辨氏族
 ctx.save()
 ctx.globalAlpha=.17;ctx.fillStyle=col
 ctx.beginPath();ctx.moveTo(cx,cy-122);ctx.lineTo(cx+116,cy);ctx.lineTo(cx,cy+126);ctx.lineTo(cx-116,cy);ctx.closePath();ctx.fill()
 ctx.globalAlpha=.85;ctx.strokeStyle=col;ctx.lineWidth=5;ctx.stroke()
 ctx.globalAlpha=.9
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const px=x0+w*.5+sx*128, py=y0+h*.5+sy*168
  ctx.fillStyle=light
  ctx.beginPath();ctx.moveTo(px-sx*28,py);ctx.lineTo(px,py-sy*30);ctx.lineTo(px,py);ctx.closePath();ctx.fill()
  ctx.fillStyle=col
  ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-sy*18);ctx.lineTo(px-sx*17,py);ctx.closePath();ctx.fill()
 }
 ctx.restore()
 ctx.lineCap='round';ctx.lineJoin='round'
 if(fid===0){
  // 涅拉：双浪 + 鱼 + 水滴 + 女神月轮
  ctx.strokeStyle='#e9d8ae';ctx.lineWidth=12
  for(let k=0;k<2;k++){
   ctx.beginPath()
   for(let i=0;i<=28;i++){
    const u=i/28, x=cx-78+u*156, y=cy+38+k*30+Math.sin(u*Math.PI*3.1+k*.7)*15
    i?ctx.lineTo(x,y):ctx.moveTo(x,y)
   }
   ctx.stroke()
   if(k===0){
    ctx.strokeStyle=FCOL[0];ctx.lineWidth=7
   }
  }
  // 双浪卷头
  ctx.strokeStyle='#e9d8ae';ctx.lineWidth=10
  for(const sx of [-1,1]){
   ctx.beginPath();ctx.arc(cx+sx*56,cy+40+(sx<0?0:30),16, sx<0?PI*.2:PI*1.4, sx<0?PI*1.85:PI*2.6);ctx.stroke()
  }
  // 鱼形
  ctx.fillStyle=col
  ctx.beginPath();ctx.ellipse(cx-6,cy-54,45,22,-.12,0,TAU);ctx.fill()
  ctx.strokeStyle='#e9d8ae';ctx.lineWidth=5;ctx.stroke()
  ctx.beginPath();ctx.moveTo(cx-48,cy-58);ctx.lineTo(cx-76,cy-78);ctx.lineTo(cx-70,cy-45);ctx.closePath();ctx.fillStyle='#e9d8ae';ctx.fill()
  ctx.fillStyle=dark;ctx.beginPath();ctx.arc(cx+20,cy-60,5,0,TAU);ctx.fill()
  ctx.strokeStyle='#e9d8ae';ctx.lineWidth=3.4
  for(let k=0;k<3;k++){ctx.beginPath();ctx.arc(cx-16+k*14,cy-54,14,-.8,.8);ctx.stroke()}
  // 水滴与月轮
  ctx.fillStyle=light
  for(let k=0;k<5;k++){const a=k*TAU/5+.4, rx=cx+Math.cos(a)*82, ry=cy+Math.sin(a)*72;ctx.beginPath();ctx.ellipse(rx,ry,4,8,0,0,TAU);ctx.fill()}
  ctx.strokeStyle='#e9d8ae';ctx.lineWidth=5;ctx.beginPath();ctx.arc(cx,cy-2,18,0,TAU);ctx.stroke()
  ctx.fillStyle=FCOL[0];ctx.beginPath();ctx.arc(cx,cy-2,10,0,TAU);ctx.fill()
 }else if(fid===1){
  // 赫恩：鹿首与分叉大角 + 松枝 + 山形纹
  ctx.strokeStyle='#ead9ae';ctx.lineWidth=9
  // 鹿脸
  ctx.fillStyle='#d7c59d'
  ctx.beginPath();ctx.moveTo(cx-23,cy-18);ctx.lineTo(cx+23,cy-18);ctx.lineTo(cx+16,cy+34);ctx.lineTo(cx,cy+62);ctx.lineTo(cx-16,cy+34);ctx.closePath();ctx.fill()
  ctx.strokeStyle='#4a3525';ctx.lineWidth=4;ctx.stroke()
  ctx.fillStyle='#2a211b'
  ctx.beginPath();ctx.ellipse(cx-11,cy+4,5,6,0,0,TAU);ctx.fill()
  ctx.beginPath();ctx.ellipse(cx+11,cy+4,5,6,0,0,TAU);ctx.fill()
  ctx.beginPath();ctx.ellipse(cx,cy+42,6,4,0,0,TAU);ctx.fill()
  // 鹿角
  ctx.strokeStyle='#ead9ae';ctx.lineWidth=10
  for(const sx of [-1,1]){
   ctx.beginPath();ctx.moveTo(cx+sx*16,cy-20);ctx.quadraticCurveTo(cx+sx*48,cy-54,cx+sx*38,cy-108);ctx.stroke()
   ctx.beginPath();ctx.moveTo(cx+sx*34,cy-42);ctx.quadraticCurveTo(cx+sx*62,cy-62,cx+sx*66,cy-92);ctx.stroke()
   ctx.beginPath();ctx.moveTo(cx+sx*38,cy-66);ctx.quadraticCurveTo(cx+sx*62,cy-76,cx+sx*70,cy-52);ctx.stroke()
   ctx.beginPath();ctx.moveTo(cx+sx*28,cy-76);ctx.quadraticCurveTo(cx+sx*8,cy-96,cx+sx*10,cy-116);ctx.stroke()
  }
  // 松枝
  ctx.strokeStyle=FCOL[1];ctx.lineWidth=7
  for(const sx of [-1,1]){
   for(let k=0;k<4;k++){
    const yy=cy+10+k*15
    ctx.beginPath();ctx.moveTo(cx+sx*24,yy);ctx.lineTo(cx+sx*(58+k*2),yy-12);ctx.stroke()
    ctx.beginPath();ctx.moveTo(cx+sx*24,yy);ctx.lineTo(cx+sx*(56+k*2),yy+10);ctx.stroke()
   }
  }
  // 山/林三角边
  ctx.fillStyle=light;ctx.globalAlpha=.85
  for(let k=0;k<5;k++){
   const tx=x0+36+k*(w-72)/4
   ctx.beginPath();ctx.moveTo(tx,y0+30);ctx.lineTo(tx+12,y0+50);ctx.lineTo(tx-12,y0+50);ctx.closePath();ctx.fill()
  }
  ctx.globalAlpha=1
  // 小鹿蹄印点
  ctx.fillStyle='#ead9ae'
  for(let k=0;k<5;k++){ctx.beginPath();ctx.ellipse(cx-56+k*28,cy+92,4,6,.2,0,TAU);ctx.fill()}
 }else{
  // 布兰：三重火舌 + 燧石三角 + 日芒
  const fire=(cx,cy,sc,fill)=>{
   ctx.fillStyle=fill;ctx.beginPath()
   ctx.moveTo(cx,cy-72*sc)
   ctx.bezierCurveTo(cx+22*sc,cy-36*sc,cx+44*sc,cy-18*sc,cx+28*sc,cy+22*sc)
   ctx.bezierCurveTo(cx+18*sc,cy+48*sc,cx-18*sc,cy+48*sc,cx-28*sc,cy+22*sc)
   ctx.bezierCurveTo(cx-42*sc,cy-8*sc,cx-18*sc,cy-22*sc,cx-8*sc,cy-44*sc)
   ctx.bezierCurveTo(cx-2*sc,cy-30*sc,cx,cy-54*sc,cx,cy-72*sc)
   ctx.closePath();ctx.fill()
  }
  fire(cx,cy+4,1,'#ef9862');fire(cx,cy+16,.68,'#ffc76a');fire(cx,cy+27,.40,'#fff0b8')
  // 两侧火舌
  for(const sx of [-1,1]){
   ctx.save();ctx.translate(cx+sx*54,cy+34);ctx.rotate(sx*.22);fire(0,0,.48,sx<0?'#f2a25e':'#f7b368');ctx.rotate(sx*-.1);fire(0,8,.26,'#ffe19a');ctx.restore()
  }
  // 燧石与灼纹
  ctx.fillStyle='#2a2020';ctx.strokeStyle='#ead9ae';ctx.lineWidth=4
  for(let k=0;k<4;k++){
   const a=k*TAU/4+PI*.25, rx=cx+Math.cos(a)*88, ry=cy+Math.sin(a)*84
   ctx.beginPath();ctx.moveTo(rx,ry-15);ctx.lineTo(rx+12,ry+10);ctx.lineTo(rx-10,ry+12);ctx.closePath();ctx.fill();ctx.stroke()
  }
  ctx.strokeStyle='#ffe19a';ctx.lineWidth=4
  for(let k=0;k<8;k++){
   const a=k*TAU/8
   ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*40,cy+8+Math.sin(a)*40);ctx.lineTo(cx+Math.cos(a)*64,cy+8+Math.sin(a)*64);ctx.stroke()
  }
  // 底部余烬点
  ctx.fillStyle='#ffd27a'
  for(let k=0;k<9;k++){const a=r()*TAU,d=20+r()*36;ctx.beginPath();ctx.arc(cx+Math.cos(a)*d,cy+20+Math.sin(a)*d,2.6,0,TAU);ctx.fill()}
  // 顶部小三角焰纹
  ctx.fillStyle='#f6c67a'
  for(let k=0;k<5;k++){
   const tx=x0+38+k*(w-76)/4
   ctx.beginPath();ctx.moveTo(tx,y0+28);ctx.lineTo(tx+10,y0+48);ctx.lineTo(tx-10,y0+48);ctx.closePath();ctx.fill()
  }
 }
 // 底缘磨损污渍
 ctx.fillStyle='rgba(38,26,16,.22)'
 for(let k=0;k<5;k++){
  const bx=x0+20+r()*(w-40),bw=12+r()*28
  ctx.beginPath();ctx.ellipse(bx,y0+h-8, bw, 12, 0, 0, TAU);ctx.fill()
 }
}

function makeAtlas(){
 const W=1024,H=512
 if(typeof document!=='undefined'){
  try{
   const cv=document.createElement('canvas');cv.width=W;cv.height=H
   const ctx=cv.getContext('2d')
   if(ctx){
    ctx.fillStyle='#241c16';ctx.fillRect(0,0,W,H)
    const tw=W/3
    for(let f=0;f<3;f++)drawFlagTile(ctx,f*tw,0,tw,H,f)
    const tex=new T.CanvasTexture(cv)
    tex.colorSpace=T.SRGBColorSpace
    tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.magFilter=T.LinearFilter
    tex.anisotropy=4
    tex.needsUpdate=true
    return tex
   }
  }catch(e){/* 无 DOM 环境下退回纯色 DataTexture */}
 }
 const data=new Uint8Array([210,190,150,255])
 const tex=new T.DataTexture(data,1,1,T.RGBAFormat)
 tex.colorSpace=T.SRGBColorSpace
 tex.needsUpdate=true
 return tex
}

// 初始镜头（view.js 固定 loc/cam）在星球坐标中的相机基向量；用于让三族旗帜正面可读
const CAM_VIEW=[-0.089473,0.094857,0.991462], CAM_RIGHT=[0.995953,0,0.089879]
function geomAxis(lon,lat,groupYaw,v){
 const cl=cos(lon),sl=sin(lon),cb=cos(lat),sb=sin(lat)
 const e=[cl,0,-sl], n=[sl*cb,sb,cl*cb], s=cross(e,n)
 const vx=dot(v,e), vy=dot(v,n), vz=dot(v,s)
 const cy=cos(groupYaw),sy=sin(groupYaw)
 return [vx*cy-vz*sy, vy, vx*sy+vz*cy]
}
function campFlagYaw(lon,lat,groupYaw){
 const R=geomAxis(lon,lat,groupYaw,CAM_RIGHT)
 const l=sqrt(R[0]*R[0]+R[2]*R[2])||1
 return atan2(-R[2]/l,R[0]/l)
}
// 旗面坐标系：略向俯瞰镜头仰起，S=屏幕向右(旗宽)，D=向下(旗高)，N=朝镜头正面
function flagFrame(lon,lat,groupYaw,tilt=FLAG_TILT){
 const Vv=geomAxis(lon,lat,groupYaw,CAM_VIEW)
 const Rr=geomAxis(lon,lat,groupYaw,CAM_RIGHT)
 const vh=norm([Vv[0],0,Vv[2]])
 const N=norm([vh[0]*cos(tilt),sin(tilt),vh[2]*cos(tilt)])
 const rn=dot(Rr,N)
 const S=norm([Rr[0]-N[0]*rn,Rr[1]-N[1]*rn,Rr[2]-N[2]*rn])
 const D=cross(S,N)
 return {S,D,N}
}
// 旗帜参数：略向初始俯瞰镜头仰起，旗宽沿屏幕水平展开，竖杆位于悬挂边外侧
const FLAG_GAP=.0036, FLAG_TILT=.58
const FLAG_DEFS=[
 [{x:-.040,z:.062,yaw:-.04,h:.080,w:.031}],
 [{x:-.044,z:.070,yaw:-.08,h:.086,w:.034},{x:.046,z:.064,yaw:.06,h:.082,w:.032}],
 [{x:-.048,z:.074,yaw:-.10,h:.090,w:.036},{x:.048,z:.068,yaw:.08,h:.086,w:.034},{x:-.078,z:-.018,yaw:-.02,h:.094,w:.033}],
 [{x:-.050,z:.078,yaw:-.12,h:.096,w:.038},{x:.050,z:.072,yaw:.10,h:.091,w:.036},{x:-.080,z:-.020,yaw:-.04,h:.100,w:.035},{x:.082,z:-.022,yaw:.04,h:.096,w:.034}]
]
const PLAYER_FLAG={x:.028,z:-.013,yaw:campFlagYaw(-.208,.432,1.35),h:.088,w:.038}

function addFlagPole(b,def,fid,seed){
 const {x,z,h}=def, col=FCOL[fid], light=FLIGHT[fid]
 // 竖杆位于旗面悬挂边外侧，不横穿旗面
 b.rod([x,0,z],[x,h+.006,z],.0025,.0015,5,C(BARK[(seed+1)%6]),C(BARK[(seed+3)%6]),{capA:false,capB:CUTWOOD,jitter:.1})
 // 杆顶束绳与挂环（旗布由上方系挂在杆侧）
 for(const yy of [h-.007,h-.001]){
  b.rock(x,yy,z,.0020,.0012,.0019,C(ROPE,.9),{sides:5})
 }
 // 顶饰：族色羽/骨珠与垂穗
 b.rod([x,h+.004,z],[x,h+.012,z],.0014,.0007,4,C(col),C(light),{})
 b.rock(x,h+.013,z,.0022,.0052,.0012,C(col),{sides:4,phase:fid})
 b.rock(x,h+.020,z,.0014,.0032,.0009,C(light),{sides:4})
 b.rod([x,h-.010,z],[x,h-.018,z],.0012,.0005,4,C(ROPE),C(BONE),{})
 b.rock(x+.002,h-.019,z,.0014,.0030,.0009,C(fid===2?'#ffd27a':light),{sides:4})
 // 杆脚石堆
 b.rock(x,.003,z,.0050,.0040,.0046,C(STONE[(seed+fid)%STONE.length],.9),{sides:5})
}
const SINEW_ROPE='#cdbb92'

//  villagers（小人）合并几何：腿、兽皮衣、族色腰带、头、发、长矛
function buildPersonGeo(fid){
 const b=new Batch(7300+fid*53)
 const col=FCOL[fid],dark=FDARK[fid]
 b.block(-.0030,.0050,0,.0032,.0100,.0036,C('#33251c'))
 b.block(.0030,.0050,0,.0032,.0100,.0036,C('#33251c'))
 b.frustum(.008,.0195,.0052,.0061,6,0,C(dark),C(col,.55),{})
 b.frustum(.0105,.0135,.0057,.0060,6,0,C(col),C(col),{})
 // 斜挎皮带
 b.rod([-.0045,.019,.002],[.0045,.011,.0035],.0012,.0012,4,C('#4a3323'),C(ROPE),{capA:false,capB:false})
 // 手臂
 b.rod([-.0058,.018,0],[-.0078,.010,.0025],.0016,.0012,4,C(SKIN),C(SKIN),{})
 b.rod([.0058,.018,0],[.0082,.011,.0020],.0016,.0012,4,C(SKIN),C(SKIN),{})
 // 头与发
 b.rock(0,.0240,.0010,.0042,.0046,.0040,C(SKIN),{sides:6})
 b.rock(0,.0268,-.0003,.0041,.0031,.0038,C('#2a211b'),{sides:6})
 // 头带/羽饰
 b.frustum(.0260,.0276,.0043,.0042,6,0,C(col),C(col),{cx:0,cz:.0008})
 if(fid===0)b.rock(.0030,.0292,-.0005,.0010,.0034,.0007,C(FLIGHT[0]),{sides:4})
 else if(fid===1)b.rod([-.002,.028,0],[-.004,.034,-.001],.0008,.0004,4,C(BONE),C(col),{})
 else b.rock(-.002,.0300,-.0003,.0010,.0030,.0007,C('#ffb347'),{sides:4})
 // 矛
 b.rod([.0080,.0010,.0035],[.0072,.0345,.0032],.0009,.0007,4,C(BARK[3]),C('#7a5f42'),{})
 b.rod([.0072,.0345,.0032],[.0078,.0395,.0032],.0015,.0003,4,C(BONE,.9),C(fid===2?col:BONE),{capA:false})
 return b.make()
}

// 旧石器时代（r.level===0）的野人：仅粗糙兽皮，无武器、无金属、无族色装饰
function buildWildPersonGeo(fid){
 const b=new Batch(7400+fid*59)
 const hideC=HIDE[(fid*2+1)%HIDE.length],hideD=C(hideC,.70)
 b.block(-.0030,.0050,0,.0032,.0100,.0036,C('#4a362a'))
 b.block(.0030,.0050,0,.0032,.0100,.0036,C('#4a362a'))
 // 粗兽皮裹身，下摆毛边参差
 b.frustum(.0085,.0200,.0058,.0066,6,0,hideD,C(hideC,.83),{})
 b.frustum(.0190,.0225,.0063,.0050,6,0,hideD,C(hideC,.83),{})
 for(let k=0;k<5;k++){
  const a=k*TAU/5+.3
  b.rock(sin(a)*.0046,.0088,cos(a)*.0042,.0011,.0018,.0011,C(hideC,.86+(k%2)*.12),{sides:4})
 }
 // 赤裸手臂
 b.rod([-.0058,.018,0],[-.0076,.010,.0025],.0016,.0012,4,C(SKIN),C(SKIN),{})
 b.rod([.0058,.018,0],[.0078,.011,.0020],.0016,.0012,4,C(SKIN),C(SKIN),{})
 // 头与蓬乱长发
 b.rock(0,.0240,.0010,.0042,.0046,.0040,C(SKIN),{sides:6})
 b.rock(0,.0270,-.0005,.0042,.0035,.0039,C('#2a211b'),{sides:6})
 b.rock(-.0028,.0245,-.0012,.0014,.0028,.0014,C('#2a211b'),{sides:4})
 b.rock(.0028,.0245,-.0012,.0014,.0027,.0014,C('#241c17'),{sides:4})
 return b.make()
}

function buildFlameGeo(){
 const b=new Batch(101)
 // 三舌火焰（底部在 y=0）
 b.frustum(0,.022,.0085,.0005,5,0,C('#c9481c'),C('#ffb347'),{capBot:true,botColor:C('#7a2a12')})
 b.frustum(.003,.017,.0055,.0004,5,.6,C('#e67b26'),C('#ffe08a'),{})
 b.frustum(0,.015,.0050,.0004,5,1.2,C('#d95a1e'),C('#ffd27a'),{cx:-.007,cz:.001,capBot:true})
 b.frustum(0,.013,.0045,.0004,5,2.0,C('#d95a1e'),C('#ffd27a'),{cx:.007,cz:-.001,capBot:true})
 b.frustum(.002,.019,.0030,.0003,4,.4,C('#ffd27a'),C('#fff3c4'),{cx:.001,cz:.002})
 return b.make()
}

// 边缘渐隐的径向接触阴影贴图（替代原来实心棕色圆垫）
function makeShadowTex(){
 const S=128
 if(typeof document!=='undefined'){
  try{
   const cv=document.createElement('canvas');cv.width=cv.height=S
   const ctx=cv.getContext('2d')
   if(ctx){
    ctx.clearRect(0,0,S,S)
    const blobs=[[S*.50,S*.50,S*.47,.40],[S*.42,S*.47,S*.25,.16],[S*.59,S*.53,S*.29,.15],[S*.51,S*.44,S*.18,.12]]
    for(const [bx,by,br,al] of blobs){
     const g=ctx.createRadialGradient(bx,by,0,bx,by,br)
     g.addColorStop(0,`rgba(25,20,14,${al})`)
     g.addColorStop(.42,`rgba(25,20,14,${al*.58})`)
     g.addColorStop(.76,`rgba(25,20,14,${al*.18})`)
     g.addColorStop(1,'rgba(25,20,14,0)')
     ctx.fillStyle=g;ctx.beginPath();ctx.arc(bx,by,br,0,TAU);ctx.fill()
    }
    // 少量不规则斑驳，使阴影边缘自然散开
    for(let i=0;i<40;i++){
     const a=TAU*i/40,rr=(.26+.30*((i*37)%17)/17)*S
     const x=S*.5+sin(a)*rr,y=S*.5+cos(a)*rr
     const r=(4+((i*13)%7))
     const g=ctx.createRadialGradient(x,y,0,x,y,r*1.9)
     g.addColorStop(0,'rgba(25,20,14,.075)');g.addColorStop(1,'rgba(25,20,14,0)')
     ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r*1.9,0,TAU);ctx.fill()
    }
    const tex=new T.CanvasTexture(cv)
    tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping
    tex.needsUpdate=true
    return tex
   }
  }catch(e){}
 }
 const n=16,data=new Uint8Array(n*n*4)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const dx=(i+.5)/n-.5,dy=(j+.5)/n-.5,d=sqrt(dx*dx+dy*dy)/.5
  const a=max(0,1-d),alpha=Math.round(255*Math.pow(a,2.1)*.42)
  const k=(j*n+i)*4;data[k]=25;data[k+1]=20;data[k+2]=14;data[k+3]=alpha
 }
 const tex=new T.DataTexture(data,n,n,T.RGBAFormat)
 tex.needsUpdate=true
 return tex
}

// ---------------------------------------------------------------------------
// 导出：创建一次，返回 (t,time) 更新函数
// ---------------------------------------------------------------------------
export function createClanArt(root,basis){
 const staticMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
 const flameMat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.9,depthWrite:false,side:T.DoubleSide,toneMapped:false})
 const smokeMat=new T.MeshBasicMaterial({color:'#cfc3b0',transparent:true,opacity:.20,depthWrite:false})
 const personMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
 const atlas=makeAtlas()
 const flagMat=new T.MeshLambertMaterial({map:atlas,vertexColors:true,side:T.DoubleSide,emissive:new T.Color('#2b231a'),emissiveIntensity:.24})
 const flameGeo=buildFlameGeo()
 const smokeGeo=new T.IcosahedronGeometry(.006,0)
 const shadowTex=makeShadowTex()
 const shadowMat=new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 const shadowGeo=new T.PlaneGeometry(1,1);shadowGeo.rotateX(-PI/2)

 // 每个氏族根节点（敌营共用同一套本地几何，运行时移到对应 r.x/r.y）
 const campGroups=[],tiers=[[],[],[]],people=[],wildPeople=[],flames=[],smokes=[]
 for(let f=0;f<3;f++){
  const group=new T.Group();group.name='enemyClan'+f;group.visible=false
  root.add(group);campGroups.push(group)
  // 边缘渐隐的局部接触阴影（贴地，替代实心棕圆垫；3 个营共用几何与材质）
  const shadow=new T.Mesh(shadowGeo,shadowMat)
  shadow.name='clanContactShadow'+f
  shadow.position.y=.00105;shadow.scale.set(.242,1,.228)
  shadow.renderOrder=-1;shadow.frustumCulled=false
  group.add(shadow)
  for(let lv=0;lv<4;lv++){
   const geo=buildCamp(f,lv).make()
   const mesh=new T.Mesh(geo,staticMat)
   mesh.name=`clanCamp_${f}_${lv}`
   mesh.castShadow=true;mesh.receiveShadow=true;mesh.visible=false
   group.add(mesh);tiers[f].push(mesh)
  }
  // 小人（InstancedMesh）
  const pgeo=buildPersonGeo(f)
  const pm=new T.InstancedMesh(pgeo,personMat,6)
  pm.name='clanPeople'+f;pm.frustumCulled=false;pm.castShadow=false
  pm.count=0;group.add(pm);people.push(pm)
  // 旧石器野人（仅兽皮，无武器装饰）
  const wpgeo=buildWildPersonGeo(f)
  const wpm=new T.InstancedMesh(wpgeo,personMat,6)
  wpm.name='clanWildPeople'+f;wpm.frustumCulled=false;wpm.castShadow=false
  wpm.count=0;group.add(wpm);wildPeople.push(wpm)
  // 火焰
  const flame=new T.Mesh(flameGeo,flameMat)
  flame.position.set(0,.0055,FIRE_Z);flame.frustumCulled=false;group.add(flame);flames.push(flame)
  // 炊烟
  const sm=new T.InstancedMesh(smokeGeo,smokeMat,6)
  sm.frustumCulled=false;sm.castShadow=false;sm.count=6;group.add(sm);smokes.push(sm)
 }
 // 旗帜静态旗杆烘焙进对应营地层级（在 buildCamp 之后追加，单独一次合并进几何？）
 // 为保持每个层级仍只有 1 个静态 drawcall，直接在 buildCamp 内无法访问 FLAG_DEFS 之前的定义；
 // 这里在构建后通过将旗杆并入几何数组实现（追加顶点到已有几何）。
 for(let f=0;f<3;f++){
  for(let lv=0;lv<4;lv++){
   const b=new Batch(8100+f*47+lv*13)
   const defs=FLAG_DEFS[lv]
   for(let k=0;k<defs.length;k++)addFlagPole(b,defs[k],f,900+f*10+lv*3+k)
   const extra=b.make()
   const mesh=tiers[f][lv]
   if(extra.attributes.position.count){
    // 合并到现有几何
    const p0=mesh.geometry.attributes.position.array,c0=mesh.geometry.attributes.color.array
    const p1=extra.attributes.position.array,c1=extra.attributes.color.array
    const pos=new Float32Array(p0.length+p1.length);pos.set(p0);pos.set(p1,p0.length)
    const col=new Float32Array(c0.length+c1.length);col.set(c0);col.set(c1,c0.length)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('color',new T.BufferAttribute(col,3))
    g.computeVertexNormals();g.computeBoundingSphere()
    mesh.geometry.dispose();mesh.geometry=g
    extra.dispose()
   }
  }
 }

 // 本族标识（固定位置：篝火左侧）
 const playerGroup=new T.Group();playerGroup.name='playerClanEmblem';playerGroup.visible=false
 root.add(playerGroup)
 const playerMeshes=[]
 for(let f=0;f<3;f++){
  // 将本族旗杆并入本族静态标识
  const b=buildPlayerEmblem(f)
  addFlagPole(b,PLAYER_FLAG,f,1400+f)
  const mesh=new T.Mesh(b.make(),staticMat)
  mesh.name='playerEmblem'+f;mesh.castShadow=true;mesh.receiveShadow=true;mesh.visible=false
  playerGroup.add(mesh);playerMeshes.push(mesh)
 }

 // 旗面动态网格（1 次 drawcall）
 const COLS=5,ROWS=4,V=(COLS+1)*(ROWS+1),IDX=COLS*ROWS*6,MAXF=9
 const fpos=new Float32Array(MAXF*V*3),fuv=new Float32Array(MAXF*V*2),fcol=new Float32Array(MAXF*V*3),fnor=new Float32Array(MAXF*V*3)
 const fidx=[]
 for(let f=0;f<MAXF;f++){
  const base=f*V
  for(let j=0;j<=ROWS;j++)for(let i=0;i<=COLS;i++){
   const k=base+j*(COLS+1)+i, v=j/ROWS, u=i/COLS
   const sh=.84+.18*(1-v)-.06*u
   fcol[k*3]=sh;fcol[k*3+1]=sh;fcol[k*3+2]=sh
  }
  for(let j=0;j<ROWS;j++)for(let i=0;i<COLS;i++){
   const a=base+j*(COLS+1)+i,b=a+1,c=a+COLS+1,d=c+1
   fidx.push(a,c,b, b,c,d)
  }
 }
 const fgeo=new T.BufferGeometry()
 const posAttr=new T.BufferAttribute(fpos,3);posAttr.setUsage(T.DynamicDrawUsage)
 const uvAttr=new T.BufferAttribute(fuv,2);uvAttr.setUsage(T.DynamicDrawUsage)
 const norAttr=new T.BufferAttribute(fnor,3);norAttr.setUsage(T.DynamicDrawUsage)
 fgeo.setAttribute('position',posAttr)
 fgeo.setAttribute('uv',uvAttr)
 fgeo.setAttribute('color',new T.BufferAttribute(fcol,3))
 fgeo.setAttribute('normal',norAttr)
 fgeo.setIndex(fidx)
 fgeo.setDrawRange(0,0)
 fgeo.boundingSphere=new T.Sphere(new T.Vector3(0,0,0),3)
 const flagMesh=new T.Mesh(fgeo,flagMat)
 flagMesh.name='clanFlags';flagMesh.frustumCulled=false;flagMesh.castShadow=false
 flagMesh.visible=false;root.add(flagMesh)

 // 预分配运行时对象
 const _m=new T.Matrix4(),_rot=new T.Matrix4(),_v=new T.Vector3()
 const _dummy=new T.Object3D(),_color=new T.Color()
 const campMat=[new T.Matrix4(),new T.Matrix4(),new T.Matrix4()]
 const playerMat=new T.Matrix4()
 const PX=-.208,PY=.432,PYAW=1.35
 playerMat.copy(basis(PX,PY,1.009)).multiply(_rot.makeRotationY(PYAW))
 playerMat.decompose(playerGroup.position,playerGroup.quaternion,playerGroup.scale)
 const playerFrame=flagFrame(PX,PY,PYAW)
 const flagSlots=[]
 for(let i=0;i<MAXF;i++)flagSlots.push({fid:0,def:PLAYER_FLAG,mat:playerMat,frame:playerFrame})
 // 每个氏族小人的运动参数
 const personSeeds=[]
 for(let f=0;f<3;f++){
  const rr=rng(9500+f*61),arr=[]
  for(let i=0;i<6;i++)arr.push({
   phase:rr()*TAU,rad:.036+rr()*.021,speed:(rr()<.5?-1:1)*(.28+rr()*.34),
   scale:.78+rr()*.28,idle:i%3===2,
   ix:(rr()-.5)*.055,iz:(rr()-.5)*.030+FIRE_Z*.2,yaw:rr()*TAU,ph2:rr()*TAU
  })
  personSeeds.push(arr)
 }
 const TARGET=[-.14,.42]
 let lastPlayer=-1
 let lastLevels=[-1,-1,-1]
 let lastRivalKey=''

 return function(t,time){
  const s=t&&t.society
  const live=!!(s&&typeof s==='object'&&Number.isInteger(s.player)&&s.player>=0&&s.player<3&&Array.isArray(s.rivals))
  if(!live){
   playerGroup.visible=false;flagMesh.visible=false
   for(let f=0;f<3;f++)campGroups[f].visible=false
   return
  }
  const pf=s.player
  const tl=typeof t.level==='number'?t.level:1
  // 旧石器时代（t.level===0）：不显示本族木雕、木桩神像与旗帜；level>=1 恢复
  playerGroup.visible=tl>=1
  for(let f=0;f<3;f++)playerMeshes[f].visible=tl>=1&&f===pf
  // 两个敌方氏族至多各占一座营地
  const active=[null,null,null]
  for(let i=0;i<s.rivals.length&&i<4;i++){
   const r=s.rivals[i]
   if(!r||typeof r!=='object')continue
   const id=floor(r.id)
   if(!(id>=0&&id<3)||id===pf||active[id])continue
   active[id]={r,i}
  }
  let nf=0
  // 本族旗
  if(tl>=1&&nf<MAXF){const e=flagSlots[nf++];e.fid=pf;e.def=PLAYER_FLAG;e.mat=playerMat;e.frame=playerFrame}
  // 敌营
  for(let f=0;f<3;f++){
   const info=active[f]
   if(!info){
    campGroups[f].visible=false
    continue
   }
   const r=info.r
   let lon=r.x,lat=r.y
   if(!Number.isFinite(lon)||!Number.isFinite(lat)){
    const site=CAMP_SITES&&CAMP_SITES[info.i]
    const fb=Array.isArray(site)&&site.length===2?site:(info.i===0?[-.92,.18]:[.69,.272])
    lon=fb[0];lat=fb[1]
   }
   // 寨门朝向村庄方向；营地固定在 r.x,r.y
   const dx=cos(lat)*(TARGET[0]-lon),dz=-(TARGET[1]-lat)
   const yaw=atan2(dx,dz)
   campMat[f].copy(basis(lon,lat,1.009))
   if(Number.isFinite(yaw))campMat[f].multiply(_rot.makeRotationY(yaw))
   const g=campGroups[f]
   campMat[f].decompose(g.position,g.quaternion,g.scale)
   g.visible=true
   const rLevel=typeof r.level==='number'?r.level:0
   const wild=rLevel<=0
   // r.level===0：原始状态，不显示任何棚屋/围墙/木桩/铺地/器物/旗帜；r.level>=1 从原树皮棚层级开始逐级成长
   const lv=wild?-1:clamp(floor(rLevel)-1,0,3)
   for(let k=0;k<4;k++)tiers[f][k].visible=k===lv
   // 小人活动
   const pm=people[f],wpm=wildPeople[f],ps=personSeeds[f]
   const pop=typeof r.population==='number'?r.population:4
   const grown=wild?0:clamp(floor(rLevel)-1,0,3)
   const pcount=clamp(1+(wild?0:grown+1)+floor(max(0,pop)/4),1,6)
   pm.count=wild?0:pcount
   wpm.count=wild?pcount:0
   for(let i=0;i<pcount;i++){
    const q=ps[i]
    if(q.idle){
     const bx=q.ix, bz=q.iz
     const bob=abs(sin(time*2.2+q.ph2))*.0013
     _dummy.position.set(bx+sin(time*.5+q.phase)*.004,.0000+bob,bz+cos(time*.4+q.ph2)*.004)
     _dummy.rotation.set(0,q.yaw+sin(time*.35+q.phase)*.75,0)
     const sc=q.scale*(1+.02*sin(time*3+q.phase))
     _dummy.scale.setScalar(sc)
    }else{
     const ang=time*q.speed+q.phase
     const rad=q.rad*(1+.08*sin(time*.7+q.ph2))
     const x=sin(ang)*rad, z=cos(ang)*rad*.82+FIRE_Z*.22
     const bob=abs(sin(time*4.6+q.ph2))*.0016
     _dummy.position.set(x,bob,z)
     const vx=cos(ang)*q.speed, vz=-sin(ang)*q.speed*.82
     _dummy.rotation.set(0,atan2(vx,vz),0)
     _dummy.scale.setScalar(q.scale*(1+.015*sin(time*6+q.phase)))
    }
    _dummy.updateMatrix()
    if(wild)wpm.setMatrixAt(i,_dummy.matrix)
    else pm.setMatrixAt(i,_dummy.matrix)
   }
   if(wild)wpm.instanceMatrix.needsUpdate=true
   else pm.instanceMatrix.needsUpdate=true
   // 火焰：旧石器敌人第 4 天后才生火；无火时连炊烟也不显示
   const day=typeof t.day==='number'?t.day:1
   const lit=!wild||day>=4
   const fl=flames[f]
   fl.visible=lit
   const fs=.82+(wild?0:lv)*.115
   fl.position.y=wild?.0028:.0055
   if(lit){
    fl.rotation.y=time*1.35+f*1.7
    fl.scale.set(fs*(.94+.09*sin(time*8.7+f*2)),fs*(.90+.19*sin(time*6.8+f)+.08*sin(time*12.7+f)),fs*(.94+.09*cos(time*7.4+f)))
   }
   // 炊烟上升
   const sm=smokes[f],sScale=.72+(wild?0:lv)*.08
   sm.count=lit?6:0
   if(lit)for(let k=0;k<6;k++){
    const a=(time*.21+k/6+f*.17)%1
    const yy=.026+a*.070
    const sw=sin(PI*a)
    _dummy.position.set(
     sin(time*.45+k*1.8+f)*.011*a+.005*sin(k*5.1+f),
     yy,
     FIRE_Z+cos(time*.37+k*2.3+f)*.009*a
    )
    _dummy.rotation.set(k*1.3+a*1.4,time*.3+k,a*.7)
    _dummy.scale.setScalar((.35+1.35*sw)*sScale)
    _dummy.updateMatrix();sm.setMatrixAt(k,_dummy.matrix)
   }
   if(lit)sm.instanceMatrix.needsUpdate=true
   // 旗帜：旧石器敌人不立旗；r.level>=1 按棚屋/聚落层级恢复
   if(!wild){
    const defs=FLAG_DEFS[lv]
    const frame=flagFrame(lon,lat,yaw)
    for(let k=0;k<defs.length&&nf<MAXF;k++){
     const e=flagSlots[nf++];e.fid=f;e.def=defs[k];e.mat=campMat[f];e.frame=frame
    }
   }
  }
  // 更新合并旗面
  flagMesh.visible=nf>0
  if(nf>0){
   for(let k=0;k<nf;k++){
    const e=flagSlots[k],def=e.def,M=e.mat,fr=e.frame,V0=k*V
    const sx=fr.S[0],sy=fr.S[1],sz=fr.S[2]
    const dx=fr.D[0],dy=fr.D[1],dz=fr.D[2]
    const nx=fr.N[0],ny=fr.N[1],nz=fr.N[2]
    const tile=e.fid/3+0.012/3, tw=(1-.024)/3
    const phase=e.fid*1.7+def.x*31+def.z*17
    const fh=def.w*1.16
    const bx=def.x+sx*FLAG_GAP, bz=def.z+sz*FLAG_GAP, by=def.h-.0062+sy*FLAG_GAP
    for(let j=0;j<=ROWS;j++){
     const v=j/ROWS
     for(let i=0;i<=COLS;i++){
      const u=i/COLS, idx=V0+j*(COLS+1)+i
      const sway=(sin(time*2.5+phase+u*3.1+v*1.5)*.0075+sin(time*1.6+phase*1.3+v*2.2)*.0025)*u
      const curl=sin(time*3.2+phase+u*4.2+v*.8)*.0028*u*u
      const droop=.0022*u*u+ (j===ROWS? .0019*abs(sin(i*2.1+phase)) : 0)
      const along=fh*v+droop
      const wave=sway+curl
      const lx=bx+sx*def.w*u+dx*along+nx*wave
      const ly=by+sy*def.w*u+dy*along+ny*wave*.55
      const lz=bz+sz*def.w*u+dz*along+nz*wave
      _v.set(lx,ly,lz).applyMatrix4(M)
      fpos[idx*3]=_v.x;fpos[idx*3+1]=_v.y;fpos[idx*3+2]=_v.z
      fuv[idx*2]=tile+u*tw
      fuv[idx*2+1]=1-v
     }
    }
   }
   posAttr.needsUpdate=true;uvAttr.needsUpdate=true
   fgeo.setDrawRange(0,nf*IDX)
   fgeo.computeVertexNormals()
   norAttr.needsUpdate=true
  }else fgeo.setDrawRange(0,0)
  lastPlayer=pf
 }
}
