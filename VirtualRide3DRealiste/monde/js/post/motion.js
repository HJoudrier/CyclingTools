/* Virtual Ride 3D Réaliste — flou de mouvement par objet (McGuire, Jimenez) : la vitesse de chaque pixel (G-buffer ; ciel : mouvement de
   la caméra), multipliée par la durée d'obturation, est rangée avec la profondeur en demi-résolution ; chaque tuile de 32 pixels garde
   sa plus grande vitesse, étendue à ses voisines ; l'image est alors étalée le long de cette vitesse, en respectant la profondeur : le
   coureur suivi, immobile dans l'image, reste net sur une route qui file. Une tuile immobile ne coûte qu'une lecture. */
import * as THREE from 'three';
import { GBUFFER_READ, DEPTH_READ } from '../gbuffer.js';

const TILE = 16;

const VEL_FRAG = GBUFFER_READ + DEPTH_READ + /* glsl */`
uniform vec2 uOut;
uniform float uShutter, uMaxPx;   // part de l'intervalle entre deux images pendant laquelle l'obturateur est ouvert ; étalement maximal (px)
varying vec2 vUv;
void main() {
  vec2 uv = vUv + uJitter * 0.5;
  float z = linZ(uv);
  vec2 v;
  if (z < SKY_Z && gKind(uv) != 0) v = textureLod(tVelocity, uv, 0.0).xy;
  else { vec4 p = uPrevViewProj * vec4(worldPos(uv, z), 1.0); v = vUv - (p.xy / p.w * 0.5 + 0.5); }
  v *= uOut * uShutter;
  float l = length(v);
  gl_FragColor = vec4(v * min(1.0, uMaxPx / max(l, 1e-4)), z, 1.0);
}
`;

const TILE_FRAG = /* glsl */`
uniform sampler2D tVel;
varying vec2 vUv;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * ${TILE}, l = textureSize(tVel, 0) - 1;
  vec2 m = vec2(0.0); float mm = 0.0;
  for (int y = 0; y < ${TILE}; y += 2) for (int x = 0; x < ${TILE}; x += 2) {
    vec2 v = texelFetch(tVel, min(b + ivec2(x, y), l), 0).xy; float d = dot(v, v);
    if (d > mm) { mm = d; m = v; }
  }
  gl_FragColor = vec4(m, 0.0, 1.0);
}
`;

const NEIGHBOR_FRAG = /* glsl */`
uniform sampler2D tTile;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), l = textureSize(tTile, 0) - 1;
  vec2 m = vec2(0.0); float mm = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 v = texelFetch(tTile, clamp(p + ivec2(x, y), ivec2(0), l), 0).xy; float d = dot(v, v);
    if (d > mm) { mm = d; m = v; }
  }
  gl_FragColor = vec4(m, 0.0, 1.0);
}
`;

const BLUR_FRAG = DEPTH_READ + /* glsl */`
uniform sampler2D tColor, tVel, tMax;
uniform vec2 uOut;
varying vec2 vUv;
void main() {
  vec3 c = textureLod(tColor, vUv, 0.0).rgb;
  // la limite entre deux tuiles est tremblée : elle ne se voit pas
  float n = ign(gl_FragCoord.xy);
  vec2 vm = textureLod(tMax, vUv + (vec2(n, ign(gl_FragCoord.yx + 17.0)) - 0.5) * 16.0 / uOut, 0.0).xy;
  float lm = length(vm);
  if (lm < 1.0) { gl_FragColor = vec4(c, 1.0); return; }
  vec3 me = textureLod(tVel, vUv, 0.0).xyz;
  float lp = length(me.xy), soft = 0.04 * me.z + 0.2;
  float w = 1.0 / clamp(lp, 1.0, 40.0) * float(TAPS) * 0.25;
  vec3 s = c * w;
  float dither = (n - 0.5) * clamp(lm / float(TAPS) - 0.7, 0.0, 1.0);   // échantillons à moins d'un pixel : pas de bruit
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5 + dither) / float(TAPS) - 0.5;   // −0,5 à 0,5 : obturation centrée sur l'image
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
  constructor(engine) {
    this.engine = engine;
    const T = () => ({ value: null }), near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.uOut = { value: new THREE.Vector2() };
    this.rtVel = engine.target(4, 4, near);
    this.rtTile = engine.target(4, 4, near);
    this.rtMax = engine.target(4, 4, near);
    this.rt = engine.target(4, 4);
    this.vel = engine.pass(VEL_FRAG, { uOut: this.uOut, uShutter: { value: 0.5 }, uMaxPx: { value: 32 } });
    this.tile = engine.pass(TILE_FRAG, { tVel: { value: this.rtVel.texture } });
    this.neighbor = engine.pass(NEIGHBOR_FRAG, { tTile: { value: this.rtTile.texture } });
    this.blur = engine.pass(BLUR_FRAG, { tColor: T(), tVel: { value: this.rtVel.texture }, tMax: { value: this.rtMax.texture }, uOut: this.uOut }, { defines: { TAPS: engine.Q.level >= 2 ? 16 : 10 } });
  }

  setSize(w, h) {
    this.uOut.value.set(w, h);
    this.vel.uniforms.uMaxPx.value = Math.min(TILE * 2, h * 0.03);
    this.rtVel.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    const tw = Math.ceil(w / 2 / TILE), th = Math.ceil(h / 2 / TILE);
    this.rtTile.setSize(tw, th); this.rtMax.setSize(tw, th);
    this.rt.setSize(w, h);
  }

  render(tex, photo, dt) {
    const E = this.engine;
    this.vel.uniforms.uShutter.value = Math.min(1, photo.shutter / Math.max(dt, 1e-3));
    this.blur.uniforms.tColor.value = tex;
    E.draw(this.vel, this.rtVel);
    E.draw(this.tile, this.rtTile);
    E.draw(this.neighbor, this.rtMax);
    E.draw(this.blur, this.rt);
    return this.rt.texture;
  }
}
