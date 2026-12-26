// Materials. All of them share the same extra shading: light from the grid in light-grid.js and distance haze.
import * as THREE from 'three';
import { MATERIALS } from '../core/catalogue.js';

const empty3d = new THREE.Data3DTexture(new Uint8Array([255, 0, 0, 255]), 1, 1, 1); empty3d.needsUpdate = true;
export const shared = {
  uGrid: { value: empty3d }, uGridMin: { value: new THREE.Vector3() }, uGridSpan: { value: new THREE.Vector3(1, 1, 1) }, uGridOn: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uLamp: { value: new THREE.Color(1, .77, .52) },
  uAway: { value: new THREE.Color() }, uToward: { value: new THREE.Color() }, uHaze: { value: 1 / 5200 }, uTime: { value: 0 },
  uSight: { value: new THREE.Vector4() },   // x, z the camera looks at; how far off that line trees step aside; unused
};

export const HAZE = /* glsl */`
uniform vec3 uSunDir, uAway, uToward; uniform float uHaze;
vec3 haze(vec3 c, vec3 world, vec3 eye) {
  vec3 v = world - eye; float d = length(v), k = 1. - exp(-pow(d * uHaze, 1.15) * exp(-max(0., world.y) / 900.));
  float s = pow(max(0., dot(normalize(v.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * .5 + .5), 5.);
  return mix(c, mix(uAway, uToward, s), clamp(k, 0., 1.));
}`;
const GRID = /* glsl */`
precision highp sampler3D;
varying vec3 vWorld; uniform sampler3D uGrid; uniform vec3 uGridMin, uGridSpan, uSunCol, uLamp; uniform float uGridOn, uTime;
vec3 gridLight(vec3 p, vec3 n) {
  if (uGridOn < .5) return vec3(1., 0., 0.);
  vec3 q = (p + n * .3 - uGridMin) / uGridSpan; vec4 g = texture(uGrid, q);
  vec3 v = g.a > .01 ? g.rgb / g.a : vec3(.25, 0., 0.);
  vec3 e = abs(q - .5) * 2.; float edge = 1. - smoothstep(.9, 1., max(e.x, max(e.y, e.z)));
  return mix(vec3(1., 0., 0.), v, edge);
}`;

// Adds the shared shading to any built-in lit material. `more` can edit the shader further.
export function dress(m, more, key = '') {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; uniform float uTime; uniform vec4 uSight;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq;
        #endif
        vWorld = (modelMatrix * wq).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HAZE + GRID)
      .replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
        vec3 gl = gridLight(vWorld, inverseTransformDirection(geometryNormal, viewMatrix));
        #if defined(RE_IndirectDiffuse)
          iblIrradiance = iblIrradiance * gl.r + uSunCol * gl.g * 1.05 + uLamp * gl.b * .0085;
        #endif
        #if defined(RE_IndirectSpecular)
          radiance = radiance * mix(gl.r * gl.r, 1., .06) + (uSunCol * gl.g + uLamp * gl.b * .0085) * .28;
        #endif`)
      .replace('#include <opaque_fragment>', 'outgoingLight = haze(outgoingLight, vWorld, cameraPosition);\n#include <opaque_fragment>');
    more?.(s);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

const loader = new THREE.TextureLoader(), cache = new Map();
let anisotropy = 4;
export const setAnisotropy = v => { anisotropy = v; };
export function texture(path, srgb) {
  if (!cache.has(path)) {
    const t = loader.load(new URL('../../assets/' + path, import.meta.url).href, () => texture.loaded?.());
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(path, t);
  }
  return cache.get(path);
}
export const waiting = () => [...cache.values()].filter(t => !t.image).length;

// Boxes and other pieces take their texture position from where they are in the world along their own axes,
// so boards and bricks run on unbroken from one piece to the next.
const pieceUv = (tile, grain, round) => /* glsl */`#include <uv_vertex>
  #ifdef USE_INSTANCING
  { mat3 im = mat3(instanceMatrix); vec3 sz = vec3(length(im[0]), length(im[1]), length(im[2])), o = instanceMatrix[3].xyz;
    vec3 lp = position * sz + vec3(dot(o, im[0] / sz.x), dot(o, im[1] / sz.y), dot(o, im[2] / sz.z)), an = abs(normal); vec2 q, sp;
    if (an.y > an.x && an.y > an.z) { q = lp.xz; sp = sz.xz; } else if (an.x > an.z) { q = lp.zy; sp = sz.zy; } else { q = lp.xy; sp = sz.xy; }
    ${round ? 'if (an.y < .7) { q = vec2(uv.x * 3.1416 * sz.x, lp.y); sp = vec2(0., 1.); }' : ''}
    float h = fract(sin(dot(o, vec3(12.99, 78.23, 37.72))) * 43758.5);
    ${grain ? 'if (sp.x > sp.y) q = q.yx; q += h * 7.;' : ''}
    vTone = h; q /= ${tile.toFixed(3)};
    #ifdef USE_MAP
      vMapUv = q;
    #endif
    #ifdef USE_NORMALMAP
      vNormalMapUv = q;
    #endif
    #ifdef USE_ROUGHNESSMAP
      vRoughnessMapUv = q;
    #endif
    #ifdef USE_AOMAP
      vAoMapUv = q;
    #endif
  }
  #endif`;

const surfaces = new Map();
export function surface(id, round = false) {
  const key = id + (round ? '~' : '');
  if (surfaces.has(key)) return surfaces.get(key);
  const s = MATERIALS[id], set = s.tex && `textures/${s.tex}`;
  let m;
  if (id === 'glass') {
    m = dress(new THREE.MeshStandardMaterial({ color: '#0d1413', roughness: .02, transparent: true, depthWrite: false, envMapIntensity: 1.25 }), q => {
      q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', '{ float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 5.); diffuseColor.a = mix(.13, .95, f); outgoingLight /= mix(.32, 1., f); }\n#include <opaque_fragment>');
    }, 'glass');
  } else if (id === 'water') m = water(.55);
  else if (id === 'lamp_glow' || id === 'fire') {
    m = dress(new THREE.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: id === 'fire' ? 3 : 1.6, transparent: id === 'fire', opacity: .85, depthWrite: id !== 'fire' }), null, id);
  } else {
    const grain = s.tex === 'planed', loose = s.use === 'structure' || id === 'scaffold_board';
    m = new THREE.MeshStandardMaterial({ color: s.color, roughness: s.rough, metalness: s.metal });
    if (set) {
      m.map = texture(set + '_c.webp', true); m.normalMap = texture(set + '_n.webp'); m.roughnessMap = texture(set + '_o.webp'); m.aoMap = m.roughnessMap; m.aoMapIntensity = .8;
    }
    m.shadowSide = THREE.FrontSide; if (s.metal > .5) m.normalScale.setScalar(.5);
    dress(m, q => {
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTone;').replace('#include <uv_vertex>', pieceUv(s.tile, grain, round));
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTone;')
        .replace('#include <map_fragment>', `${set ? `{ vec4 t = texture2D(map, vMapUv); float k = texture2D(roughnessMap, vRoughnessMapUv).b; diffuseColor.rgb = t.rgb * 1.14 * mix(vec3(1.), diffuseColor.rgb, k); }` : ''}
          ${loose ? 'diffuseColor.rgb *= .88 + .24 * vTone;' : ''}`)
        // Two channels hold the slope; the third is rebuilt so it survives compression.
        .replace('#include <normal_fragment_maps>', set ? `{ vec3 t = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.; t.z = sqrt(max(.05, 1. - dot(t.xy, t.xy))); t.xy *= normalScale; normal = normalize(tbn * t); }` : '')
        .replace('#include <roughnessmap_fragment>', set ? 'float roughnessFactor = clamp(roughness * texture2D(roughnessMap, vRoughnessMapUv).g * 1.02, .04, 1.);' : '#include <roughnessmap_fragment>');
    }, `piece${s.tile}${grain}${round}${!!set}${loose}`);
  }
  surfaces.set(key, m);
  return m;
}

export function water(clear) {
  const n = texture('textures/water_n.webp');
  return dress(new THREE.MeshStandardMaterial({ color: '#16302f', roughness: .06, metalness: 0, transparent: true, envMapIntensity: 1 }), s => {
    s.uniforms.uWaves = { value: n };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWaves;')
      .replace('#include <normal_fragment_maps>', /* glsl */`{ vec2 p = vWorld.xz; float t = uTime, far = 1. / (1. + length(vViewPosition) * .02);
        vec2 a = texture2D(uWaves, p * .11 + vec2(t * .03, t * .008)).xy + texture2D(uWaves, p * .037 - vec2(t * .009, t * .012)).xy + texture2D(uWaves, p * .29 + vec2(t * .05, -t * .02)).xy * .6 - 1.3;
        vec3 w = normalize(vec3(a.x * .34 * far, 1., a.y * .34 * far)); normal = normalize((viewMatrix * vec4(w, 0.)).xyz); }`)
      .replace('#include <opaque_fragment>', `{ float f = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 5.); diffuseColor.a = mix(${clear.toFixed(2)}, 1., clamp(f * 1.6, 0., 1.)); }\n#include <opaque_fragment>`);
  }, 'water' + clear);
}
