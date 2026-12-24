import fs from 'node:fs'
import {Tribe} from './sim.js'
import {resolveSize} from './workspec.js'
function test(file,size,site='south',value=.5){
 const t=new Tribe(763),raw=JSON.parse(fs.readFileSync(file+'.json','utf8')).blueprint
 const bp=resolveSize({...raw,site},size,()=>value)
 const r=t.buildProject(bp)
 if(!r.ok)throw Error(r.msg)
 const pr=r.project
 let last=0,idle=0
 const log=()=>[pr.placed,pr.trips,pr.transfers,pr.parts.filter(x=>x.status==='installed').length].join('/')
 let valueLog=log()
 const actions=new Set()
 for(let n=0;n<100000&&!pr.completed;n++){
  t.tick(1/30)
  if(n%12===0){
   const nt=log()
   for(const p of t.people)if(p.buildId)actions.add(p.partRole)
   if(valueLog!==nt){idle=0;valueLog=nt;last=n}
   if(n-last>1800){console.log('STUCK:', t.wood,t.time,pr.logistics,t.people.filter(p=>p.buildId).map(p=>[p.i,p.partId,p.partRole,[p.x,p.y].map(n=>n.toFixed(3)),p.delivery?.map(n=>n.toFixed(3))]),pr.parts.filter(q=>q.status!=='installed').slice(0,2).map(p=>[p.id,p.status,p.atStock,p.atFoot,p.active,p.loadCount]));break}
  }
 }
 const legs=pr.parts.flatMap(p=>p.supply)
 console.log(file,site,size,bp.scale,'wood',pr.totalWood,'trips',pr.trips+'/'+pr.plan.loads,'installed',pr.placed+'/'+pr.parts.length,'t',t.time.toFixed(2),'est',pr.plan.seconds,'traveled',legs.reduce((s,l)=>s+l.distance+(l.relayDistance||0),0).toFixed(2),'minRelay',Math.min(...legs.map(l=>l.relayDistance)).toFixed(3),'done',pr.completed,'pop',t.people.length)
 if(!pr.completed)process.exitCode=1
}
for(const spec of process.argv.slice(2))test(...spec.split(','))
