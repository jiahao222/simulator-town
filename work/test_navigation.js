import assert from 'node:assert/strict';
import { Tribe, maxPop } from './sim.js';
import { createStudy } from './study.js';
import { setupTrial } from './trial.js';
import {
  OBSTACLES,
  inland,
  isOpenSpot,
  insideObstacle,
  segmentHitsObstacle,
  safeDelivery,
  safeSpawn,
  getNavStats,
} from './navigation.js';

const DT = 1 / 30;
const SEEDS = [763, 101, 404, 2025];

function fmtPct(hit, total) {
  return total ? `${((100 * hit) / total).toFixed(4)}%` : '0.0000%';
}

function measureRun(t, frames, onTick) {
  let steps = 0;
  let coreCross = 0;
  let fullCross = 0;
  let carrySteps = 0;
  let carryCoreCross = 0;
  let carryFullCross = 0;
  let carryCompleted = 0;
  let outOfShore = 0;
  let nonFinite = 0;
  let carryIdleGlitch = 0;
  const byObs = {};

  for (let n = 0; n < frames; n++) {
    const prev = t.people.map(p => [p.x, p.y, p.carry]);
    t.tick(DT);
    if (onTick) onTick(t, n);

    for (const p of t.people) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        nonFinite++;
        continue;
      }
      if (!inland(p.x, p.y, 0)) outOfShore++;
      if (p.carry && !p.walk) carryIdleGlitch++;

      if (p.i >= prev.length) continue;
      const [ax, ay, wasCarry] = prev[p.i];
      if (wasCarry && !p.carry) carryCompleted++;

      const moved = Math.hypot(p.x - ax, p.y - ay);
      if (moved < 1e-9) continue;

      steps++;
      const isCarry = wasCarry || p.carry;
      if (isCarry) carrySteps++;

      let hitCore = false;
      let hitFull = false;
      for (const o of OBSTACLES) {
        if (segmentHitsObstacle(ax, ay, p.x, p.y, 'coreR', 0)) {
          // 仅统计实际相交的障碍
          const dx = p.x - ax;
          const dy = p.y - ay;
          const l2 = dx * dx + dy * dy;
          let u = l2 > 0 ? ((o.x - ax) * dx + (o.y - ay) * dy) / l2 : 0;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const px = ax + dx * u - o.x;
          const py = ay + dy * u - o.y;
          if (px * px + py * py < o.coreR * o.coreR) {
            hitCore = true;
            byObs[o.id] = (byObs[o.id] || 0) + 1;
          }
        }
        const dx = p.x - ax;
        const dy = p.y - ay;
        const l2 = dx * dx + dy * dy;
        let u = l2 > 0 ? ((o.x - ax) * dx + (o.y - ay) * dy) / l2 : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = ax + dx * u - o.x;
        const py = ay + dy * u - o.y;
        if (px * px + py * py < o.r * o.r) hitFull = true;
      }

      if (hitCore) {
        coreCross++;
        if (isCarry) carryCoreCross++;
      }
      if (hitFull) {
        fullCross++;
        if (isCarry) carryFullCross++;
      }
    }
  }

  return {
    steps,
    coreCross,
    fullCross,
    carrySteps,
    carryCoreCross,
    carryFullCross,
    carryCompleted,
    outOfShore,
    nonFinite,
    carryIdleGlitch,
    byObs,
  };
}

function arrivalCount(t, tol = .035) {
  let ok = 0;
  let maxDist = 0;
  for (const p of t.people) {
    const d = t.dest(p);
    const dist = Math.hypot(p.x - d[0], p.y - d[1]);
    if (dist > maxDist) maxDist = dist;
    const limit = p.job === 4 || p.carry ? .015 : tol;
    if (dist <= limit) ok++;
  }
  return { ok, total: t.count, maxDist };
}

console.log('NAV STATS:', getNavStats());

// 1) 出生点与投递点安全性校验（多种子 + 满员 480 人）
for (const seed of SEEDS) {
  const t = new Tribe(seed);
  const initialCount = t.count;
  const added = t.add(maxPop - t.count);
  assert.equal(t.count, maxPop);
  let badInitial = 0;
  let badSpawn = 0;
  let badDelivery = 0;
  for (const p of t.people) {
    if (p.i < initialCount) {
      if (!inland(p.x, p.y, .014) || insideObstacle(p.x, p.y, 'coreR', .002)) badInitial++;
      if (!isOpenSpot(p.station[0], p.station[1], .019, 0)) badInitial++;
    } else if (!isOpenSpot(p.x, p.y, .019, .001)) {
      badSpawn++;
    }
    const dlv = safeDelivery(p);
    if (!isOpenSpot(dlv[0], dlv[1], .019, .005)) badDelivery++;
    if (Math.hypot(dlv[0] - p.x, dlv[1] - p.y) < .02) badDelivery++;
  }
  assert.equal(badInitial, 0, `seed ${seed} 存在 ${badInitial} 个非法初始位置`);
  assert.equal(badSpawn, 0, `seed ${seed} 存在 ${badSpawn} 个非法新增出生点（新增 ${added}）`);
  assert.equal(badDelivery, 0, `seed ${seed} 存在 ${badDelivery} 个非法投递点`);
}
// 极端输入：直接落在神殿、篝火、建筑中心及海面
for (const [x, y] of [[-.12, .19], [-.14, .42], [-.15, .55], [-.32, .45], [-.34, .57], [.30, .36], [.99, -.5], [NaN, NaN]]) {
  const [sx, sy] = safeSpawn(x, y, 7);
  assert.ok(isOpenSpot(sx, sy, .019, .001), `safeSpawn(${x},${y}) -> (${sx},${sy}) 仍不合法`);
}
console.log('PASS spawn & delivery safety across seeds and extreme inputs');

// 2) 多种子自主生活与携物搬运压测（60 秒 = 1800 帧）
let totalCarryDone = 0;
for (const seed of SEEDS) {
  const t = new Tribe(seed);
  const res = measureRun(t, 1800, tr => {
    if (tr.pending) tr.answer(true);
  });
  totalCarryDone += res.carryCompleted;
  console.log(
    `AUTONOMOUS seed=${seed}: steps=${res.steps} core=${res.coreCross} (${fmtPct(res.coreCross, res.steps)}) ` +
    `full=${res.fullCross} (${fmtPct(res.fullCross, res.steps)}) carryCore=${res.carryCoreCross}/${res.carrySteps} ` +
    `(${fmtPct(res.carryCoreCross, res.carrySteps)}) deliveries=${res.carryCompleted} glitch=${res.carryIdleGlitch}`
  );
  assert.equal(res.nonFinite, 0);
  assert.equal(res.outOfShore, 0);
  assert.equal(res.coreCross, 0, `seed ${seed} 出现核心穿越: ${JSON.stringify(res.byObs)}`);
  assert.equal(res.carryCoreCross, 0);
  assert.equal(res.carryIdleGlitch, 0);
  assert.ok(res.carryCompleted > 0, `seed ${seed} 应完成至少一次搬运`);
}
assert.ok(totalCarryDone >= 100);
console.log('PASS multi-seed autonomous navigation & carrying', { totalCarryDone });

// 3) 480 人跨岛调岗、携物与集结阵列压测
const marchRoutes = [
  { name: '480 job0->job2 (西田->工坊)', from: 0, to: 2, spot: null, frames: 450, expectAllAtSameJob: true },
  { name: '480 job1->job3 (北林->神殿并触发献礼释放)', from: 1, to: 3, spot: null, frames: 540, expectAllAtSameJob: false },
  { name: '480 job3->job0 (神殿->西田)', from: 3, to: 0, spot: null, frames: 450, expectAllAtSameJob: true },
  { name: '480 rally->神殿中心', from: 1, to: 4, spot: [-.12, .19], frames: 450, expectAllAtSameJob: true },
  { name: '480 rally->篝火中心', from: 0, to: 4, spot: [-.14, .42], frames: 450, expectAllAtSameJob: true },
  { name: '480 rally->岸外夹紧[.99,-.33]', from: 3, to: 4, spot: [.99, -.33], frames: 480, expectAllAtSameJob: true },
];

for (const cfg of marchRoutes) {
  const t = new Tribe(763);
  t.add(maxPop - t.count);
  const all = new Set(t.people.map(p => p.i));
  t.direct(all, cfg.from);
  t.tick(12);
  if (t.pending && cfg.to === 3) t.answer(true);
  if (cfg.to === 3) t.ritual = 0;

  const t0 = Date.now();
  t.direct(all, cfg.to, cfg.spot);
  // 验证 480 个目标点唯一且在岛内且不在核心内
  const dests = t.people.map(p => t.dest(p));
  assert.equal(new Set(dests.map(v => v.join(','))).size, maxPop);
  assert.ok(dests.every(([x, y]) => inland(x, y, 0) && !insideObstacle(x, y, 'coreR', 0)));

  const res = measureRun(t, cfg.frames);
  const arr = arrivalCount(t);
  const ms = Date.now() - t0;

  console.log(
    `MARCH ${cfg.name}: core=${res.coreCross}/${res.steps} (${fmtPct(res.coreCross, res.steps)}) ` +
    `full=${res.fullCross}/${res.steps} (${fmtPct(res.fullCross, res.steps)}) ` +
    `arrived=${arr.ok}/${arr.total} (${fmtPct(arr.ok, arr.total)}) maxDist=${arr.maxDist.toFixed(4)} ${ms}ms`
  );
  assert.equal(res.nonFinite, 0);
  assert.equal(res.outOfShore, 0);
  assert.equal(res.coreCross, 0, `${cfg.name} 核心穿越: ${JSON.stringify(res.byObs)}`);
  if (cfg.expectAllAtSameJob) {
    assert.equal(arr.ok, maxPop, `${cfg.name} 未全员到达: ${arr.ok}/${maxPop} maxDist=${arr.maxDist.toFixed(4)}`);
  } else {
    assert.ok(t.pending, 'job1->job3 应顺利完成祭仪并生成献礼');
    assert.equal(t.workers[3], 0, '献礼完成后供奉岗位应释放');
    // 自主状态下居民会正常往返运粮/运木，验证无卡死且已开展运输
    assert.ok(arr.ok + res.carryCompleted > 0 && res.carryIdleGlitch === 0);
  }
}
console.log('PASS 480-resident cross-island marches & rally formations');

// 4) 强制出生在核心障碍内部时的脱困与零卡死验证
{
  const t = new Tribe(763);
  const traps = [[-.12, .19], [-.14, .42], [-.15, .55], [-.32, .45], [-.34, .57], [.30, .36]];
  t.people.forEach((p, idx) => {
    const trap = traps[idx % traps.length];
    p.x = trap[0];
    p.y = trap[1];
  });
  t.direct(new Set(t.people.map(p => p.i)), 2);
  // 首帧允许从陷阱向外脱离，后续帧必须严格零核心穿越
  t.tick(DT);
  const afterEscape = measureRun(t, 360);
  const arr = arrivalCount(t);
  console.log(
    `ESCAPE trapped->job2: core=${afterEscape.coreCross}/${afterEscape.steps} ` +
    `arrived=${arr.ok}/${arr.total} maxDist=${arr.maxDist.toFixed(4)}`
  );
  assert.equal(afterEscape.coreCross, 0);
  assert.equal(arr.ok, t.count);
}
console.log('PASS forced interior trap escape & arrival');

// 5) 动作连贯性检查：赶路/搬运/劳作/收工状态一致
{
  const t = new Tribe(763);
  const all = new Set(t.people.map(p => p.i));
  t.direct(all, 0);
  t.tick(6);
  const p = t.people[0];
  p.until = 0;
  p.nextTrip = t.time;
  p.food = 999;
  t.food = 999;
  t.tick(DT);
  assert.equal(p.carry, true);
  assert.equal(p.walk, true, '开始携物时应立即进入行走动作');
  let sawCarryWalk = false;
  let sawReturnWalk = false;
  for (let n = 0; n < 300; n++) {
    const prevCarry = p.carry;
    t.tick(DT);
    if (p.carry) {
      assert.equal(p.walk, true, '携物未抵达前不得切回原地站立');
      sawCarryWalk = true;
    } else if (prevCarry && !p.carry) {
      assert.equal(p.walk, true, '投递完成后返回工位应保持行走衔接');
      sawReturnWalk = true;
    }
  }
  assert.ok(sawCarryWalk && sawReturnWalk);
}
console.log('PASS carry/return/walk animation state continuity');

// 6) #trial 试炼全流程与确定性回放校验
{
  const t = new Tribe(763);
  const study = createStudy(t.seed);
  const u = setupTrial(t, study);
  assert.equal(t.rank, 4);
  assert.equal(t.accepted, 4);
  assert.equal(t.day, 9);
  assert.equal(u.name, '赤角兽王');
  assert.ok(study.replay(t).ok);

  const post = measureRun(t, 240, (tr, n) => {
    study.step(tr);
    if (n === 120 && tr.canCast(3)) {
      tr.miracle(3);
      study.record(tr, 'miracle', { id: 3 });
    }
  });
  console.log(`TRIAL post-setup 240f: core=${post.coreCross}/${post.steps} (${fmtPct(post.coreCross, post.steps)}) full=${post.fullCross}/${post.steps} (${fmtPct(post.fullCross, post.steps)})`);
  assert.equal(post.coreCross, 0);
  assert.ok(study.replay(t).ok);
}
console.log('PASS #trial 4 offerings, day 9 boss, zero core crossing & replay determinism');
