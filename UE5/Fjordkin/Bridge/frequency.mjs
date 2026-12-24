import {events,pivotal} from './event-types.mjs'
// Permission to ask a generator is about a world event, never a render tick.
// Fast feasibility checks have their own path and never use this mask.
export const categoryBits=Object.freeze({negotiation:1,major:2,construction:4,camp:8,personal:16,knowledge:32,faith:64,customs:128})
export const modes=Object.freeze({low:7,medium:255,high:255})
const topics={person:'personal',event:'major',invention:'construction',camp:'camp',custom:'customs',faith:'faith'}
export function categoryFor(topic,research=false){
 return topic==='camp'&&research?'construction':topics[topic]
}
function groupMask(levels){
 let mask=0
 for(let i=0;i<32;i++)if(levels[i]!=='0')mask|=1<<(i>>2)
 return mask
}
export function parseFrequency(value,fast=false){
 if(typeof value!=='string')return null
 if(Object.hasOwn(modes,value)){
  const levels=events.map((_,i)=>value==='high'?3:value==='medium'?(pivotal.has(i)?3:2):fast?(pivotal.has(i)?1:0):i<12?3:0).join('')
  return {mode:value,mask:groupMask(levels),levels}
 }
 if(/^events:[0-3]{32}$/.test(value)){
  const levels=value.slice(7)
  return {mode:'custom',mask:groupMask(levels),levels}
 }
 if(!/^custom:(?:0|[1-9][0-9]{0,2})$/.test(value))return null
 const mask=Number(value.slice(7))
 const levels=events.map((_,i)=>mask&(1<<(i>>2))?3:0).join('')
 return mask<=255?{mode:'custom',mask,levels}:null
}
export function samples(policy,index,roll,fast=false,urgent=false){
 const level=policy.levels[index]
 if(!level||level==='0')return false
 if(level==='3'||urgent&&policy.mode!=='custom')return true
 const share=level==='2'?(fast?.68:.5):(fast?.23:.12)
 return roll<share
}
export function controlsDeepSeek(generate){
 // Unlabelled in-process generators serve as DeepSeek adapters in offline tests.
 return !!generate&&(generate.model==null||/deep[\s_-]?seek|(?:^|\/)ds(?:[\d._-]|$)/i.test(generate.model))
}
export const allowed=(policy,category)=>!!(policy.mask&categoryBits[category])
