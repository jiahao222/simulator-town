import {npcId} from '../npcIntent.js'

export const dialogueOps={
 propose:['tag'],counter:['tag'],accept:['tag'],decline:['tag'],
 withdraw:['tag'],passTurn:['tag'],endTurn:['tag']
}
export const dialoguePublic=Object.keys(dialogueOps)
export const dialogueTests=['待我回应','待对方回应','轮到我','轮到对方','已被拒绝']
export const isDialogueTest=g=>Array.isArray(g)?g[0]==='topic':dialogueTests.includes(g)

// One current subject per pair. Each participant keeps a serializable copy
// indexed by stable identity, never by roster position or display name.
function current(p,q){
 return q&&p.social?.dialogues?.find(x=>x.peer===npcId(q))
}
export function dialogueTest(p,q,g,row=current(p,q)){
 if(!row||!q)return false
 if(Array.isArray(g)){
  if(g[2]!==row.tag)return false
  g=g[1]
 }
 const me=npcId(p)
 switch(g){
 case '待我回应':return row.phase==='pending'&&row.by!==me
 case '待对方回应':return row.phase==='pending'&&row.by===me
 case '轮到我':return row.phase==='active'&&row.holder===me
 case '轮到对方':return row.phase==='active'&&row.holder!==me
 case '已被拒绝':return row.phase==='declined'&&row.by===me
 default:return false
 }
}
export function dialoguePlan(t,p,q,source){
 const me=npcId(p),peer=q&&npcId(q)
 let row=current(p,q)
 const test=g=>dialogueTest(p,q,g,row)
 const events=[]
 function apply(op,tag){
  if(!q||me===peer||!dialoguePublic.includes(op))return false
  if(op==='propose'){
   if(row?.phase==='pending'||row?.phase==='active')return false
   row={phase:'pending',tag,by:me}
  }else if(op==='counter'){
   if(!test('待我回应')||row.tag===tag)return false
   row={phase:'pending',tag,by:me,previous:row.tag}
  }else{
   if(row?.tag!==tag)return false
   if(op==='accept'||op==='decline'){
    if(!test('待我回应'))return false
    row=op==='accept'?{...row,phase:'active',holder:row.by}:{...row,phase:'declined'}
   }else if(op==='withdraw'){
    if(!test('待对方回应'))return false
    row={...row,phase:'withdrawn'}
   }else{
    if(!test('轮到我'))return false
    row=op==='passTurn'?{...row,holder:peer}:{...row,phase:'ended',holder:null}
   }
  }
  row={...row,at:t.time,day:t.day,actor:me,source,op}
  events.push(row)
  return true
 }
 function commit(){
  if(!events.length)return
  for(const [person,id] of [[p,peer],[q,me]]){
   const rows=person.social.dialogues??=[]
   const i=rows.findIndex(x=>x.peer===id)
   const record={...row,peer:id}
   if(i<0)rows.push(record)
   else rows[i]=record
  }
 }
 return {apply,test,commit,events}
}

export function dialogueView(t,p){
 const rows=p.social?.dialogues
 if(!rows?.length)return []
 const live=new Set(t.people.map(npcId)),result=[]
 for(const row of rows){
  if(!live.has(row.peer))continue
  if(row.phase==='pending')result.push([row.peer,row.tag,row.by===npcId(p)?'待对方回应':'待我回应'])
  if(row.phase==='active')result.push([row.peer,row.tag,row.holder===npcId(p)?'轮到我':'轮到对方'])
 }
 return result
}
