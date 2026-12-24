import {altarPages,activePowers} from './altarPages.js'
import {smithName,ARTS} from './worldItems.js'
import {VOWS,VOW_NAMES} from './sanctum.js'

const tabs={sacrifice:'器库',craft:'制器',divine:'权能',vow:'献礼',stores:'物资'}
const lineArt={
 water:'M21 9h14l-2 5h-10z M24 14v6c0 5-11 6-11 16 0 7 6 11 15 11s15-4 15-11C43 26 32 25 32 20v-6M16 31q6-4 12 0t12 0M14 35q6-4 14 0t14 0M21 49h14M27 12v12',
 fire:'M10 17 23 6l23 13-4 11-11-5L17 48l-6-3 14-23zM16 12l23 14M23 6l-4 7M32 13l-6 10M28 31l-7-4M22 40l-5-4',
 earth:'M11 30h34v14H11zM9 44h38v4H9zM15 30l4-7 4-2 1-8 5-5 5 5-2 6 5 3 4 8M20 34v6h5v-6m5 6v-6h6v6',
 wind:'M15 8v41M19 12q9-6 17 0l10 1-4 8 4 10q-7 3-13 0t-14 1zM12 14h6M12 41h6M26 18q8-3 11 3l-8 4M19 32l3 7m18-7 2 8',
 wood:'M12 46Q29 30 33 11M21 34Q8 30 11 17q12 1 12 13M30 19Q27 9 45 7q-3 13-15 12M27 30q7-10 19-5Q39 37 25 33M17 40q10-4 17 5-9 5-17-5',
 bowl:'M8 29h40Q46 43 28 43T8 29M19 47h18M28 6l3 9 8 3-8 3-3 7-3-7-8-3 8-3z',
 grain:'M10 47 33 19q0-11 11-13-1 12-11 13M28 24Q14 19 21 10q8 2 7 14 13-8 17 0-8 7-17 0M20 34Q8 31 12 20q10 3 8 14 12-6 17 1-7 6-17-1',
 star:'M28 5 34 21 49 28 34 34 28 51 22 34 7 28 22 21zM28 16v24M17 28h22',
 tool:'M13 10l33 32-5 5-31-34zM32 20l9-10 5 5-9 10M12 40l10-10 5 5-11 11z',
 people:'M36 18a8 8 0 1 1-16 0 8 8 0 0 1 16 0M13 44q0-14 15-14t15 14z'
}
const emblem=k=>'<svg class="al-glyph" aria-hidden="true" viewBox="0 0 56 56"><circle cx="28" cy="28" r="26"/><path d="'+(lineArt[k]||lineArt.star)+'"/></svg>'
const $=s=>document.querySelector(s)
export function installAltar({t,view,rite}){
 const s=t.sanctum,pane=document.createElement('aside')
 pane.id='altar';pane.hidden=true;pane.setAttribute('aria-label','潮汐祭坛')
 const gate=$('#sanctumOpen')
 const nav=Object.entries(tabs).map(([id,title])=>'<button data-tab="'+id+'">'+title+'</button>').join('')
 pane.innerHTML='<div class="al-head">'+emblem('bowl')+'<div><small id="alRank"></small><h2>潮汐祭坛</h2></div><button id="alAim" title="聚焦神殿（T）">观殿</button><button id="alClose" aria-label="关闭祭坛（R）">×</button></div>'+
  '<div id="alMeter"><strong id="alMana"></strong><span id="alRate"></span></div><div class="al-track"><i></i></div>'+
  '<div class="al-nav">'+nav+'</div><div id="alBanner"></div><div id="alScroll"><section id="alRows"></section></div>'+
  '<div id="alFoot"><span id="alWork"></span><button id="alJump"></button></div>'
 document.body.append(pane)
 let tab='sacrifice',signature='',armed='',deadline=0,cmds=[],feedback='',until=0
 function aim(){view.focus(-.12,.235,5.65)}
 function close(){
  if(pane.hidden)return
  pane.hidden=true;gate.setAttribute('aria-expanded','false');document.body.classList.remove('altar-active')
  armed='';feedback=''
 }
 function show(id=tab){
  if(!$('#edictPanel')?.hidden)$('#edictClose')?.click()
  if(pane.hidden&&document.body.classList.contains('observe'))$('#observe').click()
  pane.hidden=false;document.body.classList.add('altar-active');gate.setAttribute('aria-expanded','true')
  tab=id;armed='';signature='';$('#alScroll').scrollTop=0;refresh()
 }
 function toggle(){if(pane.hidden)show();else close()}
 gate.onclick=()=>{if(t.pending)show('vow');else show('sacrifice')}
 $('#alClose').onclick=close;$('#alAim').onclick=aim
 for(const selector of ['#edictOpen','#demo','#xrLaunch','#observe'])$(selector)?.addEventListener('click',close,true)
 function button(row){
  if(!row.cmd)return ''
  const c=row.cmd,k=c.op+'-'+(c.id??c.key??c.accept??'')
  const pending=armed===k
  const label=row.reason||(pending?'确认'+row.button:row.button)
  const idx=cmds.push({k,c})-1
  return '<button class="al-btn'+(pending?' armed':'')+'" data-act="'+idx+'" data-rite="'+k+'" '+(row.reason?'disabled':'')+'>'+label+'</button>'
 }
 function vessel(r,u){
  return '<article class="al-object" data-tone="'+r.tone+'"><div class="al-show">'+emblem(r.symbol)+
    '<div><small>'+r.element+'属性　/　'+r.meta+'</small><h3>'+r.title+'</h3></div></div>'+
    '<div class="al-choice"><div><b>献给神明</b><span>'+r.desc+'</span><small>'+r.hint+'</small></div>'+button(r)+'</div>'+
    '<div class="al-choice"><div><b>赐予岛民</b><span>'+u.desc+'</span></div>'+button(u)+'</div></article>'
 }
 function line(r){
  return '<article class="al-line" data-tone="'+r.tone+'">'+emblem(r.symbol)+
   '<div><b>'+r.title+'</b>'+(r.element?'<em>'+r.element+'</em>':'')+
   (r.meta?'<small>'+r.meta+'</small>':'')+'<span>'+r.desc+'</span></div>'+button(r)+'</article>'
 }
 function draw(){
  const pages=altarPages(t),page=pages.find(p=>p.key===tab),rows=page.rows
  const now=performance.now()
  if(armed&&now>=deadline)armed=''
  const stamp=JSON.stringify([tab,rows,armed,tab==='sacrifice'?[pages[1].rows,s.levels]:null])
  if(stamp!==signature){
   const focus=document.activeElement?.dataset?.rite
   signature=stamp;cmds=[]
   let html=''
   if(tab==='sacrifice'){
    html=rows.map((r,i)=>vessel(r,pages[1].rows[i])).join('')
    if(!rows.length)html='<div class="al-empty">'+emblem('bowl')+'<h3>器库已空</h3><p>请工匠用岛上物资制作新器物。</p><button data-tab="craft">前往工坊</button></div>'
   }else{
    const list=tab==='craft'?[...rows.slice(5),...rows.slice(0,5)]:rows
    html=list.map(line).join('')
   }
   if(tab==='sacrifice'&&rows.length<=1){
    html+='<div class="al-path"><div>元素权能 <small>献祭同属性器物可升阶</small></div><div class="al-arts">'+Object.entries(ARTS).map(([k,a])=>'<button data-tab="divine" data-goto="'+k+'" data-tone="'+k+'" class="'+(s.levels[k]?'lit':'')+'">'+emblem(k)+'<b>'+a.power+'</b><small>'+['未得','一阶','二阶','三阶'][s.levels[k]]+'</small></button>').join('')+'</div></div>'
   }
   if(tab==='craft')html+='<button class="al-custom" id="alCustom">用材质试验台自制器物 ›</button>'
   $('#alRows').innerHTML=html
   if(focus)pane.querySelector('[data-rite="'+focus+'"]')?.focus({preventScroll:true})
  }
  pane.querySelectorAll('.al-nav button').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.tab)))
  const active=activePowers(t)
  const note=tab==='sacrifice'&&s.items.length?'每件器物只能选择一种用途 · '+s.items.length+'/10':tab==='vow'&&t.pending?'接纳增强神迹，返还则吸引居民':page.note
  $('#alBanner').textContent=armed?'再点一次确认消耗，5 秒内有效':now<until&&feedback?feedback:note
  const busy=s.queue.length>0
  const target=t.pending&&tab!=='vow'?'vow':busy&&tab!=='craft'?'craft':tab==='divine'?'sacrifice':'divine'
  $('#alWork').textContent=active.length?active.join(' · '):busy?s.queue[0].name+' · '+smithName(t):'下份献礼 · '+VOW_NAMES[VOWS.indexOf(s.vow)]
  $('#alJump').textContent=target==='vow'?'献礼已至 ›':tabs[target]+' ›'
  $('#alJump').dataset.tab=target
 }
 function refresh(){
  const tip=t.pending?'祭坛 · 献礼已至':s.queue.length?'制器 · '+smithName(t):'祭坛 · 器库 '+s.items.length
  if(gate.textContent!==tip)gate.textContent=tip
  if(pane.hidden)return
  if(view.xr?.active||document.body.classList.contains('forge-open')){close();return}
  $('#alRank').textContent=t.rankTitle+'　·　神格 '+t.divinity
  $('#alMana').textContent='神力　'+t.power.toFixed(1)+' / '+t.cap
  $('#alRate').textContent='每日 +'+Number(t.income.toFixed(2))+'　·　灵核 '+s.bag.core
  pane.querySelector('.al-track i').style.width=(100*t.power/t.cap)+'%'
  draw()
 }
 pane.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b||b.disabled)return
  if(b.id==='alCustom'){close();$('#edictOpen').click();$('#edictTabLabBtn').click();return}
  if(b.dataset.tab){
   feedback='';show(b.dataset.tab)
   if(b.dataset.goto)pane.querySelector('[data-rite="invoke-'+b.dataset.goto+'"]')?.closest('article')?.scrollIntoView({block:'nearest'})
   return
  }
  const entry=cmds[b.dataset.act];if(!entry)return
  const {k,c}=entry
  if(['use','sacrifice','attune'].includes(c.op)&&(armed!==k||performance.now()>=deadline)){
   armed=k;deadline=performance.now()+5000;draw();return
  }
  armed=''
  const result=rite(c)
  if(result.ok){
   feedback=result.msg;until=performance.now()+2600
   if(c.op==='sacrifice'||c.op==='attune'){
    show('divine')
    const key=result.element
    if(key)pane.querySelector('[data-rite="invoke-'+key+'"]')?.closest('article')?.scrollIntoView({block:'nearest'})
   }
   else refresh()
  }
 })
 return {refresh,show,close,toggle,aim,get open(){return !pane.hidden}}
}

