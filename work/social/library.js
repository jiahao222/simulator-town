import {dialoguePublic,dialogueTests,isDialogueTest} from './dialogue.js'
import {memoryPublic,memoryReserved,memoryTypes,audiences,recipients} from './memory.js'
import {operations,groups,activities,fragments,fields,needs,emotions,predicates,clips} from './catalog.js'
import {formulaOps,measures,own,mark} from './concepts.js'
const role=x=>x==='self'||x==='other'
const num=(x,l,h)=>Number.isFinite(x)&&x>=l&&x<=h
const word=x=>typeof x==='string'&&/^[\u3400-\u9fff，。！、？]{1,24}$/.test(x)
const types={...memoryTypes,who:role,'self|other':role,relation:mark,tag:mark,question:word,message:word,hypothesis:word,
 field:x=>fields.includes(x)||measures.includes(x),skill:x=>Number.isInteger(x)&&num(x,0,3),
 need:x=>needs.includes(x),stock:x=>['food','water'].includes(x),emotion:x=>emotions.includes(x),
 quantity:x=>num(x,.01,1),points:x=>num(x,-100,100),seconds:x=>num(x,.1,8),difficulty:x=>Number.isInteger(x)&&num(x,5,24)}
const publicOps=[...memoryPublic,...dialoguePublic,'seek','insight','cooperate','inspect','reflect','observe','remember','recall','say','ask','listen','answer','promise','fulfill','compare','try','signal','vote','check']
const reserved=[...memoryReserved,'approach','invite','wait']
const teachable=g=>Array.isArray(g)&&g.length===4&&g[0]==='can'&&g[1]==='relay'&&types.recipient(g[2])&&types.subject(g[3])
const test=g=>predicates.includes(g)||Array.isArray(g)&&g.length===3&&g[0]==='topic'&&dialogueTests.includes(g[1])&&mark(g[2])||teachable(g)||Array.isArray(g)&&g.length===3&&['lt','gte'].includes(g[0])&&mark(g[1])&&num(g[2],0,100)
const pairs=[...dialoguePublic,'cooperate','listen','ask','answer','promise','fulfill','relate','teach']
const pairGuard=g=>isDialogueTest(g)||['可传同伴','同伴可教','同伴低落','信任','亲近','有约','对方有约'].includes(g)
const assert=x=>{if(!x)throw Error('invalid social instruction')}
const personal=x=>['同伴情绪','关系'].includes(x)
export function createLibrary(rows=activities,blocks=fragments){
 const all=Object.create(null),compiled=Object.create(null)
 for(const a of rows){
  assert(mark(a.id)&&!own(all,a.id)&&!own(blocks,a.id)&&own(groups,a.group)&&needs.includes(a.drive)&&clips.includes(a.clip)&&
   num(a.time,.1,8)&&typeof a.pair==='boolean'&&Array.isArray(a.requires)&&a.requires.every(x=>predicates.includes(x)))
  all[a.id]=a
 }
 function compile(id,body,defs={},saved={},direct=false,syntax=false){
  let nodes=0,expected=0,privateToActor=false,pair=false,first,atoms=0
  const requires=new Set()
  function walk(list,path,trusted,optional=false){
   assert(Array.isArray(list)&&(optional||list.length>0)&&list.length<=32&&path.length<=9)
   return list.flatMap(row=>{
    assert(Array.isArray(row)&&row.length>0&&typeof row[0]==='string'&&++nodes<=96)
    const [op,a,b,c]=row
    if(op==='call'){
     assert(row.length===2&&mark(a)&&!path.includes(a))
     if(syntax&&!own(all,a)&&!own(blocks,a))return [row]
     const act=all[a]
     assert(act||own(blocks,a)||own(saved,a))
     if(act){
      first??=act
      pair||=act.pair
      expected+=act.time
      return [['guard',act.requires,walk(act.body,[...path,a],true)]]
     }
     return walk(own(blocks,a)?blocks[a]:saved[a],[...path,a],own(blocks,a))
    }
    if(op==='if'){
     assert(row.length===4&&test(a))
     if(teachable(a)){
      pair||=a[2]==='other'
      if(/^K[0-9]+$/.test(a[3]))privateToActor=true
     }else if(Array.isArray(a)&&!isDialogueTest(a))assert(syntax||measures.includes(a[1])||own(defs,a[1]))
     pair||=pairGuard(a)
     return [[op,a,walk(b,path,trusted),walk(c,path,trusted,true)]]
    }
    assert(own(operations,op)&&!reserved.includes(op)&&(trusted||publicOps.includes(op)))
    if(op==='scope'||op==='select'&&/^K[0-9]+$/.test(a))privateToActor=true
    const signature=operations[op]
    assert(row.length===signature.length+1&&signature.every((k,i)=>types[k](row[i+1])||k==='field'&&mark(a)&&(syntax||own(defs,a))))
    if(!trusted&&op==='remember')assert(a==='self')
    pair||=pairs.includes(op)||a==='other'||(['observe','compare'].includes(op)&&personal(a))
    assert(++atoms<=48)
    return [[...row]]
   })
  }
  const act=direct?all[id]:null
  if(act)for(const k of act.requires)requires.add(k)
  const program=walk(body,[id],direct)
  if(act)assert(!pair||act.pair)
  const time=act?.time??Math.min(9,Math.max(.85,expected,atoms*.19))
  const result={id,personal:privateToActor,group:act?.group??first?.group??'explore',drive:act?.drive??first?.drive??'practice',
    clip:act?.clip??first?.clip??(pair?'Chat':'Idle'),time,pair:act?.pair??pair,requires:[...requires],program}
  return result
 }
 for(const k of Object.keys(blocks))compile(k,blocks[k],{}, {},true)
 for(const a of rows)compiled[a.id]=compile(a.id,a.body,{}, {},true)
 return {compiled,compile}
}
export const {compiled,compile}=createLibrary()
export function availableRoutines(s,who){
 if(!s?.owners)return s?.saved||{}
 return Object.fromEntries(Object.entries(s.saved).filter(([name])=>!s.owners[name]||s.owners[name]===who))
}
export const isSocial=op=>['pursue','compose','concept','prefer'].includes(op)
const distribution=(row,keys)=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length<=20&&
 Object.entries(row).every(([k,v])=>own(keys,k)&&num(v,0,1))&&Object.values(row).reduce((n,v)=>n+v,0)>0
export function normalizeSocial(raw){
 const [op,arg]=raw
 if(raw.length!==2)return null
 if(op==='pursue')return mark(arg)&&own(compiled,arg)?[op,arg]:null
 if(op==='compose'){
  try{compile('',arg,{},{},false,true)}catch{return null}
 }else if(op==='prefer'){
  if(!arg||typeof arg!=='object'||Array.isArray(arg)||!Object.keys(arg).length||
   !Object.entries(arg).every(([k,v])=>k==='groups'?distribution(v,groups):k==='activities'&&distribution(v,compiled)))return null
 }else if(op==='concept'){
  if(!arg||typeof arg!=='object'||Array.isArray(arg)||!Object.keys(arg).length||Object.keys(arg).length>6||
    !Object.entries(arg).every(([k,v])=>mark(k)&&Array.isArray(v)&&v.length>=2&&v.length<=7&&typeof v[0]==='string'&&own(formulaOps,v[0])&&v.slice(1).every(x=>mark(x)||num(x,0,100000))))return null
 }else return null
 return [op,JSON.parse(JSON.stringify(arg))]
}
export const library={version:2,audiences,recipients,
 dialogue:{tests:['topic',dialogueTests,'tag'],firstTurn:'提议者',actor:'self'},
 knowledge:{subjects:['最近','最旧','保密中','可传同伴','可传子女','可传访客','K<id>','<名称或标签>','<技能编号 0 到 3>'],
  personal:['scope','select K<id>'],sources:['other','visitor'],inspect:['实物','待测'],
  tests:['can','relay','recipient','subject'],system:['imprint','fade','depart']},
 operations,publicOps,reserved,groups,needs,emotions,fields,predicates,measures,formulaOps,fragments,activities,
 control:{call:['name'],if:['predicate or [lt|gte,measure,value] or [can,relay,recipient,subject] or [topic,predicate,tag]','then','else'],pursue:['activity'],compose:['body'],concept:['expressions'],prefer:['probabilities']}}
export function trace(plan,pid,peer){
 return [{op:'approach',actor:pid,to:'hearth'},...(peer?[{op:'invite',peer,topic:plan.id}]:[]),
 {op:'wait',seconds:plan.time},...plan.program.map(([op,...args])=>({op,args}))]
}
