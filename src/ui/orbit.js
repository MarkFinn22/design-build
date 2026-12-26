// The design camera: orbit, pan, pinch, and glide to a new view.
import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { heightAt } from '../core/plot.js';

export class Orbit {
  constructor(camera) { this.camera = camera; this.now = { x: 1, y: 1.6, z: 1, yaw: .5, pitch: .2, dist: 31, fov: 42 }; this.goal = { ...this.now }; this.plan = false; this.free = [0, 0, 1, 1]; this.shift = [0, 0]; }

  turn(dx, dy) { if (this.plan) return this.pan(dx, dy); this.goal.yaw -= dx * .0055; this.goal.pitch = clamp(this.goal.pitch + dy * .0045, -.12, 1.5); this.now.yaw += (this.goal.yaw - this.now.yaw) * .6; this.now.pitch += (this.goal.pitch - this.now.pitch) * .6; }
  twist(a) { this.goal.yaw += a; }
  pan(dx, dy) {
    const g = this.goal, k = g.dist * .0012 * (this.plan ? 1 : 1.1), c = Math.cos(g.yaw), s = Math.sin(g.yaw);
    g.x = clamp(g.x - (dx * c + dy * s) * k, -45, 45); g.z = clamp(g.z - (-dx * s + dy * c) * k, -45, 45);
  }
  zoom(f) { this.goal.dist = clamp(this.goal.dist * f, 2.2, 150); }
  fly(to) { while (to.yaw - this.goal.yaw > Math.PI) to.yaw -= 2 * Math.PI; while (to.yaw - this.goal.yaw < -Math.PI) to.yaw += 2 * Math.PI; Object.assign(this.goal, to); }
  setPlan(on) { if (on === this.plan) return; this.plan = on; if (on) { this.kept = this.goal.pitch; this.goal.pitch = 1.5705; this.goal.yaw = Math.round(this.goal.yaw / (Math.PI / 2)) * Math.PI / 2; } else this.goal.pitch = Math.min(this.kept ?? .6, 1); }

  update(dt, plot) {
    const n = this.now, g = this.goal, k = 1 - Math.exp(-dt * 9); for (const i in g) n[i] += (g[i] - n[i]) * k;
    const c = Math.cos(n.pitch), cam = this.camera;
    // Aim at the middle of the part of the screen that no panel covers, and step back when that part is narrow.
    const [fx, fy, fw, fh] = this.free, wide = Math.min(1, innerWidth * fw / (innerHeight * .8)); this.shift[0] += (.5 - fx - fw / 2 - this.shift[0]) * k; this.shift[1] += (.5 - fy - fh / 2 - this.shift[1]) * k;
    cam.setViewOffset(innerWidth, innerHeight, this.shift[0] * innerWidth, this.shift[1] * innerHeight, innerWidth, innerHeight);
    const d = n.dist * (1 + (1 - wide) * 1.5), x = n.x + Math.sin(n.yaw) * c * d, z = n.z + Math.cos(n.yaw) * c * d;
    cam.position.set(x, Math.max(n.y + Math.sin(n.pitch) * d, heightAt(plot, x, z) + .5), z);
    cam.up.set(this.plan || n.pitch > 1.45 ? -Math.sin(n.yaw) : 0, this.plan || n.pitch > 1.45 ? 0 : 1, this.plan || n.pitch > 1.45 ? -Math.cos(n.yaw) : 0);
    cam.lookAt(n.x, n.y, n.z); cam.up.set(0, 1, 0);
    cam.fov = n.fov; cam.updateProjectionMatrix();
  }
}

const ray = new THREE.Raycaster();
export function rayFrom(camera, x, y, w, h) { camera.updateMatrixWorld(); ray.setFromCamera(new THREE.Vector2(x / w * 2 - 1, 1 - y / h * 2), camera); return ray.ray; }
export function onPlane(r, y) { const t = (y - r.origin.y) / r.direction.y; return t > 0 && t < 4000 ? [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t] : null; }

// The nearest piece a ray hits.
export function pick(r, parts) {
  let best = null; const o = [r.origin.x, r.origin.y, r.origin.z], d = [r.direction.x, r.direction.y, r.direction.z], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const p of parts) {
    const q = [p.c[0] - o[0], p.c[1] - o[1], p.c[2] - o[2]]; let lo = 0, hi = best ? best.t : 1e9;
    for (const [a, s] of [[p.ax, p.s[0]], [p.ay, p.s[1]], [p.az, p.s[2]]]) {
      const e = dot(q, a), f = dot(d, a);
      if (Math.abs(f) < 1e-7) { if (Math.abs(e) > s / 2) { lo = 1e9; break; } continue; }
      const t1 = (e - s / 2) / f, t2 = (e + s / 2) / f; lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2)); if (lo > hi) break;
    }
    if (lo < hi) best = { t: lo, part: p };
  }
  return best && { part: best.part, t: best.t, at: [o[0] + d[0] * best.t, o[1] + d[1] * best.t, o[2] + d[2] * best.t] };
}
