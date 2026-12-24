import {replaySaveSync,socialReport} from '../../../UE5/Fjordkin/Bridge/world.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const active=process.argv.includes('--active')
const run=active?'ActiveDays':'TenDays'
const cwd=fileURLToPath(new URL('../../../work/UnityBuild/'+run+'/',import.meta.url))
const out=fileURLToPath(new URL('../../../outputs/',import.meta.url))
const lines=active?['莉芙把野果装进篮子，送回营地','居民陆续把三捆柴送到火塘旁','芬恩起舞，同伴在火塘边取暖','托尔文测了野莓的含水量','妮娅检查木料，艾达在休息','食物见底，采集者还在路上','六批食物送回，营地有了余粮','芬恩编好了芦苇储物筒','妮娅试验浮沉，罗恩公开自己的心得','十天共送回 37 批食物和 14 批木料']:['奥斯卡检查枝材，测得硬度为 6 级','伊芙查看石泉，记住了泉池容量','妮娅开始试验材料的浮沉','伊芙把石泉的见闻告诉艾达','粮食吃紧，托尔文在火塘边默祷','芬恩去水边割取芦苇','芬恩编织储物筒，罗恩和妮娅一起踏舞','芦苇储物筒制成，可以装野莓、草药和枯枝','罗恩和妮娅轮换照看同伴','艾达把从伊芙那里听来的石泉见闻告诉罗恩']
const days=lines.map((event,i)=>{
 const report=JSON.parse(readFileSync(cwd+'end'+(i+1)+'.json'))
 assert.equal(report.day,i+2);assert.equal(report.save.save.steps,(i+1)*180);assert.equal(report.ai.used,0)
 const r=replaySaveSync(report.save.save);assert(r.ok)
 assert.deepEqual(JSON.parse(JSON.stringify(socialReport(r.t))),report.social)
 if(active){
  assert.deepEqual(JSON.parse(JSON.stringify(r.t.knowledge.deliveries)),report.deliveries)
  assert.equal(report.seed,61)
 }
 return {day:i+1,event,...(active?{received:{food:report.deliveries.food,wood:report.deliveries.wood}}:{}),food:+r.t.food.toFixed(2),timber:+r.t.wood.toFixed(2),people:r.t.count,completed:report.social.stats.completed,
  transfers:report.social.lab?.transfers?.filter(m=>m.day===i+1)||[],replayed:true}
})
const last=JSON.parse(readFileSync(cwd+'end10.json'))
writeFileSync(out+'Fjordkin-'+run+'.json',JSON.stringify({...(active?{deliveries:last.deliveries}:{}),seed:last.seed,steps:1800,days,report:last.social,save:last.save.save},null,2))
function time(t){
 const n=Math.round(t*100)
 return '0:00:'+String(Math.floor(n/100)).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')
}
for(const speed of [100,10]){
 let file=`[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Day,Microsoft YaHei,46,&H00FAFBFE,&H00000000,&H4409090C,&H88000000,-1,0,0,0,100,100,1,0,1,1,1,7,0,0,0,1
Style: Rate,Georgia,39,&H009FD5FA,&H00000000,&H44000000,&H88000000,-1,0,0,0,100,100,1,0,1,0,1,7,0,0,0,1
Style: Note,Microsoft YaHei,43,&H00FAFBFE,&H00000000,&H7706090F,&H88000000,0,0,0,0,100,100,1,0,1,1,1,2,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
 const day=1800/63/speed
 for(let i=0;i<10;i++){
  const start=time(i*day),end=time((i+1)*day)
  const add=(z,style,text)=>file+='Dialogue: '+z+','+start+','+end+','+style+',,0,0,0,,'+text+'\n'
  function rect(x,y,w,h,color,alpha){
   add(0,'Day','{\\p1\\pos('+x+','+y+')\\an7\\bord0\\shad0\\1c&H'+color+'&\\alpha&H'+alpha+'&}m 0 0 l '+w+' 0 '+w+' '+h+' 0 '+h)
  }
  rect(54,48,326,86,'100E09','46')
  rect(54,48,5,86,'83C6F6','00')
  add(1,'Day','{\\pos(80,62)}第 '+String(i+1).padStart(2,'0')+' 日')
  add(1,'Rate','{\\pos(250,69)}'+speed+'×')
  for(let j=0;j<10;j++)rect(54+j*33,142,29,5,j<=i?'83C6F6':'EEECE2',j<=i?'00':'95')
  if(speed===10){
   const w=lines[i].length*40+100
   rect(Math.round(960-w/2),939,w,86,'110F0A','41')
   add(1,'Note','{\\pos(960,1008)\\fad(95,95)}'+lines[i])
  }
 }
 const ass=speed+'x.ass'
 writeFileSync(cwd+ass,file)
 const vf=(speed===100?"select='eq(mod(n,10),9)',setpts=N/(63*TB),":'')+'ass='+ass+',format=yuv420p'
 const args=['-loglevel','error','-y','-framerate','63','-i','day%04d.jpg','-vf',vf,'-frames:v',speed===10?'1800':'180','-c:v','libx264','-preset','veryfast','-crf',speed===10?'17':'16','-movflags','+faststart','-an',out+'Fjordkin-'+run+'-'+speed+'x.mp4']
 execFileSync('ffmpeg',args,{cwd,windowsHide:true,stdio:'inherit'})
 console.log('Rendered',speed,'times')
}
