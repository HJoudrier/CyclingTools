/* Virtual Ride 3D Réaliste — accumulation temporelle et changement d'échelle (shaders : taa.js). jitter() donne la gigue de l'image ;
   render(ctx) reçoit l'image de la scène (ctx.tColor, W × H, non exposée) et rend une texture outW × outH, linéaire et EXPOSÉE
   (gris moyen ≈ 0,18). L'historique est à la résolution de sortie : la résolution de rendu peut changer d'une image à l'autre. */
import * as THREE from 'three';
import { Exposure } from './exposure.js';
import { PhotoCamera } from './photo.js';
import { TAA_FRAG, RCAS_GLSL } from './taa.js';
import { VELOCITY_GLSL, velocityMax, shutterPart } from './motion.js';

/** Terme i (à partir de 1) de la suite de Halton de base b. */
export function halton(i, b) {
  let f = 1, r = 0;
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); }
  return r;
}

/** Nombre de positions de la gigue : 8 par pixel de sortie, donc plus quand la résolution de rendu est réduite. */
export const jitterLength = (ratio) => Math.max(8, Math.min(32, Math.round(8 * ratio * ratio)));

export class Temporal {
  constructor(engine) {
    this.engine = engine;
    engine.photo = new PhotoCamera();   // réglé par cameras.js, lu par l'objectif (lens.js)
    this.exposure = new Exposure(engine);
    const lite = this.lite = engine.Q.level < 1;
    this.hist = [0, 1].map(() => {
      const rt = engine.target(4, 4, lite ? {} : { count: 2 });
      if (!lite) { const z = rt.textures[1];   // profondeur (log2) et vitesse
        z.minFilter = z.magFilter = THREE.NearestFilter; }
      return rt;
    });
    this.snowfall = 0;   // il neige (weather.js) : les flocons ne sont pas moyennés avec le passé
    this.i = 0;
    this.ratio = 1;
    // image nette et, en haute et ultra, vitesse de chaque pixel pour le flou de mouvement (motion.js)
    this.rt = engine.target(4, 4, lite ? {} : { count: 2 });
    if (!lite) { const v = this.rt.textures[1]; v.minFilter = v.magFilter = THREE.NearestFilter; }
    this.taa = engine.pass(TAA_FRAG, Object.assign({
      tColor: { value: null }, tHist: { value: null }, tHistZ: { value: null }, uOut: { value: new THREE.Vector2() }, uReset: { value: 1 }, uRatio: { value: 1 }, uFall: { value: 0 },
    }, this.exposure.uniforms), lite ? { defines: { LITE: 1 } } : {});
    this.rcas = engine.pass((lite ? '' : 'layout(location = 1) out highp vec4 oVel;\n' + VELOCITY_GLSL) + RCAS_GLSL + `void main() { rcas(); ${lite ? '' : 'oVel = blurVelocity(vUv); '}}`,
      { tColor: { value: null }, uSharp: { value: 0.95 }, uOut: this.taa.uniforms.uOut, uShutter: { value: 0.5 }, uMaxPx: { value: 32 } });
  }

  /** Gigue de l'image (pixels de rendu, −0,5 à 0,5) dans v ; false : pas de gigue. */
  jitter(frame, v) {
    const i = (frame % jitterLength(this.ratio)) + 1;
    v.set(halton(i, 2) - 0.5, halton(i, 3) - 0.5);
    return true;
  }

  setSize(W, H, outW, outH) {
    this.ratio = Math.max(1, outH / H);
    this.taa.uniforms.uRatio.value = this.ratio;
    this.taa.uniforms.uOut.value.set(outW, outH);
    for (const rt of this.hist) rt.setSize(outW, outH);
    this.rt.setSize(outW, outH);
    this.rcas.uniforms.uMaxPx.value = velocityMax(outH);
  }

  render(ctx) {
    const E = this.engine, a = this.hist[this.i], b = this.hist[1 - this.i], u = this.taa.uniforms;
    this.exposure.render(ctx);
    u.tColor.value = ctx.tColor;
    u.tHist.value = a.textures[0];
    u.tHistZ.value = this.lite ? null : a.textures[1];
    u.uReset.value = ctx.cut ? 1 : 0;
    u.uFall.value = this.snowfall;
    E.draw(this.taa, b);
    this.i = 1 - this.i;
    this.rcas.uniforms.tColor.value = b.textures[0];
    this.rcas.uniforms.uShutter.value = shutterPart(E.photo, ctx.dt);
    E.draw(this.rcas, this.rt);
    return this.rt.texture;
  }
}
