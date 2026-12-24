// Local game-state units. This is a deterministic resource algebra, not a
// chemistry solver. A reaction can spend existing quantities, never mint stock.
import {materialInfo} from './elements.js'
export const matterSchema={
 version:1,unit:'点',operators:{contact:['target','channel','quantity'],convert:['inputs','outputs'],mark:['channel','minimum','stateTag'],
  transfer:['source','derivedTarget','maxPoints'],percent:['source','derivedTarget','percentOfCurrent'],
  excess:['source','derivedTarget','reservePoints'],spend:['source','maxPoints'],guard:['source','inclusiveMin','inclusiveMax']},
 semantics:'顺序执行。源为 sources 或前文派生量，派生目标不能是基础通道或源本身。转移受目标余量限制，百分比向下取至千分之一点。guard 仅控制下一条转移、耗用或 convert。参数为 1–100 整数，区间和保留量可为 0。',
 channels:['水量','热度','风力','湿度','水汽'],sources:['湿度','水汽','热度'],
 example:[['convert',[['湿度',2]],[['膨胀',1]]],['convert',[['膨胀',1]],[['紧密度',1]]],['mark','紧密度',6,'胀紧']],
 generatedPrefix:'状态·',limits:{channelsPerSide:4,rules:12,maximum:100}
}
const term=k=>typeof k==='string'&&/^[\u3400-\u9fff]{1,10}$/.test(k)
const units=n=>Number.isInteger(n)&&n>=1&&n<=100
const threshold=n=>n===0||units(n)
const moves=new Set(['transfer','percent','excess'])
const amounts=list=>Array.isArray(list)&&list.length>0&&list.length<=4&&list.every(a=>Array.isArray(a)&&a.length===2&&term(a[0])&&units(a[1]))&&new Set(list.map(x=>x[0])).size===list.length
const total=a=>a.reduce((n,x)=>n+x[1],0)
export function validReactions(rows){
 if(!Array.isArray(rows)||rows.length>matterSchema.limits.rules)return false
 const available=new Set(matterSchema.sources),marked=new Set()
 for(const [i,row] of rows.entries()){
  if(!Array.isArray(row))return false
  const [op,a,b,c]=row
  if(op==='convert'){
   if(row.length!==3||!amounts(a)||!amounts(b)||!a.every(([k])=>available.has(k))||total(b)>total(a))return false
   for(const [k] of b){
    if(matterSchema.channels.includes(k)||a.some(x=>x[0]===k))return false
    available.add(k)
   }
  }else if(moves.has(op)){
   if(row.length!==4||!available.has(a)||!term(b)||a===b||matterSchema.channels.includes(b)||
      !(op==='excess'?threshold(c):units(c)))return false
   available.add(b)
  }else if(op==='spend'){
   if(row.length!==3||!available.has(a)||!units(b))return false
  }else if(op==='guard'){
   const next=rows[i+1]?.[0]
   if(row.length!==4||!available.has(a)||!threshold(b)||!threshold(c)||b>c||
      !(moves.has(next)||next==='convert'||next==='spend'))return false
  }else if(op==='mark'){
   if(row.length!==4||!available.has(a)||!units(b)||!term(c)||marked.has(c))return false
   marked.add(c)
  }else return false
 }
 return true
}
const bounded=n=>Math.min(100,Math.max(0,Math.round(n*1000)/1000))
const keyOf=k=>matterSchema.channels.includes(k)?k:'状态·'+k
const basicTags=[['mark','湿度',12,'潮湿'],['mark','热度',30,'发热'],['mark','水汽',5,'蒸腾']]
const steam=['convert',[['湿度',1],['热度',1]],[['水汽',1]]]
const dry=['convert',[['风力',1],['湿度',1]],[]]
// Transfer integer thousandths so the debit and credit always agree.
const milli=(values,key)=>Math.round((values[key]??0)*1000)
function movePoints(values,row,trace){
 const [op,source,target,param]=row
 const stock=milli(values,source),sink=op==='spend'
 const current=sink?0:milli(values,target)
 const desired=sink?target*1000:op==='percent'?Math.floor(stock*param/100):
  op==='excess'?stock-param*1000:param*1000
 const moved=Math.min(stock,desired,100000-current)
 if(!(moved>0))return
 values[source]=(stock-moved)/1000
 if(!sink)values[target]=(current+moved)/1000
 trace.push({op,rule:[...row],inputs:[[source,moved/1000]],outputs:sink?[]:[[target,moved/1000]],n:1})
}
function apply(values,rows,trace){
 for(let i=0;i<rows.length;i++){
  const row=rows[i], [op,inputs,outputs]=row
  if(op==='guard'){
   const reading=milli(values,inputs)/1000,passed=reading>=outputs&&reading<=row[3]
   trace.push({op,rule:[...row],reading,passed,inputs:[],outputs:[],n:0})
   if(!passed)i++
   continue
  }
  if(moves.has(op)||op==='spend'){
   movePoints(values,row,trace)
   continue
  }
  if(op!=='convert')continue
  // One finite, ordered pass. A later instruction can consume an earlier
  // output. All debits in this instruction are checked as one transaction.
  const n=Math.floor(Math.min(...inputs.map(([k,c])=>(values[k]||0)/c),
    ...outputs.map(([k,c])=>(100-(values[k]||0))/c)))
  if(n<=0)continue
  for(const [k,c] of inputs)values[k]-=n*c
  for(const [k,c] of outputs)values[k]=(values[k]||0)+n*c
  trace.push({op,inputs,outputs,n})
 }
}
function read(state,at){
 const values={...state.values},elapsed=Math.max(0,at-state.at)
 for(const [k,speed] of [['水汽',12],['热度',5],['湿度',state.dry]]){
  if(values[k]>0)values[k]=bounded(values[k]-elapsed*speed)
 }
 return values
}
export function material(lot){
 if(lot.material)return lot.material
 if(lot.tags?.some(tag=>['麻布','纤维','芦苇','植物','皮革'].includes(tag)))return 'cloth'
 if(lot.tags?.some(tag=>['铜器','金属','铜'].includes(tag)))return 'bronze'
 if(lot.tags?.some(tag=>['石材','石'].includes(tag)))return 'stone'
 return 'wood'
}
const tagsFor=(state,values)=>[...new Set([...basicTags,...state.marks].filter(([,k,min])=>(values[k]||0)>=min)
 .map(row=>basicTags.includes(row)?row[3]:'状态·'+row[3]))]
export function contact(t,lot,channel,quantity){
 if(!['水量','热度','风力'].includes(channel)||!Number.isFinite(quantity)||quantity<=0||!lot?.id||
    Object.hasOwn(Object.prototype,lot.id)||!t.knowledge||!Number.isFinite(t.time))return
 const rules=lot.blueprint?.reactions??[]
 if(!validReactions(rules))return
 const mat=materialInfo(material(lot))
 const store=t.knowledge.matter??={states:{},log:[],contacts:0}
 const state=store.states[lot.id]??={at:t.time,dry:mat.dryRate*7,material:mat.key,marks:rules.filter(x=>x[0]==='mark'),values:{}}
 if(!Number.isFinite(state.at)||!Number.isFinite(state.dry)||state.dry<0||
    !state.values||Object.values(state.values).some(n=>!Number.isFinite(n)||n<0||n>100))return
 const values=read(state,t.time),trace=[]
 const amount=Math.round(bounded(quantity*(channel==='水量'?mat.absorb:channel==='热度'?mat.heatGain:1)))
 values[channel]=bounded((values[channel]||0)+amount)
 apply(values,[['convert',[['水量',1]],[['湿度',1]]],steam,dry,...rules],trace)
 delete values.水量;delete values.风力
 state.at=t.time;state.values=values
 const tags=tagsFor(state,values)
 store.contacts++
 store.log.unshift({day:t.day,time:+t.time.toFixed(3),op:'contact',id:lot.id,channel,amount,trace,tags,values:{...values}})
 if(store.log.length>48)store.log.length=48
 return {values,tags}
}
export function materialView(t,id){
 const state=t.knowledge?.matter?.states[id]
 if(!state)return
 const v=read(state,t.time)
 return {id,material:state.material,tags:tagsFor(state,v),values:Object.entries(v).map(([k,n])=>[keyOf(k),n,'点'])}
}
export function attachMatter(t,lot){
 const v=materialView(t,lot.id)
 if(!v)return lot
 const tags=[...new Set([...lot.tags,...v.tags])]
 const values=[...lot.values.filter(row=>!v.values.some(x=>x[0]===row[0])),...v.values]
 return {...lot,tags,values}
}
export function matterReport(t){
 const m=t.knowledge.matter
 if(m)return {contacts:m.contacts,log:m.log,items:Object.keys(m.states).map(id=>materialView(t,id))}
}
