// 营地生态：从哈希随机数连续长出资源场，按日叠加局地天气波动。
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = x => x - Math.floor(x);
// 归一化均匀随机 [0,1)
function rnd(a, b) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function draw(seed, day, salt) { return rnd(Math.imul(seed | 0, 31) + 7, Math.imul(day | 0, 131) + Math.imul(salt | 0, 977) + 13); }
// 一维平滑噪声：连续、可复现
const wave = (s, x, k) => { const i = Math.floor(x), f = frac(x), t = f * f * (3 - 2 * f); return rnd(s, i * 7 + k) * (1 - t) + rnd(s, (i + 1) * 7 + k) * t; };
const sig = x => 1 / (1 + Math.exp(-x));
export function habitat(seed) {
  const s = (seed | 0) + 101, u = k => rnd(s, k * 53 + 1);
  const water = 35 + Math.round(51 * clamp(sig((u(1) - 0.5) * 3.2 + (u(2) - 0.5) * 1.6), 0.01, 0.99));
  const forest = 58 + Math.round(39 * clamp(sig((u(3) - 0.5) * 3.2 + (u(4) - 0.5) * 1.6), 0.01, 0.99));
  const fertility = clamp(0.15 + 0.6 * sig((u(5) - 0.5) * 4) + (water - 60) * 0.004, 0, 1);
  const reed = clamp(Math.round(1 + 6 * sig((0.1 + (water - 60) / 60 + (u(6) - 0.5) * 2.2) * 3)), 1, 7);
  const drift = clamp(Math.round((u(7) - 0.42) * 7 + (forest - 78) * 0.04), -4, 3);
  const volatility = clamp(0.12 + 0.66 * u(8), 0, 1);
  const sc = (v, m, s) => (v - m) / s; // 标准化各特征后取最显著者
  const feats = { 背风河湾: sc(water, 60, 14) + sc(reed, 4, 2) * 0.5, 冷杉坡: sc(forest, 78, 11) - sc(water, 60, 14) * 0.3, 泥炭滩: sc(-fertility, -0.4, 0.2) + sc(drift, 0, 2) * 0.4, 芦苇浅滩: sc(reed, 4, 2) * 1.3 + sc(fertility, 0.4, 0.2) * 0.5, 风蚀高地: sc(-drift, 0, 2) + sc(volatility, 0.45, 0.2) * 0.5 };
  let label = '河湾', best = -1e9;
  for (const k in feats) if (feats[k] > best) { best = feats[k]; label = k; }
  return { water, forest, fertility, reed, drift, volatility, label };
}
export function localWeather(seed, day, env) {
  const e = env || habitat(seed), s = Math.imul(seed | 0, 17) + 3, vol = e.volatility || 0.3;
  const slow = wave(s, day / 6, 1) * 2 - 1, mid = wave(s, day / 2.3, 2) * 2 - 1;
  const shock = rnd(s + 5, day * 13 + 4) < 0.16 + vol * 0.18 ? (rnd(s + 9, day * 13 + 5) - 0.5) * 12 : 0;
  const damp = 1 - 0.07 * Math.abs(e.drift || 0);
  let water = Math.round((slow * (1.6 + vol * 3.4) + shock * (0.6 + vol * 0.5) + mid * 0.6) * damp);
  water = clamp(water, -7, 7) || 0; // 0 + (-0) 归一为 0
  // 丰歉：以慢周期为中心回归，偶发单日波动，多数日为 0
  const bBase = (e.fertility ?? 0.4) * 2 - 1, wBase = (e.forest - 76) / 21;
  const pick = (base, k) => { const r = rnd(s + k, day * 11) + (wave(s, day / 4, k + 3) - 0.3) * 0.6; return r < 0.2 + base * 0.04 ? -1 : r > 0.64 + base * 0.12 ? 1 : 0; };
  const berryP = e.fertility + water * 0.02, woodP = e.forest / 100;
  const berries = clamp((pick(bBase, 21) + (rnd(s + 31, day) < 0.22 * berryP ? 1 : 0) - (rnd(s + 41, day) < 0.12 * (1 - berryP) ? 1 : 0)), -1, 1);
  const wood = clamp((pick(wBase, 22) + (rnd(s + 51, day) < 0.18 * woodP ? 1 : 0) - (rnd(s + 61, day) < 0.1 * (1 - woodP) ? 1 : 0)), -1, 1);
  const reed = (rnd(s + 71, day) < 0.17 + e.reed * 0.018 && wave(s, day / 7, 9) > 0.25) ? 1 : 0;
  return { water, berries, wood, reed };
}
