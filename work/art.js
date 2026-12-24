// Hand-etched bronze & platinum vector heraldry, engraved coastal panoramas, and antique astral chart. No external requests.
import {rng} from './sim.js';

const pict={
// 神力：黄铜白金星盘八芒徽章
star:
 '<circle cx="24" cy="24" r="18.5" fill="#102127" fill-opacity=".62" stroke="#b69054" stroke-width="1.2"/>'+
 '<circle cx="24" cy="24" r="14.5" fill="none" stroke="#c9c2b2" stroke-width=".75" stroke-dasharray="2.5 2.5" opacity=".75"/>'+
 '<path fill="#7a5e39" d="M24 4L28.5 19.5L44 24L28.5 28.5L24 44L19.5 28.5L4 24L19.5 19.5Z"/>'+
 '<path fill="#d8b46d" d="M24 4V24H4L19.5 19.5ZM24 44V24H44L28.5 28.5Z"/>'+
 '<path fill="#a37e47" d="M24 4V24H44L28.5 19.5ZM24 44V24H4L19.5 28.5Z"/>'+
 '<path fill="#ede5d0" d="M24 11L27 21L37 24L27 27L24 37L21 27L11 24L21 21Z"/>'+
 '<path fill="#8e6d42" d="M24 15L26 22L33 24L26 26L24 33L22 26L15 24L22 22Z" opacity=".45"/>'+
 '<circle cx="24" cy="24" r="2.2" fill="#f2ead6" stroke="#5e4628" stroke-width=".8"/>'+
 '<path stroke="#c9c2b2" stroke-width=".9" d="M24 1.5V5M24 43V46.5M1.5 24H5M43 24H46.5" opacity=".8"/>',

// 木材：蚀刻柏松与青铜箍梁
wood:
 '<path fill="#1e3c39" stroke="#7d9d93" stroke-width=".9" d="M20 4L31 19H26.5L34 31H6L13.5 19H9Z"/>'+
 '<path fill="#456e65" d="M20 4L9 19H14L6 31H20Z"/>'+
 '<path stroke="#c9c2b2" stroke-width=".75" d="M20 6V30M15 15L20 12L25 15M11.5 24L20 20L28.5 24" opacity=".68"/>'+
 '<path fill="#664b30" stroke="#c9a261" stroke-width="1" d="M12 33L35 24L43 29L43 36L22 44L12 40Z"/>'+
 '<path fill="#8f6a40" d="M12 33L35 24L42 28.5L20 37Z"/>'+
 '<path stroke="#e5d7b8" stroke-width=".85" d="M25 28L25 36.5M34 25L34 33" opacity=".65"/>'+
 '<ellipse fill="#d6bc8c" stroke="#7d5d35" stroke-width="1" cx="17" cy="37.5" rx="6.5" ry="5"/>'+
 '<ellipse fill="none" stroke="#6d4f2c" stroke-width=".8" cx="17" cy="37.5" rx="3.4" ry="2.5"/>'+
 '<circle cx="17" cy="37.5" r="1.1" fill="#5b4124"/>',

// 粮食：古钱浮雕式大麦禾穗
grain:
 '<path stroke="#b69054" stroke-width="1.6" stroke-linecap="round" d="M11 43Q20 30 28 11"/>'+
 '<path stroke="#967443" stroke-width="1.2" stroke-linecap="round" d="M17 44Q23 32 34 15" opacity=".75"/>'+
 '<path stroke="#c9c2b2" stroke-width=".8" d="M29 10L31 3M31 12L38 8M25 12L21 5M21 17L14 13M34 17L41 14" opacity=".75"/>'+
 '<path fill="#a37e47" stroke="#e4d6b5" stroke-width=".6" d="M24 14Q19 10 21 5Q26 8 24 14ZM27 16Q33 13 36 18Q30 20 27 16ZM21 20Q14 17 14 12Q21 14 21 20ZM25 22Q32 20 35 25Q28 27 25 22ZM18 26Q11 23 11 18Q18 20 18 26ZM22 28Q29 27 32 32Q25 33 22 28Z"/>'+
 '<path fill="#d8b56d" d="M24 14Q21 10 21 5Q24 9 24 14ZM21 20Q16 17 14 12Q19 15 21 20ZM18 26Q13 23 11 18Q16 21 18 26Z"/>'+
 '<path fill="#7c6340" stroke="#c9a261" stroke-width=".75" d="M10 34Q17 31 24 37L21 41Q15 36 8 38Z"/>'+
 '<path fill="#456e65" stroke="#9ab4a9" stroke-width=".6" d="M16 40Q8 41 5 30Q14 32 16 40ZM20 40Q26 39 34 32Q28 43 20 40Z" opacity=".9"/>',

// 人口：古典双翼桂冠三像纹章
people:
 '<path fill="none" stroke="#b69054" stroke-width="1" d="M8 29A17 17 0 0 1 40 29" stroke-dasharray="2 2.2" opacity=".7"/>'+
 '<circle fill="#8a6c44" stroke="#cfc6b3" stroke-width=".75" cx="12.5" cy="18.5" r="4.6"/>'+
 '<path fill="#334c51" stroke="#b69054" stroke-width=".85" d="M4.5 39Q5 26 15.5 25.5L18 39Z"/>'+
 '<circle fill="#8a6c44" stroke="#cfc6b3" stroke-width=".75" cx="35.5" cy="18.5" r="4.6"/>'+
 '<path fill="#334c51" stroke="#b69054" stroke-width=".85" d="M43.5 39Q43 26 32.5 25.5L30 39Z"/>'+
 '<circle fill="#d8b56d" stroke="#ede5d0" stroke-width=".95" cx="24" cy="15.5" r="6.2"/>'+
 '<path fill="#1e363c" stroke="#d8b56d" stroke-width="1.1" d="M12.5 42Q12 24.5 24 24.5Q36 24.5 35.5 42Z"/>'+
 '<path fill="#d8b56d" d="M24 24.5L28 30.5L24 37.5L20 30.5Z" opacity=".9"/>'+
 '<circle cx="24" cy="30.5" r="1.5" fill="#182a2f"/>',

// 巧工：石匠锤镐与黄铜规尺
tool:
 '<path fill="none" stroke="#9ea49b" stroke-width="1.2" d="M24 7L12 41M24 7L36 41" opacity=".45"/>'+
 '<path stroke="#d8b56d" stroke-width=".85" d="M15 33A14 14 0 0 0 33 33" fill="none" opacity=".7"/>'+
 '<path fill="#6d4f2e" stroke="#b89457" stroke-width=".9" d="M11 39L32 14L36.5 18L15.5 43Z"/>'+
 '<path fill="#c49e5d" d="M11 39L32 14L33.5 15.5L12.5 40.5Z"/>'+
 '<path fill="#8e8a7f" stroke="#e4dcc8" stroke-width=".95" d="M10 11L15 6L25 11L39 20L39.5 28L33.5 31L21 20L13 15Z"/>'+
 '<path fill="#d4cbb8" d="M10 11L15 6L25 11L39 20L33 24L20 14Z"/>'+
 '<path fill="#b89050" d="M21 18L24 12L28 14L25 20Z"/>'+
 '<circle cx="24" cy="7.5" r="2.2" fill="#d8b56d" stroke="#2c2216" stroke-width=".8"/>',

// 献礼：青铜三足香鼎与古焰
bowl:
 '<path fill="#8c693d" stroke="#d8b56d" stroke-width="1" d="M12 34L14 43H17.5L16.5 35ZM36 34L34 43H30.5L31.5 35ZM22 36V43H26V36Z"/>'+
 '<path fill="#3a2d20" stroke="#c9a261" stroke-width="1.15" d="M7 22H41L36 33.5Q24 37.5 12 33.5Z"/>'+
 '<path fill="#9d7843" d="M9 23.5H39L36 28H12Z"/>'+
 '<path stroke="#ede5d0" stroke-width=".85" stroke-dasharray="2.5 2" d="M11.5 25.8H36.5" opacity=".75"/>'+
 '<path fill="#1e1711" d="M9 22Q24 19 39 22Q24 25 9 22Z"/>'+
 '<path fill="#a84237" d="M24 21.5C15 21 17 12.5 21 10.5Q20.5 14 22.8 14.2Q27.5 9.5 24 3C31 7.5 29.5 14 27 16Q28.5 14 29 12.5C33.5 15.5 32 21.5 24 21.5Z"/>'+
 '<path fill="#e3be76" d="M24 21.5Q19.5 20.5 21.5 14Q23.5 16.5 24 10Q27.5 14.5 24 21.5Z"/>'+
 '<path fill="#f3ebd8" d="M24 21Q22 19 24 14.5Q26 19 24 21Z"/>',

// 甘霖：白金卷云与斜雨涟漪
rain:
 '<path fill="#234148" stroke="#9db2ab" stroke-width="1.1" d="M12 24.5C4.5 24.5 4.5 14 12.5 13C15 4.5 29 4 32 11.5C42 11 43.5 24 35.5 24.5Z"/>'+
 '<path fill="#3f6568" d="M13 22C7.5 22 7.5 14.5 13.5 13.8C16 7 27.5 6.5 30 12.5C38.5 12 39.5 21.5 33.5 22Z"/>'+
 '<path fill="none" stroke="#e4ddd0" stroke-width=".95" d="M10 17.5Q12 13 16 14Q19.5 7.5 26 9.5Q29.5 10.5 30.5 13.5Q35 12.5 37 16.5" opacity=".78"/>'+
 '<path stroke="#d9d4c6" stroke-width="1.35" stroke-linecap="round" d="M16 27.5L12.5 36.5M24 27.5L20 39M32 27.5L28.5 36.5"/>'+
 '<ellipse cx="19.5" cy="41.5" rx="9" ry="2.6" fill="none" stroke="#85afa3" stroke-width=".9" opacity=".8"/>'+
 '<ellipse cx="19.5" cy="41.5" rx="4" ry="1.1" fill="none" stroke="#e4ddd0" stroke-width=".7" opacity=".7"/>'
};

export function art(k){
 return '<svg class="art" viewBox="0 0 48 48" aria-hidden="true">'+(pict[k]||'')+'</svg>';
}

// Captured from the same dressed meshes as the close view in the game.
import faces from './portraits.json'
export function portrait(i,j,early=false,sex=''){
 const variant=sex==='f'?0:sex==='m'?1:((i*17+2)%11<5?0:1)
 const index=(early?2:0)+variant
 return '<img class="face" alt="" draggable="false" src="'+faces[index]+'">'
}

// 铜版蚀刻海岛古文明气候卷画（替代卡通小屋三角树）
export function seasonArt(id){
 const pal={
  mild:{sky0:'#10282e',sky1:'#2a4c4f',sky2:'#a88959',sun:'#e4c486',far:'#1c353a',mid:'#12282d',sea:'#0d242a',line:'#d6bd8b',mist:'#c7d0c4'},
  rain:{sky0:'#0c1820',sky1:'#243a44',sky2:'#647b7d',sun:'#c8cfcb',far:'#152730',mid:'#0c1b22',sea:'#08171d',line:'#9bb2b1',mist:'#9cb0b0'},
  dry: {sky0:'#261716',sky1:'#5d3428',sky2:'#bd8a4c',sun:'#e8bc72',far:'#3d231c',mid:'#241714',sea:'#171819',line:'#dfb46e',mist:'#c9a074'},
  rich:{sky0:'#1c1922',sky1:'#473335',sky2:'#b5864c',sun:'#e6c07b',far:'#2c2226',mid:'#19181c',sea:'#101a1e',line:'#d9b26f',mist:'#ccb393'}
 }[id]||{sky0:'#10282e',sky1:'#2a4c4f',sky2:'#a88959',sun:'#e4c486',far:'#1c353a',mid:'#12282d',sea:'#0d242a',line:'#d6bd8b',mist:'#c7d0c4'};
 const g=rng(521);
 let s='<svg class="scene" viewBox="0 0 260 88" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+
  '<defs>'+
   '<linearGradient id="sky'+id+'" x1="0" y1="0" x2="0" y2="1">'+
    '<stop offset="0%" stop-color="'+pal.sky0+'"/>'+
    '<stop offset="56%" stop-color="'+pal.sky1+'"/>'+
    '<stop offset="100%" stop-color="'+pal.sky2+'"/>'+
   '</linearGradient>'+
   '<radialGradient id="sunGlow'+id+'" cx="72%" cy="46%" r="48%">'+
    '<stop offset="0%" stop-color="'+pal.sun+'" stop-opacity=".46"/>'+
    '<stop offset="45%" stop-color="'+pal.sun+'" stop-opacity=".14"/>'+
    '<stop offset="100%" stop-color="'+pal.sun+'" stop-opacity="0"/>'+
   '</radialGradient>'+
   '<linearGradient id="sea'+id+'" x1="0" y1="0" x2="0" y2="1">'+
    '<stop offset="0%" stop-color="'+pal.sky2+'" stop-opacity=".34"/>'+
    '<stop offset="28%" stop-color="'+pal.sea+'"/>'+
    '<stop offset="100%" stop-color="#050e11"/>'+
   '</linearGradient>'+
  '</defs>';
 // 天幕与斜阳星盘弧线
 s+='<rect width="260" height="58" fill="url(#sky'+id+')"/>';
 s+='<rect width="260" height="58" fill="url(#sunGlow'+id+')"/>';
 s+='<circle cx="187" cy="40" r="34" fill="none" stroke="'+pal.line+'" stroke-width=".45" opacity=".24" stroke-dasharray="3 3"/>';
 s+='<circle cx="187" cy="40" r="22" fill="none" stroke="'+pal.line+'" stroke-width=".5" opacity=".32"/>';
 s+='<circle cx="187" cy="40" r="10.5" fill="'+pal.sun+'" opacity=".86"/>';
 // 云层细笔纹
 s+='<path d="M0 19Q34 15 74 20Q104 23 136 18M146 27Q184 22 222 26Q244 28 260 25" fill="none" stroke="'+pal.mist+'" stroke-width=".9" opacity=".22"/>';
 s+='<path d="M8 29Q48 25 92 29M174 16Q212 12 252 17" fill="none" stroke="'+pal.mist+'" stroke-width=".6" opacity=".18"/>';
 // 远海群岛剪影
 s+='<path d="M0 57L14 44L32 48L54 34L78 46L96 42L122 52L144 48L164 55L204 51L226 39L246 46L260 41V59H0Z" fill="'+pal.far+'" opacity=".78"/>';
 // 远山脊高光
 s+='<path d="M32 48L54 34L78 46M204 51L226 39L246 46" fill="none" stroke="'+pal.line+'" stroke-width=".55" opacity=".32"/>';
 // 中景海岬与古石柱灯塔遗迹
 s+='<path d="M0 57Q26 43 68 47L102 56L134 59H0Z" fill="'+pal.mid+'"/>';
 s+='<path d="M168 58Q204 50 232 46Q248 44 260 49V60H168Z" fill="'+pal.mid+'"/>';
 // 古石岬角灯塔/方尖遗迹（替代卡通红顶小屋）
 s+='<path d="M62 46.5V34L66 29L70 34V46.5Z" fill="#091518" stroke="'+pal.line+'" stroke-width=".6" opacity=".95"/>';
 s+='<path d="M64.5 34.5H67.5V37H64.5Z" fill="'+pal.sun+'" opacity=".9"/>';
 s+='<path d="M51 47V41H53V47M55 47V42H57V47M50 41H58" fill="none" stroke="'+pal.line+'" stroke-width=".7" opacity=".7"/>';
 // 悬崖铜版斜线排线
 for(let i=0;i<14;i++){
  const hx=12+i*5.8;
  s+='<path d="M'+hx+' 49L'+(hx-4)+' 56" stroke="'+pal.line+'" stroke-width=".35" opacity=".16"/>';
 }
 // 海岸古船桅帆剪影
 s+='<path d="M148 56L156 56L158 53.5L146 53.5Z" fill="#091518" opacity=".9"/>';
 s+='<path d="M152 53.5V43.5M152 44.5Q157.5 47 156.5 52.5L152 52Z" stroke="'+pal.line+'" stroke-width=".6" fill="'+pal.mist+'" fill-opacity=".22"/>';
 // 深松石海面与斜阳水影
 s+='<rect y="57" width="260" height="31" fill="url(#sea'+id+')"/>';
 s+='<line x1="0" y1="57" x2="260" y2="57" stroke="'+pal.line+'" stroke-width=".65" opacity=".48"/>';
 for(let i=0;i<9;i++){
  const wy=60+i*3.1, ww=30-i*1.6;
  const ox=187+(g()-.5)*6;
  s+='<line x1="'+(ox-ww)+'" y1="'+wy+'" x2="'+(ox+ww)+'" y2="'+wy+'" stroke="'+pal.sun+'" stroke-width="'+(0.75-i*0.04).toFixed(2)+'" opacity="'+(0.52-i*0.045).toFixed(2)+'"/>';
 }
 for(let i=0;i<20;i++){
  const wx=g()*240, wy=59+g()*26, wl=10+g()*26;
  s+='<line x1="'+wx.toFixed(1)+'" y1="'+wy.toFixed(1)+'" x2="'+(wx+wl).toFixed(1)+'" y2="'+wy.toFixed(1)+'" stroke="'+pal.mist+'" stroke-width=".4" opacity=".16"/>';
 }
 // 霖季银雨斜丝 / 飞鸥远影
 if(id==='rain'){
  for(let i=0;i<56;i++){
   const rx=g()*260, ry=g()*82;
   s+='<path d="M'+rx.toFixed(1)+' '+ry.toFixed(1)+'l-3.5 8" stroke="#cfd8d4" stroke-width=".45" opacity=".32"/>';
  }
 }else{
  s+='<path d="M112 22Q115 20 117 22Q119 20 122 22M128 17Q130 15.5 131.5 17Q133 15.5 135 17" fill="none" stroke="'+pal.mist+'" stroke-width=".65" opacity=".45"/>';
 }
 // 精细青铜卷画内框与罗盘角刻
 s+='<rect x="3.5" y="3.5" width="253" height="81" fill="none" stroke="'+pal.line+'" stroke-width=".55" opacity=".32"/>';
 s+='<path d="M3.5 11V3.5H11M249 3.5H256.5V11M3.5 77V84.5H11M249 84.5H256.5V77" fill="none" stroke="'+pal.line+'" stroke-width="1" opacity=".55"/>';
 return s+'</svg>';
}

// 克制深松石古星图背景（替代高饱和蓝青星云）
export function nebula(canvas){
 const w=canvas.width=960,h=canvas.height=600,ctx=canvas.getContext('2d'),g=rng(739),data=ctx.createImageData(w,h),p=data.data;
 const noise=new Float32Array(512*512).map(()=>g()-.5);
 function n(x,y){
  const i=Math.floor(x),j=Math.floor(y),f=x-i,u=y-j,k=(i+512*j)&262143;
  const fx=f*f*(3-2*f),uy=u*u*(3-2*u);
  return (noise[k]*(1-fx)+noise[(k+1)&262143]*fx)*(1-uy)+(noise[(k+512)&262143]*(1-fx)+noise[(k+513)&262143]*fx)*uy;
 }
 for(let y=0,d=0;y<h;y++)for(let x=0;x<w;x++,d+=4){
  const u=x/128,v=y/120;
  const a=n(u,v)+n(u*2+10,v*2)*.68+n(u*4,v*4)*.42+n(u*8,v*8)*.25+n(u*20,v*20)*.18+n(u*42,v*42)*.11;
  const dist=v+.42*u-3.9+.88*a;
  const mag=Math.min(1,Math.max(0,1.08-.95*Math.abs(dist))*(.58+Math.sin(6*a)*.1+a*.42));
  // 深松石暗影夹杂微弱赭金星尘
  const warm=Math.max(0,1-Math.abs(dist)*1.8)*.38;
  p[d]=Math.min(255,22+48*warm+26*u/8);
  p[d+1]=Math.min(255,54+28*warm+20*Math.max(0,.8-u/8));
  p[d+2]=Math.min(255,66+12*Math.max(0,.8-u/8));
  p[d+3]=mag*68;
 }
 ctx.putImageData(data,0,0);

 // 精细羊皮纸米白与白金星点
 for(let i=0;i<3600;i++){
  const x=g()*w,y=g()*h;
  if(Math.abs(y+.405*x-478)>g()*135+34&&i%3!==0)continue;
  const r=g(),alpha=.09+g()*.42;
  ctx.fillStyle=r>.72?'rgba(218,188,130,'+alpha+')':r>.35?'rgba(232,226,208,'+alpha+')':'rgba(155,184,182,'+alpha+')';
  const sz=.35+.55*g();
  ctx.fillRect(x,y,sz,sz);
 }

 // 极淡航海星盘弧线
 ctx.save();
 ctx.strokeStyle='rgba(196,164,106,0.085)';
 ctx.lineWidth=.75;
 ctx.setLineDash([4,6]);
 ctx.beginPath();ctx.arc(w*.5,h*.5,Math.min(w,h)*.44,0,Math.PI*2);ctx.stroke();
 ctx.beginPath();ctx.arc(w*.5,h*.5,Math.min(w,h)*.58,0,Math.PI*2);ctx.stroke();
 ctx.restore();

 // 克制的黄铜星座连线与十字星标
 ctx.strokeStyle='rgba(201,168,108,0.18)';
 ctx.lineWidth=.55;
 for(const arr of [[[135,136],[88,218],[46,237],[31,201],[55,193],[88,218]],[[673,109],[724,75],[741,100],[782,97],[724,75]],[[627,536],[695,484],[763,493],[798,518],[748,522],[763,493]]]){
  ctx.beginPath();
  for(const [x,y] of arr){
   ctx.lineTo(x,y);
   ctx.fillStyle='rgba(222,196,144,0.62)';
   ctx.fillRect(x-1.1,y-1.1,2.2,2.2);
  }
  ctx.stroke();
 }
}
