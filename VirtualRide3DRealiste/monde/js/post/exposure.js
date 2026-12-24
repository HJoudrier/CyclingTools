/* Virtual Ride 3D Réaliste — exposition automatique, comme le posemètre d'une caméra :
     1. luminance de l'image réduite à 256 × 144 (logarithme, pondérée : le centre compte plus, le ciel moins) ;
     2. histogramme de 64 classes (2 304 points semés par le vertex shader, additionnés dans une texture 64 × 1) ;
     3. moyenne écrêtée : les 45 % les plus sombres et les 6 % les plus clairs (soleil, reflets, ombres noires) ne comptent pas ;
     4. adaptation dans le temps, en diaphragmes : rapide quand la scène s'éclaire, lente quand elle s'assombrit, immédiate à un
        changement de plan.
   Le résultat (luminance moyenne de la scène) est dans shared.tAdapt (1 × 1). EXPOSURE_GLSL donne `exposureEV()` (EV100) et
   `exposureK()` : le facteur à appliquer à la luminance de scène. De jour le gris moyen tombe à 0,18 ; à la tombée de la nuit la cible
   baisse et l'adaptation s'arrête : la nuit reste la nuit. */
import * as THREE from 'three';
import { NITS } from './photo.js';

const BINS = 64, LMIN = -13, LMAX = 7, TW = 64, TH = 36;

export const EXPOSURE_GLSL = /* glsl */`
#ifndef VR_EXPOSURE
#define VR_EXPOSURE
uniform sampler2D tAdapt;
uniform float uExpComp, uManualExp;
uniform vec2 uEvRange;   // EV100 mesurables : au-dessous, l'image reste sombre
float exposureEV() { return clamp(log2(max(textureLod(tAdapt, vec2(0.5), 0.0).r, 1e-7) * ${(NITS * 8).toFixed(1)}), uEvRange.x, uEvRange.y); }
float exposureK() {
  if (uManualExp > 0.0) return uManualExp * uExpComp;
  float ev = exposureEV();
  return mix(0.085, 0.18, smoothstep(9.5, 13.5, ev)) * ${(NITS * 8).toFixed(1)} * exp2(-ev) * uExpComp;
}
#endif
`;

const LUM_FRAG = /* glsl */`
uniform sampler2D tColor, tNormal;
varying vec2 vUv;
void main() {
  float l = dot(textureLod(tColor, vUv, 0.0).rgb, vec3(0.2126, 0.7152, 0.0722));
  vec2 d = vUv - vec2(0.5, 0.42);
  float w = 0.25 + 0.75 * exp(-dot(d, d) * 5.0);
  if (textureLod(tNormal, vUv, 0.0).a < 0.17) w *= 0.3;   // ciel
  gl_FragColor = vec4(log2(clamp(l, 1e-4, 100.0)) * w, w, 0.0, 1.0);
}
`;

const HIST_VERT = /* glsl */`
uniform sampler2D tLum;
varying float vW;
void main() {
  vec2 v = texelFetch(tLum, ivec2(gl_VertexID % ${TW}, gl_VertexID / ${TW}), 2).rg;
  float l = v.r / max(v.g, 1e-4);
  float b = clamp((l - float(${LMIN})) / float(${LMAX - LMIN}) * ${BINS}.0, 0.0, ${BINS - 1}.0);
  vW = v.g / 256.0;
  gl_Position = vec4((floor(b) + 0.5) / ${BINS}.0 * 2.0 - 1.0, 0.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`;

const ADAPT_FRAG = /* glsl */`
uniform sampler2D tHist, tPrev;
uniform vec2 uSpeed;     // vitesses d'adaptation (diaphragmes, 1/s) vers le clair, vers le sombre
uniform float uDt, uCut;
varying vec2 vUv;
void main() {
  float total = 0.0;
  for (int i = 0; i < ${BINS}; i++) total += texelFetch(tHist, ivec2(i, 0), 0).r;
  float lo = total * 0.45, hi = total * 0.94, acc = 0.0, s = 0.0, w = 0.0;
  for (int i = 0; i < ${BINS}; i++) {
    float h = texelFetch(tHist, ivec2(i, 0), 0).r;
    float k = max(0.0, min(acc + h, hi) - max(acc, lo));
    s += k * ((float(i) + 0.5) / ${BINS}.0 * float(${LMAX - LMIN}) + float(${LMIN}));
    w += k; acc += h;
  }
  float cur = w > 0.0 ? s / w : -3.0;
  float prev = texelFetch(tPrev, ivec2(0), 0).r;
  float ev = cur;
  if (uCut < 0.5 && prev > 0.0 && prev == prev) {
    ev = log2(prev);
    ev += (cur - ev) * (1.0 - exp(-uDt * (cur > ev ? uSpeed.x : uSpeed.y)));
  }
  gl_FragColor = vec4(exp2(ev), 0.0, 0.0, 1.0);
}
`;

export class Exposure {
  constructor(engine) {
    this.engine = engine;
    /** Uniformes d'EXPOSURE_GLSL. */
    this.uniforms = { tAdapt: engine.shared.tAdapt, uExpComp: { value: 1 }, uEvRange: { value: new THREE.Vector2(9.2, 18) }, uManualExp: { value: 0 } };
    /** Logarithme de la luminance (r / g), avec ses niveaux réduits : sert aussi à l'exposition locale (local.js). */
    this.rtLum = engine.target(TW * 4, TH * 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter });
    this.rtHist = engine.target(BINS, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt = [0, 1].map(() => engine.target(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.i = 0;
    this.lum = engine.pass(LUM_FRAG, { tColor: { value: null } });
    this.adapt = engine.pass(ADAPT_FRAG, { tHist: { value: this.rtHist.texture }, tPrev: { value: null }, uSpeed: { value: new THREE.Vector2(2.6, 1.0) }, uCut: { value: 1 } });
    this.adapt.uniforms.uDt = engine.shared.uDt;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TW * TH * 3), 3));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { tLum: { value: this.rtLum.texture } }, vertexShader: HIST_VERT, fragmentShader: 'varying float vW; void main() { gl_FragColor = vec4(vW, 0.0, 0.0, 1.0); }',
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }));
    points.frustumCulled = false;
    this.histScene = new THREE.Scene(); this.histScene.add(points); this.histScene.matrixWorldAutoUpdate = false;
    engine.shared.tAdapt.value = this.rt[0].texture;
  }

  /** Mesure l'image de la scène (ctx.tColor, non exposée) et met à jour shared.tAdapt. */
  render(ctx) {
    const E = this.engine, r = E.renderer, a = this.rt[this.i], b = this.rt[1 - this.i];
    this.uniforms.uExpComp.value = E.exposureComp;
    this.uniforms.uManualExp.value = E.manualExposure;
    this.lum.uniforms.tColor.value = ctx.tColor;
    E.draw(this.lum, this.rtLum);
    r.setRenderTarget(this.rtHist);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    const auto = r.autoClear; r.autoClear = false;
    r.render(this.histScene, E.fsCam);
    r.autoClear = auto;
    this.adapt.uniforms.tPrev.value = a.texture;
    this.adapt.uniforms.uCut.value = ctx.cut ? 1 : 0;
    E.draw(this.adapt, b);
    this.i = 1 - this.i;
    E.shared.tAdapt.value = b.texture;
  }
}
