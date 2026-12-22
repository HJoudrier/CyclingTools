/* Virtual Ride 3D Réaliste — l'objectif, la pellicule et l'étalonnage : reçoit ctx.tColor (outW × outH, exposée) et dessine l'écran. */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const FINAL_FRAG = /* glsl */`
#include <common>
#include <tonemapping_pars_fragment>
uniform sampler2D tColor;
uniform float uTimeE, uGrain, uVignette, uSat, uContrast;
uniform vec3 uWhite;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb * uWhite;
  c = ACESFilmicToneMapping(c);
  // étalonnage : contraste autour du gris moyen, saturation
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = clamp((c - 0.18) * uContrast + 0.18, 0.0, 1.0);
  vec2 d = vUv - 0.5;
  c *= 1.0 - uVignette * dot(d, d) * 1.6;
  vec3 o = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  // grain de film, très léger, et tramage contre les bandes
  o += (hash(vUv * 1031.0 + fract(uTimeE) * 91.0) - 0.5) * uGrain;
  gl_FragColor = vec4(o, 1.0);
}
`;

export class Lens {
  constructor(engine) {
    this.engine = engine;
    if (engine.Q.bloom) this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.5, 1.1);
    this.final = engine.pass(FINAL_FRAG, {
      tColor: { value: null }, uGrain: { value: 0.01 }, uVignette: { value: 0.3 }, uSat: { value: 1.05 }, uContrast: { value: 1.04 },
      uWhite: { value: engine.white }, toneMappingExposure: { value: 1 },
    });
  }

  setSize(outW, outH) { if (this.bloom) this.bloom.setSize(Math.ceil(outW / 2), Math.ceil(outH / 2)); }

  render(ctx) {
    const E = this.engine;
    if (this.bloom) this.bloom.render(E.renderer, null, E.temporal.rt, ctx.dt, false);
    this.final.uniforms.tColor.value = ctx.tColor;
    E.draw(this.final, null);
  }
}
