// Calendar years are independent of birthdays. Only observations and actual
// lifecycle transitions enter the ledger. Never copy social/knowledge text.
export const YEAR_DAYS=4
const yearOf=day=>1+Math.floor((day-1)/YEAR_DAYS)
const topics=['采集','林木','工艺','祭仪'],axes=['勇气','好奇','耐心','共情']
const life=p=>p?.life??p
const currentDay=t=>Math.max(1,Math.floor(t.day||1))

// Store four rounded scores in one exact integer. -1 denotes unavailable
// (not a zero skill), notably before the child's adult skills are assigned.
function pack(values){
 if(!values||values.length<4)return -1
 let n=0
 for(let i=3;i>=0;i--)n=n*101+Math.min(100,Math.max(0,Math.floor(values[i]||0)))
 return n
}
const score=(n,i)=>Math.floor(n/101**i)%101
function snapshot(p,day){
 const l=life(p),m=l.mind
 const row=[day,l.age,p.job??-1,pack(p.skills),pack(m?.practice),pack(m?.axes),m?.traits?.length||0]
 if(l.body?.last)row[8]=l.body.last
 return row
}
function identity(t,p){
 const l=life(p)
 return {id:l.id,name:l.name,sex:l.sex,origin:l.origin||'',generation:l.generation||1,
  parents:l.parentIds?.slice()??(l.parents||[]).map(i=>t.people?.[i]?.life?.id).filter(Boolean),
  kids:l.kids?.slice()||[],traits:l.mind?.traits?.slice()||[],status:'在世',rows:[]}
}
function observe(t,p,day){
 const l=life(p)
 if(!l?.id||day<l.bornDay)return
 const books=t.family.journals??={}
 const book=books[l.id]??=identity(t,p)
 const row=snapshot(p,day),prev=book.rows.at(-1)
 if(prev&&yearOf(prev[0])===yearOf(day)){
  if(prev[7])row[7]=prev[7]
  book.rows[book.rows.length-1]=row
 }else book.rows.push(row)
 if(row[6]!==book.traits.length)book.traits=l.mind?.traits?.slice()||[]
 if(l.kids?.length!==book.kids.length)book.kids=l.kids?.slice()||[]
 return book
}

// Capture year end before the new day's age, exits and lessons. The current
// partial year is projected on read; no per-frame or per-day history scan.
export function closeLifeYear(t,previous,day){
 if(!previous||yearOf(previous)===yearOf(day))return
 const books=t.family.journals
 if(!books)return
 for(const p of t.people)if(books[p.life?.id])observe(t,p,previous)
 for(const c of t.family.children)if(books[c.id])observe(t,c,previous)
}
export function lifeEvent(t,p,kind,arg=null){
 if(!t?.family)return
 const day=currentDay(t),book=observe(t,p,day)
 if(!book)return
 const events=book.rows.at(-1)[7]??=[]
 if(kind==='focus'){
  const prior=events.findIndex(e=>e[1]==='focus')
  if(prior>=0)events.splice(prior,1)
 }
 events.push([day,kind,arg])
 if(kind==='老逝'||kind==='病逝'||kind==='饿死'||kind==='迁出')book.status=kind
}

function describe(t,kind,arg,brief){
 const who=brief?'':t.family.journals?.[arg]?.name||arg
 switch(kind){
 case 'start':return '作为先民加入聚落'
 case 'arrive':return '迁入聚落'
 case 'born':return '出生'
 case 'record':return '首次记录在聚落的生活'
 case 'partner':return brief?'结为伴侣':'与'+who+'结为伴侣'
 case 'child':return brief?'有了孩子':'孩子'+who+'出生'
 case 'widowed':return '伴侣离世'
 case 'separated':return '伴侣迁出'
 case 'reflection':return '复盘'+topics[arg]+'经验'
 case 'lesson':return '学习'+topics[arg]
 case 'focus':return '学习方向改为'+topics[arg]
 case 'adult':return '成年'+(topics[arg]?'，专长为'+topics[arg]:'')
 case '老逝':return '老逝'
 case '饿死':return '因长期断粮而饿死'
 case '病逝':return '因长期健康负担而病逝'
 case '迁出':return brief?'迁出聚落':'迁往'+arg
 default:return ''
 }
}
function growth(prev,row,k,labels){
 if(!prev||prev[k]<0||row[k]<0||row[k]===prev[k])return ''
 let best=-1,gain=0
 for(let i=0;i<4;i++){
  const diff=score(row[k],i)-score(prev[k],i)
  if(diff>gain){gain=diff;best=i}
 }
 return gain?labels[best]+(k===4?'练习':k===3?'技能':'')+'提升至'+score(row[k],best):''
}
function entry(t,book,prev,row,brief){
 const [day,age,job]=row,history=[]
 const skill=growth(prev,row,3,topics)||growth(prev,row,4,topics)
 const personality=growth(prev,row,5,axes)
 if(skill)history.push(skill)
 if(personality)history.push(personality)
 if(!brief&&row[6]>(prev?.[6]||0))history.push('性格特征为'+book.traits.slice(prev?.[6]||0,row[6]).join('、'))
 for(const [when,kind,arg] of row[7]||[]){
  const text=describe(t,kind,arg,brief)
  if(text)history.push(brief?text:'第'+when+'日 '+text)
 }
 if(!history.length)history.push(topics[job]?'分工为'+topics[job]:age<18?'在聚落成长':'在聚落生活')
 return {year:yearOf(day),day,age,history,...(!brief&&row[8]?{body:row[8]}:{})}
}

function project(t,book,p,brief){
 const rows=book.rows,day=currentDay(t)
 const live=p&&book.status==='在世'&&day>=life(p).bornDay
 const latest=live?snapshot(p,day):null
 let count=rows.length
 if(latest&&count&&yearOf(rows[count-1][0])===yearOf(day)){
  if(rows[count-1][7])latest[7]=rows[count-1][7]
  count--
 }
 const years=[]
 for(let i=brief?Math.max(0,count+(latest?1:0)-3):0;i<count;i++)
  years.push(entry(t,book,rows[i-1],rows[i],brief))
 if(latest)years.push(entry(t,book,rows[count-1],latest,brief))
 return years
}
function findPerson(t,p){
 if(typeof p!=='string')return p
 return t.people?.find(x=>x.life?.id===p)||t.family?.children?.find(x=>x.id===p)
}
function view(t,book,p){
 const {id,name,sex,origin,generation,status}=book
 const traits=p?.life?.mind?.traits??p?.mind?.traits??book.traits
 return {id,name,sex,origin,generation,status,parents:book.parents.slice(),kids:book.kids.slice(),
  traits:traits.slice(),years:project(t,{...book,traits},p,false)}
}
export function lifeView(t,p){
 const person=findPerson(t,p),id=life(person)?.id??p
 const book=t.family?.journals?.[id]??(person&&identity(t,person))
 return book?.rows?view(t,book,person):{years:[]}
}
export function lifeSummary(t,p){
 const person=findPerson(t,p),id=life(person)?.id??p
 const book=t.family?.journals?.[id]??(person&&identity(t,person))
 if(!book?.rows)return []
 return project(t,book,person,true).map(({age,history})=>age+'岁，'+history.slice(-2).join('，'))
}
export function lifeReport(t){
 const active=new Map()
 for(const p of t.people||[])if(p.life)active.set(p.life.id,p)
 for(const c of t.family?.children||[])active.set(c.id,c)
 const people=[]
 for(const book of Object.values(t.family?.journals||{})){
  people.push(view(t,book,active.get(book.id)))
  active.delete(book.id)
 }
 for(const p of active.values())people.push(lifeView(t,p))
 return {yearDays:YEAR_DAYS,year:yearOf(currentDay(t)),people}
}
