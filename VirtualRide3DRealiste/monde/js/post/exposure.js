/* Virtual Ride 3D Réaliste — exposition automatique (adaptation de l'œil) : luminance moyenne logarithmique de l'image de la scène,
   lissée dans le temps dans une texture 1 × 1 (shared.tAdapt). EXPOSURE_GLSL donne `exposureK()` : le facteur à appliquer à la
   luminance de scène pour que le gris moyen tombe à 0,18. */
import * as THREE from 'three';

export const EXPOSURE_GLSL = /* glsl */`
#ifndef VR_EXPOSURE
#define VR_EXPOSURE
uniform sampler2D tAdapt;
uniform float uExpComp, uMinExp, uMaxExp, uManualExp;
float exposureK() {
  float avg = textureLod(tAdapt, vec2(0.5), 0.0).r;
  return (uManualExp > 0.0 ? uManualExp : clamp(0.18 / max(avg, 1e-6), uMinExp, uMaxExp)) * uExpComp;
}
#endif
`;

const LUM_FRAG = /* glsl */`
uniform sampler2D tColor;
varying vec2 vUv;
void main() {
  float l = dot(texture2D(tColor, vUv).rgb, vec3(0.2126, 0.7152, 0.0722));
  // le centre de l'image compte plus (le coureur, la route)
  float w = 1.0 - 0.6 * length(vUv - 0.5);
  gl_FragColor = vec4(log(max(l, 1e-5)) * w, w, 0.0, 1.0);
}
`;
const ADAPT_FRAG = /* glsl */`
uniform sampler2D tLum, tPrev;
uniform float uK;
varying vec2 vUv;
void main() {
  vec2 s = textureLod(tLum, vec2(0.5), 8.0).rg;
  float cur = exp(s.r / max(s.g, 1e-4));
  float prev = texture2D(tPrev, vec2(0.5)).r;
  if (prev <= 0.0 || prev != prev) prev = cur;
  gl_FragColor = vec4(mix(prev, cur, uK), 0.0, 0.0, 1.0);
}
`;

export class Exposure {
  constructor(engine) {
    this.engine = engine;
    /** Uniformes d'EXPOSURE_GLSL ; la nuit reste sombre (l'œil ne s'adapte pas au-delà de ×12). */
    this.uniforms = { tAdapt: engine.shared.tAdapt, uExpComp: { value: 1 }, uMinExp: { value: 0.02 }, uMaxExp: { value: 12 }, uManualExp: { value: 0 } };
    this.rtLum = engine.target(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rt = [0, 1].map(() => engine.target(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.i = 0;
    this.lum = engine.pass(LUM_FRAG, { tColor: { value: null } });
    this.adapt = engine.pass(ADAPT_FRAG, { tLum: { value: this.rtLum.texture }, tPrev: { value: null }, uK: { value: 0.05 } });
    engine.shared.tAdapt.value = this.rt[0].texture;
  }

  /** Mesure l'image de la scène (ctx.tColor, non exposée) et met à jour shared.tAdapt. */
  render(ctx) {
    const E = this.engine, a = this.rt[this.i], b = this.rt[1 - this.i];
    this.uniforms.uExpComp.value = E.exposureComp;
    this.uniforms.uManualExp.value = E.manualExposure;
    this.lum.uniforms.tColor.value = ctx.tColor;
    E.draw(this.lum, this.rtLum);
    this.adapt.uniforms.tPrev.value = a.texture;
    this.adapt.uniforms.uK.value = 1 - Math.exp(-ctx.dt * 1.8);
    E.draw(this.adapt, b);
    this.i = 1 - this.i;
    E.shared.tAdapt.value = b.texture;
  }
}
