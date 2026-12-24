Shader "Fjordkin/Veil" {
SubShader {
 Tags {"Queue"="Transparent+4" "RenderType"="Transparent" "IgnoreProjector"="True"}
 Pass {
 Blend SrcAlpha OneMinusSrcAlpha
 ZWrite Off Cull Off
 CGPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_instancing
 #include "UnityCG.cginc"
 struct vtx {float4 vertex:POSITION;half4 color:COLOR;float2 uv:TEXCOORD0;UNITY_VERTEX_INPUT_INSTANCE_ID};
 struct pix {float4 clip:SV_POSITION;half4 color:COLOR;float2 uv:TEXCOORD0;UNITY_VERTEX_OUTPUT_STEREO};
 pix vert(vtx v){
    pix o;
    UNITY_SETUP_INSTANCE_ID(v);
    UNITY_INITIALIZE_OUTPUT(pix,o);
    UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
    o.clip=UnityObjectToClipPos(v.vertex);o.color=v.color;o.uv=v.uv;return o;
 }
 half4 frag(pix i):SV_Target{
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
    half fade=saturate(1-dot(i.uv,i.uv));return half4(i.color.rgb,i.color.a*fade*fade);
 }
 ENDCG
 }
}
}
