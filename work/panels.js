import {art,nebula,seasonArt,portrait} from './art.js'
import {stages,upgrades,effects,gifts} from './sim.js'
const $=s=>document.querySelector(s),text=(s,x)=>{const el=$(s);if(el&&el.textContent!==String(x))el.textContent=x}
const ink=['grain','wood','tool','bowl','people']
function lifeTags(t,i,p){
 const life=p?.life||t.people?.[i]?.life
 const age=life&&Number.isInteger(life.age)?life.age+'岁':''
 const traits=[]
 for(const x of life?.mind?.traits||[])if(typeof x==='string'&&x&&!traits.includes(x))traits.push(x)
 if(traits.length<2&&p?.trait&&!traits.includes(p.trait))traits.push(p.trait)
 return {age,trait:traits.slice(0,2).join(' ')}
}
export function hover(t,i,x,y){
 const el=$('#hover'),p=i===null||i===undefined?null:t.profile(i)
 if(!el)return
 el.hidden=!p;if(el.hidden)return
 const tags=lifeTags(t,i,p),name=t.nameOf?t.nameOf(i):p.name
 let details=document.createElement('span');details.textContent=p.action+'　效率 '+p.efficiency+'%';
 el.replaceChildren([name,tags.age,tags.trait].filter(Boolean).join('　'),details)
 el.style.left='0px';el.style.top='0px'
 const vw=innerWidth,vh=innerHeight,r=typeof el.getBoundingClientRect==='function'?el.getBoundingClientRect():null
 const w=(r&&r.width)||el.offsetWidth||200,h=(r&&r.height)||el.offsetHeight||56,pad=8,gap=16
 let left=x+gap,top=y+gap
 if(left+w>vw-pad)left=x-w-14
 if(top+h>vh-pad)top=y-h-14
 left=Math.max(pad,Math.min(vw-w-pad,left))
 top=Math.max(pad,Math.min(vh-h-pad,top))
 el.style.left=Math.round(left)+'px';el.style.top=Math.round(top)+'px'
}
export function attach(t,selected,pick,modal,toast){
 document.querySelectorAll('#stats i,.sigil').forEach(el=>el.innerHTML=art(el.dataset.icon))
 document.querySelectorAll('#jobs button').forEach((el,i)=>el.firstElementChild.outerHTML=art(ink[i]))
 $('#offerTitle i').innerHTML=art('bowl')
 nebula($('#nebula'))
 const teams=[[],[],[],[]]
 function group(i,save=false){
 if(save||!teams[i].length){
 if(!selected.size){toast('先选居民，再点击空位编组');return}
 teams[i]=[...selected];toast('已编入第 '+(i+1)+' 队 · '+selected.size+' 人')
 }else{pick(teams[i]);toast('第 '+(i+1)+' 队 · '+selected.size+' 人')}
 }
 teams.forEach((_,i)=>{let b=document.createElement('button');b.type='button';b.innerHTML=(i+1)+'<small>＋</small>';b.title='点击编组或选择该队，Shift 点击覆盖，右键解散编组';b.setAttribute('aria-label','第 '+(i+1)+' 队 · 空位');b.onclick=e=>group(i,e.shiftKey);b.oncontextmenu=e=>{e.preventDefault();teams[i]=[];toast('已解散第 '+(i+1)+' 队')};$('#squads').append(b)})
 document.addEventListener('keydown',e=>{const tg=e.target?.tagName;if($('dialog')?.open||e.repeat||e.altKey||e.metaKey||tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT'||e.target?.isContentEditable)return;
 let i=Number(e.key)-1;if(i>=0&&i<4){e.preventDefault();group(i,e.ctrlKey)}
 })
 let anchorSig=''
 function syncTopAnchor(){
  const bar=document.getElementById('divinityBar'),drawer=document.getElementById('divinityDrawer'),st=$('#stats')
  if(!bar||!st)return
  if(innerWidth<=820){
   if(anchorSig!=='m'){anchorSig='m';bar.style.left='';bar.style.top='';if(drawer){drawer.style.left='';drawer.style.top=''}}
   return
  }
  const sr=typeof st.getBoundingClientRect==='function'?st.getBoundingClientRect():null
  if(!sr||!sr.width||!sr.height)return
  const br=typeof bar.getBoundingClientRect==='function'?bar.getBoundingClientRect():null
  const cx=Math.round(sr.left+sr.width/2),top=Math.round(sr.bottom+6),bh=Math.round((br&&br.height)||26)
  const sig=cx+':'+top+':'+bh
  if(sig===anchorSig)return
  anchorSig=sig
  bar.style.left=cx+'px';bar.style.top=top+'px'
  if(drawer){drawer.style.left=cx+'px';drawer.style.top=(top+bh+6)+'px'}
 }
 window.addEventListener('resize',()=>{anchorSig='';syncTopAnchor()})
 $('#records').onclick=()=>{
 modal('<h2>北境编年史</h2><p>第 '+t.day+' 天 · '+(t.population??t.count)+' 名居民 · 已接纳 '+t.accepted+' 份献礼</p><div class="history"></div>')
 for(let l of t.logs){let item=document.createElement('div'),b=document.createElement('b');item.className='chron';b.textContent='第 '+l.d+' 天';item.append(b,l.msg);$('.history').append(item)}
 }
 $('#civil').onclick=()=>{
 modal('<h2>北境文明 · '+t.tradition+'</h2><div class="row">'+gifts.map((g,i)=>'<div class="relic sm">'+art(ink[i])+g+' × '+t.relic[i]+'</div>').join('')+'</div><p>'+t.traditionDetail+'。接纳最多的祭品决定传统，数量相同则形成共生传统。</p><div class="ladder">'+stages.map((s,i)=>'<div class="'+(i===t.level?'cur':t.level>i?'old':'new')+'">'+(i===t.level?'◆ ':i<t.level?'✓ ':'◇ ')+s+'　<small>'+upgrades[i]+' · '+effects[i]+'</small></div>').join('')+'</div>')
 }
 let prevSeason='',era=-1,who='',gift=-1
 return ()=>{
 syncTopAnchor()
 $('#stats').style.setProperty('--p',Math.round(t.power/t.cap*100)+'%')
 let s=t.season;
 if(s.id!==prevSeason){$('#panorama').innerHTML=seasonArt(s.id);prevSeason=s.id}
 text('#season',s.name);text('#daysLeft','还剩 '+s.days+' 天')
 text('#seasonInfo',s.id==='dry'&&!t.dry?'甘霖已缓解旱情':s.detail)
 text('#forestVal',Math.round(t.forest)+'%');$('#forestBar').style.width=t.forest+'%'
 text('#trees span',t.protect?'休养林地':'林木储量')
 if(t.level!==era){era=t.level;$('#eraTrack').innerHTML=stages.map((_,i)=>'<i class="'+(i<=era?'on':'')+'"></i>').join('')}
 if(!t.society){text('#trad',t.tradition+'传统');$('#civil').title=t.traditionDetail+' · 查看文明历程'}
 let k=t.pending?.kind??-1;if(k!==gift){gift=k;if(k>=0)$('#ready .row span').innerHTML=art(ink[k])}
 const cnt=selected.size;
 text('#teamTip',cnt?'点空位保存':'选人后点击保存')
 $('#individual').hidden=cnt!==1;$('#groupInfo').hidden=cnt<2;
 if(cnt===1){const i=selected.values().next().value,p=t.profile(i);if(p){const early=!!t.society&&t.level<2,life=t.people[i]?.life,sex=life?.sex==='f'||life?.sex==='m'?life.sex:'',tags=lifeTags(t,i,p),code=i+'-'+p.task+'-'+early+'-'+sex
 if(code!==who){who=code;$('#portrait').innerHTML=portrait(i,t.people[i].job,early,sex)}
 text('#trait',(p.clan?p.clan+' · ':'')+[tags.age,tags.trait,'擅长'+p.preferred].filter(Boolean).join(' · '));text('#action',p.action);text('#skills','熟练度 '+p.skill+'　效率 '+p.efficiency+'%');$('#skill').style.width=p.skill+'%'}
 }else if(cnt>1){
 let w=[0,0,0,0,0];for(let i of selected)if(t.people[i])w[t.people[i].job]++
 text('#groupInfo',['采粮','伐木','营建','供奉','集结'].map((j,i)=>w[i]?j+' '+w[i]:'').filter(Boolean).join('　'))
 }
 teams.forEach((a,i)=>{let b=$('#squads').children[i];if(!b)return;b.classList.toggle('stored',!!a.length);let q=a.length?String(a.length):'＋';if(b.lastElementChild.textContent!==q)b.lastElementChild.textContent=q;let tip=a.length?'第 '+(i+1)+' 队（'+a.length+' 人）· 点击选择，Shift 覆盖，右键解散':'点击编组或选择该队，Shift 点击覆盖，右键解散编组';if(b.title!==tip){b.title=tip;b.setAttribute('aria-label',a.length?'第 '+(i+1)+' 队 · '+a.length+' 人':'第 '+(i+1)+' 队 · 空位')}})
 }
}
