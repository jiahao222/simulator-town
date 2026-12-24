import * as T from 'three';

// All geometry is baked directly into the caller's non-indexed, linear-colour batch.
// Local +Y is the normal to the island. Each anchor has a stable, independent seed.
const {sin,cos,abs,min,max,sqrt,floor,pow,tanh,PI}=Math,turn=2*PI;
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
const sat=x=>max(0,min(1,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const V=T.Vector3;
function paint(hex){return new T.Color(hex)}
function palette(...colors){return colors.map(paint)}

// Grounded dark-fantasy palettes: deep pine shadow, weathered bark, muted moss,
// antique bronze and burnt russet. Autumn tones stay safely below atlas.js
// weathered() emissive cutoff (linear r>0.57 && g>0.19 && b<0.134).
const bark=palette('#332520','#563f30','#7c5e42','#937756');
const fir=[
 palette('#0d221f','#1c4338','#3e664d','#738d5f'),
 palette('#102628','#204a46','#497062','#7e967a'),
 palette('#0c211d','#1a3d32','#395e49','#6b835c'),
 palette('#14271d','#294b35','#58744a','#8a955f'),
 palette('#2e1b14','#57301d','#7f4d27','#9f773c')
];
const oak=[
 palette('#192e24','#325032','#587542','#88965c'),
 palette('#1f2f22','#3d5436','#63794a','#909864'),
 palette('#162c28','#2e4f42','#5a7665','#879c80'),
 palette('#2e1915','#5b281b','#813f22','#a66a32'),
 palette('#2c2217','#583d20','#7f5d2a','#a27e3d')
];
// Geological mountain palettes: [moss/foot, dark crevice, weathered stone, mid ridge, pale ledge, cool cliff]
const stoneRanges=[
 palette('#2d3832','#3b4340','#5e6462','#7e7f78','#9a9588','#4d5b63'), // Alpine slate / old stone
 palette('#363129','#473d32','#6b5b49','#8a745f','#a68e73','#55504c'), // Ochre ironstone
 palette('#26322b','#344037','#4f594f','#6c7268','#878a7f','#425053'), // Mossy coastal basalt
 palette('#32342f','#44423a','#666157','#857f72','#a19988','#5b646a')  // Bronze-grey dolomite
];
const snowShadow=paint('#899cae');
const snowMid=paint('#c4cfd4');
const snowWarm=paint('#dfdbd0');
const snowPeak=paint('#ece8de');

const keySun=new V(.55,.72,.42).normalize();
const _cTmp=new T.Color(),_cTmp2=new T.Color(),_cTmp3=new T.Color();
// 村庄中心参考点（与 land.js 的 coord(-.15,.42) 一致），用于无接口变更的距离分级 LOD
const _vcx=sin(-.15)*cos(.42),_vcy=sin(.42),_vcz=cos(-.15)*cos(.42);
function villageDist(b){
 const e=b.anchor.elements;
 const dx=e[12]-_vcx,dy=e[13]-_vcy,dz=e[14]-_vcz;
 return sqrt(dx*dx+dy*dy+dz*dz);
}

function work(b,s,kind){
 const m=b.anchor.elements,p=b.p,c=b.c;
 let seed=kind;
 for(let i of [12,13,14,0,9])seed=Math.imul(seed^Math.round(m[i]*103331),0x45d9f3b);
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 function point(x,y,z,color,light=1){
  return [m[12]+s*(m[0]*x+m[4]*y+m[8]*z),
          m[13]+s*(m[1]*x+m[5]*y+m[9]*z),
          m[14]+s*(m[2]*x+m[6]*y+m[10]*z),
          color.r*light,color.g*light,color.b*light]
 }
 function pointRGB(x,y,z,r,g,bl){
  return [m[12]+s*(m[0]*x+m[4]*y+m[8]*z),
          m[13]+s*(m[1]*x+m[5]*y+m[9]*z),
          m[14]+s*(m[2]*x+m[6]*y+m[10]*z),r,g,bl]
 }
 function tri(a,d,e,gain=1){
  p.push(a[0],a[1],a[2],d[0],d[1],d[2],e[0],e[1],e[2]);
  c.push(a[3]*gain,a[4]*gain,a[5]*gain,d[3]*gain,d[4]*gain,d[5]*gain,e[3]*gain,e[4]*gain,e[5]*gain)
 }
 // Tapered branch/trunk cylinder with safe orthonormal basis and outward CCW winding.
 function stem(start,end,ra,rb,n=4,lightA=.78,lightB=1,mossTint=0){
  const axis=end.clone().sub(start);
  const len=axis.length();
  if(len<1e-6)return;
  axis.divideScalar(len);
  const ref=abs(axis.y)<.9?new V(0,1,0):new V(1,0,0);
  const u=new V().crossVectors(ref,axis).normalize();
  const v=new V().crossVectors(axis,u).normalize();
  let a,d,first,top;
  const phase=random()*turn;
  for(let i=0;i<=n;i++){
   let l,h;
   if(i===n){l=first;h=top}
   else{
    const zz=phase+turn*i/n,dx=cos(zz),dz=sin(zz);
    const x=u.x*dx+v.x*dz,y=u.y*dx+v.y*dz,z=u.z*dx+v.z*dz;
    const sun=.76+.30*sat(x*keySun.x+y*keySun.y+z*keySun.z+.25);
    const wood=_cTmp.copy(bark[(i+floor(random()*2))%3]);
    if(mossTint>0&&y>-.15)wood.lerp(fir[0][1],mossTint*sat(y+.35));
    const mix=sun*(.86+.22*random());
    l=point(start.x+x*ra,start.y+y*ra,start.z+z*ra,wood,mix*lightA);
    h=point(end.x+x*rb,end.y+y*rb,end.z+z*rb,wood,mix*lightB);
    if(!i){first=l;top=h}
   }
   if(i){tri(a,l,d);tri(l,h,d)}
   a=l;d=h
  }
 }
 // Short, broad, double-sided cupped leaf blade / conifer tuft pad (4 tris total).
 // All basis vectors are strictly unit-normalized to prevent runaway scaling spikes.
 function leafPad(ox,oy,oz,dirX,dirY,dirZ,len,halfW,thickness,roll,cBase,cTip,gain,underGain=.64){
  const safeLen=min(.096,max(.014,len));
  const fLen=sqrt(dirX*dirX+dirY*dirY+dirZ*dirZ);
  let nx=0,ny=1,nz=0;
  if(fLen>1e-6){nx=dirX/fLen;ny=dirY/fLen;nz=dirZ/fLen}
  const fx=nx*safeLen,fy=ny*safeLen,fz=nz*safeLen;
  // Side vector = unit perpendicular to normalized forward and local +Y
  const shLen=sqrt(nx*nx+nz*nz);
  let sx=1,sy=0,sz=0;
  if(shLen>1e-4){sx=-nz/shLen;sz=nx/shLen}
  // Up vector = side × forward (already unit length since side ⟂ forward)
  const ux=sy*nz-sz*ny,uy=sz*nx-sx*nz,uz=sx*ny-sy*nx;
  const cr=cos(roll),sr=sin(roll);
  const rx=sx*cr+ux*sr,ry=sy*cr+uy*sr,rz=sz*cr+uz*sr;
  const vx=ux*cr-sx*sr,vy=uy*cr-sy*sr,vz=uz*cr-sz*sr;

  const w=min(.068,max(.008,halfW));
  const tk=min(.042,max(.004,thickness));
  // Broad cupped mid-section (rounded tip bias)
  const mx=ox+fx*.54,my=oy+fy*.54,mz=oz+fz*.54;
  const pBase=point(ox,oy,oz,cBase,gain*.86);
  const pTip=point(ox+fx-vx*tk*.35,oy+fy-vy*tk*.35,oz+fz-vz*tk*.35,cTip,gain*1.05);
  const pL=point(mx+rx*w-vx*tk*.55,my+ry*w-vy*tk*.55,mz+rz*w-vz*tk*.55,cBase,gain*.95);
  const pR=point(mx-rx*w-vx*tk*.55,my-ry*w-vy*tk*.55,mz-rz*w-vz*tk*.55,cBase,gain*.90);
  const topB=point(ox+vx*tk*.28,oy+vy*tk*.28,oz+vz*tk*.28,cBase,gain*.92);
  const topT=point(ox+fx+vx*tk*.10,oy+fy+vy*tk*.10,oz+fz+vz*tk*.10,cTip,gain*1.06);
  // Top arched faces
  tri(topB,pL,topT);
  tri(topB,topT,pR);
  // Shaded underside faces
  tri(pBase,pTip,pL,underGain);
  tri(pBase,pR,pTip,underGain*.94);
 }
 // Rounded ruffled 3D broadleaf micro-cluster (12 tris total): compact oblate
 // faceted leaf cushion with broken serrated rim and clear thickness (never a spike!).
 function leafTuft(cx,cy,cz,rx,ry,rz,cDark,cMid,cTip,gain,rot0){
  const n=6;
  const crx=min(.052,rx),cry=min(.046,ry),crz=min(.052,rz);
  const top=point(cx+crx*.10,min(.995,cy+cry),cz-crz*.10,cTip,gain*1.04);
  const bot=point(cx,max(.18,cy-cry*.82),cz,cDark,gain*.64);
  const rim=[];
  for(let k=0;k<n;k++){
   const a=rot0+turn*k/n+(random()-.5)*.28;
   const wr=.78+.22*random();
   const hy=(random()-.42)*.48;
   const cc=k%2?cMid:cDark;
   const shade=.80+.28*sat(cos(a)*keySun.x+sin(a)*keySun.z+.32);
   rim.push(point(
    cx+cos(a)*crx*wr,
    min(.992,max(.16,cy+cry*hy)),
    cz+sin(a)*crz*wr,
    cc,gain*shade
   ));
  }
  for(let k=0;k<n;k++){
   const j=(k+1)%n;
   tri(top,rim[j],rim[k]);
   tri(bot,rim[k],rim[j],.70);
  }
 }
 return {random,point,pointRGB,tri,stem,leafPad,leafTuft}
}

// Layered alpine conifer strictly matching island scale:
// total height ~1.0*s, horizontal width <= 0.68*s, short overlapping drooping
// needle pads (<=0.095*s) arranged along curved whorls — zero spiky hedgehog rays.
export function pine(b,s){
 const dist=villageDist(b);
 const {random:r,stem,leafPad,point,tri}=work(b,s,18127);
 const isLarch=r()<.088;
 const leaf=fir[isLarch?4:floor(4*r())];
 const lean=(r()-.5)*.11,bend=(r()-.5)*.085,tip=(r()-.5)*.10;
 const phaseA=r()*turn,phaseB=r()*turn;
 const trunk=y=>new V(
  y*lean+y*y*tip+.012*sin(y*6.8+phaseA),
  y,
  bend*y+.014*sin(5.2*y+phaseB)
 );
 // Keep crown strictly compact (old width was ~0.24..0.34, total diameter ~0.55..0.59*s)
 const maxRadius=.175+r()*.052;
 const base=.155+r()*.105;
 const bright=.90+r()*.24;
 const tierFreq=4.0+r()*1.6;
 const windDir=r()*turn;
 b.shadow?.(s*maxRadius*2.3,s*maxRadius*2.05);

 // 远侧低面分枝松木（非卡通圆锥）：锯齿错落的多层下垂枝裙 + 不规则树干 + 碎梢顶冠
 if(dist>=1.28){
  stem(trunk(-.044),trunk(.45),.033,.017,3,.70,.90,.28);
  stem(trunk(.435),trunk(.94),.017,.004,3,.88,1.02,0);
  const tiers=s>=.095?5:4;
  const rot0=r()*turn;
  for(let tIdx=0;tIdx<tiers;tIdx++){
   const t=tIdx/(tiers-.4);
   const y=min(.86,base+(.83-base)*t);
   const ax=trunk(y);
   const outerR=min(.225,maxRadius*(.36+.74*pow(1-t,.80))*(.88+.22*r()));
   const drop=outerR*lerp(.44,.18,t);
   const segs=6;
   const cCore=t>.55?leaf[1]:leaf[0];
   const cMid=t>.62?leaf[2]:leaf[1];
   const cTip=t>.52&&r()<.6?leaf[3]:leaf[2];
   const g=bright*(.78+.20*t)*(.90+.16*r());
   const apex=point(ax.x,min(.96,ax.y+lerp(.13,.09,t)),ax.z,cMid,g*1.02);
   const rim=[];
   for(let k=0;k<segs;k++){
    const a=rot0+tIdx*1.18+turn*k/segs+(r()-.5)*.30;
    // 偶奇交错缺口形成写实分层枝桠剪影，打破圆锥边线
    const notch=k%2===0?(1.0+.14*r()):(.58+.22*r());
    const rad=outerR*notch*(1+.10*cos(a-windDir));
    const dy=-drop*(k%2===0?(1.0+.18*r()):(.45+.25*r()));
    const lit=.82+.24*sat(cos(a)*keySun.x+sin(a)*keySun.z+.36);
    rim.push(point(ax.x+cos(a)*rad,ax.y+dy,ax.z+sin(a)*rad,k%2===0?cTip:cMid,g*lit));
   }
   for(let k=0;k<segs;k++){
    const j=(k+1)%segs;
    tri(apex,rim[j],rim[k]);
   }
   // 极简暗色底面仅保留最下两层以防仰视穿帮
   if(tIdx<2){
    const bot=point(ax.x,ax.y+.012,ax.z,cCore,g*.52);
    for(let k=0;k<segs;k++)tri(bot,rim[k],rim[(k+1)%segs],.68);
   }
  }
  const topB=trunk(.86);
  const topApex=point(topB.x,min(.99,topB.y+.11),topB.z,leaf[3],bright*1.04);
  const topRim=[];
  for(let k=0;k<3;k++){
   const a=rot0+turn*k/3;
   topRim.push(point(topB.x+cos(a)*.044,topB.y-.012,topB.z+sin(a)*.044,leaf[1],bright*.90));
  }
  for(let k=0;k<3;k++)tri(topApex,topRim[(k+1)%3],topRim[k]);
  return;
 }

 // 中景精简松木：保留螺旋立体叶簇与弯干，适度精简每枝叶片数
 if(dist>=.88){
  const midCount=(s>=.10?12:10)+(r()<.4?1:0);
  stem(trunk(-.044),trunk(.44),.034,.018,4,.70,.90,.28);
  stem(trunk(.425),trunk(.95),.019,.004,3,.88,1.04,0);
  const rotation=r()*turn;
  const cDark=_cTmp2,cTip=_cTmp3;
  for(let j=0;j<midCount;j++){
   const t=(j+.22*r())/midCount;
   const a=rotation+j*2.39996323+(r()-.5)*.58;
   const y=min(.89,base+(.87-base)*t+.014*sin(t*tierFreq*PI+phaseA));
   const axis=trunk(y),ux=cos(a),uz=sin(a);
   const windBias=1+.12*cos(a-windDir);
   const tierSwell=.86+.18*pow(max(0,sin(t*tierFreq*PI+phaseB)),.6);
   const reach=min(.225,maxRadius*(.32+.74*pow(1-t,.78))*(.82+.28*r())*windBias*tierSwell*(1-.38*smooth(.74,1,t)));
   const droopBase=lerp(.28,-.10,smooth(.28,.90,t))+(r()-.5)*.12;
   const gain=bright*(.78+.18*t)*(.89+.16*r());
   const shadeCore=t>.58?leaf[1]:leaf[0];
   const midLeaf=t>.68?leaf[2]:leaf[1];
   const tipLeaf=t>.62&&r()<.58?leaf[3]:leaf[2];
   const sunLift=.88+.18*sat(ux*keySun.x+uz*keySun.z+.35);
   const pLen=min(.092,max(.046,reach*.58+.024));
   leafPad(axis.x-ux*.004,axis.y+.008,axis.z-uz*.004,ux,-droopBase*.72,uz,pLen,pLen*.64,.022,(r()-.5)*.22,shadeCore,tipLeaf,gain*.98*sunLift,.58);
   const sx=-uz,sz=ux,side=j%2?1:-1;
   const ang=a+side*(.56+r()*.22);
   cDark.copy(midLeaf).lerp(shadeCore,.28);cTip.copy(tipLeaf).lerp(midLeaf,.18);
   const lLen=min(.082,max(.040,reach*.44+.018));
   leafPad(axis.x+ux*reach*.32+sx*side*.016,axis.y-reach*.22*droopBase+.006,axis.z+uz*reach*.32+sz*side*.016,cos(ang),-droopBase*.82,sin(ang),lLen,lLen*.60,.018,side*.16,cDark,cTip,gain*.94*sunLift,.60);
  }
  const cBase=trunk(.865);
  for(let k=0;k<3;k++){
   const a=rotation+turn*k/3+(r()-.5)*.25;
   leafPad(cBase.x+cos(a)*.008,min(.94,cBase.y+.016*k),cBase.z+sin(a)*.008,cos(a)*.34,.94,sin(a)*.34,.062+.018*r(),.034,.014,(r()-.5)*.25,leaf[1],leaf[3],bright*(.92+.12*r()),.66);
  }
  return;
 }

 const hi=s>=.115,mid=s>=.088,low=s<.066;
 const count=(low?14:mid?(hi?24:20):17)+(r()<.35?1:0);

 // Tapered curved trunk
 stem(trunk(-.044),trunk(.30),.034,.022,5,.70,.88,.30);
 stem(trunk(.288),trunk(.62),.023,.014,4,.84,.96,.15);
 stem(trunk(.608),trunk(.955),.015,.0035,3,.93,1.04,0);

 // 1-2 subtle dry lower stubs on larger conifers
 if(mid){
  const stubs=hi?2:1;
  for(let k=0;k<stubs;k++){
   const sy=base*(.58+.30*r()),sa=r()*turn;
   const st0=trunk(sy),slen=.045+r()*.032;
   stem(st0,new V(st0.x+cos(sa)*slen,sy-.014-.012*r(),st0.z+sin(sa)*slen),.0075,.0025,3,.68,.84,.18);
  }
 }

 const rotation=r()*turn;
 const cDark=_cTmp2,cTip=_cTmp3;
 for(let j=0;j<count;j++){
  const t=(j+.22*r())/count;
  const a=rotation+j*2.39996323+(r()-.5)*.62;
  const tierGap=.016*sin(t*tierFreq*PI+phaseA);
  const y=min(.89,base+(.87-base)*t+tierGap);
  const axis=trunk(y),ux=cos(a),uz=sin(a);
  const windBias=1+.12*cos(a-windDir);
  const tierSwell=.85+.20*pow(max(0,sin(t*tierFreq*PI+phaseB)),.6);
  // Maximum radial extent of the bough tip from trunk axis stays <= 0.255*s (width <= 0.68*s)
  const reach=min(.225,maxRadius*(.30+.74*pow(1-t,.78))*(.80+.30*r())*windBias*tierSwell*(1-.38*smooth(.74,1,t)));
  const droopBase=lerp(.28,-.10,smooth(.28,.90,t))+(r()-.5)*.12;
  const gain=bright*(.78+.18*t)*(.89+.16*r());
  const shadeCore=t>.58?leaf[1]:leaf[0];
  const midLeaf=t>.68?leaf[2]:leaf[1];
  const tipLeaf=t>.62&&r()<.58?leaf[3]:leaf[2];
  const sunLift=.88+.18*sat(ux*keySun.x+uz*keySun.z+.35);

  // Build each bough from short, broad, overlapping conifer pads (len <= 0.088*s!)
  // 1. Inner dark shadow pad hugging the trunk
  const pad0Len=min(.082,max(.042,reach*.48+.016));
  const pad0W=pad0Len*(.54+.14*r());
  leafPad(
   axis.x-ux*.006,axis.y+.010,axis.z-uz*.006,
   ux,-droopBase*.55,uz,
   pad0Len,pad0W,.022,.0,
   shadeCore,midLeaf,gain*.80*sunLift,.56
  );

  // 2. Outer drooping terminal pad stepped halfway out along the bough
  const step1=max(0,reach-.052);
  const pad1Len=min(.086,max(.040,reach*.44+.022));
  const pad1W=pad1Len*(.52+.14*r());
  leafPad(
   axis.x+ux*step1,axis.y-step1*droopBase*.78+.004,axis.z+uz*step1,
   ux,-droopBase*.92+.06*(r()-.5),uz,
   pad1Len,pad1W,.020,(r()-.5)*.22,
   midLeaf,tipLeaf,gain*1.02*sunLift,.62
  );

  // 3 & 4. Paired short broad lateral pads splayed gently left & right
  const sx=-uz,sz=ux;
  const splay=.52+r()*.26;
  const latOff=reach*.36;
  for(let side of [-1,1]){
   const ang=a+side*splay;
   const ldx=cos(ang),ldz=sin(ang);
   const padLLen=min(.078,max(.036,reach*.38+.016));
   const padLW=padLLen*(.56+.14*r());
   cDark.copy(midLeaf).lerp(shadeCore,.30);
   cTip.copy(tipLeaf).lerp(midLeaf,.20);
   leafPad(
    axis.x+ux*latOff+sx*side*min(.032,reach*.18),
    axis.y-latOff*droopBase*.72+.008*(r()-.5),
    axis.z+uz*latOff+sz*side*min(.032,reach*.18),
    ldx,-droopBase*.85+.04*(r()-.5),ldz,
    padLLen,padLW,.018,side*.18,
    cDark,cTip,gain*(.95+.08*side)*sunLift,.60
   );
  }

  // 5. Extra thick upper-mid overlapping pad on hero pines for softer silhouette
  if(hi&&t<.78){
   const uOff=reach*.24;
   const pLen=min(.072,max(.038,reach*.36+.015));
   leafPad(
    axis.x+ux*uOff,axis.y-uOff*droopBase*.55+.024,axis.z+uz*uOff,
    ux+.12*sx*(j%2?1:-1),-droopBase*.35+.12,uz+.12*sz*(j%2?1:-1),
    pLen,pLen*.60,.020,(r()-.5)*.28,
    midLeaf,tipLeaf,gain*1.06*sunLift,.64
   );
  }
 }

 // Soft tapered crown leader of short ascending pads (capped <= 1.00*s)
 const cBase=trunk(.865);
 const tipCount=mid?5:4;
 for(let k=0;k<tipCount;k++){
  const a=rotation+turn*k/tipCount+(r()-.5)*.25;
  const hOff=.022*(k%2)+.014*r();
  const lLen=.056+.024*r();
  leafPad(
   cBase.x+cos(a)*.008,min(.94,cBase.y+hOff),cBase.z+sin(a)*.008,
   cos(a)*.34,.94,sin(a)*.34,
   lLen,.028+.008*r(),.014,(r()-.5)*.25,
   leaf[1],leaf[3],bright*(.92+.12*r()),.66
  );
 }
}

// Hero broadleaf tree strictly matching riverHouse.png village scale:
// total height ~1.0*s, horizontal canopy width <= 0.83*s, clear forked limbs,
// and 36-42 varied, chunky, compact finely-broken leaf tufts (<= 0.10*s each).
export function orchard(b,s){
 const {random:r,stem,leafTuft,leafPad}=work(b,s,6395);
 const style=r()<.24?3+floor(r()*2):floor(3*r());
 const leaf=oak[style],rot=r()*turn;
 const leanX=.032*(r()-.5),leanZ=.038*(r()-.5);
 const basePt=new V(0,-.048,0);
 const waist=new V(leanX*.5,.16+r()*.03,leanZ*.5);
 const forkHub=new V(leanX,.30+r()*.04,leanZ);
 b.shadow?.(.92*s,.86*s);

 // Subtle root flares hugging the soil
 for(let k=0;k<4;k++){
  const ra=rot+k*turn/4+(r()-.5)*.45;
  const rx=cos(ra),rz=sin(ra);
  stem(new V(rx*.068,-.046,rz*.068),new V(rx*.024+leanX*.15,.085+.03*r(),rz*.024+leanZ*.15),.024,.014,4,.64,.82,.35);
 }
 // Organic bent trunk rising to primary fork
 stem(basePt,waist,.055,.040,7,.68,.84,.28);
 stem(waist.clone().add(new V(0,-.014,0)),forkHub,.042,.029,6,.76,.92,.16);

 const canopyCenter=new V(leanX*.9,.66,leanZ*.9);
 const cD=new T.Color(),cM=new T.Color(),cT=new T.Color();
 function placeCluster(px,py,pz,radH,radV,seedPhase,extraBlades=2){
  // Clamp anchor so outer foliage stays safely inside <=0.83*s horizontal & <=1.00*s height
  const hDist=sqrt(px*px+pz*pz);
  const maxAnchorR=max(.04,.345-radH);
  if(hDist>maxAnchorR){const sc=maxAnchorR/hDist;px*=sc;pz*=sc}
  py=min(.965-radV*.65,max(.38,py));

  const relX=px-canopyCenter.x,relY=py-canopyCenter.y,relZ=pz-canopyCenter.z;
  const crownR=sqrt(relX*relX+relY*relY*1.15+relZ*relZ);
  const outAO=smooth(.04,.36,crownR);
  const hNorm=smooth(.36,.90,py);
  const sunDot=sat((relX*keySun.x+relY*keySun.y+relZ*keySun.z)/(crownR+.06)*.58+.46);
  const shadeMix=sat(hNorm*.50+sunDot*.38+outAO*.24-.14);

  cD.copy(leaf[0]).lerp(leaf[1],shadeMix*.65);
  cM.copy(leaf[1]).lerp(leaf[2],sat(shadeMix*1.15));
  cT.copy(leaf[2]).lerp(leaf[3],smooth(.32,.92,shadeMix));
  const gain=(.72+.30*sunDot+.12*outAO)*(.90+.18*r());

  // Core chunky ruffled 3D leaf cushion (thickness balanced across X/Y/Z, NOT flat!)
  leafTuft(px,py,pz,radH,radV,radH*(.84+.22*r()),cD,cM,cT,gain,seedPhase);

  // Add 2-3 small broad scalloped leaf pads around the outer rim to break silhouette softly
  for(let m=0;m<extraBlades;m++){
   const ang=seedPhase+m*turn/extraBlades+(r()-.5)*.55;
   const ox=cos(ang),oz=sin(ang),oy=.22+(r()-.3)*.50;
   const pLen=min(.074,max(.038,radH*(.82+.28*r())));
   const pW=pLen*(.62+.20*r());
   leafPad(
    px+ox*radH*.34,py+oy*radV*.28,pz+oz*radH*.34,
    ox,oy*.70+.18,oz,
    pLen,pW,.022,(r()-.5)*.62,
    cM,cT,gain*(.96+.12*r()),.68
   );
  }
 }

 // Clear primary scaffold limbs (5 limbs), secondary forks & tertiary twigs
 // Spread kept tight (<=0.26*s) so total crown diameter stays <=0.83*s!
 const limbs=5;
 const placed=[];
 for(let i=0;i<limbs;i++){
  const a=rot+i*turn/limbs+(r()-.5)*.42;
  const dx=cos(a),dz=sin(a),sx=-dz,sz=dx;
  const spread=.165+r()*.085;
  const lift=.46+r()*.16+(i%2)*.05;
  const elbow=new V(
   forkHub.x+dx*spread*.56+.018*(r()-.5),
   lerp(forkHub.y,lift,.54)+.02*r(),
   forkHub.z+dz*spread*.56+.018*(r()-.5)
  );
  const tip=new V(forkHub.x+dx*spread,lift,forkHub.z+dz*spread);
  stem(forkHub.clone().add(new V(dx*.01,.01*(i%3)-.01,dz*.01)),elbow,.024,.016,5,.72,.90,.12);
  stem(elbow,tip,.017,.010,4,.78,.96,.06);

  placed.push([tip.x,tip.y+.032,tip.z,.078+r()*.022,.056+r()*.018,i*17+3,3]);

  // Two diverging secondary fork branches per limb
  for(let side of [-1,1]){
   const forkStart=elbow.clone().lerp(tip,.25+.42*r());
   const fSpread=.075+.050*r();
   const fEnd=new V(
    forkStart.x+dx*fSpread*.52+sx*side*fSpread*.78,
    forkStart.y+.05+.06*r(),
    forkStart.z+dz*fSpread*.52+sz*side*fSpread*.78
   );
   stem(forkStart,fEnd,.012,.006,3,.78,.98,.04);
   placed.push([fEnd.x,fEnd.y+.026,fEnd.z,.066+r()*.022,.048+r()*.016,i*29+side*7,3]);
   // Small offset sub-tuft tucked behind/above for lush layered density
   placed.push([
    fEnd.x-dx*.028+sx*side*.025,
    fEnd.y+.062+r()*.032,
    fEnd.z-dz*.028+sz*side*.025,
    .058+r()*.020,.044+r()*.015,i*43+side*11,2
   ]);
   // Fine inner/upper twig tuft filling the crown organically
   const twEnd=new V(
    fEnd.x*0.72+dx*.022,
    min(.88,fEnd.y+.075+.04*r()),
    fEnd.z*0.72+dz*.022
   );
   stem(fEnd.clone().lerp(forkStart,.35),twEnd,.006,.0028,3,.80,1.0,0);
   placed.push([twEnd.x,twEnd.y,twEnd.z,.054+r()*.018,.042+r()*.014,i*53+side*13,2]);
  }
 }

 // Central ascending leader & upper asymmetric canopy tufts (total ~39-41 clusters!)
 const centralMid=forkHub.clone().add(new V(leanX*.35,.24,.025*(r()-.5)));
 const centralTop=new V(leanX*1.1,.84+r()*.05,leanZ*1.1);
 stem(forkHub,centralMid,.025,.016,5,.72,.92,.06);
 stem(centralMid,centralTop,.016,.007,4,.82,1.0,0);

 placed.push([centralTop.x,centralTop.y+.06,centralTop.z,.052,.044,113,3]);
 for(let k=0;k<6;k++){
  const ang=rot+k*turn/6+.35+(r()-.5)*.4;
  const rad=.062+.052*r();
  placed.push([
   centralTop.x+cos(ang)*rad,
   centralTop.y-.02+.07*r()-(k%2)*.032,
   centralTop.z+sin(ang)*rad,
   .048+.018*r(),.040+.012*r(),137+k*19,3
  ]);
 }
 for(let k=0;k<5;k++){
  const ang=rot+k*turn/5+.75;
  placed.push([
   centralMid.x+cos(ang)*.105,
   centralMid.y+.04+.045*r(),
   centralMid.z+sin(ang)*.105,
   .048+.016*r(),.038+.012*r(),211+k*23,2
  ]);
 }

 for(const cfg of placed){
  placeCluster(cfg[0],cfg[1],cfg[2],cfg[3],cfg[4],cfg[5],cfg[6]);
 }
}

// Crisp alpine mountain ridge (NOT rounded white pebbles, NOT origami spikes):
// clear curving ridge spines, carved glacial gullies, stepped rock strata ledges,
// 4 weathered stone palettes, and thin wind-scoured snow tucked along high ridges.
export function mountain(b,s){
 const dist=villageDist(b);
 const farMtn=dist>=.92;
 const {random:r,pointRGB,tri}=work(b,s,12739);
 const phase=r()*turn,dx=cos(phase),dz=sin(phase);
 const p1=r()*turn,p2=r()*turn,p3=r()*turn,p4=r()*turn;
 const aspect=.74+.28*r();
 const range=stoneRanges[floor(r()*stoneRanges.length)];
 const snowShift=(r()-.5)*.06;
 const strataTilt=(r()-.5)*4.6;

 // 远侧山脊适度降采样，保留锐利山脊线、沟壑与岩层色阶，拒绝白球山体
 const cols=farMtn?(s>=.175?19:s>=.115?16:13):(s>=.175?33:s>=.115?27:21);
 const half=farMtn?(s>=.175?7:s>=.115?6:5):(s>=.175?12:s>=.115?10:8);
 const rows=2*half+1;

 function n2(x,z){
  return (
   .48*sin(x*3.6+p1)*cos(z*3.3+p2)+
   .28*sin(x*7.4-z*5.8+p3)+
   .15*cos(x*12.6+z*10.4+p4)+
   .09*sin(x*19.2-z*17.1+p1*.6)
  );
 }
 function ridgeNoise(x,z){
  const a=1-abs(sin(x*3.3+z*1.9+p1));
  const b=1-abs(cos(x*6.2-z*5.1+p2));
  return pow(a,.75)*.64+pow(b,.85)*.36;
 }

 // Sharp-ish curving arête ridges + buttress spurs (no fat rounded dome caps!)
 const peakU=(r()-.5)*.26;
 const shSide=r()<.5?-1:1;
 const shU=peakU+shSide*(.36+.14*r());
 const spU=peakU-shSide*(.30+.16*r());
 const mainH=.76+.17*r(),shH=mainH*(.62+.20*r()),spH=mainH*(.46+.20*r());
 const curveAmp=.14*(r()-.5);
 const curveFreq=2.6+r()*1.2;

 const grid=[];
 const w=cols,h=rows;
 b.shadow?.(1.66*s,1.34*s);

 for(let i=0;i<w;i++){
  const u=(i/(w-1)-.5)*2;
  const edgeU=smooth(0,.28,1-abs(u));
  // Crisp spine profile along the main ridge crest with secondary summit & spur
  const crestZ=curveAmp*sin(u*curveFreq+p2)+.06*sin(u*5.8+p1);
  const hMain=mainH*max(0,1-abs(u-peakU)*1.24);
  const hSh=shH*max(0,1-abs(u-shU)*1.55);
  const hSp=spH*max(0,1-abs(u-spU)*1.75);
  const ridgeH=max(hMain,hSh,hSp,.14*edgeU);

  const col=[];
  for(let j=0;j<h;j++){
   const v=(j-half)/half;
   const f=abs(v);
   const edgeV=smooth(0,.28,1-f);
   const mask=edgeU*edgeV;

   const wx=u*.84+.055*n2(u*1.3,v*1.1);
   const wz=v*aspect*.68+crestZ*(1-.45*f)+.05*n2(v*1.4+1.5,u*1.2-0.8);

   // Crisp ridge cross-section sloping steeply off the arête spine
   const crossFalloff=pow(max(0,1-f),1.28);
   const spineMask=1-smooth(0,.22,f);
   const baseMass=ridgeH*crossFalloff;

   // Prominent rock ribs & deep glacial couloir gullies running down the flanks
   const rFlute=ridgeNoise(wx*1.55,wz*1.45);
   const ribSharp=pow(rFlute,1.45);
   const detail=n2(wx*2.8,wz*2.6);
   const gully=sat((.62-rFlute)*2.35+.24*(.25-detail))*smooth(.04,.42,baseMass)*(1-spineMask*.5);
   const buttress=(ribSharp-.38)*.19*mask*smooth(.04,.55,baseMass)*(1-.35*spineMask);

   // Distinct inclined rock strata shelves catching oblique sunlight
   const rawY=max(0,baseMass+buttress+.055*detail*mask-gully*.135*mask);
   const strataArg=rawY*22+wx*strataTilt+wz*2.8+p3;
   const strataShelf=tanh(2.4*sin(strataArg))*.024*smooth(.08,.75,rawY);
   const yFinal=(rawY+strataShelf+.055)*mask-.055-.115*(1-mask)*s;

   const ux=dx*wx-dz*wz;
   const uz=dz*wx+dx*wz;
   col.push({
    uv:new V(ux,min(.95,yFinal),uz),
    norm:new V(0,0,0),
    gully,
    detail,
    ribSharp,
    strata:strataShelf/.024,
    spine:spineMask
   });
  }
  grid.push(col);
 }

 // Smooth vertex normals for continuous mineral & snowline placement
 const e1=new V(),e2=new V(),fn=new V();
 function accum(a,bPt,cPt){
  e1.subVectors(bPt.uv,a.uv);
  e2.subVectors(cPt.uv,a.uv);
  fn.crossVectors(e1,e2);
  if(fn.y<0)fn.negate();
  a.norm.add(fn);bPt.norm.add(fn);cPt.norm.add(fn);
 }
 for(let i=0;i<w-1;i++)for(let j=0;j<h-1;j++){
  const a=grid[i][j],bPt=grid[i][j+1],cPt=grid[i+1][j],dPt=grid[i+1][j+1];
  if(a.uv.distanceToSquared(dPt.uv)<bPt.uv.distanceToSquared(cPt.uv)){accum(a,bPt,dPt);accum(a,dPt,cPt)}
  else{accum(a,bPt,cPt);accum(cPt,bPt,dPt)}
 }

 // Bake crisp rock strata, deep gully occlusion, and thin peak snow only on high ledges
 const tmpCol=new T.Color(),snowCol=new T.Color();
 for(let i=0;i<w;i++)for(let j=0;j<h;j++){
  const q=grid[i][j];
  q.norm.normalize();
  const {uv,norm,gully,detail,ribSharp,strata,spine}=q;
  const flat=norm.y;
  const sunLit=sat(norm.dot(keySun)*.72+.36);
  const elev=sat(uv.y/.88);

  // Rock base color: strong strata bands + crisp sunlit ribs + dark deep gullies
  tmpCol.copy(range[2]).lerp(range[3],smooth(.12,.62,elev+.14*detail));
  tmpCol.lerp(range[4],ribSharp*.26*smooth(.18,.75,elev));
  tmpCol.lerp(strata>0?range[4]:range[1],abs(strata)*.34*smooth(.10,.78,elev));
  // Steep exposed cliffs stay crisp dark weathered stone
  tmpCol.lerp(range[5],(1-smooth(.32,.68,flat))*.56);
  // Deep couloir shadow
  tmpCol.lerp(range[1],gully*.62);
  // Grounded mossy base apron blending into island meadow
  const footMoss=1-smooth(.0,.16,uv.y+.035*detail);
  tmpCol.lerp(range[0],footMoss*.72);

  // Thin wind-scoured snow: crisp peak crest, sheltered high ledges, and upper gully seams!
  // Dark carved rock ribs cut cleanly right through the snowfield (never a white pebble).
  const snowWarp=.095*n2(uv.x*3.0+1.2,uv.z*2.8-.6)+.05*sin(uv.x*7.1-uv.z*5.8+p4);
  const gullyTongue=gully*.15*smooth(.30,.66,uv.y);
  const aspectBias=(norm.z*.048-norm.x*.036);
  const snowLine=.54+snowShift+snowWarp-gullyTongue-aspectBias;
  const rockRibCut=smooth(.46,.72,ribSharp)*(1-smooth(.72,.94,uv.y));
  const steepShed=smooth(.38,.66,flat)*(1-.62*rockRibCut);
  const snowBand=smooth(snowLine-.045,snowLine+.09,uv.y+.07*(flat-.50));
  const crestCap=smooth(.64,.86,uv.y)*smooth(.30,.58,flat)*.88;
  const snowAmt=sat(max(snowBand*lerp(.06,.92,steepShed),crestCap))*smooth(.26,.40,uv.y);

  snowCol.copy(snowShadow).lerp(snowMid,smooth(.20,.62,sunLit));
  snowCol.lerp(snowWarm,smooth(.46,.88,sunLit)*smooth(.40,.82,elev));
  snowCol.lerp(snowPeak,smooth(.62,.94,elev)*sunLit*.72);
  // Gullied snow keeps crisp alpine blue shadow
  snowCol.lerp(snowShadow,gully*.28);

  const rockShade=(.68+.38*sunLit)*(.78+.24*smooth(.0,.30,uv.y))*(1-.26*gully);
  tmpCol.multiplyScalar(rockShade).lerp(snowCol,snowAmt*.88);

  q.r=tmpCol.r;q.g=tmpCol.g;q.b=tmpCol.b;
 }

 function emitFace(a,bPt,cPt){
  e1.subVectors(bPt.uv,a.uv);
  e2.subVectors(cPt.uv,a.uv);
  fn.crossVectors(e1,e2);
  if(fn.y<0){const t=bPt;bPt=cPt;cPt=t}
  // Subtle crisp stone grain (keeps geological facets readable without origami pop)
  const grain=.94+.12*r();
  tri(
   pointRGB(a.uv.x,a.uv.y,a.uv.z,a.r*grain,a.g*grain,a.b*grain),
   pointRGB(bPt.uv.x,bPt.uv.y,bPt.uv.z,bPt.r*grain,bPt.g*grain,bPt.b*grain),
   pointRGB(cPt.uv.x,cPt.uv.y,cPt.uv.z,cPt.r*grain,cPt.g*grain,cPt.b*grain)
  );
 }

 for(let i=0;i<w-1;i++)for(let j=0;j<h-1;j++){
  const a=grid[i][j],bPt=grid[i][j+1],cPt=grid[i+1][j],dPt=grid[i+1][j+1];
  if(a.uv.distanceToSquared(dPt.uv)<bPt.uv.distanceToSquared(cPt.uv)){emitFace(a,bPt,dPt);emitFace(a,dPt,cPt)}
  else{emitFace(a,bPt,cPt);emitFace(cPt,bPt,dPt)}
 }
}

// 西北欧冰缘白桦：银白带横向皮孔的多干细树，冷绿稀疏叶簇，适合岩洞与高地外缘。
export function birch(b,s){
 const {random:r,point,tri,leafTuft}=work(b,s,8317);
 const pale=[paint('#c8c5b7'),paint('#dad6c7'),paint('#a8a598'),paint('#8e8a7d')];
 const dark=paint('#5d584d');
 const twig=[paint('#8f897c'),paint('#aaa496'),paint('#6f695e')];
 const leafSets=[
  palette('#344b3a','#4d654c','#6d845d','#91a37a'),
  palette('#3a4c30','#586b3f','#7c8b52','#a4ab6c'),
  palette('#2f463e','#476153','#698268','#8ea38c')
 ];
 const leaf=leafSets[floor(r()*leafSets.length)];
 const rot=r()*turn;
 const leanX=.10*(r()-.5),leanZ=.10*(r()-.5),bendX=.07*(r()-.5),bendZ=.07*(r()-.5);
 const trunk=y=>new V(leanX*y+bendX*y*y+.008*sin(y*7.1+rot),y,leanZ*y+bendZ*y*y+.010*cos(y*5.3+rot*.7));
 const ys=[0,.13,.27,.41,.55,.68,.79,.88,.95],rs=[.030,.027,.023,.019,.015,.011,.008,.005,.0022];
 const sides=5;
 function bandCol(seg,k){
  const mark=r();
  if(mark<.20)return dark;
  if(mark<.42)return pale[3];
  return pale[(seg+k)%3];
 }
 for(let q=0;q<ys.length-1;q++){
  const y0=ys[q],y1=ys[q+1],c0=trunk(y0),c1=trunk(y1),r0=rs[q],r1=rs[q+1];
  for(let k=0;k<sides;k++){
   const a0=rot+turn*k/sides,a1=rot+turn*(k+1)/sides;
   const col=bandCol(q,k),lit=.86+.20*r();
   const p00=point(c0.x+cos(a0)*r0,y0,c0.z+sin(a0)*r0,col,lit);
   const p01=point(c0.x+cos(a1)*r0,y0,c0.z+sin(a1)*r0,col,lit);
   const p10=point(c1.x+cos(a0)*r1,y1,c1.z+sin(a0)*r1,col,lit*1.03);
   const p11=point(c1.x+cos(a1)*r1,y1,c1.z+sin(a1)*r1,col,lit*1.03);
   tri(p00,p01,p11);tri(p00,p11,p10);
  }
 }
 const topC=trunk(ys[ys.length-1]),capP=point(topC.x,topC.y+.01,topC.z,pale[1],1);
 for(let k=0;k<sides;k++){
  const a0=rot+turn*k/sides,a1=rot+turn*(k+1)/sides;
  tri(capP,
   point(topC.x+cos(a0)*.003,topC.y-.005,topC.z+sin(a0)*.003,pale[2],.9),
   point(topC.x+cos(a1)*.003,topC.y-.005,topC.z+sin(a1)*.003,pale[2],.9));
 }
 function limb(a,d,ra,rb,col,lit){
  const ax=d.clone().sub(a),len=ax.length();
  if(len<1e-6)return;ax.divideScalar(len);
  const ref=abs(ax.y)<.9?new V(0,1,0):new V(1,0,0);
  const u=new V().crossVectors(ref,ax).normalize(),v=new V().crossVectors(ax,u).normalize();
  const n=3,st=[],en=[];
  for(let k=0;k<n;k++){
   const ang=turn*k/n,dx=u.x*cos(ang)+v.x*sin(ang),dy=u.y*cos(ang)+v.y*sin(ang),dz=u.z*cos(ang)+v.z*sin(ang);
   st.push(point(a.x+dx*ra,a.y+dy*ra,a.z+dz*ra,col,lit*.88));
   en.push(point(d.x+dx*rb,d.y+dy*rb,d.z+dz*rb,col,lit));
  }
  for(let k=0;k<n;k++){
   const j=(k+1)%n;tri(st[k],st[j],en[j]);tri(st[k],en[j],en[k]);
  }
 }
 const branches=6+floor(r()*3);
 for(let k=0;k<branches;k++){
  const t=k/(branches-1);
  const by=.34+.53*t+(r()-.5)*.05;
  const a=rot+k*2.39996323+(r()-.5)*.55;
  const reach=(.15+.15*r())*(1-.28*t);
  const c0=trunk(by),c1=trunk(min(.94,by+.10));
  const mid=new V(c0.x+cos(a)*reach*.48,c0.y+.07+.05*r(),c0.z+sin(a)*reach*.48);
  const end=new V(c0.x+cos(a)*reach,c0.y+.02+.14*r(),c0.z+sin(a)*reach);
  const col=twig[k%twig.length];
  limb(c0,mid,.0075,.0044,col,.95);
  limb(mid,end,.0044,.0014,col,1.0);
  const nTuft=2+floor(r()*2);
  for(let q=0;q<nTuft;q++){
   const u=.55+.45*(q/(nTuft-1||1));
   const px=lerp(mid.x,end.x,u)+(r()-.5)*.062;
   const py=min(.965,lerp(mid.y,end.y,u)+.015+.055*r());
   const pz=lerp(mid.z,end.z,u)+(r()-.5)*.062;
   const rad=.040+.026*r();
   const gain=.92+.20*r();
   leafTuft(px,py,pz,rad,rad*.62,rad*1.03,leaf[0],leaf[1+(r()<.5?0:1)],leaf[3],gain,r()*turn);
  }
  if(r()<.45){
   leafTuft(end.x+(r()-.5)*.045,min(.97,end.y+.03+.05*r()),end.z+(r()-.5)*.045,
    .038+.02*r(),.025+.012*r(),.042+.02*r(),leaf[0],leaf[2],leaf[3],1.02,r()*turn);
  }
 }
 const top=trunk(.90);
 for(let k=0;k<3;k++){
  const a=rot+turn*k/3+(r()-.5)*.35,rad=.034+.018*r();
  leafTuft(top.x+cos(a)*.045,min(.982,top.y+.035+.035*r()),top.z+sin(a)*.045,
   rad,rad*.70,rad,leaf[0],leaf[2],leaf[3],1.04,r()*turn);
 }
}
