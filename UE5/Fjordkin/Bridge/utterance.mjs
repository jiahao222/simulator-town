import {animals} from './world.mjs'
// A model parses intent only. The current terrain and ledgers decide every effect.
export const divinePrompt='把玩家原话翻译为元指令，只回一个JSON对象，唯一字段a是数组。全域雨用[["wet","world",2],["refill"],["grow"],["quench"],["witness"]]，局部雨用[["wet","point",1]]。小雨1、大雨2、暴雨3。落雷用[["strike","point"]]，放生用[["introduce","物种代号",正整数数量]]。不指定数量时一只。只有明确要求直接改变世界才执行；愿望、疑问、神谕或不支持的内容回{"a":[]}。不得输出费用、坐标、成功结果或其它字段。'
export const species=Object.fromEntries(Object.entries(animals).map(([k,v])=>[k,v.name]))
export function decode(data){
 if(!data||Array.isArray(data)||Object.keys(data).length!==1||!Array.isArray(data.a))return null
 const a=data.a,row=a[0]
 if(!Array.isArray(row))return null
 if(row.length===3&&row[0]==='wet'&&['world','point'].includes(row[1])&&[1,2,3].includes(row[2])){
  if(a.length!==1&&JSON.stringify(a.slice(1))!=='[["refill"],["grow"],["quench"],["witness"]]')return null
  return row[1]==='world'?['downpour',String(row[2])]:['rain','']
 }
 if(a.length!==1)return null
 if(row.length===2&&row[0]==='strike'&&row[1]==='point')return ['bolt','']
 if(row.length===3&&row[0]==='introduce'&&typeof row[1]==='string'&&Object.hasOwn(animals,row[1])&&Number.isInteger(row[2])&&row[2]>0&&row[2]<1000)
  return ['introduce',row[1]+'.'+row[2]]
 return null
}
export function explicitWeather(text){
 return /^(?:施展)?(?:神迹|放生|投放|召来|降下|落雷|雷击|降雨|下雨|甘霖|全境|全世界|世界|让世界|大雨|暴雨|小雨)/.test(text)
}
export function localReading(text){
 const s=text.replace(/^(?:施展)?神迹[：:]?/,'')
 if(/不要|不许|取消|别|停止|[吗呢？?]/.test(s))return
 if(/^(?:(?:让)?(?:全境|全世界|世界|全球))?(?:将|都|现在)*(?:降下|迎来|落下|来|下|降)?(?:一场)?(?:雨|甘霖|小雨|大雨|暴雨)$/.test(s)){
  return /世界|全境|全球/.test(s)?['downpour',s.includes('暴雨')?'3':s.includes('大雨')?'2':'1']:['rain','']
 }
 if(/^(落雷|雷击|掌雷)$/.test(s))return ['bolt','']
 const m=s.match(/^(?:在这里)?(?:放生|投放|召来)([一二两三四五六七八九十]|[1-9]\d{0,2})?[只头匹]?([\u3400-\u9fff]+)$/)
 if(m){
  const n=m[1]==='两'?2:Number(m[1]||1)||'零一二三四五六七八九十'.indexOf(m[1])
  const id=Object.keys(animals).find(k=>animals[k].name===m[2])||({兔子:'hare',鹿:'roe',兔:'hare',狼:'wolf',狐狸:'fox',马:'horse'})[m[2]]
  if(id)return ['introduce',id+'.'+n]
 }
}
export async function pronounce(s,line,path){
 if(s.pending||s.held||s.thinking)return s.reject('请先结束手上的动作')
 const text=line.trim().slice(0,120),fallback=localReading(text),request={mode:'miracle',topic:'faith',state:{原话:text,物种:species}}
 const row={day:s.t.day,mode:'miracle',category:'faith',event:'神谕神迹',source:'local',text}
 let intent
 if(s.generate){
  const task=s.thinking=new AbortController()
  const timer=setTimeout(()=>task.abort(),18000)
  s.used++;s.calls.generated++;s.calls.unmeteredGeneration++
  s.generatedEvents[row.event]=(s.generatedEvents[row.event]||0)+1
  s.message='辨认神迹 · '+text
  try{
   const raw=await s.generate(request,task.signal,u=>{
    if(!u||!Number.isFinite(u.input+u.output)||!u.input&&!u.output)return
    s.calls.unmeteredGeneration--
    row.usage=u
    for(const key of ['input','output','cached'])s.calls[key]+=u[key]||0
   })
   if(s.thinking!==task||task.signal.aborted)return
   row.suggested=raw
   intent=decode(raw)
   if(intent&&fallback&&intent.join('/')!==fallback.join('/'))intent=null
   if(intent)row.source='model'
  }catch{if(s.thinking!==task||task.signal.aborted)return}
  finally{clearTimeout(timer);if(s.thinking===task)s.thinking=null}
 }
 intent??=fallback
 s.consultations.push(row)
 if(s.consultations.length>128)s.consultations.shift()
 if(!intent||/不要|不许|取消|停止|[吗呢？?]/.test(text)){row.result='unresolved';return s.reject('没有识别到明确的神迹')}
 const [kind,target]=intent
 const point=kind==='downpour'?[[-52,52]]:path?.length===1?path:[[245,-382]]
 s.propose(kind,point,target)
 row.result=s.pending?'preview':'declined'
 row.ops=s.pending?.kind
}
