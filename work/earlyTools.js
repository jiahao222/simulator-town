// 史前岛民（t.society 存在且 t.level < 2）手持原始材质工具与藤编供品篓。
// 复用 crowd.js 的 Parts/顶点色/PBR 管线和既有基础几何，不引入额外模型或贴图。
const WOOD='#533827',WOOD_MID='#6a4930',WOOD_LIGHT='#7b5838',WOOD_TIP='#3b2a1f',
 STONE='#77776d',STONE_LIGHT='#96958a',STONE_MID='#84847a',STONE_DARK='#595b53',
 VINE='#6c6739',VINE_LIGHT='#857d4a',STRAW_DARK='#765a34',STRAW='#987744',STRAW_LIGHT='#b08d55';

function wrapY(m,c,y,size,tilt=0,mid=false,color=VINE){
 const rope=mid?c.g.ropeMid:c.g.ropeHi;
 m.mat(c.M.M_STRAW).put(rope,color,0,y,0,size,size,size*1.12,Math.PI/2,0,tilt);
}
// 绕 X 轴的竖向藤条捆扎（椭圆环贴住石斧/石锤与木柄）。
function loopYZ(m,c,x,y,z,ry,rz,thick,mid,color){
 const rope=mid?c.g.ropeMid:c.g.ropeHi;
 m.mat(c.M.M_STRAW).put(rope,color,x,y,z,rz/.575,ry/.575,thick/.575,0,Math.PI/2,0);
}
// 绕 Z 轴的横向藤条环（加固木锄头与柄的接合处）。
function loopXY(m,c,x,y,z,rx,ry,thick,mid,color){
 const rope=mid?c.g.ropeMid:c.g.ropeHi;
 m.mat(c.M.M_STRAW).put(rope,color,x,y,z,rx/.575,ry/.575,thick/.575);
}

// 近景细模工具：0=木制挖掘棒 1=石斧 2=石锤。握持坐标/长度与原金属工具一致。
function fullTool(m,c,j){
 const {rect,drum,gem}=c.g,M=c.M;
 m.mat(M.M_WOOD).put(drum,WOOD,0,4,0,1.46,25,1.46);
 if(j===0){
  // 木制挖掘棒：削尖硬木锄头，火烤硬化尖端，藤条十字捆扎。
  m.mat(M.M_WOOD).put(rect,WOOD_MID,0,15.85,.9,4.35,2.25,3.4,0,0,.03)
   .put(gem,WOOD_LIGHT,0,15.25,4.25,4.35,2.55,8.9,.14,0,0)
   .mat(M.M_WOOD).put(gem,WOOD_TIP,0,14.55,6.95,2.5,1.75,3.3,.14,0,0);
  wrapY(m,c,14.45,2.05,.04,false,VINE);
  wrapY(m,c,15.45,2.15,-.05,false,VINE_LIGHT);
  loopXY(m,c,0,15.35,1.15,2.25,1.75,1.25,false,VINE);
 }else if(j===1){
  // 石斧：打制多面体燧石斧头、浅色刃缘、深色斧背与藤皮捆绑。
  m.mat(M.M_STONE).put(gem,STONE,0,16,3.35,3.05,9.2,8.6,0,0,0)
   .put(gem,STONE_LIGHT,0,15.9,6.45,2.05,8.6,3.1,0,0,0)
   .mat(M.M_STONE).put(gem,STONE_DARK,0,16,.35,3.2,4.9,3.7,0,0,0);
  wrapY(m,c,13.55,2.1,.05,false,VINE);
  wrapY(m,c,14.6,2.22,-.06,false,VINE_LIGHT);
  loopYZ(m,c,1.62,16,1.15,2.85,3.1,.7,false,VINE);
  loopYZ(m,c,-1.62,16,1.15,2.85,3.1,.7,false,VINE_LIGHT);
 }else{
  // 石锤：整块多面体石锤头、两端浅色打制面，藤条纵箍与柄端防滑缠藤。
  m.mat(M.M_STONE).put(gem,STONE,0,16,0,5.55,6.2,9.0,0,0,0)
   .put(gem,STONE_LIGHT,0,16,4.0,4.45,5.0,2.65,0,0,0)
   .mat(M.M_STONE).put(gem,STONE_MID,0,16,-4.0,4.45,5.0,2.65,0,0,0);
  loopYZ(m,c,1.62,16,0,3.35,4.95,.72,false,VINE);
  loopYZ(m,c,-1.62,16,0,3.35,4.95,.72,false,VINE_LIGHT);
  wrapY(m,c,11.45,2.12,.04,false,VINE);
  wrapY(m,c,12.45,2.25,-.05,false,VINE_LIGHT);
  wrapY(m,c,-2.2,2.05,.05,false,VINE);
  wrapY(m,c,-3.1,2.12,-.04,false,VINE_LIGHT);
 }
 return m;
}

// 中景简化工具：保留同样轮廓、握点与材质，减少藤环和石块层数。
function midTool(m,c,j){
 const {rect,shaft,gem}=c.g,M=c.M;
 m.mat(M.M_WOOD).put(shaft,WOOD,0,4,0,1.38,25,1.38);
 if(j===0){
  m.mat(M.M_WOOD).put(rect,WOOD_MID,0,15.85,1,4.0,2.2,3.0)
   .put(gem,WOOD_LIGHT,0,15.25,4.3,4.1,2.5,8.7,.14,0,0)
   .mat(M.M_WOOD).put(gem,WOOD_TIP,0,14.55,6.9,2.25,1.7,3.0,.14,0,0);
  wrapY(m,c,14.55,2.05,.04,true,VINE);
  wrapY(m,c,15.55,2.15,-.05,true,VINE_LIGHT);
  loopXY(m,c,0,15.4,1.2,2.1,1.65,1.2,true,VINE);
 }else if(j===1){
  m.mat(M.M_STONE).put(gem,STONE,0,16,3.45,2.95,9.0,8.4,0,0,0)
   .put(gem,STONE_LIGHT,0,15.9,6.35,1.95,8.4,2.85,0,0,0)
   .mat(M.M_STONE).put(gem,STONE_DARK,0,16,.35,3.1,4.7,3.4,0,0,0);
  wrapY(m,c,14.05,2.1,.05,true,VINE);
  wrapY(m,c,15.1,2.2,-.05,true,VINE_LIGHT);
  loopYZ(m,c,1.62,16,1.1,2.8,3.0,.7,true,VINE);
  loopYZ(m,c,-1.62,16,1.1,2.8,3.0,.7,true,VINE_LIGHT);
 }else{
  m.mat(M.M_STONE).put(gem,STONE,0,16,0,5.35,6.0,8.8,0,0,0)
   .put(gem,STONE_LIGHT,0,16,3.95,4.3,4.85,2.55,0,0,0)
   .mat(M.M_STONE).put(gem,STONE_MID,0,16,-3.95,4.3,4.85,2.55,0,0,0);
  loopYZ(m,c,1.62,16,0,3.25,4.8,.7,true,VINE);
  loopYZ(m,c,-1.62,16,0,3.25,4.8,.7,true,VINE_LIGHT);
  wrapY(m,c,11.85,2.15,.04,true,VINE);
  wrapY(m,c,12.85,2.25,-.05,true,VINE_LIGHT);
 }
 return m;
}

// 供品/口粮背篓：沿用原背囊的背负坐标与包围范围，人物手臂动画无需改动。
function fullCargo(m,c){
 const M=c.M;
 m.mat(M.M_STRAW).rings(STRAW_DARK,[[-2.5,4.0,3.15,-6.85],[.5,4.55,3.55,-6.95],[5.4,5.05,3.85,-7.18],[9.8,5.65,4.25,-7.42],[10.9,5.35,4.05,-7.48]],10,.04,Math.PI,0,M.M_STRAW)
  .mat(M.M_STRAW).rings(STRAW,[[9.95,5.72,4.32,-7.43],[10.75,5.9,4.45,-7.47,STRAW_LIGHT],[11.25,5.78,4.35,-7.47]],10,.025,Math.PI,0,M.M_STRAW,0)
  .mat(M.M_LEATHER).rings('#7d6239',[[1.45,4.76,3.7,-7.02],[2.1,4.82,3.75,-7.04]],10,.02,Math.PI,0,M.M_LEATHER,0)
  .mat(M.M_LEATHER).rings('#8a6d40',[[6.05,5.28,4.02,-7.25],[6.65,5.32,4.05,-7.27]],10,.02,Math.PI,0,M.M_LEATHER,0);
 for(let k=0;k<4;k++){
  const a=k*Math.PI*.5+Math.PI*.25;
  m.mat(M.M_STRAW).put(c.g.rect,STRAW_LIGHT,Math.sin(a)*5.45,6.1,-7.22+Math.cos(a)*4.0,1.1,8.7,.36,0,a,0);
 }
 for(let k=0;k<2;k++){
  const x=k?2.45:-2.45;
  m.mat(M.M_LEATHER).put(c.g.rect,'#755a34',x,.9,-6.15,1.15,8.8,.55,0,0,k?.16:-.16);
 }
 return m;
}

function midCargo(m,c){
 const M=c.M;
 m.mat(M.M_STRAW).rings(STRAW_DARK,[[-2.5,4.0,3.15,-6.85],[1,4.6,3.58,-6.98],[6.8,5.2,3.96,-7.28],[10.9,5.35,4.05,-7.48]],6,.025,Math.PI,0,M.M_STRAW)
  .mat(M.M_STRAW).rings(STRAW,[[9.95,5.72,4.32,-7.43],[10.95,5.86,4.42,-7.47,STRAW_LIGHT]],6,.02,Math.PI,0,M.M_STRAW,0)
  .mat(M.M_LEATHER).rings('#7d6239',[[1.45,4.76,3.7,-7.02],[2.1,4.82,3.75,-7.04]],6,.015,Math.PI,0,M.M_LEATHER,0);
 for(let k=0;k<4;k++){
  const a=k*Math.PI*.5+Math.PI*.25;
  m.mat(M.M_STRAW).put(c.g.rect,STRAW_LIGHT,Math.sin(a)*5.45,6.1,-7.22+Math.cos(a)*4.0,1.05,8.7,.34,0,a,0);
 }
 return m;
}

export function buildEarlyTool(j,mid,ctx){
 const m=new ctx.Parts();
 return mid?midTool(m,ctx,j):fullTool(m,ctx,j);
}

export function buildEarlyCargo(mid,ctx){
 const m=new ctx.Parts();
 return mid?midCargo(m,ctx):fullCargo(m,ctx);
}
