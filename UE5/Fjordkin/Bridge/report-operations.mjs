import {writeFileSync} from 'node:fs'
import {socialLibrary as social,algebra} from './world.mjs'
import {rules} from './rules.mjs'
import {recipes} from './affordances.mjs'
import {MATERIALS,ELEMENT_LABELS} from '../../../work/elements.js'
const domains=[
 ['个人与社会',Object.keys(social.operations),'含知识与研习，模型可直提的子集见 social.publicOps。'],
 ['移动、搬运与制作',Object.keys(rules.actions),'含图纸执行用的 6 条操作，按名字去重。'],
 ['环境作用',['slow','loss','demand'],'按已有征兆影响劳动、移动、存量和需求。'],
 ['神迹与场景效果',[...new Set(Object.values(rules.powers).flatMap(x=>x.ops||[]))],'由神迹展开，由世界结算。'],
 ['材料接触与转化',Object.keys(algebra.matter.operators),'contact 是实物接触。convert 与 mark 可作为图纸内的反应程序。']
].map(([domain,ops,note])=>({domain,count:ops.length,ops,note}))
const direct=new Set(domains.flatMap(x=>x.ops))
const plans=[...new Set(Object.values(rules.scopes).flat())]
const hooks=rules.effects.bind
const glossary={scope:'统计已登记的社会操作、任务步骤、环境作用、神迹效果和材料操作。同名只算一次。保留各自的执行器与权限。未把所有游戏内部函数、界面词、标签、数值、预设活动和叠加条件算入。',
 count:direct.size,domains,model:{count:plans.length,plans,topics:rules.scopes},customs:{count:hooks.length,hooks},social,
 materials:{elements:ELEMENT_LABELS,materials:MATERIALS,states:['wetness','heat','fuel','integrity','burning'],algebra},
 actions:rules.actions,effects:rules.effects,powers:rules.powers,
 interaction:{description:'手柄和界面交互的描述，文字动词并不都能作为 NPC 指令单独调用。',recipes},
 gaps:['家族生育与死亡、战争、部分建筑成长和治理仍有系统专用逻辑。','物品接触量按批或件记录。旧建筑元素和新物品反应共用部分材质参数，各自维护状态。','新的反应程序可扩展属性和标签。全新的底层物理能力需要增加执行逻辑。']}
writeFileSync(new URL('../../../outputs/Fjordkin-Operations.json',import.meta.url),JSON.stringify(glossary,null,2)+'\n')
console.log(glossary.count,plans.length,hooks.length,recipes.length)
