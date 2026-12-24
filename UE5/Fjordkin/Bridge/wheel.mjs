import {costs} from './world.mjs'
// [caption, detail, verb, id]. Each client maps page, aim and globe to its own input devices.
export function wheel(t,h,ai){
 const power=(kind,name)=>[name,h.divinity.powers[kind].hint,['bloom','gale'].includes(kind)?'aim':'power',kind]
 const idea=(title,detail,id)=>[title,detail,'idea',id]
 const cost=index=>t.unlocked(index)?costs[index]+' 神力':'需神阶 '+(index+1)
 const available=!ai.enabled?'未配置':'已请求 '+ai.used+' 次'
 return [
  [['降雨',h.freeRain?'首次免费':h.rainReady?'5 神力':'未解锁','aim','rain'],
   ['雷击',h.freeBolt?'首次免费':h.boltReady?'9 神力':'未解锁','aim','bolt'],
   ['祝福',h.freeGrace?'首次免费':'按人数','aim','ring'],['取水','两次','water',''],
   ['威能','更多','page','1'],['接受',h.offer?'供品':'无供品','accept',''],
   ['归还',h.offer?'供品':'无供品','return',''],['查看','星球','globe','']],
  [power('kindle','点火'),power('bloom','丰收'),power('gale','顺风'),power('ward','庇护'),
   ['商议',available,'page','2'],['营建',cost(1),'power','craft'],['召集',cost(2),'power','summon'],['返回','神迹','page','0']],
  [idea('个人','所选族人','person'),idea('营地','协作','camp'),idea('发明','设计器具','invention'),
   idea('信仰','准备供品','faith'),idea('习俗','新约定','custom'),idea('环境','推演变化','event'),
   idea('看情况',available,'auto'),['返回','威能','page','1']]
 ]
}

