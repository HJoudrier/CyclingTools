/* Virtual Ride 3D Réaliste — brouillard volumétrique par froxels (qualités haute et ultra) : le volume devant la caméra, jusqu'à 420 m, est
   découpé en petites cellules rangées par tranches de profondeur dans un atlas 2D (WebGL 2 ne sait pas écrire une texture 3D d'un seul
   dessin). Deux passes par image :
     1. diffusion : densité (brume en altitude, brume de vallée en nappes portées par le vent) et lumière reçue (soleil ombré par les
        cartes d'ombres en cascade, le relief lointain et les nuages, ciel, phare du vélo), lissées dans le temps par reprojection ;
     2. intégration de l'avant vers l'arrière : lumière diffusée et transmittance jusqu'à chaque cellule.
   applyFog (js/atmosphere.js) lit ce volume pour tout ce qui est proche et continue avec le modèle analytique au-delà : les deux ont la
   même densité et la même couleur, seule l'ombre (rayons du soleil entre les arbres) et les nappes s'ajoutent. */
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { DEPTH_READ } from './gbuffer.js';
import { SKY_LOOKUP } from './sky-lut.js';
import { CLOUDS_GLSL } from './clouds.js';
import { SHADOW_GLSL } from './shadows.js';

const SETTINGS = [null, { w: 128, h: 72, n: 48, tx: 8 }, { w: 160, h: 90, n: 64, tx: 8 }];
const NEAR = 1.0, FAR = 420.0, SCALE = 1000.0;   // SCALE : coefficients par km, à l'aise en demi-flottants

/** Lecture du volume : rgb lumière diffusée, a transmittance, au point uv de l'écran et à la profondeur z (m). */
export const FROXEL_READ = /* glsl */`
#ifndef VR_FROXEL
#define VR_FROXEL
uniform sampler2D tFrox;
uniform vec4 uFrox;          // largeur, hauteur, nombre de tranches (0 : sans volume), colonnes de l'atlas
const float FROX_NEAR = ${NEAR.toFixed(1)}, FROX_FAR = ${FAR.toFixed(1)};
vec2 froxUv(vec2 uv, float k) {
  vec2 q = clamp(uv * uFrox.xy, vec2(0.5), uFrox.xy - 0.5) + uFrox.xy * vec2(mod(k, uFrox.w), floor(k / uFrox.w));
  return q / (uFrox.xy * vec2(uFrox.w, ceil(uFrox.z / uFrox.w)));
}
float froxSlice(float z) { return log(max(z, 1e-3) / FROX_NEAR) / log(FROX_FAR / FROX_NEAR) * uFrox.z; }
float froxDepth(float s) { return FROX_NEAR * pow(FROX_FAR / FROX_NEAR, s / uFrox.z); }
vec4 froxel(vec2 uv, float z) {
  float s = froxSlice(z) - 1.0;    // la tranche k contient l'intégrale jusqu'à sa face arrière
  if (s <= -1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  s = min(s, uFrox.z - 1.001);
  float k = floor(s), f = s - k;
  vec4 a = k < 0.0 ? vec4(0.0, 0.0, 0.0, 1.0) : textureLod(tFrox, froxUv(uv, k), 0.0);
  return mix(a, textureLod(tFrox, froxUv(uv, k + 1.0), 0.0), f);
}
#endif
`;

/** Densité de la brume (extinction par mètre) : modèle commun au volume et au calcul analytique. */
export const FOG_DENSITY = /* glsl */`
#ifndef VR_FOGDENS
#define VR_FOGDENS
uniform float uFogDensity, uFogHeight, uFogBase;
uniform vec4 uMist;          // brume de vallée : densité au fond (1/m), échelle de hauteur (m), altitude du fond (m), nuage au contact (1/m)
#endif
`;

const SCATTER_FRAG = NOISE + DEPTH_READ + SHADOW_GLSL + SKY_LOOKUP + CLOUDS_GLSL + FROXEL_READ + FOG_DENSITY + /* glsl */`
uniform sampler2D tHistF;
uniform mat4 uPrevVPF;
uniform vec3 uLightDir, uLightColor, uLampPos, uLampDir, uLampCol;
uniform float uSunE, uKeep, uFlash;
uniform vec4 uGust;
varying vec2 vUv;
float phaseHG(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
float sunVis(vec3 p) { return reliefShadow(p) * csmShadowFast((uView * vec4(p, 1.0)).xyz); }
void main() {
  vec2 px = vUv * uFrox.xy * vec2(uFrox.w, ceil(uFrox.z / uFrox.w)), cell = floor(px / uFrox.xy);
  vec2 uv = (px - cell * uFrox.xy) / uFrox.xy;
  float k = cell.x + cell.y * uFrox.w;
  if (k >= uFrox.z) { gl_FragColor = vec4(0.0); return; }
  float jit = fract(ign(floor(px)) + 0.61803399 * k);
  vec3 p = worldPos(uv, froxDepth(k + jit));
  vec3 rd = normalize(p - uCamPos);
  // densité : brume générale, puis nappes de brume de vallée
  float ext = uFogDensity * exp(-max(p.y - uFogBase, -100.0) / uFogHeight);
  if (uMist.x > 0.0) {
    vec3 q = vec3(p.x - uGust.x * 0.4, p.y * 1.8, p.z - uGust.y * 0.4) / 46.0;
    float n = vnoise3(q) * 0.65 + vnoise3(q * 2.7 + 3.1) * 0.35;
    ext += uMist.x * exp(-max(p.y - uMist.z, 0.0) / uMist.y) * smoothstep(0.22, 0.78, n) * 2.0;
  }
  float vis = uLightDir.y > 0.0 ? sunVis(p) : 1.0;
  float c = dot(rd, uLightDir), sh = vis * (1.0 - 0.8 * cloudDensity(p.xz + uLightDir.xz * (uCloudAlt - p.y) / max(uLightDir.y, 0.12)) * uCloudMap.w);
  vec3 S = skyLut(normalize(vec3(rd.x, max(rd.y, 0.015), rd.z))) * uSunE * mix(0.45, 1.0, sh);
  S += uLightColor * (phaseHG(c, 0.72) * 0.8 + phaseHG(c, 0.2) * 0.25) * sh;
  S += vec3(0.8, 0.88, 1.0) * uFlash * 0.4;
  // phare du vélo
  if (uLampCol.r > 0.0) {
    vec3 l = p - uLampPos; float d2 = dot(l, l), cl = dot(l / sqrt(d2), uLampDir);
    S += uLampCol * smoothstep(0.9, 0.985, cl) / (d2 + 0.6) * phaseHG(-dot(rd, normalize(l)), 0.3) * 3.0;
  }
  vec4 r = vec4(S * ext, ext) * ${SCALE.toFixed(1)};
  // image précédente, au même point du monde (centre de la cellule)
  if (uKeep > 0.0) {
    vec3 pc = worldPos(uv, froxDepth(k + 0.5));
    vec4 h = uPrevVPF * vec4(pc, 1.0);
    vec2 u = h.xy / h.w * 0.5 + 0.5;
    float s = froxSlice(h.w) - 0.5;
    if (h.w > 0.0 && all(greaterThan(u, vec2(0.0))) && all(lessThan(u, vec2(1.0))) && s > -0.5 && s < uFrox.z - 0.5) {
      float a = clamp(floor(s), 0.0, uFrox.z - 1.0), b = min(a + 1.0, uFrox.z - 1.0);
      r = mix(r, mix(texture2D(tHistF, froxUv(u, a)), texture2D(tHistF, froxUv(u, b)), clamp(s - a, 0.0, 1.0)), uKeep);
    }
  }
  gl_FragColor = r;
}
`;

const INTEGRATE_FRAG = FROXEL_READ + /* glsl */`
uniform sampler2D tScat;
uniform vec4 uProjInv;
varying vec2 vUv;
void main() {
  vec2 px = floor(vUv * uFrox.xy * vec2(uFrox.w, ceil(uFrox.z / uFrox.w))), cell = floor(px / uFrox.xy), at = px - cell * uFrox.xy;
  float k = cell.x + cell.y * uFrox.w;
  vec2 v = ((at + 0.5) / uFrox.xy * 2.0 - 1.0) * uProjInv.xy + uProjInv.zw;
  float slant = sqrt(1.0 + dot(v, v));      // les profondeurs sont comptées le long de l'axe de la caméra
  vec3 L = vec3(0.0); float T = 1.0, z0 = 0.0;
  for (int i = 0; i < SLICES; i++) {
    float f = float(i);
    if (f > k) break;
    vec4 s = texelFetch(tScat, ivec2(at + uFrox.xy * vec2(mod(f, uFrox.w), floor(f / uFrox.w))), 0) / ${SCALE.toFixed(1)};
    float z1 = froxDepth(f + 1.0), st = exp(-s.a * (z1 - z0) * slant);
    L += T * (1.0 - st) * s.rgb / max(s.a, 1e-7);
    T *= st; z0 = z1;
  }
  gl_FragColor = vec4(L, T);
}
`;

export class Froxels {
  constructor(engine, atmo) {
    this.engine = engine; this.atmo = atmo;
    const S = this.S = SETTINGS[engine.Q.level], u = atmo.u;
    if (!S) return;
    const W = S.w * S.tx, H = S.h * Math.ceil(S.n / S.tx);
    this.size = new THREE.Vector4(S.w, S.h, S.n, S.tx);
    this.rt = [engine.target(W, H), engine.target(W, H)];
    this.rtOut = engine.target(W, H);
    const uFrox = { value: this.size };
    this.scatter = engine.pass(SCATTER_FRAG, Object.assign({}, atmo.fogUniforms(), engine.csm.uniforms, {
      uFrox, tHistF: { value: null },
      uPrevVPF: { value: new THREE.Matrix4() }, uKeep: { value: 0 }, uFlash: u.uFlash, uGust: u.uGust,
      uLampPos: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3(0, 0, 1) }, uLampCol: { value: new THREE.Color(0, 0, 0) },
    }), { defines: { CSM_CASCADES: engine.csm.cascades } });
    delete this.scatter.uniforms.tFrox;
    this.integrate = engine.pass(INTEGRATE_FRAG, { uFrox, tScat: { value: null }, uProjInv: { value: new THREE.Vector4() } }, { defines: { SLICES: S.n } });
    u.tFrox.value = this.rtOut.texture;
    this.prevVP = new THREE.Matrix4();
    this.on = this.primed = false;
  }

  /** lamp : projecteur (THREE.SpotLight) du coureur, ou null. */
  render(ctx, lamp) {
    if (!this.S) return;
    if (!this.primed) { this.primed = true; return; }   // les cartes d'ombres n'existent qu'après la première image
    const E = this.engine, u = this.atmo.u, U = this.scatter.uniforms, S = E.shared;
    u.uFrox.value.copy(this.size);
    const on = lamp && lamp.intensity > 0.5;
    U.uLampCol.value.setScalar(on ? lamp.intensity * 0.02 : 0);
    if (on) { lamp.getWorldPosition(U.uLampPos.value); lamp.target.getWorldPosition(U.uLampDir.value).sub(U.uLampPos.value).normalize(); }
    U.uKeep.value = ctx.cut || !this.on ? 0 : 0.93;
    U.uPrevVPF.value.copy(this.prevVP);
    U.tHistF.value = this.rt[0].texture;
    E.draw(this.scatter, this.rt[1]);
    this.prevVP.copy(S.uViewProjNJ.value);
    const e = S.uProj.value.elements;
    this.integrate.uniforms.uProjInv.value.set(1 / e[0], 1 / e[5], e[8] / e[0], e[9] / e[5]);
    this.integrate.uniforms.tScat.value = this.rt[1].texture;
    E.draw(this.integrate, this.rtOut);
    this.rt.reverse();
    this.on = true;
  }

  dispose() {
    if (!this.S) return;
    for (const t of [...this.rt, this.rtOut]) t.dispose();
    this.scatter.dispose(); this.integrate.dispose();
  }
}
