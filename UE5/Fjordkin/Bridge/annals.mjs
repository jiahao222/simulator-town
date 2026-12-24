import {cleanLine} from './compact.mjs'
import {pages} from './speech.mjs'

// Shared only for equal public snapshots of the same seed, prompt version
// and model. The active game's completed volumes survive cache eviction.
const recent=new Map()
function caption(row,title,source){
 row.title=title
 row.text=title===row.fact?row.fact:title+' · '+row.fact
 row.source=source
}
export class Annals{
 constructor(t){
  this.t=t
  this.entries=[]
  this.pending=null
  this.banner=null
 }
 show(row){
  this.banner={year:row.year,pages:pages(row.text,28),start:this.t.time}
 }
 view(){
  const b=this.banner
  if(!b)return ''
  const age=this.t.time-b.start
  const i=Math.floor(age/1.5)
  return age>=0&&i<b.pages.length?'大陆年记 · 第'+b.year+'年  '+b.pages[i]:''
 }
 observe(generate,eligible){
  const years=this.t.knowledge.yearbook?.years
  if(!years||this.entries.length>=years.length)return
  this.pending=null
  for(let i=this.entries.length;i<years.length;i++){
   const y=years[i]
   const row={...y,text:y.fact,source:'local'}
   this.entries.push(row)
   if(!eligible||i!==years.length-1)continue
   const state={前两年:years.slice(Math.max(0,i-2),i).map(x=>[x.year,x.kind,x.fact.slice(0,28)]),
    本年:{年:y.year,时代:y.stage,大事:y.fact}}
   const key=JSON.stringify(['annal-extract-v2',generate.model,this.t.seed,state])
   if(recent.has(key))caption(row,recent.get(key),'cache')
   else if(y.kind!=='平年')this.pending={key,row,info:{mode:'annal',topic:'camp',state},request:{topic:'camp'}}
  }
  this.show(this.entries.at(-1))
 }
 finish(job,raw){
  const text=cleanLine(raw)
  if(!text)return
  // Retain the model's draft for the research export. Only verbatim spans
  // of the true annual fact can be printed, even if a provider adds prose.
  job.row.draft=text
  const candidates=text.match(/[\u3400-\u9fff]+/g)||[]
  const title=candidates.find(x=>x.length>=2&&x.length<=8&&job.row.fact.includes(x))
  if(!title)return
  caption(job.row,title,'model')
  recent.set(job.key,title)
  if(recent.size>512)recent.delete(recent.keys().next().value)
  if(job.row===this.entries.at(-1))this.show(job.row)
  return job.row.text
 }
 report(){return this.entries.map(x=>({...x,context:x.context.slice()}))}
}
