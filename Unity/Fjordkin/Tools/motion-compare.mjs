// Overlay captions on two native takes. There is no frame generation or time warping.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const cwd=fileURLToPath(new URL('../../../work/UnityBuild/',import.meta.url))
const out=fileURLToPath(new URL('../../../outputs/Fjordkin-Motion-Compare',import.meta.url))
const fps=63
const cuts=[
 [35,42,520,2400,'A0','艾达与芬恩','递出食物，等同伴伸手接过',['Offer','Chat']],
 [34,41,770,55,'A7','莉芙','分拣野果，提篮转身，送回营地',['Pluck','Examine','Lift','Carry','SetDown']],
 [33,43,550,332,'A5','托尔文与艾达','两人商量轮换照看，先点头再开口',['Nod','Chat','Listen']]
]
import {titles} from './film-titles.mjs'
const captions=titles(fps),{rect,emit}=captions
const timeline=[]
let frames=0
const args=['-hide_banner','-loglevel','error','-y','-filter_complex_threads','6'],graph=[]
for(const [i,[old,id,n,start,actor,name,line,clips]] of cuts.entries()){
 const raw=readFileSync(cwd+'Shot'+id+'/motion.csv','utf8').trim().split(/\r?\n/)
 const keys=raw.shift().split(',')
 const rows=raw.map(line=>Object.fromEntries(line.split(',').map((v,k)=>[keys[k],k===1||k===2?v:+v])))
 const records=rows.filter(r=>r.id===actor)
 assert.equal(records.length,n)
 const beats=records.filter((r,j)=>records[j-1]?.clip!==r.clip).map(r=>[r.frame,r.clip])
 for(const clip of clips)assert(beats.some(b=>b[1]===clip),clip)
 if(id===41)assert(!beats.some(b=>b[1]==='Idle'))
 const spin=records.slice(1).map((r,j)=>Math.abs((540+r.yaw-records[j].yaw)%360-180)*fps)
 const stats={startTick:start,frame:frames,actor,name,beats,maxDegreesPerSecond:+Math.max(...spin).toFixed(1)}
 if(id===42){
  const peer=rows.filter(r=>r.id==='A1')
  const exchange=records.filter(r=>r.clip==='Offer')
  for(const r of exchange){
   const q=peer[r.frame]
   assert.equal(q.clip,'Receive')
   assert(Math.abs(q.phase-r.phase)<.001)
  }
  const touch=exchange.filter(r=>r.phase>=.42&&r.phase<=.68)
  assert(touch.length>0&&touch.every(r=>r.gap>=0&&r.hand>=0))
  stats.sharedFrames=exchange.length
  stats.contact={frames:touch.length,phase:[.42,.68],maxPalmGapMeters:Math.max(...touch.map(r=>r.gap)),maxObjectToNearestPalmMeters:Math.max(...touch.map(r=>r.hand))}
 }
 timeline.push(stats)
 for(const [j,shot] of [old,id].entries()){
  const input=i*2+j
  readFileSync(cwd+'Shot'+shot+'/day'+String(n-1).padStart(4,'0')+'.jpg')
  args.push('-framerate',String(fps),'-i','Shot'+shot+'/day%04d.jpg')
  graph.push('['+input+':v]trim=end_frame='+n+',setpts=PTS-STARTPTS,crop=960:1080:480:0,setsar=1[v'+input+']')
 }
 graph.push('[v'+(2*i)+'][v'+(2*i+1)+']hstack=inputs=2[a'+i+']')
 const w=(name.length+line.length)*44+144
 rect(frames,frames+n,960-w/2,944,w,85,'140F09','30')
 emit(frames,frames+n,2,'Caption','{\\pos(960,986)\\1c&H96D5FD&}'+name+'    {\\1c&HF0F6FA&}'+line)
 frames+=n
}
rect(0,frames,958,0,4,944,'18120B','20')
rect(0,frames,958,1029,4,51,'18120B','20')
for(let i=0;i<2;i++){
 const x=40+960*i
 rect(0,frames,x,37,212,72,'140F09','40')
 rect(0,frames,x,37,5,72,i?'8BD5FD':'BFBAB6')
 emit(0,frames,1,'Title','{\\pos('+(x+21)+',51)}'+(i?'调整后':'调整前')+'  {\\fs30\\1c&HD0D0D0&}1×')
}
writeFileSync(cwd+'motion-compare.ass',captions.script)
graph.push('[a0][a1][a2]concat=n=3:v=1:a=0,ass=motion-compare.ass,format=yuv420p')
execFileSync('ffmpeg',[...args,'-filter_complex',graph.join(';'),'-r',String(fps),'-frames:v',String(frames),'-c:v','libx264','-preset','veryfast','-crf','16','-movflags','+faststart','-an',out+'.mp4'],{cwd,stdio:'inherit',windowsHide:true})
writeFileSync(out+'.json',JSON.stringify({seed:61,mode:'offline',apiCalls:0,fps,frames,timeline},null,2))
console.log('Verified',frames,'frames',JSON.stringify(timeline))
