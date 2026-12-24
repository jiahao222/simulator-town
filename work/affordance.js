// 道具图纸能力解析：无 import 纯 JS。能力仅由结构实证推导，不采信声明；汉字限与后端 _CJK 一致。
// 与后端 _CJK 对齐：仅 U+3400–4DBF、U+4E00–9FFF 两个汉字区。
const HAN = /^[\u3400-\u4dbf\u4e00-\u9fff]+$/;
const isHan=(s,min,max)=>typeof s==='string'&&Array.from(s).length>=min&&Array.from(s).length<=max&&HAN.test(s);
const MATERIALS=['wood','bark','reed','hide'],HANDLES=['loop','strap','none'],SEALS=['resin','stitch','open']
const FIELDS=['name','material','profile','handle','seal','tags']
const WIDE_MOUTH_MIN=7,NARROW_BELLY_MAX=6

export const GOODS={
 water:{name:'水',tags:['液体','可运输'],requires:['容器','便携','防漏']},
 berries:{name:'野莓',tags:['固体','易碎','可运输'],requires:['容器','便携']},
 herbs:{name:'草药',tags:['植物','可运输'],requires:['容器','便携']},
 wood:{name:'枯枝',tags:['长材','可运输'],requires:['容器','便携','宽口']},
}

const intIn=(v,lo,hi)=>typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi

export function normalizeDesign(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 if(Object.keys(raw).length!==FIELDS.length||!FIELDS.every(f=>Object.hasOwn(raw,f)))return null
 const {name,material,profile,handle,seal,tags}=raw
 if(!isHan(name,2,12)||!MATERIALS.includes(material))return null
 if(!Array.isArray(profile)||profile.length!==4)return null
 if(!intIn(profile[0],3,12)||!intIn(profile[1],3,12)||!intIn(profile[2],3,12)||!intIn(profile[3],5,16))return null
 if(!HANDLES.includes(handle)||!SEALS.includes(seal))return null
 if(!Array.isArray(tags)||tags.length<2||tags.length>6||!tags.every(t=>isHan(t,1,6)))return null
 if(new Set(tags).size!==tags.length)return null
 return {name,material,profile:[...profile],handle,seal,tags:[...tags]}
}

// 物性唯一推导：profile 已校验为有底有腹有高的立体型，任何材料都能盛装
const derive=d=>{
 const leakproof=d.seal==='resin'||d.material==='wood'||(d.material==='hide'&&d.seal==='stitch')
 return {容器:true,便携:d.handle!=='none'||d.profile[1]<=NARROW_BELLY_MAX,防漏:leakproof,宽口:d.profile[2]>=WIDE_MOUTH_MIN,透气:!leakproof}
}

export function evaluateDesign(design){
 const d=design
 if(!d||typeof d!=='object'||!Array.isArray(d.profile)||!Array.isArray(d.tags))
  return {tags:[],rejected:[],capacity:1,targets:[]}
 const facts=derive(d),tags=[],rejected=[]
 // 声明顺序保留：已知词须有实证，否则拒绝；自创词无附加效果
 for(const t of d.tags){
  if(!Object.hasOwn(facts,t)||facts[t]){ if(!tags.includes(t))tags.push(t) } else rejected.push(t)
 }
 // 结构自动补全未被声明（或无能力声明）的核心能力
 for(const [k,v] of Object.entries(facts))if(v&&!tags.includes(k))tags.push(k)
 // 容量按尺寸估算 1..4：(底+腹+口)×高，最小 45 最大 576
 const [bottom,belly,mouth,height]=d.profile,score=(bottom+belly+mouth)*height
 const capacity=score<180?1:score<300?2:score<430?3:4
 const targets=Object.keys(GOODS).filter(k=>canCarry(tags,k))
 return {tags,rejected,capacity,targets}
}

export function canCarry(tags,good){
 if(!Array.isArray(tags)||typeof good!=='string'||!Object.hasOwn(GOODS,good))return false
 return GOODS[good].requires.every(r=>tags.some(t=>t===r))
}
