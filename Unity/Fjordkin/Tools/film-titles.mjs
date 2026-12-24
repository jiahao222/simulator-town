export function titles(fps){
let ass='[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\nScaledBorderAndShadow: yes\n'+
 '[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'+
 'Style: Title,Microsoft YaHei,42,&H00F0F5F7,&H00000000,&H6809090B,&H6609090B,-1,0,0,0,100,100,1,0,1,1,1,7,0,0,0,1\n'+
 'Style: Caption,Microsoft YaHei,42,&H00F2F5F7,&H00000000,&H660D1318,&H66000000,0,0,0,0,100,100,1,0,1,1,1,5,0,0,0,1\n'+
 '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
const stamp=f=>{const cs=Math.round(f*100/fps);return '0:00:'+String(Math.floor(cs/100)).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')}
const emit=(a,b,z,style,txt)=>{ass+='Dialogue: '+[z,stamp(a),stamp(b),style,'',0,0,0,'',txt].join(',')+'\n'}
function rect(a,b,x,y,w,h,color,alpha='00'){
 emit(a,b,0,'Title','{\\p1\\pos('+x+','+y+')\\an7\\bord0\\shad0\\1c&H'+color+'&\\alpha&H'+alpha+'&}m 0 0 l '+w+' 0 '+w+' '+h+' 0 '+h)
}
return {rect,emit,get script(){return ass}}
}
