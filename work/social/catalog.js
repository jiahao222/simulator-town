import {dialogueOps,dialogueTests} from './dialogue.js'
import {memoryOps,memoryTests,memoryFields,memoryBlocks,memoryActivities} from './memory.js'
// Small verbs have explicit signatures. A complete occupation or institution is
// never an opcode. Durations are seconds on the simulation clock (6 per day).
export const operations={
 ...memoryOps,...dialogueOps,
 approach:['site'], invite:['topic'], wait:['seconds'], observe:['field'], inspect:['tag','tag'], reflect:['skill'], recall:['self|other'],
 remember:['who','tag'], say:['message'], listen:[], ask:['question'], answer:[],
 feel:['who','emotion','points'], ease:['who','need','points'], relate:['who','relation','points'],
 give:['who','stock','quantity'], promise:['tag'], fulfill:['tag'], practice:['skill','points'],
 teach:['skill','points'], compare:['field'], try:['hypothesis'], check:['skill','difficulty'], signal:['tag'], vote:['tag'],
 seek:['question'], insight:['hypothesis'], cooperate:['skill','seconds'], support:['who','skill','seconds'], believe:['points']
}
export const groups={
 care:'照料',subsistence:'生活',labor:'协作',exchange:'互惠',bond:'亲友',play:'娱乐',
 culture:'传承',ritual:'信仰',order:'议事',tension:'冲突与修复',safety:'安全',explore:'探索'
}
export const fields=[...memoryFields,'粮食','木材','饮水','泉量','火塘','敌情','天气','情绪','生活','信任','信仰','疲劳','同伴情绪','关系','记忆']
export const needs=['fatigue','fun','company','practice']
export const emotions=['joy','anger','fear','grief','hope','calm']
export const predicates=[...memoryTests,...dialogueTests,'有粮','有水','有柴','有火','有险','缺食','紧张','低落','信任','亲近','有约','对方有约','有疑','曾见','同伴低落','通过','愿意','有余']
export const clips=['Idle','Rest','Chat','Chop','Work','Dance','Salute','Shelter','Draw','Bless','Flinch']
const S='self',P='other'
const emotion=(tag,n,who=S)=>['feel',who,tag,n]
const ease=(key,n,who=S)=>['ease',who,key,n]
const edge=(tag,n,who=S)=>['relate',who,tag,n]
const see=x=>['observe',x],probe=x=>['compare',x],memo=(x,w=S)=>['remember',w,x]
const ask=x=>['ask',x],say=x=>['say',x],attempt=x=>['try',x],flag=x=>['signal',x]
const pledge=x=>['promise',x],give=(key,n,w=P)=>['give',w,key,n]
const train=(j,n=.24)=>['practice',j,n],teach=j=>['teach',j,.42],aid=(j,w=P)=>['support',w,j,3]
const call=x=>['call',x],iff=(guard,yes,no=[])=>['if',guard,yes,no]
const joy=n=>emotion('joy',n),peace=n=>emotion('calm',n),trust=n=>edge('信任',n,P)
const together=[ease('company',36),ease('company',28,P)]
export const fragments={
 ...memoryBlocks,
 问候:[say('平安归来'),['listen'],...together],
 问答:[['answer'],['listen'],...together],
 慰问:[ask('今日可好'),call('问答'),emotion('grief',-8,P),trust(3)],
 共乐:[ease('fun',44),ease('fun',40,P),joy(7),emotion('joy',7,P),...together],
 沉静:[ease('fatigue',26),peace(6),emotion('anger',-4)],
 合作:[trust(2),edge('信任',2),...together],
 复盘:[['recall',S],probe('记忆'),ease('practice',24)],
 互谅:[emotion('anger',-12),emotion('anger',-9,P),edge('怨恨',-6),trust(3)],
 防备:[see('敌情'),iff('有险',[flag('警戒'),emotion('fear',4)],[peace(5)])],
 节用:[probe('粮食'),iff('缺食',[['vote','节粮'],memo('食物不足')],[peace(3)])],
 敬畏:[see('信仰'),['recall',S],iff('有疑',[memo('神意未明')],[['believe',1],peace(4)])],
 重拾:[ease('practice',32),emotion('hope',4)]
}
// A zero-length guard list is always eligible. 'pair' requires two available
// people, a rendezvous and a separate answer by the recipient before effects.
export const activities=[]
function section(group,drive){
 return (id,clip,time,guard,...body)=>{
   const tests=guard.split(' ').filter(Boolean)
   const pair=tests.includes('pair')
   activities.push({id,group,drive,clip,time,pair,requires:tests.filter(g=>g!=='pair'),body})
 }
}
const a=section('care','company')
a('探望','Chat',1.1,'pair 同伴低落',call('慰问'),memo('有人惦记',P))
a('守夜陪伴','Rest',1.65,'pair',call('慰问'),ease('fatigue',42,P),emotion('fear',-7,P))
a('分水照料','Chat',1.2,'pair 有水',give('water',1),emotion('grief',-6,P),trust(5))
a('分食照料','Chat',1.05,'pair 有余',give('food',.12),call('慰问'))
a('替工','Work',1.5,'pair',aid(0),ease('fatigue',30,P),call('合作'))
a('安抚惊惧','Chat',1.3,'pair 有险',say('我陪你守着'),emotion('fear',-15,P),call('合作'))
a('轮换照看','Chat',1.3,'pair',pledge('照看'),call('问候'),ease('fatigue',16,P))
a('履约照看','Rest',1.5,'pair 有约',['fulfill','照看'],call('慰问'),ease('fatigue',36,P))

const b=section('subsistence','fatigue')
b('休息','Rest',1.7,'',ease('fatigue',43),call('沉静'))
b('围火取暖','Rest',1.42,'有火',see('火塘'),call('沉静'),emotion('fear',-3))
b('饮水','Rest',.95,'有水',give('water',1,S),ease('fatigue',16),memo('饮过清水'))
b('进食','Rest',1.05,'有粮',give('food',.08,S),ease('fatigue',18),peace(4))
b('避风歇脚','Shelter',1.36,'',see('天气'),call('沉静'),memo('记下风向'))
b('清点口粮','Idle',.85,'',call('节用'),ease('fatigue',11))
b('结伴歇息','Rest',1.4,'pair',call('沉静'),ease('fatigue',24,P),call('问候'))
b('调匀呼吸','Idle',.91,'紧张',emotion('fear',-11),emotion('anger',-6),ease('fatigue',14))

const c=section('labor','practice')
c('练习','Chop',1.45,'',train(1,.36),call('重拾'))
c('结伴拾枝','Chop',1.5,'pair',aid(1),aid(1,S),call('合作'))
c('分工采集','Chat',1.1,'pair',ask('各往一侧可好'),call('问答'),aid(0),aid(0,S))
c('协助编制','Work',1.58,'pair',aid(2),train(2),call('合作'))
c('检查木料','Work',1.2,'有柴',see('木材'),['inspect','木材','硬度'],probe('木材'),train(2),ease('practice',28))
c('调换劳作','Chat',1.1,'pair 信任',pledge('换工'),aid(1,S),aid(2),call('合作'))
c('采集演练','Work',1.05,'',['inspect','植物','待测'],train(0,.3),see('粮食'),call('重拾'))
c('复查工具','Work',1.2,'',['inspect','实物','待测'],call('复盘'),aid(2,S),memo('记住磨损处'))

const d=section('exchange','company')
d('分享食物','Chat',1.14,'pair 有余',give('food',.14),trust(4),call('问候'))
d('递水','Chat',1.05,'pair 有水',give('water',1),edge('感激',5,P),call('合作'))
d('许诺回报','Chat',.93,'pair',pledge('回礼'),say('下次由我带来'),trust(1))
d('回礼','Chat',1.1,'pair 有约 有余',give('food',.1),['fulfill','回礼'],trust(5))
d('商量借用','Chat',1.26,'pair',ask('用罢便归还如何'),call('问答'),pledge('归还'))
d('交换消息','Chat',1.21,'pair',call('互授'),see('天气'),ask('路上有何见闻'),call('问答'),edge('往来',3))
d('请求帮工','Chat',1.15,'pair',ask('可否搭把手'),call('问答'),aid(1,S),pledge('换工'))
d('偿还帮工','Work',1.58,'pair 有约',['fulfill','换工'],aid(2),call('合作'))

const e=section('bond','company')
e('交谈','Chat',1.82,'pair',call('问候'),ask('最近过得如何'),call('问答'),edge('亲近',3),trust(2))
e('问候近邻','Salute',.87,'pair',call('问候'),edge('亲近',2,P))
e('结识新伴','Chat',1.46,'pair',say('我来自这片营地'),call('问答'),edge('相识',1),edge('相识',1,P))
e('重述往事','Chat',1.6,'pair 曾见',['recall',S],call('问候'),memo('共同往事',P),edge('亲近',4))
e('倾听烦恼','Chat',1.53,'pair 同伴低落',call('慰问'),emotion('anger',-9,P),edge('亲近',4,P))
e('约定重聚','Salute',.94,'pair 亲近',pledge('再会'),emotion('hope',5),call('问候'))
e('相互鼓励','Chat',1.16,'pair',say('一起再试一次'),emotion('hope',8),emotion('hope',8,P),call('合作'))
e('独自怀想','Rest',1.38,'曾见',['recall',S],emotion('grief',-5),ease('company',16),peace(4))

const f=section('play','fun')
f('舞蹈','Dance',1.98,'',ease('fun',65),joy(10),emotion('anger',-4))
f('双人踏舞','Dance',1.93,'pair',call('共乐'),edge('亲近',3))
f('模仿鸟鸣','Chat',1.17,'pair',say('听听这声鸟鸣'),call('共乐'),train(3,.08))
f('接唱','Dance',1.8,'pair',ask('下一句怎么唱'),call('问答'),call('共乐'))
f('讲趣事','Chat',1.48,'pair',say('说件有趣的事'),call('共乐'),memo('笑谈',P))
f('敲击节拍','Work',1.33,'',train(3,.16),ease('fun',45),joy(5))
f('望天消遣','Idle',1.28,'',see('天气'),ease('fun',30),call('沉静'))
f('猜石游戏','Chat',1.29,'pair',ask('石子在哪只手'),call('共乐'),edge('往来',2,P))

const g=section('culture','practice')
g('传授采集','Chat',1.66,'pair',teach(0),iff(['can','relay','other',0],[['select',0],['relay','other']]),call('合作'))
g('传授拾枝','Chop',1.76,'pair',teach(1),iff(['can','relay','other',1],[['select',1],['relay','other']]),call('合作'))
g('传授手作','Work',1.85,'pair',teach(2),iff(['can','relay','other',2],[['select',2],['relay','other']]),call('合作'))
g('传授仪式','Salute',1.66,'pair',teach(3),iff(['can','relay','other',3],[['select',3],['relay','other']]),call('合作'))
g('请教工艺','Chat',1.39,'pair',ask('怎样才能更牢固'),call('问答'),call('复盘'))
g('温习旧事','Rest',1.21,'曾见',call('复盘'),memo('温故'),peace(3))
g('传唱旧歌','Dance',1.65,'pair',train(3),memo('记住旧歌',P),call('共乐'))
g('观察同伴','Idle',.93,'pair',see('同伴情绪'),call('复盘'),edge('熟悉',2))

const h=section('ritual','company')
h('默祷','Salute',1.33,'',call('敬畏'),ease('company',12))
h('质疑神意','Chat',1.35,'pair 有疑',ask('为何祈愿未应'),call('问答'),['vote','缓祭'],['believe',-1])
h('讨论祭品','Chat',1.45,'pair',call('节用'),ask('应当留下什么'),call('问答'),iff('缺食',[['vote','留粮']],[['vote','奉献']]))
h('敬谢','Salute',1.2,'愿意',say('谢过眷顾'),['believe',1],emotion('hope',5))
h('暂缓献礼','Rest',.95,'缺食',['vote','缓祭'],memo('先照顾活人'),peace(3))
h('围火吟唱','Dance',1.86,'pair 有火',call('敬畏'),call('共乐'),train(3,.12))
h('反思遭遇','Idle',1.22,'曾见',call('复盘'),iff('低落',[['believe',-1]],[emotion('hope',4)]))
h('商议祈愿','Chat',1.25,'pair',ask('该祈求什么'),call('问答'),call('敬畏'),['vote','祈愿'])

const i=section('order','company')
i('商量分粮','Chat',1.24,'pair',call('节用'),ask('怎样才算公平'),call('问答'),['vote','均分'])
i('陈述不满','Chat',1.23,'pair 低落',say('近来分得太少'),['vote','重议'],emotion('anger',-4))
i('核对承诺','Chat',1.22,'pair 有约',probe('关系'),call('问答'),memo('记得约定'))
i('约定守望','Salute',1.14,'pair',pledge('守望'),call('合作'),['vote','轮守'])
i('听取异议','Chat',1.56,'pair',['listen'],call('问答'),emotion('anger',-5,P),trust(3))
i('议定休整','Rest',1.32,'pair',see('疲劳'),['vote','休整'],call('沉静'),call('问候'))
i('讨论迁居','Chat',1.46,'pair',probe('生活'),['vote','迁居'],ask('别处是否好过些'),call('问答'))
i('复述公约','Chat',1.19,'pair',['recall',S],say('大家还记得约定吗'),memo('听过公约',P),trust(1))

const j=section('tension','company')
j('争执','Chat',1.34,'pair 紧张',say('我不同意'),edge('怨恨',5,P),emotion('anger',9,P),edge('信任',-4),ease('company',12))
j('道歉','Salute',1.15,'pair',say('方才是我不对'),call('互谅'),memo('有人致歉',P))
j('调解','Chat',1.6,'pair 同伴低落',call('慰问'),call('互谅'))
j('拒绝要求','Chat',.89,'pair 紧张',say('这次我不答应'),edge('信任',-2,P),emotion('anger',-3))
j('避开冲突','Rest',1.28,'紧张',call('沉静'),emotion('anger',-8),memo('暂避争执'))
j('质问失约','Chat',1.17,'pair 对方有约',ask('先前的承诺呢'),edge('怨恨',3),call('问答'))
j('寻求和解','Chat',1.3,'pair',ask('能否放下旧怨'),call('问答'),call('互谅'))
j('表达委屈','Chat',1.24,'pair 低落',say('我觉得不公平'),memo('听见委屈',P),emotion('grief',-6),edge('熟悉',1))

const k=section('safety','fatigue')
k('察看火塘','Idle',.85,'',see('火塘'),iff('有火',[peace(3)],[flag('火灭')]))
k('轮流守望','Idle',1.42,'pair',call('防备'),call('合作'),aid(1))
k('发出警示','Chat',.86,'有险',flag('警戒'),say('当心来敌'),memo('发出警示'))
k('结伴避险','Shelter',1.23,'pair 有险',call('防备'),call('互谅'),emotion('fear',-9,P))
k('寻找遮蔽','Shelter',1.05,'',see('天气'),peace(4),ease('fatigue',18))
k('确认平安','Chat',1.21,'pair',ask('大家都还好吗'),call('问答'),emotion('fear',-7,P))
k('巡视水源','Idle',1.12,'',see('泉量'),probe('饮水'),memo('记下水位'))
k('提醒节水','Chat',1.11,'pair',probe('饮水'),say('记得留下饮水'),['vote','留水'],call('合作'))

const l=section('explore','practice')
l('试验浮沉','Work',1.68,'有柴',see('木材'),see('泉量'),attempt('木材浮沉'),call('重拾'))
l('观察水位','Idle',1.07,'',see('泉量'),probe('泉量'),call('重拾'))
l('探问去路','Chat',1.29,'pair',ask('哪条路较稳妥'),call('问答'),memo('听到路线'))
l('检查断枝','Work',1.34,'有柴',see('木材'),attempt('枝条韧性'),train(1),call('复盘'))
l('试作绳结','Work',1.55,'',attempt('绳结牢固性'),['check',2,12],iff('通过',[memo('绳结受力未散')],[memo('绳结松脱')]),train(2),call('重拾'))
l('比较旧法','Idle',1.1,'曾见',probe('记忆'),attempt('改进旧法'),call('复盘'))
l('记录天色','Idle',1.09,'',see('天气'),memo('天色变化'),ease('practice',21))
l('分享发现','Chat',1.58,'pair 曾见',call('互授'),['recall',S],say('我想试一种办法'),call('问答'),call('重拾'))
for(const row of memoryActivities)g(...row)
