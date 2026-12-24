// Architecture in local tangent coordinates. A house unit is the front wall's width.
// These non-indexed triangles share the landscape draw call and its lighting.
import { Color } from 'three'

const X=[1,0,0], Y=[0,1,0], Z=[0,0,1], sides=[-1,1]
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=a=>mul(a,1/Math.sqrt(dot(a,a)))
const pigment=new Map()
function paint(col,factor=1){
 if(!pigment.has(col))pigment.set(col,new Color(col))
 return pigment.get(col).clone().multiplyScalar(factor)
}
function yard(b,s,x,y){
 const m=b.anchor.elements
 let seed=(Math.round(x*1e6)^Math.imul(Math.round(y*1e6),0x9e3779b1))>>>0
 const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 function vertex(p,c){
  const x=p[0]*s,y=p[1]*s,z=p[2]*s
  b.p.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14])
  b.c.push(c.r,c.g,c.b)
 }
 function tri(a,p,q,n,col){
  const d=dot(cross(add(p,a,-1),add(q,a,-1)),n)
  if(Math.abs(d)<1e-14)return
  if(typeof col==='string')col=paint(col)
  vertex(a,col);vertex(d>0?p:q,col);vertex(d>0?q:p,col)
 }
 function quad(a,p,q,j,n,col){
  tri(a,p,q,n,col);tri(a,q,j,n,col)
 }
 // Rectangular solids use the same world transform, including on the far hemisphere.
 function solid(c,u,v,w,col){
  for(const [a,d,n] of [[u,v,w],[u,w,v],[v,w,u]])for(const k of sides){
   const dir=mul(n,k),o=add(c,dir)
   const p=add(o,a,-1),q=add(o,a)
   quad(add(p,d,-1),add(q,d,-1),add(q,d),add(p,d),dir,col)
  }
 }
 function block(col,x,y,z,w,h,d){
  solid([x,y,z],[w*.5,0,0],[0,h*.5,0],[0,0,d*.5],col)
 }
 function beam(col,a,b,w,h=w){
  const u=mul(add(b,a,-1),.5)
  const v=unit(cross(u,Math.abs(u[1])>.98*Math.sqrt(dot(u,u))?Z:Y))
  solid(mul(add(a,b),.5),u,mul(v,w*.5),mul(unit(cross(v,u)),h*.5),col)
 }
 function face(n,depth){
  const u=[n[2],0,-n[0]]
  const p=(x,y,z=0)=>add(add(mul(n,depth+z),u,x),Y,y)
  const box=(col,x,y,z,w,h,d)=>solid(p(x,y,z),mul(u,w*.5),mul(Y,h*.5),mul(n,d*.5),col)
  return {n,u,p,box}
 }
 // 扁平不规则铺石/垫脚石，沉入地表消除建筑底边生硬切线
 function flagstone(cx,cy,cz,rx,h,rz,yaw,hex){
  const sidesN=6,ca=Math.cos(yaw),sa=Math.sin(yaw)
  const baseC=paint(hex,.66),topC=paint(hex,1.02)
  const bot=[],top=[]
  for(let i=0;i<sidesN;i++){
   const a=Math.PI*2*i/sidesN+(r()-.5)*.28,rad=.84+.28*r()
   const lx=Math.cos(a)*rx*rad,lz=Math.sin(a)*rz*rad
   const wx=cx+lx*ca+lz*sa,wz=cz-lx*sa+lz*ca
   bot.push([wx,cy-h*1.4,wz])
   top.push([wx*.94+cx*.06,cy+h*(.35+.25*r()),wz*.94+cz*.06])
  }
  const mid=[cx,cy+h*.52,cz]
  for(let i=0;i<sidesN;i++){
   const j=(i+1)%sidesN
   const n=[top[i][0]-cx,0,top[i][2]-cz]
   quad(bot[i],bot[j],top[j],top[i],n,baseC)
   tri(mid,top[i],top[j],Y,topC)
  }
 }
 return {r,tri,quad,block,beam,face,flagstone}
}

const oak='#55402f', heart='#3e3126', soffit='#2e261f', cedar='#785a3f', lime='#b3a48a', mossBase='#4b4b3d'
const roughStone=['#9a9382','#9e927a','#8a8373','#a69f8f','#9d9789','#7f8076','#a89a82']
const palettes={
 slate:['#465258','#455156','#566268','#3d4a4e','#4e5a5f','#4a5458'],
 guild:['#31484f','#3b555c','#293e45','#466066','#364d54','#4d6466'],
 red:['#944f3b','#824231','#9c573c','#8c4a38','#9e5a41','#8a4d38'],
 brown:['#684c38','#6a5342','#70533d','#5f4835','#6d5942','#5d4935']
}
const bronze='#967442', bronzeLit='#b38e50'
// 触发 atlas.js weathered() wIsWindow 暖窗自发光的琥珀色调（线性 r>0.57 && g>0.19 && b<0.134）
const warmPanes=['#cf812e','#e59c39','#d98e33']

// Slightly trapezoidal stones, irregular courses and recessed mortar joints.
function masonry(a,wall,width,rows,height,deepQuoin=false){
 const {r,quad}=a,{p,n}=wall
 const mossTones=['#595c4b','#616450','#4f5445']
 for(let row=0;row<rows;row++){
  const h=height/rows
  let x=-width/2
  for(let j=0;x<width/2-.007;j++){
   const isFirst=j===0, isCorner=isFirst||x+((j===0&&row%2?.068:.117)+.071)>width/2-.064
   let end=x+(isFirst&&row%2?.068:.117)+r()*.071
   if(end>width/2-.064)end=width/2
   const z=(deepQuoin&&isCorner?.010:.005)+r()*.008,low=row*h+.003+r()*.004,high=(row+1)*h-.003
   const aa=p(x+.003,low,z),bb=p(end-.002,low+.002,z)
   const cc=p(end-.003-r()*.006,high,z-.001),dd=p(x+.003+r()*.004,high-.001,z)
   const col=row===0&&r()<.45?mossTones[Math.floor(r()*mossTones.length)]:roughStone[Math.floor(r()*roughStone.length)]
   // 加强最底层石砌青苔与环境光遮蔽，增强接地沉稳感
   const shade=(.82+r()*.26)*(row===0?.56:row===1?.80:row>=rows-1?.78:1)
   quad(aa,bb,cc,dd,n,paint(col,shade))
   quad(dd,cc,p(end,high,0),p(x,high,0),Y,paint(col,.76))
   quad(bb,cc,p(end,high,0),p(end,low,0),wall.u,paint(col,.46))
   x=end
  }
 }
}
function casement(a,wall,x,y,w,h,shutters=false,litChance=.80){
 const {box}=wall,{r}=a
 box(heart,x,y,.019,w+.053,h+.056,.035)
 box('#201b17',x,y,.039,w+.012,h+.009,.016)
 const lit=r()<litChance
 for(let j=0;j<2;j++)for(let row=0;row<3;row++){
  const col=lit?warmPanes[row]:'#3c362e'
  // lit 系数限制在 <= 1.03，确保线性 b 通道严格低于 0.134 稳定触发暖窗自发光
  box(paint(col,lit?.91+r()*.12:.58+r()*.18),x+(j-.5)*w/2,y+(row-1)*h/3,.048,w/2-.011,h/3-.01,.012)
 }
 for(let sign of sides){
  box(cedar,x+sign*(w*.5+.011),y,.042,.016,h+.052,.034)
  if(shutters){
   const u=x+sign*(w*.716+.028)
   for(let k=-1;k<=1;k++)box(paint('#4c584e',.78+r()*.28),u+k*.019,y,.025,.018,h+.021,.017)
   for(let k of sides)box('#424032',u,y+k*h*.34,.037,.062,.015,.012)
  }
 }
 box('#5f503b',x,y+h/2+.026,.039,w+.08,.032,.066)
 box('#b2a389',x,y-h/2-.035,.039,w+.077,.034,.09)
}
function entrance(a,wall,store){
 const {p,box,n}=wall,{r,quad,tri,beam,flagstone}=a
 const w=store?.354:.22,h=store?.414:.321
 box('#2b221a',0,h*.5+.022,.028,w+.058,h+.051,.043)
 const planks=store?10:6
 for(let j=0;j<planks;j++){
  let x=(j-(planks-1)*.5)*w/planks
  box(paint(store?'#795c3a':'#553f2e',.76+r()*.42),x,h*.5+.026,.056,w/planks-.003,h,.026)
 }
 for(let sign of sides){
  box(oak,sign*(w*.5+.03),h*.5+.031,.065,.044,h+.065,.072)
  for(let level of [.09,h-.035])box('#2e2720',sign*w*.318,level,.078,w*.35,.016,.018)
  if(store)beam(heart,p(.018*sign,.10,.079),p(.158*sign,h-.047,.079),.019,.034)
 }
 if(store)box(oak,0,h+.053,.067,w+.126,.062,.083)
 else{
  // Stone arch with radiating voussoirs, transom and keystone.
  const o=p(0,h+.026,.054)
  const arc=(i,rad,d)=>p(Math.cos(i)*rad,h+.026+Math.sin(i)*rad,d)
  for(let i=0;i<9;i++){
   let t=Math.PI*i/9,v=Math.PI*(i+1)/9
   tri(o,arc(t,.123,.054),arc(v,.123,.054),n,'#403329')
   t+=.009;v-=.009
   const high=i===4?.197:.172
   quad(arc(t,.12,.074),arc(v,.12,.074),arc(v,high,.074),arc(t,high,.074),n,paint('#ad9b81',.84+r()*.32))
   quad(arc(t,high,.074),arc(v,high,.074),arc(v,high,0),arc(t,high,0),Y,'#867860')
   if(i%2)beam(cedar,p(0,h+.025,.064),arc(t,.113,.064),.011)
  }
  box('#b48d4f',.07,.207,.09,.024,.024,.017)
 }
 // 加深门槛石与外延石阶，并自然铺设 2–3 块微弧踏步石片过渡到土路
 box('#7c7160',0,.003,.138,w+.138,.092,.188)
 box('#706554',0,-.012,.268,w+.204,.072,.122)
 const curve=(r()-.5)*.14
 flagstone(curve*.45,.006,.785,.122+.03*r(),.038,.078,.18*curve,'#7e7564')
 flagstone(curve*.95+(r()-.5)*.05,.003,.925,.092+.02*r(),.034,.065,-.28+r()*.56,'#746c5c')
 if(!store)flagstone(curve*1.15+(r()-.5)*.09,.001,1.035,.068,.03,.05,r()*2,'#6b6455')
}
function roofCover(a,colors,peak,eave,slopeWidth,span){
 const {r,quad,beam}=a,fall=peak-eave
 const rows=9,across=14
 for(const sign of sides){
  // The leading edge of each course projects over the previous one.
  const point=(x,d,dy=0)=>[x,peak-fall*d+dy-.019*(1-(x/span)**2),d*sign*slopeWidth]
  const normal=[0,slopeWidth,sign*fall]
  const rr=point(span,0),ll=point(-span,0),rl=point(-span,1),rt=point(span,1)
  // Keep the roof deck below the slight sag in the long shingle rows.
  quad(add(ll,Y,-.016),add(rr,Y,-.016),add(rt,Y,-.016),add(rl,Y,-.016),normal,soffit)
  quad(add(ll,Y,-.033),add(rr,Y,-.033),add(rt,Y,-.033),add(rl,Y,-.033),mul(normal,-1),heart)
  for(let i=0;i<rows;i++){
   let left=-span
   for(let j=0;left<span-.004;j++){
    let right=Math.min(span,left+2*span/across*(j===0&&i%2?.5:1))
    const inner=i/rows,outer=(i+1)/rows+r()*.009,delta=.032+r()*.004
    const x=left+.0018,z=right-.0018
    const p=point(x,inner,.011),q=point(z,inner,.011)
    const f=point(x+.0015,outer,delta),g=point(z-.001,outer+r()*.003,delta)
    const col=colors[Math.floor(r()*colors.length)]
    // 檐口最底一排略带青苔风化暗色，增强屋面层次
    const shade=(i===rows-1?.86:i===0?.96:1)*(.95+r()*.11)
    quad(p,q,g,f,normal,paint(col,shade))
    quad(f,g,add(g,Y,-.024),add(f,Y,-.024),[0,0,sign],paint(col,.48))
    quad(q,g,add(g,Y,-.024),add(q,Y,-.008),X,paint(col,.51))
    left=right
   }
  }
  for(let edge of sides){
   const x=edge*(span+.004)
   beam(oak,point(x,0,-.008),point(x,1.01,-.008),.039,.061)
   beam(cedar,point(x,0,.026),point(x,1.015,.026),.043,.014)
  }
  beam(heart,point(-span,1,-.027),point(span,1,-.027),.048,.052)
  for(let j=-4;j<=4;j++){
   let x=j*.124
   beam(oak,point(x,.73,-.074),point(x,.99,-.064),.036,.049)
  }
 }
 // Round, overlapping, clay or lead ridge caps.
 for(let i=0;i<11;i++){
  const l=-span-.025+(2*span+.05)*i/11,d=l+(2*span+.05)/11+.003
  const crest=(x,k)=>[x,peak-.015*(1-(x/span)**2)+Math.sin(k)*.048,Math.cos(k)*.052]
  for(let k=0;k<5;k++){
   const a=Math.PI*k/5,b=Math.PI*(k+1)/5
   quad(crest(l,a),crest(l,b),crest(d,b),crest(d,a),Y,paint(colors[i%colors.length],1.18))
  }
 }
}
function dormer(a,x,z,height,w,colors){
 const {tri,quad,beam,block,face}=a
 const back=z-.225
 block(heart,x,height-.094,z-.083,2*w,.198,.16)
 for(const dir of sides){
  let u=x+dir*w
  quad([u,height,z],[u,height-.2,z],[u,height-.2,back],[u,height,back],mul(X,dir),paint(lime,.74))
  beam(cedar,[u,height,z],[u,height-.19,z],.024)
  const n=[dir,1,0]
  for(let i=0;i<4;i++){
   const l=i*.25,h=(i+1)*.25
   const pt=(f,d,dy)=>[x+dir*w*1.25*f,height+.11-.115*f+dy,d]
   quad(pt(l,z+.033,0),pt(l,back,0),pt(h,back,.011),pt(h,z+.033,.011),n,colors[(i+2)%colors.length])
  }
  beam(oak,[x,height+.11,z+.03],[x+dir*w*1.28,height-.006,z+.03],.031)
 }
 tri([x-w,height,z],[x+w,height,z],[x,height+.095,z],Z,lime)
 casement(a,face(Z,z),x,height-.081,.087,.113)
}
function flue(a,x){
 const {block,r}=a,z=-.189
 block('#4d483d',x,1.032,z,.139,.53,.152)
 for(let row=0;row<6;row++){
  const y=.982+row*.055
  for(let i of sides){
   const c=paint('#856b58',.75+r()*.30)
   if(row%2)block(c,x+i*.038,y,z,.073,.051,.165)
   else block(c,x,y,z+i*.041,.152,.051,.079)
  }
 }
 block('#6a5d51',x,1.297,z,.176,.045,.19)
 block('#2b241d',x,1.322,z,.147,.009,.15)
 for(let i of sides){
  block('#8d7a66',x+i*.075,1.332,z,.025,.031,.17)
  block('#7f6c58',x,1.332,z+i*.071,.13,.031,.028)
 }
}
function porch(a,workshop,manor=false){
 const {quad,beam,block}=a
 // 略微加宽门廊柱距，避免挤压石拱门洞
 const w=workshop?.382:manor?.295:.262,top=workshop?.565:manor?.585:.558,far=workshop?.636:manor?.665:.646
 const cx=workshop?-.01:0
 for(let i of sides){
  const x=cx+i*(w-.036)
  beam(oak,[x,.02,far-.038],[x,top-.10,far-.038],.038)
  beam(cedar,[x,.31,far-.038],[x,top-.047,.45],.019)
  // 深埋柱础石墩与青苔底座
  block('#545142',x,-.028,far-.038,.086,.126,.088)
  block('#8d836d',x,.042,far-.038,.070,.056,.072)
 }
 const count=workshop?12:manor?10:8
 for(let i=0;i<count;i++){
  const x=cx+w*(2*i/count-1),d=x+2*w/count-.002
  quad([x,top,.39],[d,top,.39],[d,top-.08,far],[x,top-.08,far],Y,paint(workshop?'#45575c':cedar,.82+.28*(i%3)*.5))
 }
 block(heart,cx,top-.098,far,w*2,.045,.034)
 // 庄园与工坊门廊悬挂小型古铜壁灯增加细节与暖光辨识度
 if(workshop||manor){
  const lx=cx+w-.036
  block('#332c24',lx,.40,far-.002,.014,.014,.052)
  block(bronze,lx,.375,far+.016,.026,.012,.026)
  block('#e29837',lx,.352,far+.016,.020,.036,.020)
  block('#403425',lx,.331,far+.016,.028,.01,.028)
  if(manor){
   const lx2=cx-(w-.036)
   block('#332c24',lx2,.40,far-.002,.014,.014,.052)
   block(bronze,lx2,.375,far+.016,.026,.012,.026)
   block('#e29837',lx2,.352,far+.016,.020,.036,.020)
   block('#403425',lx2,.331,far+.016,.028,.01,.028)
  }
 }
}
// 贴墙木桶与柴垛小摆件，让建筑与草地自然衔接
function sideBarrel(a,cx,cz){
 const {block,r}=a
 const h=.145,rad=.068
 a.flagstone(cx,.001,cz,rad*1.28,.028,rad*1.24,r()*2,'#625c4e')
 block('#5d432e',cx,h*.5+.008,cz,rad*1.82,h,rad*1.82)
 for(const hy of [.032,.118])block('#2e2925',cx,hy,cz,rad*1.92,.014,rad*1.92)
 block('#73543a',cx,h+.01,cz,rad*1.64,.012,rad*1.64)
}
function woodRack(a,x,z,side){
 const {block,r}=a
 a.flagstone(x,.001,z,.09,.025,.15,0,'#5d584b')
 for(const pz of [-.09,.09])block(oak,x,.072,z+pz,.024,.15,.024)
 for(let row=0;row<3;row++)for(let j=0;j<3;j++){
  const wy=.025+row*.038,wz=z+(j-1)*.048
  block(paint(j%2?'#5b422d':'#73553b',.82+r()*.32),x+side*.004,wy,wz,.092,.034,.041)
 }
}

export function house(b,x,y,s,roof='#cf5427',turn=0){
 b.at(x,y,1.009,turn);b.shadow(s*1.87,s*1.64)
 const a=yard(b,s,x,y),{face,block,beam,tri,quad,flagstone,r}=a
 const workshop=s>.118,large=s>.096,store=s<.073&&x<-.29
 const manor=large&&!workshop
 // 工坊采用深海青石板瓦以区别于红瓦民居与灰石板庄园，阶段辨识度更鲜明
 const colors=workshop?palettes.guild:large||roof==='#266987'?palettes.slate:store||s<.06?palettes.brown:palettes.red

 // ===== 独立重构的二阶木工坊（s > .118）：与 shipyard.js 龙门架(.31,.36)完美嵌合，杜绝梁柱穿墙与屋面 z-fighting =====
 if(workshop){
  const wallX0=-.465,wallX1=.485,wMid=.01,wSpan=wallX1-wallX0,wDepth=.78
  const lowH=.635,jetH=.72,eave=.73,peak=1.285
  // 1. 深埋青苔石台基与下层重石墙裙
  block(mossBase,wMid,-.035,0,wSpan+.11,.175,wDepth+.10)
  block('#666050',wMid,.065,0,wSpan+.06,.115,wDepth+.055)
  block('#9e927c',wMid,lowH*.5,0,wSpan,lowH,wDepth)
  // 四角压石稳妥贴坡
  for(const sx of sides)for(const sz of sides){
   flagstone(wMid+sx*(wSpan*.5+.02),.006,sz*(wDepth*.5+.02),.09,.042,.08,r()*2,sx*sz>0?'#656051':'#585548')
  }
  // 2. 下层墙面粗石砌、木构斜撑与门窗（东墙止于 .485，使 shipyard 吊臂与悬梁自然探出东山墙）
  for(const sign of sides){
   const side=face(mul(X,sign),sign===1?wallX1:-wallX0)
   const front=face(mul(Z,sign),wDepth*.5)
   // 侧墙（东西）
   masonry(a,side,wDepth,5,lowH-.04,true)
   side.box(heart,0,lowH-.045,.024,wDepth+.06,.065,.05)
   for(const i of sides){
    side.box(oak,i*(wDepth*.5-.016),lowH*.52,.020,.048,lowH*.92,.050)
   }
   // 东墙上方留出二层吊装木门/阳台背景，西墙保持整洁以契合倚墙木梯
   if(sign===1){
    side.box('#33251a',.06,.34,.014,.21,.44,.03)
    for(let k=0;k<4;k++)side.box(paint(cedar,.75+r()*.28),-.015+k*.05,.34,.030,.044,.42,.022)
    // 支撑东侧外挑 plank balcony（shipyard catwalk x=.49..626）的斜撑托臂
    for(const bz of [-.24,.24]){
     beam(oak,[wallX1-.01,.44,bz],[wallX1+.135,.64,bz],.034,.038)
    }
    side.box(heart,0,.64,.065,wDepth+.04,.04,.13)
   }else{
    casement(a,side,-.16,.34,.11,.17,false,.95)
   }
   // 东西山墙三角壁与深色骨架
   const {p,n}=side
   tri(p(-wDepth*.5,jetH-.01,.002),p(wDepth*.5,jetH-.01,.002),p(0,peak-.006,.002),n,lime)
   for(let j=-2;j<=2;j++){
    const dy=(peak-jetH)*(1-Math.abs(j)*.25)
    side.box(oak,.11*j,jetH+dy*.5-.02,.022,.028,dy+.05,.032)
   }
   if(sign===1){
    // 东山墙高处吊装货舱门洞 + 暖光小窗，恰在 shipyard 吊臂根部后方
    side.box('#231a13',.04,.94,.018,.18,.25,.032)
    side.box(oak,.04,1.075,.028,.22,.034,.046)
    casement(a,side,-.20,.90,.09,.12,false,1)
   }else{
    side.box(heart,0,.90,.038,.13,.13,.016)
    for(let j=-2;j<=2;j++)side.box(cedar,j*.024,.90,.054,.01,.132,.018)
   }
   // 前后主立面（偏移居中至 wMid）
   const fBox=front.box
   masonry(a,front,wSpan,5,lowH-.04,true)
   front.box(heart,wMid*sign,lowH-.045,.024,wSpan+.06,.065,.05)
   for(const i of sides){
    fBox(oak,wMid*sign+i*(wSpan*.5-.016),lowH*.52,.020,.048,lowH*.92,.050)
   }
   if(sign===1){
    entrance(a,front,true)
    for(const sx of [-1,1])casement(a,front,wMid+sx*.32,.34,.135,.195,false,.95)
   }else{
    for(const sx of [-.29,0,.29])casement(a,front,-wMid+sx,.34,.125,.185,false,.82)
   }
  }
  // 3. 稳固包裹 shipyard catwalk（y=0.651..0.661）的挑出式橡木二楼腰带（避免与屋檐 z-fighting）
  block(heart,wMid,.658,0,wSpan+.07,.098,wDepth+.08)
  block(oak,wMid,.712,0,wSpan+.10,.034,wDepth+.10)
  // 檐口承重托木
  for(let j=-3;j<=3;j++){
   block(oak,wMid+j*.15,.608,wDepth*.5+.025,.034,.048,.052)
   block(oak,wMid+j*.15,.608,-wDepth*.5-.025,.034,.048,.052)
  }
  // 4. 更高更挺拔的深青石板瓦人字屋顶（避开 catwalk 且令吊臂自然突出）
  roofCover(a,colors,peak,eave,.51,.55)
  // 屋脊古铜通风气楼（微偏右侧，避开烟囱 x=-.34, z=-.189）
  block(heart,.16,peak+.04,0,.22,.11,.18)
  for(const sx of [-1,1]){
   block(oak,.16+sx*.095,peak+.04,0,.03,.11,.18)
   quad([.05,peak+.10,sx*.11],[.27,peak+.10,sx*.11],[.27,peak+.16,0],[.05,peak+.16,0],[0,1,sx],'#31484f')
  }
  block('#d98e33',.16,peak+.035,.094,.12,.048,.012)
  block('#d98e33',.16,peak+.035,-.094,.12,.048,.012)
  block(bronzeLit,.16,peak+.168,0,.24,.018,.024)
  // 前立面双老虎窗 + 烟囱（严格对齐 land.js 烟囱坐标 x=-.34, z=-.189）
  for(const i of sides)dormer(a,wMid+.23*i,.345,1.02,.092,colors)
  flue(a,-.34)
  // 门廊与工坊物料箱（错开西侧木梯与东侧悬梁）
  porch(a,true,false)
  for(let j=0;j<2;j++){
   const cx=-.31+j*.118
   block('#4a3928',cx,.002,.51,.112,.028,.122)
   block(heart,cx,.082,.508,.102,.146,.112)
   for(let i=0;i<5;i++)block(paint(cedar,.90+r()*.22),cx,.028+i*.028,.566,.098,.022,.012)
   for(let i of sides)block(oak,cx+i*.043,.082,.578,.014,.154,.015)
   block('#a8874e',cx,.160,.509,.094,.014,.084)
  }
  sideBarrel(a,-.53,-.06)
  return
 }

 const peak=store?.996:manor?1.195:1.074+r()*.087
 const eave=store?.616:manor?.675:.594+r()*.054,wallH=eave+.065
 // 加深并分级处理勒脚台基：下层深青苔石裙直埋地下，避免山坡悬空锯齿
 block(mossBase,0,-.022,0,1.096,.166,.908)
 block('#6e6656',0,.066,0,1.052,.118,.866)
 if(store)block('#7c7361',0,.156,0,1.064,.026,.876)
 block(store?heart:lime,0,wallH*.5,0,1,wallH,.816)

 // 四角及侧壁底部的半埋垫脚压石，打断直线切边
 for(const sx of sides)for(const sz of sides){
  flagstone(sx*.525,.006,sz*.425,.092+.02*r(),.044,.082+.02*r(),r()*2,sx*sz>0?'#656051':'#5a5649')
 }
 flagstone(-.535,.003,(r()-.5)*.22,.075,.038,.105,.25,'#6f6858')
 flagstone(.535,.003,(r()-.5)*.22,.075,.038,.105,-.2,'#5e5a4d')

 for(let sign of sides){
  const side=face(mul(X,sign),.5),front=face(mul(Z,sign),.408)
  for(const wall of [side,front]){
   const w=wall===side?.816:1,{box}=wall
   masonry(a,wall,w,store?2:manor?6:5,store?.165:wallH-.035,manor)
   if(store){
    for(let j=0;j<13;j++)box(paint(cedar,.72+r()*.42),w*((j+.5)/13-.5),.413,.011,w/13-.004,.517,.028)
   }
   box(heart,0,wallH-.075,.026,w+.078,.078,.062)
   box(oak,0,.128,.021,w+.036,.03,.044)
   if(manor){
    // 庄园二层托梁与横木束带，凸显主宅厚重等级感
    box(oak,0,.515,.028,w+.068,.044,.058)
    for(let k=-2;k<=2;k++)box(heart,k*.19,.478,.032,.034,.048,.052)
   }
   for(let i of sides){
    box(oak,i*(w*.5-.014),wallH*.54,.021,.051,wallH*.94,.055)
    beam(oak,wall.p(i*(w/2-.04),wallH-.235,.027),wall.p(i*(w/2-.18),wallH-.085,.027),.027,.029)
   }
  }
  const {p,n}=side
  tri(p(-.408,wallH-.015,.002),p(.408,wallH-.015,.002),p(0,peak-.006,.002),n,store?cedar:lime)
  for(let j=-2;j<=2;j++){
   let dy=(peak-wallH)*(1-Math.abs(j)*.25)
   side.box(oak,.113*j,wallH+dy*.5-.029,.022,.031,dy+.06,.034)
  }
  if(manor){
   // 庄园山墙斜撑木架
   beam(oak,p(-.22,wallH+.02,.025),p(0,peak-.14,.025),.024,.026)
   beam(oak,p(.22,wallH+.02,.025),p(0,peak-.14,.025),.024,.026)
  }
  side.box(heart,0,.755,.046,.138,.136,.015)
  for(let j=-2;j<=2;j++)side.box(cedar,j*.026,.755,.064,.01,.139,.018)
  if(store){
   for(let i of sides)beam(heart,p(-.35,.353+i*.185,.048),p(.35,.353-i*.185,.048),.029,.043)
  }else{
   for(let u of [-.205,.205])casement(a,side,u,.352,.138,.205,false,manor?.92:.78)
  }
  if(sign===1)entrance(a,front,store)
  for(let i of sides)casement(a,front,.313*i,.346,store?.082:.138,store?.117:.20,!store,manor?.95:.80)
 }
 roofCover(a,colors,peak,eave,.526,.585)
 if(manor){
  // 庄园双老虎窗 + 屋脊两端古铜宝饰
  for(let i of sides){
   dormer(a,.258*i,.366,.985,.108,colors)
   block(bronze,i*.58,peak+.045,0,.042,.085,.042)
   block(bronzeLit,i*.58,peak+.105,0,.028,.045,.028)
  }
 }else if(!store&&s>.079)dormer(a,.016,.333,peak-.208,.115,colors)
 // 严守烟囱坐标，与 land.js 炊烟锚点 (s*(s>.095?-.34:.31), s*1.35, -.189*s) 完全对齐
 if(!store)flue(a,large?-.34:.31)
 if(manor||s>.089)porch(a,false,manor)
 if(store){
  const baseX=-.395
  for(let j=0;j<3;j++){
   const cx=baseX+j*.124
   block('#4a3928',cx,.002,.528,.122,.028,.132)
   block(heart,cx,.086,.526,.112,.152,.122)
   for(let i=0;i<5;i++)block(paint(cedar,.90+r()*.28),cx,.03+i*.03,.59,.109,.024,.012)
   for(let i of sides)block(oak,cx+i*.047,.086,.603,.015,.164,.017)
   block('#b5955d',cx,.168,.527,.103,.015,.092)
  }
 }else if(manor){
  woodRack(a,.55,-.06,1)
  sideBarrel(a,-.555,.18)
  sideBarrel(a,-.545,-.02)
 }else{
  if(r()<.68)woodRack(a,r()>.5?.545:-.545,-.05,1)
  if(r()<.55)sideBarrel(a,r()>.5?-.56:.56,.22)
 }
}

// Each plot uses a different bend in its furrows, with patches harvested at
// the edges. Soil and stems share the same height field, even on the end rows.
export function fields(b,x,y,hue){
 b.at(x,y,1.009,.20+.037*Math.sin(x*43+y*19));b.shadow(.16,.109)
 const {r,quad,tri,beam,block}=yard(b,.14,x,y)
 const seed=r()*Math.PI*2
 const spring=hue==='#e7cb4d'||hue==='#e1c455'
 // 靠近房舍的梯田（n===1）略微收束边缘以杜绝与 h4/h1 擦碰
 const tight=x>-.50
 const sx=tight?.88:1,sz=tight?.88:1
 const soil=['#4c3625','#563d29','#543e2c','#5d442e','#634831']
 const straw=spring?['#958844','#a3924d','#b7a158','#9b8a3f']:['#ab8746','#b08c47','#bd9c59','#9b783a']
 const ears=spring?['#afa35f','#b8a85a','#a49547','#c5b064']:['#c4a058','#d8b66b','#bf9649','#b89251']
 function turf(u,v,h=0){
  const rim=Math.max(0,1-(u*u+v*v)*.88)
  const z=v*sz*(.328+.009*Math.sin(u*6+seed))
  const xc=u*sx*(.475+.016*Math.cos(v*3+seed))+.011*Math.sin(v*3+seed)
  const ridge=.012*Math.sin(u*9*Math.PI+seed)
  return [xc,h+.022+.014*rim+ridge+.004*Math.cos(v*9+seed),z]
 }
 const nx=24,nz=8
 for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
  const u=2*i/nx-1,v=2*j/nz-1
  const a=turf(u,v),p=turf(u+2/nx,v),q=turf(u+2/nx,v+2/nz),d=turf(u,v+2/nz)
  const col=paint(soil[Math.floor(soil.length*r())],.74+r()*.28)
  quad(a,p,q,d,Y,col)
  // 深埋坡面石砌护土裙边（梯田质感），杜绝斜坡浮空
  const skirtCol=paint((i+j)%3===0?'#6e6758':'#534b3d',.82+.18*r())
  const skirt=(a,p,n)=>quad(a,p,add(p,Y,-.24),add(a,Y,-.24),n,skirtCol)
  if(i===0)skirt(a,d,mul(X,-1))
  if(i===nx-1)skirt(p,q,X)
  if(j===0)skirt(a,p,mul(Z,-1))
  if(j===nz-1)skirt(d,q,Z)
 }
 // Grain stalks with folded leaves and three-faceted, leaning heads (饱满减面).
 for(let row=0;row<10;row++){
  const u=-.89+row*.198,cut=r()*.36
  for(let j=0;j<24;j++){
   let v=-.92+1.84*(j+r()*.48)/24
   if(r()<.045)continue
   const base=turf(u+(r()-.5)*.11,v)
   const alpha=r()*Math.PI*2,sway=.016+.01*Math.sin(v*4+seed)
   const ripe=1+.09*Math.sin(u*8+v*5+seed)+.08*Math.sin(u*12-v*6)
   const h=(.082+r()*.055)*ripe
   const reach=add(base,[sway+.012*Math.cos(alpha),h,.008+.014*Math.sin(alpha)])
   const crop=straw[Math.floor(straw.length*r())]
   if(v<-.96+cut&&row%5===3){
    const tip=add(base,[.003,.024,0])
    tri(add(base,X,-.010),add(base,X,.010),tip,Z,crop)
    continue
   }
   const spread=[.014*Math.sin(alpha),0,.014*Math.cos(alpha)]
   const half=add(mul(add(base,reach),.5),[.008,.003,-.003])
   const lean=add(reach,[.016*Math.cos(alpha),-.022,.024*Math.sin(alpha)])
   const s0=add(base,X,-.010),s1=add(base,X,.010),s2=add(base,Z,-.013)
   const t0=add(reach,X,-.005),t1=add(reach,X,.005),t2=add(reach,Z,-.006)
   quad(s0,s1,t1,t0,Z,paint(crop,.70))
   quad(s0,s2,t2,t0,mul(X,-1),paint(crop,.74))
   quad(s2,s1,t1,t2,X,paint(crop,.79))
   tri(add(half,spread),add(half,spread,-1),lean,Y,paint(crop,.88))
   const at=add(reach,[.007,.019,.005]),tip=add(reach,[.013,.041+r()*.016,.007])
   const mid=[add(at,X,-.011),add(at,[.006,.001,.010]),add(at,[.006,0,-.010])]
   const col=ears[Math.floor(ears.length*r())]
   for(let i=0;i<3;i++){
    let p=mid[i],q=mid[(i+1)%3]
    const out=add(mul(add(p,q),.5),at,-1)
    tri(p,q,reach,out,paint(col,.85))
    tri(p,q,tip,out,col)
   }
  }
 }
 // 田角谷捆小堆，增强农耕聚落辨识度
 const sh=turf(.78,.86)
 for(let k=0;k<3;k++){
  const sxk=sh[0]+(k-1)*.038,szk=sh[2]+(k%2)*.028
  block(paint(ears[k%ears.length],.92),sxk,sh[1]+.038,szk,.032,.072,.030)
  block('#5e462d',sxk,sh[1]+.036,szk,.035,.012,.033)
 }
 // Split-rail fence. One corner is open and the uphill rail has a loose brace.
 for(const sign of sides){
  let last=null
  for(let i=0;i<7;i++){
   const post=turf((i-3)/3,sign*1.03)
   const a=add(post,[.005*(r()-.5),-.095,0])
   const top=add(post,[(r()-.5)*.021,.116+.027*r(),.003*sign])
   beam(paint(cedar,.66+r()*.20),a,top,.023,.024)
   if(last&&!(sign===1&&i===5)){
    const rail=(q,h)=>add(q,[0,-h,.011*sign])
    beam(cedar,rail(last,.036),rail(top,.036),.013,.018)
    beam(oak,rail(last,.082),rail(top,.082),.012,.012)
    if(i===2)beam(heart,rail(last,.103),rail(top,.031),.013,.015)
   }
   last=top
  }
 }
}
