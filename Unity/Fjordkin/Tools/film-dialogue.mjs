// Default run is a read-only rehearsal in JS. --render captures real Unity
// frames then assembles them. --assemble verifies and reuses existing takes.
import {Session} from '../../../UE5/Fjordkin/Bridge/session.mjs'
import {titles} from './film-titles.mjs'
import {readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,mkdtempSync} from 'node:fs'
import {YEAR_DAYS} from '../../../work/lifeJournal.js'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const cwd=join(root,'work','UnityBuild'),out=join(root,'outputs')
const exe=join(out,'Fjordkin-Windows','Fjordkin.exe')
const fps=63,samples=8,dt=.15873016
const names={Pledge:'许诺',Propose:'提议',Decline:'婉拒',Counter:'另提意见',Offer:'递水'}
const peers={Pledge:'Nod',Propose:'Consider',Decline:'Listen',Counter:'Consider',Offer:'Receive'}
const ops={Pledge:'promise',Propose:'propose',Decline:'decline',Counter:'counter',Offer:'give'}
const mode=process.argv[2]??'--check'
assert(['--check','--scan','--render','--assemble'].includes(mode),'--check | --scan [seeds...] | --render | --assemble')
function world(seed){return new Session(seed,null,true,{radius:128,focus:0})}
if(mode==='--scan'){
 const seeds=process.argv.length>3?process.argv.slice(3).map(Number):[12,61,71,110,120,737,763]
 for(const seed of seeds){
  const s=world(seed),found={}
  for(let tick=1;tick<=7000;tick++){
   s.t.tick(1/30);s.s.step(s.t)
   for(const p of s.t.people){
    const q=p.pursuit
    if(!q?.leader||q.stage!=='act'||q.age!==0)continue
    for(const {clips} of q.beats||[])if(Object.hasOwn(peers,clips[0]))(found[clips[0]]??=[]).push(tick)
   }
  }
  console.log(seed,JSON.stringify(found))
 }
 process.exit(0)
}

// A single timeline, selected by --scan. Verify the full Session, including
// completed outcomes, before letting the recorder create a single image.
const seed=71
const language=JSON.parse(readFileSync(join(out,'Fjordkin-Language.json'),'utf8'))
assert.equal(language.seed,seed)
const dialogue=language.calls.filter(e=>Number.isInteger(e.index)&&e.index>=0&&e.index<5)
assert.equal(dialogue.length,5)
const actions={Pledge:'许诺',Propose:'提议',Decline:'谢绝',Counter:'改提别的办法',Offer:'亲手递给对方'}
const subjects={'回礼':'回礼','缓祭':'暂缓献祭',water:'饮水'}
const requests=[
 [1763,'A5','A0','Pledge','回礼'],
 [2144,'A5','A7','Propose','缓祭'],
 [3140,'A7','A5','Decline','缓祭'],
 [3846,'A4','A2','Counter','缓祭'],
 [4750,'A4','A3','Offer','water']
]
const point=p=>[p.y/100,p.x/100]
const deg=Math.PI/180
function camera(frames,a,b){
 const mid=frames[Math.floor(frames.length/2)]
 const [x,z]=point(mid.people.find(p=>p.id===a)),[u,v]=point(mid.people.find(p=>p.id===b))
 const cx=(x+u)/2,cz=(z+v)/2,cy=.89
 // Shot 714: A1 skirts the pair on the north side in the rendered crowd.
 // Shoot from the southeast, clear of the crossing and the hearth smoke.
 const transfer=mid.people.find(p=>p.id===a).clip==='Offer'
 const candidates=[]
 // Unity yaw is clockwise from local +Z. Try both sides of the action axis.
 for(const side of transfer?[0]:[0,180])for(const drift of transfer?[0]:[0,12,-12,23,-23]){
  const yaw=transfer?-34:side+drift-Math.atan2(v-z,u-x)/deg
  const si=Math.sin(yaw*deg),co=Math.cos(yaw*deg)
  const pitch=transfer?21:10,el=pitch*deg,distance=transfer?3.46:3.62
  let risk=0
  for(const f of frames){
   const pos=p=>{const [px,pz]=point(p),dx=px-cx,dz=pz-cz
    return [co*dx-si*dz,si*dx+co*dz]}
   const actors=f.people.filter(p=>p.id===a||p.id===b).map(pos)
   for(const [sx,depth] of actors){
    for(const h of [0,1.86]){
     const localY=(h-cy)*Math.cos(el)+depth*Math.sin(el)
     const localZ=distance+depth*Math.cos(el)-(h-cy)*Math.sin(el)
     const vertical=localY/(localZ*Math.tan(21.5*deg))
     if(vertical<-.70||vertical>.83||Math.abs(sx)>.78*localZ*Math.tan(21.5*deg)*16/9)risk+=100
    }
   }
   for(const p of [...f.people,f.hands.hearth,f.hands.tree,...f.hands.items]){
    if(p.id===a||p.id===b)continue
    const [l,d]=pos(p)
    if(d< -distance||d>1.6)continue
    const r=p===f.hands.tree?1.05:p===f.hands.hearth?.85:.44
    for(const [ax,ad] of actors){
     const k=(distance+d)/(distance+ad)
     risk+=Math.max(0,r+.37*k-Math.abs(l-ax*k))*(d<ad?8:.4)
    }
   }
  }
  candidates.push({x:cx,y:cy,z:cz,yaw,pitch,distance,risk:risk/frames.length+Math.abs(drift)*.003})
 }
 return candidates.sort((a,b)=>a.risk-b.risk)[0]
}
function select(){
 const s=world(seed),cuts=[]
 s.step({seq:1,dt:0})
 const next=()=>s.step({seq:s.seq+1,dt})
 let tick=0
 for(const [first,actor,peer,clip,tag] of requests){
  const frames=[],start=first-8
  while(tick<start){next();tick++}
  const call=dialogue.find(e=>e.index===cuts.length)
  assert.equal(call.event.动作,actions[clip])
  assert.equal(call.event.议题,subjects[tag])
  assert.equal(call.line.length,call.characters)
  assert(!/[{}\\\r\n]/.test(call.line))
  let speaker,day,prior=-1,reply=-1,last=0
  while(tick<first+90){
   const f=next();tick++
   if(tick<first)continue
   const a=f.people.find(p=>p.id===actor),b=f.people.find(p=>p.id===peer)
   if(tick>first&&a.clip!==clip)break
   assert.equal(a.clip,clip,'Unexpected clip at '+tick)
   assert.equal(a.atom,ops[clip]);assert.equal(b.clip,peers[clip])
   assert.equal(a.partner,peer);assert.equal(b.partner,actor)
   assert(a.timed&&b.timed&&a.phase>=prior&&b.phase>=reply)
   assert(Math.hypot(a.look.x-b.x,a.look.y-b.y)<.01)
   assert(Math.hypot(b.look.x-a.x,b.look.y-a.y)<.01)
   if(clip==='Offer')assert.equal(a.phase,b.phase)
   if(!frames.length){
    day=f.day
    const q=s.t.people.find(p=>p.life.id===actor).pursuit
    const row=q.plan.program.find(x=>x[0]===a.atom)
    assert.equal(row[clip==='Offer'?2:1],tag)
    assert(a.phase<.04&&b.phase<.04)
    const name=p=>p.name.split('·')[0].trim()
    assert.equal(a.name,call.who)
    assert.equal(name(b),call.event.对方)
    assert(call.line.startsWith(name(b)))
    speaker=name(a)
   }
   prior=a.phase;reply=b.phase;last=tick;frames.push(f)
  }
  assert(prior>.90&&reply>.90&&frames.length>=24,'Incomplete motion '+clip)
  assert(s.t.knowledge.social.recent.some(e=>e.actor===actor&&e.peer===peer&&e.result==='completed'&&e.id===frames[0].people.find(a=>a.id===actor).task),'Unsettled '+clip)
  const ticks=last-start+2
  // A proposal can straddle midnight. The language log dates the actual commit.
  assert.equal(s.t.day,call.day)
  cuts.push({id:710+cuts.length,first,last,start,ticks,startDay:day,day:call.day,actor,peer,clip,reply:peers[clip],tag,
   languageIndex:call.index,speaker,listener:call.event.对方,label:call.line,
   // In the refusal take both walkers briefly overlap in screen space.
   // Enter at the first motion tick, retaining the complete refusal.
   camera:camera(frames,actor,peer),trim:(clip==='Decline'?first-start-1:4)*samples,end:(ticks-1)*samples})
 }
 assert.equal(s.used,0)
 return cuts
}
const cuts=select(),count=cuts.reduce((n,c)=>n+c.end-c.trim,0)
console.table(cuts.map(c=>({tick:c.first,day:c.day,actor:c.actor,peer:c.peer,clip:c.clip,reply:c.reply,caption:c.label,yaw:+c.camera.yaw.toFixed(2),risk:+c.camera.risk.toFixed(3)})))
console.log(count,'frames at',fps,'fps,',(count/fps).toFixed(2),'seconds')
if(mode==='--check')process.exit(0)

mkdirSync(cwd,{recursive:true})
const base=join(out,'Fjordkin-Dialogue')
if(existsSync(base+'.mp4')||existsSync(base+'.json')){
 const backup=mkdtempSync(join(cwd,'Dialogue-backup-'+Date.now()+'-'))
 for(const ext of ['.mp4','.json'])if(existsSync(base+ext))copyFileSync(base+ext,join(backup,'Fjordkin-Dialogue'+ext))
 console.log('Backup',backup)
}
if(mode==='--render'){
 assert(existsSync(exe),'Missing standalone build: '+exe)
 execFileSync('ffmpeg',['-version'],{windowsHide:true,stdio:'ignore'})
}
const captions=titles(fps),{rect,emit}=captions
let offset=0
const sources=[],filters=[]
for(const [index,c] of cuts.entries()){
 const folder='Shot'+c.id,total=c.ticks*samples
 const dir=join(cwd,folder),log=join(cwd,folder+'.log')
 if(mode==='--render'&&(!process.env.FJORD_TAKE||Number(process.env.FJORD_TAKE)===c.id)){
  const options={seed,start:c.start,ticks:c.ticks,samples,shot:c.id,...c.camera}
  delete options.risk
  console.log('Capturing',folder,c.label,total,'source frames')
  execFileSync(exe,['-screen-fullscreen','0','-screen-width','960','-screen-height','540',
    '-noaudio','-logFile',log,'-fjord-ten-days',...Object.entries(options).flatMap(([key,val])=>['-fjord-'+key,String(val)])],
    {cwd:join(out,'Fjordkin-Windows'),windowsHide:true,stdio:'inherit',timeout:900000})
  assert(readFileSync(log,'utf8').includes('FJORD_CAPTURE frames='+total+' dest='),'Incomplete capture: '+log)
 }
 const rows=readFileSync(join(dir,'motion.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
 for(const [id,clip] of [[c.actor,c.clip],[c.peer,c.reply]]){
  const records=rows.filter(r=>r[1]===id)
  assert.equal(records.length,total,folder+' frame count '+id)
  const segment=records.slice((c.first-c.start-1)*samples,(c.last-c.start)*samples)
  assert(segment.every(([frame,,motion],j)=>motion===clip&&Number(frame)===(c.first-c.start-1)*samples+j),folder+' discontinuity '+clip)
  assert(+segment[0][9]<.1&&+segment.at(-1)[9]>.88,folder+' incomplete '+clip)
  assert(segment.every((row,j)=>j===0||+row[9]+.001>=+segment[j-1][9]),folder+' reversed phase '+clip)
  if(c.clip==='Offer')c[id===c.actor?'giveClock':'takeClock']=segment.map(r=>+r[9])
 }
 if(c.clip==='Offer'){
  assert.deepEqual(c.giveClock,c.takeClock,'Handover drift')
  delete c.giveClock;delete c.takeClock
 }
 for(let i=0;i<total;i++)assert(existsSync(join(dir,'day'+String(i).padStart(4,'0')+'.jpg')),folder+' missing image '+i)
 const end=offset+c.end-c.trim
 sources.push('-framerate',String(fps),'-start_number','0','-i',folder+'/day%04d.jpg')
 filters.push('['+index+':v]trim=start_frame='+c.trim+':end_frame='+c.end+',setpts=PTS-STARTPTS[v'+index+']')
 const header='第 '+Math.ceil(c.day/YEAR_DAYS)+' 年 · 第 '+c.day+' 日    '+names[c.clip]
 rect(offset,end,54,46,header.length*39+50,76,'160F09','35')
 rect(offset,end,54,46,5,76,'96D5FD')
 emit(offset,end,1,'Title','{\\pos(79,60)\\1c&H96D5FD&}'+header)
 const width=(c.label.length+c.speaker.length+1)*47+92
 rect(offset,end,960-width/2,944,width,88,'160F09','42')
 emit(offset,end,1,'Caption','{\\pos(960,987)\\fs47\\1c&H96D5FD&}'+c.speaker+'   {\\1c&HF2F5F7&}'+c.label)
 offset=end
}
writeFileSync(join(cwd,'dialogue.ass'),captions.script)
filters.push(cuts.map((_,i)=>'[v'+i+']').join('')+'concat=n='+cuts.length+':v=1:a=0,ass=dialogue.ass,format=yuv420p')
execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-filter_complex_threads','5',...sources,
 '-filter_complex',filters.join(';'),'-frames:v',String(count),'-r',String(fps),'-c:v','libx264',
 '-preset','veryfast','-crf','16','-movflags','+faststart','-an',base+'.mp4'],{cwd,windowsHide:true,stdio:'inherit'})
writeFileSync(base+'.json',JSON.stringify({seed,apiCalls:0,offline:true,voiceover:false,
 subtitles:{model:language.model,source:'Fjordkin-Language.json',note:'游戏画面离线录制。字幕取自同局事件的 DeepSeek 实测台词，后期添加，无配音。'},
 fps,samples,frames:count,cuts},null,2))
console.log('Verified five native takes:',base+'.mp4')
