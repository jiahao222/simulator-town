import {npcLabel} from './npcIntent.js'
// 家族页。旧存档与经典模式没有 t.family，本页不生成任何家族数据；界面状态只在 WeakMap，教育结果由 education.js 决定。
import {childPosition,familySummary,reservedBeds} from './family.js'
import {TOPICS,teach} from './education.js'
import {suggestLesson} from './lessonDirector.js'
const AXES=['勇气','好奇','耐心','共情'],TOPIC_KEYS=['forage','wood','craft','ritual']
const TOPIC_FALLBACK={forage:'采集',wood:'林木',craft:'工艺',ritual:'祭仪'}
const TOPIC_HINT={forage:'认野菜找果林看兽踪',wood:'认树修枝捆柴磨斧',craft:'打磨石器揉陶搓绳',ritual:'守火听鼓记祭辞'}
const ui=new WeakMap()
const row=(title,desc,meta,button='',cmd=null,reason='',family=null)=>({title,desc,meta,button,cmd,reason,...(family?{family}:{})})
function profileFamily(mind,sex,age,id,t,life){
 const m=mind||{}
 const axes=Array.isArray(m.axes)?m.axes:[50,50,50,50]
 const innate=Array.isArray(m.innate)?m.innate:axes
 const lin=lineageOf(t,life,age)
 return {kind:'profile',axes:[...axes],innate:[...innate],sex,age,id,...(lin?{lineage:lin}:{})}
}
const cmd=(act,extra={})=>({op:'family',act,...extra})
const topicName=key=>(TOPICS&&TOPICS[key])||TOPIC_FALLBACK[key]||'还没定'
const sourceLabel=src=>src==='player'?'玩家引导':src==='ai'?'AI 选课':src?'已记录':'随父母学习'
const sexLabel=s=>s==='f'?'女':'男'
const safeName=(life,fallback)=>life&&life.name?life.name:(fallback||'无名')
const clamp=n=>Math.min(100,Math.max(0,Math.round(Number(n)||0)))
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d
const gainText=v=>String(Math.round(num(v)*100)/100)
const historyOf=m=>m&&Array.isArray(m.history)?m.history.filter(Boolean):[]
const childrenOf=t=>t&&t.family&&Array.isArray(t.family.children)?t.family.children.filter(c=>c&&typeof c==='object'):[]
const lineageOn=t=>!!(t&&t.family&&t.family.lineage===true)
const cancelPending=s=>{s.token++;s.pending=null;s.error=''}
const notice=(toast,text)=>{if(typeof toast==='function')toast(text)}
const refresh=paint=>{if(typeof paint==='function')paint()}
function uiOf(t){let s=ui.get(t);if(!s){s={id:null,home:false,adultIndex:0,adultId:null,token:0,pending:null,error:'',view:'person',lineagePage:0,legacyFocus:false,origin:null};ui.set(t,s)}return s}
function ageOf(life,t){
 if(life&&Number.isFinite(life.age))return Math.max(0,Math.floor(life.age))
 if(life&&Number.isFinite(life.bornDay)&&t&&Number.isFinite(t.day))return Math.max(0,Math.floor((t.day-life.bornDay)/4))
 return 0
}
function axesFull(m,key='axes'){const a=m&&Array.isArray(m[key])?m[key]:[50,50,50,50];return AXES.map((n,i)=>n+' '+clamp(a[i])).join(' · ')}
function traitsText(m){const a=m&&Array.isArray(m.traits)?m.traits.filter(Boolean):[];return a.length?a.join(' · '):'性格还没显出来'}
function practiceText(m){const p=m&&Array.isArray(m.practice)?m.practice:[0,0,0,0];return TOPIC_KEYS.map((k,i)=>topicName(k)+' '+clamp(p[i])).join(' · ')}
function topicText(m){const k=m&&TOPIC_KEYS.includes(m.focus)?m.focus:'';return k?topicName(k):'还没定'}
function adultsOf(t){const list=[],people=t&&Array.isArray(t.people)?t.people:[];for(let i=0;i<people.length;i++){const p=people[i];if(p&&p.life)list.push({p,index:p.i,life:p.life,mind:p.life.mind||{}})}return list}
function adultAt(t,index){if(!t||!Array.isArray(t.people)||!Number.isInteger(index))return null;const p=t.people[index];return p&&p.life?{p,index,life:p.life,mind:p.life.mind||{}}:null}
function findLife(t,id){
 if(id==null)return null
 const cs=t.family?.children||[],ci=cs.findIndex(c=>c.id===id)
 if(ci>=0)return {kind:'child',child:cs[ci],index:ci}
 const p=t.people.find(p=>p.life?.id===id)
 return p?{kind:'adult',p,index:p.i,life:p.life,mind:p.life.mind||{}}:null
}
function archiveEntry(t,id){
 if(id==null||!lineageOn(t))return null
 const list=t.family&&Array.isArray(t.family.archive)?t.family.archive:[]
 return list.find(e=>e&&e.id===id)||null
}
function lineageOf(t,life,age){
 if(!lineageOn(t)||!life)return null
 const origin=typeof life.origin==='string'&&life.origin.trim()?life.origin.trim():'荒原'
 const line=typeof life.line==='string'&&life.line.trim()?life.line.trim():'荒原支系'
 const generation=Number.isInteger(life.generation)&&life.generation>0?life.generation:1
 const legacies=Array.isArray(life.legacies)?life.legacies.filter(x=>x&&typeof x==='object').slice(0,6).map(x=>({
  day:num(x.day),fromId:x.fromId??null,fromName:String(x.fromName||'族人'),skill:String(x.skill||'技艺'),gain:num(x.gain)
 })):[]
 const latest=legacies[0]||null
 return {
  line,generation,origin,elder:age>=60,legacies,latest,
  originLabel:generation===1?(origin==='先民'?'开族先民':origin==='神谕'?'应召而来':'来自'+origin):(origin==='先民'?'先民后裔':'本地出生')
 }
}
function lineageStripRow(t,life,age){
 const l=lineageOf(t,life,age)
 if(!l)return null
 return row(l.line+' 支系','第 '+l.generation+' 代 · '+l.originLabel+(l.elder?' · 长者':''),'','族谱',cmd('lineage'),'',{kind:'lineage',...l})
}
function legacyRow(t,life,highlight){
 if(!lineageOn(t)||!life)return null
 const list=Array.isArray(life.legacies)?life.legacies.filter(Boolean):[]
 if(!list.length)return null
 const ancestor=archiveEntry(t,list[0].fromId)
 const desc=list.map(x=>'第 '+num(x.day)+' 天 · '+(x.fromName||'族人')+' 传授'+(x.skill||'技艺')+' +'+gainText(x.gain)).join('　')
 return row('家传技艺',desc,'',ancestor?'看先人':'传艺',ancestor?cmd('child',{id:ancestor.id}):null,'',{kind:'legacy',highlight:!!highlight})
}
function jumpCmd(ent){return ent.kind==='adult'?cmd('adult',{index:ent.index,id:ent.life.id}):cmd('child',{id:ent.child.id})}
function kinJumpRow(t,ent,label){
 const life=ent.kind==='child'?ent.child:ent.life
 const age=ageOf(life,t),lin=lineageOn(t)&&life.line?('第'+(Number.isInteger(life.generation)?life.generation:1)+'代 · '+life.line+(age>=60?' · 暮年 60+':'')):('性格 '+traitsText(life.mind||{}))
 return row(label+' · '+safeName(life,'族人')+' · '+age+'岁',lin,'','查看',jumpCmd(ent),'',{kind:'kin',id:life.id})
}
function defaultChild(t){
 const cs=childrenOf(t);if(!cs.length)return null
 const school=cs.find(c=>{const a=ageOf(c,t);return a>=3&&a<=17});if(school)return school
 let young=null,age=Infinity
 for(const c of cs){const a=ageOf(c,t);if(a<3&&(a<age||(a===age&&(c.bornDay||0)>(young?.bornDay||0)))){young=c;age=a}}
 return young||cs[0]
}
function adultTopicKey(p){
 const m=p?.life?.mind||{}
 if(Number.isInteger(p?.preferred)&&p.preferred>=0&&p.preferred<4)return TOPIC_KEYS[p.preferred]
 if(Number.isInteger(p?.job)&&p.job>=0&&p.job<4)return TOPIC_KEYS[p.job]
 const sk=Array.isArray(p?.skills)&&p.skills.some(v=>num(v)>0)?p.skills:m.practice
 if(Array.isArray(sk)){let best=0;for(let k=1;k<4;k++)if(num(sk[k])>num(sk[best]))best=k;if(num(sk[best])>0)return TOPIC_KEYS[best]}
 return TOPIC_KEYS.includes(m.focus)?m.focus:''
}
function adultTopicName(p){const k=adultTopicKey(p);return k?topicName(k):'还在摸索'}
function adultSkillText(p,m){const arr=Array.isArray(p?.skills)?p.skills:(m?.practice||[0,0,0,0]);return TOPIC_KEYS.map((k,i)=>topicName(k)+' '+clamp(arr[i])).join(' · ')}
// 解析当前选择。被选中的孩子按永久 id 记住，长大后仍能直接查看。
function current(t,s){
 if(!s.home&&s.id!=null){
  const ent=findLife(t,s.id)
  if(ent){if(ent.kind==='adult'){s.adultIndex=ent.index;s.adultId=ent.life.id}return ent}
  if(lineageOn(t)){
   const gone=archiveEntry(t,s.id)
   return {kind:'archive',entry:gone||{expired:true,id:s.id},id:s.id}
  }
  s.id=null
 }
 if(s.home){
  if(lineageOn(t)&&s.adultId!=null){
   const ent=findLife(t,s.adultId)
   if(ent&&ent.kind==='adult'){s.adultIndex=ent.index;return ent}
   if(ent){s.id=ent.kind==='child'?ent.child.id:ent.life.id;s.home=false;return ent}
   const gone=archiveEntry(t,s.adultId)
   if(gone)return {kind:'archive',entry:gone,id:s.adultId}
   return {kind:'archive',entry:{expired:true,id:s.adultId},id:s.adultId}
  }
  const a=adultAt(t,s.adultIndex)||adultsOf(t)[0]
  if(a){s.adultIndex=a.index;if(lineageOn(t))s.adultId=a.life.id;return {kind:'adult',p:a.p,index:a.index,life:a.life,mind:a.mind}}
  s.home=false
 }
 if(s.id==null){
  const c=defaultChild(t)
  if(c){s.id=c.id;s.home=false;return {kind:'child',child:c,index:childrenOf(t).indexOf(c)}}
  const a=adultsOf(t)[0]
  if(a)return {kind:'adult',p:a.p,index:a.index,life:a.life,mind:a.mind}
 }
 return null
}
function observe(t,ent,{view,close}){
 if(!view||!ent)return false
 const target=ent.kind==='child'?ent.child:ent.life
 if(target&&typeof view.followFamily==='function'){
  let ok=false
  try{ok=view.followFamily(target)===true}catch{ok=false}
  if(ok){if(typeof close==='function')close();return true}
 }
 let x,y
 if(ent.kind==='child'){
  try{const pos=childPosition(t,ent.child);if(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y)){x=pos.x;y=pos.y}}catch{}
  if(x===undefined){x=ent.child.x;y=ent.child.y}
 }else if(ent.kind==='adult'){x=ent.p.x;y=ent.p.y}else return false
 if(!Number.isFinite(x)||!Number.isFinite(y))return false
 const xrOn=!!(view.xr&&view.xr.active)
 if(xrOn){if(typeof view.xr.focusSite==='function')view.xr.focusSite(x,y);else if(typeof view.focus==='function')view.focus(x,y,18)}
 else{if(typeof view.focus==='function')view.focus(x,y,18);if(typeof close==='function')close()}
 if(typeof view.ping==='function')view.ping(x,y,ent.kind==='child'?'#cfe6c8':'#e8d5a8')
 return true
}
function soulRows(mind){
 const hist=historyOf(mind)
 return [
  row('先天与当下性格','先天 '+axesFull(mind,'innate'),'当下 '+axesFull(mind,'axes')+' · 性格 '+traitsText(mind)),
  row('成长经历',hist.length?hist.slice(0,4).join(' · '):'还没有成长记录 下一个生日会写下新的一笔','练习 '+practiceText(mind))
 ]
}
function clanRow(t,cs){
 const fh=t.family&&Array.isArray(t.family.history)?t.family.history.filter(Boolean):[]
 let meta='已生孩子 '+(t.family?.births||0)+' 人 · 成年子女 '+(t.family?.adults||0)+' 人 · 现有孩子 '+cs.length+' 人'
 if(lineageOn(t))meta+=' · 累计老逝 '+num(t.family.deaths)+' · 迁出 '+num(t.family.departures)+' · 迁入 '+num(t.family.arrivals)+' · 最高第 '+num(t.family.maxGeneration,1)+' 代'
 return row('氏族往事',fh.length?fh.slice(0,2).join(' · '):'火塘还温 氏族的故事刚开头',meta,'族谱',cmd('lineage'),'',{kind:'lineageEntry'})
}
function parentRows(t,life,selfId){
 const rows=[]
 if(!life||typeof life!=='object')return rows
 if(!lineageOn(t)){
  const parents=Array.isArray(life.parents)?life.parents:[]
  for(const [k,title] of [[0,'母亲'],[1,'父亲']]){
   const parent=adultAt(t,parents[k]);if(!parent)continue
   rows.push(row(title+' · '+safeName(parent.life,title)+' · '+ageOf(parent.life,t)+'岁','性格 '+traitsText(parent.mind)+' · 擅长 '+adultTopicName(parent.p),'点开看这位大人的天性和成长经历','看'+title,cmd('adult',{index:parent.index})))
  }
  return rows
 }
 const ids=Array.isArray(life.parentIds)?life.parentIds:[]
 const names=Array.isArray(life.parentNames)?life.parentNames:[]
 const idxs=Array.isArray(life.parents)?life.parents:[]
 for(const [k,role] of [[0,'母亲'],[1,'父亲']]){
  const pid=ids[k]!=null?ids[k]:null
  const pname=names[k]?String(names[k]):''
  let parent=null
  if(pid!=null){
   const ent=findLife(t,pid)
   if(ent&&ent.kind==='adult')parent=ent
  }else if(Number.isInteger(idxs[k])&&idxs[k]>=0){
   parent=adultAt(t,idxs[k])
  }
  if(parent){
   rows.push(row(role+' · '+safeName(parent.life,role)+' · '+ageOf(parent.life,t)+'岁','性格 '+traitsText(parent.mind)+' · 擅长 '+adultTopicName(parent.p),'点开看这位大人的天性和成长经历','看'+role,cmd('adult',{index:parent.index,id:parent.life.id})))
   continue
  }
  const entry=pid!=null?archiveEntry(t,pid):null
  if(entry){
   const dead=entry.reason==='老逝'
   const heirBit=entry.heirName?(' · 传'+(entry.skill||'技艺')+'给'+entry.heirName+' 精进 +'+gainText(entry.gain)):''
   const desc=dead?('享年'+num(entry.age)+'岁 · 第'+num(entry.day)+'日老逝'+heirBit):('第'+num(entry.day)+'日迁出 · 去往'+(entry.destination||'他乡'))
   const heir=entry.heirId!=null?findLife(t,entry.heirId):null
   const meta='第'+num(entry.generation,1)+'代 · '+(entry.line||'荒原支系')
   if(dead&&heir&&entry.heirId!==selfId){
    rows.push(row(role+' · '+(pname||entry.name)+' · 已老逝',desc,meta+' · 可从其往事找到继承人','看继承人',jumpCmd(heir),'',{kind:'parentGone',reason:entry.reason,id:entry.id,heirId:entry.heirId}))
   }else{
    rows.push(row(role+' · '+(pname||entry.name)+' · '+(dead?'已老逝':'已迁出'),desc,meta,'',null,'',{kind:'parentGone',reason:entry.reason,id:entry.id,heirId:entry.heirId}))
   }
   continue
  }
  if(pid!=null||pname){
   rows.push(row(role+' · '+(pname||('未知'+role))+' · 已离开','已不在族中 · 可到族谱查阅往事','旧日亲人仍记在谱系','',null,'',{kind:'parentGone',reason:'离开',id:pid}))
  }
 }
 return rows
}
function childRows(t,child,s){
 const cs=childrenOf(t),pos=cs.findIndex(c=>c.id===child.id),mind=child.mind||{},age=ageOf(child,t),school=age>=3&&age<=17
 const hist=historyOf(mind),parents=Array.isArray(child.parents)?child.parents:[]
 const mother=adultAt(t,parents[0]),father=adultAt(t,parents[1])
 const rows=[
  row(safeName(child,'孩子')+' · '+age+'岁',sexLabel(child.sex)+' · 性格 '+traitsText(mind)+' · 教育方向 '+topicText(mind),'全族第 '+(pos+1)+' 位孩子 · 共 '+cs.length+' 位 · 方向来源 '+sourceLabel(mind.source),'跟随',cmd('focus',{id:child.id}),'',profileFamily(mind,child.sex,age,child.id,t,child))
 ]
 const strip=lineageStripRow(t,child,age)
 if(strip)rows.push(strip)
 const legacy=legacyRow(t,child,!!(s&&s.legacyFocus))
 if(legacy)rows.push(legacy)
 rows.push(
  row('最近成长',hist[0]||(age<3?'还在襁褓里 家人轮着抱':'下一次生日会写下新的一笔'),cs.length>1?'全族现有 '+cs.length+' 位孩子':'目前只有这个孩子',cs.length>1?'下一位孩子':'唯一',cmd('nextChild'),cs.length>1?'':'暂无其他孩子'),
  row('AI 选课',s.pending?'正按性格和双亲挑方向 请稍候':(s.error?'上次没选成 '+s.error:'结合性格和双亲手艺选课，从下个生日开始。'),'当前方向 '+topicText(mind)+' · 来源 '+sourceLabel(mind.source),s.pending?'选课中':'请 AI 选课',cmd('ai',{id:child.id}),!school?(age<3?'未满三岁 还不能请 AI 选课':'已经长大 请到成人页查看'):s.pending?'AI 正在选课 请稍候':'')
 )
 for(const key of TOPIC_KEYS){
  const active=mind.focus===key,practice=clamp((mind.practice||[])[TOPIC_KEYS.indexOf(key)])
  const roles=[]
  if(mother&&adultTopicKey(mother.p)===key)roles.push('母亲')
  if(father&&adultTopicKey(father.p)===key)roles.push('父亲')
  const roleText=roles.length?' · '+roles.join('和')+'擅长':''
  const reason=!school?(age<3?'未满三岁 还不能接受引导':'已经成年 请到成人页查看'):active?'会持续影响后续生日':''
  rows.push(row(topicName(key),TOPIC_HINT[key],'练习 '+practice+roleText,active?'已选':'引导',cmd('topic',{id:child.id,topic:key}),reason,{kind:'topic',topic:key,progress:practice,active}))
 }
 const pr=parentRows(t,child,child.id)
 rows.push(...pr)
 if(!pr.length)rows.push(row('父母','父母未记录',''))
 rows.push(...soulRows(mind),clanRow(t,cs))
 return rows
}
function adultRows(t,ent,s){
 const {index,life,mind}=ent,age=ageOf(life,t),as=adultsOf(t),pos=as.findIndex(a=>a.index===index)
 const due=num(life.due),pregnant=life.sex==='f'&&due>0,partner=adultAt(t,life.partner)
 const kids=Array.isArray(life.kids)?life.kids:[],cs=childrenOf(t),firstChild=defaultChild(t)
 const rows=[row(safeName(life,'成人')+' · '+age+'岁',sexLabel(life.sex)+' · 性格 '+traitsText(mind)+' · 童年方向 '+topicText(mind)+' · 擅长 '+adultTopicName(ent.p)+' · '+(partner?'伴侣 '+safeName(partner.life,'伴侣'):'还没有伴侣')+(pregnant?' · 正怀着孩子':''),'技能 '+adultSkillText(ent.p,mind),'跟随',cmd('focus',{id:life.id}),'',profileFamily(mind,life.sex,age,life.id,t,life))]
 const strip=lineageStripRow(t,life,age)
 if(strip)rows.push(strip)
 const legacy=legacyRow(t,life,!!(s&&s.legacyFocus))
 if(legacy)rows.push(legacy)
 if(ent.p.npcIntent)rows.push(row('个人意向 · DeepSeek',npcLabel(ent.p,t),'当前正在'+t.jobNames[ent.p.job],'记录'))
 if(pregnant){
  const day=Math.max(0,num(t.day,1)),remain=Math.max(0,due-day),passed=Math.min(3,Math.max(0,3-remain))
  rows.push(row('孕期 · 已过 '+passed+' 天 共 3 天','预产在第 '+due+' 天 · 还剩 '+remain+' 天 · 这一胎已经预留床位','全族已为孩子和孕期预留 '+reservedBeds(t)+' 张床位'))
 }
 rows.push(row('伴侣'+(partner?' · '+safeName(partner.life,'伴侣')+' · '+ageOf(partner.life,t)+'岁':''),partner?'性格 '+traitsText(partner.mind)+' · 擅长 '+adultTopicName(partner.p):'还没有伴侣 日子仍和族人一起过',partner?'点开看伴侣的天性和成长经历':'等缘分到了 族里会记下一笔',partner?'看伴侣':'暂无',cmd('adult',{index:partner?partner.index:index,id:partner?partner.life.id:life.id}),partner?'':'还没有伴侣'))
 rows.push(row('下一位成人','这是第 '+(pos+1)+' 位成人 · 全族共 '+as.length+' 位','换一位看看族里的其他人',as.length>1?'换一位':'唯一',cmd('nextAdult'),as.length>1?'':'全族只有这一位成人'))
 if(kids.length){
  for(const id of kids){
   const k=findLife(t,id);if(!k)continue
   const kl=k.kind==='child'?k.child:k.life,ka=ageOf(kl,t),km=kl.mind||{},status=k.kind==='child'?(ka<3?'幼儿':'学龄'):'已成年'
   rows.push(row('孩子 · '+safeName(kl,'孩子')+' · '+ka+'岁',status+' · 性格 '+traitsText(km)+' · 方向 '+topicText(km),k.kind==='child'?(ka>=3&&ka<=17?'在学龄里 可以接受引导':'还小 家人照看'):'已经成人 仍在族里生活','查看',jumpCmd(k)))
  }
 }else rows.push(row('自己的孩子','还没有孩子 族里的孩子也常来火塘边玩',''))
 const pr=parentRows(t,life,life.id)
 if(pr.length)rows.push(...pr);else rows.push(row('父母','父母未记录',''))
 rows.push(...soulRows(mind))
 rows.push(row('全族下一位孩子',firstChild?safeName(firstChild,'孩子')+' · '+ageOf(firstChild,t)+'岁 · 性格 '+traitsText(firstChild.mind||{})+' · 方向 '+topicText(firstChild.mind||{}):'族里现在还没有孩子',firstChild?'全族现有 '+cs.length+' 个孩子':'等新生命降生 火塘边会更热闹',firstChild?'看孩子':'暂无',cmd('nextChild'),firstChild?'':'族里现在还没有孩子'))
 rows.push(clanRow(t,cs))
 return rows
}
function archiveRows(t,entry){
 const rows=[]
 if(entry.expired)return [row('已离开部落','这位族人已不在最近 96 份档案中。','亲属姓名仍可在后代的家族页查看。','看族人',cmd('nextAdult'))]
 const dead=entry.reason==='老逝'
 const day=num(entry.day),age=num(entry.age),gen=num(entry.generation,1),line=entry.line||'荒原支系'
 const desc=(dead?('第'+day+'日老逝 · 享年'+age+'岁 · 归于'+(entry.destination||'先祖之地')):('第'+day+'日迁出 · 去往'+(entry.destination||'他乡')))+' · 第'+gen+'代 · '+line
 rows.push(row((entry.name||'族人')+' · '+(dead?'老逝':'迁出'),desc,'此人的往事已收入族谱','族谱',cmd('lineage'),'',{kind:'archiveProfile',id:entry.id,sex:entry.sex,age:entry.age,reason:entry.reason,line,generation:gen}))
 const heir=entry.heirId!=null?findLife(t,entry.heirId):null
 if(dead){
  if(heir)rows.push(row('接班人 · '+(entry.heirName||safeName(heir.kind==='child'?heir.child:heir.life,'族人')),'承接'+(entry.skill||'技艺')+' · 精进 +'+gainText(entry.gain),'老逝时把技艺交给了这位后人','看接班人',jumpCmd(heir),'',{kind:'heir',id:entry.heirId}))
  else if(entry.heirName)rows.push(row('家传技艺','传给 '+entry.heirName+' · '+entry.skill+' +'+gainText(entry.gain),'已离开部落',archiveEntry(t,entry.heirId)?'查档':'',archiveEntry(t,entry.heirId)?cmd('child',{id:entry.heirId}):null))
  else rows.push(row('家传技艺','没有记录在册的受传人',''))
 }
 const kids=Array.isArray(entry.kids)?entry.kids:[]
 let shown=0
 for(const kid of kids){
  const k=findLife(t,kid);if(!k)continue
  rows.push(kinJumpRow(t,k,'孩子'))
  if(++shown>=3)break
 }
 if(Array.isArray(entry.parentNames)&&entry.parentNames.length)rows.push(row('父母',entry.parentNames.filter(Boolean).join(' 与 '),'永久记在谱系里','',null,'',{kind:'kin'}))
 rows.push(row('在世族人','回到部落中继续观察。','','看族人',cmd('nextAdult')))
 return rows
}
function lineageRelations(t,focusEnt,focusEntry){
 const rows=[]
 if(focusEnt&&focusEnt.kind!=='archive'){
  const life=focusEnt.kind==='child'?focusEnt.child:focusEnt.life
  const ids=life.parentIds||[],names=life.parentNames||[]
  for(const [k,role] of [[0,'母亲'],[1,'父亲']]){
   const pid=ids[k];if(pid==null)continue
   const p=findLife(t,pid)
   if(p){rows.push(kinJumpRow(t,p,role));continue}
   const ae=archiveEntry(t,pid)
   rows.push(row(role+' · '+(names[k]||ae?.name||'亲人'),ae?(ae.reason==='老逝'?'享年 '+ae.age+' 岁':'迁往'+ae.destination)+' · 第 '+ae.generation+' 代 · '+ae.line:'已离开部落','',ae?'查档':'',ae?cmd('child',{id:pid}):null))
  }
  const kids=Array.isArray(life.kids)?life.kids:[]
  let shown=0
  for(const id of kids){
   const k=findLife(t,id);if(!k)continue
   rows.push(kinJumpRow(t,k,'孩子'))
   if(++shown>=3)break
  }
 }
 if(focusEntry){
  const heir=focusEntry.heirId!=null?findLife(t,focusEntry.heirId):null
  if(heir)rows.push(row('继承人 · '+(focusEntry.heirName||safeName(heir.kind==='child'?heir.child:heir.life,'族人')),'承接'+(focusEntry.skill||'技艺')+' · 精进 +'+gainText(focusEntry.gain),'老逝时把技艺交给了这位后人','看继承人',jumpCmd(heir),'',{kind:'heir',id:focusEntry.heirId}))
  const kids=Array.isArray(focusEntry.kids)?focusEntry.kids:[]
  let shown=0
  for(const id of kids){
   const k=findLife(t,id);if(!k)continue
   rows.push(kinJumpRow(t,k,'孩子'))
   if(++shown>=3)break
  }
 }
 return rows.slice(0,5)
}
function lineageEvents(t){
 const events=[],f=t.family
 const archive=Array.isArray(f.archive)?f.archive:[]
 const journeys=Array.isArray(f.journeys)?f.journeys:[]
 let seq=0
 for(const e of archive){
  if(!e)continue
  if(e.reason==='老逝')events.push({day:num(e.day),seq:seq++,type:'death',e})
  else if(e.reason==='迁出'&&!journeys.some(j=>j.kind==='迁出'&&j.day===e.day&&j.names.includes(e.name)))events.push({day:num(e.day),seq:seq++,type:'exit',e})
 }
 for(const j of journeys){
  if(!j)continue
  events.push({day:num(j.day),seq:seq++,type:'journey',j})
 }
 events.sort((a,b)=>b.day-a.day||a.seq-b.seq)
 return events
}
function eventRow(t,ev){
 if(ev.type==='death'){
  const e=ev.e,heir=e.heirId!=null?findLife(t,e.heirId):null
  const skill=e.skill||'技艺'
  const desc='第'+num(e.day)+'日 · 享年'+num(e.age)+'岁'+(e.heirName?(' · 传'+skill+'给'+e.heirName+' 精进 +'+gainText(e.gain)):(' · 归于'+(e.destination||'先祖之地')))
  const meta='第'+num(e.generation,1)+'代 · '+(e.line||'荒原支系')
  return row('老逝 · '+(e.name||'族人'),desc,meta,heir?'看继承人':'',heir?jumpCmd(heir):null,'',{kind:'lineageEvent',event:'death',id:e.id,heirId:heir?e.heirId:null})
 }
 if(ev.type==='exit'){
  const e=ev.e,meta='第'+num(e.generation,1)+'代 · '+(e.line||'荒原支系')
  return row('迁出 · '+(e.name||'族人'),'第'+num(e.day)+'日 · 去往'+(e.destination||'他乡'),meta,'迁出',null,'',{kind:'lineageEvent',event:'exit',id:e.id})
 }
 const j=ev.j,names=Array.isArray(j.names)?j.names.filter(Boolean):[],count=num(j.count,names.length)
 const shown=names.length>6?names.slice(0,6).join('、')+' 等'+names.length+'人':names.join('、')
 return row(j.kind+' · '+(j.place||'他乡'),'第'+num(j.day)+'日 · '+(j.reason||'迁徙')+' · 共'+count+'人',shown||'族人同行','',null,'',{kind:'lineageEvent',event:'journey',journey:j.kind})
}
function lineageRows(t,s,elders){
 const rows=[],f=t.family
 const oid=s.origin&&s.origin.id!=null?s.origin.id:null
 const focusEnt=oid!=null?findLife(t,oid):null
 const focusEntry=oid!=null&&!focusEnt?archiveEntry(t,oid):null
 const focusLife=focusEnt&&focusEnt.kind!=='archive'?(focusEnt.kind==='child'?focusEnt.child:focusEnt.life):null
 const focusName=focusLife?safeName(focusLife,'族人'):(focusEntry?focusEntry.name:'族人')
 rows.push(row(focusName+' 的族谱','查看亲属与部落往事','','返回',cmd('lineageBack'),'',{kind:'lineageBack'}))
 const summaryDesc='累计老逝 '+num(f.deaths)+' · 迁出 '+num(f.departures)+' · 迁入 '+num(f.arrivals)+' · 传艺 '+num(f.bequests)
 const summaryMeta='最高第 '+num(f.maxGeneration,1)+' 代 · 暮年 '+elders+' 人 · 在世 '+num(t.population,t.people?.length||0)+' 人'
 rows.push(row('氏族总览',summaryDesc,summaryMeta,'',null,'',{kind:'lineageSummary',deaths:num(f.deaths),departures:num(f.departures),arrivals:num(f.arrivals),bequests:num(f.bequests),maxGeneration:num(f.maxGeneration,1)}))
 rows.push(...lineageRelations(t,focusEnt,focusEntry))
 const events=lineageEvents(t)
 const size=4,total=events.length,pages=Math.max(1,Math.ceil(total/size))
 const page=Math.min(pages-1,Math.max(0,Math.floor(Number(s.lineagePage)||0)))
 s.lineagePage=page
 if(!total)rows.push(row('往事','氏族还没有离世、迁出或迁入记录','故事仍在继续','',null,'',{kind:'lineageEvent',event:'empty'}))
 else for(const ev of events.slice(page*size,page*size+size))rows.push(eventRow(t,ev))
 if(pages>1){
  if(page>0)rows.push(row('上一页','翻阅更近的往事','第 '+(page+1)+' / '+pages+' 页','上一页',cmd('lineagePage',{page:page-1}),'',{kind:'lineagePage'}))
  if(page<pages-1)rows.push(row('下一页','翻阅更早的往事','第 '+(page+1)+' / '+pages+' 页 · 共 '+total+' 条','下一页',cmd('lineagePage',{page:page+1}),'',{kind:'lineagePage'}))
 }
 return rows
}
export function familyPage(t){
 if(!t||!t.family)return {key:'family',label:'家族',note:'旧式聚落不记家族谱系',rows:[]}
 const sum=familySummary(t,false)
 const s=uiOf(t)
 if(lineageOn(t)&&s.view==='lineage'){
  const elders=sum.elders
  const note='氏族往事 · 老逝 '+num(t.family.deaths)+' · 迁出 '+num(t.family.departures)+' · 迁入 '+num(t.family.arrivals)+' · 最高第 '+num(t.family.maxGeneration,1)+' 代 · 暮年 '+elders+' 人'
  return {key:'family',label:'家族',note,rows:lineageRows(t,s,elders)}
 }
 const note='全族 '+sum.population+' 人 · 孩子 '+sum.children+' 人 · 待产 '+sum.pregnancies+' 人 · 伴侣 '+sum.couples+' 对'
 const ent=current(t,s)
 if(!ent)return {key:'family',label:'家族',note,rows:[row('家族','尚无成人或孩子','旧式聚落不记家族谱系','',cmd('home'),'尚无家族成员')]}
 if(ent.kind==='archive')return {key:'family',label:'家族',note,rows:archiveRows(t,ent.entry,s)}
 return {key:'family',label:'家族',note,rows:ent.kind==='child'?childRows(t,ent.child,s):adultRows(t,ent,s)}
}
// 选中成人时优先聚焦其未成年孩子，否则聚焦本人。供社会面板与视角入口调用。
export function selectFamily(t,adultIndex){
 if(!t||!t.family)return false
 const adult=adultAt(t,adultIndex);if(!adult)return false
 const s=uiOf(t);cancelPending(s);s.adultIndex=adultIndex;s.view='person';s.legacyFocus=false;s.origin=null
 if(lineageOn(t))s.adultId=adult.life.id
 const kids=Array.isArray(adult.life.kids)?adult.life.kids:[]
 const kidId=kids.find(id=>{const e=findLife(t,id);return e&&e.kind==='child'})
 if(kidId){s.id=kidId;s.home=false}else{s.id=adult.life.id;s.home=false}
 return true
}
// 直接显示给定永久id的在世成员个人页，并让传承记录醒目可见。
export function selectLineage(t,id){
 if(!t||!t.family||id==null)return false
 const ent=findLife(t,id);if(!ent)return false
 const s=uiOf(t);cancelPending(s)
 s.view='person';s.origin=null;s.legacyFocus=true;s.lineagePage=0
 s.id=ent.kind==='child'?ent.child.id:ent.life.id
 s.home=ent.kind==='adult'
 if(ent.kind==='adult'){s.adultIndex=ent.index;s.adultId=ent.life.id}
 return true
}
export async function familyAction(t,cmdData,ctx={}){
 const {view,study,toast,paint,close}=ctx||{},say=text=>notice(toast,text),draw=()=>refresh(paint)
 try{
  if(!t||!t.family||!cmdData||cmdData.op!=='family'){say('此处不办家族事务');return {ok:false}}
  const s=uiOf(t),act=String(cmdData.act||'')
  if(act==='ai'){
   const ent=current(t,s),child=ent&&ent.kind==='child'?ent.child:null
   if(!child||cmdData.id==null||cmdData.id!==child.id){say('所选孩子不符 请重新选择');draw();return {ok:false}}
   await aiLesson(t,s,{study,toast,paint});return {ok:true}
  }
  if(act==='lineage'||act==='tree'){
   if(!lineageOn(t)){say('此世不留族谱');draw();return {ok:false}}
   const ent=current(t,s)
   const originId=ent?(ent.kind==='child'?ent.child.id:ent.kind==='adult'?ent.life.id:ent.id??ent.entry?.id??null):null
   cancelPending(s)
   s.origin={id:originId,home:s.home,adultId:s.adultId,adultIndex:s.adultIndex,legacyFocus:s.legacyFocus}
   s.view='lineage';s.lineagePage=0;draw();return {ok:true}
  }
  if(act==='lineageBack'||act==='back'||act==='return'){
   s.view='person';s.lineagePage=0
   if(s.origin){
    const o=s.origin
    if(o.id!=null&&(findLife(t,o.id)||archiveEntry(t,o.id))){s.id=o.id;s.home=false}
    if(o.home&&o.adultId!=null){s.home=true;s.id=null;s.adultId=o.adultId;s.adultIndex=o.adultIndex??s.adultIndex}
    s.legacyFocus=!!o.legacyFocus;s.origin=null
   }
   draw();return {ok:true}
  }
  if(act==='lineagePage'||act==='page'){
   const p=Math.floor(Number(cmdData.page))
   s.lineagePage=Number.isFinite(p)&&p>=0?p:0
   draw();return {ok:true}
  }
  if(act==='child'){
   const ent=findLife(t,cmdData.id)
   if(!ent){
    if(lineageOn(t)&&archiveEntry(t,cmdData.id)){
     cancelPending(s);s.home=false;s.id=cmdData.id;s.view='person';s.legacyFocus=false;s.origin=null;draw();return {ok:true}
    }
    say('此人已不在家族');draw();return {ok:false}
   }
   cancelPending(s);s.id=cmdData.id;s.home=false;s.view='person';s.legacyFocus=false;s.origin=null
   if(ent.kind==='adult'){s.adultIndex=ent.index;if(lineageOn(t))s.adultId=ent.life.id}
   draw();return {ok:true}
  }
  if(act==='adult'){
   const wantId=cmdData.id
   let adult=null
   if(wantId!=null){
    const ent=findLife(t,wantId)
    if(ent&&ent.kind==='adult')adult=ent
    else if(ent&&ent.kind==='child'){
     cancelPending(s);s.id=wantId;s.home=false;s.view='person';s.legacyFocus=false;s.origin=null;draw();return {ok:true}
    }else if(lineageOn(t)&&archiveEntry(t,wantId)){
     cancelPending(s);s.home=true;s.id=null;s.adultId=wantId;s.view='person';s.legacyFocus=false;s.origin=null;draw();return {ok:true}
    }else{say('未见这位成人');draw();return {ok:false}}
   }else{
    adult=adultAt(t,Number(cmdData.index))
    if(!adult){say('未见这位成人');draw();return {ok:false}}
   }
   cancelPending(s);s.home=true;s.id=null;s.adultIndex=adult.index;s.view='person';s.legacyFocus=false;s.origin=null
   if(lineageOn(t))s.adultId=adult.life.id
   draw();return {ok:true}
  }
  if(act==='nextChild'){
   const cs=childrenOf(t);if(!cs.length){say('家中暂无孩子');draw();return {ok:false}}
   const ent=current(t,s),cur=ent&&ent.kind==='child'?cs.findIndex(c=>c.id===ent.child.id):-1,next=cs[(cur+1+cs.length)%cs.length]
   cancelPending(s);s.home=false;s.id=next.id;s.view='person';s.legacyFocus=false;s.origin=null;draw();return {ok:true}
  }
  if(act==='nextAdult'){
   const as=adultsOf(t);if(!as.length){say('家族暂无成人');draw();return {ok:false}}
   const ent=current(t,s),cur=ent&&ent.kind==='adult'?as.findIndex(a=>a.index===ent.index):as.findIndex(a=>a.index===s.adultIndex),next=as[(cur+1+as.length)%as.length]
   cancelPending(s);s.home=true;s.id=null;s.adultIndex=next.index;s.view='person';s.legacyFocus=false;s.origin=null
   if(lineageOn(t))s.adultId=next.life.id
   draw();return {ok:true}
  }
  if(act==='home'){
   const ent=current(t,s),motherIndex=ent&&ent.kind==='child'&&Array.isArray(ent.child.parents)?ent.child.parents[0]:null
   cancelPending(s);s.home=true;s.id=null;s.view='person';s.legacyFocus=false;s.origin=null
   if(!adultAt(t,s.adultIndex)){
    if(adultAt(t,motherIndex))s.adultIndex=motherIndex
    else{const as=adultsOf(t);s.adultIndex=as.length?as[0].index:0}
   }
   const a=adultAt(t,s.adultIndex);if(a&&lineageOn(t))s.adultId=a.life.id
   draw();return {ok:true}
  }
  if(act==='topic'){
   const ent=current(t,s)
   if(!ent||ent.kind!=='child'){say('只有孩子可以接受引导');draw();return {ok:false}}
   if(cmdData.id==null||cmdData.id!==ent.child.id){say('所选孩子不符 请重新选择');draw();return {ok:false}}
   const age=ageOf(ent.child,t);if(age<3||age>17){say('三到十七岁才能接受引导');draw();return {ok:false}}
   const topic=String(cmdData.topic||'')
   if(!TOPIC_KEYS.includes(topic)||!TOPICS||!Object.prototype.hasOwnProperty.call(TOPICS,topic)){say('未见这个培养方向');draw();return {ok:false}}
   cancelPending(s)
   const lesson={id:ent.child.id,topic,source:'player'};let ok=false
   try{ok=teach(t,lesson)===true}catch{ok=false}
   if(ok){if(study&&typeof study.record==='function')study.record(t,'lesson',lesson);say('已把孩子往'+topicName(topic)+'方向引导 下一次生日会看见成长')}
   else say('这个方向已经选过 可以换一个或让孩子自己走')
   draw();return {ok}
  }
  if(act==='focus'){
   const ent=current(t,s),entId=ent?(ent.kind==='child'?ent.child.id:ent.kind==='adult'?ent.life.id:ent.id??ent.entry?.id??null):null
   if(cmdData.id!=null&&cmdData.id!==entId){say('所选人物不符 请重新选择');draw();return {ok:false}}
   const ok=observe(t,ent,{view,close});if(!ok)say('无法定位此人');draw();return {ok}
  }
  say('未知家族指令');draw();return {ok:false}
 }catch(err){say(err&&err.message?String(err.message):'家族事务未成');draw();return {ok:false}}
}
async function aiLesson(t,s,{study,toast,paint}){
 const say=text=>notice(toast,text),draw=()=>refresh(paint)
 if(s.pending){say('AI 正在选课 请稍候');return}
 const ent=current(t,s)
 if(!ent||ent.kind!=='child'){say('只有学龄孩子可以请 AI 选课');draw();return}
 const child=ent.child,age=ageOf(child,t)
 if(age<3||age>17){say('三到十七岁才能请 AI 选课');draw();return}
 const id=child.id,before={focus:child.mind?.focus||'',source:child.mind?.source||''},token=++s.token
 s.id=id;s.home=false;s.error='';s.pending={token,id};draw()
 let error=''
 try{
  const result=await suggestLesson(t,id)
  if(token!==s.token||!s.pending||s.pending.token!==token)return
  const now=findLife(t,id),nowChild=now&&now.kind==='child'?now.child:null
  if(!nowChild)error=now&&now.kind==='adult'?'孩子已经长大 请到成人页查看':'所选孩子已变化 请重新选择'
  else{
   const nowAge=ageOf(nowChild,t),m=nowChild.mind||{}
   if(nowAge<3||nowAge>17)error='孩子已经长大 请到成人页查看'
   else if(m.source==='player'&&(m.focus!==before.focus||m.source!==before.source))error='孩子的方向刚被手动改过 请重新选课'
   else if(!result||result.id!==id||!TOPIC_KEYS.includes(String(result.topic||'')))error='AI 没给出可用的方向 请再试'
   else{
    const lesson={id,topic:String(result.topic),source:'ai'};let ok=false
    try{ok=teach(t,lesson)===true}catch{ok=false}
    if(token!==s.token||!s.pending||s.pending.token!==token)return
    if(ok){if(study&&typeof study.record==='function')study.record(t,'lesson',lesson);say('AI 已为孩子选定 '+topicName(lesson.topic)+' 方向 下一次生日会见成长')}
    else error='这个方向和现在一样 不用重复选'
   }
  }
 }catch(err){
  if(token!==s.token||!s.pending||s.pending.token!==token)return
  error=err&&err.message?String(err.message):'AI 暂时没有回应 请稍后再试'
 }
 if(s.pending&&s.pending.token===token){s.pending=null;if(error){s.error=error;say(error)}}
 draw()
}
