/* Virtual Ride 3D Réaliste — style « animé » (js/style.js) : le même monde, peint. Une palette remplace la lumière physique ; elle suit la
   hauteur du soleil et le temps qu'il fait (paletteFor), et chaque matière s'y réduit à deux ou trois tons francs :
     couleur = teinte × (ambiance froide + soleil chaud × [éclairé ou non]), puis une brume peinte, calculée aux sommets.
   La palette est donnée en couleurs d'écran ; animeExpose la divise par l'exposition de l'image, que la dernière passe remultiplie : les
   lampes, les phares et tout ce qui garde une lumière physique restent justes.
   Le sol et la route n'ont plus de textures : leurs plaques de couleur viennent de la carte des bruits (js/mat-lite.js), ce qui rend ce style
   plus rapide que le réaliste. Ciel : js/anime-sky.js ; coureurs : js/rider-facets.js. Moteur : le moteur léger, à toutes les qualités. */
import * as THREE from 'three';
import { tint, ton } from './tons.js';

/* ---- palette */

// une heure par ligne : hauteur du soleil (°), lumière, ambiance, brume, lueur du soleil, zénith, horizon, quatre tons de nuage, portée de la brume (m), contour lumineux à contre-jour
const HOURS = [
  { e: -13, sun: [0.13, 0.18, 0.30], amb: [0.075, 0.100, 0.185], haze: [0.035, 0.052, 0.105], glow: [0.055, 0.070, 0.125], top: [0.008, 0.015, 0.045], low: [0.036, 0.058, 0.125], cl: [[0.020, 0.030, 0.062], [0.034, 0.048, 0.092], [0.052, 0.068, 0.120], [0.078, 0.098, 0.160]], far: 2900, rim: [0.42, 0.60, 1.05] },
  { e: -5, sun: [0.16, 0.12, 0.13], amb: [0.200, 0.210, 0.335], haze: [0.215, 0.195, 0.330], glow: [0.72, 0.34, 0.26], top: [0.050, 0.075, 0.205], low: [0.46, 0.28, 0.32], cl: [[0.085, 0.090, 0.180], [0.19, 0.145, 0.25], [0.46, 0.25, 0.29], [0.82, 0.46, 0.36]], far: 2500, rim: [0.62, 0.62, 0.95] },
  { e: 1, sun: [1.02, 0.52, 0.25], amb: [0.365, 0.355, 0.480], haze: [0.52, 0.43, 0.49], glow: [1.0, 0.58, 0.32], top: [0.150, 0.240, 0.480], low: [0.82, 0.57, 0.43], cl: [[0.27, 0.27, 0.42], [0.50, 0.39, 0.48], [0.90, 0.56, 0.45], [1.0, 0.80, 0.58]], far: 2350, rim: [1.22, 0.74, 0.36] },
  { e: 13, sun: [1.21, 0.97, 0.60], amb: [0.336, 0.403, 0.554], haze: [0.40, 0.58, 0.76], glow: [1.0, 0.86, 0.60], top: [0.235, 0.405, 0.690], low: [0.60, 0.74, 0.79], cl: [[0.33, 0.41, 0.56], [0.60, 0.58, 0.66], [0.86, 0.72, 0.66], [1.0, 0.92, 0.82]], far: 2470, rim: [1.24, 1.02, 0.66] },
  { e: 42, sun: [1.22, 1.08, 0.80], amb: [0.345, 0.430, 0.575], haze: [0.42, 0.62, 0.80], glow: [1.0, 0.94, 0.78], top: [0.170, 0.375, 0.735], low: [0.55, 0.755, 0.86], cl: [[0.38, 0.48, 0.64], [0.64, 0.67, 0.77], [0.90, 0.85, 0.82], [1.0, 0.97, 0.91]], far: 2650, rim: [1.12, 1.08, 0.96] },
];
// ciels fermés, en plein jour
const GREY = { sun: [0.20, 0.18, 0.165], amb: [0.545, 0.610, 0.700], haze: [0.470, 0.540, 0.615], glow: [0.60, 0.585, 0.58], top: [0.40, 0.45, 0.54], low: [0.56, 0.61, 0.66], cl: [[0.310, 0.360, 0.450], [0.400, 0.455, 0.540], [0.490, 0.545, 0.620], [0.610, 0.650, 0.705]], gap: [0.84, 0.78, 0.72], far: 1900, rim: [0.14, 0.15, 0.16] };
const RAIN = { sun: [0.13, 0.115, 0.115], amb: [0.440, 0.530, 0.660], haze: [0.270, 0.330, 0.430], glow: [0.50, 0.38, 0.37], top: [0.20, 0.23, 0.31], low: [0.29, 0.31, 0.39], cl: [[0.110, 0.130, 0.190], [0.165, 0.190, 0.262], [0.235, 0.262, 0.345], [0.330, 0.360, 0.440]], gap: [0.72, 0.52, 0.47], far: 1550, rim: [0.05, 0.06, 0.08] };
const STORM = { sun: [0.15, 0.125, 0.125], amb: [0.370, 0.462, 0.590], haze: [0.150, 0.195, 0.290], glow: [0.42, 0.24, 0.23], top: [0.090, 0.100, 0.155], low: [0.150, 0.140, 0.200], cl: [[0.036, 0.042, 0.072], [0.062, 0.070, 0.112], [0.105, 0.120, 0.175], [0.145, 0.160, 0.225]], gap: [0.74, 0.46, 0.37], far: 1530, rim: [0.04, 0.05, 0.07] };
const SNOW = { sun: [0.20, 0.19, 0.18], amb: [0.600, 0.665, 0.770], haze: [0.620, 0.675, 0.755], glow: [0.70, 0.70, 0.71], top: [0.50, 0.555, 0.64], low: [0.66, 0.71, 0.77], cl: [[0.430, 0.480, 0.565], [0.505, 0.555, 0.635], [0.580, 0.625, 0.695], [0.680, 0.715, 0.765]], gap: [0.82, 0.80, 0.78], far: 900, rim: [0.16, 0.17, 0.19] };

const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : a + (b - a) * t);
const blend = (A, B, t) => { if (t <= 0) return A; const o = {}; for (const k in A) o[k] = k in B ? lerp(A[k], B[k], t) : A[k]; return o; };

/**
 * Palette du moment. s : { el (hauteur du soleil, °), over (couche continue, 0–1), storm (0–1), snow (il neige, 0–1), moon (clarté de la
 * lune, 0–1), mist (brume du matin, 0–1), flash (éclair, 0–1) }. Rend { sun, rim, amb, haze, glow, top, low, cl, gap, k (1/m), night }.
 */
export function paletteFor({ el = 40, over = 0, storm = 0, snow = 0, moon = 0, mist = 0, flash = 0 } = {}) {
  let i = 0; while (i < HOURS.length - 2 && el > HOURS[i + 1].e) i++;
  const A = HOURS[i], B = HOURS[i + 1];
  let p = Object.assign({ gap: [0.8, 0.6, 0.5] }, blend(A, B, Math.max(0, Math.min(1, (el - A.e) / (B.e - A.e)))));
  // à −1,7°, la lumière passe du soleil à la lune (js/atmosphere.js) : elle s'éteint d'abord, aucune ombre ne saute
  const night = 1 - ss(-12, -3, el), lit = el > -1.7 ? ss(-1.7, 2.5, el) : moon * ss(1.7, 5.5, -el);
  p.sun = p.sun.map((v) => v * lit); p.rim = p.rim.map((v) => v * lit);
  const shut = Math.max(over, storm * storm);
  if (shut > 0) {
    let g = blend(blend(GREY, RAIN, ss(0.2, 0.5, storm)), STORM, ss(0.5, 1, storm)); g = blend(g, SNOW, snow);
    // le soir et la nuit, la même couche s'éteint en bleuissant
    const day = 0.115 + 0.885 * ss(-9, 9, el), cool = [Math.pow(day, 1.12), Math.pow(day, 1.03), Math.pow(day, 0.88)], dim = (c) => c.map((v, k) => v * cool[k]);
    g = { sun: dim(g.sun), amb: dim(g.amb), haze: dim(g.haze), glow: dim(g.glow), top: dim(g.top), low: dim(g.low), cl: g.cl.map(dim), gap: dim(g.gap), far: g.far, rim: dim(g.rim) };
    p = blend(p, g, shut);
  }
  const f = 1 + 2.4 * flash;
  return { sun: p.sun, rim: p.rim, amb: p.amb.map((v) => v * f), haze: p.haze.map((v) => v * (1 + 1.4 * flash)), glow: p.glow, top: p.top, low: p.low.map((v) => v * (1 + 1.2 * flash)), cl: p.cl.map((c) => c.map((v) => v * (1 + 1.6 * flash))), gap: p.gap, k: (1 + 0.7 * mist) / p.far, night: night * (1 - shut) };
}

const V3 = () => ({ value: new THREE.Vector3(1, 1, 1) });
/** Uniformes communs du style, en unités de la scène. Les matériaux lisent les six premiers (avec le brouillard, js/atmosphere.js), le ciel tous. */
export const animeU = { uAnSun: V3(), uAnAmb: V3(), uAnHaz: V3(), uAnGlow: V3(), uAnRim: V3(), uAnK: { value: 1 / 2500 } };
export const skyU = { uAnTop: V3(), uAnLow: V3(), uAnGap: V3(), uAnCl: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, uAnNight: { value: 0 }, uAnE: { value: 1 } };
/** Lu par l'image finale : saturation, avec celle de l'épreuve (js/tons.js). */
export const finalU = { uSatA: { value: 1.16 } };
let pal = paletteFor();

/** Prend la palette du moment (js/atmosphere.js, à chaque image). */
export function setPalette(s) { pal = tint(paletteFor(s)); pal.sky = s; finalU.uSatA.value = 1.16 * ton().sat; return pal; }
/** Ce que l'image finale en lit (js/post/peint.js) : le ciel du moment et la lueur du soleil ; null dans une salle. */
export const skyNow = () => (pal.sky ? Object.assign({ glow: pal.glow }, pal.sky) : null);

/** Palette toute faite (js/hall-atmosphere.js : une salle n'a ni soleil ni météo). */
export function usePalette(p) { pal = p; finalU.uSatA.value = 1.16; }

/** Range la palette dans les uniformes, divisée par l'exposition k de l'image. */
export function animeExpose(k) {
  const s = 1 / Math.max(k, 1e-6), put = (u, c) => u.value.set(c[0] * s, c[1] * s, c[2] * s);
  put(animeU.uAnSun, pal.sun); put(animeU.uAnAmb, pal.amb); put(animeU.uAnHaz, pal.haze); put(animeU.uAnGlow, pal.glow); put(animeU.uAnRim, pal.rim); animeU.uAnK.value = pal.k;
  put(skyU.uAnTop, pal.top); put(skyU.uAnLow, pal.low); put(skyU.uAnGap, pal.gap); pal.cl.forEach((c, i) => skyU.uAnCl.value[i].set(c[0] * s, c[1] * s, c[2] * s));
  skyU.uAnNight.value = pal.night; skyU.uAnE.value = s;
}

/* ---- éclairage */

/** Fonctions communes, à placer avant le brouillard ; bords des tons francs, mais assez larges pour ne pas scintiller. */
export const ANIME_GLSL = /* glsl */`
#ifndef VR_ANIME
#define VR_ANIME
uniform vec3 uAnSun, uAnAmb, uAnHaz, uAnGlow, uAnRim; uniform float uAnK;
float anStep(float x, float a) { return smoothstep(a - 0.025, a + 0.025, x); }
float anRamp(float x) { return smoothstep(0.065, 0.135, x); }
float anSh(float s) { return smoothstep(0.30, 0.70, s); }
// contour lumineux : N : normale lisse, nv : |N·V|, px : sa variation sur un pixel, m : taille d'un pixel (m), sh : ombre au point. Fort quand le
// soleil est derrière le sujet, presque nul quand il est dans le dos de la caméra ; du côté du soleil seulement. Sur une forme ronde, nv / 2 px est
// la distance (en pixels) au bord de la silhouette : le trait garde sa largeur, 2 cm (1,4 pixel au moins, au loin), sur un bras comme sur un dos.
// À l'ombre (d'un arbre, de la montagne), il en reste un tiers : le ciel clair derrière le sujet
float anRim(float nv, float px, float m, vec3 N, vec3 V, vec3 L, float sh) {
  float back = smoothstep(-0.35, 0.80, -dot(V, L)), w = max(0.020 / max(m, 1e-5), 1.4), d = 0.5 * nv / max(px, 1e-4);
  return (1.0 - smoothstep(0.65 * w, 1.25 * w, d)) * (1.0 - smoothstep(0.50, 0.65, nv)) * back * smoothstep(-0.30, 0.30, dot(N, L)) * mix(0.35, 1.0, anSh(sh));
}
vec3 anLit(vec3 alb, float nl, float sh, float ao) { return alb * (uAnAmb * ao + uAnSun * (anRamp(nl) * anSh(sh))); }
// prés : trois verts, les mêmes sur le terrain et au bord de la route ; na, nb : bruits du sol aux mailles de 61 et 7 m
vec3 anGrass(vec4 na, vec4 nb, float dist) {
  vec3 G = mix(vec3(0.082, 0.150, 0.030), vec3(0.160, 0.195, 0.036), anStep(na.r * 0.6 + na.g * 0.4, 0.5));
  G *= mix(0.86, 1.10, anStep(na.g * 0.55 + na.b * 0.45, 0.52));
  return mix(G, G * vec3(1.20, 1.14, 0.9), anStep(nb.g * 0.5 + na.b * 0.5, 0.60) * (1.0 - smoothstep(40.0, 160.0, dist)));
}
// feuillage : trois tons d'une même teinte ; t : clarté (0–1). Les verts se rapprochent ; fleurs, feuilles d'automne et neige gardent leur couleur
vec3 anLeaf(vec3 c, float t, float sh) {
  vec3 c0 = c; float lum = dot(c, vec3(0.3, 0.6, 0.1)), gr = smoothstep(0.95, 1.2, c.g / max(max(c.r, c.b), 1e-3)), own = smoothstep(0.20, 0.45, lum) * (1.0 - gr);
  c = clamp(c / max(lum, 0.01), 0.0, 2.2); c = mix(c, vec3(0.75, 1.16, 0.32), 0.55 * gr);
  float s = anSh(sh), k1 = smoothstep(0.37, 0.43, t), k2 = smoothstep(0.65, 0.71, t) * s;
  vec3 col = mix(c * vec3(0.040, 0.070, 0.095), c * vec3(0.115, 0.125, 0.10), k1); col = mix(col, c * vec3(0.27, 0.225, 0.12), k2);
  col = mix(col, c0 * mix(0.62, 0.95, k1), own);
  return col * (uAnAmb * 1.15 + uAnSun * mix(0.18, 0.95, k1 * s));
}
#endif
`;

/** Brume peinte (remplace celle de js/atmosphere.js) : elle prend la couleur du ciel, plus chaude vers le soleil, et reste dans les vallées. */
export const ANIME_FOG = /* glsl */`
bool fogAir(vec3 cam, vec3 wp, out vec3 T, out vec3 L) {
  vec3 ray = wp - cam; float dist = max(length(ray), 1e-3); vec3 rd = ray / dist;
  float hh = exp(-max(wp.y - uFogBase, 0.0) / 900.0), k = min(1.0 - exp(-max(dist - 40.0, 0.0) * uAnK * (0.55 + 0.75 * hh)), 0.93);
  float g = max(dot(rd, uLightDir), 0.0); g *= g; g *= g;
  T = vec3(1.0 - k); L = mix(uAnHaz, uAnGlow, 0.65 * g) * k; return true;
}
vec3 applyFog(vec3 c, vec3 cam, vec3 wp, vec2 suv) { vec3 T, L; return fogAir(cam, wp, T, L) ? c * T + L : c; }
`;

/** Lampes locales (js/lights.js, qui l'ajoute à ses fonctions) : lumière reçue au point P (repère de vue) par une surface de normale N. */
export const animeLamps = ({ tx, ty, slices, per, near, scale }) => /* glsl */`
vec3 anLamps(vec3 P, vec3 N) {
  vec3 s = vec3(0.0); if (uLtN < 0.5) return s;
  int sl = int(log2(max(-P.z, ${near}) / ${near}) * ${scale}); if (sl >= ${slices}) return s;
  ivec2 t = clamp(ivec2(gl_FragCoord.xy / uLtRes * vec2(${tx}.0, ${ty}.0)), ivec2(0), ivec2(${tx - 1}, ${ty - 1}));
  uvec4 q = texelFetch(tLc, ivec2(t.y * ${tx} + t.x, sl), 0);
  for (int k = 0; k < ${per}; k++) {
    int id = int((q[k >> 2] >> uint(8 * (k & 3))) & 255u) - 1; if (id < 0) break;
    vec4 A = ltTexel(id, 0), B = ltTexel(id, 1); vec3 ld; float I;
    if (A.w < 1.5) I = ltPoint(A, B, id, P, ld);
    else {
      vec3 U = ltTexel(id, 2).xyz, W = ltTexel(id, 3).xyz; ld = A.xyz - P; float d2 = dot(ld, ld), ar = 4.0 * length(U) * length(W); ld *= inversesqrt(max(d2, 1e-6));
      I = max(1.0 - d2 / (B.w * B.w), 0.0) * ar * max(dot(-ld, normalize(cross(U, W))), 0.0) / max(d2, ar);
    }
    if (I > 0.0) s += B.rgb * I * smoothstep(-0.05, 0.35, dot(N, ld));
  }
  return s * RECIPROCAL_PI;
}
`;

/** Sol et route : alb (teinte), norm (normale du monde), wet : retouche de la couleur c (pluie) ; lit : de la lumière reçue (sh : part du soleil). */
export const animeSolid = (alb, norm, wet = '', lit = '') => /* glsl */`
{
  vec3 ng = normalize(vNormal); float nl = dot(${norm}, uLightDir), sh = vAirL.a;
  #ifndef VR_NOSH
  if (nl > -0.1 && sh > 0.002) sh *= csmShadow(-vViewPosition, ng, ng, 0.0);
  #endif
  vec3 c = anLit(${alb}, nl, sh, 1.0);${lit}
  if (uLtN > 0.5) c += mix(${alb}, vec3(dot(${alb}, vec3(0.3, 0.6, 0.1))), 0.6) * 1.2 * anLamps(-vViewPosition, ng);
  ${wet}
  gl_FragColor = vec4(liteEnc(c * vAirT + vAirL.rgb), 1.0); return;
}
`;

/** Objets : ombre franche, éclat net, contour lumineux à contre-jour. at : point où lire l'ombre ; flat : normale de la facette (coureurs), un ton par
 *  facette ; rim : force du contour (1 : le coureur, qui se détache ainsi du décor). */
export const animeObject = ({ ao = '1.0', at = '-vViewPosition', flat = '', rim = '0.12' } = {}) => /* glsl */`
{
  vec3 V = normalize(vViewPosition), L = (viewMatrix * vec4(uLightDir, 0.0)).xyz, fn = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float fl = length(fn);
  fn = fl > 1e-12 ? fn / fl : normal; fn *= dot(fn, V) < 0.0 ? -1.0 : 1.0;
  float nl = dot(normal, L), sh = vAirL.a;
  #ifndef VR_NOSH
  if (sh > 0.002 && receiveShadow) sh *= csmShadow(${at}, nonPerturbedNormal, fn, 0.3);
  #endif
  float lt = anRamp(nl) * anSh(sh), sp = max(dot(normal, normalize(L + V)), 0.0);
  vec3 a0 = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.06, metalnessFactor), c;
  ${flat ? `if (${flat}) { vec3 wn = inverseTransformDirection(normal, viewMatrix); c = a0 * (uAnAmb * (1.02 + 0.42 * wn.y + 0.18 * wn.x) + uAnSun * (1.12 * pow(clamp(nl, 0.0, 1.0), 1.15) * anSh(sh))); } else ` : ''}c = anLit(a0, nl, sh, mix(0.75, 1.0, ${ao}));
  c += uAnSun * lt * 0.30 * anStep(sp * (1.0 - 0.10 * roughnessFactor), 0.965) * (1.0 - roughnessFactor);
  float nv = abs(dot(nonPerturbedNormal, V)); c += uAnRim * (a0 * 0.5 + 0.62) * (anRim(nv, length(vec2(dFdx(nv), dFdy(nv))), length(vec2(dFdx(vViewPosition.x), dFdy(vViewPosition.x))), nonPerturbedNormal, V, L, sh) * (${rim}));
  if (uLtN > 0.5) c += a0 * anLamps(-vViewPosition, normal);
  gl_FragColor = vec4(liteEnc((c + totalEmissiveRadiance) * vAirT + vAirL.rgb), diffuseColor.a); return;
}
`;

/** Lumière des feuilles aux sommets (remplace LEAF_VERT, js/mat-lite.js) : clarté et ombre ; la brume passe dans vLfT et vLfS. */
export const ANIME_LEAF_VERT = /* glsl */`
varying vec3 vLfD, vLfT, vLfS;
void leafLight(vec3 N, vec3 P, float ao, float rough, vec3 air, vec4 lum) {
  vec3 L = (viewMatrix * vec4(uLightDir, 0.0)).xyz;
  vLfD = vec3((dot(N, L) * 0.5 + 0.5) * 0.72 + 0.34 * (ao - 0.35), lum.a > 0.002 ? lum.a * leafShadow(P) : 0.0, 0.0); vLfT = air; vLfS = lum.rgb;
}
`;

/* ---- terrain */

/** Fin de groundShade (js/mat-ground.js), une fois connue la part w de chaque sol : des plaques de couleur, sans texture. */
export const ANIME_GROUND = /* glsl */`
  float gv = w[0] + w[1], tot = max(gv + w[2] + w[3] + w[4] + w[5] + w[6] + w[7] + w[8], 1e-3), dry = w[1] / max(gv, 1e-3);
  float b2 = anStep(n2 * 0.6 + n1 * 0.4, 0.5);
  vec3 G = anGrass(na, nb, dist); G = mix(G, vec3(0.235, 0.205, 0.062) * mix(0.88, 1.12, b2), 0.55 * smoothstep(0.55, 0.95, dry));
  vec3 Rk = mix(vec3(0.200, 0.180, 0.182), vec3(0.330, 0.292, 0.262), anStep(0.5 + 0.55 * str + 0.35 * (n1 - 0.5) + 0.30 * (nb.b - 0.5), 0.5));
  Rk = mix(Rk, Rk * vec3(1.12, 1.03, 0.92), b2);
  vec3 Ea = vec3(0.230, 0.165, 0.095) * mix(0.88, 1.08, anStep(n3 * 0.5 + n0 * 0.5, 0.5));
  vec3 c = (G * gv + Rk * w[4] + vec3(0.075, 0.095, 0.030) * w[2] + Ea * (w[3] + w[6] + w[7]) + vec3(0.62, 0.68, 0.80) * w[5] + vec3(0.27, 0.245, 0.235) * w[8]) / tot;
  // champs : rangs d'une couleur franche, fondus en leur moyenne quand ils deviennent plus fins qu'un pixel
  float sk = mod(vStripe, 8.0);
  if (sk > 0.5) {
    vec2 rd = vStripe > 7.5 ? vec2(-uRowDir.y, uRowDir.x) : uRowDir;
    float sp = sk < 1.5 ? 0.62 : sk < 2.5 ? 3.2 : sk < 3.5 ? 2.6 : sk < 4.5 ? 0.8 : 2.4, x = (dot(P.xz, vec2(-rd.y, rd.x)) + 0.22 * (n0 - 0.5)) / sp, aa = fwidth(x);
    float r = abs(fract(x) - 0.5) * 2.0, wd = sk < 2.5 ? 0.45 : 0.62, on = mix(smoothstep(wd + aa + 0.05, wd - aa - 0.05, r), wd, smoothstep(0.12, 0.45, aa));
    vec3 lo = Ea, hi = sk < 1.5 ? Ea * 0.72 : sk < 2.5 ? mix(uVineRow, vec3(0.120, 0.190, 0.040), 0.6) : sk < 3.5 ? mix(uLavender, vec3(0.235, 0.150, 0.420), 0.5) : sk < 4.5 ? vec3(0.150, 0.190, 0.035) : vec3(0.110, 0.150, 0.035);
    if (sk < 1.5) c = mix(c, mix(lo, hi, on), clamp((w[3] + w[6] + w[7]) / tot * 1.3, 0.12, 1.0)); else c = mix(mix(lo, G, 0.35), hi * mix(0.86, 1.12, b2), on);
    c = mix(c, vec3(0.62, 0.68, 0.80), w[5] / tot);
  }
  // forêt vue de loin
  float can = clamp(w[2] * 1.4, 0.0, 1.0) * smoothstep(uForestFar * 0.12, uForestFar * 0.55, dist);
  c = mix(c, mix(vec3(0.040, 0.075, 0.034) * mix(0.8, 1.35, anStep(nb.r, 0.5)), vec3(0.50, 0.56, 0.68), 0.6 * uSnow), can);
  gAlb = c * (1.0 - 0.25 * uWet); gRough = 0.95; gNorm = N; gAO = 1.0;
}
`;

/* ---- route */

/** roadShade (js/mat-lite.js) : revêtement d'un ou deux tons, lignes au pinceau, peintures et réparations. À placer après ROAD_PARS, DECALS_GLSL et nz(). */
export const ANIME_ROAD = /* glsl */`
float rPud = 0.0, rDry = 0.0, rBomb = 0.0;      // rBomb : clarté due au bombé d'un pavé (négative du côté opposé au soleil)
#ifndef PAVE_STEPS
#define PAVE_STEPS 0
#define PAVE_FAR 1.0
#endif
#define PAVE_VIEW 160.0      // portée du dessin des pavés (m)
// pavés en quinconce, sans texture : q en pierres ; rend l'écart au centre de la pierre (−0,5 à 0,5) et son numéro (0 à 1)
vec2 paveCell(vec2 q, out float id) {
  float rw = floor(q.y); q.x += 0.5 * mod(rw, 2.0); id = fract(sin(dot(vec2(floor(q.x), rw), vec2(12.9898, 78.233))) * 43758.5453);
  return fract(q) - 0.5;
}
// dessus bombé : 1 au milieu, 0 au joint ; les pierres ne sont pas toutes à la même hauteur
float paveTop(vec2 q) { float id; vec2 a = min(abs(paveCell(q, id)) * 2.16, 1.0); a *= a * a; return (1.0 - a.x) * (1.0 - a.y) * (0.80 + 0.20 * id); }
// une pierre peinte : sa clarté et celle de son bombé ; n : taille du pixel en pierres, L : le soleil (à droite, devant, au-dessus)
vec3 paveLook(vec2 q, float n, vec3 L) {
  float id; vec2 f = paveCell(q, id), e = min(abs(f) * 2.16, 1.0), e3 = e * e * e; f = sign(f) * e * e * (1.0 - e3.yx);      // f : pente de la pierre
  float jt = 1.0 - smoothstep(0.04, 0.34, (1.0 - e3.x) * (1.0 - e3.y)), k = 1.0 - smoothstep(0.34, 0.70, n);
  // trois tons francs : le côté du soleil, le dessus, le côté opposé ; le soleil rasant les creuse
  float ts = dot(f, L.xy / max(length(L.xy), 1e-3)), tw = 0.05 + 0.65 * n;
  return vec3(mix(0.92, (0.80 + 0.36 * step(0.5, id) + 0.12 * id) * mix(1.0, 0.55, jt), k), (0.26 * smoothstep(0.24 - tw, 0.24 + tw, ts) - 0.34 * smoothstep(0.22 - tw, 0.22 + tw, -ts)) * (1.0 - smoothstep(0.11, 0.50, n)), 0.0);
}
void roadShade() {
  float u = vRUV.x, v = vRUV.y, au = abs(u), dist = length(cameraPosition - vRP);
  vec3 N0 = normalize(vRN); vec2 g1 = dFdx(vRUV), g2 = dFdy(vRUV); float px = max(max(length(g1), length(g2)), 1e-5);
  int S = int(vSurf + 0.5); bool paved = S <= 2 || S == 8, stones = S == 3 || S == 4;
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);      // depuis la caméra : à des kilomètres de l'origine, vRP n'a plus la précision d'un pixel
  float near = 1.0 - smoothstep(40.0, 110.0, dist);
  vec4 a = nz(vRUV / 28.9), c = nz(vec2(v * 0.55 / 26.0, u > 0.0 ? 0.31 : 0.77)), m0 = nz(vRP.xz / 488.0), m1 = nz(vRP.xz / 57.7);
  float edge = vHalf - 0.04 - (S == 2 ? 0.20 : 0.08) * smoothstep(0.52, 0.95, c.g) + (a.b - 0.5) * 0.16 * near;
  edge += smoothstep(-0.2, 0.1, max(vJoin.x, vJoin.y));
  // carrefour (vJoin : m à l'intérieur de la chaussée d'un passage prioritaire, d'un passage qui cède) : la chaussée qui cède s'arrête au bord de l'autre, dont le bas-côté s'ouvre
  if (vJoin.x > 0.12 || (vJoin.x > -0.6 && au > vHalf) || (vJoin.y > 0.25 && au > vHalf)) discard;
  if (au > vHalf + 0.62 + 0.5 * c.b + 0.08 * a.b) discard;
  float verge = smoothstep(edge - 0.02 - px, edge + 0.03 + px, au), tone = anStep(a.r * 0.5 + m1.r * 0.5, 0.56);
  float tk = (abs(au - vHalf * 0.5) - 0.72) / 0.27, tracks = exp(-tk * tk) * step(2.2, vHalf);
  vec3 alb = S == 1 ? vec3(0.080, 0.066, 0.086) : S == 2 ? vec3(0.136, 0.112, 0.120) : stones ? vec3(0.205, 0.178, 0.176) : S == 5 ? vec3(0.420, 0.365, 0.270) : S == 6 ? vec3(0.300, 0.262, 0.212) : S == 7 ? vec3(0.215, 0.152, 0.090) : vec3(0.112, 0.086, 0.104);
  vec3 G = anGrass(m0, m1, dist);
  alb = S == 9 ? G * 0.92 : alb * mix(0.93, 1.07, tone);
  if (stones) {
    // pavés : un ton par pierre, joints sombres
    vec2 cs = S == 3 ? vec2(0.17, 0.13) : vec2(0.12), q = vRUV / cs;
    // bombé : le soleil dans le repère de la route (à droite, devant, au-dessus)
    dp1 = (vec4(dp1, 0.0) * viewMatrix).xyz; dp2 = (vec4(dp2, 0.0) * viewMatrix).xyz;
    vec3 Tw = normalize(cross(dp2, N0) * g1.x + cross(N0, dp1) * g2.x + 1e-9), Bw = cross(N0, Tw);
    vec3 Lt = vec3(dot(uLightDir, Tw), dot(uLightDir, Bw), dot(uLightDir, N0)); float occ = 0.0;
    #if PAVE_STEPS > 0
    // vrai relief de près (Haute, Ultra) : le point de la pierre que le regard touche, puis l'ombre qu'une pierre fait sur le joint
    float pk = 1.0 - smoothstep(0.5 * PAVE_FAR, PAVE_FAR, dist);
    if (pk > 0.01) {
      vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz); float rel = (S == 3 ? 0.024 : 0.030) * pk, st = 1.0 / float(PAVE_STEPS), z = 1.0, h = paveTop(q), pz = 1.0;
      vec2 dir = -vec2(dot(V, Tw), dot(V, Bw)) / max(dot(V, N0), 0.22) * rel / cs, pq = q;
      for (int i = 0; i < PAVE_STEPS; i++) { if (h >= z) break; pz = z; pq = q; z -= st; q += dir * st; h = paveTop(q); }
      if (h >= z) for (int i = 0; i < 4; i++) { vec2 mq = 0.5 * (pq + q); float mz = 0.5 * (pz + z); if (paveTop(mq) >= mz) { q = mq; z = mz; } else { pq = mq; pz = mz; } }      // bord net
      if (Lt.z > 0.05) {
        vec2 ld = Lt.xy / max(Lt.z, 0.25) * rel / cs * (1.0 - z);
        for (int i = 1; i <= 4; i++) { float t = float(i) * 0.25; occ = max(occ, paveTop(q + ld * t) - mix(z, 1.0, t)); }
        occ = smoothstep(0.02, 0.10, occ) * pk;
      }
    }
    #endif
    // au loin, une pierre passerait sous la taille d'un pixel : elle en couvre alors deux, quatre, huit…, en long et en large séparément, et garde sa taille à l'écran
    q *= cs; vec2 fp = vec2(length(vec2(g1.x, g2.x)), length(vec2(g1.y, g2.y))) / cs, lv = clamp(log2(max(fp / 0.17, 1.0)), 0.0, 9.0), l0 = floor(lv), lf = smoothstep(0.45, 1.0, lv - l0); vec3 pv = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(float(i & 1), float(i >> 1)), wo = mix(1.0 - lf, lf, o); float w = wo.x * wo.y;
      if (w > 0.004) { vec2 m = exp2(l0 + o); pv += w * paveLook(q / (cs * m), max(fp.x / m.x, fp.y / m.y), Lt); }
    }
    float far = 1.0 - smoothstep(0.35 * PAVE_VIEW, PAVE_VIEW, dist);
    rBomb = min(pv.y, mix(pv.y, -0.45, occ)) * mix(1.0, 0.55, clamp(Lt.z, 0.0, 1.0)) * far * (1.0 - 0.8 * uSnow) * (1.0 - verge);
    alb *= mix(0.92, pv.x, far);
  } else if (!paved && S != 9) {
    // chemins : ornières plus sombres, herbe au milieu
    alb *= 1.0 - 0.14 * anStep(exp(-pow((au - 0.85) / 0.32, 2.0)), 0.5);
    alb = mix(alb, G, anStep(smoothstep(0.62, 0.10, au + 0.45 * (a.g - 0.5)) * smoothstep(0.30, 0.55, a.r), 0.5) * (S == 7 ? 0.9 : 0.7));
  }
  if (verge < 0.999) {
    vec3 tn = vec3(0.0, 0.0, 1.0), pc; float rough = 0.9, ao = 1.0, metal = 0.0, h = 0.5, pa;
    roadDecals(vRUV, vCellF, g1, g2, px, alb, rough, tn, ao, metal, h, pc, pa);
    if (paved && vHalf > 2.3) {
      // lignes au pinceau : bord à peine ondulé, poils secs dans le sens du trait
      float aa = max(px * 0.6, 0.004), wb = 0.030 * (nz(vec2(v * 0.022, 0.2)).b - 0.5) + 0.016 * (nz(vec2(v * 0.085, 0.6)).g - 0.5);
      float dC = max(smoothstep(0.03, 0.0, abs(mod(v, 13.0) - 1.5) - 1.5 + 0.35 * (nz(vec2(u * 1.3, 0.4)).g - 0.5)), step(0.5, vCont));
      float ln = max(smoothstep(0.080 + aa, 0.080 - aa, abs(au - vHalf + 0.36) + wb) * (1.0 - smoothstep(0.7, 0.9, vJoin.y)), smoothstep(0.068 + aa, 0.068 - aa, au + wb) * dC * step(2.6, vHalf));
      float hair = nz(vec2(u * 1.5, v * 0.045)).g, bare = nz(vec2(0.3, v * 0.020)).g;
      ln *= 1.0 - 0.85 * near * smoothstep(0.63, 0.68, hair * 0.55 + bare * 0.45 + (S == 2 ? 0.05 : 0.0));
      if (ln > pa) pc = vec3(0.55, 0.53, 0.50);
      pa = max(pa, ln);
    }
    alb = mix(alb, pc, pa);
  }
  if (verge > 0.001) {
    float o1 = au - edge + 0.35 * (m1.b - 0.5);
    alb = mix(alb, mix(vec3(0.235, 0.185, 0.115), G, smoothstep(0.22, 0.30, o1)), verge);
  }
  if (uSnow > 0.001) {
    float cover = smoothstep(vHalf * 0.55, vHalf + 0.3, au) + 0.35 * exp(-pow((u + 0.9 * (c.r - 0.5)) / 0.45, 2.0)) + 0.25 * a.r - 0.55 * tracks;
    alb = mix(alb, vec3(0.62, 0.68, 0.80), anStep(uSnow * (0.35 + cover) + 0.3 * (a.g - 0.5), 0.75));
  }
  // flaques : nappes allongées dans le sens de la route
  if (max(uWet, S == 8 ? 0.85 : 0.0) > 0.001) rPud = anStep(nz(vRUV * vec2(0.020, 0.0045)).g * 0.6 + nz(vRUV * vec2(0.06, 0.012) + 0.4).b * 0.4 + 0.05 * tracks, 0.55) * (1.0 - verge);
  rDry = 0.85 * verge;
  rNorm = N0; rAlb = alb; rRough = 0.9; rAO = 1.0; rMetal = 0.0; rSun = 1.0;
}
// un rond de goutte par maille, qui s'élargit et s'éteint
float anRings(vec2 p, float t) {
  float r = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.6 : 3.7) + float(k) * 5.3, i = floor(q), f = fract(q); float h = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453), ph = t * 1.3 + h * 7.0, n = floor(ph); ph -= n;
    vec2 o = f - 0.5 - 0.24 * vec2(cos(h * 40.0 + n * 2.4), sin(h * 40.0 + n * 2.4)); float d = length(o) - 0.32 * ph;
    r = max(r, smoothstep(0.045, 0.02, abs(d)) * (1.0 - ph) * step(0.35, fract(h * 13.7 + n * 0.37)));
  }
  return r;
}
`;

/** Bombé des pavés : net au soleil, à peine marqué à l'ombre. */
export const ANIME_PAVE = ' c *= 1.0 + rBomb * mix(0.45, 1.0, anSh(sh));';

/** Réglages des pavés, selon `paint` (js/quality.js) : pas du relief (0 : l'arrondi par la lumière seulement) et sa portée (m). */
export const paveDefines = (paint = 0) => ({ PAVE_STEPS: [0, 9, 12][paint || 0], PAVE_FAR: ['1.0', '8.0', '12.0'][paint || 0] });

/** Route mouillée : plus sombre, elle renvoie le ciel de l'horizon, en nappes ; des ronds sous la pluie. */
export const ANIME_WET = /* glsl */`
  float wt = clamp(max(uWet, vSurf > 7.5 && vSurf < 8.5 ? 0.85 : 0.0), 0.0, 1.0) * (1.0 - rDry);
  if (wt > 0.001) {
    vec3 vv = cameraPosition - vRP; float d = length(vv); vv /= d; float fr = pow(1.0 - max(vv.y, 0.0), 3.0);
    vec3 up = mix(uAnHaz * 1.35, uAnGlow, 0.22 + 0.30 * nz(vec2(vRUV.x * 0.05, vRUV.y * 0.006)).r);
    c = c * (1.0 - 0.40 * wt) + up * (wt * (0.10 + 0.62 * fr) * mix(0.45, 1.25, rPud));
    if (uRainR > 0.05 && d < 32.0) c += up * (0.50 * wt * anRings(vRUV, uTimeR) * min(1.0, uRainR * 1.6) * (1.0 - smoothstep(16.0, 32.0, d)) * (0.45 + 0.55 * rPud));
  }
`;

/* ---- eau */

/** À la suite de EAU_NORMAL (js/water-shader.js) : fond bleu-vert en deux tons, reflet du ciel, traits clairs du vent, écume et ronds francs. */
export const ANIME_WATER = /* glsl */`
{
  float nv = max(dot(eauN, eauV), 0.0), far = smoothstep(60.0, 420.0, eauDist), sh = cloudShadow(vEauP);
  vec3 deep = vEau.z > 0.5 && vEau.z < 1.5 ? vec3(0.070, 0.110, 0.070) : mix(vec3(0.030, 0.105, 0.135), vec3(0.060, 0.200, 0.205), vEau.w), shoal = deep * 1.9 + vec3(0.035, 0.045, 0.030);
  vec3 body = mix(shoal, deep, anStep(1.0 - exp(-eauD * 0.9) + 0.10 * (vnoise(vEauP.xz * 0.35) - 0.5), 0.55)) * (uAnAmb + uAnSun * 0.8 * sh);
  vec3 r = reflect(-eauV, normalize(vec3(eauN.x * 0.35, 1.0, eauN.z * 0.35))); float g = max(dot(r, uLightDir), 0.0); g *= g; g *= g;
  vec3 sky = mix(uAnHaz * 1.12, uAnHaz * vec3(0.62, 0.72, 0.92), smoothstep(0.05, 0.6, r.y)); sky = mix(sky, uAnGlow, 0.5 * g);
  float fr = 0.06 + 0.86 * pow(1.0 - nv, 3.0);
  vec3 c = mix(body, sky, fr);
  // traits du vent, étirés en travers du regard : la pente des vagues, coupée net
  float tr = vnoise(vec2(dot(vEauP.xz, uVentE) * 0.55 - uTempsE * 0.35, dot(vEauP.xz, vec2(-uVentE.y, uVentE.x)) * 0.07)) + 0.6 * dot(eauN.xz, uVentE);
  c = mix(c, sky * 1.22, anStep(tr, 0.76) * (1.0 - 0.75 * far) * 0.75);
  c += uAnSun * sh * anStep(dot(normalize(eauV + uLightDir), eauN), 0.992) * 0.9;
  vec3 ice = mix(vec3(0.30, 0.42, 0.48), vec3(0.66, 0.72, 0.82), anStep(eauNeige, 0.5)) + 0.12 * eauMotif;
  c = mix(c, ice * (uAnAmb + uAnSun * 0.8 * sh), eauGel);
  #ifdef EAU_TRAITS
  if (eauDist < 200.0) {
    // liserés d'écume : un trait collé à la berge, puis deux ou trois autres, interrompus, qui avancent vers elle en s'amincissant au large
    vec2 q = vEauP.xz; float bord = max(vEau.x, 0.0), wob = vnoise(q * 0.42), x = bord + 1.3 * wob, f = x * 0.42 + uTempsE * 0.10, n = floor(f);
    float w = 0.17 * exp(-0.36 * x) * smoothstep(0.30, 0.55, vnoise(q * 0.5 + n * 7.3)), px = max(fwidth(x) * 0.42, 1e-3);
    float t = (1.0 - smoothstep(w - 0.5 * px, w + 0.5 * px, abs(f - n - 0.5))) * smoothstep(0.6 * px, 1.6 * px, w);      // plus mince qu'un pixel : effacé, jamais en pointillés
    float pb = max(0.03, 0.7 * fwidth(bord)); t = max(t, 1.0 - smoothstep(-pb, pb, bord - 0.30 - 0.45 * wob - 0.10 * sin(uTempsE * 1.3 + q.x * 0.4)));
    eauEcume = max(eauEcume, t * (1.0 - eauGel) * (1.0 - smoothstep(110.0, 200.0, eauDist)));
  }
  #endif
  c = mix(c, vec3(0.80, 0.84, 0.86) * (uAnAmb * 1.15 + uAnSun * 0.8 * sh), anStep(eauEcume, 0.42));
  float al = clamp(1.0 - 0.75 * exp(-eauD * 1.6) * (1.0 - fr) * (1.0 - max(eauEcume, eauGel)), 0.0, 1.0);
  gl_FragColor = vec4(liteEnc(applyFog(c, uCamPos, vEauP, vec2(0.0))), al); return;
}
`;

/* ---- image finale */

/** Traits de vitesse (sprint, descente rapide) : des coups de pinceau clairs qui rentrent du bord de l'image vers la route, redessinés douze fois
 *  par seconde ; le milieu de l'image reste vide. uFast : leur force (js/feel-core.js, speedLines) ; à 0, une comparaison par pixel. */
export const ANIME_FAST = /* glsl */`
uniform float uFast, uAspect, uTimeE, uSatA;
vec3 fastLines(vec3 c, vec2 uv) {
  vec2 p = (uv - vec2(0.5, 0.52)) * vec2(uAspect, 1.0); float r = length(p) / (0.5 * length(vec2(uAspect, 1.0)));
  if (r < 0.56) return c;
  float a = atan(p.y, p.x) * 24.8281, k = floor(a), h = fract(sin(dot(vec2(k, floor(uTimeE * 12.0)), vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h * 57.31), h3 = fract(h * 311.7);
  float on = step(1.0 - 0.42 * uFast, h), r0 = mix(0.58, 0.88, h2), t = clamp((r - r0) / 0.42, 0.0, 1.0), w = mix(0.10, 0.34, h3) * t, d = abs(a - k - 0.5);
  float px = 24.8281 * fwidth(length(p)) / max(length(p), 1e-3);
  return mix(c, mix(c, vec3(1.0), 0.75), on * (1.0 - smoothstep(w - px, w + px, d)) * smoothstep(0.0, 0.25, t) * 0.55 * smoothstep(0.0, 0.4, uFast));
}
`;

/** Fin de l'image : halo léger, couleurs un peu soutenues, hautes lumières adoucies, sRGB. */
export const ANIME_FINAL = /* glsl */`
  vec3 c = liteDec(e);
  #ifdef PEINT
  c = peint(c, vUv);
  #endif
  c = 0.96 * c + 0.05 * texture(tHalo, vUv).rgb + 1.5 * vWide;
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSatA), 0.0);
  c = mix(c, 1.0 - 0.18 * exp(-(c - 0.82) / 0.18), step(0.82, c)); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  if (uFast > 0.01) c = fastLines(c, vUv);
`;
