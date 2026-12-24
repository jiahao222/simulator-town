// Cut only between recorded takes. The source frames are actual Unity cameras,
// one seeded offline simulation. Validate every named beat against the engine.
import {Session} from '../../../UE5/Fjordkin/Bridge/session.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('../../../work/UnityBuild/',import.meta.url))
const out=fileURLToPath(new URL('../../../outputs/',import.meta.url))
const shots=[
 [1,40,90,5,'A7','莉芙',[[41,'Pluck','摘野果'],[74,'Examine','分拣'],[87,'Lift','提篮'],[95,'Carry','回营'],[118,'SetDown','放下']]],
 [2,153,60,6,'A6','奥斯卡',[[154,'Gather','拾枝'],[180,'Lift','提起柴捆'],[187,'Carry','搬运'],[201,'SetDown','归堆']]],
 [7,331,60,6,'A5','托尔文与艾达',[[346,'Nod','点头应允'],[359,'Chat','轮换照看'],[372,'Listen','倾听']]],
 [5,426,76,5,'A1','芬恩',[[433,'Walk','走向空地'],[440,'Dance','起舞']]],
 [4,1042,68,6,'A1','芬恩',[[1043,'Carry','送来芦苇'],[1056,'Weave','编织储物筒']]],
 [3,2401,50,8,'A0','艾达与芬恩',[[2402,'Walk','靠近同伴'],[2416,'Offer','递出食物'],[2425,'Offer','双手接过'],[2434,'Chat','交谈']]]
]
const game=new Session(61,null,true,{radius:128})
const timeline=[],args=['-loglevel','error','-y','-filter_complex_threads','5'],streams=[]
let ass=`[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Shot,Microsoft YaHei,44,&H00FAFBFE,&H00000000,&H7706090F,&H88000000,-1,0,0,0,100,100,1,0,1,1,1,7,0,0,0,1
Style: Beat,Microsoft YaHei,40,&H00FAFBFE,&H00000000,&H7706090F,&H88000000,0,0,0,0,100,100,1,0,1,1,1,2,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
const stamp=f=>{const n=Math.round(f/63*100);return '0:00:'+String(Math.floor(n/100)).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')}
const emit=(a,b,z,style,txt)=>{ass+='Dialogue: '+[z,stamp(a),stamp(b),style,'',0,0,0,'',txt].join(',')+'\n'}
function rect(a,b,x,y,w,h,col,alpha){
 emit(a,b,0,'Shot',String.raw`{\p1\pos(${x},${y})\an7\bord0\shad0\1c&H${col}&\alpha&H${alpha}&}m 0 0 l ${w} 0 ${w} ${h} 0 ${h}`)
}
let offset=0,tick=0
for(const [id,start,len,samples,actor,name,beats] of shots){
 const end=offset+len*samples
 args.push('-framerate','63','-i','Shot'+id+'/day%04d.jpg')
 streams.push('['+streams.length+':v]trim=end_frame='+(end-offset)+',setpts=PTS-STARTPTS[v'+streams.length+']')
 readFileSync(cwd+'Shot'+id+'/day'+String(len*samples-1).padStart(4,'0')+'.jpg')
 const tags=[]
 while(tick<start+len){
  const f=game.step({seq:++tick,dt:.15873016})
  if(tick<=start)continue
  const p=f.people.find(p=>p.id===actor),at=offset+(tick-start-1)*samples
  if(tags.at(-1)?.day!==f.day)tags.push({day:f.day,at})
  const beat=beats.find(x=>x[0]===tick)
  if(beat){
   assert.equal(p.clip,beat[1],String(tick))
   if(beat[1]==='Offer')assert(f.people.find(a=>a.id===p.partner)?.clip==='Receive')
   timeline.push({tick,day:f.day,actor,task:p.task,op:p.atom,clip:p.clip,partner:p.partner,phase:p.phase,second:+(at/63).toFixed(2)})
  }
 }
 const w=244+name.length*43
 rect(offset,end,58,54,w,80,'160F09','45')
 rect(offset,end,58,54,5,80,'7DC7F3','00')
 for(const [i,item] of tags.entries()){
  emit(item.at,tags[i+1]?.at??end,1,'Shot','{\\pos(86,68)\\1c&H9BD6F8&}第 '+String(item.day).padStart(2,'0')+' 日')
  emit(item.at,tags[i+1]?.at??end,1,'Shot','{\\pos(260,68)}'+name)
 }
 const width=beats.reduce((n,b)=>n+b[2].length*41,0)+(beats.length-1)*76+96
 rect(offset,end,960-Math.round(width/2),941,width,83,'160F09','3A')
 for(const [i,b] of beats.entries()){
  const sequence=beats.map((beat,j)=>(j===i?'{\\1c&H83D2FF&}':'{\\1c&HDEDCD6&}')+beat[2]).join('  {\\1c&H958B7C&}·  ')
  const pos=k=>k===0?offset:k===beats.length?end:offset+(beats[k][0]-start-1)*samples
  emit(pos(i),pos(i+1),1,'Beat','{\\pos(960,1006)}'+sequence)
 }
 offset=end
}
assert.equal(game.used,0)
writeFileSync(out+'Fjordkin-Gestures.json',JSON.stringify({seed:61,apiCalls:game.used,frames:offset,fps:63,timeline},null,2))
writeFileSync(cwd+'gestures.ass',ass)
const filter=streams.join(';')+';'+streams.map((_,i)=>'[v'+i+']').join('')+'concat=n='+shots.length+':v=1:a=0,ass=gestures.ass,format=yuv420p'
execFileSync('ffmpeg',[...args,'-filter_complex',filter,'-r','63','-frames:v',String(offset),'-c:v','libx264','-preset','veryfast','-crf','16','-movflags','+faststart','-an',out+'Fjordkin-Gestures.mp4'],{cwd,windowsHide:true,stdio:'inherit'})
console.log('Verified',timeline.length,'moments in',offset,'frames')
