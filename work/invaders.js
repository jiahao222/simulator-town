import * as T from 'three';
import {basis, elevation} from './land.js';
import {clamp} from './sim.js';
import {TAKEOFF, LAND} from './beastCombat.js';

const {sin, cos, abs, max, min, sqrt, PI, atan2, exp} = Math;
const TAU = PI * 2;

const CAMP_LON = -0.92;
const CAMP_LAT = 0.26;
const VILLAGE_LON = -0.14;
const VILLAGE_LAT = 0.42;

const MAX_WOLF = 48;
const MAX_RAIDER = 48;
const MAX_BARS = MAX_WOLF + MAX_RAIDER;
const SPARK_COUNT = 22;
const SMOKE_COUNT = 14;

const mat4 = () => new T.Matrix4();
const _v = new T.Vector3();
const _n = new T.Vector3();
const _c = new T.Color();
const _nm = new T.Matrix3();
const _east = new T.Vector3();
const _north = new T.Vector3();
const _fwd = new T.Vector3();
const _euler = new T.Euler();
const _scale = new T.Vector3();

// 共享几何体：有机体采用平滑法线曲面，锻造器物保留利落折面
const PRIMS = {
  box: new T.BoxGeometry(1, 1, 1),
  oct: new T.OctahedronGeometry(0.5, 0),
  rock: new T.DodecahedronGeometry(0.5, 0),
  sphere: new T.SphereGeometry(0.5, 10, 8),
  sphereLo: new T.SphereGeometry(0.5, 8, 6),
  capsule: new T.CapsuleGeometry(0.32, 0.45, 3, 8),
  cone7: new T.ConeGeometry(0.5, 1, 7),
  cone10: new T.ConeGeometry(0.5, 1, 10),
  cone5: new T.ConeGeometry(0.5, 1, 5),
  cone4: new T.ConeGeometry(0.52, 1, 4),
  cyl6: new T.CylinderGeometry(0.5, 0.5, 1, 6),
  cyl8: new T.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl10: new T.CylinderGeometry(0.5, 0.5, 1, 10),
  taper6: new T.CylinderGeometry(0.28, 0.5, 1, 6),
  taper8: new T.CylinderGeometry(0.24, 0.5, 1, 8),
  taper10: new T.CylinderGeometry(0.22, 0.5, 1, 10),
  taperSoft: new T.CylinderGeometry(0.34, 0.5, 1, 8),
  ring8: new T.CylinderGeometry(0.4, 0.5, 1, 10),
  ico: new T.IcosahedronGeometry(0.5, 0),
  ico1: new T.IcosahedronGeometry(0.5, 1),
};
const SMOOTH_PRIMS = new Set([
  'sphere', 'sphereLo', 'capsule', 'cone10', 'cyl10', 'taper8', 'taper10', 'taperSoft', 'ring8', 'ico1',
]);

// 保留平滑/折面法线的顶点色合并器
class Parts {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.col = [];
  }
  _append(kind, color, m) {
    const g = PRIMS[kind];
    if (!g) return;
    const posA = g.attributes.position;
    const nrmA = g.attributes.normal;
    const idx = g.index;
    const count = idx ? idx.count : posA.count;
    const smooth = SMOOTH_PRIMS.has(kind);
    _c.set(color);
    _nm.getNormalMatrix(m);
    if (smooth) {
      for (let i = 0; i < count; i++) {
        const k = idx ? idx.array[i] : i;
        _v.fromBufferAttribute(posA, k).applyMatrix4(m);
        _n.fromBufferAttribute(nrmA, k).applyMatrix3(_nm).normalize();
        this.pos.push(_v.x, _v.y, _v.z);
        this.nrm.push(_n.x, _n.y, _n.z);
        this.col.push(_c.r, _c.g, _c.b);
      }
    } else {
      const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
      const e1 = new T.Vector3(), e2 = new T.Vector3();
      for (let i = 0; i < count; i += 3) {
        const i0 = idx ? idx.array[i] : i;
        const i1 = idx ? idx.array[i + 1] : i + 1;
        const i2 = idx ? idx.array[i + 2] : i + 2;
        a.fromBufferAttribute(posA, i0).applyMatrix4(m);
        b.fromBufferAttribute(posA, i1).applyMatrix4(m);
        c.fromBufferAttribute(posA, i2).applyMatrix4(m);
        e1.subVectors(b, a);
        e2.subVectors(c, a);
        _n.crossVectors(e1, e2).normalize();
        this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        this.nrm.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
        this.col.push(_c.r, _c.g, _c.b, _c.r, _c.g, _c.b, _c.r, _c.g, _c.b);
      }
    }
  }
  put(kind, color, x, y, z, w, h = w, d = w, ax = 0, ay = 0, az = 0) {
    const m = mat4()
      .makeRotationFromEuler(_euler.set(ax, ay, az))
      .scale(_scale.set(w, h, d))
      .setPosition(x, y, z);
    this._append(kind, color, m);
    return this;
  }
  putM(kind, color, matrix) {
    this._append(kind, color, matrix);
    return this;
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    return g;
  }
  get empty() {
    return this.pos.length === 0;
  }
}

class ShadowBatch {
  constructor() {
    this.pos = [];
    this.op = [];
  }
  disc(anchor, ox, oz, rx, rz = rx, peak = 0.42, rLen = 1.0108, segs = 14) {
    const p = new T.Vector3();
    const out = new T.Vector3();
    const emit = (lx, lz, a) => {
      p.set(ox + lx, 0.002, oz + lz).applyMatrix4(anchor);
      out.copy(p).setLength(rLen);
      this.pos.push(out.x, out.y, out.z);
      this.op.push(a);
    };
    for (let i = 0; i < segs; i++) {
      const a0 = (i * TAU) / segs;
      const a1 = a0 + TAU / segs;
      emit(0, 0, peak);
      emit(cos(a0) * rx, sin(a0) * rz, 0);
      emit(cos(a1) * rx, sin(a1) * rz, 0);
    }
  }
  make(parent, rgb = [0.055, 0.125, 0.135]) {
    if (!this.pos.length) return null;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('opacity', new T.Float32BufferAttribute(this.op, 1));
    const m = new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      vertexShader: `
        attribute float opacity;
        varying float a;
        void main() {
          a = opacity;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying float a;
        void main() {
          gl_FragColor = vec4(${rgb[0].toFixed(3)}, ${rgb[1].toFixed(3)}, ${rgb[2].toFixed(3)}, a);
        }
      `,
    });
    const mesh = new T.Mesh(g, m);
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  }
}

// 零分配球面切线基底：+X东，+Y径向外法线，+Z南（与 land.js / crowd.js 完全一致）
function standing(out, x, y, r) {
  _east.set(cos(x), 0, -sin(x));
  _north.set(sin(x) * cos(y), sin(y), cos(x) * cos(y));
  _fwd.crossVectors(_east, _north);
  return out.makeBasis(_east, _north, _fwd).setPosition(_north.multiplyScalar(r));
}

function groundR(x, y) {
  const cy = cos(y);
  const h = elevation(_north.set(sin(x) * cy, sin(y), cos(x) * cy));
  const u = clamp((h + 0.016) / 0.047, 0, 1);
  return 0.9875 + 0.023 * u * u * (3 - 2 * u);
}

function wrapAngle(a) {
  return atan2(sin(a), cos(a));
}

// 观景模式（observe / xr-observe）检测，Node 环境无 document 时安全返回 false
function isObserveMode() {
  if (typeof document === 'undefined' || !document?.body?.classList) return false;
  const cls = document.body.classList;
  return cls.contains('observe') || cls.contains('xr-observe');
}

// 纯 JS 生成柔和径向接触阴影贴图（无 DOM/Canvas 依赖，兼容 Node 与双眼 VR）
let _radialShadowTex = null;
function getRadialShadowTex() {
  if (_radialShadowTex) return _radialShadowTex;
  const size = 64;
  const buf = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const d = min(1, sqrt(dx * dx + dy * dy));
      const t = 1 - d;
      const a = t * t * (3 - 2 * t);
      const idx = (y * size + x) * 4;
      buf[idx] = 255;
      buf[idx + 1] = 255;
      buf[idx + 2] = 255;
      buf[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new T.DataTexture(buf, size, size, T.RGBAFormat);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  _radialShadowTex = tex;
  return tex;
}

// 将地面平面顶点轻轻贴合星球曲面，避免近景与双眼 VR 漂浮
function curvePlaneOnGlobe(geo, lift = 0.0024) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r2 = x * x + z * z;
    pos.setY(i, sqrt(max(0, 1 - r2)) - 1 + lift);
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
}

function pseudo(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 添加自然弯曲的旧骨/獠牙（平滑渐变节段）
function addTusk(p, color, bx, by, bz, len, thick, rx, ry, rz, curve = 0.24) {
  const segs = 4;
  let cx = bx, cy = by, cz = bz;
  const dir = new T.Vector3(0, 1, 0);
  const q = new T.Quaternion().setFromEuler(_euler.set(rx, ry, rz));
  const stepQ = new T.Quaternion().setFromEuler(_euler.set(curve * 0.78, 0, 0));
  for (let i = 0; i < segs; i++) {
    const f = i / segs;
    const sl = (len / segs) * (1.06 - f * 0.12);
    const w0 = thick * (1 - f * 0.22);
    dir.set(0, 1, 0).applyQuaternion(q);
    const m = new T.Matrix4().compose(
      new T.Vector3(cx + dir.x * sl * 0.5, cy + dir.y * sl * 0.5, cz + dir.z * sl * 0.5),
      q,
      new T.Vector3(w0, sl * 1.15, w0),
    );
    p.putM(i === segs - 1 ? 'cone10' : 'taperSoft', color, m);
    cx += dir.x * sl;
    cy += dir.y * sl;
    cz += dir.z * sl;
    q.multiply(stepQ);
  }
}

// 羊皮纸旧骨兽首/颅骨饰件（去积木方块感）
function addSkull(p, x, y, z, s, ay = 0, ax = 0) {
  const m = mat4().makeRotationFromEuler(_euler.set(ax, ay, 0)).setPosition(x, y, z);
  const local = (kind, color, lx, ly, lz, w, h, d, rx = 0, ry = 0, rz = 0) => {
    const lm = mat4()
      .makeRotationFromEuler(_euler.set(rx, ry, rz))
      .scale(_scale.set(w * s, h * s, d * s))
      .setPosition(lx * s, ly * s, lz * s)
      .premultiply(m);
    p.putM(kind, color, lm);
  };
  local('sphereLo', '#d6cab0', 0, 0.15, -0.02, 0.88, 0.86, 0.86);
  local('taperSoft', '#c4b698', 0, -0.22, 0.16, 0.54, 0.42, 0.48, 0.15);
  local('sphereLo', '#202627', -0.18, 0.04, 0.36, 0.22, 0.21, 0.14);
  local('sphereLo', '#202627', 0.18, 0.04, 0.36, 0.22, 0.21, 0.14);
  local('oct', '#282321', 0, -0.14, 0.39, 0.14, 0.16, 0.12);
  local('taper8', '#b5a687', -0.44, 0.44, -0.06, 0.2, 0.58, 0.2, -0.25, 0, 0.58);
  local('taper8', '#b5a687', 0.44, 0.44, -0.06, 0.2, 0.58, 0.2, -0.25, 0, -0.58);
}

// ======================= 旧营寨（仅经典模式渲染） =======================
function buildCamp(root) {
  const rand = pseudo(9421);
  const campR = groundR(CAMP_LON, CAMP_LAT) - 0.0005;
  const campYaw = atan2(
    (VILLAGE_LON - CAMP_LON) * cos(CAMP_LAT),
    -(VILLAGE_LAT - CAMP_LAT),
  );
  const anchor = basis(CAMP_LON, CAMP_LAT, campR).multiply(
    mat4().makeRotationY(campYaw),
  );

  const campGroup = new T.Group();
  campGroup.applyMatrix4(anchor);
  root.add(campGroup);

  const lit = new Parts();
  const metal = new Parts();
  const glow = new Parts();
  const sh = new ShadowBatch();

  // 克制古文明色板：风化青铜、深松石岩影、熏皮褐、羊皮纸旧骨、暗红布
  const ashDark = '#293233';
  const ashMid = '#3d4442';
  const basalt = '#2a3538';
  const basaltWarm = '#524b43';
  const timber = '#4f3a2c';
  const timberDark = '#34271f';
  const hide = '#4a3a30';
  const hideLight = '#665242';
  const crimson = '#6e2420';
  const crimsonDark = '#4e1a18';
  const bone = '#d9ccb0';
  const boneShade = '#b4a688';
  const bronze = '#9b7b4b';
  const bronzeDark = '#6e5636';
  const patina = '#486b66';
  const steel = '#596369';
  const emberDeep = '#b54f24';
  const emberSoft = '#d68a3e';

  // 压实焦土与松石岩台基底（紧凑半径 ~0.095，边缘自然衔接草坡）
  sh.disc(anchor, 0, -0.006, 0.116, 0.11, 0.34, campR + 0.0014, 16);
  lit.put('cyl10', ashDark, 0, 0.0012, 0.004, 0.172, 0.0042, 0.168, 0, 0.25);
  lit.put('cyl10', ashMid, 0.002, 0.0028, 0.008, 0.128, 0.0032, 0.122, 0, -0.15);
  // 边缘散落玄武岩与青苔石
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + (rand() - 0.5) * 0.22;
    const d = 0.068 + rand() * 0.022;
    const s = 0.009 + rand() * 0.011;
    lit.put('ico1', i % 3 === 0 ? patina : i % 2 ? basalt : basaltWarm, sin(a) * d, s * 0.28, cos(a) * d, s * 1.25, s * 0.62, s * 1.02, 0, rand() * 2);
  }
  // 地面克制余烬裂隙（低调深琥珀微光）
  for (let i = 0; i < 3; i++) {
    glow.put('box', i % 2 ? emberSoft : emberDeep, (i - 1) * 0.011, 0.0046, -0.012 + sin(i * 2.1) * 0.005, 0.011, 0.0012, 0.0026, 0, 0.35 * i - 0.3);
  }

  // 分层兽皮尖帐（平滑锥面 + 风化青铜箍环 + 旧骨门拱）
  const buildTent = (tx, tz, rad, ht, ry, isMain) => {
    const tm = mat4().makeRotationY(ry).setPosition(tx, 0.002, tz);
    const tp = (p, k, col, x, y, z, w, h, d, ax = 0, ay = 0, az = 0) => {
      const m = mat4()
        .makeRotationFromEuler(_euler.set(ax, ay, az))
        .scale(_scale.set(w, h, d))
        .setPosition(x, y, z)
        .premultiply(tm);
      p.putM(k, col, m);
    };
    sh.disc(anchor, tx + 0.005, tz + 0.005, rad * 1.22, rad * 1.12, 0.38, campR + 0.0052, 12);
    // 多层熏皮与暗红织布
    tp(lit, 'taper10', hide, 0, ht * 0.26, 0, rad * 1.92, ht * 0.54, rad * 1.92, 0, 0.2);
    tp(lit, 'taper10', isMain ? crimsonDark : hideLight, 0, ht * 0.54, 0, rad * 1.4, ht * 0.44, rad * 1.4, 0, 0.65);
    tp(lit, 'cone10', isMain ? crimson : crimsonDark, 0, ht * 0.78, 0, rad * 0.92, ht * 0.38, rad * 0.92, 0, 0.1);
    // 风化青铜箍带与铜绿包边
    tp(metal, 'ring8', isMain ? bronze : bronzeDark, 0, ht * 0.35, 0, rad * 1.6, ht * 0.055, rad * 1.6);
    if (isMain) {
      tp(lit, 'ring8', crimsonDark, 0, ht * 0.14, 0, rad * 1.9, ht * 0.075, rad * 1.9);
      tp(metal, 'ring8', patina, 0, ht * 0.56, 0, rad * 1.22, ht * 0.036, rad * 1.22);
      tp(lit, 'cyl10', '#1d2224', 0, ht * 0.92, 0, rad * 0.3, ht * 0.12, rad * 0.3);
    }
    // 支撑木架与骨尖
    const poles = isMain ? 6 : 4;
    for (let i = 0; i < poles; i++) {
      const a = (i / poles) * TAU + 0.42;
      if (isMain && abs(sin(a)) < 0.45 && cos(a) > 0) continue;
      const px = sin(a) * rad * 0.24;
      const pz = cos(a) * rad * 0.24;
      tp(lit, 'taperSoft', timberDark, px, ht * 0.66, pz, rad * 0.082, ht * 0.8, rad * 0.082, cos(a) * 0.33, 0, -sin(a) * 0.33);
      tp(lit, 'cone10', boneShade, px * 1.5, ht * 1.02, pz * 1.5, rad * 0.068, ht * 0.2, rad * 0.068, cos(a) * 0.4, 0, -sin(a) * 0.4);
      const sx = sin(a) * rad * 1.05;
      const sz = cos(a) * rad * 1.05;
      tp(lit, 'cyl6', timber, sx, 0.007, sz, 0.0042, 0.015, 0.0042, cos(a) * 0.35, 0, -sin(a) * 0.35);
    }
    // 帐门与克制暖火光
    tp(lit, 'taperSoft', '#1c1818', 0, ht * 0.18, rad * 0.8, rad * 0.54, ht * 0.33, rad * 0.22, -0.22);
    tp(glow, 'box', isMain ? '#c97834' : '#9c5228', 0, ht * 0.14, rad * 0.85, rad * 0.28, ht * 0.19, 0.003, -0.22);
    for (const s of [-1, 1]) {
      tp(lit, 'taperSoft', bone, s * rad * 0.34, ht * 0.2, rad * 0.87, rad * 0.085, ht * 0.34, rad * 0.085, 0.1, 0, s * -0.24);
      tp(lit, 'cone10', boneShade, s * rad * 0.22, ht * 0.39, rad * 0.86, rad * 0.07, ht * 0.18, rad * 0.07, 0.22, 0, s * -0.78);
    }
    if (isMain) {
      const sm = mat4().makeRotationY(ry).setPosition(tx, 0.002, tz);
      const sp = new T.Vector3(0, ht * 0.47, rad * 0.84).applyMatrix4(sm);
      addSkull(lit, sp.x, sp.y, sp.z, 0.02, ry, -0.15);
      for (const s of [-1, 1]) {
        const bp = new T.Vector3(s * rad * 0.34, ht * 0.56, rad * 0.4).applyMatrix4(sm);
        addTusk(lit, boneShade, bp.x, bp.y, bp.z, 0.032, 0.0056, -0.35, ry + s * 0.55, s * -0.68, 0.32);
      }
      tp(lit, 'cone10', boneShade, 0, ht * 1.05, 0, 0.009, 0.028, 0.009, -0.26, 0, 0);
      tp(metal, 'oct', bronze, 0, ht * 0.98, 0.006, 0.01, 0.01, 0.01);
    }
  };

  buildTent(0, -0.04, 0.04, 0.104, 0, true);
  buildTent(-0.051, -0.005, 0.024, 0.062, 0.82, false);
  buildTent(0.053, -0.009, 0.022, 0.058, -0.92, false);

  // 风化木栅栏与绳绑骨棘
  const stakeCount = 20;
  for (let i = 0; i < stakeCount; i++) {
    const t = i / (stakeCount - 1);
    const a = -PI * 0.78 + t * PI * 1.56;
    if (abs(a) < 0.43) continue;
    const rWall = 0.087 + 0.004 * sin(i * 2.1);
    const px = sin(a) * rWall;
    const pz = cos(a) * rWall;
    const h = 0.03 + (i % 3) * 0.007 + (rand() - 0.5) * 0.005;
    const tilt = 0.09 + (rand() - 0.5) * 0.08;
    lit.put('taperSoft', i % 2 ? timber : timberDark, px, h * 0.47, pz, 0.0085, h, 0.0085, cos(a) * tilt, 0, -sin(a) * tilt);
    if (i % 3 === 1) {
      lit.put('cone10', boneShade, px * 1.01, h * 0.94, pz * 1.01, 0.0064, 0.013, 0.0064, cos(a) * tilt, 0, -sin(a) * tilt);
    } else {
      lit.put('cone10', '#5e4636', px * 1.01, h * 0.92, pz * 1.01, 0.007, 0.01, 0.007, cos(a) * tilt, 0, -sin(a) * tilt);
    }
    if (i < stakeCount - 1) {
      const a2 = -PI * 0.78 + ((i + 1) / (stakeCount - 1)) * PI * 1.56;
      if (abs(a2) >= 0.43) {
        const mx = (px + sin(a2) * rWall) * 0.5;
        const mz = (pz + cos(a2) * rWall) * 0.5;
        const yawSeg = atan2(sin(a2) * rWall - px, cos(a2) * rWall - pz);
        lit.put('box', boneShade, mx, 0.017, mz, 0.0032, 0.0038, 0.025, 0, yawSeg);
        lit.put('box', crimsonDark, mx, 0.01, mz, 0.0038, 0.0032, 0.024, 0, yawSeg);
      }
    }
  }

  // 营门双柱、青铜火盆与克制炭火
  const gateFlames = [];
  for (const s of [-1, 1]) {
    const gx = s * 0.036;
    const gz = 0.072;
    sh.disc(anchor, gx + 0.004, gz + 0.004, 0.019, 0.019, 0.34, campR + 0.0052, 10);
    lit.put('taperSoft', timberDark, gx, 0.034, gz, 0.0125, 0.068, 0.0125, 0, 0, s * -0.07);
    metal.put('ring8', bronzeDark, gx, 0.054, gz, 0.0175, 0.0075, 0.0175);
    addSkull(lit, gx + s * 0.002, 0.037, gz + 0.009, 0.0135, s * 0.25, -0.08);
    addTusk(lit, boneShade, gx + s * 0.007, 0.051, gz + 0.003, 0.022, 0.0042, 0.2, s * 0.65, s * -0.95, 0.26);
    metal.put('cyl10', steel, gx, 0.066, gz, 0.019, 0.0085, 0.019);
    glow.put('oct', emberDeep, gx, 0.07, gz, 0.011, 0.006, 0.011);
    const fg = new T.Group();
    fg.position.set(gx, 0.073, gz);
    const fMesh = new T.Mesh(
      PRIMS.cone7,
      new T.MeshBasicMaterial({color: '#c97430', transparent: true, opacity: 0.88}),
    );
    fMesh.scale.set(0.01, 0.018, 0.01);
    fMesh.position.y = 0.008;
    const fCore = new T.Mesh(
      PRIMS.oct,
      new T.MeshBasicMaterial({color: '#e0bb78', transparent: true, opacity: 0.76}),
    );
    fCore.scale.set(0.006, 0.009, 0.006);
    fCore.position.y = 0.005;
    fg.add(fMesh, fCore);
    campGroup.add(fg);
    gateFlames.push(fg);
  }

  // 右侧兵器架与古铜盾
  {
    const wx = 0.053, wz = 0.036;
    lit.put('box', timber, wx, 0.018, wz, 0.0036, 0.036, 0.0036, 0, 0.6, 0.14);
    lit.put('box', timber, wx + 0.015, 0.018, wz - 0.013, 0.0036, 0.036, 0.0036, 0, 0.6, -0.14);
    lit.put('box', timberDark, wx + 0.007, 0.022, wz - 0.006, 0.0036, 0.0036, 0.025, 0, 0.85);
    for (let k = 0; k < 3; k++) {
      lit.put('cyl6', timberDark, wx + k * 0.006, 0.025, wz - k * 0.005, 0.0022, 0.045, 0.0022, 0.25, 0.5, 0.12 - k * 0.06);
      metal.put('cone4', steel, wx + k * 0.006, 0.048, wz - k * 0.005 + 0.005, 0.0048, 0.01, 0.0048, 0.25);
    }
    lit.put('cyl10', crimsonDark, wx - 0.008, 0.014, wz + 0.008, 0.017, 0.0032, 0.017, 1.35, 0.4, 0);
    metal.put('ring8', bronze, wx - 0.008, 0.014, wz + 0.008, 0.018, 0.0034, 0.018, 1.35, 0.4, 0);
    metal.put('sphereLo', steel, wx - 0.008, 0.015, wz + 0.011, 0.0055, 0.0055, 0.004);
  }

  // 左侧白骨青铜图腾
  {
    const tx = -0.056, tz = 0.035;
    lit.put('taperSoft', timberDark, tx, 0.035, tz, 0.0105, 0.07, 0.0105);
    lit.put('box', boneShade, tx, 0.05, tz, 0.03, 0.0044, 0.0044, 0, 0.5);
    lit.put('ring8', crimsonDark, tx, 0.023, tz, 0.0135, 0.006, 0.0135);
    metal.put('ring8', patina, tx, 0.039, tz, 0.0128, 0.0045, 0.0128);
    addSkull(lit, tx, 0.069, tz + 0.002, 0.0145, 0.45);
    metal.put('oct', bronze, tx, 0.085, tz, 0.008, 0.01, 0.008);
  }

  // 中央篝火石圈与炭木
  const fx = 0, fz = 0.018;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    lit.put('ico1', i % 2 ? basalt : basaltWarm, fx + sin(a) * 0.0185, 0.005, fz + cos(a) * 0.0185, 0.01, 0.0075, 0.0095);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.35;
    lit.put('cyl6', '#2b201b', fx, 0.0065, fz, 0.0048, 0.032, 0.0048, 1.28, a, 0);
  }
  glow.put('cyl10', emberDeep, fx, 0.0052, fz, 0.021, 0.0036, 0.021);

  const campLit = new T.Mesh(
    lit.build(),
    new T.MeshStandardMaterial({vertexColors: true, roughness: 0.88, metalness: 0.06}),
  );
  campLit.castShadow = true;
  campLit.receiveShadow = true;

  const campMetal = new T.Mesh(
    metal.build(),
    new T.MeshStandardMaterial({vertexColors: true, roughness: 0.44, metalness: 0.72}),
  );
  campMetal.castShadow = true;
  campMetal.receiveShadow = true;

  const campGlow = new T.Mesh(
    glow.build(),
    new T.MeshBasicMaterial({vertexColors: true}),
  );
  campGroup.add(campLit, campMetal, campGlow);
  const campShadow = sh.make(root, [0.055, 0.125, 0.135]);

  // 克制沉稳的营火火焰（赭金与暗橙，不刺眼）
  const bonfire = new T.Group();
  bonfire.position.set(fx, 0.007, fz);
  const flameSpecs = [
    {col: '#9e4020', sx: 0.018, sy: 0.032, ox: 0, oz: 0, phase: 0, op: 0.80},
    {col: '#c26c2d', sx: 0.013, sy: 0.036, ox: 0.0018, oz: 0.001, phase: 1.7, op: 0.76},
    {col: '#d6a456', sx: 0.009, sy: 0.024, ox: -0.0015, oz: 0.0015, phase: 3.1, op: 0.74},
    {col: '#e3cc98', sx: 0.0055, sy: 0.015, ox: 0, oz: 0, phase: 4.5, op: 0.70},
  ];
  const flameMeshes = flameSpecs.map((f) => {
    const m = new T.Mesh(
      PRIMS.cone7,
      new T.MeshBasicMaterial({color: f.col, transparent: true, opacity: f.op}),
    );
    m.position.set(f.ox, f.sy * 0.44, f.oz);
    m.scale.set(f.sx, f.sy, f.sx);
    bonfire.add(m);
    return {mesh: m, ...f};
  });
  campGroup.add(bonfire);

  // 两面旧暗红战旗（风化青铜杆顶 + 羊皮纸徽纹）
  const banners = [];
  const makeBanner = (bx, bz, poleH, flagW, flagH, ry, phase) => {
    const g = new T.Group();
    g.position.set(bx, 0, bz);
    g.rotation.y = ry;
    const poleParts = new Parts();
    poleParts.put('taperSoft', timberDark, 0, poleH * 0.5, 0, 0.006, poleH, 0.006);
    poleParts.put('box', bronzeDark, flagW * 0.45, poleH - 0.008, 0, flagW * 1.02, 0.004, 0.0048);
    poleParts.put('cone4', steel, 0, poleH + 0.011, 0, 0.008, 0.022, 0.008);
    poleParts.put('ring8', bronze, 0, poleH + 0.001, 0, 0.0095, 0.005, 0.0095);
    poleParts.put('ico1', basalt, 0, 0.005, 0, 0.017, 0.01, 0.016);
    const poleMesh = new T.Mesh(
      poleParts.build(),
      new T.MeshStandardMaterial({vertexColors: true, roughness: 0.58, metalness: 0.46}),
    );
    poleMesh.castShadow = true;
    poleMesh.receiveShadow = true;
    g.add(poleMesh);

    const segs = [];
    let parent = g;
    const segLen = flagH / 3;
    for (let i = 0; i < 3; i++) {
      const pivot = new T.Group();
      if (i === 0) pivot.position.set(0.004, poleH - 0.01, 0);
      else pivot.position.set(0, -segLen, 0);
      const sp = new Parts();
      if (i < 2) {
        sp.put('box', i === 0 ? '#742320' : '#5e1c1a', flagW * 0.45, -segLen * 0.5, 0, flagW * (1 - i * 0.06), segLen * 1.04, 0.0022);
        sp.put('box', bronze, flagW * 0.04, -segLen * 0.5, 0, 0.003, segLen * 1.05, 0.0032);
        sp.put('box', '#b69c72', flagW * 0.87, -segLen * 0.5, 0, 0.0026, segLen * 1.05, 0.003);
      } else {
        sp.put('cone4', '#4a1514', flagW * 0.24, -segLen * 0.52, 0, flagW * 0.4, segLen * 1.15, 0.0024, PI, 0, 0);
        sp.put('cone4', '#69201d', flagW * 0.65, -segLen * 0.46, 0, flagW * 0.38, segLen * 1.0, 0.0024, PI, 0, 0);
      }
      const cloth = new T.Mesh(
        sp.build(),
        new T.MeshStandardMaterial({vertexColors: true, roughness: 0.92, metalness: 0.04, side: T.DoubleSide}),
      );
      cloth.castShadow = true;
      pivot.add(cloth);
      if (i === 0) {
        const emb = new T.Mesh(
          PRIMS.oct,
          new T.MeshStandardMaterial({color: '#cfc09c', roughness: 0.78, metalness: 0.16}),
        );
        emb.position.set(flagW * 0.45, -segLen * 0.68, 0);
        emb.scale.set(flagW * 0.4, flagW * 0.5, 0.004);
        pivot.add(emb);
      }
      parent.add(pivot);
      segs.push(pivot);
      parent = pivot;
    }
    campGroup.add(g);
    banners.push({segs, phase});
  };

  makeBanner(-0.032, -0.028, 0.144, 0.034, 0.072, 0.36, 0);
  makeBanner(0.034, 0.036, 0.106, 0.026, 0.055, -0.25, 2.2);

  // 克制飞溅的细圆余烬火星与通透淡青灰营烟
  const sparks = new T.InstancedMesh(
    PRIMS.sphereLo,
    new T.MeshBasicMaterial({color: '#d9964a', transparent: true, opacity: 0.64}),
    SPARK_COUNT,
  );
  sparks.frustumCulled = false;
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  campGroup.add(sparks);

  const smoke = new T.InstancedMesh(
    PRIMS.ico1,
    new T.MeshBasicMaterial({
      color: '#6b7778',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
    SMOKE_COUNT,
  );
  smoke.frustumCulled = false;
  smoke.instanceMatrix.setUsage(T.DynamicDrawUsage);
  campGroup.add(smoke);

  const tmpM = mat4();
  const tmpS = new T.Vector3();

  const animate = (sec) => {
    for (const f of flameMeshes) {
      const flick = 0.88 + 0.18 * sin(sec * 10.5 + f.phase) + 0.08 * sin(sec * 21 + f.phase * 2);
      f.mesh.scale.set(f.sx * (0.95 + 0.08 * cos(sec * 8.5 + f.phase)), f.sy * flick, f.sx);
      f.mesh.rotation.z = 0.075 * sin(sec * 7.2 + f.phase);
      f.mesh.rotation.x = 0.05 * cos(sec * 6.0 + f.phase);
    }
    gateFlames.forEach((fg, i) => {
      fg.scale.set(1, 0.86 + 0.2 * sin(sec * 12 + i * 2.1), 1);
      fg.rotation.z = 0.09 * sin(sec * 8 + i);
    });
    for (const b of banners) {
      b.segs.forEach((seg, idx) => {
        const w = sec * 3.8 + b.phase - idx * 0.85;
        seg.rotation.y = (0.12 + idx * 0.11) * sin(w);
        seg.rotation.z = (0.03 + idx * 0.07) * sin(w * 1.15 + 0.6);
      });
    }
    for (let i = 0; i < SPARK_COUNT; i++) {
      const life = (sec * (0.42 + (i % 5) * 0.06) + i * 0.19) % 1;
      const src = i < 16 ? 0 : i < 19 ? 1 : 2;
      const sx = src === 0 ? fx : src === 1 ? -0.036 : 0.036;
      const sy = src === 0 ? 0.022 : 0.082;
      const sz = src === 0 ? fz : 0.072;
      const ang = i * 2.39 + sec * 1.35;
      const spread = (src === 0 ? 0.022 : 0.01) * life;
      const h = (src === 0 ? 0.11 : 0.048) * life;
      const sc = (src === 0 ? 0.0028 : 0.0020) * sin(PI * life);
      tmpM.makeRotationY(ang).scale(tmpS.set(sc, sc * 1.25, sc)).setPosition(sx + sin(ang) * spread, sy + h, sz + cos(ang) * spread);
      sparks.setMatrixAt(i, tmpM);
    }
    sparks.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const life = (sec * 0.2 + i / SMOKE_COUNT) % 1;
      const mainTent = i % 3 === 0;
      const bx = mainTent ? 0 : fx;
      const by = mainTent ? 0.108 : 0.058;
      const bz = mainTent ? -0.04 : fz;
      const driftX = (0.048 + 0.01 * sin(sec * 0.8 + i)) * life;
      const driftZ = -0.024 * life + 0.008 * sin(i * 1.7 + sec);
      const sc = (mainTent ? 0.026 : 0.034) * Math.pow(sin(PI * life), 0.72);
      tmpM.makeRotationY(i + sec * 0.3).scale(tmpS.set(sc, sc * 0.82, sc)).setPosition(bx + driftX, by + life * 0.14, bz + driftZ);
      smoke.setMatrixAt(i, tmpM);
    }
    smoke.instanceMatrix.needsUpdate = true;
  };
  animate.setVisible = (show) => {
    campGroup.visible = show;
    if (campShadow) campShadow.visible = show;
  };
  return animate;
}

// ======================= 野狼几何体（修长真实比例荒原狼，去方块头） =======================
function buildWolfGeos() {
  const furDark = '#3a3e3f';
  const furMid = '#585c59';
  const furLight = '#87857c';
  const furBelly = '#a89f8f';
  const accent = '#682d25';

  const body = new Parts();
  // 深胸收腹的流线狼躯（胸阔腰细、肩略高）
  body.put('sphere', furMid, 0, 0.0175, 0.009, 0.0155, 0.015, 0.021); // 胸腔
  body.put('sphere', furBelly, 0, 0.0135, 0.008, 0.012, 0.01, 0.018); // 胸腹浅毛
  body.put('taperSoft', furDark, 0, 0.017, -0.003, 0.0135, 0.02, 0.013, -PI * 0.52); // 腰背衔接
  body.put('sphere', furMid, 0, 0.0165, -0.012, 0.0132, 0.0128, 0.016); // 后胯
  // 自然向后顺滑的肩颈鬃毛与背脊深毛
  body.put('taper8', furLight, 0, 0.0225, 0.012, 0.014, 0.014, 0.016, -0.95);
  body.put('taper8', furDark, 0, 0.0215, 0.001, 0.009, 0.016, 0.009, -1.48);
  // 细颈衔接头部
  body.put('taper8', furMid, 0, 0.021, 0.018, 0.0115, 0.014, 0.0115, 0.85);
  // 低调暗红部族战纹（窄带皮饰）
  body.put('ring8', accent, 0, 0.018, 0.004, 0.0158, 0.0028, 0.0158, PI * 0.5);

  const head = new Parts();
  // 流线狼颅 + 尖细渐变吻部 + 下颌 + 警觉尖耳（彻底告别方块头）
  head.put('sphere', furMid, 0, 0.0015, 0.005, 0.0128, 0.0112, 0.0145);
  head.put('sphere', furLight, 0, -0.0008, 0.004, 0.0145, 0.0085, 0.0105); // 颊毛轮廓
  head.put('taper8', furDark, 0, -0.0005, 0.0165, 0.0082, 0.0145, 0.0072, PI * 0.54); // 渐细吻部
  head.put('sphereLo', '#222122', 0, 0.0005, 0.0235, 0.0038, 0.0032, 0.0032); // 鼻尖
  head.put('taper8', furBelly, 0, -0.0045, 0.0155, 0.0056, 0.0115, 0.004, PI * 0.58); // 下颌
  for (const s of [-1, 1]) {
    head.put('cone4', furBelly, s * 0.0024, -0.004, 0.0205, 0.0015, 0.0036, 0.0015, PI);
    head.put('cone10', furDark, s * 0.0046, 0.0088, 0.002, 0.0046, 0.0105, 0.0056, -0.22, s * -0.18, s * -0.2);
    head.put('cone7', '#7a6f67', s * 0.0046, 0.0082, 0.0032, 0.0026, 0.0072, 0.0025, -0.22, s * -0.18, s * -0.2);
  }

  const eyes = new Parts();
  for (const s of [-1, 1]) {
    eyes.put('sphereLo', '#d49a4c', s * 0.0038, 0.0032, 0.0112, 0.0024, 0.0018, 0.0022);
  }

  const tail = new Parts();
  // 自然蓬松下垂微扬的狼尾
  tail.put('taper8', furMid, 0, -0.001, -0.009, 0.0068, 0.017, 0.0062, -1.28);
  tail.put('taper8', furDark, 0, -0.004, -0.02, 0.0056, 0.014, 0.0052, -1.42);
  tail.put('cone10', '#2c3031', 0, -0.005, -0.029, 0.0048, 0.009, 0.0044, -1.52);

  const leg = new Parts();
  // 修长兽腿 + 肌腱过渡 + 小巧狼爪
  leg.put('taperSoft', furMid, 0, -0.0045, -0.0005, 0.0054, 0.0095, 0.0058, -0.12);
  leg.put('taperSoft', furDark, 0, -0.0115, 0.0008, 0.0036, 0.009, 0.0038, 0.08);
  leg.put('sphereLo', '#2b2a29', 0, -0.0155, 0.0024, 0.0042, 0.0034, 0.0058);

  const flash = new Parts();
  flash.put('sphereLo', '#e8d8b5', 0, 0.017, 0.006, 0.022, 0.02, 0.052);

  return {
    body: body.build(),
    head: head.build(),
    eyes: eyes.build(),
    tail: tail.build(),
    leg: leg.build(),
    flash: flash.build(),
  };
}

// ======================= 异族掠兵几何体（人体比例 + 风化铠甲 + 暗红布 + 古铜冷钢） =======================
function buildRaiderGeos() {
  const leather = '#42332a';
  const leatherDark = '#2d231e';
  const cloth = '#6d231f';
  const clothDark = '#4f1816';
  const clothTrim = '#b8a586';
  const steel = '#6d777e';
  const steelDark = '#3f484e';
  const bronze = '#9b7b4b';
  const patina = '#4a6b66';
  const bone = '#d3c5a6';
  const skin = '#9c785c';
  const fur = '#585149';

  const body = new Parts();
  const metal = new Parts();
  // 贴近真人比例的肩腰廓形（肩宽约 0.022、腰窄、裙甲贴合）
  body.put('taper8', clothDark, 0, 0.017, 0, 0.0185, 0.012, 0.0135, 0, 0, 0); // 暗红下摆战裙
  body.put('taperSoft', leather, 0, 0.026, 0, 0.0175, 0.013, 0.0125); // 腰胸皮甲
  body.put('sphere', leatherDark, 0, 0.032, 0, 0.021, 0.012, 0.0135); // 上胸廓
  body.put('sphere', fur, 0, 0.037, -0.001, 0.0225, 0.007, 0.0155); // 毛皮领巾
  // 皮带与斜挎暗红带
  body.put('cyl10', leatherDark, 0, 0.0215, 0, 0.0168, 0.0036, 0.0125);
  body.put('box', cloth, 0, 0.0295, 0.0062, 0.016, 0.0036, 0.003, 0, 0, 0.56);
  // 风化古铜扣环与冷钢肩甲（不对称）
  metal.put('box', bronze, 0, 0.0215, 0.0066, 0.005, 0.0044, 0.0028);
  metal.put('sphereLo', steel, 0.0115, 0.034, 0, 0.0095, 0.0085, 0.0095);
  metal.put('sphereLo', bronze, -0.0115, 0.0345, 0, 0.0108, 0.0092, 0.0105);
  metal.put('ring8', patina, -0.0118, 0.032, 0, 0.0112, 0.0025, 0.0108);
  body.put('cone10', bone, -0.0145, 0.0395, -0.001, 0.0045, 0.01, 0.0045, -0.1, 0, 0.62);

  const head = new Parts();
  const hMetal = new Parts();
  // 自然比例人首 + 海岛古文明尖顶护鼻钢盔与小巧骨角
  head.put('sphere', skin, 0, 0.0048, 0.0008, 0.0112, 0.0128, 0.0118);
  head.put('box', '#2e2520', 0, 0.0008, 0.0052, 0.009, 0.0048, 0.0042); // 深色短髯
  hMetal.put('sphere', steelDark, 0, 0.0072, -0.0004, 0.0128, 0.01, 0.0132);
  hMetal.put('cone10', steel, 0, 0.0128, -0.0005, 0.0126, 0.0075, 0.013);
  hMetal.put('ring8', bronze, 0, 0.0072, -0.0002, 0.0134, 0.0022, 0.0136);
  hMetal.put('box', bronze, 0, 0.0045, 0.0068, 0.002, 0.006, 0.0018); // 护鼻梁
  head.put('box', cloth, 0, 0.012, -0.005, 0.0032, 0.007, 0.0085, 0.3); // 暗红小盔缨
  for (const s of [-1, 1]) {
    head.put('taper8', bone, s * 0.0072, 0.0105, 0.0008, 0.0032, 0.0088, 0.0032, 0.12, 0, s * -0.78);
    head.put('cone7', '#b5a687', s * 0.0108, 0.015, 0.002, 0.0028, 0.0075, 0.0028, 0.25, 0, s * -0.32);
  }

  const eyes = new Parts();
  for (const s of [-1, 1]) {
    eyes.put('sphereLo', '#cfa05e', s * 0.0026, 0.0046, 0.0064, 0.0015, 0.0012, 0.0012);
  }

  // 垂坠感暗红旧披风（修长飘逸 + 羊皮纸窄边）
  const cape = new Parts();
  cape.put('box', cloth, 0, -0.012, -0.0026, 0.019, 0.025, 0.0022, 0.16);
  cape.put('box', clothDark, 0, -0.024, -0.005, 0.0225, 0.011, 0.002, 0.22);
  cape.put('box', clothTrim, 0, -0.0012, -0.0012, 0.0185, 0.0026, 0.003, 0.1);
  cape.put('cone4', clothDark, -0.0068, -0.031, -0.0068, 0.0085, 0.0085, 0.0022, PI - 0.22);
  cape.put('cone4', cloth, 0.0068, -0.032, -0.0068, 0.009, 0.0095, 0.0022, PI - 0.22);

  // 左臂 + 写实风化木铁圆盾（暗红羊皮纸双色 + 古铜箍 + 冷钢盾脐）
  const lArm = new Parts();
  const lMetal = new Parts();
  lArm.put('taperSoft', leather, 0, -0.006, 0.0015, 0.0056, 0.014, 0.0056, -0.25);
  lArm.put('sphereLo', skin, 0, -0.0128, 0.004, 0.0044, 0.0044, 0.0044);
  lArm.put('cyl10', '#543c2c', -0.0055, -0.0105, 0.0095, 0.022, 0.003, 0.022, 1.48, -0.45, 0);
  lArm.put('box', cloth, -0.0058, -0.0105, 0.0112, 0.0085, 0.018, 0.002, -0.08, -0.45, 0);
  lArm.put('box', clothTrim, -0.0022, -0.0105, 0.0105, 0.006, 0.016, 0.0018, -0.08, -0.45, 0);
  lMetal.put('ring8', bronze, -0.0055, -0.0105, 0.0095, 0.0235, 0.0034, 0.0235, 1.48, -0.45, 0);
  lMetal.put('sphereLo', steel, -0.0064, -0.0105, 0.013, 0.0068, 0.0068, 0.0046);

  // 右臂 + 冷钢胡须战斧（无发光玩具橙刃！）
  const rArm = new Parts();
  const rBlade = new Parts();
  rArm.put('taperSoft', leather, 0, -0.006, 0.002, 0.0056, 0.014, 0.0056, -0.35);
  rArm.put('sphereLo', skin, 0, -0.0128, 0.005, 0.0044, 0.0044, 0.0044);
  rArm.put('cyl6', '#4a3527', 0.001, -0.012, 0.014, 0.003, 0.035, 0.003, PI * 0.54);
  rBlade.put('box', steelDark, 0.001, -0.01, 0.026, 0.0032, 0.016, 0.01, 0.12);
  rBlade.put('box', '#96a0a6', 0.001, -0.011, 0.0315, 0.0018, 0.019, 0.0045, 0.12);
  rBlade.put('cone4', steel, 0.001, -0.012, 0.036, 0.0034, 0.007, 0.0034, PI * 0.52);

  const leg = new Parts();
  leg.put('taperSoft', '#383d40', 0, -0.0055, 0, 0.006, 0.012, 0.0064);
  leg.put('taperSoft', leatherDark, 0, -0.013, 0.0005, 0.0052, 0.009, 0.0056);
  leg.put('sphereLo', '#29211d', 0, -0.0172, 0.0024, 0.0056, 0.004, 0.0085);

  const flash = new Parts();
  flash.put('sphereLo', '#eadbc0', 0, 0.029, 0, 0.028, 0.056, 0.024);

  return {
    body: body.build(),
    bodyMetal: metal.build(),
    head: head.build(),
    headMetal: hMetal.build(),
    eyes: eyes.build(),
    cape: cape.build(),
    lArm: lArm.build(),
    lArmMetal: lMetal.build(),
    rArm: rArm.build(),
    rBlade: rBlade.build(),
    leg: leg.build(),
    flash: flash.build(),
  };
}

// ======================= 首领主题（哑光暗红古铜 / 霜雾冷钢 / 暗紫玄武岩） =======================
const BOSS_THEMES = [
  // 0: 赤角兽王（配合 Tripo 写实模型，轻薄哑光暗红血槽 + 古铜细边）
  {
    ring: '#7a442c',
    berserkRing: '#b04426',
    berserkGlow: 0x8f301a,
    hitGlow: 0xd4ba8f,
    borderA: [0.28, 0.22, 0.14],
    borderB: [0.58, 0.46, 0.29],
    fillA: [0.34, 0.08, 0.07],
    fillB: [0.54, 0.15, 0.11],
    fillC: [0.68, 0.27, 0.18],
    barH: 0.232,
    barSize: [0.102, 0.0064],
  },
  // 1: 苍岚兽王（苍青古铜、风化银白翅冠、霜雾冷钢）
  {
    ring: '#436d76',
    berserkRing: '#73a4af',
    berserkGlow: 0x327585,
    hitGlow: 0xcedfe4,
    borderA: [0.26, 0.32, 0.33],
    borderB: [0.52, 0.60, 0.60],
    fillA: [0.10, 0.24, 0.28],
    fillB: [0.18, 0.40, 0.46],
    fillC: [0.42, 0.62, 0.66],
    barH: 0.210,
    barSize: [0.100, 0.0062],
  },
  // 2: 裂岩兽王（玄武岩甲、风化古铜、沉稳暗紫晶）
  {
    ring: '#5d4870',
    berserkRing: '#8a5ea2',
    berserkGlow: 0x5c3178,
    hitGlow: 0xdcd0e5,
    borderA: [0.27, 0.23, 0.30],
    borderB: [0.50, 0.45, 0.56],
    fillA: [0.20, 0.11, 0.28],
    fillB: [0.36, 0.20, 0.48],
    fillC: [0.56, 0.40, 0.68],
    barH: 0.194,
    barSize: [0.108, 0.0068],
  },
];

function createBossBar(root, theme) {
  const barUniforms = {
    uHp: {value: 1},
    uTrail: {value: 1},
    uHit: {value: 0},
    uBerserk: {value: 0},
    uTime: {value: 0},
    uSize: {value: new T.Vector2(theme.barSize[0], theme.barSize[1])},
    uBorderA: {value: new T.Vector3(...theme.borderA)},
    uBorderB: {value: new T.Vector3(...theme.borderB)},
    uFillA: {value: new T.Vector3(...theme.fillA)},
    uFillB: {value: new T.Vector3(...theme.fillB)},
    uFillC: {value: new T.Vector3(...theme.fillC)},
  };
  const barMat = new T.ShaderMaterial({
    uniforms: barUniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    vertexShader: `
      uniform vec2 uSize;
      uniform float uHit;
      uniform float uBerserk;
      uniform float uTime;
      varying vec2 vUv;
      varying float vVis;
      void main() {
        vUv = uv;
        vec3 viewNormal = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 viewDir = projectionMatrix[3][3] > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-mv.xyz);
        // 严格隐藏星球背面血条，避免隔山/跨地平线浮空穿模
        vVis = smoothstep(0.03, 0.18, dot(viewNormal, viewDir));
        float sc = length((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        float shake = (uHit * 0.0020 + uBerserk * 0.0004) * sin(uTime * 48.0);
        float swell = 1.0 + uBerserk * (0.022 + 0.008 * sin(uTime * 6.5));
        // 轻度朝向观察者提拉深度，避免被自身兽角/鬃毛切到，同时仍受山体/建筑/VR面板遮挡
        mv.z += 0.032 * sc;
        mv.xy += (position.xy * uSize * swell * vec2(1.03, 1.48) + vec2(shake, 0.0)) * sc;
        gl_Position = vVis > 0.01 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uHp;
      uniform float uTrail;
      uniform float uHit;
      uniform float uBerserk;
      uniform float uTime;
      uniform vec3 uBorderA;
      uniform vec3 uBorderB;
      uniform vec3 uFillA;
      uniform vec3 uFillB;
      uniform vec3 uFillC;
      varying vec2 vUv;
      varying float vVis;
      void main() {
        float bx = abs(vUv.x - 0.5) * 2.0;
        float by = abs(vUv.y - 0.5) * 2.0;
        float aaX = clamp(fwidth(bx), 0.004, 0.045);
        float aaY = clamp(fwidth(by), 0.012, 0.085);
        if (vVis < 0.02) discard;
        // 轻微收窄成古铜锻铁薄片轮廓，带细腻暗影外圈
        float chamfer = smoothstep(0.92, 0.99, bx) * 0.42;
        float halfH = 0.68 - chamfer * 0.34;
        float outerShape = (1.0 - smoothstep(0.95 - aaX, 0.99 + aaX, bx))
                         * (1.0 - smoothstep(halfH + 0.24 - aaY, halfH + 0.30 + aaY, by));
        if (outerShape < 0.01) discard;
        float frameMask = (1.0 - smoothstep(0.94 - aaX, 0.96 + aaX, bx))
                        * (1.0 - smoothstep(halfH - aaY, halfH + aaY, by));
        // 轻薄古铜边（内嵌暗红哑光血槽）
        vec2 pad = vec2(0.036, 0.26);
        float inX = step(pad.x, vUv.x) * step(vUv.x, 1.0 - pad.x);
        float inY = step(pad.y, vUv.y) * step(vUv.y, 1.0 - pad.y);
        float innerMask = inX * inY;
        float uy = clamp((vUv.y - pad.y) / (1.0 - 2.0 * pad.y), 0.0, 1.0);
        float ux = clamp((vUv.x - pad.x) / (1.0 - 2.0 * pad.x), 0.0, 1.0);
        // 古铜金属细框：上沿微亮、下沿压暗
        vec3 borderCol = mix(uBorderA, uBorderB, smoothstep(0.20, 0.85, (vUv.y - 0.16) / 0.68));
        float pulse = 0.5 + 0.5 * sin(uTime * 6.5);
        borderCol = mix(borderCol, mix(vec3(0.58, 0.18, 0.12), uFillC, 0.32), uBerserk * (0.28 + 0.22 * pulse));
        // 哑光暗红血槽与内阴影
        vec3 bg = mix(vec3(0.042, 0.056, 0.062), vec3(0.072, 0.092, 0.098), smoothstep(0.0, 0.55, uy));
        vec3 fill = mix(uFillA, uFillB, smoothstep(0.0, 0.95, ux));
        fill = mix(fill, uFillC, smoothstep(0.58, 1.0, uy) * 0.20);
        fill *= mix(0.76, 1.0, smoothstep(0.0, 0.35, uy));
        fill += (0.015 + 0.045 * uBerserk) * sin(ux * 12.0 - uTime * (2.6 + 4.5 * uBerserk));
        vec3 bar = bg;
        if (ux <= uTrail) bar = mix(vec3(0.56, 0.47, 0.34), uBorderB, 0.25);
        if (ux <= uHp) bar = fill;
        float tick = step(0.955, 1.0 - abs(fract(ux * 4.0) - 0.5) * 2.0) * step(0.06, ux) * step(ux, 0.94);
        bar = mix(bar, vec3(0.06, 0.08, 0.085), tick * 0.52);
        bar = mix(bar, vec3(0.84, 0.72, 0.52), uHit * 0.28);
        vec3 bodyCol = mix(borderCol, bar, innerMask);
        vec3 shadowRim = vec3(0.03, 0.045, 0.048);
        vec3 col = mix(shadowRim, bodyCol, frameMask);
        float a = mix(0.52, 0.90, frameMask) * outerShape * vVis;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const barMesh = new T.Mesh(new T.PlaneGeometry(1, 1), barMat);
  barMesh.renderOrder = 14;
  barMesh.frustumCulled = false;
  root.add(barMesh);
  return {barMesh, barUniforms};
}

// 纤细贴地古纹攻击范围环（抗锯齿细线 + 轻微缺口刻度 + 柔和近晕）
function createBossRing(rig, theme, outerR) {
  const ringGeo = new T.PlaneGeometry(outerR * 2, outerR * 2, 22, 22);
  ringGeo.rotateX(-PI * 0.5);
  curvePlaneOnGlobe(ringGeo, 0.0024);
  const ringUniforms = {
    uColor: {value: new T.Color(theme.ring)},
    uOpacity: {value: 0.28},
    uAlert: {value: 0},
    uTime: {value: 0},
  };
  const ringMat = new T.ShaderMaterial({
    uniforms: ringUniforms,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 vP;
      void main() {
        vP = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uAlert;
      uniform float uTime;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        float aa = clamp(fwidth(r), 0.004, 0.045);
        if (r > 1.0 || r < 0.62) discard;
        float a = atan(vP.y, vP.x);
        // 断裂式四向罗盘蚀弧：克制提示站位范围，彻底避免连续发光大圆环
        float arcMask = smoothstep(0.28, 0.46, abs(sin(a * 2.0)));
        float mainBand = (1.0 - smoothstep(0.009, 0.016 + aa, abs(r - 0.85))) * arcMask;
        float tick = (1.0 - smoothstep(0.018, 0.044 + aa, abs(r - 0.85))) * step(0.985, cos(a * 8.0)) * 0.65;
        float shape = mainBand + tick * 0.55;
        float alpha = clamp(shape * uOpacity * (0.78 + uAlert * 0.58), 0.0, 0.54);
        if (alpha < 0.01) discard;
        vec3 col = mix(uColor, uColor * 1.18 + vec3(0.10, 0.03, 0.0), uAlert * (0.45 + 0.20 * sin(uTime * 7.0)));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  ringMat.forceSinglePass = true;
  const ring = new T.Mesh(ringGeo, ringMat);
  ring.renderOrder = 2;
  rig.add(ring);
  return {ring, ringMat, ringUniforms};
}

// ======================= 大型首领变体装具（0 赤角 / 1 苍岚 / 2 裂岩） =======================
function buildBossRig(root, variant = 0) {
  const v = ((variant | 0) % 3 + 3) % 3;
  const theme = BOSS_THEMES[v];

  const bossMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: v === 2 ? 0.86 : 0.78,
    metalness: v === 1 ? 0.20 : 0.14,
    emissive: new T.Color(0x000000),
    emissiveIntensity: 0,
  });
  const metalMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.68,
    emissive: new T.Color(0x000000),
    emissiveIntensity: 0,
  });
  const glowMat = new T.MeshBasicMaterial({vertexColors: true});

  const makeTri = (parent, litP, metP, glowP) => {
    const g = new T.Group();
    if (litP && !litP.empty) {
      const m = new T.Mesh(litP.build(), bossMat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    if (metP && !metP.empty) {
      const mm = new T.Mesh(metP.build(), metalMat);
      mm.castShadow = true;
      mm.receiveShadow = true;
      g.add(mm);
    }
    if (glowP && !glowP.empty) g.add(new T.Mesh(glowP.build(), glowMat));
    parent.add(g);
    return g;
  };

  const rig = new T.Group();
  root.add(rig);

  // 克制纤细的古纹地面警示环与柔边深松石接触阴影
  const ringOuter = v === 2 ? 0.088 : v === 1 ? 0.074 : 0.082;
  const {ring, ringMat, ringUniforms} = createBossRing(rig, theme, ringOuter);

  const shGeo = new T.CircleGeometry(v === 2 ? 0.086 : v === 1 ? 0.068 : 0.078, 28);
  shGeo.rotateX(-PI * 0.5);
  const shMesh = new T.Mesh(
    shGeo,
    new T.MeshBasicMaterial({
      map: getRadialShadowTex(),
      color: '#0d1a1c',
      transparent: true,
      opacity: v === 2 ? 0.48 : 0.40,
      depthWrite: false,
    }),
  );
  shMesh.position.set(0.005, 0.002, 0.004);
  shMesh.renderOrder = 1;
  rig.add(shMesh);

  const bodyPivot = new T.Group();
  const baseBodyY = v === 1 ? 0.068 : v === 2 ? 0.057 : 0.062;
  bodyPivot.position.set(0, baseBodyY, 0);
  rig.add(bodyPivot);

  const headPivot = new T.Group();
  const jawPivot = new T.Group();
  const arms = [];
  const legs = [];
  const wings = [];
  const tailPivot = new T.Group();
  const orbitGroup = new T.Group();
  const orbitShards = [];

  if (v === 0) {
    // ---------- Variant 0: 赤角兽王（备选程序化网格：玄岩 + 风化古铜 + 暗红布 + 沉稳余烬） ----------
    const obs = '#2d3234';
    const obsMid = '#414647';
    const obsLight = '#595854';
    const bronze = '#a3804a';
    const bronzeBright = '#c8a66a';
    const crimson = '#6e2420';
    const ember = '#c45b2c';
    const emberCore = '#e09a4e';

    const tL = new Parts(), tM = new Parts(), tG = new Parts();
    tL.put('sphere', obs, 0, 0.012, 0.008, 0.07, 0.054, 0.052);
    tL.put('taper8', obsMid, 0, -0.019, -0.006, 0.048, 0.036, 0.04);
    tL.put('sphere', obsLight, 0, 0.028, -0.006, 0.062, 0.038, 0.046);
    tM.put('box', bronze, 0, 0.012, 0.032, 0.04, 0.008, 0.01);
    for (const s of [-1, 1]) {
      tM.put('box', bronze, s * 0.016, 0.02, 0.03, 0.022, 0.006, 0.009, 0, 0, s * 0.52);
      tM.put('box', bronzeBright, s * 0.013, -0.002, 0.027, 0.02, 0.005, 0.009, 0, 0, s * -0.45);
      tL.put('sphere', obsMid, s * 0.044, 0.025, 0.004, 0.034, 0.028, 0.034);
      tM.put('ring8', bronze, s * 0.045, 0.024, 0.004, 0.036, 0.006, 0.036, 0, 0, s * -0.25);
      addTusk(tL, '#cfc09e', s * 0.05, 0.034, 0.002, 0.032, 0.0075, -0.15, 0, s * -0.62, 0.25);
      tL.put('box', crimson, s * 0.047, -0.002, -0.008, 0.015, 0.036, 0.0035, 0.12, s * 0.3);
      tM.put('box', bronze, s * 0.047, -0.018, -0.01, 0.016, 0.0035, 0.0045, 0.12, s * 0.3);
    }
    tG.put('oct', ember, 0, 0.009, 0.031, 0.021, 0.024, 0.014);
    tG.put('oct', emberCore, 0, 0.009, 0.035, 0.011, 0.013, 0.008);
    for (let i = 0; i < 4; i++) {
      const hz = 0.004 - i * 0.016;
      const hy = 0.046 - i * 0.011;
      tL.put('cone10', obsLight, 0, hy, hz, 0.014, 0.026 - i * 0.004, 0.016, -0.52);
    }
    tL.put('box', crimson, 0, -0.034, 0.014, 0.026, 0.028, 0.006, 0.15);
    tM.put('box', bronze, 0, -0.024, 0.017, 0.032, 0.006, 0.008);
    makeTri(bodyPivot, tL, tM, tG);

    headPivot.position.set(0, 0.033, 0.032);
    bodyPivot.add(headPivot);
    const hL = new Parts(), hM = new Parts(), hG = new Parts();
    hL.put('sphere', obs, 0, 0.006, 0.012, 0.04, 0.033, 0.04);
    hL.put('taper8', obsMid, 0, -0.002, 0.028, 0.028, 0.024, 0.022, PI * 0.52);
    hM.put('box', bronze, 0, 0.017, 0.025, 0.032, 0.0055, 0.014, 0.28);
    hM.put('cone10', bronzeBright, 0, 0.03, 0.021, 0.01, 0.029, 0.012, 0.36);
    for (const s of [-1, 1]) {
      hG.put('sphereLo', emberCore, s * 0.011, 0.008, 0.031, 0.007, 0.004, 0.004);
      addTusk(hL, obsLight, s * 0.018, 0.018, 0.01, 0.092, 0.014, -0.1, s * 0.22, s * -0.92, 0.34);
    }
    makeTri(headPivot, hL, hM, hG);

    jawPivot.position.set(0, -0.011, 0.016);
    headPivot.add(jawPivot);
    const jL = new Parts(), jG = new Parts();
    jL.put('taper8', obsMid, 0, -0.005, 0.016, 0.024, 0.024, 0.011, PI * 0.52);
    for (const s of [-1, 1]) jL.put('cone10', '#d8cba8', s * 0.01, 0.004, 0.025, 0.005, 0.015, 0.005, 0.2, 0, s * -0.18);
    jG.put('box', ember, 0, 0.001, 0.014, 0.014, 0.003, 0.012);
    makeTri(jawPivot, jL, null, jG);

    for (const s of [-1, 1]) {
      const ap = new T.Group();
      ap.position.set(s * 0.046, 0.018, 0.008);
      bodyPivot.add(ap);
      const aL = new Parts(), aM = new Parts();
      aL.put('taperSoft', obs, 0, -0.019, 0.002, 0.022, 0.035, 0.022, 0.14);
      aL.put('taperSoft', obsLight, s * 0.002, -0.047, 0.012, 0.026, 0.034, 0.025, -0.16);
      aM.put('ring8', bronze, s * 0.002, -0.038, 0.012, 0.029, 0.007, 0.028, -0.16);
      for (let k = -1; k <= 1; k++) aM.put('cone10', bronzeBright, s * 0.002 + k * 0.008, -0.068, 0.025, 0.005, 0.014, 0.005, PI * 0.72);
      makeTri(ap, aL, aM, null);
      arms.push(ap);

      const lp = new T.Group();
      lp.position.set(s * 0.024, 0.044, -0.01);
      rig.add(lp);
      const lL = new Parts(), lM = new Parts();
      lL.put('taperSoft', obsMid, 0, -0.014, -0.004, 0.022, 0.028, 0.022, -0.15);
      lL.put('taperSoft', obs, 0, -0.033, -0.002, 0.018, 0.02, 0.02);
      lM.put('box', bronze, 0, -0.026, 0.008, 0.02, 0.005, 0.007);
      lL.put('cyl10', obsLight, 0, -0.042, 0.002, 0.024, 0.009, 0.026);
      makeTri(lp, lL, lM, null);
      legs.push(lp);
    }

    tailPivot.position.set(0, -0.016, -0.026);
    bodyPivot.add(tailPivot);
    const taL = new Parts(), taM = new Parts();
    for (let i = 0; i < 4; i++) {
      taL.put('sphereLo', obsMid, 0, -0.005 + i * 0.006, -0.014 - i * 0.017, 0.014 - i * 0.002, 0.013 - i * 0.002, 0.018);
    }
    taM.put('oct', bronze, 0, 0.021, -0.074, 0.022, 0.022, 0.026);
    makeTri(tailPivot, taL, taM, null);

    // 备选程序化赤角兽王的极细古铜灰烬微粒（挂载 Tripo 真模型时会隐藏 orbitGroup）
    orbitGroup.position.set(0, 0.098, -0.004);
    rig.add(orbitGroup);
    const shardMatA = new T.MeshStandardMaterial({color: '#8f7044', roughness: 0.48, metalness: 0.65});
    const shardMatB = new T.MeshStandardMaterial({color: '#7d3524', roughness: 0.65, metalness: 0.2, emissive: '#4d1a0f', emissiveIntensity: 0.35});
    for (let i = 0; i < 4; i++) {
      const shd = new T.Mesh(PRIMS.sphereLo, i % 2 ? shardMatB : shardMatA);
      shd.scale.set(0.0028, 0.0038, 0.0028);
      orbitGroup.add(shd);
      orbitShards.push(shd);
    }
  } else if (v === 1) {
    // ---------- Variant 1: 苍岚兽王（苍青岩甲、风化银白翅冠、霜雾冷钢，流线猛禽狼王） ----------
    const slate = '#23363b';
    const teal = '#334e54';
    const tealLight = '#506f75';
    const boneSilver = '#cfd8d4';
    const parchment = '#e1dfd5';
    const steel = '#7e9399';
    const bronze = '#8d836a';
    const mist = '#6eb1bf';
    const mistCore = '#b6dee3';

    const tL = new Parts(), tM = new Parts(), tG = new Parts();
    // 真实流线猛兽胸腰：圆润宽胸、紧收细腰
    tL.put('sphere', slate, 0, 0.014, 0.007, 0.056, 0.05, 0.048);
    tL.put('taper8', teal, 0, -0.02, -0.008, 0.034, 0.034, 0.032);
    tL.put('sphere', tealLight, 0, 0.03, 0.004, 0.052, 0.03, 0.042);
    tM.put('box', bronze, 0, 0.016, 0.026, 0.032, 0.005, 0.008);
    for (const s of [-1, 1]) {
      tM.put('box', steel, s * 0.013, 0.023, 0.025, 0.021, 0.0048, 0.0075, 0, 0, s * 0.56);
      tM.put('box', boneSilver, s * 0.011, -0.001, 0.022, 0.017, 0.0045, 0.007, 0, 0, s * -0.52);
      // 柔和分层的银灰羽鬃
      tL.put('taper8', boneSilver, s * 0.024, 0.03, -0.004, 0.013, 0.032, 0.015, -0.58, 0, s * -0.36);
    }
    tG.put('oct', mist, 0, 0.011, 0.027, 0.016, 0.022, 0.011);
    tG.put('oct', mistCore, 0, 0.011, 0.031, 0.009, 0.012, 0.007);
    // 海岛风纹暗青腰巾
    tL.put('box', '#2e4e56', 0, -0.035, 0.011, 0.02, 0.032, 0.004, 0.18);
    tM.put('box', bronze, 0, -0.024, 0.013, 0.026, 0.0045, 0.006);
    // 背脊风骨鳍
    for (let i = 0; i < 4; i++) {
      tL.put('cone10', boneSilver, 0, 0.044 - i * 0.011, -0.002 - i * 0.014, 0.007, 0.024 - i * 0.003, 0.012, -0.78);
    }
    makeTri(bodyPivot, tL, tM, tG);

    // 优雅分层可扇动风翼（古骨翅骨 + 羊皮纸银白主羽 + 苍青覆羽）
    for (const s of [-1, 1]) {
      const wp = new T.Group();
      wp.position.set(s * 0.022, 0.032, -0.015);
      bodyPivot.add(wp);
      const wL = new Parts(), wM = new Parts();
      wM.put('taperSoft', steel, s * 0.026, 0.024, -0.008, 0.054, 0.0068, 0.0068, -0.18, s * -0.32, s * 0.52);
      for (let k = 0; k < 4; k++) {
        const len = 0.066 - k * 0.01;
        const col = k === 0 ? parchment : k === 1 ? boneSilver : tealLight;
        wL.put('cone10', col, s * (0.036 + k * 0.014), 0.041 - k * 0.012, -0.012 - k * 0.007, 0.0125, len, 0.0042, -0.36, s * -0.32, s * -(0.56 + k * 0.2));
      }
      makeTri(wp, wL, wM, null);
      wings.push(wp);
    }

    // 写实流线狼王首颅 + 弯曲银白羽冠
    headPivot.position.set(0, 0.035, 0.028);
    bodyPivot.add(headPivot);
    const hL = new Parts(), hM = new Parts(), hG = new Parts();
    hL.put('sphere', teal, 0, 0.005, 0.012, 0.031, 0.025, 0.034);
    hL.put('taper8', slate, 0, -0.001, 0.031, 0.019, 0.026, 0.014, PI * 0.54);
    hL.put('sphereLo', '#1f2526', 0, 0.001, 0.044, 0.006, 0.005, 0.005);
    hM.put('box', bronze, 0, 0.013, 0.022, 0.022, 0.004, 0.018, 0.22);
    for (const s of [-1, 1]) {
      hG.put('sphereLo', mistCore, s * 0.0095, 0.006, 0.027, 0.0055, 0.0032, 0.0035);
      addTusk(hL, boneSilver, s * 0.014, 0.02, 0.005, 0.056, 0.009, -0.38, s * -0.25, s * -0.58, 0.22);
      hL.put('cone10', tealLight, s * 0.024, 0.032, -0.008, 0.008, 0.042, 0.007, -0.68, s * -0.22, s * -0.74);
      hL.put('cone10', boneSilver, s * 0.012, 0.012, 0.002, 0.0075, 0.022, 0.008, -0.58, s * -0.1, s * -0.38);
    }
    hM.put('cone10', steel, 0, 0.026, 0.015, 0.007, 0.032, 0.01, -0.15);
    makeTri(headPivot, hL, hM, hG);

    jawPivot.position.set(0, -0.0075, 0.018);
    headPivot.add(jawPivot);
    const jL = new Parts(), jG = new Parts();
    jL.put('taper8', slate, 0, -0.004, 0.016, 0.015, 0.026, 0.007, PI * 0.56);
    for (const s of [-1, 1]) jL.put('cone10', parchment, s * 0.006, 0.003, 0.025, 0.0038, 0.012, 0.0038, 0.2);
    jG.put('box', mist, 0, 0.001, 0.014, 0.009, 0.0025, 0.011);
    makeTri(jawPivot, jL, null, jG);

    for (const s of [-1, 1]) {
      const ap = new T.Group();
      ap.position.set(s * 0.034, 0.016, 0.006);
      bodyPivot.add(ap);
      const aL = new Parts(), aM = new Parts();
      aL.put('taperSoft', slate, 0, -0.02, 0.002, 0.014, 0.035, 0.015, 0.12);
      aL.put('taperSoft', tealLight, s * 0.002, -0.047, 0.01, 0.016, 0.034, 0.016, -0.2);
      aM.put('ring8', bronze, s * 0.002, -0.037, 0.01, 0.019, 0.005, 0.019, -0.2);
      aM.put('cone4', steel, s * 0.009, -0.048, 0.019, 0.005, 0.035, 0.003, -0.58, 0, s * -0.15);
      for (let k = -1; k <= 1; k++) aM.put('cone10', boneSilver, s * 0.002 + k * 0.005, -0.067, 0.021, 0.0038, 0.014, 0.0038, PI * 0.7);
      makeTri(ap, aL, aM, null);
      arms.push(ap);

      const lp = new T.Group();
      lp.position.set(s * 0.019, 0.048, -0.01);
      rig.add(lp);
      const lL = new Parts(), lM = new Parts();
      lL.put('taperSoft', teal, 0, -0.015, -0.005, 0.015, 0.028, 0.017, -0.22);
      lL.put('taperSoft', slate, 0, -0.036, -0.002, 0.012, 0.024, 0.013);
      lM.put('ring8', bronze, 0, -0.028, 0.005, 0.014, 0.004, 0.014);
      lL.put('sphereLo', '#2c3a3e', 0, -0.045, 0.004, 0.013, 0.007, 0.02);
      makeTri(lp, lL, lM, null);
      legs.push(lp);
    }

    tailPivot.position.set(0, -0.018, -0.022);
    bodyPivot.add(tailPivot);
    const taL = new Parts();
    for (let i = 0; i < 4; i++) {
      taL.put('taper8', i % 2 ? boneSilver : tealLight, 0, 0.003 * i, -0.013 - i * 0.016, 0.011 - i * 0.001, 0.022, 0.01, -1.28);
    }
    taL.put('cone10', parchment, 0, 0.015, -0.072, 0.012, 0.032, 0.006, -1.18);
    makeTri(tailPivot, taL, null, null);

    orbitGroup.position.set(0, 0.095, -0.006);
    rig.add(orbitGroup);
    const wMatA = new T.MeshStandardMaterial({color: '#8ea8ad', roughness: 0.44, metalness: 0.58, transparent: true, opacity: 0.62});
    const wMatB = new T.MeshStandardMaterial({color: '#b9c6c4', roughness: 0.60, metalness: 0.22, emissive: '#2c535e', emissiveIntensity: 0.28, transparent: true, opacity: 0.56});
    for (let i = 0; i < 4; i++) {
      const shd = new T.Mesh(PRIMS.taper8, i % 2 ? wMatB : wMatA);
      shd.scale.set(0.0024, 0.010, 0.0020);
      shd.rotation.z = PI * 0.35;
      orbitGroup.add(shd);
      orbitShards.push(shd);
    }
  } else {
    // ---------- Variant 2: 裂岩兽王（粗厚玄武岩甲、风化古铜箍、沉稳暗紫晶，重击型） ----------
    const stoneDark = '#2d3236';
    const stone = '#41454a';
    const stoneLight = '#5e5e61';
    const bronze = '#8c6f46';
    const gem = '#6d478c';
    const gemBright = '#9c75ba';
    const gemPale = '#cab2db';

    const tL = new Parts(), tM = new Parts(), tG = new Parts();
    // 厚实沉稳的岩甲巨兽胸躯
    tL.put('ico1', stoneDark, 0, 0.01, 0.006, 0.084, 0.062, 0.066);
    tL.put('taperSoft', stone, 0, -0.019, -0.004, 0.064, 0.036, 0.048);
    tL.put('ico1', stoneLight, 0, 0.028, 0.0, 0.072, 0.028, 0.054);
    tM.put('box', bronze, 0, 0.016, 0.036, 0.048, 0.009, 0.012);
    for (const s of [-1, 1]) {
      tL.put('ico1', stoneLight, s * 0.023, 0.006, 0.031, 0.024, 0.038, 0.019);
      tG.put('cone5', gem, s * 0.011, 0.01, 0.037, 0.009, 0.022, 0.009, 0.2, 0, s * -0.26);
    }
    tG.put('oct', gem, 0, 0.006, 0.036, 0.024, 0.026, 0.016);
    tG.put('oct', gemBright, 0, 0.006, 0.041, 0.014, 0.017, 0.011);
    const spines = [
      [0, 0.05, 0.004, 0.016, 0.038, -0.24, 0],
      [-0.022, 0.044, -0.008, 0.013, 0.032, -0.35, 0.34],
      [0.022, 0.044, -0.008, 0.013, 0.032, -0.35, -0.34],
      [0, 0.04, -0.024, 0.014, 0.034, -0.58, 0],
      [0, 0.025, -0.038, 0.012, 0.024, -0.78, 0],
    ];
    for (const [sx, sy, sz, sw, sh, rx, rz] of spines) {
      tG.put('cone5', sx === 0 ? gemBright : gem, sx, sy, sz, sw, sh, sw, rx, 0, rz);
      tL.put('ico1', stoneLight, sx, sy - 0.013, sz, sw * 1.4, 0.015, sw * 1.4);
    }
    for (const s of [-1, 1]) {
      tL.put('ico1', stone, s * 0.054, 0.025, 0.004, 0.04, 0.034, 0.042);
      tM.put('ring8', bronze, s * 0.055, 0.023, 0.004, 0.042, 0.006, 0.042);
      tG.put('cone5', gemBright, s * 0.06, 0.05, 0.002, 0.012, 0.03, 0.012, -0.15, 0, s * -0.45);
      tG.put('cone5', gem, s * 0.07, 0.04, 0.012, 0.01, 0.024, 0.01, 0.28, 0, s * -0.72);
    }
    tL.put('box', stoneLight, 0, -0.032, 0.017, 0.036, 0.026, 0.012, 0.1);
    tM.put('box', bronze, 0, -0.021, 0.02, 0.04, 0.006, 0.01);
    makeTri(bodyPivot, tL, tM, tG);

    headPivot.position.set(0, 0.029, 0.033);
    bodyPivot.add(headPivot);
    const hL = new Parts(), hM = new Parts(), hG = new Parts();
    hL.put('ico1', stoneDark, 0, 0.005, 0.013, 0.044, 0.034, 0.042);
    hM.put('box', bronze, 0, 0.017, 0.022, 0.044, 0.01, 0.028, 0.14);
    hL.put('ico1', stone, 0, -0.004, 0.031, 0.034, 0.017, 0.021);
    hG.put('cone5', gemBright, 0, 0.038, 0.018, 0.013, 0.034, 0.013, 0.15);
    for (const s of [-1, 1]) {
      hG.put('cone5', gem, s * 0.018, 0.03, 0.012, 0.012, 0.032, 0.012, 0.05, 0, s * -0.52);
      hG.put('cone5', gemPale, s * 0.026, 0.021, 0.008, 0.0085, 0.021, 0.0085, 0.18, 0, s * -0.88);
      hG.put('sphereLo', gemPale, s * 0.012, 0.006, 0.034, 0.007, 0.0038, 0.0038);
    }
    makeTri(headPivot, hL, hM, hG);

    jawPivot.position.set(0, -0.012, 0.018);
    headPivot.add(jawPivot);
    const jL = new Parts(), jG = new Parts();
    jL.put('taperSoft', stone, 0, -0.006, 0.018, 0.034, 0.014, 0.026);
    for (const s of [-1, 1]) jL.put('cone5', gemPale, s * 0.012, 0.004, 0.026, 0.006, 0.014, 0.006, 0.15, 0, s * -0.15);
    jG.put('box', gem, 0, 0.001, 0.015, 0.02, 0.004, 0.012);
    makeTri(jawPivot, jL, null, jG);

    for (const s of [-1, 1]) {
      const ap = new T.Group();
      ap.position.set(s * 0.056, 0.016, 0.008);
      bodyPivot.add(ap);
      const aL = new Parts(), aM = new Parts(), aG = new Parts();
      const big = s > 0 ? 1.22 : 1.0;
      aL.put('taperSoft', stone, 0, -0.019, 0.002, 0.026, 0.034, 0.026, 0.1);
      aL.put('ico1', stoneLight, s * 0.003, -0.048, 0.012, 0.036 * big, 0.034 * big, 0.036 * big);
      aM.put('ring8', bronze, s * 0.003, -0.036, 0.012, 0.037 * big, 0.008, 0.037 * big);
      aG.put('cone5', gemBright, s * 0.013 * big, -0.048, 0.024, 0.01 * big, 0.024 * big, 0.01 * big, 0.55, 0, s * -0.45);
      makeTri(ap, aL, aM, aG);
      arms.push(ap);

      const lp = new T.Group();
      lp.position.set(s * 0.03, 0.042, -0.008);
      rig.add(lp);
      const lL = new Parts(), lM = new Parts();
      lL.put('taperSoft', stone, 0, -0.014, -0.002, 0.027, 0.028, 0.028);
      lL.put('taperSoft', stoneDark, 0, -0.03, 0.002, 0.029, 0.015, 0.029);
      lM.put('ring8', bronze, 0, -0.026, 0.002, 0.031, 0.005, 0.031);
      lL.put('cyl10', stoneDark, 0, -0.041, 0.004, 0.034, 0.01, 0.034);
      makeTri(lp, lL, lM, null);
      legs.push(lp);
    }

    tailPivot.position.set(0, -0.014, -0.03);
    bodyPivot.add(tailPivot);
    const taL = new Parts(), taG = new Parts();
    for (let i = 0; i < 3; i++) {
      taL.put('ico1', i % 2 ? stoneLight : stone, 0, i * 0.004, -0.016 - i * 0.016, 0.018, 0.017, 0.02);
    }
    taL.put('ico1', stoneLight, 0, 0.012, -0.06, 0.03, 0.028, 0.03);
    taG.put('cone5', gemBright, 0, 0.024, -0.061, 0.011, 0.024, 0.011, -0.35);
    makeTri(tailPivot, taL, null, taG);

    orbitGroup.position.set(0, 0.094, -0.004);
    rig.add(orbitGroup);
    const cMatA = new T.MeshStandardMaterial({color: '#564a60', roughness: 0.62, metalness: 0.28, emissive: '#2b1b38', emissiveIntensity: 0.28});
    const cMatB = new T.MeshStandardMaterial({color: '#72607c', roughness: 0.56, metalness: 0.20});
    for (let i = 0; i < 4; i++) {
      const shd = new T.Mesh(PRIMS.ico1, i % 2 ? cMatB : cMatA);
      shd.scale.set(0.0038, 0.0052, 0.0038);
      orbitGroup.add(shd);
      orbitShards.push(shd);
    }
  }

  const {barMesh, barUniforms} = createBossBar(root, theme);

  return {
    variant: v,
    theme,
    rig,
    bossMat,
    metalMat,
    bodyPivot,
    baseBodyY,
    headPivot,
    jawPivot,
    arms,
    legs,
    wings,
    tailPivot,
    orbitGroup,
    orbitShards,
    ring,
    ringMat,
    ringUniforms,
    shMesh,
    barMesh,
    barUniforms,
    berserk: 0,
  };
}

// ======================= 小兵/野狼批处理血条（轻薄哑光暗红 + 古铜细边 + 掉血残影） =======================
function buildUnitBars(root) {
  const geo = new T.PlaneGeometry(1, 1);
  const data = new Float32Array(MAX_BARS * 4);
  const attr = new T.InstancedBufferAttribute(data, 4);
  attr.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('aData', attr);

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthTest: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 aData; // x: hpFrac, y: hit, z: isRaider, w: trail
      varying vec2 vUv;
      varying vec4 vData;
      varying float vVis;
      void main() {
        vUv = uv;
        vData = aData;
        #ifdef USE_INSTANCING
          vec3 viewNormal = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sc = length((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        #else
          vec3 viewNormal = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sc = length((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        #endif
        vec3 viewDir = projectionMatrix[3][3] > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-mv.xyz);
        vVis = smoothstep(0.03, 0.18, dot(viewNormal, viewDir));
        vec2 sz = mix(vec2(0.036, 0.0042), vec2(0.042, 0.0048), aData.z);
        mv.z += 0.016 * sc;
        mv.xy += position.xy * sz * sc;
        gl_Position = vVis > 0.01 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec4 vData;
      varying float vVis;
      void main() {
        if (vVis < 0.02) discard;
        vec2 pad = vec2(0.038, 0.22);
        float inX = step(pad.x, vUv.x) * step(vUv.x, 1.0 - pad.x);
        float inY = step(pad.y, vUv.y) * step(vUv.y, 1.0 - pad.y);
        float inside = inX * inY;
        float rim = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        vec3 bronze = mix(vec3(0.28, 0.22, 0.14), vec3(0.50, 0.40, 0.25), smoothstep(0.2, 0.85, vUv.y));
        vec3 col = bronze;
        if (inside > 0.5) {
          float ux = (vUv.x - pad.x) / (1.0 - 2.0 * pad.x);
          vec3 bg = vec3(0.055, 0.072, 0.078);
          vec3 trailCol = vec3(0.56, 0.46, 0.30);
          vec3 fill = mix(vec3(0.36, 0.09, 0.08), vec3(0.58, 0.18, 0.12), ux);
          col = ux <= vData.x ? fill : (ux <= vData.w ? trailCol : bg);
          col = mix(col, vec3(0.84, 0.72, 0.52), clamp(vData.y * 0.28, 0.0, 0.32));
        }
        gl_FragColor = vec4(col, mix(0.76, 0.90, inside) * rim * vVis);
      }
    `,
  });
  const mesh = new T.InstancedMesh(geo, mat, MAX_BARS);
  mesh.frustumCulled = false;
  mesh.renderOrder = 13;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  root.add(mesh);
  return {mesh, data, attr};
}

// 兽王扑击真实落点危险标识（仅在蓄力/起跳期间显示，精确匹配 0.162 震荡半径）
function createLeapMarker(root) {
  const outerR = 0.166;
  const geo = new T.PlaneGeometry(outerR * 2, outerR * 2, 24, 24);
  geo.rotateX(-PI * 0.5);
  curvePlaneOnGlobe(geo, 0.0028);
  const uniforms = {
    uProg: {value: 0},
    uAlpha: {value: 0},
    uTime: {value: 0},
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 vP;
      void main() {
        vP = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProg;
      uniform float uAlpha;
      uniform float uTime;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float aa = clamp(fwidth(r), 0.005, 0.045);
        float a = atan(vP.y, vP.x);
        // 外圈细碎古铜警示刻度（非连续发光大圆环）
        float dash = smoothstep(0.05, 0.25, abs(sin(a * 6.0)));
        float outerRim = (1.0 - smoothstep(0.010, 0.022 + aa, abs(r - 0.94))) * dash;
        // 内部随蓄力进度收敛的细弧，直觉提示落地震荡时刻
        float progR = mix(0.92, 0.14, clamp(uProg, 0.0, 1.0));
        float innerArc = (1.0 - smoothstep(0.007, 0.017 + aa, abs(r - progR))) * smoothstep(-0.1, 0.5, sin(a * 4.0 + uTime * 2.0));
        // 中心细十字准星
        float crossX = (1.0 - smoothstep(0.006, 0.014 + aa, abs(vP.x))) * step(abs(vP.y), 0.14);
        float crossY = (1.0 - smoothstep(0.006, 0.014 + aa, abs(vP.y))) * step(abs(vP.x), 0.14);
        float cross = max(crossX, crossY) * 0.72;
        float wash = smoothstep(0.94, 0.20, r) * 0.06 * uProg;
        float v = (outerRim * 0.78 + innerArc * 0.68 + cross + wash) * uAlpha;
        if (v < 0.01) discard;
        vec3 col = mix(vec3(0.54, 0.22, 0.10), vec3(0.76, 0.44, 0.18), uProg * 0.7 + cross * 0.3);
        gl_FragColor = vec4(col, min(0.58, v));
      }
    `,
  });
  mat.forceSinglePass = true;
  const mesh = new T.Mesh(geo, mat);
  mesh.visible = false;
  mesh.renderOrder = 3;
  root.add(mesh);
  return {mesh, uniforms};
}

// 利落刀光/爪痕弧形几何体（用于近战攻击方向可读性）
function buildSlashGeo() {
  const segs = 14;
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = -1.05 + u * 2.1;
    const rOut = 1.0;
    const rIn = 0.62 + 0.34 * Math.pow(Math.abs(u - 0.5) * 2, 1.5);
    pos.push(sin(ang) * rIn, 0, cos(ang) * rIn);
    uvs.push(u, 0);
    pos.push(sin(ang) * rOut, 0, cos(ang) * rOut);
    uvs.push(u, 1);
    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

// ======================= 主入口 =======================
export function createInvaders(globe, art) {
  const root = new T.Group();
  globe.add(root);

  const animateCamp = buildCamp(root);

  // 半写实奇幻材质：布皮骨毛哑光高粗糙、古铜冷钢有柔和金属高光
  const organicMat = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.86, metalness: 0.04});
  const metalMat = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.42, metalness: 0.72});
  const steelBladeMat = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.28, metalness: 0.88});
  const glowMat = new T.MeshBasicMaterial({vertexColors: true});
  const flashMat = new T.MeshBasicMaterial({
    color: '#d9c194',
    transparent: true,
    opacity: 0.26,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const shadowMat = new T.MeshBasicMaterial({
    map: getRadialShadowTex(),
    color: '#0d1a1c',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const flatShadow = mat4().makeRotationX(-PI * 0.5);

  const batchList = [];
  const makeBatch = (geo, max, mat, order = 0, cast = false) => {
    const m = new T.InstancedMesh(geo, mat, max);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.count = 0;
    if (cast) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    if (order) m.renderOrder = order;
    root.add(m);
    batchList.push(m);
    return m;
  };

  // 野狼实例池（修长比例 + 平滑狼首）
  const wg = buildWolfGeos();
  const wolfBody = makeBatch(wg.body, MAX_WOLF, organicMat, 0, true);
  const wolfHead = makeBatch(wg.head, MAX_WOLF, organicMat, 0, true);
  const wolfEyes = makeBatch(wg.eyes, MAX_WOLF, glowMat);
  const wolfTail = makeBatch(wg.tail, MAX_WOLF, organicMat, 0, true);
  const wolfLegs = makeBatch(wg.leg, MAX_WOLF * 4, organicMat, 0, true);
  const wolfFlash = makeBatch(wg.flash, MAX_WOLF, flashMat, 6);
  const wolfShadow = makeBatch(new T.CircleGeometry(0.028, 16), MAX_WOLF, shadowMat, 1);

  // 异族掠兵实例池（风化铠甲 + 暗红披风 + 古铜冷钢分离渲染）
  const rg = buildRaiderGeos();
  const raiderBody = makeBatch(rg.body, MAX_RAIDER, organicMat, 0, true);
  const raiderBodyMetal = makeBatch(rg.bodyMetal, MAX_RAIDER, metalMat, 0, true);
  const raiderHead = makeBatch(rg.head, MAX_RAIDER, organicMat, 0, true);
  const raiderHeadMetal = makeBatch(rg.headMetal, MAX_RAIDER, metalMat, 0, true);
  const raiderEyes = makeBatch(rg.eyes, MAX_RAIDER, glowMat);
  const raiderCape = makeBatch(rg.cape, MAX_RAIDER, organicMat, 0, true);
  const raiderLArm = makeBatch(rg.lArm, MAX_RAIDER, organicMat, 0, true);
  const raiderLArmMetal = makeBatch(rg.lArmMetal, MAX_RAIDER, metalMat, 0, true);
  const raiderRArm = makeBatch(rg.rArm, MAX_RAIDER, organicMat, 0, true);
  const raiderBlade = makeBatch(rg.rBlade, MAX_RAIDER, steelBladeMat, 0, true);
  const raiderLegs = makeBatch(rg.leg, MAX_RAIDER * 2, organicMat, 0, true);
  const raiderFlash = makeBatch(rg.flash, MAX_RAIDER, flashMat, 6);
  const raiderShadow = makeBatch(new T.CircleGeometry(0.023, 16), MAX_RAIDER, shadowMat, 1);

  // 通用血条 + 首领分变体装具池（复用实例且零重绘切换）
  const bars = buildUnitBars(root);
  const bossPools = [[], [], []];
  const bossTrails = new Map();

  const unitState = new Map();
  let lastClock = 0;
  let frameTag = 0;

  const base = mat4();
  const hip = mat4();
  const neck = mat4();
  const part = mat4();
  const scratch = mat4();
  const scVec = new T.Vector3();

  const defaultAng = atan2(
    (VILLAGE_LON - CAMP_LON) * cos(CAMP_LAT),
    -(VILLAGE_LAT - CAMP_LAT),
  );

  function stamp(mesh, m) {
    if (mesh.count < mesh.instanceMatrix.count) {
      mesh.setMatrixAt(mesh.count++, m);
    }
  }

  function pushBar(x, y, h, hpFrac, hit, isRaider) {
    const idx = bars.mesh.count;
    if (idx >= MAX_BARS) return;
    standing(scratch, x, y, h);
    bars.mesh.setMatrixAt(idx, scratch);
    bars.data[idx * 3] = hpFrac;
    bars.data[idx * 3 + 1] = hit;
    bars.data[idx * 3 + 2] = isRaider;
    bars.mesh.count++;
  }

  function trackUnit(u, dt, sec) {
    let st = unitState.get(u.id);
    if (!st) {
      st = {
        x: u.x,
        y: u.y,
        ang: (u.walk || u.kind==='boss' && u.variant===0) && Number.isFinite(u.ang) ? u.ang : defaultAng,
        speed: 0,
        phase: ((typeof u.id === 'number' ? u.id : String(u.id).length * 7) * 1.618) % TAU,
        seen: frameTag,
      };
      unitState.set(u.id, st);
    } else {
      const dx = wrapAngle(u.x - st.x) * cos(u.y);
      const dy = u.y - st.y;
      const dist = sqrt(dx * dx + dy * dy);
      const instSpeed = dt > 0.0005 ? dist / dt : 0;
      st.speed += (clamp(instSpeed * 9, 0, 1.8) - st.speed) * (1 - exp(-dt * 9));
      if (dist > 0.00035) {
        const want = atan2(dx, -dy);
        st.ang += wrapAngle(want - st.ang) * (1 - exp(-dt * 12));
      }
      st.x = u.x;
      st.y = u.y;
      st.seen = frameTag;
    }
    st.phase += dt * (3.2 + st.speed * 10.5);
    return st;
  }

  return function draw(t, clock) {
    const nowMs = Number.isFinite(clock) ? clock : performance.now();
    const dt = lastClock ? clamp((nowMs - lastClock) * 0.001, 0.001, 0.08) : 0.016;
    lastClock = nowMs;
    const sec = nowMs * 0.001;
    const simSec = Number.isFinite(t?.time) ? t.time : sec;
    const observing = isObserveMode();
    frameTag++;

    const conflictHidden = !!t?.society && !(Number.isFinite(t?.level) && t.level >= 2);
    const legacyCamp = !t?.society;

    // 1. 旧营寨仅经典模式显示；社会模式的两座敌神营地由独立模块渲染
    animateCamp.setVisible(legacyCamp);
    if (legacyCamp) animateCamp(sec);

    // 2. 重置动态批次计数
    for (const m of batchList) m.count = 0;
    bars.mesh.count = 0;
    for (let v = 0; v < 3; v++) {
      for (const r of bossPools[v]) {
        r.rig.visible = false;
        r.barMesh.visible = false;
      }
    }
    if (conflictHidden) {
      for (const m of batchList) m.visible = false;
      bars.mesh.visible = false;
      return;
    }

    const units = t?.war?.units;
    if (!Array.isArray(units) || !units.length) {
      for (const m of batchList) m.visible = false;
      bars.mesh.visible = false;
      return;
    }

    const bossUsed = [0, 0, 0];
    const strideSim = simSec;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u) continue;
      const falling = u.kind==='boss' && u.variant===0 && u.dead>0 && art?.makeLion;
      if (!falling && (u.dead || (typeof u.hp === 'number' && u.hp <= 0))) continue;

      const x = Number.isFinite(u.x) ? u.x : CAMP_LON;
      const y = Number.isFinite(u.y) ? u.y : CAMP_LAT;
      const maxHp = u.maxHp > 0 ? u.maxHp : 1;
      const hpFrac = clamp((u.hp ?? maxHp) / maxHp, 0, 1);
      const hitRem = max(0, u.hit || 0);
      const hitPulse = hitRem > 0 ? clamp(hitRem / 0.18, 0, 1) : 0;
      const r0 = groundR(x, y);
      const st = trackUnit(u, dt, sec);
      const moving = st.speed > 0.08;
      const wave = sin(st.phase);
      const other = cos(st.phase);

      if (u.kind === 'wolf') {
        if (wolfBody.count >= MAX_WOLF) continue;
        const size = 1.0 + 0.05 * sin(st.phase * 0.25);
        const recoil = hitPulse * -0.007;
        const pitch = moving ? other * 0.14 : 0.03 * sin(strideSim * 3 + i);
        const bounce = moving ? max(0, wave) * 0.0068 : abs(sin(strideSim * 2.5 + i)) * 0.001;

        standing(base, x, y, r0).multiply(scratch.makeRotationY(st.ang));
        stamp(wolfShadow, hip.multiplyMatrices(base, part.makeTranslation(0.002, 0.0022, 0.002).multiply(flatShadow).scale(scVec.set(0.95, 1.45, 1))));
        hip.multiplyMatrices(
          base,
          part
            .makeRotationX(pitch)
            .scale(scVec.setScalar(size * (1 + hitPulse * 0.08)))
            .setPosition(0, bounce, recoil),
        );
        stamp(wolfBody, hip);
        neck.multiplyMatrices(
          hip,
          part.makeRotationX(-pitch * 0.65 + (moving ? 0.07 * wave : 0.05)).multiply(scratch.makeRotationY(moving ? 0.04 * other : 0.16 * sin(sec * 2.1 + i))).setPosition(0, 0.0215, 0.0205),
        );
        stamp(wolfHead, neck);
        stamp(wolfEyes, neck);
        part.makeRotationY(0.24 * sin(st.phase * 1.1)).multiply(scratch.makeRotationX(0.1 * wave)).setPosition(0, 0.0175, -0.016);
        stamp(wolfTail, neck.multiplyMatrices(hip, part));
        const legPos = [
          [0.0056, 0.014, 0.0125, 0.58 * wave],
          [-0.0056, 0.014, 0.0125, 0.58 * sin(st.phase + 0.55)],
          [0.0052, 0.014, -0.0115, -0.64 * wave],
          [-0.0052, 0.014, -0.0115, -0.64 * sin(st.phase + 0.55)],
        ];
        for (let k = 0; k < 4; k++) {
          const [lx, ly, lz, swing] = legPos[k];
          part.makeRotationX(moving ? swing : 0.05 * (k % 2 ? 1 : -1)).setPosition(lx, ly, lz);
          stamp(wolfLegs, neck.multiplyMatrices(hip, part));
        }
        if (hitPulse > 0.05) stamp(wolfFlash, hip);
        if (!observing && (hpFrac < 0.995 || hitPulse > 0)) pushBar(x, y, r0 + 0.050, hpFrac, hitPulse, 0);
      } else if (u.kind === 'raider') {
        if (raiderBody.count >= MAX_RAIDER) continue;
        const step = moving ? wave * 0.58 : 0;
        const lift = moving ? abs(wave) * 0.004 : abs(sin(sec * 2.5 + i)) * 0.0009;
        const tilt = moving ? 0.12 + 0.035 * other : 0.02 * sin(sec * 1.9 + i);
        const recoil = hitPulse * -0.006;

        standing(base, x, y, r0).multiply(scratch.makeRotationY(st.ang));
        stamp(raiderShadow, hip.multiplyMatrices(base, part.makeTranslation(0.003, 0.0022, 0.002).multiply(flatShadow)));
        for (const s of [-1, 1]) {
          part.makeRotationX(step * s).setPosition(s * 0.0055, 0.0175 + lift * 0.45, recoil);
          stamp(raiderLegs, hip.multiplyMatrices(base, part));
        }
        hip.multiplyMatrices(
          base,
          part
            .makeRotationX(tilt - hitPulse * 0.18)
            .scale(scVec.setScalar(1 + hitPulse * 0.07))
            .setPosition(0, lift, recoil),
        );
        stamp(raiderBody, hip);
        stamp(raiderBodyMetal, hip);
        neck.multiplyMatrices(
          hip,
          part.makeRotationX(-tilt * 0.5).multiply(scratch.makeRotationY(0.12 * sin(sec * 1.8 + i))).setPosition(0, 0.038, 0.0008),
        );
        stamp(raiderHead, neck);
        stamp(raiderHeadMetal, neck);
        stamp(raiderEyes, neck);
        const capeFlare = (moving ? 0.36 : 0.14) + 0.13 * sin(sec * 4.8 + i * 1.7 + st.phase * 0.4);
        part.makeRotationX(capeFlare).multiply(scratch.makeRotationZ(0.06 * cos(sec * 3.5 + i))).setPosition(0, 0.036, -0.007);
        stamp(raiderCape, neck.multiplyMatrices(hip, part));
        part.makeRotationX(-0.32 + (moving ? -step * 0.32 : 0.06 * wave)).multiply(scratch.makeRotationZ(-0.16)).setPosition(-0.0115, 0.0335, 0.002);
        neck.multiplyMatrices(hip, part);
        stamp(raiderLArm, neck);
        stamp(raiderLArmMetal, neck);
        const axeSwing = moving ? -0.52 + 0.5 * wave : -0.22 + 0.15 * sin(sec * 2.5 + i);
        part.makeRotationX(axeSwing).multiply(scratch.makeRotationZ(0.2)).setPosition(0.0115, 0.034, 0.0028);
        neck.multiplyMatrices(hip, part);
        stamp(raiderRArm, neck);
        stamp(raiderBlade, neck);

        if (hitPulse > 0.05) stamp(raiderFlash, hip);
        if (!observing && (hpFrac < 0.995 || hitPulse > 0)) pushBar(x, y, r0 + 0.072, hpFrac, hitPulse, 1);
      } else if (u.kind === 'boss') {
        const rawV = Number.isInteger(u.variant) ? u.variant : Number(u.variant) || 0;
        const v = ((rawV % 3) + 3) % 3;
        const pool = bossPools[v];
        const slot = bossUsed[v]++;
        let rigObj = pool[slot];
        if (!rigObj) {
          rigObj = buildBossRig(root, v);
          pool.push(rigObj);
        }
        rigObj.rig.visible = true;
        rigObj.barMesh.visible = !falling && !observing;

        // 掉血残影按 u.id 记录，同 id 切换变体时也连续保留
        let trail = bossTrails.get(u.id);
        if (trail === undefined) trail = hpFrac;
        if (hpFrac < trail) trail += (hpFrac - trail) * (1 - exp(-dt * 2.6));
        else trail = hpFrac;
        bossTrails.set(u.id, trail);

        // 狂暴状态平滑过渡（驱动体型、步伐、翅频、光环与发光）
        const wantB = u.berserk ? 1 : 0;
        rigObj.berserk += (wantB - rigObj.berserk) * (1 - exp(-dt * 6));
        const bk = rigObj.berserk;

        const scalePunch = 1 + hitPulse * 0.05 + bk * (0.065 + 0.02 * sin(sec * 8.0));
        standing(base, x, y, r0)
          .multiply(scratch.makeRotationY(st.ang))
          .scale(scVec.setScalar(scalePunch));
        base.decompose(rigObj.rig.position, rigObj.rig.quaternion, rigObj.rig.scale);

        let posed;
        if (v === 0 && art?.makeLion) {
          if (!rigObj.lion) {
            rigObj.bodyPivot.visible = false;
            for (const leg of rigObj.legs) leg.visible = false;
            rigObj.lion = art.makeLion(rigObj.rig);
            rigObj.shMesh.scale.set(.96,1,1.56);
            rigObj.shMesh.material.opacity = .36;
            rigObj.ring.geometry.scale(1.02,1,1.58);
            curvePlaneOnGlobe(rigObj.ring.geometry, 0.0024);
            rigObj.orbitGroup.position.y = .123;
            rigObj.orbitGroup.scale.set(1.1, 1, 1.7);
          }
          posed=rigObj.lion(simSec, u);
          // Tripo 真模型已有细腻余烬特效，隐藏环绕多边形浮块
          rigObj.orbitGroup.visible=false;
          rigObj.ring.visible=!falling && !observing;
          rigObj.shMesh.material.opacity=.36*(1-posed.fade)*(1-.68*posed.leap);
          rigObj.shMesh.scale.set(.96-.24*posed.leap,1,1.56-.43*posed.leap);
          rigObj.orbitGroup.position.y=.118+.058*posed.leap;
        } else {
          rigObj.orbitGroup.visible=!falling;
          rigObj.ring.visible=!falling && !observing;
        }

        // 按变体区分动作气质：苍岚轻快敏捷，裂岩沉重踏击，赤角均衡威压
        const speedMul = v === 1 ? 1.38 : v === 2 ? 0.72 : 1.0;
        const tempo = (1 + bk * 0.7) * speedMul;
        const stepB = moving ? sin(st.phase * 0.65 * speedMul) : 0;
        const bobAmp = v === 1 ? 0.0095 : v === 2 ? 0.0055 : 0.007;
        const bob = moving ? abs(stepB) * bobAmp : sin(sec * 2.4 * tempo) * (v === 1 ? 0.0035 : 0.0024);
        rigObj.bodyPivot.position.y = rigObj.baseBodyY + bob;
        rigObj.bodyPivot.rotation.x = (moving ? (v === 1 ? 0.19 : v === 2 ? 0.1 : 0.14) : 0.04 * sin(sec * 1.6 * tempo)) + bk * 0.07 - hitPulse * 0.16;
        rigObj.bodyPivot.rotation.z = moving ? stepB * (v === 2 ? 0.095 : v === 1 ? 0.05 : 0.07) : 0.02 * sin(sec * 1.2 * tempo);

        rigObj.headPivot.rotation.y = (0.14 + bk * 0.08) * sin(sec * 1.15 * tempo);
        rigObj.headPivot.rotation.x = 0.05 * sin(sec * 2.4 * tempo) - hitPulse * 0.18 - bk * 0.05;
        const roar = max(hitPulse, bk * (0.4 + 0.3 * sin(sec * 7.2)), Math.pow(max(0, sin(sec * 1.25)), 6));
        rigObj.jawPivot.rotation.x = 0.07 + roar * 0.4;

        const armSwing = v === 2 ? 0.54 : v === 1 ? 0.4 : 0.46;
        rigObj.arms[0].rotation.x = moving ? stepB * armSwing : -0.1 + 0.07 * sin(sec * 2.4 * tempo);
        rigObj.arms[1].rotation.x = moving ? -stepB * armSwing : -0.1 - 0.07 * sin(sec * 2.4 * tempo);
        rigObj.legs[0].rotation.x = moving ? -stepB * 0.4 : 0;
        rigObj.legs[1].rotation.x = moving ? stepB * 0.4 : 0;
        rigObj.tailPivot.rotation.y = (v === 1 ? 0.48 : v === 2 ? 0.2 : 0.32) * sin(sec * 2.8 * tempo + st.phase * 0.2);
        rigObj.tailPivot.rotation.x = 0.1 * cos(sec * 2.2 * tempo);

        if (rigObj.wings.length === 2) {
          const flap = 0.16 + (moving ? 0.2 : 0.1) * sin(sec * (moving ? 6.0 : 3.0) * (1 + bk * 0.65)) + bk * 0.18;
          rigObj.wings[0].rotation.y = -flap;
          rigObj.wings[1].rotation.y = flap;
          rigObj.wings[0].rotation.z = flap * 0.3;
          rigObj.wings[1].rotation.z = -flap * 0.3;
        }

        const orbitSpeed = (v === 1 ? 2.2 : v === 2 ? 0.85 : 1.25) * (1 + bk * 1.15);
        const orbitRx = (v === 2 ? 0.08 : v === 1 ? 0.066 : 0.068) * (1 + bk * 0.14);
        const orbitRz = (v === 2 ? 0.064 : v === 1 ? 0.054 : 0.054) * (1 + bk * 0.14);
        for (let s = 0; s < rigObj.orbitShards.length; s++) {
          const ang = sec * orbitSpeed + (s * TAU) / rigObj.orbitShards.length;
          rigObj.orbitShards[s].position.set(
            cos(ang) * orbitRx,
            (v === 1 ? 0.02 : 0.013) * sin(sec * 2.9 * tempo + s * 1.4),
            sin(ang) * orbitRz - 0.008,
          );
          rigObj.orbitShards[s].rotation.y = ang * (v === 1 ? 3 : 2);
        }

        // 克制古纹地面范围环脉动（交互可见，观景模式隐藏；扑击蓄力/受击时轻微提示）
        const alertAmt = clamp(max(hitPulse, bk * 0.65, posed?.wind || 0, (posed?.impact || 0) * 0.7), 0, 1);
        const ringPulse = 0.985 + (0.02 + bk * 0.035) * sin(sec * (3.2 + bk * 5.2));
        rigObj.ring.scale.setScalar(ringPulse + hitPulse * 0.04 + bk * 0.06);
        rigObj.ringUniforms.uColor.value.set(bk > 0.35 ? rigObj.theme.berserkRing : rigObj.theme.ring);
        rigObj.ringUniforms.uOpacity.value = clamp(0.24 + 0.08 * sin(sec * (3.2 + bk * 5.2)) + hitPulse * 0.16 + bk * 0.14 + (posed?.wind || 0) * 0.22, 0, 0.64);
        rigObj.ringUniforms.uAlert.value = alertAmt;
        rigObj.ringUniforms.uTime.value = sec;

        if (hitPulse > 0.05) {
          rigObj.bossMat.emissive.setHex(rigObj.theme.hitGlow);
          rigObj.bossMat.emissiveIntensity = hitPulse * 0.52;
          rigObj.metalMat.emissive.setHex(rigObj.theme.hitGlow);
          rigObj.metalMat.emissiveIntensity = hitPulse * 0.42;
        } else if (bk > 0.01) {
          rigObj.bossMat.emissive.setHex(rigObj.theme.berserkGlow);
          rigObj.bossMat.emissiveIntensity = bk * (0.20 + 0.14 * sin(sec * 7.5));
          rigObj.metalMat.emissive.setHex(rigObj.theme.berserkGlow);
          rigObj.metalMat.emissiveIntensity = bk * (0.14 + 0.10 * sin(sec * 7.5));
        } else {
          rigObj.bossMat.emissive.setHex(0x000000);
          rigObj.bossMat.emissiveIntensity = 0;
          rigObj.metalMat.emissive.setHex(0x000000);
          rigObj.metalMat.emissiveIntensity = 0;
        }

        // 专属首领血条（贴合头冠与 Tripo 动作，观景模式自动隐藏）
        standing(scratch, x, y, r0 + (posed ? .228+.058*posed.leap+.046*posed.roar+.022*posed.hit : rigObj.theme.barH)).decompose(
          rigObj.barMesh.position,
          rigObj.barMesh.quaternion,
          rigObj.barMesh.scale,
        );
        rigObj.barUniforms.uHp.value = hpFrac;
        rigObj.barUniforms.uTrail.value = trail;
        rigObj.barUniforms.uHit.value = hitPulse;
        rigObj.barUniforms.uBerserk.value = bk;
        rigObj.barUniforms.uTime.value = sec;
      }
    }

    // 定期清理已移除单位的状态缓存
    if (frameTag % 120 === 0 && unitState.size > 64) {
      for (const [id, st] of unitState) {
        if (frameTag - st.seen > 120) {
          unitState.delete(id);
          bossTrails.delete(id);
        }
      }
    }

    for (const m of batchList) {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = true;
    }
    bars.mesh.visible = !observing && bars.mesh.count > 0;
    if (bars.mesh.visible) {
      bars.mesh.instanceMatrix.needsUpdate = true;
      bars.attr.needsUpdate = true;
    }
  };
}
