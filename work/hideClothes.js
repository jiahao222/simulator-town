// 旧石器时代（t.society && t.level===0，任意 dawn）原始人装束、工具、武器与背负物。
// 全部复用 crowd.js 的 Parts 顶点色/PBR/IK 管线；不使用金属、织布工装、帽子、长袍、祭盘或现代模型。
const HIDE=['#6b4a31','#735135','#5e422e','#7a5638','#65452f','#58402d'];
// 灰白野狼毛与斑驳驯鹿皮的主色，保持棕褐、灰白与少量天然赤褐。
const FUR=['#594a3c','#6a5745','#4c463e','#7a6a56','#5c4a3a','#4a3f35'];
const WOLF=['#8a8174','#a29a8c','#6b6358','#b7ad9c','#756b5e','#93887a'];
const REIN=['#7d684f','#94806a','#6b5845','#a08b70','#85725a','#5f4f3f'];
// 亚麻、金棕、赤褐、灰白等自然发色。
const HAIR=[
 ['#2a211b','#6e5644'],['#4a3628','#8a6a4c'],['#665442','#a58a63'],
 ['#6b4330','#a15c38'],['#8a7758','#c0aa82'],['#8f8a80','#d0cabb']
];
const HIDE_DARK='#3f2c1f',FUR_LIGHT='#7c6244',SINEW='#b79a63',OCHRE='#a2522e',OCHRE_DARK='#7e3f26',
 BONE='#c7b58c',STONE='#77776d',STONE_L='#9a998c',STONE_D='#55574f',CHAR='#2c211a',
 WOOD='#533827',WOOD_M='#6a4930',WOOD_L='#7b5838',SKIN='#b47f5a';

// 在裙摆/披肩/袖口下缘添加不规则破边毛皮条与皮条（确定性变化，无随机全局状态）。
function tatters(m,ctx,j,count,yTop,radiusX,radiusZ,zOff,seed,colors,matKey='M_LEATHER'){
 const {rect}=ctx.g,M=ctx.M,mat=M[matKey]||M.M_LEATHER;
 for(let i=0;i<count;i++){
  const a=i/count*Math.PI*2+.17*seed, sn=Math.sin(a), cs=Math.cos(a),
   len=2.1+1.65*Math.abs(Math.sin(i*2.71+seed*.63))+.95*Math.abs(Math.sin(i*1.19+seed)),
   wid=1.15+.62*Math.abs(Math.cos(i*1.77+seed*.41)),
   tilt=(Math.sin(i*2.23+seed*.9))*.16;
  const x=sn*radiusX*(1+.035*Math.sin(i*3.1+seed)),z=zOff+cs*radiusZ*(1+.035*Math.cos(i*2.7+seed));
  m.mat(mat).put(rect,colors[(i+j)%colors.length],x,yTop-len*.46,z,wid,len,.44,tilt,a,0);
  // 尖端再叠一小撮毛。
  if(i%2===0)m.mat(M.M_LEATHER).put(ctx.g.gem,colors[(i+1)%colors.length],x*1.02,yTop-len-.12,z*1.02,wid*.72,.72,.5,0,a,0);
 }
}

// 厚毛领簇：沿肩胸轮廓叠放长短不一的狼毛束，抬起披肩外沿，全部复用同一材质批次。
function furRuff(m,ctx,j,front,seed,y,rx,rz,zOff,span=2.4){
 const M=ctx.M,g=ctx.g,cols=[WOLF[j%6],WOLF[(j+2)%6],FUR[j%6],FUR_LIGHT];
 const n=front?13:11;
 for(let i=0;i<n;i++){
  const q=i/(n-1),a=(q-.5)*span,x=Math.sin(a)*rx,z=zOff+(front?1:-1)*Math.cos(a)*rz,
   len=1.9+.95*Math.abs(Math.sin(i*1.83+seed)),wid=1.25+.55*Math.abs(Math.cos(i*1.37+seed*.7)),
   down=.7+.35*Math.sin(i*2.11+seed);
  m.mat(M.M_LEATHER).put(g.rect,cols[(i+j)%cols.length],x,y-down*.5,z,wid,len,.7,down*.35,a*.92,0);
  if(i%2===0)m.mat(M.M_LEATHER).put(g.gem,cols[(i+1)%cols.length],x*1.05,y-.15,z+(front?.28:-.28),wid*.72,1.15,.62,down*.3,a*.8,0);
  if(i%3===0)m.mat(M.M_LEATHER).put(g.gem,i%2?WOLF[(j+4)%6]:REIN[(j+1)%6],x*1.08,y-.9,z+(front?.24:-.24),wid*.6,1.45,.5,down*.4,a*.85,0);
 }
}
// 斑驳驯鹿皮：在主披肩/裙片上打散的不规则浅斑，避免整块单色。
function dapples(m,ctx,j,front,seed,count,y0,spanY,rx,rz,zOff){
 const M=ctx.M,g=ctx.g,cols=[REIN[(j+1)%6],REIN[(j+3)%6],WOLF[(j+2)%6],FUR_LIGHT];
 for(let i=0;i<count;i++){
  const t=(i+.5)/count,a=(Math.sin(i*2.17+seed)*.5)*2.3,
   x=Math.sin(a)*rx,y=y0+Math.sin(i*1.63+seed*.7)*spanY*.5,
   z=zOff+Math.cos(a)*rz*(front?1:-1),
   w=.75+.5*Math.abs(Math.sin(i*2.9+seed)),h=.55+.45*Math.abs(Math.cos(i*1.7+seed));
  m.mat(M.M_LEATHER).put(g.rect,cols[i%cols.length],x,y,z,w,h,.24,0,a,.22*Math.sin(i+seed));
 }
}
// 朴素骨针与骨牙系带：细骨针穿过皮襟，几枚兽牙垂在绳结下。
function boneTies(m,ctx,j,front,y,z){
 const M=ctx.M,g=ctx.g,sg=front?1:-1;
 m.mat(M.M_STONE).put(g.gem,BONE,2.75,y-.2,z+.1*sg,.28,1.55,.28,.12,.15,.42)
  .put(g.gem,'#d6c7a2',2.55,y+.45,z+.16*sg,.16,.55,.16,.1,.15,.42)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,2.75,y-.55,z+.12*sg,.52,.5,.4,Math.PI*.5)
  .put(ctx.g.ropeHi,'#a8894d',2.75,y-1.1,z+.16*sg,.3,1.25,.3,.08,.12,-.32);
 for(let k=0;k<3;k++)m.mat(M.M_STONE).put(g.gem,k===1?BONE:'#d2c39c',2.72+(k-1)*.42,y-1.75-Math.abs(k-1)*.22,z+.18*sg,.28,.72-.1*Math.abs(k-1),.24,.1,k*.3,(k-1)*.28);
}
// 兽皮斜跨披风：贴合胸背的窄幅毛皮，不规则边缘，绝不整块遮挡。
function furSash(m,ctx,j,front){
 const {rect,gem}=ctx.g,M=ctx.M,base=HIDE[j%6],fur=FUR[j%6],rein=REIN[(j+1)%6],wolf=WOLF[(j+2)%6];
 const zs=front?1:-1;
 for(let k=0;k<5;k++){
  const q=k/4,x=3.55-7.15*q,z=front?4.02+1.55*q:-3.72-1.15*q,
   y=14.15-10.35*q,rot=Math.atan2(-10.35,-7.15);
  const cloth=[base,fur,rein,base,fur][k];
  m.mat(M.M_LEATHER).put(rect,cloth,x,y,z,5.05+(k%2)*.22,2.18,.58,0,0,rot);
  m.mat(M.M_LEATHER).put(gem,k%2?wolf:rein,x+Math.sin(k)*.65,y-.55,z+zs*.18,1.0,1.15,.5,0,0,rot*.5);
  m.mat(M.M_LEATHER).put(gem,k%2?FUR_LIGHT:HIDE_DARK,x+Math.sin(k*2.1)*.42,y+.32,z+zs*.2,.5,.8,.34,0,0,rot*.4);
 }
 // 披风下摆毛边与骨/牙扣饰。
 for(let k=0;k<5;k++){
  const q=(k+.3)/5,x=-4.2-1.0*q+Math.sin(k*2.1)*.3,y=3.5-q*1.4,z=front?4.22:-3.98;
  m.mat(M.M_LEATHER).put(gem,k%2?fur:base,x,y,z,.9,1.45,.55,.2,k*.4,.2);
 }
 m.mat(M.M_STONE).put(gem,BONE,3.35,14.0,front?4.55:-4.25,1.05,1.25,.38,0,0,.35)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,3.35,14.0,front?4.72:-4.45,.75,.75,.55,Math.PI*.5);
}

function ochreMarks(m,ctx,j,front=true){
 const {rect,gem}=ctx.g,M=ctx.M;
 // 胸前/肩部少量赭石条纹与手印，不覆盖整面。
 m.mat(M.M_PAINT).put(rect,OCHRE,-1.65,11.1,front?4.46:-4.21,2.55,.44,.16,0,.04,.53)
  .put(rect,OCHRE_DARK,-.55,12.55,front?4.3:-4.05,2.05,.34,.16,0,.04,.62);
 if(j%2===0)m.mat(M.M_PAINT).put(gem,OCHRE,2.05,9.2,front?4.58:-4.3,1.05,1.35,.22,0,.16,.3)
  .put(gem,OCHRE_DARK,1.75,8.55,front?4.59:-4.31,.34,.8,.18,0,.16,.1)
  .put(gem,OCHRE_DARK,2.35,8.62,front?4.59:-4.31,.32,.7,.18,0,.16,-.15);
 // 背部斜向赭石纹。
 if(!front)m.mat(M.M_PAINT).put(rect,OCHRE,0,10.7,4.19,4.6,.38,.14,0,0,-.55);
}

function hideBelt(m,ctx,j){
 const M=ctx.M,base=HIDE[j%6],fur=FUR[j%6];
 m.mat(M.M_LEATHER).rings('#5a3d2a',[[2.72,5.12,3.96,0,base],[3.18,5.24,4.08,0,fur],[4.52,5.18,4.06],[4.94,4.98,3.86,0,SINEW]],10,.012,Math.PI,0,M.M_LEATHER,0);
 // 打结皮绳与垂下的皮条，骨坠。
 m.mat(M.M_STRAW).put(ctx.g.drum,SINEW,.75,3.55,4.22,1.18,.58,1.18,Math.PI*.5)
  .put(ctx.g.rect,base,.92,1.55,4.32,.68,4.1,.34,.06,.1,-.08)
  .mat(M.M_STONE).put(ctx.g.gem,BONE,.92,-.55,4.35,.68,1.15,.4,0,.1,0);
}

function hideNecklace(m,ctx,j){
 const M=ctx.M,c=j%2?BONE:'#8b7452';
 for(let k=0;k<7;k++){
  const a=(k-3)*.26,x=Math.sin(a)*2.55,y=14.62-.34*Math.cos(a)+Math.abs(k-3)*-.08,z=Math.cos(a)*2.75+.58;
  m.mat(k%2?M.M_STONE:M.M_LEATHER).put(ctx.g.gem,k===3?OCHRE:c,x,y,z,.52,k===3?1.05:.78,.34,0,-a,.12);
 }
}

// ===== 近景 =====
export function buildPaleoDrape(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],
  drop=[9.6,8.8,10.6,11.8,9.4,8.4][j%6],w=[7.05,6.82,7.15,7.32,7.0,6.9][j%6];
 m.mat(M.M_LEATHER).rings(base,[[-drop,w,5.42,.4,fur],[-drop+.85,w*.99,5.38,.4],[-drop*.52,w*.91,4.86,.28,base],[-1.8,5.72,4.36],[2.6,4.82,3.78],[3.9,4.62,3.68]],14,.062)
  // 不规则兽皮前摆/后摆叠片，边缘参差但完整覆盖。
  .mat(M.M_LEATHER).rings(fur,[[-drop*1.06,w*.78,4.72,.82,HIDE_DARK],[-drop*.72,w*.86,4.94,.72],[1.2,4.72,3.92]],9,.085,Math.PI,0,M.M_LEATHER,0);
 tatters(m,ctx,j,17,-drop+.25,w*.94,5.28,.5,1.7+j,[base,fur,HIDE_DARK,FUR_LIGHT]);
 // 驯鹿皮裙片斑驳纹与外沿更厚的狼毛垂边。
 dapples(m,ctx,j,true,1.7+j,8,-drop*.58,drop*.55,w*.68,4.35,1.16);
 dapples(m,ctx,j,false,2.9+j,7,-drop*.58,drop*.55,w*.68,4.35,1.16);
 for(let k=0;k<9;k++){
  const a=(k/9-.5)*2.6,x=Math.sin(a)*w*.9,z=.5+Math.cos(a)*5.15,
   len=2.3+.85*Math.abs(Math.sin(k*1.91+j)),wid=1.15+.45*Math.abs(Math.cos(k*1.41+j*.3));
  m.mat(M.M_LEATHER).put(ctx.g.rect,[WOLF[j%6],FUR[j%6],REIN[(j+2)%6]][k%3],x,-drop+.15-len*.35,z,wid,len,.55,.18,a,0);
 }
 // 腰侧垂挂的毛皮条与打制石片挂饰（非现代工具）。
 for(const s of [-1,1]){
  m.mat(M.M_LEATHER).put(ctx.g.rect,s*4.15,-2.9,2.95,1.15,6.2,.44,.08,s*.24,s*.08)
   .mat(M.M_LEATHER).put(ctx.g.gem,fur,s*4.2,-6.2,3.15,.85,1.7,.55,0,s*.32,0);
 }
 m.mat(M.M_STONE).put(ctx.g.gem,STONE,-3.55,-.25,4.1,.92,1.5,.36,0,.1,.16)
  .put(ctx.g.gem,STONE_L,-3.42,.35,4.22,.42,.7,.22,0,.1,-.2)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,-3.55,.85,3.98,.55,.55,.45,Math.PI*.5);
 // 赭石裙边涂记。
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,0,-drop+1.35,5.47,3.8,.42,.16,0,0,.04)
  .put(ctx.g.rect,OCHRE_DARK,1.8,-drop+1.24,5.38,1.8,.32,.16,0,0,-.42);
 return m;
}

export function buildPaleoBody(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],trim=FUR_LIGHT;
 // 颈部。
 m.mat(M.M_SKIN).rings(SKIN,[[14.1,2.05,2.1],[18.0,1.82,1.86,.1],[19.85,2.1,2.05,.2]],8,0,Math.PI,0,M.M_SKIN,2);
 // 粗制整张兽皮裹身：完整覆盖躯干，不留裸露。
 m.mat(M.M_LEATHER).rings(base,[[-1.5,5.36,3.95],[1.7,4.8,3.72,0,HIDE_DARK],[4.7,4.92,3.88],[8.7,5.86,4.25,.2],[12.6,6.38,4.24,.14],[15.0,5.65,3.48],[16.45,3.45,2.78,0,fur]],12,.058)
  // 单肩兽皮披肩与厚狼毛肩领，抬起外沿形成更厚的御寒轮廓。
  .mat(M.M_LEATHER).rings(WOLF[j%6],[[10.85,6.82,4.72,.02,HIDE_DARK],[12.15,7.12,4.92,-.05,REIN[(j+1)%6]],[13.55,7.22,4.98,-.1,WOLF[j%6]],[14.75,6.86,4.72,-.12,trim],[15.75,5.65,3.86,-.1,REIN[(j+2)%6]],[16.55,3.72,2.96,0,base]],11,.09,Math.PI,0,M.M_LEATHER,0)
  // 粗毛边领口，露出少量颈部但肩胸全遮。
  .mat(M.M_LEATHER).rings(trim,[[15.15,5.85,3.95,.05,WOLF[(j+3)%6]],[16.25,4.38,3.25,0,trim]],11,.1,Math.PI,0,M.M_LEATHER,0);
 tatters(m,ctx,j,15,-1.58,5.22,3.82,.15,3.1+j,[base,fur,HIDE_DARK,trim]);
 // 肩部厚毛层与参差毛尖，前胸后背都加一圈。
 furRuff(m,ctx,j,true,5.2+j,13.15,7.05,4.62,.38,2.5);
 furRuff(m,ctx,j,false,6.4+j,13.15,7.05,4.62,.38,2.5);
 tatters(m,ctx,j,11,11.5,6.72,4.42,.08,5.2+j,[WOLF[j%6],REIN[(j+2)%6],fur,trim]);
 // 躯干驯鹿皮斑驳与骨针牙饰系带。
 dapples(m,ctx,j,true,3.4+j,9,7.2,7.6,5.15,3.98,.36);
 dapples(m,ctx,j,false,4.6+j,8,7.2,7.6,5.15,3.98,.36);
 boneTies(m,ctx,j,true,14.15,4.72);
 boneTies(m,ctx,j,false,14.0,-4.7);
 // 前胸/后背斜跨兽皮披风。
 furSash(m,ctx,j,true);furSash(m,ctx,j,false);
 // 赭石涂饰、骨牙项饰与皮绳腰带。
 ochreMarks(m,ctx,j,true);ochreMarks(m,ctx,j,false);
 hideNecklace(m,ctx,j);hideBelt(m,ctx,j);
 // 侧腰小兽皮囊与短原木/石片挂件。
 m.mat(M.M_LEATHER).put(ctx.g.rect,fur,4.5,1.28,1.55,2.75,3.65,2.55,0,.16,-.07)
  .mat(M.M_LEATHER).put(ctx.g.rect,base,4.56,2.55,1.7,2.9,1.8,2.68,.1,.16,-.07)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,4.62,1.76,2.98,.58,.58,.42,Math.PI*.5)
  .mat(M.M_WOOD).put(ctx.g.drum,WOOD,4.58,-1.25,1.35,.95,4.6,.95,.12,0,-.12);
 return m;
}

// 近景头部：保留原颅面与发帽，只叠加长发、侧发束、赭石面纹与兽牙发饰（绝不戴帽）。
export function buildPaleoHair(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),ht=HAIR[(j||0)%6],hair=ht[0],hair2=ht[1];
 // 后脑长垂发与肩背长发束。
 m.mat(M.M_HAIR).rings(hair,[[-11.2,.9,1.05,-3.65],[-8.1,1.85,1.75,-3.72],[-4.8,2.42,2.3,-3.48],[-2.0,2.62,2.75,-2.95],[-.25,2.72,2.98,-.44]],9,.055)
  .rings(hair2,[[-9.5,.52,.72,-4.38],[-5.8,1.05,1.2,-4.35],[-1.8,1.42,1.52,-3.72],[.4,1.28,1.36,-2.9]],7,.075);
 // 两侧垂发束与鬓发。
 for(const s of [-1,1]){
  m.mat(M.M_HAIR).rings(hair,[[-8.2,.48,.62,s*2.42,s===1?hair2:hair,s*2.15],[-4.6,.82,.95,s*2.38,undefined,s*2.34],[-1.4,1.08,1.15,s*2.35,undefined,s*2.42],[.35,1.0,1.08,s*2.22,undefined,s*2.45]],6,.07)
   .rings(hair2,[[-5.7,.34,.45,s*3.05,undefined,s*1.62],[-1.8,.54,.62,s*3.0,undefined,s*1.95]],5,.05);
 }
 // 赭石额纹/颊纹与一枚骨牙发饰。
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,0,1.55,2.62,2.6,.34,.18,0,0,.02)
  .put(ctx.g.rect,OCHRE_DARK,-.2,1.0,2.79,1.35,.2,.16,0,0,-.02);
 for(const s of [-1,1])m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,s*1.72,-.55,2.62,.26,1.25,.16,0,s*.18,s*.32)
  .put(ctx.g.rect,OCHRE_DARK,s*1.88,-.38,2.55,.18,.82,.14,0,s*.18,s*.32);
 m.mat(M.M_STONE).put(ctx.g.gem,BONE,.95,2.85,-3.0,.55,1.25,.38,.15,.2,.28)
  .put(ctx.g.gem,'#d6c7a2',.35,2.25,-3.15,.24,1.15,.24,.1,.16,.5)
  .mat(M.M_LEATHER).put(ctx.g.ropeHi,SINEW,1.12,2.35,-2.84,.45,.45,.4,Math.PI*.5)
  .put(ctx.g.ropeHi,'#a8894d',.55,1.72,-3.0,.7,.26,.36,0,.1,.32);
 return m;
}

export function buildPaleoArm(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],trim=FUR_LIGHT;
 m.mat(M.M_LEATHER).rings(base,[[-8.55,1.9,1.96,0,WOLF[j%6]],[-7.35,2.14,2.26],[-4.15,2.22,2.32],[-1.05,2.48,2.54],[.7,2.18,2.24],[1.68,1.24,1.34,0,trim]],8,.066)
  .mat(M.M_LEATHER).rings(WOLF[(j+1)%6],[[-8.15,1.96,2.02,0,REIN[(j+2)%6]],[-7.55,2.08,2.16,0,fur]],7,.07,Math.PI,0,M.M_LEATHER,0);
 // 肩部毛皮碎边与上臂皮条绑扎。
 tatters(m,ctx,j,6,-7.3,1.95,2.06,0,4.4+j,[fur,base,trim]);
 m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,-2.0,0,2.5,2.5,2.5,Math.PI*.5)
  .put(ctx.g.ropeHi,SINEW,0,-4.35,0,2.3,2.3,2.3,Math.PI*.5);
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,0,-5.3,2.26,1.55,.34,.18,0,0,.12);
 return m;
}

export function buildPaleoLower(ctx){
 const M=ctx.M,m=new ctx.Parts();
 // 前臂毛皮护腕与裸露手掌（原 lower 的骨骼连杆与握持点不变）。
 m.mat(M.M_SKIN).rings(SKIN,[[-8.26,1.08,1.18],[-5.71,1.35,1.4]],6,0,Math.PI,0,M.M_SKIN,1);
 m.mat(M.M_LEATHER).rings(FUR[1],[[-5.9,1.46,1.5],[-3.2,1.62,1.68],[-1.1,1.8,1.86],[.18,1.58,1.6]],8,.055)
  .rings(HIDE[2],[[-5.7,1.42,1.46,0,FUR_LIGHT],[-2.6,1.58,1.63,0,HIDE[2]]],7,.032,Math.PI,0,M.M_LEATHER,0);
 for(let k=0;k<2;k++)m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,-.35-k*1.35,0,1.9,1.9,1.9,Math.PI*.5);
 m.mat(M.M_LEATHER).put(ctx.g.rect,HIDE[0],0,-1.9,1.92,.85,2.5,.22,.05,.08,.22)
  .put(ctx.g.gem,FUR[3],.25,-3.1,1.86,.7,.75,.3,0,.1,0);
 m.mat(M.M_SKIN).put(ctx.g.round,SKIN,0,-8,0,2.72,3.4,2.88,0,0,0,M.M_SKIN);
 return m;
}

export function buildPaleoThigh(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[(j||0)%6],fur=FUR[(j||0)%6];
 m.mat(M.M_LEATHER).rings(base,[[-7.44,1.82,1.86,0,fur],[-6.2,2.02,2.2],[-3.2,2.34,2.46],[-.9,2.56,2.72],[.38,2.18,2.26,0,base]],8,.05)
  .mat(M.M_LEATHER).rings(REIN[(j+1)%6],[[-7.15,1.82,1.86,0,HIDE_DARK],[-5.8,2.1,2.24,0,WOLF[j%6]]],7,.075,Math.PI,0,M.M_LEATHER,0);
 tatters(m,ctx,j||0,5,-6.35,2.05,2.2,0,2.8+(j||0),[fur,base,HIDE_DARK]);
 return m;
}

export function buildPaleoShin(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[((j||0)+1)%6],fur=FUR[((j||0)+2)%6];
 m.mat(M.M_LEATHER).rings(WOLF[(j+1)%6],[[-7.2,1.62,1.68,0,base],[-5.9,1.66,1.8],[-4.2,1.78,1.94],[-2.2,1.96,2.15],[-1.35,2.04,2.24,0,fur],[.46,1.82,1.84,0,base]],8,.052);
 // 交叉皮绳绑腿与毛皮翻边。
 for(let k=0;k<4;k++){
  const y=-5.85+k*1.18,r=1.62+k*.12;
  m.mat(M.M_STRAW).put(ctx.g.ropeHi,k%2?SINEW:'#987744',0,y,0,r*1.03,r*1.03,r*1.03,Math.PI*.5,0,k%2?.28:-.28);
 }
 tatters(m,ctx,j||0,5,-1.75,1.98,2.14,0,7.1+(j||0),[fur,base,FUR_LIGHT]);
 m.mat(M.M_LEATHER).put(ctx.g.rect,HIDE_DARK,0,-4.3,1.92,.62,4.6,.26,.08,.05,.16);
 return m;
}

export function buildPaleoFeet(ctx){
 const M=ctx.M,m=new ctx.Parts(),fur=WOLF[2],base=REIN[1];
 // 毛皮包裹的原始鞋：底线仍贴 y=0，轮廓与旧靴一致便于步态零漂移。
 m.mat(M.M_LEATHER).rings(fur,[[0,1.98,4.06,1.25,HIDE_DARK],[.62,2.06,4.22,1.25],[1.75,1.96,3.85,1.2,base],[2.6,1.82,2.62,.55,fur],[3.08,1.74,2.05,.18,base]],8)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,1.72,1.1,.78,.78,.55,Math.PI*.5)
  .put(ctx.g.ropeHi,SINEW,0,2.15,.4,.72,.72,.52,Math.PI*.5);
 m.mat(M.M_LEATHER).put(ctx.g.rect,fur,0,1.2,3.35,2.15,.55,1.45,.16,0,0)
  .put(ctx.g.gem,FUR_LIGHT,0,.66,4.18,1.55,.72,.75,-.12,0,0);
 return m;
}

// ===== 中景 =====
export function buildPaleoMidLeg(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[(j||0)%6],fur=FUR[((j||0)+1)%6];
 m.mat(M.M_LEATHER).rings(base,[[-27.8,1.98,3.92,1.15,HIDE_DARK],[-26.7,1.86,3.25,.86],[-24,1.78,2.55,.45,fur],[-20.5,1.88,2.16,.16],[-18.2,2.06,2.3,0,fur],[-11.4,2.3,2.48,.1],[-5.2,2.36,2.5,0,base],[.3,2.26,2.38,0,base]],7,.035);
 for(let k=0;k<3;k++){
  const y=-18.6+k*2.25,r=2.1+k*.09;
  m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,y,0,r*1.04,r*1.04,r*1.04,Math.PI*.5);
 }
 m.mat(M.M_LEATHER).rings(WOLF[(j+1)%6],[[-23.2,1.92,2.7,.5,REIN[(j+3)%6]],[-20.7,2.1,2.44,.2,base]],6,.055,Math.PI,0,M.M_LEATHER,0);
 return m;
}

export function buildPaleoMidBody(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],trim=FUR_LIGHT,
  drop=[9.8,9.0,10.6,11.8,9.6,8.8][j%6],width=[7.0,6.8,7.1,7.25,6.95,6.85][j%6],
  hY=21.1,hZ=.38,cheek=['#be8a66','#a77452','#976447','#c49470','#aa7b58'][j%5],
  ht=HAIR[(j||0)%6],hair=ht[0],hairTone=ht[1];
 // 下摆与躯干兽皮裹身，完整覆盖不露体。
 m.mat(M.M_LEATHER).rings(base,[[-drop,width,5.35,.42,fur],[-drop*.46,width*.9,4.9,.32],[-1.2,4.7,3.75,0,HIDE_DARK],[3.3,4.86,3.84],[8.4,5.86,4.22,.18,base],[12.8,6.3,4.18,.1,fur],[15.2,5.5,3.4,0,base],[16.45,3.4,2.72,0,fur]],7,.045)
  .mat(M.M_LEATHER).rings(WOLF[j%6],[[10.9,6.78,4.68,.02,trim],[12.3,7.08,4.86,-.06,REIN[(j+1)%6]],[13.7,7.12,4.84,-.1,WOLF[j%6]],[14.7,6.72,4.58,-.1,base]],7,.085,Math.PI,0,M.M_LEATHER,0);
 // 不规则毛皮下摆与狼毛厚肩绒。
 tatters(m,ctx,j,11,-drop+.3,width*.92,5.15,.45,2.3+j,[fur,base,HIDE_DARK]);
 furRuff(m,ctx,j,true,3.1+j,13.3,7.05,4.55,.36,2.4);
 furRuff(m,ctx,j,false,4.2+j,13.3,7.05,4.55,.36,2.4);
 dapples(m,ctx,j,true,4.4+j,6,8.2,6.4,5.0,4.04,.32);
 dapples(m,ctx,j,false,5.1+j,6,8.2,6.4,5.0,4.04,.32);
 boneTies(m,ctx,j,true,14.0,4.62);
 boneTies(m,ctx,j,false,13.9,-4.62);
 // 肩胸斜跨毛皮条。
 for(const front of [true,false]){
  for(let k=0;k<3;k++){
   const q=k/2,x=3.3-6.5*q,y=14.0-9.6*q,z=front?4.05+1.35*q:-3.72-.95*q,rot=Math.atan2(-9.6,-6.5);
   m.mat(M.M_LEATHER).put(ctx.g.rect,k%2?fur:base,x,y,z,5.8,2.25,.62,0,0,rot);
  }
 }
 // 皮绳腰带与骨坠。
 m.mat(M.M_LEATHER).rings(HIDE_DARK,[[2.72,5.08,3.92],[3.2,5.2,4.04],[4.6,5.12,4]],6,0,Math.PI,0,M.M_LEATHER,0)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,3.55,0,2.1,1.2,2.1,Math.PI*.5)
  .mat(M.M_STONE).put(ctx.g.gem,BONE,.85,2.0,4.1,.72,1.2,.4,0,.1,0);
 // 赭石胸纹。
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,-1.15,10.7,4.42,2.4,.42,.18,0,.03,.53);
 // 颈与头。
 m.mat(M.M_SKIN).rings(SKIN,[[15.8,1.95,1.98],[19.6,1.95,1.92,.18]],5,0,Math.PI,0,M.M_SKIN,0)
  .rings(cheek,[[hY-3.35,1.38,1.45,hZ+.8],[hY-.6,2.45,2.85,hZ+.12],[hY+1.8,2.48,2.78,hZ-.1],[hY+3.35,1.42,1.62,hZ-.2]],6);
 // 长发与后脑发束，不用帽子。
 m.mat(M.M_HAIR).rings(hair,[[hY+.95,2.72,2.96,hZ-.38],[hY+2.9,2.65,2.9,hZ-.34],[hY+4.05,1.0,1.28,hZ-.36]],6)
  .rings(hair,[[hY-8.6,1.05,1.15,hZ-3.55],[hY-5.1,1.85,1.82,hZ-3.6],[hY-1.4,2.35,2.34,hZ-2.95],[hY+.6,2.66,2.96,hZ-.5]],5,.055)
  .rings(hairTone,[[hY-7.2,.52,.68,hZ-4.25],[hY-2.8,1.02,1.18,hZ-4.0],[hY+.3,1.22,1.32,hZ-2.9]],5,.06);
 // 赭石额纹与小骨饰。
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,0,hY+1.52,hZ+2.5,2.5,.34,.18)
  .mat(M.M_STONE).put(ctx.g.gem,BONE,1.0,hY+2.8,hZ-2.95,.62,1.1,.38,0,.2,.25);
 return m;
}

export function buildPaleoMidArm(j,ctx){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],trim=FUR_LIGHT;
 m.mat(M.M_SKIN).rings(SKIN,[[-18.0,1.12,1.22],[-15.2,1.35,1.42]],4,0,Math.PI,0,M.M_SKIN,1)
  .mat(M.M_LEATHER).rings(WOLF[(j+1)%6],[[-15.0,1.55,1.63],[-11.2,1.74,1.84],[-8.8,1.9,1.98,0,base]],4,0,Math.PI,0,M.M_LEATHER,0)
  .mat(M.M_LEATHER).rings(fur,[[-13.1,1.64,1.72,0,REIN[(j+2)%6]],[-12.7,1.7,1.78,0,REIN[(j+2)%6]]],4,0,Math.PI,0,M.M_LEATHER,0)
  .mat(M.M_LEATHER).rings(base,[[-9.4,1.9,1.98,0,trim],[-4.8,2.24,2.34],[-1.2,2.34,2.42],[.9,1.3,1.38,0,fur]],4,0,Math.PI,0,M.M_LEATHER,2);
 m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,0,-5.1,0,2.35,2.35,2.35,Math.PI*.5)
  .put(ctx.g.ropeHi,SINEW,0,-12.3,0,1.9,1.9,1.9,Math.PI*.5);
 return m;
}

// ===== 远景 =====
export function buildPaleoFarFigure(j,ctx,dawn=3){
 const M=ctx.M,m=new ctx.Parts(),base=HIDE[j%6],fur=FUR[j%6],trim=FUR_LIGHT,
  drop=[20.5,20,21.5,23.5,20.5,19.5][j%6],skirtW=[6.7,6.5,6.8,6.95,6.65,6.5][j%6],
  hY=49.7,hZ=.38,guard=j===5,ht=HAIR[(j||0)%6];
 // 双腿：毛皮护腿、绑腿与毛皮鞋。
 for(const s of [-1,1]){
  const ox=s*(guard?3.2:2.55),oz=s*1.1;
  m.mat(M.M_LEATHER).rings(fur,[[0,2.4,4.8,oz+1.2,HIDE_DARK],[5.2,2.05,2.55,oz+1.0,base],[13.5,2.15,2.34,oz*.5,fur],[21.5,2.34,2.46,oz*.25,base],[27.5,2.3,2.38,0,fur]],4,0,Math.PI,0,M.M_LEATHER,0);
  m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,ox,15.2,oz*.55,2.55,2.55,2.55,Math.PI*.5)
   .put(ctx.g.ropeHi,SINEW,ox,18.4,oz*.45,2.48,2.48,2.48,Math.PI*.5);
 }
 // 兽皮裙与不规则下摆。
 m.mat(M.M_LEATHER).rings(base,[[drop,skirtW,5.2,.38,fur],[drop*.65,skirtW*.95,4.95,.34,base],[25.5,5.1,4.06,.12],[32.3,4.85,3.82,0,HIDE_DARK],[39.6,6.18,4.2,.16],[44.2,5.55,3.32,0,base]],5,.032,Math.PI,0,M.M_LEATHER,3);
 // 下摆毛边与斜跨披风。
 for(let i=0;i<7;i++){
  const a=i/7*Math.PI*2+.3,sn=Math.sin(a),cs=Math.cos(a),len=5.2+2.4*Math.abs(Math.sin(i*2.3+j*.7));
  m.mat(M.M_LEATHER).put(ctx.g.rect,i%2?fur:HIDE_DARK,sn*skirtW*.92,drop-len*.35,.38+cs*4.8,2.35,len,.62,.06,a,0);
 }
 for(const front of [true,false]){
  for(let k=0;k<3;k++){
   const q=k/2,x=3.7-7.1*q,y=43.5-13.5*q,z=front?4.25+1.0*q:-3.75-.75*q,rot=Math.atan2(-13.5,-7.1);
   m.mat(M.M_LEATHER).put(ctx.g.rect,k%2?fur:base,x,y,z,7.2,2.75,.68,0,0,rot);
  }
 }
 // 肩部厚狼毛披肩、斑驳驯鹿皮与骨牙系带剪影。
 m.mat(M.M_LEATHER).rings(WOLF[j%6],[[39.0,6.9,4.72,.06,HIDE_DARK],[41.3,7.18,4.86,.08,REIN[(j+1)%6]],[43.6,6.7,4.55,.06,WOLF[j%6]],[44.8,4.35,3.55,0,fur]],6,0,Math.PI,0,M.M_LEATHER,0)
  .mat(M.M_LEATHER).rings(trim,[[43.2,5.9,4.0,.05,WOLF[(j+2)%6]],[44.9,4.25,3.4,0,trim]],6,0,Math.PI,0,M.M_LEATHER,0);
 for(let i=0;i<5;i++){
  const a=(i/4-.5)*2.2,x=Math.sin(a)*7.1,z=.1+Math.cos(a)*4.55,ln=4.0+1.4*Math.abs(Math.sin(i*1.7+j));
  m.mat(M.M_LEATHER).put(ctx.g.rect,i%2?WOLF[(j+1)%6]:FUR[j%6],x,41.4-ln*.4,z,2.3,ln,.65,.12,a,0);
 }
 for(let i=0;i<4;i++){
  const a=(i/3-.5)*2.2,x=Math.sin(a)*6.9,z=-.1-Math.cos(a)*4.45;
  m.mat(M.M_LEATHER).put(ctx.g.rect,i%2?WOLF[(j+3)%6]:REIN[(j+1)%6],x,41.4-1.8,z,2.2,3.4,.62,.1,a,0);
 }
 m.mat(M.M_STONE).put(ctx.g.gem,BONE,2.8,42.0,4.9,.85,1.9,.5,.1,.15,.35)
  .mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,2.8,41.2,4.95,.85,.8,.55,Math.PI*.5);
 // 赭石涂饰。
 m.mat(M.M_PAINT).put(ctx.g.rect,OCHRE,-.9,37.4,4.24,3.2,.55,.3,0,.02,.52);
 // 双臂（兽皮袖与毛皮腕）。
 for(const s of [-1,1]){
  const hx=s*(guard?7.2:6.9),hy=guard?(s<0?37.5:38.5):28.8,hz=guard?6.0:s*1.1+1.2;
  m.mat(M.M_LEATHER).rings(WOLF[(j+1)%6],[[hy-2.0,1.65,1.74,hz*.72,SKIN,hx*.92],[20.0,2.22,2.28,.12,trim,s*5.9],[43.2,2.05,2.12,.18,base,s*5.95]],4,0,Math.PI,0,M.M_LEATHER,2);
 }
 // 原始武器/盾剪影。
 if(guard){
  const f=Math.PI*.5;
  m.mat(M.M_LEATHER).put(ctx.g.drum,HIDE_DARK,-7.8,37.0,7.2,19.0,1.6,19.8,f)
   .mat(M.M_PAINT).put(ctx.g.shaft,OCHRE,-7.8,37.0,8.0,15.6,.7,16.4,f)
   .mat(M.M_WOOD).put(ctx.g.shaft,WOOD,7.6,43.0,6.5,1.25,46,1.25)
   .mat(M.M_STONE).put(ctx.g.rect,STONE_L,7.6,66.5,6.5,2.2,8.5,.8);
 }else if(j<3){
  if(dawn>=3){
   // 有柄原始石器只在 dawn 3 出现；更早阶段远景不举已绑柄工具。
   m.mat(M.M_WOOD).put(ctx.g.shaft,j===1?WOOD_M:WOOD,7.3,34.5,3.2,1.15,22,1.15)
    .mat(M.M_STONE).put(ctx.g.rect,STONE,7.3,44.8,4.4,j===0?5.2:2.6,j===0?1.6:4.8,j===0?2.8:4.0);
  }else if(dawn===2&&j===2){
   // 打石阶段只持原石/石锤，不带木柄或藤绑。
   m.mat(M.M_STONE).put(ctx.g.gem,STONE,7.3,30.2,4.4,4.2,5.2,4.8,0,.1,.08)
    .put(ctx.g.gem,STONE_L,7.3,31.4,5.4,2.4,2.8,2.2,.08,.1,.14)
    .mat(M.M_STONE).put(ctx.g.gem,STONE_D,7.3,28.6,4.0,2.4,2.2,2.6,0,.1,0);
  }
 }
 // 头部、长发与赭石额纹（无帽）。
 const cheek=['#be8a66','#a77452','#976447','#c49470','#aa7b58'][j%5],
  hair=ht[0],hairTone=ht[1];
 m.mat(M.M_SKIN).rings(cheek,[[hY-3.8,1.55,1.55,.4],[hY+.2,2.48,2.82,hZ],[hY+3.2,1.45,1.62,hZ-.2]],5,0,Math.PI,0,M.M_SKIN,2)
  .mat(M.M_HAIR).rings(hair,[[hY+1.1,2.7,2.92,hZ-.35],[hY+3.8,1.1,1.35,hZ-.35]],5,0,Math.PI,0,M.M_HAIR,2)
  .rings(hair,[[hY-9.8,1.25,1.35,hZ-3.2],[hY-5.2,2.3,2.2,hZ-3.3],[hY-.6,2.62,2.8,hZ-2.3],[hY+1.7,2.65,2.85,hZ-.4]],4,0,Math.PI,0,M.M_HAIR,0)
  .rings(hairTone,[[hY-7.6,.65,.8,hZ-4.15],[hY-3.6,1.35,1.5,hZ-3.75],[hY+.2,1.5,1.65,hZ-2.7]],4,0,Math.PI,0,M.M_HAIR,0)
  .mat(M.M_PAINT).put(ctx.g.rect,OCHRE,0,hY+1.4,hZ+2.48,2.6,.48,.24);
 return m;
}

// ===== 原始工具 / 武器 / 背负物 =====
// dawn 0/1：只允许手抓、短原木、打制石片；dawn 2/3：允许原始石器与木棒。
export function buildPaleoTool(j,mid,dawn,ctx){
 const M=ctx.M,m=new ctx.Parts(),{drum,shaft,rect,gem,ropeHi,ropeMid}=ctx.g,
  rope=mid?ropeMid:ropeHi,eb='#b89a5b';
 if(dawn<2){
  if(j===0){
   // 手执打制石片：锋利燧石薄片，无木柄无金属。
   m.mat(M.M_STONE).put(gem,STONE,0,4.0,1.2,2.6,9.4,2.3,.06,.1,.1)
    .put(gem,STONE_L,0,6.8,2.35,.95,5.2,1.35,-.12,.1,.24)
    .mat(M.M_STONE).put(gem,STONE_D,0,2.2,1.0,1.7,3.2,1.7,0,.1,0);
   if(!mid)m.mat(M.M_STRAW).put(rope,eb,0,2.0,.55,1.55,1.55,1.75,Math.PI*.5);
  }else if(j===1){
   // 短原木：带树皮、断枝与火烤黑端。
   m.mat(M.M_WOOD).put(mid?shaft:drum,WOOD,0,3.2,0,mid?1.25:1.55,13.5,mid?1.25:1.55)
    .mat(M.M_WOOD).put(rect,WOOD_M,0,6.4,.8,2.1,3.0,2.4,.14,.12,.08)
    .mat(M.M_WOOD).put(drum,CHAR,0,9.75,0,.92,1.1,.92)
    .mat(M.M_LEATHER).put(drum,HIDE_DARK,0,.9,0,mid?1.42:1.72,.7,mid?1.42:1.72);
   if(!mid)m.mat(M.M_WOOD).put(gem,WOOD_L,1.25,5.2,.25,1.2,1.0,2.5,0,.3,.5)
    .put(gem,WOOD_L,-.9,7.1,-.3,1.0,.9,2.1);
  }else{
   // 手执石核/砍砸器：粗糙多面体与浅色打制刃口。
   m.mat(M.M_STONE).put(gem,STONE,0,4.0,0,4.3,6.4,5.2,0,.1,0)
    .put(gem,STONE_L,0,5.4,1.8,3.0,4.2,2.0,.1,.1,.12)
    .mat(M.M_STONE).put(gem,STONE_D,0,2.1,-.6,3.0,2.5,3.1,0,.1,0);
   if(!mid)m.mat(M.M_STRAW).put(rope,eb,0,1.15,0,1.9,1.9,2.0,Math.PI*.5);
  }
  return m;
 }
 if(j===0){
  // 原始石锄/挖掘棒：木柄、打制石片刃与藤皮绑扎。
  m.mat(M.M_WOOD).put(mid?shaft:drum,WOOD,0,4,0,mid?1.32:1.46,25,mid?1.32:1.46)
   .mat(M.M_STONE).put(gem,STONE,0,16,2.1,3.5,4.2,6.2,.12,.06,.06)
   .put(gem,STONE_L,0,15.4,4.3,2.1,2.9,2.2,.1,0,.1);
  m.mat(M.M_STRAW).put(rope,eb,0,13.9,0,2.1,2.1,2.1,Math.PI*.5)
   .put(mid?ropeMid:rope,mid?eb:'#b89a5b',0,15,0,2.2,2.2,2.2,Math.PI*.5);
 }else if(j===1){
  // 木棒/石斧：粗木棒或藤绑燧石斧。
  m.mat(M.M_WOOD).put(mid?shaft:drum,WOOD_M,0,3.5,0,mid?1.42:1.55,22,mid?1.42:1.55)
   .mat(M.M_WOOD).put(rect,WOOD,0,13.8,1.2,3.8,6.2,3.3,.12,.06,.04)
   .mat(M.M_STONE).put(gem,STONE,0,14.0,3.5,2.8,6.8,4.6,.12,0,.08)
   .put(gem,STONE_L,0,13.5,5.2,1.6,5.2,2.0,.1,0,.06);
  m.mat(M.M_STRAW).put(rope,eb,0,11.6,0,1.95,1.95,1.95,Math.PI*.5)
   .put(ctx.g.ropeHi,mid?eb:'#a8894d',0,12.7,0,1.9,1.9,1.9,Math.PI*.5);
 }else{
  // 石锤/手持石核棒。
  m.mat(M.M_WOOD).put(mid?shaft:drum,WOOD,0,4,0,mid?1.35:1.46,24,mid?1.35:1.46)
   .mat(M.M_STONE).put(gem,STONE,0,15.6,0,5.2,6.1,8.4,0,0,.06)
   .put(gem,STONE_L,0,15.5,3.5,3.8,4.4,2.4,.06,0,0)
   .mat(M.M_STONE).put(gem,STONE_D,0,15.4,-3.4,3.6,4.0,2.2,.06,0,0);
  m.mat(M.M_STRAW).put(rope,eb,0,12.2,0,2.0,2.0,2.0,Math.PI*.5)
   .put(ctx.g.ropeHi,mid?eb:'#a8894d',0,13.1,0,1.95,1.95,1.95,Math.PI*.5);
 }
 return m;
}

export function buildPaleoDrillStick(ctx){
 const M=ctx.M,m=new ctx.Parts(),{drum,rect,gem}=ctx.g;
 // 竖直短木棍，底端位于 y=0，方便始终贴住地面火绒。
 m.mat(M.M_WOOD).put(drum,WOOD,0,7.6,0,1.7,15.2,1.7)
  .put(drum,WOOD_M,0,12.4,0,1.48,2.8,1.48)
  .put(drum,CHAR,0,.5,0,.95,1.0,.95)
  .put(gem,WOOD_L,0,14.9,0,.85,1.3,.85)
  // 侧枝节疤让搓动时能看出木棍转动。
  .mat(M.M_WOOD).put(rect,WOOD_L,1.0,10.6,.2,.42,.78,1.9,.1,.2,.1);
 return m;
}

export function buildPaleoDrillBase(ctx){
 const M=ctx.M,m=new ctx.Parts(),{rect,gem}=ctx.g;
 // 贴地木片/火绒与细木屑，位于木棍底端周围。
 m.mat(M.M_WOOD).put(rect,WOOD_M,0,.26,0,5.2,.52,2.7)
  .put(rect,CHAR,0,.54,.15,2.4,.16,1.55)
  .put(rect,'#8c7a55',0,.62,.35,2.2,.22,1.3);
 m.mat(M.M_WOOD).put(rect,WOOD_L,1.9,.46,-.65,2.1,.36,.65,.06,.35,.08)
  .put(rect,WOOD_L,-1.75,.42,.55,1.8,.32,.6,-.05,-.3,-.08)
  .mat(M.M_STONE).put(gem,CHAR,-1.15,.56,-.35,.55,.42,.75,0,.3,0)
  .put(gem,CHAR,.95,.52,-.55,.45,.36,.6,0,-.2,0);
 return m;
}

export function buildPaleoBranch(ctx){
 const M=ctx.M,m=new ctx.Parts(),{shaft,rect,gem}=ctx.g;
 // 居中短木条/带叶枯枝，沿 Y 轴延伸，便于横举或俯身拾取。
 m.mat(M.M_WOOD).put(shaft,WOOD,0,0,0,1.45,20,1.45)
  .put(shaft,WOOD_M,0,-8.1,0,1.72,3.2,1.72)
  .mat(M.M_WOOD).put(rect,WOOD_L,1.4,2.8,.2,.48,6.2,.48,.3,.1,.38)
  .put(rect,WOOD_L,-1.25,-2.2,-.28,.44,5.0,.44,-.25,.1,-.32)
  .mat(M.M_STRAW).put(gem,'#6b7a45',2.75,5.25,.4,.92,3.4,1.3,.2,0,.75)
  .put(gem,'#7d8a4f',3.45,6.85,.5,.76,2.6,1.1,.1,0,.95)
  .put(gem,'#5d6b3a',-2.15,-4.85,-.4,.82,3.0,1.2,-.2,0,-.7)
  .put(gem,'#6b7a45',-2.95,-6.45,-.5,.66,2.3,1.0,-.15,0,-.95);
 return m;
}

export function buildPaleoRawCore(ctx){
 const M=ctx.M,m=new ctx.Parts(),{gem}=ctx.g;
 // 打制阶段左手的原石石核，无柄无藤绑。
 m.mat(M.M_STONE).put(gem,STONE,0,0,0,4.2,4.8,4.6,0,.2,0)
  .put(gem,STONE_L,0,1.0,1.4,2.4,3.0,1.8,.1,.2,.1)
  .put(gem,STONE_D,0,-1.1,-1.0,2.8,2.6,2.6,0,.2,0);
 return m;
}

export function buildPaleoSpear(level,mid,dawn,ctx){
 const M=ctx.M,m=new ctx.Parts(),{drum,shaft,rect,gem}=ctx.g,
  rod=mid?shaft:drum;
 // 木矛/木棒：燧石矛头或火烤尖木，无金属。
 m.mat(M.M_WOOD).put(rod,WOOD,0,7,0,1.34,52,1.34)
  .mat(M.M_STRAW).put(drum,'#ab8a55',0,30,0,1.72,3.6,1.72)
  .put(drum,'#bd9d66',0,33,0,1.66,2.8,1.66);
 if(dawn<2&&level===0){
  // 火烤削尖短矛/木棒轮廓。
  m.mat(M.M_WOOD).put(gem,WOOD_L,0,43,0,1.9,8.5,1.4,.0,.04,0)
   .mat(M.M_WOOD).put(drum,CHAR,0,45.5,0,.8,3.4,.8);
 }else{
  m.mat(M.M_STONE).rings(STONE,[[34.2,.9,.62],[36.8,2.3,.94],[40.5,1.75,.76],[44.2+level*1.2,.55,.3],[46.2+level*1.4,.08,.08]],mid?4:6)
   .put(gem,STONE_L,0,38.0,1.3,1.0,4.2,1.1);
 }
 if(level>0)m.mat(M.M_LEATHER).put(rect,OCHRE_DARK,-3.0,26,0,5.0,3.0,.2,0,0,.32);
 return m;
}

export function buildPaleoShield(mid,ctx){
 const M=ctx.M,m=new ctx.Parts(),f=Math.PI*.5,rim=ctx.g.drum;
 // 整张兽皮/木板包边的原始盾，骨石盾脐，无青铜钢铁。
 m.mat(M.M_WOOD).put(rim,WOOD,0,0,.2,21.5,2.4,22.2,f)
  .mat(M.M_LEATHER).put(rim,HIDE_DARK,0,0,1.22,22.2,1.48,22.7,f)
  .mat(M.M_LEATHER).put(rim,OCHRE,0,0,1.62,20.2,1.0,20.8,f)
  .mat(M.M_PAINT).put(rim,HIDE[3],0,0,2.18,18.8,.55,19.2,f)
  .mat(M.M_STONE).put(mid?ctx.g.shaft:ctx.g.round,STONE,0,0,2.42,mid?6.0:6.25,mid?1.4:4.2,mid?6.0:6.25)
  .mat(M.M_STRAW).put(ctx.g.rect,'#b89a5b',0,0,2.55,1.3,19.2,.4)
  .put(ctx.g.rect,'#a8894d',0,0,2.57,18.0,1.25,.36);
 for(let k=0;k<4;k++){
  const a=k*Math.PI*.5+.78;
  m.mat(M.M_LEATHER).put(ctx.g.gem,FUR[k%4],Math.sin(a)*5.9,.2,2.6+Math.cos(a)*5.9,.9,1.3,.34,0,a,.2);
 }
 return m;
}

export function buildPaleoCargo(mid,ctx){
 const M=ctx.M,m=new ctx.Parts();
 // 兽皮/毛皮包裹的采集物与短原木，无藤篓、无织布行囊。
 m.mat(M.M_LEATHER).rings(FUR[1],[[-2.2,4.3,3.25,-6.72],[-.4,4.9,3.75,-6.95],[3.6,5.5,4.15,-7.25],[8.0,6.1,4.55,-7.72],[10.5,5.85,4.25,-7.82]],mid?6:10,.075,Math.PI,0,M.M_LEATHER,3)
  .mat(M.M_LEATHER).rings(HIDE_DARK,[[9.7,5.75,4.16,-7.8],[10.55,6.0,4.42,-7.82]],mid?5:8,.06,Math.PI,0,M.M_LEATHER,0);
 for(let k=0;k<3;k++){
  const x=(k-1)*2.85;
  m.mat(M.M_STRAW).put(ctx.g.ropeHi,SINEW,x,4.2,-6.92,.52,10.8,.52,0,0,k===1?.06:-.05)
   .mat(M.M_LEATHER).put(ctx.g.rect,HIDE[k%6],x,.2,-5.85,.95,7.6,.42,0,0,k===1?0:(k===0?.12:-.12));
 }
 // 露出包裹口的一点短原木/块根与毛皮。
 for(let k=0;k<3;k++){
  const x=(k-1)*1.7;
  m.mat(M.M_WOOD).put(ctx.g.drum,k%2?WOOD_M:WOOD,x,10.8+k*.35,-7.85,.95,2.8+k*.4,.95,.2,.15*k-.12,0)
   .mat(M.M_LEATHER).put(ctx.g.gem,k===1?FUR[3]:HIDE[2],x*1.2,11.4+k*.3,-7.25,.9,1.2,.8,0,.2,0);
 }
 return m;
}
