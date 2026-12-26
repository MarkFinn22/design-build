// Walking about: collides with the building's own pieces, climbs its stairs, and falls off its edges.
import { heightAt } from '../core/plot.js';

const EYE = 1.64, BODY = .24, STEP = .42, TALL = 1.75;

export class Walker {
  constructor() { this.pos = [0, 0, 0]; this.yaw = 0; this.pitch = 0; this.fall = 0; this.bob = 0; this.keys = new Set(); this.stick = [0, 0]; this.parts = []; }

  // Uses only what is standing at the current stage.
  setParts(parts, progress, plot) { this.plot = plot; this.parts = parts.filter(p => p.solid && p.from <= progress && progress < p.until && p.mat !== 'string'); }

  start(x, z, y, yaw) { this.pos = [x, y, z]; this.yaw = yaw; this.pitch = 0; this.fall = 0; this.pos[1] = this.floor(x, z, y + .3) ?? y; }

  near(x, z, reach) { return this.parts.filter(p => Math.hypot(p.c[0] - x, p.c[2] - z) < reach + Math.hypot(p.s[0], p.s[1], p.s[2]) / 2); }

  // Highest thing underfoot no more than a step up from y.
  floor(x, z, y, list = this.near(x, z, 1)) {
    let best = heightAt(this.plot, x, z);
    for (const p of list) {
      const e = extents(p), top = p.c[1] + e; if (top > y + STEP || top <= best) continue;
      if (over(p, x, z, .08)) best = top;
    }
    return best;
  }

  update(dt) {
    const k = this.keys, on = (...c) => c.some(x => k.has(x)) ? 1 : 0;
    let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - this.stick[1], s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.stick[0];
    const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
    const speed = (k.has('ShiftLeft') ? 5 : 2.7) * dt, dx = (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * s) * speed, dz = (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * s) * speed;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08)); this.moving = l > .05;
    for (let i = 0; i < steps; i++) {
      let [x, y, z] = this.pos; x += dx / steps; z += dz / steps; const list = this.near(x, z, 1);
      for (let pass = 0; pass < 2; pass++) for (const p of list) {
        const e = extents(p); if (p.c[1] + e < y + STEP || p.c[1] - e > y + TALL) continue;
        const push = pushOut(p, x, z); if (push) { x += push[0]; z += push[1]; }
      }
      const edge = 85; this.pos[0] = Math.min(edge, Math.max(-edge, x)); this.pos[2] = Math.min(edge, Math.max(-edge, z));
      const g = this.floor(this.pos[0], this.pos[2], y, list), d = g - y;
      if (d >= -.02) { this.pos[1] += d > 0 ? Math.min(d, Math.max(.05, 3.2 * dt / steps)) : d; this.fall = 0; } else if (d > -STEP && this.fall === 0) this.pos[1] += Math.max(d, -3.2 * dt / steps);
      else { this.fall += 9.8 * dt / steps; this.pos[1] = Math.max(g, y - this.fall * dt / steps); }
    }
    this.bob += this.moving ? dt * 8.5 : 0;
  }

  place(camera) { camera.position.set(this.pos[0], this.pos[1] + EYE + (this.moving ? Math.sin(this.bob) * .016 : 0), this.pos[2]); camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
}

const extents = p => (Math.abs(p.ax[1]) * p.s[0] + Math.abs(p.ay[1]) * p.s[1] + Math.abs(p.az[1]) * p.s[2]) / 2;

// The two axes a piece spreads along in plan. Tilted pieces are treated by their two flattest axes.
function plan(p) {
  const a = [[p.ax, p.s[0]], [p.ay, p.s[1]], [p.az, p.s[2]]].sort((m, n) => Math.abs(m[0][1]) - Math.abs(n[0][1])).slice(0, 2);
  return a.map(([v, s]) => { const l = Math.hypot(v[0], v[2]) || 1; return { x: v[0] / l, z: v[2] / l, h: s * l / 2 }; });
}
function over(p, x, z, grow) { const dx = x - p.c[0], dz = z - p.c[2]; return plan(p).every(a => Math.abs(dx * a.x + dz * a.z) < a.h + grow); }
function pushOut(p, x, z) {
  const dx = x - p.c[0], dz = z - p.c[2]; let best = null;
  for (const a of plan(p)) { const d = dx * a.x + dz * a.z, gap = a.h + BODY - Math.abs(d); if (gap <= 0) return null; if (!best || gap < best.gap) best = { gap, x: a.x * Math.sign(d || 1), z: a.z * Math.sign(d || 1) }; }
  return best && [best.x * best.gap, best.z * best.gap];
}
