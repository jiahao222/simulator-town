import {lifeEvent} from '../lifeJournal.js'

export function personalMilestone(t,p,skill,how){
 if(!t.knowledge?.realm||!p.life?.id)return
 const notes=t.knowledge.personalInsights??=[]
 notes.push({actor:p.life.id,day:t.day,skill,how})
 if(notes.length>32)notes.shift()
}
// A reflection cannot mint its own experience. Only committed attempts give
// credit. Each point can be used once, in the same skill, by the same learner.
export function learnByDoing(t,p,skill,how){
 if(!p?.social||!Number.isInteger(skill)||skill<0||skill>3)return
 const path=p.social.learning??=[null,null,null,null]
 const row=path[skill]??={earned:0,spent:0,practice:0,failures:0}
 row.earned++
 row.last=how
 if(how==='受挫')row.failures++
 const learned=row.seen??=[]
 if(!learned.includes(how)||how==='受挫'||how==='请教'){
  if(!learned.includes(how))learned.push(how)
  personalMilestone(t,p,skill,how)
 }
 if(row.earned-row.spent>=3)reflect(t,p,skill)
}
export function reflect(t,p,skill){
 const row=p.social?.learning?.[skill]
 if(!row||row.earned<=row.spent)return false
 const amount=row.earned-row.spent
 row.spent=row.earned
 row.practice+=amount
 const mind=p.life?.mind
 if(mind?.practice)mind.practice[skill]=Math.min(100,mind.practice[skill]+amount)
 if(row.practice===amount||Math.floor(row.practice/10)>Math.floor((row.practice-amount)/10)){
  lifeEvent(t,p,'reflection',skill)
  // An individual may have a thought after a learning milestone. Do not
  // replace or filter the shared action that provided the experience.
  personalMilestone(t,p,skill,'复盘')
 }
 return true
}
