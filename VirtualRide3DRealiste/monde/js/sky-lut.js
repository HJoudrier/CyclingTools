/* Virtual Ride 3D Réaliste — ciel physique en tables (méthode de Hillaire, 2020) : diffusion de Rayleigh (bleu du ciel) et de Mie
   (brume, halo du soleil), absorption de l'ozone (bleu du crépuscule), sur une Terre sphérique (son ombre monte à l'est au coucher).
     transmittance (altitude, angle)  → ce qui reste de la lumière d'un astre après la traversée de l'air ;
     diffusion multiple (altitude, angle) → lumière rebondie de nombreuses fois dans l'air et sur le sol ;
     ciel vu (direction) → luminance du ciel dégagé, soleil et lune ensemble ;
     ciel de brume (direction) → le même, voilé par les nuages : couleur du brouillard et du lointain (SKY_LOOKUP).
   Les deux premières ne changent qu'avec la brume, les deux autres quand le soleil bouge : quelques centaines de fois moins cher
   qu'une intégration par pixel. */
import * as THREE from 'three';

/** Milieu (km) : rayon de la Terre et du haut de l'atmosphère, coefficients de diffusion. */
export const ATMO_GLSL = /* glsl */`
const float Rg = 6360.0, Rt = 6460.0;
const float HTOP = 1132.2543;   // sqrt(Rt² - Rg²)
const vec3 bR = vec3(5.802, 13.558, 33.1) * 1e-3;
const vec3 bO = vec3(1.55, 1.40, 0.085) * 1e-3;   // ozone moyenné sur les bandes larges du rouge, du vert et du bleu : crépuscule bleu, pas violet
const float bMs = 3.996e-3, bMe = 4.44e-3;
const float HR = 8.0, HM = 1.2;
uniform float uMie;   // densité de la brume (1 : temps clair)
void medium(float h, out vec3 sR, out float sM, out vec3 ext) {
  float r = exp(-h / HR), m = exp(-h / HM) * uMie, o = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  sR = bR * r; sM = bMs * m; ext = sR + bMe * m + bO * o;
}
// distance jusqu'à une sphère de rayon R depuis l'altitude h et le cosinus zénithal mu (négative : jamais atteinte)
float toTop(float h, float mu) { float r = Rg + h; return -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + Rt * Rt)); }
float toGround(float h, float mu) { float r = Rg + h, d = r * r * mu * mu - h * (2.0 * Rg + h); return mu < 0.0 && d > 0.0 ? -r * mu - sqrt(d) : -1.0; }
// part visible du disque solaire au-dessus de l'horizon géométrique (bord adouci : crépuscule sans marches)
float aboveHorizon(float h, float mu) { float r = Rg + h; return smoothstep(-0.009, 0.009, mu + sqrt(max(0.0, h * (2.0 * Rg + h))) / r); }
vec2 transUv(float h, float mu) {
  float rho = sqrt(max(0.0, h * (2.0 * Rg + h))), dmin = Rt - Rg - h, dmax = rho + HTOP;
  return vec2((toTop(h, mu) - dmin) / (dmax - dmin), rho / HTOP);
}
float phaseR(float c) { return 3.0 / (16.0 * 3.14159265) * (1.0 + c * c); }
float phaseM(float c, float g) { float g2 = g * g; return 3.0 / (8.0 * 3.14159265) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
`;
const READ = /* glsl */`
uniform sampler2D tTrans, tMulti;
vec3 trans(float h, float mu) { return textureLod(tTrans, transUv(h, mu), 0.0).rgb * aboveHorizon(h, mu); }
vec3 multi(float h, float mu) { return textureLod(tMulti, vec2(mu * 0.5 + 0.5, sqrt(clamp(h / 100.0, 0.0, 1.0))) * (31.0 / 32.0) + 0.5 / 32.0, 0.0).rgb; }
`;

const TRANS_FRAG = ATMO_GLSL + /* glsl */`
varying vec2 vUv;
void main() {
  float rho = vUv.y * HTOP, h = sqrt(rho * rho + Rg * Rg) - Rg, r = Rg + h;
  float dmin = Rt - r, dmax = rho + HTOP, d = dmin + vUv.x * (dmax - dmin);
  float mu = d < 1e-4 ? 1.0 : clamp((HTOP * HTOP - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  vec3 od = vec3(0.0), sR, e; float sM;
  for (int i = 0; i < 40; i++) {
    float t = (float(i) + 0.5) / 40.0 * d;
    medium(max(0.0, sqrt(r * r + t * t + 2.0 * r * mu * t) - Rg), sR, sM, e);
    od += e * d / 40.0;
  }
  gl_FragColor = vec4(exp(-od), 1.0);
}
`;

const MULTI_FRAG = ATMO_GLSL + /* glsl */`
uniform sampler2D tTrans;
varying vec2 vUv;
void main() {
  vec2 q = clamp((vUv * 32.0 - 0.5) / 31.0, 0.0, 1.0);
  float mus = q.x * 2.0 - 1.0, h = max(0.002, q.y * q.y * 100.0);
  vec3 sd = vec3(sqrt(max(0.0, 1.0 - mus * mus)), mus, 0.0), o = vec3(0.0, Rg + h, 0.0);
  vec3 L2 = vec3(0.0), F = vec3(0.0);
  for (int k = 0; k < 64; k++) {
    float cy = 1.0 - (float(k) + 0.5) / 32.0, a = float(k) * 2.39996323;
    vec3 rd = vec3(sqrt(max(0.0, 1.0 - cy * cy)) * vec2(cos(a), sin(a)), cy).xzy;
    float tg = toGround(h, cy), L = tg > 0.0 ? tg : toTop(h, cy);
    vec3 T = vec3(1.0), l = vec3(0.0), f = vec3(0.0), sR, e; float sM;
    for (int i = 0; i < 20; i++) {
      float dt = L / 20.0;
      vec3 p = o + rd * (float(i) + 0.3) * dt;
      float r = length(p), hp = max(0.0, r - Rg), mu = dot(p, sd) / r;
      medium(hp, sR, sM, e);
      vec3 ts = textureLod(tTrans, transUv(hp, mu), 0.0).rgb * aboveHorizon(hp, mu);
      vec3 st = exp(-e * dt), S = sR + sM, k1 = (1.0 - st) / max(e, vec3(1e-7));
      l += T * S * ts * k1 / 12.5663706;
      f += T * S * k1;
      T *= st;
    }
    if (tg > 0.0) {   // rebond sur le sol (réflectance 0,25)
      vec3 p = o + rd * tg; float mu = dot(p, sd) / length(p);
      if (mu > 0.0) l += T * textureLod(tTrans, transUv(0.0, mu), 0.0).rgb * mu * 0.25 / 3.14159265;
    }
    L2 += l / 64.0; F += f / 64.0;
  }
  gl_FragColor = vec4(L2 / (1.0 - F), 1.0);
}
`;

/** Correspondance direction ↔ table du ciel : l'horizon a le plus de lignes. */
const DIR_OF_UV = /* glsl */`
vec3 dirOfUv(vec2 uv) {
  float az = uv.x * 6.28318530718, v = uv.y * 2.0 - 1.0, el = sign(v) * v * v * 1.5707963;
  return vec3(cos(el) * sin(az), sin(el), -cos(el) * cos(az));
}
`;
const UV_OF_DIR = /* glsl */`
#ifndef VR_SKYUV
#define VR_SKYUV
vec2 skyUv(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0)), az = atan(d.x, -d.z);
  if (az < 0.0) az += 6.28318530718;
  return vec2(az / 6.28318530718, sign(el) * sqrt(abs(el) / 1.5707963) * 0.5 + 0.5);
}
#endif
`;

const VIEW_FRAG = ATMO_GLSL + READ + DIR_OF_UV + /* glsl */`
uniform vec3 uSunL, uMoonL, uGlow;
uniform float uAlt, uGain, uMoonK;
varying vec2 vUv;
void main() {
  vec3 rd = dirOfUv(vUv);
  float h0 = max(0.005, uAlt);
  vec3 ro = vec3(0.0, Rg + h0, 0.0);
  float tg = toGround(h0, rd.y), L = tg > 0.0 ? tg : toTop(h0, rd.y);
  float cs = dot(rd, uSunL), cm = dot(rd, uMoonL);
  float pRs = phaseR(cs), pMs = phaseM(cs, 0.8), pRm = phaseR(cm), pMm = phaseM(cm, 0.8);
  vec3 T = vec3(1.0), sum = vec3(0.0), sR, e;
  float t = 0.0, sM;
  for (int i = 0; i < 40; i++) {
    float t1 = L * pow(float(i + 1) / 40.0, 1.8), dt = t1 - t;
    vec3 p = ro + rd * (t + 0.4 * dt);
    float r = length(p), h = max(0.0, r - Rg), ms = dot(p, uSunL) / r, mm = dot(p, uMoonL) / r;
    medium(h, sR, sM, e);
    vec3 S = ((sR * pRs + sM * pMs) * trans(h, ms) + (sR + sM) * multi(h, ms)) * uGain;
    if (uMoonK > 0.0) S += ((sR * pRm + sM * pMm) * trans(h, mm) + (sR + sM) * multi(h, mm)) * uMoonK;
    vec3 st = exp(-e * dt);
    sum += T * S * (1.0 - st) / max(e, vec3(1e-7));
    T *= st;
    t = t1;
  }
  // fond du ciel nocturne : lueur de la haute atmosphère et lumière des étoiles, plus claire vers l'horizon
  sum += uGlow * (1.0 + 1.2 * exp(-max(rd.y, 0.0) * 5.0)) * smoothstep(-0.15, 0.02, rd.y);
  gl_FragColor = vec4(sum, 1.0);
}
`;

const HAZE_FRAG = DIR_OF_UV + /* glsl */`
uniform sampler2D uSkyView;
uniform vec3 uVeil;
uniform float uVeilK;
varying vec2 vUv;
void main() {
  vec3 d = dirOfUv(vUv);
  gl_FragColor = vec4(mix(texture2D(uSkyView, vUv).rgb, uVeil * (0.8 + 0.35 * max(d.y, 0.0)), uVeilK), 1.0);
}
`;

/** Lecture de la table du ciel : direction → luminance du lointain (sans le facteur d'éclairement du soleil), gris neutre sous les nuages. */
export const SKY_LOOKUP = UV_OF_DIR + /* glsl */`
#ifndef VR_SKY
#define VR_SKY
uniform sampler2D uSkyLut;
vec3 skyLut(vec3 d) { return textureLod(uSkyLut, skyUv(d), 0.0).rgb; }
#endif
`;

/** Ciel dégagé, sans le voile des nuages (dôme et éclairage des nuages). */
export const SKY_VIEW = UV_OF_DIR + /* glsl */`
#ifndef VR_SKYVIEW
#define VR_SKYVIEW
uniform sampler2D uSkyView;
vec3 skyView(vec3 d) { return textureLod(uSkyView, skyUv(d), 0.0).rgb; }
#endif
`;

const VW = 192, VH = 128;

export class SkyLuts {
  constructor(engine) {
    this.engine = engine;
    const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.rtTrans = engine.target(256, 64);
    this.rtMulti = engine.target(32, 32);
    this.rtView = engine.target(VW, VH, rep);
    this.rtHaze = engine.target(VW, VH, rep);
    const uMie = this.uMie = { value: 1 }, tTrans = { value: this.rtTrans.texture };
    this.trans = engine.pass(TRANS_FRAG, { uMie });
    this.multi = engine.pass(MULTI_FRAG, { uMie, tTrans });
    this.view = engine.pass(VIEW_FRAG, {
      uMie, tTrans, tMulti: { value: this.rtMulti.texture }, uSunL: { value: new THREE.Vector3(0, 1, 0) }, uMoonL: { value: new THREE.Vector3(0, -1, 0) },
      uGlow: { value: new THREE.Color(0, 0, 0) }, uAlt: { value: 0.3 }, uGain: { value: 1 }, uMoonK: { value: 0 },
    });
    this.haze = engine.pass(HAZE_FRAG, { uSkyView: { value: this.rtView.texture }, uVeil: { value: new THREE.Color(0, 0, 0) }, uVeilK: { value: 0 } });
    this._mie = -1;
  }

  /** Recalcule les tables : mie (brume), sun et moon (directions), gain, moonK (éclairement de la lune / soleil), glow, veil et veilK (voile). */
  render(p) {
    const E = this.engine, V = this.view.uniforms, H = this.haze.uniforms;
    if (Math.abs(p.mie - this._mie) > 0.02) {
      this._mie = this.uMie.value = p.mie;
      E.draw(this.trans, this.rtTrans);
      E.draw(this.multi, this.rtMulti);
    }
    V.uSunL.value.copy(p.sun); V.uMoonL.value.copy(p.moon); V.uAlt.value = p.alt; V.uGain.value = p.gain; V.uMoonK.value = p.moonK; V.uGlow.value.copy(p.glow);
    H.uVeil.value.copy(p.veil); H.uVeilK.value = p.veilK;
    E.draw(this.view, this.rtView);
    E.draw(this.haze, this.rtHaze);
  }

  dispose() {
    for (const t of [this.rtTrans, this.rtMulti, this.rtView, this.rtHaze]) t.dispose();
    for (const m of [this.trans, this.multi, this.view, this.haze]) m.dispose();
  }
}
