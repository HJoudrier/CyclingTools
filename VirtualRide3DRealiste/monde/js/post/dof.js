/* Virtual Ride 3D Réaliste — profondeur de champ d'une lentille mince (photo.js), en demi-résolution :
     1. réduction : couleur et cercle de confusion signé (négatif : avant-plan) ;
     2. avant-plan : plus grand cercle de confusion de chaque tuile et de ses voisines (un objet flou déborde sur ce qui est net) ;
     3. disque de flou : l'arrière-plan et l'avant-plan sont ramassés séparément, en une passe à deux sorties ; un pixel net ne bave
        jamais sur le fond. Le disque prend la forme du diaphragme : rond à grande ouverture, polygone à huit lames quand on ferme ;
     4. mélange avec l'image nette, en pleine résolution.
   Rien n'est dessiné quand l'optique donne une image nette partout (focale courte, diaphragme fermé : la poursuite). */
import * as THREE from 'three';
import { PLANCHE_GLSL } from './planche.js';
import { DEPTH_READ } from '../gbuffer.js';

const TILE = 12, BLADES = 8;

const COC = /* glsl */`
uniform vec2 uCoc;       // cercle de confusion (rayon, en pixels de demi-résolution) = x − y / z
uniform float uMaxR;
float cocAt(float z) { return clamp(uCoc.x - uCoc.y / z, -uMaxR, uMaxR); }
`;

const HALF_FRAG = DEPTH_READ + COC + /* glsl */`
uniform sampler2D tColor;
uniform vec2 uTexel;      // pixel de sortie
varying vec2 vUv;
void main() {
  vec3 s = vec3(0.0); float w = 0.0, mn = 1e3, mx = -1e3;
  for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + (vec2(i & 1, i >> 1) - 0.5) * uTexel;
    vec3 c = min(textureLod(tColor, uv, 0.0).rgb, vec3(60.0));
    float k = cocAt(linZ(uv + uJitter * 0.5));
    float a = (0.05 + smoothstep(0.0, 1.0, abs(k))) / (1.0 + 0.15 * max(c.r, max(c.g, c.b)));
    s += c * a; w += a; mn = min(mn, k); mx = max(mx, k);
  }
  gl_FragColor = vec4(s / w, -mn > mx ? mn : mx);
}
`;

// plus grand cercle de confusion d'une tuile et de ses huit voisines
const TILE_FRAG = /* glsl */`
uniform sampler2D tHalf;
uniform vec4 uZNear;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(vUv * uZNear.zw), l = textureSize(tHalf, 0) - 1, lt = ivec2(uZNear.zw) - 1;
  float m = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 b = clamp(p + ivec2(i, j), ivec2(0), lt) * ${TILE};
    for (int y = 0; y < ${TILE}; y += 2) for (int x = 0; x < ${TILE}; x += 2) m = max(m, -texelFetch(tHalf, min(b + ivec2(x, y), l), 0).a);
  }
  gl_FragColor = vec4(m, 0.0, 0.0, 1.0);
}
`;

const GATHER_FRAG = PLANCHE_GLSL + /* glsl */`
layout(location = 1) out highp vec4 oNear;
uniform sampler2D tHalf, tNear;
uniform vec4 uZNear;
uniform vec2 uHalf;
uniform vec3 uKern[TAPS];   // décalage dans le disque unité, distance au centre
varying vec2 vUv;
void main() {
  vec4 c = textureLod(tHalf, vUv, 0.0);
  float rf = max(c.a, 0.0), rn = max(zUv(tNear, uZNear, vUv).r, max(-c.a, 0.0));
  vec4 far = vec4(c.rgb, 1.0) * step(0.0, c.a) * 0.6, near = vec4(c.rgb, 1.0) * clamp(-c.a, 0.0, 1.0);
  if (rf > 0.6) for (int i = 0; i < TAPS; i++) {
    vec4 s = textureLod(tHalf, vUv + uKern[i].xy * rf / uHalf, 0.0);
    far += vec4(s.rgb, 1.0) * clamp(s.a - uKern[i].z * rf + 1.0, 0.0, 1.0);
  }
  if (rn > 0.6) for (int i = 0; i < TAPS; i++) {
    vec4 s = textureLod(tHalf, vUv + uKern[i].xy * rn / uHalf, 0.0);
    near += vec4(s.rgb, 1.0) * clamp(-s.a - uKern[i].z * rn + 1.0, 0.0, 1.0) * step(s.a, 0.0);
  }
  gl_FragColor = vec4(far.rgb / max(far.a, 1e-3), 1.0);
  oNear = vec4(near.rgb / max(near.a, 1e-3), clamp(near.a / float(TAPS + 1) * 1.7, 0.0, 1.0));
}
`;

const MIX_FRAG = DEPTH_READ + COC + /* glsl */`
uniform sampler2D tColor, tFar, tNearC;
uniform vec2 uHalf;
varying vec2 vUv;
vec4 tent(sampler2D t) {   // comble les intervalles entre les échantillons du disque
  vec2 d = 0.75 / uHalf;
  return 0.25 * (textureLod(t, vUv + d, 0.0) + textureLod(t, vUv - d, 0.0) + textureLod(t, vUv + vec2(d.x, -d.y), 0.0) + textureLod(t, vUv + vec2(-d.x, d.y), 0.0));
}
void main() {
  vec3 c = textureLod(tColor, vUv, 0.0).rgb;
  float k = cocAt(linZ(vUv + uJitter * 0.5));
  if (k > 0.2) c = mix(c, tent(tFar).rgb, smoothstep(0.2, 1.0, k));
  vec4 n = tent(tNearC);
  gl_FragColor = vec4(mix(c, n.rgb, smoothstep(0.0, 0.9, n.a)), 1.0);
}
`;

/** Points du disque (anneaux de 7, 14, 21… points), à la forme du diaphragme ; round : 0 polygone, 1 cercle. */
export function apertureKernel(rings, round) {
  const out = [], seg = Math.PI * 2 / BLADES;
  for (let r = 1; r <= rings; r++) for (let i = 0; i < 7 * r; i++) {
    const a = (i + 0.5 * (r & 1)) / (7 * r) * Math.PI * 2;
    const m = ((a % seg) + seg) % seg, poly = Math.cos(seg / 2) / Math.cos(m - seg / 2), k = poly + (1 - poly) * round;
    out.push([Math.cos(a) * r / rings * k, Math.sin(a) * r / rings * k, r / rings]);
  }
  return out;
}

export class DepthOfField {
  /** planche : où ranger les tuiles de l'avant-plan (zone « proche »), dessinées avec `tile` entre start() et finish(). */
  constructor(engine, planche) {
    this.engine = engine;
    const rings = this.rings = engine.Q.level >= 2 ? 4 : 3, n = apertureKernel(rings, 1).length;
    const T = () => ({ value: null });
    this.kern = { value: Array.from({ length: n }, () => new THREE.Vector3()) };
    this.uHalf = { value: new THREE.Vector2() };
    const coc = this.coc = { uCoc: { value: new THREE.Vector2() }, uMaxR: { value: 10 } };
    this.rtHalf = engine.target(4, 4);
    this.rtOut = engine.target(4, 4, { count: 2 });
    this.rt = engine.target(4, 4);
    this.half = engine.pass(HALF_FRAG, Object.assign({ tColor: T(), uTexel: { value: new THREE.Vector2() } }, coc));
    this.tile = engine.pass(TILE_FRAG, { tHalf: { value: this.rtHalf.texture }, uZNear: planche.z.proche });
    this.gather = engine.pass(GATHER_FRAG, { tHalf: { value: this.rtHalf.texture }, tNear: { value: planche.texture }, uZNear: planche.z.proche, uHalf: this.uHalf, uKern: this.kern }, { defines: { TAPS: n } });
    this.mix = engine.pass(MIX_FRAG, Object.assign({ tColor: T(), tFar: { value: this.rtOut.textures[0] }, tNearC: { value: this.rtOut.textures[1] }, uHalf: this.uHalf }, coc));
    this._round = -1;
  }

  /** Rend le nombre de tuiles [colonnes, rangées]. */
  setSize(w, h) {
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.h = hh;
    this.uHalf.value.set(hw, hh);
    this.half.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.rtHalf.setSize(hw, hh); this.rtOut.setSize(hw, hh);
    this.rt.setSize(w, h);
    return [Math.ceil(hw / TILE), Math.ceil(hh / TILE)];
  }

  /** Réglages et réduction ; `active` : faux si tout est net. */
  start(tex, photo) {
    const E = this.engine, [a, b] = photo.cocTerms(), k = this.h / 2;
    this.active = Math.max(a, b / (photo.focus * 0.35) - a) * k > 0.45;   // rayon à l'infini, ou au tiers de la distance de mise au point
    if (!this.active) return;
    this.coc.uCoc.value.set(a * k, b * k);
    this.coc.uMaxR.value = Math.min(TILE, 0.0185 * this.h);
    const round = Math.round(Math.max(0, Math.min(1, (5.6 - photo.aperture) / 3.6)) * 20) / 20;
    if (round !== this._round) {
      this._round = round;
      apertureKernel(this.rings, round).forEach((p, i) => this.kern.value[i].set(p[0], p[1], p[2]));
    }
    this.half.uniforms.tColor.value = tex;
    E.draw(this.half, this.rtHalf);
  }

  /** Texture en entrée → texture floutée. */
  finish(tex) {
    const E = this.engine;
    this.mix.uniforms.tColor.value = tex;
    E.draw(this.gather, this.rtOut);
    E.draw(this.mix, this.rt);
    return this.rt.texture;
  }
}
