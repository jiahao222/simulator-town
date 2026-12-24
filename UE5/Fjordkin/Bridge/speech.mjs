import {npcId} from './world.mjs'
import {activityEvent} from './event-types.mjs'
import {cleanLine} from './compact.mjs'

// One utterance belongs to one committed beat. Descriptions never enter
// simulation state or its command log. A preview or failed invitation cannot
// leak the line into an unrelated conversation about the same subject.
const verbs={give:'亲手递给对方',ask:'询问对方',say:'向对方说',teach:'教同伴做事',support:'帮同伴的忙',collaborate:'与对方一起研究',passTurn:'请对方接着说',endTurn:'结束商议',propose:'提议',counter:'改提别的办法',accept:'同意商量',decline:'谢绝',withdraw:'收回提议',promise:'许诺',fulfilled:'刚刚履约'}
export function pages(line,width=22){
 const all=Array.from(line),out=[]
 let start=0
 while(start<all.length){
  let end=Math.min(start+width,all.length)
  if(end<all.length)for(let i=end;i>start+width/2;i--)if('。！？、，…'.includes(all[i-1])){end=i;break}
  out.push(all.slice(start,end).join(''))
  start=end
 }
 return out
}
export class Speech {
 constructor(){
  this.staged=new Map()
  this.lines=new Map()
  this.live=new Map()
  this.queue=[]
  this.seen=0
 }
 stage(t,cmd,line){
  const stamp=t.people.find(p=>npcId(p)===cmd?.actor)?.pursuit?.serial
  const [kind,body]=cmd?.plan?.steps?.[0]||[]
  if(!stamp||!line||kind!=='compose')return
  const acts=body.filter(([op])=>Object.hasOwn(verbs,op)||op==='fulfill')
  if(acts.length!==1)return
  const [[op,subject]]=acts
  this.staged.set(stamp,{op:op==='fulfill'?'fulfilled':op,subject,speaker:cmd.actor,line})
 }
 observe(t,request){
  const book=t.knowledge?.chronicle
  if(!book||book.version===this.seen)return
  const recent=[]
  for(const a of book.threads){
   if(!['dialogue','promise','encounter'].includes(a.kind))continue
   for(let i=a.beats.length-1;i>=0;i--){
    const b=a.beats[i]
    if(b.seq<=this.seen)break
    if(!Object.hasOwn(verbs,b.op))continue
    const entry={beat:b,thread:a.id,earlier:a.beats[i-1],index:a.kind==='encounter'?activityEvent({id:b.facts.activity,group:b.facts.group}):a.kind==='promise'?1:0}
    recent.push(entry)
   }
  }
  this.seen=book.version
  for(const e of recent.sort((a,b)=>a.beat.seq-b.beat.seq)){
   const b=e.beat,stamp=b.facts?.serial,existing=this.staged.get(stamp)
   if(existing&&existing.op===b.op&&existing.subject===b.subject&&existing.speaker===b.actors[0]){
    this.record(t,e,existing.line)
    this.staged.delete(stamp)
   }else if(request&&b.day===t.day)this.queue.push(e)
  }
  for(const id of this.staged.keys())if(!t.people.some(p=>p.pursuit?.serial===id))this.staged.delete(id)
  this.queue=this.queue.filter(e=>t.day-e.beat.day<=1)
  const first=book.threads.length?Math.min(...book.threads.map(a=>a.beats[0].seq)):0
  for(const id of this.lines.keys())if(id<first)this.lines.delete(id)
  for(const [id,m] of this.live)if(t.time>=m.until)this.live.delete(id)
 }
 exchange(t,e,p){
  const b=e.beat,[speaker,to]=b.actors
  if(npcId(p)!==speaker||!to||t.day-b.day>1)return
  const peer=t.people.find(x=>npcId(x)===to)
  if(!peer)return
  const prev=e.earlier
  const last=prev?.actors.includes(speaker)&&prev.actors.includes(to)?this.lines.get(prev.seq):null
  const current=b.subject==='缓祭'?'暂缓献祭':b.subject==='均分'?'均分物资':b.subject
  const aim=({promise:'向对方许下承诺，还没做到',fulfilled:'告知对方诺言已经做到',propose:'提出这个想法，等待答复',counter:'改提本次议题，请对方考虑',decline:'说清楚不同意刚才的提议',give:'递给对方时说一句符合此物的话'})[b.op]
  return {对方:t.nameOf(peer.i).split('·')[0].trim(),动作:verbs[b.op],议题:current,意图:aim,上句:last?.line?.slice(0,64),关系:p.social?.links?.find(x=>x.to===to)?.scores,
   我的经历:prev&&prev.actors.includes(speaker)?[verbs[prev.op],prev.subject]:undefined}
 }
 record(t,e,raw){
  const line=cleanLine(raw),b=e.beat
  if(!line||this.lines.has(b.seq))return
  const id=b.actors[0]
  this.lines.set(b.seq,{line})
  const parts=pages(line),interval=.95
  this.live.set(id,{parts,start:t.time,interval,until:t.time+Math.max(1.8,parts.length*interval)})
  return line
 }
 view(t,id){
  const m=this.live.get(id)
  return m&&t.time<m.until?m.parts[Math.min(m.parts.length-1,Math.floor((t.time-m.start)/m.interval))]:''
 }
 report(stories){
  for(const a of stories)for(const b of a.beats){
   const line=this.lines.get(b.seq)
   if(line)b.line=line.line
  }
  return stories
 }
}
