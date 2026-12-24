import * as T from 'three';
import {sites,rng,clamp} from './sim.js';
const {sin,cos,PI}=Math,tau=PI*2
export function crowdFX(canvas,root){
 const layer=document.createElement('canvas'),ctx=layer.getContext('2d')
 layer.id='villageFx';layer.setAttribute('aria-hidden','true');
 layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'
 canvas.after(layer)
 const stars=[],r=rng(245);
 for(let i=0;i<130;i++)stars.push([r(),r(),r(),r()])
 const signals=[];let dpr=1,cx,cy,px,dim;
 function size(w,h){dpr=Math.min(devicePixelRatio,1.5);layer.width=w*dpr;layer.height=h*dpr;ctx.scale(dpr,dpr)}
 function ping(x,y,col='#ffe580'){if(!Number.isFinite(x)||!Number.isFinite(y))return;
  signals.push([x,y,'#'+new T.Color(col).getHexString(),performance.now()]);if(signals.length>5)signals.shift()}
 const tmp=new T.Vector3()
 function point(x,y,h=1.018){
  const q=tmp.set(sin(x)*cos(y),sin(y),cos(x)*cos(y)).applyQuaternion(root.quaternion);
  return [cx+q.x*px*h,cy-q.y*px*h,q.z]
 }
 function line(x,y,b,c,col,w,alpha){
  ctx.strokeStyle=col;ctx.lineWidth=w;ctx.globalAlpha=alpha;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(b,c);ctx.stroke()
 }
 function glow(x,y,r,col,a){
  let g=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,r))
  g.addColorStop(0,col);g.addColorStop(1,col+'00');ctx.globalAlpha=a;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
 }
 function star(x,y,s,color,alpha){
  ctx.fillStyle=color;ctx.globalAlpha=alpha;ctx.beginPath()
  ctx.moveTo(x,y-s*1.6);ctx.lineTo(x+s*.24,y-s*.24);ctx.lineTo(x+s,y)
  ctx.lineTo(x+s*.24,y+s*.24);ctx.lineTo(x,y+s*1.6);ctx.lineTo(x-s*.24,y+s*.24)
  ctx.lineTo(x-s,y);ctx.lineTo(x-s*.24,y-s*.24);ctx.closePath();ctx.fill()
 }
 function ellipse(x,y,range,color,alpha,w,dash,at=1.022){
  ctx.strokeStyle=color;ctx.lineWidth=w;ctx.globalAlpha=alpha;ctx.setLineDash(dash);ctx.beginPath()
  let open=false;
  for(let j=0;j<=52;j++){
   let f=j/52*tau,[u,v,z]=point(x+sin(f)*range/cos(y),y+cos(f)*range,at)
   if(z<.13){open=false;continue}
   if(!open){ctx.moveTo(u,v);open=true}else ctx.lineTo(u,v)
  }
  ctx.stroke();ctx.setLineDash([])
 }
 function path(a,b,clr,alpha,clock){
  if(!a||!b)return;
  ctx.lineDashOffset=-clock*.018
  ctx.lineWidth=1.75;ctx.strokeStyle=clr;ctx.globalAlpha=alpha;ctx.beginPath();ctx.setLineDash([6.5,5.5]);
  let open=false;
  for(let i=0;i<=24;i++){
   let f=i/24,[x,y,z]=point(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,1.023+sin(f*PI)*.035)
   if(z<.14){open=false;continue}
   if(!open){ctx.moveTo(x,y);open=true}else ctx.lineTo(x,y)
  }
  ctx.stroke();ctx.setLineDash([])
 }
 function draw(x0,y0,radius,clock,t,selected,pointer,spot){
  cx=x0;cy=y0;px=radius;dim=clamp(px/420,.70,2.4)
  ctx.clearRect(0,0,layer.width/dpr,layer.height/dpr);ctx.lineCap='round'
  let tt=t.time;
  if(selected.size){
   let sx=0,sy=0,target,count=0,meanX=0,meanY=0,n=0,got=0
   for(let id of selected){
    let p=t.people[id];if(!p)continue;
    meanX+=p.x;meanY+=p.y;n++
    if(p.until>tt){
     let dest=p.spot||sites[p.job];if(!dest)continue
     if(!target)target=dest
     if(Math.abs(dest[0]-target[0])+Math.abs(dest[1]-target[1])<.001){
      if(p.walk&&got<7){path([p.x,p.y],t.dest(p),'#ffffbe',.55,clock);got++}
      sx+=p.x;sy+=p.y;count++
     }
    }
   }
   if(target){
    const [x,y]=target;
    let [u,v,z]=point(x,y,1.05);
    if(z>.14){ellipse(x,y,clamp(.015+Math.sqrt(count)*.012,.03,.24),'#fff981',.93,2,[7,4])
    if(got)path([sx/count,sy/count],target,'#ffe963',.96,clock)
    star(u,v,6.1,'#fffa8a',.91)}
   }
   if(pointer&&spot&&n>0&&spot[2]>.045&&spot[0]>-1.23&&spot[0]<1.05&&spot[1]>-.28&&spot[1]<1.2){
    let [x,y]=spot;if(t.rallyPoint)[x,y]=t.rallyPoint(x,y)
    let [u,v,z]=point(x,y);
    if(z>.14){
     ellipse(x,y,clamp(.015+Math.sqrt(n)*.011,.023,.255),'#c4fff2',.95,1.6,[5,4])
     path([meanX/n,meanY/n],[x,y],'#b1ffec',.76,clock)
     ctx.beginPath();ctx.arc(u,v,5,0,tau);ctx.strokeStyle='#004842';ctx.lineWidth=3;ctx.stroke();ctx.lineWidth=1.5;ctx.strokeStyle='#c1ffea';ctx.stroke()
    }
   }
  }
  // Rain arrives radially, following the curvature of the island.
  const rain=t.buff[0]>0,natural=t.season?.id==='rain'
  if(rain||natural){
   const center=rain?sites[0]:sites[4];
   for(let i=0;i<stars.length;i++){
    let [a,b,c,k]=stars[i],x=center[0]+(a-.5)*(rain?.56:1.55),y=center[1]+(b-.5)*(rain?.38:.93),
        f=1-(c+tt*(.95+.42*k))%1,h=1.018+f*.23;
    let [u,v,z]=point(x,y,h);if(z<.1)continue;
    let [p,q]=point(x-.005,y+.009,h+.024+.022*b)
    line(u,v,p,q,'#a2f6ff',clamp(dim*.85,.95,2),(.48+.25*a)*Math.min(1,f*12,(1-f)*7))
    if(f<.08){ctx.beginPath();ctx.ellipse(u,v,dim*4,dim*2,0,0,tau);ctx.lineWidth=1.1;ctx.strokeStyle='#e2ffff';ctx.stroke()}
   }
  }
  ctx.globalCompositeOperation='lighter'
  for(let loc of [2,3]){
   if(loc===2?t.buff[1]<=0:!t.pending)continue;
   const [x,y]=sites[loc],spd=loc===3?.5:.84,k=loc===3?.155:.235;
   for(let i=0;i<24;i++){
    let [a,b,c]=stars[i],f=(tt*.61*spd+c)%1,theta=a*tau+tt*spd,
        [u,v,z]=point(x+cos(theta)*k*b,y+sin(theta)*k*b,1.025+(loc===3?.18:.14)*f);
    if(z<.13)continue;star(u,v,(1.5+b)*dim,loc===3?'#ffe285':'#ffb747',.88*sin(f*PI))
   }
   if(loc===3){let [u,v,z]=point(x,y,1.13);if(z>.14)glow(u,v,28*dim,'#ffb23b',.47+.15*cos(tt*3))}
  }
  for(let k=signals.length-1;k>=0;k--){
   let [x,y,col,start]=signals[k],f=Math.max(0,(clock-start)/1850)
   if(f>=1){signals.splice(k,1);continue}
   let [u,v,z]=point(x,y,1.03);if(z<.02)continue;
   const life=Math.min(1,(1-f)*2)
   glow(u,v,(.4+f)*70*dim,col,.37*life)
   ellipse(x,y,.23*(1-Math.pow(1-f,3)),col,1-f,2.4,[])
   if(f<.62)ellipse(x,y,.15*f,col,.87-f,1.5,[6,3])
   for(let j=0;j<28;j++){
    let [a,b,c]=stars[j],h=1.024+f*.225*c,r=(.03+.16*b)*Math.sqrt(f),
        [p,q,depth]=point(x+sin(a*tau)*r/cos(y),y+cos(a*tau)*r,h)
    if(depth>.12)star(p,q,dim*(1.4+3*c)*life,col,.93*life)
   }
  }
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1
 }
 return {size,ping,draw}
}
