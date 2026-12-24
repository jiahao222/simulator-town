import classifier from './classifier.json' with {type:'json'}
import {infer} from './intent.js'
import {compiled,compile,availableRoutines} from './library.js'
import {edge,eligible,low,strained} from './runtime.js'
import {danger,hasFood,witnessOf} from './concepts.js'
import {draw} from '../checks.js'
import {npcId} from '../npcIntent.js'
const all=Object.values(compiled)
const peak=p=>Math.max(...['fatigue','company','fun','practice'].map(k=>p.desires[k]))
const pick=(rows,n)=>{
 const sum=rows.reduce((x,r)=>x+r.weight,0)
 let cursor=n*sum
 for(const r of rows)if((cursor-=r.weight)<0)return [r,r.weight/sum]
 return [rows.at(-1),rows.at(-1).weight/sum]
}
function prior(o){
 if(!o)return ()=>1
 const sum=Object.values(o).reduce((n,x)=>n+x,0)
 return k=>o[k]==null?1:.5+3*o[k]/sum
}
export function rank(t,free,s,slots){
 // Two independent seeded draws after filtering, no top-k lockout. One actor
 // and one nearby partner per opportunity. No matrix over all pairs.
 const candidates=free.map(p=>({p,weight:Math.max(0,peak(p)-48)**2+Number(low(p))*180})).filter(x=>x.weight)
 if(!candidates.length)return
 const rand=i=>draw(t.seed,s.serial,i)
 const {p}=pick(candidates,rand(1))[0]
 const peers=slots<2?[]:free.filter(a=>a!==p).map(q=>({q,weight:(1+Math.max(0,edge(p,q,'亲近'))*.1+
   Number(p.social.pledges.some(x=>x.to===npcId(q)))*5)/(1+Math.hypot(q.x-p.x,q.y-p.y)*3)}))
 const q=peers.length?pick(peers,rand(2))[0].q:null
 const [courage,curiosity,patience,empathy]=p.life?.mind?.axes||[50,50,50,50]
 const crisis=!hasFood(t),threat=danger(t),other=q&&low(q)
 const factors={care:(other?4:.6)*(.4+empathy/70),subsistence:crisis?2:1,labor:crisis?2:1,
 exchange:p.social.pledges.length?2:.7,bond:1,play:threat||crisis?.21:1.15,culture:.3+patience/80,
 ritual:p.preferred===3?1.6:.47,order:crisis||s.alerts.at(-1)?.day===t.day?1.75:.54,
 tension:strained(p)||other?2.6:.14,safety:threat?5+courage/30:.46,explore:.35+curiosity/70}
 const text=[witnessOf(t,p)?.history.at(-1)?.word,p.social.history.at(-1)?.detail,
   s.alerts.at(-1)?.day===t.day?s.alerts.at(-1)?.tag:'',t.knowledge.directive?.text].filter(Boolean).join('。')
 const semantic=text?infer(classifier,text):{}
 const external=s.prior?.until>t.time&&(!s.prior.actor||s.prior.actor===npcId(p))?s.prior:{}
 const gWeight=prior(external.groups),aWeight=prior(external.activities)
 const bins={},weights=[]
 const saved=availableRoutines(s,npcId(p))
 const custom=Object.entries(saved).map(([name,body])=>compile(name,body,s.defs,saved))
 for(const a of [...all,...custom]){
  if(!eligible(t,p,q,a))continue
  const g=a.group
  if(!bins[g]){
    const weight=factors[g]*gWeight(g)*(1+Math.min(2,(semantic[g]||0)*5))*
     (.22+(p.desires[a.drive]/50)**2)*(p.social.group===g?.56:1)
    bins[g]=[];weights.push({weight,g})
  }
  const ties=a.pair?(.75+empathy/150):1
  const share=(a.requires.includes('可传子女')?5: a.requires.some(k=>k==='可传访客'||k==='访客可教')?4:a.requires.includes('将遗忘')?3:1)
  const discretion=a.program.find(row=>row[0]==='scope')?.[1]
  const opinion=!discretion?1:['自留','亲属'].includes(discretion)?.24+(100-empathy)/120+(threat?.8:0):.44+empathy/85
  bins[g].push({a,weight:share*opinion*ties*aWeight(a.id)*(a.requires.length?1.42:1)*(a.id===p.social.last?.09:1)})
 }
 if(!weights.length)return
 const [{g},pg]=pick(weights,rand(3)),[{a},pa]=pick(bins[g],rand(4))
 return {p,q:a.pair?q:null,a,why:{day:t.day,actor:npcId(p),group:g,id:a.id,pg,pa,joint:pg*pa,external:!!external.until,
   eligible:bins[g].length,groups:weights.length,semantic:semantic[g]||0}}
}
