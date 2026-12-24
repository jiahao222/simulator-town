import * as T from 'three'
import {rng,sites} from './sim.js'

const {sin,cos,sqrt,max,min,abs,floor,PI}=Math, TAU=PI*2
const _pal=new Map()
function col(hex,f=1){
 if(!_pal.has(hex))_pal.set(hex,new T.Color(hex))
 return _pal.get(hex).clone().multiplyScalar(f)
}
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const len=a=>sqrt(dot(a,a))
const norm=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const Y=[0,1,0], Z=[0,0,1], X=[1,0,0]

// 确定性空间噪声，用于形成自然的草甸起伏与稀疏留白
function hash2(x,y){
 let h=Math.imul(floor(x),374761393)^Math.imul(floor(y),668265263)
 h=Math.imul(h^(h>>>13),1274126177)
 return ((h^(h>>>16))>>>0)/4294967296
}
function vnoise(x,y){
 const ix=floor(x),iy=floor(y),fx=x-ix,fy=y-iy
 const ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy)
 const a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1)
 return a+(b-a)*ux+(c-a)*uy+(a-b-c+d)*ux*uy
}
function fbm(x,y){
 return vnoise(x,y)*.58+vnoise(x*2.13+7.1,y*2.13-3.4)*.29+vnoise(x*4.7-2.3,y*4.7+5.9)*.13
}

// 写入当前 anchor 局部坐标下的三角面，并按期望外法线校正绕序
function makeWriter(b,scale=1){
 function vert(p,c){
  const m=b.anchor.elements
  const x=p[0]*scale,y=p[1]*scale,z=p[2]*scale
  b.p.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14])
  b.c.push(c.r,c.g,c.b)
 }
 function tri(a,p,q,n,ca,cp=ca,cq=ca){
  const d=dot(cross(sub(p,a),sub(q,a)),n)
  if(abs(d)<1e-14)return
  if(typeof ca==='string')ca=col(ca)
  if(typeof cp==='string')cp=col(cp)
  if(typeof cq==='string')cq=col(cq)
  vert(a,ca)
  if(d>0){vert(p,cp);vert(q,cq)}
  else{vert(q,cq);vert(p,cp)}
 }
 function quad(a,p,q,j,n,c0,c1=c0,c2=c0,c3=c0){
  tri(a,p,q,n,c0,c1,c2)
  tri(a,q,j,n,c0,c2,c3)
 }
 function triDouble(a,p,q,ca,cp=ca,cq=ca){
  vert(a,ca);vert(p,cp);vert(q,cq)
  vert(q,cq);vert(p,cp);vert(a,ca)
 }
 function solid(c,u,v,w,color){
  const cc=typeof color==='string'?col(color):color
  for(const [a,d,n] of [[u,v,w],[u,w,v],[v,w,u]])for(const k of [-1,1]){
   const dir=mul(n,k),o=add(c,dir),p=add(o,a,-1),q=add(o,a)
   quad(add(p,d,-1),add(q,d,-1),add(q,d),add(p,d),dir,cc)
  }
 }
 function block(color,x,y,z,w,h,d){
  solid([x,y,z],[w*.5,0,0],[0,h*.5,0],[0,0,d*.5],color)
 }
 // 显式正交基棱柱/圆木，避免 Euler 顺序导致倾斜错乱
 function rod(a,bPt,ra,rb,sides,ca,cb=ca,capA=true,capB=true){
  const axisVec=sub(bPt,a),L=len(axisVec)
  if(L<1e-6)return
  const axis=mul(axisVec,1/L)
  const ref=abs(axis[1])>.92?Z:Y
  const u=norm(cross(ref,axis))
  const v=cross(axis,u)
  const colorA=typeof ca==='string'?col(ca):ca
  const colorB=typeof cb==='string'?col(cb):cb
  const ringA=[],ringB=[]
  for(let i=0;i<sides;i++){
   const t=TAU*i/sides,ct=cos(t),st=sin(t)
   const dir=add(mul(u,ct),mul(v,st))
   ringA.push(add(a,dir,ra))
   ringB.push(add(bPt,dir,rb))
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides
   const n=norm(add(sub(ringA[i],a),sub(ringA[j],a)))
   quad(ringA[i],ringA[j],ringB[j],ringB[i],n,colorA,colorA,colorB,colorB)
  }
  if(capA){
   const n=mul(axis,-1),cc=colorA.clone().multiplyScalar(.72)
   for(let i=1;i<sides-1;i++)tri(ringA[0],ringA[i+1],ringA[i],n,cc)
  }
  if(capB){
   const cc=colorB.clone().multiplyScalar(.78)
   for(let i=1;i<sides-1;i++)tri(ringB[0],ringB[i],ringB[i+1],axis,cc)
  }
 }
 // 竖直方向的多棱台/柱体，可指定底半径、顶半径、相位
 function frustum(y0,y1,r0,r1,sides,phase,c0,c1=c0,capTop=false,capBot=false,cx=0,cz=0){
  const col0=typeof c0==='string'?col(c0):c0
  const col1=typeof c1==='string'?col(c1):c1
  const bot=[],top=[]
  for(let i=0;i<sides;i++){
   const a=phase+TAU*i/sides,sa=sin(a),ca=cos(a)
   bot.push([cx+sa*r0,y0,cz+ca*r0])
   top.push([cx+sa*r1,y1,cz+ca*r1])
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides
   const a=phase+TAU*(i+.5)/sides
   const n=[sin(a),0,cos(a)]
   quad(bot[i],bot[j],top[j],top[i],n,col0,col0,col1,col1)
  }
  if(capTop){
   const mid=[cx,y1,cz],tc=col1.clone().multiplyScalar(1.04)
   for(let i=0;i<sides;i++)tri(mid,top[i],top[(i+1)%sides],Y,tc)
  }
  if(capBot){
   const mid=[cx,y0,cz],bc=col0.clone().multiplyScalar(.56)
   for(let i=0;i<sides;i++)tri(mid,bot[(i+1)%sides],bot[i],mul(Y,-1),bc)
  }
 }
 return {vert,tri,quad,triDouble,solid,block,rod,frustum}
}

// 扁平、带削角、半埋入草地的自然块石，避免几何球体观感
const stonePalettes=[
 '#555b57','#5e604f','#4a4e4c','#7c7464','#6e614d','#857d6e','#5b615f','#695d4c'
]
function flatStone(w,r,cx,cy,cz,rx,ry,rz,yaw,tiltX,tiltZ,hex){
 const n=6+floor(r()*2),baseCol=col(hex,.88+r()*.22)
 const dark=baseCol.clone().multiplyScalar(.46)
 const mid=baseCol.clone().multiplyScalar(.76+r()*.14)
 const topC=baseCol.clone().multiplyScalar(.96+r()*.18)
 const sy=sin(yaw),cyw=cos(yaw),stx=sin(tiltX),ctx=cos(tiltX),stz=sin(tiltZ),ctz=cos(tiltZ)
 function xform(lx,ly,lz){
  // 轻微俯仰与偏航，让每块石板自然斜插于坡地
  let x=lx*ctz-ly*stz, y=lx*stz+ly*ctz, z=lz
  const y2=y*ctx-z*stx, z2=y*stx+z*ctx
  const x3=x*cyw+z2*sy, z3=-x*sy+z2*cyw
  return [cx+x3,cy+y2,cz+z3]
 }
 const phase=r()*TAU
 const botRing=[],midRing=[],topRing=[]
 // 深埋的石裙底边，保证在球面与陡坡上绝不悬空
 for(let i=0;i<n;i++){
  const a=phase+TAU*i/n+(r()-.5)*.28
  const rad=.84+.32*r()
  const ex=cos(a)*rx*rad, ez=sin(a)*rz*rad
  botRing.push(xform(ex*1.08,-ry*.72,ez*1.08))
  midRing.push(xform(ex*(.94+.12*r()),ry*(.18+.22*r()),ez*(.94+.12*r())))
  topRing.push(xform(ex*(.46+.30*r())+(r()-.5)*rx*.16,ry*(.52+.36*r()),ez*(.46+.30*r())+(r()-.5)*rz*.16))
 }
 const apex=xform((r()-.5)*rx*.18,ry*(.68+.34*r()),(r()-.5)*rz*.18)
 for(let i=0;i<n;i++){
  const j=(i+1)%n
  const outMid=sub(add(midRing[i],midRing[j],1),[cx*2,cy*2,cz*2])
  w.quad(botRing[i],botRing[j],midRing[j],midRing[i],outMid,dark,dark,mid,mid)
  const outBevel=sub(add(topRing[i],topRing[j],1),[cx*2,cy*2,cz*2])
  w.quad(midRing[i],midRing[j],topRing[j],topRing[i],[outBevel[0],ry*2.5,outBevel[2]],mid,mid,topC,topC)
  w.tri(apex,topRing[i],topRing[j],[0,1,0],topC.clone().multiplyScalar(1.04),topC,topC)
 }
}

// 主要民居占地与村内土路曲线（与 land.js / atlas.js 对应，杜绝草丛与石块穿墙或穿路）
const dwellingClear=[
 [-.32,.45,.075],[-.15,.55,.088],[.022,.312,.072],[-.38,.29,.060],[-.34,.57,.074],[.154,.363,.052],
 [.30,.36,.098],[.175,.27,.058],[.03,.62,.058],[.124,.115,.072],[.252,.434,.055],[.31,.36,.065]
]
const roadCurves=[
 ...sites.slice(0,4).map(s=>[sites[4],s,.035,.034]),
 [sites[3],[-.095,-.21],.046,.031],
 [[-.53,.32],[-.89,.26],.016,.020],
 [[-.32,.45],[-.29,.40],.009,.022],
 [[-.15,.55],[-.094,.499],.009,.022],
 [[.022,.312],[.046,.386],.009,.022],
 [[-.38,.29],[-.302,.393],.009,.022],
 [[-.34,.57],[-.29,.40],.009,.022],
 [[.154,.363],[.138,.365],.009,.022],
 [[.3,.36],[.225,.33],.009,.022],
 [[.175,.27],[.12,.34],.009,.022],
 [[.03,.62],[-.09,.61],.009,.022]
]
function onRoad(x,y){
 for(let k=0;k<roadCurves.length;k++){
  const [a,b,amp,hw]=roadCurves[k]
  // 快速包围盒过滤
  const minX=min(a[0],b[0])-abs(amp)-hw-.02,maxX=max(a[0],b[0])+abs(amp)+hw+.02
  const minY=min(a[1],b[1])-abs(amp)-hw-.02,maxY=max(a[1],b[1])+abs(amp)+hw+.02
  if(x<minX||x>maxX||y<minY||y>maxY)continue
  for(let i=0;i<=18;i++){
   const f=i/18
   const rx=a[0]+(b[0]-a[0])*f+amp*sin(PI*f)
   const ry=a[1]+(b[1]-a[1])*f+.39*amp*sin(TAU*f)
   if(Math.hypot((rx-x)*cos(y),ry-y)<hw)return true
  }
 }
 return false
}

// 自然的松绿—赭黄草甸摆件与扁平错落石块。草叶双面写入，保留实体模型背面剔除。
export function meadow(b,coord,elevation){
 const r=rng(18227),w=makeWriter(b,1)
 const grassPal=['#3d4c31','#4c5734','#5c623a','#71683e','#445538','#806e44','#5a5236','#34442e']
 const fernPal=['#2c4230','#3a5237','#4d623e']
 for(let i=0;i<2950;i++){
  const x=r()*2.36-1.28,y=r()*1.41-.34,h=elevation(coord(x,y))
  if(h<.019)continue
  if(sites.some(s=>Math.hypot((s[0]-x)*cos(y),s[1]-y)<(s===sites[3]?.128:.078)))continue
  // 排除主要耕地、房屋基底与村内土路，防止石块与杂草穿墙或穿路
  if(x>-.72&&x<-.44&&y>.15&&y<.49)continue
  if(dwellingClear.some(d=>Math.hypot((d[0]-x)*cos(y),d[1]-y)<d[2]))continue
  if(onRoad(x,y))continue

  const drift=fbm(x*5.2+3.1,y*5.2-1.7)
  const coastal=h<.046
  b.at(x,y,1.0085,r()*TAU)

  // 散落扁平风化石块：海岸与贫瘠高地稍多，林间草甸克制点缀，绝不整齐三连球
  const stoneChance=coastal?.105:drift<.36?.042:.016
  if(r()<stoneChance){
   const baseScale=(.0075+r()*.016)*(coastal?1.45:1)
   const hexA=stonePalettes[floor(r()*stonePalettes.length)]
   flatStone(w,r,0,.0005,0,baseScale*(1.05+.5*r()),baseScale*(.19+.16*r()),baseScale*(.78+.48*r()),r()*TAU,(r()-.5)*.26,(r()-.5)*.26,hexA)
   // 仅部分石块旁伴生 1 块更小的扁片或碎石，打破对称规律
   if(r()<.48){
    const ang=r()*TAU,dist=baseScale*(1.05+.95*r()),s2=baseScale*(.38+.36*r())
    const hexB=stonePalettes[floor(r()*stonePalettes.length)]
    flatStone(w,r,cos(ang)*dist,.0002,sin(ang)*dist,s2*(1.1+.4*r()),s2*(.18+.16*r()),s2*(.75+.45*r()),r()*TAU,(r()-.5)*.3,(r()-.5)*.3,hexB)
    if(r()<.24){
     const a3=ang+(r()>.5?1:-1)*(.9+1.1*r()),d3=baseScale*(.85+.8*r()),s3=baseScale*(.24+.22*r())
     flatStone(w,r,cos(a3)*d3,0,sin(a3)*d3,s3*1.2,s3*.22,s3*.85,r()*TAU,(r()-.5)*.25,(r()-.5)*.25,stonePalettes[floor(r()*stonePalettes.length)])
    }
   }
   continue
  }

  // 用漂移噪声留出自然呼吸空间，避免草丛过于拥挤整齐
  if(drift<.30&&r()<.74)continue
  if(r()>.52+drift*.42)continue

  // 偶尔在高坡与林缘生出低矮深松绿蕨丛
  if(h>.068&&drift>.62&&r()<.065){
   const fronds=5+floor(r()*2),baseR=.008+r()*.007
   const fc=col(fernPal[floor(r()*fernPal.length)])
   const dark=fc.clone().multiplyScalar(.46),tipC=fc.clone().multiplyScalar(1.22)
   for(let j=0;j<fronds;j++){
    const a=j*TAU/fronds+(r()-.5)*.55,fl=baseR*(.85+.55*r()),fh=fl*(.45+.32*r())
    const dx=cos(a),dz=sin(a),px=-dz*.0014,pz=dx*.0014
    const l0=[-px,-.0012,-pz],r0=[px,-.0012,pz]
    const lm=[dx*fl*.52-px*1.35,fh*.88,dz*fl*.52-pz*1.35]
    const rm=[dx*fl*.52+px*1.35,fh*.88,dz*fl*.52+pz*1.35]
    const tip=[dx*fl,fh*.46,dz*fl]
    w.triDouble(l0,r0,lm,dark,dark,fc)
    w.triDouble(r0,rm,lm,dark,fc,fc)
    w.triDouble(lm,rm,tip,fc,fc,tipC)
   }
   continue
  }

  // 细腻自然草簇：随局部微风场倾伏，根部暗橄榄压地，尖端柔和赭金
  const pick=grassPal[floor(r()*grassPal.length)]
  const tint=col(pick,.86+.26*r())
  const rootC=tint.clone().multiplyScalar(.38)
  const midC=tint.clone().multiplyScalar(.88)
  const tipC=tint.clone().multiplyScalar(1.16+.14*r())
  const windAng=fbm(x*2.4,y*2.4)*TAU
  const wx=cos(windAng),wz=sin(windAng)
  const cut=(.0055+r()*.0105)*(.78+.38*drift)
  const blades=3+floor(r()*4)
  for(let j=0;j<blades;j++){
   const rad=r()*.014,theta=r()*TAU
   const ux=cos(theta)*rad,uz=sin(theta)*rad
   const bh=cut*(.52+.84*r())
   const bw=.00042+.00045*r()
   const ba=theta+(r()-.5)*1.2
   const dx=-sin(ba)*bw,dz=cos(ba)*bw
   // 径向微张 + 柔和风向偏移，不再全部僵硬朝 +Z 梳齐
   const lean=bh*(.28+.44*r())
   const sx=cos(ba)*lean*.55+wx*lean*.48
   const sz=sin(ba)*lean*.55+wz*lean*.48
   const l0=[ux-dx,-.001,uz-dz],r0=[ux+dx,-.001,uz+dz]
   if(j<2&&bh>.0085){
    // 近处主草叶采用双段微弯弧形叶片
    const mL=[ux-dx*.58+sx*.38,bh*.58,uz-dz*.58+sz*.38]
    const mR=[ux+dx*.58+sx*.38,bh*.58,uz+dz*.58+sz*.38]
    const tp=[ux+sx,bh*.94,uz+sz]
    w.triDouble(l0,r0,mL,rootC,rootC,midC)
    w.triDouble(r0,mR,mL,rootC,midC,midC)
    w.triDouble(mL,mR,tp,midC,midC,tipC)
   }else{
    const tp=[ux+sx,bh,uz+sz]
    w.triDouble(l0,r0,tp,rootC,rootC,tipC)
   }
  }
 }
}

// 篝火：扁平焦黑围石 + 交错恰当尺度的焦木 + 柔和不爆白的层叠自然火苗与暗红余烬床
export function hearth(b,root,basis,uniforms){
 const r=rng(911)
 b.at(...sites[4],1.009)
 b.shadow(.092,.086)
 const w=makeWriter(b,1)

 // 1. 浅伏的炭灰土堆与外缘焦土过渡
 const ashN=14,ashCenter=[0,.0034,0]
 const ashMid=[],ashOuter=[]
 for(let i=0;i<ashN;i++){
  const a=TAU*i/ashN,jitter=.9+.22*r()
  const rm=.022*jitter,ro=.038*jitter
  ashMid.push([sin(a)*rm,.0016,cos(a)*rm])
  ashOuter.push([sin(a)*ro,-.0045,cos(a)*ro])
 }
 const cCore=col('#201916'),cAsh=col('#47403a'),cSoil=col('#2e2822')
 for(let i=0;i<ashN;i++){
  const j=(i+1)%ashN
  w.tri(ashCenter,ashMid[i],ashMid[j],Y,cCore,cAsh,cAsh)
  w.quad(ashMid[i],ashMid[j],ashOuter[j],ashOuter[i],[sin(TAU*(i+.5)/ashN),.55,cos(TAU*(i+.5)/ashN)],cAsh,cAsh,cSoil,cSoil)
 }

 // 2. 不规则半埋围石（留出一处照料火堆的小缺口，避免机械均匀石环）
 const ringCount=12
 for(let i=0;i<ringCount;i++){
  if(i===6)continue // 自然添柴口
  const a=TAU*(i+(r()-.5)*.28)/ringCount
  const rad=.030+.0055*r()
  const rx=.0068+.0058*r(),ry=.0052+.0046*r(),rz=.0058+.0048*r()
  const cx=sin(a)*rad,cz=cos(a)*rad
  const hex=['#5c564e','#6e6659','#4b4641','#776d5d','#524e48'][floor(r()*5)]
  flatStone(w,r,cx,.0005,cz,rx,ry,rz,a+(r()-.5)*.6,(r()-.5)*.24,(r()-.5)*.24,hex)
  // 内侧朝向火焰的一层烟熏炭色暗石垫
  if(i%2===0){
   const ix=sin(a)*(rad-.007),iz=cos(a)*(rad-.007)
   flatStone(w,r,ix,-.0005,iz,rx*.52,ry*.42,rz*.5,a,.08,(r()-.5)*.2,'#2c2623')
  }
 }

 // 3. 恰当尺度的多根交错焦木（显式正交基圆木，避免 Euler Bug 变成巨型竖柱）
 // 底层交叉垫木（近乎水平伏在余烬上）
 const sleepers=[
  [[-.019,.0028,-.008],[.018,.0042,.009],.0029,.0025,'#4c3a2b','#221b18'],
  [[-.009,.0034,.019],[.013,.0050,-.016],.0028,.0024,'#463628','#1f1916'],
  [[-.015,.0046,.014],[.017,.0030,-.006],.0024,.0021,'#524030','#2a1c16']
 ]
 for(const [p0,p1,r0,r1,c0,c1] of sleepers)w.rod(p0,p1,r0,r1,6,c0,c1)

 // 上层斜搭交错柴火（约 26°–44° 自然倾角聚向火心，外端粗树皮、内端焦炭微红）
 const logs=7
 for(let i=0;i<logs;i++){
  const a=TAU*i/logs+(r()-.5)*.38
  const outerR=.020+.005*r()
  const innerR=.002+.0045*r()
  const outY=.0022+.0022*r()
  const inY=.0135+.0095*r()
  const twist=(r()-.5)*.45
  const p0=[sin(a)*outerR,outY,cos(a)*outerR]
  const p1=[sin(a+PI+twist)*innerR,inY,cos(a+PI+twist)*innerR]
  const rad0=.0021+.0012*r(),rad1=.0015+.0008*r()
  const barkCol=col(['#574231','#4a3829','#634d39'][i%3],.86+.22*r())
  const charMid=col('#221b18')
  const tipGlow=col(i%2?'#8c3114':'#31211b')
  const midPt=[p0[0]*.48+p1[0]*.52,p0[1]*.48+p1[1]*.52,p0[2]*.48+p1[2]*.52]
  w.rod(p0,midPt,rad0,(rad0+rad1)*.52,6,barkCol,charMid,true,false)
  w.rod(midPt,p1,(rad0+rad1)*.52,rad1,6,charMid,tipGlow,false,true)
 }
 // 添柴口外横放两根备用劈柴，增加生活气息
 w.rod([-.014,.0026,-.042],[.013,.0024,-.045],.0029,.0026,6,'#624a36','#56402f')
 w.rod([-.010,.0022,-.049],[.016,.0028,-.050],.0025,.0024,6,'#4d3a2a','#5e4733')

 // 4. 动态余烬炭火床（与交错焦木自然融合，双目 VR 俯视也有柔和红炭呼吸）
 const anchor=new T.Group()
 anchor.applyMatrix4(basis(...sites[4],1.009))
 root.add(anchor)

 const emberGeo=new T.CircleGeometry(.023,16)
 emberGeo.rotateX(-PI/2)
 const ep=emberGeo.attributes.position
 for(let i=0;i<ep.count;i++){
  const d=Math.hypot(ep.getX(i),ep.getZ(i))
  ep.setY(i,.0042+.0022*max(0,1-d/.023))
 }
 emberGeo.computeVertexNormals()
 const emberMat=new T.ShaderMaterial({
  uniforms:{time:uniforms.simTime,noiseTex:uniforms.patterns},
  transparent:true,depthWrite:false,blending:T.NormalBlending,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  vertexShader:`
   varying vec2 st;
   void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   varying vec2 st;uniform sampler2D noiseTex;uniform float time;
   void main(){
    vec2 p=(st-.5)*2.;
    float rad=length(p);
    if(rad>1.)discard;
    vec3 n=texture2D(noiseTex,p*.36+vec2(time*.018,-time*.015)).rgb;
    vec3 n2=texture2D(noiseTex,p*.72-vec2(time*.022,time*.012)).rgb;
    float mask=smoothstep(1.,.24,rad);
    float pulse=.76+.24*sin(time*3.2+n.r*6.28);
    float coals=smoothstep(.34,.78,n.r*.55+n2.g*.45);
    vec3 soot=vec3(.09,.06,.05);
    vec3 glow=mix(vec3(.62,.13,.02),vec3(1.,.44,.07),coals*pulse);
    vec3 col=mix(soot,glow,smoothstep(.15,.85,coals)*mask);
    float alpha=mask*(.58+.36*coals);
    gl_FragColor=vec4(col,alpha);
   }`
 })
 anchor.add(new T.Mesh(emberGeo,emberMat))

 // 5. 自然弧面火苗舌片（NormalBlending + 柔和边缘淡出，避免三片加法混合过曝成白柱与锯齿底）
 const flameMat=new T.ShaderMaterial({
  uniforms:{time:uniforms.simTime,noiseTex:uniforms.patterns},
  side:T.DoubleSide,transparent:true,blending:T.NormalBlending,depthWrite:false,
  vertexShader:`
   attribute float phase;
   varying vec2 st;
   varying float vPhase;
   uniform float time;
   void main(){
    st=uv;
    vPhase=phase;
    vec3 pos=position;
    float h=clamp(uv.y,0.,1.);
    // 顶部随模拟时间柔和摇曳，根部稳稳锚在炭床上
    pos.x+=sin(time*5.1+vPhase*6.28+h*3.7)*h*h*.0032;
    pos.z+=cos(time*4.3+vPhase*5.1+h*3.1)*h*h*.0024;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
   }`,
  fragmentShader:`
   varying vec2 st;
   varying float vPhase;
   uniform sampler2D noiseTex;
   uniform float time;
   void main(){
    float x=(st.x-.5)*2.;
    float y=st.y;
    vec2 uvA=vec2(x*.26+vPhase*.37,y*.34-time*.56);
    vec2 uvB=vec2(x*.52-vPhase*.21,y*.61-time*.88);
    vec3 nA=texture2D(noiseTex,uvA).rgb;
    vec3 nB=texture2D(noiseTex,uvB).rgb;
    float turb=(nA.r-.5)*.62+(nB.g-.5)*.38;
    // 自然水滴火舌包络：宽而圆润的底座、轻盈尖锐的摇曳火梢
    float widthAtY=mix(.84,.08,pow(clamp(y,0.,1.),1.08));
    float sway=turb*(.18+.56*y)+sin(y*6.5-time*6.4+vPhase*6.28)*.09*y;
    float dx=abs(x+sway)/max(.08,widthAtY);
    float body=(1.-dx)*(1.-smoothstep(.58,1.02,y));
    float shape=body+turb*(.24+.22*y);
    float botFade=smoothstep(.02,.24,y);
    float edgeFade=1.-smoothstep(.68,1.,abs(x));
    float alpha=smoothstep(.16,.58,shape)*botFade*edgeFade;
    if(alpha<.02)discard;
    float core=smoothstep(.30,.86,shape)*smoothstep(.08,.36,y)*(1.-smoothstep(.52,.94,y));
    vec3 outer=vec3(.52,.08,.012);
    vec3 mid=vec3(.96,.30,.032);
    vec3 inner=vec3(1.,.64,.16);
    vec3 color=mix(outer,mid,smoothstep(.14,.58,shape));
    color=mix(color,inner,core*.92);
    // 顶部暗淡的火星红梢
    color=mix(color,vec3(.68,.16,.02),smoothstep(.66,.98,y)*.55);
    gl_FragColor=vec4(color,alpha*.88);
   }`
 })

 function makeTongue(width,height,bend,phase){
  const segX=4,segY=7
  const g=new T.PlaneGeometry(width,height,segX,segY)
  g.translate(0,height*.5,0)
  const pos=g.attributes.position
  const phases=new Float32Array(pos.count)
  for(let i=0;i<pos.count;i++){
   const px=pos.getX(i),py=pos.getY(i),u=py/height
   // 轻微杯状弧面与顶部收束，立体双目观看不再像扁平十字纸片
   const taper=1.-u*.38
   const cup=-abs(px)*1.15+.0018*sin(u*PI)
   pos.setXYZ(i,px*taper+bend*u*u,py,cup)
   phases[i]=phase
  }
  g.setAttribute('phase',new T.BufferAttribute(phases,1))
  g.computeVertexNormals()
  return g
 }

 const tongues=[
  [0,.0032,0,.028,.044,.0018,0,.04],
  [.002,.0028,.001,.025,.038,-.0022,1.18,.21],
  [-.003,.0026,.002,.024,.034,.0024,2.31,.43],
  [.001,.0030,-.003,.022,.032,-.0015,3.72,.61],
  [-.002,.0026,-.001,.021,.029,.0019,4.88,.78],
  [.003,.0024,.003,.019,.025,-.0018,5.65,.92]
 ]
 for(const [tx,ty,tz,wd,ht,bend,rotY,ph] of tongues){
  const mesh=new T.Mesh(makeTongue(wd,ht,bend,ph),flameMat)
  mesh.position.set(tx,ty,tz)
  mesh.rotation.y=rotY
  mesh.renderOrder=2
  anchor.add(mesh)
 }
}

// 烟囱柔雾炊烟：保留 InstancedMesh(28) 与共享 uniforms.simTime/patterns
export function smokePlumes(uniforms){
 const mat=new T.ShaderMaterial({
  uniforms:{time:uniforms.simTime,noiseTex:uniforms.patterns},
  transparent:true,depthWrite:false,
  vertexShader:`
   varying vec2 st;varying float seed;
   void main(){
    st=uv-.5;seed=float(gl_InstanceID);
    mat4 mv=modelViewMatrix*instanceMatrix;
    float extent=length(mv[0].xyz);
    vec4 eye=mv[3];
    eye.xy+=position.xy*extent*vec2(4.1,4.9);
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`
   varying vec2 st;varying float seed;
   uniform sampler2D noiseTex;uniform float time;
   void main(){
    vec3 n=texture2D(noiseTex,st*.31+seed*.57+vec2(.019,-.094)*time).rgb;
    float d=length(st)*2.;
    float f=smoothstep(1.,0.,d);
    float wisp=.38*n.r+.30*n.g+.14;
    vec3 smokeCol=mix(vec3(.38,.36,.33),vec3(.56,.54,.50),clamp(n.b*.8+st.y+.3,0.,1.));
    gl_FragColor=vec4(smokeCol,f*f*wisp*.62);
   }`
 })
 return new T.InstancedMesh(new T.PlaneGeometry(1,1),mat,28)
}

// 在建筑局部坐标系内绘制石拱门洞
function addArchDoor(w,angle,rad,yBase,doorW,doorH,steps=true){
 const sa=sin(angle),ca=cos(angle)
 const n=[sa,0,ca],u=[ca,0,-sa]
 const pt=(lx,ly,lz)=>add(add(mul(n,rad+lz),u,lx),Y,yBase+ly)
 // 石门框与深陷木门板
 const dw=doorW*.5
 for(const s of [-1,1]){
  w.rod(pt(s*(dw+.0022),-.003,.001),pt(s*(dw+.0022),doorH*.64,.001),.0036,.0034,4,'#837a69','#746b5c')
 }
 // 放射状石拱券与拱心石
 const archR=dw+.001,cy=doorH*.64,segs=7
 for(let i=0;i<segs;i++){
  const t0=PI*i/segs,t1=PI*(i+1)/segs
  const hi=i===3?archR+.0062:archR+.0048
  const p0=pt(cos(t0)*archR,cy+sin(t0)*archR,.0035)
  const p1=pt(cos(t1)*archR,cy+sin(t1)*archR,.0035)
  const p2=pt(cos(t1)*hi,cy+sin(t1)*hi,.0035)
  const p3=pt(cos(t0)*hi,cy+sin(t0)*hi,.0035)
  const b2=pt(cos(t1)*hi,cy+sin(t1)*hi,-.003)
  const b3=pt(cos(t0)*hi,cy+sin(t0)*hi,-.003)
  const vc=col('#968b76',.84+.18*(i%2))
  w.quad(p0,p1,p2,p3,n,vc)
  w.quad(p3,p2,b2,b3,Y,vc.clone().multiplyScalar(.78))
  w.tri(pt(0,cy,-.001),pt(cos(t0)*archR,cy+sin(t0)*archR,-.001),pt(cos(t1)*archR,cy+sin(t1)*archR,-.001),n,'#33261d')
 }
 // 厚重橡木门板与铁箍
 const plankN=4
 for(let i=0;i<plankN;i++){
  const lx=-dw+(i+.5)*doorW/plankN
  const hh=doorH*(.64+.28*(1-abs(lx/dw)))
  w.rod(pt(lx,0,-.0005),pt(lx,hh,-.0005),doorW/(plankN*1.75),doorW/(plankN*1.75),4,i%2?'#4f3928':'#453222',i%2?'#443121':'#3d2b1d')
 }
 for(const hy of [doorH*.2,doorH*.48]){
  w.rod(pt(-dw+.001,hy,.0018),pt(dw-.001,hy,.0018),.0009,.0009,4,'#2b2623','#2b2623')
 }
 // 下沉式石阶，稳妥接地
 if(steps){
  w.rod(pt(-dw-.005,-.0035,.005),pt(dw+.005,-.0035,.005),.005,.005,4,'#6d6659','#665f53')
  w.rod(pt(-dw-.007,-.006,.011),pt(dw+.007,-.006,.011),.0045,.0045,4,'#5e5a4e','#575347')
 }
}

// 凹陷窄石窗：微弱暖琥珀灯火（#c9883a 触发 atlas 柔和自发光而不刺眼）
function addSlitWindow(w,angle,rad,yCenter,winW,winH,lit=true){
 const sa=sin(angle),ca=cos(angle)
 const n=[sa,0,ca],u=[ca,0,-sa]
 const pt=(lx,ly,lz)=>add(add(mul(n,rad+lz),u,lx),Y,yCenter+ly)
 const hw=winW*.5,hh=winH*.5
 // 窗台石与过梁
 w.rod(pt(-hw-.0032,-hh-.0016,.0018),pt(hw+.0032,-hh-.0016,.0018),.0024,.0024,4,'#8f8470','#817663')
 w.rod(pt(-hw-.0036,hh+.0018,.0014),pt(hw+.0036,hh+.0018,.0014),.0024,.0024,4,'#6e6658','#665e50')
 // 两侧深色石框
 for(const s of [-1,1]){
  w.rod(pt(s*(hw+.0018),-hh,.0012),pt(s*(hw+.0018),hh,.0012),.0016,.0016,4,'#5c5449','#51493f')
 }
 // 凹陷暗框与暖黄灯窗玻璃（#dc9036 稳定触发 atlas.js wIsWindow 柔和自发光）
 const glass=lit?'#dc9036':'#34302a'
 w.quad(pt(-hw,-hh,-.0006),pt(hw,-hh,-.0006),pt(hw,hh,-.0006),pt(-hw,hh,-.0006),n,'#241d17')
 w.quad(pt(-hw*.72,-hh*.82,.0005),pt(hw*.72,-hh*.82,.0005),pt(hw*.72,hh*.82,.0005),pt(-hw*.72,hh*.82,.0005),n,glass)
 // 细木窗棂十字分格
 w.rod(pt(0,-hh,.0011),pt(0,hh,.0011),.0005,.0005,4,'#33281f','#33281f')
 w.rod(pt(-hw,0,.0011),pt(hw,0,.0011),.0005,.0005,4,'#33281f','#33281f')
}

// 后期聚落核心建筑：风车塔（n===3）与观星台（n===5，完全包裹旧小屋）
export function keep(b,observatory=false){
 const r=rng(observatory?41203:27991)
 const w=makeWriter(b,1)
 const stoneTones=['#847b6a','#756d5f','#8f8472','#686257','#7e776b','#968a77','#5f5b51']
 const mossBase='#4a4c40'

 if(!observatory){
  // ===== 海湾石砌风车塔（锚点在 (.124,.115,1.009,-.12)，转轴在局部 ≈ (0.0073,0.135,0.0606)） =====
  b.shadow(.168,.154)
  // 1. 深埋八角阶梯石基座（向下延伸至 -.022 抵御斜坡悬空）
  w.frustum(-.022,.007,.060,.055,8,PI/8,mossBase,'#5c584c',true,true)
  w.frustum(.006,.020,.054,.050,12,0,'#5d574c','#6d6558',true,false)
  // 基座外缘压地碎石
  for(let i=0;i<4;i++){
   const a=-PI*.52+(i-1.5)*.72+.18*r()
   flatStone(w,r,sin(a)*.058,.001,cos(a)*.058,.010+.005*r(),.0055,.008,a,.1,-.08,stoneTones[i%stoneTones.length])
  }

  // 2. 略带收分（batter）的十二棱错缝毛石塔身，前侧半径严格控制 <= .048 以留出风车叶轮净空
  const segs=12,rows=9,baseR=.0485,topR=.0365,h0=.018,h1=.124
  for(let j=0;j<rows;j++){
   const t0=j/rows,t1=(j+1)/rows
   const r0=baseR+(topR-baseR)*t0,r1=baseR+(topR-baseR)*t1
   const y0=h0+(h1-h0)*t0,y1=h0+(h1-h0)*t1
   const phase=(j%2)*.5*TAU/segs
   for(let i=0;i<segs;i++){
    const a0=phase+TAU*i/segs,a1=phase+TAU*(i+1)/segs
    const am=(a0+a1)*.5,n=[sin(am),0,cos(am)]
    const depth=.0006+.0014*r()
    const rr0=r0+depth,rr1=r1+depth
    const p0=[sin(a0)*rr0,y0,cos(a0)*rr0]
    const p1=[sin(a1)*rr0,y0,cos(a1)*rr0]
    const p2=[sin(a1)*rr1,y1-.0006,cos(a1)*rr1]
    const p3=[sin(a0)*rr1,y1-.0006,cos(a0)*rr1]
    const shade=(j===0?.68:j===rows-1?.86:1)*(.86+.24*r())
    const sc=col(stoneTones[floor(r()*stoneTones.length)],shade)
    w.quad(p0,p1,p2,p3,n,sc)
    // 顶部微凸石沿以显现错缝厚度
    const b2=[sin(a1)*r1,y1,cos(a1)*r1],b3=[sin(a0)*r1,y1,cos(a0)*r1]
    w.quad(p3,p2,b2,b3,Y,sc.clone().multiplyScalar(.76))
   }
  }
  // 实心暗色内胆防漏光
  w.frustum(.016,.126,.042,.034,12,0,'#3f3a32','#353029',true,false)

  // 石质腰线、侧面外挑观测走道护栏（严格避开 +Z 扇叶扫掠区）与挑出式檐口托臂圈
  w.frustum(.058,.065,.0468,.0462,12,0,'#5d5649','#7c7260',true,true)
  for(let i=0;i<10;i++){
   // 仅在后半圈与两侧（|sin(a)|>.48 || cos(a)<.25）布设细石托臂与古铜栏杆
   const a=PI*.42+i*(PI*1.16)/9
   if(cos(a)>.35)continue
   const gx=sin(a),gz=cos(a)
   w.rod([gx*.042,.057,gz*.042],[gx*.053,.063,gz*.053],.0022,.0026,4,'#60584b','#7b705e')
   w.rod([gx*.052,.063,gz*.052],[gx*.052,.072,gz*.052],.0012,.0012,4,'#8c6b39','#b08b4c')
   if(i<9){
    const a2=PI*.42+(i+1)*(PI*1.16)/9
    if(cos(a2)<=.35)w.rod([gx*.052,.071,gz*.052],[sin(a2)*.052,.071,cos(a2)*.052],.0010,.0010,4,'#856638','#a6834b')
   }
  }
  w.frustum(.118,.124,.0395,.0435,12,0,'#5d5548','#736958',true,true)
  for(let i=0;i<12;i++){
   const a=TAU*i/12
   w.rod([sin(a)*.036,.113,cos(a)*.036],[sin(a)*.0425,.120,cos(a)*.0425],.0028,.0034,4,'#60584b','#7b705e')
  }
  // 古铜箍带（紧扣石塔上部防转帽开裂）
  w.frustum(.124,.128,.0438,.0438,16,0,'#7b6036','#967542',true,true)

  // 3. 主拱门开在朝向村落的 -X 侧，避开正面旋转的帆翼
  addArchDoor(w,-PI*.5,.0465,.018,.019,.036,true)
  // 门外雨棚小木檐与古铜壁灯
  w.rod([-.046,.057,-.014],[-.046,.057,.014],.0022,.0022,4,'#4a3728','#4a3728')
  w.quad([-.045,.058,-.014],[-.056,.051,-.014],[-.056,.051,.014],[-.045,.058,.014],[-.5,.85,0],'#424d4c')
  w.rod([-.047,.044,.014],[-.054,.044,.014],.0010,.0010,4,'#2d2723','#2d2723')
  w.block('#8e6e3c',-.054,.041,.014,.0042,.0018,.0042)
  w.block('#dc9036',-.054,.0375,.014,.0032,.0055,.0032)
  w.block('#3b3022',-.054,.034,.014,.0046,.0015,.0046)
  // 门旁生活道具：两袋面粉与两只铁箍橡木桶
  w.rod([-.053,.002,.019],[-.051,.017,.018],.0058,.0052,8,'#6a4d34','#573e28')
  w.rod([-.052,.006,.019],[-.0515,.008,.0185],.0061,.0061,8,'#2c2724','#2c2724')
  w.rod([-.052,.013,.0185],[-.0515,.015,.018],.0059,.0059,8,'#2c2724','#2c2724')
  w.frustum(.000,.011,.0052,.0034,7,.3,'#9e8c6a','#b19e7a',true,true,-.049,-.017)
  w.frustum(.000,.0085,.0046,.0028,7,1.2,'#8f7e5f','#a3906c',true,true,-.054,-.012)
  w.frustum(.000,.0075,.0042,.0026,7,2.1,'#968464','#a99775',true,true,-.048,-.024)

  // 各向深凹石窗（正面 +Z 位于轮毂之下与侧面，留足净空）
  addSlitWindow(w,0,.042,.047,.009,.015,true)
  addSlitWindow(w,0,.039,.088,.0085,.0135,true)
  addSlitWindow(w,PI*.5,.040,.083,.009,.014,true)
  addSlitWindow(w,-PI*.5,.039,.088,.009,.014,true)
  addSlitWindow(w,PI,.042,.050,.009,.015,false)
  addSlitWindow(w,PI,.039,.088,.0085,.0135,true)

  // 4. 风化深松青石板瓦尖帽顶（boat/ogee cap），前侧严格收束在 z <= .048 以免扫掠叶轮穿模
  const capSlate=['#3c4948','#4a5654','#323d3d','#525e59']
  const capTiers=[
   [.126,.138,.0435,.0415],
   [.138,.152,.0415,.0360],
   [.152,.166,.0360,.0265],
   [.166,.178,.0265,.0145],
   [.178,.189,.0145,.0042]
  ]
  for(let t=0;t<capTiers.length;t++){
   const [y0,y1,r0,r1]=capTiers[t]
   for(let i=0;i<12;i++){
    const a0=TAU*i/12,a1=TAU*(i+1)/12,am=(a0+a1)*.5
    const sc=col(capSlate[(i+t)%capSlate.length],.90+.18*r())
    const e0=t===0?.002:0
    w.quad(
     [sin(a0)*(r0+e0),y0,cos(a0)*(r0+e0)],
     [sin(a1)*(r0+e0),y0,cos(a1)*(r0+e0)],
     [sin(a1)*r1,y1,cos(a1)*r1],
     [sin(a0)*r1,y1,cos(a0)*r1],
     [sin(am),.48,cos(am)],sc
    )
   }
  }
  // 橡木帽顶脊肋与古铜宝顶
  for(let i=0;i<4;i++){
   const a=PI*.25+i*PI*.5
   w.rod([sin(a)*.042,.127,cos(a)*.042],[sin(a)*.012,.180,cos(a)*.012],.0016,.0012,4,'#4f3a29','#3f2d20')
  }
  w.rod([0,.188,0],[0,.206,0],.0028,.0011,6,'#9f7d47','#b89352')
  w.frustum(.202,.213,.0052,.0008,6,0,'#b08b4c','#c09854',false,true)

  // 5. 严格对齐 land.js 帆翼转轴局部坐标 (0.0073, 0.135, 0.0606) 的木质轴屋与青铜轴套
  w.rod([.003,.135,.030],[.0068,.135,.051],.0145,.0115,8,'#5b4431','#483525')
  w.rod([.0058,.135,.046],[.0072,.135,.0585],.0076,.0062,8,'#85673a','#a6834b')
  // 轴屋上方防雨挑檐
  w.quad([-.009,.149,.036],[.019,.149,.036],[.017,.146,.053],[-.007,.146,.053],[0,.95,.3],'#3b4847')

  // 6. 标志性尾舵长杆与斜撑（稳固落入后方石砌尾舵滑轨墩，绝不悬空）
  w.rod([0,.135,-.037],[0,.018,-.072],.0036,.0028,5,'#57412f','#473526')
  w.rod([-.017,.133,-.033],[0,.048,-.062],.0021,.0018,4,'#4e3a2a','#3f2f22')
  w.rod([.017,.133,-.033],[0,.048,-.062],.0021,.0018,4,'#4e3a2a','#3f2f22')
  w.rod([-.013,.017,-.072],[.013,.017,-.072],.0024,.0024,4,'#3f2f22','#3f2f22')
  w.frustum(-.018,.014,.010,.0075,8,0,'#4e4c41','#6d6558',true,true,0,-.072)
  w.rod([0,.018,-.072],[0,-.006,-.072],.0028,.0036,6,'#5c564a','#4c483e')
  return
 }

 // ===== 海岸观星台（n===5，锚点在 (-.34,.57,1.009)，实体底座完全吞没原 0 阶小屋） =====
 b.shadow(.22,.20)
 // 1. 宽大十六棱阶梯石台（r=.072 向下埋至 -.022，确保 100% 包裹旧小屋且贴合山坡）
 w.frustum(-.022,.008,.075,.070,16,0,mossBase,'#5b564a',true,true)
 w.frustum(.007,.022,.067,.064,16,PI/16,'#676053','#7b7262',true,false)
 // 入口朝向东南侧篝火广场（yaw=62° ≈ 1.08rad），彻底避开南侧 h1(-.32,.45) 与东侧 h2(-.15,.55)
 const doorA=1.08,dSin=sin(doorA),dCos=cos(doorA),uX=dCos,uZ=-dSin
 const dPt=(lx,ly,lz)=>[dSin*lz+uX*lx,ly,dCos*lz+uZ*lx]
 for(let i=0;i<3;i++){
  const sy=-.005+i*.0082,sz=.081-i*.0075,sw=.034-i*.003
  w.rod(dPt(-sw*.5,sy,sz),dPt(sw*.5,sy,sz),.0056,.0056,4,'#857b69','#746b5b')
 }
 // 台阶两侧石墩、古铜帽与底座日晷石柱
 for(const s of [-1,1]){
  const p0=dPt(s*.023,.002,.079)
  w.frustum(-.010,.032,.0052,.0042,6,doorA,'#72695b','#897f6c',true,true,p0[0],p0[2])
  w.frustum(.032,.039,.0046,.0012,6,doorA,'#9f7d47','#b89352',false,true,p0[0],p0[2])
  const fs=dPt(s*.046,.001,.058)
  flatStone(w,r,fs[0],fs[1],fs[2],.011,.005,.009,doorA+s*.4,.08,-.05,stoneTones[floor(r()*stoneTones.length)])
 }

 // 2. 下层厚重石砌塔身（r=.061 收分至 .056，8 根壁柱扶壁塑造史诗厚重感）
 const dSegs=16,dRows=6,dy0=.021,dy1=.112
 for(let j=0;j<dRows;j++){
  const t0=j/dRows,t1=(j+1)/dRows
  const r0=.061-.005*t0,r1=.061-.005*t1
  const y0=dy0+(dy1-dy0)*t0,y1=dy0+(dy1-dy0)*t1
  const phase=(j%2)*.5*TAU/dSegs
  for(let i=0;i<dSegs;i++){
   const a0=phase+TAU*i/dSegs,a1=phase+TAU*(i+1)/dSegs,am=(a0+a1)*.5
   const depth=.0006+.0014*r()
   const sc=col(stoneTones[floor(r()*stoneTones.length)],(j===0?.70:1)*(.86+.24*r()))
   w.quad(
    [sin(a0)*(r0+depth),y0,cos(a0)*(r0+depth)],
    [sin(a1)*(r0+depth),y0,cos(a1)*(r0+depth)],
    [sin(a1)*(r1+depth),y1-.0006,cos(a1)*(r1+depth)],
    [sin(a0)*(r1+depth),y1-.0006,cos(a0)*(r1+depth)],
    [sin(am),0,cos(am)],sc
   )
  }
 }
 // 实体暗色内芯彻底遮蔽底层小屋
 w.frustum(.018,.168,.055,.046,16,0,'#3b352d','#2f2a24',true,false)

 // 8 道外凸梯级石砌扶壁壁柱、斜盖石与古铜箍环
 for(let i=0;i<8;i++){
  const a=doorA+TAU*(i+.5)/8
  w.rod([sin(a)*.0635,.018,cos(a)*.0635],[sin(a)*.0575,.110,cos(a)*.0575],.0072,.0052,4,'#736b5b','#928774')
  w.rod([sin(a)*.064,.058,cos(a)*.064],[sin(a)*.059,.063,cos(a)*.059],.0076,.0062,4,'#8c6b39','#aa874c')
  w.rod([sin(a)*.057,.108,cos(a)*.057],[sin(a)*.060,.114,cos(a)*.060],.0062,.0076,4,'#8f8470','#a0947e')
 }

 // 东南向庄重石拱大门与暗红织锦侧幡（面向村落广场）
 addArchDoor(w,doorA,.059,.022,.024,.048,false)
 const bn=[dSin,0,dCos]
 for(const s of [-1,1]){
  const bx=s*.0215
  w.quad(dPt(bx-.0032,.072,.064),dPt(bx+.0032,.072,.064),dPt(bx+.0028,.043,.065),dPt(bx-.0028,.043,.065),bn,'#742c24')
  w.tri(dPt(bx-.0028,.043,.065),dPt(bx+.0028,.043,.065),dPt(bx,.035,.0655),bn,'#5b211c')
  w.rod(dPt(bx-.004,.073,.0645),dPt(bx+.004,.073,.0645),.001,.001,4,'#a38046','#a38046')
 }
 // 下层四周暖光窄窗（避开门洞）
 for(let i=1;i<8;i++){
  const a=doorA+TAU*i/8
  addSlitWindow(w,a,.0595,.068,.009,.022,i%2===0||i===1||i===7)
 }

 // 3. 挑出式石廊地板与古铜护栏柱廊观测层（y = .112 .. .166）
 w.frustum(.109,.117,.058,.066,16,0,'#635b4e','#887d69',true,true)
 w.frustum(.117,.126,.065,.065,16,0,'#766d5c','#857b68',true,false)
 // 古铜环栏与细小立杆
 w.frustum(.126,.129,.0645,.0645,16,0,'#8f703f','#aa874c',true,true)
 for(let i=0;i<16;i++){
  const a=TAU*i/16
  w.rod([sin(a)*.0615,.110,cos(a)*.0615],[sin(a)*.065,.116,cos(a)*.065],.0022,.0028,4,'#60584b','#7b705e')
 }

 // 12 根细长石柱围合成透空拱廊，增强双目 VR 空间层次
 const colN=12
 for(let i=0;i<colN;i++){
  const a=TAU*i/colN
  const cx=sin(a)*.060,cz=cos(a)*.060
  w.frustum(.126,.158,.0042,.0034,6,a,'#968b76','#8a7f6c',true,true,cx,cz)
  w.frustum(.156,.163,.0050,.0060,6,a,'#a39782','#8f8470',true,true,cx,cz)
  // 内侧对应壁面暖灯窄窗
  if(i%2===0)addSlitWindow(w,a+TAU/(colN*2),.0475,.142,.0095,.020,true)
 }

 // 4. 上层鼓座、齿饰与铭文青铜赤道环（y = .163 .. .194）
 w.frustum(.163,.173,.061,.058,16,0,'#6e6658','#8c816e',true,true)
 for(let i=0;i<16;i++){
  const a=TAU*i/16
  w.rod([sin(a)*.0585,.173,cos(a)*.0585],[sin(a)*.0585,.177,cos(a)*.0585],.0038,.0038,4,'#9a8f7a','#877d69')
 }
 w.frustum(.177,.191,.0565,.0555,16,0,'#5d574c','#6d6558',true,false)
 w.frustum(.191,.197,.0582,.0572,16,0,'#8f703e','#b38e50',true,true)

 // 5. 铜绿斑驳半球观星穹顶 + 古铜经线肋 + 开启的观测天窗与斜伸黄铜望远镜
 const patina=['#274645','#325552','#203938','#3d615b']
 const domeSeg=16,domeRings=6,domeR=.0555,domeY=.196,domeH=.062
 const slitIdx=2 // 在一侧留出观星天窗狭槽
 for(let j=0;j<domeRings;j++){
  const p0=(j/domeRings)*(PI*.5),p1=((j+1)/domeRings)*(PI*.5)
  const rr0=cos(p0)*domeR,rr1=cos(p1)*domeR
  const y0=domeY+sin(p0)*domeH,y1=domeY+sin(p1)*domeH
  for(let i=0;i<domeSeg;i++){
   if(i===slitIdx&&j>=1&&j<=4)continue // 观测狭槽留白
   const a0=TAU*i/domeSeg,a1=TAU*(i+1)/domeSeg,am=(a0+a1)*.5,pm=(p0+p1)*.5
   const sc=col(patina[(i+j)%patina.length],.90+.18*r())
   const n=[sin(am)*cos(pm),sin(pm),cos(am)*cos(pm)]
   w.quad(
    [sin(a0)*rr0,y0,cos(a0)*rr0],
    [sin(a1)*rr0,y0,cos(a1)*rr0],
    [sin(a1)*rr1,y1,cos(a1)*rr1],
    [sin(a0)*rr1,y1,cos(a0)*rr1],
    n,sc
   )
  }
 }
 // 穹顶内暗室封底与天窗古铜滑门框
 w.frustum(domeY-.004,domeY+.042,.047,.032,12,0,'#1e2323','#161b1c',true,false)
 const slitA=TAU*(slitIdx+.5)/domeSeg
 const sa=sin(slitA),ca=cos(slitA)
 // 狭槽两侧黄铜滑轨肋条
 for(const edge of [slitIdx,slitIdx+1]){
  const ea=TAU*edge/domeSeg
  for(let j=0;j<domeRings;j++){
   const p0=(j/domeRings)*(PI*.5),p1=((j+1)/domeRings)*(PI*.5)
   w.rod(
    [sin(ea)*cos(p0)*(domeR+.0014),domeY+sin(p0)*domeH,cos(ea)*cos(p0)*(domeR+.0014)],
    [sin(ea)*cos(p1)*(domeR+.0014),domeY+sin(p1)*domeH,cos(ea)*cos(p1)*(domeR+.0014)],
    .0018,.0016,4,'#9e7c44','#b89352'
   )
  }
 }
 // 伸出天窗的古铜折光望远镜镜筒（仰角约 38°）
 const scopeBase=[sa*.016,domeY+.018,ca*.016]
 const scopeMid=[sa*.052,domeY+.046,ca*.052]
 const scopeTip=[sa*.076,domeY+.065,ca*.076]
 w.rod(scopeBase,scopeMid,.0064,.0052,8,'#7c5f31','#a6834b')
 w.rod(scopeMid,scopeTip,.0055,.0068,8,'#9f7d47','#c19854')
 w.rod([sa*.075,domeY+.064,ca*.075],[sa*.0775,domeY+.066,ca*.0775],.0073,.0073,8,'#3a2e1d','#3a2e1d')

 // 10 条古铜经线拱肋
 for(let i=0;i<10;i++){
  const a=TAU*i/10
  for(let j=0;j<domeRings;j++){
   const p0=(j/domeRings)*(PI*.5),p1=((j+1)/domeRings)*(PI*.5)
   w.rod(
    [sin(a)*cos(p0)*(domeR+.0012),domeY+sin(p0)*domeH,cos(a)*cos(p0)*(domeR+.0012)],
    [sin(a)*cos(p1)*(domeR+.0012),domeY+sin(p1)*domeH,cos(a)*cos(p1)*(domeR+.0012)],
    .0015,.0013,4,'#967540','#b38e50'
   )
  }
 }

 // 6. 穹顶冠座与古铜浑天星仪尖顶（克制古金，不刺眼）
 const spireY=domeY+domeH
 w.frustum(spireY-.004,spireY+.008,.017,.012,10,0,'#8c6b39','#b38e50',true,true)
 w.rod([0,spireY+.006,0],[0,spireY+.062,0],.0022,.0012,6,'#9a7841','#b89352')
 // 两圈倾角浑仪铜环
 const ringY=spireY+.036,ringR=.017,ringSegs=16
 for(let h=0;h<2;h++){
  const tilt=h===0?.42:-.58,rot=h===0?.35:1.62
  const cr=cos(rot),sr=sin(rot),ct=cos(tilt),st=sin(tilt)
  const pts=[]
  for(let k=0;k<ringSegs;k++){
   const a=TAU*k/ringSegs
   const x0=cos(a)*ringR,y0=sin(a)*ringR
   const y1=y0*ct,z1=y0*st
   pts.push([x0*cr+z1*sr,ringY+y1,-x0*sr+z1*cr])
  }
  for(let k=0;k<ringSegs;k++)w.rod(pts[k],pts[(k+1)%ringSegs],.0012,.0012,4,'#9f7d47','#b89352',false,false)
 }
 // 水平赤道环与克制古金星冠
 const eqPts=[]
 for(let k=0;k<ringSegs;k++){
  const a=TAU*k/ringSegs
  eqPts.push([cos(a)*(ringR+.002),ringY,sin(a)*(ringR+.002)])
 }
 for(let k=0;k<ringSegs;k++)w.rod(eqPts[k],eqPts[(k+1)%ringSegs],.0011,.0011,4,'#876838','#9f7d47',false,false)
 w.frustum(spireY+.056,spireY+.068,.0065,.0008,4,0,'#bf964f','#b08846',false,true)
 w.frustum(spireY+.048,spireY+.056,.0008,.0065,4,0,'#9c763b','#bf964f',true,false)
}
