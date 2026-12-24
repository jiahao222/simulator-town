import assert from 'node:assert/strict';
import fs from 'node:fs';

const b = fs.readFileSync(new URL('../outputs/赤角兽王-动作版.glb', import.meta.url));
const u32 = o => b.readUInt32LE(o);
assert.equal(u32(0), 0x46546c67); assert.equal(u32(4), 2); assert.equal(u32(8), b.length);
let o = 12, g, bin;
while (o < b.length) {
  const len = u32(o), type = u32(o + 4), d = b.subarray(o + 8, o + 8 + len);
  if (type === 0x4e4f534a) g = JSON.parse(d.toString()); else if (type === 0x004e4942) bin = d;
  o += 8 + len;
}
assert(bin && g); assert.equal(g.asset?.version, '2.0');
const V = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const C = { 5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] };
const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
const norm = (a, x) => !a.normalized || a.componentType === 5126 ? x : a.componentType === 5121 ? x / 255 : a.componentType === 5123 ? x / 65535 : a.componentType === 5125 ? x / 4294967295 : a.componentType === 5120 ? Math.max(x / 127, -1) : Math.max(x / 32767, -1);
const read = ai => { const a = g.accessors[ai], v = g.bufferViews[a.bufferView], n = V[a.type], [m, z] = C[a.componentType], stride = v.byteStride ?? n * z, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = []; for (let i = 0; i < a.count; i++) { const e = []; for (let j = 0; j < n; j++) e.push(norm(a, dv[m](base + i * stride + j * z, true))); out.push(e); } return out; };
assert(g.skins?.some(s => s.joints.length >= 15));
let sawWeights = false;
for (const mesh of g.meshes ?? []) for (const p of mesh.primitives ?? []) {
  const keys = Object.keys(p.attributes ?? {}).filter(k => /^WEIGHTS_\d+$/.test(k)); if (!keys.length) continue; sawWeights = true;
  const ws = keys.map(k => { const a = g.accessors[p.attributes[k]]; assert.equal(a.componentType, 5126); assert.equal(a.type, 'VEC4'); return read(p.attributes[k]); });
  for (let i = 0; i < ws[0].length; i++) { const w = ws.flatMap(x => x[i]); assert(w.every(x => x >= 0)); assert(Math.abs(w.reduce((s, x) => s + x, 0) - 1) <= 0.001); }
}
assert(sawWeights); assert((g.animations?.length ?? 0) >= 6);
const rows = [];
for (const anim of g.animations) {
  let dur = 0;
  for (const s of anim.samplers) { const t = read(s.input).map(x => x[0]); for (let i = 1; i < t.length; i++) assert(t[i] > t[i - 1]); dur = Math.max(dur, ...t); }
  for (const ch of anim.channels) if (ch.target.path === 'rotation') { const out = anim.samplers[ch.sampler].output; assert.equal(g.accessors[out].type, 'VEC4'); for (const q of read(out)) assert(Math.abs(Math.hypot(...q) - 1) <= 0.001); }
  rows.push([anim.name ?? '', dur]);
}
for (const [n, d] of rows) console.log(n, d);
