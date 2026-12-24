// Persistent order shared with the two controller menus. Append-only IDs.
export const events=[
 '提议回应','互助履约','争执和解','分工议事',
 '气候灾害','伤病照料','敌袭防御','避险迁移',
 '营建工程','工具材料','科研试作','造船航行',
 '食物饮水','采集搬运','储藏分配','聚落发展',
 '饮食休息','情绪性格','交友亲密','娱乐舞蹈',
 '家庭生育','抚育教育','传授记忆','来访交流',
 '祭品献祭','祈愿信念','质疑抗拒','神谕神迹',
 '习俗规则','交换借还','氏族关系','信任声望'
]
const scopes=['negotiation','major','construction','camp','personal','knowledge','faith','customs']
export const categoryOf=index=>scopes[index>>2]
const membership=[
 [],['替工','许诺回报','回礼','核对承诺','请求帮工','偿还帮工','履约照看'],
 [],['约定守望','议定休整','调换劳作','听取异议','分工采集'],
 ['记录天色','观察水位'],['轮换照看','分水照料','分食照料','探望','守夜陪伴'],
 ['轮流守望','发出警示','结伴避险'],['讨论迁居','寻找遮蔽','确认平安'],
 ['察看火塘'],['检查木料','复查工具','检查断枝','协助编制'],['练习','试作绳结','比较旧法'],['试验浮沉','探问去路'],
 ['巡视水源','提醒节水','分享食物','递水'],['结伴拾枝','采集演练'],['商量分粮','清点口粮'],[],
 [],['安抚惊惧','独自怀想','倾听烦恼','相互鼓励','调匀呼吸'],[],[],
 ['只传家人'],['教孩子做活'],['分享发现'],['向来客示范','请来客指点'],
 ['讨论祭品','暂缓献礼'],[],['质疑神意'],['反思遭遇','敬谢'],
 ['复述公约'],[],['传给族人','公开心得'],['陈述不满','表达委屈','暂时守密']
]
const byActivity=new Map(membership.flatMap((list,i)=>list.map(s=>[s,i])))
const defaults={care:5,subsistence:16,labor:13,exchange:29,bond:18,play:19,culture:22,ritual:25,order:3,tension:2,safety:7,explore:10}
export const activityEvent=a=>byActivity.get(a.id)??defaults[a.group]??18
export const researchEvent=t=>/跨海|大海|远洋|渡海|造船|渡河|航行|远航|过河|木筏|舟|船/.test(t.knowledge.directive?.text||'')?11:10
export function topicEvent(t,topic,mode){
 switch(topic){
  case 'person':return 18
  case 'custom':return 28
  case 'event':return 4
  case 'invention':return 9
  case 'faith':return 24
  case 'camp':return mode==='research'?researchEvent(t):t.knowledge.event?15:t.food<t.count*.5?12:13
  default:return 18
 }
}
export const pivotal=new Set([0,4,5,6,7,8,9,10,11,20,24,27,30])
