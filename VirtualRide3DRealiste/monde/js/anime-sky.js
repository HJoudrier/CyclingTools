/* Virtual Ride 3D Réaliste — ciel du style « animé » (js/anime.js) : cumulus en boules peintes par beau temps, nappes sombres et trouées à
   l'horizon quand le ciel se ferme. Le dessin est calculé une fois dans un panorama, relu ensuite d'une seule lecture par pixel. Il ne
   contient pas de couleurs, seulement des tons (rouge : ton du nuage ; vert : couverture ; bleu : lointain ou trouée ; alpha : ciel fermé) :
   le dôme les colore avec la palette du moment, et l'aube, le soir ou l'orage ne demandent pas de le refaire. Il est repeint par tranches,
   une par image, dans un second panorama quand le temps change ou que le soleil a tourné, puis fondu sur le premier. */
import * as THREE from 'three';
import { animeU, skyU } from './anime.js';

const EL = 1.2, LOW = 0.04, TAU = 6.2831853;       // hauteur du panorama (rad), part sous l'horizon

const PAINT_FRAG = /* glsl */`
varying vec2 vUv;
uniform vec3 uSunP;       // direction de la lumière, dans le repère du panorama
uniform float uShut, uCov;
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 p) { return 0.5 * n3(p) + 0.27 * n3(p * 2.1 + 3.1) + 0.15 * n3(p * 4.3 + 7.7) + 0.08 * n3(p * 8.9 + 1.3); }
float st(float x, float a) { return smoothstep(a - 0.03, a + 0.03, x); }
void main() {
  float az = vUv.x * ${TAU}, el = vUv.y * ${EL.toFixed(2)} - ${LOW}; vec3 d = vec3(cos(el) * sin(az), sin(el), -cos(el) * cos(az));
  if (uShut > 0.5) {
    // nappes superposées, de plus en plus claires vers l'horizon
    vec2 q = d.xz / (max(d.y, 0.0) + 0.16); vec3 p = vec3(q * 0.75, 1.0); p.xy += 0.55 * (vec2(fb(p * 1.1), fb(p.yxz * 1.1 + 5.0)) - 0.5);
    float a = fb(p * 1.25), b = fb(p * 2.3 + 9.0), v = mix(1.0, 0.333, st(a, 0.47));
    v = mix(v, 0.0, st(a * 0.7 + b * 0.3, 0.55)); v = mix(v, 0.667, st(b * 0.6 + (1.0 - a) * 0.4, 0.60) * 0.8);
    float g = fb(vec3(d.xz * 5.0, el * 34.0)), low = 1.0 - smoothstep(0.16, 0.40, el + 0.22 * (g - 0.5));
    float gap = st(fb(vec3(d.xz * 3.2 + 4.0, el * 26.0)) * 0.75 + 0.25 * n3(vec3(d.xz * 2.0, 2.0)), 0.50) * low * smoothstep(-0.02, 0.05, el);
    gl_FragColor = vec4(v, low, gap, 1.0); return;
  }
  // cumulus : du plus lointain au plus proche, chacun un amas de boules peintes du haut vers le bas
  float sAz = atan(uSunP.x, -uSunP.z), sEl = asin(clamp(uSunP.y, -1.0, 1.0)); vec3 o4 = vec3(0.0);
  vec2 wp = vec2(fb(d * 9.0) - 0.5, fb(d * 9.0 + 20.0) - 0.5) * 0.085 + vec2(fb(d * 34.0) - 0.5, fb(d * 34.0 + 9.0) - 0.5) * 0.030;
  float gr = 0.0; bool seen = false;
  for (int i = 0; i < 46; i++) {
    float fi = float(i), t = fi / 45.0; if (h1(fi * 1.9 + 0.7) > uCov) continue;
    float big = mix(0.10, 0.36, t * t) * (0.7 + 0.6 * h1(fi + 0.3)), base = mix(0.05, 0.34, t) + 0.05 * h1(fi + 4.0), W = big * (1.1 + 0.8 * h1(fi + 8.0));
    float dx = az - h1(fi * 1.7 + 2.0) * ${TAU}; dx = (mod(dx + 3.14159265, ${TAU}) - 3.14159265) * cos(el);
    vec2 p = vec2(dx, el - base) + wp * (0.35 + 1.1 * big / 0.3);
    if (abs(p.x) > W * 1.25 || p.y < -0.22 * big || p.y > big * 1.35) continue;
    if (!seen) { gr = fb(d * 26.0) - 0.5; seen = true; }
    float sx = mod(sAz - az + 3.14159265, ${TAU}) - 3.14159265; vec3 L = normalize(vec3(sx, sEl - el + 0.25, 0.35));
    float al = 0.0, tn = 0.0;
    for (int j = 0; j < 38; j++) {
      float fj = float(j), r1 = h1(fi * 37.0 + fj * 1.31), r2 = h1(fi * 11.0 + fj * 2.77), h = 1.0 - fj / 38.0, x = r1 * 2.0 - 1.0;
      float pr = pow(max(0.0, 1.0 - x * x), 0.6) * (0.6 + 0.4 * h1(floor(x * 2.5 + 9.0) + fi)), r = big * mix(0.27, 0.15, h) * (0.7 + 0.6 * r2);
      vec2 e = (p - vec2(x * W * mix(1.0, 0.62, h), h * pr * big * 0.95)) / r; float q = dot(e, e); if (q > 1.0) continue;
      float cv = smoothstep(1.0, 0.90, q); tn = mix(tn, (dot(vec3(e, sqrt(1.0 - q)), L) * 0.5 + 0.5) * 0.75 + 0.35 * h, cv); al = max(al, cv);
    }
    if (al <= 0.0) continue;
    tn += 0.20 * gr; al *= smoothstep(-0.10 * big, 0.42 * big, p.y);
    // superposition : ton et lointain suivent la couverture du nuage de devant
    vec2 k = vec2(clamp(tn, 0.0, 1.0), 1.0 - t); float A = al + o4.y * (1.0 - al);
    o4 = vec3(mix(o4.x, k.x, al / max(A, 1e-4)), A, mix(o4.z, k.y, al / max(A, 1e-4)));
  }
  gl_FragColor = vec4(o4, 0.0);
}
`;

const DOME_FRAG = /* glsl */`
uniform sampler2D tAnA, tAnB; uniform vec3 uAnMix;     // fondu vers B, décalage (tours, le vent), part du ciel dégagé (étoiles, lune, soleil)
uniform vec3 uAnTop, uAnLow, uAnGap, uAnHaz, uAnGlow, uAnCl[4], uSun, uMoon; uniform float uAnNight, uAnE, uMoonPhase; uniform mat3 uSkyRot;
varying vec3 vDir;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 ramp(float t) { t *= 3.0; vec3 c = mix(uAnCl[0], uAnCl[1], clamp(t, 0.0, 1.0)); c = mix(c, uAnCl[2], clamp(t - 1.0, 0.0, 1.0)); return mix(c, uAnCl[3], clamp(t - 2.0, 0.0, 1.0)); }
// tons du cumulus coupés ici, à la finesse de l'écran : le panorama peut rester petit
float tones(float t) { float w = clamp(0.8 * fwidth(t), 0.012, 0.05); vec3 s = smoothstep(vec3(0.46, 0.62, 0.80) - w, vec3(0.46, 0.62, 0.80) + w, vec3(t)); return (s.x + s.y + s.z) / 3.0; }
vec3 paint(vec4 p, vec3 sky, float cs) {
  p.g = mix(clamp((p.g - 0.5) * 1.5 + 0.5, 0.0, 1.0), p.g, p.a);
  vec3 k = ramp(mix(tones(p.r), p.r, p.a)), fair = mix(sky, mix(k, sky, 0.42 * p.b), p.g), shut = mix(mix(k, uAnLow, p.g), uAnGap, p.b * (0.55 + 0.45 * smoothstep(-0.4, 0.7, cs)));
  return mix(fair, shut, p.a);
}
void main() {
  vec3 d = normalize(vDir); float el = asin(clamp(d.y, -1.0, 1.0)), y = max(el, 0.0), az = atan(d.x, -d.z) / ${TAU}, v = clamp((el + ${LOW}) / ${EL.toFixed(2)}, 0.001, 0.999), cs = dot(d, uSun);
  vec3 c = mix(uAnLow, uAnTop, smoothstep(0.02, 0.75, pow(y, 0.8)));
  if (uAnNight > 0.01) {
    // étoiles (elles tournent avec le ciel), lune et son halo
    vec3 q = uSkyRot * d * 62.0, i = floor(q); float h = h3(i), s = smoothstep(0.17, 0.05, length(fract(q) - 0.5 - 0.3 * (vec3(h3(i + 3.0), h3(i + 7.0), h3(i + 11.0)) - 0.5)));
    c += vec3(0.80, 0.88, 1.0) * uAnE * (s * step(0.972, h) * (0.25 + 0.75 * fract(h * 91.0)) * smoothstep(0.02, 0.25, y) * uAnNight * uAnMix.z);
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), mu = cross(uMoon, mr); vec2 m = vec2(dot(d, mr), dot(d, mu)) / 0.030; float R = length(m), on = step(0.0, dot(d, uMoon)) * uAnMix.z * uAnNight;
    float ph = cos(uMoonPhase * ${TAU}), lit = smoothstep(-0.06, 0.06, (uMoonPhase < 0.5 ? m.x : -m.x) - ph * sqrt(max(0.0, 1.0 - m.y * m.y)));
    c += uAnE * on * (vec3(0.16, 0.20, 0.30) * exp(-R * 0.35) + vec3(0.92, 0.93, 0.86) * smoothstep(1.03, 0.97, R) * mix(0.06, 1.0, lit));
  }
  float up = smoothstep(-0.14, 0.02, uSun.y) * uAnMix.z;
  c = mix(c, uAnGlow, up * min(0.80 * exp((cs - 1.0) * 9.0) + 0.35 * exp(-y * 9.0) * smoothstep(-0.3, 1.0, cs), 0.95));
  float R = acos(clamp(cs, -1.0, 1.0)); c += uAnGlow * (up * 1.3 * smoothstep(0.034, 0.026, R));
  vec4 a = textureLod(tAnA, vec2(az + uAnMix.y, v), 0.0); vec3 o = paint(a, c, cs);
  if (uAnMix.x > 0.0) o = mix(o, paint(textureLod(tAnB, vec2(az + uAnMix.y, v), 0.0), c, cs), uAnMix.x);
  o += uAnGlow * (up * 0.50 * exp(-R * 9.0));
  gl_FragColor = vec4(o, 1.0);
}
`;

// la rotation de la caméra seule : la position du dôme a une image de retard, et un dôme de 1 m décalé de quelques décimètres fait sauter le ciel
export const DOME_VERT = 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 0.0)).xyww; }';
const TILES = 32;

export class AnimeSky {
  /** engine : moteur léger ; u : uniformes de l'atmosphère (soleil, lune, rotation du ciel). */
  constructor(engine, u) {
    this.engine = engine;
    const own = engine.Q.own || {}, big = own.nuages === undefined ? engine.Q.detail > 1 : own.nuages > 2, opt = { wrapS: THREE.RepeatWrapping, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = [0, 1].map(() => engine.target(big ? 4096 : 2048, big ? 1536 : 1024, opt));
    this.drift = 0; this.tile = -1; this.fade = 0;
    this.sun = new THREE.Vector3(); this.have = null;
    this.mat = engine.pass(PAINT_FRAG, { uSunP: { value: new THREE.Vector3(0, 1, 0) }, uShut: { value: 0 }, uCov: { value: 1 } });
    this.u = Object.assign({ tAnA: { value: null }, tAnB: { value: null }, uAnMix: { value: new THREE.Vector3(0, 0, 1) }, uSun: u.uSun, uMoon: u.uMoon, uMoonPhase: u.uMoonPhase, uSkyRot: u.uSkyRot }, animeU, skyU);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), engine.prepareUnlit(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false })));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
  }

  /** Ce qu'il faut peindre pour ce temps : ciel fermé ou non, part des cumulus. */
  static plan(w) { return { shut: Math.max(w.over, w.storm) > 0.45 ? 1 : 0, cov: Math.round(Math.max(0, Math.min(1, 0.05 + 1.34 * w.cover)) * 20) / 20 }; }

  _start(sun, want) {
    this.have = want; this.sun.copy(sun);
    const a = this.drift * TAU, S = this.mat.uniforms.uSunP.value;
    S.set(sun.x * Math.cos(a) - sun.z * Math.sin(a), sun.y, sun.x * Math.sin(a) + sun.z * Math.cos(a));   // azimut du panorama = azimut du monde + décalage
    this.mat.uniforms.uShut.value = want.shut; this.mat.uniforms.uCov.value = want.cov;
    this.tile = 0;
  }

  _paint(n) {
    const rt = this.rt[1], w = rt.width;
    rt.scissorTest = true;
    for (let k = 0; k < n && this.tile < TILES; k++, this.tile++) {
      const x0 = Math.round(this.tile * w / TILES), x1 = Math.round((this.tile + 1) * w / TILES);
      rt.scissor.set(x0, 0, x1 - x0, rt.height);
      this.engine.draw(this.mat, rt);
    }
    return this.tile >= TILES;
  }

  /** À chaque image : w : temps visé (cover, over, storm), sun : direction de la lumière, wind (m/s), jump : l'heure ou le temps a sauté, stars (0–1) : ciel dégagé. */
  update(dt, w, sun, wind, jump, stars) {
    const want = AnimeSky.plan(w);
    this.drift = (this.drift + dt * wind * 3.5e-6) % 1;
    const differs = !this.have || want.shut !== this.have.shut || Math.abs(want.cov - this.have.cov) > 0.04 || (!want.shut && this.sun.dot(sun) < 0.97);
    const now = !this.have || jump;
    if (now && (differs || this.tile >= 0)) { this._start(sun, want); this._paint(TILES); this.rt.reverse(); this.tile = -1; this.fade = 0; }
    else if (this.tile >= 0 && this.tile < TILES) { if (this._paint(1)) this.fade = 1e-3; }
    else if (this.fade > 0) { this.fade += dt / 14; if (this.fade >= 1) { this.rt.reverse(); this.fade = 0; this.tile = -1; } }
    else if (differs) this._start(sun, want);
    const U = this.u, k = this.fade;
    U.tAnA.value = this.rt[0].texture; U.tAnB.value = this.rt[1].texture;
    U.uAnMix.value.set(k * k * (3 - 2 * k), this.drift, stars);
  }

  dispose() { for (const r of this.rt) r.dispose(); this.mat.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); }
}
