// The building model and every way of changing it. A building is plain data, so it saves as JSON.
import { FOOTINGS, ITEMS, MATERIALS, METHODS, OPENINGS, ROOFS, FORMS } from './catalogue.js';
import { clamp, dist2, dot2, len2, pointInPolygon, projectToSegment, sub2 } from './math.js';
import { cleanPlot, DEFAULT_PLOT, PLOT_HALF } from './plot.js';
import { detectRooms, inRoom } from './rooms.js';

export const PLINTH = .15;       // ground floor above the finished ground
export const FLOOR_DEPTH = .3;   // floor structure and ceiling void between storeys
export const MAX_LEVELS = 6;

export const newBuilding = (plot = DEFAULT_PLOT) => ({
  version: 1, plot: { ...plot }, heights: [2.9, 2.7, 2.7, 2.7, 2.7, 2.7],
  walls: [], openings: [], rooms: [], footings: [], roofs: [], stairs: [], forms: [], items: [], surfaces: [], nextId: 1,
});
const LISTS = ['walls', 'openings', 'rooms', 'footings', 'roofs', 'stairs', 'forms', 'items', 'surfaces'];

export const levelBase = (b, level) => b.heights.slice(0, level).reduce((s, h) => s + h, PLINTH);
export const wallLength = w => dist2(w.a, w.b);
export const find = (b, id) => { for (const l of LISTS) { const e = b[l].find(x => x.id === id); if (e) return { list: l, element: e }; } return null; };
const put = (b, list, e) => { e.id = b.nextId++; b[list].push(e); return e; };
const onPlot = p => Math.abs(p[0]) <= PLOT_HALF && Math.abs(p[1]) <= PLOT_HALF;

// Adds a wall, leaving out any stretch that already has one. Returns the walls added.
export function addWall(b, level, a, c, method, cladding) {
  if (!onPlot(a) || !onPlot(c) || dist2(a, c) < .3) return [];
  const d = sub2(c, a), l = len2(d), u = [d[0] / l, d[1] / l];
  let gaps = [[0, l]];
  for (const w of b.walls) {
    if (w.level !== level) continue;
    const ra = sub2(w.a, a), rb = sub2(w.b, a);
    if (Math.abs(ra[0] * u[1] - ra[1] * u[0]) > .05 || Math.abs(rb[0] * u[1] - rb[1] * u[0]) > .05) continue;
    const s0 = Math.min(dot2(ra, u), dot2(rb, u)), s1 = Math.max(dot2(ra, u), dot2(rb, u));
    gaps = gaps.flatMap(([g0, g1]) => (s1 <= g0 || s0 >= g1) ? [[g0, g1]] : [[g0, s0], [s1, g1]].filter(([x, y]) => y - x > .05));
  }
  return gaps.filter(([x, y]) => y - x >= .3 || gaps.length === 1).map(([x, y]) => put(b, 'walls', {
    level, a: [a[0] + u[0] * x, a[1] + u[1] * x], b: [a[0] + u[0] * y, a[1] + u[1] * y], method, cladding: cladding || METHODS[method].cladding,
  }));
}

export function addRoom(b, level, p, q, method, cladding, name = 'Room', finishes = {}) {
  const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), z0 = Math.min(p[1], q[1]), z1 = Math.max(p[1], q[1]);
  if (x1 - x0 < 1 || z1 - z0 < 1 || !onPlot([x0, z0]) || !onPlot([x1, z1])) return null;
  for (const [a, c] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]]) addWall(b, level, a, c, method, cladding);
  return tagRoom(b, level, [(x0 + x1) / 2, (z0 + z1) / 2], { name, ...finishes });
}

// Sets the name or finishes of whichever room contains the point.
export function tagRoom(b, level, at, changes) {
  const room = detectRooms(b, level).find(r => inRoom(r, at));
  const tag = room?.tag || put(b, 'rooms', { level, at: [...at], name: 'Room', floor: 'oak_floor', walls: 'plaster_white', vaulted: false });
  return Object.assign(tag, changes);
}

export function nearestWall(b, level, p, reach = .8) {
  let best = null;
  for (const w of b.walls) {
    if (w.level !== level) continue;
    const r = projectToSegment(w.a, w.b, p);
    if (r.distance < reach && (!best || r.distance < best.distance)) best = { wall: w, at: r.t, distance: r.distance };
  }
  return best;
}

export function fitsInWall(b, wall, o) {
  const l = wallLength(wall), margin = .12;
  return o.at - o.width / 2 >= margin && o.at + o.width / 2 <= l - margin
    && o.sill >= 0 && o.sill + o.height <= b.heights[wall.level] - .25
    && !b.openings.some(x => x !== o && x.id !== o.id && x.wall === wall.id && Math.abs(x.at - o.at) < (x.width + o.width) / 2 + .08
      && x.sill < o.sill + o.height && o.sill < x.sill + x.height);
}

export function addOpening(b, wallId, kind, at, changes = {}) {
  const wall = b.walls.find(w => w.id === wallId), s = OPENINGS[kind];
  if (!wall || !s) return null;
  const { width, height, sill, cols, rows } = { ...s, ...changes };
  const l = wallLength(wall), o = { wall: wallId, kind, at, width: Math.min(width, l - .3), height, sill, cols, rows, frame: changes.frame || 'frame_black', open: false };
  if (o.width < .5) return null;
  o.at = clamp(at, o.width / 2 + .13, l - o.width / 2 - .13);
  return fitsInWall(b, wall, o) ? put(b, 'openings', o) : null;
}

export const addFooting = (b, kind, a, c) => onPlot(a) && onPlot(c) ? put(b, 'footings', { kind, a: [...a], b: [...c], width: kind === 'strip' ? .6 : 1, depth: .3 }) : null;
export const addStair = (b, level, at, turns = 0) => level < MAX_LEVELS - 1 && onPlot(at) ? put(b, 'stairs', { level, at: [...at], turns: ((turns % 4) + 4) % 4, width: 1 }) : null;
export const addItem = (b, level, kind, at, yaw = 0, scale = 1) => ITEMS[kind] && onPlot(at) ? put(b, 'items', { level: ITEMS[kind].outdoor ? 0 : level, kind, at: [...at], yaw, scale }) : null;
export const addForm = (b, shape, at, y, size, material, yaw = 0) => FORMS[shape] && onPlot(at) ? put(b, 'forms', { shape, at: [...at], y, size: [...size], material, yaw }) : null;
export function addSurface(b, p, q, material, pool = false) {
  const min = [Math.min(p[0], q[0]), Math.min(p[1], q[1])], max = [Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  return max[0] - min[0] < .4 || max[1] - min[1] < .4 || !onPlot(min) || !onPlot(max) ? null : put(b, 'surfaces', { min, max, material, pool });
}

export function remove(b, id) {
  const hit = find(b, id);
  if (!hit) return false;
  b[hit.list] = b[hit.list].filter(e => e.id !== id);
  if (hit.list === 'walls') b.openings = b.openings.filter(o => o.wall !== id);
  return true;
}

export function moveWall(b, id, dx, dz) {
  const w = b.walls.find(x => x.id === id);
  if (!w) return false;
  const olds = [[...w.a], [...w.b]], moved = olds.map(p => [p[0] + dx, p[1] + dz]);
  if (!moved.every(onPlot)) return false;
  // Walls joined to this one stretch with it.
  for (const o of b.walls) {
    if (o.level !== w.level || o === w) continue;
    for (const end of ['a', 'b']) olds.forEach((p, i) => { if (dist2(o[end], p) < .02) o[end] = [...moved[i]]; });
  }
  [w.a, w.b] = moved;
  b.walls = b.walls.filter(o => wallLength(o) >= .3);
  const alive = new Map(b.walls.map(o => [o.id, o]));
  b.openings = b.openings.filter(o => {
    const host = alive.get(o.wall);
    if (!host) return false;
    o.at = clamp(o.at, o.width / 2 + .13, Math.max(o.width / 2 + .13, wallLength(host) - o.width / 2 - .13));
    return fitsInWall(b, host, o);
  });
  return true;
}

export function autoFootings(b, kind = 'strip') {
  b.footings = [];
  const walls = b.walls.filter(w => w.level === 0);
  if (kind === 'raft') {
    for (const r of footprintRects(b, 0)) addFooting(b, 'raft', [r.x0 - .3, r.z0 - .3], [r.x1 + .3, r.z1 + .3]);
  } else if (kind === 'strip') {
    for (const w of walls) {
      const f = addFooting(b, 'strip', w.a, w.b);
      if (f) f.width = Math.max(.6, METHODS[w.method].structure * 1.8);
    }
  } else {
    const seen = [];
    for (const w of walls) {
      const n = Math.max(1, Math.ceil(wallLength(w) / 2.5));
      for (let i = 0; i <= n; i++) {
        const p = [w.a[0] + (w.b[0] - w.a[0]) * i / n, w.a[1] + (w.b[1] - w.a[1]) * i / n];
        if (seen.some(s => dist2(s, p) < .5)) continue;
        seen.push(p);
        addFooting(b, kind, p, p);
      }
    }
  }
}

// Splits the enclosed area of a storey into non-overlapping rectangles, largest first.
// `above` leaves out whatever another storey already stands on.
export function footprintRects(b, level, above = false) {
  const rooms = detectRooms(b, level), upper = above ? detectRooms(b, level + 1) : [];
  if (!rooms.length) return [];
  const all = [...rooms, ...upper];
  const axis = i => [...new Set(all.flatMap(r => r.outline.map(p => Math.round(p[i] * 100) / 100)))].sort((x, y) => x - y).filter((v, k, l) => !k || v - l[k - 1] > .03);
  const xs = axis(0), zs = axis(1), nx = xs.length - 1, nz = zs.length - 1, free = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const c = [(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2];
    free[i * nz + j] = rooms.some(r => pointInPolygon(r.outline, c)) && !upper.some(r => pointInPolygon(r.outline, c));
  }
  const out = [];
  for (; ;) {
    let best = null;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      let jMax = nz;
      for (let i2 = i; i2 < nx && free[i2 * nz + j]; i2++) {
        let j2 = j;
        while (j2 < jMax && free[i2 * nz + j2]) j2++;
        jMax = j2;
        const area = (xs[i2 + 1] - xs[i]) * (zs[jMax] - zs[j]);
        if (!best || area > best.area + 1e-6) best = { area, i, j, i2: i2 + 1, j2: jMax };
      }
    }
    if (!best) return out;
    for (let i = best.i; i < best.i2; i++) for (let j = best.j; j < best.j2; j++) free[i * nz + j] = false;
    out.push({ x0: xs[best.i], x1: xs[best.i2], z0: zs[best.j], z1: zs[best.j2] });
  }
}

export function autoRoof(b, kind = 'gable', covering = 'slate', pitch = ROOFS[kind].pitch) {
  b.roofs = [];
  for (let level = 0; level < MAX_LEVELS; level++) {
    const done = [];
    for (const r of footprintRects(b, level, true)) {
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      if (w < .6 || d < .6) continue;
      const roof = { level, kind, min: [r.x0, r.z0], max: [r.x1, r.z1], alongX: w >= d, pitch, overhang: kind === 'flat' ? .2 : .5, endA: true, endB: true, covering };
      // A wing runs its ridge into the bigger roof it adjoins.
      const main = kind === 'flat' || kind === 'shed' ? null : done.find(m =>
        (near(r.z1, m.min[1]) || near(r.z0, m.max[1])) ? r.x0 >= m.min[0] - .05 && r.x1 <= m.max[0] + .05 && m.alongX
          : (near(r.x1, m.min[0]) || near(r.x0, m.max[0])) ? r.z0 >= m.min[1] - .05 && r.z1 <= m.max[1] + .05 && !m.alongX : false);
      if (main) {
        roof.alongX = !main.alongX;
        const k = main.alongX ? 1 : 0, reach = (main.max[k] - main.min[k]) / 2;
        if (near(roof.max[k], main.min[k])) { roof.max[k] += reach; roof.endB = false; roof.tuck = reach; } else { roof.min[k] -= reach; roof.endA = false; roof.tuck = reach; }
      }
      done.push(put(b, 'roofs', roof));
    }
  }
}
const near = (a, b) => Math.abs(a - b) < .05;

export const save = b => JSON.stringify(b);

// Reads a saved building, dropping anything it does not recognise instead of failing on it.
export function load(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('That is not a saved building.'); }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.walls)) throw new Error('That is not a saved building.');
  const b = newBuilding(cleanPlot(raw.plot));
  if (Array.isArray(raw.heights)) b.heights = b.heights.map((h, i) => Number.isFinite(raw.heights[i]) ? clamp(raw.heights[i], 2.2, 6) : h);
  const num = v => Number.isFinite(v), pt = v => Array.isArray(v) && v.length === 2 && v.every(num);
  const lvl = v => Number.isInteger(v) && v >= 0 && v < MAX_LEVELS, mat = v => Object.hasOwn(MATERIALS, v);
  const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
  const ok = {
    walls: e => lvl(e.level) && pt(e.a) && pt(e.b) && own(METHODS, e.method) && mat(e.cladding),
    openings: e => own(OPENINGS, e.kind) && [e.wall, e.at, e.width, e.height, e.sill, e.cols, e.rows].every(num) && mat(e.frame),
    rooms: e => lvl(e.level) && pt(e.at) && mat(e.floor) && mat(e.walls) && typeof e.name === 'string',
    footings: e => own(FOOTINGS, e.kind) && pt(e.a) && pt(e.b) && num(e.width) && num(e.depth),
    roofs: e => lvl(e.level) && own(ROOFS, e.kind) && pt(e.min) && pt(e.max) && num(e.pitch) && num(e.overhang) && (e.tuck === undefined || num(e.tuck)) && mat(e.covering),
    stairs: e => lvl(e.level) && pt(e.at) && Number.isInteger(e.turns) && num(e.width),
    forms: e => own(FORMS, e.shape) && pt(e.at) && num(e.y) && Array.isArray(e.size) && e.size.length === 3 && e.size.every(num) && mat(e.material) && num(e.yaw),
    items: e => lvl(e.level) && own(ITEMS, e.kind) && pt(e.at) && num(e.yaw) && num(e.scale),
    surfaces: e => pt(e.min) && pt(e.max) && mat(e.material),
  };
  const ids = new Set();
  for (const l of LISTS) for (const e of Array.isArray(raw[l]) ? raw[l] : []) {
    if (!e || !Number.isInteger(e.id) || ids.has(e.id) || !ok[l](e)) continue;
    ids.add(e.id);
    b[l].push(e);
  }
  b.openings = b.openings.filter(o => b.walls.some(w => w.id === o.wall));
  b.nextId = Math.max(0, ...ids) + 1;
  return b;
}

export class History {
  constructor(limit = 80) { this.past = []; this.future = []; this.limit = limit; }
  push(b) { this.past.push(save(b)); if (this.past.length > this.limit) this.past.shift(); this.future = []; }
  undo(b) { if (!this.past.length) return null; this.future.push(save(b)); return JSON.parse(this.past.pop()); }
  redo(b) { if (!this.future.length) return null; this.past.push(save(b)); return JSON.parse(this.future.pop()); }
}
