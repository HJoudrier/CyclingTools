/* Virtual Ride 3D Réaliste — textures procédurales calculées par la carte graphique au chargement (aucun fichier image) :
   pour chaque matériau, deux couches d'un tableau de textures qui se répètent sans couture :
     A : albédo (racine carrée de la couleur linéaire, pour garder de la précision dans les sombres) et hauteur (alpha)
     B : normale (x, y), rugosité, occlusion
   Sol : herbe rase, herbe sèche, sous-bois (humus, aiguilles, feuilles), terre, roche litée et fissurée, neige, graviers, boue,
   éboulis. Route : enrobé, enrobé usé, pavés réguliers, pavés difficiles, chemin blanc, chemin de terre, herbe. Écorces et murs :
   feuillu, bouleau, résineux, enduit, moellons, tuiles, ardoises, planches.
   Fabrication d'une couche, en trois temps :
     1. le champ (hauteur et masques propres au matériau), dont les mipmaps donnent une hauteur floutée : la courbure (creux, arêtes)
        sert à la crasse, à la patine et à l'usure des arêtes ;
     2. albédo, normale (en vrai relief, d'après la hauteur en mètres), rugosité, occlusion (hauteurs voisines, à trois distances) ;
     3. chaque niveau de mipmap, moyenné en linéaire ; la dispersion des normales perdue par la moyenne passe dans la rugosité
        (Toksvig) : un gravier brillant de près devient mat au loin au lieu de scintiller. */
import * as THREE from '../vendor/three/three.module.min.js';
import { NOISE, PNOISE } from './glsl.js';

/** Taille (m) couverte par une répétition de chaque texture (sol : un diviseur de 480 m, route : de 200 m, pour les raccords), et relief (m)
 * entre le plus bas et le plus haut. */
export const GROUND_TILE = [2.4, 3.2, 2.4, 3.2, 6.0, 4.0, 1.6, 3.0, 4.0];
export const GROUND_RELIEF = [0.045, 0.04, 0.05, 0.06, 0.32, 0.05, 0.03, 0.035, 0.16];
export const GROUND = { GRASS: 0, DRY: 1, FOREST: 2, SOIL: 3, ROCK: 4, SNOW: 5, GRAVEL: 6, MUD: 7, SCREE: 8 };
export const ROAD_TILE = [2.0, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5];
export const ROAD_RELIEF = [0.0032, 0.006, 0.035, 0.05, 0.016, 0.03, 0.035];
export const ROADTEX = { ASPHALT: 0, WORN: 1, COBBLES: 2, COBBLES_HARD: 3, WHITE: 4, DIRT: 5, GRASS: 6 };
const BARK_RELIEF = [0.05, 0.006, 0.035, 0.004, 0.05, 0.045, 0.012, 0.01];
export const BARK = { OAK: 0, BIRCH: 1, PINE: 2, PLASTER: 3, STONE: 4, ROOF: 5, ROOF_SLATE: 6, WOOD: 7 };

const COMMON = NOISE + PNOISE + /* glsl */`
uniform float uLayer;
varying vec2 vUv;
const float TAU = 6.28318530718;
float sq(float x) { return x * x; }
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float pn(vec2 uv, float P, int oct, float seed) { return pfbm(uv, P, oct, seed) * 0.5 + 0.5; }
// déformation périodique des coordonnées
vec2 warp(vec2 uv, float P, float amp, float seed) { return uv + amp / P * vec2(pfbm(uv, P, 3, seed), pfbm(uv, P, 3, seed + 5.0)); }
// brins, aiguilles, brindilles : un trait par cellule, la pointe plus fine ; id : tirage du trait (0..1)
float strokes(vec2 uv, float P, float seed, float len, float wid, out float id) {
  vec2 c; vec4 v = pvoronoi(uv * P, P, 1.0, seed, vec2(1.0), c);
  float a = v.z * TAU;
  vec2 d = vec2(cos(a), sin(a)), q = uv * P - c;
  float al = dot(q, d), ac = dot(q, vec2(-d.y, d.x)) + 0.35 * al * al * (fract(v.z * 17.0) - 0.5);
  id = fract(v.z * 7.31);
  float t = clamp(al / len * 0.5 + 0.5, 0.0, 1.0);
  return max(0.0, 1.0 - ac * ac / (wid * wid * (1.0 - 0.8 * t))) * smoothstep(1.0, 0.85, abs(al / len));
}
// éclats et cailloux : polygones à facettes (ang = 1) ou galets bombés (ang = 0) ; id : tirage de la pierre
float stones(vec2 uv, float P, float seed, float ang, float fill, out float id) {
  vec2 c; vec4 v = pvoronoi(uv * P, P, 0.95, seed, vec2(1.0), c);
  id = v.z;
  if (fract(v.z * 5.7) > fill) return 0.0;
  vec2 q = uv * P - c;
  float a = v.z * 43.0, edge = smoothstep(0.03, 0.03 + mix(0.35, 0.16, ang), v.w);
  float facet = 0.72 + dot(q, vec2(cos(a), sin(a))) * 0.55 + 0.12 * sign(q.x * sin(a * 1.7) + q.y * cos(a * 1.7)) * abs(q.x);
  float dome = sqrt(max(0.0, 1.0 - 2.6 * v.x * v.x));
  return edge * clamp(mix(dome, facet, ang), 0.0, 1.0) * (0.55 + 0.45 * fract(v.z * 3.3));
}
// fissure le long d'une ligne de niveau d'un bruit : 1 au fond de la fente
float crackLine(float n, float w) { return smoothstep(w, 0.0, abs(n)); }
`;

/* Chaque matériau : field(uv) → hauteur 0..1 (x) et masques ; surface(uv, champ, courbure, …) → albédo linéaire, rugosité. */
const GROUND_SRC = /* glsl */`
// ---- herbe rase : brins courts superposés, trèfle, brins secs, terre entre les touffes
vec4 fGrass(vec2 uv) {
  float s = 0.0, tid = 0.0, id;
  for (int k = 0; k < 6; k++) {
    float P = 34.0 + float(k) * 11.0, b = strokes(uv, P, float(k) * 3.1, 0.62, 0.085, id) * (0.5 + 0.09 * float(k) + 0.25 * id);
    if (b > s) { s = b; tid = id; }
  }
  float clump = pn(uv, 5.0, 4, 1.0);
  vec2 c; vec4 v = pvoronoi(uv * 30.0, 30.0, 1.0, 9.0, vec2(1.0), c);
  float clover = smoothstep(0.36, 0.26, v.x) * smoothstep(0.62, 0.7, pvfbm(uv, 4.0, 3, 10.0));
  if (clover * 0.6 > s) { s = clover * 0.6; tid = 2.0; }
  return vec4(0.12 + 0.6 * s + 0.28 * clump * (0.4 + 0.6 * s), tid, clump, s);
}
void sGrass(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float pch = pn(uv, 3.0, 4, 2.0), dry = smoothstep(0.52, 0.8, pvfbm(uv, 6.0, 4, 11.0));
  vec3 soil = mix(vec3(0.052, 0.042, 0.027), vec3(0.085, 0.070, 0.042), pch);
  vec3 g = mix(vec3(0.046, 0.083, 0.021), vec3(0.092, 0.122, 0.034), 0.6 * f.y + 0.4 * pch);
  g = mix(g, vec3(0.185, 0.160, 0.072), step(0.86 - 0.3 * dry, fract(f.y * 5.3)) * 0.85);
  if (f.y > 1.5) g = vec3(0.040, 0.088, 0.026);
  float b = smoothstep(0.02, 0.3, f.w);
  A = mix(soil, g * (0.6 + 0.62 * f.w), b);
  R = mix(0.94, 0.74, b);
}
// ---- herbe sèche : pailles longues couchées, touffes, terre claire
vec4 fDry(vec2 uv) {
  float s = 0.0, tid = 0.0, id;
  vec2 w = warp(uv, 4.0, 0.25, 12.0);
  for (int k = 0; k < 6; k++) {
    float P = 20.0 + float(k) * 8.0, b = strokes(w, P, 11.0 + float(k), 0.85, 0.05, id) * (0.5 + 0.08 * float(k) + 0.3 * id);
    if (b > s) { s = b; tid = id; }
  }
  float clump = pn(uv, 6.0, 4, 3.0), id2, st = stones(uv, 44.0, 14.0, 0.4, 0.08, id2) * step(s, 0.15);
  return vec4(0.15 + 0.5 * s + 0.3 * clump + 0.2 * st, tid, st, s);
}
void sDry(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float pch = pn(uv, 4.0, 4, 4.0);
  vec3 soil = mix(vec3(0.082, 0.068, 0.047), vec3(0.125, 0.105, 0.075), pch);
  vec3 straw = mix(vec3(0.128, 0.113, 0.064), vec3(0.232, 0.205, 0.124), f.y);
  straw = mix(straw, vec3(0.076, 0.098, 0.036), step(0.62, fract(f.y * 7.7 + pch * 0.4)) * 0.8);
  float b = smoothstep(0.02, 0.3, f.w);
  A = mix(soil, straw * (0.62 + 0.5 * f.w), b);
  A = mix(A, vec3(0.185, 0.170, 0.145), smoothstep(0.1, 0.3, f.z));
  R = mix(0.95, 0.82, b);
}
// ---- sous-bois : humus, lit d'aiguilles, feuilles mortes, brindilles, mousse
vec4 fForest(vec2 uv) {
  float s = 0.0, kind = 0.0, id, tid = 0.0;
  for (int k = 0; k < 5; k++) {
    float P = 40.0 + float(k) * 13.0, b = strokes(uv, P, 20.0 + float(k), 0.8, 0.035, id) * (0.32 + 0.05 * float(k));
    if (b > s) { s = b; tid = id; }
  }
  for (int k = 0; k < 2; k++) {
    float P = 15.0 + float(k) * 6.0; vec2 c; vec4 v = pvoronoi(uv * P, P, 1.0, 26.0 + float(k), vec2(1.0), c);
    if (fract(v.z * 9.7) > 0.45) continue;
    vec2 q = rot2(uv * P - c, v.z * 40.0) * vec2(1.0, 1.9);
    float r = length(q), leaf = smoothstep(0.40, 0.34, r) * (0.5 + 0.35 * q.x + 0.2 * abs(q.y));
    if (leaf > s) { s = leaf; kind = 1.0; tid = fract(v.z * 3.7); }
  }
  float tw = 0.0;
  for (int k = 0; k < 2; k++) tw = max(tw, strokes(uv, 6.0 + float(k) * 3.0, 40.0 + float(k), 0.95, 0.018, id));
  if (tw > s) { s = tw * 0.95; kind = 2.0; tid = id; }
  float moss = smoothstep(0.58, 0.74, pvfbm(uv, 4.0, 5, 22.0));
  float cushion = moss * (0.55 + 0.35 * pn(uv, 60.0, 2, 23.0));
  if (cushion > s) { s = cushion; kind = 3.0; }
  return vec4(0.12 + 0.62 * s + 0.26 * pn(uv, 5.0, 4, 24.0), tid, kind, s);
}
void sForest(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  vec3 soil = mix(vec3(0.026, 0.019, 0.013), vec3(0.050, 0.037, 0.024), pn(uv, 6.0, 4, 25.0));
  vec3 c = mix(vec3(0.098, 0.056, 0.027), vec3(0.150, 0.094, 0.050), f.y);              // aiguilles
  if (f.z > 0.5) c = mix(vec3(0.120, 0.064, 0.026), vec3(0.185, 0.128, 0.062), f.y);     // feuilles
  if (f.z > 1.5) c = mix(vec3(0.085, 0.070, 0.055), vec3(0.150, 0.130, 0.105), f.y);     // brindilles
  if (f.z > 2.5) c = mix(vec3(0.030, 0.052, 0.013), vec3(0.072, 0.098, 0.026), pn(uv, 40.0, 3, 28.0));
  A = mix(soil, c * (0.7 + 0.45 * f.w), smoothstep(0.03, 0.22, f.w));
  R = f.z > 0.5 && f.z < 1.5 ? 0.72 : 0.9;
}
// ---- terre : mottes, petites pierres, traces de ruissellement
vec4 fSoil(vec2 uv) {
  vec2 w = warp(uv, 8.0, 0.35, 34.0);
  float id, clod = stones(w, 26.0, 30.0, 0.25, 1.0, id) * 0.5 + stones(w, 58.0, 35.0, 0.3, 0.8, id) * 0.28;
  float fine = pn(uv, 24.0, 5, 32.0), sid, st = stones(uv, 40.0, 31.0, 0.6, 0.13, sid);
  float big = pn(uv, 3.0, 4, 33.0);
  return vec4(clamp(0.10 + 0.34 * clod + 0.26 * fine + 0.24 * big + 0.42 * st, 0.0, 1.0), sid, st, big);
}
void sSoil(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.090, 0.063, 0.041), vec3(0.162, 0.118, 0.079), 0.55 * pn(uv, 4.0, 5, 36.0) + 0.45 * f.x);
  A *= 0.92 + 1.6 * cv;
  float straw, id; straw = strokes(uv, 17.0, 37.0, 0.8, 0.03, id) * step(0.6, id);
  A = mix(A, vec3(0.22, 0.18, 0.105), straw * 0.8);
  float s = smoothstep(0.12, 0.3, f.z);
  A = mix(A, mix(vec3(0.110, 0.100, 0.085), vec3(0.235, 0.215, 0.180), f.y) * (0.75 + 0.35 * f.z), s);
  R = mix(0.95, 0.78, s);
}
// ---- roche : bancs d'épaisseurs inégales découpés en blocs, facettes d'éclatement, écailles, rares fissures obliques
// facette : plan incliné propre à chaque éclat (cellules étirées et déformées, sans bord visible) ; e : 1 loin des arêtes
float facet(vec2 uv, float P, float seed, out float e) {
  vec2 c; vec4 v = pvoronoi(uv * P, P, 1.0, seed, vec2(1.0), c);
  float a = v.z * 57.0; vec2 q = uv * P - c;
  e = smoothstep(0.0, 0.10, v.w);
  return 0.5 + dot(q, vec2(cos(a), 1.3 * sin(a))) * 0.42 + (fract(v.z * 9.3) - 0.5) * 0.42;
}
vec4 fRock(vec2 uv) {
  vec2 w = uv + vec2(0.06, 0.085) * vec2(pfbm(uv, 3.0, 5, 40.0), pfbm(uv, 2.0, 5, 41.0)) + 0.014 * vec2(pfbm(uv, 17.0, 4, 47.0), pfbm(uv, 17.0, 4, 48.0));
  // bancs : limites tirées au sort, donc épaisseurs inégales
  const float NB = 9.0;
  float y = w.y * NB, b = floor(y), t = y - b;
  float j0 = 0.8 * (ph12(vec2(b, 0.0), NB, 42.0) - 0.5), j1 = 1.0 + 0.8 * (ph12(vec2(b + 1.0, 0.0), NB, 42.0) - 0.5);
  if (t < j0) { b -= 1.0; t += 1.0; j1 = 1.0 + j0; j0 = 0.8 * (ph12(vec2(b, 0.0), NB, 42.0) - 0.5); }
  else if (t > j1) { b += 1.0; t -= 1.0; j0 = j1 - 1.0; j1 = 1.0 + 0.8 * (ph12(vec2(b + 1.0, 0.0), NB, 42.0) - 0.5); }
  float r = ph12(vec2(b, 5.0), NB, 43.0), dy = min(t - j0, j1 - t) / NB;
  float NX = 2.0 + floor(4.0 * fract(r * 7.7)), x = w.x * NX + r * 7.0, c = floor(x), fx = x - c, rb = h12(vec2(mod(c, NX), mod(b, NB)) + 3.7);
  float dx = min(fx, 1.0 - fx) / NX, gap = min(dy * 1.4, mix(0.2, dx, step(0.72, rb)));
  // tous les joints ne s'ouvrent pas : ils s'effacent par places
  float open = smoothstep(0.52, 0.76, pvfbm(uv, 5.0, 5, 44.0));
  float cut = 1.0 - (1.0 - smoothstep(0.0, 0.004 + 0.012 * open, gap)) * open * 0.8;
  float e1, e2, e3, f1 = facet(w, 5.0, 60.1, e1), f2 = facet(w + 0.02 * f1, 12.0, 61.1, e2), f3 = facet(w + 0.01 * f2, 31.0, 62.1, e3);
  float n = pfbm(w, 6.0, 7, 45.0), rg = 1.0 - abs(pfbm(uv, 9.0, 6, 50.0)) * 2.0;
  float lam = 0.5 + 0.5 * sin((w.y * 40.0 + 2.5 * n) * TAU);   // feuillets, sur certains bancs seulement
  float h = 0.13 * mix(r, rb, 0.5) + 0.34 * f1 + 0.19 * f2 + 0.08 * f3 + 0.20 * n + 0.10 * rg + 0.022 * lam * step(0.6, r) + 0.04;
  h -= 0.15 * (1.0 - cut);
  return vec4(clamp(h, 0.0, 1.0), max((1.0 - cut) * 0.8, 0.35 * (1.0 - e1) * open), mix(mix(r, rb, 0.35), f1, 0.4), n);
}
void sRock(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float var = pn(uv, 2.0, 6, 51.0);
  A = mix(vec3(0.112, 0.108, 0.103), vec3(0.218, 0.206, 0.186), 0.42 * f.z + 0.58 * var);
  A *= 0.92 + 0.34 * f.w;
  // coulures sombres (eau) et rouille, qui descendent des bancs
  float run = smoothstep(0.50, 0.78, pvfbm(vec2(uv.x * 4.0, uv.y), 3.0, 5, 52.0) * 0.8 + 0.2 * var);
  A = mix(A, A * vec3(0.60, 0.60, 0.62), run * 0.7);
  float rust = smoothstep(0.56, 0.82, pvfbm(vec2(uv.x, uv.y * 2.0), 4.0, 6, 53.0));
  A = mix(A, vec3(0.235, 0.165, 0.100), rust * 0.40);
  // lichens gris clair et jaunes sur les faces saillantes
  float li = smoothstep(0.58, 0.70, pvfbm(uv, 18.0, 5, 54.0)) * smoothstep(0.0, 0.05, cv + 0.03);
  A = mix(A, mix(vec3(0.30, 0.31, 0.265), vec3(0.265, 0.225, 0.085), step(0.75, pvnoise(uv * 9.0, 9.0, 55.0))), li * 0.42);
  A *= mix(1.0, 0.62, f.y) * (1.0 + clamp(cv * 1.5, -0.42, 0.24));
  R = mix(0.80, 0.92, var);
}
// ---- neige : vaguelettes du vent, grain
vec4 fSnow(vec2 uv) {
  float rip = 0.5 + 0.5 * sin((uv.y * 9.0 + 0.9 * pfbm(uv, 3.0, 4, 56.0)) * TAU);
  return vec4(0.35 + 0.34 * pn(uv, 3.0, 5, 57.0) + 0.10 * rip * pn(uv, 4.0, 2, 58.0) + 0.05 * pn(uv, 90.0, 2, 59.0), 0.0, 0.0, 0.0);
}
void sSnow(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = vec3(0.80, 0.835, 0.88) * (0.94 + 0.10 * f.x) * (1.0 + clamp(cv, -0.1, 0.1));
  R = mix(0.62, 0.28, step(0.988, ph12(floor(uv * 512.0), 512.0, 59.5)));
}
// ---- graviers : concassé de plusieurs calibres sur un fond de sable
vec4 fGravel(vec2 uv) {
  float s = 0.0, tid = 0.0, id;
  for (int k = 0; k < 4; k++) {
    float P = 34.0 + float(k) * 24.0, b = stones(uv, P, 60.0 + float(k), 0.75, 0.62 + 0.1 * float(k), id) * (1.0 - 0.17 * float(k));
    if (b > s) { s = b; tid = fract(id * 7.7 + float(k) * 0.31); }
  }
  return vec4(0.10 + 0.72 * s + 0.16 * pn(uv, 6.0, 5, 65.0), tid, 0.0, s);
}
void sGravel(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  vec3 st = mix(vec3(0.125, 0.119, 0.110), vec3(0.262, 0.247, 0.220), f.y);
  st = mix(st, vec3(0.235, 0.180, 0.130), step(0.84, fract(f.y * 7.0)) * 0.7);
  vec3 fines = mix(vec3(0.100, 0.086, 0.066), vec3(0.158, 0.138, 0.110), pn(uv, 5.0, 5, 66.0));
  float b = smoothstep(0.06, 0.28, f.w);
  A = mix(fines, st, b) * (1.0 + clamp(cv * 0.9, -0.3, 0.2));
  R = mix(0.95, 0.80, b);
}
// ---- boue : croûte lisse, craquelures par plaques, creux humides
vec4 fMud(vec2 uv) {
  vec2 w = warp(uv, 6.0, 0.4, 73.0);
  vec3 e = pvoronoiEdge(w * 11.0, 11.0, 1.0, 74.0);
  float crackZ = smoothstep(0.5, 0.68, pvfbm(uv, 3.0, 3, 75.0)), cr = smoothstep(0.045, 0.0, e.x) * crackZ;
  float base = pn(uv, 3.0, 5, 70.0), id, st = stones(uv, 36.0, 76.0, 0.3, 0.06, id);
  return vec4(clamp(0.16 + 0.62 * base + 0.06 * pn(uv, 30.0, 3, 71.0) - 0.28 * cr + 0.2 * st, 0.0, 1.0), cr, crackZ, st);
}
void sMud(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float wetZ = smoothstep(0.50, 0.38, f.x) * (1.0 - f.z);
  A = mix(vec3(0.092, 0.070, 0.049), vec3(0.150, 0.120, 0.086), pn(uv, 4.0, 5, 72.0)) * mix(1.0, 1.25, f.z);
  A *= mix(1.0, 0.5, wetZ) * mix(1.0, 0.45, f.y);
  A = mix(A, vec3(0.2, 0.185, 0.16), smoothstep(0.1, 0.3, f.w));
  R = mix(0.86, 0.22, wetZ);
}
// ---- éboulis : blocs anguleux empilés, du bloc de 50 cm à l'éclat
vec4 fScree(vec2 uv) {
  float s = 0.0, tid = 0.0, id; vec2 w = warp(uv, 9.0, 0.16, 88.0);
  for (int k = 0; k < 5; k++) {
    float P = 9.0 + 9.0 * float(k) + 4.0 * float(k * k), b = stones(w, P, 80.0 + float(k), 1.0, k == 0 ? 0.35 : 0.75, id) * (1.0 - 0.15 * float(k));
    if (b > s) { s = b; tid = fract(id * 5.1 + float(k) * 0.37); }
  }
  return vec4(0.06 + 0.80 * s + 0.10 * pn(uv, 20.0, 4, 86.0), tid, 0.0, s);
}
void sScree(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.118, 0.113, 0.106), vec3(0.228, 0.217, 0.197), f.y) * (0.88 + 0.24 * pn(uv, 30.0, 4, 87.0));
  A = mix(A, vec3(0.225, 0.170, 0.115), step(0.86, fract(f.y * 9.0)) * 0.5);
  A = mix(vec3(0.085, 0.075, 0.062), A, smoothstep(0.05, 0.25, f.w)) * (1.0 + clamp(cv * 1.3, -0.45, 0.2));
  R = 0.86;
}
vec4 field(vec2 uv) {
  int L = int(uLayer + 0.5);
  if (L == 0) return fGrass(uv);
  if (L == 1) return fDry(uv);
  if (L == 2) return fForest(uv);
  if (L == 3) return fSoil(uv);
  if (L == 4) return fRock(uv);
  if (L == 5) return fSnow(uv);
  if (L == 6) return fGravel(uv);
  if (L == 7) return fMud(uv);
  return fScree(uv);
}
void surface(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  int L = int(uLayer + 0.5);
  if (L == 0) sGrass(uv, f, cv, A, R);
  else if (L == 1) sDry(uv, f, cv, A, R);
  else if (L == 2) sForest(uv, f, cv, A, R);
  else if (L == 3) sSoil(uv, f, cv, A, R);
  else if (L == 4) sRock(uv, f, cv, A, R);
  else if (L == 5) sSnow(uv, f, cv, A, R);
  else if (L == 6) sGravel(uv, f, cv, A, R);
  else if (L == 7) sMud(uv, f, cv, A, R);
  else sScree(uv, f, cv, A, R);
}
`;

const ROAD_SRC = /* glsl */`
// enrobé 0/10 : granulats à fleur dans le liant, polis à leur sommet ; tone : tirage du granulat affleurant
float aggregate(vec2 uv, float P0, float seed, out float tone) {
  float s = 0.0, id; tone = 0.5;
  for (int k = 0; k < 3; k++) {
    float P = P0 * (1.0 + 0.55 * float(k)); vec2 c; vec4 v = pvoronoi(uv * P, P, 1.0, seed + float(k), vec2(1.0), c);
    float r = 0.40 - 0.05 * float(k), b = smoothstep(r, r - 0.13, v.x * (0.85 + 0.3 * fract(v.z * 9.1))) * smoothstep(0.0, 0.1, v.w) * (1.0 - 0.14 * float(k)) * (0.75 + 0.25 * fract(v.z * 5.3));
    if (b > s) { s = b; tone = fract(v.z * 13.7); }
  }
  return s;
}
vec4 fAsphalt(vec2 uv) {
  float t, s = aggregate(uv, 130.0, 100.0, t), seg = pn(uv, 7.0, 5, 101.0);
  return vec4(clamp(0.18 + 0.52 * s + 0.24 * seg + 0.06 * pn(uv, 120.0, 2, 103.0), 0.0, 1.0), t, s, seg);
}
void sAsphalt(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  vec3 binder = vec3(0.062, 0.061, 0.060) * (0.85 + 0.35 * pn(uv, 4.0, 5, 102.0));
  vec3 stone = mix(vec3(0.085, 0.084, 0.083), vec3(0.190, 0.183, 0.172), f.y * f.y);
  A = mix(binder, stone, smoothstep(0.15, 0.65, f.z) * 0.85);
  R = mix(0.93, 0.76, f.z);
}
// enrobé usé : pierres déchaussées, arrachements, faïençage par plaques, fissures fines
vec4 fWorn(vec2 uv) {
  float t, s = aggregate(uv, 135.0, 110.0, t), id;
  vec2 w = warp(uv, 5.0, 0.55, 112.0), wf = warp(uv, 30.0, 0.5, 116.0);
  float zone = smoothstep(0.50, 0.66, pvfbm(uv, 3.0, 4, 113.0));
  vec3 e = pvoronoiEdge(mix(w, wf, 0.5) * 12.0, 12.0, 0.9, 111.0);
  float craze = smoothstep(0.050, 0.008, e.x) * zone, line = crackLine(pfbm(w, 2.0, 5, 114.0), 0.010);
  float cr = max(craze, line * 0.9);
  float pit = smoothstep(0.30, 0.18, pvfbm(uv, 26.0, 3, 115.0)) * (0.4 + 0.6 * zone);
  float h = 0.42 + 0.34 * s + 0.16 * pn(uv, 6.0, 5, 117.0);
  return vec4(clamp(h - 0.36 * cr - 0.26 * pit, 0.0, 1.0), t, s * (1.0 - pit), cr + 2.0 * floor(zone * 7.0));
}
void sWorn(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float zone = floor(f.w * 0.5) / 7.0, cr = clamp(f.w - 14.0 * zone, 0.0, 1.0);
  vec3 binder = vec3(0.088, 0.086, 0.082) * (0.82 + 0.4 * pn(uv, 3.0, 5, 118.0));
  vec3 stone = mix(vec3(0.115, 0.112, 0.106), vec3(0.245, 0.234, 0.215), f.y);
  A = mix(binder, stone, smoothstep(0.1, 0.6, f.z) * 0.85);
  A = mix(A, A * vec3(0.86, 0.83, 0.78), zone);
  A *= mix(1.0, 0.36, cr) * (1.0 + clamp(cv * 1.2, -0.35, 0.15));
  R = mix(0.95, 0.80, f.z);
}
// pavés : pierres taillées en rangs, aux arêtes usées ; jit : irrégularité ; y : tirage, z : 1 sur la pierre
vec4 cobble(vec2 uv, float jit, float seed) {
  vec2 G = vec2(16.0, 12.0), w = uv + jit * 0.006 * vec2(pfbm(uv, 5.0, 2, seed + 7.0), pfbm(uv, 5.0, 2, seed + 8.0));
  float row = floor(w.y * G.y), rr = h12(vec2(mod(row, G.y), seed));
  vec2 p = vec2(w.x * G.x + (jit > 0.5 ? rr : 0.5 * mod(row, 2.0) + 0.08 * rr), w.y * G.y), c = floor(p);
  vec2 idc = vec2(mod(c.x, G.x), mod(row, G.y)); vec3 r = h32(idc + seed * 3.1);
  vec2 q = fract(p) - 0.5 - (r.xy - 0.5) * 0.09 * jit;
  q = rot2(q, (r.z - 0.5) * 0.17 * jit);
  // bord arrondi, en mètres environ (une pierre ≈ 15 × 20 cm)
  vec2 hs = vec2(0.5) - vec2(0.032, 0.024) * (1.0 + jit * (0.35 + r.x * 0.9)), d = abs(q) - hs + 0.13;
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.13;
  sd += 0.026 * (0.6 + jit) * pfbm(uv, 48.0, 3, seed + 1.0);
  float st = smoothstep(0.0, -0.035, sd), dome = 1.0 - exp(min(sd, 0.0) * mix(16.0, 9.0, jit));
  vec2 tilt = (h22(idc + seed + 9.0) - 0.5) * 0.5 * jit;
  float top = 0.70 + 0.16 * (r.z - 0.5) * (1.0 + jit) + dot(q, tilt) * 0.5;
  float n = pn(uv, 40.0, 4, seed + 2.0);
  float joint = 0.16 + 0.13 * pn(uv, 60.0, 3, seed + 3.0) + 0.06 * pn(uv, 5.0, 3, seed + 6.0);
  return vec4(clamp(mix(joint, max(joint, top * (0.42 + 0.58 * dome) + 0.07 * (n - 0.5)), st), 0.0, 1.0), fract(r.x * 7.7 + r.y), st, n);
}
void sCobbles(vec2 uv, vec4 f, float cv, float jit, float seed, out vec3 A, out float R) {
  vec3 stone = mix(vec3(0.120, 0.117, 0.114), vec3(0.250, 0.236, 0.214), f.y);
  stone = mix(stone, vec3(0.200, 0.150, 0.120), step(0.8, fract(f.y * 11.0)) * 0.55);
  stone *= 0.80 + 0.42 * f.w;
  // dessus poli par les roues, flancs sales
  float edge = clamp(cv * 2.2, -0.45, 0.22);
  stone *= 1.0 + edge;
  float grassy = smoothstep(0.52, 0.70, pvfbm(uv, 5.0, 4, seed + 4.0)) * mix(0.35, 1.0, step(0.5, jit));
  vec3 joint = mix(mix(vec3(0.085, 0.070, 0.050), vec3(0.150, 0.128, 0.096), pn(uv, 30.0, 3, seed + 5.0)), vec3(0.052, 0.078, 0.026), grassy);
  A = mix(joint, stone, f.z);
  R = mix(0.95, mix(0.74, 0.52, smoothstep(-0.02, 0.10, cv)), f.z);
}
// chemin blanc : calcaire concassé compacté, fines claires, cailloux à fleur
vec4 fWhite(vec2 uv) {
  float s = 0.0, tid = 0.0, id;
  for (int k = 0; k < 3; k++) { float b = stones(uv, 52.0 + float(k) * 34.0, 140.0 + float(k), 0.7, 0.34 + 0.12 * float(k), id) * (1.0 - 0.2 * float(k)); if (b > s) { s = b; tid = id; } }
  float base = pn(uv, 4.0, 6, 141.5);
  return vec4(clamp(0.26 + 0.40 * base + 0.36 * s, 0.0, 1.0), fract(tid * 3.3), base, s);
}
void sWhite(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.300, 0.272, 0.222), vec3(0.430, 0.400, 0.340), 0.6 * f.z + 0.4 * pn(uv, 3.0, 4, 142.0));
  A = mix(A, mix(vec3(0.27, 0.255, 0.225), vec3(0.50, 0.475, 0.42), f.y), smoothstep(0.08, 0.3, f.w) * 0.8);
  A *= 1.0 + clamp(cv * 1.0, -0.3, 0.15);
  R = 0.93;
}
// chemin de terre : terre battue, cailloux, petites ravines
vec4 fDirt(vec2 uv) {
  float id, st = stones(uv, 46.0, 151.0, 0.5, 0.16, id), base = pn(warp(uv, 4.0, 0.4, 152.0), 4.0, 6, 150.0);
  float rill = crackLine(pfbm(uv, 3.0, 5, 153.0), 0.05);
  return vec4(clamp(0.20 + 0.5 * base + 0.32 * st - 0.10 * rill + 0.08 * pn(uv, 70.0, 2, 154.0), 0.0, 1.0), id, st, base);
}
void sDirt(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.115, 0.084, 0.055), vec3(0.215, 0.168, 0.116), 0.5 * f.w + 0.5 * pn(uv, 3.0, 5, 155.0));
  A = mix(A, mix(vec3(0.125, 0.112, 0.092), vec3(0.245, 0.215, 0.175), fract(f.y * 3.1)), smoothstep(0.1, 0.3, f.z));
  A *= 1.0 + clamp(cv * 1.2, -0.35, 0.15);
  R = 0.93;
}
vec4 fGrassPath(vec2 uv) {
  float id, tid = 0.0, s = 0.0;
  for (int k = 0; k < 5; k++) { float b = strokes(uv, 32.0 + float(k) * 11.0, 160.0 + float(k), 0.6, 0.08, id) * (0.6 + 0.4 * id); if (b > s) { s = b; tid = id; } }
  float bare = smoothstep(0.48, 0.66, pvfbm(uv, 4.0, 5, 165.0)), soil = pn(uv, 10.0, 5, 166.0);
  return vec4(mix(0.18 + 0.66 * s, 0.10 + 0.26 * soil, bare), tid, bare, s);
}
void sGrassPath(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  vec3 g = mix(vec3(0.050, 0.082, 0.022), vec3(0.118, 0.138, 0.044), f.y);
  g = mix(g, vec3(0.20, 0.17, 0.085), step(0.72, fract(f.y * 5.0)) * 0.8) * (0.62 + 0.55 * f.w);
  g = mix(vec3(0.060, 0.048, 0.030), g, smoothstep(0.02, 0.25, f.w));
  A = mix(g, mix(vec3(0.110, 0.084, 0.055), vec3(0.175, 0.138, 0.095), pn(uv, 6.0, 4, 167.0)), f.z);
  R = 0.88;
}
vec4 field(vec2 uv) {
  int L = int(uLayer + 0.5);
  if (L == 0) return fAsphalt(uv);
  if (L == 1) return fWorn(uv);
  if (L == 2) return cobble(uv, 0.22, 120.0);
  if (L == 3) return cobble(uv, 1.0, 130.0);
  if (L == 4) return fWhite(uv);
  if (L == 5) return fDirt(uv);
  return fGrassPath(uv);
}
void surface(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  int L = int(uLayer + 0.5);
  if (L == 0) sAsphalt(uv, f, cv, A, R);
  else if (L == 1) sWorn(uv, f, cv, A, R);
  else if (L == 2) sCobbles(uv, f, cv, 0.22, 120.0, A, R);
  else if (L == 3) sCobbles(uv, f, cv, 1.0, 130.0, A, R);
  else if (L == 4) sWhite(uv, f, cv, A, R);
  else if (L == 5) sDirt(uv, f, cv, A, R);
  else sGrassPath(uv, f, cv, A, R);
}
`;

const BARK_SRC = /* glsl */`
// ---- écorce de feuillu : crêtes verticales qui se rejoignent, sillons profonds, mousse
vec4 fOak(vec2 uv) {
  vec2 w = uv + vec2(0.05 * pfbm(uv, 3.0, 4, 200.0), 0.0);
  float r1 = 1.0 - abs(pfbm(vec2(w.x * 3.0, w.y), 3.0, 4, 201.0)) * 2.4, r2 = 1.0 - abs(pfbm(vec2(w.x * 3.0, w.y), 6.0, 3, 202.0)) * 1.6;
  float h = clamp(0.65 * max(r1, 0.0) + 0.35 * r2, 0.0, 1.0);
  float cut = crackLine(pfbm(vec2(w.x * 2.0, w.y * 3.0), 3.0, 5, 203.0), 0.045) * smoothstep(0.4, 0.6, pvfbm(uv, 7.0, 3, 208.0));
  return vec4(clamp(0.1 + 0.75 * h - 0.06 * cut + 0.12 * pn(uv, 24.0, 4, 204.0), 0.0, 1.0), cut, 0.0, 0.0);
}
void sOak(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.050, 0.041, 0.032), vec3(0.150, 0.132, 0.108), clamp(0.7 * f.x + 0.3 * pn(uv, 3.0, 4, 205.0), 0.0, 1.0));
  A = mix(A, vec3(0.060, 0.085, 0.026), smoothstep(0.58, 0.74, pvfbm(uv, 4.0, 4, 206.0)) * 0.6);
  A = mix(A, vec3(0.20, 0.21, 0.175), smoothstep(0.66, 0.74, pvfbm(uv, 12.0, 3, 207.0)) * smoothstep(0.0, 0.05, cv) * 0.7);
  A *= 1.0 + clamp(cv * 1.6, -0.5, 0.2);
  R = 0.92;
}
// ---- bouleau : écorce blanche qui pèle, lenticelles, cicatrices noires
vec4 fBirch(vec2 uv) {
  float lent = smoothstep(0.66, 0.70, pvfbm(vec2(uv.x, uv.y * 24.0), 3.0, 2, 212.0)), scar = smoothstep(0.66, 0.72, pvfbm(uv * vec2(1.0, 2.0), 4.0, 4, 211.0));
  float peel = smoothstep(0.0, 0.08, fract(uv.y * 5.0 + 0.5 * pfbm(uv, 3.0, 3, 213.0)));
  return vec4(clamp(0.55 + 0.18 * pn(uv, 6.0, 4, 210.0) + 0.15 * peel - 0.25 * lent - 0.35 * scar, 0.0, 1.0), lent, scar, peel);
}
void sBirch(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.44, 0.42, 0.375), vec3(0.62, 0.605, 0.57), pn(uv, 5.0, 4, 214.0)) * (0.85 + 0.15 * f.w);
  A = mix(A, vec3(0.38, 0.27, 0.19), smoothstep(0.62, 0.75, pvfbm(uv, 3.0, 3, 215.0)) * 0.45);
  A = mix(A, vec3(0.045, 0.040, 0.036), max(f.z, f.y * 0.75));
  R = mix(0.62, 0.9, f.z);
}
// ---- résineux : plaques d'écorce en écailles, sillons rougeâtres
vec4 fPine(vec2 uv) {
  // écailles trois fois plus hautes que larges, sillons sinueux aux bords fondus, feuillets superposés
  vec2 w = uv + vec2(0.045, 0.03) * vec2(pfbm(uv, 4.0, 5, 222.0), pfbm(uv, 4.0, 4, 225.0)) + 0.010 * vec2(pfbm(uv, 22.0, 3, 226.0), 0.0);
  vec3 e = pvoronoiEdge(vec2(w.x * 3.0, w.y) * 5.0, 5.0, 1.0, 220.0), e2 = pvoronoiEdge(vec2(w.x * 3.0, w.y) * 11.0 + 0.4 * e.z, 11.0, 1.0, 227.0);
  float n = pn(vec2(w.x * 3.0, w.y), 9.0, 4, 223.0), pl = smoothstep(0.02, 0.40, e.x + 0.22 * (n - 0.4));
  float flake = 0.5 * e2.z + 0.5 * smoothstep(0.0, 0.25, e2.x);
  return vec4(clamp(0.06 + pl * (0.34 + 0.20 * e.z + 0.22 * flake) + 0.20 * n, 0.0, 1.0), e.z, pl, flake);
}
void sPine(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.078, 0.047, 0.031), mix(vec3(0.105, 0.078, 0.058), vec3(0.172, 0.130, 0.098), 0.35 * f.y + 0.65 * f.w), f.z);
  A *= 1.0 + clamp(cv * 1.4, -0.5, 0.2);
  R = 0.9;
}
// ---- enduit taloché : grain fin, reprises, salissures et microfissures
vec4 fPlaster(vec2 uv) {
  float g = pn(uv, 70.0, 3, 230.0), t = pn(uv, 5.0, 5, 231.0), cr = crackLine(pfbm(warp(uv, 4.0, 0.4, 233.0), 1.0, 5, 234.0), 0.004) * smoothstep(0.5, 0.62, pvfbm(uv, 3.0, 3, 236.0));
  float chip = smoothstep(0.735, 0.75, pvfbm(uv, 5.0, 5, 235.0));
  return vec4(clamp(0.50 + 0.22 * g + 0.22 * t - 0.4 * cr - 0.35 * chip, 0.0, 1.0), cr, chip, t);
}
void sPlaster(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  float stain = smoothstep(0.50, 0.85, pvfbm(vec2(uv.x * 3.0, uv.y), 3.0, 4, 232.0));
  A = vec3(0.47, 0.445, 0.40) * (0.90 + 0.16 * f.w) * (1.0 - 0.18 * stain);
  A = mix(A, vec3(0.30, 0.27, 0.225), f.z * 0.8);
  A *= mix(1.0, 0.55, f.y) * (1.0 + clamp(cv, -0.1, 0.06));
  R = 0.94;
}
// ---- moellons : pierres de tailles inégales en assises, joints creusés au mortier
vec4 fStone(vec2 uv) {
  vec2 w = uv + 0.010 * vec2(pfbm(uv, 6.0, 3, 243.0), pfbm(uv, 6.0, 3, 244.0));
  float NY = 7.0, row = floor(w.y * NY), rr = h12(vec2(mod(row, NY), 4.0)), NX = 3.0 + floor(3.0 * rr);
  vec2 p = vec2(w.x * NX + rr * 5.0, w.y * NY), c = floor(p), q = fract(p) - 0.5;
  vec3 r = h32(vec2(mod(c.x, NX), mod(row, NY)) + 11.0);
  vec2 m = vec2(1.6 / NX, 1.6 / NY), hs = m * 0.5 - 0.011 - 0.012 * r.xy, d = abs(q * m) - hs + 0.03;
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.03 + 0.012 * pfbm(uv, 18.0, 4, 240.0);
  float st = smoothstep(0.004, -0.010, sd), n = pn(uv, 14.0, 5, 241.0);
  float mort = 0.22 + 0.12 * pn(uv, 50.0, 3, 242.0);
  return vec4(clamp(mix(mort, 0.45 + 0.28 * r.z + 0.26 * (n - 0.3) + dot(q, r.xy - 0.5) * 0.18, st), 0.0, 1.0), r.x, st, n);
}
void sStone(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.205, 0.180, 0.142), vec3(0.370, 0.335, 0.272), 0.65 * f.y + 0.35 * f.w);
  A = mix(A, vec3(0.20, 0.185, 0.17), step(0.75, fract(f.y * 7.0)) * 0.6);
  A = mix(vec3(0.255, 0.235, 0.200) * (0.8 + 0.4 * f.w), A, f.z);
  A = mix(A, vec3(0.245, 0.245, 0.205), smoothstep(0.62, 0.74, pvfbm(uv, 7.0, 4, 245.0)) * 0.5);
  A *= 1.0 + clamp(cv * 1.6, -0.5, 0.18);
  R = 0.91;
}
// ---- tuiles canal : rangs qui se recouvrent, tuiles décalées, lichens
vec4 fRoof(vec2 uv) {
  vec2 G = vec2(8.0, 4.0), p = uv * G; float row = floor(p.y), col = floor(p.x);
  vec3 r = h32(vec2(mod(col, G.x), mod(row, G.y)) + 13.0);
  float x = fract(p.x) - 0.5 + (r.x - 0.5) * 0.06, y = fract(p.y + (r.y - 0.5) * 0.08);
  float cover = sqrt(max(0.0, 1.0 - sq(x / 0.36))), chan = 0.30 * sq(clamp(abs(x) - 0.30, 0.0, 0.2) / 0.2) ;
  float h = mix(0.10 + chan * 0.4, 0.34 + 0.46 * cover, smoothstep(0.36, 0.33, abs(x)));
  h += 0.16 * (1.0 - y) * smoothstep(0.0, 0.04, y) + 0.03 * pn(uv, 40.0, 3, 252.0);
  return vec4(clamp(h, 0.0, 1.0), r.z, smoothstep(0.36, 0.33, abs(x)), y);
}
void sRoof(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.235, 0.088, 0.048), vec3(0.385, 0.185, 0.105), f.y);
  A = mix(A, vec3(0.330, 0.245, 0.165), step(0.78, fract(f.y * 7.0)) * 0.7);
  A *= 0.80 + 0.36 * pn(uv, 9.0, 5, 251.0);
  A = mix(A, vec3(0.205, 0.195, 0.140), smoothstep(0.56, 0.72, pvfbm(uv, 6.0, 5, 250.0)) * 0.6);
  A *= mix(0.55, 1.0, f.z) * (1.0 + clamp(cv * 1.4, -0.5, 0.12));
  R = 0.84;
}
// ---- ardoises : rangs d'écailles minces, bords éclatés
vec4 fSlate(vec2 uv) {
  vec2 G = vec2(8.0, 11.0), p = uv * G; p.x += 0.5 * mod(floor(p.y), 2.0); float row = floor(p.y);
  vec3 r = h32(vec2(mod(floor(p.x), G.x), mod(row, G.y)) + 17.0); vec2 f = fract(p);
  float ex = min(f.x, 1.0 - f.x) + 0.012 * pfbm(uv, 40.0, 2, 262.0), y = clamp(f.y - 0.05 * r.x - 0.03 * pn(uv, 30.0, 2, 263.0), 0.0, 1.0);
  float gap = smoothstep(0.0, 0.03, ex) * smoothstep(0.0, 0.03, y);
  return vec4(clamp(gap * (0.35 + 0.18 * r.y + 0.36 * (1.0 - y)) + 0.10 * pn(uv, 16.0, 4, 264.0), 0.0, 1.0), r.z, gap, 0.0);
}
void sSlate(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.040, 0.044, 0.052), vec3(0.095, 0.100, 0.110), f.y) * (0.8 + 0.4 * pn(uv, 12.0, 4, 265.0));
  A = mix(A, vec3(0.135, 0.130, 0.100), smoothstep(0.60, 0.74, pvfbm(uv, 7.0, 4, 266.0)) * 0.5);
  A *= mix(0.35, 1.0, f.z);
  R = mix(0.9, 0.58, f.z);
}
// ---- planches : veines, nœuds, joints, gris des intempéries
vec4 fWood(vec2 uv) {
  float N = 8.0, x = uv.x * N, b = floor(x), t = fract(x), r = h12(vec2(mod(b, N), 9.0));
  float grain = pn(vec2(uv.x * 6.0, uv.y) + vec2(0.0, r), 6.0, 4, 260.0), g2 = 0.5 + 0.5 * sin((uv.x * 24.0 + 1.6 * pfbm(vec2(uv.x * 2.0, uv.y), 2.0, 3, 261.0)) * TAU);
  float ed = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.95, t);
  return vec4(clamp(ed * (0.5 + 0.12 * r + 0.18 * grain + 0.14 * g2), 0.0, 1.0), r, g2, grain);
}
void sWood(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  A = mix(vec3(0.135, 0.088, 0.052), vec3(0.260, 0.180, 0.110), 0.4 * f.z + 0.35 * f.w + 0.25 * f.y);
  A = mix(A, vec3(0.200, 0.190, 0.172), smoothstep(0.4, 0.8, pvfbm(uv, 3.0, 4, 267.0)) * 0.5);
  A *= 1.0 + clamp(cv * 2.0, -0.6, 0.15);
  R = 0.82;
}
vec4 field(vec2 uv) {
  int L = int(uLayer + 0.5);
  if (L == 0) return fOak(uv);
  if (L == 1) return fBirch(uv);
  if (L == 2) return fPine(uv);
  if (L == 3) return fPlaster(uv);
  if (L == 4) return fStone(uv);
  if (L == 5) return fRoof(uv);
  if (L == 6) return fSlate(uv);
  return fWood(uv);
}
void surface(vec2 uv, vec4 f, float cv, out vec3 A, out float R) {
  int L = int(uLayer + 0.5);
  if (L == 0) sOak(uv, f, cv, A, R);
  else if (L == 1) sBirch(uv, f, cv, A, R);
  else if (L == 2) sPine(uv, f, cv, A, R);
  else if (L == 3) sPlaster(uv, f, cv, A, R);
  else if (L == 4) sStone(uv, f, cv, A, R);
  else if (L == 5) sRoof(uv, f, cv, A, R);
  else if (L == 6) sSlate(uv, f, cv, A, R);
  else sWood(uv, f, cv, A, R);
}
`;

// une valeur invalide (NaN) gagnerait tout le voisinage par les mipmaps : elle est remplacée dès l'origine
const FIELD_MAIN = 'float ok(float x, float d) { return x > -100.0 && x < 100.0 ? x : d; }\nvoid main() { vec4 f = field(vUv); gl_FragColor = vec4(ok(f.x, 0.5), ok(f.y, 0.0), ok(f.z, 0.0), ok(f.w, 0.0)); }';

// étape 2 : trois sorties flottantes (albédo linéaire + hauteur, normale + α² de rugosité, occlusion), moyennées par la carte graphique
const SURFACE_MAIN = /* glsl */`
uniform sampler2D tField;
uniform float uTexel, uTile, uRelief;
layout(location = 1) out highp vec4 oNormal;
layout(location = 2) out highp vec4 oAO;
float hgt(vec2 uv) { return texture2D(tField, uv).x; }
void main() {
  vec2 uv = vUv;
  vec4 f = texture2D(tField, uv);
  float cv = f.x - 0.5 * (textureLod(tField, uv, 5.0).x + textureLod(tField, uv, 6.5).x);
  vec3 A; float R;
  surface(uv, f, cv, A, R);
  if (!(A.r + A.g + A.b >= 0.0 && A.r + A.g + A.b < 100.0)) A = vec3(0.1);   // même garde que pour le champ
  float e = uTexel, k = uRelief / (2.0 * e * uTile);
  vec3 n = normalize(vec3(-(hgt(uv + vec2(e, 0.0)) - hgt(uv - vec2(e, 0.0))) * k, -(hgt(uv + vec2(0.0, e)) - hgt(uv - vec2(0.0, e))) * k, 1.0));
  // occlusion : sinus de l'horizon vu dans huit directions, à trois distances (la hauteur floutée sert aux plus grandes)
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982 + 0.4, hz = 0.0;
    for (int j = 0; j < 3; j++) {
      float r = e * (2.0 + 5.0 * float(j * j)) , lod = float(j) * 1.2;
      float dh = (textureLod(tField, uv + vec2(cos(a), sin(a)) * r, lod).x - f.x) * uRelief;
      float t = dh / (r * uTile); hz = max(hz, t / sqrt(1.0 + t * t));   // rapport d'abord : le carré d'une distance de 4 mm s'annule en demi-précision
    }
    occ += hz * hz;
  }
  gl_FragColor = vec4(clamp(A, 0.0, 1.0), f.x);
  oNormal = vec4(n, sq(sq(R)));
  oAO = vec4(occ >= 0.0 && occ < 8.01 ? 1.0 - 0.85 * occ / 8.0 : 1.0);
}
`;

// étape 3 : un niveau de mipmap (moyennes déjà faites), encodé ; Toksvig : la longueur perdue par la normale moyenne élargit le lobe
const ENCODE_MAIN = /* glsl */`
uniform sampler2D tA, tN, tO;
uniform float uLod, uOut;
varying vec2 vUv;
void main() {
  if (uOut < 0.5) { vec4 a = textureLod(tA, vUv, uLod); gl_FragColor = vec4(sqrt(a.rgb), a.a); return; }
  vec4 n = textureLod(tN, vUv, uLod); float ao = textureLod(tO, vUv, uLod).r;   // jamais sous 0,15 par construction ; sinon le calcul a échoué
  float l = clamp(length(n.xyz), 1e-3, 1.0), a2 = clamp(n.w + (1.0 - l) / l, 0.0, 1.0);
  gl_FragColor = vec4(n.xy / l * 0.5 + 0.5, sqrt(sqrt(a2)), ao > 0.1 ? min(ao, 1.0) : 1.0);
}
`;

/** Une couche est-elle manquante ? a, b : RVBA (0 à 255) du plus petit niveau des deux textures. Aucune matière du jeu n'est aussi sombre. */
export const layerLost = (a, b) => a[0] + a[1] + a[2] < 80 || a[3] < 8 || b[2] < 20 || b[3] < 30;

/* Certaines cartes graphiques perdent une couche sans erreur : sur un Adreno 643, la couleur de la première couche de chaque tableau vaut
   zéro (enrobé neuf et écorce noirs à l'ombre, gris sans grain au soleil). Chaque couche est donc relue une fois tout calculé, et refaite si
   elle manque : telle quelle, puis avec un shader qui ne connaît qu'elle, puis d'une teinte unie. `fixed` note ce qui a été refait. */
function bake(renderer, size, src, tiles, reliefs, encode, tint) {
  const layers = tiles.length, levels = Math.log2(size) + 1;
  const wrap = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false };
  const array = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, layers, Object.assign({ type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }, wrap));
    Object.assign(rt.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
    // un tampon par niveau : chaque mipmap est dessiné, pas calculé par le pilote
    rt.texture.mipmaps = Array.from({ length: levels }, (_, k) => ({ width: size >> k, height: size >> k }));
    return rt;
  };
  const rtA = array(), rtB = array();
  const work = Object.assign({ type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }, wrap);
  const rtF = new THREE.WebGLRenderTarget(size, size, work), rtS = new THREE.WebGLRenderTarget(size, size, Object.assign({ count: 3 }, work));
  const init = {
    uLayer: { value: 0 }, tField: { value: rtF.texture }, uTexel: { value: 1 / size }, uTile: { value: 1 }, uRelief: { value: 0.01 },
    tA: { value: rtS.textures[0] }, tN: { value: rtS.textures[1] }, tO: { value: rtS.textures[2] }, uLod: { value: 0 }, uOut: { value: 0 },
  };
  // les mêmes uniformes d'une famille à l'autre : le programme du codage est commun
  const u = encode.u || (encode.u = init);
  for (const k in init) u[k].value = init[k].value;
  const make = (frag) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const mField = make(COMMON + src + FIELD_MAIN), mSurface = make(COMMON + src + SURFACE_MAIN), mEncode = encode.mat || (encode.mat = make(ENCODE_MAIN));   // le même programme pour toutes les familles
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mField);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
  renderer.autoClear = false;
  const draw = (mat, rt, layer, level) => { quad.material = mat; renderer.setRenderTarget(rt, layer || 0, level || 0); renderer.render(scene, cam); };
  const layer = (l, field, surface) => {
    u.uLayer.value = l; u.uTile.value = tiles[l]; u.uRelief.value = reliefs[l];
    draw(field, rtF); draw(surface, rtS);
    for (const [rt, out] of [[rtA, 0], [rtB, 1]]) for (let k = 0; k < levels; k++) {
      u.uOut.value = out; u.uLod.value = k;
      rt.viewport.set(0, 0, size >> k, size >> k); rt.scissor.set(0, 0, size >> k, size >> k);
      draw(mEncode, rt, l, k);
    }
  };
  const gl = renderer.getContext(), px = [new Uint8Array(4), new Uint8Array(4)], extra = [];
  const lost = (l) => {
    [rtA, rtB].forEach((rt, i) => { renderer.setRenderTarget(rt, l, levels - 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px[i]); });
    return layerLost(px[0], px[1]);
  };
  const only = (l, main) => { const m = make((COMMON + src).replace(/int L = int\(uLayer \+ 0\.5\);/g, `const int L = ${l};`) + main); extra.push(m); return m; };
  for (let l = 0; l < layers; l++) layer(l, mField, mSurface);
  const fixed = [];
  for (let l = 0; l < layers; l++) {
    let n = 0;
    while (n < 3 && (encode.test && encode.test(l, n) || lost(l))) {
      n++;
      if (n === 1) layer(l, mField, mSurface);
      else if (n === 2) layer(l, only(l, FIELD_MAIN), only(l, SURFACE_MAIN));
      else {
        u.uTint = { value: new THREE.Vector3(...tint) };
        layer(l, only(l, FIELD_MAIN), only(l, SURFACE_MAIN.replace('surface(uv, f, cv, A, R);', 'A = uTint * (0.6 + 0.8 * f.x); R = 0.9;').replace('uniform sampler2D tField;', 'uniform sampler2D tField;\nuniform vec3 uTint;')));
      }
    }
    if (n) fixed.push(`${l}:${n}`);
  }
  renderer.setRenderTarget(prev);
  renderer.autoClear = prevAuto;
  for (const x of [mField, mSurface, rtF, rtS, ...extra]) x.dispose();
  quad.geometry.dispose();
  return { A: rtA.texture, B: rtB.texture, rts: [rtA, rtB], fixed };
}

/** Calcule toutes les textures (quelques centaines de millisecondes) : {ground, road, bark}, chacune {A, B}. */
export function bakeAll(renderer, big = 1024, test = null, soil = big) {   // 2 mm par texel sur l'enrobé ; à 2048, 535 Mo de plus sans différence visible à hauteur de coureur
  const enc = { test }, out = {
    ground: bake(renderer, soil, GROUND_SRC, GROUND_TILE, GROUND_RELIEF, enc, [0.10, 0.105, 0.06]),
    road: bake(renderer, soil, ROAD_SRC, ROAD_TILE, ROAD_RELIEF, enc, [0.10, 0.098, 0.095]),
    bark: bake(renderer, big / 2, BARK_SRC, BARK_RELIEF.map(() => 1.6), BARK_RELIEF, enc, [0.11, 0.095, 0.08]),
  };
  enc.mat.dispose();
  return out;
}

/** Fonctions GLSL d'échantillonnage des tableaux de textures (albédo et normale décodés). */
export const SAMPLE = /* glsl */`
#ifndef VR_SAMPLE
#define VR_SAMPLE
vec4 texA(sampler2DArray t, vec2 uv, float layer) { vec4 a = texture(t, vec3(uv, layer)); return vec4(a.rgb * a.rgb, a.a); }
vec4 texB(sampler2DArray t, vec2 uv, float layer) { vec4 b = texture(t, vec3(uv, layer)); return vec4(b.xy * 2.0 - 1.0, b.z, b.w); }
vec4 texAg(sampler2DArray t, vec2 uv, float layer, vec2 dx, vec2 dy) { vec4 a = textureGrad(t, vec3(uv, layer), dx, dy); return vec4(a.rgb * a.rgb, a.a); }
vec4 texBg(sampler2DArray t, vec2 uv, float layer, vec2 dx, vec2 dy) { vec4 b = textureGrad(t, vec3(uv, layer), dx, dy); return vec4(b.xy * 2.0 - 1.0, b.z, b.w); }
#endif
`;
