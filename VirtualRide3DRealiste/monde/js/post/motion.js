/* Virtual Ride 3D Réaliste — flou de mouvement par objet (McGuire, Jimenez) : la vitesse de chaque pixel (G-buffer ; ciel : mouvement de
   la caméra), multipliée par la durée d'obturation, est rangée avec la profondeur, pixel par pixel ; chaque tuile de 32 pixels garde
   sa plus grande vitesse, étendue à ses voisines ; l'image est alors étalée le long de cette vitesse, en respectant la profondeur : le
   coureur suivi, immobile dans l'image, reste net sur une route qui file. Une tuile immobile ne coûte qu'une lecture. */
import * as THREE from 'three';
import { GBUFFER_READ, DEPTH_READ } from '../gbuffer.js';

const TILE = 32;

/** Vitesse à l'écran, écrite par la passe de netteté (temporal.js), à la même résolution : une cible de moins à remplir. */
export const VELOCITY_GLSL = GBUFFER_READ + DEPTH_READ + /* glsl */`
uniform vec2 uOut;
uniform float uShutter, uMaxPx;   // part de l'intervalle entre deux images pendant laquelle l'obturateur est ouvert ; étalement maximal (px)
vec4 blurVelocity(vec2 sv) {
  vec2 uv = sv + uJitter * 0.5;
  float z = linZ(uv);
  vec2 v;
  if (z < SKY_Z && gKind(uv) != 0) v = textureLod(tVelocity, uv, 0.0).xy;
  else { vec4 p = uPrevViewProj * vec4(worldPos(uv, z), 1.0); v = sv - (p.xy / p.w * 0.5 + 0.5); }
  v *= uOut * uShutter;
  float l = length(v);
  return vec4(v * min(1.0, uMaxPx / max(l, 1e-4)), z, 1.0);
}
`;

// plus grande vitesse d'une tuile et de ses huit voisines, 64 prises par tuile
const TILE_FRAG = /* glsl */`
uniform sampler2D tVel;
uniform vec4 uZTile;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(vUv * uZTile.zw), lt = ivec2(uZTile.zw) - 1, l = textureSize(tVel, 0) - 1;
  vec2 m = vec2(0.0); float mm = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 b = clamp(p + ivec2(i, j), ivec2(0), lt) * ${TILE};
    for (int y = 0; y < ${TILE}; y += 4) for (int x = 0; x < ${TILE}; x += 4) {
      vec2 v = texelFetch(tVel, min(b + ivec2(x, y) + ivec2(y & 4, x & 4) / 2, l), 0).xy; float d = dot(v, v);
      if (d > mm) { mm = d; m = v; }
    }
  }
  gl_FragColor = vec4(m, 0.0, 1.0);
}
`;

const BLUR_FRAG = DEPTH_READ + /* glsl */`
uniform sampler2D tColor, tVel, tMax;
uniform vec2 uOut;
uniform vec4 uZTile;
varying vec2 vUv;
vec2 tileMax(ivec2 p, ivec2 l) { return texelFetch(tMax, ivec2(uZTile.xy) + clamp(p, ivec2(0), l), 0).xy; }
void main() {
  vec3 c = textureLod(tColor, vUv, 0.0).rgb;
  // vitesse dominante, interpolée entre les quatre tuiles voisines (sens accordés : l'étalement est centré, v et −v se valent)
  vec2 g = gl_FragCoord.xy / ${TILE}.0 - 0.5, gi = floor(g), gf = g - gi;
  ivec2 t0 = ivec2(gi), tl = ivec2(uZTile.zw) - 1;
  vec2 ref = tileMax(ivec2(gl_FragCoord.xy) / ${TILE}, tl), vm = vec2(0.0);
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    vec2 v = tileMax(t0 + o, tl);
    vm += (dot(v, ref) < 0.0 ? -v : v) * mix(1.0 - gf.x, gf.x, float(o.x)) * mix(1.0 - gf.y, gf.y, float(o.y));
  }
  float lm = length(vm);
  if (lm < 1.0) { gl_FragColor = vec4(c, 1.0); return; }
  vec3 me = textureLod(tVel, vUv, 0.0).xyz;
  float lp = length(me.xy), soft = 0.04 * me.z + 0.2;
  // une lecture par pixel étalé ; tremblées seulement au-delà (l'accumulation temporelle est déjà faite : un bruit se verrait)
  int taps = int(clamp(ceil(lm), 3.0, float(TAPS)));
  float N = float(taps), w = 1.0 / clamp(lp, 1.0, 40.0) * N * 0.25;
  vec3 s = c * w;
  float dither = (ign(gl_FragCoord.xy) - 0.5) * clamp(lm / N - 1.0, 0.0, 1.0);
  for (int i = 0; i < taps; i++) {
    float t = (float(i) + 0.5 + dither) / N - 0.5;   // −0,5 à 0,5 : obturation centrée sur l'image
    vec2 uv = vUv + vm * t / uOut;
    vec3 q = textureLod(tVel, uv, 0.0).xyz;
    float d = abs(t) * lm, lq = length(q.xy);
    float front = clamp(1.0 - (q.z - me.z) / soft, 0.0, 1.0), back = clamp(1.0 + (q.z - me.z) / soft, 0.0, 1.0);
    // devant : l'échantillon s'étale jusqu'ici ; derrière : c'est nous qui bougeons et le découvrons ; même objet : les deux
    float k = front * smoothstep(d + 1.0, d * 0.95, 0.5 * lq + 0.5) + back * smoothstep(d + 1.0, d * 0.95, 0.5 * lp + 0.5);
    s += textureLod(tColor, uv, 0.0).rgb * k; w += k;
  }
  gl_FragColor = vec4(s / w, 1.0);
}
`;

export class MotionBlur {
  /** vel : texture des vitesses (temporal.js) ; planche : où ranger les tuiles (zone « tuiles »). */
  constructor(engine, vel, planche) {
    this.engine = engine;
    this.rt = engine.target(4, 4);
    this.tile = engine.pass(TILE_FRAG, { tVel: { value: vel }, uZTile: planche.z.tuiles });
    this.blur = engine.pass(BLUR_FRAG, { tColor: { value: null }, tVel: { value: vel }, tMax: { value: planche.texture }, uZTile: planche.z.tuiles, uOut: { value: new THREE.Vector2() } }, { defines: { TAPS: engine.Q.level >= 2 ? 24 : 18 } });
  }

  /** Rend le nombre de tuiles [colonnes, rangées]. */
  setSize(w, h) {
    this.blur.uniforms.uOut.value.set(w, h);
    this.rt.setSize(w, h);
    return [Math.ceil(w / TILE), Math.ceil(h / TILE)];
  }

  render(tex) {
    this.blur.uniforms.tColor.value = tex;
    this.engine.draw(this.blur, this.rt);
    return this.rt.texture;
  }
}

/** Uniformes de VELOCITY_GLSL pour une image outW × outH. */
export const velocityMax = (h) => Math.min(TILE, h * 0.03);
export const shutterPart = (photo, dt) => Math.min(1, photo.shutter / Math.max(dt, 1e-3));
