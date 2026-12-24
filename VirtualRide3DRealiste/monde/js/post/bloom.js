/* Virtual Ride 3D Réaliste — halo de l'objectif (Jimenez, « Call of Duty: Advanced Warfare ») : l'image entière, sans seuil, descend une
   chaîne de réductions (13 lectures, moyenne pondérée au premier étage contre les points qui scintillent) puis remonte par un filtre en
   tente, chaque étage mêlé au suivant. L'image finale en reprend quelques centièmes : la lumière est répartie, jamais ajoutée. */
import * as THREE from 'three';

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

const UP_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 d = vec4(uTexel, -uTexel);
  vec3 c = textureLod(tSrc, vUv, 0.0).rgb * 4.0;
  c += (textureLod(tSrc, vUv + vec2(d.x, 0.0), 0.0).rgb + textureLod(tSrc, vUv + vec2(d.z, 0.0), 0.0).rgb + textureLod(tSrc, vUv + vec2(0.0, d.y), 0.0).rgb + textureLod(tSrc, vUv + vec2(0.0, d.w), 0.0).rgb) * 2.0;
  c += textureLod(tSrc, vUv + d.xy, 0.0).rgb + textureLod(tSrc, vUv + d.zw, 0.0).rgb + textureLod(tSrc, vUv + d.xw, 0.0).rgb + textureLod(tSrc, vUv + d.zy, 0.0).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}
`;

export class Bloom {
  constructor(engine) {
    this.engine = engine;
    this.first = engine.Q.level < 1 ? 4 : 2;     // première réduction
    this.n = engine.Q.level < 1 ? 5 : 6;
    this.mips = Array.from({ length: this.n }, () => engine.target(4, 4));
    const U = () => ({ tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    // un matériau par étage : pas d'uniforme à changer entre deux passes
    this.down = this.mips.map((m, i) => engine.pass(DOWN_FRAG, U(), i === 0 ? { defines: { FIRST: 1 } } : {}));
    this.up = this.mips.slice(1).map(() => engine.pass(UP_FRAG, U(), { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendAlpha: 0.62 }));
    this.texture = this.mips[0].texture;
  }

  setSize(w, h) {
    let k = this.first, pw = w, ph = h;
    this.mips.forEach((m, i) => {
      const mw = Math.max(2, Math.round(w / k)), mh = Math.max(2, Math.round(h / k));
      m.setSize(mw, mh);
      const u = this.down[i].uniforms, s = i === 0 ? this.first / 2 : 1;
      u.uTexel.value.set(s / pw, s / ph);
      if (i > 0) { u.tSrc.value = this.mips[i - 1].texture; const v = this.up[i - 1].uniforms; v.tSrc.value = m.texture; v.uTexel.value.set(1 / mw, 1 / mh); }
      pw = mw; ph = mh; k *= 2;
    });
  }

  render(tex) {
    const E = this.engine;
    this.down[0].uniforms.tSrc.value = tex;
    for (let i = 0; i < this.n; i++) E.draw(this.down[i], this.mips[i]);
    for (let i = this.n - 2; i >= 0; i--) E.draw(this.up[i], this.mips[i]);
  }
}
