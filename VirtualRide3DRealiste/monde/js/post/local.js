/* Virtual Ride 3D Réaliste — exposition locale : quand le ciel et une ombre ne tiennent pas dans la même exposition, chacun est ramené
   un peu vers elle, comme au développement d'une photo. La luminance de l'image (logarithme, réduite par exposure.js à 128 × 72) passe
   par un filtre guidé : la lumière d'ensemble de chaque zone, sans déborder sur les bords (pas de halo autour des montagnes). Seul ce
   qui s'écarte de plus d'un diaphragme et demi est corrigé, d'un tiers. Deux passes, chacune dans une planche partagée. LOCAL_GLSL : `localGain(couleur exposée, uv)`. */
import { EXPOSURE_GLSL } from './exposure.js';
import { PLANCHE_GLSL } from './planche.js';

/** Taille de ses zones dans les planches. */
export const LOCAL_SIZE = [128, 72];
const [W, H] = LOCAL_SIZE;

export const LOCAL_GLSL = PLANCHE_GLSL + /* glsl */`
uniform sampler2D tLocal;   // filtre guidé : luminance d'ensemble = a × luminance du pixel + b (log2, exposée)
uniform vec4 uZLocal;
float localGain(vec3 c, vec2 uv) {
  vec2 ab = zUv(tLocal, uZLocal, uv).rg;
  float base = ab.x * log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4)) + ab.y;
  float d = base + 2.4739;   // écart au gris moyen (0,18)
  return exp2(-0.34 * sign(d) * max(abs(d) - 1.5, 0.0));
}
`;

// moyenne gaussienne de la luminance et de son carré (rayon 6), puis coefficients du filtre guidé
const COEF_FRAG = /* glsl */`
uniform sampler2D tLum;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(vUv * vec2(${W}.0, ${H}.0)), l = ivec2(${W - 1}, ${H - 1});
  vec2 s = vec2(0.0); float w = 0.0;
  for (int y = -6; y <= 6; y++) for (int x = -6; x <= 6; x++) {
    vec2 v = texelFetch(tLum, clamp(p + ivec2(x, y), ivec2(0), l), 1).rg;
    float e = v.r / max(v.g, 1e-4), k = exp(-float(x * x + y * y) / 18.0);
    s += vec2(e, e * e) * k; w += k;
  }
  vec2 m = s / w;
  float v = max(m.g - m.r * m.r, 0.0), a = v / (v + 0.6);
  gl_FragColor = vec4(a, m.r * (1.0 - a), 0.0, 1.0);
}
`;

// leur lissage, même noyau lu par paires. La luminance mesurée est celle de la scène : les coefficients sont ramenés à l'image exposée,
// a (l − log2 K) + b + log2 K
const SMOOTH_FRAG = EXPOSURE_GLSL + PLANCHE_GLSL + /* glsl */`
uniform sampler2D tCoef;
uniform vec4 uZCoef;
varying vec2 vUv;
float g(float i) { return exp(-i * i / 18.0); }
void main() {
  // sept lectures par axe : le centre, puis (1, 2), (3, 4) et (5, 6), chacune entre deux cases selon leurs poids
  float o[7], k[7];
  o[3] = 0.0; k[3] = 1.0;
  for (int i = 0; i < 3; i++) { float a = float(2 * i + 1), wa = g(a), wb = g(a + 1.0); k[4 + i] = k[2 - i] = wa + wb; o[4 + i] = a + wb / (wa + wb); o[2 - i] = -o[4 + i]; }
  vec2 p = vUv * uZCoef.zw, s = vec2(0.0); float w = 0.0;
  for (int y = 0; y < 7; y++) for (int x = 0; x < 7; x++) { float q = k[x] * k[y]; s += zPx(tCoef, uZCoef, p + vec2(o[x], o[y])).rg * q; w += q; }
  s /= w;
  gl_FragColor = vec4(s.x, s.y + (1.0 - s.x) * log2(exposureK()), 0.0, 1.0);
}
`;

export class LocalExposure {
  /** a, b : planches (zone « local ») de la première et de la seconde passe. */
  constructor(engine, exposure, a, b) {
    this.coef = engine.pass(COEF_FRAG, { tLum: { value: exposure.rtLum.texture } });
    this.smooth = engine.pass(SMOOTH_FRAG, Object.assign({ tCoef: { value: a.texture }, uZCoef: a.z.local }, exposure.uniforms));
    this.uniforms = { tLocal: { value: b.texture }, uZLocal: b.z.local };
  }
}
