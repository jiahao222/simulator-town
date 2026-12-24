import * as T from 'three'
import {rng} from './sim.js'

// Seamless multi-octave value noise with quintic interpolation (C2 continuous)
// so derivative-based wave and terrain normals show no grid kinks in VR.
let grain
function minerals(){
 if(grain)return grain
 const side=256, bytes=new Uint8Array(side*side*4), rand=rng(3993417)
 const fade=x=>x*x*x*(x*(x*6-15)+10)
 ;[8,22,56,128].forEach((n,ch)=>{
  const t=Float32Array.from({length:n*n},rand)
  const at=(x,y)=>t[(x%n)+(y%n)*n]
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
   const u=x*n/side,v=y*n/side,a=Math.floor(u),b=Math.floor(v),du=fade(u-a),dv=fade(v-b)
   const z=(1-dv)*((1-du)*at(a,b)+du*at(a+1,b))+dv*((1-du)*at(a,b+1)+du*at(a+1,b+1))
   bytes[(y*side+x)*4+ch]=Math.floor(255*z)
  }
 })
 grain=new T.DataTexture(bytes,side,side,T.RGBAFormat)
 grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter;grain.generateMipmaps=true
 grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.anisotropy=4;grain.needsUpdate=true
 return grain
}

// Draw worn earth at village crossings. Curvature and erosion are applied on the GPU.
function tracks(sites){
 const w=1024, d=document.createElement('canvas');d.width=d.height=w
 const ctx=d.getContext('2d')
 ctx.fillStyle='black';ctx.fillRect(0,0,w,w)
 function uv(x,y){return [w*.5*(1+Math.sin(x)*Math.cos(y)),w*.5*(1+Math.sin(y))]}
 // Red channel = worn village roads & clearings.
 // Green channel = subtle contact AO grounding under always-present base structures.
 ctx.globalCompositeOperation='screen'
 function clearing(x,y,r,intensity){
  const [u,v]=uv(x,y),range=w*.5*r,g=ctx.createRadialGradient(u,v,0,u,v,range)
  g.addColorStop(0,'rgba(255,0,0,'+intensity+')')
  g.addColorStop(.44,'rgba(255,0,0,'+intensity*.80+')')
  g.addColorStop(.76,'rgba(255,0,0,'+intensity*.24+')')
  g.addColorStop(1,'rgba(255,0,0,0)')
  ctx.fillStyle=g;ctx.fillRect(u-range,v-range,2*range,2*range)
 }
 function anchorAO(x,y,r,intensity){
  const [u,v]=uv(x,y),range=w*.5*r,g=ctx.createRadialGradient(u,v,range*.22,u,v,range)
  g.addColorStop(0,'rgba(0,255,0,'+intensity+')')
  g.addColorStop(.52,'rgba(0,255,0,'+intensity*.65+')')
  g.addColorStop(1,'rgba(0,255,0,0)')
  ctx.fillStyle=g;ctx.fillRect(u-range,v-range,2*range,2*range)
 }
 function route(a,b,amplitude,width){
  ctx.beginPath();ctx.moveTo(...uv(...a))
  for(let i=1;i<=120;i++){
   const f=i/120,x=a[0]+(b[0]-a[0])*f+amplitude*Math.sin(Math.PI*f),y=a[1]+(b[1]-a[1])*f+.39*amplitude*Math.sin(2*Math.PI*f)
   ctx.lineTo(...uv(x,y))
  }
  ctx.lineCap=ctx.lineJoin='round'
  for(let i=6;i>=1;i--){
   ctx.lineWidth=w*.5*width*(.34+i*.30)
   ctx.strokeStyle='rgba(255,0,0,'+(i===6?.07:.68-i*.105)+')'
   ctx.stroke()
  }
 }
 for(let i=0;i<4;i++){route(sites[4],sites[i],.035,.029);clearing(...sites[i],i===3?.167:.092,.84)}
 clearing(...sites[4],.112,.97)
 for(let [x,y,a,b] of [[-.32,.45,-.29,.40],[-.15,.55,-.094,.499],[.022,.312,.046,.386],[-.38,.29,-.302,.393],[-.34,.57,-.29,.40],[.154,.363,.138,.365],[.3,.36,.225,.33],[.175,.27,.12,.34],[.03,.62,-.09,.61]]){
  route([x,y],[a,b],.009,.019);clearing(x,y,.084,.70)
 }
 route(sites[3],[-.095,-.21],.046,.026)
 route([-.53,.32],[-.89,.26],.016,.016)
 // Grounding contact shadows only under always-present base structures (never growth slots).
 for(let [x,y,r,k] of [
  [-.32,.45,.076,.62],[-.15,.55,.088,.66],[.022,.312,.072,.60],
  [-.38,.29,.060,.58],[-.34,.57,.054,.55],[.154,.363,.052,.55],
  [sites[3][0],sites[3][1],.132,.56],[sites[4][0],sites[4][1],.068,.62],
  [-.60,.31,.095,.46],[-.57,.432,.095,.46],[.31,.36,.082,.58],[.252,.434,.068,.54],
  [-.211,.687,.056,.48],[-.095,-.21,.048,.46]
 ])anchorAO(x,y,r,k)
 ctx.globalCompositeOperation='source-over'
 const map=new T.CanvasTexture(d);map.flipY=false;map.anisotropy=4;return map
}

const bumpHelpers=`
vec3 atBumpNormal(vec3 n, vec3 vPos, float h, float strength, float maxTilt){
 vec3 px=-dFdx(vPos);
 vec3 py=-dFdy(vPos);
 vec3 r1=cross(py,n);
 vec3 r2=cross(n,px);
 float det=dot(px,r1);
 if(abs(det)<1e-8)return n;
 vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)/max(abs(det),1e-8);
 vec3 tilt=grad*strength;
 float tLen=length(tilt);
 tilt*=maxTilt/sqrt(tLen*tLen+maxTilt*maxTilt+1e-8);
 return normalize(n-tilt);
}
`

const terrainGLSL=`
 #include <color_fragment>
 vec3 atP0=normalize(sphereLocal);
 vec2 atShoreUv=atP0.xy+vec2(.36,-.53)*atP0.z;
 vec2 atSoilUv=atP0.zy+vec2(-.76,.41)*atP0.x;
 vec2 atTopUv=atP0.xz+vec2(.44,-.62)*atP0.y;

 // Multi-scale domain-warped patches balanced to keep lively local variation without carpet noise.
 vec4 atMacroA=texture2D(patterns,atShoreUv*2.35);
 vec4 atMacroB=texture2D(patterns,atSoilUv*5.35+(atMacroA.rg-.5)*.085);
 vec4 atMeso=texture2D(patterns,atShoreUv*10.4+(atMacroB.rg-.5)*.045);
 vec4 atMicro=texture2D(patterns,atTopUv*14.5+(atMeso.rg-.5)*.03);

 // Very gentle drifting cloud veil (keeps the island crisp and mid-value under directional lighting).
 vec2 atCloudUv=atShoreUv*.82+vec2(simTime*.0075,-simTime*.0048);
 float atCloudSample=.64*texture2D(patterns,atCloudUv).r+.36*texture2D(patterns,atCloudUv*1.8+vec2(.37,-.21)).g;
 float atCloud=1.-.055*smoothstep(.54,.88,atCloudSample);

 float atRain=clamp(-climate,0.,1.);
 float atDry=clamp(climate,0.,1.);
 float atCoastNoise=.52*(atMacroB.g-.5)+.32*(atMeso.b-.5)+.16*(atMicro.g-.5);
 float atD=altitude+.024*atCoastNoise;

 // Balanced pastoral palette: richer pine-shadow greens & heather scrub over muted moss
 // so dirt roads and exposed rock read with clear natural boundaries.
 float atPrairie=clamp(.52*atMacroA.r+.30*atMacroB.r+.18*atMeso.r,0.,1.);
 float atClump=clamp(.56*atMeso.g+.44*atMacroB.b,0.,1.);
 float atDryPatch=smoothstep(.52,.90,.60*atMacroA.r+.40*atMacroB.g)*.44;
 vec3 atPineShadow=vec3(.074,.167,.143);
 vec3 atMidMeadow=vec3(.153,.323,.220);
 vec3 atSunMeadow=vec3(.355,.468,.256);
 vec3 atGrassGrey=vec3(.355,.376,.239);

 vec3 atMeadow=mix(atPineShadow,atMidMeadow,smoothstep(.16,.56,atPrairie));
 atMeadow=mix(atMeadow,atSunMeadow,smoothstep(.44,.85,atPrairie*.62+atClump*.38)*.72);
 atMeadow=mix(atMeadow,atGrassGrey,atDryPatch);
 // Break up barren wasteland flats with subtle dark-pine heather & olive scrub pockets.
 float atHeatherMask=smoothstep(.46,.78,.58*atMacroA.b+.42*atMacroB.r)*smoothstep(.048,.095,atD)*(1.-smoothstep(.24,.34,atD));
 atMeadow=mix(atMeadow,vec3(.217,.236,.245),atHeatherMask*.42);

 // Slope-driven bare rock exposure & scree boundary (zero screen-space derivative popping in VR).
 float atRockNoise=.045*(atMacroB.g-.5)+.028*(atMeso.b-.5);
 float atSlopeRock=smoothstep(.52,1.18,vSlope+atRockNoise*3.4);
 float atHighRock=smoothstep(.175,.315,atD+.032*(atMacroA.b-.5));
 float atRockExpo=clamp(max(atSlopeRock*.92,atHighRock*.76)*smoothstep(.008,.040,atD),0.,1.);
 float atScreeEdge=smoothstep(.06,.38,atRockExpo)*(1.-smoothstep(.42,.82,atRockExpo));
 float atStrata=.5+.5*sin(atD*145.+atMacroA.r*6.2+atMacroB.g*2.5);
 vec3 atSlateRock=mix(vec3(.235,.252,.248),vec3(.405,.388,.348),.55*atStrata+.45*atMacroB.g);
 vec3 atScree=mix(vec3(.305,.318,.252),vec3(.395,.365,.302),atClump);
 float atHighland=smoothstep(.095,.235,atD+.025*(atMacroA.b-.5));
 atMeadow=mix(atMeadow,vec3(.165,.247,.230),atHighland*.38);
 atMeadow=mix(atMeadow,atScree,atScreeEdge*.68);
 atMeadow=mix(atMeadow,atSlateRock,atRockExpo*.86);
 // Gentle climate response: rain deepens damp pine greens, dry warms uplands toward ochre.
 atMeadow=mix(atMeadow,vec3(.132,.286,.198),atRain*.38);
 atMeadow=mix(atMeadow,vec3(.49,.39,.225),atDry*.46);
 // Alpine polar frost.
 float atSnow=smoothstep(.888,.992,abs(atP0.y)+.034*(atMacroA.r-.5));
 atMeadow=mix(atMeadow,vec3(.785,.83,.82),atSnow);

 // Radiating village roads with crisp trodden-moss verge, compacted umber-ochre mud core, and grit.
 vec2 atErode=(atMacroB.rg+atMeso.rb-1.)*.0044+(atMicro.rg-.5)*.0014;
 vec4 atRoadTex=texture2D(roads,atP0.xy*.5+.5+atErode);
 float atWalked=atRoadTex.r*step(.22,atP0.z)*settlement;
 float atRoadEdge=smoothstep(.08,.34,atWalked+(atMeso.a-.5)*.20);
 float atRoadCore=smoothstep(.24,.76,atWalked+(atMeso.b-.5)*.22+(atMicro.a-.5)*.12);
 float atRoadVerge=clamp(atRoadEdge*(1.-atRoadCore)*1.35,0.,1.);
 vec3 atTroddenGrass=mix(vec3(.232,.272,.175),vec3(.312,.302,.198),atClump);
 vec3 atGravel=mix(vec3(.295,.238,.168),vec3(.545,.448,.312),.58*atMacroA.r+.42*atMacroB.g);
 float atRut=clamp(4.*atRoadEdge*(1.-atRoadCore),0.,1.);
 atGravel*=.88+.12*(1.-atRut);
 float atPebbles=smoothstep(.74,.90,.60*atMicro.b+.40*atMeso.b)*atRoadCore;
 atGravel=mix(atGravel,vec3(.62,.56,.46),atPebbles*.24);
 atMeadow=mix(atMeadow,atTroddenGrass,atRoadVerge*.82);
 atMeadow=mix(atMeadow,atGravel,atRoadCore);
 atMeadow*=1.-atRain*(.09+.14*atRoadCore);

 // Subtle damp soil & moss contact AO anchoring base buildings onto the village terrain.
 float atGroundAO=texture2D(roads,atP0.xy*.5+.5).g*step(.22,atP0.z)*settlement;
 atMeadow*=mix(1.,.72,atGroundAO*.62);

 // Coastal sand, subtle shingle, and damp tidal margin.
 float atShoreWet=(1.-smoothstep(-.002,.026,atD))*smoothstep(-.008,.002,atD);
 vec3 atDrySand=mix(vec3(.415,.365,.288),vec3(.745,.658,.488),.58*atMacroB.r+.42*atMacroA.g);
 vec3 atWetSand=vec3(.295,.258,.206)*(.84+.16*smoothstep(-.002,.024,atD));
 vec3 atSand=mix(atWetSand,atDrySand,smoothstep(.003,.032,atD+.008*(atMeso.b-.5)));
 float atGrassLine=smoothstep(.016,.076,atD+.024*(atMacroB.r-.5));
 // Thin patches of frost catch in hollows in the north. Keep paths and dry moorland legible.
 float rime=smoothstep(.60,.88,atMacroA.g*.48+atMeso.b*.42+atMicro.r*.1)*smoothstep(.18,.5,atP0.y);
 atMeadow=mix(atMeadow,vec3(.61,.709,.73),rime*.42*(1.-atDry)*(1.-atRoadCore));
 vec3 atLandColor=mix(atSand,atMeadow,atGrassLine);

 // Lively yet restrained surface variation (avoids both muddy flatness and chalky carpet noise).
 float atLandRelief=.46*atMacroB.g+.36*atMeso.b+.18*atMicro.g;
 float atLandAO=.92+.08*smoothstep(.0,.13,atD)*(.68+.32*atMacroA.b);
 atLandColor*=(.81+.20*atMacroB.g+.16*atMeso.b+.06*atMicro.g)*atLandAO;

 // Smooth low-frequency multi-axis ocean swells (.r/.g only — no dot-grid/raindrop high-freq noise).
 float atOcean=1.-smoothstep(-.005,.005,atD);
 float atWaveT=simTime*.068;
 vec4 atWave1=texture2D(patterns,atShoreUv*vec2(1.35,3.10)+vec2(-.22,.65)*atWaveT);
 vec4 atWave2=texture2D(patterns,atSoilUv*vec2(2.45,1.40)+vec2(-.48,.28)*atWaveT);
 vec4 atWave3=texture2D(patterns,atTopUv*vec2(1.90,2.30)+vec2(.32,-.41)*atWaveT);
 float atWaveH=.48*atWave1.r+.28*atWave2.g+.14*atWave1.g+.10*atWave3.g;
 float atChop=.50*atWave1.g+.30*atWave2.g+.20*atWave3.g;

 // Keep rich deep-blue abyssal darks while restoring luminous cerulean-teal & turquoise brightness.
 float atDepthNoise=.095*(atWave1.r-.5)+.035*(atWave2.r-.5);
 vec3 atSeaAbyss=vec3(.028,.086,.160);
 vec3 atSeaDeep=vec3(.058,.182,.265);
 vec3 atSeaShelf=vec3(.106,.295,.332);
 vec3 atSeaShallow=vec3(.232,.488,.456);
 vec3 atSea=mix(atSeaAbyss,atSeaDeep,smoothstep(-.60,-.25,atD+atDepthNoise));
 atSea=mix(atSea,atSeaShelf,smoothstep(-.28,-.09,atD+atDepthNoise*.65));
 atSea=mix(atSea,atSeaShallow,smoothstep(-.125,-.008,atD+.032*(atWave2.r-.5)));
 // Soft submerged sand warmth right under translucent coves (no dot caustics).
 atSea=mix(atSea,vec3(.295,.435,.378),smoothstep(-.028,-.001,atD)*.30);
 float atSubGlow=smoothstep(-.115,-.008,atD)*(.55+.45*atWave2.r)*(1.-smoothstep(-.006,.002,atD));
 atSea+=vec3(.026,.048,.044)*atSubGlow;
 // Gentle tonal motion from broad moving swells (zero static soil blotches).
 atSea+=vec3(.062,.088,.094)*(atChop-.48)+vec3(.028,.042,.048)*(atWave1.r-.5);

 // Broken, organic shoreline foam (replaces rigid parallel contour stripes).
 float atFoamLine=atD+.013+.011*(atWave1.r-.5)+.007*(atWave2.r-.5)+.0038*sin(simTime*1.38+atWave1.r*5.4);
 float atLace=1.-smoothstep(.001,.013,abs(atFoamLine));
 float atOuterLap=(1.-smoothstep(.001,.008,abs(atFoamLine+.019+.012*(atWave2.r-.5))))*smoothstep(.42,.76,atWave3.r);
 float atCrest=clamp((atLace+.48*atOuterLap)*smoothstep(.24,.70,.60*atChop+.40*atWave1.r),0.,1.);
 atSea=mix(atSea,vec3(.755,.832,.804),atCrest);

 vec3 atTerrainTint=mix(atLandColor,atSea,atOcean)*atCloud;
 diffuseColor.rgb=pow(max(atTerrainTint,vec3(.01)),vec3(2.2));
`

const terrainNormals=`
 #include <normal_fragment_maps>
 float atLandBumpH=atLandRelief-.30*atRoadCore-.16*atRoadVerge-.14*atGrassLine*(1.-atGrassLine)+atRockExpo*.26*atStrata;
 vec3 atLandN=atBumpNormal(normal,vViewPosition,atLandBumpH,.0011,.11);
 vec3 atWaveN=atBumpNormal(normal,vViewPosition,atWaveH,.009,.14);
 normal=normalize(mix(atLandN,atWaveN,atOcean*(1.-atCrest*.60)));
`

const glints=`
 vec3 atEyeRay=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
 #if NUM_DIR_LIGHTS > 0
  vec3 atKeyDir=directionalLights[0].direction;
 #else
  vec3 atKeyDir=normalize(vec3(-.7,.35,.55));
 #endif
 float atFront=clamp(dot(nonPerturbedNormal,atKeyDir),0.,1.);
 float atSunVis=smoothstep(-.05,.24,dot(nonPerturbedNormal,atKeyDir));
 float atNdv=clamp(dot(normal,atEyeRay),0.,1.);
 float atSphereRim=max(1e-5,1.-clamp(dot(nonPerturbedNormal,atEyeRay),0.,1.));
 float atOmNdv=1.-atNdv;
 float atFresnel=.025+.975*atOmNdv*atOmNdv*atOmNdv*atOmNdv;

 // Subtle sky Fresnel reflection on gently undulating ocean swells.
 vec3 atReflDir=reflect(-atEyeRay,normal);
 float atHorizon=smoothstep(-.25,.55,atReflDir.y);
 float atSunAlign=max(1e-5,dot(atReflDir,atKeyDir));
 vec3 atSkyRefl=mix(vec3(.016,.042,.072),vec3(.078,.142,.188),atHorizon);
 atSkyRefl+=vec3(.112,.076,.034)*pow(atSunAlign,3.5)*atSunVis;
 outgoingLight+=atOcean*(1.-atCrest*.72)*atSkyRefl*atFresnel*.52*atCloud;

 // Smooth golden solar sheen & soft wave-facet highlights (no pin-dot raindrop flares).
 vec3 atSunPath=normalize(atEyeRay+atKeyDir);
 float atNdh=max(1e-5,dot(normal,atSunPath));
 float atSheen=pow(atNdh,18.)*.085;
 float atGlint=pow(atNdh,68.)*(.28+.72*smoothstep(.34,.82,atChop))*.30;
 float atPeak=pow(atNdh,165.)*(.30+.70*atChop)*.36;
 float atFoamDamp=1.-atCrest*.65;
 outgoingLight+=atOcean*atSunVis*atFoamDamp*atCloud*vec3(1.,.775,.458)*(atSheen+atGlint+atPeak);

 // Faint sheen on damp receding tidal sand.
 float atWetSheen=atShoreWet*(1.-atOcean)*atSunVis*(.028+.08*pow(atNdh,42.));
 outgoingLight+=vec3(.92,.80,.62)*atWetSheen*atCloud;

 // Restrained planetary atmospheric limb scattering (cool slate-sky + warm sunward graze).
 float atFrontSafe=max(1e-5,atFront);
 outgoingLight+=vec3(.082,.152,.206)*pow(atSphereRim,3.6)*(.45+.90*atFront);
 outgoingLight+=vec3(.068,.040,.014)*pow(atSphereRim,4.4)*pow(atFrontSafe,1.6);

 // Warm hearth firelight bounce anchored at village center sites[4].
 float atHearth=smoothstep(.915,1.,1.-length(atP0.xy-vec2(-.127,.408)))*max(0.,atP0.z);
 float atFlicker=.82+.18*sin(simTime*8.7)+.09*sin(simTime*19.3);
 outgoingLight+=vec3(.112,.047,.010)*atHearth*atFlicker*flame;
`

export function coast(root,elevation,sites){
 const geo=new T.IcosahedronGeometry(1,74),pos=geo.attributes.position,heights=new Float32Array(pos.count),slopes=new Float32Array(pos.count),tmp=new T.Vector3()
 const e1=new T.Vector3(),e2=new T.Vector3(),q=new T.Vector3(),eps=.012
 for(let i=0;i<pos.count;i++){
  tmp.fromBufferAttribute(pos,i).normalize();let h=elevation(tmp);heights[i]=h
  if(Math.abs(tmp.y)<.95)e1.set(-tmp.z,0,tmp.x).normalize();else e1.set(1,0,0)
  e2.crossVectors(tmp,e1).normalize()
  const dh1=elevation(q.copy(tmp).addScaledVector(e1,eps).normalize())-elevation(q.copy(tmp).addScaledVector(e1,-eps).normalize())
  const dh2=elevation(q.copy(tmp).addScaledVector(e2,eps).normalize())-elevation(q.copy(tmp).addScaledVector(e2,-eps).normalize())
  slopes[i]=Math.hypot(dh1,dh2)/(2*eps)
  let r=.986+.023*T.MathUtils.smoothstep(h,-.016,.031);pos.setXYZ(i,tmp.x*r,tmp.y*r,tmp.z*r)
 }
 geo.setAttribute('elev',new T.BufferAttribute(heights,1))
 geo.setAttribute('slope',new T.BufferAttribute(slopes,1))
 const uniforms={flame:{value:1},settlement:{value:1},simTime:{value:0},climate:{value:0},patterns:{value:minerals()},roads:{value:tracks(sites)}}
 const mat=new T.MeshLambertMaterial()
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader='attribute float elev; attribute float slope; varying vec3 sphereLocal; varying float altitude; varying float vSlope;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n sphereLocal=position; altitude=elev; vSlope=slope;')
  shader.fragmentShader='varying vec3 sphereLocal; varying float altitude; varying float vSlope; uniform float simTime,climate,settlement,flame; uniform sampler2D patterns,roads;\n'+bumpHelpers+'\n'+shader.fragmentShader.replace('#include <color_fragment>',terrainGLSL).replace('#include <normal_fragment_maps>',terrainNormals).replace('#include <opaque_fragment>',glints+'\n#include <opaque_fragment>')
 }
 const terrain=new T.Mesh(geo,mat);terrain.name='Coast';terrain.receiveShadow=true;root.add(terrain)
 return uniforms
}

const weatheredColor=`
 #include <color_fragment>
 float wLen=length(stoneUV);
 float wOnGlobe=smoothstep(.75,.90,wLen);
 float wAlt=wLen-1.008;
 float wLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
 float wMax=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
 float wMin=min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
 float wSat=(wMax-wMin)/max(wMax,1e-4);
 float wIsWindow=(diffuseColor.r>.57 && diffuseColor.g>.19 && diffuseColor.b<.134)?1.:0.;
 float wNeutral=(1.-smoothstep(.14,.34,wSat))*(1.-wIsWindow);
 float wIsSnow=wNeutral*smoothstep(.38,.62,wLuma)*wOnGlobe*smoothstep(.032,.085,wAlt);
 float wIsRock=wNeutral*(1.-wIsSnow*.85);
 float wIsPeak=wNeutral*wOnGlobe*smoothstep(.018,.066,wAlt);

 // Triplanar broad noise eliminates vertical stretching on steep cliffs.
 vec3 wRawN=cross(dFdx(stoneUV),dFdy(stoneUV));
 vec3 wLocN=dot(wRawN,wRawN)>1e-12?normalize(wRawN):vec3(0.,1.,0.);
 vec3 wTriW=abs(wLocN);wTriW*=wTriW;wTriW*=wTriW;
 wTriW/=max(wTriW.x+wTriW.y+wTriW.z,1e-4);
 vec4 wTX=texture2D(patterns,stoneUV.yz*6.2);
 vec4 wTY=texture2D(patterns,stoneUV.zx*6.2);
 vec4 wTZ=texture2D(patterns,stoneUV.xy*6.2);
 vec4 wBroad=wTX*wTriW.x+wTY*wTriW.y+wTZ*wTriW.z;
 vec4 wFine=.55*texture2D(patterns,(stoneUV.xy+stoneUV.z*vec2(.58,-.37))*18.5)+.45*texture2D(patterns,(stoneUV.zx+stoneUV.y*vec2(-.71,.54))*18.5);

 // Subtle horizontal geological strata & fissure tone on rocks and mountains.
 float wStrata=sin(wAlt*210.+wBroad.r*5.1+wBroad.g*2.2)*.5+.5;
 float wRockTex=.44*wBroad.g+.28*wFine.b+.28*wStrata;
 float wRockGrain=.79+.35*wRockTex;
 float wFissure=.88+.12*smoothstep(.08,.54,wStrata);
 float wMatGrain=.89+.21*(.64*wBroad.g+.36*wFine.g);
 float wSnowGrain=.93+.12*wBroad.r;

 float wGain=mix(wMatGrain,wRockGrain*wFissure,wIsRock);
 wGain=mix(wGain,wSnowGrain,wIsSnow);
 float wGrey=dot(diffuseColor.rgb,vec3(.28,.61,.11));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(wGrey),mix(.04,.10,wIsRock))*wGain;

 // Subtle mossy pine-slate grounding on lower boulders and cliff bases.
 vec3 wRadDir=stoneUV/max(wLen,1e-4);
 float wUpFace=smoothstep(.45,.90,abs(dot(wLocN,wRadDir)));
 float wMossBase=wIsRock*wOnGlobe*(1.-smoothstep(.002,.040,wAlt))*wUpFace;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.072,.102,.068),wMossBase*.22);

 // Restrained ground-contact AO seats rocks, masonry, and foundations cleanly.
 float wContactAO=mix(1.,.80+.20*smoothstep(-.002,.024,wAlt),wOnGlobe*(.30+.70*wIsRock)*(1.-wIsWindow));
 diffuseColor.rgb*=wContactAO;

 // Preserve warm amber glowing windows and altar accents.
 if(wIsWindow>.5)totalEmissiveRadiance+=diffuseColor.rgb*.76;
`

const weatheredNormals=`
 #include <normal_fragment_maps>
 // Soften harsh low-poly triangle pops on mountains, boulders, and snow peaks
 // by blending a restrained share of the smooth radial planet normal.
 float wPlanetLen=length(vPlanetUp);
 vec3 wUpV=wPlanetLen>1e-4?vPlanetUp/wPlanetLen:normal;
 float wFaceUp=dot(normal,wUpV);
 float wSoftAmt=wOnGlobe*smoothstep(-.15,.45,wFaceUp)*(wIsRock*.11+wIsPeak*.10+wIsSnow*.11);
 vec3 wSoftN=normalize(mix(normal,wUpV,clamp(wSoftAmt,0.,.24)));

 // Add fine geological ledges/cracks to rock & gentle tactile grain to wood/roofs.
 float wBumpH=mix(.60*wBroad.g+.40*wFine.g,.42*wBroad.g+.28*wFine.b+.30*wStrata,wIsRock);
 float wBumpStr=(.0022*wIsRock+.0006*wIsSnow+.0004*(1.-wNeutral)*(1.-wIsWindow));
 float wBumpMax=mix(.06,.26,wIsRock);
 normal=atBumpNormal(wSoftN,vViewPosition,wBumpH,wBumpStr,wBumpMax);
`

export function weathered(mat){
 mat.onBeforeCompile=shader=>{
  shader.uniforms.patterns={value:minerals()}
  shader.vertexShader='varying vec3 stoneUV; varying vec3 vPlanetUp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n stoneUV=position; vPlanetUp=normalMatrix*normalize(position+vec3(0.,1e-6,0.));')
  shader.fragmentShader='varying vec3 stoneUV; varying vec3 vPlanetUp; uniform sampler2D patterns;\n'+bumpHelpers+'\n'+shader.fragmentShader.replace('#include <color_fragment>',weatheredColor).replace('#include <normal_fragment_maps>',weatheredNormals)
 }
 return mat
}

