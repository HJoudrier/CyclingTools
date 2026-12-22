/* Virtual Ride 3D Réaliste — accumulation temporelle et changement d'échelle. jitter() donne la gigue de l'image (null : aucune) ;
   render(ctx) reçoit l'image de la scène (ctx.tColor, W × H, non exposée) et rend une texture outW × outH, EXPOSÉE (gris moyen ≈ 0,18). */
import { Exposure, EXPOSURE_GLSL } from './exposure.js';

export class Temporal {
  constructor(engine) {
    this.engine = engine;
    this.exposure = new Exposure(engine);
    this.rt = engine.target(4, 4);
    this.mat = engine.pass(EXPOSURE_GLSL + /* glsl */`
      uniform sampler2D tColor; varying vec2 vUv;
      void main() { gl_FragColor = vec4(min(texture2D(tColor, vUv).rgb * exposureK(), vec3(48.0)), 1.0); }`,
    Object.assign({ tColor: { value: null } }, this.exposure.uniforms));
  }

  /** Gigue de l'image (pixels de rendu, −0,5 à 0,5) dans v ; false : pas de gigue. */
  jitter(frame, v) { return false; }

  setSize(W, H, outW, outH) { this.rt.setSize(outW, outH); }

  render(ctx) {
    this.exposure.render(ctx);
    this.mat.uniforms.tColor.value = ctx.tColor;
    this.engine.draw(this.mat, this.rt);
    return this.rt.texture;
  }
}
