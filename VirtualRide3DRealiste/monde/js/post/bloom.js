/* Virtual Ride 3D Réaliste — halo de l'objectif (Jimenez, « Call of Duty: Advanced Warfare ») : l'image entière, sans seuil, descend une
   chaîne de réductions, chacune deux fois plus petite et plus floue (13 lectures au premier étage, moyenne pondérée contre les points qui
   scintillent, puis des noyaux gaussiens), et remonte en une seule passe, chaque étage mêlé au suivant. L'image finale en reprend quelques centièmes : la lumière est répartie, jamais ajoutée. */
import * as THREE from 'three';
import { PLANCHE_GLSL } from './planche.js';

const MIX = 0.62;   // part des étages plus flous dans chaque étage

const DOWN_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 s(float x, float y) { return min(textureLod(tSrc, vUv + vec2(x, y) * uTexel, 0.0).rgb, vec3(400.0)); }
#ifdef FIRST
#define W(c) (1.0 / (1.0 + max(c.r, max(c.g, c.b))))
#else
#define W(c) 1.0
#endif
void main() {
  vec3 a = s(-2.0, 2.0), b = s(0.0, 2.0), c = s(2.0, 2.0), d = s(-2.0, 0.0), e = s(0.0, 0.0), f = s(2.0, 0.0), g = s(-2.0, -2.0), h = s(0.0, -2.0), i = s(2.0, -2.0);
  vec3 j = s(-1.0, 1.0), k = s(1.0, 1.0), l = s(-1.0, -1.0), m = s(1.0, -1.0);
  vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  float w0 = 0.5 * W(q0), w1 = 0.125 * W(q1), w2 = 0.125 * W(q2), w3 = 0.125 * W(q3), w4 = 0.125 * W(q4);
  gl_FragColor = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
}
`;

// étage plus petit, tiré d'un étage net par un noyau gaussien : chaque prise est la moyenne de quatre pixels, aucun n'est sauté
const GAUSS_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uK;        // 1 / (2 σ²)
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0); float s = 0.0;
  for (int y = 1 - 2 * N; y < 2 * N; y += 2) { float wy = exp(-float(y * y) * uK); for (int x = 1 - 2 * N; x < 2 * N; x += 2) {
    float w = wy * exp(-float(x * x) * uK);
    c += textureLod(tSrc, vUv + vec2(x, y) * uTexel, 0.0).rgb * w; s += w;
  } }
  gl_FragColor = vec4(c / s, 1.0);
}
`;

// remontée : tous les étages agrandis d'un coup, chacun mêlé au suivant
const UP_FRAG = PLANCHE_GLSL + /* glsl */`
uniform sampler2D tOne, tRest;
uniform vec4 uZ[REST];
varying vec2 vUv;
void main() {
  vec3 c = zSpline(tRest, uZ[REST - 1], vUv).rgb;
  for (int i = REST - 2; i >= 0; i--) c = mix(zSpline(tRest, uZ[i], vUv).rgb, c, ${MIX});
  gl_FragColor = vec4(mix(zSpline(tOne, vec4(0.0, 0.0, vec2(textureSize(tOne, 0))), vUv).rgb, c, ${MIX}), 1.0);
}
`;

/** Variance (pixels² de l'étage 0) du flou de l'étage k une fois remonté : réductions de 13 lectures, puis filtres en tente successifs. */
export const varianceOf = (k) => 1.75 * (4 ** k - 1) / 3 + 0.8889 * (1 - 4 ** -k) * 4 ** k;
/** Ce que le noyau gaussien de l'étage k doit apporter, en pixels² de l'étage lu (`from` : 0 ou 1) : la B-spline de la remontée fait le
 *  reste (un tiers de pixel² de l'étage k), et l'étage 1 est déjà flou. */
export const gaussOf = (k, from) => (varianceOf(k) - 4 ** k / 3 - (from ? varianceOf(1) - 4 / 3 : 0)) / 4 ** from - 0.25;

export class Bloom {
  /** planche : où ranger les étages 2 et suivants (zones « halo2 »…, dessinées par reduce()). */
  static levels(engine) { return engine.Q.level < 1 ? 5 : 6; }

  constructor(engine, planche) {
    this.engine = engine; this.planche = planche;
    this.first = engine.Q.level < 1 ? 4 : 2;     // première réduction
    const n = this.n = Bloom.levels(engine);
    this.rt = [0, 1].map(() => engine.target(4, 4));
    const U = (t) => ({ tSrc: { value: t || null }, uTexel: { value: new THREE.Vector2() } });
    this.down = engine.pass(DOWN_FRAG, U(), { defines: { FIRST: 1 } });
    // un matériau par étage : pas d'uniforme à changer entre deux passes
    this.gauss = Array.from({ length: n - 1 }, (_, i) => {
      const k = i + 1, from = k > 1 ? 1 : 0, v = gaussOf(k, from);
      return engine.pass(GAUSS_FRAG, Object.assign(U(this.rt[from].texture), { uK: { value: 0.5 / v } }), { defines: { N: Math.max(2, Math.ceil(1.2 * Math.sqrt(v))) } });
    });
    this.up = engine.pass(UP_FRAG, { tOne: { value: this.rt[1].texture }, tRest: { value: planche.texture }, uZ: { value: Array.from({ length: n - 2 }, (_, i) => planche.z['halo' + (i + 2)].value) } },
      { defines: { REST: n - 2 }, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendAlpha: MIX });
    this.texture = this.rt[0].texture;
  }

  /** Rend la taille des zones de la planche. */
  setSize(w, h) {
    const size = (k) => [w, h].map((x) => Math.max(2, Math.round(x / (this.first * 2 ** k)))), zones = {};
    this.down.uniforms.uTexel.value.set(this.first / 2 / w, this.first / 2 / h);
    this.rt.forEach((t, k) => t.setSize(...size(k)));
    this.gauss.forEach((m, i) => { const s = size(i > 0 ? 1 : 0); m.uniforms.uTexel.value.set(1 / s[0], 1 / s[1]); });
    for (let k = 2; k < this.n; k++) zones['halo' + k] = size(k);
    return zones;
  }

  /** Étages 0 et 1. */
  start(tex) {
    this.down.uniforms.tSrc.value = tex;
    this.engine.draw(this.down, this.rt[0]);
    this.engine.draw(this.gauss[0], this.rt[1]);
  }

  /** Étages suivants, dans la planche. */
  reduce() { for (let k = 2; k < this.n; k++) this.planche.draw(this.gauss[k - 1], 'halo' + k); }

  /** Remontée, mêlée à l'étage 0. */
  finish() { this.engine.draw(this.up, this.rt[0]); }
}
