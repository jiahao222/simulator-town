// originCamp.js — 原始社会岛民营地（采集 / 氏族 / 农耕村社）静态资产
// 仅使用 Three.js 顶点色合并几何体；每个阶段一个绘制批次，运行时只切换可见性。
import * as T from 'three'

const {sin,cos,sqrt,abs,PI,floor,min,max}=Math, TAU=PI*2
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
function h2(x,y){
 let n=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)
 n=Math.imul(n^(n>>>13),1274126177)
 return ((n^(n>>>16))>>>0)/4294967296
}
function rng(seed){
 let s=(seed>>>0)||1
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}

const STRAW=['#75633c','#8f7a49','#a68d55','#6a5834','#b39a60','#847044','#9c854f']
const HIDE=['#8f5e3f','#a06e4a','#7b4d33','#ad7a54','#68412c','#966341']
const STONE=['#5c5a52','#6d685c','#7b7567','#50514b','#8a8272','#5e574c','#76776c']
const BARK=['#4b382a','#5a4333','#3f3024','#634a37','#54402f','#6a503b']
const woodDark='#3a2b20', woodMid='#5b4432', woodLit='#7a5d43'
const cutWood='#c19a65', cutWood2='#a98352', rope='#a88b5f', sinew='#cdbb92'
const hideAccent='#b45a30', ochre='#a94d2c', ochreDark='#7c3523', bone='#d7c59d'
const earthDark='#3e3328', earth='#574634', earthLit='#6b5741'

// ---------------------------------------------------------------------------
// 顶点色合并器：所有图元在构建期写入同一对 position/color 数组
// ---------------------------------------------------------------------------
class Batch{
 constructor(basis){
  this.basis=basis; this.p=[]; this.c=[]; this.zones=[]; this.zone=null
  this.m=new T.Matrix4(); this.r=rng(1)
 }
 at(x,y,limit,rot=0,seed=1){
  this.m.copy(this.basis(x,y,1.009))
  if(rot)this.m.multiply(new T.Matrix4().makeRotationY(rot))
  this.zone={x,y,limit,maxR:0,maxY:-1e9,tris:0}
  this.zones.push(this.zone)
  this.r=rng(seed)
  return this
 }
 v(p,col){
  const z=this.zone
  if(z){
   const r=sqrt(p[0]*p[0]+p[2]*p[2])
   if(r>z.maxR)z.maxR=r
   if(p[1]>z.maxY)z.maxY=p[1]
  }
  const e=this.m.elements,x=p[0],y=p[1],zz=p[2]
  this.p.push(e[0]*x+e[4]*y+e[8]*zz+e[12],e[1]*x+e[5]*y+e[9]*zz+e[13],e[2]*x+e[6]*y+e[10]*zz+e[14])
  this.c.push(col[0],col[1],col[2])
 }
 tri(a,b,c,ca,cb=ca,cc=ca,hint=Y){
  if(dot(cross(sub(b,a),sub(c,a)),hint)<0){
   const t=b;b=c;c=t; const tc=cb;cb=cc;cc=tc
  }
  this.v(a,ca);this.v(b,cb);this.v(c,cc)
  if(this.zone)this.zone.tris++
 }
 quad(a,b,c,d,ca,cb=ca,cc=ca,cd=ca,hint=Y){
  this.tri(a,b,c,ca,cb,cc,hint)
  this.tri(a,c,d,ca,cc,cd,hint)
 }
 triDouble(a,b,c,ca,cb=ca,cc=ca,hint=Z){
  this.tri(a,b,c,ca,cb,cc,hint)
  this.tri(a,b,c,shade(ca,.72),shade(cb,.72),shade(cc,.72),mul(hint,-1))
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
 // 任意方向圆木/绳索/枝干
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
   const j1=jitter?1+(this.r()-.5)*jitter:1, j2=jitter?1+(this.r()-.5)*jitter:1
   A.push(add(a,dir,ra*j1)); B.push(add(b,dir,rb*j2))
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides
   const hint=norm(add(add(sub(A[i],a),sub(A[j],a)),[1e-7,0,0]))
   const f1=jitter?1+(this.r()-.5)*jitter*.95:1, f2=jitter?1+(this.r()-.5)*jitter*.95:1
   this.quad(A[i],A[j],B[j],B[i],shade(colA,f1),shade(colA,f1),shade(colB,f2),shade(colB,f2),hint)
  }
  const capA=o.capA===undefined?shade(colA,.74):o.capA
  const capB=o.capB===undefined?shade(colB,.82):o.capB
  if(capA!==false){
   const ca0=typeof capA==='string'?C(capA):capA, ctr=o.capStart||ca0
   for(let i=0;i<sides;i++){
    const j=(i+1)%sides,cf=i%2?shade(ca0,.86):ca0
    this.tri(a,A[i],A[j],ctr,cf,cf,mul(az,-1))
   }
  }
  if(capB!==false){
   const cb0=typeof capB==='string'?C(capB):capB, ctr=o.capEnd||cb0
   for(let i=0;i<sides;i++){
    const j=(i+1)%sides,cf=i%2?cb0:shade(cb0,.88)
    this.tri(b,B[i],B[j],ctr,cf,cf,az)
   }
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
   const f0=o.weave?(i%2?.87:1.07):1, f1=o.weave?(i%2?.96:1.05):1
   this.quad(bot[i],bot[j],top[j],top[i],shade(ca,f0),shade(ca,f0),shade(cb,f1),shade(cb,f1),hint)
  }
  if(o.capTop){
   const col=o.topColor?(typeof o.topColor==='string'?C(o.topColor):o.topColor):shade(cb,.96)
   const mid=[cx,y1,cz]
   for(let i=0;i<sides;i++){
    const j=(i+1)%sides
    this.tri(mid,top[i],top[j],col,col,col,Y)
   }
  }
  if(o.capBot){
   const col=o.botColor?(typeof o.botColor==='string'?C(o.botColor):o.botColor):shade(ca,.56)
   const mid=[cx,y0,cz]
   for(let i=0;i<sides;i++){
    const j=(i+1)%sides
    this.tri(mid,bot[i],bot[j],col,col,col,mul(Y,-1))
   }
  }
 }
 grid(nu,nv,fn,colFn,hint=Y){
  const pts=[],cols=[]
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
   const u=i/nu,v=j/nv
   pts.push(fn(u,v)); cols.push(colFn(u,v))
  }
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
   const a=pts[j*(nu+1)+i], b=pts[j*(nu+1)+i+1]
   const c=pts[(j+1)*(nu+1)+i+1], d=pts[(j+1)*(nu+1)+i]
   const ca=cols[j*(nu+1)+i], cb=cols[j*(nu+1)+i+1]
   const cc=cols[(j+1)*(nu+1)+i+1], cd=cols[(j+1)*(nu+1)+i]
   const h=typeof hint==='function'?hint((i+.5)/nu,(j+.5)/nv):hint
   this.quad(a,b,c,d,ca,cb,cc,cd,h)
  }
 }
 doubleGrid(nu,nv,fn,colFn,hint=Z,backShade=.58){
  this.grid(nu,nv,fn,colFn,hint)
  this.grid(nu,nv,fn,(u,v)=>shade(colFn(u,v),backShade),mul(hint,-1))
 }
 annulus(cx,cz,rIn,rOut,yIn,yOut,sides,col,hint=Y){
  const colA=typeof col==='string'?C(col):col
  const P=(a,r,y)=>[cx+sin(a)*r,y,cz+cos(a)*r]
  for(let i=0;i<sides;i++){
   const a=TAU*i/sides,b=TAU*(i+1)/sides
   const f=i%2?1.05:.86
   this.quad(P(a,rOut,yOut),P(b,rOut,yOut),P(b,rIn,yIn),P(a,rIn,yIn),
    shade(colA,f),shade(colA,f),shade(colA,f),shade(colA,f),hint)
  }
 }
 ringRod(cx,cy,cz,rx,rz,sides,thick,color,o={}){
  const seg=o.seg||4, col=typeof color==='string'?C(color):color
  for(let i=0;i<sides;i++){
   const a0=TAU*i/sides,a1=TAU*(i+1)/sides
   const p0=[cx+sin(a0)*rx,cy+(o.wave?Math.sin(a0*(o.waveN||3)+1.3)*o.wave:0),cz+cos(a0)*rz]
   const p1=[cx+sin(a1)*rx,cy+(o.wave?Math.sin(a1*(o.waveN||3)+1.3)*o.wave:0),cz+cos(a1)*rz]
   this.rod(p0,p1,thick,thick,seg,shade(col,.92),shade(col,1.04),{capA:false,capB:false,jitter:o.jitter||0})
  }
 }
 // 低面数不规则天然石块
 rock(cx,cy,cz,rx,ry,rz,hex,o={}){
  const n=o.sides||6, phase=o.phase!==undefined?o.phase:this.r()*TAU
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
   const tc=shade(base,min(1.24,f*1.02)), bc=shade(base,f*.62)
   this.tri(top,ringT[i],ringT[j],tc,tc,tc,Y)
   const hint=[(ringB[i][0]+ringB[j][0])*.5-cx,ry*.25,(ringB[i][2]+ringB[j][2])*.5-cz]
   this.quad(ringT[i],ringT[j],ringB[j],ringB[i],tc,tc,bc,bc,hint)
  }
  if(o.bottom){
   const mid=[cx,cy-ry*.8,cz], bc=shade(base,.62)
   for(let i=0;i<n;i++){const j=(i+1)%n;this.tri(mid,ringB[i],ringB[j],bc,bc,bc,mul(Y,-1))}
  }
 }
}

// ---------------------------------------------------------------------------
// 小道具：陶罐、编篮、烘烤架、晾架、柴捆、石斧、兽皮铺盖
// ---------------------------------------------------------------------------
function potAt(b,cx,cz,r,h,seed,filled=false){
 const pal=['#a26b48','#8b573a','#b07a55','#96603f']
 const hex=pal[seed%pal.length], base=C(hex), light=C(hex,1.14), dark=C(hex,.64)
 b.frustum(0,h*.24,r*.54,r*.92,9,0,dark,base,{cx,cz,jitter:.04})
 b.frustum(h*.24,h*.62,r*.92,r*1.04,9,0,base,light,{cx,cz,jitter:.04})
 b.frustum(h*.62,h*.9,r*1.04,r*.68,9,0,light,base,{cx,cz})
 b.frustum(h*.9,h,r*.68,r*.88,9,0,base,light,{cx,cz,capTop:!filled,topColor:C('#281e18')})
 if(filled){
  b.rock(cx,h-.001,cz,r*.64,r*.12,r*.64,C('#c7a747'),{sides:8,phase:.2})
  if(seed%3===0)for(let i=0;i<4;i++){
   const a=i*1.37+seed,r0=r*.48*b.r()
   b.rock(cx+sin(a)*r0,h+.0013,cz+cos(a)*r0,r*.16,r*.15,r*.16,C(i%2?'#a94a30':'#d0a947'),{sides:4})
  }
 }
 b.ringRod(cx,h,cz,r*.86,r*.86,9,h*.16,shade(base,.86),{wave:.0004,waveN:5})
 if(seed%2===0){
  // 肩部深色刻纹带
  b.frustum(h*.5,h*.6,r*1.055,r*1.065,9,0,C(ochreDark,.9),C(ochreDark,1.05),{cx,cz})
 }
}
function bowl(b,cx,cz,r,h,seed,fill='grain'){
 const pal=['#a26b48','#8b573a','#b07a55']
 const base=C(pal[seed%pal.length]), dark=shade(base,.62), light=shade(base,1.16)
 b.frustum(0,h*.35,r*.42,r*.84,9,0,dark,base,{cx,cz})
 b.frustum(h*.35,h,r*.84,r*1.04,9,0,base,light,{cx,cz})
 b.frustum(h-.0015,h-.0005,r*.9,r*.82,9,0,fill==='grain'?C('#c9a84c'):C('#70482d'),C(fill==='grain'?'#d8b75e':'#70482d'),{cx,cz,capTop:true,topColor:fill==='grain'?C('#c9a84c'):C('#70482d')})
 b.ringRod(cx,h,cz,r*.98,r*.98,9,h*.11,light,{})
 if(fill==='grain')b.rock(cx,h,cz,r*.64,r*.18,r*.64,C('#c7a747'),{sides:7,phase:.5})
}
function basket(b,cx,cz,r,h,seed,filled=true,handle=false){
 const reed=['#b89a63','#a2824d','#c9ad76','#8e7040']
 const hex=reed[seed%reed.length], base=C(hex), dark=shade(base,.68), light=shade(base,1.12)
 b.frustum(0,h*.18,r*.7,r*.86,10,0,dark,base,{cx,cz,jitter:.05})
 b.frustum(h*.18,h*.82,r*.86,r*1.02,10,0,base,light,{cx,cz,weave:true,jitter:.05})
 b.frustum(h*.82,h,r*1.02,r*.96,10,0,light,shade(light,1.06),{cx,cz,weave:true})
 // 篮口编条
 b.ringRod(cx,h,cz,r*1.0,r*1.0,10,h*.13,shade(base,.92),{wave:.00035,waveN:4})
 b.ringRod(cx,h*.66,cz,r*1.01,r*1.01,10,h*.07,C('#7f633a'),{})
 // 竖向加固藤条
 for(let i=0;i<6;i++){
  const a=TAU*i/6+.3
  b.rod([cx+sin(a)*r*.78,-.001,cz+cos(a)*r*.78],[cx+sin(a)*r*1.02,h+.0005,cz+cos(a)*r*1.02],h*.07,h*.075,4,shade(base,.82),shade(base,1.08),{capA:false,capB:false})
 }
 if(filled){
  b.rock(cx,h-.001,cz,r*.76,r*.14,r*.76,C('#b99a55'),{sides:8})
  for(let i=0;i<5;i++){
   const a=i*1.61+seed*.7,rr=r*(.15+.42*b.r())
   b.rock(cx+sin(a)*rr,h+.002,cz+cos(a)*rr,r*(.15+.06*b.r()),r*.13,r*.15,C(i%3===0?'#9d4a30':i%3===1?'#cda744':'#7d8043'),{sides:5})
  }
  // 草穗/香草探出篮口
  for(let i=0;i<4;i++){
   const a=i*1.4+seed,x0=cx+sin(a)*r*.4,z0=cz+cos(a)*r*.4
   b.rod([x0,h-.004,z0],[x0+sin(a)*r*.5,h+.010+ .004*b.r(),z0+cos(a)*r*.5],h*.035,h*.02,4,C('#7d7c45'),C('#a99a57'),{capA:false})
  }
 }
 if(handle){
  const pts=[[cx-r*.9,h,cz],[cx-r*.55,h+h*.75,cz],[cx,h+h*.95,cz],[cx+r*.55,h+h*.75,cz],[cx+r*.9,h,cz]]
  for(let i=0;i<4;i++)b.rod(pts[i],pts[i+1],h*.075,h*.075,4,shade(base,.9),shade(base,1.08),{})
 }
}
// 石圈灰烬小烤架：叉枝支架 + 青枝格栅 + 烤肉/鱼
function bakingRack(b,ox,oz,s,seed,rotY=0){
 const cs=cos(rotY),sn=sin(rotY)
 const P=(x,y,z)=>[ox+x*cs+z*sn,y,oz-x*sn+z*cs]
 const rx=.020*s,rz=.0125*s,h=.025*s
 // 四角叉枝
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const x=sx*rx*.86,z=sz*rz*.82
  b.rod(P(x,-.002,z),P(x*.98,h,z*.98),.0019*s,.0015*s,5,C(BARK[(seed+1)%6]),C(woodMid),{jitter:.2})
  b.rod(P(x*.98,h-.003,z*.98),P(x*.98,h+.0045,z*1.35),.0012*s,.0008*s,4,C(BARK[2]),C(woodLit),{})
  b.rod(P(x*.98,h-.003,z*.98),P(x*.98,h+.0045,z*-1.05),.0012*s,.0008*s,4,C(BARK[2]),C(woodLit),{})
 }
 // 纵向承杆
 for(const sz of [-1,1])b.rod(P(-rx*1.0,h+.001,sz*rz*.98),P(rx*1.0,h+.001,sz*rz*.98),.0015*s,.0015*s,5,C(BARK[3]),C(BARK[4]),{jitter:.16})
 // 横向青枝格栅
 for(let i=0;i<5;i++){
  const x=(-.72+i*.36)*rx
  b.rod(P(x,h+.0028,-rz*1.08),P(x,h+.0028,rz*1.08),.00105*s,.00105*s,4,C('#6b6741'),C('#898557'),{jitter:.18})
 }
 // 石圈与炭灰
 for(let i=0;i<6;i++){
  const a=i*TAU/6+.25, rr=rx*.56
  b.rock(...P(sin(a)*rr,.0015,cos(a)*rz*.72),.0042*s,.0025*s,.0036*s,C(STONE[(i+seed)%STONE.length]),{sides:5})
 }
 const ashY=.0008
 b.frustum(0,ashY,.55*rx,.55*rx,10,0,C('#2a211c'),C('#3d342d'),{cx:ox,cz:oz,capTop:true,topColor:C('#3a312b')})
 for(let i=0;i<4;i++){
  const a=i*1.5+seed*.3
  b.rod(P(sin(a)*rx*.32,.002,cos(a)*rz*.3),P(sin(a+2)*rx*.15,.003,cos(a+2)*rz*.16),.0011*s,.0009*s,4,C('#261d18'),C('#5c3523'),{})
  b.rock(...P(sin(a+2)*rx*.24,.0017,cos(a+2)*rz*.22),.0019*s,.0013*s,.0017*s,C(i%2?'#b1532b':'#79351f'),{sides:4})
 }
 // 烤签：两条肉串 + 两条鱼
 for(let k=0;k<4;k++){
  const z=(-.012+k*.008)*s
  const fish=k%2===1
  b.rod(P(-rx*.92,h+.0042,z),P(rx*.92,h+.0042,z),.00072*s,.0006*s,4,C(woodDark),C(woodLit),{})
  const n=fish?1:3
  for(let j=0;j<n;j++){
   const x=(j-(n-1)/2)*.010*s
   if(fish){
    b.rock(...P(x,h+.0051,z),.0068*s,.0017*s,.0026*s,C('#9c8670'),{sides:5,phase:.8})
    b.tri(P(x-.0055*s,h+.005,z),P(x-.009*s,h+.005,z+.0026*s),P(x-.009*s,h+.005,z-.0026*s),C('#7e6a57'),C('#8a7461'),C('#8a7461'),Y)
    b.rod(P(x-.0055*s,h+.0048,z),P(x+.005*s,h+.0048,z),.0004*s,.0004*s,4,C('#d2c199'),C('#d2c199'),{})
   }else{
    b.rock(...P(x,h+.005,z),.0043*s,.0024*s,.0033*s,C(k===0?'#8f4e34':'#9b5a3b'),{sides:5})
    b.rock(...P(x,h+.0063,z),.0028*s,.0009*s,.0021*s,C('#5c3021'),{sides:4})
    b.rod(P(x-.004*s,h+.005,z),P(x+.004*s,h+.005,z),.00035*s,.00035*s,4,C('#d2c199'),C('#d2c199'),{})
   }
  }
 }
}
// 晾架 / 晾兽皮 / 储物
function dryingRack(b,ox,oz,w,h,d,seed,mode='hide'){
 b.r=rng(seed)
 const hw=w/2, topY=h, bot=12
 const hideHex=HIDE[seed%HIDE.length]
 const postCol=C(BARK[seed%6]), wood=C(woodMid)
 // 两端 A 字叉架
 for(const sx of [-1,1]){
  const x=ox+sx*hw
  b.rod([x,-.003,oz-d],[x,topY,oz],.0021,.0015,5,postCol,C(woodLit),{jitter:.22})
  b.rod([x,-.003,oz+d],[x,topY,oz],.0021,.0015,5,shade(postCol,.9),C(woodLit),{jitter:.22})
  // 绑扎绳结
  b.rod([x-.0014,topY-.004,oz],[x+.0014,topY-.001,oz],.0012,.0012,4,C(rope),C(sinew),{})
 }
 // 顶部横杆与中层横杆
 b.rod([ox-hw-.004,topY,oz],[ox+hw+.004,topY,oz],.0022,.0020,6,wood,C(woodLit),{jitter:.18})
 b.rod([ox-hw-.002,topY*.6,oz],[ox+hw+.002,topY*.6,oz],.0016,.0015,5,C(BARK[3]),C(BARK[4]),{jitter:.16})
 // 主兽皮：从横杆垂下，带自然垂坠
 const hwHide=hw*.74, yTop=topY-.0022, hDown=h*.64
 const hid=(u,v)=>{
  const x=ox+(u-.5)*2*hwHide*(1+.045*sin(v*5+seed))
  const y=yTop-v*hDown*(1+.03*sin(u*7+seed))
  const z=oz+.0012+.0034*Math.sin(PI*u)*Math.sin(PI*v*.85)+.0011*Math.sin(u*17+v*9+seed)
  return [x,y,z]
 }
 const hcol=(u,v)=>{
  const i=floor(u*5.99),j=floor(v*4.99)
  const base=C(hideHex)
  const edge=Math.min(1,Math.min(u,1-u)*6)*Math.min(1,Math.min(v,1-v)*5)
  return shade(base,(.72+.3*h2(i*7+seed,j*11))* (.82+.18*edge))
 }
 b.doubleGrid(6,5,hid,hcol,Z,.56)
 // 皮张边缘垂须
 for(let i=0;i<7;i++){
  const u=(i+.5)/7,x0=ox+(u-.5)*2*hwHide,x1=ox+(u+.25-.5)*2*hwHide
  const y=yTop-hDown*(1+.03*sin(u*7+seed))
  const len=.0025+.0045*h2(i*13+seed,7)
  b.triDouble([x0,y,oz+.0014],[x1,y,oz+.0014],[(x0+x1)*.5,y-len,oz+.0034],C(hideHex,.76),C(hideHex,.68),C(hideHex,.84),Z)
 }
 // 四角系绳
 for(const sx of [-1,1])for(const top of [true,false]){
  const x=ox+sx*hwHide*.96, y=top?yTop:yTop-hDown*.92
  b.rod([x,y,oz+.0015],[x+sx*.002,top?topY+.001:topY*.62,oz],.00075,.00075,4,C(sinew),C(rope),{})
 }
 // 皮面缝合与补丁
 const patchAt=(u,v,pw,ph,hex)=>{
  const p00=hid(u-pw,v-ph),p10=hid(u+pw,v-ph),p11=hid(u+pw,v+ph),p01=hid(u-pw,v+ph)
  const lift=p=>[p[0],p[1],p[2]+.0009]
  b.quad(lift(p00),lift(p10),lift(p11),lift(p01),C(hex),C(hex,1.04),C(hex,1.02),C(hex,.96),Z)
  for(const [u0,v0,u1,v1] of [[u-pw,v-ph,u+pw,v-ph],[u+pw,v-ph,u+pw,v+ph],[u+pw,v+ph,u-pw,v+ph],[u-pw,v+ph,u-pw,v-ph]]){
   const a=hid(u0,v0),c=hid(u1,v1)
   b.rod([a[0],a[1],a[2]+.0014],[c[0],c[1],c[2]+.0014],.00035,.00035,3,C(sinew),C(sinew),{capA:false,capB:false})
  }
 }
 patchAt(.34,.42,.11,.12,HIDE[(seed+2)%HIDE.length])
 patchAt(.68,.68,.07,.08,HIDE[(seed+4)%HIDE.length])
 if(mode==='mixed'){
  // 下横杆挂肉条与香草束
  for(let i=0;i<4;i++){
   const x=ox+(i-1.5)*hw*.36, y0=topY*.6, y1=topY*.36-.002*h2(i+seed,2)
   b.rod([x,y0,oz+.0015],[x,y1,oz+.002],.0011,.0009,4,C(i%2?'#8c4c33':'#a15e3e'),C('#6e3a29'),{jitter:.12})
   b.rod([x-.0007,y0,oz+.0015],[x+.0007,y0,oz+.0015],.0006,.0006,3,C(sinew),C(sinew),{})
  }
  for(let i=0;i<2;i++){
   const x=ox+(i?-.72:.78)*hw, y0=topY*.6
   for(let k=0;k<3;k++){
    const a=-.25+k*.25
    b.rod([x,y0,oz+.0015],[x+sin(a)*.004,y0-.010,oz+.002],.0006,.00035,3,C('#747548'),C('#9b965a'),{})
   }
  }
 }
}
// 捆扎柴堆
function woodBundle(b,ox,oz,yaw,len,rows,seed){
 b.r=rng(seed)
 const dx=cos(yaw),dz=-sin(yaw),px=sin(yaw),pz=cos(yaw)
 const P=(along,across,yy)=>[ox+dx*along+px*across,yy,oz+dz*along+pz*across]
 const spacing=.0064, rad0=.0028
 let maxRow=0,minRow=-1e9,maxY=0
 for(let row=0;row<rows;row++){
  const count=rows-row
  const yy=rad0+row*spacing*.88
  for(let k=0;k<count;k++){
   const across=(k-(count-1)*.5)*spacing*1.02+(b.r()-.5)*.0012
   const l=len*(.86+.2*b.r()), a0=-(l*.5)+(b.r()-.5)*.002
   const rr=rad0*(.84+.3*b.r())
   const col=C(BARK[(row*3+k+seed)%BARK.length])
   const p0=P(a0,across,yy),p1=P(a0+l,across+(b.r()-.5)*.001,yy+(b.r()-.5)*.0015)
   b.rod(p0,p1,rr*1.04,rr*.94,6,col,shade(col,1.07),{jitter:.22,capA:C(cutWood, .9+.1*b.r()),capB:C(cutWood2,.88+.12*b.r())})
   // 偶发枝节
   if((k+row+seed)%3===0){
    const t=.2+.5*b.r()
    const q=[p0[0]+(p1[0]-p0[0])*t,p0[1]+(p1[1]-p0[1])*t,p0[2]+(p1[2]-p0[2])*t]
    b.rod(q,[q[0]+px*.004+dx*.002,q[1]+.0035,q[2]+pz*.004+dz*.002],rr*.42,rr*.16,4,col,C(woodLit),{})
   }
   maxRow=max(maxRow,abs(across)+rr);maxY=max(maxY,yy+rr)
  }
 }
 // 两道捆扎绳圈
 const halfW=maxRow*1.02, cy=maxY*.5, ry=maxY*.56
 for(const along of [-len*.26,len*.26]){
  const sides=10
  for(let i=0;i<sides;i++){
   const a=TAU*i/sides,c=TAU*(i+1)/sides
   const q0=P(along+ .0005,sin(a)*halfW,cy+cos(a)*ry*1.02)
   const q1=P(along+ .0005,sin(c)*halfW,cy+cos(c)*ry*1.02)
   b.rod(q0,q1,.0012,.0012,4,C(rope),C(sinew),{capA:false,capB:false,jitter:.08})
  }
 }
}
// 石斧与砍剁木墩
function stoneAxe(b,ox,oz,s,seed,second=true){
 b.r=rng(seed)
 const stumpH=.013*s,stumpR=.0095*s
 b.frustum(-.002,stumpH,stumpR*1.06,stumpR*.92,10,.2,C(BARK[4]),C(BARK[1]),{cx:ox,cz:oz,jitter:.06,weave:true})
 b.frustum(stumpH-.001,stumpH+.0005,stumpR*.92,stumpR*.92,10,.2,C(cutWood),C(cutWood,1.08),{cx:ox,cz:oz,capTop:true,topColor:C(cutWood)})
 // 年轮刻线
 b.ringRod(ox,stumpH+.0007,oz,stumpR*.62,stumpR*.62,10,.00055,C(cutWood2),{})
 // 斧一：斜劈在墩上
 const top=[ox+.001,stumpH+.001,oz], head=[ox+.002,stumpH+.009,oz+.001]
 b.rod([ox-.009*s,stumpH+.022*s,oz-.004*s],[ox+.002,stumpH+.006,oz],.0019*s,.0016*s,6,C(woodMid),C(woodLit),{capA:C(cutWood),jitter:.15})
 // 石斧头：楔形双面
 const hx=ox+.0005,hz=oz+.0015
 b.rock(hx,stumpH+.006,hz,.0062*s,.0056*s,.0025*s,C('#6d746d'),{sides:6,phase:.4})
 b.tri([hx-.0045*s,stumpH+.0018,hz+.0022*s],[hx+.0045*s,stumpH+.0022,hz+.0022*s],[hx+.0006*s,stumpH-.0005,hz+.0026*s],C('#9aa091'),C('#b3b7a4'),C('#8e9487'),Z)
 // 交叉绑绳
 for(let k=0;k<3;k++){
  const y=stumpH+.006+k*.0018
  b.rod([hx-.004*s,y,hz+.0026*s],[hx+.004*s,y+.0015,hz+.0026*s],.00055*s,.00055*s,3,C(sinew),C(rope),{})
 }
 if(second){
  // 第二把石斧靠在木墩旁
  const ax=ox+stumpR*.95,az=oz-stumpR*.45
  b.rod([ax-.007*s,.001,az+.004*s],[ax+.004*s,.015*s,az-.001*s],.0015*s,.0013*s,5,C(BARK[3]),C(woodLit),{})
  b.rock(ax+.003*s,.016*s,az-.0005*s,.0046*s,.0040*s,.0020*s,C('#7b8075'),{sides:6,phase:1})
  b.rod([ax+.001*s,.016*s,az+.0015*s],[ax+.005*s,.0165*s,az-.0022*s],.0005*s,.0005*s,3,C(rope),C(sinew),{})
 }
 // 木屑
 for(let i=0;i<4;i++){
  const a=i*1.6+seed,rr=stumpR*(1.1+.5*b.r())
  b.triDouble([ox+sin(a)*rr,.0007,oz+cos(a)*rr],[ox+sin(a+.5)*rr,.0007,oz+cos(a+.5)*rr],[ox+sin(a+.25)*rr*1.2,.0007,oz+cos(a+.25)*rr*1.2],C(cutWood,.84),C(cutWood,.76),C(cutWood,.92),Y)
 }
}

// ---------------------------------------------------------------------------
// 采集营地：兽皮/茅草斜棚
// ---------------------------------------------------------------------------
function strawCol(i,j,seed,f=1){
 const hex=STRAW[(Math.abs(i*3+j*5+seed)|0)%STRAW.length]
 return C(hex,f*(.86+.2*h2(i*7+seed,j*13+3)))
}
function hideCol(i,j,seed,f=1){
 const hex=HIDE[(Math.abs(i*5+j*7+seed)|0)%HIDE.length]
 return C(hex,f*(.84+.2*h2(i*11+seed,j*17+5)))
}
function leanTo(b,L,kind,seed){
 b.r=rng(seed)
 const W=L*.62, Rx=W*1.04
 const zBack=-L*.62, zFront=L*.10, zStart=zBack*1.02, zEnd=L*.25, depth=zEnd-zStart
 const hb=.061+(seed%3)*.002, hf=.036
 const roofY=(x,z)=>{
  let t=(z-zStart)/(zEnd-zStart); t=max(0,min(1,t))
  return hb+.012+(hf+.009-(hb+.012))*t-.0022*sin(PI*t)*(.45+.55*cos(x/Rx*1.3))+.0006*sin(x*170+z*97+seed)
 }
 // 后立柱（带叉枝）、前立柱
 for(const sx of [-1,1]){
  const xb=sx*W*.82, zb=zBack*.88
  b.rod([xb,-.004,zb],[xb,hb+.002,zb],.0032,.0026,6,C(BARK[(seed+1)%6]),C(woodMid),{jitter:.24,capA:false,capB:false})
  b.rod([xb,hb-.008,zb],[xb,hb+.007,zb+.007],.0019,.0013,5,C(BARK[3]),C(woodLit),{})
  b.rod([xb,hb-.008,zb],[xb,hb+.007,zb-.007],.0019,.0013,5,C(BARK[3]),C(woodLit),{})
  const xf=sx*W*.78, zf=zFront*.85
  b.rod([xf,-.004,zf],[xf,hf+.004,zf],.0030,.0024,6,C(BARK[(seed+3)%6]),C(woodMid),{jitter:.22,capA:false,capB:false})
  b.rod([xf,hf-.004,zf],[xf,hf+.007,zf+.0055],.0017,.0012,5,C(BARK[3]),C(woodLit),{})
  b.rod([xf,hf-.004,zf],[xf,hf+.007,zf-.0055],.0017,.0012,5,C(BARK[3]),C(woodLit),{})
  // 侧向斜撑
  b.rod([xb,-.002,zb],[xf,hf*.66,zf],.0019,.0014,5,C(BARK[4]),C(woodMid),{jitter:.16})
 }
 // 脊杆、檐杆与椽子
 b.rod([-W-.007,hb+.007,zBack*.90],[W+.007,hb+.007,zBack*.90],.0030,.0027,6,C(BARK[2]),C(BARK[3]),{jitter:.22})
 b.rod([-W-.004,hf+.0065,zFront*.90],[W+.004,hf+.0065,zFront*.90],.0025,.0023,6,C(BARK[3]),C(BARK[4]),{jitter:.18})
 for(let k=0;k<5;k++){
  const x=-W*.92+k*W*.46
  const yb=hb+.0105, yf=roofY(x,zFront*.9)-.0032
  b.rod([x*.9,yb,zBack*.88],[x,yf,zFront*.9],.0023,.0018,5,C(BARK[(k+seed)%6]),C(BARK[(k+1)%6]),{jitter:.16})
 }
 // 背墙：苇草/兽皮挡风
 const bw=W*.86, zWall=zBack*.85, bwTop=hb*.82
 if(kind==='thatch'){
  b.doubleGrid(6,3,(u,v)=>[-bw+2*bw*u,.001+v*bwTop,zWall+.0016*sin(u*11+seed)*(v*.6+.4)],
   (u,v)=>{const i=floor(u*5.999);return strawCol(i,floor(v*2.999),seed+5,.72+.12*v)},Z,.48)
  for(const x of [-W*.68,-W*.23,W*.23,W*.68])
   b.rod([x,-.002,zWall+.003],[x,bwTop+.004,zWall+.003],.0015,.0012,5,C(BARK[4]),C(woodMid),{jitter:.15})
  for(const y of [bwTop*.34,bwTop*.7])
   b.rod([-bw,y,zWall+.0036],[bw,y,zWall+.0036],.0009,.0009,4,C(rope),C(sinew),{jitter:.1})
 }else{
  for(const side of [-1,1]){
   const x0=side<0?-bw:.002, x1=side<0?-.002:bw
   b.doubleGrid(4,3,(u,v)=>[x0+(x1-x0)*u,.001+v*bwTop,zWall+.002+.0018*sin(u*PI)*(.5+.5*sin(v*PI))],
    (u,v)=>hideCol(floor(u*3.99)+side*2,floor(v*2.99),seed+2,.8+.15*v),Z,.5)
  }
  b.rod([0,.002,zWall+.004],[0,bwTop,zWall+.004],.00085,.00085,4,C(woodDark),C(rope),{})
  for(const x of [-bw*.96,bw*.96])b.rod([x,.002,zWall+.003],[x,bwTop+.002,zWall+.001],.0008,.0008,4,C(sinew),C(rope),{})
 }
 // 棚内兽皮铺盖与卷起的毛皮
 b.rock(0,.0012,zBack*.5,W*.48,.0014,L*.15,C(HIDE[(seed+2)%HIDE.length],.8),{sides:8,phase:.4})
 b.rod([-W*.26,.0034,zBack*.62],[W*.26,.0034,zBack*.58],.0031,.0030,6,C(HIDE[(seed+1)%HIDE.length],.9),C(HIDE[(seed+3)%HIDE.length],.82),{jitter:.16})
 b.rock(W*.28,.0025,zBack*.55,.008,.0035,.005,C(HIDE[(seed+4)%HIDE.length],.82),{sides:6})
 // 屋顶底面
 b.grid(8,4,(u,v)=>{const x=-Rx+2*Rx*u,z=zStart+(zEnd-zStart)*v;return [x,roofY(x,z)-.003,z]},
  (u,v)=>C('#382c20',.78+.16*h2(floor(u*7.99),floor(v*3.99))),mul(Y,-1))
 // 屋顶覆盖
 if(kind==='thatch'){
  const bands=4, step=depth/bands, yoff0=.0026
  for(let kb=0;kb<bands;kb++){
   const za=zStart+kb*step, zb=zStart+(kb+1)*step+.0048*L
   const yoff=yoff0+kb*.0016
   b.grid(10,1,(u,v)=>{
    const x=-Rx+2*Rx*u, z=za+(zb-za)*v
    return [x,roofY(x,z)+yoff+.0011*sin((u*11+kb*2.7)*PI)*sin(v*PI),z]
   },(u,v)=>{
    const i=floor(u*9.999), j=floor(v*1.999)
    return strawCol(i,kb+j,seed+9,.84+.16*v)
   },Y)
   // 垂草边缘
   const tufts=13
   for(let i=0;i<tufts;i++){
    const x0=-Rx+2*Rx*(i/tufts), x1=-Rx+2*Rx*((i+.62)/tufts), xm=(x0+x1)*.5
    const y0=roofY(x0,zb)+yoff, y1=roofY(x1,zb)+yoff
    const len=(kb===bands-1?.006:.0036)*(.72+.7*h2(i*19+kb*7+seed,3))
    const tip=[xm+(h2(i,seed+kb)-.5)*.0028, min(y0,y1)-len, zb+(kb===bands-1?.0034:.0017)+.0018*h2(i+3,kb+seed)]
    const col0=strawCol(i,kb,seed+11,.8), col1=strawCol(i+1,kb,seed+11,.92), col2=strawCol(i,kb+2,seed+11,.74)
    b.tri([x0,y0,zb],[x1,y1,zb],tip,col0,col1,col2,[0,.55,.45])
   }
  }
  // 草顶捆绳：三纵两横，带绳结
  for(const fx of [-.48,0,.48]){
   const x=fx*Rx
   for(let k=0;k<4;k++){
    const za=zStart+depth*k/4, zb=zStart+depth*(k+1)/4
    b.rod([x,roofY(x,za)+.0094,za],[x,roofY(x,zb)+.0094,zb],.00095,.00095,4,C('#5c4931'),C('#73603f'),{capA:false,capB:false})
   }
   for(const fz of [.3,.7]){
    const z=zStart+depth*fz
    b.rock(x,roofY(x,z)+.0102,z,.0019,.0013,.0018,C(rope),{sides:5})
   }
  }
  for(const fz of [.34,.7]){
   const z=zStart+depth*fz
   for(let k=0;k<4;k++){
    const xa=-Rx+2*Rx*k/4, xb=-Rx+2*Rx*(k+1)/4
    b.rod([xa,roofY(xa,z)+.0098,z],[xb,roofY(xb,z)+.0098,z],.00095,.00095,4,C(rope),C(sinew),{capA:false,capB:false})
   }
  }
  // 前檐厚草边
  for(let i=0;i<8;i++){
   const x0=-Rx+2*Rx*i/8, x1=-Rx+2*Rx*(i+1)/8
   const yt0=roofY(x0,zEnd)+.0088,yt1=roofY(x1,zEnd)+.0088, yb0=roofY(x0,zEnd)-.003, yb1=roofY(x1,zEnd)-.003
   b.quad([x0,yt0,zEnd],[x1,yt1,zEnd],[x1,yb1,zEnd+.0008],[x0,yb0,zEnd+.0008],
    strawCol(i,0,seed+14,.86),strawCol(i+1,0,seed+14,.9),C('#5a4930'),C('#5a4930'),Z)
  }
  for(const sx of [-1,1])for(let k=0;k<4;k++){
   const za=zStart+depth*k/4,zb=zStart+depth*(k+1)/4,x=sx*Rx
   b.quad([x,roofY(x,za)+.0082,za],[x,roofY(x,zb)+.0082,zb],[x,roofY(x,zb)-.003,zb],[x,roofY(x,za)-.003,za],
    strawCol(k,1,seed+15,.8),strawCol(k+1,1,seed+15,.84),C('#4b3c29'),C('#4b3c29'),[sx,0,0])
  }
 }else{
  // 鞣革覆盖：左右两片缝合
  for(const side of [-1,1]){
   const x0=side<0?-Rx:.003, x1=side<0?-.003:Rx
   const fn=(u,v)=>{
    const x=x0+(x1-x0)*u, z=zStart+.004+(depth-.007)*v+.0012*sin(u*13+side*2+seed)
    return [x,roofY(x,z)+.0036+.0021*sin(PI*u)*sin(PI*v)+.0007*sin(u*17+v*9+side*3+seed),z]
   }
   b.doubleGrid(5,4,fn,(u,v)=>{
    const i=floor(u*4.999),j=floor(v*3.999)
    return hideCol(i+side*4,j,seed+17,.8+.22*h2(i*3+seed,j*5+side))
   },Y,.52)
  }
  // 中缝绳索与交叉缝线
  const zA=zStart+.004,zB=zEnd-.003
  for(let k=0;k<5;k++){
   const za=zA+(zB-zA)*k/5,zb=zA+(zB-zA)*(k+1)/5
   b.rod([0,roofY(0,za)+.0055,za],[0,roofY(0,zb)+.0055,zb],.00085,.00085,4,C('#3a2a1f'),C('#4c392a'),{capA:false,capB:false})
  }
  for(let k=0;k<6;k++){
   const z=zA+(zB-zA)*(k+.5)/6, dir=k%2?1:-1, xa=-.0034*dir, xb=.0034*dir
   b.rod([xa,roofY(xa,z-.002)+.0058,z-.002],[xb,roofY(xb,z+.002)+.0058,z+.002],.00055,.00055,3,C(sinew),C(sinew),{})
  }
  // 两块补丁
  const patchAt=(xf,zf,pw,pd,hex)=>{
   const P=(u,v)=>{const x=xf+pw*u,z=zf+pd*v;return [x,roofY(x,z)+.0072+.0008*(1-u*u)*(1-v*v),z]}
   b.quad(P(-1,-1),P(1,-1),P(1,1),P(-1,1),C(hex,.94),C(hex,1.04),C(hex,1.0),C(hex,.9),Y)
   const E=[[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]
   for(const [u0,v0,u1,v1] of E){
    const a=P(u0,v0),c=P(u1,v1)
    b.rod([a[0],a[1]+.0005,a[2]],[c[0],c[1]+.0005,c[2]],.00032,.00032,3,C(sinew),C(sinew),{capA:false,capB:false})
   }
  }
  patchAt(-Rx*.46,zStart+depth*.42,Rx*.22,depth*.13,HIDE[(seed+2)%HIDE.length])
  patchAt(Rx*.42,zStart+depth*.66,Rx*.14,depth*.1,HIDE[(seed+4)%HIDE.length])
  // 前檐垂皮
  for(let i=0;i<11;i++){
   const x0=-Rx+2*Rx*(i/11),x1=-Rx+2*Rx*((i+.68)/11),xm=(x0+x1)*.5
   const y0=roofY(x0,zB)+.0035,y1=roofY(x1,zB)+.0035
   const len=.0028+.0042*h2(i*13+seed,9)
   const tip=[xm+(h2(i+5,seed)-.5)*.002,y1-len,zB+.003+.002*h2(i,seed+2)]
   const col=hideCol(i,i%3,seed+20,.78)
   b.triDouble([x0,y0,zB],[x1,y1,zB],tip,col,hideCol(i+1,i%3,seed+20,.8),shade(col,.74),Z)
  }
  // 四角系绳
  for(const sx of [-1,1]){
   b.rod([sx*(Rx-.004),roofY(sx*(Rx-.004),zB)+.0036,zB-.003],[sx*W*.78,hf+.006,zFront*.86],.0009,.0009,4,C(sinew),C(rope),{})
  }
  // 屋顶皮边厚度：前沿
  for(let i=0;i<8;i++){
   const x0=-Rx+2*Rx*i/8,x1=-Rx+2*Rx*(i+1)/8
   const yt0=roofY(x0,zEnd)+.0036,yt1=roofY(x1,zEnd)+.0036,yb0=roofY(x0,zEnd)-.0028,yb1=roofY(x1,zEnd)-.0028
   b.quad([x0,yt0,zEnd],[x1,yt1,zEnd],[x1,yb1,zEnd],[x0,yb0,zEnd],C(hideHexOf(seed),.74),C(hideHexOf(seed+1),.74),C('#3e2d22'),C('#3e2d22'),Z)
  }
  for(const sx of [-1,1])for(let k=0;k<4;k++){
   const za=zStart+depth*k/4,zb=zStart+depth*(k+1)/4,x=sx*Rx
   b.quad([x,roofY(x,za)+.0034,za],[x,roofY(x,zb)+.0034,zb],[x,roofY(x,zb)-.0028,zb],[x,roofY(x,za)-.0028,za],
    C(hideHexOf(seed+2),.76),C(hideHexOf(seed+2),.76),C('#3e2d22'),C('#3e2d22'),[sx,0,0])
  }
 }
}
function hideHexOf(seed){return HIDE[(Math.abs(seed)|0)%HIDE.length]}

// ---------------------------------------------------------------------------
// 定居氏族：半地穴圆形茅屋
// ---------------------------------------------------------------------------
function roundHut(b,L,ox,oz,Rh,seed,rich){
 b.r=rng(seed)
 const Rbody=Rh*.76
 const yEave=.025+Rh*.14
 const H=yEave+Rh*1.10
 const hTot=H-yEave
 // 半地穴土石护坡与墙基
 b.frustum(-.006,.0065,Rbody*1.26,Rbody*1.10,14,.18,C('#463d2f'),C('#5c5340'),{cx:ox,cz:oz,jitter:.07,capTop:true,topColor:C(earth)})
 b.frustum(.0065,.008,Rbody*.96,Rbody*.94,14,.18,C('#4a3e30'),C('#544636'),{cx:ox,cz:oz,capTop:true,topColor:C('#4a3e30')})
 // 半埋墙基石
 for(let i=0;i<8;i++){
  const a=TAU*i/8+.35,rr=Rbody*1.1
  b.rock(ox+sin(a)*rr,.0018,oz+cos(a)*rr,Rh*.16,Rh*.10,Rh*.14,C(STONE[(i+seed)%STONE.length]),{sides:5})
 }
 // 编木泥墙
 const yWall=.006,yWallTop=yEave-.002
 b.frustum(yWall,yWallTop,Rbody,Rbody*.965,16,.15,C('#72654f'),C('#86775c'),{cx:ox,cz:oz,weave:true,jitter:.025})
 for(let i=0;i<12;i++){
  const a=TAU*i/12+.1,rr=Rbody*.992
  b.rod([ox+sin(a)*rr,yWall-.001,oz+cos(a)*rr],[ox+sin(a)*rr*.97,yWallTop,oz+cos(a)*rr*.97],.00115,.00095,4,C(BARK[(i+seed)%6]),C(woodMid),{capA:false,capB:false,jitter:.12})
 }
 b.ringRod(ox,yWall+.0045,oz,Rbody*1.004,Rbody*1.004,14,.00105,C(rope),{seg:3,wave:.0003,waveN:5})
 b.ringRod(ox,yWallTop-.0045,oz,Rbody*.985,Rbody*.985,14,.00105,C('#6a583d'),{seg:3,wave:.0003,waveN:4})
 // 门洞（朝 +Z）
 const dw=Rh*.54, dh=min(.020,yEave-.006)
 const zDoor=oz+Rbody*1.006
 b.quad([ox-dw*.5,.0015,zDoor],[ox+dw*.5,.0015,zDoor],[ox+dw*.5,dh,zDoor],[ox-dw*.5,dh,zDoor],C('#1c1512'),C('#1c1512'),C('#221915'),C('#221915'),Z)
 b.tri([ox-dw*.5,dh,zDoor],[ox+dw*.5,dh,zDoor],[ox,dh+dw*.34,zDoor],C('#1f1714'),C('#1f1714'),C('#19120f'),Z)
 for(const sx of [-1,1]){
  const x=ox+sx*(dw*.5+.0022)
  b.rod([x,-.002,zDoor+.0015],[x,dh+.0045,zDoor+.0015],.0024,.0020,6,C(BARK[(seed+2)%6]),C(woodMid),{jitter:.2,capA:false})
 }
 b.rod([ox-dw*.5-.0045,dh+.0048,zDoor+.0018],[ox+dw*.5+.0045,dh+.0048,zDoor+.0018],.0029,.0027,6,C(BARK[1]),C(BARK[3]),{jitter:.2})
 // 门楣两端刻痕
 for(const sx of [-1,1])b.rod([ox+sx*(dw*.5+.001),dh+.0048,zDoor+.003],[ox+sx*(dw*.5+.004),dh+.008,zDoor+.003],.0011,.0008,4,C(woodMid),C(woodLit),{})
 // 掀开的兽皮门帘
 const fx=ox+dw*.42, fyTop=dh+.0035, fyBot=.0028, fw=dw*.5
 const flapFn=(u,v)=>{
  const x=fx+fw*u+.0022*sin(v*PI)*u
  const y=fyTop-(fyTop-fyBot)*v
  const z=zDoor+.0025+.0042*Math.sin(u*PI*.8+.25)*Math.sin(v*PI*.72)+.0012*sin(u*3+v*5+seed)
  return [x,y,z]
 }
 b.doubleGrid(3,4,flapFn,(u,v)=>hideCol(floor(u*2.99),floor(v*3.99),seed+3,.84+.16*v),Z,.52)
 b.rod([fx+.001,fyTop,zDoor+.004],[fx+fw*.5,fyTop-.002,zDoor+.006],.0008,.0008,4,C(sinew),C(rope),{})
 if(rich){
  // 门帘上的赭红太阳纹
  b.rock(fx+fw*.48,fyTop-(fyTop-fyBot)*.42,zDoor+.0075,.0024,.0024,.0006,C(hideAccent),{sides:6,phase:.4})
 }
 // 门槛石
 b.rock(ox,.0022,oz+Rbody*1.055,dw*.55,.0032,Rh*.12,C(STONE[(seed+3)%STONE.length]),{sides:6})
 // 屋檐底面（遮住墙顶与茅草之间的缝）
 b.annulus(ox,oz,Rbody*.9,ReaveOf(Rh),yEave+.011,yEave-.0015,14,C('#352a1f',.84),mul(Y,-1))
 // 分层茅草锥顶
 const bands=[[0,.48,1,.66],[.30,.74,.80,.42],[.58,1,.59,.045]]
 for(let bi=0;bi<bands.length;bi++){
  const [fa,fb,r0f,r1f]=bands[bi]
  const y0=yEave+fa*hTot,y1=yEave+fb*hTot,r0=Rh*r0f,r1=Rh*r1f
  const sides=16
  b.grid(sides,2,(u,v)=>{
   const a=TAU*u, f=1+.035*sin(a*3+bi*1.7)+.022*sin(a*5+bi*2.1)
   const rr=(r0+(r1-r0)*v)*f
   return [ox+sin(a)*rr,y0+(y1-y0)*v+.0012*sin(a*7+bi+v*4),oz+cos(a)*rr]
  },(u,v)=>{
   const i=floor(u*sides+1e-5)%sides,j=floor(v*1.999)
   return strawCol(i+bi*3,j+bi,seed+30,.82+.22*v+.05*bi)
  },(u,v)=>{const a=TAU*u;return [sin(a),.65,cos(a)]})
  // 每层垂草边
  const tufts=18
  for(let i=0;i<tufts;i++){
   const a0=TAU*i/tufts,a1=TAU*(i+.62)/tufts,am=(a0+a1)*.5
   const f0=1+.035*sin(a0*3+bi*1.7)+.022*sin(a0*5+bi*2.1)
   const f1=1+.035*sin(a1*3+bi*1.7)+.022*sin(a1*5+bi*2.1)
   const p0=[ox+sin(a0)*r0*f0,y0+.0008,oz+cos(a0)*r0*f0]
   const p1=[ox+sin(a1)*r0*f1,y0+.0008,oz+cos(a1)*r0*f1]
   const len=Rh*(.09+.13*h2(i*17+bi*5,seed+3))
   const rr=r0*(1.025+.02*h2(i,seed+bi))
   const tip=[ox+sin(am)*rr,y0-len,oz+cos(am)*rr]
   const col=strawCol(i,bi+2,seed+31,.76)
   b.tri(p0,p1,tip,col,strawCol(i+1,bi+2,seed+31,.88),shade(col,.72),[sin(am),.25,cos(am)])
  }
 }
 // 顶孔暗面与交叉压杆、中心柱
 b.frustum(H-.003,H-.001,0.0001,Rh*.06,10,0,C('#1d1612'),C('#2a2019'),{cx:ox,cz:oz,capTop:true,topColor:C('#1d1612')})
 b.rod([ox-Rh*.16,H+.0035,oz-.004],[ox+Rh*.16,H+.0045,oz+.004],.00155,.00135,5,C(BARK[2]),C(woodMid),{jitter:.18})
 b.rod([ox-.004,H+.004,oz-Rh*.16],[ox+.004,H+.0045,oz+Rh*.16],.00155,.00135,5,C(BARK[3]),C(woodMid),{jitter:.18})
 b.rod([ox,H-.01,oz],[ox+.001,H+.018,oz+.001],.0025,.0017,6,C(BARK[2]),C(woodLit),{jitter:.2,capA:false})
 b.ringRod(ox,H+.001,oz,Rh*.09,Rh*.09,6,.0013,C(rope),{seg:3})
 // 草顶捆绳：两圈 + 四条垂脊绳
 for(const t of [.4,.72]){
  const y=yEave+t*hTot, rr=Rh*(1-.955*t)+.0016
  b.ringRod(ox,y,oz,rr,rr,14,.00105,C(rope),{seg:4,wave:.0005,waveN:5,jitter:.06})
 }
 for(const k of [0,1,2,3]){
  const a=TAU*k/4+.55
  for(let s=0;s<4;s++){
   const t0=s/4,t1=(s+1)/4
   const p0=[ox+sin(a)*Rh*(1-.955*t0),yEave+t0*hTot+.0017,oz+cos(a)*Rh*(1-.955*t0)]
   const p1=[ox+sin(a)*Rh*(1-.955*t1),yEave+t1*hTot+.0017,oz+cos(a)*Rh*(1-.955*t1)]
   b.rod(p0,p1,.00095,.00095,3,C('#5f4d34'),C(rope),{capA:false,capB:false})
  }
 }
 if(rich){
  // 屋檐下挂的骨饰/羽饰与侧墙靛赭彩绘
  const ax=ox+Rh*.45,az=oz+Rbody*.86
  b.rod([ax,dh+.003,az],[ax,.003,az],.00075,.00075,3,C(sinew),C(rope),{})
  for(let k=0;k<3;k++){
   const yy=dh*.72-k*.006
   b.rock(ax,yy,az+.0008,.0017,.0034,.0007,C(k===1?hideAccent:bone),{sides:4,phase:k})
  }
  // 侧墙一块晒干草药/小兽皮
  const a=1.72, rr=Rbody*1.03, px=ox+sin(a)*rr, pz=oz+cos(a)*rr
  b.doubleGrid(3,3,(u,v)=>[px+(u-.5)*Rh*.34, .006+v*Rh*.34, pz+.0018*sin(PI*u)*sin(PI*v)],(u,v)=>hideCol(floor(u*2.99),floor(v*2.99),seed+41,.78), [sin(a),0,cos(a)],.5)
 }
}
function ReaveOf(Rh){return Rh}

// ---------------------------------------------------------------------------
// 定居长屋：西北欧新石器风格半地穴茅草/草皮长屋
// 低矮土石护坡 + 编木泥墙 + 人字粗木构 + 交叉椽木 + 脊上烟孔与守石
// ---------------------------------------------------------------------------
function longhouse(b,L,ox,oz,Rh,seed,rich){
 b.r=rng(seed)
 const hl=min(L*.68,.040), hw=Rh*.60
 const yBase=.004
 const yEave=.017+hw*.14
 const yRidge=yEave+hw*.92
 const hrx=hw*1.16
 const z0=oz-hl-.007, z1=oz+hl+.007
 const P=(x,y,z)=>[ox+x,y,oz+z]
 const pexp=.56
 const se=(v,p)=>v<0?-Math.pow(-v,p):Math.pow(v,p)
 // 半地穴草皮/土石护坡
 const seg=24
 b.grid(seg,2,(u,v)=>{
  const a=TAU*u, c=cos(a), s=sin(a)
  const rx=hw*(1.34-.28*v), rz=hl*(1.16-.13*v)
  return [ox+se(c,pexp)*rx,.0006+(yBase+.0022)*v+.0005*sin(a*5+seed),oz+se(s,pexp)*rz]
 },(u,v)=>{
  const i=floor(u*seg+1e-5)%seg
  return C(v>.55?((i+seed)%3?'#54523a':'#60573f'):((i+seed)%2?'#4c3d2f':'#584633'),.86+.18*h2(i*3+seed,floor(v*3)))
 },(u)=>[sin(TAU*u),.7,cos(TAU*u)])
 // 护坡压脚石
 for(let i=0;i<10;i++){
  const a=TAU*i/10+.3+seed*.13, c=cos(a), s=sin(a)
  const rx=hw*1.17, rz=hl*1.06
  b.rock(ox+se(c,pexp)*rx,.0035,oz+se(s,pexp)*rz,hw*.15,hw*.10,hw*.13,C(STONE[(i+seed)%STONE.length]),{sides:5})
 }
 // 编木泥墙：两侧长墙
 const wallCol=(u,v)=>C(v>.82?'#5d4c38':(h2(floor(u*6+seed),floor(v*2+seed))>.5?'#6d5c46':'#7b6850'),.84+.18*v)
 for(const sx of [-1,1]){
  b.grid(5,2,(u,v)=>{
   const z=-hl+2*hl*u, bulge=1+.035*sin(PI*u)
   return P(sx*hw*bulge,yBase+(yEave-yBase)*v,z)
  },wallCol,[sx,.12,0])
  // 墙脚木、檐下压木与编条
  b.rod(P(sx*hw*.98,yBase-.0005,-hl),P(sx*hw*.98,yBase-.0005,hl),.0018,.0018,5,C(BARK[(seed+1)%6]),C(BARK[(seed+3)%6]),{jitter:.14})
  b.rod(P(sx*hw*.98,yEave+.0005,-hl-.003),P(sx*hw*.98,yEave+.0005,hl+.003),.0022,.0020,5,C(BARK[(seed+2)%6]),C(woodMid),{jitter:.16})
  for(const fy of [.42,.76]){
   const yy=yBase+(yEave-yBase)*fy
   b.rod(P(sx*hw*1.005,yy,-hl),P(sx*hw*1.005,yy,hl),.0009,.0009,4,C('#6b5a40'),C(rope),{capA:false,capB:false})
  }
  // 粗木墙柱
  for(let k=0;k<4;k++){
   const z=-hl*.86+k*(hl*1.72/3)
   const bulge=1+.035*sin(PI*((z+hl)/(2*hl)))
   b.rod(P(sx*hw*bulge*1.01,yBase-.001,z),P(sx*hw*bulge*.99,yEave+.002,z),.0019,.0015,5,C(BARK[(k+seed+sx+6)%6]),C(woodMid),{capA:false,jitter:.16})
  }
 }
 // 山墙
 for(const sz of [-1,1]){
  b.grid(4,2,(u,v)=>{
   const x=-hw+2*hw*u
   const top=yEave+(yRidge-yEave)*(1-abs(x)/hw)*.96
   return P(x,yBase+max(.001,top-yBase)*v,sz*hl)
  },wallCol,[0,.1,sz])
  b.rod(P(-hw*.99,yBase-.0005,sz*hl),P(hw*.99,yBase-.0005,sz*hl),.0018,.0018,5,C(BARK[(seed+4)%6]),C(BARK[(seed+2)%6]),{jitter:.12})
 }
 // 低矮门洞与粗木门框（朝 +Z）
 const dw=hw*.58, dh=min(yEave-yBase-.0025,hw*.72), zd=hl+.0012
 b.quad(P(-dw*.5,yBase,zd),P(dw*.5,yBase,zd),P(dw*.5,yBase+dh,zd),P(-dw*.5,yBase+dh,zd),C('#1b1411'),C('#1b1411'),C('#221813'),C('#221813'),Z)
 for(const sx of [-1,1]){
  const x=sx*(dw*.5+.0016)
  b.rod(P(x,yBase-.002,zd+.001),P(x,yBase+dh+.003,zd+.001),.0026,.0022,6,C(BARK[(seed+2)%6]),C(woodMid),{capA:false,jitter:.18})
 }
 b.rod(P(-dw*.5-.004,yBase+dh+.003,zd+.0015),P(dw*.5+.004,yBase+dh+.003,zd+.0015),.0029,.0027,6,C(BARK[1]),C(BARK[3]),{jitter:.18})
 // 掀开的兽皮门帘
 const fx=ox+dw*.35, fTop=yBase+dh-.002, fBot=yBase+.001, fw=dw*.46
 const flap=(u,v)=>{
  const x=fx+fw*u+.0018*sin(v*PI)*u
  const y=fTop-(fTop-fBot)*v
  const z=zd+.0022+.0038*sin(PI*u*.85+.2)*sin(v*PI*.7)+.0008*sin(u*4+v*5+seed)
  return [x,y,z]
 }
 b.doubleGrid(3,4,flap,(u,v)=>hideCol(floor(u*2.99),floor(v*3.99),seed+7,.84+.16*v),Z,.52)
 b.rod([fx,fTop,zd+.0035],[fx+fw*.55,fTop-.001,zd+.005],.0008,.0008,4,C(sinew),C(rope),{})
 if(rich)b.rock(fx+fw*.55,fTop-(fTop-fBot)*.42,zd+.0065,.0022,.0022,.0006,C(hideAccent),{sides:6,phase:.4})
 b.rock(ox,yBase-.0005,oz+hl+.006,dw*.55,.0028,hl*.16,C(STONE[(seed+3)%STONE.length]),{sides:6})
 // 屋面基准：低伏微垂的人字坡
 const roofY=(x,z)=>{
  const ax=min(1.08,abs(x)/hrx), e=min(1,ax)
  let y=yRidge-(yRidge-yEave)*e
  y-=.0023*sin(PI*e)*(.68+.32*cos((z-oz)/max(hl,.001)*PI*.5))
  if(ax>1)y-=(ax-1)*hrx*.40
  y+=.00075*sin(z*210+ax*5+seed)*sin(PI*e)
  return y
 }
 // 屋面底面
 for(const sx of [-1,1]){
  b.grid(5,4,(u,v)=>{
   const z=z0+(z1-z0)*u, x=sx*hrx*v
   return P(x,roofY(x,z)-.0036,z)
  },(u,v)=>C('#342a20',.78+.16*h2(floor(u*4.99),floor(v*3.99)+seed)),mul(Y,-1))
 }
 // 分层茅草屋面与垂草边
 const bands=[[0,.46],[.30,.76],[.60,1.02]]
 for(const sx of [-1,1])for(let bi=0;bi<bands.length;bi++){
  const [ta,tb]=bands[bi], yoff=.0028+bi*.0015
  b.grid(6,2,(u,v)=>{
   const z=z0+(z1-z0)*u, t=ta+(tb-ta)*v, x=sx*hrx*t
   const lift=bi*0.0004+.0010*sin((u*9+bi*2.3+seed)*PI)*sin(v*PI)
   return P(x,roofY(x,z)+yoff+lift,z)
  },(u,v)=>{
   const t=ta+(tb-ta)*v, i=floor(u*5.999), j=floor(v*1.999)
   return strawCol(i+bi*3+sx*2,j+bi,seed+31,.78+.24*t+.05*bi)
  },(u,v)=>{const t=ta+(tb-ta)*v;return [sx*(.55+t*.25),1,0]})
  const tufts=bi===2?14:11
  for(let i=0;i<tufts;i++){
   const u0=i/tufts, u1=(i+.62)/tufts, um=(u0+u1)*.5
   const zA=z0+(z1-z0)*u0, zB=z0+(z1-z0)*u1, zM=z0+(z1-z0)*um
   const xA=sx*hrx*tb, yA=roofY(xA,zA)+yoff, yB=roofY(xA,zB)+yoff
   const len=hw*(.16+.15*h2(i*13+bi*7,seed+3))*(bi===2?1.15:1)
   const tip=P(xA+sx*len*.30,min(yA,yB)-len,zM+(h2(i+4,seed+bi)-.5)*.003)
   const c0=strawCol(i+bi*2,bi+1,seed+37,.78)
   b.tri(P(xA,yA,zA),P(xA,yB,zB),tip,c0,strawCol(i+1+bi*2,bi+1,seed+37,.9),shade(c0,.72),[sx*.4,.35,0])
  }
 }
 // 山墙檐口厚度
 for(const sz of [-1,1])for(const sx of [-1,1]){
  for(let k=0;k<3;k++){
   const t0=k/3, t1=(k+1)/3, z=sz>0?z1:z0
   const xa=sx*hrx*t0, xb=sx*hrx*t1
   const ya=roofY(xa,z)+.0022, yb=roofY(xb,z)+.0022
   b.quad(P(xa,ya,z),P(xb,yb,z),P(xb,yb-.0038,z),P(xa,ya-.0038,z),
    strawCol(k,sx+2,seed+40,.78),strawCol(k+1,sx+2,seed+40,.84),C('#493a28'),C('#493a28'),[0,0,sz])
  }
 }
 // 两侧檐口厚度
 for(const sx of [-1,1])for(let k=0;k<4;k++){
  const za=z0+(z1-z0)*k/4, zb=z0+(z1-z0)*(k+1)/4, x=sx*hrx
  const ya=roofY(x,za)+.0018, yb=roofY(x,zb)+.0018
  b.quad(P(x,ya,za),P(x,yb,zb),P(x,yb-.0040,zb),P(x,ya-.0040,za),
   strawCol(k*2,sx+1,seed+42,.76),strawCol(k*2+1,sx+1,seed+42,.82),C('#473828'),C('#473828'),[sx,.15,0])
 }
 // 草皮屋脊与烟孔（中间留口）
 const smokeZ=oz+hl*.14, smokeHalf=hw*.30
 const capCols=[C('#5d5d3c'),C('#6a6042'),C('#55513a')]
 for(const [za,zb] of [[z0,smokeZ-smokeHalf],[smokeZ+smokeHalf,z1]]){
  for(let k=0;k<3;k++){
   const a=za+(zb-za)*k/3, c=za+(zb-za)*(k+1)/3
   b.rod(P(0,roofY(0,a)+.0042,a),P(0,roofY(0,c)+.0042,c),hw*.13,hw*.12,5,capCols[k%3],capCols[(k+1)%3],{jitter:.14,capA:false,capB:false})
  }
 }
 const sy=roofY(0,smokeZ)+.0012
 b.rock(ox,sy,smokeZ,smokeHalf*.90,.0010,smokeHalf*1.15,C('#1e1713'),{sides:9,phase:.2})
 for(let i=0;i<8;i++){
  const a=i*TAU/8+.2
  b.rock(ox+sin(a)*smokeHalf*1.02,sy+.0012,smokeZ+cos(a)*smokeHalf*1.15,hw*.11,hw*.075,hw*.10,C(i%2?STONE[(i+seed)%STONE.length]:'#585840'),{sides:5})
 }
 // 人字形粗木构：脊杆、山墙交叉椽木、檐下椽尾
 b.rod(P(0,yRidge+.0012,z0-.003),P(0,yRidge+.0012,z1+.003),.0027,.0024,6,C(BARK[2]),C(BARK[4]),{jitter:.14,capA:C(cutWood),capB:C(cutWood)})
 for(const sz of [-1,1]){
  const z=sz*(hl+.0025)
  for(const sx of [-1,1]){
   const a=P(sx*hrx*1.02,yEave+.001,z), c=P(-sx*hw*.30,yRidge+.012,z)
   b.rod(a,c,.0027,.0018,6,C(BARK[(seed+sx+2)%6]),C(BARK[(seed+sx+4)%6]),{jitter:.16})
  }
  const t=hrx/(hrx+hw*.30), cy=yEave+.001+(yRidge+.012-yEave-.001)*t
  b.rod(P(-hw*.18,cy,z),P(hw*.18,cy,z),.0020,.0020,4,C(rope),C(sinew),{jitter:.08})
  b.rock(ox,cy,z,.0020,.0015,.0018,C(rope),{sides:5})
 }
 for(const sx of [-1,1])for(let k=0;k<5;k++){
  const z=-hl*.82+k*(hl*1.64/4)
  const a=P(sx*hw*.99,yEave-.0005,z), c=P(sx*hrx*.98,roofY(sx*hrx*.98,z)-.0022,z)
  b.rod(a,c,.0015,.0012,5,C(BARK[(k+seed)%6]),C(woodMid),{jitter:.12})
 }
 // 屋面草皮补块
 const sodPatch=(t0,t1,zf0,zf1,sx)=>{
  b.grid(2,2,(u,v)=>{
   const t=t0+(t1-t0)*v, z=zf0+(zf1-zf0)*u, x=sx*hrx*t
   return P(x,roofY(x,z)+.0018+.0006*sin(u*PI)*sin(v*PI),z)
  },(u,v)=>C('#5a5a3b',.84+.16*h2(floor(u*2)+seed,floor(v*2)+sx)),[sx*.55,1,0])
 }
 sodPatch(.16,.34,oz-hl*.68,oz-hl*.30,-1)
 sodPatch(.74,.93,oz+hl*.10,oz+hl*.52,1)
 sodPatch(.12,.28,oz+hl*.24,oz+hl*.62,-1)
 // 屋脊捆绳
 for(const z of [-hl*.62,hl*.58]){
  b.rock(ox,roofY(0,z)+.0060,z,hw*.15,hw*.085,hw*.11,C(rope),{sides:5})
 }
 // 长屋侧后守石
 if(rich){
  const side=seed%2?-1:1
  const sx0=ox+side*hw*1.46, sz0=oz-hl*.18
  b.rock(sx0,hw*.34,sz0,hw*.22,hw*.62,hw*.20,C(STONE[(seed+5)%STONE.length],.94),{sides:6,phase:.3+seed})
  b.rock(sx0-side*hw*.12,hw*.06,sz0+hw*.08,hw*.16,hw*.10,hw*.14,C(STONE[(seed+1)%STONE.length]),{sides:5})
 }
}

// ---------------------------------------------------------------------------
// 祭石堆与木图腾（sites[3]）
// ---------------------------------------------------------------------------
function carveFace(b,x,y,z,w,h,seed,style=0){
 // 浮雕脸谱：眉、眼窝、鼻、口、牙、赭绘
 const zf=z+.0006
 const brow=C(BARK[(seed+1)%6],.72), socket=C('#181210'), iris=C(bone,.95), accent=C(style%2?hideAccent:ochre)
 // 眉脊
 b.block(x,y+h*.26,zf+.0009,w*.9,h*.16,.0018,brow)
 // 眼窝与骨白/赭色瞳孔
 for(const sx of [-1,1]){
  const ex=x+sx*w*.24,ey=y+h*.05
  b.block(ex,ey,zf+.0012,w*.26,h*.22,.0016,socket)
  b.block(ex+sx*w*.02,ey,zf+.0021,w*.11,h*.11,.0012,style===2?accent:iris)
 }
 // 鼻梁与鼻翼
 b.block(x,y-h*.08,zf+.0021,w*.15,h*.4,.0032,accent)
 b.block(x,y-h*.26,zf+.0026,w*.34,h*.13,.0024,shade(accent,.82))
 // 嘴与牙
 b.block(x,y-h*.6,zf+.0015,w*.62,h*.2,.0018,socket)
 b.block(x,y-h*.64,zf+.0023,w*.5,h*.1,.0014,shade(accent,.68))
 for(const sx of [-1,1]){
  b.block(x+sx*w*.15,y-h*.55,zf+.0026,w*.065,h*.15,.0012,C(bone,.88))
 }
 // 面颊斜纹
 for(const sx of [-1,1]){
  b.rod([x+sx*w*.34,y+h*.02,zf+.0014],[x+sx*w*.43,y-h*.4,zf+.0014],h*.038,h*.038,4,C(ochreDark,1.1),C(hideAccent),{capA:false,capB:false})
 }
}
function totem(b,z,topH,rTop,seed,tier){
 const rb=Math.max(rTop*1.35,.0056)
 const y0=-.002
 if(tier===0){
  // 原始独木图腾
  b.rod([0,y0,z],[.0005,topH,z],rb,rTop,7,C(BARK[(seed+1)%6]),C(BARK[(seed+3)%6]),{jitter:.22,capA:false,capB:C(woodLit)})
  // 刻痕带
  b.frustum(topH*.26,topH*.32,rb*1.07,rb*1.03,8,0,C(ochreDark),C(ochre),{cx:0,cz:z})
  b.frustum(topH*.78,topH*.83,rb*1.03,rb*.98,8,0,C('#2b2119'),C(ochreDark),{cx:0,cz:z})
  carveFace(b,0,topH*.67,z+rTop*.82,rTop*1.55,rTop*1.9,seed,0)
  // 顶部羽毛/叉枝
  for(const sx of [-1,1]){
   b.rod([sx*.002,topH-.01,z],[sx*.010,topH+.011,z-.001],.0013,.0006,4,C(BARK[2]),C(bone),{})
   b.rock(sx*.012,topH+.014,z-.001,.0028,.0042,.0009,C(sx>0?hideAccent:bone),{sides:4,phase:sx})
  }
  b.ringRod(0,topH*.4,z,rb*1.18,rb*1.18,8,.0012,C(rope),{seg:3})
 }else{
  // 方柱图腾：分层雕刻
  const w=rb*1.85,depth=rb*1.4
  b.block(0,topH*.5,z,w,topH,depth,C(BARK[(seed+2)%6]))
  // 竖向木纹棱
  for(const sx of [-1,-.33,.33,1]){
   b.block(sx*w*.42,topH*.5,z+depth*.505,w*.07,topH*.94,.0014,C(BARK[(seed+1)%6],.86),0)
  }
  // 底部叉根
  for(const sx of [-1,1]){
   b.rod([0,.018,z],[sx*w*.8,.001,z+.001],.0028,.0018,5,C(BARK[2]),C(BARK[4]),{jitter:.2})
  }
  // 彩绘环带
  const ringAt=y=>b.frustum(y-.003,y+.003,w*.58,w*.56,10,0,C(ochre),C(hideAccent),{cx:0,cz:z})
  if(tier===1){
   carveFace(b,0,topH*.72,z+depth*.5,w*.82,topH*.34,seed,1)
   carveFace(b,0,topH*.34,z+depth*.5,w*.72,topH*.27,seed+3,0)
   ringAt(topH*.54)
  }else{
   carveFace(b,0,topH*.79,z+depth*.5,w*.8,topH*.28,seed,2)
   carveFace(b,0,topH*.50,z+depth*.5,w*.72,topH*.25,seed+5,1)
   carveFace(b,0,topH*.23,z+depth*.5,w*.66,topH*.23,seed+7,0)
   ringAt(topH*.635);ringAt(topH*.365)
  }
  // 横臂与垂挂羽饰
  const wy=topH*.88
  b.rod([-w*1.35,wy,z],[w*1.35,wy,z],.0020,.0018,6,C(BARK[1]),C(woodMid),{jitter:.16})
  for(const sx of [-1,1]){
   for(let k=0;k<3;k++){
    const x=sx*(w*.92+k*.0022),len=topH*(.14+.04*k)
    b.rod([x,wy-.001,z+.001],[x+sx*.002,wy-len,z+.001],.00075,.0005,3,C(sinew),C(k===1?hideAccent:bone),{})
    if(k===1)b.rock(x+sx*.002,wy-len-.002,z+.001,.0018,.0036,.0007,C(hideAccent),{sides:4})
   }
  }
  // 顶冠
  b.rod([0,topH-.004,z],[.001,topH+.011,z],.0033,.0020,6,C(BARK[1]),C(woodLit),{})
  for(const sx of [-1,0,1]){
   b.rock(sx*.004,topH+.013+ (sx===0?.003:0),z,.0023,.0050,.0010,C(sx===0?bone:sx>0?hideAccent:ochre),{sides:4,phase:sx})
  }
  b.ringRod(0,topH*.56,z,w*.66,w*.66,8,.0013,C(rope),{seg:3})
 }
}
function altarCluster(b,L,tier,seed,yaw){
 b.at(-.12,.19,L,yaw,seed)
 const r=rng(seed)
 // 中心线方向：图腾在后（-Z），石堆在前（+Z）
 const zTot=-L*.30
 const topH=tier===0?.070:tier===1?.082:.088
 const rTop=tier===0?.0038:.0048
 if(tier===2){
  // 三石构门 backdrop
  for(const sx of [-1,1]){
   const x=sx*L*.58,z=-L*.34
   b.rock(x,.024,z,L*.12,.032,L*.13,C(STONE[(seed+2+sx+2)%STONE.length]),{sides:7,phase:sx*.4})
   // 立石压平棱面
   b.block(x,.024,z,L*.15,.044,L*.12,C(STONE[(seed+3+sx+2)%STONE.length],.92))
  }
  const lx=L*.64
  b.block(0,.050,-L*.34,lx*2,L*.12,L*.13,C(STONE[(seed+5)%STONE.length],.98))
  // 门楣刻槽
  for(let i=-2;i<=2;i++)b.block(i*L*.21,.050,-L*.34+L*.068,L*.035,L*.06,.0016,C(STONE[(seed+1)%STONE.length],.62))
  // 门柱赭绘环
  for(const sx of [-1,1]){
   b.block(sx*L*.58,.029,-L*.34,L*.155,L*.012,L*.125,C(ochre,.9))
   b.block(sx*L*.58,.019,-L*.34,L*.155,L*.008,L*.125,C(ochreDark,.9))
  }
 }
 // 图腾柱
 totem(b,zTot,topH,rTop,seed+8,tier)
 // 天然祭石堆
 if(tier===0){
  // 环形阵石
  for(let i=0;i<7;i++){
   const a=i*TAU/7+.4; if(Math.abs(a-PI)<.35)continue
   const rr=L*.66
   b.rock(sin(a)*rr,0,cos(a)*rr,L*.105,L*.075,L*.10,C(STONE[(i+seed)%STONE.length]),{sides:6})
  }
  // 三层叠石
  const cx=.012,cz=.008
  b.rock(cx-.011,.004,cz+.004,L*.17,L*.10,L*.15,C(STONE[1]),{sides:6,phase:.3})
  b.rock(cx+.012,.005,cz+.002,L*.18,L*.11,L*.16,C(STONE[4]),{sides:6,phase:1.2})
  b.rock(cx,.013,cz,L*.17,L*.09,L*.15,C(STONE[2]),{sides:6,phase:2.1})
  b.rock(cx+.004,.020,cz-.003,L*.13,L*.065,L*.11,C(STONE[5]),{sides:6,phase:.8})
  b.rock(cx-.002,.027,cz-.001,L*.09,L*.05,L*.08,C(STONE[3]),{sides:5,phase:.2})
  // 小供碗与谷粒
  bowl(b,-L*.42,.010,.009,.005,seed+2,'grain')
  // 骨饰与贝壳
  b.rod([L*.36,.001,L*.26],[L*.43,.003,L*.34],.0009,.0006,4,C(bone),C(bone,.86),{})
  b.rock(L*.30,.002,L*.38,.0030,.0016,.0022,C('#cbb995'),{sides:5})
 }else if(tier===1){
  // 两块侧立石 + 环形阵石
  for(const sx of [-1,1]){
   b.rock(sx*L*.52,.014,zTot+.004,L*.115,.026,L*.125,C(STONE[(seed+1+sx+2)%STONE.length]),{sides:7,phase:sx*.6})
   b.block(sx*L*.52,.016,zTot+.004,L*.13,.036,L*.105,C(STONE[(seed+4+sx+2)%STONE.length],.94))
   // 赭红刻纹
   b.block(sx*L*.52,.024,zTot+.004+L*.054,L*.07,.008,.0016,C(ochre,.9))
   b.block(sx*L*.52,.016,zTot+.004+L*.054,L*.04,.007,.0016,C(bone,.82))
  }
  for(let i=0;i<9;i++){
   const a=i*TAU/9+.15
   if(Math.abs(a)>PI-.32)continue
   const rr=L*.72
   b.rock(sin(a)*rr,-.0005,cos(a)*rr,L*.10,L*.065,L*.095,C(STONE[(i+seed+1)%STONE.length]),{sides:6})
  }
  // 丰盛叠石
  const cx=.015,cz=.014
  b.rock(cx-.012,.004,cz+.006,L*.18,L*.10,L*.16,C(STONE[0]),{sides:6,phase:.2})
  b.rock(cx+.010,.005,cz+.004,L*.19,L*.11,L*.16,C(STONE[3]),{sides:6,phase:1.1})
  b.rock(cx-.004,.006,cz-.010,L*.16,L*.085,L*.13,C(STONE[5]),{sides:6,phase:2.4})
  b.rock(cx-.002,.015,cz+.002,L*.18,L*.085,L*.15,C(STONE[2]),{sides:6,phase:.8})
  b.rock(cx+.008,.0215,cz+.001,L*.12,L*.06,L*.11,C(STONE[4]),{sides:6,phase:.2})
  b.rock(cx-.006,.027,cz+.002,L*.085,L*.045,L*.08,C(STONE[6]),{sides:5,phase:1.4})
  // 裂隙青苔
  b.rock(cx-.012,.010,cz+.006,L*.10,L*.012,L*.07,C('#596047'),{sides:5,phase:.3})
  // 供品：两只陶碗、谷穗束、骨角
  bowl(b,-L*.44,.012,.011,.006,seed+1,'grain')
  bowl(b,L*.30,.014,.0085,.0048,seed+3,'grain')
  for(let k=0;k<5;k++){
   const a=-.5+k*.2
   b.rod([L*.32,.001,L*.30],[L*.32+sin(a)*L*.09,.022+ .004*(k%2),L*.30+cos(a)*L*.07],.00075,.00045,3,C('#8b8448'),C('#c4aa5c'),{capA:false})
   b.rock(L*.32+sin(a)*L*.09,.023+.004*(k%2),L*.30+cos(a)*L*.07,.0020,.0036,.0015,C('#c9a94e'),{sides:4})
  }
  b.rod([-L*.28,.003,L*.35],[-L*.42,.006,L*.26],.0013,.0007,5,C(bone),C(bone,.82),{})
  b.rod([-L*.34,.003,L*.33],[-L*.44,.001,L*.38],.0010,.0015,4,C(bone,.86),C(bone,.7),{})
 }else{
  // 大叠石与台阶祭台
  b.rock(0,.005,-L*.10,L*.38,L*.05,L*.26,C(STONE[1],.9),{sides:8,phase:.2})
  b.rock(0,.014,L*.02,L*.30,L*.04,L*.22,C(STONE[4],.94),{sides:8,phase:1.1})
  const cx=.014,cz=.014
  b.rock(cx-.014,.010,cz+.006,L*.18,L*.10,L*.16,C(STONE[0]),{sides:6,phase:.15})
  b.rock(cx+.010,.011,cz+.002,L*.20,L*.11,L*.17,C(STONE[3]),{sides:6,phase:1.0})
  b.rock(cx-.004,.019,cz+.002,L*.18,L*.085,L*.15,C(STONE[2]),{sides:6,phase:2.0})
  b.rock(cx+.007,.026,cz+.001,L*.13,L*.06,L*.11,C(STONE[5]),{sides:6,phase:.5})
  b.rock(cx-.006,.0315,cz+.002,L*.09,L*.045,L*.08,C(STONE[6]),{sides:5,phase:1.5})
  b.rock(cx-.014,.015,cz+.006,L*.11,L*.012,L*.075,C('#596047'),{sides:5,phase:.4})
  // 十二块环阵石
  for(let i=0;i<11;i++){
   const a=i*TAU/11+.2
   const rr=L*.83
   const hh=L*(.05+.06*h2(i,seed))
   b.rock(sin(a)*rr,-.001,cos(a)*rr,L*.09,hh,L*.085,C(STONE[(i+seed+3)%STONE.length]),{sides:6})
   if(i%3===0)b.block(sin(a)*rr,hh*1.55,cos(a)*rr,L*.055,hh*.5,L*.05,C(ochre,.78),-a)
  }
  // 供品：双陶罐、供碗、谷束、羽毛与红布条
  potAt(b,-L*.42,.010,.010,.023,seed+2,true)
  potAt(b,L*.36,.014,.0085,.018,seed+4,true)
  bowl(b,-L*.10,L*.30,.010,.0055,seed+5,'grain')
  for(let k=0;k<7;k++){
   const a=-.7+k*.22, x0=-L*.05+k*.003, z0=L*.29
   b.rod([x0,.001,z0],[x0+sin(a)*L*.08,.030+.005*(k%2),z0+cos(a)*L*.055],.00075,.00042,3,C('#8b8448'),C('#c9ad60'),{capA:false})
   b.rock(x0+sin(a)*L*.08,.031+.005*(k%2),z0+cos(a)*L*.055,.0020,.0038,.0016,C('#ceac50'),{sides:4})
  }
  // 立在图腾两侧的羽旗杆
  for(const sx of [-1,1]){
   const x=sx*L*.66,z=L*.10
   b.rod([x,-.001,z],[x+sx*.002,L*.40,z],.0014,.0009,5,C(BARK[2]),C(woodMid),{jitter:.15})
   b.rock(x+sx*.004,L*.35,z,.0016,.008,.0024,C(hideAccent),{sides:4,phase:sx})
   b.rock(x+sx*.004,L*.31,z,.0012,.006,.0018,C(ochre),{sides:4,phase:sx+.8})
   b.ringRod(x,L*.28,z,L*.035,L*.035,6,.0008,C(rope),{seg:3})
  }
  // 骨角
  b.rod([-L*.20,.004,L*.38],[-L*.38,.018,L*.30],.0018,.0008,5,C(bone),C(bone,.84),{})
  b.rod([-L*.32,.012,L*.33],[-L*.40,.022,L*.36],.0010,.0005,4,C(bone,.86),C(bone,.72),{})
  // 骨白羽饰
  for(let k=0;k<4;k++){
   const x=-.020+k*.013
   b.rock(x,.006,L*.37,.0018,.0070,.0008,C(k%2?bone:sinew),{sides:4,phase:k})
  }
 }
}

// ---------------------------------------------------------------------------
// 场景编排：按阶段合并成三个静态批次
// ---------------------------------------------------------------------------
function siteYaw(from,to){
 const dx=cos(from[1])*(to[0]-from[0]), dz=-(to[1]-from[1])
 return Math.atan2(dx,dz)
}
const HEARTH=[-.14,.42], ALTAR=[-.12,.19]
const H1=[-.32,.45],H2=[-.15,.55],H3=[.022,.312],H4=[-.38,.29],H6=[.154,.363]

function buildTier(basis,level){
 const b=new Batch(basis)
 if(level===0){
  // A: 兽皮斜棚 + 晾皮架 + 柴捆 + 果篮
  const A=H1, La=.056, ya=siteYaw(A,HEARTH)
  b.at(A[0],A[1],La,ya,101)
  leanTo(b,La,'hide',11)
  dryingRack(b,-.016,.036,.032,.032,.007,22,'hide')
  woodBundle(b,.021,.036,.25,.028,3,33)
  basket(b,-.041,.014,.008,.014,44,true,false)
  // B: 茅草斜棚 + 烘烤架 + 陶罐 + 编篮
  const B=H2, Lb=.060, yb=siteYaw(B,HEARTH)
  b.at(B[0],B[1],Lb,yb,102)
  leanTo(b,Lb,'thatch',12)
  bakingRack(b,0,.036,1.15,23,.15)
  potAt(b,-.036,.026,.009,.020,24,true)
  basket(b,.040,.020,.008,.015,25,true,false)
  // C: 茅草斜棚 + 石斧木墩 + 野果草篮
  const C=H3, Lc=.052, yc=siteYaw(C,HEARTH)
  b.at(C[0],C[1],Lc,yc,103)
  leanTo(b,Lc,'thatch',13)
  stoneAxe(b,.016,.030,.9,26,true)
  basket(b,-.024,.030,.009,.015,27,true,true)
  basket(b,-.002,.042,.007,.012,28,true,false)
  bowl(b,-.037,.013,.007,.0042,29,'grain')
  // 天然祭石堆与原始木图腾
  altarCluster(b,.052,0,301,siteYaw(ALTAR,HEARTH))
 }else if(level===1){
  const mainHuts=[
   {p:H1,L:.058,R:.040,ox:-.004,oz:-.014,seed:111},
   {p:H2,L:.062,R:.044,ox:.000,oz:-.014,seed:112},
   {p:H3,L:.054,R:.038,ox:.000,oz:-.011,seed:113}
  ]
  for(const h of mainHuts){
   b.at(h.p[0],h.p[1],h.L,siteYaw(h.p,HEARTH),h.seed)
   longhouse(b,h.L,h.ox,h.oz,h.R,h.seed,true)
  }
  // H1 前院：柴捆、陶罐、编篮
  b.at(H1[0],H1[1],.058,siteYaw(H1,HEARTH),121)
  woodBundle(b,-.002,.039,.06,.026,3,41)
  potAt(b,-.032,.026,.0085,.020,42,true)
  basket(b,.028,.034,.008,.014,43,true,false)
  // H2 前院：晾架（皮张+肉条）、陶罐、编篮
  b.at(H2[0],H2[1],.062,siteYaw(H2,HEARTH),122)
  dryingRack(b,-.004,.045,.032,.038,.008,51,'mixed')
  potAt(b,.034,.028,.009,.021,52,true)
  basket(b,-.038,.020,.008,.014,53,true,false)
  // H3 前院：晾皮架、陶罐、编篮
  b.at(H3[0],H3[1],.054,siteYaw(H3,HEARTH),123)
  dryingRack(b,.002,.038,.028,.032,.007,61,'hide')
  potAt(b,-.030,.022,.0075,.017,62,true)
  basket(b,.030,.020,.007,.012,63,true,false)
  // H4：半地穴茅屋 + 晾架储物
  b.at(H4[0],H4[1],.050,siteYaw(H4,HEARTH),114)
  longhouse(b,.050,0,-.010,.037,114,false)
  dryingRack(b,.001,.036,.026,.030,.007,71,'mixed')
  potAt(b,-.032,.022,.007,.017,72,true)
  basket(b,.027,.024,.0065,.011,73,true,false)
  // H6：半地穴茅屋 + 晾架储物
  b.at(H6[0],H6[1],.043,siteYaw(H6,HEARTH),116)
  longhouse(b,.043,0,-.008,.032,116,false)
  dryingRack(b,0,.030,.022,.026,.0055,81,'mixed')
  potAt(b,-.024,.017,.006,.014,82,true)
  basket(b,.021,.022,.006,.011,83,true,false)
  // 氏族祭石与双面图腾
  altarCluster(b,.055,1,302,siteYaw(ALTAR,HEARTH))
 }else{
  // 农耕村社：仅保留两处草屋（三处木屋由主控开启）+ 祭坛
  b.at(H4[0],H4[1],.049,siteYaw(H4,HEARTH),214)
  longhouse(b,.049,-.001,-.010,.037,214,false)
  potAt(b,-.036,.014,.006,.015,91,true)
  woodBundle(b,.001,.038,.05,.018,2,92)
  b.at(H6[0],H6[1],.042,siteYaw(H6,HEARTH),216)
  longhouse(b,.042,0,-.005,.034,216,false)
  basket(b,-.030,.013,.006,.011,93,true,false)
  bowl(b,.029,.012,.006,.0035,94,'grain')
  // 农耕村社祭坛：门形立石 + 三代图腾 + 丰盛供品
  altarCluster(b,.057,2,303,siteYaw(ALTAR,HEARTH))
 }
 return b
}

export function createOriginCamp(root,basis){
 const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
 const tiers=[]
 for(let lv=1;lv<3;lv++){
  const b=buildTier(basis,lv)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const mesh=new T.Mesh(geo,material)
  mesh.name='originCamp'+lv
  mesh.castShadow=true
  mesh.receiveShadow=true
  mesh.visible=false
  mesh.matrixAutoUpdate=false
  mesh.userData.zones=b.zones
  mesh.userData.triangles=b.p.length/9|0
  root.add(mesh)
  tiers[lv]=mesh
 }
 // 每帧仅做常数次布尔判断，无分配
 return function(t,time){
  const society=t&&t.society
  let empty=true
  if(society){
   if(typeof society==='string')empty=society.length===0
   else if(Array.isArray(society))empty=society.length===0
   else if(typeof society==='object'){
    if(typeof society.length==='number')empty=society.length===0
    else if(typeof society.size==='number')empty=society.size===0
    else{empty=true;for(const k in society){empty=false;break}}
   }else empty=false
  }
  const lv=t&&typeof t.level==='number'?t.level:-1
  const show=!empty&&lv>=0&&lv<3
  tiers[1].visible=show&&lv===1
  tiers[2].visible=show&&lv===2
 }
}
