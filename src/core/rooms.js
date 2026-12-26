// Finds the enclosed rooms on a storey from the walls alone, so rooms never have to be declared.
import { dist2, dot2, len2, pointInPolygon, polygonArea, sub2 } from './math.js';

const JOIN = .02;   // ends closer than this are the same corner

function splitWalls(walls) {
  const nodes = [], edges = [];
  const node = p => {
    let i = nodes.findIndex(n => dist2(n, p) < JOIN);
    if (i < 0) i = nodes.push([p[0], p[1]]) - 1;
    return i;
  };
  walls.forEach((w, i) => {
    const d = sub2(w.b, w.a), l = len2(d);
    if (l < JOIN) return;
    const cuts = [0, l];
    walls.forEach((o, j) => {
      if (i === j) return;
      const e = sub2(o.b, o.a), k = d[0] * e[1] - d[1] * e[0], r = sub2(o.a, w.a);
      if (Math.abs(k) > 1e-9) {
        const t = (r[0] * e[1] - r[1] * e[0]) / k, s = (r[0] * d[1] - r[1] * d[0]) / k, tol = JOIN / len2(e);
        if (t > -JOIN / l && t < 1 + JOIN / l && s > -tol && s < 1 + tol) cuts.push(Math.min(l, Math.max(0, t * l)));
      }
      for (const p of [o.a, o.b]) {
        const t = dot2(sub2(p, w.a), d) / l;
        if (t > 0 && t < l && dist2(p, [w.a[0] + d[0] * t / l, w.a[1] + d[1] * t / l]) < JOIN) cuts.push(t);
      }
    });
    cuts.sort((a, b) => a - b);
    for (let c = 1; c < cuts.length; c++) {
      if (cuts[c] - cuts[c - 1] < JOIN) continue;
      const at = t => node([w.a[0] + d[0] * t / l, w.a[1] + d[1] * t / l]);
      const from = at(cuts[c - 1]), to = at(cuts[c]);
      if (from !== to && !edges.some(e => (e.from === from && e.to === to) || (e.from === to && e.to === from)))
        edges.push({ from, to, wall: w.id, t0: cuts[c - 1], t1: cuts[c] });
    }
  });
  return { nodes, edges };
}

export function detectRooms(building, level) {
  const walls = building.walls.filter(w => w.level === level);
  let { nodes, edges } = splitWalls(walls);
  // Walls that lead nowhere cannot bound a room.
  for (let changed = true; changed;) {
    const degree = new Map();
    for (const e of edges) for (const n of [e.from, e.to]) degree.set(n, (degree.get(n) || 0) + 1);
    const kept = edges.filter(e => degree.get(e.from) > 1 && degree.get(e.to) > 1);
    changed = kept.length !== edges.length;
    edges = kept;
  }
  const half = [];
  for (const e of edges) {
    half.push({ from: e.from, to: e.to, e, side: 1, twin: half.length + 1 });
    half.push({ from: e.to, to: e.from, e, side: -1, twin: half.length - 1 });
  }
  const around = new Map();
  half.forEach((h, i) => {
    h.angle = Math.atan2(nodes[h.to][1] - nodes[h.from][1], nodes[h.to][0] - nodes[h.from][0]);
    if (!around.has(h.from)) around.set(h.from, []);
    around.get(h.from).push(i);
  });
  for (const list of around.values()) list.sort((a, b) => half[a].angle - half[b].angle);

  const faces = [];
  half.forEach((_, start) => {
    if (half[start].seen) return;
    const loop = [];
    for (let i = start; !half[i].seen;) {
      half[i].seen = true;
      loop.push(half[i]);
      const list = around.get(half[i].to), k = list.indexOf(half[i].twin);
      i = list[(k + list.length - 1) % list.length];
    }
    const outline = loop.map(h => nodes[h.from]);
    faces.push({ outline, loop, area: polygonArea(outline) });
  });

  const rooms = faces.filter(f => f.area > .3).map(f => ({
    level, outline: f.outline, holes: [], area: f.area, tag: null,
    edges: f.loop.map(h => ({ wall: h.e.wall, t0: h.e.t0, t1: h.e.t1, side: h.side })),
  }));
  // A detached group of walls standing inside a room takes its floor area out of that room.
  for (const f of faces) {
    if (f.area >= -.3) continue;
    const host = rooms.filter(r => !r.outline.some(p => f.outline.includes(p)) && pointInPolygon(r.outline, f.outline[0]))
      .sort((a, b) => a.area - b.area)[0];
    if (!host) continue;
    host.holes.push(f.outline);
    host.area += f.area;
    host.edges.push(...f.loop.map(h => ({ wall: h.e.wall, t0: h.e.t0, t1: h.e.t1, side: h.side })));
  }
  for (const r of rooms) r.tag = building.rooms.find(t => t.level === level && inRoom(r, t.at)) || null;
  return rooms;
}

export const inRoom = (room, p) => pointInPolygon(room.outline, p) && !room.holes.some(h => pointInPolygon(h, p));
