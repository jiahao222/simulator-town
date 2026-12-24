import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Tribe} from './sim.js';
import {createStudy} from './study.js';
import {
 SAVE_KEY,
 SAVE_FORMAT,
 MAX_STEPS,
 MAX_EVENTS,
 MAX_BYTES,
 isSaveFlag,
 buildLoadUrl,
 cleanReloadUrl,
 formatSavedDate,
 checkStorage,
 buildSave,
 parseSave,
 inspectSave,
 saveWorld,
 loadWorld,
 replaySaveSync,
 replaySaveAsync,
 clearSave
} from './savegame.js';

function makeStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {
  getItem:k=>map.has(k)?map.get(k):null,
  setItem:(k,v)=>{map.set(String(k),String(v));},
  removeItem:k=>{map.delete(k);},
  dump:()=>Object.fromEntries(map)
 };
}

function makeQuotaStorage(failOnSave=true){
 const map=new Map();
 return {
  getItem:k=>map.has(k)?map.get(k):null,
  setItem:(k,v)=>{
   if(failOnSave&&k===SAVE_KEY){
    const err=new Error('quota exceeded');
    err.name='QuotaExceededError';
    throw err;
   }
   map.set(String(k),String(v));
  },
  removeItem:k=>{map.delete(k);}
 };
}

function makeThrowingStorage(){
 const boom=()=>{const e=new Error('blocked');e.name='SecurityError';throw e;};
 return {getItem:boom,setItem:boom,removeItem:boom};
}

// 1. 冒烟与 30Hz 分批确定性回放 + TideStudy/2 JSON 导出一致性
{
 const store=makeStorage();
 const t=new Tribe(701),study=createStudy(t.seed);
 const addLine=t.log.bind(t);
 t.log=msg=>{addLine(msg);study.record(t,'chronicle',{text:msg,at:t.time});};
 const step=n=>{while(n--){t.tick(1/30);study.step(t);}};

 step(120);
 t.direct(new Set([2,5,8]),4,[-0.24,0.34]);
 study.record(t,'order',{ids:[2,5,8],job:4,spot:[-0.24,0.34]});
 t.miracle(0);
 study.record(t,'miracle',{id:0});
 step(90);
 const stanceRes=t.strategy('guard');
 assert.equal(stanceRes.ok,true);
 study.record(t,'stance',{stance:'guard'});
 const plan={
  goal:'修整营地并留足口粮',
  days:[[40,20,30,10],[45,20,25,10],[30,30,30,10]],
  initiative:{name:'合力',policy:'apprentice'},
  stance:'hunt',
  enemy:'demand'
 };
 assert.equal(t.adopt(plan),true);
 study.record(t,'plan',{
  ...plan,
  settings:{password:'TOP_SECRET_PW',apiKey:'sk-secret-key-999'},
  base:'https://private.example/v1',
  modelId:'secret-model',
  judge:'subq',
  judgeKey:'sk-judge-888',
  judgeModel:'secret-judge',
  belief:'隐私信念内容',
  applied:{stance:t.war.stance,enemy:t.war.enemy},
  requestDay:t.day
 });
 study.record(t,'unavailable',{requested:t.day,action:'local policy'});
 step(160);
 if(t.pending){
  const accepted=true;
  t.answer(accepted);
  study.record(t,'offer',{accept:accepted,gift:'金谷穗'});
 }
 step(110);

 const saved=saveWorld(t,study,{storage:store,overwrite:false,savedAt:'2026-12-22T12:00:00.000Z'});
 assert.equal(saved.ok,true);
 assert.equal(saved.replaced,false);
 assert.equal(saved.meta.day,t.day);
 assert.equal(saved.meta.steps,study.steps);
 assert.ok(saved.bytes>0&&saved.bytes<=MAX_BYTES);

 const info=inspectSave(store);
 assert.equal(info.available,true);
 assert.equal(info.exists,true);
 assert.equal(info.valid,true);
 assert.equal(info.meta.seed,701);
 assert.equal(info.meta.eventCount,study.events.filter(e=>['order','offer','miracle','stance','plan'].includes(e.type)).length);

 // 隐私检查：不存密钥、配置、模型 ID、信念、chronicle、unavailable
 const raw=store.getItem(SAVE_KEY);
 for(const forbidden of ['TOP_SECRET_PW','sk-secret-key-999','sk-judge-888','private.example','secret-model','secret-judge','隐私信念内容','chronicle','unavailable','settings','apiKey','judgeKey','modelId','belief']){
  assert.ok(!raw.includes(forbidden),`saved JSON must not contain ${forbidden}`);
 }

 // 分批异步回放验证
 const progress=[];
 const loaded=await loadWorld({
  storage:store,
  batchSteps:30,
  onProgress:p=>progress.push(p),
  yieldFn:async()=>{}
 });
 assert.equal(loaded.ok,true);
 assert.ok(loaded.batches>1,'replay must run in multiple batches');
 assert.equal(progress.at(-1).pct,100);
 assert.equal(loaded.t.day,t.day);
 assert.equal(loaded.t.count,t.count);
 assert.equal(loaded.t.level,t.level);
 assert.equal(loaded.t.food,t.food);
 assert.equal(loaded.t.wood,t.wood);
 assert.equal(loaded.t.power,t.power);
 assert.equal(loaded.t.build,t.build);
 assert.equal(loaded.t.accepted,t.accepted);
 assert.deepEqual(loaded.t.relic,t.relic);
 assert.equal(loaded.t.war.bossKills,t.war.bossKills);
 assert.equal(loaded.t.war.integrity,t.war.integrity);
 assert.equal(loaded.t.war.stance,t.war.stance);
 assert.equal(loaded.t.war.enemy,t.war.enemy);
 assert.equal(loaded.t.plan?.initiative?.name,'合力');
 assert.equal(loaded.study.steps,study.steps);
 assert.equal(loaded.study.rows.length,study.rows.length);
 assert.deepEqual(loaded.study.replay(loaded.t),{ok:true,day:t.day,steps:study.steps});

 // 研究 JSON 结构保持 TideStudy/2
 const exported=JSON.parse(loaded.study.downloadJSON(loaded.t));
 assert.equal(exported.metadata.format,'TideStudy/2');
 assert.equal(exported.metadata.seed,701);
 assert.equal(exported.metadata.steps,study.steps);
 assert.ok(Array.isArray(exported.events)&&Array.isArray(exported.rows)&&Array.isArray(exported.threats)&&Array.isArray(exported.residents));
 assert.equal(exported.final.treatment.population,loaded.t.count);

 // 同步回放一致性
 const syncRes=replaySaveSync(info.save);
 assert.equal(syncRes.ok,true);
 assert.equal(syncRes.t.food,t.food);
 console.log('PASS smoke, chunked replay, privacy stripping and TideStudy/2 export');
}

// 2. 0 步开局保存与回放
{
 const t=new Tribe(123),study=createStudy(t.seed);
 const store=makeStorage();
 assert.equal(saveWorld(t,study,{storage:store}).ok,true);
 const loaded=await loadWorld({storage:store,yieldFn:async()=>{}});
 assert.equal(loaded.ok,true);
 assert.equal(loaded.t.day,1);
 assert.equal(loaded.study.steps,0);
 assert.equal(loaded.study.replay(loaded.t).ok,true);
 console.log('PASS zero-step save and replay');
}

// 3. 隐私脱敏（plan.goal 中若含 sk- 令牌）
{
 const t=new Tribe(55),study=createStudy(t.seed);
 const leakPlan={goal:'test sk-live-987654',days:[[25,25,25,25],[25,25,25,25],[25,25,25,25]]};
 assert.equal(t.adopt(leakPlan),true);
 study.record(t,'plan',leakPlan);
 const built=buildSave(t,study);
 assert.equal(built.ok,true);
 assert.ok(!built.json.includes('sk-live-987654'));
 assert.ok(built.json.includes('[redacted]'));
 console.log('PASS token redaction inside plan.goal');
}

// 4. 覆盖确认与试炼隔离
{
 const store=makeStorage();
 const t1=new Tribe(11),s1=createStudy(t1.seed);
 for(let i=0;i<60;i++){t1.tick(1/30);s1.step(t1);}
 const first=saveWorld(t1,s1,{storage:store,savedAt:'2026-12-22T10:00:00.000Z'});
 assert.equal(first.ok,true);

 const t2=new Tribe(22),s2=createStudy(t2.seed);
 for(let i=0;i<180;i++){t2.tick(1/30);s2.step(t2);}
 const blocked=saveWorld(t2,s2,{storage:store,overwrite:false});
 assert.equal(blocked.ok,false);
 assert.equal(blocked.reason,'exists');
 assert.equal(blocked.existing.seed,11);
 // 原存档未被覆盖
 assert.equal(inspectSave(store).meta.seed,11);

 // 试炼模式禁用保存和主档读取
 const trialSave=saveWorld(t2,s2,{storage:store,trial:true,overwrite:true});
 assert.equal(trialSave.ok,false);
 assert.equal(trialSave.reason,'trial');
 assert.equal(buildSave(t2,s2,{trial:true}).reason,'trial');
 assert.equal((await loadWorld({storage:store,trial:true})).reason,'trial');
 assert.equal(inspectSave(store).meta.seed,11);

 // 显式确认覆盖后更新
 const replaced=saveWorld(t2,s2,{storage:store,overwrite:true,savedAt:'2026-12-22T11:00:00.000Z'});
 assert.equal(replaced.ok,true);
 assert.equal(replaced.replaced,true);
 assert.equal(inspectSave(store).meta.seed,22);

 // 损坏存档在覆盖前同样需要确认
 store.setItem(SAVE_KEY,'{broken');
 const corruptBlocked=saveWorld(t1,s1,{storage:store,overwrite:false});
 assert.equal(corruptBlocked.ok,false);
 assert.equal(corruptBlocked.reason,'exists');
 assert.equal(corruptBlocked.existing.corrupt,true);
 const corruptReplaced=saveWorld(t1,s1,{storage:store,overwrite:true});
 assert.equal(corruptReplaced.ok,true);
 assert.equal(inspectSave(store).valid,true);
 console.log('PASS overwrite confirmation and trial separation');
}

// 5. 损坏、篡改、注入、越界、超时与取消拒读
{
 const t=new Tribe(333),s=createStudy(t.seed);
 for(let i=0;i<60;i++){t.tick(1/30);s.step(t);}
 const valid=buildSave(t,s,{savedAt:'2026-12-22T12:00:00.000Z'});
 assert.equal(valid.ok,true);

 const badCases=[
  ['invalid JSON','{not-json'],
  ['array JSON','[]'],
  ['string JSON','"abc"'],
  ['wrong format',JSON.stringify({...valid.save,format:'Other/1'})],
  ['wrong version',JSON.stringify({...valid.save,version:2})],
  ['wrong dt',JSON.stringify({...valid.save,dt:0.05})],
  ['tampered seed checksum',JSON.stringify({...valid.save,seed:999})],
  ['tampered steps checksum',JSON.stringify({...valid.save,steps:120})],
  ['unknown top key',JSON.stringify({...valid.save,extra:1})],
  ['injected apiKey',JSON.stringify({...valid.save,apiKey:'sk-bad'})],
  ['proto pollution','{"__proto__":{"polluted":true},'+valid.json.slice(1)],
  ['oversized raw','x'.repeat(MAX_BYTES+10)],
  ['steps out of bounds',JSON.stringify({...valid.save,steps:MAX_STEPS+1})],
  ['too many events',JSON.stringify({...valid.save,events:new Array(MAX_EVENTS+1).fill({})})],
  ['bad checksum format',JSON.stringify({...valid.save,checksum:'zzzz'})]
 ];
 for(const [label,raw] of badCases){
  const res=parseSave(raw);
  assert.equal(res.ok,false,`expected reject for ${label}`);
 }

 // HTML 注入与敏感字段注入（即使在 event.data 内）
 const tPlan=new Tribe(444),sPlan=createStudy(tPlan.seed);
 const injected=buildSave(tPlan,sPlan);
 assert.equal(injected.ok,true);
 const withHtml={
  ...injected.save,
  events:[{step:0,day:1,sequence:0,type:'plan',data:{goal:'<script>alert(1)</script>',days:[[25,25,25,25],[25,25,25,25],[25,25,25,25]]}}]
 };
 assert.equal(parseSave(JSON.stringify(withHtml)).ok,false);

 // 坏命令时序 / 参数
 const withBadStep={
  ...injected.save,
  events:[{step:5,day:1,sequence:0,type:'miracle',data:{id:0}}]
 };
 assert.equal(parseSave(JSON.stringify(withBadStep)).ok,false);
 const withBadId={
  ...injected.save,
  events:[{step:0,day:1,sequence:0,type:'miracle',data:{id:9}}]
 };
 assert.equal(parseSave(JSON.stringify(withBadId)).ok,false);

 // 回放结果与元数据不一致拒读（用合法 buildSave 后再改 day 并重算无法绕过，用 saveWorld 测超时与取消）
 const longStore=makeStorage();
 const tLong=new Tribe(555),sLong=createStudy(tLong.seed);
 for(let i=0;i<90;i++){tLong.tick(1/30);sLong.step(tLong);}
 const builtLong=buildSave(tLong,sLong);
 const cancelled=await replaySaveAsync(builtLong.save,{batchSteps:10,isCancelled:()=>true,yieldFn:async()=>{}});
 assert.equal(cancelled.ok,false);
 assert.equal(cancelled.reason,'cancelled');
 const timedOut=await replaySaveAsync(builtLong.save,{batchSteps:10,maxMs:-1,yieldFn:async()=>{}});
 assert.equal(timedOut.ok,false);
 assert.equal(timedOut.reason,'timeout');
 assert.equal(saveWorld(tLong,sLong,{storage:longStore,maxSteps:10}).reason,'bounds');
 assert.equal(({}).polluted,undefined);

 // 损坏存档在 inspectSave/loadWorld 下拒读且不崩溃
 longStore.setItem(SAVE_KEY,'corrupt{{{');
 const badInspect=inspectSave(longStore);
 assert.equal(badInspect.available,true);
 assert.equal(badInspect.exists,true);
 assert.equal(badInspect.valid,false);
 assert.equal((await loadWorld({storage:longStore})).ok,false);
 console.log('PASS corrupt, tampered, injected, oversized, cancelled and timeout rejection');
}

// 6. localStorage 不可用与配额已满提示
{
 assert.equal(checkStorage(null).available,false);
 assert.equal(inspectSave(null).available,false);
 const t=new Tribe(7),s=createStudy(7);
 assert.equal(saveWorld(t,s,{storage:null}).reason,'unavailable');
 assert.equal((await loadWorld({storage:null})).reason,'unavailable');

 const throwing=makeThrowingStorage();
 assert.equal(checkStorage(throwing).available,false);
 assert.equal(saveWorld(t,s,{storage:throwing}).reason,'unavailable');

 const quota=makeQuotaStorage(true);
 const qRes=saveWorld(t,s,{storage:quota});
 assert.equal(qRes.ok,false);
 assert.equal(qRes.reason,'quota');
 assert.equal(clearSave(null).ok,false);
 console.log('PASS unavailable localStorage and quota error handling');
}

// 7. URL 标志工具与日期格式化
{
 assert.equal(isSaveFlag('?seed=763'),false);
 assert.equal(isSaveFlag('?seed=763&loadSave=1'),true);
 assert.equal(buildLoadUrl('http://127.0.0.1:8000/?seed=763#trial'),'http://127.0.0.1:8000/?seed=763&loadSave=1');
 assert.equal(cleanReloadUrl('http://127.0.0.1:8000/?seed=763&loadSave=1'),'http://127.0.0.1:8000/?seed=763');
 assert.equal(formatSavedDate('not-a-date'),'未知时间');
 assert.match(formatSavedDate('2026-12-22T12:00:00.000Z'),/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
 console.log('PASS URL load flag and date formatting helpers');
}

// 8. 静态约束检查（离线、无动态代码、世界菜单按钮齐全）
{
 const saveSrc=fs.readFileSync('./savegame.js','utf8');
 const mainSrc=fs.readFileSync('./main.js','utf8');
 for(const banned of ['fetch(','XMLHttpRequest','WebSocket','eval(','new Function','innerHTML']){
  assert.ok(!saveSrc.includes(banned),`savegame.js must not use ${banned}`);
 }
 for(const required of ['id="saveWorld"','id="loadWorld"','id="guide"','id="sound"','id="export"','saveWorld(','replaySaveAsync(','isSaveFlag(','cleanReloadUrl(','buildLoadUrl(']){
  assert.ok(mainSrc.includes(required),`main.js missing ${required}`);
 }
 assert.ok(!mainSrc.includes('window.confirm(')&&!mainSrc.includes('confirm('),'use in-dialog confirmation instead of blocking confirm');
 console.log('PASS static offline/menu/UI checks');
}

console.log('ALL SAVE TESTS PASSED');
