// Personal know-how uses the same expiring evidence, rehearsal and relay as
// other inventions. An audit entry is never proof that a particular actor knows.
import {known,observeMaterial,lessonPlan,rehearse} from './experience.js'
import {draw} from './checks.js'
import {npcId} from './npcIntent.js'
import {rememberMeal} from './foodMemory.js'

export function startBand(t){
 if(!t.knowledge.realm?.primal||!t.knowledge.land)return
 t.knowledge.land.practice={traces:[],first:{},work:0,stones:Math.floor(15+draw(t.seed,0,3150)*16),shelter:false}
 ;(t.knowledge.hands??={}).fire=0
}
export function trace(t,p,key,op,ops,values={}){
 const journal=t.knowledge.land.practice
 const row={day:t.day,actor:npcId(p),key,op,ops,...values}
 journal.first[key+'/'+op]??=row
 journal.traces.push(row)
 if(journal.traces.length>192)journal.traces.shift()
}
export function method(t,p,name){
 return known(t,p).find(x=>x.name===name&&x.kind==='measurement'&&x.qualities.includes('复现'))
}
export function confirmMethod(t,p,key,name,tags){
 const m=method(t,p,name)
 if(m){rehearse(t,p,[m.id]);return}
 observeMaterial(t,p,{id:'practice-'+key,name,tags,amount:1,values:[['复现',1,'次']]},'复现')
 trace(t,p,key,'learn',['inspect','imprint'],{name})
 t.log?.(p.life.name+'摸索出了'+name)
}
export function demonstrate(t,p,key,name){
 const fact=method(t,p,name)
 if(!fact)return
 rehearse(t,p,[fact.id])
 const q=t.people.find(c=>c!==p&&!c.walk&&!c.stagger&&!c.defending&&Math.hypot(c.x-p.x,c.y-p.y)<.048&&!method(t,c,name))
 if(!q)return
 const relay=lessonPlan(t,p,q,'近旁模仿')
 if(relay.apply(['select','K'+fact.id])&&relay.apply(['relay','other'])&&relay.commit())
  trace(t,q,key,'copy',['observe','relay','imprint'],{from:npcId(p),name})
}
// Every trial needs paid work by an actor at the material. Heat, cutting and
// cover can be tried in any order. None is unlocked by a level or a timer.
const attempts=[
 {id:'heat',name:'引火',hint:'两手夹紧干枝来回搓热了',tags:['枯枝','火绒'],goal:'揉搓枯枝',clip:'Tend'},
 {id:'cover',name:'搭挡风棚',hint:'这片大叶挡住风的凉意',tags:['枯枝','叶'],goal:'把枝叶拢在一起',clip:'Bind'},
 {id:'edge',name:'打制石片',hint:'尖石划过我手心，皮开了',tags:['石块','硬木'],goal:'敲碰石块',clip:'Strike'}
]
export function campPractice(t,p,spent){
 const a=t.knowledge?.land?.practice
 if(!a||!p||spent<=0)return
 const h=t.knowledge.hands
 a.work+=spent
 if(a.work<.43)return
 a.work-=.43
 const available=attempts.filter(d=>d.id==='heat'?!h.fire&&!(h.soakUntil>t.time):
  d.id==='cover'?!a.shelter:a.stones>0&&!a.flakes)
 if(!available.length)return
 const pick=draw(t.seed,a.turn=(a.turn||0)+1,3241)
 const d=available[Math.floor(pick*available.length)]
 const data=p.life.sensed??={},v=data[d.id]??={attempts:0}
 p.handwork={task:d.goal,clip:d.clip,material:d.id==='edge'?'stone':'wood',until:t.time+2.2}
 if(!v.day){
  v.day=t.day;rememberMeal(t,p,d.hint,'',0)
  trace(t,p,d.id,'notice',['skill','observe'],{hint:d.hint})
  return
 }
 if(v.day===t.day||v.tried===t.day)return
 v.tried=t.day
 if(d.id==='edge')a.stones--
 const weather=d.id==='heat'?(t.season.id==='rain'?-.26:t.dry?.12:0):0
 const success=draw(t.seed,a.turn,3242)<Math.min(.91,.16+.003*p.skills[2]+.06*v.attempts+weather)
 v.attempts++
 trace(t,p,d.id,success?'pass':'fail',['skill','take','try','check'],{wood:.43,stones:d.id==='edge'?1:0})
 if(!success)return
 if(d.id==='heat')h.fire=1
 if(d.id==='cover')a.shelter=true
 if(d.id==='edge')a.flakes=6
 confirmMethod(t,p,d.id,d.name,d.tags)
 demonstrate(t,p,d.id,d.name)
}
export function sawPlant(t,p,id,s,name){
 const mem=p.life.plantSigns??={}
 const v=mem[id]??={}
 if(s.sprouts>=t.day&&s.sproutDay&&(!v.sprout||t.day-v.sprout>8||v.compared===v.sprout&&v.sprout!==s.sproutDay)){
  v.sprout=s.sproutDay
  v.seen=t.day
  rememberMeal(t,p,'见落粒冒芽的',name,0)
  trace(t,p,id,'sprout',['observe'],{patch:v.sprout})
 }
 if(v.sprout&&s.heads?.some(x=>x.start===v.sprout&&x.until>=t.day)&&v.seen<t.day&&v.compared!==v.sprout){
  v.compared=v.sprout
  v.idea=t.day
  rememberMeal(t,p,'看见嫩芽后来结出',name,0)
  trace(t,p,id,'connect',['observe','compare'],{patch:v.compared})
  return true
 }
 return false
}
export function willing(t,p,id){
 const v=p.life.plantSigns?.[id]
 return v?.idea<t.day&&t.day-v.idea<=22
}
export const cropMethod=name=>'复种'+name
export function knowsCrop(t,p,name){return !!method(t,p,cropMethod(name))}
export function plotFeedback(t,p,id,name,s){
 const i=s.results?.findIndex(x=>x.who===npcId(p)&&x.until>=t.day)??-1
 if(i<0)return
 const [result]=s.results.splice(i,1)
 trace(t,p,id,result.success?'verified':'loss',['inspect','compare','check'],{planted:result.day})
 if(!result.success){
  rememberMeal(t,p,'试埋后没长出',name,0)
  return 'loss'
 }
 confirmMethod(t,p,id,cropMethod(name),['食物','种子',name])
 return 'verified'
}
