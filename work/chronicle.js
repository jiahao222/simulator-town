// Story threads are projections of committed events. A shared subject or an
// identical name alone never joins two episodes. No dice, rewards or calls.
const endings=new Set(['decline','withdraw','endTurn','done','end','fulfilled','superseded'])
const titles={encounter:'相遇',dialogue:'商议',research:'探究',experience:'传承',event:'变故',promise:'约定'}
const words={ask:'询问',reply:'回答',say:'说道',give:'递出',teach:'示范',support:'帮忙',collaborate:'一起琢磨',propose:'提议',counter:'另提',accept:'同意商量',decline:'谢绝',withdraw:'撤回',passTurn:'让对方发言',endTurn:'结束商议',
 start:'开始探究',cooperate:'一同研究',solo:'独自研习',seek:'求问神谕',answer:'听到回应',insight:'提出猜想',silent:'未得到回应',
 done:'结束探索',superseded:'转向别的问题',trial:'试作',learn:'传授经验',begin:'出现',end:'消退',promise:'许诺',fulfilled:'履约'}
export const pairKey=(a,b)=>JSON.stringify([a,b].sort())
export function recordBeat(t,kind,key,op,people=[],subject='',facts){
 const k=t.knowledge
 if(!k?.realm||!Object.hasOwn(titles,kind)||!Object.hasOwn(words,op))return
 const ledger=k.chronicle??={serial:0,version:0,threads:[]}
 const list=ledger.threads,token=kind+'/'+key
 let i=list.findIndex(a=>a.token===token&&!a.closed)
 const tale=i>=0?list.splice(i,1)[0]:{id:++ledger.serial,token,kind,started:t.day,beats:[]}
 const actors=[...new Set(people.filter(Boolean))]
 const row={seq:ledger.version+1,day:t.day,op,actors,subject:String(subject||'').slice(0,38),...(facts?{facts}:{})}
 const prev=tale.beats.at(-1)
 if(prev&&['solo','cooperate'].includes(op)&&prev.day===row.day&&prev.op===op&&JSON.stringify(prev.actors)===JSON.stringify(actors))
  prev.count=(prev.count||1)+1
 else tale.beats.push(row)
 if(tale.beats.length>32){tale.beats.splice(1,1);tale.omitted=(tale.omitted||0)+1}
 tale.closed=kind==='encounter'||endings.has(op);tale.updated=t.day
 list.unshift(tale)
 if(kind==='encounter'){
  let n=0
  const remove=list.findIndex(a=>a.kind==='encounter'&&++n>24)
  if(remove>=0)list.splice(remove,1)
 }
 if(list.length>96)list.pop()
 ledger.version++
 return tale.id
}
function describe(t,b){
 const name=id=>t.family?.journals?.[id]?.name||id
 const [a,c]=b.actors,who=a?name(a):'',other=c?name(c):''
 if(b.op==='give')return who+'递给'+other+b.subject
 if(b.op==='teach'||b.op==='support'||b.op==='collaborate')return who+'和'+other+'一起'+b.subject
 if(b.op==='learn')return who+'把'+b.subject+'的经验传给了'+other
 if(b.op==='cooperate')return who+'和'+other+'一同研究'
 if(b.op==='promise'||b.op==='fulfilled')return who+'向'+other+words[b.op]+'「'+b.subject+'」'
 if(b.op==='trial'){
  const verb=({measurement:'查验',voyage:'试航',method:'加工'})[b.facts.kind]||'试做'
  return who+verb+b.subject+'，'+b.facts.result
 }
 if(b.op==='begin')return b.subject+'出现'
 if(b.op==='end'){
  const lack=Object.entries(b.facts.unmet).filter(([,x])=>x>0).map(([k,x])=>(k==='food'?'口粮':'饮水')+'缺了'+(+x.toFixed(1)))
  return b.subject+'消退'+(lack.length?'，期间'+lack.join('、'):'')
 }
 return who+words[b.op]+(b.subject?'「'+b.subject+'」':'')
}
export function stories(t){
 return (t.knowledge?.chronicle?.threads||[]).map(({token,beats,...a})=>({...a,title:titles[a.kind]+' · '+(beats[0].subject||words[beats[0].op]),
  beats:beats.map(b=>({...b,text:describe(t,b)}))}))
}
// The chronicle is a player's view, not a shortcut to anyone's secrets.
// Personal callbacks use only the participant's own recent encounters.
// Never reconstruct a forgotten recipe, private hypothesis or someone
// else's words from this ledger.
export function recollection(t,id,kind){
 const list=t.knowledge?.chronicle?.threads
 if(!list)return
 for(const a of list){
  if(t.day-a.updated>6)break
  if(kind&&a.kind!==kind||a.kind==='encounter'||a.kind==='experience'||a.kind==='event')continue
  const seen=a.beats.filter(b=>t.day-b.day<=6&&b.actors.includes(id))
  if(!seen.length)continue
  const summary=seen.slice(-2).map(b=>a.kind==='research'?words[b.op]:describe(t,b))
  return {id:a.id,day:seen.at(-1).day,summary:summary.join('，').slice(0,48)}
 }
}
