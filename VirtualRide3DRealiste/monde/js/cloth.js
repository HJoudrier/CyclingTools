/* Virtual Ride 3D Réaliste — tissus en mouvement : le maillot qui frémit dans le vent de la course (déplacement des sommets et plis dans
   la normale, rider-shading.js), et les drapeaux que le public agite (une toile tenue par la hampe, parcourue d'ondes qui grandissent vers
   le bord libre, portée par la main du spectateur). Le mouvement est calculé dans le vertex shader : pas de simulation à lire ni à
   envoyer. */
import * as THREE from 'three';
import { KIND } from './gbuffer.js';

/** Ondes du tissu au vent, partagées par le maillot et ses plis : hauteur (−1 à 1) au point p (m), temps t (s), vitesse de l'air v (m/s). */
export const FLUTTER = /* glsl */`
#ifndef VR_FLUTTER
#define VR_FLUTTER
// trois ondes qui courent vers l'arrière (de la tête vers les poches), de fréquences sans rapport simple
float flutter(vec3 p, float t, float v) {
  float w = t * (5.0 + 1.5 * v);
  return (sin(p.y * 62.0 + p.z * 34.0 + p.x * 21.0 + w * 1.7) * 0.5 + sin(p.y * 38.0 - p.x * 57.0 + p.z * 18.0 + w * 1.13 + 1.7) * 0.32
    + sin(p.x * 88.0 + p.y * 71.0 + w * 2.31 + 0.6) * 0.18) * (0.65 + 0.35 * sin(t * 1.9 + p.x * 6.0));
}
// amplitude (m) selon la vitesse de l'air : le tissu se plaque et tremble de plus en plus vite
float flutterAmp(float v) { return 0.0042 * smoothstep(3.0, 14.0, v); }
#endif
`;

const FLAG_W = 0.72, FLAG_H = 0.48, POLE = 0.95;

const FLAG_VERT_PARS = /* glsl */`
uniform sampler2D uBones;
uniform float uTimeR, uDtR;
uniform vec4 uFlagRest;          // main au repos (xyz)
uniform vec3 uFlagAxis;          // axe de la hampe, dans la pose de repos
attribute vec3 aCol0; attribute vec3 aCol1; attribute vec3 aCol2;
attribute vec4 aFlag;            // ligne des os, colonne de la main, phase, bandes verticales (1) ou horizontales (0)
varying vec2 vFlagUv;
flat varying vec3 vC0; flat varying vec3 vC1; flat varying vec3 vC2; flat varying float vVert;
mat4 flagBone(float col) { int x = int(col + 0.5) * 4, y = int(aFlag.x + 0.5); return mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), texelFetch(uBones, ivec2(x + 3, y), 0)); }
// point de la toile : u le long du battant (0 à la hampe), v vers le bas ; la main (h) et l'axe de la hampe (ax), l'onde grandit vers le bord
vec3 flagPoint(vec2 q, vec3 h, vec3 ax, float t) {
  if (q.x < -0.5) return h + ax * (position.y) + vec3(position.x, 0.0, position.z);
  vec3 top = h + ax * ${(POLE - 0.12).toFixed(3)};
  vec3 dir = normalize(vec3(ax.z * 0.9 + 0.55, -0.12, -ax.x * 1.6 + 0.35 * sin(t * 0.7)));
  vec3 side = normalize(cross(dir, ax));
  float u = q.x, a = 0.085 * u * (0.45 + 0.55 * u);
  float w = sin(u * 8.5 - t * 7.5 + q.y * 1.4) + 0.45 * sin(u * 15.0 - t * 11.0 + q.y * 3.1);
  return top + dir * (u * ${FLAG_W.toFixed(2)} * (0.96 - 0.05 * abs(w) * u)) - ax * (q.y * ${FLAG_H.toFixed(2)}) + side * a * w - vec3(0.0, 0.1 * u * u, 0.0);
}
`;

/** Les drapeaux du public : un lot instancié. U : {uBones (texture des os), uTimeR (s)} ; uRest, uAxis : la main et l'axe de la hampe dans la pose de repos. */
export class Flags {
  constructor(engine, group, U, cap, prevCol) {
    const g = new THREE.BufferGeometry(), pos = [], uv = [], index = [], nx = 14, ny = 7;
    // hampe : prisme à cinq pans (uv.x < 0), puis la toile
    for (let k = 0; k <= 1; k++) for (let s = 0; s <= 5; s++) { const a = s / 5 * Math.PI * 2; pos.push(Math.cos(a) * 0.011, k * POLE - 0.1, Math.sin(a) * 0.011); uv.push(-1, k); }
    for (let s = 0; s < 5; s++) index.push(s, s + 6, s + 1, s + 1, s + 6, s + 7);
    const base = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { pos.push(0, 0, 0); uv.push(i / nx, j / ny); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.577), 3));
    g.setIndex(index);
    this.attrs = {};
    for (const [n, k] of [['aCol0', 3], ['aCol1', 3], ['aCol2', 3], ['aFlag', 4]]) { const a = this.attrs[n] = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
    this.uRest = { value: new THREE.Vector4() }; this.uAxis = { value: new THREE.Vector3(0, 1, 0) };
    const uniforms = { uBones: U.uBones, uTimeR: U.uTimeR, uDtR: U.uDtR, uFlagRest: this.uRest, uFlagAxis: this.uAxis };
    const place = `
      mat4 fb = flagBone(aFlag.y);
      vec3 fh = (fb * vec4(uFlagRest.xyz, 1.0)).xyz, fax = normalize(mat3(fb) * uFlagAxis);
      float ft = uTimeR + aFlag.z;`;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.78, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + FLAG_VERT_PARS)
        .replace('#include <beginnormal_vertex>', place + `
          vec3 fp = flagPoint(uv, fh, fax, ft), objectNormal = vec3(normal);
          if (uv.x > -0.5) objectNormal = normalize(cross(flagPoint(uv + vec2(0.0, 0.03), fh, fax, ft) - fp, flagPoint(uv + vec2(0.03, 0.0), fh, fax, ft) - fp));
          else objectNormal = normalize(vec3(position.x, 0.0, position.z));
          vFlagUv = uv; vC0 = aCol0; vC1 = aCol1; vC2 = aCol2; vVert = aFlag.w;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = fp;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + (engine.shared ? '{ mat4 fb0 = flagBone(aFlag.y + ' + prevCol.toFixed(1) + '); vec3 fh0 = (fb0 * vec4(uFlagRest.xyz, 1.0)).xyz; gMotion = mat3(modelMatrix) * mat3(instanceMatrix) * (fp - flagPoint(uv, fh0, normalize(mat3(fb0) * uFlagAxis), ft - uDtR)); }' : ''));
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFlagUv; flat varying vec3 vC0; flat varying vec3 vC1; flat varying vec3 vC2; flat varying float vVert;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (vFlagUv.x < -0.5) diffuseColor.rgb = vec3(0.72, 0.66, 0.55);
          else { float b = vVert > 0.5 ? vFlagUv.x : vFlagUv.y; diffuseColor.rgb = b < 0.3333 ? vC0 : b < 0.6667 ? vC1 : vC2; }`)
        // toile mince : une part de la lumière la traverse (contre-jour lumineux)
        .replace('#include <opaque_fragment>', `
          #if NUM_DIR_LIGHTS > 0
          if (vFlagUv.x > -0.5) outgoingLight += diffuseColor.rgb * directionalLights[0].color * max(0.0, -dot(normal, directionalLights[0].direction)) * 0.22 * RECIPROCAL_PI;
          #endif
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'drapeau-1';
    engine.prepare(m, { kind: KIND.CHARACTER });
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + FLAG_VERT_PARS).replace('#include <begin_vertex>', place + 'vec3 transformed = flagPoint(uv, fh, fax, ft);');
    };
    depth.customProgramCacheKey = () => 'drapeau-ombre-1';
    this.mesh = new THREE.InstancedMesh(g, m, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.customDepthMaterial = depth;
    this.cap = cap; this.n = 0; this.group = group;
    group.add(this.mesh);
  }

  begin() { this.n = 0; }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial.dispose(); this.mesh.dispose(); }

  push(matrix, cols, row, handCol, phase, vertical) {
    if (this.n >= this.cap) return;
    const k = this.n++;
    matrix.toArray(this.mesh.instanceMatrix.array, k * 16);
    for (let i = 0; i < 3; i++) this.attrs['aCol' + i].array.set(cols[i], k * 3);
    this.attrs.aFlag.array.set([row, handCol, phase, vertical ? 1 : 0], k * 4);
  }

  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; for (const a of Object.values(this.attrs)) a.needsUpdate = true; }
}
