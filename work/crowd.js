import {buildSatchel} from './satchelArt.js'
import {buildInvention} from './inventionArt.js'
import {getTool} from './discovery.js';
import {extraLoad} from './actions.js'
import * as T from 'three';
import {coord} from './land.js';
import {rackZ} from './supplyPiles.js'
import {maxPop,clamp,sites} from './sim.js';
import {buildEarlyTool,buildEarlyCargo} from './earlyTools.js';
import {buildPaleoDrape,buildPaleoBody,buildPaleoHair,buildPaleoArm,buildPaleoLower,buildPaleoThigh,buildPaleoShin,buildPaleoFeet,buildPaleoMidLeg,buildPaleoMidBody,buildPaleoMidArm,buildPaleoFarFigure,buildPaleoTool,buildPaleoSpear,buildPaleoShield,buildPaleoCargo,buildPaleoDrillStick,buildPaleoDrillBase,buildPaleoBranch,buildPaleoRawCore} from './hideClothes.js';
const {sin,cos,PI}=Math;
const mat4=()=>new T.Matrix4(),rect=new T.BoxGeometry(),round=new T.SphereGeometry(.5,6,4),
 drum=new T.CylinderGeometry(.5,.5,1,8),shaft=new T.CylinderGeometry(.5,.5,1,5),gem=new T.OctahedronGeometry(.5),
 ropeHi=new T.TorusGeometry(.5,.075,4,10),ropeMid=new T.TorusGeometry(.5,.085,3,8);

// 史前至中世纪西北欧高地部族配色：粗羊毛、亚麻、苔绿、菘蓝、胡桃棕与茜草红。
const meshColors=['#96815f','#4c5840','#46525a','#6b4e35','#6d342b','#50463a'];
const trims=['#c2ac84','#7a8564','#8a6e52','#b08a56','#9c7650','#98876c'];
const hairTones=['#6b4a2e','#7d5936','#a17c4a','#553d29','#b39463'];
const cheekTones=['#c49a78','#b58a68','#a67b5c','#cda482','#b99270'];
const skin='#b47f5a',boot='#332821',bark='#533827',leather='#4f3626',
 brass='#8f6939',gold='#b48b4b',steel='#748086',ironDark='#3f4950',straw='#9a7644',crimson='#632927';
const tints=['#e8e3da','#dcd7cb','#eee7d8','#dfdceb','#d7dce2','#cfd2ca','#ebd7bf'].map(c=>new T.Color(c));
// 史前（0/1 时代）廉价居民配色：赭土、亚麻、毛皮与骨木，替代青铜/钢铁与鲜艳染料。
const earlyCloths=['#a78d65','#7f6c50','#93764f','#8b5239','#a0744a','#705b43'];
const earlyTrims=['#cbb78d','#a58e68','#b79e71','#cfa771','#bd9d66','#ab926a'];
const earlyWraps=['#7d6145','#6b533a','#644b35','#8b5239','#7a4c35','#5f4e38'];

// Seamless tileable RGBA procedural DataTexture (no Canvas):
// R = woven/hammered micro-bump height, G = roughness/albedo micro-variation.
function makeSurfaceTex(){
 const S=128,data=new Uint8Array(S*S*4);
 const hash=(x,y)=>{
  let h=Math.imul(((x%S)+S)%S,374761393)+Math.imul(((y%S)+S)%S,668265263);
  h=(h^(h>>>13))>>>0;h=Math.imul(h,1274126177)>>>0;return ((h^(h>>>16))>>>0)/4294967296;
 };
 for(let y=0;y<S;y++){
  for(let x=0;x<S;x++){
   const u=x/S*PI*2,v=y/S*PI*2;
   // Fine linen weave blended with subtle organic hammered dimples.
   const warp=sin(u*32)*.5+.5,weft=sin(v*32)*.5+.5;
   const weave=(warp*(y%2?0.72:0.28)+weft*(y%2?0.28:0.72))*.5+.25;
   const low=sin(u*4+sin(v*3)*.6)*cos(v*4-cos(u*2)*.5)*.5+.5;
   const fine=hash(x,y)*.5+hash(x+1,y)*.25+hash(x,y+1)*.25;
   const h=clamp(.12+weave*.38+low*.28+fine*.22,0,1);
   const rVar=clamp(.20+weave*.24+low*.30+fine*.26,0,1);
   const idx=(y*S+x)*4;
   data[idx]=Math.round(h*255);
   data[idx+1]=Math.round(rVar*255);
   data[idx+2]=255;
   data[idx+3]=255;
  }
 }
 const tex=new T.DataTexture(data,S,S,T.RGBAFormat,T.UnsignedByteType);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.magFilter=T.LinearFilter;
 tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;
 tex.anisotropy=4;
 tex.needsUpdate=true;
 return tex;
}

// Per-vertex PBR roughness/metalness shader hook (metalness capped <= 0.65 since scene has no IBL envMap).
function patchPBR(mat){
 mat.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nattribute vec2 aPbr;\nvarying vec2 vPbr;')
   .replace('#include <color_vertex>','#include <color_vertex>\nvPbr = aPbr;');
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>','#include <common>\nvarying vec2 vPbr;')
   .replace('#include <color_fragment>',
    '#include <color_fragment>\n#ifdef USE_BUMPMAP\nfloat _mg = texture2D( bumpMap, vBumpMapUv ).g;\ndiffuseColor.rgb *= mix( 0.90, 1.07, _mg );\n#endif')
   .replace('#include <roughnessmap_fragment>',
    'float roughnessFactor = vPbr.x;\n#ifdef USE_BUMPMAP\nroughnessFactor = clamp( roughnessFactor * mix( 0.90, 1.08, texture2D( bumpMap, vBumpMapUv ).g ), 0.24, 0.98 );\n#endif')
   .replace('#include <metalnessmap_fragment>',
    'float metalnessFactor = clamp( vPbr.y, 0.0, 0.65 );');
 };
 mat.customProgramCacheKey=()=>'crowd-pbr-v2';
 return mat;
}

// 平滑有机 3D 泪滴火焰（8x6 精简分段，配合 Fresnel 着色器保持柔和体积感）。
function flameGeo(){
 const pts=[];
 for(let i=0;i<=6;i++){
  const t=i/6;
  const r=Math.max(0.002,sin(Math.pow(t,.58)*PI)*(1-.36*t*t));
  pts.push(new T.Vector2(r,t));
 }
 return new T.LatheGeometry(pts,8);
}

// 平滑起伏 3D 檀香烟缕（7x5 精简分段）。
function smokeGeo(){
 const pts=[];
 for(let i=0;i<=5;i++){
  const t=i/5;
  const r=Math.max(0.004,sin(t*PI)*(.84+.24*sin(t*PI*2-.6)));
  pts.push(new T.Vector2(r,t));
 }
 return new T.LatheGeometry(pts,7);
}

// 精简锥形金属冷光梭体。
function sparkGeo(){
 const pts=[];
 for(let i=0;i<=4;i++){
  const t=i/4,r=Math.max(0.002,sin(t*PI)*.55);
  pts.push(new T.Vector2(r,(t-.5)*2));
 }
 return new T.LatheGeometry(pts,6);
}

// Real 3D soft-Fresnel volumetric flame shader (NormalBlending prevents AgX white blowout).
function makeFlameMat(){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.FrontSide,blending:T.NormalBlending,
  vertexShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vH;
   varying vec3 vTint;
   void main(){
    #ifdef USE_INSTANCING_COLOR
     vTint = instanceColor;
    #else
     vTint = vec3(1.0);
    #endif
    mat4 mv = modelViewMatrix * instanceMatrix;
    vec4 pos = mv * vec4(position, 1.0);
    gl_Position = projectionMatrix * pos;
    vNrm = normalize(mat3(mv) * normal);
    vView = -pos.xyz;
    vH = clamp(position.y, 0.0, 1.0);
   }`,
  fragmentShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vH;
   varying vec3 vTint;
   void main(){
    float ndv = clamp(abs(dot(normalize(vNrm), normalize(vView))), 0.0, 1.0);
    float core = pow(ndv, 1.45);
    float fade = smoothstep(0.0, 0.16, vH) * smoothstep(1.0, 0.18, vH);
    float lum = clamp(max(max(vTint.r, vTint.g), vTint.b), 0.0, 1.0);
    vec3 col = mix(vec3(0.56, 0.21, 0.05), vec3(0.92, 0.56, 0.19), smoothstep(0.14, 0.80, core * (1.12 - vH * 0.52)));
    col = mix(col, vec3(0.99, 0.80, 0.44), smoothstep(0.70, 1.0, core * (1.0 - vH * 0.62)));
    float alpha = core * fade * 0.72 * lum;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (0.78 + 0.22 * lum), alpha);
   }`
 });
}

// Real 3D soft-Fresnel rising incense smoke shader.
function makeSmokeMat(){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.FrontSide,blending:T.NormalBlending,
  vertexShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vH;
   varying vec3 vTint;
   void main(){
    #ifdef USE_INSTANCING_COLOR
     vTint = instanceColor;
    #else
     vTint = vec3(1.0);
    #endif
    mat4 mv = modelViewMatrix * instanceMatrix;
    vec4 pos = mv * vec4(position, 1.0);
    gl_Position = projectionMatrix * pos;
    vNrm = normalize(mat3(mv) * normal);
    vView = -pos.xyz;
    vH = clamp(position.y, 0.0, 1.0);
   }`,
  fragmentShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vH;
   varying vec3 vTint;
   void main(){
    float ndv = clamp(abs(dot(normalize(vNrm), normalize(vView))), 0.0, 1.0);
    float puff = pow(ndv, 1.85);
    float vFade = smoothstep(0.0, 0.28, vH) * smoothstep(1.0, 0.16, vH);
    float lum = clamp(max(max(vTint.r, vTint.g), vTint.b), 0.0, 1.0);
    vec3 col = mix(vec3(0.55, 0.48, 0.40), vec3(0.84, 0.63, 0.36), smoothstep(0.75, 0.08, vH) * 0.65);
    float alpha = puff * vFade * 0.30 * lum;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
   }`
 });
}

// Restrained soft-Fresnel 3D metallic spark glint shader.
function makeGlintMat(){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.FrontSide,blending:T.AdditiveBlending,
  vertexShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vT;
   void main(){
    mat4 mv = modelViewMatrix * instanceMatrix;
    vec4 pos = mv * vec4(position, 1.0);
    gl_Position = projectionMatrix * pos;
    vNrm = normalize(mat3(mv) * normal);
    vView = -pos.xyz;
    vT = 1.0 - abs(position.y);
   }`,
  fragmentShader:`
   varying vec3 vNrm;
   varying vec3 vView;
   varying float vT;
   void main(){
    float ndv = clamp(abs(dot(normalize(vNrm), normalize(vView))), 0.0, 1.0);
    float s = pow(ndv, 1.5) * smoothstep(0.0, 0.45, vT);
    gl_FragColor = vec4(vec3(0.95, 0.78, 0.46) * s, s * 0.56);
   }`
 });
}

// Material presets: [roughness, metalness] (metalness tuned for non-IBL scene).
const M_CLOTH=[.91,0],M_STRAW=[.94,0],M_SKIN=[.80,0],M_HAIR=[.86,0],M_WOOD=[.83,0],
 M_LEATHER=[.58,.04],M_PAINT=[.72,.04],M_CLAY=[.52,.05],M_STEEL=[.36,.52],M_BRONZE=[.34,.55],M_EMBER=[.62,0],
 M_STONE=[.90,.02],M_TILE=[.64,.04];

class Parts{
 constructor(){this.pos=[];this.cols=[];this.uvs=[];this.pbr=[];this.index=[];this._m=M_CLOTH}
 mat(m){this._m=m;return this}
 put(g,tint,x,y,z,w,h,d=w,ax=0,ay=0,az=0,m=this._m){
  const mtx=mat4().makeRotationFromEuler(new T.Euler(ax,ay,az)).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
  const q=new T.Vector3(),c=new T.Color(tint);
  const p=g.attributes.position,uv=g.attributes.uv,first=this.pos.length/3;
  const su=Math.max(.5,(Math.abs(w)+Math.abs(d))*.08),sv=Math.max(.5,Math.abs(h)*.12);
  for(let j=0;j<p.count;j++){
   q.fromBufferAttribute(p,j).applyMatrix4(mtx);
   this.pos.push(q.x,q.y,q.z);
   this.cols.push(c.r,c.g,c.b);
   this.uvs.push(uv?uv.getX(j)*su:0,uv?uv.getY(j)*sv:0);
   this.pbr.push(m[0],m[1]);
  }
  const ix=g.index?g.index.array:null,cnt=ix?ix.length:p.count;
  for(let j=0;j<cnt;j++)this.index.push(first+(ix?ix[j]:j));
  return this;
 }
 // Horizontal contours authored from low to high in the joint's local frame.
 // Coordinates: height, lateral radius, depth radius, forward shift, tint, lateral shift.
 // cap: undefined => cap both when arc===PI; or bitmask (1=bottom, 2=top, 3=both, 0=open).
 rings(base,profiles,n=8,fold=0,arc=PI,x0=0,m=this._m,cap){
  const count=arc===PI?n:n+1,first=this.pos.length/3,yMin=profiles[0][0];
  const doCap=cap===undefined?(arc===PI?3:0):cap;
  for(let j=0;j<profiles.length;j++){
   const [y,rx,rz,z=0,color=base,x=0]=profiles[j],c=new T.Color(color);
   const v=(y-yMin)*.16;
   for(let i=0;i<count;i++){
    const a=PI-arc+2*arc*i/n,tA=a/(2*arc),f=sin(5*tA*PI+1.1+j*.45)+.38*cos(3*tA*PI+j*.5),stretch=1+fold*f;
    // Gentle vertical and fold AO so cloth pleats, collars and hems carry depth in shadow.
    const ao=(j===0?.83:j===profiles.length-1?.95:1);
    const light=(.92+sin(i*1.63+j*.12)*.042+f*fold*1.32)*ao;
    this.pos.push(x0+x+rx*sin(a)*stretch,y+fold*.72*f,z+rz*cos(a)*stretch);
    this.cols.push(c.r*light,c.g*light,c.b*light);
    this.uvs.push(i/n*(arc/PI)*2.2,v);
    this.pbr.push(m[0],m[1]);
   }
   if(j===0)continue;
   const k=first+(j-1)*count;
   for(let i=0;i<n;i++){
    const a=k+i,b=k+(i+1)%count;
    this.index.push(a,b,b+count,a,b+count,a+count);
   }
  }
  if(arc===PI){
   const top=first+(profiles.length-1)*n;
   if(doCap&1)for(let i=1;i<n-1;i++)this.index.push(first,first+i+1,first+i);
   if(doCap&2)for(let i=1;i<n-1;i++)this.index.push(top,top+i,top+i+1);
  }
  return this;
 }
 geometry(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(this.cols,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(this.uvs,2));
  g.setAttribute('aPbr',new T.Float32BufferAttribute(this.pbr,2));
  g.setIndex(this.index);
  g.computeVertexNormals();
  return g;
 }
}

function body(j,early=false){
 const m=new Parts(),cloth=early?earlyCloths[j]:meshColors[j],trim=early?earlyTrims[j]:trims[j],guard=j===5,
  buckleMat=early?M_WOOD:M_BRONZE,buckleTone=early?'#c9b88f':brass,bucklePin=early?'#9c8660':gold;
 // Linen/wool tunic, cinched stitched leather belt, buckle & side satchel.
 m.mat(M_CLOTH).rings(cloth,[[-1.3,5.25,3.78],[2.9,4.52,3.38],[5.8,4.85,3.68],[10.4,6.12,4.22,.24],[13.2,6.36,3.9],[15.2,5.6,3.2],[16.4,2.1,2.12]],12,.036)
  .mat(M_LEATHER).rings(early?'#5f402b':leather,[[2.75,5.02,3.86],[3.2,5.12,4.02,0,early?'#6f4e34':'#634633'],[4.95,5.16,4.05],[5.35,4.98,3.82,0,early?'#7b583b':'#7e583a']],10,0,PI,0,M_LEATHER,0)
  // Beveled buckle frame + dark tongue (early: carved bone/wood toggles).
  .mat(buckleMat).put(rect,buckleTone,0,4.08,3.94,2.28,1.56,.44)
  .mat(M_LEATHER).put(rect,'#3c271b',0,4.08,4.16,1.38,.88,.18)
  .mat(buckleMat).put(rect,bucklePin,-.45,4.08,4.25,.24,.82,.12)
  // Side leather satchel with overhanging flap and clasp.
  .mat(M_LEATHER).put(rect,early?'#5a3e2a':'#4b3324',4.45,1.8,1.55,2.9,4.2,2.7,0,.18,-.08)
  .put(rect,early?'#765338':'#6d4932',4.56,3.15,1.72,3.06,2.1,2.85,.12,.18,-.08)
  .mat(buckleMat).put(rect,buckleTone,4.65,2.25,3.1,.72,.68,.25,0,.18,-.08)
  // Neck column.
  .mat(M_SKIN).rings(skin,[[14,2.08,2.12],[18.1,1.80,1.84,.1],[19.9,2.10,2.04,.2]],8,0,PI,0,M_SKIN,2);
 if(j===0||j===1||j===4){
  const wrap=early?earlyWraps[j]:['#6d4329','#2e3b2b','','','#452020'][j];
  m.mat(early?M_LEATHER:M_CLOTH).rings(wrap,[[10.1,6.48,4.56,.1,trim],[11.1,6.72,4.54],[14.2,7.25,4.28],[16.4,3.95,3.28],[17.55,2.62,2.83]],12,.062)
   .mat(M_LEATHER).put(rect,early?'#5b402c':'#523322',.18,10.05,4.74,1.46,13.4,.46,0,0,-.59)
   // Clasp pin (early: plain bone/wood ring, no bronze fibula).
   .mat(buckleMat).put(drum,buckleTone,2.52,13.5,4.56,2.45,.52,2.45,PI*.5)
   .put(drum,bucklePin,2.52,13.5,4.82,1.15,.36,1.15,PI*.5)
   .mat(M_CLOTH).rings(wrap,[[14.8,5.15,4.1],[16.4,3.8,3.57],[17.22,3.15,3.23,0,trim]],10,.064,PI,0,M_CLOTH,0);
 }else if(j===2){
  // Artisan oiled leather/hide apron, shoulder straps & tool-pocket belt.
  m.mat(M_LEATHER).rings(early?'#6b4b32':'#663e27',[[5,4.88,4.08],[9.2,6.0,4.66,.18],[12.35,5.24,4.12,.42,early?'#7d5a3c':'#7c4d33']],10,.032,PI,0,M_LEATHER,0);
  for(const s of [-1,1]){
   m.mat(M_LEATHER).put(rect,early?'#573a26':'#523220',s*3.1,14.2,3.53,1.42,5.1,.5,-.42,0,-s*.2);
   m.mat(early?M_STRAW:M_BRONZE).put(drum,early?'#c9b88f':brass,s*2.85,12.1,4.35,.68,.24,.68,PI*.5);
  }
  m.mat(M_LEATHER).put(rect,early?'#4b3424':'#332419',0,8.45,4.74,6.1,2.75,.64)
   .put(rect,early?'#775638':'#764b32',0,8.25,5.02,6.28,2.15,.64)
   .mat(early?M_STRAW:M_BRONZE).put(rect,early?'#b7a27a':brass,-1.7,8.7,5.34,.55,.55,.22)
   .put(rect,early?'#b7a27a':brass,1.7,8.7,5.34,.55,.55,.22);
 }else if(j===3){
  // Layered wool mantle, stoles & disc medallion (early: madder-ochre cloth & clay pendant).
  m.mat(M_CLOTH).rings(early?'#8b5239':'#5e3227',[[7.8,7.28,4.76,0,trim],[8.65,7.2,4.84],[13.5,8.02,4.62],[15.1,6.15,3.8],[18.0,3.58,3.04]],12,.068)
   .rings(early?'#6f4632':'#4a2a20',[[15.8,4.2,3.5],[17.6,3.1,2.85,0,trim]],10,.035,PI,0,M_CLOTH,0);
  for(const s of [-1,1]){
   m.mat(early?M_CLOTH:M_BRONZE).put(rect,early?earlyTrims[3]:gold,s*2.58,10.2,4.96,.68,9.2,.24,.02,0,-s*.18)
    .put(rect,early?earlyTrims[3]:gold,s*2.42,10.6,-4.45,.58,8.4,.22,-.04,0,s*.14);
  }
  if(early){
   m.mat(M_STRAW).put(drum,'#8f6e48',0,11.5,5.16,2.75,.48,2.75,PI*.5)
    .mat(M_CLAY).put(drum,'#a56a47',0,11.5,5.42,1.65,.34,1.65,PI*.5)
    .put(drum,'#7e4c35',0,11.5,5.6,.78,.28,.78,PI*.5);
  }else{
   // Sculpted bronze sunburst medallion (replaces boxy diamond gem).
   m.mat(M_BRONZE).put(drum,brass,0,11.5,5.16,2.75,.48,2.75,PI*.5)
    .put(drum,gold,0,11.5,5.42,1.65,.34,1.65,PI*.5)
    .put(drum,crimson,0,11.5,5.6,.78,.28,.78,PI*.5);
  }
 }else if(guard){
  if(early){
   // Early hide/fur vest over linen with bone/wood toggle, no metal plates.
   m.mat(M_CLOTH).rings(cloth,[[5.1,5.12,3.94],[6.7,5.64,4.28],[10.9,6.6,4.82,.27,cloth],[14.28,6.76,4.19],[16,3.32,3.12]],12,.012)
    .mat(M_LEATHER).put(rect,'#6b4d35',0,10.8,4.88,.56,5.8,.32,-.06)
    .rings('#5f4a36',[[12.95,7.22,4.78,0,trim],[13.55,7.34,4.74],[15,6.92,4.32],[17.5,3.42,3.4]],10,.028,PI,0,M_LEATHER,0)
    .mat(M_LEATHER).put(rect,'#5b402c',0,9.52,5.13,1.46,12,.5,0,0,.7)
    .mat(M_WOOD).put(drum,'#b7a27a',-2.16,12,5.34,2.08,.42,2.08,PI*.5)
    .put(drum,'#8f6e48',-2.16,12,5.56,1.18,.28,1.18,PI*.5);
  }else{
   // 高地守卫厚羊毛外袍、毛皮披肩与皮甲束带，不提前出现板甲。
   m.mat(M_CLOTH).rings(cloth,[[5.1,5.12,3.94],[6.7,5.64,4.28],[10.9,6.6,4.82,.27,cloth],[14.28,6.76,4.19],[16,3.32,3.12]],12,.012)
    .mat(M_LEATHER).put(rect,'#574232',0,10.8,4.88,.56,5.8,.32,-.06)
    .rings('#6a533c',[[12.95,7.22,4.78,0,trim],[13.55,7.34,4.74],[15,6.92,4.32],[17.5,3.42,3.4]],10,.028,PI,0,M_LEATHER,0)
    .mat(M_LEATHER).put(rect,'#4a3627',0,9.52,5.13,1.46,12,.5,0,0,.7)
    .mat(M_BRONZE).put(drum,brass,-2.16,12,5.34,2.08,.42,2.08,PI*.5)
    .put(drum,gold,-2.16,12,5.56,1.18,.28,1.18,PI*.5);
  }
 }
 return m;
}

function skirts(j,early=false){
 const cloth=early?earlyCloths[j]:meshColors[j],trim=early?earlyTrims[j]:trims[j],drop=[8.5,7,11,19,10,7][j],width=j===3?8.75:j===5?7.65:7.12;
 const m=new Parts().mat(M_CLOTH).rings(cloth,[[-drop,width,5.62,.45,trim],[-drop+.72,width-.03,5.56,.45],[-drop*.56,width*.93,5.21,.38],[-1.2,5.96,4.5],[3.68,4.72,3.72]],14,.068);
 if(j===2)m.mat(M_LEATHER).rings(early?'#6b4b32':'#6b4129',[[-drop-.8,4.58,.48,5.99,early?'#4b3424':'#4b2e1e'],[-3,4.86,.74,5.02],[3.76,3.66,.47,3.75]],7,.052,PI,0,M_LEATHER,0);
 if(j===3)for(const s of [-1,1])m.mat(early?M_CLOTH:M_BRONZE).put(rect,early?earlyTrims[3]:gold,s*2.38,-8.4,5.48,.5,20.5,.36,-.084,0,s*.029);
 // 守卫厚皮条护胯与粗麻绑边，避免板甲过早出现。
 if(j===5)for(const s of [-1,1]){
  m.mat(M_LEATHER).put(rect,early?'#5f4a36':'#5a4636',s*4.3,-1.9,2.85,3.5,5.6,.56,-.09,s*.38,s*.06)
   .mat(M_STRAW).put(rect,early?'#ab926a':'#a08b68',s*4.3,-4.5,3.05,3.55,.45,.62,-.09,s*.38,s*.06);
 }
 return m;
}

function face(v,paleo=false){
 const m=new Parts(),hair=hairTones[v%5],cheek=cheekTones[v%5];
 // Contoured cranial, cheekbone, jaw & chin profile with subtle under-chin AO.
 m.mat(M_SKIN).rings(cheek,[[-3.62,1.22,1.26,1.02],[-2.65,2.04,2.16,.56],[-.60,2.48,3.0,.12],[1.26,2.60,2.9],[2.66,2.24,2.42,-.18],[3.49,1.54,1.7,-.18]],11)
  // Full contoured hair cap & nape coverage.
  .mat(M_HAIR).rings(hair,[[.78,2.78,3.06,-.44],[2.52,2.84,3.1,-.32],[3.64,2.16,2.5,-.42],[4.14,.92,1.25,-.36]],10,.038)
  .rings(hair,[[-2.18,2.52,2.1,-.86],[-.32,2.82,2.98,-.41],[2.02,2.8,3.01,-.26]],10,.028,1.72,0,M_HAIR,0)
  // Tapered sculpted nose bridge (replaces blocky octahedron gem).
  .mat(M_SKIN).rings(cheek,[[-1.42,.48,.62,2.78],[-.68,.38,.74,2.92],[.35,.28,.48,2.88]],6);
 for(const s of [-1,1]){
  // Subtle sculpted ears, recessed dark brow-shadow + crisp eyes & brow ridges.
  m.mat(M_SKIN).put(rect,cheek,s*2.42,-.58,-.08,.62,1.5,.92,0,s*.16,s*.08)
   .mat(M_HAIR).put(rect,'#2c1d16',s*.98,.02,2.78,1.06,.22,.2,0,s*.35,s*.06)
   .put(rect,hair,s*.98,.48,2.88,1.32,.26,.22,0,s*.35,s*.08);
 }
 if(v===0||v===2){
  // Full sculpted beard & mustache framing jaw.
  m.mat(M_HAIR).rings(hair,[[-4.72,1.04,.94,1.55],[-3.6,1.98,1.72,1.28],[-2.16,2.38,2.08,.86],[-1.68,2.36,2.16,.66]],8,.06);
  m.mat(M_HAIR).put(rect,hair,0,-1.78,2.76,1.62,.36,.32);
 }else{
  // 唇线与自然垂辫，麻绳或皮绳束发，不使用金属发冠。
  m.mat(M_SKIN).put(rect,'#7e473c',0,-2.04,2.79,1.42,.2,.22);
  m.mat(M_HAIR).rings(hair,[[-8.5,.68,.64,-4.65],[-6.8,1.02,.96,-4.25],[-4.8,1.26,1.18,-3.85],[-2.6,1.42,1.34,-3.48],[-1.1,1.35,1.26,-3.12]],7,.065)
   .mat(paleo?M_STRAW:M_CLOTH).put(drum,paleo?'#b79a63':'#8a7353',0,-8.15,-4.58,1.42,.62,1.42,.22);
 }
 return m;
}

function hat(j,early=false){
 const m=new Parts();
 if(j===0){
  // 农夫柔软粗布折边软帽，燕麦与胡桃粗呢色，取代宽大斗笠。
  const c=early?'#77624a':'#7d6951',rim=early?'#9c886b':'#a38f72';
  m.mat(M_CLOTH).rings(c,[[1.08,2.98,3.28,0,early?'#5d4b38':'#63513d'],[1.72,3.22,3.46,0,c],[2.72,3.14,3.36,0,c],[3.62,2.76,2.96,0,c],[4.42,2.02,2.34,0,rim]],12,.045)
   .mat(M_CLOTH).rings(rim,[[1.16,3.06,3.34,0,rim],[1.64,3.2,3.44,0,c]],10,.028,PI,0,M_CLOTH,0);
 }else if(j===1||j===3){
  // Deep layered hood/cowl with folded point & rim trim (early: hide/ochre cloth, no metal edge).
  const c=early?(j===1?'#6b533a':'#8b5239'):(j===1?'#374730':'#5c3025'),
   trim=early?earlyTrims[j]:trims[j],hm=early&&j===1?M_LEATHER:M_CLOTH;
  m.mat(hm).rings(c,[[-6.9,4.7,4.78,-1.0],[-4.8,4.34,4.28,-.78],[-1.8,3.7,3.7,-.48],[.92,3.58,4.22,-.22],[2.46,3.62,4.12,-.14]],12,.042,2.39,0,hm,0);
  for(const s of [-1,1])m.mat(hm).rings(c,[[-6.67,1.34,1.51,1.91,c,s*3.23],[-.83,.56,.67,2.37,c,s*2.56],[2.44,.52,.67,2.71,trim,s*2.39]],5,0,PI,0,hm,0);
  m.mat(M_CLOTH).rings(c,[[1.8,3.68,4.22,-.5,trim],[2.34,3.84,4.34,-.42],[4.2,3.08,3.46,-1],[5.05,1.65,2.32,-1.36],[5.36,.46,1.0,-1.68]],12,.052);
  // Subtle dark interior cowl edge trim for priest (early: braided straw/cloth).
  if(j===3)m.mat(early?M_STRAW:M_BRONZE).rings(early?earlyTrims[3]:gold,[[2.0,3.66,4.18,-.22],[2.46,3.72,4.22,-.16]],10,.01,2.22,0,early?M_STRAW:M_BRONZE,0);
 }else if(j===5){
  if(early){
   // Early guard: shaped hide cap with fur brow band, bone/wood ridge and hide neck flap.
   m.mat(M_LEATHER).rings('#5f4a36',[[.48,3.66,3.9,0,earlyTrims[5]],[1.02,3.74,4.0],[2.46,3.54,3.66],[4.14,2.74,3.06,0,'#6e5840'],[5.16,1.3,1.54]],12,.008)
    .put(rect,'#8f7a5a',0,1.0,3.76,.56,4.78,.44,-.085)
    .rings('#4f3d2e',[[-3.18,3.14,3.38],[1.72,3.64,3.96]],10,.025,1.99,0,M_LEATHER,0)
    .mat(M_STRAW).put(rect,'#ab926a',0,4.68,-.22,.82,1.18,6.28)
    .put(rect,'#8f7550',0,5.28,-.22,.44,.42,5.6);
  }else{
   // 高地守卫厚皮软帽配毛皮额带与护颈片，不提前出现铁盔。
   m.mat(M_LEATHER).rings('#5c4736',[[.48,3.66,3.9,0,'#8a7558'],[1.02,3.74,4.0],[2.46,3.54,3.66],[4.14,2.74,3.06,0,'#6e5840'],[5.16,1.3,1.54]],12,.008)
    .put(rect,'#7a6549',0,1.0,3.76,.56,4.78,.44,-.085)
    .mat(M_LEATHER).rings('#493829',[[-3.18,3.14,3.38],[1.72,3.64,3.96]],10,.025,1.99,0,M_LEATHER,0)
    .mat(M_WOOD).put(rect,'#8f7a58',0,4.68,-.22,.82,1.18,6.28)
    .put(rect,'#776447',0,5.28,-.22,.44,.42,5.6);
  }
 }else{
  // Folded felt/leather artisan cap or headscarf with turned-up cuff.
  const c=early?(j===2?'#6b533a':'#8b5239'):(j===2?'#4a392b':'#602c2a'),trim=early?earlyTrims[j]:trims[j];
  m.mat(M_CLOTH).rings(c,[[.55,2.92,3.36],[1.62,3.18,3.48],[2.56,3.08,3.24,0,trim]],10,.038)
   .rings(c,[[.35,3.04,3.48],[1.02,3.12,3.54]],10,.018,PI,0,M_CLOTH,0);
 }
 return m;
}

function shield(early=false){
 const f=PI*.5,rim=new T.CylinderGeometry(.5,.5,1,16);
 if(early)return new Parts()
  // Early hide-bound wooden shield with ochre paint, fur rim & stone boss (no metal).
  .mat(M_WOOD).put(rim,'#62452e',0,0,.2,21.5,2.4,22.2,f)
  .mat(M_LEATHER).put(rim,'#6b533a',0,0,1.22,22.2,1.38,22.7,f)
  .mat(M_PAINT).put(rim,'#8b5239',0,0,1.66,20.3,1.08,20.9,f)
  .put(rect,'#a0784c',0,0,2.22,10.2,10.2,.24)
  .mat(M_STRAW).put(rect,'#bd9d66',0,0,2.38,1.26,19.6,.42).put(rect,'#ab8a55',0,0,2.39,18.4,1.28,.38)
  .mat(M_STONE).put(round,'#84847a',0,0,2.42,6.25,6.25,4.8)
  .mat(M_WOOD).put(drum,'#8f6e48',0,0,2.48,7.1,.38,7.1,f);
 return new Parts()
  // 橡木盾背、皮革包边、菘蓝与茜草分色盾面与铁盾脐，保留高地部族木盾质感。
  .mat(M_WOOD).put(rim,'#593a23',0,0,.2,21.5,2.4,22.2,f)
  .mat(M_LEATHER).put(rim,'#6b533a',0,0,1.22,22.2,1.38,22.7,f)
  .mat(M_PAINT).put(rim,'#46525a',0,0,1.66,20.3,1.08,20.9,f)
  .put(rect,'#6d342b',0,0,2.22,10.2,10.2,.24)
  .mat(M_LEATHER).put(rect,'#a58e68',0,0,2.38,1.26,19.6,.42).put(rect,'#a58e68',0,0,2.39,18.4,1.28,.38)
  .mat(M_STEEL).put(round,steel,0,0,2.42,6.25,6.25,4.8)
  .mat(M_WOOD).put(drum,'#8f6e48',0,0,2.48,7.1,.38,7.1,f);
}

function spear(level,early=false){
 const m=new Parts(),metal=['#7d8482','#a3aaa8','#c2c8c4'][level];
 if(early){
  m.mat(M_WOOD).put(drum,'#5c412c',0,7,0,1.34,52)
   .mat(M_LEATHER).put(drum,'#6b4f36',0,-18,0,1.68,3.2)
   .mat(M_STRAW).put(drum,'#ab8a55',0,30,0,1.72,4.1)
   // Knapped stone leaf-shaped spearhead bound with sinew/straw.
   .mat(M_STONE).rings('#84847a',[[31.5,.9,.62],[34.5,2.3,.92],[38.5,1.8,.76],[43+level*1.5,.6,.32],[46+level*1.8,.08,.08]],6);
  for(const z of [29.2,30.8])m.mat(M_STRAW).put(drum,'#bd9d66',0,z,0,1.84,.42,1.84);
  if(level>0)m.mat(M_CLOTH).put(rect,'#8b5239',-3.1,26,0,5.5,3.4,.18,0,0,.32);
  if(level===2)for(const s of [-1,1])m.mat(M_STRAW).put(rect,'#ab8a55',s*2.2,32.2,0,3.2,.85,.65,0,0,-s*.45);
  return m;
 }
 m.mat(M_WOOD).put(drum,'#573c29',0,7,0,1.34,52)
  .mat(M_STEEL).put(drum,steel,0,-18,0,1.68,3.2)
  .mat(M_BRONZE).put(drum,brass,0,30,0,1.72,4.1)
  // True sculpted leaf-shaped forged steel spearhead (replaces octahedron gem).
  .mat(M_STEEL).rings(metal,[[31.5,.9,.62],[34.5,2.3,.92],[38.5,1.8,.76],[43+level*1.5,.6,.32],[46+level*1.8,.08,.08]],6);
 if(level>0)m.mat(M_CLOTH).put(rect,crimson,-3.1,26,0,5.5,3.4,.18,0,0,.32);
 if(level===2)for(const s of [-1,1])m.mat(M_STEEL).put(rect,steel,s*2.2,32.2,0,3.2,.85,.65,0,0,-s*.45);
 return m;
}

function arm(j,early=false){
 const cloth=early?earlyCloths[j]:meshColors[j],trim=early?earlyTrims[j]:trims[j];
 const m=new Parts().mat(M_CLOTH).rings(cloth,[[-8.3,1.75,1.76,0,trim],[-7.3,1.98,2.09],[-4.3,2.1,2.2],[-1.2,2.4,2.48],[.65,2.18,2.22],[1.68,1.24,1.34]],8,.04);
 if(j===5)m.mat(M_LEATHER).rings(early?'#5f4a36':'#574232',[[-3.6,2.7,2.84,0,early?earlyTrims[5]:trim],[-3.1,2.68,2.86],[-.38,2.92,3.1],[1.84,1.66,1.82]],8,.012,PI,0,M_LEATHER,0);
 return m;
}

function implement(j){
 const tool=new Parts().mat(M_WOOD).put(drum,bark,0,4,0,1.46,25).mat(M_BRONZE).put(drum,'#7c603e',0,13,0,1.9,4.1);
 if(j===0){
  // Wrought-iron rake/hoe with tapered slender steel tines.
  tool.mat(M_STEEL).put(rect,steel,0,16,0,10.2,1.38,2.1);
  for(const k of [-1,0,1])tool.put(rect,'#9ca3a0',k*3.68,16,3.4,1.15,.95,7.2,.18);
 }else if(j===1){
  // Flared bearded woodcutter axe with sharpened forged edge.
  tool.mat(M_STEEL).put(rect,'#444b50',0,16,2,2.4,4.2,8.4)
   .put(rect,'#9aa09e',0,15.2,6.2,1.3,8.6,4.2,.12);
 }else{
  // Iron-bound carpenter mallet / mason hammer.
  tool.mat(M_WOOD).put(drum,'#5e3a23',0,16,0,5.52,10.36,5.28,PI/2)
  for(const s of [-1,1]){
   tool.mat(M_STEEL).put(drum,'#434b50',0,16,s*4.68,5.75,1.45,5.55,PI/2)
    .put(drum,'#888886',0,16,s*5.45,5.4,.28,5.3,PI/2)
    .mat(M_BRONZE).put(drum,'#aa7e44',0,16,s*3.35,5.71,.38,5.45,PI/2)
  }
  for(const y of [-6.4,-5.6,-4.8,10.2,11.1])tool.mat(M_LEATHER).put(drum,'#996740',0,y,0,1.77,.57,1.77)
 }
 return tool;
}

const ease=(a,b,t)=>{const u=clamp((t-a)/(b-a),0,1);return u*u*(3-2*u)};

// Dark antique-bronze ceremonial offering basin with real 3D miniature grain sheaf, oil vessel & ember bed.
function tray(){
 const m=new Parts()
  // Pedestal foot, hammered dark-bronze curved bowl, tarnished gilt rim & inner dark ash bed.
  .mat(M_BRONZE).rings('#3b2a1d',[[-1.35,4.1,4.1],[-.55,4.7,4.7],[.45,7.25,7.25,0,'#5d4228'],[1.22,7.62,7.62,0,gold],[1.68,7.3,7.3,0,brass],[1.42,6.55,6.55,0,'#2b221e'],[.72,5.65,5.65,0,'#241c19']],12,.012);
 // Four small side handle lugs around the rim.
 for(let k=0;k<4;k++){
  const a=k*PI*.5+PI*.25;
  m.mat(M_BRONZE).put(rect,brass,cos(a)*7.55,1.22,sin(a)*7.55,1.5,.56,1.1,0,-a,0);
 }
 // Left-back miniature bound sheaf of golden-ochre grain ears.
 m.mat(M_STRAW).put(drum,'#a68345',-2.2,2.15,-1.25,2.2,3.6,1.7,-.28,.35,.46)
  .put(drum,'#c29c56',-3.0,3.25,-1.55,1.9,1.8,1.5,-.32,.35,.58)
  .mat(M_LEATHER).put(drum,'#4b3120',-2.25,2.15,-1.25,2.35,.55,1.85,-.28,.35,.46);
 // Right-back dark-crimson terracotta ritual oil vessel with bronze collar.
 m.mat(M_CLAY).rings('#5c2924',[[.85,1.0,1.0,-1.0,undefined,2.3],[1.75,1.65,1.65,-1.0,undefined,2.3],[2.75,1.38,1.38,-1.0,'#72332c',2.3],[3.35,.78,.78,-1.0,brass,2.3],[3.78,.95,.95,-1.0,gold,2.3]],8,0,PI,2.3);
 // Center-front low glowing amber charcoal/resin ember mound.
 m.mat(M_EMBER).rings('#4b2415',[[.78,2.15,2.15,.65],[1.32,1.68,1.68,.65,'#9c4e1c'],[1.76,.98,.98,.65,'#d17d2b']],7,.045);
 return m;
}

function leg(){
 return new Parts().mat(M_LEATHER).rings(boot,[[0,1.97,4.04,1.25],[.62,2.04,4.2,1.25,'#261e18'],[2,1.86,3.75,1.17],[3,1.71,2.08,.22],[5,1.66,1.8,0,'#59412e']],8);
}

// 近中景精简头部：保留成人颅骨/短辫/胡须剪影，省去不可见的耳眉鼻细分。
function headMid(v){
 const m=new Parts(),hair=hairTones[v%5],cheek=cheekTones[v%5];
 m.mat(M_SKIN).rings(cheek,[[-3.55,1.3,1.35,.95],[-1.1,2.46,2.9,.15],[1.65,2.56,2.85,-.08],[3.45,1.52,1.68,-.18]],7)
  .mat(M_HAIR).rings(hair,[[.85,2.78,3.04,-.42],[2.8,2.74,2.98,-.34],[4.05,1.02,1.32,-.36]],6,.028);
 if(v===0||v===2){
  m.mat(M_HAIR).rings(hair,[[-4.55,1.15,1.05,1.45],[-2.1,2.32,2.08,.85]],6,.04);
 }else{
  m.mat(M_HAIR).rings(hair,[[-7.8,.75,.72,-4.4],[-3.6,1.32,1.22,-3.65],[-1.1,1.32,1.24,-3.1]],5,.04);
 }
 return m;
}

// 近中景精简古铜祭盆：保留碗身、暗金沿口与余烬光晕。
function trayMid(){
 return new Parts()
  .mat(M_BRONZE).rings('#3b2a1d',[[-1.3,4.2,4.2],[.45,7.2,7.2,0,'#5d4228'],[1.45,7.45,7.45,0,gold],[1.15,6.1,6.1,0,'#261d1a']],8)
  .mat(M_EMBER).rings('#6c361a',[[.9,2.1,2.1,.55],[1.65,1.05,1.05,.55,'#d17d2b']],6);
}

// 中模单腿（含裤管、绑腿与皮靴，随髋部-足底连杆屈伸）。
function midLeg(){
 return new Parts()
  .mat(M_LEATHER).rings(boot,[[-27.8,1.95,3.85,1.15],[-24.2,1.76,2.75,.55,'#261e18'],[-20.5,1.76,2.02,.15]],5,0,PI,0,M_LEATHER,1)
  .mat(M_CLOTH).rings('#443c30',[[-20.2,1.82,2.05,0,'#59412e'],[-11.5,2.1,2.26,.12],[.3,2.18,2.28]],5,0,PI,0,M_CLOTH,0);
}

// 中模单臂（含衣袖/护臂与手部，保留劳动、祈祷与持械摆臂）。
function midArm(j,early=false){
 const sleeve=early?earlyCloths[j]:meshColors[j],
  guardMat=M_LEATHER,guardTone=early?'#5f4a36':'#574232',
  sleeveMat=M_CLOTH,trim=early?earlyTrims[j]:trims[j];
 return new Parts()
  .mat(M_SKIN).rings(skin,[[-18.0,1.12,1.22],[-15.2,1.35,1.42]],4,0,PI,0,M_SKIN,1)
  .mat(j===5?guardMat:M_LEATHER).rings(j===5?guardTone:bark,[[-15.0,1.46,1.54],[-9.5,1.74,1.82]],4,0,PI,0,j===5?guardMat:M_LEATHER,0)
  .mat(j===5?sleeveMat:M_CLOTH).rings(sleeve,[[-9.4,1.88,1.95,0,trim],[-2.4,2.28,2.38],[.9,1.28,1.36]],4,0,PI,0,j===5?sleeveMat:M_CLOTH,2);
}

// 中模工具（农具/伐木斧/工匠锤）。
function midTool(j){
 const m=new Parts().mat(M_WOOD).put(shaft,bark,0,4,0,1.38,25,1.38);
 if(j===0){
  m.mat(M_STEEL).put(rect,steel,0,16,1.2,9.8,1.35,2.4).put(rect,'#9ca3a0',0,15.8,3.6,8.2,.95,4.2,.18);
 }else if(j===1){
  m.mat(M_STEEL).put(rect,'#444b50',0,16,2.2,2.2,4.2,8.2).put(rect,'#9aa09e',0,15.4,5.8,1.25,8.0,3.6,.12);
 }else{
  m.mat(M_WOOD).put(rect,'#4f483f',0,16,0,4.6,5.0,9.4).mat(M_STEEL).put(rect,'#8a8e8d',0,16,4.8,4.9,5.2,1.4);
 }
 return m;
}

// 中模盾牌（八边橡木青铜圆盾）。
function midShield(early=false){
 const f=PI*.5,rim=new T.CylinderGeometry(.5,.5,1,8);
 if(early)return new Parts()
  .mat(M_LEATHER).put(rim,'#6b533a',0,0,1.1,21.6,1.6,22.2,f)
  .mat(M_PAINT).put(rim,'#8b5239',0,0,1.72,19.2,.95,19.8,f)
  .put(rect,'#a0784c',0,0,2.22,9.2,9.2,.25)
  .mat(M_STONE).put(shaft,'#84847a',0,0,2.42,6.0,1.4,6.0,f);
 return new Parts()
  .mat(M_LEATHER).put(rim,'#6b533a',0,0,1.1,21.6,1.6,22.2,f)
  .mat(M_PAINT).put(rim,'#46525a',0,0,1.72,19.2,.95,19.8,f)
  .put(rect,'#6d342b',0,0,2.22,9.2,9.2,.25)
  .mat(M_STEEL).put(shaft,steel,0,0,2.42,6.0,1.4,6.0,f);
}

// 中模长矛。
function midSpear(level,early=false){
 const m=new Parts(),metal=['#7d8482','#a3aaa8','#c2c8c4'][level];
 if(early){
  m.mat(M_WOOD).put(shaft,'#5c412c',0,7,0,1.3,52,1.3)
   .mat(M_STONE).rings('#84847a',[[31.5,.95,.65],[35.2,2.2,.92],[43.5+level*1.5,.5,.26],[46.2+level*1.8,.08,.08]],4);
  for(const z of [29.2,30.8])m.mat(M_STRAW).put(drum,'#ab8a55',0,z,0,1.72,.42,1.72);
  if(level>0)m.mat(M_CLOTH).put(rect,'#8b5239',-3.0,26,0,5.2,3.1,.2,0,0,.32);
  return m;
 }
 m.mat(M_WOOD).put(shaft,'#573c29',0,7,0,1.3,52,1.3)
  .mat(M_STEEL).rings(metal,[[31.5,.95,.65],[35.2,2.2,.92],[43.5+level*1.5,.5,.26],[46.2+level*1.8,.08,.08]],4);
 if(level>0)m.mat(M_CLOTH).put(rect,crimson,-3.0,26,0,5.2,3.1,.2,0,0,.32);
 return m;
}

// 中模货物包囊。
function midCargo(){
 return new Parts().mat(M_CLOTH).rings('#765536',[[-1.8,4.3,3.2,-6.6],[3.8,5.8,4.4,-7.5],[10.4,6.7,4.8,-8.3]],6,.03);
}

// 中模躯干+下摆+头+帽合并网格（髋部局部坐标系，保留职业比例、披肩/围裙/胸甲与帽盔轮廓）。
function midBody(j,early=false){
 const m=new Parts(),cloth=early?earlyCloths[j]:meshColors[j],trim=early?earlyTrims[j]:trims[j],guard=j===5,
  drop=[8.5,7,11,19,10,7][j],width=j===3?8.5:j===5?7.5:6.95,
  torsoMat=M_CLOTH,
  guardTone=early?'#5f4a36':'#574232',beltTone=early?'#5f402b':leather;
 // 下摆与上身袍服（按成人腰肩比例收腰放肩）
 m.mat(torsoMat).rings(cloth,[
  [-drop,width,5.4,.42,trim],
  [-drop*.45,width*.9,4.95,.34,cloth],
  [3.4,4.85,3.82,0,beltTone],
  [5.2,4.95,3.92,0,guardTone],
  [11.2,6.25,4.28,.22,cloth],
  [14.6,6.15,3.62,0,guardTone],
  [16.3,2.05,2.05,0,skin]
 ],7,.025);
 // 职业识别披挂/围裙/胸甲饰带
 if(j===0||j===1||j===4){
  const wrap=early?earlyWraps[j]:['#6d4329','#2e3b2b','','','#452020'][j];
  m.mat(early?M_LEATHER:M_CLOTH).rings(wrap,[[10.6,6.55,4.48,.1,trim],[14.2,7.1,4.2],[16.8,3.2,2.95]],7,.035,PI,0,early?M_LEATHER:M_CLOTH,0);
 }else if(j===2){
  m.mat(M_LEATHER).rings(early?'#6b4b32':'#663e27',[[-drop*.85,4.7,.55,5.65,early?'#4b3424':'#4b2e1e'],[3.8,4.95,1.0,4.25],[11.8,5.1,.75,4.25,early?'#7d5a3c':'#7c4d33']],5,0,PI,0,M_LEATHER,0);
 }else if(j===3){
  m.mat(M_CLOTH).rings(early?'#8b5239':'#5e3227',[[8.2,7.18,4.68,0,trim],[13.8,7.8,4.48],[17.6,3.4,2.9]],7,.04,PI,0,M_CLOTH,0);
  m.mat(early?M_CLAY:M_BRONZE).put(drum,early?'#a56a47':gold,0,11.4,5.1,2.3,.45,2.3,PI*.5);
 }else if(guard){
  m.mat(M_LEATHER).put(rect,early?'#5b402c':'#4b3124',0,9.8,4.95,1.35,11.2,.45,0,0,.7)
   .mat(early?M_WOOD:M_BRONZE).put(drum,early?'#b7a27a':brass,-1.8,11.8,5.2,1.8,.38,1.8,PI*.5);
 }
 // 颈部与成人头部（原点 +21.1 与完整模型头心一致，确保拾取零偏移）
 const hY=21.1,hZ=.38;
 const cheek=cheekTones[j%5];
 const hair=hairTones[j%5];
 m.mat(M_SKIN).rings(skin,[[15.8,1.95,1.98],[19.6,1.95,1.92,.18]],5,0,PI,0,M_SKIN,0)
  .rings(cheek,[[hY-3.35,1.38,1.45,hZ+.8],[hY-.6,2.45,2.85,hZ+.12],[hY+1.8,2.48,2.78,hZ-.1],[hY+3.35,1.42,1.62,hZ-.2]],6)
  .mat(M_HAIR).rings(hair,[[hY+.35,2.78,3.02,hZ-.42],[hY+2.5,2.7,2.94,hZ-.36],[hY+4.05,1.0,1.28,hZ-.36]],6);
 // 职业头饰剪影
 if(j===0){
  const c=early?'#77624a':'#7d6951',rim=early?'#9c886b':'#a38f72';
  m.mat(M_CLOTH).rings(c,[[hY+1.18,2.96,3.24,hZ,early?'#5d4b38':'#63513d'],[hY+2.5,3.12,3.34,hZ],[hY+3.7,2.72,2.94,hZ],[hY+4.55,1.9,2.18,hZ,rim]],7,.04)
   .mat(M_CLOTH).rings(rim,[[hY+1.22,3.04,3.32,hZ,rim],[hY+1.68,3.1,3.36,hZ,c]],6,.025,PI,0,M_CLOTH,0);
 }else if(j===1||j===3){
  const c=early?(j===1?'#6b533a':'#8b5239'):(j===1?'#374730':'#5c3025'),hm=early&&j===1?M_LEATHER:M_CLOTH;
  m.mat(hm).rings(c,[[hY-5.8,4.45,4.45,hZ-.92],[hY+.9,3.62,4.15,hZ-.25,trim],[hY+2.5,3.78,4.28,hZ-.4],[hY+5.0,1.45,2.05,hZ-1.35]],7,.03);
 }else if(guard){
  m.mat(M_LEATHER).rings(early?'#5f4a36':'#5c4736',[[hY+.6,3.62,3.85,hZ,early?earlyTrims[5]:'#857052'],[hY+2.5,3.5,3.62,hZ],[hY+4.9,1.35,1.58,hZ,'#6e5840']],7)
   .mat(M_WOOD).put(rect,early?'#ab926a':'#8f7a58',0,hY+4.6,hZ-.2,.75,1.05,5.9);
 }else{
  const c=early?(j===2?'#6b533a':'#8b5239'):(j===2?'#4a392b':'#602c2a');
  m.mat(M_CLOTH).rings(c,[[hY+.6,2.95,3.34,hZ],[hY+2.55,3.06,3.24,hZ,trim]],6,.02);
 }
 return m;
}

// 远景成人粗模（基座局部坐标系 y=0..55）：保留分腿、靴子、收腰袍服、肩线、双臂、成人头肩比与职业帽盔/盾矛，绝非玩具方块。
function farFigure(j,early=false){
 const m=new Parts(),cloth=early?earlyCloths[j]:meshColors[j],trim=early?earlyTrims[j]:trims[j],guard=j===5;
 const drop=[20,21.5,18.5,12,19.5,21.5][j],skirtW=j===3?8.2:j===5?7.1:6.6,
  torsoMat=M_CLOTH,
  guardTone=early?'#5f4a36':'#574232',beltTone=early?'#5f402b':leather;
 // 双腿与皮靴（微错落自然站姿，省略不可见内端盖）
 for(const s of [-1,1]){
  const oz=guard?s*2.4:s*1.2,ox=s*(guard?3.4:2.55);
  m.mat(M_LEATHER).rings(boot,[[0,1.95,3.75,oz+1.0,undefined,ox],[3.4,1.72,2.05,oz,undefined,ox]],4,0,PI,0,M_LEATHER,0)
   .mat(M_CLOTH).rings(early?'#6b5a44':'#453b2f',[[3.4,1.72,2.05,oz,undefined,ox],[14.8,2.08,2.24,oz*.5,undefined,ox*.95],[25.5,2.22,2.35,0,undefined,ox*.86]],4,0,PI,0,M_CLOTH,0);
 }
 // 下摆、腰带、胸廓与颈部
 m.mat(torsoMat).rings(cloth,[
  [drop,skirtW,5.15,.3,trim],
  [27.5,5.35,4.15,.15,cloth],
  [32.2,4.85,3.78,0,beltTone],
  [39.8,6.25,4.18,.18,cloth],
  [44.2,5.6,3.3,0,guardTone]
 ],5,.018,PI,0,torsoMat,3);
 // 职业外披/围裙/胸甲特征色
 if(j===3){
  m.mat(early?M_CLOTH:M_BRONZE).put(rect,early?earlyTrims[3]:gold,0,34.5,4.4,1.8,17.0,.45);
 }else if(j===2){
  m.mat(M_LEATHER).put(rect,early?'#6b4b32':'#663e27',0,30.5,4.2,5.6,12.5,.55);
 }else if(guard){
  m.mat(M_LEATHER).put(rect,early?'#5b402c':'#4b3124',0,38.0,4.5,1.4,11.0,.48,0,0,.68);
 }else if(j===0||j===1||j===4){
  const wrap=early?earlyWraps[j]:['#6d4329','#2e3b2b','','','#452020'][j];
  m.mat(early?M_LEATHER:M_CLOTH).rings(wrap,[[40.2,6.45,4.35,0,trim],[44.5,4.2,3.4,0,wrap]],5,0,PI,0,early?M_LEATHER:M_CLOTH,0);
 }
 // 双臂（精简 4 边锥袖 + 职业器具剪影）
 for(const s of [-1,1]){
  const hx=s*(guard?7.3:j===3?5.8:7.1),hy=guard?(s<0?37.5:38.5):j===3?34.5:28.5,hz=guard?6.2:j===3?9.8:s*1.2+1.2;
  m.mat(M_CLOTH).rings(cloth,[
   [hy+1.8,1.35,1.45,hz*.75,skin,hx*.92],
   [41.5,2.05,2.15,.2,undefined,s*6.0]
  ],4,0,PI,0,M_CLOTH,1);
 }
 if(guard){
  const f=PI*.5;
  m.mat(early?M_LEATHER:M_BRONZE).put(drum,early?'#6b533a':brass,-7.8,37.0,7.2,19.0,1.6,19.8,f)
   .mat(M_PAINT).put(shaft,early?'#8b5239':'#344352',-7.8,37.0,8.0,15.6,.7,16.4,f)
   .mat(M_WOOD).put(shaft,early?'#5c412c':'#573c29',7.6,43.0,6.5,1.25,46,1.25)
   .mat(early?M_STONE:M_STEEL).put(rect,early?'#84847a':steel,7.6,66.5,6.5,2.2,8.5,.8);
 }else if(j===3){
  m.mat(early?M_CLAY:M_BRONZE).put(shaft,early?'#a56a47':brass,0,35.6,11.2,11.2,2.1,11.2);
 }else if(j<3){
  m.mat(M_WOOD).put(shaft,bark,7.3,34.5,3.2,1.15,22,1.15)
   .mat(early?M_STONE:M_STEEL).put(rect,early?'#84847a':steel,7.3,44.5,5.0,j===0?6.8:2.1,j===0?1.8:5.2,j===0?3.4:5.5);
 }
 // 成人头部、发色与标志性帽盔（头心约 y=49.7，总高约 55）
 const hY=49.7,hZ=.38;
 const cheek=cheekTones[j%5];
 const hair=hairTones[j%5];
 m.mat(M_SKIN).rings(cheek,[[hY-3.8,1.55,1.55,.4],[hY+.2,2.48,2.82,hZ],[hY+3.2,1.45,1.62,hZ-.2]],5,0,PI,0,M_SKIN,2)
  .mat(M_HAIR).rings(hair,[[hY+.55,2.74,2.96,hZ-.4],[hY+3.8,1.1,1.35,hZ-.35]],5,0,PI,0,M_HAIR,2);
 if(j===0){
  const c=early?'#77624a':'#7d6951',rim=early?'#9c886b':'#a38f72';
  m.mat(M_CLOTH).rings(c,[[hY+1.2,2.98,3.28,hZ,early?'#5d4b38':'#63513d'],[hY+2.7,3.1,3.34,hZ],[hY+4.5,1.9,2.15,hZ,rim]],5,0,PI,0,M_CLOTH,2)
   .mat(M_CLOTH).rings(rim,[[hY+1.24,3.05,3.32,hZ,rim],[hY+1.7,3.1,3.36,hZ,c]],4,0,PI,0,M_CLOTH,0);
 }else if(j===1||j===3){
  const c=early?(j===1?'#6b533a':'#8b5239'):(j===1?'#374730':'#5c3025'),hm=early&&j===1?M_LEATHER:M_CLOTH;
  m.mat(hm).rings(c,[[hY-4.2,4.15,4.1,hZ-.8],[hY+1.8,3.8,4.15,hZ-.35,trim],[hY+5.0,1.2,1.8,hZ-1.2]],5,0,PI,0,hm,2);
 }else if(guard){
  m.mat(M_LEATHER).rings(early?'#5f4a36':'#5c4736',[[hY+.8,3.55,3.75,hZ,early?earlyTrims[5]:'#857052'],[hY+4.8,1.3,1.5,hZ,'#6e5840']],5,0,PI,0,M_LEATHER,2)
   .mat(M_WOOD).put(rect,early?'#ab926a':'#8f7a58',0,hY+4.6,hZ-.2,.7,1.0,5.2);
 }else{
  m.mat(M_CLOTH).rings(early?(j===2?'#6b533a':'#8b5239'):(j===2?'#4a392b':'#602c2a'),[[hY+.9,2.95,3.3,hZ],[hY+2.7,2.9,3.1,hZ,trim]],5,0,PI,0,M_CLOTH,2);
 }
 return m;
}

// 施工工人肩扛原木：带年轮端面、暗木斑、黄麻绳捆扎与自然比例（远/中/近三档细节）。
// 局部坐标与近中景髋部空间一致（hipY≈28.5）；远景为脚底基准空间（y≈0..55）。
function logCargo(detail,far=false){
 const m=new Parts(),cx=far?8.0:6.62,cy=far?46.9:18.87,cz=-.8,
  rad=far?5.4:5.6,len=far?40:42,rope=detail>=2?ropeHi:ropeMid;
 // 主干原木：顺肩前后向延伸，略微偏离头部避免穿插。
 m.mat(M_WOOD).put(drum,'#583b27',cx,cy,cz,rad,len,rad,PI/2,0,0);
 if(detail>0){
  // 纵向树皮暗纹与浅色木纤维条，打破圆柱单调感。
  if(detail===2){
   for(let f=0;f<27;f++){
    const a=2*PI*f/27,r=rad*(.47+.018*sin(19*f))
    m.mat(M_WOOD).put(drum,['#462f22','#6c4931','#4f3626','#7a5232','#583b27'][f%5],
     cx+r*cos(a),cy+r*sin(a),cz+5*sin(f*15),.19+.23*Math.abs(cos(f*8)),len*(.32+.41*Math.abs(sin(f*9))),.23,PI/2,0,0)
   }
  }
  m.mat(M_WOOD).put(drum,'#493021',cx+rad*.27,cy+rad*.19,cz,rad*.5,len*.96,rad*.5,PI/2,0,0)
   .put(drum,'#68472d',cx-rad*.26,cy+rad*.16,cz,rad*.42,len*.9,rad*.42,PI/2,0,0);
 }
 // 两端年轮切面（由外向内同心分层，端面明显可读）。
 for(let e=0;e<2;e++){
  const z0=cz+(e? -len*.5:len*.5),s=e?-1:1;
  m.mat(M_WOOD).put(drum,'#b48d5a',cx,cy,z0+s*.08,rad*.98,.14,rad*.98,PI/2);
  if(detail>0){
   const rings=detail>=2?[[.72,'#8a6740',.17,.12],[.49,'#ba9762',.15,.22],[.28,'#73512f',.13,.31],[.11,'#4b3320',.11,.38]]:
    [[.66,'#8a6740',.15,.16],[.32,'#6f4d2e',.13,.28]];
   for(const [r,c,th,off] of rings)m.mat(M_WOOD).put(drum,c,cx,cy,z0+s*off,rad*r,th,rad*r,PI/2);
  }else{
   m.mat(M_WOOD).put(drum,'#775633',cx,cy,z0+s*.16,rad*.55,.12,rad*.55,PI/2);
  }
 }
 // 暗木斑/树瘤斑块。
 const spots=detail>=2?[
  [cx+rad*.48,cy+rad*.10,cz-11,1.35,.42,2.1,'#37261b'],
  [cx+rad*.18,cy+rad*.49,cz-2,1.10,.48,1.7,'#3d2a1e'],
  [cx-rad*.32,cy+rad*.36,cz+7.5,1.25,.46,1.9,'#453020'],
  [cx+rad*.36,cy-rad*.30,cz+12.5,1.05,.44,1.5,'#33241a'],
  [cx-rad*.10,cy+rad*.49,cz-16.5,.85,.40,1.2,'#5a3f29']
 ]:detail>0?[
  [cx+rad*.40,cy+rad*.25,cz-8,1.4,.5,2.0,'#3a281c'],
  [cx-rad*.20,cy+rad*.45,cz+5,1.2,.5,1.7,'#44301f']
 ]:[
  [cx+rad*.35,cy+rad*.40,cz-7,1.6,.6,2.4,'#3a281c'],
  [cx+rad*.20,cy+rad*.42,cz+8,1.3,.6,1.8,'#44301f']
 ];
 for(const [x,y,z,w,h,d,c] of spots)m.mat(M_WOOD).put(round,c,x,y,z,w,h,d);
 // 黄麻绳捆扎：多道环箍，近景带双股绳圈与结头垂绳，远景用轻量箍带。
 const wraps=detail>=2?[-14.2,-5.0,4.4,13.6]:detail>0?[-12.5,-1.5,10]:[-11,6];
 for(const z of wraps){
  if(detail>0){
   m.mat(M_STRAW).put(rope,'#b89a5b',cx,cy,cz+z,rad*1.03,rad*1.03,rad*1.03);
   if(detail>=2)m.mat(M_STRAW).put(ropeHi,'#a4864b',cx,cy,cz+z+.42,rad*1.03,rad*1.03,rad*1.03);
  }else{
   m.mat(M_STRAW).put(drum,'#b89a5b',cx,cy,cz+z,rad*1.08,1.05,rad*1.08,PI/2);
  }
 }
 if(detail>0){
  const kz=cz+wraps[1];
  m.mat(M_STRAW).put(round,'#c2a466',cx+rad*.51,cy+rad*.15,kz,1.3,1.1,1.3)
   .put(rect,'#b59758',cx+rad*.57,cy-rad*.18,kz+.25,.42,4.2,.42,0,0,.18)
   .put(rect,'#a8894d',cx+rad*.58,cy-rad*.12,kz-.35,.36,3.4,.36,0,0,-.22);
 }
 return m;
}

// 施工构件肩扛外观：石料为浅灰凿面石块配黄麻绳，瓦件为叠瓦捆扎，青铜为鎏金脊饰。
// 与木料共用肩部/双手支撑点（近中景髋部空间 hipY≈28.5；远景脚底空间 y≈0..55）。
function stoneCargo(detail,far=false){
 const m=new Parts();
 if(far){
  const cx=7.9,cy=46.9,cz=-.8,w=9.2,h=7.6,len=21,rope=ropeMid;
  m.mat(M_STONE).put(rect,'#b7b9b1',cx,cy,cz,w,h,len,0,0,.035)
   .put(rect,'#c9cabf',cx+.08,cy+h*.46,cz,w*.86,.5,len*.9,0,0,.035)
   .put(rect,'#8f958d',cx-w*.49,cy-.6,cz,1.15,h*.78,len*.92,0,0,.035)
   .put(rect,'#787f78',cx+w*.49,cy-.7,cz,1.0,h*.72,len*.9,0,0,.035);
  for(const z of [-len*.3,len*.25])m.mat(M_STRAW).put(drum,'#b89a5b',cx,cy,cz+z,w*1.06,1.9,h*1.04,PI/2,0,0);
  return m;
 }
 // 近中景：双手抬石，石块置于胸前双手之间，宽厚可辨。
 const cx=0,cy=9.8,cz=8.8,w=11.8,h=8.8,len=9.4,rope=detail>=2?ropeHi:ropeMid;
 m.mat(M_STONE).put(rect,'#b7b9b1',cx,cy,cz,w,h,len,0,0,.035);
 if(detail>0){
  m.mat(M_STONE).put(rect,'#c9cabf',cx+.08,cy+h*.46,cz,w*.86,.5,len*.82,0,0,.035)
   .put(rect,'#8f958d',cx-w*.49,cy-.6,cz,1.15,h*.78,len*.92,0,0,.035)
   .put(rect,'#787f78',cx+w*.49,cy-.7,cz,1.0,h*.72,len*.9,0,0,.035)
   .put(rect,'#666d62',cx,cy-h*.46,cz,w*.9,.65,len*.88,0,0,.035)
   .put(rect,'#d2d2c7',cx-w*.34,cy+h*.36,cz+len*.34,2.15,1.65,2.4,.18,.08,.16)
   .put(rect,'#9aa097',cx+w*.32,cy+h*.40,cz-len*.32,2.4,1.35,2.2,-.14,-.1,-.2)
   .put(rect,'#a7aba2',cx-w*.38,cy+h*.28,cz-len*.34,1.8,1.5,2.2,.12,.12,.24)
   .put(rect,'#7f857e',cx+w*.37,cy-h*.30,cz+len*.32,1.65,1.9,2.0,0,-.1,-.18);
 }else{
  m.put(rect,'#c5c6bc',cx,cy+h*.44,cz,w*.8,.6,len*.85,0,0,.035);
 }
 if(detail>=2){
  m.mat(M_PAINT).put(rect,'#81877f',cx-w*.12,cy+h*.15,cz+len*.48,1.15,.7,1.0)
   .put(rect,'#a2a69c',cx+w*.18,cy+.9,cz-len*.48,1.4,.55,.9)
   .put(rect,'#6e756d',cx+w*.04,cy-h*.1,cz+len*.484,.7,.85,.8);
 }
 const wraps=detail>=2?[-len*.3,len*.18]:[-len*.26,len*.16];
 for(const z of wraps){
  if(detail>0){
   for(let strand=0;strand<(detail===2?2:1);strand++){
    const tone=strand?'#846043':'#b29664',dz=cz+z+strand*.46
    for(const s of [-1,1]){
     m.mat(M_STRAW).put(drum,tone,cx+s*(w*.5+.25),cy,dz,.53,h+1,.53)
     m.put(drum,tone,cx,cy+s*(h*.5+.26),dz,.53,w+1,.53,0,0,PI/2)
    }
   }
  }else{
   m.mat(M_STRAW).put(drum,'#b89a5b',cx,cy,cz+z,w*1.06,1.6,h*1.04,PI/2,0,0);
  }
 }
 if(detail>0){
  const kz=cz+wraps[1];
  m.mat(M_STRAW).put(rect,'#c0a164',cx,cy+h*.5+.35,kz,.58,.42,len*.3)
   .put(round,'#c2a466',cx+w*.26,cy+h*.48+.35,kz,1.45,1.2,1.45)
   .put(rect,'#b59758',cx+w*.34,cy+h*.12,kz+.3,.42,3.6,.42,0,0,.15)
   .put(rect,'#a8894d',cx+w*.45,cy+h*.24,kz-.3,.36,3.0,.36,0,0,-.2);
 }
 return m;
}

function tileCargo(detail,far=false){
 const m=new Parts();
 if(far){
  const cx=7.9,cz=-.8,baseY=15.28+29.6,railY=baseY+1.35;
  m.mat(M_TILE).put(rect,'#5d7067',cx,railY,cz,8.6,4.3,20.5)
   .put(rect,'#48595a',cx,railY+2.2,cz,7.8,1.05,19.8)
   .mat(M_STRAW).put(drum,'#b89a5b',cx,railY,cz-5.4,9.6,1.9,5.1,PI/2)
   .put(drum,'#b89a5b',cx,railY,cz+5.4,9.6,1.9,5.1,PI/2);
  return m;
 }
 // 近中景：抱瓦，叠瓦横抱胸前，长轴沿左右展开，层叠可辨。
 const cx=0,cz=8.8,rope=detail>=2?ropeHi:ropeMid;
 const cols=detail>=2?4:3,rows=4,
  spacing=detail>=2?2.18:2.62,
  rowGap=detail>=2?1.24:1.38,
  cw=detail>=2?2.4:2.66,th=detail>=2?1.28:1.38,
  len=detail>=2?16.2:15.0,
  baseY=5.4;
 const palette=['#6b8175','#586a64','#74877a','#4e5b58'];
 for(let r=0;r<rows;r++){
  const y=baseY+r*rowGap;
  for(let c=0;c<cols;c++){
   const zoff=(c-(cols-1)/2)*spacing,
    xoff=(r%2?.28:-.28)+(c*.1-.08),
    col=palette[(c+r*2+(detail>=2?1:0))%palette.length];
   m.mat(M_TILE).put(drum,col,cx+xoff,y,cz+zoff,th,len-r*.4,cw,0,0,PI/2);
  }
 }
 const spanY=(rows-1)*rowGap+th,spanZ=(cols-1)*spacing+cw,
  yCenter=baseY+(rows-1)*rowGap*.5;
 if(detail>=2){
  m.mat(M_TILE).put(drum,'#8e6b55',cx,yCenter+spanY*.5+.02,cz,1.05,len*.9,2.9,0,0,PI/2)
   .put(drum,'#4b5957',cx,yCenter+spanY*.5-.04,cz-spanZ*.25,.95,len*.86,2.35,0,0,PI/2)
   .put(drum,'#4b5957',cx,yCenter+spanY*.5-.04,cz+spanZ*.25,.95,len*.86,2.35,0,0,PI/2);
  for(const s of [-1,1])m.mat(M_TILE).put(drum,'#495652',cx+s*(len*.5-.35),yCenter,cz,spanY+1.35,1.0,spanZ*.96,0,0,PI/2);
 }else{
  m.mat(M_TILE).put(rect,'#4f605c',cx,yCenter+spanY*.5-.22,cz,len*.9,.85,spanZ*.96);
 }
 const wraps=detail>=2?[-len*.28,len*.28]:[-len*.25,len*.25];
 for(const x of wraps){
  m.mat(M_STRAW).put(rope,'#b89a5b',cx+x,yCenter,cz,spanZ*1.04,spanY*1.12,6.2,0,PI/2,0);
  if(detail>=2)m.mat(M_STRAW).put(ropeHi,'#a4864b',cx+x+.42,yCenter,cz,spanZ*1.04,spanY*1.12,6.2,0,PI/2,0);
 }
 const kx=cx+wraps[1];
 m.mat(M_STRAW).put(round,'#c2a466',kx,yCenter+spanY*.5+.7,cz+spanZ*.24,1.3,1.15,1.3)
  .put(rect,'#b59758',kx+.3,yCenter+spanY*.5+.05,cz+spanZ*.32,.4,4.0,.4,0,0,.16)
  .put(rect,'#a8894d',kx-.3,yCenter+spanY*.5+.15,cz+spanZ*.22,.34,3.2,.34,0,0,-.22);
 return m;
}

function bronzeCargo(detail,far=false){
 const m=new Parts();
 if(far){
  const cx=7.9,cz=-.8,yoff=29.8,len=21;
  m.mat(M_BRONZE).put(rect,'#8f6939',cx,15.75+yoff,cz,4.4,2.1,len)
   .put(rect,'#c9a24e',cx,16.86+yoff,cz,4.7,.44,len*.98)
   .put(round,'#c9a24e',cx,20.45+yoff,cz,5.0,5.0,5.0)
   .mat(M_BRONZE).put(gem,'#d3aa56',cx,24.6+yoff,cz,2.2,5.2,2.2)
   .put(rect,'#b48b4b',cx,17.35+yoff,cz+len*.42,4.6,3.5,3.1,.55)
   .put(rect,'#b48b4b',cx,17.35+yoff,cz-len*.42,4.6,3.5,3.1,-.55);
  return m;
 }
 // 近中景：抱铜，鎏金脊饰横抱胸前，宝珠/卷尾/莲座层叠可辨。
 const cx=0,cz=8.8,len=18.2;
 m.mat(M_BRONZE).put(rect,'#6f532e',cx,5.4,cz,len,2.1,2.8)
  .put(rect,'#c9a24e',cx,6.6,cz,len*.98,.42,3.0)
  .put(rect,'#e0b95f',cx,4.25,cz,len*.96,.34,2.7);
 for(const s of [-1,1]){
  const ex=cx+s*len*.43;
  m.mat(M_BRONZE).put(rect,'#b48b4b',ex,7.5,cz,2.6,2.2,2.5,0,0,s*.08)
   .put(rect,'#c9a24e',ex+s*.8,8.8,cz,1.8,1.7,1.7,0,0,s*.16)
   .put(gem,'#e0b95f',ex+s*1.25,9.9,cz,1.5,2.4,1.5,0,0,s*-.12);
 }
 m.mat(M_BRONZE).put(drum,'#8f6939',cx,6.85,cz,5.4,.65,4.8)
  .put(drum,'#c9a24e',cx,7.4,cz,4.6,.5,4.1)
  .put(drum,'#e0b95f',cx,7.85,cz,3.7,.36,3.3);
 if(detail>=2){
  for(let p=0;p<8;p++){
   const a=p*PI*.25+.12;
   m.mat(M_BRONZE).put(rect,p%2?'#b48b4b':'#d3aa56',cx+sin(a)*2.15,7.9,cz+cos(a)*2.0,1.05,.4,2.0,0,a,0);
  }
  for(const x of [-5.6,-3.5,3.5,5.6]){
   m.mat(M_BRONZE).put(drum,'#c9a24e',cx+x,6.72,cz,1.8,.4,1.8)
    .put(drum,'#6f532e',cx+x,6.94,cz,.85,.16,.85);
  }
 }
 m.mat(M_BRONZE).put(round,'#c9a24e',cx,9.4,cz,4.2,4.2,4.2)
  .put(round,'#e2bd69',cx+.8,10.1,cz+1.05,1.7,1.5,1.4)
  .put(round,'#9a7438',cx-1.0,8.8,cz-.95,2.0,2.0,1.9)
  .put(ropeHi,'#d9b35c',cx,9.4,cz,6.0,6.0,4.0)
  .put(gem,'#e0b95f',cx,12.7,cz,1.85,4.5,1.85)
  .put(gem,'#c9a24e',cx,15.2,cz,1.1,3.0,1.1)
  .put(gem,'#8f6939',cx,13.3,cz,3.0,1.7,3.0);
 if(detail>=2)for(const s of [-1,1])m.mat(M_BRONZE).put(gem,'#d3aa56',cx+s*1.75,11.4,cz,1.0,2.4,1.0,0,0,s*-.32);
 return m;
}

// 林野外出携行物：与既有背负包囊同一髋部局部坐标系，位于背后且下缘离腿、上缘不过头。
function fieldOuting(t,p){
 const cargo=p.outing||p.errand?.cargo
 if(cargo==='berries'&&extraLoad(t,cargo))return 'basket'
 if(cargo==='herbs'&&extraLoad(t,cargo))return 'pouch'
 return cargo
}

// 石泉草药：细长绿叶扇形束，淡紫小花与花心，黄绳两道捆扎并带垂绳。
function fieldHerbCargo(detail){
 const m=new Parts(),full=detail>=2,count=full?7:5,tops=[],
  greens=['#4f7c3a','#3f682f','#639348','#557f3e'];
 for(let i=0;i<count;i++){
  const c=i-(count-1)/2,sx=c*.82,lean=c*.135+(i%2?.04:-.04),
   len=10.0+(full?.8:.4)*Math.sin(i*1.7),cy=1.4+len*.5,
   cx=sx-Math.sin(lean)*len*.15,z=-7.15-(i%2)*.22;
  m.mat(M_CLOTH).put(shaft,greens[i%greens.length],cx,cy,z,1.15+.18*(i%2),len,.48,.06*Math.sin(i*1.3),0,lean);
  tops.push([sx-Math.sin(lean)*len*.48,cy+Math.cos(lean)*len*.46,z,lean]);
 }
 for(let i=0;i<tops.length;i++){
  if(!full&&i%2)continue;
  const [x,y,z,lean]=tops[i],purple=['#b79ad9','#c8b0e8','#a88bcf'][i%3];
  m.mat(M_PAINT).put(round,purple,x,y,z+.1,1.28+.12*(i%2),.98,1.28,0,0,lean*.5);
  if(full){
   m.mat(M_CLAY).put(round,'#f0df9a',x+.05,y+.16,z+.36,.5,.42,.5);
   if(i%3===0)m.mat(M_PAINT).put(round,purple,x+.62,y-.42,z+.05,.72,.62,.72);
  }
 }
 m.mat(M_STRAW).put(ropeMid,'#d0aa4a',0,4.5,-7.18,5.8,2.7,5.2,PI/2,0,0)
  .put(ropeMid,'#c49a3e',0,5.08,-7.18,5.4,2.5,4.6,PI/2,0,0)
  .mat(M_STRAW).put(round,'#d9b752',2.42,4.75,-6.9,.95,.85,.95)
  .put(rect,'#c9a544',2.72,2.85,-6.72,.36,4.1,.36,0,0,-.22)
  .put(rect,'#b89138',2.25,3.0,-6.62,.32,3.4,.32,0,0,.18);
 return m;
}

// 野莓：大片绿叶包裹红色野莓，外叶翻卷、叶脉浅绿，底部麻绳收口。
function fieldBerryCargo(detail){
 const m=new Parts(),full=detail>=2;
 m.mat(M_CLOTH).put(shaft,'#4c6f35',0,2.15,-7.15,6.9,5.6,1.0,PI/2,0,0)
  .put(shaft,'#587f3d',-3.15,5.7,-7.75,2.9,8.4,.72,.08,-.55,-.28)
  .put(shaft,'#4a6d33',3.15,5.7,-7.75,2.9,8.4,.72,.08,.55,.28)
  .put(shaft,'#3f602d',0,4.15,-8.55,6.2,5.4,.65,.15,0,0)
  .put(shaft,'#628843',0,3.35,-6.15,4.7,3.1,.55,-.5,0,0);
 if(full){
  m.mat(M_CLOTH).put(rect,'#8fae6b',0,4.25,-8.16,.34,4.0,.22,.15,0,0)
   .put(rect,'#8fae6b',0,2.68,-7.15,4.9,.2,.7,PI/2,0,0);
 }
 const fullBerries=[
  [-1.55,8.15,-7.45,1.95,'#b52d2d'],[0.05,8.95,-7.68,2.05,'#c73b34'],[1.62,8.05,-7.30,1.90,'#a52527'],
  [-0.95,6.75,-7.05,2.10,'#cf4038'],[0.95,6.55,-6.95,1.95,'#9e2025'],[0.05,7.55,-6.72,1.90,'#b93030'],
  [-1.85,6.05,-7.85,1.75,'#b52d2d'],[1.92,5.85,-7.72,1.80,'#a52527'],[-0.15,5.25,-7.38,1.85,'#c13731']
 ],midBerries=[
  [-1.45,8.05,-7.4,2.0,'#b52d2d'],[0.15,8.75,-7.55,2.15,'#c73b34'],[1.55,7.95,-7.25,1.95,'#a52527'],
  [-0.8,6.45,-7.0,2.2,'#cf4038'],[0.9,6.35,-6.95,2.05,'#9e2025'],[-1.5,5.4,-7.55,1.9,'#c13731'],[1.25,5.35,-7.45,1.9,'#b52d2d']
 ];
 for(const [x,y,z,s,c] of (full?fullBerries:midBerries))m.mat(M_PAINT).put(round,c,x,y,z,s,s*.96,s*1.05);
 if(full){
  m.mat(M_PAINT).put(round,'#e58b72',-.35,9.28,-7.25,.55,.4,.55)
   .put(round,'#e58b72',-1.25,7.02,-6.6,.48,.36,.48);
 }
 m.mat(M_STRAW).put(ropeMid,'#b99a5c',0,3.5,-7.5,7.0,4.6,4.6,PI/2,0,0)
  .mat(M_STRAW).put(round,'#c4a465',3.05,3.55,-7.2,.9,.8,.9)
  .put(rect,'#b39256',3.28,2.15,-7.05,.35,2.6,.35,0,0,-.25);
 return m;
}

// 枯木：一小捆带枝枯木，浅色年轮切口、侧生细枝，两道麻绳捆扎。
function fieldWoodCargo(detail){
 const m=new Parts(),full=detail>=2,count=full?5:4,
  tones=['#755738','#62482e','#866545','#6b4e32'];
 for(let i=0;i<count;i++){
  const x=(i-(count-1)/2)*1.38,len=11.0+(i%2)*1.1+(i===1?.4:0),
   tilt=(i-(count-1)/2)*.065+(i%2?.025:-.025),y0=1.15+(i%2)*.25,
   cy=y0+len*.5,cx=x-Math.sin(tilt)*len*.15,z=-7.2-(i%2)*.34;
  m.mat(M_WOOD).put(drum,tones[i%4],cx,cy,z,1.18+.18*(i%2),len,1.18+.18*(i%2),.03*Math.sin(i*2.1),0,tilt);
  if(full){
   const tx=cx-Math.sin(tilt)*len*.5,ty=cy+Math.cos(tilt)*len*.5,
    bx=cx+Math.sin(tilt)*len*.5,by=cy-Math.cos(tilt)*len*.5;
   m.mat(M_WOOD).put(drum,'#c7a874',tx,ty,z,.9,.16,.9,0,0,tilt)
    .put(drum,'#b89765',bx,by,z,.9,.16,.9,0,0,tilt);
  }
  if(i%2===0||full){
   const side=i%2?1:-1,wx=cx+side*1.2,wy=8.2+(i%3)*1.05,wz=z+.25*side;
   m.mat(M_WOOD).put(shaft,tones[(i+2)%4],wx,wy,wz,.52,4.3+(full?.6:0),.52,0,0,side*(.95+.08*(i%2)));
   if(full&&i<3)m.mat(M_WOOD).put(shaft,'#8d6c49',wx+side*1.65,wy+1.35,wz+.12,.34,2.5,.34,0,0,-side*.55);
  }
 }
 m.mat(M_STRAW).put(ropeMid,'#c9a960',0,5.0,-7.28,7.9,3.1,5.4,PI/2,0,0)
  .put(ropeMid,'#b99650',0,8.1,-7.28,7.5,2.9,4.8,PI/2,0,0)
  .mat(M_STRAW).put(round,'#d2b063',2.95,5.0,-6.75,1.05,.95,1.05)
  .put(rect,'#c0a155',3.2,3.25,-6.55,.38,3.7,.38,0,0,-.24)
  .put(rect,'#a98b46',2.7,3.4,-6.45,.34,3.0,.34,0,0,.2);
 return m;
}

// 精致藤编背篓：收口篓身、横纵藤条编织纹、翻边篓口、花纹点缀与双肩带攀扣，近/中两档。
function fieldBasketCargo(detail,progress=1){
 const m=new Parts(),full=detail>=2,rows=full?12:8,R=4.9,
  bands=['#c8a665','#b8914f','#d7b877'],
  prof=t=>R*(.8+.2*sin(Math.min(1,t/.8)*PI*.5))*(t>.8?1-(t-.8)*.82:1),
  rowY=r=>1.2+(r+.5)/rows*9.4,rowZ=t=>(progress<1?0:-8.6)+t*.5;
 for(let r=0;r<Math.ceil(rows*progress);r++){
  const t=(r+.5)/rows,rad=prof(t),seg=9.4/rows;
  // 横编藤圈：逐圈收分，形成篓身外轮廓。
  m.mat(M_STRAW).put(drum,bands[r%3],0,rowY(r),rowZ(t),rad*2,seg+.14,rad*1.94);
  // 前后压条与左右纵筋节点，形成可见编织节理。
  m.mat(M_STRAW).put(shaft,r%2?'#e7cd92':'#93703a',0,rowY(r),rowZ(t)-rad*.97,rad*1.1,.5,.5,0,0,0)
   .put(shaft,r%2?'#93703a':'#e7cd92',0,rowY(r),rowZ(t)+rad*.97,rad*1.1,.5,.5,0,0,0)
   .put(shaft,r%2?'#d9bd80':'#a9833f',rad*.99,rowY(r),rowZ(t),.5,.56,rad*.88)
   .put(shaft,r%2?'#a9833f':'#d9bd80',-rad*.99,rowY(r),rowZ(t),.5,.56,rad*.88);
 }
 // 纵向藤筋贴随篓身收分，每根分上下两段以贴合曲线。
 const ribs=full?12:8;
 for(let i=0;i<ribs;i++){
  const a=i/ribs*PI*2;
  for(const [t0,len] of [[.02,.44],[.46,.4]]){
   const t=t0+len/2,rad=prof(t)*1.03;
   m.mat(M_STRAW).put(shaft,i%2?'#a9833f':'#dcc086',sin(a)*rad,rowY(0)+t*9.4,rowZ(t)+cos(a)*rad*.97,.34,len*9.8,.34,-(t-.5)*.7,a,0);
  }
 }
 // Thin, hollow lip. While weaving the staves remain visible above the last row.
 m.mat(M_WOOD).put(drum,'#7d5a33',0,.82,rowZ(0),R*1.56,.59,R*1.56)
 if(progress<1)return m
 m.mat(M_STRAW).put(ropeHi,'#e0c48a',0,10.8,rowZ(1),R*1.64,R*1.58,4.5,PI*.5)
  .put(drum,'#503822',0,10.71,rowZ(1),R*1.47,.14,R*1.42)
 if(full)for(let i=0;i<8;i++){
  const a=i/8*PI*2,rad=prof(.52)*1.02
  m.mat(M_STRAW).put(shaft,i%2?'#8d6a34':'#efd9a2',sin(a)*rad,6.0,rowZ(.52)+cos(a)*rad,.28,2.5,.28,.05,a,i%2?.55:-.55)
 }
 // 双肩带：自篓口沿背绕肩，带调节扣与余带；近景加厚。
 const sr=full?.42:.36;
 for(const s of [-1,1]){
  m.mat(M_LEATHER).put(rect,'#8a6038',s*3.1,8.6,-3.2,sr,13.6,sr,.14,s*1.35,.08)
   .put(rect,'#a07344',s*2.9,13.6,.4,sr*.96,7.4,sr*.96,.2,s*.6,.55)
   .put(rect,'#7a5530',s*2.6,8.2,3.1,sr*.94,8.4,sr*.94,-.24,s*.14,.32);
  m.mat(M_STRAW).put(rect,'#d9b65a',s*2.8,10.6,.6,.72,.55,.5,0,s*.4,0)
   .put(round,'#c9a24e',s*2.6,10.4,-3.4,.7,.6,.7);
  if(full)m.mat(M_LEATHER).put(rect,'#b08653',s*2.5,6.4,3.6,sr*.7,3.6,sr*.7,-.5,s*.3,.15);
 }
 return m;
}

const flat=mat4().makeRotationX(-PI*.5);

export function createCrowd(root,skins=null,preview=null){
 const dynamic=[],meshTris=[],surfaceTex=makeSurfaceTex();
 let hunters=null,mantle=null
 const hunterHair=hairTones.map(hex=>new T.Color(hex))
 const lit=patchPBR(new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,bumpMap:surfaceTex,bumpScale:.00042}));
 const iron=patchPBR(new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,bumpMap:surfaceTex,bumpScale:.00062}));
 // 远景粗模关闭逐片阴影投射（已有接地软阴影盘），显著降低 480 人阴影图开销。
 const litFar=patchPBR(new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,bumpMap:surfaceTex,bumpScale:.00032}));
 function triCount(g){return g.index?g.index.count/3:g.attributes.position.count/3}
 function batch(src,max=maxPop,material=lit,cast=undefined){
  const geo=src instanceof Parts?src.geometry():src;
  const m=new T.InstancedMesh(geo,material,max);
  if(material===lit||material===iron){m.castShadow=cast??true;m.receiveShadow=true}
  else if(material===litFar){m.castShadow=false;m.receiveShadow=true}
  m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  dynamic.push(m);meshTris.push(triCount(geo));root.add(m);return m;
 }
 function disc(inside,outside,color,alpha,front=false){
  const m=batch(inside?new T.RingGeometry(inside,outside,42):new T.CircleGeometry(outside,10),maxPop,new T.MeshBasicMaterial({color,opacity:alpha,transparent:true,side:T.DoubleSide,depthTest:true,depthWrite:false}));
  m.renderOrder=front?7:1;return m;
 }
 const drape=[],bodySet=[],lArm=[],rArm=[],heads=[],headsMid=[],hats=[],feet=batch(leg(),maxPop*2);
 const thigh=batch(new Parts().mat(M_CLOTH).rings('#443c30',[[-7.44,1.79,1.82],[-5,2.1,2.15],[-1.2,2.56,2.71],[.38,2.18,2.26]],8,.028),maxPop*2);
 const shin=batch(new Parts().mat(M_LEATHER).rings(boot,[[-7.2,1.46,1.52],[-5.7,1.52,1.69],[-2,1.97,2.15],[-1.55,2.06,2.26,0,'#634732'],[.46,1.81,1.84]],8),maxPop*2);
 const lower=batch(new Parts().mat(M_SKIN).rings(skin,[[-8.26,1.08,1.18],[-5.71,1.35,1.4],[-3.4,1.62,1.62,0,bark],[-.83,1.73,1.78,0,bark],[.24,1.51,1.5,0,skin]],8,0,PI,0,M_LEATHER).put(round,skin,0,-8,0,2.72,3.4,2.88,0,0,0,M_SKIN),maxPop*2);
 const tools=[0,1,2].map(j=>batch(implement(j),maxPop,iron));
 const pullLine=batch(new T.CylinderGeometry(.00049,.00049,1,6),maxPop*3,new T.MeshStandardMaterial({color:0xb69b66,roughness:.93}))
 pullLine.name='吊装牵引绳';pullLine.castShadow=pullLine.receiveShadow=true
 const guideL=new T.Vector3(),guideR=new T.Vector3(),ropeEnd=new T.Vector3(),ropeDir=new T.Vector3(),upAxis=new T.Vector3(0,1,0)
 const ropeTransform=new T.Matrix4(),ropeQ=new T.Quaternion(),ropeMidPoint=new T.Vector3(),ropeScale=new T.Vector3()
 function ropeSegment(u,v){
  const len=ropeDir.subVectors(v,u).length()
  if(len<.00005)return
  ropeQ.setFromUnitVectors(upAxis,ropeDir.normalize())
  stamp(pullLine,ropeTransform.compose(ropeMidPoint.addVectors(u,v).multiplyScalar(.5),ropeQ,ropeScale.set(1,len,1)))
 }
 const toolsMid=[0,1,2].map(j=>batch(midTool(j),maxPop,iron));
 const plates=batch(tray(),maxPop,iron),platesMid=batch(trayMid(),maxPop,iron);
 // Real 3D soft-Fresnel offering flames (tiny candle scale) & rising translucent amber incense smoke wisps.
 const incense=batch(flameGeo(),maxPop*4,makeFlameMat());
 incense.renderOrder=3;incense.setColorAt(0,new T.Color(1,1,1));
 const halo=batch(smokeGeo(),maxPop*2,makeSmokeMat());
 halo.renderOrder=2;halo.setColorAt(0,new T.Color(1,1,1));
 // Flattened organic wood-chip / grain-chaff / stone-dust flecks during work.
 const flecks=batch(new T.BoxGeometry(1,.42,1.35),maxPop*3,new T.MeshBasicMaterial({color:0xffffff}));
 const fleckPalette=['#c49e52','#8b5d38','#b4a993'].map(c=>new T.Color(c));
 const fromPlate=new T.Vector3(),toAltar=coord(...sites[3],1.158),spark=new T.Vector3(),fxTint=new T.Color();
 // Strapped woven hemp sack / timber cargo bundle.
 const cargo=new Parts().mat(M_CLOTH).rings('#765536',[[-2,4.2,3.2,-6.56],[2,5.46,4.02,-7.2],[10.8,7.02,5,-8.4]],10,.06);
 for(let k=0;k<4;k++){
  const y=k*3.05+1.47,w=5.58+k*.62,d=4.2+k*.35,z=-7.19-k*.43;
  cargo.mat(M_LEATHER).rings('#9d7846',[[y,w,d,z],[y+.74,w+.12,d+.11,z]],10,.04,PI,0,M_LEATHER,0);
 }
 const bundles=batch(cargo),bundlesMid=batch(midCargo());
 // Cache only the mesh and detail level a visible worker actually uses.
 const fieldMeshes=new Map()
 const leather={Parts,g:{rect,round,drum,shaft,gem,ropeHi,ropeMid},mat:{M_LEATHER,M_WOOD,M_STRAW,M_CLOTH,M_PAINT}}
 function fieldMesh(kind,mid){
  const key=mid?kind+'-mid':kind
  if(fieldMeshes.has(key))return fieldMeshes.get(key)
  const detail=mid?1:2
  const model=kind==='wood'?fieldWoodCargo(detail):kind==='herbs'?fieldHerbCargo(detail):
   kind==='berries'?fieldBerryCargo(detail):kind==='basket'?fieldBasketCargo(detail):
   kind.startsWith('weave')?fieldBasketCargo(detail,Number(kind.slice(5))/9):
   buildSatchel(leather,!mid,kind)
  const mesh=batch(model,6,lit)
  mesh.name='field-cargo-'+key
  mesh.count=0
  fieldMeshes.set(key,mesh)
  return mesh
 }
 // 史前岛民（t.society 且 t.level<2）原始材质工具与藤篓：首次启用时惰性创建，旧存档/高级时代零额外开销。
 let earlyTools=null,earlyToolsMid=null,earlyCargo=null,earlyCargoMid=null,
  earlyDrapes=null,earlyBodies=null,earlyHats=null,earlyArms=null,
  earlyMidBodies=null,earlyMidArms=null,earlyFarMeshes=null,
  earlyShields=null,earlyShieldsMid=null,earlyWeapons=null,earlyWeaponsMid=null;
 const earlyCtx={Parts,g:{rect,round,drum,shaft,gem,ropeHi,ropeMid},
  M:{M_WOOD,M_STRAW,M_LEATHER,M_CLAY,M_STONE,M_STEEL,M_BRONZE,M_PAINT,M_SKIN,M_HAIR,M_CLOTH,M_EMBER,M_TILE}};
 function ensureEarlyAssets(){
  if(earlyDrapes)return;
  earlyTools=[0,1,2].map(j=>batch(buildEarlyTool(j,false,earlyCtx),maxPop,iron));
  earlyToolsMid=[0,1,2].map(j=>batch(buildEarlyTool(j,true,earlyCtx),maxPop,iron));
  earlyCargo=batch(buildEarlyCargo(false,earlyCtx),maxPop,lit);
  earlyCargoMid=batch(buildEarlyCargo(true,earlyCtx),maxPop,lit);
  // 早期廉价居民衣饰与去金属装备：仅在早期文明首次绘制时创建，Tripo 骨骼动作保持原样。
  earlyDrapes=[];earlyBodies=[];earlyHats=[];earlyArms=[];
  earlyMidBodies=[];earlyMidArms=[];earlyFarMeshes=[];
  for(let j=0;j<6;j++){
   earlyDrapes.push(batch(skirts(j,true)));earlyBodies.push(batch(body(j,true)));
   earlyHats.push(batch(hat(j,true)));earlyArms.push(batch(arm(j,true),maxPop*2));
   earlyMidBodies.push(batch(midBody(j,true)));earlyMidArms.push(batch(midArm(j,true),maxPop*2));
   earlyFarMeshes.push(batch(farFigure(j,true),maxPop,litFar));
  }
  earlyShields=batch(shield(true),maxPop,iron);earlyShieldsMid=batch(midShield(true),maxPop,iron);
  earlyWeapons=[0,1,2].map(n=>batch(spear(n,true),maxPop,iron));
  earlyWeaponsMid=[0,1,2].map(n=>batch(midSpear(n,true),maxPop,iron));
  for(const b of [earlyTools,earlyToolsMid,earlyCargo,earlyCargoMid,earlyDrapes,earlyBodies,earlyHats,earlyArms,earlyMidBodies,earlyMidArms,earlyFarMeshes,earlyShields,earlyShieldsMid,earlyWeapons,earlyWeaponsMid].flat()){b.count=0;b.visible=false}
 }
 // A tool belongs to one of three errand slots or the independent
 // foraging trip. Keep at most one near and one mid mesh per slot.
 const toolSlots=Array.from({length:4},()=>({})),toolOffset=new T.Matrix4()
 function customMesh(t,p,d,mid,mode){
  const slot=toolSlots[p.outing?3:t.errands.active.indexOf(p.errand)]
  const key=mid?'mid':'near'
  let mesh=slot[key]
  const stage=mode==='work'?Math.min(8,2+Math.floor(p.errand.progress*7)):8
  if(mesh&&mesh.userData.design===d&&mesh.userData.mode===mode&&mesh.userData.stage===stage)return mesh
  const model=buildInvention(leather,d,!mid,mode,stage)
  if(!mesh){
   mesh=slot[key]=batch(model,1,lit,!mid)
   mesh.count=0;mesh.name='invention-'+key
  }else{
   const geo=model.geometry()
   mesh.geometry.dispose();mesh.geometry=geo
   meshTris[dynamic.indexOf(mesh)]=triCount(geo)
  }
  mesh.userData.design=d;mesh.userData.mode=mode;mesh.userData.stage=stage
  return mesh
 }
 function carryMesh(t,p,mid,hip,fallback){
  const q=p.errand,id=q?.toolId||(p.outing&&t.field.task?.toolId)
  const design=q?.cargo==='invent'?q.idea.design:q?.cargo==='join'?q.recipe.design:getTool(t,id)?.design??(q||t.field?.task)?.rig?.design
  if(design){
   const [bottom,belly,rim,h]=design.profile
   const width=Math.max(bottom,belly,rim)
   toolOffset.makeTranslation(0,4-h*.5,-4.7-width*.5)
   stamp(customMesh(t,p,design,mid,'carry'),neck.multiplyMatrices(hip,toolOffset))
   return
  }
  const kind=fieldOuting(t,p)
  stamp(kind?fieldMesh(kind==='reed'?'herbs':kind,mid):fallback,hip)
 }
 // 旧石器时代（t.society && t.level===0，任意 dawn）：真正原始人装束与工具，独立于新石器早期资产。
 let paleoReady=false,paleoDrapes=null,paleoBodies=null,paleoHairs=null,paleoHeads=null,paleoArms=null,
  paleoMidBodies=null,paleoMidArms=null,paleoFarMeshes=null,
  paleoToolsLow=null,paleoToolsHigh=null,paleoToolsLowMid=null,paleoToolsHighMid=null,
  paleoWeaponsLow=null,paleoWeaponsHigh=null,paleoWeaponsLowMid=null,paleoWeaponsHighMid=null,
  paleoShields=null,paleoShieldsMid=null,paleoCargo=null,paleoCargoMid=null,
  paleoDrillStick=null,paleoDrillBase=null,paleoBranch=null,paleoRawCore=null,
  paleoLegOrig=null,paleoLegGeos=null;
 function ensurePaleoAssets(){
  if(paleoReady)return;paleoReady=true;
  paleoDrapes=[];paleoBodies=[];paleoHairs=[];paleoArms=[];
  paleoMidBodies=[];paleoMidArms=[];paleoFarMeshes=[];paleoHeads=[];
  for(let j=0;j<6;j++){
   paleoDrapes.push(batch(buildPaleoDrape(j,earlyCtx)));
   paleoBodies.push(batch(buildPaleoBody(j,earlyCtx)));
   paleoHairs.push(batch(buildPaleoHair(j,earlyCtx)));
   paleoArms.push(batch(buildPaleoArm(j,earlyCtx),maxPop*2));
   paleoMidBodies.push(batch(buildPaleoMidBody(j,earlyCtx)));
   paleoMidArms.push(batch(buildPaleoMidArm(j,earlyCtx),maxPop*2));
   paleoFarMeshes.push(batch(buildPaleoFarFigure(j,earlyCtx,3),maxPop,litFar));
  }
  // 远景按 dawn 分套：dawn<2 不烘焙工具，dawn=2 只有原石，dawn=3 才出现有柄石器。
  paleoFarMeshes=[];
  for(let d=0;d<4;d++){
   const row=[];
   for(let j=0;j<6;j++)row.push(batch(buildPaleoFarFigure(j,earlyCtx,d),maxPop,litFar));
   paleoFarMeshes.push(row);
  }
  for(let v=0;v<5;v++)paleoHeads.push(batch(face(v,true),maxPop));
  paleoToolsLow=[0,1,2].map(j=>batch(buildPaleoTool(j,false,0,earlyCtx),maxPop,iron));
  paleoToolsHigh=[0,1,2].map(j=>batch(buildPaleoTool(j,false,2,earlyCtx),maxPop,iron));
  paleoToolsLowMid=[0,1,2].map(j=>batch(buildPaleoTool(j,true,0,earlyCtx),maxPop,iron));
  paleoToolsHighMid=[0,1,2].map(j=>batch(buildPaleoTool(j,true,2,earlyCtx),maxPop,iron));
  paleoWeaponsLow=[0,1,2].map(()=>batch(buildPaleoSpear(0,false,0,earlyCtx),maxPop,iron));
  paleoWeaponsHigh=[0,1,2].map(n=>batch(buildPaleoSpear(n,false,3,earlyCtx),maxPop,iron));
  paleoWeaponsLowMid=[0,1,2].map(()=>batch(buildPaleoSpear(0,true,0,earlyCtx),maxPop,iron));
  paleoWeaponsHighMid=[0,1,2].map(n=>batch(buildPaleoSpear(n,true,3,earlyCtx),maxPop,iron));
  paleoShields=batch(buildPaleoShield(false,earlyCtx),maxPop,iron);
  paleoShieldsMid=batch(buildPaleoShield(true,earlyCtx),maxPop,iron);
  paleoCargo=batch(buildPaleoCargo(false,earlyCtx),maxPop,lit);
  paleoCargoMid=batch(buildPaleoCargo(true,earlyCtx),maxPop,lit);
  paleoDrillStick=batch(buildPaleoDrillStick(earlyCtx),maxPop,lit);
  paleoDrillBase=batch(buildPaleoDrillBase(earlyCtx),maxPop,lit);
  paleoBranch=batch(buildPaleoBranch(earlyCtx),maxPop,lit);
  paleoRawCore=batch(buildPaleoRawCore(earlyCtx),maxPop,lit);
  paleoLegGeos=[buildPaleoFeet(earlyCtx).geometry(),buildPaleoThigh(0,earlyCtx).geometry(),buildPaleoShin(0,earlyCtx).geometry(),buildPaleoLower(earlyCtx).geometry(),buildPaleoMidLeg(0,earlyCtx).geometry()];
  for(const b of [paleoDrapes,paleoBodies,paleoHairs,paleoHeads,paleoArms,paleoMidBodies,paleoMidArms,paleoFarMeshes,paleoToolsLow,paleoToolsHigh,paleoToolsLowMid,paleoToolsHighMid,paleoWeaponsLow,paleoWeaponsHigh,paleoWeaponsLowMid,paleoWeaponsHighMid,paleoShields,paleoShieldsMid,paleoCargo,paleoCargoMid,paleoDrillStick,paleoDrillBase,paleoBranch,paleoRawCore].flat(Infinity)){b.count=0;b.visible=false}
 }
 function swapPaleoLegs(on){
  if(!paleoReady)return;
  const meshes=[feet,thigh,shin,lower,midLegs];
  if(!paleoLegOrig)paleoLegOrig=meshes.map(m=>m.geometry);
  const geos=on?paleoLegGeos:paleoLegOrig;
  for(let k=0;k<meshes.length;k++){
   const mesh=meshes[k],geo=geos[k];
   if(mesh.geometry!==geo){mesh.geometry=geo;const di=dynamic.indexOf(mesh);if(di>=0)meshTris[di]=triCount(geo);}
  }
 }
 const logsFull=batch(logCargo(2,false),maxPop,lit),logsMid=batch(logCargo(1,false),maxPop,lit),logsFar=batch(logCargo(0,true),maxPop,lit);
 const stoneFull=batch(stoneCargo(2,false),maxPop,lit),stoneMid=batch(stoneCargo(1,false),maxPop,lit),stoneFar=batch(stoneCargo(0,true),maxPop,lit);
 const tileFull=batch(tileCargo(2,false),maxPop,lit),tileMid=batch(tileCargo(1,false),maxPop,lit),tileFar=batch(tileCargo(0,true),maxPop,lit);
 const bronzeFull=batch(bronzeCargo(2,false),maxPop,lit),bronzeMid=batch(bronzeCargo(1,false),maxPop,lit),bronzeFar=batch(bronzeCargo(0,true),maxPop,lit);
 const haulMeshes={timber:[logsFull,logsMid,logsFar],stone:[stoneFull,stoneMid,stoneFar],tile:[tileFull,tileMid,tileFar],bronze:[bronzeFull,bronzeMid,bronzeFar]};
 // 量测各档料包包围盒，用于取/放时让料包底边准确贴地、双手随料包移动而不穿模。
 const haulMeta={};
 for(const k of ['timber','stone','tile','bronze']){
  haulMeta[k]=haulMeshes[k].map(m=>{
   const g=m.geometry;
   if(!g.boundingBox)g.computeBoundingBox();
   const bb=g.boundingBox;
   return {cx:(bb.min.x+bb.max.x)*.5,cy:(bb.min.y+bb.max.y)*.5,cz:(bb.min.z+bb.max.z)*.5,halfH:(bb.max.y-bb.min.y)*.5};
  });
 }
 // 落地中心（人物脚底局部空间）与抓握点（相对料包围盒中心，分负重/落地两套）。
 const haulGround={timber:{x:9,z:9.5},stone:{x:0,z:11},tile:{x:0,z:10.6},bronze:{x:0,z:10.6}};
 const haulGrip={
  timber:{carryR:[1.05,-3.04,10.15],carryL:[-3.1,-.8,11],groundR:[2.78,1.3,2.1],groundL:[-2.95,1.25,4.6]},
  stone:{carryR:[6.47,-3.18,.5],carryL:[-6.47,-3.18,.5],groundR:[6.7,1,.2],groundL:[-6.7,1,.2]},
  tile:{carryR:[8.08,-1.7,.45],carryL:[-8.08,-1.7,.45],groundR:[8.6,1.8,.4],groundL:[-8.6,1.8,.4]},
  bronze:{carryR:[7.85,-5.7,.4],carryL:[-7.85,-5.7,.4],groundR:[9.3,.5,.4],groundL:[-9.3,.5,.4]}
 };
 // 三层 LOD 网格：0=完整近景，1=中模活动关节，2=远景成人剪影（覆盖全部 6 种职业含护卫）。
 const midBodies=[],midArms=[],farMeshes=[];
 const midLegs=batch(midLeg(),maxPop*2);
 for(let j=0;j<6;j++){
  drape.push(batch(skirts(j)));bodySet.push(batch(body(j)));
  if(j<5){heads.push(batch(face(j)));headsMid.push(batch(headMid(j)))}
  hats.push(batch(hat(j)));
  const arms=batch(arm(j),maxPop*2);lArm.push(arms);rArm.push(arms);
  midBodies.push(batch(midBody(j)));
  midArms.push(batch(midArm(j),maxPop*2));
  farMeshes.push(batch(farFigure(j),maxPop,litFar));
 }
 const shields=batch(shield(),maxPop,iron),shieldsMid=batch(midShield(),maxPop,iron);
 const weapons=[0,1,2].map(n=>batch(spear(n),maxPop,iron)),weaponsMid=[0,1,2].map(n=>batch(midSpear(n),maxPop,iron));
 const glint=batch(sparkGeo(),maxPop,makeGlintMat());glint.renderOrder=4;
 const shadow=disc(0,11,'#1c1e1a',.30),core=disc(13,15,'#3f2b14',.54,true),sel=disc(13.7,15.3,'#f0c478',.93,true),hover=disc(16,17.4,'#9ec4c9',.93,true);
 const arrow=batch(new T.ConeGeometry(.004,.008,4).rotateX(PI),maxPop,new T.MeshBasicMaterial({color:0xf2d592,depthTest:false,depthWrite:false,transparent:true}));
 arrow.renderOrder=8;
 const base=mat4(),hip=mat4(),neck=mat4(),bone=mat4(),scratch=mat4(),cargoM=mat4(),cargoTmp=mat4(),scale=new T.Vector3(),orient=mat4(),point=new T.Vector3(),euler=new T.Euler();
 const people=[],angles=[],positions=[],pointers=[];
 // 预分配类型化数组用于运动学状态、步伐相位与三层 LOD 分层，杜绝逐帧 GC。
 const prevSimX=new Float32Array(maxPop),prevSimY=new Float32Array(maxPop),hasPrevPos=new Uint8Array(maxPop);
 const gaitPhase=new Float32Array(maxPop),gaitWeight=new Float32Array(maxPop),moveSpeed=new Float32Array(maxPop);
 const moveHeading=new Float32Array(maxPop),hasHeading=new Uint8Array(maxPop);
 const headValid=new Uint8Array(maxPop),lodTier=new Uint8Array(maxPop),finalLod=new Uint8Array(maxPop);
 const visList=new Int32Array(maxPop),lodScore=new Float32Array(maxPop),candFull=new Int32Array(maxPop),candMid=new Int32Array(maxPop),idToIdx=new Int32Array(maxPop);
 let fcZ=0,fcY=0,fcP=0;
 const crowdStats={total:0,visible:0,full:0,mid:0,far:0,culled:0,mobileLOD:false,tris:0};
 let lastAccepted=null,cheerAt=-10000,previousTime=-1,previousTribe=null,poseTime=0,cheerPoseAt=-10000;
 let frameMs=16.7;
 // Segment transforms follow the posed joints in the actor's tangent plane.
 // The foot sole stays on the terrain even during the deepest part of a bow.
 const dir=new T.Vector3(),hinge=new T.Quaternion(),down=new T.Vector3(0,-1,0);
 function link(mesh,x,y,z,X,Y,Z,length=8){
  dir.set(X-x,Y-y,Z-z);
  const len=dir.length();
  hinge.setFromUnitVectors(down,dir.multiplyScalar(1/Math.max(.00001,len)));
  scratch.makeRotationFromQuaternion(hinge).setPosition(x,y,z).scale(scale.set(1,len/length,1));
  stamp(mesh,neck.multiplyMatrices(base,scratch));
 }
 let xr=false;
 const north=new T.Vector3(),east=new T.Vector3(),forward=new T.Vector3();
 function standing(m,x,y,h){
  east.set(cos(x),0,-sin(x));north.set(sin(x)*cos(y),sin(y),cos(x)*cos(y));
  forward.crossVectors(east,north);
  return m.makeBasis(east,north,forward).setPosition(north.multiplyScalar(h));
 }
 // 零分配投影防重叠（仅影响视觉分布，不改仿真坐标）。
 const offsets=[-129,-128,-127,-1,0,1,127,128,129],buckets=new Int32Array(128*128),next=new Int32Array(maxPop);
 function arrange(t,density){
  for(let idx=0;idx<t.people.length;idx++){
   const p=t.people[idx],i=p.i;if(i<0||i>=maxPop)continue;
   const a=people[i]||(people[i]={});a.x0=p.x;a.y0=p.y;a.k=Math.max(.56,cos(p.y));
   // 人口迁出或离世后绘制槽位会重排。外貌跟终身编号走，动作缓存不能交给下一人。
   const id=p.life?.line?p.life.id:null;
   if(a.ownerId!==id){
    const serial=id?Number(id.slice(1)):NaN;
    a.ownerId=id;
    a.lookSeed=Number.isInteger(serial)&&serial>=0?serial+(id[0]==='C'?817:0):i;
    hasPrevPos[i]=headValid[i]=0;lodTier[i]=2;angles[i]=undefined;
   }
  }
  const gap=.041*density;
  for(let n=0;n<(xr?2:3);n++){
   buckets.fill(-1);
   for(let idx=0;idx<t.people.length;idx++){
    const p=t.people[idx],i=p.i;if(i<0||i>=maxPop)continue;
    const a=people[i],ix=clamp(64+Math.floor(a.x0/.085),1,126),iy=clamp(64+Math.floor(a.y0/.052),1,126),key=ix+iy*128;
    for(const d of offsets){
     for(let id=buckets[key+d];id!==-1;id=next[id]){
      const b=people[id],x=(a.x0-b.x0)*a.k,y=(a.y0-b.y0)*.89,l=x*x+y*y;
      if(l>=gap*gap||l<1e-10)continue;
      const k=.43*(gap/Math.sqrt(l)-1),dx=k*x/a.k,dy=k*y/.89;
      a.x0+=dx;a.y0+=dy;b.x0-=dx;b.y0-=dy;
     }
    }
    next[i]=buckets[key];buckets[key]=i;
   }
  }
 }
 let shade=tints[0];
 function stamp(mesh,m){
  const idx=mesh.count;
  if(idx>=mesh.instanceMatrix.count)return false;
  if(mesh.material===lit||mesh.material===litFar)mesh.setColorAt(idx,shade);
  mesh.setMatrixAt(idx,m);mesh.count=idx+1;return true;
 }
 function stampTint(mesh,m,tint){
  const idx=mesh.count;
  if(idx>=mesh.instanceMatrix.count)return false;
  mesh.setColorAt(idx,tint);mesh.setMatrixAt(idx,m);mesh.count=idx+1;return true;
 }
 function resetTribe(t){
  poseTime=t.time;lastAccepted=t.accepted;cheerAt=-10000;cheerPoseAt=-10000;previousTribe=t;
  angles.length=0;hasPrevPos.fill(0);gaitPhase.fill(0);gaitWeight.fill(0);
  moveSpeed.fill(0);hasHeading.fill(0);headValid.fill(0);lodTier.fill(2);
 }
 // 零分配原位排序（按 LOD 优先级降序），仅在候选人数超过预算上限时调用。
 function sortDesc(arr,count){
  for(let i=1;i<count;i++){
   const id=arr[i],sc=lodScore[id];let j=i-1;
   while(j>=0&&lodScore[arr[j]]<sc){arr[j+1]=arr[j];j--}
   arr[j+1]=id;
  }
 }
 // 支撑期定速蹬地、摆动期光滑抬腿的步态曲线（零分配写入 fcZ/fcY/fcP，消除鞋底正弦漂移）。
 function footCycle(u,stride,lift){
  const w=((u%(PI*2))+PI*2)%(PI*2)/(PI*2);
  if(w<.56){
   // 支撑期：鞋底紧贴地面匀速后移
   const s=w/.56;
   fcZ=stride*(1-2*s);fcY=0;fcP=-.18+.36*s;
   return;
  }
  // 摆动期：平滑抬起前摆并轻落脚跟
  const sw=(w-.56)/.44,se=sw*sw*(3-2*sw);
  fcZ=stride*(-1+2*se);fcY=sin(sw*PI)*lift;fcP=.18-.38*se;
 }
 function project(t,cx,cy,pixel){
  xr=false;
  if(previousTribe!==t)resetTribe(t);
  const count=Math.min(t.people.length,maxPop);
  const density=clamp(1.05-.00115*Math.max(0,t.count-100),.66,1.05);
  const ratio=clamp(430/pixel,.93,1.12);
  people.length=count;arrange(t,density);
  for(let idx=0;idx<count;idx++){
   const p=t.people[idx],i=p.i;if(i<0||i>=maxPop)continue;
   const size=.001*density*ratio*(.975+.05*sin(people[i].lookSeed*1.791));
   const a=people[i]||(people[i]={});
   // 内联球面坐标计算，避免 coord() 每帧分配 480 个 Vector3。
   const x0=a.x0,y0=a.y0,sy=sin(y0),cy0=cos(y0);
   const q=point.set(sin(x0)*cy0,sy,cos(x0)*cy0).applyQuaternion(root.quaternion);
   a.z=q.z;a.size=size;a.px=55*size*pixel;
   a.fx=cx+q.x*pixel*1.0106;a.fy=cy-q.y*pixel*1.0106;
   if(headValid[i]&&a.headOffset)q.multiplyScalar(1.0106).add(spark.copy(a.headOffset).applyQuaternion(root.quaternion).multiplyScalar(size));
   else q.multiplyScalar(1.0106+size*49.7);
   a.x=cx+q.x*pixel;a.y=cy-q.y*pixel;
  }
  return people;
 }
 // One projection for both eyes. Head centres and controller rays use the same local space.
 // The globe may be arbitrarily transformed by a two-handed grab.
 function projectXR(t,localEye,detail=1){
  xr=true;
  if(previousTribe!==t)resetTribe(t);
  const count=Math.min(t.people.length,maxPop),density=clamp(1.05-.00115*Math.max(0,count-100),.66,1.05);
  const ratio=clamp(1.035-.095*(detail-1),.93,1.09);
  const eyeDistance=Math.max(1.018,localEye.length());
  people.length=count;pointers.length=count;arrange(t,density);
  for(let idx=0;idx<count;idx++){
   const p=t.people[idx],i=p.i;if(i<0||i>=maxPop)continue;
   const a=people[i],x=a.x0,y=a.y0,cx=cos(x),sx=sin(x),cy=cos(y),sy=sin(y);
   const radial=point.set(sx*cy,sy,cx*cy),plane=radial.dot(localEye);
   a.size=.001*density*ratio*(.975+.05*sin(people[i].lookSeed*1.791));
   // Keep the grazing silhouette in the render. Exclude the hidden hemisphere from ray picking.
   const d2=Math.max(.001,eyeDistance*eyeDistance+1-2*plane),dist=Math.sqrt(d2);
   a.z=(plane-1.009)/dist;
   a.px=(55*a.size/dist)*1145;
   if(plane>1.006){
    const centre=positions[i]||(positions[i]=new T.Vector3());
    pointers[i]=headValid[i]&&a.headOffset?centre.copy(radial).multiplyScalar(1.0106).addScaledVector(a.headOffset,a.size):centre.copy(radial).multiplyScalar(1.0106+a.size*49.7);
   }else pointers[i]=null;
   a.eyeYaw=Math.atan2(cx*localEye.x-sx*localEye.z,
        sx*sy*localEye.x-cy*localEye.y+cx*sy*localEye.z);
   a.eyeBlend=clamp((1-a.z)*1.8,0,.83);
   // 保留兼容的 low 标记（结合像素高度、距离与迟滞防抖）。
   const score=detail*(eyeDistance-1)/dist;
   const threshold=(count>150?1.62:1.04)+(a.low?0:-.13);
   a.low=score<threshold||a.z<.1||a.px<26;
  }
  return pointers;
 }
 function draw(t,selected,hoverId,clock,dt){
  for(const b of dynamic)b.count=0;
  const paleo=!!(t&&t.society&&t.level===0);
  const early=!!(t&&t.society&&t.level<2);
  if(paleo)ensurePaleoAssets();
  else if(early)ensureEarlyAssets();
  if(early&&!hunters&&skins?.hunters){
   mantle=batch(skins.mantle.geo,maxPop,skins.mantle.material);mantle.count=0;mantle.castShadow=mantle.receiveShadow=true
   hunters=skins.hunters.map(({geo,material})=>{
    const m=batch(geo,maxPop,material);m.count=0;m.setColorAt(0,hunterHair[0]);m.castShadow=true;m.receiveShadow=true;return m
   })
  }
  const dawn=paleo?clamp(Math.floor(Number(t.society.dawn)||0),0,3):3;
  // 钻木进度只用于无火阶段冒木屑/细烟，不改模拟。
  const paleoProgress=paleo?(dawn===0?clamp((t.build||0)/8,0,1):dawn===1?clamp(((t.build||0)-8)/16,0,1):dawn===2?clamp(((t.build||0)-24)/16,0,1):1):0;
  swapPaleoLegs(paleo);
  const tt=t.time;
  if(previousTribe!==t||tt<previousTime)resetTribe(t);
  const simDt=tt-previousTime,paused=simDt<=1e-8;
  const frameDt=clamp(dt??.016,0,.1);
  // 暂停期间 poseTime、步态相位与转向角完全冻结，杜绝原地奔跑与瞬移。
  const poseDt=paused?0:Math.min(simDt,Math.max(.06,1.35*frameDt));
  poseTime+=poseDt;
  previousTime=tt;
  if(t.accepted>lastAccepted){cheerAt=clock;cheerPoseAt=poseTime}
  lastAccepted=t.accepted;
  const celebrate=poseTime-cheerPoseAt;
  const mobile=!!root.userData.mobileLOD;
  const cullZ=xr?-.22:-.20;
  const selCount=selected?selected.size:0;
  const count=Math.min(t.people.length,maxPop);
  // 分层预算：根据总人口、跳跃/高速与帧耗自适应收缩近/中模上限，跟随与聚焦优先保留。
  const renderMs=clamp((dt??.016)*1000,4,100);
  frameMs+=(renderMs-frameMs)*.08;
  const tl=t.timeline||null;
  const tlSpeed=Number(tl?.speed)||0,tlActual=Number(tl?.actual)||0;
  const jumping=!!tl?.jumping;
  const fast=tlSpeed>=10||tlActual>=8;
  const totalPop=count+(t.family?.children?.length||0);
  let pressure=0;
  if(jumping)pressure+=.35;
  if(tlSpeed>=100||tlActual>=80)pressure+=.35;
  else if(fast)pressure+=.18;
  if(totalPop>=360)pressure+=.25;
  else if(totalPop>=260)pressure+=.14;
  else if(totalPop>=180)pressure+=.07;
  if(frameMs>20)pressure+=clamp((frameMs-19)/26,0,1)*.45;
  else if(frameMs>17.5)pressure+=.08;
  pressure=clamp(pressure,0,1);
  const lodScale=1-pressure*.72;
  const fullCap=Math.max(mobile||xr?10:xr?16:22,Math.round((xr?(mobile?36:68):(mobile?64:116))*lodScale));
  const midCap=Math.max(36,Math.round((xr?(mobile?104:168):(mobile?160:248))*(1-pressure*.68)));
  const fullPxEnter=(xr?(mobile?54:46):(mobile?46:42))+pressure*16;
  const fullPxExit=fullPxEnter-6;
  const midPxEnter=(xr?(mobile?27:23):(mobile?21:17.5))+pressure*10;
  const midPxExit=midPxEnter-3.5;

  let visCount=0,fullCandCount=0,midCandCount=0,culledCount=0;
  for(let idx=0;idx<count;idx++){
   const p=t.people[idx],i=p.i;if(i<0||i>=maxPop)continue;
   idToIdx[i]=idx;
   const pt=people[i];
   if(!pt||pt.z<cullZ){culledCount++;continue}
   // Leave margin for poles, tools and long cast shadows. A controller sees both eyes,
   // so this desktop-only rejection must never be based on one eye's frustum.
   const followed=!xr&&root.userData.followId===i
   let screenPriority=0
   if(skins&&!xr&&!preview&&typeof innerWidth!=='undefined'){
    const dx=Math.abs(pt.x-innerWidth*.5),dy=Math.abs((pt.fy+pt.y)*.5-innerHeight*.5)
    const margin=Math.max(130,pt.px*2.35)
    if(!followed&&(dx>innerWidth*.5+margin||dy>innerHeight*.5+margin)){culledCount++;continue}
    screenPriority=140-210*Math.max(dx/innerWidth,dy/innerHeight)
   }
   const size=pt.size,guard=!!p.defending&&!p.buildId,j=guard?5:p.errand?.job>=0&&p.errand.job<5?p.errand.job:p.job>=0&&p.job<5?p.job:4;
   const stagger=!!(p.stagger>0);
   const since=celebrate-.066*(i%4),cheer=guard||stagger?0:ease(0,.29,since)*(1-ease(1.38,1.95,since));
   const praying=j===3&&!p.walk&&!p.carry&&!cheer&&!stagger&&(!paleo||dawn>=3);
   const isSel=selCount>0&&selected.has(i),isHover=i===hoverId;
   // 更新真实球面位移、步态启停包络与步频相位（按实际位移驱动防滑步）。
   if(!hasPrevPos[i]){
    prevSimX[i]=p.x;prevSimY[i]=p.y;hasPrevPos[i]=1;
    gaitPhase[i]=p.home||0;gaitWeight[i]=p.walk&&!cheer&&!stagger?1:0;
    moveSpeed[i]=0;hasHeading[i]=0;
   }else if(!paused){
    const cosLat=Math.max(.35,cos(p.y));
    const dLon=Math.atan2(sin(p.x-prevSimX[i]),cos(p.x-prevSimX[i]))*cosLat;
    const dLat=p.y-prevSimY[i];
    const dist=Math.hypot(dLon,dLat);
    prevSimX[i]=p.x;prevSimY[i]=p.y;
    const teleport=dist>.25;
    if(!teleport){
     const spd=dist/Math.max(1e-4,simDt);
     moveSpeed[i]+=(spd-moveSpeed[i])*(1-Math.exp(-poseDt*10));
     if(dist>.0004){moveHeading[i]=Math.atan2(dLon,-dLat);hasHeading[i]=1}
     const wantMove=!cheer&&!stagger&&p.walk;
     if(wantMove)gaitWeight[i]+=(1-gaitWeight[i])*(1-Math.exp(-poseDt*10.5));
     else{gaitWeight[i]*=Math.exp(-poseDt*8.5);if(gaitWeight[i]<.002)gaitWeight[i]=0}
     if(dist>1e-5&&gaitWeight[i]>.01){
      const strideSpan=Math.max(.018,29*size);
      gaitPhase[i]+=Math.min(poseDt*15.5,(dist/strideSpan)*PI*.88);
     }
    }else{
     moveSpeed[i]=0;gaitWeight[i]=p.walk&&!cheer&&!stagger?1:0;
    }
   }
   // 平滑转向（角速度限幅 + 暂停冻结，防止 180° 瞬移）。
   const walkingNow=gaitWeight[i]>.18&&!cheer&&!stagger;
   let look=walkingNow?(hasHeading[i]?moveHeading[i]:p.ang):sin(i*1.067)*1.48-.12+.21*sin(poseTime*.92+p.home);
   if(guard&&Number.isFinite(p.targetX)&&Number.isFinite(p.targetY)){
    look=Math.atan2((p.targetX-p.x)*cos(p.y),p.y-p.targetY);
   }else if(p.buildId&&(p.partRole==='unloading'||p.partRole==='pickup'||p.partRole==='placing')){
    const pr=t.projects?.find(q=>q.id===p.buildId),part=pr?.parts?.[p.siteIndex]
    if(part&&p.partRole==='placing'&&Number.isFinite(p.ang))look=p.ang
    else if(part){
     const pad=p.partRole==='unloading'&&p.siteLeg==='transfer'?part.drop:part.stock
     if(pad){
      const vx=(pr.x-pt.x0)*cos(pr.y)+pad[0],vz=pt.y0-pr.y+rackZ(pad[2])
      look=Math.atan2(vx,vz)-(p.haulKind==='timber'?.76:0)
     }
    }
   }else if(praying||cheer){
    const delta=sites[3][0]-p.x,lat=sites[3][1];
    look=Math.atan2(sin(delta)*cos(lat),sin(p.y)*cos(lat)*cos(delta)-cos(p.y)*sin(lat));
   }else if(xr&&!walkingNow)look+=pt.eyeBlend*Math.atan2(sin(pt.eyeYaw-look),cos(pt.eyeYaw-look));
   let a=angles[i];
   if(a===undefined)a=look;
   else if(!paused){
    const da=Math.atan2(sin(look-a),cos(look-a));
    const maxTurn=7.8*poseDt;
    a+=clamp(da*(1-Math.exp(-poseDt*8.5)),-maxTurn,maxTurn);
   }
   if(preview){
    const sample=preview(p)
    a=sample.yaw;gaitPhase[i]=sample.step;gaitWeight[i]=sample.stride
   }
   angles[i]=a;

   // 三层动态 LOD 决策（像素高度 + 视线远近 + 遮挡半球 + 选中 + 战斗/祭礼 + 迟滞防闪烁）。
   const px=pt.px||0,prevTier=lodTier[i];
   const roleBoost=isHover?2000:(isSel&&selCount<=16?1200:0)+(guard||stagger?22:praying?12:p.carry?5:0)+(!guard&&p.haulLog&&p.buildId?6:0);
   const hemiBonus=pt.z*18;
   lodScore[i]=px+roleBoost+hemiBonus+screenPriority+(followed?10000:p.buildId?42:0);
   const wantFull=!!preview||followed||isHover||(isSel&&selCount<=12&&pt.z>.06)||
    (px>=(prevTier===0?fullPxExit:fullPxEnter)&&pt.z>.06)||
    ((guard||stagger)&&px>=(prevTier===0?fullPxExit-10:fullPxEnter-10)&&pt.z>.06);
   const wantMid=wantFull||(isSel&&selCount<=48&&pt.z>.04)||
    (px>=(prevTier<=1?midPxExit:midPxEnter)&&pt.z>-.04)||
    ((guard||praying||stagger)&&px>=(prevTier<=1?midPxExit-5:midPxEnter-5)&&pt.z>.0);
   if(wantFull){finalLod[i]=0;candFull[fullCandCount++]=i}
   else if(wantMid){finalLod[i]=1;candMid[midCandCount++]=i}
   else finalLod[i]=2;
   visList[visCount++]=i;
  }
  const cache=t.field?.stores?.hide
  if(cache?.stock>0&&t.level<2){
   standing(base,cache.x,cache.y,1.0106).scale(scale.setScalar(.0011))
   shade=tints[0]
   stamp(fieldMesh('hide',true),neck.multiplyMatrices(base,bone.makeTranslation(0,-3.3,8)))
  }

  // 若近模/中模候选超过预算上限，按优先级降级多余人物以稳定帧率。
  if(fullCandCount>fullCap){
   sortDesc(candFull,fullCandCount);
   for(let k=fullCap;k<fullCandCount;k++){
    const id=candFull[k];
    finalLod[id]=1;candMid[midCandCount++]=id;
   }
  }
  if(midCandCount>midCap){
   sortDesc(candMid,midCandCount);
   for(let k=midCap;k<midCandCount;k++)finalLod[candMid[k]]=2;
  }

  // Give the highest resolution meshes to the tracked resident and nearest visible people.
  if(skins&&!preview&&visCount>1)sortDesc(visList,visCount)
  skins?.begin(xr,mobile)
  let fullCount=0,midCount=0,farCount=0;
  for(let v=0;v<visCount;v++){
   const i=visList[v],p=t.people[idToIdx[i]];
   if(!p)continue;
   const pt=people[i],tier=finalLod[i];lodTier[i]=tier;
   const guard=!!p.defending&&!p.buildId,ej=p.errand?.job,j=guard?5:ej>=0&&ej<5?ej:p.job>=0&&p.job<5?p.job:4;
   const projectWorker=!guard&&!!p.buildId;
   const partRole=projectWorker&&p.partRole?p.partRole:null;
   const actionT=clamp(Number.isFinite(p.actionT)?p.actionT:0,0,1);
   const isLoadRole=partRole==='loading'||partRole==='pickup';
   const isUnloadRole=partRole==='unloading';
   const handling=isLoadRole||isUnloadRole;
   const hauler=projectWorker&&(!!p.haulLog||handling);
   const haulKind=hauler?(p.haulKind==='stone'||p.haulKind==='tile'||p.haulKind==='bronze'?p.haulKind:'timber'):'timber';
   const hit=clamp(1-(p.stagger||0)/.48,0,1);
   const recoil=ease(0,.15,hit)*(1-ease(.24,.76,hit));
   const brace=ease(.10,.39,hit)*(1-ease(.53,1,hit));
   const stagger=!!(p.stagger>0);
   const delay=((i*43)%97)*.001;
   const strike=guard&&!stagger?clamp((.25-(p.attack||0)-delay)/(.25-delay),0,1):0,thrust=guard?sin(PI*strike)**2:0;
   const since=celebrate-.066*(i%4),cheer=guard||stagger?0:ease(0,.29,since)*(1-ease(1.38,1.95,since));
   const jump=cheer*11*Math.max(0,sin((since-.17)*PI*3.1))**1.25;
   const gw=gaitWeight[i],gp=gaitPhase[i],wave=sin(gp),other=cos(gp);
   const walking=gw>.02&&!cheer&&!stagger;
   const praying=j===3&&!p.walk&&gw<.35&&!p.carry&&!projectWorker&&!hauler&&!cheer&&!stagger&&(!paleo||dawn>=3);
   const placing=paleo?false:projectWorker&&partRole==='placing'&&!cheer&&!stagger;
   // 项目工地角色：取料/卸料下蹲；placing 前半抬手拉绳，后半有节奏落锤且随 lift 收势。
   const squat=handling?(isLoadRole?1-ease(.35,.9,actionT):ease(.1,.65,actionT)):0;
   const squatMax=Math.max(8,Math.min(17,27.5-[8.5,7,11,19,10,7][j]));
   const packB=handling?(isLoadRole?ease(.18,.82,actionT):1-ease(.18,.82,actionT)):1;
   const ropeUp=placing?ease(0,.28,Math.min(1,actionT/.5))*(1-ease(.45,.58,actionT)):0;
   const ropeWeight=placing?1-ease(.45,.58,actionT):0;
   const ropePull=placing?Math.sin(Math.min(1,actionT/.5)*PI*4)*ropeWeight:0;
   const hammerAmt=placing?ease(.5,.58,actionT)*(1-ease(.96,1,actionT)):0;
   const hammerCycle=placing?clamp((actionT-.5)/.5,0,1)*4:0;
   const hf=hammerCycle-Math.floor(hammerCycle);
   const hammerRaise=hammerAmt*ease(.02,.48,hf)*(1-ease(.55,.85,hf));
   const hammerStrike=hammerAmt*ease(.46,.7,hf)*(1-ease(.74,.98,hf));
   // 劳动与祭礼相位独立于步态相位，杜绝启停瞬间跳帧。
   const workPhase=p.home+poseTime*((j===2?6.2:4.7)+.46*sin(i)),wWave=sin(workPhase),wOther=cos(workPhase);
   const beat=(poseTime+4.6-.24*(i%3))%4.6;
   const bow=praying?ease(.25,1.03,beat)*(1-ease(1.52,2.32,beat)):0;
   const raise=praying?ease(1.62,2.57,beat)*(1-ease(3.21,4.14,beat)):0;
   const transfer=praying?ease(2.68,3.63,beat):0;
   // 仅非项目工种的原有劳动锤打保留；项目建筑工只有 placing 才允许挥锤。
   const operation=p.errand?.steps[p.errand.index]
   const rigTool=p.errand?.rig||(p.outing?t.field?.task?.rig:null)
   const stitching=operation?.op==='skill'&&operation.min>0&&!guard&&!p.carry&&!cheer&&!stagger&&!p.walk
   const work=!stitching&&!projectWorker&&!guard&&!hauler&&!p.carry&&j<3&&!cheer&&!stagger&&gw<.65&&(!paleo||dawn>=3||!!rigTool);
   const workBlend=work?1-gw/.65:0;
   const cycle=(workPhase/(PI*2)%1+1)%1;
   const downstroke=workBlend*(j===0?
    ease(.03,.51,cycle)*(1-ease(.61,.97,cycle)):
    ease(.32,.54,cycle)*(1-ease(.62,.95,cycle)));
   const reach=workBlend*ease(.03,.27,cycle)*(1-ease(.32,.55,cycle));
   // 旧石器 dawn 0/1/2 的徒手采集、拾枝、钻木、搭窝、打石动作；搬运与行走保持原姿态。
   const paleoAct=!stitching&&paleo&&dawn<3&&!guard&&!projectWorker&&!hauler&&!p.carry&&!cheer&&!stagger&&gw<.65;
   const paW=paleoAct?1-gw/.65:0;
   const doGather=paleoAct&&j===0;
   const doPick=paleoAct&&j===1;
   const doDrill=paleoAct&&dawn===0&&j===2;
   const doShelter=paleoAct&&dawn===1&&j===2;
   const doKnap=paleoAct&&dawn===2&&j===2;
   const paleoW=(doGather||doPick||doDrill||doShelter||doKnap)?paW:0;
   const weavB=stitching&&gw<.65?1-gw/.65:0,weavLift=stitching?Math.abs(sin(workPhase*.5)):0;
   const drillPhase=workPhase*2.25,drillRub=sin(drillPhase);
   const knapCycle=(workPhase/(PI*2)%1+1)%1;
   const knapStrike=doKnap?ease(.18,.48,knapCycle)*(1-ease(.58,.9,knapCycle)):0;
   const shLift=doShelter?.5-.5*cos(workPhase):0;
   let pTilt=0,pDip=0,pBack=0,pKnee=0,pFarLean=0,pFarSq=0;
   if(doGather){pTilt=.78+.05*sin(workPhase*.8);pDip=6.5+.8*wOther;pBack=-2.2;pKnee=1.5;pFarLean=.66;pFarSq=.10;}
   else if(doPick){pTilt=1.08+.05*sin(workPhase*.7);pDip=17+.9*wOther;pBack=-3.4;pKnee=7;pFarLean=.95;pFarSq=.22;}
   else if(doDrill){pTilt=1.02+.025*sin(workPhase*3.2);pDip=18.5;pBack=-1.6;pKnee=9;pFarLean=.92;pFarSq=.27;}
   else if(doShelter){pTilt=.22+.10*shLift+.03*sin(workPhase);pDip=2.5+2*shLift;pBack=-.8;pKnee=0;pFarLean=.15+.08*shLift;pFarSq=.04;}
   else if(doKnap){pTilt=.62+.04*sin(workPhase*1.3);pDip=11+.5*wOther;pBack=-1.4;pKnee=4.5;pFarLean=.58;pFarSq=.14;}
   const showTool=!guard&&j<3&&!weavB&&!cheer&&!stagger&&(paleo?(!projectWorker&&!hauler&&!p.carry&&(dawn>=3||!!rigTool||(dawn===2&&j===2))):(projectWorker?placing:!hauler));
   const a=angles[i]??0,size=pt.size,px=pt.px||0;
   const lookSeed=pt.lookSeed,age=p.life?.line?p.life.age:0;
   shade=tints[lookSeed%tints.length];
   standing(base,pt.x0,pt.y0,1.0106).multiply(orient.makeRotationY(a)).scale(scale.setScalar(size));
   stamp(shadow,hip.multiplyMatrices(base,bone.makeTranslation(3,.8,2).multiply(flat)));
   // 选中圈/悬停圈/指示箭头（全 480 人选中也不越界，保持显示与拾取一致）。
   const isSel=selCount>0&&selected.has(i),isHover=i===hoverId;
   if((isSel||isHover)&&(xr?!!pointers[i]:pt.z>.11)){
    hip.multiplyMatrices(base,bone.makeTranslation(0,1,0).multiply(flat));
    if(isSel){
     if(selCount<=(xr?48:96)||isHover)stamp(core,hip);
     stamp(sel,hip);
     if(selCount<=25||isHover)stamp(arrow,standing(neck,pt.x0,pt.y0,1.0106+size*(67+jump+3*sin(clock*.004))));
    }
    if(isHover)stamp(hover,hip);
   }
   const lift=gw*(Math.max(0,cos(gp*2))*-.6+.85);
   const step=gw*wave*.72;

   // ===== Tier 2: 远景成人粗模 =====
   if(tier===2){
    farCount++;
    let lean=stagger?-.42*recoil+.35*brace:guard?.08+.28*thrust:praying?.52*bow-.12*raise:
     placing?.1+.14*ropeUp+.32*hammerStrike-.05*hammerRaise:handling?.1+.4*squat:gw*.14+downstroke*.34;
    if(paleoW>0)lean=lean*(1-paleoW)+pFarLean*paleoW;
    const bob=Math.max(0,jump+lift+(1-gw)*.25*wWave);
    const sway=gw*.055*wave;
    bone.makeRotationX(lean).multiply(scratch.makeRotationZ(sway));
    if(squat>0)bone.scale(scale.set(1,1-.2*squat,1));
    else if(paleoW>0)bone.scale(scale.set(1,1-.4*paleoW*pFarSq,1));
    bone.setPosition(0,bob,0);
    hip.multiplyMatrices(base,bone);
    stamp(paleo?paleoFarMeshes[dawn][j]:(early?earlyFarMeshes[j]:farMeshes[j]),hip);
    if(doDrill){
     bone.makeTranslation(0,0,15.2);
     stamp(paleoDrillBase,neck.multiplyMatrices(base,bone));
     bone.makeRotationX(.03*sin(drillPhase*.5)).multiply(scratch.makeRotationZ(.025*cos(drillPhase*.31))).setPosition(0,0,15.2);
     stamp(paleoDrillStick,neck.multiplyMatrices(base,bone));
    }else if(doShelter){
     bone.makeRotationZ(PI*.5).scale(scale.set(.95,.95,.95)).setPosition(0,52+10*shLift,6.5);
     stamp(paleoBranch,neck.multiplyMatrices(base,bone));
    }else if(doPick){
     bone.makeRotationX(PI*.5).scale(scale.set(.8,.8,.8)).setPosition(0,2.0,15.5);
     stamp(paleoBranch,neck.multiplyMatrices(base,bone));
    }
    if(hauler){
     const meta=haulMeta[haulKind][2],gm=haulGround[haulKind],b=packB,
      cs=Math.cos(sway),ss=Math.sin(sway),cl=Math.cos(lean),sl=Math.sin(lean),
      x1=cs*meta.cx-ss*meta.cy,y1=ss*meta.cx+cs*meta.cy,
      cpx=x1,cpy=bob+cl*y1-sl*meta.cz,cpz=sl*y1+cl*meta.cz,
      gy=meta.halfH+.08;
     cargoM.makeRotationX(lean*b).multiply(cargoTmp.makeRotationZ(sway*b));
     cargoM.setPosition(gm.x*(1-b)+cpx*b,gy*(1-b)+cpy*b,gm.z*(1-b)+cpz*b);
     cargoM.multiply(cargoTmp.makeTranslation(-meta.cx,-meta.cy,-meta.cz));
     stamp(haulMeshes[haulKind][2],neck.multiplyMatrices(base,cargoM));
    }
    // 直接从变换后矩阵提取精确根空间头心偏移，与 project/projectXR 完全一致。
    const offset=pt.headOffset||(pt.headOffset=new T.Vector3());
    point.set(0,49.7,.38).applyMatrix4(hip);
    offset.copy(point).sub(spark.setFromMatrixPosition(base)).multiplyScalar(1/size);
    headValid[i]=1;
    continue;
   }

   let tilt=stagger?-.76*recoil+.58*brace:guard?.08+.44*thrust+.035*wWave:cheer?-.2*cheer:gw*.16+
    (praying?.07+1.00*bow-.18*raise:work?(.09+(j===0?.81:.59)*downstroke-.2*reach)*workBlend:.05+.04*wWave)*(1-gw);
   if(weavB>0)tilt=(.17+.07*sin(workPhase*2))*weavB+tilt*(1-weavB);
   if(placing)tilt=.08+.16*ropeUp+.36*hammerStrike-.06*hammerRaise;
   else if(handling)tilt=.06+.4*squat+gw*.1*(1-squat);
   if(paleoW>0)tilt=tilt*(1-paleoW)+pTilt*paleoW;
   if(age>60&&!guard&&!stagger&&!hauler&&!placing&&!handling&&!praying)tilt+=.065*clamp((age-60)/24,0,1);
   let dip=13*bow+(j===0?8.2:5.9)*downstroke+2.6*thrust+9*brace+squat*squatMax+placing*1.8*hammerStrike+paleoW*pDip;
   const hipY=28.5+lift+jump-dip-1.6*gw*Math.abs(wave)+(1-gw)*.42*wWave;
   let hipZ=stagger?-6*recoil-2*brace:guard?6*thrust:-5.7*bow-3.1*downstroke-squat*2.2-placing*1.2*hammerStrike;
   if(paleoW>0)hipZ+=paleoW*pBack;
   if(weavB>0){
    const progress=p.errand.progress
    if(p.errand.goal==='basket'){
     const stage=1+Math.min(7,Math.floor(progress*8))
     bone.makeRotationY(.25*sin(workPhase*.45)).scale(scale.setScalar(.8)).setPosition(0,hipY+2.6-stage*.68,hipZ+13.3)
     stamp(fieldMesh('weave'+stage,tier===1),neck.multiplyMatrices(base,bone))
    }else if(p.errand.idea||p.errand.goal==='join'){
     const d=p.errand.idea?.design||p.errand.recipe.design,sc=.82
     bone.makeRotationY(.27*sin(workPhase*.45)).scale(scale.setScalar(sc)).setPosition(0,hipY+3-d.profile[3]*.55*(.25+.75*progress),hipZ+13)
     stamp(customMesh(t,p,d,tier===1,'work'),neck.multiplyMatrices(base,bone))
    }else{
     bone.makeRotationX(-.35+.09*sin(workPhase)).setPosition(0,hipY+3.1,hipZ+13.5)
     stamp(fieldMesh('work',tier===1),neck.multiplyMatrices(base,bone))
    }
   }
   let packMeta=null,packX=0,packY=0,packZ=0,packRot=0;
   if(hauler){
    const meta=haulMeta[haulKind][tier===0?0:1],gm=haulGround[haulKind],b=packB,
     ct=Math.cos(tilt),st=Math.sin(tilt),
     cpx=meta.cx,cpy=hipY+ct*meta.cy-st*meta.cz,cpz=hipZ+st*meta.cy+ct*meta.cz,
     gy=meta.halfH+.08;
    packX=gm.x*(1-b)+cpx*b;packY=gy*(1-b)+cpy*b;packZ=gm.z*(1-b)+cpz*b;
    packRot=tilt*b;packMeta=meta;
   }

   // ===== Tier 1: 中模（真实活动双腿、双臂、躯干与工具/盾矛/祭盆） =====
   const onScreen=xr||typeof innerWidth==='undefined'||(pt.x>-px&&pt.x<innerWidth+px&&pt.y>-px&&pt.y<innerHeight+px)
   const sex=p.life?.sex==='f'||p.life?.sex==='m'?p.life.sex:null
   const actor=early?null:skins?.claim(i,j,px,base,(!xr&&i===root.userData.followId)||isHover||(isSel&&selCount<=4),projectWorker,onScreen,sex,lookSeed,age)
   if(tier===1&&!actor){
    midCount++;
    for(const s of [-1,1]){
     const x=s*(guard?3.9:3.0);
     footCycle(s>0?gp:gp+PI,12.5*gw,4.8*gw);
     const footY=jump+fcY,footZ=fcZ+(guard?s*5:-bow*5);
     link(midLegs,s*2.35,hipY+1,hipZ,x,footY+.4,footZ,28.1);
    }
    bone.makeRotationX(tilt).setPosition(0,hipY,hipZ);
    hip.multiplyMatrices(base,bone);
    stamp(paleo?paleoMidBodies[j]:(early?earlyMidBodies[j]:midBodies[j]),hip);
    if(hauler){
     cargoM.makeRotationX(packRot).setPosition(packX,packY,packZ);
     cargoM.multiply(cargoTmp.makeTranslation(-packMeta.cx,-packMeta.cy,-packMeta.cz));
     stamp(haulMeshes[haulKind][1],neck.multiplyMatrices(base,cargoM));
    }else if(p.carry&&!guard){
     carryMesh(t,p,true,hip,paleo?paleoCargoMid:early?earlyCargoMid:bundlesMid)
    }
    const offset=pt.headOffset||(pt.headOffset=new T.Vector3());
    point.set(0,21.1,.38).applyMatrix4(hip);
    offset.copy(point).sub(spark.setFromMatrixPosition(base)).multiplyScalar(1/size);
    headValid[i]=1;
    const handY=hipY+5.6-6.5*bow+22*raise,handZ=12.2+10*bow-4*raise;
    if(praying&&!paleo){
     bone.makeTranslation(0,handY+.7,handZ);
     stamp(platesMid,neck.multiplyMatrices(base,bone));
    }
    for(const s of [-1,1]){
     const right=s>0;
     const sx=s*6.1,sy=hipY+14.0*cos(tilt),sz=hipZ+14.0*sin(tilt);
     let hx=s*7.7,hy=sy-16.2,hz=sz+3.2;
     if(hauler){
      // 双手随料包与上身起伏，分原木/石料/瓦件/铜饰抓握点，取放时贴料落地。
      const grip=haulGrip[haulKind],gc=right?grip.carryR:grip.carryL,gg=right?grip.groundR:grip.groundL;
      const ox=gg[0]+(gc[0]-gg[0])*packB,oy=gg[1]+(gc[1]-gg[1])*packB,oz=gg[2]+(gc[2]-gg[2])*packB,
       cr=Math.cos(packRot),sr=Math.sin(packRot);
      hx=packX+ox;hy=packY+cr*oy-sr*oz;hz=packZ+sr*oy+cr*oz;
     }
     else if(stagger){hx=s*(9-4*brace+6*recoil);hy=sy-15+17*brace+7*recoil;hz=sz+10*brace+5}
     else if(guard){hx=s*(8.2+thrust);hy=sy-(right?7-7*thrust:3);hz=sz+(right?7+10*thrust:11-thrust*3)}
     else if(cheer){hx=s*(8+8.5*cheer);hy=sy-16.2+cheer*(29+2*sin(12*since));hz=sz+3.2+2*cheer}
     else if(praying){hx=s*6.6;hy=handY;hz=handZ}
     else if(placing){
      const ropeHx=right?2.1+.4*ropeUp:-2.1-.4*ropeUp;
      const ropeHy=hipY+20.5+3.2*ropeUp+1.5*ropePull-(right?0:.4);
      const ropeHz=hipZ+9.2+2.2*ropeUp+.6*ropePull;
      const hammerHx=right?8.2:-4.6;
      const hammerHy=right?sy+2.5+3.0*hammerRaise-16.0*hammerStrike:sy-10.5-2.0*hammerStrike+1.0*hammerRaise;
      const hammerHz=right?sz+9.0+4.0*hammerStrike:sz+10.2+1.5*hammerStrike;
      hx=hammerHx+(ropeHx-hammerHx)*ropeWeight;
      hy=hammerHy+(ropeHy-hammerHy)*ropeWeight;
      hz=hammerHz+(ropeHz-hammerHz)*ropeWeight;
     }
     else if(weavB>0){
      // 编织时篓放在身前：双手一高一低交替穿插、绕篓口穿梭并轻压藤条。
      const sway=right?sin(workPhase):-sin(workPhase+.7),tap=Math.max(0,cos(workPhase*1.5+(right?0:PI)));
      const pass=right?sin(workPhase+.9):-sin(workPhase+.2);
      hx=s*3.3+pass*2.2-sway*.8;
      hy=hipY+3.4+weavLift*(right?2.4:1.3)+tap*(right?1.3:.6)-(right?0:.8);
      hz=hipZ+13.6+pass*2.0-tap*.9;
     }
     else{
      const walkHz=sz+3+s*step*13,walkHy=sy-16+4*Math.abs(step);
      let idleHx=hx,idleHy=hy,idleHz=hz;
      if(work){
       if(right){idleHx=8.4+(j===0?2.6*wWave:1);idleHy=sy-10+16*reach-(j===0?5:3.3)*downstroke;idleHz=sz+10+downstroke-4*reach}
       else{idleHy=sy-13+6*downstroke;idleHz=sz+6+6*downstroke}
      }else if(paleoW>0){
       if(doGather){
        const alt=right?1:-1,pluck=sin(workPhase*1.55+alt*.6);
        idleHx=s*(4.7+.7*pluck);idleHy=hipY+3.6+1.8*pluck;idleHz=hipZ+18+1.2*pluck;
       }else if(doPick){
        const alt=right?1:-1,grab=Math.max(0,sin(workPhase*1.2+alt*.5));
        idleHx=s*(4.3+.5*grab);idleHy=hipY-7.4+1.6*grab;idleHz=hipZ+19+1.4*grab;
       }else if(doDrill){
        idleHx=s*2.0;idleHy=hipY+.7+1.7*drillRub*(right?1:-1);idleHz=15.2;
       }else if(doShelter){
        idleHx=s*8.6;idleHy=hipY+15.5+11.5*shLift+.4*(right?1:-1)*sin(workPhase*2);idleHz=hipZ+10.8+1.6*shLift;
       }else if(doKnap){
        const coreY=hipY+5.5,coreZ=hipZ+14.5;
        if(right){idleHx=4.0;idleHy=coreY+1.2+(1-knapStrike)*13;idleHz=coreZ+1.4+(1-knapStrike)*1.5;}
        else{idleHx=-3.4;idleHy=coreY;idleHz=coreZ;}
       }
      }
      hx=idleHx+(hx-idleHx)*gw;hy=idleHy+(walkHy-idleHy)*gw;hz=idleHz+(walkHz-idleHz)*gw;
     }
     link(paleo?paleoMidArms[j]:(early?earlyMidArms[j]:midArms[j]),sx,sy,sz,hx,hy,hz,18.5);
     if(doKnap&&!right){
      bone.makeRotationX(.45+1.2*knapStrike).setPosition(hx,hy,hz);
      stamp(paleoRawCore,neck.multiplyMatrices(base,bone));
     }
     if(guard){
      point.set(hx,hy,hz).applyMatrix4(base);
      if(right){
       const weapon=paleo?(dawn<2?0:dawn>=3?2:1):(t.level>=4?2:t.level>=2?1:0);
       const pitch=stagger?-.55*recoil+.81*brace:(walking?.21:.58)+.13*wWave;
       bone.makeRotationX(pitch+(1.6-pitch)*thrust);
       const wm=paleo?(dawn<2?paleoWeaponsLowMid[0]:paleoWeaponsHighMid[weapon]):(early?earlyWeaponsMid[weapon]:weaponsMid[weapon]);
       stamp(wm,neck.multiplyMatrices(base,bone).setPosition(point));
      }else{
       bone.makeRotationY(-.3-.16*wWave);
       stamp(paleo?paleoShieldsMid:(early?earlyShieldsMid:shieldsMid),neck.multiplyMatrices(base,bone).setPosition(point));
      }
     }else if(right&&showTool){
      let toolPitch=placing?.35*ropeWeight+(1-ropeWeight)*(.35+2.05*hammerStrike+.45*hammerRaise):
       gw>.5?.42:work?(j===0?1.04+1.53*downstroke-.42*reach:.92+1.55*downstroke-1.55*reach):.57;
      if(doKnap)toolPitch=.35+1.45*knapStrike;
      bone.makeRotationX(toolPitch).setPosition(hx,hy,hz);
      stamp(rigTool?customMesh(t,p,rigTool.design,true,'use'):paleo?(dawn>=3?paleoToolsHighMid[j]:paleoToolsLowMid[j]):(early?earlyToolsMid[j]:toolsMid[j]),neck.multiplyMatrices(base,bone));
     }
    }
    if(doDrill){
     bone.makeTranslation(0,0,15.2);
     stamp(paleoDrillBase,neck.multiplyMatrices(base,bone));
     bone.makeRotationX(.03*sin(drillPhase*.5)).multiply(scratch.makeRotationZ(.025*cos(drillPhase*.31))).setPosition(0,0,15.2);
     stamp(paleoDrillStick,neck.multiplyMatrices(base,bone));
     if(px>=24){
      for(let n=0;n<2;n++){
       const life=((poseTime*.9+i*.29+n*.5)%1),k=.65+.35*Math.sin(life*PI);
       scratch.makeScale(k,k,k).setPosition(Math.sin(life*6.3+i+n*2)*1.8,.7+2.4*Math.sin(life*PI),15.2+Math.cos(life*5.1+n)*1.3);
       stampTint(flecks,neck.multiplyMatrices(base,scratch),fleckPalette[0]);
      }
      if(paleoProgress>.18){
       const life=(poseTime*.34+i*.31)%1,env=Math.sin(life*PI)*clamp(paleoProgress*1.6,.15,1);
       if(env>.03&&halo.count<halo.instanceMatrix.count){
        const rs=1.1+life*2.2;fxTint.setScalar(env*.42);
        scratch.makeScale(rs*.7,rs*2.3,rs*.7).setPosition(Math.sin(life*4.2+i)*1.1+life*1.4,1.2+life*13.5,15.2+.6*Math.cos(life*3.1+i));
        stampTint(halo,neck.multiplyMatrices(base,scratch),fxTint);
       }
      }
     }
    }else if(doShelter){
     bone.makeRotationZ(PI*.5).scale(scale.set(.95,.95,.95)).setPosition(0,hipY+16.4+11.5*shLift,hipZ+11.2+1.6*shLift);
     stamp(paleoBranch,neck.multiplyMatrices(base,bone));
    }else if(doPick){
     bone.makeRotationX(PI*.5).scale(scale.set(.8,.8,.8)).setPosition(0,2.0,hipZ+19);
     stamp(paleoBranch,neck.multiplyMatrices(base,bone));
    }
    continue;
   }

   // ===== Tier 0: 完整近景（足、踝、膝、肘、劳动礼仪、护卫、工具与细部表情） =====
   if(tier===0)fullCount++;else midCount++;
   for(const s of [-1,1]){
    const x=s*(guard?4.1:3.14);
    footCycle(s>0?gp:gp+PI,12.5*gw,4.8*gw);
    const footY=jump+fcY,footZ=fcZ+(guard?s*5:-bow*5);
    bone.makeRotationX(fcP*gw).setPosition(x,footY,footZ);
    if(!actor)stamp(feet,hip.multiplyMatrices(base,bone));
    const kneeY=(hipY+footY+4)*.5;
    const kneeZ=(hipZ+footZ)*.5+2.25+bow*8+downstroke*3+brace*5+squat*7+placing*2*hammerStrike+fcY*.85+paleoW*pKnee;
    if(actor){actor.leg(s,hipY,hipZ,x,kneeY,kneeZ,footY,footZ,fcP*gw);continue}
    link(thigh,s*2.33,hipY+1,hipZ,x,kneeY,kneeZ,7);
    link(shin,x,kneeY,kneeZ,x,footY+3.2,footZ,7);
   }
   // Keep the draped hem weighted towards the ground while the trunk bends.
   bone.makeRotationX(-.06-.29*downstroke-gw*.16-.65*bow-.26*brace).scale(scale.set(1,1-.3*bow-.17*brace,1+.32*downstroke+.4*bow+gw*.54*Math.abs(wave))).setPosition(0,hipY,hipZ+1.7*bow);
   if(!actor)stamp(paleo?paleoDrapes[j]:(early?earlyDrapes[j]:drape[j]),hip.multiplyMatrices(base,bone));
   bone.makeRotationX(tilt).setPosition(0,hipY,hipZ);
   hip.multiplyMatrices(base,bone);if(!actor)stamp(paleo?paleoBodies[j]:(early?earlyBodies[j]:bodySet[j]),hip);
   if(hauler){
    cargoM.makeRotationX(packRot).setPosition(packX,packY,packZ);
    cargoM.multiply(cargoTmp.makeTranslation(-packMeta.cx,-packMeta.cy,-packMeta.cz));
    stamp(haulMeshes[haulKind][0],neck.multiplyMatrices(base,cargoM));
   }else if(p.carry&&!guard){
     carryMesh(t,p,false,hip,paleo?paleoCargo:early?earlyCargo:bundles)
   }
   const nod=stagger?-.32*recoil+.39*brace:praying?.2*bow-.39*raise-.05:cheer?-.52:-tilt*.61-(actor?.068:.19)+.066*(gw*other+(1-gw)*wOther);
   bone.makeRotationX(nod).multiply(scratch.makeRotationY(.13*sin(workPhase*.5))).setPosition(0,21.1,.38);
   neck.multiplyMatrices(hip,bone);
   // 近处/悬停/单选保留全雕五官，中等像素自动换精简头模以省去不可见面数。
   const useFineFace=px>=60||isHover||(isSel&&selCount<=4);
   if(actor){
    actor.body(hipY,hipZ,tilt,nod,.13*sin(workPhase*.5))
    if(j===5)stamp(hats[5],neck)
   }
   else if(early&&hunters&&(useFineFace||preview||i===root.userData.followId)){
    stamp(mantle,hip)
    const hunterSex=p.life?.sex==='f'?1:p.life?.sex==='m'?0:((i*17+2)%11<5?1:0)
    stampTint(hunters[hunterSex],neck,hunterHair[(lookSeed*3+2)%5])
   }
   else{stamp(paleo?(useFineFace?paleoHeads[lookSeed%5]:headsMid[lookSeed%5]):(useFineFace?heads[lookSeed%5]:headsMid[lookSeed%5]),neck);stamp(paleo?paleoHairs[j]:(early?earlyHats[j]:hats[j]),neck);}
   const offset=pt.headOffset||(pt.headOffset=new T.Vector3());
   offset.setFromMatrixPosition(neck).sub(point.setFromMatrixPosition(base)).multiplyScalar(1/size);
   headValid[i]=1;
   const handY=hipY+5.6-6.5*bow+22*raise;
   const handZ=12.2+10*bow-4*raise;
   if(praying&&!paleo){
    bone.makeTranslation(0,handY+.7,handZ);
    stamp(px>=46||isHover?plates:platesMid,neck.multiplyMatrices(base,bone));
    const flicker=.88+.16*sin(poseTime*7.3+i*1.9)+.08*cos(poseTime*11.7+i*2.7);
    const sway=sin(poseTime*3.6+i*1.3)*.45;
    if(px>=24){
     for(let w=0;w<2;w++){
      const life=(poseTime*.42+i*.37+w*.5)%1;
      const puffEnv=sin(life*PI)*(.62+.38*raise);
      if(puffEnv>.02&&halo.count<halo.instanceMatrix.count){
       const py=handY+2.6+life*14.5;
       const pxOff=sin(life*4.5+i*1.7+w*2.1)*(1.05+life*1.7)+sway*.5;
       const pz=handZ+.65+cos(life*3.1+i*1.1+w*1.7)*.9;
       const rs=1.35+life*2.15;
       fxTint.setScalar(puffEnv);
       scratch.makeScale(rs,rs*1.55,rs).setPosition(pxOff,py,pz);
       stampTint(halo,neck.multiplyMatrices(base,scratch),fxTint);
      }
     }
    }
    fromPlate.set(sway*.25,handY+2.15,handZ+.65).applyMatrix4(base);
    let weight=1-transfer+ease(4.04,4.51,beat);
    if(transfer>0&&transfer<1){
     weight=1-ease(.78,1,transfer)*.55;
     const arcFade=sin(PI*transfer);
     const trailN=px>=34?4:2;
     for(let n=1;n<trailN;n++){
      const q=Math.max(0,transfer-n*.052);
      spark.copy(fromPlate).lerp(toAltar,q).multiplyScalar(1+.108*sin(q*PI));
      const tk=(4.2-n)*.00046*arcFade;
      if(tk>.00005&&incense.count<incense.instanceMatrix.count){
       fxTint.setScalar(clamp(arcFade*(1.05-n*.22),0,1));
       const ts=tk/size;
       scratch.makeScale(ts,ts*2.15,ts);
       stampTint(incense,neck.multiplyMatrices(base,scratch).setPosition(spark),fxTint);
      }
     }
     fromPlate.lerp(toAltar,transfer).multiplyScalar(1+.108*sin(transfer*PI));
    }
    const fw=weight*size*(1.45+.58*raise)*flicker;
    if(fw>.00008&&incense.count<incense.instanceMatrix.count){
     fxTint.setScalar(clamp(weight*(.72+.28*raise),0,1));
     const fs=fw/size;
     scratch.makeScale(fs,fs*2.55,fs);
     stampTint(incense,neck.multiplyMatrices(base,scratch).setPosition(fromPlate),fxTint);
    }
   }
   for(const s of [-1,1]){
    const right=s>0;
    const sx=s*6.28,sy=hipY+14.2*cos(tilt),sz=hipZ+14.2*sin(tilt);
    let hx=s*7.9,hy=sy-16.5,hz=sz+3.5;
    if(hauler){
     // 双手随料包与上身起伏，分原木/石料/瓦件/铜饰抓握点，取放时贴料落地。
     const grip=haulGrip[haulKind],gc=right?grip.carryR:grip.carryL,gg=right?grip.groundR:grip.groundL;
     const ox=gg[0]+(gc[0]-gg[0])*packB,oy=gg[1]+(gc[1]-gg[1])*packB,oz=gg[2]+(gc[2]-gg[2])*packB,
      cr=Math.cos(packRot),sr=Math.sin(packRot);
     hx=packX+ox;hy=packY+cr*oy-sr*oz;hz=packZ+sr*oy+cr*oz;
     if(!right&&haulKind==='timber'){
      // 左手引导原木上肩，负重走动时松开随步摆动。右手持续托住下沿。
      const loose=ease(.63,1,packB)
      hx+=(-9-hx)*loose;hy+=(sy-15.5+2*Math.abs(step)-hy)*loose;hz+=(sz+5-step*9-hz)*loose
     }
    }
    else if(stagger){hx=s*(9-4*brace+6*recoil);hy=sy-15+17*brace+7*recoil;hz=sz+10*brace+5}
    else if(guard){
     hx=s*(8.4+thrust);hy=sy-(right?7-7*thrust:3);hz=sz+(right?7+10*thrust:11-thrust*3);
    }else if(cheer){
     hx=s*(8+9*cheer+1.6*sin(10*since)*cheer);
     hy=sy-16.5+cheer*(30+2*sin(12*since));
     hz=sz+3.5+2*cheer;
    }else if(praying){hx=s*6.71;hy=handY;hz=handZ}
    else if(placing){
     const ropeHx=right?2.1+.4*ropeUp:-2.1-.4*ropeUp;
     const ropeHy=hipY+20.5+3.2*ropeUp+1.5*ropePull-(right?0:.4);
     const ropeHz=hipZ+9.2+2.2*ropeUp+.6*ropePull;
     const hammerHx=right?8.2:-4.6;
     const hammerHy=right?sy+2.5+3.0*hammerRaise-16.0*hammerStrike:sy-10.5-2.0*hammerStrike+1.0*hammerRaise;
     const hammerHz=right?sz+9.0+4.0*hammerStrike:sz+10.2+1.5*hammerStrike;
     hx=hammerHx+(ropeHx-hammerHx)*ropeWeight;
     hy=hammerHy+(ropeHy-hammerHy)*ropeWeight;
     hz=hammerHz+(ropeHz-hammerHz)*ropeWeight;
    }
    else if(weavB>0){
     // 编织时篓放在身前：双手一高一低交替穿插、绕篓口穿梭并轻压藤条。
     const sway=right?sin(workPhase):-sin(workPhase+.7),tap=Math.max(0,cos(workPhase*1.5+(right?0:PI)));
     const pass=right?sin(workPhase+.9):-sin(workPhase+.2);
     hx=s*3.3+pass*2.2-sway*.8;
     hy=hipY+3.4+weavLift*(right?2.4:1.3)+tap*(right?1.3:.6)-(right?0:.8);
     hz=hipZ+13.6+pass*2.0-tap*.9;
    }
    else{
     const walkHz=sz+3+s*step*13,walkHy=sy-16+4*Math.abs(step);
     let idleHx=hx,idleHy=hy,idleHz=hz;
     if(work){
      if(right){
       idleHx=8.5+(j===0?2.7*wWave:1);
       idleHy=sy-10+16*reach-(j===0?5:3.3)*downstroke;
       idleHz=sz+10+downstroke-4*reach;
      }else{idleHy=sy-13+6*downstroke;idleHz=sz+6+6*downstroke}
     }else if(paleoW>0){
      if(doGather){
       const alt=right?1:-1,pluck=sin(workPhase*1.55+alt*.6);
       idleHx=s*(4.7+.7*pluck);idleHy=hipY+3.6+1.8*pluck;idleHz=hipZ+18+1.2*pluck;
      }else if(doPick){
       const alt=right?1:-1,grab=Math.max(0,sin(workPhase*1.2+alt*.5));
       idleHx=s*(4.3+.5*grab);idleHy=hipY-7.4+1.6*grab;idleHz=hipZ+19+1.4*grab;
      }else if(doDrill){
       idleHx=s*2.0;idleHy=hipY+.7+1.7*drillRub*(right?1:-1);idleHz=15.2;
      }else if(doShelter){
       idleHx=s*8.6;idleHy=hipY+15.5+11.5*shLift+.4*(right?1:-1)*sin(workPhase*2);idleHz=hipZ+10.8+1.6*shLift;
      }else if(doKnap){
       const coreY=hipY+5.5,coreZ=hipZ+14.5;
       if(right){idleHx=4.0;idleHy=coreY+1.2+(1-knapStrike)*13;idleHz=coreZ+1.4+(1-knapStrike)*1.5;}
       else{idleHx=-3.4;idleHy=coreY;idleHz=coreZ;}
      }
     }
     hx=idleHx+(hx-idleHx)*gw;hy=idleHy+(walkHy-idleHy)*gw;hz=idleHz+(walkHz-idleHz)*gw;
    }
    const dx=hx-sx,dy=hy-sy,dz=hz-sz,l2=dx*dx+dy*dy+dz*dz;
    const timber=hauler&&haulKind==='timber'
    const balance=timber&&!right?ease(.63,1,packB):0
    const pxE=s*(timber?.77-.55*balance:.48),pyE=-.88,pzE=timber?(right?.14:.43-1.42*balance):-.67,factor=(pxE*dx+pyE*dy+pzE*dz)/Math.max(l2,.001);
    const vx=pxE-factor*dx,vy=pyE-factor*dy,vz=pzE-factor*dz;
    const bend=Math.sqrt(Math.max(0,(timber&&!right?8.82:9.45)**2-l2*.25)/Math.max(.001,vx*vx+vy*vy+vz*vz));
    const ex=(hx+sx)*.5+vx*bend,ey=(hy+sy)*.5+vy*bend,ez=(hz+sz)*.5+vz*bend;
    if(placing&&ropeWeight>.12){
     const anchor=root.userData.hoists?.get(p.buildId)
     if(!right)guideL.set(hx,hy,hz).applyMatrix4(base)
     else if(anchor){
      guideR.set(hx,hy,hz).applyMatrix4(base)
      ropeEnd.set(-4.3,1.3,11.8).applyMatrix4(base)
      ropeSegment(anchor,guideR);ropeSegment(guideR,guideL);ropeSegment(guideL,ropeEnd)
     }
    }
    if(actor)actor.arm(s,sx,sy,sz,ex,ey,ez,hx,hy,hz,guard||placing||praying||weavB>0||hauler&&(!timber||right||packB<.75)||right&&showTool,
      hauler&&!timber?packB*1.52:praying?1.3:right&&showTool?.9:0)
    else{
     link(paleo?paleoArms[j]:(early?earlyArms[j]:(right?rArm[j]:lArm[j])),sx,sy,sz,ex,ey,ez);
     link(lower,ex,ey,ez,hx,hy,hz);
    }
    if(doKnap&&!right){
     bone.makeRotationX(.45+1.2*knapStrike).setPosition(hx,hy,hz);
     stamp(paleoRawCore,neck.multiplyMatrices(base,bone));
    }
    if(guard){
     point.set(hx,hy,hz).applyMatrix4(base);
     if(right){
      const weapon=paleo?(dawn<2?0:dawn>=3?2:1):(t.level>=4?2:t.level>=2?1:0);
      const pitch=stagger?-.55*recoil+.81*brace:(walking?.21:.58)+.13*wWave;
      bone.makeRotationX(pitch+(1.6-pitch)*thrust);
      neck.multiplyMatrices(base,bone).setPosition(point);
      stamp(paleo?(dawn<2?paleoWeaponsLow[0]:paleoWeaponsHigh[weapon]):(early?earlyWeapons[weapon]:weapons[weapon]),neck);
      if(thrust>.63&&(i+Math.floor(tt/.35))%4===0){
       const k=(thrust-.63)*6.5;
       stamp(glint,scratch.copy(neck).multiply(bone.makeTranslation(0,43+weapon*3,0)).scale(scale.set(k*.65,k*2.1,k*.65)));
      }
     }else{
      bone.makeRotationY(-.3-.16*wWave);
      stamp(paleo?paleoShields:(early?earlyShields:shields),neck.multiplyMatrices(base,bone).setPosition(point));
     }
     continue;
    }
    if(right&&showTool&&(!placing||hammerAmt>.01)){
     let toolPitch=placing?.35*ropeWeight+(1-ropeWeight)*(.35+2.05*hammerStrike+.45*hammerRaise):
      gw>.5?.42:work?(j===0?1.04+1.53*downstroke-.42*reach:.92+1.55*downstroke-1.55*reach):.57;
     if(doKnap)toolPitch=.35+1.45*knapStrike;
     bone.makeRotationX(toolPitch).setPosition(hx,hy,hz);
     if(actor&&j===2)bone.scale(scale.set(.78,.74,.72))
     stamp(rigTool?customMesh(t,p,rigTool.design,false,'use'):paleo?(dawn>=3?paleoToolsHigh[j]:paleoToolsLow[j]):(early?earlyTools[j]:tools[j]),neck.multiplyMatrices(base,bone));
     if(work&&px>=28&&cycle>.53&&cycle<.82){
      const f=(cycle-.53)/.29;
      for(let n=0;n<3;n++){
       if(flecks.count>=flecks.instanceMatrix.count)break;
       const k=1.45*(1-f);
       euler.set(f*3+n,f*2+i*.5,n);
       scratch.makeRotationFromEuler(euler).scale(scale.set(k,k,k)).setPosition(hx+(n-1)*f*13,4+11*sin(PI*f),hz+10+f*(n+1)*3);
       stampTint(flecks,neck.multiplyMatrices(base,scratch),fleckPalette[j]);
      }
     }
    }
   }
   if(doDrill){
    bone.makeTranslation(0,0,15.2);
    stamp(paleoDrillBase,neck.multiplyMatrices(base,bone));
    bone.makeRotationX(.03*sin(drillPhase*.5)).multiply(scratch.makeRotationZ(.025*cos(drillPhase*.31))).setPosition(0,0,15.2);
    stamp(paleoDrillStick,neck.multiplyMatrices(base,bone));
    if(px>=24){
     for(let n=0;n<2;n++){
      const life=((poseTime*.9+i*.29+n*.5)%1),k=.65+.35*Math.sin(life*PI);
      scratch.makeScale(k,k,k).setPosition(Math.sin(life*6.3+i+n*2)*1.8,.7+2.4*Math.sin(life*PI),15.2+Math.cos(life*5.1+n)*1.3);
      stampTint(flecks,neck.multiplyMatrices(base,scratch),fleckPalette[0]);
     }
     if(paleoProgress>.18){
      const life=(poseTime*.34+i*.31)%1,env=Math.sin(life*PI)*clamp(paleoProgress*1.6,.15,1);
      if(env>.03&&halo.count<halo.instanceMatrix.count){
       const rs=1.1+life*2.2;fxTint.setScalar(env*.42);
       scratch.makeScale(rs*.7,rs*2.3,rs*.7).setPosition(Math.sin(life*4.2+i)*1.1+life*1.4,1.2+life*13.5,15.2+.6*Math.cos(life*3.1+i));
       stampTint(halo,neck.multiplyMatrices(base,scratch),fxTint);
      }
     }
    }
   }else if(doShelter){
    bone.makeRotationZ(PI*.5).scale(scale.set(.95,.95,.95)).setPosition(0,hipY+16.4+11.5*shLift,hipZ+11.2+1.6*shLift);
    stamp(paleoBranch,neck.multiplyMatrices(base,bone));
   }else if(doPick){
    bone.makeRotationX(PI*.5).scale(scale.set(.8,.8,.8)).setPosition(0,2.0,hipZ+19);
    stamp(paleoBranch,neck.multiplyMatrices(base,bone));
   }
  }
  let totalTris=skins?.end()||0;
  for(let k=0;k<dynamic.length;k++){
   const b=dynamic[k];b.visible=b.count>0;
   if(b.visible){
    totalTris+=meshTris[k]*b.count;
    b.instanceMatrix.needsUpdate=true;
    if(b.instanceColor)b.instanceColor.needsUpdate=true;
   }
  }
  crowdStats.total=count;crowdStats.visible=visCount;crowdStats.full=fullCount;
  crowdStats.mid=midCount;crowdStats.far=farCount;crowdStats.culled=culledCount;
  crowdStats.mobileLOD=mobile;crowdStats.tris=Math.round(totalTris);
  root.userData.crowdStats=crowdStats;
 }
 return {project,projectXR,draw};
}
