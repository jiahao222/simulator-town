import assert from 'node:assert/strict';
import * as T from 'three';
import {createCrowd} from './crowd.js';
import {Tribe, maxPop, sites} from './sim.js';

// 模拟基线 480 人远景人群三角面数（未启用 LOD 时约 1,134,078 面）。
const BASELINE_480_FAR_TRIS = 1134078;

function triCount(mesh) {
  const g = mesh.geometry;
  return g.index ? g.index.count / 3 : g.attributes.position.count / 3;
}

function xrEyeAt(zoom) {
  const r = 0.41 * zoom;
  const close = T.MathUtils.smoothstep(zoom, 1.05, 2.54);
  const tilt = 0.705 * close;
  const gz = -1.23 - (r - 0.41) * 0.78 + 0.65 * r * (1 - Math.cos(tilt));
  const gy = -0.16 + 0.065 * close - r * Math.sin(tilt);
  return new T.Vector3(0, -gy / r, -gz / r);
}

function makeTribe(pop, seed = 763) {
  const t = new Tribe(seed);
  if (pop > t.count) t.add(pop - t.count);
  t.redistribute();
  for (const p of t.people) {
    const d = t.dest(p);
    p.x = d[0];
    p.y = d[1];
  }
  t.tick(0.5);
  return t;
}

function inspectMeshes(root) {
  let totalTris = 0;
  let shadowTris = 0;
  let visMeshes = 0;
  for (const c of root.children) {
    if (!c.isInstancedMesh) continue;
    assert.ok(c.count >= 0 && c.count <= c.instanceMatrix.count, `实例越界: count=${c.count} max=${c.instanceMatrix.count}`);
    if (!c.visible || c.count === 0) continue;
    visMeshes++;
    totalTris += triCount(c) * c.count;
    if (c.castShadow) shadowTris += triCount(c) * c.count;
    // 验证所有可见实例矩阵元素均为有限数
    const arr = c.instanceMatrix.array;
    const len = c.count * 16;
    for (let k = 0; k < len; k++) {
      assert.ok(Number.isFinite(arr[k]), `矩阵出现非有限值 idx=${k} val=${arr[k]}`);
    }
  }
  return {totalTris: Math.round(totalTris), shadowTris: Math.round(shadowTris), visMeshes};
}

function runScenario(label, mode, pop, param, {selectedAll = false, mobileLOD = false, mutate = null} = {}) {
  const root = new T.Group();
  root.userData.mobileLOD = mobileLOD;
  const crowd = createCrowd(root);
  const t = makeTribe(pop);
  if (mutate) mutate(t);
  const sel = new Set(selectedAll ? t.people.map(p => p.i) : []);
  const cx = 640, cy = 360;
  if (mode === 'desktop') {
    root.rotation.set(0.095, 0.09, 0, 'XYZ');
    root.updateMatrixWorld(true);
    const pts = crowd.project(t, cx, cy, param);
    crowd.draw(t, sel, null, 1000, 0.016);
    const m = inspectMeshes(root);
    const s = root.userData.crowdStats;
    const ratio = (1 - m.totalTris / BASELINE_480_FAR_TRIS) * 100;
    console.log(
      `${label.padEnd(20)} pop=${String(pop).padStart(3)} vis=${String(s.visible).padStart(3)} ` +
      `F/M/R=${String(s.full).padStart(3)}/${String(s.mid).padStart(3)}/${String(s.far).padStart(3)} ` +
      `meshes=${String(m.visMeshes).padStart(2)} tris=${String(m.totalTris).padStart(7)} ` +
      `shadow=${String(m.shadowTris).padStart(7)}` +
      (pop === 480 ? ` (较基线 ${ratio.toFixed(1)}%)` : '')
    );
    return {pts, m, s, root, crowd, t};
  }
  const eye = xrEyeAt(param);
  const ptrs = crowd.projectXR(t, eye, param);
  crowd.draw(t, sel, null, 1000, 0.016);
  const m = inspectMeshes(root);
  const s = root.userData.crowdStats;
  const ratio = (1 - m.totalTris / BASELINE_480_FAR_TRIS) * 100;
  console.log(
    `${label.padEnd(20)} pop=${String(pop).padStart(3)} vis=${String(s.visible).padStart(3)} ` +
    `F/M/R=${String(s.full).padStart(3)}/${String(s.mid).padStart(3)}/${String(s.far).padStart(3)} ` +
    `meshes=${String(m.visMeshes).padStart(2)} tris=${String(m.totalTris).padStart(7)} ` +
    `shadow=${String(m.shadowTris).padStart(7)}` +
    (pop === 480 ? ` (较基线 ${ratio.toFixed(1)}%)` : '')
  );
  return {ptrs, m, s, root, crowd, t, eye};
}

console.log('=== 1. 80/480 人桌面与 PCVR 高低缩放三角面统计 ===');
const d80L = runScenario('desk-low  80', 'desktop', 80, 240);
const d80M = runScenario('desk-mid  80', 'desktop', 80, 550);
const d80H = runScenario('desk-high 80', 'desktop', 80, 1200);
const d480L = runScenario('desk-low  480', 'desktop', 480, 240);
const d480M = runScenario('desk-mid  480', 'desktop', 480, 550);
const d480H = runScenario('desk-high 480', 'desktop', 480, 1200);
const d480Sel = runScenario('desk-sel  480', 'desktop', 480, 240, {selectedAll: true});

const x80L = runScenario('pcvr-low  80', 'xr', 80, 1.0);
const x80H = runScenario('pcvr-high 80', 'xr', 80, 2.54);
const x480L = runScenario('pcvr-low  480', 'xr', 480, 1.0);
const x480H = runScenario('pcvr-high 480', 'xr', 480, 2.54);
const x480MobL = runScenario('pcvr-mobL 480', 'xr', 480, 1.0, {mobileLOD: true});
const x480MobH = runScenario('pcvr-mobH 480', 'xr', 480, 2.54, {mobileLOD: true});
const x480Sel = runScenario('pcvr-sel  480', 'xr', 480, 1.0, {selectedAll: true});

// 远景 480 人三角面至少降低一半以上
assert.ok(d480L.m.totalTris < BASELINE_480_FAR_TRIS * 0.5, '桌面 480 人远景三角面未降低一半');
assert.ok(x480L.m.totalTris < BASELINE_480_FAR_TRIS * 0.5, 'PCVR 480 人远景三角面未降低一半');
assert.ok(x480MobL.m.totalTris < BASELINE_480_FAR_TRIS * 0.5, 'mobileLOD 480 人远景三角面未降低一半');
// 近景 80 人仍保持完整细模（足、膝、肘、工具/盾矛）
assert.equal(d80H.s.full, 80, '桌面 80 人近景应全部使用完整细模');
assert.ok(x80H.s.full >= 60, 'PCVR 80 人近景应优先使用完整细模');
// 480 人远景应显著低于 480 人近景
assert.ok(d480L.m.totalTris < d480H.m.totalTris, '桌面 480 人远景应比近景更轻量');
assert.ok(x480L.m.totalTris < x480H.m.totalTris, 'PCVR 480 人远景应比近景更轻量');
// 480 人全选不越界且无异常
assert.equal(d480Sel.s.visible, 480);
assert.equal(x480Sel.s.visible, 480);

console.log('\n=== 2. 极端状态边界测试（全员祭礼/护卫受击/劳动/负重） ===');
runScenario('all-pray  480', 'desktop', 480, 900, {
  mutate: t => t.people.forEach(p => { p.job = 3; p.defending = false; p.walk = false; p.carry = false; })
});
runScenario('all-guard 480', 'desktop', 480, 900, {
  mutate: t => t.people.forEach((p, k) => {
    p.defending = true; p.attack = 0.12; p.stagger = k % 3 === 0 ? 0.2 : 0;
    p.targetX = sites[3][0]; p.targetY = sites[3][1];
  })
});
runScenario('all-work  480', 'desktop', 480, 900, {
  mutate: t => t.people.forEach((p, k) => { p.job = k % 3; p.defending = false; p.walk = false; p.carry = k % 2 === 0; })
});

console.log('\n=== 3. 成人比例与远景/中景几何健康检查 ===');
{
  const root = new T.Group();
  createCrowd(root);
  const farMeshes = root.children.filter(c => c.isInstancedMesh && !c.castShadow && c.material.type === 'MeshStandardMaterial');
  assert.equal(farMeshes.length, 6, '应存在全部 6 种职业（含护卫）的远景成人粗模');
  for (let j = 0; j < farMeshes.length; j++) {
    const g = farMeshes[j].geometry;
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const h = bb.max.y - bb.min.y;
    const w = bb.max.x - bb.min.x;
    assert.ok(bb.min.y >= -0.5 && bb.min.y <= 0.5, `far[${j}] 脚底应贴地 min.y=${bb.min.y}`);
    assert.ok(h >= 52 && h <= 76, `far[${j}] 成人总高异常 h=${h}`);
    assert.ok(w >= 11 && w <= 30, `far[${j}] 宽度异常 w=${w}`);
    assert.ok(triCount(farMeshes[j]) >= 120 && triCount(farMeshes[j]) <= 340, `far[${j}] 面数不在合理区间`);
  }
  console.log('PASS 6 类职业远景粗模贴地、成人高度比例与面数均正常');
}

console.log('\n=== 4. project / projectXR 选取与显示位置一致性 ===');
{
  const root = new T.Group();
  const crowd = createCrowd(root);
  const t = makeTribe(120);
  // 旋转星球测试四元数一致性
  root.rotation.set(0.25, -0.35, 0, 'XYZ');
  root.updateMatrixWorld(true);
  const cx = 640, cy = 360, pixel = 520;
  // 先绘制一帧更新 headOffset，再投影验证第二帧完全一致
  let pts = crowd.project(t, cx, cy, pixel);
  crowd.draw(t, new Set([0, 5]), 0, 1000, 0.016);
  pts = crowd.project(t, cx, cy, pixel);

  let maxErrPx = 0;
  const q = new T.Vector3();
  const tmpHead = new T.Vector3();
  for (let i = 0; i < Math.min(20, t.people.length); i++) {
    const a = pts[i];
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.fx) && Number.isFinite(a.fy));
    q.set(Math.sin(a.x0) * Math.cos(a.y0), Math.sin(a.y0), Math.cos(a.x0) * Math.cos(a.y0)).applyQuaternion(root.quaternion);
    const expectFx = cx + q.x * pixel * 1.0106;
    const expectFy = cy - q.y * pixel * 1.0106;
    maxErrPx = Math.max(maxErrPx, Math.hypot(a.fx - expectFx, a.fy - expectFy));
    assert.ok(a.headOffset && Number.isFinite(a.headOffset.x));
    tmpHead.copy(q).multiplyScalar(1.0106).add(a.headOffset.clone().applyQuaternion(root.quaternion).multiplyScalar(a.size));
    const expectHx = cx + tmpHead.x * pixel;
    const expectHy = cy - tmpHead.y * pixel;
    maxErrPx = Math.max(maxErrPx, Math.hypot(a.x - expectHx, a.y - expectHy));
  }
  assert.ok(maxErrPx < 1e-3, `桌面拾取与显示误差过大: ${maxErrPx}`);
  console.log(`PASS 桌面 project 选取坐标最大误差 = ${maxErrPx.toExponential(2)} px (样本 #0: fx=${pts[0].fx.toFixed(1)}, fy=${pts[0].fy.toFixed(1)}, hx=${pts[0].x.toFixed(1)}, hy=${pts[0].y.toFixed(1)})`);

  // 验证 PCVR projectXR 半球剔除与局部坐标一致性
  const eye = xrEyeAt(1.8);
  // 放一个背面居民测试 null 剔除
  t.people[t.count - 1].x = Math.PI;
  t.people[t.count - 1].y = -0.5;
  let ptrs = crowd.projectXR(t, eye, 1.8);
  crowd.draw(t, new Set([0]), null, 1000, 0.016);
  ptrs = crowd.projectXR(t, eye, 1.8);
  assert.equal(ptrs[t.count - 1], null, '背面半球居民应被排除在 XR 射线拾取之外');
  assert.ok(ptrs[0] && Number.isFinite(ptrs[0].x) && Number.isFinite(ptrs[0].y) && Number.isFinite(ptrs[0].z));
  const p0 = pts[0];
  const r0 = new T.Vector3(Math.sin(p0.x0) * Math.cos(p0.y0), Math.sin(p0.y0), Math.cos(p0.x0) * Math.cos(p0.y0));
  const expectXR = r0.multiplyScalar(1.0106).addScaledVector(p0.headOffset, p0.size);
  const xrErr = ptrs[0].distanceTo(expectXR);
  assert.ok(xrErr < 1e-4, `PCVR 拾取与显示误差过大: ${xrErr}`);
  console.log(`PASS PCVR projectXR 选取误差 = ${xrErr.toExponential(2)} (样本 #0: [${ptrs[0].x.toFixed(4)}, ${ptrs[0].y.toFixed(4)}, ${ptrs[0].z.toFixed(4)}], 背面剔除=null)`);
}

console.log('\n=== 5. 暂停期间冻结测试（杜绝原地奔跑） ===');
{
  const root = new T.Group();
  const crowd = createCrowd(root);
  const t = makeTribe(80);
  // 强制 0 号进入近景行走态
  t.people[0].walk = true;
  t.people[0].x = -0.12; t.people[0].y = 0.25;
  root.updateMatrixWorld(true);
  crowd.project(t, 640, 360, 1200);
  crowd.draw(t, new Set(), null, 1000, 0.016);
  const snap = () => root.children.filter(c => c.isInstancedMesh && c.visible).map(c => ({
    c, arr: Float32Array.from(c.instanceMatrix.array.slice(0, c.count * 16))
  }));
  const before = snap();
  // 模拟暂停：t.time 不变，clock 与 dt 持续推进 30 帧
  for (let f = 1; f <= 30; f++) {
    crowd.project(t, 640, 360, 1200);
    crowd.draw(t, new Set(), null, 1000 + f * 16, 0.016);
  }
  const after = snap();
  assert.equal(before.length, after.length, '暂停期间可见网格数不应变化');
  let maxDiff = 0;
  for (let k = 0; k < before.length; k++) {
    assert.equal(before[k].arr.length, after[k].arr.length);
    for (let m = 0; m < before[k].arr.length; m++) {
      maxDiff = Math.max(maxDiff, Math.abs(before[k].arr[m] - after[k].arr[m]));
    }
  }
  assert.equal(maxDiff, 0, `暂停期间姿态发生漂移 maxDiff=${maxDiff}`);
  console.log('PASS 暂停推进 30 帧后全部可见变换矩阵零漂移 (maxDiff=0)');
}

console.log('\n=== 6. 启停步态、防鞋底漂移与转身平滑测试 ===');
{
  const root = new T.Group();
  const crowd = createCrowd(root);
  const t = new Tribe(763);
  t.people.length = 1;
  const p = t.people[0];
  p.x = -0.12; p.y = 0.25; p.job = 0; p.defending = false; p.carry = false; p.walk = true; p.ang = 0; p.home = 0;
  t.time = 1.0;

  const extractFootY = () => {
    const feetMesh = root.children[0];
    assert.ok(feetMesh.visible && feetMesh.count === 2, '近景角色应有左右双足实例');
    const m = new T.Matrix4(), pos = new T.Vector3();
    const ys = [];
    for (let k = 0; k < 2; k++) {
      m.fromArray(feetMesh.instanceMatrix.array, k * 16);
      pos.setFromMatrixPosition(m);
      ys.push(pos.length() - 1.0106);
    }
    return ys;
  };
  const extractYaw = () => {
    const bodyMesh = root.children.find(c => c.isInstancedMesh && c.visible && triCount(c) > 500);
    const m = new T.Matrix4().fromArray(bodyMesh.instanceMatrix.array, 0);
    const e = new T.Vector3().set(m.elements[8], m.elements[9], m.elements[10]).normalize();
    return e;
  };

  crowd.project(t, 640, 360, 1200);
  crowd.draw(t, new Set([0]), null, 1000, 0.016);
  const fwd0 = extractYaw();

  // 向前行走 15 帧，检查至少一只脚紧贴支撑地面（鞋底不离地漂浮）
  let minGround = Infinity, maxLift = 0;
  for (let f = 1; f <= 15; f++) {
    t.time += 1 / 30;
    p.y -= 0.006; // 稳定向北行进
    crowd.project(t, 640, 360, 1200);
    crowd.draw(t, new Set([0]), null, 1000 + f * 33, 1 / 30);
    const ys = extractFootY();
    minGround = Math.min(minGround, ...ys);
    maxLift = Math.max(maxLift, ...ys);
    // 任意时刻应至少有一只支撑脚贴近地面
    assert.ok(Math.min(...ys) < 0.0005, `步态双脚同时悬空: ${ys}`);
  }
  assert.ok(minGround >= -0.0005, `脚底穿模低于地面: ${minGround}`);
  assert.ok(maxLift > 0.001, `行走时抬腿幅度过小: ${maxLift}`);

  // 突发 180° 反向：第一帧不应瞬间掉头瞬移
  p.ang = Math.PI;
  const fwdBeforeTurn = extractYaw();
  t.time += 1 / 30;
  p.y += 0.006;
  crowd.project(t, 640, 360, 1200);
  crowd.draw(t, new Set([0]), null, 2000, 1 / 30);
  const fwdOneFrame = extractYaw();
  const oneFrameDot = fwdBeforeTurn.dot(fwdOneFrame);
  assert.ok(oneFrameDot > 0.5, `转身单帧瞬移过大: dot=${oneFrameDot}`);

  // 继续行进多帧应平滑完成转向
  for (let f = 0; f < 25; f++) {
    t.time += 1 / 30;
    p.y += 0.006;
    crowd.project(t, 640, 360, 1200);
    crowd.draw(t, new Set([0]), null, 2033 + f * 33, 1 / 30);
  }
  const fwdAfterTurn = extractYaw();
  assert.ok(fwdAfterTurn.dot(fwdBeforeTurn) < -0.5, `多帧后未能平滑完成反向转向: dot=${fwdAfterTurn.dot(fwdBeforeTurn)}`);

  // 停止行走后平稳收脚回到贴地双足站姿
  p.walk = false;
  for (let f = 0; f < 30; f++) {
    t.time += 1 / 30;
    crowd.project(t, 640, 360, 1200);
    crowd.draw(t, new Set([0]), null, 3000 + f * 33, 1 / 30);
  }
  const stopYs = extractFootY();
  assert.ok(Math.max(...stopYs) < 0.0005, `停步后未平稳落脚: ${stopYs}`);
  console.log(`PASS 步态贴地 (min=${minGround.toExponential(2)}, maxLift=${maxLift.toFixed(4)})、单帧转身 dot=${oneFrameDot.toFixed(3)}、停步收脚正常`);
}

console.log('\nPASS crowd.js 全部优化与一致性校验通过');
