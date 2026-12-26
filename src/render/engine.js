// Puts the picture together: ground, sky, building pieces, light and the finishing pass.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ITEMS, ST } from '../core/catalogue.js';
import { Flora, groundColor, Land } from './land.js';
import { lightGrid } from './light-grid.js';
import { setAnisotropy, shared, surface } from './materials.js';
import { Sky } from './sky.js';

export const QUALITY = {
  light: { name: 'Light', ratio: 1.25, shadow: 2048, sky: 2048, ground: 220, trees: 700, nearTrees: 6, grass: 9000, samples: 4, ao: false },
  balanced: { name: 'Balanced', ratio: 1.6, shadow: 2048, sky: 3072, ground: 288, trees: 1300, nearTrees: 12, grass: 20000, samples: 4, ao: true },
  best: { name: 'Best', ratio: 2, shadow: 4096, sky: 4096, ground: 384, trees: 2600, nearTrees: 28, grass: 48000, samples: 4, ao: true },
};

function wedge() {
  const p = [[-.5, -.5], [.5, -.5], [-.5, .5]], pos = [], nor = [], q = (a, b, c, n) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) nor.push(...n); }, v = (i, z) => [...p[i], z];
  q(v(0, .5), v(1, .5), v(2, .5), [0, 0, 1]); q(v(0, -.5), v(2, -.5), v(1, -.5), [0, 0, -1]);
  const r = Math.SQRT1_2; for (const [i, j, n] of [[0, 1, [0, -1, 0]], [1, 2, [r, r, 0]], [2, 0, [-1, 0, 0]]]) { q(v(i, -.5), v(j, -.5), v(j, .5), n); q(v(i, -.5), v(j, .5), v(i, .5), n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  return g;
}
const SHAPES = {
  box: () => new THREE.BoxGeometry(), soft: () => new RoundedBoxGeometry(1, 1, 1, 4, .16), cylinder: () => new THREE.CylinderGeometry(.5, .5, 1, 20),
  ball: () => new THREE.SphereGeometry(.5, 28, 18), cone: () => new THREE.ConeGeometry(.5, 1, 24), wedge,
};

const COPY = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = 'uniform sampler2D tDepth; uniform vec2 uClip; float dist(vec2 p) { float d = texture2D(tDepth, p).r * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - d * (uClip.y - uClip.x)); }';
const AO = /* glsl */`varying vec2 vUv; ${DEPTH} uniform vec2 uLens, uPx;
vec3 at(vec2 p) { return vec3((p * 2. - 1.) * uLens, -1.) * dist(p); }
void main() { vec3 p = at(vUv); if (-p.z > 90.) { gl_FragColor = vec4(1.); return; }
  vec3 dx = at(vUv + vec2(uPx.x, 0.)) - p, ex = p - at(vUv - vec2(uPx.x, 0.)), dy = at(vUv + vec2(0., uPx.y)) - p, ey = p - at(vUv - vec2(0., uPx.y));
  vec3 n = normalize(cross(abs(dx.z) < abs(ex.z) ? dx : ex, abs(dy.z) < abs(ey.z) ? dy : ey));
  float turn = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, s = 0.; float R = clamp(-p.z * .05, .28, 1.1);
  for (int i = 0; i < 12; i++) { float f = (float(i) + .5) / 12., a = turn + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * sqrt(f) * R / (-p.z * uLens) * .5;
    vec3 v = at(vUv + o) - p; float l = length(v); s += max(0., dot(n, v) / (l + 1e-4) - .12) * smoothstep(R * 1.6, R * .3, l); }
  gl_FragColor = vec4(vec3(clamp(1. - s / 12. * 2.1, 0., 1.)), 1.); }`;
const FINISH = /* glsl */`varying vec2 vUv; uniform sampler2D tColor, tAo; ${DEPTH} uniform vec2 uAoPx; uniform float uExposure, uAoOn, uTime; uniform vec3 uGrade;
vec3 film(vec3 x) { // filmic curve fitted to the ACES reference
  const mat3 a = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), b = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  x = a * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return clamp(b * x, 0., 1.); }
void main() { vec3 c = texture2D(tColor, vUv).rgb;
  if (uAoOn > .5) { float z = dist(vUv), s = 0., w = 0.; for (int i = -1; i <= 2; i++) for (int j = -1; j <= 2; j++) { vec2 q = vUv + (vec2(i, j) - .5) * uAoPx; float k = exp(-abs(dist(q) - z) / (z * .02 + .02)); s += texture2D(tAo, q).r * k; w += k; } c *= mix(1., w > .001 ? s / w : 1., .85); }
  vec3 glow = textureLod(tColor, vUv, 3.5).rgb * .4 + textureLod(tColor, vUv, 5.).rgb * .35 + textureLod(tColor, vUv, 6.5).rgb * .25; c = mix(c, min(glow, vec3(30.)), .045);
  vec2 v = vUv - .5; c *= 1. - dot(v, v) * .42; c = film(c * uExposure * uGrade);
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.06); c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012; gl_FragColor = vec4(c, 1.); }`;

export class Engine {
  constructor(canvas, quality) {
    this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = false;
    setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(45, 1, .08, 7000);
    this.sun = new THREE.DirectionalLight(); this.sun.castShadow = true; this.sun.shadow.mapSize.set(quality.shadow, quality.shadow); this.sun.shadow.bias = -.0003; this.sun.shadow.normalBias = .035;
    Object.assign(this.sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 220 }); this.scene.add(this.sun, this.sun.target);
    this.sky = new Sky(r, this.scene, quality.sky); this.flora = new Flora(); this.land = new Land(this.scene, this.flora, quality);
    this.building = new THREE.Group(); this.scene.add(this.building);
    this.shapes = Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()])); this.meshes = new Map();
    this.exposure = .5; this.hidden = () => false; this.progress = 12; this.marks = new THREE.Group(); this.scene.add(this.marks);
    this.finish = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.finish.add(this.quad); this.flat = new THREE.Camera();
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: COPY, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.aoPass = pass(AO, { tDepth: { value: null }, uClip: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() } });
    this.endPass = pass(FINISH, { tColor: { value: null }, tAo: { value: null }, tDepth: { value: null }, uClip: { value: new THREE.Vector2() }, uAoPx: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uAoOn: { value: 0 }, uTime: { value: 0 }, uGrade: { value: new THREE.Vector3(1, 1, 1) } });
    this.jobs = 0; this.done = 0;
    try { this.worker = new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = e => this.applyGrid(e.data); this.worker.onerror = () => { this.worker = null; if (this.lastJob) this.applyGrid({ job: this.jobs, result: lightGrid(this.lastJob) }); }; } catch { this.worker = null; }
  }

  resize(w, h, dpr) {
    const ratio = Math.min(dpr, this.quality.ratio) * (this.scale || 1), W = Math.max(2, Math.round(w * ratio)), H = Math.max(2, Math.round(h * ratio));
    this.size = [w, h, dpr]; if (this.target?.width === W && this.target.height === H) return;
    this.renderer.setPixelRatio(1); this.renderer.setSize(W, H, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.target?.depthTexture.dispose(); this.target?.dispose(); this.ao?.dispose();
    this.target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.quality.samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    this.ao = new THREE.WebGLRenderTarget(Math.ceil(W / 2), Math.ceil(H / 2), { depthBuffer: false });
  }

  setPlot(plot) { this.plot = plot; this.land.build(plot); this.setTime(plot.hour); }

  setTime(hour) {
    const s = this.light = this.sky.update(hour, this.plot.cloud, groundColor(this.plot));
    this.sun.position.set(...s.sun).multiplyScalar(110); this.sun.color.setRGB(...s.color); this.sun.intensity = 1;
    shared.uSunDir.value.set(...s.sun); shared.uSunCol.value.setRGB(...s.color); shared.uAway.value.setRGB(...s.away); shared.uToward.value.setRGB(...s.toward);
    Flora.sky.setRGB(...s.zenith.map(v => v * 7.5));
    const level = s.color[1] * Math.max(.12, s.sun[1]) * .32 + s.zenith[1] * 1.1; this.dayExposure = Math.min(26, 1.35 / Math.max(level, .012) ** .82); 
    this.renderer.shadowMap.needsUpdate = true; this.relight();
  }

  // built is the result of construct(); b the building it came from.
  setBuilding(b, built) {
    this.b = b; this.built = built; this.show();
    const boxes = built.digs.map(d => ({ x0: d.x0 + .7, x1: d.x1 - .7, z0: d.z0 + .7, z1: d.z1 - .7 }));
    for (const s of b.surfaces) boxes.push({ x0: s.min[0] - .1, x1: s.max[0] + .1, z0: s.min[1] - .1, z1: s.max[1] + .1 });
    this.land.clear(boxes); this.land.plant(b.items.filter(i => ITEMS[i.kind].flora).map(i => ({ ...i, flora: ITEMS[i.kind].flora }))); this.relight();
  }

  // Draws the pieces that are standing at the current progress and not hidden by the cutaway.
  show(progress = this.progress) {
    this.progress = progress; if (!this.built) return;
    const groups = new Map();
    for (const p of this.built.parts) { if (p.from > progress || progress >= p.until || this.hidden(p)) continue; const k = p.shape + '|' + p.mat; let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(p); }
    for (const [k, m] of this.meshes) if (!groups.has(k)) m.visible = false;
    for (const [k, list] of groups) {
      let m = this.meshes.get(k); const [shape, mat] = k.split('|');
      if (!m || m.instanceMatrix.count < list.length) {
        if (m) { this.building.remove(m); m.dispose(); }
        m = new THREE.InstancedMesh(this.shapes[shape], surface(mat, shape === 'cylinder'), Math.ceil(list.length * 1.3) + 8); m.frustumCulled = false; m.castShadow = !['glass', 'water', 'lamp_glow', 'fire'].includes(mat); m.receiveShadow = true; if (mat === 'glass') m.renderOrder = 3;
        this.building.add(m); this.meshes.set(k, m);
      }
      const a = m.instanceMatrix.array; let o = 0;
      for (const { ax, ay, az, s, c } of list) { a[o++] = ax[0] * s[0]; a[o++] = ax[1] * s[0]; a[o++] = ax[2] * s[0]; a[o++] = 0; a[o++] = ay[0] * s[1]; a[o++] = ay[1] * s[1]; a[o++] = ay[2] * s[1]; a[o++] = 0; a[o++] = az[0] * s[2]; a[o++] = az[1] * s[2]; a[o++] = az[2] * s[2]; a[o++] = 0; a[o++] = c[0]; a[o++] = c[1]; a[o++] = c[2]; a[o++] = 1; }
      m.count = list.length; m.visible = true; m.instanceMatrix.needsUpdate = true; m.userData.parts = list; m.boundingSphere = null;
    }
    const digging = progress >= ST.footings && progress < ST.structure; this.land.groundMat?.userData.dig(digging ? this.built.digs : []); this.land.planted.visible = progress >= ST.landscape;
    this.renderer.shadowMap.needsUpdate = true;
  }

  relight() {
    if (!this.built || !this.light) return;
    clearTimeout(this.relightSoon); this.relightSoon = setTimeout(() => this.relightNow(), 60);
  }
  relightNow() {
    const inGrid = new Set(['wall', 'floor', 'ceiling', 'roof', 'opening', 'form']), solids = [], lamps = [];
    for (const p of this.built.parts) if (p.from <= this.progress && this.progress < p.until && !this.hidden(p) && inGrid.has(p.cls) && p.mat !== 'glass' && p.s[0] * p.s[1] + p.s[1] * p.s[2] + p.s[0] * p.s[2] > .12) solids.push(...p.c, ...p.ax, ...p.ay, ...p.az, ...p.s);
    if (this.progress >= ST.fitout) for (const l of this.built.lights) lamps.push(...l.at, l.lumens);
    this.lastJob = { job: ++this.jobs, solids: new Float32Array(solids), lamps: new Float32Array(lamps), sun: this.light.sun };
    if (this.worker) this.worker.postMessage(this.lastJob); else this.applyGrid({ job: this.jobs, result: lightGrid(this.lastJob) });
  }
  applyGrid({ job, result }) {
    this.done = Math.max(this.done, job); if (job !== this.jobs) return;
    this.grid = result; if (!result) { shared.uGridOn.value = 0; return; }
    const { dims, min, cell } = result, half = new Uint16Array(result.data.length);
    for (let i = 0; i < half.length; i++) half[i] = result.data[i] ? THREE.DataUtils.toHalfFloat(Math.min(60000, result.data[i])) : 0;
    this.gridTex?.dispose(); const t = this.gridTex = new THREE.Data3DTexture(half, ...dims); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    shared.uGrid.value = t; shared.uGridMin.value.set(...min); shared.uGridSpan.value.set(...dims.map(v => v * cell)); shared.uGridOn.value = 1;
  }

  // How brightly lit the air is at a point: 1 in the open, near 0 deep indoors. Eyes adjust to this.
  brightness(p) {
    const g = this.grid; if (!g) return 1;
    const i = [p.x, p.y, p.z].map((v, k) => Math.floor((v - g.min[k]) / g.cell)); if (i.some((v, k) => v < 0 || v >= g.dims[k])) return 1;
    const o = (i[0] + g.dims[0] * (i[1] + g.dims[1] * i[2])) * 4; if (!g.data[o + 3]) return this.lastBright ?? 1;
    const L = this.light, open = L.zenith[1] * 3.4 + 1e-4;
    return this.lastBright = Math.min(1, g.data[o] + (g.data[o + 1] * L.color[1] * 1.05 + g.data[o + 2] * .0085) / open);
  }

  eyes() { const b = this.brightness(this.camera.position), t = Math.min(1, Math.max(0, (.95 - b) / .35)); return 1 + t * (Math.min(9, 1.9 / Math.max(.05, b)) - 1); }

  render(dt, time, adapt) {
    shared.uTime.value = time;
    const want = this.dayExposure * (adapt ? this.eyes() : 1);
    this.exposure += (want - this.exposure) * Math.min(1, dt * 2.2);
    const r = this.renderer, cam = this.camera; r.info.reset();
    r.setRenderTarget(this.target); r.render(this.scene, cam);
    const clip = [cam.near, cam.far], u = this.endPass.uniforms, on = this.quality.ao;
    if (on) {
      const a = this.aoPass.uniforms, t = Math.tan(cam.fov * Math.PI / 360) / cam.zoom; a.tDepth.value = this.target.depthTexture; a.uClip.value.set(...clip); a.uLens.value.set(t * cam.aspect, t); a.uPx.value.set(1 / this.target.width, 1 / this.target.height);
      this.quad.material = this.aoPass; r.setRenderTarget(this.ao); r.render(this.finish, this.flat);
    }
    u.tColor.value = this.target.texture; u.tAo.value = this.ao.texture; u.tDepth.value = this.target.depthTexture; u.uClip.value.set(...clip); u.uAoPx.value.set(1 / this.ao.width, 1 / this.ao.height); u.uAoOn.value = on ? 1 : 0; u.uExposure.value = this.exposure; u.uTime.value = time % 10;
    this.quad.material = this.endPass; r.setRenderTarget(null); r.render(this.finish, this.flat);
  }
}
