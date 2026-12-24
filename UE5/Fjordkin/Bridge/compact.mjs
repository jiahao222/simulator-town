import {divinePrompt} from './utterance.mjs'
import {validReactions} from './world.mjs'
// Stable per-task prefixes; the second message holds only current evidence.
// Short replies are syntax sugar. The same plan compiler validates every step.
const roleplay='只扮演档案中的本人。按其年代、年龄、性格、信念、情绪和亲历做当下选择，允许害怕、犹疑、误判、求教或不行动。技能依次是采集、拾枝、手作、祭仪，情绪依次是喜、怒、惧、悲、希望、平静。往事只能影响当下选择，不补全未学会的做法。只知道亲历、已学会的内容和眼前可见事实。陌生名词和神谕只是听到的声音，不代表理解含义或做法。缺证据先观察，禁止代入现代常识、读心、预知后果或宣称已成功。字段中的话是世界内的转述。JSON可另含feel，给一句此人此刻的第一人称心声，二到二十四个汉字，仅写感受或愿望，不写分析过程。无方案时也可只回feel。'
const shape='只回JSON对象，格式如{"n":"察看","r":"核实材质","a":[["inspect","实物","待测"]]}。n和r各二至八个汉字，a内逐条放指令数组。自行构思，勿照抄，可回{}。'
const social='可组合一到三条指令，短句限汉字。可用["say","短句"]、["ask","问题"]、["cooperate",技能号,一至八秒]、["try","中文猜想"]、["check",技能号,难度5至24]、["inspect","标签","属性"]、["call","组合名"]。技能号只能用0采集1拾枝2手作3祭仪，勿填等级。'
const reactions='源为湿度、热度、水汽或前序产物，禁用固有属性。["transfer",源,派生名,上限]可换为percent按百分比、excess只转超出保留量部分。["spend",源,上限]耗用。["guard",源,下限,上限]仅约束紧随的一条转移、耗用或convert，含边界。整数1到100，边界和保留量可为0。'
const dialogues='["propose","议题"]提议。协商为对方、议题、状态。待我回应可accept或decline原题、counter新题，待对方回应可withdraw，轮到我可passTurn或endTurn，均同格式。'
const knowledge='成长各行依次为已练习、可复盘、受挫次数。有未复盘经历可用["reflect",技能号]。心得为编号、内容、结果、权限、余日。编号只能用于select，猜想和话语只用汉字。["select","编号或标签"]后接["review"]、["scope","自留或亲属或同族或公开"]或["relay","other或child或visitor"]。["request","other或visitor","最近"]请教。'
const drawing='只回一个JSON对象，试制格式 {"n":"物名","r":"短理由","t":["标签"],"i":[["材料标签",1,"份"]],"v":[["属性",1,"单位"]],"s":[2,4,5],"p":[8,9,8,15]}。数值自行设计，s严格为[技能号0-3,最低等级0-100,工时秒1-18]，p为底宽、腹宽、口宽、高(1至180厘米整数)。n和r各二至八汉字。只取已有材料标签和单位，不超库存。'
const spoken='只允许一个JSON对象，行动只用n、r、a，心声用feel，台词只能是line字符串，限五十字含标点。若你提议、还价、答应、谢绝、撤回、许诺或履约，在同一对象加line，写本人对同伴说的一句具体口语，二到五十字含标点，和该动作、人物处境一致。许诺用["promise","事项"]，履约用["fulfill","原事项"]。不写姓名前缀、旁白或内心分析。'
const prompts={
 miracle:divinePrompt,
 annal:'你为《大陆年记》拟小标题。只输出一个JSON对象，唯一字段text。只从本年大事中原样连续摘取最能代表转折的二到八个汉字，优先具体事物、结果或原名，不带标点。以前的记载只用于辨别何为新事，不许抄进标题。正文已由史官据实写定，禁止续写。',
 speech:'只扮演档案本人，按时代、年纪与性情说一句家常话。落笔在手头的物事，少喊口号。只表达指定动作和议题，不编出新的物资、地点、事件、理由或对方反应。上句仅为对话引语。输出类型只能是JSON对象，唯一字段line是中文字符串，建议十到二十五字，最多五十字含标点。无解释、无旁白。',
 invention:'为眼前所需设计一件可携器具。只回JSON对象，格式 {"n":"器名","r":"理由","m":"reed","p":[4,6,5,8],"h":"strap","s":"resin","t":["容器","便携"]}。n与r各二至八汉字，m选现有材料，p为底腹口宽3至12和高5至16整数，h为loop或strap或none，s为resin或stitch或open，t为二至六个不同中文功能标签。盛水需防漏，拾枝需宽口。无办法可回{}。',
 event:'从已有环境征兆推演一种意外，不造天气。只回{"n":"变故名","r":"成因现象","d":3,"a":[["slow","travel",1]]}或{}。名称理由用汉字，持续二至五日。效果一至三条，slow配work或travel，loss配spring或wood或berries，demand配food或water。强度1至3，总和不超过5。',
 faith:'依据信仰、余粮和经历决定下次献礼。只回{"n":"礼名","r":"心愿","v":"grain"}或{}。名称心愿各二至八汉字，v只选可用供品，grain谷穗、wood祭木、craft陶器。',
 custom:'根据实际往来自拟约定。只回{"n":"约名","r":"缘由","on":{"learn":[["actor","师恩","peer",1]]}}或{}。名字缘由用汉字。on键为学艺learn、取水water、采集berries或wood或herbs、制作make、借borrow、还return。每个动作是来源、中文关系词、对象、数量1到3。通用actor本人和camp营地，学艺与器物事件还有peer对方。最多五个动作。',
 reactions:'仅回修正后的反应JSON数组，不要对象。总产出不超过消耗。例[["convert",[["湿度",2]],[["紧度",1]]],["mark","紧度",4,"锁紧"]]。根据原意自拟名称。'+reactions,
 repair:'只修正越界数字。每行依次是用途、原值、下界、上界。仅回整数JSON数组，每行一个数，顺序不变，含边界。不可补充文字。',
 personal:'亲历是往事，眼下可能已不同。结合自己挂心的事临时改主意，可求助、拒绝、回报或守密。'+shape+social+knowledge+'可用["propose","议题"]发起协商。',
 camp:'从聚落困境出发想一步，行动名与指令含义必须一致。'+shape+social+'可用["propose","议题"]发起协商。可取依次是物名、数量、属性名。若采集，a只能是[["collect","wood",1]]，wood枝材、berries野莓、herbs药草，数量一至三，严禁与其他指令混搭。',
 research:'辨认神谕只是揣测。按自己的见闻决定相信、质疑、另解或行动。可用a组合["try","自己的理解或猜想"]、["signal","倡议"]、["propose","议题"]、["inspect","标签","待测"]。勿复述神谕。遇到难题，从一条亲历或已学经验提出可验证的关联。r简述缘由，失败后可改变一个条件，未知材料先实测。图纸上的属性是预测。'+drawing+'技能0采集1拾枝2手作3祭仪。也可另用 {"n":"查验","r":"找依据","a":[["inspect","实物","待测"]]} 。有根据时可组合["try","新猜想"]和["check",技能号,难度5至24]小试，不能预定结果。'
}
const clean=record=>Object.fromEntries(Object.entries(record).filter(([,v])=>v!=null&&v!==''&&(!Array.isArray(v)||v.length)&&
 (typeof v!=='object'||Object.keys(v).length)))
function materials(rows,detail){
 return (rows||[]).filter(r=>r[2]>0&&!['pantry','cistern','fuelStore','herbStore'].includes(r[0])).map(r=>
  detail?[r[1],r[2],r[3],r[4]]:[r[1][0],r[2],r[4]?.[0]?.[0]])
}
function snapshot(mode,s){
 if(mode==='miracle'||mode==='repair'||mode==='reactions'||mode==='speech'||mode==='annal')return s
 const a=s.actor||{},soc=s.social||{},r=s.research||{},v=s.supplies||{}
 const scene={季节:s.season,征兆:s.signs,神谕原话:r.wish,我曾猜测:r.own,正在探究:r.question}
 if(mode==='invention')return clean({...scene,用途:s.target,需要:s.need,材料:s.materials,库存:v,经验:r.experience})
 if(mode==='event')return clean({...scene,地貌:s.land,资源:v,压力:s.pressure,起因:s.need})
 if(mode==='faith')return clean({起因:s.need,经历:s.faith,可用供品:s.allowedVows,储备:[v.food,v.timber],近况:s.memory?.slice(-1)})
 if(mode==='custom')return clean({起因:s.need,旧约:s.customs?.laws,事件:s.customs?.recent,工具:s.tools,近况:s.memory?.slice(-2)})
 if(mode==='personal')return clean({...scene,...s.outlook,缘起:s.trigger||s.need,需要:s.desires,
   近况:soc.recent?.slice(-1),协商:soc.dialogues,心得:soc.notes?.slice(0,3),接触:s.contacts,可复用:soc.known?.slice(-3),经验:r.experience})
 if(mode==='camp')return clean({...scene,人口:s.population,起因:s.trigger||s.need,食物:v.food,水:v.water,木柴:v.timber,
   可取:materials(s.items,false),近况:soc.signals,经验:r.experience,可复用:soc.known?.slice(-3)})
 return clean({...scene,起因:s.trigger,可试制品:s.items?.filter(x=>x[0].startsWith('art-')).map(x=>[x[0],x[1][0]]),阶段:s.stage,经验:r.experience,缺口:r.gap,上次尝试:r.prior,判断:r.last,思路:r.lead,
   探索:r.route,回应:r.reply,材料:materials(s.items,true)})
}
// Compare the exact actor and facts selected by the simulation against the
// transport input. A later mutation of another person's data fails closed.
export const roleScope=s=>JSON.stringify(s)
export function chatPacket(model,info,full,limits){
 const {topic,state:s,mode}=info
 if(!Object.hasOwn(limits,topic))throw Error('snapshot')
 if((s.role||info.scope)&&(!s.role||!info.scope||roleScope(s)!==info.scope))throw Error('role scope')
 const short=Object.hasOwn(prompts,mode)
 let header=short?prompts[mode]:topic==='camp'&&s.research?.wish?full.research:full[topic]
 if(mode==='personal'&&s.social?.dialogues?.length)header+=dialogues
 if(mode==='personal'||mode==='camp')header+=spoken
 if(mode==='research'&&(s.items?.some(x=>x[4].some(row=>['湿度','热度','水汽'].includes(row[0])||row[0].startsWith('状态·')))||/潮湿|浸水|吸水|遇水|受热|蒸汽|蒸气|风干|烘干|反应|变化/.test(s.research?.wish||''))){
  header+=' 可另加x表示接触反应，如[["convert",[["湿度",2]],[["膨胀",1]]],["mark","膨胀",5,"胀紧"]]。总产出不超过消耗。派生量与标签前缀为状态·，可再选材。'+reactions
 }
 if(mode==='research'&&s.items?.some(x=>x[0].startsWith('art-')))header+=' 也可提出接触试验，如{"n":"浸泡","r":"试试遇水变化","a":[["contact","制品编号","spring"]]}，来源为spring泉水、hearth火塘或air风干。'
 if(mode==='research'&&s.research?.wish&&!s.research?.route&&!s.research?.own&&!s.research?.prior){
  header='第一次听到神谕，自行判断是否可信、如何理解，允许不明白。只说自己当下的猜想或倡议，勿复述原话。只回{"n":"短名","r":"缘由","a":[["try","我的猜想"]],"feel":"心声"}，n和r二至八个汉字，猜想限二至十二个汉字。也可把try换成signal，或只回feel。'
 }
 const role=s.role
 const body=short?snapshot(mode,s):s
 let content
 if(role&&mode!=='repair'&&mode!=='reactions'){
  if(!role.id||!role.name||role.skills?.length!==4||s.actor?.peers||
     s.research?.skills&&JSON.stringify(role.skills)!==JSON.stringify(s.research.skills))throw Error('role scope')
  if(mode!=='speech')header=roleplay+header
  const profile=clean({id:role.id,name:role.name,年龄:role.age,职责:role.job,性格:role.traits,技能:role.skills,
    信念:role.faith,心绪:role.mood,疲劳:role.fatigue,狩猎:role.hunt,食性:role.appetite,饥饱:role.hunger,往年:role.years,成长:role.growth,往事:s.callback?.summary})
  content=JSON.stringify(mode==='speech'?{本人:{姓名:role.name.split('·')[0].trim(),id:role.id,年龄:role.age,职责:role.job,性格:role.traits,感受:role.mood?.map((v,i)=>[['喜','怒','惧','悲','希望','平静'][i],v]).sort((a,b)=>b[1]-a[1])[0]?.[0]},年代:s.stage,...s.exchange}:short?{本人:profile,年代:s.stage,...body}:body)
 }else content=JSON.stringify(body)
 if(content.length>1800)throw Error('snapshot')
 return {model,...(['annal','speech','miracle'].includes(mode)||/deepseek/i.test(model)&&['personal','camp'].includes(mode)?{response_format:{type:'json_object'}}:{}),...(/deepseek/i.test(model)?{thinking:{type:'disabled'},enable_thinking:false}:{}),
  messages:[{role:'system',content:header},{role:'user',content}],temperature:.9,
  max_tokens:short?(mode==='miracle'?96:mode==='research'?320:mode==='repair'?48:mode==='annal'?48:mode==='speech'?144:['personal','camp'].includes(mode)?208:144):limits[topic],stream:false}
}
// The length goal is a generation instruction, never a reason to discard a line.
// Keep dialogue separate from the plan parser even if the provider adds fields.
export const cleanLine=line=>typeof line==='string'?line.replace(/[\u0000-\u001f<>]/g,' ').replace(/\s+/g,' ').trim():''
export function readPlans(text,mode,target){
 if(typeof text!=='string'||text.length>3400)throw Error('content')
 let data
 const raw=text.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,'')
 try{data=JSON.parse(raw)}
 catch(err){
  if(!['annal','speech'].includes(mode))throw err
  const partial=raw.match(/"(?:line|台词|text)"\s*:\s*"([^"]*)/)
  data=partial?.[1]??(/^[\[{]/.test(raw)?'':raw)
 }
 if(mode==='annal'){
  const text=cleanLine(typeof data==='string'?data:data?.text??data?.年记)
  return Object.defineProperty([],'annal',{value:text})
 }
 if(mode==='speech'){
  const line=cleanLine(typeof data==='string'?data:data?.line??data?.台词??data?.text)
  return Object.defineProperty([],'line',{value:line})
 }
 if(mode==='miracle'||mode==='repair'||mode==='reactions')return data
 let feeling,line
 if(data&&typeof data==='object'&&!Array.isArray(data)&&Object.hasOwn(data,'line')){
  line=cleanLine(data.line)
  delete data.line
 }
 if(data&&typeof data==='object'&&!Array.isArray(data)&&(Object.hasOwn(data,'feel')||mode!=='invention'&&Object.hasOwn(data,'m'))){
  const key=Object.hasOwn(data,'feel')?'feel':'m',line=data[key]
  if(cleanLine(line))feeling=cleanLine(line)
  delete data[key]
 }
 let list
 try{list=unpack(data,mode,target)}
 catch(err){
  if(!line&&!feeling)throw err
  // Preserve valid independent fields without treating extra keys as commands.
  list=Array.isArray(data?.a)&&typeof data?.n==='string'&&typeof data?.r==='string'&&['personal','camp'].includes(mode)?
    unpack({n:data.n,r:data.r,a:data.a},mode,target):[]
 }
 if(line)Object.defineProperty(list,'line',{value:line})
 if(feeling)Object.defineProperty(list,'feeling',{value:feeling})
 return list
}
function unpack(data,mode,target){
 if(data&&Object.keys(data).length===0&&!Array.isArray(data)&&typeof data==='object')return []
 if(data&&Object.hasOwn(prompts,mode)&&!Array.isArray(data)&&typeof data==='object'){
  if(!Object.keys(data).length)return []
  const exact=keys=>Object.keys(data).length===keys.length&&keys.every(k=>Object.hasOwn(data,k))
  const {n:name,r:why}=data
  if(mode==='invention'&&target&&exact(['n','r','m','p','h','s','t'])){
   const steps=[['make',target,{name,material:data.m,profile:data.p,handle:data.h,seal:data.s,tags:data.t}]]
   if(target==='water')steps.push(['fetch'])
   return [{name,why,steps}]
  }
  if(mode==='faith'&&exact(['n','r','v']))return [{name,why,vow:data.v}]
  if(mode==='custom'&&exact(['n','r','on']))return [{name,why,on:data.on}]
  if(mode==='event'&&exact(['n','r','d','a'])&&Array.isArray(data.a)&&data.a.every(x=>Array.isArray(x)&&x.length===3)){
   return [{name,why,days:data.d,effects:data.a.map(([op,target,level])=>({op,target,level}))}]
  }
  if(mode==='research'&&exact(['n','r','t','i','v','s','p',...(Object.hasOwn(data,'x')?['x']:[])])){
   const {n,r,t,i,v,s,p}=data
   return [{name:n,why:r,steps:[['derive',{name:n,tags:t,inputs:i,values:v,skill:s,profile:p,uses:[],...(Object.hasOwn(data,'x')?{reactions:data.x}:{})}]]}]
  }
  if(Object.keys(data).length===3&&typeof data.n==='string'&&typeof data.r==='string'&&Array.isArray(data.a))data=[data.n,data.r,...data.a]
 }
 if(!Array.isArray(data)){
  if(!data||Object.keys(data).length!==1||!Array.isArray(data.plans)||data.plans.length>3)throw Error('plans')
  return data.plans
 }
 if(!Object.hasOwn(prompts,mode))throw Error('format')
 if(!data.length)return []
 const [name,why,...rows]=data
 if(!rows.length||!rows.every(r=>Array.isArray(r)&&typeof r[0]==='string'))throw Error('steps')
 const row=rows[0],op=row[0]
 if(op==='derive'&&rows.length===1&&(row.length===7||row.length===8)){
  const [,name,tags,inputs,values,skill,profile,uses=[]]=row
  rows[0]=['derive',{name,tags,inputs,values,skill,profile,uses}]
 }
 // Social withdrawal has one argument. The stock operation also takes a count.
 const steps=op==='withdraw'&&row.length===2?[['compose',rows]]:['contact','derive','remake','apply','compose','pursue','concept','prefer','learn','make','join','fetch','collect','store','withdraw'].includes(op)?rows:[['compose',rows]]
 return [{name,why,steps}]
}

// A repair can change only invalid numeric slots. No generated object or
// free-form path can overwrite costs, permissions, materials or other fields.
export function correction(info,plans){
 if(!['personal','research','camp'].includes(info.mode)||!Array.isArray(plans)||plans.length!==1||!Array.isArray(plans[0]?.steps))return
 const copy=JSON.parse(JSON.stringify(plans)),plan=copy[0],slots=[]
 function slot(array,i,field,lo,hi,integer=true){
  if(!Array.isArray(array)||typeof array[i]!=='number'||array[i]>=lo&&array[i]<=hi&&(!integer||Number.isInteger(array[i])))return
  slots.push({array,i,field,lo,hi})
 }
 for(const r of plan.steps){
  if(!Array.isArray(r))return
  const [op,arg]=r
  if(op==='derive'&&arg&&Object.hasOwn(arg,'reactions')&&!validReactions(arg.reactions)){
   const state={物品:typeof arg.name==='string'?arg.name.slice(0,18):'',原反应:JSON.stringify(arg.reactions).slice(0,290)}
   return {fields:['接触反应'],info:{mode:'reactions',topic:info.topic,state},apply(rows){
    if(!validReactions(rows)||!rows.length)return []
    arg.reactions=rows
    return copy
   }}
  }
  if(op==='derive'&&arg&&Array.isArray(arg.skill)&&arg.skill.length===3){
   slot(arg.skill,0,'采集0拾枝1手作2祭仪3',0,3)
   slot(arg.skill,1,'所需技能等级',0,100)
   slot(arg.skill,2,'加工秒数',.5,18,false)
   if(arg.profile?.length===4)for(let i=0;i<4;i++)slot(arg.profile,i,['底宽','腹宽','口宽','高度'][i],1,180)
  }
  if(op==='compose'&&Array.isArray(arg))for(const x of arg){
   if(!Array.isArray(x)||!['check','cooperate'].includes(x[0]))continue
   slot(x,1,'采集0拾枝1手作2祭仪3',0,3)
   if(x[0]==='check')slot(x,2,'难度',5,24)
   else slot(x,2,'合作秒数',.1,8,false)
  }
 }
 if(!slots.length||slots.length>8)return
 const state={任务:typeof plan.name==='string'?plan.name.slice(0,12):'',修正:slots.map(x=>[x.field,x.array[x.i],Math.ceil(x.lo),x.hi])}
 return {fields:slots.map(x=>x.field),info:{mode:'repair',topic:info.topic,state},apply(values){
  if(!Array.isArray(values)||values.length!==slots.length||
   !slots.every(({lo,hi},i)=>Number.isInteger(values[i])&&values[i]>=lo&&values[i]<=hi))return []
  slots.forEach(({array,i},n)=>{array[i]=values[n]})
  return copy
 }}
}
