/* Virtual Ride 3D Réaliste — le soleil dans l'objectif : voile, étoile du diaphragme, fantômes des lentilles et traînée anamorphique,
   seulement quand le disque du soleil est dans le champ (ou tout près) et n'est masqué ni par le relief, ni par un arbre, ni par les
   nuages. La part visible du disque est mesurée sur la profondeur (24 points) dans une texture 1 × 1, lissée d'une image à l'autre. */
import * as THREE from 'three';
import { DEPTH_READ } from '../gbuffer.js';

const VIS_FRAG = DEPTH_READ + /* glsl */`
uniform sampler2D tColor;
uniform vec2 uSunUv;    // position à l’écran
uniform float uAspect;
varying vec2 vUv;
void main() {
  float s = 0.0;
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0) * 0.012;
    vec2 p = uSunUv + vec2(cos(a) / uAspect, sin(a)) * r, q = clamp(p, 0.002, 0.998);
    s += step(SKY_Z, linZ(q));
  }
  // un nuage épais éteint le disque : on lit sa luminance dans l'image
  vec2 q = clamp(uSunUv, 0.002, 0.998);
  float l = max(max(textureLod(tColor, q, 0.0).g, textureLod(tColor, q + 1.5 / uRes, 0.0).g), textureLod(tColor, q - 1.5 / uRes, 0.0).g);
  bool inside = all(greaterThan(uSunUv, vec2(0.0))) && all(lessThan(uSunUv, vec2(1.0)));
  float disc = inside ? smoothstep(8.0, 60.0, l) : 1.0;
  gl_FragColor = vec4(s / 24.0 * disc);
}
`;

/** sunFlare(uv) : lumière à ajouter à l'image (exposée). */
export const FLARE_GLSL = /* glsl */`
uniform sampler2D tSunVis;
uniform vec4 uZSun;       // sa place : un seul pixel (planche.js)
uniform vec4 uSunPos;     // position (repère de hauteur 1, centré), force, rapport d'image
uniform vec3 uSunTint;
float hexa(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
vec3 sunFlare(vec2 uv) {
  float vis = texelFetch(tSunVis, ivec2(uZSun.xy), 0).r * uSunPos.z;
  if (vis < 0.002) return vec3(0.0);
  vec2 p = (uv - 0.5) * vec2(uSunPos.w, 1.0), s = uSunPos.xy, d = p - s;
  float r = length(d), a = atan(d.y, d.x);
  vec3 c = uSunTint * (0.05 * exp(-r * 2.2) + 0.55 * exp(-r * 13.0));
  c += uSunTint * pow(abs(cos(a * 4.0 + 0.4)), 48.0) * exp(-r * 9.0) * 0.2;                       // étoile à huit branches
  c += vec3(0.45, 0.62, 1.0) * (exp(-abs(d.y) * 190.0) * exp(-abs(d.x) * 2.6) * 0.16);            // traînée anamorphique
  // fantômes : images du diaphragme renvoyées par les lentilles, sur l'axe soleil – centre
  vec4 G[4] = vec4[4](vec4(0.35, 0.045, 0.030, 0.0), vec4(-0.42, 0.085, 0.016, 1.0), vec4(-0.78, 0.035, 0.030, 0.4), vec4(-1.25, 0.150, 0.010, 0.7));
  float edge = 1.0 - smoothstep(0.45, 1.0, length(s));
  for (int i = 0; i < 4; i++) {
    vec2 q = p - s * G[i].x;
    float h = hexa(q) / G[i].y;
    vec3 rim = vec3(smoothstep(1.0, 0.9, h), smoothstep(0.97, 0.87, h), smoothstep(0.94, 0.84, h)) * (0.55 + 0.45 * h * h);
    c += rim * mix(vec3(0.6, 0.9, 0.55), vec3(1.0, 0.6, 0.35), G[i].w) * G[i].z * edge;
  }
  return c * vis;
}
`;

const _v = new THREE.Vector4();

export class SunFlare {
  /** planche : où garder la visibilité du soleil (zone « soleil », jamais effacée). */
  constructor(engine, planche) {
    this.engine = engine;
    this.planche = planche;
    this.vis = engine.pass(VIS_FRAG, { tColor: { value: null }, uSunUv: { value: new THREE.Vector2() }, uAspect: { value: 1.78 } },
      { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor });
    this.uniforms = { tSunVis: { value: this.planche.texture }, uZSun: this.planche.z.soleil, uSunPos: { value: new THREE.Vector4() }, uSunTint: { value: new THREE.Color(1, 1, 1) } };
    this.seen = false;
  }

  render(tex, cut) {
    const A = this.engine.atmo, E = this.engine, S = E.shared, pos = this.uniforms.uSunPos.value;
    pos.z = 0;
    if (!A || A.sunDir.y < -0.02) { this.seen = false; return; }
    const d = A.sunDir, v = _v.set(d.x, d.y, d.z, 0).applyMatrix4(S.uViewProjNJ.value);
    if (v.w <= 0.02) { this.seen = false; return; }
    const x = v.x / v.w, y = v.y / v.w, m = Math.max(Math.abs(x), Math.abs(y));
    if (m > 1.25) { this.seen = false; return; }
    const asp = E.outW / E.outH;
    pos.set(x * 0.5 * asp, y * 0.5, Math.min(1, (1.25 - m) / 0.25) * 0.55, asp);
    const c = A.sunColor, k = Math.max(c.r, c.g, c.b, 1e-3);
    this.uniforms.uSunTint.value.setRGB(c.r / k, c.g / k, c.b / k);
    const u = this.vis.uniforms;
    u.tColor.value = tex; u.uSunUv.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5); u.uAspect.value = asp;
    this.vis.blendAlpha = cut || !this.seen ? 1 : 1 - Math.exp(-E.ctx.dt * 14);
    this.planche.draw(this.vis, 'soleil');
    this.seen = true;
  }
}
