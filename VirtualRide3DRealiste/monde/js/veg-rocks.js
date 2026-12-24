/* Virtual Ride 3D Réaliste — rochers, pierres, bottes de foin et bois mort : maillages générés (pierre : un volume taillé par des plans
   aléatoires, arêtes adoucies, relief), matériau plaqué sur trois axes avec relief, mousse sur le dessus à l'ombre, terre au pied.
   Le grain est attaché à la pierre, pas au monde : deux rochers voisins ne se ressemblent pas. */
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DITHER } from './veg-material.js';
import { NOISE } from './glsl.js';
import { rng } from './veg-rules.js';

/** Pierre unitaire (rayon ≈ 1, posée sur y = 0, un peu enterrée) ; detail : subdivisions (1 : 80 triangles, 7 : 1280). */
export function rockGeometry(seed, detail, flat) {
  const r = rng(seed), planes = [];
  for (let k = 0; k < 15; k++) { const a = r() * 6.283, y = r() * 2 - 1, q = Math.sqrt(1 - y * y); planes.push([Math.cos(a) * q, y, Math.sin(a) * q, 0.62 + r() * 0.34]); }
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'), 1e-4);
  const p = g.attributes.position, s = [1 + r() * 0.35, (flat || 0.72) * (0.8 + r() * 0.4), 0.8 + r() * 0.35], ph = [r() * 9, r() * 9, r() * 9];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z), nx = x / l, ny = y / l, nz = z / l;
    let sum = 0;
    for (const [a, b, c, d] of planes) { const q = a * nx + b * ny + c * nz; if (q > 0.05) sum += Math.pow(q / d, 14); }
    let R = Math.min(1.15, Math.pow(Math.max(sum, 0.02), -1 / 14));
    if (detail > 1) R *= 1 + 0.035 * Math.sin(nx * 7 + ph[0]) * Math.sin(ny * 8 + ph[1]) + 0.02 * Math.sin(nz * 15 + ph[2] + nx * 9);
    p.setXYZ(i, nx * R * s[0], ny * R * s[1] + s[1] * 0.52, nz * R * s[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Botte de foin ronde, couchée. */
export function hayGeometry() {
  const g = new THREE.CylinderGeometry(0.75, 0.75, 1.2, 24, 3).deleteAttribute('uv');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); if (Math.hypot(p.getX(i), p.getZ(i)) > 0.5) { const k = 1 + 0.018 * Math.sin(a * 9 + p.getY(i) * 5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
  g.rotateZ(Math.PI / 2); g.translate(0, 0.70, 0); g.computeVertexNormals();
  return g;
}

function limb(pts, radii, sides, seed) {
  const r = rng(seed), P = [], I = [], d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), ref = new THREE.Vector3(0.1, 1, 0.2);
  for (let k = 0; k < pts.length; k++) {
    d.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(0, k - 1)]).normalize();
    u.crossVectors(d, ref).normalize(); w.crossVectors(d, u);
    const end = k === 0 || k === pts.length - 1;
    for (let s = 0; s < sides; s++) { const a = s / sides * 6.283, R = radii[k] * (0.92 + 0.16 * r()), e = end ? (r() - 0.5) * radii[k] * 1.2 : 0; P.push(pts[k].x + (u.x * Math.cos(a) + w.x * Math.sin(a)) * R + d.x * e, pts[k].y + (u.y * Math.cos(a) + w.y * Math.sin(a)) * R + d.y * e, pts[k].z + (u.z * Math.cos(a) + w.z * Math.sin(a)) * R + d.z * e); }
    if (k) for (let s = 0; s < sides; s++) { const a = (k - 1) * sides + s, b = (k - 1) * sides + (s + 1) % sides; I.push(a, a + sides, b, b, a + sides, b + sides); }
  }
  for (const [k, f] of [[0, 1], [pts.length - 1, -1]]) { const c = P.length / 3; P.push(pts[k].x, pts[k].y, pts[k].z); for (let s = 0; s < sides; s++) { const a = k * sides + s, b = k * sides + (s + 1) % sides; if (f > 0) I.push(c, a, b); else I.push(c, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Tronc couché (longueur ≈ 1 le long de x, à multiplier), souche, branche tombée. */
export function logGeometry(seed) {
  const g = [limb([V(-2.4, 0.16, 0.05), V(-1.2, 0.17, -0.04), V(0, 0.18, 0.03), V(1.3, 0.16, -0.02), V(2.5, 0.13, 0.08)], [0.23, 0.22, 0.20, 0.18, 0.14], 9, seed)];
  for (let k = 0; k < 3; k++) { const x = -1.2 + k * 1.2, s = k % 2 ? 1 : -1; g.push(limb([V(x, 0.2, 0), V(x + 0.10, 0.36, s * 0.22), V(x + 0.24, 0.50 + 0.1 * k, s * 0.42)], [0.055, 0.045, 0.030], 5, seed + k)); }
  return mergeGeometries(g);
}
export function stumpGeometry(seed) {
  const g = [limb([V(0, -0.12, 0), V(0, 0.04, 0), V(0.01, 0.16, 0), V(0.02, 0.40, 0.01)], [0.46, 0.33, 0.26, 0.25], 11, seed)];
  for (let k = 0; k < 5; k++) { const a = k * 1.257 + 0.3; g.push(limb([V(Math.cos(a) * 0.2, 0.14, Math.sin(a) * 0.2), V(Math.cos(a) * 0.42, 0.03, Math.sin(a) * 0.42), V(Math.cos(a) * 0.72, -0.08, Math.sin(a) * 0.72)], [0.10, 0.075, 0.03], 5, seed + k)); }
  return mergeGeometries(g);
}

/** Matériau : o = {engine, u, ground {A, B}, layer (sol), tile (m), bark (facultatif : écorce au lieu du sol), swap (un modèle plus simple prend le relais au loin), lying (tronc couché le long de x : l'écorce suit), range}. */
export function makeRockMaterial(o) {
  const { engine, u } = o, S = engine.shared, tex = o.bark || o.ground;
  const uni = { uSwapR: { value: o.swap ? 1 : 0 }, uRA: { value: tex.A }, uRB: { value: tex.B }, uSnowR: u.uSnow, uWetR: u.uWet, uRangeR: { value: o.range || new THREE.Vector4(-2, -1, 250, 300) }, uCamR: S.uCamPos, uDitF: S.uFrame, uDitJ: S.uJitter };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uni);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uRangeR; uniform vec3 uCamR; uniform float uSwapR; varying vec3 vRP, vRN, vRW; varying float vRF, vRSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 ip = instanceMatrix[3].xyz; float d = length(ip - uCamR), sc = length(instanceMatrix[0].xyz);
          vRF = 1.0 - clamp((d - uRangeR.z) / (uRangeR.w - uRangeR.z), 0.0, 1.0);
          float inR = clamp((d - uRangeR.x) / max(uRangeR.y - uRangeR.x, 0.01), 0.0, 1.0);
          if (inR < 1.0) vRF = -inR;
          #ifdef VR_LITE
          // moteur léger : deux finesses du même rocher se relaient d'un coup ; le plus lointain rapetisse avant de disparaître
          if (inR < 1.0) vRF = inR < 0.5 ? 0.0 : 1.0;
          if (uSwapR > 0.5) vRF = vRF < 0.5 ? 0.0 : 1.0; else transformed *= vRF;
          #endif
          vRSeed = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vRP = transformed * sc + vRSeed * 17.0; vRN = objectNormal;
          vRW = vec3(normalize(mat3(instanceMatrix) * objectNormal).y, transformed.y * sc, 0.0);
          if (vRF == 0.0 || inR <= 0.0) transformed = vec3(0.0, -1.0e5, 0.0); }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DITHER + NOISE + 'uniform highp sampler2DArray uRA, uRB; uniform float uSnowR, uWetR; varying vec3 vRP, vRN, vRW; varying float vRF, vRSeed; vec3 rkN; float rkR, rkO;')
      .replace('#include <color_fragment>', '')
      .replace('#include <map_fragment>', `
        if (vegFade(vRF, gl_FragCoord.xy)) discard;
        { vec3 N = normalize(vRN), w = pow(abs(N), vec3(5.0)); w /= dot(w, vec3(1.0));
          float L = ${o.layer.toFixed(1)}; vec3 q = vRP / ${o.tile.toFixed(2)};
          vec2 qy = q.${o.lying ? 'zx' : 'xz'}, qz = q.${o.lying ? 'yx' : 'xy'};
          vec4 A = texture(uRA, vec3(q.zy, L)) * w.x + texture(uRA, vec3(qy, L)) * w.y + texture(uRA, vec3(qz, L)) * w.z;
          vec4 bx = texture(uRB, vec3(q.zy, L)), by = texture(uRB, vec3(qy, L)), bz = texture(uRB, vec3(qz, L));
          vec2 gy = by.${o.lying ? 'yx' : 'xy'} - 0.5, gz = bz.${o.lying ? 'yx' : 'xy'} - 0.5;
          vec3 g = vec3(0.0, bx.y - 0.5, bx.x - 0.5) * w.x + vec3(gy.x, 0.0, gy.y) * w.y + vec3(gz.x, gz.y, 0.0) * w.z;
          rkN = normalize(N + g * 1.8); rkR = bx.z * w.x + by.z * w.y + bz.z * w.z; rkO = bx.w * w.x + by.w * w.y + bz.w * w.z;
          vec3 c = A.rgb * A.rgb * vColor.rgb * ${(o.gain || 1).toFixed(2)};
          float up = vRW.x;
          // mousse et lichen sur le dessus, terre au pied
          ${o.moss ? 'float ms = smoothstep(0.35, 0.8, up + (vfbm(vRP.xz * 2.1, 3) - 0.5) * 1.3 - 0.45 * vRSeed) * step(0.25, vRSeed); c = mix(c, vec3(0.040, 0.062, 0.016) * (0.7 + 0.8 * A.a), ms * 0.75); rkR = mix(rkR, 0.95, ms);' : ''}
          c *= mix(0.55, 1.0, smoothstep(-0.02, 0.22, vRW.y));
          c = mix(c, vec3(0.80, 0.84, 0.90), uSnowR * smoothstep(0.45, 0.8, up));
          diffuseColor.rgb = c * (1.0 - 0.35 * uWetR); rkR *= 1.0 - 0.4 * uWetR; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rkR, 0.2, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + rkTilt(normal, vRP, rkN - normalize(vRN)));')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= rkO; reflectedLight.indirectSpecular *= rkO * rkO;');
    // la perturbation est connue dans le repère de la pierre : ramenée en repère de vue par les dérivées de la position
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
      vec3 rkTilt(vec3 n, vec3 p, vec3 d) {
        vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition), px = dFdx(p), py = dFdy(p);
        vec3 c1 = cross(vy, n), c2 = cross(n, vx); float k = dot(vx, c1);
        return abs(k) < 1e-14 ? vec3(0.0) : (c1 * dot(px, d) + c2 * dot(py, d)) / k;
      }
      void main() {`);
  };
  m.customProgramCacheKey = () => 'pierre-' + o.layer + (o.bark ? 'e' : 's') + (o.lying ? 'c' : '') + (o.moss ? 'm' : '') + o.tile + '-' + (o.gain || 1);
  engine.prepare(m, { air: true, lit: { ao: 'rkO', aoS: 'rkO * rkO' } });
  return m;
}
