// Autobiographical facts come from committed contacts only. Never copy a
// neighbour's journal or an unseen stock count into the actor's model context.
export function rememberMeal(t,p,kind,subject,qty,from=null){
 if(!t.knowledge?.land||!p?.life)return
 const log=p.life.foodHistory??=[]
 const other=from?.life?.id
 const event={day:t.day,kind,subject,qty:Math.round(qty*100)/100,...(other?{other}:{})}
 log.push(event)
 if(log.length>20)log.shift()
}
export function personalOutlook(t,p){
 const l=p?.life,b=l?.body
 if(!b||!t.knowledge?.land)return
 const memories=l.foodHistory||[],near=[]
 const famine=b.debt>.5||b.hunger>30
 const recent=new Map()
 for(const m of memories){
  if(t.day-m.day>28)continue
  const key=m.kind+'/'+m.subject
  const matched=recent.get(key)
  recent.set(key,{...m,times:1+(matched?.times||0)})
 }
 for(const m of recent.values()){
  const age=t.day-m.day
  const ally=m.kind==='分给我',personal=ally||m.kind==='没吃饱'
  const salience=(personal?4:1)+Math.min(m.times,4)+(m.qty>0&&famine?3:0)
  const score=salience/(1+age*.16)
  const line=ally?m.subject+'曾分我口粮':m.kind==='没吃饱'?'没吃饱':m.kind+m.subject
  near.push({score,text:[m.day,line+(m.times>1?'，共'+m.times+'次':'')]})
 }
 const recalled=near.sort((a,b)=>b.score-a.score||b.text[0]-a.text[0]).slice(0,2).map(x=>x.text)
 // Needs are re-evaluated on every scheduled personal request. A change in
 // stores or health can supersede yesterday's intention without a new call.
 const pressure=[
  ['吃饭',Math.min(100,b.hunger+b.debt*17+b.appetite*9)],
  ['歇息',p.desires?.fatigue||0],['找同伴',p.desires?.company||0],
  ['学手艺',p.desires?.practice||0],['消遣',p.desires?.fun||0]
 ].sort((a,b)=>b[1]-a[1])[0]
 const state={亲历:recalled,挂心:pressure[1]>42?pressure[0]:'',有口粮:t.food>=.08}
 if(!recalled.length)delete state.亲历
 if(!state.挂心)delete state.挂心
 return state
}
