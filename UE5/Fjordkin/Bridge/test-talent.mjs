import test from 'node:test'
import assert from 'node:assert/strict'
import {talent} from './talent.mjs'
import {events} from './event-types.mjs'
import {Session} from './session.mjs'
import {observeResult} from '../../../work/experience.js'
import shore from './fixtures/shore.json' with {type:'json'}

const resident=()=>({i:0,trait:3,skills:[20,20,20,20],
 life:{id:'A0',mind:{axes:[50,50,50,50],traits:[],practice:[1,1,1,1]}}})
const world=()=>({day:1,knowledge:{},sanctum:{smith:null}})
const start=seed=>new Session(seed,null,true,{radius:128}).t

test('pure, finite, no village lookup or world random draw for all event slots',()=>{
 const p=resident(),t=world()
 Object.defineProperty(t,'people',{get(){throw Error('unexpected village lookup')}})
 t.r=()=>{throw Error('unexpected RNG call')}
 const before=structuredClone(p)
 for(const [index,label] of events.entries()){
  const result=talent(t,p,index)
  assert.deepEqual(result,talent(t,p,index))
  assert.ok(result.chance>0&&result.chance<1,label)
  assert.equal(typeof result.notable,'boolean')
  assert.ok(result.reasons.every(x=>typeof x==='string'&&x.length<=10))
 }
 assert.deepEqual(p,before)
 for(const invalid of [-1,32,1.2,NaN,'3',null])assert.equal(talent(t,p,invalid).chance,0)
 assert.equal(talent(t,null,0).chance,0)
 assert.ok(Number.isFinite(talent(t,{skills:[NaN,Infinity,-3],life:{mind:{axes:[NaN]}}},10).chance))
})

test('craft, curiosity and long practice help with research but not worship',()=>{
 const t=world(),p=resident(),base=talent(t,p,10),faith=talent(t,p,25)
 assert.ok(!base.notable&&base.chance>0&&base.chance<.1)
 p.skills[2]=90
 const expert=talent(t,p,10)
 assert.ok(expert.notable&&expert.chance>base.chance*5)
 p.life.mind.traits=['好奇','巧手']
 p.life.mind.axes[1]=95
 const gifted=talent(t,p,10)
 assert.ok(gifted.chance>expert.chance)
 assert.deepEqual(talent(t,p,25),faith)
 p.life.mind.practice[2]=80
 assert.ok(talent(t,p,10).chance>=gifted.chance)
 p.life.mind.traits=[]
 p.skills[2]=20
 p.life.mind.axes[1]=50
 assert.ok(talent(t,p,10).chance>base.chance)
})

test('identity is event-specific and ceases to count once the duty ends',()=>{
 const t=world(),p=resident(),base=talent(t,p,9)
 t.sanctum.smith=0
 assert.ok(talent(t,p,9).notable)
 assert.ok(!talent(t,p,8).notable)
 t.sanctum.smith=1
 assert.deepEqual(talent(t,p,9),base)
 p.buildId=7
 assert.ok(talent(t,p,8).notable)
 p.social={dialogues:[{peer:'A1',by:'A1',phase:'pending'}]}
 assert.ok(talent(t,p,0).notable)
 p.social.dialogues[0].phase='ended'
 assert.ok(!talent(t,p,0).notable)
 t.knowledge.inquiry={hypothesis:{who:'A0'},waiting:{who:'A1'}}
 assert.ok(talent(t,p,10).notable)
 assert.ok(!talent(t,p,27).notable)
 t.knowledge.inquiry.done=true
 assert.ok(!talent(t,p,10).notable)
})

test('only held, relevant and unexpired testimony can increase the probability',()=>{
 const t=start(763),[p,q]=t.people
 const before=talent(t,p,10),other=talent(t,q,10),faith=talent(t,p,25)
 t.knowledge.lab??={attempts:0,failed:0,notes:[]}
 observeResult(t,p,shore.plans[2].steps[0][1],'制成样品','查验浮力')
 const after=talent(t,p,10)
 assert.ok(after.chance>before.chance)
 assert.deepEqual(talent(t,q,10),other)
 assert.deepEqual(talent(t,p,25),faith)
 p.know[0].until=t.day
 assert.deepEqual(talent(t,p,10),before)
})

test('fresh settlements have mostly local actors and a minority with much higher chances',()=>{
 const groups=[[],[]]
 const research=[]
 let people=0,specialists=0
 for(const seed of [1,3,6,61,763,764,765,766]){
  const t=start(seed)
  for(const p of t.people){
   people++
   let excels=false
   for(const index of events.keys()){
    const {notable,chance}=talent(t,p,index)
    excels||=notable
    groups[Number(notable)].push(chance)
    if(index===10)research.push(chance)
   }
   if(excels)specialists++
  }
 }
 const mean=a=>a.reduce((sum,n)=>sum+n,0)/a.length
 const [ordinary,notable]=groups
 assert.ok(specialists>0&&specialists<people/2)
 assert.ok(notable.length>0&&notable.length<ordinary.length/3)
 assert.ok(mean(ordinary)<.2&&mean(notable)>mean(ordinary)*3)
 assert.ok(Math.max(...research)>Math.min(...research)*5)
 console.log('Eight seeds',{people,specialists},groups.map(a=>({count:a.length,mean:mean(a).toFixed(3)})))
})
