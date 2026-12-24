import waterOath from './waterOath.json'
import {issueNeed,issueAction,actionLabel} from './actions.js'
import {npcId} from './npcIntent.js'
import {installFieldWatch} from './fieldPage.js'
import {FACTIONS} from './factions.js'
import {installSociety} from './societyUi.js'
import {conditions} from './society.js'
import {activePowers} from './altarPages.js'
import {installAltar} from './altarUi.js'
import {selectLineage,selectFamily,familyAction} from './familyPage.js'
import {setupTrial} from './trial.js'
import {createStudy} from './study.js';
import {council} from './council.js';
import {chime,audioActive,toggleAudio} from './music.js';
import {Tribe,stages,upgrades,effects,costs,gifts,bonus,personName,jobs,sites,maxPop,rites,powers} from './sim.js';
import {attachWar} from './warhud.js'
import {createView} from './view.js';
import {createCommands} from './commandCenter.js'
import {createTimeFlow} from './timeFlow.js'
import {installTimeUI} from './timeUi.js'
import {attach,hover} from './panels.js';
import {MAX_STEPS,isSaveFlag,buildLoadUrl,cleanReloadUrl,formatSavedDate,inspectSave,saveWorld,replaySaveAsync} from './savegame.js';
const $=s=>document.querySelector(s),text=(s,x)=>{const el=$(s);if(el&&el.textContent!==String(x))el.textContent=x}
const paths={
 star:'M12 1L15 9L22 12L15 15L12 23L9 15L2 12L9 9Z M12 7V17 M7 12H17',
 sun:'M12 2V4M19 5L17.5 6.5M22 12H20M19 19L17.5 17.5M12 22V20M5 19L6.5 17.5M2 12H4M5 5L6.5 6.5 M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12',
 grain:'M4 21L18 7M8 17C4 16 3 12 4 9Q9 11 8 17ZM12 13Q7 11 9 5Q14 7 12 13ZM16 9Q15 3 21 2Q22 8 16 9ZM8 17Q13 16 16 20Q11 22 8 17ZM12 13Q18 11 20 15Q15 17 12 13Z',
 wood:'M12 2L5 10H8L3 16H10V21H14V16H21L16 10H19Z M12 10V16',
 people:'M13 8A4 4 0 1 1 5 8A4 4 0 0 1 13 8ZM2 21V19A7 5 0 0 1 16 19V21M16 5Q22 8 16 12M18 15Q23 16 22 20',
 tool:'M13 4L17 2L22 7L19 10L17 8L7 21L3 17L15 6L13 4ZM5 4L20 20M2 7L7 2M17 21L21 17',
 rain:'M6 14A4 4 0 0 1 6 6Q10 -1 16 6A4.5 4.5 0 1 1 18 14ZM8 17L6 21M13 17L11 21M18 17L16 21',
 bowl:'M2 12H22Q20 19 12 19Q4 19 2 12ZM8 22H16M12 1L13.5 5L17 6L13.5 7.5L12 11L10.5 7.5L7 6L10.5 5Z',
 globe:'M22 12A10 10 0 1 1 2 12A10 10 0 0 1 22 12ZM2 12H22M12 2Q3 12 12 22Q21 12 12 2Z',
 target:'M19 12A7 7 0 1 1 5 12A7 7 0 0 1 19 12ZM12 2V7M12 17V22M2 12H7M17 12H22M11 12H13',
 mind:'M4 7L12 2L20 7V17L12 22L4 17ZM4 7L12 12L20 7M12 12V22M12 2V7',
 all:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15M15 12A3 3 0 1 1 9 12A3 3 0 0 1 15 12Z',
 scroll:'M5 18V4Q5 2 7 2H20Q22 2 22 6H18V19Q18 22 15 22H5Q2 22 2 18H14Q14 22 16 22M18 6V3M9 8H14M9 13H14',
 pause:'M7 5V19M17 5V19',play:'M6 4L19 12L6 20Z',help:'M8 8A4 4 0 1 1 13 12Q12 12 12 15M12 19V20',
 close:'M6 6L18 18M6 18L18 6',plus:'M4 12H20M12 4V20',minus:'M4 12H20',next:'M9 5L16 12L9 19',
 eye:'M2 12Q12 3 22 12Q12 21 2 12ZM15.2 12A3.2 3.2 0 1 1 8.8 12A3.2 3.2 0 1 1 15.2 12Z'
}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const fixedSeed=new URLSearchParams(location.search).get('seed');
const trial=location.hash==='#trial',forge=['#forge','#tower','#giant'].includes(location.hash),wantsLoad=!trial&&!forge&&isSaveFlag(location.search),dialog=$('#dialog');
const startMode=trial||forge||['#hut','#wonder','#altar'].includes(location.hash)?'classic':'origins'
const lineageHash=['#lineage','#basket','#water','#commons','#oath'].includes(location.hash)
const seed=fixedSeed!==null&&/^\d{1,10}$/.test(fixedSeed)?Number(fixedSeed)>>>0:
 startMode==='origins'&&!lineageHash?Math.floor(Math.random()*4294967296):763
function firstLineageHeir(t){
 const people=Array.isArray(t?.people)?t.people:[],children=Array.isArray(t?.family?.children)?t.family.children:[]
 const archive=Array.isArray(t?.family?.archive)?t.family.archive:[]
 for(let i=archive.length-1;i>=0;i--){
  const id=archive[i]?.heirId
  if(id==null)continue
  const adult=people.find(p=>p?.life?.id===id)
  if(adult)return {life:adult.life,i:adult.i}
  const child=children.find(c=>c?.id===id)
  if(child)return {life:child}
 }
 return null
}
function boot(t,study,bootInfo=null){
 const selected=new Set();
 if(t.field&&!bootInfo?.loadedMeta)issueAction(t,study,{goal:'settle',source:'world'})
 const addLine=t.log.bind(t)
 t.log=msg=>{addLine(msg);study.record(t,'chronicle',{text:msg,at:t.time})}
 let speed=1,toastTimer,view,commands=null,lastLog=null,uiReady=false,lastFocus=null,last=performance.now(),painted=0,flow=null,refreshTimeUI=null,warming=false;
 Object.defineProperty(t,'timeline',{enumerable:false,configurable:true,get:()=>flow?flow.status:{speed,actual:0,jumping:false,waiting:false,fromDay:t.day,targetDay:t.day,progress:0}});
 let bannerDismissed=!!(bootInfo?.loadedMeta);
 const isObserving=()=>document.body.classList.contains('observe'),worldEl=$('#world'),obsTouches=new Map();
 let obsTap=null;
 function toast(s,force=false){
  if(warming)return
  if(view?.xr?.active)view.xr.label(s);
  if(isObserving())return;
  text('#toast',s);$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2350)
 }
 function pick(ids,add=false){if(!add)selected.clear();ids.forEach(i=>selected.add(i));if(ids.length)chime(7);paint()}
 function order(j,c=null){
  if(t.wild&&j===3)return toast('先取火、搭窝，再打制石片')
  if(!selected.size){
   if(j===3&&t.society&&!t.level){view.focus(-.14,.42,7);return toast('围火献礼')}
   if(j===3){view.focus(sites[3][0],sites[3][1]+.045,5.75);toast(t.society&&t.level<3?'石祭台 · 选中族人后可引导献礼':'霜湾圣所 · 选中居民后可引导供奉')}
   else if(j>=0){view.focus(...t.jobSites[j],t.society&&t.level===0?7.3:2.65);toast('先选居民，再点击分工下达指引')}
   return
  }
  if(j===3&&(t.pending||t.ritual>=t.need))return toast(t.pending?'已有献礼，先决定是否接纳':'祭礼已备，等待补齐粮木');
  t.direct(selected,j,c);chime(8);study.record(t,'order',{ids:[...selected],job:j,spot:c});if(j>=0)view.ping(...(c||t.jobSites[j]),'#fff184');
  toast(selected.size+' 人 · '+(j<0?'已恢复自主分工':t.jobNames[j]+' 3 天'));paint()
 }
 try{view=createView(()=>t,selected,pick,p=>{
  if(!selected.size)return toast('请先点选、框选居民或按 A 全选');
  if(!p||p[2]<.045||p[0]<-1.23||p[0]>1.05||p[1]<-.28||p[1]>1.20)return toast('请在聚落所在的主岛陆地集结');
  order(4,t.rallyPoint(p[0],p[1]))
 },(i,x,y)=>hover(t,i,x,y))}catch(e){$('#oops').hidden=false;throw e}
 t.onReindex=map=>{
  if(!Array.isArray(map))return
  const next=[]
  for(const old of selected){const ni=map[old];if(Number.isInteger(ni)&&ni>=0&&ni<t.people.length)next.push(ni)}
  selected.clear();for(const ni of next)selected.add(ni)
  view?.reindex?.(map)
 }
 function bind(){
  t.emit=(s,i,where)=>{
   const tl=t.timeline;
   if(warming||(tl&&(tl.jumping||tl.speed>1)))return
   toast(s);chime(i)
   if(where?.silent)return
   let loc=where?[where.x,where.y]:t.jobSites[[0,2,4,3,3,2,3][i]??4]
   view.ping(...loc,['#66f6ff','#ffc133','#95f287','#ffef83','#fff4d9','#ffde78','#ffde78','#ffe59d','#92f9cc','#c2adff','#ffdb62','#ff784f'][i])
  }
 }bind()
 // Only move the camera when the player was following this particular task.
 t.onHandoff=(old,next)=>{
  if(!view||selected.size!==1||!selected.has(old.i))return
  const xr=view.xr
  if((xr?.active?xr.resident:view.resident)!==old)return
  selected.clear();selected.add(next.i)
  if(xr?.active)xr.followResident(next)
  else view.trackWorker(next,true)
  toast('交接 · '+t.nameOf(next.i)+' 接过水器')
 }
 $('#jobs').replaceChildren()
 for(let j=0;j<4;j++){
  let el=document.createElement('button');el.id='job'+j;el.style.color=['#ffe5a0','#99dda7','#9bd7ff','#ffce71'][j];
  el.innerHTML=icon(['grain','wood','tool','bowl'][j])+'<b>0</b><small>'+t.jobNames[j]+'</small>';el.title='选中后指引居民'+t.jobNames[j]+' 3 天，未选时定位';el.onclick=()=>order(j);$('#jobs').appendChild(el)
 }
 const showDetails=attach(t,selected,pick,modal,toast)
 const showWar=attachWar(t)
 function syncSpeed(n){
  speed=n;
  document.querySelectorAll('[data-speed]').forEach(b=>b.classList.toggle('active',n===+b.dataset.speed))
  const pause=$('#pause')
  if(pause){const next=icon(n?'pause':'play');if(pause.innerHTML!==next)pause.innerHTML=next;pause.classList.toggle('active',!n)}
 }
 function bindTimeControls(){
  const pause=$('#pause')
  if(pause)pause.onclick=()=>{if(flow)flow.toggle();else syncSpeed(speed?0:1)}
  document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>{const n=+b.dataset.speed;if(flow)flow.setSpeed(n);else syncSpeed(n)})
 }
 syncSpeed(1);bindTimeControls()
 $('#all').onclick=()=>pick(t.people.map(p=>p.i));$('#clear').onclick=()=>pick([]);$('#auto').onclick=()=>order(-1)
 $('#track').onclick=()=>{let p=t.people[[...selected][0]];if(p)view.trackWorker(p,true)}
 function cycle(n){let i=selected.size?[...selected][0]:n===1?-1:0;pick([(i+n+t.count)%t.count]);$('#track').click()}
 $('#prev').onclick=()=>cycle(-1);$('#next').onclick=()=>cycle(1)
 $('#home').onclick=view.home;$('#minus').onclick=()=>view.adjust(.76);$('#plus').onclick=()=>view.adjust(1.34);$('#center').onclick=()=>view.focus()
 function setObserve(on){
  const next=!!on;
  if(isObserving()===next)return;
  obsTouches.clear();obsTap=null;
  if(next){clearTimeout(toastTimer);$('#toast').classList.remove('show');$('#hover').hidden=true}
  document.body.classList.toggle('observe',next);
  const btn=$('#observe');if(btn)btn.setAttribute('aria-pressed',String(next));
  window.dispatchEvent(new Event('resize'));
 }
 $('#observe').onclick=()=>setObserve(!isObserving())
 worldEl.addEventListener('pointerdown',e=>{
  if(!isObserving()||e.pointerType!=='touch')return;
  obsTouches.set(e.pointerId,[e.clientX,e.clientY]);
  if(obsTouches.size===1)obsTap={id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now(),moved:false,multi:false};
  else if(obsTap)obsTap.multi=true;
 });
 worldEl.addEventListener('pointermove',e=>{
  if(!obsTap||e.pointerId!==obsTap.id)return;
  if(Math.hypot(e.clientX-obsTap.x,e.clientY-obsTap.y)>=8)obsTap.moved=true;
 });
 worldEl.addEventListener('pointercancel',e=>{
  obsTouches.delete(e.pointerId);
  if(obsTap&&e.pointerId===obsTap.id)obsTap=null;
  else if(obsTap)obsTap.multi=true;
 });
 worldEl.addEventListener('pointerup',e=>{
  obsTouches.delete(e.pointerId);
  if(!obsTap||e.pointerId!==obsTap.id||e.pointerType!=='touch')return;
  const tap=obsTap;obsTap=null;
  if(isObserving()&&!tap.multi&&!tap.moved&&obsTouches.size===0&&performance.now()-tap.at<450)setObserve(false);
 });
 function offer(accept){if(!t.pending)return;let gift=gifts[t.pending.kind];t.answer(accept);study.record(t,'offer',{accept,gift});paint()}
 $('#accept').onclick=()=>offer(true);$('#return').onclick=()=>offer(false)
 function rite(cmd){
  if(cmd?.op==='gift'){
   if(!t.pending||t.sanctum.issued!==cmd.seq||typeof cmd.accept!=='boolean'){
    toast('原先的献礼已结束');return {ok:false,msg:'原先的献礼已结束'}
   }
   offer(cmd.accept)
   return {ok:true,msg:cmd.accept?'接纳献礼，神格 +1':'已返还粮木'}
  }
  const result=t.rite(cmd)
  if(result.ok)study.record(t,'rite',result.cmd)
  else toast(result.msg)
  paint()
  return result
 }
 const altar=installAltar({t,view,rite})
 function govern(c){
  if(c?.op==='family'&&t.family){void familyAction(t,c,{view,study,toast,paint,close:()=>society?.close()});return {ok:true}}
  if(t.field){
   if(c?.op==='errand'){
    const r=['water','spark','event','faith','commons','assemble','custom'].includes(c.goal)?issueNeed(t,study,c.goal):issueAction(t,study,{goal:c.goal,source:'player'})
    if(r.ok){
     if(c.follow&&r.p)govern({op:'errandFollow',actor:npcId(r.p),goal:r.p.errand.goal})
     else paint()
    }
    toast(r.msg)
    return r
   }
   if(['repeal','release','grace'].includes(c?.op)&&t.knowledge){
    const law=t.knowledge.customs?.laws.find(l=>l.id===c.id)
    if(c.op==='repeal'&&!law)return {ok:false,msg:'这条约定已经失效'}
    society?.close()
    if(c.op==='grace')commands.proposeGrace(c.target)
    else commands.proposeWorld({goal:c.op,source:'player',...(law?{id:law.id}:{})},law?'废止「'+law.name+'」并保留过往记录':'取回库中的物资')
    return {ok:true}
   }
   if(c?.op==='fieldOpen'){society?.show('field');return {ok:true}}
   if(c?.op==='npcToggle'){
    if(!ai.toggleNpc()){toast('请在电脑端打开模型设置');return {ok:false}}
    toast(t.npcStatus.enabled?'已启用意愿与议案':'已暂停新的意愿与议案')
    return {ok:true}
   }
   if(c?.op==='fieldStop'){
    ai.stopVisits();toast('已停止用模型安排外出');return {ok:true}
   }
   if(c?.op==='fieldSite'){
    const site=t.field.nodes.find(n=>n.id===c.site)
    if(!site)return {ok:false}
    if(view.xr?.active)view.xr.focusSite(site.x,site.y)
    else view.focus(site.x,site.y,13.2)
    view.ping(site.x,site.y,'#a8d6ac')
    toast(site.name+' · '+site.goods+' '+site.stock+'/'+site.max)
    return {ok:true}
   }
   if(c?.op==='fieldFollow'||c?.op==='errandFollow'){
    const work=c.op==='errandFollow'
    const p=work?t.people.find(v=>npcId(v)===c.actor):t.people[c.actor]
    if(work?!p?.errand||p.errand.goal!==c.goal:!p?.outing){toast('族人已归队');return {ok:false}}
    pick([p.i])
    if(view.xr?.active)view.xr.followResident(p)
    else {society?.close();view.trackWorker(p,true)}
    toast('跟随 · '+t.nameOf(p.i))
    return {ok:true}
   }
  }
  if(c?.op==='focus'&&t.society){
   const home=c.id===t.society.player
   const target=home?{x:-.15,y:.43}:t.society.rivals.find(r=>r.id===c.id)
   if(!target)return {ok:false,msg:'营地不存在'}
   const {x,y}=target,clan=FACTIONS[c.id]
   if(view.xr?.active)view.xr.focusSite(x,y)
   else view.focus(x,y,home?(t.level===0?6.45:3.35):6.55)
   view.ping(x,y,clan.color)
   toast((home?'归营 · ':'观测敌境 · ')+clan.name+'　'+clan.god)
   return {ok:true}
  }
  const result=t.govern(c)
  if(result.ok)study.record(t,'society',result.cmd)
  else toast(result.msg)
  paint()
  return result
 }
 const society=t.society?installSociety({t,view,govern,pick,altar}):null
 function openFamily(){
  if(!t.family||!society){toast(t.society?'此存档沿用旧制，暂无家族页':'当前模式暂无家族页');return}
  if(selected.size===1)selectFamily(t,[...selected][0])
  society.show('family')
 }
 if(t.family&&society){
  const popEntry=$('#pop')?.closest('.row')
  if(popEntry){
   const popLabel=popEntry.querySelector('small')
   if(popLabel&&popLabel.textContent==='人口')popLabel.textContent='人口 J'
   popEntry.style.cursor='pointer';popEntry.tabIndex=0;popEntry.setAttribute('role','button');popEntry.setAttribute('aria-label','打开家族页 J');popEntry.title='查看家族页 J'
   popEntry.addEventListener('click',openFamily)
   popEntry.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openFamily()}})
  }
 }
 let xrConfirm='',xrDeadline=0
 function cast(i){
  if(t.miracle(i))study.record(t,'miracle',{id:i})
  else toast(!t.unlocked(i)?'再积累 '+(rites[i]-t.divinity)+' 点神格解锁'+powers[i]:i===2&&!t.summoned?'住处已满，在氏族面板扩建住所':t.power<costs[i]?'神力不足':i===3&&!t.war.focus?'暂时没有敌人':'权能尚未就绪')
  paint()
 }
 for(let i=0;i<4;i++)$('#a'+i).onclick=()=>cast(i)
 function issue(stance){
  let result=t.strategy(stance)
  if(result.ok)study.record(t,'stance',{stance})
  else toast(result.msg)
  paint()
 }
 for(let k of ['guard','hunt','parley'])$('#'+k).onclick=()=>issue(k)
 $('#warFocus').onclick=()=>{
  const u=t.warTarget();view.watch(u);view.ping(u.x,u.y,'#ffb059');toast('已聚焦 · '+u.name)
 }
 $('#trial').onclick=()=>{
  if(trial){location.reload();return}
  window.open(location.href.split('#')[0]+'#trial','_blank','noopener')
 }
 if(trial){
  $('#trial').textContent='重试'
  $('#trial').title='从第九天重新开始这场独立试炼'
  view.watch(t.warTarget(),true)
 }
 function focusModal(){
  const target=dialog.querySelector('input:not([hidden]):not(:disabled),select:not([hidden]):not(:disabled),textarea:not([hidden]):not(:disabled),button:not([hidden]):not(:disabled)');
  if(target)target.focus({preventScroll:true});
 }
 function modal(html){
  const wasOpen=dialog.open;
  if(!wasOpen)lastFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.innerHTML=html+'<div class="row"><button id="done" class="solid">返回沙盘</button></div>';
  $('#done').onclick=()=>dialog.close();
  if(!wasOpen)dialog.showModal();
  else queueMicrotask(()=>{if(dialog.open)focusModal()});
 }
 const lineageTip=t.family?.lineage===true?'<p><b>世代</b>　族人会老去、迁出，也会把技艺传给后人。家族页可看世系与传承，聚落就在一代代人的更替中延续。</p>':''
 const guide=()=>{
  if(t.wild){
   modal('<h2>岩下的八名游猎者</h2><p><b>守护神</b>　按 G 输入「赐福石泉」，或用 Quest 右板的「指向赐福」。初光可免费用一次。按住右摇杆说「赐福这里」，松开后 A 确认、B 取消。林野页可以组装工具、共用水器和管理约定。</p><p>每天约 6 秒。夜里野果会坏，枯枝要有人捡回来。先让大家吃饱，再把人手分给拾枝和取火。没有燃料，钻木就会停下来。</p><p><b>第一堆火</b>　取火后，族人会用树枝和厚叶搭避风窝，再打制石片。完成这三件事，才有第一次围火议事和献礼。</p><p><b>林野</b>　石泉水位随季节变化。点左侧「林野」或按 C 切到「林野」，能派人编桦皮篮、缝鹿皮挎包、采莓或拾枝。点「跟随」看取料、制作与交付。按 G 输入「我要去制作一个篮子」也能让营地选人。金色标记表示自主外出，蓝色表示模型选择。个人 AI 可在模型设置中单独开启。</p><p><b>改变分工</b>　按 C 打开游群。左键点选或框选自己的人，再点右侧任务，指引持续三天。右键单击主岛可集结。按 C 切到「诸神」，可观测另两个氏族。</p>'+(t.family?'<p><b>家族</b>　按 J 或点击顶部人口打开家族页，可查看孩子、教育倾向与双亲影响。</p>':'')+lineageTip+'<p>滚轮缩放，右键拖动旋转。F 回营，T 近看，空格暂停，H 隐藏界面。VR 用右扳机点按「游群」，或选人后点任务，右握把集结。</p><p>刷新会开新局。需要保留进度时，请在世界菜单手动保存。</p>')
   return
  }
  modal('<h2>给一个文明轻轻推一把</h2><p>每 6 秒为一天。居民会自己生产和建设。人口消耗口粮，营建消耗木材。人口最多 480 人。模拟在说明页暂停。</p>'+(t.family?'<p><b>家族</b>　按 J 或点击顶部人口打开家族页，可查看孩子、教育倾向与双亲影响。</p>':'')+lineageTip+'<p><b>所有居民都能引导。</b> 左键点选或框选，Shift 追加，A 全选。点右侧分工可派工，右键单击主岛可集结。3 天后恢复自主。Esc 取消选择，空格暂停。</p><p>右键拖动旋转，滚轮缩放，双击聚焦，F 回营，T 近看营地或祭祀场。手机可单点选人、拖动旋转与双指缩放。按 H 或点右下角眼睛图标可进入沉浸观景，隐藏界面；H、Esc 或触屏轻点空白恢复。</p><p><b>献礼</b> 取决于本轮采粮、伐木与营建的相对产出。接纳可永久增强对应神迹并提高神力上限。返还可取回物资、吸引居民，下一轮会换种祭品。文明等级越高，献礼越强。</p><p>已收下金谷穗 '+t.relic[0]+' 件、长明木 '+t.relic[1]+' 件、彩陶轮 '+t.relic[2]+' 件。刷新将开新局，可在世界菜单手动保存。</p>')
 }
 const ai=council(t,study,modal,toast)
 const fieldWatch=t.field?installFieldWatch(t,govern):null
 const familyEntry=location.hash==='#family'&&!bootInfo?.loadedMeta&&!!t.family
 if(familyEntry){
  const hasChild=()=>Array.isArray(t.family?.children)&&t.family.children.some(c=>c&&Number.isInteger(c.age)&&c.age>=6)
  warming=true
  try{for(let n=0;n<12000&&t.day<65&&!hasChild();n++){t.tick(1/30);study.step(t)}}
  finally{warming=false}
 }
 const lineageEntry=location.hash==='#lineage'&&!bootInfo?.loadedMeta&&t.family?.lineage===true
 let lineageHeir=null
 if(lineageEntry){
  warming=true
  try{
   for(let n=0;n<57600&&t.day<320&&(Number(t.family?.bequests)||0)===0;n++){t.tick(1/30);study.step(t)}
   lineageHeir=firstLineageHeir(t)
   if(lineageHeir){
    if(Number.isInteger(lineageHeir.i))selected.add(lineageHeir.i)
    selectLineage(t,lineageHeir.life.id)
   }
  }finally{warming=false}
 }
 flow=createTimeFlow({
  t,study,ai,
  onChange:n=>{syncSpeed(n);refreshTimeUI?.();if(uiReady)paint()},
  onNotice:s=>toast(s,true),
  now:()=>performance.now()
 })
 refreshTimeUI=installTimeUI({t,flow,toast})
 refreshTimeUI()
 function jumpTime(amount,unit){
  const ok=flow?.jump(amount,unit)===true
  if(ok){refreshTimeUI?.();if(uiReady)paint()}
  return ok
 }
 $('#planner').onclick=ai.open;$('#lab').onclick=ai.configure;
 let exportToken=0
 dialog.addEventListener('close',()=>{
  if(!dialog.open){
   exportToken++;
   dialog.replaceChildren();
   last=performance.now();
   if(!isObserving()&&lastFocus&&lastFocus.isConnected&&typeof lastFocus.focus==='function'){
    try{lastFocus.focus({preventScroll:true})}catch{}
   }
   lastFocus=null;
  }
 })
 function showExportError(message,token){
  if(token!==exportToken||!dialog.open)return;
  dialog.replaceChildren();
  const h=document.createElement('h2');h.textContent='导出未完成';
  const p=document.createElement('p');p.className='sm';p.textContent='导出失败，'+message+'。可重试，当前世界未受影响。';
  const row=document.createElement('div');row.className='row';
  const retry=document.createElement('button');retry.type='button';retry.className='solid';retry.textContent='重试导出';
  retry.onclick=()=>exportNow();
  const back=document.createElement('button');back.type='button';back.className='outline';back.textContent='返回菜单';
  back.onclick=()=>{if(token===exportToken){exportToken++;$('#help').click()}};
  row.append(retry,back);
  dialog.append(h,p,row);
 }
 async function exportNow(){
  const token=++exportToken;
  const startStep=study.steps;
  dialog.replaceChildren();
  const h=document.createElement('h2');h.textContent='正在导出世界纪年';
  const status=document.createElement('p');status.className='sm t';status.textContent='对照组正在计算，0%';
  const track=document.createElement('div');track.className='track';
  const fill=document.createElement('i');fill.style.width='0%';track.appendChild(fill);
  const row=document.createElement('div');row.className='row';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='outline';cancel.textContent='取消';
  row.appendChild(cancel);dialog.append(h,status,track,row);
  if(!dialog.open)dialog.showModal();
  const active=()=>token===exportToken&&dialog.open;
  const progress=()=>{
   if(!active())return;
   const p=Math.max(0,Math.min(1,Number(study.controlProgress)||0));
   const pct=Math.round(p*100);
   status.textContent='对照组正在计算，'+pct+'%';
   fill.style.width=pct+'%';
  };
  cancel.onclick=()=>{
   if(token!==exportToken)return;
   exportToken++;
   $('#help').click();
  };
  const timer=setInterval(progress,100);
  progress();
  let failure='';
  try{
   if(typeof study.syncControl==='function')await study.syncControl();
  }catch(e){
   failure=e?.message?String(e.message):'对照组计算失败';
  }finally{clearInterval(timer)}
  if(token!==exportToken||!dialog.open)return;
  if(failure){showExportError(failure,token);return}
  if((study.steps??0)!==startStep){showExportError('当前进度已变化，请重新导出',token);return}
  try{study.downloadJSON(t)}
  catch(e){showExportError(e?.message?String(e.message):'文件生成失败',token);return}
  exportToken++;
  dialog.close();
  toast('世界纪年已导出为 JSON');
 }
 function syncSaveBanner(){
  let bar=$('#saveBanner');
  if(trial||bannerDismissed){
   if(bar)bar.hidden=true;
   $('#help').title='世界菜单 · 操作与纪年';
   $('#help').setAttribute('aria-label','世界菜单');
   return;
  }
  const info=inspectSave();
  if(!info.available||!info.exists||!info.valid){
   if(bar)bar.hidden=true;
   const tip=!info.available?'世界菜单 · 本地存储不可用':info.exists&&!info.valid?'世界菜单 · 存档已损坏':'世界菜单 · 操作与纪年';
   $('#help').title=tip;$('#help').setAttribute('aria-label',tip);
   return;
  }
  const when=formatSavedDate(info.meta.savedAt);
  const tip='世界菜单 · 已有本地存档（第 '+info.meta.day+' 天，'+when+'）';
  $('#help').title=tip;$('#help').setAttribute('aria-label',tip);
  const left=$('#left'),lab=$('#labActions');
  if(!left)return;
  if(!bar){
   bar=document.createElement('div');bar.id='saveBanner';
   bar.style.cssText='display:flex;gap:4px;align-items:center;pointer-events:auto;margin-bottom:8px';
   const go=document.createElement('button');go.id='resumeWorld';go.type='button';go.className='outline';
   go.style.cssText='flex:1;min-width:0;padding:4px 8px;font-size:12px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#ead29d;border-color:#c8a15e99;background:linear-gradient(165deg,#33271bf0,#111a1df6)';
   const dismiss=document.createElement('button');dismiss.id='dismissSave';dismiss.type='button';dismiss.className='outline';
   dismiss.textContent='×';dismiss.title='收起提示（不会删除存档）';dismiss.setAttribute('aria-label','收起继续存档提示');
   dismiss.style.cssText='flex:none;width:26px;padding:4px 0;font-size:13px;line-height:1.1;background:#09171be8';
   go.onclick=()=>location.assign(buildLoadUrl(location.href));
   dismiss.onclick=()=>{bannerDismissed=true;bar.hidden=true};
   bar.append(go,dismiss);
   if(lab&&lab.nextSibling)left.insertBefore(bar,lab.nextSibling);
   else left.prepend(bar);
  }
  const go=$('#resumeWorld');
  go.textContent='继续存档 · 第 '+info.meta.day+' 天';
  go.title='读取第 '+info.meta.day+' 天存档（'+info.meta.population+' 人 · 保存于 '+when+'）';
  bar.hidden=false;
 }
 function goLoadWorld(){
  const info=inspectSave();
  if(!info.available||!info.exists||!info.valid){
   toast(info.message||'当前没有可用的本地存档');
   return;
  }
  location.assign(buildLoadUrl(location.href));
 }
 function renderSaveMenu(feedback=''){
  const statusBox=$('#saveStatus'),saveBtn=$('#saveWorld'),loadBtn=$('#loadWorld'),confirmBox=$('#saveConfirm');
  if(!statusBox||!saveBtn||!loadBtn||!confirmBox)return;
  confirmBox.hidden=true;confirmBox.replaceChildren();
  const info=inspectSave();
  const overSteps=study.steps>MAX_STEPS;
  const lines=[];
  if(!info.available){
   lines.push('本地存储：不可用（'+info.message+'）');
  }else if(info.exists&&info.valid){
   lines.push('本地存档：可用 · 第 '+info.meta.day+' 天 · '+info.meta.population+' 人 · '+info.meta.stage);
   lines.push('保存时间：'+formatSavedDate(info.meta.savedAt));
  }else if(info.exists&&!info.valid){
   lines.push('本地存档：已损坏并拒读（'+info.message+'）');
  }else{
   lines.push('本地存档：暂无存档（刷新默认开新局）');
  }
  if(trial)lines.push('当前为试炼模式：已禁用保存，与主世界存档分离。');
  else if(overSteps)lines.push('当前局已超过单档重演上限（'+study.steps+' / '+MAX_STEPS+' 步），请导出 JSON 归档。');
  else lines.push('当前进度：第 '+t.day+' 天 · '+study.steps+' / '+MAX_STEPS+' 步（仅本地，不存密钥）');
  if(feedback)lines.push(feedback);
  statusBox.textContent=lines.join('\n');

  saveBtn.disabled=trial||!info.available||overSteps;
  saveBtn.textContent=trial?'试炼禁存':!info.available?'存储不可用':overSteps?'超出上限':'保存当前世界';
  saveBtn.title=trial?'试炼模式已禁用保存，不会覆盖主世界存档':!info.available?info.message:overSteps?'当前局超过单档重演上限，请导出 JSON':'手动保存到单个本地存档槽（不存接口密钥或配置）';

  const canLoad=info.available&&info.exists&&info.valid;
  loadBtn.disabled=!canLoad;
  if(canLoad){
   const when=formatSavedDate(info.meta.savedAt);
   loadBtn.textContent=trial?'返回主世界读档':'继续存档（第 '+info.meta.day+' 天）';
   loadBtn.title='保存于 '+when+' · 重演至第 '+info.meta.day+' 天（'+info.meta.population+' 人）';
  }else{
   loadBtn.textContent=!info.available?'存储不可用':info.exists?'存档已损坏':'暂无存档';
   loadBtn.title=info.message||'暂无可读取的本地存档';
  }
 }
 function showOverwriteConfirm(existing){
  const confirmBox=$('#saveConfirm');if(!confirmBox)return;
  confirmBox.replaceChildren();
  const note=document.createElement('p');note.className='sm gold';note.style.margin='8px 0 4px';
  note.textContent=existing&&existing.corrupt
   ?'检测到损坏的旧存档，确认用当前第 '+t.day+' 天覆盖？'
   :'已有旧存档（第 '+existing.day+' 天 · '+existing.population+' 人 · '+formatSavedDate(existing.savedAt)+'），确认用当前第 '+t.day+' 天覆盖？';
  const actions=document.createElement('div');actions.className='row';
  const yes=document.createElement('button');yes.id='confirmOverwrite';yes.type='button';yes.className='solid';yes.textContent='确认覆盖';
  const no=document.createElement('button');no.id='cancelOverwrite';no.type='button';no.className='outline';no.textContent='取消';
  yes.onclick=()=>{
   const r=saveWorld(t,study,{trial,overwrite:true});
   if(r.ok){bannerDismissed=true;syncSaveBanner();renderSaveMenu('已覆盖保存 · '+formatSavedDate(r.meta.savedAt));toast('世界已保存 · 第 '+r.meta.day+' 天')}
   else renderSaveMenu(r.message);
  };
  no.onclick=()=>{renderSaveMenu('已取消覆盖，原存档保持不变。');$('#saveWorld')?.focus({preventScroll:true})};
  actions.append(yes,no);
  confirmBox.append(note,actions);
  confirmBox.hidden=false;
  yes.focus({preventScroll:true});
 }
 $('#help').onclick=()=>{
  modal('<h2>北境诸族 · 世界菜单</h2><p>'+(t.society?FACTIONS[t.society.player].name+' · '+t.stageName:'北境文明')+'　|　第 '+t.day+' 天　|　'+(t.population??t.count)+' 人</p>'+(t.family?'<p><b>家族</b>　按 J 或点击顶部人口数字打开家族页，可查看孩子、教育倾向与双亲影响。</p>':'')+lineageTip+'<p><b>手柄</b>　右扳机点按或拖动圈选，右握把集结。左扳机追加选择，左摇杆转动，右摇杆缩放。按下左摇杆可隐藏面板，再按恢复。</p><p><b>近看居民</b>　选一个人按 A 聚焦，B 取消。X 暂停，Y 复位。握住左握把可转动星球，双手一起握住可缩放。</p><p><b>沉浸观景</b>　桌面或空间预览按 H 隐藏界面，桌面也可点右下角眼睛图标；桌面按 H、Esc 或触屏轻点空白恢复，预览按 H 恢复、Esc 退出。</p><p id="saveStatus" class="sm councilHistory" style="white-space:pre-line;margin:10px 0"></p><div class="row"><button id="saveWorld" class="outline" type="button"></button><button id="loadWorld" class="outline" type="button"></button></div><div id="saveConfirm" hidden></div><div class="row"><button id="newOrigins" class="outline" type="button">新开旧石器世界 ↗</button></div><div class="row"><button id="guide" class="outline">玩法说明</button><button id="sound" class="outline"></button></div><div class="row"><button id="export" class="outline">导出世界纪年 JSON</button></div>')
  $('#saveWorld').onclick=()=>{
   const r=saveWorld(t,study,{trial,overwrite:false});
   if(r.ok){bannerDismissed=true;syncSaveBanner();renderSaveMenu('保存成功 · '+formatSavedDate(r.meta.savedAt));toast('世界已保存 · 第 '+r.meta.day+' 天')}
   else if(r.reason==='exists')showOverwriteConfirm(r.existing);
   else renderSaveMenu(r.message);
  };
  $('#loadWorld').onclick=goLoadWorld;
  $('#newOrigins').onclick=()=>{
   const fresh=new URL(location.href)
   fresh.search='';fresh.hash=''
   window.open(fresh.href,'_blank','noopener')
  }
  renderSaveMenu();
  $('#export').onclick=exportNow;$('#guide').onclick=()=>{
   guide()
   if(t.wild)return
   if(society)$('#dialog h2').insertAdjacentHTML('afterend','<p><b>氏族议事（C）</b>　你是'+FACTIONS[t.society.player].name+'的守护神「'+FACTIONS[t.society.player].god+'」。从八名游猎者起步，先采果、拾枝和取火，搭窝后打制石片。族人围火相聚，才能献礼、建造和表决。到期由族人投票。打开「诸神」可观测两处敌营。让不同工种共同劳作积累见识，在文明页查看晋升条件。VR 用右扳机点左侧面板的「氏族」。</p>')
   $('#done').parentElement.insertAdjacentHTML('beforebegin','<p><b>祭坛（R）</b>　打开器库，选一件器物献给神明或赐给岛民。献器习得权能，同属性可升到三阶。工坊占用一名营建者，能用「神谕」让模型设计新器。VR 在左板进入祭坛，用上方页签切换。</p><p><b>神格</b>　接纳一份献礼得 1 点，击败首领得 2 点。甘霖无需神格，达到 1、2、4 点依次获得巧工、召民、雷霆。雷霆优先打击兽王，对周围目标也有伤害。</p><p><b>战事</b>　点准星定位威胁，把人集结到狼群或兽王附近可拦截。守城花 4 木修筑围栏，出猎花 5 粮增援猎队，向'+(society?'敌方氏族':'烬旗部')+'献 10 粮能免战三天。野兽不受停战约束。</p>')
  }
  function soundState(){text('#sound',audioActive()?'音效 · 开':'音效 · 关')}
  $('#sound').onclick=()=>{toggleAudio();soundState()};soundState()
 }
 const hooks={
  speed:()=>speed,ai:()=>!ai.ready?'村民自主生活 · 电脑端可接入模型':ai.auto?'自动议事中 · 按下暂停':ai.badge(),end:()=>{xrConfirm='';view.home();toast('已返回桌面，世界继续演化')},
  commands:()=>commands,
  command(k,cmd){
  if(k==='society')return govern(cmd)
  if(k==='rite'){
   const token=JSON.stringify(cmd)
   if(['sacrifice','use','attune'].includes(cmd?.op)&&(token!==xrConfirm||performance.now()>xrDeadline)){
    xrConfirm=token;xrDeadline=performance.now()+5000
    return toast('将消耗'+(cmd.op==='attune'?'灵核':'器物 #'+cmd.id)+' · 5 秒内再按扳机确认')
   }
   xrConfirm='';return rite(cmd)
  }
  if(k==='ask'){if(!ai.ready)return toast('请在电脑端打开模型设置');return ai.toggle()}
  if(k==='pause')return flow?.toggle()
  if(k==='1x'||k==='10x'||k==='100x'||k==='1000x')return flow?.setSpeed(parseInt(k,10))
  if(k==='3x')return flow?.setSpeed(10)
  if(k==='jump')return jumpTime(cmd?.amount,cmd?.unit)
  if(k==='grace')return commands?.armGrace()
  if(/^a[0-3]$/.test(k))return commands?.requestCast(+k[1])
  if(['guard','hunt','parley'].includes(k))return issue(k)
  if(/^job[0-3]$/.test(k)&&!selected.size)return toast('先用右扳机选择居民，再指定分工')
  if(k==='auto'&&!selected.size)return
  const b=document.getElementById(k);if(b&&b.tagName==='BUTTON')b.click()
  }}
 $('#quitDemo').onclick=()=>view.xr?.exit()
 $('#demo').onclick=()=>{if(!view.xr?.active)view.setup(hooks).preview()}
 $('#xrLaunch').onclick=async()=>{
  if(!navigator.xr)return noVR('此窗口没有提供 WebXR。')
  const b=$('#xrLaunch');b.disabled=true;let session;
  try{session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']});await view.setup(hooks).enter(session)}
  catch(e){if(session)session.end().catch(()=>{});console.error(e);noVR(e.name==='NotAllowedError'?'浏览器没有获得进入沉浸模式的权限。':'未能建立头显会话（'+e.name+'）。')}
  finally{b.disabled=false}}
 function noVR(msg){
  modal('<h2>连接电脑端 VR</h2><p id="vrError"></p><p>用 Quest 的 Virtual Desktop、Link 或 Air Link 连上电脑，确认当前 OpenXR 运行时能识别头显。解压启动包后运行「双击启动PCVR.cmd」。</p><p>从电脑的 Chrome 或 Edge 打开本地地址，再点击「进入 VR」。若刚切换运行时，请重启浏览器。</p><button id="xrPreview" class="outline">查看空间预览</button>')
  text('#vrError',msg);$('#xrPreview').onclick=()=>{dialog.close();$('#demo').click()}
 }
 document.addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.isComposing)return;
  const tag=e.target?.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||e.target?.isContentEditable)return;
  let k=e.key.toLowerCase();
  if(k==='g'||k==='v'){society?.close();return}
  if(view.xr?.demo){
   if(e.key==='Escape')view.xr.exit();
   else if(k==='h')view.xr.toggleObservation?.();
   else view.xr.previewFocus(k);
   return
  }
  if(k==='c'&&society&&!view.xr?.active){e.preventDefault();society.toggle();return}
  if(k==='r'&&!view.xr?.active){e.preventDefault();if(t.wild)return toast('打制石片、围火结族后才可献礼');society?.close();altar.toggle();return}
  if(k==='escape'&&society?.open){society.close();return}
  if(k==='h')society?.close()
  if(k==='escape'&&altar.open){altar.close();return}
  if(k==='j'){e.preventDefault();openFamily();return}
  if(k==='h'){altar.close();if(!view.xr?.active)setObserve(!isObserving());return}
  if(k==='q'||k==='e'){view.orbitBy(k==='q'?-.32:.32);return}
  if(k==='escape'&&isObserving()){setObserve(false);return}
  if(k==='escape'&&t.timeline?.jumping){e.preventDefault();flow?.stop();return}
  if(e.code==='BracketLeft')cycle(-1);if(e.code==='BracketRight')cycle(1)
  if(k==='a')$('#all').click();if(k==='escape')pick([]);if(k==='f')t.society&&!t.level?view.focus(-.15,.43,6.45):view.focus();if(k==='b'&&(!society||t.level>=2))$('#warFocus').click();if(k==='t')t.society&&!t.level?view.focus(-.14,.42,8):view.focus(sites[3][0],sites[3][1]+.045,5.75);if(k===' '){e.preventDefault();$('#pause').click()}
 })
 function paint(){
  showDetails();showWar();altar.refresh();society?.refresh();fieldWatch?.()
  if(society){text('#stats [data-icon=grain]+div small',!t.level?'野果':'粮食');text('#stats [data-icon=wood]+div small',!t.level?'枯枝':'木材')}
  text('#date','第 '+t.day+' 天');refreshTimeUI?.();text('#power',Math.floor(t.power));text('#cap',' / '+t.cap);text('#pop',t.population??t.count);
  text('#food',Math.floor(t.food));text('#wood',Math.floor(t.wood));text('#era',t.stageName);text('#step',['Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','Ⅵ'][t.level]);
  text('#policy',!speed?'已暂停':t.plan?'三日计划':'自主模拟');text('#goal',t.goal);
  const dawn=t.dawnInfo
  text('#advance',dawn?.title||t.upgradeName);let pct=Math.floor((dawn?.progress??t.progress)*100)+'%';text('#barTxt',pct);$('#progress').style.width=pct;
  const block=society&&t.build>=t.next?conditions(t).find(([,v,n])=>v<n):null
  text('#effect',dawn?dawn.detail:block?'待满足 · '+block[0]+' '+Math.floor(block[1])+'/'+block[2]+'　C 查看':t.wood<1?'木材不足，请派人'+t.jobNames[1]:t.food<1?'缺粮，营建速度下降':'完成后 · '+t.upgradeEffect);
  for(let j=0;j<4;j++)text('#job'+j+' b',t.workers[j])
  let g=t.pending;
  $('#giftCard').classList.toggle('lit',!!g);$('#ready').hidden=!g;$('#preparing').hidden=!!g;
  if(g){text('#giftName','献礼 · '+gifts[g.kind]);text('#giftInfo','神力 +'+Number(Math.min(g.gain,t.cap+g.inc-t.power).toFixed(1))+'，上限 +'+g.inc+'。'+bonus[g.kind]+'。')}
  else{let p=Math.floor(t.ritual/t.need*100)+'%';text('#ritualPct',p);$('#ritual').style.width=p;
  text('#need',(t.ritual>=t.need?'待备齐':'将用')+t.cost+' 粮、4 木，留 5 粮。接纳得 1 神格。')}
  $('#pick').hidden=selected.size===0;$('#guideText').hidden=selected.size!==0;
  if(selected.size){
  let p=t.people[[...selected][0]],n=0,sec=0;
  for(let i of selected){let v=t.people[i];if(v.until>t.time)n++;sec=Math.max(sec,v.until-t.time)}
  text('#pickCount',selected.size===1?(t.nameOf?t.nameOf(p.i):personName(p.i))+(p.graceUntil>t.time?' · 赐福 '+Math.ceil(p.graceUntil-t.time)+' 秒':''):'已选 '+selected.size+' 人');
  const intent=selected.size===1&&p.npcIntent
  const label=intent&&intent.until>t.time?(intent.job<0?'AI · 维持自主':intent.adopted?'AI · 已换岗':intent.job===p.job?'AI · 留任':'AI · 想去'+t.jobNames[intent.job]):'自主分工'
  text('#pickedTask',selected.size===1&&p.errand?actionLabel(p):(selected.size===1?t.jobNames[p.job]+' · ':'')+(n?n+' 人受引导 · 余 '+Math.ceil(sec)+' 秒':label))
  }
  for(let i=0;i<4;i++){
  let active=t.buff[i]>0,el=$('#a'+i);el.disabled=!t.canCast(i)
  text('#a'+i+' small',!t.unlocked(i)?'差 '+(rites[i]-t.divinity)+' 神格':active?'余 '+Math.ceil(t.buff[i])+' 秒':i===2&&!t.summoned?'住处已满':i===2&&t.count>=maxPop?'人口已满':i===3&&t.cooldown>1e-6?'余 '+Math.ceil(t.cooldown)+' 秒':i===3&&!t.war.focus?'无来敌':costs[i]+' 神力')
  el.title=['采粮翻倍','营建提速、木耗减半','新增 '+t.summoned+' 人','击中首要威胁并波及附近的敌人'][i]+(i<2?' · '+(12+2*t.relic[i])+' 秒':'')+(t.unlocked(i)?'':' · 接纳献礼 +1 神格，击败首领 +2')
  }
  text('#aiText',t.wild&&!ai.ready?'游群自理 · 接入模型':ai.badge())
  const activeText=activePowers(t).join(' · ')
  text('#hint',selected.size?'已选 '+selected.size+' 人　·　点右侧分工或右键集结　·　Esc 取消':!speed?'已暂停　·　空格继续':dawn?'C 调整分工　·　点击游猎者，指定采果、拾枝或'+dawn.job:activeText|| (t.society?.issue?'族人正在议事　·　按 C 参与，或等候多数表决':t.pending?'祭坛上有新的献礼　·　接纳或返还':'将神力赐给聚落，观察下一份献礼'))
  if(t.logs[0]!==lastLog){
  lastLog=t.logs[0];$('#history').replaceChildren(...t.logs.slice(0,3).map(l=>{
  let el=document.createElement('div'),d=document.createElement('small');el.className='event';d.textContent='第 '+l.d+' 天';el.append(d,l.msg);return el}))
  }}
 function animate(now,xrf){
  const dt=Math.max(0,Math.min(.2,(now-last)/1000));last=now;
  if(!dialog.open&&(!document.hidden||xrf)&&(!trial||document.body.dataset.tripo!=='loading'))flow?.advance(dt,{xr:!!xrf})
  commands?.update();
  view.frame(now,xrf);
  const tl=t.timeline,busy=!!tl&&(tl.jumping||tl.speed>1);
  if(!xrf&&now-painted>=(busy?150:110)){paint();painted=now}
 }
 commands=createCommands({t,study,view,selected,ai,toast,order,cast,offer,rite,pick,govern,setSpeed:n=>{if(flow)flow.setSpeed(n);else syncSpeed(n)},jump:jumpTime,paint});
 uiReady=true;
 if(!forge)syncSaveBanner();
 if(location.hash==='#altar'&&!bootInfo?.loadedMeta){altar.show('sacrifice');altar.aim()}
 if(society&&t.level<2)view.focus(-.15,.43,t.level===0?6.45:3.0)
 paint();if(familyEntry||lineageEntry){flow?.setSpeed(0);society?.show('family')}
 if(location.hash==='#oath'&&t.knowledge&&!bootInfo?.loadedMeta){
  const r=issueAction(t,study,{goal:'story',topic:'custom',source:'settlement',plan:waterOath})
  if(r.ok){
   pick([1]);view.trackWorker(t.people[1],true)
   toast('浅滩谢水约 · 按 G 赐福芬恩，再让他去取两次水')
  }
 }
 if(location.hash==='#commons'&&t.knowledge&&!bootInfo?.loadedMeta)govern({op:'errand',goal:'commons',follow:true})
 if(location.hash==='#water'&&t.knowledge&&!bootInfo?.loadedMeta)govern({op:'errand',goal:'water',follow:true})
 if(location.hash==='#basket'&&t.field&&!bootInfo?.loadedMeta)govern({op:'errand',goal:'basket',follow:true})
 if(lineageEntry&&lineageHeir?.life)view?.followFamily(lineageHeir.life)
 view.loop(animate);
 if(!forge){
  if(bootInfo?.loadedMeta){
   toast('已继续存档 · 第 '+bootInfo.loadedMeta.day+' 天（'+formatSavedDate(bootInfo.loadedMeta.savedAt)+'）')
  }else if(bootInfo?.notice){
   toast(bootInfo.notice)
  }
 }
}
async function startFromSave(){
 try{history.replaceState(null,'',cleanReloadUrl(location.href))}catch{}
 const info=inspectSave();
 if(!info.available||!info.exists||!info.valid){
  const t=new Tribe(seed,startMode),study=createStudy(seed,startMode);
  boot(t,study,{notice:info.message||'未找到可用存档，已开启新局',isError:true});
  return;
 }
 let cancelled=false;
 dialog.replaceChildren();
 const h=document.createElement('h2');h.textContent='正在读取本地存档';
 const p=document.createElement('p');p.className='sm';
 p.textContent='目标：第 '+info.meta.day+' 天 · '+info.meta.population+' 人 · 保存于 '+formatSavedDate(info.meta.savedAt);
 const track=document.createElement('div');track.className='track';
 const fill=document.createElement('i');fill.style.width='0%';track.appendChild(fill);
 const prog=document.createElement('p');prog.className='sm t';prog.textContent='准备重演 0%';
 const row=document.createElement('div');row.className='row';
 const cancel=document.createElement('button');cancel.id='cancelLoad';cancel.type='button';cancel.className='outline';cancel.textContent='取消并开新局';
 cancel.onclick=()=>{cancelled=true;cancel.disabled=true;prog.textContent='正在取消…'};
 row.appendChild(cancel);
 dialog.append(h,p,track,prog,row);
 if(!dialog.open)dialog.showModal();
 const onCancel=e=>{e.preventDefault();cancelled=true;cancel.disabled=true;prog.textContent='正在取消…'};
 dialog.addEventListener('cancel',onCancel);
 const res=await replaySaveAsync(info.save,{
  isCancelled:()=>cancelled,
  onProgress:s=>{
   fill.style.width=s.pct+'%';
   prog.textContent='正在重演第 '+s.day+' / '+s.targetDay+' 天（'+s.pct+'%）';
  }
 });
 dialog.removeEventListener('cancel',onCancel);
 if(dialog.open)dialog.close();
 dialog.replaceChildren();
 if(res.ok){
  boot(res.t,res.study,{loadedMeta:res.meta});
  return;
 }
 const t=new Tribe(seed,startMode),study=createStudy(seed,startMode);
 boot(t,study,{notice:res.message+' 已为你开启新局。',isError:res.reason!=='cancelled'});
}
if(wantsLoad){
 startFromSave().catch(()=>{
  if(dialog.open)dialog.close();
  dialog.replaceChildren();
  const t=new Tribe(seed,startMode),study=createStudy(seed,startMode);
  boot(t,study,{notice:'读取存档失败，已开启新局。',isError:true});
 });
}else{
 const t=new Tribe(seed,startMode),study=createStudy(seed,startMode);
 if(trial)setupTrial(t,study);
 boot(t,study);
}
