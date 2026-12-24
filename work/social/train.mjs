import {readFileSync,writeFileSync} from 'node:fs'
import {features,infer} from './intent.js'
import {groups,activities} from './catalog.js'
const load=name=>JSON.parse(readFileSync(new URL(name+'.json',import.meta.url),'utf8'))
const data=load('training'),keys=Object.keys(groups)
const lines=keys.flatMap(key=>[...data[key],groups[key],...activities.filter(x=>x.group===key).map(x=>x.id)].map(x=>[key,features(x)]))
const df={},v={}
for(const [,bag] of lines)for(const k in bag)df[k]=(df[k]||0)+1
const round=n=>Math.round(n*1e5)/1e5
for(const [idx,g] of keys.entries()){
 const values={}
 for(const [key,bag] of lines)if(g===key){
  const xs=Object.entries(bag).map(([k,n])=>[k,(1+Math.log(n))*(1+Math.log((lines.length+1)/(df[k]+1)))])
  const norm=Math.hypot(...xs.map(x=>x[1]))||1
  for(const [k,n] of xs)values[k]=(values[k]||0)+n/norm
 }
 const norm=Math.hypot(...Object.values(values))
 for(const [k,n] of Object.entries(values)) (v[k]??=[round(1+Math.log((lines.length+1)/(df[k]+1)))]).push(idx,round(n/norm))
}
const model={keys,v}
const out=new URL('classifier.json',import.meta.url)
writeFileSync(out,JSON.stringify(model)+'\n')
const cases=load('scenarios')
const ranks=cases.map(([key,line])=>Object.entries(infer(model,line)).sort((a,b)=>b[1]-a[1]).findIndex(x=>x[0]===key))
if(ranks.includes(-1))throw Error('unrecognized class')
export const diagnostics={examples:Object.values(data).flat().length,features:Object.keys(v).length,bytes:readFileSync(out).length,syntheticTests:ranks.length,first:ranks.filter(i=>i===0).length,firstThree:ranks.filter(i=>i<3).length}
console.log(diagnostics)
