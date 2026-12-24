import {Vector4} from 'three'
// In desktop tracking, cut away only fragments in front of the followed resident.
// The depth test also keeps the terrain, shadows and the rest of the roof intact.
export const followWindow=new Vector4(0,0,0,0)
export function softenForeground(mat){
 const decorate=mat.onBeforeCompile
 const key=mat.customProgramCacheKey()
 mat.customProgramCacheKey=()=>key+'-tide-follow'
 mat.onBeforeCompile=function(shader,renderer){
  decorate.call(this,shader,renderer)
  shader.uniforms.followWindow={value:followWindow}
  shader.fragmentShader='uniform vec4 followWindow;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   if(followWindow.w>0. && gl_FragCoord.z<followWindow.z){
    vec2 d=(gl_FragCoord.xy-followWindow.xy)/followWindow.w;
    float edge=smoothstep(.60,1.12,length(d*vec2(1.28,1.)));
    float noise=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
    if(edge<=noise)discard;
   }`)
 }
 return mat
}
