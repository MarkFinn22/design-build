// Works out every piece of the building and when in the build it goes up.
import { ITEMS, MATERIALS, METHODS, ST } from './catalogue.js';
import { FLOOR_DEPTH, footprintRects, levelBase, MAX_LEVELS, PLINTH, wallLength } from './building.js';
import { furnish } from './furniture.js';
import { Kit, panels, spans } from './kit.js';
import { clamp, dist2, dot2, len2, pointInPolygon, projectToSegment, sub2 } from './math.js';
import { detectRooms } from './rooms.js';

export function construct(b) {
  const kit = new Kit(), rooms = [];
  for (let l = 0; l < MAX_LEVELS; l++) rooms.push(b.walls.some(w => w.level === l) ? detectRooms(b, l) : []);
  const digs = b.walls.length ? footprintRects(b, 0).map(r => ({ x0: r.x0 - 1, x1: r.x1 + 1, z0: r.z0 - 1, z1: r.z1 + 1 })) : [];
  ground(kit, b, rooms[0], digs);
  footings(kit, b, digs);
  for (let l = 0; l < MAX_LEVELS; l++) {
    kit.level = l;
    storeyFloors(kit, b, l, rooms);
    for (const w of b.walls) if (w.level === l) wall(kit, b, w, rooms[l]);
    for (const r of b.roofs) if (r.level === l) roof(kit, b, r);
    for (const s of b.stairs) if (s.level === l) stair(kit, b, s);
  }
  for (const i of b.items) item(kit, b, i);
  kit.level = 0;
  for (const s of b.surfaces) surface(kit, s);
  for (const f of b.forms) kit.with({ el: f.id, stage: ST.structure, cls: 'form' }, () => {
    const shape = f.shape === 'ball' ? 'ball' : f.shape, h = f.size[1];
    kit.box(f.at[0], f.shape === 'ball' ? f.y : f.y + h / 2, f.at[1], f.size[0], f.shape === 'ball' ? h * 2 : h, f.size[2], f.material, f.yaw, shape);
  });
  schedule(kit.parts);
  return { parts: kit.parts, lights: kit.lights, rooms, digs };
}

// Spreads each stage's pieces evenly across it, lowest and earliest first.
function schedule(parts) {
  const stages = new Map();
  for (const p of parts) { if (!stages.has(p.stage)) stages.set(p.stage, []); stages.get(p.stage).push(p); }
  for (const [stage, list] of stages) {
    list.sort((a, b) => a.key - b.key);
    list.forEach((p, i) => { p.from = stage + (i + 1) / (list.length + 1) * .96; });
  }
}

function ground(kit, b, rooms, digs) {
  if (!rooms.length) return;
  kit.with({ stage: ST.setout, until: ST.structure, solid: false, cls: 'site' }, () => {
    for (const r of rooms) r.outline.forEach((p, i) => {
      const q = r.outline[(i + 1) % r.outline.length];
      kit.box(p[0], .3, p[1], .05, .7, .05, 'stud');
      kit.bar([p[0], .5, p[1]], [q[0], .5, q[1]], .012, 'string');
    });
  });
  kit.with({ stage: ST.footings, until: ST.structure, solid: false, cls: 'site' }, () => {
    for (const d of digs) {
      const x = (d.x0 + d.x1) / 2, z = (d.z0 + d.z1) / 2, w = d.x1 - d.x0, l = d.z1 - d.z0;
      kit.box(x, -1.06, z, w, .1, l, 'soil');
      for (const s of [-1, 1]) { kit.box(x + s * w / 2, -.51, z, .06, 1, l, 'soil'); kit.box(x, -.51, z + s * l / 2, w, 1, .06, 'soil'); }
    }
  });
  kit.with({ stage: ST.ground, cls: 'floor' }, () => {
    const f = kit.frame([0, 0, 0], [1, 0, 0], [0, 0, 1]);            // n points down
    for (const r of rooms) {
      const loops = [r.outline, ...r.holes];
      kit.with({ key: 0 }, () => f.poly(loops, .25, .95, 'hardcore', { course: 2 }));
      kit.with({ key: 10 }, () => f.poly(loops, .05, .25, 'insulation', { course: 2 }));
      kit.with({ key: 20 }, () => f.poly(loops, -PLINTH + .02, .05, 'concrete', { course: 1.5 }));
    }
  });
}

function footings(kit, b, digs) {
  for (const f of b.footings) kit.with({ el: f.id, stage: ST.footings, cls: 'footing', solid: false }, () => {
    const inDig = digs.some(d => f.a[0] > d.x0 && f.a[0] < d.x1 && f.a[1] > d.z0 && f.a[1] < d.z1);
    const top = f.kind === 'raft' ? -.35 : -.7, mid = [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2];
    if (f.kind === 'strip') {
      const d = sub2(f.b, f.a), l = len2(d) || 1, u = [d[0] / l, d[1] / l], yaw = Math.atan2(-u[1], u[0]), n = Math.max(1, Math.round(l / 1.5)), L = l + f.width;
      for (const s of [-1, 0, 1]) {
        const o = [-u[1] * s * f.width * .3, u[0] * s * f.width * .3];
        kit.with({ until: ST.ground }, () => kit.bar([f.a[0] - u[0] * .25 + o[0], top - .12, f.a[1] - u[1] * .25 + o[1]], [f.b[0] + u[0] * .25 + o[0], top - .12, f.b[1] + u[1] * .25 + o[1]], .016, 'rebar'));
      }
      for (let i = 0; i < n; i++) kit.with({ key: 5 + i * .01 }, () => {
        const t = -f.width / 2 + (i + .5) * L / n;
        kit.box(f.a[0] + u[0] * t, top - f.depth / 2, f.a[1] + u[1] * t, L / n, f.depth, f.width, 'concrete', yaw);
      });
      // Foundation wall up to the floor.
      kit.with({ key: 10 }, () => kit.box(mid[0], (top - .02) / 2, mid[1], l + .3, -top - .02, .3, 'blockwork', yaw));
    } else if (f.kind === 'raft') {
      const w = Math.abs(f.b[0] - f.a[0]), h = Math.abs(f.b[1] - f.a[1]);
      kit.with({ until: ST.ground }, () => {
        for (let x = -w / 2 + .2; x < w / 2; x += .4) kit.bar([mid[0] + x, top - .1, mid[1] - h / 2], [mid[0] + x, top - .1, mid[1] + h / 2], .014, 'rebar');
        for (let z = -h / 2 + .2; z < h / 2; z += .4) kit.bar([mid[0] - w / 2, top - .085, mid[1] + z], [mid[0] + w / 2, top - .085, mid[1] + z], .014, 'rebar');
      });
      const n = Math.max(1, Math.round(w / 1.5));
      kit.with({ key: 5 }, () => { for (let i = 0; i < n; i++) kit.box(mid[0] - w / 2 + (i + .5) * w / n, top - .15, mid[1], w / n, .35, h, 'concrete'); });
    } else if (f.kind === 'pad') {
      kit.box(f.a[0], top - .2, f.a[1], f.width, .4, f.width, 'concrete');
      kit.with({ key: 5 }, () => kit.box(f.a[0], (top - .02) / 2, f.a[1], .4, -top - .02, .4, 'blockwork'));
    } else {
      kit.box(f.a[0], -3.2, f.a[1], .35, 5, .35, 'concrete', 0, 'cylinder');
      kit.with({ key: 5 }, () => kit.box(f.a[0], -.36, f.a[1], .6, .7, .6, 'concrete'));
    }
    if (!inDig && !digs.length) kit.with({ until: ST.structure, key: -1 }, () => kit.box(mid[0], .003, mid[1], Math.abs(f.b[0] - f.a[0]) + .8, .01, Math.abs(f.b[1] - f.a[1]) + .8, 'soil'));
  });
}

export function stairRect(b, s) {
  const steps = Math.ceil(b.heights[s.level] / .18), run = steps * .26, w = s.width;
  const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][s.turns];
  const e = [s.at[0] + dx * run, s.at[1] + dz * run], px = Math.abs(dz) * w / 2, pz = Math.abs(dx) * w / 2;
  return { x0: Math.min(s.at[0], e[0]) - px, x1: Math.max(s.at[0], e[0]) + px, z0: Math.min(s.at[1], e[1]) - pz, z1: Math.max(s.at[1], e[1]) + pz, steps, run, dir: [dx, dz] };
}

// The stairwell cut into a room's floor or ceiling, when it lies wholly inside that room.
export function stairHole(b, s, room) {
  const r = stairRect(b, s), [dx, dz] = r.dir, keep = .28 * r.run;     // the first steps need no hole overhead
  if (dx > 0) r.x0 += keep; if (dx < 0) r.x1 -= keep; if (dz > 0) r.z0 += keep; if (dz < 0) r.z1 -= keep;
  const hole = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
  return hole.every(p => pointInPolygon(room.outline, p)) ? hole : null;
}

function storeyFloors(kit, b, level, rooms) {
  const base = levelBase(b, level), ceiling = base + b.heights[level] - FLOOR_DEPTH;
  const f = kit.frame([0, base, 0], [1, 0, 0], [0, 0, 1]);           // n points down
  for (const r of rooms[level]) {
    const tag = r.tag, floor = tag?.floor || 'oak_floor';
    kit.el = tag?.id || 0;
    const wells = level ? b.stairs.filter(s => s.level === level - 1).map(s => stairHole(b, s, r)).filter(Boolean) : [];
    const loops = [r.outline, ...r.holes, ...wells];
    if (level) {
      kit.with({ stage: ST.structure, cls: 'floor', key: -1 }, () => {
        joists(kit, loops, base);
        kit.with({ key: -.5 }, () => f.poly(loops, .02, .045, 'sheathing', { course: 1.2 }));
      });
    }
    kit.with({ stage: ST.floors, cls: 'floor' }, () => f.poly(loops, 0, .02, floor, { course: .6 }));
    if (!tag?.vaulted) {
      const holes = b.stairs.filter(s => s.level === level).map(s => stairHole(b, s, r)).filter(Boolean);
      kit.with({ stage: ST.lining, cls: 'ceiling', key: 3 }, () =>
        kit.frame([0, ceiling, 0], [1, 0, 0], [0, 0, 1]).poly([r.outline, ...r.holes, ...holes], -.03, 0, 'plaster_white', { course: 1.2 }));
    }
  }
  kit.el = 0;
}

function joists(kit, loops, base) {
  const xs = loops[0].map(p => p[0]), zs = loops[0].map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), alongX = x1 - x0 < z1 - z0;
  const turned = alongX ? loops : loops.map(l => l.map(p => [p[1], p[0]]));
  for (let v = (alongX ? z0 : x0) + .2; v < (alongX ? z1 : x1); v += .45)
    for (const [a, c] of spans(turned, v)) {
      const m = (a + c) / 2;
      if (alongX) kit.box(m, base - .15, v, c - a, .2, .05, 'stud'); else kit.box(v, base - .15, m, .05, .2, c - a, 'stud');
    }
}

// ---------------------------------------------------------------- walls

// How far a layer lying between offsets d0 and d1 must be pulled back from (positive) or pushed past (negative) a wall end.
function endCut(b, w, end, u, n) {
  const p = w[end], half = METHODS[w.method].structure / 2;
  let others = [];
  for (const o of b.walls) {
    if (o === w || o.level !== w.level) continue;
    const l = wallLength(o), dir = [(o.b[0] - o.a[0]) / l, (o.b[1] - o.a[1]) / l], mo = METHODS[o.method], reach = mo.structure / 2 + (mo.inner || 0);
    if (dist2(o.a, p) < .02) others.push({ o, v: dir });
    else if (dist2(o.b, p) < .02) others.push({ o, v: [-dir[0], -dir[1]] });
    else if (projectToSegment(o.a, o.b, p).distance < .02) {
      const sin = Math.abs(u[0] * dir[1] - u[1] * dir[0]);
      return () => sin > .2 ? reach / sin : 0;
    }
  }
  if (!others.length) return () => 0;
  const straight = (x, y) => dot2(x, y) < -.999;
  const mate = others.find(x => straight(x.v, u));
  if (others.length > 1) {
    let through = null;
    for (const x of others) for (const y of others) if (x !== y && straight(x.v, y.v) && (!through || Math.min(x.o.id, y.o.id) < through.id)) through = { id: Math.min(x.o.id, y.o.id), x };
    if (through && !(mate && Math.min(mate.o.id, w.id) < through.id)) {
      const m = METHODS[through.x.o.method], sin = Math.abs(u[0] * through.x.v[1] - u[1] * through.x.v[0]);
      return () => sin > .2 ? (m.structure / 2 + (m.inner || 0)) / sin : 0;
    }
  }
  if (mate) return () => 0;
  const { o, v } = others[0], m = [u[0] + v[0], u[1] + v[1]], bn = dot2(m, n), bu = dot2(m, u);
  if (Math.abs(bn) < 1e-3) return () => 0;
  return (d0, d1) => clamp((w.id < o.id ? Math.min : Math.max)(d0 * bu / bn, d1 * bu / bn), -3 * half - .3, 3 * half + .3);
}

function wall(kit, b, w, rooms) {
  const m = METHODS[w.method], L = wallLength(w), H = b.heights[w.level], base = levelBase(b, w.level), ts = m.structure / 2;
  const u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], n = [-u[1], u[0]];
  const f = kit.frame([w.a[0], base, w.a[1]], [u[0], 0, u[1]], [0, 1, 0]);
  const cutA = endCut(b, w, 'a', u, n), cutB = endCut(b, w, 'b', [-u[0], -u[1]], n);
  const openings = b.openings.filter(o => o.wall === w.id);
  const holes = openings.map(o => [o.at - o.width / 2, o.at + o.width / 2, o.sill, o.sill + o.height]);
  kit.el = w.id;

  // Which room, if any, each stretch of each face looks into.
  const faces = [1, -1].map(side => {
    const inside = rooms.flatMap(r => r.edges.filter(e => e.wall === w.id && e.side === side).map(e => ({ t0: e.t0, t1: e.t1, room: r }))).sort((x, y) => x.t0 - y.t0);
    const out = [];
    let t = 0;
    for (const s of inside) { if (s.t0 > t + .02) out.push({ t0: t, t1: s.t0, room: null }); out.push(s); t = s.t1; }
    if (t < L - .02) out.push({ t0: t, t1: L, room: null });
    return { side, stretches: out };
  });

  const s0 = cutA(-ts, ts), s1 = L - cutB(-ts, ts);
  kit.with({ stage: ST.structure, cls: 'wall' }, () => structure(kit, f, m, w, s0, s1, H, holes, ts));
  if (m.outer || m.inner) kit.with({ stage: ST.lining, cls: 'wall', key: -1 }, () => {
    for (const [a, c, lo, hi] of panels(s0, s1, 0, H, holes)) f.box(a, c, lo, hi, -ts + .004, ts - .004, m.material === 'blockwork' ? 'blockwork' : 'insulation');
  });

  for (const { side, stretches } of faces) stretches.forEach((s, i) => {
    const thick = s.room ? m.inner : m.outer;
    if (!thick) return;
    const n0 = ts, n1 = ts + thick, d0 = side * n0, d1 = side * n1;
    const from = i === 0 ? cutA(d0, d1) : s.t0, to = i === stretches.length - 1 ? L - cutB(d0, d1) : s.t1;
    const mat = s.room ? s.room.tag?.walls || 'plaster_white' : w.cladding;
    const low = !s.room && w.level === 0 ? -PLINTH - .05 : 0;
    const top = s.room && !s.room.tag?.vaulted ? H - FLOOR_DEPTH + .03 : H;
    kit.with({ stage: s.room ? ST.lining : ST.cladding, cls: 'wall', el: w.id, facing: s.room ? 'in' : 'out' }, () => {
      const course = s.room ? 1.3 : .65;
      for (let v = low; v < top - 1e-3; v += course)
        for (const [a, c, lo, hi] of panels(from, to, v, Math.min(v + course, top), holes)) f.box(a, c, lo, hi, d0, d1, mat);
    });
    if (s.room && mat !== 'wall_tile') kit.with({ stage: ST.floors, cls: 'wall', key: 5 }, () => {
      for (const [a, c] of panels(from, to, 0, .12, holes)) f.box(a, c, 0, .12, side * n1, side * (n1 + .016), 'frame_white');
    });
  });

  for (const o of openings) kit.with({ el: o.id }, () => opening(kit, f, o, m, faces));
  scaffold(kit, f, w, L, H, faces, ts + m.outer);
}

function structure(kit, f, m, w, s0, s1, H, holes, ts) {
  const covered = m.outer && m.inner ? { until: ST.lining + .5 } : {};
  const uprights = (step, wide, mat) => {
    const n = Math.max(1, Math.round((s1 - s0 - wide) / step)), at = [];
    for (let i = 0; i <= n; i++) at.push(s0 + wide / 2 + (s1 - s0 - wide) * i / n);
    for (const t of at) for (const [, , lo, hi] of panels(t, t + .001, .045, H - .09, holes.map(h => [h[0] - wide, h[1] + wide, h[2], h[3]]))) f.box(t - wide / 2, t + wide / 2, lo, hi, -ts, ts, mat, t * .01);
    for (const h of holes) {
      for (const t of [h[0] - wide, h[1]]) f.box(t, t + wide, .045, H - .09, -ts, ts, mat);
      f.box(h[0], h[1], h[3], h[3] + .2, -ts, ts, mat);
      if (h[2] > .1) f.box(h[0], h[1], h[2] - .045, h[2], -ts, ts, mat);
    }
    for (const [a, c] of panels(s0, s1, 0, .045, holes)) f.box(a, c, 0, .045, -ts, ts, mat);
    f.box(s0, s1, H - .09, H, -ts, ts, mat, H);
  };
  // Lays pieces in staggered courses, cut round the openings.
  const courses = (long, high, gap, mat, stagger = .5) => {
    let row = 0;
    for (let v = 0; v < H - 1e-3; v += high, row++) {
      const top = Math.min(v + high, H);
      for (let t = s0 - (row % 2) * long * stagger; t < s1; t += long)
        for (const [a, c, lo, hi] of panels(Math.max(t, s0), Math.min(t + long, s1), v, top, holes)) f.box(a, c, lo + gap / 2, hi - gap / 2, -ts, ts, mat, v + t * .001);
    }
  };
  kit.with(covered, () => {
    if (w.method === 'timber_frame') uprights(.6, .045, 'stud');
    else if (w.method === 'steel_frame') {
      const n = Math.max(1, Math.ceil((s1 - s0) / 3));
      for (let i = 0; i <= n; i++) {
        const t = s0 + .06 + (s1 - s0 - .12) * i / n;
        if (holes.some(h => t > h[0] - .06 && t < h[1] + .06)) continue;
        for (const k of [-1, 1]) f.box(t - .06, t + .06, 0, H - .2, k * ts, k * (ts - .012), 'steel');
        f.box(t - .005, t + .005, 0, H - .2, -ts, ts, 'steel');
      }
      for (const v of [H - .2, H - .012]) f.box(s0, s1, v, v + .012, -ts * .6, ts * .6, 'steel', H);
      f.box(s0, s1, H - .2, H, -.006, .006, 'steel', H);
      for (let v = .6; v < H - .3; v += .9) for (const [a, c] of panels(s0, s1, v, v + .04, holes)) f.box(a, c, v, v + .04, ts - .05, ts, 'scaffold', v + 5);
    } else if (w.method === 'insulated_concrete') courses(1.2, .4, .004, 'insulation');
    else if (m.material === 'blockwork') courses(.44, .215, .012, 'blockwork');
  });
  if (w.method === 'log') {
    const d = .27;
    let row = 0;
    for (let v = d / 2; v < H; v += d * .94, row++)
      for (const [a, c] of panels(s0 - .3, s1 + .3, v, v + .01, holes)) kit.bar(f.at(a, v), f.at(c, v), d * (.97 + .05 * ((row * 7) % 3 - 1)), 'logs');
    for (const [a, c, lo, hi] of panels(s0, s1, 0, H, holes)) f.box(a, c, lo, hi, -.07, .07, 'logs');
  } else if (w.method === 'stone' || w.method === 'rammed_earth') {
    for (let v = 0; v < H - 1e-3; v += .3) for (const [a, c, lo, hi] of panels(s0, s1, v, Math.min(v + .3, H), holes)) f.box(a, c, lo, hi, -ts, ts, m.material);
  }
}

function opening(kit, f, o, m, faces) {
  const u0 = o.at - o.width / 2, u1 = o.at + o.width / 2, v0 = o.sill, v1 = o.sill + o.height, ts = m.structure / 2;
  const room = side => faces.find(x => x.side === side).stretches.find(s => o.at >= s.t0 && o.at <= s.t1)?.room;
  const face = side => side * (ts + (room(side) ? m.inner : m.outer));
  const out = !room(1) ? 1 : !room(-1) ? -1 : 1, nOut = face(out), nIn = face(-out), lo = Math.min(nOut, nIn), hi = Math.max(nOut, nIn);
  const mat = o.frame, ring = (a, c, d, e, t, n0, n1, mm, sill = true) => {
    f.box(a, a + t, d, e, n0, n1, mm); f.box(c - t, c, d, e, n0, n1, mm); f.box(a + t, c - t, e - t, e, n0, n1, mm);
    if (sill) f.box(a + t, c - t, d, d + t, n0, n1, mm);
  };
  const isDoor = o.sill < .05;
  kit.with({ stage: ST.openings, cls: 'opening' }, () => {
    ring(u0, u1, v0, v1, .035, lo + .001, hi - .001, mat, !isDoor);
    if (isDoor) kit.with({ solid: false }, () => f.box(u0, u1, 0, .012, lo, hi, o.kind === 'opening' ? 'oak_floor' : 'chrome'));
    const g = nOut - out * .07, a = u0 + .035, c = u1 - .035, d = v0 + (isDoor ? .012 : .035), e = v1 - .035;
    if (o.kind === 'opening') return;
    if (o.kind === 'door') {
      const w = c - a, open = o.open ? 1.45 : 0, hinge = f.at(a, 0, g), s = -out;
      const along = f.u.map((x, i) => x * Math.cos(open) + f.n[i] * Math.sin(open) * s);
      const leaf = kit.frame(hinge, along, f.v);
      kit.with({ solid: false }, () => {
        leaf.box(0, w, d, e, -.022, .022, 'door_oak');
        for (const [p, q] of [[.12, .95], [1.1, 1.92]]) for (const k of [-1, 1]) leaf.box(.12, w - .12, d + p, Math.min(d + q, e - .1), k * .022, k * .03, 'door_oak');
        for (const k of [-1, 1]) { kit.bar(leaf.at(w - .07, 1.02, k * .02), leaf.at(w - .07, 1.02, k * .07), .02, 'chrome'); kit.bar(leaf.at(w - .07, 1.02, k * .065), leaf.at(w - .19, 1.02, k * .065), .018, 'chrome'); }
      });
    } else if (o.kind === 'garage_door') {
      const h = (e - d) / o.rows;
      if (!o.open) for (let i = 0; i < o.rows; i++) { f.box(a, c, d + i * h + .006, d + (i + 1) * h - .006, g - .02, g + .02, mat); for (let k = 0; k < 4; k++) f.box(a + (c - a) * (k + .12) / 4, a + (c - a) * (k + .88) / 4, d + (i + .18) * h, d + (i + .82) * h, g + out * .02, g + out * .03, mat); }
    } else {
      const slide = o.kind === 'sliding_door', cols = slide ? o.cols : 1, w = (c - a) / cols;
      for (let i = 0; i < cols; i++) {
        let p = a + i * w, n = g - out * (slide ? (i % 2) * .05 : 0);
        if (slide && o.open && i === cols - 1) { p = a + (i - 1) * w; n = g - out * .1; }
        ring(p, p + w, d, e, .05, n - .022, n + .022, mat);
        f.box(p + .045, p + w - .045, d + .045, e - .045, n - .006, n + .006, 'glass');
        if (!slide) {
          for (let k = 1; k < o.cols; k++) { const x = p + w * k / o.cols; f.box(x - .014, x + .014, d + .05, e - .05, n - .016, n + .016, mat); }
          for (let k = 1; k < o.rows; k++) { const y = d + (e - d) * k / o.rows; f.box(p + .05, p + w - .05, y - .014, y + .014, n - .015, n + .015, mat); }
        }
      }
    }
    if (!isDoor) f.box(u0 - .05, u1 + .05, v0 - .045, v0, nOut - out * .06, nOut + out * .05, mat);
  });
  for (const side of [1, -1]) if (m.inner && room(side)) kit.with({ stage: ST.floors, cls: 'opening', solid: false }, () => {
    const n0 = face(side), n1 = n0 + side * .018, t = .07;
    f.box(u0 - t, u0, isDoor ? 0 : v0 - t, v1 + t, n0, n1, 'frame_white'); f.box(u1, u1 + t, isDoor ? 0 : v0 - t, v1 + t, n0, n1, 'frame_white');
    f.box(u0, u1, v1, v1 + t, n0, n1, 'frame_white');
    if (!isDoor) f.box(u0 - t, u1 + t, v0 - .035, v0, n0, n0 + side * .06, 'frame_white');
  });
}

function scaffold(kit, f, w, L, H, faces, face) {
  kit.with({ stage: ST.structure, until: ST.cladding + .97, cls: 'scaffold', solid: false, el: 0, key: 4 }, () => {
    for (const { side, stretches } of faces) for (const s of stretches) {
      if (s.room || s.t1 - s.t0 < 1.5 || !faces.some(x => x.side !== side && x.stretches.some(y => y.room))) continue;
      const n = Math.max(1, Math.round((s.t1 - s.t0) / 2.4)), down = w.level ? 0 : -PLINTH;
      for (const k of [face + .35, face + 1.15]) {
        for (let i = 0; i <= n; i++) { const t = s.t0 + (s.t1 - s.t0) * i / n; kit.bar(f.at(t, down, side * k), f.at(t, H + (k > face + 1 ? 1 : .1), side * k), .048, 'scaffold'); }
        kit.bar(f.at(s.t0 - .2, H - .75, side * k), f.at(s.t1 + .2, H - .75, side * k), .048, 'scaffold');
      }
      f.box(s.t0 - .2, s.t1 + .2, H - .72, H - .68, side * (face + .3), side * (face + 1.2), 'scaffold_board', H);
    }
  });
}

// ---------------------------------------------------------------- roofs

// The roof's cross-section as [across, height] points from one eave to the other, measured at the wall tops.
export function roofProfile(r) {
  const k = r.alongX ? 1 : 0, hs = (r.max[k] - r.min[k]) / 2, t = Math.tan(r.pitch * Math.PI / 180), o = r.overhang;
  if (r.kind === 'flat') return [[-hs - o, .02], [hs + o, .02]];
  if (r.kind === 'shed') return [[-hs - o, -o * t], [hs + o, (2 * hs + o) * t]];
  if (r.kind === 'gambrel') {
    const steep = Math.tan(62 * Math.PI / 180), k1 = hs * .62, h1 = (hs - k1) * steep;
    return [[-hs - o * .4, -o * .4 * steep], [-k1, h1], [0, h1 + k1 * t], [k1, h1], [hs + o * .4, -o * .4 * steep]];
  }
  return [[-hs - o, -o * t], [0, hs * t], [hs + o, -o * t]];
}

export function roofHeightAt(r, p) {
  const k = r.alongX ? 1 : 0, c = p[k] - (r.min[k] + r.max[k]) / 2, pr = roofProfile(r);
  for (let i = 1; i < pr.length; i++) if (c >= pr[i - 1][0] && c <= pr[i][0]) return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * (c - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0]);
  return 0;
}

const RAFTER = .16, COVER = .08;
// The covering is raised straight up, not along the slope's normal, so neighbouring slopes still meet at ridges and hips.
const lift = pitch => (RAFTER + .02) / Math.cos(pitch);

function roof(kit, b, r) {
  const k = r.alongX ? 0 : 1, hl = (r.max[k] - r.min[k]) / 2, hs = (r.max[1 - k] - r.min[1 - k]) / 2;
  const mid = [(r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2], top = levelBase(b, r.level) + b.heights[r.level];
  const e = r.alongX ? [1, 0, 0] : [0, 0, 1], c = r.alongX ? [0, 0, 1] : [1, 0, 0], O = [mid[0], top, mid[1]];
  const place = (along, across, y) => [O[0] + e[0] * along + c[0] * across, O[1] + y, O[2] + e[2] * along + c[2] * across];
  const oh = r.overhang, trim = 'frame_white', slope = Math.tan(r.pitch * Math.PI / 180) || 1;
  kit.with({ el: r.id, cls: 'roof' }, () => {
    if (r.kind === 'hip') return hipRoof(kit, r, place, hl, hs, c, e);
    const la = -hl - (r.endA ? oh : 0), lb = hl + (r.endB ? oh : 0), pr = roofProfile(r);
    for (let i = 1; i < pr.length; i++) {
      let [p, q] = [pr[i - 1], pr[i]];
      if (p[1] > q[1]) [p, q] = [q, p];                           // always lay from the eave up
      const run = Math.hypot(q[0] - p[0], q[1] - p[1]), v = [c[0] * (q[0] - p[0]) / run, (q[1] - p[1]) / run, c[2] * (q[0] - p[0]) / run];
      let u = e, f = kit.frame(place(0, p[0], p[1]), u, v), s = 1;
      if (f.n[1] < 0) { u = e.map(x => -x); f = kit.frame(place(0, p[0], p[1]), u, v); s = -1; }
      const pitch = Math.asin(v[1]), rise = v[1], open = s > 0 ? [r.endA, r.endB] : [r.endB, r.endA], lo = s > 0 ? la : -lb, hi = s > 0 ? lb : -la;
      // Where a wing runs into a bigger roof, each course stops at the valley.
      const a = t => open[0] ? lo : Math.max(lo, lo + r.tuck - Math.max(0, p[1] + t * rise) / slope), z = t => open[1] ? hi : Math.min(hi, hi - r.tuck + Math.max(0, p[1] + t * rise) / slope);
      kit.with({ stage: ST.roofFrame, solid: false }, () => {
        const n = Math.max(1, Math.round((hi - lo) / .6)), end = r.kind === 'flat' ? run : run - RAFTER * Math.tan(pitch) * (i === 1 || i === pr.length - 1 ? .5 : 1);
        for (let j = 0; j <= n; j++) {
          const t = lo + .025 + (hi - lo - .05) * j / n, over = Math.max(open[0] ? 0 : lo + r.tuck - t, open[1] ? 0 : t - hi + r.tuck, 0);
          f.box(t - .025, t + .025, over ? Math.max(0, (over * slope - p[1]) / rise) : 0, end, 0, RAFTER, 'stud', p[1] + t * .01);
        }
      });
      kit.with({ stage: ST.roofCover }, () => {
        const o = f.o, g = kit.frame([o[0], o[1] + lift(pitch), o[2]], u, v);
        for (let t = 0; t < run - 1e-3; t += 1.2) g.box(a(t), z(t), t, Math.min(t + 1.2, run), -.02, 0, 'sheathing', p[1] + t * .1 - 2);
        for (let t = 0; t < run - 1e-3; t += .5) g.box(a(t) - (open[0] ? .03 : 0), z(t) + (open[1] ? .03 : 0), t - (t ? 0 : .04), Math.min(t + .5, run), 0, COVER, r.covering, p[1] + t);
        if (r.kind !== 'flat') for (const [end, t] of [[open[0], lo], [open[1], hi]]) if (end) f.box(t - .015, t + .015, 0, run, -.03, RAFTER + .06, trim, 9);
      });
    }
    kit.with({ stage: ST.roofCover, key: 9, solid: false }, () => {
      const ea = r.endA ? la : la + r.tuck, eb = r.endB ? lb : lb - r.tuck;
      for (const p of [pr[0], pr[pr.length - 1]]) {
        if (r.kind === 'shed' && p === pr[1]) { kit.bar(place(ea, p[0], p[1] + .1), place(eb, p[0], p[1] + .1), .22, trim, 'box'); continue; }
        kit.bar(place(ea, p[0], p[1] + .08), place(eb, p[0], p[1] + .08), .19, trim, 'box');
        if (r.kind !== 'flat') kit.bar(place(ea, p[0] + Math.sign(p[0]) * .14, p[1] + .1), place(eb, p[0] + Math.sign(p[0]) * .14, p[1] + .1), .11, 'metal_roof');
      }
      if (r.kind === 'gable' || r.kind === 'gambrel') { const h = Math.max(...pr.map(p => p[1])) + lift(r.pitch * Math.PI / 180) + .05; kit.bar(place(la, 0, h), place(lb, 0, h), .16, r.covering); }
      if (r.kind === 'flat') for (const t of [la, lb]) kit.bar(place(t, pr[0][0], .1), place(t, pr[1][0], .1), .19, trim, 'box');
    });
    if (r.kind !== 'flat') gables(kit, b, r, place, pr, hl, hs, c, e);
  });
}

function gables(kit, b, r, place, pr, hl, hs, c, e) {
  const steep = roofHeightAtAcross(pr, hs);
  const outline = [[-hs, 0], [hs, 0]];
  if (steep > .01) outline.push([hs, steep]);
  for (let i = pr.length - 2; i > 0; i--) outline.push(pr[i]);
  const skin = (at, u, loops, outward) => {
    const w = nearWall(b, r.level, at), m = METHODS[w?.method || 'timber_frame'], ts = m.structure / 2, clad = w?.cladding || 'timber_cladding';
    const f = kit.frame(at, u, [0, 1, 0]), s = f.n[0] * outward[0] + f.n[2] * outward[2] > 0 ? 1 : -1;
    kit.with({ stage: ST.roofFrame, key: 2 }, () => f.poly(loops, -ts * s, ts * s, m.outer ? 'sheathing' : m.material, { course: .5 }));
    if (m.outer) kit.with({ stage: ST.cladding, key: 4, facing: 'out' }, () => f.poly(loops, ts * s, (ts + m.outer) * s, clad, { course: .65 }));
  };
  if (r.endA) skin(place(-hl, 0, 0), c, [outline], e.map(x => -x));
  if (r.endB) skin(place(hl, 0, 0), c, [outline], e);
  if (r.kind === 'shed') skin(place(0, hs, 0), e, [[[-hl, 0], [hl, 0], [hl, steep], [-hl, steep]]], c);
}
const roofHeightAtAcross = (pr, x) => { const [p, q] = pr.slice(-2); return p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); };

function nearWall(b, level, at) {
  let best = null, d = 1.5;
  for (const w of b.walls) if (w.level === level) { const r = projectToSegment(w.a, w.b, [at[0], at[2]]).distance; if (r < d) { d = r; best = w; } }
  return best;
}

function hipRoof(kit, r, place, hl, hs, c, e) {
  const t = Math.tan(r.pitch * Math.PI / 180), oh = r.overhang, S = hs + oh, run = S * Math.hypot(1, t), y0 = -oh * t;
  const reachA = r.endA ? -hl - oh : -hl, reachB = r.endB ? hl + oh : hl;
  const slope = (origin, u, inward, loop) => {
    const len = Math.hypot(1, t), v = [inward[0] / len, t / len, inward[2] / len];
    let f = kit.frame(origin, u, v), pts = loop;
    if (f.n[1] < 0) { f = kit.frame(origin, u.map(x => -x), v); pts = loop.map(p => [-p[0], p[1]]); }
    const xs = pts.map(p => p[0]), a = Math.min(...xs), z = Math.max(...xs);
    kit.with({ stage: ST.roofFrame, solid: false }, () => {
      const turned = [pts.map(p => [p[1], p[0]])], n = Math.max(1, Math.round((z - a) / .6));
      for (let i = 0; i <= n; i++) { const x = a + .04 + (z - a - .08) * i / n; for (const [p, q] of spans(turned, x)) f.box(x - .025, x + .025, p, q - RAFTER * t, 0, RAFTER, 'stud', x * .01); }
    });
    kit.with({ stage: ST.roofCover }, () => {
      const g = kit.frame([f.o[0], f.o[1] + lift(Math.atan(t)), f.o[2]], f.u, f.v);
      kit.with({ key: -2 }, () => g.poly([pts], -.02, 0, 'sheathing', { course: 1.2 }));
      g.poly([pts], 0, COVER, r.covering, { course: .5 });
      f.box(a, z, -.03, .0, -.02, RAFTER + .05, 'frame_white', 9);
    });
  };
  const topA = r.endA ? reachA + S : reachA, topB = r.endB ? reachB - S : reachB;
  for (const s of [-1, 1]) slope(place(0, s * S, y0), e, c.map(x => -x * s), [[r.endA ? reachA : reachA + r.tuck - oh, 0], [r.endB ? reachB : reachB - r.tuck + oh, 0], [topB, run], [topA, run]].filter((p, i, l) => i === 0 || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > .01));
  if (r.endA) slope(place(reachA, 0, y0), c, e, [[-S, 0], [S, 0], [0, run]]);
  if (r.endB) slope(place(reachB, 0, y0), c, e.map(x => -x), [[-S, 0], [S, 0], [0, run]]);
  kit.with({ stage: ST.roofCover, key: 9, solid: false }, () => {
    const up = lift(Math.atan(t)) + .05, h = hs * t + up;
    if (topB - topA > .05) kit.bar(place(topA, 0, h), place(topB, 0, h), .15, r.covering);
    for (const s of [-1, 1]) { if (r.endA) kit.bar(place(reachA, s * S, y0 + up), place(topA, 0, h), .15, r.covering); if (r.endB) kit.bar(place(reachB, s * S, y0 + up), place(topB, 0, h), .15, r.covering); }
  });
}

// ---------------------------------------------------------------- stairs, fittings, landscaping

function stair(kit, b, s) {
  const r = stairRect(b, s), H = b.heights[s.level], base = levelBase(b, s.level), [dx, dz] = r.dir, rise = H / r.steps, go = r.run / r.steps, w = s.width;
  const f = kit.frame([s.at[0], base, s.at[1]], [dx, 0, dz], [0, 1, 0]);
  kit.with({ el: s.id, stage: ST.floors, cls: 'stair' }, () => {
    for (let i = 0; i < r.steps; i++) {
      f.box(i * go - .025, (i + 1) * go, (i + 1) * rise - .035, (i + 1) * rise, -w / 2, w / 2, 'oak_floor');
      f.box(i * go, i * go + .018, i * rise, (i + 1) * rise - .035, -w / 2 + .02, w / 2 - .02, 'frame_white');
    }
    const len = Math.hypot(r.run, H), up = [dx * r.run / len, H / len, dz * r.run / len];
    for (const k of [-1, 1]) {
      const n = k * w / 2;
      const v = [-dx * H / len, r.run / len, -dz * H / len], g = kit.frame(f.at(0, 0, n), up, v);
      g.box(0, len, -.2, .06, k * 0, k * .035, 'frame_white');
      kit.with({ solid: false }, () => {
        for (let i = 0; i < r.steps; i++) f.box((i + .5) * go - .012, (i + .5) * go + .012, (i + 1) * rise, (i + 1) * rise + .88, n - .012 - k * .03, n + .012 - k * .03, 'frame_black');
        kit.bar(f.at(.5 * go, rise + .9, n - k * .03), f.at((r.steps - .5) * go, H + .9, n - k * .03), .05, 'door_oak');
      });
    }
  });
}

function item(kit, b, i) {
  const spec = ITEMS[i.kind], y = spec.outdoor ? 0 : levelBase(b, i.level), ceiling = levelBase(b, i.level) + b.heights[i.level] - FLOOR_DEPTH;
  if (spec.flora) return;                                        // planting is drawn by the renderer
  const c = Math.cos(i.yaw), s = Math.sin(i.yaw), k = i.scale;
  // Local coordinates: x to the right, y up, z towards the front of the piece.
  const at = (x, h, z) => [i.at[0] + (x * c + z * s) * k, y + h * k, i.at[1] + (-x * s + z * c) * k];
  kit.with({ el: i.id, level: i.level, stage: spec.outdoor ? ST.landscape : ST.fitout, cls: 'item' }, () => {
    const pen = {
      box: (x, h, z, w, t, d, mat, shape = 'box') => { const p = at(x, h, z); kit.box(p[0], p[1], p[2], w * k, t * k, d * k, mat, i.yaw, shape); },
      bar: (p, q, t, mat, shape) => kit.bar(at(...p), at(...q), t * k, mat, shape),
      light: (x, h, z) => kit.lights.push({ at: at(x, h, z), lumens: spec.lumens, el: i.id, level: i.level }),
      height: (ceiling - y) / k,
      roofTop: () => { let h = ceiling + .5; for (const r of b.roofs) if (i.at[0] > r.min[0] && i.at[0] < r.max[0] && i.at[1] > r.min[1] && i.at[1] < r.max[1]) h = Math.max(h, levelBase(b, r.level) + b.heights[r.level] + Math.max(...roofProfile(r).map(p => p[1]))); return (h - y) / k; },
      outside: fn => kit.with({ cls: 'roof', stage: ST.roofFrame }, fn),
      loose: fn => kit.with({ solid: false }, fn),
    };
    furnish(i.kind, pen);
  });
}

function surface(kit, s) {
  const x = (s.min[0] + s.max[0]) / 2, z = (s.min[1] + s.max[1]) / 2, w = s.max[0] - s.min[0], d = s.max[1] - s.min[1];
  kit.with({ el: s.id, stage: ST.landscape, cls: 'surface' }, () => {
    if (s.pool) {
      const t = .35;
      for (const k of [-1, 1]) { kit.box(x + k * (w / 2 - t / 2), .03, z, t, .06, d, s.material); kit.box(x, .03, z + k * (d / 2 - t / 2), w - 2 * t, .06, t, s.material); }
      kit.box(x, .012, z, w - 2 * t, .012, d - 2 * t, 'water');
      return;
    }
    const deck = s.material === 'decking', h = deck ? .14 : s.material === 'planting_bed' ? .1 : .035, n = Math.max(1, Math.round(w / 1.2));
    for (let i = 0; i < n; i++) kit.box(s.min[0] + (i + .5) * w / n, h / 2 - .01, z, w / n, h + .02, d, s.material);
    if (s.material === 'planting_bed') for (const k of [-1, 1]) { kit.box(x + k * w / 2, .07, z, .05, .16, d + .05, 'rubble_stone'); kit.box(x, .07, z + k * d / 2, w + .05, .16, .05, 'rubble_stone'); }
  });
}
export const isMaterial = id => Object.hasOwn(MATERIALS, id);
