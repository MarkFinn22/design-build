// Collects the solid pieces a building is made of. Everything is one of a few unit shapes, stretched and
// turned, so the renderer only ever draws instances of a handful of meshes.
//
//   box, soft (rounded box), cylinder (axis along ay), ball, cone (axis along ay)
//   wedge: a triangular prism with its right angle at the -ax, -ay corner
//
// A part: { shape, c: centre, ax, ay, az: unit axes, s: size along each axis, mat, from, until, el, level, cls, solid }
// It is standing while from <= progress < until. Progress counts construction stages.
import { add, cross, mul } from './math.js';

export class Kit {
  constructor() { this.parts = []; this.lights = []; this.level = 0; this.el = 0; this.cls = 'body'; this.stage = 0; this.until = Infinity; this.key = 0; this.solid = true; }

  // Runs fn with some settings changed, then puts them back.
  with(settings, fn) {
    const old = {};
    for (const k in settings) { old[k] = this[k]; this[k] = settings[k]; }
    fn();
    Object.assign(this, old);
  }

  add(shape, c, ax, ay, az, s, mat, key = c[1]) {
    if (!(s[0] > 1e-4 && s[1] > 1e-4 && s[2] > 1e-4)) return;
    this.parts.push({ shape, c, ax, ay, az, s, mat, stage: this.stage, key: this.level * 1000 + this.key + key, from: this.stage, until: this.until, el: this.el, level: this.level, cls: this.cls, solid: this.solid });
  }

  // Upright box from its centre, turned by yaw about the vertical.
  box(x, y, z, w, h, d, mat, yaw = 0, shape = 'box') {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.add(shape, [x, y, z], [c, 0, -s], [0, 1, 0], [s, 0, c], [w, h, d], mat);
  }

  // Cylinder or square bar between two points.
  bar(a, b, thick, mat, shape = 'cylinder') {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
    if (l < 1e-4) return;
    const ay = mul(d, 1 / l), ref = Math.abs(ay[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
    let ax = cross(ay, ref);
    ax = mul(ax, 1 / Math.hypot(...ax));
    this.add(shape, mul(add(a, b), .5), ax, ay, cross(ax, ay), [thick, l, thick], mat);
  }

  frame(o, u, v) { return new Frame(this, o, u, v); }
}

// A flat working plane: u and v lie in it, n = u x v is its thickness direction.
export class Frame {
  constructor(kit, o, u, v) { this.kit = kit; this.o = o; this.u = u; this.v = v; this.n = cross(u, v); }
  at(u, v, n = 0) { return add(add(add(this.o, mul(this.u, u)), mul(this.v, v)), mul(this.n, n)); }

  box(u0, u1, v0, v1, n0, n1, mat, key, shape = 'box') {
    if (u1 - u0 < 1e-3 || v1 - v0 < 1e-3) return;
    this.kit.add(shape, this.at((u0 + u1) / 2, (v0 + v1) / 2, (n0 + n1) / 2), this.u, this.v, this.n, [u1 - u0, v1 - v0, Math.abs(n1 - n0)], mat, key);
  }

  // Right triangle with its square corner at p, legs du along u and dv along v (either sign).
  wedge(p, du, dv, n0, n1, mat, key) {
    if (Math.abs(du) < 1e-3 || Math.abs(dv) < 1e-3) return;
    const ax = mul(this.u, Math.sign(du)), ay = mul(this.v, Math.sign(dv));
    this.kit.add('wedge', this.at(p[0] + du / 2, p[1] + dv / 2, (n0 + n1) / 2), ax, ay, cross(ax, ay), [Math.abs(du), Math.abs(dv), Math.abs(n1 - n0)], mat, key);
  }

  // Any set of outlines (holes included, even-odd), cut into courses no taller than `course`.
  poly(loops, n0, n1, mat, { course = 1e9, key } = {}) {
    const vs = loops.flat().map(p => p[1]).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-3);
    const cuts = [];
    for (let i = 1; i < vs.length; i++) {
      const a = vs[i - 1], b = vs[i], n = Math.max(1, Math.ceil((b - a) / course - 1e-6));
      for (let k = 0; k < n; k++) cuts.push([a + (b - a) * k / n, a + (b - a) * (k + 1) / n]);
    }
    cuts.forEach(([v0, v1], i) => {
      const lo = spans(loops, v0, 1), hi = spans(loops, v1, -1);
      for (let k = 0; k < Math.min(lo.length, hi.length); k++) this.trapezoid(lo[k], hi[k], v0, v1, n0, n1, mat, key ?? i * .01);
    });
  }

  trapezoid([a0, b0], [a1, b1], v0, v1, n0, n1, mat, key) {
    const l = Math.max(a0, a1), r = Math.min(b0, b1), h = v1 - v0;
    if (r < l - 1e-3) {                                   // leans further than its own width
      const q = [[a0, v0], [b0, v0], [b1, v1], [a1, v1]];
      this.triangle(q[0], q[1], q[2], n0, n1, mat, key);
      this.triangle(q[0], q[2], q[3], n0, n1, mat, key);
      return;
    }
    this.box(l, r, v0, v1, n0, n1, mat, key);
    if (a1 > a0) this.wedge([a1, v0], a0 - a1, h, n0, n1, mat, key); else this.wedge([a0, v1], a1 - a0, -h, n0, n1, mat, key);
    if (b1 < b0) this.wedge([b1, v0], b0 - b1, h, n0, n1, mat, key); else this.wedge([b0, v1], b1 - b0, -h, n0, n1, mat, key);
  }

  triangle(a, b, c, n0, n1, mat, key) {
    const p = [a, b, c], d = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
    const l = [d(1, 2), d(2, 0), d(0, 1)], k = l.indexOf(Math.max(...l));
    const C = p[k], A = p[(k + 1) % 3], B = p[(k + 2) % 3];
    if (l[k] < 1e-3) return;
    const e = [(B[0] - A[0]) / l[k], (B[1] - A[1]) / l[k]], t = (C[0] - A[0]) * e[0] + (C[1] - A[1]) * e[1];
    const H = [A[0] + e[0] * t, A[1] + e[1] * t], h = Math.hypot(C[0] - H[0], C[1] - H[1]);
    if (h < 1e-3) return;
    const dir = (x, y) => add(mul(this.u, x), mul(this.v, y));
    const f = new Frame(this.kit, this.at(H[0], H[1]), dir(e[0], e[1]), dir((C[0] - H[0]) / h, (C[1] - H[1]) / h));
    const s = f.n[0] * this.n[0] + f.n[1] * this.n[1] + f.n[2] * this.n[2] > 0 ? 1 : -1;
    f.wedge([0, 0], -t, h, n0 * s, n1 * s, mat, key);
    f.wedge([0, 0], l[k] - t, h, n0 * s, n1 * s, mat, key);
  }
}

// Where the line at height v is inside the outlines. side says whether to look just above or just below v.
export function spans(loops, v, side = 0) {
  const e = v + side * 2e-3, xs = [];
  for (const loop of loops) for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[j], b = loop[i];
    if ((a[1] > e) !== (b[1] > e)) xs.push([a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]), a[0] + (b[0] - a[0]) * (e - a[1]) / (b[1] - a[1])]);
  }
  xs.sort((p, q) => p[1] - q[1]);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i][0], xs[i + 1][0]]);
  return out;
}

// Cuts rectangular holes out of a rectangle. Holes are [u0, u1, v0, v1].
export function panels(u0, u1, v0, v1, holes) {
  const cuts = [...new Set([u0, u1, ...holes.flatMap(h => [h[0], h[1]]).filter(u => u > u0 && u < u1)])].sort((a, b) => a - b), out = [];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], mid = (a + b) / 2;
    if (b - a < 1e-4) continue;
    let v = v0;
    for (const h of holes.filter(q => q[0] < mid && q[1] > mid).sort((p, q) => p[2] - q[2])) {
      if (h[2] > v + 1e-4) out.push([a, b, v, Math.min(h[2], v1)]);
      v = Math.max(v, h[3]);
    }
    if (v < v1 - 1e-4) out.push([a, b, v, v1]);
  }
  return out;
}
