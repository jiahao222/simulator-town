import assert from 'node:assert/strict'
import {normalizeProgram,finishProgram,matchesPickup} from './atoms.js'
import {contact,validReactions} from './matter.js'

const reactions=[
 ['guard','热度',50,50],['transfer','热度','积蓄',17],
 ['percent','积蓄','传导',33],['excess','积蓄','释放',4],
 ['spend','释放',1],['mark','传导',5,'可用']
]
const design={name:'试件',tags:['木材'],values:[['长度',3,'寸']],inputs:[['木材',1,'份']],
 skill:[0,1,1],profile:[2,2,2,2],uses:[],reactions}
const [,blueprint]=normalizeProgram(['derive',design])
assert.deepEqual(blueprint,design)
const lot={id:'art-1',blueprint,count:1,material:'wood'}
const world=()=>({time:0,day:1,knowledge:{records:[],artifacts:[lot]},field:{nodes:[],stores:{water:{x:0,y:0}}},sanctum:{bag:{}}})
const t=world()
assert.equal(finishProgram(t,{}, {device:lot.id,treatment:'hearth',pack:{},story:{plan:{name:'测试'}}}),true)
const log=t.knowledge.matter.log[0]
assert.deepEqual(log.values,{热度:33,积蓄:4,传导:5.61,释放:6.39})
assert.equal(log.trace[0].passed,true)
const pickup=unit=>matchesPickup(t,{site:lot.id,tag:'状态·可用',count:1,unit:'件',requirement:['状态·传导',5,unit]})
assert.ok(pickup('点')&&!pickup('升'))
const saved=JSON.parse(JSON.stringify(t))
for(const s of [t,saved]){
 s.time=1
 const result=contact(s,lot,'热度',1)
 assert.equal(result.values.热度,29)
 assert.equal(result.values.传导,6.93)
 assert.equal(s.knowledge.matter.log[0].trace[0].passed,false)
}
assert.deepEqual(t.knowledge.matter,saved.knowledge.matter)

for(const rows of [
 [['guard','热度',0,100]], [['guard','热度',2,1],reactions[1]],
 [['guard','热度',0,100],['mark','热度',1,'热']],
 [['transfer','热度','热度',1]], [['excess','热度','湿度',0]],
 [['transfer','热度','状态·伪造',1]], [['spend','风力',1]],
 [['spend','传导',1],reactions[1]], [['spend','热度',1,'升']],
 ...[0,101,-1,NaN,Infinity,1.5,'5'].map(n=>[['percent','热度','吸收',n]])
]){
 assert.equal(validReactions(rows),false)
 assert.equal(normalizeProgram(['derive',{...design,reactions:rows}]),null)
 const s=world()
 assert.equal(contact(s,{...lot,blueprint:{reactions:rows}},'热度',5),undefined)
 assert.equal(s.knowledge.matter,undefined)
}
const run=(s,rules,n)=>contact(s,{...lot,blueprint:{reactions:rules}},'热度',n).values
const capped=world(),all=[['excess','热度','积蓄',0]]
run(capped,all,99)
assert.deepEqual(run(capped,all,9),{热度:8,积蓄:100})
assert.deepEqual(run(world(),[['spend','热度',100]],5),{热度:0})
const convert=['convert',[['热度',2]],[['积蓄',1]]]
assert.deepEqual(run(world(),[convert],5),{热度:1,积蓄:2})
assert.deepEqual(run(world(),[['guard','水汽',1,10],convert],5),{热度:5})
for(let n=1;n<=100;n++){
 const rules=[['percent','热度','一',n],['percent','一','二',37],['percent','二','三',23],['transfer','三','一',1]]
 const values=Object.values(run(world(),rules,73))
 assert.ok(values.every(x=>x>=0&&x<=100))
 assert.equal(values.reduce((sum,x)=>sum+Math.round(x*1000),0),73000)
}
console.log('material verbs OK')
