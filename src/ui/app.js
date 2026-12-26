import * as THREE from 'three';
import * as B from '../core/building.js';
import { FOOTINGS, FORMS, ITEMS, MATERIALS, METHODS, OPENINGS, ROOFS, STAGES } from '../core/catalogue.js';
import { construct } from '../core/construct.js';
import { estimate, inspect } from '../core/estimate.js';
import { clamp, dist2 } from '../core/math.js';
import { cleanPlot, describePlot, PLOT_HALF } from '../core/plot.js';
import { detectRooms, inRoom } from '../core/rooms.js';
import { sampleRanch } from '../core/sample.js';
import { Engine, QUALITY } from '../render/engine.js';
import { shared, waiting } from '../render/materials.js';
import { onPlane, Orbit, pick, rayFrom } from './orbit.js';
import { Walker } from './walk.js';

const $ = id => document.getElementById(id), KEY = 'design-build:v1', LOOKS = 'design-build:quality';
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (v !== undefined) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return e; };
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };
const ICON = { undo: 'M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6', redo: 'm15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6', up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', menu: 'M5 7h14M5 12h14M5 17h14',
  plot: 'M3 18 9 8l4 6 2-3 6 7zM17 6.5a1.5 1.5 0 1 0 .01 0', build: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6', fit: 'M5 12V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M3 12h3v4h12v-4h3v7H3z', land: 'M12 21v-7M12 14c-4 0-6-2.500-6-5.500S9 3 12 3s6 2.500 6 5.500-2 5.500-6 5.500z', time: 'M12 7v5l3 2M12 3a9 9 0 1 0 .01 0', walk: 'M13 5a1.500 1.500 0 1 0-.01 0M9 21l2.500-6L9 12.500l1-4.500 3 1 2.500 3M13 15l2 6M10 8l-3 3' };

const MODES = [['plot', 'Plot'], ['build', 'Build'], ['fit', 'Fit out'], ['land', 'Garden'], ['time', 'Replay'], ['walk', 'Walk']];
const INDOOR = new Set(['room', 'wall', 'opening', 'stairs', 'item', 'paint', 'footing']);
const money = v => v >= 1e6 ? `$${(v / 1e6).toFixed(2)}m` : v < 1000 ? `$${Math.ceil(v / 10) * 10}` : `$${Math.round(v / 1000)}k`, weeks = v => `${Math.max(1, Math.round(v))} wk`;

let b, built, history = new B.History(), mode = 'build', tool = null, level = 0, cut = false, selected = null, progress = 12, playing = false, walking = false, dirty = 0, fitGroup = 'Kitchen', crew = 4;
const opts = { method: 'timber_frame', cladding: 'timber_cladding', opening: 'window', footing: 'strip', roof: 'gable', covering: 'slate', pitch: 35, item: null, form: 'box', formMat: 'concrete', formSize: [2, 2, 2], formY: 0, ground: 'paving', floor: 'oak_floor', walls: 'plaster_white', paint: 'floor', turn: 0 };

let quality = QUALITY[read(LOOKS)] ? read(LOOKS) : matchMedia('(pointer: coarse)').matches ? 'balanced' : 'best';
const canvas = $('view');
let engine, orbit; const walker = new Walker();
function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { localStorage.setItem(k, v); } catch { /* private browsing: carry on without saving */ } }

// ---------------------------------------------------------------- changes to the design

function change(fn, silent) { history.push(b); const r = fn(); if (r === null || r === false || (Array.isArray(r) && !r.length)) { history.past.pop(); if (!silent) hint(typeof silent === 'string' ? silent : 'That does not fit there.'); return null; } refresh(); return r; }
function refresh() {
  if (selected && !B.find(b, selected)) selected = null;
  built = construct(b); applyHidden(); engine.setBuilding(b, built); mark(); totals(); sheet();
  $('undo').disabled = !history.past.length; $('redo').disabled = !history.future.length;
  clearTimeout(dirty); dirty = setTimeout(() => write(KEY, B.save(b)), 400);
}
function totals() { const e = estimate(b, crew); $('cost').textContent = e.cost ? `${money(e.cost)}, ${weeks(e.totalWeeks)}` : 'Cost'; }
function travel(way) { const n = history[way](b); if (!n) return; const old = JSON.stringify(b.plot); b = n; if (JSON.stringify(b.plot) !== old) engine.setPlot(b.plot); refresh(); tray(); }
function applyHidden() { const l = level, on = cut && !walking; engine.hidden = p => on && (p.level > l || p.cls === 'scaffold' || p.cls === 'roof' && p.level >= l || p.cls === 'ceiling' && p.level === l); }
function setCut(on) { cut = on; $('cut').setAttribute('aria-pressed', on); applyHidden(); if (built) { engine.show(); engine.relight(); mark(); } }
function setLevel(l) { level = clamp(l, 0, B.MAX_LEVELS - 1); $('level-name').textContent = `Level ${level + 1}`; $('level-down').disabled = !level; $('level-up').disabled = level === B.MAX_LEVELS - 1; orbit.goal.y = B.levelBase(b, level) + 1.4; applyHidden(); if (built) { engine.show(); engine.relight(); } mark(); grid(); }
function setTool(t) {
  tool = t; draft = null; if (t) { selected = null; sheet(); if (INDOOR.has(t)) setCut(true); else if (t !== 'form') setCut(false); hint(HELP[t]); }
  mark(); grid(); tray();
}
const HELP = { room: 'Drag from corner to corner to build a room', wall: 'Drag to draw a wall', opening: 'Tap a wall to place it', stairs: 'Tap where the stairs start', item: 'Tap to place it. Drag to look around', paint: 'Tap a room to finish it', footing: 'Drag along the ground. Tap for a pad or pile', roof: 'Drag from corner to corner to cover an area', form: 'Tap the ground, or the top of something', surface: 'Drag from corner to corner', pool: 'Drag from corner to corner to dig a pool' };
const DRAW = new Set(['room', 'wall', 'surface', 'pool', 'roof', 'footing']);

// ---------------------------------------------------------------- markers drawn over the scene

const orange = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a2b').multiplyScalar(2.4), depthTest: false, transparent: true, opacity: .95 }), cube = new THREE.BoxGeometry(), faint = new THREE.LineBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.5), transparent: true, opacity: .22, depthWrite: false });
let gridLines = null, draft = null;
function bar(a, c, y, t = .06) { const m = new THREE.Mesh(cube, orange), l = Math.hypot(c[0] - a[0], c[1] - a[1]); m.position.set((a[0] + c[0]) / 2, y, (a[1] + c[1]) / 2); m.rotation.y = -Math.atan2(c[1] - a[1], c[0] - a[0]); m.scale.set(l + t, t, t); m.renderOrder = 9; return m; }
const loop = (p, y, t) => p.map((q, i) => bar(q, p[(i + 1) % p.length], y, t)), corners = (a, c) => [[a[0], a[1]], [c[0], a[1]], [c[0], c[1]], [a[0], c[1]]];
function mark() {
  if (!engine) return; const g = engine.marks; g.clear(); const y = B.levelBase(b, level) + .05; $('measure').hidden = true;
  if (draft?.to) {
    const { from, to } = draft, thick = Math.max(.05, orbit.now.dist * .0035); g.add(...(tool === 'wall' || tool === 'footing' && opts.footing === 'strip' ? [bar(from, to, y, thick)] : loop(corners(from, to), y, thick)));
    const w = Math.abs(to[0] - from[0]), d = Math.abs(to[1] - from[1]), m = $('measure'); m.textContent = tool === 'wall' || tool === 'footing' && opts.footing === 'strip' ? `${dist2(from, to).toFixed(2)} m` : `${w.toFixed(2)} x ${d.toFixed(2)} m`; m.hidden = false; m.style.left = draft.x + 'px'; m.style.top = draft.y + 'px'; return;
  }
  const hit = selected && B.find(b, selected); if (!hit || walking) return; const e = hit.element, t = Math.max(.03, orbit.now.dist * .0022);
  if (hit.list === 'rooms') { const r = detectRooms(b, e.level).find(q => inRoom(q, e.at)); if (r) g.add(...loop(r.outline, B.levelBase(b, e.level) + .05, t)); }
  else if (hit.list === 'items') { const s = ITEMS[e.kind], c = Math.cos(e.yaw), n = Math.sin(e.yaw), k = e.scale / 2, base = s.outdoor ? .05 : B.levelBase(b, e.level) + .03; g.add(...loop([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [e.at[0] + (x * s.w * c + z * s.d * n) * k, e.at[1] + (-x * s.w * n + z * s.d * c) * k]), base, t)); }
  else {
    const box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (const p of built.parts) if (p.el === e.id && p.until > 12) for (let i = 0; i < 3; i++) { const h = (Math.abs(p.ax[i]) * p.s[0] + Math.abs(p.ay[i]) * p.s[1] + Math.abs(p.az[i]) * p.s[2]) / 2; box[0][i] = Math.min(box[0][i], p.c[i] - h); box[1][i] = Math.max(box[1][i], p.c[i] + h); }
    if (box[0][0] < 1e8) { const c = corners([box[0][0], box[0][2]], [box[1][0], box[1][2]]); g.add(...loop(c, box[0][1], t), ...loop(c, box[1][1], t)); }
  }
}
function grid() {
  if (!gridLines) { const p = []; for (let i = -PLOT_HALF; i <= PLOT_HALF; i++) p.push(i, 0, -PLOT_HALF, i, 0, PLOT_HALF, -PLOT_HALF, 0, i, PLOT_HALF, 0, i); gridLines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), faint); engine.scene.add(gridLines); }
  gridLines.visible = !!tool && DRAW.has(tool) && !walking; gridLines.position.y = (level ? B.levelBase(b, level) : 0) + .04;
}
let hintTimer; function hint(t) { if (!t) return; $('hint').textContent = t; $('hint').classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => $('hint').classList.remove('show'), 2600); }

// ---------------------------------------------------------------- pointing and drawing

const snap = v => Math.round(v * 4) / 4, touches = new Map(); let gesture = null, lastTap = 0;
const planeY = () => tool === 'surface' || tool === 'pool' || tool === 'item' && ITEMS[opts.item]?.outdoor ? 0 : B.levelBase(b, level);
function ground(e, y = planeY()) { const p = onPlane(rayFrom(engine.camera, e.clientX, e.clientY, innerWidth, innerHeight), y); return p && p.map(v => clamp(v, -PLOT_HALF, PLOT_HALF)); }
function snapped(p, from) {
  if (tool === 'surface' || tool === 'pool') return p.map(snap);
  let best = null; for (const w of b.walls) for (const q of [w.a, w.b]) if (w.level === level || w.level === level - 1) { const d = dist2(q, p); if (d < .45 && (!best || d < best.d)) best = { d, q }; }
  if (best) return [...best.q];
  let q = p.map(snap); if (from && (tool === 'wall' || tool === 'footing' && opts.footing === 'strip')) { const dx = Math.abs(p[0] - from[0]), dz = Math.abs(p[1] - from[1]); if (dz < dx * .16) q[1] = from[1]; else if (dx < dz * .16) q[0] = from[0]; }
  return q;
}
const standing = () => [...engine.meshes.values()].filter(m => m.visible).flatMap(m => m.userData.parts);
function hitTest(e) {
  const r = rayFrom(engine.camera, e.clientX, e.clientY, innerWidth, innerHeight), extra = b.items.filter(i => ITEMS[i.kind].flora).map(i => { const s = ITEMS[i.kind], k = i.scale; return { c: [i.at[0], s.h * k / 2, i.at[1]], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1], s: [s.w * k * .6, s.h * k, s.d * k * .6], el: i.id, cls: 'item' }; });
  return pick(r, [...standing(), ...extra]);
}

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (document.activeElement !== document.body) document.activeElement?.blur?.();
  if (walking) { gesture = { kind: 'look' }; if (e.pointerType === 'mouse') canvas.requestPointerLock?.()?.catch?.(() => { }); return; }
  if (touches.size === 2) { draft = null; mark(); gesture = { kind: 'pinch', ...pinch() }; return; }
  if (touches.size > 2) return;
  gesture = { kind: 'press', x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey };
  if (e.button === 0 && !e.shiftKey && DRAW.has(tool)) { const p = ground(e); if (p) { const from = snapped(p); draft = { from, to: null, x: e.clientX, y: e.clientY }; gesture.kind = 'draw'; } }
  else if (e.button === 0 && !tool && selected) { const hit = B.find(b, selected); if (['items', 'forms', 'stairs'].includes(hit?.list) && hitTest(e)?.part.el === selected) { const y = hit.list === 'items' && ITEMS[hit.element.kind].outdoor ? 0 : B.levelBase(b, hit.element.level || 0), p = ground(e, y); if (p) gesture = { ...gesture, kind: 'move', el: hit.element, y, off: [hit.element.at[0] - p[0], hit.element.at[1] - p[1]], before: B.save(b) }; } }
});
const pinch = () => { const [a, c] = [...touches.values()]; return { cx: (a.x + c.x) / 2, cy: (a.y + c.y) / 2, d: Math.hypot(a.x - c.x, a.y - c.y), a: Math.atan2(c.y - a.y, c.x - a.x) }; };
canvas.addEventListener('pointermove', e => {
  if (walking) { const t = touches.get(e.pointerId), locked = document.pointerLockElement === canvas; if (!t && !locked) return; const dx = locked ? e.movementX : e.clientX - t.x, dy = locked ? e.movementY : e.clientY - t.y; if (t) { t.x = e.clientX; t.y = e.clientY; } const k = locked ? .0023 : -.0048; walker.yaw -= dx * k; walker.pitch = clamp(walker.pitch - dy * k, -1.4, 1.4); return; }
  const t = touches.get(e.pointerId); if (!t || !gesture) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
  if (gesture.kind === 'pinch' && touches.size === 2) { const n = pinch(); orbit.pan((n.cx - gesture.cx), (n.cy - gesture.cy)); orbit.zoom(gesture.d / n.d); let a = n.a - gesture.a; if (Math.abs(a) < 1) orbit.twist(a); Object.assign(gesture, n); return; }
  const far = Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 7;
  if (gesture.kind === 'draw') { const p = ground(e); if (p && far) { draft.to = snapped(p, draft.from); draft.x = e.clientX; draft.y = e.clientY; mark(); } return; }
  if (gesture.kind === 'move') { const p = ground(e, gesture.y); if (p && (far || gesture.moved)) { gesture.moved = true; const q = [p[0] + gesture.off[0], p[1] + gesture.off[1]].map(v => Math.round(clamp(v, -PLOT_HALF, PLOT_HALF) * 20) / 20); gesture.el.at = q; if (!gesture.wait) { gesture.wait = true; requestAnimationFrame(() => { if (gesture) gesture.wait = false; built = construct(b); engine.setBuilding(b, built); mark(); }); } } return; }
  if (gesture.kind === 'press' && far) gesture.kind = 'orbit';
  if (gesture.kind === 'orbit') { if (gesture.button === 1 || gesture.shift || gesture.button === 2 && orbit.plan) orbit.pan(dx, dy); else orbit.turn(dx, dy); }
});
function lift(e) {
  if (!touches.delete(e.pointerId) || walking) { gesture = null; return; }
  const g = gesture; if (touches.size) { gesture = { kind: 'ended' }; return; } gesture = null; if (!g) return;
  if (e.type === 'pointercancel') { draft = null; mark(); return; }
  if (g.kind === 'draw') { const d = draft; draft = null; if (d?.to) finishDraw(d.from, d.to); else if (tool === 'footing' && ['pad', 'pile'].includes(opts.footing)) change(() => B.addFooting(b, opts.footing, d.from, d.from)); mark(); return; }
  if (g.kind === 'move') { if (g.moved) { history.push(JSON.parse(g.before)); refresh(); } return; }
  if (g.kind === 'press' && g.button === 0) tap(e);
}
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('contextmenu', e => e.preventDefault());
// A tap can open a panel under the finger. Without this the same tap would also press whatever button lands there.
// The browser would also treat a drag as a scroll, and swallow the next tap to stop it.
for (const t of ['touchstart', 'touchmove', 'touchend']) canvas.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!walking) orbit.zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0018)); }, { passive: false });

function finishDraw(a, c) {
  if (tool === 'room') { const n = b.rooms.filter(r => /^Room \d+$/.test(r.name)).length + 1; const t = change(() => B.addRoom(b, level, a, c, opts.method, opts.cladding, `Room ${n}`, { floor: opts.floor, walls: opts.walls }), 'Rooms need to be at least 1 m each way.'); if (t) { selected = t.id; sheet(); mark(); } }
  else if (tool === 'wall') change(() => B.addWall(b, level, a, c, opts.method, opts.cladding), 'There is already a wall there, or it is too short.');
  else if (tool === 'surface' || tool === 'pool') change(() => B.addSurface(b, a, c, opts.ground, tool === 'pool'));
  else if (tool === 'footing') change(() => B.addFooting(b, opts.footing, a, c));
  else if (tool === 'roof') change(() => {
    const min = [Math.min(a[0], c[0]), Math.min(a[1], c[1])], max = [Math.max(a[0], c[0]), Math.max(a[1], c[1])]; if (max[0] - min[0] < 1 || max[1] - min[1] < 1) return null;
    const r = { id: b.nextId++, level, kind: opts.roof, min, max, alongX: max[0] - min[0] >= max[1] - min[1], pitch: opts.pitch, overhang: .5, endA: true, endB: true, covering: opts.covering }; b.roofs.push(r); return r;
  });
}

function tap(e) {
  const p = ground(e), double = e.timeStamp - lastTap < 330; lastTap = e.timeStamp;
  if (tool === 'opening') { const h = hitTest(e), q = h?.part.cls === 'wall' ? [h.at[0], h.at[2]] : p, w = q && B.nearestWall(b, level, q, .9); if (!w) return hint('Tap closer to a wall on this level'); const o = change(() => B.addOpening(b, w.wall.id, opts.opening, Math.round(w.at * 10) / 10)); if (o) { selected = o.id; sheet(); mark(); } return; }
  if (tool === 'item' && opts.item) { const at = p && place(opts.item, p); if (at) { const i = change(() => B.addItem(b, level, opts.item, at.at, at.yaw)); if (i) { selected = i.id; sheet(); mark(); } } return; }
  if (tool === 'stairs') { const s = p && change(() => B.addStair(b, level, p.map(snap), opts.turn)); if (s) { selected = s.id; sheet(); mark(); } return; }
  if (tool === 'form') { const h = hitTest(e), y = h && h.part.cls === 'form' ? h.at[1] : 0, q = h && h.part.cls === 'form' ? [h.at[0], h.at[2]] : ground(e, 0); const f = q && change(() => B.addForm(b, opts.form, q.map(snap), Math.round(y * 20) / 20, opts.formSize, opts.formMat)); if (f) { selected = f.id; sheet(); mark(); } return; }
  if (tool === 'paint') { const r = p && detectRooms(b, level).find(q => inRoom(q, p)); if (!r) return hint('Tap inside a room on this level'); change(() => B.tagRoom(b, level, p, opts.paint === 'floor' ? { floor: opts.floor } : { walls: opts.walls })); return; }
  if (tool) return;
  const h = hitTest(e); let id = h?.part.el || null;
  if (h && (h.part.cls === 'floor' || h.part.cls === 'ceiling')) { const r = detectRooms(b, h.part.level).find(q => inRoom(q, [h.at[0], h.at[2]])); if (r) { if (!r.tag) { B.tagRoom(b, h.part.level, [h.at[0], h.at[2]], {}); built = construct(b); } id = detectRooms(b, h.part.level).find(q => inRoom(q, [h.at[0], h.at[2]]))?.tag?.id; } }
  const kind = id && B.find(b, id)?.list; if (double && h) { const r = detectRooms(b, level).find(q => inRoom(q, [h.at[0], h.at[2]])); if (r) { zoomRoom(r); id = r.tag?.id || id; } }
  if (kind === 'openings' && id === selected) { const o = B.find(b, id).element; if (o.kind === 'door' || o.kind === 'sliding_door' || o.kind === 'garage_door') change(() => { o.open = !o.open; return o; }); }
  selected = id; sheet(); mark();
}

// Furniture that belongs against a wall turns its back to the nearest one.
function place(kind, p) {
  const s = ITEMS[kind]; if (s.outdoor || s.w === s.d) return { at: p.map(v => Math.round(v * 20) / 20), yaw: opts.turn * Math.PI / 2 };
  const w = B.nearestWall(b, level, p, Math.max(.9, s.d)); if (!w) return { at: p.map(v => Math.round(v * 20) / 20), yaw: opts.turn * Math.PI / 2 };
  const l = B.wallLength(w.wall), u = [(w.wall.b[0] - w.wall.a[0]) / l, (w.wall.b[1] - w.wall.a[1]) / l], q = [w.wall.a[0] + u[0] * w.at, w.wall.a[1] + u[1] * w.at], n = [-u[1], u[0]], side = (p[0] - q[0]) * n[0] + (p[1] - q[1]) * n[1] >= 0 ? 1 : -1, m = METHODS[w.wall.method], off = m.structure / 2 + m.inner + s.d / 2 + .02;
  return { at: [q[0] + n[0] * side * off, q[1] + n[1] * side * off], yaw: Math.atan2(n[0] * side, n[1] * side) };
}
function zoomRoom(r) { const xs = r.outline.map(p => p[0]), zs = r.outline.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs); setCut(true); orbit.setPlan(false); $('plan').setAttribute('aria-pressed', false); orbit.fly({ x: (Math.max(...xs) + Math.min(...xs)) / 2, z: (Math.max(...zs) + Math.min(...zs)) / 2, y: B.levelBase(b, r.level) + .6, dist: Math.max(w, d) * 1.45 + 1.5, pitch: .92, yaw: orbit.goal.yaw }); }

// ---------------------------------------------------------------- panels

const chip = (label, on, act) => el('button', { className: 'chip', type: 'button', 'aria-pressed': !!on, onclick: act }, label);
const row = (...k) => el('div', { className: 'row' }, ...k), h3 = t => el('h3', {}, t), note = t => el('p', { className: 'note' }, t);
const swatches = (uses, current, act) => row(...Object.entries(MATERIALS).filter(([, m]) => uses.includes(m.use)).map(([id, m]) => { const i = el('i'); i.style.backgroundColor = m.color; if (m.tex) i.style.backgroundImage = `url("${new URL(`../../assets/textures/${m.tex}_c.webp`, import.meta.url).href}")`; return el('button', { className: 'swatch', type: 'button', 'aria-pressed': id === current, onclick: () => act(id) }, i, m.name); }));
function slider(id, label, min, max, step, value, show, input, done) { const o = el('output', {}, show(value)), i = el('input', { type: 'range', id, min, max, step }); i.value = value; i.oninput = () => { o.textContent = show(+i.value); input?.(+i.value); }; i.onchange = () => done?.(+i.value); return el('div', { className: 'field' }, el('label', { htmlFor: id }, label), i, o); }
const clock = h => `${Math.floor(h)}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;

const PANELS = {
  plot() {
    const text = el('textarea', { id: 'describe', rows: 3, placeholder: 'A block near a forest with a river running by', value: b.plot.description || '' }), go = el('button', { className: 'go', type: 'button' }, 'Lay out this plot');
    text.setAttribute('aria-label', 'Describe your plot'); go.onclick = () => newPlot(text.value.trim(), go);
    return [h3('Describe your plot'), text, el('div', { className: 'row' }, go),
      row(...['Wyoming ranch by a river', 'Clearing in a pine forest', 'Lakeside with rolling hills', 'Beach block at sunset', 'Desert mesa at dawn', 'Snowy alpine valley'].map(t => chip(t, false, () => { text.value = t; newPlot(t, go); }))),
      slider('hour', 'Time', 5, 22, .25, b.plot.hour, clock, light, v => light(v, true)), slider('cloud', 'Cloud', 0, 1, .05, b.plot.cloud, v => `${Math.round(v * 100)}%`, null, v => { b.plot.cloud = v; engine.setTime(b.plot.hour); refresh(); })];
  },
  build() {
    const T = [['room', 'Room'], ['wall', 'Wall'], ['footing', 'Footings'], ['opening', 'Doors and windows'], ['stairs', 'Stairs'], ['roof', 'Roof'], ['form', 'Free-form']];
    const out = [row(...T.map(([t, n]) => chip(n, tool === t, () => setTool(tool === t ? null : t))))], set = (k, after) => v => { opts[k] = v; after?.(v); tray(); };
    if (tool === 'room' || tool === 'wall') out.push(h3('Building method'), row(...Object.entries(METHODS).map(([id, m]) => chip(m.name, opts.method === id, () => { opts.method = id; opts.cladding = m.cladding; tray(); }))), note(METHODS[opts.method].note), METHODS[opts.method].outer ? h3('Outside finish') : null, METHODS[opts.method].outer ? swatches(['cladding'], opts.cladding, set('cladding')) : null);
    else if (tool === 'footing') out.push(row(...Object.entries(FOOTINGS).map(([id, f]) => chip(f.name, opts.footing === id, () => { opts.footing = id; tray(); }))), note(FOOTINGS[opts.footing].note), row(el('button', { className: 'go', type: 'button', onclick: () => { change(() => { B.autoFootings(b, opts.footing); return b.footings; }, 'Draw some walls first.'); } }, 'Put them under every wall')), note('Footings sit underground. Use Replay to watch them go in.'));
    else if (tool === 'opening') out.push(row(...Object.entries(OPENINGS).map(([id, o]) => chip(o.name, opts.opening === id, () => { opts.opening = id; tray(); }))));
    else if (tool === 'stairs') out.push(row(...['East', 'South', 'West', 'North'].map((n, i) => chip(`Up to the ${n.toLowerCase()}`, opts.turn === i, () => { opts.turn = i; tray(); }))));
    else if (tool === 'roof') out.push(row(...Object.entries(ROOFS).map(([id, r]) => chip(r.name, opts.roof === id, () => { opts.roof = id; opts.pitch = r.pitch; tray(); }))), opts.roof !== 'flat' ? slider('pitch', 'Pitch', 5, 60, 1, opts.pitch, v => `${v}°`, v => { opts.pitch = v; }) : null, swatches(['roofing'], opts.covering, set('covering')), row(el('button', { className: 'go', type: 'button', onclick: () => change(() => { B.autoRoof(b, opts.roof, opts.covering, opts.pitch); return b.roofs; }, 'Build a closed room first.') }, 'Roof the whole building'), chip('Remove all roofs', false, () => change(() => { if (!b.roofs.length) return null; b.roofs = []; return true; }, 'There are no roofs yet.'))));
    else if (tool === 'form') out.push(row(...Object.entries(FORMS).map(([id, f]) => chip(f.name, opts.form === id, () => { opts.form = id; tray(); }))), ...['Width', 'Height', 'Depth'].map((n, i) => slider('form' + i, n, .1, 20, .1, opts.formSize[i], v => `${v.toFixed(1)} m`, v => { opts.formSize[i] = v; })), swatches(['structure', 'cladding', 'roofing'], opts.formMat, set('formMat')));
    else out.push(note(b.walls.length ? 'Pick a tool, or tap any part of the building to change it. Double-tap a room to zoom in.' : 'Start with Room: drag a rectangle on the ground.'));
    return out;
  },
  fit() {
    const groups = [...new Set(Object.values(ITEMS).filter(i => !i.outdoor).map(i => i.group))], paint = tool === 'paint';
    return [row(chip('Finishes', paint, () => setTool(paint ? null : 'paint')), ...groups.map(g => chip(g, !paint && fitGroup === g, () => { fitGroup = g; if (tool === 'paint') tool = null; tray(); }))),
      ...(paint ? [row(chip('Floor', opts.paint === 'floor', () => { opts.paint = 'floor'; tray(); }), chip('Walls', opts.paint === 'walls', () => { opts.paint = 'walls'; tray(); })), swatches([opts.paint === 'floor' ? 'floor' : 'interior'], opts[opts.paint], v => { opts[opts.paint] = v; tray(); }), note('Pick a finish, then tap a room.')] : [things(i => !i.outdoor && i.group === fitGroup), note('Pick something, then tap where it goes. Pieces turn their backs to the nearest wall.')])];
  },
  land: () => [h3('Ground'), row(chip('Paving and beds', tool === 'surface', () => setTool(tool === 'surface' ? null : 'surface')), chip('Pool', tool === 'pool', () => setTool(tool === 'pool' ? null : 'pool'))), tool === 'surface' || tool === 'pool' ? swatches(['ground'], opts.ground, v => { opts.ground = v; tray(); }) : null, h3('Planting and outdoors'), things(i => i.outdoor)],
  time() {
    const s = Math.min(11, Math.floor(progress)), e = estimate(b, crew), done = e.weeks.slice(0, s).reduce((x, y) => x + y, 0) + e.weeks[s] * Math.min(1, progress - s);
    return [el('div', { className: 'stages' }, el('b', { id: 'stage-name' }, STAGES[s]), el('span', { id: 'stage-week' }, `Week ${Math.ceil(done)} of ${Math.ceil(e.totalWeeks)}`)), slider('progress', 'Progress', 0, 12, .02, progress, v => `${Math.round(v / .12)}%`, v => { playing = false; setProgress(v); }),
      row(el('button', { className: 'go', type: 'button', id: 'play', onclick: () => { if (progress >= 12) setProgress(0); playing = !playing; tray(); } }, playing ? 'Pause' : 'Play the build'), chip('Walk through it now', false, () => startWalk())), row(...STAGES.map((n, i) => chip(n, i === s, () => { playing = false; setProgress(Math.min(12, i + .97)); tray(); })))];
  },
};
const things = test => row(...Object.entries(ITEMS).filter(([, i]) => test(i)).map(([id, i]) => chip(i.name, tool === 'item' && opts.item === id, () => { const off = tool === 'item' && opts.item === id; opts.item = off ? null : id; setTool(off ? null : 'item'); if (i.outdoor) setCut(false); })));
let shut = false;
// Which part of the screen is clear of panels, as fractions: the camera and the hints use it.
function clearView() {
  const t = $('tray').getBoundingClientRect(), s = $('sheet').hidden ? null : $('sheet').getBoundingClientRect(), W = innerWidth, H = innerHeight, top = 56; let l = 0, r = W, low = H;
  for (const q of [t, s]) if (q?.width) { if (q.width > W * .8) low = Math.min(low, q.top); else if (q.left < W / 2) l = Math.max(l, q.right); else r = Math.min(r, q.left); }
  if (r - l < W * .2) { l = 0; r = W; } if (W < 640 || H < 480) low = Math.min(low, H - $('tabs').offsetHeight); if (low - top < H * .2) low = H;
  orbit.free = [l / W, top / H, (r - l) / W, (low - top) / H]; const h = $('hint').style; h.left = `${(l + r) / 2}px`; h.bottom = `${H - low + 12}px`; h.maxWidth = `${r - l - 24}px`;
}
function tray() { const keep = [...$('tray').querySelectorAll('.row')].map(r => r.scrollLeft), top = $('tray').scrollTop, g = el('button', { className: 'grab', type: 'button', 'aria-label': 'Show or hide tools' }); g.onclick = () => { shut = !shut; $('tray').classList.toggle('shut', shut); clearView(); }; $('tray').replaceChildren(g, ...(PANELS[mode]?.() || []).filter(Boolean)); $('tray').classList.toggle('shut', shut); $('tray').scrollTop = top; if (tray.last === mode) $('tray').querySelectorAll('.row').forEach((r, i) => { r.scrollLeft = keep[i] || 0; }); tray.last = mode; clearView(); }
function setMode(m) { if (m === 'walk') return startWalk(); mode = m; shut = false; $('hint').classList.remove('show'); playing = false; if (tool) { tool = null; } selected = null; if (m !== 'time' && progress < 12) setProgress(12); setCut(m === 'fit'); for (const t of $('tabs').children) t.setAttribute('aria-pressed', t.dataset.mode === m); mark(); grid(); sheet(); tray(); }
let shownStage = -1;
function setProgress(v) {
  progress = clamp(v, 0, 12); engine.show(progress); const s = Math.min(11, Math.floor(progress)); if (s !== shownStage || progress === 12) { shownStage = s; engine.relight(); }
  const r = $('progress'); if (r && mode === 'time') { r.value = progress; r.nextSibling.textContent = `${Math.round(progress / .12)}%`; const e = setProgress.e && setProgress.b === b ? setProgress.e : (setProgress.b = b, setProgress.e = estimate(b, crew)), done = e.weeks.slice(0, s).reduce((x, y) => x + y, 0) + e.weeks[s] * Math.min(1, progress - s); $('stage-name').textContent = STAGES[s]; $('stage-week').textContent = `Week ${Math.ceil(done)} of ${Math.ceil(e.totalWeeks)}`; $('tray').querySelectorAll('.row:last-child .chip').forEach((c, i) => c.setAttribute('aria-pressed', i === s)); }
}

function sheet() {
  const box = $('sheet'), hit = selected && B.find(b, selected); box.hidden = !hit || walking; document.body.classList.toggle('picked', !box.hidden); if (box.hidden) return clearView(); const { list, element: e } = hit, kids = [];
  const names = { walls: 'Wall', openings: OPENINGS[e.kind]?.name, rooms: e.name, footings: FOOTINGS[e.kind]?.name, roofs: `${ROOFS[e.kind]?.name} roof`, stairs: 'Stairs', forms: FORMS[e.shape]?.name, items: ITEMS[e.kind]?.name, surfaces: e.pool ? 'Pool' : MATERIALS[e.material]?.name };
  const edit = (k, v) => change(() => { const old = e[k]; e[k] = v; if (list === 'openings' && !B.fitsInWall(b, b.walls.find(w => w.id === e.wall), e)) { e[k] = old; return null; } return e; }), size = (k, label, lo, hi, st, unit = ' m') => slider('s-' + k, label, lo, hi, st, e[k], v => v.toFixed(st < 1 ? 2 : 0) + unit, null, v => { edit(k, v); sheet(); });
  if (list === 'walls') { const m = METHODS[e.method]; kids.push(note(`${B.wallLength(e).toFixed(2)} m long, ${((m.structure + m.outer + m.inner) * 1000).toFixed(0)} mm thick`), row(...Object.entries(METHODS).map(([id, x]) => chip(x.name, e.method === id, () => change(() => { e.method = id; e.cladding = x.cladding; return e; })))), m.outer ? swatches(['cladding'], e.cladding, v => edit('cladding', v)) : null, row(chip('Apply to whole level', false, () => change(() => b.walls.filter(w => w.level === e.level).map(w => Object.assign(w, { method: e.method, cladding: e.cladding })))))); const d = B.wallLength(e), n = [-(e.b[1] - e.a[1]) / d * .25, (e.b[0] - e.a[0]) / d * .25]; kids.push(row(chip('Move in', false, () => change(() => B.moveWall(b, e.id, n[0], n[1]))), chip('Move out', false, () => change(() => B.moveWall(b, e.id, -n[0], -n[1]))))); }
  if (list === 'openings') { kids.push(size('width', 'Width', .5, 6, .05), size('height', 'Height', .4, 3, .05), size('at', 'Along', 0, B.wallLength(b.walls.find(w => w.id === e.wall)), .05)); if (!['door', 'opening', 'garage_door', 'sliding_door'].includes(e.kind)) kids.push(size('sill', 'Sill', .1, 2.2, .05), size('cols', 'Panes', 1, 6, 1, '')); kids.push(row(chip('Black frame', e.frame === 'frame_black', () => edit('frame', 'frame_black')), chip('White frame', e.frame === 'frame_white', () => edit('frame', 'frame_white')), chip('Oak frame', e.frame === 'door_oak', () => edit('frame', 'door_oak')))); if (['door', 'sliding_door', 'garage_door'].includes(e.kind)) kids.push(row(chip(e.open ? 'Close' : 'Open', false, () => edit('open', !e.open)))); }
  if (list === 'rooms') { const r = detectRooms(b, e.level).find(q => inRoom(q, e.at)), n = el('input', { type: 'text', id: 's-name', value: e.name, maxLength: 40 }); n.setAttribute('aria-label', 'Room name'); n.onchange = () => edit('name', n.value.trim() || 'Room'); kids.push(n, note(r ? `${r.area.toFixed(1)} m²` : 'No longer enclosed'), row(r && chip('Zoom in', false, () => zoomRoom(r)), chip('Step inside', false, () => startWalk(e))), h3('Floor'), swatches(['floor'], e.floor, v => edit('floor', v)), h3('Walls'), swatches(['interior'], e.walls, v => edit('walls', v)), row(chip('Open to the roof', e.vaulted, () => edit('vaulted', !e.vaulted)))); }
  if (list === 'roofs') { kids.push(e.kind !== 'flat' ? size('pitch', 'Pitch', 5, 60, 1, '°') : null, size('overhang', 'Eaves', 0, 1.5, .05), swatches(['roofing'], e.covering, v => edit('covering', v))); if (e.endA && e.endB) kids.push(row(chip('Turn the ridge', false, () => edit('alongX', !e.alongX)))); }
  if (list === 'items' || list === 'stairs' || list === 'forms') { kids.push(note('Drag it to move it.'), row(chip('Turn left', false, () => turn(e, list, -1)), chip('Turn right', false, () => turn(e, list, 1)), list !== 'stairs' && chip('Copy', false, () => { const c = change(() => { const n = { ...structuredClone(e), id: b.nextId++, at: [clamp(e.at[0] + .7, -PLOT_HALF, PLOT_HALF), e.at[1]] }; b[list].push(n); return n; }); if (c) { selected = c.id; sheet(); mark(); } }))); if (list === 'items' && ITEMS[e.kind].flora) kids.push(size('scale', 'Size', .3, 2.5, .05, 'x')); }
  if (list === 'forms') { for (const [i, n] of ['Width', 'Height', 'Depth'].entries()) kids.push(slider('s-f' + i, n, .1, 25, .1, e.size[i], v => `${v.toFixed(1)} m`, null, v => change(() => { e.size[i] = v; return e; }))); kids.push(size('y', 'Base', 0, 25, .05), swatches(['structure', 'cladding', 'roofing'], e.material, v => edit('material', v))); }
  if (list === 'footings' && e.kind !== 'raft') kids.push(size('width', 'Width', .3, 2, .05)); if (list === 'surfaces') kids.push(swatches(['ground'], e.material, v => edit('material', v)));
  const x = el('button', { type: 'button', onclick: () => { selected = null; sheet(); mark(); } }, 'Done'), scroll = box.dataset.for === String(selected) ? box.scrollTop : 0;
  box.replaceChildren(el('div', { className: 'head' }, h3(names[list] || 'Selection'), x), ...kids.filter(Boolean), row(el('button', { className: 'chip', type: 'button', onclick: () => { change(() => B.remove(b, e.id)); } }, 'Delete'))); box.dataset.for = selected; box.scrollTop = scroll; clearView();
}
function turn(e, list, way) { change(() => { if (list === 'stairs') e.turns = (e.turns + way + 4) % 4; else e.yaw = e.yaw - way * Math.PI / 12; return e; }); }

// ---------------------------------------------------------------- dialogs

function dialog(...kids) { const d = $('dialog'); d.replaceChildren(...kids.filter(Boolean), el('div', { className: 'close' }, el('button', { className: 'chip', type: 'button', onclick: () => d.close() }, 'Close'))); if (!d.open) d.showModal(); d.scrollTop = 0; }
$('dialog').addEventListener('click', e => { if (e.target === $('dialog')) $('dialog').close(); });
function showCost() {
  const e = estimate(b, crew), f = inspect(b), top = Math.max(...e.weeks, .01), used = STAGES.map((n, i) => [n, e.weeks[i], e.lines.filter(l => l.stage === i).reduce((s, l) => s + l.cost, 0)]);
  dialog(el('h2', {}, e.cost ? `${money(e.cost)} over ${weeks(e.totalWeeks).replace('wk', 'weeks')}` : 'Nothing to price yet'), note(`${e.floorArea.toFixed(0)} m² of floor. Game figures, not a quote.`), slider('crew', 'Crew', 1, 12, 1, crew, v => String(v), null, v => { crew = v; totals(); showCost(); }),
    el('div', { className: 'bars' }, ...used.filter(u => u[2]).map(([n, w, c]) => { const i = el('i'); i.style.width = `${w / top * 100}%`; return el('div', { className: 'bar' }, el('span', {}, n), i, el('span', {}, `${money(c)}, ${w < 1 ? `${Math.ceil(w * 5)} d` : `${w.toFixed(0)} wk`}`)); })),
    h3('Building inspector'), f.length ? null : note('No problems found.'), ...f.map(x => el('button', { type: 'button', className: 'finding' + (x.serious ? ' bad' : ''), onclick: () => { $('dialog').close(); if (x.el) { const h = B.find(b, x.el); if (h?.element.level !== undefined) setLevel(h.element.level); if (mode === 'time' || mode === 'plot') setMode('build'); selected = x.el; sheet(); mark(); } } }, x.text)),
    el('details', {}, el('summary', {}, 'Every item'), ...e.lines.map(l => el('div', { className: 'line' }, el('span', {}, `${l.what}, ${l.unit ? `${l.qty.toFixed(l.qty < 10 ? 1 : 0)} ${l.unit}` : `${l.qty}`}`), el('span', {}, `$${Math.round(l.cost).toLocaleString()}`)))));
}
async function saveFile(name, data) {
  try { const d = await window.claude?.use?.('downloads'); if (d) return void await d.save({ filename: name, data }); } catch (e) { if (e?.code) return; }
  const a = el('a', { href: URL.createObjectURL(data), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
function showMenu() {
  const item = (t, act) => el('button', { className: 'chip', type: 'button', onclick: () => { $('dialog').close(); act(); } }, t);
  dialog(el('h2', {}, 'Design and build'), note('Your design saves itself in this browser. Save a file to keep it safe or move it to another device.'),
    h3('Picture quality'), row(...Object.entries(QUALITY).map(([id, q]) => chip(q.name, id === quality, () => { write(LOOKS, id); write(KEY, B.save(b)); location.reload(); }))), note('Best suits recent iPads and computers. It uses more battery.'),
    el('div', { className: 'menu' }, item('Take a photo', photo), item('Save to a file', () => saveFile('my-building.json', new Blob([B.save(b)], { type: 'application/json' }))), item('Open a file', () => $('file').click()), item('Start with an empty plot', () => { change(() => { b = B.newBuilding(b.plot); return true; }); setLevel(0); setMode('build'); setTool('room'); }), item('Open the example ranch', () => { change(() => { b = sampleRanch(); return true; }); engine.setPlot(b.plot); refresh(); setMode('build'); home(); })),
    note('Trees, bark and grass come from EZ-Tree by Daniel Greenheck, MIT licence. Drawn with three.js.'));
}
async function photo() { const marks = engine.marks.visible; engine.marks.visible = false; if (gridLines) gridLines.visible = false; engine.render(0, performance.now() / 1000, walking); const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', .93)); engine.marks.visible = marks; if (blob) saveFile('my-building.jpg', blob); }
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const n = B.load(await f.text()); change(() => { b = n; return true; }); engine.setPlot(b.plot); refresh(); setLevel(0); setMode('build'); home(); } catch (x) { hint(x.message); } };

// ---------------------------------------------------------------- the plot

let lightWait; function light(h, now) { b.plot.hour = h; clearTimeout(lightWait); lightWait = setTimeout(() => { engine.setTime(h); if (now) refresh(); }, now ? 0 : 90); }
const ASK = `Turn a description of a plot of land into settings for a building game. Reply with only a JSON object with these keys: biome (one of temperate, prairie, alpine, desert, coast, tropical, snow), forest, hills, mountains, cloud (numbers 0 to 1), river, lake, ocean, fences, road (true or false), hour (0 to 24, default 15.8). Respect words such as "no" and "away from". Description: `;
async function newPlot(text, button) {
  if (!text) return hint('Write a few words about the land first'); button.disabled = true; button.textContent = 'Surveying the land';
  const plot = { ...describePlot(text), description: text };
  await new Promise(r => setTimeout(r, 30)); history.push(b); b = { ...b, plot }; engine.setPlot(b.plot); refresh(); tray(); refinePlot(text, plot); orbit.setPlan(false); $('plan').setAttribute('aria-pressed', false); orbit.fly({ x: 0, y: 2, z: 0, dist: 44, pitch: .17, yaw: orbit.goal.yaw });
}
// The built-in reader knows the common words, and its plot appears at once. Claude, where it is available, then catches the rest.
async function refinePlot(text, first) {
  const key = p => JSON.stringify({ ...p, description: '' }, (k, v) => typeof v === 'number' ? Math.round(k === 'hour' ? v / 2 : v * 3) : v), was = key(first);
  try {
    const sample = await window.claude?.use?.('sample'); if (!sample) return;
    const better = { ...cleanPlot(await sample.json(ASK + JSON.stringify(text), { modelTier: 'quick' }), first), description: text };
    if (b.plot.description !== text || key(b.plot) !== was || key(better) === was) return;     // the player has moved on, or nothing to add
    b.plot = better; engine.setPlot(better); refresh(); if (mode === 'plot') tray(); hint('Plot adjusted to match your description');
  } catch { /* the first reading stands */ }
}
function home() { orbit.setPlan(false); $('plan').setAttribute('aria-pressed', false); orbit.fly({ x: 1, y: 1.7, z: 1, dist: 29, pitch: .13, yaw: .5, fov: 42 }); }

// ---------------------------------------------------------------- walking

function startWalk(room) {
  walking = true; engine.camera.clearViewOffset(); tool = null; playing = false; document.body.classList.add('walking'); $('walk-ui').hidden = false; applyHidden(); engine.show(progress); engine.relight(); mark(); grid(); walker.setParts(built.parts, progress, b.plot);
  let at = room?.at, l = room?.level || 0, yaw = orbit.now.yaw;
  if (!at) { const o = b.openings.filter(q => q.sill < .05 && b.walls.find(w => w.id === q.wall)?.level === 0), xs = b.walls.flatMap(w => [w.a[0], w.b[0]]), zs = b.walls.flatMap(w => [w.a[1], w.b[1]]); at = xs.length ? [clamp(orbit.goal.x + 3, Math.min(...xs), Math.max(...xs)), Math.min(PLOT_HALF - 1, Math.max(...zs) + 9)] : [0, 12]; yaw = o.length ? 0 : yaw; }
  walker.start(at[0], at[1], room ? B.levelBase(b, l) : 0, yaw); engine.camera.fov = innerWidth < innerHeight ? 74 : 62; engine.camera.updateProjectionMatrix();
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches; $('walk-hint').textContent = fine ? 'W A S D to move, mouse to look, Shift to hurry, Esc to free the mouse' : 'Left thumb to move, right thumb to look'; $('walk-hint').style.opacity = 1; setTimeout(() => { $('walk-hint').style.opacity = 0; }, 4500);
}
function stopWalk() { walking = false; document.exitPointerLock?.(); document.body.classList.remove('walking'); $('walk-ui').hidden = true; walker.keys.clear(); walker.stick = [0, 0]; orbit.now.fov = engine.camera.fov; orbit.goal.x = clamp(walker.pos[0], -30, 30); orbit.goal.z = clamp(walker.pos[2], -30, 30); applyHidden(); engine.show(progress); engine.relight(); mark(); sheet(); tray(); }
$('leave').onclick = stopWalk;
{ const s = $('stick'), k = s.firstElementChild; let id = null; const move = e => { const r = s.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); walker.stick = [x / l, y / l]; k.style.transform = `translate(${x / l * 40}px, ${y / l * 40}px)`; }; const end = e => { if (e.pointerId === id) { id = null; walker.stick = [0, 0]; k.style.transform = ''; } };
  s.addEventListener('pointerdown', e => { id = e.pointerId; s.setPointerCapture(id); move(e); }); s.addEventListener('pointermove', e => e.pointerId === id && move(e)); s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end); }
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range' || $('dialog').open) return; const mod = e.metaKey || e.ctrlKey;
  if (walking) { if (e.code === 'Escape' && document.pointerLockElement !== canvas) stopWalk(); if (/^Arrow|^Key[WASD]$|^Shift/.test(e.code)) { walker.keys.add(e.code); e.preventDefault(); } return; }
  if (mod && e.code === 'KeyZ') { e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); } else if (mod && e.code === 'KeyY') { e.preventDefault(); travel('redo'); } else if (e.code === 'Escape') { if (tool) setTool(null); else { selected = null; sheet(); mark(); } } else if ((e.code === 'Delete' || e.code === 'Backspace') && selected) change(() => B.remove(b, selected)); else if (e.code === 'KeyR' && selected && !mod) { const h = B.find(b, selected); if (['items', 'forms', 'stairs'].includes(h.list)) turn(h.element, h.list, 1); }
});
addEventListener('keyup', e => walker.keys.delete(e.code)); addEventListener('blur', () => walker.keys.clear());

// ---------------------------------------------------------------- running

let last = 0, slow = 0, fast = 0, busy = 0;
for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(e, () => { busy = performance.now(); }, { passive: true });
function frame(ms) {
  requestAnimationFrame(frame); if (document.hidden || window.__still) return; const resting = !walking && !playing && ms - busy > 5000;
  if (resting && ms - last < 30) return;     // half speed when nothing is being touched, to save the battery
  const dt = Math.min(.1, (ms - last) / 1000 || .016); last = ms; shared.uSight.value.set(orbit.now.x, orbit.now.z, walking ? 0 : 6, 0);
  if (playing) { setProgress(progress + dt * .32); if (progress >= 12) { playing = false; tray(); } }
  if (walking) { walker.update(dt); walker.place(engine.camera); } else orbit.update(dt, b.plot);
  engine.render(dt, ms / 1000, walking);
  // Trade sharpness for smoothness when the device cannot keep up.
  if (resting) return;
  if (dt > .034) { slow++; fast = 0; } else if (dt < .02) { fast++; slow = Math.max(0, slow - 1); }
  if (slow > 45 && (engine.scale || 1) > .55) { engine.scale = (engine.scale || 1) * .86; slow = 0; resize(); } else if (fast > 900 && (engine.scale || 1) < 1) { engine.scale = Math.min(1, engine.scale * 1.08); fast = 0; resize(); }
}
function resize() { engine.resize(innerWidth, innerHeight, devicePixelRatio); if (walking) { engine.camera.fov = innerWidth < innerHeight ? 74 : 62; engine.camera.updateProjectionMatrix(); } else if (b) clearView(); }
const pause = () => new Promise(r => setTimeout(r, 20)), tell = async (t, v) => { $('loading-text').textContent = t; $('loading-bar').value = v; await pause(); };

async function start(restored) {
  await tell('Laying out the land', .15);
  try { engine = new Engine(canvas, QUALITY[quality]); } catch { $('loading-text').textContent = 'This game needs WebGL 2, which this browser does not offer. A recent Safari or Chrome will run it.'; $('loading-bar').hidden = true; return; }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); write(KEY, B.save(b)); write(LOOKS, quality === 'best' ? 'balanced' : 'light'); $('loading').classList.remove('done'); $('loading-text').textContent = 'The graphics ran out of memory. Reopening with lighter settings.'; setTimeout(() => location.reload(), 1500); });
  orbit = new Orbit(engine.camera); resize(); addEventListener('resize', resize);
  const text = restored?.save || read(KEY); try { b = text ? B.load(text) : sampleRanch(); } catch { b = sampleRanch(); }
  await tell('Growing the trees', .3); try { await engine.flora.load(); } catch (e) { $('loading-text').textContent = `${e.message}. Check your connection and reload.`; return; }
  await tell('Painting the sky', .6); engine.setPlot(b.plot);
  await tell(text ? 'Rebuilding your design' : 'Raising the example house', .75);
  for (const [i, n] of [['undo', 'undo'], ['redo', 'redo'], ['level-up', 'up'], ['level-down', 'down'], ['menu', 'menu']]) $(i).replaceChildren(svg(ICON[n]));
  $('tabs').replaceChildren(...MODES.map(([m, n]) => { const t = el('button', { type: 'button', onclick: () => setMode(m) }, svg(ICON[m]), n); t.dataset.mode = m; return t; }));
  $('undo').onclick = () => travel('undo'); $('redo').onclick = () => travel('redo'); $('level-up').onclick = () => setLevel(level + 1); $('level-down').onclick = () => setLevel(level - 1); $('cut').onclick = () => setCut(!cut); $('cost').onclick = showCost; $('menu').onclick = showMenu;
  $('plan').onclick = () => { const on = !orbit.plan; orbit.setPlan(on); $('plan').setAttribute('aria-pressed', on); if (on) setCut(true); };
  $('ui').hidden = false; refresh(); setLevel(0); setMode('build'); orbit.now = { x: 1, y: 1.7, z: 1, dist: 40, pitch: .2, yaw: .8, fov: 42 }; home();
  for (let i = 0; waiting() && i < 200; i++) await tell('Fetching materials', .8 + .2 * Math.min(1, i / 60));
  engine.exposure = engine.dayExposure; engine.renderer.shadowMap.needsUpdate = true; requestAnimationFrame(frame); $('loading').classList.add('done');
  window.claude?.hot?.snapshot?.(() => ({ save: B.save(b) }));
  window.game = { get b() { return b; }, set b(v) { b = v; refresh(); }, engine, orbit, walker, setMode, setTool, setProgress, setLevel, startWalk, stopWalk, tap, opts, frame };
}
if (window.claude?.hot?.ready) window.claude.hot.ready(d => start(d)); else start(window.claude?.hot?.data);
