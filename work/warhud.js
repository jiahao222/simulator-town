// 潮生纪 · 桌面端神阶与诸神战争 HUD（仅创建/更新 DOM，不绑定玩法行为）
import { FACTIONS } from './factions.js';

const factionAt = (id) => (Number.isInteger(id) && Array.isArray(FACTIONS) ? FACTIONS[id] || null : null);

const REQ = [0, 1, 2, 4];
const COSTS = [5, 7, 10, 9];
const MIRACLES = ['甘霖', '巧工', '召民', '雷霆'];
const RANK_ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'];
const STANCE_COST = { guard: 4, hunt: 5, parley: 10 };
const STANCE_LABEL = { guard: '守城中', hunt: '出猎中', parley: '谈和生效' };

const SVG_ICONS = {
  thunder:
    '<path fill="#202e36" stroke="#a6b0ab" stroke-width=".9" d="M12 24C4.5 24 4.5 13 12 12C15 3.5 31 3 34 11.5C43.5 11.5 44.5 23.5 36.5 24Z"/>' +
    '<path fill="none" stroke="#e4dac4" stroke-width=".85" d="M10.5 17Q12.5 12.5 16.5 13.5Q20 7 26.5 9Q30.5 10 31.5 13.5" opacity=".7"/>' +
    '<path fill="#8c6838" stroke="#ede3cb" stroke-width=".85" d="M27.5 10L14.5 27.5H23.5L18.5 45L36.5 22.5H27L32.5 10Z"/>' +
    '<path fill="#e0bf7e" d="M27 12.5L18 25.5H25.2L21.5 39.5L33.5 23.8H26.2L30.2 12.5Z"/>' +
    '<path fill="#f3ebd8" d="M26.5 16.5L22 24.2H26L24.2 32.5L29.2 24.2H26Z"/>' +
    '<path fill="#c9a261" d="M9.5 31.5L10.5 34.5L13.5 35.5L10.5 36.5L9.5 39.5L8.5 36.5L5.5 35.5L8.5 34.5Z"/>',
  rainMini:
    '<path fill="#244046" stroke="#9eb2ab" stroke-width="1" d="M12 24.5C4.5 24.5 4.5 14 12.5 13C15 4.5 29 4 32 11.5C42 11 43.5 24 35.5 24.5Z"/>' +
    '<path fill="none" stroke="#e4ddd0" stroke-width=".9" d="M10.5 17.5Q12.5 13 16.5 14Q20 7.5 26 9.5" opacity=".75"/>' +
    '<path stroke="#d9d2c0" stroke-width="1.4" stroke-linecap="round" d="M16 28L12.5 37M24 28L20 39.5M32 28L28.5 37"/>',
  toolMini:
    '<path fill="#6d4f2e" stroke="#b89457" stroke-width=".9" d="M11 39L32 14L36.5 18L15.5 43Z"/>' +
    '<path fill="#8e8a7f" stroke="#e4dcc8" stroke-width=".9" d="M10 11L15 6L25 11L39 20L39.5 28L33.5 31L21 20L13 15Z"/>' +
    '<path fill="#d4cbb8" d="M10 11L15 6L25 11L39 20L33 24L20 14Z"/>',
  peopleMini:
    '<circle fill="#8a6c44" stroke="#cfc6b3" stroke-width=".75" cx="12.5" cy="18.5" r="4.6"/>' +
    '<circle fill="#8a6c44" stroke="#cfc6b3" stroke-width=".75" cx="35.5" cy="18.5" r="4.6"/>' +
    '<path fill="#264045" stroke="#b69054" stroke-width=".95" d="M7 41Q7 25.5 24 25.5Q41 25.5 41 41Z"/>' +
    '<circle fill="#d8b56d" stroke="#ede5d0" stroke-width=".95" cx="24" cy="15.5" r="6.2"/>',
  crest:
    '<path fill="#9c7a45" d="M24 3L29.5 15.5L43 18L33.5 27L35.5 41.5L24 34.5L12.5 41.5L14.5 27L5 18L18.5 15.5Z" opacity=".28"/>' +
    '<path fill="none" stroke="#d9b775" stroke-width="1.5" d="M24 4.5L39.5 24L24 43.5L8.5 24Z"/>' +
    '<path fill="#ede3cb" d="M24 2L25.8 7.2L24 9.5L22.2 7.2Z" opacity=".88"/>',
  raid:
    '<path fill="#5d1f1b" stroke="#c99f5c" stroke-width="1.15" d="M10 6H38L34.5 28.5L24 42.5L13.5 28.5Z"/>' +
    '<path fill="#8e3129" d="M14.5 9.5H33.5L30.8 26L24 36.5L17.2 26Z"/>' +
    '<path fill="none" stroke="#ede4cf" stroke-width="2.6" stroke-linecap="round" d="M14.5 14L33.5 33M33.5 14L14.5 33"/>' +
    '<path fill="#d8b46d" d="M24 14L27.8 23.5L24 30L20.2 23.5Z"/>',
  demand:
    '<path fill="#8c693d" d="M10 6.5H13.5V43H10Z"/>' +
    '<path fill="#6e4b23" stroke="#d5ae68" stroke-width="1" d="M13.5 9L39 14L31.5 23.5L39 32.5L13.5 30.5Z"/>' +
    '<path fill="#b98a45" d="M15.5 12L32.5 15.8L27 23L32.5 29L15.5 27.6Z"/>' +
    '<path fill="#efe4cb" d="M21.5 16L23 19.5L26.5 20.8L23 22L21.5 25.5L20 22L16.5 20.8L20 19.5Z"/>',
  hostile:
    '<path fill="#5c4734" d="M10 6.5H13.5V43H10Z"/>' +
    '<path fill="#5a2923" stroke="#b66b56" stroke-width=".95" d="M13.5 10L38 15L31 23.5L38 32L13.5 30Z"/>' +
    '<path fill="#964937" d="M15.5 13L31.5 16.5L26.5 23L31.5 28L15.5 26.8Z"/>' +
    '<path fill="#e3cfb1" d="M21 16.5L25 21.5L21 26.5L18 21.5Z"/>',
  watch:
    '<path fill="#5f6b69" d="M10 6.5H13.5V43H10Z"/>' +
    '<path fill="#263b40" stroke="#9ea8a1" stroke-width=".95" d="M13.5 10L37 15L30.5 23L37 31L13.5 29Z"/>' +
    '<path fill="#455f63" d="M15.5 13L31 16.5L26.5 22.8L31 27L15.5 25.8Z"/>' +
    '<circle fill="#dcd6c4" cx="21.5" cy="21" r="2.4"/>',
  truce:
    '<path fill="#1d4440" stroke="#85afa3" stroke-width="1.15" d="M24 6C34.5 8 40.5 17.5 38.5 29.5C33 37.5 24 42.5 24 42.5C24 42.5 15 37.5 9.5 29.5C7.5 17.5 13.5 8 24 6Z"/>' +
    '<path fill="#34665d" d="M24 10C31.5 12 35.5 19.5 33.8 27.5C30 33.5 24 37.5 24 37.5C24 37.5 18 33.5 14.2 27.5C12.5 19.5 16.5 12 24 10Z"/>' +
    '<path fill="#e7e0ce" d="M24 15Q29.5 20.5 24 32.5Q18.5 20.5 24 15Z"/>' +
    '<path stroke="#1d4440" stroke-width=".9" d="M24 16.5V31.5"/>',
  wolf:
    '<path fill="#6d563c" stroke="#cfc3a8" stroke-width=".9" d="M8.5 22L13 8.5L20 15L29 14L35.5 7.5L39.5 21L34.5 34L24 41L13.5 33.5Z"/>' +
    '<path fill="#a38255" d="M13 8.5L20 15L24 39L13.5 33.5L8.5 22Z"/>' +
    '<path fill="#efe6d1" d="M17.5 22L21 23.8L19 26.5ZM30.5 22L27 23.8L29 26.5Z"/>' +
    '<path fill="#261b13" d="M22 30H26L24 34Z"/>',
  raider:
    '<path fill="#3c3c3e" stroke="#b6a896" stroke-width=".95" d="M12.5 28C12.5 16 17.5 11.5 24 11.5C30.5 11.5 35.5 16 35.5 28L32.5 40H15.5Z"/>' +
    '<path fill="#8e362c" d="M13 13.5L6 6.5L17 18ZM35 13.5L42 6.5L31 18Z"/>' +
    '<path fill="#d2ab64" d="M17 24H31L29 28.5H19Z"/>' +
    '<path fill="#7c7c79" d="M22.2 11.5H25.8V24H22.2Z"/>',
  boss:
    '<path fill="#3b1919" stroke="#d5ae68" stroke-width="1" d="M8.5 10.5L16 18L24 7.5L32 18L39.5 10.5L37.5 30L24 42.5L10.5 30Z"/>' +
    '<path fill="#8f3129" d="M12.5 16.5L18.5 22L24 12.5L29.5 22L35.5 16.5L33.8 29L24 38.5L14.2 29Z"/>' +
    '<path fill="#e8cd93" d="M17.5 24L22 26.8L19.5 29.8ZM30.5 24L26 26.8L28.5 29.8Z"/>' +
    '<path fill="#d5ae68" d="M24 2L26 8L24 11L22 8Z"/>',
  shield:
    '<path fill="#1e3d3d" stroke="#b69254" stroke-width="1.1" d="M24 5.5L39.5 12V25C39.5 34.5 32 41.5 24 44.5C16 41.5 8.5 34.5 8.5 25V12Z"/>' +
    '<path fill="#456f66" d="M24 9.5L35.5 14V24C35.5 31.5 30 36.8 24 39.5C18 36.8 12.5 31.5 12.5 24V14Z"/>' +
    '<path fill="#ebe2cc" d="M22.5 15H25.5V33.5H22.5ZM16.5 21.5H31.5V24.5H16.5Z"/>',
  flag:
    '<path fill="#8c693d" d="M11 6H14.5V43H11Z"/>' +
    '<path fill="#8f352b" stroke="#d5ae68" stroke-width=".95" d="M14.5 8.5H39L32 18L39 27.5H14.5Z"/>' +
    '<path fill="#d8b46d" d="M20 13.5H28.5L24.5 18L28.5 22.5H20Z"/>',
  guard:
    '<path fill="#1d3c3d" stroke="#c9a261" stroke-width="1.15" d="M24 5L39.5 11.5V24C39.5 33.8 32 41 24 44C16 41 8.5 33.8 8.5 24V11.5Z"/>' +
    '<path fill="#48756a" d="M24 9L34.5 13.5V23.5C34.5 31 29.2 36.2 24 38.8V9Z"/>' +
    '<path fill="#ede4cf" d="M22.8 15H25.2V33H22.8ZM17 22H31V24.2H17Z"/>',
  hunt:
    '<path fill="#6d4b2a" stroke="#c9a261" stroke-width=".7" d="M10.5 38L33.5 12.5L37.5 15.5L14.5 41Z"/>' +
    '<path fill="#c49c58" stroke="#ede3cb" stroke-width=".8" d="M29 7.5L42.5 5.5L39.5 19L34.5 14Z"/>' +
    '<path d="M12 10.5Q27.5 9.5 35.5 24" fill="none" stroke="#a84938" stroke-width="2.2" stroke-linecap="round"/>' +
    '<path fill="#96392e" d="M10.5 34L15 38.5L9 42Z"/>',
  parley:
    '<path fill="#8c6b3f" stroke="#d8b56d" stroke-width=".9" d="M10 10H34C37 10 39 12 39 15V33C39 36 37 38 34 38H10Z"/>' +
    '<path fill="#e3d6b8" d="M13 13H34V35H13Z"/>' +
    '<circle fill="#8c3229" stroke="#d8b56d" stroke-width=".9" cx="24" cy="24" r="7"/>' +
    '<path d="M21 24L23.5 26.5L28 21.5" stroke="#f0e6d0" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  kill:
    '<path fill="#b68f4f" d="M24 6.5L27.8 19.2L40.5 24L27.8 28.8L24 41.5L20.2 28.8L7.5 24L20.2 19.2Z"/>' +
    '<path fill="#ede4ce" d="M24 14L26 21L33 24L26 27L24 34L22 27L15 24L22 21Z"/>',
};

const svgIcon = (k, cls = 'art') =>
  '<svg class="' + cls + '" viewBox="0 0 48 48" aria-hidden="true">' + (SVG_ICONS[k] || '') + '</svg>';

const MIRACLE_ICONS = ['rainMini', 'toolMini', 'peopleMini', 'thunder'];

function setText(el, val) {
  const s = String(val);
  if (el && el.textContent !== s) el.textContent = s;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtLeft(sec) {
  const n = Math.max(0, Math.ceil(sec));
  return n >= 60 ? Math.floor(n / 60) + '分' + (n % 60 ? (n % 60) + '秒' : '') : n + '秒';
}

export function attachWar(t) {
  // 1) 在现有 #dock 中 #a2 之后补上 #a3 雷霆按钮（保持与 #a0..#a2 完全一致的结构）
  const dock = document.getElementById('dock');
  if (dock && !document.getElementById('a3')) {
    const a3 = document.createElement('button');
    a3.id = 'a3';
    a3.className = 'ability';
    a3.innerHTML =
      '<span class="sigil" style="color:#d5ae68">' +
      svgIcon('thunder', 'art') +
      '</span><span><b>雷霆</b><small></small></span>';
    const a2 = document.getElementById('a2');
    if (a2 && a2.nextSibling) dock.insertBefore(a3, a2.nextSibling);
    else dock.appendChild(a3);
  }

  // 2) 神阶铭牌 + 可展开详卡
  const divBar = document.createElement('button');
  divBar.id = 'divinityBar';
  divBar.type = 'button';
  divBar.setAttribute('aria-expanded', 'false');
  divBar.setAttribute('aria-controls', 'divinityDrawer');
  divBar.title = '点击查看神阶与神格进度';
  divBar.innerHTML =
    '<span class="div-crest">' +
    svgIcon('crest', '') +
    '<span class="div-num" id="divNum">Ⅰ</span></span>' +
    '<span class="div-meta"><b id="divTitle">听潮</b><span class="div-pts"><em id="divPts">0</em><span id="divNext">/1 神格</span></span></span>' +
    '<span class="div-track" aria-hidden="true"><span class="div-rail"><i id="divFill"></i></span>' +
    '<i class="div-node" data-i="0"></i><i class="div-node" data-i="1"></i><i class="div-node" data-i="2"></i><i class="div-node" data-i="3"></i></span>' +
    '<svg class="div-caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6L8 10L12 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const divDrawer = document.createElement('div');
  divDrawer.id = 'divinityDrawer';
  divDrawer.hidden = true;
  divDrawer.innerHTML =
    '<div class="div-head"><h4>神阶 · 神格进阶</h4><span id="divHeadInfo"></span></div>' +
    '<div class="div-tiers">' +
    MIRACLES.map(
      (name, i) =>
        '<div class="div-tier" data-tier="' + i + '">' +
        svgIcon(MIRACLE_ICONS[i], '') +
        '<b>' + name + '</b>' +
        '<span class="div-req">' + RANK_ROMAN[i] + '阶 · ' + REQ[i] + '神格</span>' +
        '<span class="div-state" id="divTierState' + i + '"></span>' +
        '</div>'
    ).join('') +
    '</div>' +
    '<div class="div-foot"><span>接纳献礼 <em>+1</em> · 击杀首领 <em>+2</em></span><span id="divCostHint">神力 5 / 7 / 10 / 9</span></div>';

  // 3) 战况与敌神指挥板（含 #warFocus, #guard, #hunt, #parley）
  const societyOn = !!t?.society;
  const warDock = document.createElement('section');
  warDock.id = 'warDock';
  warDock.setAttribute('aria-label', societyOn ? '敌神战况与应对' : '烬旗部战况与应对');
  warDock.innerHTML =
    '<div class="war-head">' +
    '<span class="war-emblem" id="warEmblem">' + svgIcon('watch', '') + '</span>' +
    '<div class="war-title">' +
    '<div class="war-title-row"><span class="war-name" id="warName">边境观望</span><span class="war-chip watch" id="warChip">观望</span></div>' +
    '<span class="war-sub" id="warSub">' + (societyOn ? '敌神观望中' : '烬旗部观望中') + '</span>' +
    '</div>' +
    '<div class="war-hbtns">' +
    '<button id="warFocus" class="war-ibtn" type="button" title="定位首要威胁或' + (societyOn ? '敌神' : '烬旗部') + '" aria-label="定位首要威胁或' + (societyOn ? '敌神' : '烬旗部') + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5V6M12 18V21.5M2.5 12H6M18 12H21.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>' +
    '</button>' +
    '<button id="warToggle" class="war-ibtn" type="button" aria-expanded="true" aria-controls="warBody" title="折叠或展开战况面板" aria-label="折叠或展开战况面板">' +
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10L8 6L12 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
    '</button>' +
    '</div></div>' +
    '<div id="warBody">' +
    '<div id="warBoss" hidden>' +
    '<div class="war-boss-row"><span class="war-boss-label">' + svgIcon('boss', '') + '<span id="warBossName">兽王</span></span><span class="war-boss-hp" id="warBossHp">0/0</span></div>' +
    '<div class="war-boss-track"><i id="warBossBar"></i></div>' +
    '</div>' +
    '<div class="war-counts">' +
    '<span class="war-u zero" id="wuWolf" title="荒狼">' + svgIcon('wolf', '') + '<span>0</span></span>' +
    '<span class="war-u zero" id="wuRaider" title="' + (societyOn ? '敌神掠手' : '烬旗掠手') + '">' + svgIcon('raider', '') + '<span>0</span></span>' +
    '<span class="war-u boss zero" id="wuBoss" title="首领">' + svgIcon('boss', '') + '<span>0</span></span>' +
    '<span class="war-u def zero" id="wuDef" title="迎敌居民">' + svgIcon('shield', '') + '<span>0</span></span>' +
    '<span class="war-u kill" id="wuKill" title="击退 / 首领">' + svgIcon('kill', '') + '<span>0</span></span>' +
    '</div>' +
    '<div class="war-meters">' +
    '<div class="war-meter"><div class="war-meter-top"><span>' + svgIcon('shield', '') + '耐久</span><b id="warIntVal">100%</b></div><div class="war-track"><i id="warIntBar"></i></div></div>' +
    '<div class="war-meter"><div class="war-meter-top"><span>' + svgIcon('flag', '') + '<span id="warRelLabel">' + (societyOn ? '敌神' : '烬旗') + '</span></span><b id="warRelVal">50</b></div><div class="war-track"><i id="warRelBar"></i></div></div>' +
    '</div>' +
    '<div class="war-radar">' +
    '<div class="war-detail" id="warDetail"></div>' +
    '<div class="war-map" id="warMap" title="威胁方位简图"><svg viewBox="0 0 64 24" aria-hidden="true"><circle cx="32" cy="12" r="2.1" fill="#7fa89b"/><ellipse cx="32" cy="12" rx="22" ry="8.2" fill="none" stroke="#c8b48a38" stroke-width=".7" stroke-dasharray="2 2"/><g id="warDots"></g></svg></div>' +
    '</div>' +
    '</div>' +
    '<div id="warActions">' +
    '<button id="guard" type="button" title="耗费 4 木：即时修复 10 点聚落耐久并减轻后续损失">' + svgIcon('guard', '') + '<b>守城</b><small id="guardSub">4木·修10</small></button>' +
    '<button id="hunt" type="button" title="耗费 5 粮：全域提升迎敌伤害">' + svgIcon('hunt', '') + '<b>出猎</b><small id="huntSub">5粮·增伤</small></button>' +
    '<button id="parley" type="button" title="耗费 10 粮：获得 3 天停战并提升' + (societyOn ? '敌神' : '烬旗') + '关系">' + svgIcon('parley', '') + '<b>谈和</b><small id="parleySub">10粮·3天</small></button>' +
    '</div>';

  document.body.append(divBar, divDrawer, warDock);

  // ── 面板自身折叠交互（不触碰 #a3/#guard/#hunt/#parley/#warFocus 点击） ──
  const toggleDrawer = (open) => {
    const next = open === undefined ? divDrawer.hidden : !!open;
    divDrawer.hidden = !next;
    divBar.setAttribute('aria-expanded', String(next));
  };
  divBar.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDrawer();
  });
  document.addEventListener('click', (e) => {
    if (!divDrawer.hidden && !divDrawer.contains(e.target) && !divBar.contains(e.target)) {
      toggleDrawer(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !divDrawer.hidden) toggleDrawer(false);
  });

  const warToggle = warDock.querySelector('#warToggle');
  warToggle.addEventListener('click', () => {
    const collapsed = warDock.classList.toggle('collapsed');
    warToggle.setAttribute('aria-expanded', String(!collapsed));
    lastLayoutSig = '';
    placeWarDock();
  });

  // ── 缓存元素引用 ──
  const $el = (id) => document.getElementById(id);
  const dom = {
    divNum: $el('divNum'),
    divTitle: $el('divTitle'),
    divPts: $el('divPts'),
    divNext: $el('divNext'),
    divFill: $el('divFill'),
    divHeadInfo: $el('divHeadInfo'),
    divNodes: [...divBar.querySelectorAll('.div-node')],
    divTiers: [...divDrawer.querySelectorAll('.div-tier')],
    divTierStates: MIRACLES.map((_, i) => $el('divTierState' + i)),
    warEmblem: $el('warEmblem'),
    warFocus: $el('warFocus'),
    warName: $el('warName'),
    warChip: $el('warChip'),
    warSub: $el('warSub'),
    warBoss: $el('warBoss'),
    warBossHp: $el('warBossHp'),
    warBossName: $el('warBossName'),
    warBossBar: $el('warBossBar'),
    wuWolf: $el('wuWolf'),
    wuRaider: $el('wuRaider'),
    wuBoss: $el('wuBoss'),
    wuDef: $el('wuDef'),
    wuKill: $el('wuKill'),
    warDots: $el('warDots'),
    warIntVal: $el('warIntVal'),
    warIntBar: $el('warIntBar'),
    warRelLabel: $el('warRelLabel'),
    warRelVal: $el('warRelVal'),
    warRelBar: $el('warRelBar'),
    warDetail: $el('warDetail'),
    guard: $el('guard'),
    hunt: $el('hunt'),
    parley: $el('parley'),
    guardSub: $el('guardSub'),
    huntSub: $el('huntSub'),
    parleySub: $el('parleySub'),
    leftPanel: $el('left'),
    pickPanel: $el('pick'),
    journalPanel: $el('journal'),
  };

  let prevRank = -1;
  let prevEnemyMode = '';
  let prevDotsSig = '';
  let prevBossHit = false;
  let ascendTimer = null;
  let lastLayoutSig = '';

  function placeWarDock() {
    if (innerWidth <= 820) {
      const pickVisible = dom.pickPanel && !dom.pickPanel.hidden;
      const pickRect = pickVisible ? dom.pickPanel.getBoundingClientRect() : null;
      const panelEl = $el('panel');
      const panelTop = panelEl ? panelEl.getBoundingClientRect().top : innerHeight - 240;
      let mTop = 126;
      let mWidth = Math.min(206, Math.max(152, Math.floor(innerWidth * 0.46)));
      let tight = false;
      if (pickRect && innerWidth < 460 && pickRect.right + mWidth + 14 > innerWidth) {
        mTop = Math.round(pickRect.bottom + 8);
        mWidth = Math.min(248, innerWidth - 20);
        tight = true;
      }
      const mMaxH = Math.max(108, Math.round(panelTop - mTop - 8));
      if (mMaxH < 176) tight = true;
      const sig = 'm:' + innerWidth + ':' + mTop + ':' + mWidth + ':' + mMaxH + ':' + (tight ? 1 : 0);
      if (sig === lastLayoutSig) return;
      lastLayoutSig = sig;
      warDock.classList.toggle('war-tight', tight);
      warDock.style.left = '';
      warDock.style.right = '3%';
      warDock.style.top = mTop + 'px';
      warDock.style.width = mWidth + 'px';
      warDock.style.maxHeight = mMaxH + 'px';
      return;
    }
    const leftRect = dom.leftPanel ? dom.leftPanel.getBoundingClientRect() : null;
    const jEl = dom.journalPanel;
    const jVisible = jEl && getComputedStyle(jEl).display !== 'none';
    const jTop = jVisible ? jEl.getBoundingClientRect().top : innerHeight - 16;
    const topPos = leftRect ? Math.round(Math.max(76, leftRect.bottom + 8)) : 440;
    const leftPos = leftRect ? Math.round(leftRect.left) : 28;
    const widthVal = leftRect ? clamp(Math.round(leftRect.width), 196, 266) : 238;
    const maxH = Math.max(98, Math.round(jTop - topPos - 8));
    const tight = maxH < (warDock.classList.contains('has-boss') ? 240 : 212);
    const sig = innerWidth + ':' + innerHeight + ':' + topPos + ':' + leftPos + ':' + widthVal + ':' + maxH + ':' + (tight ? 1 : 0) + ':' + (warDock.classList.contains('has-boss') ? 1 : 0);
    if (sig === lastLayoutSig) return;
    lastLayoutSig = sig;
    warDock.classList.toggle('war-tight', tight);
    warDock.style.right = '';
    warDock.style.left = leftPos + 'px';
    warDock.style.top = topPos + 'px';
    warDock.style.width = widthVal + 'px';
    warDock.style.maxHeight = maxH + 'px';
  }

  window.addEventListener('resize', () => {
    lastLayoutSig = '';
    placeWarDock();
  });

  function updateDivinity() {
    const rank = clamp(Math.round(Number(t.rank) || 1), 1, 4);
    const divinity = Math.max(0, Math.floor(Number(t.divinity) || 0));
    const title = t.rankTitle || ['火种守护者', '密林守望者', '海潮之主', '风暴之王'][rank - 1];

    if (prevRank > 0 && rank > prevRank) {
      divBar.classList.remove('div-ascend');
      void divBar.offsetWidth;
      divBar.classList.add('div-ascend');
      clearTimeout(ascendTimer);
      ascendTimer = setTimeout(() => divBar.classList.remove('div-ascend'), 1750);
    }
    prevRank = rank;

    divBar.dataset.rank = String(rank);
    setText(dom.divNum, RANK_ROMAN[rank - 1]);
    setText(dom.divTitle, title);
    setText(dom.divPts, divinity);
    const maxReq = REQ[REQ.length - 1];
    setText(dom.divNext, rank >= 4 ? ' 满阶' : '/' + REQ[rank] + ' 神格');
    setText(dom.divHeadInfo, RANK_ROMAN[rank - 1] + '阶 · ' + title + '（' + divinity + '/' + maxReq + ' 神格）');

    // 计算 4 节点等距轨道上的连续填充百分比
    let fillPct = 100;
    if (rank < 4) {
      const lo = REQ[rank - 1];
      const hi = REQ[rank];
      const seg = hi > lo ? clamp((divinity - lo) / (hi - lo), 0, 1) : 1;
      fillPct = ((rank - 1 + seg) / 3) * 100;
    }
    dom.divFill.style.width = fillPct.toFixed(1) + '%';

    dom.divNodes.forEach((n, i) => {
      n.classList.toggle('on', i < rank);
      n.classList.toggle('cur', i === rank - 1);
    });

    for (let i = 0; i < 4; i++) {
      const unlocked = typeof t.unlocked === 'function' ? !!t.unlocked(i) : rank >= i + 1;
      const canCast = typeof t.canCast === 'function' ? !!t.canCast(i) : false;
      const tier = dom.divTiers[i];
      tier.classList.toggle('on', unlocked);
      tier.classList.toggle('cur', i === rank - 1);
      tier.classList.toggle('locked', !unlocked);
      tier.classList.toggle('ready', unlocked && canCast);
      setText(
        dom.divTierStates[i],
        !unlocked
          ? '差 ' + Math.max(1, REQ[i] - divinity) + ' 神格'
          : canCast
          ? '可施 · ' + COSTS[i] + '神力'
          : '已解 · ' + COSTS[i] + '神力'
      );

      // 仅切换样式类，绝不修改 #a0..#a3 的 disabled 与 small 文本
      const btn = document.getElementById('a' + i);
      if (btn) {
        btn.classList.toggle('war-locked', !unlocked);
        if (i === 3) btn.classList.toggle('war-ready', unlocked && canCast);
      }
    }
  }

  function updateWar() {
    const w = t.war || {};
    const soc = !!t.society;
    const attackerId = Number.isInteger(w.attacker) ? w.attacker : null;
    const attacker = factionAt(attackerId);
    const enemyShort = attacker ? attacker.god : '敌神';
    const enemyLabel = attacker ? attacker.name + '·' + attacker.god : '敌神';
    const enemyTone = attacker ? attacker.color : '#c4864b';
    const enemyText = (str) =>
      soc ? String(str ?? '').replace(/烬旗部/g, enemyLabel).replace(/烬旗/g, enemyShort) : String(str ?? '');
    // 社会模式下战况与提示均以实际敌神为准；旧存档保留烬旗部称谓
    const focusTarget = soc ? '敌神' : '烬旗部';
    warDock.setAttribute('aria-label', soc ? '敌神战况与应对' : '烬旗部战况与应对');
    if (dom.warFocus) {
      const ft = '定位首要威胁或' + focusTarget;
      if (dom.warFocus.title !== ft) dom.warFocus.title = ft;
      dom.warFocus.setAttribute('aria-label', ft);
    }
    if (dom.wuRaider) {
      const rt = soc ? '敌神掠手' : '烬旗掠手';
      if (dom.wuRaider.title !== rt) dom.wuRaider.title = rt;
    }
    if (dom.parley) {
      const pt = '耗费 10 粮：获得 3 天停战并提升' + focusTarget + '关系';
      if (dom.parley.title !== pt) dom.parley.title = pt;
    }
    if (dom.warRelLabel) setText(dom.warRelLabel, soc ? enemyShort : '烬旗');
    const now = Number(t.time) || 0;
    const rawEnemy = w.enemy === 'raid' || w.enemy === 'demand' || w.enemy === 'truce' ? w.enemy : 'demand';
    const stance = w.stance === 'guard' || w.stance === 'hunt' || w.stance === 'parley' ? w.stance : '';
    const integrity = clamp(Math.round(Number(w.integrity ?? 100)), 0, 100);
    const relation = clamp(Math.round(Number(w.relation ?? 50)), 0, 100);
    const kills = Math.max(0, Math.floor(Number(w.kills) || 0));
    const bossKills = Math.max(0, Math.floor(Number(w.bossKills) || 0));
    const defenders = Math.max(0, Math.floor(Number(w.defenders) || 0));
    const deadline = Number(w.deadline) || 0;
    const truceUntil = Number(w.truceUntil) || 0;
    const demandUntil = Number(w.demandUntil) || 0;
    const stanceLeft = Math.max(0, deadline - now);
    const truceLeft = Math.max(0, truceUntil - now);
    const demandLeft = Math.max(0, demandUntil - now);
    const units = Array.isArray(w.units) ? w.units : [];
    const focusId = w.focus ?? null;

    // 统计存活且未撤退的真实威胁（忽略 u.dead 与 u.retreat）
    let wolfCnt = 0, raiderCnt = 0, bossCnt = 0;
    let bossUnit = null;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u || u.dead || u.retreat) continue;
      if (u.kind === 'wolf') wolfCnt++;
      else if (u.kind === 'raider') raiderCnt++;
      else if (u.kind === 'boss') {
        bossCnt++;
        if (!bossUnit || u.id === focusId || u.hp > bossUnit.hp) bossUnit = u;
      }
    }
    const activeRaiders = raiderCnt + bossCnt;

    // 细化敌对态势：未触发索贡(demandUntil<=t.time)显示「观望」；raid 无存活进攻掠兵显示「敌对」
    let enemyMode = 'watch';
    let chipLabel = '观望';
    if (rawEnemy === 'truce' || truceLeft > 0) {
      if (rawEnemy === 'raid' && activeRaiders > 0) {
        enemyMode = 'raid';
        chipLabel = '袭掠';
      } else {
        enemyMode = 'truce';
        chipLabel = '停战';
      }
    } else if (rawEnemy === 'raid') {
      if (activeRaiders > 0) {
        enemyMode = 'raid';
        chipLabel = '袭掠';
      } else {
        enemyMode = 'hostile';
        chipLabel = '敌对';
      }
    } else if (rawEnemy === 'demand') {
      if (demandLeft > 0) {
        enemyMode = 'demand';
        chipLabel = '索贡';
      } else {
        enemyMode = 'watch';
        chipLabel = '观望';
      }
    }

    // 敌情状态徽记
    warDock.classList.toggle('is-raid', enemyMode === 'raid');
    warDock.classList.toggle('is-hostile', enemyMode === 'hostile');
    warDock.classList.toggle('is-demand', enemyMode === 'demand');
    warDock.classList.toggle('is-watch', enemyMode === 'watch');
    warDock.classList.toggle('is-truce', enemyMode === 'truce');
    if (enemyMode !== prevEnemyMode) {
      prevEnemyMode = enemyMode;
      dom.warEmblem.innerHTML = svgIcon(enemyMode, '');
      dom.warChip.className = 'war-chip ' + enemyMode;
      setText(dom.warChip, chipLabel);
    }

    const fallbackName = soc
      ? enemyMode === 'raid'
        ? enemyLabel + '来袭'
        : enemyMode === 'hostile'
        ? enemyLabel + '敌对'
        : enemyMode === 'demand'
        ? enemyLabel + '索贡'
        : enemyMode === 'truce'
        ? '停战盟约'
        : enemyLabel + '观望'
      : enemyMode === 'raid'
      ? '烬旗来袭'
      : enemyMode === 'hostile'
      ? '烬旗敌对'
      : enemyMode === 'demand'
      ? '烬旗索贡'
      : enemyMode === 'truce'
      ? '停战盟约'
      : '烬旗观望';
    const fullName = (soc ? enemyText(w.name) : w.name) || fallbackName;
    const bossTagMatch = bossUnit ? fullName.match(/\s*·\s*(来袭|咆哮|蓄力|飞扑|震地|狂暴)$/) : null;
    const bossTag = bossTagMatch && bossTagMatch[1] !== '来袭' ? bossTagMatch[1] : '';
    const shownName = bossTagMatch ? fullName.slice(0, bossTagMatch.index) : fullName;
    setText(dom.warName, shownName);
    if (dom.warName.title !== fullName) dom.warName.title = fullName;
    const subTxt =
      truceLeft > 0
        ? '停战余 ' + fmtLeft(truceLeft) + ' · 好感 ' + relation
        : demandLeft > 0 && enemyMode === 'demand'
        ? '索贡余 ' + fmtLeft(demandLeft) + ' · 好感 ' + relation
        : stance && stanceLeft > 0
        ? STANCE_LABEL[stance] + ' · 余 ' + fmtLeft(stanceLeft)
        : defenders > 0
        ? defenders + ' 人正在迎敌'
        : '好感 ' + relation + ' · 耐久 ' + integrity + '%';
    setText(dom.warSub, subTxt);

    // Boss 血条
    warDock.classList.toggle('has-boss', !!bossUnit);
    dom.warBoss.hidden = !bossUnit;
    if (bossUnit) {
      const mhp = Math.max(1, Number(bossUnit.maxHp) || 1);
      const hp = clamp(Math.ceil(Number(bossUnit.hp) || 0), 0, mhp);
      const bossLabel = (bossUnit.name || '兽王') + (bossTag ? ' · ' + bossTag : '');
      setText(dom.warBossName, bossLabel);
      if (dom.warBossName.title !== fullName) dom.warBossName.title = fullName;
      setText(dom.warBossHp, hp + '/' + mhp);
      dom.warBossBar.style.width = ((hp / mhp) * 100).toFixed(1) + '%';
      const hitNow = !!bossUnit.hit;
      if (hitNow && !prevBossHit) {
        dom.warBoss.classList.remove('is-hit');
        void dom.warBoss.offsetWidth;
        dom.warBoss.classList.add('is-hit');
      }
      prevBossHit = hitNow;
    } else {
      prevBossHit = false;
    }

    // 单位计数徽章（单行 5 等分，永不折行）
    const updChip = (el, n, label) => {
      el.classList.toggle('zero', n === 0);
      setText(el.lastElementChild, label != null ? label : n);
    };
    updChip(dom.wuWolf, wolfCnt);
    updChip(dom.wuRaider, raiderCnt);
    updChip(dom.wuBoss, bossCnt);
    updChip(dom.wuDef, defenders);
    setText(dom.wuKill.lastElementChild, bossKills > 0 ? kills + '/' + bossKills : String(kills));

    // 迷你威胁方位图（撤退与阵亡单位弱化显示且不标焦点环）
    let dotsSig = soc ? enemyTone : '';
    const dots = [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u) continue;
      const cx = clamp(32 + (Number(u.x) || 0) * 18, 4, 60).toFixed(1);
      const cy = clamp(12 - ((Number(u.y) || 0) - 0.35) * 10, 3, 21).toFixed(1);
      const inert = !!(u.dead || u.retreat);
      const isFocus = u.id === focusId && !inert;
      const st = u.dead ? 'd' : u.retreat ? 'r' : u.hit ? 'h' : isFocus ? 'f' : 'a';
      dotsSig += u.id + u.kind[0] + cx + cy + st + '|';
      const fill = u.dead
        ? '#7b848244'
        : u.retreat
        ? '#7b848278'
        : u.hit
        ? '#f2ead6'
        : u.kind === 'boss'
        ? '#c2493b'
        : u.kind === 'raider'
        ? (soc ? enemyTone : '#c4864b')
        : '#b09a6e';
      const r = u.kind === 'boss' ? 2.9 : u.kind === 'raider' ? 2.0 : 1.6;
      if (isFocus) {
        dots.push(
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + 2.0) + '" fill="none" stroke="#d5ae68" stroke-width=".9" opacity=".9"/>'
        );
      }
      dots.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"/>');
    }
    if (dotsSig !== prevDotsSig) {
      prevDotsSig = dotsSig;
      dom.warDots.innerHTML = dots.join('');
    }

    // 耐久与关系条
    setText(dom.warIntVal, integrity + '%');
    dom.warIntBar.style.width = integrity + '%';
    dom.warIntBar.classList.toggle('warn', integrity < 65 && integrity >= 35);
    dom.warIntBar.classList.toggle('crit', integrity < 35);
    setText(dom.warRelVal, relation);
    dom.warRelBar.style.width = relation + '%';

    // 简短提示文字
    const detailTxt =
      stance && stanceLeft > 0
        ? STANCE_LABEL[stance] + ' · 生效余 ' + fmtLeft(stanceLeft) + (w.detail ? ' · ' + enemyText(w.detail) : '')
        : enemyText(w.detail) || (soc ? '点选守城、出猎或谈和以应对' + enemyLabel : '点选守城、出猎或谈和以应对烬旗部');
    setText(dom.warDetail, detailTxt);
    dom.warDetail.title = detailTxt;
    dom.warDetail.classList.toggle('active', stanceLeft > 0);

    // 策略按钮视觉状态（不设置 disabled，确保点击交由 main.js 统一反馈）
    const food = Number(t.food) || 0;
    const wood = Number(t.wood) || 0;

    const syncBtn = (btn, subEl, id, ok, baseSub, activeText) => {
      const active = stance === id && stanceLeft > 0;
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-short', !ok && !active);
      setText(subEl, active ? activeText : baseSub);
    };
    syncBtn(dom.guard, dom.guardSub, 'guard', wood >= STANCE_COST.guard, '4木·修10', '余' + Math.ceil(stanceLeft) + '秒');
    syncBtn(dom.hunt, dom.huntSub, 'hunt', food >= STANCE_COST.hunt, '5粮·增伤', '余' + Math.ceil(stanceLeft) + '秒');
    syncBtn(
      dom.parley,
      dom.parleySub,
      'parley',
      food >= STANCE_COST.parley,
      truceLeft > 0 ? '停战' + Math.ceil(truceLeft) + '秒' : '10粮·3天',
      '余' + Math.ceil(stanceLeft) + '秒'
    );
  }

  function redraw() {
    updateDivinity();
    updateWar();
    placeWarDock();
  }

  redraw();
  return redraw;
}
