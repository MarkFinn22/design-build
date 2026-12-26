import assert from 'node:assert/strict';
import { test } from 'node:test';
import { METHODS, OPENINGS, ROOFS, ITEMS, MATERIALS, FORMS } from '../src/core/catalogue.js';
import * as B from '../src/core/building.js';
import { construct, roofProfile } from '../src/core/construct.js';
import { estimate, inspect } from '../src/core/estimate.js';
import { hasShape } from '../src/core/furniture.js';
import { Kit, panels } from '../src/core/kit.js';
import { cleanPlot, describePlot, heightAt, riverZ, scatter, WATER_LEVEL } from '../src/core/plot.js';
import { detectRooms } from '../src/core/rooms.js';
import { sampleRanch } from '../src/core/sample.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const T = 'timber_frame';
const volume = p => p.s[0] * p.s[1] * p.s[2] * (p.shape === 'wedge' ? .5 : 1);
const inside = (p, q) => {   // is point q inside part p
  const d = q.map((v, i) => v - p.c[i]), l = [p.ax, p.ay, p.az].map(a => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]);
  if (l.some((v, i) => Math.abs(v) > p.s[i] / 2 + 1e-6)) return false;
  return p.shape !== 'wedge' || l[0] / p.s[0] + l[1] / p.s[1] <= 1e-6;
};
const house = (method = T) => {
  const b = B.newBuilding();
  B.addRoom(b, 0, [0, 0], [6, 4], method, null, 'Hall');
  B.addRoom(b, 0, [6, 0], [10, 4], method, null, 'Den');
  return b;
};

test('plot descriptions are understood', () => {
  const wy = describePlot('a ranch in Wyoming with a river running by');
  assert.equal(wy.biome, 'prairie'); assert.ok(wy.river && wy.fences && wy.mountains > .5);
  const f = describePlot('Block near a forest'); assert.ok(f.forest >= .7 && !f.river);
  const s = describePlot('beach house at sunset, no trees'); assert.ok(s.ocean && s.hour > 18 && s.forest < .3);
  const n = describePlot('open desert away from the river'); assert.equal(n.biome, 'desert'); assert.equal(n.river, false);
  assert.deepEqual(describePlot('same words'), describePlot('same words'));
});

test('an untrusted plot is cleaned', () => {
  const p = cleanPlot({ biome: 'moon', forest: 9, river: 'yes', hour: -4, description: 'x'.repeat(900) });
  assert.equal(p.biome, 'temperate'); assert.equal(p.forest, 1); assert.equal(p.river, false); assert.equal(p.hour, 0); assert.equal(p.description.length, 500);
});

test('the plot is level and dry whatever is described', () => {
  for (const d of ['river', 'lake in a forest', 'ocean cliff', 'snowy alpine mountains with a stream', 'desert mesa']) {
    const p = describePlot(d);
    for (let x = -30; x <= 30; x += 5) for (let z = -30; z <= 30; z += 5) near(heightAt(p, x, z), 0);
    for (let x = -900; x < 900; x += 37) for (let z = -900; z < 900; z += 41) assert.ok(Number.isFinite(heightAt(p, x, z)));
  }
  const r = describePlot('river');
  for (let x = -200; x < 200; x += 10) assert.ok(heightAt(r, x, riverZ(r, x)) < WATER_LEVEL - .5, 'river bed is under water');
});

test('trees stay off the plot and out of the water', () => {
  const p = describePlot('forest with a river'), s = scatter(p, 800);
  assert.ok(s.filter(t => t.kind !== 'rock' && t.kind !== 'shrub').length > 500);
  for (const t of s) { assert.ok(Math.max(Math.abs(t.x), Math.abs(t.z)) > 30); assert.ok(t.y > WATER_LEVEL); }
});

test('rooms are found from walls, sharing the wall between them', () => {
  const b = house();
  assert.equal(b.walls.length, 7);
  const rooms = detectRooms(b, 0).sort((p, q) => q.area - p.area);
  assert.deepEqual(rooms.map(r => r.area), [24, 16]);
  assert.deepEqual(rooms.map(r => r.tag.name), ['Hall', 'Den']);
});

test('crossing walls, stubs, islands and slanted walls', () => {
  const b = B.newBuilding();
  B.addRoom(b, 0, [0, 0], [8, 8], T);
  B.addWall(b, 0, [4, 0], [4, 8], T); B.addWall(b, 0, [0, 4], [8, 4], T);
  assert.equal(detectRooms(b, 0).length, 4);
  B.addWall(b, 0, [1, 1], [2, 2], T);
  assert.equal(detectRooms(b, 0).length, 4, 'a wall that leads nowhere makes no room');
  const c = B.newBuilding();
  B.addRoom(c, 0, [0, 0], [10, 10], T); B.addRoom(c, 0, [4, 4], [6, 6], T);
  assert.deepEqual(detectRooms(c, 0).map(r => r.area).sort((x, y) => x - y), [4, 96]);
  const d = B.newBuilding();
  B.addWall(d, 0, [0, 0], [6, 0], T); B.addWall(d, 0, [6, 0], [3, 5], T); B.addWall(d, 0, [3, 5], [0, 0], T);
  near(detectRooms(d, 0)[0].area, 15);
});

test('panels leave exactly the openings out', () => {
  const p = panels(0, 10, 0, 3, [[1, 2, 1, 2], [4, 5, 0, 2], [4.5, 6, 2.2, 2.6]]);
  near(p.reduce((s, [a, b, c, d]) => s + (b - a) * (d - c), 0), 30 - 1 - 2 - .6);
});

test('a polygon is filled exactly, holes and slopes included', () => {
  const k = new Kit(), f = k.frame([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  const l = [[0, 0], [9, 0], [12, 5], [4, 9], [-3, 4]], hole = [[2, 2], [4, 2], [4, 4], [2, 4]];
  f.poly([l, hole], 0, 1, 'concrete', { course: .7 });
  const area = Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2) - 4;
  near(k.parts.reduce((s, p) => s + volume(p), 0), area, 1e-3);
  assert.ok(!k.parts.some(p => inside(p, [3, p.c[1], 3])));
});

test('openings must fit and may not overlap', () => {
  const b = house(), w = b.walls[0];
  const o = B.addOpening(b, w.id, 'window', 3);
  assert.ok(o); assert.equal(B.addOpening(b, w.id, 'window', 3.4), null);
  assert.equal(B.addOpening(b, w.id, 'window', 1, { height: 5 }), null);
  const edge = B.addOpening(b, w.id, 'door', 0);
  assert.ok(edge.at - edge.width / 2 > .1);
});

test('nothing blocks an opening in any building method', () => {
  for (const m of Object.keys(METHODS)) {
    const b = house(m), w = b.walls[0], o = B.addOpening(b, w.id, 'opening', 3);
    const u = [(w.b[0] - w.a[0]) / 6, (w.b[1] - w.a[1]) / 6], mid = [w.a[0] + u[0] * o.at, 1.3, w.a[1] + u[1] * o.at];
    const hits = construct(b).parts.filter(p => p.cls === 'wall' && inside(p, mid));
    assert.deepEqual(hits.map(p => p.mat), [], m);
    const solid = [w.a[0] + u[0] * 1, 1.3, w.a[1] + u[1] * 1];
    assert.ok(construct(b).parts.some(p => p.until === Infinity && inside(p, solid)), m + ' wall is solid when finished');
  }
});

test('outside corners are closed and inside faces do not poke through', () => {
  const b = house(), m = METHODS[T], parts = construct(b).parts.filter(p => p.facing === undefined && p.cls === 'wall' && p.until === Infinity);
  const d = m.structure / 2 + m.outer - .01;
  for (const [x, z] of [[-d, -d], [10 + d, -d], [10 + d, 4 + d], [-d, 4 + d]]) assert.ok(parts.some(p => inside(p, [x, 1, z])), `corner ${x},${z}`);
  assert.ok(!parts.some(p => inside(p, [3, 1, 2])));
  const plaster = parts.filter(p => p.mat === 'plaster_white');
  for (const p of plaster) assert.ok(!inside(p, [-d, 1, 2]) && !inside(p, [3, 1, -d]));
});

test('the build goes up in order and temporary work comes down', () => {
  const b = sampleRanch(), { parts } = construct(b);
  assert.ok(parts.length > 1500 && parts.length < 14000, `${parts.length} parts`);
  for (const p of parts) {
    assert.ok(p.from >= p.stage && p.from < p.stage + 1); assert.ok(p.until > p.from, `${p.cls} ${p.mat} ${p.from} ${p.until}`);
    assert.ok(MATERIALS[p.mat], p.mat); for (const v of [...p.c, ...p.s]) assert.ok(Number.isFinite(v));
    for (const a of [p.ax, p.ay, p.az]) near(Math.hypot(...a), 1, 1e-6);
    near(p.ax[1] * p.ay[2] - p.ax[2] * p.ay[1], p.az[0], 1e-6);
  }
  assert.ok(!parts.some(p => p.cls === 'scaffold' && p.until > 12));
  assert.equal(parts.filter(p => p.from < 0).length, 0);
});

test('a hip roof has no gaps when seen from above', () => {
  for (const kind of ['hip', 'gable', 'shed', 'flat', 'gambrel']) {
    const b = house(); B.autoRoof(b, kind, 'slate');
    const cover = construct(b).parts.filter(p => p.mat === 'slate' && p.cls === 'roof');
    for (let x = .13; x < 10; x += .57) for (let z = .11; z < 4; z += .43) {
      const hit = cover.some(p => { for (let y = 2.5; y < 9; y += .03) if (inside(p, [x, y, z])) return true; return false; });
      assert.ok(hit, `${kind} roof open at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});

test('an L-shaped house gets a wing roof that runs into the main one', () => {
  const b = B.newBuilding(); B.addRoom(b, 0, [0, 0], [12, 6], T); B.addRoom(b, 0, [0, 6], [5, 10], T);
  B.autoRoof(b, 'gable', 'slate');
  assert.equal(b.roofs.length, 2);
  const [main, wing] = b.roofs; assert.ok(main.alongX && !wing.alongX); assert.equal(wing.min[1], 3); assert.equal(wing.endA, false);
  assert.ok(Math.max(...roofProfile(main).map(p => p[1])) > 2);
});

test('upper storeys roof only what is exposed', () => {
  const b = house(); B.addRoom(b, 1, [0, 0], [6, 4], T); B.autoRoof(b, 'gable', 'slate');
  assert.deepEqual(b.roofs.map(r => [r.level, r.min[0], r.max[0]]).sort(), [[0, 6, 10], [1, 0, 6]]);
});

test('footings, cost and programme follow the design', () => {
  const b = house(); assert.ok(inspect(b).some(f => f.serious && /footing/.test(f.text)));
  for (const k of ['strip', 'pad', 'pile', 'raft']) { B.autoFootings(b, k); assert.ok(!inspect(b).some(f => /footing/.test(f.text)), k); }
  B.autoFootings(b, 'strip');
  const before = estimate(b); near(before.floorArea, 40);
  for (const w of b.walls) { w.method = 'stone'; }
  assert.ok(estimate(b).cost > before.cost && estimate(b).totalWeeks > before.totalWeeks);
  near(before.weeks.reduce((x, y) => x + y, 0), before.totalWeeks, 1e-9);
});

test('the inspector finds missing doors and floating walls', () => {
  const b = house(); assert.equal(inspect(b).filter(f => /no door/.test(f.text)).length, 2);
  B.addRoom(b, 1, [2, 0], [14, 4], T); assert.ok(inspect(b).some(f => /nothing under/.test(f.text)));
});

test('the opening scene passes its own inspection', () => assert.deepEqual(inspect(sampleRanch()), []));

test('stairs open the floor above them', () => {
  const b = house(); B.addRoom(b, 1, [0, 0], [6, 4], T); const s = B.addStair(b, 0, [.8, 2], 0); assert.ok(s);
  const parts = construct(b).parts.filter(p => p.cls === 'floor' && p.level === 1), y = B.levelBase(b, 1) - .01;
  assert.ok(!parts.some(p => inside(p, [4, y, 2]))); assert.ok(parts.some(p => inside(p, [4, y, .6])));
});

test('moving a wall takes its neighbours with it', () => {
  const b = house(), w = b.walls.find(x => x.a[0] === 10 && x.b[0] === 10);
  assert.ok(B.moveWall(b, w.id, 2, 0));
  near(detectRooms(b, 0).reduce((s, r) => s + r.area, 0), 48);
});

test('saving round-trips and bad saves are survivable', () => {
  const b = sampleRanch(); assert.deepEqual(B.load(B.save(b)), b);
  assert.throws(() => B.load('nope')); assert.throws(() => B.load('{}'));
  const bad = JSON.parse(B.save(b)); bad.walls.push({ id: 9999, method: 'cheese' }, null, { id: bad.walls[0].id }); bad.items[0].kind = 'constructor';
  const back = B.load(JSON.stringify(bad)); assert.equal(back.walls.length, b.walls.length); assert.equal(back.items.length, b.items.length - 1);
});

test('undo and redo', () => {
  const h = new B.History(); let b = house(); h.push(b); B.addWall(b, 0, [2, 0], [2, 4], T);
  b = h.undo(b); assert.equal(b.walls.length, 7); b = h.redo(b); assert.equal(b.walls.length, 8); assert.equal(h.redo(b), null);
});

test('everything in the catalogue can be built', () => {
  for (const [k, i] of Object.entries(ITEMS)) assert.ok(i.flora || hasShape(k), k);
  const b = B.newBuilding();
  Object.keys(ITEMS).forEach((k, i) => assert.ok(B.addItem(b, 0, k, [-28 + i * 1.6, 0])));
  Object.keys(FORMS).forEach((k, i) => assert.ok(B.addForm(b, k, [i * 3, 10], 0, [2, 2, 2], 'concrete')));
  const ids = new Set(construct(b).parts.map(p => p.el));
  for (const i of b.items) if (!ITEMS[i.kind].flora) assert.ok(ids.has(i.id), i.kind);
  for (const k of Object.keys(OPENINGS)) { const c = house(); assert.ok(B.addOpening(c, c.walls[0].id, k, 3), k); assert.ok(construct(c).parts.some(p => p.el === c.openings[0].id), k); }
  assert.ok(Object.keys(ROOFS).length === 5);
});
