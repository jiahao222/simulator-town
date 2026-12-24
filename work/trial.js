// Fast-forward an independent world with ordinary commands, retaining a reproducible event log.
export function setupTrial(t,study){
 const offer=()=>{
  const ids=t.people.map(p=>p.i)
  t.direct(new Set(ids),3)
  study.record(t,'order',{ids,job:3,spot:null})
 }
 offer()
 for(let n=0;n<1441;n++){
  t.tick(1/30)
  study.step(t)
  if(t.pending&&t.accepted<4){
   t.answer(true)
   study.record(t,'offer',{accept:true})
   if(t.accepted<4)offer()
  }
 }
 return t.warTarget()
}

