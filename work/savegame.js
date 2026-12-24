import {packRite,unpackRite} from './sanctum.js'
import {ERAS,normalizeSocial} from './society.js';
import {Tribe,validPlan,stages,gifts,maxPop} from './sim.js';
import {createStudy,normalizeBuildBlueprint,normalizeLesson} from './study.js';
import {teach} from './education.js';
import {normalizeOuting,tryOuting} from './field.js';
import {startAction,normalizeAction} from './actions.js';
import {normalizeNpc,applyNpc} from './npcIntent.js';

export const SAVE_KEY='tide-planet.save.v1';
export const SAVE_FORMAT='TideSave/1';
export const SAVE_VERSION=1;
export const DT=1/30;
export const MAX_STEPS=1440000;
export const MAX_EVENTS=12000;
export const MAX_BYTES=2*1024*1024;
export const MAX_REPLAY_MS=1200*1000;
export const BATCH_STEPS=180;
export const LOAD_FLAG='loadSave';

const CORE_TYPES=new Set(['order','offer','miracle','stance','plan','build','rite','society','outing','lesson','npc','action']);
const STANCES=new Set(['guard','hunt','parley']);
const ENEMIES=new Set(['raid','demand','truce']);
const POLICIES=new Set(['none','conserve','festival','rations','apprentice']);
const VALID_STAGES=new Set([...stages,...ERAS]);
const VALID_GIFTS=new Set(gifts);
const TOP_KEYS=new Set(['format','version','savedAt','seed','steps','dt','day','population','level','stage','family','childrenIncluded','lineage','events','checksum']);
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);
const SECRET_KEY_RE=/settings?|key|password|passphrase|secret|token|credential|headers?|authorization|bearer|cookie|endpoint|url|config|private|signature|api.?base|auth|belief|model|judge|html|script|密钥|密码|令牌|凭证|设置/i;
const SECRET_VAL_RE=/(?:Bearer\s+|sk-|rk-|api[_-]?key\s*[:=]\s*)[^\s,;"']+/gi;
const TAG_RE=/[<>]/;
const ISO_RE=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const HEX16_RE=/^[0-9a-f]{16}$/;
const PROBE_KEY='__tide_save_probe__';

const hasOwn=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);

function byteLen(str){
 if(typeof TextEncoder!=='undefined')return new TextEncoder().encode(str).length;
 // Native QuickJS has neither TextEncoder nor Node Buffer.
 let count=0
 for(const ch of str){
  const n=ch.codePointAt(0)
  count+=n<128?1:n<2048?2:n<65536?3:4
 }
 return count;
}

function nowMs(){
 return typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();
}

function isPlainObject(v){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const proto=Object.getPrototypeOf(v);
 return proto===Object.prototype||proto===null;
}

function hashPair(text){
 let h1=0x811c9dc5>>>0;
 let h2=0x01000193>>>0;
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i);
  h1^=c;
  h1=Math.imul(h1,0x01000193)>>>0;
  h2^=(c+(i&0xff));
  h2=Math.imul(h2,0x85ebca6b)>>>0;
 }
 return h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0');
}

function computeChecksum(save){
 const parts=[
  save.format,
  save.version,
  save.seed,
  save.steps,
  save.dt,
  save.day,
  save.population,
  save.level,
  save.stage,
  save.events
 ];
 if(save.family===true)parts.push(true);
 if(save.childrenIncluded===true)parts.push(true);
 if(save.lineage===true)parts.push(true);
 return hashPair(JSON.stringify(parts));
}

function hasUnsafeKeys(value,depth=0){
 if(depth>8)return true;
 if(!value||typeof value!=='object')return false;
 if(Array.isArray(value)){
  for(const item of value)if(hasUnsafeKeys(item,depth+1))return true;
  return false;
 }
 if(!isPlainObject(value))return true;
 for(const k of Object.keys(value)){
  if(FORBIDDEN_KEYS.has(k)||SECRET_KEY_RE.test(k))return true;
  if(hasUnsafeKeys(value[k],depth+1))return true;
 }
 return false;
}

function cleanText(raw,maxLen){
 if(typeof raw!=='string')return null;
 const out=raw.replace(SECRET_VAL_RE,'[redacted]').replace(/[\u0000-\u001f\u007f]/g,'').trim();
 if(!out||out.length>maxLen||TAG_RE.test(out))return null;
 return out;
}

function sanitizeEventData(type,data,strict=false){
 if(!isPlainObject(data))return null;
 if(strict&&hasUnsafeKeys(data))return null;
 switch(type){
  case 'order':{
   if(strict){
    for(const k of Object.keys(data))if(k!=='ids'&&k!=='job'&&k!=='spot')return null;
   }
   const rawIds=data.ids;
   if(!Array.isArray(rawIds)||rawIds.length>maxPop)return null;
   const ids=[];
   const seen=new Set();
   for(const id of rawIds){
    if(!Number.isInteger(id)||id<0||id>=maxPop)return null;
    if(!seen.has(id)){seen.add(id);ids.push(id);}
   }
   const job=data.job;
   if(!Number.isInteger(job)||job<-1||job>4)return null;
   let spot=null;
   if(data.spot!==null&&data.spot!==undefined){
    if(!Array.isArray(data.spot)||data.spot.length!==2)return null;
    const [x,y]=data.spot;
    if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y))return null;
    if(Math.abs(x)>Math.PI+1e-6||Math.abs(y)>Math.PI/2+1e-6)return null;
    spot=[x,y];
   }
   return {ids,job,spot};
  }
  case 'society':return normalizeSocial(data);
  case 'outing':{
   for(const k of Object.keys(data))if(k!=='site'&&k!=='actor'&&k!=='source')return null;
   return normalizeOuting(data);
  }
  case 'rite':return packRite(unpackRite(data));
  case 'offer':{
   if(strict){
    for(const k of Object.keys(data))if(k!=='accept'&&k!=='gift')return null;
   }
   if(typeof data.accept!=='boolean')return null;
   const out={accept:data.accept};
   if(data.gift!==undefined){
    if(typeof data.gift!=='string'||!VALID_GIFTS.has(data.gift))return null;
    out.gift=data.gift;
   }
   return out;
  }
  case 'miracle':{
   if(strict){
    for(const k of Object.keys(data))if(k!=='id')return null;
   }
   if(!Number.isInteger(data.id)||data.id<0||data.id>3)return null;
   return {id:data.id};
  }
  case 'stance':{
   if(strict){
    for(const k of Object.keys(data))if(k!=='stance')return null;
   }
   if(typeof data.stance!=='string'||!STANCES.has(data.stance))return null;
   return {stance:data.stance};
  }
  case 'build':{
   if(strict){
    for(const k of Object.keys(data))if(k!=='bp')return null;
   }
   const bp=normalizeBuildBlueprint(data.bp);
   if(!bp)return null;
   return {bp};
  }
  case 'lesson':return normalizeLesson(data);
  case 'action':return normalizeAction(data);
  case 'npc':return normalizeNpc(data);
  case 'plan':{
   const allowed=new Set(['goal','days','initiative','stance','enemy','vote']);
   if(strict){
    for(const k of Object.keys(data))if(!allowed.has(k))return null;
   }
   const goal=cleanText(data.goal,36);
   if(!goal)return null;
   if(!Array.isArray(data.days)||data.days.length!==3)return null;
   const days=data.days.map(row=>Array.isArray(row)?row.slice():null);
   if(!validPlan({goal,days}))return null;
   const out={goal,days};
   if(data.vote!==undefined){
    const v=data.vote;
    if(!isPlainObject(v)||Object.keys(v).length!==2||!normalizeSocial({op:'vote',id:v.id,choice:v.choice}))return null;
    out.vote={id:v.id,choice:v.choice};
   }
   if(data.initiative!==undefined&&data.initiative!==null){
    if(!isPlainObject(data.initiative))return null;
    if(strict){
     for(const k of Object.keys(data.initiative))if(k!=='name'&&k!=='policy')return null;
    }
    const name=cleanText(data.initiative.name,24);
    const policy=data.initiative.policy;
    if(!name||typeof policy!=='string'||!POLICIES.has(policy))return null;
    out.initiative={name,policy};
   }
   if(data.stance!==undefined&&data.stance!==null&&data.stance!==''){
    if(typeof data.stance!=='string'||!STANCES.has(data.stance))return null;
    out.stance=data.stance;
   }
   if(data.enemy!==undefined&&data.enemy!==null&&data.enemy!==''){
    if(typeof data.enemy!=='string'||!ENEMIES.has(data.enemy))return null;
    out.enemy=data.enemy;
   }
   return out;
  }
  default:
   return null;
 }
}

function enact(t,ev){
 const d=ev.data;
 switch(ev.type){
  case 'order':t.direct(new Set(d.ids),d.job,d.spot);break;
  case 'offer':t.answer(d.accept);break;
  case 'rite':return t.rite(unpackRite(d)).ok;
  case 'miracle':t.miracle(d.id);break;
  case 'stance':t.strategy(d.stance);break;
  case 'society':return t.govern(d).ok;
  case 'outing':return tryOuting(t,d);
  case 'plan':t.adopt(d);break;
  case 'build':t.buildProject(d.bp);break;
  case 'lesson':return teach(t,d);
  case 'action':return startAction(t,d).ok;
  case 'npc':return applyNpc(t,d);
 }
}

function extractMeta(save){
 return {
  savedAt:save.savedAt,
  seed:save.seed,
  steps:save.steps,
  day:save.day,
  population:save.population,
  level:save.level,
  stage:save.stage,
  eventCount:save.events.length
 };
}

export function formatSavedDate(iso){
 if(typeof iso!=='string'||!iso)return '未知时间';
 const ms=Date.parse(iso);
 if(!Number.isFinite(ms))return '未知时间';
 const d=new Date(ms);
 const p=n=>String(n).padStart(2,'0');
 return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function isSaveFlag(search){
 try{
  return new URLSearchParams(search||'').get(LOAD_FLAG)==='1';
 }catch{
  return false;
 }
}

export function buildLoadUrl(href){
 const u=new URL(href);
 u.hash='';
 u.searchParams.set(LOAD_FLAG,'1');
 return u.toString();
}

export function cleanReloadUrl(href){
 const u=new URL(href);
 u.searchParams.delete(LOAD_FLAG);
 return u.toString();
}

function resolveStorage(explicit){
 if(explicit!==undefined)return explicit;
 try{
  return typeof globalThis.localStorage!=='undefined'?globalThis.localStorage:null;
 }catch{
  return null;
 }
}

export function checkStorage(storage){
 const s=resolveStorage(storage);
 if(!s||typeof s.getItem!=='function'||typeof s.setItem!=='function'||typeof s.removeItem!=='function'){
  return {available:false,reason:'unavailable',message:'本地存储不可用，无法保存或读取存档。'};
 }
 try{
  s.setItem(PROBE_KEY,'1');
  const val=s.getItem(PROBE_KEY);
  s.removeItem(PROBE_KEY);
  if(val!=='1')return {available:false,reason:'unavailable',message:'本地存储写入校验失败，无法保存存档。'};
  return {available:true};
 }catch{
  return {available:false,reason:'unavailable',message:'浏览器禁用了本地存储或空间受限，无法保存或读取存档。'};
 }
}

export function buildSave(t,study,options={}){
 if(options.trial){
  return {ok:false,reason:'trial',message:'试炼模式已禁用保存，不会覆盖主世界存档。'};
 }
 if(!t||!study||!Array.isArray(study.events)){
  return {ok:false,reason:'invalid',message:'当前世界状态不完整，无法保存。'};
 }
 const maxSteps=options.maxSteps??MAX_STEPS;
 const maxEvents=options.maxEvents??MAX_EVENTS;
 const maxBytes=options.maxBytes??MAX_BYTES;
 const seed=study.seed>>>0;
 if((t.seed>>>0)!==seed){
  return {ok:false,reason:'mismatch',message:'当前世界与纪年记录的种子不一致，无法保存。'};
 }
 const steps=study.steps;
 if(!Number.isInteger(steps)||steps<0){
  return {ok:false,reason:'invalid',message:'当前世界步数异常，无法保存。'};
 }
 if(steps>maxSteps){
  return {ok:false,reason:'bounds',message:`当前局已超过单档重演上限（${maxSteps} 步），请使用「导出世界纪年 JSON」归档。`};
 }
 const events=[];
 let prevStep=0;
 for(const rawEv of study.events){
  if(!rawEv||!CORE_TYPES.has(rawEv.type))continue;
  if(!Number.isInteger(rawEv.step)||rawEv.step<prevStep||rawEv.step>steps){
   return {ok:false,reason:'invalid',message:'命令时间序列异常，无法保存。'};
  }
  const cleanData=sanitizeEventData(rawEv.type,rawEv.data,false);
  if(!cleanData){
   return {ok:false,reason:'invalid',message:'存在无法序列化的核心指令，无法保存。'};
  }
  prevStep=rawEv.step;
  events.push({
   step:rawEv.step,
   day:Number.isInteger(rawEv.day)&&rawEv.day>=1?rawEv.day:1,
   sequence:events.length,
   type:rawEv.type,
   data:cleanData
  });
  if(events.length>maxEvents){
   return {ok:false,reason:'bounds',message:`当前局指令数超过上限（${maxEvents} 条），请使用「导出世界纪年 JSON」归档。`};
  }
 }
 const level=Number.isInteger(t.level)&&t.level>=0&&t.level<stages.length?t.level:0;
 const day=Number.isInteger(t.day)&&t.day>=1?t.day:1;
 const savedAt=typeof options.savedAt==='string'&&ISO_RE.test(options.savedAt)?options.savedAt:new Date().toISOString();
 const stage=t.stageName??stages[level];
 const familyWorld=!!(t.family&&ERAS.includes(stage));
 const lineageWorld=familyWorld&&t.family?.lineage===true;
 const rawPopulation=familyWorld?t.population:t.count;
 const population=Number.isInteger(rawPopulation)&&rawPopulation>=0&&rawPopulation<=maxPop?rawPopulation:0;
 const save={
  format:SAVE_FORMAT,
  version:SAVE_VERSION,
  savedAt,
  seed,
  steps,
  dt:DT,
  day,
  population,
  level,
  stage,
  ...(familyWorld?{family:true,childrenIncluded:true}:{}),
  ...(lineageWorld?{lineage:true}:{}),
  events,
  checksum:''
 };
 save.checksum=computeChecksum(save);
 const json=JSON.stringify(save);
 const bytes=byteLen(json);
 if(bytes>maxBytes){
  return {ok:false,reason:'bounds',message:`存档体积超出上限（${Math.round(maxBytes/1024)} KB），请导出 JSON 归档。`};
 }
 return {ok:true,save,json,bytes,meta:extractMeta(save)};
}

export function parseSave(raw,options={}){
 const maxSteps=options.maxSteps??MAX_STEPS;
 const maxEvents=options.maxEvents??MAX_EVENTS;
 const maxBytes=options.maxBytes??MAX_BYTES;
 if(typeof raw!=='string'||!raw.length){
  return {ok:false,reason:'empty',message:'暂无本地存档。'};
 }
 if(byteLen(raw)>maxBytes){
  return {ok:false,reason:'bounds',message:'存档体积超出安全上限，已拒绝读取。'};
 }
 if(/"(?:__proto__|constructor|prototype)"\s*:/.test(raw)){
  return {ok:false,reason:'corrupt',message:'存档包含非法字段，已拒绝读取。'};
 }
 let data;
 try{
  data=JSON.parse(raw);
 }catch{
  return {ok:false,reason:'corrupt',message:'存档 JSON 已损坏，已拒绝读取。'};
 }
 if(!isPlainObject(data)){
  return {ok:false,reason:'corrupt',message:'存档结构无效，已拒绝读取。'};
 }
 for(const k of Object.keys(data)){
  if(!TOP_KEYS.has(k)||FORBIDDEN_KEYS.has(k)||SECRET_KEY_RE.test(k)){
   return {ok:false,reason:'corrupt',message:'存档包含未授权或隐私字段，已拒绝读取。'};
  }
 }
 if(data.format!==SAVE_FORMAT||data.version!==SAVE_VERSION){
  return {ok:false,reason:'corrupt',message:'存档格式或版本不兼容，已拒绝读取。'};
 }
 if(typeof data.savedAt!=='string'||!ISO_RE.test(data.savedAt)||!Number.isFinite(Date.parse(data.savedAt))){
  return {ok:false,reason:'corrupt',message:'存档时间无效，已拒绝读取。'};
 }
 if(!Number.isInteger(data.seed)||data.seed<0||data.seed>0xffffffff){
  return {ok:false,reason:'corrupt',message:'存档种子无效，已拒绝读取。'};
 }
 if(!Number.isInteger(data.steps)||data.steps<0||data.steps>maxSteps){
  return {ok:false,reason:'bounds',message:`存档步数超出允许范围（0-${maxSteps}），已拒绝读取。`};
 }
 if(typeof data.dt!=='number'||Math.abs(data.dt-DT)>1e-12){
  return {ok:false,reason:'corrupt',message:'存档模拟步长无效，已拒绝读取。'};
 }
 if(!Number.isInteger(data.day)||data.day<1){
  return {ok:false,reason:'corrupt',message:'存档天数无效，已拒绝读取。'};
 }
 if(!Number.isInteger(data.population)||data.population<0||data.population>maxPop){
  return {ok:false,reason:'corrupt',message:'存档人口数据无效，已拒绝读取。'};
 }
 if(!Number.isInteger(data.level)||data.level<0||data.level>=stages.length){
  return {ok:false,reason:'corrupt',message:'存档文明等级无效，已拒绝读取。'};
 }
 if(typeof data.stage!=='string'||!VALID_STAGES.has(data.stage)||(data.stage!==stages[data.level]&&data.stage!==ERAS[data.level])){
  return {ok:false,reason:'corrupt',message:'存档阶段信息不匹配，已拒绝读取。'};
 }
 if(hasOwn(data,'family')&&(data.family!==true||!ERAS.includes(data.stage))){
  return {ok:false,reason:'corrupt',message:'存档家族标记无效，已拒绝读取。'};
 }
 if(hasOwn(data,'childrenIncluded')&&(data.childrenIncluded!==true||data.family!==true)){
  return {ok:false,reason:'corrupt',message:'存档人口统计标记无效，已拒绝读取。'};
 }
 if(hasOwn(data,'lineage')&&(data.lineage!==true||data.family!==true||data.childrenIncluded!==true||!ERAS.includes(data.stage))){
  return {ok:false,reason:'corrupt',message:'存档传承标记无效，已拒绝读取。'};
 }
 if(typeof data.checksum!=='string'||!HEX16_RE.test(data.checksum)){
  return {ok:false,reason:'checksum',message:'存档校验码缺失或格式错误，已拒绝读取。'};
 }
 if(!Array.isArray(data.events)||data.events.length>maxEvents){
  return {ok:false,reason:'bounds',message:'存档命令列表无效或超出上限，已拒绝读取。'};
 }
 const events=[];
 let prevStep=0;
 const evKeys=new Set(['step','day','sequence','type','data']);
 for(let i=0;i<data.events.length;i++){
  const ev=data.events[i];
  if(!isPlainObject(ev))return {ok:false,reason:'corrupt',message:'存档命令项损坏，已拒绝读取。'};
  for(const k of Object.keys(ev)){
   if(!evKeys.has(k)||FORBIDDEN_KEYS.has(k)||SECRET_KEY_RE.test(k)){
    return {ok:false,reason:'corrupt',message:'存档命令包含非法字段，已拒绝读取。'};
   }
  }
  if(!Number.isInteger(ev.step)||ev.step<prevStep||ev.step>data.steps){
   return {ok:false,reason:'corrupt',message:'存档命令时序异常，已拒绝读取。'};
  }
  if(!Number.isInteger(ev.day)||ev.day<1){
   return {ok:false,reason:'corrupt',message:'存档命令日期异常，已拒绝读取。'};
  }
  if(ev.sequence!==i){
   return {ok:false,reason:'corrupt',message:'存档命令序号不连续，已拒绝读取。'};
  }
  if(typeof ev.type!=='string'||!CORE_TYPES.has(ev.type)){
   return {ok:false,reason:'corrupt',message:'存档包含不支持的命令类型，已拒绝读取。'};
  }
  const cleanData=sanitizeEventData(ev.type,ev.data,true);
  if(!cleanData){
   return {ok:false,reason:'corrupt',message:'存档命令参数无效或包含敏感字段，已拒绝读取。'};
  }
  prevStep=ev.step;
  events.push({step:ev.step,day:ev.day,sequence:i,type:ev.type,data:cleanData});
 }
 const save={
  format:SAVE_FORMAT,
  version:SAVE_VERSION,
  savedAt:data.savedAt,
  seed:data.seed>>>0,
  steps:data.steps,
  dt:DT,
  day:data.day,
  population:data.population,
  level:data.level,
  stage:data.stage,
  ...(data.family===true?{family:true}:{}),
  ...(data.childrenIncluded===true?{childrenIncluded:true}:{}),
  ...(data.lineage===true?{lineage:true}:{}),
  events,
  checksum:data.checksum
 };
 if(computeChecksum(save)!==save.checksum){
  return {ok:false,reason:'checksum',message:'存档校验失败（数据可能已损坏或被篡改），已拒绝读取。'};
 }
 return {ok:true,save,meta:extractMeta(save)};
}

function readRawMeta(storage){
 let raw;
 try{
  raw=storage.getItem(SAVE_KEY);
 }catch{
  return {available:false,exists:false,valid:false,reason:'unavailable',message:'无法访问本地存储，请检查浏览器隐私设置。'};
 }
 if(raw===null||raw===undefined){
  return {available:true,exists:false,valid:false,reason:'empty',message:'暂无本地存档。'};
 }
 const parsed=parseSave(raw);
 if(!parsed.ok){
  return {available:true,exists:true,valid:false,reason:parsed.reason,message:parsed.message};
 }
 return {available:true,exists:true,valid:true,meta:parsed.meta,save:parsed.save};
}

export function inspectSave(storage){
 const avail=checkStorage(storage);
 if(!avail.available){
  return {available:false,exists:false,valid:false,reason:avail.reason,message:avail.message};
 }
 const s=resolveStorage(storage);
 return readRawMeta(s);
}

export function saveWorld(t,study,options={}){
 if(options.trial){
  return {ok:false,reason:'trial',message:'试炼模式已禁用保存，不会覆盖主世界存档。'};
 }
 const avail=checkStorage(options.storage);
 if(!avail.available){
  return {ok:false,reason:avail.reason,message:avail.message};
 }
 const s=resolveStorage(options.storage);
 const current=readRawMeta(s);
 if(!current.available){
  return {ok:false,reason:current.reason,message:current.message};
 }
 if(current.exists&&!options.overwrite){
  return {
   ok:false,
   reason:'exists',
   existing:current.valid?current.meta:{valid:false,corrupt:true,message:current.message},
   message:'已有本地存档，需确认后再覆盖。'
  };
 }
 const built=buildSave(t,study,options);
 if(!built.ok)return built;
 try{
  s.setItem(SAVE_KEY,built.json);
 }catch(e){
  const isQuota=e&&(/quota/i.test(e.name||'')||/quota/i.test(e.message||''));
  return {
   ok:false,
   reason:isQuota?'quota':'unavailable',
   message:isQuota?'本地存储空间不足，无法写入存档。':'本地存储写入失败，请检查浏览器权限。'
  };
 }
 return {ok:true,meta:built.meta,bytes:built.bytes,replaced:current.exists};
}

export function clearSave(storage){
 const avail=checkStorage(storage);
 if(!avail.available)return {ok:false,reason:avail.reason,message:avail.message};
 try{
  resolveStorage(storage).removeItem(SAVE_KEY);
  return {ok:true};
 }catch{
  return {ok:false,reason:'unavailable',message:'无法清理本地存档。'};
 }
}

function* createReplayIterator(save,options={}){
 const batchSteps=Math.max(1,Math.min(240,Number.isInteger(options.batchSteps)?options.batchSteps:BATCH_STEPS));
 const maxSteps=options.maxSteps??MAX_STEPS;
 const maxEvents=options.maxEvents??MAX_EVENTS;
 const maxMs=options.maxMs??MAX_REPLAY_MS;
 const isCancelled=typeof options.isCancelled==='function'?options.isCancelled:()=>false;
 const started=nowMs();

 if(!save||save.format!==SAVE_FORMAT||save.steps>maxSteps||!Array.isArray(save.events)||save.events.length>maxEvents){
  return {ok:false,reason:'bounds',message:'存档参数超出重演边界，已拒绝读取。'};
 }
 if(hasOwn(save,'family')&&(save.family!==true||!ERAS.includes(save.stage))){
  return {ok:false,reason:'corrupt',message:'存档家族标记无效，已拒绝读取。'};
 }
 if(hasOwn(save,'childrenIncluded')&&(save.childrenIncluded!==true||save.family!==true)){
  return {ok:false,reason:'corrupt',message:'存档人口统计标记无效，已拒绝读取。'};
 }
 if(hasOwn(save,'lineage')&&(save.lineage!==true||save.family!==true||save.childrenIncluded!==true||!ERAS.includes(save.stage))){
  return {ok:false,reason:'corrupt',message:'存档传承标记无效，已拒绝读取。'};
 }
 if(computeChecksum(save)!==save.checksum){
  return {ok:false,reason:'checksum',message:'存档校验失败，已拒绝读取。'};
 }

 const isOrigins=ERAS.includes(save.stage);
 const mode=isOrigins?'origins':'classic';
 const withFamily=isOrigins&&save.family===true;
 const withLineage=withFamily&&save.lineage===true;
 const t=new Tribe(save.seed,mode,withFamily,withLineage);
 const study=createStudy(save.seed,mode,withFamily,withLineage);
 const fail=res=>{try{study.dispose?.()}catch{}return res};
 const commands=save.events;
 const total=save.steps;
 let next=0;

 for(let n=0;n<=total;n++){
  while(next<commands.length&&commands[next].step===n){
   const ev=commands[next++];
   if(enact(t,ev)===false)return fail({ok:false,reason:'invalid',message:'存档中的操作与当时世界不符，已停止加载。'});
   study.record(t,ev.type,ev.data);
  }
  if(n<total){
   t.tick(DT);
   study.step(t);
  }
  if(n<total&&n%batchSteps===batchSteps-1){
   if(isCancelled()){
    return fail({ok:false,reason:'cancelled',message:'已取消读取存档。'});
   }
   if(nowMs()-started>maxMs){
    return fail({ok:false,reason:'timeout',message:'存档重演耗时过长，已安全中止。'});
   }
   yield {
    done:false,
    step:n+1,
    total,
    day:t.day,
    targetDay:save.day,
    pct:Math.min(99,Math.round(((n+1)/Math.max(1,total))*100))
   };
  }
 }
 if(nowMs()-started>maxMs){
  return fail({ok:false,reason:'timeout',message:'存档重演耗时过长，已安全中止。'});
 }
 const expectedPopulation=save.childrenIncluded===true?t.population:t.count;
 if(t.day!==save.day||expectedPopulation!==save.population||t.level!==save.level||(t.family?.lineage===true)!==withLineage){
  return fail({ok:false,reason:'corrupt',message:'存档重演结果与记录不一致，已拒绝读取。'});
 }
 return {ok:true,t,study,meta:extractMeta(save),elapsedMs:Math.round(nowMs()-started)};
}

export function replaySaveSync(save,options={}){
 const it=createReplayIterator(save,options);
 let res;
 do{res=it.next();}while(!res.done);
 return res.value;
}

export async function replaySaveAsync(save,options={}){
 const it=createReplayIterator(save,options);
 const yieldFn=typeof options.yieldFn==='function'?options.yieldFn:()=>new Promise(r=>setTimeout(r,0));
 const onProgress=typeof options.onProgress==='function'?options.onProgress:null;
 let batches=0;
 let res;
 while(!(res=it.next()).done){
  batches++;
  if(onProgress)onProgress(res.value);
  await yieldFn(res.value);
 }
 if(res.value.ok&&onProgress){
  onProgress({done:true,step:save.steps,total:save.steps,day:res.value.t.day,targetDay:save.day,pct:100});
 }
 return {...res.value,batches};
}

export async function loadWorld(options={}){
 if(options.trial){
  return {ok:false,reason:'trial',message:'试炼模式不使用主世界存档。'};
 }
 const info=inspectSave(options.storage);
 if(!info.available||!info.exists||!info.valid){
  return {ok:false,reason:info.reason,message:info.message};
 }
 return replaySaveAsync(info.save,options);
}
