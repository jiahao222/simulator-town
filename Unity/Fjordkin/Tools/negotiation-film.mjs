// The event, speaker, time and on-screen clip must all agree with the
// simulation. Only the in-between days are omitted.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {titles} from './film-titles.mjs'
import assert from 'node:assert/strict'
const cwd=fileURLToPath(new URL('../../../work/UnityBuild/',import.meta.url))
const out=fileURLToPath(new URL('../../../outputs/',import.meta.url))
const report=JSON.parse(readFileSync(out+'Fjordkin-Negotiations.json','utf8')).worlds.find(w=>w.seed===61)
assert(report.replayMatched&&!report.apiCalls)
const cuts=[
 [61,6081,40,393,'propose','提出','莉芙向艾达提议，暂缓献祭','Chat','Listen'],
 [52,7191,113,378,'withdraw','撤回','莉芙转而主张节粮，收回了原先的提议','Ponder','Watch'],
 [63,9909,70,316,'propose','提出','妮娅向芬恩提议，省着用粮','Chat','Listen'],
 [74,10106,70,370,'accept','同意','芬恩点了点头，愿意继续商量','Nod','Listen'],
 [75,10282,71,374,'passTurn','交棒','妮娅看了看芬恩，让他接着说','Point','Nod'],
 [76,13358,52,370,'endTurn','结束','芬恩记下节粮的提议，两人结束商谈','Salute','Watch']
]
const captions=titles(63),{rect,emit}=captions,graphs=[],args=['-loglevel','error','-y','-filter_complex_threads','5']
let frame=0
for(const [i,[id,start,first,last,op,label,line,clip,reply]] of cuts.entries()){
 const e=report.events[i],end=frame+last-first
 assert.equal(e.op,op)
 assert.equal(e.tick-start,38)
 const records=readFileSync(cwd+'Shot'+id+'/motion.csv','utf8').trim().split(/\r?\n/).slice(1).map(v=>v.split(','))
 for(const [who,motion] of [[e.actor,clip],[e.peer,reply]]){
  assert(records.some(([f,id,move])=>+f>=first&&+f<last&&who===id&&motion===move),id+' '+who+' '+motion)
 }
 args.push('-framerate','63','-i','Shot'+id+'/day%04d.jpg')
 graphs.push('['+i+':v]trim=start_frame='+first+':end_frame='+last+',setpts=PTS-STARTPTS[v'+i+']')
 rect(frame,end,50,52,320,79,'160F09','38')
 rect(frame,end,50,52,5,79,'96D5FD')
 emit(frame,end,1,'Title','{\\pos(79,68)\\1c&H96D5FD&}第 '+e.day+' 日   {\\1c&HF5F8FD&}'+label)
 const width=Math.round((line.length*43+350)/2)*2
 rect(frame,end,960-width/2,937,width,86,'160F09','2B')
 emit(frame,end,1,'Caption','{\\pos(960,979)\\1c&H96D5FD&\\fs37}'+op+'     {\\1c&HF0F6FA&\\fs42}'+line)
 frame=end
}
writeFileSync(cwd+'negotiations.ass',captions.script)
graphs.push(cuts.map((_,i)=>'[v'+i+']').join('')+'concat=n='+cuts.length+':v=1:a=0,ass=negotiations.ass,format=yuv420p')
execFileSync('ffmpeg',[...args,'-filter_complex',graphs.join(';'),'-r','63','-frames:v',String(frame),'-c:v','libx264','-preset','veryfast','-crf','16','-movflags','+faststart','-an',out+'Fjordkin-Negotiations.mp4'],{cwd,stdio:'inherit',windowsHide:true})
console.log('Verified',cuts.length,'negotiation clips',frame,'frames')
