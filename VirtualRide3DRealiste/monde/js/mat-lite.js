/* Virtual Ride 3D Réaliste — calculs au pixel du moteur léger (téléphone, console portable) : mêmes matières que sur ordinateur, pour une
   fraction du coût. Une carte graphique de téléphone lit vite une petite texture et calcule lentement :
     - les bruits (plaques d'herbe, usure, strates…) sont lus dans une texture de 256 × 256, trois ou quatre à la fois, au lieu d'être calculés ;
     - sol : deux couches au plus, une seule normale ; route : une seule lecture du grain. Pas de pavage hexagonal ni de parallaxe : les
       coordonnées ondulent lentement, ce qui suffit à casser les répétitions ;
     - lumière d'ambiance : une lecture dans une carte octaédrique de 16 × 16 (js/atmosphere.js la dérive du ciel) au lieu des quatre de la
       carte d'environnement, gardée pour ce qui brille ; reflets directs et ambiants par des formules courtes.
   Le sol (js/mat-ground.js) partage le reste de son shader entre les deux moteurs. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { ANIME_ROAD, ANIME_LEAF_VERT, animeObject } from './anime.js';
import { GROUND_LAYERS } from './mat-ground.js';
import { ROAD_PARS, ROAD_WEATHER } from './mat-road.js';
import { DECALS_GLSL } from './decals.js';
import { half, halfTex } from './glsl.js';

const SIZE = 256;
/** Cellules de bruit sur la largeur de la texture, par canal. */
export const CELLS = [8, 26, 78, 26];

/** Quatre bruits de valeur indépendants (0 à 255), périodiques, entrelacés en RGBA. */
export function noiseData(size = SIZE) {
  const out = new Uint8Array(size * size * 4);
  let s = 20250711;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  CELLS.forEach((n, c) => {
    const g = Float32Array.from({ length: n * n }, rnd);
    const at = Array.from({ length: size }, (_, i) => { const x = (i + 0.5) / size * n, k = Math.floor(x), f = x - k; return [k % n, (k + 1) % n, f * f * (3 - 2 * f)]; });
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const [x0, x1, u] = at[i], [y0, y1, v] = at[j];
      const a = g[y0 * n + x0] + (g[y0 * n + x1] - g[y0 * n + x0]) * u, b = g[y1 * n + x0] + (g[y1 * n + x1] - g[y1 * n + x0]) * u;
      out[(j * size + i) * 4 + c] = Math.round((a + (b - a) * v) * 255);
    }
  });
  return out;
}

let tex = null;
/** La texture des bruits (une seule pour toute la page). */
export function noiseTexture() {
  if (tex) return tex;
  tex = new THREE.DataTexture(noiseData(), SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  Object.assign(tex, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
  return tex;
}

/** nz(uv) : les quatre bruits ; nv(p) : un bruit de valeur dont la maille vaut 1, comme vnoise. */
const NZ = /* glsl */`
#ifndef VR_NZ
#define VR_NZ
uniform sampler2D uNz;
vec4 nz(vec2 uv) { return texture(uNz, uv); }
float nv(vec2 p) { return textureLod(uNz, p / 26.0, 0.0).g; }
#endif
`;

/** Fonctions du sol allégé (voir groundShade dans js/mat-ground.js). */
export const GROUND_LITE = halfTex(GROUND_LAYERS) + NZ + /* glsl */`
// bancs de roche : trois épaisseurs lues d'un coup le long de l'altitude, ployées par les bruits du sol
float strataL(vec3 P, vec4 a, float n4, float dist) {
  float y = P.y + dot(P.xz, vec2(0.11, -0.07)) + 46.0 * n4 + 13.0 * a.r + 4.5 * a.g;
  vec3 s = smoothstep(vec3(0.25), vec3(0.75), textureLod(uNz, vec2(0.37, y / 248.0), max(0.0, log2(dist * 0.0016))).rgb) - 0.5;
  return dot(s, vec3(0.80, 0.75, 0.45)) * (0.25 + 0.75 * smoothstep(0.30, 0.66, a.a));
}
// roche : plan dominant à deux échelles fondues selon la distance, second plan seulement là où il compte
void rockL(int i, vec3 Q, vec3 dpx, vec3 dpy, vec3 N, float d, float big, out vec4 A, out vec4 B, out vec3 Nr) {
  vec3 n = abs(N);
  int ma = n.x > n.y && n.x > n.z ? 0 : n.y > n.z ? 1 : 2, mi = n.x < n.y && n.x < n.z ? 0 : n.y < n.z ? 1 : 2, me = 3 - ma - mi;
  vec2 w = clamp((vec2(n[ma], n[me]) - 0.5773) / 0.4227 + vec2(0.0, 0.12), 0.0, 1.0); w = w * w * w; w.x += 1e-3; w /= w.x + w.y;
  float f = clamp(log2(max(d, 1.0) / 30.0) / 2.322 + 0.9 * (big - 0.5), 0.0, 2.0), fl = floor(f), t = smoothstep(0.35, 0.65, f - fl), s0 = fl < 0.5 ? 1.0 : fl < 1.5 ? 5.0 : 25.0, L = float(i);
  Q.y += s0 * 1.8 * (big - 0.5);
  float sc = t > 0.5 ? s0 * 5.0 : s0, k = 1.0 / (GT[i] * sc);
  vec2 q = planeUv(Q, ma), gx = planeUv(dpx, ma), gy = planeUv(dpy, ma), u = q * k + sc * 0.317;
  A = texAg(uGA, u, L, gx * k, gy * k); B = texBg(uGB, u, L, gx * k, gy * k);
  Nr = normalize(N + planeN(B.xy, ma) * w.x);
  float o = min(t, 1.0 - t);
  if (o > 0.02) { float s2 = t > 0.5 ? s0 : s0 * 5.0, k2 = 1.0 / (GT[i] * s2); A = mix(A, texAg(uGA, q * k2 + s2 * 0.317, L, gx * k2, gy * k2), o); }
  if (w.y > 0.08) A = mix(A, texAg(uGA, planeUv(Q, me) * k + sc * 0.317, L, planeUv(dpx, me) * k, planeUv(dpy, me) * k), w.y);
}
`;

export const ROAD_SHADE_LITE = ANIME ? DECALS_GLSL + NZ + ROAD_PARS + ANIME_ROAD : halfTex(GROUND_LAYERS) + DECALS_GLSL + NZ + half(halfTex(ROAD_PARS) + /* glsl */`
void roadShade() {
  float u = vRUV.x, v = vRUV.y, au = abs(u);
  vec3 V = cameraPosition - vRP; float dist = length(V);
  vec3 N0 = normalize(vRN), dp1 = dFdx(vRP), dp2 = dFdy(vRP); vec2 g1 = dFdx(vRUV), g2 = dFdy(vRUV);
  float px = max(max(length(g1), length(g2)), 1e-5);
  vec3 p2 = cross(dp2, N0), p1 = cross(N0, dp1); vec2 e1 = g1 / (px * px), e2 = g2 / (px * px);
  vec3 Tw = normalize(p2 * e1.x + p1 * e2.x + 1e-6), Bw = normalize(p2 * e1.y + p1 * e2.y + 1e-6);
  int S = int(vSurf + 0.5);
  float layer = S == 2 ? 1.0 : S == 3 ? 2.0 : S == 4 ? 3.0 : S == 5 || S == 6 ? 4.0 : S == 7 ? 5.0 : S == 9 ? 6.0 : 0.0;
  int li = int(layer);
  bool paved = S <= 2 || S == 8, stones = S == 3 || S == 4;
  float near = 1.0 - smoothstep(40.0, 110.0, dist);
  // trois lectures : taches de 3,6 m, 1,1 m et 37 cm ; usure étirée le long de la route ; bord de la chaussée
  vec4 a = nz(vRUV / 28.9), b = nz(vec2(u * 0.55, v * 0.13) / 8.0), c = nz(vec2(v * 0.55 / 26.0, u > 0.0 ? 0.31 : 0.77));
  float n1 = b.r, n2 = a.g, eN = c.g, eF = a.b;
  float edge = vHalf - 0.04 - (S == 2 ? 0.26 : 0.12) * smoothstep(0.52, 0.95, eN) + (eF - 0.5) * 0.22 * near;
  edge += smoothstep(-0.2, 0.1, max(vJoin.x, vJoin.y));
  // carrefour (vJoin : m à l'intérieur de la chaussée d'un passage prioritaire, d'un passage qui cède) : la chaussée qui cède s'arrête au bord de l'autre, dont le bas-côté s'ouvre
  if (vJoin.x > 0.12 || (vJoin.x > -0.6 && au > vHalf) || (vJoin.y > 0.25 && au > vHalf)) discard;
  if (au > vHalf + 0.62 + 0.5 * c.b + 0.08 * eF) discard;
  float verge = smoothstep(edge - 0.02 - px, edge + 0.03 + px, au);
  float lane = au - vHalf * 0.5, tk = (abs(lane) - 0.72) / 0.27, tracks = exp(-tk * tk) * step(2.2, vHalf);
  // le grain : une lecture ; les coordonnées ondulent pour que le motif ne se répète pas à l'œil (pas celles des pavés, alignés)
  vec2 uv = vRUV / RT[li] + (stones ? vec2(0.0) : 0.35 * (vec2(a.r, b.g) - 0.5));
  vec4 Ac = texA(uRA, uv, layer), Bc = texB(uRB, uv, layer);
  vec3 alb = Ac.rgb, tn = vec3(Bc.xy, sqrt(max(0.0, 1.0 - dot(Bc.xy, Bc.xy)))); float rough = Bc.z, ao = Bc.w, metal = 0.0, h = Ac.a;
  rSun = 1.0;
  if (verge < 0.999) {
    if (stones) alb *= 0.80 + 0.42 * n2 * (0.6 + 0.8 * n1);
    if (paved) {
      float sec = v / 330.0 + 0.4, si = floor(sec), jl = (sec - si) * 330.0 + 0.10 * (n2 - 0.5);
      float age = S == 1 ? 0.0 : h11(si * 1.37 + 2.0), jw = max(0.012, px * 0.6);
      alb *= S == 1 ? vec3(0.50, 0.50, 0.52) : mix(vec3(0.70, 0.71, 0.74), vec3(1.16, 1.14, 1.09), age);
      alb = mix(alb, vec3(0.020), smoothstep(jw * 2.0, jw, abs(jl)) * min(1.0, 0.012 / jw) * 0.8);
      float bad = S == 0 ? max(smoothstep(0.62, 0.80, n1 * 0.6 + n2 * 0.25 + age * 0.22), smoothstep(edge - 0.75, edge - 0.1, au) * smoothstep(0.42, 0.66, eN * 0.7 + n2 * 0.3)) : 0.0;
      if (bad > 0.02) {
        float k2 = 1.0 / RT[1]; vec4 A2 = texAg(uRA, vRUV * k2, 1.0, g1 * k2, g2 * k2);
        float m = 0.85 * smoothstep(0.30, 0.75, bad + (A2.a - h) * 0.3);
        alb = mix(alb, A2.rgb * mix(0.62, 0.90, age), m); h = mix(h, A2.a, m);
      }
      rough -= 0.13 * tracks * (0.6 + 0.4 * n2); alb *= 1.0 - 0.07 * tracks;
      float oil = lane / 0.30;
      alb *= 1.0 - 0.13 * exp(-oil * oil) * (0.5 + 0.8 * n1) * step(2.2, vHalf);
      float dust = smoothstep(edge - 0.55 - 0.5 * eN, edge, au) * smoothstep(0.75, 0.25, h + (n2 - 0.5) * 0.4);
      alb = mix(alb, vec3(0.185, 0.160, 0.122), dust * 0.55); rough = mix(rough, 0.95, dust);
      alb *= 0.84 + 0.20 * n1 + 0.12 * n2;
      if (near > 0.0) {
        // joint longitudinal, fissures de retrait en travers (colmatées ou ouvertes)
        float w0 = max(0.005, px * 0.6), joint = smoothstep(w0 * 2.0, w0, abs(u + 0.05 + 0.03 * (a.r - 0.5))) * min(1.0, 0.005 / w0) * smoothstep(0.30, 0.55, n1) * step(2.2, vHalf);
        float tc = v / 17.0, ti = floor(tc), tr = h11(ti * 3.1 + 0.7), ty = (tc - ti - 0.2 - 0.6 * h11(ti + 0.31)) * 17.0 + 0.6 * (n2 - 0.5) + 0.16 * (eF - 0.5);
        float seal = step(0.80, tr), cw = mix(0.004, 0.032, seal), cw1 = max(cw, px * 0.6), crack = smoothstep(cw1 * 1.6, cw1, abs(ty)) * step(S == 1 ? 2.0 : 0.62 - 0.35 * age, tr) * min(1.0, cw / cw1);
        alb = mix(alb, vec3(0.019), max(joint, crack) * 0.85); rough = mix(rough, 0.62, crack * seal);
      }
    } else if (S == 5 || S == 6 || S == 7) {
      float mid = smoothstep(0.62, 0.10, au + 0.45 * (n2 - 0.5) + 0.30 * (eF - 0.5)) * (S == 7 ? 1.0 : 0.75) * smoothstep(0.30, 0.55, b.g), rk = (au - 0.85) / 0.32, rut = exp(-rk * rk);
      alb *= 1.0 - 0.14 * rut; ao *= 1.0 - 0.10 * rut; alb *= 0.86 + 0.28 * n1;
      if (mid > 0.02) {
        float k0 = 1.0 / GT[0]; vec4 G = texAg(uGA, vRL.xz * k0, 0.0, dp1.xz * k0, dp2.xz * k0);
        float m = smoothstep(0.30, 0.72, mid + (G.a - h) * 0.7);
        alb = mix(alb, G.rgb * (0.66 + 0.72 * G.a) * (0.72 + 0.56 * n2), m); rough = mix(rough, 0.9, m); h = mix(h, G.a, m);
      }
    }
    vec3 pc; float pa;
    roadDecals(vRUV, vCellF, g1, g2, px, alb, rough, tn, ao, metal, h, pc, pa);
    if (paved && vHalf > 2.3) {
      float aa = max(px * 0.6, 0.003), wob = 0.012 * (eF - 0.5);
      float dashE = max(smoothstep(0.03, 0.0, abs(mod(v, 6.5) - 1.5) - 1.5), step(0.5, vCont)), dashC = max(smoothstep(0.03, 0.0, abs(mod(v, 13.0) - 1.5) - 1.5), step(0.5, vCont));
      float ln = smoothstep(0.075 + aa, 0.075 - aa, abs(au - vHalf + 0.36) + wob) * dashE * (1.0 - smoothstep(0.7, 0.9, vJoin.y));
      ln = max(ln, smoothstep(0.055 + aa, 0.055 - aa, au + wob) * dashC * step(2.6, vHalf));
      float worn = 0.35 * b.b + 0.65 * b.g + (S == 2 ? 0.30 : 0.0);
      ln *= mix(1.0, smoothstep(0.02, 0.35, 1.18 - h * 0.45 - worn), S == 1 ? 0.25 : 0.95);
      if (ln > pa) pc = mix(vec3(0.60, 0.595, 0.57), vec3(0.43, 0.42, 0.39), clamp(n2 * 0.9 + 0.25 * worn, 0.0, 1.0));
      pa = max(pa, ln);
    }
    alb = mix(alb, pc * (0.80 + 0.32 * h), pa); rough = mix(rough, 0.58, pa * 0.8); metal *= 1.0 - pa; tn.xy *= 1.0 - 0.45 * pa;
  }
  // gravillons échappés de l'accotement
  float sg = smoothstep(edge - 1.0, edge, au) * (1.0 - smoothstep(14.0, 28.0, dist)) * (1.0 - verge);
  if (paved && sg > 0.001) {
    float k6 = 1.0 / GT[6]; vec4 G = texAg(uGA, vRL.xz * k6, 6.0, dp1.xz * k6, dp2.xz * k6);
    float m = smoothstep(0.0, 0.05, G.a - mix(0.92, 0.46, sg * sg * (0.45 + 0.8 * eN)));
    alb = mix(alb, G.rgb * 0.8, m); rough = mix(rough, 0.88, m); h = mix(h, 0.95, m); ao *= 1.0 - 0.25 * m * (1.0 - G.a);
  }
  vec3 nw = normalize(Tw * tn.x + Bw * tn.y + N0 * tn.z);
  if (verge > 0.001) {
    // accotement : gravillons puis herbe (mêmes teintes que le terrain, js/mat-ground.js)
    vec4 m0 = nz(vRP.xz / 488.0), m1 = nz(vRP.xz / 57.7);
    float out1 = au - edge, gT = smoothstep(0.45, 1.25, out1 + 1.1 * (m1.b - 0.5) + 0.5 * (n1 - 0.5)), dry = smoothstep(0.42, 0.62, m0.g * 0.5 + m0.r * 0.3 + m0.b * 0.2 - 0.12 * gT);
    int gi = dry > 0.5 ? 1 : 0; float ka = 1.0 / GT[6], kb = 1.0 / GT[gi];
    vec4 A = texAg(uGA, vRL.xz * ka, 6.0, dp1.xz * ka, dp2.xz * ka), G = texAg(uGA, vRL.xz * kb, float(gi), dp1.xz * kb, dp2.xz * kb);
    A.rgb = mix(A.rgb * 0.62, vec3(0.105, 0.088, 0.064) * (0.55 + 0.9 * A.a), 0.25 + 0.6 * smoothstep(0.3, 0.7, n2 * 0.5 + eN * 0.5));
    float m = clamp((gT * 1.6 - 0.3 + (G.a - A.a) * 0.7) * 3.0, 0.0, 1.0), tf = mix(1.0, (0.66 + 0.72 * G.a) * (0.72 + 0.56 * m1.b), 1.0 - smoothstep(110.0, 320.0, dist));
    vec4 g = mix(A, vec4(G.rgb * tf, G.a), m);
    g.rgb *= 0.62 + 0.76 * (m0.r * 0.45 + m0.g * 0.35 + 0.1);
    float k = clamp((verge * 1.5 - 0.25 + (g.a - h) * 0.5) * 2.5, 0.0, 1.0) * smoothstep(0.0, 0.2, verge); k = mix(verge, k, near);
    alb = mix(alb, g.rgb, k); rough = mix(rough, 0.92, k); ao = mix(ao, 0.88 + 0.12 * g.a, k); h = mix(h, g.a, k); nw = normalize(mix(nw, N0, k)); metal *= 1.0 - k;
    ao *= 1.0 - 0.35 * smoothstep(0.10, 0.0, abs(out1)) * near;
  }
` + ROAD_WEATHER.replace(/\bvnoise\(/g, 'nv(') + `
  rNorm = nw; rAlb = max(alb, vec3(0.0)); rRough = clamp(rough, 0.035, 1.0); rAO = ao; rMetal = metal;
}
`, 'u v au V dist N0 dp1 dp2 g1 g2 px p2 p1 e1 e2 Tw Bw uv sec si jl jw k2 tc ti tr ty w0 joint seal cw cw1 crack aa wob dashE dashC ln k0 k6 ka kb lane bw basin s1 s2');

/** Carte d'ambiance : côté (px) et projection octaédrique ; les bords de la carte tombent sur les centres des texels extrêmes. */
export const AMB = 16;
const OCT = ((AMB - 1) / (2 * AMB)).toFixed(6);

/** Remplit la carte d'ambiance : l'environnement flouté au plus large (js/atmosphere.js, après chaque calcul du ciel). */
export const AMB_FRAG = /* glsl */`
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH ${1 / 384}
#define CUBEUV_TEXEL_HEIGHT ${1 / 512}
#define CUBEUV_MAX_MIP 7.0
#include <common>
#include <cube_uv_reflection_fragment>
uniform sampler2D tEnv;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) / ${OCT};
  vec3 d = vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (d.y < 0.0) d.xz = (1.0 - abs(d.zx)) * vec2(d.x < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0);
  gl_FragColor = vec4(clamp(textureCubeUV(tEnv, normalize(d), 1.0).rgb, 0.0, 1000.0), 1.0);
}
`;

/** Lecture de la carte d'ambiance dans une direction du monde. */
const AMB_READ = /* glsl */`
vec3 ambWorld(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 p = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0);
  return textureLod(tAmb, p * ${OCT} + 0.5, 0.0).rgb * envMapIntensity;
}
`;

/** Feuillage du téléphone : toute sa lumière (soleil, ombre reçue, ciel, lumière qui traverse la feuille, brillance, brume) est calculée aux
 *  sommets, comme dans les jeux pour téléphone ; il ne reste au pixel qu'une lecture de l'atlas et trois produits. Les normales d'un houppier sont
 *  gonflées et sans relief propre à ce palier : calculée au pixel, cette lumière serait la même. À placer après FOG_GLSL et SHADOW_LEAF.
 *  couleur = feuille × vLfD + feuille traversée × vLfT + vLfS. */
export const LEAF_VERT = ANIME ? ANIME_LEAF_VERT : /* glsl */`
uniform sampler2D tAmb;
uniform float envMapIntensity;
varying vec3 vLfD, vLfT, vLfS;
` + AMB_READ + /* glsl */`
// N : normale (vue) ; P : position (vue) ; ao : ciel visible ; rough : rugosité ; air : transmission de l'air, lum : lumière de l'air et part du soleil
void leafLight(vec3 N, vec3 P, float ao, float rough, vec3 air, vec4 lum) {
  vec3 V = normalize(-P), L = (viewMatrix * vec4(uLightDir, 0.0)).xyz, H = normalize(L + V);
  float nl = dot(N, L), vl = max(dot(-V, L), 0.0), s = lum.a > 0.002 ? lum.a * leafShadow(P) : 0.0, oc = 0.92 * ao, v3 = vl * vl * vl;
  vec3 sun = uLightColor * (s * RECIPROCAL_PI), amb = ambWorld((vec4(N, 0.0) * viewMatrix).xyz);
  vLfD = (sun * max(nl, 0.0) * mix(0.72, 1.0, ao) + amb * (0.96 * oc)) * air;
  vLfT = sun * (mix(0.72, 1.0, ao) * clamp(0.45 - 0.55 * nl, 0.0, 1.0) * (0.55 + 2.6 * v3 * v3)) * air;
  float a = rough * rough, a2 = a * a, nh = max(dot(N, H), 0.0), lh = max(dot(L, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.00001, f = 0.036 * ao;
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float k = min(r.x * r.x, exp2(-9.28 * max(dot(N, V), 0.0))) * r.x + r.y;
  vLfS = (sun * (max(nl, 0.0) * f * a2 / (d * d * max(0.1, lh * lh) * (a * 4.0 + 2.0))) + amb * ((f * (r.z - 1.04 * k) + 0.25 * ao * (r.w + 1.04 * k)) * oc * oc)) * air + lum.rgb;
}
`;

/** Remplace envmap_physical_pars_fragment de three.js : la carte d'ambiance pour le mat, la carte d'environnement pour ce qui brille. */
export const ENV_LITE = /* glsl */`
#ifdef USE_ENVMAP
uniform sampler2D tAmb;
` + AMB_READ + /* glsl */`vec3 ambOct(vec3 vd) { return ambWorld((vec4(vd, 0.0) * viewMatrix).xyz); }
vec3 gAmb;      // lumière reçue par la surface : sert aussi de reflet aux matières tout à fait mates
vec3 getIBLIrradiance(const in vec3 normal) { gAmb = ambOct(normal); return PI * gAmb; }
vec3 getIBLRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  #ifdef VR_AIR
  if (roughness > 0.8) return gAmb;
  #endif
  float r2 = roughness * roughness;
  vec3 r = normalize(mix(reflect(-viewDir, normal), normal, r2 * r2));
  if (roughness > 0.65) return ambOct(r);
  #ifdef ENVMAP_TYPE_CUBE_UV
  vec3 c = textureCubeUV(envMap, (vec4(r, 0.0) * viewMatrix).xyz, roughness).rgb * envMapIntensity;
  return roughness > 0.5 ? mix(c, ambOct(r), (roughness - 0.5) / 0.15) : c;
  #else
  return ambOct(r);
  #endif
}
#endif
`;

/** Sol et route du téléphone, sans lampe alentour : toute la lumière en une vingtaine de lignes (mêmes formules que ci-dessous), à la place de la
 *  chaîne d'éclairage de three.js. A : albédo, N : normale (monde), rough, metal, ao, k : part du soleil laissée par le grain. */
const SOLID_LIT = /* glsl */`
#ifdef VR_AIR
if (uLtN < 0.5) {
  vec3 V = normalize(vViewPosition), Nv = (viewMatrix * vec4(A_N, 0.0)).xyz, L = (viewMatrix * vec4(uLightDir, 0.0)).xyz, H = normalize(L + V);
  float nl = dot(Nv, L), nh = max(dot(Nv, H), 0.0), lh = max(dot(L, H), 0.0), rg = max(A_R, 0.0525), a = rg * rg, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.00001, sh = 0.0;
  if (nl > 0.0 && vAirL.a > 0.002) {
    sh = vAirL.a * A_S;
    #ifndef VR_NOSH
    vec3 ng = normalize(vNormal); sh *= csmShadow(-vViewPosition, ng, ng, 0.0);
    #endif
  }
  mediump vec3 dif = A_A * (1.0 - A_M), f0 = mix(vec3(0.04), A_A, A_M), amb = ambWorld(A_N);
  vec3 sun = uLightColor * (sh * max(nl, 0.0) * RECIPROCAL_PI);
  mediump vec4 r = rg * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  mediump float k = min(r.x * r.x, exp2(-9.28 * max(dot(Nv, V), 0.0))) * r.x + r.y;
  mediump vec3 s = f0 * (r.z - 1.04 * k) + (r.w + 1.04 * k), rad = rg > 0.8 ? amb : getIBLRadiance(V, Nv, rg);
  vec3 c = sun * (dif + f0 * (a2 / (d * d * max(0.1, lh * lh) * (a * 4.0 + 2.0)))) + amb * dif * ((1.0 - max(s.r, max(s.g, s.b))) * A_O) + rad * s * (A_O * A_O);
  gl_FragColor = vec4(liteEnc(c * vAirT + vAirL.rgb), 1.0); return;
}
#endif
`;

/** Éclairage court du téléphone, au nom des variables de la matière. */
export const solidLit = (alb, norm, rough, metal, ao, sun) => '\n' + SOLID_LIT.replace(/A_A/g, alb).replace(/A_N/g, norm).replace(/A_R/g, rough).replace(/A_M/g, metal).replace(/A_O/g, ao).replace(/A_S/g, sun);

/** Le même éclairage court pour les autres objets opaques (coureurs, vélos, murets, rochers), une fois connues leur couleur, leur normale et leur
 *  rugosité. ao, aoS : ciel visible (mat, reflet) ; spec : force du reflet ; rough : rugosité d'après rg et gr, celle de la courbure ; at : point où
 *  lire l'ombre ; diffuse : part éclairée par canal, d'après nl ; amb : teinte de la lumière du ciel ; skip : cas laissés à three.js. */
export const objectLit = ANIME ? animeObject : ({ ao = '1.0', aoS = '1.0', spec = '1.0', rough = 'rg', at = '-vViewPosition', diffuse = 'vec3(max(nl, 0.0))', amb = '1.0', skip = 'false' } = {}) => /* glsl */`
if (uLtN < 0.5 && !(${skip})) {
  vec3 V = normalize(vViewPosition), L = (viewMatrix * vec4(uLightDir, 0.0)).xyz, H = normalize(L + V), nx = dFdx(nonPerturbedNormal), ny = dFdy(nonPerturbedNormal);
  float nl = dot(normal, L), nv = max(dot(normal, V), 0.0), sh = 0.0;
  vec3 dl = ${diffuse}, gx = max(abs(nx), abs(ny));
  if (max(dl.r, max(dl.g, dl.b)) > 0.0 && vAirL.a > 0.002) {
    sh = vAirL.a;
    #ifndef VR_NOSH
    if (receiveShadow) {
      vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition), fn = cross(px, py); float fl = length(fn);
      fn = fl > 1e-12 ? fn / fl : normal; fn *= dot(fn, V) < 0.0 ? -1.0 : 1.0;
      sh *= csmShadow(${at}, nonPerturbedNormal, fn, clamp(length(abs(nx) + abs(ny)) / max(length(abs(px) + abs(py)), 1e-5) * 0.12, 0.0, 1.0));
    }
    #endif
  }
  float gr = max(max(gx.x, gx.y), gx.z), rg = min(max(roughnessFactor, 0.0525) + gr, 1.0); rg = ${rough};
  float nh = max(dot(normal, H), 0.0), lh = max(dot(L, H), 0.0), a = rg * rg, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.00001;
  mediump float aoD = ${ao}, sp = ${spec};
  mediump vec3 dif = diffuseColor.rgb * (1.0 - metalnessFactor), f0 = mix(vec3(0.04 * sp), diffuseColor.rgb, metalnessFactor), amb = ambWorld((vec4(normal, 0.0) * viewMatrix).xyz);
  mediump vec4 r = rg * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  mediump float k = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  mediump vec3 s = f0 * (r.z - 1.04 * k) + mix(1.0, sp, 0.6) * (r.w + 1.04 * k), rad = rg > 0.8 ? amb : getIBLRadiance(V, normal, rg);
  vec3 sun = uLightColor * (sh * RECIPROCAL_PI);
  vec3 c = sun * (dl * dif + f0 * (max(nl, 0.0) * a2 / (d * d * max(0.1, lh * lh) * (a * 4.0 + 2.0)))) + amb * dif * (${amb} * ((1.0 - max(s.r, max(s.g, s.b))) * aoD)) + rad * s * (${aoS}) + totalEmissiveRadiance;
  gl_FragColor = vec4(liteEnc(c * vAirT + vAirL.rgb), 1.0); return;
}
`;

/** À la suite de lights_physical_pars_fragment : lobe direct et reflet ambiant par des formules courtes, pour les matières simples. */
export const LIGHT_LITE = /* glsl */`
#if !defined( USE_CLEARCOAT ) && !defined( USE_SHEEN ) && !defined( USE_ANISOTROPY ) && !defined( USE_IRIDESCENCE )
void RE_Direct_Lite(const in IncidentLight l, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight o) {
  vec3 ir = saturate(dot(N, l.direction)) * RECIPROCAL_PI * l.color, H = normalize(l.direction + V);
  o.directDiffuse += ir * m.diffuseContribution;
  float nh = saturate(dot(N, H)), lh = saturate(dot(l.direction, H)), a = m.roughness * m.roughness, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.00001;
  o.directSpecular += ir * m.specularColorBlended * (a2 / (d * d * max(0.1, lh * lh) * (a * 4.0 + 2.0)));
}
void RE_IndirectSpecular_Lite(const in vec3 radiance, const in vec3 irradiance, const in vec3 cr, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight o) {
  vec4 r = m.roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * saturate(dot(N, V)))) * r.x + r.y;
  vec3 s = m.specularColorBlended * (r.z - 1.04 * a) + m.specularF90 * (r.w + 1.04 * a);
  o.indirectSpecular += radiance * s;
  o.indirectDiffuse += irradiance * RECIPROCAL_PI * m.diffuseContribution * (1.0 - max(s.r, max(s.g, s.b)));
}
#define RE_Direct_Physical RE_Direct_Lite
#define RE_IndirectSpecular_Physical RE_IndirectSpecular_Lite
#endif
`;
