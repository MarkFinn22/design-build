// The ground, the water and everything that grows outside the plot.
import * as THREE from 'three';
import { fbm, noise, random, smooth } from '../core/math.js';
import { hasWater, heightAt, PLOT_HALF, scatter, WATER_LEVEL, WORLD_HALF } from '../core/plot.js';
import { dress, HAZE, shared, surface, texture, water } from './materials.js';

const LOOK = {   // turf, dry turf, bare ground, rock, blade colour, blades per square metre, blade height
  temperate: ['#7f9a4c', '#9a9a58', '#8d7355', '#8f8b82', '#7f9c45', 1, .30],
  prairie: ['#8c8d5c', '#aa9a6a', '#94806a', '#918b82', '#a09a66', 1, .42],
  alpine: ['#7b9150', '#96935a', '#8b7c66', '#8f9092', '#85994c', .9, .24],
  desert: ['#c58f5f', '#cf9a68', '#c98d5e', '#b56b45', '#b59f62', .05, .4],
  coast: ['#93a05c', '#b9ab72', '#d9c49a', '#99938a', '#a3a85c', .8, .4],
  tropical: ['#5f8a35', '#7a9440', '#80603f', '#77756c', '#5f9433', 1, .36],
  snow: ['#eef2f7', '#e6ebf2', '#dfe5ee', '#84878d', '#b5aa84', .04, .25],
};
const col = c => new THREE.Color(c);
export const groundColor = p => { const c = col(LOOK[p.biome][0]); return [c.r * .8, c.g * .8, c.b * .8]; };

function groundMaterial(p) {
  const l = LOOK[p.biome], u = { uTurf: { value: col(l[0]) }, uDry: { value: col(l[1]) }, uBare: { value: col(l[2]) }, uRock: { value: col(l[3]) },
    tTurf: { value: texture('textures/grass_c.webp', true) }, tBare: { value: texture('textures/soil_c.webp', true) }, tRock: { value: texture('textures/rock_c.webp', true) }, tRockN: { value: texture('textures/rock_n.webp') }, tBareN: { value: texture('textures/soil_n.webp') },
    uDigs: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uDigCount: { value: 0 }, uSnowy: { value: p.biome === 'snow' ? 1 : 0 } };
  const m = dress(new THREE.MeshStandardMaterial({ roughness: 1 }), s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; attribute float woods; varying vec4 vSplat; varying float vWoods; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWoods = woods; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec4 vSplat; varying float vWoods; varying vec3 vN; uniform sampler2D tTurf, tBare, tRock, tRockN, tBareN; uniform vec3 uTurf, uDry, uBare, uRock; uniform vec4 uDigs[8]; uniform int uDigCount; uniform float uSnowy;
      vec4 gTurn; float gBare, gRock; vec3 gSide, gAt;
      vec3 stone(vec2 k) { vec3 p = gAt; return texture2D(tRock, p.zy / k).rgb * gSide.x + texture2D(tRock, p.xz / k).rgb * gSide.y + texture2D(tRock, p.xy / k).rgb * gSide.z; }
      vec3 twice(sampler2D t, vec2 p, float d) { vec3 a = texture2D(t, p / 3.).rgb, b = texture2D(t, vec2(p.y, -p.x) / 17.3 + .37).rgb; return mix(a, b, .35 + .5 * smoothstep(12., 90., d)); }`)
      .replace('#include <map_fragment>', /* glsl */`
        for (int i = 0; i < 8; i++) if (i < uDigCount && vWorld.x > uDigs[i].x && vWorld.x < uDigs[i].y && vWorld.z > uDigs[i].z && vWorld.z < uDigs[i].w) discard;
        { vec2 p = vWorld.xz; float d = length(vViewPosition), far = smoothstep(60., 500., d);
          float n1 = texture2D(tRock, p / 47.).g, n2 = texture2D(tRock, p / 231.).g; float big = clamp((n1 * .5 + n2 * .7) * 1.9 - .75, 0., 1.);
          vec3 turf = twice(tTurf, p, d); float gray = dot(turf, vec3(.3, .55, .15)); turf = mix(uTurf, uDry, big) * (gray * 1.55 + .03) * (.72 + .5 * n2);
          vec3 bare = twice(tBare, p, d); gray = dot(bare, vec3(.33)); bare = uBare * mix(vec3(gray * 2.), bare * 2.1, .3);
          gAt = vWorld; gSide = pow(abs(vN), vec3(5.)); gSide /= gSide.x + gSide.y + gSide.z;
          vec3 rk = mix(mix(stone(vec2(5.)), stone(vec2(71.)), .4), stone(vec2(610., 940.)) * .7 + stone(vec2(173.)) * .3, far); rk = uRock * pow(dot(rk, vec3(.33)), 1.8) * 1.6;
          vec4 w = vSplat; float edge = (dot(turf, vec3(.33)) - .2) * .8; gRock = smoothstep(.35, .65, w.z + edge * .5); gBare = smoothstep(.3, .7, w.y - edge);
          vec3 c = mix(turf, bare, gBare); c = mix(c, vec3(.052, .066, .036) * (.7 + n1 * .8), vWoods * (1. - gRock)); c = mix(c, rk, gRock);
          c = mix(c, vec3(.86, .89, .94) * (.92 + .1 * n1), smoothstep(.3, .6, w.w + (stone(vec2(330.)).g - .55) * .9)); diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`{ float near = 1. - smoothstep(15., 120., length(vViewPosition)); vec2 b = texture2D(tBareN, vWorld.xz / 3.).xy * 2. - 1., r = texture2D(tRockN, vWorld.xz / 5.).xy * 2. - 1.;
          vec3 bump = vec3(mix(b * (.25 + .4 * gBare), r * 1.1, gRock) * mix(.25, 1., near), 0.); vec3 wn = normalize(vN + vec3(-bump.x, 0., -bump.y)); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`);
  }, 'ground');
  m.userData.dig = rects => { u.uDigCount.value = Math.min(8, rects.length); rects.slice(0, 8).forEach((r, i) => u.uDigs.value[i].set(r.x0, r.x1, r.z0, r.z1)); };
  return m;
}

function groundMesh(p, n) {
  const line = [], k = Math.log(WORLD_HALF / PLOT_HALF), side = n / 2, pad = 8;
  for (let i = -side; i <= side; i++) { const a = Math.abs(i); line.push(Math.sign(i) * (a <= pad ? PLOT_HALF * a / pad : PLOT_HALF * Math.exp(k * (a - pad) / (side - pad)))); }
  const w = n + 1, pos = new Float32Array(w * w * 3), splat = new Float32Array(w * w * 4), woods = new Float32Array(w * w), index = [];
  for (let j = 0, v = 0; j < w; j++) for (let i = 0; i < w; i++, v++) { const x = line[i], z = line[j]; pos[v * 3] = x; pos[v * 3 + 1] = heightAt(p, x, z); pos[v * 3 + 2] = z; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if ((i + j) % 2) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(index);
  // Slopes come from the land itself: far cells are long and thin, and their own normals would show as stripes.
  const slopes = new Float32Array(w * w * 3);
  for (let v = 0; v < w * w; v++) { const x = pos[v * 3], z = pos[v * 3 + 2], e = Math.max(.5, Math.hypot(x, z) * .012), a = heightAt(p, x - e, z) - heightAt(p, x + e, z), b = heightAt(p, x, z - e) - heightAt(p, x, z + e), l = Math.hypot(a, 2 * e, b); slopes.set([a / l, 2 * e / l, b / l], v * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(slopes, 3));
  const cell = q => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (line[m] <= q) lo = m; else hi = m - 1; } return [lo, (q - line[lo]) / (line[lo + 1] - line[lo])]; };
  g.userData.top = (x, z) => { const [i, s] = cell(x), [j, t] = cell(z), y = (a, b) => pos[((j + b) * w + i + a) * 3 + 1]; return (y(0, 0) * (1 - s) + y(1, 0) * s) * (1 - t) + (y(0, 1) * (1 - s) + y(1, 1) * s) * t; };
  const nor = g.attributes.normal, wet = hasWater(p), snowLine = p.biome === 'snow' ? -99 : p.biome === 'desert' ? 1e9 : 330;
  for (let v = 0; v < w * w; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], steep = 1 - nor.getY(v), out = Math.max(Math.abs(x), Math.abs(z)) - PLOT_HALF, rough = fbm(x / 60, z / 60, p.seed + 200, 4);
    let bare = smooth(.05, .16, steep) * .8 + Math.max(0, rough - .22) * 1.5, rock = smooth(.16, .34, steep + rough * .08);
    if (wet) { const near = 1 - smooth(WATER_LEVEL + .15, WATER_LEVEL + 1.25, y); bare = Math.max(bare, near); }
    if (p.biome === 'desert') { bare = Math.max(bare, .55 + rough); rock = smooth(.2, .45, steep); }
    if (p.road && Math.abs(z - 36) < 5) bare = 1;
    if (out < 0) bare = Math.max(0, bare - .2) * .4;
    splat.set([1, Math.min(1, bare), rock, smooth(snowLine - 70, snowLine + 130, y + rough * 130) * (1 - smooth(.34, .6, steep) * .75)], v * 4);
    const far = Math.hypot(x, z);
    woods[v] = p.biome === 'desert' ? 0 : smooth(420, 800, far) * (1 - smooth(280, 380, y + rough * 90)) * smooth(-.12 + .2 * (1 - p.forest), .2, noise(x / 260, z / 260, p.seed + 88) * .5 + rough * .6 + p.forest * .35 + smooth(40, 200, y) * .25) * .92;
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4)); g.setAttribute('woods', new THREE.BufferAttribute(woods, 1));
  return g;
}

// ---------------------------------------------------------------- trees

const SPECIES = { broadleaf: ['oak', '#c9d6a0'], aspen: ['birch', '#f0e2b0'], conifer: ['pine', '#c3d2ad'], shrub: ['oak', '#bccf95'] };
const FLUTTER = `{ vec3 wp = (instanceMatrix * vec4(position, 1.)).xyz; vec2 tr = instanceMatrix[3].xz, see = uSight.xy - cameraPosition.xz; float along = clamp(dot(tr - cameraPosition.xz, see) / max(dot(see, see), .01), 0., 1.); if (along < .6 && distance(tr, cameraPosition.xz + see * along) < uSight.z) transformed = vec3(0.); float sway = max(0., position.y) * .006; transformed.x += sin(uTime * 1.1 + wp.x * .15 + wp.z * .1) * sway; transformed.z += cos(uTime * .9 + wp.z * .17) * sway; transformed += normal * sin(uTime * 3. + wp.x * 2. + wp.y * 3.) * LEAF; }`;

export class Flora {
  async load() {
    const root = new URL('../../assets/flora/', import.meta.url), get = async f => { const r = await fetch(new URL(f, root)); if (!r.ok) throw new Error(`Could not load ${f}`); return r; };
    const index = await (await get('index.json')).json(), grass = await (await get('grass.json')).json();
    this.kinds = {};
    await Promise.all(Object.entries(index).map(async ([name, info]) => {
      const [packed] = await (await get(name + '.mesh.json')).json(), buf = Uint8Array.from(atob(packed), c => c.charCodeAt(0)).buffer, geo = part => {
        const e = info[part], g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, e.pos, e.count * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, e.nor, e.count * 4), 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, e.uv, e.count * 2), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, e.index, e.indices), 1));
        return g;
      };
      const [bark, tint] = SPECIES[name], sway = leaf => s => {
        s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FLUTTER.replace('LEAF', leaf ? '.02' : '0.'));
        if (leaf) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
          .replace('#include <opaque_fragment>', '{ vec3 sv = (viewMatrix * vec4(uSunDir, 0.)).xyz; float back = pow(clamp(dot(-normalize(vViewPosition), sv), 0., 1.), 4.); outgoingLight += diffuseColor.rgb * uSunCol * back * .16 * (.4 + .6 * clamp(dot(normal, sv) + .5, 0., 1.)); }\n#include <opaque_fragment>');
      };
      const leafMap = texture(`flora/leaf_${name}.webp`, true); leafMap.flipY = true;
      this.kinds[name] = { info, bark: geo('bark'), leaf: geo('leaf'),
        barkMat: dress(new THREE.MeshStandardMaterial({ map: texture(`flora/bark_${bark}_color.webp`, true), normalMap: texture(`flora/bark_${bark}_normal.webp`), roughness: 1 }), sway(false), 'bark'),
        leafMat: dress(new THREE.MeshStandardMaterial({ map: leafMap, color: tint, alphaTest: .42, side: THREE.DoubleSide, roughness: .75, envMapIntensity: 1.6 }), sway(true), 'leaf'),
        farMat: this.farMaterial(name, info) };
    }));
    this.blade = new THREE.BufferGeometry(); this.blade.setAttribute('position', new THREE.Float32BufferAttribute(grass.pos, 3)); this.blade.setAttribute('uv', new THREE.Float32BufferAttribute(grass.uv.map((v, i) => i % 2 ? 1 - v : v), 2));
    this.blade.setAttribute('normal', new THREE.Float32BufferAttribute(grass.pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); this.blade.setIndex(grass.index);
    const rnd = random(3), stone = new THREE.IcosahedronGeometry(.5, 4), sp = stone.attributes.position, seen = new Map();
    for (let i = 0; i < sp.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(sp, i), k = v.toArray().map(q => q.toFixed(4)).join();
      if (!seen.has(k)) { const r = 1 + .32 * noise(v.x * 3 + 9, v.y * 3 + v.z * 2, 5) + .12 * noise(v.x * 8, v.z * 8 + v.y * 6, 8); seen.set(k, r); }
      v.multiplyScalar(seen.get(k)); sp.setXYZ(i, v.x, Math.max(v.y * .8, -.3), v.z);
    }
    stone.computeVertexNormals(); this.stone = stone; void rnd;
  }

  farMaterial(name, info) {
    const map = texture(`flora/${name}_far.webp`, true); map.flipY = true; map.anisotropy = 1;
    return new THREE.ShaderMaterial({ alphaToCoverage: true, uniforms: { ...shared, tMap: { value: map }, uSky: { value: Flora.sky }, uTint: { value: col(SPECIES[name][1]) } },
      vertexShader: /* glsl */`varying vec2 vUv, vQ; varying vec3 vWorld, vNor; varying float vTone; 
        void main() { vec3 o = instanceMatrix[3].xyz; float s = length(instanceMatrix[1].xyz), yaw = atan(-instanceMatrix[0].z, instanceMatrix[0].x);
          vec3 t = cameraPosition - o; t.y = 0.; t = normalize(t); vec3 r = vec3(t.z, 0., -t.x); float size = ${info.size.toFixed(3)} * s;
          vec3 p = o + r * position.x * size + vec3(0., position.y * size - .1, 0.); float a = floor((atan(t.x, t.z) - yaw) / .785398 + .5); a = mod(a + 16., 8.);
          vUv = (vec2(mod(a, 4.), floor(a / 4.)) + clamp(uv, .004, .996)) / vec2(4., 2.); vQ = uv; vWorld = p; vTone = fract(sin(dot(o.xz, vec2(12.9, 78.2))) * 43758.5);
          vNor = normalize(r * position.x * 1.7 + vec3(0., position.y * 1.6 - .5, 0.) + t * .55); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: HAZE + /* glsl */`varying vec2 vUv, vQ; varying vec3 vWorld, vNor; varying float vTone; uniform sampler2D tMap; uniform vec3 uSunCol, uSky, uTint;
        void main() { vec4 c = texture2D(tMap, vUv); float a = (c.a - .45) / max(fwidth(c.a), .0001) + .5; if (a < .05) discard;
          vec3 n = normalize(vNor); float l = clamp(dot(n, uSunDir) * .65 + .35, 0., 1.);
          vec3 q = c.rgb * uTint * (.8 + .45 * vTone) * (uSunCol * l * .8 + uSky * (.55 + .45 * n.y)) / 3.14159; 
          gl_FragColor = vec4(haze(q, vWorld, cameraPosition), clamp(a, 0., 1.)); }` });
  }
}
Flora.sky = new THREE.Color();

const card = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);

export class Land {
  constructor(scene, flora, quality) { this.scene = scene; this.flora = flora; this.quality = quality; this.group = new THREE.Group(); scene.add(this.group); this.planted = new THREE.Group(); scene.add(this.planted); }

  build(p) {
    this.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.userData.own) o.geometry.dispose(); }); this.group.clear();
    const q = this.quality; this.plot = p;
    this.groundMat = groundMaterial(p);
    this.ground = new THREE.Mesh(groundMesh(p, q.ground), this.groundMat); this.ground.userData.own = true; this.ground.receiveShadow = true; this.group.add(this.ground); const top = this.ground.geometry.userData.top;
    if (hasWater(p)) { const w = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2).rotateX(-Math.PI / 2), water(.72)); w.userData.own = true; w.position.y = WATER_LEVEL; w.renderOrder = -1; this.group.add(w); }
    if (p.road) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), surface('asphalt'), 1); m.setMatrixAt(0, new THREE.Matrix4().makeScale(360, .1, 6).setPosition(0, .02, 36)); m.receiveShadow = true; this.group.add(m); }
    const all = scatter(p, Math.round(q.trees * (.12 + .88 * p.forest))), near = [], far = [], rocks = []; for (const t of all) t.y = top(t.x, t.z);
    let budget = q.nearTrees;
    for (const t of all) { if (t.kind === 'rock') rocks.push(t); else if (t.kind === 'shrub' ? t.far < 60 : budget > 0 && t.far < 110) { near.push(t); if (t.kind !== 'shrub') budget--; } else far.push(t); }
    this.trees(near, this.group);
    for (const kind of Object.keys(this.flora.kinds)) {
      const list = far.filter(t => t.kind === kind); if (!list.length) continue;
      const m = new THREE.InstancedMesh(card, this.flora.kinds[kind].farMat, list.length); list.forEach((t, i) => m.setMatrixAt(i, place(t))); m.frustumCulled = false; this.group.add(m);
    }
    this.rocks(rocks, this.group);
    this.meadow(p);
  }

  trees(list, parent) {
    for (const kind of Object.keys(this.flora.kinds)) {
      const own = list.filter(t => t.kind === kind), k = this.flora.kinds[kind]; if (!own.length) continue;
      for (const [g, mat] of [[k.bark, k.barkMat], [k.leaf, k.leafMat]]) {
        const m = new THREE.InstancedMesh(g, mat, own.length); own.forEach((t, i) => m.setMatrixAt(i, place(t))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.ids = own.map(t => t.id); parent.add(m);
      }
    }
  }

  rocks(list, parent) {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(this.flora.stone, surface('boulder'), list.length);
    list.forEach((t, i) => m.setMatrixAt(i, place(t).multiply(new THREE.Matrix4().makeScale(1.6, 1.25, 1.35)))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.ids = list.map(t => t.id); parent.add(m);
  }

  meadow(p) {
    const l = LOOK[p.biome], n = Math.round(this.quality.grass * l[5]), rnd = random(p.seed + 9); this.blades = [];
    for (let i = 0; i < n; i++) {
      const r = i < n * .62 ? 34 * Math.sqrt(rnd()) : 30 + 48 * rnd(), a = rnd() * Math.PI * 2, x = Math.cos(a) * r * 1.12, z = Math.sin(a) * r * 1.12, y = heightAt(p, x, z);
      if (hasWater(p) && y < WATER_LEVEL + .55 || p.road && Math.abs(z - 36) < 3.4) continue;
      const patch = .5 + fbm(x / 11, z / 11, p.seed + 300, 3); if (rnd() > .45 + patch) continue;
      this.blades.push({ x, y, z, yaw: rnd() * 6.28, s: l[6] * (.55 + .75 * rnd()) * (.7 + .6 * patch), t: patch * .6 + rnd() * .4 });
    }
    if (!this.blades.length) { this.grass = null; return; }
    const tint = col(l[4]), dry = col(l[1]);
    const mat = dress(new THREE.MeshStandardMaterial({ map: texture('flora/grass.webp', true), alphaTest: .35, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .9 }), s => {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        { vec3 o = instanceMatrix[3].xyz; float d = distance(o, cameraPosition), k = 1. - smoothstep(45., 85., d); transformed.y *= k; vUp = position.y / 2.;
          float g = sin(uTime * 1.4 + o.x * .35 + o.z * .22) + .5 * sin(uTime * 2.7 + o.z * .9); transformed.xz += g * .13 * vUp * vUp; }`).replace('#include <common>', '#include <common>\nvarying float vUp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);').replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.rgb = diffuse * vColor * (.45 + .75 * pow(texture2D(map, vMapUv).g, .7)) * mix(.42, 1.15, smoothstep(0., .5, vUp));');
    }, 'grass');
    this.grass = new THREE.InstancedMesh(this.flora.blade, mat, this.blades.length); this.grass.frustumCulled = false; this.grass.receiveShadow = true;
    const c = new THREE.Color(); this.blades.forEach((b, i) => this.grass.setColorAt(i, c.copy(tint).lerp(dry, Math.min(1, b.t)).multiplyScalar(.8 + b.t * .3))); this.group.add(this.grass);
    this.clear([]);
  }

  // Keeps grass out of buildings, paving and pools. Boxes are { x0, x1, z0, z1 }.
  clear(boxes) {
    if (!this.grass) return;
    const m = new THREE.Matrix4();
    this.blades.forEach((b, i) => {
      const hide = boxes.some(r => b.x > r.x0 && b.x < r.x1 && b.z > r.z0 && b.z < r.z1), s = hide ? 0 : b.s;
      this.grass.setMatrixAt(i, m.makeRotationY(b.yaw).scale(new THREE.Vector3(s * 1.15, s * .55, s * 1.15)).setPosition(b.x, b.y - .02, b.z));
    });
    this.grass.instanceMatrix.needsUpdate = true;
  }

  plant(items) {      // trees and boulders the player has placed
    this.planted.traverse(o => o.isInstancedMesh && o.dispose()); this.planted.clear();
    const list = items.map(i => ({ id: i.id, kind: i.flora, x: i.at[0], y: 0, z: i.at[1], yaw: i.yaw, scale: i.scale }));
    this.trees(list.filter(t => t.kind !== 'rock'), this.planted); this.rocks(list.filter(t => t.kind === 'rock'), this.planted);
  }
}
const place = t => new THREE.Matrix4().makeRotationY(t.yaw).scale(new THREE.Vector3(t.scale, t.scale, t.scale)).setPosition(t.x, t.y - .05, t.z);
