import {seedCamp} from './discovery.js'
import {Tribe} from './sim.js'
import {measure} from './study.js'
const DT=1/30
let tribe=null,step=0,config=''
export function handleControlMessage(msg){
 try{
  if(!msg||msg.type!=='advance')return null
  const to=Math.max(step,Number(msg.to)||0)
  const key=[msg.seed,msg.mode,!!msg.withFamily,!!msg.withLineage,!!msg.ecology].join('|')
  if(!tribe||key!==config){tribe=new Tribe(msg.seed,msg.mode,!!msg.withFamily,!!msg.withLineage);if(msg.ecology)seedCamp(tribe);step=0;config=key}
  const days=[]
  while(step<to){
   const day=tribe.day
   tribe.tick(DT)
   step++
   if(tribe.day!==day)days.push({step,control:measure(tribe)})
  }
  return {step,control:measure(tribe),days}
 }catch(err){
  return {type:'error',message:String(err&&err.message||err)}
 }
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function'){
 self.onmessage=e=>{
  const res=handleControlMessage(e.data)
  if(res)self.postMessage(res)
 }
}
