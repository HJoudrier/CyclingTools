/* Virtual Ride 3D Réaliste — nuages volumétriques :
   - au chargement, la carte graphique calcule un bruit 3D de Perlin-Worley (forme), un bruit 3D de Worley fin (érosion des bords) et
     une carte 2D périodique (où il y a des nuages, leur hauteur, les filaments des cirrus) ;
   - la densité (cloudDens) dépend du temps qu'il fait : cumulus de beau temps, stratus, nimbostratus, cumulonimbus d'orage ;
   - une carte d'ombre au sol est l'intégrale de cette même densité vers le soleil : elle suit le vent avec les nuages ;
   - l'image des nuages est un panorama du ciel, calculé par lancer de rayons, une tranche par image, avec accumulation d'un tour à
     l'autre (l'historique est décalé avec le vent) : le coût par image est fixe et petit, et la carte d'environnement les voit aussi.
     Lumière : Beer-Powder, double Henyey-Greenstein, diffusion multiple approchée, lumière du ciel et du sol, perspective aérienne ;
     sous les trouées, l'air est plus clair que sous les nuages (rayons crépusculaires).
   Les nuages sont en mètres, dans le repère du monde décalé par le vent (uCloudOff). */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { NOISE } from './glsl.js';
import { SKY_VIEW } from './sky-lut.js';
import { tier } from './quality.js';

/** Réglages par qualité : taille du bruit 3D, du panorama, nombre de tranches (images pour un tour), pas du lancer de rayons. */
const SETTINGS = [
  { noise: 64, w: 1024, h: 320, slices: 16, steps: 28, light: 4, shadow: 192 },
  { noise: 96, w: 2048, h: 640, slices: 16, steps: 48, light: 5, shadow: 256 },
  { noise: 128, w: 3072, h: 896, slices: 16, steps: 72, light: 6, shadow: 384 },
];
const LIGHT = [
  { noise: 48, w: 1024, h: 288, slices: 24, steps: 24, light: 3, shadow: 128, every: 6 },
  { noise: 64, w: 1024, h: 320, slices: 24, steps: 28, light: 4, shadow: 192 },
];
const WEATHER_TILE = 28000, SHAPE_TILE = 5600, DETAIL_TILE = 800, SHADOW_SIZE = 16000;

/** Ombre des nuages au sol, d'après leur densité : cloudDensity(xz) = opacité (0–1) de la couche, vue du soleil, au-dessus d'un point de la
 *  base des nuages (altitude uCloudAlt). */
export const CLOUDS_GLSL = NOISE + /* glsl */`
#ifndef VR_CLOUDS
#define VR_CLOUDS
uniform float uCloudCover;   // 0 : ciel bleu, 1 : couvert
uniform vec2 uCloudOff;      // déplacement par le vent (m)
uniform float uCloudAlt;     // altitude de la base (m)
uniform sampler2D tCloudSh;  // transmittance vers le soleil
uniform vec4 uCloudMap;      // centre de cette carte (repère des nuages), 1 / taille, plancher de l'ombre (lumière du ciel)
float cloudDensity(vec2 xz) {
  vec2 q = (xz + uCloudOff - uCloudMap.xy) * uCloudMap.z;
  #ifdef VR_LITE
  if (max(abs(q.x), abs(q.y)) < 0.42) return 1.0 - textureLod(tCloudSh, q + 0.5, 0.0).r;
  #endif
  float mean = textureLod(tCloudSh, vec2(0.5), 9.0).r;
  return 1.0 - mix(textureLod(tCloudSh, q + 0.5, 0.0).r, mean, smoothstep(0.42, 0.5, max(abs(q.x), abs(q.y))));
}
#endif
`;

const NOISE3 = NOISE + /* glsl */`
vec3 h33p(vec3 i, float P, float s) {
  vec3 p3 = fract((mod(i, P) + s * 19.7) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float worley3(vec3 u, float P, float s) {
  vec3 p = u * P, i = floor(p), f = p - i;
  float m = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + h33p(i + g, P, s) - f;
    m = min(m, dot(r, r));
  }
  return 1.0 - sqrt(min(m, 1.0));
}
float perlin3(vec3 u, float P, float s) {
  vec3 p = u * P, i = floor(p), f = p - i, w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[8];
  for (int k = 0; k < 8; k++) { vec3 g = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)); v[k] = dot(h33p(i + g, P, s) * 2.0 - 1.0, f - g); }
  return mix(mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y), mix(mix(v[4], v[5], w.x), mix(v[6], v[7], w.x), w.y), w.z);
}
float wfbm(vec3 u, float P, float s) { return 0.625 * worley3(u, P, s) + 0.25 * worley3(u, P * 2.0, s + 1.0) + 0.125 * worley3(u, P * 4.0, s + 2.0); }
float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
`;
const SHAPE_FRAG = NOISE3 + /* glsl */`
uniform float uZ;
varying vec2 vUv;
void main() {
  vec3 u = vec3(vUv, uZ);
  float p = 0.0, a = 0.55, P = 5.0;
  for (int k = 0; k < 4; k++) { p += a * perlin3(u, P, 3.0 + float(k)); P *= 2.0; a *= 0.5; }
  p = clamp(0.5 + 0.75 * p, 0.0, 1.0);
  float w = wfbm(u, 6.0, 11.0);
  // Perlin dilaté par Worley : des masses reliées entre elles, aux contours en choux-fleurs
  float pw = remap(p, 0.0, 1.0, w * 0.9, 1.0);
  gl_FragColor = vec4(clamp(remap(pw, 0.35, 0.95, 0.0, 1.0), 0.0, 1.0), w, 0.0, 1.0);
}
`;
const DETAIL_FRAG = NOISE3 + /* glsl */`
uniform float uZ;
varying vec2 vUv;
void main() { gl_FragColor = vec4(wfbm(vec3(vUv, uZ), 3.0, 41.0), 0.0, 0.0, 1.0); }
`;
// carte du temps : r présence, g hauteur, b filaments des cirrus, a cirrus en nappes
const WMAP_FRAG = NOISE3 + /* glsl */`
varying vec2 vUv;
float pf(vec2 u, float P, float s, int o) { float v = 0.0, a = 0.5; for (int k = 0; k < 7; k++) { if (k >= o) break; v += a * perlin3(vec3(u, 0.37), P, s + float(k)); P *= 2.0; a *= 0.5; } return v; }
void main() {
  float big = pf(vUv, 3.0, 1.0, 5);
  float cells = worley3(vec3(vUv, 0.21), 14.0, 5.0) * 0.6 + worley3(vec3(vUv, 0.63), 29.0, 6.0) * 0.4;
  float r = smoothstep(-0.05, 1.05, 0.5 + 1.15 * big + 0.75 * (cells - 0.45));
  float g = clamp(0.5 + 1.3 * pf(vUv, 6.0, 21.0, 3), 0.0, 1.0);
  // cirrus : bruit très étiré, tordu par un écoulement lent
  vec2 w = vec2(pf(vUv, 3.0, 31.0, 3), pf(vUv, 3.0, 35.0, 3)) * 0.16;
  float s = 0.0, a = 0.5; vec2 u = vUv + w;
  for (int k = 0; k < 5; k++) { float f = exp2(float(k)); s += a * perlin3(vec3(u * vec2(1.0, 3.0), 0.5), 4.0 * f, 45.0 + float(k)); a *= 0.55; }
  float b = clamp(0.5 + 1.1 * s, 0.0, 1.0), c = clamp(0.5 + 1.4 * pf(vUv + w * 0.5, 4.0, 61.0, 5), 0.0, 1.0);
  gl_FragColor = vec4(r, g, b, c);
}
`;

/** Densité des nuages (extinction, 1/m) au point q (repère des nuages, m), h : hauteur dans la couche (0 à 1). */
const DENSITY = /* glsl */`
uniform highp sampler3D tShape, tDetail;
uniform sampler2D tWeather;
uniform vec4 uCl;            // extinction (1/m), épaisseur (m), type (0 stratus, 0,5 cumulus, 1 cumulonimbus), couvert (0–1)
uniform float uCloudCover, uCloudAlt, uCirrus;
const float RE = 6.36e6;
float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
vec2 cloudMap(vec2 q) {      // présence, hauteur du sommet
  vec4 w = textureLod(tWeather, q / ${WEATHER_TILE}.0, 0.0);
  float t = 1.0 - uCloudCover, cov = smoothstep(t - 0.1, t + 0.28, w.r) * 0.88;
  cov = max(cov, uCl.w);
  return vec2(cov, mix(mix(0.4, 1.0, w.g), 1.0, uCl.z * uCl.z * 0.7) * (0.45 + 0.55 * cov));
}
float cloudShape(vec3 q, float h, vec2 m) {
  float flat0 = smoothstep(0.0, 0.07, h), top = 1.0 - smoothstep(m.y * 0.45, m.y, h);
  // sommets du cumulonimbus étalés en enclume
  float cov = pow(m.x, mix(1.0, 0.45, smoothstep(0.6, 0.85, h) * smoothstep(0.6, 1.0, uCl.z)));
  float n = textureLod(tShape, q / ${SHAPE_TILE}.0, 0.0).r;
  float d = remap(n * flat0 * top, 1.0 - cov, 1.0, 0.0, 1.0);
  d = max(d, (uCl.w - 0.75) * 1.6 * flat0 * top * (0.35 + 0.65 * n));
  return clamp(d, 0.0, 1.0) * cov;
}
float cloudDens(vec3 q, float h, vec2 m) {
  float d = cloudShape(q, h, m);
  if (d <= 0.0) return 0.0;
  float e = textureLod(tDetail, (q + vec3(0.0, 0.0, 60.0 * h)) / ${DETAIL_TILE}.0, 0.0).r;
  e = mix(e, textureLod(tDetail, q.zxy / ${DETAIL_TILE / 3.2}.0, 0.0).r, 0.32);
  e = mix(1.0 - e, e, clamp(h * 6.0, 0.0, 1.0));   // filaments à la base, bourgeons au sommet
  float body = mix(smoothstep(0.15, 0.55, d), 1.0, uCl.w);     // ciel ouvert : une miette isolée n'est qu'un voile, pas une goutte blanche
  return body * clamp(remap(d, (1.0 - e) * 0.72 * (1.0 - 0.6 * uCl.w), 1.0, 0.0, 1.0) * 1.7, 0.0, 1.0) * uCl.x * (0.55 + 0.9 * h);
}
// distance d'un rayon d'élévation dy jusqu'à une couche située h mètres plus haut, sur la Terre ronde
float shell(float h, float dy) { return 2.0 * h / (dy + sqrt(dy * dy + 2.0 * h / RE)); }
`;

const SHADOW_FRAG = DENSITY + /* glsl */`
uniform vec2 uCenter; uniform vec3 uCloudSun;
varying vec2 vUv;
void main() {
  vec2 q0 = uCenter + (vUv - 0.5) * ${SHADOW_SIZE}.0;
  float dy = max(uCloudSun.y, 0.12), ds = uCl.y / 14.0 / dy, tau = 0.0;
  for (int i = 0; i < 14; i++) {
    float h = (float(i) + 0.5) / 14.0;
    vec2 q = q0 + uCloudSun.xz * (h * uCl.y / dy);
    vec2 m = cloudMap(q);
    if (m.x > 0.0) tau += cloudShape(vec3(q.x, h * uCl.y, q.y), h, m) * uCl.x * ds;
  }
  float cir = textureLod(tWeather, q0 / 56000.0, 0.0).b;
  gl_FragColor = vec4(exp(-tau * 0.8) * (1.0 - 0.12 * uCirrus * cir), 0.0, 0.0, 1.0);
}
`;

/** Style animé : la même carte d'ombre, dessinée à plat. Des taches aux bords francs, tirées de la seule carte du temps : une lecture ou deux par
 *  point au lieu de quatorze tranches de nuage en volume, et aucun bruit 3D à calculer au chargement. */
const SHADOW_ANIME = /* glsl */`
uniform sampler2D tWeather;
uniform vec4 uCl; uniform float uCloudCover;
uniform vec2 uCenter; uniform vec3 uCloudSun;
varying vec2 vUv;
void main() {
  vec2 q = uCenter + (vUv - 0.5) * ${SHADOW_SIZE}.0 + uCloudSun.xz * (0.4 * uCl.y / max(uCloudSun.y, 0.12));
  float t = 1.0 - uCloudCover, big = textureLod(tWeather, q / ${WEATHER_TILE}.0, 0.0).r, puff = textureLod(tWeather, q / ${WEATHER_TILE / 5}.0 + 0.37, 0.0).r;
  float d = max(smoothstep(0.02, 0.10, big + 0.34 * (puff - 0.5) - t - 0.045), uCl.w);
  gl_FragColor = vec4(1.0 - 0.92 * d, 0.0, 0.0, 1.0);
}
`;

/** Panorama du ciel : u = azimut, v = racine de l'élévation (depuis −1°). */
const PANO_MAP = /* glsl */`
#ifndef VR_PANOMAP
#define VR_PANOMAP
const float PE0 = 0.0174533, PE1 = 1.5882496;
vec2 panoUv(vec3 d) {
  float az = atan(d.x, -d.z);
  if (az < 0.0) az += 6.28318530718;
  return vec2(az / 6.28318530718, sqrt(max(0.0, asin(clamp(d.y, -1.0, 1.0)) + PE0) / PE1));
}
#endif
`;
export const SKY_PANO = PANO_MAP + /* glsl */`
#ifndef VR_PANO
#define VR_PANO
uniform sampler2D tPanoA, tPanoB;
uniform float uPanoK;
// nuages vus dans la direction d : luminance déjà multipliée par l'opacité (a)
vec4 skyPano(vec3 d) { vec2 p = panoUv(d); return mix(textureLod(tPanoA, p, 0.0), textureLod(tPanoB, p, 0.0), uPanoK); }
#endif
`;

const MARCH_FRAG = SKY_VIEW + PANO_MAP + DENSITY + /* glsl */`
uniform sampler2D tHist, tCloudSh;
uniform vec4 uCloudMap;
uniform vec3 uEye, uEyeP, uCloudSun, uCloudSunE, uAlb, uVeilP;
uniform vec2 uOff, uOffP;
uniform float uSunE, uHist, uSeed, uAltP, uMieA;
varying vec2 vUv;
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.5663706 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main() {
  float az = vUv.x * 6.28318530718, el = vUv.y * vUv.y * PE1 - PE0;
  vec3 d = vec3(cos(el) * sin(az), sin(el), -cos(el) * cos(az));
  float H = uCloudAlt - uEye.y;
  float t0 = shell(H, d.y), t1 = min(shell(H + uCl.y, d.y), t0 + 16000.0);
  float cs = dot(d, uCloudSun);
  vec3 zen = skyView(vec3(0.0, 1.0, 0.0)) * uSunE, low = skyView(normalize(vec3(-uCloudSun.x, 0.12, -uCloudSun.z))) * uSunE;
  vec3 amb = mix(zen * 0.55 + low * 0.45, uVeilP * 1.1, uCl.w), ground = mix(uAlb, vec3(0.16), uCl.w) * (amb * 2.2 + uCloudSunE * max(uCloudSun.y, 0.0)) * 0.3183;
  // deux lobes vers l'avant (bords argentés) et un vers l'arrière
  float ph = mix(hg(cs, 0.8), hg(cs, -0.25), 0.45), ph2 = mix(hg(cs, 0.35), hg(cs, -0.12), 0.45);
  float T = 1.0, tm = 0.0, wm = 0.0;
  vec3 L = vec3(0.0);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uSeed, vec2(0.06711056, 0.00583715))));
  if (t0 < 60000.0 && uCloudCover > 0.01) {
    float ds = (t1 - t0) / float(STEPS), t = t0 + jit * ds;
    for (int i = 0; i < STEPS; i++) {
      float hh = t * d.y + t * t / (2.0 * RE) - H, h = hh / uCl.y;
      vec2 q = uEye.xz + d.xz * t + uOff;
      vec2 m = cloudMap(q);
      float s = m.x > 0.0 ? cloudDens(vec3(q.x, hh, q.y), h, m) : 0.0;
      if (s > 1e-5) {
        // profondeur optique vers le soleil : pas croissants
        float tau = 0.0, l0 = 0.0, st = 60.0;
        for (int j = 0; j < LIGHT; j++) {
          float l = l0 + st * 0.5; vec3 p = vec3(q.x, hh, q.y) + uCloudSun * l; float hl = p.y / uCl.y;
          if (hl > 1.0 || hl < -0.3) break;
          vec2 ml = cloudMap(p.xz);
          if (ml.x > 0.0) tau += cloudShape(p, clamp(hl, 0.01, 1.0), ml) * uCl.x * 0.8 * st;
          l0 += st; st *= 2.1;
        }
        float powder = mix(1.0 - 0.75 * exp(-s * 90.0 - tau * 0.6), 1.0, smoothstep(-0.2, 0.7, cs));
        float beam = ph * exp(-tau) + ph2 * 0.55 * exp(-tau * 0.28) + 0.075 / (1.0 + 0.16 * tau);
        vec3 S = uCloudSunE * beam * powder * 2.1;
        S += mix(ground, amb, 0.25 + 0.75 * h) * (0.35 + 0.65 * exp(-s * (1.0 - h) * 40.0)) * mix(1.0, 0.45, uCl.w);
        // couche continue : claire où elle est mince, sombre sous les masses
        S *= mix(1.0, mix(0.45, 1.5, smoothstep(0.75, 0.3, m.y)), uCl.w);
        float dT = exp(-s * ds);
        L += T * S * (1.0 - dT);
        wm += T * (1.0 - dT); tm += T * (1.0 - dT) * t;
        T *= dT;
        if (T < 0.01) { T = 0.0; break; }
      }
      t += ds;
    }
  }
  L = mix(L, dot(L, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.97, 1.0, 1.04) * 0.72, uCl.w);
  float a = 1.0 - T, dist = wm > 0.0 ? tm / wm : t0;
  // perspective aérienne : les nuages lointains prennent la couleur du ciel
  vec3 sky = mix(skyView(vec3(d.x, max(d.y, 0.004), d.z)) * uSunE, uVeilP, uCl.w);
  vec3 ap = exp(-dist * (vec3(3.6, 8.4, 20.5) * 1e-6 + uMieA));
  L = L * ap + sky * (1.0 - ap) * a;
  float far = 1.0 - smoothstep(30000.0, 60000.0, dist);
  L *= far; a *= far;
  // cirrus, vers 9 000 m, derrière les autres
  if (uCirrus > 0.01) {
    float tc = shell(9000.0 - min(uEye.y, 5000.0), d.y);
    vec2 q = (uEye.xz + d.xz * tc + uOff * 0.6) / 56000.0;
    vec4 w = textureLod(tWeather, q, 0.0), w2 = textureLod(tWeather, q * 3.7 + 0.31, 0.0);
    float dens = smoothstep(0.42, 0.95, w.b * 0.55 + w2.b * 0.35 + w2.a * 0.25 + (w.a - 0.5) * 0.5) * smoothstep(0.42, 0.8, w.a) * uCirrus;
    float ac = 1.0 - exp(-dens * 0.9 * min(3.0, 1.0 / max(d.y, 0.2)));
    vec3 lc = uCloudSunE * (hg(cs, 0.75) * 0.5 + 0.085) + amb * 0.6;
    vec3 apc = exp(-tc * (vec3(2.2, 5.0, 12.0) * 1e-6 + uMieA * 0.35));
    ac *= 1.0 - smoothstep(50000.0, 110000.0, tc);
    L += (1.0 - a) * ac * (lc * apc + sky * (1.0 - apc)); a = 1.0 - (1.0 - a) * (1.0 - ac);
  }
  // rayons crépusculaires : l'air à l'ombre des nuages diffuse moins la lumière du soleil
  if (uCloudSun.y > 0.05 && uCloudCover > 0.05) {
    float v = 0.0, w = 0.0, tb = min(t0, 24000.0);
    for (int i = 0; i < 10; i++) {
      float t = tb * (float(i) + jit) / 10.0, y = t * d.y;
      vec2 p = uEye.xz + d.xz * t + uOff + uCloudSun.xz * (max(H - y, 0.0) / max(uCloudSun.y, 0.12)), q = (p - uCloudMap.xy) * uCloudMap.z;
      float k = exp(-y / 1500.0 - t * uMieA);
      v += k * mix(textureLod(tCloudSh, q + 0.5, 0.0).r, 0.6, smoothstep(0.42, 0.5, max(abs(q.x), abs(q.y)))); w += k;
    }
    float dark = (1.0 - v / w) * (0.10 + 0.5 * pow(max(cs, 0.0), 5.0)) * (1.0 - exp(-tb * uMieA * 1.6)) * (1.0 - uCl.w);
    a = 1.0 - (1.0 - a) * (1.0 - dark);
  }
  vec4 c = vec4(L, a);
  // historique du tour précédent, décalé avec les nuages
  if (uHist > 0.0) {
    vec2 p = uEye.xz + d.xz * dist + uOff - uOffP - uEyeP.xz;
    vec3 dp = normalize(vec3(p.x, dist * d.y + uEye.y - uEyeP.y + uAltP - uCloudAlt, p.y));
    c = mix(c, textureLod(tHist, panoUv(dp), 0.0), uHist);
  }
  gl_FragColor = c;
}
`;

export class Clouds {
  /** u : uniformes partagés de l'atmosphère, complétés ici (panorama, carte d'ombre). */
  constructor(engine, u, uSkyView) {
    this.engine = engine; this.u = u;
    const S = this.S = tier(engine.Q, SETTINGS, LIGHT, null, { nuages: ['noise', 'w', 'h', 'steps', 'light', 'shadow'] });
    // bruits, calculés une fois
    this.shape = ANIME ? { texture: null, dispose() {} } : this._bake3(SHAPE_FRAG, S.noise);
    this.detail = ANIME ? { texture: null, dispose() {} } : this._bake3(DETAIL_FRAG, 32);
    const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
    this.weather = engine.target(512, 512, Object.assign({ type: THREE.UnsignedByteType }, rep));
    const wm = engine.pass(WMAP_FRAG, {});
    engine.draw(wm, this.weather); wm.dispose();
    this.density = {
      tShape: { value: this.shape.texture }, tDetail: { value: this.detail.texture }, tWeather: { value: this.weather.texture },
      uCl: { value: new THREE.Vector4(0.03, 1000, 0.5, 0) }, uCirrus: { value: 0 }, uCloudCover: u.uCloudCover, uCloudAlt: u.uCloudAlt,
      uCloudSun: { value: new THREE.Vector3(0, 1, 0) },
    };
    this.rtShadow = engine.target(S.shadow, S.shadow, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.shadowMat = engine.pass(ANIME ? SHADOW_ANIME : SHADOW_FRAG, Object.assign({ uCenter: { value: new THREE.Vector2() } }, this.density));
    u.tCloudSh.value = this.rtShadow.texture;
    this.rt = [0, 1, 2].map(() => engine.target(S.w, S.h, { wrapS: THREE.RepeatWrapping }));
    const V3 = () => ({ value: new THREE.Vector3() }), V2 = () => ({ value: new THREE.Vector2() });
    this.march = engine.pass(MARCH_FRAG, Object.assign({
      uSkyView, uSunE: u.uSunE, tHist: { value: null }, tCloudSh: u.tCloudSh, uCloudMap: u.uCloudMap, uEye: V3(), uEyeP: V3(), uCloudSunE: { value: new THREE.Color() },
      uAlb: { value: new THREE.Color(0.2, 0.19, 0.13) }, uVeilP: { value: new THREE.Color() }, uOff: V2(), uOffP: V2(), uHist: { value: 0 }, uSeed: { value: 0 }, uAltP: { value: 0 }, uMieA: { value: 1e-5 },
    }, this.density), { defines: { STEPS: S.steps, LIGHT: S.light } });
    if (ANIME) engine.passMats.delete(this.march);      // le style animé peint son ciel (js/anime-sky.js) : ce programme n'y sert jamais
    this.slice = -1;       // tranche suivante du tour en cours (−1 : tout refaire)
    this.cycle = 0;
    this.rush = 0;         // tours pressés restant à faire après un saut d'heure ou de temps (4 tranches par image au lieu d'une)
    this._shKey = new THREE.Vector4(1e9, 0, 0, 0);
    this._shSun = new THREE.Vector3();
  }

  _bake3(frag, n) {
    const E = this.engine, r = E.renderer, w = THREE.RepeatWrapping;
    const rt = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: w, wrapT: w });
    rt.texture.wrapR = w;
    const m = E.pass(frag, { uZ: { value: 0 } }), auto = r.autoClear;
    r.autoClear = false;
    E._fsMesh.material = m;
    for (let k = 0; k < n; k++) { m.uniforms.uZ.value = (k + 0.5) / n; r.setRenderTarget(rt, k); r.render(E._fsScene, E.fsCam); }
    r.autoClear = auto;
    r.setRenderTarget(null);
    m.dispose();
    return rt;
  }

  /** Carte d'ombre : refaite quand la caméra s'éloigne de son centre, que le soleil ou le temps change ; le vent ne fait que la décaler. */
  _shadow(eye, force) {
    const u = this.u, D = this.density, M = u.uCloudMap.value, L = D.uCloudSun.value;
    // centre : là où le rayon du soleil qui touche la caméra traverse la base des nuages
    const k = (u.uCloudAlt.value - eye.y) / Math.max(L.y, 0.12);
    const cx = eye.x + L.x * k + u.uCloudOff.value.x, cz = eye.z + L.z * k + u.uCloudOff.value.y;
    const key = this._shKey, c = D.uCl.value;
    const wx = u.uCloudCover.value * 40 + c.y / 100 + c.x * 1000 + c.w * 20 + c.z * 10;
    if (!force && Math.hypot(cx - M.x, cz - M.y) < 900 && Math.abs(wx - key.x) < 0.4 && this._shSun.distanceToSquared(L) < 1e-5) return;
    key.x = wx; this._shSun.copy(L);
    M.x = cx; M.y = cz; M.z = 1 / SHADOW_SIZE;
    this.shadowMat.uniforms.uCenter.value.set(cx, cz);
    this.engine.draw(this.shadowMat, this.rtShadow);
  }

  /**
   * Avance le panorama d'une tranche. eye : position de la caméra. jump : l'heure ou le temps a sauté ; tout est refait, d'un coup sur un
   * changement de plan, sinon étalé sur 8 images (l'ancien ciel reste affiché jusqu'au bout du premier tour). Rend true quand un ciel neuf
   * vient d'être terminé après un saut.
   */
  render(eye, jump) {
    const E = this.engine, S = this.S, U = this.march.uniforms, u = this.u, D = this.density, full = this.slice < 0 || (jump && E.cut);
    this._shadow(eye, full || jump);
    if (ANIME) { this.slice = 0; return full; }      // ciel peint : seule l'ombre des nuages sert (js/anime-sky.js)
    if (full) this.rush = 0; else if (jump) { this.rush = 2; this.slice = 0; }
    let fresh = full;
    // paliers légers : une tranche toutes les `every` images
    const n = full ? 2 : this.rush ? 4 : S.every && E.frame % S.every !== 1 ? 0 : 1;   // d'un coup : un second tour, le bruit du premier s'atténue
    for (let k = 0; k < n; k++) {
      if (full || this.slice === 0) {
        // un tour garde les mêmes réglages du début à la fin : pas de couture entre les tranches
        U.uEyeP.value.copy(U.uEye.value); U.uOffP.value.copy(U.uOff.value); U.uAltP.value = this._alt || 0;
        U.uEye.value.copy(eye); U.uOff.value.copy(u.uCloudOff.value);
        this._alt = u.uCloudAlt.value;
        U.uHist.value = full ? (k ? 0.5 : 0) : this.rush ? 1 - this.rush / 2 : 0.62;
        U.uSeed.value = this.cycle++ % 64;
        U.tHist.value = this.rt[1].texture;
      }
      const w = this.rt[2];
      const x0 = full ? 0 : Math.round(this.slice * S.w / S.slices), x1 = full ? S.w : Math.round((this.slice + 1) * S.w / S.slices);
      w.scissorTest = true;
      w.scissor.set(x0, 0, x1 - x0, S.h);
      E.draw(this.march, w);
      if (!full) this.slice++;
      if (full || this.slice >= S.slices) { this.rt.push(this.rt.shift()); this.slice = 0; if (this.rush && this.rush-- === 2) fresh = true; }   // [précédent, dernier, en cours]
    }
    u.tPanoA.value = this.rt[0].texture; u.tPanoB.value = this.rt[1].texture;
    u.uPanoK.value = full || this.rush ? 1 : this.slice / S.slices;
    return fresh && (full || this.rush === 1);
  }

  dispose() {
    for (const t of [this.shape, this.detail, this.weather, this.rtShadow, ...this.rt]) t.dispose();
    this.shadowMat.dispose(); this.march.dispose();
  }
}
