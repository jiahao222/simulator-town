Shader "Fjordkin/Atlas" {
SubShader {
 Tags {"Queue"="Geometry" "RenderType"="Opaque"}
 Pass {
 Cull Back
 CGPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_instancing
 #include "UnityCG.cginc"
 float4 _Wet[6],_Flash;float _WorldRadius;
 struct vtx{float4 vertex:POSITION;float3 normal:NORMAL;float4 color:COLOR;float2 uv:TEXCOORD0;UNITY_VERTEX_INPUT_INSTANCE_ID};
 struct pix{float4 clip:SV_POSITION;half3 c:COLOR;float3 p:TEXCOORD0;float3 n:TEXCOORD1;float3 eye:TEXCOORD2;float3 site:TEXCOORD3;float2 data:TEXCOORD4;UNITY_VERTEX_OUTPUT_STEREO};
 pix vert(vtx v){
    pix o;UNITY_SETUP_INSTANCE_ID(v);UNITY_INITIALIZE_OUTPUT(pix,o);UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
    o.clip=UnityObjectToClipPos(v.vertex);
    o.site=mul(unity_ObjectToWorld,v.vertex).xyz;
    o.c=v.color.rgb;o.n=UnityObjectToWorldNormal(v.normal);
    o.p=v.vertex.xyz+float3(0,_WorldRadius,0);
    o.eye=_WorldSpaceCameraPos-o.site;o.data=v.uv;return o;
 }
 float hash(float2 p){float3 q=frac(p.xyx*.1031);q+=dot(q,q.yzx+31.32);return frac((q.x+q.y)*q.z);}
 float grain(float2 p){
   float2 u=frac(p);u=u*u*(3-2*u);float2 f=floor(p);
   return lerp(lerp(hash(f),hash(f+float2(1,0)),u.x),lerp(hash(f+float2(0,1)),hash(f+1),u.x),u.y);
 }
 half4 frag(pix i):SV_Target{
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
    float3 n=normalize(i.n),eye=normalize(i.eye);
    float3 pole=normalize(i.p);
    float3 sun=normalize(float3(-.57,.69,-.43));
    float3 outward=normalize(mul((float3x3)unity_ObjectToWorld,pole));
    float face=saturate(dot(outward,eye));
    float key=dot(sun,n);
    float2 xz=i.p.xz+i.p.y*float2(.54,-.68);
    float f=grain(xz*.68)+.43*grain(xz*2.2);
    float h=i.data.x+(f-.71)*.52;
    float local=smoothstep(_WorldRadius-12,_WorldRadius-1,i.p.y);
    half3 c=i.c*(.62+.4*f+.25*local*grain(xz*6.3));
    c*=1-local*.28*grain(xz*16.1);
    half glint=0;
    if(h<.28){
      float coast=smoothstep(-4.1,.05,h);
      float wave=sin(h*11+2.2*_Time.y+f*5);
      half3 sea=lerp(half3(.006,.029,.057),half3(.023,.184,.186),coast);
      half swell=grain(xz*float2(.88,3.7)+_Time.y*.43);
      sea+=half3(.004,.014,.026)*(swell+wave*.3);
      sea+=half3(.31,.46,.43)*smoothstep(.39,.95,wave)*smoothstep(-.97,-.05,h);
      c=lerp(sea,c,smoothstep(-.08,.2,h));
      glint=pow(saturate(dot(n,normalize(eye+sun))+.028*(swell-.6)),58)*.51;
    }
    float wet=0;
    [unroll]for(int j=0;j<6;j++){
      float3 delta=i.site-_Wet[j].xyz;
      wet=max(wet,saturate(1.35-dot(delta,delta)*_Wet[j].w)*step(.01,_Wet[j].w));
    }
    c*=lerp(half3(1,1,1),half3(.39,.59,.72),wet);
    float fade=smoothstep(-.22,.58,dot(sun,outward));
    c*=half3(.15,.21,.27)+fade*half3(.21,.22,.22)+saturate(key)*half3(1.05,.91,.67);
    c+=glint*half3(.96,.86,.71);
    float rim=pow(1-face,3.4);
    c+=half3(.093,.218,.32)*rim*(.35+.65*fade);
    float3 flash=(i.site-_Flash.xyz)*40;
    c+=_Flash.w*half3(.45,.68,1)/(1+dot(flash,flash));
    return half4(c,1);
 }
 ENDCG
 }
}
}
