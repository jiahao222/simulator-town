// Freeform blueprint renderer: turns one blueprint instruction (with optional array) into
// a non-indexed THREE.BufferGeometry with position / normal / color attributes.
// All coordinates are returned in raw modelling units (not divided by 1000).
import * as THREE from 'three';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const MATS = new Set(['stone', 'timber', 'tile', 'bronze']);
const _colorCache = new Map();

function getBaseColor(hex) {
  if (typeof hex !== 'string') return [0.6, 0.6, 0.6];
  if (_colorCache.has(hex)) return _colorCache.get(hex);
  let c;
  try { c = new THREE.Color(hex); } catch (e) { c = new THREE.Color(0.6, 0.6, 0.6); }
  const v = [c.r, c.g, c.b];
  _colorCache.set(hex, v);
  return v;
}

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function smoothNoise(x, y, z) {
  return (Math.sin(x * 0.173 + y * 0.211 + 1.37) +
          Math.sin(z * 0.197 - x * 0.139 + 2.41) +
          Math.sin(y * 0.163 + z * 0.181 + 0.53)) / 3;
}

// Deterministic, material-aware subtle vertex colouring. extra is a 0..1 facet jitter,
// groove is 0..1 (1 = inside a tile groove).
function shade(base, mat, x, y, z, extra = 0.5, groove = 0) {
  const n = smoothNoise(x, y, z);
  let f = 1, rm = 1, gm = 1, bm = 1;
  if (mat === 'stone') {
    f = 1 + 0.055 * n + (extra - 0.5) * 0.055;
    rm = 1 + 0.012 * n;
    bm = 1 - 0.012 * n;
  } else if (mat === 'timber') {
    const grain = Math.sin(x * 0.61 + z * 0.47 + y * 0.19 + 1.3 * Math.sin(y * 0.11 + x * 0.05));
    f = 1 + 0.028 * n + 0.032 * grain + (extra - 0.5) * 0.04;
    rm = 1 + 0.02 * grain;
    bm = 1 - 0.025 * grain;
  } else if (mat === 'tile') {
    f = 1 + 0.026 * n + (extra - 0.5) * 0.035 - 0.16 * groove;
    rm = 1 + 0.012 * n;
    bm = 1 - 0.018 * n;
  } else if (mat === 'bronze') {
    f = 1 + 0.045 * n + (extra - 0.5) * 0.04;
    const patina = Math.max(0, n) * 0.03;
    rm = 1 - patina * 0.6;
    gm = 1 + patina * 0.8;
    bm = 1 + patina * 0.5;
  } else {
    f = 1 + (extra - 0.5) * 0.03;
  }
  return [
    clamp01(base[0] * f * rm),
    clamp01(base[1] * f * gm),
    clamp01(base[2] * f * bm)
  ];
}

function num(v, d) {
  const n = +v;
  return Number.isFinite(n) ? n : d;
}

function eulerMatrix(rx, ry, rz) {
  const e = new THREE.Euler((rx || 0) * DEG, (ry || 0) * DEG, (rz || 0) * DEG, 'XYZ');
  return new THREE.Matrix4().makeRotationFromEuler(e);
}

// ---------- primitive builders ----------
// Each returns {pos:[], nor:[], col:[]} in model coordinates.

function buildBox(row, base, mat) {
  const cx = num(row[3], 0), cy = num(row[4], 0), cz = num(row[5], 0);
  const w = Math.max(1e-5, num(row[6], 1));
  const h = Math.max(1e-5, num(row[7], 1));
  const d = Math.max(1e-5, num(row[8], 1));
  const rx = row.length >= 12 ? num(row[9], 0) : 0;
  const ry = row.length >= 12 ? num(row[10], 0) : 0;
  const rz = row.length >= 12 ? num(row[11], 0) : 0;
  const e = eulerMatrix(rx, ry, rz).elements;
  function rotP(x, y, z) {
    return [e[0] * x + e[4] * y + e[8] * z + cx,
            e[1] * x + e[5] * y + e[9] * z + cy,
            e[2] * x + e[6] * y + e[10] * z + cz];
  }
  function rotN(x, y, z) {
    return [e[0] * x + e[4] * y + e[8] * z,
            e[1] * x + e[5] * y + e[9] * z,
            e[2] * x + e[6] * y + e[10] * z];
  }
  const pos = [], nor = [], col = [];
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const b = Math.min(hw, hh, hd) * 0.14;
  const bw = hw - b, bh = hh - b, bd = hd - b;

  // point on main face perpendicular to axis for corner signs
  function P(axis, sx, sy, sz) {
    if (axis === 0) return [sx * hw, sy * bh, sz * bd];
    if (axis === 1) return [sx * bw, sy * hh, sz * bd];
    return [sx * bw, sy * bh, sz * hd];
  }

  const faces = [];
  // 6 main faces
  for (let axis = 0; axis < 3; axis++) {
    for (let s = -1; s <= 1; s += 2) {
      const poly = [];
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        let sx, sy, sz;
        if (axis === 0) { sx = s; sy = u; sz = v; }
        else if (axis === 1) { sx = u; sy = s; sz = v; }
        else { sx = u; sy = v; sz = s; }
        poly.push(P(axis, sx, sy, sz));
      }
      faces.push({ poly, bias: 0.5, layer: 0 });
    }
  }
  // 12 edge chamfers
  const edgePairs = [[0, 1], [0, 2], [1, 2]];
  for (const [a, bAxis] of edgePairs) {
    const cAxis = 3 - a - bAxis;
    for (const sa of [-1, 1]) {
      for (const sb of [-1, 1]) {
        const poly = [];
        const sgA = [0, 0, 0]; sgA[a] = sa; sgA[bAxis] = sb; sgA[cAxis] = -1;
        const sgB = [0, 0, 0]; sgB[a] = sa; sgB[bAxis] = sb; sgB[cAxis] = 1;
        poly.push(P(a, sgA[0], sgA[1], sgA[2]));
        poly.push(P(bAxis, sgA[0], sgA[1], sgA[2]));
        poly.push(P(bAxis, sgB[0], sgB[1], sgB[2]));
        poly.push(P(a, sgB[0], sgB[1], sgB[2]));
        faces.push({ poly, bias: 0.62, layer: 1 });
      }
    }
  }
  // 8 corner triangles
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    faces.push({ poly: [P(0, sx, sy, sz), P(1, sx, sy, sz), P(2, sx, sy, sz)], bias: 0.72, layer: 2 });
  }

  let faceNo = 0;
  for (const face of faces) {
    const poly = face.poly;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], bb = poly[(i + 1) % poly.length];
      nx += (a[1] - bb[1]) * (a[2] + bb[2]);
      ny += (a[2] - bb[2]) * (a[0] + bb[0]);
      nz += (a[0] - bb[0]) * (a[1] + bb[1]);
    }
    let mx = 0, my = 0, mz = 0;
    for (const p of poly) { mx += p[0]; my += p[1]; mz += p[2]; }
    mx /= poly.length; my /= poly.length; mz /= poly.length;
    if (nx * mx + ny * my + nz * mz < 0) {
      poly.reverse(); nx = -nx; ny = -ny; nz = -nz;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const rn = rotN(nx, ny, nz);
    const extra = clamp01(0.5 + (hash1(faceNo * 7.31 + face.layer * 3.7) - 0.5) * 0.55 +
                          (face.bias - 0.5) * 0.22);
    for (let i = 1; i < poly.length - 1; i++) {
      const tri = [poly[0], poly[i], poly[i + 1]];
      for (const lp of tri) {
        const wp = rotP(lp[0], lp[1], lp[2]);
        pos.push(wp[0], wp[1], wp[2]);
        nor.push(rn[0], rn[1], rn[2]);
        const c = shade(base, mat, wp[0], wp[1], wp[2], extra, 0);
        col.push(c[0], c[1], c[2]);
      }
    }
    faceNo++;
  }
  return { pos, nor, col };
}

function buildOval(row, base, mat) {
  const cx = num(row[3], 0), cy = num(row[4], 0), cz = num(row[5], 0);
  const w = Math.max(1e-5, num(row[6], 1));
  const h = Math.max(1e-5, num(row[7], 1));
  const d = Math.max(1e-5, num(row[8], 1));
  const rxAng = row.length >= 12 ? num(row[9], 0) : 0;
  const ryAng = row.length >= 12 ? num(row[10], 0) : 0;
  const rzAng = row.length >= 12 ? num(row[11], 0) : 0;
  const rw = w / 2, rh = h / 2, rd = d / 2;
  const e = eulerMatrix(rxAng, ryAng, rzAng).elements;
  function rotP(x, y, z) {
    return [e[0] * x + e[4] * y + e[8] * z + cx,
            e[1] * x + e[5] * y + e[9] * z + cy,
            e[2] * x + e[6] * y + e[10] * z + cz];
  }
  function rotN(x, y, z) {
    return [e[0] * x + e[4] * y + e[8] * z,
            e[1] * x + e[5] * y + e[9] * z,
            e[2] * x + e[6] * y + e[10] * z];
  }
  const pos = [], nor = [], col = [];
  const lonSeg = 22, latSeg = 12;
  function point(phi, th) {
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const x = rw * cp * Math.sin(th);
    const y = rh * sp;
    const z = rd * cp * Math.cos(th);
    let nx = x / (rw * rw), ny = y / (rh * rh), nz = z / (rd * rd);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    return { x, y, z, nx, ny, nz, phi, th };
  }
  function emitTri(a, b, c) {
    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
    const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    let gx = e1y * e2z - e1z * e2y;
    let gy = e1z * e2x - e1x * e2z;
    let gz = e1x * e2y - e1y * e2x;
    if (Math.hypot(gx, gy, gz) < 1e-12) return;
    if (gx * (a.nx + b.nx + c.nx) + gy * (a.ny + b.ny + c.ny) + gz * (a.nz + b.nz + c.nz) < 0) {
      const t = b; b = c; c = t;
    }
    for (const p of [a, b, c]) {
      const wp = rotP(p.x, p.y, p.z);
      const rn = rotN(p.nx, p.ny, p.nz);
      pos.push(wp[0], wp[1], wp[2]);
      nor.push(rn[0], rn[1], rn[2]);
      const extra = clamp01(0.5 + 0.12 * Math.sin(p.phi * 3 + p.th * 2));
      const cc = shade(base, mat, wp[0], wp[1], wp[2], extra, 0);
      const grad = 0.965 + 0.07 * ((p.y / rh) + 1) * 0.5;
      col.push(clamp01(cc[0] * grad), clamp01(cc[1] * grad), clamp01(cc[2] * grad));
    }
  }
  for (let i = 0; i < latSeg; i++) {
    const phi0 = -Math.PI / 2 + Math.PI * i / latSeg;
    const phi1 = -Math.PI / 2 + Math.PI * (i + 1) / latSeg;
    for (let j = 0; j < lonSeg; j++) {
      const th0 = TAU * j / lonSeg;
      const th1 = TAU * (j + 1) / lonSeg;
      const p00 = point(phi0, th0), p01 = point(phi0, th1);
      const p10 = point(phi1, th0), p11 = point(phi1, th1);
      emitTri(p00, p10, p11);
      emitTri(p00, p11, p01);
    }
  }
  return { pos, nor, col };
}

function buildRod(row, base, mat) {
  const x1 = num(row[3], 0), y1 = num(row[4], 0), z1 = num(row[5], 0);
  const x2 = num(row[6], 0), y2 = num(row[7], 0), z2 = num(row[8], 0);
  const r1 = Math.max(1e-5, num(row[9], 1));
  const r2 = Math.max(1e-5, num(row[10], 1));
  let ax = x2 - x1, ay = y2 - y1, az = z2 - z1;
  let len = Math.hypot(ax, ay, az);
  if (len < 1e-9) { ax = 0; ay = 1; az = 0; len = 1; }
  ax /= len; ay /= len; az /= len;
  let ux, uy, uz;
  if (Math.abs(ay) < 0.9) { ux = az; uy = 0; uz = -ax; } else { ux = 0; uy = -az; uz = ay; }
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  // v = axis x u, so u x v = axis
  const vx = ay * uz - az * uy;
  const vy = az * ux - ax * uz;
  const vz = ax * uy - ay * ux;
  const seg = 18;
  const dr = r2 - r1;
  const pos = [], nor = [], col = [];

  const lower = [], upper = [], sideN = [];
  for (let j = 0; j < seg; j++) {
    const th = TAU * j / seg;
    const ct = Math.cos(th), st = Math.sin(th);
    const rx = ux * ct + vx * st, ry = uy * ct + vy * st, rz = uz * ct + vz * st;
    lower.push([x1 + rx * r1, y1 + ry * r1, z1 + rz * r1]);
    upper.push([x2 + rx * r2, y2 + ry * r2, z2 + rz * r2]);
    let nx = rx * len - ax * dr, ny = ry * len - ay * dr, nz = rz * len - az * dr;
    const nl = Math.hypot(nx, ny, nz) || 1;
    sideN.push([nx / nl, ny / nl, nz / nl]);
  }
  const grooveAt = [];
  for (let j = 0; j < seg; j++) {
    const th = TAU * (j + 0.5) / seg;
    grooveAt.push(mat === 'tile' ? Math.pow(0.5 + 0.5 * Math.cos(th * 10), 3) * 0.7 : 0);
  }

  function emitSmoothTri(p, n, gp, q, nq, gq, r, nr, gr) {
    const e1x = q[0] - p[0], e1y = q[1] - p[1], e1z = q[2] - p[2];
    const e2x = r[0] - p[0], e2y = r[1] - p[1], e2z = r[2] - p[2];
    const gx = e1y * e2z - e1z * e2y;
    const gy = e1z * e2x - e1x * e2z;
    const gz = e1x * e2y - e1y * e2x;
    let pts;
    if (gx * (n[0] + nq[0] + nr[0]) + gy * (n[1] + nq[1] + nr[1]) + gz * (n[2] + nq[2] + nr[2]) < 0) {
      pts = [[p, n, gp], [r, nr, gr], [q, nq, gq]];
    } else {
      pts = [[p, n, gp], [q, nq, gq], [r, nr, gr]];
    }
    for (const [pt, nn, gg] of pts) {
      pos.push(pt[0], pt[1], pt[2]);
      nor.push(nn[0], nn[1], nn[2]);
      const cc = shade(base, mat, pt[0], pt[1], pt[2], 0.5, gg);
      col.push(cc[0], cc[1], cc[2]);
    }
  }

  for (let j = 0; j < seg; j++) {
    const jn = (j + 1) % seg;
    const g0 = grooveAt[j];
    emitSmoothTri(lower[j], sideN[j], g0, lower[jn], sideN[jn], g0, upper[jn], sideN[jn], g0);
    emitSmoothTri(lower[j], sideN[j], g0, upper[jn], sideN[jn], g0, upper[j], sideN[j], g0);
  }

  function emitCap(center, normal, rEnd) {
    const ringPts = [];
    for (let j = 0; j < seg; j++) {
      const th = TAU * j / seg;
      const ct = Math.cos(th), st = Math.sin(th);
      const rx = ux * ct + vx * st, ry = uy * ct + vy * st, rz = uz * ct + vz * st;
      ringPts.push([center[0] + rx * rEnd, center[1] + ry * rEnd, center[2] + rz * rEnd]);
    }
    let c0 = 0, c1 = 0, c2 = 0;
    for (const p of ringPts) { c0 += p[0]; c1 += p[1]; c2 += p[2]; }
    c0 /= seg; c1 /= seg; c2 /= seg;
    for (let j = 0; j < seg; j++) {
      let A = [c0, c1, c2], B = ringPts[j], C = ringPts[(j + 1) % seg];
      const e1x = B[0] - A[0], e1y = B[1] - A[1], e1z = B[2] - A[2];
      const e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      if (Math.hypot(nx, ny, nz) < 1e-14) continue;
      if (nx * normal[0] + ny * normal[1] + nz * normal[2] < 0) {
        const tmp = B; B = C; C = tmp;
      }
      for (const pt of [A, B, C]) {
        pos.push(pt[0], pt[1], pt[2]);
        nor.push(normal[0], normal[1], normal[2]);
        const cc = shade(base, mat, pt[0], pt[1], pt[2], 0.5, 0);
        col.push(cc[0], cc[1], cc[2]);
      }
    }
  }
  emitCap([x1, y1, z1], [-ax, -ay, -az], r1);
  emitCap([x2, y2, z2], [ax, ay, az], r2);
  return { pos, nor, col };
}

function buildLoft(row, base, mat) {
  const n = Math.max(3, Math.min(32, Math.round(num(row[3], 4))));
  const ringsRaw = Array.isArray(row[4]) ? row[4] : [];
  const rings = [];
  for (let i = 0; i < ringsRaw.length && i < 24; i++) {
    const r = ringsRaw[i];
    if (!Array.isArray(r) || r.length < 3) continue;
    rings.push({
      y: num(r[0], 0),
      rx: Math.max(1e-5, num(r[1], 1)),
      rz: Math.max(1e-5, num(r[2], 1)),
      ox: r.length >= 5 ? num(r[3], 0) : 0,
      oz: r.length >= 5 ? num(r[4], 0) : 0,
      lift: r.length >= 6 ? num(r[5], 0) : 0
    });
  }
  if (rings.length < 2) return { pos: [], nor: [], col: [] };
  const k = Math.max(1, Math.min(6, Math.floor(96 / n)));
  const m = n * k; // <= 96 vertices per ring

  // ring points (theta increases from +Z toward +X; half-sector offset puts flat edge at +Z)
  const grid = [];
  for (const ring of rings) {
    const pts = new Array(m);
    for (let s = 0; s < n; s++) {
      const thA = ((s + 0.5) / n) * TAU;
      const thB = ((s + 1.5) / n) * TAU;
      const axp = ring.ox + ring.rx * Math.sin(thA);
      const azp = ring.oz + ring.rz * Math.cos(thA);
      const bxp = ring.ox + ring.rx * Math.sin(thB);
      const bzp = ring.oz + ring.rz * Math.cos(thB);
      for (let t = 0; t < k; t++) {
        const u = t / k;
        const x = axp + (bxp - axp) * u;
        const z = azp + (bzp - azp) * u;
        const y = ring.y + ring.lift * (1 - Math.sin(Math.PI * u));
        pts[s * k + t] = [x, y, z];
      }
    }
    grid.push(pts);
  }

  function radialNormal(ringIdx, p) {
    const ring = rings[ringIdx];
    const nx = p[0] - ring.ox, nz = p[2] - ring.oz;
    const nl = Math.hypot(nx, nz) || 1;
    return [nx / nl, 0, nz / nl];
  }

  const pos = [], nor = [], col = [];

  // Side bands: duplicated vertices per band => sharp ring edges, smooth around arcs.
  for (let i = 0; i < rings.length - 1; i++) {
    const L = grid[i], U = grid[i + 1];
    const nLs = new Array(m), nUs = new Array(m);
    for (let j = 0; j < m; j++) {
      const jp = (j + 1) % m, jm = (j + m - 1) % m;
      const vx = U[j][0] - L[j][0], vy = U[j][1] - L[j][1], vz = U[j][2] - L[j][2];
      const txL = L[jp][0] - L[jm][0], tyL = L[jp][1] - L[jm][1], tzL = L[jp][2] - L[jm][2];
      let nx = tyL * vz - tzL * vy;
      let ny = tzL * vx - txL * vz;
      let nz = txL * vy - tyL * vx;
      let nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-9) {
        const rn = radialNormal(i, L[j]);
        nx = rn[0]; ny = rn[1]; nz = rn[2];
      } else { nx /= nl; ny /= nl; nz /= nl; }
      nLs[j] = [nx, ny, nz];

      const txU = U[jp][0] - U[jm][0], tyU = U[jp][1] - U[jm][1], tzU = U[jp][2] - U[jm][2];
      let ux = tyU * vz - tzU * vy;
      let uy = tzU * vx - txU * vz;
      let uz = txU * vy - tyU * vx;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-9) {
        const rn = radialNormal(i + 1, U[j]);
        ux = rn[0]; uy = rn[1]; uz = rn[2];
      } else { ux /= ul; uy /= ul; uz /= ul; }
      nUs[j] = [ux, uy, uz];
    }

    for (let j = 0; j < m; j++) {
      const jn = (j + 1) % m;
      const sub = j % k;
      const grooveCirc = Math.pow(Math.sin(Math.PI * ((sub + 0.5) / k)), 3);
      const groove = mat === 'tile' ? grooveCirc * (0.55 + 0.25 * (i % 2)) : 0;
      const A = [L[j], nLs[j], groove], B = [L[jn], nLs[jn], groove];
      const C = [U[jn], nUs[jn], groove], D = [U[j], nUs[j], groove];

      function emitTri3(P0, P1, P2) {
        const e1x = P1[0][0] - P0[0][0], e1y = P1[0][1] - P0[0][1], e1z = P1[0][2] - P0[0][2];
        const e2x = P2[0][0] - P0[0][0], e2y = P2[0][1] - P0[0][1], e2z = P2[0][2] - P0[0][2];
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        if (Math.hypot(nx, ny, nz) < 1e-12) return;
        const avgx = P0[1][0] + P1[1][0] + P2[1][0];
        const avgy = P0[1][1] + P1[1][1] + P2[1][1];
        const avgz = P0[1][2] + P1[1][2] + P2[1][2];
        const order = (nx * avgx + ny * avgy + nz * avgz < 0) ? [P0, P2, P1] : [P0, P1, P2];
        for (const V of order) {
          pos.push(V[0][0], V[0][1], V[0][2]);
          nor.push(V[1][0], V[1][1], V[1][2]);
          const cc = shade(base, mat, V[0][0], V[0][1], V[0][2], 0.5, V[2]);
          col.push(cc[0], cc[1], cc[2]);
        }
      }
      emitTri3(A, B, C);
      emitTri3(A, C, D);
    }
  }

  // Caps: fan triangulation from ring centroid, normals forced up/down.
  function addCap(ringIdx, isTop) {
    const ring = grid[ringIdx];
    let cx = 0, cy = 0, cz = 0;
    for (const p of ring) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= m; cy /= m; cz /= m;
    const extra = clamp01(0.5 + (hash1(ringIdx * 9.7 + 4.2) - 0.5) * 0.4);
    for (let j = 0; j < m; j++) {
      const jn = (j + 1) % m;
      const A = [cx, cy, cz];
      let B = ring[j], C = ring[jn];
      const e1x = B[0] - A[0], e1y = B[1] - A[1], e1z = B[2] - A[2];
      const e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      if (Math.hypot(nx, ny, nz) < 1e-12) continue;
      if ((isTop && ny < 0) || (!isTop && ny > 0)) {
        const tmp = B; B = C; C = tmp;
        nx = -nx; ny = -ny; nz = -nz;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      for (const p of [A, B, C]) {
        pos.push(p[0], p[1], p[2]);
        nor.push(nx, ny, nz);
        const cc = shade(base, mat, p[0], p[1], p[2], extra, 0);
        col.push(cc[0], cc[1], cc[2]);
      }
    }
  }
  addCap(0, false);
  addCap(rings.length - 1, true);

  return { pos, nor, col };
}

function buildMesh(row, base, mat) {
  const verts = Array.isArray(row[3]) ? row[3] : [];
  const faces = Array.isArray(row[4]) ? row[4] : [];
  const pos = [], nor = [], col = [];
  let faceNo = 0;
  for (const f of faces) {
    if (!Array.isArray(f) || f.length < 3) continue;
    const pa = verts[f[0]], pb = verts[f[1]], pc = verts[f[2]];
    if (!pa || !pb || !pc) continue;
    const ax = num(pa[0], 0), ay = num(pa[1], 0), az = num(pa[2], 0);
    const bx = num(pb[0], 0), by = num(pb[1], 0), bz = num(pb[2], 0);
    const cx = num(pc[0], 0), cy = num(pc[1], 0), cz = num(pc[2], 0);
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) { nx = 0; ny = 1; nz = 0; } else { nx /= nl; ny /= nl; nz /= nl; }
    const extra = clamp01(0.5 + (hash1(faceNo * 5.71 + 2.3) - 0.5) * 0.5);
    for (const p of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(nx, ny, nz);
      const cc = shade(base, mat, p[0], p[1], p[2], extra, 0);
      col.push(cc[0], cc[1], cc[2]);
    }
    faceNo++;
  }
  return { pos, nor, col };
}

// ---------- array spec extraction ----------
function getArraySpec(row) {
  const type = row[0];
  let spec = null;
  if ((type === 'box' || type === 'oval') && row.length >= 10) {
    const idx = row.length >= 13 ? 12 : 9;
    if (Array.isArray(row[idx])) spec = row[idx];
  } else if (type === 'rod' && row.length >= 12) {
    if (Array.isArray(row[11])) spec = row[11];
  } else if ((type === 'loft' || type === 'mesh') && row.length >= 6) {
    if (Array.isArray(row[5])) spec = row[5];
  }
  if (!Array.isArray(spec)) return { count: 1, rot: 0, dx: 0, dy: 0, dz: 0 };
  const count = Math.max(1, Math.min(32, Math.round(num(spec[0], 1))));
  return {
    count,
    rot: num(spec[1], 0),
    dx: num(spec[2], 0),
    dy: num(spec[3], 0),
    dz: num(spec[4], 0)
  };
}

/**
 * Build the full geometry for one blueprint instruction (including its optional array).
 * Returns a non-indexed THREE.BufferGeometry with position, normal and color attributes.
 */
export function formGeometry(row) {
  if (!Array.isArray(row) || row.length < 5) return new THREE.BufferGeometry();
  const type = row[0];
  const material = MATS.has(row[1]) ? row[1] : 'stone';
  const baseColor = getBaseColor(row[2]);
  let built;
  if (type === 'box') built = buildBox(row, baseColor, material);
  else if (type === 'oval') built = buildOval(row, baseColor, material);
  else if (type === 'rod') built = buildRod(row, baseColor, material);
  else if (type === 'loft') built = buildLoft(row, baseColor, material);
  else if (type === 'mesh') built = buildMesh(row, baseColor, material);
  else built = { pos: [], nor: [], col: [] };

  const arr = getArraySpec(row);
  const vcount = built.pos.length / 3;
  const total = vcount * arr.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);

  let write = 0;
  for (let inst = 0; inst < arr.count; inst++) {
    const ang = (inst * arr.rot) * DEG;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const tx = inst * arr.dx, ty = inst * arr.dy, tz = inst * arr.dz;
    const tint = arr.count > 1 ? 1 + (hash1(inst * 13.71 + arr.count * 3.17) - 0.5) * 0.07 : 1;
    for (let i = 0; i < vcount; i++) {
      const k = i * 3;
      const x = built.pos[k], y = built.pos[k + 1], z = built.pos[k + 2];
      const nx = built.nor[k], ny = built.nor[k + 1], nz = built.nor[k + 2];
      const o = write + k;
      // rotate around world Y axis, then translate
      pos[o] = ca * x + sa * z + tx;
      pos[o + 1] = y + ty;
      pos[o + 2] = -sa * x + ca * z + tz;
      nor[o] = ca * nx + sa * nz;
      nor[o + 1] = ny;
      nor[o + 2] = -sa * nx + ca * nz;
      const r = built.col[k], g = built.col[k + 1], b = built.col[k + 2];
      if (tint === 1) {
        col[o] = r; col[o + 1] = g; col[o + 2] = b;
      } else {
        col[o] = clamp01(r * tint);
        col[o + 1] = clamp01(g * tint);
        col[o + 2] = clamp01(b * tint);
      }
    }
    write += vcount * 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export default formGeometry;
