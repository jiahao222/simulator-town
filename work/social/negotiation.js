import {npcId} from '../npcIntent.js'
import {compile} from './library.js'
import {response} from './runtime.js'

const names={propose:'商谈近况',withdraw:'收回意见',accept:'接受提议',counter:'另提意见',decline:'谢绝提议',passTurn:'请你接着说',endTurn:'说完了'}
function meeting(t,p,q,op,tag,decision){
 const lines=op==='passTurn'?[['observe','同伴情绪']]:op==='endTurn'?[['remember','self',tag]]:[]
 const a=compile(names[op],[...lines,[op,tag]])
 a.group='order';a.drive='company'
 return {p,q,a,why:{day:t.day,actor:npcId(p),peer:npcId(q),id:a.id,group:a.group,source:'dialogue',op,tag,decision}}
}

// All choices pass through the regular approach, invitation and atomic commit.
// A model may propose a different course while a person is still free.
export function chooseDialogue(t,open,slots,s){
 if(slots<2||open.length<2)return
 if(s.votes.length<2&&!open.some(p=>p.social?.dialogues?.length))return
 const free=new Map(open.map(p=>[npcId(p),p]))
 // The latest position replaces older ones. The bounded public record is
 // the lifetime of an unresolved vote, even if one party is out gathering.
 const positions=new Map()
 for(const vote of s.votes)positions.set(vote.who,vote)
 let oldest
 for(const [id,p] of free){
  for(const r of p.social?.dialogues||[]){
   if(!(r.phase==='pending'&&r.by!==id||r.phase==='active'&&r.holder===id))continue
   const q=free.get(r.peer)
   if(q&&(!oldest||r.at<oldest.r.at))oldest={p,q,r}
  }
 }
 if(oldest){
  const {p,q,r}=oldest
  if(r.phase==='active')return meeting(t,p,q,r.op==='passTurn'?'endTurn':'passTurn',r.tag)
  const newer=positions.get(npcId(q))
  if(newer&&!newer.heard&&newer.day>r.day&&newer.tag!==r.tag)return meeting(t,q,p,'withdraw',r.tag)
  // Here the respondent is p. The later invitation to meet is a separate decision by q.
  const will=response(t,q,p,s.serial+1,{group:'order',clip:'Chat',program:[]})
  const idea=positions.get(npcId(p))
  const other=!will.accepted&&!r.previous&&idea&&!idea.heard&&idea.tag!==r.tag&&idea
  return meeting(t,p,q,other?'counter':will.accepted?'accept':'decline',other?other.tag:r.tag,will)
 }
 // Shared concerns may be raised directly at today's meeting. An older
 // one needs a social link, or enough witnesses to keep it in circulation.
 const groups=new Map()
 for(const {who,tag,day,heard} of positions.values()){
  if(heard||day<1)continue
  if(!groups.has(tag))groups.set(tag,[])
  groups.get(tag).push({who,day})
 }
 const knows=(a,id)=>a.lastCompanion===id||a.social?.links?.some(x=>x.to===id)||a.social?.pledges?.some(x=>x.to===id)
 for(const [tag,voices] of groups){
  if(voices.length<2)continue
  const living=voices.filter(v=>t.people.some(p=>npcId(p)===v.who))
  for(let i=0;i<living.length;i++){
   const a=living[i],p=free.get(a.who)
   if(!p)continue
   for(let j=i+1;j<living.length;j++){
    const b=living[j],q=free.get(b.who)
    if(!q)continue
    const old=p.social?.dialogues?.find(x=>x.peer===b.who)
    if(old&&(old.phase==='pending'||old.phase==='active'||old.day===t.day))continue
    const together=a.day===b.day&&a.day===t.day
    if(!together&&living.length<3&&!knows(p,b.who)&&!knows(q,a.who))continue
    return meeting(t,p,q,'propose',tag)
   }
  }
 }
 // Two partners already in contact can also raise different priorities.
 // Only a real alternative can be used in a counteroffer.
 for(const v of positions.values()){
  if(v.heard)continue
  const p=free.get(v.who),id=p?.lastCompanion,q=free.get(id),other=positions.get(id)
  if(!q||!other||q.lastCompanion!==v.who||other.heard||other.tag===v.tag)continue
  const prior=p.social?.dialogues?.find(x=>x.peer===id)
  if(prior&&(prior.phase==='pending'||prior.phase==='active'||prior.day===t.day))continue
  return v.day<=other.day?meeting(t,p,q,'propose',v.tag):meeting(t,q,p,'propose',other.tag)
 }
}
