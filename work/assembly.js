// A joint is a position on a shaft. Geometry, inputs and labour all read the
// same parts. An invented name alone confers no capability.
export const forms={shaft:'杆',tooth:'齿',blade:'片',loop:'环',wrap:'缠带'}
export const resources={wood:'枝木',reed:'苇秆',hide:'鹿皮'}
export const exampleTool=['join','弯齿采果梳',[['shaft','wood',0],['tooth','wood',4],['tooth','reed',3],['wrap','reed',1]]]
export function normalizeAssembly(name,parts){
 if(typeof name!=='string'||!/^[\u3400-\u4dbf\u4e00-\u9fff]{2,12}$/.test(name)||!Array.isArray(parts)||parts.length<2||parts.length>6)return null
 const slots=new Set()
 for(const [i,a] of parts.entries()){
  if(!Array.isArray(a)||a.length!==3)return null
  const [form,m,pos]=a
  if(typeof form!=='string'||!Object.hasOwn(forms,form)||typeof m!=='string'||!Object.hasOwn(resources,m)||
   !Number.isInteger(pos)||pos<0||pos>5||slots.has(pos))return null
  if((i===0)!==(pos===0)||(pos===0)!==(form==='shaft')||m==='hide'&&['shaft','tooth'].includes(form)||m==='wood'&&form==='wrap')return null
  slots.add(pos)
 }
 return ['join',name,parts.map(a=>a.slice())]
}
export function partRecipe(name,parts){
 const input={},bonus={berries:0,wood:0,herbs:0},tags=[]
 let grip=false
 for(const [form,m,pos] of parts){
  input[m]=(input[m]||0)+1
  tags.push(resources[m]+forms[form])
  if(form==='wrap'||form==='loop')grip=true
  if(form==='tooth'){bonus.berries+=pos>=3?13:6;bonus.herbs+=6}
  if(form==='blade'){bonus.herbs+=m==='wood'?17:8;bonus.wood+=m==='wood'?13:4}
  if(form==='loop'){bonus.wood+=10;bonus.berries+=6}
 }
 for(const k of Object.keys(bonus))bonus[k]=Math.min(36,bonus[k]+(grip?5:0))
 const design={name,parts,profile:[2,8,5,16],tags,bonus}
 return {name:'组装'+name,product:name,input,make:[2,6+parts.length*2,2+parts.length*1.3],design}
}
export function finishRig(t,q){
 const k=t.knowledge,items=k.implements??=[]
 const item={id:k.nextImplement=(k.nextImplement||0)+1,inventor:q.actor,day:t.day,design:q.recipe.design,materials:{...q.pack},uses:0}
 items.push(item)
 // Retire only unoccupied implements. Borrowed ones must still be returned.
 if(items.length>24)items.splice(items.findIndex(r=>!busy(t,r)),1)
 return item
}
function busy(t,r){return t.field.task?.rig===r||t.errands?.active.some(q=>q.rig===r)}
export function rigFor(t,site){
 let best=null
 for(const item of t.knowledge?.implements||[]){
  if(item.design.bonus[site]>(best?.design.bonus[site]||0)&&!busy(t,item))best=item
 }
 return best
}
export function rigSpeed(q,site){return 1+(q.rig?.design.bonus[site]||0)/100}
