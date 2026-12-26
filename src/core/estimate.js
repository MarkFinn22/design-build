// Quantities, cost, programme and the site inspector. Figures are for play, not for a real budget.
import { FOOTINGS, ITEMS, MATERIALS, METHODS, OPENINGS, ST, STAGES } from './catalogue.js';
import { footprintRects, levelBase, MAX_LEVELS, wallLength } from './building.js';
import { roofProfile, stairHole, stairRect } from './construct.js';
import { dist2, pointInPolygon, projectToSegment } from './math.js';
import { detectRooms, inRoom } from './rooms.js';

export function estimate(b, crew = 4) {
  const lines = new Map();
  const put = (stage, what, qty, unit, cost, hours) => {
    if (!(qty > 0)) return;
    const k = stage + what, l = lines.get(k) || { stage, what, qty: 0, unit, cost: 0, hours: 0 };
    l.qty += qty; l.cost += cost; l.hours += hours;
    lines.set(k, l);
  };
  const area = (stage, id, qty) => put(stage, MATERIALS[id].name, qty, 'm²', qty * MATERIALS[id].cost, qty * MATERIALS[id].hours);
  let floorArea = 0;
  for (let level = 0; level < MAX_LEVELS; level++) {
    const rooms = detectRooms(b, level);
    for (const r of rooms) {
      floorArea += r.area;
      const wells = level ? b.stairs.filter(s => s.level === level - 1 && stairHole(b, s, r)).reduce((s, x) => { const q = stairRect(b, x); return s + (q.x1 - q.x0) * (q.z1 - q.z0) * .72; }, 0) : 0;
      if (level) put(ST.structure, 'Upper floor', r.area - wells, 'm²', (r.area - wells) * 95, (r.area - wells) * .9);
      else { put(ST.setout, 'Setting out', r.area, 'm²', r.area * 6, r.area * .08); put(ST.ground, 'Ground slab', r.area, 'm²', r.area * 118, r.area * .8); }
      area(ST.floors, r.tag?.floor || 'oak_floor', r.area - wells);
      if (!r.tag?.vaulted) put(ST.lining, 'Ceilings', r.area, 'm²', r.area * 42, r.area * .6);
    }
    for (const w of b.walls) {
      if (w.level !== level) continue;
      const m = METHODS[w.method], h = b.heights[level], L = wallLength(w), holes = b.openings.filter(o => o.wall === w.id).reduce((s, o) => s + o.width * o.height, 0);
      const net = Math.max(0, L * h - holes);
      put(ST.structure, m.name + ' walls', net, 'm²', net * m.cost, net * m.hours);
      let inside = 0;
      for (const r of rooms) for (const e of r.edges) if (e.wall === w.id) {
        const a = Math.max(0, (e.t1 - e.t0) * h - holes * (e.t1 - e.t0) / L);
        inside += e.t1 - e.t0;
        if (m.inner) area(ST.lining, r.tag?.walls || 'plaster_white', a);
      }
      if (m.outer) area(ST.cladding, w.cladding, net * Math.max(0, 2 - inside / L));
    }
  }
  for (const f of b.footings) {
    const s = FOOTINGS[f.kind], v = f.kind === 'strip' ? dist2(f.a, f.b) * f.width * f.depth : f.kind === 'raft' ? Math.abs((f.b[0] - f.a[0]) * (f.b[1] - f.a[1])) * .35 : f.kind === 'pad' ? .4 * f.width ** 2 : .48;
    put(ST.footings, s.name, v, 'm³', v * s.cost * 1.6, v * (f.kind === 'pile' ? 9 : 5));
  }
  for (const r of b.roofs) {
    const k = r.alongX ? 0 : 1, len = r.max[k] - r.min[k] + r.overhang * ((r.endA ? 1 : 0) + (r.endB ? 1 : 0)), p = roofProfile(r);
    let a = 0;
    for (let i = 1; i < p.length; i++) a += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) * len;
    put(ST.roofFrame, 'Roof frame', a, 'm²', a * 78, a * .9);
    area(ST.roofCover, r.covering, a);
  }
  for (const o of b.openings) { const s = OPENINGS[o.kind], k = o.width * o.height / (s.width * s.height); put(ST.openings, s.name + 's', 1, '', s.cost * (.4 + .6 * k), s.hours); }
  for (let k = 0; k < b.stairs.length; k++) put(ST.floors, 'Staircase', 1, '', 3200, 28);
  for (const i of b.items) { const s = ITEMS[i.kind]; put(s.outdoor ? ST.landscape : ST.fitout, s.name, 1, '', s.cost, s.outdoor ? 3 : 1.5); }
  for (const s of b.surfaces) { const a = (s.max[0] - s.min[0]) * (s.max[1] - s.min[1]); if (s.pool) put(ST.landscape, 'Swimming pool', a, 'm²', a * 950, a * 5); else area(ST.landscape, s.material, a); }
  for (const f of b.forms) { const v = Math.abs(f.size[0] * f.size[1] * f.size[2]), m = MATERIALS[f.material]; put(ST.structure, 'Free-form ' + m.name.toLowerCase(), v, 'm³', v * Math.max(60, m.cost) * 2.2, v * 4); }
  const list = [...lines.values()].sort((x, y) => x.stage - y.stage || y.cost - x.cost), weeks = STAGES.map(() => 0);
  for (const l of list) weeks[l.stage] += l.hours / (crew * 38);
  return { lines: list, cost: list.reduce((s, l) => s + l.cost, 0), hours: list.reduce((s, l) => s + l.hours, 0), weeks, totalWeeks: weeks.reduce((s, w) => s + w, 0), floorArea };
}

export function inspect(b) {
  const out = [], say = (serious, el, text) => out.push({ serious, el, text });
  const ground = b.walls.filter(w => w.level === 0);
  const carried = p => b.footings.some(f => f.kind === 'raft'
    ? p[0] >= Math.min(f.a[0], f.b[0]) - .1 && p[0] <= Math.max(f.a[0], f.b[0]) + .1 && p[1] >= Math.min(f.a[1], f.b[1]) - .1 && p[1] <= Math.max(f.a[1], f.b[1]) + .1
    : f.kind === 'strip' ? projectToSegment(f.a, f.b, p).distance < .35 : dist2(f.a, p) < 1.6);
  const bare = ground.filter(w => [.05, .5, .95].some(t => !carried([w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t])));
  if (bare.length) say(true, bare[0].id, bare.length === 1 ? 'A ground-floor wall has no footing under it.' : `${bare.length} ground-floor walls have no footing under them.`);
  for (let level = 0; level < MAX_LEVELS; level++) {
    const walls = b.walls.filter(w => w.level === level);
    if (!walls.length) continue;
    const rooms = detectRooms(b, level);
    if (level) {
      const under = b.walls.filter(w => w.level === level - 1), below = detectRooms(b, level - 1);
      for (const w of walls) {
        const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
        const on = [w.a, mid, w.b].map(p => under.some(u => projectToSegment(u.a, u.b, p).distance < .15) ? 2 : below.some(r => pointInPolygon(r.outline, p)) ? 1 : 0);
        if (on.includes(0)) say(true, w.id, `A wall on level ${level + 1} has nothing under part of it.`);
      }
      if (rooms.length && !b.stairs.some(s => s.level === level - 1)) say(false, 0, `Level ${level + 1} has no stairs up to it.`);
    }
    for (const r of rooms) {
      const name = r.tag?.name || 'A room', ids = new Set(r.edges.map(e => e.wall)), on = b.openings.filter(o => ids.has(o.wall) && r.edges.some(e => e.wall === o.wall && o.at > e.t0 && o.at < e.t1));
      const el = r.tag?.id || 0;
      if (!on.some(o => o.sill < .05) && !b.stairs.some(s => (s.level === level || s.level === level - 1) && inRoom(r, s.at))) say(true, el, `${name} on level ${level + 1} has no door.`);
      if (r.area > 9 && !on.some(o => !['door', 'garage_door', 'opening'].includes(o.kind))) say(false, el, `${name} on level ${level + 1} has no window.`);
      const xs = r.outline.map(p => p[0]), zs = r.outline.map(p => p[1]), span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
      if (span > 8) say(false, el, `${name} spans ${span.toFixed(1)} m without support. Add a wall, or use steel.`);
    }
    if (rooms.length && !b.roofs.some(r => r.level >= level) && !b.walls.some(w => w.level > level)) say(false, 0, 'The building has no roof yet.');
  }
  for (const s of b.stairs) {
    const q = stairRect(b, s), up = detectRooms(b, s.level + 1);
    if (up.length && !up.some(r => stairHole(b, s, r))) say(true, s.id, 'A staircase does not come up inside a single room above, so there is no opening for it.');
    if (Math.max(Math.abs(q.x0), Math.abs(q.x1), Math.abs(q.z0), Math.abs(q.z1)) > 30) say(true, s.id, 'A staircase runs off the plot.');
  }
  return out;
}
export { footprintRects, levelBase };
