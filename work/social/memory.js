// Declarative interface for information. Commands can name an existing fact,
// never provide its payload, set another person's permissions or set a timer.
export const memoryOps={
 select:['subject'],scope:['audience'],review:[],relay:['recipient'],request:['source','subject'],
 imprint:['fact'],fade:['fact'],depart:['destination']
}
export const memoryPublic=['select','scope','review','relay','request']
export const memoryReserved=['imprint','fade','depart']
export const audiences=['自留','亲属','同族','公开']
export const recipients=['other','child','visitor']
export const memoryTests=['有心得','将遗忘','已守密','可传同伴','同伴可教','可传子女','可传访客','访客可教','有访客','独传']
export const memoryTypes={
 subject:x=>Number.isInteger(x)&&x>=0&&x<=3||typeof x==='string'&&/^[\u3400-\u9fffA-Za-z0-9·-]{1,18}$/.test(x),
 audience:x=>audiences.includes(x),recipient:x=>recipients.includes(x),source:x=>x==='other'||x==='visitor'
}
export const memoryFields=['掌握条数','最短余日','守密条数','亲授次数']
export const memoryBlocks={
 互授:[['if','可传同伴',[['select','可传同伴'],['relay','other']],[]],['if','同伴可教',[['request','other','最近']],[]]],
 口传:[['select','可传子女'],['relay','child']],
 复习:[['select','最旧'],['review']]
}
export const memoryActivities=[
 ['温习手艺','Rest',1.3,'将遗忘',['call','复习']],
 ['教孩子做活','Work',1.8,'可传子女',['call','口传']],
 ['示范诀窍','Work',1.55,'pair 可传同伴',['select','可传同伴'],['relay','other']],
 ['请教旧法','Chat',1.34,'pair 同伴可教',['ask','你上回试得如何'],['request','other','最近']],
 ['只传家人','Idle',.98,'有心得',['select','最近'],['scope','亲属']],
 ['暂时守密','Idle',.92,'有心得',['select','最近'],['scope','自留']],
 ['传给族人','Chat',1.04,'已守密',['select','保密中'],['scope','同族']],
 ['公开心得','Salute',1.1,'有心得',['select','最近'],['scope','公开']],
 ['向来客示范','Work',1.6,'可传访客',['select','可传访客'],['relay','visitor']],
 ['请来客指点','Chat',1.35,'访客可教',['request','visitor','最近']]
]
