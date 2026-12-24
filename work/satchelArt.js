// 北欧高地史前游猎者装备：驯鹿皮斜挎包、髋后毛皮材料卷与制作中的半成品皮包。
// 仅依赖 crowd.js 的 Parts 顶点色/PBR 管线；不使用金属、织纹、绳口药囊或任何东亚式纹样。
const SIN=Math.sin,COS=Math.cos,PI=Math.PI;
// 赭褐驯鹿皮与配套色调（天然鞣制、磨旧浅边、深色阴面、木扣、亚麻筋线）。
const TAN='#8a5c38',TAN_L='#a07044',TAN_D='#6b4529',TAN_W='#b68a5c',TAN_S='#4d3220',
 STITCH='#d8c49a',STITCH_D='#b49c72',WOOD_T='#7d5b3a',WOOD_D='#553a24',WOOD_L='#a07a50',SINEW='#c9ae77';

// 欧拉序 YXZ（与 crowd.js Parts.put 默认 Euler 一致）的旋转矩阵列 = 局部基在世界中的像。
function axes(ax,ay,az){
 const a=COS(ax),b=SIN(ax),c=COS(ay),d=SIN(ay),e=COS(az),f=SIN(az),
  R=[[c*e+d*b*f,-c*f+d*b*e,d*a],[a*f,a*e,-b],[-d*e+c*b*f,d*f+c*b*e,c*a]];
 return [0,1,2].map(j=>[R[0][j],R[1][j],R[2][j]]);
}
function basis(d,af){
 const dl=Math.hypot(d[0],d[1],d[2])||1,Y=[d[0]/dl,d[1]/dl,d[2]/dl],k=af[0]*Y[0]+af[1]*Y[1]+af[2]*Y[2];
 let X=[af[0]-Y[0]*k,af[1]-Y[1]*k,af[2]-Y[2]*k],xl=Math.hypot(X[0],X[1],X[2]);
 if(xl<1e-4){X=Math.abs(Y[0])<.9?[1-Y[0]*Y[0],-Y[0]*Y[1],-Y[0]*Y[2]]:[0,0,1];xl=Math.hypot(X[0],X[1],X[2]);}
 X=[X[0]/xl,X[1]/xl,X[2]/xl];
 const Z=[X[1]*Y[2]-X[2]*Y[1],X[2]*Y[0]-X[0]*Y[2],X[0]*Y[1]-X[1]*Y[0]];
 return [X,Y,Z];
}
// 列阵 [X Y Z]（局部基的世界像）反解 YXZ 欧拉角：Z 列=(sy·cx, −sx, cy·cx)，X/Y 列 y 分量=cx·(sz, cz)。
function solveYXZ(X,Y,Z){
 const ax=Math.asin(Math.max(-1,Math.min(1,-Z[1]))),ay=Math.atan2(Z[0],Z[2]),az=Math.atan2(X[1],Y[1]);
 return [ax,ay,az];
}
function aimY(d,af){return solveYXZ(...basis(d,af));}

// 扁平皮带：沿折线路径逐段贴合（主带、两侧压边与明线），近景加针脚与端头包边。
function strap(m,ctx,pts,w,th,tones,full){
 const {rect}=ctx.g,M=ctx.mat;
 for(let i=0;i<pts.length-1;i++){
  const a=pts[i],b=pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz),
   u=[dx/len,dy/len,dz/len],c=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
  // 面法线：垂直于带走向且指向人体轴外侧（优先用远离 y 轴的水平方向；竖直段用前后方向）。
  let n=[-u[2],0,u[0]];const nl=Math.hypot(n[0],n[2]);
  if(nl>1e-4)n=[n[0]/nl,0,n[2]/nl];else n=[0,0,c[2]>=0?1:-1];
  if(n[0]*c[0]+n[2]*c[2]<0)n=[-n[0],-n[1],-n[2]];
  const [ax,ay,az]=aimY(u,n),t=tones[i%tones.length];
  m.mat(M.M_LEATHER).put(rect,t,c[0],c[1],c[2],w,len,th,ax,ay,az);
  for(const s of [-1,1])m.mat(M.M_LEATHER).put(rect,TAN_L,c[0]+n[0]*s*w*.36,c[1],c[2]+n[2]*s*w*.36,
   w*.14,len*.985,th*1.05,ax,ay,az);
  if(full){
   const cnt=Math.max(2,Math.round(len/1.05));
   for(let k=0;k<cnt;k++){
    const q=(k+.5)/cnt-.5,base=[c[0]+u[0]*q*len+n[0]*w*.06,c[1]+u[1]*q*len,c[2]+u[2]*q*len+n[2]*w*.06];
    for(const s of [-1,1])m.mat(M.M_STRAW).put(rect,STITCH,base[0]+n[0]*s*w*.32,base[1],base[2]+n[2]*s*w*.32,
     w*.1,.3,th*.6,ax,ay,az);
   }
  }
 }
 if(full)for(const p of [pts[0],pts[pts.length-1]])
  m.mat(M.M_LEATHER).put(rect,TAN_D,p[0],p[1],p[2],w*1.15,.52,th*1.6);
 return m;
}

// 木扣：圆木片扣体、浅色木芯与横穿的皮/木销，无任何金属。
function toggle(m,ctx,x,y,z,d){
 const {drum,round,rect,gem}=ctx.g,M=ctx.mat;
 m.mat(M.M_WOOD).put(drum,WOOD_T,x,y,z,1.6,d,1.6,PI*.5)
  .put(drum,WOOD_L,x,y,z+d*.32,1.18,.12,1.18,PI*.5)
  .mat(M.M_STRAW).put(rect,SINEW,x,y+.56,z,1.74,.42,.42,0,0,.12)
  .put(rect,STITCH_D,x-.1,y-.56,z,1.6,.38,.38,0,0,-.14)
  .mat(M.M_WOOD).put(gem,WOOD_D,x,y,z+d*.5,.5,.3,.3);
 return m;
}

// 北境压痕：粗短折线带与菱点，压入深色；全部沿盖面走向（X 方向），不发光。
function inkLine(m,ctx,pts,tone,w,th){
 const {rect,gem}=ctx.g,M=ctx.mat;
 m.mat(M.M_PAINT);
 for(const [x0,y0,z0,x1,y1,z1] of pts){
  const dx=x1-x0,dy=y1-y0,dz=z1-z0,len=Math.hypot(dx,dy,dz);
  m.put(rect,tone,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,w,len,th,
   -Math.atan2(dz,Math.hypot(dx,dy)),0,Math.atan2(dy,dx));
 }
 return m;
}

// 合入子 Parts（同一顶点色/PBR 管线，用于给子包施加挂放位姿）。
function merge(m,src,tx,ty,tz,ax,ay,az,sc=1){
 const [X,Y,Z]=axes(ax,ay,az),base=m.pos.length/3,n=src.pos.length;
 for(let i=0;i<n;i+=3){
  const p=src.pos[i]*sc,q=src.pos[i+1]*sc,r=src.pos[i+2]*sc;
  m.pos.push(X[0]*p+Y[0]*q+Z[0]*r+tx,X[1]*p+Y[1]*q+Z[1]*r+ty,X[2]*p+Y[2]*q+Z[2]*r+tz);
 }
 for(let i=0;i<src.cols.length;i++)m.cols.push(src.cols[i]);
 const uv=src.uvs.length/2*3;
 for(let i=0;i<src.uvs.length;i++)m.uvs.push(src.uvs[i]);
 for(let i=0;i<src.pbr.length;i++)m.pbr.push(src.pbr[i]);
 for(const k of src.index)m.index.push(k+base);
 return m;
}

function pouchBody(m,ctx,full){
 const {rect,round,drum,ropeHi}=ctx.g,M=ctx.mat;
 // 整张驯鹿皮包身：下缘鼓出、底部收圆，略带不对称。
 m.mat(M.M_LEATHER).rings(TAN,[
  [-4.05,.6,1.05,.15,TAN_S],
  [-3.3,1.66,2.72,.06,TAN_D],
  [-1.3,2.0,3.3,0,TAN_D],
  [1.3,1.86,3.0,0,TAN_D],
  [3.0,1.6,2.45,0,TAN_D],
  [3.62,1.42,2.26,0,TAN_S]
 ],full?10:6,full?.03:.02,PI,0,M.M_LEATHER,full?3:2)
  // 左下多垂的一块补皮与底部折皮条，造成不对称剪影。
  .put(rect,TAN_D,-2.72,-2.0,1.2,1.62,2.4,1.1,0,.4,.07)
  .put(rect,TAN,-.15,-2.95,2.25,2.5,1.0,1.3,.1,0,0);
 // 磨旧翻盖：从包口向前下翻，前缘下垂压住木扣区域；边沿起毛泛白，后端歇在包口。
 m.mat(M.M_LEATHER).rings(TAN_L,[
  [-0.95,.28,.42,3.3,TAN_W],
  [-.55,.85,1.12,3.02,TAN_W],
  [.15,1.45,2.1,2.45,TAN_L],
  [1.25,1.82,1.9,1.42,TAN],
  [2.6,1.94,1.2,.4,TAN_L],
  [3.6,1.72,.78,-.35,TAN_D],
  [4.1,1.42,.42,-1.0,TAN_S]
 ],full?10:6,full?.028:.018,PI,0,M.M_LEATHER,full?3:2)
  .mat(M.M_LEATHER).rings(TAN_W,[[3.98,1.46,.5,-.92,TAN_W],[4.2,1.38,.42,-1.02,TAN_W]],full?10:6,0,PI,0,M.M_LEATHER,0)
  // 磨旧浅斑与折痕暗斑（低凸同色块）。
  .put(round,TAN_W,1.1,-1.12,3.48,1.3,.46,.7,0,.2,.2)
  .put(round,TAN_W,-1.25,-.62,3.62,.95,.4,.56,0,-.15,-.2)
  .put(round,TAN_D,-1.75,1.35,1.3,.64,.42,.42,0,.2,.15)
  .put(round,TAN_W,1.55,2.3,1.32,.5,.34,.36,0,-.2,-.15);
 // 浅色手缝明线：翻盖下沿一圈长短针（近景密、中景稀）。
 const n=full?13:7;
 for(let i=0;i<n;i++){
  const t=(i/(n-1)-.5)*2,a=t*1.3,x=SIN(a)*1.72+(full?(i%2?.38:0):0),
   y=-.78-.1*Math.cos(a*1.1)+(full?(i%2?.12:0):0),z=3.6-COS(a)*.68+.02*(i%2);
  m.mat(M.M_STRAW).put(rect,STITCH,x,y,z,.3,.1+(full?.12*(i%2):0),.16,-a,a*.55,0);
 }
 // 包口两侧的皮片缝合针脚。
 const sy=full?5:3;
 for(const s of [-1,1])for(let i=0;i<sy;i++)
  m.mat(M.M_STRAW).put(rect,STITCH,s*(1.82-i*.05),1.45+i*(full?.4:.6),2.98-i*.17,.12,.32,.2,0,s*1.15,0);
 // 木扣及其扣座皮片。
 m.mat(M.M_LEATHER).put(rect,TAN_S,.18,-3.15,3.02,1.4,1.8,.32,0,0,0);
 toggle(m,ctx,.18,-3.0,3.2,.8);
 // 翻盖顶面：北境几何压痕——竖脊加两侧短折线、底部菱点与锯齿折线，沿盖面排布。
 m.mat(M.M_PAINT).put(rect,TAN_D,0,1.95,1.15,.16,3.6,.16,.95,0,.02)
  .put(rect,TAN_D,0,3.25,.32,1.2,.14,.16,0,0,0);
 if(full){
  inkLine(m,ctx,[
   [-.5,2.75,1.95,-.95,2.5,1.48],[-.5,1.95,2.28,-.95,1.7,1.8],
   [.5,2.75,1.95,.95,2.5,1.48],[.5,1.95,2.28,.95,1.7,1.8],
   [-1.25,-.2,3.1,-.6,-.58,3.36],[-.6,-.58,3.36,.0,-.2,3.1],[.0,-.2,3.1,.6,-.58,3.36],[.6,-.58,3.36,1.25,-.2,3.1]
  ],TAN_D,.17,.13);
  for(const [px,py,pz] of [[-1.34,.02,2.86],[1.34,.02,2.86],[-.72,1.25,2.08],[.72,1.25,2.08]])m.put(ctx.g.gem,TAN_D,px,py,pz,.32,.32,.18);
 }else inkLine(m,ctx,[[-.86,.72,2.94,-.36,.3,3.2],[-.36,.3,3.2,.1,.72,2.96]],TAN_D,.2,.15);
 // 底角皮条挂耳（皮绳圈，素净无饰件）。
 for(const [gx,gy,gz,s] of [[-1.6,-.4,1.62,-1],[1.45,-.6,1.5,1],[-1.5,-2.35,1.95,-1]]){
  m.mat(M.M_LEATHER).put(rect,TAN_D,gx,gy,gz,.42,.95,.3,.05,s*.75,s*.16);
  if(full)m.mat(M.M_STRAW).put(ropeHi,STITCH_D,gx+s*.34,gy+.1,gz,.42,.28,.3,.35,s*.75,0);
 }
 // 近景：包身侧面额外的压印折线与底角折皱。
 if(full)inkLine(m,ctx,[[-1.66,-1.7,1.9,-1.9,-1.15,1.1],[-1.9,-1.15,1.1,-1.74,-.6,.42],[1.56,-1.5,1.9,1.74,-.95,1.1]],TAN_D,.15,.12);
 m.mat(M.M_LEATHER).put(round,TAN_D,-1.82,-2.35,1.62,.62,.9,.36,.1,.15,.08);
 return m;
}

// 斜挎驯鹿皮猎人包：主体挂右臀外侧 (6.6,2.5,0)，扁平皮带贴胸腹绕到对侧左肩。
function hunterPouch(ctx,full){
 const m=new ctx.Parts(),{rect,ropeHi}=ctx.g,M=ctx.mat,X=6.6,Y=2.5,S=full?.6:.57;
 const body=new ctx.Parts();pouchBody(body,ctx,full);
 merge(m,body,X,Y,0,.14,-.22,.06,S);
 // 包口上方的挂带皮耳（与斜挎带相接）。
 m.mat(M.M_LEATHER).put(rect,TAN_D,X-1.55,5.25,.15,1.5,.46,.42,0,-.75,-.24)
  .put(rect,TAN_D,X-.3,5.25,-.75,1.4,.46,.42,0,-.75,.14);
 // 扁平斜挎带：绕髋骨、贴胸腹的折线（避免穿入躯干轮廓），过对侧左肩。
 const P=[[6.05,4.55,.3],[4.9,5.45,2.95],[2.4,7.5,4.52],[.15,10.3,4.82],[-2.35,13.5,4.5],[-3.85,15.7,3.45],[-4.1,16.7,-.3],[-2.65,13.3,-4.35],[-.1,10.15,-4.62],[2.5,7.35,-4.36],[5.0,5.1,-2.95],[5.82,4.55,-.3],[6.05,4.55,.3]];
 strap(m,ctx,P,full?1.14:1.02,.32,[TAN_D,TAN,TAN_D,TAN,TAN_D,TAN_S,TAN_D,TAN,TAN_D,TAN,TAN_D,TAN_S],full);
 // 肩顶加厚护肩片与胸前皮带调节结（皮结，无金属环）。
 m.mat(M.M_LEATHER).put(rect,TAN_L,-4.15,16.3,.12,1.6,2.7,.44,-.02,0,.14)
  .put(rect,TAN,1.2,11.55,4.9,1.34,1.95,.34,-.16,.1,.62);
 if(full){
  for(const s of [-1,1])m.mat(M.M_LEATHER).put(rect,s>0?TAN_L:TAN_D,1.18+s*.05,11.5,5.0,.4,2.05,.4,.1,s*.4,s*.62);
  m.mat(M.M_LEATHER).put(rect,TAN_D,1.62,10.25,4.88,.36,2.6,.3,-.18,.1,.28)
   .put(rect,TAN,1.88,10.1,4.72,.32,2.1,.28,-.18,.1,.1)
   .mat(M.M_STRAW).put(ropeHi,SINEW,1.18,11.55,5.12,.5,.36,.36,PI*.5,.1,0);
  // 包身与皮带连接处：皮绳结。
  m.mat(M.M_STRAW).put(ropeHi,SINEW,X-1.5,5.28,.1,.66,.44,.44,PI*.5,-.4,.4)
   .put(ropeHi,STITCH_D,X-.25,5.28,-.55,.6,.4,.4,PI*.5,-.4,-.4);
 }
 return m;
}

// 髋后横向毛皮材料卷：中心 (0,6,-8)，朴素皮绳三道捆扎，卷芯露出螺旋切面。
function hideRoll(ctx,full){
 const m=new ctx.Parts(),R=2.55,Z=-8.0,CY=6,
  skins=['#8a6a4c','#9a7756','#75573d','#a3815d','#6c5139'];
 // 卷起整张鹿皮（先立卷），再放倒成横向卷（卷轴沿 X）并移到髋后 (0,6,-8)。
 const roll=new ctx.Parts();
 roll.mat(ctx.mat.M_LEATHER).rings('#8f6f50',[
  [-R,.92,.66,0,'#b7a58c'],[-R*.86,1.92,1.5,0,'#c5b295'],[-R*.42,2.42,2.04,0,'#a3815d'],[.2,2.58,2.3,0,'#8a6a4c'],[R*.52,2.48,2.2,0,'#75573d'],[R*.86,1.92,1.62,0,'#5e4530'],[R,1.0,.8,0,'#4f3927']
 ],full?12:8,full?.045:.028,Math.PI,0,ctx.mat.M_LEATHER,full?3:2);
 merge(m,roll,0,CY,Z,0,0,PI*.5);
 return finishRoll(m,ctx,full,R,Z,CY,skins);
}
function finishRoll(m,ctx,full,R,Z,CY,skins){
 const {drum,rect,round,shaft,ropeHi,ropeMid}=ctx.g,M=ctx.mat;
 const flaps=full?[
  [-4.6,6.2,-5.6,2.2,3.6,.68,.42,-.24,-.08],[3.9,6.5,-5.66,2.0,3.5,.64,-.3,.22,-.08],[-.6,6.1,-5.35,2.6,4.3,.72,.12,.02,-.06],[1.7,7.85,-6.2,2.4,2.5,.62,-.5,.3,.06],[-3.1,7.95,-6.2,2.3,2.6,.6,-.42,-.28,.06],[4.9,5.2,-5.9,1.5,3.3,.6,-.2,.55,-.12],[-5.0,5.3,-6.0,1.5,3.2,.6,-.2,-.5,-.1]]
  :[[-4.3,6.3,-5.62,2.1,3.6,.66,.4,-.22,0],[3.8,6.4,-5.62,2.1,3.5,.62,-.3,.22,0],[.1,7.85,-6.25,2.5,2.8,.62,-.5,.03,0],[4.9,5.1,-5.95,1.5,3.2,.6,-.2,.55,-.1],[-4.9,5.2,-6.0,1.5,3.2,.6,-.2,-.5,-.1]];
 for(let i=0;i<flaps.length;i++){const [x,y,fz,w,h,d,ax,ay,az]=flaps[i];
  m.mat(M.M_LEATHER).put(rect,skins[Math.abs(Math.round(x*1.7+i))%5],x,y+0,fz+Z,w,h,d,ax,ay,az);}
 // 卷芯：两端同心卷层切面，中心为卷眼（近景圈层更密）。
 for(const s of [-1,1]){
  const ex=s*6.02,lay=full?4:3;
  m.mat(M.M_LEATHER).put(drum,'#6e543d',ex,CY,Z,4.72,.18,4.72,0,0,PI*.5)
   .put(drum,'#7f654a',ex,CY,Z,2.2,.2,2.2,0,0,PI*.5)
   .put(drum,'#4a3626',ex,CY,Z,.95,.22,.95,0,0,PI*.5);
  for(let k=0;k<lay;k++){
   const r=(k+.55)/lay*4.5+tiny(k,s);
   m.mat(M.M_LEATHER).put(ropeHi,k%2?'#c2ae8f':'#9c7f5d',ex+s*.1,CY,Z,r,r,r,0,0,PI*.5);
  }
  m.mat(M.M_LEATHER).put(round,'#5c4430',ex+s*.14,CY,Z,.8,.44,.44,0,0,s*.2)
   .put(round,'#7b6046',ex+s*.14,CY,Z,.44,.3,.3,0,0,s*.2);
 }
 // 朴素皮绳捆扎：三道皮绳，近景每道双圈加结头垂尾，中景单圈。
 const wraps=full?[-3.9,-.45,3.05]:[-3.6,.3,3.0];
 for(const x of wraps){
  const tone=x<0?SINEW:STITCH_D,c=CY-.05,k=4.98;
  m.mat(M.M_STRAW).put(ropeHi,tone,x,c,Z,k,k,k,0,0,PI*.5)
   .put(ropeMid,x<0?'#b99c66':'#c2a66f',x+.42,c,Z,k-.04,k-.04,k-.04,0,0,PI*.5);
  if(full)m.mat(M.M_STRAW).put(ropeHi,'#ad8f5a',x-.4,c,Z,k-.08,k-.08,k-.08,0,0,PI*.5);
 }
 // 上方绳结与垂尾（扣在卷面上缘）。
 const kx=wraps[wraps.length-1]+.42,kz=Z-R*.82;
 m.mat(M.M_STRAW).put(round,SINEW,kx,CY+R*.72,kz,1.15,.95,1.05)
  .put(rect,'#b59758',kx+.24,CY+R*.4,kz+.38,.44,2.4,.4,.42,0,.22)
  .put(rect,'#a08250',kx-.26,CY+R*.46,kz+.32,.38,2.0,.36,.38,0,-.22);
 if(full){
  // 近景：卷皮上的天然鞣痕斑块与一根别住卷口的木签。
  for(const [x,y,fz,s,t] of [[-2.4,7.6,-5.95,.95,'#c1a986'],[2.2,5.1,-5.5,1.05,'#6a4d34'],[4.9,7.2,-6.7,.8,'#b29773'],[-4.9,5.0,-5.95,.8,'#5c422d'],[.5,7.9,-6.35,.9,'#bda27e']])
   m.mat(M.M_LEATHER).put(round,t,x,y,fz+Z,s,s*.62,.5,0,0,.2);
  const wx=-1.2,wy=CY+R*.9,wz=Z-.25;
  m.mat(M.M_WOOD).put(shaft,WOOD_T,wx,wy,wz,.34,3.4,.34,0,0,PI*.5+.12)
   .mat(M.M_STRAW).put(ropeMid,STITCH_D,wx-1.35,wy+.05,wz-.22,1.05,1.05,.5,0,PI*.5,.12);
 }else m.mat(M.M_LEATHER).put(round,'#c1a986',-2.2,7.55,-5.95+Z,1.05,.72,.5,0,0,.2);
 return m;
}
function tiny(k,s){return (k%3-.9)*.04*s}

// 制作中的半成品皮包：包身中心 (0,0,0)，宽约 8、高约 6、深约 3，翻盖朝 +z 半缝未扣，无背带。
function workPouch(ctx,full){
 const m=new ctx.Parts(),{rect,round,drum,shaft,ropeHi}=ctx.g,M=ctx.mat;
 // 半成品皮兜：椭圆截面，底圆口开，空腔内里可见。
 m.mat(M.M_LEATHER).rings('#7a5434',[
  [-1.5,.34,1.02,0,TAN_S],[-.78,3.05,1.34,0,TAN_D],[.32,3.94,1.52,0,TAN],
  [1.5,4.0,1.58,0,TAN],[2.62,3.9,1.48,0,TAN_L],[3.02,3.56,1.3,0,TAN]
 ],full?14:8,full?.02:.012,PI,0,M.M_LEATHER,full?3:1);
 m.mat(M.M_LEATHER).rings(TAN_W,[[3.0,3.6,1.32,0,TAN_L],[2.72,3.46,1.2,0,TAN_W],[2.15,3.3,1.03,0,TAN_S],[1.2,2.9,.6,0,TAN_D]],full?14:8,0,PI,0,M.M_LEATHER,full?0:1);
 // 半缝翻盖（+z）：从后口覆到前片，前缘未全缝、留出毛边翻卷。
 m.mat(M.M_LEATHER).rings(TAN_L,[
  [-.12,.5,.26,1.7,TAN_W],[.1,1.2,.32,1.66,TAN_L],[.55,2.3,.52,1.5,TAN_L],[1.2,3.22,.6,1.15,TAN],
  [2.05,3.74,.54,.62,TAN_L],[3.0,3.7,.44,.02,TAN_D],[3.42,3.3,.34,-.52,TAN_S]
 ],full?14:8,full?.026:.016,PI,0,M.M_LEATHER,full?3:2);
 // 未合拢的侧片：两片另裁的皮分别搭在包身两侧，只缝下缘，上角外翘（左片更宽，不对称）。
 for(const s of [-1,1]){
  const w=s<0?1.45:1.1,px=s*(3.1+w*.18);
  m.mat(M.M_LEATHER).put(rect,s<0?TAN_D:TAN,px,.45,s*.18,w,4.4,.24,0,s*.42,0)
   .put(round,s<0?TAN_W:TAN_L,px+s*.28,2.92,s*.2+.32,.72,.55,.2,0,s*.42,s*.3);
 }
 // 前片松垂的未缀皮与木扣座（扣子尚未装，只留穿绳孔木片）。
 m.mat(M.M_LEATHER).put(rect,TAN_D,0,1.42,1.6,1.34,1.5,.26,0,0,0)
  .mat(M.M_WOOD).put(drum,WOOD_T,0,1.45,1.76,.92,.16,.92,PI*.5)
  .mat(M.M_PAINT).put(drum,TAN_S,0,1.5,1.86,.36,.1,.36,PI*.5);
 // 上方提耳皮环也已裁好，未装背带。
 m.mat(M.M_LEATHER).put(rect,TAN_D,-1.05,3.3,.1,1.4,.4,.34,0,-.7,-.2)
  .put(rect,TAN_D,1.05,3.3,.1,1.4,.4,.34,0,.7,.2);
 // 半成品明线：只缝了翻盖一侧与底缘几针，针距稀，留断头皮线垂落。
 const f=full?11:6;
 for(let i=0;i<f;i++){
  const t=i/(f-1),a=-2.35+t*2.6,x=SIN(a)*3.16,y=2.05-(t*.55)+(full&&i>f*.6?(i%2?.3:0):0),z=Math.abs(COS(a))*.62+.56;
  m.mat(M.M_STRAW).put(rect,STITCH,x,y,z,.15,.42+(full&&i%2?.1:0),.15,0,a*.9,0);
 }
 for(let i=0;i<(full?14:8);i++){
  const a=(i/(full?14:8)-.5)*3.3,x=SIN(a)*3.28,z=-.12+COS(a)*1.14;
  m.mat(M.M_STRAW).put(rect,STITCH,x,-.3,z,.34,.12,.2,0,a,0);
 }
 // 留针与垂落的筋线：未完工的直接线索。
 m.mat(M.M_STRAW).put(rect,STITCH_D,1.78,3.35,1.02,.1,1.4,.1,-.42,.62,.14)
  .put(rect,STITCH,1.54,3.2,1.05,.09,1.75,.09,-.4,.5,-.12)
  .put(ropeHi,SINEW,1.74,4.02,1.0,.42,.3,.3,PI*.5,-.3,.1);
 if(full){
  // 裁皮边屑、木刮片与木锥（放在包旁桌上，不连背带）。
  m.mat(M.M_WOOD).put(rect,WOOD_L,3.85,-.2,1.35,.42,2.7,.2,-.2,.15,.58)
   .mat(M.M_WOOD).put(shaft,WOOD_T,-3.9,-.15,1.25,.28,1.2,.28,-.15,0,.3)
   .mat(M.M_LEATHER).put(rect,TAN_W,2.35,-.75,1.72,.9,.36,.1,PI*.08,.5,.12)
   .put(rect,TAN_L,-2.2,-.35,1.8,.62,.3,.12,0,-.35,-.2)
   .mat(M.M_PAINT).put(rect,TAN_D,0,2.15,-.62,.16,1.7,.14,-.52,0,.02);
 }
 return m;
}

export function buildSatchel(ctx,full,kind){
 const hi=!!full;
 if(kind==='hide')return hideRoll(ctx,hi);
 if(kind==='work')return workPouch(ctx,hi);
 return hunterPouch(ctx,hi);
}
