// Soft light inside buildings. The building is turned into a coarse 3D grid; from every empty cell we look
// around to see how much sky, sunlit surface and lamplight reaches it. The renderer reads the result as a
// 3D texture. It runs in a worker, needs no graphics card, and stays cheap enough for a phone.
//
// Output channels, per cell: sky light, light bounced from sunlit surfaces, lamplight, and 1 where the cell is empty.

const RAYS = 48, BOUNCES = 3, ALBEDO = .62, MAX_CELLS = 170000;

const DIRS = Array.from({ length: RAYS }, (_, i) => {
  const y = 1 - (i + .5) * 2 / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

// solids: flat Float32Array, 15 numbers each: centre, ax, ay, az, size.  lamps: 4 numbers each: position, lumens.
export function lightGrid({ solids, lamps, sun }) {
  const count = solids.length / 15;
  if (!count) return null;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let s = 0; s < count; s++) for (let k = 0; k < 3; k++) {
    const o = s * 15, e = (Math.abs(solids[o + 3 + k]) * solids[o + 12] + Math.abs(solids[o + 6 + k]) * solids[o + 13] + Math.abs(solids[o + 9 + k]) * solids[o + 14]) / 2;
    lo[k] = Math.min(lo[k], solids[o + k] - e); hi[k] = Math.max(hi[k], solids[o + k] + e);
  }
  lo[1] = Math.max(lo[1], -.4);
  let cell = .3;
  const dims = () => lo.map((v, k) => Math.ceil((hi[k] - v + 1.8) / cell));
  while (dims().reduce((a, b) => a * b, 1) > MAX_CELLS) cell *= 1.08;
  const [nx, ny, nz] = dims(), min = lo.map(v => v - .9), n = nx * ny * nz;
  const full = new Uint8Array(n), at = (x, y, z) => x + nx * (y + ny * z);

  for (let s = 0; s < count; s++) {
    const o = s * 15, c = solids.subarray(o, o + 3), size = [solids[o + 12], solids[o + 13], solids[o + 14]], thin = size.indexOf(Math.min(...size));
    const half = size.map((v, k) => v / 2 + cell * (k === thin ? .95 : .1)), from = [], to = [];
    for (let k = 0; k < 3; k++) {
      const e = Math.abs(solids[o + 3 + k]) * half[0] + Math.abs(solids[o + 6 + k]) * half[1] + Math.abs(solids[o + 9 + k]) * half[2];
      from[k] = Math.max(0, Math.ceil((c[k] - e - min[k]) / cell - .5)); to[k] = Math.min([nx, ny, nz][k] - 1, Math.floor((c[k] + e - min[k]) / cell - .5));
    }
    for (let z = from[2]; z <= to[2]; z++) for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) {
      const dx = min[0] + (x + .5) * cell - c[0], dy = min[1] + (y + .5) * cell - c[1], dz = min[2] + (z + .5) * cell - c[2];
      if (Math.abs(dx * solids[o + 3] + dy * solids[o + 4] + dz * solids[o + 5]) <= half[0]
        && Math.abs(dx * solids[o + 6] + dy * solids[o + 7] + dz * solids[o + 8]) <= half[1]
        && Math.abs(dx * solids[o + 9] + dy * solids[o + 10] + dz * solids[o + 11]) <= half[2]) full[at(x, y, z)] = 1;
    }
  }

  // Walks from a cell until something is hit. Returns the last empty cell, or -1 if it escapes.
  const march = (x, y, z, dx, dy, dz, limit = 1e9) => {
    let px = x + .5, py = y + .5, pz = z + .5, last = at(x, y, z);
    const step = .75;
    for (let d = step; d < limit; d += step) {
      px += dx * step; py += dy * step; pz += dz * step;
      if (px < 0 || py < 0 || pz < 0 || px >= nx || py >= ny || pz >= nz) return -1;
      const i = (px | 0) + nx * ((py | 0) + ny * (pz | 0));
      if (full[i]) return last;
      last = i;
    }
    return -1;
  };

  const hits = new Int32Array(n * RAYS), sky = new Float32Array(n), sunny = new Float32Array(n), lamp = new Float32Array(n);
  for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    if (full[i]) continue;
    let open = 0;
    for (let r = 0; r < RAYS; r++) {
      const h = march(x, y, z, DIRS[r][0], DIRS[r][1], DIRS[r][2]);
      hits[i * RAYS + r] = h;
      if (h < 0) open++;
    }
    sky[i] = open / RAYS;
    sunny[i] = sun[1] > .02 && march(x, y, z, sun[0], sun[1], sun[2]) < 0 ? 1 : 0;
    for (let l = 0; l < lamps.length; l += 4) {
      const p = [0, 1, 2].map(k => (lamps[l + k] - min[k]) / cell), d = [p[0] - x - .5, p[1] - y - .5, p[2] - z - .5], m = Math.hypot(...d), far = m * cell;
      if (far > 11) continue;
      if (m < 1.2 || march(x, y, z, d[0] / m, d[1] / m, d[2] / m, m - .8) < 0) lamp[i] += lamps[l + 3] / (12.57 * (far * far + .25)) * (1 - far / 11);
    }
  }

  const bounce = (direct, shine) => {   // light leaving surfaces, passed on a few times
    let now = shine.slice();
    for (let b = 0; b < BOUNCES; b++) {
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (full[i]) continue;
        let s = 0;
        for (let r = 0, k = i * RAYS; r < RAYS; r++, k++) if (hits[k] >= 0) s += now[hits[k]];
        next[i] = s / RAYS * ALBEDO;
      }
      for (let i = 0; i < n; i++) { direct[i] += next[i]; now[i] = next[i]; }
    }
    return direct;
  };
  const skyAll = bounce(sky.slice(), sky), sunAll = bounce(new Float32Array(n), sunny.map(v => v * .55)), lampAll = bounce(lamp.slice(), lamp);

  // Smooth out the grain left by using few rays, without mixing across walls.
  const soften = v => {
    for (const s of [1, nx, nx * ny]) {
      const w = v.slice(), size = s === 1 ? nx : s === nx ? ny : nz;
      for (let i = 0; i < n; i++) {
        if (full[i]) continue;
        const k = Math.floor(i / s) % size; let sum = v[i] * 2, c = 2;
        if (k > 0 && !full[i - s]) { sum += v[i - s]; c++; }
        if (k < size - 1 && !full[i + s]) { sum += v[i + s]; c++; }
        w[i] = sum / c;
      }
      v = w;
    }
    return v;
  };
  const a = soften(soften(skyAll)), b = soften(soften(sunAll)), c = soften(lampAll), data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) if (!full[i]) data.set([Math.min(1, a[i] * 2.3), b[i], c[i], 1], i * 4);
  return { data, dims: [nx, ny, nz], min, cell };
}
