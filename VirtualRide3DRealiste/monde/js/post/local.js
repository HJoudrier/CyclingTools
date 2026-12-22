/* Virtual Ride 3D Réaliste — exposition locale : quand le ciel et une ombre ne tiennent pas dans la même exposition, chacun est ramené
   un peu vers elle, comme au développement d'une photo. La luminance de l'image (logarithme, réduite par exposure.js à 128 × 72) passe
   par un filtre guidé : la lumière d'ensemble de chaque zone, sans déborder sur les bords (pas de halo autour des montagnes). Seul ce
   qui s'écarte de plus d'un diaphragme et demi est corrigé, d'un tiers. LOCAL_GLSL : `localGain(couleur exposée, uv)`. */
import * as THREE from 'three';
import { EXPOSURE_GLSL } from './exposure.js';

const W = 128, H = 72;

export const LOCAL_GLSL = /* glsl */`
uniform sampler2D tLocal;   // filtre guidé : luminance d'ensemble = a × luminance du pixel + b (log2, exposée)
float localGain(vec3 c, vec2 uv) {
  vec2 ab = textureLod(tLocal, uv, 0.0).rg;
  float base = ab.x * log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4)) + ab.y;
  float d = base + 2.4739;   // écart au gris moyen (0,18)
  return exp2(-0.34 * sign(d) * max(abs(d) - 1.5, 0.0));
}
`;

const BLUR = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uDir;
varying vec2 vUv;
vec4 blur() {
  vec4 s = vec4(0.0); float w = 0.0;
  for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 18.0); s += FETCH(vUv + float(i) * uDir) * k; w += k; }
  return s / w;
}
`;

export class LocalExposure {
  constructor(engine, exposure) {
    this.engine = engine;
    this.rt = [0, 1].map(() => engine.target(W, H));
    const U = (t, x, y, more) => Object.assign({ tSrc: { value: t }, uDir: { value: new THREE.Vector2(x / W, y / H) } }, more);
    const [a, b] = this.rt.map((r) => r.texture);
    const plain = '#define FETCH(p) textureLod(tSrc, p, 0.0)\n';
    this.steps = [
      // moyenne et moyenne des carrés, puis coefficients du filtre guidé, puis leur lissage
      [engine.pass('vec4 first(vec2 p);\n#define FETCH(p) first(p)\n' + BLUR + 'vec4 first(vec2 p) { vec2 v = textureLod(tSrc, p, 1.0).rg; float l = v.r / max(v.g, 1e-4); return vec4(l, l * l, 0.0, 1.0); }\nvoid main() { gl_FragColor = blur(); }', U(exposure.rtLum.texture, 1, 0)), 0],
      [engine.pass(plain + BLUR + 'void main() { vec2 m = blur().rg; float v = max(m.g - m.r * m.r, 0.0), a = v / (v + 0.6); gl_FragColor = vec4(a, m.r * (1.0 - a), 0.0, 1.0); }', U(a, 0, 1)), 1],
      [engine.pass(plain + BLUR + 'void main() { gl_FragColor = blur(); }', U(b, 1, 0)), 0],
    ];
    // la luminance mesurée est celle de la scène : les coefficients sont ramenés à l'image exposée, a (l − log2 K) + b + log2 K
    this.steps.push([engine.pass(EXPOSURE_GLSL + plain + BLUR + 'void main() { vec2 ab = blur().rg; gl_FragColor = vec4(ab.x, ab.y + (1.0 - ab.x) * log2(exposureK()), 0.0, 1.0); }', U(a, 0, 1, exposure.uniforms)), 1]);
    this.texture = b;
  }

  render() { for (const [m, i] of this.steps) this.engine.draw(m, this.rt[i]); }
}
