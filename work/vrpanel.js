import * as T from 'three';
import {stages,upgrades,effects,jobs,powers,gifts,bonus,costs,maxPop} from './sim.js';
import {graceHint} from './grace.js'
import {altarPages,activePowers} from './altarPages.js';
import {socialPages} from './society.js';
import {familyPage} from './familyPage.js';
import {reservedBeds} from './family.js';
import {FACTIONS} from './factions.js';

// Metre-scale instruments. Text and controls share the same logical coordinates
// as the hit rectangles. No DOM overlay or user-agent-dependent geometry.
// Palette: weathered iron-blue, gray-blue strokes, bone-ivory text, warm brass highlights.
const gold='#d2ad6c',goldBright='#f0dba8',bronze='#8b7a5a',pale='#ece7dc',mint='#9bb4c2';
const dim='#cbc5b9',muted='#96a8b1',ink='#0b141a';
const crimson='#b9635a',amber='#d4a25c',violet='#9ea4bb',storm='#90adbb';
const hues=['#d9bd8b','#b9c7cc','#9db7c6','#c6a6a2'];
const powerHues=['#8fb0c1','#d4ad72','#a9b9a6','#b0a6c4'];
const roman=['Ⅰ','Ⅱ','Ⅲ','Ⅳ'];
const rankGates=[0,1,2,4];
const kindNames={wolf:'荒狼',raider:'掠者',boss:'首领'};
const bossMeta={
 0:{name:'赤角兽王',trait:'狂暴快攻'},
 1:{name:'霜牙兽王',trait:'召唤狼群'},
 2:{name:'裂岩兽王',trait:'重甲破城'}
};
const factionAt=id=>Number.isInteger(id)&&Array.isArray(FACTIONS)?FACTIONS[id]||null:null;
const fontFamily='"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif';
const noStartPunc=/^[，。、；：！？）》】」』·|/:.,;!?)\]]/;
const breakAfter=/[·，。、；：！？）》】」』|/—\s]/;
const floor=Math.floor, pct=x=>Math.round(Math.max(0,Math.min(1,x))*100)+'%', clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const cardW=396,cardH=624;
const topW=960,topH=132;
const botW=780,botH=168;
const timeKeys=['time','timeConfirm','timeBack','timeDay','timeYear','timePlus10','timePlus1','timeMinus1','timeMinus10','timeClear','timeBackspace'];
const isTimeKey=k=>typeof k==='string'&&(timeKeys.includes(k)||/^timeDigit[0-9]$/.test(k));
const fmtMult=v=>{
 const n=Number(v);
 if(!Number.isFinite(n))return '0×';
 return String(Math.round(n*100)/100)+'×'
};
function readTimeline(t,speed){
 const raw=t?.timeline&&typeof t.timeline==='object'?t.timeline:null;
 const fallback=Number(speed);
 const sp=Number(raw?.speed);
 const actual=Number(raw?.actual);
 const num=(v,fb)=>Number.isFinite(v)?v:fb;
 return {
  speed:num(sp,Number.isFinite(fallback)?fallback:0),
  actual:num(actual,num(sp,Number.isFinite(fallback)?fallback:0)),
  jumping:!!raw?.jumping,
  waiting:!!raw?.waiting,
  fromDay:Number.isFinite(Number(raw?.fromDay))?Number(raw.fromDay):null,
  targetDay:Number.isFinite(Number(raw?.targetDay))?Number(raw.targetDay):null,
  progress:clamp(Number(raw?.progress)||0,0,1)
 }
}

const themes={
 gold:{top:'#1b2c38',mid:'#111f2a',bot:'#080f15',edge:'#93a9b5',edgeOuter:'#3a4a55',inner:'#9bb1bd33',glow:'#d2ad6c66',gem:gold,patina:'#3d57661f'},
 offering:{top:'#2c2d2a',mid:'#17242b',bot:'#0a1319',edge:'#d8b574',edgeOuter:'#5c4d36',inner:'#e2c58a44',glow:'#e6c98a80',gem:goldBright,patina:'#8d754826'},
 raid:{top:'#2e1f22',mid:'#1a171c',bot:'#0d0d11',edge:'#aa6962',edgeOuter:'#503335',inner:'#b9635a3d',glow:'#b9635a62',gem:crimson,patina:'#6f3a3a24'},
 demand:{top:'#2d2720',mid:'#19191b',bot:'#0d1014',edge:'#c09a62',edgeOuter:'#574630',inner:'#d4a25c3a',glow:'#ce9a535a',gem:amber,patina:'#735c3824'},
 truce:{top:'#172d38',mid:'#0f2029',bot:'#081319',edge:'#8fb0bf',edgeOuter:'#384e5a',inner:'#9bb4c238',glow:'#9bb4c254',gem:mint,patina:'#45647328'}
};

function makeOffscreen(pw,ph){
 if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(pw,ph);
 if(typeof document!=='undefined'&&typeof document.createElement==='function'){
  const c=document.createElement('canvas');c.width=pw;c.height=ph;return c
 }
 return null
}

function sigPart(v){
 if(v==null)return '';
 if(typeof v==='boolean')return v?'1':'0';
 if(typeof v==='number'){
  if(!Number.isFinite(v))return '0';
  return v===0?'0':String(v)
 }
 if(Array.isArray(v))return '['+v.map(sigPart).join(',')+']';
 return String(v)
}
function sigKey(key,themeName,parts){
 let out=key==null?'':String(key);
 out+='\x1e'+themeName;
 for(let i=0;i<parts.length;i++)out+='\x1f'+sigPart(parts[i]);
 return out
}

function paintPlate(targetCtx,w,h,themeName){
 const th=themes[themeName]||themes.gold;
 const box=(x,y,a,b,r,fill,border,stroke=1)=>{
  targetCtx.beginPath();targetCtx.roundRect(x,y,a,b,r);
  if(fill){targetCtx.fillStyle=fill;targetCtx.fill()}
  if(border){targetCtx.lineWidth=stroke;targetCtx.strokeStyle=border;targetCtx.stroke()}
 };
 const line=(x,y,x2,y2,color,weight=1)=>{
  targetCtx.beginPath();targetCtx.moveTo(x,y);targetCtx.lineTo(x2,y2);targetCtx.lineWidth=weight;targetCtx.strokeStyle=color;targetCtx.stroke()
 };
 const diamond=(x,y,r,color,stroke=null,lw=1)=>{
  targetCtx.beginPath();targetCtx.moveTo(x,y-r);targetCtx.lineTo(x+r*.76,y);targetCtx.lineTo(x,y+r);targetCtx.lineTo(x-r*.76,y);targetCtx.closePath();
  if(color){targetCtx.fillStyle=color;targetCtx.fill()}
  if(stroke){targetCtx.lineWidth=lw;targetCtx.strokeStyle=stroke;targetCtx.stroke()}
 };
 const cornerBracket=(x,y,sx,sy,len,color)=>{
  targetCtx.save();targetCtx.strokeStyle=color;targetCtx.lineWidth=1.5;targetCtx.beginPath();
  targetCtx.moveTo(x,y+sy*len);targetCtx.lineTo(x,y);targetCtx.lineTo(x+sx*len,y);targetCtx.stroke();
  targetCtx.restore()
 };
 const northShield=(x,y,r,color,fill=null)=>{
  targetCtx.beginPath();targetCtx.moveTo(x,y-r);
  targetCtx.lineTo(x+r*.84,y-r*.55);targetCtx.lineTo(x+r*.72,y+r*.18);
  targetCtx.quadraticCurveTo(x+r*.4,y+r*.78,x,y+r);
  targetCtx.quadraticCurveTo(x-r*.4,y+r*.78,x-r*.72,y+r*.18);
  targetCtx.lineTo(x-r*.84,y-r*.55);targetCtx.closePath();
  if(fill){targetCtx.fillStyle=fill;targetCtx.fill()}
  if(color){targetCtx.lineWidth=1.05;targetCtx.strokeStyle=color;targetCtx.stroke()}
 };
 const spearhead=(x,y,r,angle,color,stroke=null)=>{
  targetCtx.save();targetCtx.translate(x,y);targetCtx.rotate(angle);
  targetCtx.beginPath();targetCtx.moveTo(0,-r);targetCtx.lineTo(r*.38,-r*.05);
  targetCtx.lineTo(0,r*.34);targetCtx.lineTo(-r*.38,-r*.05);targetCtx.closePath();
  if(color){targetCtx.fillStyle=color;targetCtx.fill()}
  if(stroke){targetCtx.lineWidth=.9;targetCtx.strokeStyle=stroke;targetCtx.stroke()}
  targetCtx.restore()
 };
 const knot=(x,y,s,color)=>{
  targetCtx.save();targetCtx.strokeStyle=color;targetCtx.lineWidth=1;targetCtx.lineJoin='miter';
  targetCtx.beginPath();
  targetCtx.moveTo(x-s,y);targetCtx.lineTo(x,y-s*.55);targetCtx.lineTo(x+s,y);targetCtx.lineTo(x,y+s*.55);targetCtx.closePath();
  targetCtx.moveTo(x-s*.55,y);targetCtx.lineTo(x+s*.55,y);
  targetCtx.moveTo(x,y-s*.55);targetCtx.lineTo(x,y+s*.55);
  targetCtx.stroke();targetCtx.restore()
 };

 targetCtx.clearRect(0,0,w,h);
 // 冷调风化铁蓝底 + 灰蓝描边与暖黄铜高光，呈现北地旧铁与骨白铭刻质感
 const bg=targetCtx.createLinearGradient(0,0,w*.68,h);
 bg.addColorStop(0,th.top);bg.addColorStop(.42,th.mid);bg.addColorStop(1,th.bot);
 box(2,2,w-4,h-4,18,bg,th.edgeOuter,2.6);
 box(4.5,4.5,w-9,h-9,15.5,null,th.edge,1.25);
 box(10,10,w-20,h-20,12,null,th.inner,.9);

 // 新献礼模式增加一层内缘暖金微晕，不增加额外重绘帧
 if(themeName==='offering'){
  box(7.5,7.5,w-15,h-15,13.5,null,'#e2be7855',1.0)
 }

 // 细腻铜锈与拉丝暗影
 const wash=targetCtx.createLinearGradient(0,0,w,h);
 wash.addColorStop(0,th.patina);wash.addColorStop(.5,'#00000000');wash.addColorStop(1,'#8b6f471c');
 box(10,10,w-20,h-20,12,wash,null);
 const rimShade=targetCtx.createLinearGradient(0,10,0,h-10);
 rimShade.addColorStop(0,'rgba(4,9,11,0.34)');rimShade.addColorStop(.08,'rgba(0,0,0,0)');
 rimShade.addColorStop(.90,'rgba(0,0,0,0)');rimShade.addColorStop(1,'rgba(4,9,11,0.42)');
 box(10,10,w-20,h-20,12,rimShade,null);

 // 顶部与底部刻线及北地绳结、矛尖饰
 for(const y of [8,h-8]){
  const g=targetCtx.createLinearGradient(w*.18,0,w*.82,0);
  g.addColorStop(0,'#b6c6ce00');g.addColorStop(.5,th.glow);g.addColorStop(1,'#b6c6ce00');
  line(w*.18,y,w*.82,y,g,1.05);
  knot(w/2,y,themeName==='offering'?7.4:6.4,th.glow);
  spearhead(w*.18,y,3.4,Math.PI*.5,th.gem,th.edgeOuter);
  spearhead(w*.82,y,3.4,-Math.PI*.5,th.gem,th.edgeOuter)
 }
 // 风化刻痕与北地圆盾侧饰（低饱和、不干扰阅读）
 if(h>=240){
  const step=28;
  for(let y=56;y<=h-56;y+=step){
   const major=((y-56)/step)%4===0;
   const len=major?5.5:3;
   const col=major?'#9bb4c05c':'#758d9b38';
   line(10,y,10+len,y,col,major?.9:.7);
   line(w-10,y,w-10-len,y,col,major?.9:.7)
  }
 }else{
  for(let x=64;x<=w-64;x+=48){
   const major=((x-64)/48)%3===0;
   const len=major?4.5:2.5;
   const col=major?'#9bb4c054':'#758d9b32';
   line(x,10,x,10+len,col,major?.85:.65);
   line(x,h-10,x,h-10-len,col,major?.85:.65)
  }
 }
 northShield(12.5,h/2,4.8,th.edge,th.bot);
 line(12.5,h/2-2.4,12.5,h/2+2.4,th.gem,.8);

 // 灰蓝角饰、黄铜铆钉与盾矛纹样
 cornerBracket(13,13,1,1,14,th.edge);
 cornerBracket(w-13,13,-1,1,14,th.edge);
 cornerBracket(13,h-13,1,-1,14,th.edge);
 cornerBracket(w-13,h-13,-1,-1,14,th.edge);
 for(const x of [24,w-24]){diamond(x,9,2.8,th.gem);diamond(x,h-9,2.8,th.gem)}
}

function instrument(group,name,width,position,logicalWidth,logicalHeight){
 const w=logicalWidth,h=logicalHeight,scale=2;
 const canvas=makeOffscreen(w*scale,h*scale);
 canvas.width=w*scale;canvas.height=h*scale;
 const ctx=canvas.getContext('2d',{alpha:true});
 ctx.scale(scale,scale);
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 tex.anisotropy=4;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 const plane=new T.Mesh(new T.PlaneGeometry(width,width*h/w),new T.MeshBasicMaterial({
  map:tex,transparent:true,depthWrite:false,depthTest:false,alphaTest:.02,toneMapped:false
 }));
 plane.name=name;plane.position.set(...position);plane.lookAt(0,0,0);
 plane.renderOrder=12;group.add(plane);
 let zones=[],focused=null,currentFont='';
 const plateCache=new Map();

 function setFont(size,bold){
  const f=(bold?'bold ':'500 ')+size+'px '+fontFamily;
  if(currentFont!==f){currentFont=f;ctx.font=f}
 }
 function measure(str,size,bold){
  setFont(size,bold);
  return ctx.measureText(str).width
 }
 function fitSize(str,baseSize,max,minSize=12,bold=false){
  if(!str||max<=0)return baseSize;
  const w0=measure(str,baseSize,bold);
  if(w0<=max)return baseSize;
  const floorSize=Math.min(baseSize,minSize);
  const est=clamp(Math.floor(baseSize*max/Math.max(1,w0)*2)/2,floorSize,baseSize);
  if(measure(str,est,bold)<=max)return est;
  let s=est;
  while(s>floorSize&&measure(str,s,bold)>max)s=Math.max(floorSize,s-.5);
  return s
 }
 function ellipsize(str,max,size,bold){
  if(measure(str,size,bold)<=max)return str;
  let out=str;
  while(out.length>1&&measure(out+'…',size,bold)>max)out=out.slice(0,-1);
  return out+'…'
 }
 function wrapLines(str,max,size,bold,maxLines=2){
  if(!str)return [''];
  if(measure(str,size,bold)<=max)return [str];
  const lines=[];
  let cur='',lastBreak=-1;
  for(let i=0;i<str.length;i++){
   const ch=str[i];
   const cand=cur+ch;
   if(measure(cand,size,bold)<=max||cur.length===0){
    cur=cand;
    if(breakAfter.test(ch))lastBreak=cur.length;
    continue
   }
   // 避免行首出现标点，尽量在自然分隔符处断行
   if(noStartPunc.test(ch)){
    cur=cand;
    lines.push(cur);
    cur='';lastBreak=-1;
    continue
   }
   if(lastBreak>=Math.ceil(cur.length*.45)){
    lines.push(cur.slice(0,lastBreak).trimEnd());
    cur=(cur.slice(lastBreak)+ch).trimStart();
   }else{
    lines.push(cur.trimEnd());
    cur=ch.trimStart();
   }
   lastBreak=-1;
   for(let k=0;k<cur.length;k++)if(breakAfter.test(cur[k]))lastBreak=k+1;
   if(lines.length===maxLines-1){
    const rest=cur+str.slice(i+1);
    lines.push(rest.trim());
    return lines
   }
  }
  if(cur)lines.push(cur.trimEnd());
  return lines
 }
 function box(x,y,a,b,r,fill,border,stroke=1){
  ctx.beginPath();ctx.roundRect(x,y,a,b,r);
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(border){ctx.lineWidth=stroke;ctx.strokeStyle=border;ctx.stroke()}
 }
 function dashedBox(x,y,a,b,r,fill,border,stroke=1){
  ctx.save();ctx.setLineDash([4,4]);box(x,y,a,b,r,fill,border,stroke);ctx.restore()
 }
 function line(x,y,x2,y2,color='#4d6063',weight=1){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.stroke()
 }
 function diamond(x,y,r,color=gold,stroke=null,lw=1){
  ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r*.76,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r*.76,y);ctx.closePath();
  if(color){ctx.fillStyle=color;ctx.fill()}
  if(stroke){ctx.lineWidth=lw;ctx.strokeStyle=stroke;ctx.stroke()}
 }
 function cornerBracket(x,y,sx,sy,len,color,lw=1.4){
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=lw;ctx.beginPath();
  ctx.moveTo(x,y+sy*len);ctx.lineTo(x,y);ctx.lineTo(x+sx*len,y);ctx.stroke();
  ctx.restore()
 }
 function star8(x,y,r,fill,stroke,lw=1.2){
  ctx.beginPath();
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4-Math.PI/2,rad=i%2===0?r:r*.68;
   const px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad;
   if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py)
  }
  ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(stroke){ctx.lineWidth=lw;ctx.strokeStyle=stroke;ctx.stroke()}
 }
 // 自适应单行标签：先按宽度等比缩字号，避免横向压扁 CJK 字体，仅在极端超长时才截断
 function label(value,x,y,size=18,color=pale,bold=false,align='left',max=w-40,minSize=null){
  let str=String(value??'');
  const floorSize=minSize!=null?minSize:Math.max(11.5,Math.round(size*.72*2)/2);
  const chosen=fitSize(str,size,max,floorSize,bold);
  setFont(chosen,bold);
  if(measure(str,chosen,bold)>max)str=ellipsize(str,max,chosen,bold);
  ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;
  if(color!==ink){
   ctx.save();ctx.shadowColor='rgba(4,9,11,0.58)';ctx.shadowOffsetY=1;ctx.shadowBlur=1.8;
   ctx.fillText(str,x,y);ctx.restore()
  }else ctx.fillText(str,x,y)
 }
 // 自适应多行标签：优先保证全文完整可读（如 36 字议案目标、技能说明、防御目标）
 function wrapLabel(value,x,y,max,size=16,lineHeight=19,color=pale,bold=false,align='left',maxLines=2,minSize=12){
  const str=String(value??'').trim();
  if(!str)return 0;
  let chosen=size,lines=wrapLines(str,max,chosen,bold,maxLines);
  while(chosen>minSize&&(lines.length>maxLines||measure(lines[lines.length-1],chosen,bold)>max)){
   chosen=Math.max(minSize,chosen-.5);
   lines=wrapLines(str,max,chosen,bold,maxLines)
  }
  if(lines.length>maxLines)lines=lines.slice(0,maxLines);
  if(measure(lines[lines.length-1],chosen,bold)>max){
   lines[lines.length-1]=ellipsize(lines[lines.length-1],max,chosen,bold)
  }
  const lh=lines.length>1?Math.max(chosen+2.5,lineHeight*(chosen/size)):lineHeight;
  const startY=lines.length===1?y:y-((lines.length-1)*lh)/2;
  setFont(chosen,bold);
  ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;
  if(color!==ink){
   ctx.save();ctx.shadowColor='rgba(4,9,11,0.56)';ctx.shadowOffsetY=1;ctx.shadowBlur=1.6;
   for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,startY+i*lh);
   ctx.restore()
  }else{
   for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,startY+i*lh)
  }
  return lines.length
 }
 function meter(x,y,a,b,f,color,track='#142228',gloss=false,ticks=false){
  const ratio=clamp(Number(f)||0,0,1);
  box(x,y,a,b,b/2,track,'#475a5e66',.8);
  if(ratio>0){
   const fw=Math.min(a,Math.max(b,a*ratio));
   box(x,y,fw,b,b/2,color);
   if(gloss&&b>=6)line(x+b/2,y+1.5,x+fw-b/2,y+1.5,'#efe6d240',1)
  }
  if(ticks&&a>=60){
   for(const p of [.25,.5,.75]){
    const tx=x+a*p;
    line(tx,y+.6,tx,y+b-.6,'#09131766',.9)
   }
  }
 }
 function pill(x,y,a,b,text,bg,edge,color,size=13,minSize=10.5){
  box(x,y,a,b,b/2,bg,edge,1.1);
  label(text,x+a/2,y+b/2+.5,size,color,true,'center',a-8,minSize)
 }
 function keycap(x,y,a,b,text,tone='gold'){
  const edge=tone==='mint'?'#8abcb2':tone==='dim'?'#64777b':'#d9b775';
  const top=tone==='mint'?'#23403d':tone==='dim'?'#1a272c':'#3a2e1c';
  const bot=tone==='mint'?'#142726':tone==='dim'?'#111a1e':'#221b11';
  const g=ctx.createLinearGradient(x,y,x,y+b);
  g.addColorStop(0,top);g.addColorStop(1,bot);
  box(x,y,a,b,4.5,g,edge,1.1);
  line(x+4,y+1.4,x+a-4,y+1.4,'#efe6d236',.8);
  label(text,x+a/2,y+b/2+.5,b<=18?11:13.5,pale,true,'center',a-4,9.5)
 }
 function lockIcon(x,y,r,color='#9aa8ab'){
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.6;
  ctx.beginPath();ctx.arc(0,-r*.28,r*.42,Math.PI,0);ctx.stroke();
  box(-r*.62,-r*.18,r*1.24,r*.98,2,null,color,1.5);
  ctx.beginPath();ctx.arc(0,r*.28,r*.14,0,Math.PI*2);ctx.fill();
  ctx.restore()
 }
 function dropIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(0,-r);
  ctx.bezierCurveTo(r*.92,-r*.05,r*.88,r*.92,0,r*.96);
  ctx.bezierCurveTo(-r*.88,r*.92,-r*.92,-r*.05,0,-r);ctx.fill();
  ctx.restore()
 }
 function forgeIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.32,-r*.32);ctx.lineTo(r,0);ctx.lineTo(r*.32,r*.32);
  ctx.lineTo(0,r);ctx.lineTo(-r*.32,r*.32);ctx.lineTo(-r,0);ctx.lineTo(-r*.32,-r*.32);ctx.closePath();ctx.fill();
  ctx.restore()
 }
 function crowdIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;
  ctx.beginPath();ctx.arc(-r*.36,-r*.34,r*.32,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(r*.38,-r*.24,r*.26,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.moveTo(-r*.92,r*.85);ctx.quadraticCurveTo(-r*.36,r*.02,r*.22,r*.85);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(-r*.05,r*.85);ctx.quadraticCurveTo(r*.4,r*.14,r*.92,r*.85);ctx.closePath();ctx.fill();
  ctx.restore()
 }
 function boltIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(r*.18,-r);ctx.lineTo(-r*.62,r*.08);ctx.lineTo(r*.06,r*.08);
  ctx.lineTo(-r*.22,r);ctx.lineTo(r*.68,-r*.14);ctx.lineTo(-r*.02,-r*.14);ctx.closePath();ctx.fill();
  ctx.restore()
 }
 function powerGlyph(id,x,y,r,color){
  if(id===0)dropIcon(x,y,r,color);
  else if(id===1)forgeIcon(x,y,r,color);
  else if(id===2)crowdIcon(x,y,r,color);
  else boltIcon(x,y,r,color)
 }
 function shieldIcon(x,y,r,color,fill=null){
  ctx.save();ctx.translate(x,y);
  ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.84,-r*.58);ctx.lineTo(r*.72,r*.16);
  ctx.quadraticCurveTo(r*.42,r*.78,0,r);ctx.quadraticCurveTo(-r*.42,r*.78,-r*.72,r*.16);
  ctx.lineTo(-r*.84,-r*.58);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
  ctx.restore()
 }
 function swordIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(-r*.75,r*.75);ctx.lineTo(r*.75,-r*.75);ctx.moveTo(r*.75,r*.75);ctx.lineTo(-r*.75,-r*.75);ctx.stroke();
  ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(-r*.72,r*.28);ctx.lineTo(-r*.28,r*.72);ctx.moveTo(r*.72,r*.28);ctx.lineTo(r*.28,r*.72);ctx.stroke();
  ctx.restore()
 }
 function truceIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,0,r*.76,0,Math.PI*2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-r*.34,r*.36);ctx.quadraticCurveTo(0,-r*.05,r*.38,-r*.38);ctx.stroke();
  ctx.fillStyle=color;
  ctx.beginPath();ctx.ellipse(-r*.18,r*.02,r*.24,r*.11,-.65,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.ellipse(r*.16,-r*.14,r*.24,r*.11,.55,0,Math.PI*2);ctx.fill();
  ctx.restore()
 }
 function crosshairIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.lineWidth=1.35;
  ctx.beginPath();ctx.arc(0,0,r*.64,0,Math.PI*2);ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0,-r);ctx.lineTo(0,-r*.36);ctx.moveTo(0,r);ctx.lineTo(0,r*.36);
  ctx.moveTo(-r,0);ctx.lineTo(-r*.36,0);ctx.moveTo(r,0);ctx.lineTo(r*.36,0);ctx.stroke();
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,1.5,0,Math.PI*2);ctx.fill();
  ctx.restore()
 }
 function crownIcon(x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(-r*.82,r*.56);ctx.lineTo(-r*.92,-r*.32);ctx.lineTo(-r*.36,r*.08);
  ctx.lineTo(0,-r*.72);ctx.lineTo(r*.36,r*.08);ctx.lineTo(r*.92,-r*.32);ctx.lineTo(r*.82,r*.56);ctx.closePath();ctx.fill();
  ctx.restore()
 }
 function emblem(x,y){
  ctx.save();ctx.translate(x,y);
  // 北地圆盾与矛尖纹章
  ctx.strokeStyle=bronze;ctx.lineWidth=1.35;
  ctx.beginPath();ctx.arc(0,0,12.2,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#93a9b5';ctx.lineWidth=1;
  ctx.beginPath();ctx.arc(0,0,9.2,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle=gold;ctx.lineWidth=1.1;
  ctx.beginPath();ctx.moveTo(-6.6,-3.2);ctx.lineTo(-2.4,0);ctx.lineTo(-6.6,3.2);
  ctx.moveTo(6.6,-3.2);ctx.lineTo(2.4,0);ctx.lineTo(6.6,3.2);ctx.stroke();
  ctx.fillStyle=gold;
  ctx.beginPath();ctx.moveTo(0,-16.5);ctx.lineTo(3.4,-7);ctx.lineTo(0,-2.4);ctx.lineTo(-3.4,-7);ctx.closePath();ctx.fill();
  ctx.fillStyle=goldBright;ctx.beginPath();ctx.arc(0,0,2.5,0,Math.PI*2);ctx.fill();
  ctx.restore()
 }
 function body(key,themeName='gold'){
  focused=key;zones=[];currentFont='';
  if(typeof ctx.drawImage==='function'){
   let cached=plateCache.get(themeName);
   if(!cached){
    const off=makeOffscreen(w*scale,h*scale);
    if(off){
     const octx=off.getContext('2d',{alpha:true});
     if(octx){
      octx.scale(scale,scale);
      paintPlate(octx,w,h,themeName);
      cached=off;plateCache.set(themeName,cached)
     }
    }
   }
   if(cached){
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(cached,0,0,w,h);
    return
   }
  }
  paintPlate(ctx,w,h,themeName)
 }
 function title(name,info,shade=mint){
  emblem(39,36);
  label(name,66,37,23,goldBright,true,'left',132,17);
  label(info,w-22,38,16,shade,true,'right',176,12.5);
  line(22,60,w-22,60,'#8b6f4762',1)
 }
 function button(key,x,y,a,b,str,caption='',color=pale,active=false,enabled=true,opts=null){
  const hovering=focused===key,hot=enabled&&(hovering||active);
  const activeSoft=!enabled&&active;
  const activeEdge=opts?.edge||gold;
  const activeTop=opts?.top||'#cca565',activeBot=opts?.bot||'#99743d';
  const edge=hovering&&enabled?goldBright:active?activeEdge:enabled?'#6d7d7d':'#415256';
  const g=ctx.createLinearGradient(x,y,x,y+b);
  g.addColorStop(0,hovering&&enabled?'#efd9aa':active&&enabled?activeTop:activeSoft?(opts?.softTop||'#253939'):enabled?'#24363c':'#172328');
  g.addColorStop(1,hovering&&enabled?'#c9a15c':active&&enabled?activeBot:activeSoft?(opts?.softBot||'#142224'):enabled?'#132127':'#10191d');
  ctx.save();
  if(hovering&&enabled){ctx.shadowColor='#e6c68158';ctx.shadowBlur=9}
  else if(active){ctx.shadowColor=(opts?.glow||'#bfa06a2e');ctx.shadowBlur=4.5}
  box(x,y,a,b,9,g,edge,hovering&&enabled?2.1:active?1.65:1.15);
  ctx.restore();
  if(enabled||activeSoft)line(x+10,y+1.8,x+a-10,y+1.8,hot?'#fff5de55':'#efe6d220',.9);
  if(hovering&&enabled){
   // 聚焦内框与双侧菱印，强化 Quest 射线命中反馈
   box(x+2.6,y+2.6,a-5.2,b-5.2,7,null,'#101c2055',1);
   diamond(x+9.5,y+b/2,3.4,ink);diamond(x+a-9.5,y+b/2,3.4,ink);
   cornerBracket(x+4,y+4,1,1,6,ink,1.2);cornerBracket(x+a-4,y+4,-1,1,6,ink,1.2);
   cornerBracket(x+4,y+b-4,1,-1,6,ink,1.2);cornerBracket(x+a-4,y+b-4,-1,-1,6,ink,1.2)
  }
  const fontSize=opts?.size||18,capSize=opts?.capSize||13.5;
  const textX=opts?.textX??(x+a/2);
  const inkOnHot=hovering&&enabled?ink:(opts?.hotInk||ink);
  const showCue=hovering&&enabled&&opts?.hoverCue&&a>=150;
  const padSide=hovering&&enabled?28:(showCue?48:18);
  const strMax=Math.max(40,a-padSide);
  const mainColor=hot?inkOnHot:activeSoft?pale:enabled?color:'#a0afb3';
  const subColor=hot?inkOnHot:activeSoft?(opts?.edge||mint):enabled?dim:'#92a2a6';
  label(str,textX,y+b/2-(caption?11:0),fontSize,mainColor,true,'center',strMax,opts?.minSize??12.5);
  if(caption)label(caption,textX,y+b/2+12.5,capSize,subColor,active&&!hovering,'center',a-12,10.5);
  if(showCue){
   pill(x+a-48,y+b/2-9,38,18,opts.hoverCue,'#101c20cc','#101c20',goldBright,10.5,9.5)
  }
  if(opts?.bar!=null&&opts.bar>0){
   meter(x+10,y+b-5.5,a-20,3.2,opts.bar,hovering&&enabled?ink:activeEdge,'#0c161a99')
  }
  zones.push({key:enabled?key:'panel',x,y,a,b})
 }
 function addZone(key,x,y,a,b){zones.push({key,x,y,a,b})}
 function pick(uv){
  const a=uv.x*w,b=(1-uv.y)*h;
  return zones.find(r=>a>=r.x&&a<=r.x+r.a&&b>=r.y&&b<=r.y+r.b)?.key||'panel'
 }
 let previous='';
 return {plane,ctx,box,dashedBox,line,label,wrapLabel,measure,fitSize,meter,pill,keycap,diamond,star8,cornerBracket,button,title,addZone,pick,
  lockIcon,powerGlyph,shieldIcon,swordIcon,truceIcon,crosshairIcon,crownIcon,
  draw(key,signature,draw,themeName='gold'){
   const next=sigKey(key,themeName,signature);
   if(next===previous)return;
   previous=next;body(key,themeName);draw();tex.needsUpdate=true
  }}
}

function altarCmdSig(cmd){
 if(cmd==null)return '';
 try{return JSON.stringify(cmd)}catch{return String(cmd)}
}
function readAltarPages(t){
 try{
  const pages=altarPages(t);
  return Array.isArray(pages)?pages:[]
 }catch{return []}
}
let familyPageErrorLogged=false;
function familyFallbackPage(){
 return {key:'family',label:'家族',note:'家族记录暂不可用',rows:[{title:'家族记录暂不可用',desc:'当前仅保留只读提示 可稍后再查看',meta:'只读提示'}]}
}
function readSocialPages(t){
 try{
  const pages=socialPages(t);
  const list=Array.isArray(pages)?pages.slice():[];
  if(t?.family&&!list.some(p=>p&&p.key==='family')){
   try{
    const page=familyPage(t);
    list.push(page||familyFallbackPage())
   }catch(err){
    if(!familyPageErrorLogged){familyPageErrorLogged=true;console.error('家族记录读取失败',err)}
    list.push(familyFallbackPage())
   }
  }
  return list
 }catch{return []}
}
function buildAltarScreens(pages){
 const screens=[];
 for(const page of pages){
  if(!page)continue;
  const rows=Array.isArray(page.rows)?page.rows:[];
  if(!rows.length){screens.push({page,rows:[],start:0,total:0});continue}
  for(let i=0;i<rows.length;i+=3)screens.push({page,rows:rows.slice(i,i+3),start:i,total:rows.length});
 }
 return screens
}
function altarScreenSig(screen){
 if(!screen)return '';
 const page=screen.page||{},rows=screen.rows||[];
 let out=String(page.key??'')+'\x1f'+String(page.label??'')+'\x1f'+String(page.note??'')+'\x1f'+String(screen.start??0)+'/'+String(screen.total??0)+'\x1e'+rows.length;
 for(const row of rows){
  const r=row||{};
  out+='\x1f'+[r.title,r.desc,r.meta,r.button,r.reason,r.element,altarCmdSig(r.cmd)].map(sigPart).join('\x1e')
 }
 return out
}

export function createPanel(){
 const group=new T.Group();group.name='北境诸族 · 空间控制台';
 const left=instrument(group,'文明',.363,[-.615,-.126,-.932],cardW,cardH);
 const right=instrument(group,'居民',.363,[.615,-.126,-.932],cardW,cardH);
 const top=instrument(group,'战况',.90,[0,.398,-1.02],topW,topH);
 const bottom=instrument(group,'手柄提示',.748,[0,-.685,-.901],botW,botH);
 const sheets=[left,right,bottom,top],planes=sheets.map(s=>s.plane);
 const cast=new T.Raycaster(),hits=[];
 function hit(ray){
  if(!ray||!group.visible)return null;
  group.updateWorldMatrix(true,true);
  cast.ray.copy(ray);hits.length=0;cast.intersectObjects(planes,false,hits);
  const h=hits[0];if(!h)return null;
  const picked=sheets[planes.indexOf(h.object)].pick(h.uv);
  if(timeOpen&&picked!=='panel'&&picked!=='pause'&&!isTimeKey(picked))return {key:'panel',point:h.point,distance:h.distance};
  return {key:picked,point:h.point,distance:h.distance}
 }
 let altarOpen=false,menuKind='altar',altarScreen=0,altarScreenTotal=0,altarScreens=[],altarData=null,altarCurrent=null;
 let altarEntries=[];
 let timeOpen=false,timeUnit='day',timeText='1',timeFresh=true;
 const timeLimit=()=>timeUnit==='year'?1000:4000;
 const timeValue=()=>{const n=Number(timeText);return Number.isInteger(n)?n:0};
 function openTimePanel(){
  timeOpen=true;
  const max=timeLimit(),n=timeValue();
  timeText=String(n>=1&&n<=max?n:1);
  timeFresh=true
 }
 function closeTimePanel(){timeOpen=false}
 function timeEdit(k){
  if(k==='timeDay'||k==='timeYear'){
   const unit=k==='timeYear'?'year':'day';
   if(timeUnit!==unit){timeUnit=unit;if(timeValue()>timeLimit())timeText=String(timeLimit());timeFresh=true}
   return {type:'input'}
  }
  if(k==='timePlus10'||k==='timePlus1'||k==='timeMinus1'||k==='timeMinus10'){
   const d=k==='timePlus10'?10:k==='timePlus1'?1:k==='timeMinus1'?-1:-10;
   timeText=String(clamp((timeValue()||0)+d,1,timeLimit()));timeFresh=true;
   return {type:'input'}
  }
  if(k==='timeClear'){timeText='0';timeFresh=true;return {type:'input'}}
  if(k==='timeBackspace'){timeText=timeText.length>1?timeText.slice(0,-1):'0';timeFresh=false;return {type:'input'}}
  const dm=/^timeDigit([0-9])$/.exec(k);
  if(dm){
   const d=dm[1],max=timeLimit();
   if(timeFresh){timeText=d;timeFresh=false}
   else{
    const next=(timeText==='0'?'':timeText)+d;
    if(Number(next)<=max)timeText=next
   }
   return {type:'input'}
  }
  return null
 }
 function timeAction(k){
  if(k==='time'){
   if(timeOpen){closeTimePanel();return {type:'close'}}
   if(altarOpen)closeMenu();
   openTimePanel();return {type:'open'}
  }
  if(!timeOpen)return null;
  if(k==='timeBack'){closeTimePanel();return {type:'close'}}
  if(k==='timeConfirm'){
   const amount=timeValue(),max=timeLimit();
   if(!(amount>=1&&amount<=max))return {type:'error',message:'跳跃数量需为 1 至 '+max};
   return {type:'jump',amount,unit:timeUnit}
  }
  if(k==='pause')return {type:'key',key:'pause'};
  const edited=timeEdit(k);
  return edited||null
 }
 function closeMenu(){
  altarOpen=false;altarScreen=0;altarScreenTotal=0;altarScreens=[];altarData=null;altarCurrent=null;altarEntries=[]
 }
 function altarAction(k){
  if((k==='altar'||k==='society')&&timeOpen)closeTimePanel();
  if(k==='altar'||k==='society'){
   if(altarOpen&&menuKind===k){closeMenu();return {type:'close',open:false}}
   altarOpen=true;menuKind=k;altarScreen=0;altarScreenTotal=0;altarScreens=[];altarData=null;altarCurrent=null;altarEntries=[];
   return {type:'open',kind:k,open:true}
  }
  if(!altarOpen)return null;
  if(k==='altarBack'){
   closeMenu();
   return {type:'back'}
  }
  if(k==='altarPrev'||k==='altarNext'){
   if(altarScreenTotal>1)altarScreen=(altarScreen+(k==='altarNext'?1:altarScreenTotal-1))%altarScreenTotal;
   return {type:'page',screen:altarScreen,total:altarScreenTotal}
  }
  if(/^altarTab[0-5]$/.test(k)){
   const index=altarScreens.findIndex(v=>v.page===altarData?.[Number(k.slice(-1))])
   if(index>=0)altarScreen=index
   return {type:'page',screen:altarScreen,total:altarScreenTotal}
  }
  const m=/^altarRow(\d)$/.exec(k);
  if(m){
   const entry=altarEntries[Number(m[1])];
   if(entry&&entry.clickable&&entry.cmd){
    // 点开另一位家人时从档案抬头开始读。翻阅往事时保留当前屏，便于连续翻页。
    if(entry.cmd.op==='family'&&['adult','child','nextChild','nextAdult','home','lineage','lineageBack'].includes(entry.cmd.act)){
     const first=altarScreens.findIndex(v=>v.page.key==='family')
     if(first>=0)altarScreen=first
    }
    return {type:menuKind==='society'?'society':'rite',cmd:entry.cmd}
   }
   return null
  }
  return null
 }
 function altarInfo(){
  return {open:altarOpen,kind:menuKind,screen:altarScreen,total:altarScreenTotal,page:altarCurrent?.page||null}
 }
 function update(t,selected,speed,hoverKey,message,hoverId,aiText,commandStatus=''){
  const tl=readTimeline(t,speed);
  speed=tl.speed;
  const n=selected.size,g=t.pending,season=t.season?.name||'',
   progress=pct(t.progress),ritualRatio=clamp((Number(t.ritual)||0)/Math.max(1,Number(t.need)||1),0,1),
   ritual=pct(ritualRatio),ritualReady=!g&&(Number(t.ritual)||0)>=(Number(t.need)||1),
   forest=Math.round(t.forest),curFood=floor(t.food),curWood=floor(t.wood),curPower=floor(t.power),
   needFood=Number(t.cost)||0,needWood=4,
   missFood=Math.max(0,(needFood+5)-curFood),missWood=Math.max(0,needWood-curWood),
   pendingKey=g?[g.kind,g.gain,g.inc]:[ritual,ritualReady?1:0,ritualReady?missFood:needFood,ritualReady?missWood:0];

  // 神明阶位与渐进神迹解锁（兼容预合并 sim 对象的安全默认）
  const powerNames=[powers[0]||'甘霖',powers[1]||'巧工',powers[2]||'召民',powers[3]||'雷霆'];
  const powerCosts=[costs[0]??5,costs[1]??7,costs[2]??10,costs[3]??9];
  const rank=clamp(Math.floor(Number(t.rank)||1),1,4);
  const divinity=Math.max(0,Math.floor(Number(t.divinity)||0));
  const rankTitle=['火种守护者','密林守望者','海潮之主','风暴之王'][rank-1];
  const nextGate=rank<4?rankGates[rank]:rankGates[3];
  const prevGate=rankGates[rank-1];
  const rankProg=rank>=4?1:clamp((divinity-prevGate)/Math.max(1,nextGate-prevGate),0,1);

  // 战况遥测（过滤已死亡与撤退单位）
  const war=t.war||null;
  const societyOn=!!t.society;
  const factionId=societyOn&&Number.isInteger(t.society?.player)?t.society.player:null;
  const identity=factionAt(factionId);
  const attackerId=Number.isInteger(war?.attacker)?war.attacker:null;
  const attacker=factionAt(attackerId);
  const enemyLabel=attacker?attacker.name+'·'+attacker.god:'敌神';
  const enemyShort=attacker?attacker.god:'敌神';
  const enemyColor=attacker?attacker.color:crimson;
  const socText=str=>societyOn?String(str??'').replace(/烬旗部/g,enemyLabel).replace(/烬旗/g,enemyShort):String(str??'');
  const units=Array.isArray(war?.units)?war.units:[];
  const live=units.filter(u=>u&&!u.dead&&!u.retreat);
  let wolves=0,raiders=0,bosses=0;
  for(const u of live){if(u.kind==='wolf')wolves++;else if(u.kind==='raider')raiders++;else if(u.kind==='boss')bosses++}
  const liveCount=live.length;
  const focusUnit=(war?.focus!=null?live.find(u=>u.id===war.focus):null)||live.find(u=>u.kind==='boss')||live[0]||null;
  const enemyMode=war?.enemy||'truce';
  const stance=war?.stance||null;
  const stanceLeft=war?.deadline?Math.max(0,Math.ceil(war.deadline-t.time)):0;
  const truceLeft=war?.truceUntil?Math.max(0,Math.ceil(war.truceUntil-t.time)):0;
  const demandLeft=war?.demandUntil?Math.max(0,Math.ceil(war.demandUntil-t.time)):0;
  const integrity=Math.round(clamp(war?.integrity??100,0,100));
  const relation=Math.round(clamp(war?.relation??50,0,100));
  const kills=Math.floor(war?.kills||0);
  const bossKills=Math.floor(war?.bossKills||0);
  const defenders=Math.floor(war?.defenders||0);
  const warName=socText(war?.name)||'边境安宁';
  const warDetail=socText(war?.detail)||(liveCount?'点击左侧定位首要威胁':'聚落平稳，可筹备防御');
  const statusTag=liveCount>0?'来袭':(enemyMode==='demand'&&demandLeft>0)?'索贡':truceLeft>0?'停战':'安宁';
  const warTheme=statusTag==='来袭'?'raid':statusTag==='索贡'?'demand':statusTag==='停战'?'truce':'gold';
  const canGuard=curWood>=4,canHunt=curFood>=5,canParley=curFood>=10;

  const timed=[0,1].map(i=>Math.max(0,Math.ceil(t.buff?.[i]||0)));
  const buffMax=[0,1].map(i=>Math.max(12,12+2*(t.relic?.[i]||0),timed[i]));
  const thunderCd=Math.max(0,Math.ceil(Number(t.cooldown)||0));
  const isUnlocked=id=>typeof t.unlocked==='function'?!!t.unlocked(id):(id<rank);
  const canCast=id=>typeof t.canCast==='function'?!!t.canCast(id):(
   isUnlocked(id)&&curPower>=powerCosts[id]&&(id===3?(liveCount>0&&thunderCd===0):id===2?t.count<maxPop:timed[id]===0)
  );
  const unlockedArr=[0,1,2,3].map(isUnlocked);
  const canCastArr=[0,1,2,3].map(canCast);

  // 社会模式（t.society）使用文明阶段与分工名称；旧模式保持原 sim 数据
  const stageName=societyOn?(t.stageName??stages[t.level]??''):(stages[t.level]||'');
  const upgradeName=societyOn?(t.upgradeName??upgrades[t.level]??''):(upgrades[t.level]||'');
  const upgradeEffect=societyOn?(t.upgradeEffect??effects[t.level]??''):(effects[t.level]||'');
  const jobNames=societyOn&&Array.isArray(t.jobNames)&&t.jobNames.length>=4?t.jobNames:jobs;
  const levelNow=clamp(Math.floor(Number(t.level)||0),0,5);
  const earlySociety=societyOn&&levelNow<2;
  const trust=clamp(Math.round(Number(t.society?.trust)||0),0,100);
  const housing=Math.max(0,Math.round(Number(t.society?.housing)||0));
  const socRelation=Number.isFinite(Number(t.society?.relation))?clamp(Math.round(Number(t.society.relation)),0,100):null;
  const dawn=clamp(Math.floor(Number(t.society?.dawn)||0),0,3);
  const paleo=societyOn&&levelNow===0&&dawn<3;
  const dawnFallback=[{title:'荒野露宿',detail:'尚无火种、住房与祭坛，族人只能露宿荒野'},{title:'取火成功',detail:'火种已燃，仍需避风住处'},{title:'第一处树枝避风窝棚',detail:'窝棚搭起，可逐渐安置族人'},{title:'围火结族',detail:'火种传承，可祭火议事'}][dawn];
  const dawnInfo=t.dawnInfo&&typeof t.dawnInfo==='object'?t.dawnInfo:null;
  const dawnTitle=String(dawnInfo?.title||dawnFallback.title);
  const dawnDetail=String(dawnInfo?.detail||dawnFallback.detail);
  const dawnProgress=clamp(Number(dawnInfo?.progress)||0,0,1);
  const count=Math.max(0,Math.floor(Number(t.count)||0));
  const population=Math.max(0,Math.floor(Number(t.population??t.count)||0));
  const bedUsed=count+Math.max(0,Math.floor(Number(reservedBeds(t))||0));
  const housingFree=Math.max(0,housing-bedUsed);
  const housingShort=housing<=0?'露宿':(housingFree>0?'余 '+housingFree+' 床':housing===bedUsed?'余 0 床':'床位不足');
  const socSig=societyOn?[stageName,upgradeName,upgradeEffect,trust,housing,t.count,population,bedUsed,levelNow,socRelation??'',factionId??'',identity?.name??'',identity?.god??'',identity?.color??'',identity?.totem??'',identity?.trait??'',attackerId??'',attacker?.name??'',attacker?.god??'',paleo?1:0,dawn,dawnTitle,dawnDetail,dawnProgress,jobNames.join('\x1f')].join('\x1f'):'';
  const menuSociety=altarOpen&&menuKind==='society';

  // 祭坛/文明子菜单按需取数：关闭时绝不调用页面构造，避免每帧生成页面对象
  let altarSig='';
  if(altarOpen){
   const last=altarScreens[altarScreen];
   altarData=menuSociety?readSocialPages(t):readAltarPages(t);
   altarScreens=buildAltarScreens(altarData);
   altarScreenTotal=altarScreens.length;
   if(last){
    const found=altarScreens.findIndex(v=>v.page.key===last.page.key&&v.start===last.start)
    const fallback=altarScreens.findIndex(v=>v.page.key===last.page.key)
    if(found>=0||fallback>=0)altarScreen=found>=0?found:fallback
   }
   if(!altarScreenTotal)altarScreen=0;
   else if(altarScreen>=altarScreenTotal)altarScreen=altarScreenTotal-1;
   else if(altarScreen<0)altarScreen=0;
   altarCurrent=altarScreens[altarScreen]||null;
   altarSig=(menuSociety?'society':'altar')+'\x1f'+altarScreen+'/'+altarScreenTotal+'\x1f'+altarScreenSig(altarCurrent)
  }else{
   altarScreens=[];altarCurrent=null;altarScreenTotal=0;altarData=null;altarEntries=[]
  }

  const lk=timeOpen
   ? (hoverKey==='pause'||isTimeKey(hoverKey)?hoverKey:null)
   : hoverKey==='altar'||hoverKey==='society'||hoverKey==='altarBack'||hoverKey==='altarPrev'||hoverKey==='altarNext'||/^altarRow[0-2]$/.test(hoverKey||'')
   ?hoverKey:(['time','pause','1x','10x','100x','1000x','accept','return','ask','exit','home'].includes(hoverKey)?hoverKey:null);
  const rk=!timeOpen&&hoverKey&&/^(job[0-3]|a[0-3]|all|clear|auto|grace)$/.test(hoverKey)?hoverKey:null;
  const tk=!timeOpen&&(/^altarTab[0-5]$/.test(hoverKey||'')?hoverKey:(!earlySociety&&['guard','hunt','parley','warFocus'].includes(hoverKey))?hoverKey:null);
  const menuTheme=menuSociety?'gold':'offering';
  const leftTheme=altarOpen?menuTheme:g?'offering':'gold';
  const leftNote=t.wood<1?'缺少木材，请增派伐木人手':t.food<1?'粮食告急，营建速度下降':'建成后 · '+upgradeEffect;

  // ───────────────────────────── 左板：文明 + 神明阶位 + 献礼 ─────────────────────────────
  left.draw(lk,[speed,t.day,t.level,population,t.cap,curFood,curWood,curPower,
    progress,pendingKey,forest,t.tradition,season,rank,divinity,rankTitle,aiText||'',
    t.wood<1?1:t.food<1?2:0,altarOpen?1:0,altarOpen?altarSig:'',societyOn?1:0,socSig,
    timeOpen?1:0,tl.jumping?1:0,tl.waiting?1:0,tl.actual,tl.fromDay??'',tl.targetDay??'',tl.progress,
    t.npcStatus?.enabled,t.npcStatus?.localFast,t.npcStatus?.used,t.timeline?.lastSummary?.npcBatches,timeOpen?timeText:'',timeOpen?timeUnit:'',timeOpen&&timeFresh?1:0],()=>{
   const {ctx,title,box,line,label,wrapLabel,meter,diamond,star8,cornerBracket,button,pill,lockIcon}=left;
   altarEntries=[];
   if(timeOpen){
    const nowDay=Math.max(0,Math.round(Number(t.day)||0));
    const max=timeLimit(),amount=timeValue(),valid=amount>=1&&amount<=max;
    const jumping=!!tl.jumping,waiting=!!tl.waiting;
    const unitLabel=timeUnit==='year'?'年':'天';
    const target=jumping&&tl.targetDay!=null?Math.round(tl.targetDay):(valid?nowDay+amount*(timeUnit==='year'?4:1):null);
    const statusSpeed=Number.isFinite(tl.speed)?tl.speed:0;
    title('时间调整','第 '+nowDay+' 天');
    const hx=21,hy=72,hw=354,hh=72;
    const hg=ctx.createLinearGradient(hx,hy,hx+hw,hy+hh);
    hg.addColorStop(0,jumping?'#3a2d1b':'#172b31');hg.addColorStop(.55,'#152329');hg.addColorStop(1,'#0e191e');
    box(hx,hy,hw,hh,10,hg,jumping?amber:gold,1.25);
    cornerBracket(hx+5,hy+5,1,1,8,gold,1.1);
    cornerBracket(hx+hw-5,hy+5,-1,1,8,gold,1.1);
    cornerBracket(hx+5,hy+hh-5,1,-1,8,gold,1.1);
    cornerBracket(hx+hw-5,hy+hh-5,-1,-1,8,gold,1.1);
    label('当前第 '+nowDay+' 天',34,91,16.5,pale,true,'left',150,12);
    label('实际 '+fmtMult(tl.actual),375,91,15.5,mint,true,'right',120,11);
    label(jumping?(target!=null?'目标第 '+target+' 天 · 进度 '+pct(tl.progress):'跳跃中 · 进度 '+pct(tl.progress)):('速度 '+fmtMult(statusSpeed)+' · 已选 '+timeText+' '+unitLabel),34,113,14,jumping?goldBright:dim,false,'left',230,11);
    label(waiting?'等待模型':(jumping?'跳跃中':statusSpeed?'运行中':'已暂停'),375,113,14,waiting?amber:jumping?goldBright:statusSpeed?mint:muted,waiting||jumping,'right',100,10.5);
    meter(34,130,328,6,jumping?tl.progress:clamp(statusSpeed/100,0,1),jumping?goldBright:mint,'#18262b',true,true);

    box(21,154,354,64,10,'#0e1b20',jumping?amber+'aa':'#4e6063',1.15);
    label('跳跃数量',34,172,14,dim,false,'left',120,11);
    label('上限 '+max+' '+unitLabel,375,172,13,muted,false,'right',180,10.5);
    label(timeText+' '+unitLabel,34,193,25,goldBright,true,'left',190,15);
    label(target!=null?'目标第 '+target+' 天':'请输入 1 至 '+max,375,193,16,target!=null?mint:amber,true,'right',160,11.5);

    button('timeDay',21,228,171,40,'按日','',pale,timeUnit==='day',true,{size:16.5});
    button('timeYear',198,228,177,40,'按年','',pale,timeUnit==='year',true,{size:16.5});
    button('timeMinus10',21,276,81,38,'-10','',pale,false,true,{size:16});
    button('timeMinus1',108,276,81,38,'-1','',pale,false,true,{size:16});
    button('timePlus1',195,276,81,38,'+1','',pale,false,true,{size:16});
    button('timePlus10',282,276,93,38,'+10','',pale,false,true,{size:16});
    for(let ri=0;ri<3;ri++){
     for(let ci=0;ci<3;ci++){
      const d=ri*3+ci+1;
      button('timeDigit'+d,21+ci*121,322+ri*42,112,38,String(d),'',pale,false,true,{size:18,minSize:14});
     }
    }
    button('timeClear',21,448,112,38,'清除','',pale,false,true,{size:15,minSize:12});
    button('timeDigit0',142,448,112,38,'0','',pale,false,true,{size:18});
    button('timeBackspace',263,448,112,38,'退格','',pale,false,true,{size:15,minSize:12});
    if(jumping)button('pause',21,500,226,46,'中止并暂停','',goldBright,true,true,{size:17,minSize:12,hoverCue:'扳机'});
    else button('timeConfirm',21,500,226,46,'确认跳跃','',goldBright,valid,true,{size:17.5,minSize:12});
    button('timeBack',255,500,120,46,'返回','',pale,false,true,{size:16.5,minSize:11});
    const n=t.npcStatus,last=t.timeline?.lastSummary?.npcBatches;
    const policy=n?.enabled&&!n.localFast?'加速与跳跃共用最多 1 批 AI（48 人）':'仅本地判断 · 无新增 AI 请求';
    label(valid?policy:'数量范围 1 至 '+max+' '+unitLabel,198,562,13,dim,false,'center',330,10.5);
    label('结束后暂停'+(Number.isFinite(last)?' · 上次跳跃新增 AI 请求 '+last+' 批':''),198,581,12,muted,false,'center',330,10.5);
    return
   }
   if(altarOpen){
    const page=altarCurrent?.page||null,rows=altarCurrent?.rows||[];
    title(menuSociety?'文明':'祭坛',menuSociety?('时代 '+(stageName||'—')):('神力 '+curPower+' / '+t.cap));
    const hx=21,hy=72,hw=354,hh=68;
    const hg=ctx.createLinearGradient(hx,hy,hx+hw,hy+hh);
    hg.addColorStop(0,'#35291a');hg.addColorStop(.55,'#1a272b');hg.addColorStop(1,'#111b20');
    const pageIdentity=menuSociety&&page?.key==='people'?identity:null;
    const pageAccent=pageIdentity?pageIdentity.color:goldBright;
    const headerEdge=pageIdentity?pageIdentity.color+'cc':goldBright+'aa';
    box(hx,hy,hw,hh,10,hg,headerEdge,1.25);
    cornerBracket(hx+5,hy+5,1,1,8,gold,1.1);
    cornerBracket(hx+hw-5,hy+5,-1,1,8,gold,1.1);
    cornerBracket(hx+5,hy+hh-5,1,-1,8,gold,1.1);
    cornerBracket(hx+hw-5,hy+hh-5,-1,-1,8,gold,1.1);
    star8(45,94,11,pageIdentity?pageIdentity.color:'#d9b26c',pageAccent,1.1);
    label(page?.label||'祭坛',66,92,18.5,pageAccent,true,'left',150,13);
    const counter=altarScreenTotal>0?'第 '+(altarScreen+1)+' / '+altarScreenTotal+' 页':'暂无一页';
    pill(hx+hw-100,hy+10,88,22,counter,'#3a2d1b',gold,goldBright,11.5,9.5);
    const note=page?.note||(altarScreenTotal?'':(menuSociety?'暂无可行的社会事务':'暂无可行的祭仪'));
    wrapLabel(note,34,120,328,14,16.5,dim,false,'left',2,11);

    const areaTop=150,areaBottom=522,gap=9,nRows=rows.length;
    if(!nRows){
     box(21,areaTop,354,areaBottom-areaTop,12,'#101b20','#43565a',1.1);
     star8(198,292,18,'#1c2b2f',gold,1.25);
     wrapLabel(page?.note||(menuSociety?'此页暂无社会事务':'此页暂无可用祭仪'),198,330,280,16,19,dim,false,'center',3,12)
    }else{
     const rowH=nRows<=2
      ?Math.min(150,Math.floor((areaBottom-areaTop-gap*Math.max(0,nRows-1))/Math.max(1,nRows)))
      :Math.floor((areaBottom-areaTop-gap*(nRows-1))/nRows);
     for(let i=0;i<nRows;i++){
      const row=rows[i]||{},rx=21,rw=354,ry=areaTop+i*(rowH+gap);
      const key='altarRow'+i,reason=String(row.reason||'').trim(),hasCmd=!!row.cmd,clickable=hasCmd&&!reason;
      const hover=clickable&&lk===key;
      const focusFaction=row.cmd&&row.cmd.op==='focus'?factionAt(row.cmd.id):null;
      const rowAccent=focusFaction?focusFaction.color:gold;
      const bg=ctx.createLinearGradient(rx,ry,rx+rw,ry+rowH);
      if(hover){bg.addColorStop(0,focusFaction?focusFaction.color+'55':'#3f3320');bg.addColorStop(1,'#1f2a2d')}
      else if(clickable){bg.addColorStop(0,focusFaction?focusFaction.color+'24':'#213238');bg.addColorStop(1,'#111e23')}
      else{bg.addColorStop(0,focusFaction?focusFaction.color+'16':'#182327');bg.addColorStop(1,'#0f171a')}
      ctx.save();
      if(hover){ctx.shadowColor=focusFaction?focusFaction.color+'66':'#e6c6815c';ctx.shadowBlur=9}
      box(rx,ry,rw,rowH,11,bg,hover?goldBright:clickable?rowAccent+'cc':focusFaction?rowAccent+'55':'#4b5d61',hover?2:clickable?1.25:1.05);
      ctx.restore();
      if(hover){
       cornerBracket(rx+5,ry+5,1,1,8,goldBright,1.2);
       cornerBracket(rx+rw-5,ry+5,-1,1,8,goldBright,1.2);
       cornerBracket(rx+5,ry+rowH-5,1,-1,8,goldBright,1.2);
       cornerBracket(rx+rw-5,ry+rowH-5,-1,-1,8,goldBright,1.2)
      }
      const infoOnly=menuSociety&&page?.key==='family'&&!hasCmd;
      const btnW=infoOnly?0:78,btnH=34,bx=rx+rw-16-btnW,by=ry+13;
      const element=String(row.element||'').trim();
      const elementW=element?48:0;
      const titleMax=rw-btnW-(element?elementW+66:36);
      if(focusFaction)box(rx+5,ry+10,3.2,rowH-20,1.6,rowAccent);
      label(String(row.title||'未名祭仪'),rx+16,ry+25,17.5,hover?goldBright:clickable||focusFaction?rowAccent:'#b9c6c9',true,'left',titleMax,12);
      if(element){
       const ex=rx+rw-16-btnW-elementW-8;
       box(ex,ry+14,elementW,22,6,hover?'#101c2022':'#2c2418',hover?'#101c2055':gold,1);
       label(element,ex+elementW/2,ry+25.5,11.5,goldBright,true,'center',elementW-6,9.5)
      }
      if(!infoOnly){
       const bg2=ctx.createLinearGradient(bx,by,bx,by+btnH);
       if(clickable&&hover){bg2.addColorStop(0,'#efd9aa');bg2.addColorStop(1,'#c9a15c')}
       else if(clickable&&focusFaction){bg2.addColorStop(0,focusFaction.color);bg2.addColorStop(1,focusFaction.color+'aa')}
       else if(clickable){bg2.addColorStop(0,'#caa363');bg2.addColorStop(1,'#99743d')}
       else{bg2.addColorStop(0,'#1c292e');bg2.addColorStop(1,'#11191d')}
       box(bx,by,btnW,btnH,8,bg2,clickable?(hover?goldBright:rowAccent):'#435256',clickable?1.3:1);
       if(clickable&&hover)line(bx+8,by+1.7,bx+btnW-8,by+1.7,'#fff5de55',.9);
       label(String(row.button||'执行').slice(0,4),bx+btnW/2,by+btnH/2+.5,14.5,clickable?(hover||focusFaction?ink:pale):'#8f9da1',true,'center',btnW-12,10.5);
      }
      const desc=String(row.desc||'').trim();
      const descY=ry+(rowH>=140?76:64);
      if(desc)wrapLabel(desc,rx+16,descY,rw-32,14,17,clickable?'#d7ded9':'#aeb9bb',false,'left',2,11.5);
      const footY=ry+rowH-19;
      if(!hasCmd){
       label(row.meta||(menuSociety?'仅阅览':'物资'),rx+16,footY,13,mint,false,'left',rw-34,10.5)
      }else if(!clickable){
       lockIcon(rx+23,footY,6.2,reason?crimson:'#8c9a9e');
       label(reason||'暂不可用',rx+37,footY,13.5,reason?crimson:'#9aa8ab',true,'left',rw-54,11)
      }else{
       diamond(rx+22,footY,3.1,hover?ink:rowAccent);
       label(row.meta||row.hint||'右扳机执行',rx+32,footY,13,hover?mint:focusFaction?rowAccent:muted,false,'left',rw-50,10.5)
      }
      if(clickable){
       left.addZone(key,rx,ry,rw,rowH);
       altarEntries[i]={cmd:row.cmd,clickable:true}
      }
     }
    }
    const canTurn=altarScreenTotal>1;
    button('altarPrev',22,544,100,42,'上一页','',pale,false,canTurn,{size:16.5});
    button('altarNext',132,544,100,42,'下一页','',pale,false,canTurn,{size:16.5});
    button('altarBack',242,544,132,42,'返回','',goldBright,false,true,{size:17,hoverCue:'扳机'});
    return
   }
   title(paleo?'荒野求生':'北境诸族',tl.jumping?'跳跃至第 '+(tl.targetDay??'—')+' 天':season+' · 第 '+t.day+' 天');

   if(paleo){
    // 旧石器时代求生简报：不显示神阶神格、献礼与祭坛操作
    const sg=ctx.createLinearGradient(21,72,375,134);
    sg.addColorStop(0,'#2b2a1e');sg.addColorStop(.55,'#18242a');sg.addColorStop(1,'#101a1f');
    box(21,72,354,62,10,sg,bronze,1.3);
    diamond(44,103,7,dawn>=1?amber:gold,'#101a1f',1);
    label('游群求生',62,91,13.5,dim,true,'left',140,10.5);
    label(dawnTitle,62,114,19,goldBright,true,'left',236,13);
    pill(310,88,50,24,dawn>=3?'结族':'阶段 '+(dawn+1),'#16262b',mint,mint,11.5,9.5);

    label(stageName||'旧石器时代',22,155,20.5,pale,true,'left',168,14.5);
    label('火种 '+(dawn>=1?'已取':'未取')+' · 林木 '+forest+'%',374,156,14.5,mint,false,'right',176,11.5);
    box(21,173,354,68,10,'#0c181d','#4f6264',1.1);
    const pMetrics=[['族人',population,'#c1d3d9'],['野果',curFood,'#e0c692'],['枯枝',curWood,mint],['火种',dawn>=1?'已燃':'未取',amber]];
    pMetrics.forEach(([k,v,color],i)=>{
     const x=66+i*88;if(i)line(x-44,186,x-44,228,'#435659');
     label(k,x,191,14.5,dim,false,'center',74,11.5);
     label(v,x,218,21,color,true,'center',80,13.5)
    });

    label(dawnTitle,22,264,18,pale,true,'left',268,13.5);
    label(pct(dawnProgress),374,264,17,mint,true,'right',74,13);
    meter(22,282,352,7.5,dawnProgress,mint,'#192a2e',true,true);
    label(dawnDetail,22,307,15.5,dim,false,'left',352,11.5);

    const sx=21,sy=328,sw=354,sh=118;
    const sg2=ctx.createLinearGradient(sx,sy,sx+sw,sy+sh);
    sg2.addColorStop(0,'#21251f');sg2.addColorStop(1,'#101b20');
    box(sx,sy,sw,sh,11,sg2,'#7a6544',1.15);
    diamond(sx+18,sy+22,5.5,goldBright);
    label('求生简报',sx+32,sy+22,17.5,goldBright,true,'left',208,13);
    pill(sx+sw-84,sy+11,68,22,['找火绒','筑窝棚','打石片'][dawn]||'围火结族','#2a241b',amber,amber,11.5,9.5);
    const briefRows=[
     '火种：'+(dawn>=1?'已取得火种':'尚无火种，需先取火'),
     '住处：'+(housing<=0?'野外露宿，尚无窝棚':'已有避风处，'+housingShort),
     '分工：仅'+jobNames[0]+'、'+jobNames[1]+'与'+jobNames[2]+'三项'
    ];
    briefRows.forEach((lineText,i)=>label(lineText,sx+18,sy+48+i*23,14.5,i===1&&housing<=0?amber:pale,false,'left',sw-34,11));
   }else{
   // 神明阶位徽牌

   // 神明阶位徽牌
   const rg=ctx.createLinearGradient(21,72,375,134);
   rg.addColorStop(0,rank>=4?'#3a2d1b':'#25241f');
   rg.addColorStop(.52,'#172328');rg.addColorStop(1,'#0f1a1f');
   box(21,72,354,62,10,rg,rank>=4?goldBright:bronze,1.3);
   ctx.save();
   if(rank>=4){ctx.shadowColor='#d6b06858';ctx.shadowBlur=7}
   star8(53,103,18,rank>=4?'#dbb879':'#222c30',gold,1.45);
   ctx.restore();
   label(roman[rank-1],53,104,16,rank>=4?ink:goldBright,true,'center',26,12);
   label(rankTitle,80,91,18.5,goldBright,true,'left',126,13.5);
   label('第 '+rank+' 阶神明',80,115,13.5,dim,false,'left',124,11);

   // 四阶晋升刻度轨
   const tx0=216,tx1=352,ty=98;
   line(tx0,ty,tx1,ty,'#314247',3);
   const stepX=[tx0,tx0+(tx1-tx0)/3,tx0+(tx1-tx0)*2/3,tx1];
   const litEnd=rank>=4?tx1:stepX[rank-1]+(stepX[rank]-stepX[rank-1])*rankProg;
   const pg=ctx.createLinearGradient(tx0,0,tx1,0);pg.addColorStop(0,'#9e7b47');pg.addColorStop(1,goldBright);
   line(tx0,ty,litEnd,ty,pg,3);
   const unlockGlyph=['甘','巧','召','雷'];
   for(let i=0;i<(paleo?3:4);i++){
    const reached=rank>i;
    if(reached)diamond(stepX[i],ty,i===rank-1?6.2:5,gold,goldBright,.9);
    else diamond(stepX[i],ty,4.4,'#192529','#728589',1.1);
    label(unlockGlyph[i],stepX[i],119,13.5,reached?pale:'#97a6aa',reached,'center',24,11)
   }
   label(rank>=4?'神格 '+divinity+' · 圆满':'神格 '+divinity+' / '+nextGate,284,81,13.5,rank>=4?mint:amber,true,'center',148,11);

   // 文明阶段与核心数值
   label(stageName,22,155,20.5,pale,true,'left',168,14.5);
   label((t.tradition||'初火')+' · 林木 '+forest+'%',374,156,14.5,mint,false,'right',176,11.5);
   box(21,173,354,68,10,'#0c181d','#4f6264',1.1);
   const metrics=[['神力',curPower+'/'+t.cap,goldBright],['居民',population,'#c1d3d9'],['粮食',curFood,'#e0c692'],['木材',curWood,mint]];
   metrics.forEach(([k,v,color],i)=>{
    const x=66+i*88;if(i)line(x-44,186,x-44,228,'#435659');
    label(k,x,191,14.5,dim,false,'center',74,11.5);
    label(v,x,218,21,color,true,'center',80,13.5)
   });
   label(upgradeName,22,264,18,pale,true,'left',268,13.5);
   label(progress,374,264,17,mint,true,'right',74,13);
   meter(22,282,352,7.5,t.progress,mint,'#192a2e',true,true);
   label(leftNote,22,307,15.5,t.wood<1?crimson:t.food<1?amber:dim,t.wood<1||t.food<1,'left',352,12);

   // 献礼祭坛卡（强化新献礼仪式感）
   const ox=21,oy=328,ow=354,oh=118;
   if(g){
    const og=ctx.createLinearGradient(ox,oy,ox+ow,oy+oh);
    og.addColorStop(0,'#3b2b18');og.addColorStop(.5,'#271f17');og.addColorStop(1,'#181b1f');
    ctx.save();
    ctx.shadowColor='#dfb86d3d';ctx.shadowBlur=10;
    box(ox,oy,ow,oh,11,og,goldBright,1.75);
    ctx.restore();
    box(ox+4,oy+4,ow-8,oh-8,8,null,'#e2be784a',.9);
    cornerBracket(ox+7,oy+7,1,1,9,goldBright,1.3);
    cornerBracket(ox+ow-7,oy+7,-1,1,9,goldBright,1.3);
    cornerBracket(ox+7,oy+oh-7,1,-1,9,goldBright,1.3);
    cornerBracket(ox+ow-7,oy+oh-7,-1,-1,9,goldBright,1.3);
    star8(39,349,9.5,'#e3be76',goldBright,1);
    label('献礼 · '+(gifts[g.kind]||'祭品'),56,349,18.5,goldBright,true,'left',216,13.5);
    pill(281,338,83,22,'祭坛 +1神格','#4a361d',goldBright,goldBright,12,10);
    // 献礼加成拆分为主效果与数值两段，避免长中文拥挤压扁
    const bonusStr=bonus[g.kind]||'强化神迹';
    label(bonusStr,33,375,14.5,pale,false,'left',182,11.5);
    label('神力 +'+Math.min(g.gain,Math.max(0,t.cap+g.inc-curPower))+' · 上限 +'+g.inc,364,375,14,goldBright,true,'right',136,11);
    button('accept',33,396,156,40,'接纳','',goldBright,true,true,{size:17.5,hoverCue:'扳机'});
    button('return',199,396,164,40,'返还族人','',pale,false,true,{size:17,hoverCue:'扳机'})
   }else{
    const og=ctx.createLinearGradient(ox,oy,ox,oy+oh);
    og.addColorStop(0,ritualReady?'#2a241b':'#152328');og.addColorStop(1,'#101b20');
    box(ox,oy,ow,oh,11,og,ritualReady?amber:'#7a6544',ritualReady?1.4:1.15);
    diamond(39,350,6,ritualReady?amber:gold);
    label(ritualReady?'祭仪已备 · 待补祭品':'筹备献礼',54,350,17.5,ritualReady?amber:goldBright,true,'left',220,13.5);
    if(ritualReady){
     pill(289,339,74,22,'待补粮木','#3a2d1b',amber,amber,12,10);
     meter(37,373,320,7,1,amber,'#23292b',true,true);
     const lacks=[];if(missFood>0)lacks.push('缺 '+missFood+' 粮');if(missWood>0)lacks.push('缺 '+missWood+' 木');
     label(lacks.length?lacks.join(' · ')+'（需 '+needFood+'粮 4木，留 5粮）':'粮木齐备，即将献上祭坛',38,401,14.5,amber,true,'left',320,11.5);
     label('接纳献礼：神格 +1 · 强化神迹',38,426,14,dim,false,'left',320,11.5)
    }else{
     label(ritual,360,350,16,gold,true,'right',82,12);
     meter(37,373,320,7,ritualRatio,gold,'#23292b',true,true);
     label('消耗 '+needFood+' 粮、'+needWood+' 木（留 5 粮）',38,401,15,pale,false,'left',320,12);
     label('接纳献礼：神格 +1 · 强化神迹',38,426,14.5,rank<4?amber:dim,false,'left',320,11.5)
    }
   }

   }
   button('pause',22,460,52,42,tl.jumping?'中止':speed?'暂停':'继续','',pale,tl.jumping||!speed,true,{size:14.5,minSize:10.5});
   button('1x',78,460,46,42,'1×','',pale,speed===1,true,{size:15,minSize:10.5});
   button('10x',128,460,48,42,'10×','',pale,speed===10,true,{size:14,minSize:10.5});
   button('100x',180,460,58,42,'100×','',pale,speed===100,true,{size:14,minSize:10.5});
   button('1000x',242,460,68,42,'1000×','',pale,speed===1000,true,{size:14,minSize:10.5});
   button('time',314,460,62,42,'跳时','',goldBright,tl.jumping,true,{size:15,minSize:10.5});
   if(societyOn){
    button('ask',22,513,158,42,aiText||'AI 议事','',mint,false,true,{size:16.5,minSize:11.5,hoverCue:'扳机'});
    button('society',184,513,88,42,paleo?'游群':'氏族','',mint,false,true,{size:16.5,minSize:12});
   }else{
    button('ask',22,513,244,42,aiText||'AI 议事','',mint,false,true,{size:16.5,minSize:12,hoverCue:'扳机'});
   }
   if(paleo)button('altar',276,513,98,42,'祭坛','未启',goldBright,false,false,{size:16.5,minSize:12});
   else button('altar',276,513,98,42,'祭坛','',goldBright,false,true,{size:17,minSize:12.5});
   button('home',22,566,171,42,'星球复位','',pale,false,true,{size:17,hoverCue:'扳机'});
   button('exit',203,566,171,42,'退出 VR','',goldBright,false,true,{size:17,hoverCue:'扳机'})
  },leftTheme);

  // ───────────────────────────── 右板：居民指引 + 四阶神迹 ─────────────────────────────
  const chosen=Number.isInteger(hoverId)?hoverId:n===1?selected.values().next().value:null;
  const person=chosen!==null?t.profile?.(chosen):null;
  const first=person?t.people?.[chosen]:null;
  const firstDirected=Boolean(first&&first.until>t.time);
  const firstLeft=firstDirected?Math.max(0,Math.ceil(first.until-t.time)):0;
  const firstDefending=Boolean(first?.defending);
  let assigned=0,until=0,defendingSelected=0;
  if(n)for(const id of selected){
   const p=t.people?.[id];
   if(!p)continue;
   if(p.until>t.time){assigned++;until=Math.max(until,Math.ceil(p.until-t.time))}
   if(p.defending)defendingSelected++
  }
  const life=person?.life;
  const familyAge=Number.isFinite(life?.age)?Math.max(0,Math.floor(life.age)):null;
  const mainTrait=Array.isArray(life?.mind?.traits)?life.mind.traits.find(v=>typeof v==='string'&&v)||'':'';
  const graceLeft=first?.graceUntil>t.time?Math.ceil(first.graceUntil-t.time):0
  const personSig=person?[graceLeft,person.name,person.trait,person.preferred,person.action,person.skill,person.efficiency,firstDefending,firstDirected,firstLeft,familyAge,mainTrait]:null;
  const w4=[t.workers?.[0]||0,t.workers?.[1]||0,t.workers?.[2]||0,t.workers?.[3]||0];
  // 仅在雷霆已解锁且需展示敌数时才纳入签名，避免无意义的 4MB 纹理上传
  const shownLive=unlockedArr[3]?(liveCount>0?(thunderCd===0&&curPower>=powerCosts[3]?liveCount:-1):0):-2;

  right.draw(rk,[t.knowledge?graceHint(t):'',n,count,population,personSig,assigned,until,defendingSelected,w4,t.goal,timed,buffMax,thunderCd,t.summoned,curPower,
    rank,divinity,unlockedArr,canCastArr,shownLive,person?0:defenders,jobNames.join('\x1f'),paleo?1:0,dawn,dawnTitle,dawnDetail,housingShort],()=>{
   const {ctx,title,box,dashedBox,line,label,wrapLabel,meter,diamond,pill,button,lockIcon,powerGlyph}=right;
   title(paleo?'游群指引':'居民指引',n?'已选 '+n+' 人':'待选居民');
   box(21,73,354,96,10,'#0e1b20',firstDefending?crimson+'cc':'#4e6063',firstDefending?1.35:1.1);
   if(person){
    // 首行：姓名与天赋分离定宽，防止长名撞车
    label(person.name,34,93,19.5,goldBright,true,'left',146,14);
    const familyLine=n===1&&life?[familyAge!==null?familyAge+'岁':'',mainTrait,('擅长'+person.preferred)].filter(Boolean).join(' · '):(person.trait+' · 擅长'+person.preferred);
    label(familyLine,362,94,14.5,mint,false,'right',176,11.5);
    // 次行：动作（支持防御目标长名）与效率
    wrapLabel(person.action,34,121,236,16.5,18,firstDefending?'#f2cbc6':pale,true,'left',2,12);
    label('效率 '+person.efficiency+'%',362,121,14.5,dim,false,'right',82,11.5);
    // 末行：熟练度 + 明确状态徽章（正在防御 / 已指引 / 自主）
    label(graceLeft?'赐福 '+graceLeft+' 秒':'熟练度 '+person.skill,34,151,14,graceLeft?goldBright:dim,false,'left',100,11.5);
    if(firstDefending&&firstDirected){
     pill(160,139,74,22,'防御中','#3d1e20',crimson,'#f4d0cc',11.5,10);
     pill(240,139,122,22,'已指引 · 余'+firstLeft+'s','#382c1a',gold,goldBright,11.5,10)
    }else if(firstDefending){
     pill(260,139,102,22,'正在防御','#3d1e20',crimson,'#f4d0cc',12,10.5)
    }else if(firstDirected){
     pill(232,139,130,22,'已指引 · 余 '+firstLeft+'s','#382c1a',gold,goldBright,11.5,10)
    }else{
     pill(276,139,86,22,'自主分工','#16262b','#586d71',dim,11.5,10)
    }
   }else{
    label(n?'已选 '+n+' 位居民':paleo?'游群生计':'村落方针',34,92,18.5,goldBright,true,'left',184,14);
    if(n&&defendingSelected>0){
     pill(262,81,100,22,defendingSelected+' 人防御中','#3d1e20',crimson,'#f4d0cc',11.5,10)
    }else if(!n&&defenders>0){
     pill(262,81,100,22,defenders+' 人御敌中','#3d1e20',crimson,'#f4d0cc',11.5,10)
    }else if(n&&assigned>0){
     pill(256,81,106,22,assigned+' 人指引中','#382c1a',gold,goldBright,11.5,10)
    }
    // 支持最多 36 字议案目标两行完整显示
    wrapLabel(t.goal||(paleo?'游群正在自主求生':'村民正在自主分工'),34,121,328,15.5,18,pale,false,'left',2,12);
    const guideSub=n?(assigned?'余 '+until+' 秒 · 可重新派工或集结':'未指引 · 可派工或在主岛集结'):'右扳机点按或拖动圈选';
    label(guideSub,34,152,13.5,mint,false,'left',328,11)
   }

   const jobHoverIdx=rk&&/^job[0-3]$/.test(rk)?Number(rk[3]):-1;
   label('分工',22,191,18.5,pale,true,'left',64,14);
   const jobSub=jobHoverIdx>=0
    ?(n?'右扳机 · 派 '+n+' 人'+jobNames[jobHoverIdx]:(!paleo&&jobHoverIdx===3?(societyOn?'右扳机 · 定位祭石台':'右扳机 · 定位霜湾圣所'):'右扳机 · 定位'+jobNames[jobHoverIdx]+'区'))
    :(n?'指引持续 3 天':(paleo?'点分工可指派族人':(societyOn?'点供奉可近看祭石台':'点供奉可近看圣所')));
   label(jobSub,374,191,14,jobHoverIdx>=0?goldBright:dim,jobHoverIdx>=0,'right',278,11);

   for(let i=0;i<(paleo?3:4);i++){
    const bx=22+(i%2)*181,by=210+Math.floor(i/2)*56,bw=171,bh=46;
    const key='job'+i,hovering=rk===key;
    const edge=hovering?goldBright:'#6d7d7d';
    const g=ctx.createLinearGradient(bx,by,bx,by+bh);
    g.addColorStop(0,hovering?'#efd9aa':'#24363c');
    g.addColorStop(1,hovering?'#c9a15c':'#132127');
    ctx.save();
    if(hovering){ctx.shadowColor='#e6c68158';ctx.shadowBlur=8}
    box(bx,by,bw,bh,9,g,edge,hovering?2:1.15);
    ctx.restore();
    line(bx+10,by+1.8,bx+bw-10,by+1.8,hovering?'#fff5de55':'#efe6d220',.9);
    if(hovering){
     diamond(bx+9,by+bh/2,3.1,ink);diamond(bx+bw-9,by+bh/2,3.1,ink)
    }else{
     diamond(bx+16,by+bh/2,3.4,hues[i])
    }
    label(jobNames[i],bx+30,by+bh/2+.5,17.5,hovering?ink:hues[i],true,'left',76,13.5);
    // 右侧独立读数槽，3 位数人口（如 480）也不会挤压文字
    box(bx+bw-60,by+9,48,28,6,hovering?'#101c2026':'#0c171c',hovering?'#101c2055':'#43565a',.9);
    label(String(w4[i]),bx+bw-36,by+bh/2+.5,17.5,hovering?ink:pale,true,'center',42,12.5);
    right.addZone(key,bx,by,bw,bh)
    if(paleo&&i===2){
     const nx=203,ny=266,nw=171,nh=46;
     box(nx,ny,nw,nh,9,'#121e22','#405256',1.05);
     label('求生三职',nx+nw/2,ny+15,12.5,dim,true,'center',nw-16,10.5);
     label(jobNames[0]+' · '+jobNames[1]+' · '+jobNames[2],nx+nw/2,ny+32,13.5,mint,true,'center',nw-16,10.5)
    }
   }

   button('all',22,324,110,41,'全选','',pale,false,true,{size:17.5});
   button('auto',142,324,110,41,'自主','',mint,false,n>0,{size:17.5});
   button('clear',262,324,112,41,'取消','',pale,false,n>0,{size:17.5});

   if(paleo){
    line(22,380,374,380,'#4e6063');diamond(197,380,4.5,gold);
    label('求生简报',22,403,18.5,pale,true,'left',84,14);
    label(t.knowledge?'守护神':'无神迹权能',374,403,15,dim,true,'right',148,11.5);
    box(21,420,354,t.knowledge?111:160,10,'#101b20','#4a5d60',1.1);
    label(dawnTitle,34,443,17.5,goldBright,true,'left',328,13);
    wrapLabel(dawnDetail,34,471,326,14.5,17,dim,false,'left',2,11);
    line(34,497,362,497,'#3f5256',.9);
    label('族人 '+population+' 人 · '+housingShort,34,517,15,pale,true,'left',328,11.5);
    if(!t.knowledge)label('仅'+jobNames[0]+'、'+jobNames[1]+'与'+jobNames[2]+'三项分工',34,542,14.5,mint,false,'left',328,11);
    if(t.knowledge)button('grace',22,547,352,54,'指向赐福',graceHint(t),mint,false,true,{size:18})
    else label('打制石片、围火结族后可献礼',34,566,13.5,amber,false,'left',328,10.5)
   }else{
   line(22,380,374,380,'#4e6063');diamond(197,380,4.5,gold);
   label('神迹',22,403,18.5,pale,true,'left',52,14);
   pill(68,391,64,23,roman[rank-1]+' 阶','#232520',bronze,goldBright,13,11);
   label('神力 '+curPower+' / '+t.cap,374,403,16,goldBright,true,'right',188,12);

   // 2×2 渐进式神迹卡
   const pHints=[
    '甘霖 · 采粮翻倍，滋养森林',
    '巧工 · 营建加速，木耗减半',
    '召民 · 新增 '+t.summoned+' 位居民',
    '雷霆 · 轰击首要及邻近敌群（冷却 2 秒）'
   ];
   for(let j=0;j<4;j++){
    const col=j%2,row=Math.floor(j/2);
    const bx=22+col*181,by=423+row*75,bw=171,bh=65;
    const key='a'+j;
    const unlocked=unlockedArr[j];
    const ready=canCastArr[j];
    const hovering=rk===key;
    const activeBuff=j<2&&timed[j]>0;
    const cooling=j===3&&thunderCd>0;
    const lowPower=unlocked&&!activeBuff&&!cooling&&curPower<powerCosts[j];
    const accent=powerHues[j];

    if(!unlocked){
     const gap=Math.max(0,rankGates[j]-divinity);
     dashedBox(bx,by,bw,bh,10,'#111d21',hovering?'#9aaeb2':'#5a6e71',hovering?1.5:1.2);
     lockIcon(bx+25,by+bh/2-3,8.8,'#9aaab0');
     label(powerNames[j],bx+44,by+21,17.5,'#b8c5c7',true,'left',88,13);
     label(roman[j],bx+bw-12,by+16,12.5,'#98a8ab',true,'right',26,10.5);
     label('第'+(j+1)+'阶 · 差'+gap+'点',bx+44,by+43,13.5,'#b8b0a0',false,'left',116,10.5);
     meter(bx+12,by+bh-6.5,bw-24,3.5,divinity/Math.max(1,rankGates[j]),'#9a8458','#162328');
     right.addZone('panel',bx,by,bw,bh)
    }else{
     const hot=hovering&&ready;
     const g=ctx.createLinearGradient(bx,by,bx,by+bh);
     if(hot){
      g.addColorStop(0,'#efd9aa');g.addColorStop(1,'#c79e5e')
     }else if(activeBuff){
      g.addColorStop(0,j===0?'#1b353c':'#3a2c1c');g.addColorStop(1,'#101f24')
     }else if(cooling){
      g.addColorStop(0,'#21202c');g.addColorStop(1,'#13171e')
     }else if(ready){
      g.addColorStop(0,j===3?'#2d2438':'#1f343a');g.addColorStop(1,j===3?'#181723':'#122025')
     }else{
      g.addColorStop(0,'#1a272c');g.addColorStop(1,'#101b20')
     }
     ctx.save();
     if(hot){ctx.shadowColor='#e6c6815c';ctx.shadowBlur=9}
     else if(activeBuff){ctx.shadowColor=accent+'3d';ctx.shadowBlur=5}
     box(bx,by,bw,bh,10,g,hot?goldBright:activeBuff?accent:cooling?'#7d889e':ready?accent+'bb':hovering?'#9ca8aa':'#4d5f63',hot?2.1:activeBuff?1.75:hovering?1.55:1.25);
     ctx.restore();
     if(ready||activeBuff)line(bx+10,by+1.8,bx+bw-10,by+1.8,hot?'#fff5de58':'#efe6d22a',.9);
     if(hot){
      box(bx+2.6,by+2.6,bw-5.2,bh-5.2,8,null,'#101c2055',1)
     }

     const gx=bx+28,gy=by+bh/2-1;
     ctx.beginPath();ctx.arc(gx,gy,15,0,Math.PI*2);
     ctx.fillStyle=hot?'#101c2020':ready||activeBuff?accent+'22':cooling?'#8ba9b41a':'#202f35';
     ctx.fill();
     ctx.strokeStyle=hot?ink:ready||activeBuff?accent+'90':cooling?'#758796':'#55686c';ctx.lineWidth=1;ctx.stroke();
     powerGlyph(j,gx,gy,8,hot?ink:ready||activeBuff?accent:cooling?storm:'#96a8ac');

     label(powerNames[j],bx+50,by+21,17.5,hot?ink:ready||activeBuff?pale:cooling?'#d0dbe0':'#aebcc0',true,'left',88,13);
     label(roman[j],bx+bw-12,by+16,12.5,hot?ink:ready||activeBuff?accent:cooling?storm:'#92a2a6',true,'right',24,10.5);

     let cap,capCol=hot?ink:dim,capBold=activeBuff||cooling;
     if(activeBuff){cap='生效余 '+timed[j]+' 秒';capCol=hot?ink:accent}
     else if(cooling){cap='冷却 '+thunderCd+' 秒';capCol=hot?ink:storm}
     else if(j===2&&societyOn&&!t.summoned){cap='住处已满';capCol=hot?ink:muted}
     else if(j===2&&t.count>=maxPop){cap='人口已满';capCol=hot?ink:muted}
     else if(j===3&&liveCount===0){cap='暂无来敌';capCol=hot?ink:muted}
     else if(lowPower){cap='缺'+(powerCosts[j]-curPower)+'神力 · 需'+powerCosts[j];capCol=hot?ink:amber;capBold=false}
     else if(ready){cap=j===3?powerCosts[3]+'神力 · '+liveCount+'敌':powerCosts[j]+' 神力';capCol=hot?ink:dim}
     else{cap='暂不可用';capCol=hot?ink:muted}
     label(cap,bx+50,by+43,13.5,capCol,capBold,'left',112,10.5);

     if(activeBuff){
      meter(bx+12,by+bh-6.5,bw-24,3.5,timed[j]/buffMax[j],accent,'#121d22')
     }else if(cooling){
      meter(bx+12,by+bh-6.5,bw-24,3.5,thunderCd/2,storm,'#141920')
     }else if(lowPower){
      meter(bx+12,by+bh-6.5,bw-24,3.5,curPower/Math.max(1,powerCosts[j]),amber+'cc','#141d22')
     }
     right.addZone(ready?key:'panel',bx,by,bw,bh)
    }
   }

   const footIdx=rk&&/^a[0-3]$/.test(rk)?Number(rk[1]):-1;
   let footText,footColor=dim,footBold=false;
   if(footIdx>=0){
    const gap=Math.max(0,rankGates[footIdx]-divinity);
    if(!unlockedArr[footIdx]){
     footText=pHints[footIdx]+'（差 '+gap+' 点神格解锁）';footColor=amber
    }else if(curPower<powerCosts[footIdx]&&!(footIdx<2&&timed[footIdx]>0)){
     footText=pHints[footIdx]+'（神力不足，缺 '+(powerCosts[footIdx]-curPower)+' 点）';footColor=amber
    }else{
     footText=pHints[footIdx];footColor=powerHues[footIdx];footBold=true
    }
   }else{
    footText=rank<4?'下一阶 '+powerNames[rank]+' · 需 '+rankGates[rank]+' 点神格（献礼+1 / 首领+2）':'指向神迹查看效果 · 雷霆可击首领'
   }
    if(t.knowledge)button('grace',22,572,352,42,'指向赐福',graceHint(t),mint,false,true,{size:16})
    else wrapLabel(footText,198,592,356,14.5,17,footColor,footBold,'center',2,11.5)
   }
  });

  // ───────────────────────────── 顶板：战况与策略 ─────────────────────────────
  const focusHp=focusUnit?Math.ceil(Math.max(0,focusUnit.hp)):0;
  const focusMaxHp=focusUnit?Math.ceil(Math.max(1,focusUnit.maxHp)):0;
  const focusHpRatio=focusUnit?clamp(focusUnit.hp/Math.max(1,focusUnit.maxHp),0,1):0;
  let focusLabel='';
  if(focusUnit){
   if(focusUnit.kind==='boss'){
    const bm=bossMeta[focusUnit.variant];
    focusLabel=bm?bm.name+' · '+bm.trait:'荒原首领'
   }else{
    focusLabel='首要 · '+(kindNames[focusUnit.kind]||'敌军')
   }
  }
  const focusHit=focusUnit?.hit>0?1:0;
  const statusColor=statusTag==='来袭'?crimson:statusTag==='索贡'?amber:statusTag==='停战'?mint:gold;
  const activeStrategy=stance&&stanceLeft>0?stance:(truceLeft>0?'parley':null);
  const compParts=[];
  if(bosses)compParts.push('首领 '+bosses);
  if(raiders)compParts.push('掠者 '+raiders);
  if(wolves)compParts.push('荒狼 '+wolves);
  const shownComp=focusUnit?(compParts.join(' · ')||warDetail):warDetail;

  const topTheme=altarOpen?menuTheme:warTheme;
  top.draw(tk,[warName,shownComp,warTheme,statusTag,integrity,relation,kills,bossKills,defenders,
    focusUnit?[focusUnit.id,focusUnit.kind,focusUnit.variant??null,focusHp,focusMaxHp,focusHit]:null,
    activeStrategy,stanceLeft,truceLeft,statusTag==='索贡'?demandLeft:0,
    canGuard?1:0,canHunt?1:0,canParley?1:0,
    canGuard?0:4-curWood,canHunt?0:5-curFood,canParley?0:10-curFood,
    altarOpen?1:0,altarOpen?altarSig:'',altarOpen?curPower:-1,altarOpen?t.cap:0,
    societyOn?1:0,earlySociety?1:0,socSig],()=>{
   const {ctx,box,line,label,wrapLabel,meter,pill,diamond,cornerBracket,button,shieldIcon,swordIcon,truceIcon,crownIcon,crosshairIcon,addZone}=top;

   if(altarOpen){
    const page=altarCurrent?.page||null;
    // 祭坛 / 文明顶栏：标题、页签与关键状态
    const accent=ctx.createLinearGradient(28,14,932,118);
    accent.addColorStop(0,menuSociety?'#2c2a1c88':'#33271888');accent.addColorStop(.55,'#121f2400');accent.addColorStop(1,menuSociety?'#1a2d3277':'#3b2c1a77');
    box(22,14,916,104,11,accent,gold+'55',1);
    diamond(49,47,11,menuSociety?goldBright:amber,goldBright,1.2);
    label(menuSociety?(paleo?'游群':'文明'):'祭坛',70,45,26,goldBright,true,'left',96,18);
    pill(170,30,130,32,page?.label||(menuSociety?(paleo?'游群':'文明'):'祭坛'),'#35291a',gold,goldBright,16,12);
    const counter=altarScreenTotal>0?'第 '+(altarScreen+1)+' / '+altarScreenTotal+' 页':(menuSociety?'暂无页':'暂无祭仪');
    label(counter,316,47,14.5,dim,false,'left',118,11.5);
    (altarData||[]).forEach((tab,i)=>button('altarTab'+i,34+96*i,69,88,40,tab.label,'',goldBright,tab.key===page?.key,true,{size:18}));
    line(622,24,622,108,gold+'55',1);
    if(menuSociety){
     if(paleo){
      label('游群求生 · '+(stageName||'旧石器时代'),908,38,19,goldBright,true,'right',280,12);
      label('野外露宿',636,68,14.5,mint,true,'left',132,11);
      meter(636,79,118,6.5,dawnProgress,mint,'#18262b',true,true);
      label(housingShort,908,68,15,housing<=0?amber:mint,true,'right',140,11.5);
      label(dawnTitle+' · 第 '+(levelNow+1)+' 阶段',908,97,13.5,dim,false,'right',276,11);
     }else{
     const trustColor=trust<35?crimson:trust<65?amber:mint;
     const socTitle=identity?'我方 '+identity.name+' · '+identity.god+' · '+(stageName||'时代'):(stageName||'时代');
     label(socTitle,908,38,19,identity?identity.color:goldBright,true,'right',280,12.5);
     label('民心 '+trust+' / 100',636,68,14.5,trustColor,true,'left',132,11);
     meter(636,79,118,6.5,trust/100,trustColor,'#18262b',true,true);
     label('床位 '+bedUsed+' / '+housing,908,68,15,housing>bedUsed?mint:amber,true,'right',140,11.5);
     const socSub=socRelation!=null?'族群关系 '+socRelation+' · 第 '+(levelNow+1)+' 阶段':'第 '+(levelNow+1)+' 阶段 · 共 6 阶';
     label(socSub,908,97,13.5,dim,false,'right',276,11);
     }
    }else{
     label('神力 '+curPower+' / '+t.cap,908,44,21,goldBright,true,'right',268,14);
     meter(652,68,256,8,curPower/Math.max(1,Number(t.cap)||1),goldBright,'#18262b',true,true);
     label('日增 '+Number(t.income.toFixed(2))+' · 灵核 '+t.sanctum.bag.core,908,94,14,mint,false,'right',256,11);
    }
    return
   }

   // 早期社会（采集营地 / 定居氏族）：上方面板显示民心、住房与时代，隐藏战争指令
   if(earlySociety){
    const trustColor=trust<35?crimson:trust<65?amber:mint;
    const houseColor=housing>bedUsed?mint:amber;
    const housingRatio=housing>0?clamp(bedUsed/housing,0,1):0;
    const card=(x,y,w,h,edge=gold,inkColor=gold,bgTop='#182d32')=>{
     const cg=ctx.createLinearGradient(x,y,x+w,y+h);
     cg.addColorStop(0,bgTop);cg.addColorStop(.55,'#111f24');cg.addColorStop(1,'#0d171b');
     box(x,y,w,h,10,cg,edge,1.15);
     cornerBracket(x+5,y+5,1,1,8,inkColor,1.1);
     cornerBracket(x+w-5,y+5,-1,1,8,inkColor,1.1);
     cornerBracket(x+5,y+h-5,1,-1,8,inkColor,1.1);
     cornerBracket(x+w-5,y+h-5,-1,-1,8,inkColor,1.1)
    };
    if(paleo){
     card(18,16,292,100,bronze,amber,'#1d2a28');
     diamond(42,36,6.5,amber);
     label('游群求生',56,36,13.5,dim,true,'left',126,10.5);
     pill(232,26,66,18,(stageName||'旧石器时代'),'#16262b',mint,mint,10.5,9);
     label(dawnTitle,34,61,23,goldBright,true,'left',260,14);
     label('火种 '+(dawn>=1?'已取':'未取')+' · 林木 '+forest+'%',34,83,14.5,pale,false,'left',260,11);
     label('第 '+(levelNow+1)+' / 6 阶段 · '+(housing<=0?'野外露宿':'已有住处'),34,103,12.5,mint,false,'left',260,10.5);
    }else if(identity){
     const idColor=identity.color;
     card(18,16,292,100,idColor+'cc',idColor,idColor+'30');
     diamond(42,36,6.5,idColor);
     label('我方氏族',56,36,13.5,dim,true,'left',126,10.5);
     pill(250,26,48,18,identity.totem,'#16262b',idColor,idColor,11,9);
     label(identity.name,34,61,23,idColor,true,'left',260,14);
     label(identity.god+' · '+identity.trait,34,83,14.5,pale,false,'left',260,11);
     label((stageName||'—')+' · 第 '+(levelNow+1)+' / 6 阶段',34,103,12.5,mint,false,'left',260,10.5)
    }else{
     card(18,16,292,100);
     diamond(42,38,7,goldBright);
     label('时代',58,38,15,dim,true,'left',120,11.5);
     label(stageName||'—',34,65,23,goldBright,true,'left',260,14);
     label('第 '+(levelNow+1)+' / 6 阶段 · 社会秩序',34,92,14,mint,false,'left',260,11)
    }

    card(326,16,298,100);
    if(paleo){
     label('野外露宿',344,38,15,pale,true,'left',100,11.5);
     label(pct(dawnProgress),608,38,20,mint,true,'right',128,12.5);
     meter(344,55,262,10,dawnProgress,mint,'#18262b',true,true);
     label(housing<=0?'尚无避风住处':(housingFree>0?'余 '+housingFree+' 床':housing===bedUsed?'恰可遮身':'床位不足'),344,88,15,housing<=0?amber:mint,true,'left',148,11.5);
     label('生存 '+dawn+' / 3',608,88,14,dim,false,'right',116,10.5);
    }else{
     label('民心',344,38,15,pale,true,'left',100,11.5);
     label(trust+' / 100',608,38,20,trustColor,true,'right',128,12.5);
     meter(344,55,262,10,trust/100,trustColor,'#18262b',true,true);
     label(trust>=65?'民心安定':trust>=35?'民心浮动':'民心不稳',344,88,15,trustColor,true,'left',148,11.5);
     if(socRelation!=null){
      const relColor=socRelation>=60?mint:socRelation<35?crimson:amber;
      label('族群关系 '+socRelation,608,88,14,relColor,true,'right',116,10.5)
     }else{
      label('聚落初兴',608,88,14,dim,false,'right',116,10.5)
     }
    }

    card(640,16,302,100);
    label(paleo?'住处':'住房',658,38,15,pale,true,'left',100,11.5);
    label(paleo?(housing<=0?'露宿':(housingFree>0?'余 '+housingFree+' 床':housing===bedUsed?'余 0 床':'床位不足')):(bedUsed+' / '+housing+' 床位'),922,38,20,paleo&&housing<=0?amber:houseColor,true,'right',170,12);
    meter(658,55,264,10,housingRatio,paleo&&housing<=0?amber:houseColor,'#18262b',true,true);
    label(paleo?(housing<=0?'野外露宿':(housingFree>0?'余 '+housingFree+' 床':housing===bedUsed?'恰可遮身':'床位不足')):(housing>bedUsed?'床位充足':'住处已满'),658,88,15,paleo&&housing<=0?amber:houseColor,true,'left',132,11.5);
    label('居民 '+population+' 人',922,88,14,dim,false,'right',124,10.5);
    return
   }

   // 左区：可点击威胁定位卡（warFocus）
   const fx=18,fy=16,fw=308,fh=100;
   const fHover=tk==='warFocus';
   const fg=ctx.createLinearGradient(fx,fy,fx+fw,fy+fh);
   if(fHover){fg.addColorStop(0,'#3f3320');fg.addColorStop(1,'#1e272b')}
   else if(statusTag==='来袭'){fg.addColorStop(0,'#361c1f');fg.addColorStop(1,'#1a1417')}
   else if(statusTag==='索贡'){fg.addColorStop(0,'#352718');fg.addColorStop(1,'#181b1e')}
   else{fg.addColorStop(0,'#172c2b');fg.addColorStop(1,'#101d21')}
   ctx.save();
   if(fHover){ctx.shadowColor='#e6c6815c';ctx.shadowBlur=9}
   box(fx,fy,fw,fh,10,fg,fHover?goldBright:statusColor+'b3',fHover?2:1.35);
   ctx.restore();
   if(fHover){
    cornerBracket(fx+5,fy+5,1,1,8,goldBright,1.3);
    cornerBracket(fx+fw-5,fy+5,-1,1,8,goldBright,1.3);
    cornerBracket(fx+5,fy+fh-5,1,-1,8,goldBright,1.3);
    cornerBracket(fx+fw-5,fy+fh-5,-1,-1,8,goldBright,1.3)
   }

   const cx=fx+33,cy=fy+50;
   ctx.beginPath();ctx.arc(cx,cy,19.5,0,Math.PI*2);
   ctx.fillStyle=statusColor+'20';ctx.fill();
   ctx.strokeStyle=statusColor+'8c';ctx.lineWidth=1.2;ctx.stroke();
   if(bosses>0)crownIcon(cx,cy,10,violet);
   else if(statusTag==='来袭')swordIcon(cx,cy,9.2,crimson);
   else if(statusTag==='索贡')diamond(cx,cy,9,amber);
   else if(statusTag==='停战')truceIcon(cx,cy,10,mint);
   else shieldIcon(cx,cy,9.8,gold);

   label(warName,fx+63,fy+26,18.5,fHover?pale:statusTag==='来袭'?'#f2d5cf':pale,true,'left',172,13);
   pill(fx+fw-70,fy+14,56,23,statusTag,statusColor+'28',statusColor,statusColor,13,10.5);

   if(focusUnit){
    label(shownComp,fx+63,fy+51,14,'#e3ddd0',false,'left',fHover?162:192,11.5);
    const hpText=focusHp+'/'+focusMaxHp;
    const hpW=Math.min(76,Math.ceil(top.measure(hpText,13,true))+4);
    label(focusLabel,fx+63,fy+73,13.5,focusHit?pale:focusUnit.kind==='boss'?violet:statusColor,true,'left',fw-86-hpW,11);
    label(hpText,fx+fw-14,fy+73,13,focusHit?pale:dim,true,'right',hpW,10.5);
    meter(fx+63,fy+87,fw-77,6.5,focusHpRatio,focusHit?pale:focusUnit.kind==='boss'?violet:crimson,'#1e1619',true,true)
   }else{
    wrapLabel(shownComp,fx+63,fy+54,fHover?160:192,14,16,'#e0d8c8',false,'left',2,11);
    const sub=statusTag==='索贡'?'回应倒计 '+demandLeft+' 秒 · 好感 '+relation:truceLeft>0?'停战余 '+truceLeft+' 秒 · 好感 '+relation:(societyOn?'点击定位'+enemyLabel+'阵营':'点击定位烬旗部阵营');
    label(sub,fx+63,fy+82,13.5,statusTag==='索贡'?amber:truceLeft>0?mint:gold,false,'left',218,11)
   }
   if(fHover){
    pill(fx+fw-66,fy+42,54,19,'定位','#3f321e',goldBright,goldBright,11,9.5)
   }else{
    crosshairIcon(fx+fw-22,fy+52,8.5,gold+'be')
   }
   addZone('warFocus',fx,fy,fw,fh);

   line(338,24,338,108,'#8b6f4748',1);

   // 中区：我方身份、耐久、好感与击杀简报
   const gx=352,gw=224;
   const idBar=!!identity;
   if(identity){
    box(gx,13,gw,19,9.5,identity.color+'2a',identity.color+'cc',1.1);
    diamond(gx+12,22.5,3.8,identity.color);
    label('我方 '+identity.name+' · '+identity.god,gx+22,23,13.5,identity.color,true,'left',gw-30,10.5)
   }
   const yD=idBar?46:31,yDM=idBar?57:45,yR=idBar?75:69,yRM=idBar?86:81,yS=idBar?106:104;
   const intColor=integrity<35?crimson:integrity<65?amber:mint;
   shieldIcon(gx+8,yD,7.5,intColor);
   label('聚落耐久',gx+22,yD,15,pale,true,'left',108,12);
   label(integrity+'%',gx+gw,yD,15,intColor,true,'right',56,12);
   meter(gx,yDM,gw,idBar?6:7,integrity/100,intColor,'#18262b',true,true);

   const relColor=relation>=60?mint:relation<35?crimson:amber;
   label(societyOn?enemyShort+'好感':'烬旗部好感',gx,yR,14.5,dim,false,'left',126,11.5);
   label(String(relation),gx+gw,yR,14.5,relColor,true,'right',46,11.5);
   meter(gx,yRM,gw,idBar?5.5:6.5,relation/100,relColor,'#18262b',true,true);

   label('守军 '+defenders,gx,yS,14,'#b2c7ce',true,'left',68,11);
   line(gx+69,yS-8,gx+69,yS+8,'#556568');
   label('击杀 '+kills,gx+79,yS,14,pale,false,'left',66,11);
   line(gx+146,yS-8,gx+146,yS+8,'#556568');
   label('首领 '+bossKills,gx+156,yS,14,bossKills>0?violet:dim,bossKills>0,'left',68,11);

   line(588,24,588,108,'#8b6f4748',1);

   // 右区：战时策略三键（守城 / 出猎 / 谈和）
   label('战时策略',602,26,16,goldBright,true,'left',106,13);
   const stanceText=stance==='guard'&&stanceLeft>0?'守城余 '+stanceLeft+' 秒'
    :stance==='hunt'&&stanceLeft>0?'出猎余 '+stanceLeft+' 秒'
    :truceLeft>0?'停战余 '+truceLeft+' 秒'
    :'择策应敌';
   label(stanceText,942,26,14,activeStrategy?mint:dim,!!activeStrategy,'right',214,11.5);

   const guardAct=stance==='guard'&&stanceLeft>0;
   const huntAct=stance==='hunt'&&stanceLeft>0;
   const parleyAct=(stance==='parley'&&stanceLeft>0)||truceLeft>0;

   button('guard',602,42,106,70,'守城',guardAct?'余'+stanceLeft+'s · 4木':canGuard?'4木 · 修10':'缺'+(4-curWood)+'木·需4',
    mint,guardAct,canGuard,{size:19,capSize:13,edge:mint,top:'#2e5450',bot:'#1b3433',softTop:'#24423f',softBot:'#152727',hotInk:pale,glow:'#7eaba255',bar:guardAct?stanceLeft/18:null});
   button('hunt',719,42,106,70,'出猎',huntAct?'余'+stanceLeft+'s · 5粮':canHunt?'5粮 · 加伤':'缺'+(5-curFood)+'粮·需5',
    amber,huntAct,canHunt,{size:19,capSize:13,edge:crimson,top:'#63302d',bot:'#3b1c1d',softTop:'#492727',softBot:'#261617',hotInk:pale,glow:'#be625855',bar:huntAct?stanceLeft/18:null});
   button('parley',836,42,106,70,'谈和',truceLeft>0?'停战 '+truceLeft+'s':canParley?'10粮 · 3天':'缺'+(10-curFood)+'粮·需10',
    goldBright,parleyAct,canParley,{size:19,capSize:13,edge:gold,top:'#5d4929',bot:'#3a2d1b',softTop:'#463822',softBot:'#251f15',hotInk:pale,glow:'#cfa86655',bar:truceLeft>0?truceLeft/18:null})
  },topTheme);

  // ───────────────────────────── 底板：手柄提示与聚焦反馈 ─────────────────────────────
  const hoverHint=hoverCueFor(hoverKey,n,powerNames,powerCosts,curPower,unlockedArr,divinity,gifts,g,speed,timed,thunderCd,liveCount,t.count,altarOpen,jobNames,menuKind,societyOn,paleo,timeOpen);
  const activeText=t.sanctum?activePowers(t).join(' · '):''
  const jumpNotice=tl.jumping?('时间跳跃至第 '+(tl.targetDay??'—')+' 天 · 进度 '+pct(tl.progress)+(tl.waiting?' · 等待模型':'')+' · 实际 '+fmtMult(tl.actual)):'';
  const defaultNotice=tl.jumping?(jumpNotice||'时间跳跃中')
   :timeOpen?(tl.waiting?'时间调整 · 等待模型':'时间调整 · 选择按日或按年 · 输入数量后确认跳跃')
   :!speed?'模拟暂停'
   :altarOpen&&menuSociety?(paleo?'游群 · 选择页签或条目，或返回游群面板':'文明 · 选择页签或条目，或返回文明面板')
   :altarOpen&&statusTag==='来袭'?'⚠ '+warName+' · 返回文明面板可下达战令'
   :g&&!paleo?'新的祭品已送达左侧祭坛（接纳 +1 神格）'
   :altarOpen?'祭坛 · 选择祭仪，或返回文明面板'
   :paleo?('旧石器时代 · '+dawnTitle+' · '+population+' 人 · '+(housing<=0?'野外露宿':housingShort))
   :earlySociety?((identity?identity.name+' · ':'')+'时代 '+(stageName||'—')+' · 民心 '+trust+' · 床位 '+bedUsed+'/'+housing)
   :(statusTag==='来袭'?'⚠ '+warName+' · 上方择策应敌或右板雷霆打击'
   :activeText||'右手指向面板，按扳机操作');
  const commandLine=(typeof commandStatus==='string'&&commandStatus!=='待命')?commandStatus.trim():'';
  const decision=commandLine.includes('确认'),cancellable=decision||commandLine.includes('取消')||/正在听|转写/.test(commandLine);
  const notice=cancellable?commandLine:commandLine?(message&&message!==commandLine?message+' · '+commandLine:commandLine):(message||defaultNotice);
  const botTheme=altarOpen?menuTheme:g?'offering':statusTag==='来袭'?'raid':'gold';
  const leftGoal=paleo?('求生分工 · '+(t.goal||'分配族人求生')):((t.plan?'议事方案':'自主方针')+' · '+(t.goal||'分配村落人手'));
  const rightStat=paleo?('求生 '+pct(dawnProgress)+' · 自主 '+t.free+'/'+t.count+' 人'):(rankTitle+' · 自主 '+t.free+'/'+t.count+' 人');

  bottom.draw(null,[notice,leftGoal,rightStat,hoverHint,botTheme,commandLine,altarOpen?1:0,altarOpen?menuKind:'',societyOn?1:0,paleo?1:0],()=>{
   const {label,wrapLabel,line,diamond,pill,keycap}=bottom;
   // 顶部主提示（支持超长文本自适应缩字/双行，保持既有触发提示）
   wrapLabel(notice,botW/2,29,720,19.5,19,g?goldBright:statusTag==='来袭'?'#f0d4ce':goldBright,true,'center',2,12.5);

   // 中央刻线：聚焦可交互按钮时显示清晰的扳机触发胶囊，不遮挡主提示与键位表
   line(23,57,757,57,g?'#e2be7878':'#8b6f4762',1);
   if(hoverHint){
    const pw=clamp(Math.ceil(bottom.measure(hoverHint,12,true))+32,160,520);
    pill(botW/2-pw/2,47.5,pw,19,hoverHint,'#1f2c30',g?goldBright:gold,goldBright,12,10)
   }else{
    diamond(botW/2,57,g?5:4.2,g?goldBright:gold)
   }

   // 左手/右手键位提示（增加古铜键帽视觉锚点，保持全部原按键名与语义）
   pill(26,70,54,21,'左手','#182e2e',mint,mint,14,11.5);
   label('摇杆转星 / 按下藏面板  ·  扳机加选',90,80.5,17,pale,false,'left',424,13);
   keycap(560,70,22,21,'X','mint');label('暂停',590,80.5,16.5,pale,true,'left',48,13);
   keycap(656,70,22,21,'Y','mint');label('复位',686,80.5,16.5,pale,true,'left',48,13);

   pill(26,100,54,21,'右手','#2e2418',gold,goldBright,14,11.5);
   label('扳机选择 · 握把集结 · 摇杆缩放，按住说话',90,110.5,17,pale,false,'left',454,13);
   keycap(560,100,22,21,'A','gold');label(decision?'确认':cancellable?'等待':'聚焦',590,110.5,16.5,pale,true,'left',48,13);
   keycap(656,100,22,21,'B','gold');label(cancellable?'取消':'清选',686,110.5,16.5,pale,true,'left',48,13);

   // 末行状态：左右分列，避免 36 字议案目标挤压右侧阶位/自主人数
   label(rightStat,754,142,15.5,mint,true,'right',226,12);
   label(leftGoal,26,142,15.5,dim,false,'left',488,11.5)
  },botTheme)
 }
 return {group,hit,update,altarAction,altarInfo,timeAction,get altarOpen(){return altarOpen&&menuKind==='altar'},get societyOpen(){return altarOpen&&menuKind==='society'},get menuOpen(){return altarOpen},get timeOpen(){return timeOpen}}
}

function hoverCueFor(key,n,powerNames,powerCosts,curPower,unlockedArr,divinity,gifts,g,speed,timed,thunderCd,liveCount,count,altarOpen=false,jobNames=jobs,menuKind='altar',societyOn=false,paleo=false,timeOpen=false){ 
 if(!key||key==='panel')return '';
 if(key==='grace')return '右扳机 · 瞄准赐福，锁定后 A 确认 / B 取消';
 if(key==='time')return '右扳机 · 打开时间调整';
 if(key==='timeConfirm')return '右扳机 · 确认并开始跳跃';
 if(key==='timeBack')return '右扳机 · 返回原面板';
 if(key==='timeDay')return '右扳机 · 按日跳跃';
 if(key==='timeYear')return '右扳机 · 按年跳跃';
 if(key==='timePlus10')return '右扳机 · 数量加 10';
 if(key==='timePlus1')return '右扳机 · 数量加 1';
 if(key==='timeMinus1')return '右扳机 · 数量减 1';
 if(key==='timeMinus10')return '右扳机 · 数量减 10';
 if(key==='timeClear')return '右扳机 · 清空数量';
 if(key==='timeBackspace')return '右扳机 · 删除一位';
 if(/^timeDigit[0-9]$/.test(key))return '右扳机 · 输入数字';
 if(key==='altar')return '右扳机 · 打开祭坛';
 if(key==='society')return paleo?'右扳机 · 开关游群面板':'右扳机 · 开关文明面板';
 if(/^altarTab[0-5]$/.test(key||''))return menuKind==='society'?(paleo?'右扳机 · 切换游群页签':'右扳机 · 切换文明页签'):'右扳机 · 切换祭坛页签';
  if(key==='altarBack')return paleo?'右扳机 · 返回游群面板':'右扳机 · 返回文明面板';
 if(key==='altarPrev')return menuKind==='society'?(paleo?'右扳机 · 游群上一页':'右扳机 · 文明上一页'):'右扳机 · 祭坛上一页';
 if(key==='altarNext')return menuKind==='society'?(paleo?'右扳机 · 游群下一页':'右扳机 · 文明下一页'):'右扳机 · 祭坛下一页';
 if(/^altarRow[0-2]$/.test(key||''))return menuKind==='society'?'右扳机 · 执行社会指令':'右扳机 · 施行祭仪';
 if(key==='accept')return '右扳机 · 接纳'+(g?'「'+gifts[g.kind]+'」':'献礼')+'（神格 +1）';
 if(key==='return')return '右扳机 · 返还族人并换取物资';
 if(key==='pause')return timeOpen?'右扳机 · 中止跳跃并暂停':speed?'右扳机 · 暂停演化':'右扳机 · 继续演化';
 if(key==='1x')return '右扳机 · 切换至 1× 速度';
 if(key==='10x')return '右扳机 · 切换至 10× 速度';
 if(key==='100x')return '右扳机 · 切换至 100× 速度';
 if(key==='1000x')return '右扳机 · 切换至 1000× 速度';
 if(key==='ask')return '右扳机 · 开关村落议事';
 if(key==='home')return '右扳机 · 复位星球视角';
 if(key==='exit')return '右扳机 · 退出 VR（需二次确认）';
 if(key==='all')return '右扳机 · 选中全部居民';
 if(key==='auto')return '右扳机 · 令选中居民恢复自主';
 if(key==='clear')return '右扳机 · 取消当前选择';
 if(key==='warFocus')return '右扳机 · 镜头聚焦首要威胁';
 if(key==='guard')return '右扳机 · 耗 4 木守城（修 10 耐久）';
 if(key==='hunt')return '右扳机 · 耗 5 粮出猎（加强拦截）';
 if(key==='parley')return '右扳机 · 耗 10 粮谈和（停战 3 天）';
 if(/^job[0-3]$/.test(key)){
  const i=Number(key[3]);
  return n?'右扳机 · 指引 '+n+' 人'+jobNames[i]+'（3 天）':i===3?(societyOn?'右扳机 · 近看祭石台':'右扳机 · 近看霜湾圣所'):'右扳机 · 定位'+jobNames[i]+'区'
 }
 if(/^a[0-3]$/.test(key)){
  const i=Number(key[1]);
  if(!unlockedArr[i])return powerNames[i]+' · 差 '+Math.max(0,rankGates[i]-divinity)+' 点神格解锁';
  if(i<2&&timed[i]>0)return powerNames[i]+' · 正在生效（余 '+timed[i]+' 秒）';
  if(i===3&&thunderCd>0)return powerNames[i]+' · 冷却中（余 '+thunderCd+' 秒）';
  if(i===2&&count>=maxPop)return powerNames[i]+' · 人口已满（'+maxPop+'）';
  if(i===3&&liveCount===0)return powerNames[i]+' · 当前暂无来敌';
  if(curPower<powerCosts[i])return powerNames[i]+' · 神力不足（缺 '+(powerCosts[i]-curPower)+'）';
  return '右扳机 · 预览「'+powerNames[i]+'」（'+powerCosts[i]+' 神力）'
 }
 return ''
}
