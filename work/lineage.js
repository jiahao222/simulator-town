// 氏族传承与谱系。只改角色生命数据与家族记录，不依赖随机序列和外部接口。
const BRANCHES=['霜狼','渡鸦','雷斧','海鹰','赤鹿','玄熊','白鲸','铁杉','长风','冰原','暮鸦','雪松','北鹿','石斧','潮声','火狐','银鹿','冰狼','黑帆','桦木']
const SKILLS=['采集','林木','工艺','祭仪']
const MAX_ARCHIVE=96,MAX_HISTORY=60,MAX_LEGACIES=6,MAX_MIND_HISTORY=5,MAX_KIN=14
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))

function hashStr(s){
 let h=2166136261>>>0
 for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}
 h^=h>>>16;h=Math.imul(h,0x7feb352d)>>>0
 h^=h>>>15;h=Math.imul(h,0x846ca68b)>>>0
 h^=h>>>16
 return h>>>0
}

function stableLifespan(t,id){
 const base=num(t&&t.seed,763)>>>0
 return 70+(hashStr(String(base)+'|'+String(id))%19)
}

function ensureLife(life){
 if(!life)return null
 if(!Array.isArray(life.parentIds))life.parentIds=[]
 if(!Array.isArray(life.parentNames))life.parentNames=[]
 if(!Array.isArray(life.grandparentIds))life.grandparentIds=[]
 if(!Array.isArray(life.kinIds))life.kinIds=[]
 if(!Array.isArray(life.legacies))life.legacies=[]
 if(!Array.isArray(life.kids))life.kids=[]
 return life
}

function allocateLine(t){
 const f=t.family
 let serial=Number.isInteger(f.lineSerial)&&f.lineSerial>0?f.lineSerial:0
 serial++
 f.lineSerial=serial
 return BRANCHES[(serial-1)%BRANCHES.length]+'-'+String(serial).padStart(2,'0')
}

function genOf(life){return Math.max(1,Math.floor(num(life&&life.generation,1))||1)}

function ancestorIds(life){
 const set=new Set()
 if(!life)return set
 if(Array.isArray(life.parentIds))for(const id of life.parentIds)if(id!=null)set.add(id)
 if(Array.isArray(life.kinIds))for(const id of life.kinIds)if(id!=null)set.add(id)
 return set
}

export function initRoot(t,p,origin){
 if(!t||!t.family||!t.family.lineage||!p||!p.life)return null
 const life=ensureLife(p.life)
 if(!life.line)life.line=allocateLine(t)
 life.generation=1
 if(typeof origin==='string'&&origin.trim())life.origin=origin.trim()
 else if(!life.origin)life.origin='荒原'
 life.parentIds=[]
 life.parentNames=[]
 life.grandparentIds=[]
 life.kinIds=[]
 if(!Array.isArray(life.legacies)||life.legacies.length===0)life.legacies=[]
 if(!Number.isFinite(life.lifespan))life.lifespan=stableLifespan(t,life.id)
 t.family.maxGeneration=Math.max(1,Math.floor(num(t.family.maxGeneration,0))||0)
 return life
}

function natureScore(childMind,parent){
 if(!childMind||!parent)return 0
 const ca=Array.isArray(childMind.axes)?childMind.axes:[50,50,50,50]
 const pl=parent.life||parent
 const pm=pl.mind||{}
 const pa=Array.isArray(pm.axes)?pm.axes:[50,50,50,50]
 let score=0
 for(let j=0;j<4;j++)score+=100-Math.abs(num(ca[j],50)-num(pa[j],50))
 score/=4
 const ct=Array.isArray(childMind.traits)?childMind.traits:[]
 const pt=Array.isArray(pm.traits)?pm.traits:[]
 for(const x of ct)if(pt.includes(x))score+=8
 const cp=Array.isArray(childMind.practice)?childMind.practice:[]
 const skills=Array.isArray(parent.skills)?parent.skills:Array.isArray(pl.skills)?pl.skills:[]
 let top=0
 for(let j=1;j<4;j++)if(num(skills[j],0)>num(skills[top],0))top=j
 score+=num(cp[top],0)*0.35
 return score
}

export function initDescendant(t,child,mother,father){
 if(!t||!t.family||!t.family.lineage||!child)return null
 ensureLife(child)
 const ml=mother&&(mother.life||mother),fl=father&&(father.life||father)
 const mp=ml?ensureLife(ml):null,fp=fl?ensureLife(fl):null
 const mname=(ml&&ml.name)||''
 const fname=(fl&&fl.name)||''
 child.parentIds=[ml&&ml.id,fl&&fl.id].filter(x=>x!=null)
 child.parentNames=[mname,fname]
 const mg=mp?genOf(mp):0,fg=fp?genOf(fp):0
 child.generation=1+Math.max(mg,fg)
 const f=t.family
 f.maxGeneration=Math.max(Math.floor(num(f.maxGeneration,0))||0,child.generation)
 const mline=mp&&typeof mp.line==='string'&&mp.line?mp.line:''
 const fline=fp&&typeof fp.line==='string'&&fp.line?fp.line:''
 let line='',origin=''
 if(mline&&!fline){line=mline;origin=(mp&&mp.origin)||''}
 else if(fline&&!mline){line=fline;origin=(fp&&fp.origin)||''}
 else if(mline&&fline){
  const ms=mg*1000+natureScore(child.mind,mother)
  const fs=fg*1000+natureScore(child.mind,father)
  const pickMother=ms>=fs
  line=pickMother?mline:fline
  origin=(pickMother?(mp&&mp.origin):(fp&&fp.origin))||(pickMother?(fp&&fp.origin):(mp&&mp.origin))||''
 }else{
  line=mline||fline||('荒原支系')
 }
 child.line=line
 child.origin=origin||(mp&&mp.origin)||(fp&&fp.origin)||'荒原'
 const kinSet=new Set()
 const addIds=ids=>{
  if(!Array.isArray(ids))return
  for(const id of ids)if(id!=null&&id!==child.id&&!kinSet.has(id))kinSet.add(id)
 }
 const parentIds=child.parentIds
 const grandparentIds=[]
 const gpSet=new Set(parentIds)
 for(const l of [mp,fp]){
  if(!l)continue
  for(const id of Array.isArray(l.parentIds)?l.parentIds:[]){
   if(id==null||gpSet.has(id))continue
   gpSet.add(id)
   grandparentIds.push(id)
  }
 }
 child.grandparentIds=grandparentIds
 addIds(parentIds)
 for(const l of [mp,fp]){
  if(!l)continue
  addIds(l.parentIds)
  addIds(l.grandparentIds)
 }
 child.kinIds=Array.from(kinSet).slice(0,MAX_KIN)
 if(!Array.isArray(child.legacies))child.legacies=[]
 if(!Number.isFinite(child.lifespan))child.lifespan=stableLifespan(t,child.id)
 return child
}

export function nearKin(a,b){
 if(!a||!b)return false
 const aid=a.id,bid=b.id
 if(aid!=null&&bid!=null&&aid===bid)return true
 const as=ancestorIds(a),bs=ancestorIds(b)
 if(aid!=null&&bs.has(aid))return true
 if(bid!=null&&as.has(bid))return true
 for(const id of as)if(bs.has(id))return true
 return false
}

function skillValues(p,life){
 const sk=Array.isArray(p&&p.skills)&&p.skills.some(v=>num(v,0)>0)?p.skills:null
 const pr=life&&life.mind&&Array.isArray(life.mind.practice)?life.mind.practice:null
 return sk||pr||[0,0,0,0]
}

function skillIndex(p,life){
 const arr=skillValues(p,life)
 const pref=p&&Number.isInteger(p.preferred)?p.preferred:-1
 let best=0
 for(let k=1;k<4;k++)if(num(arr[k],0)>num(arr[best],0))best=k
 if(pref>=0&&pref<4&&num(arr[pref],0)===num(arr[best],0))best=pref
 return best
}

function affinity(life,idx){
 const m=life&&life.mind||{}
 const ax=Array.isArray(m.axes)?m.axes:[50,50,50,50]
 const a=num(ax[0],50),b=num(ax[1],50),c=num(ax[2],50),d=num(ax[3],50)
 let v=idx===0?b*.35+c*.65:idx===1?a*.55+c*.45:idx===2?b*.55+c*.45:d*.7+c*.3
 const pr=Array.isArray(m.practice)?num(m.practice[idx],0):0
 return v+pr*0.6
}

function targetValue(kind,ref,idx){
 if(kind==='child'){
  const pr=ref.mind&&Array.isArray(ref.mind.practice)?ref.mind.practice:[]
  return clamp(Math.round(num(pr[idx],0)),0,100)
 }
 const sk=Array.isArray(ref.skills)?ref.skills:[]
 return clamp(num(sk[idx],0),0,100)
}

function setTargetValue(kind,ref,idx,value){
 if(kind==='child'){
  const mind=ref.mind||(ref.mind={})
  if(!Array.isArray(mind.practice))mind.practice=[0,0,0,0]
  mind.practice[idx]=Math.round(clamp(value,0,100))
 }else{
  if(!Array.isArray(ref.skills))ref.skills=[0,0,0,0]
  ref.skills[idx]=clamp(value,0,100)
 }
}

function pushHistory(list,text,max){
 if(!Array.isArray(list))return
 list.unshift(text)
 if(list.length>max)list.length=max
}

function isChildOf(life,elderLife){
 if(!life||!elderLife)return false
 if(elderLife.id!=null&&Array.isArray(life.parentIds)&&life.parentIds.includes(elderLife.id))return true
 if(life.id!=null&&Array.isArray(elderLife.kids)&&elderLife.kids.includes(life.id))return true
 return false
}

function bequest(t,p,leaving){
 const elderLife=p.life,f=t.family
 const line=typeof elderLife.line==='string'?elderLife.line:''
 const leavingIds=new Set()
 if(leaving&&leaving.size)for(const q of leaving)if(q&&q.life&&q.life.id!=null)leavingIds.add(q.life.id)
 const directIds=new Set(Array.isArray(elderLife.kids)?elderLife.kids:[])
 const noteDirect=life=>{if(life&&life.id!=null&&isChildOf(life,elderLife))directIds.add(life.id)}
 for(const q of Array.isArray(t.people)?t.people:[]){
  if(!q||!q.life||q===p||(leaving&&leaving.has(q))||leavingIds.has(q.life.id))continue
  noteDirect(q.life)
 }
 for(const c of Array.isArray(f.children)?f.children:[]){
  if(!c||leavingIds.has(c.id))continue
  noteDirect(c)
 }
 const findHeir=idx=>{
  let best=null
  const consider=(kind,ref,life)=>{
   if(!life||life.id===elderLife.id)return
   const directChild=isChildOf(life,elderLife)
   let tier=-1
   if(directChild)tier=0
   else if(Array.isArray(life.parentIds)&&life.parentIds.some(id=>directIds.has(id)))tier=1
   if(tier<0)return
   if(targetValue(kind,ref,idx)>=99.995)return
   const same=!line||!life.line||life.line===line
   const score=affinity(life,idx)
   const id=String(life.id||'')
   let better=!best
   if(!better&&same!==best.same)better=same
   else if(!better&&tier!==best.tier)better=tier<best.tier
   else if(!better&&score!==best.score)better=score>best.score
   else if(!better)better=id.localeCompare(String(best.life.id||''))<0
   if(better)best={kind,ref,life,tier,same,score}

  }
  for(const q of Array.isArray(t.people)?t.people:[]){
   if(!q||!q.life||q===p||(leaving&&leaving.has(q))||leavingIds.has(q.life.id))continue
   consider('adult',q,q.life)
  }
  for(const c of Array.isArray(f.children)?f.children:[]){
   if(!c||leavingIds.has(c.id))continue
   consider('child',c,c)
  }
  return best
 }
 const arr=skillValues(p,elderLife)
 const first=skillIndex(p,elderLife)
 const pref=p&&Number.isInteger(p.preferred)?p.preferred:-1
 const order=[first]
 const rest=[0,1,2,3].filter(k=>k!==first&&num(arr[k],0)>=65)
 rest.sort((a,b)=>num(arr[b],0)-num(arr[a],0)||(a===pref?-1:b===pref?1:0)||a-b)
 order.push(...rest)
 for(const idx of order){
  const cand=findHeir(idx)
  if(!cand)continue
  const before=targetValue(cand.kind,cand.ref,idx)
  const elderSkill=num(arr[idx],0)
  let amount=Math.max(2,Math.min(12,Math.round(2+clamp(elderSkill,0,100)*0.1)))
  amount=Math.min(amount,100-before)
  if(amount<=0)continue
  const after=clamp(before+amount,0,100)
  const gain=Math.round((after-before)*100)/100
  if(gain<=0)continue
  setTargetValue(cand.kind,cand.ref,idx,after)
  const skillName=SKILLS[idx]||SKILLS[0]
  const legacy={day:Math.floor(num(t.day,1)),fromId:elderLife.id,fromName:elderLife.name,skill:skillName,gain}
  if(!Array.isArray(cand.life.legacies))cand.life.legacies=[]
  cand.life.legacies.unshift(legacy)
  if(cand.life.legacies.length>MAX_LEGACIES)cand.life.legacies.length=MAX_LEGACIES
  const mind=cand.life.mind
  if(mind){
   if(!Array.isArray(mind.history))mind.history=[]
   pushHistory(mind.history,Math.floor(num(t.day,1))+' 日 · 受'+elderLife.name+'传授'+skillName+'，精进 '+gain+'。',MAX_MIND_HISTORY)
  }
  f.bequests=(Number.isInteger(f.bequests)?f.bequests:0)+1
  return {heirId:cand.life.id,heirName:cand.life.name,gain,skill:skillName}
 }
 return null
}

export function rememberExit(t,p,reason,destination,leaving){
 if(!t||!t.family||!t.family.lineage||!p||!p.life)return null
 const f=t.family,life=p.life
 if(!Array.isArray(f.archive))f.archive=[]
 if(!Array.isArray(f.history))f.history=[]
 const day=Math.floor(num(t.day,1))
 const age=Math.max(0,Math.floor(num(life.age,0)))
 const old=reason==='老逝'||reason==='病逝'||reason==='饿死'
 const energy=t.knowledge?.yearbook?.stores?.energy
 if(energy)energy[({'老逝':'oldAge','饿死':'starved','病逝':'healthDeaths'})[reason]||'departed']++
 const dest=typeof destination==='string'&&destination.trim()?destination.trim():(old?'先祖之地':'他乡')
 const idx=skillIndex(p,life)
 const skillName=SKILLS[idx]||SKILLS[0]
 let taught=null
 if(old&&!t.knowledge?.realm)taught=bequest(t,p,leaving)
 const taughtSkill=taught&&taught.skill?taught.skill:skillName
 const name=life.name||'无名者'
 const entry={
  id:life.id,name,age,day,sex:life.sex||'',
  reason:old?reason:'迁出',destination:dest,
  generation:genOf(life),line:life.line||'',
  heirId:taught?taught.heirId:null,heirName:taught?taught.heirName:null,
  skill:taughtSkill,gain:taught?taught.gain:0,
  parentNames:Array.isArray(life.parentNames)?life.parentNames.slice():[],
  kids:Array.isArray(life.kids)?life.kids.slice():[]
 }
 f.archive.unshift(entry)
 if(f.archive.length>MAX_ARCHIVE)f.archive.length=MAX_ARCHIVE
 if(old)f.deaths=(Number.isInteger(f.deaths)?f.deaths:0)+1
 else f.departures=(Number.isInteger(f.departures)?f.departures:0)+1
 let text
 if(old){
  text=taught
   ?name+reason+'，享年'+age+'岁，将'+taughtSkill+'传给'+taught.heirName+'，精进 '+taught.gain+'。'
   :name+reason+'，享年'+age+'岁，归于'+dest+'。'
 }else{
  text=name+'迁出部落，前往'+dest+'。'
 }
 const record='第'+day+'日 '+text
 pushHistory(f.history,record,MAX_HISTORY)
 if(typeof t.log==='function')t.log(record)
 return entry
}
