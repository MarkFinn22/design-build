// Turns a plain-English description into a plot of land, and says how high the ground is anywhere on it.
import { clamp, fbm, noise, random, ridged, smooth } from './math.js';

export const PLOT_HALF = 30;        // the level part you build on is 60 x 60 m
export const WATER_LEVEL = -1.5;
export const WORLD_HALF = 3200;

export const BIOMES = ['temperate', 'prairie', 'alpine', 'desert', 'coast', 'tropical', 'snow'];

export const DEFAULT_PLOT = {
  description: '', biome: 'temperate', seed: 7, forest: .3, hills: .3, mountains: 0,
  river: false, lake: false, ocean: false, fences: false, road: false, hour: 15.8, cloud: .4,
};

export function hashText(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return (h >>> 0) % 100000;
}

const RULES = [
  [/\b(ranch|prairie|wyoming|montana|plains?|grassland|pasture|paddock|farm|meadow|outback station)\b/, p => { p.biome = 'prairie'; p.forest = .08; p.hills = .3; p.fences = true; }],
  [/\b(wyoming|montana|colorado|tetons?|rockies)\b/, p => { p.mountains = .85; p.forest = Math.max(p.forest, .14); }],
  [/\b(desert|arizona|mesa|nevada|arid|dunes?|sahara|outback)\b/, p => { p.biome = 'desert'; p.forest = .02; p.hills = .35; }],
  [/\b(alpine|mountains?|alps|swiss|himalaya\w*|peaks?|highlands?)\b/, p => { if (p.biome === 'temperate') p.biome = 'alpine'; p.mountains = 1; p.hills = Math.max(p.hills, .5); }],
  [/\b(snow\w*|winter|arctic|ski|iceland|frozen)\b/, p => { p.biome = 'snow'; }],
  [/\b(jungle|tropical|rainforest|bali|hawaii|palms?|caribbean)\b/, p => { p.biome = 'tropical'; p.forest = .7; }],
  [/\b(beach|coast\w*|ocean|sea|seaside|cliff ?top|shore\w*|bay)\b/, p => { p.ocean = true; if (p.biome === 'temperate') p.biome = 'coast'; p.forest = Math.min(p.forest, .15); }],
  [/\b(river|creek|stream|brook)\b/, p => { p.river = true; }],
  [/\b(lake\w*|pond|loch|reservoir|dam)\b/, p => { p.lake = true; }],
  [/\b(forest\w*|woods|woodland|wooded|trees|bush(land)?|pines?)\b/, p => { p.forest = Math.max(p.forest, .75); }],
  [/\b(open|treeless|bare|cleared)\b/, p => { p.forest = Math.min(p.forest, .05); }],
  [/\b(hills?|hilly|rolling|valley)\b/, p => { p.hills = Math.max(p.hills, .75); }],
  [/\b(flat|level)\b/, p => { p.hills = .05; }],
  [/\b(suburb\w*|street|city|town|village|road|lane)\b/, p => { p.road = true; }],
  [/\b(fence[sd]?|fencing|cattle|horses?|corral)\b/, p => { p.fences = true; }],
  [/\b(sunrise|dawn)\b/, p => { p.hour = 6.6; }],
  [/\b(morning)\b/, p => { p.hour = 9; }],
  [/\b(midday|noon)\b/, p => { p.hour = 12; }],
  [/\b(sunset|dusk|golden hour|evening)\b/, p => { p.hour = 18.3; }],
  [/\b(night|moonlight|moonlit)\b/, p => { p.hour = 21.5; }],
  [/\b(clear sk(y|ies)|cloudless|sunny)\b/, p => { p.cloud = .12; }],
  [/\b(overcast|cloudy|stormy|grey|gray|moody|rain\w*)\b/, p => { p.cloud = .85; }],
];

const NEGATED = /\b(no|not|without|away from|nowhere near|far from)\s+(?:(?:a|an|any|the|many|much)\s+)?(\w+)/g;

export function describePlot(text) {
  const p = { ...DEFAULT_PLOT, description: text, seed: hashText(text) };
  const lower = text.toLowerCase().replace(NEGATED, ' ');
  for (const [pattern, apply] of RULES) if (pattern.test(lower)) apply(p);
  return p;
}

// Accepts anything (for example an answer from Claude) and returns a safe plot.
export function cleanPlot(raw, base = DEFAULT_PLOT) {
  const p = { ...base };
  if (raw && typeof raw === 'object') {
    if (BIOMES.includes(raw.biome)) p.biome = raw.biome;
    for (const k of ['forest', 'hills', 'mountains', 'cloud']) if (Number.isFinite(raw[k])) p[k] = clamp(raw[k], 0, 1);
    for (const k of ['river', 'lake', 'ocean', 'fences', 'road']) if (typeof raw[k] === 'boolean') p[k] = raw[k];
    if (Number.isFinite(raw.hour)) p.hour = clamp(raw.hour, 0, 24);
    if (Number.isFinite(raw.seed)) p.seed = Math.abs(Math.trunc(raw.seed)) % 100000;
    if (typeof raw.description === 'string') p.description = raw.description.slice(0, 500);
  }
  return p;
}

export const hasWater = p => p.river || p.lake || p.ocean;
export const riverZ = (p, x) => 50 + 9 * Math.sin(x / 41 + p.seed) + 26 * noise(x / 190, 3.7, p.seed + 5) * smooth(40, 220, Math.abs(x));

function shoreline(p, x, z) {   // metres inland from the ocean, negative at sea
  return 74 + 16 * noise(x / 90, 9.1, p.seed + 2) + 40 * noise(x / 420, 2.2, p.seed + 3) - z;
}

export function heightAt(p, x, z) {
  const out = Math.max(Math.abs(x), Math.abs(z)) - PLOT_HALF;    // metres outside the level plot
  if (out <= 0) return 0;
  const away = smooth(0, 70, out), far = Math.hypot(x, z);
  let h = (fbm(x / 170, z / 170, p.seed) * (3 + 30 * p.hills) + 1.6 + 5 * p.hills) * away * smooth(0, 420, far + 60 * p.hills)
    + fbm(x / 21, z / 21, p.seed + 9, 3) * .55 * away;
  if (p.biome === 'desert') {
    const mesa = smooth(.08, .16, fbm(x / 520, z / 520, p.seed + 40, 3)) * smooth(260, 620, far);
    h += mesa * 95 + mesa * 10 * noise(x / 30, z / 30, p.seed);
  }
  if (p.mountains > 0) {
    // The range stands to the north (negative z) and wraps round the sides.
    const toward = clamp(.5 - z / (far + 1) * .75, 0, 1);
    const rise = smooth(420, 2300, far) * smooth(.12, .8, toward);
    if (rise > 0) h += rise * p.mountains * (70 + 1000 * ridged(x / 1900, z / 1900, p.seed + 60) ** 1.15);
  }
  if (hasWater(p)) h = Math.max(h, WATER_LEVEL + .9);
  if (p.river) {
    const d = Math.abs(z - riverZ(p, x)), w = 7 + 2 * noise(x / 30, 1.3, p.seed);
    const bed = WATER_LEVEL - 1.3 + 1.1 * smooth(0, w, d);
    h = bed + (h - bed) * smooth(w * .8, w + 11, d);
  }
  if (p.lake) {
    const a = Math.atan2(z - 25, x + 125), d = Math.hypot((x + 125) / 1.25, z - 25);
    const r = 70 + 14 * noise(Math.cos(a) * 1.6 + 5, Math.sin(a) * 1.6 + 5, p.seed);
    const bed = WATER_LEVEL - 3 + 2.8 * smooth(0, r, d);
    h = bed + (h - bed) * smooth(r * .96, r + 16, d);
  }
  if (p.ocean) {
    const s = shoreline(p, x, z);
    const sea = WATER_LEVEL - 9 * smooth(0, -170, s) - .5;
    h = sea + (h - sea) * smooth(-14, 34, s);
  }
  return h;
}

export function slopeAt(p, x, z, e = 1) {
  return Math.hypot(heightAt(p, x + e, z) - heightAt(p, x - e, z), heightAt(p, x, z + e) - heightAt(p, x, z - e)) / (2 * e);
}

const TREES = {
  temperate: ['broadleaf', 'broadleaf', 'aspen', 'conifer'], prairie: ['aspen', 'conifer', 'broadleaf'], alpine: ['conifer', 'conifer', 'conifer', 'aspen'],
  desert: ['shrub'], coast: ['broadleaf', 'conifer', 'shrub'], tropical: ['broadleaf', 'broadleaf', 'shrub'], snow: ['conifer'],
};

// Trees, shrubs and rocks outside the plot, nearest first.
export function scatter(p, maxTrees) {
  const rnd = random(p.seed + 101), kinds = TREES[p.biome], out = [];
  const place = (kind, x, z, scale) => out.push({ kind, x, z, y: heightAt(p, x, z), yaw: rnd() * Math.PI * 2, scale, far: Math.hypot(x, z) });
  for (let tries = 0, placed = 0; tries < maxTrees * 14 && placed < maxTrees; tries++) {
    const a = rnd() * Math.PI * 2, r = 36 + 720 * rnd() ** 1.7;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.max(Math.abs(x), Math.abs(z)) < PLOT_HALF + 4) continue;
    const y = heightAt(p, x, z);
    if (hasWater(p) && y < WATER_LEVEL + 1.1) continue;
    if (p.road && Math.abs(z - 36) < 7) continue;
    const patch = .5 + .9 * fbm(x / 95, z / 95, p.seed + 77, 3);
    // Keep the view to the south open so the house can be seen from a distance.
    const open = z > 20 && Math.abs(x) < 26 + z * .35 ? .12 : 1;
    if (rnd() > clamp((p.forest * 1.7 + patch - .75) * 1.2, p.forest * .25, 1) * open) continue;
    if (y > 330 || slopeAt(p, x, z, 2) > .75) continue;
    place(kinds[Math.floor(rnd() * kinds.length)], x, z, .7 + rnd() * .65);
    placed++;
  }
  const shrubs = Math.round(40 + 60 * p.forest);
  for (let i = 0; i < shrubs * 3; i++) {
    const a = rnd() * Math.PI * 2, r = 35 + 90 * rnd(), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.max(Math.abs(x), Math.abs(z)) < PLOT_HALF + 2) continue;
    if (hasWater(p) && heightAt(p, x, z) < WATER_LEVEL + .7) continue;
    if (p.road && Math.abs(z - 36) < 6) continue;
    if (i < shrubs) place('shrub', x, z, .5 + rnd() * .7);
    else if (i < shrubs * 1.8) place('rock', x, z, .25 + rnd() ** 3 * 1.3);
  }
  return out.sort((a, b) => a.far - b.far);
}
