// Realistic timberwork, shipyard staging, coastal jetty, and curved-hull sailing vessels.
// Authored directly into the caller's non-indexed vertex-colored Batch using local anchor frames.
// Every surface has verified outward normals and double-sided thickness for FrontSide culling in VR.
import { Color } from 'three';

const { sin, cos, abs, max, min, sqrt, floor, PI } = Math;
const TAU = PI * 2;
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

// Vector math helpers (allocation-light pure arrays).
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = a => sqrt(dot(a, a));
const norm = a => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Curated palette: pine-shadow dark woods, weathered oak, ochre sun-bleached planks,
// old stone, aged flax linen, antique bronze, wrought iron, and dark maritime red.
const PAL = {
  barkDark: ['#3b2d23', '#433328', '#33261e', '#4b382b'],
  barkPine: ['#4f3928', '#5b422e', '#453224', '#634935'],
  barkAsh: ['#5b5044', '#665a4c', '#50473d', '#6e6253'],
  oak: ['#5e4532', '#684d38', '#523c2b', '#72553f'],
  oakDark: ['#3d2e23', '#463528', '#34271e'],
  plank: ['#7c6349', '#8a7052', '#6d553e', '#947a5c', '#634d38'],
  plankBleach: ['#917b5f', '#9c8669', '#826d53', '#76614a'],
  plankWet: ['#3c352d', '#443b31', '#312c26', '#2c362e'],
  heartwood: '#b99667',
  sapwood: '#9d794e',
  ringDark: '#694d32',
  pith: '#4c3522',
  stone: ['#7c786d', '#8c8678', '#6b685f', '#989080'],
  stoneMoss: ['#505549', '#5d6052', '#444b41'],
  rope: '#9e8660',
  ropeDark: '#7b6546',
  linen: ['#c2b18f', '#b8a684', '#cbbba0', '#ae9c7b'],
  linenShade: ['#9c8a6b', '#938162'],
  red: '#7b2f24',
  redDeep: '#5d221b',
  bronze: '#9c7442',
  bronzeLit: '#a87f49',
  iron: '#3a3d3f',
  ironEdge: '#4f5355',
  lanternGlass: '#f09a2e',
};

// Cached linear-space Color lookups.
const colorCache = new Map();
function pigment(col, factor = 1) {
  if (typeof col === 'string') {
    let base = colorCache.get(col);
    if (!base) {
      base = new Color(col);
      colorCache.set(col, base);
    }
    if (factor === 1) return base;
    return [base.r * factor, base.g * factor, base.b * factor];
  }
  if (Array.isArray(col)) {
    if (typeof col[0] === 'string') return pigment(col[0], factor);
    return factor === 1 ? col : [col[0] * factor, col[1] * factor, col[2] * factor];
  }
  return factor === 1 ? col : [col.r * factor, col.g * factor, col.b * factor];
}

// Local frame writer pushing world-transformed triangles straight into batch.p / batch.c.
function makeWriter(batch, seedInit = 1) {
  const m = batch.anchor.elements;
  const pOut = batch.p;
  const cOut = batch.c;
  let seed = (seedInit >>> 0) || 1;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = arr => arr[floor(rand() * arr.length)];

  function pushV(v, c) {
    const x = v[0], y = v[1], z = v[2];
    pOut.push(
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    );
    if (Array.isArray(c)) cOut.push(c[0], c[1], c[2]);
    else cOut.push(c.r, c.g, c.b);
  }

  function tri(a, b, c, n, col, shade = 1) {
    const ab = sub(b, a), ac = sub(c, a);
    const cr = cross(ab, ac);
    const d = dot(cr, n);
    if (abs(d) < 1e-16) return;
    const rgb = pigment(col, shade);
    if (d > 0) {
      pushV(a, rgb); pushV(b, rgb); pushV(c, rgb);
    } else {
      pushV(a, rgb); pushV(c, rgb); pushV(b, rgb);
    }
  }

  function quad(a, b, c, d, n, col, shade = 1) {
    tri(a, b, c, n, col, shade);
    tri(a, c, d, n, col, shade);
  }

  // Oriented parallelepiped defined by center c and half-extents vectors u, v, w.
  function solid(c, u, v, w, col, sideShade = 1) {
    const axes = [
      [u, v, w, 0.86],
      [u, w, v, 1.0],
      [v, w, u, 0.80],
    ];
    for (const [a, b, n, f] of axes) {
      for (const s of [-1, 1]) {
        const dir = mul(n, s);
        const o = add(c, dir);
        const p0 = add(add(o, a, -1), b, -1);
        const p1 = add(add(o, a, 1), b, -1);
        const p2 = add(add(o, a, 1), b, 1);
        const p3 = add(add(o, a, -1), b, 1);
        // Slightly darken undersides for crisp ambient grounding.
        const yBias = n[1] * s < -0.6 ? 0.68 : 1.0;
        quad(p0, p1, p2, p3, dir, col, sideShade * f * yBias);
      }
    }
  }

  // Axis-aligned or Euler-rotated box (YXZ).
  function box(col, x, y, z, w, h, d, ry = 0, rz = 0, rx = 0, shade = 1) {
    let u = [w * 0.5, 0, 0];
    let v = [0, h * 0.5, 0];
    let k = [0, 0, d * 0.5];
    const rotAxis = (vec, ax, ay, az) => {
      let [vx, vy, vz] = vec;
      if (az) {
        const c = cos(az), s = sin(az);
        [vx, vy] = [vx * c - vy * s, vx * s + vy * c];
      }
      if (ax) {
        const c = cos(ax), s = sin(ax);
        [vy, vz] = [vy * c - vz * s, vy * s + vz * c];
      }
      if (ay) {
        const c = cos(ay), s = sin(ay);
        [vx, vz] = [vx * c + vz * s, -vx * s + vz * c];
      }
      return [vx, vy, vz];
    };
    if (rx || ry || rz) {
      u = rotAxis(u, rx, ry, rz);
      v = rotAxis(v, rx, ry, rz);
      k = rotAxis(k, rx, ry, rz);
    }
    solid([x, y, z], u, v, k, col, shade);
  }

  // Orthogonal frame perpendicular to unit vector axis.
  function ortho(axis) {
    const ref = abs(axis[1]) > 0.92 ? Z : Y;
    const u = norm(cross(ref, axis));
    const v = norm(cross(axis, u));
    return [u, v];
  }

  // Structural rectangular beam running directly from point a to point b.
  function beam(col, a, b, width, depth = width, shade = 1) {
    const half = mul(sub(b, a), 0.5);
    const l = len(half);
    if (l < 1e-7) return;
    const dir = mul(half, 1 / l);
    const [u, v] = ortho(dir);
    solid(add(a, half), half, mul(u, width * 0.5), mul(v, depth * 0.5), col, shade);
  }

  // Tiny pyramidal rivet/bolt stud (4 tris) catching directional sunlight.
  function rivet(pos, normal, radius, height, col = PAL.bronze) {
    const n = norm(normal);
    const [u, v] = ortho(n);
    const tip = add(pos, n, height);
    const ring = [
      add(pos, u, radius),
      add(pos, v, radius),
      add(pos, u, -radius),
      add(pos, v, -radius),
    ];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      const fn = add(add(sub(a, pos), sub(b, pos)), n, height * 2);
      tri(a, b, tip, fn, col, i < 2 ? 1.08 : 0.82);
    }
  }

  return { rand, pick, tri, quad, solid, box, beam, ortho, rivet };
}

// Tapered polygonal cylinder between a and b, with optional growth-ring wood end grain caps.
function rod(w, a, b, r0, r1, segs, colFn, { cap0 = true, cap1 = true, grain = false, twist = 0, jitter = 0 } = {}) {
  const delta = sub(b, a);
  const length = len(delta);
  if (length < 1e-7) return;
  const axis = mul(delta, 1 / length);
  const [u, v] = w.ortho(axis);

  const ring0 = [], ring1 = [];
  const dirVecs = [];
  for (let i = 0; i < segs; i++) {
    const ang = twist + TAU * i / segs;
    const radJ = jitter ? (1 + (w.rand() - 0.5) * jitter) : 1;
    const d = add(mul(u, cos(ang)), mul(v, sin(ang)));
    dirVecs.push(d);
    ring0.push(add(a, d, r0 * radJ));
    ring1.push(add(b, d, r1 * radJ));
  }

  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const fn = add(dirVecs[i], dirVecs[j]);
    const col = colFn(i, segs);
    w.quad(ring0[i], ring0[j], ring1[j], ring1[i], fn, col, 0.82 + 0.24 * (0.5 + 0.5 * fn[1]));
  }

  const drawCap = (center, ring, nrm, rad) => {
    if (!grain) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        w.tri(center, ring[i], ring[j], nrm, colFn(-1, segs), 0.92);
      }
      return;
    }
    // Concentric end-grain rings: outer dark bark edge -> warm sapwood -> pale heartwood -> dark pith.
    const sap = [], heart = [], pith = [];
    for (let i = 0; i < segs; i++) {
      const d = dirVecs[i];
      sap.push(add(center, d, rad * 0.78));
      heart.push(add(center, d, rad * 0.44));
      pith.push(add(center, d, rad * 0.16));
    }
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const tone = 0.88 + 0.2 * (i % 2);
      w.quad(ring[i], ring[j], sap[j], sap[i], nrm, PAL.sapwood, tone * 0.90);
      w.quad(sap[i], sap[j], heart[j], heart[i], nrm, PAL.heartwood, tone);
      w.quad(heart[i], heart[j], pith[j], pith[i], nrm, PAL.ringDark, tone * 0.95);
      w.tri(center, pith[i], pith[j], nrm, PAL.pith, 0.92);
    }
  };

  if (cap0) drawCap(a, ring0, mul(axis, -1), r0);
  if (cap1) drawCap(b, ring1, axis, r1);
}

// Barked weathered log with slight organic facet variation and concentric growth-ring caps.
function log(w, a, b, r0, r1, barkSet = PAL.barkDark, segs = 7) {
  const twist = w.rand() * TAU;
  rod(w, a, b, r0, r1, segs, i => (i < 0 ? PAL.heartwood : w.pick(barkSet)), {
    cap0: true,
    cap1: true,
    grain: true,
    twist,
    jitter: 0.08,
  });
}

// Multi-turn thick hemp rope collar wrapped tightly around a beam, pile, or bollard.
function ropeWrap(w, center, axis, rad, turns = 2, thick = 0.0022, segs = 6, col = PAL.rope) {
  const ax = norm(axis);
  const [u, v] = w.ortho(ax);
  const span = thick * 1.15;
  for (let t = 0; t < turns; t++) {
    const off = (t - (turns - 1) * 0.5) * span;
    const c = add(center, ax, off);
    const tilt = (t % 2 ? 1 : -1) * thick * 0.35;
    const rOut = rad + thick * 0.58;
    const rIn = max(0.0002, rad - thick * 0.15);
    const oA = [], oB = [], iA = [], iB = [];
    for (let i = 0; i < segs; i++) {
      const ang = TAU * i / segs + t * 0.35;
      const d = add(mul(u, cos(ang)), mul(v, sin(ang)));
      const wob = tilt * sin(ang * 2);
      const ca = add(c, ax, wob - thick * 0.52);
      const cb = add(c, ax, wob + thick * 0.52);
      oA.push(add(ca, d, rOut));
      oB.push(add(cb, d, rOut));
      iA.push(add(ca, d, rIn));
      iB.push(add(cb, d, rIn));
    }
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const ang = TAU * (i + 0.5) / segs + t * 0.35;
      const fn = add(mul(u, cos(ang)), mul(v, sin(ang)));
      const shade = 0.84 + 0.22 * ((i + t) % 2);
      w.quad(oA[i], oA[j], oB[j], oB[i], fn, col, shade);
      w.quad(iB[i], iB[j], oB[j], oB[i], ax, col, shade * 1.05);
      w.quad(oA[i], oA[j], iA[j], iA[i], mul(ax, -1), col, shade * 0.72);
    }
  }
}

// Sagging catenary rope tube between a and b.
function ropeCat(w, a, b, sag, thick = 0.0014, segs = 6, col = PAL.rope) {
  let prev = a;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const pt = lerp3(a, b, t);
    pt[1] -= sag * 4 * t * (1 - t);
    w.beam(i % 2 ? col : PAL.ropeDark, prev, pt, thick, thick);
    prev = pt;
  }
}

// Spiral coiled rope resting flush on horizontal plane y = cy.
function ropeCoil(w, cx, cy, cz, rad, turns = 3, thick = 0.002) {
  const steps = turns * 7;
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * TAU;
    const r = rad * (0.28 + 0.72 * t);
    const pt = [cx + cos(ang) * r, cy + thick * 0.55, cz + sin(ang) * r];
    if (prev) w.beam(i % 2 ? PAL.rope : PAL.ropeDark, prev, pt, thick, thick * 0.9);
    prev = pt;
  }
}

// Slatted wooden cargo crate with corner battens, diagonal brace, and iron corner straps.
function crate(w, cx, cy, cz, sx, sy, sz, yaw = 0) {
  const c = cos(yaw), s = sin(yaw);
  const pt = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
  const rbox = (col, x, y, z, bw, bh, bd, shade = 1) => {
    const p = pt(x, y, z);
    w.box(col, p[0], p[1], p[2], bw, bh, bd, yaw, 0, 0, shade);
  };
  const hy = sy * 0.5, hx = sx * 0.5, hz = sz * 0.5;
  const bt = min(sx, sz) * 0.14;
  // Inner dark plank core.
  rbox(w.pick(PAL.oakDark), 0, hy, 0, sx - bt * 0.4, sy - bt * 0.2, sz - bt * 0.4);
  // Subtle slat lines via outer slightly raised slats.
  for (let i = 0; i < 3; i++) {
    const ly = sy * (0.22 + i * 0.28);
    rbox(w.pick(PAL.plank), 0, ly, 0, sx - bt * 0.1, sy * 0.21, sz - bt * 0.1, 0.9 + w.rand() * 0.18);
  }
  // Four corner posts & top/bottom frame rails.
  for (const ix of [-1, 1]) {
    for (const iz of [-1, 1]) {
      rbox(w.pick(PAL.oak), ix * (hx - bt * 0.45), hy, iz * (hz - bt * 0.45), bt, sy, bt);
    }
    rbox(PAL.oak, ix * (hx - bt * 0.4), bt * 0.45, 0, bt * 0.85, bt * 0.9, sz);
    rbox(PAL.oak, ix * (hx - bt * 0.4), sy - bt * 0.45, 0, bt * 0.85, bt * 0.9, sz);
    // Iron corner clasp bands.
    rbox(PAL.iron, ix * (hx + 0.0002), sy - bt * 0.6, 0, bt * 0.22, bt * 0.42, sz + 0.0006);
  }
  for (const iz of [-1, 1]) {
    rbox(PAL.oak, 0, bt * 0.45, iz * (hz - bt * 0.4), sx, bt * 0.9, bt * 0.85);
    rbox(PAL.oak, 0, sy - bt * 0.45, iz * (hz - bt * 0.4), sx, bt * 0.9, bt * 0.85);
    w.beam(PAL.oak, pt(-hx + bt, bt, iz * (hz - bt * 0.1)), pt(hx - bt, sy - bt, iz * (hz - bt * 0.1)), bt * 0.65, bt * 0.35);
    // Bronze rivets on top corners.
    const nrm = [iz * s, 0, iz * c];
    for (const ix of [-1, 1]) {
      w.rivet(pt(ix * (hx - bt * 0.55), sy - bt * 0.6, iz * (hz + 0.0003)), nrm, bt * 0.18, bt * 0.16, PAL.bronze);
    }
  }
  // Lid plank boards.
  for (let i = -1; i <= 1; i++) {
    rbox(w.pick(PAL.plankBleach), 0, sy + bt * 0.06, i * sz * 0.31, sx * 0.96, bt * 0.32, sz * 0.28);
  }
}

// Coopered oak barrel with bulging staves, iron hoops, and recessed planked lids.
function barrel(w, cx, cy, cz, rad, h, horiz = false, yaw = 0) {
  const segs = 6;
  const ax = horiz ? [cos(yaw), 0, -sin(yaw)] : Y;
  const base = horiz ? add([cx, cy + rad, cz], ax, -h * 0.5) : [cx, cy, cz];
  const [u, v] = w.ortho(ax);
  const profile = [
    [0.0, 0.84],
    [0.34, 1.03],
    [0.66, 1.03],
    [1.0, 0.84],
  ];
  const rings = profile.map(([t, rf]) => {
    const c = add(base, ax, h * t);
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const ang = TAU * i / segs;
      const d = add(mul(u, cos(ang)), mul(v, sin(ang)));
      pts.push(add(c, d, rad * rf));
    }
    return { c, pts, rf };
  });
  for (let r = 0; r < rings.length - 1; r++) {
    const A = rings[r], B = rings[r + 1];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const fn = add(sub(A.pts[i], A.c), sub(A.pts[j], A.c));
      const stave = PAL.oak[(i + (r & 1)) % PAL.oak.length];
      w.quad(A.pts[i], A.pts[j], B.pts[j], B.pts[i], fn, stave, 0.82 + 0.16 * (i % 2));
    }
  }
  // Recessed plank lids.
  for (const [end, sign] of [[rings[0], -1], [rings[rings.length - 1], 1]]) {
    const lidC = add(end.c, ax, -sign * h * 0.05);
    const nrm = mul(ax, sign);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const insetA = add(end.pts[i], ax, -sign * h * 0.05);
      const insetB = add(end.pts[j], ax, -sign * h * 0.05);
      w.tri(lidC, insetA, insetB, nrm, PAL.plank[i % PAL.plank.length], 0.86);
      w.quad(end.pts[i], end.pts[j], insetB, insetA, add(lidC, sub(end.pts[i], end.c), -1), PAL.oakDark, 0.72);
    }
  }
  // Two dark forged iron hoops.
  for (const ht of [0.22, 0.78]) {
    ropeWrap(w, add(base, ax, h * ht), ax, rad * 0.99, 1, max(0.0012, h * 0.08), segs, PAL.iron);
  }
}

// Forged bronze lantern hanging from mount point with tiny glowing amber glass core.
function lantern(w, mount, dropLen, s = 1) {
  const top = add(mount, Y, -dropLen);
  w.beam(PAL.iron, mount, top, 0.0012 * s, 0.0012 * s);
  w.box(PAL.bronze, top[0], top[1] - 0.0015 * s, top[2], 0.0068 * s, 0.0022 * s, 0.0068 * s);
  w.box(PAL.lanternGlass, top[0], top[1] - 0.0052 * s, top[2], 0.0048 * s, 0.0058 * s, 0.0048 * s);
  for (const ix of [-1, 1]) {
    for (const iz of [-1, 1]) {
      w.box(PAL.iron, top[0] + ix * 0.0026 * s, top[1] - 0.0052 * s, top[2] + iz * 0.0026 * s, 0.0009 * s, 0.0065 * s, 0.0009 * s);
    }
  }
  w.box(PAL.bronze, top[0], top[1] - 0.0086 * s, top[2], 0.0062 * s, 0.0018 * s, 0.0062 * s);
}

// Thick double-sided billowing surface (front, back, and stitched perimeter edge).
// Ensures crisp shading and zero backface-culling drop-out in stereo VR.
function thickSurface(w, grid, thick, colFn) {
  const rows = grid.length;
  const cols = grid[0].length;
  // Compute smooth vertex normals for thickness extrusion.
  const normals = Array.from({ length: rows }, () => Array(cols));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const pu = grid[r][min(cols - 1, c + 1)];
      const pd = grid[r][max(0, c - 1)];
      const pv = grid[min(rows - 1, r + 1)][c];
      const pq = grid[max(0, r - 1)][c];
      normals[r][c] = norm(cross(sub(pu, pd), sub(pv, pq)));
    }
  }
  const front = grid.map((row, r) => row.map((p, c) => add(p, normals[r][c], thick * 0.5)));
  const back = grid.map((row, r) => row.map((p, c) => add(p, normals[r][c], -thick * 0.5)));

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const n = normals[r][c];
      const colF = colFn(r, c, rows - 1, cols - 1, true);
      const colB = colFn(r, c, rows - 1, cols - 1, false);
      w.quad(front[r][c], front[r][c + 1], front[r + 1][c + 1], front[r + 1][c], n, colF, 1.0);
      w.quad(back[r][c], back[r + 1][c], back[r + 1][c + 1], back[r][c + 1], mul(n, -1), colB, 0.85);
    }
  }
  // Hemmed edges so side-on views read as solid cloth.
  for (let c = 0; c < cols - 1; c++) {
    const colT = colFn(0, c, rows - 1, cols - 1, true);
    w.quad(front[0][c], back[0][c], back[0][c + 1], front[0][c + 1], sub(front[0][c], front[1][c]), colT, 0.78);
    const rr = rows - 1;
    const colBot = colFn(rr - 1, c, rr, cols - 1, true);
    w.quad(front[rr][c], front[rr][c + 1], back[rr][c + 1], back[rr][c], sub(front[rr][c], front[rr - 1][c]), colBot, 0.78);
  }
  for (let r = 0; r < rows - 1; r++) {
    const colL = colFn(r, 0, rows - 1, cols - 1, true);
    w.quad(front[r][0], front[r + 1][0], back[r + 1][0], back[r][0], sub(front[r][0], front[r][1]), colL, 0.78);
    const cc = cols - 1;
    const colR = colFn(r, cc - 1, rows - 1, cc, true);
    w.quad(front[r][cc], back[r][cc], back[r + 1][cc], front[r + 1][cc], sub(front[r][cc], front[r][cc - 1]), colR, 0.78);
  }
}

// =====================================================================
// 1. BUILD SITE: Gantry scaffolding, timber yard, and firewood depot
// =====================================================================
export function buildSite(b) {
  // --- A. Timber-frame scaffolding & hoist gantry at (.31, .36) ---
  b.at(0.31, 0.36, 1.009, 0.12);
  b.shadow?.(0.155, 0.125);
  {
    const w = makeWriter(b, 31036);
    const px = 0.053, pz = 0.041, hMain = 0.094, hTop = 0.104;

    // Stone plinth footings & corner iron straps.
    for (const ix of [-1, 1]) {
      for (const iz of [-1, 1]) {
        const x = ix * px, z = iz * pz;
        w.box(w.pick(PAL.stoneMoss), x, 0.004, z, 0.024, 0.014, 0.024, w.rand() * 0.18);
        w.box(w.pick(PAL.stone), x, 0.013, z, 0.019, 0.008, 0.019, w.rand() * 0.12);
        // Heavy tapered octagonal timber corner post.
        rod(w, [x, 0.014, z], [x, hMain + (ix > 0 ? 0.008 : 0), z], 0.0062, 0.0052, 8, i => (i < 0 ? PAL.heartwood : w.pick(PAL.oak)), {
          cap0: false, cap1: true, grain: true,
        });
        // Iron base collar + bronze rivets.
        ropeWrap(w, [x, 0.020, z], Y, 0.0064, 1, 0.0018, 8, PAL.iron);
        w.rivet([x, 0.020, z + iz * 0.0068], [0, 0, iz], 0.0013, 0.0012, PAL.bronze);
      }
      // Mid-height & upper horizontal longitudinal tie beams along Z.
      w.beam(PAL.oak, [ix * px, 0.042, -pz - 0.008], [ix * px, 0.042, pz + 0.008], 0.0065, 0.0085);
      w.beam(PAL.oak, [ix * px, 0.078, -pz - 0.010], [ix * px, 0.078, pz + 0.010], 0.0072, 0.0096);
      // Side X-braces keeping the gantry authentic and readable in VR stereo.
      w.beam(PAL.oakDark, [ix * px + ix * 0.004, 0.018, -pz], [ix * px + ix * 0.004, 0.078, pz], 0.0038, 0.0052);
      w.beam(PAL.oakDark, [ix * px + ix * 0.004, 0.018, pz], [ix * px + ix * 0.004, 0.078, -pz], 0.0038, 0.0052);
      // Rope lashings at all four beam-post crossings.
      for (const iz of [-1, 1]) {
        ropeWrap(w, [ix * px, 0.042, iz * pz], Y, 0.0069, 2, 0.0015, 6, PAL.rope);
        ropeWrap(w, [ix * px, 0.078, iz * pz], Y, 0.0069, 2, 0.0016, 6, PAL.rope);
      }
      // Knee braces under front/back lintels.
      for (const iz of [-1, 1]) {
        w.beam(PAL.oak, [ix * px, 0.058, iz * pz], [ix * (px - 0.020), 0.078, iz * pz], 0.0045, 0.0055);
      }
    }

    // Front & rear main ledger beams (matching original span ~.14).
    for (const iz of [-1, 1]) {
      w.beam(PAL.plank[0], [-0.070, 0.078, iz * pz], [0.070, 0.078, iz * pz], 0.0085, 0.0108);
      w.beam(PAL.oakDark, [-0.064, 0.042, iz * pz], [0.064, 0.042, iz * pz], 0.0062, 0.0072);
      // Riveted iron joint straps on upper lintel ends.
      for (const ix of [-1, 1]) {
        w.box(PAL.iron, ix * px, 0.078, iz * pz + iz * 0.0055, 0.014, 0.012, 0.0016);
        w.rivet([ix * (px - 0.004), 0.078, iz * pz + iz * 0.0066], [0, 0, iz], 0.0012, 0.0011, PAL.bronze);
        w.rivet([ix * (px + 0.004), 0.078, iz * pz + iz * 0.0066], [0, 0, iz], 0.0012, 0.0011, PAL.bronze);
      }
    }

    // Diagonal wind braces along the rear bay.
    w.beam(PAL.oakDark, [-px, 0.018, -pz - 0.005], [px, 0.077, -pz - 0.005], 0.0042, 0.0052);
    w.beam(PAL.oakDark, [px, 0.018, -pz - 0.005], [-px, 0.077, -pz - 0.005], 0.0042, 0.0052);

    // Individual weathered walkway planks across upper catwalk deck.
    for (let i = 0; i < 6; i++) {
      const z = -pz + 0.006 + i * 0.0138;
      const lenJ = 0.132 + (w.rand() - 0.5) * 0.014;
      const col = w.pick(i % 3 === 0 ? PAL.plankBleach : PAL.plank);
      w.box(col, (w.rand() - 0.5) * 0.006, 0.0842 + (w.rand() - 0.5) * 0.0008, z, lenJ, 0.0036, 0.0120, (w.rand() - 0.5) * 0.025, 0, 0, 0.88 + w.rand() * 0.22);
      // Small bronze nail heads at left & right support lines.
      for (const ix of [-1, 1]) {
        w.rivet([ix * px, 0.0862, z], Y, 0.0009, 0.0007, PAL.ironEdge);
      }
    }
    // Lower side step-ladder / lean-to ladder leaning neatly on the west side.
    const lBotA = [-0.076, 0.001, 0.016], lTopA = [-0.056, 0.088, 0.016];
    const lBotB = [-0.076, 0.001, 0.036], lTopB = [-0.056, 0.088, 0.036];
    w.beam(PAL.oak, lBotA, lTopA, 0.0034, 0.0038);
    w.beam(PAL.oak, lBotB, lTopB, 0.0034, 0.0038);
    for (let r = 1; r <= 6; r++) {
      const t = r / 7;
      w.beam(PAL.plankBleach[0], lerp3(lBotA, lTopA, t), lerp3(lBotB, lTopB, t), 0.0022, 0.0028);
    }

    // Timber hoist A-frame & swinging boom on east end (adds strong epic silhouette!).
    const jibPivot = [px, hTop, 0.010];
    const jibTip = [px + 0.024, hTop + 0.014, 0.024];
    w.beam(PAL.oak, [px, hMain, -pz * 0.55], jibPivot, 0.0052, 0.0062);
    w.beam(PAL.oak, [px, hMain, pz * 0.55], jibPivot, 0.0052, 0.0062);
    w.beam(PAL.oak, [px - 0.012, hTop - 0.004, 0.002], jibTip, 0.0054, 0.0062);
    w.beam(PAL.oakDark, [px, 0.080, 0.010], lerp3(jibPivot, jibTip, 0.65), 0.0036, 0.0044);
    ropeWrap(w, jibPivot, X, 0.0065, 2, 0.0015, 6, PAL.bronze);
    ropeWrap(w, jibTip, X, 0.0052, 2, 0.0015, 6, PAL.rope);

    // Suspended hoisting rope & dressed oak lintel beam held in a rope sling.
    const hook = [jibTip[0], 0.056, jibTip[2]];
    w.beam(PAL.rope, jibTip, hook, 0.0016, 0.0016);
    // Double pulley block.
    w.box(PAL.oakDark, jibTip[0], jibTip[1] - 0.006, jibTip[2], 0.0055, 0.008, 0.0042);
    w.box(PAL.bronze, jibTip[0], jibTip[1] - 0.006, jibTip[2], 0.0042, 0.005, 0.0050);
    // Suspended beam angled slightly.
    const sbA = [hook[0] - 0.018, hook[1] - 0.010, hook[2] - 0.006];
    const sbB = [hook[0] + 0.018, hook[1] - 0.008, hook[2] + 0.006];
    w.beam(PAL.plank[1], sbA, sbB, 0.0068, 0.0080);
    ropeWrap(w, hook, Y, 0.0055, 1, 0.0014, 6, PAL.rope);
    w.beam(PAL.ropeDark, hook, lerp3(sbA, sbB, 0.28), 0.0012, 0.0012);
    w.beam(PAL.ropeDark, hook, lerp3(sbA, sbB, 0.72), 0.0012, 0.0012);

    // Hanging bronze lantern on west front post for warm twilight / VR contrast.
    w.beam(PAL.iron, [-px, 0.072, pz], [-px - 0.012, 0.074, pz + 0.010], 0.0016, 0.0016);
    lantern(w, [-px - 0.012, 0.074, pz + 0.010], 0.005, 1.0);

    // Low dark-red builder's pennant on the upper east mast stub.
    const mastTop = [px, hTop + 0.018, -0.012];
    w.beam(PAL.oakDark, [px, hMain, -0.012], mastTop, 0.0032, 0.0032);
    const pGrid = [];
    for (let r = 0; r < 2; r++) {
      const row = [];
      for (let c = 0; c < 4; c++) {
        const u = c / 3;
        const drop = r * 0.010 * (1 - 0.35 * u);
        row.push([mastTop[0] + u * 0.022, mastTop[1] - 0.002 - drop, mastTop[2] + sin(u * PI) * 0.004]);
      }
      pGrid.push(row);
    }
    thickSurface(w, pGrid, 0.0012, () => PAL.red);

    // Grounded construction staging props (low so beast king & soldiers stand cleanly).
    crate(w, -0.028, 0.001, -0.018, 0.019, 0.016, 0.017, 0.22);
    barrel(w, -0.004, 0.001, -0.020, 0.0072, 0.016);
    ropeCoil(w, 0.026, 0.001, 0.022, 0.0085, 3, 0.0018);
    // Low pallet of dressed ashlar stone blocks ready to lay.
    for (let k = 0; k < 2; k++) {
      w.beam(PAL.oakDark, [0.006, 0.003, -0.002 + k * 0.016], [0.036, 0.003, -0.002 + k * 0.016], 0.0042, 0.005);
    }
    for (let i = 0; i < 3; i++) {
      w.box(w.pick(PAL.stone), 0.011 + i * 0.010, 0.010, 0.006, 0.009, 0.009, 0.018, (w.rand() - 0.5) * 0.08);
    }
    w.box(PAL.stone[1], 0.017, 0.019, 0.006, 0.014, 0.008, 0.016, 0.05);
    // Scattered wood offcuts & chips.
    for (let i = 0; i < 5; i++) {
      w.box(w.pick(PAL.plank), (w.rand() - 0.5) * 0.11, 0.0015, (w.rand() - 0.5) * 0.075, 0.006 + w.rand() * 0.010, 0.0022, 0.0035, w.rand() * PI);
    }
  }

  // --- B. Main Timber Yard at (.252, .434) ---
  b.at(0.252, 0.434, 1.009, 0.4);
  b.shadow?.(0.108, 0.085);
  {
    const w = makeWriter(b, 25243);
    // Two grounded heavy sleeper skids & angled wooden chocks with iron spikes.
    for (const sx of [-0.030, 0.030]) {
      w.box(PAL.oakDark, sx, 0.0042, 0, 0.010, 0.0084, 0.072, 0, 0, 0, 0.85);
      for (const iz of [-1, 1]) {
        w.box(PAL.oak, sx, 0.010, iz * 0.032, 0.008, 0.010, 0.008, 0, 0, iz * 0.35);
        w.rivet([sx, 0.0155, iz * 0.032], Y, 0.0012, 0.0012, PAL.ironEdge);
      }
    }
    // 3 bottom + 2 middle + 1 top barked logs with concentric growth-ring end-grain caps!
    const halfL = 0.049;
    const rows = [
      { y: 0.0165, zs: [-0.022, 0, 0.022], r: 0.0102 },
      { y: 0.0325, zs: [-0.0115, 0.0115], r: 0.0096 },
      { y: 0.0470, zs: [0], r: 0.0088 },
    ];
    for (const row of rows) {
      for (const z of row.zs) {
        const j0 = (w.rand() - 0.5) * 0.007;
        const j1 = (w.rand() - 0.5) * 0.007;
        const rA = row.r * (0.94 + w.rand() * 0.12);
        const rB = row.r * (0.92 + w.rand() * 0.12);
        const bark = w.rand() < 0.5 ? PAL.barkPine : PAL.barkDark;
        log(w, [-halfL + j0, row.y, z], [halfL + j1, row.y + (w.rand() - 0.5) * 0.0018, z], rA, rB, bark, 8);
      }
    }
    // Dual twisted hemp rope lashings binding the stacked log bundle + bronze cinch plate.
    for (const lx of [-0.024, 0.024]) {
      ropeCat(w, [lx, 0.008, -0.032], [lx, 0.047, -0.008], -0.004, 0.0020, 4, PAL.rope);
      ropeCat(w, [lx, 0.008, 0.032], [lx, 0.047, 0.008], -0.004, 0.0020, 4, PAL.rope);
      w.box(PAL.bronze, lx, 0.0562, 0, 0.006, 0.0022, 0.008);
      w.rivet([lx, 0.0575, 0], Y, 0.0011, 0.0011, PAL.iron);
    }

    // Stickered drying sawn-lumber stack beside the main logs.
    const pz0 = -0.055;
    for (let layer = 0; layer < 3; layer++) {
      const ly = 0.005 + layer * 0.0078;
      // Cross-stickers allowing air drying.
      for (const sx of [-0.022, 0.022]) {
        w.box(PAL.oakDark, sx, ly - 0.0025, pz0, 0.0045, 0.003, 0.030);
      }
      for (let p = 0; p < 3; p++) {
        const col = w.pick(layer === 2 ? PAL.plankBleach : PAL.plank);
        w.box(col, (w.rand() - 0.5) * 0.006, ly + 0.0012, pz0 - 0.009 + p * 0.009, 0.068 + (w.rand() - 0.5) * 0.008, 0.0042, 0.0080, (w.rand() - 0.5) * 0.03);
      }
    }

    // Sawyer trestle with notched timber & small carpentry details.
    const tz = 0.050;
    for (const tx of [-0.022, 0.016]) {
      w.beam(PAL.oak, [tx, 0.001, tz - 0.009], [tx, 0.022, tz], 0.0034, 0.0034);
      w.beam(PAL.oak, [tx, 0.001, tz + 0.009], [tx, 0.022, tz], 0.0034, 0.0034);
    }
    w.beam(PAL.oakDark, [-0.024, 0.022, tz], [0.018, 0.022, tz], 0.0044, 0.0048);
    w.beam(PAL.plankBleach[0], [-0.034, 0.026, tz], [0.028, 0.026, tz], 0.006, 0.0045);
    // Carpentry crate, pitch barrel, and coiled rope.
    crate(w, -0.054, 0.001, 0.044, 0.017, 0.015, 0.015, -0.32);
    barrel(w, 0.046, 0.001, 0.042, 0.0065, 0.015);
    ropeCoil(w, 0.050, 0.001, 0.022, 0.0075, 2, 0.0016);
  }

  // --- C. North Firewood & Lumber Rack at (-.211, .687) ---
  b.at(-0.211, 0.687, 1.009, -0.15);
  b.shadow?.(0.088, 0.085);
  {
    const w = makeWriter(b, 21168);
    // Stone base pads + timber crib runners.
    for (const sx of [-0.024, 0.024]) {
      w.box(w.pick(PAL.stone), sx, 0.003, 0.036, 0.013, 0.008, 0.086);
      w.box(PAL.oakDark, sx, 0.008, 0.036, 0.008, 0.005, 0.082);
      // Angled end stakes bracing the stacked wood.
      w.beam(PAL.oak, [sx, 0.007, -0.009], [sx, 0.044, -0.015], 0.0045, 0.0048);
      w.beam(PAL.oak, [sx, 0.007, 0.081], [sx, 0.044, 0.087], 0.0045, 0.0048);
      ropeWrap(w, [sx, 0.028, -0.012], Y, 0.0052, 1, 0.0014, 6, PAL.rope);
      ropeWrap(w, [sx, 0.028, 0.084], Y, 0.0052, 1, 0.0014, 6, PAL.rope);
    }
    // Stacked weathered logs (4 bottom + 3 top) with growth-ring end-grain.
    for (let j = 0; j < 4; j++) {
      const z = j * 0.023 + 0.0015;
      const lenJ = 0.037 + (w.rand() - 0.5) * 0.005;
      log(w, [-lenJ, 0.019, z], [lenJ, 0.019 + (w.rand() - 0.5) * 0.0014, z], 0.0098, 0.0092, j % 2 ? PAL.barkDark : PAL.barkAsh, 8);
    }
    for (let j = 0; j < 3; j++) {
      const z = 0.013 + j * 0.023;
      const lenJ = 0.036 + (w.rand() - 0.5) * 0.005;
      log(w, [-lenJ, 0.036, z], [lenJ, 0.036 + (w.rand() - 0.5) * 0.0014, z], 0.0095, 0.0089, PAL.barkPine, 8);
    }
    // Chopping block stump with growth-ring face + split firewood wedges beside it.
    log(w, [0.056, 0.001, 0.030], [0.056, 0.022, 0.030], 0.012, 0.0108, PAL.barkDark, 8);
    for (let i = 0; i < 4; i++) {
      const az = 0.008 + i * 0.011;
      w.box(PAL.heartwood, 0.055 + (i % 2) * 0.007, 0.0055, az + 0.044, 0.018, 0.007, 0.007, (w.rand() - 0.5) * 0.4, 0, (w.rand() - 0.5) * 0.2);
      w.box(w.pick(PAL.barkPine), 0.055 + (i % 2) * 0.007, 0.0092, az + 0.044, 0.018, 0.0024, 0.0072, (w.rand() - 0.5) * 0.4);
    }
  }
}

// =====================================================================
// 2. COASTAL JETTY: Weathered stone abutment, planked pier, pilings,
//    mooring bollards, ropes, cargo davit, lantern, net rack, pennant
// =====================================================================
export function jetty(dock) {
  const lon = -0.095;
  const latStart = -0.21;
  const step = 0.0148;
  const bays = 14; // Ends at lat = -0.417, clear open water north of boat0 at -0.505.
  const deckR = 1.016;

  // --- A. Irregular stone shoreline abutment bridging sand to pier head ---
  dock.at(lon, latStart + 0.011, deckR);
  {
    const w = makeWriter(dock, 95210);
    // Mossy wet foundation blocks embedded down into the sand slope.
    for (let i = -2; i <= 2; i++) {
      const sx = i * 0.022 + (w.rand() - 0.5) * 0.003;
      w.box(w.pick(PAL.stoneMoss), sx, -0.014, 0.008, 0.023, 0.024, 0.036, (w.rand() - 0.5) * 0.09);
      w.box(w.pick(PAL.stone), sx, 0.002, 0.012, 0.021, 0.010, 0.028, (w.rand() - 0.5) * 0.08);
    }
    // Flanking coastal retaining wing-walls.
    for (const s of [-1, 1]) {
      w.box(PAL.stone[1], s * 0.056, -0.004, 0.006, 0.020, 0.022, 0.032, s * 0.25);
      w.box(PAL.stoneMoss[0], s * 0.068, -0.011, -0.004, 0.018, 0.016, 0.022, s * 0.42);
    }
    // Heavy oak sill beam anchoring the stringers to the stone wall.
    w.box(PAL.oakDark, 0, -0.004, -0.002, 0.096, 0.012, 0.012);
    w.rivet([-0.034, 0.0025, -0.002], Y, 0.0014, 0.0013, PAL.bronze);
    w.rivet([0.034, 0.0025, -0.002], Y, 0.0014, 0.0013, PAL.bronze);
  }

  // --- B. Continuous pier bays following planet curvature ---
  const railPosts = [];
  for (let i = 0; i <= bays; i++) {
    const yLat = latStart - i * step;
    const isLanding = i >= 10 && i <= 14;
    const halfW = isLanding ? 0.043 : 0.038;
    const span = step * 1.03; // Slight overlap ensures zero gaps around curvature.
    dock.at(lon, yLat, deckR);
    const w = makeWriter(dock, 95000 + i * 131);

    // Three heavy timber stringers underneath planks linking bays continuously.
    if (i < bays) {
      for (const sx of [-halfW * 0.78, 0, halfW * 0.78]) {
        w.box(PAL.oakDark, sx, -0.0085, step * 0.508, 0.0095, 0.0115, span + 0.004, 0, 0, 0, 0.80);
      }
      // Side rim curb timbers along deck edges.
      for (const s of [-1, 1]) {
        if (!(s === 1 && i >= 11 && i <= 13)) {
          w.box(PAL.oak, s * (halfW - 0.003), 0.0055, step * 0.508, 0.0055, 0.005, span + 0.001);
        }
      }
    }

    // Bold weathered transverse deck planks (double-split on the wider landing bay).
    const plankCount = isLanding && i < bays ? 2 : 1;
    for (let k = 0; k < plankCount; k++) {
      const pz = plankCount === 2 ? k * step * 0.50 : 0;
      const pw = halfW * 2 + (w.rand() - 0.5) * 0.006;
      const pd = step * (plankCount === 2 ? 0.45 : 0.90) + (w.rand() - 0.5) * 0.0010;
      const col = w.pick(i % 4 === 0 ? PAL.plankBleach : i % 3 === 0 ? PAL.plankWet : PAL.plank);
      const tilt = (w.rand() - 0.5) * 0.018;
      const dy = (w.rand() - 0.5) * 0.0009;
      w.box(col, (w.rand() - 0.5) * 0.0020, 0.0005 + dy, pz, pw, 0.0058, pd, tilt, 0, 0, 0.88 + w.rand() * 0.22);
      // Bronze/iron deck nails over outer stringers.
      if ((i + k) % 2 === 0) {
        for (const s of [-1, 1]) {
          w.rivet([s * halfW * 0.78, 0.0036 + dy, pz], Y, 0.0009, 0.0007, PAL.ironEdge);
        }
      }
    }

    // Deep timber pilings every 2 bays + at the pierhead end.
    const hasPile = i % 2 === 0 || i === bays;
    if (hasPile) {
      const pileX = halfW - 0.007;
      // Heavy transverse bent cap timber cradling the stringers.
      w.box(PAL.oakDark, 0, -0.0175, 0, pileX * 2 + 0.016, 0.0085, 0.0115);

      for (const s of [-1, 1]) {
        const px = s * pileX;
        const bollardH = (i === bays || i === 10 || i === 6) ? 0.025 : 0.014;
        // Underwater/tide-line lower segment (dark wet mossy wood down past sea surface .986 -> -0.030).
        rod(w, [px, -0.052, 0], [px, -0.024, 0], 0.0072, 0.0068, 6, () => w.pick(PAL.plankWet), { cap0: false, cap1: false });
        // Upper dry weathered piling with slight batter.
        rod(w, [px, -0.025, 0], [px, bollardH, 0], 0.0068, 0.0060, 6, () => w.pick(PAL.oak), { cap0: false, cap1: true, grain: true });
        // Chamfered bronze/aged-brass piling cap on taller mooring bollards.
        if (bollardH > 0.020) {
          rod(w, [px, bollardH, 0], [px, bollardH + 0.0035, 0], 0.0068, 0.0052, 6, () => PAL.bronze, { cap0: true, cap1: true });
          ropeWrap(w, [px, 0.016, 0], Y, 0.0068, 2, 0.0018, 6, PAL.rope);
        } else {
          w.box(PAL.iron, px, bollardH + 0.001, 0, 0.0126, 0.0022, 0.0126);
        }
        // Iron bolt plates clamping bent cap to piling.
        w.box(PAL.iron, px + s * 0.0068, -0.0175, 0, 0.0018, 0.0095, 0.010);
        w.rivet([px + s * 0.0080, -0.0175, 0], [s, 0, 0], 0.0013, 0.0011, PAL.bronze);
      }

      // Cross X-bracing beneath deck connecting pile pair firmly.
      if (i >= 2) {
        w.beam(PAL.plankWet[0], [-pileX, -0.036, 0.002], [pileX, -0.015, 0.002], 0.0036, 0.0044);
        w.beam(PAL.plankWet[1], [pileX, -0.036, -0.002], [-pileX, -0.015, -0.002], 0.0036, 0.0044);
      }

      // Collect west-side stanchions for slack catenary rope handrail.
      if (i >= 0 && i <= 12) {
        const postTop = [-pileX, 0.022, 0];
        if (bollardHCheck(i)) {
          // Already has tall bollard at px, record anchor world-approx in local frame later.
        }
        railPosts.push({ lat: yLat, x: -pileX, h: 0.020 });
      }
    }

    // Subtle step-down boarding platform on the east edge of the landing bay for boats.
    if (i === 12) {
      for (let s = 0; s < 3; s++) {
        w.box(w.pick(PAL.plank), halfW + 0.007, -0.003 - s * 0.0075, s * 0.002, 0.015, 0.0042, 0.026);
      }
      w.beam(PAL.oakDark, [halfW + 0.004, -0.001, -0.011], [halfW + 0.012, -0.022, -0.011], 0.0036, 0.0036);
      w.beam(PAL.oakDark, [halfW + 0.004, -0.001, 0.011], [halfW + 0.012, -0.022, 0.011], 0.0036, 0.0036);
    }
  }

  // Slack catenary hemp handrail along the west side (drawn in local space per segment).
  for (let k = 0; k < railPosts.length - 1; k++) {
    const a = railPosts[k], b = railPosts[k + 1];
    dock.at(lon, a.lat, deckR);
    const w = makeWriter(dock, 95600 + k * 41);
    const dLat = a.lat - b.lat;
    ropeCat(w, [a.x, a.h, 0], [b.x, b.h, dLat], 0.0045, 0.0017, 3, PAL.rope);
    ropeCat(w, [a.x, a.h * 0.56, 0], [b.x, b.h * 0.56, dLat], 0.0028, 0.0013, 2, PAL.ropeDark);
  }

  // --- C. Island-life pierhead props (cargo, net rack, davit crane, lantern, pennant) ---
  dock.at(lon, latStart - 12 * step, deckR);
  {
    const w = makeWriter(dock, 95912);
    // Cargo crates & coopered oak barrels clustered neatly along the west landing side.
    crate(w, -0.022, 0.0035, -0.008, 0.020, 0.017, 0.018, 0.16);
    crate(w, -0.024, 0.0035, 0.013, 0.015, 0.013, 0.015, -0.24);
    barrel(w, 0.002, 0.0035, -0.016, 0.0074, 0.017);
    barrel(w, 0.003, 0.0035, 0.001, 0.0072, 0.016);
    // One barrel resting horizontally on wooden chocks.
    barrel(w, -0.024, 0.0035, -0.029, 0.0068, 0.016, true, 0.28);
    // Coiled mooring lines on deck.
    ropeCoil(w, 0.025, 0.0035, -0.012, 0.0082, 3, 0.0017);
    ropeCoil(w, -0.004, 0.0035, 0.022, 0.0070, 2, 0.0016);

    // Slack mooring rope draping from the pierhead bollard toward the water.
    ropeCat(w, [0.036, 0.016, 0.016], [0.042, -0.022, 0.026], 0.004, 0.0016, 4, PAL.rope);

    // Cargo davit crane on the south-east corner of the pierhead.
    const base = [0.028, 0.003, 0.010];
    const mastTop = [0.028, 0.068, 0.010];
    const tip = [0.040, 0.084, 0.020];
    rod(w, base, mastTop, 0.0055, 0.0042, 6, () => PAL.oak, { cap0: false, cap1: true, grain: true });
    w.beam(PAL.oak, [0.028, 0.062, 0.010], tip, 0.0046, 0.0052);
    w.beam(PAL.oakDark, [0.028, 0.038, 0.010], lerp3([0.028, 0.062, 0.010], tip, 0.72), 0.0036, 0.0042);
    ropeWrap(w, [0.028, 0.062, 0.010], Y, 0.0056, 1, 0.0016, 6, PAL.iron);
    ropeWrap(w, [0.028, 0.014, 0.010], Y, 0.0062, 1, 0.0018, 6, PAL.bronze);
    w.rivet([0.033, 0.014, 0.010], X, 0.0012, 0.0011, PAL.bronze);
    // Pulley & dangling cargo sling.
    w.box(PAL.bronze, tip[0], tip[1] - 0.005, tip[2], 0.0045, 0.0062, 0.0045);
    w.beam(PAL.rope, tip, [tip[0], 0.032, tip[2]], 0.0013, 0.0013);
    w.box(PAL.iron, tip[0], 0.030, tip[2], 0.0048, 0.0048, 0.0022);

    // Tall pierhead harbor lantern & weathered dark-red pennant post on south-west corner.
    const lBase = [-0.032, 0.003, 0.010];
    const lTop = [-0.032, 0.088, 0.010];
    rod(w, lBase, lTop, 0.0044, 0.0032, 6, () => PAL.oakDark, { cap0: false, cap1: true });
    w.beam(PAL.iron, [-0.032, 0.064, 0.010], [-0.018, 0.068, 0.010], 0.0018, 0.0018);
    lantern(w, [-0.018, 0.068, 0.010], 0.006, 1.15);
    w.box(PAL.bronze, lTop[0], lTop[1] + 0.002, lTop[2], 0.005, 0.005, 0.005);
    // Fluttering swallowtail harbor pennant.
    const pGrid = [];
    for (let r = 0; r < 2; r++) {
      const row = [];
      for (let c = 0; c < 5; c++) {
        const u = c / 4;
        const drop = r * 0.011 * (1 - 0.25 * u);
        row.push([lTop[0] + u * 0.030, lTop[1] - 0.002 - drop - u * 0.003, lTop[2] + sin(u * PI * 1.4) * 0.005]);
      }
      pGrid.push(row);
    }
    thickSurface(w, pGrid, 0.0012, (r, c) => (c === 3 ? PAL.bronzeLit : PAL.red));
  }

  // Mid-pier fishing net drying rack adding authentic island life!
  dock.at(lon, latStart - 6 * step, deckR);
  {
    const w = makeWriter(dock, 95906);
    const rx = -0.028;
    w.beam(PAL.oak, [rx, 0.003, -0.014], [rx, 0.036, -0.014], 0.0032, 0.0032);
    w.beam(PAL.oak, [rx, 0.003, 0.014], [rx, 0.036, 0.014], 0.0032, 0.0032);
    w.beam(PAL.oakDark, [rx, 0.034, -0.018], [rx, 0.034, 0.018], 0.0030, 0.0032);
    const nGrid = [];
    for (let r = 0; r < 3; r++) {
      const row = [];
      const vr = r / 2;
      for (let c = 0; c < 4; c++) {
        const vc = c / 3;
        row.push([rx + sin(vr * PI) * 0.004, 0.034 - vr * 0.022, -0.012 + vc * 0.024]);
      }
      nGrid.push(row);
    }
    thickSurface(w, nGrid, 0.0011, (r, c) => ((r + c) % 2 ? PAL.ropeDark : '#564d3e'));
    // Tiny dark-red & bronze net floats along the bottom edge.
    for (let c = 0; c < 3; c++) {
      w.box(c === 1 ? PAL.red : PAL.bronze, rx + 0.001, 0.011, -0.008 + c * 0.008, 0.003, 0.003, 0.003);
    }
    // Stacked spare plank bundle leaned along the inner rack.
    w.box(PAL.plank[2], rx + 0.007, 0.010, 0.002, 0.004, 0.018, 0.030, 0, 0.16);
    crate(w, -0.016, 0.003, 0.020, 0.014, 0.012, 0.014, 0.35);
  }
}

function bollardHCheck(i) {
  return i === 14 || i === 10 || i === 6;
}

// =====================================================================
// 3. SAILBOAT: Curved clinker-planked hull, keel, rudder, mast, rigging,
//    double-sided billowing weathered linen sails, deck cargo & lantern
// =====================================================================
export function sailBoat(q, s = 1) {
  const w = makeWriter(q, s < 0.9 ? 71002 : 71001);
  const L = 0.090 * s; // Half-length (+X bow, -X stern).
  const B = 0.030 * s; // Max half-beam.

  // Parametric hull envelope across u in [-1 (stern), +1 (bow)].
  function hullBeam(u) {
    if (u >= 0) return B * powSafe(1 - u, 0.62) * (0.94 + 0.12 * (1 - u));
    const v = -u;
    return B * (0.58 + 0.42 * powSafe(1 - v * v, 0.85));
  }
  function sheerY(u) {
    return (0.023 + 0.014 * u * u + (u > 0 ? 0.004 * u : 0.003 * (-u))) * s;
  }
  function keelY(u) {
    return (-0.012 + 0.011 * powSafe(abs(u), 2.8)) * s;
  }
  function hullPt(u, v, side) {
    // v in [0 (keel), 1 (gunwale)]. Smooth flared hull cross-section.
    const x = u * L + (u > 0 ? 0.007 * s * v * u : -0.004 * s * v * (-u));
    const halfB = hullBeam(u);
    const widthFactor = sin(v * PI * 0.52);
    const flare = v > 0.72 ? (v - 0.72) * 0.18 : 0;
    const z = side * halfB * (widthFactor + flare);
    const y0 = keelY(u), y1 = sheerY(u);
    const y = y0 + (y1 - y0) * powSafe(v, 0.78);
    return [x, y, z];
  }

  // --- A. Curved multi-strake hull (outer skin + inner plank lining) ---
  const stations = 12; // 13 longitudinal profiles.
  const strakes = 4; // 5 vertical rings from keel to gunwale.
  const thickHull = 0.0024 * s;
  for (const side of [-1, 1]) {
    const outer = [], inner = [];
    for (let v = 0; v <= strakes; v++) {
      const vf = v / strakes;
      const oRow = [], iRow = [];
      for (let i = 0; i <= stations; i++) {
        const u = -1 + 2 * i / stations;
        const p = hullPt(u, vf, side);
        oRow.push(p);
        // Slightly inset inner hull lining so open cockpit looks solid from every angle.
        iRow.push([p[0] * 0.96, p[1] + 0.0005 * s, p[2] - side * min(abs(p[2]), thickHull)]);
      }
      outer.push(oRow);
      inner.push(iRow);
    }
    for (let v = 0; v < strakes; v++) {
      for (let i = 0; i < stations; i++) {
        const a = outer[v][i], b = outer[v][i + 1], c = outer[v + 1][i + 1], d = outer[v + 1][i];
        const fn = [0, -0.15, side];
        // Waterline red-brown hull bottom -> dark damp oak -> weathered oiled cedar strake -> dark-red trim stripe.
        const col = v === 0 ? PAL.redDeep : v === 1 ? PAL.oakDark : v === 2 ? PAL.plank[(i & 1) ? 0 : 2] : (i >= 2 && i <= 9 ? PAL.red : PAL.oak);
        w.quad(a, b, c, d, fn, col, 0.86 + 0.16 * (v / strakes));

        // Inner hull skin facing inward.
        const ia = inner[v][i], ib = inner[v][i + 1], ic = inner[v + 1][i + 1], id = inner[v + 1][i];
        w.quad(ia, ib, ic, id, [0, 0.25, -side], PAL.oakDark, 0.72 + 0.15 * (v / strakes));
      }
    }
    // Cap gunwale rail cleanly linking outer & inner top edges + bronze strake rivets.
    for (let i = 0; i < stations; i++) {
      const a = outer[strakes][i], b = outer[strakes][i + 1];
      const ib = inner[strakes][i + 1], ia = inner[strakes][i];
      w.quad(a, b, ib, ia, Y, PAL.oak, 1.05);
      // Slight raised sheer rub-rail molding along upper hull.
      w.beam(PAL.oakDark, a, b, 0.0028 * s, 0.0032 * s);
      if (i % 2 === 1) {
        w.rivet(add(lerp3(a, b, 0.5), [0, -0.0025 * s, side * 0.0014 * s]), [0, 0, side], 0.0012 * s, 0.0010 * s, PAL.bronze);
      }
    }
  }

  // Transom closing the stern cleanly.
  for (let v = 0; v < strakes; v++) {
    const vf0 = v / strakes, vf1 = (v + 1) / strakes;
    const pl0 = hullPt(-1, vf0, -1), pr0 = hullPt(-1, vf0, 1);
    const pr1 = hullPt(-1, vf1, 1), pl1 = hullPt(-1, vf1, -1);
    w.quad(pl0, pr0, pr1, pl1, mul(X, -1), v === strakes - 1 ? PAL.red : PAL.oakDark, 0.92);
    // Inner transom face.
    w.quad(add(pl0, X, thickHull), add(pr0, X, thickHull), add(pr1, X, thickHull), add(pl1, X, thickHull), X, PAL.oakDark, 0.75);
  }
  // Stern cap rail.
  w.beam(PAL.oak, hullPt(-1, 1, -1), hullPt(-1, 1, 1), 0.0034 * s, 0.0036 * s);

  // Heavy structural keel, curved stempost with bronze prow tip, and sternpost.
  for (let i = 0; i < stations; i++) {
    const u0 = -1 + 2 * i / stations, u1 = -1 + 2 * (i + 1) / stations;
    w.beam(PAL.oakDark, [u0 * L, keelY(u0) - 0.002 * s, 0], [u1 * L, keelY(u1) - 0.002 * s, 0], 0.0046 * s, 0.0056 * s);
  }
  const prowTip = [L + 0.013 * s, sheerY(1) + 0.009 * s, 0];
  w.beam(PAL.oakDark, [L, keelY(1), 0], hullPt(1, 0.65, 1), 0.0048 * s, 0.0055 * s);
  w.beam(PAL.oak, hullPt(1, 0.65, 1), prowTip, 0.0048 * s, 0.0056 * s);
  w.box(PAL.bronze, prowTip[0] + 0.002 * s, prowTip[1] + 0.001 * s, 0, 0.006 * s, 0.006 * s, 0.0048 * s, 0, -0.35);

  // Stern rudder blade, iron pintles, and carved curved tiller.
  const rudTop = [-L - 0.007 * s, sheerY(-1) - 0.002 * s, 0];
  const rudBot = [-L - 0.007 * s, -0.011 * s, 0];
  w.beam(PAL.oakDark, rudBot, rudTop, 0.0034 * s, 0.0042 * s);
  w.box(PAL.oak, -L - 0.012 * s, 0.003 * s, 0, 0.011 * s, 0.025 * s, 0.0028 * s);
  for (const hy of [-0.005 * s, 0.011 * s]) {
    w.box(PAL.iron, -L - 0.006 * s, hy, 0, 0.009 * s, 0.0022 * s, 0.0042 * s);
  }
  w.beam(PAL.plank[0], rudTop, [-L + 0.024 * s, sheerY(-1) + 0.007 * s, 0], 0.0030 * s, 0.0028 * s);

  // --- B. Deck planks, curved internal ribs, and rowing thwarts ---
  // Internal floor sole planks & hull frame ribs.
  for (let i = 1; i < stations; i += 2) {
    const u = -1 + 2 * i / stations;
    const x = u * L;
    const deckW = hullBeam(u) * 1.56;
    const deckY = 0.014 * s;
    w.box(w.pick(PAL.oakDark), x, deckY - 0.002 * s, 0, 0.0036 * s, 0.004 * s, deckW);
    for (const side of [-1, 1]) {
      const pLow = hullPt(u, 0.25, side);
      const pTop = hullPt(u, 0.94, side);
      w.beam(PAL.oakDark, [pLow[0], pLow[1] + 0.001 * s, pLow[2] * 0.85], [pTop[0], pTop[1], pTop[2] * 0.88], 0.0028 * s, 0.0030 * s);
    }
  }
  // Raised foredeck & aft quarterdeck planks.
  for (const [uA, uB] of [[-0.98, -0.58], [0.56, 0.94]]) {
    const nPl = 4;
    for (let k = 0; k < nPl; k++) {
      const t = (k + 0.5) / nPl;
      const u = uA + (uB - uA) * t;
      const bw = hullBeam(u) * 1.72;
      const y = sheerY(u) - 0.0075 * s;
      w.box(w.pick(PAL.plankBleach), u * L, y, 0, (uB - uA) * L / nPl * 0.94, 0.0032 * s, bw);
    }
  }
  // Three transverse rowing thwarts across midship cockpit.
  for (const u of [-0.36, 0.04, 0.36]) {
    const bw = hullBeam(u) * 1.78;
    const y = 0.019 * s;
    w.box(w.pick(PAL.plank), u * L, y, 0, 0.011 * s, 0.0028 * s, bw);
  }
  // Coiled deck ropes, oars, cargo barrel, crate, anchor & stern lantern!
  barrel(w, -0.040 * s, 0.017 * s, -0.009 * s, 0.0058 * s, 0.013 * s);
  crate(w, -0.042 * s, 0.017 * s, 0.009 * s, 0.013 * s, 0.011 * s, 0.012 * s, 0.14);
  ropeCoil(w, 0.042 * s, 0.023 * s, 0.004 * s, 0.0062 * s, 2, 0.0014 * s);
  // Two wooden oars lashed along the port/starboard thwarts.
  for (const side of [-1, 1]) {
    const oa = [-0.036 * s, 0.023 * s, side * 0.016 * s];
    const ob = [0.032 * s, 0.023 * s, side * 0.018 * s];
    w.beam(PAL.plank[0], oa, ob, 0.0018 * s, 0.0018 * s);
    w.box(PAL.plankBleach[0], -0.042 * s, 0.023 * s, side * 0.0155 * s, 0.014 * s, 0.0012 * s, 0.0044 * s);
  }
  // Bronze-iron anchor hanging off the starboard bow.
  const ancTop = [0.068 * s, 0.028 * s, 0.016 * s];
  w.beam(PAL.iron, ancTop, [0.068 * s, 0.014 * s, 0.018 * s], 0.0016 * s, 0.0016 * s);
  w.beam(PAL.iron, [0.063 * s, 0.016 * s, 0.018 * s], [0.073 * s, 0.016 * s, 0.018 * s], 0.0014 * s, 0.0014 * s);
  // Tiny warm stern lantern post.
  w.beam(PAL.oakDark, [-L + 0.004 * s, sheerY(-1), 0], [-L - 0.002 * s, sheerY(-1) + 0.024 * s, 0], 0.0024 * s, 0.0024 * s);
  lantern(w, [-L - 0.002 * s, sheerY(-1) + 0.024 * s, 0], 0.003 * s, s * 0.85);

  // --- C. Mast, bowsprit, gaff/boom spars, and standing/running rigging ---
  const mastX = 0.004 * s;
  const mastBase = [mastX, 0.012 * s, 0];
  const mastTop = [mastX, 0.168 * s, 0];
  rod(w, mastBase, mastTop, 0.0048 * s, 0.0027 * s, 8, i => (i < 0 ? PAL.heartwood : PAL.oak), { cap0: false, cap1: true });
  // Mast partner collar & bronze hoops.
  ropeWrap(w, [mastX, 0.022 * s, 0], Y, 0.0056 * s, 1, 0.0020 * s, 8, PAL.oakDark);
  for (const hy of [0.048 * s, 0.095 * s, 0.145 * s]) {
    ropeWrap(w, [mastX, hy, 0], Y, (0.0048 - 0.0021 * (hy / (0.168 * s))) * s + 0.0004 * s, 1, 0.0014 * s, 8, PAL.bronze);
  }
  // Bowsprit reaching past the stempost.
  const bsBase = [0.064 * s, 0.032 * s, 0];
  const bsTip = [0.122 * s, 0.056 * s, 0];
  rod(w, bsBase, bsTip, 0.0034 * s, 0.0021 * s, 7, () => PAL.oak, { cap0: true, cap1: true });
  ropeWrap(w, [0.088 * s, 0.042 * s, 0], sub(bsTip, bsBase), 0.0032 * s, 2, 0.0013 * s, 6, PAL.rope);

  // Horizontal mainsail boom & angled gaff spar.
  const boomA = [mastX - 0.002 * s, 0.046 * s, 0];
  const boomB = [-0.072 * s, 0.051 * s, 0.008 * s];
  const gaffA = [mastX - 0.001 * s, 0.130 * s, 0];
  const gaffB = [-0.056 * s, 0.149 * s, 0.006 * s];
  rod(w, boomA, boomB, 0.0027 * s, 0.0021 * s, 6, () => PAL.oak, { cap0: true, cap1: true });
  rod(w, gaffA, gaffB, 0.0024 * s, 0.0018 * s, 6, () => PAL.oak, { cap0: true, cap1: true });

  // Standing rigging: shrouds, forestay, backstay & jib halyard.
  const hound = [mastX, 0.150 * s, 0];
  for (const side of [-1, 1]) {
    const chain = [0.000 * s, sheerY(0) + 0.001 * s, side * (hullBeam(0) - 0.001 * s)];
    const chainAft = [-0.022 * s, sheerY(-0.24) + 0.001 * s, side * (hullBeam(-0.24) - 0.001 * s)];
    w.beam(PAL.ropeDark, chain, hound, 0.0011 * s, 0.0011 * s);
    w.beam(PAL.ropeDark, chainAft, hound, 0.0011 * s, 0.0011 * s);
    // Wooden deadeye blocks at gunwales.
    w.box(PAL.oakDark, chain[0], chain[1] + 0.002 * s, chain[2], 0.003 * s, 0.003 * s, 0.003 * s);
    // Horizontal ratlines connecting fore & aft shroud pairs!
    for (let r = 1; r <= 4; r++) {
      const f = r / 5 * 0.72;
      w.beam(PAL.rope, lerp3(chain, hound, f), lerp3(chainAft, hound, f), 0.0008 * s, 0.0008 * s);
    }
  }
  w.beam(PAL.ropeDark, bsTip, [mastX, 0.156 * s, 0], 0.0011 * s, 0.0011 * s);
  w.beam(PAL.ropeDark, [-L + 0.004 * s, sheerY(-1) + 0.002 * s, 0], mastTop, 0.0010 * s, 0.0010 * s);
  // Gaff peak topping lift.
  w.beam(PAL.rope, [mastX, 0.160 * s, 0], lerp3(gaffA, gaffB, 0.72), 0.0010 * s, 0.0010 * s);
  // Mainsheet to stern rail.
  ropeCat(w, boomB, [-L + 0.012 * s, sheerY(-0.85) + 0.002 * s, 0.008 * s], 0.005 * s, 0.0010 * s, 4, PAL.rope);

  // --- D. Double-sided billowing weathered linen mainsail & jib ---
  const mGrid = [];
  const mRows = 7, mCols = 6;
  for (let r = 0; r <= mRows; r++) {
    const v = r / mRows;
    const row = [];
    const luff = lerp3(boomA, gaffA, v);
    const leech = lerp3(boomB, gaffB, v);
    for (let c = 0; c <= mCols; c++) {
      const u = c / mCols;
      const p = lerp3(luff, leech, u);
      // Graceful windward belly curve (stronger across mid-sail, pinned at spars).
      const billow = sin(u * PI) * (0.28 + 0.72 * sin(v * PI)) * 0.019 * s;
      p[2] += billow;
      row.push(p);
    }
    mGrid.push(row);
  }
  thickSurface(w, mGrid, 0.0015 * s, (r, c, rr, cc, isFront) => {
    // Bold dark-red maritime reef stripe across upper belly + warm weathered flax panel variation.
    if (r === 4) return PAL.red;
    if (r === 1 && c === 3) return PAL.redDeep;
    const set = isFront ? PAL.linen : PAL.linenShade;
    return set[(c + (r & 1)) % set.length];
  });
  // Horizontal reef points / rope tie-downs across the red band.
  for (let c = 1; c < mCols; c++) {
    const pt = mGrid[4][c];
    w.beam(PAL.ropeDark, add(pt, Z, -0.0015 * s), add(pt, Z, 0.003 * s), 0.0009 * s, 0.0009 * s);
  }

  // Flowing curved triangular jib / headsail on the bowsprit forestay.
  const jibHead = [mastX + 0.001 * s, 0.148 * s, 0];
  const jibTack = [0.112 * s, 0.053 * s, 0];
  const jibClew = [0.022 * s, 0.055 * s, 0.010 * s];
  const jGrid = [];
  const jRows = 5, jCols = 4;
  for (let r = 0; r <= jRows; r++) {
    const v = r / jRows;
    const row = [];
    const frontEdge = lerp3(jibTack, jibHead, v);
    const backEdge = lerp3(jibClew, jibHead, v * 0.96);
    for (let c = 0; c <= jCols; c++) {
      const u = c / jCols;
      const p = lerp3(frontEdge, backEdge, u);
      const billow = sin(u * PI) * (1 - v * 0.85) * 0.014 * s;
      p[2] += billow;
      row.push(p);
    }
    jGrid.push(row);
  }
  thickSurface(w, jGrid, 0.0012 * s, (r, c, rr, cc, isFront) => {
    if (r === 0 && c <= 2) return PAL.linenShade[0];
    const set = isFront ? PAL.linen : PAL.linenShade;
    return set[(r + c) % set.length];
  });
  // Jib sheet back to starboard cleat.
  ropeCat(w, jibClew, [0.006 * s, sheerY(0.1) + 0.002 * s, 0.018 * s], 0.004 * s, 0.0009 * s, 4, PAL.rope);

  // Dark-red swallowtail masthead pennant streaming aft.
  const penGrid = [];
  for (let r = 0; r < 2; r++) {
    const row = [];
    for (let c = 0; c < 6; c++) {
      const u = c / 5;
      const halfH = 0.0085 * s * (1 - 0.55 * u);
      row.push([
        mastTop[0] - u * 0.044 * s,
        mastTop[1] - 0.003 * s - r * halfH - u * 0.005 * s,
        sin(u * PI * 1.65) * 0.006 * s,
      ]);
    }
    penGrid.push(row);
  }
  thickSurface(w, penGrid, 0.0011 * s, (r, c) => (c === 4 ? PAL.bronzeLit : PAL.red));
  // Bronze masthead finial ball/tip.
  w.box(PAL.bronze, mastTop[0], mastTop[1] + 0.003 * s, mastTop[2], 0.0045 * s, 0.0055 * s, 0.0045 * s);
}

function powSafe(a, b) {
  return Math.pow(max(0, a), b);
}
