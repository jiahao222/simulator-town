// 主岛静态障碍、安全出生/运输点与零分配确定性绕行导航模块
// 坐标系统与 evolution.js / land.js 完全一致（经度 lon, 纬度 lat）。

// 主岛可通行凸多边形边界（与原 evolution.js shore 完全一致，不改地图与坐标）
export const SHORE = [
  [-.80, .19], [-.77, .42], [-.45, .818], [-.32, .90], [.00, .89], [.135, .804],
  [.447, .466], [.433, .255], [.315, .096], [-.05, -.10], [-.30, -.084], [-.58, .04],
];

const LIMITS = SHORE.map(([x, y], i) => {
  const [a, b] = SHORE[(i + 1) % SHORE.length];
  const len = Math.hypot(a - x, b - y);
  return { x, y, u: (b - y) / len, v: (x - a) / len };
});
const LIM_X = Float64Array.from(LIMITS, l => l.x);
const LIM_Y = Float64Array.from(LIMITS, l => l.y);
const LIM_U = Float64Array.from(LIMITS, l => l.u);
const LIM_V = Float64Array.from(LIMITS, l => l.v);

// 12 座主岛静态建筑/篝火/神殿统一数据源
// r: 阵列选点避让半径（与原 evolution.js buildings 严格一致）
// coreR: 建筑实体核心半径（严禁穿越）
// navR: 寻路绕行净空半径（介于 coreR 与 r 之间，兼顾绕行美观与窄巷通行）
// The spring's solid bank includes its stones, plus clearance for a planted foot.
// One navigation unit corresponds to 52 metres in the camp.
export const SPRING_BANK = {id:'spring',kind:'water',name:'石泉',x:-.026,y:.579,
  coreR:1.64/52,navR:1.76/52,r:1.78/52};
export const OBSTACLES = [
  { id: 'h1',     kind: 'house',       name: '西坡民居', x: -.32,  y: .45,  r: .064, coreR: .051, navR: .063 },
  { id: 'h2',     kind: 'house',       name: '北庭大屋', x: -.15,  y: .55,  r: .067, coreR: .056, navR: .066 },
  { id: 'h3',     kind: 'house',       name: '东隅民居', x: .022,  y: .312, r: .066, coreR: .048, navR: .065 },
  { id: 'h4',     kind: 'house',       name: '西谷仓屋', x: -.38,  y: .29,  r: .054, coreR: .040, navR: .053 },
  { id: 'h5',     kind: 'observatory', name: '高地观星', x: -.34,  y: .57,  r: .062, coreR: .050, navR: .061 },
  { id: 'h6',     kind: 'house',       name: '东坡小屋', x: .154,  y: .363, r: .045, coreR: .034, navR: .044 },
  { id: 'h7',     kind: 'house',       name: '南坊小屋', x: .175,  y: .27,  r: .046, coreR: .036, navR: .045 },
  { id: 'h8',     kind: 'house',       name: '东北民居', x: .03,   y: .62,  r: .042, coreR: .033, navR: .041 },
  { id: 'mill',   kind: 'windmill',    name: '海湾风车', x: .124,  y: .115, r: .063, coreR: .050, navR: .062 },
  { id: 'hearth', kind: 'hearth',      name: '营地篝火', x: -.14,  y: .42,  r: .043, coreR: .036, navR: .042 },
  { id: 'temple', kind: 'temple',      name: '霜湾圣所', x: -.12,  y: .19,  r: .111, coreR: .098, navR: .110 },
  { id: 'shop',   kind: 'workshop',    name: '木工坊',   x: .30,   y: .36,  r: .078, coreR: .062, navR: .077 },
  // 三处预留建筑工地（东岸 / 西坡 / 南麓），与 blueprint.js 的固定选址一致。
  { id: 'siteE',  kind: 'site',        name: '东岸预留工地', x: .058,  y: .493, r: .069, coreR: .052, navR: .063 },
  { id: 'siteW',  kind: 'site',        name: '西坡预留工地', x: -.394, y: .138, r: .069, coreR: .052, navR: .063 },
  { id: 'siteS',  kind: 'site',        name: '南麓预留工地', x: -.079, y: .024, r: .069, coreR: .052, navR: .063 },
  SPRING_BANK,
];

export const BUILDINGS = OBSTACLES.filter(o=>o.kind!=='water').map(o => [o.x, o.y, o.r]);

export function springApproach(p) {
  const bank=SPRING_BANK;
  const angle=Math.atan2(p.y-bank.y,p.x-bank.x);
  // Stop on the dry side of the rim. Keep the actor's route stable across frames.
  for(let j=0;j<24;j++){
    const a=angle+Math.ceil(j/2)*(j%2?-1:1)*Math.PI/12;
    const x=bank.x+bank.navR*Math.cos(a),y=bank.y+bank.navR*Math.sin(a);
    if(!insideObstacle(x,y,'coreR',.001))return [x,y];
  }
  return [bank.x,bank.y-bank.navR];
}

const HEARTH_X = -.14;
const HEARTH_Y = .42;
const OBS_COUNT = OBSTACLES.length;
const OBS_X = Float64Array.from(OBSTACLES, o => o.x);
const OBS_Y = Float64Array.from(OBSTACLES, o => o.y);
const OBS_R = Float64Array.from(OBSTACLES, o => o.r);
const OBS_CORE = Float64Array.from(OBSTACLES, o => o.coreR);
const OBS_NAV = Float64Array.from(OBSTACLES, o => o.navR);
const bounds = radii => {
  const minX = new Float64Array(OBS_COUNT), maxX = new Float64Array(OBS_COUNT);
  const minY = new Float64Array(OBS_COUNT), maxY = new Float64Array(OBS_COUNT);
  for (let i = 0; i < OBS_COUNT; i++) {
    minX[i] = OBS_X[i] - radii[i];
    maxX[i] = OBS_X[i] + radii[i];
    minY[i] = OBS_Y[i] - radii[i];
    maxY[i] = OBS_Y[i] + radii[i];
  }
  return { minX, maxX, minY, maxY };
};
const CORE_BOUNDS = bounds(OBS_CORE);
const NAV_BOUNDS = bounds(OBS_NAV);
// 粗网格空间索引：点查询只检查附近障碍，结果与全量扫描完全一致
const GRID_CELL = .03, GRID_X0 = -.85, GRID_Y0 = -.15, GRID_NX = 48, GRID_NY = 40, GRID_PAD = .02;
const GRID = Array.from({ length: GRID_NX * GRID_NY }, () => []);
for (let i = 0; i < OBS_COUNT; i++) {
  const reach = OBS_R[i] + GRID_PAD;
  const x0 = Math.max(0, Math.floor((OBS_X[i] - reach - GRID_X0) / GRID_CELL));
  const x1 = Math.min(GRID_NX - 1, Math.floor((OBS_X[i] + reach - GRID_X0) / GRID_CELL));
  const y0 = Math.max(0, Math.floor((OBS_Y[i] - reach - GRID_Y0) / GRID_CELL));
  const y1 = Math.min(GRID_NY - 1, Math.floor((OBS_Y[i] + reach - GRID_Y0) / GRID_CELL));
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) GRID[gy * GRID_NX + gx].push(i);
}
function gridCell(x, y) {
  const gx = Math.floor((x - GRID_X0) / GRID_CELL);
  const gy = Math.floor((y - GRID_Y0) / GRID_CELL);
  if (gx < 0 || gy < 0 || gx >= GRID_NX || gy >= GRID_NY) return null;
  return GRID[gy * GRID_NX + gx];
}
// 安全核心区网格：整个小格都在所有核心障碍之外，用于近距静止居民 O(1) 跳过寻路
const SAFE_CELL = .01, SAFE_X0 = -.85, SAFE_Y0 = -.15, SAFE_NX = 132, SAFE_NY = 112;
const SAFE_CORE = new Uint8Array(SAFE_NX * SAFE_NY);
for (let gy = 0; gy < SAFE_NY; gy++) {
  const y0 = SAFE_Y0 + gy * SAFE_CELL, y1 = y0 + SAFE_CELL;
  for (let gx = 0; gx < SAFE_NX; gx++) {
    const x0 = SAFE_X0 + gx * SAFE_CELL, x1 = x0 + SAFE_CELL;
    let safe = 1;
    for (let i = 0; i < OBS_COUNT; i++) {
      const rr = OBS_CORE[i] + .001;
      const ox = OBS_X[i], oy = OBS_Y[i];
      const dx = ox < x0 ? x0 - ox : ox > x1 ? ox - x1 : 0;
      const dy = oy < y0 ? y0 - oy : oy > y1 ? oy - y1 : 0;
      if (dx * dx + dy * dy < rr * rr) { safe = 0; break; }
    }
    SAFE_CORE[gy * SAFE_NX + gx] = safe;
  }
}
function safeCoreCell(x, y) {
  const gx = Math.floor((x - SAFE_X0) / SAFE_CELL);
  const gy = Math.floor((y - SAFE_Y0) / SAFE_CELL);
  if (gx < 0 || gy < 0 || gx >= SAFE_NX || gy >= SAFE_NY) return false;
  return SAFE_CORE[gy * SAFE_NX + gx] === 1;
}
const INF = 1e9;
const EPS = 1e-9;

// 预计算螺旋偏移序列，用于无分配安全点查找
const SEARCH_DIRS = [];
for (let ring = 1; ring <= 14; ring++) {
  const rad = ring * .014;
  const steps = Math.max(8, ring * 8);
  for (let k = 0; k < steps; k++) {
    const ang = (k / steps) * Math.PI * 2;
    SEARCH_DIRS.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
  }
}

export function inland(x, y, margin = .01) {
  for (let i = 0; i < LIM_X.length; i++) {
    if ((x - LIM_X[i]) * LIM_U[i] + (y - LIM_Y[i]) * LIM_V[i] < margin) return false;
  }
  return true;
}

// 严格钳制到主岛凸多边形内（保证 margin 边距）
function clampInland(x, y, margin = .019) {
  if (inland(x, y, margin)) return [x, y];
  const dx = x - HEARTH_X;
  const dy = y - HEARTH_Y;
  let f = 1;
  for (let i = 0; i < LIMITS.length; i++) {
    const l = LIMITS[i];
    const proj = dx * l.u + dy * l.v;
    if (proj < 0) {
      const dist = (HEARTH_X - l.x) * l.u + (HEARTH_Y - l.y) * l.v - margin;
      const hit = dist / -proj;
      if (hit < f) f = hit;
    }
  }
  f = Math.max(0, f);
  return [HEARTH_X + dx * f, HEARTH_Y + dy * f];
}

export function isOpenSpot(x, y, margin = .019, pad = 0) {
  if (!inland(x, y, margin)) return false;
  const cell = pad <= GRID_PAD ? gridCell(x, y) : null;
  if (!cell) {
    for (let i = 0; i < OBS_COUNT; i++) {
      const rr = OBS_R[i] + pad;
      const dx = x - OBS_X[i];
      const dy = y - OBS_Y[i];
      if (dx * dx + dy * dy < rr * rr) return false;
    }
    return true;
  }
  for (let k = 0; k < cell.length; k++) {
    const i = cell[k];
    const rr = OBS_R[i] + pad;
    const dx = x - OBS_X[i];
    const dy = y - OBS_Y[i];
    if (dx * dx + dy * dy < rr * rr) return false;
  }
  return true;
}

export function insideObstacle(x, y, radiusKey = 'coreR', pad = 0) {
  const radii = radiusKey === 'coreR' ? OBS_CORE : radiusKey === 'navR' ? OBS_NAV : OBS_R;
  const cell = pad <= GRID_PAD ? gridCell(x, y) : null;
  if (!cell) {
    for (let i = 0; i < OBS_COUNT; i++) {
      const rr = radii[i] + pad;
      const dx = x - OBS_X[i];
      const dy = y - OBS_Y[i];
      if (dx * dx + dy * dy < rr * rr) return OBSTACLES[i];
    }
    return null;
  }
  for (let k = 0; k < cell.length; k++) {
    const i = cell[k];
    const rr = radii[i] + pad;
    const dx = x - OBS_X[i];
    const dy = y - OBS_Y[i];
    if (dx * dx + dy * dy < rr * rr) return OBSTACLES[i];
  }
  return null;
}

// 检测线段 (ax,ay)->(bx,by) 是否穿透任一静态障碍；允许端点本身位于 navR 与 coreR 之间
export function segmentHitsObstacle(ax, ay, bx, by, radiusKey = 'coreR', pad = 0) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const radii = radiusKey === 'coreR' ? OBS_CORE : radiusKey === 'navR' ? OBS_NAV : OBS_R;
  const minX = ax < bx ? ax : bx, maxX = ax < bx ? bx : ax;
  const minY = ay < by ? ay : by, maxY = ay < by ? by : ay;
  for (let i = 0; i < OBS_COUNT; i++) {
    const rr = radii[i] + pad;
    const ox = OBS_X[i], oy = OBS_Y[i];
    if (maxX < ox - rr || minX > ox + rr || maxY < oy - rr || minY > oy + rr) continue;
    const r2 = rr * rr;
    if (l2 <= 1e-16) {
      const px = ax - ox;
      const py = ay - oy;
      if (px * px + py * py < r2) return true;
      continue;
    }
    let t = ((ox - ax) * dx + (oy - ay) * dy) / l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + dx * t - ox;
    const py = ay + dy * t - oy;
    if (px * px + py * py < r2) return true;
  }
  return false;
}

// 内部高速线段无障碍检测（不创建任何对象）
function segClear(ax, ay, bx, by, useCore = false) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 <= 1e-16) return true;
  const radii = useCore ? OBS_CORE : OBS_NAV;
  const bd = useCore ? CORE_BOUNDS : NAV_BOUNDS;
  const bMinX = bd.minX, bMaxX = bd.maxX, bMinY = bd.minY, bMaxY = bd.maxY;
  const minX = ax < bx ? ax : bx, maxX = ax < bx ? bx : ax;
  const minY = ay < by ? ay : by, maxY = ay < by ? by : ay;
  for (let i = 0; i < OBS_COUNT; i++) {
    if (maxX < bMinX[i] || minX > bMaxX[i] || maxY < bMinY[i] || minY > bMaxY[i]) continue;
    const rr = radii[i];
    const r2 = rr * rr;
    const ox = OBS_X[i], oy = OBS_Y[i];
    let t = ((ox - ax) * dx + (oy - ay) * dy) / l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + dx * t - ox;
    const py = ay + dy * t - oy;
    if (px * px + py * py < r2) return false;
  }
  return true;
}

// 找到最接近 (x,y) 且严格位于障碍外的合法点（零随机、完全确定）
export function resolveOutside(x, y, radiusKey = 'r', pad = .002, inlandMargin = .019) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return resolveOutside(HEARTH_X + .068, HEARTH_Y, radiusKey, pad, inlandMargin);
  }
  let cx = x;
  let cy = y;
  if (!inland(cx, cy, inlandMargin)) {
    [cx, cy] = clampInland(cx, cy, inlandMargin);
  }
  const check = (u, v) => {
    if (!inland(u, v, inlandMargin)) return false;
    for (let i = 0; i < OBS_COUNT; i++) {
      const o = OBSTACLES[i];
      const rr = o[radiusKey] + pad;
      const dx = u - o.x;
      const dy = v - o.y;
      if (dx * dx + dy * dy < rr * rr) return false;
    }
    return true;
  };
  if (check(cx, cy)) return [cx, cy];

  // 先尝试沿障碍径向直接推到外缘
  const hit = insideObstacle(cx, cy, radiusKey, pad);
  if (hit) {
    let vx = cx - hit.x;
    let vy = cy - hit.y;
    let len = Math.hypot(vx, vy);
    if (len < 1e-6) {
      vx = hit.x - HEARTH_X;
      vy = hit.y - HEARTH_Y;
      len = Math.hypot(vx, vy);
      if (len < 1e-6) { vx = 1; vy = 0; len = 1; }
    }
    const pushR = hit[radiusKey] + pad + .003;
    const px = hit.x + (vx / len) * pushR;
    const py = hit.y + (vy / len) * pushR;
    if (check(px, py)) return [px, py];
  }

  // 螺旋搜索最近的合法空地
  for (let i = 0; i < SEARCH_DIRS.length; i++) {
    const u = cx + SEARCH_DIRS[i][0];
    const v = cy + SEARCH_DIRS[i][1];
    if (check(u, v)) return [u, v];
  }
  return clampInland(HEARTH_X + .072, HEARTH_Y - .015, inlandMargin);
}

// 居民出生点修正：保持合法位置不变，若落入建筑/篝火/神殿或出岸则按确定性方向移出
export function safeSpawn(x, y, index = 0) {
  if (isOpenSpot(x, y, .019, .002)) return [x, y];
  // 以居民编号相位做轻微切向偏移，防止多名新居民堆叠在同一出口点
  const phi = index * 2.39996;
  const hit = insideObstacle(x, y, 'r', .002);
  if (hit) {
    let dx = x - hit.x;
    let dy = y - hit.y;
    let len = Math.hypot(dx, dy);
    const ang = len > 1e-5 ? Math.atan2(dy, dx) : phi;
    for (let k = 0; k < 12; k++) {
      const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      const a = ang + side * .32;
      const rr = hit.r + .006 + (index % 5) * .0035;
      const u = hit.x + Math.cos(a) * rr;
      const v = hit.y + Math.sin(a) * rr;
      if (isOpenSpot(u, v, .019, .002)) return [u, v];
    }
  }
  return resolveOutside(x, y, 'r', .002, .019);
}

// 居民运输投递点修正：环绕篝火分布，严禁落入篝火或北庭大屋等建筑核心
export function safeDelivery(p, minDistance=.02) {
  const home = p.home || 0;
  const idx = p.i || 0;
  const rx = .068 + (idx % 3) * .0045;
  const ry = .062 + (idx % 3) * .004;
  // 先尝试原相位，再按确定性左右弧度微调避开北庭大屋与篝火
  for (let k = 0; k < 24; k++) {
    const shift = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .19;
    const a = home + shift;
    const x = -.147 + Math.cos(a) * rx;
    const y = .42 + Math.sin(a) * ry;
    if (!isOpenSpot(x, y, .019, .006)) continue;
    // 确保不会在原地直接完成搬运
    if (Math.hypot(x - p.x, y - p.y) >= minDistance) return [x, y];
  }
  return resolveOutside(-.147 + .074 * Math.cos(home), .42 + .068 * Math.sin(home), 'r', .006, .019);
}

// --- 预计算静态可见性路网 + Floyd-Warshall 全源最短路 ---
// 零运行时堆分配；启动时一次性构建（< 2ms），保证绝不陷入局部极小值或卡死。
const nodeXArr = [];
const nodeYArr = [];

function canPlaceNode(x, y) {
  if (!inland(x, y, .016)) return false;
  for (let i = 0; i < OBS_COUNT; i++) {
    const o = OBSTACLES[i];
    const rr = o.navR + .002;
    const dx = x - o.x;
    const dy = y - o.y;
    if (dx * dx + dy * dy < rr * rr) return false;
  }
  // 去重，避免过密节点浪费 Floyd-Warshall 规模
  for (let j = 0; j < nodeXArr.length; j++) {
    const dx = x - nodeXArr[j];
    const dy = y - nodeYArr[j];
    if (dx * dx + dy * dy < .012 * .012) return false;
  }
  return true;
}

// 1) 每座障碍外环均匀采样路标（保证相邻弦长严格处于实体外）
for (let i = 0; i < OBS_COUNT; i++) {
  const o = OBSTACLES[i];
  const ringCount = o.r >= .095 ? 12 : o.r >= .065 ? 10 : 8;
  const ringR = o.r + .007;
  for (let k = 0; k < ringCount; k++) {
    const a = (k / ringCount) * Math.PI * 2;
    const x = o.x + Math.cos(a) * ringR;
    const y = o.y + Math.sin(a) * ringR;
    if (canPlaceNode(x, y)) {
      nodeXArr.push(x);
      nodeYArr.push(y);
    }
  }
}

// 2) 相邻建筑间的可通行窄巷补充加权中点路标（如北庭大屋-篝火、神殿-东隅民居）
for (let i = 0; i < OBS_COUNT; i++) {
  const a = OBSTACLES[i];
  for (let j = i + 1; j < OBS_COUNT; j++) {
    const b = OBSTACLES[j];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const gap = d - (a.navR + b.navR);
    if (gap > .008 && gap < .075) {
      const distFromA = a.navR + gap * .5;
      const t = distFromA / d;
      const mx = a.x + (b.x - a.x) * t;
      const my = a.y + (b.y - a.y) * t;
      if (canPlaceNode(mx, my)) {
        nodeXArr.push(mx);
        nodeYArr.push(my);
      }
    }
  }
}

const NODE_COUNT = nodeXArr.length;
const NODE_X = Float64Array.from(nodeXArr);
const NODE_Y = Float64Array.from(nodeYArr);
const DIST = new Float32Array(NODE_COUNT * NODE_COUNT);
const NEXT = new Int16Array(NODE_COUNT * NODE_COUNT);
let EDGE_COUNT = 0;

for (let i = 0; i < NODE_COUNT; i++) {
  for (let j = 0; j < NODE_COUNT; j++) {
    const idx = i * NODE_COUNT + j;
    if (i === j) {
      DIST[idx] = 0;
      NEXT[idx] = i;
    } else {
      DIST[idx] = INF;
      NEXT[idx] = -1;
    }
  }
}

for (let i = 0; i < NODE_COUNT; i++) {
  const xi = NODE_X[i];
  const yi = NODE_Y[i];
  for (let j = i + 1; j < NODE_COUNT; j++) {
    const xj = NODE_X[j];
    const yj = NODE_Y[j];
    const d = Math.hypot(xj - xi, yj - yi);
    if (d <= .58 && segClear(xi, yi, xj, yj, false)) {
      DIST[i * NODE_COUNT + j] = d;
      DIST[j * NODE_COUNT + i] = d;
      NEXT[i * NODE_COUNT + j] = j;
      NEXT[j * NODE_COUNT + i] = i;
      EDGE_COUNT++;
    }
  }
}

for (let k = 0; k < NODE_COUNT; k++) {
  const kRow = k * NODE_COUNT;
  for (let i = 0; i < NODE_COUNT; i++) {
    const ik = DIST[i * NODE_COUNT + k];
    if (ik >= INF) continue;
    const iRow = i * NODE_COUNT;
    for (let j = 0; j < NODE_COUNT; j++) {
      const alt = ik + DIST[kRow + j];
      if (alt < DIST[iRow + j]) {
        DIST[iRow + j] = alt;
        NEXT[iRow + j] = NEXT[iRow + k];
      }
    }
  }
}

// 预分配起点/终点候选缓冲，避免寻路时产生 GC 垃圾
const START_IDS = new Int16Array(NODE_COUNT);
const START_D = new Float32Array(NODE_COUNT);
const END_IDS = new Int16Array(NODE_COUNT);
const END_D = new Float32Array(NODE_COUNT);

function collectVisible(x, y, ids, dists, useCore) {
  let n = 0;
  for (let i = 0; i < NODE_COUNT; i++) {
    const nx = NODE_X[i];
    const ny = NODE_Y[i];
    if (segClear(x, y, nx, ny, useCore)) {
      ids[n] = i;
      dists[n] = Math.hypot(nx - x, ny - y);
      n++;
    }
  }
  return n;
}

// 返回最合适的起止路标对 (startNode, endNode)（写入模块缓冲避免对象分配）
let planStart = -1;
let planEnd = -1;
function computeRoute(sx, sy, gx, gy) {
  planStart = -1;
  planEnd = -1;
  let sn = collectVisible(sx, sy, START_IDS, START_D, false);
  let en = collectVisible(gx, gy, END_IDS, END_D, false);
  if (!sn) sn = collectVisible(sx, sy, START_IDS, START_D, true);
  if (!en) en = collectVisible(gx, gy, END_IDS, END_D, true);
  if (!sn || !en) return false;

  let best = INF;
  for (let a = 0; a < sn; a++) {
    const u = START_IDS[a];
    const du = START_D[a];
    if (du >= best) continue;
    const row = u * NODE_COUNT;
    for (let b = 0; b < en; b++) {
      const v = END_IDS[b];
      if (u === v && du <= .010) continue;
      const dv = END_D[b];
      if (du + dv >= best) continue;
      const total = du + DIST[row + v] + dv;
      if (total < best) {
        best = total;
        planStart = u;
        planEnd = v;
      }
    }
  }
  return planStart >= 0 && planEnd >= 0;
}

export function clearNav(p) {
  p.navNext = -1;
  p.navEnd = -1;
  p.navGx = NaN;
  p.navGy = NaN;
}

// 单步安全推进并严格禁止线段穿过核心障碍；若擦边则沿切线弧外侧滑行
let stepOutX = 0;
let stepOutY = 0;
let stepBlocked = false;

function safeAdvance(ax, ay, tx, ty, maxStep, personIndex) {
  const dx = tx - ax;
  const dy = ty - ay;
  const len = Math.hypot(dx, dy);
  stepBlocked = false;
  if (len <= EPS) {
    stepOutX = ax;
    stepOutY = ay;
    return 0;
  }
  const s = len <= maxStep ? len : maxStep;
  const nx = ax + (dx * s) / len;
  const ny = ay + (dy * s) / len;

  // 常规快路径：目标步不穿越任何核心障碍
  if (segClear(ax, ay, nx, ny, true)) {
    if (inland(nx, ny, .006)) {
      stepOutX = nx;
      stepOutY = ny;
      return s;
    }
    const clamped = clampInland(nx, ny, .008);
    stepOutX = clamped[0];
    stepOutY = clamped[1];
    return Math.hypot(stepOutX - ax, stepOutY - ay);
  }

  // 若遭遇核心障碍阻挡：寻找最早相交的障碍，沿确定性切线绕滑，严禁进穿
  stepBlocked = true;
  let bestHit = null;
  let bestDist = len + 1;
  for (let i = 0; i < OBS_COUNT; i++) {
    const o = OBSTACLES[i];
    const rr = o.coreR + .0015;
    const fx = ax - o.x;
    const fy = ay - o.y;
    const b = 2 * (fx * (dx / len) + fy * (dy / len));
    const c = fx * fx + fy * fy - rr * rr;
    if (c < 0) {
      // 起点意外落入核心内：优先径向外推脱离
      let ox = fx;
      let oy = fy;
      let ol = Math.hypot(ox, oy);
      if (ol < 1e-6) {
        const a = personIndex * 2.39996;
        ox = Math.cos(a);
        oy = Math.sin(a);
        ol = 1;
      }
      const ex = o.x + (ox / ol) * (o.coreR + .004);
      const ey = o.y + (oy / ol) * (o.coreR + .004);
      stepOutX = ex;
      stepOutY = ey;
      return Math.hypot(ex - ax, ey - ay);
    }
    const disc = b * b - 4 * c;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) * .5;
    if (t >= 0 && t <= s && t < bestDist) {
      bestDist = t;
      bestHit = o;
    }
  }

  if (bestHit) {
    // 计算切线方向，优先朝向目标一侧（平局按居民编号奇偶稳定决定）
    const hx = ax - bestHit.x;
    const hy = ay - bestHit.y;
    const hl = Math.hypot(hx, hy) || 1;
    const rx = hx / hl;
    const ry = hy / hl;
    let tx1 = -ry;
    let ty1 = rx;
    const dot1 = tx1 * dx + ty1 * dy;
    const crossSide = (ax - bestHit.x) * dy - (ay - bestHit.y) * dx;
    if (dot1 < -1e-6 || (Math.abs(dot1) <= 1e-6 && (crossSide < 0 || (crossSide === 0 && (personIndex & 1))))) {
      tx1 = -tx1;
      ty1 = -ty1;
    }
    // 沿着半径 >= coreR + 0.004 的外切弧移动，确保弦与核心零相交
    const baseAng = Math.atan2(hy, hx);
    const orbitR = Math.max(hl, bestHit.coreR + .004);
    const turnDir = rx * ty1 - ry * tx1 >= 0 ? 1 : -1;
    const dAng = turnDir * Math.min(.55, s / orbitR);
    const cx = bestHit.x + Math.cos(baseAng + dAng) * orbitR;
    const cy = bestHit.y + Math.sin(baseAng + dAng) * orbitR;
    if (segClear(ax, ay, cx, cy, true) && inland(cx, cy, .006)) {
      stepOutX = cx;
      stepOutY = cy;
      return Math.hypot(cx - ax, cy - ay);
    }
    // 反向切线兜底
    const altAng = Math.atan2(hy, hx) - dAng;
    const ax2 = bestHit.x + Math.cos(altAng) * orbitR;
    const ay2 = bestHit.y + Math.sin(altAng) * orbitR;
    if (segClear(ax, ay, ax2, ay2, true) && inland(ax2, ay2, .006)) {
      stepOutX = ax2;
      stepOutY = ay2;
      return Math.hypot(ax2 - ax, ay2 - ay);
    }
  }

  // 原地等待下一帧重规划，绝不穿透建筑核心
  stepOutX = ax;
  stepOutY = ay;
  return 0;
}

// 居民单帧确定性避障推进
// 返回更新后到目标点 (gx,gy) 的直线距离，并按实际移动方向更新 p.ang（当 updateFacing=true）
export function atRest(p, gx, gy, dist) {
  if (dist <= .002 && safeCoreCell(p.x, p.y) && safeCoreCell(gx, gy)) {
    p.navNext = -1;
    p.navEnd = -1;
    p.navGx = NaN;
    p.navGy = NaN;
    return true;
  }
  return false;
}

export function stepResident(p, gx, gy, maxStep, updateFacing = true, knownDist) {
  const preX = p.x, preY = p.y;
  const preDist = knownDist === undefined ? Math.hypot(gx - preX, gy - preY) : knownDist;
  if (atRest(p, gx, gy, preDist)) return preDist;
  return stepResidentFull(p, gx, gy, maxStep, updateFacing, preDist);
}

function stepResidentFull(p, gx, gy, maxStep, updateFacing, knownDist) {
  let tx = gx;
  let ty = gy;

  // 若目标点意外落在实体核心内，将其投射到最近的合法外缘
  const goalObs = insideObstacle(tx, ty, 'coreR', .001);
  if (goalObs) {
    let vx = tx - goalObs.x;
    let vy = ty - goalObs.y;
    let vl = Math.hypot(vx, vy);
    if (vl < 1e-6) { vx = p.x - goalObs.x; vy = p.y - goalObs.y; vl = Math.hypot(vx, vy) || 1; }
    const outR = goalObs.r + .004;
    tx = goalObs.x + (vx / vl) * outR;
    ty = goalObs.y + (vy / vl) * outR;
  }

  // 若起点意外位于核心障碍内，优先移出到最近安全位置
  const stuckCore = insideObstacle(p.x, p.y, 'coreR', 0);
  if (stuckCore) {
    const out = resolveOutside(p.x, p.y, 'r', .002, .016);
    p.x = out[0];
    p.y = out[1];
    clearNav(p);
  }

  const startX = p.x;
  const startY = p.y;
  const totalDist = !goalObs && !stuckCore
    ? knownDist
    : Math.hypot(tx - startX, ty - startY);
  if (totalDist <= .002) {
    clearNav(p);
    return totalDist;
  }

  // 目标显著变化时才重置缓存路线，避免工位微幅晃动反复重规划
  if (
    p.navGx === undefined ||
    Number.isNaN(p.navGx) ||
    Math.hypot(tx - p.navGx, ty - p.navGy) > .006
  ) {
    p.navGx = tx;
    p.navGy = ty;
    p.navNext = -1;
    p.navEnd = -1;
  }

  let rem = Math.min(maxStep, totalDist);
  let hops = 0;

  while (rem > 1e-6 && hops < 4) {
    hops++;
    const curDx = tx - p.x;
    const curDy = ty - p.y;
    const curDist = Math.hypot(curDx, curDy);
    if (curDist <= .002) {
      clearNav(p);
      break;
    }

    // 优先尝试直达终点（已绕过拐角时立刻拉直）
    if (segClear(p.x, p.y, tx, ty, false)) {
      p.navNext = -1;
      p.navEnd = -1;
      const moved = safeAdvance(p.x, p.y, tx, ty, rem, p.i);
      p.x = stepOutX;
      p.y = stepOutY;
      rem -= moved;
      if (moved < 1e-6) break;
      continue;
    }

    // 仅当目标靠近某座建筑边缘（位于 navR 与 coreR 之间）且 coreR 直通时允许最后一段贴靠
    if (curDist < .048 && segClear(p.x, p.y, tx, ty, true)) {
      p.navNext = -1;
      p.navEnd = -1;
      const moved = safeAdvance(p.x, p.y, tx, ty, rem, p.i);
      p.x = stepOutX;
      p.y = stepOutY;
      rem -= moved;
      if (moved < 1e-6) break;
      continue;
    }

    // 直线受阻：确保存在有效的路标计划
    if (p.navNext < 0 || p.navEnd < 0 || !segClear(p.x, p.y, NODE_X[p.navNext], NODE_Y[p.navNext], true)) {
      if (computeRoute(p.x, p.y, tx, ty)) {
        p.navNext = planStart;
        p.navEnd = planEnd;
      } else {
        // 兜底切线滑行
        const moved = safeAdvance(p.x, p.y, tx, ty, rem, p.i);
        p.x = stepOutX;
        p.y = stepOutY;
        rem -= moved;
        break;
      }
    }

    // 若能跳过当前路标直接看见下一个路标，则提前平滑切角
    if (p.navNext !== p.navEnd) {
      const peek = NEXT[p.navNext * NODE_COUNT + p.navEnd];
      if (peek >= 0 && segClear(p.x, p.y, NODE_X[peek], NODE_Y[peek], false)) {
        p.navNext = peek;
      }
    }

    const wx = NODE_X[p.navNext];
    const wy = NODE_Y[p.navNext];
    const wd = Math.hypot(wx - p.x, wy - p.y);
    if (wd <= .008) {
      if (p.navNext === p.navEnd) {
        // 已抵达最后一个路标但直线仍擦边 navR：用 coreR 安全直推/贴切线脱离，避免原地重算循环
        p.navNext = -1;
        p.navEnd = -1;
        const moved = safeAdvance(p.x, p.y, tx, ty, rem, p.i);
        p.x = stepOutX;
        p.y = stepOutY;
        rem -= moved;
        if (moved < 1e-6) break;
      } else {
        p.navNext = NEXT[p.navNext * NODE_COUNT + p.navEnd];
      }
      continue;
    }

    const stepCap = Math.min(rem, wd);
    const moved = safeAdvance(p.x, p.y, wx, wy, stepCap, p.i);
    p.x = stepOutX;
    p.y = stepOutY;
    rem -= moved;

    if (stepBlocked) {
      // 碰到意外擦边时清掉当前缓存，下一循环重算切角
      p.navNext = -1;
      p.navEnd = -1;
      if (moved < 1e-6) break;
    } else if (Math.hypot(wx - p.x, wy - p.y) <= .008) {
      if (p.navNext === p.navEnd) {
        p.navNext = -1;
        p.navEnd = -1;
      } else {
        p.navNext = NEXT[p.navNext * NODE_COUNT + p.navEnd];
      }
    }
  }

  const mx = p.x - startX;
  const my = p.y - startY;
  if (updateFacing && mx * mx + my * my > 1e-10) {
    p.ang = Math.atan2(mx, -my);
  }
  return Math.hypot(tx - p.x, ty - p.y);
}

export function getNavStats() {
  return {
    obstacleCount: OBS_COUNT,
    nodeCount: NODE_COUNT,
    edgeCount: EDGE_COUNT,
  };
}
