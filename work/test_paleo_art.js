import assert from 'node:assert/strict';
import * as T from 'three';
import {createCrowd} from './crowd.js';
import {land} from './land.js';
import {Tribe} from './sim.js';
import {FACTIONS, createFactions, CAMP_SITES} from './factions.js';
import {socialJobs, rates, dawnInfo, advanceDawn} from './society.js';

// Pure node smoke tests for Paleolithic / early-settlement rendering.
// Real calls to createCrowd/project/draw and land/update cover missing Paleo
// model parameters, all LOD tiers, dawn 0..3, level 1/2 restoration, and live
// three-faction switching. No browser or network required.

const clone = o => JSON.parse(JSON.stringify(o));
const seedForPlayer = id => {
  for (let seed = 1; seed < 600; seed++) if (createFactions(seed).player === id) return seed;
  throw new Error('no seed found for player ' + id);
};
const named = (root, name) => {
  const obj = root.getObjectByName(name);
  assert.ok(obj, `missing object: ${name}`);
  return obj;
};

// Locate the land-owned campfire group without touching production code: it is
// the only group carrying a batch mesh plus the soft alpha-shadow shader.
function campfireGroups(root) {
  return root.children.filter(o => o.isGroup && o.children.some(c =>
    c.isMesh && c.children.some(sh =>
      sh.isMesh && sh.material?.isShaderMaterial &&
      typeof sh.material.fragmentShader === 'string' &&
      sh.material.fragmentShader.includes('a*.70'))));
}

function assertFiniteGeometry(root) {
  const seen = new Set();
  for (const c of root.children) {
    if (!c.isInstancedMesh || !c.visible || c.count === 0) continue;
    const g = c.geometry;
    if (!g || seen.has(g)) continue;
    seen.add(g);
    const pos = g.attributes?.position;
    assert.ok(pos && pos.count > 0, 'instanced geometry has empty position attribute');
    for (let k = 0; k < pos.array.length; k++) {
      assert.ok(Number.isFinite(pos.array[k]), `non-finite vertex in ${c.name || 'instanced mesh'}`);
    }
    const col = g.attributes?.color;
    if (col) for (let k = 0; k < col.array.length; k++) {
      assert.ok(Number.isFinite(col.array[k]), `non-finite vertex color in ${c.name || 'instanced mesh'}`);
    }
  }
}

function assertCrowdInstances(root, label) {
  let active = 0;
  for (const c of root.children) {
    if (!c.isInstancedMesh) continue;
    assert.ok(c.count >= 0 && c.count <= c.instanceMatrix.count,
      `${label}: instance count out of bounds ${c.count}/${c.instanceMatrix.count}`);
    if (!c.visible || c.count === 0) continue;
    active++;
    const arr = c.instanceMatrix.array;
    for (let k = 0; k < c.count * 16; k++) {
      assert.ok(Number.isFinite(arr[k]), `${label}: non-finite instance matrix at ${k}`);
    }
    if (c.instanceColor) {
      const ca = c.instanceColor.array;
      for (let k = 0; k < c.count * 3; k++) {
        assert.ok(Number.isFinite(ca[k]), `${label}: non-finite instance color at ${k}`);
      }
    }
  }
  assert.ok(active > 0, `${label}: no visible instanced meshes`);
}

// Minimal canvas stub so land's procedural atlas textures can be built in pure
// node. Only no-op drawing calls are needed for geometry/visibility smoke tests.
function installCanvasStub() {
  if (typeof globalThis.document !== 'undefined') return;
  const gradient = () => ({addColorStop() {}});
  const makeContext = canvas => {
    const base = {canvas};
    return new Proxy(base, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === 'createRadialGradient' || key === 'createLinearGradient') return gradient;
        if (key === 'createPattern') return () => ({setTransform() {}, source: null});
        if (key === 'createImageData' || key === 'getImageData') return (x, y, w, h) => {
          const width = Math.max(0, Math.round(key === 'getImageData' ? w : x));
          const height = Math.max(0, Math.round(key === 'getImageData' ? h : y));
          return {width, height, data: new Uint8ClampedArray(width * height * 4)};
        };
        if (key === 'measureText') return () => ({width: 0});
        return () => {};
      },
      set(target, key, value) { target[key] = value; return true; },
    });
  };
  globalThis.document = {
    createElement(tag) {
      if (String(tag).toLowerCase() !== 'canvas') return {style: {}, dataset: {}};
      const canvas = {width: 0, height: 0, style: {}, dataset: {}};
      canvas.getContext = () => (canvas._ctx || (canvas._ctx = makeContext(canvas)));
      return canvas;
    },
  };
}

function prepareWorkers(t, dawn, level) {
  for (const p of t.people) {
    if (t.society) p.clan = t.society.player;
    p.job = p.i % 5;
    p.walk = p.i % 2 === 1;
    p.carry = p.i % 3 === 0;
    p.defending = p.i === 0; // exercises guard/tool branches without changing job buckets
    p.stagger = p.i === 1 ? 0.2 : 0;
    p.actionT = (p.i * 0.17) % 1;
    p.until = t.time;
  }
}

// ---------------------------------------------------------------------------
// 1. Fixed factions, single-clan origins, divine traits, jobs, and campfire dawn
// ---------------------------------------------------------------------------
console.log('=== 1. factions / paleolithic state / traits / jobs / dawn ===');
{
  assert.deepEqual(clone(FACTIONS), [
    {name: '霜湾部族', god: '涅拉', color: '#68ced7', totem: '双浪', trait: '粮产+18%'},
    {name: '白鹿部族', god: '赫恩', color: '#a3ca79', totem: '鹿角', trait: '木产+20%'},
    {name: '灰烬部族', god: '布兰', color: '#ef9862', totem: '焰纹', trait: '营建+16%'},
  ]);
  assert.deepEqual(clone(CAMP_SITES), [[-.92, .18], [.69, .272]]);
}

const traitKeys = ['grain', 'wood', 'craft'];
const traitMults = [1.18, 1.2, 1.16];
for (let id = 0; id < 3; id++) {
  const t = new Tribe(seedForPlayer(id), 'origins');
  const s = t.society;
  assert.equal(s.player, id);
  assert.equal(t.count, 8, 'player starts with exactly eight people');
  assert.equal(t.level, 0);
  assert.equal(t.stageName, '旧石器时代');
  assert.equal(s.housing, 0, 'no housing at dawn 0');
  assert.equal(s.dawn, 0);
  assert.ok(t.people.every(p => p.clan === s.player), 'only player clan lives in t.people');
  assert.equal(s.rivals.length, 2);
  assert.deepEqual(s.rivals.map(r => r.id).sort((a, b) => a - b), [0, 1, 2].filter(x => x !== id));
  assert.deepEqual(s.rivals.map(r => [r.x, r.y]), CAMP_SITES);
  for (const r of s.rivals) {
    assert.ok(Number.isInteger(r.id) && r.id !== id);
    assert.equal(typeof r.action, 'string');
    assert.equal(typeof r.raidReady, 'boolean');
  }

  // Faction talent applies to exactly its own production line.
  const r = rates(t);
  for (let k = 0; k < 3; k++) {
    const want = k === id ? traitMults[id] : 1;
    assert.ok(Math.abs(r[traitKeys[k]] - want) < 1e-9,
      `faction ${id}: ${traitKeys[k]} rate ${r[traitKeys[k]]} != ${want}`);
  }

  // Job names track dawn and era, including level 1/2 restoration.
  assert.deepEqual(t.jobNames, socialJobs(0, 0));
  assert.equal(t.jobNames[2], '取火');
  assert.deepEqual(socialJobs(0, 1), ['采果', '拾枝', '搭窝', '祭火', '集结']);
  assert.deepEqual(socialJobs(0, 2), ['采果', '拾枝', '打石', '祭火', '集结']);
  assert.deepEqual(socialJobs(1, 3), ['试种', '伐木', '筑屋', '祭祖', '集结']);
  assert.deepEqual(socialJobs(2, 3), ['农耕', '伐木', '营建', '供奉', '集结']);
  assert.deepEqual(t.jobNames, ['采果', '拾枝', '取火', '祭火', '集结']);

  // Campfire dawn progression: 0 camp -> 1 fire -> 2 shelter -> 3 clan around fire.
  assert.equal(dawnInfo(t).title, '钻木取火');
  t.build = 8;
  advanceDawn(t);
  assert.equal(s.dawn, 1);
  assert.equal(dawnInfo(t).title, '搭起第一处避风窝');
  t.build = 24;
  advanceDawn(t);
  assert.equal(s.dawn, 2);
  assert.ok(s.housing >= 0);
  t.build = 40;
  advanceDawn(t);
  assert.equal(s.dawn, 3);
  assert.equal(dawnInfo(t), null);
  assert.deepEqual(t.jobNames, socialJobs(0, 3));
  assert.ok(t.jobNames.every(name => typeof name === 'string' && name.length > 0));
}
console.log('PASS factions/traits/jobs/dawn state');

// ---------------------------------------------------------------------------
// 2. Land composition: wild camp, campfire, shelter, origin camps, three-way switch
// ---------------------------------------------------------------------------
console.log('=== 2. land / wild camp / campfire / new camps / three-way switching ===');
{
  installCanvasStub();
  const root = new T.Group();
  const updateLand = land(root, {}, true);
  assert.equal(typeof updateLand, 'function');
  assert.equal(named(root, 'wildCampLit').visible, false);
  assert.equal(named(root, 'originCamp1').visible, false);
  const fires = campfireGroups(root);
  assert.ok(fires.length > 0, 'campfire group should be discoverable in land root');

  for (let id = 0; id < 3; id++) {
    const t = new Tribe(seedForPlayer(id), 'origins');
    const s = t.society;
    assert.equal(s.player, id);
    for (const r of s.rivals) r.level = 0;
    const rivals = s.rivals;

    for (let dawn = 0; dawn < 4; dawn++) {
      s.dawn = dawn;
      t.build = [0, 16, 24, 40][dawn];
      const time = 1 + id * 0.3 + dawn * 0.07;
      updateLand(time, 0, null, t);

      assert.equal(named(root, 'wildCampLit').visible, true, 'wild camp visible at level 0');
      assert.equal(named(root, 'wildCampDark').visible, true);
      for (let f = 0; f < 3; f++) {
        assert.equal(named(root, 'wildCampArt' + f).visible, f === id, 'only player rock art visible');
        const rivalGroup = named(root, 'rivalWildCamp' + f);
        const isRival = rivals.some(r => r.id === f && r.level === 0);
        assert.equal(rivalGroup.visible, isRival, `rival wild camp visibility id=${f}`);
        if (isRival) {
          assert.ok(Number.isFinite(rivalGroup.position.x) && Number.isFinite(rivalGroup.position.y) && Number.isFinite(rivalGroup.position.z));
          assert.ok(rivalGroup.position.length() > 0.8 && rivalGroup.position.length() < 1.3);
        }
        const clanGroup = named(root, 'enemyClan' + f);
        assert.equal(clanGroup.visible, f !== id, 'enemy clan art belongs only to rivals');
      }
      // Shelter construction may start at dawn 1 (partial drawRange) and is
      // certainly present after dawn 2; campfire exists from dawn 1 onward.
      const shelter = named(root, 'wildCampShelter');
      if (dawn === 0) assert.equal(shelter.visible, false, 'shelter hidden at dawn 0');
      else if (dawn >= 2) assert.equal(shelter.visible, true, `shelter visible at dawn ${dawn}`);
      if (dawn > 0) {
        const {drawRange, attributes} = shelter.geometry;
        const total = attributes.position.count;
        assert.ok(total > 0 && shelter.visible);
        assert.equal(drawRange.start, 0);
        assert.equal(drawRange.count, dawn === 1 ? Math.floor(total / 6) * 3 : total,
          'a half-built shelter shows only half the triangles, a finished one shows all');
      }
      if (dawn === 0) assert.ok(fires.every(g => !g.visible), 'no open fire at dawn 0');
      else assert.ok(fires.some(g => g.visible), `campfire visible at dawn ${dawn}`);
      assert.equal(named(root, 'originCamp1').visible, false);
      assert.equal(named(root, 'originCamp2').visible, false);
      assert.equal(named(root, 'playerClanEmblem').visible, false, 'no clan emblem in Paleolithic');
    }

    // Level 1 and 2 restore the original settled-clan / farming camp art.
    for (const level of [1, 2]) {
      t.level = level;
      s.dawn = 3;
      rivals[0].level = level;
      rivals[1].level = level === 1 ? 0 : 2;
      updateLand(2 + id * 0.4 + level * 0.2, level, null, t);

      assert.equal(named(root, 'wildCampLit').visible, false, 'wild camp hidden from level 1 up');
      assert.equal(named(root, 'wildCampDark').visible, false);
      assert.equal(named(root, 'wildCampShelter').visible, false);
      assert.ok(fires.some(g => g.visible), 'campfire visible at settled levels');
      assert.equal(named(root, 'originCamp1').visible, level === 1);
      assert.equal(named(root, 'originCamp2').visible, level === 2);
      assert.equal(named(root, 'playerClanEmblem').visible, true);
      for (let f = 0; f < 3; f++) {
        assert.equal(named(root, 'playerEmblem' + f).visible, f === id);
        assert.equal(named(root, 'wildCampArt' + f).visible, false);
      }
      for (let f = 0; f < 3; f++) {
        const rivalGroup = named(root, 'rivalWildCamp' + f);
        const stillWild = rivals.some(r => r.id === f && r.level === 0);
        assert.equal(rivalGroup.visible, stillWild, 'wild rival camp only remains for a level-0 rival');
        const clanGroup = named(root, 'enemyClan' + f);
        assert.equal(clanGroup.visible, f !== id, 'three-way enemy clan visibility switch');
        if (f !== id) {
          assert.ok(campChildrenFinite(clanGroup), 'enemy camp transforms remain finite');
        }
      }
    }
  }

  // Legacy/demo saves without t.society keep original behavior and never crash.
  for (const level of [0, 1, 2]) {
    const legacy = new Tribe(763);
    legacy.level = level;
    updateLand(5 + level * 0.1, level, null, legacy);
    assert.equal(named(root, 'wildCampLit').visible, false);
    assert.equal(named(root, 'originCamp1').visible, false);
    assert.equal(named(root, 'originCamp2').visible, false);
    assert.equal(named(root, 'playerClanEmblem').visible, false);
    assert.ok(fires.some(g => g.visible), 'legacy campfire remains visible');
  }
}
function campChildrenFinite(group) {
  for (const c of group.children) {
    if (!Number.isFinite(c.position.x + c.position.y + c.position.z)) return false;
    if (!Number.isFinite(c.quaternion.x + c.quaternion.y + c.quaternion.z + c.quaternion.w)) return false;
    if (!Number.isFinite(c.scale.x + c.scale.y + c.scale.z)) return false;
    if (c.count !== undefined && (!Number.isInteger(c.count) || c.count < 0 || c.count > (c.instanceMatrix?.count ?? Infinity))) return false;
  }
  return true;
}
console.log('PASS land/wild camp/campfire/new camps/three-way switching');

// ---------------------------------------------------------------------------
// 3. Crowd Paleo models: every dawn, LOD tier, selected/hover, era restore, legacy
// ---------------------------------------------------------------------------
console.log('=== 3. createCrowd project/draw smoke across dawn, LOD and eras ===');
{
  const root = new T.Group();
  const crowd = createCrowd(root);
  assert.equal(typeof crowd.project, 'function');
  assert.equal(typeof crowd.projectXR, 'function');
  assert.equal(typeof crowd.draw, 'function');

  const pixels = [120, 550, 1250]; // far, mid, full detail on desktop (far survives hysteresis)
  const expectedTier = ['far', 'mid', 'full'];
  const seenTiers = new Set();
  let frames = 0;

  const drawState = (label, t, dawn, level) => {
    prepareWorkers(t, dawn, level);
    const order = t.people.map(p => p.i);
    const selected = new Set(order.slice(0, Math.min(2, order.length)));
    const hover = order[1] ?? order[0] ?? null;
    let clock = 1000 + frames * 33;
    for (let k = 0; k < pixels.length; k++) {
      const pts = crowd.project(t, 640, 360, pixels[k]);
      assert.ok(Array.isArray(pts), `${label}: project returns projection list`);
      for (const p of t.people) {
        const pt = pts[p.i];
        assert.ok(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z),
          `${label}: finite projection for person ${p.i}`);
      }
      crowd.draw(t, selected, hover, clock, 1 / 30);
      clock += 33;
      frames++;
      const stats = root.userData.crowdStats;
      assert.ok(stats, `${label}: crowdStats populated`);
      assert.equal(stats.total, t.people.length, `${label}: total population`);
      assert.ok(stats.visible > 0, `${label}: visible people`);
      assert.equal(stats.full + stats.mid + stats.far, stats.visible, `${label}: LOD partition sums`);
      assert.ok(stats[expectedTier[k]] > 0, `${label}: expected ${expectedTier[k]} LOD at pixel ${pixels[k]}`);
      seenTiers.add(expectedTier[k]);
      assertCrowdInstances(root, label);
    }
    // Selected-all plus hover at unobstructed close zoom covers selection cap paths.
    crowd.project(t, 640, 360, 1250);
    crowd.draw(t, new Set(order), order[0] ?? null, clock, 1 / 30);
    frames++;
    assertCrowdInstances(root, label + ' selected-all');
    assertFiniteGeometry(root);
  };

  // Fresh active and evolving tribes at each player faction.
  for (let id = 0; id < 3; id++) {
    const t = new Tribe(seedForPlayer(id), 'origins');
    for (let dawn = 0; dawn < 4; dawn++) {
      t.society.dawn = dawn;
      t.level = 0;
      drawState(`paleo player=${id} dawn=${dawn}`, t, dawn, 0);
    }
    // Restored early assets at level 1 (Neolithic) and level 2 (farming).
    for (const level of [1, 2]) {
      t.level = level;
      t.society.dawn = 3;
      drawState(`restore player=${id} level=${level}`, t, 3, level);
    }
  }

  // Walk frames and selection/tier state transitions on a single long-lived
  // Paleo tribe (dawn 3) and on a legacy no-society demo tribe.
  {
    const t = new Tribe(seedForPlayer(0), 'origins');
    t.society.dawn = 3;
    for (let f = 0; f < 6; f++) {
      t.time += 0.1;
      t.accepted = f === 3 ? t.accepted + 1 : t.accepted;
      for (const p of t.people) {
        p.x = p.x + 0.002;
        p.y = p.y + 0.001;
        p.walk = f % 2 === 0;
        p.carry = f >= 2;
      }
      drawState(`paleo motion frame=${f}`, t, 3, 0);
    }
    // One VR projection/draw smoke per tier for completeness.
    for (const detail of [1, 2]) {
      const eye = new T.Vector3(0, 0.42, 1.3);
      const ptrs = crowd.projectXR(t, eye, detail);
      assert.ok(Array.isArray(ptrs));
      crowd.draw(t, new Set([t.people[0].i]), null, 4000 + detail * 33, 1 / 30);
      assertCrowdInstances(root, `paleo XR detail=${detail}`);
    }
  }
  {
    const legacy = new Tribe(763);
    for (const level of [0, 1, 2]) {
      legacy.level = level;
      prepareWorkers(legacy, 3, level);
      for (const p of legacy.people) p.clan = undefined;
      const selected = new Set(legacy.people.slice(0, 3).map(p => p.i));
      for (const pixel of pixels) {
        const pts = crowd.project(legacy, 640, 360, pixel);
        assert.equal(pts.length, legacy.people.length);
        crowd.draw(legacy, selected, selected.values().next().value ?? null, 5000 + frames * 17, 1 / 30);
        frames++;
        assertCrowdInstances(root, `legacy level=${level} pixel=${pixel}`);
      }
      assertFiniteGeometry(root);
    }
  }

  for (const tier of expectedTier) {
    assert.ok(seenTiers.has(tier), `LOD tier ${tier} was not exercised`);
  }
  console.log(`PASS createCrowd project/draw: ${frames} frames, tiers=${[...seenTiers].join('/')}`);
}

console.log('ALL PALEO ART SMOKE TESTS PASSED');
