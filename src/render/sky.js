// The sky. Air and clouds are worked out properly but only when the time of day changes: they are drawn once
// into a panorama, which then costs almost nothing per frame. It also supplies the light and reflections.
import * as THREE from 'three';
import { random } from '../core/math.js';

const RAY = [5.8e-6, 13.5e-6, 33.1e-6], MIE = 6e-6, R0 = 6360e3, R1 = 6440e3, SUN = 20;

const leave = (o, d, r) => { const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r; return -b + Math.sqrt(Math.max(0, b * b - c)); };
function depth(o, d) {     // air and haze between a point and space
  const l = leave(o, d, R1), n = 12; let a = 0, m = 0;
  for (let i = 0; i < n; i++) { const t = (i + .5) * l / n, h = Math.hypot(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t) - R0; a += Math.exp(-h / 8000) * l / n; m += Math.exp(-h / 1200) * l / n; }
  return [a, m];
}
const through = ([a, m]) => RAY.map(b => Math.exp(-b * a - MIE * 1.1 * m));
export const sunlight = dir => through(depth([0, R0 + 50, 0], [dir[0], Math.max(dir[1], .005), dir[2]])).map(v => v * SUN);

function airlight(d, sun) {
  const o = [0, R0 + 50, 0], l = leave(o, d, R1), n = 16, out = [0, 0, 0], mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
  const pr = .0597 * (1 + mu * mu), g = .78, pm = .0796 * (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5;
  let a = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const t = l * ((i + .5) / n) ** 2, dt = l * (((i + 1) / n) ** 2 - (i / n) ** 2), p = [d[0] * t, o[1] + d[1] * t, d[2] * t], h = Math.max(0, Math.hypot(...p) - R0);
    const ra = Math.exp(-h / 8000) * dt, mi = Math.exp(-h / 1200) * dt, s = depth(p, sun);
    a += ra / 2; m += mi / 2;
    const T = through([a + s[0], m + s[1]]);
    for (let k = 0; k < 3; k++) out[k] += T[k] * (RAY[k] * ra * pr + MIE * mi * pm);
    a += ra / 2; m += mi / 2;
  }
  return out.map(v => v * SUN);
}

export function sunDirection(hour) {     // a spring day at about 43 degrees north; +z is south
  const h = (hour - 12) / 12 * Math.PI, lat = .75, dec = .2;
  const y = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h);
  const west = Math.cos(dec) * Math.sin(h), south = Math.sin(lat) * Math.cos(dec) * Math.cos(h) - Math.cos(lat) * Math.sin(dec);
  return [-west, y, south];
}

function cloudNoise() {
  const n = 48, rnd = random(11), data = new Uint8Array(n ** 3 * 2);
  const lattices = [4, 8, 16, 32].map(p => ({ p, v: Float32Array.from({ length: p ** 3 }, rnd) }));
  const read = ({ p, v }, x, y, z) => {
    const f = q => { const t = q * p, i = Math.floor(t), r = t - i; return [i % p, (i + 1) % p, r * r * (3 - 2 * r)]; };
    const [a, A, u] = f(x), [b, B, w] = f(y), [c, C, s] = f(z), g = (i, j, k) => v[i + p * (j + p * k)], mix = (l, m, t) => l + (m - l) * t;
    return mix(mix(mix(g(a, b, c), g(A, b, c), u), mix(g(a, B, c), g(A, B, c), u), w), mix(mix(g(a, b, C), g(A, b, C), u), mix(g(a, B, C), g(A, B, C), u), w), s);
  };
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i += 2) {
    const o = lattices.map(l => read(l, x / n, y / n, z / n));
    data[i] = 255 * (o[0] * .55 + o[1] * .27 + o[2] * .18); data[i + 1] = 255 * (o[1] * .3 + o[2] * .4 + o[3] * .3);
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const AIR = /* glsl */`
precision highp float; precision highp sampler3D;
varying vec2 vUv;
uniform vec3 uSun, uSunColor, uZenith, uGround; uniform float uPower, uCloud, uNight, uWhole; uniform sampler3D uNoise;
const float PI = 3.14159265, R0 = 6360e3, R1 = 6440e3; const vec3 RAY = vec3(5.8e-6, 13.5e-6, 33.1e-6); const float MIE = 6e-6;
float leave(vec3 o, vec3 d, float r) { float b = dot(o, d); return -b + sqrt(max(0., b * b - dot(o, o) + r * r)); }
vec2 depthTo(vec3 o, vec3 d) { float l = leave(o, d, R1) / 6.; vec2 s = vec2(0.); for (int i = 0; i < 6; i++) { float h = max(0., length(o + d * l * (float(i) + .5)) - R0); s += vec2(exp(-h / 8000.), exp(-h / 1200.)) * l; } return s; }
vec3 air(vec3 d) {
  vec3 o = vec3(0., R0 + 50., 0.), sum = vec3(0.); float l = leave(o, d, R1), mu = dot(d, uSun); vec2 a = vec2(0.);
  float pr = .0597 * (1. + mu * mu), g = .78, pm = .0796 * (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5);
  for (int i = 0; i < 16; i++) {
    float f = (float(i) + .5) / 16., t = l * f * f, dt = l * (2. * float(i) + 1.) / 256.; vec3 p = o + d * t; float h = max(0., length(p) - R0);
    vec2 r = vec2(exp(-h / 8000.), exp(-h / 1200.)) * dt, s = a + r * .5 + depthTo(p, uSun); a += r;
    sum += exp(-RAY * s.x - MIE * 1.1 * s.y) * (RAY * r.x * pr + MIE * r.y * pm + RAY * r.x * .018 + MIE * r.y * .01);
  }
  return sum * uPower;
}
float thick(vec3 p, float fine) {
  float h = (p.y - 1500.) / 1300.; if (h < 0. || h > 1.) return 0.;
  float shape = texture(uNoise, vec3(p.xz / 13000., p.y / 21000.)).r * .62 + texture(uNoise, vec3(p.xz / 4300. + .37, p.y / 4300.)).r * .38;
  float wide = texture(uNoise, vec3(p.xz / 52000. + .7, .3)).r;
  float cover = mix(.36, .66, uCloud) + (wide - .5) * .35;
  float body = shape - (1. - cover) - .22 * h * h - .1 * smoothstep(.15, 0., h);
  if (fine > .5) body -= (texture(uNoise, p.xzy / 1150.).g - .3) * .17 * (1. - clamp(body * 3., 0., 1.));
  return clamp(body * 7., 0., 1.);
}
float hg(float mu, float g) { return .0796 * (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5); }
void main() {
  vec3 d; float az = (vUv.x - .5) * 2. * PI;
  float el = uWhole > .5 ? (vUv.y - .5) * PI : vUv.y * vUv.y * PI * .5;
  d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  vec3 up = vec3(d.x, max(d.y, .004), d.z); up = normalize(up);
  vec3 c = air(up);
  if (uNight > .01) { c += vec3(.0016, .0024, .0046) * uNight; }
  float haze = exp(-max(d.y, 0.) * 9.);
  if (d.y > .015) {
    float near = 1500. / d.y, far = 2800. / d.y; const int N = 56;
    float dt = min(far - near, 9000.) / float(N), mu = dot(d, uSun), T = 1.; vec3 L = vec3(0.);
    float t = near + dt * (.2 + .6 * fract(dot(gl_FragCoord.xy, vec2(.7548777, .5698403))));
    float phase = mix(hg(mu, .72), hg(mu, -.15), .45);
    for (int i = 0; i < N; i++, t += dt) {
      vec3 p = d * t; float s = thick(p, 1.); if (s < .003) continue;
      float shade = 0.; for (int k = 1; k <= 4; k++) shade += thick(p + uSun * float(k * k) * 45., 0.) * float(2 * k - 1) * 45.;
      float h = (p.y - 1500.) / 1300., e = s * .0055;
      vec3 lit = uSunColor * (exp(-shade * .011) * phase + exp(-shade * .0025) * .028) * (1. - .6 * exp(-s * 5.)) * 1.7 + uZenith * mix(.45, 1.1, h);
      float a = exp(-e * dt); L += T * lit * (1. - a); T *= a; if (T < .02) break;
    }
    float fade = exp(-near / 42000.); c = mix(c, c * T + L, fade);
  }
  if (uWhole > .5 && d.y < 0.) c = mix(c, uGround, smoothstep(0., -.06, d.y));
  gl_FragColor = vec4(min(c, vec3(60.)), 1.);
}`;

export class Sky {
  constructor(renderer, scene, wide) {
    this.renderer = renderer; this.scene = scene;
    const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.picture = new THREE.WebGLRenderTarget(wide, wide / 4, half);
    this.picture.texture.wrapS = THREE.RepeatWrapping;
    this.around = new THREE.WebGLRenderTarget(512, 256, half);
    this.around.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pass = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: AIR, depthTest: false, depthWrite: false, uniforms: {
      uSun: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
      uPower: { value: 1 }, uCloud: { value: .4 }, uNight: { value: 0 }, uWhole: { value: 0 }, uNoise: { value: cloudNoise() } } });
    this.stage = new THREE.Scene(); this.stage.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pass)); this.stage.children[0].frustumCulled = false;
    this.eye = new THREE.Camera();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uMap: { value: this.picture.texture }, uSun: { value: new THREE.Vector3() }, uDisc: { value: new THREE.Color() }, uNight: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */`varying vec3 vD; uniform sampler2D uMap; uniform vec3 uSun, uDisc; uniform float uNight;
        float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        void main() { vec3 d = normalize(vD); float el = asin(clamp(d.y, 0., 1.)); vec2 uv = vec2(atan(d.x, d.z) / 6.2831853 + .5, sqrt(el / 1.5707963));
          vec3 c = textureLod(uMap, uv, 0.).rgb;
          c += uDisc * smoothstep(.99985, .99993, dot(d, uSun)) * step(0., d.y);
          if (uNight > .01 && d.y > 0.) { vec3 q = d * 190., g = floor(q); float r = h3(g); vec3 o = fract(q) - .5; c += uNight * step(.9965, r) * smoothstep(.32, 0., length(o)) * .05 * fract(r * 991.) * exp(-c.b * 90.); }
          gl_FragColor = vec4(c, 1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);
  }

  // Redraws everything for a time of day. Returns the light the rest of the scene needs.
  update(hour, cloud, ground) {
    const real = sunDirection(hour), night = Math.min(1, Math.max(0, (-real[1] - .02) / .1));
    const day = real[1] > -.055;
    const dir = day ? [real[0], Math.max(real[1], .012), real[2]] : [-.45, .66, .6], l = Math.hypot(...dir), sun = dir.map(v => v / l);
    const dim = day ? Math.min(1, Math.max(.05, (real[1] + .055) / .07)) : .012, veil = 1 - .72 * Math.max(0, cloud - .6) / .4;
    const tint = day ? [1, 1, 1] : [.62, .78, 1], color = sunlight(sun).map((v, i) => v * dim * tint[i]), scale = dim * (1 + .25 * cloud);
    const zenith = airlight([0, 1, 0], sun).map(v => v * scale), u = this.pass.uniforms;
    u.uSun.value.set(...sun); u.uSunColor.value.setRGB(...color); u.uZenith.value.setRGB(...zenith.map(v => v * 1.6)); u.uPower.value = SUN * scale; u.uCloud.value = cloud; u.uNight.value = night;
    const down = Math.max(.1, sun[1]); u.uGround.value.setRGB(...ground.map((g, i) => g * (color[i] * down * veil + zenith[i] * 3) / Math.PI));
    const old = this.renderer.getRenderTarget(), tone = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping;
    u.uWhole.value = 0; this.renderer.setRenderTarget(this.picture); this.renderer.render(this.stage, this.eye);
    u.uWhole.value = 1; this.renderer.setRenderTarget(this.around); this.renderer.render(this.stage, this.eye);
    this.env?.dispose(); this.env = this.pmrem.fromEquirectangular(this.around.texture); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 1.6;
    this.renderer.setRenderTarget(old); this.renderer.toneMapping = tone;
    const d = this.dome.material.uniforms; d.uSun.value.set(...sun); d.uDisc.value.setRGB(...color.map(v => v * (day ? 60 * veil : 25))); d.uNight.value = night;
    const flat = (x, z) => airlight([x, .035, z].map(v => v / Math.hypot(x, .035, z)), sun).map(v => v * scale * 1.12), s = Math.hypot(sun[0], sun[2]) || 1;
    return { sun, color: color.map(v => v * veil), zenith, night, away: flat(-sun[0] / s, -sun[2] / s), toward: flat(sun[0] / s, sun[2] / s) };
  }
}
