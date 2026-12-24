import {pages} from './speech.mjs'
import {talent} from './talent.mjs'
import {lifeReport,lifeSummary,recollection,npcId,frequencyDraw,YEAR_DAYS} from './world.mjs'
import {events} from './event-types.mjs'

// No permanent elite flag. Every opportunity is evaluated for this actor,
// this field and this stage of life. Rolls do not consume simulation RNG.
export class Reflection {
 constructor(){
  this.chances=new Map()
  this.words=new Map()
  this.briefs=new WeakMap()
  this.history=[]
  this.stats={ordinary:{opportunities:0,chosen:0},notable:{opportunities:0,chosen:0}}
 }
 draw(t,p,index,ordinal,mode,field=null){
  const id=npcId(p),rating=talent(t,p,field??index)
  const own=this.chances.get(id)??{misses:0}
  const catchup=Math.min(.22,Math.max(0,own.misses-2)*.02)
  const repeated=own.day===t.day?.35:1
  const scale=mode==='high'?1.25:1
  const base=mode==='high'?.21:.13
  const chance=Math.max(.06,Math.min(.94,(base+rating.chance*scale+catchup)*repeated))
  const roll=frequencyDraw(t.seed,ordinal,11003+index+37*p.i)
  const chosen=roll<chance
  if(chosen){own.misses=0;own.day=t.day}
  else own.misses++
  this.chances.set(id,own)
  const stat=this.stats[rating.notable?'notable':'ordinary']
  stat.opportunities++
  if(chosen)stat.chosen++
  const entry={actor:id,day:t.day,event:events[index],...(field!=null?{field:events[field]}:{}),chance:+chance.toFixed(4),roll:+roll.toFixed(4),notable:rating.notable,
   reasons:[...rating.reasons,...(catchup?['多次未入选']:[])],chosen}
  this.history.push(entry);if(this.history.length>128)this.history.shift()
  return entry
 }
 // A short, fictional first-person feeling is presentation only. It is not
 // knowledge, evidence, a generated command or an input to later judgements.
 remember(t,p,line,event){
  if(!p||typeof line!=='string'||!line)return
  const id=npcId(p),year=Math.floor((t.day-1)/YEAR_DAYS)+1
  let byYear=this.words.get(id)
  if(!byYear)this.words.set(id,byYear=new Map())
  const note={day:t.day,event,feeling:line}
  Object.defineProperty(note,'display',{value:{parts:pages(line,24),at:t.time}})
  byYear.set(year,note)
  return line
 }
 view(t,p){
  const id=npcId(p),key=t.day+'-'+(p.life?.mind?.traits?.length||0)+'-'+(t.knowledge?.chronicle?.version||0)
  let cache=this.briefs.get(p)
  if(cache?.key!==key){
   const l=p.life,traits=l?.mind?.traits?.slice(0,2).join('、')
   const recent=recollection(t,id)?.summary||lifeSummary(t,p).at(-1)?.replace(/^\d+岁，/,'')
   cache={key,biography:[l?.age!=null?l.age+'岁':'',traits,recent].filter(Boolean).join(' · ').slice(0,30)}
   this.briefs.set(p,cache)
  }
  const note=this.words.get(id)?.get(Math.floor((t.day-1)/YEAR_DAYS)+1)
  const show=note?.display
  return {biography:cache.biography,thought:note?.day===t.day?show.parts[Math.floor((t.time-show.at)/.95)%show.parts.length]:''}
 }
 report(t){
  const journal=lifeReport(t)
  for(const person of journal.people){
   const notes=this.words.get(person.id)
   if(notes)for(const y of person.years){const memo=notes.get(y.year);if(memo)y.reflection=memo}
  }
  return {...journal,selection:this.stats,recent:this.history}
 }
}
