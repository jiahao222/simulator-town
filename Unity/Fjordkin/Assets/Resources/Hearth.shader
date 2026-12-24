Shader "Fjordkin/Hearth" {
Properties {
 _MainTex ("Hide", 2D) = "white" {}
 _Dye ("Dye", Color)=(1,1,1,1)
 _Mode ("0 vertex, 1 skin, 2 dye, 3 ember, 4 earth",Float)=0
}
SubShader {
 Tags {"RenderType"="Opaque" "Queue"="Geometry"}
 Pass {
 Cull Off
 CGPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_instancing
 #include "UnityCG.cginc"
 sampler2D _MainTex;
 float _Mode,_Burn;
 float4 _Dye, _FirePoint, _Pools[6],_Flash;
 struct vtx {float4 vertex:POSITION; float3 normal:NORMAL; half4 color:COLOR; float2 uv:TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID};
 struct pix {float4 clip:SV_POSITION; half3 light:COLOR0; half3 base:COLOR1; float2 uv:TEXCOORD0; float2 patch:TEXCOORD1; UNITY_VERTEX_OUTPUT_STEREO};
 pix vert(vtx v) {
   pix o;
   UNITY_SETUP_INSTANCE_ID(v);
   UNITY_INITIALIZE_OUTPUT(pix,o);
   UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
   if(_Mode>3.5){
     float lip=smoothstep(10.9,12.6,length(v.vertex.xy));
     v.vertex.z=lerp(v.vertex.z,min(v.vertex.z,-.84),lip);
   }
   o.clip=UnityObjectToClipPos(v.vertex);
   float3 p=mul(unity_ObjectToWorld,v.vertex).xyz;
   half3 n=UnityObjectToWorldNormal(v.normal);
   half key=saturate(dot(n,half3(-.63,.68,-.37))+.07);
   half rim=saturate(dot(n,half3(.31,.41,.84)));
   half edge=pow(1-saturate(abs(dot(n,normalize(_WorldSpaceCameraPos-p)))),3);
   float3 delta=(_FirePoint.xyz-p)*_FirePoint.w;
   half fire=3.8*_Burn/(1+dot(delta,delta)*.86);
   o.light=half3(.25,.33,.42)*(.78+.18*n.y)+key*half3(1.33,1.04,.65)+rim*half3(.32,.52,.73)+edge*.13
        +fire*half3(1,.29,.035)*(.68+.38*dot(n,normalize(delta+.0001)));
   if(_Mode>3.5){
     float wet=0;
     [unroll] for(int j=0;j<6;j++){
        float2 xz=(p.xz-_Pools[j].xy)*_Pools[j].z;
        wet=max(wet,saturate(1.65-1.7*dot(xz,xz))*_Pools[j].w);
     }
     o.light*=lerp(half3(1,1,1),half3(.34,.65,.86),wet);
   }
   float3 glow=(p-_Flash.xyz)*_FirePoint.w;
   o.light+=_Flash.w*half3(.46,.82,1)/(1+dot(glow,glow)*.14);
   o.uv=v.uv;
   o.patch=v.vertex.xy*12;
   o.base=(_Mode<.5||_Mode>3.5)?v.color.rgb:half3(1,1,1);
   return o;
 }
 half4 frag(pix i):SV_Target {
   UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
   half3 c=i.base;
   if(_Mode>2.5&&_Mode<3.5)return _Dye;
   if(_Mode>.5&&_Mode<2.5){
     c=tex2D(_MainTex,i.uv).rgb;
     if(_Mode>1.5)c=lerp(c,dot(c,half3(.3,.62,.08)).xxx,.7);
   }
   if(_Mode>3.5){
     float2 f=frac(i.patch*.37);
     half grass=frac(52.982*frac(dot(floor(i.patch),float2(.0671,.00584))));
     c*=half3(.83,.95,.9)*(.84+.22*grass+.07*f.x*f.y);
   }
   return half4(c*i.light*_Dye.rgb,1);
 }
 ENDCG
 }
}
}
