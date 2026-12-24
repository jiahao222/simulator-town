// Aligned with event-types.mjs. A null skill means the event calls on
// character and experience rather than a trade. Axes follow education.js.
const skillNames=['采集','林木','工艺','祭仪']
const specialties=['知野','恋林','巧手','虔敬']
const axes=['勇气','好奇','耐心','共情']
const dispositions=[
 ['果敢','刚毅','勇莽'],['好奇','好问','机灵'],
 ['沉静','稳重','耐心'],['热心','仁厚','体贴']
]
const profiles=[
 // Skill, axis, optional innate trait from evolution.js.
 [[null,3],[null,3,1],[null,3],[null,2]], // 协商
 [[0,1],[0,3],[null,0,3],[0,0,0]],       // 危机
 [[2,2,1],[2,2,2],[2,1,2],[2,0,3]],     // 建造
 [[0,2,0],[1,2,1],[0,2],[2,1]],         // 聚落
 [[0,2],[null,3],[null,3],[null,1]],     // 日常
 [[null,3],[null,2],[null,2,2],[null,1]],// 传承
 [[3,2,4],[3,3,4],[null,0],[3,1,4]],    // 信仰
 [[null,2],[null,2],[null,3],[null,3]]   // 秩序
].flat()
const scaled=(x,low,high)=>Number.isFinite(x)?Math.min(1,Math.max(0,(x-low)/(high-low))):0

function involvement(t,p,index){
 const id=p.life?.id??(Number.isInteger(p.i)?'P'+p.i:null)
 const k=t.knowledge,study=k?.inquiry
 if(index===0&&p.social?.dialogues?.some(x=>x.phase==='pending'&&x.by&&x.by===x.peer))return '提议接收者'
 if(index===6&&p.defending)return '正在防守'
 if(index===8&&p.buildId)return '参与营建'
 if(index===9&&Number.isInteger(p.i)&&t.sanctum?.smith===p.i)return '当值工匠'
 if((index===10||index===11)&&id&&!study?.done&&study?.hypothesis?.who===id)return '提出假设'
 if(index===20&&p.life?.due)return '即将生育'
 if(index===21&&p.life?.kids?.length)return '有育儿经历'
 if(index===27&&id&&study?.waiting?.who===id)return '神谕提问者'
}

// Only the character's live references count. Never infer expertise from
// another villager's discoveries, or count a single recipe multiple times.
function experience(t,p,index,skill){
 const evidence=t.knowledge?.lab?.evidence
 if(!p.know?.length||!evidence?.length||skill===null&&index!==22&&index!==23)return 0
 let best=0
 for(const m of p.know){
  if(!Number.isFinite(m.until)||m.until<=t.day)continue
  const fact=evidence.find(x=>x.id===m.id)
  if(!fact||skill!==null&&fact.skill!==skill)continue
  best=Math.max(best,(m.how==='亲历' ? .13 : .07)+.08*scaled(m.practice,0,36))
 }
 return best
}

// Probability of extra reflection, before the caller's policy and sampling.
// Keep a small floor for ordinary actors and leave room for a local choice.
export function talent(t,p,index){
 if(!t||!p||!Number.isInteger(index)||index<0||index>=profiles.length)
  return {chance:0,notable:false,reasons:[]}
 const [skill,axis,trait]=profiles[index],mind=p.life?.mind
 const reasons=[]
 let chance=.035
 function add(value,label){
  if(value>0){chance+=value;reasons.push(label)}
 }
 if(skill!==null){
  add(.42*scaled(p.skills?.[skill],35,90),skillNames[skill]+'专长')
  add(.12*scaled(mind?.practice?.[skill],10,65),'长期练习')
  if(mind?.traits?.includes(specialties[skill]))add(.19,specialties[skill])
 }
 const inclination=mind?.traits?.find(x=>dispositions[axis].includes(x))
 const strength=scaled(mind?.axes?.[axis],65,95)
 add(.20*strength+(inclination ? .07 : 0),inclination||axes[axis])
 if(trait!=null&&p.trait===trait)add(.065,['轻捷','耐劳','好学','坚韧','虔诚'][trait])
 add(experience(t,p,index,skill),'相关经验')
 const duty=involvement(t,p,index)
 if(duty)add(.32,duty)
 chance=Math.min(.9,Math.round(chance*1000)/1000)
 return {chance,notable:chance>=.30,reasons}
}
