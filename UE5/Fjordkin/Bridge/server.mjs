import {serveLocal} from './static.mjs'
import {planner} from './planner.mjs'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {writeFileSync,mkdirSync} from 'node:fs'
import {context,rules} from './rules.mjs'
import {socialLibrary,socialReport,handView} from './world.mjs'
import {recipes} from './affordances.mjs'
import {Session} from './session.mjs'

function record(){
 const child=spawn('python',['-B','-X','utf8',fileURLToPath(new URL('./listen.py',import.meta.url))],
   {windowsHide:true,stdio:['pipe','pipe','pipe']})
 let output='',err=''
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8')
 child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>err+=x)
 child.stdin.on('error',()=>{})
 const result=new Promise((resolve,reject)=>{
  child.on('error',()=>reject(Error('语音需要本机 Python 和 Whisper')))
  child.on('exit',()=>clearTimeout(timer))
  child.on('close',code=>code===0&&output.trim()?resolve(output.trim()):reject(Error(err.trim().split('\n').at(-1)?.slice(0,50)||'没有听清，请重试')))
  const timer=setTimeout(()=>child.kill(),45000);timer.unref()
 })
 return {result,abort:()=>child.kill(),stop:()=>{if(child.stdin.writable)child.stdin.end('\n')}}
}
function configuredModel(){
 try{return planner()}catch{
  console.warn('AI configuration unavailable. Running the local simulation only.')
  return null
 }
}
export function bridge(token,seed=763,web=false,generate=configuredModel()){
 if(!token||token.length<24)throw Error('Use Start.ps1 to start the local session')
 // The native controller trace runs at day one and needs the old gesture fixture.
 // No gameplay request can switch a running world into that fixture.
 const fixture=process.argv[1]===fileURLToPath(import.meta.url)&&process.argv.includes('--probe')
 const game=new Session(seed,fixture?null:generate,false,{radius:128,focus:0,...(fixture?{}:{devotion:true})})
 if(process.env.FJORD_ORACLE)game.oracle(process.env.FJORD_ORACLE)
 const server=createServer(async(req,res)=>{
  const reply=(code,x={})=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(x))}
  if(web&&serveLocal(req,res))return
  if(req.headers['x-fjord-session']!==token||!web&&req.headers.origin)return reply(403)
  if(req.url==='/health'&&req.method==='GET')return reply(200,{ready:true,seq:game.seq})
  if(req.method==='GET'&&req.url==='/v1/capabilities')return reply(200,{...rules,interactions:recipes})
  if(req.method==='GET'&&req.url==='/v1/annals')return reply(200,{title:'大陆年记',entries:game.annals.report()})
  if(req.method==='GET'&&req.url==='/v1/social')return reply(200,socialLibrary)
  if(req.method==='GET'&&req.url==='/v1/report')return reply(200,{
   social:socialReport(game.t),assessments:game.gates,seq:game.seq,day:game.t.day,ai:game.budget(),consultations:game.consultations,decisions:game.decisions,lives:game.reflection.report(game.t),stories:game.stories(),annals:game.annals.report(),frontier:game.frontier(),planned:game.traces,
   divinity:handView(game.t).divinity,powers:game.t.knowledge.hands?.powers||[],
   active:(game.t.errands?.active||[]).map(q=>({actor:q.actor,goal:q.goal,index:q.index,atom:q.steps[q.index]}))})
  if(req.method==='GET'&&req.url.startsWith('/v1/context/')){
   const topic=req.url.slice('/v1/context/'.length)
   if(!Object.hasOwn(rules.topics,topic)&&topic!=='auto')return reply(404)
   const {info,error}=context(game.t,game.selected,topic)
   return error?reply(409,{error}):reply(200,info)
  }
  if(req.method!=='POST')return reply(405)
  if(req.url==='/finish'){
   game.mic?.abort();game.thinking?.abort();game.thinking=null
   try{
    const save=game.save()
    if(!save.ok)return reply(409)
    const dir=new URL('../Saved/Worlds/',import.meta.url)
    mkdirSync(dir,{recursive:true})
    const name='Origins-'+Date.now()+'.json'
    writeFileSync(new URL(name,dir),save.json,{flag:'wx'})
    const report=name.slice(0,-5)+'.usage.json'
    const usage={version:1,ai:game.budget(),consultations:game.consultations,decisions:game.decisions,lives:game.reflection.report(game.t),stories:game.stories(),annals:game.annals.report(),frontier:game.frontier(),planned:game.traces,powers:game.t.knowledge.hands?.powers||[]}
    writeFileSync(new URL(report,dir),JSON.stringify(usage),{flag:'wx'})
    return reply(200,{name,report})
   }catch{return reply(500)}
  }
  if(req.url!=='/step')return reply(404)
  try{
   const chunks=[]
   let size=0
   for await(const b of req){size+=b.length;if(size>8192)return reply(413);chunks.push(b)}
   const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
   if(data?.verb==='plan'&&(typeof data.id!=='string'||!Object.hasOwn(rules.topics,data.id)||Object.keys(data).some(k=>!['verb','seq','dt','id','plan'].includes(k))))return reply(400,{error:'invalid plan envelope'})
   reply(200,game.step(data,record))
  }catch{reply(400,{error:'invalid step'})}
 })
 server.on('close',()=>{game.mic?.abort();game.thinking?.abort()})
 return server
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(process.env.FJORD_PORT||18765)
 const server=bridge(process.env.FJORD_SESSION,Number(process.env.FJORD_SEED||763),process.env.FJORD_PREVIEW==='1')
 server.listen(port,'127.0.0.1')
 process.on('SIGTERM',()=>server.close())
}


