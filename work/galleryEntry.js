// 潮生纪 · 造物图录 —— 独立单页作品展入口
// 数据来自本目录实际游戏验收导出的四份 trace：只读回放，不改蓝图，不补造记录。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeBuilding } from './buildingArt.js';
import pagodaTrace from './pagodaTrace.json';
import colossusTrace from './colossusTrace.json';
import skyTrace from './skyTrace.json';
import seaTempleTrace from './seaTempleTrace.json';
import northHallTrace from './northHallTrace.json';
import northKeepTrace from './northKeepTrace.json';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const f4 = v => (Number.isFinite(Number(v)) ? Number(v).toFixed(4) : '—');
const f2 = v => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : '—');

const KIND_CN = { foundation: '柱脚基础', post: '立柱', beam: '横梁', roof: '屋面分区', finish: '青铜装饰', form: '绘图指令组' };
const MAT_CN = { stone: '石', timber: '木', tile: '瓦', bronze: '铜' };
const MAT_COLOR = { stone: '#b9b2a2', timber: '#bd8d5b', tile: '#7fb7aa', bronze: '#d8ad55' };
const MAT_ORDER = ['stone', 'timber', 'tile', 'bronze'];
const ELEM_CN = { water: '水', fire: '火', earth: '土', wind: '风', wood: '木' };
const SITE_CN = { south: '南', east: '东', west: '西', auto: '自动' };

const WORKS = [
  {
    key: 'keep',
    trace: northKeepTrace,
    file: 'northKeepTrace.json',
    mode: 'auto',
    typeLabel: 'DeepSeek · 北境蓝图',
    latin: 'FJORDKIN · DEEPSEEK 1214',
    desc: '霜岩堡的主楼和六座角塔立在花岗岩台地上，深蓝尖顶下设有防御垛口和窄窗。<strong>120 条自由构件指令</strong>在经典营造模式下以大型 1.29× 建成，村民搬运 368 趟。计划估算 543 秒，实际 <em>462.4 秒</em> 落成，获得神力 +0.38/日与营建 +16%。',
    note: '拖动时间轴，查看每组石材由谁运到工地、由谁安装。吊装动画按交付和安装时间插值。'
  },
  {
    key: 'hall',
    trace: northHallTrace,
    file: 'northHallTrace.json',
    mode: 'auto',
    typeLabel: 'DeepSeek · 北境蓝图',
    latin: 'FJORDKIN · DEEPSEEK 1214',
    desc: '霜湾圣堂采用长屋形制，橡木梁托起陡峭的板岩屋顶。入口两侧各有一座火盆。<strong>117 条自由构件指令</strong>在经典营造模式下以中型 0.97× 建成，村民搬运 169 趟。计划估算 301 秒，实际 <em>291.1 秒</em> 落成，获得神力 +0.22/日。',
    note: '拖动时间轴，查看木梁、板瓦和铜饰的施工顺序。吊装动画按交付和安装时间插值。'
  },
  {
    key: 'pagoda',
    trace: pagodaTrace,
    file: 'pagodaTrace.json',
    mode: 'auto',
    latin: 'OPEN CRAFT · MODEL-ARRANGED',
    desc: 'DeepSeek 选择了六边形楼身，用朱柱和层层起翘的金檐勾出轮廓。<strong>95 组施工指令</strong>展开成 452 个部件。试着俯视，能看清檐角的排布。',
    note: '回放采用游戏记录的交付和安装时间。吊装过程为插值动画，村民的搬运动作请看游戏实录。'
  },
  {
    key: 'colossus',
    trace: colossusTrace,
    file: 'colossusTrace.json',
    mode: 'auto',
    latin: 'OPEN CRAFT · MODEL-ARRANGED',
    desc: 'DeepSeek 用石材塑出躯干和长袍，用铜材点出冠饰与腰带。<strong>62 组施工指令</strong>展开成 109 个部件。转到侧面，可以看到手掌托起的蓝色宝珠。',
    note: '回放采用游戏记录的交付和安装时间。吊装过程为插值动画，村民的搬运动作请看游戏实录。'
  },
  {
    key: 'sky',
    trace: skyTrace,
    file: 'skyTrace.json',
    mode: 'auto',
    latin: 'OPEN CRAFT · MODEL-ARRANGED',
    desc: '直接在游戏内向 DeepSeek 提出请求，<strong>用三道铜环围绕海蓝色星球</strong>。模型用一节节铜杆拼出环，最终给了 76 组构件，超过所提的约 30 组。',
    note: '回放采用游戏记录的交付和安装时间。吊装过程为插值动画。拖动到 50 秒附近，可以看到球体与外环的装配顺序。'
  },
  {
    key: 'temple',
    trace: seaTempleTrace,
    file: 'seaTempleTrace.json',
    mode: 'grid',
    latin: 'CLASSIC TEMPLATE · POST & BEAM GRID',
    desc: 'DeepSeek 画出 <strong>12 个柱位与 17 对梁端点</strong>，并指定屋面坡度。程序按柱网生成上下两层建筑，补齐瓦面、斜撑和栏杆。',
    note: '回放采用游戏记录的交付和安装时间。吊装过程为插值动画，村民的搬运动作请看游戏实录。'
  }
];

const ui = {
  works: $('works'), stage: $('stage'), stageKicker: $('stageKicker'), stageTitle: $('stageTitle'), stageChips: $('stageChips'),
  panelIndex: $('panelIndex'), panelType: $('panelType'), panelName: $('panelName'), panelLatin: $('panelLatin'),
  panelDesc: $('panelDesc'), panelStats: $('panelStats'), panelMats: $('panelMats'), panelNote: $('panelNote'),
  panelCompare: $('panelCompare'), panelSource: $('panelSource'),
  timeline: $('timeline'), timeLabel: $('timeLabel'), trackSrc: $('trackSrc'),
  btnPlay: $('btnPlay'), playIcon: $('playIcon'), playText: $('playText'), btnSpeed: $('btnSpeed'),
  nowDot: $('nowDot'), nowId: $('nowId'), nowKind: $('nowKind'), nowSub: $('nowSub'),
  nowPos: $('nowPos'), nowStock: $('nowStock'), nowWorkers: $('nowWorkers'), nowTimes: $('nowTimes'),
  nowStatus: $('nowStatus'), nowLift: $('nowLift'),
  btnReset: $('btnReset'), btnFront: $('btnFront'), btnTop: $('btnTop'), btnBp: $('btnBp'), btnRec: $('btnRec')
};

// ── 游戏记录回放：只依据每件构件的 deliveredAt / installedAt / stock 还原状态 ──
function makeReplay(trace, t) {
  const src = trace.project;
  const parts = src.parts.map(p => {
    const d = Number(p.deliveredAt);
    const ins = Number(p.installedAt);
    let status = 'waiting';
    let lift = 0;
    if (Number.isFinite(ins) && t >= ins - 1e-9) {
      status = 'installed';
      lift = 1;
    } else if (Number.isFinite(d) && t >= d) {
      const gap = Math.max(0.001, (Number.isFinite(ins) ? ins : d + 1) - d);
      const placeDur = Math.min(1.25, Math.max(0.28, gap * 0.42));
      const placeStart = Math.max(d, (Number.isFinite(ins) ? ins : d + gap) - placeDur);
      if (Number.isFinite(ins) && t >= placeStart) {
        status = 'placing';
        lift = clamp((t - placeStart) / Math.max(0.001, ins - placeStart), 0, 1);
      } else {
        status = 'stocked';
      }
    }
    return { ...p, status, lift };
  });
  const placed = parts.reduce((n, p) => n + (p.status === 'installed' ? 1 : 0), 0);
  const progress = parts.length ? placed / parts.length : 1;
  const completed = placed === parts.length;
  return { ...src, parts, placed, progress, completed };
}

function summarize(work) {
  const src = work.trace.project;
  const bp = src.bp || {};
  const parts = src.parts || [];
  const mats = {};
  for (const p of parts) mats[p.material] = (mats[p.material] || 0) + 1;
  let firstDel = Infinity, lastIns = 0;
  for (const p of parts) {
    if (Number.isFinite(p.deliveredAt)) firstDel = Math.min(firstDel, p.deliveredAt);
    if (Number.isFinite(p.installedAt)) lastIns = Math.max(lastIns, p.installedAt);
  }
  const forms = Array.isArray(bp.forms) ? bp.forms : [];
  const arrayForms = forms.filter(f => {
    if (!Array.isArray(f)) return false;
    const last = f[f.length - 1];
    return Array.isArray(last) && last.length === 5 && last.every(v => typeof v === 'number');
  }).length;
  const expanded = forms.reduce((n,f) => {
    const end = f[f.length-1];
    return n + (Array.isArray(end) && end.length === 5 && end.every(Number.isFinite) ? end[0] : 1);
  },0);
  const drawing = bp.drawing || null;
  return {
    name: src.name || bp.name || '未名造物',
    mode: work.mode,
    parts, mats, forms, arrayForms, expanded, drawing,
    postCount: drawing && Array.isArray(drawing.posts) ? drawing.posts.length : 0,
    beamCount: drawing && Array.isArray(drawing.beams) ? drawing.beams.length : 0,
    firstDel: Number.isFinite(firstDel) ? firstDel : 0,
    lastIns,
    startedAt: Number.isFinite(Number(src.startedAt)) ? Number(src.startedAt) : null,
    finishedAt: Number.isFinite(Number(src.finishedAt)) ? Number(src.finishedAt) : lastIns,
    planSeconds: src.plan && Number.isFinite(Number(src.plan.seconds)) ? Number(src.plan.seconds) : null
  };
}

// ── 全局状态 ──────────────────────────────────────────────
let renderer, scene, camera, controls;
let keyLight, rimLight, fillLight;
let pedestalMats = null;
let pedGroup = null;
let buildingRoot = null;
let updateBuilding = null;
let workIndex = 0;
let currentWork = WORKS[0];
let currentMeta = null;
let replayState = null;
let totalT = 0;
let time = 0;
let playing = false;
let speed = 1;
let camTween = null;
let modelInfo = { cx: 0, cy: 0.08, cz: 0, radius: 0.1, pedRadius: 0.09 };
let webglOK = false;
const clock = { last: 0 };

// ── 初始化 WebGL ──────────────────────────────────────────
function initScene() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    webglOK = false;
    const msg = document.createElement('div');
    msg.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;z-index:4;color:#93a29b;font-size:13px;letter-spacing:.08em;padding:24px;text-align:center';
    msg.textContent = '当前环境未能启用 WebGL，三维模型无法显示；图录资料与时间轴回放仍可使用。';
    ui.stage.appendChild(msg);
    return;
  }
  webglOK = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '可拖动旋转的三维建筑模型');
  ui.stage.appendChild(canvas);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 1, 0.006, 30);

  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = new RoomEnvironment();
    scene.environment = pmrem.fromScene(env, 0.04).texture;
    scene.environmentIntensity = 0.52;
    if (typeof env.dispose === 'function') env.dispose();
    pmrem.dispose();
  } catch (err) { /* 环境反射缺失时仍可依靠灯光显示 */ }

  scene.add(new THREE.HemisphereLight(0xcde9e4, 0x17130e, 0.64));

  keyLight = new THREE.DirectionalLight(0xffe0b0, 2.35);
  keyLight.castShadow = true;
  const sm = window.innerWidth < 720 ? 1024 : 2048;
  keyLight.shadow.mapSize.set(sm, sm);
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.0012;
  keyLight.shadow.radius = 2.5;
  scene.add(keyLight, keyLight.target);

  rimLight = new THREE.DirectionalLight(0x9fe7df, 1.15);
  scene.add(rimLight, rimLight.target);

  fillLight = new THREE.DirectionalLight(0xffc98a, 0.42);
  scene.add(fillLight, fillLight.target);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.65;
  controls.screenSpacePanning = true;
  controls.maxPolarAngle = Math.PI * 0.52;

  pedGroup = new THREE.Group();
  scene.add(pedGroup);
  pedestalMats = {
    top: new THREE.MeshStandardMaterial({ color: 0x101b19, roughness: 0.56, metalness: 0.34, envMapIntensity: 0.55 }),
    base: new THREE.MeshStandardMaterial({ color: 0x091211, roughness: 0.74, metalness: 0.22, envMapIntensity: 0.3 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8b46a, roughness: 0.34, metalness: 0.86, emissive: 0x6b4f1e, emissiveIntensity: 0.55, envMapIntensity: 0.85 }),
    cyan: new THREE.MeshStandardMaterial({ color: 0x7fd6cd, roughness: 0.4, metalness: 0.55, emissive: 0x2a7a72, emissiveIntensity: 0.65 })
  };

  canvas.addEventListener('pointerdown', () => { if (camTween) { camTween = null; controls.enabled = true; } });
  canvas.addEventListener('wheel', () => { if (camTween) { camTween = null; controls.enabled = true; } }, { passive: true });

  resize();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(ui.stage);
  window.addEventListener('resize', resize);
}

function resize() {
  if (!renderer || !scene || !camera) return;
  const w = ui.stage.clientWidth, h = ui.stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ── 展台、灯光与相机取景 ──────────────────────────────────
function buildPedestal(info) {
  while (pedGroup.children.length) {
    const c = pedGroup.children.pop();
    if (c.geometry) c.geometry.dispose();
  }
  const R = info.pedRadius;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.015, 0.010, 96, 1), pedestalMats.top);
  top.position.set(info.cx, -0.005, info.cz);
  top.receiveShadow = true;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.06, R * 1.11, 0.008, 96, 1), pedestalMats.base);
  base.position.set(info.cx, -0.0138, info.cz);
  base.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.905, Math.max(0.0005, R * 0.0065), 8, 128), pedestalMats.gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(info.cx, 0.0007, info.cz);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, Math.max(0.00038, R * 0.0038), 8, 128), pedestalMats.cyan);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.set(info.cx, -0.0012, info.cz);
  pedGroup.add(top, base, ring, ring2);
}

function setupLights(info) {
  const { cx, cy, cz, radius: r } = info;
  keyLight.position.set(cx + r * 2.9, cy + r * 4.3, cz + r * 3.5);
  keyLight.target.position.set(cx, cy, cz);
  const ext = r * 1.7;
  const sc = keyLight.shadow.camera;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
  sc.near = 0.05; sc.far = Math.max(1.2, r * 10);
  sc.updateProjectionMatrix();
  rimLight.position.set(cx - r * 3.8, cy + r * 2.4, cz - r * 3.6);
  rimLight.target.position.set(cx, cy, cz);
  fillLight.position.set(cx + r * 1.4, cy - r * 0.9, cz + r * 3.8);
  fillLight.target.position.set(cx, cy, cz);
}

function fitDistance(mode) {
  const r = modelInfo.radius;
  const aspect = Math.max(0.32, camera.aspect || 1);
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const f = Math.min(vFov, hFov);
  const base = r / Math.sin(f / 2);
  return base * (mode === 'top' ? 1.1 : 1.02);
}

function viewPose(mode) {
  const target = new THREE.Vector3(modelInfo.cx, modelInfo.cy, modelInfo.cz);
  let dir;
  if (mode === 'front') dir = new THREE.Vector3(0, 0.075, 1).normalize();
  else if (mode === 'top') dir = new THREE.Vector3(0, 1, 0.07).normalize();
  else dir = new THREE.Vector3(0.48, 0.275, 1).normalize();
  const pos = target.clone().addScaledVector(dir, fitDistance(mode));
  return { pos, target };
}

function setView(mode, instant = false) {
  if (!webglOK || !controls) return;
  const pose = viewPose(mode);
  if (instant) {
    camTween = null;
    controls.enabled = true;
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    controls.update();
  } else {
    camTween = {
      t: 0, dur: 0.48,
      p0: camera.position.clone(), p1: pose.pos,
      t0: controls.target.clone(), t1: pose.target
    };
    controls.enabled = false;
  }
}

// ── 构建当前作品 ──────────────────────────────────────────
function buildWork(index) {
  workIndex = index;
  currentWork = WORKS[index];
  const trace = currentWork.trace;
  const src = trace.project;
  const parts = src.parts;

  totalT = 0;
  for (const p of parts) if (Number.isFinite(p.installedAt)) totalT = Math.max(totalT, p.installedAt);

  if (webglOK) {
    if (buildingRoot) {
      scene.remove(buildingRoot);
      buildingRoot.traverse(o => {
        if (o.isMesh || o.isInstancedMesh) { if (o.geometry) o.geometry.dispose(); if (o.dispose) o.dispose(); }
      });
      buildingRoot = null;
      updateBuilding = null;
    }
    buildingRoot = new THREE.Group();
    buildingRoot.name = 'galleryBuilding';
    scene.add(buildingRoot);

    const startPr = makeReplay(trace, 0);
    updateBuilding = makeBuilding(buildingRoot, startPr, false);
    updateBuilding(makeReplay(trace, totalT), 0);
    buildingRoot.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(buildingRoot);
    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(0.04, sphere.radius);
    const hx = Math.max(center.x - box.min.x, box.max.x - center.x);
    const hz = Math.max(center.z - box.min.z, box.max.z - center.z);
    modelInfo = {
      cx: center.x, cy: center.y, cz: center.z,
      radius,
      pedRadius: Math.hypot(hx, hz) * 1.12 + radius * 0.045
    };
    buildPedestal(modelInfo);
    setupLights(modelInfo);

    controls.minDistance = radius * 1.5;
    controls.maxDistance = radius * 12;
    setView('hero', true);
  } else {
    // 无 WebGL 时仍让时间轴与构件详情可回放
    modelInfo = { cx: 0, cy: 0.08, cz: 0, radius: 0.1, pedRadius: 0.09 };
  }

  playing = false;
  camTween = null;
  time = totalT;
  replayState = makeReplay(trace, time);
  if (webglOK) updateBuilding(replayState, time);
  renderMeta();
  updateNow();
  updateTimeline();
  updatePlayUI();
}

// ── 界面：作品切换与资料卡 ────────────────────────────────
function renderWorks() {
  ui.works.innerHTML = WORKS.map((w, i) => {
    const name = w.trace.project.name;
    const sizeLabel = w.trace.project.plan?.label;
    const baseSub = w.typeLabel && sizeLabel
      ? `DeepSeek · ${sizeLabel}`
      : (w.mode === 'auto' ? '自主排布' : '经典柱网');
    const sub = i >= 2 ? `早期蓝图` : baseSub;
    return `<button class="work-tab" type="button" data-i="${i}" aria-pressed="false">
      <span class="idx">${String(i + 1).padStart(2, '0')}</span>
      <span class="nm"><b>${name}</b><span>${sub} · ${w.trace.project.parts.length} 组</span></span>
    </button>`;
  }).join('');
  ui.works.querySelectorAll('.work-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.i);
      if (i === workIndex && currentMeta) return;
      buildWork(i);
    });
  });
  syncTabs();
}

function syncTabs() {
  ui.works.querySelectorAll('.work-tab').forEach((btn, i) => {
    const on = i === workIndex;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function renderMeta() {
  const w = currentWork;
  const meta = summarize(w);
  currentMeta = meta;
  syncTabs();

  const src = w.trace.project;
  const modeTxt = w.typeLabel || (w.mode === 'auto' ? '开放造物 · 自主排布' : '经典柱网 · 施工图');
  ui.stageKicker.textContent = `WORK ${String(workIndex + 1).padStart(2, '0')} / ${String(WORKS.length).padStart(2, '0')}`;
  ui.stageTitle.textContent = meta.name;
  const el = src.element || src.bp.element || 'water';
  const site = src.site || src.bp.site || 'south';
  ui.stageChips.innerHTML = `<span class="chip">${ELEM_CN[el] || el} · ${el}</span><span class="chip gold">${SITE_CN[site] || site} · ${site}</span>`;

  ui.panelIndex.textContent = `作品 ${String(workIndex + 1).padStart(2, '0')} / ${String(WORKS.length).padStart(2, '0')}`;
  ui.panelType.textContent = modeTxt;
  ui.panelType.classList.toggle('classic', w.mode === 'grid' || !!w.typeLabel);
  ui.panelName.textContent = meta.name;
  ui.panelLatin.textContent = w.latin;
  ui.panelDesc.innerHTML = w.desc;
  ui.panelNote.innerHTML = w.note;
  ui.panelNote.classList.toggle('gold', w.mode === 'grid');

  const stat = (label, val, tail) => `<div class="stat"><div class="l">${label}</div><div class="v">${val}${tail ? `<small>${tail}</small>` : ''}</div></div>`;
  if (w.mode === 'auto') {
    ui.panelStats.innerHTML =
      stat('绘图指令组 · FORMS', meta.forms.length, '组') +
      stat('展开部件 · SHAPES', meta.expanded, '个') +
      stat('安装完成 · PARTS', meta.parts.length, '组') +
      stat('记录跨度 · SPAN', f2(meta.lastIns), '秒');
  } else {
    ui.panelStats.innerHTML =
      stat('柱网柱位 · POSTS', meta.postCount, '根') +
      stat('横纵梁 · BEAMS', meta.beamCount, '条') +
      stat('安装完成 · PARTS', meta.parts.length, '组') +
      stat('记录跨度 · SPAN', f2(meta.lastIns), '秒');
  }

  ui.panelMats.innerHTML = MAT_ORDER.filter(m => meta.mats[m]).map(m =>
    `<span class="mat"><i style="background:${MAT_COLOR[m]}"></i>${MAT_CN[m]}材 <b>${meta.mats[m]}</b></span>`
  ).join('');

  ui.panelCompare.querySelectorAll('.row').forEach(row => {
    row.classList.toggle('on', row.dataset.cmp === w.mode);
  });

  const planTxt = meta.planSeconds != null ? `计划 ${meta.planSeconds}s · ` : '';
  const finishTxt = meta.planSeconds != null
    ? `首件交付 ${f2(meta.firstDel)}s，施工用时 ${f2(meta.finishedAt-(meta.startedAt??0))}s`
    : `首件交付 ${f2(meta.firstDel)}s，末件安装 ${f2(meta.lastIns)}s`;
  ui.panelSource.textContent = `记录来自 ${w.file} · 种子 ${w.trace.seed} · ${planTxt}${finishTxt} · 蓝图与游戏数据未作改动`;
  ui.trackSrc.textContent = `${meta.name} · 游戏记录回放 · 按每件构件的实际交付时刻、安装时刻与堆料点还原`;
  ui.timeline.max = String(totalT);
  ui.timeline.step = '0.01';
}

// ── 时间轴与当前构件详情 ──────────────────────────────────
function fmtTime(t) {
  const v = Math.max(0, t);
  const m = Math.floor(v / 60);
  const s = v - m * 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function setTime(t) {
  time = clamp(t, 0, totalT);
  replayState = makeReplay(currentWork.trace, time);
  if (webglOK && updateBuilding) updateBuilding(replayState, time);
  updateNow();
  updateTimeline();
}

function updateTimeline() {
  ui.timeline.value = String(time);
  const pct = totalT > 0 ? (time / totalT) * 100 : 100;
  ui.timeline.style.setProperty('--p', pct.toFixed(2) + '%');
  ui.timeLabel.innerHTML = `${fmtTime(time)} <span>/ ${fmtTime(totalT)}</span>`;
}

function pickCurrentPart(parts) {
  let best = null;
  for (const p of parts) {
    if (p.status === 'placing') {
      if (!best || p.lift > best.lift || (p.lift === best.lift && p.installedAt > best.installedAt)) best = p;
    }
  }
  let lastInstalled = null;
  for (const p of parts) {
    if (p.status === 'installed' && (!lastInstalled || p.installedAt >= lastInstalled.installedAt)) lastInstalled = p;
  }
  if (lastInstalled) return lastInstalled;
  let lastStocked = null;
  for (const p of parts) {
    if (p.status === 'stocked' && (!lastStocked || p.deliveredAt > lastStocked.deliveredAt)) lastStocked = p;
  }
  if (lastStocked) return lastStocked;
  let upcoming = null;
  for (const p of parts) {
    if (!upcoming || (p.deliveredAt ?? Infinity) < (upcoming.deliveredAt ?? Infinity)) upcoming = p;
  }
  return upcoming || null;
}

function updateNow() {
  if (!replayState) return;
  const parts = replayState.parts;
  const cur = pickCurrentPart(parts);
  if (!cur) return;
  const w = currentWork;
  const isFree = w.mode === 'auto';
  const matCn = MAT_CN[cur.material] || cur.material;
  const matLabel = matCn + '材';

  let kindLabel, subLabel;
  if (isFree) {
    const fi = Number.isInteger(cur.formIndex) ? cur.formIndex : parts.indexOf(cur);
    kindLabel = '绘图指令组';
    subLabel = `第 ${fi + 1} 条指令 · ${matLabel} · 阶段 ${cur.stage}`;
  } else {
    kindLabel = KIND_CN[cur.kind] || cur.kind;
    subLabel = `第 ${cur.floor} 层 · ${matLabel} · 阶段 ${cur.stage}`;
  }

  ui.nowId.textContent = cur.id;
  ui.nowKind.textContent = kindLabel;
  ui.nowSub.textContent = subLabel;
  ui.nowPos.textContent = `${f4(cur.x)}, ${f4(cur.y)}, ${f4(cur.z)}`;
  const stock = Array.isArray(cur.stock) && cur.stock.length >= 3 ? cur.stock : [0, 0, 0];
  ui.nowStock.textContent = `${f4(stock[0])}, ${f4(stock[1])}, ${f4(stock[2])}`;
  ui.nowWorkers.innerHTML = `#${cur.worker} <small>→</small> <em>#${cur.installedBy}</em>`;
  ui.nowTimes.innerHTML = `<em>${f2(cur.deliveredAt)}s</em> <small>→</small> ${f2(cur.installedAt)}s`;

  const st = cur.status;
  ui.nowDot.className = 'dot ' + st;
  ui.nowStatus.className = 'pill' + (st === 'installed' || st === 'placing' ? ' ' + st : '');
  if (st === 'installed') {
    ui.nowStatus.textContent = '已安装';
    ui.nowLift.textContent = '就位 100%';
  } else if (st === 'placing') {
    const pct = Math.round(clamp(cur.lift, 0, 1) * 100);
    ui.nowStatus.textContent = `安装中 ${pct}%`;
    ui.nowLift.textContent = `就位 ${Math.round(cur.lift*100)}%`;
  } else if (st === 'stocked') {
    ui.nowStatus.textContent = '已送达堆料点';
    ui.nowLift.textContent = '就位 0%';
  } else {
    ui.nowStatus.textContent = '等待交付';
    ui.nowLift.textContent = '就位 0%';
  }
}

function updatePlayUI() {
  const atEnd = time >= totalT - 0.001;
  ui.playText.textContent = playing ? '暂停' : (atEnd ? '回放' : '继续');
  ui.playIcon.innerHTML = playing
    ? '<path d="M3.6 2.6h3.1v10.8H3.6zM9.3 2.6h3.1v10.8H9.3z"/>'
    : '<path d="M4.2 2.4v11.2L13.4 8 4.2 2.4Z"/>';
  ui.btnPlay.setAttribute('aria-label', playing ? '暂停回放' : '回放游戏记录');
  ui.btnSpeed.textContent = speed + '×';
}

// ── 下载与事件 ────────────────────────────────────────────
function downloadJson(obj, filename) {
  const text = JSON.stringify(obj, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function bindUI() {
  ui.btnPlay.addEventListener('click', () => {
    if (playing) {
      playing = false;
      updatePlayUI();
      return;
    }
    if (time >= totalT - 0.001) {
      time = 0;
      setTime(0);
    }
    playing = true;
    clock.last = performance.now() / 1000;
    updatePlayUI();
  });

  ui.btnSpeed.addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    updatePlayUI();
  });

  ui.timeline.addEventListener('pointerdown', () => {
    if (playing) { playing = false; updatePlayUI(); }
  });
  ui.timeline.addEventListener('input', () => {
    if (playing) { playing = false; updatePlayUI(); }
    setTime(parseFloat(ui.timeline.value));
  });

  ui.btnReset.addEventListener('click', () => setView('hero'));
  ui.btnFront.addEventListener('click', () => setView('front'));
  ui.btnTop.addEventListener('click', () => setView('top'));

  ui.btnBp.addEventListener('click', () => {
    const src = currentWork.trace.project;
    downloadJson(src.bp, `${src.name}-蓝图.json`);
  });
  ui.btnRec.addEventListener('click', () => {
    const src = currentWork.trace.project;
    downloadJson(currentWork.trace, `${src.name}-工程记录.json`);
  });

  window.addEventListener('keydown', e => {
    if (e.code !== 'Space') return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA') return;
    e.preventDefault();
    ui.btnPlay.click();
  });
}

// ── 主循环 ────────────────────────────────────────────────
function animate(ts) {
  requestAnimationFrame(animate);
  const now = ts / 1000;
  let dt = now - clock.last;
  clock.last = now;
  if (!Number.isFinite(dt) || dt < 0) dt = 0;
  dt = Math.min(dt, 0.06);

  if (webglOK && renderer) {
    if (playing && currentWork) {
      const next = time + dt * speed;
      if (next >= totalT - 1e-6) {
        setTime(totalT);
        playing = false;
        updatePlayUI();
      } else {
        setTime(next);
      }
    }
    if (camTween) {
      camTween.t += dt;
      const k = clamp(camTween.t / camTween.dur, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(camTween.p0, camTween.p1, e);
      controls.target.lerpVectors(camTween.t0, camTween.t1, e);
      camera.lookAt(controls.target);
      if (k >= 1) { camTween = null; controls.enabled = true; }
    } else {
      controls.update();
    }
    if (updateBuilding && replayState) updateBuilding(replayState, now);
    renderer.render(scene, camera);
  }
}

// ── 启动 ──────────────────────────────────────────────────
function init() {
  renderWorks();
  initScene();
  bindUI();
  if (webglOK) {
    clock.last = performance.now() / 1000;
    requestAnimationFrame(animate);
  }
  buildWork(0);
}

init();
