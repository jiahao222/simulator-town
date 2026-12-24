import {npcId,availableForNpc,known,lifeSummary,recollection,frequencyDraw} from './world.mjs'

// Resolve one actual mind before collecting a snapshot. A capability visible to
// the engine, or permission to teach a fact, does not place it in this mind.
export function narrator(t,request,preferred){
 if(request.actor)return request.actor
 const local=t.people.filter(x=>x.clan===t.society.player)
 if(preferred&&local.includes(preferred))return preferred
 const idle=local.filter(p=>!p.carry&&p.i!==t.sanctum.smith&&availableForNpc(p,t.time))
 const pool=idle.length?idle:local
 const study=t.knowledge.inquiry
 const lead=study?.hypothesis?.who||study?.latest?.lead
 const scholar=study&&request.topic==='camp'&&pool.find(x=>npcId(x)===lead)
 if(scholar)return scholar
 const partners=study&&request.topic==='camp'?pool.filter(x=>study.work?.[npcId(x)]>0||study.latest?.partner===npcId(x)):[]
 const speakers=partners.length?partners:pool
 if(!speakers.length)return
 const skill=request.topic==='faith'?3:['camp','invention'].includes(request.topic)?study?.skill??2:null
 // Pick a speaker only after the group trigger is admitted. The draw never
 // vetoes a request, changes another person's skill, or consumes world RNG.
 const weights=speakers.map(x=>1+(skill==null?0:3*(x.skills[skill]/100)**2))
 let cursor=frequencyDraw(t.seed,t.day*97+(study?.revision||0),625+['faith','camp','invention','event','custom'].indexOf(request.topic))*weights.reduce((a,b)=>a+b,0)
 return speakers.find((_,i)=>(cursor-=weights[i])<0)||speakers[0]
}
export function bindRole(t,p,s){
 const id=npcId(p),a=s.actor
 if(a)delete a.peers
 const memory=recollection(t,id,s.research?.wish?'research':s.social?.dialogues?.length?'dialogue':null)
 if(memory)s.callback={day:memory.day,summary:memory.summary}
 const h=t.knowledge.hands?.observers?.[id]
 s.role={id,name:t.nameOf(p.i),age:p.life?.age,job:t.jobNames[p.job],traits:a?.traits||p.life?.mind?.traits?.slice(0,4)||[],
  years:lifeSummary(t,p),growth:p.social?.learning?.map(x=>x?[x.practice,x.earned-x.spent,x.failures]:null),
  skills:p.skills.slice(0,4).map(Math.floor),faith:h?.belief??0,
  mood:p.social&&Object.values(p.social.mood).map(Math.round),
  fatigue:p.desires?Math.round(p.desires.fatigue):undefined,
  hunt:p.life?.hunting===undefined?undefined:Math.round(p.life.hunting),appetite:p.life?.body?.palate,hunger:p.life?.body?.hunger>=32?'腹中饥饿':undefined}
 // Shared life is visible. Other people's notebooks, thoughts, internal
 // timers, raw project queue, and unattended discoveries are not.
 delete s.work
 delete s.tools
 if(s.camp){delete s.camp.work;delete s.camp.happened}
 if(s.social)delete s.social.readings
 if(s.customs){delete s.customs.uses;delete s.customs.tools;s.customs.recent=s.customs.recent?.filter(([from,,to])=>[from,to].includes(id)||[from,to].includes('camp'))}
}
export function observableItems(t,p,rows){
 const facts=known(t,p),measurements=new Set(facts.filter(x=>x.kind==='measurement').map(x=>x.recipe))
 const familiar=new Set(facts.filter(x=>x.kind==='craft').map(x=>x.name))
 const artifacts=new Map((t.knowledge.artifacts||[]).map(x=>[x.id,x.blueprint?.name]))
 return rows.map(([id,tags,n,unit,values,uses])=>{
  const learned=familiar.has(artifacts.get(id)),made=/^(art|tool)-/.test(id)
  const measured=values.filter(v=>measurements.has(JSON.stringify([id,v]))||learned)
  // Appearance and quantity can be observed, hidden numerical properties
  // require an actual measurement. Never send an unknown recipe or its uses.
  const visible=made&&!learned?['实物']:tags.filter(x=>!x.startsWith('状态·')||measured.length)
  return [id,visible,n,unit,measured,...(learned&&uses?[uses]:[])]
 })
}
