import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {Session} from './session.mjs'
import {Interaction} from './affordances.mjs'
import {replaySaveSync,wildlifeView} from './world.mjs'
import {chatPacket,readPlans} from './compact.mjs'
import {decode} from './utterance.mjs'
import {limits} from './rules.mjs'
const model='deepseek-ai/DeepSeek-V4.1-Flash-1214'
const live=process.argv.includes('--live-pi')
const rain={a:[['wet','world',2],['refill'],['grow'],['quench'],['witness']]}
const reader=async info=>{
 const {messages,max_tokens}=chatPacket(model,info,{},limits)
 assert.equal(max_tokens,96)
 const [sys,scene]=messages
 const path=join(process.env.APPDATA,'npm/node_modules/@earendil-works/pi-coding-agent/dist/cli.js')
 const raw=live?execFileSync(process.execPath,[path,'-p','--no-session','--no-tools','-ne','-nc','-ns','-np','--no-themes','--provider','local-provider','--model',model,'--thinking','off','--system-prompt',sys.content,scene.content],
 {encoding:'utf8',windowsHide:true,timeout:55000,stdio:['ignore','pipe','pipe']}).trim():JSON.stringify(rain)
 console.log(live?'Pi DeepSeek':'Fixture',raw)
 return readPlans(raw,info.mode)
}
assert.equal(decode({...rain,price:0}),null)
assert.equal(decode({a:[['wet','world',2],['grant',90]]}),null)
assert.equal(decode({a:[['introduce','__proto__',2]]}),null)
const realm={radius:128,devotion:true}
const s=new Session(71,null,false,realm),t=s.t
await s.transcript('世界将降下大雨')
assert(!s.pending&&s.message.includes('神力不足'))
for(let i=0;i<180*60&&!t.pending;i++){t.tick(1/30);s.s.step(t);assert.equal(t.power,0)}
assert(t.pending)
const grant=t.pending.gain
assert(grant>=8)
s.pending={gift:true,source:t.pending};s.confirm()
assert.equal(t.power,grant)
s.generate=reader
await s.transcript('世界将降下大雨')
assert.equal(s.consultations.at(-1).source,'model')
assert.equal(s.pending.kind,'downpour')
assert.equal(s.pending.price,8)
assert.equal(t.power,grant)
s.confirm()
assert.equal(t.power,grant-8)
assert.equal(t.sanctum.spent,8)
assert(t.knowledge.hands.downpourUntil>t.time+11.9)
assert(replaySaveSync(JSON.parse(s.save().json)).ok)
console.log('Day',t.day,'sacrifice +'+grant+' rain -8 balance',t.power,'replay OK')
const v=new Session(71,null,true,{radius:128}),input=new Interaction()
const go=(verb,id='',path)=>v.step({seq:v.seq+1,dt:0,...input.resolve(v,{verb,id},path)})
go('')
assert.deepEqual(wildlifeView(v.t).map(r=>r.id),['hare','roe','boar'])
go('focus','ground',[[275,431]]);go('use','fauna');go('use','species-fox');go('use','release-2')
assert.equal(v.pending.target,'fox.2')
assert.equal(v.t.knowledge.land.sites.fox.stock,0)
go('ok')
assert.equal(v.t.knowledge.land.sites.fox.stock,2)
assert(wildlifeView(v.t).some(x=>x.model==='Fox'&&x.stock===2&&x.y===431))
await v.transcript('放生两只赤狐','',[[1670,902]])
go('ok')
assert.equal(v.t.knowledge.land.outlands[0].stock,2)
assert.equal(v.t.knowledge.land.sites.fox.stock,2)
assert(replaySaveSync(JSON.parse(v.save().json)).ok)
console.log('Wildlife ground placement, distant stock and replay OK')
