Shader "Fjordkin/Dusk" {
Properties { _Dye ("Color", Color)=(1,1,1,1) _Mode ("Sky or soft disc", Float)=0 }
SubShader {
 Tags {"Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True"}
 Pass {
 Blend SrcAlpha OneMinusSrcAlpha
 ZWrite Off Cull Off
 CGPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_instancing
 #include "UnityCG.cginc"
 half4 _Dye;
 float _Mode;
 struct vtx {float4 vertex:POSITION; float2 uv:TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID};
 struct pix {float4 clip:SV_POSITION; float3 p:TEXCOORD0;float2 uv:TEXCOORD1;UNITY_VERTEX_OUTPUT_STEREO};
 pix vert(vtx v){
   pix o;
   UNITY_SETUP_INSTANCE_ID(v);
   UNITY_INITIALIZE_OUTPUT(pix,o);
   UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
   o.clip=UnityObjectToClipPos(v.vertex);
   o.p=v.vertex.xyz;
   o.uv=v.uv;
   return o;
 }
 half4 frag(pix i):SV_Target{
   UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
   if (_Mode>.5){
     float d=length(i.uv-.5)*2;
     float a=_Mode<1.5?saturate(1-d*d):smoothstep(.85,.92,d)*(1-smoothstep(.94,1,d));
     return half4(_Dye.rgb,_Dye.a*a*a);
   }
   float3 p=normalize(i.p);
   float band=exp(-18*abs(p.y+.08+.035*sin(7*p.x)));
   half3 color=lerp(half3(.004,.009,.016),half3(.023,.053,.071),saturate(p.y+1.12));
   color+=band*half3(.043,.041,.03);
   float3 pos=p*159;
   float3 h=frac(floor(pos)*.1031);
   h+=dot(h,h.yzx+33.33);
   float rnd=frac((h.x+h.y)*h.z);
   float dust=1-smoothstep(.006,.05,dot(frac(pos)-.5,frac(pos)-.5));
   color+=dust*step(.957,rnd)*half3(.46,.38,.24);
   return half4(color,1);
 }
 ENDCG
 }
}
}
